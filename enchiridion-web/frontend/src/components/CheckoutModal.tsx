"use client";

import { useState, useEffect, useRef } from "react";
import { useDialog } from "@/hooks/useDialog";
import styles from "./CheckoutModal.module.css";
import {
    NIGERIAN_STATES, StateDelivery, DeliveryPricing, getUserStats,
    normalizeStateName, isHubState, getDeliveryCost, deliveryCostLabel, FulfillmentMode,
} from "@/lib/checkout";
import { hubForState } from "@/lib/hubs";
import { Book } from "@/lib/data";

interface CheckoutModalProps {
    book: Book;
    isOpen: boolean;
    onClose: () => void;
}

type Step = "shipping" | "delivery" | "payment" | "success";

// The order the backend created: its amount is what Flutterwave charges.
interface ServerOrder {
    tx_ref: string;
    amount: number;
    currency: string;
    bookPrice: number;
    deliveryCost: number;
    discount: number;
    state: string;
    fulfillment: FulfillmentMode;
}

/** Drops the quotes or stray whitespace a pasted key can carry; anything but a Flutterwave public key is refused. */
export const checkoutPublicKey = (value: string | undefined): string => {
    const key = (value || "").trim().replace(/^["']+|["']+$/g, "").trim();
    return key.startsWith("FLWPUBK") ? key : "";
};

export default function CheckoutModal({ book, isOpen, onClose }: CheckoutModalProps) {
    const [step, setStep] = useState<Step>("shipping");
    const [formData, setFormData] = useState({
        fullName: "",
        country: "Nigeria",
        state: "",
        city: "",
        address: "",
        phone: "+234",
        email: ""
    });
    const [selectedStateName, setSelectedStateName] = useState<string | null>(null);
    const [fulfillment, setFulfillment] = useState<FulfillmentMode>("delivery");
    const [paymentBusy, setPaymentBusy] = useState(false);
    const dialogRef = useDialog(isOpen && !paymentBusy, onClose);
    const [paymentError, setPaymentError] = useState("");
    const [bookPrice, setBookPrice] = useState<number | null>(null);
    const [pricing, setPricing] = useState<DeliveryPricing | null>(null);
    const [configPublicKey, setConfigPublicKey] = useState("");
    const [serverOrder, setServerOrder] = useState<ServerOrder | null>(null);
    const [pendingPayment, setPendingPayment] = useState<{ transaction_id: number; tx_ref: string; email: string } | null>(null);
    const [userRegisteredState, setUserRegisteredState] = useState<string | null>(null);
    const zoneRefs = useRef<Record<string, HTMLDivElement | null>>({});

    const selectedIsHub = selectedStateName && pricing ? isHubState(selectedStateName, pricing) : false;
    const effectiveFulfillment: FulfillmentMode = selectedIsHub ? fulfillment : "delivery";
    const selectedCost = selectedStateName && pricing ? getDeliveryCost(selectedStateName, effectiveFulfillment, pricing) : null;
    const selectedState: StateDelivery | null = selectedStateName && selectedCost !== null
        ? { name: selectedStateName, cost: selectedCost, costLabel: deliveryCostLabel(selectedCost) }
        : null;

    useEffect(() => {
        if (isOpen) {
            if (step === "success") setStep("shipping");
            getUserStats().then(stats => {
                if (stats?.state) {
                    setUserRegisteredState(stats.state);
                    // Pre-fill state if not already set
                    setFormData(prev => ({ ...prev, state: prev.state || stats.state, email: prev.email || stats.email || "" }));
                }
            });

            fetch("/api/referral/checkout-config").then(async response => {
                if (!response.ok) throw new Error("Checkout is unavailable");
                const config = await response.json();
                setBookPrice(config.bookPrice);
                setPricing(config.delivery);
                setConfigPublicKey(typeof config.publicKey === "string" ? config.publicKey : "");
            }).catch(() => setPaymentError("Checkout is temporarily unavailable."));
            if (!document.getElementById("flutterwave-checkout")) {
                const script = document.createElement("script");
                script.id = "flutterwave-checkout";
                script.src = "https://checkout.flutterwave.com/v3.js";
                script.async = true;
                script.onerror = () => setPaymentError("Unable to load Flutterwave. Please refresh and retry.");
                document.body.appendChild(script);
            }
        }
    }, [isOpen]);

    const confirmPayment = async (payment: { transaction_id: number; tx_ref: string; email: string }) => {
        setPendingPayment(payment);
        setPaymentBusy(true);
        try {
            const response = await fetch("/api/referral/complete-purchase", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payment),
            });
            const result = await response.json();
            if (!response.ok || !result.success) throw new Error(result.detail || "Payment confirmation is pending. Retry confirmation.");
            setPendingPayment(null);
            setStep("success");
        } catch (error) {
            setPaymentError(error instanceof Error ? error.message : "Payment confirmation is pending.");
        } finally {
            setPaymentBusy(false);
        }
    };

    const openFlutterwave = (publicKey: string, order: ServerOrder) => {
        if (!window.FlutterwaveCheckout) {
            setPaymentError("Flutterwave checkout is not available yet.");
            setPaymentBusy(false);
            return;
        }
        const modal = window.FlutterwaveCheckout({
            public_key: publicKey, tx_ref: order.tx_ref, amount: order.amount, currency: order.currency,
            customer: { email: formData.email, name: formData.fullName, phone_number: formData.phone },
            customizations: { title: "Enchiridion", description: book.title },
            meta: { product: "book" },
            callback: (payment) => {
                modal.close();
                void confirmPayment({ transaction_id: payment.transaction_id || payment.id,
                    tx_ref: order.tx_ref, email: formData.email });
            },
            onclose: () => setPaymentBusy(false),
        });
    };

    const payWithFlutterwave = async () => {
        setPaymentError("");
        if (pendingPayment) return confirmPayment(pendingPayment);
        // The backend's runtime key wins, so a corrected key works without rebuilding the site.
        const publicKey = checkoutPublicKey(configPublicKey || process.env.NEXT_PUBLIC_FLUTTERWAVE_PUBLIC_KEY);
        if (!publicKey) {
            setPaymentError("Card payment isn't set up correctly yet. Please try again later or message us on WhatsApp.");
            return;
        }
        if (!window.FlutterwaveCheckout) {
            setPaymentError("Flutterwave checkout is not available yet.");
            return;
        }
        if (!selectedState || !formData.email || bookPrice === null) {
            setPaymentError("Complete your email and delivery details first.");
            return;
        }
        setPaymentBusy(true);
        if (serverOrder) {
            // The buyer has now seen the server's total for this exact order.
            openFlutterwave(publicKey, serverOrder);
            return;
        }
        try {
            const response = await fetch("/api/referral/initialize-purchase", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...formData, state: selectedState.name, quantity: 1, fulfillment: effectiveFulfillment,
                    book: book.title, refCode: localStorage.getItem("enchiridion_ref") || "" }),
            });
            const order: ServerOrder & { detail?: unknown } = await response.json();
            if (!response.ok) throw new Error(typeof order.detail === "string" ? order.detail : "Unable to create order.");
            if (order.amount !== shownTotal) {
                // Prices changed since the page loaded: show the server's total and let the buyer confirm it.
                setServerOrder(order);
                setPaymentBusy(false);
                setPaymentError(order.discount > 0
                    ? `Your referral discount of ₦${order.discount.toLocaleString()} is applied. Check the total below, then tap Pay again.`
                    : `The total is now ₦${order.amount.toLocaleString()}. Check it below, then tap Pay again.`);
                return;
            }
            openFlutterwave(publicKey, order);
        } catch (error) {
            setPaymentError(error instanceof Error ? error.message : "Unable to start checkout.");
            setPaymentBusy(false);
        }
    };

    // Filter states based on search

    const scrollContainerRef = useRef<HTMLDivElement>(null);

    // Auto-scroll to registered zone or top when entering delivery step
    useEffect(() => {
        if (step === "delivery") {
            const targetState = formData.state || userRegisteredState;
            if (targetState) {
                const normTarget = normalizeStateName(targetState);
                const targetZone = (pricing?.zones ?? []).find(z =>
                    z.states.some(s => normalizeStateName(s) === normTarget)
                );
                if (targetZone && zoneRefs.current[targetZone.id]) {
                    setTimeout(() => {
                        zoneRefs.current[targetZone.id]?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }, 100);
                    return;
                }
            }
            if (scrollContainerRef.current) {
                scrollContainerRef.current.scrollTop = 0;
            }
        }
    }, [step, formData.state, userRegisteredState, pricing]);

    // Dynamic Prioritization Logic
    const prioritizedZones = [...(pricing?.zones ?? [])].sort((a, b) => {
        const preferredState = formData.state || userRegisteredState || "";
        const normPreferred = normalizeStateName(preferredState);
        const isAInZone = a.states.some(s => normalizeStateName(s) === normPreferred);
        const isBInZone = b.states.some(s => normalizeStateName(s) === normPreferred);
        if (isAInZone) return -1;
        if (isBInZone) return 1;
        return 0;
    });

    if (!isOpen) return null;

    const shownTotal = (bookPrice ?? 0) + (selectedState?.cost || 0);
    // Once the server has priced the order, its figures are the ones shown and charged.
    const summary = serverOrder
        ? { book: serverOrder.bookPrice, delivery: serverOrder.deliveryCost, discount: serverOrder.discount, total: serverOrder.amount }
        : { book: bookPrice, delivery: selectedState?.cost ?? null, discount: 0, total: shownTotal };

    const handleShippingSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setServerOrder(null);
        setStep("delivery");
    };

    const chooseFulfillment = (mode: FulfillmentMode) => {
        setServerOrder(null);
        setFulfillment(mode);
    };

    const handleDeliverySelect = (stateName: string) => {
        setServerOrder(null);
        setSelectedStateName(stateName);
        setFulfillment("delivery");
        setFormData(previous => ({ ...previous, state: stateName }));
    };


    return (
        <div className={styles.overlay}>
            <div ref={dialogRef} role="dialog" aria-modal={!paymentBusy} aria-label="Book checkout" tabIndex={-1} className={styles.modal}>
                <button className={styles.closeBtn} disabled={paymentBusy} onClick={onClose} aria-label="Close checkout">&times;</button>

                {paymentError && <p role="alert">{paymentError}</p>}
                {step === "shipping" && (
                    <div className={styles.stepContainer}>
                        <h2>Enter Your Shipping Details</h2>
                        <p className={styles.subtitle}>We'll use this to ship your book via the nearest distributor.</p>

                        <form onSubmit={handleShippingSubmit} className={styles.form}>
                            <div className={styles.field}>
                                <label htmlFor="checkoutmodal-field-1">Full Name</label>
                                <input id="checkoutmodal-field-1" autoComplete="name"
                                    type="text"
                                    required
                                    minLength={3}
                                    maxLength={100}
                                    placeholder="e.g. John Doe"
                                    value={formData.fullName}
                                    onChange={e => setFormData({ ...formData, fullName: e.target.value })}
                                />
                            </div>

                            <div className={styles.field}>
                                <label htmlFor="checkoutmodal-field-2">Country</label>
                                <input id="checkoutmodal-field-2" autoComplete="country-name" type="text" value="Nigeria" readOnly className={styles.readOnly} />
                            </div>

                            <div className={styles.field}>
                                <label htmlFor="checkout-state">State</label>
                                <select id="checkout-state" autoComplete="address-level1" required value={formData.state}
                                    onChange={event => setFormData({ ...formData, state: event.target.value })}>
                                    <option value="">Select your state</option>
                                    {NIGERIAN_STATES.map(state => <option key={state} value={state}>{state}</option>)}
                                </select>
                            </div>

                            <div className={styles.field}>
                                <label htmlFor="checkoutmodal-field-3">City</label>
                                <input id="checkoutmodal-field-3" autoComplete="address-level2"
                                    type="text"
                                    required
                                    minLength={2}
                                    value={formData.city}
                                    onChange={e => setFormData({ ...formData, city: e.target.value })}
                                />
                            </div>

                            <div className={styles.field}>
                                <label htmlFor="checkoutmodal-field-4">Apartment Number / Detailed Address</label>
                                <input id="checkoutmodal-field-4" autoComplete="street-address"
                                    type="text"
                                    required
                                    placeholder="Flat 5, Block A, etc."
                                    value={formData.address}
                                    onChange={e => setFormData({ ...formData, address: e.target.value })}
                                />
                            </div>

                            <div className={styles.row}>
                                <div className={styles.field}>
                                    <label htmlFor="checkoutmodal-field-5">Phone Number</label>
                                    <input id="checkoutmodal-field-5" autoComplete="tel" aria-describedby="shipping-phone-hint"
                                        type="tel"
                                        required
                                        pattern="^\+234\d{10}$"
                                        placeholder="+2348000000000"
                                        value={formData.phone}
                                        onChange={e => setFormData({ ...formData, phone: e.target.value })}
                                    />
                                    <p id="shipping-phone-hint">Use +234 followed by 10 digits, for example +2348000000000.</p>
                                </div>
                                <div className={styles.field}>
                                    <label htmlFor="checkoutmodal-field-6">Email</label>
                                    <input id="checkoutmodal-field-6" autoComplete="email"
                                        type="email"
                                        required
                                        value={formData.email}
                                        onChange={e => setFormData({ ...formData, email: e.target.value })}
                                    />
                                </div>
                            </div>

                            <button type="submit" className={styles.primaryBtn}>Continue to Delivery</button>
                        </form>
                    </div>
                )}

                {step === "delivery" && (
                    <div className={styles.stepContainer}>
                        <h2>Select Delivery State & Cost</h2>
                        <p className={styles.subtitle}>Find your state delivery cost below.</p>
                        <p className={styles.estimateNotice}>
                            The total you see before paying is the amount you are charged.
                        </p>
                        {!pricing && <p className={styles.subtitle}>Loading delivery prices...</p>}

                        <div className={styles.zonedWrapper} ref={scrollContainerRef}>
                            {prioritizedZones.map((zone, index) => (
                                <div
                                    key={zone.id}
                                    className={styles.zoneSection}
                                    ref={el => { zoneRefs.current[zone.id] = el }}
                                >
                                    {index > 0 && <hr className={styles.zoneDivider} />}
                                    <h3 className={styles.zoneHeader}>{zone.title}</h3>
                                    <div className={styles.stateGrid}>
                                        {zone.states.map((stateName: string) => {
                                            const normName = normalizeStateName(stateName);
                                            const isHub = pricing ? isHubState(stateName, pricing) : false;
                                            const costLabel = pricing ? deliveryCostLabel(getDeliveryCost(stateName, "delivery", pricing)) : "";
                                            const priceClass = isHub ? styles.priceGreen : styles.priceRed;

                                            return (
                                                <button type="button"
                                                    key={stateName}
                                                    aria-pressed={!!selectedStateName && normalizeStateName(selectedStateName) === normName}
                                                    className={`${styles.stateCard} ${selectedStateName && normalizeStateName(selectedStateName) === normName ? styles.selected : ""}`}
                                                    onClick={() => handleDeliverySelect(stateName)}
                                                >
                                                    <span className={styles.stateName}>{stateName}</span>
                                                    <span className={`${styles.statePrice} ${priceClass}`}>
                                                        {costLabel}
                                                    </span>
                                                    {isHub && <span className={styles.hubBadge}>Hub</span>}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>

                        {selectedState && (
                            <div className={styles.summary}>
                                {selectedIsHub && (
                                    <div className={styles.fulfillmentToggle} role="group" aria-label="Delivery or pickup">
                                        <button
                                            type="button"
                                            className={`${styles.fulfillmentBtn} ${fulfillment === "delivery" ? styles.fulfillmentActive : ""}`}
                                            aria-pressed={fulfillment === "delivery"}
                                            onClick={() => chooseFulfillment("delivery")}
                                        >
                                            Home Delivery — {pricing ? deliveryCostLabel(getDeliveryCost(selectedState.name, "delivery", pricing)) : ""}
                                        </button>
                                        <button
                                            type="button"
                                            className={`${styles.fulfillmentBtn} ${fulfillment === "pickup" ? styles.fulfillmentActive : ""}`}
                                            aria-pressed={fulfillment === "pickup"}
                                            onClick={() => chooseFulfillment("pickup")}
                                        >
                                            Pickup at Hub — Free
                                        </button>
                                    </div>
                                )}
                                <div className={styles.summaryRow}>
                                    <span>Book Price:</span>
                                    <span>₦{bookPrice?.toLocaleString() ?? "--"}</span>
                                </div>
                                <div className={styles.summaryRow}>
                                    <span>{fulfillment === "pickup" ? `Pickup in ${selectedState.name}:` : `Delivery to ${selectedState.name}:`}</span>
                                    <span>{selectedState.costLabel}</span>
                                </div>
                                {effectiveFulfillment === "pickup" && hubForState(selectedState.name) && (
                                    <p className={styles.summaryRow}>Pick up at: {hubForState(selectedState.name)?.address}</p>
                                )}
                                <div className={styles.summaryTotal}>
                                    <span>Total:</span>
                                    <span>₦{shownTotal.toLocaleString()}</span>
                                </div>
                                <button className={styles.primaryBtn} disabled={bookPrice === null} onClick={() => setStep("payment")}>Continue to Pay</button>
                            </div>
                        )}
                        <button className={styles.backBtn} onClick={() => setStep("shipping")}>Back</button>
                    </div>
                )}

                {step === "payment" && (
                    <div className={styles.stepContainer}>
                        <h2>Finalize Your Order</h2>
                        <p className={styles.subtitle}>Ready to purchase {book.title} Handbook</p>

                        <div className={styles.paymentSummary}>
                            <div className={styles.summaryRow}>
                                <span>Item:</span>
                                <span>{book.title}</span>
                            </div>
                            <div className={styles.summaryRow}>
                                <span>Book Price:</span>
                                <span>{summary.book === null ? "--" : `₦${summary.book.toLocaleString()}`}</span>
                            </div>
                            <div className={styles.summaryRow}>
                                <span>{effectiveFulfillment === "pickup" ? `Pickup in ${selectedState?.name}:` : `Delivery to ${selectedState?.name}:`}</span>
                                <span>{summary.delivery === null ? "--" : deliveryCostLabel(summary.delivery)}</span>
                            </div>
                            {summary.discount > 0 && (
                                <div className={styles.summaryRow}>
                                    <span>Referral discount (10%):</span>
                                    <span>-₦{summary.discount.toLocaleString()}</span>
                                </div>
                            )}
                            <div className={styles.paymentTotal}>
                                <span>Amount Due:</span>
                                <span>₦{summary.total.toLocaleString()}</span>
                            </div>
                        </div>

                        <div className={styles.paymentActions}>
                            <button
                                className={styles.payBtn}
                                onClick={payWithFlutterwave}
                                disabled={paymentBusy || bookPrice === null}
                            >
                                <i aria-hidden="true" className="fas fa-lock" style={{ marginRight: '10px' }}></i>
                                {paymentBusy ? "Confirming payment..." : pendingPayment ? "Retry Confirmation" : "Pay Securely with Flutterwave"}
                            </button>
                            <p className={styles.paymentNotice}>
                                <i aria-hidden="true" className="fas fa-shield-alt"></i> Payments are processed securely via Flutterwave.
                            </p>
                        </div>
                        <button className={styles.backBtn} disabled={paymentBusy || pendingPayment !== null} onClick={() => setStep("delivery")}>Back</button>
                    </div>
                )}

                {step === "success" && (
                    <div className={`${styles.stepContainer} ${styles.successCenter}`}>
                        <div className={styles.successIcon}>✓</div>
                        <h2>Payment Successful!</h2>
                        <p>Your order for <strong>{book.title}</strong> has been processed.</p>

                        <div className={styles.distributorMatch}>
                            <p>Your delivery details have been received.</p>
                            <p>We will contact you about delivery to {formData.city}, {selectedState?.name}.</p>
                        </div>

                        <button className={styles.primaryBtn} onClick={onClose}>Finish</button>
                    </div>
                )}
            </div>
        </div>
    );
}

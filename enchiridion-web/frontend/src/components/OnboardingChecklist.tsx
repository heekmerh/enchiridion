"use client";

import { useState, useEffect, useCallback } from "react";
import styles from "./OnboardingChecklist.module.css";
import CommunityGravity from "./CommunityGravity";
import { getAccessToken } from "@/lib/supabase";
import { recordShare } from "@/lib/record";
import { facebookShareUrl, referralShareMessage, whatsappShareUrl } from "@/lib/referral";

interface UserProgress {
    email: string;
    is_verified: boolean;
    is_partner: boolean;
    review_video_verified: boolean;
    has_first_referral: boolean;
    referral_code: string;
    last_updated: string;
}

// Where partners send their review video (Hikma, Dec 7 2026).
export const REVIEW_WHATSAPP_NUMBER = "+234 805 744 2660";
export const REVIEW_WHATSAPP_URL = "https://wa.me/2348057442660";
export const REVIEW_INSTAGRAM_HANDLE = "@enchiridion.md";
export const REVIEW_INSTAGRAM_URL = "https://www.instagram.com/enchiridion.md/";

/** True once every profile step is done; the dashboard keeps the rest of the profile locked until then. */
export const profileComplete = (progress: UserProgress | null) =>
    !!progress && progress.is_verified && progress.is_partner && progress.review_video_verified && progress.has_first_referral;

export default function OnboardingChecklist({ onProgress }: { onProgress?: (complete: boolean) => void }) {
    const [progress, setProgress] = useState<UserProgress | null>(null);
    const [loading, setLoading] = useState(true);
    const [code, setCode] = useState("");
    const [codeBusy, setCodeBusy] = useState(false);
    const [codeError, setCodeError] = useState("");
    const [shareNote, setShareNote] = useState("");

    const fetchProgress = useCallback(async () => {
        setLoading(true);
        try {
            const token = await getAccessToken();
            if (!token) return;
            const response = await fetch("/api/referral/progress", { headers: { Authorization: `Bearer ${token}` } });
            if (response.ok) setProgress(await response.json());
        } catch (error) { console.error("Failed to fetch onboarding progress:", error); }
        finally { setLoading(false); }
    }, []);
    useEffect(() => { fetchProgress(); }, [fetchProgress]);
    useEffect(() => { if (progress) onProgress?.(profileComplete(progress)); }, [progress, onProgress]);

    if (!progress) return null;

    const refCode = progress.referral_code || "";

    const redeemCode = async (event: React.FormEvent) => {
        event.preventDefault();
        setCodeError("");
        setCodeBusy(true);
        try {
            const token = await getAccessToken();
            const response = await fetch("/api/referral/redeem-review-code", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ code }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "The code could not be checked. Please try again.");
            setCode("");
            await fetchProgress();
        } catch (error) {
            setCodeError(error instanceof Error ? error.message : "The code could not be checked. Please try again.");
        } finally {
            setCodeBusy(false);
        }
    };

    const copyMessage = async (platform: string, note: string) => {
        try {
            await navigator.clipboard.writeText(referralShareMessage(refCode));
            setShareNote(note);
            if (refCode) recordShare(refCode, platform);
        } catch {
            setShareNote("Copying didn't work on this browser. Use the WhatsApp or Facebook button instead.");
        }
    };

    const openShare = (platform: string, url: string) => {
        if (refCode) recordShare(refCode, platform);
        window.open(url, "_blank", "noopener,noreferrer");
    };

    const steps = [
        {
            id: "verify",
            title: "Account Verified",
            completed: progress.is_verified,
            active: !progress.is_verified,
            locked: false,
            benefit: "Step 1: Verify your email to unlock dashboard tracking & rewards.",
        },
        {
            id: "partner",
            title: "Partner Status",
            completed: progress.is_partner,
            active: progress.is_verified && !progress.is_partner,
            locked: !progress.is_verified,
            benefit: "Step 2: Become a Partner to unlock the Rewards Dashboard.",
        },
        {
            id: "review",
            title: "Submit your review video",
            completed: progress.review_video_verified,
            active: progress.is_partner && !progress.review_video_verified,
            locked: !progress.is_partner,
            benefit: "Step 3: Send us a short review video. We'll send you a code that unlocks the next step.",
        },
        {
            id: "referral",
            title: "Make your first referral today",
            completed: progress.has_first_referral,
            active: progress.review_video_verified && !progress.has_first_referral,
            locked: !progress.review_video_verified,
            benefit: "Step 4: Share your link. Your full profile unlocks when your first friend signs up with it.",
        },
    ];

    const completedCount = steps.filter(s => s.completed).length;
    const progressPercent = (completedCount / steps.length) * 100;
    const complete = profileComplete(progress);
    const reviewWhatsappUrl = `${REVIEW_WHATSAPP_URL}?text=${encodeURIComponent(
        `Hi Enchiridion, here is my review video. My referral code is ${refCode.toUpperCase()}.`)}`;

    return (
        <div className={styles.onboardingContainer}>
            <div className={styles.onboardingCard}>
                <div className={styles.header}>
                    <h2>Enchiridion Onboarding</h2>
                    <button type="button" disabled={loading} onClick={fetchProgress}>Refresh progress</button>
                    <div className={styles.progressText}>{Math.round(progressPercent)}% Complete</div>
                </div>

                <div role="progressbar" aria-label="Onboarding completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progressPercent)} className={styles.progressBarContainer}>
                    <div className={styles.progressBar} style={{ width: `${progressPercent}%` }}></div>
                </div>

                {complete && <p role="status" className={styles.nudgeText}>Your full profile is unlocked. Keep sharing your link to earn more.</p>}

                <div className={styles.stepsGrid}>
                    {steps.map((step) => (
                        <div
                            key={step.id}
                            className={`${styles.stepCard} ${step.completed ? styles.completed : ""} ${step.active ? styles.active : ""} ${step.locked ? styles.locked : ""}`}
                        >
                            <div className={styles.stepHeader}>
                                <div className={styles.titleGroup}>
                                    <h3>{step.title}</h3>
                                </div>
                                <div className={`${styles.statusIcon} ${step.completed ? styles.completed : step.active ? styles.active : styles.locked}`}>
                                    <span className="sr-only">{step.completed ? "Completed" : step.locked ? "Locked" : "Next step"}</span>
                                    {step.completed ? <i aria-hidden="true" className="fas fa-check"></i> : step.locked ? <i aria-hidden="true" className="fas fa-lock"></i> : <i aria-hidden="true" className="fas fa-arrow-right"></i>}
                                </div>
                            </div>

                            <p className={styles.benefitText}>{step.benefit}</p>

                            {step.id === "verify" && step.active && (
                                <a className={styles.actionBtn} href="/verify-email">Verify Email</a>
                            )}
                            {step.id === "partner" && step.active && (
                                <a className={styles.actionBtn} href="/refer">Become a Partner</a>
                            )}

                            {step.id === "review" && !step.locked && (
                                <div className={styles.stepDetail}>
                                    <p>
                                        Send your review video to our WhatsApp number{" "}
                                        <a href={reviewWhatsappUrl} target="_blank" rel="noopener noreferrer">{REVIEW_WHATSAPP_NUMBER}</a>{" "}
                                        along with your referral code{refCode ? <> (<b>{refCode.toUpperCase()}</b>)</> : null}, or tag us on Instagram and TikTok{" "}
                                        <a href={REVIEW_INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">{REVIEW_INSTAGRAM_HANDLE}</a>.
                                    </p>
                                    {step.active && (
                                        <form className={styles.unlockForm} onSubmit={redeemCode}>
                                            <label htmlFor="review-unlock-code">Unlock code</label>
                                            <div className={styles.unlockRow}>
                                                <input id="review-unlock-code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                                                    value={code} onChange={e => setCode(e.target.value)} placeholder="Code we sent you"
                                                    aria-invalid={!!codeError} aria-describedby={codeError ? "review-unlock-error" : undefined} />
                                                <button type="submit" className={styles.actionBtn} disabled={codeBusy || !code.trim()}>
                                                    {codeBusy ? "Checking..." : "Unlock"}
                                                </button>
                                            </div>
                                            {codeError && <p id="review-unlock-error" role="alert" className={styles.errorText}>{codeError}</p>}
                                        </form>
                                    )}
                                </div>
                            )}

                            {step.id === "referral" && !step.locked && refCode && (
                                <div className={styles.stepDetail}>
                                    <div className={styles.shareRow}>
                                        <button type="button" className={`${styles.shareBtn} ${styles.whatsapp}`}
                                            onClick={() => openShare("whatsapp", whatsappShareUrl(refCode))}>
                                            <i aria-hidden="true" className="fab fa-whatsapp"></i> WhatsApp
                                        </button>
                                        <button type="button" className={`${styles.shareBtn} ${styles.instagram}`}
                                            onClick={() => copyMessage("instagram", "Message copied. Paste it into your Instagram post, story or DM.")}>
                                            <i aria-hidden="true" className="fab fa-instagram"></i> Instagram
                                        </button>
                                        <button type="button" className={`${styles.shareBtn} ${styles.facebook}`}
                                            onClick={() => openShare("facebook", facebookShareUrl(refCode))}>
                                            <i aria-hidden="true" className="fab fa-facebook-f"></i> Facebook
                                        </button>
                                        <button type="button" className={styles.shareBtn}
                                            onClick={() => copyMessage("Clipboard Copy", "Message and link copied.")}>
                                            <i aria-hidden="true" className="fas fa-copy"></i> Copy
                                        </button>
                                    </div>
                                    <p role="status" className={styles.shareNote}>{shareNote}</p>
                                </div>
                            )}
                        </div>
                    ))}
                </div>

                <CommunityGravity />
            </div>
        </div>
    );
}

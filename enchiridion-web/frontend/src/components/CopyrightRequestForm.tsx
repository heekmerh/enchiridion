"use client";

import { useState } from "react";
import styles from "./CopyrightRequestForm.module.css";

type Action = "remove" | "credit";

export default function CopyrightRequestForm() {
    const [form, setForm] = useState({ name: "", email: "", content: "", ownership: "", creditLine: "", website: "" });
    const [action, setAction] = useState<Action>("remove");
    const [isSending, setIsSending] = useState(false);
    const [error, setError] = useState("");
    const [sent, setSent] = useState(false);

    const update = (key: keyof typeof form) =>
        (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value });

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setIsSending(true);
        try {
            const res = await fetch("/api/v1/communications/copyright-request", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: form.name,
                    email: form.email,
                    content: form.content,
                    ownership: form.ownership,
                    action,
                    credit_line: action === "credit" ? form.creditLine : "",
                    website: form.website,
                }),
            });
            if (res.ok) {
                setSent(true);
            } else {
                setError("We couldn't send your request. Check the fields and try again, or email support@enchiridion.site.");
            }
        } catch {
            setError("We couldn't reach Enchiridion. Check your connection and try again, or email support@enchiridion.site.");
        } finally {
            setIsSending(false);
        }
    };

    if (sent) {
        return (
            <p role="status" className={styles.success}>
                Thank you. We have your request and will reply to {form.email} within two working days.
            </p>
        );
    }

    return (
        <form className={styles.form} onSubmit={handleSubmit}>
            {error && <p role="alert" className="error-summary">{error}</p>}
            <div className={styles.field}>
                <label htmlFor="copyright-name">Your name</label>
                <input id="copyright-name" autoComplete="name" required maxLength={120}
                    value={form.name} onChange={update("name")} />
            </div>
            <div className={styles.field}>
                <label htmlFor="copyright-email">Your email</label>
                <input id="copyright-email" type="email" autoComplete="email" required
                    value={form.email} onChange={update("email")} />
            </div>
            <div className={styles.field}>
                <label htmlFor="copyright-content">What is the content, and where is it?</label>
                <span id="copyright-content-hint" className={styles.hint}>
                    For example: the knee X-ray in Radiology, chapter 3, or question 12 in Surgery exam prep.
                </span>
                <textarea id="copyright-content" aria-describedby="copyright-content-hint" required minLength={5} maxLength={2000}
                    value={form.content} onChange={update("content")} />
            </div>
            <div className={styles.field}>
                <label htmlFor="copyright-ownership">How do you own it?</label>
                <span id="copyright-ownership-hint" className={styles.hint}>
                    For example: I took the photo, with a link to where the original is published.
                </span>
                <textarea id="copyright-ownership" aria-describedby="copyright-ownership-hint" required minLength={5} maxLength={2000}
                    value={form.ownership} onChange={update("ownership")} />
            </div>
            <fieldset className={styles.choice}>
                <legend>What would you like us to do?</legend>
                <label>
                    <input type="radio" name="copyright-action" value="remove"
                        checked={action === "remove"} onChange={() => setAction("remove")} />
                    Remove it from Enchiridion
                </label>
                <label>
                    <input type="radio" name="copyright-action" value="credit"
                        checked={action === "credit"} onChange={() => setAction("credit")} />
                    Keep it and credit me
                </label>
            </fieldset>
            {action === "credit" && (
                <div className={styles.field}>
                    <label htmlFor="copyright-credit">How should the credit read?</label>
                    <input id="copyright-credit" maxLength={300} placeholder="Photo: Ada Obi"
                        value={form.creditLine} onChange={update("creditLine")} />
                </div>
            )}
            <div className={styles.honeypot} aria-hidden="true">
                <label htmlFor="copyright-website">Leave this empty</label>
                <input id="copyright-website" tabIndex={-1} autoComplete="off"
                    value={form.website} onChange={update("website")} />
            </div>
            <button type="submit" className={styles.submit} disabled={isSending}>
                {isSending ? "Sending..." : "Send request"}
            </button>
        </form>
    );
}

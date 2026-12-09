'use client';

import { useState, useEffect, useCallback } from 'react';
import styles from '../reviews/AdminReviews.module.css';
import { getAccessToken } from "@/lib/supabase";

type ReviewCodeRow = {
    email: string;
    name: string | null;
    phone: string | null;
    referralCode: string | null;
    reviewCode: string;
    verified: boolean;
    verifiedAt: string | null;
};

export default function AdminReviewCodesPage() {
    const [rows, setRows] = useState<ReviewCodeRow[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState("");
    const [approving, setApproving] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    const fetchRows = useCallback(async (): Promise<ReviewCodeRow[]> => {
        const token = await getAccessToken();
        const res = await fetch('/api/referral/review-codes', {
            headers: { 'Authorization': `Bearer ${token}` },
            cache: 'no-store',
        });
        if (!res.ok) throw new Error("Load failed");
        return res.json();
    }, []);

    const load = useCallback(() => fetchRows()
        .then(data => { setRows(data); setError(null); })
        .catch(() => setError("Review codes could not be loaded. Use Refresh to try again."))
        .finally(() => setIsLoading(false)), [fetchRows]);

    useEffect(() => {
        load();
    }, [load]);

    const refresh = () => {
        setIsLoading(true);
        load();
    };

    const approve = async (row: ReviewCodeRow) => {
        setError(null);
        setMessage("");
        setApproving(row.email);
        try {
            const token = await getAccessToken();
            const res = await fetch('/api/referral/review-codes/approve', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`,
                },
                body: JSON.stringify({ email: row.email }),
            });
            if (!res.ok) throw new Error("Approve failed");
            setRows(prev => prev.map(r => r.email === row.email
                ? { ...r, verified: true, verifiedAt: new Date().toISOString() }
                : r));
            setMessage(`Review video approved for ${row.name || row.email}.`);
        } catch {
            setError("That approval didn't go through. Please try again.");
        } finally {
            setApproving(null);
        }
    };

    return (
        <div className={styles.container}>
            <header className={styles.header}>
                <div className={styles.headerTop}>
                    <h1>Review video codes</h1>
                    <button onClick={refresh} className={styles.refreshBtn} disabled={isLoading}>
                        {isLoading ? 'Refreshing...' : 'Refresh'}
                    </button>
                </div>
                <p>
                    Each partner has one code. When their review video arrives on WhatsApp or Instagram,
                    send them their code so they can unlock the next step, or approve them here.
                </p>
            </header>

            {error && <p role="alert">{error}</p>}
            <p role="status">{isLoading ? "Loading review codes…" : message}</p>
            <section className={styles.section}>
                <div role="region" aria-label="Review video codes table" tabIndex={0} className={styles.tableWrapper}>
                    <table className={styles.table}>
                        <caption className="sr-only">Review video codes and approval status</caption>
                        <thead>
                            <tr>
                                <th scope="col">Partner</th>
                                <th scope="col">Phone</th>
                                <th scope="col">Referral code</th>
                                <th scope="col">Review code</th>
                                <th scope="col">Status</th>
                                <th scope="col">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 && !isLoading ? (
                                <tr>
                                    <td colSpan={6} className={styles.emptyRow}>No partners yet.</td>
                                </tr>
                            ) : (
                                rows.map(row => (
                                    <tr key={row.email}>
                                        <td className={styles.authorCol}>
                                            <strong>{row.name || "No name"}</strong>
                                            <div className={styles.jobTitle}>{row.email}</div>
                                        </td>
                                        <td>{row.phone || "-"}</td>
                                        <td>{row.referralCode || "-"}</td>
                                        <td><code>{row.reviewCode}</code></td>
                                        <td>
                                            {row.verified
                                                ? <span className={styles.badgeApproved}>APPROVED</span>
                                                : <span className={styles.badgePending}>WAITING</span>}
                                        </td>
                                        <td>
                                            {row.verified ? (
                                                row.verifiedAt ? new Date(row.verifiedAt).toLocaleDateString() : ""
                                            ) : (
                                                <button
                                                    disabled={approving !== null}
                                                    aria-label={`Approve review video for ${row.name || row.email}`}
                                                    onClick={() => approve(row)}
                                                    className={styles.approveBtn}
                                                >
                                                    Approve
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}

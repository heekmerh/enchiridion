// Referral links and share text, shared by the sign-up welcome screen and the partner dashboard.

const FALLBACK_ORIGIN = "https://www.enchiridion.site";

/** The site the visitor is actually on, so a shared link always opens a domain that serves the site. */
export const siteOrigin = (): string =>
    typeof window === "undefined" ? FALLBACK_ORIGIN : window.location.origin;

/** Opens the home page, where the book, the free sample chapter and the app are; the code is kept for checkout. */
export const referralLink = (code: string): string =>
    `${siteOrigin()}/?ref=${encodeURIComponent(code.trim())}`;

/**
 * Client-side code proposed at sign-up. The database keeps it only if it is unused and matches
 * ^[a-z0-9_-]{3,64}$, so initials are limited to A-Z and six digits keep collisions rare.
 */
export const proposeReferralCode = (name: string): string => {
    const initials = name
        .normalize("NFD")
        .replace(/[^A-Za-z\s]/g, "")
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => part[0])
        .join("")
        .toUpperCase()
        .slice(0, 2) || "RE";
    const digits = Math.floor(100000 + Math.random() * 900000);
    return `${initials}${digits}`;
};

export const referralShareMessage = (code: string): string =>
    [
        "I've been using Enchiridion, the concise medical handbooks and app for medical students and clinicians, and the Enchiridion book is out now.",
        `Buy the book through my link and you get 10% off your first copy: ${referralLink(code)}`,
        "On the same site you can read a free sample chapter first and download the app.",
    ].join("\n\n");

/** Short version for posts that cut long text, such as X. */
export const referralShortMessage = (code: string): string =>
    `Enchiridion's medical handbook and app are out. Get 10% off your first copy of the book through my link: ${referralLink(code)}`;

/** Facebook takes only the link; it shows the site's own preview. Instagram has no share link at all. */
export const facebookShareUrl = (code: string): string =>
    `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(referralLink(code))}`;

export const whatsappShareUrl = (code: string): string =>
    `https://wa.me/?text=${encodeURIComponent(referralShareMessage(code))}`;

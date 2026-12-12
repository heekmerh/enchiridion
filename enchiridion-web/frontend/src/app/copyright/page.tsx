import type { Metadata } from "next";
import CopyrightRequestForm from "@/components/CopyrightRequestForm";
import styles from "@/components/Premium.module.css";

export const metadata: Metadata = { title: "Copyright: credit or removal — Enchiridion" };

export default function CopyrightPage() {
    return (
        <div className={styles.page}>
            <article className={styles.panel}>
                <h1>Copyright: credit or removal</h1>
                <p>
                    Some images and practice questions in Enchiridion came from published sources. If you own one of them
                    and it appears without your permission, tell us below. We will remove it, or credit you, whichever you prefer.
                </p>
                <p>
                    We aim to reply within two working days. You can also email{" "}
                    <a href="mailto:support@enchiridion.site">support@enchiridion.site</a>.
                </p>
                <CopyrightRequestForm />
            </article>
        </div>
    );
}

import type { Metadata } from "next";
import Link from "next/link";
import { confirmSubscription } from "@/app/newsletter/actions";
import { SiteFrame } from "@/components/site-frame";

export const instant = false;

export const metadata: Metadata = { title: "Confirm your subscription · Allens Lane Art Center", robots: { index: false } };

// Confirming takes a button press, so email security scanners that open
// every link cannot confirm on someone's behalf.
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string; done?: string; error?: string }>;
}) {
  const { t = "", done, error } = await searchParams;
  return (
    <SiteFrame>
      <main className="legal-page newsletter-status">
        <p className="eyebrow">Allens Lane mailing list</p>
        {done === "confirmed" ? (
          <>
            <h1>You are subscribed</h1>
            <p>Thank you. Our next email will come to you.</p>
            <p>
              <Link href={`/mailer/preferences?t=${encodeURIComponent(t)}`}>Choose which emails you get</Link>
            </p>
          </>
        ) : (
          <>
            <h1>Confirm your subscription</h1>
            {error ? <p className="form-error">{error}</p> : null}
            <form action={confirmSubscription}>
              <input name="token" type="hidden" value={t} />
              <button className="button button-primary">Yes, subscribe me</button>
            </form>
          </>
        )}
      </main>
    </SiteFrame>
  );
}

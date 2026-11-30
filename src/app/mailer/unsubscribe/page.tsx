import type { Metadata } from "next";
import Link from "next/link";
import { unsubscribeFromPage } from "@/app/newsletter/actions";
import { SiteFrame } from "@/components/site-frame";

export const instant = false;

export const metadata: Metadata = { title: "Unsubscribe · Allens Lane Art Center", robots: { index: false } };

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string; done?: string; error?: string }>;
}) {
  const { t = "", done, error } = await searchParams;
  const preferences = `/mailer/preferences?t=${encodeURIComponent(t)}`;
  return (
    <SiteFrame>
      <main className="legal-page newsletter-status">
        <p className="eyebrow">Allens Lane mailing list</p>
        {done === "unsubscribed" ? (
          <>
            <h1>You are unsubscribed</h1>
            <p>
              You will not get any more marketing emails from Allens Lane. Receipts
              and emails about your registrations still arrive.
            </p>
            <p>
              Changed your mind? <Link href={preferences}>Subscribe again</Link>.
            </p>
          </>
        ) : (
          <>
            <h1>Unsubscribe from Allens Lane emails?</h1>
            {error ? <p className="form-error">{error}</p> : null}
            <form action={unsubscribeFromPage}>
              <input name="token" type="hidden" value={t} />
              <button className="button button-primary">Unsubscribe</button>
            </form>
            <p>
              Or <Link href={preferences}>choose which emails you get</Link> instead.
            </p>
          </>
        )}
      </main>
    </SiteFrame>
  );
}

import type { Metadata } from "next";
import { NewsletterForm } from "@/components/mailer/newsletter-form";
import { SiteFrame } from "@/components/site-frame";

export const instant = false;

export const metadata: Metadata = { title: "Join our mailing list · Allens Lane Art Center" };

export default async function NewsletterPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  const { done, error } = await searchParams;
  return (
    <SiteFrame>
      <main className="catalog-page newsletter-page">
        <section>
          <p className="eyebrow">Stay in touch</p>
          <h1>Join the Allens Lane mailing list</h1>
          <p>
            Hear first about new classes, summer camp, gallery openings,
            concerts and community events. We send a few emails a month.
          </p>
        </section>
        <section className="donation-panel">
          <NewsletterForm done={done} error={error} />
        </section>
      </main>
    </SiteFrame>
  );
}

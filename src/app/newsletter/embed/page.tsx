import type { Metadata } from "next";
import { NewsletterForm } from "@/components/mailer/newsletter-form";

export const instant = false;

export const metadata: Metadata = { title: "Join the Allens Lane mailing list", robots: { index: false } };

// A bare version of the sign-up form for the main website to show in an iframe.
export default async function NewsletterEmbedPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  const { done, error } = await searchParams;
  return (
    <main className="newsletter-embed">
      <h1>Join our mailing list</h1>
      <NewsletterForm done={done} embed error={error} />
    </main>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { beginRegistrationCheckout } from "@/app/checkout/actions";
import {
  AccountCreditField,
  PaymentOptionField,
  PromoCodeField,
} from "@/components/checkout-fields";
import { SiteFrame } from "@/components/site-frame";
import { accountCreditSummary } from "@/lib/account-credit";
import { formatDateRange } from "@/lib/camp";
import { formatPrice } from "@/lib/catalog";
import { activeScholarshipPercent } from "@/lib/scholarships";
import { createClient } from "@/lib/supabase/server";
import "../camp.css";

export const instant = false;

type CampRegistrationRow = {
  id: string;
  status: string;
  price_cents: number;
  aftercare: boolean;
  catalog_items: {
    title: string;
    item_type: string;
    starts_on: string | null;
    ends_on: string | null;
    metadata: Record<string, unknown> | null;
  } | null;
  participants: { first_name: string; last_name: string } | null;
};

export default async function CampCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/camp/checkout");

  const { data } = await supabase
    .from("registrations")
    .select(
      "id,status,price_cents,aftercare,catalog_items!inner(title,item_type,starts_on,ends_on,metadata),participants(first_name,last_name)",
    )
    .eq("account_id", user.sub)
    .eq("catalog_items.item_type", "camp")
    .in("status", ["draft", "pending_payment", "confirmed"])
    .order("created_at", { ascending: true });
  const registrations = (data ?? []) as unknown as CampRegistrationRow[];
  const unpaid = registrations.filter((row) => row.status !== "confirmed");
  const confirmed = registrations.filter((row) => row.status === "confirmed");
  const [scholarshipPercent, credit] = await Promise.all([
    activeScholarshipPercent(supabase, user.sub),
    accountCreditSummary(supabase, user.sub),
  ]);
  const describe = (row: CampRegistrationRow) => {
    const item = row.catalog_items;
    const schedule =
      typeof item?.metadata?.schedule_text === "string" && item.metadata.schedule_text
        ? item.metadata.schedule_text
        : formatDateRange(item?.starts_on ?? null, item?.ends_on ?? null);
    return [
      row.participants ? `${row.participants.first_name} ${row.participants.last_name}` : null,
      schedule,
      row.aftercare ? "with aftercare" : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  return (
    <SiteFrame>
      <main className="camp-checkout">
        <Link className="browse-link" href="/camp#register">
          ← Register another camper
        </Link>
        <p className="eyebrow">Summer camp</p>
        <h1>Confirm your camp weeks</h1>
        {message ? <p className="success-message">{message}</p> : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        {scholarshipPercent && unpaid.length ? (
          <p className="scholarship-note">
            Your {scholarshipPercent}% scholarship is applied automatically at checkout.
          </p>
        ) : null}
        {unpaid.length ? (
          <section className="camp-checkout-list" aria-label="Camp weeks to pay for">
            <p className="small-note">
              A week is held for you once checkout starts and confirmed when payment
              goes through. Each week is paid separately.
            </p>
            {unpaid.map((row) => (
              <article key={row.id}>
                <div>
                  <h2>{row.catalog_items?.title ?? "Camp week"}</h2>
                  <p>{describe(row)}</p>
                  <strong>{formatPrice(row.price_cents)}</strong>
                </div>
                <form action={beginRegistrationCheckout}>
                  <input name="registrationId" type="hidden" value={row.id} />
                  <input name="returnTo" type="hidden" value="camp" />
                  <PromoCodeField />
                  <label className="gift-code-field">
                    Gift certificate code <span>(optional)</span>
                    <input autoCapitalize="characters" name="giftCertificateCode" placeholder="ALAC-XXXX" />
                  </label>
                  <AccountCreditField availableCents={credit?.availableCents ?? null} />
                  <PaymentOptionField priceCents={row.price_cents} />
                  <button className="button button-primary">Pay for this week</button>
                </form>
              </article>
            ))}
          </section>
        ) : (
          <section className="camp-checkout-empty">
            <p>You have no camp weeks waiting for payment.</p>
            <Link className="button button-primary" href="/camp#register">
              Register a camper
            </Link>
          </section>
        )}
        {confirmed.length ? (
          <section className="camp-checkout-confirmed">
            <h2>Confirmed</h2>
            <ul>
              {confirmed.map((row) => (
                <li key={row.id}>
                  <strong>{row.catalog_items?.title ?? "Camp week"}</strong> · {describe(row)}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </SiteFrame>
  );
}

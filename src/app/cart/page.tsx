import { CartContents } from "@/components/cart";
import { accountCreditSummary } from "@/lib/account-credit";
import { SiteFrame } from "@/components/site-frame";
import { createClient } from "@/lib/supabase/server";
import { activeScholarshipPercent } from "@/lib/scholarships";

export const instant = false;

export default async function CartPage() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  const { data: registrations } = user
    ? await supabase
        .from("registrations")
        .select("id,catalog_item_id,status")
        .eq("account_id", user.sub)
        .in("status", ["draft", "confirmed"])
    : { data: [] };
  const cartRegistrations = (registrations ?? []).map((registration) => ({
    id: registration.id,
    catalogItemId: registration.catalog_item_id,
    status: registration.status as "draft" | "confirmed",
  }));
  const scholarshipPercent = user
    ? await activeScholarshipPercent(supabase, user.sub)
    : null;
  const credit = user ? await accountCreditSummary(supabase, user.sub) : null;
  return (
    <SiteFrame>
      <main className="cart-page">
        <p className="eyebrow">Your selections</p>
        <CartContents
          signedIn={Boolean(user)}
          registrations={cartRegistrations}
          scholarshipPercent={scholarshipPercent}
          creditCents={credit?.availableCents ?? null}
        />
      </main>
    </SiteFrame>
  );
}

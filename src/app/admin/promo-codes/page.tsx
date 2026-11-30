import Link from "next/link";
import { redirect } from "next/navigation";
import {
  createPromoCode,
  setPromoCodeActive,
} from "@/app/admin/discount-actions";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const shortDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "America/New_York",
});

export default async function PromoCodesPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/promo-codes");
  const { data: role } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", claims.claims.sub)
    .maybeSingle();
  if (!role) redirect("/admin");
  const { data: codes } = await supabase
    .from("promo_codes")
    .select(
      "id,code,description,discount_type,percent_off,amount_off_cents,applies_to,min_subtotal_cents,starts_at,ends_at,max_redemptions,max_per_account,is_active,created_at",
    )
    .order("created_at", { ascending: false });
  const { data: applications } = await supabase
    .from("discount_applications")
    .select("promo_code_id,amount_cents")
    .eq("source", "promo")
    .eq("status", "applied");
  const usage = new Map<string, { count: number; cents: number }>();
  for (const row of applications ?? []) {
    if (!row.promo_code_id) continue;
    const current = usage.get(row.promo_code_id) ?? { count: 0, cents: 0 };
    usage.set(row.promo_code_id, {
      count: current.count + 1,
      cents: current.cents + row.amount_cents,
    });
  }
  const now = new Date().toISOString();

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Discounts</p>
          <h1>Promo codes</h1>
        </div>
        <Link className="admin-home" href="/admin">
          Staff portal
        </Link>
      </header>
      <p className="admin-page-intro">
        Customers enter promo codes at checkout. Codes are checked on the
        server, so limits and dates are always enforced.
      </p>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}

      <section className="admin-table promo-table">
        <div className="admin-table-head">
          <span>Code</span>
          <span>Discount</span>
          <span>Applies to</span>
          <span>Used</span>
          <span>Status</span>
        </div>
        {codes?.length ? (
          codes.map((code) => {
            const used = usage.get(code.id) ?? { count: 0, cents: 0 };
            const expired = Boolean(code.ends_at && code.ends_at <= now);
            const scheduled = Boolean(code.starts_at && code.starts_at > now);
            const state = !code.is_active
              ? "off"
              : expired
                ? "expired"
                : scheduled
                  ? "scheduled"
                  : "active";
            return (
              <div className="admin-table-row" key={code.id}>
                <strong>
                  {code.code}
                  {code.description ? (
                    <small className="admin-row-note">{code.description}</small>
                  ) : null}
                </strong>
                <span>
                  {code.discount_type === "percent"
                    ? `${code.percent_off}% off`
                    : `${money.format((code.amount_off_cents ?? 0) / 100)} off`}
                  {code.min_subtotal_cents ? (
                    <small className="admin-row-note">
                      Min. {money.format(code.min_subtotal_cents / 100)}
                    </small>
                  ) : null}
                </span>
                <span>
                  {(code.applies_to as string[]).join(", ")}
                  {code.starts_at || code.ends_at ? (
                    <small className="admin-row-note">
                      {code.starts_at
                        ? `From ${shortDate.format(new Date(code.starts_at))}`
                        : ""}
                      {code.starts_at && code.ends_at ? " · " : ""}
                      {code.ends_at
                        ? `Ends ${shortDate.format(new Date(new Date(code.ends_at).getTime() - 1))}`
                        : ""}
                    </small>
                  ) : null}
                </span>
                <span>
                  {used.count}
                  {code.max_redemptions ? ` of ${code.max_redemptions}` : ""}
                  <small className="admin-row-note">
                    {money.format(used.cents / 100)} saved
                    {code.max_per_account
                      ? ` · ${code.max_per_account} per family`
                      : ""}
                  </small>
                </span>
                <span>
                  <i
                    className={`status-dot ${state === "active" ? "published" : "draft"}`}
                  />
                  {state}
                  <form action={setPromoCodeActive}>
                    <input name="promoCodeId" type="hidden" value={code.id} />
                    <input
                      name="active"
                      type="hidden"
                      value={code.is_active ? "false" : "true"}
                    />
                    <button className="admin-home">
                      {code.is_active ? "Turn off" : "Turn on"}
                    </button>
                  </form>
                </span>
              </div>
            );
          })
        ) : (
          <p className="admin-empty">
            No promo codes yet. Create the first one below.
          </p>
        )}
      </section>

      <form action={createPromoCode} className="admin-form">
        <h2>Create a promo code</h2>
        <div className="admin-form-grid">
          <label>
            Code
            <input
              autoCapitalize="characters"
              maxLength={30}
              name="code"
              pattern="[A-Za-z0-9\-]{3,30}"
              placeholder="SPRING25"
              required
            />
          </label>
          <label>
            Internal description
            <input name="description" placeholder="Spring open house" />
          </label>
          <label>
            Discount type
            <select defaultValue="percent" name="discountType">
              <option value="percent">Percent off</option>
              <option value="fixed">Dollar amount off</option>
            </select>
          </label>
          <label>
            Percent off (for percent codes)
            <input max={100} min={1} name="percentOff" type="number" />
          </label>
          <label>
            Dollars off (for dollar codes)
            <input inputMode="decimal" name="amountOff" placeholder="25.00" />
          </label>
          <label>
            Minimum purchase (USD)
            <input inputMode="decimal" name="minSubtotal" placeholder="Optional" />
          </label>
          <label>
            Starts on
            <input name="startsOn" type="date" />
          </label>
          <label>
            Last day
            <input name="endsOn" type="date" />
          </label>
          <label>
            Total uses allowed
            <input min={1} name="maxRedemptions" placeholder="Unlimited" type="number" />
          </label>
          <label>
            Uses per family
            <input min={1} name="maxPerAccount" placeholder="Unlimited" type="number" />
          </label>
        </div>
        <fieldset className="admin-checkboxes">
          <legend>Applies to</legend>
          {[
            ["class", "Classes"],
            ["camp", "Summer camp"],
            ["product", "Shop products"],
            ["membership", "Memberships"],
          ].map(([value, label]) => (
            <label key={value}>
              <input defaultChecked name="appliesTo" type="checkbox" value={value} />
              {label}
            </label>
          ))}
        </fieldset>
        <button className="button button-primary">Create promo code</button>
      </form>
    </main>
  );
}

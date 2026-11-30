import Link from "next/link";
import { redirect } from "next/navigation";
import { adjustAccountCredit, convertRegistrationToCredit } from "@/app/admin/account-credit/actions";
import { CREDIT_KIND_LABELS, accountCreditSummary } from "@/lib/account-credit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const shortDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });

export default async function AccountCreditPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string; q?: string; message?: string; error?: string }>;
}) {
  const { account, q, message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/account-credit");
  const { data: role } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", claims.claims.sub)
    .maybeSingle();
  if (!role) redirect("/admin");

  const search = (q ?? "").trim();
  const [{ data: matches }, { data: ledger }] = await Promise.all([
    search
      ? supabase.from("profiles").select("id,full_name").ilike("full_name", `%${search.replace(/[%_]/g, "")}%`).order("full_name").limit(25)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
    supabase.from("account_credit_entries").select("account_id,amount_cents").limit(5000),
  ]);
  const balances = new Map<string, number>();
  for (const row of ledger ?? []) balances.set(row.account_id, (balances.get(row.account_id) ?? 0) + row.amount_cents);
  const withCredit = [...balances.entries()].filter(([, cents]) => cents > 0);
  const { data: creditProfiles } = withCredit.length
    ? await supabase.from("profiles").select("id,full_name").in("id", withCredit.map(([id]) => id))
    : { data: [] as { id: string; full_name: string }[] };
  const nameOf = new Map((creditProfiles ?? []).map((profile) => [profile.id, profile.full_name]));

  let selected: {
    id: string;
    name: string;
    email: string | null;
    balanceCents: number;
    availableCents: number;
  } | null = null;
  let entries: { id: string; amount_cents: number; kind: string; note: string | null; created_at: string }[] = [];
  let classes: { id: string; price_cents: number; title: string; participant: string }[] = [];
  if (account && /^[0-9a-f-]{36}$/i.test(account)) {
    const [{ data: profile }, summary, { data: entryRows }, { data: registrationRows }, userResult] = await Promise.all([
      supabase.from("profiles").select("id,full_name").eq("id", account).maybeSingle(),
      accountCreditSummary(supabase, account),
      supabase
        .from("account_credit_entries")
        .select("id,amount_cents,kind,note,created_at")
        .eq("account_id", account)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("registrations")
        .select("id,price_cents,catalog_items(title),participants(first_name,last_name)")
        .eq("account_id", account)
        .eq("status", "confirmed")
        .order("created_at", { ascending: false }),
      createAdminClient().auth.admin.getUserById(account).catch(() => null),
    ]);
    if (profile) {
      selected = {
        id: profile.id,
        name: profile.full_name || "Allens Lane customer",
        email: userResult?.data?.user?.email ?? null,
        ...summary,
      };
      entries = entryRows ?? [];
      classes = (registrationRows ?? []).map((row) => {
        const item = row.catalog_items as { title?: string } | null;
        const person = row.participants as { first_name?: string; last_name?: string } | null;
        return {
          id: row.id,
          price_cents: row.price_cents,
          title: item?.title ?? "Class",
          participant: [person?.first_name, person?.last_name].filter(Boolean).join(" "),
        };
      });
    }
  }

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Account credit</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin">
            Staff portal
          </Link>
          <Link className="admin-home" href="/admin/customers">
            Customers
          </Link>
        </div>
      </header>
      <p className="admin-page-intro">
        When a family cannot use a class they paid for, turn it into credit on
        their account instead of a refund. The class is cancelled, the seat
        opens up, and the family can spend the credit at checkout on any class
        or camp for anyone in the household, a shop item or a membership.
      </p>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}

      <form className="box-office-picker" method="get">
        <label>
          Find a household by name
          <input defaultValue={search} name="q" placeholder="Last or first name" />
        </label>
        <button className="button">Search</button>
      </form>
      {search ? (
        <section className="admin-table">
          {matches?.length ? (
            matches.map((profile) => (
              <div className="admin-table-row" key={profile.id}>
                <strong>
                  <Link href={`/admin/account-credit?account=${profile.id}`}>{profile.full_name || "Allens Lane customer"}</Link>
                </strong>
                <span>{money.format((balances.get(profile.id) ?? 0) / 100)} credit</span>
              </div>
            ))
          ) : (
            <p className="admin-empty">Nobody matches “{search}”.</p>
          )}
        </section>
      ) : null}

      {selected ? (
        <>
          <section className="admin-review">
            <h2>
              {selected.name}
              <small className="admin-row-note">{selected.email}</small>
            </h2>
            <dl className="box-office-drawer">
              <div>
                <dt>Credit balance</dt>
                <dd>{money.format(selected.balanceCents / 100)}</dd>
              </div>
              <div>
                <dt>Available now</dt>
                <dd>
                  {money.format(selected.availableCents / 100)}
                  {selected.availableCents < selected.balanceCents ? <small> · rest is in an open checkout</small> : null}
                </dd>
              </div>
            </dl>
          </section>

          <section className="admin-form">
            <h2>Turn an unused class into credit</h2>
            {classes.length ? (
              classes.map((row) => (
                <form action={convertRegistrationToCredit} className="box-office-actions" key={row.id}>
                  <input name="accountId" type="hidden" value={selected.id} />
                  <input name="registrationId" type="hidden" value={row.id} />
                  <strong>
                    {row.title}
                    {row.participant ? ` · ${row.participant}` : ""}
                  </strong>
                  <label>
                    Credit ($)
                    <input defaultValue={(row.price_cents / 100).toFixed(2)} inputMode="decimal" name="amount" required />
                  </label>
                  <label>
                    Reason
                    <input maxLength={500} name="note" placeholder="Schedule conflict" />
                  </label>
                  <button className="button">Cancel class and add credit</button>
                </form>
              ))
            ) : (
              <p>This household has no confirmed classes or camps.</p>
            )}
            <p className="small-note">
              Use the amount the family actually paid if they used a discount or
              gift certificate. Classes on an unfinished payment plan cannot be
              converted.
            </p>
          </section>

          <form action={adjustAccountCredit} className="admin-form">
            <input name="accountId" type="hidden" value={selected.id} />
            <h2>Add or remove credit</h2>
            <div className="admin-form-grid">
              <label>
                Change
                <select name="direction">
                  <option value="add">Add credit</option>
                  <option value="remove">Remove credit</option>
                </select>
              </label>
              <label>
                Amount ($)
                <input inputMode="decimal" name="amount" required />
              </label>
            </div>
            <label>
              Reason (the family sees this)
              <input maxLength={500} minLength={3} name="note" required />
            </label>
            <button className="button button-primary">Save change</button>
          </form>

          <section className="admin-table">
            <div className="admin-table-head">
              <span>Date</span>
              <span>Type</span>
              <span>Amount</span>
              <span>Note</span>
              <span />
            </div>
            {entries.length ? (
              entries.map((entry) => (
                <div className="admin-table-row" key={entry.id}>
                  <strong>{shortDate.format(new Date(entry.created_at))}</strong>
                  <span>{CREDIT_KIND_LABELS[entry.kind] ?? entry.kind}</span>
                  <span>
                    {entry.amount_cents > 0 ? "+" : "−"}
                    {money.format(Math.abs(entry.amount_cents) / 100)}
                  </span>
                  <span>{entry.note}</span>
                  <span />
                </div>
              ))
            ) : (
              <p className="admin-empty">No credit history yet.</p>
            )}
          </section>
        </>
      ) : (
        <section className="admin-table">
          <div className="admin-table-head">
            <span>Households with credit</span>
            <span>Balance</span>
            <span />
            <span />
            <span />
          </div>
          {withCredit.length ? (
            withCredit
              .sort((a, b) => b[1] - a[1])
              .map(([id, cents]) => (
                <div className="admin-table-row" key={id}>
                  <strong>
                    <Link href={`/admin/account-credit?account=${id}`}>{nameOf.get(id) || "Allens Lane customer"}</Link>
                  </strong>
                  <span>{money.format(cents / 100)}</span>
                  <span />
                  <span />
                  <span />
                </div>
              ))
          ) : (
            <p className="admin-empty">No household has credit right now.</p>
          )}
        </section>
      )}
    </main>
  );
}

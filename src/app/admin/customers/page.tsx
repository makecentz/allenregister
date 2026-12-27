import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";
import type { CustomerAccount } from "@/lib/account-hold";
import { loadCustomerTotals } from "@/lib/customer-totals";
import { CustomerTotalsPanel } from "@/app/admin/customer-totals-panel";

export const instant = false;

type CustomerRegistration = { account_id: string; status: string; price_cents: number };
type CustomerOrder = {
  account_id: string;
  status: string;
  subtotal_cents: number;
};
type CustomerTicketOrder = {
  account_id: string | null;
  status: string;
  total_cents: number;
};

const shortDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });

function AccountList({ accounts }: { accounts: CustomerAccount[] }) {
  return (
    <div className="admin-table account-search-table">
      <div className="admin-table-head">
        <span>Name</span>
        <span>Email</span>
        <span>Phone</span>
        <span>Flag</span>
      </div>
      {accounts.map((account) => (
        <div className="admin-table-row" key={account.account_id}>
          <strong>
            <Link href={`/admin/customers/${account.account_id}`}>{account.full_name || "Allens Lane customer"}</Link>
          </strong>
          <span>{account.email ?? "—"}</span>
          <span>{account.phone ?? "—"}</span>
          <span>
            {account.flagged_at ? (
              <>
                <small className="flag-badge">Call the office</small> since {shortDate.format(new Date(account.flagged_at))}
              </>
            ) : account.is_staff ? (
              "Staff"
            ) : (
              "—"
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

type ListedAccount = {
  account_id: string;
  full_name: string;
  email: string | null;
  children: number;
  imported: boolean;
  total: number;
};
const PAGE_SIZE = 50;

function listHref(childrenOnly: boolean, page: number) {
  const query = new URLSearchParams();
  if (childrenOnly) query.set("children", "1");
  if (page > 1) query.set("page", String(page));
  return `/admin/customers${query.size ? `?${query}` : ""}#all-accounts`;
}

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; children?: string; page?: string }>;
}) {
  const { q, children, page: pageParam } = await searchParams;
  const search = (q ?? "").trim();
  const childrenOnly = children === "1";
  const page = Math.min(Math.max(Number.parseInt(pageParam ?? "1", 10) || 1, 1), 10000);
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/admin/customers");
  await requirePagePermission(supabase, user.sub, "customers");

  const [
    { data: flaggedRows, error: flaggedError },
    { data: matchRows, error: searchError },
    { data: listedRows, error: listError },
    { totals, error: totalsError },
  ] = await Promise.all([
    supabase.rpc("find_customer_accounts", { p_search: "" }),
    search
      ? supabase.rpc("find_customer_accounts", { p_search: search })
      : Promise.resolve({ data: [], error: null }),
    supabase.rpc("list_customer_accounts", {
      p_children_only: childrenOnly,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    }),
    loadCustomerTotals(supabase),
  ]);
  const listed = (listedRows ?? []) as ListedAccount[];
  const listedTotal = Number(listed[0]?.total ?? 0);
  const lastPage = Math.max(Math.ceil(listedTotal / PAGE_SIZE), 1);
  const flagged = (flaggedRows ?? []) as CustomerAccount[];
  const matches = (matchRows ?? []) as CustomerAccount[];
  const flaggedIds = new Set(flagged.map((account) => account.account_id));

  const [{ data: registrations }, { data: orders }, { data: ticketOrders }] =
    await Promise.all([
      supabase.from("registrations").select("account_id,status,price_cents").limit(2000),
      supabase
        .from("orders")
        .select("account_id,status,subtotal_cents")
        .limit(2000),
      supabase
        .from("ticket_orders")
        .select("account_id,status,total_cents")
        .limit(2000),
    ]);
  const registrationRows = (registrations ?? []) as CustomerRegistration[];
  const orderRows = (orders ?? []) as CustomerOrder[];
  const ticketRows = (ticketOrders ?? []) as CustomerTicketOrder[];
  const accountIds = [
    ...new Set([
      ...registrationRows.map((row) => row.account_id),
      ...orderRows.map((row) => row.account_id),
      ...ticketRows.map((row) => row.account_id),
    ]),
  ].filter((id): id is string => Boolean(id));
  const { data: profiles } = accountIds.length
    ? await supabase
        .from("profiles")
        .select("id,full_name,created_at")
        .in("id", accountIds)
        .order("created_at", { ascending: false })
    : { data: [] };
  const customers = (profiles ?? []).map((profile) => {
    const customerRegistrations = registrationRows.filter(
      (row) => row.account_id === profile.id,
    );
    const customerOrders = orderRows.filter(
      (row) => row.account_id === profile.id && row.status === "paid",
    );
    const customerTickets = ticketRows.filter(
      (row) => row.account_id === profile.id && row.status === "paid",
    );
    return {
      ...profile,
      registrations: customerRegistrations.length,
      confirmed: customerRegistrations.filter(
        (row) => row.status === "confirmed",
      ).length,
      purchases:
        customerRegistrations
          .filter((row) => row.status === "confirmed")
          .reduce((sum, row) => sum + row.price_cents, 0) +
        customerOrders.reduce((sum, row) => sum + row.subtotal_cents, 0) +
        customerTickets.reduce((sum, row) => sum + row.total_cents, 0),
    };
  });

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Customers</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin">
            Dashboard
          </Link>
          <Link className="button button-primary" href="/admin/reports">
            Open reports
          </Link>
        </div>
      </header>
      <p className="admin-page-intro">
        Every customer account, including everyone from the old system. Customer passwords and authentication
        data are never displayed.
      </p>
      {totals ? <CustomerTotalsPanel totals={totals} /> : null}
      {totalsError ? <p className="form-error">Customer totals could not load: {totalsError.message}</p> : null}
      {flaggedError || searchError ? (
        <p className="form-error">Account search and flags could not load: {(flaggedError ?? searchError)?.message}</p>
      ) : null}
      <form className="box-office-picker" method="get">
        <label>
          Find an account by full name, email or phone number
          <input defaultValue={search} name="q" />
        </label>
        <button className="button">Search</button>
        {search ? (
          <Link className="admin-home" href="/admin/customers">
            Clear
          </Link>
        ) : null}
      </form>
      {search && !searchError ? (
        matches.length ? (
          <AccountList accounts={matches} />
        ) : (
          <p className="admin-empty">No account matches “{search}”.</p>
        )
      ) : null}
      {flagged.length ? (
        <>
          <h2 className="admin-section-title">Flagged to call the office</h2>
          <AccountList accounts={flagged} />
        </>
      ) : null}
      <h2 className="admin-section-title" id="all-accounts">
        All accounts
      </h2>
      <p className="admin-page-intro">
        {childrenOnly ? (
          <>
            Showing accounts with children. <Link href={listHref(false, 1)}>Show every account</Link>
          </>
        ) : (
          <>
            Showing every account. <Link href={listHref(true, 1)}>Show only accounts with children</Link>
          </>
        )}
      </p>
      {listError ? <p className="form-error">The account list could not load: {listError.message}</p> : null}
      {listed.length ? (
        <>
          <div className="admin-table account-search-table">
            <div className="admin-table-head">
              <span>Name</span>
              <span>Email</span>
              <span>Children</span>
              <span>Source</span>
            </div>
            {listed.map((account) => (
              <div className="admin-table-row" key={account.account_id}>
                <strong>
                  <Link href={`/admin/customers/${account.account_id}`}>{account.full_name || "Allens Lane customer"}</Link>
                </strong>
                <span>{account.email ?? "—"}</span>
                <span>{account.children || "—"}</span>
                <span>{account.imported ? "Old system" : "Signed up here"}</span>
              </div>
            ))}
          </div>
          <p className="admin-page-intro">
            {page > 1 ? <Link href={listHref(childrenOnly, page - 1)}>← Previous</Link> : null} Page {page} of {lastPage} (
            {listedTotal.toLocaleString("en-US")} accounts){" "}
            {page < lastPage ? <Link href={listHref(childrenOnly, page + 1)}>Next →</Link> : null}
          </p>
        </>
      ) : listError ? null : (
        <p className="admin-empty">
          No accounts on this page. <Link href={listHref(childrenOnly, 1)}>Back to the first page</Link>
        </p>
      )}
      <h2 className="admin-section-title">Customers with activity here</h2>
      <section className="report-grid">
        <article>
          <span>Active customers</span>
          <strong>{customers.length}</strong>
        </article>
        <article>
          <span>With registrations</span>
          <strong>
            {customers.filter((customer) => customer.registrations > 0).length}
          </strong>
        </article>
        <article>
          <span>With paid purchases</span>
          <strong>
            {customers.filter((customer) => customer.purchases > 0).length}
          </strong>
        </article>
        <article>
          <span>Purchase total</span>
          <strong>
            $
            {(
              customers.reduce((sum, customer) => sum + customer.purchases, 0) /
              100
            ).toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </strong>
        </article>
      </section>
      <section className="admin-table customer-table">
        <div className="admin-table-head">
          <span>Customer</span>
          <span>Confirmed programs</span>
          <span>All registrations</span>
          <span>Paid purchases</span>
          <span>Joined</span>
        </div>
        {customers.length ? (
          customers.map((customer) => (
            <div className="admin-table-row" key={customer.id}>
              <strong>
                <Link href={`/admin/customers/${customer.id}`}>
                  {customer.full_name || "Allens Lane customer"}
                </Link>
                {flaggedIds.has(customer.id) ? <small className="flag-badge">Call the office</small> : null}
              </strong>
              <span>{customer.confirmed}</span>
              <span>{customer.registrations}</span>
              <span>${(customer.purchases / 100).toFixed(2)}</span>
              <span>
                {new Intl.DateTimeFormat("en-US", {
                  dateStyle: "medium",
                }).format(new Date(customer.created_at))}
              </span>
            </div>
          ))
        ) : (
          <p className="admin-empty">
            Customer records will appear as people register, shop, or purchase
            tickets.
          </p>
        )}
      </section>
    </main>
  );
}

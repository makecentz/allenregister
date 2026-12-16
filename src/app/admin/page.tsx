import Link from "next/link";
import { deleteDemoData, loadDemoData } from "@/app/admin/demo-actions";
import { redirect } from "next/navigation";
import { can, type Permission } from "@/lib/permissions";
import { loadStaffAccess } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";
import { taskDates, TASK_STATUSES } from "@/lib/staff-tasks";

export const instant = false;

type RegistrationMetric = {
  account_id: string;
  status: string;
  price_cents: number;
  created_at: string;
  catalog_items: { item_type?: string } | null;
};
type TicketOrderMetric = {
  account_id: string;
  status: string;
  total_cents: number;
  created_at: string;
};
type CommerceOrderMetric = {
  account_id: string;
  status: string;
  subtotal_cents: number;
  created_at: string;
};
type DonationMetric = { account_id: string; status: string; amount_cents: number; created_at: string };

const DASHBOARD_LINKS: {
  href: string;
  title: string;
  description: string;
  permission: Permission | readonly Permission[];
  pro?: boolean;
  // Most-used areas, shown at the top of the dashboard above a divider.
  top?: boolean;
}[] = [
  { href: "/admin/classes", title: "Classes", description: "Manage course catalog and schedules", permission: "catalog" },
  { href: "/admin/camp", title: "Summer camp", description: "Manage camp sessions and capacity", permission: "catalog", top: true },
  { href: "/admin/events", title: "Events", description: "Create productions and ticket tiers", permission: "catalog", pro: true },
  { href: "/admin/ticket-orders", title: "Ticket orders", description: "Review sales and attendance", permission: "orders" },
  { href: "/admin/box-office", title: "Box office", description: "Sell tickets in person and exchange tickets", permission: "box_office" },
  { href: "/admin/account-credit", title: "Account credit", description: "Turn unused classes into household credit", permission: "account_credit" },
  { href: "/admin/mailer", title: "Allens Lane Mailer", description: "Newsletters, automations and the mailing list", permission: "mailer", pro: true },
  { href: "/admin/check-in", title: "Check-in", description: "Scan or enter ticket codes", permission: "check_in" },
  { href: "/admin/attendance", title: "Attendance", description: "Track class and camp participation", permission: "attendance", top: true },
  { href: "/admin/waitlist", title: "Waitlists", description: "Offer and manage program spaces", permission: "waitlist" },
  { href: "/admin/communications", title: "Email students", description: "Send updates to confirmed households", permission: "communications" },
  { href: "/admin/reports", title: "Reports", description: "Export rosters and review activity", permission: "reports", top: true },
  { href: "/admin/reports/builder", title: "Report builder", description: "Build, save and print your own reports from the database", permission: "report_builder" },
  { href: "/admin/financials", title: "Financials", description: "Review revenue, print financial reports, and export to QuickBooks", permission: "reports", top: true },
  { href: "/admin/products", title: "Shop", description: "Add and edit shop products", permission: "products" },
  { href: "/admin/inventory", title: "Inventory", description: "Stock levels, shipments and low-stock alerts", permission: ["inventory_receive", "inventory_adjust"] },
  { href: "/admin/inventory/receive", title: "Receive a shipment", description: "Log a delivery so shop stock goes up", permission: "inventory_receive" },
  { href: "/admin/orders", title: "Orders", description: "Review shop and membership purchases", permission: "orders" },
  { href: "/admin/memberships", title: "Memberships", description: "Manage plans and paid members", permission: "memberships", top: true },
  { href: "/admin/customers", title: "Customers", description: "Review household activity and purchases", permission: "customers", top: true },
  { href: "/admin/instructors", title: "Instructors", description: "Manage public teaching profiles", permission: "catalog" },
  { href: "/admin/funds", title: "Giving", description: "Manage donation funds", permission: "donations" },
  { href: "/admin/promo-codes", title: "Promo codes", description: "Create and track checkout discounts", permission: "discounts" },
  { href: "/admin/scholarships", title: "Scholarships", description: "Review applications and awards", permission: "scholarships" },
  { href: "/admin/payment-plans", title: "Payment plans", description: "Track monthly tuition payments", permission: "payment_plans" },
  { href: "/admin/audit-log", title: "Audit log", description: "See who changed what, and when", permission: "audit_log" },
];

function dayLabel(value: string) {
  return new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(
    new Date(value),
  );
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/admin");
  const access = await loadStaffAccess(supabase, user.sub);
  if (!access)
    return (
      <main className="admin-page">
        <Link href="/">← Back to home</Link>
        <section className="admin-access">
          <p className="eyebrow">Allens Lane staff</p>
          <h1>Access pending</h1>
          <p>
            Your account is active, but it has not yet been assigned a staff
            role. Ask the super user to activate access.
          </p>
          <Link className="button button-primary" href="/account">
            Go to my account
          </Link>
        </section>
      </main>
    );

  const { today: taskToday, weekAhead } = taskDates();
  const staffAssignments = `responsible.eq.${user.sub},accountable.eq.${user.sub}`;
  const reminderCount = () => supabase.from("staff_tasks").select("id", { count: "exact", head: true })
    .neq("status", "done").or(staffAssignments);
  const [{ count: overdueTasks }, { count: upcomingTasks }, dailyTasks] = await Promise.all([
    reminderCount().lt("due_on", taskToday),
    reminderCount().gte("due_on", taskToday).lte("due_on", weekAhead),
    supabase.from("staff_tasks").select("id,title,status,due_on")
      .neq("status", "done").or(staffAssignments).lte("due_on", taskToday)
      .order("due_on").order("title").order("id").limit(5),
  ]);
  const tasksAtAGlance = (
    <section className="dashboard-daily-tasks" aria-labelledby="dashboard-daily-tasks-title">
      <div className="dashboard-daily-tasks-heading">
        <div>
          <h2 id="dashboard-daily-tasks-title">Tasks at a glance</h2>
          <p>Overdue tasks and tasks due today that you lead.</p>
        </div>
        <Link className="button" href="/admin/tasks?view=mine">See more tasks</Link>
      </div>
      {dailyTasks.error ? (
        <p role="alert">Today’s tasks couldn’t load.</p>
      ) : dailyTasks.data?.length ? (
        <ul>
          {dailyTasks.data.map((task) => (
            <li key={task.id}>
              <Link href={`/admin/tasks?view=mine&task=${task.id}`}>{task.title}</Link>
              <span>{TASK_STATUSES[task.status as keyof typeof TASK_STATUSES]}</span>
              <time dateTime={task.due_on}>
                {task.due_on < taskToday ? "Overdue" : "Due today"}
              </time>
            </li>
          ))}
        </ul>
      ) : <p>You have no overdue tasks or tasks due today.</p>}
    </section>
  );
  const links = DASHBOARD_LINKS.filter((link) => can(access, link.permission));
  // Top tiles follow the order staff asked for, not the list order above.
  const TOP_ORDER = ["/admin/camp", "/admin/customers", "/admin/financials", "/admin/reports", "/admin/attendance", "/admin/memberships"];
  const topLinks = links.filter((link) => link.top)
    .sort((a, b) => TOP_ORDER.indexOf(a.href) - TOP_ORDER.indexOf(b.href));
  const otherLinks = links.filter((link) => !link.top);
  const linkTile = (link: (typeof links)[number]) => (
    <Link href={link.href} key={link.href}>
      {link.pro && <span className="dashboard-pro-banner">Pro feature</span>}
      <strong>{link.title}</strong>
      <span>{link.description}</span>
    </Link>
  );
  const { count: demoRecords } = access.isSuperAdmin
    ? await supabase.from("demo_records").select("record_id", { count: "exact", head: true })
    : { count: 0 };
  const notices = (
    <>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
    </>
  );
  const linkSection = (
    <section className="dashboard-links">
      <Link className="dashboard-task-tile" href="/admin/tasks">
        <strong>Tasks &amp; reminders</strong>
        <span>{overdueTasks === null || upcomingTasks === null
          ? "Open the staff task board"
          : `${overdueTasks} overdue · ${upcomingTasks} due in the next 7 days`}</span>
      </Link>
      {access.isSuperAdmin ? (
        <Link href="/admin/staff">
          <strong>Admins &amp; permissions</strong>
          <span>Make people admins and choose what they can do</span>
        </Link>
      ) : null}
      {topLinks.map(linkTile)}
      <hr className="dashboard-links-divider" aria-hidden="true" />
      {access.isSuperAdmin ? (
        <div className="dashboard-demo-tile">
          <strong>Demo data</strong>
          <span>
            {demoRecords
              ? "Demo families, campers and camp purchases are loaded. Delete them before going live."
              : "Load 4 fake families (one camper per age group) with paid camp weeks to try things out."}
          </span>
          {demoRecords ? (
            <form action={deleteDemoData}>
              <button className="button button-danger">Delete demo data</button>
            </form>
          ) : (
            <form action={loadDemoData}>
              <button className="button button-primary">Load demo data</button>
            </form>
          )}
        </div>
      ) : null}
      {otherLinks.map(linkTile)}
    </section>
  );

  // Admins without the Reports permission see only their own areas, not
  // sales and revenue figures.
  if (!can(access, "reports"))
    return (
      <main className="admin-page">
        <header className="admin-header">
          <div>
            <p className="eyebrow">Allens Lane staff portal</p>
            <h1>Admin dashboard</h1>
          </div>
          <div>
            <Link className="admin-home" href="/">
              View website
            </Link>
          </div>
        </header>
        <p className="admin-page-intro">
          {links.length
            ? "These are the parts of the staff portal you can use. Ask the super user if you need access to something else."
            : "Your admin account does not have any permissions yet. Ask the super user to choose what you can do."}
        </p>
        {notices}
        {tasksAtAGlance}
        {linkSection}
      </main>
    );

  const [
    { count: offeringCount },
    { count: publishedCount },
    { count: classCount },
    { count: eventCount },
    { data: registrations },
    { data: ticketOrders },
    { data: commerceOrders },
    { data: donations },
    { count: issuedTicketCount },
    { data: recentItems },
  ] = await Promise.all([
    supabase.from("catalog_items").select("id", { count: "exact", head: true }),
    supabase
      .from("catalog_items")
      .select("id", { count: "exact", head: true })
      .eq("status", "published"),
    supabase
      .from("catalog_items")
      .select("id", { count: "exact", head: true })
      .eq("item_type", "class")
      .eq("status", "published"),
    supabase
      .from("catalog_items")
      .select("id", { count: "exact", head: true })
      .eq("item_type", "event")
      .eq("status", "published"),
    supabase
      .from("registrations")
      .select("account_id,status,price_cents,created_at,catalog_items(item_type)"),
    supabase
      .from("ticket_orders")
      .select("account_id,status,total_cents,created_at")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("orders")
      .select("account_id,status,subtotal_cents,created_at")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("donations")
      .select("account_id,status,amount_cents,created_at")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("tickets")
      .select("id", { count: "exact", head: true })
      .in("status", ["issued", "checked_in"]),
    supabase
      .from("catalog_items")
      .select("id,title,item_type,status,starts_on,price_cents")
      .order("created_at", { ascending: false })
      .limit(6),
  ]);

  const registrationRows = (registrations ??
    []) as unknown as RegistrationMetric[];
  const orderRows = (ticketOrders ?? []) as TicketOrderMetric[];
  const commerceRows = (commerceOrders ?? []) as CommerceOrderMetric[];
  const donationRows = (donations ?? []) as DonationMetric[];
  const customerIds = new Set([
    ...registrationRows.map((registration) => registration.account_id),
    ...orderRows.map((order) => order.account_id),
    ...commerceRows.map((order) => order.account_id),
    ...donationRows.map((donation) => donation.account_id),
  ]);
  const confirmedRegistrations = registrationRows.filter(
    (registration) => registration.status === "confirmed",
  ).length;
  const pendingRegistrations = registrationRows.filter(
    (registration) =>
      registration.status === "draft" ||
      registration.status === "pending_payment",
  ).length;
  const ticketRevenue = orderRows
    .filter((order) => order.status === "paid")
    .reduce((sum, order) => sum + order.total_cents, 0);
  const commerceRevenue = commerceRows
    .filter((order) => order.status === "paid")
    .reduce((sum, order) => sum + order.subtotal_cents, 0);
  const registrationRevenue = registrationRows
    .filter((registration) => registration.status === "confirmed")
    .reduce((sum, registration) => sum + registration.price_cents, 0);
  const donationRevenue = donationRows
    .filter((donation) => donation.status === "paid")
    .reduce((sum, donation) => sum + donation.amount_cents, 0);
  const portalRevenue =
    ticketRevenue + commerceRevenue + registrationRevenue + donationRevenue;
  const today = new Date();
  const dailySales = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today);
    day.setDate(today.getDate() - (6 - index));
    const key = day.toISOString().slice(0, 10);
    const total =
      orderRows
        .filter(
          (order) =>
            order.status === "paid" && order.created_at.slice(0, 10) === key,
        )
        .reduce((sum, order) => sum + order.total_cents, 0) +
      commerceRows
        .filter(
          (order) =>
            order.status === "paid" && order.created_at.slice(0, 10) === key,
        )
        .reduce((sum, order) => sum + order.subtotal_cents, 0) +
      registrationRows
        .filter(
          (registration) =>
            registration.status === "confirmed" &&
            registration.created_at.slice(0, 10) === key,
        )
        .reduce((sum, registration) => sum + registration.price_cents, 0) +
      donationRows
        .filter(
          (donation) =>
            donation.status === "paid" && donation.created_at.slice(0, 10) === key,
        )
        .reduce((sum, donation) => sum + donation.amount_cents, 0);
    return { label: dayLabel(day.toISOString()), total };
  });
  const maxSales = Math.max(...dailySales.map((day) => day.total), 1);
  const classRegistrations = registrationRows.filter(
    (registration) => registration.catalog_items?.item_type === "class",
  ).length;
  const campRegistrations = registrationRows.filter(
    (registration) => registration.catalog_items?.item_type === "camp",
  ).length;

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Admin dashboard</h1>
        </div>
        <div>
          <Link className="admin-home" href="/">
            View website
          </Link>
        </div>
      </header>
      <p className="admin-page-intro">
        A live operational overview of programs, customers, ticketing, and
        revenue.
      </p>
      <section className="dashboard-metrics">
        <article>
          <span>Published offerings</span>
          <strong>{publishedCount ?? 0}</strong>
          <small>{offeringCount ?? 0} total in catalog</small>
        </article>
        <article>
          <span>Active classes</span>
          <strong>{classCount ?? 0}</strong>
          <small>{classRegistrations} class registrations</small>
        </article>
        <article>
          <span>Customers</span>
          <strong>{customerIds.size}</strong>
          <small>Accounts with registrations, tickets, or purchases</small>
        </article>
        <article>
          <span>Portal revenue</span>
          <strong>
            $
            {(portalRevenue / 100).toLocaleString("en-US", {
              minimumFractionDigits: 2,
            })}
          </strong>
          <small>
            {issuedTicketCount ?? 0} issued tickets · $
            {(commerceRevenue / 100).toLocaleString("en-US", {
              minimumFractionDigits: 2,
            })} shop & membership · $
            {(registrationRevenue / 100).toLocaleString("en-US", {
              minimumFractionDigits: 2,
            })} tuition · $
            {(donationRevenue / 100).toLocaleString("en-US", {
              minimumFractionDigits: 2,
            })} giving
          </small>
        </article>
      </section>
      {tasksAtAGlance}
      <section className="dashboard-grid">
        <article className="dashboard-panel dashboard-chart">
          <div>
            <p className="eyebrow">Portal sales</p>
            <h2>Sales, last 7 days</h2>
          </div>
          <div
            className="bar-chart"
            aria-label="Portal sales for the past seven days"
          >
            {dailySales.map((day) => (
              <div key={day.label}>
                <span
                  style={{
                    height: `${Math.max((day.total / maxSales) * 100, day.total ? 8 : 2)}%`,
                  }}
                  title={`$${(day.total / 100).toFixed(2)}`}
                />
                <small>{day.label}</small>
              </div>
            ))}
          </div>
          <p className="dashboard-caption">
            Paid ticket, shop, membership, class, camp, and donation activity.
          </p>
        </article>
        <article className="dashboard-panel">
          <p className="eyebrow">Registration health</p>
          <h2>Program mix</h2>
          <dl className="dashboard-breakdown">
            <div>
              <dt>Confirmed</dt>
              <dd>{confirmedRegistrations}</dd>
            </div>
            <div>
              <dt>Draft / awaiting payment</dt>
              <dd>{pendingRegistrations}</dd>
            </div>
            <div>
              <dt>Class registrations</dt>
              <dd>{classRegistrations}</dd>
            </div>
            <div>
              <dt>Camp registrations</dt>
              <dd>{campRegistrations}</dd>
            </div>
            <div>
              <dt>Published events</dt>
              <dd>{eventCount ?? 0}</dd>
            </div>
          </dl>
        </article>
      </section>
      {notices}
      {linkSection}
      <section className="report-section">
        <div className="report-heading">
          <div>
            <p className="eyebrow">Content management</p>
            <h2>Recently updated offerings</h2>
          </div>
          <Link href="/admin/reports">Open reports</Link>
        </div>
        <div className="admin-table">
          <div className="admin-table-head">
            <span>Offering</span>
            <span>Type</span>
            <span>Status</span>
            <span>Start date</span>
            <span>Price</span>
          </div>
          {recentItems?.length ? (
            recentItems.map((item) => (
              <div className="admin-table-row" key={item.id}>
                <strong>{item.title}</strong>
                <span>{item.item_type}</span>
                <span>
                  <i className={`status-dot ${item.status}`} />
                  {item.status}
                </span>
                <span>{item.starts_on ?? "—"}</span>
                <span>
                  {item.price_cents === 0
                    ? "Free"
                    : `$${(item.price_cents / 100).toFixed(2)}`}
                </span>
              </div>
            ))
          ) : (
            <p className="admin-empty">
              No catalog items yet. Add the first class, event, camp, product,
              or membership plan.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}

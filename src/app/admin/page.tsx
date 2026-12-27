import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CalendarDays, Check, ChevronRight, UsersRound } from "lucide-react";
import { can } from "@/lib/permissions";
import { loadRevenueReport } from "@/lib/revenue-report";
import { loadCustomerTotals } from "@/lib/customer-totals";
import { TASK_STATUSES } from "@/lib/staff-tasks";
import { displayDay, dollars, recentSales, scheduleFor, weekFor } from "@/lib/portal-overview";
import { portalData } from "./portal-data";
import { staffTools } from "./navigation";
import { CustomerTotalsPanel } from "./customer-totals-panel";
import { updateStaffTaskStatus } from "./tasks/actions";
import { CampOverview } from "./camp-overview";
import { loadCampOverview } from "./camp-overview-data";
import { SalesChart } from "./sales-chart";
import { RegistrationOptions, Schedule } from "./schedule";
import { Initials, StatNumber } from "@/components/portal/portal-ui";
import { brushes, cards, enrolled } from "@/components/portal/overview-art";

export const instant = false;
type NewRegistration = {
  account_id: string;
  created_at: string;
  status: string;
  price_cents: number;
  id: string;
  catalog_items: { title: string } | null;
  participants: { first_name: string; last_name: string } | null;
};

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string; date?: string }>;
}) {
  const { message, error, date } = await searchParams;
  const { user, access, today, supabase, tasks, taskError, overdue, upcoming } = await portalData();
  if (!user) redirect("/login?next=/admin");
  if (!access)
    return (
      <main className="admin-page">
        <Link href="/">← Back to home</Link>
        <section className="admin-access">
          <p className="eyebrow">Allens Lane staff</p>
          <h1>Access pending</h1>
          <p>
            Your account is active, but it has not yet been assigned a staff role. Ask the super user to
            activate access.
          </p>
          <Link className="button button-primary" href="/account">
            Go to my account
          </Link>
        </section>
      </main>
    );

  const reports = can(access, "reports");
  const calendar = can(access, ["catalog", "reports", "attendance"]);
  const week = weekFor(today, date);
  const [customers, programs, sessions] = await Promise.all([
    can(access, ["customers", "reports"]) ? loadCustomerTotals(supabase) : null,
    calendar
      ? supabase
          .from("catalog_items")
          .select("id,title,item_type,starts_on,ends_on,location,metadata")
          .eq("status", "published")
          .in("item_type", ["class", "camp"])
          .lte("starts_on", week.days[6])
          .or(`ends_on.gte.${week.days[0]},starts_on.gte.${week.days[0]}`)
      : null,
    calendar
      ? supabase
          .from("catalog_sessions")
          .select("id,starts_at,doors_open_at,location,catalog_items!inner(id,title,item_type,location,status)")
          .eq("catalog_items.status", "published")
          .eq("catalog_items.item_type", "event")
          .gte("starts_at", week.days[0] + "T00:00:00Z")
          .lte("starts_at", week.days[6] + "T23:59:59-05:00")
      : null,
  ]);
  const customerTotals = customers?.totals ? (
    <CustomerTotalsPanel totals={customers.totals} />
  ) : customers ? (
    <p className="form-error">
      Customer totals could not load{customers.error ? " · " + customers.error.message : "."}
    </p>
  ) : null;
  const schedule = calendar && (
    <Schedule
      key={week.date}
      start={week.date}
      today={today}
      days={week.days}
      entries={scheduleFor(
        week.days,
        programs?.data ?? [],
        (sessions?.data ?? []) as unknown as Parameters<typeof scheduleFor>[2],
      )}
      failed={!!programs?.error || !!sessions?.error}
      attendance={can(access, "attendance")}
      catalog={can(access, "catalog")}
      boxOffice={can(access, "box_office")}
    />
  );
  const heading = (
    <header className="admin-header">
      <h1>Admin dashboard</h1>
      <div>
        <span className="ab-today">
          <CalendarDays size={18} />
          {displayDay(today, { dateStyle: "full" })}
        </span>
        {calendar && <RegistrationOptions boxOffice={can(access, "box_office")} />}
      </div>
    </header>
  );
  const tasksAtAGlance = (
    <section className="ab-panel ab-tasks" id="daily-tasks">
      <div className="ab-heading">
        <h2>Tasks & reminders</h2>
        <Link className="ab-link" href="/admin/tasks?view=mine">
          View all <ArrowRight size={15} />
        </Link>
      </div>
      {taskError ? (
        <p className="form-error">Tasks could not load.</p>
      ) : tasks.length ? (
        tasks.map((task) => (
          <div className="ab-task" key={task.id}>
            <form action={updateStaffTaskStatus}>
              <input type="hidden" name="source" value="dashboard" />
              <input type="hidden" name="status" value="done" />
              <input type="hidden" name="id" value={task.id} />
              <button aria-label={`Mark ${task.title} complete`} title="Mark complete">
                <Check size={14} />
              </button>
            </form>
            <Link href={`/admin/tasks?view=mine&task=${task.id}`}>
              {task.title}
              {task.status !== "todo" && <small>{TASK_STATUSES[task.status]}</small>}
            </Link>
            <time className={task.due_on < today ? "ab-late" : ""} dateTime={task.due_on}>
              {task.due_on < today ? "Overdue" : "Today"}
            </time>
          </div>
        ))
      ) : (
        <p>No overdue tasks or tasks due today.</p>
      )}
    </section>
  );
  const links = staffTools(access).filter((link) => link.href !== "/admin/staff");
  // Top tiles follow the order staff asked for, not the list order above.
  const TOP_ORDER = [
    "/admin/camp",
    "/admin/customers",
    "/admin/financials",
    "/admin/reports",
    "/admin/attendance",
    "/admin/memberships",
  ];
  const topLinks = links
    .filter((link) => link.top)
    .sort((a, b) => TOP_ORDER.indexOf(a.href) - TOP_ORDER.indexOf(b.href));
  const otherLinks = links.filter((link) => !link.top);
  const linkTile = (link: (typeof links)[number]) => (
    <Link href={link.href} key={link.href}>
      {link.pro && <span className="dashboard-pro-banner">Pro feature</span>}
      <strong>{link.title}</strong>
      <span>{link.description}</span>
    </Link>
  );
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
        <span>
          {overdue === null || upcoming === null
            ? "Open the staff task board"
            : `${overdue} overdue · ${upcoming} due in the next 7 days`}
        </span>
      </Link>
      {access.isSuperAdmin ? (
        <Link href="/admin/staff">
          <strong>Admins &amp; permissions</strong>
          <span>Make people admins and choose what they can do</span>
        </Link>
      ) : null}
      {topLinks.map(linkTile)}
      <hr className="dashboard-links-divider" aria-hidden="true" />
      {otherLinks.map(linkTile)}
    </section>
  );

  if (!reports)
    return (
      <main className="admin-page ab-home">
        {heading}
        {notices}
        <p className="admin-page-intro">
          {links.length
            ? "These are the areas you can access. Ask the super user if you need another tool."
            : "Ask the super user to choose which areas you can access."}
        </p>
        {customerTotals}
        <div className="ab-board">
          {tasksAtAGlance}
          {schedule}
        </div>
        {linkSection}
      </main>
    );

  const [
    { count: offeringCount },
    { count: publishedCount },
    { count: classCount },
    { count: eventCount },
    registered,
    pending,
    classCountResult,
    campCountResult,
    revenue,
    campYears,
    { count: issuedTicketCount },
    { data: recentItems },
    recentPeople,
  ] = await Promise.all([
    supabase.from("catalog_items").select("id", { count: "exact", head: true }),
    supabase.from("catalog_items").select("id", { count: "exact", head: true }).eq("status", "published"),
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
    supabase.from("registrations").select("id", { count: "exact", head: true }).eq("status", "confirmed"),
    supabase
      .from("registrations")
      .select("id", { count: "exact", head: true })
      .in("status", ["draft", "pending_payment"]),
    supabase
      .from("registrations")
      .select("id,catalog_items!inner(item_type)", { count: "exact", head: true })
      .eq("catalog_items.item_type", "class"),
    supabase
      .from("registrations")
      .select("id,catalog_items!inner(item_type)", { count: "exact", head: true })
      .eq("catalog_items.item_type", "camp"),
    loadRevenueReport(supabase).catch(() => null),
    loadCampOverview(supabase, today).catch(() => null),
    supabase
      .from("tickets")
      .select("id", { count: "exact", head: true })
      .in("status", ["issued", "checked_in"]),
    supabase
      .from("catalog_items")
      .select("id,title,item_type,status,starts_on,price_cents")
      .order("created_at", { ascending: false })
      .limit(6),
    can(access, "customers")
      ? supabase
          .from("registrations")
          .select(
            "id,account_id,status,price_cents,created_at,catalog_items(title),participants(first_name,last_name)",
          )
          .order("created_at", { ascending: false })
          .limit(3)
      : null,
  ]);

  const confirmedRegistrations = registered.count ?? "—";
  const pendingRegistrations = pending.count ?? "—";
  const classRegistrations = classCountResult.count ?? "—";
  const campRegistrations = campCountResult.count ?? "—";
  const amount = (source?: string) =>
    (revenue ?? []).reduce((sum, row) => sum + (!source || row.source === source ? row.amount_cents : 0), 0);
  const totals = customers?.totals;
  const recent = (recentPeople?.data ?? []) as unknown as NewRegistration[];
  const unavailable =
    !revenue || registered.error || pending.error || classCountResult.error || campCountResult.error;
  const sales = recentSales(
    today,
    (revenue ?? []).map((row) => ({ created_at: row.created_at, cents: row.amount_cents })),
  );
  const highlights = [
    {
      title: "Customers",
      value: totals?.accounts,
      description: totals ? `${totals.with_children.toLocaleString("en-US")} families with children` : "",
      art: <UsersRound className="illustration" strokeWidth={1.5} />,
    },
    {
      title: "Active classes",
      value: classCount,
      description: `${publishedCount ?? 0} published offerings`,
      art: brushes,
    },
    {
      title: "Past enrollments",
      value: totals ? totals.past_camp + totals.past_class : null,
      description: totals
        ? `${totals.past_class.toLocaleString("en-US")} classes · ${totals.past_camp.toLocaleString("en-US")} camp`
        : "",
      art: enrolled,
    },
    { title: "Current members", value: totals?.members, description: "Active memberships", art: cards },
  ];
  return (
    <main className="admin-page ab-home">
      {heading}
      {notices}
      <section className="ab-metrics" aria-label="Overview">
        {highlights.map(({ title, value, description, art }) => (
          <article key={title}>
            <h2>{title}</h2>
            <strong>{value == null ? "—" : <StatNumber value={value} />}</strong>
            <small>{description}</small>
            {art}
          </article>
        ))}
      </section>
      <CampOverview years={campYears} currentYear={Number(today.slice(0, 4))} canOpen={can(access, "catalog")} />
      {unavailable && (
        <p className="form-error">
          Some sales or registration records could not load. The totals below may be incomplete.
        </p>
      )}
      <div className="ab-board">
        <div className="ab-stack">
          {revenue ? (
            <SalesChart sales={sales} />
          ) : (
            <div className="ab-panel">Sales could not load. Try again later.</div>
          )}
          {recentPeople && (
            <section className="ab-panel ab-recent">
              <div className="ab-heading">
                <h2>Recent registrations</h2>
                <Link href="/admin/reports?report=registrations" className="ab-link">
                  View all <ArrowRight size={15} />
                </Link>
              </div>
              {recentPeople.error ? (
                <p className="form-error">Recent registrations could not load.</p>
              ) : !recent.length ? (
                <p className="ab-quiet">New registrations will appear here.</p>
              ) : (
                recent.map((row) => {
                  const person =
                    [row.participants?.first_name, row.participants?.last_name].filter(Boolean).join(" ") ||
                    "Customer";
                  return (
                    <Link className="ab-recent-row" key={row.id} href={`/admin/customers/${row.account_id}`}>
                      <Initials name={person} />
                      <span>
                        <b>{person}</b>
                        <small>
                          {new Intl.DateTimeFormat("en-US", {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                            timeZone: "America/New_York",
                          }).format(new Date(row.created_at))}
                        </small>
                      </span>
                      <span>{row.catalog_items?.title || "Program"}</span>
                      <span className="ab-status" data-state={row.status}>
                        {row.status.replaceAll("_", " ")}
                      </span>
                      <b>{dollars(row.price_cents)}</b>
                      <ChevronRight size={17} />
                    </Link>
                  );
                })
              )}
            </section>
          )}
          {!recentPeople && tasksAtAGlance}
        </div>
        <div className="ab-stack">
          {schedule}
          {recentPeople && tasksAtAGlance}
        </div>
      </div>
      <h2 className="admin-section-title">Registration & revenue</h2>
      <p className="admin-page-intro">
        Portal sales include paid ticket, shop, membership and donation activity and confirmed tuition.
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
          <span>Registrations</span>
          <strong>{confirmedRegistrations}</strong>
          <small>Confirmed classes and camp weeks booked here</small>
        </article>
        <article>
          <span>Portal revenue</span>
          <strong>{revenue ? dollars(amount()) : "—"}</strong>
          <small>
            {issuedTicketCount ?? "—"} issued tickets
            {revenue && (
              <>
                {" "}
                · {dollars(amount("Ticketing"))} tickets · {dollars(amount("Commerce"))} shop &amp; membership ·{" "}
                {dollars(amount("Registration"))} tuition · {dollars(amount("Donation"))} giving
              </>
            )}
          </small>
        </article>
      </section>
      <section className="ab-board ab-breakdown">
        <article className="dashboard-panel">
          <h2>Customer totals</h2>
          {customerTotals}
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
      <h2 className="admin-section-title" id="tools">
        All tools
      </h2>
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
                <span>{item.price_cents === 0 ? "Free" : `$${(item.price_cents / 100).toFixed(2)}`}</span>
              </div>
            ))
          ) : (
            <p className="admin-empty">
              No catalog items yet. Add the first class, event, camp, product, or membership plan.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}

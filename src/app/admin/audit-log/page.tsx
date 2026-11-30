import Link from "next/link";
import { redirect } from "next/navigation";
import { AUDIT_AREAS, auditAreaLabel, auditSummary } from "@/lib/audit";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const PAGE_SIZE = 50;
const timestamp = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/New_York",
});

type AuditRow = {
  id: number;
  occurred_at: string;
  actor_id: string | null;
  actor_kind: "staff" | "system";
  action: string;
  table_name: string;
  record_id: string | null;
  changes: Record<string, unknown>;
};

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{
    area?: string;
    who?: string;
    from?: string;
    to?: string;
    record?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/audit-log");
  const { data: role } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", claims.claims.sub)
    .maybeSingle();
  if (role?.role !== "admin")
    redirect("/admin?error=The+audit+log+is+limited+to+administrators.");

  const area = params.area && AUDIT_AREAS[params.area] ? params.area : "";
  const who = ["staff", "system"].includes(params.who ?? "") ? params.who! : "";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(params.from ?? "") ? params.from! : "";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(params.to ?? "") ? params.to! : "";
  const record = (params.record ?? "").trim().slice(0, 64);
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  let query = supabase
    .from("audit_log")
    .select("id,occurred_at,actor_id,actor_kind,action,table_name,record_id,changes", {
      count: "exact",
    })
    .order("occurred_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (area) query = query.eq("table_name", area);
  if (who) query = query.eq("actor_kind", who);
  if (from) query = query.gte("occurred_at", `${from}T00:00:00-05:00`);
  if (to) query = query.lt("occurred_at", `${to}T23:59:59.999-05:00`);
  if (record) query = query.ilike("record_id", `${record.replace(/[%_]/g, "")}%`);
  const { data, count, error } = await query;
  const rows = (data ?? []) as AuditRow[];

  const actorIds = [...new Set(rows.map((row) => row.actor_id).filter(Boolean))] as string[];
  const { data: profiles } = actorIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", actorIds)
    : { data: [] };
  const actorName = (row: AuditRow) =>
    row.actor_kind === "system"
      ? "Automatic (Stripe or system)"
      : profiles?.find((profile) => profile.id === row.actor_id)?.full_name ||
        "Staff member";

  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const pageLink = (target: number) => {
    const search = new URLSearchParams();
    if (area) search.set("area", area);
    if (who) search.set("who", who);
    if (from) search.set("from", from);
    if (to) search.set("to", to);
    if (record) search.set("record", record);
    search.set("page", String(target));
    return `/admin/audit-log?${search.toString()}`;
  };

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Security</p>
          <h1>Audit log</h1>
        </div>
        <Link className="admin-home" href="/admin">
          Staff portal
        </Link>
      </header>
      <p className="admin-page-intro">
        Every staff edit, refund, discount decision and automatic payment
        update is recorded here with who made it and what changed. Entries
        cannot be edited or deleted. Private scholarship answers are never
        copied into the log.
      </p>
      <form className="audit-filters" method="get">
        <label>
          Area
          <select defaultValue={area} name="area">
            <option value="">Everything</option>
            {Object.entries(AUDIT_AREAS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Made by
          <select defaultValue={who} name="who">
            <option value="">Staff and automatic</option>
            <option value="staff">Staff only</option>
            <option value="system">Automatic only</option>
          </select>
        </label>
        <label>
          From
          <input defaultValue={from} name="from" type="date" />
        </label>
        <label>
          To
          <input defaultValue={to} name="to" type="date" />
        </label>
        <label>
          Record ID
          <input defaultValue={record} name="record" placeholder="Starts with…" />
        </label>
        <button className="button button-primary">Filter</button>
      </form>
      {error ? <p className="form-error">{error.message}</p> : null}
      <p>
        {count ?? 0} {count === 1 ? "entry" : "entries"}
      </p>
      <section className="admin-table audit-table">
        <div className="admin-table-head">
          <span>When</span>
          <span>Who</span>
          <span>Area</span>
          <span>What changed</span>
        </div>
        {rows.length ? (
          rows.map((row) => {
            const summary = auditSummary(row.action, row.changes ?? {});
            return (
              <div className="admin-table-row" key={row.id}>
                <span>{timestamp.format(new Date(row.occurred_at))}</span>
                <span>{actorName(row)}</span>
                <span>
                  {auditAreaLabel(row.table_name)}
                  {row.record_id ? (
                    <small className="admin-row-note">
                      <Link href={`/admin/audit-log?record=${row.record_id}`}>
                        {row.record_id.slice(0, 8)}
                      </Link>
                    </small>
                  ) : null}
                </span>
                <div>
                  <strong>{summary.headline}</strong>
                  {summary.details.length ? (
                    <ul className="audit-changes">
                      {summary.details.slice(0, 8).map((detail) => (
                        <li key={detail}>{detail}</li>
                      ))}
                      {summary.details.length > 8 ? (
                        <li>and {summary.details.length - 8} more</li>
                      ) : null}
                    </ul>
                  ) : null}
                </div>
              </div>
            );
          })
        ) : (
          <p className="admin-empty">No audit entries match these filters.</p>
        )}
      </section>
      {totalPages > 1 ? (
        <nav className="audit-pages">
          {page > 1 ? <Link href={pageLink(page - 1)}>← Newer</Link> : <span />}
          <span>
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? <Link href={pageLink(page + 1)}>Older →</Link> : <span />}
        </nav>
      ) : null}
    </main>
  );
}

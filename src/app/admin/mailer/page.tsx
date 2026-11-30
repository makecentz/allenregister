import Link from "next/link";
import { MailerHeader, percent } from "@/components/mailer/mailer-header";
import { mailerPage } from "@/lib/mailer/page-auth";
import { easternDateTime } from "@/lib/mailer/time";

export const instant = false;

const monthName = new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });

export default async function MailerOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const { supabase } = await mailerPage("/admin/mailer");
  const count = (status: string) =>
    supabase.from("mailer_contacts").select("id", { count: "exact", head: true }).eq("status", status);
  const [subscribed, pending, unsubscribed, cleaned, { data: campaigns }, { data: automations }, { data: growth }, { data: settings }] =
    await Promise.all([
      count("subscribed"),
      count("pending"),
      count("unsubscribed"),
      count("cleaned"),
      supabase
        .from("mailer_campaigns")
        .select("id,name,status,sent_at,scheduled_at,updated_at")
        .order("updated_at", { ascending: false })
        .limit(5),
      supabase.from("mailer_automations").select("id,name,is_active").order("created_at"),
      supabase.rpc("mailer_audience_growth", { p_months: 6 }),
      supabase.from("mailer_settings").select("from_email").eq("id", 1).maybeSingle(),
    ]);
  const recentSent = (campaigns ?? []).filter((campaign) => campaign.status === "sent");
  const stats = await Promise.all(
    recentSent.map(async (campaign) => {
      const { data } = await supabase.rpc("mailer_campaign_stats", { p_campaign_id: campaign.id });
      return [campaign.id, data as { sent: number; opened: number; clicked: number }] as const;
    }),
  );
  const statsById = new Map(stats);
  const growthRows = (growth ?? []) as { month: string; joined: number; left_list: number; subscribed_total: number }[];
  const peak = Math.max(1, ...growthRows.map((row) => row.subscribed_total));

  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer" error={error} message={message} title="Mailer">
        <Link className="button button-primary" href="/admin/mailer/campaigns">
          New campaign
        </Link>
      </MailerHeader>
      {!settings?.from_email && !process.env.MAILER_FROM_EMAIL ? (
        <p className="form-error">
          Sending is not set up yet. Add the sending address in{" "}
          <Link href="/admin/mailer/settings">Mailer settings</Link>.
        </p>
      ) : null}
      <section className="mailer-stats">
        <div>
          <dt>Subscribed</dt>
          <dd>{subscribed.count ?? 0}</dd>
        </div>
        <div>
          <dt>Waiting to confirm</dt>
          <dd>{pending.count ?? 0}</dd>
        </div>
        <div>
          <dt>Unsubscribed</dt>
          <dd>{unsubscribed.count ?? 0}</dd>
        </div>
        <div>
          <dt>Cleaned (bounced)</dt>
          <dd>{cleaned.count ?? 0}</dd>
        </div>
      </section>

      <section className="admin-review">
        <h2>Audience growth</h2>
        <div aria-label="Subscribed contacts by month" className="mailer-growth" role="img">
          {growthRows.map((row) => (
            <div key={row.month}>
              <span className="mailer-growth-bar" style={{ height: `${Math.max(4, (row.subscribed_total / peak) * 120)}px` }} />
              <strong>{row.subscribed_total}</strong>
              <small>{monthName.format(new Date(row.month))}</small>
              <small>
                +{row.joined} / −{row.left_list}
              </small>
            </div>
          ))}
        </div>
      </section>

      <section className="admin-table mailer-table">
        <div className="admin-table-head">
          <span>Recent campaigns</span>
          <span>Status</span>
          <span>Sent</span>
          <span>Opened</span>
          <span>Clicked</span>
        </div>
        {(campaigns ?? []).length ? (
          (campaigns ?? []).map((campaign) => {
            const stat = statsById.get(campaign.id);
            return (
              <div className="admin-table-row" key={campaign.id}>
                <strong>
                  <Link href={`/admin/mailer/campaigns/${campaign.id}`}>{campaign.name}</Link>
                </strong>
                <span>
                  {campaign.status}
                  {campaign.status === "scheduled" && campaign.scheduled_at ? (
                    <small className="admin-row-note">{easternDateTime.format(new Date(campaign.scheduled_at))}</small>
                  ) : null}
                </span>
                <span>{stat?.sent ?? "—"}</span>
                <span>{stat ? percent(stat.opened, stat.sent) : "—"}</span>
                <span>{stat ? percent(stat.clicked, stat.sent) : "—"}</span>
              </div>
            );
          })
        ) : (
          <p className="admin-empty">No campaigns yet.</p>
        )}
      </section>

      <section className="admin-review">
        <h2>Automations</h2>
        {(automations ?? []).length ? (
          <ul>
            {(automations ?? []).map((automation) => (
              <li key={automation.id}>
                <Link href={`/admin/mailer/automations/${automation.id}`}>{automation.name}</Link>{" "}
                · {automation.is_active ? "on" : "off"}
              </li>
            ))}
          </ul>
        ) : (
          <p>
            No automations yet. <Link href="/admin/mailer/automations">Set up a welcome email or class reminder.</Link>
          </p>
        )}
      </section>
    </main>
  );
}

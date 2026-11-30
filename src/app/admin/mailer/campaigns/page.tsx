import Link from "next/link";
import { createCampaign } from "@/app/admin/mailer/actions";
import { MailerHeader, percent } from "@/components/mailer/mailer-header";
import { mailerPage } from "@/lib/mailer/page-auth";
import { easternDateTime } from "@/lib/mailer/time";

export const instant = false;

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  sending: "Sending",
  sent: "Sent",
  cancelled: "Cancelled",
};

export default async function MailerCampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string; status?: string }>;
}) {
  const { message, error, status } = await searchParams;
  const { supabase } = await mailerPage("/admin/mailer/campaigns");
  let query = supabase
    .from("mailer_campaigns")
    .select("id,name,subject,status,scheduled_at,sent_at,updated_at")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (status && STATUS_LABELS[status]) query = query.eq("status", status);
  const { data: campaigns } = await query;
  const stats = new Map(
    await Promise.all(
      (campaigns ?? [])
        .filter((campaign) => campaign.status === "sent" || campaign.status === "sending")
        .map(async (campaign) => {
          const { data } = await supabase.rpc("mailer_campaign_stats", { p_campaign_id: campaign.id });
          return [campaign.id, data as { sent: number; opened: number; clicked: number }] as const;
        }),
    ),
  );

  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer/campaigns" error={error} message={message} title="Campaigns" />
      <form action={createCampaign} className="admin-form mailer-inline-form">
        <label>
          New campaign
          <input maxLength={160} name="name" placeholder="December newsletter" required />
        </label>
        <button className="button button-primary">Create campaign</button>
      </form>
      <nav aria-label="Filter campaigns" className="mailer-filters">
        <Link aria-current={!status ? "page" : undefined} href="/admin/mailer/campaigns">
          All
        </Link>
        {Object.entries(STATUS_LABELS).map(([value, label]) => (
          <Link aria-current={status === value ? "page" : undefined} href={`/admin/mailer/campaigns?status=${value}`} key={value}>
            {label}
          </Link>
        ))}
      </nav>
      <section className="admin-table mailer-table">
        <div className="admin-table-head">
          <span>Campaign</span>
          <span>Status</span>
          <span>Sent</span>
          <span>Opened</span>
          <span>Clicked</span>
        </div>
        {campaigns?.length ? (
          campaigns.map((campaign) => {
            const stat = stats.get(campaign.id);
            const when =
              campaign.status === "scheduled" && campaign.scheduled_at
                ? `Goes out ${easternDateTime.format(new Date(campaign.scheduled_at))}`
                : campaign.sent_at
                  ? `Sent ${easternDateTime.format(new Date(campaign.sent_at))}`
                  : `Edited ${easternDateTime.format(new Date(campaign.updated_at))}`;
            return (
              <div className="admin-table-row" key={campaign.id}>
                <strong>
                  <Link href={`/admin/mailer/campaigns/${campaign.id}`}>{campaign.name}</Link>
                  <small className="admin-row-note">
                    {campaign.subject || "No subject yet"} · {when}
                  </small>
                </strong>
                <span>
                  <i className={`status-dot ${campaign.status === "sent" ? "published" : "draft"}`} />
                  {STATUS_LABELS[campaign.status] ?? campaign.status}
                </span>
                <span>{stat ? stat.sent : "—"}</span>
                <span>{stat ? percent(stat.opened, stat.sent) : "—"}</span>
                <span>{stat ? percent(stat.clicked, stat.sent) : "—"}</span>
              </div>
            );
          })
        ) : (
          <p className="admin-empty">No campaigns here yet.</p>
        )}
      </section>
    </main>
  );
}

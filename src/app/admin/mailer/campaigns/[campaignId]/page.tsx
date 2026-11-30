import Link from "next/link";
import { notFound } from "next/navigation";
import {
  deleteCampaign,
  duplicateCampaign,
  saveAsTemplate,
  scheduleCampaign,
  sendCampaignNow,
  sendTest,
  unscheduleCampaign,
  updateCampaign,
} from "@/app/admin/mailer/actions";
import { MailerHeader, percent } from "@/components/mailer/mailer-header";
import { getMailerSettings } from "@/lib/mailer/engine";
import { mailerPage } from "@/lib/mailer/page-auth";
import { presendProblems } from "@/lib/mailer/render";
import { easternDateTime, isoToEasternLocal } from "@/lib/mailer/time";

export const instant = false;

type Audience =
  | { type: "all" }
  | { type: "segment"; segment_id: string }
  | { type: "tag"; tag: string }
  | { type: "non_openers"; campaign_id: string };

type AbTest = { subject_b: string; test_percent: number; wait_hours: number; metric: "opens" | "clicks" } | null;

type Stats = {
  recipients: number;
  waiting: number;
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  complained: number;
  failed: number;
  skipped: number;
  unsubscribed: number;
  variants: Record<string, { sent: number; opened: number; clicked: number }>;
  links: { link: string; clicks: number; people: number }[];
};

function audienceValue(audience: Audience) {
  if (audience.type === "segment") return `segment:${audience.segment_id}`;
  if (audience.type === "tag") return `tag:${audience.tag}`;
  if (audience.type === "non_openers") return `non_openers:${audience.campaign_id}`;
  return "all";
}

export default async function MailerCampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { campaignId } = await params;
  const { message, error } = await searchParams;
  const path = `/admin/mailer/campaigns/${campaignId}`;
  const { supabase, email } = await mailerPage(path);
  const { data: campaign } = await supabase
    .from("mailer_campaigns")
    .select(
      "id,name,subject,preview_text,audience,topic,editor,html,status,scheduled_at,queued_at,sent_at,ab_test,ab_winner,ab_decided_at,parent_campaign_id,last_test_sent_at,last_error",
    )
    .eq("id", campaignId)
    .maybeSingle();
  if (!campaign) notFound();
  const audience = (campaign.audience ?? { type: "all" }) as Audience;
  const abTest = campaign.ab_test as AbTest;
  const editable = campaign.status === "draft" || campaign.status === "scheduled";

  const [settings, { data: segments }, { data: tagRows }, { data: sentCampaigns }, { count: recipients }, { data: statsData }] =
    await Promise.all([
      getMailerSettings(supabase),
      supabase.from("mailer_segments").select("id,name").order("name"),
      supabase.from("mailer_contacts").select("tags").neq("tags", "{}").limit(1000),
      supabase
        .from("mailer_campaigns")
        .select("id,name,sent_at")
        .eq("status", "sent")
        .order("sent_at", { ascending: false })
        .limit(30),
      supabase.rpc(
        "mailer_audience_contact_ids",
        { p_audience: audience, p_topic: campaign.topic },
        { head: true, count: "exact" },
      ),
      editable ? Promise.resolve({ data: null }) : supabase.rpc("mailer_campaign_stats", { p_campaign_id: campaignId }),
    ]);
  const tags = [...new Set((tagRows ?? []).flatMap((row) => row.tags as string[]))].sort();
  const stats = statsData as Stats | null;
  const fromEmail = settings.from_email ?? process.env.MAILER_FROM_EMAIL ?? null;
  const problems = presendProblems({
    subject: campaign.subject ?? "",
    html: campaign.html,
    fromEmail,
    recipients: recipients ?? 0,
  });

  const checklist = [
    { done: Boolean(campaign.subject?.trim()), label: "Subject line" },
    { done: Boolean(campaign.html?.trim()), label: "Email designed" },
    { done: Boolean(fromEmail), label: "Sending address set in Settings" },
    { done: (recipients ?? 0) > 0, label: `Audience: ${recipients ?? 0} subscribed people will get it` },
    { done: Boolean(campaign.last_test_sent_at), label: "Test email sent to yourself (recommended)" },
  ];

  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer/campaigns" error={error ?? campaign.last_error ?? undefined} message={message} title={campaign.name}>
        <Link className="admin-home" href="/admin/mailer/campaigns">
          All campaigns
        </Link>
      </MailerHeader>

      {campaign.status === "scheduled" && campaign.scheduled_at ? (
        <p className="success-message">
          Scheduled for {easternDateTime.format(new Date(campaign.scheduled_at))} (Philadelphia time).
        </p>
      ) : null}

      {editable ? (
        <>
          <div className="mailer-two-up">
            <form action={updateCampaign} className="admin-form">
              <input name="campaignId" type="hidden" value={campaign.id} />
              <h2>Setup</h2>
              <label>
                Campaign name (only staff see this)
                <input defaultValue={campaign.name} maxLength={160} name="name" required />
              </label>
              <label>
                Subject line
                <input defaultValue={campaign.subject ?? ""} maxLength={200} name="subject" placeholder="What’s new at Allens Lane this month" />
              </label>
              <label>
                Preview text
                <input
                  defaultValue={campaign.preview_text ?? ""}
                  maxLength={200}
                  name="previewText"
                  placeholder="Shown after the subject in most inboxes"
                />
              </label>
              <label>
                Send to
                <select defaultValue={audienceValue(audience)} name="audience">
                  <option value="all">Everyone subscribed</option>
                  {segments?.length ? (
                    <optgroup label="Segments">
                      {segments.map((segment) => (
                        <option key={segment.id} value={`segment:${segment.id}`}>
                          {segment.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {tags.length ? (
                    <optgroup label="Tags">
                      {tags.map((tag) => (
                        <option key={tag} value={`tag:${tag}`}>
                          Tagged “{tag}”
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {sentCampaigns?.length ? (
                    <optgroup label="Did not open">
                      {sentCampaigns.map((sent) => (
                        <option key={sent.id} value={`non_openers:${sent.id}`}>
                          Did not open “{sent.name}”
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
              </label>
              <label>
                Topic
                <select defaultValue={campaign.topic ?? ""} name="topic">
                  <option value="">General (everyone in the audience)</option>
                  {settings.topics.map((topic) => (
                    <option key={topic} value={topic}>
                      {topic} (skips people who turned this topic off)
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="mailer-ab">
                <legend>A/B subject line test</legend>
                <label className="checkbox-row">
                  <input defaultChecked={Boolean(abTest)} name="abEnabled" type="checkbox" value="yes" />
                  Test a second subject line on part of the list first
                </label>
                <label>
                  Subject line B
                  <input defaultValue={abTest?.subject_b ?? ""} maxLength={200} name="subjectB" />
                </label>
                <div className="admin-form-grid">
                  <label>
                    Test group size (%)
                    <input defaultValue={abTest?.test_percent ?? 20} max={50} min={10} name="abPercent" type="number" />
                  </label>
                  <label>
                    Pick the winner after (hours)
                    <input defaultValue={abTest?.wait_hours ?? 4} max={72} min={1} name="abWait" type="number" />
                  </label>
                  <label>
                    Winner has more
                    <select defaultValue={abTest?.metric ?? "opens"} name="abMetric">
                      <option value="opens">Opens</option>
                      <option value="clicks">Clicks</option>
                    </select>
                  </label>
                </div>
                <p className="small-note">
                  Half of the test group gets subject A and half gets B. The rest
                  of the list gets the winning subject when the wait is over.
                </p>
              </fieldset>
              <button className="button button-primary">Save setup</button>
            </form>

            <section className="admin-form">
              <h2>Design</h2>
              {campaign.html ? (
                <iframe className="mailer-preview" sandbox="" srcDoc={campaign.html} title="Email preview" />
              ) : (
                <p className="admin-empty">No design yet.</p>
              )}
              <Link className="button button-primary" href={`${path}/design`}>
                {campaign.html ? "Edit design" : "Design the email"}
              </Link>
              <form action={sendTest} className="mailer-inline-form">
                <input name="kind" type="hidden" value="campaign" />
                <input name="id" type="hidden" value={campaign.id} />
                <label>
                  Send a test to
                  <input defaultValue={email ?? ""} name="testEmail" type="email" />
                </label>
                <button className="button">Send test</button>
              </form>
              {campaign.html ? (
                <form action={saveAsTemplate} className="mailer-inline-form">
                  <input name="kind" type="hidden" value="campaign" />
                  <input name="id" type="hidden" value={campaign.id} />
                  <label>
                    Save this design as a template
                    <input maxLength={120} name="name" placeholder="Template name" required />
                  </label>
                  <button className="button">Save template</button>
                </form>
              ) : null}
            </section>
          </div>

          <section className="admin-form">
            <h2>Before you send</h2>
            <ul className="mailer-checklist">
              {checklist.map((item) => (
                <li data-done={item.done} key={item.label}>
                  {item.done ? "✓" : "○"} {item.label}
                </li>
              ))}
            </ul>
            {problems.length ? (
              <p className="form-error">{problems.join(" ")}</p>
            ) : (
              <div className="mailer-two-up">
                <form action={sendCampaignNow}>
                  <input name="campaignId" type="hidden" value={campaign.id} />
                  <label className="checkbox-row">
                    <input name="confirm" required type="checkbox" value="yes" />
                    Send to {recipients} people now. This cannot be undone.
                  </label>
                  <button className="button button-primary">Send now</button>
                </form>
                <form action={scheduleCampaign}>
                  <input name="campaignId" type="hidden" value={campaign.id} />
                  <label>
                    Or schedule it (Philadelphia time)
                    <input
                      defaultValue={campaign.scheduled_at ? isoToEasternLocal(campaign.scheduled_at) : ""}
                      name="sendAt"
                      required
                      type="datetime-local"
                    />
                  </label>
                  <button className="button">{campaign.status === "scheduled" ? "Change time" : "Schedule"}</button>
                </form>
              </div>
            )}
            {campaign.status === "scheduled" ? (
              <form action={unscheduleCampaign}>
                <input name="campaignId" type="hidden" value={campaign.id} />
                <button className="button">Cancel schedule and move back to drafts</button>
              </form>
            ) : null}
          </section>

          <div className="mailer-actions">
            <form action={duplicateCampaign}>
              <input name="campaignId" type="hidden" value={campaign.id} />
              <button className="button">Duplicate</button>
            </form>
            {campaign.status === "draft" ? (
              <form action={deleteCampaign}>
                <input name="campaignId" type="hidden" value={campaign.id} />
                <button className="button button-danger">Delete draft</button>
              </form>
            ) : null}
          </div>
        </>
      ) : (
        <CampaignReport
          abTest={abTest}
          abWinner={campaign.ab_winner}
          campaign={campaign}
          stats={stats}
        />
      )}
    </main>
  );
}

function CampaignReport({
  campaign,
  stats,
  abTest,
  abWinner,
}: {
  campaign: { id: string; subject: string | null; status: string; sent_at: string | null; queued_at: string | null; html: string | null };
  stats: Stats | null;
  abTest: AbTest;
  abWinner: string | null;
}) {
  if (!stats) return <p className="admin-empty">No report yet.</p>;
  const tiles = [
    { label: "Sent", value: String(stats.sent) },
    { label: "Delivered", value: String(stats.delivered), note: percent(stats.delivered, stats.sent) },
    { label: "Opened", value: String(stats.opened), note: percent(stats.opened, stats.sent) },
    { label: "Clicked", value: String(stats.clicked), note: percent(stats.clicked, stats.sent) },
    { label: "Unsubscribed", value: String(stats.unsubscribed), note: percent(stats.unsubscribed, stats.sent) },
    { label: "Bounced", value: String(stats.bounced), note: percent(stats.bounced, stats.sent) },
    { label: "Spam reports", value: String(stats.complained) },
    { label: "Not sent", value: String(stats.failed + stats.skipped) },
  ];
  return (
    <>
      <p className="admin-page-intro">
        {campaign.status === "sending"
          ? `Sending now. ${stats.waiting} still waiting.`
          : campaign.sent_at
            ? `Sent ${easternDateTime.format(new Date(campaign.sent_at))}.`
            : "Cancelled."}{" "}
        Subject: “{campaign.subject}”. Opens are an estimate, because some email
        apps block the tracking image and others open every message
        automatically.
      </p>
      <dl className="mailer-stats">
        {tiles.map((tile) => (
          <div key={tile.label}>
            <dt>{tile.label}</dt>
            <dd>
              {tile.value}
              {tile.note ? <small> {tile.note}</small> : null}
            </dd>
          </div>
        ))}
      </dl>

      {abTest ? (
        <section className="admin-table mailer-table">
          <h2>A/B subject test</h2>
          <div className="admin-table-head">
            <span>Version</span>
            <span>Sent</span>
            <span>Opened</span>
            <span>Clicked</span>
            <span />
          </div>
          {(["a", "b"] as const).map((variant) => {
            const row = stats.variants[variant] ?? { sent: 0, opened: 0, clicked: 0 };
            return (
              <div className="admin-table-row" key={variant}>
                <strong>
                  {variant.toUpperCase()}
                  <small className="admin-row-note">{variant === "a" ? campaign.subject : abTest.subject_b}</small>
                </strong>
                <span>{row.sent}</span>
                <span>{percent(row.opened, row.sent)}</span>
                <span>{percent(row.clicked, row.sent)}</span>
                <span>{abWinner === variant ? "Winner" : ""}</span>
              </div>
            );
          })}
          {!abWinner ? (
            <p className="small-note">
              The winner is chosen {abTest.wait_hours} hours after the test
              starts, by {abTest.metric}. The rest of the list gets it then.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="admin-table mailer-table">
        <h2>Clicks per link</h2>
        <div className="admin-table-head">
          <span>Link</span>
          <span>Clicks</span>
          <span>People</span>
          <span />
          <span />
        </div>
        {stats.links.length ? (
          stats.links.map((row) => (
            <div className="admin-table-row" key={row.link}>
              <strong className="mailer-link-cell">{row.link}</strong>
              <span>{row.clicks}</span>
              <span>{row.people}</span>
              <span />
              <span />
            </div>
          ))
        ) : (
          <p className="admin-empty">No clicks yet.</p>
        )}
      </section>

      {campaign.html ? (
        <details className="admin-form">
          <summary>See the email that was sent</summary>
          <iframe className="mailer-preview" sandbox="" srcDoc={campaign.html} title="Email preview" />
        </details>
      ) : null}

      <div className="mailer-actions">
        {campaign.status === "sent" ? (
          <form action={duplicateCampaign}>
            <input name="campaignId" type="hidden" value={campaign.id} />
            <input name="nonOpeners" type="hidden" value="yes" />
            <button className="button button-primary">Resend to people who did not open</button>
          </form>
        ) : null}
        <form action={duplicateCampaign}>
          <input name="campaignId" type="hidden" value={campaign.id} />
          <button className="button">Duplicate</button>
        </form>
        <form action={saveAsTemplate} className="mailer-inline-form">
          <input name="kind" type="hidden" value="campaign" />
          <input name="id" type="hidden" value={campaign.id} />
          <input aria-label="Template name" maxLength={120} name="name" placeholder="Template name" required />
          <button className="button">Save as template</button>
        </form>
      </div>
    </>
  );
}

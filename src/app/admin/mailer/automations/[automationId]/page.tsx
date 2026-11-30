import Link from "next/link";
import { notFound } from "next/navigation";
import {
  deleteAutomation,
  saveAsTemplate,
  sendTest,
  setAutomationActive,
  updateAutomation,
} from "@/app/admin/mailer/actions";
import { MailerHeader, percent } from "@/components/mailer/mailer-header";
import { AUTOMATION_TRIGGERS, MERGE_TAGS } from "@/lib/mailer/constants";
import { mailerPage } from "@/lib/mailer/page-auth";
import { easternDateTime } from "@/lib/mailer/time";

export const instant = false;

export default async function MailerAutomationPage({
  params,
  searchParams,
}: {
  params: Promise<{ automationId: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { automationId } = await params;
  const { message, error } = await searchParams;
  const path = `/admin/mailer/automations/${automationId}`;
  const { supabase, email } = await mailerPage(path);
  const { data: automation } = await supabase
    .from("mailer_automations")
    .select("id,name,trigger,delay_days,subject,preview_text,html,is_active,created_at")
    .eq("id", automationId)
    .maybeSingle();
  if (!automation) notFound();
  const trigger = AUTOMATION_TRIGGERS.find((item) => item.value === automation.trigger);
  const sentStatuses = ["sent", "delivered", "bounced", "complained"];
  const countWhere = (column?: "opened_at" | "clicked_at") => {
    let query = supabase
      .from("mailer_messages")
      .select("id", { count: "exact", head: true })
      .eq("automation_id", automationId)
      .in("status", sentStatuses);
    if (column) query = query.not(column, "is", null);
    return query;
  };
  const [{ count: sent }, { count: opened }, { count: clicked }, { data: recent }] = await Promise.all([
    countWhere(),
    countWhere("opened_at"),
    countWhere("clicked_at"),
    supabase
      .from("mailer_messages")
      .select("id,email,status,sent_at,queued_at,opened_at,clicked_at,contact_id")
      .eq("automation_id", automationId)
      .order("queued_at", { ascending: false })
      .limit(15),
  ]);

  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer/automations" error={error} message={message} title={automation.name}>
        <Link className="admin-home" href="/admin/mailer/automations">
          All automations
        </Link>
      </MailerHeader>
      <p className="admin-page-intro">
        <i className={`status-dot ${automation.is_active ? "published" : "draft"}`} />
        {automation.is_active
          ? `On since ${easternDateTime.format(new Date(automation.created_at))}. `
          : "Off. Nothing is sent until you turn it on. "}
        {trigger?.help}
      </p>

      <div className="mailer-two-up">
        <form action={updateAutomation} className="admin-form">
          <input name="automationId" type="hidden" value={automation.id} />
          <h2>Setup</h2>
          <label>
            Name (only staff see this)
            <input defaultValue={automation.name} maxLength={160} name="name" required />
          </label>
          <label>
            {trigger?.delayLabel ?? "Days"}
            <input defaultValue={automation.delay_days} max={365} min={0} name="delayDays" type="number" />
          </label>
          <label>
            Subject line
            <input defaultValue={automation.subject ?? ""} maxLength={200} name="subject" />
          </label>
          <label>
            Preview text
            <input defaultValue={automation.preview_text ?? ""} maxLength={200} name="previewText" />
          </label>
          <p className="small-note">
            Merge tags you can use:{" "}
            {MERGE_TAGS.map((tag) => (
              <code key={tag.tag} title={tag.label}>
                {tag.tag}{" "}
              </code>
            ))}
          </p>
          <button className="button button-primary">Save setup</button>
        </form>

        <section className="admin-form">
          <h2>Email</h2>
          {automation.html ? (
            <iframe className="mailer-preview" sandbox="" srcDoc={automation.html} title="Email preview" />
          ) : (
            <p className="admin-empty">No design yet.</p>
          )}
          <Link className="button button-primary" href={`${path}/design`}>
            {automation.html ? "Edit design" : "Design the email"}
          </Link>
          <form action={sendTest} className="mailer-inline-form">
            <input name="kind" type="hidden" value="automation" />
            <input name="id" type="hidden" value={automation.id} />
            <label>
              Send a test to
              <input defaultValue={email ?? ""} name="testEmail" type="email" />
            </label>
            <button className="button">Send test</button>
          </form>
          {automation.html ? (
            <form action={saveAsTemplate} className="mailer-inline-form">
              <input name="kind" type="hidden" value="automation" />
              <input name="id" type="hidden" value={automation.id} />
              <input aria-label="Template name" maxLength={120} name="name" placeholder="Template name" required />
              <button className="button">Save as template</button>
            </form>
          ) : null}
        </section>
      </div>

      <div className="mailer-actions">
        <form action={setAutomationActive}>
          <input name="automationId" type="hidden" value={automation.id} />
          <input name="active" type="hidden" value={automation.is_active ? "false" : "true"} />
          <button className={`button ${automation.is_active ? "" : "button-primary"}`}>
            {automation.is_active ? "Pause automation" : "Turn on"}
          </button>
        </form>
        {!automation.is_active ? (
          <form action={deleteAutomation}>
            <input name="automationId" type="hidden" value={automation.id} />
            <button className="button button-danger">Delete</button>
          </form>
        ) : null}
      </div>
      {!automation.is_active ? (
        <p className="small-note">
          Turning it on only reaches people from that moment forward, so nobody
          gets an old welcome or thank-you all at once.
        </p>
      ) : null}

      <section className="admin-review">
        <h2>Results</h2>
        <dl className="mailer-stats">
          <div>
            <dt>Sent</dt>
            <dd>{sent ?? 0}</dd>
          </div>
          <div>
            <dt>Opened</dt>
            <dd>{percent(opened ?? 0, sent ?? 0)}</dd>
          </div>
          <div>
            <dt>Clicked</dt>
            <dd>{percent(clicked ?? 0, sent ?? 0)}</dd>
          </div>
        </dl>
      </section>
      <section className="admin-table mailer-table">
        <div className="admin-table-head">
          <span>Recipient</span>
          <span>Status</span>
          <span>When</span>
          <span>Opened</span>
          <span>Clicked</span>
        </div>
        {recent?.length ? (
          recent.map((row) => (
            <div className="admin-table-row" key={row.id}>
              <strong>
                <Link href={`/admin/mailer/contacts/${row.contact_id}`}>{row.email}</Link>
              </strong>
              <span>{row.status}</span>
              <span>{easternDateTime.format(new Date(row.sent_at ?? row.queued_at))}</span>
              <span>{row.opened_at ? "Yes" : ""}</span>
              <span>{row.clicked_at ? "Yes" : ""}</span>
            </div>
          ))
        ) : (
          <p className="admin-empty">Nothing sent yet.</p>
        )}
      </section>
    </main>
  );
}

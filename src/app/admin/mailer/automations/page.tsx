import Link from "next/link";
import { createAutomation } from "@/app/admin/mailer/actions";
import { MailerHeader } from "@/components/mailer/mailer-header";
import { AUTOMATION_TRIGGERS } from "@/lib/mailer/constants";
import { mailerPage } from "@/lib/mailer/page-auth";

export const instant = false;

export default async function MailerAutomationsPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const { supabase } = await mailerPage("/admin/mailer/automations");
  const { data: automations } = await supabase
    .from("mailer_automations")
    .select("id,name,trigger,delay_days,subject,is_active")
    .order("trigger")
    .order("delay_days");
  const sentCounts = await Promise.all(
    (automations ?? []).map(async (automation) => {
      const { count } = await supabase
        .from("mailer_messages")
        .select("id", { count: "exact", head: true })
        .eq("automation_id", automation.id)
        .in("status", ["sent", "delivered", "bounced", "complained"]);
      return count ?? 0;
    }),
  );
  const triggerLabel = Object.fromEntries(AUTOMATION_TRIGGERS.map((trigger) => [trigger.value, trigger]));

  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer/automations" error={error} message={message} title="Automations" />
      <p className="admin-page-intro">
        Automations send one email to each person when something happens, such
        as joining the list or a class starting soon. They check every few
        minutes and never send the same email to the same person twice for the
        same class, membership or gift. Reminders about a class or membership
        someone has are sent even to people who turned off newsletters, but
        never to anyone who unsubscribed from everything.
      </p>
      <section className="admin-table mailer-table">
        <div className="admin-table-head">
          <span>Automation</span>
          <span>When</span>
          <span>Sent so far</span>
          <span>Status</span>
          <span />
        </div>
        {automations?.length ? (
          automations.map((automation, index) => {
            const trigger = triggerLabel[automation.trigger];
            return (
              <div className="admin-table-row" key={automation.id}>
                <strong>
                  <Link href={`/admin/mailer/automations/${automation.id}`}>{automation.name}</Link>
                  <small className="admin-row-note">{automation.subject || "No subject yet"}</small>
                </strong>
                <span>
                  {trigger?.label ?? automation.trigger}
                  <small className="admin-row-note">
                    {trigger?.delayLabel}: {automation.delay_days}
                  </small>
                </span>
                <span>{sentCounts[index]}</span>
                <span>
                  <i className={`status-dot ${automation.is_active ? "published" : "draft"}`} />
                  {automation.is_active ? "On" : "Off"}
                </span>
                <span />
              </div>
            );
          })
        ) : (
          <p className="admin-empty">No automations yet. Start with a welcome email.</p>
        )}
      </section>
      <form action={createAutomation} className="admin-form">
        <h2>New automation</h2>
        <div className="admin-form-grid">
          <label>
            Name
            <input maxLength={160} name="name" placeholder="Welcome email" required />
          </label>
          <label>
            Sends when
            <select name="trigger" required>
              {AUTOMATION_TRIGGERS.map((trigger) => (
                <option key={trigger.value} value={trigger.value}>
                  {trigger.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ul className="mailer-help-list">
          {AUTOMATION_TRIGGERS.map((trigger) => (
            <li key={trigger.value}>
              <strong>{trigger.label}.</strong> {trigger.help}
            </li>
          ))}
        </ul>
        <button className="button button-primary">Create automation</button>
      </form>
    </main>
  );
}

import { saveMailerSettings } from "@/app/admin/mailer/actions";
import { MailerHeader } from "@/components/mailer/mailer-header";
import { getMailerSettings, siteUrl } from "@/lib/mailer/engine";
import { mailerPage } from "@/lib/mailer/page-auth";

export const instant = false;

export default async function MailerSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const { supabase, canManageSettings } = await mailerPage("/admin/mailer/settings", ["mailer", "mailer_settings"]);
  const settings = await getMailerSettings(supabase);
  const base = siteUrl();
  const fromEmail = settings.from_email ?? process.env.MAILER_FROM_EMAIL ?? null;
  const setup = [
    { done: Boolean(process.env.RESEND_API_KEY), label: "RESEND_API_KEY is set in Vercel" },
    { done: Boolean(fromEmail), label: "Sending address chosen below, on a domain verified in Resend" },
    { done: Boolean(process.env.RESEND_WEBHOOK_SECRET), label: `Resend webhook points to ${base}/api/mailer/webhook and RESEND_WEBHOOK_SECRET is set` },
    { done: Boolean(process.env.CRON_SECRET), label: "CRON_SECRET is set in Vercel and, with MAILER_CRON_URL, in GitHub Actions secrets, so scheduled sends and automations run every 5 minutes" },
    { done: Boolean(process.env.NEXT_PUBLIC_SITE_URL), label: `NEXT_PUBLIC_SITE_URL is set (links in emails use ${base})` },
  ];
  const embed = `<iframe src="${base}/newsletter/embed" title="Join the Allens Lane mailing list" style="width:100%;max-width:480px;height:420px;border:0"></iframe>`;

  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer/settings" error={error} message={message} title="Mailer settings" />

      <section className="admin-form">
        <h2>Setup</h2>
        <ul className="mailer-checklist">
          {setup.map((item) => (
            <li data-done={item.done} key={item.label}>
              {item.done ? "✓" : "○"} {item.label}
            </li>
          ))}
        </ul>
        <p className="small-note">
          In Resend, verify a sending subdomain such as news.allenslane.org
          (add the SPF, DKIM and DMARC records it shows you), turn on open and
          click tracking for that domain, and add a webhook for all email
          events. Keeping newsletters on their own subdomain protects the
          receipts and password emails sent from the main domain.
        </p>
      </section>

      <form action={saveMailerSettings} className="admin-form">
        <h2>Sender and footer</h2>
        <fieldset disabled={!canManageSettings}>
          <div className="admin-form-grid">
            <label>
              From name
              <input defaultValue={settings.from_name} maxLength={100} name="fromName" required />
            </label>
            <label>
              From address
              <input defaultValue={settings.from_email ?? ""} name="fromEmail" placeholder="hello@news.allenslane.org" type="email" />
            </label>
            <label>
              Replies go to
              <input defaultValue={settings.reply_to ?? ""} name="replyTo" placeholder="info@allenslane.org" type="email" />
            </label>
          </div>
          <label>
            Mailing address (required in every marketing email)
            <textarea defaultValue={settings.mailing_address} maxLength={300} name="mailingAddress" required rows={2} />
          </label>
          <label>
            Email topics, one per line
            <textarea defaultValue={settings.topics.join("\n")} name="topics" rows={5} />
          </label>
          <p className="small-note">
            Subscribers can turn individual topics off in their preferences.
            A campaign sent under a topic skips people who turned it off.
          </p>
          <label className="checkbox-row">
            <input defaultChecked={settings.double_opt_in} name="doubleOptIn" type="checkbox" value="yes" />
            Ask people who use the sign-up form to confirm by email (double opt-in, recommended)
          </label>
          {canManageSettings ? <button className="button button-primary">Save settings</button> : null}
        </fieldset>
        {!canManageSettings ? <p className="small-note">Changing these settings needs the Mailer settings permission.</p> : null}
      </form>

      <section className="admin-form">
        <h2>Sign-up form</h2>
        <p>
          Link to <a href="/newsletter">{base}/newsletter</a>, or paste this code
          into any page of the main website:
        </p>
        <textarea className="mailer-code" readOnly rows={3} value={embed} />
      </section>
    </main>
  );
}

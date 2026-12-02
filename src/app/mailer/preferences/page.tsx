import type { Metadata } from "next";
import { savePreferences, unsubscribeAllFromPreferences } from "@/app/newsletter/actions";
import { SiteFrame } from "@/components/site-frame";
import { getMailerSettings } from "@/lib/mailer/engine";
import { createAdminClient } from "@/lib/supabase/admin";

export const instant = false;

export const metadata: Metadata = { title: "Email preferences · Allens Lane Art Center", robots: { index: false } };

export default async function PreferencesPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string; message?: string; error?: string }>;
}) {
  const { t = "", message, error } = await searchParams;
  const valid = /^[0-9a-f-]{36}$/i.test(t);
  const admin = createAdminClient();
  const [{ data: contact }, settings] = await Promise.all([
    valid
      ? admin
          .from("mailer_contacts")
          .select("email,first_name,last_name,status,opted_out_topics")
          .eq("token", t)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    getMailerSettings(admin),
  ]);

  return (
    <SiteFrame>
      <main className="legal-page newsletter-status">
        <p className="eyebrow">Allens Lane mailing list</p>
        <h1>Email preferences</h1>
        {message ? <p className="success-message">{message}</p> : null}
        {error ? <p className="form-error">{error}</p> : null}
        {!contact ? (
          <p>This link is not valid. Use the link at the bottom of any email from us.</p>
        ) : (
          <>
            <p>
              Preferences for <strong>{contact.email}</strong>.{" "}
              {contact.status === "subscribed"
                ? "You are subscribed."
                : "You are not subscribed to marketing emails right now."}
            </p>
            <form action={savePreferences} className="newsletter-form">
              <input name="token" type="hidden" value={t} />
              <div className="newsletter-names">
                <label>
                  First name
                  <input defaultValue={contact.first_name ?? ""} maxLength={100} name="firstName" />
                </label>
                <label>
                  Last name
                  <input defaultValue={contact.last_name ?? ""} maxLength={100} name="lastName" />
                </label>
              </div>
              {settings.topics.length ? (
                <fieldset>
                  <legend>Send me emails about</legend>
                  {settings.topics.map((topic) => (
                    <label className="check-label" key={topic}>
                      <input
                        defaultChecked={!(contact.opted_out_topics as string[]).includes(topic)}
                        name="topic"
                        type="checkbox"
                        value={topic}
                      />{" "}
                      {topic}
                    </label>
                  ))}
                </fieldset>
              ) : null}
              {contact.status !== "subscribed" && contact.status !== "cleaned" ? (
                <label className="check-label">
                  <input name="resubscribe" type="checkbox" value="yes" /> Subscribe me again
                </label>
              ) : null}
              <button className="button button-primary">Save preferences</button>
            </form>
            {contact.status === "subscribed" ? (
              <form action={unsubscribeAllFromPreferences}>
                <input name="token" type="hidden" value={t} />
                <button className="button">Unsubscribe from all marketing emails</button>
              </form>
            ) : null}
          </>
        )}
      </main>
    </SiteFrame>
  );
}

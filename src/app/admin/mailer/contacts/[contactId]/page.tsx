import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteContact, setContactStatus, updateContact } from "@/app/admin/mailer/actions";
import { MailerHeader } from "@/components/mailer/mailer-header";
import { CONTACT_SOURCES, CONTACT_STATUSES } from "@/lib/mailer/constants";
import { mailerPage } from "@/lib/mailer/page-auth";
import { easternDateTime } from "@/lib/mailer/time";

export const instant = false;

type MessageRow = {
  id: string;
  status: string;
  sent_at: string | null;
  queued_at: string;
  opened_at: string | null;
  clicked_at: string | null;
  mailer_campaigns: { id: string; name: string } | null;
  mailer_automations: { id: string; name: string } | null;
};

export default async function MailerContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ contactId: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { contactId } = await params;
  const { message, error } = await searchParams;
  const { supabase, canManageSettings } = await mailerPage(`/admin/mailer/contacts/${contactId}`);
  const [{ data: contact }, { data: messages }, { data: settings }] = await Promise.all([
    supabase
      .from("mailer_contacts")
      .select("id,email,first_name,last_name,account_id,status,source,tags,custom_fields,opted_out_topics,status_reason,subscribed_at,unsubscribed_at,created_at")
      .eq("id", contactId)
      .maybeSingle(),
    supabase
      .from("mailer_messages")
      .select("id,status,sent_at,queued_at,opened_at,clicked_at,mailer_campaigns(id,name),mailer_automations(id,name)")
      .eq("contact_id", contactId)
      .order("queued_at", { ascending: false })
      .limit(50),
    supabase.from("mailer_settings").select("topics").eq("id", 1).maybeSingle(),
  ]);
  if (!contact) notFound();
  const history = (messages ?? []) as unknown as MessageRow[];
  const customFields = Object.entries((contact.custom_fields ?? {}) as Record<string, string>)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");

  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer/contacts" error={error} message={message} title={contact.email} />
      <section className="admin-review">
        <dl>
          <dt>Status</dt>
          <dd>
            {CONTACT_STATUSES.find((status) => status.value === contact.status)?.label}
            {contact.status_reason ? ` · ${contact.status_reason}` : ""}
          </dd>
          <dt>Came from</dt>
          <dd>
            {CONTACT_SOURCES[contact.source]}
            {contact.account_id ? " · has an Allens Lane account" : ""}
          </dd>
          <dt>Joined</dt>
          <dd>{easternDateTime.format(new Date(contact.subscribed_at ?? contact.created_at))}</dd>
          {contact.unsubscribed_at ? (
            <>
              <dt>Unsubscribed</dt>
              <dd>{easternDateTime.format(new Date(contact.unsubscribed_at))}</dd>
            </>
          ) : null}
        </dl>
        <div className="box-office-actions">
          {contact.status === "subscribed" || contact.status === "pending" ? (
            <form action={setContactStatus}>
              <input name="contactId" type="hidden" value={contact.id} />
              <input name="status" type="hidden" value="unsubscribed" />
              <button className="button order-refund">Unsubscribe</button>
            </form>
          ) : contact.status === "unsubscribed" ? (
            <form action={setContactStatus}>
              <input name="contactId" type="hidden" value={contact.id} />
              <input name="status" type="hidden" value="subscribed" />
              <label className="checkbox-row">
                <input name="asked" required type="checkbox" value="yes" /> They asked to be added back
              </label>
              <button className="button">Resubscribe</button>
            </form>
          ) : null}
          {canManageSettings && !contact.account_id ? (
            <form action={deleteContact}>
              <input name="contactId" type="hidden" value={contact.id} />
              <button className="button order-refund">Delete contact and history</button>
            </form>
          ) : null}
        </div>
      </section>

      <form action={updateContact} className="admin-form">
        <input name="contactId" type="hidden" value={contact.id} />
        <h2>Details</h2>
        <div className="admin-form-grid">
          <label>
            First name
            <input defaultValue={contact.first_name ?? ""} name="firstName" />
          </label>
          <label>
            Last name
            <input defaultValue={contact.last_name ?? ""} name="lastName" />
          </label>
        </div>
        <label>
          Tags (comma separated)
          <input defaultValue={(contact.tags as string[]).join(", ")} name="tags" />
        </label>
        <label>
          Custom fields (one per line, like <code>Neighborhood: Mt. Airy</code>)
          <textarea defaultValue={customFields} name="customFields" rows={3} />
        </label>
        <fieldset className="box-office-payment">
          <legend>Topics they do not want</legend>
          {((settings?.topics ?? []) as string[]).map((topic) => (
            <label key={topic}>
              <input
                defaultChecked={(contact.opted_out_topics as string[]).includes(topic)}
                name="optedOut"
                type="checkbox"
                value={topic}
              />
              {topic}
            </label>
          ))}
        </fieldset>
        <button className="button button-primary">Save contact</button>
      </form>

      <section className="admin-table mailer-table">
        <div className="admin-table-head">
          <span>Email</span>
          <span>Status</span>
          <span>Sent</span>
          <span>Opened</span>
          <span>Clicked</span>
        </div>
        {history.length ? (
          history.map((row) => (
            <div className="admin-table-row" key={row.id}>
              <strong>
                {row.mailer_campaigns ? (
                  <Link href={`/admin/mailer/campaigns/${row.mailer_campaigns.id}`}>{row.mailer_campaigns.name}</Link>
                ) : row.mailer_automations ? (
                  <Link href={`/admin/mailer/automations/${row.mailer_automations.id}`}>{row.mailer_automations.name}</Link>
                ) : (
                  "Email"
                )}
              </strong>
              <span>{row.status}</span>
              <span>{row.sent_at ? easternDateTime.format(new Date(row.sent_at)) : "—"}</span>
              <span>{row.opened_at ? easternDateTime.format(new Date(row.opened_at)) : "—"}</span>
              <span>{row.clicked_at ? easternDateTime.format(new Date(row.clicked_at)) : "—"}</span>
            </div>
          ))
        ) : (
          <p className="admin-empty">No Mailer emails sent to this person yet.</p>
        )}
      </section>
    </main>
  );
}

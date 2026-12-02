import Link from "next/link";
import { addContact, importContacts, syncContacts } from "@/app/admin/mailer/actions";
import { MailerHeader } from "@/components/mailer/mailer-header";
import { CONTACT_SOURCES, CONTACT_STATUSES } from "@/lib/mailer/constants";
import { mailerPage } from "@/lib/mailer/page-auth";

export const instant = false;
const PAGE_SIZE = 50;

export default async function MailerContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; tag?: string; page?: string; message?: string; error?: string }>;
}) {
  const params = await searchParams;
  const { supabase } = await mailerPage("/admin/mailer/contacts");
  const page = Math.max(1, Number(params.page) || 1);
  let query = supabase
    .from("mailer_contacts")
    .select("id,email,first_name,last_name,status,source,tags,created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const search = params.q?.trim().replace(/[%,()]/g, "");
  if (search) query = query.or(`email.ilike.%${search}%,first_name.ilike.%${search}%,last_name.ilike.%${search}%`);
  if (params.status) query = query.eq("status", params.status);
  if (params.tag) query = query.contains("tags", [params.tag.toLowerCase()]);
  const { data: contacts, count } = await query;
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const link = (next: number) => {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (params.status) search.set("status", params.status);
    if (params.tag) search.set("tag", params.tag);
    search.set("page", String(next));
    return `/admin/mailer/contacts?${search}`;
  };

  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer/contacts" error={params.error} message={params.message} title="Contacts">
        <form action={syncContacts}>
          <button className="button">Sync accounts now</button>
        </form>
      </MailerHeader>
      <p className="admin-page-intro">
        Every Allens Lane account is added automatically. People who unsubscribe
        or whose email bounces are never emailed again, even if they are
        imported later.
      </p>
      <form className="audit-filters" method="get">
        <label>
          Search
          <input defaultValue={params.q} name="q" placeholder="Name or email" />
        </label>
        <label>
          Status
          <select defaultValue={params.status ?? ""} name="status">
            <option value="">Any</option>
            {CONTACT_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>{status.label}</option>
            ))}
          </select>
        </label>
        <label>
          Tag
          <input defaultValue={params.tag} name="tag" placeholder="e.g. volunteers" />
        </label>
        <button className="button">Filter</button>
      </form>
      <section className="admin-table mailer-table">
        <div className="admin-table-head">
          <span>Contact</span>
          <span>Status</span>
          <span>Came from</span>
          <span>Tags</span>
          <span>Added</span>
        </div>
        {contacts?.length ? (
          contacts.map((contact) => (
            <div className="admin-table-row" key={contact.id}>
              <strong>
                <Link href={`/admin/mailer/contacts/${contact.id}`}>{contact.email}</Link>
                {contact.first_name || contact.last_name ? (
                  <small className="admin-row-note">{[contact.first_name, contact.last_name].filter(Boolean).join(" ")}</small>
                ) : null}
              </strong>
              <span>{CONTACT_STATUSES.find((status) => status.value === contact.status)?.label}</span>
              <span>{CONTACT_SOURCES[contact.source]}</span>
              <span>{(contact.tags as string[]).join(", ") || "—"}</span>
              <span>{new Date(contact.created_at).toLocaleDateString("en-US", { timeZone: "America/New_York" })}</span>
            </div>
          ))
        ) : (
          <p className="admin-empty">No contacts match. Use “Sync accounts now” to add every Allens Lane account.</p>
        )}
      </section>
      <div className="audit-pages">
        <span>
          {count ?? 0} contact{count === 1 ? "" : "s"} · page {page} of {pages}
        </span>
        <span>
          {page > 1 ? <Link href={link(page - 1)}>← Newer</Link> : null}{" "}
          {page < pages ? <Link href={link(page + 1)}>Older →</Link> : null}
        </span>
      </div>

      <div className="mailer-two-up">
        <form action={addContact} className="admin-form">
          <h2>Add a contact</h2>
          <label>
            Email
            <input name="email" required type="email" />
          </label>
          <div className="admin-form-grid">
            <label>
              First name
              <input name="firstName" />
            </label>
            <label>
              Last name
              <input name="lastName" />
            </label>
          </div>
          <label>
            Tags (comma separated)
            <input name="tags" placeholder="volunteers, gala 2026" />
          </label>
          <label className="checkbox-row">
            <input name="permission" required type="checkbox" value="yes" /> This person asked to get Allens Lane emails.
          </label>
          <button className="button button-primary">Add contact</button>
        </form>
        <form action={importContacts} className="admin-form">
          <h2>Import a CSV</h2>
          <p className="small-note">
            Columns: <code>email</code> (required), <code>first_name</code>, <code>last_name</code>,{" "}
            <code>tags</code> (separate tags with semicolons). Exports from other email tools work as
            long as they have an email column.
          </p>
          <label>
            CSV file
            <input accept=".csv,text/csv" name="file" required type="file" />
          </label>
          <label>
            Add these tags to everyone imported
            <input name="tags" placeholder="imported 2026" />
          </label>
          <label className="checkbox-row">
            <input name="permission" required type="checkbox" value="yes" /> Everyone on this list agreed to
            receive Allens Lane emails.
          </label>
          <button className="button button-primary">Import</button>
        </form>
      </div>
    </main>
  );
}

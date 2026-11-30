import Link from "next/link";
import { createTemplate, deleteTemplate } from "@/app/admin/mailer/actions";
import { MailerHeader } from "@/components/mailer/mailer-header";
import { mailerPage } from "@/lib/mailer/page-auth";
import { easternDateTime } from "@/lib/mailer/time";

export const instant = false;

export default async function MailerTemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const { supabase } = await mailerPage("/admin/mailer/templates");
  const { data: rows } = await supabase
    .from("mailer_templates")
    .select("id,name,kind,html,updated_at")
    .order("kind", { ascending: false })
    .order("name");
  const templates = (rows ?? []).filter((row) => row.kind === "template");
  const blocks = (rows ?? []).filter((row) => row.kind === "block");

  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer/templates" error={error} message={message} title="Templates" />
      <p className="admin-page-intro">
        Templates are starting points for campaigns and automations. Saved
        blocks are single sections, like a header with the logo or a donate
        button, that show up in the builder’s “Saved blocks” list.
      </p>
      <form action={createTemplate} className="admin-form mailer-inline-form">
        <label>
          New template
          <input maxLength={120} name="name" placeholder="Event announcement" required />
        </label>
        <button className="button button-primary">Create and design</button>
      </form>
      <section className="mailer-template-grid">
        {templates.length ? (
          templates.map((template) => (
            <article className="mailer-template-card" key={template.id}>
              {template.html ? (
                <iframe sandbox="" srcDoc={template.html} tabIndex={-1} title={`${template.name} preview`} />
              ) : (
                <div className="mailer-template-empty">Not designed yet</div>
              )}
              <h3>{template.name}</h3>
              <small className="admin-row-note">Edited {easternDateTime.format(new Date(template.updated_at))}</small>
              <div className="mailer-actions">
                <Link className="button" href={`/admin/mailer/templates/${template.id}/design`}>
                  Edit
                </Link>
                <form action={deleteTemplate}>
                  <input name="templateId" type="hidden" value={template.id} />
                  <button className="button button-danger">Delete</button>
                </form>
              </div>
            </article>
          ))
        ) : (
          <p className="admin-empty">
            No saved templates yet. The builder always offers the three Allens
            Lane starter designs.
          </p>
        )}
      </section>
      <section className="admin-table mailer-table">
        <h2>Saved blocks</h2>
        <div className="admin-table-head">
          <span>Block</span>
          <span>Saved</span>
          <span />
          <span />
          <span />
        </div>
        {blocks.length ? (
          blocks.map((block) => (
            <div className="admin-table-row" key={block.id}>
              <strong>{block.name}</strong>
              <span>{easternDateTime.format(new Date(block.updated_at))}</span>
              <span />
              <span />
              <span>
                <form action={deleteTemplate}>
                  <input name="templateId" type="hidden" value={block.id} />
                  <button className="button button-danger">Delete</button>
                </form>
              </span>
            </div>
          ))
        ) : (
          <p className="admin-empty">
            To save a block, select a section in the builder and choose “Save
            selection as block”.
          </p>
        )}
      </section>
    </main>
  );
}

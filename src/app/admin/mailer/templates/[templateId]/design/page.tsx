import { notFound } from "next/navigation";
import { saveBlock, saveDesign } from "@/app/admin/mailer/actions";
import { EmailDesigner } from "@/components/mailer/email-designer";
import { designOptions } from "@/lib/mailer/design-options";
import { mailerPage } from "@/lib/mailer/page-auth";

export const instant = false;

export default async function TemplateDesignPage({ params }: { params: Promise<{ templateId: string }> }) {
  const { templateId } = await params;
  const { supabase } = await mailerPage(`/admin/mailer/templates/${templateId}/design`);
  const { data: template } = await supabase
    .from("mailer_templates")
    .select("id,name,kind,mjml,html")
    .eq("id", templateId)
    .eq("kind", "template")
    .maybeSingle();
  if (!template) notFound();
  const options = await designOptions(supabase, template.id);
  return (
    <main className="admin-page admin-page-wide">
      <h1 className="visually-hidden">Design template “{template.name}”</h1>
      <EmailDesigner
        backHref="/admin/mailer/templates"
        hiddenFields={{ kind: "template", id: template.id }}
        initialHtml={template.html}
        initialMjml={template.mjml}
        initialMode={template.mjml || !template.html ? "builder" : "html"}
        saveAction={saveDesign}
        saveBlockAction={saveBlock}
        {...options}
      />
    </main>
  );
}

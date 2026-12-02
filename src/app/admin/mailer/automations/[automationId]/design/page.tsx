import { notFound } from "next/navigation";
import { saveBlock, saveDesign } from "@/app/admin/mailer/actions";
import { EmailDesigner } from "@/components/mailer/email-designer";
import { designOptions } from "@/lib/mailer/design-options";
import { mailerPage } from "@/lib/mailer/page-auth";

export const instant = false;

export default async function AutomationDesignPage({ params }: { params: Promise<{ automationId: string }> }) {
  const { automationId } = await params;
  const back = `/admin/mailer/automations/${automationId}`;
  const { supabase } = await mailerPage(`${back}/design`);
  const { data: automation } = await supabase
    .from("mailer_automations")
    .select("id,name,editor,mjml,html")
    .eq("id", automationId)
    .maybeSingle();
  if (!automation) notFound();
  const options = await designOptions(supabase);
  return (
    <main className="admin-page admin-page-wide">
      <h1 className="visually-hidden">Design “{automation.name}”</h1>
      <EmailDesigner
        backHref={back}
        hiddenFields={{ kind: "automation", id: automation.id }}
        initialHtml={automation.html}
        initialMjml={automation.mjml}
        initialMode={automation.editor === "html" ? "html" : "builder"}
        saveAction={saveDesign}
        saveBlockAction={saveBlock}
        {...options}
      />
    </main>
  );
}

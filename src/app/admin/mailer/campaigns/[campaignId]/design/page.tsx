import { notFound, redirect } from "next/navigation";
import { saveBlock, saveDesign } from "@/app/admin/mailer/actions";
import { EmailDesigner } from "@/components/mailer/email-designer";
import { designOptions } from "@/lib/mailer/design-options";
import { mailerPage } from "@/lib/mailer/page-auth";

export const instant = false;

export default async function CampaignDesignPage({ params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = await params;
  const back = `/admin/mailer/campaigns/${campaignId}`;
  const { supabase } = await mailerPage(`${back}/design`);
  const { data: campaign } = await supabase
    .from("mailer_campaigns")
    .select("id,name,status,editor,mjml,html")
    .eq("id", campaignId)
    .maybeSingle();
  if (!campaign) notFound();
  if (!["draft", "scheduled"].includes(campaign.status))
    redirect(`${back}?error=${encodeURIComponent("A sent campaign cannot be changed. Duplicate it instead.")}`);
  const options = await designOptions(supabase);
  return (
    <main className="admin-page admin-page-wide">
      <h1 className="visually-hidden">Design “{campaign.name}”</h1>
      <EmailDesigner
        backHref={back}
        hiddenFields={{ kind: "campaign", id: campaign.id }}
        initialHtml={campaign.html}
        initialMjml={campaign.mjml}
        initialMode={campaign.editor === "html" ? "html" : "builder"}
        saveAction={saveDesign}
        saveBlockAction={saveBlock}
        {...options}
      />
    </main>
  );
}

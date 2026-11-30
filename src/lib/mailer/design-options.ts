import { STARTER_TEMPLATES } from "@/lib/mailer/starter-templates";
import type { createClient } from "@/lib/supabase/server";

/** Starter designs, saved templates and saved blocks for the email builder. */
export async function designOptions(supabase: Awaited<ReturnType<typeof createClient>>, excludeId?: string) {
  const { data } = await supabase
    .from("mailer_templates")
    .select("id,name,kind,mjml")
    .not("mjml", "is", null)
    .order("name");
  const rows = (data ?? []).filter((row) => row.id !== excludeId) as { id: string; name: string; kind: string; mjml: string }[];
  return {
    starterTemplates: STARTER_TEMPLATES.map(({ id, name, mjml }) => ({ id: `starter-${id}`, name, mjml })),
    savedTemplates: rows.filter((row) => row.kind === "template").map(({ id, name, mjml }) => ({ id, name, mjml })),
    savedBlocks: rows.filter((row) => row.kind === "block").map(({ id, name, mjml }) => ({ id, name, mjml })),
  };
}

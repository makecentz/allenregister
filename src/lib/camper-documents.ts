import type { SupabaseClient } from "@supabase/supabase-js";
import { CAMPER_DOCUMENT_BUCKET, CAMPER_DOCUMENT_KINDS, camperDocumentDisplayName } from "@/lib/camp";

export type CamperDocument = { kind: string; label: string; name: string; url: string | null };

/** The latest upload of each kind per camper, with links that work for an hour. */
export async function loadCamperDocuments(supabase: SupabaseClient, participantIds: string[]) {
  const byCamper = new Map<string, CamperDocument[]>();
  if (!participantIds.length) return byCamper;
  const { data } = await supabase
    .from("camper_documents")
    .select("participant_id,kind,storage_path,created_at")
    .in("participant_id", participantIds)
    .order("created_at", { ascending: false });
  const rows = data ?? [];
  if (!rows.length) return byCamper;
  const { data: signed } = await supabase.storage
    .from(CAMPER_DOCUMENT_BUCKET)
    .createSignedUrls(rows.map((row) => row.storage_path), 60 * 60);
  const urlByPath = new Map((signed ?? []).map((entry) => [entry.path, entry.signedUrl]));
  for (const row of rows) {
    const list = byCamper.get(row.participant_id) ?? [];
    // Newest first, so keep only the latest upload of each kind.
    if (list.some((entry) => entry.kind === row.kind)) continue;
    list.push({
      kind: row.kind,
      label: CAMPER_DOCUMENT_KINDS.find((entry) => entry.kind === row.kind)?.label ?? row.kind,
      name: camperDocumentDisplayName(row.storage_path),
      url: urlByPath.get(row.storage_path) ?? null,
    });
    byCamper.set(row.participant_id, list);
  }
  return byCamper;
}

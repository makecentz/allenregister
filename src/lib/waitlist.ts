import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeEmailHtml, sendTransactionalEmail } from "@/lib/email";

export type WaitlistResult = "open" | "waitlisted" | "already_waiting";

/** Tells the office that a family joined a waitlist. */
export async function notifyWaitlistRequest(title: string, accountEmail: string | undefined, participantId: string) {
  await sendTransactionalEmail({
    to: "tara@allenslane.org",
    subject: `Waitlist request: ${title}`,
    html: `<p>A customer joined the waitlist for <strong>${escapeEmailHtml(title)}</strong>.</p><p>Account: ${escapeEmailHtml(accountEmail ?? "No email supplied")}</p><p>Participant: ${escapeEmailHtml(participantId)}</p>`,
    text: `A customer joined the waitlist for ${title}. Account: ${accountEmail ?? "No email supplied"}.`,
  });
}

/**
 * Checks for a space and, when the class, camp week or camp age group is
 * full, puts the participant on its waitlist instead. "open" means they can
 * register now.
 */
export async function joinWaitlistIfFull(
  supabase: SupabaseClient,
  entry: { itemId: string; title: string; participantId: string; accountEmail?: string; aftercare?: boolean },
): Promise<{ result: WaitlistResult; error: null } | { result: null; error: string }> {
  const { data, error } = await supabase.rpc("join_waitlist_if_full", {
    p_catalog_item_id: entry.itemId,
    p_participant_id: entry.participantId,
    p_aftercare: entry.aftercare ?? false,
  });
  // Until the waitlist migration has been run in Supabase, register as before.
  if (error?.code === "PGRST202") return { result: "open", error: null };
  if (error) return { result: null, error: error.message };
  const result = data as WaitlistResult;
  if (result === "waitlisted") {
    try {
      await notifyWaitlistRequest(entry.title, entry.accountEmail, entry.participantId);
    } catch {
      // The family keeps their place even if the email can't be sent.
    }
  }
  return { result, error: null };
}

/** What a family sees after being waitlisted for one or more offerings. */
export function waitlistMessage(titles: string[], alreadyWaiting = false) {
  const names = titles.join(", ");
  return alreadyWaiting
    ? `${names} ${titles.length === 1 ? "is" : "are"} still full. You're already on the waitlist and kept your place in line.`
    : `${names} ${titles.length === 1 ? "is" : "are"} full, so we added you to the waitlist. You haven't been charged. We'll contact you if a space opens.`;
}

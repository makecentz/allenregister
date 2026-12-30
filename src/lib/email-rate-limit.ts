import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

const PER_EMAIL_PER_HOUR = 3;
const PER_REQUESTER_PER_HOUR = 10;

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

// The existing email request log holds only hashes and timestamps. Use a
// distinct key prefix for recovery so it never uses up ticket resend limits.
export async function allowEmailRequest(emailKey: string, requesterKey: string | null) {
  const admin = createAdminClient();
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const emailHash = hash(emailKey);
  const requesterHash = requesterKey ? hash(requesterKey) : null;
  const { count: byEmail, error: emailError } = await admin
    .from("ticket_resend_requests")
    .select("id", { count: "exact", head: true })
    .eq("email_hash", emailHash)
    .gte("created_at", since);
  const { count: byRequester, error: requesterError } = requesterHash
    ? await admin
        .from("ticket_resend_requests")
        .select("id", { count: "exact", head: true })
        .eq("requester_hash", requesterHash)
        .gte("created_at", since)
    : { count: 0, error: null };
  const { error: writeError } = await admin
    .from("ticket_resend_requests")
    .insert({ email_hash: emailHash, requester_hash: requesterHash });
  if (emailError || requesterError || writeError) return { emailOk: false, requesterOk: false };
  return {
    emailOk: (byEmail ?? 0) < PER_EMAIL_PER_HOUR,
    requesterOk: (byRequester ?? 0) < PER_REQUESTER_PER_HOUR,
  };
}

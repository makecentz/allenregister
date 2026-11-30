import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { renderEmail, mailerLinks } from "@/lib/mailer/render";
import { sendResendBatch, type OutgoingEmail } from "@/lib/mailer/resend";

type AdminClient = ReturnType<typeof createAdminClient>;

export type MailerSettings = {
  from_name: string;
  from_email: string | null;
  reply_to: string | null;
  mailing_address: string;
  topics: string[];
  double_opt_in: boolean;
};

export function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL)
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

export async function getMailerSettings(client: { from: AdminClient["from"] }) {
  const { data } = await client
    .from("mailer_settings")
    .select("from_name,from_email,reply_to,mailing_address,topics,double_opt_in")
    .eq("id", 1)
    .maybeSingle();
  return (data ?? {
    from_name: "Allens Lane Art Center",
    from_email: null,
    reply_to: null,
    mailing_address: "",
    topics: [],
    double_opt_in: true,
  }) as MailerSettings;
}

export function senderAddress(settings: MailerSettings) {
  const email = settings.from_email ?? process.env.MAILER_FROM_EMAIL ?? null;
  if (!email) return null;
  return `${settings.from_name.replace(/[<>"]/g, "")} <${email}>`;
}

type ClaimedMessage = {
  id: string;
  campaign_id: string | null;
  automation_id: string | null;
  contact_id: string;
  email: string;
  variant: "a" | "b";
  merge_data: Record<string, unknown>;
  attempts: number;
};

type Content = { subject: string; subject_b?: string | null; preview_text: string | null; html: string | null };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends queued Mailer messages in batches of up to 100 through Resend.
 * Each run sends at most `maxBatches` batches, pausing between them to stay
 * under Resend's rate limit. Returns how many emails were handed to Resend.
 */
export async function processMailerQueue({ maxBatches = 8 } = {}) {
  const admin = createAdminClient();
  const settings = await getMailerSettings(admin);
  const from = senderAddress(settings);
  if (!from || !process.env.RESEND_API_KEY) return { sent: 0, failed: 0, reason: "not_configured" };
  const base = siteUrl();
  let sent = 0;
  let failed = 0;

  for (let batch = 0; batch < maxBatches; batch += 1) {
    const { data: claimed, error } = await admin.rpc("mailer_claim_messages", { p_limit: 100 });
    if (error) throw new Error(error.message);
    const messages = (claimed ?? []) as ClaimedMessage[];
    if (!messages.length) break;

    const contactIds = [...new Set(messages.map((message) => message.contact_id))];
    const campaignIds = [...new Set(messages.map((message) => message.campaign_id).filter(Boolean))] as string[];
    const automationIds = [...new Set(messages.map((message) => message.automation_id).filter(Boolean))] as string[];
    const [{ data: contacts }, { data: campaigns }, { data: automations }] = await Promise.all([
      admin.from("mailer_contacts").select("id,email,first_name,last_name,token").in("id", contactIds),
      campaignIds.length
        ? admin.from("mailer_campaigns").select("id,subject,preview_text,html,ab_test").in("id", campaignIds)
        : Promise.resolve({ data: [] }),
      automationIds.length
        ? admin.from("mailer_automations").select("id,subject,preview_text,html").in("id", automationIds)
        : Promise.resolve({ data: [] }),
    ]);
    const contactById = new Map((contacts ?? []).map((contact) => [contact.id, contact]));
    const content = new Map<string, Content>();
    for (const campaign of campaigns ?? [])
      content.set(campaign.id, {
        ...campaign,
        subject_b: (campaign.ab_test as { subject_b?: string } | null)?.subject_b ?? null,
      });
    for (const automation of automations ?? []) content.set(automation.id, automation);

    const ready: { message: ClaimedMessage; email: OutgoingEmail }[] = [];
    const broken: ClaimedMessage[] = [];
    for (const message of messages) {
      const contact = contactById.get(message.contact_id);
      const source = content.get((message.campaign_id ?? message.automation_id) as string);
      if (!contact || !source?.html) {
        broken.push(message);
        continue;
      }
      const subject = message.variant === "b" && source.subject_b ? source.subject_b : source.subject;
      const rendered = renderEmail({
        subject,
        html: source.html,
        previewText: source.preview_text,
        contact,
        mergeData: message.merge_data,
        siteUrl: base,
        mailingAddress: settings.mailing_address,
        organizationName: settings.from_name,
      });
      const links = mailerLinks(base, contact.token);
      ready.push({
        message,
        email: {
          from,
          to: [message.email],
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          reply_to: settings.reply_to ?? undefined,
          headers: {
            "List-Unsubscribe": `<${links.oneClickUnsubscribe}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
          tags: [
            { name: "mailer", value: message.campaign_id ? "campaign" : "automation" },
            { name: "message_id", value: message.id.replaceAll("-", "_") },
          ],
        },
      });
    }

    if (broken.length) {
      failed += broken.length;
      await admin
        .from("mailer_messages")
        .update({ status: "failed", error: "The email content or contact was missing." })
        .in("id", broken.map((message) => message.id));
    }
    if (!ready.length) continue;

    try {
      const ids = await sendResendBatch(
        ready.map((item) => item.email),
        `mailer-${createHash("sha256").update(ready.map((item) => item.message.id).sort().join(",")).digest("hex")}-${ready[0].message.attempts}`,
      );
      const now = new Date().toISOString();
      await Promise.all(
        ready.map((item, index) =>
          admin
            .from("mailer_messages")
            .update({ status: "sent", resend_id: ids[index] ?? null, sent_at: now, error: null })
            .eq("id", item.message.id),
        ),
      );
      sent += ready.length;
    } catch (sendError) {
      const reason = sendError instanceof Error ? sendError.message : "Resend could not send the batch.";
      failed += ready.length;
      await admin
        .from("mailer_messages")
        .update({ status: "queued", claimed_at: null, error: reason })
        .in("id", ready.filter((item) => item.message.attempts < 3).map((item) => item.message.id));
      await admin
        .from("mailer_messages")
        .update({ status: "failed", error: reason })
        .in("id", ready.filter((item) => item.message.attempts >= 3).map((item) => item.message.id));
      break;
    }
    if (batch < maxBatches - 1) await sleep(600);
  }
  return { sent, failed, reason: null };
}

/**
 * The scheduled job: keeps contacts in sync with accounts, starts scheduled
 * campaigns, picks A/B winners, queues automations, then sends.
 */
export async function runMailerJobs() {
  const admin = createAdminClient();
  const now = new Date();
  await admin.rpc("mailer_sync_account_contacts");

  const { data: due } = await admin
    .from("mailer_campaigns")
    .select("id")
    .eq("status", "scheduled")
    .lte("scheduled_at", now.toISOString());
  for (const campaign of due ?? []) {
    const { error } = await admin.rpc("mailer_queue_campaign", { p_campaign_id: campaign.id });
    if (error)
      await admin
        .from("mailer_campaigns")
        .update({ status: "draft", last_error: `Scheduled send did not start: ${error.message}`, updated_at: now.toISOString() })
        .eq("id", campaign.id)
        .eq("status", "scheduled");
  }

  const { data: abCampaigns } = await admin
    .from("mailer_campaigns")
    .select("id,queued_at,ab_test")
    .eq("status", "sending")
    .not("ab_test", "is", null)
    .is("ab_decided_at", null);
  for (const campaign of abCampaigns ?? []) {
    const waitHours = Number((campaign.ab_test as { wait_hours?: number } | null)?.wait_hours ?? 4);
    if (campaign.queued_at && now.getTime() - new Date(campaign.queued_at).getTime() >= waitHours * 3600000)
      await admin.rpc("mailer_decide_ab_test", { p_campaign_id: campaign.id });
  }

  const { data: automationCount } = await admin.rpc("mailer_run_automations");
  const result = await processMailerQueue();
  await admin.rpc("mailer_finish_campaigns");
  return { ...result, automationsQueued: automationCount ?? 0, campaignsStarted: due?.length ?? 0 };
}

/** Records an unsubscribe and credits it to the most recent email they got. */
export async function unsubscribeByToken(token: string, reason: string) {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const admin = createAdminClient();
  const { data: contact } = await admin
    .from("mailer_contacts")
    .select("id,status")
    .eq("token", token)
    .maybeSingle();
  if (!contact) return null;
  if (contact.status !== "unsubscribed") {
    const at = new Date().toISOString();
    await admin
      .from("mailer_contacts")
      .update({ status: contact.status === "cleaned" ? "cleaned" : "unsubscribed", status_reason: reason, unsubscribed_at: at, updated_at: at })
      .eq("id", contact.id);
    const { data: last } = await admin
      .from("mailer_messages")
      .select("id")
      .eq("contact_id", contact.id)
      .not("sent_at", "is", null)
      .gte("sent_at", new Date(Date.now() - 30 * 86400000).toISOString())
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (last) await admin.from("mailer_events").insert({ message_id: last.id, type: "unsubscribed" });
  }
  return contact.id as string;
}

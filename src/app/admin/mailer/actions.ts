"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { contactsFromCsv } from "@/lib/mailer/csv";
import { getMailerSettings, processMailerQueue, senderAddress, siteUrl } from "@/lib/mailer/engine";
import { renderEmail } from "@/lib/mailer/render";
import { sendResendEmail } from "@/lib/mailer/resend";
import { easternLocalToIso } from "@/lib/mailer/time";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const BASE = "/admin/mailer";

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function to(path: string, kind: "message" | "error", value: string): never {
  const separator = path.includes("?") ? "&" : "?";
  redirect(`${path}${separator}${kind}=${encodeURIComponent(value)}`);
}

async function requireStaff(next: string, adminOnly = false) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  const { data: role } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", user.sub)
    .maybeSingle();
  if (!role || (adminOnly && role.role !== "admin"))
    redirect("/admin?error=You+do+not+have+access+to+that+page.");
  return { supabase, userId: user.sub as string, email: (user.email as string | undefined) ?? null };
}

function cleanTags(value: string) {
  return [...new Set(value.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 30);
}

function isEmail(value: string) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) && value.length <= 320;
}

// ---------------------------------------------------------------- Contacts

export async function syncContacts() {
  const back = `${BASE}/contacts`;
  const { supabase } = await requireStaff(back);
  const { data, error } = await supabase.rpc("mailer_sync_account_contacts");
  if (error) to(back, "error", error.message);
  revalidatePath(back);
  to(back, "message", `${data ?? 0} new account${data === 1 ? "" : "s"} added to the list.`);
}

export async function addContact(formData: FormData) {
  const back = `${BASE}/contacts`;
  const { supabase } = await requireStaff(back);
  const email = text(formData, "email").toLowerCase();
  if (!isEmail(email)) to(back, "error", "Enter a valid email address.");
  if (formData.get("permission") !== "yes")
    to(back, "error", "Confirm this person asked to receive Allens Lane emails.");
  const { data, error } = await supabase
    .from("mailer_contacts")
    .insert({
      email,
      first_name: text(formData, "firstName").slice(0, 100) || null,
      last_name: text(formData, "lastName").slice(0, 100) || null,
      tags: cleanTags(text(formData, "tags")),
      status: "subscribed",
      source: "manual",
      subscribed_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) to(back, "error", error.code === "23505" ? "That email is already on the list." : error.message);
  revalidatePath(back);
  to(`${back}/${data.id}`, "message", "Contact added.");
}

export async function importContacts(formData: FormData) {
  const back = `${BASE}/contacts`;
  const { supabase } = await requireStaff(back);
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) to(back, "error", "Choose a CSV file to import.");
  if (file.size > 5 * 1024 * 1024) to(back, "error", "The file is larger than 5 MB.");
  if (formData.get("permission") !== "yes")
    to(back, "error", "Confirm everyone on the list agreed to receive Allens Lane emails.");
  const extraTags = cleanTags(text(formData, "tags"));
  const { contacts, skipped, error: parseError } = contactsFromCsv(await file.text());
  if (parseError) to(back, "error", parseError);
  if (!contacts.length) to(back, "error", "No valid email addresses were found.");

  // Never resubscribe anyone who unsubscribed or bounced.
  const emails = contacts.map((contact) => contact.email);
  const existing = new Map<string, { id: string; status: string; tags: string[] }>();
  for (let index = 0; index < emails.length; index += 500) {
    const { data } = await supabase
      .from("mailer_contacts")
      .select("id,email,status,tags")
      .in("email", emails.slice(index, index + 500));
    for (const row of data ?? []) existing.set(row.email, row);
  }
  const now = new Date().toISOString();
  const fresh = contacts
    .filter((contact) => !existing.has(contact.email))
    .map((contact) => ({
      email: contact.email,
      first_name: contact.first_name,
      last_name: contact.last_name,
      tags: [...new Set([...contact.tags.map((tag) => tag.toLowerCase()), ...extraTags])],
      status: "subscribed",
      source: "import",
      subscribed_at: now,
    }));
  for (let index = 0; index < fresh.length; index += 500) {
    const { error } = await supabase.from("mailer_contacts").insert(fresh.slice(index, index + 500));
    if (error) to(back, "error", error.message);
  }
  let tagged = 0;
  if (extraTags.length)
    for (const row of existing.values()) {
      const tags = [...new Set([...row.tags, ...extraTags])];
      if (tags.length === row.tags.length) continue;
      await supabase.from("mailer_contacts").update({ tags, updated_at: now }).eq("id", row.id);
      tagged += 1;
    }
  revalidatePath(back);
  to(
    back,
    "message",
    `Imported ${fresh.length} new contact${fresh.length === 1 ? "" : "s"}. ${existing.size} were already on the list${tagged ? ` (${tagged} tagged)` : ""}${skipped ? `, ${skipped} rows had no valid email` : ""}. Nobody who unsubscribed was added back.`,
  );
}

export async function updateContact(formData: FormData) {
  const id = text(formData, "contactId");
  const back = `${BASE}/contacts/${id}`;
  const { supabase } = await requireStaff(back);
  const customFields: Record<string, string> = {};
  for (const line of text(formData, "customFields").split("\n")) {
    const [key, ...rest] = line.split(":");
    if (key?.trim() && rest.join(":").trim())
      customFields[key.trim().slice(0, 60)] = rest.join(":").trim().slice(0, 500);
  }
  const { error } = await supabase
    .from("mailer_contacts")
    .update({
      first_name: text(formData, "firstName").slice(0, 100) || null,
      last_name: text(formData, "lastName").slice(0, 100) || null,
      tags: cleanTags(text(formData, "tags")),
      custom_fields: customFields,
      opted_out_topics: formData.getAll("optedOut").map(String),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) to(back, "error", error.message);
  revalidatePath(back);
  to(back, "message", "Contact saved.");
}

export async function setContactStatus(formData: FormData) {
  const id = text(formData, "contactId");
  const back = `${BASE}/contacts/${id}`;
  const { supabase } = await requireStaff(back);
  const status = text(formData, "status");
  const now = new Date().toISOString();
  if (status === "subscribed" && formData.get("asked") !== "yes")
    to(back, "error", "Only resubscribe someone who asked to be added back.");
  if (!["subscribed", "unsubscribed"].includes(status)) to(back, "error", "Choose a status.");
  const { error } = await supabase
    .from("mailer_contacts")
    .update(
      status === "subscribed"
        ? { status, subscribed_at: now, unsubscribed_at: null, status_reason: "Resubscribed by staff at their request", updated_at: now }
        : { status, unsubscribed_at: now, status_reason: "Unsubscribed by staff", updated_at: now },
    )
    .eq("id", id);
  if (error) to(back, "error", error.message);
  revalidatePath(back);
  to(back, "message", status === "subscribed" ? "Resubscribed." : "Unsubscribed.");
}

export async function deleteContact(formData: FormData) {
  const id = text(formData, "contactId");
  const { supabase } = await requireStaff(`${BASE}/contacts/${id}`, true);
  const { error } = await supabase.from("mailer_contacts").delete().eq("id", id).is("account_id", null);
  if (error) to(`${BASE}/contacts/${id}`, "error", error.message);
  revalidatePath(`${BASE}/contacts`);
  to(`${BASE}/contacts`, "message", "Contact and their email history deleted.");
}

// ---------------------------------------------------------------- Segments

export async function saveSegment(formData: FormData) {
  const id = text(formData, "segmentId");
  const back = id ? `${BASE}/segments/${id}` : `${BASE}/segments`;
  const { supabase, userId } = await requireStaff(back);
  const name = text(formData, "name").slice(0, 120);
  if (!name) to(back, "error", "Name the segment.");
  let rules: unknown;
  try {
    rules = JSON.parse(text(formData, "rules") || '{"match":"all","conditions":[]}');
  } catch {
    to(back, "error", "The segment rules could not be read.");
  }
  const { error: checkError } = await supabase.rpc(
    "mailer_segment_contact_ids",
    { p_rules: rules },
    { head: true, count: "exact" },
  );
  if (checkError) to(back, "error", checkError.message);
  const now = new Date().toISOString();
  const { data, error } = id
    ? await supabase.from("mailer_segments").update({ name, rules, updated_at: now }).eq("id", id).select("id").single()
    : await supabase.from("mailer_segments").insert({ name, rules, created_by: userId }).select("id").single();
  if (error) to(back, "error", error.message);
  revalidatePath(`${BASE}/segments`);
  to(`${BASE}/segments/${data.id}`, "message", "Segment saved.");
}

export async function deleteSegment(formData: FormData) {
  const id = text(formData, "segmentId");
  const { supabase } = await requireStaff(`${BASE}/segments/${id}`);
  const { count } = await supabase
    .from("mailer_campaigns")
    .select("id", { count: "exact", head: true })
    .in("status", ["draft", "scheduled"])
    .eq("audience->>segment_id", id);
  if (count) to(`${BASE}/segments/${id}`, "error", "A draft or scheduled campaign uses this segment.");
  await supabase.from("mailer_segments").delete().eq("id", id);
  revalidatePath(`${BASE}/segments`);
  to(`${BASE}/segments`, "message", "Segment deleted.");
}

// ---------------------------------------------------------------- Designs

type DesignKind = "campaign" | "automation" | "template";
const DESIGN_TABLE: Record<DesignKind, string> = {
  campaign: "mailer_campaigns",
  automation: "mailer_automations",
  template: "mailer_templates",
};
const DESIGN_BACK: Record<DesignKind, string> = {
  campaign: `${BASE}/campaigns`,
  automation: `${BASE}/automations`,
  template: `${BASE}/templates`,
};

export async function saveDesign(formData: FormData) {
  const kind = text(formData, "kind") as DesignKind;
  const id = text(formData, "id");
  if (!DESIGN_TABLE[kind]) redirect(BASE);
  const back = kind === "template" ? DESIGN_BACK.template : `${DESIGN_BACK[kind]}/${id}`;
  const { supabase } = await requireStaff(back);
  const editor = text(formData, "editor") === "html" ? "html" : "builder";
  const html = String(formData.get("html") ?? "");
  const mjml = String(formData.get("mjml") ?? "");
  if (html.length > 500_000) to(back, "error", "That email is too large. Keep it under 500 KB.");
  const values: Record<string, unknown> = { html: html || null, mjml: mjml || null, updated_at: new Date().toISOString() };
  if (kind !== "template") values.editor = editor;
  let query = supabase.from(DESIGN_TABLE[kind]).update(values).eq("id", id);
  if (kind === "campaign") query = query.in("status", ["draft", "scheduled"]);
  const { error } = await query;
  if (error) to(back, "error", error.message);
  revalidatePath(back);
  to(back, "message", "Design saved.");
}

export async function saveBlock(formData: FormData) {
  const { supabase, userId } = await requireStaff(BASE);
  const name = text(formData, "name").slice(0, 120);
  const mjml = String(formData.get("mjml") ?? "");
  if (!name || !mjml) return { ok: false, message: "Name the block and select a section." };
  const { error } = await supabase.from("mailer_templates").insert({ name, kind: "block", mjml, created_by: userId });
  return error ? { ok: false, message: error.message } : { ok: true, message: `Saved “${name}” to your blocks.` };
}

export async function saveAsTemplate(formData: FormData) {
  const kind = text(formData, "kind") as DesignKind;
  const id = text(formData, "id");
  const back = `${DESIGN_BACK[kind] ?? BASE}/${id}`;
  const { supabase, userId } = await requireStaff(back);
  const name = text(formData, "name").slice(0, 120);
  if (!name) to(back, "error", "Name the template.");
  const { data: source } = await supabase.from(DESIGN_TABLE[kind]).select("mjml,html").eq("id", id).maybeSingle();
  if (!source?.mjml && !source?.html) to(back, "error", "Design the email first.");
  const { error } = await supabase
    .from("mailer_templates")
    .insert({ name, kind: "template", mjml: source.mjml, html: source.html, created_by: userId });
  if (error) to(back, "error", error.message);
  revalidatePath(`${BASE}/templates`);
  to(back, "message", `Saved as template “${name}”.`);
}

export async function createTemplate(formData: FormData) {
  const back = `${BASE}/templates`;
  const { supabase, userId } = await requireStaff(back);
  const name = text(formData, "name").slice(0, 120) || "Untitled template";
  const { data, error } = await supabase
    .from("mailer_templates")
    .insert({ name, kind: "template", created_by: userId })
    .select("id")
    .single();
  if (error) to(back, "error", error.message);
  redirect(`${back}/${data.id}/design`);
}

export async function deleteTemplate(formData: FormData) {
  const back = `${BASE}/templates`;
  const { supabase } = await requireStaff(back);
  await supabase.from("mailer_templates").delete().eq("id", text(formData, "templateId"));
  revalidatePath(back);
  to(back, "message", "Deleted.");
}

export async function sendTest(formData: FormData) {
  const kind = text(formData, "kind") as "campaign" | "automation";
  const id = text(formData, "id");
  const back = `${DESIGN_BACK[kind]}/${id}`;
  const { supabase, userId, email } = await requireStaff(back);
  const recipient = (text(formData, "testEmail") || email || "").toLowerCase();
  if (!isEmail(recipient)) to(back, "error", "Enter an email address for the test.");
  const { data: item } = await supabase
    .from(DESIGN_TABLE[kind])
    .select("subject,preview_text,html")
    .eq("id", id)
    .maybeSingle();
  if (!item?.html || !item.subject) to(back, "error", "Add a subject and design before sending a test.");
  const settings = await getMailerSettings(supabase);
  const from = senderAddress(settings);
  if (!from) to(back, "error", "Set the sending address in Mailer settings first.");
  const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  const [first, ...rest] = (profile?.full_name ?? "").split(" ");
  const rendered = renderEmail({
    subject: `[Test] ${item.subject}`,
    html: item.html,
    previewText: item.preview_text,
    contact: { email: recipient, first_name: first || null, last_name: rest.join(" ") || null, token: "00000000-0000-0000-0000-000000000000" },
    mergeData: {
      class_name: "Pottery for Beginners",
      participant_name: "Sam",
      start_date: "January 10, 2027",
      location: "Allens Lane Art Center",
      membership_name: "Family Membership",
      expires_on: "January 31, 2027",
      donation_amount: "$50.00",
    },
    siteUrl: siteUrl(),
    mailingAddress: settings.mailing_address,
    organizationName: settings.from_name,
  });
  try {
    await sendResendEmail({ from, to: [recipient], subject: rendered.subject, html: rendered.html, text: rendered.text, reply_to: settings.reply_to ?? undefined });
  } catch (error) {
    to(back, "error", error instanceof Error ? error.message : "The test could not be sent.");
  }
  if (kind === "campaign")
    await supabase.from("mailer_campaigns").update({ last_test_sent_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(back);
  to(back, "message", `Test sent to ${recipient}.`);
}

// ---------------------------------------------------------------- Campaigns

export async function createCampaign(formData: FormData) {
  const back = `${BASE}/campaigns`;
  const { supabase, userId } = await requireStaff(back);
  const name = text(formData, "name").slice(0, 160) || "Untitled campaign";
  const { data, error } = await supabase
    .from("mailer_campaigns")
    .insert({ name, created_by: userId })
    .select("id")
    .single();
  if (error) to(back, "error", error.message);
  redirect(`${back}/${data.id}`);
}

function audienceFromForm(formData: FormData) {
  const choice = text(formData, "audience");
  if (choice.startsWith("segment:")) return { type: "segment", segment_id: choice.slice(8) };
  if (choice.startsWith("tag:")) return { type: "tag", tag: choice.slice(4) };
  if (choice.startsWith("non_openers:")) return { type: "non_openers", campaign_id: choice.slice(12) };
  return { type: "all" };
}

export async function updateCampaign(formData: FormData) {
  const id = text(formData, "campaignId");
  const back = `${BASE}/campaigns/${id}`;
  const { supabase } = await requireStaff(back);
  const subjectB = text(formData, "subjectB").slice(0, 200);
  const abTest = formData.get("abEnabled") === "yes" && subjectB
    ? {
        subject_b: subjectB,
        test_percent: Math.min(Math.max(Number(text(formData, "abPercent")) || 20, 10), 50),
        wait_hours: Math.min(Math.max(Number(text(formData, "abWait")) || 4, 1), 72),
        metric: text(formData, "abMetric") === "clicks" ? "clicks" : "opens",
      }
    : null;
  const { error } = await supabase
    .from("mailer_campaigns")
    .update({
      name: text(formData, "name").slice(0, 160) || "Untitled campaign",
      subject: text(formData, "subject").slice(0, 200),
      preview_text: text(formData, "previewText").slice(0, 200) || null,
      audience: audienceFromForm(formData),
      topic: text(formData, "topic") || null,
      ab_test: abTest,
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .in("status", ["draft", "scheduled"]);
  if (error) to(back, "error", error.message);
  revalidatePath(back);
  to(back, "message", "Campaign saved.");
}

async function readyToSend(supabase: Awaited<ReturnType<typeof createClient>>, id: string, back: string) {
  const { data: campaign } = await supabase
    .from("mailer_campaigns")
    .select("id,subject,html,audience,topic,status")
    .eq("id", id)
    .maybeSingle();
  if (!campaign || !["draft", "scheduled"].includes(campaign.status)) to(back, "error", "This campaign has already been sent.");
  const settings = await getMailerSettings(supabase);
  const { count } = await supabase.rpc(
    "mailer_audience_contact_ids",
    { p_audience: campaign.audience, p_topic: campaign.topic },
    { head: true, count: "exact" },
  );
  const { presendProblems } = await import("@/lib/mailer/render");
  const problems = presendProblems({
    subject: campaign.subject,
    html: campaign.html,
    fromEmail: settings.from_email ?? process.env.MAILER_FROM_EMAIL ?? null,
    recipients: count ?? 0,
  });
  if (problems.length) to(back, "error", problems.join(" "));
  return count ?? 0;
}

export async function scheduleCampaign(formData: FormData) {
  const id = text(formData, "campaignId");
  const back = `${BASE}/campaigns/${id}`;
  const { supabase } = await requireStaff(back);
  const when = easternLocalToIso(text(formData, "sendAt"));
  if (!when || new Date(when).getTime() < Date.now() + 5 * 60000)
    to(back, "error", "Choose a time at least 5 minutes from now.");
  await readyToSend(supabase, id, back);
  const { error } = await supabase
    .from("mailer_campaigns")
    .update({ status: "scheduled", scheduled_at: when, last_error: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["draft", "scheduled"]);
  if (error) to(back, "error", error.message);
  revalidatePath(back);
  to(back, "message", "Scheduled. It will go out within 5 minutes of the chosen time.");
}

export async function unscheduleCampaign(formData: FormData) {
  const id = text(formData, "campaignId");
  const back = `${BASE}/campaigns/${id}`;
  const { supabase } = await requireStaff(back);
  await supabase
    .from("mailer_campaigns")
    .update({ status: "draft", scheduled_at: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "scheduled");
  revalidatePath(back);
  to(back, "message", "Moved back to drafts.");
}

export async function sendCampaignNow(formData: FormData) {
  const id = text(formData, "campaignId");
  const back = `${BASE}/campaigns/${id}`;
  const { supabase } = await requireStaff(back);
  if (formData.get("confirm") !== "yes") to(back, "error", "Tick the box to confirm the send.");
  await readyToSend(supabase, id, back);
  const { data, error } = await supabase.rpc("mailer_queue_campaign", { p_campaign_id: id });
  if (error) to(back, "error", error.message);
  after(async () => {
    await processMailerQueue({ maxBatches: 40 });
    await createAdminClient().rpc("mailer_finish_campaigns");
  });
  revalidatePath(`${BASE}/campaigns`);
  to(back, "message", `Sending to ${data} people now.`);
}

export async function duplicateCampaign(formData: FormData) {
  const id = text(formData, "campaignId");
  const nonOpeners = text(formData, "nonOpeners") === "yes";
  const back = `${BASE}/campaigns/${id}`;
  const { supabase, userId } = await requireStaff(back);
  const { data: source } = await supabase
    .from("mailer_campaigns")
    .select("name,subject,preview_text,audience,topic,editor,mjml,html")
    .eq("id", id)
    .maybeSingle();
  if (!source) to(back, "error", "Campaign not found.");
  const { data, error } = await supabase
    .from("mailer_campaigns")
    .insert({
      ...source,
      name: `${source.name} (${nonOpeners ? "resend to non-openers" : "copy"})`.slice(0, 160),
      audience: nonOpeners ? { type: "non_openers", campaign_id: id } : source.audience,
      parent_campaign_id: nonOpeners ? id : null,
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) to(back, "error", error.message);
  to(`${BASE}/campaigns/${data.id}`, "message", nonOpeners ? "Change the subject line, then send it to people who did not open." : "Copy created.");
}

export async function deleteCampaign(formData: FormData) {
  const id = text(formData, "campaignId");
  const { supabase } = await requireStaff(`${BASE}/campaigns/${id}`);
  await supabase.from("mailer_campaigns").delete().eq("id", id).eq("status", "draft");
  revalidatePath(`${BASE}/campaigns`);
  to(`${BASE}/campaigns`, "message", "Draft deleted.");
}

// ---------------------------------------------------------------- Automations

export async function createAutomation(formData: FormData) {
  const back = `${BASE}/automations`;
  const { supabase, userId } = await requireStaff(back);
  const trigger = text(formData, "trigger");
  const { data, error } = await supabase
    .from("mailer_automations")
    .insert({ name: text(formData, "name").slice(0, 160) || "New automation", trigger, created_by: userId })
    .select("id")
    .single();
  if (error) to(back, "error", error.message);
  redirect(`${back}/${data.id}`);
}

export async function updateAutomation(formData: FormData) {
  const id = text(formData, "automationId");
  const back = `${BASE}/automations/${id}`;
  const { supabase } = await requireStaff(back);
  const delay = Number(text(formData, "delayDays"));
  const { error } = await supabase
    .from("mailer_automations")
    .update({
      name: text(formData, "name").slice(0, 160) || "Automation",
      delay_days: Number.isInteger(delay) && delay >= 0 && delay <= 365 ? delay : 0,
      subject: text(formData, "subject").slice(0, 200),
      preview_text: text(formData, "previewText").slice(0, 200) || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) to(back, "error", error.message);
  revalidatePath(back);
  to(back, "message", "Automation saved.");
}

export async function setAutomationActive(formData: FormData) {
  const id = text(formData, "automationId");
  const back = `${BASE}/automations/${id}`;
  const { supabase } = await requireStaff(back);
  const active = text(formData, "active") === "true";
  if (active) {
    const { data } = await supabase.from("mailer_automations").select("subject,html").eq("id", id).maybeSingle();
    if (!data?.subject || !data.html) to(back, "error", "Add a subject and design before turning it on.");
    const settings = await getMailerSettings(supabase);
    if (!settings.from_email && !process.env.MAILER_FROM_EMAIL) to(back, "error", "Set the sending address in Mailer settings first.");
  }
  // Turning an automation on only affects people from now on.
  const values: Record<string, unknown> = { is_active: active, updated_at: new Date().toISOString() };
  if (active) values.created_at = new Date().toISOString();
  const { error } = await supabase.from("mailer_automations").update(values).eq("id", id);
  if (error) to(back, "error", error.message);
  revalidatePath(back);
  to(back, "message", active ? "Automation is on." : "Automation is paused.");
}

export async function deleteAutomation(formData: FormData) {
  const id = text(formData, "automationId");
  const { supabase } = await requireStaff(`${BASE}/automations/${id}`);
  await supabase.from("mailer_automations").delete().eq("id", id).eq("is_active", false);
  revalidatePath(`${BASE}/automations`);
  to(`${BASE}/automations`, "message", "Automation deleted.");
}

// ---------------------------------------------------------------- Settings

export async function saveMailerSettings(formData: FormData) {
  const back = `${BASE}/settings`;
  const { supabase } = await requireStaff(back, true);
  const fromEmail = text(formData, "fromEmail").toLowerCase();
  const replyTo = text(formData, "replyTo").toLowerCase();
  if (fromEmail && !isEmail(fromEmail)) to(back, "error", "Enter a valid sending address.");
  if (replyTo && !isEmail(replyTo)) to(back, "error", "Enter a valid reply-to address.");
  const address = text(formData, "mailingAddress");
  if (address.length < 5) to(back, "error", "A mailing address is required by law in every marketing email.");
  const topics = [...new Set(text(formData, "topics").split("\n").map((topic) => topic.trim()).filter(Boolean))].slice(0, 12);
  const { error } = await supabase
    .from("mailer_settings")
    .update({
      from_name: text(formData, "fromName").slice(0, 100) || "Allens Lane Art Center",
      from_email: fromEmail || null,
      reply_to: replyTo || null,
      mailing_address: address.slice(0, 300),
      topics,
      double_opt_in: formData.get("doubleOptIn") === "yes",
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
  if (error) to(back, "error", error.message);
  revalidatePath(back);
  to(back, "message", "Settings saved.");
}

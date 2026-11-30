"use server";

import { redirect } from "next/navigation";
import { getMailerSettings, senderAddress, siteUrl, unsubscribeByToken } from "@/lib/mailer/engine";
import { escapeHtml } from "@/lib/mailer/render";
import { sendResendEmail } from "@/lib/mailer/resend";
import { createAdminClient } from "@/lib/supabase/admin";

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function back(formData: FormData) {
  return text(formData, "embed") === "1" ? "/newsletter/embed" : "/newsletter";
}

function go(path: string, key: "message" | "error" | "done", value: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`);
}

async function sendConfirmation(email: string, token: string, firstName: string | null) {
  const admin = createAdminClient();
  const settings = await getMailerSettings(admin);
  const from = senderAddress(settings);
  if (!from) throw new Error("not configured");
  const link = `${siteUrl()}/newsletter/confirm?t=${token}`;
  const hello = firstName ? `Hi ${escapeHtml(firstName)},` : "Hello,";
  await sendResendEmail({
    from,
    to: [email],
    subject: `Please confirm your subscription to ${settings.from_name}`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#1d1a1d;max-width:520px">
<p>${hello}</p>
<p>Thanks for joining the ${escapeHtml(settings.from_name)} mailing list. Please confirm that you want to receive our emails.</p>
<p><a href="${link}" style="display:inline-block;background:#e1252d;color:#fff;padding:12px 24px;border-radius:999px;font-weight:bold;text-decoration:none">Yes, subscribe me</a></p>
<p style="font-size:13px;color:#666">If you did not ask to join, ignore this email and you will not hear from us.<br>${escapeHtml(settings.mailing_address)}</p>
</div>`,
    text: `${hello.replace(/&#39;/g, "'")}\n\nPlease confirm your subscription to ${settings.from_name}:\n${link}\n\nIf you did not ask to join, ignore this email.\n${settings.mailing_address}`,
    reply_to: settings.reply_to ?? undefined,
  });
}

export async function subscribeToNewsletter(formData: FormData) {
  const path = back(formData);
  // Bots fill in every field, including this hidden one.
  if (text(formData, "website")) go(path, "done", "check");
  const email = text(formData, "email").toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 320) go(path, "error", "Enter a valid email address.");
  if (formData.get("consent") !== "yes") go(path, "error", "Tick the box to say you would like our emails.");
  const firstName = text(formData, "firstName").slice(0, 100) || null;
  const lastName = text(formData, "lastName").slice(0, 100) || null;

  const admin = createAdminClient();
  const settings = await getMailerSettings(admin);
  const now = new Date().toISOString();
  const { data: existing } = await admin
    .from("mailer_contacts")
    .select("id,status,token,updated_at,first_name,last_name")
    .eq("email", email)
    .maybeSingle();

  // Never reveal whether an address is already on the list: everyone sees
  // the same result page.
  if (existing?.status === "subscribed") go(path, "done", settings.double_opt_in ? "check" : "joined");

  if (!settings.double_opt_in) {
    if (existing) {
      if (existing.status === "cleaned") go(path, "done", "joined");
      await admin
        .from("mailer_contacts")
        .update({
          status: "subscribed",
          status_reason: "Signed up again on the website",
          subscribed_at: now,
          unsubscribed_at: null,
          first_name: existing.first_name ?? firstName,
          last_name: existing.last_name ?? lastName,
          updated_at: now,
        })
        .eq("id", existing.id);
    } else {
      await admin.from("mailer_contacts").insert({
        email,
        first_name: firstName,
        last_name: lastName,
        source: "signup_form",
        status: "subscribed",
        status_reason: "Signed up on the website",
        subscribed_at: now,
      });
    }
    go(path, "done", "joined");
  }

  let token: string;
  if (existing) {
    // Limit repeated confirmation emails to one every 10 minutes.
    if (existing.status === "pending" && Date.now() - new Date(existing.updated_at).getTime() < 10 * 60000)
      go(path, "done", "check");
    // An unsubscribed person stays unsubscribed until they confirm.
    if (existing.status === "pending")
      await admin.from("mailer_contacts").update({ updated_at: now }).eq("id", existing.id);
    token = existing.token;
  } else {
    const { data: created, error } = await admin
      .from("mailer_contacts")
      .insert({
        email,
        first_name: firstName,
        last_name: lastName,
        source: "signup_form",
        status: "pending",
        status_reason: "Waiting for email confirmation",
      })
      .select("token")
      .single();
    if (error || !created) go(path, "error", "Something went wrong. Please try again.");
    token = created.token;
  }
  try {
    await sendConfirmation(email, token, existing?.first_name ?? firstName);
  } catch {
    go(path, "error", "We could not send the confirmation email right now. Please try again later.");
  }
  go(path, "done", "check");
}

export async function confirmSubscription(formData: FormData) {
  const token = text(formData, "token");
  const path = `/newsletter/confirm?t=${encodeURIComponent(token)}`;
  if (!TOKEN.test(token)) go(path, "error", "This confirmation link is not valid.");
  const admin = createAdminClient();
  const { data: contact } = await admin.from("mailer_contacts").select("id,status").eq("token", token).maybeSingle();
  if (!contact) go(path, "error", "This confirmation link is not valid.");
  if (contact.status !== "subscribed") {
    const now = new Date().toISOString();
    await admin
      .from("mailer_contacts")
      .update({ status: "subscribed", status_reason: "Confirmed by email", subscribed_at: now, unsubscribed_at: null, updated_at: now })
      .eq("id", contact.id);
  }
  go(path, "done", "confirmed");
}

export async function unsubscribeFromPage(formData: FormData) {
  const token = text(formData, "token");
  const path = `/mailer/unsubscribe?t=${encodeURIComponent(token)}`;
  const id = await unsubscribeByToken(token, "Unsubscribed from the email link");
  if (!id) go(path, "error", "This link is not valid. It may have been copied incompletely.");
  go(path, "done", "unsubscribed");
}

export async function savePreferences(formData: FormData) {
  const token = text(formData, "token");
  const path = `/mailer/preferences?t=${encodeURIComponent(token)}`;
  if (!TOKEN.test(token)) go(path, "error", "This link is not valid.");
  const admin = createAdminClient();
  const [{ data: contact }, settings] = await Promise.all([
    admin.from("mailer_contacts").select("id,status").eq("token", token).maybeSingle(),
    getMailerSettings(admin),
  ]);
  if (!contact) go(path, "error", "This link is not valid.");
  const wanted = new Set(formData.getAll("topic").map(String));
  const optedOut = settings.topics.filter((topic) => !wanted.has(topic));
  const now = new Date().toISOString();
  const values: Record<string, unknown> = {
    opted_out_topics: optedOut,
    first_name: text(formData, "firstName").slice(0, 100) || null,
    last_name: text(formData, "lastName").slice(0, 100) || null,
    updated_at: now,
  };
  if (formData.get("resubscribe") === "yes" && contact.status !== "subscribed") {
    Object.assign(values, { status: "subscribed", status_reason: "Resubscribed from preferences", subscribed_at: now, unsubscribed_at: null });
  }
  await admin.from("mailer_contacts").update(values).eq("id", contact.id);
  go(path, "message", "Your preferences are saved.");
}

export async function unsubscribeAllFromPreferences(formData: FormData) {
  const token = text(formData, "token");
  const path = `/mailer/preferences?t=${encodeURIComponent(token)}`;
  const id = await unsubscribeByToken(token, "Unsubscribed from preferences");
  if (!id) go(path, "error", "This link is not valid.");
  go(path, "message", "You are unsubscribed from all marketing emails. Receipts and account emails still arrive.");
}

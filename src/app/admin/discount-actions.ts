"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { escapeEmailHtml, sendTransactionalEmail } from "@/lib/email";
import { getStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Permission } from "@/lib/permissions";
import { requireStaffPermission } from "@/lib/staff-access";

const PROMO_ITEM_TYPES = ["class", "camp", "product", "membership"] as const;

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function optionalInteger(value: string) {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function dollarsToCents(value: string) {
  const cents = Math.round(Number(value) * 100);
  return Number.isFinite(cents) && cents > 0 ? cents : null;
}

function easternDateTime(value: string) {
  if (!value) return null;
  // Date inputs are interpreted as the start of that day in Philadelphia.
  const date = new Date(`${value}T00:00:00-05:00`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

async function requireRole(next: string, permission: Permission) {
  const { supabase, userId } = await requireStaffPermission(permission, next);
  return { supabase, userId };
}

export async function createPromoCode(formData: FormData) {
  const back = "/admin/promo-codes";
  const { supabase, userId } = await requireRole(back, "discounts");
  const code = text(formData, "code").toUpperCase();
  const discountType = text(formData, "discountType");
  const appliesTo = formData
    .getAll("appliesTo")
    .map(String)
    .filter((type) => (PROMO_ITEM_TYPES as readonly string[]).includes(type));
  const percentOff = Number(text(formData, "percentOff"));
  const amountOffCents = dollarsToCents(text(formData, "amountOff"));
  const minSubtotal = text(formData, "minSubtotal");
  const minSubtotalCents = minSubtotal ? dollarsToCents(minSubtotal) : 0;
  const maxRedemptions = optionalInteger(text(formData, "maxRedemptions"));
  const maxPerAccount = optionalInteger(text(formData, "maxPerAccount"));
  const startsAt = easternDateTime(text(formData, "startsOn"));
  const endsOn = text(formData, "endsOn");
  // An end date includes that whole day.
  const endsAt = endsOn
    ? easternDateTime(
        new Date(new Date(`${endsOn}T12:00:00Z`).getTime() + 86400000)
          .toISOString()
          .slice(0, 10),
      )
    : null;

  if (!/^[A-Z0-9-]{3,30}$/.test(code))
    redirect(
      `${back}?error=Codes+must+be+3+to+30+letters,+numbers+or+dashes.`,
    );
  if (!appliesTo.length)
    redirect(`${back}?error=Choose+at+least+one+item+type.`);
  if (
    (discountType === "percent" &&
      !(Number.isInteger(percentOff) && percentOff >= 1 && percentOff <= 100)) ||
    (discountType === "fixed" && !amountOffCents) ||
    !["percent", "fixed"].includes(discountType)
  )
    redirect(`${back}?error=Enter+a+valid+discount+amount.`);
  if (
    minSubtotalCents === null ||
    maxRedemptions === undefined ||
    maxPerAccount === undefined ||
    startsAt === undefined ||
    endsAt === undefined
  )
    redirect(`${back}?error=Please+check+the+limits+and+dates.`);
  if (startsAt && endsAt && endsAt <= startsAt)
    redirect(`${back}?error=The+end+date+must+be+after+the+start+date.`);

  const { error } = await supabase.from("promo_codes").insert({
    code,
    description: text(formData, "description") || null,
    discount_type: discountType,
    percent_off: discountType === "percent" ? percentOff : null,
    amount_off_cents: discountType === "fixed" ? amountOffCents : null,
    applies_to: appliesTo,
    min_subtotal_cents: minSubtotalCents,
    starts_at: startsAt,
    ends_at: endsAt,
    max_redemptions: maxRedemptions,
    max_per_account: maxPerAccount,
    created_by: userId,
  });
  if (error)
    redirect(
      `${back}?error=${encodeURIComponent(error.code === "23505" ? "That code already exists." : error.message)}`,
    );
  revalidatePath(back);
  redirect(`${back}?message=${encodeURIComponent(`${code} is ready to use.`)}`);
}

export async function setPromoCodeActive(formData: FormData) {
  const back = "/admin/promo-codes";
  const { supabase } = await requireRole(back, "discounts");
  const id = text(formData, "promoCodeId");
  const active = text(formData, "active") === "true";
  const { error } = await supabase
    .from("promo_codes")
    .update({ is_active: active, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) redirect(`${back}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(back);
  redirect(`${back}?message=${active ? "Promo+code+turned+on." : "Promo+code+turned+off."}`);
}

async function applicantEmail(accountId: string) {
  const { data } = await createAdminClient().auth.admin.getUserById(accountId);
  return data.user?.email ?? null;
}

export async function reviewScholarship(formData: FormData) {
  const back = "/admin/scholarships";
  const { supabase, userId } = await requireRole(back, "scholarships");
  const id = text(formData, "scholarshipId");
  const decision = text(formData, "decision");
  const staffNote = text(formData, "staffNote").slice(0, 1000) || null;
  const now = new Date().toISOString();

  if (decision === "approve") {
    // Approved scholarships are paid as household account credit.
    const amountCents = dollarsToCents(text(formData, "awardAmount"));
    const periodStart = text(formData, "periodStart") || null;
    const periodEnd = text(formData, "periodEnd") || null;
    const isDate = (value: string | null) =>
      value === null || /^\d{4}-\d{2}-\d{2}$/.test(value);
    if (!amountCents || !isDate(periodStart) || !isDate(periodEnd))
      redirect(`${back}?error=Enter+the+award+amount+in+dollars+and+valid+dates.`);
    if (periodStart && periodEnd && periodEnd < periodStart)
      redirect(`${back}?error=The+award+period+must+end+after+it+starts.`);
    const { error } = await supabase.rpc("approve_scholarship_credit", {
      p_scholarship_id: id,
      p_amount_cents: amountCents,
      p_period_start: periodStart,
      p_period_end: periodEnd,
      p_staff_note: staffNote,
    });
    if (error) redirect(`${back}?error=${encodeURIComponent(error.message)}`);
    const { data } = await supabase
      .from("scholarships")
      .select("account_id,contact_email,program_interest")
      .eq("id", id)
      .maybeSingle();
    if (data) {
      const amount = `$${(amountCents / 100).toFixed(2)}`;
      const program = data.program_interest ? ` for ${data.program_interest}` : "";
      const message = `Good news! Allens Lane Art Center approved a ${amount} scholarship${program} for your household. The ${amount} has been added to your account as credit. When you register and check out, tick "Use my account credit" and it will be taken off what you pay.`;
      await sendTransactionalEmail({
        to: data.contact_email || (await applicantEmail(data.account_id)),
        subject: "Your Allens Lane scholarship was approved",
        html: `<p>${escapeEmailHtml(message)}</p>${staffNote ? `<p>${escapeEmailHtml(staffNote)}</p>` : ""}`,
        text: `${message}${staffNote ? `\n\n${staffNote}` : ""}`,
      });
    }
    revalidatePath(back);
    revalidatePath("/admin/reports/scholarships");
    redirect(
      `${back}?message=Scholarship+approved.+The+credit+was+added+to+the+family%27s+account+and+they+were+emailed.`,
    );
  }

  if (decision === "decline") {
    const { data, error } = await supabase
      .from("scholarships")
      .update({
        status: "declined",
        staff_note: staffNote,
        reviewed_by: userId,
        reviewed_at: now,
        updated_at: now,
      })
      .eq("id", id)
      .eq("status", "submitted")
      .select("account_id,contact_email")
      .maybeSingle();
    if (error || !data)
      redirect(
        `${back}?error=${encodeURIComponent(error?.message ?? "That application was already reviewed.")}`,
      );
    const message =
      "Thank you for applying for an Allens Lane scholarship. We are not able to offer an award at this time.";
    await sendTransactionalEmail({
      to: data.contact_email || (await applicantEmail(data.account_id)),
      subject: "An update on your Allens Lane scholarship application",
      html: `<p>${escapeEmailHtml(message)}</p>${staffNote ? `<p>${escapeEmailHtml(staffNote)}</p>` : ""}`,
      text: `${message}${staffNote ? `\n\n${staffNote}` : ""}`,
    });
    revalidatePath(back);
    redirect(`${back}?message=Application+declined+and+the+family+was+emailed.`);
  }

  if (decision === "end") {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const { error } = await supabase
      .from("scholarships")
      .update({ valid_until: yesterday, updated_at: now })
      .eq("id", id)
      .eq("status", "approved")
      .eq("award_type", "percent");
    if (error) redirect(`${back}?error=${encodeURIComponent(error.message)}`);
    revalidatePath(back);
    redirect(`${back}?message=Scholarship+ended.`);
  }

  redirect(`${back}?error=Choose+an+action.`);
}

export async function cancelPaymentPlan(formData: FormData) {
  const back = "/admin/payment-plans";
  const { userId } = await requireRole(back, "payment_plans");
  const id = text(formData, "paymentPlanId");
  const admin = createAdminClient(userId);
  const { data: plan } = await admin
    .from("payment_plans")
    .select("id,status,stripe_subscription_id")
    .eq("id", id)
    .in("status", ["active", "past_due"])
    .maybeSingle();
  if (!plan) redirect(`${back}?error=That+plan+is+not+active.`);
  if (plan.stripe_subscription_id) {
    let cancelError: string | null = null;
    try {
      const subscription = await getStripe().subscriptions.retrieve(
        plan.stripe_subscription_id,
      );
      if (subscription.status !== "canceled")
        await getStripe().subscriptions.cancel(plan.stripe_subscription_id);
    } catch (error) {
      cancelError =
        error instanceof Error ? error.message : "Stripe could not cancel the plan.";
    }
    if (cancelError) redirect(`${back}?error=${encodeURIComponent(cancelError)}`);
  }
  const { error } = await admin
    .from("payment_plans")
    .update({
      status: "cancelled",
      next_payment_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", plan.id);
  if (error) redirect(`${back}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(back);
  redirect(
    `${back}?message=Future+payments+were+stopped.+The+registration+was+not+changed.`,
  );
}

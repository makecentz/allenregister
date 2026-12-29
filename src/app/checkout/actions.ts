"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";
import { joinWaitlistIfFull, waitlistMessage } from "@/lib/waitlist";
import {
  isPaymentPlanOption,
  paymentPlanAvailable,
  splitInstallments,
} from "@/lib/payment-plans";

function value(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

async function reserveGiftCertificate(
  code: string,
  target: { orderId?: string; registrationId?: string },
) {
  if (!code) return null;
  const { data, error } = await createAdminClient().rpc(
    "reserve_gift_certificate_redemption",
    {
      p_code: code,
      p_order_id: target.orderId ?? null,
      p_registration_id: target.registrationId ?? null,
    },
  );
  const reservation = Array.isArray(data) ? data[0] : null;
  if (error || !reservation?.amount_cents)
    throw new Error(
      error?.message ?? "That gift certificate is not available.",
    );
  return { amountCents: Number(reservation.amount_cents) };
}

type CheckoutTarget = { orderId?: string; registrationId?: string };

// Holds the household's account credit against what is left to pay.
async function reserveAccountCredit(
  useCredit: boolean,
  accountId: string,
  target: CheckoutTarget,
) {
  if (!useCredit) return 0;
  const { data, error } = await createAdminClient().rpc("reserve_account_credit", {
    p_account_id: accountId,
    p_order_id: target.orderId ?? null,
    p_registration_id: target.registrationId ?? null,
  });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

type ReservedDiscounts = {
  promoCents: number;
  scholarshipCents: number;
  promoLabel: string | null;
};

async function reserveDiscounts(
  accountId: string,
  target: CheckoutTarget,
  promoCode: string,
): Promise<ReservedDiscounts> {
  const { data, error } = await createAdminClient().rpc(
    "reserve_checkout_discounts",
    {
      p_account_id: accountId,
      p_order_id: target.orderId ?? null,
      p_registration_id: target.registrationId ?? null,
      p_promo_code: promoCode || null,
    },
  );
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : null;
  return {
    promoCents: Number(row?.promo_cents ?? 0),
    scholarshipCents: Number(row?.scholarship_cents ?? 0),
    promoLabel: row?.promo_label ?? null,
  };
}

async function releaseCheckoutHolds(target: CheckoutTarget) {
  const admin = createAdminClient();
  const args = {
    p_order_id: target.orderId ?? null,
    p_registration_id: target.registrationId ?? null,
  };
  await admin.rpc("release_checkout_discounts", args);
  await admin.rpc("release_gift_certificate_redemption", args);
  await admin.rpc("release_account_credit", args);
}

// Stripe Checkout accepts one discount per session, so promo codes,
// scholarships, gift certificates and account credit are combined into a
// single coupon.
async function createCheckoutDiscount(
  discounts: ReservedDiscounts,
  giftCents: number,
  creditCents = 0,
) {
  const amountOff =
    discounts.promoCents + discounts.scholarshipCents + giftCents + creditCents;
  if (amountOff <= 0) return undefined;
  const parts = [
    discounts.promoCents ? "Promo" : null,
    discounts.scholarshipCents ? "scholarship" : null,
    giftCents ? "gift certificate" : null,
    creditCents ? "account credit" : null,
  ].filter(Boolean);
  const name = parts.join(", ").replace(/^./, (c) => c.toUpperCase());
  const coupon = await getStripe().coupons.create({
    amount_off: amountOff,
    currency: "usd",
    duration: "once",
    name: name.slice(0, 40),
  });
  return [{ coupon: coupon.id }];
}

function paymentOption(formData: FormData) {
  const option = value(formData, "paymentOption");
  if (!option || option === "full") return null;
  const count = Number(option);
  return isPaymentPlanOption(count) ? count : undefined;
}

export async function beginRegistrationCheckout(formData: FormData) {
  const registrationId = value(formData, "registrationId");
  const giftCertificateCode = value(formData, "giftCertificateCode");
  const promoCode = value(formData, "promoCode");
  const useCredit = value(formData, "useCredit") === "yes";
  let installments = paymentOption(formData);
  const returnTo = value(formData, "returnTo");
  const returnPath =
    returnTo === "checkout" ? "/checkout" : returnTo === "camp" ? "/camp/checkout" : "/account";
  if (installments === undefined)
    redirect(`${returnPath}?error=Please+choose+a+valid+payment+option.`);
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/account");

  const { data: heldRows, error: holdError } = await supabase.rpc(
    "reserve_registration_for_payment",
    { p_registration_id: registrationId },
  );
  const held = Array.isArray(heldRows) ? heldRows[0] : null;
  // The last space went to someone else since this was saved: add the family
  // to the waitlist instead.
  if (holdError && /reached capacity|waitlist only/i.test(holdError.message)) {
    const { data: draft } = await supabase
      .from("registrations")
      .select("catalog_item_id,participant_id,aftercare,catalog_items(title)")
      .eq("id", registrationId)
      .eq("account_id", user.sub)
      .maybeSingle();
    if (draft) {
      const title = (draft.catalog_items as { title?: string } | null)?.title ?? "This offering";
      const space = await joinWaitlistIfFull(supabase, {
        itemId: draft.catalog_item_id,
        title,
        participantId: draft.participant_id,
        accountEmail: user.email,
        aftercare: draft.aftercare,
      });
      if (space.result === "waitlisted" || space.result === "already_waiting") {
        const message = encodeURIComponent(waitlistMessage([title], space.result === "already_waiting"));
        redirect(
          returnTo === "camp" ? `/camp/checkout?message=${message}` : `/account?message=${message}#waitlists`,
        );
      }
    }
  }
  if (holdError || !held)
    redirect(
      `${returnPath}?error=${encodeURIComponent(holdError?.message ?? "This registration is not available for checkout.")}`,
    );

  if (held.checkout_session_id) {
    let existingUrl: string | null = null;
    try {
      const existingSession = await getStripe().checkout.sessions.retrieve(
        held.checkout_session_id,
      );
      if (existingSession.status === "open") existingUrl = existingSession.url;
    } catch {
      // A stale checkout session is safely replaced below.
    }
    if (existingUrl) redirect(existingUrl);
  }

  const origin = (await headers()).get("origin");
  if (!origin) redirect(`${returnPath}?error=Unable+to+start+checkout.`);

  const admin = createAdminClient();
  // Summer camp doesn't take promo codes, scholarships or payment plans for
  // now: camp weeks are paid in full (gift certificates and credit still work).
  const { data: registrationItem } = await admin
    .from("registrations")
    .select("catalog_items(item_type)")
    .eq("id", registrationId)
    .maybeSingle();
  const isCamp =
    (registrationItem?.catalog_items as { item_type?: string } | null)?.item_type === "camp";
  if (isCamp) installments = null;
  let checkoutUrl: string | null = null;
  try {
    const discounts: ReservedDiscounts = isCamp
      ? { promoCents: 0, scholarshipCents: 0, promoLabel: null }
      : await reserveDiscounts(user.sub, { registrationId }, promoCode);
    const gift = await reserveGiftCertificate(giftCertificateCode, {
      registrationId,
    });
    const giftCents = gift?.amountCents ?? 0;
    const creditCents = await reserveAccountCredit(useCredit, user.sub, {
      registrationId,
    });
    const netCents = Math.max(
      0,
      held.price_cents -
        discounts.promoCents -
        discounts.scholarshipCents -
        giftCents -
        creditCents,
    );
    const title = held.title || "Allens Lane registration";
    let session;
    if (installments) {
      if (!paymentPlanAvailable(netCents))
        throw new Error(
          "Payment plans are available for balances of $100 or more. Please choose to pay in full.",
        );
      const split = splitInstallments(netCents, installments);
      await admin
        .from("payment_plans")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("registration_id", registrationId)
        .eq("status", "pending");
      const { data: plan, error: planError } = await admin
        .from("payment_plans")
        .insert({
          account_id: user.sub,
          registration_id: registrationId,
          total_cents: netCents,
          installment_count: installments,
          installment_cents: split.installmentCents,
          first_payment_cents: split.firstPaymentCents,
        })
        .select("id")
        .single();
      if (planError || !plan)
        throw new Error(planError?.message ?? "Unable to start the payment plan.");
      const lineItems = [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: `${title} (${installments} monthly payments)`,
            },
            unit_amount: split.installmentCents,
            recurring: { interval: "month" as const },
          },
          quantity: 1,
        },
      ];
      if (split.remainderCents > 0)
        lineItems.push({
          price_data: {
            currency: "usd",
            product_data: { name: "Payment plan rounding adjustment" },
            unit_amount: split.remainderCents,
          },
          quantity: 1,
        } as (typeof lineItems)[number]);
      session = await getStripe().checkout.sessions.create({
        mode: "subscription",
        customer_email: user.email,
        client_reference_id: registrationId,
        metadata: {
          registration_id: registrationId,
          account_id: user.sub,
          payment_plan_id: plan.id,
        },
        subscription_data: {
          description: `${title}: ${installments} monthly payments`,
          metadata: {
            payment_plan_id: plan.id,
            registration_id: registrationId,
          },
        },
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
        line_items: lineItems,
        success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}${returnPath}?message=Checkout+was+cancelled.+Your+registration+draft+is+saved.`,
      });
      await admin
        .from("payment_plans")
        .update({ stripe_checkout_session_id: session.id })
        .eq("id", plan.id);
    } else {
      session = await getStripe().checkout.sessions.create({
        mode: "payment",
        customer_email: user.email,
        client_reference_id: registrationId,
        metadata: { registration_id: registrationId, account_id: user.sub },
        discounts: await createCheckoutDiscount(discounts, giftCents, creditCents),
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: { name: title },
              unit_amount: held.price_cents,
            },
            quantity: 1,
          },
        ],
        success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}${returnPath}?message=Checkout+was+cancelled.+Your+registration+draft+is+saved.`,
      });
    }
    if (!session.url) throw new Error("Stripe did not return a checkout URL.");
    await admin
      .from("registrations")
      .update({ stripe_checkout_session_id: session.id })
      .eq("id", registrationId)
      .eq("account_id", user.sub)
      .eq("status", "pending_payment");
    checkoutUrl = session.url;
  } catch (error) {
    await releaseCheckoutHolds({ registrationId });
    await admin
      .from("payment_plans")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("registration_id", registrationId)
      .eq("status", "pending");
    await admin
      .from("registrations")
      .update({ status: "draft", checkout_expires_at: null })
      .eq("id", registrationId)
      .eq("account_id", user.sub)
      .eq("status", "pending_payment");
    redirect(
      `${returnPath}?error=${encodeURIComponent(error instanceof Error ? error.message : "Unable to start Stripe Checkout. Please try again.")}`,
    );
  }
  if (!checkoutUrl) redirect(`${returnPath}?error=Unable+to+start+checkout.`);
  redirect(checkoutUrl);
}

type CartPurchasable = {
  id: string;
  itemType: "product" | "membership";
  quantity: number;
};

function cartPurchasable(value: string): CartPurchasable[] | null {
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.length > 20) return null;
    const items = parsed
      .filter(
        (item): item is { id: unknown; itemType: unknown; quantity: unknown } =>
          Boolean(item) && typeof item === "object",
      )
      .filter(
        (item) => item.itemType === "product" || item.itemType === "membership",
      )
      .map((item) => ({
        id: typeof item.id === "string" ? item.id : "",
        itemType: item.itemType as "product" | "membership",
        quantity: Number(item.quantity),
      }));
    if (
      !items.length ||
      items.some(
        (item) =>
          !item.id ||
          !Number.isInteger(item.quantity) ||
          item.quantity < 1 ||
          item.quantity > 99 ||
          (item.itemType === "membership" && item.quantity !== 1),
      )
    )
      return null;
    return items;
  } catch {
    return null;
  }
}

export async function beginProductCheckout(formData: FormData) {
  const requestedItems = cartPurchasable(String(formData.get("cart") ?? ""));
  const giftCertificateCode = value(formData, "giftCertificateCode");
  const promoCode = value(formData, "promoCode");
  const useCredit = value(formData, "useCredit") === "yes";
  if (!requestedItems)
    redirect("/cart?error=Your+cart+could+not+be+validated.+Please+try+again.");

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/checkout");

  const ids = [...new Set(requestedItems.map((item) => item.id))];
  if (ids.length !== requestedItems.length)
    redirect("/cart?error=Please+remove+duplicate+items+and+try+again.");
  const { data: catalogItems } = await supabase
    .from("catalog_items")
    .select(
      "id,item_type,title,short_description,price_cents,inventory_quantity",
    )
    .in("id", ids)
    .in("item_type", ["product", "membership"])
    .eq("status", "published");
  if (!catalogItems || catalogItems.length !== ids.length)
    redirect("/cart?error=One+or+more+items+are+no+longer+available.");

  const lines = requestedItems.map((requested) => {
    const catalogItem = catalogItems.find((item) => item.id === requested.id);
    if (
      !catalogItem ||
      catalogItem.item_type !== requested.itemType ||
      (catalogItem.item_type === "product" &&
        catalogItem.inventory_quantity !== null &&
        catalogItem.inventory_quantity < requested.quantity)
    )
      return null;
    return { ...catalogItem, quantity: requested.quantity };
  });
  if (lines.some((line) => !line))
    redirect("/cart?error=One+or+more+items+do+not+have+enough+inventory.");
  const orderLines = lines.filter(
    (line): line is NonNullable<typeof line> => line !== null,
  );
  const subtotalCents = orderLines.reduce(
    (total, item) => total + item.price_cents * item.quantity,
    0,
  );

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({ account_id: user.sub, subtotal_cents: subtotalCents })
    .select("id")
    .single();
  if (orderError || !order)
    redirect(
      `/cart?error=${encodeURIComponent(orderError?.message ?? "Unable to save your order.")}`,
    );
  const { error: linesError } = await supabase.from("order_items").insert(
    orderLines.map((item) => ({
      order_id: order.id,
      catalog_item_id: item.id,
      title: item.title,
      item_type: item.item_type,
      unit_amount_cents: item.price_cents,
      quantity: item.quantity,
    })),
  );
  if (linesError)
    redirect(`/cart?error=${encodeURIComponent(linesError.message)}`);

  const origin = (await headers()).get("origin");
  if (!origin) redirect("/cart?error=Unable+to+start+checkout.");
  let checkoutUrl: string | null = null;
  try {
    const discounts = await reserveDiscounts(
      user.sub,
      { orderId: order.id },
      promoCode,
    );
    const gift = await reserveGiftCertificate(giftCertificateCode, {
      orderId: order.id,
    });
    const creditCents = await reserveAccountCredit(useCredit, user.sub, {
      orderId: order.id,
    });
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      customer_email: user.email,
      client_reference_id: order.id,
      metadata: {
        order_id: order.id,
        account_id: user.sub,
        order_type: "commerce",
      },
      discounts: await createCheckoutDiscount(
        discounts,
        gift?.amountCents ?? 0,
        creditCents,
      ),
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      line_items: orderLines.map((item) => ({
        price_data: {
          currency: "usd",
          product_data: {
            name: item.title,
            description: item.short_description ?? undefined,
          },
          unit_amount: item.price_cents,
        },
        quantity: item.quantity,
      })),
      success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/cart?message=Checkout+was+cancelled.+Your+cart+is+still+available.`,
    });
    if (!session.url) throw new Error("Stripe did not return a checkout URL.");
    await createAdminClient()
      .from("orders")
      .update({ stripe_checkout_session_id: session.id })
      .eq("id", order.id)
      .eq("account_id", user.sub)
      .eq("status", "pending_payment");
    checkoutUrl = session.url;
  } catch (error) {
    await releaseCheckoutHolds({ orderId: order.id });
    await createAdminClient()
      .from("orders")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("status", "pending_payment");
    redirect(
      `/cart?error=${encodeURIComponent(error instanceof Error ? error.message : "Unable to start Stripe Checkout. Please try again.")}`,
    );
  }
  if (!checkoutUrl) redirect("/cart?error=Unable+to+start+checkout.");
  redirect(checkoutUrl);
}

export async function beginTicketCheckout(formData: FormData) {
  const sessionId = String(formData.get("eventSessionId") ?? "");
  const ticketTypeId = String(formData.get("ticketTypeId") ?? "");
  const quantity = Number(formData.get("quantity") ?? "0");
  if (
    !sessionId ||
    !ticketTypeId ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 10
  )
    redirect("/events?error=Please+choose+a+valid+ticket+quantity.");
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/events");
  const { data: ticketType } = await supabase
    .from("ticket_types")
    .select(
      "id,name,description,price_cents,capacity,event_session_id,catalog_sessions!inner(catalog_items!inner(status,item_type))",
    )
    .eq("id", ticketTypeId)
    .eq("event_session_id", sessionId)
    .eq("is_active", true)
    .maybeSingle();
  if (
    !ticketType ||
    (ticketType.capacity !== null && ticketType.capacity < quantity)
  )
    redirect("/events?error=That+ticket+type+is+no+longer+available.");
  const { data: order, error: orderError } = await supabase
    .from("ticket_orders")
    .insert({
      account_id: user.sub,
      event_session_id: sessionId,
      total_cents: ticketType.price_cents * quantity,
    })
    .select("id")
    .single();
  if (orderError || !order)
    redirect(
      `/events?error=${encodeURIComponent(orderError?.message ?? "Unable to start ticket order.")}`,
    );
  const { error: ticketsError } = await supabase.from("tickets").insert(
    Array.from({ length: quantity }, () => ({
      ticket_order_id: order.id,
      ticket_type_id: ticketType.id,
    })),
  );
  if (ticketsError)
    redirect(`/events?error=${encodeURIComponent(ticketsError.message)}`);
  const origin = (await headers()).get("origin");
  if (!origin) redirect("/events?error=Unable+to+start+checkout.");
  let checkoutUrl: string | null = null;
  try {
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      customer_email: user.email,
      client_reference_id: order.id,
      metadata: {
        ticket_order_id: order.id,
        account_id: user.sub,
        order_type: "ticket",
      },
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: ticketType.name,
              description: ticketType.description ?? undefined,
            },
            unit_amount: ticketType.price_cents,
          },
          quantity,
        },
      ],
      success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/events?message=Ticket+checkout+was+cancelled.`,
    });
    checkoutUrl = session.url;
  } catch {
    redirect(
      "/events?error=Unable+to+start+Stripe+Checkout.+Please+try+again.",
    );
  }
  if (!checkoutUrl)
    redirect("/events?error=Stripe+did+not+return+a+checkout+URL.");
  redirect(checkoutUrl);
}

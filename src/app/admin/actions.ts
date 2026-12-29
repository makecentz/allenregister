"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { escapeEmailHtml, sendTransactionalEmail } from "@/lib/email";
import { parseEventTimes } from "@/lib/event-times";
import { sessionEndsAt } from "@/lib/events";
import { parseTierField, planTierSync, type ParsedTier } from "@/lib/ticket-tiers";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Permission } from "@/lib/permissions";
import { requireStaffPermission } from "@/lib/staff-access";

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

type Category = { id: string; category_type: "program" | "medium" };

async function requireStaff(next: string, permission: Permission | readonly Permission[]) {
  const { supabase } = await requireStaffPermission(permission, next);
  return supabase;
}

function moneyToCents(value: string) {
  const cents = Math.round(Number(value || "0") * 100);
  return Number.isFinite(cents) && cents >= 0 ? cents : null;
}

// Staff-only contact details, saved next to the public instructor profile.
function instructorContact(formData: FormData) {
  const email = text(formData, "email").toLowerCase();
  const phone = text(formData, "phone");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null;
  if (phone.length > 40) return null;
  return { email: email || null, phone: phone || null };
}

async function saveInstructorContact(
  supabase: Awaited<ReturnType<typeof requireStaff>>,
  instructorId: string,
  contact: { email: string | null; phone: string | null },
) {
  const { error } = await supabase
    .from("instructor_contacts")
    .upsert({ instructor_id: instructorId, ...contact, updated_at: new Date().toISOString() }, { onConflict: "instructor_id" });
  return error;
}

function instructorPayload(formData: FormData) {
  const fullName = text(formData, "fullName");
  const status = text(formData, "status");
  const sortOrder = Number(text(formData, "sortOrder") || "0");
  if (
    !fullName ||
    !["draft", "published", "archived"].includes(status) ||
    !Number.isInteger(sortOrder) ||
    sortOrder < 0
  )
    return null;
  const url = (name: string) => {
    const value = text(formData, name);
    if (!value) return null;
    try {
      return new URL(value).toString();
    } catch {
      return undefined;
    }
  };
  const imageUrl = url("imageUrl");
  const websiteUrl = url("websiteUrl");
  if (imageUrl === undefined || websiteUrl === undefined) return null;
  return {
    full_name: fullName,
    status,
    sort_order: sortOrder,
    short_bio: text(formData, "shortBio") || null,
    biography: text(formData, "biography") || null,
    image_url: imageUrl,
    website_url: websiteUrl,
    specialties: text(formData, "specialties")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
    published_at: status === "published" ? new Date().toISOString() : null,
  };
}

export async function createInstructor(formData: FormData) {
  const supabase = await requireStaff("/admin/instructors/new", "catalog");
  const payload = instructorPayload(formData);
  const contact = instructorContact(formData);
  if (!payload || !contact)
    redirect(
      "/admin/instructors/new?error=Please+complete+the+required+details+and+use+a+valid+email+and+URLs.",
    );
  const { data: created, error } = await supabase
    .from("instructors")
    .insert({
      ...payload,
      slug: `${slugify(payload.full_name)}-${Date.now().toString(36)}`,
    })
    .select("id")
    .single();
  if (error || !created)
    redirect(
      `/admin/instructors/new?error=${encodeURIComponent(error?.message ?? "Unable to create the instructor")}`,
    );
  const contactError = await saveInstructorContact(supabase, created.id, contact);
  if (contactError)
    redirect(
      `/admin/instructors/${created.id}?error=${encodeURIComponent("The instructor was created, but the contact details couldn't be saved.")}`,
    );
  revalidatePath("/instructors");
  revalidatePath("/admin");
  redirect("/admin/instructors?message=Instructor+created");
}

export async function updateInstructor(formData: FormData) {
  const instructorId = text(formData, "instructorId");
  if (!instructorId) redirect("/admin/instructors");
  const supabase = await requireStaff(`/admin/instructors/${instructorId}`, "catalog");
  const payload = instructorPayload(formData);
  const contact = instructorContact(formData);
  if (!payload || !contact)
    redirect(
      `/admin/instructors/${instructorId}?error=Please+complete+the+required+details+and+use+a+valid+email+and+URLs.`,
    );
  const { error } = await supabase
    .from("instructors")
    .update(payload)
    .eq("id", instructorId);
  const contactError = error ? null : await saveInstructorContact(supabase, instructorId, contact);
  if (error || contactError)
    redirect(
      `/admin/instructors/${instructorId}?error=${encodeURIComponent((error ?? contactError)!.message)}`,
    );
  revalidatePath("/instructors");
  revalidatePath("/admin");
  redirect("/admin/instructors?message=Instructor+updated");
}

function classPayload(
  formData: FormData,
  existingMetadata: Record<string, unknown> = {},
) {
  const title = text(formData, "title");
  const status = text(formData, "status");
  const priceCents = moneyToCents(text(formData, "price"));
  const memberPriceCents = moneyToCents(text(formData, "memberPrice"));
  const materialsFeeCents = moneyToCents(text(formData, "materialsFee"));
  const availability = text(formData, "availability") || "open";
  const capacityText = text(formData, "capacity");
  const capacity = capacityText ? Number(capacityText) : null;
  if (
    !title ||
    !["draft", "published", "archived"].includes(status) ||
    priceCents === null ||
    memberPriceCents === null ||
    materialsFeeCents === null ||
    !["open", "waitlist", "info"].includes(availability) ||
    (capacity !== null && (!Number.isInteger(capacity) || capacity < 1))
  )
    return null;
  return {
    title,
    status,
    short_description: text(formData, "summary") || null,
    description: text(formData, "description") || null,
    audience: text(formData, "audience") || null,
    image_path: catalogImageUrl(formData),
    starts_on: text(formData, "startsOn") || null,
    ends_on: text(formData, "endsOn") || null,
    location: text(formData, "location") || null,
    capacity,
    price_cents: priceCents,
    requires_registration: true,
    published_at: status === "published" ? new Date().toISOString() : null,
    metadata: {
      ...existingMetadata,
      course_code: text(formData, "courseCode") || null,
      featured_class: formData.get("featuredClass") === "yes",
      instructor: text(formData, "instructor") || null,
      schedule_text: text(formData, "scheduleText") || null,
      time_text: text(formData, "timeText") || null,
      member_price_cents: memberPriceCents,
      materials_fee_cents: materialsFeeCents,
      availability,
    },
  };
}

function campPayload(
  formData: FormData,
  existingMetadata: Record<string, unknown> = {},
) {
  const title = text(formData, "title");
  const status = text(formData, "status");
  const priceCents = moneyToCents(text(formData, "price"));
  const earlyBirdCents = moneyToCents(text(formData, "earlyBirdPrice"));
  const afterCareCents = moneyToCents(text(formData, "afterCarePrice"));
  const capacityText = text(formData, "capacity");
  const capacity = capacityText ? Number(capacityText) : null;
  if (
    !title ||
    !["draft", "published", "archived"].includes(status) ||
    priceCents === null ||
    earlyBirdCents === null ||
    afterCareCents === null ||
    (capacity !== null && (!Number.isInteger(capacity) || capacity < 1))
  )
    return null;
  return {
    title,
    status,
    short_description: text(formData, "summary") || null,
    description: text(formData, "description") || null,
    audience: text(formData, "audience") || null,
    starts_on: text(formData, "startsOn") || null,
    ends_on: text(formData, "endsOn") || null,
    location: text(formData, "location") || null,
    capacity,
    price_cents: priceCents,
    requires_registration: true,
    published_at: status === "published" ? new Date().toISOString() : null,
    camp_season_id: text(formData, "campSeasonId") || null,
    metadata: {
      ...existingMetadata,
      schedule_text: text(formData, "scheduleText") || null,
      theme: text(formData, "theme") || null,
      early_bird_price_cents: earlyBirdCents,
      aftercare_price_cents: afterCareCents,
      beforecare_text: text(formData, "beforeCare") || null,
    },
  };
}

export async function createCamp(formData: FormData) {
  const supabase = await requireStaff("/admin/camp/new", "catalog");
  const payload = campPayload(formData);
  if (!payload)
    redirect(
      "/admin/camp/new?error=Please+complete+the+required+camp+details.",
    );
  const { error } = await supabase.from("catalog_items").insert({
    ...payload,
    item_type: "camp",
    slug: `${slugify(payload.title)}-${Date.now().toString(36)}`,
  });
  if (error)
    redirect(`/admin/camp/new?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/camp");
  revalidatePath("/admin");
  redirect(
    payload.camp_season_id
      ? `/admin/camp/years/${payload.camp_season_id}?message=Camp+week+created`
      : "/admin/camp?message=Camp+week+created",
  );
}

export async function updateCamp(formData: FormData) {
  const itemId = text(formData, "itemId");
  if (!itemId) redirect("/admin/camp");
  const supabase = await requireStaff(`/admin/camp/${itemId}`, "catalog");
  const { data: existing } = await supabase
    .from("catalog_items")
    .select("metadata")
    .eq("id", itemId)
    .eq("item_type", "camp")
    .maybeSingle();
  if (!existing) redirect("/admin/camp?error=Camp+session+not+found.");
  const payload = campPayload(
    formData,
    (existing.metadata ?? {}) as Record<string, unknown>,
  );
  if (!payload)
    redirect(
      `/admin/camp/${itemId}?error=Please+complete+the+required+camp+details.`,
    );
  const { error } = await supabase
    .from("catalog_items")
    .update(payload)
    .eq("id", itemId);
  if (error)
    redirect(
      `/admin/camp/${itemId}?error=${encodeURIComponent(error.message)}`,
    );
  revalidatePath("/camp");
  revalidatePath("/admin");
  redirect(
    payload.camp_season_id
      ? `/admin/camp/years/${payload.camp_season_id}?message=Camp+week+updated`
      : "/admin/camp?message=Camp+week+updated",
  );
}

function campYearPayload(formData: FormData) {
  const year = Number(text(formData, "year"));
  const title = text(formData, "title");
  const status = text(formData, "status");
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || !title || !["draft", "published", "archived"].includes(status))
    return null;
  return {
    year,
    title,
    status,
    short_description: text(formData, "summary") || null,
    description: text(formData, "description") || null,
    image_path: text(formData, "imageUrl") || null,
    page_title: text(formData, "pageTitle") || null,
    page_subtitle: text(formData, "pageSubtitle") || null,
    location: text(formData, "location") || null,
    camp_day_text: text(formData, "campDay") || null,
    beforecare_text: text(formData, "beforeCare") || null,
    aftercare_text: text(formData, "afterCare") || null,
    updated_at: new Date().toISOString(),
  };
}

export async function createCampYear(formData: FormData) {
  const supabase = await requireStaff("/admin/camp/years/new", "catalog");
  const payload = campYearPayload(formData);
  if (!payload) redirect("/admin/camp/years/new?error=Enter+a+year+and+a+title.");
  const { data, error } = await supabase.from("camp_seasons").insert(payload).select("id").single();
  if (error || !data)
    redirect(
      `/admin/camp/years/new?error=${encodeURIComponent(error?.code === "23505" ? "That camp year already exists." : (error?.message ?? "Unable to save."))}`,
    );
  revalidatePath("/camp");
  redirect(`/admin/camp/years/${data.id}?message=Camp+year+created`);
}

export async function updateCampYear(formData: FormData) {
  const id = text(formData, "seasonId");
  if (!id) redirect("/admin/camp");
  const supabase = await requireStaff(`/admin/camp/years/${id}`, "catalog");
  const payload = campYearPayload(formData);
  if (!payload) redirect(`/admin/camp/years/${id}?error=Enter+a+year+and+a+title.`);
  const { error } = await supabase.from("camp_seasons").update(payload).eq("id", id);
  if (error)
    redirect(
      `/admin/camp/years/${id}?error=${encodeURIComponent(error.code === "23505" ? "Another camp year already uses that year." : error.message)}`,
    );
  revalidatePath("/camp");
  redirect(`/admin/camp/years/${id}?message=Camp+year+saved`);
}

export async function setCampRegistration(formData: FormData) {
  const id = text(formData, "seasonId");
  if (!id) redirect("/admin/camp");
  const open = text(formData, "open") === "yes";
  const supabase = await requireStaff("/admin/camp", "catalog");
  const { data, error } = await supabase
    .from("camp_seasons")
    .update({ registration_open: open, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("title")
    .maybeSingle();
  if (error || !data)
    redirect(`/admin/camp?error=${encodeURIComponent(error?.message ?? "Camp year not found.")}`);
  revalidatePath("/camp", "layout");
  revalidatePath("/admin/camp");
  redirect(
    `/admin/camp?message=${encodeURIComponent(`Registration for ${data.title} is ${open ? "on" : "off"}.`)}`,
  );
}

function productPayload(
  formData: FormData,
  existingMetadata: Record<string, unknown> = {},
) {
  const title = text(formData, "title");
  const status = text(formData, "status");
  const priceCents = moneyToCents(text(formData, "price"));
  const inventoryText = text(formData, "inventoryQuantity");
  const inventoryQuantity = inventoryText ? Number(inventoryText) : null;
  const thresholdText = text(formData, "lowStockThreshold");
  const lowStockThreshold = thresholdText ? Number(thresholdText) : 5;
  const imageUrl = text(formData, "imageUrl");
  if (
    !title ||
    !["draft", "published", "archived"].includes(status) ||
    priceCents === null ||
    (inventoryQuantity !== null &&
      (!Number.isInteger(inventoryQuantity) || inventoryQuantity < 0)) ||
    !Number.isInteger(lowStockThreshold) ||
    lowStockThreshold < 0
  )
    return null;
  if (imageUrl) {
    try {
      new URL(imageUrl);
    } catch {
      return null;
    }
  }
  return {
    title,
    status,
    short_description: text(formData, "summary") || null,
    description: text(formData, "description") || null,
    audience: text(formData, "category") || "Shop",
    price_cents: priceCents,
    inventory_quantity: inventoryQuantity,
    low_stock_threshold: lowStockThreshold,
    image_path: imageUrl || null,
    requires_registration: false,
    published_at: status === "published" ? new Date().toISOString() : null,
    metadata: {
      ...existingMetadata,
      sku: text(formData, "sku") || null,
      material: text(formData, "material") || null,
      fulfillment: text(formData, "fulfillment") || "pickup",
      taxable: text(formData, "taxable") === "yes",
    },
  };
}

export async function createProduct(formData: FormData) {
  const supabase = await requireStaff("/admin/products/new", "products");
  const payload = productPayload(formData);
  if (!payload)
    redirect(
      "/admin/products/new?error=Please+complete+the+required+product+details.",
    );
  const { error } = await supabase.from("catalog_items").insert({
    ...payload,
    item_type: "product",
    slug: `${slugify(payload.title)}-${Date.now().toString(36)}`,
  });
  if (error)
    redirect(`/admin/products/new?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/shop");
  revalidatePath("/admin");
  redirect("/admin/products?message=Product+created");
}

export async function updateProduct(formData: FormData) {
  const itemId = text(formData, "itemId");
  if (!itemId) redirect("/admin/products");
  const supabase = await requireStaff(`/admin/products/${itemId}`, "products");
  const { data: existing } = await supabase
    .from("catalog_items")
    .select("metadata")
    .eq("id", itemId)
    .eq("item_type", "product")
    .maybeSingle();
  if (!existing) redirect("/admin/products?error=Product+not+found.");
  const payload = productPayload(
    formData,
    (existing.metadata ?? {}) as Record<string, unknown>,
  );
  if (!payload)
    redirect(
      `/admin/products/${itemId}?error=Please+complete+the+required+product+details.`,
    );
  // Stock on hand is changed on the inventory page, so a stale product form
  // can never overwrite sales or shipments recorded since it was opened.
  const { inventory_quantity: _stock, ...productDetails } = payload;
  void _stock;
  const { error } = await supabase
    .from("catalog_items")
    .update(productDetails)
    .eq("id", itemId);
  if (error)
    redirect(
      `/admin/products/${itemId}?error=${encodeURIComponent(error.message)}`,
    );
  revalidatePath("/shop");
  revalidatePath("/admin");
  redirect("/admin/products?message=Product+updated");
}

/** Catalog artwork must use HTTPS. */
function catalogImageUrl(formData: FormData) {
  const value = text(formData, "imageUrl");
  try {
    return value && new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

function runningTimeMinutes(formData: FormData) {
  const minutes = Number(text(formData, "runningTime"));
  return Number.isInteger(minutes) && minutes > 0 && minutes < 10000 ? minutes : null;
}

function eventPayload(
  formData: FormData,
  existingMetadata: Record<string, unknown> = {},
) {
  const title = text(formData, "title");
  const status = text(formData, "status");
  const times = parseEventTimes({
    startDate: text(formData, "startDate"),
    showTime: text(formData, "showTime"),
    doorsTime: text(formData, "doorsTime"),
    endDate: text(formData, "endDate"),
  });
  const capacityText = text(formData, "capacity");
  const capacity = capacityText ? Number(capacityText) : null;
  if (
    !title ||
    !["draft", "published", "archived"].includes(status) ||
    !times ||
    (capacity !== null && (!Number.isInteger(capacity) || capacity < 1))
  )
    return null;
  const tiers = parseTierField(text(formData, "ticketTiers"));
  if (!tiers) return null;
  return {
    item: {
      title,
      status,
      short_description: text(formData, "summary") || null,
      description: text(formData, "description") || null,
      audience: text(formData, "eventType") || "Event",
      starts_on: times.startsOn,
      ends_on: times.endsOn,
      location: text(formData, "location") || null,
      image_path: catalogImageUrl(formData),
      capacity,
      price_cents: Math.min(...tiers.map((tier) => tier.price_cents)),
      requires_registration: false,
      published_at: status === "published" ? new Date().toISOString() : null,
      metadata: {
        ...existingMetadata,
        presenter: text(formData, "presenter") || null,
        running_time_minutes: runningTimeMinutes(formData),
        refund_policy: text(formData, "refundPolicy") || null,
      },
    },
    session: {
      starts_at: times.startsAt,
      doors_open_at: times.doorsOpenAt,
      ends_at: times.endsAt,
      capacity,
      location: text(formData, "location") || null,
    },
    tiers,
  };
}

/**
 * Saves edited tiers in place: existing tiers are updated (so sold tickets stay
 * attached), new ones inserted, and removed ones deleted, or just taken off
 * sale when tickets already reference them.
 */
async function syncTicketTiers(
  supabase: Awaited<ReturnType<typeof requireStaff>>,
  sessionId: string,
  tiers: ParsedTier[],
) {
  const { data: existing, error: loadError } = await supabase
    .from("ticket_types")
    .select("id,capacity")
    .eq("event_session_id", sessionId);
  if (loadError) return loadError.message;
  const ids = (existing ?? []).map((tier) => tier.id);
  const { data: used, error: usedError } = ids.length
    ? await supabase.from("tickets").select("ticket_type_id").in("ticket_type_id", ids)
    : { data: [], error: null };
  if (usedError) return usedError.message;
  const withTickets = new Set((used ?? []).map((ticket) => ticket.ticket_type_id));
  const plan = planTierSync(
    tiers,
    (existing ?? []).map((tier) => ({
      id: tier.id,
      capacity: tier.capacity,
      hasTickets: withTickets.has(tier.id),
    })),
  );
  for (const tier of plan.updates) {
    const { id, ...fields } = tier;
    const { error } = await supabase
      .from("ticket_types")
      .update({ ...fields, is_active: true, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("event_session_id", sessionId);
    if (error) return error.message;
  }
  if (plan.retires.length) {
    const { error } = await supabase
      .from("ticket_types")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in("id", plan.retires);
    if (error) return error.message;
  }
  if (plan.deletes.length) {
    const { error } = await supabase
      .from("ticket_types")
      .delete()
      .in("id", plan.deletes);
    if (error) return error.message;
  }
  if (plan.inserts.length) {
    const { error } = await supabase
      .from("ticket_types")
      .insert(plan.inserts.map((tier) => ({ ...tier, event_session_id: sessionId })));
    if (error) return error.message;
  }
  return null;
}

export async function createEvent(formData: FormData) {
  const supabase = await requireStaff("/admin/events/new", "catalog");
  const payload = eventPayload(formData);
  if (!payload)
    redirect(
      "/admin/events/new?error=Please+complete+the+event+details+and+at+least+one+valid+ticket+tier.+Doors+must+open+before+the+show+starts,+and+the+end+date+can't+be+before+the+start+date.",
    );
  const { data: event, error } = await supabase
    .from("catalog_items")
    .insert({
      ...payload.item,
      item_type: "event",
      slug: `${slugify(payload.item.title)}-${Date.now().toString(36)}`,
    })
    .select("id")
    .single();
  if (error || !event)
    redirect(
      `/admin/events/new?error=${encodeURIComponent(error?.message ?? "Unable to save event.")}`,
    );
  const { data: session, error: sessionError } = await supabase
    .from("catalog_sessions")
    .insert({ ...payload.session, catalog_item_id: event.id })
    .select("id")
    .single();
  if (sessionError || !session)
    redirect(
      `/admin/events/${event.id}?error=${encodeURIComponent(sessionError?.message ?? "Unable to save session.")}`,
    );
  const { error: tierError } = await supabase
    .from("ticket_types")
    .insert(
      payload.tiers.map((tier) => ({
        name: tier.name,
        description: tier.description,
        price_cents: tier.price_cents,
        capacity: tier.capacity,
        sort_order: tier.sort_order,
        event_session_id: session.id,
      })),
    );
  if (tierError)
    redirect(
      `/admin/events/${event.id}?error=${encodeURIComponent(tierError.message)}`,
    );
  revalidatePath("/events");
  revalidatePath("/admin");
  redirect("/admin/events?message=Event+created");
}

export async function featureEvent(formData: FormData) {
  const itemId = text(formData, "itemId");
  if (!itemId) redirect("/admin/events");
  const editPath = `/admin/events/${encodeURIComponent(itemId)}`;
  const supabase = await requireStaff(editPath, "catalog");
  const { data: item } = await supabase.from("catalog_items").select("metadata,catalog_sessions(starts_at,ends_at)")
    .eq("id", itemId).eq("item_type", "event").eq("status", "published").maybeSingle();
  if (!item) redirect(`${editPath}?error=Publish+the+event+before+featuring+it.`);
  if (!item.catalog_sessions.some((session) => sessionEndsAt(session) >= Date.now())) {
    redirect(`${editPath}?error=Only+upcoming+events+can+be+featured.`);
  }

  const { data: updated, error } = await supabase.from("catalog_items")
    .update({ metadata: { ...item.metadata, featured_at: new Date().toISOString() } })
    .eq("id", itemId).eq("item_type", "event").eq("status", "published")
    .select("id").maybeSingle();
  if (error || !updated) redirect(`${editPath}?error=Unable+to+feature+this+event.`);
  revalidatePath("/events");
  redirect(`${editPath}?featured=1`);
}

export async function updateEvent(formData: FormData) {
  const itemId = text(formData, "itemId");
  if (!itemId) redirect("/admin/events");
  const supabase = await requireStaff(`/admin/events/${itemId}`, "catalog");
  const { data: existing } = await supabase
    .from("catalog_items")
    .select("metadata")
    .eq("id", itemId)
    .eq("item_type", "event")
    .maybeSingle();
  const { data: session } = await supabase
    .from("catalog_sessions")
    .select("id")
    .eq("catalog_item_id", itemId)
    .order("starts_at")
    .limit(1)
    .maybeSingle();
  if (!existing || !session)
    redirect("/admin/events?error=Event+session+not+found.");
  const payload = eventPayload(
    formData,
    (existing.metadata ?? {}) as Record<string, unknown>,
  );
  if (!payload)
    redirect(
      `/admin/events/${itemId}?error=Please+complete+the+event+details+and+at+least+one+valid+ticket+tier.+Doors+must+open+before+the+show+starts,+and+the+end+date+can't+be+before+the+start+date.`,
    );
  const { error: eventError } = await supabase
    .from("catalog_items")
    .update(payload.item)
    .eq("id", itemId);
  if (eventError)
    redirect(
      `/admin/events/${itemId}?error=${encodeURIComponent(eventError.message)}`,
    );
  const { error: sessionError } = await supabase
    .from("catalog_sessions")
    .update(payload.session)
    .eq("id", session.id);
  if (sessionError)
    redirect(
      `/admin/events/${itemId}?error=${encodeURIComponent(sessionError.message)}`,
    );
  const tierError = await syncTicketTiers(supabase, session.id, payload.tiers);
  if (tierError)
    redirect(`/admin/events/${itemId}?error=${encodeURIComponent(tierError)}`);
  revalidatePath("/events");
  revalidatePath("/admin/events");
  redirect("/admin/events?message=Event+updated");
}

export async function checkInTicket(formData: FormData) {
  const ticketId = text(formData, "ticketId");
  const supabase = await requireStaff("/admin/check-in", "check_in");
  if (!ticketId) redirect("/admin/check-in");
  const { data: claims } = await supabase.auth.getClaims();
  const { error } = await supabase
    .from("tickets")
    .update({
      status: "checked_in",
      checked_in_at: new Date().toISOString(),
      checked_in_by: claims?.claims?.sub,
    })
    .eq("id", ticketId)
    .eq("status", "issued");
  if (error)
    redirect(`/admin/check-in?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/check-in");
  redirect("/admin/check-in?message=Ticket+checked+in");
}

export async function checkInTicketByCode(formData: FormData) {
  const ticketCode = text(formData, "ticketCode")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const supabase = await requireStaff("/admin/check-in", "check_in");
  if (!ticketCode) redirect("/admin/check-in?error=Enter+a+ticket+code.");
  const { data: ticket, error: lookupError } = await supabase
    .from("tickets")
    .select("id,status")
    .eq("ticket_code", ticketCode)
    .maybeSingle();
  if (lookupError || !ticket)
    redirect("/admin/check-in?error=Ticket+not+found.");
  if (ticket.status === "checked_in")
    redirect("/admin/check-in?error=This+ticket+has+already+been+checked+in.");
  if (ticket.status !== "issued")
    redirect("/admin/check-in?error=This+ticket+is+not+valid+for+check-in.");
  const { data: claims } = await supabase.auth.getClaims();
  const { error } = await supabase
    .from("tickets")
    .update({
      status: "checked_in",
      checked_in_at: new Date().toISOString(),
      checked_in_by: claims?.claims?.sub,
    })
    .eq("id", ticket.id)
    .eq("status", "issued");
  if (error)
    redirect(`/admin/check-in?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/check-in");
  redirect("/admin/check-in?message=Ticket+checked+in");
}

export async function toggleRegistrationAttendance(formData: FormData) {
  const registrationId = text(formData, "registrationId");
  const offeringId = text(formData, "offeringId");
  const attendedOn = text(formData, "attendedOn");
  const present = text(formData, "present") === "true";
  const supabase = await requireStaff(
    `/admin/attendance?offeringId=${encodeURIComponent(offeringId)}&date=${encodeURIComponent(attendedOn)}`, "attendance");
  if (!registrationId || !offeringId || !/^\d{4}-\d{2}-\d{2}$/.test(attendedOn))
    redirect("/admin/attendance?error=Choose+an+offering+and+attendance+date.");
  const { data: claims } = await supabase.auth.getClaims();
  const { error } = present
    ? await supabase.from("registration_attendance").upsert(
        {
          registration_id: registrationId,
          attended_on: attendedOn,
          recorded_by: claims?.claims?.sub,
        },
        // Staff can add and remove attendance rows, not update them.
        { onConflict: "registration_id,attended_on", ignoreDuplicates: true },
      )
    : await supabase
        .from("registration_attendance")
        .delete()
        .eq("registration_id", registrationId)
        .eq("attended_on", attendedOn);
  if (error)
    redirect(
      `/admin/attendance?offeringId=${encodeURIComponent(offeringId)}&date=${encodeURIComponent(attendedOn)}&error=${encodeURIComponent(error.message)}`,
    );
  revalidatePath("/admin/attendance");
  redirect(
    `/admin/attendance?offeringId=${encodeURIComponent(offeringId)}&date=${encodeURIComponent(attendedOn)}&message=Attendance+updated.`,
  );
}

async function replaceClassCategories(
  supabase: Awaited<ReturnType<typeof requireStaff>>,
  itemId: string,
  formData: FormData,
) {
  const selectedIds = [
    text(formData, "programCategory"),
    text(formData, "mediumCategory"),
  ].filter(Boolean);
  if (selectedIds.length !== 2)
    return "Choose one program category and one medium category.";
  const { data: categories, error: categoryError } = await supabase
    .from("catalog_categories")
    .select("id,category_type")
    .in("id", selectedIds)
    .eq("is_active", true);
  if (
    categoryError ||
    !categories ||
    categories.length !== 2 ||
    !categories.some(
      (category: Category) => category.category_type === "program",
    ) ||
    !categories.some(
      (category: Category) => category.category_type === "medium",
    )
  )
    return "Choose valid active categories.";
  const { error: deleteError } = await supabase
    .from("catalog_item_categories")
    .delete()
    .eq("catalog_item_id", itemId);
  if (deleteError) return deleteError.message;
  const { error: insertError } = await supabase
    .from("catalog_item_categories")
    .insert(
      selectedIds.map((categoryId) => ({
        catalog_item_id: itemId,
        category_id: categoryId,
      })),
    );
  return insertError?.message ?? null;
}

export async function createClass(formData: FormData) {
  const supabase = await requireStaff("/admin/classes/new", "catalog");
  const payload = classPayload(formData);
  if (!payload)
    redirect(
      "/admin/classes/new?error=Please+complete+the+required+class+details.",
    );
  const { data: item, error } = await supabase
    .from("catalog_items")
    .insert({
      ...payload,
      item_type: "class",
      slug: `${slugify(payload.title)}-${Date.now().toString(36)}`,
    })
    .select("id")
    .single();
  if (error || !item)
    redirect(
      `/admin/classes/new?error=${encodeURIComponent(error?.message ?? "Could not save class.")}`,
    );
  const categoryError = await replaceClassCategories(
    supabase,
    item.id,
    formData,
  );
  if (categoryError)
    redirect(
      `/admin/classes/${item.id}?error=${encodeURIComponent(categoryError)}`,
    );
  revalidatePath("/classes");
  revalidatePath("/admin");
  redirect("/admin/classes?message=Class+created");
}

export async function updateClass(formData: FormData) {
  const itemId = text(formData, "itemId");
  if (!itemId) redirect("/admin/classes");
  const supabase = await requireStaff(`/admin/classes/${itemId}`, "catalog");
  const { data: existing } = await supabase
    .from("catalog_items")
    .select("id,metadata")
    .eq("id", itemId)
    .eq("item_type", "class")
    .maybeSingle();
  if (!existing) redirect("/admin/classes?error=Class+not+found.");
  const payload = classPayload(
    formData,
    (existing.metadata ?? {}) as Record<string, unknown>,
  );
  if (!payload)
    redirect(
      `/admin/classes/${itemId}?error=Please+complete+the+required+class+details.`,
    );
  const { error } = await supabase
    .from("catalog_items")
    .update(payload)
    .eq("id", itemId);
  if (error)
    redirect(
      `/admin/classes/${itemId}?error=${encodeURIComponent(error.message)}`,
    );
  const categoryError = await replaceClassCategories(
    supabase,
    itemId,
    formData,
  );
  if (categoryError)
    redirect(
      `/admin/classes/${itemId}?error=${encodeURIComponent(categoryError)}`,
    );
  revalidatePath("/classes");
  revalidatePath("/admin");
  redirect("/admin/classes?message=Class+updated");
}

export async function createDonationFund(formData: FormData) {
  const name = text(formData, "name");
  if (!name) redirect("/admin/funds/new?error=Please+enter+a+fund+name.");
  const supabase = await requireStaff("/admin/funds/new", "donations");
  const { error } = await supabase.from("donation_funds").insert({
    name,
    slug: `${slugify(name)}-${Date.now().toString(36)}`,
    description: text(formData, "description") || null,
    is_active: true,
  });
  if (error)
    redirect(`/admin/funds/new?error=${encodeURIComponent(error.message)}`);
  redirect("/admin/funds?message=Donation+fund+created");
}

export async function createCatalogItem(formData: FormData) {
  const title = text(formData, "title");
  const itemType = text(formData, "itemType");
  const status = text(formData, "status");
  const priceCents = Math.round(Number(text(formData, "price") || "0") * 100);
  const capacityText = text(formData, "capacity");
  if (
    !title ||
    !["class", "camp", "event", "product", "membership"].includes(itemType) ||
    !["draft", "published"].includes(status) ||
    !Number.isFinite(priceCents) ||
    priceCents < 0
  ) {
    redirect("/admin/catalog/new?error=Please+complete+the+required+fields.");
  }

  const slug = `${slugify(title)}-${Date.now().toString(36)}`;
  const supabase = await requireStaff(
    "/admin/catalog/new",
    itemType === "product" ? "products" : "catalog",
  );
  const { error } = await supabase.from("catalog_items").insert({
    title,
    slug,
    item_type: itemType,
    status,
    short_description: text(formData, "summary") || null,
    audience: text(formData, "audience") || null,
    starts_on: text(formData, "startsOn") || null,
    ends_on: text(formData, "endsOn") || null,
    location: text(formData, "location") || null,
    capacity: capacityText ? Number(capacityText) : null,
    price_cents: priceCents,
    inventory_quantity:
      itemType === "product" && capacityText ? Number(capacityText) : null,
    requires_registration: itemType !== "product",
    published_at: status === "published" ? new Date().toISOString() : null,
  });

  if (error)
    redirect(`/admin/catalog/new?error=${encodeURIComponent(error.message)}`);
  redirect("/admin?message=Catalog+item+created");
}

export async function updateWaitlistEntry(formData: FormData) {
  const entryId = text(formData, "entryId");
  const status = text(formData, "status");
  if (
    !entryId ||
    !["waiting", "offered", "enrolled", "withdrawn"].includes(status)
  )
    redirect("/admin/waitlist?error=Choose+a+valid+waitlist+status.");
  const supabase = await requireStaff("/admin/waitlist", "waitlist");
  const { data: existingEntry } = await supabase
    .from("waitlist_entries")
    .select("account_id,status,catalog_items(title)")
    .eq("id", entryId)
    .maybeSingle();
  const { error } = await supabase
    .from("waitlist_entries")
    .update({
      status,
      staff_note: text(formData, "staffNote") || null,
      offered_at: status === "offered" ? new Date().toISOString() : null,
    })
    .eq("id", entryId);
  if (error)
    redirect(`/admin/waitlist?error=${encodeURIComponent(error.message)}`);
  if (
    status === "offered" &&
    existingEntry?.status !== "offered" &&
    existingEntry?.account_id
  ) {
    try {
      const { data: userData } = await createAdminClient().auth.admin.getUserById(
        existingEntry.account_id,
      );
      const catalogItem = existingEntry.catalog_items as unknown as
        | { title?: string }
        | null;
      const title = catalogItem?.title ?? "your selected program";
      await sendTransactionalEmail({
        to: userData.user?.email,
        subject: `A space is available: ${title}`,
        html: `<p>Good news — a space is available for <strong>${escapeEmailHtml(title)}</strong>.</p><p>Sign in to your Allens Lane account to complete registration and payment.</p>`,
        text: `Good news — a space is available for ${title}. Sign in to your Allens Lane account to complete registration and payment.`,
      });
    } catch {
      // The status update is preserved if a notification service is unavailable.
    }
  }
  revalidatePath("/account");
  revalidatePath("/admin/waitlist");
  redirect("/admin/waitlist?message=Waitlist+entry+updated");
}

export async function sendProgramEmail(formData: FormData) {
  const catalogItemId = text(formData, "catalogItemId");
  const subject = text(formData, "subject");
  const message = text(formData, "message");
  if (!catalogItemId || !subject || !message || subject.length > 160 || message.length > 5000)
    redirect("/admin/communications?error=Choose+an+offering+and+enter+a+subject+and+message.");

  const supabase = await requireStaff("/admin/communications", "communications");
  const { data: claims } = await supabase.auth.getClaims();
  const { data: offering } = await supabase
    .from("catalog_items")
    .select("id,title,item_type")
    .eq("id", catalogItemId)
    .in("item_type", ["class", "camp"])
    .maybeSingle();
  if (!offering)
    redirect("/admin/communications?error=Choose+a+valid+class+or+camp+session.");

  const { data: registrations } = await supabase
    .from("registrations")
    .select("account_id")
    .eq("catalog_item_id", offering.id)
    .eq("status", "confirmed");
  const accountIds = [
    ...new Set((registrations ?? []).map((registration) => registration.account_id)),
  ];
  if (!accountIds.length)
    redirect("/admin/communications?error=There+are+no+confirmed+households+to+email+for+this+offering.");
  if (accountIds.length > 100)
    redirect("/admin/communications?error=This+offering+has+more+than+100+households.+Please+contact+the+site+administrator+for+a+bulk-send+export.");

  const users = await Promise.all(
    accountIds.map((accountId) =>
      createAdminClient().auth.admin.getUserById(accountId),
    ),
  );
  const recipients = [
    ...new Set(
      users
        .map(({ data }) => data.user?.email?.trim().toLowerCase())
        .filter((email): email is string => Boolean(email)),
    ),
  ];
  if (!recipients.length)
    redirect("/admin/communications?error=No+deliverable+email+addresses+were+found+for+this+offering.");

  const htmlMessage = escapeEmailHtml(message).replace(/\n/g, "<br />");
  const results = await Promise.all(
    recipients.map((recipient) =>
      sendTransactionalEmail({
        to: recipient,
        subject,
        html: `<p><strong>${escapeEmailHtml(offering.title)}</strong></p><p>${htmlMessage}</p><p>Allens Lane Art Center</p>`,
        text: `${offering.title}\n\n${message}\n\nAllens Lane Art Center`,
      }),
    ),
  );
  const recipientCount = results.filter((result) => result.delivered).length;
  if (!recipientCount)
    redirect("/admin/communications?error=The+email+service+did+not+accept+the+message.+Check+the+Resend+configuration+and+try+again.");

  const { error: logError } = await supabase.from("program_email_log").insert({
    sent_by: claims?.claims?.sub,
    catalog_item_id: offering.id,
    subject,
    message,
    recipient_count: recipientCount,
  });
  if (logError)
    redirect(`/admin/communications?error=${encodeURIComponent(logError.message)}`);
  revalidatePath("/admin/communications");
  redirect(
    `/admin/communications?message=${encodeURIComponent(`Email accepted for delivery to ${recipientCount} household${recipientCount === 1 ? "" : "s"}.`)}`,
  );
}

import { createClient } from "@/lib/supabase/server";
import { requireStaffPermission } from "@/lib/staff-access";

export type TicketType = { id: string; name: string; description: string | null; price_cents: number; capacity: number | null };
export type EventSession = { id: string; starts_at: string; doors_open_at: string | null; ends_at: string | null; capacity: number | null; location: string | null; ticket_types: TicketType[] };
export type PublicEvent = { id: string; slug: string; title: string; audience: string | null; short_description: string | null; description: string | null; location: string | null; image_path: string | null; metadata: Record<string, unknown> | null; sessions: EventSession[] };

export async function getPublicEvents() {
  const supabase = await createClient();
  return loadEvents(supabase);
}

export async function getStaffEventPreview(slug: string) {
  const { supabase } = await requireStaffPermission("catalog", `/events/${encodeURIComponent(slug)}?preview=1`);
  return (await loadEvents(supabase, slug))[0] ?? null;
}

async function loadEvents(supabase: Awaited<ReturnType<typeof createClient>>, previewSlug?: string) {
  const query = supabase.from("catalog_items").select("id,slug,title,audience,short_description,description,location,image_path,metadata").eq("item_type", "event");
  const { data: events } = await (previewSlug === undefined
    ? query.eq("status", "published")
    : query.eq("slug", previewSlug)
  ).order("starts_on", { ascending: true, nullsFirst: false });
  const eventIds = (events ?? []).map((event) => event.id);
  if (!eventIds.length) return [] as PublicEvent[];
  const { data: sessions } = await supabase.from("catalog_sessions").select("id,catalog_item_id,starts_at,doors_open_at,ends_at,capacity,location").in("catalog_item_id", eventIds).order("starts_at");
  const sessionIds = (sessions ?? []).map((session) => session.id);
  const { data: ticketTypes } = sessionIds.length ? await supabase.from("ticket_types").select("id,event_session_id,name,description,price_cents,capacity").in("event_session_id", sessionIds).eq("is_active", true).order("sort_order") : { data: [] };
  return (events ?? []).map((event) => ({ ...event, sessions: (sessions ?? []).filter((session) => session.catalog_item_id === event.id).map((session) => ({ ...session, ticket_types: (ticketTypes ?? []).filter((ticket) => ticket.event_session_id === session.id) })) })) as PublicEvent[];
}

export async function getPublicEventBySlug(slug: string) {
  return (await getPublicEvents()).find((event) => event.slug === slug) ?? null;
}

export type Availability = "available" | "selling_fast" | "sold_out" | "off_sale";

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  available: "Good availability",
  selling_fast: "Selling fast",
  sold_out: "Sold out",
  off_sale: "Off sale",
};

/** When a date is treated as over: its end time, or four hours after the show starts. */
export function sessionEndsAt(session: Pick<EventSession, "starts_at" | "ends_at">) {
  return session.ends_at ? new Date(session.ends_at).getTime() : new Date(session.starts_at).getTime() + 4 * 60 * 60 * 1000;
}

export function pickFeaturedEvent(events: PublicEvent[], now: number) {
  const upcoming = events.flatMap((event) => {
    const session = event.sessions.find((date) => sessionEndsAt(date) >= now);
    if (!session) return [];
    const selectedAt = event.metadata?.featured_at;
    return [{
      event,
      session,
      priority: typeof selectedAt === "string" ? Date.parse(selectedAt) || 0 : 0,
    }];
  });
  upcoming.sort((a, b) =>
    b.priority - a.priority ||
    Date.parse(a.session.starts_at) - Date.parse(b.session.starts_at),
  );
  return upcoming[0] ?? null;
}

/**
 * Ticket availability for one date. Ticket type capacity counts down as
 * tickets sell, so it is the number left; null means unlimited.
 */
export function sessionAvailability(session: EventSession, now: number): Availability {
  if (sessionEndsAt(session) < now || !session.ticket_types.length) return "off_sale";
  const capacities = session.ticket_types.map((tier) => tier.capacity);
  if (capacities.every((left) => left !== null && left <= 0)) return "sold_out";
  if (capacities.some((left) => left === null)) return "available";
  const left = capacities.reduce<number>((sum, value) => sum + Math.max(0, value ?? 0), 0);
  const threshold = Math.max(10, Math.ceil((session.capacity ?? 0) * 0.15));
  return left <= threshold ? "selling_fast" : "available";
}

/** Extra event details staff enter on the event form (stored in metadata). */
export function eventExtras(event: Pick<PublicEvent, "metadata">) {
  const metadata = event.metadata ?? {};
  const minutes = Number(metadata.running_time_minutes);
  return {
    presenter: typeof metadata.presenter === "string" && metadata.presenter.trim() ? metadata.presenter.trim() : null,
    runningTimeMinutes: Number.isInteger(minutes) && minutes > 0 ? minutes : null,
    refundPolicy: typeof metadata.refund_policy === "string" && metadata.refund_policy.trim() ? metadata.refund_policy.trim() : null,
  };
}

export function runningTimeText(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const long = hours ? `${hours} hr${rest ? ` ${rest} min` : ""}` : `${rest} min`;
  return hours ? `${minutes} minutes (${long})` : `${minutes} minutes`;
}

export const HOME_VENUE = "Allens Lane Art Center";
export const HOME_ADDRESS = "601 W. Allens Lane, Philadelphia, PA 19119";

export function venueFor(event: Pick<PublicEvent, "location">, session?: Pick<EventSession, "location">) {
  const name = session?.location ?? event.location ?? HOME_VENUE;
  const address = name.trim().toLowerCase() === HOME_VENUE.toLowerCase() ? HOME_ADDRESS : null;
  const query = encodeURIComponent(address ? `${name}, ${address}` : name);
  return {
    name,
    address,
    mapUrl: `https://www.google.com/maps/search/?api=1&query=${query}`,
    embedUrl: `https://maps.google.com/maps?q=${query}&z=15&output=embed`,
  };
}

/** Reading the clock lives outside components so renders stay pure. */
export function nowMs() {
  return Date.now();
}

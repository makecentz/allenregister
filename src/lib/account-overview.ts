import type { Program, Session } from "@/lib/portal-overview";

export type Registration = {
  id: string;
  status: string;
  price_cents: number;
  created_at: string;
  catalog_items: Program | null;
  participants: { first_name: string; last_name: string } | null;
};
export type WalletTicket = {
  id: string;
  status: string;
  ticket_types: {
    name: string;
    catalog_sessions: (Session & { ends_at: string | null }) | null;
  } | null;
};

export type HouseholdCalendar = { programs: Program[]; sessions: Session[] };

// A family may have multiple seats in the same session. Show one time slot,
// retaining every registration and ticket separately in the account lists.
export function householdCalendar(registrations: Registration[], tickets: WalletTicket[]): HouseholdCalendar {
  const programs = new Map<string, Program>();
  const sessions = new Map<string, Session>();
  for (const registration of registrations) {
    const item = registration.catalog_items;
    if (
      registration.status !== "confirmed" ||
      !item?.starts_on ||
      (item.item_type !== "class" && item.item_type !== "camp")
    )
      continue;
    const { id, title, item_type, starts_on, ends_on, location, metadata } = item;
    programs.set(id, {
      id,
      title,
      item_type,
      starts_on,
      ends_on,
      location,
      metadata: {
        instructor: metadata?.instructor,
        schedule_text: metadata?.schedule_text,
        time_text: metadata?.time_text,
      },
    });
  }
  for (const ticket of tickets) {
    const session = ticket.ticket_types?.catalog_sessions;
    if (
      !session?.starts_at ||
      !session.catalog_items ||
      (ticket.status !== "issued" && ticket.status !== "checked_in")
    )
      continue;
    const { id, starts_at, doors_open_at, location, catalog_items } = session;
    sessions.set(id, { id, starts_at, doors_open_at, location, catalog_items });
  }
  return { programs: [...programs.values()], sessions: [...sessions.values()] };
}

export type Reminder = { href: string; label: string };
export function accountReminders(
  registrations: { status: string }[],
  waitlist: { status: string }[],
  plans: { status: string }[],
): Reminder[] {
  const reminders: Reminder[] = [];
  if (plans.some((p) => p.status === "past_due"))
    reminders.push({ href: "#payment-plans", label: "Review a missed payment" });
  if (waitlist.some((w) => w.status === "offered"))
    reminders.push({ href: "#waitlists", label: "A waitlist spot is available" });
  if (registrations.some((r) => r.status === "draft"))
    reminders.push({ href: "#registrations", label: "Finish registration and pay tuition" });
  return reminders;
}

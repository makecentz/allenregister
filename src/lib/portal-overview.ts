import { eventTimeText } from "@/lib/event-times";

const local = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
export const centerDay = (iso: string) => local.format(new Date(iso));
export const dollars = (cents: number) =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 ? 2 : 0,
  });
export const displayDay = (
  key: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) => new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(key + "T12:00:00Z"));

export function shiftDay(key: string, offset: number) {
  const day = new Date(key + "T12:00:00Z");
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

export function weekFor(today: string, requested?: string) {
  const date =
    requested &&
    /^20\d\d-\d\d-\d\d$/.test(requested) &&
    Number.isFinite(Date.parse(requested)) &&
    shiftDay(requested, 0) === requested
      ? requested
      : today;
  const index = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(date, i - index));
  return { date, days };
}

export type DaySales = { date: string; cents: number };
export function recentSales(today: string, sales: { created_at: string; cents: number }[]): DaySales[] {
  const amounts = new Map<string, number>();
  for (const sale of sales) {
    const key = centerDay(sale.created_at);
    amounts.set(key, (amounts.get(key) ?? 0) + sale.cents);
  }
  return Array.from({ length: 28 }, (_, i) => {
    const date = shiftDay(today, i - 27);
    return { date, cents: amounts.get(date) ?? 0 };
  });
}

export type Program = {
  id: string;
  title: string;
  item_type: "class" | "camp" | "event";
  location: string | null;
  starts_on: string | null;
  ends_on: string | null;
  metadata: { schedule_text?: string; time_text?: string; instructor?: string } | null;
};
export type ScheduledItem = {
  day: string;
  title: string;
  time: string;
  location: string;
  leader: string;
  schedule: string;
  type: Program["item_type"];
  id: string;
  session?: string;
};
export type Session = {
  id: string;
  starts_at: string;
  doors_open_at: string | null;
  location: string | null;
  catalog_items: Pick<Program, "id" | "title" | "location"> & Partial<Program> | null;
};

// Events have session timestamps. Classes and camps use catalog dates.
// When the recurrence is unknown, show the start only instead of guessing dates.
function meetsOn(item: Program, day: string) {
  if (!item.starts_on || day < item.starts_on || day > (item.ends_on || item.starts_on)) return false;
  if (day === item.starts_on) return true;
  const weekday = new Date(day + "T12:00:00Z").getUTCDay();
  if (item.item_type === "camp") return weekday > 0 && weekday < 6;
  const text = item.metadata?.schedule_text || "";
  const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const range =
    /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s*(?:-|–|—|through|to)\s*(sun|mon|tue|wed|thu|fri|sat)/i.exec(text);
  if (range) {
    const from = names.indexOf(range[1].toLowerCase()),
      to = names.indexOf(range[2].toLowerCase());
    return (weekday - from + 7) % 7 <= (to - from + 7) % 7;
  }
  return new RegExp(
    `\\b${names[weekday]}(?:s|day|days|sday|sdays|nesday|nesdays|rsday|rsdays|urday|urdays)?\\b`,
    "i",
  ).test(text);
}

export function scheduleFor(days: string[], programs: Program[], sessions: Session[]) {
  const entries: ScheduledItem[] = [];
  for (const item of programs) {
    for (const day of days) {
      if (!meetsOn(item, day)) continue;
      entries.push({
        day,
        title: item.title,
        type: item.item_type,
        id: item.id,
        time: item.metadata?.time_text || (item.item_type === "camp" ? "Camp day" : "See class schedule"),
        leader: item.metadata?.instructor || "",
        location: item.location || "",
        schedule: item.metadata?.schedule_text || "",
      });
    }
  }
  for (const session of sessions) {
    const event = session.catalog_items;
    const day = centerDay(session.starts_at);
    if (!event || !days.includes(day)) continue;
    entries.push({
      day,
      title: event.title,
      type: "event",
      id: event.id,
      session: session.id,
      time: eventTimeText(session),
      leader: "Event",
      location: session.location || event.location || "",
      schedule: "",
    });
  }
  function minutes(value: string) {
    const clock = /(\d{1,2})(?::(\d{2}))?\s*([ap]m)?/i.exec(value);
    if (!clock) return 1440;
    const period = clock[3] || value.match(/[ap]m/i)?.[0];
    return (
      ((period ? Number(clock[1]) % 12 : Number(clock[1])) + (period?.toLowerCase() === "pm" ? 12 : 0)) * 60 +
      Number(clock[2] || 0)
    );
  }
  return entries.sort(
    (a, b) => a.day.localeCompare(b.day) || minutes(a.time) - minutes(b.time) || a.title.localeCompare(b.title),
  );
}

import { easternLocalToIso, isoToEasternLocal } from "@/lib/mailer/time";

/** Event times are always shown in Philadelphia time, wherever the server runs. */
const ZONE = "America/New_York";

export type EventTimes = {
  starts_at?: string | null;
  doors_open_at?: string | null;
  ends_at?: string | null;
};

const fullDate = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: ZONE,
});
const mediumDate = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: ZONE,
});
const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: ZONE,
});
const clock = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: ZONE,
});
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE });
const monthShort = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: ZONE,
});
const dayOfMonth = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  timeZone: ZONE,
});

/** "Doors 6:30 PM · Show 7:00 PM" (or just "7:00 PM" without a doors time). */
export function eventTimeText(times: EventTimes) {
  if (!times.starts_at) return "";
  const show = clock.format(new Date(times.starts_at));
  return times.doors_open_at
    ? `Doors ${clock.format(new Date(times.doors_open_at))} · Show ${show}`
    : show;
}

/** The end date, only when the event runs past the day it starts. */
export function eventEndDateText(times: EventTimes) {
  if (!times.starts_at || !times.ends_at) return null;
  const start = dayKey.format(new Date(times.starts_at));
  const end = dayKey.format(new Date(times.ends_at));
  return end > start ? shortDate.format(new Date(times.ends_at)) : null;
}

/**
 * One line for listings, tickets and emails, e.g.
 * "Sat, Dec 6, 2026 · Doors 6:30 PM · Show 7:00 PM".
 * `style: "full"` spells out the weekday and month.
 */
export function formatEventWhen(
  times: EventTimes,
  style: "full" | "medium" = "medium",
) {
  if (!times.starts_at) return "Date to be announced";
  const date = (style === "full" ? fullDate : mediumDate).format(
    new Date(times.starts_at),
  );
  const through = eventEndDateText(times);
  return [date + (through ? ` – ${through}` : ""), eventTimeText(times)]
    .filter(Boolean)
    .join(" · ");
}

export function eventDateBadge(startsAt?: string | null) {
  if (!startsAt) return { month: "TBD", day: "—" };
  const date = new Date(startsAt);
  return {
    month: monthShort.format(date).toUpperCase(),
    day: dayOfMonth.format(date),
  };
}

/** Form values for the admin event form, in Philadelphia time. */
export function eventFormValues(times: EventTimes) {
  const start = times.starts_at ? isoToEasternLocal(times.starts_at) : "";
  const doors = times.doors_open_at
    ? isoToEasternLocal(times.doors_open_at)
    : "";
  const end = times.ends_at ? isoToEasternLocal(times.ends_at) : "";
  const startDate = start.slice(0, 10);
  return {
    startDate,
    showTime: start.slice(11, 16),
    doorsTime: doors.slice(11, 16),
    // Same-day end times from older events are dropped; only a later end date is kept.
    endDate: end && end.slice(0, 10) > startDate ? end.slice(0, 10) : "",
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

/**
 * Turns the admin form's date/time fields into timestamps. Doors open on the
 * start date; the end date (optional) is stored as the end of that day.
 */
export function parseEventTimes(input: {
  startDate: string;
  showTime: string;
  doorsTime: string;
  endDate: string;
}) {
  const { startDate, showTime, doorsTime, endDate } = input;
  if (!DATE.test(startDate) || !TIME.test(showTime)) return null;
  if (doorsTime && !TIME.test(doorsTime)) return null;
  if (endDate && !DATE.test(endDate)) return null;
  const startsAt = easternLocalToIso(`${startDate}T${showTime}`);
  const doorsOpenAt = doorsTime
    ? easternLocalToIso(`${startDate}T${doorsTime}`)
    : null;
  if (!startsAt) return null;
  if (doorsOpenAt && doorsOpenAt > startsAt) return null;
  if (endDate && endDate < startDate) return null;
  const endsAt =
    endDate && endDate > startDate
      ? easternLocalToIso(`${endDate}T23:59`)
      : null;
  return {
    startsAt,
    doorsOpenAt,
    endsAt,
    startsOn: startDate,
    endsOn: endDate || null,
  };
}

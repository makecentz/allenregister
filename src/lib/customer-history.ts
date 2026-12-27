import { isMembershipActive } from "@/lib/membership-status";

// Joins what a customer did in the old system with what they did here, so the
// customer profile shows one history.

export type MembershipRecord = { status: string; expires_at: string; catalog_items: { title: string } | null };
export type MemberStanding = { state: "member" | "past" | "none"; plan: string | null; until: string | null };

/** Dates are YYYY-MM-DD. `today` is the date at the Center. */
export function memberStanding(
  records: MembershipRecord[],
  old: { membership_level: string | null; membership_expires_on: string | null } | null,
  today: string,
): MemberStanding {
  const terms = records.map((record) => ({
    active: isMembershipActive(record.status, record.expires_at),
    plan: record.catalog_items?.title ?? "Membership",
    until: record.expires_at.slice(0, 10),
  }));
  if (old?.membership_expires_on) {
    terms.push({
      active: old.membership_expires_on >= today,
      plan: old.membership_level ?? "Membership",
      until: old.membership_expires_on,
    });
  }
  // Current first, then the latest end date. Real records win a tie.
  const [best] = terms.sort((a, b) => Number(b.active) - Number(a.active) || b.until.localeCompare(a.until));
  return best ? { state: best.active ? "member" : "past", plan: best.plan, until: best.until } : { state: "none", plan: null, until: null };
}

export type RegistrationRecord = {
  id: string;
  participant_id: string;
  status: string;
  price_cents: number;
  aftercare: boolean;
  catalog_items: { title: string; image_path?: string | null; item_type: string; starts_on: string | null; ends_on: string | null } | null;
};
export type OldProgram = {
  old_registration_id: number;
  person_name: string;
  kind: string;
  title: string;
  session_name: string | null;
  starts_on: string | null;
  ends_on: string | null;
};
export type ClassEntry = {
  key: string;
  title: string;
  person: string;
  kind: "Camp" | "Class";
  session: string | null;
  starts_on: string | null;
  ends_on: string | null;
  status: string;
  price_cents: number | null;
  /** Paid here or taken in the old system, as opposed to unpaid or cancelled. */
  enrolled: boolean;
};

export function classHistory(
  registrations: RegistrationRecord[],
  oldPrograms: OldProgram[],
  people: Map<string, string>,
  today: string,
): ClassEntry[] {
  const statusOf = (endsOn: string | null) => (endsOn && endsOn < today ? "Completed" : "Enrolled");
  const entries: ClassEntry[] = [
    ...registrations.map((entry) => ({
      key: entry.id,
      title: `${entry.catalog_items?.title ?? "Program"}${entry.aftercare ? " + aftercare" : ""}`,
      person: people.get(entry.participant_id) ?? "—",
      kind: entry.catalog_items?.item_type === "camp" ? ("Camp" as const) : ("Class" as const),
      session: null,
      starts_on: entry.catalog_items?.starts_on ?? null,
      ends_on: entry.catalog_items?.ends_on ?? null,
      status: entry.status === "confirmed" ? statusOf(entry.catalog_items?.ends_on ?? null) : entry.status.replace("_", " "),
      price_cents: entry.price_cents,
      enrolled: entry.status === "confirmed",
    })),
    ...oldPrograms.map((entry) => ({
      key: `old-${entry.old_registration_id}`,
      title: entry.title,
      person: entry.person_name,
      kind: entry.kind === "camp" ? ("Camp" as const) : ("Class" as const),
      session: entry.session_name,
      starts_on: entry.starts_on,
      ends_on: entry.ends_on,
      status: (entry.ends_on ?? entry.starts_on ?? "") >= today ? "Enrolled" : "Completed",
      price_cents: null,
      enrolled: true,
    })),
  ];
  return entries.sort((a, b) => (b.starts_on ?? "").localeCompare(a.starts_on ?? ""));
}

/** Dollars as typed, such as "185", "$1,250.50" or "-20", in cents. Blank is null, anything else undefined. */
export function parseBalance(value: string): number | null | undefined {
  const cleaned = value.replace(/[$,\s]/g, "");
  if (cleaned === "") return null;
  if (!/^-?\d{1,9}(\.\d{1,2})?$/.test(cleaned)) return undefined;
  return Math.round(Number(cleaned) * 100);
}

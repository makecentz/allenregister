import type { SupabaseClient } from "@supabase/supabase-js";

// Scholarship reporting: who applied, who received an award, how much was
// awarded and used, and for what time frame. Used by /admin/reports/scholarships
// and its CSV download.

export const REPORT_STATUSES = ["all", "submitted", "approved", "declined", "withdrawn"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_DATE_FIELDS = [
  { value: "reviewed", label: "Date reviewed" },
  { value: "submitted", label: "Date applied" },
  { value: "period", label: "Award period" },
] as const;
export type ReportDateField = (typeof REPORT_DATE_FIELDS)[number]["value"];

export type ReportFilters = {
  from: string | null;
  to: string | null;
  status: ReportStatus;
  dateField: ReportDateField;
  program: string | null;
};

export type ReportStudent = { first_name?: string; last_name?: string; birth_date?: string };

export type ScholarshipReportRow = {
  id: string;
  account_id: string;
  family: string;
  email: string | null;
  phone: string | null;
  students: string[];
  program: string | null;
  status: string;
  requested_percent: number;
  household_size: number;
  annual_income_cents: number | null;
  award_type: string | null;
  awarded_cents: number;
  used_cents: number;
  period_start: string | null;
  period_end: string | null;
  valid_until: string | null;
  submitted_at: string;
  reviewed_at: string | null;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseReportFilters(params: Record<string, string | undefined>): ReportFilters {
  const date = (value: string | undefined) => (value && ISO_DATE.test(value) ? value : null);
  const status = (REPORT_STATUSES as readonly string[]).includes(params.status ?? "")
    ? (params.status as ReportStatus)
    : "approved";
  const dateField = REPORT_DATE_FIELDS.some((field) => field.value === params.dateField)
    ? (params.dateField as ReportDateField)
    : "reviewed";
  const program = params.program?.trim() || null;
  return { from: date(params.from), to: date(params.to), status, dateField, program };
}

export function reportQueryString(filters: ReportFilters) {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  params.set("status", filters.status);
  params.set("dateField", filters.dateField);
  if (filters.program) params.set("program", filters.program);
  return params.toString();
}

/** Philadelphia calendar day of a timestamp. */
export function easternDay(timestamp: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(
    new Date(timestamp),
  );
}

/** True when the row falls inside the date range for the chosen date field. */
export function inDateRange(row: ScholarshipReportRow, filters: ReportFilters) {
  if (!filters.from && !filters.to) return true;
  if (filters.dateField === "period") {
    // Overlap between the award period and the range.
    const start = row.period_start ?? row.period_end ?? row.valid_until;
    const end = row.period_end ?? row.valid_until ?? row.period_start;
    if (!start || !end) return false;
    return (!filters.to || start <= filters.to) && (!filters.from || end >= filters.from);
  }
  const stamp = filters.dateField === "submitted" ? row.submitted_at : row.reviewed_at;
  if (!stamp) return false;
  const day = easternDay(stamp);
  return (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to);
}

type CreditEntry = { account_id: string; amount_cents: number; kind: string; created_at: string };

/**
 * Credit awards land in the household's pooled account credit, so the amount
 * "used" is an estimate: credit spent at checkout since the family's first
 * scholarship credit, shared across that family's credit awards in order and
 * never more than each award.
 */
export function estimateCreditUse(
  awards: { id: string; account_id: string; awarded_cents: number; reviewed_at: string | null }[],
  entries: CreditEntry[],
) {
  const used = new Map<string, number>();
  const byAccount = new Map<string, typeof awards>();
  for (const award of awards) {
    const list = byAccount.get(award.account_id) ?? [];
    list.push(award);
    byAccount.set(award.account_id, list);
  }
  for (const [accountId, list] of byAccount) {
    list.sort((left, right) => (left.reviewed_at ?? "").localeCompare(right.reviewed_at ?? ""));
    const firstAward = list[0].reviewed_at ?? "";
    let spent = entries
      .filter(
        (entry) =>
          entry.account_id === accountId &&
          entry.kind === "checkout" &&
          entry.created_at >= firstAward,
      )
      .reduce((sum, entry) => sum - entry.amount_cents, 0);
    for (const award of list) {
      const share = Math.max(0, Math.min(award.awarded_cents, spent));
      used.set(award.id, share);
      spent -= share;
    }
  }
  return used;
}

type ScholarshipRecord = {
  id: string;
  account_id: string;
  status: string;
  program_interest: string | null;
  household_size: number;
  annual_income_cents: number | null;
  requested_percent: number;
  contact_email: string | null;
  guardian_names: string | null;
  guardian_phone: string | null;
  students: ReportStudent[] | null;
  award_type: string | null;
  award_budget_cents: number | null;
  used_cents: number;
  valid_until: string | null;
  period_start: string | null;
  period_end: string | null;
  reviewed_at: string | null;
  created_at: string;
  participants: { first_name?: string; last_name?: string } | null;
};

export async function loadScholarshipReport(supabase: SupabaseClient, filters: ReportFilters) {
  let query = supabase
    .from("scholarships")
    .select(
      "id,account_id,status,program_interest,household_size,annual_income_cents,requested_percent,contact_email,guardian_names,guardian_phone,students,award_type,award_budget_cents,used_cents,valid_until,period_start,period_end,reviewed_at,created_at,participants(first_name,last_name)",
    )
    .order("created_at", { ascending: false })
    .limit(5000);
  if (filters.status !== "all") query = query.eq("status", filters.status);
  if (filters.program) query = query.eq("program_interest", filters.program);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const records = (data ?? []) as unknown as ScholarshipRecord[];

  const accountIds = [...new Set(records.map((row) => row.account_id))];
  const [{ data: profiles }, { data: credit }] = accountIds.length
    ? await Promise.all([
        supabase.from("profiles").select("id,full_name").in("id", accountIds),
        supabase
          .from("account_credit_entries")
          .select("account_id,amount_cents,kind,created_at")
          .in("account_id", accountIds)
          .in("kind", ["checkout", "scholarship"]),
      ])
    : [{ data: [] }, { data: [] }];

  const creditAwards = records
    .filter((row) => row.status === "approved" && row.award_type === "credit")
    .map((row) => ({
      id: row.id,
      account_id: row.account_id,
      awarded_cents: row.award_budget_cents ?? 0,
      reviewed_at: row.reviewed_at,
    }));
  const creditUse = estimateCreditUse(creditAwards, (credit ?? []) as CreditEntry[]);

  const rows: ScholarshipReportRow[] = records.map((row) => {
    const students = (row.students ?? []).length
      ? (row.students ?? []).map((s) => `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim())
      : row.participants
        ? [`${row.participants.first_name ?? ""} ${row.participants.last_name ?? ""}`.trim()]
        : [];
    const approved = row.status === "approved";
    const awarded =
      !approved ? 0 : row.award_type === "credit" ? (row.award_budget_cents ?? 0) : row.used_cents;
    return {
      id: row.id,
      account_id: row.account_id,
      family:
        profiles?.find((profile) => profile.id === row.account_id)?.full_name ||
        row.guardian_names ||
        "Allens Lane family",
      email: row.contact_email,
      phone: row.guardian_phone,
      students,
      program: row.program_interest,
      status: row.status,
      requested_percent: row.requested_percent,
      household_size: row.household_size,
      annual_income_cents: row.annual_income_cents,
      award_type: row.award_type,
      // Percent awards (the older kind) count what was actually discounted.
      awarded_cents: awarded,
      used_cents: !approved
        ? 0
        : row.award_type === "credit"
          ? (creditUse.get(row.id) ?? 0)
          : row.used_cents,
      period_start: row.period_start,
      period_end: row.period_end,
      valid_until: row.valid_until,
      submitted_at: row.created_at,
      reviewed_at: row.reviewed_at,
    };
  });
  return rows.filter((row) => inDateRange(row, filters));
}

export function summarizeReport(rows: ScholarshipReportRow[]) {
  const approved = rows.filter((row) => row.status === "approved");
  const awarded = approved.reduce((sum, row) => sum + row.awarded_cents, 0);
  const used = approved.reduce((sum, row) => sum + row.used_cents, 0);
  const families = new Set(approved.map((row) => row.account_id)).size;
  const students = approved.reduce((sum, row) => sum + Math.max(row.students.length, 1), 0);
  const byMonth = new Map<string, { count: number; cents: number }>();
  for (const row of approved) {
    const month = easternDay(row.reviewed_at ?? row.submitted_at).slice(0, 7);
    const entry = byMonth.get(month) ?? { count: 0, cents: 0 };
    entry.count += 1;
    entry.cents += row.awarded_cents;
    byMonth.set(month, entry);
  }
  const byProgram = new Map<string, { count: number; cents: number }>();
  for (const row of approved) {
    const key = row.program || "Not specified";
    const entry = byProgram.get(key) ?? { count: 0, cents: 0 };
    entry.count += 1;
    entry.cents += row.awarded_cents;
    byProgram.set(key, entry);
  }
  return {
    applications: rows.length,
    approved: approved.length,
    families,
    students,
    awardedCents: awarded,
    usedCents: used,
    remainingCents: Math.max(0, awarded - used),
    byMonth: [...byMonth.entries()].sort(([a], [b]) => b.localeCompare(a)),
    byProgram: [...byProgram.entries()].sort(([, a], [, b]) => b.cents - a.cents),
  };
}

function csvValue(value: string | number | null | undefined) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export function scholarshipReportCsv(rows: ScholarshipReportRow[]) {
  const dollars = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2));
  return [
    [
      "Family",
      "Email",
      "Phone",
      "Students",
      "Program",
      "Status",
      "Requested",
      "Household size",
      "Annual income",
      "Award type",
      "Awarded",
      "Used",
      "Remaining",
      "Award period start",
      "Award period end",
      "Applied",
      "Reviewed",
      "Application ID",
    ].join(","),
    ...rows.map((row) =>
      [
        row.family,
        row.email,
        row.phone,
        row.students.join("; "),
        row.program,
        row.status,
        `${row.requested_percent}%`,
        row.household_size,
        dollars(row.annual_income_cents),
        row.award_type === "credit" ? "Account credit" : row.award_type === "percent" ? "Percent off tuition" : "",
        dollars(row.awarded_cents),
        dollars(row.used_cents),
        dollars(Math.max(0, row.awarded_cents - row.used_cents)),
        row.period_start ?? "",
        row.period_end ?? row.valid_until ?? "",
        easternDay(row.submitted_at),
        row.reviewed_at ? easternDay(row.reviewed_at) : "",
        row.id,
      ]
        .map(csvValue)
        .join(","),
    ),
  ].join("\n");
}

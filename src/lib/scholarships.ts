import type { SupabaseClient } from "@supabase/supabase-js";

export const INCOME_RANGES = [
  { value: "under_35k", label: "Under $35,000" },
  { value: "35k_60k", label: "$35,000 – $60,000" },
  { value: "60k_90k", label: "$60,000 – $90,000" },
  { value: "90k_plus", label: "Over $90,000" },
  { value: "prefer_not", label: "Prefer not to say" },
] as const;

export const REQUESTED_PERCENTS = [25, 50, 75, 100] as const;

export function incomeRangeLabel(value: string) {
  return INCOME_RANGES.find((range) => range.value === value)?.label ?? value;
}

export function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

// Returns the best scholarship percentage the account can use today, or null.
export async function activeScholarshipPercent(
  supabase: SupabaseClient,
  accountId: string,
) {
  const { data } = await supabase
    .from("scholarships")
    .select("award_percent,award_budget_cents,used_cents")
    .eq("account_id", accountId)
    .eq("status", "approved")
    .gte("valid_until", todayIsoDate())
    .order("award_percent", { ascending: false });
  const usable = (data ?? []).find(
    (award) => (award.award_budget_cents ?? 0) > award.used_cents,
  );
  return usable?.award_percent ?? null;
}

export function isoDateFromToday(days: number) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// The public scholarship application (/scholarships). The questions follow
// the Google Form Allens Lane used before.
// ---------------------------------------------------------------------------

export const SCHOLARSHIP_PROGRAMS = [
  "Summer camp",
  "Classes",
  "Summer camp and classes",
] as const;

export const SCHOLARSHIP_TYPES = [
  { percent: 50, label: "Partial scholarship (50% off)" },
  { percent: 100, label: "Full scholarship (100% off)" },
] as const;

export const PROOF_OF_INCOME_OPTIONS = [
  { value: "mail", label: "Mail in" },
  { value: "drop_off", label: "Drop off" },
] as const;

export const MAX_SCHOLARSHIP_STUDENTS = 4;

export function proofOfIncomeLabel(value: string | null | undefined) {
  return PROOF_OF_INCOME_OPTIONS.find((option) => option.value === value)?.label ?? "—";
}

export function scholarshipTypeLabel(percent: number) {
  return SCHOLARSHIP_TYPES.find((type) => type.percent === percent)?.label ?? `${percent}% off`;
}

/** Maps an annual income in cents to the income bands staff already use. */
export function incomeRangeForCents(cents: number) {
  if (cents < 3500000) return "under_35k";
  if (cents < 6000000) return "35k_60k";
  if (cents < 9000000) return "60k_90k";
  return "90k_plus";
}

/** "$45,000", "45000", "45,000.50" → cents; null when it is not a number. */
export function parseDollarsToCents(value: string) {
  const cleaned = value.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const cents = Math.round(Number(cleaned) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

export type ScholarshipStudent = {
  firstName: string;
  lastName: string;
  birthDate: string;
};

export type ScholarshipApplicationInput = {
  contactEmail: string;
  students: ScholarshipStudent[];
  guardianNames: string;
  guardianPhone: string;
  householdSize: number;
  annualIncomeCents: number;
  proofOfIncome: "mail" | "drop_off";
  requestedPercent: 50 | 100;
  programInterest: string;
  artStatement: string;
  circumstances: string;
  additionalNotes: string;
};

type Field = (name: string) => string;

/**
 * Reads and checks the application form. Returns the clean values, or the
 * first problem to show the family.
 */
export function parseScholarshipApplication(
  field: Field,
  studentProblem: (student: ScholarshipStudent) => string | null,
): { value: ScholarshipApplicationInput } | { error: string } {
  const students: ScholarshipStudent[] = [];
  for (let index = 0; index < MAX_SCHOLARSHIP_STUDENTS; index += 1) {
    const student = {
      firstName: field(`studentFirstName${index}`),
      lastName: field(`studentLastName${index}`),
      birthDate: field(`studentBirthDate${index}`),
    };
    const started = student.firstName || student.lastName || student.birthDate;
    if (!started) continue;
    const problem = studentProblem(student);
    if (problem) return { error: problem };
    students.push(student);
  }
  if (!students.length)
    return { error: "Enter the name and date of birth of at least one student." };

  const contactEmail = field("contactEmail");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail) || contactEmail.length > 320)
    return { error: "Enter a valid email address." };
  const guardianNames = field("guardianNames");
  if (guardianNames.length < 2 || guardianNames.length > 200)
    return { error: "Enter the parent or guardian name(s)." };
  const guardianPhone = field("guardianPhone");
  if ((guardianPhone.match(/\d/g) ?? []).length < 7 || guardianPhone.length > 40)
    return { error: "Enter a phone number where we can reach you." };
  const householdSize = Number(field("householdSize"));
  if (!Number.isInteger(householdSize) || householdSize < 1 || householdSize > 20)
    return { error: "Enter the number of people in your household (1 to 20)." };
  const annualIncomeCents = parseDollarsToCents(field("annualIncome"));
  if (annualIncomeCents === null || annualIncomeCents > 100000000000)
    return { error: "Enter your annual household income before taxes, in dollars." };
  const proofOfIncome = field("proofOfIncome");
  if (proofOfIncome !== "mail" && proofOfIncome !== "drop_off")
    return { error: "Choose how you will get proof of income to us." };
  const requestedPercent = Number(field("requestedPercent"));
  if (requestedPercent !== 50 && requestedPercent !== 100)
    return { error: "Choose a partial or full scholarship." };
  const programInterest = field("programInterest");
  if (!(SCHOLARSHIP_PROGRAMS as readonly string[]).includes(programInterest))
    return { error: "Choose the program you are applying for." };
  const artStatement = field("artStatement");
  if (artStatement.length < 20 || artStatement.length > 2000)
    return { error: "Please write a few sentences (at least 20 characters) for the art interest statement." };
  const circumstances = field("circumstances");
  const additionalNotes = field("additionalNotes");
  if (circumstances.length > 2000 || additionalNotes.length > 2000)
    return { error: "Please keep each answer under 2,000 characters." };

  return {
    value: {
      contactEmail,
      students,
      guardianNames,
      guardianPhone,
      householdSize,
      annualIncomeCents,
      proofOfIncome,
      requestedPercent,
      programInterest,
      artStatement,
      circumstances,
      additionalNotes,
    },
  };
}

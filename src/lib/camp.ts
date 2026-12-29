// Shared pieces of the summer camp registration form. Pure functions only, so
// they can run in the browser, in server actions and in unit tests.

export type YesNo = "" | "yes" | "no";

export type CamperDetails = {
  ageGroup: string;
  gender: string;
  completedSchoolYear: YesNo;
  gradeCompleted: string;
  pottyTrained: YesNo;
  allergies: string;
  requiresMedication: YesNo;
  medicationName: string;
  medicationDosage: string;
  medicationFrequency: string;
  medicationInstructions: string;
  physicianName: string;
  physicianPhone: string;
  medicalNotes: string;
  guardianName: string;
  guardianPhone: string;
  guardianEmail: string;
  emergencyName: string;
  emergencyRelationship: string;
  emergencyPhone: string;
  authorizedPickups: string;
  friendRequests: string;
  behavioralNotes: string;
  photoPermission: YesNo;
};

export const EMPTY_CAMPER_DETAILS: CamperDetails = {
  ageGroup: "",
  gender: "",
  completedSchoolYear: "",
  gradeCompleted: "",
  pottyTrained: "",
  allergies: "",
  requiresMedication: "",
  medicationName: "",
  medicationDosage: "",
  medicationFrequency: "",
  medicationInstructions: "",
  physicianName: "",
  physicianPhone: "",
  medicalNotes: "",
  guardianName: "",
  guardianPhone: "",
  guardianEmail: "",
  emergencyName: "",
  emergencyRelationship: "",
  emergencyPhone: "",
  authorizedPickups: "",
  friendRequests: "",
  behavioralNotes: "",
  photoPermission: "",
};

// Campers must be 5 to 12 years old on the first day of their camp week.
export const CAMP_MIN_AGE = 5;
export const CAMP_MAX_AGE = 12;

// Camp groups children by age for rosters.
export const CAMP_AGE_GROUPS = ["5-6", "7-8", "9-10", "11-12"];

// Campers each age group can hold in one week. The database enforces this;
// keep camp_group_capacity() the same.
export const CAMP_GROUP_CAPACITY = 15;

export const GENDERS = ["Girl", "Boy", "Non-binary", "Prefer not to say"];

// Last full grade the camper finished (K through 6th).
export const GRADES_COMPLETED = [
  "Kindergarten",
  "1st grade",
  "2nd grade",
  "3rd grade",
  "4th grade",
  "5th grade",
  "6th grade",
];

// Documents families upload with the camp form, like a school enrollment
// packet. Required ones must be on file for the camper before they can
// register; once uploaded they carry over to the next registration.
export const CAMPER_DOCUMENT_KINDS = [
  { kind: "immunization_record", label: "Immunization record", required: true },
  { kind: "health_form", label: "Physical exam / health form (signed by a doctor)", required: true },
  { kind: "proof_of_age", label: "Proof of age (birth certificate or passport)", required: false },
] as const;

export type CamperDocumentKind = (typeof CAMPER_DOCUMENT_KINDS)[number]["kind"];

export const CAMPER_DOCUMENT_BUCKET = "camper-documents";
export const CAMPER_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const CAMPER_DOCUMENT_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];

export function isCamperDocumentKind(kind: string): kind is CamperDocumentKind {
  return CAMPER_DOCUMENT_KINDS.some((entry) => entry.kind === kind);
}

// Families upload into a folder named after their account; the file name
// starts with a random id so uploads never collide.
export function camperDocumentPathOk(path: string, accountId: string) {
  const prefix = `${accountId}/`;
  return (
    path.startsWith(prefix) &&
    /^[0-9a-f-]{36}--[^/]{1,130}$/.test(path.slice(prefix.length))
  );
}

export function camperDocumentDisplayName(path: string) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const cut = name.indexOf("--");
  return cut >= 0 ? name.slice(cut + 2) : name;
}

// Required documents the camper still needs, given the kinds already on file.
export function missingCamperDocuments(kindsOnFile: Iterable<string>) {
  const have = new Set(kindsOnFile);
  return CAMPER_DOCUMENT_KINDS.filter((entry) => entry.required && !have.has(entry.kind));
}

export type CamperProfileRow = {
  participant_id: string;
  age_group: string | null;
  gender: string | null;
  completed_school_year: boolean | null;
  grade_completed: string | null;
  potty_trained: boolean | null;
  allergies: string | null;
  requires_medication: boolean | null;
  medication_name: string | null;
  medication_dosage: string | null;
  medication_frequency: string | null;
  medication_instructions: string | null;
  physician_name: string | null;
  physician_phone: string | null;
  medical_notes: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_email: string | null;
  emergency_name: string | null;
  emergency_relationship: string | null;
  emergency_phone: string | null;
  authorized_pickups: string | null;
  friend_requests: string | null;
  behavioral_notes: string | null;
  photo_permission: boolean | null;
};

export const CAMPER_PROFILE_COLUMNS =
  "participant_id,age_group,gender,completed_school_year,grade_completed,potty_trained,allergies,requires_medication,medication_name,medication_dosage,medication_frequency,medication_instructions,physician_name,physician_phone,medical_notes,guardian_name,guardian_phone,guardian_email,emergency_name,emergency_relationship,emergency_phone,authorized_pickups,friend_requests,behavioral_notes,photo_permission";

const yesNo = (value: boolean | null): YesNo => (value === null ? "" : value ? "yes" : "no");

export function camperDetailsFromRow(row: CamperProfileRow): CamperDetails {
  return {
    ageGroup: row.age_group ?? "",
    gender: row.gender ?? "",
    completedSchoolYear: yesNo(row.completed_school_year),
    gradeCompleted: row.grade_completed ?? "",
    pottyTrained: yesNo(row.potty_trained),
    allergies: row.allergies ?? "",
    requiresMedication: yesNo(row.requires_medication),
    medicationName: row.medication_name ?? "",
    medicationDosage: row.medication_dosage ?? "",
    medicationFrequency: row.medication_frequency ?? "",
    medicationInstructions: row.medication_instructions ?? "",
    physicianName: row.physician_name ?? "",
    physicianPhone: row.physician_phone ?? "",
    medicalNotes: row.medical_notes ?? "",
    guardianName: row.guardian_name ?? "",
    guardianPhone: row.guardian_phone ?? "",
    guardianEmail: row.guardian_email ?? "",
    emergencyName: row.emergency_name ?? "",
    emergencyRelationship: row.emergency_relationship ?? "",
    emergencyPhone: row.emergency_phone ?? "",
    authorizedPickups: row.authorized_pickups ?? "",
    friendRequests: row.friend_requests ?? "",
    behavioralNotes: row.behavioral_notes ?? "",
    photoPermission: yesNo(row.photo_permission),
  };
}

/** Reads the answers from a submitted form whose inputs use the CamperDetails names. */
export function camperDetailsFromForm(formData: FormData): CamperDetails {
  const text = (key: string) => String(formData.get(key) ?? "").trim();
  const choice = (key: string): YesNo => {
    const answer = text(key);
    return answer === "yes" || answer === "no" ? answer : "";
  };
  return {
    ...(Object.fromEntries(Object.keys(EMPTY_CAMPER_DETAILS).map((key) => [key, text(key)])) as CamperDetails),
    completedSchoolYear: choice("completedSchoolYear"),
    pottyTrained: choice("pottyTrained"),
    requiresMedication: choice("requiresMedication"),
    photoPermission: choice("photoPermission"),
  };
}

export function camperDetailsToRow(details: CamperDetails) {
  const blank = (value: string) => value.trim() || null;
  const medicated = details.requiresMedication === "yes";
  return {
    age_group: blank(details.ageGroup),
    gender: blank(details.gender),
    completed_school_year: details.completedSchoolYear === "" ? null : details.completedSchoolYear === "yes",
    grade_completed: blank(details.gradeCompleted),
    potty_trained: details.pottyTrained === "" ? null : details.pottyTrained === "yes",
    allergies: blank(details.allergies),
    requires_medication: details.requiresMedication === "" ? null : medicated,
    medication_name: medicated ? blank(details.medicationName) : null,
    medication_dosage: medicated ? blank(details.medicationDosage) : null,
    medication_frequency: medicated ? blank(details.medicationFrequency) : null,
    medication_instructions: medicated ? blank(details.medicationInstructions) : null,
    // The old free-text medications answer is replaced by the fields above.
    medications: null,
    physician_name: blank(details.physicianName),
    physician_phone: blank(details.physicianPhone),
    medical_notes: blank(details.medicalNotes),
    guardian_name: blank(details.guardianName),
    guardian_phone: blank(details.guardianPhone),
    guardian_email: blank(details.guardianEmail.toLowerCase()),
    emergency_name: blank(details.emergencyName),
    emergency_relationship: blank(details.emergencyRelationship),
    emergency_phone: blank(details.emergencyPhone),
    authorized_pickups: blank(details.authorizedPickups),
    friend_requests: blank(details.friendRequests),
    behavioral_notes: blank(details.behavioralNotes),
    photo_permission: details.photoPermission === "" ? null : details.photoPermission === "yes",
  };
}

function digits(phone: string) {
  return phone.replace(/\D/g, "");
}

function phoneOk(phone: string) {
  const count = digits(phone).length;
  return count >= 10 && count <= 15 && phone.trim().length <= 40;
}

// Returns the first problem with the camper details, or null when they can
// be saved.
export function camperDetailsProblem(details: CamperDetails) {
  if (!CAMP_AGE_GROUPS.includes(details.ageGroup)) return "Select the camper's age group.";
  if (!details.gender.trim()) return "Choose the camper's gender.";
  if (!details.completedSchoolYear)
    return "Tell us whether the camper has completed one full year of school.";
  if (details.completedSchoolYear !== "yes")
    return "Campers must have completed at least one full year of school.";
  if (!GRADES_COMPLETED.includes(details.gradeCompleted))
    return "Choose the grade the camper has completed (Kindergarten through 6th grade).";
  if (!details.pottyTrained) return "Tell us whether the camper is fully potty trained.";
  if (details.pottyTrained !== "yes") return "Campers must be fully potty trained.";

  if (!details.guardianName.trim() || !details.guardianPhone.trim())
    return "Enter the primary guardian's name and mobile phone number.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.guardianEmail.trim()) || details.guardianEmail.length > 254)
    return "Enter a valid email address for the primary guardian.";
  if (!details.emergencyName.trim() || !details.emergencyPhone.trim())
    return "Enter an emergency contact's name and phone number.";
  for (const phone of [details.guardianPhone, details.emergencyPhone])
    if (!phoneOk(phone)) return "Enter phone numbers with an area code, like 215-555-0123.";
  if (
    details.guardianName.trim().toLowerCase() === details.emergencyName.trim().toLowerCase() ||
    digits(details.guardianPhone) === digits(details.emergencyPhone)
  )
    return "The emergency contact must be someone other than the primary guardian, with a different phone number.";
  if (!details.authorizedPickups.trim())
    return "List everyone allowed to pick up the camper (include yourself).";

  if (!details.emergencyRelationship.trim())
    return "Enter the emergency contact's relationship to the camper.";
  if (!details.photoPermission)
    return "Choose whether Allens Lane may share photos of your camper.";

  if (!details.allergies.trim()) return "List the camper's allergies, or write N/A.";
  if (!details.medicalNotes.trim())
    return "List any medical conditions or health concerns, or write N/A.";
  if (!details.requiresMedication)
    return "Tell us whether the camper will need medication during camp.";
  if (
    details.requiresMedication === "yes" &&
    (!details.medicationName.trim() || !details.medicationDosage.trim() || !details.medicationFrequency.trim())
  )
    return "Enter the medication name, dosage and when it's given.";
  if (!details.physicianName.trim() || !details.physicianPhone.trim())
    return "Enter the camper's doctor's name and phone number.";
  if (!phoneOk(details.physicianPhone))
    return "Enter phone numbers with an area code, like 215-555-0123.";

  const limits: [keyof CamperDetails, number, string][] = [
    ["gender", 40, "Gender"],
    ["gradeCompleted", 40, "Grade"],
    ["allergies", 2000, "Allergies"],
    ["medicationName", 200, "Medication name"],
    ["medicationDosage", 200, "Dosage"],
    ["medicationFrequency", 200, "Frequency"],
    ["medicationInstructions", 2000, "Administration instructions"],
    ["physicianName", 200, "Doctor's name"],
    ["medicalNotes", 4000, "Medical notes"],
    ["guardianName", 200, "Guardian name"],
    ["emergencyName", 200, "Emergency contact name"],
    ["emergencyRelationship", 100, "Relationship"],
    ["authorizedPickups", 2000, "Authorized pickups"],
    ["friendRequests", 500, "Friend requests"],
    ["behavioralNotes", 2000, "Behavioral notes"],
  ];
  for (const [key, max, label] of limits) {
    const value = details[key];
    if (typeof value === "string" && value.length > max)
      return `${label} must be ${max} characters or fewer.`;
  }
  return null;
}

// Checks the camper is 5–12 on the first day of each chosen week.
export function campAgeProblem(
  birthDate: string | null,
  weeks: { title: string; starts_on: string | null }[],
) {
  if (!birthDate) return "Add the camper's date of birth in your account before registering.";
  for (const week of weeks) {
    if (!week.starts_on) continue;
    const age = ageOn(birthDate, week.starts_on);
    if (age === null) continue;
    if (age < CAMP_MIN_AGE || age > CAMP_MAX_AGE)
      return `Campers must be ${CAMP_MIN_AGE} to ${CAMP_MAX_AGE} years old when camp starts. This camper will be ${age} on the first day of ${week.title}.`;
  }
  return null;
}

export function aftercarePriceCents(metadata: Record<string, unknown> | null) {
  const value = metadata?.aftercare_price_cents;
  return typeof value === "number" && value > 0 ? Math.round(value) : 0;
}

export function campWeekLabel(item: {
  title: string;
  starts_on: string | null;
  ends_on: string | null;
  metadata: Record<string, unknown> | null;
}) {
  const schedule =
    typeof item.metadata?.schedule_text === "string" && item.metadata.schedule_text
      ? item.metadata.schedule_text
      : formatDateRange(item.starts_on, item.ends_on);
  return schedule ? `${item.title} · ${schedule}` : item.title;
}

export function formatDateRange(start: string | null, end: string | null) {
  const format = (value: string) =>
    new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));
  if (start && end) return start === end ? format(start) : `${format(start)} – ${format(end)}`;
  return start ? format(start) : end ? format(end) : "";
}

// Age in whole years on a given date (YYYY-MM-DD strings).
export function ageOn(birthDate: string | null, onDate: string) {
  if (!birthDate) return null;
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [y, m, d] = onDate.split("-").map(Number);
  if (!by || !y) return null;
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

export type CampYear = {
  id: string;
  year: number;
  title: string;
  page_title: string | null;
  page_subtitle: string | null;
  status: string;
  short_description: string | null;
  description: string | null;
  image_path: string | null;
  location: string | null;
  camp_day_text: string | null;
  beforecare_text: string | null;
  aftercare_text: string | null;
  registration_open?: boolean;
};

export const CAMP_REGISTRATION_CLOSED = "Summer camp registration is not open right now.";

// Staff turn registration off per camp year. Weeks without a camp year, and
// databases that don't have the switch yet, stay open.
export function campRegistrationOpen(year: { registration_open?: boolean } | null | undefined) {
  return year?.registration_open !== false;
}

export const CAMP_YEAR_COLUMNS =
  "id,year,title,page_title,page_subtitle,status,short_description,description,image_path,location,camp_day_text,beforecare_text,aftercare_text";

// The camp year the public camp page shows: the soonest published summer
// still ahead (from September on, that means next summer), or else the most
// recent one.
export function currentCampYear<T extends { year: number; status: string }>(years: T[], today = new Date()) {
  const [month, year] = new Intl.DateTimeFormat("en-US", { month: "numeric", year: "numeric", timeZone: "America/New_York" })
    .format(today)
    .split("/")
    .map(Number);
  const thisYear = month >= 9 ? year + 1 : year;
  const published = years.filter((entry) => entry.status === "published").sort((a, b) => a.year - b.year);
  return published.find((entry) => entry.year >= thisYear) ?? published.at(-1) ?? null;
}

export const DEFAULT_CAMP_PAGE_TITLE = "Make summer more creative.";
export const DEFAULT_CAMP_PAGE_SUBTITLE =
  "Allens Lane Summer Art Camp is a creative experience for campers ages 5–12, with fresh workshops, mediums, and themes each week.";

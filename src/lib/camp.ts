// Shared pieces of the summer camp registration form. Pure functions only, so
// they can run in the browser, in server actions and in unit tests.

export type CamperDetails = {
  schoolGrade: string;
  tshirtSize: string;
  allergies: string;
  medications: string;
  medicalNotes: string;
  guardianName: string;
  guardianPhone: string;
  emergencyName: string;
  emergencyRelationship: string;
  emergencyPhone: string;
  authorizedPickups: string;
  photoPermission: boolean;
};

export const EMPTY_CAMPER_DETAILS: CamperDetails = {
  schoolGrade: "",
  tshirtSize: "",
  allergies: "",
  medications: "",
  medicalNotes: "",
  guardianName: "",
  guardianPhone: "",
  emergencyName: "",
  emergencyRelationship: "",
  emergencyPhone: "",
  authorizedPickups: "",
  photoPermission: false,
};

export const SCHOOL_GRADES = [
  "Pre-K",
  "Kindergarten",
  "1st grade",
  "2nd grade",
  "3rd grade",
  "4th grade",
  "5th grade",
  "6th grade",
  "7th grade",
  "8th grade",
];

export const TSHIRT_SIZES = [
  "Youth XS",
  "Youth S",
  "Youth M",
  "Youth L",
  "Youth XL",
  "Adult S",
  "Adult M",
  "Adult L",
];

export type CamperProfileRow = {
  participant_id: string;
  school_grade: string | null;
  tshirt_size: string | null;
  allergies: string | null;
  medications: string | null;
  medical_notes: string | null;
  guardian_name: string;
  guardian_phone: string;
  emergency_name: string;
  emergency_relationship: string | null;
  emergency_phone: string;
  authorized_pickups: string | null;
  photo_permission: boolean;
};

export function camperDetailsFromRow(row: CamperProfileRow): CamperDetails {
  return {
    schoolGrade: row.school_grade ?? "",
    tshirtSize: row.tshirt_size ?? "",
    allergies: row.allergies ?? "",
    medications: row.medications ?? "",
    medicalNotes: row.medical_notes ?? "",
    guardianName: row.guardian_name,
    guardianPhone: row.guardian_phone,
    emergencyName: row.emergency_name,
    emergencyRelationship: row.emergency_relationship ?? "",
    emergencyPhone: row.emergency_phone,
    authorizedPickups: row.authorized_pickups ?? "",
    photoPermission: row.photo_permission,
  };
}

export function camperDetailsToRow(details: CamperDetails) {
  const blank = (value: string) => value.trim() || null;
  return {
    school_grade: blank(details.schoolGrade),
    tshirt_size: blank(details.tshirtSize),
    allergies: blank(details.allergies),
    medications: blank(details.medications),
    medical_notes: blank(details.medicalNotes),
    guardian_name: details.guardianName.trim(),
    guardian_phone: details.guardianPhone.trim(),
    emergency_name: details.emergencyName.trim(),
    emergency_relationship: blank(details.emergencyRelationship),
    emergency_phone: details.emergencyPhone.trim(),
    authorized_pickups: blank(details.authorizedPickups),
    photo_permission: details.photoPermission,
  };
}

function digits(phone: string) {
  return phone.replace(/\D/g, "");
}

// Returns the first problem with the camper details, or null when they can
// be saved.
export function camperDetailsProblem(details: CamperDetails) {
  if (!details.guardianName.trim() || !details.guardianPhone.trim())
    return "Enter the parent or guardian's name and phone number.";
  if (!details.emergencyName.trim() || !details.emergencyPhone.trim())
    return "Enter an emergency contact's name and phone number.";
  for (const phone of [details.guardianPhone, details.emergencyPhone]) {
    const count = digits(phone).length;
    if (count < 10 || count > 15 || phone.trim().length > 40)
      return "Enter phone numbers with an area code, like 215-555-0123.";
  }
  if (
    digits(details.guardianPhone) === digits(details.emergencyPhone) &&
    details.guardianName.trim().toLowerCase() ===
      details.emergencyName.trim().toLowerCase()
  )
    return "Please give an emergency contact other than the parent or guardian.";
  const limits: [keyof CamperDetails, number, string][] = [
    ["schoolGrade", 40, "Grade"],
    ["tshirtSize", 20, "T-shirt size"],
    ["allergies", 2000, "Allergies"],
    ["medications", 2000, "Medications"],
    ["medicalNotes", 4000, "Medical notes"],
    ["guardianName", 200, "Parent or guardian name"],
    ["emergencyName", 200, "Emergency contact name"],
    ["emergencyRelationship", 100, "Relationship"],
    ["authorizedPickups", 2000, "Authorized pickups"],
  ];
  for (const [key, max, label] of limits) {
    const value = details[key];
    if (typeof value === "string" && value.length > max)
      return `${label} must be ${max} characters or fewer.`;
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

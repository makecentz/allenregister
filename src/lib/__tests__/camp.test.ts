import { describe, expect, it } from "vitest";
import {
  EMPTY_CAMPER_DETAILS,
  aftercarePriceCents,
  ageOn,
  campAgeProblem,
  camperDetailsProblem,
  camperDetailsFromForm,
  camperDetailsFromRow,
  camperDetailsToRow,
  camperDocumentPathOk,
  currentCampYear,
  missingCamperDocuments,
  formatDateRange,
} from "@/lib/camp";

const complete = {
  ...EMPTY_CAMPER_DETAILS,
  ageGroup: "5-6",
  gender: "Girl",
  completedSchoolYear: "yes" as const,
  gradeCompleted: "Kindergarten",
  pottyTrained: "yes" as const,
  allergies: "N/A",
  medicalNotes: "N/A",
  photoPermission: "no" as const,
  requiresMedication: "no" as const,
  physicianName: "Dr. Kim",
  physicianPhone: "215-555-0123",
  guardianName: "Pat Rivera",
  guardianPhone: "215-555-0101",
  guardianEmail: "pat@example.com",
  emergencyName: "Lee Rivera",
  emergencyPhone: "(215) 555-0199",
  emergencyRelationship: "Aunt",
  authorizedPickups: "Pat Rivera (parent), Lee Rivera (aunt)",
};

describe("camperDetailsProblem", () => {
  it("accepts a complete form", () => {
    expect(camperDetailsProblem(complete)).toBeNull();
  });
  it("requires guardian and emergency contacts", () => {
    expect(camperDetailsProblem({ ...complete, guardianPhone: "" })).toMatch(/guardian/);
    expect(camperDetailsProblem({ ...complete, emergencyName: " " })).toMatch(/emergency/);
  });
  it("requires phone numbers with an area code", () => {
    expect(camperDetailsProblem({ ...complete, emergencyPhone: "555-0199" })).toMatch(/area code/);
  });
  it("wants an emergency contact other than the guardian", () => {
    expect(camperDetailsProblem({ ...complete, emergencyName: "pat rivera" })).toMatch(/other than/);
    expect(camperDetailsProblem({ ...complete, emergencyPhone: "2155550101" })).toMatch(/other than/);
  });
  it("requires the eligibility answers", () => {
    expect(camperDetailsProblem({ ...complete, gender: "" })).toMatch(/gender/);
    expect(camperDetailsProblem({ ...complete, ageGroup: "" })).toMatch(/age group/);
    expect(camperDetailsProblem({ ...complete, ageGroup: "13-14" })).toMatch(/age group/);
    expect(camperDetailsProblem({ ...complete, completedSchoolYear: "" })).toMatch(/full year/);
    expect(camperDetailsProblem({ ...complete, completedSchoolYear: "no" })).toMatch(/must have completed/);
    expect(camperDetailsProblem({ ...complete, gradeCompleted: "Pre-K" })).toMatch(/grade/);
    expect(camperDetailsProblem({ ...complete, pottyTrained: "no" })).toMatch(/potty/);
  });
  it("requires guardian email, pickups, allergies and a doctor", () => {
    expect(camperDetailsProblem({ ...complete, guardianEmail: "pat" })).toMatch(/email/);
    expect(camperDetailsProblem({ ...complete, authorizedPickups: "" })).toMatch(/pick up/);
    expect(camperDetailsProblem({ ...complete, allergies: "" })).toMatch(/N\/A/);
    expect(camperDetailsProblem({ ...complete, medicalNotes: " " })).toMatch(/N\/A/);
    expect(camperDetailsProblem({ ...complete, emergencyRelationship: "" })).toMatch(/relationship/);
    expect(camperDetailsProblem({ ...complete, photoPermission: "" })).toMatch(/photos/);
    expect(camperDetailsProblem({ ...complete, physicianPhone: "" })).toMatch(/doctor/);
  });
  it("requires medication details when medication is needed", () => {
    expect(camperDetailsProblem({ ...complete, requiresMedication: "" })).toMatch(/medication/);
    const medicated = { ...complete, requiresMedication: "yes" as const, medicationName: "Albuterol" };
    expect(camperDetailsProblem(medicated)).toMatch(/dosage/);
    expect(
      camperDetailsProblem({ ...medicated, medicationDosage: "2 puffs", medicationFrequency: "As needed" }),
    ).toBeNull();
  });
  it("limits long answers", () => {
    expect(camperDetailsProblem({ ...complete, allergies: "x".repeat(2001) })).toMatch(/Allergies/);
  });
});

describe("camperDetailsToRow", () => {
  it("stores blank optional answers as null", () => {
    const row = camperDetailsToRow({ ...complete, allergies: "  " });
    expect(row.allergies).toBeNull();
    expect(row.guardian_phone).toBe("215-555-0101");
    expect(row.potty_trained).toBe(true);
    expect(row.photo_permission).toBe(false);
    expect(camperDetailsToRow({ ...complete, photoPermission: "yes" }).photo_permission).toBe(true);
  });
  it("round-trips unanswered questions as unanswered", () => {
    const row = camperDetailsToRow(camperDetailsFromForm(new FormData()));
    expect(row).toMatchObject({ guardian_name: null, emergency_phone: null, photo_permission: null, requires_medication: null });
    expect(camperDetailsFromRow({ participant_id: "x", ...row })).toEqual(EMPTY_CAMPER_DETAILS);
  });
  it("drops medication details when none is needed", () => {
    const row = camperDetailsToRow({ ...complete, requiresMedication: "no", medicationName: "Old" });
    expect(row.requires_medication).toBe(false);
    expect(row.medication_name).toBeNull();
  });
});

describe("camp eligibility and documents", () => {
  const weeks = [{ title: "Week 1", starts_on: "2027-06-21" }];
  it("needs campers to be 5 to 12 when camp starts", () => {
    expect(campAgeProblem("2022-06-21", weeks)).toBeNull();
    expect(campAgeProblem("2022-06-22", weeks)).toMatch(/will be 4/);
    expect(campAgeProblem("2014-06-22", weeks)).toBeNull();
    expect(campAgeProblem("2014-06-21", weeks)).toMatch(/will be 13/);
    expect(campAgeProblem(null, weeks)).toMatch(/date of birth/);
  });
  it("lists required documents not yet on file", () => {
    expect(missingCamperDocuments([]).map((entry) => entry.kind)).toEqual(["immunization_record", "health_form"]);
    expect(missingCamperDocuments(["immunization_record", "health_form"])).toEqual([]);
  });
  it("only accepts uploads in the family's own folder", () => {
    const account = "00000000-0000-0000-0000-00000000000a";
    const file = "11111111-2222-3333-4444-555555555555--shots.pdf";
    expect(camperDocumentPathOk(`${account}/${file}`, account)).toBe(true);
    expect(camperDocumentPathOk(`00000000-0000-0000-0000-00000000000b/${file}`, account)).toBe(false);
    expect(camperDocumentPathOk(`${account}/../x/${file}`, account)).toBe(false);
  });
});

describe("camp helpers", () => {
  it("reads the aftercare fee from camp metadata", () => {
    expect(aftercarePriceCents({ aftercare_price_cents: 7500 })).toBe(7500);
    expect(aftercarePriceCents({ aftercare_price_cents: 0 })).toBe(0);
    expect(aftercarePriceCents(null)).toBe(0);
  });
  it("works out a camper's age on the first day of camp", () => {
    expect(ageOn("2018-06-20", "2026-06-15")).toBe(7);
    expect(ageOn("2018-06-15", "2026-06-15")).toBe(8);
    expect(ageOn(null, "2026-06-15")).toBeNull();
  });
  it("formats camp week dates", () => {
    expect(formatDateRange("2026-06-15", "2026-06-19")).toBe("Jun 15 – Jun 19");
    expect(formatDateRange(null, null)).toBe("");
  });
});

describe("currentCampYear", () => {
  const years = [
    { year: 2026, status: "published" },
    { year: 2027, status: "published" },
    { year: 2028, status: "draft" },
  ];
  it("shows the soonest published year that hasn't passed", () => {
    expect(currentCampYear(years, new Date("2026-12-16T12:00:00Z"))?.year).toBe(2027);
  });
  it("falls back to the latest published year", () => {
    expect(currentCampYear(years, new Date("2029-01-10T12:00:00Z"))?.year).toBe(2027);
    expect(currentCampYear([], new Date())).toBeNull();
  });
});

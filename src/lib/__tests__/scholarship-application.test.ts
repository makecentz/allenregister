import { describe, expect, it } from "vitest";
import { participantProblem } from "@/lib/participant-validation";
import {
  INCOME_RANGES,
  incomeRangeForCents,
  parseDollarsToCents,
  parseScholarshipApplication,
} from "@/lib/scholarships";
import { estimateCreditUse, inDateRange, parseReportFilters, type ScholarshipReportRow } from "@/lib/scholarship-report";

const complete: Record<string, string> = {
  studentFirstName0: "Ada",
  studentLastName0: "Lee",
  studentBirthDate0: "2016-05-02",
  contactEmail: "pat@example.com",
  guardianNames: "Pat Lee",
  guardianPhone: "(215) 555-0100",
  householdSize: "4",
  annualIncome: "$42,500",
  proofOfIncome: "drop_off",
  requestedPercent: "50",
  programInterest: "Summer camp",
  artStatement: "Ada draws comics every day and wants to learn painting.",
};

const parse = (values: Record<string, string>) =>
  parseScholarshipApplication((name) => (values[name] ?? "").trim(), participantProblem);

describe("scholarship application form", () => {
  it("accepts a complete application", () => {
    const result = parse(complete);
    expect("value" in result && result.value).toMatchObject({
      students: [{ firstName: "Ada", lastName: "Lee", birthDate: "2016-05-02" }],
      annualIncomeCents: 4250000,
      requestedPercent: 50,
      proofOfIncome: "drop_off",
    });
  });

  it("adds extra students only when they are filled in", () => {
    const result = parse({
      ...complete,
      studentFirstName1: "Bo",
      studentLastName1: "Lee",
      studentBirthDate1: "2018-01-09",
    });
    expect("value" in result && result.value.students).toHaveLength(2);
  });

  it("needs a full name and birthday for every student it lists", () => {
    expect(parse({ ...complete, studentFirstName1: "Bo" })).toHaveProperty("error");
    expect(parse({ ...complete, studentFirstName0: "", studentLastName0: "", studentBirthDate0: "" })).toEqual({
      error: "Enter the name and date of birth of at least one student.",
    });
  });

  it.each([
    ["requestedPercent", "75"],
    ["proofOfIncome", "email"],
    ["annualIncome", "a lot"],
    ["householdSize", "0"],
    ["artStatement", "Too short"],
    ["contactEmail", "nope"],
    ["programInterest", "Pottery"],
  ])("rejects a bad %s", (name, value) => {
    expect(parse({ ...complete, [name]: value })).toHaveProperty("error");
  });
});

describe("income helpers", () => {
  it("maps incomes to the existing bands", () => {
    expect(incomeRangeForCents(0)).toBe("under_35k");
    expect(incomeRangeForCents(3500000)).toBe("35k_60k");
    expect(incomeRangeForCents(8999999)).toBe("60k_90k");
    expect(incomeRangeForCents(9000000)).toBe("90k_plus");
    const bands = INCOME_RANGES.map((range) => range.value) as string[];
    for (const cents of [0, 4000000, 7000000, 20000000]) expect(bands).toContain(incomeRangeForCents(cents));
  });

  it("reads dollar amounts", () => {
    expect(parseDollarsToCents("$1,234.5")).toBe(123450);
    expect(parseDollarsToCents("12.345")).toBeNull();
    expect(parseDollarsToCents("-5")).toBeNull();
  });
});

describe("scholarship report", () => {
  it("estimates credit use per award without going over it", () => {
    const used = estimateCreditUse(
      [
        { id: "first", account_id: "a", awarded_cents: 10000, reviewed_at: "2027-01-01T00:00:00+00:00" },
        { id: "second", account_id: "a", awarded_cents: 10000, reviewed_at: "2027-02-01T00:00:00+00:00" },
      ],
      [
        { account_id: "a", kind: "checkout", amount_cents: -2000, created_at: "2026-12-01T00:00:00+00:00" },
        { account_id: "a", kind: "checkout", amount_cents: -15000, created_at: "2027-03-01T00:00:00+00:00" },
        { account_id: "b", kind: "checkout", amount_cents: -9000, created_at: "2027-03-01T00:00:00+00:00" },
      ],
    );
    expect(used.get("first")).toBe(10000);
    expect(used.get("second")).toBe(5000);
  });

  it("filters by award period overlap", () => {
    const row = { period_start: "2027-06-14", period_end: "2027-08-06", valid_until: null } as ScholarshipReportRow;
    const filters = (from: string, to: string) => parseReportFilters({ from, to, dateField: "period" });
    expect(inDateRange(row, filters("2027-08-01", "2027-12-31"))).toBe(true);
    expect(inDateRange(row, filters("2027-09-01", "2027-12-31"))).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { participantProblem } from "@/lib/participant-validation";

const today = new Date("2026-12-01T15:00:00Z");

describe("participantProblem", () => {
  it("requires first name, last name and date of birth", () => {
    expect(participantProblem({ firstName: "Sam", lastName: "Lee", birthDate: "" }, today)).toMatch(/date of birth/);
    expect(participantProblem({ firstName: " ", lastName: "Lee", birthDate: "2018-05-01" }, today)).toMatch(/first name/);
    expect(participantProblem({ firstName: "Sam", lastName: "", birthDate: "2018-05-01" }, today)).toMatch(/last name/);
  });
  it("rejects impossible and future dates", () => {
    expect(participantProblem({ firstName: "Sam", lastName: "Lee", birthDate: "2018-02-30" }, today)).toMatch(/valid/);
    expect(participantProblem({ firstName: "Sam", lastName: "Lee", birthDate: "2027-01-01" }, today)).toMatch(/future/);
    expect(participantProblem({ firstName: "Sam", lastName: "Lee", birthDate: "1850-01-01" }, today)).toMatch(/future/);
  });
  it("accepts a complete participant", () => {
    expect(participantProblem({ firstName: "Sam", lastName: "Lee", birthDate: "2018-05-01" }, today)).toBeNull();
  });
});

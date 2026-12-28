import { describe, expect, it } from "vitest";
import { DEFAULT_PINS, FIXED_TOOLS, readPins, togglePin } from "@/app/admin/sidebar-pins";

describe("Sidebar pins", () => {
  it("starts with the standard programs, all of which can be unpinned", () => {
    expect(readPins(undefined)).toEqual(DEFAULT_PINS);
    expect(readPins("classes")).toEqual(DEFAULT_PINS);
    expect(readPins(DEFAULT_PINS)).toEqual(DEFAULT_PINS);
    expect(readPins([])).toEqual([]);
  });

  it("keeps the saved order and drops anything that cannot be pinned", () => {
    expect(
      readPins(["/admin/mailer", "https://example.com", 4, null, ...FIXED_TOOLS, "/admin/camp", "/admin/mailer"]),
    ).toEqual(["/admin/mailer", "/admin/camp"]);
  });

  it("adds new pins at the end and removes existing ones", () => {
    expect(togglePin(["/admin/camp"], "/admin/mailer")).toEqual(["/admin/camp", "/admin/mailer"]);
    expect(togglePin(["/admin/camp", "/admin/mailer"], "/admin/camp")).toEqual(["/admin/mailer"]);
  });
});

import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { afterSignInPath } from "./after-sign-in";

function client(role: string | null) {
  const eq = vi.fn(() => ({ maybeSingle: async () => ({ data: role ? { role } : null }) }));
  return { supabase: { from: () => ({ select: () => ({ eq }) }) } as unknown as SupabaseClient, eq };
}

describe("afterSignInPath", () => {
  it.each(["admin", "super_admin"])("sends a %s to the staff dashboard", async (role) => {
    const { supabase, eq } = client(role);
    expect(await afterSignInPath(supabase, "user-1", "")).toBe("/admin");
    expect(await afterSignInPath(supabase, "user-1", "/account")).toBe("/admin");
    expect(eq).toHaveBeenCalledWith("user_id", "user-1");
  });
  it("sends customers to their account", async () => {
    expect(await afterSignInPath(client(null).supabase, "user-1", "")).toBe("/account");
  });
  it.each(["/checkout", "/camp?week=1#register", "/account/tickets/1", "/admin/orders"])(
    "returns staff to %s when they were on their way there",
    async (next) => {
      expect(await afterSignInPath(client("admin").supabase, "user-1", next)).toBe(next);
    },
  );
  it("ignores destinations on other sites", async () => {
    expect(await afterSignInPath(client("admin").supabase, "user-1", "//evil.example")).toBe("/admin");
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { can, PERMISSION_KEYS, permissionLabel, roleLabel, type StaffAccess } from "@/lib/permissions";

const admin = (permissions: StaffAccess["permissions"]): StaffAccess => ({
  userId: "u",
  role: "admin",
  isSuperAdmin: false,
  permissions,
});

describe("admin permissions", () => {
  it("matches the list the database enforces", () => {
    const keys = readdirSync("supabase/migrations")
      .filter((file) => file.endsWith(".sql"))
      .flatMap((file) =>
        readFileSync(`supabase/migrations/${file}`, "utf8")
          .split("insert into public.staff_permission_types")
          .slice(1)
          .flatMap((block) => [...block.split(";")[0].matchAll(/\('([a-z_]+)',/g)].map((match) => match[1])),
      );
    expect([...keys].sort()).toEqual([...PERMISSION_KEYS].sort());
  });

  it("lets the super user do everything", () => {
    const superUser: StaffAccess = { userId: "u", role: "super_admin", isSuperAdmin: true, permissions: [] };
    expect(can(superUser, "refunds")).toBe(true);
    expect(can(superUser, ["audit_log", "mailer"])).toBe(true);
  });

  it("limits an admin to what they were granted", () => {
    const clerk = admin(["inventory_receive"]);
    expect(can(clerk, "inventory_receive")).toBe(true);
    expect(can(clerk, "inventory_adjust")).toBe(false);
    expect(can(clerk, ["inventory_adjust", "inventory_receive"])).toBe(true);
    expect(can(null, "orders")).toBe(false);
  });

  it("names roles and permissions in plain words", () => {
    expect(roleLabel("super_admin")).toBe("Super user");
    expect(roleLabel("admin")).toBe("Admin");
    expect(permissionLabel("inventory_receive")).toBe("Receive shipments");
  });
});

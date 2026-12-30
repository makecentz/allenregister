import { beforeEach, describe, expect, it, vi } from "vitest";
import { addAdmin, searchAdminAccounts } from "./actions";

const { authorize, rpc, existingRole } = vi.hoisted(() => ({
  authorize: vi.fn(),
  rpc: vi.fn(),
  existingRole: vi.fn(),
}));

vi.mock("@/lib/staff-access", () => ({ requireSuperAdmin: authorize }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(decodeURIComponent(url));
  },
}));

const client = {
  rpc,
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: existingRole }) }) }),
};
function searchResult(rows: unknown[]) {
  return { select: () => ({ eq: () => ({ data: rows, error: null }) }) };
}
function form(id: string) {
  const data = new FormData();
  data.set("email", "  MAYA@example.com ");
  data.set("selectedAccountId", id);
  data.set("role", "admin");
  data.append("permission", "catalog");
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  authorize.mockResolvedValue({ supabase: client });
  existingRole.mockResolvedValue({ data: null, error: null });
});

describe("admin account suggestions", () => {
  it("waits for two characters and checks super admin access before lookup", async () => {
    expect(await searchAdminAccounts(" m ")).toEqual([]);
    authorize.mockRejectedValue(new Error("forbidden"));
    await expect(searchAdminAccounts("maya")).rejects.toThrow("forbidden");
    expect(authorize).toHaveBeenCalledWith("/admin/staff");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("matches primary emails and names, skips staff and hides other fields", async () => {
    rpc.mockReturnValue(
      searchResult([
        { account_id: "1", full_name: "Maya Bennett", email: "mb@example.com" },
        { account_id: "2", full_name: "Melissa", email: "MAYA@example.com", phone: "private" },
        { account_id: "3", full_name: "Maya Staff", email: "ms@example.com", is_staff: true },
        { account_id: "4", full_name: "James", email: "j@example.com", other_email: "maya@example.com" },
        { account_id: "5", full_name: "Maya", email: null },
      ]),
    );
    expect(await searchAdminAccounts("  MaYa ")).toEqual([
      { id: "2", name: "Melissa", email: "maya@example.com" },
      { id: "1", name: "Maya Bennett", email: "mb@example.com" },
    ]);
    expect(rpc).toHaveBeenCalledWith("find_customer_accounts", { p_search: "maya" });
  });

  it("limits results and keeps an exact email first", async () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({
      account_id: String(i),
      email: i + "maya@example.com",
    }));
    rpc.mockReturnValue(searchResult([...rows, { account_id: "exact", email: "maya@example.com" }]));
    const matches = await searchAdminAccounts("maya@example.com");
    expect(matches).toHaveLength(7);
    expect(matches[0].id).toBe("exact");
  });
});

describe("granting staff access", () => {
  it("will not grant access when the selected account no longer matches", async () => {
    rpc.mockResolvedValueOnce({ data: "different" });
    await expect(addAdmin(form("chosen"))).rejects.toThrow("address has changed");
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("does not overwrite existing staff privileges", async () => {
    rpc.mockResolvedValueOnce({ data: "chosen" });
    existingRole.mockResolvedValue({ data: { role: "super_admin" } });
    await expect(addAdmin(form("chosen"))).rejects.toThrow("already on staff");
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it.each(["chosen", ""])(
    "allows a selection or exact typed address (%s) through the normal grant",
    async (id) => {
      rpc.mockResolvedValueOnce({ data: "chosen" }).mockResolvedValueOnce({ error: null });
      await expect(addAdmin(form(id))).rejects.toThrow("now has admin access");
      expect(rpc).toHaveBeenCalledWith("find_account_by_email", { p_email: "maya@example.com" });
      expect(rpc).toHaveBeenCalledWith("set_staff_access", {
        p_user_id: "chosen",
        p_role: "admin",
        p_permissions: ["catalog"],
      });
    },
  );
});

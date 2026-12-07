import { expect, it, vi } from "vitest";

const { authorize, publicClient } = vi.hoisted(() => ({
  authorize: vi.fn(),
  publicClient: vi.fn(),
}));

vi.mock("@/lib/staff-access", () => ({ requireStaffPermission: authorize }));
vi.mock("@/lib/supabase/server", () => ({ createClient: publicClient }));

import { getPublicEvents, getStaffEventPreview } from "@/lib/events";

function emptyCatalog() {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockResolvedValue({ data: [] }),
  };
  return { query, from: vi.fn().mockReturnValue(query) };
}

it("keeps the public event catalog limited to published events", async () => {
  const { query, from } = emptyCatalog();
  publicClient.mockResolvedValueOnce({ from });
  await getPublicEvents();
  expect(query.eq).toHaveBeenCalledWith("status", "published");
});

it("requires catalog permission and then loads only the requested preview", async () => {
  const { query, from } = emptyCatalog();
  authorize.mockRejectedValueOnce(new Error("Permission required"));
  await expect(getStaffEventPreview("sample-event")).rejects.toThrow("Permission required");
  expect(from).not.toHaveBeenCalled();

  authorize.mockResolvedValueOnce({ supabase: { from } });
  await expect(getStaffEventPreview("sample-event")).resolves.toBeNull();
  expect(authorize).toHaveBeenLastCalledWith("catalog", "/events/sample-event?preview=1");
  expect(query.eq).toHaveBeenCalledWith("slug", "sample-event");
  expect(query.eq).not.toHaveBeenCalledWith("status", "published");
});

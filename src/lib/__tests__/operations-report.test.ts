import { expect, it, vi } from "vitest";
import { readReportRows } from "../operations-report";

it("reads every page even when the server returns fewer rows than requested", async () => {
  const rows = Array.from({ length: 1_205 }, (_, index) => ({ id: String(index + 1) }));
  const query = vi.fn(async (after?: string) => ({
    data: rows.slice(Number(after ?? 0), Number(after ?? 0) + 300),
  }));
  expect(await readReportRows(query)).toEqual(rows);
  expect(query).toHaveBeenLastCalledWith("1205");
});

it("rejects incomplete totals when a later page fails", async () => {
  const query = vi.fn()
    .mockResolvedValueOnce({ data: [{ id: "1" }] })
    .mockRejectedValueOnce(new Error("database unavailable"));
  await expect(readReportRows(query)).rejects.toThrow("database unavailable");
});

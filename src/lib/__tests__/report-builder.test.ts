import { describe, expect, it } from "vitest";
import { cleanSpec, fieldsFor, formatCell, resultToCsv, specForRun, tableGroups, tableTitle, type SchemaTable } from "@/lib/report-builder";

const tables: SchemaTable[] = [
  {
    name: "registrations",
    columns: [
      { name: "status", type: "text", link: null },
      { name: "participant_id", type: "uuid", link: { table: "participants", column: "id" } },
    ],
  },
  { name: "participants", columns: [{ name: "first_name", type: "text", link: null }] },
];

describe("custom report builder", () => {
  it("offers linked tables' columns", () => {
    expect(fieldsFor(tables, "registrations").map((field) => field.value)).toEqual([
      "status",
      "participant_id",
      "participant_id.first_name",
    ]);
  });

  it("offers the ready-made customer tables first", () => {
    const all = [...tables, { name: "report_class_history", columns: [] }, { name: "report_customers", columns: [] }];
    expect(tableGroups(all).map((group) => group.names)).toEqual([
      ["report_customers", "report_class_history"],
      ["registrations", "participants"],
    ]);
    expect(tableGroups(tables)).toHaveLength(1);
    expect(tableTitle("catalog_items")).toBe("Catalog items");
  });

  it("cleans saved specs", () => {
    const spec = cleanSpec({
      table: "registrations",
      columns: [{ field: "status", agg: "drop table" }, { nope: true }],
      filters: [{ field: "status", op: "eq", value: 3 }, { field: "status", op: "bad" }],
      sort: [{ column: 0, dir: "desc" }, { column: 5 }],
      limit: 999999,
    });
    expect(spec.columns).toEqual([{ field: "status", agg: "", bucket: "", label: "" }]);
    expect(spec.filters).toEqual([{ field: "status", op: "eq", value: "3" }]);
    expect(spec.sort).toEqual([{ column: 0, dir: "desc" }]);
    expect(spec.limit).toBe(5000);
  });

  it("drops filters that still need a value before running", () => {
    const spec = specForRun(
      cleanSpec({
        table: "registrations",
        columns: [{ field: "status" }],
        filters: [
          { field: "status", op: "eq", value: "" },
          { field: "status", op: "is_empty" },
        ],
      }),
    );
    expect(spec.filters).toEqual([{ field: "status", op: "is_empty", value: "" }]);
    expect(spec.columns).toEqual([{ field: "status" }]);
  });

  it("formats money, dates and yes/no", () => {
    expect(formatCell(12345, { label: "price_cents (sum)", type: "bigint" })).toBe("$123.45");
    expect(formatCell(true, { label: "active", type: "boolean" })).toBe("Yes");
    expect(formatCell("2026-03-01", { label: "created_at (month)", type: "date" })).toBe("Mar 1, 2026");
  });

  it("writes safe CSV", () => {
    expect(resultToCsv({ columns: [{ label: "Name", type: "text" }], rows: [["=HYPERLINK()"], ['a "b", c'], [-5]] })).toBe(
      "Name\r\n'=HYPERLINK()\r\n\"a \"\"b\"\", c\"\r\n-5\r\n",
    );
  });
});

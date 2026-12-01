import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AUDIT_AREAS } from "@/lib/audit";
import {
  BOX_OFFICE_PAYMENT_METHODS,
  EXCHANGE_SETTLEMENTS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/box-office";
import { MOVEMENT_REASON_LABELS } from "@/lib/inventory";
import { INCOME_RANGES } from "@/lib/scholarships";

// The screens offer fixed lists of choices that the database also checks.
// If the two drift apart, staff would see an option that always fails.
const migrationsDir = join(process.cwd(), "supabase", "migrations");
const sql = readdirSync(migrationsDir)
  .sort()
  .map((file) => readFileSync(join(migrationsDir, file), "utf8"))
  .join("\n");

function checkList(column: string) {
  const match = [...sql.matchAll(new RegExp(`${column} in \\(([^)]*)\\)`, "g"))].at(-1);
  if (!match) throw new Error(`No check constraint found for ${column}`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((value) => value[1]);
}

describe("choices offered on screen match the database", () => {
  it("box office payment methods", () => {
    const allowed = checkList("payment_method");
    for (const method of BOX_OFFICE_PAYMENT_METHODS) expect(allowed).toContain(method.value);
    for (const method of allowed) expect(PAYMENT_METHOD_LABELS[method]).toBeTruthy();
  });

  it("exchange settlements", () => {
    const allowed = checkList("settlement");
    for (const option of [...EXCHANGE_SETTLEMENTS.more, ...EXCHANGE_SETTLEMENTS.less])
      expect(allowed).toContain(option.value);
  });

  it("scholarship income ranges", () => {
    const allowed = checkList("income_range");
    expect(INCOME_RANGES.map((range) => range.value).sort()).toEqual([...allowed].sort());
  });

  it("stock history reasons", () => {
    const allowed = checkList("reason");
    expect(Object.keys(MOVEMENT_REASON_LABELS).sort()).toEqual([...allowed].sort());
  });

  it("every audited table has a name in the audit log screen", () => {
    const audited = [...sql.matchAll(/create trigger audit_([a-z_]+)/g)].map((m) => m[1]);
    const listed = [...sql.matchAll(/audited text\[\] := array\[([^\]]*)\]/g)]
      .flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((v) => v[1]));
    for (const table of [...audited.filter((t) => t !== "%1$s"), ...listed])
      expect(AUDIT_AREAS[table], table).toBeTruthy();
  });
});

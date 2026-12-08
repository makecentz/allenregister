import { describe, expect, it } from "vitest";
import { financialPeriod, financialRows, quickBooksJournal, type FinancialRow } from "../financials";

const payment: FinancialRow = {
  source: "Donation",
  id: "donation-1",
  status: "paid",
  created_at: "2026-12-08T02:15:00.000Z",
  amount_cents: 12525,
  description: 'Studio fund, "winter"',
};

describe("Financial reports", () => {
  it("uses the Eastern record date and rejects invalid date ranges", () => {
    const period = financialPeriod("2026-12-07", "2026-12-07");
    expect(period).not.toBeNull();
    expect(financialRows([payment, { ...payment, created_at: "2026-12-08T05:00:00Z" }], period!)).toEqual([payment]);
    expect(financialPeriod("2026-02-30", "2026-03-01")).toBeNull();
    expect(financialPeriod("2026-12-08", "2026-12-07")).toBeNull();
  });

  it("produces a balanced journal with a stable number for a repeated export", () => {
    const accounts = { Donation: "Contributions:Studio" };
    const [header, debit, credit] = quickBooksJournal([payment], "Art Bridge Clearing", accounts).split("\r\n");
    expect(header).toBe("Journal No.,Journal Date,Account Name,Journal/Description,Debits,Credits");
    expect(debit.split(",")[0]).toBe(credit.split(",")[0]);
    expect(debit).toContain('"12/07/2026","Art Bridge Clearing"');
    expect(credit).toContain('"12/07/2026","Contributions:Studio"');
    expect(debit).toContain('Studio fund, ""winter""');
    expect(debit).toMatch(/,"125\.25",""$/);
    expect(credit).toMatch(/,"","125\.25"$/);
    expect(quickBooksJournal([payment], "Art Bridge Clearing", accounts)).toContain(debit);
    expect(() => quickBooksJournal([payment], "Contributions:Studio", accounts)).toThrow();
  });
});

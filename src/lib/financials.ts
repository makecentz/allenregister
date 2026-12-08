import { createHash } from "node:crypto";
import type { loadRevenueReport } from "@/lib/revenue-report";

export const FINANCIAL_SOURCES = {
  Registration: "Class and camp tuition",
  Commerce: "Shop and memberships",
  Ticketing: "Event ticket sales",
  Donation: "Donations",
} as const;

export type FinancialSource = keyof typeof FINANCIAL_SOURCES;
export type FinancialRow = Awaited<ReturnType<typeof loadRevenueReport>>[number];

const businessDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function financialDate(value: Date | string) {
  return businessDate.format(new Date(value));
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function financialPeriod(from: unknown, to: unknown) {
  if (!isDate(from) || !isDate(to) || from > to) return null;
  return { from, to };
}

export function financialRows(rows: FinancialRow[], period: NonNullable<ReturnType<typeof financialPeriod>>) {
  return rows.filter((row) => {
    const date = financialDate(row.created_at);
    return date >= period.from && date <= period.to;
  });
}

function csvCell(value: string) {
  const safeValue = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safeValue.replaceAll('"', '""') + '"';
}

export function quickBooksJournal(rows: FinancialRow[], clearing: string, accounts: Partial<Record<FinancialSource, string>>) {
  const lines = ["Journal No.,Journal Date,Account Name,Journal/Description,Debits,Credits"];
  for (const row of rows) {
    if (row.amount_cents === 0) continue;
    const account = accounts[row.source as FinancialSource];
    if (!account || account.toLowerCase() === clearing.toLowerCase()) {
      throw new Error("Choose a category account different from the clearing account for each exported category.");
    }
    const number = "AB-" + createHash("sha256").update(row.source + ":" + row.id).digest("hex").slice(0, 17);
    const [year, month, day] = financialDate(row.created_at).split("-");
    const date = `${month}/${day}/${year}`;
    const description = `Art Bridge ${row.source} ${row.id} · ${row.description}`;
    const amount = (Math.abs(row.amount_cents) / 100).toFixed(2);
    const debit = row.amount_cents > 0 ? clearing : account;
    const credit = row.amount_cents > 0 ? account : clearing;
    lines.push(
      [number, date, debit, description, amount, ""].map(csvCell).join(","),
      [number, date, credit, description, "", amount].map(csvCell).join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}

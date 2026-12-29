// Custom report builder: the JSON a report is described with, and helpers the
// page and tests share. The database function run_custom_report() checks and
// runs the description; see supabase/migrations/20261217090000_custom_report_builder.sql.

export type ReportAgg = "" | "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
export type ReportBucket = "" | "day" | "week" | "month" | "quarter" | "year";
export type ReportOp =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "contains"
  | "not_contains"
  | "starts_with"
  | "in"
  | "is_empty"
  | "not_empty"
  | "is_true"
  | "is_false"
  | "last_days";

export type ReportColumn = { field: string; agg?: ReportAgg; bucket?: ReportBucket; label?: string };
export type ReportFilter = { field: string; op: ReportOp; value?: string };
export type ReportSort = { column: number; dir: "asc" | "desc" };

export type ReportSpec = {
  table: string;
  columns: ReportColumn[];
  filters: ReportFilter[];
  sort: ReportSort[];
  limit: number;
};

export type SchemaColumn = { name: string; type: string; link: { table: string; column: string } | null };
export type SchemaTable = { name: string; columns: SchemaColumn[] };

export type ReportResult = {
  columns: { label: string; type: string }[];
  rows: unknown[][];
  truncated: boolean;
  limit: number;
  sql: string;
};

export type SavedReport = { id: string; name: string; description: string | null; spec: ReportSpec; updated_at: string };

export const MAX_ROWS = 5000;

export const AGG_OPTIONS: { value: ReportAgg; label: string; numeric?: boolean }[] = [
  { value: "", label: "Show value" },
  { value: "count", label: "Count" },
  { value: "count_distinct", label: "Count different" },
  { value: "sum", label: "Sum", numeric: true },
  { value: "avg", label: "Average", numeric: true },
  { value: "min", label: "Lowest / earliest" },
  { value: "max", label: "Highest / latest" },
];

export const BUCKET_OPTIONS: { value: ReportBucket; label: string }[] = [
  { value: "", label: "Exact date" },
  { value: "day", label: "By day" },
  { value: "week", label: "By week" },
  { value: "month", label: "By month" },
  { value: "quarter", label: "By quarter" },
  { value: "year", label: "By year" },
];

export const OP_OPTIONS: { value: ReportOp; label: string; needsValue: boolean; kinds?: ColumnKind[] }[] = [
  { value: "eq", label: "is", needsValue: true },
  { value: "neq", label: "is not", needsValue: true },
  { value: "contains", label: "contains", needsValue: true, kinds: ["text", "other"] },
  { value: "not_contains", label: "does not contain", needsValue: true, kinds: ["text", "other"] },
  { value: "starts_with", label: "starts with", needsValue: true, kinds: ["text"] },
  { value: "in", label: "is one of (comma separated)", needsValue: true },
  { value: "gt", label: "is more than / after", needsValue: true, kinds: ["number", "date"] },
  { value: "gte", label: "is at least / on or after", needsValue: true, kinds: ["number", "date"] },
  { value: "lt", label: "is less than / before", needsValue: true, kinds: ["number", "date"] },
  { value: "lte", label: "is at most / on or before", needsValue: true, kinds: ["number", "date"] },
  { value: "last_days", label: "is in the last … days", needsValue: true, kinds: ["date"] },
  { value: "is_true", label: "is yes", needsValue: false, kinds: ["boolean"] },
  { value: "is_false", label: "is no", needsValue: false, kinds: ["boolean"] },
  { value: "is_empty", label: "is empty", needsValue: false },
  { value: "not_empty", label: "is not empty", needsValue: false },
];

export type ColumnKind = "number" | "date" | "boolean" | "text" | "other";

export function columnKind(type: string): ColumnKind {
  if (/^(integer|bigint|smallint|numeric|real|double precision)/.test(type)) return "number";
  if (/^(timestamp|date)/.test(type)) return "date";
  if (type === "boolean") return "boolean";
  if (/^(text|character|citext)/.test(type)) return "text";
  return "other";
}

/** "catalog_items" -> "Catalog items", "participant_id" -> "Participant". */
export function humanize(name: string) {
  const words = name.replace(/_id$/, "").replace(/_/g, " ").replace(/^(am|pm) /, (half) => half.toUpperCase()).trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Tables made for reports: old-system and current data already joined. Offered
// first, in this order.
const READY_MADE: Record<string, string> = {
  report_customers: "Customers (all details, old and new)",
  report_children: "Campers and children (camp form answers, parent contact)",
  report_class_history: "Classes and camp weeks taken (old and new)",
};

const CAMP_SCHEDULE = "report_camp_schedule";
const CAMP_TABLES: Record<string, string> = {
  [CAMP_SCHEDULE]: "Summer camp schedule (weeks, groups, rooms, tuition)",
};

export function tableTitle(name: string) {
  return CAMP_TABLES[name] ?? READY_MADE[name] ?? humanize(name);
}

/** The table menu, split into the ready-made tables and all the others. */
export function tableGroups(tables: SchemaTable[]) {
  const names = tables.map((table) => table.name);
  return [
    { label: "Summer camp reports", names: Object.keys(CAMP_TABLES).filter((name) => names.includes(name)) },
    { label: "Customer reports", names: Object.keys(READY_MADE).filter((name) => names.includes(name)) },
    { label: "All tables", names: names.filter((name) => !(name in READY_MADE) && !(name in CAMP_TABLES)) },
  ].filter((group) => group.names.length);
}

/** Every field a table offers, its own columns first, then linked tables' columns. */
export function fieldsFor(tables: SchemaTable[], tableName: string) {
  const table = tables.find((candidate) => candidate.name === tableName);
  if (!table) return [];
  const own = table.columns.map((column) => ({
    value: column.name,
    label: humanize(column.name) + (column.name.endsWith("_id") ? " (id)" : ""),
    group: tableTitle(table.name),
    type: column.type,
  }));
  const linked = table.columns.flatMap((column) => {
    if (!column.link) return [];
    const target = tables.find((candidate) => candidate.name === column.link?.table);
    if (!target) return [];
    return target.columns.map((targetColumn) => ({
      value: `${column.name}.${targetColumn.name}`,
      label: `${humanize(column.name)} → ${humanize(targetColumn.name)}`,
      group: `Linked: ${humanize(column.name)} (${humanize(target.name)})`,
      type: targetColumn.type,
    }));
  });
  return [...own, ...linked];
}

export function emptySpec(table = ""): ReportSpec {
  return { table, columns: [], filters: [], sort: [], limit: 500 };
}

/** What the builder shows when a table is picked. The camp schedule starts filled in and ready to run. */
export function startingSpec(table: string): ReportSpec {
  if (table !== CAMP_SCHEDULE) return emptySpec(table);
  // No sort: the table is already in week, then age group order.
  return {
    ...emptySpec(table),
    columns: [
      { field: "week", label: "Week" },
      { field: "start_date", label: "Start Date" },
      { field: "end_date", label: "End Date" },
      { field: "camp_group", label: "Group" },
      { field: "campers", label: "Number of Campers" },
      { field: "weekly_theme", label: "Weekly Theme" },
      { field: "am_location", label: "AM" },
      { field: "pm_location", label: "PM" },
      { field: "description", label: "Description" },
      { field: "tuition", label: "Tuition" },
    ],
    filters: [{ field: "week_status", op: "neq", value: "archived" }],
  };
}

/** Keeps only well-formed parts of a spec, e.g. one loaded from a saved report. */
export function cleanSpec(value: unknown): ReportSpec {
  const raw = (value && typeof value === "object" ? value : {}) as Partial<ReportSpec>;
  const columns = Array.isArray(raw.columns) ? raw.columns.filter((column) => typeof column?.field === "string") : [];
  return {
    table: typeof raw.table === "string" ? raw.table : "",
    columns: columns.map((column) => ({
      field: column.field,
      agg: AGG_OPTIONS.some((option) => option.value === column.agg) ? column.agg : "",
      bucket: BUCKET_OPTIONS.some((option) => option.value === column.bucket) ? column.bucket : "",
      label: typeof column.label === "string" ? column.label.slice(0, 120) : "",
    })),
    filters: (Array.isArray(raw.filters) ? raw.filters : [])
      .filter((filter) => typeof filter?.field === "string" && OP_OPTIONS.some((option) => option.value === filter.op))
      .map((filter) => ({ field: filter.field, op: filter.op, value: filter.value == null ? "" : String(filter.value) })),
    sort: (Array.isArray(raw.sort) ? raw.sort : [])
      .filter((sort) => Number.isInteger(sort?.column) && sort.column >= 0 && sort.column < columns.length)
      .map((sort) => ({ column: sort.column, dir: sort.dir === "desc" ? "desc" : "asc" })),
    limit: Math.min(Math.max(Math.trunc(Number(raw.limit) || 500), 1), MAX_ROWS),
  };
}

/** What the database receives: filters without a needed value are dropped. */
export function specForRun(spec: ReportSpec): ReportSpec {
  return {
    ...spec,
    columns: spec.columns.map((column) => ({
      field: column.field,
      ...(column.agg ? { agg: column.agg } : {}),
      ...(column.bucket ? { bucket: column.bucket } : {}),
      ...(column.label?.trim() ? { label: column.label.trim() } : {}),
    })),
    filters: spec.filters.filter((filter) => {
      const op = OP_OPTIONS.find((option) => option.value === filter.op);
      return op && (!op.needsValue || (filter.value ?? "").trim() !== "");
    }),
  };
}

function isCents(label: string) {
  return /cents\b/i.test(label);
}

/** A cell as people should read it on screen and on paper. */
export function formatCell(value: unknown, column: { label: string; type: string }) {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number" && isCents(column.label) && !/\bcount\b/i.test(column.label))
    return (value / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  if (typeof value === "number" && column.type === "numeric(10,2)")
    return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
  if (typeof value === "number") return value.toLocaleString("en-US");
  if (typeof value === "string" && /^timestamp/.test(column.type)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime()))
      return date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" });
  }
  if (typeof value === "string" && column.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function csvCell(value: unknown) {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  // Keep spreadsheet apps from treating a value as a formula.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function resultToCsv(result: Pick<ReportResult, "columns" | "rows">) {
  const lines = [result.columns.map((column) => csvCell(column.label)).join(",")];
  for (const row of result.rows) lines.push(row.map(csvCell).join(","));
  return lines.join("\r\n") + "\r\n";
}

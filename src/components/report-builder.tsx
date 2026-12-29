"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { deleteReport, runReport, saveReport } from "@/app/admin/reports/builder/actions";
import { ReportPrintControls, ReportPrintHeader } from "@/components/report-print";
import {
  AGG_OPTIONS,
  BUCKET_OPTIONS,
  columnKind,
  fieldsFor,
  formatCell,
  tableGroups,
  tableTitle,
  MAX_ROWS,
  OP_OPTIONS,
  resultToCsv,
  startingSpec,
  type ReportColumn,
  type ReportFilter,
  type ReportResult,
  type ReportSpec,
  type SavedReport,
  type SchemaTable,
} from "@/lib/report-builder";

type Field = ReturnType<typeof fieldsFor>[number];

function FieldSelect({
  fields,
  value,
  onChange,
  label,
}: {
  fields: Field[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, Field[]>();
    for (const field of fields) map.set(field.group, [...(map.get(field.group) ?? []), field]);
    return [...map.entries()];
  }, [fields]);
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Choose a column…</option>
      {groups.map(([group, options]) => (
        <optgroup key={group} label={group}>
          {options.map((field) => (
            <option key={field.value} value={field.value}>
              {field.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function move<T>(items: T[], index: number, by: number) {
  const next = [...items];
  const target = index + by;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function columnTitle(column: ReportColumn, fields: Field[]) {
  if (column.label?.trim()) return column.label.trim();
  if (column.field === "*") return "Count";
  const base = fields.find((field) => field.value === column.field)?.label ?? column.field;
  const agg = AGG_OPTIONS.find((option) => option.value === column.agg && option.value);
  const bucket = BUCKET_OPTIONS.find((option) => option.value === column.bucket && option.value);
  return [base, bucket?.label.toLowerCase(), agg ? `(${agg.label.toLowerCase()})` : ""].filter(Boolean).join(" ");
}

export function ReportBuilder({
  tables,
  savedReports,
  initialReportId,
  initialResult = null,
  initialError = "",
  initialTable = "",
}: {
  tables: SchemaTable[];
  savedReports: SavedReport[];
  initialReportId: string | null;
  initialResult?: ReportResult | null;
  initialError?: string;
  initialTable?: string;
}) {
  const router = useRouter();
  const initial = savedReports.find((report) => report.id === initialReportId) ?? null;
  const [reportId, setReportId] = useState<string | null>(initial?.id ?? null);
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [spec, setSpec] = useState<ReportSpec>(initial?.spec ?? startingSpec(initialTable));
  const [result, setResult] = useState<ReportResult | null>(initialResult);
  const [ranName, setRanName] = useState(initial?.name ?? "");
  const [error, setError] = useState(initialError);
  const [message, setMessage] = useState("");
  const [running, startRun] = useTransition();
  const [saving, startSave] = useTransition();

  const fields = useMemo(() => fieldsFor(tables, spec.table), [tables, spec.table]);
  const fieldType = (value: string) => fields.find((field) => field.value === value)?.type ?? "";

  function update(patch: Partial<ReportSpec>) {
    setSpec((current) => ({ ...current, ...patch }));
    setMessage("");
  }

  function setColumn(index: number, patch: Partial<ReportColumn>) {
    update({ columns: spec.columns.map((column, i) => (i === index ? { ...column, ...patch } : column)) });
  }

  function removeColumn(index: number) {
    update({
      columns: spec.columns.filter((_, i) => i !== index),
      sort: spec.sort
        .filter((sort) => sort.column !== index)
        .map((sort) => ({ ...sort, column: sort.column > index ? sort.column - 1 : sort.column })),
    });
  }

  function moveColumn(index: number, by: number) {
    const target = index + by;
    if (target < 0 || target >= spec.columns.length) return;
    update({
      columns: move(spec.columns, index, by),
      sort: spec.sort.map((sort) => ({
        ...sort,
        column: sort.column === index ? target : sort.column === target ? index : sort.column,
      })),
    });
  }

  function setFilter(index: number, patch: Partial<ReportFilter>) {
    update({ filters: spec.filters.map((filter, i) => (i === index ? { ...filter, ...patch } : filter)) });
  }

  function run(target: ReportSpec = spec, title = name) {
    setError("");
    startRun(async () => {
      // Blank headings get the same friendly names the builder shows.
      const targetFields = fieldsFor(tables, target.table);
      const response = await runReport({
        ...target,
        columns: target.columns.map((column) => ({ ...column, label: columnTitle(column, targetFields) })),
      });
      if (response.error) {
        setError(response.error);
        setResult(null);
      } else if (response.result) {
        setResult(response.result);
        setRanName(title.trim() || `${tableTitle(target.table)} report`);
      }
    });
  }

  function save(asNew: boolean) {
    setError("");
    setMessage("");
    startSave(async () => {
      const response = await saveReport({ id: asNew ? null : reportId, name, description, spec });
      if (response.error) {
        setError(response.error);
        return;
      }
      setReportId(response.id ?? null);
      setMessage(`Saved “${name.trim()}”.`);
      router.replace(`/admin/reports/builder?report=${response.id}`, { scroll: false });
    });
  }

  function remove() {
    if (!reportId) return;
    startSave(async () => {
      const response = await deleteReport(reportId);
      if (response.error) {
        setError(response.error);
        return;
      }
      router.replace("/admin/reports/builder");
    });
  }

  function downloadCsv() {
    if (!result) return;
    const blob = new Blob([resultToCsv(result)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(ranName || "report").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "report"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const hasAgg = spec.columns.some((column) => column.agg);

  return (
    <>
      <section className="report-builder no-print" aria-label="Build a report">
        <div className="report-builder-saved">
          <label>
            Saved reports
            <select
              value={reportId ?? ""}
              onChange={(event) =>
                router.push(event.target.value ? `/admin/reports/builder?report=${event.target.value}` : "/admin/reports/builder")
              }
            >
              <option value="">New report</option>
              {savedReports.map((report) => (
                <option key={report.id} value={report.id}>
                  {report.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <fieldset className="report-builder-step">
          <legend>1. What do you want to report on?</legend>
          <label>
            Table
            <select
              value={spec.table}
              onChange={(event) => {
                setSpec({ ...startingSpec(event.target.value), limit: spec.limit });
                setResult(null);
              }}
            >
              <option value="">Choose a table…</option>
              {tableGroups(tables).map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.names.map((name) => (
                    <option key={name} value={name}>
                      {tableTitle(name)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </fieldset>

        {spec.table && (
          <>
            <fieldset className="report-builder-step">
              <legend>2. Columns</legend>
              <p className="report-builder-help">
                Pick the details to show. Columns marked “Linked” come from a related table (for example the
                participant’s name on a registration). Choose a total such as Count or Sum to add things up; the other
                columns then become the groups.
              </p>
              {spec.columns.map((column, index) => {
                const kind = columnKind(fieldType(column.field));
                return (
                  <div className="report-builder-row" key={index}>
                    {column.field === "*" ? (
                      <span className="report-builder-count">Count of rows</span>
                    ) : (
                      <FieldSelect
                        label={`Column ${index + 1}`}
                        fields={fields}
                        value={column.field}
                        onChange={(value) => setColumn(index, { field: value, bucket: "", agg: "" })}
                      />
                    )}
                    {column.field !== "*" && kind === "date" && (
                      <select
                        aria-label="Date grouping"
                        value={column.bucket ?? ""}
                        onChange={(event) => setColumn(index, { bucket: event.target.value as ReportColumn["bucket"] })}
                      >
                        {BUCKET_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    )}
                    {column.field !== "*" && (
                      <select
                        aria-label="Total"
                        value={column.agg ?? ""}
                        onChange={(event) => setColumn(index, { agg: event.target.value as ReportColumn["agg"] })}
                      >
                        {AGG_OPTIONS.filter((option) => !option.numeric || kind === "number").map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      aria-label="Column heading"
                      placeholder={columnTitle({ ...column, label: "" }, fields)}
                      value={column.label ?? ""}
                      onChange={(event) => setColumn(index, { label: event.target.value })}
                    />
                    <span className="report-builder-row-actions">
                      <button type="button" className="button" aria-label="Move up" onClick={() => moveColumn(index, -1)}>
                        ↑
                      </button>
                      <button type="button" className="button" aria-label="Move down" onClick={() => moveColumn(index, 1)}>
                        ↓
                      </button>
                      <button type="button" className="button" aria-label="Remove column" onClick={() => removeColumn(index)}>
                        ✕
                      </button>
                    </span>
                  </div>
                );
              })}
              <div className="report-builder-add">
                <button type="button" className="button" onClick={() => update({ columns: [...spec.columns, { field: "" }] })}>
                  + Add column
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => update({ columns: [...spec.columns, { field: "*", agg: "count" }] })}
                >
                  + Add count of rows
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    update({
                      columns: [
                        ...spec.columns,
                        ...fields
                          .filter((field) => !field.value.includes(".") && !spec.columns.some((column) => column.field === field.value))
                          .map((field) => ({ field: field.value })),
                      ],
                    })
                  }
                >
                  + Add every column
                </button>
              </div>
            </fieldset>

            <fieldset className="report-builder-step">
              <legend>3. Filters</legend>
              {!spec.filters.length && <p className="report-builder-help">No filters: every row is included.</p>}
              {spec.filters.map((filter, index) => {
                const kind = columnKind(fieldType(filter.field));
                const ops = OP_OPTIONS.filter((option) => !option.kinds || option.kinds.includes(kind));
                const op = OP_OPTIONS.find((option) => option.value === filter.op);
                return (
                  <div className="report-builder-row" key={index}>
                    <FieldSelect
                      label={`Filter ${index + 1}`}
                      fields={fields}
                      value={filter.field}
                      onChange={(value) => setFilter(index, { field: value, op: "eq", value: "" })}
                    />
                    <select
                      aria-label="Condition"
                      value={filter.op}
                      onChange={(event) => setFilter(index, { op: event.target.value as ReportFilter["op"] })}
                    >
                      {ops.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    {op?.needsValue ? (
                      <input
                        aria-label="Value"
                        type={
                          filter.op === "last_days" || (kind === "number" && filter.op !== "in")
                            ? "number"
                            : kind === "date" && filter.op !== "in"
                              ? "date"
                              : "text"
                        }
                        value={filter.value ?? ""}
                        onChange={(event) => setFilter(index, { value: event.target.value })}
                      />
                    ) : (
                      <span />
                    )}
                    <span className="report-builder-row-actions">
                      <button
                        type="button"
                        className="button"
                        aria-label="Remove filter"
                        onClick={() => update({ filters: spec.filters.filter((_, i) => i !== index) })}
                      >
                        ✕
                      </button>
                    </span>
                  </div>
                );
              })}
              <div className="report-builder-add">
                <button
                  type="button"
                  className="button"
                  onClick={() => update({ filters: [...spec.filters, { field: "", op: "eq", value: "" }] })}
                >
                  + Add filter
                </button>
              </div>
            </fieldset>

            <fieldset className="report-builder-step">
              <legend>4. Sort and size</legend>
              {spec.sort.map((sort, index) => (
                <div className="report-builder-row" key={index}>
                  <select
                    aria-label={`Sort ${index + 1}`}
                    value={sort.column}
                    onChange={(event) =>
                      update({
                        sort: spec.sort.map((item, i) => (i === index ? { ...item, column: Number(event.target.value) } : item)),
                      })
                    }
                  >
                    {spec.columns.map((column, columnIndex) => (
                      <option key={columnIndex} value={columnIndex}>
                        {columnTitle(column, fields) || `Column ${columnIndex + 1}`}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Direction"
                    value={sort.dir}
                    onChange={(event) =>
                      update({
                        sort: spec.sort.map((item, i) =>
                          i === index ? { ...item, dir: event.target.value === "desc" ? "desc" : "asc" } : item,
                        ),
                      })
                    }
                  >
                    <option value="asc">A → Z / low → high / oldest first</option>
                    <option value="desc">Z → A / high → low / newest first</option>
                  </select>
                  <span />
                  <span className="report-builder-row-actions">
                    <button
                      type="button"
                      className="button"
                      aria-label="Remove sort"
                      onClick={() => update({ sort: spec.sort.filter((_, i) => i !== index) })}
                    >
                      ✕
                    </button>
                  </span>
                </div>
              ))}
              <div className="report-builder-add">
                <button
                  type="button"
                  className="button"
                  disabled={!spec.columns.length}
                  onClick={() => update({ sort: [...spec.sort, { column: 0, dir: "asc" }] })}
                >
                  + Add sort
                </button>
                <label className="report-builder-limit">
                  Show up to
                  <input
                    type="number"
                    min={1}
                    max={MAX_ROWS}
                    value={spec.limit}
                    onChange={(event) =>
                      update({ limit: Math.min(Math.max(Math.trunc(Number(event.target.value) || 1), 1), MAX_ROWS) })
                    }
                  />
                  rows
                </label>
              </div>
            </fieldset>

            <fieldset className="report-builder-step">
              <legend>5. Run and save</legend>
              <div className="account-form-grid">
                <label>
                  Report name
                  <input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="e.g. Confirmed registrations by class" />
                </label>
                <label>
                  Notes (optional)
                  <input value={description} onChange={(event) => setDescription(event.target.value)} />
                </label>
              </div>
              <div className="report-builder-add">
                <button
                  type="button"
                  className="button button-primary"
                  disabled={running || !spec.columns.length}
                  onClick={() => run()}
                >
                  {running ? "Running…" : "Run report"}
                </button>
                <button type="button" className="button" disabled={saving} onClick={() => save(false)}>
                  {reportId ? "Save changes" : "Save report"}
                </button>
                {reportId && (
                  <>
                    <button type="button" className="button" disabled={saving} onClick={() => save(true)}>
                      Save as new
                    </button>
                    <button type="button" className="button" disabled={saving} onClick={remove}>
                      Delete saved report
                    </button>
                  </>
                )}
              </div>
              {hasAgg && (
                <p className="report-builder-help">
                  This report adds things up, so rows are grouped by the columns that show values.
                </p>
              )}
              {message && <p role="status">{message}</p>}
              {error && (
                <p role="alert" className="report-builder-error">
                  {error}
                </p>
              )}
            </fieldset>
          </>
        )}
      </section>

      {result && (
        <section className="report-builder-results" aria-label="Report results">
          <ReportPrintHeader
            title={ranName}
            details={`${result.rows.length.toLocaleString("en-US")} rows · Printed ${new Date().toLocaleDateString("en-US", { dateStyle: "medium" })}`}
          />
          <div className="report-heading no-print">
            <h2>{ranName}</h2>
          </div>
          <p className="no-print">
            {result.rows.length.toLocaleString("en-US")} {result.rows.length === 1 ? "row" : "rows"}
            {result.truncated && ` (showing the first ${result.limit.toLocaleString("en-US")}; add filters or raise the limit to see more)`}
          </p>
          <div className="no-print report-builder-result-actions">
            <ReportPrintControls />
            <button type="button" className="button" onClick={downloadCsv}>
              Download CSV
            </button>
          </div>
          {result.rows.length ? (
            <div className="report-builder-table-wrap">
              <table className="report-builder-table">
                <thead>
                  <tr>
                    {result.columns.map((column, index) => (
                      <th key={index} scope="col" className={/^(integer|bigint|smallint|numeric|real|double)/.test(column.type) ? "is-number" : undefined}>
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex} className={typeof cell === "number" ? "is-number" : undefined}>
                          {formatCell(cell, result.columns[cellIndex])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="admin-empty">No rows match this report.</p>
          )}
          <details className="no-print report-builder-sql">
            <summary>Show the query this report ran</summary>
            <pre>{result.sql}</pre>
          </details>
        </section>
      )}
    </>
  );
}

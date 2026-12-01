"use client";

import { useMemo, useState } from "react";
import { MAX_TIERS, TIER_PRESETS, tierErrors, type TierInput } from "@/lib/ticket-tiers";

export type EditorTier = {
  id?: string;
  name: string;
  description?: string | null;
  price_cents: number;
  capacity: number | null;
  sold?: number;
};

type Row = TierInput & { key: string; sold: number };

let nextKey = 0;
const newKey = () => `tier-${nextKey++}`;

function toRow(tier: EditorTier): Row {
  return {
    key: tier.id ?? newKey(),
    id: tier.id,
    name: tier.name,
    price: (tier.price_cents / 100).toFixed(tier.price_cents % 100 ? 2 : 0),
    capacity: tier.capacity === null ? "" : String(tier.capacity),
    description: tier.description ?? "",
    loadedCapacity: tier.id ? tier.capacity : undefined,
    sold: tier.sold ?? 0,
  };
}

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function priceLabel(price: string) {
  const value = Number(price.replace(/[$,\s]/g, ""));
  if (!price.trim() || !Number.isFinite(value)) return "—";
  return value === 0 ? "Free" : money.format(value);
}

/**
 * Row-based ticket tier editor for the admin event form. Sends the tiers as
 * JSON in a hidden `ticketTiers` field; existing tiers keep their ids so
 * tickets already sold stay attached to them.
 */
export function TicketTierEditor({ tiers }: { tiers: EditorTier[] }) {
  const [rows, setRows] = useState<Row[]>(() =>
    tiers.length ? tiers.map(toRow) : [toRow({ name: "General admission", price_cents: 2000, capacity: null })],
  );
  const [touched, setTouched] = useState(false);
  const errors = useMemo(() => tierErrors(rows), [rows]);
  const hasErrors = Object.keys(errors).length > 0;
  const payload = JSON.stringify(
    rows.map(({ id, name, price, capacity, description, loadedCapacity }) => ({ id, name, price, capacity, description, loadedCapacity })),
  );
  const usedNames = new Set(rows.map((row) => row.name.trim().toLowerCase()));

  function update(key: string, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }
  function add(preset?: { name: string; price: string; description: string }) {
    if (rows.length >= MAX_TIERS) return;
    setRows((current) => [
      ...current,
      { key: newKey(), name: preset?.name ?? "", price: preset?.price ?? "", capacity: "", description: preset?.description ?? "", sold: 0 },
    ]);
  }
  function remove(key: string) {
    setRows((current) => (current.length > 1 ? current.filter((row) => row.key !== key) : current));
  }
  function move(index: number, step: -1 | 1) {
    setRows((current) => {
      const target = index + step;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  return (
    <fieldset className="tier-editor" onBlur={() => setTouched(true)}>
      <legend>Ticket prices</legend>
      <p className="tier-editor-help">
        Add one row for each kind of ticket. Buyers pick a tier and a quantity on the tickets page, in the order shown here.
      </p>
      <input name="ticketTiers" type="hidden" value={payload} />
      {/* Blocks the form's submit while any tier is invalid, and reveals the messages. */}
      <input
        aria-hidden="true"
        className="sr-only"
        onChange={() => undefined}
        onInvalid={(event) => {
          event.preventDefault();
          setTouched(true);
        }}
        required
        tabIndex={-1}
        value={hasErrors ? "" : "ok"}
      />
      <ol className="tier-list">
        {rows.map((row, index) => {
          const rowErrors = touched ? errors[index] : undefined;
          return (
            <li className={`tier-row${rowErrors ? " has-error" : ""}`} key={row.key}>
              <div className="tier-row-head">
                <strong>
                  {row.name.trim() || `Tier ${index + 1}`} · {priceLabel(row.price)}
                </strong>
                <div className="tier-row-tools">
                  <button aria-label={`Move ${row.name || "tier"} up`} disabled={index === 0} onClick={() => move(index, -1)} type="button">
                    ↑
                  </button>
                  <button aria-label={`Move ${row.name || "tier"} down`} disabled={index === rows.length - 1} onClick={() => move(index, 1)} type="button">
                    ↓
                  </button>
                  <button className="tier-remove" disabled={rows.length === 1} onClick={() => remove(row.key)} type="button">
                    Remove
                  </button>
                </div>
              </div>
              <div className="tier-fields">
                <label className="tier-name">
                  Tier name
                  <input
                    maxLength={80}
                    onChange={(event) => update(row.key, { name: event.target.value })}
                    placeholder="e.g. General admission"
                    required
                    value={row.name}
                  />
                </label>
                <label className="tier-price">
                  Price
                  <span className="tier-money">
                    <span aria-hidden="true">$</span>
                    <input
                      inputMode="decimal"
                      onChange={(event) => update(row.key, { price: event.target.value })}
                      pattern="\$?\s*\d+(\.\d{0,2})?"
                      placeholder="0.00"
                      required
                      title="A price like 20 or 12.50. Use 0 for free tickets."
                      value={row.price}
                    />
                  </span>
                </label>
                <label className="tier-capacity">
                  {row.id ? "Seats left" : "Ticket limit"}
                  <input
                    inputMode="numeric"
                    min={row.id ? 0 : 1}
                    onChange={(event) => update(row.key, { capacity: event.target.value })}
                    placeholder="No limit"
                    step={1}
                    type="number"
                    value={row.capacity}
                  />
                </label>
                <label className="tier-description">
                  Note for buyers <span>Optional</span>
                  <input
                    maxLength={200}
                    onChange={(event) => update(row.key, { description: event.target.value })}
                    placeholder="e.g. With a valid student ID"
                    value={row.description}
                  />
                </label>
              </div>
              {row.id && row.sold ? (
                <p className="tier-sold">
                  {row.sold} sold so far. Removing this tier stops new sales but keeps those tickets valid.
                </p>
              ) : null}
              {rowErrors ? (
                <ul className="tier-errors" role="alert">
                  {rowErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ol>
      <div className="tier-add">
        <button className="button button-secondary" disabled={rows.length >= MAX_TIERS} onClick={() => add()} type="button">
          + Add a tier
        </button>
        <div className="tier-presets">
          <span>Quick add:</span>
          {TIER_PRESETS.filter((preset) => !usedNames.has(preset.name.toLowerCase())).map((preset) => (
            <button disabled={rows.length >= MAX_TIERS} key={preset.name} onClick={() => add(preset)} type="button">
              {preset.name} <small>{priceLabel(preset.price)}</small>
            </button>
          ))}
        </div>
      </div>
      <p className="tier-editor-help">
        Leave the limit blank to sell as many as the event capacity allows. Preset prices are suggestions; change them to fit the show.
      </p>
      {touched && hasErrors ? <p className="form-error">Fix the highlighted ticket tiers before saving.</p> : null}
    </fieldset>
  );
}

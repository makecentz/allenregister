"use client";

import { useState } from "react";
import { SEGMENT_FIELDS } from "@/lib/mailer/constants";

type Condition = { field: string; op: string; value?: string | [string, string] };
type Rules = { match: "all" | "any"; conditions: Condition[] };

export function SegmentBuilder({
  initialRules,
  items,
  topics,
}: {
  initialRules: Rules;
  items: { id: string; title: string }[];
  topics: string[];
}) {
  const fields = [
    ...SEGMENT_FIELDS,
    {
      value: "topic",
      label: "Wants emails about",
      ops: [{ value: "is", label: "topic", input: "choice" as const }],
      choices: topics.map((topic) => ({ value: topic, label: topic })),
    },
  ];
  const [rules, setRules] = useState<Rules>(initialRules);

  function update(index: number, change: Partial<Condition>) {
    setRules((current) => ({
      ...current,
      conditions: current.conditions.map((condition, position) =>
        position === index ? { ...condition, ...change } : condition,
      ),
    }));
  }

  function add() {
    setRules((current) => ({
      ...current,
      conditions: [...current.conditions, { field: "tag", op: "has", value: "" }],
    }));
  }

  return (
    <div className="segment-builder">
      <input name="rules" type="hidden" value={JSON.stringify(rules)} />
      <label>
        Contacts who match
        <select
          onChange={(event) => setRules({ ...rules, match: event.target.value as Rules["match"] })}
          value={rules.match}
        >
          <option value="all">all of these conditions</option>
          <option value="any">any of these conditions</option>
        </select>
      </label>
      {rules.conditions.map((condition, index) => {
        const field = fields.find((option) => option.value === condition.field) ?? fields[0];
        const op = field.ops.find((option) => option.value === condition.op) ?? field.ops[0];
        const age = Array.isArray(condition.value) ? condition.value : ["", ""];
        return (
          <div className="segment-condition" key={index}>
            <select
              aria-label="Condition"
              onChange={(event) => {
                const next = fields.find((option) => option.value === event.target.value) ?? fields[0];
                update(index, {
                  field: next.value,
                  op: next.ops[0].value,
                  value: next.ops[0].input === "age" ? ["", ""] : next.choices?.[0]?.value ?? "",
                });
              }}
              value={field.value}
            >
              {fields.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            {field.ops.length > 1 ? (
              <select aria-label="Comparison" onChange={(event) => update(index, { op: event.target.value })} value={op.value}>
                {field.ops.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            ) : (
              <span>{op.label}</span>
            )}
            {op.input === "text" ? (
              <input aria-label="Value" onChange={(event) => update(index, { value: event.target.value.toLowerCase() })} value={String(condition.value ?? "")} />
            ) : op.input === "date" ? (
              <input aria-label="Date" onChange={(event) => update(index, { value: event.target.value })} type="date" value={String(condition.value ?? "")} />
            ) : op.input === "item" ? (
              <select aria-label="Class or camp" onChange={(event) => update(index, { value: event.target.value })} value={String(condition.value ?? "")}>
                <option value="">Choose…</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>{item.title}</option>
                ))}
              </select>
            ) : op.input === "choice" ? (
              <select aria-label="Value" onChange={(event) => update(index, { value: event.target.value })} value={String(condition.value ?? "")}>
                {(field.choices ?? []).map((choice) => (
                  <option key={choice.value} value={choice.value}>{choice.label}</option>
                ))}
              </select>
            ) : op.input === "age" ? (
              <span className="segment-age">
                <input aria-label="Youngest" min={0} onChange={(event) => update(index, { value: [event.target.value, age[1]] })} type="number" value={age[0]} />
                and
                <input aria-label="Oldest" min={0} onChange={(event) => update(index, { value: [age[0], event.target.value] })} type="number" value={age[1]} />
              </span>
            ) : null}
            <button
              aria-label="Remove condition"
              className="admin-home"
              onClick={() => setRules({ ...rules, conditions: rules.conditions.filter((_, position) => position !== index) })}
              type="button"
            >
              Remove
            </button>
          </div>
        );
      })}
      <button className="button" onClick={add} type="button">
        Add condition
      </button>
    </div>
  );
}

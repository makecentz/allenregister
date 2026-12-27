"use client";

import { useEffect, useId, useState, useRef } from "react";
import { ArrowDownRight, TrendingUp } from "lucide-react";
import { displayDay, dollars, type DaySales } from "@/lib/portal-overview";

const period = (entries: DaySales[]) => displayDay(entries[0].date) + " – " + displayDay(entries.at(-1)!.date);
const sum = (entries: DaySales[]) => entries.reduce((total, row) => total + row.cents, 0);
const x = (index: number, count: number) => (index / (count - 1)) * 640;
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 1,
});

// Flat tangents at each daily observation prevent the curve from inventing extremes.
function curve(values: number[]) {
  return values
    .map((y, i) => {
      const at = x(i, values.length),
        prev = x(i - 1, values.length),
        half = (at + prev) / 2;
      return i ? `C${half} ${values[i - 1]} ${half} ${y} ${at} ${y}` : `M0 ${y}`;
    })
    .join(" ");
}
function sample(values: number[], t: number) {
  const pos = t * (values.length - 1),
    index = Math.floor(pos),
    part = pos - index;
  return values[index] + ((values[index + 1] ?? values[index]) - values[index]) * part * part * (3 - 2 * part);
}
function coordinates(sales: DaySales[], days: number) {
  const current = sales.slice(-days),
    previous = sales.slice(-days * 2, -days);
  const max = Math.max(...current.concat(previous).map((d) => d.cents));
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, max / 3))));
  const step = Math.max(100, Math.ceil(max / 3 / unit) * unit);
  const heights = (v: DaySales[]) => v.map((d) => 188 - (180 * d.cents) / (3 * step));
  return { current, previous, step, line: heights(current), last: heights(previous) };
}
export function SalesChart({ sales }: { sales: DaySales[] }) {
  const id = useId();
  const [days, setDays] = useState(7);
  const [point, setPoint] = useState<number | null>(null);
  const [mix, setMix] = useState(0);
  const lastRange = useRef(days);
  useEffect(() => {
    if (lastRange.current === days) return;
    lastRange.current = days;
    const target = days === 14 ? 1 : 0;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now();
    let frame = 0;
    function tick(now: number) {
      const t = Math.min(1, (now - start) / 490);
      setMix(target + (1 - 2 * target) * (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [days]);
  const short = coordinates(sales, 7),
    long = coordinates(sales, 14);
  const { current, previous, step, line } = days === 7 ? short : long;
  const total = sum(current),
    prior = sum(previous);
  const path = (field: "line" | "last") => {
    if (mix === 0 || mix === 1) return curve((days === 7 ? short : long)[field]);
    return curve(
      Array.from(
        { length: 27 },
        (_, i) => sample(short[field], i / 26) * (1 - mix) + sample(long[field], i / 26) * mix,
      ),
    );
  };
  const main = path("line");
  const active = point === null ? null : current[point];
  return (
    <section className="ab-panel ab-sales">
      <div className="ab-heading">
        <h2>Portal sales</h2>
        <strong>{dollars(total)}</strong>
        {!!prior && (
          <span className={total >= prior ? "" : "ab-negative"}>
            {total >= prior ? <TrendingUp size={15} /> : <ArrowDownRight size={15} />}
            {Math.abs((total / prior - 1) * 100).toFixed(1)}%
          </span>
        )}
        <select
          value={days}
          aria-label="Sales period"
          onChange={(e) => {
            setPoint(null);
            setDays(Number(e.target.value));
          }}
        >
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
        </select>
      </div>
      <div className="ab-legend">
        <span>{period(current)}</span>
        <span>{period(previous)}</span>
      </div>
      <div className="ab-graph">
        {Array.from({ length: 4 }, (_, i) => (
          <span className="ab-axis" key={i} style={{ top: (8 + 60 * i) / 2 + "%" }}>
            {compact.format(((3 - i) * step) / 100)}
          </span>
        ))}
        <div className="ab-plot" onPointerLeave={() => setPoint(null)}>
          <svg viewBox="0 0 640 200" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#9761df" stopOpacity=".39" />
                <stop offset="1" stopColor="#b593ed" stopOpacity=".04" />
              </linearGradient>
            </defs>
            {[8, 68, 128, 188].map((y) => (
              <path key={y} stroke="#e7e4ec" strokeDasharray="4 5" d={`M0 ${y}H640`} />
            ))}
            <g className="ab-lines">
              <path d={main + " L640 188 H0 Z"} fill={`url(#${id})`} />
              <path
                d={path("last")}
                fill="none"
                stroke="#a49caf"
                strokeWidth="2"
                strokeDasharray="5 6"
                vectorEffect="non-scaling-stroke"
              />
              <path d={main} fill="none" stroke="#7139b0" strokeWidth="3.3" vectorEffect="non-scaling-stroke" />
            </g>
          </svg>
          {current.map((day, i) => (
            <button
              key={day.date}
              type="button"
              aria-label={`${displayDay(day.date)}, ${dollars(day.cents)}. Previous period ${dollars(previous[i].cents)}`}
              onPointerEnter={() => setPoint(i)}
              onClick={() => setPoint(i)}
              onFocus={() => setPoint(i)}
              onBlur={() => setPoint(null)}
              style={{
                width: (i === 0 || i === days - 1 ? 50 : 100) / (days - 1) + "%",
                left: (i * 100) / (days - 1) + "%",
              }}
            >
              <i className={point === i ? "picked" : ""} style={{ top: line[i] / 2 + "%" }} />
              {(days === 7 || i % 2 === 0 || i === 13) && (
                <small>{days === 7 ? displayDay(day.date) : Number(day.date.slice(-2))}</small>
              )}
            </button>
          ))}
          {active && point !== null && (
            <div
              className="ab-tip"
              style={{
                left: Math.max(13, Math.min(87, (point * 100) / (days - 1))) + "%",
                top: line[point] / 2 + "%",
              }}
            >
              <b>{dollars(active.cents)}</b> {displayDay(active.date)}
            </div>
          )}
        </div>
      </div>
      {!total && !prior && <small>No paid sales in these periods.</small>}
    </section>
  );
}

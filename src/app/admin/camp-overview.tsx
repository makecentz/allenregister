"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { CampSummary } from "@/lib/camp-overview";
import { StatNumber } from "@/components/portal/portal-ui";

const backpack = (
  <svg className="illustration" viewBox="0 0 110 100" aria-hidden="true">
    <g transform="rotate(-8 55 50)">
      <path d="M42 20V14Q42 7 50 7h10q8 0 8 7v6" fill="none" stroke="#512782" strokeWidth="6" />
      <rect x="13" y="47" width="84" height="38" rx="10" fill="#512782" />
      <path d="M22 43Q22 14 52 14h6q30 0 30 29v37q0 12-12 12H34q-12 0-12-12Z" fill="#8052bc" />
      <path d="M22 44Q22 17 52 17h6q30 0 30 27V34Q84 12 55 12T22 34Z" fill="#9c77d4" />
      <rect x="30" y="51" width="50" height="34" rx="9" fill="#ff6447" />
      <path d="M31 60h48" stroke="#9d3040" strokeWidth="4" />
      <path d="M67 60v8" stroke="#ffdf59" strokeWidth="5" strokeLinecap="round" />
      <path d="m55 21 4 8 9 1-6 7 1 9-8-4-8 4 1-9-6-7 9-1Z" fill="#ffe767" />
    </g>
  </svg>
);

const calendar = (
  <svg className="illustration" viewBox="0 0 110 100" aria-hidden="true">
    <g transform="rotate(9 55 50)">
      <rect x="12" y="17" width="86" height="73" rx="11" fill="#bb2644" />
      <rect x="12" y="12" width="86" height="73" rx="11" fill="#f74b56" />
      <path d="M18 34h74v39q0 6-6 6H24q-6 0-6-6Z" fill="#fffaf0" />
      <path d="M32 8v13M78 8v13" stroke="#622957" strokeWidth="7" strokeLinecap="round" />
      <path d="M29 47h21m9 0h21M29 63h21" stroke="#ffb1ac" strokeWidth="8" strokeDasharray="9 4" />
      <circle cx="80" cy="70" r="19" fill="#ffbd37" />
      <path
        d="m71 69 7 7 11-13"
        fill="none"
        stroke="#74274d"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="4"
      />
    </g>
  </svg>
);

const tent = (
  <svg className="illustration" viewBox="0 0 110 100" aria-hidden="true">
    <circle cx="83" cy="24" r="17" fill="#ffbd30" />
    <path d="M4 83 46 17h19l41 66Z" fill="#12725b" />
    <path d="M45 18h21l39 65H85Z" fill="#138a6d" />
    <path d="M5 83 45 18l39 65Z" fill="#ffb743" />
    <path d="M22 83 45 43l22 40Z" fill="#532c71" />
    <path d="m44 42 3 41h20Z" fill="#e84836" />
    <path d="m3 84 49-76M88 84 38 8" stroke="#674329" strokeWidth="5" strokeLinecap="round" />
    <path d="M8 87h95" stroke="#338e67" strokeWidth="6" strokeLinecap="round" />
  </svg>
);
const clock = (
  <svg className="illustration" viewBox="0 0 110 100" aria-hidden="true">
    <g transform="rotate(-12 55 50)">
      <path d="m34 76-9 14m50-14 9 14" stroke="#572678" strokeWidth="8" strokeLinecap="round" />
      <path d="M9 32Q6 3 36 9Zm62-23q30-6 28 23Z" fill="#f54a42" />
      <circle cx="54" cy="50" r="38" fill="#572678" />
      <circle cx="54" cy="47" r="36" fill="#8155b8" />
      <circle cx="54" cy="47" r="28" fill="#fff8e8" />
      <path d="M54 29v19l14 8" stroke="#522578" strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx="54" cy="47" r="4" fill="#ed403a" />
    </g>
    <path d="M92 53q1 13 14 14-13 1-14 14-1-13-14-14 13-1 14-14Z" fill="#f16629" />
  </svg>
);

export function CampOverview({
  years,
  currentYear,
  canOpen,
}: {
  years: CampSummary[] | null;
  currentYear: number;
  canOpen: boolean;
}) {
  const [selected, setSelected] = useState(currentYear);
  const summary = years?.find((y) => y.year === selected) ?? years?.find((y) => y.year === currentYear);
  const tiles = [
    {
      title: "Campers enrolled",
      value: summary?.campers,
      hint: "Each child counted once",
      art: backpack,
    },
    { title: "Current camp week", value: summary?.week.label, hint: summary?.week.description, art: tent },
    {
      title: "Weekly bookings",
      value: summary?.bookings,
      hint: summary
        ? "Across " + summary.bookedWeeks + (summary.bookedWeeks === 1 ? " camp week" : " camp weeks")
        : "",
      art: calendar,
    },
    {
      title: "Aftercare campers",
      value: summary?.aftercare,
      hint: summary
        ? summary.careBookings + (summary.careBookings === 1 ? " aftercare booking" : " aftercare bookings")
        : "",
      art: clock,
    },
  ];
  return (
    <section className="ab-camp" aria-labelledby="camp-summary-heading">
      <div className="ab-heading">
        <h2 id="camp-summary-heading">Summer camp</h2>
        {years && years.length > 1 ? (
          <select
            aria-label="Camp year"
            value={summary?.year}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {years.map(({ year }) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        ) : (
          <span>{currentYear}</span>
        )}
        {canOpen && (
          <Link
            className="ab-link"
            href={summary?.seasonId ? "/admin/camp/years/" + summary.seasonId : "/admin/camp"}
          >
            View camp <ArrowRight size={15} />
          </Link>
        )}
      </div>
      {!summary && (
        <p role="status" className="form-error">
          Camp totals couldn’t load. Please try again.
        </p>
      )}
      <div className="ab-metrics" key={summary?.year}>
        {tiles.map(({ title, value, hint, art }) => (
          <article key={title}>
            <h3>{title}</h3>
            <strong>{typeof value === "number" ? <StatNumber value={value} /> : (value ?? "—")}</strong>
            <small>{summary ? hint : "Unavailable"}</small>
            {art}
          </article>
        ))}
      </div>
    </section>
  );
}

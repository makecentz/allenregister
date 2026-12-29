"use client";

import { Fragment, useState, useTransition } from "react";
import { saveCampLocations } from "@/app/admin/camp/years/[seasonId]/locations/actions";
import { CAMP_AGE_GROUPS } from "@/lib/camp";
import {
  CAMP_LOCATIONS,
  CAMP_PERIODS,
  CAMP_WEEKDAYS,
  locationConflicts,
  locationKey,
  locationSlots,
  missingLocations,
  type CampTimes,
  type LocationAssignments,
} from "@/lib/camp-locations";

// The location chart: AM and PM rows for each age group, Monday to Friday.
// Double-bookings show as they happen and can't be saved.
export function CampLocationForm({
  seasonId,
  weekId,
  initial,
  ownChart,
  times: initialTimes,
}: {
  seasonId: string;
  weekId: string | null;
  initial: LocationAssignments;
  ownChart: boolean;
  times: CampTimes;
}) {
  const [assignments, setAssignments] = useState(initial);
  const [times, setTimes] = useState(initialTimes);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const conflicts = locationConflicts(assignments);
  const conflictKeys = new Set(conflicts.flatMap((conflict) => conflict.keys));
  const missing = missingLocations(assignments);

  const save = (reset = false) =>
    startTransition(async () => {
      setError("");
      const result = await saveCampLocations({ seasonId, weekId, assignments, times: weekId ? undefined : times, reset });
      if (result?.error) setError(result.error);
    });
  const copyMonday = () =>
    setAssignments((current) =>
      Object.fromEntries(
        locationSlots()
          .map(({ group, period, key }) => [key, current[locationKey(group, period, 1)] ?? ""])
          .filter(([, location]) => location),
      ),
    );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {weekId ? null : (
        <div className="location-times">
          {CAMP_PERIODS.map((period) => (
            <label key={period}>
              {period.toUpperCase()} hours
              <input
                maxLength={100}
                onChange={(event) => setTimes({ ...times, [period]: event.target.value })}
                required
                value={times[period]}
              />
            </label>
          ))}
        </div>
      )}
      <div className="location-chart-scroll">
        <table className="location-chart">
          <thead>
            <tr>
              <th scope="col">Age group</th>
              <th scope="col">Time</th>
              {CAMP_WEEKDAYS.map((day) => (
                <th key={day} scope="col">{day}</th>
              ))}
            </tr>
          </thead>
          {CAMP_AGE_GROUPS.map((group) => (
            <tbody key={group}>
              {CAMP_PERIODS.map((period) => (
                <tr key={period}>
                  {period === "am" ? <th rowSpan={2} scope="rowgroup">Ages {group}</th> : null}
                  <th scope="row">{period.toUpperCase()}</th>
                  {CAMP_WEEKDAYS.map((day, index) => {
                    const key = locationKey(group, period, index + 1);
                    const value = assignments[key] ?? "";
                    return (
                      <td key={day}>
                        <select
                          aria-invalid={conflictKeys.has(key) || undefined}
                          aria-label={`Ages ${group}, ${day} ${period.toUpperCase()}`}
                          className={conflictKeys.has(key) ? "is-conflict" : value ? undefined : "is-unset"}
                          onChange={(event) => {
                            const location = event.target.value;
                            setAssignments((current) => ({ ...current, [key]: location }));
                          }}
                          value={value}
                        >
                          <option value="">Not set</option>
                          {CAMP_LOCATIONS.map((location) => (
                            <option key={location}>{location}</option>
                          ))}
                        </select>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <div aria-live="polite" className="location-status">
        {conflicts.length ? (
          <ul>
            {conflicts.map((conflict) => (
              <li key={`${conflict.weekday}-${conflict.period}-${conflict.location}`}>
                {CAMP_WEEKDAYS[conflict.weekday - 1]} {conflict.period.toUpperCase()}: {conflict.location} has{" "}
                {conflict.groups.map((group, index) => (
                  <Fragment key={group}>
                    {index ? " and " : ""}ages {group}
                  </Fragment>
                ))}
                . Move one of them to save.
              </li>
            ))}
          </ul>
        ) : missing ? (
          <p>
            {missing} of {locationSlots().length} spots still need a location. You can save now and finish later.
          </p>
        ) : (
          <p>Every group has a location, and nobody is double-booked.</p>
        )}
        {error ? <p className="form-error">{error}</p> : null}
      </div>
      <div className="location-actions">
        <button className="button button-primary" disabled={pending || conflicts.length > 0}>
          {pending ? "Saving…" : weekId ? "Save this week only" : "Save for the whole summer"}
        </button>
        <button className="button" disabled={pending} onClick={copyMonday} type="button">
          Copy Monday to every day
        </button>
        {ownChart ? (
          <button className="button" disabled={pending} onClick={() => save(true)} type="button">
            Go back to the summer chart
          </button>
        ) : null}
      </div>
    </form>
  );
}

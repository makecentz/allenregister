"use client";

import { useState, type ReactNode } from "react";
import { ArrowUpRight, CalendarDays, Clock3, MapPin, UserRound } from "lucide-react";
import { displayDay, type ScheduledItem } from "@/lib/portal-overview";
import { Initials, PortalDialog } from "./portal-ui";

type Props = {
  today: string;
  day: string;
  days: string[];
  setDay: (day: string) => void;
  entries: ScheduledItem[];
  failed: boolean;
  controls: ReactNode;
  back: ReactNode;
  actions: (entry: ScheduledItem, close: () => void) => ReactNode;
};

export function WeekView({ today, day, days, setDay, entries, failed, controls, back, actions }: Props) {
  const [session, setSession] = useState<ScheduledItem | null>(null);
  const list = entries.filter((entry) => entry.day === day);
  const date = displayDay(day, { month: "long", day: "numeric", year: "numeric" });
  return (
    <section id="schedule" className="ab-panel ab-schedule">
      <div className="ab-heading">
        <h2>
          {day === today
            ? "Today’s schedule"
            : displayDay(day, { weekday: "short", month: "short", day: "numeric" })}
        </h2>
        {controls}
      </div>
      <div className="ab-days">
        {days.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={day === key}
            title={displayDay(key, { dateStyle: "full" })}
            data-scheduled={entries.some((entry) => entry.day === key) || undefined}
            onClick={() => setDay(key)}
          >
            <small>{displayDay(key, { weekday: "short" })}</small>
            <b>{Number(key.slice(-2))}</b>
          </button>
        ))}
      </div>
      <div className="ab-slots" key={day} aria-live="polite">
        {failed && <p role="status">Some schedule data could not load.</p>}
        {!failed && !list.length && (
          <div className="ab-quiet">
            <CalendarDays size={28} />
            No sessions scheduled for {displayDay(day)}.
            {entries.length > 0 && (
              <button
                type="button"
                className="ab-link"
                onClick={() => setDay(entries.find((e) => e.day > day)?.day ?? entries[0].day)}
              >
                Show another day
              </button>
            )}
          </div>
        )}
        {list.map((entry) => (
          <button
            className="ab-slot"
            key={entry.session || entry.id}
            type="button"
            onClick={() => setSession(entry)}
          >
            <small>
              <Clock3 size={13} />
              {entry.time}
            </small>
            <strong>{entry.title}</strong>
            <span>
              {entry.leader && <Initials name={entry.leader} />}
              {[entry.leader, entry.location].filter(Boolean).join(" · ") || entry.type}
            </span>
            <ArrowUpRight size={17} />
          </button>
        ))}
      </div>
      {day !== today && back}
      {session && (
        <PortalDialog title="Session details" onClose={() => setSession(null)}>
          <div className="ab-session-info">
            <h3>{session.title}</h3>
            <p>
              <CalendarDays size={19} />
              {date} · {session.time}
            </p>
            {session.schedule && (
              <p>
                <Clock3 size={19} />
                {session.schedule}
              </p>
            )}
            {session.leader && session.type !== "event" && (
              <p>
                <UserRound size={19} />
                {session.leader}
              </p>
            )}
            {session.location && (
              <p>
                <MapPin size={19} />
                {session.location}
              </p>
            )}
          </div>
          <div className="ab-actions">{actions(session, () => setSession(null))}</div>
        </PortalDialog>
      )}
    </section>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  Plus,
  UserRound,
} from "lucide-react";
import { displayDay, shiftDay, type ScheduledItem } from "@/lib/portal-overview";
import { Initials, PortalDialog } from "./portal-ui";

export function RegistrationOptions({ boxOffice }: { boxOffice: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="button button-primary" type="button" onClick={() => setOpen(true)}>
        <Plus size={19} />
        New registration
      </button>
      {open && (
        <PortalDialog title="New registration" onClose={() => setOpen(false)}>
          <p>
            Class and camp registrations use the signed-in household. Share the registration page with the
            customer so they can enroll under their own account.
          </p>
          <div className="ab-results">
            <Link href="/classes">
              Find a class <ArrowUpRight size={17} />
            </Link>
            <Link href="/camp#register">
              Summer camp registration <ArrowUpRight size={17} />
            </Link>
            {boxOffice && (
              <Link href="/admin/box-office">
                Sell event tickets at the box office <ArrowUpRight size={17} />
              </Link>
            )}
          </div>
        </PortalDialog>
      )}
    </>
  );
}

type Props = {
  today: string;
  start: string;
  days: string[];
  entries: ScheduledItem[];
  failed: boolean;
  attendance: boolean;
  catalog: boolean;
  boxOffice: boolean;
};
export function Schedule({ today, start, days, entries, failed, attendance, catalog, boxOffice }: Props) {
  const [day, setDay] = useState(start);
  const [session, setSession] = useState<ScheduledItem | null>(null);
  const list = entries.filter((entry) => entry.day === day);
  const date = displayDay(day, { month: "long", day: "numeric", year: "numeric" });
  const url = (change: number) => `/admin?date=${shiftDay(day, change)}#schedule`;
  return (
    <section id="schedule" className="ab-panel ab-schedule">
      <div className="ab-heading">
        <h2>
          {day === today
            ? "Today’s schedule"
            : displayDay(day, { weekday: "short", month: "short", day: "numeric" })}
        </h2>
        <Link prefetch={false} href={url(-7)} aria-label="Previous week">
          <ChevronLeft size={19} />
        </Link>
        <Link prefetch={false} href={url(7)} aria-label="Next week">
          <ChevronRight size={19} />
        </Link>
      </div>
      <div className="ab-days">
        {days.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={day === key}
            title={displayDay(key, { dateStyle: "full" })}
            onClick={() => setDay(key)}
          >
            <small>{displayDay(key, { weekday: "short" })}</small>
            <b>{Number(key.slice(-2))}</b>
          </button>
        ))}
      </div>
      <div className="ab-slots" key={day}>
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
      {day !== today && (
        <Link
          className="ab-link"
          href="/admin#schedule"
          onClick={() => {
            if (days.includes(today)) setDay(today);
          }}
        >
          Back to today
        </Link>
      )}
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
          <div className="ab-actions">
            {catalog && (
              <Link
                className="button"
                href={`/admin/${session.type === "event" ? "events" : session.type === "camp" ? "camp" : "classes"}/${session.id}`}
              >
                Edit {session.type}
              </Link>
            )}
            {session.type !== "event" && attendance && (
              <Link
                className="button button-primary"
                href={`/admin/attendance?offeringId=${session.id}&date=${day}`}
              >
                View roster
              </Link>
            )}
            {session.type === "event" && boxOffice && (
              <Link href={`/admin/box-office?session=${session.session}`} className="button button-primary">
                Open box office
              </Link>
            )}
          </div>
        </PortalDialog>
      )}
    </section>
  );
}

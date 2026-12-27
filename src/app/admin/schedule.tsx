"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { WeekView } from "@/components/portal/week-view";
import { shiftDay, type ScheduledItem } from "@/lib/portal-overview";
import { PortalDialog } from "@/components/portal/portal-ui";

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
  const url = (change: number) => `/admin?date=${shiftDay(day, change)}#schedule`;
  return (
    <WeekView
      today={today}
      day={day}
      setDay={setDay}
      days={days}
      entries={entries}
      failed={failed}
      controls={
        <>
          <Link prefetch={false} href={url(-7)} aria-label="Previous week">
            <ChevronLeft size={19} />
          </Link>
          <Link prefetch={false} href={url(7)} aria-label="Next week">
            <ChevronRight size={19} />
          </Link>
        </>
      }
      back={
        <Link
          className="ab-link"
          href="/admin#schedule"
          onClick={() => {
            if (days.includes(today)) setDay(today);
          }}
        >
          Back to today
        </Link>
      }
      actions={(session) => (
        <>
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
        </>
      )}
    />
  );
}

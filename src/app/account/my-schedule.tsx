"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { HouseholdCalendar } from "@/lib/account-overview";
import { scheduleFor, shiftDay, weekFor } from "@/lib/portal-overview";
import { WeekView } from "@/components/portal/week-view";

export function MySchedule({
  today,
  calendar,
  failed,
}: {
  today: string;
  calendar: HouseholdCalendar;
  failed: boolean;
}) {
  const [day, setDay] = useState(today);
  const { days } = weekFor(today, day);
  const entries = scheduleFor(days, calendar.programs, calendar.sessions);
  return (
    <WeekView
      today={today}
      days={days}
      day={day}
      setDay={setDay}
      entries={entries}
      failed={failed}
      controls={
        <>
          <button type="button" aria-label="Previous week" onClick={() => setDay(shiftDay(day, -7))}>
            <ChevronLeft size={19} />
          </button>
          <button type="button" aria-label="Next week" onClick={() => setDay(shiftDay(day, 7))}>
            <ChevronRight size={19} />
          </button>
        </>
      }
      back={
        <button type="button" className="ab-link" onClick={() => setDay(today)}>
          Back to today
        </button>
      }
      actions={(entry, close) =>
        entry.type === "event" ? (
          <a className="button button-primary" href="#tickets" onClick={close}>
            Open ticket wallet
          </a>
        ) : (
          <a className="button button-primary" href="#registrations" onClick={close}>
            View registrations
          </a>
        )
      }
    />
  );
}

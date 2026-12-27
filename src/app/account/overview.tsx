import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  ChevronRight,
  Clock3,
  Plus,
  Ticket,
  UsersRound,
} from "lucide-react";
import { Initials, StatNumber } from "@/components/portal/portal-ui";
import { brushes, cards, mural } from "@/components/portal/overview-art";
import { formatEventWhen } from "@/lib/event-times";
import { centerDay, displayDay, dollars } from "@/lib/portal-overview";
import {
  householdCalendar,
  type Registration,
  type Reminder,
  type WalletTicket,
} from "@/lib/account-overview";
import type { AccountData } from "./account-data";
import { MySchedule } from "./my-schedule";

export function AccountSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <a href="#dashboard" className="ab-link my-back">
        <ArrowLeft size={16} /> Dashboard
      </a>
      <header className="my-heading">
        <h1>{title}</h1>
        {action}
      </header>
      <div className="my-detail">{children}</div>
    </>
  );
}

export function Status({ state }: { state: string }) {
  return (
    <span className="ab-status" data-state={state}>
      {state.replaceAll("_", " ")}
    </span>
  );
}

export function Unavailable() {
  return (
    <p role="status" className="form-error">
      These records couldn’t load. Please refresh the page to try again.
    </p>
  );
}

export function RegistrationInfo({ row }: { row: Registration }) {
  const item = row.catalog_items;
  const participant = [row.participants?.first_name, row.participants?.last_name].filter(Boolean).join(" ");
  const dates = item?.starts_on
    ? displayDay(item.starts_on) +
      (item.ends_on && item.ends_on !== item.starts_on
        ? " – " + displayDay(item.ends_on, { month: "short", day: "numeric", year: "numeric" })
        : ", " + item.starts_on.slice(0, 4))
    : "";
  return (
    <>
      <Initials name={participant || item?.title || "Allens Lane"} />
      <span className="my-label">
        <strong>{item?.title || "Allens Lane registration"}</strong>
        <small>
          {[participant, dates || (item?.item_type === "camp" ? "Summer camp" : "Class")]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
      <Status state={row.status} />
    </>
  );
}

export function TicketInfo({ row }: { row: WalletTicket }) {
  const type = row.ticket_types;
  const session = type?.catalog_sessions;
  return (
    <>
      <span className="my-ticket-icon">
        <Ticket size={22} />
      </span>
      <span className="my-label">
        <strong>{session?.catalog_items?.title || "Allens Lane event"}</strong>
        <small>{formatEventWhen(session ?? {})}</small>
        <small>
          {type?.name || "Admission"} · {row.status.replaceAll("_", " ")}
        </small>
      </span>
    </>
  );
}

function PanelHeading({ title, href }: { title: string; href: string }) {
  return (
    <div className="ab-heading">
      <h2>{title}</h2>
      <a href={href} className="ab-link">
        View all <ArrowRight size={15} />
      </a>
    </div>
  );
}

function TicketArt() {
  return (
    <svg className="illustration" viewBox="0 0 110 100" aria-hidden="true">
      <g transform="rotate(13 54 50)">
        <path
          fill="#763eaa"
          d="M15 17h78q6 0 6 6v14a8 8 0 0 0 0 16v13q0 6-6 6H15q-6 0-6-6V53a8 8 0 0 0 0-16V23q0-6 6-6Z"
        />
        <path stroke="#ecd8ff" strokeWidth="3" strokeDasharray="5 4" d="M75 17v55" />
      </g>
      <g transform="rotate(-13 53 54)">
        <path
          fill="#bb1b40"
          d="M16 34h77q6 0 6 6v14a8 8 0 0 0 0 16v13q0 6-6 6H16q-6 0-6-6V70a8 8 0 0 0 0-16V40q0-6 6-6Z"
        />
        <path
          fill="#f84452"
          d="M16 30h77q6 0 6 6v14a8 8 0 0 0 0 16v13q0 6-6 6H16q-6 0-6-6V66a8 8 0 0 0 0-16V36q0-6 6-6Z"
        />
        <path stroke="#ffe4d6" strokeWidth="3" strokeDasharray="5 4" d="M72 30v55" />
        <path fill="#ffe370" d="m42 38 6 12 14 2-10 10 2 14-12-7-13 7 3-14-10-10 14-2Z" />
      </g>
    </svg>
  );
}

export function Overview({ data, reminders }: { data: AccountData; reminders: Reminder[] }) {
  const { participants, registrations, tickets, credit, activeMemberships, unavailable } = data;
  const today = centerDay(new Date().toISOString());
  const membership = activeMemberships[0];
  const first = data.fullName.trim().split(/\s+/)[0];
  const stats = [
    {
      title: "Participants",
      value: participants?.length,
      art: <UsersRound className="illustration" strokeWidth={1.5} />,
      href: "#household",
      hint: "Manage household",
    },
    {
      title: "Registrations",
      value: unavailable.registrations ? null : registrations.length,
      art: brushes,
      href: "#registrations",
      hint: "Classes & camp",
    },
    {
      title: "Event tickets",
      value: unavailable.tickets ? null : tickets.length,
      art: <TicketArt />,
      href: "#tickets",
      hint: "Open ticket wallet",
    },
    {
      title: "Account credit",
      value: credit.unavailable ? null : credit.availableCents,
      art: cards,
      href: "#account-credit",
      hint: "Available to spend",
    },
  ];
  return (
    <>
      <header className="my-heading">
        <h1>{first ? "Welcome, " + first : "My dashboard"}</h1>
        <div>
          <span className="ab-today">
            <CalendarDays size={18} /> {displayDay(today, { dateStyle: "full" })}
          </span>
          <Link className="button button-primary" href="/classes">
            <Plus size={18} /> Browse classes
          </Link>
        </div>
      </header>
      <section className="ab-metrics" aria-label="My account overview">
        {stats.map(({ title, value, art, href, hint }) => (
          <article key={href}>
            <h2>
              <a href={href}>{title}</a>
            </h2>
            <strong
              data-long={
                (href === "#account-credit" && value != null && dollars(value).length > 6) || undefined
              }
            >
              {value == null ? (
                "—"
              ) : href === "#account-credit" ? (
                dollars(value)
              ) : (
                <StatNumber value={value} />
              )}
            </strong>
            <small>{hint}</small>
            {art}
          </article>
        ))}
      </section>
      <div className="ab-board">
        <div className="ab-stack">
          {!!reminders.length && (
            <section className="ab-panel my-reminders">
              <div className="ab-heading">
                <h2>Reminders</h2>
              </div>
              {reminders.map(({ href, label }) => (
                <a href={href} key={href}>
                  <Clock3 size={17} /> {label}
                  <ChevronRight size={17} />
                </a>
              ))}
            </section>
          )}
          <section className="ab-panel">
            <PanelHeading title="Recent registrations" href="#registrations" />
            {unavailable.registrations ? (
              <Unavailable />
            ) : registrations.length ? (
              registrations.slice(0, 3).map((row) => (
                <a className="my-row" href="#registrations" key={row.id}>
                  <RegistrationInfo row={row} />
                  <ChevronRight size={16} />
                </a>
              ))
            ) : (
              <div className="my-new">
                <h3>Find your next class</h3>
                <p>Explore classes and summer camp for your household.</p>
                <div>
                  <Link href="/classes" className="button">
                    Classes
                  </Link>
                  <Link href="/camp" className="button">
                    Summer camp
                  </Link>
                </div>
              </div>
            )}
          </section>
          <section className="ab-panel">
            <PanelHeading title="Ticket wallet" href="#tickets" />
            {unavailable.tickets ? (
              <Unavailable />
            ) : tickets.length ? (
              tickets.slice(0, 2).map((row) => (
                <Link className="my-row" key={row.id} href={"/account/tickets/" + row.id}>
                  <TicketInfo row={row} />
                  <span className="ab-link">
                    Open pass <ChevronRight size={15} />
                  </span>
                </Link>
              ))
            ) : (
              <div className="my-empty">
                <Ticket size={26} />
                <span>Event tickets will appear here after purchase.</span>
                <Link className="ab-link" href="/events">
                  Browse events <ArrowRight size={15} />
                </Link>
              </div>
            )}
          </section>
        </div>
        <div className="ab-stack">
          <MySchedule
            calendar={householdCalendar(registrations, tickets)}
            today={today}
            failed={unavailable.registrations || unavailable.tickets}
          />
          <section className="ab-panel">
            <PanelHeading title="Membership" href="#membership" />
            {unavailable.memberships ? (
              <Unavailable />
            ) : (
              <a href="#membership" className="my-membership">
                {mural}
                <small>
                  <BadgeCheck size={16} /> Allens Lane
                </small>
                <strong>{membership?.title || "Become a member"}</strong>
                <span>
                  {membership
                    ? "Active until " + displayDay(centerDay(membership.expires_at), { dateStyle: "medium" })
                    : "Explore membership options"}
                </span>
              </a>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

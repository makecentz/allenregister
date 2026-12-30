"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  CircleDollarSign,
  Clock3,
  Gift,
  GraduationCap,
  Heart,
  LayoutDashboard,
  ReceiptText,
  Search,
  ShieldCheck,
  Ticket,
  UsersRound,
  Wallet,
} from "lucide-react";
import { PortalFrame, type PortalGroup, type PortalItem } from "@/components/portal/frame";
import { PortalDialog } from "@/components/portal/portal-ui";
import type { Reminder } from "@/lib/account-overview";

const groups = [
  {
    title: "My Allens Lane",
    items: [
      ["#dashboard", "Dashboard", LayoutDashboard],
      ["#registrations", "Registrations", BookOpen],
      ["#tickets", "Ticket wallet", Ticket],
      ["#waitlists", "Waitlists", Clock3],
    ],
  },
  {
    title: "Household",
    items: [
      ["#household", "Profile & family", UsersRound],
      ["#membership", "Membership", BadgeCheck],
      ["#scholarships", "Scholarships", GraduationCap],
    ],
  },
  {
    title: "Payments",
    items: [
      ["#account-credit", "Account credit", Wallet],
      ["#payment-plans", "Payment plans", CircleDollarSign],
      ["#orders", "Order history", ReceiptText],
      ["#gift-certificates", "Gift certificates", Gift],
      ["#donations", "Donations", Heart],
    ],
  },
] as const satisfies PortalGroup[];
type Anchor = (typeof groups)[number]["items"][number][0];
export type AccountViews = Record<Anchor, ReactNode>;
const items = groups.flatMap((group) => group.items as PortalItem[]);
const explore = [
  ["/classes", "Classes"],
  ["/instructors", "Instructors"],
  ["/camp", "Summer camp"],
  ["/events", "Events"],
  ["/shop", "Shop"],
  ["/memberships", "Memberships"],
  ["/donate", "Donate"],
  ["/gift-certificates", "Buy a gift certificate"],
  ["/scholarships", "Apply for a scholarship"],
];

type SearchEntry = { href: string; label: string; detail: string };
function AccountSearch({ records, close }: { records: SearchEntry[]; close: () => void }) {
  const [text, setText] = useState("");
  const q = text.trim().toLowerCase();
  const links = [
    ...items.map(([href, label]) => ({ href, label, detail: "My account" })),
    ...explore.map(([href, label]) => ({ href, label, detail: "Explore" })),
    ...(q ? records : []),
  ].filter((entry) => entry.label.toLowerCase().includes(q));
  return (
    <PortalDialog title="Search my account" onClose={close}>
      <label className="ab-search-field">
        <Search size={18} />
        <input
          autoFocus
          type="search"
          aria-label="Search my account"
          maxLength={120}
          placeholder="Registrations, tickets, account pages…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="ab-results" aria-live="polite">
        {q && !links.length && <p>No matching account records or pages.</p>}
        {q && (
          <Link href={"/classes?q=" + encodeURIComponent(text.trim())} onClick={close}>
            Search the class catalog for “{text.trim()}” <ArrowUpRight size={17} />
          </Link>
        )}
        {links.map(({ href, label, detail }, i) =>
          href.startsWith("#") ? (
            <a key={href + i} href={href} onClick={close}>
              {label}
              <small>{detail}</small>
            </a>
          ) : (
            <Link key={href + i} href={href} onClick={close}>
              {label}
              <small>{detail}</small>
            </Link>
          ),
        )}
      </div>
    </PortalDialog>
  );
}

function onFragmentChange(notify: () => void) {
  window.addEventListener("hashchange", notify);
  window.addEventListener("popstate", notify);
  return () => {
    window.removeEventListener("hashchange", notify);
    window.removeEventListener("popstate", notify);
  };
}

type AccountProps = {
  name: string;
  staffRole?: string;
  member: boolean;
  reminders: Reminder[];
  records: SearchEntry[];
  views: AccountViews;
  notices: ReactNode;
};

export function AccountShell({ name, staffRole, member, reminders, records, views, notices }: AccountProps) {
  // Keep existing email links, action redirects and browser history usable. The
  // server renders the sections too, so native fragments work before hydration.
  const hash = useSyncExternalStore(
    onFragmentChange,
    () => window.location.hash,
    () => null,
  );
  const selected = items.find(([href]) => href === hash)?.[0] ?? "#dashboard";
  // A customer may be waiting here while a super admin grants access.
  // Leave personal forms and staff deliberately viewing My account alone.
  useEffect(() => {
    if (staffRole || selected !== "#dashboard") return;
    const controller = new AbortController();
    let pending = false;
    function viewingDashboard() {
      return !controller.signal.aborted && !document.hidden &&
        (!window.location.hash || window.location.hash === "#dashboard");
    }
    async function checkAccess() {
      if (pending || !viewingDashboard()) return;
      pending = true;
      try {
        const response = await fetch("/account/access", { cache: "no-store", signal: controller.signal });
        if (response.ok && (await response.json()).dashboard === "/admin" && viewingDashboard()) {
          window.location.replace("/admin");
        }
      } catch {
        // Navigating away or temporarily offline. Keep the existing page.
      } finally {
        pending = false;
      }
    }
    const timer = window.setInterval(checkAccess, 30_000);
    window.addEventListener("focus", checkAccess);
    document.addEventListener("visibilitychange", checkAccess);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", checkAccess);
      document.removeEventListener("visibilitychange", checkAccess);
    };
  }, [staffRole, selected]);

  const main = useRef<HTMLElement>(null);
  const previous = useRef(selected);
  useEffect(() => {
    if (previous.current === selected) return;
    previous.current = selected;
    main.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [selected]);
  return (
    <PortalFrame
      name={name}
      role={member ? "Member" : "My account"}
      home="/account"
      groups={groups}
      selected={selected}
      shortcuts={staffRole ? [["/admin", "Staff dashboard", ShieldCheck]] : []}
      findLabel="Search my account…"
      search={(close) => <AccountSearch records={records} close={close} />}
      hasAlerts={reminders.length > 0}
      alertLabel="Account reminders"
      alerts={
        <>
          <strong>Account reminders</strong>
          {reminders.length ? (
            reminders.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
                <ArrowUpRight size={16} />
              </a>
            ))
          ) : (
            <p>You’re all caught up.</p>
          )}
        </>
      }
      accountLinks={
        <>
          <a href="#household">Profile &amp; family</a>
          <a href="#membership">My membership</a>
          {staffRole && <Link href="/admin">Open staff dashboard</Link>}
          {staffRole === "super_admin" && <Link href="/admin/staff">Admins &amp; permissions</Link>}
        </>
      }
    >
      <main className="my-account" ref={main} tabIndex={-1}>
        {notices}
        <div className="my-views" data-ready={hash !== null || undefined}>
          {Object.entries(views).map(([href, content]) => (
            <div
              className="my-view"
              key={href}
              id={href.slice(1)}
              hidden={hash !== null && selected !== href}
            >
              {content}
            </div>
          ))}
        </div>
        <footer className="my-footer">
          <div>
            {explore.slice(0, 7).map(([href, label]) => (
              <Link key={href} href={href}>
                {label}
              </Link>
            ))}
          </div>
          <div>
            <span>Allens Lane Art Center · 601 W Allens Lane · Philadelphia, PA 19119</span>
            <a href="mailto:tara@allenslane.org">Contact</a>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/refunds">Refunds</Link>
            <Link href="/camp-waiver">Camp waiver</Link>
          </div>
        </footer>
      </main>
    </PortalFrame>
  );
}

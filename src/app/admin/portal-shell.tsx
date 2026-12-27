"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Bell,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardCheck,
  Drama,
  Globe,
  Grid2X2,
  LayoutDashboard,
  Menu,
  PanelLeft,
  Palette,
  Search,
  Settings,
  SquareCheckBig,
  TentTree,
  Ticket,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { CartLink } from "@/components/cart";
import type { StaffTool } from "./navigation";
import type { PortalTask } from "./portal-data";
import { searchPortal, type SearchMatch } from "./portal-search";
import { Initials, PortalDialog } from "./portal-ui";

type NavItem = [path: string, name: string, icon: LucideIcon];
const sections: { title: string; items: NavItem[] }[] = [
  {
    title: "Workspace",
    items: [
      ["", "Dashboard", LayoutDashboard],
      ["/customers", "Customers", UsersRound],
      ["/tasks", "Tasks", SquareCheckBig],
      ["#schedule", "Calendar", CalendarDays],
    ],
  },
  {
    title: "Programs",
    items: [
      ["/classes", "Classes", Palette],
      ["/camp", "Summer camp", TentTree],
      ["/events", "Events", Drama],
      ["/box-office", "Box office", Ticket],
      ["/attendance", "Attendance", ClipboardCheck],
    ],
  },
  {
    title: "Business",
    items: [
      ["/memberships", "Memberships", BadgeCheck],
      ["/financials", "Financials", Wallet],
      ["/reports", "Reports", ChartNoAxesCombined],
      ["#tools", "All tools", Grid2X2],
    ],
  },
];

type Props = {
  children: ReactNode;
  tools: StaffTool[];
  name: string;
  superAdmin: boolean;
  tasks: PortalTask[];
  dueCount: number;
  today: string;
  overdue: number | null;
  upcoming: number | null;
  taskError: boolean;
};

function PortalSearch({ tools, close }: { tools: StaffTool[]; close: () => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ q: string; rows: SearchMatch[]; failed?: boolean }>();
  const q = text.trim();
  const toolsFound = [...tools, { href: "/admin/tasks", title: "Tasks & reminders" }]
    .filter((item) => item.title.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 5);
  const matches = result?.q === q ? result.rows : [];
  useEffect(() => {
    if (q.length < 2) return;
    let live = true;
    const handle = setTimeout(() => {
      searchPortal(q)
        .then((rows) => {
          if (live) setResult({ q, rows });
        })
        .catch(() => {
          if (live) setResult({ q, rows: [], failed: true });
        });
    }, 280);
    return () => {
      live = false;
      clearTimeout(handle);
    };
  }, [q]);
  return (
    <PortalDialog title="Search" onClose={close}>
      <label className="ab-search-field">
        <Search size={19} />
        <input
          autoFocus
          aria-label="Search staff portal"
          value={text}
          placeholder="Find a customer, program or tool"
          maxLength={80}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div
        aria-live="polite"
        className="ab-results"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) close();
        }}
      >
        {q.length >= 2 && result?.q !== q && <p>Searching…</p>}
        {q.length >= 2 && result?.q === q && result.failed && <p>Search is unavailable. Try again.</p>}
        {matches.map((item) => (
          <Link key={item.href} href={item.href}>
            {item.title}
            <small>{item.section}</small>
          </Link>
        ))}
        {toolsFound.map((item) => (
          <Link key={item.href} href={item.href}>
            {item.title}
            <small>Tool</small>
          </Link>
        ))}
        {result?.q === q && !result.failed && !matches.length && !toolsFound.length && <p>No matches found.</p>}
        {q && tools.some((t) => t.href === "/admin/customers") && (
          <Link href={`/admin/customers?q=${encodeURIComponent(q)}`}>
            Search all customer accounts <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
    </PortalDialog>
  );
}

export function PortalShell({
  children,
  tools,
  name,
  superAdmin,
  tasks,
  dueCount,
  today,
  overdue,
  upcoming,
  taskError,
}: Props) {
  const pathname = usePathname();
  const [compact, setCompact] = useState(false);
  const [popup, setPopup] = useState<"account" | "alerts" | "search" | "mobile" | "tools" | null>(null);
  const bar = useRef<HTMLElement>(null);
  const nav = useRef<HTMLElement>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const close = () => setPopup(null);
  const allowed = new Set(tools.map((item) => item.href));
  const visible = sections
    .map(({ title, items }) => ({
      title,
      items: items.filter(([p]) => {
        if (p === "#schedule")
          return (
            allowed.has("/admin/reports") || allowed.has("/admin/classes") || allowed.has("/admin/attendance")
          );
        return !p || p === "/tasks" || p === "#tools" || allowed.has("/admin" + p);
      }),
    }))
    .filter((group) => group.items.length);
  const selected =
    visible
      .flatMap((group) => group.items)
      .find(
        ([p]) =>
          p && !p.startsWith("#") && (pathname === "/admin" + p || pathname.startsWith("/admin" + p + "/")),
      )?.[0] ?? (pathname === "/admin" ? "" : "#tools");
  useEffect(() => {
    const panel = modal.current!;
    if (popup === "mobile") panel.showModal();
    else panel.close();
    const keydown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) close();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        setPopup("search");
      }
    };
    const outside = (e: PointerEvent) => {
      if ((popup === "account" || popup === "alerts") && !bar.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("keydown", keydown);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("pointerdown", outside);
    };
  }, [popup]);
  useEffect(() => {
    const root = nav.current!;
    const move = () => {
      const active = root.querySelector<HTMLElement>('[aria-current="page"]');
      if (active) root.style.setProperty("--active-top", active.offsetTop + "px");
    };
    move();
    const observer = new ResizeObserver(move);
    observer.observe(root);
    return () => observer.disconnect();
  }, [selected, tools]);
  const navigation = (mobile: boolean) => (
    <>
      <div className="ab-brand">
        <Link href="/admin" onClick={close}>
          <Image
            alt="Allens Lane Art Center"
            src="/allens-lane-art-center-logo.png"
            width={126}
            height={78}
            loading="eager"
          />
        </Link>
        <button
          className="ab-icon"
          type="button"
          aria-label={mobile ? "Close navigation" : compact ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => (mobile ? close() : setCompact(!compact))}
        >
          {mobile ? <X size={20} /> : <PanelLeft size={19} />}
        </button>
      </div>
      <nav ref={mobile ? undefined : nav} aria-label="Staff tools">
        {!mobile && <i className="ab-highlight" />}
        {visible.map((group) => (
          <section key={group.title}>
            <p>{group.title}</p>
            {group.items.map(([path, label, Icon]) => {
              const content = (
                <>
                  <Icon size={20} />
                  <span>{label}</span>
                  {path === "/tasks" && !!dueCount && <b>{dueCount > 99 ? "99+" : dueCount}</b>}
                </>
              );
              const current = selected === path ? "page" : undefined;
              return path === "#tools" ? (
                <button
                  className="ab-nav"
                  type="button"
                  key={path}
                  aria-current={current}
                  title={label}
                  aria-label={label}
                  onClick={() => setPopup("tools")}
                >
                  {content}
                </button>
              ) : (
                <Link
                  className="ab-nav"
                  href={"/admin" + path}
                  aria-current={current}
                  key={path}
                  title={label}
                  onClick={close}
                  aria-label={label}
                >
                  {content}
                </Link>
              );
            })}
          </section>
        ))}
      </nav>
      <div className="ab-rail-end">
        <Link
          className="ab-nav"
          href={superAdmin ? "/admin/staff" : "/account"}
          onClick={close}
          title={superAdmin ? "Staff settings" : "My account"}
        >
          <Settings size={20} />
          <span>{superAdmin ? "Staff settings" : "My account"}</span>
        </Link>
        <Link className="ab-nav" href="/" title="View website">
          <Globe size={20} />
          <span>View website</span>
          <ArrowUpRight size={16} />
        </Link>
      </div>
    </>
  );
  return (
    <div
      className={`ab-shell${compact ? " ab-compact" : ""}${pathname.endsWith("/design") || pathname.endsWith("/pos") ? " ab-focus" : ""}`}
    >
      <a className="ab-skip" href="#staff-content">
        Skip to content
      </a>
      <aside className="ab-rail">{navigation(false)}</aside>
      <dialog
        ref={modal}
        className="ab-drawer"
        aria-label="Staff navigation"
        onCancel={close}
        onClick={(e) => {
          if (e.target === modal.current) close();
        }}
      >
        <div className="ab-rail">{navigation(true)}</div>
      </dialog>
      <header className="ab-toolbar" ref={bar}>
        <button
          type="button"
          className="ab-icon ab-menu"
          aria-label="Open navigation"
          onClick={() => setPopup("mobile")}
        >
          <Menu />
        </button>
        <button
          type="button"
          className="ab-find"
          aria-label="Search staff portal"
          onClick={() => setPopup("search")}
        >
          <Search size={19} />
          <span>
            {allowed.has("/admin/customers") && allowed.has("/admin/classes")
              ? "Search customers, classes, events…"
              : "Search the staff portal…"}
          </span>
          <kbd>Ctrl K</kbd>
        </button>
        <CartLink />
        <button
          className="ab-icon ab-bell"
          type="button"
          aria-label="Task reminders"
          aria-expanded={popup === "alerts"}
          onClick={() => setPopup(popup === "alerts" ? null : "alerts")}
        >
          <Bell size={20} />
          {tasks.length > 0 && <i />}
        </button>
        <button
          className="ab-me"
          type="button"
          aria-label="Account menu"
          aria-expanded={popup === "account"}
          onClick={() => setPopup(popup === "account" ? null : "account")}
        >
          <Initials name={name} />
          <span>
            <strong>{name}</strong>
            <small>{superAdmin ? "Super admin" : "Administrator"}</small>
          </span>
          <ChevronDown size={16} />
        </button>
        {popup === "alerts" && (
          <div className="ab-pop ab-results" onClick={close}>
            <strong>Tasks & reminders</strong>
            {taskError ? (
              <p>Could not load tasks.</p>
            ) : !tasks.length ? (
              <p>No tasks due today or overdue.</p>
            ) : null}
            {tasks.map((task) => (
              <Link key={task.id} href={`/admin/tasks?view=mine&task=${task.id}`}>
                {task.title}
                <small>{task.due_on < today ? "Overdue" : "Today"}</small>
              </Link>
            ))}
            {overdue !== null && upcoming !== null && (
              <p>
                {overdue} overdue · {upcoming} due in the next 7 days
              </p>
            )}
            <Link href="/admin/tasks?view=mine">
              All my tasks <ArrowUpRight size={16} />
            </Link>
          </div>
        )}
        {popup === "account" && (
          <div
            className="ab-pop ab-results"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a")) close();
            }}
          >
            <Link href="/account">My account</Link>
            <Link href="/">
              View website <ArrowUpRight size={16} />
            </Link>
            <form method="post" action="/auth/logout">
              <button type="submit">Sign out</button>
            </form>
          </div>
        )}
      </header>
      <div id="staff-content" tabIndex={-1}>
        {children}
      </div>
      {popup === "search" && <PortalSearch tools={tools} close={close} />}
      {popup === "tools" && (
        <PortalDialog title="All tools" onClose={close} wide>
          <div className="ab-all-tools">
            <Link href="/admin/tasks" onClick={close}>
              Tasks & reminders
            </Link>
            {tools.map((tool) => (
              <Link href={tool.href} key={tool.href} onClick={close}>
                {tool.title}
                {tool.pro && <small>Pro</small>}
              </Link>
            ))}
          </div>
        </PortalDialog>
      )}
    </div>
  );
}

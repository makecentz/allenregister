"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardCheck,
  Drama,
  Grid2X2,
  LayoutDashboard,
  Palette,
  Search,
  Settings,
  SquareCheckBig,
  TentTree,
  Ticket,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { PortalFrame, type PortalGroup } from "@/components/portal/frame";
import type { StaffTool } from "./navigation";
import type { PortalTask } from "./portal-data";
import { searchPortal, type SearchMatch } from "./portal-search";
import { PortalDialog } from "@/components/portal/portal-ui";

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
        {result?.q === q && !result.failed && !matches.length && !toolsFound.length && (
          <p>No matches found.</p>
        )}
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
  const toHref = (path: string) => (path === "#tools" ? path : "/admin" + path);
  const groups: PortalGroup[] = visible.map(({ title, items }) => ({
    title,
    items: items.map(([path, label, icon]) => [toHref(path), label, icon, path === "/tasks" ? dueCount : 0]),
  }));
  return (
    <PortalFrame
      home="/admin"
      name={name}
      role={superAdmin ? "Super admin" : "Administrator"}
      groups={groups}
      selected={toHref(selected)}
      shortcuts={[
        superAdmin ? ["/admin/staff", "Staff settings", Settings] : ["/account", "My account", Settings],
      ]}
      focus={pathname.endsWith("/design") || pathname.endsWith("/pos")}
      findLabel={
        allowed.has("/admin/customers") && allowed.has("/admin/classes")
          ? "Search customers, classes, events…"
          : "Search the staff portal…"
      }
      search={(close) => <PortalSearch tools={tools} close={close} />}
      accountLinks={<Link href="/account">My account</Link>}
      alertLabel="Task reminders"
      hasAlerts={tasks.length > 0}
      alerts={
        <>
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
        </>
      }
      tools={
        <>
          <Link href="/admin/tasks">Tasks & reminders</Link>
          {tools.map((tool) => (
            <Link href={tool.href} key={tool.href}>
              {tool.title}
              {tool.pro && <small>Pro</small>}
            </Link>
          ))}
        </>
      }
    >
      {children}
    </PortalFrame>
  );
}

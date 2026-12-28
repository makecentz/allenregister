"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { startTransition, useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Boxes,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardCheck,
  Drama,
  FileChartColumn,
  Gift,
  GraduationCap,
  Grid2X2,
  HandCoins,
  History,
  LayoutDashboard,
  ListOrdered,
  Mail,
  Newspaper,
  PackageCheck,
  Palette,
  Pin,
  ReceiptText,
  ScanLine,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  SquareCheckBig,
  TentTree,
  Ticket,
  TicketPercent,
  UsersRound,
  Wallet,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { PortalFrame, type PortalGroup, type PortalItem } from "@/components/portal/frame";
import type { StaffTool } from "./navigation";
import { saveSidebarPins } from "./sidebar-actions";
import { FIXED_TOOLS, togglePin } from "./sidebar-pins";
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
    // Filled from the pins each person picks in All tools.
    items: [],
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

const pinIcons: Record<string, LucideIcon> = {
  "/admin/classes": Palette,
  "/admin/camp": TentTree,
  "/admin/events": Drama,
  "/admin/ticket-orders": ReceiptText,
  "/admin/box-office": Ticket,
  "/admin/account-credit": WalletCards,
  "/admin/mailer": Newspaper,
  "/admin/check-in": ScanLine,
  "/admin/attendance": ClipboardCheck,
  "/admin/waitlist": ListOrdered,
  "/admin/communications": Mail,
  "/admin/reports/builder": FileChartColumn,
  "/admin/products": ShoppingBag,
  "/admin/inventory": Boxes,
  "/admin/inventory/receive": PackageCheck,
  "/admin/orders": ReceiptText,
  "/admin/instructors": GraduationCap,
  "/admin/funds": Gift,
  "/admin/promo-codes": TicketPercent,
  "/admin/scholarships": HandCoins,
  "/admin/payment-plans": CalendarDays,
  "/admin/audit-log": History,
  "/admin/staff": ShieldCheck,
};

type Props = {
  children: ReactNode;
  tools: StaffTool[];
  savedPins: string[];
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

function ToolTile({
  tool,
  pinned,
  onPin,
}: {
  tool: Pick<StaffTool, "href" | "title" | "pro">;
  pinned: boolean;
  onPin: (href: string) => void;
}) {
  return (
    <div className="ab-tool">
      <Link href={tool.href}>
        {tool.title}
        {tool.pro && <small>Pro</small>}
      </Link>
      {FIXED_TOOLS.includes(tool.href) ? (
        <span className="ab-pin" role="img" aria-label="Always in the sidebar" title="Always in the sidebar">
          <Pin size={17} />
        </span>
      ) : (
        <button
          type="button"
          className="ab-pin"
          aria-pressed={pinned}
          aria-label={`Pin ${tool.title} to the sidebar`}
          title={pinned ? "Unpin from the sidebar" : "Pin to the sidebar"}
          onClick={() => onPin(tool.href)}
        >
          <Pin size={17} />
        </button>
      )}
    </div>
  );
}

export function PortalShell({
  children,
  tools,
  savedPins,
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
  const [pins, setPins] = useState(savedPins);
  const [pinError, setPinError] = useState(false);
  const pin = (href: string) => {
    setPins(togglePin(pins, href));
    setPinError(false);
    startTransition(async () => {
      const saved = await saveSidebarPins(togglePin(pins, href)).catch(() => false);
      if (saved) return;
      // Undo only this change, in case other pins were changed while it was saving.
      startTransition(() => {
        setPins((now) => {
          const others = now.filter((item) => item !== href);
          const place = pins.indexOf(href);
          return place < 0 ? others : others.toSpliced(place, 0, href);
        });
        setPinError(true);
      });
    });
  };
  const allowed = new Set(tools.map((item) => item.href));
  const groups: PortalGroup[] = sections
    .map(({ title, items }) => ({
      title,
      items:
        title === "Programs"
          ? pins.flatMap((href): PortalItem[] => {
              const tool = tools.find((item) => item.href === href);
              return tool ? [[href, tool.title, pinIcons[href] ?? Pin]] : [];
            })
          : items
              .filter(([p]) => {
                if (p === "#schedule")
                  return (
                    allowed.has("/admin/reports") ||
                    allowed.has("/admin/classes") ||
                    allowed.has("/admin/attendance")
                  );
                return !p || p === "/tasks" || p === "#tools" || allowed.has("/admin" + p);
              })
              .map(([path, label, icon]): PortalItem => [
                path === "#tools" ? path : "/admin" + path,
                label,
                icon,
                path === "/tasks" ? dueCount : 0,
              ]),
    }))
    .filter((group) => group.items.length);
  // The longest match wins, so Report builder is not also counted as Reports.
  const selected =
    pathname === "/admin"
      ? "/admin"
      : (groups
          .flatMap((group) => group.items.map(([href]) => href))
          .filter((href) => href !== "/admin" && (pathname === href || pathname.startsWith(href + "/")))
          .sort((a, b) => b.length - a.length)[0] ?? "#tools");
  return (
    <PortalFrame
      home="/admin"
      name={name}
      role={superAdmin ? "Super admin" : "Administrator"}
      groups={groups}
      selected={selected}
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
          <p className="ab-pin-help">Use the pins to choose what shows under Programs in your sidebar.</p>
          <p className="ab-pin-error" role="alert">
            {pinError && "That pin could not be saved. Try again."}
          </p>
          <div className="ab-all-tools">
            {[{ href: "/admin/tasks", title: "Tasks & reminders" }, ...tools].map((tool) => (
              <ToolTile key={tool.href} tool={tool} pinned={pins.includes(tool.href)} onPin={pin} />
            ))}
          </div>
        </>
      }
    >
      {children}
    </PortalFrame>
  );
}

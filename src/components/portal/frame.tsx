"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Bell,
  ChevronDown,
  Globe,
  Menu,
  PanelLeft,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";
import { CartLink } from "@/components/cart";
import { Initials, PortalDialog } from "./portal-ui";

export type PortalItem = [href: string, label: string, icon: LucideIcon, count?: number];
export type PortalGroup = { title: string; items: PortalItem[] };

type FrameProps = {
  children: ReactNode;
  home: "/admin" | "/account";
  name: string;
  role: string;
  groups: PortalGroup[];
  selected: string;
  shortcuts: PortalItem[];
  focus?: boolean;
  findLabel: string;
  search: (close: () => void) => ReactNode;
  alerts: ReactNode;
  alertLabel: string;
  hasAlerts: boolean;
  accountLinks: ReactNode;
  tools?: ReactNode;
};

function PortalLink({ href, ...props }: React.ComponentPropsWithoutRef<"a"> & { href: string }) {
  // Account sections use native fragments, including links sent by email.
  return href.startsWith("#") ? <a href={href} {...props} /> : <Link href={href} {...props} />;
}

export function PortalFrame({
  children,
  home,
  name,
  role,
  groups,
  selected,
  shortcuts,
  focus,
  findLabel,
  search,
  alerts,
  alertLabel,
  hasAlerts,
  accountLinks,
  tools,
}: FrameProps) {
  const area = home === "/admin" ? "Staff" : "Account";
  const contentId = home === "/admin" ? "staff-content" : "account-content";
  const [compact, setCompact] = useState(false);
  const [popup, setPopup] = useState<"account" | "alerts" | "search" | "mobile" | "tools" | null>(null);
  const bar = useRef<HTMLElement>(null);
  const nav = useRef<HTMLElement>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const close = () => setPopup(null);

  useEffect(() => {
    const panel = modal.current!;
    if (popup === "mobile") panel.showModal();
    else panel.close();
    const keydown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) close();
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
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
  }, [selected, groups]);
  const navigation = (mobile: boolean) => (
    <>
      <div className="ab-brand">
        <PortalLink href={home === "/account" ? "#dashboard" : home} onClick={close}>
          <Image
            alt="Allens Lane Art Center"
            src="/allens-lane-art-center-logo.png"
            width={126}
            height={78}
            loading="eager"
          />
        </PortalLink>
        <button
          className="ab-icon"
          type="button"
          aria-label={mobile ? "Close navigation" : compact ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => (mobile ? close() : setCompact(!compact))}
        >
          {mobile ? <X size={20} /> : <PanelLeft size={19} />}
        </button>
      </div>
      <nav
        ref={mobile ? undefined : nav}
        aria-label={area === "Staff" ? "Staff tools" : "Account navigation"}
      >
        {!mobile && <i className="ab-highlight" />}
        {groups.map((group) => (
          <section key={group.title}>
            <p>{group.title}</p>
            {group.items.map(([href, label, Icon, count]) => {
              const content = (
                <>
                  <Icon size={20} />
                  <span>{label}</span>
                  {!!count && <b>{count > 99 ? "99+" : count}</b>}
                </>
              );
              const current = selected === href ? "page" : undefined;
              const attrs = {
                className: "ab-nav",
                title: label,
                "aria-label": label,
                "aria-current": current,
              } as const;
              return href === "#tools" && tools ? (
                <button type="button" key={href} {...attrs} onClick={() => setPopup("tools")}>
                  {content}
                </button>
              ) : (
                <PortalLink key={href} href={href} {...attrs} onClick={close}>
                  {content}
                </PortalLink>
              );
            })}
          </section>
        ))}
      </nav>
      <div className="ab-rail-end">
        {shortcuts.map(([href, label, Icon]) => (
          <PortalLink
            key={href}
            className="ab-nav"
            href={href}
            title={label}
            aria-label={label}
            onClick={close}
          >
            <Icon size={20} />
            <span>{label}</span>
          </PortalLink>
        ))}
        <Link className="ab-nav" href="/" title="View website">
          <Globe size={20} />
          <span>View website</span>
          <ArrowUpRight size={16} />
        </Link>
      </div>
    </>
  );
  return (
    <div className={`ab-shell${compact ? " ab-compact" : ""}${focus ? " ab-focus" : ""}`}>
      <a
        className="ab-skip"
        href={"#" + contentId}
        onClick={(event) => {
          event.preventDefault();
          document.getElementById(contentId)?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="ab-rail">{navigation(false)}</aside>
      <dialog
        ref={modal}
        className="ab-drawer"
        aria-label={area + " navigation"}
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
          aria-label={home === "/admin" ? "Search staff portal" : "Search my account"}
          onClick={() => setPopup("search")}
        >
          <Search size={19} />
          <span>{findLabel}</span>
          <kbd>Ctrl K</kbd>
        </button>
        <CartLink />
        <button
          className="ab-icon ab-bell"
          type="button"
          aria-label={alertLabel}
          aria-expanded={popup === "alerts"}
          onClick={() => setPopup(popup === "alerts" ? null : "alerts")}
        >
          <Bell size={20} />
          {hasAlerts && <i />}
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
            <small>{role}</small>
          </span>
          <ChevronDown size={16} />
        </button>
        {popup === "alerts" && (
          <div className="ab-pop ab-results" onClick={close}>
            {alerts}
          </div>
        )}
        {popup === "account" && (
          <div
            className="ab-pop ab-results"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a")) close();
            }}
          >
            {accountLinks}
            <Link href="/">
              View website <ArrowUpRight size={16} />
            </Link>
            <form method="post" action="/auth/logout">
              <button type="submit">Sign out</button>
            </form>
          </div>
        )}
      </header>
      <div id={contentId} className="ab-content" tabIndex={-1}>
        {children}
      </div>
      {popup === "search" && search(close)}
      {popup === "tools" && tools && (
        <PortalDialog title="All tools" onClose={close} wide>
          <div
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a")) close();
            }}
          >
            {tools}
          </div>
        </PortalDialog>
      )}
    </div>
  );
}

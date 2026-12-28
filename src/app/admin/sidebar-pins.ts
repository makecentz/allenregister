import { staffTools } from "./navigation";

/** Shown under Programs until someone changes their own pins. */
export const DEFAULT_PINS = [
  "/admin/classes",
  "/admin/camp",
  "/admin/events",
  "/admin/box-office",
  "/admin/attendance",
];

/** Tools with a permanent place in another part of the sidebar. */
export const FIXED_TOOLS = [
  "/admin/customers",
  "/admin/tasks",
  "/admin/memberships",
  "/admin/financials",
  "/admin/reports",
];

const pinnable = new Set(
  staffTools({ userId: "", role: "super_admin", isSuperAdmin: true, permissions: [] })
    .map((tool) => tool.href)
    .filter((href) => !FIXED_TOOLS.includes(href)),
);

/**
 * Cleans a saved list of pins. The list comes from account metadata, which people can
 * edit themselves, so it only picks sidebar links and never grants access to a tool.
 */
export function readPins(value: unknown): string[] {
  if (!Array.isArray(value)) return DEFAULT_PINS;
  return [...new Set(value)].filter((href) => pinnable.has(href));
}

export function togglePin(pins: string[], href: string) {
  return pins.includes(href) ? pins.filter((pin) => pin !== href) : [...pins, href];
}

// Admin permissions. The super user can do everything; every other admin can
// use only the parts of the staff portal they are granted. The database keeps
// the same list in public.staff_permission_types (a unit test checks they
// match), and enforces it too.

export type StaffRole = "super_admin" | "admin";

export const PERMISSION_GROUPS = [
  {
    title: "Programs",
    permissions: [
      { key: "catalog", label: "Classes, camp, events and instructors", help: "Create and edit offerings, schedules, ticket tiers and instructor profiles." },
      { key: "attendance", label: "Class attendance", help: "Take attendance on class and camp rosters." },
      { key: "waitlist", label: "Waitlists", help: "Offer open spots to families on a waitlist." },
      { key: "communications", label: "Program emails", help: "Email the families registered for a class, camp or event." },
    ],
  },
  {
    title: "Shop and inventory",
    permissions: [
      { key: "products", label: "Shop products", help: "Add products and change names, prices, photos and descriptions." },
      { key: "inventory_receive", label: "Receive shipments", help: "Log deliveries from suppliers so shop stock goes up." },
      { key: "inventory_adjust", label: "Adjust stock", help: "Correct counts, record damage or loss, and set low-stock alerts." },
    ],
  },
  {
    title: "Tickets",
    permissions: [
      { key: "box_office", label: "Box office", help: "Sell tickets in person or by phone, and void box office sales." },
      { key: "ticket_exchanges", label: "Ticket exchanges", help: "Move tickets to another date, event or ticket type." },
      { key: "check_in", label: "Ticket check-in", help: "Scan or enter ticket codes at the door." },
    ],
  },
  {
    title: "Orders and money",
    permissions: [
      { key: "orders", label: "Orders", help: "See shop and ticket orders and update shop order fulfillment." },
      { key: "refunds", label: "Refunds", help: "Refund shop and ticket orders through Stripe and return items to stock." },
      { key: "discounts", label: "Promo codes", help: "Create, pause and restart promo codes." },
      { key: "scholarships", label: "Scholarships", help: "Review scholarship applications, which include household income." },
      { key: "payment_plans", label: "Payment plans", help: "See and cancel payment plans." },
      { key: "account_credit", label: "Account credit", help: "Turn unused classes into household credit and adjust balances." },
      { key: "donations", label: "Donation funds", help: "Add and edit the funds people can give to." },
    ],
  },
  {
    title: "People",
    permissions: [
      { key: "customers", label: "Customers", help: "See households, participants and what they bought, flag accounts to call the office, and keep notes." },
      { key: "memberships", label: "Memberships", help: "See members and membership levels." },
    ],
  },
  {
    title: "Email marketing",
    permissions: [
      { key: "mailer", label: "Allens Lane Mailer", help: "Contacts, segments, templates, campaigns and automations." },
      { key: "mailer_settings", label: "Mailer settings", help: "Sender details, and permanently deleting contacts." },
    ],
  },
  {
    title: "Oversight",
    permissions: [
      { key: "reports", label: "Reports", help: "Sales and registration reports and CSV downloads." },
      { key: "report_builder", label: "Custom report builder", help: "Build, save and print reports from any table in the database." },
      { key: "audit_log", label: "Audit log", help: "See who changed what, including admin access changes." },
    ],
  },
] as const;

export type Permission = (typeof PERMISSION_GROUPS)[number]["permissions"][number]["key"];

type PermissionInfo = { key: Permission; label: string; help: string };

export const PERMISSIONS: readonly PermissionInfo[] = PERMISSION_GROUPS.flatMap(
  (group): readonly PermissionInfo[] => group.permissions,
);

export const PERMISSION_KEYS = PERMISSIONS.map((permission) => permission.key);

export function isPermission(value: string): value is Permission {
  return (PERMISSION_KEYS as readonly string[]).includes(value);
}

export function permissionLabel(key: string) {
  return PERMISSIONS.find((permission) => permission.key === key)?.label ?? key;
}

export type StaffAccess = {
  userId: string;
  role: StaffRole;
  isSuperAdmin: boolean;
  permissions: Permission[];
};

/** True when the account may use any of the given permissions. */
export function can(access: StaffAccess | null | undefined, permission: Permission | readonly Permission[]) {
  if (!access) return false;
  if (access.isSuperAdmin) return true;
  const wanted = typeof permission === "string" ? [permission] : permission;
  return wanted.some((key) => access.permissions.includes(key));
}

export function roleLabel(role: StaffRole) {
  return role === "super_admin" ? "Super user" : "Admin";
}

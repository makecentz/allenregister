import { can, type Permission, type StaffAccess } from "@/lib/permissions";

const DASHBOARD_LINKS: {
  href: string;
  title: string;
  description: string;
  permission: Permission | readonly Permission[];
  pro?: boolean;
  // Most-used areas, shown at the top of the dashboard above a divider.
  top?: boolean;
}[] = [
  {
    href: "/admin/classes",
    title: "Classes",
    description: "Manage course catalog and schedules",
    permission: "catalog",
  },
  {
    href: "/admin/camp",
    title: "Summer camp",
    description: "Manage camp sessions and capacity",
    permission: "catalog",
    top: true,
  },
  {
    href: "/admin/events",
    title: "Events",
    description: "Create productions and ticket tiers",
    permission: "catalog",
    pro: true,
  },
  {
    href: "/admin/ticket-orders",
    title: "Ticket orders",
    description: "Review sales and attendance",
    permission: "orders",
  },
  {
    href: "/admin/box-office",
    title: "Box office",
    description: "Sell tickets in person and exchange tickets",
    permission: "box_office",
  },
  {
    href: "/admin/account-credit",
    title: "Account credit",
    description: "Turn unused classes into household credit",
    permission: "account_credit",
  },
  {
    href: "/admin/mailer",
    title: "Allens Lane Mailer",
    description: "Newsletters, automations and the mailing list",
    permission: "mailer",
    pro: true,
  },
  {
    href: "/admin/check-in",
    title: "Check-in",
    description: "Scan or enter ticket codes",
    permission: "check_in",
  },
  {
    href: "/admin/attendance",
    title: "Attendance",
    description: "Track class and camp participation",
    permission: "attendance",
    top: true,
  },
  {
    href: "/admin/waitlist",
    title: "Waitlists",
    description: "Offer and manage program spaces",
    permission: "waitlist",
  },
  {
    href: "/admin/communications",
    title: "Email students",
    description: "Send updates to confirmed households",
    permission: "communications",
  },
  {
    href: "/admin/reports",
    title: "Reports",
    description: "Export rosters and review activity",
    permission: "reports",
    top: true,
  },
  {
    href: "/admin/reports/builder",
    title: "Report builder",
    description: "Build, save and print your own reports from the database",
    permission: "report_builder",
  },
  {
    href: "/admin/financials",
    title: "Financials",
    description: "Review revenue, print financial reports, and export to QuickBooks",
    permission: "reports",
    top: true,
  },
  { href: "/admin/products", title: "Shop", description: "Add and edit shop products", permission: "products" },
  {
    href: "/admin/inventory",
    title: "Inventory",
    description: "Stock levels, shipments and low-stock alerts",
    permission: ["inventory_receive", "inventory_adjust"],
  },
  {
    href: "/admin/inventory/receive",
    title: "Receive a shipment",
    description: "Log a delivery so shop stock goes up",
    permission: "inventory_receive",
  },
  {
    href: "/admin/orders",
    title: "Orders",
    description: "Review shop and membership purchases",
    permission: "orders",
  },
  {
    href: "/admin/memberships",
    title: "Memberships",
    description: "Manage plans and paid members",
    permission: "memberships",
    top: true,
  },
  {
    href: "/admin/customers",
    title: "Customers",
    description: "Review household activity and purchases",
    permission: "customers",
    top: true,
  },
  {
    href: "/admin/instructors",
    title: "Instructors",
    description: "Manage public teaching profiles",
    permission: "catalog",
  },
  { href: "/admin/funds", title: "Giving", description: "Manage donation funds", permission: "donations" },
  {
    href: "/admin/promo-codes",
    title: "Promo codes",
    description: "Create and track checkout discounts",
    permission: "discounts",
  },
  {
    href: "/admin/scholarships",
    title: "Scholarships",
    description: "Review applications and awards",
    permission: "scholarships",
  },
  {
    href: "/admin/payment-plans",
    title: "Payment plans",
    description: "Track monthly tuition payments",
    permission: "payment_plans",
  },
  {
    href: "/admin/audit-log",
    title: "Audit log",
    description: "See who changed what, and when",
    permission: "audit_log",
  },
];

export function staffTools(access: StaffAccess) {
  const visible = DASHBOARD_LINKS.filter((link) => can(access, link.permission));
  if (access.isSuperAdmin) {
    return [
      ...visible,
      {
        href: "/admin/staff",
        title: "Admins & permissions",
        description: "Manage staff access",
        top: true,
        pro: false,
      },
    ];
  }
  return visible;
}

export type StaffTool = ReturnType<typeof staffTools>[number];

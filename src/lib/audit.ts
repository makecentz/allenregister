export const AUDIT_AREAS: Record<string, string> = {
  catalog_items: "Catalog",
  catalog_sessions: "Event sessions",
  ticket_types: "Ticket tiers",
  donation_funds: "Donation funds",
  instructors: "Instructors",
  instructor_contacts: "Instructor contact details",
  staff_roles: "Admin access",
  staff_permissions: "Admin permissions",
  staff_accounts: "Admin accounts",
  account_flags: "Account flags",
  customer_details: "Customer details",
  orders: "Shop orders",
  ticket_orders: "Ticket orders",
  ticket_exchanges: "Ticket exchanges",
  account_credit_entries: "Account credit",
  inventory_shipments: "Shop shipments",
  mailer_settings: "Mailer settings",
  mailer_contacts: "Mailer contacts",
  mailer_segments: "Mailer segments",
  mailer_templates: "Mailer templates",
  mailer_campaigns: "Mailer campaigns",
  mailer_automations: "Mailer automations",
  tickets: "Tickets",
  registrations: "Registrations",
  registration_attendance: "Attendance",
  waitlist_entries: "Waitlists",
  gift_certificates: "Gift certificates",
  memberships: "Memberships",
  donations: "Donations",
  promo_codes: "Promo codes",
  scholarships: "Scholarships",
  payment_plans: "Payment plans",
  participants: "Household members",
  camper_profiles: "Camper forms",
  camper_documents: "Camper documents",
  camp_seasons: "Camp years",
  camp_location_charts: "Camp locations",
};

const NAME_FIELDS = ["title", "name", "full_name", "code", "ticket_code", "recipient_name"];

export function auditAreaLabel(table: string) {
  return AUDIT_AREAS[table] ?? table.replaceAll("_", " ");
}

export function humanizeField(field: string) {
  return field
    .replace(/_cents$/, "")
    .replace(/_id$/, "")
    .replaceAll("_", " ");
}

function formatValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "empty";
  if (field.endsWith("_cents") && typeof value === "number")
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(value / 100);
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime()))
        return new Intl.DateTimeFormat("en-US", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "America/New_York",
        }).format(date);
    }
    return value.length > 80 ? `${value.slice(0, 77)}…` : value.replaceAll("_", " ");
  }
  if (typeof value === "boolean") return value ? "yes" : "no";
  const text = JSON.stringify(value);
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}

// A one-line description of what an audit entry changed.
export function auditSummary(
  action: string,
  changes: Record<string, unknown>,
): { headline: string; details: string[] } {
  if (action === "update") {
    const details = Object.entries(changes).map(([field, pair]) => {
      const [before, after] = Array.isArray(pair) ? pair : [undefined, pair];
      return `${humanizeField(field)}: ${formatValue(field, before)} → ${formatValue(field, after)}`;
    });
    return { headline: "Updated", details };
  }
  const nameField = NAME_FIELDS.find((field) => changes[field]);
  const label = nameField ? String(changes[nameField]) : null;
  const details = ["status", "role", "price_cents", "amount_cents", "subtotal_cents", "total_cents"]
    .filter((field) => changes[field] !== undefined && changes[field] !== null)
    .map((field) => `${humanizeField(field)}: ${formatValue(field, changes[field])}`);
  return {
    headline: `${action === "insert" ? "Created" : "Deleted"}${label ? ` “${label}”` : ""}`,
    details,
  };
}

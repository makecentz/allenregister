import { loadAccount } from "./account-data";
import { AccountShell, type AccountViews } from "./account-shell";
import { Overview } from "./overview";
import { Household, Registrations, Tickets, Memberships, Waitlists } from "./household";
import { paymentViews } from "./payments";
import { accountReminders } from "@/lib/account-overview";
import "@fontsource-variable/dm-sans/standard.css";
import "@/components/portal/portal.css";
import "@/components/portal/overview.css";
import "./account.css";

export const instant = false;

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const [{ message, error }, data] = await Promise.all([searchParams, loadAccount()]);
  const { name, staffRole, registrations, tickets, waitlistEntries, paymentPlans, activeMemberships } = data;
  const reminders = accountReminders(registrations, waitlistEntries ?? [], paymentPlans ?? []);
  const records = [
    ...registrations.map((item) => ({
      label: item.catalog_items?.title || "Allens Lane registration",
      href: "#registrations",
      detail: item.status.replaceAll("_", " "),
    })),
    ...tickets.map((ticket) => ({
      label: ticket.ticket_types?.catalog_sessions?.catalog_items?.title || "Allens Lane event",
      href: "/account/tickets/" + ticket.id,
      detail: ticket.ticket_types?.name || "Ticket",
    })),
  ];
  const views: AccountViews = {
    "#dashboard": <Overview data={data} reminders={reminders} />,
    "#registrations": <Registrations data={data} />,
    "#tickets": <Tickets data={data} />,
    "#waitlists": <Waitlists data={data} />,
    "#household": <Household data={data} />,
    "#membership": <Memberships data={data} />,
    ...paymentViews(data),
  };
  return (
    <AccountShell
      name={name}
      staffRole={staffRole}
      member={activeMemberships.length > 0}
      reminders={reminders}
      records={records}
      views={views}
      notices={
        <>
          {message && (
            <p role="status" className="success-message">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
        </>
      }
    />
  );
}

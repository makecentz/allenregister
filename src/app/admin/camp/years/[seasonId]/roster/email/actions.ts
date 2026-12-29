"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { formatDateRange } from "@/lib/camp";
import { rosterEmail } from "@/lib/camp-roster";
import { loadCampYearRosters } from "@/lib/camp-roster-data";
import { sendTransactionalEmail } from "@/lib/email";
import { requireStaffPermission } from "@/lib/staff-access";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Emails one week + age group roster to the chosen instructors and staff.
export async function emailCampRoster(formData: FormData) {
  const seasonId = String(formData.get("seasonId") ?? "");
  const week = String(formData.get("week") ?? "");
  const group = String(formData.get("group") ?? "");
  const include = String(formData.get("include") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 2000);
  const query = new URLSearchParams({ week, group, ...(include ? { include } : {}) }).toString();
  const back = `/admin/camp/years/${seasonId}/roster/email?${query}`;
  const { supabase } = await requireStaffPermission(["catalog", "attendance"], back);

  const { data: allowed } = await supabase.rpc("roster_email_recipients");
  const allowedEmails = new Set(((allowed ?? []) as { email: string }[]).map((row) => row.email));
  const extra = String(formData.get("extra") ?? "")
    .split(/[\s,;]+/)
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (extra.some((value) => !EMAIL.test(value)))
    redirect(`${back}&error=${encodeURIComponent("Check the extra email addresses.")}`);
  const chosen = formData.getAll("recipient").map((value) => String(value).toLowerCase()).filter((value) => allowedEmails.has(value));
  const recipients = [...new Set([...chosen, ...extra])];
  if (!recipients.length) redirect(`${back}&error=${encodeURIComponent("Choose at least one person to email.")}`);

  const { groups, times } = await loadCampYearRosters(supabase, seasonId, {
    weekId: week,
    ageGroup: group,
    includeUnpaid: include === "unpaid",
    includeEmpty: true,
  });
  const roster = groups[0];
  if (!roster || !week || !group) redirect(`/admin/camp/years/${seasonId}?error=${encodeURIComponent("That roster wasn't found.")}#roster`);

  const origin = (await headers()).get("origin") ?? "";
  const email = rosterEmail(
    roster,
    formatDateRange(roster.week.starts_on, roster.week.ends_on),
    note,
    `${origin}/admin/camp/years/${seasonId}/roster?${query}`,
    times,
  );
  const results = await Promise.all(recipients.map((to) => sendTransactionalEmail({ to, ...email })));
  const sent = results.filter((result) => result.delivered).length;
  if (!sent) {
    const reason = results.some((result) => result.reason === "not_configured")
      ? "Email isn't set up yet (Resend API key missing)."
      : "The email couldn't be sent. Please try again.";
    redirect(`${back}&error=${encodeURIComponent(reason)}`);
  }
  const message = sent === recipients.length
    ? `Roster emailed to ${sent} ${sent === 1 ? "person" : "people"}.`
    : `Roster emailed to ${sent} of ${recipients.length} people. Some addresses were rejected.`;
  redirect(`/admin/camp/years/${seasonId}?message=${encodeURIComponent(message)}#roster`);
}

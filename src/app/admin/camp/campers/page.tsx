import Link from "next/link";
import { redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { ageOn, formatDateRange } from "@/lib/camp";
import { createClient } from "@/lib/supabase/server";
import "./campers.css";

export const instant = false;

type RosterRow = {
  id: string;
  status: string;
  aftercare: boolean;
  catalog_item_id: string;
  participant_id: string;
  catalog_items: { title: string; starts_on: string | null; ends_on: string | null } | null;
  participants: { first_name: string; last_name: string; birth_date: string | null } | null;
};

type CamperProfile = {
  participant_id: string;
  school_grade: string | null;
  tshirt_size: string | null;
  allergies: string | null;
  medications: string | null;
  medical_notes: string | null;
  guardian_name: string;
  guardian_phone: string;
  emergency_name: string;
  emergency_relationship: string | null;
  emergency_phone: string;
  authorized_pickups: string | null;
  photo_permission: boolean;
};

// Camp roster with each camper's health, emergency and pickup details, one
// table per camp week. Printable for the camp binder.
export default async function AdminCampersPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; include?: string }>;
}) {
  const { week, include } = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/admin/camp/campers");
  const { data: role } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", user.sub)
    .maybeSingle();
  if (!role) redirect("/admin");

  const statuses = include === "unpaid" ? ["confirmed", "pending_payment", "draft"] : ["confirmed"];
  const { data: weeks } = await supabase
    .from("catalog_items")
    .select("id,title,starts_on,ends_on")
    .eq("item_type", "camp")
    .neq("status", "archived")
    .order("starts_on", { ascending: true, nullsFirst: false });
  let query = supabase
    .from("registrations")
    .select(
      "id,status,aftercare,catalog_item_id,participant_id,catalog_items!inner(title,item_type,starts_on,ends_on),participants(first_name,last_name,birth_date)",
    )
    .eq("catalog_items.item_type", "camp")
    .in("status", statuses);
  if (week) query = query.eq("catalog_item_id", week);
  const { data } = await query;
  const rows = ((data ?? []) as unknown as RosterRow[]).sort((a, b) =>
    `${a.participants?.last_name} ${a.participants?.first_name}`.localeCompare(
      `${b.participants?.last_name} ${b.participants?.first_name}`,
    ),
  );
  const participantIds = [...new Set(rows.map((row) => row.participant_id))];
  const { data: profiles } = participantIds.length
    ? await supabase
        .from("camper_profiles")
        .select(
          "participant_id,school_grade,tshirt_size,allergies,medications,medical_notes,guardian_name,guardian_phone,emergency_name,emergency_relationship,emergency_phone,authorized_pickups,photo_permission",
        )
        .in("participant_id", participantIds)
    : { data: [] };
  const profileById = new Map(
    ((profiles ?? []) as CamperProfile[]).map((profile) => [profile.participant_id, profile]),
  );
  const groups = (weeks ?? [])
    .map((item) => ({ item, rows: rows.filter((row) => row.catalog_item_id === item.id) }))
    .filter((group) => group.rows.length);

  return (
    <main className="admin-page camper-roster">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Camper forms</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin/camp">
            Summer camp
          </Link>
          <PrintButton label="Print camper forms" />
        </div>
      </header>
      <form className="camper-roster-filters">
        <label>
          Camp week
          <select defaultValue={week ?? ""} name="week">
            <option value="">All weeks</option>
            {(weeks ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Show
          <select defaultValue={include ?? ""} name="include">
            <option value="">Paid (confirmed) campers</option>
            <option value="unpaid">Also unpaid registrations</option>
          </select>
        </label>
        <button className="button">Filter</button>
      </form>
      {groups.length ? (
        groups.map(({ item, rows: weekRows }) => (
          <section className="camper-week" key={item.id}>
            <h2>
              {item.title}
              <span>
                {formatDateRange(item.starts_on, item.ends_on)} · {weekRows.length} camper
                {weekRows.length === 1 ? "" : "s"} ·{" "}
                {weekRows.filter((row) => row.aftercare).length} in aftercare
              </span>
            </h2>
            <div className="camper-table">
              <div className="camper-row camper-head">
                <span>Camper</span>
                <span>Health</span>
                <span>Contacts</span>
                <span>Pickup &amp; photos</span>
              </div>
              {weekRows.map((row) => {
                const profile = profileById.get(row.participant_id);
                const age = item.starts_on
                  ? ageOn(row.participants?.birth_date ?? null, item.starts_on)
                  : null;
                const flagged = Boolean(profile?.allergies || profile?.medications || profile?.medical_notes);
                return (
                  <div className={`camper-row${flagged ? " is-flagged" : ""}`} key={row.id}>
                    <div>
                      <strong>
                        {row.participants
                          ? `${row.participants.first_name} ${row.participants.last_name}`
                          : "—"}
                      </strong>
                      <small>
                        {[
                          age !== null ? `Age ${age}` : null,
                          profile?.school_grade,
                          profile?.tshirt_size ? `Shirt ${profile.tshirt_size}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                      <small>
                        {row.aftercare ? "Aftercare" : "No aftercare"}
                        {row.status !== "confirmed" ? ` · ${row.status.replace("_", " ")}` : ""}
                      </small>
                    </div>
                    <div>
                      {profile ? (
                        <>
                          <p><b>Allergies:</b> {profile.allergies ?? "None listed"}</p>
                          <p><b>Medications:</b> {profile.medications ?? "None listed"}</p>
                          {profile.medical_notes ? <p><b>Notes:</b> {profile.medical_notes}</p> : null}
                        </>
                      ) : (
                        <p className="camper-missing">No camper form on file</p>
                      )}
                    </div>
                    <div>
                      {profile ? (
                        <>
                          <p>
                            <b>Guardian:</b> {profile.guardian_name},{" "}
                            <a href={`tel:${profile.guardian_phone}`}>{profile.guardian_phone}</a>
                          </p>
                          <p>
                            <b>Emergency:</b> {profile.emergency_name}
                            {profile.emergency_relationship ? ` (${profile.emergency_relationship})` : ""},{" "}
                            <a href={`tel:${profile.emergency_phone}`}>{profile.emergency_phone}</a>
                          </p>
                        </>
                      ) : null}
                    </div>
                    <div>
                      {profile ? (
                        <>
                          <p><b>Pickup:</b> {profile.authorized_pickups ?? "Guardian only"}</p>
                          <p><b>Photos:</b> {profile.photo_permission ? "Yes" : "No photos"}</p>
                        </>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))
      ) : (
        <p className="admin-empty">No campers match these filters yet.</p>
      )}
    </main>
  );
}

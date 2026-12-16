import Link from "next/link";
import { redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import {
  CAMPER_DOCUMENT_BUCKET,
  CAMPER_DOCUMENT_KINDS,
  CAMPER_PROFILE_COLUMNS,
  ageOn,
  camperDocumentDisplayName,
  formatDateRange,
  missingCamperDocuments,
  type CamperProfileRow,
} from "@/lib/camp";
import { createClient } from "@/lib/supabase/server";
import "./campers.css";
import { requirePagePermission } from "@/lib/staff-access";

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

// school_grade and medications are answers from forms saved before the
// structured fields existed.
type CamperProfile = CamperProfileRow & { school_grade: string | null; medications: string | null };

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
  await requirePagePermission(supabase, user.sub, ["catalog", "attendance"]);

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
        .select(`${CAMPER_PROFILE_COLUMNS},school_grade,medications`)
        .in("participant_id", participantIds)
    : { data: [] };
  const { data: documentRows } = participantIds.length
    ? await supabase
        .from("camper_documents")
        .select("participant_id,kind,storage_path,created_at")
        .in("participant_id", participantIds)
        .order("created_at", { ascending: false })
    : { data: [] };
  const signed = documentRows?.length
    ? (
        await supabase.storage
          .from(CAMPER_DOCUMENT_BUCKET)
          .createSignedUrls(documentRows.map((row) => row.storage_path), 60 * 60)
      ).data ?? []
    : [];
  const urlByPath = new Map(signed.map((entry) => [entry.path, entry.signedUrl]));
  const documentsById = new Map<string, { kind: string; label: string; name: string; url: string | null }[]>();
  for (const row of documentRows ?? []) {
    const list = documentsById.get(row.participant_id) ?? [];
    // Newest first, so keep only the latest upload of each kind.
    if (list.some((entry) => entry.kind === row.kind)) continue;
    list.push({
      kind: row.kind,
      label: CAMPER_DOCUMENT_KINDS.find((entry) => entry.kind === row.kind)?.label ?? row.kind,
      name: camperDocumentDisplayName(row.storage_path),
      url: urlByPath.get(row.storage_path) ?? null,
    });
    documentsById.set(row.participant_id, list);
  }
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
                <span>Pickup, photos &amp; documents</span>
              </div>
              {weekRows.map((row) => {
                const profile = profileById.get(row.participant_id);
                const age = item.starts_on
                  ? ageOn(row.participants?.birth_date ?? null, item.starts_on)
                  : null;
                const documents = documentsById.get(row.participant_id) ?? [];
                const missingDocuments = missingCamperDocuments(documents.map((entry) => entry.kind));
                const noAllergies = !profile?.allergies || /^(none|n\/?a|no)\.?$/i.test(profile.allergies.trim());
                const flagged = Boolean(
                  !noAllergies ||
                    profile?.requires_medication ||
                    profile?.medications ||
                    profile?.medical_notes ||
                    profile?.behavioral_notes,
                );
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
                          profile?.age_group ? `Group ${profile.age_group}` : null,
                          profile?.gender,
                          profile?.grade_completed
                            ? `Completed ${profile.grade_completed}`
                            : profile?.school_grade,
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
                          {profile.requires_medication ? (
                            <p>
                              <b>Medication:</b> {profile.medication_name}, {profile.medication_dosage},{" "}
                              {profile.medication_frequency}
                              {profile.medication_instructions ? ` (${profile.medication_instructions})` : ""}
                            </p>
                          ) : profile.medications ? (
                            <p><b>Medications:</b> {profile.medications}</p>
                          ) : (
                            <p><b>Medication:</b> None at camp</p>
                          )}
                          {profile.physician_name ? (
                            <p>
                              <b>Doctor:</b> {profile.physician_name}
                              {profile.physician_phone ? (
                                <>
                                  , <a href={`tel:${profile.physician_phone}`}>{profile.physician_phone}</a>
                                </>
                              ) : null}
                            </p>
                          ) : null}
                          {profile.medical_notes ? <p><b>Notes:</b> {profile.medical_notes}</p> : null}
                          {profile.behavioral_notes ? <p><b>Behavior:</b> {profile.behavioral_notes}</p> : null}
                          {profile.potty_trained === false || profile.completed_school_year === false ? (
                            <p className="camper-missing">
                              {profile.potty_trained === false ? "Not potty trained. " : ""}
                              {profile.completed_school_year === false ? "Has not completed a school year." : ""}
                            </p>
                          ) : null}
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
                            {profile.guardian_email ? (
                              <>
                                , <a href={`mailto:${profile.guardian_email}`}>{profile.guardian_email}</a>
                              </>
                            ) : null}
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
                          <p><b>Photos:</b> {profile.photo_permission ? "Allowed" : "Do not allow"}</p>
                          {profile.friend_requests ? <p><b>Friends:</b> {profile.friend_requests}</p> : null}
                        </>
                      ) : null}
                      {documents.map((document) => (
                        <p key={document.kind}>
                          <b>{document.label}:</b>{" "}
                          {document.url ? (
                            <a href={document.url} rel="noreferrer" target="_blank">
                              {document.name}
                            </a>
                          ) : (
                            document.name
                          )}
                        </p>
                      ))}
                      {missingDocuments.length ? (
                        <p className="camper-missing">
                          Missing: {missingDocuments.map((entry) => entry.label).join(", ")}
                        </p>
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

"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { participantProblem } from "@/lib/participant-validation";
import {
  aftercarePriceCents,
  campAgeProblem,
  camperDetailsProblem,
  camperDetailsToRow,
  camperDocumentPathOk,
  isCamperDocumentKind,
  missingCamperDocuments,
  type CamperDetails,
  type YesNo,
} from "@/lib/camp";

export type CampFormState = { error?: string };

const WAIVER_VERSION = "2026-11-25";

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function yesNo(formData: FormData, key: string): YesNo {
  const answer = value(formData, key);
  return answer === "yes" || answer === "no" ? answer : "";
}

function camperDetails(formData: FormData): CamperDetails {
  return {
    gender: value(formData, "gender"),
    completedSchoolYear: yesNo(formData, "completedSchoolYear"),
    gradeCompleted: value(formData, "gradeCompleted"),
    pottyTrained: yesNo(formData, "pottyTrained"),
    tshirtSize: value(formData, "tshirtSize"),
    allergies: value(formData, "allergies"),
    requiresMedication: yesNo(formData, "requiresMedication"),
    medicationName: value(formData, "medicationName"),
    medicationDosage: value(formData, "medicationDosage"),
    medicationFrequency: value(formData, "medicationFrequency"),
    medicationInstructions: value(formData, "medicationInstructions"),
    physicianName: value(formData, "physicianName"),
    physicianPhone: value(formData, "physicianPhone"),
    medicalNotes: value(formData, "medicalNotes"),
    guardianName: value(formData, "guardianName"),
    guardianPhone: value(formData, "guardianPhone"),
    guardianEmail: value(formData, "guardianEmail"),
    emergencyName: value(formData, "emergencyName"),
    emergencyRelationship: value(formData, "emergencyRelationship"),
    emergencyPhone: value(formData, "emergencyPhone"),
    authorizedPickups: value(formData, "authorizedPickups"),
    friendRequests: value(formData, "friendRequests"),
    behavioralNotes: value(formData, "behavioralNotes"),
    photoPermission: value(formData, "photoPermission") === "yes",
  };
}

// Uploaded documents arrive as "<kind>|<storage path>" values.
function uploadedDocuments(formData: FormData) {
  return formData
    .getAll("documents")
    .map(String)
    .map((entry) => {
      const cut = entry.indexOf("|");
      return { kind: entry.slice(0, cut), path: entry.slice(cut + 1) };
    })
    .filter((entry) => entry.kind && entry.path)
    .slice(0, 20);
}

// Saves the camper as a household member, keeps their camp details on file,
// records the waiver and creates one draft registration per chosen week.
// Payment then happens on /camp/checkout through the usual Stripe checkout.
export async function submitCampRegistration(
  _previous: CampFormState,
  formData: FormData,
): Promise<CampFormState> {
  const participantId = value(formData, "participantId");
  const firstName = value(formData, "firstName");
  const lastName = value(formData, "lastName");
  const birthDate = value(formData, "birthDate");
  const weekIds = [...new Set(formData.getAll("weekIds").map(String))].filter(Boolean);
  const aftercareIds = new Set(formData.getAll("aftercareWeekIds").map(String));
  const details = camperDetails(formData);

  if (!participantId) {
    const problem = participantProblem({ firstName, lastName, birthDate });
    if (problem) return { error: problem };
  }
  if (!weekIds.length) return { error: "Choose at least one camp week." };
  if (weekIds.length > 20) return { error: "Choose 20 camp weeks or fewer." };
  const detailsProblem = camperDetailsProblem(details);
  if (detailsProblem) return { error: detailsProblem };
  if (value(formData, "campWaiverAccepted") !== "yes")
    return { error: "Please review and accept the camp participation waiver." };

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/signup?next=/camp%23register");

  const { data: weeks } = await supabase
    .from("catalog_items")
    .select("id,title,price_cents,metadata,starts_on")
    .in("id", weekIds)
    .eq("item_type", "camp")
    .eq("status", "published");
  if (!weeks || weeks.length !== weekIds.length)
    return { error: "One of the chosen camp weeks is no longer available. Please refresh and try again." };
  const waitlisted = weeks.find(
    (week) => (week.metadata as Record<string, unknown> | null)?.availability === "waitlist",
  );
  if (waitlisted)
    return { error: `${waitlisted.title} is full. Join its waitlist from the camp week's page instead.` };

  const documents = uploadedDocuments(formData);
  if (documents.some((entry) => !isCamperDocumentKind(entry.kind) || !camperDocumentPathOk(entry.path, user.sub)))
    return { error: "One of the uploaded documents couldn't be read. Please upload it again." };

  let camperId = participantId;
  let camperBirthDate: string | null = birthDate;
  if (participantId) {
    const { data: existing } = await supabase
      .from("participants")
      .select("id,birth_date")
      .eq("id", participantId)
      .eq("account_id", user.sub)
      .maybeSingle();
    if (!existing) return { error: "Choose a camper from your household, or add someone new." };
    camperBirthDate = existing.birth_date;
  }
  const ageProblem = campAgeProblem(camperBirthDate, weeks);
  if (ageProblem) return { error: ageProblem };

  const { data: documentsOnFile } = participantId
    ? await supabase.from("camper_documents").select("kind").eq("participant_id", participantId)
    : { data: [] };
  const missing = missingCamperDocuments([
    ...(documentsOnFile ?? []).map((entry) => entry.kind),
    ...documents.map((entry) => entry.kind),
  ]);
  if (missing.length)
    return { error: `Please upload: ${missing.map((entry) => entry.label).join(", ")}.` };

  if (!participantId) {
    const { data: created, error } = await supabase
      .from("participants")
      .insert({
        account_id: user.sub,
        first_name: firstName,
        last_name: lastName,
        birth_date: birthDate,
      })
      .select("id")
      .single();
    if (error || !created) return { error: "We couldn't save the camper. Please try again." };
    camperId = created.id;
  }

  const { error: profileError } = await supabase.from("camper_profiles").upsert(
    {
      participant_id: camperId,
      account_id: user.sub,
      ...camperDetailsToRow(details),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "participant_id" },
  );
  if (profileError) return { error: "We couldn't save the camper's medical and emergency details. Please try again." };

  if (documents.length) {
    const { error: documentError } = await supabase.from("camper_documents").upsert(
      documents.map((entry) => ({
        participant_id: camperId,
        account_id: user.sub,
        kind: entry.kind,
        storage_path: entry.path,
      })),
      { onConflict: "storage_path", ignoreDuplicates: true },
    );
    if (documentError) return { error: "We couldn't save the camper's documents. Please upload them again." };
  }

  const { error: consentError } = await supabase.from("legal_consents").upsert(
    weeks.map((week) => ({
      account_id: user.sub,
      participant_id: camperId,
      catalog_item_id: week.id,
      document: "camp_waiver",
      version: WAIVER_VERSION,
    })),
    {
      onConflict: "account_id,participant_id,catalog_item_id,document,version",
      ignoreDuplicates: true,
    },
  );
  if (consentError) return { error: "We couldn't record the camp waiver. Please try again." };

  const { data: existingRegistrations } = await supabase
    .from("registrations")
    .select("id,catalog_item_id,status,aftercare")
    .eq("account_id", user.sub)
    .eq("participant_id", camperId)
    .in("catalog_item_id", weekIds);
  const byWeek = new Map(
    (existingRegistrations ?? []).map((registration) => [registration.catalog_item_id, registration]),
  );

  const alreadyBooked: string[] = [];
  for (const week of weeks) {
    const wantsAftercare =
      aftercareIds.has(week.id) && aftercarePriceCents(week.metadata as Record<string, unknown>) > 0;
    const existing = byWeek.get(week.id);
    if (!existing) {
      const { error } = await supabase.from("registrations").insert({
        account_id: user.sub,
        catalog_item_id: week.id,
        participant_id: camperId,
        // The database re-prices this from the catalog and the aftercare fee.
        price_cents: week.price_cents,
        aftercare: wantsAftercare,
        status: "draft",
      });
      if (error) return { error: `We couldn't save ${week.title}. Please try again.` };
    } else if (existing.status === "draft") {
      if (existing.aftercare !== wantsAftercare) {
        // Families can't edit registrations directly, so the aftercare choice
        // on an unpaid draft is updated by trusted server code.
        const { error } = await createAdminClient(user.sub)
          .from("registrations")
          .update({
            aftercare: wantsAftercare,
            price_cents:
              week.price_cents +
              (wantsAftercare ? aftercarePriceCents(week.metadata as Record<string, unknown>) : 0),
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id)
          .eq("account_id", user.sub)
          .eq("status", "draft");
        if (error) return { error: `We couldn't update aftercare for ${week.title}. Please try again.` };
      }
    } else {
      alreadyBooked.push(week.title);
    }
  }

  const message = alreadyBooked.length
    ? `Camper details saved. These weeks were already registered and were not changed: ${alreadyBooked.join(", ")}.`
    : "Camper details saved. Pay for each camp week below to confirm your spot.";
  redirect(`/camp/checkout?message=${encodeURIComponent(message)}`);
}

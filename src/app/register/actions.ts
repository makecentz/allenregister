"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  resolveAccountHolderParticipant,
} from "@/lib/participants";
import { joinWaitlistIfFull, waitlistMessage } from "@/lib/waitlist";
import { participantProblem } from "@/lib/participant-validation";
import { ACCOUNT_HOLDER_PARTICIPANT_ID } from "@/lib/participant-constants";

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

export async function startRegistration(formData: FormData) {
  const catalogItemId = value(formData, "catalogItemId");
  const firstName = value(formData, "firstName");
  const lastName = value(formData, "lastName");
  const birthDate = value(formData, "birthDate");
  const existingParticipantId = value(formData, "participantId");
  const next = value(formData, "next");
  const waitlistEntryId = value(formData, "waitlistEntryId");
  const campWaiverAccepted = value(formData, "campWaiverAccepted");
  if (!catalogItemId || (!existingParticipantId && (!firstName || !lastName)))
    redirect(
      `/register/${catalogItemId}?error=Choose+a+saved+participant+or+complete+the+participant+details.`,
    );
  if (!existingParticipantId) {
    const problem = participantProblem({ firstName, lastName, birthDate });
    if (problem) redirect(`/register/${catalogItemId}?error=${encodeURIComponent(problem)}`);
  }

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect(`/signup?next=/register/${catalogItemId}`);

  const { data: item } = await supabase
    .from("catalog_items")
    .select("id,title,price_cents,item_type")
    .eq("id", catalogItemId)
    .eq("status", "published")
    .in("item_type", ["class", "camp"])
    .maybeSingle();
  if (!item) redirect("/classes");

  const profileName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "";
  const { participant, error: participantError } =
    existingParticipantId === ACCOUNT_HOLDER_PARTICIPANT_ID
      ? await resolveAccountHolderParticipant(user.sub, profileName)
      : existingParticipantId
        ? await supabase
            .from("participants")
            .select("id")
            .eq("id", existingParticipantId)
            .eq("account_id", user.sub)
            .maybeSingle()
            .then(({ data, error }) => ({ participant: data, error }))
        : await supabase
            .from("participants")
            .insert({
              account_id: user.sub,
              first_name: firstName,
              last_name: lastName,
              birth_date: birthDate,
            })
            .select("id")
            .single()
            .then(({ data, error }) => ({ participant: data, error }));
  if (participantError || !participant)
    redirect(
      `/register/${catalogItemId}?error=${encodeURIComponent(participantError?.message ?? "Unable to save participant details.")}`,
    );

  if (item.item_type === "camp" && campWaiverAccepted !== "yes")
    redirect(
      `/register/${catalogItemId}?error=Please+review+and+accept+the+camp+participation+waiver.`,
    );

  if (item.item_type === "camp") {
    const { error: consentError } = await supabase
      .from("legal_consents")
      .upsert(
        {
          account_id: user.sub,
          participant_id: participant.id,
          catalog_item_id: item.id,
          document: "camp_waiver",
          version: "2026-11-25",
        },
        {
          onConflict:
            "account_id,participant_id,catalog_item_id,document,version",
        },
      );
    if (consentError)
      redirect(
        `/register/${catalogItemId}?error=${encodeURIComponent("Unable to record your camp waiver acknowledgment. Please try again.")}`,
      );
  }

  let aftercare = false;
  if (waitlistEntryId) {
    const { data: waitlistEntry } = await supabase
      .from("waitlist_entries")
      .select("*")
      .eq("id", waitlistEntryId)
      .eq("account_id", user.sub)
      .eq("catalog_item_id", item.id)
      .eq("participant_id", participant.id)
      .eq("status", "offered")
      .maybeSingle();
    if (!waitlistEntry)
      redirect(
        `/register/${catalogItemId}?error=This+waitlist+offer+is+no+longer+available.`,
      );
    aftercare = waitlistEntry.aftercare === true;
  }

  // Camp groups are limited by age group, so the camp form has to come first.
  if (item.item_type === "camp") {
    const { data: camper } = await supabase
      .from("camper_profiles")
      .select("age_group")
      .eq("participant_id", participant.id)
      .maybeSingle();
    if (!camper?.age_group) redirect(`/camp?week=${item.id}#register`);
  }

  // A full class or camp group goes to the waitlist instead.
  const space = await joinWaitlistIfFull(supabase, {
    itemId: item.id,
    title: item.title,
    participantId: participant.id,
    accountEmail: user.email,
    aftercare,
  });
  if (space.error)
    redirect(`/register/${catalogItemId}?error=${encodeURIComponent(space.error)}`);
  if (space.result !== "open")
    redirect(
      `/account?message=${encodeURIComponent(waitlistMessage([item.title], space.result === "already_waiting"))}#waitlists`,
    );

  const { error } = await supabase
    .from("registrations")
    .insert({
      account_id: user.sub,
      catalog_item_id: item.id,
      participant_id: participant.id,
      price_cents: item.price_cents,
      aftercare,
      status: "draft",
    });
  if (error)
    redirect(
      `/register/${catalogItemId}?error=${encodeURIComponent(error.code === "23505" ? "This participant already has a registration for this offering." : error.message)}`,
    );
  redirect(
    `${next === "/checkout" ? "/checkout" : "/account"}?message=Registration+saved.+Choose+payment+from+your+account.`,
  );
}

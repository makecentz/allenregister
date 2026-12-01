import Link from "next/link";
import { SiteFrame } from "@/components/site-frame";
import {
  CampRegistrationForm,
  type CampWeekOption,
  type HouseholdCamper,
} from "@/components/camp-registration-form";
import { formatPrice, getPublishedCatalogItems } from "@/lib/catalog";
import {
  aftercarePriceCents,
  camperDetailsFromRow,
  formatDateRange,
  type CamperProfileRow,
} from "@/lib/camp";
import { createClient } from "@/lib/supabase/server";
import "./camp.css";

export const instant = false;

export default async function CampPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const { week: preselectedWeekId } = await searchParams;
  const camps = await getPublishedCatalogItems("camp");
  const weeks: CampWeekOption[] = camps.map((item) => {
    const metadata = (item.metadata ?? {}) as Record<string, unknown>;
    return {
      id: item.id,
      slug: item.slug,
      title: item.title,
      schedule:
        typeof metadata.schedule_text === "string" && metadata.schedule_text
          ? metadata.schedule_text
          : formatDateRange(item.starts_on, item.ends_on),
      ageRange:
        typeof metadata.age_range === "string" && metadata.age_range
          ? metadata.age_range
          : item.audience,
      priceCents: item.price_cents,
      aftercareCents: aftercarePriceCents(metadata),
      waitlistOnly: metadata.availability === "waitlist",
    };
  });

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  let campers: HouseholdCamper[] = [];
  let guardianDefaults = { name: "", phone: "" };
  if (user) {
    const [{ data: participants }, { data: profiles }, { data: profile }] = await Promise.all([
      supabase
        .from("participants")
        .select("id,first_name,last_name,birth_date,is_account_holder")
        .eq("account_id", user.sub)
        .eq("is_account_holder", false)
        .order("first_name"),
      supabase
        .from("camper_profiles")
        .select(
          "participant_id,school_grade,tshirt_size,allergies,medications,medical_notes,guardian_name,guardian_phone,emergency_name,emergency_relationship,emergency_phone,authorized_pickups,photo_permission,updated_at",
        )
        .eq("account_id", user.sub)
        .order("updated_at", { ascending: false }),
      supabase.from("profiles").select("full_name").eq("id", user.sub).maybeSingle(),
    ]);
    const detailsById = new Map(
      ((profiles ?? []) as (CamperProfileRow & { updated_at: string })[]).map((row) => [
        row.participant_id,
        camperDetailsFromRow(row),
      ]),
    );
    campers = (participants ?? []).map((participant) => ({
      id: participant.id,
      firstName: participant.first_name,
      lastName: participant.last_name,
      birthDate: participant.birth_date,
      details: detailsById.get(participant.id) ?? null,
    }));
    const latest = profiles?.[0];
    guardianDefaults = {
      name: latest?.guardian_name || profile?.full_name || "",
      phone: latest?.guardian_phone || "",
    };
  }

  return (
    <SiteFrame>
      <main className="catalog-page">
        <section className="catalog-intro">
          <p className="eyebrow">Summer camp</p>
          <h1>Make summer more creative.</h1>
          <p>
            Allens Lane Summer Art Camp is a creative experience for campers
            ages 5–12, with fresh workshops, mediums, and themes each week.
          </p>
          {weeks.length ? (
            <a className="button button-primary" href="#register">
              Register a camper
            </a>
          ) : null}
        </section>
        <section className="camp-overview">
          <div>
            <strong>Summer 2026</strong>
            <span>June 15 – August 7</span>
          </div>
          <div>
            <strong>Camp day</strong>
            <span>9:30 AM – 3:30 PM</span>
          </div>
          <div>
            <strong>Before care</strong>
            <span>8:30 – 9:30 AM included</span>
          </div>
          <div>
            <strong>Aftercare</strong>
            <span>3:30 – 5:30 PM · weekly option</span>
          </div>
        </section>
        {weeks.length ? (
          <>
            <section className="camp-week-list" aria-label="Camp weeks">
              {weeks.map((week) => (
                <Link href={`/camp/${week.slug}`} key={week.id}>
                  <strong>{week.title}</strong>
                  <span>{[week.schedule, week.ageRange].filter(Boolean).join(" · ")}</span>
                  <b>{week.waitlistOnly ? "Waitlist" : formatPrice(week.priceCents)}</b>
                </Link>
              ))}
            </section>
            <section className="camp-register" id="register">
              <div className="camp-register-intro">
                <p className="eyebrow">Camp registration</p>
                <h2>Register your camper</h2>
                <p>
                  One form per child. Your camper is saved to your household, and
                  their health and pickup details stay on file so next time is
                  faster.
                </p>
              </div>
              {user ? (
                <CampRegistrationForm
                  campers={campers}
                  guardianDefaults={guardianDefaults}
                  preselectedWeekId={preselectedWeekId}
                  weeks={weeks}
                />
              ) : (
                <div className="camp-signin">
                  <p>
                    Sign in or create a free account to register. Your account
                    keeps your camper&apos;s details, receipts and schedule in one place.
                  </p>
                  <div>
                    <Link
                      className="button button-primary"
                      href={`/signup?next=${encodeURIComponent(`/camp${preselectedWeekId ? `?week=${preselectedWeekId}` : ""}#register`)}`}
                    >
                      Create an account
                    </Link>
                    <Link
                      className="button button-secondary"
                      href={`/login?next=${encodeURIComponent(`/camp${preselectedWeekId ? `?week=${preselectedWeekId}` : ""}#register`)}`}
                    >
                      Sign in
                    </Link>
                  </div>
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="camp-empty">
            <h2>No camp sessions are currently listed.</h2>
            <p>
              Contact Allens Lane Art Center for current summer program information.
            </p>
          </section>
        )}
      </main>
    </SiteFrame>
  );
}

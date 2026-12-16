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
  CAMPER_PROFILE_COLUMNS,
  camperDetailsFromRow,
  formatDateRange,
  type CamperProfileRow,
} from "@/lib/camp";
import { createClient } from "@/lib/supabase/server";
import { CAMP_ARTWORK } from "@/lib/camp-artwork";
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
  const [featuredCamp] = camps;
  const [featuredWeek, ...otherWeeks] = weeks;

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  let campers: HouseholdCamper[] = [];
  let guardianDefaults = { name: "", phone: "", email: "" };
  if (user) {
    const [{ data: participants }, { data: profiles }, { data: profile }, { data: documents }] = await Promise.all([
      supabase
        .from("participants")
        .select("id,first_name,last_name,birth_date,is_account_holder")
        .eq("account_id", user.sub)
        .eq("is_account_holder", false)
        .order("first_name"),
      supabase
        .from("camper_profiles")
        .select(`${CAMPER_PROFILE_COLUMNS},updated_at`)
        .eq("account_id", user.sub)
        .order("updated_at", { ascending: false }),
      supabase.from("profiles").select("full_name").eq("id", user.sub).maybeSingle(),
      supabase.from("camper_documents").select("participant_id,kind").eq("account_id", user.sub),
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
      documentKinds: (documents ?? [])
        .filter((document) => document.participant_id === participant.id)
        .map((document) => document.kind),
    }));
    const latest = profiles?.[0];
    guardianDefaults = {
      name: latest?.guardian_name || profile?.full_name || "",
      phone: latest?.guardian_phone || "",
      email: latest?.guardian_email || (typeof user.email === "string" ? user.email : ""),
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
        </section>
        {featuredCamp && featuredWeek && (
          <section aria-label="Featured camp" className="featured-event has-artwork camp-feature">
            <div className="featured-event-artwork">
              {/* Camp artwork can be hosted on the Allens Lane website or uploaded by staff. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" src={featuredCamp.image_path || CAMP_ARTWORK} fetchPriority="high" />
            </div>
            <div className="featured-event-copy">
              <h2>{featuredWeek.title}</h2>
              {featuredWeek.schedule && <p className="featured-event-date">{featuredWeek.schedule}</p>}
              {featuredWeek.ageRange && <p>{featuredWeek.ageRange}</p>}
              {featuredCamp.short_description && <p>{featuredCamp.short_description}</p>}
              <p><strong>{featuredWeek.waitlistOnly ? "Waitlist" : formatPrice(featuredWeek.priceCents)}</strong></p>
              <div className="camp-feature-actions">
                <Link
                  className="button button-primary"
                  href={featuredWeek.waitlistOnly ? `/waitlist/${featuredWeek.id}` : `/camp?week=${featuredWeek.id}#register`}
                >
                  {featuredWeek.waitlistOnly ? "Join the waitlist" : "Register a camper"}
                </Link>
                <Link className="button button-secondary" href={`/camp/${featuredWeek.slug}`}>
                  Camp details
                </Link>
              </div>
            </div>
          </section>
        )}
        <section className="camp-overview">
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
            {otherWeeks.length > 0 && <section className="camp-week-list" aria-label="Other camp listings">
              {otherWeeks.map((week) => (
                <Link href={`/camp/${week.slug}`} key={week.id}>
                  <strong>{week.title}</strong>
                  <span>{[week.schedule, week.ageRange].filter(Boolean).join(" · ")}</span>
                  <b>{week.waitlistOnly ? "Waitlist" : formatPrice(week.priceCents)}</b>
                </Link>
              ))}
            </section>}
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
                  accountId={user.sub}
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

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
  campRegistrationOpen,
  DEFAULT_CAMP_PAGE_SUBTITLE,
  DEFAULT_CAMP_PAGE_TITLE,
  CAMPER_PROFILE_COLUMNS,
  currentCampYear,
  type CampYear,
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
  const supabase = await createClient();
  const [allCamps, { data: campYears }, { data: weekYears }] = await Promise.all([
    getPublishedCatalogItems("camp"),
    supabase.from("camp_seasons").select("*").eq("status", "published"),
    supabase.from("catalog_items").select("id,camp_season_id").eq("item_type", "camp").eq("status", "published"),
  ]);
  // Show the current camp year's details and only its weeks.
  const campYear = currentCampYear((campYears ?? []) as CampYear[]);
  const yearOf = new Map((weekYears ?? []).map((row) => [row.id, row.camp_season_id as string | null]));
  const camps = campYear ? allCamps.filter((item) => yearOf.get(item.id) === campYear.id) : allCamps;
  const registrationOpen = campRegistrationOpen(campYear);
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
      ageRange: null,
      priceCents: item.price_cents,
      aftercareCents: aftercarePriceCents(metadata),
      waitlistOnly: metadata.availability === "waitlist",
      fullAgeGroups: [],
    };
  });
  const [featuredCamp] = camps;
  const [featuredWeek] = weeks;
  const firstDay = camps.find((item) => item.starts_on)?.starts_on ?? null;
  const lastDay = camps.map((item) => item.ends_on).filter(Boolean).sort().at(-1) ?? null;
  const lowestPrice = weeks.length ? Math.min(...weeks.map((week) => week.priceCents)) : 0;

  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  let campers: HouseholdCamper[] = [];
  let fullGroups: { catalog_item_id: string; age_group: string }[] = [];
  let guardianDefaults = { name: "", phone: "", email: "" };
  if (user && registrationOpen) {
    const [{ data: participants }, { data: profiles }, { data: profile }, { data: documents }, { data: phoneOnFile }, { data: full }, { data: offers }] = await Promise.all([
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
      supabase.rpc("my_phone_number"),
      supabase.rpc("full_camp_groups"),
      supabase
        .from("waitlist_entries")
        .select("participant_id,catalog_item_id")
        .eq("account_id", user.sub)
        .eq("status", "offered"),
    ]);
    fullGroups = (full ?? []) as typeof fullGroups;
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
      offeredWeekIds: (offers ?? [])
        .filter((offer) => offer.participant_id === participant.id)
        .map((offer) => offer.catalog_item_id),
    }));
    const latest = profiles?.[0];
    const accountName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";
    guardianDefaults = {
      name: latest?.guardian_name || profile?.full_name || accountName,
      phone: latest?.guardian_phone || (typeof phoneOnFile === "string" ? phoneOnFile : ""),
      email: latest?.guardian_email || (typeof user.email === "string" ? user.email : ""),
    };
  }

  return (
    <SiteFrame>
      <main className="catalog-page">
        <section className="catalog-intro">
          <p className="eyebrow">Summer camp</p>
          <h1>{campYear?.page_title || DEFAULT_CAMP_PAGE_TITLE}</h1>
          <p>{campYear?.page_subtitle || DEFAULT_CAMP_PAGE_SUBTITLE}</p>
        </section>
        {campYear && featuredWeek ? (
          <section aria-label="This year's camp" className="featured-event has-artwork camp-feature">
            <div className="featured-event-artwork">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" src={campYear.image_path || featuredCamp?.image_path || CAMP_ARTWORK} fetchPriority="high" />
            </div>
            <div className="featured-event-copy">
              <h2>{campYear.title}</h2>
              {firstDay ? (
                <p className="featured-event-date">
                  {formatDateRange(firstDay, lastDay)} · {weeks.length} week{weeks.length === 1 ? "" : "s"}
                </p>
              ) : null}
              {campYear.short_description ? <p>{campYear.short_description}</p> : null}
              <p><strong>{formatPrice(lowestPrice)} per week</strong></p>
              <div className="camp-feature-actions">
                {registrationOpen ? (
                  <Link className="button button-primary" href="/camp#register">
                    Register a camper
                  </Link>
                ) : (
                  <>
                    <p className="camp-closed-note">Registration is not open right now.</p>
                    <Link className="button button-primary" href="/camp#weeks">
                      See the camp weeks
                    </Link>
                  </>
                )}
              </div>
            </div>
          </section>
        ) : featuredCamp && featuredWeek ? (
          <section aria-label="Featured camp" className="featured-event has-artwork camp-feature">
            <div className="featured-event-artwork">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" src={featuredCamp.image_path || CAMP_ARTWORK} fetchPriority="high" />
            </div>
            <div className="featured-event-copy">
              <h2>{featuredWeek.title}</h2>
              {featuredWeek.schedule && <p className="featured-event-date">{featuredWeek.schedule}</p>}
              {featuredCamp.short_description && <p>{featuredCamp.short_description}</p>}
              <p><strong>{featuredWeek.waitlistOnly ? "Waitlist" : formatPrice(featuredWeek.priceCents)}</strong></p>
              <div className="camp-feature-actions">
                <Link className="button button-primary" href={`/camp?week=${featuredWeek.id}#register`}>
                  Register a camper
                </Link>
              </div>
            </div>
          </section>
        ) : null}
        {campYear?.description ? (
          <section className="camp-year-description">
            {campYear.description.split(/\n{2,}/).map((paragraph: string, index: number) => (
              <p key={index}>{paragraph}</p>
            ))}
          </section>
        ) : null}
        <section className="camp-overview">
          <div>
            <strong>Camp day</strong>
            <span>{campYear?.camp_day_text || "9:30 AM – 3:30 PM"}</span>
          </div>
          <div>
            <strong>Before care</strong>
            <span>{campYear?.beforecare_text || "8:30 – 9:30 AM included"}</span>
          </div>
          <div>
            <strong>Aftercare</strong>
            <span>{campYear?.aftercare_text || "3:30 – 5:30 PM · weekly option"}</span>
          </div>
        </section>
        {weeks.length && !registrationOpen ? (
          <section className="camp-weeks-info" id="weeks">
            <p className="eyebrow">Camp weeks</p>
            <h2>What&apos;s happening each week</h2>
            <p>Registration is not open right now. Here is what we have planned.</p>
            <ul className="camp-week-list">
              {weeks.map((week, index) => {
                const about = camps[index].description || camps[index].short_description;
                const theme = (camps[index].metadata as { theme?: string } | null)?.theme;
                return (
                  <li key={week.id}>
                    <h3>
                      <Link href={`/camp/${week.slug}`}>{week.title}</Link>
                    </h3>
                    {week.schedule ? <strong>{week.schedule}</strong> : null}
                    {theme ? <span>{theme}</span> : null}
                    <span>
                      {formatPrice(week.priceCents)}
                      {week.aftercareCents ? ` · Aftercare ${formatPrice(week.aftercareCents)}` : ""}
                    </span>
                    {about ? <p>{about}</p> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : weeks.length ? (
          <>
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
                  weeks={weeks.map((week) => ({
                    ...week,
                    fullAgeGroups: fullGroups
                      .filter((entry) => entry.catalog_item_id === week.id)
                      .map((entry) => entry.age_group),
                  }))}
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

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFrame } from "@/components/site-frame";
import { RichText } from "@/components/rich-text";
import { EventShare } from "@/components/event-share";
import { TicketCheckout } from "@/components/ticket-checkout";
import { ResendTickets } from "@/components/resend-tickets";
import { eventExtras, getPublicEventBySlug, getStaffEventPreview, nowMs, runningTimeText, sessionAvailability, sessionEndsAt, venueFor, type EventSession, type PublicEvent } from "@/lib/events";
import { eventDateBadge, eventEndDateText, eventTimeText, formatEventWhen } from "@/lib/event-times";
import { plainText } from "@/lib/rich-text";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const longDate = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "America/New_York",
});

function money(cents: number) {
  return cents === 0 ? "Free" : `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
}

function priceSummary(event: PublicEvent) {
  const prices = event.sessions.flatMap((session) => session.ticket_types.map((tier) => tier.price_cents));
  if (!prices.length) return null;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  if (high === 0) return "Free";
  return low === high ? money(low) : `${money(low)} – ${money(high)}`;
}

function googleCalendarUrl(event: PublicEvent, session: EventSession, venue: string) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = session.doors_open_at ?? session.starts_at;
  const end = session.ends_at ?? new Date(new Date(session.starts_at).getTime() + 2 * 60 * 60 * 1000).toISOString();
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${stamp(start)}/${stamp(end)}`,
    details: `${formatEventWhen(session, "full")}\n\n${plainText(event.short_description ?? event.description, 600)}`,
    location: venue,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function cssUrl(url: string) {
  return `url("${url.replace(/["\\\n]/g, encodeURIComponent)}")`;
}

type EventPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string | string[] }>;
};

export async function generateMetadata({ params, searchParams }: EventPageProps): Promise<Metadata> {
  if ((await searchParams).preview === "1") {
    return { title: "Event preview", robots: { index: false, follow: false } };
  }
  const { slug } = await params;
  const event = await getPublicEventBySlug(slug);
  if (!event) return { title: "Event not found" };
  const session = event.sessions[0];
  const description = [session ? formatEventWhen(session) : null, plainText(event.short_description ?? event.description, 160)]
    .filter(Boolean)
    .join(" · ");
  return {
    title: `${event.title} | Allens Lane Art Center`,
    description,
    openGraph: {
      title: event.title,
      description,
      type: "website",
      images: event.image_path ? [{ url: event.image_path, alt: `${event.title} flyer` }] : undefined,
    },
    twitter: {
      card: event.image_path ? "summary_large_image" : "summary",
      title: event.title,
      description,
      images: event.image_path ? [event.image_path] : undefined,
    },
  };
}

function Icon({ name }: { name: "calendar" | "clock" | "pin" | "ticket" }) {
  const paths = {
    calendar: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
    clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
    pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    ticket: "M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7zM14 7v10",
  };
  return (
    <svg aria-hidden="true" className="event-fact-icon" height="22" viewBox="0 0 24 24" width="22">
      <path d={paths[name]} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

export default async function EventDetailPage({ params, searchParams }: EventPageProps) {
  const { slug } = await params;
  const preview = (await searchParams).preview === "1";
  const event = preview ? await getStaffEventPreview(slug) : await getPublicEventBySlug(slug);
  if (!event) notFound();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const signedIn = Boolean(claims?.claims);

  const first = event.sessions[0];
  const venue = venueFor(event, first);
  const price = priceSummary(event);
  const { presenter, runningTimeMinutes } = eventExtras(event);
  const flyer = event.image_path;
  const badge = eventDateBadge(first?.starts_at);
  const now = nowMs();
  const isPast = event.sessions.length > 0 && event.sessions.every((session) => sessionEndsAt(session) < now);
  const onSale = event.sessions.filter((session) => ["available", "selling_fast"].includes(sessionAvailability(session, now)));
  const soldOut = !isPast && event.sessions.length > 0 && !onSale.length && event.sessions.some((session) => sessionAvailability(session, now) === "sold_out");
  const hasTickets = onSale.length > 0;
  const ticketsHref = `/events/${event.slug}/tickets`;
  const description = event.description ?? event.short_description;

  return (
    <SiteFrame>
      <main className="event-page">
        {preview && (
          <div className="event-preview-notice">
            <span>Staff preview · Shows the last saved changes</span>
            <Link href={`/admin/events/${event.id}`}>Back to edit event</Link>
          </div>
        )}
        <section className={`event-hero${flyer ? " has-flyer" : ""}`}>
          {flyer ? <div aria-hidden="true" className="event-hero-backdrop" style={{ backgroundImage: cssUrl(flyer) }} /> : null}
          <div className="event-hero-inner">
            <Link className="event-back" href="/events">
              ← All events
            </Link>
            <div className="event-hero-grid">
              {flyer ? (
                <a className="event-flyer" href={flyer} rel="noopener" target="_blank" title="Open the full-size flyer">
                  {/* Flyers are hosted in Supabase Storage at any size, so a plain img keeps their full detail. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img alt={`${event.title} flyer`} src={flyer} />
                  <span>View full flyer</span>
                </a>
              ) : (
                <div aria-hidden="true" className="event-flyer event-flyer-placeholder">
                  <span>{badge.month}</span>
                  <strong>{badge.day}</strong>
                  <em>Live at the Lane</em>
                </div>
              )}
              <div className="event-hero-copy">
                <p className="eyebrow">{event.audience ?? "Live at the Lane"}</p>
                <h1>{event.title}</h1>
                {presenter ? <p className="event-presenter">Presented by {presenter}</p> : null}
                {event.short_description && event.description ? (
                  <p className="event-lede">{plainText(event.short_description, 400)}</p>
                ) : null}
                <ul className="event-facts">
                  {first ? (
                    <li>
                      <Icon name="calendar" />
                      <div>
                        <strong>
                          {longDate.format(new Date(first.starts_at))}
                          {eventEndDateText(first) ? ` – ${eventEndDateText(first)}` : ""}
                        </strong>
                        {event.sessions.length > 1 ? <span>+ {event.sessions.length - 1} more dates below</span> : null}
                      </div>
                    </li>
                  ) : (
                    <li>
                      <Icon name="calendar" />
                      <div>
                        <strong>Date to be announced</strong>
                      </div>
                    </li>
                  )}
                  {first ? (
                    <li>
                      <Icon name="clock" />
                      <div className="event-times">
                        {first.doors_open_at ? (
                          <span>
                            <small>Doors open</small>
                            <strong>{eventTimeText({ starts_at: first.doors_open_at })}</strong>
                          </span>
                        ) : null}
                        <span>
                          <small>Show starts</small>
                          <strong>{eventTimeText({ starts_at: first.starts_at })}</strong>
                        </span>
                      </div>
                    </li>
                  ) : null}
                  <li>
                    <Icon name="pin" />
                    <div>
                      <strong>{venue.name}</strong>
                      {venue.address ? <span>{venue.address}</span> : null}
                      <a className="event-inline-link" href={venue.mapUrl} rel="noopener noreferrer" target="_blank">
                        Get directions
                      </a>
                    </div>
                  </li>
                  {price ? (
                    <li>
                      <Icon name="ticket" />
                      <div>
                        <strong>{price}</strong>
                        <span>{price === "Free" ? "Reserve your free tickets" : "Tickets"}</span>
                      </div>
                    </li>
                  ) : null}
                </ul>
                <div className="event-hero-actions">
                  {hasTickets && preview ? (
                    <button type="button" className="button button-primary event-cta" disabled>
                      {price === "Free" ? "Reserve tickets" : "Get tickets"}
                    </button>
                  ) : hasTickets ? (
                    <Link className="button button-primary event-cta" href={ticketsHref}>
                      {price === "Free" ? "Reserve tickets" : "Get tickets"}
                    </Link>
                  ) : isPast ? (
                    <span className="event-status">This event has ended</span>
                  ) : soldOut ? (
                    <span className="event-status">Sold out</span>
                  ) : null}
                  {first && !isPast ? (
                    <a className="event-chip" href={googleCalendarUrl(event, first, venue.address ? `${venue.name}, ${venue.address}` : venue.name)} rel="noopener noreferrer" target="_blank">
                      <svg aria-hidden="true" height="16" viewBox="0 0 24 24" width="16">
                        <path d="M7 3v3M17 3v3M4 9h16M12 12v6M9 15h6M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
                      </svg>
                      Add to calendar
                    </a>
                  ) : null}
                  {!preview && <EventShare title={event.title} />}
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="event-body">
          <article className="event-about">
            <p className="eyebrow">About the event</p>
            {description ? (
              <RichText className="event-description" source={description} />
            ) : (
              <p className="event-description">Contact Allens Lane Art Center for additional event information.</p>
            )}

            <h2 className="event-section-title">Plan your visit</h2>
            <div className="event-schedule">
              <dl>
                {event.sessions.length > 1 ? (
                  <>
                    <dt>Dates</dt>
                    <dd>
                      <ul className="event-date-list">
                        {event.sessions.map((session) => (
                          <li key={session.id}>{formatEventWhen(session)}</li>
                        ))}
                      </ul>
                    </dd>
                  </>
                ) : first ? (
                  <>
                    <dt>Date</dt>
                    <dd>
                      {longDate.format(new Date(first.starts_at))}
                      {eventEndDateText(first) ? ` – ${eventEndDateText(first)}` : ""}
                    </dd>
                    {first.doors_open_at ? (
                      <>
                        <dt>Doors open</dt>
                        <dd>{eventTimeText({ starts_at: first.doors_open_at })}</dd>
                      </>
                    ) : null}
                    <dt>Show starts</dt>
                    <dd>{eventTimeText({ starts_at: first.starts_at })}</dd>
                  </>
                ) : null}
                {runningTimeMinutes ? (
                  <>
                    <dt>Running time</dt>
                    <dd>{runningTimeText(runningTimeMinutes)}</dd>
                  </>
                ) : null}
                <dt>Venue</dt>
                <dd>
                  {venue.name}
                  {venue.address ? <span>{venue.address}</span> : null}
                  <a className="event-inline-link" href={venue.mapUrl} rel="noopener noreferrer" target="_blank">
                    Map &amp; directions
                  </a>
                </dd>
              </dl>
            </div>
          </article>

          <aside className="event-tickets" id="tickets">
            <p className="eyebrow">Tickets</p>
            {isPast ? (
              <p className="event-tickets-note">This event has already taken place. See what else is coming up on our <Link href="/events">events page</Link>.</p>
            ) : event.sessions.length > 1 ? (
              <>
                <ul className="event-tiers">
                  {Array.from(new Map(event.sessions.flatMap((session) => session.ticket_types).map((tier) => [`${tier.name}|${tier.price_cents}`, tier])).values()).map((tier) => (
                    <li key={tier.id}>
                      <div>
                        <strong>{tier.name}</strong>
                        {tier.description ? <p>{tier.description}</p> : null}
                      </div>
                      <span>{money(tier.price_cents)}</span>
                    </li>
                  ))}
                </ul>
                <p className="event-tickets-note">{event.sessions.length} dates · {hasTickets ? `${onSale.length} on sale` : soldOut ? "all sold out" : "not on sale"}</p>
                {hasTickets && !preview ? (
                  <Link className="button button-primary event-tickets-choose" href={ticketsHref}>
                    Choose a date
                  </Link>
                ) : null}
              </>
            ) : event.sessions.length ? (
              event.sessions.map((session) => (
                <div className="event-ticket-session" key={session.id}>
                  {session.ticket_types.length ? (
                    <ul className="event-tiers">
                      {session.ticket_types.map((tier) => (
                        <li key={tier.id}>
                          <div>
                            <strong>{tier.name}</strong>
                            {tier.description ? <p>{tier.description}</p> : null}
                          </div>
                          <span>{money(tier.price_cents)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="event-tickets-note">Tickets aren&apos;t on sale for this date yet.</p>
                  )}
                  {sessionAvailability(session, now) === "sold_out" ? (
                    <p className="event-tickets-note"><strong>Sold out.</strong></p>
                  ) : preview || sessionEndsAt(session) < now ? null : (
                    <TicketCheckout next={`/events/${event.slug}`} sessionId={session.id} signedIn={signedIn} tiers={session.ticket_types.filter((tier) => tier.capacity === null || tier.capacity > 0)} />
                  )}
                </div>
              ))
            ) : (
              <p className="event-tickets-note">Ticket options are not available for this event. Contact Allens Lane Art Center for assistance.</p>
            )}
            {preview && hasTickets && (
              <p className="event-tickets-note">Booking is disabled in staff preview.</p>
            )}
            {!preview && event.sessions.length === 1 ? (
              <Link className="event-tickets-more" href={ticketsHref}>
                See all dates, pricing &amp; policies →
              </Link>
            ) : null}
            {!preview && <ResendTickets />}
            {hasTickets && !signedIn ? (
              <p className="event-tickets-help">A free account keeps your tickets in one place and lets you show them on your phone at the door.</p>
            ) : null}
          </aside>
        </div>

        {hasTickets ? (
          <div className="event-mobile-bar">
            <div>
              <strong>{event.title}</strong>
              <span>
                {first ? formatEventWhen(first) : ""}
                {price ? ` · ${price}` : ""}
              </span>
            </div>
            <Link className="button button-primary" href={ticketsHref}>
              Tickets
            </Link>
          </div>
        ) : null}
      </main>
    </SiteFrame>
  );
}

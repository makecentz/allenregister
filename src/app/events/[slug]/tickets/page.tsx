import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFrame } from "@/components/site-frame";
import { RichText } from "@/components/rich-text";
import { ResendTickets } from "@/components/resend-tickets";
import { TicketCheckout } from "@/components/ticket-checkout";
import {
  AVAILABILITY_LABELS,
  eventExtras,
  getPublicEventBySlug,
  nowMs,
  runningTimeText,
  sessionAvailability,
  venueFor,
  type Availability,
} from "@/lib/events";
import { eventDateBadge, eventEndDateText, eventTimeText } from "@/lib/event-times";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "America/New_York" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });

function money(cents: number) {
  return cents === 0 ? "Free" : `$${(cents / 100).toFixed(2)}`;
}

const LEGEND: Availability[] = ["available", "selling_fast", "sold_out", "off_sale"];

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const event = await getPublicEventBySlug(slug);
  if (!event) return { title: "Event not found" };
  return {
    title: `${event.title} tickets | Allens Lane Art Center`,
    description: `Dates, prices and tickets for ${event.title} at Allens Lane Art Center.`,
    openGraph: event.image_path ? { images: [{ url: event.image_path }] } : undefined,
  };
}

export default async function EventTicketsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await getPublicEventBySlug(slug);
  if (!event) notFound();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const signedIn = Boolean(claims?.claims);
  const now = nowMs();
  const { runningTimeMinutes, refundPolicy } = eventExtras(event);
  const venue = venueFor(event, event.sessions[0]);

  // Every distinct ticket type and price, for the pricing list.
  const pricing = Array.from(
    new Map(
      event.sessions.flatMap((session) => session.ticket_types).map((tier) => [`${tier.name}|${tier.price_cents}`, tier]),
    ).values(),
  );

  return (
    <SiteFrame>
      <main className="event-tickets-page">
        <header className="tickets-header">
          {event.image_path ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt="" className="tickets-header-flyer" src={event.image_path} />
          ) : null}
          <div>
            <Link className="browse-link" href={`/events/${event.slug}`}>
              ← Event details
            </Link>
            <p className="eyebrow">{event.audience ?? "Live at the Lane"}</p>
            <h1>{event.title} tickets</h1>
          </div>
        </header>

        <ul aria-label="Availability key" className="availability-legend">
          {LEGEND.map((key) => (
            <li key={key}>
              <i className={`availability-dot availability-${key}`} />
              {AVAILABILITY_LABELS[key]}
            </li>
          ))}
        </ul>

        <section aria-label="Dates" className="tickets-dates">
          {event.sessions.length ? (
            event.sessions.map((session) => {
              const status = sessionAvailability(session, now);
              const badge = eventDateBadge(session.starts_at);
              const endText = eventEndDateText(session);
              const buyable = status === "available" || status === "selling_fast";
              const tiers = session.ticket_types.filter((tier) => tier.capacity === null || tier.capacity > 0);
              const row = (
                <>
                  <div className="tickets-date-badge">
                    <span>{badge.month}</span>
                    <strong>{badge.day}</strong>
                  </div>
                  <div className="tickets-date-copy">
                    <strong>
                      {weekday.format(new Date(session.starts_at))} · {eventTimeText({ starts_at: session.starts_at })}
                    </strong>
                    <span>
                      {shortDate.format(new Date(session.starts_at))}
                      {endText ? ` – ${endText}` : ""}
                      {session.doors_open_at ? ` · Doors ${eventTimeText({ starts_at: session.doors_open_at })}` : ""}
                    </span>
                    <span className={`tickets-status availability-text-${status}`}>{AVAILABILITY_LABELS[status]}</span>
                  </div>
                </>
              );
              return buyable ? (
                <details className={`tickets-date availability-${status}`} key={session.id} open={event.sessions.length === 1}>
                  <summary>
                    {row}
                    <span className="tickets-date-action">
                      <span className="when-closed">Buy tickets</span>
                      <span className="when-open">Close</span>
                    </span>
                  </summary>
                  <div className="tickets-date-checkout">
                    <ul className="event-tiers">
                      {tiers.map((tier) => (
                        <li key={tier.id}>
                          <div>
                            <strong>{tier.name}</strong>
                            {tier.description ? <p>{tier.description}</p> : null}
                            {tier.capacity !== null && tier.capacity <= 10 ? <p className="tickets-left">Only {tier.capacity} left</p> : null}
                          </div>
                          <span>{money(tier.price_cents)}</span>
                        </li>
                      ))}
                    </ul>
                    <TicketCheckout next={`/events/${event.slug}/tickets`} sessionId={session.id} signedIn={signedIn} tiers={tiers} />
                  </div>
                </details>
              ) : (
                <div className={`tickets-date availability-${status}`} key={session.id}>
                  <div className="tickets-date-summary">
                    {row}
                    <span className="tickets-date-action is-disabled">{AVAILABILITY_LABELS[status]}</span>
                  </div>
                </div>
              );
            })
          ) : (
            <p className="event-tickets-note">Dates for this event haven&apos;t been announced yet.</p>
          )}
        </section>

        <div className="tickets-resend">
          <ResendTickets />
        </div>

        <div className="tickets-info">
          <div>
            <section>
              <h2>Pricing</h2>
              {pricing.length ? (
                <ul className="tickets-pricing">
                  {pricing.map((tier) => (
                    <li key={tier.id}>
                      <span>{tier.name}</span>
                      <strong>{money(tier.price_cents)}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Pricing will be announced soon.</p>
              )}
            </section>
            {runningTimeMinutes ? (
              <section>
                <h2>Running time</h2>
                <p>{runningTimeText(runningTimeMinutes)}</p>
              </section>
            ) : null}
            <section>
              <h2>Additional information</h2>
              <h3>Refund &amp; exchange policy</h3>
              {refundPolicy ? (
                <RichText className="tickets-policy" source={refundPolicy} />
              ) : (
                <p className="tickets-policy">
                  Tickets are final sale unless the event is cancelled or rescheduled. See our full{" "}
                  <Link href="/refunds">refund policy</Link>.
                </p>
              )}
            </section>
          </div>
          <section className="tickets-venue">
            <h2>{venue.name}</h2>
            {venue.address ? <p>{venue.address}</p> : null}
            <iframe
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              src={venue.embedUrl}
              title={`Map of ${venue.name}`}
            />
            <a className="button" href={venue.mapUrl} rel="noopener noreferrer" target="_blank">
              Open in Google Maps
            </a>
          </section>
        </div>
      </main>
    </SiteFrame>
  );
}

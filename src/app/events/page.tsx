import Link from "next/link";
import { SiteFrame } from "@/components/site-frame";
import { getPublicEvents, nowMs, pickFeaturedEvent } from "@/lib/events";
import { eventDateBadge, formatEventWhen } from "@/lib/event-times";

export const instant = false;

export default async function EventsPage() {
  const events = await getPublicEvents();
  const featured = pickFeaturedEvent(events, nowMs());
  const otherEvents = events.filter((event) => event.id !== featured?.event.id);
  return (
    <SiteFrame>
      <main className="catalog-page">
        <section className="catalog-intro">
          <p className="eyebrow">Live at the Lane</p>
          <h1>Events & performances.</h1>
          <p>
            Gather for theatre, music, exhibitions, workshops, and joyful
            community moments.
          </p>
        </section>
        {featured && (
          <section className={`featured-event${featured.event.image_path ? " has-artwork" : ""}`} aria-label="Featured event">
            {featured.event.image_path && (
              <div className="featured-event-artwork">
                {/* Flyers can be stored externally or uploaded by staff. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt={`Flyer for ${featured.event.title}`} src={featured.event.image_path} fetchPriority="high" />
              </div>
            )}
            <div className="featured-event-copy">
              <h2>{featured.event.title}</h2>
              <p className="featured-event-date">{formatEventWhen(featured.session, "full")}</p>
              <p>{featured.session.location ?? featured.event.location ?? "Allens Lane Art Center"}</p>
              {featured.event.short_description && <p>{featured.event.short_description}</p>}
              <Link className="button button-primary" href={`/events/${featured.event.slug}`}>
                View event details
              </Link>
            </div>
          </section>
        )}
        {otherEvents.length > 0 && (
          <section className="event-list" aria-label={featured ? "Other events" : "Events"}>
            {featured && <h2 className="other-events-heading">Other events</h2>}
            {otherEvents.map((event) => {
              const session = event.sessions[0];
              const date = eventDateBadge(session?.starts_at);
              const price = session?.ticket_types.length
                ? Math.min(
                    ...session.ticket_types.map((tier) => tier.price_cents),
                  )
                : null;
              return (
                <article className="event-row" key={event.id}>
                  <div className="event-date">
                    <span>{date.month}</span>
                    <strong>{date.day}</strong>
                  </div>
                  <div className="event-list-content">
                    {event.image_path && (
                      <Link className="event-list-artwork" href={`/events/${event.slug}`} aria-label={`View ${event.title}`}>
                        {/* Event flyers may be hosted in Storage or on an organizer's site. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img alt="" src={event.image_path} loading="lazy" decoding="async" />
                      </Link>
                    )}
                    <div className="event-details">
                    <p className="eyebrow">{event.audience ?? "Event"}</p>
                    <h3>
                      <Link href={`/events/${event.slug}`}>{event.title}</Link>
                    </h3>
                    <p>
                      {session
                        ? `${formatEventWhen(session)} · ${session.location ?? event.location ?? "Allens Lane Art Center"}`
                        : (event.short_description ?? "See event details for complete information.")}
                    </p>
                    </div>
                  </div>
                  <div className="event-action">
                    <strong>
                      {price === null
                        ? "View details"
                        : price === 0
                          ? "Free"
                          : `From $${(price / 100).toFixed(2)}`}
                    </strong>
                    <Link
                      className="button button-primary"
                      href={`/events/${event.slug}`}
                    >
                      Details
                    </Link>
                  </div>
                </article>
              );
            })}
          </section>
        )}
        {!events.length && (
          <section className="camp-empty">
            <h2>No events are listed right now.</h2>
            <p>
              Join the Allens Lane mailing list for updates on performances,
              exhibitions, and community events.
            </p>
            <Link className="button button-primary" href="/newsletter">
              Join the mailing list
            </Link>
          </section>
        )}
      </main>
    </SiteFrame>
  );
}

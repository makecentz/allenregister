import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFrame } from "@/components/site-frame";
import { getPublicEventBySlug } from "@/lib/events";
import { eventEndDateText, eventTimeText } from "@/lib/event-times";
import { TicketCheckout } from "@/components/ticket-checkout";
import { createClient } from "@/lib/supabase/server";
export const instant = false;
export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const event = await getPublicEventBySlug(slug);
  if (!event) notFound();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  return (
    <SiteFrame>
      <main className="class-detail">
        <Link className="browse-link" href="/events">
          ← All events
        </Link>
        <div className="class-detail-layout">
          <section>
            <p className="eyebrow">{event.audience ?? "Live at the Lane"}</p>
            <h1>{event.title}</h1>
            <p className="class-detail-description">
              {event.description ??
                event.short_description ??
                "Contact Allens Lane Art Center for additional event information."}
            </p>
            {event.sessions.map((session) => (
              <dl key={session.id}>
                <dt>Date</dt>
                <dd>
                  {new Intl.DateTimeFormat("en-US", {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                    timeZone: "America/New_York",
                  }).format(new Date(session.starts_at))}
                  {eventEndDateText(session)
                    ? ` – ${eventEndDateText(session)}`
                    : ""}
                </dd>
                {session.doors_open_at ? (
                  <>
                    <dt>Doors open</dt>
                    <dd>{eventTimeText({ starts_at: session.doors_open_at })}</dd>
                  </>
                ) : null}
                <dt>Show starts</dt>
                <dd>{eventTimeText({ starts_at: session.starts_at })}</dd>
                <dt>Where</dt>
                <dd>
                  {session.location ??
                    event.location ??
                    "Allens Lane Art Center"}
                </dd>
              </dl>
            ))}
          </section>
          <aside>
            <p className="eyebrow">Ticket options</p>
            {event.sessions.map((session) => (
              <div key={session.id}>
                {session.ticket_types.map((tier) => (
                  <div className="ticket-tier" key={tier.id}>
                    <strong>{tier.name}</strong>
                    <p>{tier.description}</p>
                    <span>
                      {tier.price_cents === 0
                        ? "Free"
                        : `$${(tier.price_cents / 100).toFixed(2)}`}
                    </span>
                  </div>
                ))}
                <TicketCheckout
                  sessionId={session.id}
                  tiers={session.ticket_types}
                  signedIn={Boolean(claims?.claims)}
                  next={`/events/${event.slug}`}
                />
              </div>
            ))}
            {!event.sessions.length ? (
              <p>Ticket options are not available for this event. Contact Allens Lane Art Center for assistance.</p>
            ) : null}
          </aside>
        </div>
      </main>
    </SiteFrame>
  );
}

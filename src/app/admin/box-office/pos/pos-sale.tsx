"use client";

import Link from "next/link";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { sellBoxOfficeTickets } from "@/app/admin/box-office-actions";
import { PAYMENT_OPTIONS, posMoney } from "./pos-options";
import type { EventDateOption } from "@/lib/box-office";

type SaleDate = EventDateOption & { when: string };
type CustomerField = "name" | "email";

function CompleteSale({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return <button className="button button-primary" disabled={disabled || pending}>
    {pending ? "Processing…" : "Complete sale"}
  </button>;
}

function availability(date: SaleDate) {
  if (!date.ticketTypes.length) return "off sale";
  return date.ticketTypes.every((tier) => tier.capacity !== null && tier.capacity <= 0) ? "sold out" : null;
}

export function PosSale({ dates, initialSession, canEditEvents }: {
  dates: SaleDate[];
  initialSession: string;
  canEditEvents: boolean;
}) {
  const [session, setSession] = useState(initialSession);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [payment, setPayment] = useState("cash");
  const [customer, setCustomer] = useState({ name: "", email: "" });
  const [keyboard, setKeyboard] = useState(false);
  const [field, setField] = useState<CustomerField>("name");
  const [shift, setShift] = useState(false);
  const event = dates.find((date) => date.sessionId === session) ?? dates[0];
  const unavailable = availability(event);
  const count = event.ticketTypes.reduce((sum, type) => sum + (quantities[type.id] ?? 0), 0);
  const cents = payment === "comp" ? 0 : event.ticketTypes.reduce(
    (sum, type) => sum + type.price_cents * (quantities[type.id] ?? 0), 0,
  );

  function keyPress(key: string) {
    setCustomer((previous) => {
      const value = previous[field];
      const limit = field === "name" ? 200 : 320;
      return { ...previous, [field]: key === "Backspace" ? value.slice(0, -1) : (value + key).slice(0, limit) };
    });
    if (key !== "Backspace") setShift(false);
  }

  return <form action={sellBoxOfficeTickets} className="pos-sale">
    <input type="hidden" name="mobilePos" value="yes" />
    <section className="pos-panel" aria-labelledby="pos-tickets">
      <h2 id="pos-tickets">Event and tickets</h2>
      <label className="pos-field">Event date
        <select name="sessionId" value={session} onChange={(event) => {
          setSession(event.target.value);
          setQuantities({});
        }}>
          {dates.map((date) => {
            const labels = [date.when, date.status !== "published" ? "Not published" : null, availability(date)];
            return <option key={date.sessionId} value={date.sessionId}>
              {date.title} · {labels.filter(Boolean).join(" · ")}
            </option>;
          })}
        </select>
      </label>
      {unavailable && <div className="admin-empty">
        <p>{unavailable === "off sale"
          ? "This event date has no active ticket tiers. Activate a tier in the event settings to sell tickets."
          : "This event date is sold out."}</p>
        {canEditEvents && <Link className="button" href={`/admin/events/${event.eventId}`}>Edit event ticket tiers</Link>}
      </div>}
      {!unavailable && event.ticketTypes.map((tier) => {
        const quantity = quantities[tier.id] ?? 0;
        const limit = Math.min(50, tier.capacity ?? 50);
        return <div className="pos-tier" key={tier.id}>
          <input type="hidden" name="ticketTypeId" value={tier.id} />
          <input type="hidden" name={`quantity-${tier.id}`} value={quantity} />
          <div><strong>{tier.name}</strong><small>{posMoney(tier.price_cents)}{tier.capacity !== null ? ` · ${tier.capacity} left` : ""}</small></div>
          <div className="pos-stepper">
            <button type="button" aria-label={`Remove one ${tier.name} ticket`} disabled={quantity === 0} onClick={() => setQuantities({ ...quantities, [tier.id]: quantity - 1 })}>−</button>
            <output aria-label={`${tier.name} quantity`}>{quantity}</output>
            <button type="button" aria-label={`Add one ${tier.name} ticket`} disabled={quantity >= limit} onClick={() => setQuantities({ ...quantities, [tier.id]: quantity + 1 })}>+</button>
          </div>
        </div>;
      })}
    </section>
    {!unavailable && <>
    <section className="pos-panel" aria-labelledby="pos-customer">
      <div className="pos-panel-heading">
        <h2 id="pos-customer">Customer details</h2>
        <button type="button" className="button" aria-expanded={keyboard} aria-controls="pos-keyboard" onClick={() => setKeyboard(!keyboard)}>{keyboard ? "Hide keyboard" : "On-screen keyboard"}</button>
      </div>
      <label className="pos-field">Full name
        <input required name="buyerName" autoComplete="off" maxLength={200} value={customer.name} onFocus={() => setField("name")} inputMode={keyboard ? "none" : "text"} onChange={(event) => setCustomer({ ...customer, name: event.target.value })} />
      </label>
      <label className="pos-field">Email
        <input required name="buyerEmail" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={320} value={customer.email} onFocus={() => setField("email")} inputMode={keyboard ? "none" : "email"} onChange={(event) => setCustomer({ ...customer, email: event.target.value })} />
      </label>
      <div id="pos-keyboard" hidden={!keyboard}>
        <div className="pos-keys">
          <button type="button" aria-pressed={field === "name"} onClick={() => setField("name")}>Name</button>
          <button type="button" aria-pressed={field === "email"} onClick={() => setField("email")}>Email</button>
        </div>
        {["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm", "@._-+'"].map((row) =>
          <div key={row} className="pos-keys">{Array.from(row).map((key) => {
            const label = shift ? key.toUpperCase() : key;
            return <button type="button" key={key} onClick={() => keyPress(label)}>{label}</button>;
          })}</div>,
        )}
        <div className="pos-keys">
          <button type="button" aria-pressed={shift} onClick={() => setShift(!shift)}>Shift</button>
          {field === "name" && <button type="button" onClick={() => keyPress(" ")}>Space</button>}
          <button type="button" onClick={() => keyPress("Backspace")}>Backspace</button>
        </div>
      </div>
      <label className="pos-check"><input type="checkbox" name="accountConsent" value="yes" required />
        <span>I agree to the <a href="/terms" target="_blank" rel="noreferrer">Terms of Use</a> and <a href="/privacy" target="_blank" rel="noreferrer">Privacy Policy</a> and authorize account setup if I’m new.</span>
      </label>
      <label className="pos-check"><input type="checkbox" name="emailInvoice" value="yes" defaultChecked /> Email my paid invoice and tickets</label>
      <p>A new customer receives a separate email to set their password.</p>
    </section>
    <fieldset className="pos-panel">
      <legend>Payment</legend>
      <div className="pos-payments">
        {PAYMENT_OPTIONS.map((option) => <label key={option.value}>
          <input type="radio" name="paymentMethod" value={option.value} checked={payment === option.value} onChange={() => setPayment(option.value)} /> {option.label}
        </label>)}
      </div>
      <p>{payment === "stripe" ? "The customer enters their card in Stripe Checkout." :
        payment === "comp" ? "No payment is collected for complimentary tickets." :
        "Collect payment before completing the sale."}</p>
    </fieldset>
    <div className="pos-total">
      <div aria-live="polite"><small>{count} {count === 1 ? "ticket" : "tickets"}</small><strong>{posMoney(cents)}</strong></div>
      <CompleteSale disabled={count === 0} />
    </div>
    </>}
  </form>;
}

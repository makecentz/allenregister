"use client";

import { useActionState, useState } from "react";
import { resendTicketsAction } from "@/app/events/actions";

/** "Resend my tickets" button that opens a small email form. */
export function ResendTickets({ tone = "light" }: { tone?: "light" | "dark" }) {
  const [open, setOpen] = useState(false);
  const [result, action, pending] = useActionState(resendTicketsAction, null);
  return (
    <div className={`resend-tickets resend-tickets-${tone}`}>
      {open ? (
        <form action={action} className="resend-tickets-form">
          <p>Enter the email you used to order and we&apos;ll resend your tickets for upcoming events.</p>
          <div>
            <label className="sr-only" htmlFor="resend-email">
              Email
            </label>
            <input autoComplete="email" id="resend-email" inputMode="email" name="email" placeholder="email@example.com" required type="email" />
            <button className="button button-primary" disabled={pending} type="submit">
              {pending ? "Sending…" : "Resend"}
            </button>
          </div>
          {result ? (
            <p className={result.ok ? "resend-tickets-ok" : "resend-tickets-error"} role="status">
              {result.message}
            </p>
          ) : null}
        </form>
      ) : (
        <button className="resend-tickets-toggle" onClick={() => setOpen(true)} type="button">
          Already bought tickets? <span>Resend my tickets</span>
        </button>
      )}
    </div>
  );
}

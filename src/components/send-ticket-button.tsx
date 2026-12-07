"use client";

import { useFormStatus } from "react-dom";

export function SendTicketButton() {
  const { pending } = useFormStatus();
  return (
    <button className="button" type="submit" disabled={pending}>
      {pending ? "Sending…" : "Send to customer email"}
    </button>
  );
}

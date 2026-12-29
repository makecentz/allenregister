"use client";

import { useFormStatus } from "react-dom";
import { setCampRegistration } from "@/app/admin/actions";

function SwitchButton({ open, title }: { open: boolean; title: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      aria-checked={open}
      aria-label={`Registration for ${title}`}
      className="camp-switch"
      disabled={pending}
      role="switch"
      title={open ? "Turn registration off" : "Turn registration on"}
    >
      <i aria-hidden="true" />
      <span>{pending ? "Saving…" : open ? "Registration on" : "Registration off"}</span>
    </button>
  );
}

// Turns sign-ups for a whole camp year on or off from the camp years list.
export function CampRegistrationSwitch({ seasonId, open, title }: { seasonId: string; open: boolean; title: string }) {
  return (
    <form action={setCampRegistration} className="camp-switch-form">
      <input name="seasonId" type="hidden" value={seasonId} />
      <input name="open" type="hidden" value={open ? "no" : "yes"} />
      <SwitchButton open={open} title={title} />
    </form>
  );
}

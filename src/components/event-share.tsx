"use client";

import { useState } from "react";

/** Uses the phone's share sheet when there is one, otherwise copies the link. */
export function EventShare({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="event-chip"
      onClick={async () => {
        const url = window.location.href;
        try {
          if (navigator.share) {
            await navigator.share({ title, url });
            return;
          }
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Share sheet closed or clipboard blocked: nothing to do.
        }
      }}
      type="button"
    >
      <svg aria-hidden="true" height="16" viewBox="0 0 24 24" width="16">
        <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
      {copied ? "Link copied" : "Share"}
    </button>
  );
}

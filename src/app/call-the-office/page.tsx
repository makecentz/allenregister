import type { Metadata } from "next";
import Image from "next/image";
import { OFFICE_PHONE } from "@/lib/account-hold";

export const instant = false;

export const metadata: Metadata = {
  title: "Please call the office | Allens Lane Art Center",
  robots: { index: false },
};

// The only page a flagged account sees while signed in. No site menu, because
// every link would lead straight back here. src/lib/supabase/proxy.ts sends
// everyone else away from it.
export default function CallTheOfficePage() {
  return (
    <main className="auth-page call-office">
      <Image src="/allens-lane-art-center-logo.png" alt="Allens Lane Art Center" width={475} height={295} priority />
      <section className="auth-card">
        <h1>We would like to talk to you.</h1>
        <p>Please call the office.</p>
        <a className="call-office-phone" href={`tel:+1${OFFICE_PHONE.replaceAll("-", "")}`}>
          {OFFICE_PHONE}
        </a>
        <form className="sign-out-form" method="post" action="/auth/logout">
          <button className="sign-out-button" type="submit">
            Sign out
          </button>
        </form>
      </section>
    </main>
  );
}

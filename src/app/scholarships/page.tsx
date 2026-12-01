import type { Metadata } from "next";
import Link from "next/link";
import { ScholarshipForm } from "@/components/scholarship-form";
import { SiteFrame } from "@/components/site-frame";
import { todayIso } from "@/lib/participant-validation";
import { scholarshipTypeLabel } from "@/lib/scholarships";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Scholarships | Allens Lane Art Center",
  description:
    "Apply for a partial or full scholarship for Allens Lane Art Center youth programs.",
};

const shortDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export default async function ScholarshipsPage({
  searchParams,
}: {
  searchParams: Promise<{ submitted?: string }>;
}) {
  const { submitted } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const user = claims?.claims;
  const { data: pending } = user
    ? await supabase
        .from("scholarships")
        .select("id,requested_percent,program_interest,created_at")
        .eq("account_id", user.sub)
        .eq("status", "submitted")
        .maybeSingle()
    : { data: null };
  const fullName =
    typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "";

  return (
    <SiteFrame>
      <main className="catalog-page scholarship-page">
        <section className="catalog-intro">
          <p className="eyebrow">Financial assistance</p>
          <h1>Scholarships</h1>
          <p>
            Allens Lane Art Center offers need-based partial and full
            scholarships for youth art programs, including summer camp.
            Scholarships depend on available funding and are not guaranteed.
            We award them by financial need and try to support as many young
            artists as we can.
          </p>
        </section>

        <section className="scholarship-notes">
          <h2>Before you apply</h2>
          <ul>
            <li>Applying does not guarantee a scholarship.</li>
            <li>
              Please don&rsquo;t send tax or financial documents now. If we
              need proof of income (a recent tax return or end-of-year pay
              stub, plus any benefits paperwork), we will ask you for it. You
              can mail it or drop it off at 601 W. Allens Lane, Philadelphia,
              PA 19119.
            </li>
            <li>
              The students you list are added to the household members on your
              account, so they are ready when you register.
            </li>
            <li>
              If you are awarded a scholarship, the amount is added to your
              account as credit. It is used when you check out for camp or a
              class.
            </li>
          </ul>
        </section>

        {submitted ? (
          <section className="success-message scholarship-status" role="status">
            <h2>Thank you. Your application was submitted.</h2>
            <p>
              We emailed you a copy. You can see the status any time on{" "}
              <Link href="/account#scholarships">your account page</Link>.
            </p>
          </section>
        ) : !user ? (
          <section className="scholarship-status">
            <h2>Sign in to apply</h2>
            <p>
              Applications are saved to your Allens Lane account, so you can
              check their status and use an award when you register.
            </p>
            <div className="scholarship-actions">
              <Link className="button button-primary" href="/login?next=/scholarships">
                Sign in
              </Link>
              <Link className="button" href="/signup?next=/scholarships">
                Create an account
              </Link>
            </div>
          </section>
        ) : pending ? (
          <section className="scholarship-status">
            <h2>Your application is under review</h2>
            <p>
              You applied on {shortDate.format(new Date(pending.created_at))}{" "}
              for a {scholarshipTypeLabel(pending.requested_percent).toLowerCase()}
              {pending.program_interest ? ` (${pending.program_interest})` : ""}.
              We will email you when it has been reviewed. You can follow it or
              withdraw it on <Link href="/account#scholarships">your account page</Link>.
            </p>
          </section>
        ) : (
          <section>
            <h2>Scholarship application</h2>
            <ScholarshipForm
              email={user.email ?? ""}
              guardianName={fullName}
              students={[]}
              today={todayIso()}
            />
          </section>
        )}
      </main>
    </SiteFrame>
  );
}

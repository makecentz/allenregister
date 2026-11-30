import Link from "next/link";
import { saveSegment } from "@/app/admin/mailer/actions";
import { MailerHeader } from "@/components/mailer/mailer-header";
import { mailerPage } from "@/lib/mailer/page-auth";

export const instant = false;

export default async function MailerSegmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const { supabase } = await mailerPage("/admin/mailer/segments");
  const { data: segments } = await supabase.from("mailer_segments").select("id,name,rules,updated_at").order("name");
  const counts = await Promise.all(
    (segments ?? []).map(async (segment) => {
      const { count } = await supabase.rpc(
        "mailer_audience_contact_ids",
        { p_audience: { type: "segment", segment_id: segment.id }, p_topic: null },
        { head: true, count: "exact" },
      );
      return count ?? 0;
    }),
  );
  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer/segments" error={error} message={message} title="Segments" />
      <p className="admin-page-intro">
        Segments update themselves. A family who registers for a class today is
        in the “class families” segment the next time you send.
      </p>
      <section className="admin-table mailer-table">
        <div className="admin-table-head">
          <span>Segment</span>
          <span>Conditions</span>
          <span>Subscribed now</span>
          <span />
          <span />
        </div>
        {segments?.length ? (
          segments.map((segment, index) => (
            <div className="admin-table-row" key={segment.id}>
              <strong>
                <Link href={`/admin/mailer/segments/${segment.id}`}>{segment.name}</Link>
              </strong>
              <span>{(segment.rules as { conditions?: unknown[] }).conditions?.length ?? 0}</span>
              <span>{counts[index]}</span>
              <span />
              <span />
            </div>
          ))
        ) : (
          <p className="admin-empty">No segments yet.</p>
        )}
      </section>
      <form action={saveSegment} className="admin-form">
        <h2>New segment</h2>
        <label>
          Name
          <input name="name" placeholder="Families with kids 5 to 10" required />
        </label>
        <button className="button button-primary">Create and add conditions</button>
      </form>
    </main>
  );
}

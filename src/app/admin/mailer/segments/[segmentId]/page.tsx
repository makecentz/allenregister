import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteSegment, saveSegment } from "@/app/admin/mailer/actions";
import { MailerHeader } from "@/components/mailer/mailer-header";
import { SegmentBuilder } from "@/components/mailer/segment-builder";
import { mailerPage } from "@/lib/mailer/page-auth";

export const instant = false;

export default async function MailerSegmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ segmentId: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { segmentId } = await params;
  const { message, error } = await searchParams;
  const { supabase } = await mailerPage(`/admin/mailer/segments/${segmentId}`);
  const [{ data: segment }, { data: items }, { data: settings }] = await Promise.all([
    supabase.from("mailer_segments").select("id,name,rules").eq("id", segmentId).maybeSingle(),
    supabase.from("catalog_items").select("id,title").in("item_type", ["class", "camp"]).neq("status", "archived").order("title"),
    supabase.from("mailer_settings").select("topics").eq("id", 1).maybeSingle(),
  ]);
  if (!segment) notFound();
  const [{ count: everyone }, { count: subscribed }, { data: sample }] = await Promise.all([
    supabase.rpc("mailer_segment_contact_ids", { p_rules: segment.rules }, { head: true, count: "exact" }),
    supabase.rpc("mailer_audience_contact_ids", { p_audience: { type: "segment", segment_id: segment.id }, p_topic: null }, { head: true, count: "exact" }),
    supabase.rpc("mailer_audience_contact_ids", { p_audience: { type: "segment", segment_id: segment.id }, p_topic: null }).limit(20),
  ]);
  const sampleIds = ((sample ?? []) as { contact_id: string }[]).map((row) => row.contact_id);
  const { data: people } = sampleIds.length
    ? await supabase.from("mailer_contacts").select("id,email,first_name,last_name").in("id", sampleIds)
    : { data: [] };

  return (
    <main className="admin-page">
      <MailerHeader current="/admin/mailer/segments" error={error} message={message} title={segment.name} />
      <form action={saveSegment} className="admin-form segment-form">
        <input name="segmentId" type="hidden" value={segment.id} />
        <label>
          Name
          <input defaultValue={segment.name} name="name" required />
        </label>
        <SegmentBuilder
          initialRules={segment.rules as never}
          items={items ?? []}
          topics={(settings?.topics ?? []) as string[]}
        />
        <button className="button button-primary">Save and count</button>
      </form>
      <section className="admin-review">
        <h2>
          {subscribed ?? 0} subscribed <small>({everyone ?? 0} contacts match in total)</small>
        </h2>
        {people?.length ? (
          <ul>
            {people.map((person) => (
              <li key={person.id}>
                <Link href={`/admin/mailer/contacts/${person.id}`}>{person.email}</Link>{" "}
                {[person.first_name, person.last_name].filter(Boolean).join(" ")}
              </li>
            ))}
          </ul>
        ) : (
          <p>Nobody who can receive email matches yet.</p>
        )}
        <form action={deleteSegment}>
          <input name="segmentId" type="hidden" value={segment.id} />
          <button className="button order-refund">Delete segment</button>
        </form>
      </section>
    </main>
  );
}

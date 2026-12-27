import type { SupabaseClient } from "@supabase/supabase-js";
import { OFFICE_PHONE, type CustomerAccount } from "@/lib/account-hold";
import { addAccountNote, flagAccount, unflagAccount } from "./actions";

type Note = { id: string; kind: "note" | "flagged" | "unflagged"; body: string; author_id: string | null; created_at: string };

const KIND_LABELS = { note: "Note", flagged: "Flagged", unflagged: "Flag removed" };
const when = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" });

// The "call the office" flag and the staff-only notes on a customer's account.
export async function AccountFlagPanel({ account, supabase }: { account: CustomerAccount; supabase: SupabaseClient }) {
  const { data, error } = await supabase
    .from("account_notes")
    .select("id,kind,body,author_id,created_at")
    .eq("account_id", account.account_id)
    .order("created_at", { ascending: false });
  const notes = (data ?? []) as Note[];
  const authorIds = [...new Set(notes.map((note) => note.author_id).filter((id): id is string => Boolean(id)))];
  const { data: authors } = authorIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", authorIds)
    : { data: [] };
  const authorName = new Map((authors ?? []).map((author) => [author.id, author.full_name]));
  const flagged = Boolean(account.flagged_at);

  return (
    <section className={`admin-review account-flag${flagged ? " is-flagged" : ""}`}>
      <h2>{flagged ? "Flagged: call the office" : "Account flag and notes"}</h2>
      <p>
        {flagged
          ? `Since ${when.format(new Date(account.flagged_at!))}, this person only sees a message asking them to call ${OFFICE_PHONE} when they are signed in.`
          : account.is_staff
            ? "This is a staff account, so it cannot be flagged. You can still keep notes on it."
            : `Flag this account to show the person a message asking them to call ${OFFICE_PHONE} instead of the site.`}
      </p>
      <div className="admin-review-actions">
        <form action={addAccountNote}>
          <input name="accountId" type="hidden" value={account.account_id} />
          <label>
            Add a note
            <textarea maxLength={4000} name="note" required rows={3} />
          </label>
          <button className="button">Save note</button>
        </form>
        {flagged ? (
          <form action={unflagAccount}>
            <input name="accountId" type="hidden" value={account.account_id} />
            <label>
              How it was resolved (optional)
              <textarea maxLength={4000} name="note" rows={3} />
            </label>
            <button className="button button-primary">Unflag account</button>
          </form>
        ) : account.is_staff ? null : (
          <form action={flagAccount}>
            <input name="accountId" type="hidden" value={account.account_id} />
            <label>
              Why the office needs to talk to them
              <textarea maxLength={4000} name="note" required rows={3} />
            </label>
            <button className="button button-primary">Flag account</button>
          </form>
        )}
      </div>
      <h3>Notes</h3>
      <p className="small-note">Only staff can see these notes. The customer never does.</p>
      {error ? <p className="form-error">Notes could not load: {error.message}</p> : null}
      {notes.length ? (
        <ol className="account-notes">
          {notes.map((note) => (
            <li key={note.id}>
              <p className="account-note-meta">
                <strong>{KIND_LABELS[note.kind]}</strong> · {(note.author_id && authorName.get(note.author_id)) || "Staff"} ·{" "}
                {when.format(new Date(note.created_at))}
              </p>
              {note.body ? <p className="account-note-body">{note.body}</p> : null}
            </li>
          ))}
        </ol>
      ) : error ? null : (
        <p>No notes yet.</p>
      )}
    </section>
  );
}

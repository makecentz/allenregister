import { subscribeToNewsletter } from "@/app/newsletter/actions";

const DONE: Record<string, string> = {
  check: "Almost done. Check your inbox for an email from us and click the button to confirm.",
  joined: "Thank you. You are on the list.",
};

export function NewsletterForm({ embed, done, error }: { embed?: boolean; done?: string; error?: string }) {
  if (done && DONE[done]) return <p className="success-message">{DONE[done]}</p>;
  return (
    <form action={subscribeToNewsletter} className="newsletter-form">
      {error ? <p className="form-error">{error}</p> : null}
      {embed ? <input name="embed" type="hidden" value="1" /> : null}
      <label>
        Email
        <input autoComplete="email" maxLength={320} name="email" required type="email" />
      </label>
      <div className="newsletter-names">
        <label>
          First name
          <input autoComplete="given-name" maxLength={100} name="firstName" />
        </label>
        <label>
          Last name
          <input autoComplete="family-name" maxLength={100} name="lastName" />
        </label>
      </div>
      <label aria-hidden="true" className="newsletter-trap">
        Leave this empty
        <input autoComplete="off" name="website" tabIndex={-1} />
      </label>
      <label className="check-label">
        <input name="consent" required type="checkbox" value="yes" /> Yes, send me news about
        classes, events and exhibitions at Allens Lane. I can unsubscribe at any time.
      </label>
      <button className="button button-primary">Join the mailing list</button>
    </form>
  );
}

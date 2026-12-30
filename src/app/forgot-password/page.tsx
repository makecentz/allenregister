import Link from "next/link";
import { sendPasswordReset } from "@/app/auth/actions";
import { PasswordButton } from "../auth/password-button";

export const instant = false;

const errors: Record<string, string> = {
  expired:
    "This link is invalid, expired or already used. Request a new link below and open the most recent email.",
  retry:
    "We couldn’t send that link. Wait at least a minute, then try again below. Open the new link in this browser.",
  unavailable: "We couldn’t send a reset email right now. Please try again in a few minutes.",
  limited:
    "Several links have already been requested. Check your inbox and spam folder, or try again in an hour.",
  email: "Enter a valid email address.",
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string; delivery?: string }>;
}) {
  const { error, sent, delivery } = await searchParams;
  const success = sent === "1" && !error;
  return (
    <main className="auth-page">
      <Link href="/login">← Back to sign in</Link>
      <section className="auth-card password-card">
        <p className="eyebrow">Account help</p>
        {success ? (
          <>
            <h1>Check your email</h1>
            <p role="status">
              If there’s an account for that address, we’ve sent a link to reset its password.
            </p>
            <p>
              Open the most recent email{delivery === "browser" ? " in this browser" : ""}. If you don’t see
              it after a few minutes, check your spam folder.
            </p>
            <p>
              <Link href="/forgot-password">Try a different address</Link>
            </p>
            <p>
              <Link href="/forgot-password?delivery=browser">Request another link for this browser</Link>
            </p>
          </>
        ) : (
          <>
            <h1>Reset your password</h1>
            <p>
              Enter the email address you use to sign in. We’ll send a one-time link to choose a new password.
            </p>
            {error && (
              <p className="form-error" role="alert">
                {Object.hasOwn(errors, error) ? errors[error] : errors.unavailable}
              </p>
            )}
            <form action={sendPasswordReset}>
              {delivery === "browser" && <input type="hidden" name="delivery" value="browser" />}
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  autoCapitalize="none"
                  maxLength={254}
                />
              </label>
              <PasswordButton label="Send reset link" pendingLabel="Sending…" />
            </form>
          </>
        )}
      </section>
    </main>
  );
}

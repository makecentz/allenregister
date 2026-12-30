import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { updatePassword } from "@/app/auth/actions";
import { createClient } from "@/lib/supabase/server";
import { recoveryCookie, validRecoveryFlow } from "@/lib/recovery-cookie";
import { PasswordButton } from "../auth/password-button";

export const instant = false;
export const metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };

const errors: Record<string, string> = {
  mismatch: "The passwords didn’t match. Enter the same password in both fields.",
  short: "Use at least 8 characters.",
  same: "Choose a password different from your current password.",
  weak: "Please choose a stronger password. Try a longer combination of words, numbers and symbols.",
  failed: "We couldn’t save your new password. Try again or request a new link.",
};

export default async function UpdatePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reset?: string }>;
}) {
  const { error, reset } = await searchParams;
  let account: string | undefined;
  let email: string | undefined;
  if (reset !== undefined) {
    if (!validRecoveryFlow(reset) || !(await cookies()).has(recoveryCookie(reset)))
      redirect("/forgot-password?error=expired");
  } else {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) redirect("/forgot-password?error=expired");
    account = data.user.id;
    email = data.user.email;
  }
  return (
    <main className="auth-page">
      <Link href="/login">← Back to sign in</Link>
      <section className="auth-card password-card">
        <p className="eyebrow">Account security</p>
        <h1>Choose a new password</h1>
        {email && (
          <p>
            Changing the password for <strong>{email}</strong>
          </p>
        )}
        <p>Use at least 8 characters. Choose a password you haven’t used here before.</p>
        {error && (
          <p role="alert" className="form-error">
            {Object.hasOwn(errors, error) ? errors[error] : errors.failed}
          </p>
        )}
        <form action={updatePassword}>
          {reset ? (
            <input type="hidden" name="reset" value={reset} />
          ) : (
            <input type="hidden" name="account" value={account} />
          )}
          <label>
            New password
            <input name="password" type="password" minLength={8} required autoComplete="new-password" />
          </label>
          <label>
            Confirm new password
            <input
              name="confirmPassword"
              type="password"
              minLength={8}
              required
              autoComplete="new-password"
            />
          </label>
          <PasswordButton label="Save password" pendingLabel="Saving…" />
        </form>
        <p>
          <Link href="/forgot-password">Request a new reset link</Link>
        </p>
      </section>
    </main>
  );
}

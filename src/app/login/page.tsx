import Link from "next/link";
import { safeNextPath } from "@/lib/safe-next";

export const instant = false;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; message?: string }> }) {
  const { next, error, message } = await searchParams;
  const destination = safeNextPath(next);
  return <main className="auth-page"><Link href="/">← Back to home</Link><section className="auth-card"><p className="eyebrow">Welcome back</p><h1>Sign in</h1>{error ? <p className="form-error" role="alert">{error}</p> : null}{message ? <p className="success-message" role="status">{message}</p> : null}<form method="post" action="/auth/login"><input type="hidden" name="next" value={destination} /><label>Email<input name="email" type="email" required autoComplete="email" /></label><label>Password<input name="password" type="password" required autoComplete="current-password" /></label><button className="button button-primary">Sign in</button></form><p><Link href="/forgot-password">Forgot password?</Link></p><p>New here? <Link href={`/signup?next=${encodeURIComponent(destination)}`}>Create an account</Link></p></section></main>;
}

// Accounts staff have flagged with "please call the office". The database
// decides who is flagged (my_account_on_hold); src/lib/supabase/proxy.ts sends
// flagged people to this page from everywhere else on the site.
export const ACCOUNT_HOLD_PATH = "/call-the-office";
export const OFFICE_PHONE = "215-248-0546";

// Signing in and out, incoming webhooks and scheduled jobs, and unsubscribing
// from emails keep working for a flagged account.
const ALWAYS_OPEN = ["/auth/", "/api/", "/mailer/"];

export function isOpenToHeldAccounts(pathname: string) {
  return pathname === ACCOUNT_HOLD_PATH || ALWAYS_OPEN.some((prefix) => pathname.startsWith(prefix));
}

export type CustomerAccount = {
  account_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
  is_staff: boolean;
  flagged_at: string | null;
};

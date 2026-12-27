# "Call the office" account flags

Staff can flag a customer's account so that the person sees only this when signed in:

> We would like to talk to you. Please call the office. 215-248-0546

## Setup

In the Supabase SQL editor, run `supabase/migrations/20261227170000_create_account_flags.sql` (after `20261217090000_custom_report_builder.sql`). Until then the site works as before, and the Customers pages say that flags could not load.

## Using it

1. Go to **Admin → Customers** and search by full name, email or phone number. The search covers every account, including people who have never bought anything.
2. Open the account, write why the office needs to talk to them, and press **Flag account**.
3. When they call, open the account from **Flagged to call the office**, read or add notes, and press **Unflag account**.

This needs the **Customers** permission. Flags and unflags are kept in the notes with who did it and when, and in the audit log under "Account flags". Notes cannot be edited or deleted, and the customer can never see them.

## Good to know

- The flag belongs to one account. Someone who makes a new account with a different email is not flagged, and a signed-out visitor can still browse and use guest checkout where it is offered.
- Phone numbers come from the camp form, the only place a household gives one, so other accounts are found by name or email.
- Staff accounts cannot be flagged, and a flagged person who becomes staff is let back in.
- A flagged person can still sign out and unsubscribe from emails.

## How it works

`src/lib/supabase/proxy.ts` calls `my_account_on_hold()` for signed-in requests and redirects flagged accounts to `/call-the-office`. If that check fails, the request goes through. The phone number is in `src/lib/account-hold.ts`.

Tests: `supabase/tests/20_account_flags.sql` and `src/lib/__tests__/account-hold.test.ts`.

# Admins and permissions

There are two kinds of staff account:

- **Super user** can do everything, and is the only one who can make people
  admins or change what they can do.
- **Admin** can use only the parts of the staff portal the super user ticks
  for them. Everything else is hidden from their dashboard, the pages send
  them back, and the database refuses the change even if someone tries it
  another way.

Every change to someone's access is written to the audit log (areas "Admin
access" and "Admin permissions"), including who made it.

## Getting to the staff dashboard

Staff go to the staff dashboard when they sign in or set a new password,
unless they were on their way to a specific page such as checkout, which they
return to. Their personal account is still at `/account`, and **Staff
dashboard** in its sidebar leads back.

## Setup

1. In the Supabase SQL editor, run
   `supabase/migrations/20261201180000_create_staff_permissions.sql`
   (after `20261201160000_create_shop_inventory.sql` and, if you ran it,
   `20261201170000_remove_merch_products.sql`; the order between those two
   does not matter, and it can also run after
   `20261201190000_create_camp_registration_form.sql`).

   Existing accounts keep what they could do before: every old
   "administrator" becomes a super user, and every old "staff" account becomes
   an admin with all the permissions staff had (everything except
   scholarships, the audit log and Mailer settings).

2. Check who the super users are:

   ```sql
   select u.email, r.role
   from public.staff_roles r join auth.users u on u.id = r.user_id
   order by r.role desc, u.email;
   ```

   If your own account is not listed as `super_admin`, make it one (replace
   the email):

   ```sql
   insert into public.staff_roles (user_id, role)
   select id, 'super_admin' from auth.users where email = 'you@example.com'
   on conflict (user_id) do update set role = 'super_admin';
   ```

   If someone else is a super user and should not be, change them in
   **Admin → Admins & permissions** afterwards.

Then run `supabase/migrations/20261202120000_staff_directory.sql`. It lets
the Admins & permissions page show names and emails and look up accounts by
email, without the website needing the Supabase service role key.

Then run `supabase/migrations/20261202130000_edit_staff_accounts.sql`. It
lets the super user change an admin's name and sign-in email and send them a
password reset email from the same page.

Then run `supabase/migrations/20261202140000_set_staff_password.sql`. It lets
the super user set an admin's password directly.

## Making someone an admin

1. They sign up on the website with their own email.
2. Go to **Admin → Admins & permissions** (`/admin/staff`).
3. Enter their email, leave "Admin" selected, tick what they can do and press
   **Add admin**.

To change or remove someone later, open **Change access** on their card.
To fix their name or sign-in email, or send them a password reset email, open
**Edit name, email and password**. You can also type a new password for them
there, which works straight away. These changes are in the audit log under "Admin
accounts".
You cannot demote or remove your own super user account.

## Permissions

| Permission | What it allows |
| --- | --- |
| Classes, camp, events and instructors | Create and edit offerings, schedules, ticket tiers and instructor profiles |
| Class attendance | Take attendance on rosters |
| Waitlists | Offer open spots to families on a waitlist |
| Program emails | Email families registered for a class, camp or event |
| Shop products | Add products and change names, prices, photos and descriptions |
| Receive shipments | Log supplier deliveries so stock goes up (Admin → Inventory → Receive shipment) |
| Adjust stock | Correct counts, record damage or loss, set low-stock alerts, turn tracking on or off |
| Box office | Sell tickets in person or by phone, void box office sales |
| Ticket exchanges | Move tickets to another date, event or ticket type |
| Ticket check-in | Scan or enter ticket codes at the door |
| Orders | See shop and ticket orders, update shop order fulfillment |
| Refunds | Refund shop and ticket orders through Stripe, return items to stock |
| Promo codes | Create, pause and restart promo codes |
| Scholarships | Review applications (these include household income) |
| Payment plans | See and cancel payment plans |
| Account credit | Turn unused classes into household credit, adjust balances |
| Donation funds | Add and edit donation funds |
| Customers | See households, participants and purchases, flag accounts to call the office, keep notes (see [ACCOUNT_FLAGS.md](ACCOUNT_FLAGS.md)) |
| Memberships | See members and membership levels |
| Allens Lane Mailer | Contacts, segments, templates, campaigns and automations |
| Mailer settings | Sender details, permanently deleting contacts |
| Reports | Sales and registration reports, CSV downloads, and the revenue figures on the dashboard |
| Audit log | See who changed what |

"Receive shipments" and "Adjust stock" are separate on purpose: someone who
unpacks deliveries can add stock without being able to change counts or
prices. Someone with only "Shop products" can edit a product but not its
stock count.

## How it is enforced

- `public.staff_roles.role` is `super_admin` or `admin`;
  `public.staff_permissions` holds each admin's permissions. Only the
  `set_staff_access` and `remove_staff_access` database functions change them,
  and both check that the caller is a super user.
- Row level security on catalog, inventory, promo codes, scholarships,
  waitlists, attendance, check-in, program emails, the Mailer and the audit
  log checks `has_staff_permission(...)` for changes. The staff database
  functions (receive shipment, adjust stock, box office, exchanges, account
  credit, restocking) check the specific permission too.
- Any staff account can still read the day-to-day tables it could read before
  (orders, registrations, customers). The pages for those are limited by
  permission; reading is not.
- Server actions and pages check the permission with
  `requireStaffPermission` / `requirePagePermission` in
  `src/lib/staff-access.ts`. The list lives in `src/lib/permissions.ts` and
  must match `public.staff_permission_types` (a unit test checks).

Tests: `supabase/tests/10_staff_permissions.sql` and
`src/lib/__tests__/permissions.test.ts`.

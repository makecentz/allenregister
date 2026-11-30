# Allens Lane Mailer

The Mailer is Allens Lane's own newsletter and email marketing tool, built
into the staff portal at `/admin/mailer`. It sends through Resend, the same
account that sends receipts. There are no plans or limits inside the app; the
only limit is the Resend plan.

## What it does

- **Contacts.** Families with accounts are added automatically every 5
  minutes. Staff can add people, import a CSV (needs an `email` column; `first
  name`, `last name` and `tags` are optional), tag them and add custom fields.
  Imports never re-add someone who unsubscribed.
- **Segments.** Saved rules that update themselves: tag, topic, enrolled in a
  class, program type, child's age, member, donor, ticket buyer, shop customer,
  opened or clicked a campaign, subscribed since, and where they came from.
- **Email builder.** Drag-and-drop (GrapesJS + MJML, so emails work in Outlook
  and on phones) or raw HTML. Starter designs, saved templates, saved blocks,
  image uploads, merge tags such as `{{first_name|friend}}`, desktop and phone
  preview, and test sends.
- **Campaigns.** Draft, pre-send checklist, send now or schedule (Philadelphia
  time), A/B subject test that sends the winner to the rest, and resend to
  people who did not open.
- **Automations.** Welcome, class or camp reminder, after-class follow-up,
  membership renewal, donor thank-you and unfinished registration. Each person
  gets each automation at most once per class, membership or gift. Turning
  one on only affects people from that moment.
- **Reports.** Delivered, opens, clicks per link, bounces, spam reports,
  unsubscribes, A/B results and audience growth.
- **Compliance.** Every email gets the mailing address and unsubscribe and
  preferences links (unless the design already has them), plus one-click
  unsubscribe headers for Gmail and Yahoo. Bounces mark the contact as
  cleaned and spam reports unsubscribe them automatically.
- **Public pages.** `/newsletter` (sign-up with double opt-in),
  `/newsletter/embed` (for an iframe on the main website), `/newsletter/confirm`,
  `/mailer/unsubscribe` and `/mailer/preferences`.

## How sending works

1. Sending a campaign creates one message row per subscribed contact.
2. The queue sends them through Resend's batch endpoint, 100 per call, with an
   idempotency key so a retry never double-sends.
3. Every 5 minutes a GitHub Actions schedule (`.github/workflows/mailer-cron.yml`)
   calls `/api/mailer/cron`, which starts scheduled campaigns, picks A/B
   winners, runs automations and drains the queue. Vercel's cron also calls it
   once a day as a backstop. "Send now" does not wait for either; it starts
   sending right away.
4. Resend reports delivery, opens, clicks, bounces and complaints to
   `/api/mailer/webhook`, which updates the reports and the contact.

## One-time setup

1. **Domain.** In Resend, add and verify a sending subdomain such as
   `news.allenslane.org`. Add the SPF, DKIM and DMARC records Resend shows.
   Keeping marketing on its own subdomain protects receipts and password
   emails on the main domain if a newsletter ever gets spam complaints.
2. **Tracking.** In Resend, turn on open and click tracking for that domain.
3. **Webhook.** In Resend, add a webhook to
   `https://<site>/api/mailer/webhook` for all `email.*` events. Copy its
   signing secret into `RESEND_WEBHOOK_SECRET` in Vercel.
4. **Environment variables in Vercel:** `NEXT_PUBLIC_SITE_URL` (the portal's
   public address, used in every email link), `RESEND_WEBHOOK_SECRET`,
   `CRON_SECRET` (any long random string; Vercel sends it to the cron job),
   and optionally `MAILER_FROM_EMAIL` as a fallback sender.
5. **Cron.** In GitHub, under Settings, Secrets and variables, Actions, add
   `MAILER_CRON_URL` (`https://<site>/api/mailer/cron`) and `CRON_SECRET`
   (the same value as in Vercel). Until they are set the workflow skips
   itself. Vercel's Hobby plan only allows daily cron jobs, which is why the
   5-minute schedule lives in GitHub; on Vercel Pro you can instead set
   `vercel.json` to `*/5 * * * *` and turn the workflow off.
6. **Database.** Run `supabase/migrations/20261201090000_create_allens_lane_mailer.sql`
   after the earlier migrations.
7. **Settings.** In the Mailer, open Settings, enter the from address on the
   verified subdomain, check the mailing address, and save.
8. **Warm up.** Start with the most engaged people (a segment of people who
   clicked or registered recently) and grow over two to three weeks. Check the
   Resend plan's monthly and daily limits before the first big send.

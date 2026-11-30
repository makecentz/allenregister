# Stripe test checkout setup

Add these environment variables to the `allenregister` Vercel project for Development, Preview, and Production. Never commit their values.

- `STRIPE_SECRET_KEY` — Stripe test secret key
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` — Stripe test publishable key
- `STRIPE_WEBHOOK_SECRET` — signing secret for the Stripe webhook destination
- `SUPABASE_SERVICE_ROLE_KEY` — server-only key used by the signed webhook to confirm paid registrations

Create a **test-mode** Stripe webhook destination after deployment:

- Endpoint URL: `https://allenregister.vercel.app/api/stripe/webhook`
- Events: `checkout.session.completed`, `checkout.session.expired`, `refund.updated`, `invoice.paid`, and `invoice.payment_failed`

`invoice.paid` and `invoice.payment_failed` power tuition payment plans: each paid invoice is recorded as an installment, the Stripe subscription is cancelled automatically after the final installment, and families are emailed when a payment fails.

Copy that destination's `whsec_...` signing secret into `STRIPE_WEBHOOK_SECRET`. The service-role key is available in the Supabase project API settings; it must remain server-only.

## Discounts, scholarships and payment plans

- **Promo codes** are created by staff at `/admin/promo-codes`. Customers enter them at checkout; the server checks dates, item types, minimum purchase and usage limits.
- **Scholarships** are requested from `/account` and reviewed by administrators at `/admin/scholarships`. An approved award takes its percentage off class and camp tuition automatically, up to the award's maximum.
- **Payment plans** let families split class and camp balances of $100 or more into 2 or 3 monthly payments. The limits live in `src/lib/payment-plans.ts`.

Promo codes, scholarships and gift certificates are combined into one Stripe coupon per checkout, because Stripe Checkout accepts a single discount.

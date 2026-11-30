# Automated tests

Every pull request runs two sets of checks on GitHub (`.github/workflows/ci.yml`).

## App tests (`npm test`)

Vitest unit tests live next to the code in `__tests__` folders. They cover:

- payment plan splitting
- audit log wording
- email escaping and delivery fallbacks
- membership and scholarship date helpers
- the Stripe webhook rejecting unsigned or forged calls
- a check that the choices offered on screen match what the database allows

```bash
npm test
```

## Database tests (`npm run test:db`)

The SQL tests in `supabase/tests` run against a throwaway Postgres 15+ server. For each test file the runner:

1. Creates a fresh database.
2. Adds small stand-ins for Supabase's `auth` schema and roles (`supabase/tests/setup.sql`).
3. Applies every migration.
4. Runs the file.

They cover:

- promo codes, scholarships, gift certificate stacking and payment plans
- the audit log: who is recorded, private answers kept out, no tampering
- ticket sales, the box office, exchanges, refunds and seat counts
- family privacy: no family can see or change another family's records

```bash
# Point at any disposable Postgres server you can create databases on.
PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres npm run test:db
```

**Never point the database tests at the real Supabase project.** They create and drop databases.

Write new checks with `tests.eq(actual, expected, 'what should be true')` and `tests.throws($$statement$$, 'error pattern', 'what should be refused')`. To act as a signed-in person, call `select tests.login('<user id>'); set role authenticated;`, then `reset role;` when done.

# Scholarships

## How it works

1. **Families apply at `/scholarships`** (linked in the site footer and from
   the account page). They must be signed in. The questions follow the
   Google Form Allens Lane used before: students (name and date of birth, up
   to 4), parent/guardian name(s), phone, email, household size, annual
   household income before taxes, how they will deliver proof of income (mail
   in or drop off), partial (50%) or full (100%) scholarship, program, an art
   interest statement, and two optional free-text questions.
2. **Students become household members right away.** Each student is added
   to the family's household (or matched to an existing member with the same
   name and birthday), so they are ready when the family registers.
3. **The application waits in `/admin/scholarships`** until someone with the
   *Scholarships* permission approves or declines it. A family can have one
   application under review at a time and can withdraw it from their account
   page. The family gets a confirmation email when they apply.
4. **Approving adds account credit.** Staff enter the award in dollars and,
   optionally, the time frame it covers (for example the camp season). The
   award is recorded on the application and the same amount is added to the
   family's household account credit in one step
   (`approve_scholarship_credit`). The family is emailed and uses the credit
   at checkout with "Use my account credit". Every credit entry is in the
   audit log.
5. **Declining** emails the family, with an optional note.

Older awards that take a percentage off tuition (`award_type = 'percent'`)
keep working at checkout until they end. New approvals are always credit.

## Report

`/admin/reports/scholarships` (needs the *Scholarships* permission, because it
shows household income) lists applications and awards with:

- filters: from/to dates applied to the date reviewed, the date applied, or
  the award period; status; program
- totals: applications, families awarded, students covered, total awarded,
  used at checkout, not yet used
- awards by month and by program
- every family with students, program, amount awarded and used, and time
  frame
- CSV export with the same filters

Account credit is pooled, so "used" for a credit award is an estimate: the
credit the family spent at checkout after the award, up to the award amount.

## Database

Migration `20261202090000_create_scholarship_applications.sql`, run after
`20261201230000_event_flyers_and_ticket_resend.sql` and the staff permissions
migration `20261201180000_create_staff_permissions.sql` (PR #14).

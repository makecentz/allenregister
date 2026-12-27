# Importing customers from the old system

`20261227190000_create_imported_families.sql` adds the tables and functions. The customer data is **not** in this repository. It lives in the private project folder as `import-part-N-of-4.sql`; never commit those files.

## Run it (Supabase SQL editor)

1. Run `20261227170000_create_account_flags.sql`, then `20261227190000_create_imported_families.sql`.
2. Run the import files in order. Each one prints how many accounts, children and history rows it added. Running a file twice is safe: people already imported are skipped.
3. Run `20261227210000_customer_details.sql`, then the private `customer-details.sql` file. It fills profile fields, lifetime totals, old memberships and shared staff notes. It only fills blanks, so staff edits are kept.
4. Run `20261227220000_customer_balance_and_hold.sql`. Balance and credit hold become editable customer details.
5. Optional: run `20261227230000_convert_old_memberships.sql`. Unexpired old memberships become real ones with the same end dates. After importing more accounts, run `select * from public.convert_old_memberships();` again.
6. Delete the saved import queries from the SQL editor afterwards, because they contain customer details.

## What happens

- Each household with an email becomes one account. Households that share an email are combined.
- If someone already has an account here with the same email, their children are added to it. Their name and password do not change.
- Nobody is emailed. People get in with **Forgot password** on the sign-in page.
- Imported people start as *unsubscribed* in the Mailer.
- Old classes and camp weeks are saved in `imported_program_history`, not in `registrations`, so sales, rosters and seat counts are unaffected.
- The customer's page shows old and new activity together: member status, classes taken, tuition and donations. Staff edit contact details, balance and credit hold there (`customer_details`).
- Old tuition, donation and membership figures stay in `imported_accounts` and never count as sales here. Converted memberships have no order, so they add no revenue.
- A converted membership gives the member price for classes (`20261227240000_member_class_pricing.sql`). An old membership that was not converted does not.
- Old passwords, saved cards and staff notes marked private are not imported.

## Undo

```sql
select * from public.undo_old_family_import();
```

Removes imported accounts that nobody has used. Accounts that existed before the import, or have signed in, registered, bought or been given a note since, are kept.

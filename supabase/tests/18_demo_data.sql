-- Demo data loads fake families with paid camp weeks, and deletes cleanly.
-- Instructor contacts and roster recipients are staff only.
select count(*) as before_regs from public.registrations \gset

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws($$select load_demo_data()$$, 'super user', 'an admin who is not the super user cannot load demo data');
select tests.throws($$select delete_demo_data()$$, 'super user', 'an admin who is not the super user cannot delete demo data');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select tests.eq(load_demo_data() > 0, true, 'the super user loads demo data');
select tests.throws($$select load_demo_data()$$, 'already loaded', 'demo data cannot be loaded twice');
select tests.eq((select count(*)::int from roster_email_recipients() where kind = 'instructor'), 2, 'demo instructors can receive rosters');
select tests.eq((select count(*)::int from roster_email_recipients() where kind = 'staff'), 2, 'admins can receive rosters');
reset role;

select tests.eq((select count(*)::int from public.camper_profiles cp
  join public.demo_records d on d.record_id = cp.account_id), 4, 'one demo camper per family');
select tests.eq((select array_agg(age_group order by age_group) from public.camper_profiles cp
  join public.demo_records d on d.record_id = cp.account_id), array['11-12', '5-6', '7-8', '9-10'], 'one camper per age group');
select tests.eq((select bool_and(guardian_email is not null and physician_name is not null and potty_trained and completed_school_year
  and allergies is not null and authorized_pickups is not null) from public.camper_profiles cp
  join public.demo_records d on d.record_id = cp.account_id), true, 'required camper fields are filled');
select tests.eq((select bool_and(r.status = 'confirmed' and r.price_cents = c.price_cents
    + case when r.aftercare then (c.metadata->>'aftercare_price_cents')::int else 0 end)
  from public.registrations r join public.catalog_items c on c.id = r.catalog_item_id
  join public.demo_records d on d.record_id = r.account_id), true, 'demo weeks are paid at the camp price');

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select count(*)::int from public.instructor_contacts), 0, 'families cannot see instructor contacts');
select tests.throws($$select * from roster_email_recipients()$$, 'permission', 'families cannot list roster recipients');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select tests.eq(delete_demo_data() > 0, true, 'the super user deletes demo data');
reset role;
select tests.eq((select count(*)::int from public.registrations), :before_regs::int, 'demo registrations are gone');
select tests.eq((select count(*)::int from auth.users where email like '%.demo@example.com'), 0, 'demo accounts are gone');
select tests.eq((select count(*)::int from public.instructors where slug like 'demo-instructor-%'), 0, 'demo instructors are gone');
select tests.eq((select count(*)::int from public.demo_records), 0, 'nothing is left marked as demo');

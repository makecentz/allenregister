-- Report builder tables that join old-system and current customer data.
select * from public.import_old_families($json$[
  {"household": 1, "email": "p1@example.test", "name": "Pat One", "phone": "(215) 555-0100", "city": "Philadelphia",
   "children": [{"id": 11, "first": "Kit", "last": "One", "born": "2018-04-05"}],
   "history": [{"id": 501, "child": 11, "person": "Kit One", "kind": "camp", "title": "Old week", "starts": "2024-07-01", "ends": "2024-07-05"}]}
]$json$) \gset
select * from public.import_old_customer_details($json$[
  {"household": 1, "tuition": 45000, "donation_count": 1, "donations": 2500, "last_donation_on": "2025-01-02", "last_donation": 2500,
   "balance": 700, "company": "Acme", "member_level": "The Maker (Individual)", "member_expires": "2099-01-01", "children": [{"id": 11, "gender": "Male"}]}
]$json$) \gset
select id as p1 from auth.users where email = 'p1@example.test' \gset
select id as kit from participants where first_name = 'Kit' \gset
insert into catalog_items (id, item_type, status, slug, title, price_cents, starts_on, ends_on) values
  ('10000000-0000-0000-0000-000000000001', 'class', 'published', 't-clay', 'Clay', 10000, '2099-02-01', '2099-03-01');
insert into registrations (account_id, catalog_item_id, participant_id, status, price_cents) values
  (:'p1', '10000000-0000-0000-0000-000000000001', :'kit', 'confirmed', 10000);
insert into donations (account_id, amount_cents, status) values (:'p1', 5000, 'paid'), (:'p1', 9900, 'cancelled');

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq(run_custom_report('{"table":"report_customers","columns":[{"field":"name"},{"field":"member"},{"field":"children"},{"field":"classes_taken"},
  {"field":"camp_weeks_taken"},{"field":"tuition_paid_cents"},{"field":"total_donated_cents"},{"field":"donation_count"},{"field":"last_donation_cents"},
  {"field":"account_balance_cents"},{"field":"company"},{"field":"last_enrolled_on"}],
  "filters":[{"field":"from_old_system","op":"is_true"}]}')->'rows',
  '[["Pat One", true, 1, 1, 1, 55000, 7500, 2, 5000, 700, "Acme", "2099-02-01"]]'::jsonb, 'one row joins old and new activity');
select tests.eq((run_custom_report('{"table":"report_customers","columns":[{"field":"*","agg":"count"}]}')->'rows'->0->>0)::int,
  (customer_totals()->>'accounts')::int, 'the customer count matches the dashboard');
select tests.eq(run_custom_report('{"table":"report_class_history","columns":[{"field":"title"},{"field":"person"},{"field":"status"},{"field":"customer_email"}],
  "sort":[{"column":0,"dir":"asc"}]}')->'rows',
  '[["Clay", "Kit One", "enrolled", "p1@example.test"], ["Old week", "Kit One", "completed", "p1@example.test"]]'::jsonb, 'class history lists both systems');
select tests.eq(run_custom_report('{"table":"report_children","columns":[{"field":"first_name"},{"field":"gender"},{"field":"camp_weeks_taken"},{"field":"parent_phone"},{"field":"member"}]}')->'rows',
  '[["Kit", "Male", 1, "(215) 555-0100", true]]'::jsonb, 'children come with their parent''s contact details');
select tests.throws('select * from report_customers', 'permission denied', 'the tables cannot be read directly');
reset role;

-- Every imported field is reachable from one of the ready-made tables.
select tests.eq((select string_agg(column_name, ', ') from information_schema.columns
  where table_schema = 'public' and table_name = 'customer_details'
    and column_name not in ('id', 'updated_by', 'updated_at', 'balance_cents')
    and column_name not in (select column_name from information_schema.columns where table_name = 'report_customers')),
  null::text, 'report_customers has every customer detail');

delete from staff_permissions where user_id = '00000000-0000-0000-0000-0000000000cf' and permission = 'customers';
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select count(*) from jsonb_array_elements(report_builder_schema()) t where t->>'name' in ('report_customers', 'report_children', 'report_class_history')),
  0::bigint, 'staff without Customers do not see them');
select tests.throws($$select run_custom_report('{"table":"report_customers","columns":[{"field":"email"}]}')$$, 'Choose a table', 'and cannot run them');
reset role;

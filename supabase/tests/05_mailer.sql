-- Allens Lane Mailer: contact sync, segments, campaigns, A/B tests,
-- automations, delivery events and privacy.
insert into profiles (id, full_name) values
  ('00000000-0000-0000-0000-00000000000a', 'Avery Adams'),
  ('00000000-0000-0000-0000-00000000000b', 'Blake')
  on conflict (id) do update set full_name = excluded.full_name;
insert into catalog_items (id, item_type, status, slug, title, price_cents, starts_on, ends_on) values
  ('10000000-0000-0000-0000-000000000001', 'class', 'published', 'pottery', 'Pottery', 30000, current_date + 3, current_date + 60),
  ('10000000-0000-0000-0000-000000000002', 'camp', 'published', 'camp', 'Summer Camp', 50000, current_date - 20, current_date - 2),
  ('10000000-0000-0000-0000-000000000003', 'membership', 'published', 'member', 'Family Membership', 9000, null, null);
insert into participants (id, account_id, first_name, last_name, birth_date) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kit', 'Adams', current_date - interval '8 years'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'Teen', 'B', current_date - interval '15 years');
insert into registrations (account_id, catalog_item_id, participant_id, status, price_cents) values
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'confirmed', 30000),
  ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'confirmed', 50000);
insert into orders (id, account_id, subtotal_cents, status) values ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 9000, 'paid');
insert into memberships (account_id, catalog_item_id, order_id, status, starts_at, expires_at) values
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000001', 'active', now() - interval '300 days', (current_date + 14)::timestamp at time zone 'America/New_York' + interval '12 hours');
insert into donation_funds (id, name, slug) values ('60000000-0000-0000-0000-000000000001', 'Annual Fund', 'annual-fund-test') on conflict do nothing;
insert into donations (account_id, donation_fund_id, amount_cents, status) values
  ('00000000-0000-0000-0000-00000000000b', '60000000-0000-0000-0000-000000000001', 2500, 'paid');

-- Customers cannot touch the Mailer.
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$select mailer_sync_account_contacts()$$, 'only allens lane staff', 'customers cannot sync contacts');
select tests.eq((select count(*) from mailer_contacts), 0::bigint, 'customers cannot see the contact list');
select tests.throws($$select * from mailer_segment_contact_ids('{"conditions":[]}')$$, 'only allens lane staff', 'customers cannot run segments');
reset role;

-- Staff sync accounts into contacts.
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
insert into mailer_contacts (email, first_name, status, source, tags, subscribed_at)
values ('newsletter@example.test', 'Nora', 'subscribed', 'signup_form', array['newsletter'], now()),
       ('a@example.test', null, 'unsubscribed', 'manual', '{}', null);
select tests.eq(mailer_sync_account_contacts(), 3, 'every account without a contact is added');
select tests.eq(mailer_sync_account_contacts(), 0, 'syncing again adds nobody');
select tests.eq((select row(status, account_id)::text from mailer_contacts where email = 'a@example.test'),
  row('unsubscribed', '00000000-0000-0000-0000-00000000000a'::uuid)::text, 'an unsubscribed family stays unsubscribed but is linked to its account');
select tests.eq((select row(first_name, last_name)::text from mailer_contacts where email = 'b@example.test'), '(Blake,)', 'names come from the profile');
update mailer_contacts set status = 'subscribed' where email = 'a@example.test';
update mailer_contacts set first_name = 'Avery' where email = 'a@example.test';

-- Segments
create temporary table seg as select 1;
select tests.eq((select count(*) from mailer_segment_contact_ids('{"match":"all","conditions":[{"field":"program_type","value":"class"}]}')), 1::bigint, 'class families');
select tests.eq((select count(*) from mailer_segment_contact_ids('{"match":"all","conditions":[{"field":"child_age","value":[5,10]}]}')), 1::bigint, 'families with a child aged 5 to 10');
select tests.eq((select count(*) from mailer_segment_contact_ids('{"match":"all","conditions":[{"field":"member","value":"active"}]}')), 1::bigint, 'active members');
select tests.eq((select count(*) from mailer_segment_contact_ids('{"match":"all","conditions":[{"field":"member","value":"never"}]}')), 4::bigint, 'never members');
select tests.eq((select count(*) from mailer_segment_contact_ids('{"match":"all","conditions":[{"field":"donor","op":"ever"}]}')), 1::bigint, 'donors');
select tests.eq((select count(*) from mailer_segment_contact_ids('{"match":"any","conditions":[{"field":"donor","op":"ever"},{"field":"tag","op":"has","value":"newsletter"}]}')), 2::bigint, 'any of donor or tagged');
select tests.eq((select count(*) from mailer_segment_contact_ids('{"match":"all","conditions":[{"field":"enrolled_in","op":"in","value":"10000000-0000-0000-0000-000000000001"},{"field":"member","value":"active"}]}')), 1::bigint, 'enrolled in pottery and a member');
select tests.throws($$select * from mailer_segment_contact_ids('{"conditions":[{"field":"bogus"}]}')$$, 'unknown segment condition', 'unknown conditions are rejected');

-- Campaigns
insert into mailer_campaigns (id, name, subject, html, audience, topic) values
  ('70000000-0000-0000-0000-000000000001', 'Fall news', 'Fall at Allens Lane', '<p>Hi {{first_name}}</p>', '{"type":"all"}', 'Classes and camps');
update mailer_contacts set opted_out_topics = array['Classes and camps'] where email = 'staff@example.test';
update mailer_contacts set status = 'cleaned' where email = 'admin@example.test';
insert into mailer_contacts (email, status, source, subscribed_at) values ('quiet@example.test', 'subscribed', 'manual', now());
select tests.eq(mailer_queue_campaign('70000000-0000-0000-0000-000000000001'), 4, 'subscribed contacts only, minus cleaned addresses and topic opt-outs');
select tests.throws($$select mailer_queue_campaign('70000000-0000-0000-0000-000000000001')$$, 'already been sent', 'a campaign cannot be queued twice');
insert into mailer_campaigns (id, name, subject, html) values ('70000000-0000-0000-0000-000000000009', 'Empty', '', '');
select tests.throws($$select mailer_queue_campaign('70000000-0000-0000-0000-000000000009')$$, 'add a subject', 'a campaign needs a subject and content');
reset role;

-- Delivery events (Resend webhook, server code)
update mailer_messages set status = 'sent', resend_id = 'r-' || email, sent_at = now() where campaign_id = '70000000-0000-0000-0000-000000000001';
select tests.eq(mailer_record_event('evt1', 'r-a@example.test', 'delivered', null, now()), 'recorded', 'delivery recorded');
select tests.eq(mailer_record_event('evt1', 'r-a@example.test', 'delivered', null, now()), 'duplicate', 'a repeated webhook is ignored');
select mailer_record_event('evt2', 'r-a@example.test', 'opened', null, now());
select mailer_record_event('evt3', 'r-a@example.test', 'clicked', 'https://allenslane.org/classes', now());
select tests.eq((select row(status, open_count, click_count, opened_at is not null)::text from mailer_messages where email = 'a@example.test'), '(delivered,1,1,t)', 'opens and clicks are counted');
select mailer_record_event('evt4', 'r-b@example.test', 'bounced', null, now());
select tests.eq((select status from mailer_contacts where email = 'b@example.test'), 'cleaned', 'a bounce cleans the address');
select mailer_record_event('evt5', 'r-newsletter@example.test', 'complained', null, now());
select tests.eq((select status from mailer_contacts where email = 'newsletter@example.test'), 'unsubscribed', 'a spam complaint unsubscribes');
select tests.eq(mailer_record_event('evt6', 'unknown', 'opened', null, now()), 'unknown_message', 'events for receipts and other mail are ignored');
select mailer_finish_campaigns();
select tests.eq((select status from mailer_campaigns where id = '70000000-0000-0000-0000-000000000001'), 'sent', 'the campaign finishes when the queue is empty');

-- Resend to non-openers
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
update mailer_contacts set status = 'subscribed' where email in ('b@example.test', 'newsletter@example.test');
insert into mailer_campaigns (id, name, subject, html, audience) values
  ('70000000-0000-0000-0000-000000000002', 'Fall news (resend)', 'In case you missed it', '<p>x</p>', '{"type":"non_openers","campaign_id":"70000000-0000-0000-0000-000000000001"}');
select tests.eq(mailer_queue_campaign('70000000-0000-0000-0000-000000000002'), 1, 'only people who received it and did not open get the resend');
reset role;

-- A/B subject test
select tests.service_role();
insert into mailer_contacts (email, status, source, subscribed_at)
select 'ab' || g || '@example.test', 'subscribed', 'import', now() from generate_series(1, 20) g;
insert into mailer_campaigns (id, name, subject, html, audience, ab_test) values
  ('70000000-0000-0000-0000-000000000003', 'AB', 'Subject A', '<p>x</p>', '{"type":"tag","tag":"none"}', null);
update mailer_contacts set tags = array['ab'] where email like 'ab%';
update mailer_campaigns set audience = '{"type":"tag","tag":"ab"}', ab_test = '{"subject_b":"Subject B","test_percent":50,"wait_hours":4,"metric":"opens"}'
where id = '70000000-0000-0000-0000-000000000003';
select mailer_queue_campaign('70000000-0000-0000-0000-000000000003');
select tests.eq((select string_agg(variant || ':' || status || '=' || n, ',' order by variant, status) from (select variant, status, count(*) n from mailer_messages where campaign_id = '70000000-0000-0000-0000-000000000003' group by 1, 2) x),
  'a:held=10,a:queued=5,b:queued=5', 'half the list is split between A and B, the rest is held');
update mailer_messages set status = 'sent', opened_at = now() where campaign_id = '70000000-0000-0000-0000-000000000003' and variant = 'b' and status = 'queued';
update mailer_messages set status = 'sent' where campaign_id = '70000000-0000-0000-0000-000000000003' and status = 'queued';
select tests.eq(mailer_decide_ab_test('70000000-0000-0000-0000-000000000003'), 'b', 'the subject with more opens wins');
select tests.eq((select count(*) from mailer_messages where campaign_id = '70000000-0000-0000-0000-000000000003' and status = 'queued' and variant = 'b'), 10::bigint, 'the held half gets the winning subject');

-- Automations
insert into mailer_automations (name, trigger, delay_days, subject, html, is_active, created_at) values
  ('Class reminder', 'class_reminder', 3, 'See you soon', '<p>{{class_name}}</p>', true, now() - interval '1 day'),
  ('Camp follow-up', 'class_followup', 2, 'Thanks for coming', '<p>x</p>', true, now() - interval '1 day'),
  ('Renewal', 'membership_renewal', 14, 'Time to renew', '<p>x</p>', true, now() - interval '1 day'),
  ('Thank you', 'donor_thank_you', 0, 'Thank you', '<p>x</p>', true, now() - interval '1 day'),
  ('Welcome', 'welcome', 0, 'Welcome', '<p>x</p>', true, now() - interval '1 day'),
  ('Off', 'welcome', 0, 'Off', '<p>x</p>', false, now() - interval '1 day');
select tests.eq(mailer_run_automations(), 27, 'reminder, follow-up, renewal, thank-you and 23 welcomes (not account-synced contacts) are queued');
select tests.eq(mailer_run_automations(), 0, 'automations never send the same email twice');
select tests.eq((select merge_data->>'class_name' from mailer_messages m join mailer_automations a on a.id = m.automation_id where a.trigger = 'class_reminder'), 'Pottery', 'reminders carry the class details');
select tests.logout();

-- The sender's queue
select tests.service_role();
select email as quitter from mailer_messages where campaign_id = '70000000-0000-0000-0000-000000000003' and status = 'queued' limit 1 \gset
update mailer_contacts set status = 'unsubscribed' where email = :'quitter';
select tests.eq((select count(*) from mailer_claim_messages(100) where email = :'quitter'), 0::bigint, 'people who unsubscribed after queueing are skipped');
select tests.eq((select status from mailer_messages where email = :'quitter' and campaign_id = '70000000-0000-0000-0000-000000000003'), 'skipped', 'and marked skipped');
select tests.eq((select count(*) from mailer_claim_messages(100)), 0::bigint, 'a second sender run cannot claim the same messages');
select tests.logout();

-- Reports
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select row(s->>'recipients', s->>'opened', s->>'clicked', s->>'bounced', s->'links'->0->>'link')::text
  from mailer_campaign_stats('70000000-0000-0000-0000-000000000001') s),
  '(4,1,1,1,https://allenslane.org/classes)', 'campaign report counts opens, clicks, bounces and links');
select tests.eq((select count(*) from mailer_audience_growth(6)), 6::bigint, 'audience growth covers the months asked for');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$select mailer_campaign_stats('70000000-0000-0000-0000-000000000001')$$, 'only allens lane staff', 'customers cannot read reports');
reset role;
select tests.logout();

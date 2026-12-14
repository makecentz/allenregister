-- Camp registration required fields: the new camper answers save, and
-- camper documents stay private to the family and staff.
insert into participants (id, account_id, first_name, last_name, birth_date) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A', '2018-05-01');

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into camper_profiles (participant_id, account_id, gender, completed_school_year, grade_completed, potty_trained,
  guardian_name, guardian_phone, guardian_email, emergency_name, emergency_phone, requires_medication,
  medication_name, medication_dosage, medication_frequency, physician_name, physician_phone)
values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Girl', true, 'Kindergarten', true,
  'Parent A', '2155550101', 'a@example.com', 'Grandma A', '2155550199', true, 'Albuterol', '2 puffs', 'As needed', 'Dr. K', '2155550123');
select tests.eq((select medication_name from camper_profiles), 'Albuterol', 'a family can save the new camper answers');

insert into camper_documents (participant_id, account_id, kind, storage_path) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'immunization_record',
   '00000000-0000-0000-0000-00000000000a/11111111-2222-3333-4444-555555555555--shots.pdf');
select tests.eq((select count(*) from camper_documents), 1::bigint, 'a family can attach a document to its own child');
select tests.throws($$insert into camper_documents (participant_id, account_id, kind, storage_path) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'immunization_record',
   '00000000-0000-0000-0000-00000000000b/11111111-2222-3333-4444-555555555556--x.pdf')$$,
  'check constraint|violates', 'a document must live in the family''s own storage folder');
select tests.throws($$insert into camper_documents (participant_id, account_id, kind, storage_path) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'report_card',
   '00000000-0000-0000-0000-00000000000a/11111111-2222-3333-4444-555555555557--x.pdf')$$,
  'check constraint|violates', 'only known document kinds are accepted');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.eq((select count(*) from camper_documents), 0::bigint, 'another family cannot see a camper''s documents');
select tests.throws($$insert into camper_documents (participant_id, account_id, kind, storage_path) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'health_form',
   '00000000-0000-0000-0000-00000000000b/11111111-2222-3333-4444-555555555558--x.pdf')$$,
  'row-level security|violates', 'nobody can attach documents to another family''s child');
reset role;

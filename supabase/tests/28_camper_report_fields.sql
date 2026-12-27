-- Camp form answers in the report builder.
insert into participants (id, account_id, first_name, last_name, gender) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Ari', 'A', 'Female'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Bo', 'A', null),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Cy', 'A', 'Male');
insert into camper_profiles (participant_id, account_id, gender, allergies, requires_medication, photo_permission) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Girl', 'Peanuts', true, true),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', null, null, null, null);
insert into camper_documents (participant_id, account_id, kind, storage_path) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'immunization_record',
   '00000000-0000-0000-0000-00000000000a/11111111-2222-3333-4444-555555555555--shots.pdf');

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq(run_custom_report('{"table":"report_children","columns":[{"field":"first_name"},{"field":"gender"},{"field":"has_camp_form"},{"field":"allergies"},
  {"field":"needs_medication"},{"field":"photo_waiver"},{"field":"immunization_record_uploaded"}],"sort":[{"column":0,"dir":"asc"}]}')->'rows',
  '[["Ari", "Girl", true, "Peanuts", true, true, true], ["Bo", null, true, null, null, false, false], ["Cy", "Male", false, null, null, false, false]]'::jsonb,
  'camp form answers can be reported, and an unanswered photo waiver is no');
select tests.eq(run_custom_report('{"table":"report_children","columns":[{"field":"first_name"}],"filters":[{"field":"photo_waiver","op":"is_true"}]}')->'rows',
  '[["Ari"]]'::jsonb, 'reports can filter on the photo waiver');
select tests.throws('select * from report_children', 'permission denied', 'the table cannot be read directly');
reset role;

-- T-shirt size and school grade are no longer asked.
-- Fails when a question is added to the camp form but not to reports.
select tests.eq((select string_agg(column_name, ', ') from information_schema.columns
  where table_schema = 'public' and table_name = 'camper_profiles'
    and column_name not in ('account_id', 'created_at', 'school_grade', 'tshirt_size', 'age_group', 'requires_medication', 'medications', 'physician_name',
      'physician_phone', 'medical_notes', 'emergency_name', 'emergency_phone', 'emergency_relationship', 'authorized_pickups',
      'photo_permission', 'updated_at')
    and column_name not in (select column_name from information_schema.columns where table_name = 'report_children')),
  null::text, 'report_children has every camp form answer');

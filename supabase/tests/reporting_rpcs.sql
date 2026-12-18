create extension if not exists pgtap with schema extensions;

begin;
select extensions.plan(21);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at)
values
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'rpc-owner-one@example.test', '', now()),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'rpc-owner-two@example.test', '', now())
on conflict (id) do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config(
  'test.owner_one_run',
  public.claim_report_run(
    'CUSTOM', '2026-03-01', '2026-03-31',
    '{"department":null,"status":null}'::jsonb,
    false, 'rpc-test-owner-one-initial'
  )->>'report_id',
  true
);

select extensions.is(
  (select status from public.report_runs where report_id = current_setting('test.owner_one_run')::uuid),
  'processing',
  'claim creates a processing report'
);
select extensions.is(
  public.claim_report_run(
    'custom', '2026-03-01', '2026-03-31',
    '{"department":null,"status":null}'::jsonb,
    false, 'rpc-test-canonical-key-check'
  )->>'request_key',
  'ops-report:v1:custom:2026-03-01:2026-03-31:all:all',
  'claim normalizes period, dates, and empty filters into the canonical request key'
);
select extensions.is(
  public.claim_report_run(
    'custom', '2026-03-01', '2026-03-31',
    '{"department":" ","status":""}'::jsonb,
    false, 'rpc-test-owner-one-processing-retry'
  )->>'report_id',
  current_setting('test.owner_one_run'),
  'a normal request reuses an existing processing report'
);
select extensions.is(
  (public.claim_report_run(
    'custom', '2026-03-01', '2026-03-31',
    '{"department":null,"status":null}'::jsonb,
    false, 'rpc-test-owner-one-processing-retry-two'
  )->>'cached')::boolean,
  true,
  'processing reuse is marked cached'
);

reset role;
update public.report_runs
set status = 'completed', generated_at = now(), updated_at = now()
where report_id = current_setting('test.owner_one_run')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select extensions.is(
  public.claim_report_run(
    'custom', '2026-03-01', '2026-03-31',
    '{"department":null,"status":null}'::jsonb,
    false, 'rpc-test-owner-one-cache-hit'
  )->>'report_id',
  current_setting('test.owner_one_run'),
  'a normal request returns an existing completed report'
);
select extensions.is(
  (public.claim_report_run(
    'custom', '2026-03-01', '2026-03-31',
    '{"department":null,"status":null}'::jsonb,
    false, 'rpc-test-owner-one-cache-hit-two'
  )->>'cached')::boolean,
  true,
  'completed cache hit is marked cached'
);
select set_config(
  'test.owner_one_refresh_run',
  public.claim_report_run(
    'custom', '2026-03-01', '2026-03-31',
    '{"department":null,"status":null}'::jsonb,
    true, 'rpc-test-owner-one-refresh'
  )->>'report_id',
  true
);
select extensions.ok(
  current_setting('test.owner_one_refresh_run') <> current_setting('test.owner_one_run'),
  'explicit refresh creates a distinct run'
);
select extensions.is(
  (select status from public.report_runs where report_id = current_setting('test.owner_one_refresh_run')::uuid),
  'processing',
  'explicit refresh starts in processing state'
);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select set_config(
  'test.owner_two_run',
  public.claim_report_run(
    'custom', '2026-03-01', '2026-03-31',
    '{"department":null,"status":null}'::jsonb,
    false, 'rpc-test-owner-two-initial'
  )->>'report_id',
  true
);
select extensions.ok(
  current_setting('test.owner_two_run') <> current_setting('test.owner_one_run'),
  'cache lookup is scoped to the authenticated owner'
);
select extensions.is(
  (select count(*)::integer from public.report_runs where report_id = current_setting('test.owner_one_run')::uuid),
  0,
  'RLS prevents one owner reading another owner report'
);
select extensions.throws_ok(
  $$select * from public.source_records$$,
  '42501',
  'authenticated users cannot read employee-level source records'
);

reset role;
set local role service_role;
select extensions.is(
  (public.persist_report(jsonb_build_object(
  'report_id', current_setting('test.owner_two_run'),
  'final_status', 'completed',
  'source_records', jsonb_build_array(jsonb_build_object(
    'source', 'people_ops',
    'source_record_id', 'employee-record-test',
    'normalized_data', jsonb_build_object('event', 'new_hire'),
    'raw_data', jsonb_build_object('private', 'test-only')
  )),
  'metric_rows', jsonb_build_array(jsonb_build_object(
    'source', 'people_ops',
    'metrics', jsonb_build_object('new_hires', 1),
    'source_status', jsonb_build_object('available', true)
  )),
  'quality_rows', '[]'::jsonb,
  'insight_row', jsonb_build_object(
    'executive_summary', 'Test report',
    'overall_status', 'healthy',
    'key_findings', '[]'::jsonb,
    'risks', '[]'::jsonb,
    'recommendations', '[]'::jsonb,
    'limitations', '[]'::jsonb,
    'data_quality_summary', '{}'::jsonb,
    'ai_model', 'test',
    'ai_metadata', '{}'::jsonb
  )
)))->>'success',
  'true',
  'persist_report returns success for a valid payload'
);
select extensions.is(
  (public.persist_report(jsonb_build_object(
  'report_id', current_setting('test.owner_two_run'),
  'final_status', 'completed',
  'source_records', jsonb_build_array(jsonb_build_object(
    'source', 'people_ops',
    'source_record_id', 'employee-record-test',
    'normalized_data', jsonb_build_object('event', 'new_hire'),
    'raw_data', jsonb_build_object('private', 'test-only')
  )),
  'metric_rows', jsonb_build_array(jsonb_build_object(
    'source', 'people_ops',
    'metrics', jsonb_build_object('new_hires', 1),
    'source_status', jsonb_build_object('available', true)
  )),
  'quality_rows', '[]'::jsonb,
  'insight_row', jsonb_build_object(
    'executive_summary', 'Test report',
    'overall_status', 'healthy',
    'key_findings', '[]'::jsonb,
    'risks', '[]'::jsonb,
    'recommendations', '[]'::jsonb,
    'limitations', '[]'::jsonb,
    'data_quality_summary', '{}'::jsonb,
    'ai_model', 'test',
    'ai_metadata', '{}'::jsonb
  )
)))->>'success',
  'true',
  'persist_report safely accepts a repeated payload'
);
select extensions.is(
  (select count(*)::integer from public.source_records
   where report_id = current_setting('test.owner_two_run')::uuid
     and source_record_id = 'employee-record-test'),
  1,
  'persistence retry upserts a source row rather than duplicating it'
);
select extensions.is(
  (select count(*)::integer from public.report_metrics
   where report_id = current_setting('test.owner_two_run')::uuid and source = 'people_ops'),
  1,
  'persistence retry upserts one metric row per source'
);
select extensions.is(
  (select status from public.report_runs where report_id = current_setting('test.owner_two_run')::uuid),
  'completed',
  'successful persistence records final report status'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select extensions.is(
  (select count(*)::integer from public.report_metrics
   where report_id = current_setting('test.owner_two_run')::uuid),
  1,
  'report owner can read their metrics through the owner-scoped RLS policy'
);
select extensions.is(
  (select count(*)::integer from public.report_insights
   where report_id = current_setting('test.owner_two_run')::uuid),
  1,
  'report owner can read their insights through the owner-scoped RLS policy'
);

reset role;
set local role service_role;
select extensions.throws_ok(
  $$select public.persist_report(jsonb_build_object(
    'report_id', current_setting('test.owner_two_run'),
    'final_status', 'partial',
    'source_records', jsonb_build_array(
      jsonb_build_object('source','sales','source_record_id','rollback-only','normalized_data','{}'::jsonb,'raw_data',null),
      jsonb_build_object('source','invalid-source','source_record_id','bad-row','normalized_data','{}'::jsonb,'raw_data',null)
    ),
    'metric_rows','[]'::jsonb,
    'quality_rows','[]'::jsonb,
    'insight_row','{}'::jsonb
  ))$$,
  '23514',
  'an invalid row aborts the atomic persistence RPC'
);
select extensions.is(
  (select count(*)::integer from public.source_records
   where report_id = current_setting('test.owner_two_run')::uuid
     and source_record_id = 'rollback-only'),
  0,
  'an RPC error rolls back earlier rows from the same payload'
);
select extensions.is(
  (select status from public.report_runs where report_id = current_setting('test.owner_two_run')::uuid),
  'completed',
  'an RPC error leaves the previous report status unchanged'
);

select * from extensions.finish();
rollback;

-- Reporting storage schema from cache-request-key.md, extended with
-- report ownership so authenticated users only access their own reports.
begin;

create table if not exists public.report_runs (
  report_id uuid primary key default gen_random_uuid(),
  request_key text not null,
  idempotency_key text not null unique,
  period text not null check (
    period in ('last_30_days', 'last_90_days', 'year_to_date', 'custom')
  ),
  start_date date not null,
  end_date date not null,
  filters jsonb not null default '{}'::jsonb,
  status text not null default 'processing' check (
    status in ('processing', 'completed', 'partial', 'failed')
  ),
  error_message text,
  generated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_report_dates check (start_date <= end_date)
);

-- owner_id is deliberately added in a separate step so an existing schema
-- cannot be silently treated as owned. Existing rows need an explicit
-- owner backfill before this migration can complete.
do $migration$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'report_runs'
      and column_name = 'owner_id'
  ) then
    alter table public.report_runs add column owner_id uuid;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.report_runs'::regclass
      and conname = 'report_runs_owner_id_fkey'
  ) then
    alter table public.report_runs
      add constraint report_runs_owner_id_fkey
      foreign key (owner_id) references auth.users(id) on delete cascade;
  end if;

  if exists (select 1 from public.report_runs where owner_id is null) then
    raise exception 'report_runs has rows without owner_id; backfill owners before applying this migration';
  end if;

  alter table public.report_runs alter column owner_id set not null;
end
$migration$;

create index if not exists idx_report_runs_request_key
  on public.report_runs (request_key);
create index if not exists idx_report_runs_status
  on public.report_runs (status);
create index if not exists idx_report_runs_owner_created
  on public.report_runs (owner_id, created_at desc);

-- A partial unique index is the final database-level guard against two
-- concurrent processing runs for one owner and normalized request.
create unique index if not exists idx_report_runs_one_active_request
  on public.report_runs (owner_id, request_key)
  where status = 'processing';

create table if not exists public.source_records (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.report_runs(report_id) on delete cascade,
  source text not null check (source in ('sales', 'delivery', 'people_ops')),
  source_record_id text not null,
  normalized_data jsonb not null,
  raw_data jsonb,
  created_at timestamptz not null default now(),
  constraint unique_source_record unique (report_id, source, source_record_id)
);

create index if not exists idx_source_records_report on public.source_records(report_id);
create index if not exists idx_source_records_source on public.source_records(source);

create table if not exists public.report_metrics (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.report_runs(report_id) on delete cascade,
  source text not null check (source in ('sales', 'delivery', 'people_ops')),
  metrics jsonb,
  source_status jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint unique_report_metric unique (report_id, source)
);

create index if not exists idx_report_metrics_report on public.report_metrics(report_id);

create table if not exists public.report_insights (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null unique references public.report_runs(report_id) on delete cascade,
  executive_summary text not null,
  overall_status text not null check (
    overall_status in ('healthy', 'needs_attention', 'critical', 'insufficient_data')
  ),
  key_findings jsonb not null default '[]'::jsonb,
  risks jsonb not null default '[]'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  limitations jsonb not null default '[]'::jsonb,
  data_quality_summary jsonb not null default '{}'::jsonb,
  ai_model text,
  ai_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.data_quality_issues (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.report_runs(report_id) on delete cascade,
  source text not null,
  record_id text,
  field text,
  issue_type text not null,
  severity text not null check (severity in ('info', 'warning', 'critical')),
  message text not null,
  affected_metrics jsonb not null default '[]'::jsonb,
  issue_fingerprint text not null,
  created_at timestamptz not null default now(),
  constraint unique_report_quality_issue unique (report_id, issue_fingerprint)
);

create index if not exists idx_quality_issues_report on public.data_quality_issues(report_id);
create index if not exists idx_quality_issues_source on public.data_quality_issues(source);

create table if not exists public.workflow_errors (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.report_runs(report_id) on delete set null,
  workflow_name text not null,
  node_name text,
  execution_id text,
  error_message text not null,
  retry_count integer not null default 0,
  error_details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_workflow_errors_report on public.workflow_errors(report_id);
create index if not exists idx_workflow_errors_created on public.workflow_errors(created_at);

alter table public.report_runs enable row level security;
alter table public.source_records enable row level security;
alter table public.report_metrics enable row level security;
alter table public.report_insights enable row level security;
alter table public.data_quality_issues enable row level security;
alter table public.workflow_errors enable row level security;

drop policy if exists report_runs_select_owner on public.report_runs;
create policy report_runs_select_owner on public.report_runs
  for select to authenticated using (owner_id = (select auth.uid()));

drop policy if exists report_metrics_select_owner on public.report_metrics;
create policy report_metrics_select_owner on public.report_metrics
  for select to authenticated using (
    exists (
      select 1 from public.report_runs r
      where r.report_id = report_metrics.report_id
        and r.owner_id = (select auth.uid())
    )
  );

drop policy if exists report_insights_select_owner on public.report_insights;
create policy report_insights_select_owner on public.report_insights
  for select to authenticated using (
    exists (
      select 1 from public.report_runs r
      where r.report_id = report_insights.report_id
        and r.owner_id = (select auth.uid())
    )
  );

drop policy if exists data_quality_issues_select_owner on public.data_quality_issues;
create policy data_quality_issues_select_owner on public.data_quality_issues
  for select to authenticated using (
    exists (
      select 1 from public.report_runs r
      where r.report_id = data_quality_issues.report_id
        and r.owner_id = (select auth.uid())
    )
  );

-- Revoke default access first. Source records contain employee data and
-- workflow errors can contain internal details; neither is exposed to users.
revoke all on public.report_runs, public.source_records, public.report_metrics,
  public.report_insights, public.data_quality_issues, public.workflow_errors
  from public, anon, authenticated;

-- Do not expose ownership, request/idempotency keys, or internal failure text.
grant select (report_id, period, start_date, end_date, status, generated_at, created_at, updated_at)
  on public.report_runs to authenticated;
grant select on public.report_metrics, public.report_insights to authenticated;
grant select, insert, update, delete on public.report_runs, public.source_records,
  public.report_metrics, public.report_insights, public.data_quality_issues,
  public.workflow_errors to service_role;

-- Persist all n8n output in one transaction. Any invalid row, constraint
-- violation, or malformed payload aborts the whole function call.
create or replace function public.persist_report(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_report_id uuid;
  v_final_status text;
  v_source_count integer := 0;
  v_metric_count integer := 0;
  v_quality_count integer := 0;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid persistence payload.';
  end if;

  v_report_id := (p_payload->>'report_id')::uuid;
  v_final_status := p_payload->>'final_status';

  if v_report_id is null then
    raise exception 'Missing report_id.';
  end if;
  if v_final_status is null or v_final_status not in ('completed', 'partial', 'failed') then
    raise exception 'Invalid final_status.';
  end if;
  if jsonb_typeof(coalesce(p_payload->'source_records', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_payload->'metric_rows', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_payload->'quality_rows', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_payload->'insight_row', '{}'::jsonb)) <> 'object' then
    raise exception 'One or more persistence payload fields have invalid types.';
  end if;
  if not exists (
    select 1 from public.report_runs where report_id = v_report_id
  ) then
    raise exception 'Report run does not exist.';
  end if;

  insert into public.source_records (
    report_id, source, source_record_id, normalized_data, raw_data
  )
  select v_report_id, r.source, r.source_record_id, r.normalized_data, r.raw_data
  from jsonb_to_recordset(coalesce(p_payload->'source_records', '[]'::jsonb)) as r(
    source text, source_record_id text, normalized_data jsonb, raw_data jsonb
  )
  on conflict (report_id, source, source_record_id) do update set
    normalized_data = excluded.normalized_data,
    raw_data = excluded.raw_data;
  get diagnostics v_source_count = row_count;

  insert into public.report_metrics (report_id, source, metrics, source_status)
  select v_report_id, m.source, m.metrics, coalesce(m.source_status, '{}'::jsonb)
  from jsonb_to_recordset(coalesce(p_payload->'metric_rows', '[]'::jsonb)) as m(
    source text, metrics jsonb, source_status jsonb
  )
  on conflict (report_id, source) do update set
    metrics = excluded.metrics,
    source_status = excluded.source_status;
  get diagnostics v_metric_count = row_count;

  insert into public.data_quality_issues (
    report_id, source, record_id, field, issue_type, severity, message,
    affected_metrics, issue_fingerprint
  )
  select
    v_report_id,
    coalesce(q.source, 'unknown'),
    q.record_id,
    q.field,
    coalesce(q.issue_type, 'unknown'),
    coalesce(q.severity, 'warning'),
    coalesce(q.message, 'Data quality issue detected.'),
    coalesce(q.affected_metrics, '[]'::jsonb),
    md5(concat_ws(
      '|', coalesce(q.source, 'unknown'), coalesce(q.record_id, ''),
      coalesce(q.field, ''), coalesce(q.issue_type, 'unknown'), coalesce(q.message, '')
    ))
  from jsonb_to_recordset(coalesce(p_payload->'quality_rows', '[]'::jsonb)) as q(
    source text, record_id text, field text, issue_type text, severity text,
    message text, affected_metrics jsonb
  )
  on conflict (report_id, issue_fingerprint) do update set
    severity = excluded.severity,
    message = excluded.message,
    affected_metrics = excluded.affected_metrics;
  get diagnostics v_quality_count = row_count;

  insert into public.report_insights (
    report_id, executive_summary, overall_status, key_findings, risks,
    recommendations, limitations, data_quality_summary, ai_model, ai_metadata
  )
  values (
    v_report_id,
    coalesce(p_payload->'insight_row'->>'executive_summary', ''),
    coalesce(p_payload->'insight_row'->>'overall_status', 'insufficient_data'),
    coalesce(p_payload->'insight_row'->'key_findings', '[]'::jsonb),
    coalesce(p_payload->'insight_row'->'risks', '[]'::jsonb),
    coalesce(p_payload->'insight_row'->'recommendations', '[]'::jsonb),
    coalesce(p_payload->'insight_row'->'limitations', '[]'::jsonb),
    coalesce(p_payload->'insight_row'->'data_quality_summary', '{}'::jsonb),
    p_payload->'insight_row'->>'ai_model',
    coalesce(p_payload->'insight_row'->'ai_metadata', '{}'::jsonb)
  )
  on conflict (report_id) do update set
    executive_summary = excluded.executive_summary,
    overall_status = excluded.overall_status,
    key_findings = excluded.key_findings,
    risks = excluded.risks,
    recommendations = excluded.recommendations,
    limitations = excluded.limitations,
    data_quality_summary = excluded.data_quality_summary,
    ai_model = excluded.ai_model,
    ai_metadata = excluded.ai_metadata;

  update public.report_runs
  set status = v_final_status, generated_at = now(), updated_at = now()
  where report_id = v_report_id;

  return jsonb_build_object(
    'success', true,
    'report_id', v_report_id,
    'status', v_final_status,
    'source_records_upserted', v_source_count,
    'metric_rows_upserted', v_metric_count,
    'quality_issues_upserted', v_quality_count,
    'insights_persisted', true
  );
end;
$function$;

revoke all on function public.persist_report(jsonb) from public, anon, authenticated;
grant execute on function public.persist_report(jsonb) to service_role;

commit;

-- Atomic, owner-scoped cache lookup and report-run creation.
begin;

create or replace function public.claim_report_run(
  p_period text,
  p_start_date date,
  p_end_date date,
  p_filters jsonb,
  p_refresh boolean,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner_id uuid;
  v_period text;
  v_department text;
  v_status_filter text;
  v_request_key text;
  v_idempotency_key text;
  v_run public.report_runs%rowtype;
begin
  v_owner_id := auth.uid();
  if v_owner_id is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  v_period := lower(btrim(coalesce(p_period, '')));
  if v_period not in ('last_30_days', 'last_90_days', 'year_to_date', 'custom') then
    raise exception 'Invalid reporting period.' using errcode = '22023';
  end if;
  if p_start_date is null or p_end_date is null or p_start_date > p_end_date
     or p_start_date < date '2025-01-01' or p_end_date > date '2026-06-30' then
    raise exception 'Invalid reporting date range.' using errcode = '22023';
  end if;
  if p_filters is null or jsonb_typeof(p_filters) <> 'object' then
    raise exception 'Filters must be a JSON object.' using errcode = '22023';
  end if;
  if (p_filters ? 'department' and jsonb_typeof(p_filters->'department') not in ('null', 'string'))
     or (p_filters ? 'status' and jsonb_typeof(p_filters->'status') not in ('null', 'string')) then
    raise exception 'Department and status filters must be strings or null.' using errcode = '22023';
  end if;
  if p_refresh is null then
    raise exception 'Refresh must be explicitly true or false.' using errcode = '22023';
  end if;

  v_department := coalesce(nullif(lower(btrim(coalesce(p_filters->>'department', ''))), ''), 'all');
  v_status_filter := coalesce(nullif(lower(btrim(coalesce(p_filters->>'status', ''))), ''), 'all');
  if v_department !~ '^[a-z0-9_-]+$' or v_status_filter !~ '^[a-z0-9_-]+$' then
    raise exception 'Invalid department or status filter.' using errcode = '22023';
  end if;
  v_idempotency_key := btrim(coalesce(p_idempotency_key, ''));
  if length(v_idempotency_key) < 1 or length(v_idempotency_key) > 128 then
    raise exception 'Invalid idempotency key.' using errcode = '22023';
  end if;

  v_request_key := format(
    'ops-report:v1:%s:%s:%s:%s:%s',
    v_period,
    to_char(p_start_date, 'YYYY-MM-DD'),
    to_char(p_end_date, 'YYYY-MM-DD'),
    v_department,
    v_status_filter
  );

  -- Lock idempotency first, then the normalized configuration. Keeping this
  -- lock order consistent avoids deadlocks between retries and new requests.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('idempotency:' || v_idempotency_key, 0)
  );
  select * into v_run
  from public.report_runs
  where idempotency_key = v_idempotency_key
  for update;
  if found then
    if v_run.owner_id <> v_owner_id or v_run.request_key <> v_request_key then
      raise exception 'Idempotency key was already used for a different report request.' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'report_id', v_run.report_id,
      'request_key', v_run.request_key,
      'idempotency_key', v_run.idempotency_key,
      'period', v_run.period,
      'start_date', v_run.start_date,
      'end_date', v_run.end_date,
      'status', v_run.status,
      'cached', true,
      'error_message', v_run.error_message
    );
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('request:' || v_owner_id::text || ':' || v_request_key, 0)
  );

  -- A running report always wins, including when the caller asked to refresh.
  select * into v_run
  from public.report_runs
  where owner_id = v_owner_id
    and request_key = v_request_key
    and status = 'processing'
  order by created_at desc
  limit 1
  for update;
  if found then
    return jsonb_build_object(
      'report_id', v_run.report_id,
      'request_key', v_run.request_key,
      'idempotency_key', v_run.idempotency_key,
      'period', v_run.period,
      'start_date', v_run.start_date,
      'end_date', v_run.end_date,
      'status', v_run.status,
      'cached', true,
      'error_message', v_run.error_message
    );
  end if;

  if not p_refresh then
    select * into v_run
    from public.report_runs
    where owner_id = v_owner_id
      and request_key = v_request_key
      and status in ('completed', 'partial')
    order by generated_at desc nulls last, created_at desc
    limit 1
    for update;
    if found then
      return jsonb_build_object(
        'report_id', v_run.report_id,
        'request_key', v_run.request_key,
        'idempotency_key', v_run.idempotency_key,
        'period', v_run.period,
        'start_date', v_run.start_date,
        'end_date', v_run.end_date,
        'status', v_run.status,
        'cached', true,
        'error_message', v_run.error_message
      );
    end if;

    select * into v_run
    from public.report_runs
    where owner_id = v_owner_id
      and request_key = v_request_key
      and status = 'failed'
    order by created_at desc
    limit 1
    for update;
    if found then
      return jsonb_build_object(
        'report_id', v_run.report_id,
        'request_key', v_run.request_key,
        'idempotency_key', v_run.idempotency_key,
        'period', v_run.period,
        'start_date', v_run.start_date,
        'end_date', v_run.end_date,
        'status', v_run.status,
        'cached', true,
        'error_message', v_run.error_message
      );
    end if;
  end if;

  insert into public.report_runs (
    owner_id, request_key, idempotency_key, period, start_date, end_date,
    filters, status
  )
  values (
    v_owner_id, v_request_key, v_idempotency_key, v_period, p_start_date,
    p_end_date,
    jsonb_build_object('department', v_department, 'status', v_status_filter),
    'processing'
  )
  returning * into v_run;

  return jsonb_build_object(
    'report_id', v_run.report_id,
    'request_key', v_run.request_key,
    'idempotency_key', v_run.idempotency_key,
    'period', v_run.period,
    'start_date', v_run.start_date,
    'end_date', v_run.end_date,
    'status', v_run.status,
    'cached', false,
    'error_message', null
  );
end;
$function$;

revoke all on function public.claim_report_run(text, date, date, jsonb, boolean, text)
  from public, anon, service_role;
grant execute on function public.claim_report_run(text, date, date, jsonb, boolean, text)
  to authenticated;

comment on function public.claim_report_run(text, date, date, jsonb, boolean, text) is
  'Atomically resolves an owner-scoped cache hit or creates one processing report run. Relative periods must be resolved by the server before this call.';

-- Called by the authenticated Next.js server after its n8n dispatch fails.
create or replace function public.fail_report_run(
  p_report_id uuid,
  p_error_message text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner_id uuid;
  v_run public.report_runs%rowtype;
  v_safe_message text;
begin
  v_owner_id := auth.uid();
  if v_owner_id is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;
  if p_report_id is null then
    raise exception 'Report ID is required.' using errcode = '22023';
  end if;

  select * into v_run
  from public.report_runs
  where report_id = p_report_id and owner_id = v_owner_id
  for update;
  if not found then
    raise exception 'Report run not found.' using errcode = 'P0002';
  end if;

  if v_run.status <> 'processing' then
    return jsonb_build_object('report_id', v_run.report_id, 'status', v_run.status);
  end if;

  v_safe_message := coalesce(nullif(btrim(p_error_message), ''), 'Report workflow could not be started.');
  if length(v_safe_message) > 240 then
    v_safe_message := 'Report workflow could not be started.';
  end if;

  update public.report_runs
  set status = 'failed', error_message = v_safe_message, updated_at = now()
  where report_id = p_report_id;

  insert into public.workflow_errors (report_id, workflow_name, error_message)
  values (p_report_id, 'n8n-report-trigger', v_safe_message);

  return jsonb_build_object('report_id', p_report_id, 'status', 'failed');
end;
$function$;

revoke all on function public.fail_report_run(uuid, text) from public, anon, service_role;
grant execute on function public.fail_report_run(uuid, text) to authenticated;

comment on function public.fail_report_run(uuid, text) is
  'Marks the caller-owned processing report as failed and records a safe trigger error in the same transaction.';

commit;

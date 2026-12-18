-- RLS policies on detail tables must check report ownership without requiring
-- authenticated users to have direct SELECT access to report_runs.owner_id.
create or replace function public.user_owns_report(p_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.report_runs r
    where r.report_id = p_report_id
      and r.owner_id = (select auth.uid())
  );
$function$;

revoke all on function public.user_owns_report(uuid) from public, anon, authenticated;
grant execute on function public.user_owns_report(uuid) to authenticated;

drop policy if exists report_metrics_select_owner on public.report_metrics;
create policy report_metrics_select_owner on public.report_metrics
  for select to authenticated
  using (public.user_owns_report(report_id));

drop policy if exists report_insights_select_owner on public.report_insights;
create policy report_insights_select_owner on public.report_insights
  for select to authenticated
  using (public.user_owns_report(report_id));

drop policy if exists data_quality_issues_select_owner on public.data_quality_issues;
create policy data_quality_issues_select_owner on public.data_quality_issues
  for select to authenticated
  using (public.user_owns_report(report_id));

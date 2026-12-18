# Reporting RPC database tests

Run the rollback-safe pgTAP suite against local Supabase:

```sh
supabase test db
```

`reporting_rpcs.sql` covers canonical key normalization, processing reuse, completed cache hits, explicit refresh, per-owner isolation, denied access to source records, retry-safe `persist_report` upserts, and rollback when a payload contains an invalid source row.

## Concurrent claim test

The concurrency check requires a local PostgreSQL/Supabase database and a test user already present in `auth.users`. Use a disposable request window not already present for that user. From a trusted local database connection that can `SET ROLE authenticated`, run:

```sh
pgbench "$DATABASE_URL" --no-vacuum --client 20 --jobs 10 --transactions 1 \
  --define=owner_id="$TEST_AUTH_USER_ID" \
  --file=supabase/tests/claim-concurrency.pgbench
```

Then verify that the owner has exactly one active row for the test key:

```sql
select count(*)
from public.report_runs
where owner_id = '<TEST_AUTH_USER_ID>'
  and request_key = 'ops-report:v1:custom:2026-05-01:2026-05-02:all:all'
  and status = 'processing';
```

The result must be `1`; all pgbench clients should return the same `report_id`. The SQL advisory lock serializes the claim, and `idx_report_runs_one_active_request` independently rejects duplicate active rows.

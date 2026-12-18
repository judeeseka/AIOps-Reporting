# Reporting database foundation

## Applying migrations

Apply files in `migrations/` in timestamp order with the Supabase CLI or the SQL editor:

1. `202612180001_reporting_schema_and_persist_report.sql`
2. `202612180002_atomic_report_run_claim.sql`
3. `202612180003_fix_report_detail_rls.sql`

The first migration creates the six tables from `cache-request-key.md`, adds `report_runs.owner_id`, enables RLS, and installs `persist_report`. If existing report rows have no owner, it stops and rolls back; assign owners explicitly before retrying. It does not guess ownership.

The second migration installs the authenticated-user claim/failure RPCs. Relative periods must be resolved to dates by the Next.js server before calling the claim RPC. The canonical `request_key` is produced in the database from the normalized period, resolved dates, department, and status.

The third migration fixes detail-table RLS checks by using the `public.user_owns_report(uuid)` security-definer helper. Apply it to databases that already ran the first two migrations; it does not change table grants or expose the `owner_id` column.

## Authentication and row access

- `report_runs` rows are owned by the Supabase Auth user who called `claim_report_run`.
- Authenticated users can read only selected safe columns from their own report runs, plus their report metrics and insights.
- `source_records` has no authenticated read grant or policy because it may contain personal employee data.
- `data_quality_issues` has owner-scoped RLS but no direct authenticated grant because row identifiers and issue text may contain personal data; expose sanitized issues through a server route later.
- `workflow_errors` has no authenticated read grant or policy because it may contain internal details.
- `request_key`, `idempotency_key`, `owner_id`, and `error_message` are excluded from authenticated column grants on `report_runs`.
- Authenticated users cannot directly insert, update, or delete reporting rows. Report creation and failure updates go through owner-checked RPCs.
- `persist_report` is executable only by `service_role`, for the n8n integration. Do not put the service-role key in Next.js browser code or n8n request payloads.

## RPC contracts

### `public.claim_report_run`

Arguments:

| Name | PostgreSQL type | TypeScript type | Meaning |
| --- | --- | --- | --- |
| `p_period` | `text` | `ReportPeriod` | One of `last_30_days`, `last_90_days`, `year_to_date`, `custom` |
| `p_start_date` | `date` | `string` (`YYYY-MM-DD`) | Server-resolved start date |
| `p_end_date` | `date` | `string` (`YYYY-MM-DD`) | Server-resolved end date |
| `p_filters` | `jsonb` | `{ department: string \| null; status: string \| null }` | Optional report filters |
| `p_refresh` | `boolean` | `boolean` | Bypass completed/partial/failed cache entries; an active run is still reused |
| `p_idempotency_key` | `text` | `string` | A new server-generated UUID for this generation request |

Returns `jsonb` with `report_id`, `request_key`, `idempotency_key`, `period`, `start_date`, `end_date`, `status`, `cached`, and `error_message`. The browser response must omit `idempotency_key` and may omit the internal `request_key`.

Normal requests return an existing processing, completed, or partial report. A failed run is returned when there is no successful cached run; the user can retry with `p_refresh = true`. Refresh bypasses completed/partial/failed cache rows, but returns an existing processing run. A transaction advisory lock serializes requests by `(owner_id, request_key)`; a partial unique index enforces the active-run invariant.

### `public.fail_report_run`

Arguments: `p_report_id uuid`, `p_error_message text`. Returns `jsonb` with `report_id` and final/current `status`. It can only fail a processing report owned by the caller and writes the run state and a `workflow_errors` record in the same transaction.

### `public.persist_report`

Argument: `p_payload jsonb`. Returns `jsonb` with `success`, `report_id`, `status`, `source_records_upserted`, `metric_rows_upserted`, `quality_issues_upserted`, and `insights_persisted`.

Payload shape (the JSONB columns below may contain domain-specific JSON objects/arrays):

```ts
interface PersistReportPayload {
  report_id: string;
  final_status: "completed" | "partial" | "failed";
  source_records: Array<{
    source: "sales" | "delivery" | "people_ops";
    source_record_id: string;
    normalized_data: Json;
    raw_data: Json | null;
  }>;
  metric_rows: Array<{
    source: "sales" | "delivery" | "people_ops";
    metrics: Json | null;
    source_status: Json;
  }>;
  quality_rows: Array<{
    source: string;
    record_id: string | null;
    field: string | null;
    issue_type: string;
    severity: "info" | "warning" | "critical";
    message: string;
    affected_metrics: Json[];
  }>;
  insight_row: {
    executive_summary: string;
    overall_status: "healthy" | "needs_attention" | "critical" | "insufficient_data";
    key_findings: Json[];
    risks: Json[];
    recommendations: Json[];
    limitations: Json[];
    data_quality_summary: Json;
    ai_model: string | null;
    ai_metadata: Json;
  };
}
```

`persist_report` validates and upserts source rows, per-source metric rows, fingerprinted quality rows, and the report insight, then sets final report status. A statement error aborts the function call, so a failed persistence attempt leaves none of its writes committed. Repeating a valid payload updates the same unique rows.

The TypeScript equivalents live in `features/reporting/types/persistence.ts`; Supabase table/RPC declarations live in `lib/supabase/database.types.ts`.

## n8n integration

n8n calls `POST /rest/v1/rpc/persist_report` using the Supabase service-role key as its server credential and sends `{ "p_payload": <PersistReportPayload> }`. The migration grants that role execute permission and does not grant it to `anon` or `authenticated`.

## Database tests

Run the SQL tests against a local Supabase database with `supabase test db`. They cover normalized cache hits, processing reuse, explicit refresh, owner isolation, idempotent persistence, and transaction rollback on an invalid persistence row. The active-run partial index and transaction-scoped advisory lock are the concurrency controls; run the concurrency test instructions in `tests/README.md` against a local PostgreSQL/Supabase instance before deployment.

import { AuthenticationRequiredError, requireAuthenticatedUser } from "@/lib/supabase/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { apiError, apiJson } from "@/lib/api/responses";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, context: RouteContext<"/api/reports/[reportId]">) {
  try {
    await requireAuthenticatedUser();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return apiError(401, "authentication_required", "Sign in to view this report.");
    }
    return apiError(503, "authentication_unavailable", "Authentication is temporarily unavailable.");
  }

  const { reportId } = await context.params;
  if (!UUID_PATTERN.test(reportId)) return apiError(400, "invalid_report_id", "Report ID is invalid.");

  const supabase = await createSupabaseServerClient();
  const { data: report, error: reportError } = await supabase
    .from("report_runs")
    .select("report_id,period,start_date,end_date,status,generated_at,created_at,updated_at")
    .eq("report_id", reportId)
    .maybeSingle();

  if (reportError) {
    console.error("Report query failed", { code: reportError.code });
    return apiError(503, "report_store_unavailable", "Report is temporarily unavailable.");
  }
  if (!report) return apiError(404, "report_not_found", "Report was not found.");

  const [metricsResult, insightsResult] = await Promise.all([
    supabase.from("report_metrics").select("source,metrics,source_status").eq("report_id", reportId),
    supabase.from("report_insights").select("executive_summary,overall_status,key_findings,risks,recommendations,limitations,data_quality_summary,created_at").eq("report_id", reportId).maybeSingle(),
  ]);

  if (metricsResult.error || insightsResult.error) {
    console.error("Report details query failed", {
      metricsCode: metricsResult.error?.code,
      insightsCode: insightsResult.error?.code,
    });
    return apiError(503, "report_store_unavailable", "Report details are temporarily unavailable.");
  }

  let qualityIssues: Array<{
    source: string;
    record_id: string | null;
    field: string | null;
    issue_type: string;
    severity: string;
    affected_metrics: unknown;
  }> = [];
  try {
    // Ownership was established with the session-bound query above. Use the
    // server-only admin client only for this table, which intentionally has
    // no direct authenticated grants. Return record IDs so owners can locate
    // flagged records in their source systems; keep raw messages excluded.
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("data_quality_issues")
      .select("source,record_id,field,issue_type,severity,affected_metrics")
      .eq("report_id", reportId);
    if (error) throw error;
    qualityIssues = data ?? [];
  } catch (error) {
    console.error("Report quality query failed", {
      code: typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : "configuration_error",
    });
    return apiError(503, "report_store_unavailable", "Report quality details are temporarily unavailable.");
  }

  const metricsBySource = Object.fromEntries(
    (metricsResult.data ?? []).map((row) => [row.source, {
      metrics: row.metrics,
      source_status: row.source_status,
    }]),
  );

  return apiJson({
    report,
    metrics: metricsBySource,
    insights: insightsResult.data,
    data_quality_issues: qualityIssues,
  });
}

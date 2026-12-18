import { AuthenticationRequiredError, requireAuthenticatedUser } from "@/lib/supabase/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { apiError, apiJson } from "@/lib/api/responses";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, context: RouteContext<"/api/reports/[reportId]/status">) {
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
  const { data, error } = await supabase
    .from("report_runs")
    .select("report_id,status")
    .eq("report_id", reportId)
    .maybeSingle();

  if (error) {
    console.error("Report status query failed", { code: error.code });
    return apiError(503, "report_store_unavailable", "Report status is temporarily unavailable.");
  }
  if (!data) return apiError(404, "report_not_found", "Report was not found.");

  return apiJson({
    report_id: data.report_id,
    status: data.status,
    error_message: data.status === "failed" ? "The report could not be generated. Please try again." : null,
  });
}

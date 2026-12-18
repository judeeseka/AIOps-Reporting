import { AuthenticationRequiredError, requireAuthenticatedUser } from "@/lib/supabase/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { apiError, apiJson } from "@/lib/api/responses";
import {
  InvalidReportRequestError,
  normalizeReportRequest,
} from "@/lib/reporting/request";
import type { ClaimReportRunResult } from "@/features/reporting/types/persistence";

function isClaimResult(value: unknown): value is ClaimReportRunResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Record<string, unknown>;
  return typeof result.report_id === "string"
    && typeof result.request_key === "string"
    && typeof result.idempotency_key === "string"
    && typeof result.period === "string"
    && typeof result.start_date === "string"
    && typeof result.end_date === "string"
    && typeof result.status === "string"
    && typeof result.cached === "boolean";
}

export async function POST(request: Request) {
  try {
    await requireAuthenticatedUser();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return apiError(401, "authentication_required", "Sign in before requesting a report.");
    }
    return apiError(503, "authentication_unavailable", "Authentication is temporarily unavailable.");
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return apiError(400, "invalid_json", "Request body must contain valid JSON.");
  }

  let reportRequest;
  try {
    reportRequest = normalizeReportRequest(input);
  } catch (error) {
    if (error instanceof InvalidReportRequestError) {
      return apiError(422, "invalid_report_request", error.message);
    }
    return apiError(400, "invalid_report_request", "The report request is invalid.");
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("claim_report_run", {
    p_period: reportRequest.period,
    p_start_date: reportRequest.start_date,
    p_end_date: reportRequest.end_date,
    p_filters: {
      department: reportRequest.filters.department,
      status: reportRequest.filters.status,
    },
    p_refresh: reportRequest.refresh,
    p_idempotency_key: reportRequest.idempotency_key,
  });

  if (error) {
    // Keep database diagnostics in the server logs, never in the browser
    // response. These fields make missing migrations and EXECUTE grants
    // distinguishable without logging request payloads or credentials.
    console.error("Report claim RPC failed", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    if (error.code === "PGRST202" || error.code === "42883") {
      return apiError(
        503,
        "report_schema_not_ready",
        "The reporting database RPC is not installed yet. Apply the Supabase migrations, then retry.",
      );
    }
    if (error.code === "42501") {
      return apiError(
        503,
        "report_rpc_access_denied",
        "The reporting database access policy is incomplete. Check the claim_report_run execute grant.",
      );
    }
    return apiError(503, "report_store_unavailable", "The report service is temporarily unavailable.");
  }
  if (!isClaimResult(data)) {
    return apiError(502, "invalid_report_claim", "The report service returned an invalid response.");
  }

  if (data.status === "processing" && !data.cached) {
    const webhookUrl = process.env.N8N_WEBHOOK_URL;
    const webhookSecret = process.env.N8N_WEBHOOK_SECRET;
    if (!webhookUrl || !webhookSecret) {
      await supabase.rpc("fail_report_run", {
        p_report_id: data.report_id,
        p_error_message: "Report workflow is not configured.",
      });
      return apiError(503, "report_workflow_unavailable", "Report generation is not configured yet.");
    }

    try {
      const webhookResponse = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Webhook-Secret": webhookSecret,
        },
        body: JSON.stringify({
          report_id: data.report_id,
          request_key: data.request_key,
          period: data.period,
          start_date: data.start_date,
          end_date: data.end_date,
          filters: reportRequest.filters,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (!webhookResponse.ok) throw new Error("Workflow rejected the trigger request.");
    } catch {
      await supabase.rpc("fail_report_run", {
        p_report_id: data.report_id,
        p_error_message: "The report workflow could not be started.",
      });
      return apiError(502, "report_workflow_failed", "The report could not be started. Please try again.");
    }
  }

  return apiJson({
    report_id: data.report_id,
    status: data.status,
    cached: data.cached,
    period: data.period,
    start_date: data.start_date,
    end_date: data.end_date,
  });
}

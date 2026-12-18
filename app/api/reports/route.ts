import { AuthenticationRequiredError, requireAuthenticatedUser } from "@/lib/supabase/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { apiError, apiJson } from "@/lib/api/responses";
import {
  InvalidReportRequestError,
  normalizeReportRequest,
} from "@/lib/reporting/request";
import type { ClaimReportRunResult } from "@/features/reporting/types/persistence";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isClaimResult(value: unknown): value is ClaimReportRunResult {
  if (!isObject(value)) return false;
  const result = value;
  return typeof result.report_id === "string"
    && typeof result.request_key === "string"
    && typeof result.idempotency_key === "string"
    && typeof result.period === "string"
    && typeof result.start_date === "string"
    && typeof result.end_date === "string"
    && typeof result.status === "string"
    && typeof result.cached === "boolean";
}

function webhookMessage(value: unknown): string {
  if (!isObject(value) || typeof value.message !== "string") {
    return "The report workflow could not be started. Please try again.";
  }
  const message = value.message.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return message.length > 0 && message.length <= 240
    ? message
    : "The report workflow could not be started. Please try again.";
}

function webhookAccepted(value: unknown, expectedReportId: string): boolean {
  if (!isObject(value) || value.status === "rejected" || value.success === false) return false;
  if (value.report_id !== undefined && value.report_id !== expectedReportId) return false;
  return value.success === true || value.status === "processing";
}

function reportResponse(
  data: ClaimReportRunResult,
  status: ClaimReportRunResult["status"] = data.status,
  errorMessage: string | null = null,
) {
  return {
    report_id: data.report_id,
    status,
    cached: data.cached,
    period: data.period,
    start_date: data.start_date,
    end_date: data.end_date,
    error_message: errorMessage,
  };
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
      const { error: failError } = await supabase.rpc("fail_report_run", {
        p_report_id: data.report_id,
        p_error_message: "Report workflow is not configured.",
      });
      if (failError) {
        console.error("Could not mark unconfigured report run as failed", { code: failError.code });
        return apiError(503, "report_workflow_unavailable", "Report generation is not configured yet.");
      }
      return apiJson(reportResponse(
        data,
        "failed",
        "Report generation is not configured yet. You can retry after setup is complete.",
      ));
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
      let webhookBody: unknown;
      try {
        webhookBody = await webhookResponse.json();
      } catch {
        webhookBody = null;
      }

      if (!webhookResponse.ok || !webhookAccepted(webhookBody, data.report_id)) {
        const message = webhookMessage(webhookBody);
        const { error: failError } = await supabase.rpc("fail_report_run", {
          p_report_id: data.report_id,
          p_error_message: message,
        });
        if (failError) {
          console.error("Could not mark rejected report run as failed", { code: failError.code });
          return apiError(503, "report_status_update_failed", "The workflow rejected the request, but the report status could not be updated.");
        }
        return apiJson(reportResponse(data, "failed", message));
      }
    } catch {
      const { error: failError } = await supabase.rpc("fail_report_run", {
        p_report_id: data.report_id,
        p_error_message: "The report workflow could not be started.",
      });
      if (failError) {
        console.error("Could not mark report trigger failure as failed", { code: failError.code });
        return apiError(503, "report_status_update_failed", "The report could not be started and its status could not be updated.");
      }
      return apiJson(reportResponse(
        data,
        "failed",
        "The report could not be started. Please try again.",
      ));
    }
  }

  return apiJson(reportResponse(
    data,
    data.status,
    data.status === "failed"
      ? "The report could not be generated. You can retry this report."
      : null,
  ));
}

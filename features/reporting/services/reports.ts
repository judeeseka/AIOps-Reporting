import { apiRequest } from "@/lib/api/client";
import {
  REPORT_PERIODS,
  type GenerateReportRequest,
  type ReportGenerationResponse,
  type ReportPeriod,
  type ReportStatus,
  type ReportStatusResponse,
  ReportingApiError,
} from "@/features/reporting/types/reporting";
import { isIsoDate, REPORT_COVERAGE_END, REPORT_COVERAGE_START } from "@/features/reporting/utils/date-coverage";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isReportPeriod(value: unknown): value is ReportPeriod {
  return typeof value === "string" && REPORT_PERIODS.includes(value as ReportPeriod);
}

function isReportStatus(value: unknown): value is ReportStatus {
  return value === "processing" || value === "completed" || value === "partial" || value === "failed";
}

function validateReportId(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new ReportingApiError("The reporting service returned an invalid report ID.");
  }
  return value;
}

export async function generateReport(
  request: GenerateReportRequest,
  signal?: AbortSignal,
): Promise<ReportGenerationResponse> {
  const payload: unknown = await apiRequest<unknown>("/reports", {
    method: "POST",
    body: JSON.stringify(request),
    signal,
  });

  if (
    !isRecord(payload) ||
    !isReportStatus(payload.status) ||
    !isReportPeriod(payload.period) ||
    typeof payload.cached !== "boolean"
  ) {
    throw new ReportingApiError("The reporting service returned an unexpected report response.");
  }

  if (payload.period !== request.period) {
    throw new ReportingApiError("The reporting service returned a different reporting period than requested.");
  }

  const startDate = isIsoDate(payload.start_date) ? payload.start_date : null;
  const endDate = isIsoDate(payload.end_date) ? payload.end_date : null;
  if (
    payload.status !== "failed" &&
    (!startDate || !endDate || startDate > endDate || startDate < REPORT_COVERAGE_START || endDate > REPORT_COVERAGE_END)
  ) {
    throw new ReportingApiError("The reporting service did not return a valid date range within the available data coverage.");
  }

  return {
    report_id: validateReportId(payload.report_id),
    status: payload.status,
    cached: payload.cached,
    period: payload.period,
    start_date: startDate,
    end_date: endDate,
    error_message: typeof payload.error_message === "string" ? payload.error_message : null,
  };
}

export async function getReportStatus(
  reportId: string,
  signal?: AbortSignal,
): Promise<ReportStatusResponse> {
  const payload: unknown = await apiRequest<unknown>(
    `/reports/${encodeURIComponent(reportId)}/status`,
    { signal },
  );

  if (!isRecord(payload) || !isReportStatus(payload.status)) {
    throw new ReportingApiError("The reporting service returned an unexpected status response.");
  }

  if (payload.report_id !== reportId) {
    throw new ReportingApiError("The reporting service returned a mismatched report status.");
  }

  return {
    report_id: reportId,
    status: payload.status,
    error_message: typeof payload.error_message === "string" ? payload.error_message : null,
  };
}

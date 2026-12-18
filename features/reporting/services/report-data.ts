import { apiRequest } from "@/lib/api/client";
import {
  REPORT_SOURCES,
  type PersistedReportInsights,
  type ReportDataQualityIssue,
  type ReportDataResponse,
  type ReportMetadata,
  type ReportSource,
  type SourceReportData,
} from "@/features/reporting/types/report-data";
import { REPORT_PERIODS, ReportingApiError } from "@/features/reporting/types/reporting";
import type { Json } from "@/lib/supabase/database.types";
import { isIsoDate, REPORT_COVERAGE_END, REPORT_COVERAGE_START } from "@/features/reporting/utils/date-coverage";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isJson(value: unknown): value is Json {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJson);
  return isRecord(value) && Object.values(value).every(isJson);
}

function parseReport(value: unknown, expectedId: string): ReportMetadata | null {
  if (!isRecord(value)) return null;
  if (
    value.report_id !== expectedId ||
    typeof value.period !== "string" || !REPORT_PERIODS.includes(value.period as (typeof REPORT_PERIODS)[number]) ||
    !isIsoDate(value.start_date) || !isIsoDate(value.end_date) ||
    value.start_date > value.end_date || value.start_date < REPORT_COVERAGE_START || value.end_date > REPORT_COVERAGE_END ||
    typeof value.status !== "string" || !["processing", "completed", "partial", "failed"].includes(value.status) ||
    (value.generated_at !== null && typeof value.generated_at !== "string") ||
    typeof value.created_at !== "string" || typeof value.updated_at !== "string"
  ) return null;

  return value as unknown as ReportMetadata;
}

function parseMetrics(value: unknown): Partial<Record<ReportSource, SourceReportData>> | null {
  if (!isRecord(value)) return null;
  const parsed: Partial<Record<ReportSource, SourceReportData>> = {};
  for (const [source, raw] of Object.entries(value)) {
    if (!REPORT_SOURCES.includes(source as ReportSource) || !isRecord(raw)) return null;
    if (
      !(raw.metrics === null || isJson(raw.metrics)) ||
      !isJson(raw.source_status)
    ) return null;
    parsed[source as ReportSource] = {
      metrics: raw.metrics as Json | null,
      source_status: raw.source_status as Json,
    };
  }
  return parsed;
}

function parseInsights(value: unknown): PersistedReportInsights | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  if (
    typeof value.executive_summary !== "string" ||
    typeof value.overall_status !== "string" ||
    !["healthy", "needs_attention", "critical", "insufficient_data"].includes(value.overall_status) ||
    !isJson(value.key_findings) || !isJson(value.risks) ||
    !isJson(value.recommendations) || !isJson(value.limitations) ||
    !isJson(value.data_quality_summary) || typeof value.created_at !== "string"
  ) return undefined;
  return value as unknown as PersistedReportInsights;
}

function parseQualityIssues(value: unknown): ReportDataQualityIssue[] | null {
  if (!Array.isArray(value)) return null;
  const result: ReportDataQualityIssue[] = [];
  for (const item of value) {
    if (
      !isRecord(item) || typeof item.source !== "string" ||
      !(item.record_id === null || typeof item.record_id === "string") ||
      !(item.field === null || typeof item.field === "string") ||
      typeof item.issue_type !== "string" || typeof item.severity !== "string" ||
      !isJson(item.affected_metrics)
    ) return null;
    result.push(item as unknown as ReportDataQualityIssue);
  }
  return result;
}

export async function getReportData(reportId: string, signal?: AbortSignal): Promise<ReportDataResponse> {
  const payload: unknown = await apiRequest<unknown>(`/reports/${encodeURIComponent(reportId)}`, { signal });
  if (!isRecord(payload)) throw new ReportingApiError("The reporting service returned an invalid report.");

  const report = parseReport(payload.report, reportId);
  const metrics = parseMetrics(payload.metrics);
  const insights = parseInsights(payload.insights);
  const dataQualityIssues = parseQualityIssues(payload.data_quality_issues);
  if (!report || !metrics || insights === undefined || !dataQualityIssues) {
    throw new ReportingApiError("The reporting service returned report data in an unexpected format.");
  }

  return { report, metrics, insights, data_quality_issues: dataQualityIssues };
}

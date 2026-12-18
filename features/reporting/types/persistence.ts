import type { Json } from "@/lib/supabase/database.types";
import type { ReportPeriod, ReportStatus } from "@/features/reporting/types/reporting";

export type ReportingSource = "sales" | "delivery" | "people_ops";
export type OverallOperationalStatus = "healthy" | "needs_attention" | "critical" | "insufficient_data";
export type DataQualitySeverity = "info" | "warning" | "critical";

export interface ClaimReportRunArguments {
  p_period: ReportPeriod;
  p_start_date: string;
  p_end_date: string;
  p_filters: { department: string | null; status: string | null };
  p_refresh: boolean;
  p_idempotency_key: string;
}

export interface ClaimReportRunResult {
  report_id: string;
  request_key: string;
  idempotency_key: string;
  period: ReportPeriod;
  start_date: string;
  end_date: string;
  status: ReportStatus;
  cached: boolean;
  error_message: string | null;
}

export interface PersistSourceRecord {
  source: ReportingSource;
  source_record_id: string;
  normalized_data: Json;
  raw_data: Json | null;
}

export interface PersistMetricRow {
  source: ReportingSource;
  metrics: Json | null;
  source_status: Json;
}

export interface PersistQualityRow {
  source: string;
  record_id: string | null;
  field: string | null;
  issue_type: string;
  severity: DataQualitySeverity;
  message: string;
  affected_metrics: Json[];
}

export interface PersistInsightRow {
  executive_summary: string;
  overall_status: OverallOperationalStatus;
  key_findings: Json[];
  risks: Json[];
  recommendations: Json[];
  limitations: Json[];
  data_quality_summary: Json;
  ai_model: string | null;
  ai_metadata: Json;
}

export interface PersistReportPayload {
  report_id: string;
  final_status: Exclude<ReportStatus, "processing">;
  source_records: PersistSourceRecord[];
  metric_rows: PersistMetricRow[];
  quality_rows: PersistQualityRow[];
  insight_row: PersistInsightRow;
}

export interface PersistReportResult {
  success: true;
  report_id: string;
  status: Exclude<ReportStatus, "processing">;
  source_records_upserted: number;
  metric_rows_upserted: number;
  quality_issues_upserted: number;
  insights_persisted: true;
}

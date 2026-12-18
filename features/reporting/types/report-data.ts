import type { Json } from "@/lib/supabase/database.types";
import type { ReportPeriod, ReportStatus } from "@/features/reporting/types/reporting";

export const REPORT_SOURCES = ["sales", "delivery", "people_ops"] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];

export interface ReportMetadata {
  report_id: string;
  period: ReportPeriod;
  start_date: string;
  end_date: string;
  status: ReportStatus;
  generated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SourceReportData {
  metrics: Json | null;
  source_status: Json;
}

export interface PersistedReportInsights {
  executive_summary: string;
  overall_status: "healthy" | "needs_attention" | "critical" | "insufficient_data";
  key_findings: Json;
  risks: Json;
  recommendations: Json;
  limitations: Json;
  data_quality_summary: Json;
  created_at: string;
}

export interface ReportDataQualityIssue {
  source: string;
  record_id: string | null;
  field: string | null;
  issue_type: string;
  severity: string;
  affected_metrics: Json;
}

export interface ReportDataResponse {
  report: ReportMetadata;
  metrics: Partial<Record<ReportSource, SourceReportData>>;
  insights: PersistedReportInsights | null;
  data_quality_issues: ReportDataQualityIssue[];
}

export type ReportDataLoadState = "idle" | "loading" | "ready" | "error";

export const REPORT_PERIODS = [
  "last_30_days",
  "last_90_days",
  "year_to_date",
  "custom",
] as const;

export type ReportPeriod = (typeof REPORT_PERIODS)[number];
export type ReportStatus = "processing" | "completed" | "partial" | "failed";

export interface ReportFilters {
  department: string | null;
  status: string | null;
}

export interface GenerateReportRequest {
  period: ReportPeriod;
  start_date?: string;
  end_date?: string;
  filters: ReportFilters;
  refresh: boolean;
}

export interface ReportGenerationResponse {
  report_id: string;
  status: ReportStatus;
  cached: boolean;
  period: ReportPeriod;
  start_date: string | null;
  end_date: string | null;
  error_message?: string | null;
}

export interface ReportStatusResponse {
  report_id: string;
  status: ReportStatus;
  error_message: string | null;
}

export interface ReportPeriodSelection {
  period: ReportPeriod;
  startDate: string;
  endDate: string;
}

export class ReportingApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
  ) {
    super(message);
    this.name = "ReportingApiError";
  }
}

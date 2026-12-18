import type { Json } from "@/lib/supabase/database.types";
import type {
  ReportDataLoadState,
  ReportDataResponse,
  ReportSource,
} from "@/features/reporting/types/report-data";
import type { ReportGenerationResponse } from "@/features/reporting/types/reporting";
import { SalesOverview } from "@/features/sales/components/sales-overview";
import { DeliveryOverview } from "@/features/delivery/components/delivery-overview";
import { PeopleOpsOverview } from "@/features/people-ops/components/people-ops-overview";
import { ReportInsightsPanel } from "@/features/insights/components/report-insights-panel";

const sourceLabels: Record<ReportSource, string> = {
  sales: "Sales",
  delivery: "Project delivery",
  people_ops: "People operations",
};

const periodLabels: Record<ReportGenerationResponse["period"], string> = {
  last_30_days: "Last 30 days",
  last_90_days: "Last 90 days",
  year_to_date: "Year to date",
  custom: "Custom date range",
};

function isRecord(value: Json): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatDate(value: string | null): string {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(value.includes("T") ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(date);
}

function sourceStatus(sourceStatus: Json): {
  label: string;
  recordCount: string | null;
  tone: "available" | "unavailable" | "partial" | "unknown";
} {
  if (!isRecord(sourceStatus)) {
    return { label: "Status details returned", recordCount: null, tone: "unknown" };
  }
  const status = sourceStatus.status;
  const available = sourceStatus.available;
  let label = "Availability not specified";
  let tone: "available" | "unavailable" | "partial" | "unknown" = "unknown";
  if (typeof status === "string") {
    const normalized = status.trim().toLowerCase();
    if (["available", "success", "succeeded", "completed"].includes(normalized)) {
      label = "Available";
      tone = "available";
    } else if (["unavailable", "failed", "error", "rejected"].includes(normalized)) {
      label = "Unavailable";
      tone = "unavailable";
    } else if (normalized === "partial") {
      label = "Partial";
      tone = "partial";
    }
    else if (normalized.length > 0 && normalized.length <= 32) label = `Status: ${status}`;
  } else if (typeof available === "boolean") {
    label = available ? "Available" : "Unavailable";
    tone = available ? "available" : "unavailable";
  }

  const recordCount = typeof sourceStatus.record_count === "number" && sourceStatus.record_count >= 0
    ? `${new Intl.NumberFormat("en").format(sourceStatus.record_count)} records reported`
    : null;
  return { label, recordCount, tone };
}

function sourceMetricsMessage(metrics: Json | null): string {
  if (metrics === null) return "No metric values supplied";
  if (isRecord(metrics) && Object.keys(metrics).length === 0) return "No metric values supplied";
  if (Array.isArray(metrics) && metrics.length === 0) return "No metric values supplied";
  return "Metric data returned";
}

interface ReportDataPanelProps {
  report: ReportGenerationResponse;
  data: ReportDataResponse | null;
  state: ReportDataLoadState;
  error: string | null;
  onRetry: () => void;
}

export function ReportDataPanel({ report, data, state, error, onRetry }: ReportDataPanelProps) {
  if (report.status !== "completed" && report.status !== "partial") return null;

  const reportMetadata = data?.report;
  const sources = ["sales", "delivery", "people_ops"] as const;
  const hasSourceRows = data ? Object.keys(data.metrics).length > 0 : false;

  return (
    <section className="report-data-panel" aria-labelledby="report-data-title">
      <div className="report-data-heading">
        <div>
          <div className="section-kicker">REPORT DATA</div>
          <h2 id="report-data-title">Report overview</h2>
        </div>
        <span className={`report-state-badge report-state-${report.status}`}>
          {report.status === "partial" ? "Partial report" : "Completed report"}
        </span>
      </div>

      {report.status === "partial" ? (
        <p className="report-partial-note">This report is partial. Review the returned source status below.</p>
      ) : null}

      <dl className="report-metadata-grid">
        <div><dt>Period</dt><dd>{periodLabels[reportMetadata?.period ?? report.period]}</dd></div>
        <div><dt>Date range</dt><dd>{formatDate(reportMetadata?.start_date ?? report.start_date)} – {formatDate(reportMetadata?.end_date ?? report.end_date)}</dd></div>
        <div><dt>Generated</dt><dd>{formatDate(reportMetadata?.generated_at ?? null)}</dd></div>
        <div><dt>Report ID</dt><dd className="report-id-value">{report.report_id}</dd></div>
      </dl>

      {state === "loading" ? (
        <p className="report-data-message" role="status">Loading report details and source status…</p>
      ) : null}

      {state === "error" ? (
        <div className="report-data-message report-data-error" role="alert">
          <span>{error ?? "Report details could not be loaded."}</span>
          <button className="text-action" type="button" onClick={onRetry}>Retry loading report</button>
        </div>
      ) : null}

      {state === "ready" && data ? (
        <>
          <div className="source-status-heading">
            <h3>Source availability</h3>
            <span>{hasSourceRows ? "Status reported by the workflow" : "No source results returned"}</span>
          </div>
          {!hasSourceRows ? (
            <p className="report-empty-note">No source metrics were returned. Missing results are not treated as zero records.</p>
          ) : null}
          <div className="source-status-grid">
            {sources.map((source) => {
              const sourceData = data.metrics[source];
              const status = sourceData
                ? sourceStatus(sourceData.source_status)
                : { label: "No source status returned", recordCount: null, tone: "unknown" as const };
              return (
                <article className="source-status-card" key={source}>
                  <div className="source-status-name">{sourceLabels[source]}</div>
                  <div className={`source-status-label is-${status.tone}`}>
                    <span aria-hidden="true" />{status.label}
                  </div>
                  <p>{sourceData ? sourceMetricsMessage(sourceData.metrics) : "No source result was saved"}</p>
                  {status.recordCount ? <small>{status.recordCount}</small> : null}
                </article>
              );
            })}
          </div>
        </>
      ) : null}

      <SalesOverview data={state === "ready" ? data?.metrics.sales : undefined} state={state} />
      <DeliveryOverview data={state === "ready" ? data?.metrics.delivery : undefined} state={state} />
      <PeopleOpsOverview data={state === "ready" ? data?.metrics.people_ops : undefined} state={state} />
      {state === "ready" ? (
        <ReportInsightsPanel
          insights={data?.insights ?? null}
          qualityIssues={data?.data_quality_issues ?? []}
        />
      ) : null}
    </section>
  );
}

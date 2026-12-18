"use client";

import { useEffect, useState } from "react";
import { useReportGeneration } from "@/features/reporting/hooks/use-report-generation";
import { ReportDataPanel } from "@/features/reporting/components/report-data-panel";
import type { ReportPeriod, ReportPeriodSelection } from "@/features/reporting/types/reporting";
import { REPORT_COVERAGE_END, REPORT_COVERAGE_START } from "@/features/reporting/utils/date-coverage";

const periodLabels: Record<ReportPeriod, string> = {
  last_30_days: "Last 30 days",
  last_90_days: "Last 90 days",
  year_to_date: "Year to date",
  custom: "Custom date range",
};

const INITIAL_REPORT_SELECTION: ReportPeriodSelection = {
  period: "last_30_days",
  startDate: "",
  endDate: "",
};

function formatDate(value: string): string {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function resolvedRange(start: string | null, end: string | null): string | null {
  if (!start || !end) return null;
  return `${formatDate(start)} – ${formatDate(end)}`;
}

function statusText(state: string, cached: boolean): string {
  if (state === "initializing") return "Preparing your first report";
  if (state === "submitting") return "Sending report request";
  if (state === "processing") return "Report is processing";
  if (state === "completed") return cached ? "Using saved report" : "Report completed";
  if (state === "partial") return "Partial report completed";
  if (state === "failed") return "Report generation failed";
  if (state === "timed_out") return "Still processing";
  if (state === "check_error") return "Could not check report status";
  if (state === "request_error") return "Report request failed";
  return "No report requested";
}

export function ReportingPeriodControl() {
  const [period, setPeriod] = useState<ReportPeriod>("last_30_days");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const {
    generationState,
    report,
    error,
    reportData,
    reportDataState,
    reportDataError,
    isBusy,
    submitReport,
    retryStatusCheck,
    retryReportData,
  } = useReportGeneration();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void submitReport(INITIAL_REPORT_SELECTION);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [submitReport]);

  const customRangeInvalid = period === "custom" && (
    !startDate ||
    !endDate ||
    startDate < REPORT_COVERAGE_START ||
    endDate > REPORT_COVERAGE_END ||
    startDate > endDate
  );

  const selection: ReportPeriodSelection = { period, startDate, endDate };
  const showRetryGeneration = generationState === "failed" || generationState === "request_error";
  const showRetryCheck = generationState === "check_error" || generationState === "timed_out";
  const actualRange = resolvedRange(report?.start_date ?? null, report?.end_date ?? null);
  const matchesCurrentReport = Boolean(
    report &&
    report.period === period &&
    (period !== "custom" || (report.start_date === startDate && report.end_date === endDate)),
  );
  const generateButtonLabel = isBusy
    ? "Working…"
    : showRetryGeneration
      ? "Retry report"
      : report && !matchesCurrentReport
        ? "Get selected report"
        : report
          ? "Refresh report"
          : "Generate report";

  function handleGenerate() {
    if (customRangeInvalid || isBusy) return;
    void submitReport(selection, matchesCurrentReport && (generationState === "failed" || report !== null));
  }

  return (
    <div className="report-control">
      <div className="report-control-row">
        <label className="period-picker-label" htmlFor="reporting-period">Reporting period</label>
        <select
          id="reporting-period"
          className="period-select"
          value={period}
          onChange={(event) => setPeriod(event.target.value as ReportPeriod)}
          disabled={isBusy}
        >
          {Object.entries(periodLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <button
          className="generate-button"
          type="button"
          onClick={handleGenerate}
          disabled={isBusy || customRangeInvalid}
        >
          {isBusy ? <span className="button-spinner" aria-hidden="true" /> : null}
          {generateButtonLabel}
        </button>
      </div>

      {period === "custom" ? (
        <div className="date-range-fields">
          <label>
            <span>Start date</span>
            <input
              type="date"
              value={startDate}
              min={REPORT_COVERAGE_START}
              max={endDate || REPORT_COVERAGE_END}
              onChange={(event) => setStartDate(event.target.value)}
              disabled={isBusy}
              aria-describedby="coverage-help"
            />
          </label>
          <span className="date-range-separator" aria-hidden="true">to</span>
          <label>
            <span>End date</span>
            <input
              type="date"
              value={endDate}
              min={startDate || REPORT_COVERAGE_START}
              max={REPORT_COVERAGE_END}
              onChange={(event) => setEndDate(event.target.value)}
              disabled={isBusy}
              aria-describedby="coverage-help"
            />
          </label>
          <span className="coverage-help" id="coverage-help">Available data: Jan 1, 2025 – Jun 30, 2026</span>
          {startDate && endDate && startDate > endDate ? (
            <span className="field-error" role="alert">Start date must be on or before the end date.</span>
          ) : null}
        </div>
      ) : null}

      <div className={`report-status ${generationState === "failed" || error ? "has-error" : ""}`} aria-live="polite">
        <span className={`report-status-dot status-${generationState}`} />
        <span>{statusText(generationState, report?.cached ?? false)}</span>
        {report?.period ? <span className="status-period">{periodLabels[report.period]}</span> : null}
        {actualRange ? <span className="status-range">{actualRange}</span> : null}
        {report && report.status === "processing" ? <span className="polling-note">Checking every 3 seconds</span> : null}
        {showRetryCheck ? <button className="text-action" type="button" onClick={retryStatusCheck}>Check again</button> : null}
      </div>
      {error ? <p className="report-error" role="alert">{error}</p> : null}
      {report ? (
        <ReportDataPanel
          report={report}
          data={reportData}
          state={reportDataState}
          error={reportDataError}
          onRetry={retryReportData}
        />
      ) : null}
    </div>
  );
}

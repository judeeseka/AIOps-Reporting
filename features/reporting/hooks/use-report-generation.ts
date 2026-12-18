"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { generateReport, getReportStatus } from "@/features/reporting/services/reports";
import {
  ReportingApiError,
  type ReportGenerationResponse,
  type ReportPeriodSelection,
  type ReportStatus,
} from "@/features/reporting/types/reporting";

const POLL_INTERVAL_MS = 3_000;
const POLL_TIMEOUT_MS = 10 * 60 * 1_000;

type GenerationState = "idle" | "submitting" | ReportStatus | "request_error" | "check_error" | "timed_out";

function errorMessage(error: unknown): string {
  return error instanceof ReportingApiError
    ? error.message
    : "Something went wrong while requesting the report. Please try again.";
}

export function useReportGeneration() {
  const [generationState, setGenerationState] = useState<GenerationState>("idle");
  const [report, setReport] = useState<ReportGenerationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pollingAttempt, setPollingAttempt] = useState(0);
  const requestLock = useRef(false);
  const generationController = useRef<AbortController | null>(null);

  const submitReport = useCallback(async (
    selection: ReportPeriodSelection,
    refresh = false,
  ) => {
    if (requestLock.current) return;
    requestLock.current = true;
    generationController.current?.abort();
    const controller = new AbortController();
    generationController.current = controller;
    setReport(null);
    setGenerationState("submitting");
    setError(null);
    const requestBody = {
      period: selection.period,
      ...(selection.period === "custom"
        ? { start_date: selection.startDate, end_date: selection.endDate }
        : {}),
      filters: { department: null, status: null },
      refresh,
    };

    try {
      const response = await generateReport(requestBody, controller.signal);
      setReport(response);
      setGenerationState(response.status);
      if (response.status === "failed") {
        setError(response.error_message ?? "The report could not be generated. You can retry this report.");
      }
    } catch (caught) {
      if (controller.signal.aborted) return;
      setGenerationState("request_error");
      setError(errorMessage(caught));
    } finally {
      if (generationController.current === controller) {
        generationController.current = null;
        requestLock.current = false;
      }
    }
  }, []);

  const retryStatusCheck = useCallback(() => {
    if (!report) return;
    setError(null);
    setGenerationState("processing");
    setPollingAttempt((attempt) => attempt + 1);
  }, [report]);

  useEffect(() => () => generationController.current?.abort(), []);

  const reportId = report?.report_id;

  useEffect(() => {
    if (generationState !== "processing" || !reportId) return;

    const controller = new AbortController();
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      if (Date.now() - startedAt >= POLL_TIMEOUT_MS) {
        setGenerationState("timed_out");
        setError("This report is taking longer than expected. You can check its status again.");
        return;
      }

      timer = setTimeout(async () => {
        try {
          const result = await getReportStatus(reportId, controller.signal);
          setGenerationState(result.status);
          if (result.status === "failed") {
            setError("The report could not be generated. You can retry this report.");
          } else if (result.status === "partial") {
            setError(null);
          }
          setReport((current) => current
            ? { ...current, status: result.status }
            : current);
          if (result.status === "processing") void poll();
        } catch (caught) {
          if (controller.signal.aborted) return;
          setGenerationState("check_error");
          setError(errorMessage(caught));
        }
      }, POLL_INTERVAL_MS);
    };

    void poll();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [generationState, pollingAttempt, reportId]);

  return {
    generationState,
    report,
    error,
    isBusy: generationState === "submitting" || generationState === "processing",
    submitReport,
    retryStatusCheck,
  };
}

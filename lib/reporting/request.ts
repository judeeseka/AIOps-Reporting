import "server-only";

import { randomUUID } from "node:crypto";
import {
  REPORT_PERIODS,
  type GenerateReportRequest,
  type ReportFilters,
  type ReportPeriod,
} from "@/features/reporting/types/reporting";
import { isIsoDate, REPORT_COVERAGE_END, REPORT_COVERAGE_START } from "@/features/reporting/utils/date-coverage";

export class InvalidReportRequestError extends Error {}

export interface NormalizedReportRequest {
  period: ReportPeriod;
  start_date: string;
  end_date: string;
  filters: ReportFilters;
  refresh: boolean;
  idempotency_key: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeFilters(value: unknown): ReportFilters {
  if (!isObject(value)) throw new InvalidReportRequestError("Filters must be an object.");
  const keys = Object.keys(value);
  if (keys.some((key) => key !== "department" && key !== "status")) {
    throw new InvalidReportRequestError("Only department and status filters are supported.");
  }

  const normalize = (filter: unknown, name: string): string | null => {
    if (filter === undefined || filter === null) return null;
    if (typeof filter !== "string" || filter.length > 80) {
      throw new InvalidReportRequestError(`${name} filter must be a string of at most 80 characters.`);
    }
    const normalized = filter.trim().toLowerCase();
    if (normalized !== "" && !/^[a-z0-9_-]+$/.test(normalized)) {
      throw new InvalidReportRequestError(`${name} filter contains unsupported characters.`);
    }
    return normalized || null;
  };

  return {
    department: normalize(value.department, "Department"),
    status: normalize(value.status, "Status"),
  };
}

function availableEndDate(): string {
  const today = new Date().toISOString().slice(0, 10);
  return today < REPORT_COVERAGE_END ? today : REPORT_COVERAGE_END;
}

function addUtcDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function normalizeReportRequest(value: unknown): NormalizedReportRequest {
  if (!isObject(value)) throw new InvalidReportRequestError("Request body must be a JSON object.");
  if (typeof value.period !== "string" || !REPORT_PERIODS.includes(value.period as ReportPeriod)) {
    throw new InvalidReportRequestError("Select a supported reporting period.");
  }
  if (typeof value.refresh !== "boolean") {
    throw new InvalidReportRequestError("Refresh must be true or false.");
  }

  const period = value.period as ReportPeriod;
  const filters = normalizeFilters(value.filters);
  let start_date: string;
  let end_date: string;

  if (period === "custom") {
    if (!isIsoDate(value.start_date) || !isIsoDate(value.end_date)) {
      throw new InvalidReportRequestError("Custom reports require valid ISO start and end dates.");
    }
    start_date = value.start_date;
    end_date = value.end_date;
  } else {
    end_date = availableEndDate();
    start_date = period === "year_to_date"
      ? `${end_date.slice(0, 4)}-01-01`
      : addUtcDays(end_date, period === "last_30_days" ? -29 : -89);
  }

  if (
    start_date > end_date ||
    start_date < REPORT_COVERAGE_START ||
    end_date > REPORT_COVERAGE_END
  ) {
    throw new InvalidReportRequestError("The date range must fall within the available data coverage.");
  }

  return {
    period,
    start_date,
    end_date,
    filters,
    refresh: value.refresh,
    idempotency_key: randomUUID(),
  } satisfies NormalizedReportRequest;
}

export function isGenerateReportRequest(value: unknown): value is GenerateReportRequest {
  return isObject(value);
}

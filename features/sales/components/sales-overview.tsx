import type { Json } from "@/lib/supabase/database.types";
import type {
  ReportDataLoadState,
  SourceReportData,
} from "@/features/reporting/types/report-data";
import {
  REVENUE_BY_LEAD_SOURCE,
  SALES_METRICS,
  type SalesMetricKind,
} from "@/features/sales/types/sales-metrics";

interface MetricLeaf {
  key: string;
  path: string;
  value: Json;
}

interface MetricValue {
  value: number | string | null;
  currency: string | null;
  unit: string | null;
}

interface RevenueEntry {
  source: string;
  value: number | string;
  currency: string | null;
}

function isRecord(value: Json): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizedKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findMetric(metrics: Json, aliases: string[]): MetricLeaf | null {
  const expected = aliases.map(normalizedKey);
  function visit(value: Json, path = "", depth = 0): MetricLeaf | null {
    if (!isRecord(value) || depth > 4) return null;
    for (const [key, child] of Object.entries(value)) {
      if (child === undefined) continue;
      const childPath = path ? `${path}.${key}` : key;
      if (
        expected.includes(normalizedKey(key)) ||
        expected.includes(normalizedKey(childPath))
      ) {
        return { key, path: childPath, value: child };
      }
      if (isRecord(child)) {
        const nested = visit(child, childPath, depth + 1);
        if (nested) return nested;
      }
    }
    return null;
  }
  return visit(metrics);
}

function globalCurrency(metrics: Json): string | null {
  if (!isRecord(metrics)) return null;
  const value = metrics.currency_code ?? metrics.currency;
  return typeof value === "string" && value.trim()
    ? value.trim().toUpperCase()
    : null;
}

function readMetricValue(
  value: Json,
  fallbackCurrency: string | null,
): MetricValue {
  if (
    value === null ||
    typeof value === "number" ||
    typeof value === "string"
  ) {
    return { value, currency: fallbackCurrency, unit: null };
  }
  if (!isRecord(value))
    return { value: null, currency: fallbackCurrency, unit: null };
  const raw = value.value ?? value.amount ?? value.total ?? null;
  const currency =
    typeof value.currency === "string" && value.currency.trim()
      ? value.currency.trim().toUpperCase()
      : fallbackCurrency;
  const unit =
    typeof value.unit === "string" ? value.unit.trim().toLowerCase() : null;
  return {
    value: typeof raw === "number" || typeof raw === "string" ? raw : null,
    currency,
    unit,
  };
}

function numberText(value: number): string {
  return new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(
    value,
  );
}

function formatMetric(
  leaf: MetricLeaf | null,
  kind: SalesMetricKind | "number",
  fallbackCurrency: string | null,
): {
  value: string;
  note: string | null;
} {
  if (!leaf || leaf.value === null)
    return { value: "Unavailable", note: "Not supplied by the report" };
  const metric = readMetricValue(leaf.value, fallbackCurrency);
  if (metric.value === null)
    return { value: "Unavailable", note: "Not supplied by the report" };
  if (typeof metric.value === "string") {
    const text = metric.value.trim();
    if (!text)
      return { value: "Unavailable", note: "Not supplied by the report" };
    const isPlainNumber = /^[-+]?\d[\d,]*(\.\d+)?$/.test(text);
    if (kind === "rate" && isPlainNumber)
      return { value: `${text}%`, note: null };
    return {
      value: text,
      note:
        kind === "currency" && isPlainNumber && !metric.currency
          ? "Currency not supplied"
          : null,
    };
  }

  if (kind === "currency") {
    if (!metric.currency) {
      return { value: numberText(metric.value), note: "Currency not supplied" };
    }
    try {
      return {
        value: new Intl.NumberFormat("en", {
          style: "currency",
          currency: metric.currency,
          maximumFractionDigits: 2,
        }).format(metric.value),
        note: null,
      };
    } catch {
      return {
        value: numberText(metric.value),
        note: "Currency code not recognized",
      };
    }
  }

  if (kind === "rate") {
    return { value: `${numberText(metric.value)}%`, note: null };
  }
  return { value: numberText(metric.value), note: null };
}

function revenueEntries(
  value: Json | undefined,
  currency: string | null,
): RevenueEntry[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) {
    return value.flatMap((item): RevenueEntry[] => {
      if (!isRecord(item)) return [];
      const source = item.lead_source ?? item.source ?? item.name;
      const amount = item.revenue ?? item.value ?? item.amount;
      if (
        typeof source !== "string" ||
        (typeof amount !== "number" && typeof amount !== "string")
      )
        return [];
      return [
        {
          source,
          value: amount,
          currency:
            typeof item.currency === "string" ? item.currency : currency,
        },
      ];
    });
  }
  if (!isRecord(value)) return [];

  const entries: RevenueEntry[] = [];
  for (const [source, raw] of Object.entries(value)) {
    if (["currency", "currency_code", "unit"].includes(source.toLowerCase()))
      continue;
    if (typeof raw === "number" || typeof raw === "string") {
      entries.push({ source, value: raw, currency });
    } else if (raw !== undefined && isRecord(raw)) {
      const amount = raw.revenue ?? raw.value ?? raw.amount;
      if (typeof amount === "number" || typeof amount === "string") {
        entries.push({
          source,
          value: amount,
          currency: typeof raw.currency === "string" ? raw.currency : currency,
        });
      }
    }
  }
  return entries;
}

function formatRevenue(entry: RevenueEntry): {
  value: string;
  note: string | null;
} {
  if (typeof entry.value === "string") {
    const isPlainNumber = /^[-+]?\d[\d,]*(\.\d+)?$/.test(entry.value.trim());
    return {
      value: entry.value,
      note: isPlainNumber && !entry.currency ? "Currency not supplied" : null,
    };
  }
  if (!entry.currency)
    return { value: numberText(entry.value), note: "Currency not supplied" };
  try {
    return {
      value: new Intl.NumberFormat("en", {
        style: "currency",
        currency: entry.currency,
        maximumFractionDigits: 2,
      }).format(entry.value),
      note: null,
    };
  } catch {
    return {
      value: numberText(entry.value),
      note: "Currency code not recognized",
    };
  }
}

interface SalesOverviewProps {
  data: SourceReportData | undefined;
  state: ReportDataLoadState;
}

export function SalesOverview({ data, state }: SalesOverviewProps) {
  const metrics = data?.metrics;
  const currency =
    metrics === null || metrics === undefined ? null : globalCurrency(metrics);
  const hasNamedMetrics =
    metrics !== undefined &&
    isRecord(metrics) &&
    Object.keys(metrics).some(
      (key) => key !== "currency" && key !== "currency_code",
    );
  const revenueLeaf =
    metrics === null || metrics === undefined
      ? null
      : findMetric(metrics, REVENUE_BY_LEAD_SOURCE.aliases);
  const revenue = revenueEntries(revenueLeaf?.value, currency);

  return (
    <section
      className="sales-overview"
      aria-labelledby="sales-overview-title"
      aria-busy={state === "loading"}
    >
      <div className="sales-overview-heading">
        <div>
          <div className="section-kicker">DEPARTMENT OVERVIEW</div>
          <h3 id="sales-overview-title">Sales</h3>
        </div>
        <span className="sales-data-caption">
          Values shown as returned by the report
        </span>
      </div>

      {state === "loading" ? (
        <p className="sales-state-message" role="status">
          Loading Sales metrics…
        </p>
      ) : state === "error" ? (
        <p className="sales-state-message">
          Sales metrics could not be loaded.
        </p>
      ) : (
        <>
          {!data ? (
            <p className="sales-state-message">
              No Sales source result was returned for this report. No values are
              treated as zero.
            </p>
          ) : metrics === null ? (
            <p className="sales-state-message">
              The Sales source returned no metric payload. No values are treated
              as zero.
            </p>
          ) : !hasNamedMetrics ? (
            <p className="sales-state-message">
              No named Sales metrics were supplied. No values are treated as
              zero.
            </p>
          ) : null}

          <div className="sales-kpi-grid">
            {SALES_METRICS.map((definition) => {
              const leaf =
                metrics === null || metrics === undefined
                  ? null
                  : findMetric(metrics, definition.aliases);
              const formatted = formatMetric(leaf, definition.kind, currency);
              return (
                <article className="sales-kpi-card" key={definition.key}>
                  <span>{definition.label}</span>
                  <strong>{formatted.value}</strong>
                </article>
              );
            })}
          </div>

          <div className="revenue-source-section">
            <div className="revenue-source-heading">
              <h4>Revenue by lead source</h4>
            </div>
            {revenue.length > 0 ? (
              <ul className="revenue-source-list">
                {revenue.map((entry) => {
                  const formatted = formatRevenue(entry);
                  return (
                    <li key={entry.source}>
                      <span>{entry.source}</span>
                      <strong>{formatted.value}</strong>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="sales-state-message">
                {revenueLeaf
                  ? "No lead-source revenue values were supplied."
                  : "Revenue by lead source was not supplied by this report."}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

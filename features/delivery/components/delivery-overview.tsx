import type { Json } from "@/lib/supabase/database.types";
import type { ReportDataLoadState, SourceReportData } from "@/features/reporting/types/report-data";
import { DELIVERY_LOAD_BY_TEAM, DELIVERY_METRICS, type DeliveryMetricDefinition, type DeliveryMetricKind } from "@/features/delivery/types/delivery-metrics";

interface MetricLeaf {
  key: string;
  path: string;
  value: Json;
}

interface MetricValue {
  value: number | string | null;
  currency: string | null;
}

interface TeamEntry {
  team: string;
  value: number | string | null;
  numericValue: number | null;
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
      if (expected.includes(normalizedKey(key)) || expected.includes(normalizedKey(childPath))) {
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

function currencyCode(metrics: Json): string | null {
  if (!isRecord(metrics)) return null;
  const budget = metrics.budget;
  const value = budget !== undefined && isRecord(budget) ? budget.currency_code ?? budget.currency : null;
  const code = value ?? metrics.currency_code ?? metrics.currency;
  return typeof code === "string" && code.trim() ? code.trim().toUpperCase() : null;
}

function readValue(value: Json, fallbackCurrency: string | null): MetricValue {
  if (value === null || typeof value === "number" || typeof value === "string") {
    return { value, currency: fallbackCurrency };
  }
  if (!isRecord(value)) return { value: null, currency: fallbackCurrency };
  const raw = value.value ?? value.amount ?? value.total ?? null;
  const currency = typeof value.currency === "string" && value.currency.trim()
    ? value.currency.trim().toUpperCase()
    : fallbackCurrency;
  return {
    value: typeof raw === "number" || typeof raw === "string" ? raw : null,
    currency,
  };
}

function numberText(value: number): string {
  return new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value);
}

function formatValue(leaf: MetricLeaf | null, kind: DeliveryMetricKind, currency: string | null): {
  value: string;
  note: string | null;
  numericValue: number | null;
} {
  if (!leaf || leaf.value === null) return { value: "Unavailable", note: "Not supplied by the report", numericValue: null };
  const metric = readValue(leaf.value, currency);
  if (metric.value === null) return { value: "Unavailable", note: "Not supplied by the report", numericValue: null };

  if (typeof metric.value === "string") {
    const text = metric.value.trim();
    if (!text) return { value: "Unavailable", note: "Not supplied by the report", numericValue: null };
    const numeric = /^[-+]?\d[\d,]*(\.\d+)?$/.test(text) ? Number(text.replaceAll(",", "")) : null;
    if (numeric === null) return { value: text, note: null, numericValue: null };
    const formatted = formatNumericValue(numeric, kind, metric.currency);
    return { ...formatted, numericValue: numeric };
  }

  const formatted = formatNumericValue(metric.value, kind, metric.currency);
  return { ...formatted, numericValue: metric.value };
}

function formatNumericValue(value: number, kind: DeliveryMetricKind, currency: string | null): {
  value: string;
  note: string | null;
} {
  if (kind === "currency") {
    if (!currency) return { value: numberText(value), note: "Currency not supplied" };
    try {
      return {
        value: new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 2 }).format(value),
        note: null,
      };
    } catch {
      return { value: numberText(value), note: "Currency code not recognized" };
    }
  }
  if (kind === "rate") return { value: `${numberText(value)}%`, note: null };
  if (kind === "days") return { value: `${numberText(value)} days`, note: null };
  return { value: numberText(value), note: null };
}

function completenessMessage(
  metrics: Json | null,
  definition: DeliveryMetricDefinition,
): { message: string; complete: boolean } | null {
  if (metrics === null || (!definition.completenessFlag?.length && !definition.completenessDetails?.length)) return null;
  const flag = definition.completenessFlag
    ?.map((path) => findMetric(metrics, [path]))
    .find((item) => item !== null) ?? null;
  const detailsLeaf = definition.completenessDetails
    ?.map((path) => findMetric(metrics, [path]))
    .find((item) => item !== null) ?? null;
  const details = detailsLeaf && isRecord(detailsLeaf.value) ? detailsLeaf.value : null;
  const complete = typeof flag?.value === "boolean"
    ? flag.value
    : typeof details?.complete === "boolean"
      ? details.complete
      : null;
  if (complete === null) return null;
  const valid = details?.valid_records;
  const expected = details?.expected_records;
  const counts = typeof valid === "number" && typeof expected === "number"
    ? `${new Intl.NumberFormat("en").format(valid)} of ${new Intl.NumberFormat("en").format(expected)} records validated`
    : null;
  if (complete) return { message: counts ? `Complete · ${counts}` : "Complete source data", complete: true };
  return { message: counts ? `Incomplete · ${counts}` : "Some source data is incomplete", complete: false };
}

function getTeamEntries(metrics: Json | null): TeamEntry[] {
  if (metrics === null) return [];
  const teamMetric = findMetric(metrics, [...DELIVERY_LOAD_BY_TEAM]);
  if (!teamMetric || !isRecord(teamMetric.value)) return [];
  return Object.entries(teamMetric.value).flatMap(([team, raw]): TeamEntry[] => {
    if (raw === undefined) return [];
    if (typeof raw === "number") {
      return [{ team, value: raw, numericValue: Number.isFinite(raw) && raw >= 0 ? raw : null }];
    }
    if (typeof raw === "string") {
      const parsed = /^\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw) : null;
      return [{ team, value: raw, numericValue: parsed !== null && Number.isFinite(parsed) ? parsed : null }];
    }
    return [{ team, value: null, numericValue: null }];
  });
}

function formatTeamCount(entry: TeamEntry): string {
  if (entry.numericValue !== null) return numberText(entry.numericValue);
  return typeof entry.value === "string" ? entry.value : "Unavailable";
}

interface DeliveryOverviewProps {
  data: SourceReportData | undefined;
  state: ReportDataLoadState;
}

export function DeliveryOverview({ data, state }: DeliveryOverviewProps) {
  const metrics = data?.metrics ?? null;
  const currency = metrics === null ? null : currencyCode(metrics);
  const teams = state === "ready" ? getTeamEntries(metrics) : [];
  const maxTeamLoad = Math.max(0, ...teams.flatMap((team) => team.numericValue === null ? [] : [team.numericValue]));
  const budget = metrics !== null && isRecord(metrics) && metrics.budget !== undefined && isRecord(metrics.budget)
    ? metrics.budget
    : null;
  const totalBudget = budget?.total_budget;
  const actualCost = budget?.total_actual_cost;

  return (
    <section className="delivery-overview" aria-labelledby="delivery-overview-title" aria-busy={state === "loading"}>
      <div className="delivery-overview-heading">
        <div>
          <div className="section-kicker">DEPARTMENT OVERVIEW</div>
          <h3 id="delivery-overview-title">Project delivery</h3>
        </div>
        <span className="delivery-data-caption">Values shown as returned by the report</span>
      </div>

      {state === "loading" ? (
        <p className="delivery-state-message" role="status">Loading Project Delivery metrics…</p>
      ) : state === "error" ? (
        <p className="delivery-state-message">Project Delivery metrics could not be loaded.</p>
      ) : (
        <>
          {!data ? (
            <p className="delivery-state-message">No Project Delivery source result was returned. Missing projects are not treated as zero.</p>
          ) : metrics === null ? (
            <p className="delivery-state-message">The Project Delivery source returned no metric payload. Values are unavailable.</p>
          ) : null}

          <div className="delivery-kpi-grid">
            {DELIVERY_METRICS.map((definition) => {
              const leaf = metrics === null ? null : findMetric(metrics, definition.aliases);
              const formatted = formatValue(leaf, definition.kind, currency);
              const completeness = completenessMessage(metrics, definition);
              const isVariance = definition.key === "budget_variance";
              const varianceLabel = formatted.numericValue === null
                ? null
                : formatted.numericValue > 0
                  ? "Over budget"
                  : formatted.numericValue < 0
                    ? "Under budget"
                    : "On budget";
              return (
                <article className="delivery-kpi-card" key={definition.key}>
                  <span>{definition.label}</span>
                  <strong>{formatted.value}</strong>
                  {isVariance && varianceLabel ? (
                    <small className={`budget-indicator ${formatted.numericValue! > 0 ? "is-over" : formatted.numericValue! < 0 ? "is-under" : "is-on-budget"}`}>
                      {varianceLabel}
                    </small>
                  ) : null}
                  {formatted.note ? <small className="delivery-note">{formatted.note}</small> : null}
                  {completeness ? (
                    <small className={completeness.complete ? "metric-complete-note" : "metric-incomplete-note"}>
                      {completeness.message}
                    </small>
                  ) : null}
                </article>
              );
            })}
          </div>

          {(typeof totalBudget === "number" || typeof actualCost === "number") ? (
            <dl className="budget-context">
              {typeof totalBudget === "number" ? (
                <div>
                  <dt>Total budget</dt>
                  <dd>{formatNumericValue(totalBudget, "currency", currency).value}</dd>
                  {!currency ? <small>Currency not supplied</small> : null}
                </div>
              ) : null}
              {typeof actualCost === "number" ? (
                <div>
                  <dt>Total actual cost</dt>
                  <dd>{formatNumericValue(actualCost, "currency", currency).value}</dd>
                  {!currency ? <small>Currency not supplied</small> : null}
                </div>
              ) : null}
            </dl>
          ) : null}

          <section className="team-load-section" aria-labelledby="team-load-title">
            <div className="team-load-heading">
              <div>
                <h4 id="team-load-title">Delivery load by team</h4>
                <p>Active and completed projects, grouped by team.</p>
              </div>
              <span>Counts returned by the report</span>
            </div>
            {teams.length > 0 ? (
              <ul className="team-load-list">
                {teams.map((team) => {
                  const width = team.numericValue !== null && maxTeamLoad > 0
                    ? `${(team.numericValue / maxTeamLoad) * 100}%`
                    : "0%";
                  return (
                    <li key={team.team}>
                      <span className="team-load-name">{team.team}</span>
                      <div className="team-load-track" aria-hidden="true">
                        <span style={{ width }} />
                      </div>
                      <strong>{formatTeamCount(team)}</strong>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="delivery-state-message">
                {state === "ready" ? "Team workload was not supplied by this report." : "Team workload is unavailable."}
              </p>
            )}
          </section>

          <p className="delivery-limitation">
            Project status and dates may not fully reconstruct historical status throughout the selected period. Read these counts together with the limitations returned for this report.
          </p>
        </>
      )}
    </section>
  );
}

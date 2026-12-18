import type { Json } from "@/lib/supabase/database.types";
import type { ReportDataLoadState, SourceReportData } from "@/features/reporting/types/report-data";
import {
  HEADCOUNT_BY_DEPARTMENT,
  NEW_HIRES_BY_DEPARTMENT,
  OPTIONAL_PEOPLE_OPS_METRICS,
  PEOPLE_OPS_METRICS,
  type PeopleMetricDefinition,
  type PeopleMetricKind,
} from "@/features/people-ops/types/people-metrics";

interface MetricLeaf {
  key: string;
  path: string;
  value: Json;
}

interface DepartmentEntry {
  department: string;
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

function numberText(value: number): string {
  return new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value);
}

function formatValue(value: Json | null | undefined, kind: PeopleMetricKind): string {
  if (value === null || value === undefined) return "Unavailable";
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return "Unavailable";
    if (!/^[-+]?\d[\d,]*(\.\d+)?$/.test(text)) return text;
    const parsed = Number(text.replaceAll(",", ""));
    return formatNumber(parsed, kind);
  }
  if (typeof value !== "number" || !Number.isFinite(value)) return "Unavailable";
  return formatNumber(value, kind);
}

function formatNumber(value: number, kind: PeopleMetricKind): string {
  if (kind === "rate") return `${numberText(value)}%`;
  if (kind === "days") return `${numberText(value)} days`;
  return numberText(value);
}

function unavailableReason(metrics: Json, definition: PeopleMetricDefinition): string | null {
  if (!definition.unavailableAliases?.length) return null;
  const leaf = definition.unavailableAliases
    .map((path) => findMetric(metrics, [path]))
    .find((item) => item !== null) ?? null;
  return typeof leaf?.value === "string" && leaf.value.trim()
    ? leaf.value.trim().slice(0, 240)
    : null;
}

function coverageText(metrics: Json, definition: PeopleMetricDefinition): string | null {
  if (!definition.coverageAliases?.length) return null;
  const leaf = findMetric(metrics, definition.coverageAliases);
  if (!leaf || !isRecord(leaf.value) || typeof leaf.value.complete !== "boolean") return null;
  const valid = leaf.value.valid_records;
  const expected = leaf.value.expected_records;
  const recordCounts = typeof valid === "number" && typeof expected === "number"
    ? `${new Intl.NumberFormat("en").format(valid)} of ${new Intl.NumberFormat("en").format(expected)} records validated`
    : null;
  if (!leaf.value.complete) return recordCounts ? `Incomplete coverage · ${recordCounts}` : "Some records were excluded from this average";
  return recordCounts ? `Complete coverage · ${recordCounts}` : "Complete source coverage";
}

function departmentEntries(metrics: Json | null, aliases: string[]): DepartmentEntry[] {
  if (metrics === null) return [];
  const leaf = findMetric(metrics, aliases);
  if (!leaf || !isRecord(leaf.value)) return [];
  return Object.entries(leaf.value).flatMap(([department, raw]): DepartmentEntry[] => {
    if (raw === undefined) return [];
    if (typeof raw === "number") {
      return [{ department, value: raw, numericValue: Number.isFinite(raw) && raw >= 0 ? raw : null }];
    }
    if (typeof raw === "string") {
      const numeric = /^\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw) : null;
      return [{ department, value: raw, numericValue: numeric !== null && Number.isFinite(numeric) ? numeric : null }];
    }
    return [{ department, value: null, numericValue: null }];
  });
}

function departmentCount(entry: DepartmentEntry): string {
  if (entry.numericValue !== null) return numberText(entry.numericValue);
  return typeof entry.value === "string" ? entry.value : "Unavailable";
}

interface PeopleOpsOverviewProps {
  data: SourceReportData | undefined;
  state: ReportDataLoadState;
}

function cardValue(metrics: Json | null, definition: PeopleMetricDefinition): {
  value: string;
  note: string | null;
  unavailable: boolean;
} {
  if (metrics === null) return { value: "Unavailable", note: "No People Ops metric payload was returned", unavailable: true };
  const leaf = findMetric(metrics, definition.aliases);
  if (!leaf || leaf.value === null) {
    return {
      value: "Unavailable",
      note: unavailableReason(metrics, definition) ?? "Not supplied by this report",
      unavailable: true,
    };
  }
  return {
    value: formatValue(leaf.value, definition.kind),
    note: definition.key === "active_headcount" || definition.key === "attrition_rate"
      ? unavailableReason(metrics, definition)
      : definition.key === "average_time_to_hire_days"
        ? coverageText(metrics, definition)
        : null,
    unavailable: false,
  };
}

export function PeopleOpsOverview({ data, state }: PeopleOpsOverviewProps) {
  const metrics = data?.metrics ?? null;
  const newHiresByDepartment = metrics === null ? null : findMetric(metrics, [...NEW_HIRES_BY_DEPARTMENT]);
  const departments = state === "ready" ? departmentEntries(metrics, [...NEW_HIRES_BY_DEPARTMENT]) : [];
  const maxNewHires = Math.max(0, ...departments.flatMap((entry) => entry.numericValue === null ? [] : [entry.numericValue]));
  const headcountByDepartment = metrics === null ? null : findMetric(metrics, [...HEADCOUNT_BY_DEPARTMENT]);
  const headcountDepartments = state === "ready" ? departmentEntries(metrics, [...HEADCOUNT_BY_DEPARTMENT]) : [];
  const maxHeadcount = Math.max(0, ...headcountDepartments.flatMap((entry) => entry.numericValue === null ? [] : [entry.numericValue]));
  const activeHeadcountDefinition = PEOPLE_OPS_METRICS.find((metric) => metric.key === "active_headcount");
  const headcountUnavailable = metrics === null
    ? "Current headcount by department was not supplied by this report."
    : (activeHeadcountDefinition ? unavailableReason(metrics, activeHeadcountDefinition) : null)
      ?? "Current headcount by department was not supplied by this report.";

  return (
    <section className="people-ops-overview" aria-labelledby="people-ops-overview-title" aria-busy={state === "loading"}>
      <div className="people-ops-heading">
        <div>
          <div className="section-kicker">DEPARTMENT OVERVIEW</div>
          <h3 id="people-ops-overview-title">People operations</h3>
        </div>
        <span className="people-ops-caption">Aggregate report data only</span>
      </div>

      {state === "loading" ? (
        <p className="people-ops-state-message" role="status">Loading People Ops metrics…</p>
      ) : state === "error" ? (
        <p className="people-ops-state-message">People Ops metrics could not be loaded.</p>
      ) : (
        <>
          {!data ? (
            <p className="people-ops-state-message">No People Ops source result was returned. Missing records are not treated as zero.</p>
          ) : metrics === null ? (
            <p className="people-ops-state-message">The People Ops source returned no metric payload. Values are unavailable.</p>
          ) : null}

          <div className="people-ops-kpi-grid">
            {[
              ...PEOPLE_OPS_METRICS,
              ...(metrics === null ? [] : OPTIONAL_PEOPLE_OPS_METRICS.filter((definition) => findMetric(metrics, definition.aliases) !== null)),
            ].map((definition) => {
              const result = cardValue(metrics, definition);
              return (
                <article className={`people-ops-kpi-card${result.unavailable ? " is-unavailable" : ""}`} key={definition.key}>
                  <span>{definition.label}</span>
                  <strong>{result.value}</strong>
                  {result.note ? <small>{result.note}</small> : null}
                </article>
              );
            })}
          </div>

          <section className="new-hire-department-section" aria-labelledby="new-hire-department-title">
            <div className="new-hire-department-heading">
              <div>
                <h4 id="new-hire-department-title">New hires by department</h4>
                <p>New hires during the selected period, not current department headcount.</p>
              </div>
              <span>{newHiresByDepartment ? "Returned breakdown" : "Not supplied"}</span>
            </div>
            {departments.length > 0 ? (
              <ul className="new-hire-department-list">
                {departments.map((entry) => {
                  const width = entry.numericValue !== null && maxNewHires > 0
                    ? `${(entry.numericValue / maxNewHires) * 100}%`
                    : "0%";
                  return (
                    <li key={entry.department}>
                      <span className="new-hire-department-name">{entry.department}</span>
                      <div className="new-hire-department-track" aria-hidden="true"><span style={{ width }} /></div>
                      <strong>{departmentCount(entry)}</strong>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="people-ops-state-message">
                {!newHiresByDepartment
                  ? "New-hire department totals were not supplied by this report."
                  : isRecord(newHiresByDepartment.value) && Object.keys(newHiresByDepartment.value).length === 0
                    ? "The report returned an empty department breakdown. No department values are assumed."
                    : "A new-hire department breakdown was returned but contains no displayable counts."}
              </p>
            )}
          </section>

          {headcountByDepartment ? (
            <section className="new-hire-department-section" aria-labelledby="headcount-department-title">
              <div className="new-hire-department-heading">
                <div>
                  <h4 id="headcount-department-title">Headcount by department</h4>
                  <p>Active headcount grouped by department, as returned by the report.</p>
                </div>
                <span>Returned metric</span>
              </div>
              {headcountDepartments.length > 0 ? (
                <ul className="new-hire-department-list">
                  {headcountDepartments.map((entry) => {
                    const width = entry.numericValue !== null && maxHeadcount > 0
                      ? `${(entry.numericValue / maxHeadcount) * 100}%`
                      : "0%";
                    return (
                      <li key={entry.department}>
                        <span className="new-hire-department-name">{entry.department}</span>
                        <div className="new-hire-department-track" aria-hidden="true"><span style={{ width }} /></div>
                        <strong>{departmentCount(entry)}</strong>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="people-ops-state-message">The returned headcount-by-department metric has no displayable department values.</p>
              )}
            </section>
          ) : (
            <p className="headcount-department-note">
              Headcount by department is unavailable. {headcountUnavailable} The breakdown above describes new hires only.
            </p>
          )}
          <p className="people-ops-limitation">
            People Ops records are returned only when an application, offer acceptance, start, or exit date falls in this period. Employees without an event in the period are absent, so these event counts do not represent a complete employee roster.
          </p>
        </>
      )}
    </section>
  );
}

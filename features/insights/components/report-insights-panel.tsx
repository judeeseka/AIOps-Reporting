import type { ReactNode } from "react";
import type { Json } from "@/lib/supabase/database.types";
import type {
  PersistedReportInsights,
  ReportDataQualityIssue,
} from "@/features/reporting/types/report-data";

interface ReportInsightsPanelProps {
  insights: PersistedReportInsights | null;
  qualityIssues: ReportDataQualityIssue[];
}

type JsonRecord = { [key: string]: Json | undefined };
type SeverityTone = "critical" | "warning" | "info" | "neutral";

function isRecord(value: Json): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textValue(value: Json | undefined): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  return null;
}

function labelFor(key: string): string {
  return key
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function toneFor(value: string): SeverityTone {
  const normalized = value.trim().toLowerCase();
  if (["critical", "high", "urgent", "severe"].includes(normalized))
    return "critical";
  if (["warning", "medium", "moderate"].includes(normalized)) return "warning";
  if (["info", "informational", "low"].includes(normalized)) return "info";
  return "neutral";
}

function displayValues(value: Json): string[] {
  if (Array.isArray(value))
    return value.flatMap((item) => textValue(item) ?? []);
  if (isRecord(value)) {
    return Object.entries(value).flatMap(([key, item]) => {
      const text = textValue(item);
      return text === null ? [] : [`${labelFor(key)}: ${text}`];
    });
  }
  return textValue(value) ? [textValue(value)!] : [];
}

function CountBadge({ count }: { count: number }) {
  return <span className="insights-count">{count}</span>;
}

function MetricChips({ value }: { value: Json }) {
  const metrics = displayValues(value);
  if (!metrics.length) return null;
  return (
    <div className="insight-metric-chips" aria-label="Related metrics">
      {metrics.slice(0, 5).map((metric, index) => (
        <span key={`${metric}-${index}`}>{metric}</span>
      ))}
      {metrics.length > 5 ? <span>+{metrics.length - 5} more</span> : null}
    </div>
  );
}

function InsightCards({
  value,
  kind,
}: {
  value: Json;
  kind: "finding" | "risk" | "action" | "limitation";
}) {
  const items = Array.isArray(value) ? value : value === null ? [] : [value];
  if (!items.length) {
    const message =
      kind === "risk"
        ? "No risks returned."
        : kind === "action"
          ? "No recommendations returned."
          : kind === "limitation"
            ? "No limitations returned."
            : "No key findings returned.";
    return <p className="insights-empty-note">{message}</p>;
  }

  return (
    <ul className={`insights-card-list is-${kind}`}>
      {items.map((item, index) => {
        if (!isRecord(item)) {
          const text = textValue(item) ?? "Insight returned";
          return (
            <li className="insight-card is-neutral" key={index}>
              {kind === "limitation" ? (
                <details open className="insight-more">
                  <summary>Limitation {index + 1}</summary>
                  <p>{text}</p>
                </details>
              ) : (
                <p>{text}</p>
              )}
            </li>
          );
        }

        const title =
          textValue(item.title) ??
          textValue(item.name) ??
          textValue(item.action) ??
          textValue(item.finding) ??
          `Item ${index + 1}`;
        const description =
          textValue(item.description) ??
          textValue(item.observation) ??
          textValue(item.rationale) ??
          textValue(item.risk) ??
          textValue(item.impact);
        const severity =
          textValue(item.severity) ??
          (kind === "action" ? textValue(item.priority) : null);
        const area = textValue(item.department) ?? textValue(item.area);
        const metrics = item.supporting_metrics ?? item.related_metrics;
        const tone = severity ? toneFor(severity) : "neutral";

        return (
          <li className={`insight-card is-${tone}`} key={index}>
            <div className="insight-card-topline">
              <span className="insight-card-icon" aria-hidden="true">
                {kind === "action"
                  ? "→"
                  : kind === "risk"
                    ? "!"
                    : kind === "limitation"
                      ? "i"
                      : "•"}
              </span>
              <strong>{title}</strong>
              {severity ? (
                <span className={`severity-badge is-${tone}`}>
                  {labelFor(severity)}
                </span>
              ) : kind === "risk" ? (
                <span className="severity-badge is-neutral">Unrated</span>
              ) : null}
            </div>
            {description ? (
              <details className="insight-more">
                <summary>
                  {kind === "action"
                    ? "View rationale"
                    : kind === "limitation"
                      ? "View limitation"
                      : "View details"}
                </summary>
                <p>{description}</p>
              </details>
            ) : null}
            {area || metrics !== undefined ? (
              <div className="insight-card-context">
                {area ? <span className="insight-area">{area}</span> : null}
                {metrics !== undefined ? <MetricChips value={metrics} /> : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function SummaryFacts({ value }: { value: Json }) {
  if (Array.isArray(value)) {
    const facts = value.flatMap((item) => {
      if (isRecord(item)) {
        const title =
          textValue(item.title) ??
          textValue(item.name) ??
          textValue(item.issue);
        const detail = textValue(item.description) ?? textValue(item.message);
        return title ? [{ title, detail }] : [];
      }
      const text = textValue(item);
      return text ? [{ title: text, detail: null }] : [];
    });
    return facts.length ? (
      <ul className="quality-summary-facts">
        {facts.map((fact, index) => (
          <li key={`${fact.title}-${index}`}>
            <strong>{fact.title}</strong>
            {fact.detail ? <span>{fact.detail}</span> : null}
          </li>
        ))}
      </ul>
    ) : null;
  }
  if (!isRecord(value)) {
    const text = textValue(value);
    return text ? <p className="quality-summary-text">{text}</p> : null;
  }
  const entries = Object.entries(value).filter(
    ([, item]) => item !== undefined,
  );
  if (!entries.length) return null;
  return (
    <dl className="quality-summary-facts">
      {entries.map(([key, item]) => {
        const values = item === undefined ? [] : displayValues(item);
        const summary = values.length
          ? values.join(", ")
          : isRecord(item as Json) || Array.isArray(item)
            ? "Details available in issue list"
            : null;
        return summary ? (
          <div key={key}>
            <dt>{labelFor(key)}</dt>
            <dd>{summary}</dd>
          </div>
        ) : null;
      })}
    </dl>
  );
}

const severityOrder = ["critical", "warning", "info", "other"] as const;

function severityGroup(severity: string): (typeof severityOrder)[number] {
  const tone = toneFor(severity);
  if (tone === "critical" || tone === "warning" || tone === "info") return tone;
  return "other";
}

function DataQualityIssues({ issues }: { issues: ReportDataQualityIssue[] }) {
  if (!issues.length)
    return (
      <p className="insights-empty-note">
        No data quality issues were returned.
      </p>
    );

  const groups = severityOrder.flatMap((severity) => {
    const entries = issues.filter(
      (issue) => severityGroup(issue.severity) === severity,
    );
    return entries.length ? [{ severity, entries }] : [];
  });

  return (
    <div className="quality-groups">
      {groups.map(({ severity, entries }) => {
        const bySource = new Map<string, ReportDataQualityIssue[]>();
        for (const issue of entries)
          bySource.set(issue.source, [
            ...(bySource.get(issue.source) ?? []),
            issue,
          ]);
        const groupLabel =
          severity === "other"
            ? "Other"
            : severity === "info"
              ? "Informational"
              : labelFor(severity);
        return (
          <section
            className={`quality-group is-${severity}`}
            key={severity}
            aria-label={`${groupLabel}: ${entries.length} issues`}
          >
            <h5>
              <span className={`severity-badge is-${severity}`}>
                {groupLabel}
              </span>
              <CountBadge count={entries.length} />
            </h5>
            {[...bySource.entries()].map(([source, sourceIssues]) => (
              <div className="quality-source-group" key={source}>
                <h6>{labelFor(source)}</h6>
                <ul>
                  {sourceIssues.map((issue, index) => {
                    return (
                      <li
                        key={`${issue.issue_type}-${issue.field ?? "source"}-${index}`}
                      >
                        <strong>{labelFor(issue.issue_type)}</strong>
                        {issue.record_id ? (
                          <span className="quality-record-id">
                            <span>Record ID</span>
                            <code>{issue.record_id}</code>
                          </span>
                        ) : null}
                        {issue.field ? <span>Field: {issue.field}</span> : null}
                        {displayValues(issue.affected_metrics).length ? (
                          <MetricChips value={issue.affected_metrics} />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function InsightSection({
  title,
  count,
  children,
  className = "",
  helperText,
  expandable = false,
}: {
  title: string;
  count?: number;
  children: ReactNode;
  className?: string;
  helperText?: string;
  expandable?: boolean;
}) {
  const heading = (
    <summary className="insights-subsection-heading">
      <h4>{title}</h4>
      {count !== undefined ? <CountBadge count={count} /> : null}
    </summary>
  );
  return (
    <section className={`insights-subsection ${className}`}>
      {expandable ? (
        <details className="insights-collapsible-section">
          {heading}
          {helperText ? (
            <p className="insights-section-hint">{helperText}</p>
          ) : null}
          {children}
        </details>
      ) : (
        <>
          <div className="insights-subsection-heading">
            <h4>{title}</h4>
            {count !== undefined ? <CountBadge count={count} /> : null}
          </div>
          {helperText ? (
            <p className="insights-section-hint">{helperText}</p>
          ) : null}
          {children}
        </>
      )}
    </section>
  );
}

export function ReportInsightsPanel({
  insights,
  qualityIssues,
}: ReportInsightsPanelProps) {
  if (!insights) {
    return (
      <section
        className="report-insights"
        aria-labelledby="report-insights-title"
      >
        <div className="report-insights-heading">
          <h3 id="report-insights-title">Executive insights</h3>
        </div>
        <p className="insights-empty-note">
          No AI-generated insights were returned for this report.
        </p>
      </section>
    );
  }

  const findingsCount = Array.isArray(insights.key_findings)
    ? insights.key_findings.length
    : insights.key_findings === null
      ? 0
      : 1;
  const risksCount = Array.isArray(insights.risks)
    ? insights.risks.length
    : insights.risks === null
      ? 0
      : 1;
  const actionsCount = Array.isArray(insights.recommendations)
    ? insights.recommendations.length
    : insights.recommendations === null
      ? 0
      : 1;
  const limitationsCount = Array.isArray(insights.limitations)
    ? insights.limitations.length
    : insights.limitations === null
      ? 0
      : 1;

  return (
    <section
      className="report-insights"
      aria-labelledby="report-insights-title"
    >
      <div className="report-insights-heading">
        <div>
          <div className="section-kicker">AI-GENERATED INSIGHTS</div>
          <h3 id="report-insights-title">What matters this period</h3>
        </div>
      </div>
      <div className="insights-executive-summary">
        <span className="summary-label">EXECUTIVE SUMMARY</span>
        <p>{insights.executive_summary || "No executive summary returned."}</p>
      </div>

      <div className="insights-section-grid">
        <InsightSection title="Key findings" count={findingsCount}>
          <InsightCards value={insights.key_findings} kind="finding" />
        </InsightSection>
        <InsightSection
          title="Risks and anomalies"
          count={risksCount}
          className="is-risk-section"
        >
          <InsightCards value={insights.risks} kind="risk" />
        </InsightSection>
        <InsightSection
          title="Recommended actions"
          count={actionsCount}
          className="is-action-section"
          helperText="Priority tags show urgency. Metric badges show which measures each action relates to."
        >
          <InsightCards value={insights.recommendations} kind="action" />
        </InsightSection>
        <InsightSection
          title="Report limitations"
          count={limitationsCount}
          // expandable
        >
          <InsightCards value={insights.limitations} kind="limitation" />
        </InsightSection>
        <InsightSection
          title="Data quality"
          count={qualityIssues.length}
          className="is-quality-section"
          helperText="Severity groups show issue seriousness. Metric badges identify the report measures affected."
        >
          <SummaryFacts value={insights.data_quality_summary} />
          <DataQualityIssues issues={qualityIssues} />
        </InsightSection>
      </div>
    </section>
  );
}

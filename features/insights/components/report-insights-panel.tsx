import type { Json } from "@/lib/supabase/database.types";
import type { PersistedReportInsights } from "@/features/reporting/types/report-data";

interface ReportInsightsPanelProps {
  insights: PersistedReportInsights | null;
}

type JsonRecord = { [key: string]: Json | undefined };

function isRecord(value: Json): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textValue(value: Json | undefined): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}

function labelFor(key: string): string {
  return key.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function JsonList({ value, emptyMessage }: { value: Json; emptyMessage: string }) {
  const items = Array.isArray(value) ? value : value === null ? [] : [value];
  if (items.length === 0) return <p className="insights-empty-note">{emptyMessage}</p>;

  return (
    <ul className="insights-list">
      {items.map((item, index) => {
        if (isRecord(item)) {
          const title = textValue(item.title) ?? textValue(item.name) ?? textValue(item.action) ?? textValue(item.finding) ?? `Item ${index + 1}`;
          const description = textValue(item.description) ?? textValue(item.observation) ?? textValue(item.rationale) ?? textValue(item.risk);
          const priority = textValue(item.priority) ?? textValue(item.severity);
          const area = textValue(item.department) ?? textValue(item.area);
          const metrics = item.supporting_metrics ?? item.related_metrics;
          return (
            <li className="insights-list-item" key={index}>
              <div className="insights-item-heading">
                <strong>{title}</strong>
                {priority ? <span className="insights-item-tag">{priority}</span> : null}
              </div>
              {description ? <p>{description}</p> : null}
              {area ? <small>Area: {area}</small> : null}
              {metrics !== undefined ? <JsonDetail label="Related metrics" value={metrics} /> : null}
              <JsonExtraFields item={item} />
            </li>
          );
        }
        const text = textValue(item);
        return <li className="insights-list-item" key={index}>{text ?? "Insight returned"}</li>;
      })}
    </ul>
  );
}

function JsonDetail({ label, value }: { label: string; value: Json }) {
  if (Array.isArray(value)) {
    const values = value.map((item) => textValue(item)).filter((item): item is string => item !== null);
    return values.length ? <small>{label}: {values.join(", ")}</small> : null;
  }
  if (isRecord(value)) {
    const values = Object.entries(value).flatMap(([key, item]) => {
      const text = textValue(item);
      return text === null ? [] : [`${labelFor(key)}: ${text}`];
    });
    return values.length ? <small>{label}: {values.join(" / ")}</small> : null;
  }
  const text = textValue(value);
  return text ? <small>{label}: {text}</small> : null;
}

function JsonExtraFields({ item }: { item: JsonRecord }) {
  const known = new Set([
    "title", "name", "action", "description", "observation", "rationale", "finding", "risk", "priority", "severity",
    "department", "area", "supporting_metrics", "related_metrics",
  ]);
  return <>
    {Object.entries(item).map(([key, value]) => value !== undefined && !known.has(key)
      ? <JsonDetail key={key} label={labelFor(key)} value={value} />
      : null)}
  </>;
}

function SummaryObject({ value }: { value: Json }) {
  if (Array.isArray(value)) return <JsonList value={value} emptyMessage="No data quality warnings returned." />;
  if (isRecord(value)) {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined);
    if (!entries.length) return <p className="insights-empty-note">No data quality warnings returned.</p>;
    return <dl className="insights-summary-list">{entries.map(([key, item]) => (
      <div key={key}><dt>{labelFor(key)}</dt><dd>{textValue(item) ?? (Array.isArray(item) ? item.map(textValue).filter(Boolean).join(", ") : "Details returned")}</dd></div>
    ))}</dl>;
  }
  const text = textValue(value);
  return text ? <p className="insights-summary-text">{text}</p> : <p className="insights-empty-note">No data quality warnings returned.</p>;
}

const statusLabels: Record<PersistedReportInsights["overall_status"], string> = {
  healthy: "Healthy",
  needs_attention: "Needs attention",
  critical: "Critical",
  insufficient_data: "Insufficient data",
};

export function ReportInsightsPanel({ insights }: ReportInsightsPanelProps) {
  return (
    <section className="report-insights" aria-labelledby="report-insights-title">
      <div className="report-insights-heading">
        <div><div className="section-kicker">AI-GENERATED INSIGHTS</div><h3 id="report-insights-title">Executive insights</h3></div>
        {insights ? <span className={`insights-status is-${insights.overall_status}`}>{statusLabels[insights.overall_status]}</span> : null}
      </div>
      {!insights ? <p className="insights-empty-note">No AI-generated insights were returned for this report.</p> : <>
        <p className="insights-executive-summary">{insights.executive_summary || "No executive summary returned."}</p>
        <div className="insights-section-grid">
          <section className="insights-subsection"><h4>Key findings</h4><JsonList value={insights.key_findings} emptyMessage="No key findings returned." /></section>
          <section className="insights-subsection"><h4>Operational risks and anomalies</h4><JsonList value={insights.risks} emptyMessage="No risks returned." /></section>
          <section className="insights-subsection"><h4>Recommended actions</h4><JsonList value={insights.recommendations} emptyMessage="No recommendations returned." /></section>
          <section className="insights-subsection"><h4>Report limitations</h4><JsonList value={insights.limitations} emptyMessage="No limitations returned." /></section>
          <section className="insights-subsection"><h4>Data quality warnings</h4><SummaryObject value={insights.data_quality_summary} /></section>
        </div>
      </>}
    </section>
  );
}

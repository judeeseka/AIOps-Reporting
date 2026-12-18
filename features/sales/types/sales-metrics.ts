export type SalesMetricKind = "count" | "currency" | "rate" | "number";

export interface SalesMetricDefinition {
  key: string;
  label: string;
  kind: SalesMetricKind;
  aliases: string[];
  completenessFlag?: string[];
  completenessDetails?: string[];
}

// These display names cover the metric terms in frontend-guide.md. If the
// workflow uses different JSON keys, unmatched values still appear in the
// returned metrics list rather than being discarded or converted to zero.
export const SALES_METRICS: SalesMetricDefinition[] = [
  { key: "total_leads", label: "Total leads", kind: "count", aliases: ["total_leads", "leads_total", "leads"] },
  { key: "closed_won", label: "Closed won", kind: "count", aliases: ["closed_won", "closed_won_count", "won_deals", "deals_won"] },
  { key: "closed_lost", label: "Closed lost", kind: "count", aliases: ["closed_lost", "closed_lost_count", "lost_deals", "deals_lost"] },
  { key: "pipeline_count", label: "Pipeline count", kind: "count", aliases: ["pipeline_count", "open_pipeline_count", "pipeline.count"] },
  {
    key: "pipeline_value",
    label: "Pipeline value",
    kind: "currency",
    aliases: ["pipeline_value", "total_pipeline_value", "pipeline.value"],
    completenessFlag: ["pipeline.value_complete"],
    completenessDetails: ["pipeline.value_completeness"],
  },
  {
    key: "revenue_won",
    label: "Revenue won",
    kind: "currency",
    aliases: ["revenue_won", "won_revenue", "closed_won_revenue"],
    completenessFlag: ["revenue_won_complete"],
    completenessDetails: ["revenue_completeness"],
  },
  { key: "win_rate", label: "Win rate", kind: "rate", aliases: ["win_rate"] },
  {
    key: "marketing_spend",
    label: "Marketing spend",
    kind: "currency",
    aliases: ["marketing_spend", "total_marketing_spend"],
    completenessFlag: ["marketing_spend_complete"],
    completenessDetails: ["marketing_spend_completeness"],
  },
  { key: "cost_per_lead", label: "Cost per lead", kind: "currency", aliases: ["cost_per_lead", "cpl"] },
];

export const REVENUE_BY_LEAD_SOURCE: SalesMetricDefinition = {
  key: "revenue_by_lead_source",
  label: "Revenue by lead source",
  kind: "currency",
  aliases: ["revenue_by_lead_source", "revenue_by_source", "lead_source_revenue"],
  completenessFlag: ["revenue_by_lead_source_complete"],
};

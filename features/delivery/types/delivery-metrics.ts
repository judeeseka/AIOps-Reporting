export type DeliveryMetricKind = "count" | "rate" | "days" | "currency";

export interface DeliveryMetricDefinition {
  key: string;
  label: string;
  kind: DeliveryMetricKind;
  aliases: string[];
  completenessFlag?: string[];
  completenessDetails?: string[];
}

export const DELIVERY_METRICS: DeliveryMetricDefinition[] = [
  { key: "active_projects", label: "Active projects", kind: "count", aliases: ["active_projects"] },
  { key: "completed_projects", label: "Completed projects", kind: "count", aliases: ["completed_projects"] },
  { key: "blocked_projects", label: "Blocked projects", kind: "count", aliases: ["blocked_projects"] },
  {
    key: "on_time_completion_rate",
    label: "On-time completion rate",
    kind: "rate",
    aliases: ["on_time_completion_rate"],
    completenessDetails: ["on_time_completion_coverage"],
  },
  {
    key: "average_completion_delay_days",
    label: "Average completion delay",
    kind: "days",
    aliases: ["average_completion_delay_days", "average_delay_days"],
  },
  {
    key: "budget_variance",
    label: "Budget variance",
    kind: "currency",
    aliases: ["budget.variance", "budget_variance"],
    completenessFlag: ["budget.variance_complete"],
    completenessDetails: ["budget.variance_completeness"],
  },
  {
    key: "over_budget_completed_projects",
    label: "Over-budget completed projects",
    kind: "count",
    aliases: ["budget.over_budget_completed_projects", "over_budget_completed_projects"],
    completenessDetails: ["budget.over_budget_completeness"],
  },
];

export const DELIVERY_LOAD_BY_TEAM = ["delivery_load_by_team"] as const;

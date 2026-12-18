export type PeopleMetricKind = "count" | "rate" | "days";

export interface PeopleMetricDefinition {
  key: string;
  label: string;
  kind: PeopleMetricKind;
  aliases: string[];
  unavailableAliases?: string[];
  coverageAliases?: string[];
}

export const PEOPLE_OPS_METRICS: PeopleMetricDefinition[] = [
  { key: "applications", label: "Applications", kind: "count", aliases: ["applications"] },
  { key: "offers_accepted", label: "Offers accepted", kind: "count", aliases: ["offers_accepted"] },
  { key: "new_hires", label: "New hires", kind: "count", aliases: ["new_hires"] },
  { key: "exits", label: "Exits", kind: "count", aliases: ["exits"] },
  {
    key: "average_time_to_hire_days",
    label: "Average time to hire",
    kind: "days",
    aliases: ["average_time_to_hire_days", "time_to_hire_days"],
    coverageAliases: ["time_to_hire_coverage"],
  },
  {
    key: "active_headcount",
    label: "Active headcount",
    kind: "count",
    aliases: ["active_headcount"],
    unavailableAliases: ["unavailable_metrics.active_headcount"],
  },
  {
    key: "attrition_rate",
    label: "Attrition rate",
    kind: "rate",
    aliases: ["attrition_rate"],
    unavailableAliases: ["unavailable_metrics.attrition_rate"],
  },
];

// These fields are intentionally optional: show them only when the persisted
// report contains the actual metric.
export const OPTIONAL_PEOPLE_OPS_METRICS: PeopleMetricDefinition[] = [
  {
    key: "average_offer_acceptance_time_days",
    label: "Offer acceptance time",
    kind: "days",
    aliases: ["average_offer_acceptance_time_days", "offer_acceptance_time_days", "average_acceptance_time_days"],
  },
];

export const NEW_HIRES_BY_DEPARTMENT = ["new_hires_by_department"] as const;
export const HEADCOUNT_BY_DEPARTMENT = ["headcount_by_department"] as const;

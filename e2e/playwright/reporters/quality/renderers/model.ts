import type { QualitySummary } from "../aggregate.ts";

export type VerdictStatus = "FAIL" | "WARN" | "PASS" | "NOT RUN";
export type GateResult = VerdictStatus;

export interface Verdict {
  status: VerdictStatus;
  reason: string;
}

export interface LighthouseMeasurement {
  name: string;
  value: string;
  threshold: string;
  result: "PASS" | "FAIL" | "WARN";
  isCategory: boolean;
}

export interface LighthouseGroup {
  path: string;
  scenario: string;
  profile: string;
  status: "FAIL" | "WARN" | "PASS";
  measurements: LighthouseMeasurement[];
}

export interface ReportModel {
  summary: QualitySummary;
  verdict: Verdict;
  lighthouseGroups: LighthouseGroup[];
}

export function plural(count: number, singular: string, many = `${singular}s`): string {
  return count === 1 ? singular : many;
}

export function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|");
}

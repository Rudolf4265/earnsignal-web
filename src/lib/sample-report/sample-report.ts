import { buildReportNarrativePageModel, platformDisplayName } from "../report/report-narrative";
import sampleReport from "./sample-report.json";

/**
 * The public sample: a real EarnSigma report on an invented creator. The JSON is
 * the engine's own output, copied from creator_optimizer
 * tests/fixtures/sample_report/sample_report.json (its tests/test_sample_report.py
 * builds it; the backend's CI compares the two copies). Do not edit it by hand,
 * and do not write a figure on a page that is not read from here.
 */
const model = buildReportNarrativePageModel(sampleReport);
if (!model || !model.health || !model.additionalIncome) {
  throw new Error("The sample report JSON is incomplete.");
}

const { platform_mix: mix } = sampleReport.report.sections;

export const SAMPLE_REPORT = {
  creatorName: "Sam Okafor",
  creatorNote: "Sam is invented. The report is what EarnSigma wrote from Sam's example files.",
  periodLabel: "Dec 2026",
  narrative: model.narrative,
  health: model.health,
  tierRows: model.tierRows,
  additionalIncome: model.additionalIncome,
  glance: model.glance,
  monthlyIncome: `$${sampleReport.report.metric_snapshot.latest_net_revenue.toLocaleString("en-US")}`,
  paidSubscribers: sampleReport.report.metric_snapshot.active_subscribers.toLocaleString("en-US"),
  platforms: mix.shares.map((row) => ({
    name: platformDisplayName(row.platform),
    percent: Math.round(row.share * 100),
    income: `$${row.revenue.toLocaleString("en-US")}`,
  })),
};

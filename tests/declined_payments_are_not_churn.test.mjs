import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// The sample report is what the engine writes today. The report_scenarios
// artifacts were made before 2026-12-30, when a declined payment was stored as
// monthly churn, so they stand in for the paid reports already saved.
const load = (file) => import(pathToFileURL(path.resolve(file)).href);
const json = async (file) => JSON.parse(await readFile(path.resolve(file), "utf8"));
const today = "src/lib/sample-report/sample-report.json";
const { buildReportNarrativePageModel, readBusinessHealth, readNarrativeGlance } = await load("src/lib/report/report-narrative.ts");
const { hydrateDashboardFromArtifact } = await load("src/lib/dashboard/artifact-hydration.ts");

test("retention that was not measured makes a labelled partial score", async () => {
  const health = readBusinessHealth(await json(today));

  assert.equal(health.partial, true);
  assert.equal(health.title, "Business Health (partial)");
  assert.equal(health.bandLabel, "Partial score");
  assert.equal(health.measured.some((component) => component.key === "retention"), false);
  assert.match(health.notMeasuredNote, /Retention/);
});

test("revenue read from pledges is called an estimate, and recorded revenue is not", async () => {
  const estimate = await json(today);
  assert.match(readNarrativeGlance(estimate).revenueEstimateNote, /estimate/i);

  const recorded = { ...estimate, report: { ...estimate.report, revenue_note: null }, revenue_note: null };
  assert.equal(readNarrativeGlance(recorded).revenueEstimateNote, null);
});

test("a saved report that called declined payments churn carries a correction, unchanged otherwise", async () => {
  const saved = await json("tests/fixtures/report_scenarios/boundary.json");
  const model = buildReportNarrativePageModel(saved);

  assert.match(model.glance.churnCorrectionNote, /declined/i);
  assert.equal(readBusinessHealth(saved).partial, false);
  assert.equal(readNarrativeGlance(await json(today)).churnCorrectionNote, null);
  const measured = await json("tests/fixtures/report_scenarios/history.json");
  assert.equal(readNarrativeGlance(measured).churnCorrectionNote, null);
});

test("the dashboard shows the report's own score and says when figures are partial or estimated", async () => {
  const sample = hydrateDashboardFromArtifact(await json(today));
  assert.deepEqual(sample.businessHealth, { score: readBusinessHealth(await json(today)).score, partial: true });
  assert.equal(sample.revenueIsEstimate, true);

  const before = hydrateDashboardFromArtifact({ kpis: { net_revenue: 12000 } });
  assert.equal(before.businessHealth, null);
  assert.equal(before.revenueIsEstimate, false);
});

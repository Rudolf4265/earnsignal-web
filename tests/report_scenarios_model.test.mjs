import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// Artifacts the backend builds for the cases a customer can create, served the
// way /v1/reports/{id}/artifact.json serves them (creator_optimizer
// tests/test_report_scenarios.py builds the same reports). They are the
// contract between the two repositories: regenerate from the backend, never
// edit by hand.
const moduleUrl = pathToFileURL(path.resolve("src/lib/report/report-narrative.ts")).href;

async function load(name) {
  const artifact = JSON.parse(await readFile(path.resolve(`tests/fixtures/report_scenarios/${name}.json`), "utf8"));
  const lib = await import(moduleUrl);
  return { artifact, lib, model: lib.buildReportNarrativePageModel(artifact) };
}

test("a second report shows the change since the first, and says what it is measured against", async () => {
  const { model } = await load("second_month");

  assert.equal(model.glance.growthLabel, "+5.5%");
  assert.equal(model.glance.growthCaption, "since 15 Nov 2026");
  assert.equal(model.glance.sinceLastReportNote, "Revenue is up 5.5% since your 15 Nov 2026 report ($7,912 then).");
  // Growth is still out of the score, with the backend's reason and no promise about the next upload.
  assert.equal(
    model.health.notMeasuredNote,
    "Not measured, and not counted in the score: Growth (needs reports three months apart); Consistency (this upload has no month-by-month revenue).",
  );
});

test("month-over-month is labelled as that when the report has months to compare", async () => {
  const { model } = await load("history");

  assert.equal(model.glance.growthLabel, "+5.8%");
  assert.equal(model.glance.growthCaption, "vs prior month");
  assert.equal(model.glance.sinceLastReportNote, null);
  assert.deepEqual(model.narrative.actions.map((action) => action.title), ["Put your next growth effort into Patreon."]);
});

test("a first report has nothing to compare with and says so", async () => {
  const { model } = await load("boundary");

  assert.equal(model.glance.growthLabel, "Not measured yet");
  assert.equal(model.glance.growthCaption, null);
  // Exports from either side of a month boundary: both platforms are in, and the page can say which export is which.
  assert.equal(model.glance.largestPlatformLabel, "62% Patreon");
  assert.equal(
    model.glance.sourceDatesNote,
    "Patreon figures are from your Nov 2026 export; Substack figures are from your Dec 2026 export.",
  );
});

test("a report with no revenue has no score, no largest platform and a reason", async () => {
  const { model } = await load("no_revenue");

  assert.equal(model.health, null);
  assert.equal(model.healthNotScoredReason, "No revenue was found in this upload, so Business Health is not scored.");
  assert.equal(model.glance.hasRevenue, false);
  assert.equal(model.glance.largestPlatformLabel, null);
  assert.equal(model.narrative.headline, "This report shows 404 paying members on YouTube, but no revenue figures.");
});

test("an older report without the new fields still reads the way it did", async () => {
  const artifact = JSON.parse(await readFile(path.resolve("tests/fixtures/report_narrative_production_replay.json"), "utf8"));
  const lib = await import(moduleUrl);
  const model = lib.buildReportNarrativePageModel(artifact);

  assert.equal(model.glance.growthLabel, "Not measured yet");
  assert.equal(model.glance.sourceDatesNote, null);
  assert.equal(model.healthNotScoredReason, null);
  // No backend note on that report: the parts are named, and nothing is promised.
  assert.equal(model.health.notMeasuredNote, "Not measured, and not counted in the score: Growth, Consistency.");
});

import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// The artifact below is what the backend builds from the exact production rows
// of report 25ac67ef (creator_optimizer tests/test_production_replay.py), served
// the way /v1/reports/{id}/artifact.json serves it. It is the contract between
// the two repositories: regenerate it from the backend, never edit it by hand.
const fixturePath = path.resolve("tests/fixtures/report_narrative_production_replay.json");
const moduleUrl = pathToFileURL(path.resolve("src/lib/report/report-narrative.ts")).href;

async function load() {
  const artifact = JSON.parse(await readFile(fixturePath, "utf8"));
  const lib = await import(moduleUrl);
  return { artifact, lib };
}

test("the narrative is read whole: headline, three paragraphs, key points, findings, opportunities, actions", async () => {
  const { artifact, lib } = await load();
  const narrative = lib.readReportNarrative(artifact);

  assert.equal(narrative.headline, "You earn $8,344 a month from 832 paid subscribers across Patreon and Substack.");
  assert.equal(narrative.summary.length, 3);
  assert.equal(narrative.keyPoints.length, 3);
  assert.deepEqual(
    narrative.findings.map((finding) => finding.title),
    [
      "62% of your income comes from Patreon.",
      "Patreon loses 8.6% of its paying members a month.",
      "26 of your 41 declined patrons are in the Supporter tier.",
      "The Pro tier brings in $1,700 a month from 68 members.",
    ],
  );
  assert.equal(narrative.opportunities.length, 1);
  assert.match(narrative.actions[0].title, /declined patron list/);
  assert.equal(narrative.actions.at(-1).title, "Upload a fresh export next month.");
  // Locally the backend has no model key, and the status says so.
  assert.equal(narrative.status, "fallback");
});

test("a report from before the narrative existed has none, so the page renders it as before", async () => {
  const { artifact, lib } = await load();
  const older = structuredClone(artifact);
  delete older.report.report_narrative;

  assert.equal(lib.readReportNarrative(older), null);
  assert.equal(lib.buildReportNarrativePageModel(older), null);
  assert.equal(lib.readReportNarrative(null), null);
  assert.equal(lib.readReportNarrative({ report: { report_narrative: { headline: "", summary: [] } } }), null);
  assert.equal(lib.readReportNarrative({ report: { report_narrative: { headline: "x", summary: "not a list" } } }), null);
});

test("the artifact is read with or without the report wrapper", async () => {
  const { artifact, lib } = await load();

  assert.equal(lib.readReportNarrative(artifact.report).headline, lib.readReportNarrative(artifact).headline);
});

test("malformed entries are dropped, never rendered as empty cards", async () => {
  const { lib } = await load();
  const narrative = lib.readReportNarrative({
    report_narrative: {
      headline: "Headline",
      summary: ["One", "", 7, "Two"],
      findings: [{ title: "Kept", detail: "d" }, { detail: "no title" }, "text", null],
      actions: [{ title: "  " }, { title: "Do this", timeframe: "This week" }],
      opportunities: "none",
    },
  });

  assert.deepEqual(narrative.summary, ["One", "Two"]);
  assert.deepEqual(narrative.findings.map((finding) => finding.title), ["Kept"]);
  assert.deepEqual(narrative.actions.map((action) => [action.title, action.timeframe]), [["Do this", "This week"]]);
  assert.deepEqual(narrative.opportunities, []);
  assert.equal(narrative.status, "fallback");
});

test("business health is shown as a score with its measured components; the rest are named as not measured", async () => {
  const { artifact, lib } = await load();
  const health = lib.readBusinessHealth(artifact);

  assert.equal(health.scoreLabel, "70/100");
  assert.equal(health.bandLabel, "Solid");
  assert.equal(health.version, "bh-1");
  assert.deepEqual(
    health.measured.map((component) => [component.label, component.scoreLabel, component.valueLabel]),
    [
      ["Retention", "49/100", "8.6% of Patreon's paying members lost a month"],
      ["Platform balance", "69/100", "62% of income from Patreon"],
      ["Recurring income", "95/100", "100% of income is subscription-based"],
      ["Payer and tier balance", "90/100", "largest tier (Pro) brings in 33% of tier income"],
    ],
  );
  assert.deepEqual(health.notMeasured, ["Growth", "Consistency"]);
  assert.equal(lib.readBusinessHealth({ report: {} }), null);
});

test("the tier table comes from the export, largest income first", async () => {
  const { artifact, lib } = await load();
  const rows = lib.readTierRows(artifact);

  assert.deepEqual(rows.map((row) => row.tier), ["Pro", "Learner", "Supporter", "Inner Circle"]);
  assert.deepEqual(rows[2], {
    id: "tier-3",
    tier: "Supporter",
    members: "220",
    price: "$5/mo",
    monthlyRevenue: "$1,100",
    revenueShare: "21%",
    declined: "26",
    declinedShare: "63%",
  });
  assert.deepEqual(lib.readTierRows({ report: { sections: {} } }), []);
});

test("growth that was not measured is labelled not measured, never as a direction", async () => {
  const { artifact, lib } = await load();
  const glance = lib.readNarrativeGlance(artifact);

  assert.equal(glance.growthLabel, "Not measured yet");
  assert.equal(glance.largestPlatformLabel, "62% Patreon");

  const measured = structuredClone(artifact);
  measured.report.sections.revenue_snapshot.delta = -3.5;
  assert.equal(lib.readNarrativeGlance(measured).growthLabel, "-3.5%");
  measured.report.sections.revenue_snapshot.delta = 4.25;
  assert.equal(lib.readNarrativeGlance(measured).growthLabel, "+4.3%");
});

test("risk wording is the backend's: one label and one sentence per risk", async () => {
  const { artifact, lib } = await load();
  const model = lib.buildReportNarrativePageModel(artifact);

  assert.deepEqual(model.riskLabels, { churn: "moderate", platformConcentration: "low" });
  assert.equal(
    model.glance.churnRiskText,
    "Patreon loses 8.6% of its paying members a month, which is moderate: inside the typical 5-10% range.",
  );
  assert.match(model.glance.platformRiskText, /^Patreon brings in 62% of your income\. That is a low level of dependence/);
  assert.equal(/score/i.test(`${model.glance.churnRiskText} ${model.glance.platformRiskText}`), false);
});

test("platform names are proper names", async () => {
  const { lib } = await load();

  assert.deepEqual(
    ["patreon", "YOUTUBE", "tiktok", "substack", "instagram", "kofi", ""].map(lib.platformDisplayName),
    ["Patreon", "YouTube", "TikTok", "Substack", "Instagram", "Kofi", ""],
  );
});

test("the period label is the backend's, which says one month for one export", async () => {
  const { artifact, lib } = await load();

  assert.equal(lib.readNarrativeGlance(artifact).periodLabel, "Combined revenue this month — Patreon + Substack (Dec 2026)");
});

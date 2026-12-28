import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// Brand deals and other income, from the deals file to the page.
//
// The report artifact and the workspace response are the backend's own
// (creator_optimizer tests/test_additional_income.py builds the same report
// from tests/fixtures/release_personas/06_lena_church_sponsorship). Regenerate
// them from the backend; never edit them by hand.
const narrativeUrl = pathToFileURL(path.resolve("src/lib/report/report-narrative.ts")).href;
const workspaceUrl = pathToFileURL(path.resolve("src/lib/api/workspace.ts")).href;
const detectorUrl = pathToFileURL(path.resolve("src/lib/upload/platform-detector.ts")).href;

const json = async (file) => JSON.parse(await readFile(path.resolve(file), "utf8"));
const csvFile = (name, body) => new File([body], name, { type: "text/csv" });

test("the report's deals section is read as the backend states it", async () => {
  const { readAdditionalIncome, buildReportNarrativePageModel } = await import(narrativeUrl);
  const artifact = await json("tests/fixtures/report_scenarios/brand_deals.json");

  const deals = readAdditionalIncome(artifact);
  assert.equal(deals.windowLabel, "Nov 2025 to Apr 2026");
  assert.equal(deals.hasIncomeInWindow, true);
  assert.equal(deals.monthlyAverageLabel, "$1,317");
  assert.deepEqual(deals.rows, [
    { label: "Total, Nov 2025 to Apr 2026", value: "$7,900" },
    { label: "Months with a payment", value: "6 of 6" },
    { label: "From NutritionPro", value: "$3,700" },
    { label: "From FitTrack App", value: "$2,250" },
    { label: "From LumeBody Skincare", value: "$1,200" },
  ]);
  assert.equal(deals.pipelineNote, "$3,600 is booked and not yet paid. It is not counted above.");
  assert.equal(deals.staleNote, null);
  assert.deepEqual(buildReportNarrativePageModel(artifact).additionalIncome, deals);
});

test("a deals file with nothing in the last six months says so and shows no figures", async () => {
  const { readAdditionalIncome } = await import(narrativeUrl);
  const artifact = await json("tests/fixtures/report_scenarios/brand_deals.json");
  artifact.report.additional_income = {
    ...artifact.report.additional_income,
    window_label: "Jul 2026 to Dec 2026",
    window_total: 0,
    monthly_average: 0,
    months_with_income: 0,
    top_brands: [],
    pipeline_total: 0,
  };

  const deals = readAdditionalIncome(artifact);
  assert.equal(deals.hasIncomeInWindow, false);
  assert.deepEqual(deals.rows, []);
  assert.equal(deals.pipelineNote, null);
  assert.equal(deals.staleNote, "Your deals file shows no paid brand deals in the last six months. The latest was Apr 2026.");
});

test("a report without a deals file has no deals section", async () => {
  const { readAdditionalIncome, buildReportNarrativePageModel } = await import(narrativeUrl);
  const artifact = await json("tests/fixtures/report_scenarios/boundary.json");

  assert.equal(readAdditionalIncome(artifact), null);
  assert.equal(buildReportNarrativePageModel(artifact).additionalIncome, null);
});

test("the workspace says whether a deals file is uploaded, apart from the platform sources", async () => {
  const { normalizeWorkspaceDataSourcesResponse } = await import(workspaceUrl);
  const without = normalizeWorkspaceDataSourcesResponse(await json("tests/e2e/fixtures/upload_wizard/data_sources.json"));
  const withDeals = normalizeWorkspaceDataSourcesResponse(await json("tests/e2e/fixtures/upload_wizard/data_sources_with_deals.json"));

  assert.equal(without.additionalIncome, null);
  assert.deepEqual(withDeals.additionalIncome, {
    state: "ready",
    includedInNextReport: true,
    uploadId: "upl_deals_1",
    filename: "Sponsorship.csv",
    updatedAt: "2026-12-28T23:03:14",
  });
  // It is not a sixth platform.
  assert.deepEqual(withDeals.sources.map((source) => source.platform), ["patreon", "substack", "youtube", "instagram", "tiktok"]);
  assert.equal(withDeals.includedSourceCount, without.includedSourceCount);
  // A backend that does not send the field yet reads as "no deals file".
  assert.equal(normalizeWorkspaceDataSourcesResponse({ sources: [] }).additionalIncome, null);
});

test("the page recognises the deals template it serves, and only that", async () => {
  const { detectPlatformFromFile, DEALS_TEMPLATE_HEADERS, DEALS_TEMPLATE_HREF } = await import(detectorUrl);
  const template = await readFile(path.resolve(`public${DEALS_TEMPLATE_HREF}`), "utf8");

  const detected = await detectPlatformFromFile(csvFile("my-deals.csv", template));
  assert.equal(detected.platform, "other");
  assert.equal(detected.label, "Brand deals and other income");
  assert.equal(template.split(/\r?\n/)[0], DEALS_TEMPLATE_HEADERS.join(","));

  // The backend refuses this file with a column missing, added or moved, so none of those is offered for upload.
  const rows = template.split(/\r?\n/);
  const missing = [rows[0].replace(",notes", ""), ...rows.slice(1)].join("\n");
  const extra = [`${rows[0]},agency`, ...rows.slice(1)].join("\n");
  const moved = [rows[0].replace("month,campaign_id", "campaign_id,month"), ...rows.slice(1)].join("\n");
  for (const [name, body] of [["missing.csv", missing], ["extra.csv", extra], ["moved.csv", moved]]) {
    assert.equal((await detectPlatformFromFile(csvFile(name, body))).platform, null, name);
  }
});

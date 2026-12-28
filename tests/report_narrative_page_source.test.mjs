import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";

const pagePath = path.resolve("app/(app)/app/report/[id]/page.tsx");

test("the report page reads the backend's written report", async () => {
  const source = await readFile(pagePath, "utf8");

  assert.equal(source.includes("buildReportNarrativePageModel(state.artifactRaw)"), true);
  assert.equal(source.includes('data-testid="report-narrative-finding"'), true);
  assert.equal(source.includes('testId="report-business-health"'), true);
  assert.equal(source.includes('data-testid="report-tier-table"'), true);
});

test("with a narrative, the page's own composers are not called", async () => {
  const source = await readFile(pagePath, "utf8");

  // Each template composer sits behind the narrative check.
  assert.match(source, /const heroHeadline = narrative \? narrative\.headline :/);
  assert.match(source, /const heroSubline = narrative \? null :/);
  assert.match(source, /const opportunityCards: OpportunityCardModel\[\] = narrative\s*\? narrative\.opportunities\.map/);
  assert.match(source, /const actionPlan: ActionPlanItem\[\] = narrative\s*\? narrative\.actions\.map/);
  assert.match(source, /const heroNarrative = narrative\s*\? narrative\.summary/);
  // The section built from strings scraped out of the artifact is not shown beside a narrative.
  assert.match(source, /\{narrative \? null : \(\s*<DocumentSection\s*number=\{nextSectionNumber\(\)\}\s*title="Revenue concentration"/);
});

test("the page no longer claims the export had no tier detail", async () => {
  const source = await readFile(pagePath, "utf8");

  assert.equal(source.includes('?? "Tier-level detail was not included in this export."'), false);
});

test("business health sits between the revenue overview and the platform mix", async () => {
  const source = await readFile(pagePath, "utf8");
  const order = ['title="Revenue overview"', 'title="Business health"', 'title="Platform concentration"', 'title="Subscriber structure"'];

  for (let index = 0; index < order.length - 1; index += 1) {
    assert.equal(source.indexOf(order[index]) > -1 && source.indexOf(order[index]) < source.indexOf(order[index + 1]), true, order[index]);
  }
  // Numbers follow what is rendered; none is hard-coded.
  assert.equal(/<DocumentSection\s+number="\d+"/.test(source), false);
});

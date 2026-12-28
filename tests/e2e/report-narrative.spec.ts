import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { stubAuthenticatedSession, stubEntitlements, stubUnhandledApiRoutes } from "./test-helpers";

/**
 * The report page, rendered from the artifact the backend builds out of the
 * exact production rows of report 25ac67ef (see the fixture's note in
 * tests/report_narrative_model.test.mjs).
 *
 * On 2026-12-27 that report's live page said "Revenue trend is down" and
 * "Tier-level detail was not included in this export" when neither was true,
 * printed a risk score as a percentage, and showed none of the tier analysis.
 * This spec reads the page the way a customer does: by its text.
 */
const artifact = JSON.parse(
  readFileSync(path.resolve(__dirname, "../fixtures/report_narrative_production_replay.json"), "utf8"),
);

const REPORT_ID = "rep_narrative_replay";

test.describe("Report page shows the backend's written report", () => {
  test.beforeEach(async ({ page }) => {
    await stubAuthenticatedSession(page);
    await stubUnhandledApiRoutes(page);
    await stubEntitlements(page, "entitled");

    await page.route(`**/v1/reports/${REPORT_ID}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: REPORT_ID,
          title: "Combined Report — Dec 2026",
          status: "ready",
          created_at: "2026-12-28T01:01:50Z",
          platforms_included: ["patreon", "substack"],
          source_count: 2,
          artifact_json_url: `https://artifacts.test/${REPORT_ID}.json`,
          artifact_url: `/v1/reports/${REPORT_ID}/artifact`,
        }),
      });
    });
    await page.route(`https://artifacts.test/${REPORT_ID}.json`, async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(artifact) });
    });
  });

  test("a single-export report reads as one consistent, true report", async ({ page }) => {
    await page.goto(`/app/report/${REPORT_ID}`);
    const content = page.getByTestId("report-content");
    await expect(content).toBeVisible();
    await expect(page.getByTestId("report-key-findings")).toBeVisible();

    const text = (await content.innerText()).replace(/\u00a0/g, " ");
    if (process.env.REPORT_TEXT_DUMP) {
      writeFileSync(process.env.REPORT_TEXT_DUMP, text, "utf8");
    }

    // The headline and the whole summary, once each.
    const narrative = artifact.report.report_narrative;
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(narrative.headline);
    for (const paragraph of narrative.summary) {
      expect(text.split(paragraph).length - 1, `summary paragraph shown once: ${paragraph.slice(0, 40)}`).toBe(1);
    }
    await expect(page.getByTestId("report-key-points").locator("li")).toHaveCount(3);

    // Findings, opportunities and actions are the backend's.
    await expect(page.getByTestId("report-narrative-finding")).toHaveCount(narrative.findings.length);
    expect(text).toContain("26 of your 41 declined patrons are in the Supporter tier.");
    await expect(page.getByTestId("report-next-action-primary")).toContainText("declined patron list");

    // Business Health, with what was and was not measured.
    await expect(page.getByTestId("report-business-health-score")).toHaveText("70/100");
    await expect(page.getByTestId("report-business-health-component")).toHaveCount(4);
    await expect(page.getByTestId("report-business-health-not-measured")).toContainText("Growth, Consistency");

    // The tiers the export contains.
    await expect(page.getByTestId("report-tier-row")).toHaveCount(4);
    await expect(page.getByTestId("report-tier-row").nth(2)).toContainText("Supporter");
    await expect(page.getByTestId("report-tier-row").nth(2)).toContainText("26");

    // One wording per risk, from the backend.
    await expect(page.getByTestId("report-churn-risk")).toHaveText(
      "Patreon loses 8.6% of its paying members a month, which is moderate: inside the typical 5-10% range.",
    );
    await expect(page.getByTestId("report-platform-risk")).toContainText("Dependence on one platform: low");

    // What the page said on 2026-12-27 and must not say again.
    for (const banned of [
      "Revenue trend is down",
      "down -",
      "Tier-level detail was not included",
      "Stability index decreased",
      "Data Quality Status",
      "score 35/100",
      "risk score is",
      "41% medium",
      "% medium concentration risk",
      "Safe <20%",
      "still sets the floor",
      "Upload the next cycle before changing pricing",
      "This latest upload only covers part",
      "Most important next step: Upload",
      "entertainment creators",
      "EarnScore",
    ]) {
      expect(text, `page must not say: ${banned}`).not.toContain(banned);
    }
    // Nothing is shown as a direction that was not measured.
    const glance = await page.getByTestId("report-hero-at-a-glance").innerText();
    expect(glance).toContain("Not measured yet");
    expect(glance).toContain("62% Patreon");
    expect(glance).toContain("70/100");
    // Platform names are proper names wherever they are printed.
    expect(text).not.toMatch(/\b(patreon|substack)\b/);
    // Sections are numbered without gaps.
    const numbers = [...text.matchAll(/^(\d+)\. [A-Z]/gm)].map((match) => Number(match[1]));
    expect(numbers).toEqual(numbers.map((_, index) => index + 1));
  });

  test("a report from before the narrative still renders the way it did", async ({ page }) => {
    const older = structuredClone(artifact);
    delete older.report.report_narrative;
    delete older.report.business_health;
    delete older.report.risk_labels;
    await page.route(`https://artifacts.test/${REPORT_ID}.json`, async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(older) });
    });

    await page.goto(`/app/report/${REPORT_ID}`);

    await expect(page.getByTestId("report-content")).toBeVisible();
    await expect(page.getByTestId("report-key-findings")).toBeVisible();
    await expect(page.getByTestId("report-business-health")).toHaveCount(0);
    await expect(page.getByTestId("report-narrative-finding")).toHaveCount(0);
    await expect(page.getByTestId("report-revenue-concentration")).toBeVisible();
  });
});

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { stubAuthenticatedSession, stubEntitlements, stubUnhandledApiRoutes } from "./test-helpers";

/**
 * The report page for the cases a customer can create, read by its text.
 *
 * Every production report before 2026-12-28 was one creator's two exports,
 * uploaded the same day, so that was the only page anyone had read. These are
 * the others: a second report a month later, exports from either side of a
 * month boundary, a business with month-by-month history, audience sources
 * beside revenue sources, and an upload with no revenue in it. The artifacts
 * are what the backend serves for each (creator_optimizer
 * tests/test_report_scenarios.py builds the same reports).
 */
type Scenario = { title: string; platforms: string[] };

const SCENARIOS: Record<string, Scenario> = {
  second_month: { title: "Combined Report — Dec 2026", platforms: ["patreon", "substack"] },
  boundary: { title: "Combined Report — Dec 2026", platforms: ["patreon", "substack"] },
  history: { title: "Combined Report — Feb 2026", platforms: ["patreon", "substack"] },
  five_sources: { title: "Combined Report — Dec 2026", platforms: ["patreon", "substack", "youtube", "instagram", "tiktok"] },
  no_revenue: { title: "YouTube Report — Feb 2026", platforms: ["youtube"] },
  brand_deals: { title: "Patreon Report — Apr 2026", platforms: ["patreon"] },
};

async function openReport(page: Page, name: string): Promise<string> {
  const scenario = SCENARIOS[name];
  const reportId = `rep_scenario_${name}`;
  const artifact = JSON.parse(readFileSync(path.resolve(__dirname, `../fixtures/report_scenarios/${name}.json`), "utf8"));

  await stubAuthenticatedSession(page);
  await stubUnhandledApiRoutes(page);
  await stubEntitlements(page, "entitled");
  await page.route(`**/v1/reports/${reportId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: reportId,
        title: scenario.title,
        status: "ready",
        created_at: "2026-12-15T12:00:00Z",
        platforms_included: scenario.platforms,
        source_count: scenario.platforms.length,
        artifact_json_url: `https://artifacts.test/${reportId}.json`,
        artifact_url: `/v1/reports/${reportId}/artifact`,
      }),
    });
  });
  await page.route(`https://artifacts.test/${reportId}.json`, async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(artifact) });
  });

  await page.goto(`/app/report/${reportId}`);
  const content = page.getByTestId("report-content");
  await expect(content).toBeVisible();
  await expect(page.getByTestId("report-key-findings")).toBeVisible();
  const text = (await content.innerText()).replace(/\u00a0/g, " ");
  if (process.env.REPORT_TEXT_DUMP_DIR) {
    writeFileSync(path.join(process.env.REPORT_TEXT_DUMP_DIR, `${name}.txt`), text, "utf8");
  }
  return text;
}

// Never on any report page: internal scores, jargon, and promises the next upload does not keep.
function expectNoLeftovers(text: string) {
  for (const leftover of [
    "These need more than one month of data",
    "Upload next month's export to start one",
    "Churn Risk",
    "CREATOR SCORE",
    "Creator Score",
    "SOURCES USED",
    "ARPU",
    "undefined",
    "NaN",
  ]) {
    expect(text, leftover).not.toContain(leftover);
  }
}

test.describe("Report page for the cases a customer can create", () => {
  test("a second report says how the business changed since the first", async ({ page }) => {
    const text = await openReport(page, "second_month");

    const glance = (await page.getByTestId("report-hero-at-a-glance").innerText()).replace(/\s+/g, " ");
    expect(glance).toContain("GROWTH +5.5% since 15 Nov 2026");
    await expect(page.getByTestId("report-since-last-report")).toHaveText(
      "Revenue is up 5.5% since your 15 Nov 2026 report ($7,912 then).",
    );
    expect(text).toContain("That is 5.5% more than at your 15 Nov 2026 report ($7,912).");
    expect(text).toContain(
      "Not measured, and not counted in the score: Growth (needs reports three months apart); Consistency (this upload has no month-by-month revenue).",
    );
    expect(text).toContain("Your next report will show how revenue and subscribers changed since this one.");
    expect(text).not.toContain("Not measured yet");
    expectNoLeftovers(text);
  });

  test("exports from either side of a month boundary are one report, and it says which export is which", async ({ page }) => {
    const text = await openReport(page, "boundary");

    expect(text).toContain("You earn $8,344 a month from 832 paid subscribers across Patreon and Substack.");
    expect(text).toContain("Patreon figures are from your Nov 2026 export; Substack figures are from your Dec 2026 export.");
    expect(text).not.toContain("All of it comes from");
    const glance = (await page.getByTestId("report-hero-at-a-glance").innerText()).replace(/\s+/g, " ");
    expect(glance).toContain("LARGEST PLATFORM 62% Patreon");
    expect(glance).toContain("GROWTH Not measured yet");
    expectNoLeftovers(text);
  });

  test("a business with month-by-month history shows measured growth and always an action", async ({ page }) => {
    const text = await openReport(page, "history");

    const glance = (await page.getByTestId("report-hero-at-a-glance").innerText()).replace(/\s+/g, " ");
    expect(glance).toContain("GROWTH +5.8% vs prior month");
    expect(glance).toContain("BUSINESS HEALTH 83/100");
    // The lead-in is followed by an action. It used to be followed by nothing.
    const plan = (await page.getByTestId("report-what-to-do-next").innerText()).replace(/\s+/g, " ");
    expect(plan).toContain("If you do one thing next, do this: 1 Put your next growth effort into Patreon.");
    // No tier breakdown in a history file: the subscriber figures it has, named for a reader.
    const structure = (await page.getByTestId("report-subscriber-structure").innerText()).replace(/\s+/g, " ");
    expect(structure).toContain("Paid subscribers 901");
    expect(structure).toContain("Monthly churn, all platforms combined");
    expect(structure).toContain("Revenue per paying subscriber");
    expectNoLeftovers(text);
  });

  test("audience sources add their figures and no second score or one-month trend", async ({ page }) => {
    const text = await openReport(page, "five_sources");

    expect(text).toContain("You earn $1,125 a month from 103 paid subscribers on Patreon.");
    expect(text).toContain("Substack is included, but no revenue was found there.");
    const audience = (await page.getByTestId("report-audience-signals").innerText()).replace(/\s+/g, " ");
    expect(audience.toUpperCase()).toContain("VIDEO VIEWS 366.8K");
    expect(audience.toUpperCase()).toContain("REACH 18.6K");
    expect(audience).toContain("One period of TikTok data (Apr 2026): these are that period's totals. Changes need a second period.");
    // One score per report: Business Health. No audience 0-100 tiles beside it.
    await expect(page.getByTestId("report-audience-growth-tiles")).toHaveCount(0);
    expect(audience.toUpperCase()).not.toContain("VIDEO VIEWS TREND");
    expect(audience).not.toContain("/100");
    expect(text).not.toContain("2026-04");
    expectNoLeftovers(text);
  });

  test("brand deals are shown beside subscription income and never added to it", async ({ page }) => {
    const text = await openReport(page, "brand_deals");

    // Subscription income is stated exactly as it is without a deals file.
    expect(text).toContain("You earn $1,405 a month from 145 paid subscribers on Patreon.");
    const glance = (await page.getByTestId("report-hero-at-a-glance").innerText()).replace(/\s+/g, " ");
    expect(glance).toContain("BUSINESS HEALTH 54/100");
    expect(text).toContain("Brand deals add an average of $1,317 a month over the last six months (Nov 2025 to Apr 2026).");
    expect(text).toContain("100% of your subscription income comes from Patreon.");

    const deals = (await page.getByTestId("report-additional-income").innerText()).replace(/\s+/g, " ");
    expect(deals).toContain("$1,317 a month on average, Nov 2025 to Apr 2026");
    expect(deals).toContain("Total, Nov 2025 to Apr 2026 $7,900");
    expect(deals).toContain("Months with a payment 6 of 6");
    expect(deals).toContain("From NutritionPro $3,700");
    expect(deals).toContain("$3,600 is booked and not yet paid. It is not counted above.");
    expect(deals).toContain("It is not part of the Business Health score.");
    await expect(page.getByTestId("report-business-health-not-measured")).toContainText(
      "Brand deals and other income are shown separately and are not part of this score.",
    );
    // A full report links to the tax worksheet worked out from it. The report itself says nothing about tax.
    const worksheetLink = page.getByTestId("report-tax-worksheet-link");
    await expect(worksheetLink).toContainText("It is an estimate for planning, not tax advice, and it does not say what you owe.");
    await expect(worksheetLink.getByRole("link", { name: "Open the tax worksheet" })).toHaveAttribute(
      "href",
      "/app/tax?report_id=rep_scenario_brand_deals",
    );
    // The two are never summed ($1,405 + $1,317), and the cancelled deal is nowhere.
    expect(text).not.toContain("$2,722");
    expect(text).not.toContain("WellnessApp");
    expectNoLeftovers(text);
  });

  test("a report without a deals file has no brand deals section", async ({ page }) => {
    await openReport(page, "boundary");
    await expect(page.getByTestId("report-additional-income")).toHaveCount(0);
  });

  test("an upload with no revenue is not shown as zero income", async ({ page }) => {
    const text = await openReport(page, "no_revenue");

    expect(text).toContain("This report shows 404 paying members on YouTube, but no revenue figures.");
    const glance = (await page.getByTestId("report-hero-at-a-glance").innerText()).replace(/\s+/g, " ");
    expect(glance).toContain("REVENUE None found");
    expect(glance).toContain("BUSINESS HEALTH Not scored");
    await expect(page.getByTestId("report-business-health")).toContainText(
      "No revenue was found in this upload, so Business Health is not scored.",
    );
    expect(text).not.toContain("You earn $0");
    expect(text).not.toContain("0/100");
    // No income, no Business Health: nothing to start a tax worksheet from.
    await expect(page.getByTestId("report-tax-worksheet-link")).toHaveCount(0);
    expectNoLeftovers(text);
  });
});

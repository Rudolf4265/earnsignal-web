import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { port } from "./server-config";

const artifactDir = path.resolve(__dirname, "../../artifacts/marketing-landing-polish");

async function screenshotPath(name: string) {
  await fs.mkdir(artifactDir, { recursive: true });
  return path.join(artifactDir, name);
}

// The app host sends visitors to the https marketing site, which no test server answers. localhost serves the same pages.
test.use({ baseURL: `http://localhost:${port}` });

test.describe("Marketing landing page", () => {
  test("homepage renders the refined diagnosis-first flow on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.goto("/");

    await expect(page.getByRole("heading", { name: /Know exactly what's driving your income/i })).toBeVisible();
    await expect(page.getByRole("link", { name: "Get My Free Preview" }).first()).toBeVisible();
    await expect(page.getByText("Sam is invented.").first()).toBeVisible();
    await expect(page.getByText("DIAGNOSIS, NOT DASHBOARD")).toBeAttached();
    await expect(page.getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/pricing");
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Privacy", exact: true })).toHaveAttribute("href", "/privacy");
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Data Use & Privacy" })).toHaveAttribute("href", "/data-privacy");

    await page.screenshot({ path: await screenshotPath("homepage-desktop-top.png"), fullPage: false });
  });

  test("homepage first sections remain usable on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/");

    await expect(page.getByRole("heading", { name: /Know exactly what's driving your income/i })).toBeVisible();
    await expect(page.getByRole("link", { name: "Get My Free Preview" }).first()).toBeVisible();
    const sample = page.getByRole("heading", { name: "What an EarnSigma report actually shows" });
    await sample.scrollIntoViewIfNeeded();
    await expect(sample).toBeVisible();
    await page.getByRole("button", { name: "Next Actions" }).click();
    // Nothing runs off the side of a phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    await page.screenshot({ path: await screenshotPath("homepage-mobile-top-sections.png"), fullPage: false });
  });

  test("sample report still renders current report terminology", async ({ page }) => {
    await page.goto("/sample-report");

    await expect(page.getByRole("heading", { name: "Sam Okafor" })).toBeVisible();
    await expect(page.getByTestId("sample-report-provenance")).toContainText("Sam is invented.");
    await expect(page.getByText("You earn an estimated $8,344 a month from 832 paid subscribers across Patreon and Substack.")).toBeVisible();
    for (const heading of ["The state of the business", "Action plan", "Key findings", "Business Health", "Patreon tiers"]) {
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }

    await page.screenshot({ path: await screenshotPath("sample-report-top.png"), fullPage: false });
  });
});

import { expect, test, type Page } from "@playwright/test";
import confirmedOnly from "./fixtures/tax_worksheet/confirmed_only.json";
import notSetUp from "./fixtures/tax_worksheet/not_set_up.json";
import ready from "./fixtures/tax_worksheet/ready.json";
import { stubAuthenticatedSession, stubEntitlements } from "./test-helpers";

/**
 * Tax worksheet for your accountant, in a real browser.
 *
 * The three API bodies are the backend's own responses for one creator
 * (creator_optimizer tests/test_tax_worksheet.py builds the same worksheet):
 * before setting up, after confirming they pay tax in the US, and after typing
 * expenses of 15% and an income-tax rate of 12%. The page prints them; it
 * works nothing out about tax.
 */
type Api = { saved: Array<Record<string, unknown>>; requested: string[]; deleted: number; state: "not_set_up" | "confirmed" | "ready" };

async function stubTaxApi(page: Page, options: { plan?: "paid" | "free" } = {}): Promise<Api> {
  const api: Api = { saved: [], requested: [], deleted: 0, state: "not_set_up" };
  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  const current = () => (api.state === "ready" ? ready : api.state === "confirmed" ? confirmedOnly : notSetUp);

  await stubAuthenticatedSession(page);
  await stubEntitlements(page, "entitled");
  await page.route("**/v1/**", async (route) => {
    const request = route.request();
    const url = request.url();
    if (url.includes("/v1/entitlements")) return route.fallback();
    if (!url.includes("/v1/tax/")) {
      return route.fulfill(json({ status: "error", code: "NOT_FOUND", message: "not found" }, 404));
    }
    api.requested.push(`${request.method()} ${url.split("/v1")[1]}`);
    if (options.plan === "free") {
      return route.fulfill(
        json({ status: "error", error: { code: "ENTITLEMENT_REQUIRED", message: "The tax worksheet comes with a Report or Pro plan." } }, 403),
      );
    }
    if (url.includes("/v1/tax/worksheet.pdf")) {
      return route.fulfill({
        status: 200,
        contentType: "application/pdf",
        headers: { "content-disposition": 'attachment; filename="EarnSigma-tax-worksheet-2026.pdf"' },
        body: "%PDF-1.4\n%%EOF\n",
      });
    }
    if (url.includes("/v1/tax/worksheet/inputs") && request.method() === "PUT") {
      const body = request.postDataJSON() as Record<string, unknown>;
      api.saved.push(body);
      api.state = body.income_tax_rate ? "ready" : "confirmed";
      return route.fulfill(json(current()));
    }
    if (url.includes("/v1/tax/worksheet/inputs") && request.method() === "DELETE") {
      api.deleted += 1;
      api.state = "not_set_up";
      return route.fulfill(json({ deleted: true, tax_year: 2026 }));
    }
    return route.fulfill(json(current()));
  });
  return api;
}

test.describe("Tax worksheet for your accountant", () => {
  test("nothing is worked out until the creator confirms they pay tax in the US", async ({ page }) => {
    const api = await stubTaxApi(page);
    await page.goto("/app/tax");

    await expect(page.getByRole("heading", { name: "Tax worksheet for your accountant", level: 1 })).toBeVisible();
    await expect(page.getByText("Estimated tax", { exact: true })).toBeVisible();
    await expect(page.getByTestId("tax-worksheet-disclaimer")).toContainText(
      "It is not tax advice, it has not been reviewed by a tax professional, and it is not a statement of what you owe.",
    );
    const setUp = page.getByTestId("tax-worksheet-not-set-up");
    await expect(setUp).toContainText("This worksheet is for creators who pay tax in the United States.");
    await expect(page.getByTestId("tax-worksheet-headline")).toHaveCount(0);
    // The old page's invented figures and its lock are gone.
    await expect(page.getByText(/Coming soon|Unlocks after your first report|\$8,240/)).toHaveCount(0);

    const start = page.getByRole("button", { name: "Work out my worksheet" });
    await expect(start).toBeDisabled();
    await page.getByLabel("I pay tax in the United States.").check();
    await start.click();

    // Only the confirmation is sent. No rate, no expenses: nothing is defaulted.
    await expect(page.getByTestId("tax-worksheet-headline")).toContainText("$2,599.14");
    expect(api.saved).toEqual([
      {
        us_taxpayer: true,
        expenses_amount: null,
        expenses_share: null,
        income_tax_rate: null,
        year_to_date_income: null,
        other_income_to_date: null,
        fill_unknown_months: false,
      },
    ]);
    await expect(page.getByTestId("tax-worksheet-headline")).toContainText("Estimated set-aside for 2026, self-employment tax only");
    await expect(page.getByTestId("tax-worksheet-row-income_tax")).toContainText("Not included: no rate chosen");
    await expect(page.getByTestId("tax-worksheet-row-expenses")).toContainText("Not entered");
  });

  test("the creator's own figures give the full worksheet, and 25% to 30% is held against them", async ({ page }) => {
    const api = await stubTaxApi(page);
    api.state = "confirmed";
    await page.goto("/app/tax");
    await expect(page.getByTestId("tax-worksheet-ready")).toBeVisible();

    // A figure that makes no sense stays on the page.
    await page.getByLabel("Income-tax rate, as a percentage of profit").fill("abc");
    await page.getByTestId("tax-worksheet-save").click();
    await expect(page.getByText("Enter a percentage from 0 to under 100.")).toBeVisible();
    expect(api.saved).toEqual([]);

    await page.getByLabel("A share of income").check();
    await page.getByLabel("Expenses, as a percentage of income").fill("15");
    await page.getByLabel("Income-tax rate, as a percentage of profit").fill("12");
    await page.getByTestId("tax-worksheet-save").click();

    await expect(page.getByTestId("tax-worksheet-headline")).toContainText("$4,085.55");
    // 15 and 12 are sent as shares. Sent as typed they would mean 1,500% and 1,200%.
    expect(api.saved).toEqual([
      {
        us_taxpayer: true,
        expenses_amount: null,
        expenses_share: "0.15",
        income_tax_rate: "0.12",
        year_to_date_income: null,
        other_income_to_date: null,
        fill_unknown_months: false,
      },
    ]);

    const text = (await page.getByTestId("tax-worksheet-ready").innerText()).replace(/\s+/g, " ");
    for (const expected of [
      "Estimated set-aside for 2026 $4,085.55 26.1% of an estimated profit of $15,635.75.",
      "Worked out on 28 Apr 2026 from your Apr 2026 report, for tax year 2026.",
      "Income so far in 2026",
      "There is no data for Jan to Mar 2026: counted as $0.",
      "Business expenses (15% of income, typed by you) $2,759.25",
      "Net earnings (92.35% of profit) $14,439.62",
      "Social Security part (12.4% of $14,439.62) $1,790.51",
      "Medicare part (2.9% of net earnings) $418.75",
      "Self-employment tax $2,209.26",
      "Income tax at the rate you chose (12% of profit) $1,876.29",
      "Does setting aside 25% to 30% cover it?",
      "Setting aside 25% of profit Short of your 12% by $176.61. $3,908.94 $1,699.68 10.9%",
      "Setting aside 30% of profit Covers your 12%, with $605.18 over. $4,690.73 $2,481.47 15.9%",
      "15 Jun 2026, for income from 1 Apr 2026 to 31 May 2026 (payment 2 of 4 for tax year 2026).",
      "This is not the payment due: your accountant works that out, and it can depend on last year's tax.",
      "Federal only. State and local tax are not included.",
    ]) {
      // Small labels are set in capitals by the stylesheet, so the comparison ignores case.
      expect(text.toLowerCase(), expected).toContain(expected.toLowerCase());
    }
    await expect(page.getByTestId("tax-worksheet-month")).toHaveCount(12);
    await expect(page.getByTestId("tax-worksheet-month").first().locator("td")).toHaveText([
      "Jan 2026",
      "$0.00",
      "No data",
      "$2,000.00",
      "$2,000.00",
    ]);
    // The saved figures are back in the form as typed.
    await expect(page.getByLabel("Expenses, as a percentage of income")).toHaveValue("15");
    await expect(page.getByLabel("Income-tax rate, as a percentage of profit")).toHaveValue("12");

    // Outside the disclaimer the page never tells a creator what they owe or must pay.
    const disclaimer = (await page.getByTestId("tax-worksheet-disclaimer").innerText()).replace(/\s+/g, " ");
    const rest = text.replace(disclaimer, "").toLowerCase();
    for (const phrase of ["you owe", "you must pay", "amount due", "tax bill"]) {
      expect(rest, phrase).not.toContain(phrase);
    }
    // Every tax figure links to the IRS or SSA page it came from.
    const links = await page.getByTestId("tax-worksheet-sources").getByRole("link").evaluateAll((nodes) => nodes.map((node) => (node as HTMLAnchorElement).href));
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((href) => href.startsWith("https://www.irs.gov/") || href.startsWith("https://www.ssa.gov/"))).toBe(true);
  });

  test("the PDF for the accountant downloads, and figures can be removed", async ({ page }) => {
    const api = await stubTaxApi(page);
    api.state = "ready";
    await page.goto("/app/tax?report_id=rep_abc");
    await expect(page.getByTestId("tax-worksheet-headline")).toContainText("$4,085.55");
    // The report the creator came from is the one the worksheet is worked out from.
    expect(api.requested[0]).toBe("GET /tax/worksheet?report_id=rep_abc");

    const download = page.waitForEvent("download");
    await page.getByTestId("tax-worksheet-download").click();
    expect((await download).suggestedFilename()).toBe("EarnSigma-tax-worksheet-2026.pdf");
    expect(api.requested).toContain("GET /tax/worksheet.pdf?report_id=rep_abc");

    await page.getByRole("button", { name: "Remove my figures" }).click();
    await expect(page.getByTestId("tax-worksheet-not-set-up")).toBeVisible();
    expect(api.deleted).toBe(1);
    await expect(page.getByTestId("tax-worksheet-headline")).toHaveCount(0);
  });

  test("on the free plan the page says which plans include it and shows no figures", async ({ page }) => {
    await stubTaxApi(page, { plan: "free" });
    await page.goto("/app/tax");

    const notice = page.getByTestId("tax-worksheet-not-on-plan");
    await expect(notice).toContainText("The tax worksheet comes with a Report or Pro plan");
    await expect(notice.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/app/billing");
    await expect(page.getByTestId("tax-worksheet-headline")).toHaveCount(0);
    await expect(page.getByTestId("tax-worksheet-form")).toHaveCount(0);
  });
});

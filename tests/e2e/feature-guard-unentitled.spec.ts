import { expect, test } from "@playwright/test";
import { assertNoGateLoading, stubAuthenticatedSession, stubEntitlements, stubUnhandledApiRoutes } from "./test-helpers";

test.describe("Feature guard unentitled regression", () => {
  test("without a plan the report list opens, for the free preview, and does not hang", async ({ page }) => {
    await stubAuthenticatedSession(page);
    await stubUnhandledApiRoutes(page);
    await stubEntitlements(page, "unentitled");

    await page.route("**/v1/reports", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], has_more: false, next_offset: null }),
      }),
    );
    await page.goto("/app/report");

    await expect(page).toHaveURL("/app/report");
    await assertNoGateLoading(page);
    await expect(page.getByRole("heading", { name: "No reports yet" })).toBeVisible();
  });
});

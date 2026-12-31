import { expect, test } from "@playwright/test";
import { chooseUploadFile, stubAuthenticatedSession, stubEntitlements, stubSourceManifest } from "./test-helpers";

test.describe("Upload CTA ready state", () => {
  test.beforeEach(async ({ page }) => {
    await stubAuthenticatedSession(page);
    await stubEntitlements(page, "entitled");
    await stubSourceManifest(page);
  });

  test("Upload & Validate is disabled by default and gains ready emphasis only when enabled", async ({ page }) => {
    await page.goto("/app/data");

    const uploadButton = page.getByRole("button", { name: "Upload & Validate" });
    await expect(uploadButton).toBeDisabled();
    await expect(uploadButton).not.toHaveClass(/shadow-\[0_0_0_3px_rgba\(16,185,129,0\.18\)\]/);

    await chooseUploadFile(page);

    await expect(uploadButton).toBeEnabled();
    await expect(uploadButton).toHaveClass(/shadow-\[0_0_0_3px_rgba\(16,185,129,0\.18\)\]/);
  });
});

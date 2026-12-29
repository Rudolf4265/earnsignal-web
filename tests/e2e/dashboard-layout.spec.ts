import { expect, test, type Page } from "@playwright/test";
import { stubAuthenticatedSession, stubEntitlements, stubUnhandledApiRoutes } from "./test-helpers";

async function wait(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

const nextMove = (page: Page) => page.getByTestId("dashboard-next-move-section");

async function expectNextMoveLocked(page: Page) {
  await expect(nextMove(page)).toContainText("Unlock your personalised next-best-move by generating a report.");
  await expect(nextMove(page).getByRole("link", { name: "Get a report" })).toBeVisible();
}

async function stubDashboardDataWithRecommendations(
  page: Page,
  options?: {
    reportId?: string;
    recommendedActions?: string[];
    summary?: string;
  },
) {
  const reportId = options?.reportId ?? "rep_dashboard_actions";
  const recommendedActions = options?.recommendedActions ?? ["Review churn trends by cohort and prioritize one retention experiment this week."];
  const summary = options?.summary ?? "Trend remains healthy with manageable variance.";

  await page.route("**/v1/uploads/latest/status", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        upload_id: `upl_${reportId}`,
        status: "ready",
        report_id: reportId,
        updated_at: "2026-03-08T10:00:00Z",
      }),
    });
  });

  await page.route("**/v1/reports", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            report_id: reportId,
            status: "ready",
            created_at: "2026-03-08T10:00:00Z",
            artifact_url: `/v1/reports/${reportId}/artifact`,
          },
        ],
        has_more: false,
        next_offset: null,
      }),
    });
  });

  await page.route(`**/v1/reports/${reportId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: reportId,
        title: "Dashboard Layout Report",
        status: "ready",
        summary,
        created_at: "2026-03-08T10:00:00Z",
        key_signals: ["Retention quality remains high."],
        recommended_actions: recommendedActions,
        metrics: {
          net_revenue: 215000,
          subscribers: 12150,
          stability_index: 88,
          churn_velocity: 12,
        },
      }),
    });
  });
}

test.describe("Dashboard layout redesign", () => {
  test.beforeEach(async ({ page }) => {
    await stubAuthenticatedSession(page);
    await stubUnhandledApiRoutes(page);
    await stubEntitlements(page, "entitled");
  });

  test("renders its four strips in order, with the figures of the latest report", async ({ page }) => {
    await page.route("**/v1/uploads/latest/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          upload_id: "upl_dashboard_layout",
          status: "ready",
          report_id: "rep_dashboard_layout",
          updated_at: "2026-03-08T10:00:00Z",
        }),
      });
    });

    await page.route("**/v1/reports", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              report_id: "rep_dashboard_layout",
              status: "ready",
              created_at: "2026-03-08T10:00:00Z",
              artifact_url: "/v1/reports/rep_dashboard_layout/artifact",
            },
          ],
          has_more: false,
          next_offset: null,
        }),
      });
    });

    await page.route("**/v1/reports/rep_dashboard_layout", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "rep_dashboard_layout",
          title: "Dashboard Layout Report",
          status: "ready",
          summary: "Trend remains healthy with manageable variance.",
          created_at: "2026-03-08T10:00:00Z",
          key_signals: ["Retention quality remains high."],
          recommended_actions: ["Increase lifecycle messaging for annual plans."],
          metrics: {
            net_revenue: 215000,
            subscribers: 12150,
            stability_index: 88,
            churn_velocity: 12,
          },
        }),
      });
    });

    await page.goto("/app/dashboard");
    await expect(page.getByTestId("dashboard-kpi-revenue")).toContainText("Net Revenue");
    await expect(page.getByTestId("dashboard-kpi-revenue")).toContainText("$215,000");
    await expect(page.getByTestId("dashboard-kpi-subscribers")).toContainText("Paid Subscribers");
    await expect(page.getByTestId("dashboard-kpi-subscribers")).toContainText("12,150");
    await expect(page.getByTestId("dashboard-whats-happening")).toContainText("Trend remains healthy with manageable variance.");
    await expect(page.getByTestId("dashboard-next-move-section")).toContainText("Increase lifecycle messaging for annual plans.");
    await expect(page.getByText("Stability Index")).toHaveCount(0);
    await expect(page.getByText("Churn Velocity")).toHaveCount(0);

    const sections = ["dashboard-kpi-strip", "dashboard-whats-happening", "dashboard-section-revenue-trend", "dashboard-next-move-section"];
    const shown = await page
      .locator(sections.map((id) => `[data-testid="${id}"]`).join(", "))
      .evaluateAll((elements) => elements.map((element) => element.getAttribute("data-testid")));
    expect(shown).toEqual(sections);
  });

  test("keeps loading and empty states after layout changes", async ({ page }) => {
    await page.route("**/v1/uploads/latest/status", async (route) => {
      await route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({
          status: "error",
          code: "UPLOAD_NOT_FOUND",
          message: "Upload not found",
        }),
      });
    });

    await page.route("**/v1/reports", async (route) => {
      await wait(1_000);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [],
          has_more: false,
          next_offset: null,
        }),
      });
    });

    await page.goto("/app/dashboard");
    await expect(page.getByText("Loading your latest dashboard snapshot.")).toBeVisible();
    await expect(page.getByText("Run a report to unlock your latest dashboard snapshot.")).toBeVisible();
    await expect(page.getByTestId("dashboard-onboarding-section")).toBeVisible();
    // No report means no figure, not a zero.
    await expect(page.getByTestId("dashboard-kpi-revenue")).toContainText("—");
    await expect(page.getByTestId("dashboard-kpi-subscribers")).toContainText("—");
  });

  test("keeps dashboard refresh error banner behavior", async ({ page }) => {
    await page.route("**/v1/uploads/latest/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          upload_id: "upl_dashboard_error",
          status: "ready",
          report_id: "rep_dashboard_error",
        }),
      });
    });

    await page.route("**/v1/reports", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              report_id: "rep_dashboard_error",
              status: "ready",
              created_at: "2026-03-08T10:00:00Z",
              artifact_url: "/v1/reports/rep_dashboard_error/artifact",
            },
          ],
          has_more: false,
          next_offset: null,
        }),
      });
    });

    await page.route("**/v1/reports/rep_dashboard_error", async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          status: "error",
          code: "REPORT_DETAIL_FAILED",
          message: "Unable to load dashboard report detail.",
          request_id: "req_dashboard_error_001",
        }),
      });
    });

    await page.goto("/app/dashboard");
    await expect(page.getByText("Data refresh failed")).toBeVisible();
    await expect(page.getByText("Unable to load dashboard report detail.")).toBeVisible();
  });

  test("shows a Pro creator the one most important action", async ({ page }) => {
    const proRecommendations = [
      "Scale annual plan conversion from trial cohort insights.",
      "Tighten churn win-back automations for at-risk subscriber segments.",
      "This third recommendation should not render.",
    ];

    await page.unroute("**/v1/entitlements");
    await page.route("**/v1/entitlements", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          effective_plan_tier: "plan_b",
          entitlement_source: "stripe",
          access_granted: true,
          access_reason_code: "ACTIVE_SUBSCRIPTION",
          billing_required: false,
          plan: "plan_b",
          plan_tier: "plan_b",
          status: "active",
          entitled: true,
          features: {
            app: true,
            upload: true,
            report: true,
          },
        }),
      });
    });

    await stubDashboardDataWithRecommendations(page, {
      reportId: "rep_dashboard_pro",
      recommendedActions: proRecommendations,
    });

    await page.goto("/app/dashboard");
    await expect(nextMove(page)).toContainText(proRecommendations[0]);
    await expect(page.getByText(proRecommendations[1])).toHaveCount(0);
    await expect(page.getByText(proRecommendations[2])).toHaveCount(0);
    await expect(nextMove(page).getByRole("link", { name: "Get a report" })).toHaveCount(0);
  });

  test("renders locked upsell state for Basic users", async ({ page }) => {
    const recommendationThatMustStayHidden = "BASIC_LEAK_CHECK_001: Never expose this recommendation in locked mode.";

    await page.unroute("**/v1/entitlements");
    await stubEntitlements(page, "unentitled");
    await stubDashboardDataWithRecommendations(page, {
      reportId: "rep_dashboard_basic",
      recommendedActions: [recommendationThatMustStayHidden],
    });

    await page.goto("/app/dashboard");
    await expectNextMoveLocked(page);
    await expect(page.getByText(recommendationThatMustStayHidden)).toHaveCount(0);
  });

  test("keeps recommendation content hidden while entitlements are unresolved", async ({ page }) => {
    const delayedRecommendation = "LOADING_LEAK_CHECK_001: Do not render before entitlement resolution.";
    let resolved = false;

    await page.unroute("**/v1/entitlements");
    await page.route("**/v1/entitlements", async (route) => {
      await wait(5_000);
      resolved = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          effective_plan_tier: "plan_b",
          entitlement_source: "stripe",
          access_granted: true,
          access_reason_code: "ACTIVE_SUBSCRIPTION",
          billing_required: false,
          plan: "plan_b",
          plan_tier: "plan_b",
          status: "active",
          entitled: true,
          features: {
            app: true,
            upload: true,
            report: true,
          },
        }),
      });
    });

    await stubDashboardDataWithRecommendations(page, {
      reportId: "rep_dashboard_loading",
      recommendedActions: [delayedRecommendation],
    });

    await page.goto("/app/dashboard");
    await wait(250);
    expect(resolved).toBe(false);
    await expect(page.getByText(delayedRecommendation)).toHaveCount(0);

    await expect(nextMove(page)).toContainText(delayedRecommendation);
    expect(resolved).toBe(true);
  });

  test("does not include recommendation body text in Basic-user rendered html", async ({ page }) => {
    const basicRecommendationToken = "BASIC_RENDERED_HTML_TOKEN_001";

    await page.unroute("**/v1/entitlements");
    await stubEntitlements(page, "unentitled");
    await stubDashboardDataWithRecommendations(page, {
      reportId: "rep_dashboard_basic_html",
      recommendedActions: [basicRecommendationToken],
    });

    await page.goto("/app/dashboard");
    await expectNextMoveLocked(page);

    const html = await page.content();
    expect(html.includes(basicRecommendationToken)).toBe(false);
  });

  test("grant and revoke transitions update dashboard premium cards after page refresh", async ({ page }) => {
    const premiumRecommendation = "GRANT_REVOKE_RECOMMENDATION_TOKEN_001";
    let granted = false;

    await page.unroute("**/v1/entitlements");
    await page.route("**/v1/entitlements", async (route) => {
      const payload = granted
        ? {
            effective_plan_tier: "pro",
            entitlement_source: "admin_override",
            access_granted: true,
            access_reason_code: "ADMIN_OVERRIDE",
            billing_required: false,
            can_upload: true,
            can_generate_report: true,
            can_view_reports: true,
            can_download_pdf: true,
            can_access_dashboard: true,
          }
        : {
            effective_plan_tier: "none",
            entitlement_source: "none",
            access_granted: false,
            access_reason_code: "ENTITLEMENT_REQUIRED",
            billing_required: true,
            can_upload: true,
            can_generate_report: false,
            can_view_reports: true,
            can_download_pdf: false,
            can_access_dashboard: true,
          };

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await stubDashboardDataWithRecommendations(page, {
      reportId: "rep_dashboard_grant_revoke",
      recommendedActions: [premiumRecommendation],
    });

    await page.goto("/app/dashboard");
    await expectNextMoveLocked(page);
    await expect(page.getByText(premiumRecommendation)).toHaveCount(0);

    granted = true;
    await page.reload();
    await expect(nextMove(page)).toContainText(premiumRecommendation);

    granted = false;
    await page.reload();
    await expectNextMoveLocked(page);
    await expect(page.getByText(premiumRecommendation)).toHaveCount(0);
  });
});

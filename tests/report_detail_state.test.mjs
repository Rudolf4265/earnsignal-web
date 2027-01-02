import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const clientModuleUrl = pathToFileURL(path.resolve("src/lib/api/client.ts")).href;
const reportStateModuleUrl = pathToFileURL(path.resolve("src/lib/report/detail-state.ts")).href;
const normalizeModuleUrl = pathToFileURL(path.resolve("src/lib/report/normalize-report-detail.ts")).href;

async function loadModules(seed = Date.now()) {
  const [{ ApiError }, reportState, normalize] = await Promise.all([
    import(`${clientModuleUrl}?t=${seed}`),
    import(`${reportStateModuleUrl}?t=${seed}`),
    import(`${normalizeModuleUrl}?t=${seed}`),
  ]);

  return { ApiError, ...reportState, ...normalize };
}

test("report detail success normalization", async () => {
  const { normalizeReportDetail } = await loadModules(Date.now() + 1);
  const result = normalizeReportDetail("rep_123", {
    id: "rep_123",
    title: "Revenue Trends",
    status: "ready",
    summary: "MRR is up 12% month-over-month.",
    created_at: "2026-02-10T12:00:00Z",
  });

  assert.equal(result.id, "rep_123");
  assert.equal(result.title, "Creator Report — Feb 2026");
  assert.equal(result.status, "ready");
  assert.equal(result.summary, "MRR is up 12% month-over-month.");
  assert.equal(result.createdAt, "2026-02-10T12:00:00Z");
  assert.equal(result.artifactUrl, null);
  assert.equal(result.pdfUrl, null);
  assert.deepEqual(result.keySignals, []);
  assert.deepEqual(result.recommendedActions, []);
  assert.deepEqual(result.platformsIncluded, []);
  assert.equal(result.sourceCount, null);
  assert.equal(result.reportKind, "unknown");
  assert.deepEqual(result.metrics, {
    netRevenue: null,
    subscribers: null,
    stabilityIndex: null,
    churnVelocity: null,
    coverageMonths: null,
    platformsConnected: null,
  });
});

test("report detail normalization supports nested payloads and pdf artifacts", async () => {
  const { normalizeReportDetail } = await loadModules(Date.now() + 11);
  const result = normalizeReportDetail("rep_nested", {
    id: "rep_nested",
    report_body: {
      executive_summary: {
        headline: "Creator revenue briefing",
        kpis: { net_revenue: 1550, subscribers: 240 },
        insights: ["Upward trend detected", "High platform dependence"],
        top_90_day_actions: ["Diversify acquisition channels"],
      },
      risk_summary: {
        stability_index: 66,
        components: { churn: 72 },
      },
      coverage: { months: 6 },
      platforms: ["patreon", "shopify"],
    },
    files: [{ type: "pdf", url: "https://cdn.example.test/reports/rep_nested.pdf" }],
  });

  assert.equal(result.summary, "Creator revenue briefing");
  assert.equal(result.title, "Combined Report — Patreon + Shopify");
  assert.equal(result.artifactUrl, "https://cdn.example.test/reports/rep_nested.pdf");
  assert.equal(result.pdfUrl, "https://cdn.example.test/reports/rep_nested.pdf");
  assert.deepEqual(result.keySignals, ["Upward trend detected", "High platform dependence"]);
  assert.deepEqual(result.recommendedActions, ["Diversify acquisition channels"]);
  assert.deepEqual(result.platformsIncluded, ["Patreon", "Shopify"]);
  assert.equal(result.sourceCount, 2);
  assert.equal(result.reportKind, "combined");
  assert.deepEqual(result.metrics, {
    netRevenue: 1550,
    subscribers: 240,
    stabilityIndex: 66,
    churnVelocity: 72,
    coverageMonths: 6,
    platformsConnected: 2,
  });
});

test("report detail normalization supports report wrapper aliases", async () => {
  const { normalizeReportDetail } = await loadModules(Date.now() + 13);
  const result = normalizeReportDetail("rep_wrapped", {
    report: {
      summary: "Wrapped summary from report payload.",
      key_signals: ["Revenue momentum remains positive"],
      recommended_actions: ["Rebalance channel spend toward retained cohorts"],
      metrics: {
        net_revenue: "4800",
        subscribers: "530",
        stability_index: "93",
        churn_velocity: "4",
      },
      trend_preview: {
        coverage_months: "10",
        platforms_connected: "3",
      },
    },
  });

  assert.equal(result.id, "rep_wrapped");
  assert.equal(result.summary, "Wrapped summary from report payload.");
  assert.equal(result.title, "Combined Report — 3 Sources");
  assert.deepEqual(result.keySignals, ["Revenue momentum remains positive"]);
  assert.deepEqual(result.recommendedActions, ["Rebalance channel spend toward retained cohorts"]);
  assert.deepEqual(result.platformsIncluded, []);
  assert.equal(result.sourceCount, 3);
  assert.equal(result.reportKind, "combined");
  assert.deepEqual(result.metrics, {
    netRevenue: 4800,
    subscribers: 530,
    stabilityIndex: 93,
    churnVelocity: 4,
    coverageMonths: 10,
    platformsConnected: 3,
  });
  assert.equal(result.diagnosis, null);
  assert.equal(result.whatChanged, null);
});

test("report detail normalization supports report trend preview aliases", async () => {
  const { normalizeReportDetail } = await loadModules(Date.now() + 14);
  const result = normalizeReportDetail("rep_trend", {
    report: {
      trend_preview: {
        summary: "Trend preview summary from wrapped payload.",
        key_signals: ["Subscriber growth is stabilizing"],
        recommended_actions: ["Test annual plan discount sensitivity"],
        metrics: {
          net_revenue: 3200,
          stability_index: 81,
          subscribers: 410,
          churn_velocity: 6,
        },
        coverage_months: 8,
        platforms: ["patreon", "substack"],
      },
    },
  });

  assert.equal(result.summary, "Trend preview summary from wrapped payload.");
  assert.equal(result.title, "Combined Report — Patreon + Substack");
  assert.deepEqual(result.keySignals, ["Subscriber growth is stabilizing"]);
  assert.deepEqual(result.recommendedActions, ["Test annual plan discount sensitivity"]);
  assert.deepEqual(result.platformsIncluded, ["Patreon", "Substack"]);
  assert.equal(result.sourceCount, 2);
  assert.equal(result.reportKind, "combined");
  assert.deepEqual(result.metrics, {
    netRevenue: 3200,
    subscribers: 410,
    stabilityIndex: 81,
    churnVelocity: 6,
    coverageMonths: 8,
    platformsConnected: 2,
  });
  assert.equal(result.diagnosis, null);
  assert.equal(result.whatChanged, null);
});

test("report detail normalization carries typed diagnosis and comparison from the canonical detail payload", async () => {
  const { normalizeReportDetail } = await loadModules(Date.now() + 15);
  const result = normalizeReportDetail("rep_diag_detail", {
    report: {
      diagnosis: {
        diagnosisType: "churn_pressure",
        summaryText: "Current profile looks more churn-limited based on the latest typed report evidence.",
      },
      whatChanged: {
        comparisonAvailable: true,
        priorReportId: "rep_diag_detail_prev",
        watchNext: [
          {
            category: "revenue",
            metric: "latest_net_revenue",
            changeType: "watch",
            direction: "down",
            materiality: "medium",
            summaryText: "Revenue softened and should be watched next cycle.",
          },
        ],
      },
    },
  });

  assert.equal(result.diagnosis?.diagnosisType, "churn_pressure");
  assert.equal(result.diagnosis?.summaryText, "Current profile looks more churn-limited based on the latest typed report evidence.");
  assert.equal(result.whatChanged?.comparisonAvailable, true);
  assert.equal(result.whatChanged?.priorReportId, "rep_diag_detail_prev");
  assert.equal(result.whatChanged?.watchNext[0]?.summaryText, "Revenue softened and should be watched next cycle.");
});

test("report detail normalization keeps canonical route id when payload id is a sentinel", async () => {
  const { normalizeReportDetail } = await loadModules(Date.now() + 12);
  const result = normalizeReportDetail("rep_route_123", {
    id: "undefined",
    report_id: "null",
    title: "Route ID should win",
  });

  assert.equal(result.id, "rep_route_123");
  assert.equal(result.title, "Creator Report");
});

test("report detail normalization keeps deterministic source ordering from mixed platform inputs", async () => {
  const { normalizeReportDetail } = await loadModules(Date.now() + 16);
  const result = normalizeReportDetail("rep_single_source", {
    id: "rep_single_source",
    created_at: "2026-03-08T12:00:00Z",
    source_count: 1,
    platforms_included: ["youtube", "patreon", "youtube"],
  });

  assert.equal(result.title, "Combined Report — Patreon + YouTube · Mar 2026");
  assert.deepEqual(result.platformsIncluded, ["Patreon", "YouTube"]);
  assert.equal(result.sourceCount, 2);
  assert.equal(result.reportKind, "combined");
});

test("report detail normalization preserves canonical coverage and section trust fields", async () => {
  const { normalizeReportDetail } = await loadModules(Date.now() + 17);
  const result = normalizeReportDetail("rep_trust_001", {
    report: {
      summary: "Trust fields are present in the canonical report payload.",
      snapshot_coverage_note: "Current snapshot reflects the most recent month where all included sources have data.",
      report_has_business_metrics: false,
      section_strength: {
        subscriber_health: {
          level: "weak",
          reason: "Missing direct subscriber data in this workspace snapshot.",
        },
        platform_mix: {
          level: "medium",
          reason: "Cross-platform breadth is present, but business-metric depth is limited.",
        },
      },
    },
  });

  assert.equal(
    result.snapshotCoverageNote,
    "Current snapshot reflects the most recent month where all included sources have data.",
  );
  assert.equal(result.reportHasBusinessMetrics, false);
  assert.deepEqual(result.sectionStrength, [
    {
      id: "subscriber_health",
      label: "Subscriber health",
      level: "weak",
      reason: "Missing direct subscriber data in this workspace snapshot.",
    },
    {
      id: "platform_mix",
      label: "Platform mix",
      level: "medium",
      reason: "Cross-platform breadth is present, but business-metric depth is limited.",
    },
  ]);
});

test("report detail maps 404 to not_found", async () => {
  const { ApiError, getReportViewState } = await loadModules(Date.now() + 2);
  const error = new ApiError({ status: 404, code: "NOT_FOUND", message: "missing", operation: "report.fetch", path: "/v1/reports/1", method: "GET" });

  assert.equal(getReportViewState(error), "not_found");
});

test("report detail maps 403 FORBIDDEN to forbidden", async () => {
  const { ApiError, getReportViewState } = await loadModules(Date.now() + 3);
  const error = new ApiError({ status: 403, code: "FORBIDDEN", message: "denied", operation: "report.fetch", path: "/v1/reports/1", method: "GET" });

  assert.equal(getReportViewState(error), "forbidden");
});

test("report detail maps ENTITLEMENT_REQUIRED to entitlement_required", async () => {
  const { ApiError, getReportViewState } = await loadModules(Date.now() + 31);
  const error = new ApiError({
    status: 403,
    code: "ENTITLEMENT_REQUIRED",
    message: "Upgrade required",
    operation: "report.fetch",
    path: "/v1/reports/1",
    method: "GET",
    details: { access_reason_code: "ENTITLEMENT_REQUIRED", billing_required: true },
  });

  assert.equal(getReportViewState(error), "entitlement_required");
});

test("report detail maps 500 to server_error", async () => {
  const { ApiError, getReportViewState, getRequestId } = await loadModules(Date.now() + 4);
  const error = new ApiError({ status: 500, code: "INTERNAL", message: "boom", requestId: "req_500", operation: "report.fetch", path: "/v1/reports/1", method: "GET" });

  assert.equal(getReportViewState(error), "server_error");
  assert.equal(getRequestId(error), "req_500");
});

test("report detail maps 401 to session_expired", async () => {
  const { ApiError, getReportViewState } = await loadModules(Date.now() + 5);
  const error = new ApiError({ status: 401, code: "SESSION_EXPIRED", message: "expired", operation: "report.fetch", path: "/v1/reports/1", method: "GET" });

  assert.equal(getReportViewState(error), "session_expired");
});

test("normalizeReportDetail passes through months_present as monthsPresent when present", async () => {
  const { normalizeReportDetail } = await loadModules(Date.now() + 60);
  const result = normalizeReportDetail("rep_months_present", {
    id: "rep_months_present",
    status: "ready",
    months_present: ["2024-11", "2024-12", "2025-01", "2025-02", "2025-03"],
  });

  assert.deepEqual(result.monthsPresent, ["2024-11", "2024-12", "2025-01", "2025-02", "2025-03"]);
});

test("normalizeReportDetail sets monthsPresent to null when months_present is absent", async () => {
  const { normalizeReportDetail } = await loadModules(Date.now() + 61);
  const result = normalizeReportDetail("rep_no_months", {
    id: "rep_no_months",
    status: "ready",
  });

  assert.equal(result.monthsPresent, null);
});

test("a blocked report has its own state, and another 409 does not", async () => {
  const { ApiError, getReportViewState } = await loadModules(Date.now() + 70);
  const make = (code) => new ApiError({ status: 409, code, message: "blocked", operation: "report.fetch", path: "/v1/reports/1", method: "GET" });

  assert.equal(getReportViewState(make("REPORT_WITHHELD")), "withheld");
  assert.equal(getReportViewState(make("HTTP_409")), "server_error");
});

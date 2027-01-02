import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const reportsModuleUrl = pathToFileURL(path.resolve("src/lib/api/reports.ts")).href;

async function loadReportsModule(seed = Date.now()) {
  return import(`${reportsModuleUrl}?t=${seed}`);
}

test("fetchReportDetail rejects invalid report id before making a network request", async () => {
  const originalFetch = global.fetch;
  let fetchCalled = false;
  global.fetch = async () => {
    fetchCalled = true;
    throw new Error("network should not be called");
  };

  try {
    const { fetchReportDetail } = await loadReportsModule(Date.now() + 1);
    await assert.rejects(
      () => fetchReportDetail("undefined"),
      (error) => {
        assert.equal(error instanceof Error, true);
        assert.equal(error.message.includes("Report ID is unavailable"), true);
        return true;
      },
    );
    assert.equal(fetchCalled, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test("fetchReportDetail rejects undefined/nullish ids before making a network request", async () => {
  const originalFetch = global.fetch;
  let fetchCalled = false;
  global.fetch = async () => {
    fetchCalled = true;
    throw new Error("network should not be called");
  };

  try {
    const { fetchReportDetail } = await loadReportsModule(Date.now() + 11);
    await assert.rejects(() => fetchReportDetail(undefined), /Report ID is unavailable/);
    await assert.rejects(() => fetchReportDetail(null), /Report ID is unavailable/);
    await assert.rejects(() => fetchReportDetail(""), /Report ID is unavailable/);
    assert.equal(fetchCalled, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test("buildReportArtifactPdfUrl rejects invalid report id when artifact url is missing", async () => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
  const { buildReportArtifactPdfUrl } = await loadReportsModule(Date.now() + 2);

  assert.throws(
    () => buildReportArtifactPdfUrl({ reportId: "null", artifactUrl: null }),
    (error) => {
      assert.equal(error instanceof Error, true);
      assert.equal(error.message.includes("Report ID is unavailable"), true);
      return true;
    },
  );
});

test("getReportErrorMessage maps canonical ENTITLEMENT_REQUIRED to upgrade guidance", async () => {
  const clientModuleUrl = pathToFileURL(path.resolve("src/lib/api/client.ts")).href;
  const [{ ApiError }, { getReportErrorMessage }] = await Promise.all([
    import(`${clientModuleUrl}?t=${Date.now()}-api`),
    loadReportsModule(Date.now() + 3),
  ]);

  const error = new ApiError({
    status: 403,
    code: "ENTITLEMENT_REQUIRED",
    message: "Forbidden",
    operation: "report.artifact",
    path: "/v1/reports/rep_1/artifact",
    method: "GET",
    details: { access_reason_code: "ENTITLEMENT_REQUIRED", billing_required: true },
  });

  assert.equal(
    getReportErrorMessage(error),
    "This action requires Report or Pro access. Continue in Billing to upgrade or restore access.",
  );
});

test("getReportErrorMessage rewrites low-level pdf transport failures into user-friendly copy", async () => {
  const { getReportErrorMessage } = await loadReportsModule(Date.now() + 31);

  assert.equal(
    getReportErrorMessage(new Error("PDF endpoint returned non-PDF content (HTTP 200, content-type: text/html).")),
    "The report PDF is unavailable right now. Try again in a moment.",
  );
  assert.equal(
    getReportErrorMessage(new Error("PDF endpoint did not provide a valid content-length header.")),
    "The report PDF is unavailable right now. Try again in a moment.",
  );
  assert.equal(
    getReportErrorMessage(new Error("PDF request failed with status 502.")),
    "The report PDF is unavailable right now. Try again in a moment.",
  );
});

test("getReportErrorMessage keeps invalid report id failures readable for PDF actions", async () => {
  const { getReportErrorMessage } = await loadReportsModule(Date.now() + 32);

  assert.equal(getReportErrorMessage(new Error("Report ID is unavailable for report.artifact.")), "The report PDF is not available yet.");
});

test("createReportRun uses only the staged workspace run path and returns a canonical report id", async () => {
  const originalFetch = global.fetch;
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
  const requests = [];

  global.fetch = async (url, init = {}) => {
    requests.push({ url: String(url), method: init.method ?? "GET", body: init.body ?? null });
    return {
      ok: true,
      status: 200,
      headers: { get: (key) => (key === "content-type" ? "application/json" : null) },
      text: async () => JSON.stringify({ report_id: "rep_run_123" }),
    };
  };

  try {
    const { createReportRun } = await loadReportsModule(Date.now() + 4);
    const result = await createReportRun();

    assert.deepEqual(requests, [{ url: "https://api.example.test/v1/reports/run", method: "POST", body: null }]);
    assert.equal(result.reportId, "rep_run_123");
  } finally {
    global.fetch = originalFetch;
  }
});

test("createReportRun sends the window and the currency statement under the names the API reads", async () => {
  const originalFetch = global.fetch;
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
  const requests = [];

  global.fetch = async (url, init = {}) => {
    requests.push({ url: String(url), method: init.method ?? "GET", body: init.body ?? null });
    return {
      ok: true,
      status: 200,
      headers: { get: (key) => (key === "content-type" ? "application/json" : null) },
      text: async () => JSON.stringify({ report_id: "rep_run_window_123" }),
    };
  };

  try {
    const { createReportRun } = await loadReportsModule(Date.now() + 40);
    const result = await createReportRun({
      selectedPlatforms: ["patreon", "youtube"],
      analysisMonths: 3,
      confirmedCurrency: "USD",
    });

    assert.equal(result.reportId, "rep_run_window_123");
    assert.deepEqual(requests, [
      {
        url: "https://api.example.test/v1/reports/run",
        method: "POST",
        body: JSON.stringify({
          selected_platforms: ["patreon", "youtube"],
          analysis_months: 3,
          confirmed_currency: "USD",
        }),
      },
    ]);
  } finally {
    global.fetch = originalFetch;
  }
});

test("a run refused over an unstated currency names the files to ask about", async () => {
  const originalFetch = global.fetch;
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
  global.fetch = async () => ({
    ok: false,
    status: 409,
    headers: { get: (key) => (key === "content-type" ? "application/json" : null) },
    text: async () =>
      JSON.stringify({ error: { code: "CURRENCY_CONFIRMATION_REQUIRED", message: "Confirm.", details: { sources: ["substack"] } } }),
  });

  try {
    const { createReportRun, currencyConfirmationSources } = await loadReportsModule(Date.now() + 41);
    const error = await createReportRun().then(() => null, (reason) => reason);
    assert.deepEqual(currencyConfirmationSources(error), ["substack"]);
    assert.equal(currencyConfirmationSources(new Error("other")), null);
  } finally {
    global.fetch = originalFetch;
  }
});

test("createReportRun fails explicitly when /v1/reports/run is unavailable instead of falling back to /v1/reports", async () => {
  const originalFetch = global.fetch;
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
  const requests = [];

  global.fetch = async (url, init = {}) => {
    requests.push({ url: String(url), method: init.method ?? "GET", body: init.body ?? null });
    return {
      ok: false,
      status: 404,
      headers: {
        get: (key) => {
          if (key === "content-type") return "application/json";
          return null;
        },
      },
      text: async () => JSON.stringify({ message: "missing", code: "NOT_FOUND" }),
    };
  };

  try {
    const { createReportRun } = await loadReportsModule(Date.now() + 5);
    await assert.rejects(() => createReportRun(), /missing/i);
    assert.deepEqual(requests, [{ url: "https://api.example.test/v1/reports/run", method: "POST", body: null }]);
  } finally {
    global.fetch = originalFetch;
  }
});

test("createReportRun omits selected_platforms from request body when platform list is empty", async () => {
  const originalFetch = global.fetch;
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
  const requests = [];

  global.fetch = async (url, init = {}) => {
    requests.push({ url: String(url), method: init.method ?? "GET", body: init.body ?? null });
    return {
      ok: true,
      status: 200,
      headers: { get: (key) => (key === "content-type" ? "application/json" : null) },
      text: async () => JSON.stringify({ report_id: "rep_no_platforms" }),
    };
  };

  try {
    const { createReportRun } = await loadReportsModule(Date.now() + 6);
    await createReportRun({ selectedPlatforms: [] });
    // Empty selectedPlatforms must not include a selected_platforms key — body stays null.
    assert.deepEqual(requests, [{ url: "https://api.example.test/v1/reports/run", method: "POST", body: null }]);
  } finally {
    global.fetch = originalFetch;
  }
});

test("createReportRun sends explicit selected_platforms in submit body when platforms are non-empty", async () => {
  const originalFetch = global.fetch;
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
  const requests = [];

  global.fetch = async (url, init = {}) => {
    requests.push({ url: String(url), method: init.method ?? "GET", body: init.body ?? null });
    return {
      ok: true,
      status: 200,
      headers: { get: (key) => (key === "content-type" ? "application/json" : null) },
      text: async () => JSON.stringify({ report_id: "rep_explicit_platforms" }),
    };
  };

  try {
    const { createReportRun } = await loadReportsModule(Date.now() + 7);
    await createReportRun({ selectedPlatforms: ["patreon"] });
    assert.deepEqual(requests, [
      {
        url: "https://api.example.test/v1/reports/run",
        method: "POST",
        body: JSON.stringify({ selected_platforms: ["patreon"] }),
      },
    ]);
  } finally {
    global.fetch = originalFetch;
  }
});

test("createReportRun propagates backend rejection when platform selection is invalid", async () => {
  const originalFetch = global.fetch;
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";

  global.fetch = async () => {
    return {
      ok: false,
      status: 422,
      headers: { get: (key) => (key === "content-type" ? "application/json" : null) },
      text: async () => JSON.stringify({ message: "INVALID_PLATFORM_SELECTION", code: "INVALID_PLATFORM" }),
    };
  };

  try {
    const { createReportRun } = await loadReportsModule(Date.now() + 8);
    await assert.rejects(
      () => createReportRun({ selectedPlatforms: ["unknown_platform_xyz"] }),
      /INVALID_PLATFORM_SELECTION/,
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test("getReportErrorMessage explains a blocked report when its PDF is downloaded", async () => {
  const clientModuleUrl = pathToFileURL(path.resolve("src/lib/api/client.ts")).href;
  const [{ ApiError }, { getReportErrorMessage }] = await Promise.all([
    import(`${clientModuleUrl}?t=${Date.now()}-withheld`),
    loadReportsModule(Date.now() + 41),
  ]);
  const error = new ApiError({
    status: 409,
    code: "REPORT_WITHHELD",
    message: "text from the API",
    operation: "report.artifact",
    path: "/v1/reports/rep_1/artifact",
    method: "GET",
  });

  assert.match(getReportErrorMessage(error), /^We blocked this report/);
});

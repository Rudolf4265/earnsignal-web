import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const moduleUrl = pathToFileURL(path.resolve("src/lib/navigation/app-nav.ts")).href;

test("Dashboard nav link points to /app/dashboard not /app", async () => {
  const { APP_NAV_LINKS } = await import(`${moduleUrl}?t=${Date.now()}`);
  const dashboardLink = APP_NAV_LINKS.find((link) => link.label === "Dashboard");

  assert.equal(dashboardLink?.href, "/app/dashboard",
    "Dashboard must link to /app/dashboard; linking to /app causes a redirect to /app/data");
});

test("app navigation links route Data and Billing to distinct canonical paths", async () => {
  const { APP_NAV_LINKS } = await import(`${moduleUrl}?t=${Date.now()}`);
  const dataLink = APP_NAV_LINKS.find((link) => link.label === "Data");
  const billingLink = APP_NAV_LINKS.find((link) => link.label === "Billing");

  assert.equal(dataLink?.href, "/app/data");
  assert.equal(billingLink?.href, "/app/billing");
  assert.notEqual(dataLink?.href, billingLink?.href);
});

test("app navigation link IDs map to stable nav test IDs", async () => {
  const { APP_NAV_LINKS, getAppNavTestId } = await import(`${moduleUrl}?t=${Date.now()}`);

  assert.deepEqual(
    APP_NAV_LINKS.map((link) => getAppNavTestId(link.id)),
    ["nav-dashboard", "nav-data", "nav-reports", "nav-billing", "nav-settings"],
  );
});

test("the tax worksheet is hidden from customers unless it is switched on", async () => {
  const { TAX_WORKSHEET_ENABLED } = await import(pathToFileURL(path.resolve("src/lib/features.ts")).href);
  const { readFile } = await import("node:fs/promises");
  const [taxPage, reportPage, dashboard] = await Promise.all([
    readFile("app/(app)/app/tax/page.tsx", "utf8"),
    readFile("app/(app)/app/report/[id]/page.tsx", "utf8"),
    readFile("app/(app)/app/_components/dashboard/DashboardKpiStrip.tsx", "utf8"),
  ]);

  assert.equal(TAX_WORKSHEET_ENABLED, false);
  assert.match(taxPage, /if \(!TAX_WORKSHEET_ENABLED\) \{\s+notFound\(\);/);
  assert.match(reportPage, /TAX_WORKSHEET_ENABLED && businessHealth/);
  // The dashboard carried a blurred, invented tax figure.
  assert.equal(/tax/i.test(dashboard), false);
});

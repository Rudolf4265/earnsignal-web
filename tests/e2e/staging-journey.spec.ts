import { createHash, createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * The purchase, on real servers: Supabase Auth, the API, the worker, object storage, the web app.
 *
 * Three parts, run by scripts/staging.sh in the backend repository:
 *   buy      sign up, upload, pay, report, PDF, and what another customer cannot see
 *   recover  the same account and report after the database was restored from its backup
 *   refund   the money back, and the report closed
 *
 * With STRIPE_SECRET_KEY (test mode) the payment is Stripe's own page. Stripe does not let a
 * browser robot use that page, so the run prints its address and waits for a person to pay with
 * a test card. Without the key the payment is a notice signed with this run's webhook secret.
 */
function need(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set. Start this through scripts/staging.sh.`);
  return value;
}

const api = need("E2E_API_BASE_URL");
const authUrl = need("E2E_SUPABASE_URL");
const anonKey = need("E2E_SUPABASE_ANON_KEY");
const webhookSecret = need("STRIPE_WEBHOOK_SECRET");
const stateFile = need("E2E_STATE_FILE");
const uploads = need("E2E_UPLOADS_DIR");
const stripeKey = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
if (stripeKey && !/^(sk|rk)_test_/.test(stripeKey)) throw new Error("STRIPE_SECRET_KEY must be a test-mode key");

type Account = { email: string; password: string; id: string };
type State = { sam: Account; reportId: string; pdf: string; income: string; paymentIntent: string; customer: string };
const load = (): State => JSON.parse(readFileSync(stateFile, "utf8"));

async function signUp(page: Page, request: APIRequestContext, name: string): Promise<Account> {
  const email = `${name}-${randomUUID().slice(0, 8)}@example.test`;
  const password = randomUUID();
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.locator('input[autocomplete="new-password"]').first().fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/app\/data/, { timeout: 60_000 });
  await page.getByTestId("welcome-modal-skip").click();
  await expect(page.getByTestId("welcome-modal-overlay")).toHaveCount(0);
  const session = await signInByApi(request, { email, password, id: "" });
  return { email, password, id: session.user.id };
}

async function signInByApi(request: APIRequestContext, account: Account) {
  const response = await request.post(`${authUrl}/auth/v1/token?grant_type=password`, {
    headers: { apikey: anonKey },
    data: { email: account.email, password: account.password },
  });
  expect(response.status(), "sign-in at Supabase").toBe(200);
  return (await response.json()) as { access_token: string; user: { id: string } };
}

async function as(request: APIRequestContext, account: Account) {
  const { access_token: token } = await signInByApi(request, account);
  return (route: string) => request.get(`${api}${route}`, { headers: { Authorization: `Bearer ${token}` } });
}

async function signIn(page: Page, account: Account) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(account.email);
  await page.locator('input[autocomplete="current-password"]').fill(account.password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByTestId("nav-dashboard")).toBeVisible({ timeout: 60_000 });
}

async function upload(page: Page, file: string) {
  await page.goto("/app/data");
  await page.locator('input[type="file"]').setInputFiles(path.join(uploads, file));
  await expect(page.getByTestId("upload-detection-result")).toBeVisible();
  await page.getByRole("button", { name: "Upload & Validate" }).click();
  await expect(page.getByTestId("upload-terminal-success")).toBeVisible({ timeout: 120_000 });
}

async function downloadPdf(page: Page): Promise<string> {
  const downloading = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: "Download PDF" }).first().click();
  const file = await (await downloading).path();
  const content = readFileSync(file);
  expect(content.subarray(0, 5).toString()).toBe("%PDF-");
  return createHash("sha256").update(content).digest("hex");
}

async function notice(request: APIRequestContext, type: string, object: Record<string, unknown>) {
  const now = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({ id: `evt_${randomUUID()}`, type, created: now, data: { object } });
  const signature = createHmac("sha256", webhookSecret).update(`${now}.${body}`).digest("hex");
  const response = await request.post(`${api}/v1/billing/webhook`, {
    headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${now},v1=${signature}` },
    data: Buffer.from(body),
  });
  expect(response.status(), await response.text()).toBe(200);
}

async function stripe(request: APIRequestContext, method: "get" | "post", route: string, form?: Record<string, string>) {
  const response = await request[method](`https://api.stripe.com/v1${route}`, {
    headers: { Authorization: `Bearer ${stripeKey}` },
    ...(form ? { form } : {}),
  });
  expect(response.ok(), `Stripe ${route}: ${response.status()}`).toBe(true);
  return response.json();
}

test("buy: sign up, upload, pay, report, PDF, and nobody else can open it", async ({ page, browser, request }) => {
  const sam = await signUp(page, request, "sam");
  await upload(page, "Patreon.csv");
  await upload(page, "Substack.csv");
  const get = await as(request, sam);
  expect((await (await get("/v1/entitlements")).json()).plan_tier).toBe("free");

  let session = "";
  let payUrl = "";
  if (stripeKey) {
    await page.goto("/app/billing");
    await page.getByTestId("billing-plan-cta-report").click();
    await page.waitForURL(/^https:\/\/checkout\.stripe\.com\//, { timeout: 60_000 });
    payUrl = page.url();
    session = payUrl.match(/cs_test_\w+/)?.[0] ?? "";
    expect(session, "a test-mode checkout").not.toBe("");
  }

  // Back from the payment page before the payment is known: the customer waits, and is not let in.
  await page.goto("/app/billing/success");
  await expect(page.getByText("Refresh attempts: 4")).toBeVisible({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/app\/billing\/success/);

  let paymentIntent = `pi_${randomUUID()}`;
  let customer = `cus_${randomUUID()}`;
  if (stripeKey) {
    console.log(`\n::warning title=Pay now::Open this test-mode page, pay with card 4242 4242 4242 4242, any future date and code: ${payUrl}\n`);
    await expect
      .poll(async () => (await stripe(request, "get", `/checkout/sessions/${session}`)).payment_status, {
        message: "nobody paid on Stripe's page within 15 minutes",
        timeout: 15 * 60_000,
        intervals: [5_000],
      })
      .toBe("paid");
    const paid = await stripe(request, "get", `/checkout/sessions/${session}`);
    expect(paid.livemode).toBe(false);
    paymentIntent = paid.payment_intent;
    customer = paid.customer;
  } else {
    await notice(request, "checkout.session.completed", {
      id: `cs_${randomUUID()}`,
      mode: "payment",
      payment_status: "paid",
      client_reference_id: sam.id,
      customer,
      payment_intent: paymentIntent,
      metadata: { creator_id: sam.id, plan_tier: "A" },
    });
  }
  await expect.poll(async () => (await (await get("/v1/entitlements")).json()).plan_tier, { timeout: 60_000 }).not.toBe("free");

  await page.getByRole("button", { name: "Retry refresh" }).click();
  await expect(page).toHaveURL(/\/app\/data/, { timeout: 60_000 });
  await page.reload();
  await expect(page.getByTestId("nav-dashboard")).toBeVisible();

  await page.getByRole("button", { name: "Done with platforms →" }).click();
  await page.getByRole("button", { name: "No, skip this step" }).click();
  await page.getByRole("button", { name: "Continue →" }).click();
  await page.getByTestId("staged-run-report").click();
  // Six months of data, and an export that states no currency: the app asks for both. Today it asks for the
  // currency twice (Sprint 1 list), so answer what is asked, up to four questions.
  const opened = () => /\/app\/report\/[^/?#]+/.test(page.url());
  const questions = [page.getByTestId("analysis-window-latest"), page.getByTestId("currency-confirm-usd")];
  const open = async () => {
    for (const question of questions) if (await question.isVisible()) return question;
    return null;
  };
  for (let answered = 0; answered < 4 && !opened(); answered += 1) {
    await expect.poll(async () => opened() || (await open()) !== null).toBe(true);
    const question = await open();
    if (!question) break;
    await question.click();
    await expect(question).toBeHidden({ timeout: 60_000 });
  }
  await expect(page).toHaveURL(/\/app\/report\/[^/?#]+/, { timeout: 60_000 });
  const reportId = decodeURIComponent(new URL(page.url()).pathname.split("/").pop() ?? "");
  await expect
    .poll(async () => (await (await get(`/v1/reports/${reportId}`)).json()).status, { timeout: 240_000, intervals: [3_000] })
    .toBe("complete");
  const report = (await (await get(`/v1/reports/${reportId}`)).json()).report;
  const shares = report.sections.platform_mix.shares.map((row: { platform: string; revenue: number }) => [row.platform, row.revenue]);
  // Counted by hand from the two exports: tests/test_release_personas.py in the backend.
  expect(Object.fromEntries(shares)).toEqual({ patreon: 5160, substack: 3184 });
  await page.reload();
  await expect(page.getByTestId("report-content")).toBeVisible({ timeout: 60_000 });
  const pdf = await downloadPdf(page);

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  const stranger = await signUp(otherPage, request, "stranger");
  await notice(request, "checkout.session.completed", {
    id: `cs_${randomUUID()}`,
    mode: "payment",
    payment_status: "paid",
    client_reference_id: stranger.id,
    customer: `cus_${randomUUID()}`,
    payment_intent: `pi_${randomUUID()}`,
    metadata: { creator_id: stranger.id, plan_tier: "A" },
  });
  const strangerGet = await as(request, stranger);
  expect((await (await strangerGet("/v1/entitlements")).json()).plan_tier, "the stranger has paid too").not.toBe("free");
  for (const route of [`/v1/reports/${reportId}`, `/v1/reports/${reportId}/artifact`]) {
    expect((await strangerGet(route)).status(), route).toBe(404);
  }
  expect((await (await strangerGet("/v1/reports")).json()).items ?? []).toEqual([]);
  await otherPage.goto(`/app/report/${encodeURIComponent(reportId)}`);
  await expect(otherPage.getByTestId("report-not-found")).toBeVisible({ timeout: 60_000 });
  await expect(otherPage.getByTestId("report-content")).toHaveCount(0);
  await other.close();
  expect((await request.get(`${api}/v1/reports/${reportId}`)).status(), "without signing in").toBe(401);

  const state: State = { sam, reportId, pdf, income: JSON.stringify(shares), paymentIntent, customer };
  writeFileSync(stateFile, JSON.stringify(state));
});

test("recover: the restored database has the account, the report and the PDF", async ({ page, request }) => {
  expect(existsSync(stateFile), "the part `buy` ran first").toBe(true);
  const { sam, reportId, pdf, income } = load();
  await signIn(page, sam);
  await page.goto(`/app/report/${encodeURIComponent(reportId)}`);
  await expect(page.getByTestId("report-content")).toBeVisible({ timeout: 60_000 });
  expect(await downloadPdf(page), "the same PDF").toBe(pdf);
  const body = await (await (await as(request, sam))(`/v1/reports/${reportId}`)).json();
  const shares = body.report.sections.platform_mix.shares.map((row: { platform: string; revenue: number }) => [row.platform, row.revenue]);
  expect(JSON.stringify(shares)).toBe(income);
  // Supabase's own data API stays closed: the app does not use it, and row level security is off.
  const open = await request.get(`${authUrl}/rest/v1/creators?select=*`, { headers: { apikey: anonKey } });
  expect(open.ok(), `the public data API answers ${open.status()}`).toBe(false);
});

test("refund: the money back closes the report", async ({ page, request }) => {
  const { sam, reportId, paymentIntent, customer } = load();
  const get = await as(request, sam);
  expect((await get(`/v1/reports/${reportId}/artifact`)).status()).toBe(200);
  if (stripeKey) await stripe(request, "post", "/refunds", { payment_intent: paymentIntent });
  else await notice(request, "charge.refunded", { id: `ch_${randomUUID()}`, customer, payment_intent: paymentIntent, refunded: true });
  await expect.poll(async () => (await get(`/v1/reports/${reportId}/artifact`)).status(), { timeout: 60_000 }).toBe(403);
  await signIn(page, sam);
  await page.goto(`/app/report/${encodeURIComponent(reportId)}`);
  await expect(page.getByTestId("nav-dashboard")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download PDF" })).toHaveCount(0);
});

import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

async function buildApiClientModule(tag) {
  const source = await readFile(path.resolve("src/lib/api/client.ts"), "utf8");
  const patched = source.replace('import("../supabase/client")', 'import("./mocks/supabase-client")');

  const outDir = path.resolve(".tmp-tests");
  await mkdir(path.join(outDir, "mocks"), { recursive: true });

  const mockPath = path.join(outDir, "mocks", "supabase-client");
  await writeFile(
    mockPath,
    `export function createBrowserSupabaseClient() {
      return {
        auth: {
          async getSession() {
            return { data: { session: { access_token: "test-token" } } };
          }
        }
      };
    }\n`,
    "utf8",
  );

  const outFile = path.join(outDir, `api-client-${tag}.ts`);
  await writeFile(outFile, patched, "utf8");
  return pathToFileURL(outFile).href;
}

test("apiFetchJson adds Authorization header for logged-in browser sessions", async () => {
  const originalFetch = global.fetch;
  const originalWindow = global.window;
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
  global.window = { location: { hostname: "app.earnsigma.com", protocol: "https:" } };

  const requests = [];
  global.fetch = async (_url, init = {}) => {
    requests.push(init);
    return {
      status: 200,
      ok: true,
      headers: { get: () => "application/json" },
      text: async () => JSON.stringify({ ok: true }),
    };
  };

  try {
    const moduleUrl = await buildApiClientModule(Date.now());
    const { apiFetchJson } = await import(moduleUrl);

    await apiFetchJson("entitlements.fetch", "/v1/entitlements", { method: "GET" });

    const firstHeaders = requests[0].headers;
    assert.equal(firstHeaders.Authorization, "Bearer test-token");
    assert.equal(firstHeaders.Accept, "application/json");
  } finally {
    global.fetch = originalFetch;
    global.window = originalWindow;
  }
});

test("an error carries the API's request id even when the browser hides the header", async () => {
  const originalFetch = global.fetch;
  const originalWindow = global.window;
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
  global.window = { location: { hostname: "app.earnsigma.com", protocol: "https:" } };

  try {
    const { apiFetchJson } = await import(await buildApiClientModule(`request-id-${Date.now()}`));
    for (const body of [{ request_id: "req_1", message: "No" }, { error: { code: "X", message: "No", request_id: "req_1" } }]) {
      global.fetch = async () => ({
        status: 500,
        ok: false,
        headers: { get: (name) => (name.toLowerCase() === "content-type" ? "application/json" : null) },
        text: async () => JSON.stringify(body),
      });
      await assert.rejects(apiFetchJson("billing.checkout", "/v1/billing/x", { method: "POST" }), (error) => error.requestId === "req_1");
    }
  } finally {
    global.fetch = originalFetch;
    global.window = originalWindow;
  }
});

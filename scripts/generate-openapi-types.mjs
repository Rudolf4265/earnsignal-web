#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";

const pin = process.env.OPENAPI_TYPESCRIPT_VERSION ?? "7.10.1";
const outputPath = resolve(process.cwd(), process.env.OPENAPI_TYPES_OUT ?? "src/lib/api/generated/schema.ts");
const checkOnly = process.argv.includes("--check");

function resolveSpecUrl() {
  const explicit = process.env.OPENAPI_SCHEMA_URL?.trim();
  return explicit && explicit.length > 0 ? explicit : null;
}

// This repository is public and the backend is not, so the backend's own notes
// about its routes stay out of the generated file. Only the shapes are needed.
function withoutDescriptions(value) {
  if (Array.isArray(value)) {
    return value.map(withoutDescriptions);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key, item]) => !(key === "description" && typeof item === "string"))
        .map(([key, item]) => [key, withoutDescriptions(item)]),
    );
  }
  return value;
}

async function readSpec(source) {
  if (/^https?:\/\//.test(source)) {
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(`[api:generate] ${source} answered ${response.status}`);
    }
    return response.json();
  }
  return JSON.parse(readFileSync(source, "utf8"));
}

function generateTo(targetPath, specUrl) {
  mkdirSync(dirname(targetPath), { recursive: true });

  const command = "npx";
  const result = spawnSync(
    command,
    ["--yes", `openapi-typescript@${pin}`, specUrl, "--alphabetize", "--output", targetPath],
    {
      stdio: "inherit",
      shell: process.platform === "win32",
    },
  );

  if (result.error) {
    console.error(`[api:generate] failed to start ${command}: ${result.error.message}`);
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error(`[api:generate] openapi-typescript failed for ${specUrl}`);
    process.exit(result.status ?? 1);
  }
}

const specSource = resolveSpecUrl();
if (!specSource) {
  if (checkOnly) {
    console.log("[api:generate:check] skipped: OPENAPI_SCHEMA_URL is not set.");
    process.exit(0);
  }

  console.error("[api:generate] OPENAPI_SCHEMA_URL is required. Example: OPENAPI_SCHEMA_URL=https://api.earnsigma.com/openapi.json");
  process.exit(1);
}

const tmpRoot = mkdtempSync(resolve(tmpdir(), "earnsignal-openapi-"));
const tmpOut = resolve(tmpRoot, "schema.ts");
const specUrl = resolve(tmpRoot, "openapi.json");
writeFileSync(specUrl, JSON.stringify(withoutDescriptions(await readSpec(specSource))));

if (!checkOnly) {
  generateTo(outputPath, specUrl);
  rmSync(tmpRoot, { recursive: true, force: true });
  console.log(`[api:generate] wrote ${outputPath}`);
  process.exit(0);
}

try {
  generateTo(tmpOut, specUrl);
  const nextContent = readFileSync(tmpOut, "utf8").replace(/\r\n/g, "\n");
  const existingContent = readFileSync(outputPath, "utf8").replace(/\r\n/g, "\n");

  if (nextContent !== existingContent) {
    console.error(`[api:generate:check] ${outputPath} is out of date. Run: npm run api:generate`);
    process.exit(1);
  }

  console.log(`[api:generate:check] ${outputPath} is up to date.`);
} finally {
  rmSync(tmpRoot, { recursive: true, force: true });
}

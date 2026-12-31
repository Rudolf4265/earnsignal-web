import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile, readdir } from "node:fs/promises";

// Regression guards for two CI failures that went unnoticed for months:
//
// 1. .github/workflows/ci.yml contained a shell heredoc whose body and `EOF`
//    terminator sat at column 0 inside a `run: |` block. That ends the YAML
//    block scalar, so the file did not parse and every CI run failed at startup
//    with zero jobs (e.g. run 32659102186). No job ever executed.
// 2. e2e-truth-gate.yml was opt-in behind `vars.E2E_REQUIRED`, with a sibling
//    job that echoed "skipped" and exited 0, so a run that executed no test
//    (e.g. run 32659104089) was reported as a successful truth gate.

const workflowsDir = path.resolve(".github/workflows");

async function workflowFiles() {
  const names = (await readdir(workflowsDir)).filter((name) => /\.ya?ml$/.test(name));
  return Promise.all(
    names.map(async (name) => ({ name, source: await readFile(path.join(workflowsDir, name), "utf8") })),
  );
}

test("workflow files keep every column-0 line a top-level YAML key (no heredoc bodies escaping a run block)", async () => {
  const files = await workflowFiles();
  assert.ok(files.length >= 2, "expected the CI and truth-gate workflows to exist");

  for (const { name, source } of files) {
    const offenders = source
      .split(/\r?\n/)
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => line.length > 0 && !/^\s/.test(line))
      .filter(({ line }) => !/^#/.test(line) && !/^(name|on|"on"|permissions|env|defaults|concurrency|jobs|run-name):(\s|$)/.test(line));

    assert.deepEqual(
      offenders,
      [],
      `${name}: column-0 lines that are not top-level workflow keys make the file unparseable; ` +
        `indent them inside their run block or avoid heredocs`,
    );
    assert.match(source, /^jobs:\s*$/m, `${name}: must define jobs`);
  }
});

test("the e2e truth gate cannot report success without running", async () => {
  const source = await readFile(path.join(workflowsDir, "e2e-truth-gate.yml"), "utf8");

  // No opt-in switch and no always-green placeholder job.
  assert.equal(source.includes("vars.E2E_REQUIRED"), false);
  assert.equal(/^ {2}[\w-]*skip[\w-]*:\s*$/im.test(source), false);
  assert.equal(/^\s+if:.*$/m.test(source.split("steps:")[0]), false, "the truth-gate job must not be conditional");
  assert.equal(source.includes("continue-on-error"), false);

  // Missing configuration fails the job instead of skipping it.
  assert.equal(source.includes("for key in E2E_BASE_URL E2E_EMAIL E2E_PASSWORD"), true);
  assert.match(source, /if \[ "\$missing" -ne 0 \]; then\s+exit 1/);
  assert.equal(source.includes("npm run test:e2e:truth"), true);
});

test("every CI check runs: none is optional, tolerated or replaced by a job that only says it was skipped", async () => {
  const source = await readFile(path.join(workflowsDir, "ci.yml"), "utf8");
  const code = source.replace(/^\s*#.*$/gm, "");

  assert.equal(code.includes("continue-on-error"), false);
  assert.equal(/skipp?(ed|ing)|optional|DID NOT RUN/i.test(code), false);
  // The browser tests run on every push, all four parts of them.
  const e2e = code.slice(code.indexOf("\n  e2e:"));
  assert.equal(/^ {4}if:/m.test(e2e), false);
  assert.match(e2e, /shard: \[1, 2, 3, 4\]/);
  assert.equal(e2e.includes("npm run test:e2e -- --shard=${{ matrix.shard }}/4"), true);
  // ripgrep is not guaranteed on hosted runners.
  assert.equal(/\brg -q\b/.test(source), false);
});

test("the browser install runs on a supported system, and npm does not take its options", async () => {
  // ubuntu-latest moved to 26.04, where the install fails. Without "--", npm keeps --with-deps for itself.
  for (const name of ["ci.yml", "e2e-truth-gate.yml"]) {
    const source = await readFile(path.join(workflowsDir, name), "utf8");
    assert.match(source.slice(name === "ci.yml" ? source.indexOf("\n  e2e:") : 0), /runs-on: ubuntu-24\.04/, name);
    assert.match(source, /exec -- playwright install --with-deps chromium/, name);
    assert.equal(/\bexec (?!-- )/.test(source), false, name);
  }
});

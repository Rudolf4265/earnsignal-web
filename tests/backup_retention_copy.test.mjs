import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";

test("both privacy pages say how long backups keep deleted data", async () => {
  for (const page of ["privacy", "data-privacy"]) {
    const source = await readFile(path.resolve(`app/(marketing)/${page}/page.tsx`), "utf8");
    assert.equal(source.includes("After we delete your data, encrypted backups keep a copy for up to 30 more days."), true, page);
  }
});

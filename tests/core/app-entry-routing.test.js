import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const entry = await readFile(
  new URL("../../js/app.js", import.meta.url),
  "utf8",
);

test("root entry delegates authoritative profile and role checks to dashboard", () => {
  assert.match(entry, /import\s*\{\s*getSession\s*\}\s*from\s*["']\.\/core\/auth\.js["']/);
  assert.match(entry, /const session = await getSession\(\)/);
  assert.match(entry, /window\.location\.replace\(["']dashboard\.html["']\)/);
  assert.doesNotMatch(entry, /getProfile|logout|allowedRoles/);
});

test("root entry sends missing sessions to login without filtering recognized roles", () => {
  assert.match(entry, /if\s*\(!session\)/);
  assert.match(entry, /window\.location\.replace\(["']login\.html["']\)/);
  assert.doesNotMatch(entry, /staff_nurse|ward_incharge/);
});

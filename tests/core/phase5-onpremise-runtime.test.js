import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Phase 5 runtime is explicitly fail-closed and does not expose clinical routes", async () => {
  const source = await read("../../on-premise/server/src/server.js");
  assert.match(source, /health\/live/);
  assert.match(source, /health\/ready/);
  assert.match(source, /not_ready/);
  assert.match(source, /writeHead\(404\)/);
  assert.doesNotMatch(source, /\/api\/(patients|attendance|handover)/);
});

test("container runs non-root and binds published port to loopback by default", async () => {
  const dockerfile = await read("../../on-premise/Dockerfile");
  const compose = await read("../../on-premise/compose.yaml");
  assert.match(dockerfile, /USER node/);
  assert.match(compose, /127\.0\.0\.1:\$\{NURSYNC_PORT/);
  assert.doesNotMatch(compose, /5432:/);
});

test("Phase 5 package documentation clearly prohibits production clinical use", async () => {
  const docs = await read("../../docs/deployment/phase-5-runtime-package.md");
  assert.match(docs, /not a clinical release/i);
  assert.match(docs, /Do not use this scaffold for patient care/i);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const retryPath = fileURLToPath(new URL("../../supabase/functions/retry-invitation-email/index.ts", import.meta.url));
const workerPath = fileURLToPath(new URL("../../supabase/functions/send-invitation-email/index.ts", import.meta.url));
const retrySource = readFileSync(retryPath, "utf8");
const workerSource = readFileSync(workerPath, "utf8");

test("Nursing Superintendent invitation retry is Hospital Admin only", () => {
  assert.match(retrySource, /authorizeUser\(req,\s*\[\s*"hospital_admin"\s*\]\s*\)/);
  assert.doesNotMatch(retrySource, /authorizeUser\(req,\s*\[[^\]]*"super_admin"/);
});

test("Hospital Admin retry selects newest eligible row and passes its exact ID", () => {
  const outboxQuery = retrySource.match(/from\("notification_outbox"\)[\s\S]*?\.maybeSingle\(\)/)?.[0] || "";
  assert.match(outboxQuery, /\.eq\("invitation_id",\s*invitation\.id\)/);
  assert.match(outboxQuery, /\.in\("status",\s*\["pending",\s*"failed"\]\)/);
  assert.match(outboxQuery, /\.order\("created_at",\s*\{\s*ascending:\s*false\s*\}\)/);
  assert.match(outboxQuery, /\.limit\(1\)\s*\.maybeSingle\(\)/);
  assert.match(retrySource, /outbox_id:\s*outbox\.id/);
});

test("Invitation worker scopes manual retry to the exact outbox row", () => {
  assert.match(workerSource, /const outboxId = String\(requestBody\.outbox_id \|\| ""\)\.trim\(\)/);
  assert.match(workerSource, /if \(outboxId\) queueQuery = queueQuery\.eq\("id", outboxId\)/);
  assert.match(workerSource, /\.limit\(outboxId \? 1 : 10\)/);
  assert.match(workerSource, /\.eq\("hospital_id", hospitalId\)[\s\S]*?\.eq\("invitation_id", invitationId\)[\s\S]*?\.in\("status", \["pending", "failed"\]\)/);
});

test("Nursing Superintendent retry passes only its selected outbox row to worker", () => {
  const nsRetryPath = fileURLToPath(new URL("../../supabase/functions/ns-retry-invitation-email/index.ts", import.meta.url));
  const nsRetrySource = readFileSync(nsRetryPath, "utf8");
  assert.match(nsRetrySource, /\.eq\("invited_by",\s*authData\.user\.id\)/);
  assert.match(nsRetrySource, /\^\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[1-8\]\[0-9a-f\]\{3\}-\[89ab\]\[0-9a-f\]\{3\}-\[0-9a-f\]\{12\}\$\/i\.test\(invitationId\)/);
  assert.match(nsRetrySource, /\.eq\("hospital_id",\s*profile\.hospital_id\)/);
  assert.match(nsRetrySource, /\.eq\("status",\s*"failed"\)[\s\S]*?\.lt\("attempts",\s*5\)/);
  assert.match(nsRetrySource, /outbox_id:\s*outbox\.id/);
});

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

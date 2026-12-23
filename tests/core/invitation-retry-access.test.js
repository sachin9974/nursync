import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const edgeFunctionPath = fileURLToPath(new URL("../../supabase/functions/retry-invitation-email/index.ts", import.meta.url));
const source = readFileSync(edgeFunctionPath, "utf8");

test("Nursing Superintendent invitation retry is Hospital Admin only", () => {
  assert.match(source, /authorizeUser\(req,\s*\[\s*"hospital_admin"\s*\]\s*\)/);
  assert.doesNotMatch(source, /authorizeUser\(req,\s*\[[^\]]*"super_admin"/);
});

test("Hospital Admin retry selects one newest eligible outbox row deterministically", () => {
  const outboxQuery = source.match(/from\("notification_outbox"\)[\s\S]*?\.maybeSingle\(\)/)?.[0] || "";
  assert.match(outboxQuery, /\.eq\("invitation_id",\s*invitation\.id\)/);
  assert.match(outboxQuery, /\.in\("status",\s*\["pending",\s*"failed"\]\)/);
  assert.match(outboxQuery, /\.order\("created_at",\s*\{\s*ascending:\s*false\s*\}\)/);
  assert.match(outboxQuery, /\.limit\(1\)\s*\.maybeSingle\(\)/);
});

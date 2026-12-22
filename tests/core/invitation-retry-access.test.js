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

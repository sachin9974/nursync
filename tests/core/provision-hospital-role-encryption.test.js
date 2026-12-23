import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../supabase/functions/provision-hospital-role/index.ts", import.meta.url), "utf8");

test("Hospital Admin and Nursing Superintendent invitation encryption requires a 256-bit AES key", () => {
  assert.match(source, /const keyBytes = decodeBase64\(secret\);/);
  assert.match(source, /keyBytes\.length !== 32/);
  assert.match(source, /Invitation encryption key must decode to exactly 32 bytes/);
  assert.match(source, /name: "AES-GCM"/);
});

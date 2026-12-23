import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../../supabase/migrations/20261223120000_restrict_supervisor_request_rpc_to_service_role.sql", import.meta.url),
  "utf8",
);
const edgeFunction = await readFile(
  new URL("../../supabase/functions/ns-request-supervisor/index.ts", import.meta.url),
  "utf8",
);

test("assistant nursing superintendent request RPC is unavailable to public, anonymous and authenticated clients", () => {
  assert.match(
    migration,
    /REVOKE ALL ON FUNCTION public\.nms_create_supervisor_request\(\s*uuid, uuid, text, text, text, uuid, text\s*\) FROM PUBLIC, anon, authenticated/i,
  );
  assert.match(
    migration,
    /GRANT EXECUTE ON FUNCTION public\.nms_create_supervisor_request\([\s\S]*?\) TO service_role/i,
  );
});

test("assistant nursing superintendent request Edge Function verifies role before invoking the service-role RPC", () => {
  assert.match(edgeFunction, /authorizeUser\([\s\S]*?\["nursing_superintendent"\]/);
  assert.match(edgeFunction, /adminClient\.rpc\([\s\S]*?"nms_create_supervisor_request"/);
  assert.match(edgeFunction, /p_actor_id:\s*profile\.id/);
  assert.match(edgeFunction, /p_hospital_id:\s*profile\.hospital_id/);
});

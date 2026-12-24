import test from "node:test";
import assert from "node:assert/strict";
import { createNurSyncServer } from "../src/server.js";

async function withServer(options, run) {
  const server = createNurSyncServer(options);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("liveness is available without internet or database readiness", async () => {
  await withServer({}, async base => {
    const response = await fetch(`${base}/health/live`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, "live");
  });
});

test("readiness fails closed until clinical services are configured", async () => {
  await withServer({}, async base => {
    const response = await fetch(`${base}/health/ready`);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).status, "not_ready");
  });
});

test("readiness only succeeds when every required service reports ready", async () => {
  await withServer({ readiness: () => true }, async base => {
    const response = await fetch(`${base}/health/ready`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, "ready");
  });
});

test("readiness exceptions fail closed", async () => {
  await withServer({ readiness: () => { throw new Error("database unavailable"); } }, async base => {
    const response = await fetch(`${base}/health/ready`);
    assert.equal(response.status, 503);
  });
});

test("unknown routes and non-GET methods are rejected", async () => {
  await withServer({}, async base => {
    assert.equal((await fetch(`${base}/unknown`)).status, 404);
    assert.equal((await fetch(`${base}/health/live`, { method: "POST" })).status, 405);
  });
});

import { createServer as createHttpServer } from "node:http";

const VERSION = "0.1.0";

export function createNurSyncServer({ readiness = () => false } = {}) {
  if (typeof readiness !== "function") {
    throw new TypeError("readiness must be a function");
  }

  return createHttpServer(async (request, response) => {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;

    response.setHeader("content-type", "application/json; charset=utf-8");
    response.setHeader("cache-control", "no-store");
    response.setHeader("x-content-type-options", "nosniff");

    if (request.method !== "GET") {
      response.writeHead(405, { allow: "GET" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }

    if (pathname === "/health/live") {
      response.writeHead(200);
      response.end(JSON.stringify({ status: "live", service: "nursync", version: VERSION }));
      return;
    }

    if (pathname === "/health/ready") {
      let isReady = false;
      try {
        isReady = await readiness() === true;
      } catch {
        isReady = false;
      }

      response.writeHead(isReady ? 200 : 503);
      response.end(JSON.stringify({
        status: isReady ? "ready" : "not_ready",
        service: "nursync",
        version: VERSION
      }));
      return;
    }

    response.writeHead(404);
    response.end(JSON.stringify({ error: "not_found" }));
  });
}

if (import.meta.url === new URL(process.argv[1] ?? "", "file:").href) {
  const host = process.env.NURSYNC_BIND_HOST ?? "127.0.0.1";
  const port = Number(process.env.NURSYNC_PORT ?? 8080);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("NURSYNC_PORT must be a valid TCP port");
  }

  const server = createNurSyncServer();
  server.listen(port, host, () => {
    process.stdout.write(`NurSync foundation listening on ${host}:${port}\n`);
  });

  const shutdown = () => server.close(() => process.exit(0));
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

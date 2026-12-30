import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const requestTimeoutMs = 4000;
const maxRequestBodyBytes = 4096;

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(body);
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxRequestBodyBytes) {
      const error = new Error("Request body must not exceed 4 KB.");
      error.status = 413;
      error.code = "REQUEST_TOO_LARGE";
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function serviceHealth(serviceUrl, timeoutMs) {
  const response = await fetch(`${serviceUrl}/health`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) return "unavailable";
  const result = await response.json();
  return result.status === "ok" && result.database === "connected"
    ? "connected"
    : "unavailable";
}

async function health(response, services, timeoutMs) {
  const checks = await Promise.all(
    Object.entries(services).map(async ([name, serviceUrl]) => {
      try {
        return [name, await serviceHealth(serviceUrl, timeoutMs)];
      } catch (error) {
        console.error(`${name} health check failed:`, error);
        return [name, "unavailable"];
      }
    }),
  );
  const healthByService = Object.fromEntries(checks);
  const database = Object.values(healthByService).every(
    (status) => status === "connected",
  )
    ? "connected"
    : "unavailable";
  const status = database === "connected" ? "ok" : "degraded";
  sendJson(response, status === "ok" ? 200 : 503, {
    status,
    services: { ...healthByService, database },
    ...(status === "degraded"
      ? { message: "One or more local services or databases are unavailable." }
      : {}),
  });
}

function routeFor(pathname, services) {
  if (pathname.startsWith("/api/auth/")) {
    return { name: "auth", baseUrl: services.auth };
  }
  if (pathname === "/api/farms") {
    return { name: "farms", baseUrl: services.farms };
  }
  return null;
}

async function proxy(request, response, route, timeoutMs) {
  const body = request.method === "GET" ? undefined : await readBody(request);
  const headers = new Headers({ Accept: request.headers.accept || "application/json" });
  for (const headerName of ["authorization", "content-type"]) {
    const headerValue = request.headers[headerName];
    if (headerValue) headers.set(headerName, headerValue);
  }

  let upstream;
  try {
    upstream = await fetch(`${route.baseUrl}${request.url}`, {
      method: request.method,
      headers,
      body: body?.length ? body : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    sendJson(response, 503, {
      error: timedOut
        ? `${route.name} service did not respond before the gateway timeout.`
        : `${route.name} service is unavailable.`,
      code: timedOut ? "SERVICE_TIMEOUT" : "SERVICE_UNAVAILABLE",
    });
    return;
  }

  const responseBody = Buffer.from(await upstream.arrayBuffer());
  response.writeHead(upstream.status, {
    "Cache-Control": "no-store",
    "Content-Length": responseBody.length,
    "Content-Type":
      upstream.headers.get("content-type") || "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(responseBody);
}

async function handleRequest(request, response, configuration) {
  const pathname = new URL(request.url || "/", "http://localhost").pathname;
  if (pathname === "/api/health" && request.method === "GET") {
    await health(response, configuration.services, configuration.timeoutMs);
    return;
  }
  if (pathname === "/api/payments/initiate" && request.method === "POST") {
    sendJson(response, 503, {
      error:
        "Payment provider integration is not configured. No payment was initiated.",
      code: "PAYMENT_PROVIDER_UNAVAILABLE",
    });
    return;
  }
  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }
  if (request.method !== "GET" && request.method !== "POST") {
    sendJson(response, 405, {
      error: "Method not allowed.",
      code: "METHOD_NOT_ALLOWED",
    });
    return;
  }

  const route = routeFor(pathname, configuration.services);
  if (!route) {
    sendJson(response, 404, { error: "API route not found.", code: "NOT_FOUND" });
    return;
  }
  await proxy(request, response, route, configuration.timeoutMs);
}

export function createGatewayServer(options = {}) {
  const configuration = {
    services: {
      auth: (
        options.authServiceUrl ||
        process.env.AUTH_SERVICE_URL ||
        "http://127.0.0.1:8001"
      ).replace(/\/$/, ""),
      farms: (
        options.farmsServiceUrl ||
        process.env.FARMS_SERVICE_URL ||
        "http://127.0.0.1:8002"
      ).replace(/\/$/, ""),
    },
    timeoutMs: options.timeoutMs || requestTimeoutMs,
  };
  return createServer((request, response) => {
    handleRequest(request, response, configuration).catch((error) => {
      if (response.headersSent) {
        response.destroy(error);
        return;
      }
      const status = Number.isInteger(error?.status) ? error.status : 500;
      const code = typeof error?.code === "string" ? error.code : "GATEWAY_ERROR";
      const message =
        status === 500
          ? "The API gateway could not complete the request."
          : error.message;
      if (status === 500) console.error("API gateway request failed:", error);
      sendJson(response, status, { error: message, code });
    });
  });
}

function runGateway() {
  const host = process.env.GATEWAY_HOST || "127.0.0.1";
  const port = Number(process.env.GATEWAY_PORT || "8000");
  const server = createGatewayServer();
  server.listen(port, host, () => {
    console.log(`API gateway listening on http://${host}:${port}`);
  });

  function stop() {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  }

  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1]
  ? path.resolve(process.argv[1])
  : undefined;
if (invokedFile && pathToFileURL(invokedFile).href === pathToFileURL(currentFile).href) {
  runGateway();
}

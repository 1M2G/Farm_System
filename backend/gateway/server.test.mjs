import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { createGatewayServer } from "./server.mjs";

let authServer;
let farmsServer;
let gatewayServer;
let authUrl;
let farmsUrl;
let apiUrl;

function reply(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    "Content-Length": Buffer.byteLength(body),
    "Content-Type": "application/json",
  });
  response.end(body);
}

function mockService(name) {
  return createServer(async (request, response) => {
    if (request.url === "/health") {
      reply(response, 200, { status: "ok", service: name, database: "connected" });
      return;
    }

    const body = [];
    for await (const chunk of request) body.push(chunk);
    reply(response, 200, {
      service: name,
      method: request.method,
      path: request.url,
      authorization: request.headers.authorization || null,
      body: body.length ? JSON.parse(Buffer.concat(body).toString("utf8")) : null,
    });
  });
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

before(async () => {
  authServer = mockService("auth");
  farmsServer = mockService("farms");
  [authUrl, farmsUrl] = await Promise.all([listen(authServer), listen(farmsServer)]);
  gatewayServer = createGatewayServer({ authServiceUrl: authUrl, farmsServiceUrl: farmsUrl });
  apiUrl = await listen(gatewayServer);
});

after(async () => {
  await Promise.all([
    close(gatewayServer),
    close(authServer),
    close(farmsServer),
  ]);
});

test("aggregates health from both services and databases", async () => {
  const response = await fetch(`${apiUrl}/api/health`);
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(result.services, {
    auth: "connected",
    farms: "connected",
    database: "connected",
  });
});

test("routes auth and farm requests while preserving bearer identity", async () => {
  const loginResponse = await fetch(`${apiUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "farmer@example.test", password: "passphrase" }),
  });
  const login = await loginResponse.json();
  assert.equal(login.service, "auth");
  assert.deepEqual(login.body, {
    email: "farmer@example.test",
    password: "passphrase",
  });

  const farmsResponse = await fetch(`${apiUrl}/api/farms`, {
    headers: { Authorization: "Bearer mock-token" },
  });
  const farms = await farmsResponse.json();
  assert.equal(farms.service, "farms");
  assert.equal(farms.authorization, "Bearer mock-token");
});

test("returns explicit errors for unavailable services and unknown routes", async () => {
  const unusedPortServer = createServer();
  const unusedUrl = await listen(unusedPortServer);
  const unusedPort = new URL(unusedUrl).port;
  await close(unusedPortServer);
  const unavailableGateway = createGatewayServer({
    authServiceUrl: `http://127.0.0.1:${unusedPort}`,
    farmsServiceUrl: farmsUrl,
    timeoutMs: 200,
  });
  const unavailableUrl = await listen(unavailableGateway);
  try {
    const response = await fetch(`${unavailableUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const result = await response.json();
    assert.equal(response.status, 503);
    assert.equal(result.code, "SERVICE_UNAVAILABLE");

    const healthResponse = await fetch(`${unavailableUrl}/api/health`);
    const health = await healthResponse.json();
    assert.equal(health.status, "degraded");
    assert.equal(health.services.auth, "unavailable");
    assert.equal(health.services.farms, "connected");

    const missingResponse = await fetch(`${unavailableUrl}/api/not-a-route`);
    assert.equal(missingResponse.status, 404);
  } finally {
    await close(unavailableGateway);
  }
});

test("rejects oversized requests and keeps payments unavailable", async () => {
  const largeResponse = await fetch(`${apiUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: "x".repeat(5000) }),
  });
  const large = await largeResponse.json();
  assert.equal(largeResponse.status, 413);
  assert.equal(large.code, "REQUEST_TOO_LARGE");

  const paymentResponse = await fetch(`${apiUrl}/api/payments/initiate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const payment = await paymentResponse.json();
  assert.equal(paymentResponse.status, 503);
  assert.equal(payment.code, "PAYMENT_PROVIDER_UNAVAILABLE");
});

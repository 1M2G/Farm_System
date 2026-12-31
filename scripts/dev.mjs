import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const windows = process.platform === "win32";
const fileEnv = loadEnv("development", root, [
  "AUTH_",
  "FARM_",
  "FARMS_",
  "GATEWAY_",
  "SERVICE_",
  "VITE_",
]);
const env = { ...fileEnv, ...process.env };
const authPort = env.AUTH_SERVICE_PORT || "8001";
const farmsPort = env.FARMS_SERVICE_PORT || "8002";
const authUrl = env.AUTH_SERVICE_URL || `http://127.0.0.1:${authPort}`;
const farmsUrl = env.FARMS_SERVICE_URL || `http://127.0.0.1:${farmsPort}`;
const serviceEnv = {
  ...env,
  AUTH_SERVICE_URL: authUrl,
  AUTH_SERVICE_PORT: authPort,
  FARMS_SERVICE_URL: farmsUrl,
  FARMS_SERVICE_PORT: farmsPort,
  GATEWAY_PORT: env.GATEWAY_PORT || "8000",
  SERVICE_TO_SERVICE_KEY:
    env.SERVICE_TO_SERVICE_KEY || randomBytes(32).toString("hex"),
};
const python = windows ? "py" : "python3";
const pythonPrefix = windows ? ["-3", "-m"] : ["-m"];

const processes = [
  {
    name: "auth service",
    command: python,
    args: [...pythonPrefix, "backend.services.auth.app"],
  },
  {
    name: "farms service",
    command: python,
    args: [...pythonPrefix, "backend.services.farms.app"],
  },
  {
    name: "Node API gateway",
    command: process.execPath,
    args: [path.join(root, "backend", "gateway", "server.mjs")],
  },
  {
    name: "Vite frontend",
    command: process.execPath,
    args: [path.join(root, "node_modules", "vite", "bin", "vite.js")],
  },
];

let stopping = false;
const children = [];

function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = exitCode;
}

for (const processSpec of processes) {
  const child = spawn(processSpec.command, processSpec.args, {
    cwd: root,
    env: serviceEnv,
    stdio: "inherit",
  });
  children.push(child);
  child.on("error", (error) => {
    console.error(`Could not start ${processSpec.name}: ${error.message}`);
    stop(1);
  });
  child.on("exit", (code) => {
    if (!stopping) {
      console.error(`${processSpec.name} stopped with exit code ${code}.`);
      stop(code || 1);
    }
  });
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

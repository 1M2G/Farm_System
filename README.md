# Farm_System

All-in-one agricultural operating ecosystem with a local microservice backend.

## Run locally

Requirements: Node.js 20.19+ and Python 3.10+. Install the Node dependencies and start the complete app:

```powershell
corepack pnpm install
corepack pnpm dev
```

Open `http://localhost:8443`. The Node.js launcher starts the React/Vite frontend, API gateway, and two Python services:

| Component | Local address | Owns |
| --- | --- | --- |
| React + Vite | `http://localhost:8443` | Browser UI and development proxy |
| Node API gateway | `http://127.0.0.1:8000` | `/api` routing and aggregated service health |
| Auth service | `http://127.0.0.1:8001` | Accounts and expiring/revocable sessions |
| Farms service | `http://127.0.0.1:8002` | Farms and user memberships |

Auth and farms are separate Python processes with separate SQLite files: `data/auth.sqlite3` and `data/farms.sqlite3`. Each service initializes its own schema on startup. The farms service validates bearer sessions through the auth service's internal endpoint; the local launcher generates a temporary service-to-service key if `SERVICE_TO_SERVICE_KEY` is not set.

The browser only calls the Node gateway. `GET /api/health` reports gateway, auth, farms, and database status. `POST /api/payments/initiate` safely remains unavailable and does not create a transaction.

To run one component for development, use `corepack pnpm dev:auth`, `corepack pnpm dev:farms`, `corepack pnpm dev:gateway`, or `corepack pnpm dev:frontend`. The auth and farms services need matching `SERVICE_TO_SERVICE_KEY` values and the farms service needs `AUTH_SERVICE_URL`; for normal use, prefer `corepack pnpm dev`, which configures these consistently.

The backend uses only Python's standard library; no Python package installation is required. Optional service ports and database paths are documented in `.env.example`. The SQLite files are local-only and ignored by Git.

This is a mock/demo backend, not a production identity or payment system. It does not send verification email. Do not expose the local services to the public internet. Existing data from the earlier single-database prototype is not automatically migrated.

## Farm operations workspace

The UI captures farm enterprises, activities, issues, and plans. These workspace records are stored in the browser's local storage; they are not yet persisted by the Python farm service. Reports calculate descriptive counts and transparent rule-based watch-outs from those records and optional weather context. No trained AI/ML model is connected, and these cues are not agronomic advice. Live IoT telemetry also requires a physical gateway and is not configured in this demo.

## Test

```powershell
corepack pnpm test
corepack pnpm exec tsc --noEmit
corepack pnpm build
```

Python integration tests use temporary databases and ephemeral loopback ports. Node gateway tests cover forwarding, aggregated/degraded health, unavailable services, bad routes, oversized bodies, and disabled payments.

# Integration status

| Capability | Current implementation |
| --- | --- |
| Frontend | React 19 served by Vite; `/api` requests go through the local Node gateway. |
| API gateway | Node.js HTTP gateway on `127.0.0.1:8000`. Routes auth and farm requests, exposes aggregated health, and returns explicit unavailable errors for payment initiation. |
| Auth microservice | Python standard-library service on `127.0.0.1:8001`. Owns `data/auth.sqlite3`, local registration/login, PBKDF2-SHA256 password hashes, and revocable seven-day bearer sessions. |
| Farms microservice | Python standard-library service on `127.0.0.1:8002`. Owns `data/farms.sqlite3` and farm memberships. It authorizes requests through a private auth-service verification call and never reads the auth database. |
| Weather | Live Open-Meteo current conditions, 24-hour hourly forecast, and seven-day daily forecast for Kayunga. |
| Google Maps | The Fields page embeds a Google map; Maps APIs and farm-location synchronization are not implemented. |
| OpenAI, SMS/OTP, mobile money | Not connected. Payment requests return an explicit unavailable response and are never reported as paid. |

Run all local components with `corepack pnpm dev`; see [README.md](./README.md) for ports, environment options, and test commands. The local orchestrator generates an ephemeral service-to-service key when none is provided. If starting microservices separately, configure the same `SERVICE_TO_SERVICE_KEY` for both Python services and set `AUTH_SERVICE_URL` for the farms service.

SQLite is intended for local mock/demo use only. There is no email verification, production identity provider, or payment processor. Do not expose these services to the public internet.

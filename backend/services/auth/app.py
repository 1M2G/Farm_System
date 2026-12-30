from __future__ import annotations

import logging
import os
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from backend.common.database import SqliteDatabase
from backend.common.http import JsonApiHandler
from backend.services.auth.repository import AuthRepository
from backend.services.auth.service import AuthService


ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DATABASE = ROOT / "data" / "auth.sqlite3"


def create_server(
    host: str,
    port: int,
    database_path: Path,
    internal_service_key: str,
) -> ThreadingHTTPServer:
    database = SqliteDatabase(database_path, Path(__file__).with_name("schema.sql"))
    database.initialize()
    service = AuthService(AuthRepository(database), internal_service_key)

    class AuthRequestHandler(JsonApiHandler):
        def do_GET(self) -> None:
            self.execute(self.route_get)

        def do_POST(self) -> None:
            self.execute(self.route_post)

        def route_get(self) -> None:
            path = urlsplit(self.path).path
            if path == "/health":
                with database.connection() as connection:
                    connection.execute("SELECT 1").fetchone()
                self.send_json(
                    200,
                    {"status": "ok", "service": "auth", "database": "connected"},
                )
                return

            if path == "/api/auth/session":
                user = service.get_session(self.bearer_token() or "")
                self.send_json(200, {"user": user})
                return

            if path == "/internal/verify":
                user = service.verify_internal(
                    self.bearer_token() or "",
                    self.headers.get("X-Service-Key", ""),
                )
                self.send_json(200, {"user": user})
                return

            self.send_json(404, {"error": "Authentication route not found.", "code": "NOT_FOUND"})

        def route_post(self) -> None:
            path = urlsplit(self.path).path
            if path == "/api/auth/register":
                self.send_json(201, service.register(self.read_json()))
                return
            if path == "/api/auth/login":
                self.send_json(200, service.login(self.read_json()))
                return
            if path == "/api/auth/logout":
                service.logout(self.bearer_token() or "")
                self.send_json(200, {"status": "signed_out"})
                return
            self.send_json(404, {"error": "Authentication route not found.", "code": "NOT_FOUND"})

    return ThreadingHTTPServer((host, port), AuthRequestHandler)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    host = os.environ.get("AUTH_SERVICE_HOST", "127.0.0.1")
    port = int(os.environ.get("AUTH_SERVICE_PORT", "8001"))
    database_path = Path(os.environ.get("AUTH_DB_PATH", str(DEFAULT_DATABASE))).resolve()
    internal_service_key = os.environ.get("SERVICE_TO_SERVICE_KEY", "")
    server = create_server(host, port, database_path, internal_service_key)
    logging.info("Auth service listening on http://%s:%s", host, port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        logging.info("Stopping auth service.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

from __future__ import annotations

import logging
import os
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from backend.common.database import SqliteDatabase
from backend.common.http import JsonApiHandler
from backend.services.farms.auth_client import AuthServiceClient
from backend.services.farms.repository import FarmRepository
from backend.services.farms.service import FarmService


ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DATABASE = ROOT / "data" / "farms.sqlite3"


def create_server(
    host: str,
    port: int,
    database_path: Path,
    auth_service_url: str,
    service_key: str,
) -> ThreadingHTTPServer:
    database = SqliteDatabase(database_path, Path(__file__).with_name("schema.sql"))
    database.initialize()
    auth_client = AuthServiceClient(auth_service_url, service_key)
    service = FarmService(FarmRepository(database), auth_client)

    class FarmRequestHandler(JsonApiHandler):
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
                    {"status": "ok", "service": "farms", "database": "connected"},
                )
                return
            if path == "/api/farms":
                farms = service.list_farms(self.bearer_token(required=False))
                self.send_json(200, {"farms": farms})
                return
            self.send_json(404, {"error": "Farm route not found.", "code": "NOT_FOUND"})

        def route_post(self) -> None:
            path = urlsplit(self.path).path
            if path == "/api/farms":
                farm = service.create_farm(
                    self.bearer_token(required=False), self.read_json()
                )
                self.send_json(201, {"farm": farm})
                return
            self.send_json(404, {"error": "Farm route not found.", "code": "NOT_FOUND"})

    return ThreadingHTTPServer((host, port), FarmRequestHandler)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    host = os.environ.get("FARMS_SERVICE_HOST", "127.0.0.1")
    port = int(os.environ.get("FARMS_SERVICE_PORT", "8002"))
    database_path = Path(os.environ.get("FARMS_DB_PATH", str(DEFAULT_DATABASE))).resolve()
    auth_service_url = os.environ.get("AUTH_SERVICE_URL", "http://127.0.0.1:8001")
    service_key = os.environ.get("SERVICE_TO_SERVICE_KEY", "")
    server = create_server(host, port, database_path, auth_service_url, service_key)
    logging.info("Farm service listening on http://%s:%s", host, port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        logging.info("Stopping farm service.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

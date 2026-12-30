from __future__ import annotations

import json
import logging
import sqlite3
from collections.abc import Callable
from http.server import BaseHTTPRequestHandler

from backend.common.errors import ApiError, BadRequest


class JsonApiHandler(BaseHTTPRequestHandler):
    server_version = "FarmMicroservice"
    sys_version = ""
    max_body_size = 4096

    def log_message(self, format_string: str, *args: object) -> None:
        logging.info("%s - %s", self.address_string(), format_string % args)

    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, status: int, payload: dict[str, object]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self) -> dict[str, object]:
        content_type = self.headers.get("Content-Type", "")
        if not content_type.lower().startswith("application/json"):
            raise ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json.")

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise BadRequest("Content-Length must be a valid number.") from error
        if length < 1:
            raise BadRequest("A JSON request body is required.")
        if length > self.max_body_size:
            raise ApiError(413, "REQUEST_TOO_LARGE", "Request body must not exceed 4 KB.")

        try:
            body = json.loads(self.rfile.read(length))
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise BadRequest("Request body must be valid JSON.", "INVALID_JSON") from error
        if not isinstance(body, dict):
            raise BadRequest("Request body must be a JSON object.")
        return body

    def bearer_token(self, required: bool = True) -> str | None:
        authorization = self.headers.get("Authorization", "")
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() == "bearer" and token.strip():
            return token.strip()
        if required:
            raise ApiError(401, "UNAUTHORIZED", "Sign in before accessing this resource.")
        return None

    def execute(self, action: Callable[[], None]) -> None:
        try:
            action()
        except ApiError as error:
            self.send_json(error.status, {"error": error.message, "code": error.code})
        except sqlite3.Error:
            logging.exception("SQLite request failed for %s", self.path)
            self.send_json(
                503,
                {
                    "error": "The service database is temporarily unavailable.",
                    "code": "DATABASE_UNAVAILABLE",
                },
            )
        except Exception:
            logging.exception("Unexpected request failure for %s", self.path)
            self.send_json(
                500,
                {"error": "The request could not be completed.", "code": "INTERNAL_ERROR"},
            )

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.end_headers()

from __future__ import annotations

import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.parse import urlsplit

from backend.common.database import SqliteDatabase
from backend.common.errors import ServiceUnavailable
from backend.services.auth.app import create_server as create_auth_server
from backend.services.farms.auth_client import AuthServiceClient
from backend.services.farms.app import create_server as create_farms_server


class MicroserviceIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.temp_directory = tempfile.TemporaryDirectory()
        cls.directory = Path(cls.temp_directory.name)
        cls.auth_database_path = cls.directory / "auth.sqlite3"
        cls.farms_database_path = cls.directory / "farms.sqlite3"
        cls.service_key = "integration-test-key"
        cls.auth_server = create_auth_server(
            "127.0.0.1", 0, cls.auth_database_path, cls.service_key
        )
        cls.auth_thread = threading.Thread(
            target=cls.auth_server.serve_forever, daemon=True
        )
        cls.auth_thread.start()
        cls.auth_url = f"http://127.0.0.1:{cls.auth_server.server_address[1]}"

        cls.farms_server = create_farms_server(
            "127.0.0.1",
            0,
            cls.farms_database_path,
            cls.auth_url,
            cls.service_key,
        )
        cls.farms_thread = threading.Thread(
            target=cls.farms_server.serve_forever, daemon=True
        )
        cls.farms_thread.start()
        cls.farms_url = f"http://127.0.0.1:{cls.farms_server.server_address[1]}"

    @classmethod
    def tearDownClass(cls) -> None:
        for server in (cls.farms_server, cls.auth_server):
            server.shutdown()
            server.server_close()
        cls.farms_thread.join(timeout=2)
        cls.auth_thread.join(timeout=2)
        cls.temp_directory.cleanup()

    def request(
        self,
        base_url: str,
        method: str,
        path: str,
        body: dict[str, object] | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, dict[str, object]]:
        parsed_url = urlsplit(base_url)
        connection = http.client.HTTPConnection(
            parsed_url.hostname, parsed_url.port, timeout=5
        )
        request_headers = dict(headers or {})
        encoded_body = None
        if body is not None:
            encoded_body = json.dumps(body)
            request_headers["Content-Type"] = "application/json"
        connection.request(method, path, body=encoded_body, headers=request_headers)
        response = connection.getresponse()
        payload = json.loads(response.read() or b"{}")
        status = response.status
        connection.close()
        return status, payload

    def register(self, email: str) -> str:
        status, response = self.request(
            self.auth_url,
            "POST",
            "/api/auth/register",
            {"email": email, "password": "valid-password-123"},
        )
        self.assertEqual(status, 201)
        return str(response["access_token"])

    def test_both_services_report_database_health(self) -> None:
        for service_url, service_name in (
            (self.auth_url, "auth"),
            (self.farms_url, "farms"),
        ):
            with self.subTest(service=service_name):
                status, result = self.request(service_url, "GET", "/health")
                self.assertEqual(status, 200)
                self.assertEqual(result["service"], service_name)
                self.assertEqual(result["database"], "connected")

    def test_registration_login_and_validation_errors(self) -> None:
        token = self.register("Farmer@Example.test")
        status, result = self.request(
            self.auth_url,
            "POST",
            "/api/auth/login",
            {"email": "farmer@example.test", "password": "valid-password-123"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(result["user"]["email"], "farmer@example.test")
        self.assertNotEqual(token, result["access_token"])

        status, bad_credentials = self.request(
            self.auth_url,
            "POST",
            "/api/auth/login",
            {"email": "farmer@example.test", "password": "wrong-password"},
        )
        self.assertEqual(status, 401)
        self.assertEqual(bad_credentials["code"], "UNAUTHORIZED")

        status, duplicate = self.request(
            self.auth_url,
            "POST",
            "/api/auth/register",
            {"email": "farmer@example.test", "password": "valid-password-123"},
        )
        self.assertEqual(status, 409)
        self.assertEqual(duplicate["code"], "EMAIL_IN_USE")

        status, invalid = self.request(
            self.auth_url,
            "POST",
            "/api/auth/register",
            {"email": "bad-email", "password": "short"},
        )
        self.assertEqual(status, 400)
        self.assertEqual(invalid["code"], "INVALID_EMAIL")

    def test_farm_service_checks_auth_and_scopes_records(self) -> None:
        status, unauthorized = self.request(
            self.farms_url, "GET", "/api/farms"
        )
        self.assertEqual(status, 401)
        self.assertEqual(unauthorized["code"], "UNAUTHORIZED")

        first_token = self.register("owner-one@example.test")
        second_token = self.register("owner-two@example.test")
        owner_headers = {"Authorization": f"Bearer {first_token}"}

        status, created = self.request(
            self.farms_url,
            "POST",
            "/api/farms",
            {"name": "  Green Valley  "},
            owner_headers,
        )
        self.assertEqual(status, 201)
        self.assertEqual(created["farm"]["name"], "Green Valley")

        status, listing = self.request(
            self.farms_url, "GET", "/api/farms", headers=owner_headers
        )
        self.assertEqual(status, 200)
        self.assertEqual([farm["name"] for farm in listing["farms"]], ["Green Valley"])

        status, other_listing = self.request(
            self.farms_url,
            "GET",
            "/api/farms",
            headers={"Authorization": f"Bearer {second_token}"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(other_listing["farms"], [])

    def test_logout_revokes_token_across_service_boundary(self) -> None:
        token = self.register("logout@example.test")
        headers = {"Authorization": f"Bearer {token}"}
        status, _ = self.request(self.farms_url, "GET", "/api/farms", headers=headers)
        self.assertEqual(status, 200)

        status, response = self.request(
            self.auth_url, "POST", "/api/auth/logout", headers=headers
        )
        self.assertEqual(status, 200)
        self.assertEqual(response["status"], "signed_out")
        status, rejected = self.request(
            self.farms_url, "GET", "/api/farms", headers=headers
        )
        self.assertEqual(status, 401)
        self.assertEqual(rejected["code"], "UNAUTHORIZED")

    def test_internal_identity_endpoint_requires_service_key(self) -> None:
        token = self.register("internal@example.test")
        status, rejected = self.request(
            self.auth_url,
            "GET",
            "/internal/verify",
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(status, 403)
        self.assertEqual(rejected["code"], "SERVICE_FORBIDDEN")

    def test_service_databases_are_separate(self) -> None:
        self.register("separation@example.test")
        auth_database = SqliteDatabase(
            self.auth_database_path,
            Path(__file__).parents[1] / "services" / "auth" / "schema.sql",
        )
        farms_database = SqliteDatabase(
            self.farms_database_path,
            Path(__file__).parents[1] / "services" / "farms" / "schema.sql",
        )
        with auth_database.connection() as connection:
            auth_tables = {
                row["name"]
                for row in connection.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table'"
                )
            }
        with farms_database.connection() as connection:
            farm_tables = {
                row["name"]
                for row in connection.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table'"
                )
            }
        self.assertIn("users", auth_tables)
        self.assertNotIn("farms", auth_tables)
        self.assertIn("farms", farm_tables)
        self.assertNotIn("users", farm_tables)
        with auth_database.connection() as connection:
            user = connection.execute(
                "SELECT password_hash FROM users WHERE email = ?",
                ("separation@example.test",),
            ).fetchone()
        self.assertTrue(user["password_hash"].startswith("pbkdf2_sha256$"))
        self.assertNotIn("valid-password-123", user["password_hash"])

    def test_auth_service_unavailability_has_actionable_error(self) -> None:
        auth_client = AuthServiceClient(
            "http://127.0.0.1:1", self.service_key, timeout=0.1
        )
        with self.assertRaises(ServiceUnavailable) as raised:
            auth_client.resolve_user("not-a-real-token")
        self.assertEqual(raised.exception.code, "AUTH_SERVICE_UNAVAILABLE")

    def test_invalid_farm_name_has_specific_error(self) -> None:
        token = self.register("farm-validation@example.test")
        for farm_name in (" ", "x" * 101):
            with self.subTest(length=len(farm_name)):
                status, result = self.request(
                    self.farms_url,
                    "POST",
                    "/api/farms",
                    {"name": farm_name},
                    {"Authorization": f"Bearer {token}"},
                )
                self.assertEqual(status, 400)
                self.assertEqual(result["code"], "INVALID_FARM_NAME")


if __name__ == "__main__":
    unittest.main()

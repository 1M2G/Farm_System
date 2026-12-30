from __future__ import annotations

from datetime import datetime, timezone

from backend.common.errors import BadRequest, Unauthorized
from backend.services.farms.auth_client import AuthServiceClient
from backend.services.farms.repository import FarmRecord, FarmRepository


def utc_timestamp() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class FarmService:
    def __init__(
        self, repository: FarmRepository, auth_client: AuthServiceClient
    ) -> None:
        self.repository = repository
        self.auth_client = auth_client

    def list_farms(self, access_token: str | None) -> list[FarmRecord]:
        user = self._require_user(access_token)
        return self.repository.list_for_user(user["id"])

    def create_farm(
        self, access_token: str | None, payload: dict[str, object]
    ) -> FarmRecord:
        user = self._require_user(access_token)
        name = payload.get("name")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
            raise BadRequest(
                "Farm name must contain 1 to 100 characters.", "INVALID_FARM_NAME"
            )
        return self.repository.create_for_user(user["id"], name.strip(), utc_timestamp())

    def _require_user(self, access_token: str | None) -> dict[str, str]:
        if not access_token:
            raise Unauthorized("Sign in before accessing farm records.")
        user = self.auth_client.resolve_user(access_token)
        if user is None:
            raise Unauthorized("Your local session is invalid or expired.")
        return user

from __future__ import annotations

import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from backend.common.errors import ApiError, ServiceUnavailable


class AuthServiceClient:
    def __init__(self, base_url: str, service_key: str, timeout: float = 3.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.service_key = service_key
        self.timeout = timeout

    def resolve_user(self, access_token: str) -> dict[str, str] | None:
        if not self.service_key:
            raise ServiceUnavailable(
                "Farm service is missing its internal authentication key.",
                "AUTH_SERVICE_MISCONFIGURED",
            )

        request = Request(
            f"{self.base_url}/internal/verify",
            headers={
                "Authorization": f"Bearer {access_token}",
                "X-Service-Key": self.service_key,
                "Accept": "application/json",
            },
            method="GET",
        )
        try:
            with urlopen(request, timeout=self.timeout) as response:
                payload = json.loads(response.read())
        except HTTPError as error:
            error.close()
            if error.code == 401:
                return None
            if error.code == 403:
                raise ServiceUnavailable(
                    "Auth service rejected the farm service credentials.",
                    "AUTH_SERVICE_MISCONFIGURED",
                ) from error
            raise ServiceUnavailable(
                "Auth service could not verify the current session.",
                "AUTH_SERVICE_ERROR",
            ) from error
        except (TimeoutError, URLError, OSError) as error:
            raise ServiceUnavailable(
                "Auth service is unavailable; farm data cannot be authorized.",
                "AUTH_SERVICE_UNAVAILABLE",
            ) from error
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise ApiError(
                502,
                "AUTH_SERVICE_INVALID_RESPONSE",
                "Auth service returned an invalid verification response.",
            ) from error

        user = payload.get("user") if isinstance(payload, dict) else None
        if (
            not isinstance(user, dict)
            or not isinstance(user.get("id"), str)
            or not isinstance(user.get("email"), str)
        ):
            raise ApiError(
                502,
                "AUTH_SERVICE_INVALID_RESPONSE",
                "Auth service returned an invalid user identity.",
            )
        return {"id": user["id"], "email": user["email"]}

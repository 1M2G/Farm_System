from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import TypedDict
from uuid import uuid4

from backend.common.errors import ApiError, BadRequest, Unauthorized
from backend.services.auth.repository import AuthRepository, UserRecord


PASSWORD_ROUNDS = 240_000
SESSION_LIFETIME = timedelta(days=7)
EMAIL_PATTERN = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


class AuthSession(TypedDict):
    access_token: str
    user: UserRecord


def utc_timestamp(value: datetime | None = None) -> str:
    return (value or datetime.now(timezone.utc)).isoformat(timespec="seconds").replace("+00:00", "Z")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PASSWORD_ROUNDS
    )
    return f"pbkdf2_sha256${PASSWORD_ROUNDS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algorithm, rounds, salt_hex, digest_hex = stored_hash.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        calculated = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(rounds)
        )
        return hmac.compare_digest(calculated.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class AuthService:
    def __init__(self, repository: AuthRepository, internal_service_key: str) -> None:
        self.repository = repository
        self.internal_service_key = internal_service_key

    def register(self, payload: dict[str, object]) -> AuthSession:
        email, password = self._credentials(payload)
        try:
            user = self.repository.create_user(
                str(uuid4()), email, hash_password(password), utc_timestamp()
            )
        except ValueError as error:
            raise ApiError(409, "EMAIL_IN_USE", str(error)) from error
        return self._create_session(user)

    def login(self, payload: dict[str, object]) -> AuthSession:
        email, password = self._credentials(payload)
        user_row = self.repository.get_user_by_email(email)
        if user_row is None or not verify_password(password, user_row["password_hash"]):
            raise Unauthorized("Email or password is incorrect.")
        return self._create_session({"id": user_row["id"], "email": user_row["email"]})

    def get_session(self, token: str) -> UserRecord:
        user = self.repository.get_user_for_token(token_digest(token), utc_timestamp())
        if user is None:
            raise Unauthorized("Your local session is invalid or expired.")
        return user

    def verify_internal(self, token: str, service_key: str) -> UserRecord:
        if not self.internal_service_key:
            raise ApiError(
                503,
                "INTERNAL_AUTH_DISABLED",
                "Internal service authentication is not configured.",
            )
        if not hmac.compare_digest(service_key, self.internal_service_key):
            raise ApiError(403, "SERVICE_FORBIDDEN", "The calling service is not authorized.")
        return self.get_session(token)

    def logout(self, token: str) -> None:
        self.get_session(token)
        self.repository.revoke_session(token_digest(token))

    @staticmethod
    def _credentials(payload: dict[str, object]) -> tuple[str, str]:
        email_value = payload.get("email")
        password_value = payload.get("password")
        if not isinstance(email_value, str) or not EMAIL_PATTERN.fullmatch(email_value.strip()):
            raise BadRequest("Enter a valid email address.", "INVALID_EMAIL")
        if not isinstance(password_value, str) or not 8 <= len(password_value) <= 1024:
            raise BadRequest(
                "Password must contain 8 to 1024 characters.", "INVALID_PASSWORD"
            )
        return email_value.strip().lower(), password_value

    def _create_session(self, user: UserRecord) -> AuthSession:
        token = secrets.token_urlsafe(32)
        now = datetime.now(timezone.utc)
        self.repository.create_session(
            token_digest(token),
            user["id"],
            utc_timestamp(now + SESSION_LIFETIME),
            utc_timestamp(now),
        )
        return {"access_token": token, "user": user}

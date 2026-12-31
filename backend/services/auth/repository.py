from __future__ import annotations

import sqlite3
from typing import TypedDict

from backend.common.database import SqliteDatabase


class UserRecord(TypedDict):
    id: str
    email: str


class AuthRepository:
    def __init__(self, database: SqliteDatabase) -> None:
        self.database = database

    def create_user(
        self, user_id: str, email: str, password_hash: str, created_at: str
    ) -> UserRecord:
        try:
            with self.database.connection() as connection:
                connection.execute(
                    "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
                    (user_id, email, password_hash, created_at),
                )
        except sqlite3.IntegrityError as error:
            raise ValueError("An account with that email already exists.") from error
        return {"id": user_id, "email": email}

    def get_user_by_email(self, email: str) -> sqlite3.Row | None:
        with self.database.connection() as connection:
            return connection.execute(
                "SELECT id, email, password_hash FROM users WHERE email = ?",
                (email,),
            ).fetchone()

    def create_session(
        self, token_hash: str, user_id: str, expires_at: str, created_at: str
    ) -> None:
        with self.database.connection() as connection:
            connection.execute(
                """
                INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (token_hash, user_id, expires_at, created_at),
            )

    def get_user_for_token(self, token_hash: str, now: str) -> UserRecord | None:
        with self.database.connection() as connection:
            connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
            row = connection.execute(
                """
                SELECT users.id, users.email
                FROM sessions
                JOIN users ON users.id = sessions.user_id
                WHERE sessions.token_hash = ? AND sessions.expires_at > ?
                """,
                (token_hash, now),
            ).fetchone()
        return {"id": row["id"], "email": row["email"]} if row else None

    def revoke_session(self, token_hash: str) -> None:
        with self.database.connection() as connection:
            connection.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))

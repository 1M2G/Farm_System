from __future__ import annotations

import sqlite3
from typing import TypedDict
from uuid import uuid4

from backend.common.database import SqliteDatabase


class FarmRecord(TypedDict):
    id: str
    name: str
    created_at: str
    updated_at: str


class FarmRepository:
    def __init__(self, database: SqliteDatabase) -> None:
        self.database = database

    def list_for_user(self, user_id: str) -> list[FarmRecord]:
        with self.database.connection() as connection:
            rows = connection.execute(
                """
                SELECT farms.id, farms.name, farms.created_at, farms.updated_at
                FROM farms
                JOIN farm_memberships ON farm_memberships.farm_id = farms.id
                WHERE farm_memberships.user_id = ?
                ORDER BY farms.created_at, farms.id
                """,
                (user_id,),
            ).fetchall()
        return [
            {
                "id": row["id"],
                "name": row["name"],
                "created_at": row["created_at"],
                "updated_at": row["updated_at"],
            }
            for row in rows
        ]

    def create_for_user(self, user_id: str, name: str, created_at: str) -> FarmRecord:
        farm_id = str(uuid4())
        with self.database.connection() as connection:
            connection.execute(
                "INSERT INTO farms (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
                (farm_id, name, created_at, created_at),
            )
            connection.execute(
                """
                INSERT INTO farm_memberships (farm_id, user_id, role, created_at)
                VALUES (?, ?, 'owner', ?)
                """,
                (farm_id, user_id, created_at),
            )
            row = connection.execute(
                "SELECT id, name, created_at, updated_at FROM farms WHERE id = ?",
                (farm_id,),
            ).fetchone()
        if row is None:
            raise sqlite3.DatabaseError("Created farm could not be retrieved.")
        return {
            "id": row["id"],
            "name": row["name"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

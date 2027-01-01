import json
import os
import sqlite3
import time
from typing import Any


class MatchStore:
    """SQLite-backed persistence for matches and active game state."""

    def __init__(self, db_path: str | None = None) -> None:
        if db_path is None:
            default_dir = os.path.join(
                os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data"
            )
            db_path = os.environ.get(
                "SMOOTHJAZZ_DB_PATH", os.path.join(default_dir, "smoothjazz.db")
            )
        self.db_path = db_path
        if db_path != ":memory:":
            parent = os.path.dirname(os.path.abspath(db_path))
            if parent:
                os.makedirs(parent, exist_ok=True)
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS matches (
                match_id INTEGER PRIMARY KEY,
                payload TEXT NOT NULL,
                updated_at REAL NOT NULL
            )
            """
        )
        self._conn.commit()

    def save(self, match_id: int, data: dict[str, Any]) -> None:
        payload = json.dumps(data)
        self._conn.execute(
            """
            INSERT INTO matches (match_id, payload, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(match_id) DO UPDATE SET
                payload = excluded.payload,
                updated_at = excluded.updated_at
            """,
            (match_id, payload, time.time()),
        )
        self._conn.commit()

    def load_all(self) -> list[dict[str, Any]]:
        rows = self._conn.execute(
            "SELECT payload FROM matches ORDER BY match_id ASC"
        ).fetchall()
        result: list[dict[str, Any]] = []
        for (payload,) in rows:
            try:
                result.append(json.loads(payload))
            except json.JSONDecodeError:
                continue
        return result

    def delete(self, match_id: int) -> None:
        self._conn.execute("DELETE FROM matches WHERE match_id = ?", (match_id,))
        self._conn.commit()

    def close(self) -> None:
        self._conn.close()

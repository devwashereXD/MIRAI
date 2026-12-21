"""Persistent SQLite memory store for MIRAI across sessions and tasks."""

from __future__ import annotations

import os
import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Iterator, Optional

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "mirai_memory.db"



def _apply_pragmas(conn) -> None:
    for _s in (
        "PRAGMA busy_timeout = 5000",
        "PRAGMA journal_mode = WAL",
        "PRAGMA synchronous = NORMAL",
        "PRAGMA wal_autocheckpoint = 1000",
        "PRAGMA foreign_keys = ON",
    ):
        try:
            conn.execute(_s)
        except Exception:
            pass

class MiraiMemoryStore:
    """Thread-safe lightweight SQLite memory for facts, preferences, and turns."""

    def __init__(self, db_path: Optional[Path | str] = None) -> None:
        env_path = os.getenv("MIRAI_MEMORY_DB", "").strip()
        self.db_path = Path(db_path) if db_path else (Path(env_path) if env_path else DEFAULT_DB_PATH)
        self._init_schema()

    @contextmanager
    def _session(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        _apply_pragmas(conn)
        conn.row_factory = sqlite3.Row
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def _init_schema(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._session() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS memories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    scope TEXT NOT NULL,
                    key TEXT NOT NULL,
                    content TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(scope, key)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS conversation_turns (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    thread_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS agent_tasks (
                    id TEXT PRIMARY KEY,
                    thread_id TEXT NOT NULL,
                    request TEXT NOT NULL,
                    status TEXT NOT NULL,
                    plan_json TEXT NOT NULL DEFAULT '[]',
                    checkpoint_json TEXT NOT NULL DEFAULT '{}',
                    result_json TEXT NOT NULL DEFAULT '{}',
                    error TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS reminders (
                    id TEXT PRIMARY KEY,
                    text TEXT NOT NULL,
                    due_at TEXT NOT NULL,
                    done INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS scheduled_jobs (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    prompt TEXT NOT NULL DEFAULT '',
                    schedule TEXT NOT NULL,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    last_run_at TEXT NOT NULL DEFAULT '',
                    last_result TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                )
                """
            )

    _TASK_TRANSITIONS = {
        "queued": {"running", "paused", "cancelled", "failed"},
        "running": {"awaiting_approval", "paused", "completed", "cancelled", "failed"},
        "awaiting_approval": {"running", "paused", "cancelled", "failed"},
        "paused": {"queued", "running", "cancelled"},
        "completed": set(), "failed": set(), "cancelled": set(),
    }

    @staticmethod
    def _task_from_row(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"], "thread_id": row["thread_id"], "request": row["request"],
            "status": row["status"], "plan": json.loads(row["plan_json"]),
            "checkpoint": json.loads(row["checkpoint_json"]),
            "result": json.loads(row["result_json"]), "error": row["error"],
            "created_at": row["created_at"], "updated_at": row["updated_at"],
        }

    def create_task(self, request: str, thread_id: str = "default") -> dict[str, Any]:
        clean_request = (request or "").strip()[:8000]
        if not clean_request:
            raise ValueError("Task request cannot be empty.")
        task_id = uuid.uuid4().hex
        now = datetime.now().isoformat(timespec="seconds")
        with self._session() as conn:
            conn.execute(
                "INSERT INTO agent_tasks (id, thread_id, request, status, created_at, updated_at) VALUES (?, ?, ?, 'queued', ?, ?)",
                (task_id, (thread_id or "default")[:128], clean_request, now, now),
            )
            row = conn.execute("SELECT * FROM agent_tasks WHERE id = ?", (task_id,)).fetchone()
        return self._task_from_row(row)

    def get_task(self, task_id: str) -> Optional[dict[str, Any]]:
        with self._session() as conn:
            row = conn.execute("SELECT * FROM agent_tasks WHERE id = ?", ((task_id or "")[:64],)).fetchone()
        return self._task_from_row(row) if row else None

    def list_tasks(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._session() as conn:
            rows = conn.execute("SELECT * FROM agent_tasks ORDER BY updated_at DESC LIMIT ?", (max(1, min(int(limit), 100)),)).fetchall()
        return [self._task_from_row(row) for row in rows]

    def list_memories(self, scope: str = "global", limit: int = 50) -> list[dict[str, Any]]:
        with self._session() as conn:
            rows = conn.execute(
                "SELECT scope, key, content, updated_at FROM memories WHERE scope = ? ORDER BY updated_at DESC LIMIT ?",
                ((scope or "global")[:64], max(1, min(int(limit), 100))),
            ).fetchall()
        return [dict(row) for row in rows]

    def delete_memory(self, scope: str, key: str) -> bool:
        with self._session() as conn:
            cur = conn.execute(
                "DELETE FROM memories WHERE scope = ? AND key = ?",
                ((scope or "global")[:64], (key or "")[:128]),
            )
            return cur.rowcount > 0

    @staticmethod
    def _reminder_from_row(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"], "text": row["text"], "due_at": row["due_at"],
            "done": bool(row["done"]), "created_at": row["created_at"],
        }

    def create_reminder(self, text: str, due_at: str) -> dict[str, Any]:
        clean = (text or "").strip()[:2000]
        if not clean:
            raise ValueError("Reminder text cannot be empty.")
        due = datetime.fromisoformat((due_at or "").strip().replace("Z", "+00:00"))
        rid = uuid.uuid4().hex
        now = datetime.now().isoformat(timespec="seconds")
        with self._session() as conn:
            conn.execute(
                "INSERT INTO reminders (id, text, due_at, done, created_at) VALUES (?, ?, ?, 0, ?)",
                (rid, clean, due.isoformat(timespec="seconds"), now),
            )
            row = conn.execute("SELECT * FROM reminders WHERE id = ?", (rid,)).fetchone()
        return self._reminder_from_row(row)

    def list_reminders(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._session() as conn:
            rows = conn.execute(
                "SELECT * FROM reminders ORDER BY due_at ASC LIMIT ?",
                (max(1, min(int(limit), 100)),),
            ).fetchall()
        return [self._reminder_from_row(row) for row in rows]

    def set_reminder_done(self, reminder_id: str, done: bool) -> Optional[dict[str, Any]]:
        with self._session() as conn:
            conn.execute(
                "UPDATE reminders SET done = ? WHERE id = ?",
                (1 if done else 0, (reminder_id or "")[:64]),
            )
            row = conn.execute("SELECT * FROM reminders WHERE id = ?", ((reminder_id or "")[:64],)).fetchone()
        return self._reminder_from_row(row) if row else None

    def delete_reminder(self, reminder_id: str) -> bool:
        with self._session() as conn:
            cur = conn.execute("DELETE FROM reminders WHERE id = ?", ((reminder_id or "")[:64],))
            return cur.rowcount > 0

    @staticmethod
    def _job_from_row(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"], "name": row["name"], "kind": row["kind"], "prompt": row["prompt"],
            "schedule": row["schedule"], "enabled": bool(row["enabled"]),
            "last_run_at": row["last_run_at"], "last_result": row["last_result"],
            "created_at": row["created_at"],
        }

    def create_job(self, name: str, kind: str, prompt: str, schedule: str) -> dict[str, Any]:
        clean_name = (name or "").strip()[:200]
        clean_schedule = (schedule or "").strip()[:120]
        if not clean_name or not clean_schedule:
            raise ValueError("Job name and schedule cannot be empty.")
        clean_kind = kind if kind in {"prompt", "morning_brief"} else "prompt"
        job_id = uuid.uuid4().hex
        now = datetime.now().isoformat(timespec="seconds")
        with self._session() as conn:
            conn.execute(
                "INSERT INTO scheduled_jobs (id, name, kind, prompt, schedule, enabled, last_run_at, last_result, created_at) VALUES (?, ?, ?, ?, ?, 1, '', '', ?)",
                (job_id, clean_name, clean_kind, (prompt or "")[:4000], clean_schedule, now),
            )
            row = conn.execute("SELECT * FROM scheduled_jobs WHERE id = ?", (job_id,)).fetchone()
        return self._job_from_row(row)

    def list_jobs(self) -> list[dict[str, Any]]:
        with self._session() as conn:
            rows = conn.execute("SELECT * FROM scheduled_jobs ORDER BY created_at DESC").fetchall()
        return [self._job_from_row(row) for row in rows]

    def delete_job(self, job_id: str) -> bool:
        with self._session() as conn:
            cur = conn.execute("DELETE FROM scheduled_jobs WHERE id = ?", ((job_id or "")[:64],))
            return cur.rowcount > 0

    def record_job_run(self, job_id: str, result_text: str, disable_once: bool = False) -> Optional[dict[str, Any]]:
        now = datetime.now().isoformat(timespec="seconds")
        with self._session() as conn:
            if disable_once:
                conn.execute(
                    "UPDATE scheduled_jobs SET last_run_at = ?, last_result = ?, enabled = 0 WHERE id = ?",
                    (now, (result_text or "")[:500], (job_id or "")[:64]),
                )
            else:
                conn.execute(
                    "UPDATE scheduled_jobs SET last_run_at = ?, last_result = ? WHERE id = ?",
                    (now, (result_text or "")[:500], (job_id or "")[:64]),
                )
            row = conn.execute("SELECT * FROM scheduled_jobs WHERE id = ?", ((job_id or "")[:64],)).fetchone()
        return self._job_from_row(row) if row else None

    def update_task(self, task_id: str, *, status: Optional[str] = None, plan: Any = None,
                    checkpoint: Any = None, result: Any = None, error: Optional[str] = None) -> Optional[dict[str, Any]]:
        now = datetime.now().isoformat(timespec="seconds")
        with self._session() as conn:
            row = conn.execute("SELECT * FROM agent_tasks WHERE id = ?", ((task_id or "")[:64],)).fetchone()
            if not row:
                return None
            if status is not None and status != row["status"]:
                if status not in self._TASK_TRANSITIONS.get(row["status"], set()):
                    raise ValueError(f"Invalid task transition: {row['status']} -> {status}")
            conn.execute(
                "UPDATE agent_tasks SET status = ?, plan_json = ?, checkpoint_json = ?, result_json = ?, error = ?, updated_at = ? WHERE id = ?",
                (status or row["status"], json.dumps(plan, ensure_ascii=False) if plan is not None else row["plan_json"],
                 json.dumps(checkpoint, ensure_ascii=False) if checkpoint is not None else row["checkpoint_json"],
                 json.dumps(result, ensure_ascii=False) if result is not None else row["result_json"],
                 (error[:2000] if error is not None else row["error"]), now, task_id),
            )
            updated = conn.execute("SELECT * FROM agent_tasks WHERE id = ?", (task_id,)).fetchone()
        return self._task_from_row(updated)

    def store_memory(self, key: str, content: str, scope: str = "global") -> dict[str, Any]:
        clean_scope = (scope or "global").strip()[:64]
        clean_key = key.strip()[:128]
        clean_content = content.strip()[:2000]
        if not clean_key or not clean_content:
            return {"ok": False, "error": "Empty key or content."}
        now = datetime.now().isoformat(timespec="seconds")
        with self._session() as conn:
            conn.execute(
                """
                INSERT INTO memories (scope, key, content, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(scope, key) DO UPDATE SET
                    content = excluded.content,
                    updated_at = excluded.updated_at
                """,
                (clean_scope, clean_key, clean_content, now, now),
            )
        return {"ok": True, "scope": clean_scope, "key": clean_key, "updated_at": now}

    def recall_memory(
        self, query: str = "", scope: Optional[str] = None, limit: int = 8
    ) -> list[dict[str, str]]:
        q = (query or "").strip().lower()
        tokens = [t for t in q.split() if len(t) >= 2]
        with self._session() as conn:
            if scope:
                rows = conn.execute(
                    "SELECT scope, key, content, updated_at FROM memories WHERE scope = ? ORDER BY updated_at DESC LIMIT 64",
                    (scope.strip(),),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT scope, key, content, updated_at FROM memories ORDER BY updated_at DESC LIMIT 64"
                ).fetchall()

        scored: list[tuple[int, dict[str, str]]] = []
        for row in rows:
            hay = f"{row['key']} {row['content']} {row['scope']}".lower()
            score = sum(2 if tok in row["key"].lower() else 1 for tok in tokens if tok in hay) if tokens else 1
            if not tokens or score > 0:
                scored.append(
                    (
                        score,
                        {
                            "scope": row["scope"],
                            "key": row["key"],
                            "content": row["content"],
                            "updated_at": row["updated_at"],
                        },
                    )
                )
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [item for _, item in scored[:limit]]

    def append_turn(self, thread_id: str, role: str, content: str, mode: str = "astra") -> None:
        clean = (content or "").strip()
        if not clean:
            return
        now = datetime.now().isoformat(timespec="seconds")
        with self._session() as conn:
            conn.execute(
                "INSERT INTO conversation_turns (thread_id, role, content, mode, created_at) VALUES (?, ?, ?, ?, ?)",
                ((thread_id or "default")[:64], role[:24], clean[:4000], mode[:24], now),
            )

    def recent_turns(self, limit: int = 40) -> list[dict[str, Any]]:
        """Most recent conversation turns (oldest-first) for reflection passes."""
        with self._session() as conn:
            rows = conn.execute(
                "SELECT thread_id, role, content, mode, created_at FROM conversation_turns "
                "ORDER BY id DESC LIMIT ?",
                (max(1, min(200, limit)),),
            ).fetchall()
        return [dict(r) for r in reversed(rows)]

    def count_memories(self) -> int:
        with self._session() as conn:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM memories").fetchone()
            return int(row["cnt"]) if row else 0

# BACKEND/gate.py
"""MIRAI Gate - SQLite approval gate for CONFIRM_WRITE actions.

Any write-tier action must obtain ``require_approval`` then ``resolve_approval(True)``
before ``assert_approved`` will let it through.
"""
import json
import sqlite3
import time
import uuid

DEFAULT_DB = "mirai.db"


def _conn(db_path: str = DEFAULT_DB):
    conn = sqlite3.connect(db_path)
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
    return conn


def init_gate_db(db_path: str = DEFAULT_DB) -> None:
    with _conn(db_path) as c:
        c.execute(
            "CREATE TABLE IF NOT EXISTS approvals("
            "id TEXT PRIMARY KEY,"
            "role TEXT,"
            "action TEXT,"
            "payload_json TEXT,"
            "status TEXT,"
            "created_at INT,"
            "resolved_at INT)"
        )


def require_approval(role: str, action: str, payload: dict, db_path: str = DEFAULT_DB) -> str:
    init_gate_db(db_path)
    aid = uuid.uuid4().hex[:12]
    with _conn(db_path) as c:
        c.execute(
            "INSERT INTO approvals VALUES(?,?,?,?,?,?,NULL)",
            (aid, role, action, json.dumps(payload), "pending", int(time.time())),
        )
    return aid


def resolve_approval(approval_id: str, approved: bool, db_path: str = DEFAULT_DB) -> dict:
    init_gate_db(db_path)
    with _conn(db_path) as c:
        c.execute(
            "UPDATE approvals SET status=?,resolved_at=? WHERE id=?",
            ("approved" if approved else "denied", int(time.time()), approval_id),
        )
    return get_approval(approval_id, db_path) or {"id": approval_id, "status": "missing"}


def get_approval(approval_id: str, db_path: str = DEFAULT_DB) -> dict | None:
    init_gate_db(db_path)
    with _conn(db_path) as c:
        c.row_factory = sqlite3.Row
        r = c.execute("SELECT * FROM approvals WHERE id=?", (approval_id,)).fetchone()
    return dict(r) if r else None


BLOCKED_PATTERNS = (
    "format ",
    "del /",
    "erase ",
    "rmdir /s",
    "rm -rf",
    "rd /s",
    "diskpart",
    "bcdedit",
    "reg delete",
    ".env",
    "kill-switch",
    "kill_switch",
    "mirai.db",
    "os._exit",
    "shutdown",
)


def is_blocked_action(action: str, payload: dict | None = None) -> bool:
    """Hard-reject list (Phase 6): destructive/secret actions are never approvable."""
    haystack = f"{action or ''} {json.dumps(payload or {})}".lower()
    return any(pat in haystack for pat in BLOCKED_PATTERNS)


def list_pending(db_path: str = DEFAULT_DB) -> list[dict]:
    init_gate_db(db_path)
    with _conn(db_path) as c:
        c.row_factory = sqlite3.Row
        rows = c.execute("SELECT * FROM approvals WHERE status='pending' ORDER BY created_at").fetchall()
    return [dict(r) for r in rows]


def assert_approved(approval_id: str | None, db_path: str = DEFAULT_DB) -> bool:
    rec = get_approval(approval_id, db_path) if approval_id else None
    if not rec or rec.get("status") != "approved":
        raise PermissionError(f"Approval required: {approval_id}")
    return True

"""Obsidian-style vault storage for MIRAI departments.

SQLite WAL + FTS5 behind a markdown vault. Stdlib only.
"""

from __future__ import annotations

import json
import os
import sqlite3
import time
import uuid
from typing import Any

# One canonical database at the project root, no matter which folder the
# process was started from (uvicorn runs from BACKEND/, scripts run from root).
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DB = os.path.join(PROJECT_ROOT, "mirai.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS nodes (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    dept TEXT,
    lane TEXT,
    title TEXT NOT NULL,
    path TEXT UNIQUE,
    body TEXT NOT NULL,
    meta_json TEXT DEFAULT '{}',
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS edges (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    target_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    relation TEXT NOT NULL,
    weight REAL DEFAULT 1.0
);

CREATE TABLE IF NOT EXISTS tags (
    node_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (node_id, tag)
);

CREATE VIRTUAL TABLE IF NOT EXISTS nodes_fts USING fts5(
    node_id UNINDEXED,
    title,
    body,
    tokenize='unicode61'
);

CREATE INDEX IF NOT EXISTS idx_nodes_dept ON nodes(dept);
CREATE INDEX IF NOT EXISTS idx_nodes_kind ON nodes(kind);
CREATE INDEX IF NOT EXISTS idx_edges_source ON edges(source_id);
CREATE INDEX IF NOT EXISTS idx_edges_target ON edges(target_id);
CREATE INDEX IF NOT EXISTS idx_tags_tag ON tags(tag);
"""


try:
    from db_schema import apply_pragmas as _apply_pragmas, begin_immediate as _begin_immediate
except Exception:  # standalone use
    def _apply_pragmas(conn):
        for _s in ("PRAGMA busy_timeout = 5000", "PRAGMA journal_mode = WAL", "PRAGMA synchronous = NORMAL", "PRAGMA wal_autocheckpoint = 1000", "PRAGMA foreign_keys = ON"):
            conn.execute(_s)
    def _begin_immediate(conn):
        try:
            conn.execute("BEGIN IMMEDIATE")
        except Exception:
            pass

def _connect(db_path: str) -> sqlite3.Connection:  # pragmas applied by db_schema helper below
    if db_path != ":memory:":
        parent = os.path.dirname(os.path.abspath(db_path))
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=15.0)
    conn.row_factory = sqlite3.Row
    _apply_pragmas(conn)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn


def init_vault_db(db_path: str = DEFAULT_DB) -> None:
    """Create tables, indexes and the FTS5 index."""
    conn = _connect(db_path)
    try:
        conn.executescript(SCHEMA)
        conn.commit()
    finally:
        conn.close()


def _now() -> int:
    return int(time.time())


def upsert_node(
    db_path: str,
    node: dict,
    tags: list[str] | None = None,
    edges: list[tuple[str, str]] | None = None,
) -> str:
    """Insert or update one node, refresh FTS, replace tags and outgoing edges.

    `edges` is a list of (target_id, relation) pairs.
    """
    node_id = node.get("id") or uuid.uuid4().hex
    title = (node.get("title") or "").strip() or node_id
    body = node.get("body") or ""
    meta = node.get("meta_json")
    if meta is None:
        meta = json.dumps(node.get("meta") or {})
    elif not isinstance(meta, str):
        meta = json.dumps(meta)

    conn = _connect(db_path)
    try:
        _begin_immediate(conn)
        conn.execute(
            """
            INSERT INTO nodes (id, kind, dept, lane, title, path, body, meta_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                kind=excluded.kind,
                dept=excluded.dept,
                lane=excluded.lane,
                title=excluded.title,
                path=excluded.path,
                body=excluded.body,
                meta_json=excluded.meta_json,
                updated_at=excluded.updated_at
            """,
            (
                node_id,
                node.get("kind", "note"),
                node.get("dept"),
                node.get("lane"),
                title,
                node.get("path"),
                body,
                meta,
                _now(),
            ),
        )

        conn.execute("DELETE FROM nodes_fts WHERE node_id = ?", (node_id,))
        conn.execute(
            "INSERT INTO nodes_fts (node_id, title, body) VALUES (?, ?, ?)",
            (node_id, title, body),
        )

        conn.execute("DELETE FROM tags WHERE node_id = ?", (node_id,))
        for tag in sorted({t.strip().lower() for t in (tags or []) if t.strip()}):
            conn.execute(
                "INSERT OR IGNORE INTO tags (node_id, tag) VALUES (?, ?)",
                (node_id, tag),
            )

        conn.execute("DELETE FROM edges WHERE source_id = ?", (node_id,))
        for target_id, relation in edges or []:
            if not target_id or target_id == node_id:
                continue
            exists = conn.execute(
                "SELECT 1 FROM nodes WHERE id = ?", (target_id,)
            ).fetchone()
            if not exists:
                continue
            conn.execute(
                "INSERT INTO edges (id, source_id, target_id, relation, weight) VALUES (?, ?, ?, ?, ?)",
                (uuid.uuid4().hex, node_id, target_id, relation, 1.0),
            )

        conn.commit()
    finally:
        conn.close()
    return node_id


def get_node(db_path: str, node_id: str) -> dict | None:
    conn = _connect(db_path)
    try:
        row = conn.execute("SELECT * FROM nodes WHERE id = ?", (node_id,)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def search_nodes(
    db_path: str,
    query: str,
    dept: str | None = None,
    limit: int = 10,
) -> list[dict]:
    """FTS5 search, optionally narrowed to one department."""
    q = (query or "").strip()
    if not q:
        return []

    # Quote each token so FTS5 treats user input as words, not operators.
    tokens = [t for t in q.replace('"', " ").split() if t]
    if not tokens:
        return []
    match = " OR ".join(f'"{t}"' for t in tokens[:12])

    sql = [
        "SELECT n.*, bm25(nodes_fts) AS rank",
        "FROM nodes_fts",
        "JOIN nodes n ON n.id = nodes_fts.node_id",
        "WHERE nodes_fts MATCH ?",
    ]
    params: list[Any] = [match]
    if dept:
        sql.append("AND n.dept = ?")
        params.append(dept)
    sql.append("ORDER BY rank LIMIT ?")
    params.append(int(limit))

    conn = _connect(db_path)
    try:
        try:
            rows = conn.execute(" ".join(sql), params).fetchall()
        except sqlite3.OperationalError:
            # Fall back to a LIKE scan if FTS5 rejects the query shape.
            like = f"%{q}%"
            rows = conn.execute(
                "SELECT * FROM nodes WHERE title LIKE ? OR body LIKE ? LIMIT ?",
                (like, like, int(limit)),
            ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def replace_edges(db_path: str, source_id: str, edges: list[tuple[str, str]]) -> int:
    """Replace all outgoing edges for one node. Returns how many were written."""
    conn = _connect(db_path)
    try:
        conn.execute("DELETE FROM edges WHERE source_id = ?", (source_id,))
        written = 0
        for target_id, relation in edges:
            if not target_id or target_id == source_id:
                continue
            exists = conn.execute(
                "SELECT 1 FROM nodes WHERE id = ?", (target_id,)
            ).fetchone()
            if not exists:
                continue
            conn.execute(
                "INSERT INTO edges (id, source_id, target_id, relation, weight) VALUES (?, ?, ?, ?, ?)",
                (uuid.uuid4().hex, source_id, target_id, relation, 1.0),
            )
            written += 1
        conn.commit()
        return written
    finally:
        conn.close()


def query_graph(
    db_path: str,
    dept: str | None = None,
    tag: str | None = None,
) -> dict:
    """Return {"nodes": [...], "edges": [...]} for the React graph canvas."""
    conn = _connect(db_path)
    try:
        sql = "SELECT id, kind, dept, lane, title, path FROM nodes"
        params: list[Any] = []
        if dept:
            sql += " WHERE dept = ?"
            params.append(dept)
        elif tag:
            sql = (
                "SELECT n.id, n.kind, n.dept, n.lane, n.title, n.path "
                "FROM nodes n JOIN tags t ON t.node_id = n.id WHERE t.tag = ?"
            )
            params.append(tag.lower())

        nodes = [dict(r) for r in conn.execute(sql, params).fetchall()]
        ids = {n["id"] for n in nodes}

        edges = []
        if ids:
            for row in conn.execute(
                "SELECT source_id, target_id, relation FROM edges"
            ).fetchall():
                if row["source_id"] in ids and row["target_id"] in ids:
                    edges.append(dict(row))

        return {"nodes": nodes, "edges": edges}
    finally:
        conn.close()


def list_repos(
    db_path: str,
    dept: str | None = None,
    lane: str | None = None,
    limit: int = 50,
) -> list[dict]:
    """Repo nodes, optionally narrowed to one department and one lane."""
    sql = "SELECT * FROM nodes WHERE kind='repo'"
    params: list[Any] = []
    if dept:
        sql += " AND dept = ?"
        params.append(dept)
    if lane:
        sql += " AND lane = ?"
        params.append(lane)
    sql += " ORDER BY title COLLATE NOCASE LIMIT ?"
    params.append(int(limit))

    conn = _connect(db_path)
    try:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


def department_counts(db_path: str) -> dict:
    """Per-department node and gated counts."""
    conn = _connect(db_path)
    try:
        rows = conn.execute(
            "SELECT dept, COUNT(*) AS n FROM nodes WHERE kind='repo' AND dept IS NOT NULL GROUP BY dept"
        ).fetchall()
        return {r["dept"]: r["n"] for r in rows}
    finally:
        conn.close()

"""SQLite WAL + FTS5 brain store for MIRAI nodes and edges."""

from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


DEFAULT_DB_PATH = Path(__file__).resolve().parent / "mirai_brain.db"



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

class MiraiBrainStore:
    """Persistent SQLite WAL + FTS5 memory for nodes, edges, and full-text search."""

    def __init__(self, db_path: Optional[Path | str] = None) -> None:
        env_path = (
            os.getenv("MIRAI_BRAIN_DB", "").strip()
            if os.getenv("MIRAI_BRAIN_DB")
            else None
        )
        self.db_path = Path(db_path) if db_path else (Path(env_path) if env_path else DEFAULT_DB_PATH)
        self._init_schema()

    @contextmanager
    def _session(self) -> sqlite3.Connection:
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
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS nodes (
                    id TEXT PRIMARY KEY,
                    kind TEXT NOT NULL CHECK(kind IN ('note','message','repo')),
                    title TEXT NOT NULL,
                    body TEXT,
                    meta_json TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS edges (
                    id TEXT PRIMARY KEY,
                    from_id TEXT NOT NULL,
                    relation TEXT NOT NULL CHECK(relation IN ('vein_next','cites_repo','link')),
                    to_id TEXT NOT NULL,
                    meta_json TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE VIRTUAL TABLE IF NOT EXISTS nodes_fts USING fts5(
                    node_id UNINDEXED,
                    content,
                    tokenize='unicode61'
                );

                CREATE TRIGGER IF NOT EXISTS nodes_fts_insert AFTER INSERT ON nodes BEGIN
                    INSERT INTO nodes_fts (node_id, content) VALUES (new.id, new.title || ' ' || COALESCE(new.body, '') || ' ' || COALESCE(new.meta_json, ''));
                END;

                CREATE TRIGGER IF NOT EXISTS nodes_fts_update AFTER UPDATE ON nodes BEGIN
                    DELETE FROM nodes_fts WHERE node_id = new.id;
                    INSERT INTO nodes_fts (node_id, content) VALUES (new.id, new.title || ' ' || COALESCE(new.body, '') || ' ' || COALESCE(new.meta_json, ''));
                END;

                CREATE TRIGGER IF NOT EXISTS nodes_fts_delete AFTER DELETE ON nodes BEGIN
                    DELETE FROM nodes_fts WHERE node_id = old.id;
                END;
                """
            )

    # ---- Nodes ----

    def create_node(
        self,
        kind: str,
        title: str,
        body: str = "",
        meta_json: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Create a new node and return its dict representation."""
        if kind not in ("note", "message", "repo"):
            raise ValueError(f"Invalid kind '{kind}'. Must be one of: note, message, repo")
        node_id = uuid.uuid4().hex
        now = datetime.now().isoformat(timespec="seconds")
        meta = json.dumps(meta_json or {}, ensure_ascii=False)
        with self._session() as conn:
            conn.execute(
                """
                INSERT INTO nodes (id, kind, title, body, meta_json, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (node_id, kind, title, body, meta, now, now),
            )
            # FTS trigger will insert automatically
            row = conn.execute("SELECT * FROM nodes WHERE id = ?", (node_id,)).fetchone()
        return self._row_to_node(row)  # type: ignore[return-value]

    def list_nodes(
        self,
        kind: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        """List nodes, optionally filtered by kind."""
        with self._session() as conn:
            if kind:
                rows = conn.execute(
                    """
                    SELECT * FROM nodes WHERE kind = ?
                    ORDER BY updated_at DESC LIMIT ? OFFSET ?
                    """,
                    (kind, limit, offset),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM nodes ORDER BY updated_at DESC LIMIT ? OFFSET ?
                    """,
                    (limit, offset),
                ).fetchall()
        return [self._row_to_node(row) for row in rows]

    def update_node(
        self,
        node_id: str,
        title: Optional[str] = None,
        body: Optional[str] = None,
        meta_json: Optional[Dict[str, Any]] = None,
    ) -> Optional[Dict[str, Any]]:
        """Update a node's fields and return the updated dict, or None if not found."""
        node_id = node_id[:64]  # sanitize
        # Check existence
        with self._session() as conn:
            row = conn.execute("SELECT * FROM nodes WHERE id = ?", (node_id,)).fetchone()
            if not row:
                return None
            # Build dynamic update
            sets = []
            params = []
            if title is not None:
                sets.append("title = ?")
                params.append(title)
            if body is not None:
                sets.append("body = ?")
                params.append(body)
            if meta_json is not None:
                sets.append("meta_json = ?")
                params.append(json.dumps(meta_json, ensure_ascii=False))
            if not sets:
                return self._row_to_node(row)
            params.append(datetime.now().isoformat(timespec="seconds"))
            params.append(node_id)
            conn.execute(
                f"""
                UPDATE nodes SET {', '.join(sets)}, updated_at = ?
                WHERE id = ?
                """,
                params,
            )
            row = conn.execute("SELECT * FROM nodes WHERE id = ?", (node_id,)).fetchone()
        return self._row_to_node(row)

    def delete_node(self, node_id: str) -> bool:
        """Delete a node by id. Cascades to edges and FTS. Returns True if deleted."""
        node_id = node_id[:64]
        with self._session() as conn:
            row = conn.execute("SELECT * FROM nodes WHERE id = ?", (node_id,)).fetchone()
            if not row:
                return False
            conn.execute("DELETE FROM nodes WHERE id = ?", (node_id,))
        return True

    # ---- Edges ----

    def link_nodes(
        self,
        from_id: str,
        to_id: str,
        relation: str,
        meta_json: Optional[Dict[str, Any]] = None,
    ) -> Optional[Dict[str, Any]]:
        """Create an edge from from_id to to_id with the given relation type."""
        if relation not in ("vein_next", "cites_repo", "link"):
            raise ValueError(f"Invalid relation '{relation}'. Must be one of: vein_next, cites_repo, link")
        from_id = from_id[:64]
        to_id = to_id[:64]
        # Validate both nodes exist
        with self._session() as conn:
            from_exists = conn.execute(
                "SELECT 1 FROM nodes WHERE id = ?", (from_id,)
            ).fetchone()
            to_exists = conn.execute(
                "SELECT 1 FROM nodes WHERE id = ?", (to_id,)
            ).fetchone()
            if not from_exists or not to_exists:
                return None
            edge_id = uuid.uuid4().hex
            now = datetime.now().isoformat(timespec="seconds")
            meta = json.dumps(meta_json or {}, ensure_ascii=False)
            conn.execute(
                """
                INSERT INTO edges (id, from_id, relation, to_id, meta_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (edge_id, from_id, relation, to_id, meta, now),
            )
            row = conn.execute("SELECT * FROM edges WHERE id = ?", (edge_id,)).fetchone()
        return self._row_to_edge(row)  # type: ignore[return-value]

    def list_edges(
        self,
        from_id: Optional[str] = None,
        to_id: Optional[str] = None,
        relation: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        """List edges, optionally filtered by from_id, to_id, or relation."""
        with self._session() as conn:
            qs = ["SELECT * FROM edges WHERE 1=1"]
            params: List[Any] = []
            if from_id:
                qs.append("AND from_id = ?")
                params.append(from_id)
            if to_id:
                qs.append("AND to_id = ?")
                params.append(to_id)
            if relation:
                qs.append("AND relation = ?")
                params.append(relation)
            qs.append("ORDER BY created_at DESC LIMIT ? OFFSET ?")
            params.extend([limit, offset])
            rows = conn.execute(" ".join(qs), params).fetchall()
        return [self._row_to_edge(row) for row in rows]

    def _row_to_node(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "kind": row["kind"],
            "title": row["title"],
            "body": row["body"],
            "meta_json": json.loads(row["meta_json"]) if row["meta_json"] else {},
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def _row_to_edge(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "from_id": row["from_id"],
            "relation": row["relation"],
            "to_id": row["to_id"],
            "meta_json": json.loads(row["meta_json"]) if row["meta_json"] else {},
            "created_at": row["created_at"],
        }

    # ---- Full-text search ----

    def search(self, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        """FTS5 search across node titles, bodies, and meta_json. Returns node dicts."""
        q = (query or "").strip()
        if not q:
            return []
        with self._session() as conn:
            rows = conn.execute(
                """
                SELECT n.*, rank
                FROM nodes_fts
                JOIN nodes n ON node_id = n.id
                WHERE nodes_fts MATCH ?
                ORDER BY rank
                LIMIT ?"""
                ,
                (q, limit),
            ).fetchall()
        return [self._row_to_node(row) for row in rows]

    # ---- Graph (nodes + edges) ----

    def graph(
        self, node_ids: Optional[List[str]] = None, edge_filter: Optional[Dict[str, str]] = None
    ) -> Dict[str, Any]:
        """Return nodes and edges forming a graph subgraph.

        node_ids: optional list of node ids to restrict to.
        edge_filter: optional dict with 'from_id' and/or 'to_id' to narrow edges.
        """
        with self._session() as conn:
            # Build node query
            node_qs = "SELECT * FROM nodes"
            node_params: List[Any] = []
            if node_ids:
                placeholders = ",".join(["?"] * len(node_ids))
                node_qs += f" WHERE id IN ({placeholders})"
                node_params = node_ids
            node_qs += " ORDER BY updated_at DESC"
            node_rows = conn.execute(node_qs, node_params).fetchall()
            nodes = [self._row_to_node(row) for row in node_rows]

            # Build edge query
            edge_qs = "SELECT * FROM edges WHERE 1=1"
            edge_params: List[Any] = []
            if node_ids:
                p_ph = ",".join(["?"] * len(node_ids))
                edge_qs += f" AND (from_id IN ({p_ph}) OR to_id IN ({p_ph}))"
                edge_params = node_ids
            if edge_filter:
                if "from_id" in edge_filter:
                    edge_qs += " AND from_id = ?"
                    edge_params.append(edge_filter["from_id"])
                if "to_id" in edge_filter:
                    edge_qs += " AND to_id = ?"
                    edge_params.append(edge_filter["to_id"])
            edge_qs += " ORDER BY created_at DESC"
            edge_rows = conn.execute(edge_qs, edge_params).fetchall()
            edges = [self._row_to_edge(row) for row in edge_rows]

        return {"nodes": nodes, "edges": edges}


import os


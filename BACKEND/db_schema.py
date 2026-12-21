"""MIRAI schema loader and provider registry.

`init_schema()` applies BACKEND/schema.sql so every table exists, then seeds the
provider rows. Nothing here requires a key: MIRAI registers NVIDIA NIM with an
empty key, keeps answering without one, and switches on the moment a key lands.

Add the key later, either way:
    python BACKEND/db_schema.py --set-key nvidia-nim nvapi-...
    setx NVIDIA_API_KEY nvapi-...

The environment variable always wins over a key stored in the database.
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
import time

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

DEFAULT_DB = os.path.join(_ROOT, "mirai.db")
SCHEMA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "schema.sql")

def _env_enabled(name: str, default: bool = True) -> bool:
    raw = os.getenv(name, "").strip().lower()
    if not raw:
        return default
    return raw not in {"false", "0", "no", "off"}


# Empty api_key on purpose. api_key_env is the preferred source.
DEFAULT_PROVIDERS = [
    {
        "id": "p_nvidia_nim",
        "name": "nvidia-nim",
        "kind": "openai-compatible",
        "base_url": "https://integrate.api.nvidia.com/v1",
        "model": "nvidia/nemotron-3.5-lightning-30b-a3b",
        "api_key_env": "NVIDIA_API_KEY",
        "is_default": 1,
        "enabled": 1 if _env_enabled("ENABLE_NVIDIA_NIM") else 0,
    },
    {
        "id": "p_nvidia_nim_alt",
        "name": "nvidia-nim-nano",
        "kind": "openai-compatible",
        "base_url": "https://integrate.api.nvidia.com/v1",
        "model": "nvidia/nvidia-nemotron-nano-9b-v2",
        "api_key_env": "NVIDIA_API_KEY",
        "is_default": 0,
        "enabled": 1 if _env_enabled("ENABLE_NVIDIA_NIM") else 0,
    },
    {
        "id": "p_openrouter",
        "name": "openrouter",
        "kind": "openai-compatible",
        "base_url": os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").strip().rstrip("/")
        or "https://openrouter.ai/api/v1",
        "model": os.getenv("OPENROUTER_MODEL", "").strip(),
        "api_key_env": "OPENROUTER_API_KEY",
        "is_default": 0,
        "enabled": 1 if _env_enabled("ENABLE_OPENROUTER") else 0,
    },
    {
        "id": "p_gemini",
        "name": "gemini",
        "kind": "openai-compatible",
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai",
        "model": os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash",
        "api_key_env": "GEMINI_API_KEY",
        "is_default": 0,
        "enabled": 1 if _env_enabled("ENABLE_GEMINI") else 0,
    },
    {
        # Local OmniRoute gateway key (not a provider key; providers stay inside OmniRoute).
        "id": "p_omniroute",
        "name": "omniroute",
        "kind": "openai-compatible",
        "base_url": os.getenv("OMNIROUTE_BASE_URL", "http://127.0.0.1:20128/v1").strip().rstrip("/")
        or "http://127.0.0.1:20128/v1",
        "model": "",
        "api_key_env": "OMNIROUTE_API_KEY",
        "is_default": 0,
        "enabled": 1 if _env_enabled("ENABLE_OMNIROUTE") else 0,
    },
]


def _unused_connect_stub() -> None:
    pass


def apply_pragmas(conn) -> None:
    """Canonical per-connection PRAGMAs (Phase 2 hardening): WAL + busy timeout."""
    for stmt in (
        "PRAGMA busy_timeout = 5000",
        "PRAGMA journal_mode = WAL",
        "PRAGMA synchronous = NORMAL",
        "PRAGMA wal_autocheckpoint = 1000",
        "PRAGMA foreign_keys = ON",
    ):
        conn.execute(stmt)


def begin_immediate(conn) -> None:
    """Start a write transaction immediately (avoid SQLITE_BUSY_SNAPSHOT races)."""
    try:
        conn.execute("BEGIN IMMEDIATE")
    except Exception:
        pass

def connect(db_path: str = DEFAULT_DB) -> sqlite3.Connection:
    parent = os.path.dirname(os.path.abspath(db_path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=15.0)
    conn.row_factory = sqlite3.Row
    apply_pragmas(conn)
    apply_pragmas(conn)
    return conn


def init_schema(db_path: str = DEFAULT_DB, seed: bool = True) -> dict:
    """Apply schema.sql, then make sure the default providers exist."""
    with open(SCHEMA_FILE, encoding="utf-8") as fh:
        sql = fh.read()

    conn = connect(db_path)
    try:
        conn.executescript(sql)
        conn.commit()
        if seed:
            seeded = _seed_providers(conn)
        else:
            seeded = 0
        tables = [
            r["name"]
            for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
                " AND name NOT LIKE 'sqlite_%' ORDER BY name"
            ).fetchall()
        ]
    finally:
        conn.close()

    return {"db": db_path, "providers_seeded": seeded, "tables": tables}


def _seed_providers(conn: sqlite3.Connection) -> int:
    """Insert missing provider rows without touching an existing key."""
    now = int(time.time())
    added = 0
    for spec in DEFAULT_PROVIDERS:
        exists = conn.execute(
            "SELECT 1 FROM providers WHERE name = ?", (spec["name"],)
        ).fetchone()
        if exists:
            continue
        conn.execute(
            "INSERT INTO providers (id, name, kind, base_url, model, api_key,"
            " api_key_env, enabled, is_default, created_at, updated_at)"
            " VALUES (?,?,?,?,?,NULL,?,?,?,?,?)",
            (
                spec["id"],
                spec["name"],
                spec["kind"],
                spec["base_url"],
                spec["model"],
                spec["api_key_env"],
                int(spec.get("enabled", 1)),
                spec["is_default"],
                now,
                now,
            ),
        )
        added += 1
    conn.commit()
    return added


def list_providers(db_path: str = DEFAULT_DB) -> list[dict]:
    conn = connect(db_path)
    try:
        rows = conn.execute(
            "SELECT id, name, kind, base_url, model, api_key, api_key_env,"
            " enabled, is_default FROM providers ORDER BY is_default DESC, name"
        ).fetchall()
        out = []
        for r in rows:
            item = dict(r)
            item["has_key"] = bool(resolve_key(item))
            item["key_source"] = key_source(item)
            item["api_key"] = None  # never return the secret itself
            out.append(item)
        return out
    finally:
        conn.close()


def key_source(provider: dict) -> str | None:
    env_name = provider.get("api_key_env") or ""
    if env_name and os.getenv(env_name, "").strip():
        return f"env:{env_name}"
    if (provider.get("api_key") or "").strip():
        return "database"
    return None


def resolve_key(provider: dict) -> str:
    """Environment first, then the stored key."""
    env_name = provider.get("api_key_env") or ""
    if env_name:
        value = os.getenv(env_name, "").strip()
        if value:
            return value
    return (provider.get("api_key") or "").strip()


def get_provider(name: str | None = None, db_path: str = DEFAULT_DB) -> dict | None:
    conn = connect(db_path)
    try:
        if name:
            row = conn.execute(
                "SELECT * FROM providers WHERE name = ?", (name,)
            ).fetchone()
        else:
            row = conn.execute(
                "SELECT * FROM providers WHERE is_default = 1 AND enabled = 1"
                " ORDER BY name LIMIT 1"
            ).fetchone()
            if row is None:
                row = conn.execute(
                    "SELECT * FROM providers WHERE enabled = 1 ORDER BY name LIMIT 1"
                ).fetchone()
        if not row:
            return None
        item = dict(row)
        item["resolved_key"] = resolve_key(item)
        item["key_source"] = key_source(item)
        return item
    finally:
        conn.close()


def set_provider_key(name: str, api_key: str, db_path: str = DEFAULT_DB) -> dict:
    """Store a key against one provider. Pass an empty string to clear it."""
    conn = connect(db_path)
    try:
        row = conn.execute("SELECT id FROM providers WHERE name = ?", (name,)).fetchone()
        if not row:
            raise KeyError(f"unknown provider {name!r}")
        conn.execute(
            "UPDATE providers SET api_key = ?, updated_at = ? WHERE name = ?",
            (api_key.strip() or None, int(time.time()), name),
        )
        conn.commit()
    finally:
        conn.close()
    return get_provider(name, db_path) or {}


def set_active_provider(name: str, db_path: str = DEFAULT_DB) -> list[dict]:
    """Make one provider the default and clear the flag from the others."""
    conn = connect(db_path)
    try:
        row = conn.execute("SELECT id FROM providers WHERE name = ?", (name,)).fetchone()
        if not row:
            raise KeyError(f"unknown provider {name!r}")
        conn.execute("UPDATE providers SET is_default = 0")
        conn.execute(
            "UPDATE providers SET is_default = 1, updated_at = ? WHERE name = ?",
            (int(time.time()), name),
        )
        conn.commit()
    finally:
        conn.close()
    return list_providers(db_path)


def get_setting(key: str, default: str | None = None, db_path: str = DEFAULT_DB) -> str | None:
    conn = connect(db_path)
    try:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default
    finally:
        conn.close()


def set_setting(key: str, value: str, db_path: str = DEFAULT_DB) -> None:
    conn = connect(db_path)
    try:
        conn.execute(
            "INSERT INTO settings (key, value, updated_at) VALUES (?,?,?)"
            " ON CONFLICT(key) DO UPDATE SET value=excluded.value,"
            " updated_at=excluded.updated_at",
            (key, value, int(time.time())),
        )
        conn.commit()
    finally:
        conn.close()


def status(db_path: str = DEFAULT_DB) -> dict:
    """Readiness summary: does MIRAI have a usable key yet?"""
    active = get_provider(None, db_path)
    return {
        "db": db_path,
        "active_provider": (active or {}).get("name"),
        "active_model": (active or {}).get("model"),
        "base_url": (active or {}).get("base_url"),
        "has_key": bool((active or {}).get("resolved_key")),
        "key_source": (active or {}).get("key_source"),
        "providers": list_providers(db_path),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="MIRAI schema and provider registry")
    ap.add_argument("--init", action="store_true", help="apply schema.sql and seed providers")
    ap.add_argument("--status", action="store_true", help="print provider readiness")
    ap.add_argument("--list", action="store_true", help="list providers")
    ap.add_argument("--set-key", nargs=2, metavar=("PROVIDER", "KEY"), help="store an API key")
    ap.add_argument("--clear-key", metavar="PROVIDER", help="remove a stored API key")
    ap.add_argument("--use", metavar="PROVIDER", help="set the default provider")
    ap.add_argument("--db", default=DEFAULT_DB)
    args = ap.parse_args()

    if args.init or not any([args.status, args.list, args.set_key, args.clear_key, args.use]):
        info = init_schema(args.db)
        print(f"schema applied to {info['db']}")
        print(f"  tables: {', '.join(info['tables'])}")
        print(f"  providers seeded: {info['providers_seeded']}")

    if args.set_key:
        name, key = args.set_key
        set_provider_key(name, key, args.db)
        print(f"key stored for {name} ({len(key)} chars)")

    if args.clear_key:
        set_provider_key(args.clear_key, "", args.db)
        print(f"key cleared for {args.clear_key}")

    if args.use:
        set_active_provider(args.use, args.db)
        print(f"default provider set to {args.use}")

    if args.list:
        for p in list_providers(args.db):
            print(
                f"  {p['name']:<22} default={p['is_default']} "
                f"has_key={p['has_key']} ({p['key_source'] or 'no key'})  {p['model']}"
            )

    if args.status:
        print(json.dumps(status(args.db), indent=2, default=str))

    return 0


if __name__ == "__main__":
    sys.exit(main())

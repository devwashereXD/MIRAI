-- MIRAI canonical schema.
--
-- One file describes every table MIRAI needs. It is idempotent: applying it to
-- an existing database only adds what is missing, never drops data.
--
-- Consumers:
--   BACKEND/vault_db.py      nodes, edges, tags, nodes_fts
--   BACKEND/gate.py          approvals
--   BACKEND/agents/autonomous.py  agent_runs, agent_queue
--   BACKEND/db_schema.py     providers, settings  (this file is the source of truth)
--
-- Load with: python BACKEND/db_schema.py --init

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA synchronous = NORMAL;

-- ---------------------------------------------------------------- vault ----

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

-- FTS5 must not use WITHOUT ROWID or FK constraints here; that combination
-- raises sqlite3.OperationalError: near "(": syntax error.
CREATE VIRTUAL TABLE IF NOT EXISTS nodes_fts USING fts5(
    node_id UNINDEXED,
    title,
    body,
    tokenize='unicode61'
);

CREATE INDEX IF NOT EXISTS idx_nodes_dept ON nodes(dept);
CREATE INDEX IF NOT EXISTS idx_nodes_kind ON nodes(kind);
CREATE INDEX IF NOT EXISTS idx_nodes_lane ON nodes(lane);
CREATE INDEX IF NOT EXISTS idx_edges_source ON edges(source_id);
CREATE INDEX IF NOT EXISTS idx_edges_target ON edges(target_id);
CREATE INDEX IF NOT EXISTS idx_tags_tag ON tags(tag);

-- ------------------------------------------------------------ approvals ----

CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY,
    role TEXT,
    action TEXT,
    payload_json TEXT,
    status TEXT,
    created_at INT,
    resolved_at INT
);

CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status);

-- --------------------------------------------------------- autonomy runs ----

CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    goal TEXT NOT NULL,
    dept TEXT,
    status TEXT NOT NULL,
    plan_json TEXT DEFAULT '[]',
    report_json TEXT DEFAULT '{}',
    error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_queue (
    id TEXT PRIMARY KEY,
    goal TEXT NOT NULL,
    dept TEXT,
    status TEXT NOT NULL DEFAULT 'queued',
    run_id TEXT,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runs_status ON agent_runs(status);
CREATE INDEX IF NOT EXISTS idx_queue_status ON agent_queue(status);

-- ------------------------------------------------------------- providers ----
-- Where the model credentials live. The key is deliberately nullable: MIRAI
-- boots and answers without one, and picks the key up the moment it is set.
-- api_key_env wins over api_key when both are present.

CREATE TABLE IF NOT EXISTS providers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL DEFAULT 'openai-compatible',
    base_url TEXT NOT NULL,
    model TEXT NOT NULL,
    api_key TEXT,
    api_key_env TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_providers_default ON providers(is_default);

-- -------------------------------------------------------- paired devices ----
-- Multi-device pairing: only the SHA-256 hash of a device token is stored.
CREATE TABLE IF NOT EXISTS paired_devices (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT 'device',
    token_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL DEFAULT 0,
    revoked INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_paired_devices_hash ON paired_devices(token_hash);

-- -------------------------------------------------------------- settings ----

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at INTEGER NOT NULL
);

"""MIRAI autonomy layer.

Turns "MIRAI should use its 114 repos by itself" into something real:

  goal queue  ->  worker claims a goal  ->  agent plans across department lanes
              ->  SAFE_READ repos execute      ->  CONFIRM_WRITE repos wait for
                                                  a human approval
              ->  vein note + run record persisted

Everything is SQLite-backed, so a goal survives a restart, and the worker can be
turned on or off at runtime.

Stdlib only.
"""

from __future__ import annotations

import json
import pathlib
import sqlite3
import sys
import threading
import time
import traceback
import uuid

_BACKEND = pathlib.Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

import department_router as dr  # noqa: E402
import gate  # noqa: E402
import vault_db  # noqa: E402
import vault_sync  # noqa: E402

SCHEMA = """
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
"""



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

def _connect(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path, timeout=15.0)
    _apply_pragmas(conn)
    conn.row_factory = sqlite3.Row
    return conn


def init_agent_db(db_path: str | None = None) -> None:
    conn = _connect(db_path or vault_db.DEFAULT_DB)
    try:
        conn.executescript(SCHEMA)
        conn.commit()
    finally:
        conn.close()


def _now() -> int:
    return int(time.time())


# --------------------------------------------------------------------------- #
# queue
# --------------------------------------------------------------------------- #

def enqueue_goal(goal: str, dept: str | None = None, db_path: str | None = None) -> dict:
    """Put a goal on the autonomous queue. Returns the queued item."""
    db_path = db_path or vault_db.DEFAULT_DB
    goal = (goal or "").strip()
    if not goal:
        raise ValueError("goal must not be empty")
    init_agent_db(db_path)
    item_id = f"q_{uuid.uuid4().hex[:10]}"
    conn = _connect(db_path)
    try:
        conn.execute(
            "INSERT INTO agent_queue (id, goal, dept, status, run_id, created_at)"
            " VALUES (?,?,?,'queued',NULL,?)",
            (item_id, goal, dept, _now()),
        )
        conn.commit()
    finally:
        conn.close()
    return {"id": item_id, "goal": goal, "dept": dept, "status": "queued"}


def list_queue(db_path: str | None = None, limit: int = 50) -> list[dict]:
    db_path = db_path or vault_db.DEFAULT_DB
    init_agent_db(db_path)
    conn = _connect(db_path)
    try:
        rows = conn.execute(
            "SELECT * FROM agent_queue ORDER BY created_at DESC LIMIT ?", (int(limit),)
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def _claim_next(db_path: str) -> dict | None:
    """Atomically take one queued goal so two workers cannot double-run it."""
    conn = _connect(db_path)
    try:
        row = conn.execute(
            "SELECT * FROM agent_queue WHERE status='queued' ORDER BY created_at LIMIT 1"
        ).fetchone()
        if not row:
            return None
        updated = conn.execute(
            "UPDATE agent_queue SET status='running' WHERE id=? AND status='queued'",
            (row["id"],),
        ).rowcount
        conn.commit()
        if updated != 1:
            return None
        return dict(row)
    finally:
        conn.close()


def _finish_queue_item(db_path: str, item_id: str, status: str, run_id: str | None) -> None:
    conn = _connect(db_path)
    try:
        conn.execute(
            "UPDATE agent_queue SET status=?, run_id=? WHERE id=?",
            (status, run_id, item_id),
        )
        conn.commit()
    finally:
        conn.close()


# --------------------------------------------------------------------------- #
# runs
# --------------------------------------------------------------------------- #

def list_runs(db_path: str | None = None, limit: int = 30) -> list[dict]:
    db_path = db_path or vault_db.DEFAULT_DB
    init_agent_db(db_path)
    conn = _connect(db_path)
    try:
        rows = conn.execute(
            "SELECT id, goal, dept, status, created_at, updated_at, error"
            " FROM agent_runs ORDER BY created_at DESC LIMIT ?",
            (int(limit),),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_run(run_id: str, db_path: str | None = None) -> dict | None:
    db_path = db_path or vault_db.DEFAULT_DB
    init_agent_db(db_path)
    conn = _connect(db_path)
    try:
        row = conn.execute("SELECT * FROM agent_runs WHERE id=?", (run_id,)).fetchone()
        if not row:
            return None
        out = dict(row)
        out["plan"] = json.loads(out.pop("plan_json") or "[]")
        out["report"] = json.loads(out.pop("report_json") or "{}")
        return out
    finally:
        conn.close()


def _save_run(db_path: str, run: dict, status: str, error: str | None = None) -> None:
    now = _now()
    conn = _connect(db_path)
    try:
        existing = conn.execute(
            "SELECT id FROM agent_runs WHERE id=?", (run["run_id"],)
        ).fetchone()
        payload = (
            run["run_id"],
            run["goal"],
            run.get("dept"),
            status,
            json.dumps(run.get("picked") or []),
            json.dumps({k: v for k, v in run.items() if k not in {"picked", "goal", "dept"}}),
            error,
        )
        if existing:
            conn.execute(
                "UPDATE agent_runs SET status=?, plan_json=?, report_json=?, error=?,"
                " updated_at=? WHERE id=?",
                (status, payload[4], payload[5], error, now, run["run_id"]),
            )
        else:
            conn.execute(
                "INSERT INTO agent_runs (id, goal, dept, status, plan_json, report_json,"
                " error, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                (
                    run["run_id"],
                    run["goal"],
                    run.get("dept"),
                    status,
                    payload[4],
                    payload[5],
                    error,
                    now,
                    now,
                ),
            )
        conn.commit()
    finally:
        conn.close()


# --------------------------------------------------------------------------- #
# the agent
# --------------------------------------------------------------------------- #

class AutonomousAgent:
    """Plans a goal against the department vault and executes what is safe."""

    def __init__(
        self,
        goal: str,
        dept: str | None = None,
        db_path: str | None = None,
        vault_dir: str | None = None,
    ):
        self.goal = (goal or "").strip()
        self.dept = dept
        self.db_path = db_path or vault_db.DEFAULT_DB
        self.vault_dir = vault_dir or str(pathlib.Path(vault_db.PROJECT_ROOT) / "vault")

    def plan(self, limit: int = 8) -> list[dict]:
        """One repo per intent-matched lane, so a single skill never dominates."""
        return dr.plan_repos(self.goal, self.dept, self.db_path, max_lanes=limit)

    def run(self, limit: int = 8, dry_run: bool = True) -> dict:
        """Plan, probe the safe repos, queue the gated ones, write a vein note."""
        run_id = f"run_{int(time.time())}_{uuid.uuid4().hex[:6]}"
        picked = self.plan(limit)
        probes: list[dict] = []
        queued: list[dict] = []
        links: list[str] = []

        for node in picked:
            meta = json.loads(node.get("meta_json") or "{}")
            tier = meta.get("tier", "SAFE_READ")
            rid = node["id"]
            links.append(f"[[{node.get('path') or rid}]]")

            if tier == "CONFIRM_WRITE":
                approval = gate.require_approval(
                    "autonomous",
                    f"dispatch:{rid}",
                    {"goal": self.goal, "repo_id": rid, "run_id": run_id},
                    self.db_path,
                )
                queued.append(
                    {
                        "repo_id": rid,
                        "title": node.get("title"),
                        "lane": node.get("lane"),
                        "approval_id": approval,
                    }
                )
            else:
                try:
                    result = dr.dispatch_repo(rid, [], None, self.db_path, dry_run)
                except Exception as exc:  # noqa: BLE001 - one repo must not kill the run
                    result = {"ok": False, "error": str(exc)[:400]}
                probes.append(
                    {
                        "repo_id": rid,
                        "title": node.get("title"),
                        "lane": node.get("lane"),
                        "result": result,
                    }
                )

        vein = self._write_vein(run_id, links, len(probes), len(queued))
        try:
            vault_sync.sync_vault_to_db(self.vault_dir, self.db_path)
        except Exception:  # noqa: BLE001 - the run is still valid without the index refresh
            pass

        return {
            "run_id": run_id,
            "goal": self.goal,
            "dept": self.dept,
            "vein_path": str(vein),
            "picked": [n["id"] for n in picked],
            "probes": probes,
            "queued_approvals": queued,
        }

    def _write_vein(self, run_id: str, links: list[str], probes: int, queued: int) -> pathlib.Path:
        path = pathlib.Path(self.vault_dir) / "veins" / f"{run_id}.md"
        path.parent.mkdir(parents=True, exist_ok=True)
        safe_goal = self.goal.replace("\n", " ").strip()
        path.write_text(
            "---\n"
            f"id: {run_id}\n"
            "kind: vein\n"
            f"dept: {self.dept or 'all'}\n"
            "tags: [autonomous, vein]\n"
            "---\n"
            f"# {safe_goal}\n\n"
            f"Repos: {' '.join(links)}\n\n"
            f"Probes run: {probes} | Queued for approval: {queued}\n",
            encoding="utf-8",
        )
        return path

    def execute_approved(self, run: dict, timeout: int = 120) -> list[dict]:
        """Run the gated repos that a human has since approved."""
        results = []
        for item in run.get("queued_approvals", []):
            record = gate.get_approval(item["approval_id"], self.db_path)
            if not record or record.get("status") != "approved":
                results.append({**item, "skipped": "not approved"})
                continue
            try:
                outcome = dr.dispatch_repo(
                    item["repo_id"], [], item["approval_id"], self.db_path, False, timeout
                )
            except Exception as exc:  # noqa: BLE001
                outcome = {"ok": False, "error": str(exc)[:400]}
            results.append({**item, "result": outcome})
        return results


# --------------------------------------------------------------------------- #
# autonomous execution
# --------------------------------------------------------------------------- #

def run_goal(
    goal: str,
    dept: str | None = None,
    dry_run: bool = True,
    limit: int = 8,
    db_path: str | None = None,
    vault_dir: str | None = None,
) -> dict:
    """Run one goal now and persist it."""
    db_path = db_path or vault_db.DEFAULT_DB
    init_agent_db(db_path)
    agent = AutonomousAgent(goal, dept, db_path, vault_dir)
    run_id = f"run_{int(time.time())}_{uuid.uuid4().hex[:6]}"
    run = {"run_id": run_id, "goal": agent.goal, "dept": dept, "picked": []}
    _save_run(db_path, run, "running")
    try:
        result = agent.run(limit, dry_run)
    except Exception as exc:  # noqa: BLE001 - record the failure, keep the worker alive
        _save_run(
            db_path,
            run,
            "failed",
            f"{exc}\n{traceback.format_exc()[-1200:]}",
        )
        raise
    status = "awaiting_approval" if result["queued_approvals"] else "done"
    _save_run(db_path, result, status)
    return result


def worker_tick(db_path: str | None = None, limit: int = 8) -> dict | None:
    """Claim and run one queued goal. Returns None when the queue is empty."""
    db_path = db_path or vault_db.DEFAULT_DB
    init_agent_db(db_path)
    item = _claim_next(db_path)
    if not item:
        return None
    try:
        result = run_goal(item["goal"], item.get("dept"), True, limit, db_path)
        _finish_queue_item(db_path, item["id"], "done", result["run_id"])
        return result
    except Exception as exc:  # noqa: BLE001 - a bad goal must not stop the worker
        _finish_queue_item(db_path, item["id"], "failed", None)
        return {"error": str(exc)[:500], "goal": item["goal"]}


class AutonomousWorker(threading.Thread):
    """Background thread that drains the goal queue on an interval."""

    def __init__(self, db_path: str | None = None, interval: float = 20.0):
        super().__init__(daemon=True, name="mirai-autonomous-worker")
        self.db_path = db_path or vault_db.DEFAULT_DB
        self.interval = max(5.0, float(interval))
        self._stop = threading.Event()
        self._paused = threading.Event()
        self.last_result: dict | None = None
        self.cycles = 0

    def pause(self) -> None:
        self._paused.set()

    def resume(self) -> None:
        self._paused.clear()

    @property
    def paused(self) -> bool:
        return self._paused.is_set()

    def stop(self) -> None:
        self._stop.set()

    def run(self) -> None:  # pragma: no cover - thread body
        while not self._stop.is_set():
            if not self._paused.is_set():
                try:
                    self.init()
                    self.last_result = worker_tick(self.db_path)
                    self.cycles += 1
                except Exception:  # noqa: BLE001 - never let the worker die
                    self.last_result = {"error": traceback.format_exc()[-800:]}
            self._stop.wait(self.interval)

    def init(self) -> None:
        init_agent_db(self.db_path)


def status(db_path: str | None = None) -> dict:
    """Queue depth, run counts and pending approvals in one payload."""
    db_path = db_path or vault_db.DEFAULT_DB
    init_agent_db(db_path)
    conn = _connect(db_path)
    try:
        queued = conn.execute(
            "SELECT COUNT(*) FROM agent_queue WHERE status='queued'"
        ).fetchone()[0]
        runs_total = conn.execute("SELECT COUNT(*) FROM agent_runs").fetchone()[0]
        waiting = conn.execute(
            "SELECT COUNT(*) FROM agent_runs WHERE status='awaiting_approval'"
        ).fetchone()[0]
        approvals = conn.execute(
            "SELECT COUNT(*) FROM approvals WHERE status='pending'"
        ).fetchone()[0] if _has_table(conn, "approvals") else 0
    finally:
        conn.close()
    return {
        "queued": queued,
        "runs": runs_total,
        "awaiting_approval": waiting,
        "pending_approvals": approvals,
        "departments": vault_db.department_counts(db_path),
    }


def _has_table(conn: sqlite3.Connection, name: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)
    ).fetchone()
    return row is not None


if __name__ == "__main__":
    init_agent_db()
    goal = " ".join(sys.argv[1:]) or "edit a youtube video and add captions"
    report = run_goal(goal)
    print(json.dumps({k: v for k, v in report.items() if k != "probes"}, indent=2))
    print("probes:", len(report["probes"]), "queued:", len(report["queued_approvals"]))
    print("status:", json.dumps(status(), indent=2))

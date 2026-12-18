"""FastAPI routes for MIRAI autonomy.

Exposes the goal queue, the run history, the approval flow and the background
worker switch. Mounted by server.py next to the department routes.
"""

from __future__ import annotations

import sys

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

import gate
import vault_db
from agents import autonomous

router = APIRouter()
DB = vault_db.DEFAULT_DB

_WORKER: autonomous.AutonomousWorker | None = None


class RunReq(BaseModel):
    goal: str = Field(min_length=1, max_length=2000)
    dept: str | None = None
    dry_run: bool = True
    limit: int = Field(default=8, ge=1, le=20)


class QueueReq(BaseModel):
    goal: str = Field(min_length=1, max_length=2000)
    dept: str | None = None


class WorkerReq(BaseModel):
    enabled: bool
    interval: float = Field(default=20.0, ge=5.0, le=3600.0)


class ApprovalReq(BaseModel):
    approved: bool


@router.get("/api/agent/status")
def api_agent_status():
    info = autonomous.status(DB)
    info["worker"] = {
        "running": bool(_WORKER and _WORKER.is_alive()),
        "paused": bool(_WORKER and _WORKER.paused),
        "cycles": _WORKER.cycles if _WORKER else 0,
    }
    return info


@router.post("/api/agent/run")
def api_agent_run(req: RunReq):
    try:
        result = autonomous.run_goal(req.goal, req.dept, req.dry_run, req.limit, DB)
    except Exception as exc:  # noqa: BLE001 - surface the failure to the caller
        raise HTTPException(500, str(exc)[:500])
    return {
        "run_id": result["run_id"],
        "goal": result["goal"],
        "vein_path": result["vein_path"],
        "picked": result["picked"],
        "probes": result["probes"],
        "queued_approvals": result["queued_approvals"],
    }


@router.post("/api/agent/queue")
def api_agent_queue(req: QueueReq):
    item = autonomous.enqueue_goal(req.goal, req.dept, DB)
    return {"ok": True, "item": item, "status": autonomous.status(DB)}


@router.get("/api/agent/queue")
def api_agent_queue_list(limit: int = 50):
    return {"items": autonomous.list_queue(DB, limit)}


@router.get("/api/agent/runs")
def api_agent_runs(limit: int = 30):
    return {"runs": autonomous.list_runs(DB, limit)}


@router.get("/api/agent/runs/{run_id}")
def api_agent_run_detail(run_id: str):
    run = autonomous.get_run(run_id, DB)
    if not run:
        raise HTTPException(404, f"unknown run {run_id}")
    return run


@router.post("/api/agent/runs/{run_id}/execute")
def api_agent_execute(run_id: str):
    """Run the gated repos of a finished run whose approvals are now approved."""
    stored = autonomous.get_run(run_id, DB)
    if not stored:
        raise HTTPException(404, f"unknown run {run_id}")
    agent = autonomous.AutonomousAgent(stored["goal"], stored.get("dept"), DB)
    report = stored["report"]
    results = agent.execute_approved(report)
    executed = [r for r in results if "result" in r]
    skipped = [r for r in results if "skipped" in r]
    return {"run_id": run_id, "executed": executed, "skipped": skipped}


@router.get("/api/agent/approvals")
def api_agent_approvals(status: str | None = "pending"):
    autonomous.init_agent_db(DB)
    gate.init_gate_db(DB)
    conn = autonomous._connect(DB)
    try:
        sql = "SELECT * FROM approvals"
        params: list = []
        if status:
            sql += " WHERE status=?"
            params.append(status)
        sql += " ORDER BY created_at DESC LIMIT 100"
        rows = conn.execute(sql, params).fetchall()
        return {"approvals": [dict(r) for r in rows]}
    finally:
        conn.close()


@router.post("/api/agent/approvals/{approval_id}")
def api_agent_resolve(approval_id: str, req: ApprovalReq):
    record = gate.get_approval(approval_id, DB)
    if not record:
        raise HTTPException(404, f"unknown approval {approval_id}")
    return {"ok": True, "approval": gate.resolve_approval(approval_id, req.approved, DB)}


@router.post("/api/agent/worker")
def api_agent_worker(req: WorkerReq):
    global _WORKER
    if req.enabled:
        if _WORKER and _WORKER.is_alive():
            _WORKER.interval = max(5.0, req.interval)
            _WORKER.resume()
        else:
            _WORKER = autonomous.AutonomousWorker(DB, req.interval)
            _WORKER.start()
        return {"ok": True, "worker": "running", "interval": _WORKER.interval}
    if _WORKER and _WORKER.is_alive():
        _WORKER.stop()
        _WORKER = None
    return {"ok": True, "worker": "stopped"}


def start_worker_on_boot(interval: float = 20.0) -> dict:
    """Start the queue worker if MIRAI_AUTONOMOUS is not explicitly disabled."""
    import os

    global _WORKER
    flag = os.getenv("MIRAI_AUTONOMOUS", "1").strip().lower()
    if flag in {"0", "false", "off", "no"}:
        return {"worker": "disabled by MIRAI_AUTONOMOUS"}
    if _WORKER and _WORKER.is_alive():
        return {"worker": "already running"}
    _WORKER = autonomous.AutonomousWorker(DB, interval)
    _WORKER.start()
    return {"worker": "running", "interval": interval}

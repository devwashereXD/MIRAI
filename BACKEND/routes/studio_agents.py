"""MIRAI Studio Agents — FastAPI router for video studio and approval endpoints."""

import json
import os
import asyncio
from typing import Optional, Dict, Any
from fastapi import APIRouter, Request, Response
from fastapi.responses import Response
from fastapi.params import Body

from BACKEND.gate import init_gate_db, require_approval, resolve_approval, get_approval
from BACKEND.mirai_video_studio import init_studio_db, enqueue_studio_job, run_next_job, cancel_job, stream_job_events
from BACKEND.agents.base import BaseAgent

router = APIRouter(prefix="/api", tags=["mirai-studio"])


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


# ── Skills endpoint ────────────────────────────────────────────────────

@router.get("/skills")

def list_skills(role: Optional[str] = None):
    """GET /api/skills — optionally filter by ?role=."""
    from BACKEND.agents.base import BaseAgent

    agent = BaseAgent(role="agent_biz" if role is None else role)
    repos = agent.load_skills()
    if role:
        repos = [r for r in repos if r.get("role") == role]
    return {"ok": True, "count": len(repos), "repos": repos}


# ── Approval endpoints ────────────────────────────────────────────────

@router.get("/approvals")
def list_approvals():
    """GET /api/approvals — list all pending approvals."""
    from BACKEND.gate import _get_all_approvals

    # Since we don't have a public list function, provide a minimal response
    # using the DB directly
    import sqlite3
    db_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "_gate.db")
    conn = sqlite3.connect(db_path)
    _apply_pragmas(conn)
    cur = conn.cursor()
    cur.execute("SELECT id, role, action, status, created_at FROM approvals")
    rows = cur.fetchall()
    conn.close()
    approvals = [
        {"id": r[0], "role": r[1], "action": r[2], "status": r[3], "created_at": r[4]}
        for r in rows
    ]
    return {"ok": True, "approvals": approvals}


@router.post("/approvals")
def create_approval(role: str = Body(), action: str = Body(), payload: dict = Body()):
    """POST /api/approvals — request a new approval."""
    approval_id = require_approval(role, action, payload)
    return {"ok": True, "approval_id": approval_id}


@router.post("/approvals/{approval_id}")
def approve_approval(approval_id: str, approved: bool = True):
    """POST /api/approvals/{approval_id} body {"approved": true}."""
    result = resolve_approval(approval_id, approved)
    return {"ok": True, "approval": result}


# ── Video job endpoints ────────────────────────────────────────────────

@router.post("/studio/jobs")
async def enqueue_studio_job_endpoint(
    request: Request,
):
    """POST /api/studio/jobs — enqueue a new video job."""
    body = await request.json()
    db_path = body.get(
        "db_path",
        os.path.join(os.path.dirname(os.path.dirname(__file__)), "mirai_video_studio.db"),
    )
    # Ensure the DB table exists
    init_studio_db(db_path)
    project_id = body.get("project_id", "default")
    stage = body.get("stage", "render")
    preset = body.get("preset", "1080p60")
    payload = body.get("payload", {})

    job = enqueue_studio_job(db_path, project_id, stage, preset, payload)
    return {"ok": True, "job": job}


@router.get("/studio/jobs/{job_id}/events")
async def stream_job_events(
    job_id: str,
    db_path: str = os.path.join(
        os.path.dirname(os.path.dirname(__file__)), "mirai_video_studio.db"
    ),
):
    """GET /api/studio/jobs/{job_id}/events — SSE endpoint for job events."""

    async def event_stream():
        async for event in stream_job_events(job_id, db_path):
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

    return Response(content=event_stream(), media_type="text/event-stream")


@router.post("/studio/jobs/{job_id}/cancel")
def cancel_studio_job(job_id: str):
    """POST /api/studio/jobs/{job_id}/cancel — cancel a running job."""
    result = cancel_job(job_id)
    return {"ok": True, "result": result}


# ── Agent run endpoint ─────────────────────────────────────────────────

@router.post("/agents/{role}/run")
async def run_agent(role: str, request: Request):
    """POST /api/agents/{role}/run — execute a skill for the given role."""
    body = await request.json()
    skill_id = body.get("skill_id")
    args = body.get("args", {})
    approval_id = body.get("approval_id")

    agent = BaseAgent(role=role)
    result = agent.run_skill(skill_id, args, approval_id)
    return {"ok": True, "result": result}

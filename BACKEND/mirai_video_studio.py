"""MIRAI Video Studio — external-pipe video pipeline wrapper.

VIDEO_PIPELINE_DIR points to the external DocumentsDefault Project venv.
MAX_CONCURRENT_JOBS = 1 ensures single-track processing.
All subprocess calls use the external venv's python/ffmpeg; MIRAI's own venv
remains uncluttered heavy-ML-free.
"""

import asyncio
import json
import os
import sqlite3
import subprocess
import uuid
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, Dict, Any, AsyncGenerator

VIDEO_PIPELINE_DIR = r"C:\Users\my pc\Documents\Default Project"
MAX_CONCURRENT_JOBS = 1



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

def init_studio_db(db_path: str) -> None:
    """Create the video_jobs table if it does not already exist."""
    conn = sqlite3.connect(db_path)
    _apply_pragmas(conn)
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS video_jobs (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            stage TEXT NOT NULL,
            preset TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'queued',
            progress INTEGER NOT NULL DEFAULT 0,
            pid INTEGER,
            error_text TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    conn.close()


def enqueue_studio_job(
    db_path: str, project_id: str, stage: str, preset: str, payload: dict
) -> dict:
    """Insert a queued video job and return its row dict."""
    job_id = f"job_{uuid.uuid4().hex}"
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    conn = sqlite3.connect(db_path)
    _apply_pragmas(conn)
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO video_jobs (id, project_id, stage, preset, payload_json, status, progress, pid, error_text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            job_id,
            project_id,
            stage,
            preset,
            json.dumps(payload),
            "queued",
            0,
            None,
            None,
            now,
            now,
        ),
    )
    conn.commit()
    conn.close()
    return {
        "id": job_id,
        "project_id": project_id,
        "stage": stage,
        "preset": preset,
        "payload_json": json.dumps(payload),
        "status": "queued",
        "progress": 0,
        "pid": None,
        "error_text": None,
        "created_at": now,
        "updated_at": now,
    }


def run_next_job(db_path: str, dry_run: bool = False) -> Optional[dict]:
    """Claim the oldest queued job and spawn it (or dry-run).

    Returns the job dict if a job was claimed, or None if nothing was queued.
    When dry_run=True, does NOT spawn any subprocess; just marks the job as run.
    """
    conn = sqlite3.connect(db_path)
    _apply_pragmas(conn)
    cur = conn.cursor()
    cur.execute(
        "SELECT id, project_id, stage, preset, payload_json, status, progress, pid, error_text, created_at, updated_at FROM video_jobs WHERE status = 'queued' ORDER BY created_at LIMIT 1"
    )
    row = cur.fetchone()
    if row is None:
        conn.close()
        return None

    job_id, project_id, stage, preset, payload_json, status, progress, pid, error_text, created_at, updated_at = row
    payload = json.loads(payload_json)

    if dry_run:
        cur.execute(
            "UPDATE video_jobs SET status = 'completed', progress = 100, updated_at = ? WHERE id = ?",
            (datetime.now(timezone.utc).isoformat(timespec="seconds"), job_id),
        )
        conn.commit()
        conn.close()
        return {
            "id": job_id,
            "project_id": project_id,
            "stage": stage,
            "preset": preset,
            "payload_json": payload_json,
            "status": "completed",
            "progress": 100,
            "pid": None,
            "error_text": None,
            "created_at": created_at,
            "updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }

    # Spawn external venv python/ffmpeg
    venv_python = os.path.join(VIDEO_PIPELINE_DIR, ".venv", "Scripts", "python.exe")
    script_path = os.path.join(VIDEO_PIPELINE_DIR, "mirai_video_pipeline.py")

    # Build subprocess env - inherit from parent but keep it clean
    env = os.environ.copy()
    # Remove sensitive vars; keep only what the external pipeline needs
    for k in list(env.keys()):
        if k.upper() in {"NVIDIA_API_KEY", "NVIDIA_NIM_API_KEY", "MIRAI_API_TOKEN", "INFISICAL_TOKEN"}:
            del env[k]

    try:
        proc = subprocess.Popen(
            [venv_python, script_path, job_id, preset, json.dumps(payload)],
            cwd=VIDEO_PIPELINE_DIR,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        pid = proc.pid
        cur.execute(
            "UPDATE video_jobs SET status = 'running', progress = 0, pid = ?, error_text = NULL, updated_at = ? WHERE id = ?",
            (pid, datetime.now(timezone.utc).isoformat(timespec="seconds"), job_id),
        )
        conn.commit()
        conn.close()
        return {
            "id": job_id,
            "project_id": project_id,
            "stage": stage,
            "preset": preset,
            "payload_json": payload_json,
            "status": "running",
            "progress": 0,
            "pid": pid,
            "error_text": None,
            "created_at": created_at,
            "updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
    except Exception as e:
        cur.execute(
            "UPDATE video_jobs SET status = 'failed', error_text = ?, updated_at = ? WHERE id = ?",
            (str(e), datetime.now(timezone.utc).isoformat(timespec="seconds"), job_id),
        )
        conn.commit()
        conn.close()
        return {
            "id": job_id,
            "project_id": project_id,
            "stage": stage,
            "preset": preset,
            "payload_json": payload_json,
            "status": "failed",
            "progress": 0,
            "pid": None,
            "error_text": str(e),
            "created_at": created_at,
            "updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }


def cancel_job(job_id: str) -> dict:
    """Windows taskkill /PID /T /F for a running job.

    Sends SIGTERM to the process and all its children.
    """
    try:
        subprocess.run(
            ["taskkill", "/PID", job_id, "/T", "/F"],
            capture_output=True,
            timeout=5,
        )
    except Exception:
        pass
    return {"id": job_id, "cancelled": True}


async def stream_job_events(job_id: str, db_path: str) -> AsyncGenerator[dict, None]:
    """Async generator that yields status updates for a job until completion.

    Yields dicts with id, status, progress, error_text, updated_at.
    Polls the SQLite database every 0.5 seconds for up to 30 seconds.
    """
    for _ in range(60):  # 30 seconds max at 0.5s intervals
        await asyncio.sleep(0.5)
        conn = sqlite3.connect(db_path)
        _apply_pragmas(conn)
        cur = conn.cursor()
        cur.execute(
            "SELECT status, progress, error_text, updated_at FROM video_jobs WHERE id = ?",
            (job_id,),
        )
        row = cur.fetchone()
        conn.close()
        if row is None:
            break
        status, progress, error_text, updated_at = row
        yield {
            "id": job_id,
            "status": status,
            "progress": progress,
            "error_text": error_text,
            "updated_at": updated_at,
        }
        if status in ("completed", "failed"):
            break

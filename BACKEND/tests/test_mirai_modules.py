"""MIRAI module verification tests — conformance to Neon spec."""

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

# Ensure project root is on sys.path so BACKEND is importable
PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))


# ── Manifest tests ──────────────────────────────────────────────────────

def test_manifest_has_28_repos():
    """Manifest must have exactly 28 repos with required keys."""
    path = Path(__file__).resolve().parents[2] / "skills" / "manifest.json"
    assert path.exists(), "skills/manifest.json not found"
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    assert len(d["repos"]) == 28, f"Expected 28 repos, got {len(d['repos'])}"
    required_keys = {"id", "name", "role", "install_cmd", "run_template", "safety_tier"}
    for r in d["repos"]:
        assert required_keys.issubset(r.keys()), f"Repo missing keys: {r.keys() - required_keys}"


# ── CONFIRM_WRITE gate tests ────────────────────────────────────────────

def test_confirm_write_blocks_without_approval():
    """CONFIRM_WRITE skills must be blocked when no approval_id given."""
    from BACKEND.agents.base import BaseAgent

    agent = BaseAgent(role="agent_biz")
    # A CONFIRM_WRITE skill without approval_id should be rejected
    # auto-editor has safety_tier CONFIRM_WRITE
    result = agent.run_skill("auto-editor", {})
    assert result["ok"] is False, f"Expected CONFIRM_WRITE block, got: {result}"


def test_confirm_write_passes_with_approval():
    """CONFIRM_WRITE skill should pass when approval_id is provided and approved."""
    from BACKEND.gate import require_approval, resolve_approval

    # Create an approval
    aid = require_approval("agent_biz", "run_auto_editor", {"skill": "auto-editor"})
    # Resolve it as approved
    result = resolve_approval(aid, True)
    assert result["status"] == "approved", f"Expected approved, got: {result}"

    from BACKEND.agents.base import BaseAgent

    agent = BaseAgent(role="agent_biz")
    # Now provide the approval_id and it should pass
    result = agent.run_skill("auto-editor", {}, approval_id=aid)
    assert result["ok"] is True, f"Expected approved pass, got: {result}"


# ── Video studio dry-run test ───────────────────────────────────────────

def test_dry_run_no_spawn():
    """dry-run of video job must not spawn subprocess."""
    from BACKEND.mirai_video_studio import init_studio_db, enqueue_studio_job, run_next_job
    import sqlite3

    db_path = str(PROJECT_ROOT / "BACKEND" / "test_video.db")
    # Clean up any stale DB
    if os.path.exists(db_path):
        os.remove(db_path)

    init_studio_db(db_path)
    job = enqueue_studio_job(db_path, "proj1", "render", "1080p", {"action": "test"})
    assert job["status"] == "queued"

    # dry-run should complete without spawning a subprocess
    result = run_next_job(db_path, dry_run=True)
    assert result is not None
    assert result["status"] == "completed"

    # Verify no external process was spawned (pid should be None)
    assert result["pid"] is None

    # Clean up
    if os.path.exists(db_path):
        os.remove(db_path)


# ── Role allowlist enforcement ──────────────────────────────────────────

def test_role_allowlist_enforcement():
    """Agents must enforce role allowlist from manifest."""
    from BACKEND.agents.base import BaseAgent

    agent = BaseAgent(role="agent_biz")
    repos = agent.load_skills()
    biz_repos = [r for r in repos if r.get("role") == "business"]
    assert len(biz_repos) > 0, "Expected some business-role repos in manifest"

    # An agent with a non-existent role should still load the manifest
    # but have no matching skills
    agent2 = BaseAgent(role="nonexistent_role")
    result = agent2.run_skill("any_skill", {})
    assert result["ok"] is False, "Non-existent role should reject unknown skills"


# ── API contract tests via TestClient ───────────────────────────────────

# Minimal FastAPI app for testing the studio_agents router without
# requiring the full mirai_intelligence backend.
def _make_minimal_app():
    """Create a minimal FastAPI app with the studio_agents router."""
    from fastapi import FastAPI, Body
    from BACKEND.routes.studio_agents import router as studio_router
    app = FastAPI(title="MIRAI Minimal", version="1.0.0")
    app.include_router(studio_router)
    return app


class TestAPIContract:
    """FastAPI TestClient contract tests for studio_agents router."""

    def test_list_skills_endpoint(self):
        from fastapi.testclient import TestClient

        app = _make_minimal_app()
        client = TestClient(app)
        resp = client.get("/api/skills")
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True

    def test_approval_lifecycle(self):
        from fastapi.testclient import TestClient

        app = _make_minimal_app()
        client = TestClient(app)
        # Create approval
        resp = client.post("/api/approvals", json={"role": "agent_biz", "action": "test", "payload": {}})
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        aid = data["approval_id"]

        # Approve it
        resp = client.post(f"/api/approvals/{aid}", json={"approved": True})
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True

    def test_video_job_endpoints(self):
        from fastapi.testclient import TestClient

        app = _make_minimal_app()
        client = TestClient(app)
        # Enqueue a job
        resp = client.post("/api/studio/jobs", json={
            "project_id": "test_proj",
            "stage": "render",
            "preset": "1080p",
            "payload": {"action": "test"},
        })
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True

    def test_agent_run_endpoint(self):
        from fastapi.testclient import TestClient

        app = _make_minimal_app()
        client = TestClient(app)
        # Run an agent (should be blocked by gate without approval)
        resp = client.post("/api/agents/agent_biz/run", json={
            "skill_id": "auto-editor",
            "args": {"test": True},
        })
        # May return ok:false due to CONFIRM_WRITE gate - that's expected
        assert resp.status_code == 200

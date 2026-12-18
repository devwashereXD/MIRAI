"""End-to-end checks for the department vault, router and autonomous agent.

Run from the project root:
    BACKEND/venv/Scripts/python -m pytest -q tests/test_departments_deploy.py
"""

import json
import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "BACKEND"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

import department_router  # noqa: E402
import gate  # noqa: E402
import vault_db  # noqa: E402
import vault_sync  # noqa: E402
from agents.autonomous import AutonomousAgent  # noqa: E402


@pytest.fixture(scope="module")
def db(tmp_path_factory):
    path = tmp_path_factory.mktemp("dept") / "mirai.db"
    vault_dir = str(tmp_path_factory.mktemp("vault"))
    vault_sync.seed_vault(str(ROOT / "skills" / "departments.json"), vault_dir)
    vault_sync.sync_vault_to_db(vault_dir, str(path))
    return str(path)


def test_manifest_has_all_repos():
    manifest = json.loads((ROOT / "skills" / "departments.json").read_text(encoding="utf-8"))
    repos = manifest["repos"]
    assert len(repos) >= 100, f"only {len(repos)} repos"
    for repo in repos:
        assert {"id", "dept", "lane", "repo", "run_cmd", "tier"} <= set(repo)
        assert repo["tier"] in {"SAFE_READ", "CONFIRM_WRITE"}
    assert any(r["lane"] == "instagram" for r in repos), "bonus instagram repo missing"


def test_departments_balanced():
    manifest = json.loads((ROOT / "skills" / "departments.json").read_text(encoding="utf-8"))
    counts = {}
    for repo in manifest["repos"]:
        counts[repo["dept"]] = counts.get(repo["dept"], 0) + 1
    assert set(counts) == {"business", "youtube", "coding"}
    assert max(counts.values()) - min(counts.values()) <= 2, counts


def test_vault_nodes_and_edges(db):
    graph = vault_db.query_graph(db)
    assert len(graph["nodes"]) >= 100
    assert len(graph["edges"]) >= 100
    repos = [n for n in graph["nodes"] if n["kind"] == "repo"]
    assert len(repos) >= 100


def test_fts_search_finds_repo(db):
    hits = vault_db.search_nodes(db, "shopify", limit=5)
    assert hits, "no FTS hits for shopify"


def test_confirm_write_blocked_without_approval(db):
    node = vault_db.get_node(db, "yt_ig_instagrapi")
    assert node is not None
    with pytest.raises(PermissionError):
        department_router.dispatch_repo("yt_ig_instagrapi", [], None, db, True)


def test_confirm_write_allowed_after_approval(db):
    approval = gate.require_approval("test", "dispatch", {"repo": "yt_ig_instagrapi"}, db)
    gate.resolve_approval(approval, True, db)
    result = department_router.dispatch_repo("yt_ig_instagrapi", [], approval, db, True)
    assert result["dry_run"] is True
    assert result["tier"] == "CONFIRM_WRITE"


def test_rejected_approval_still_blocked(db):
    approval = gate.require_approval("test", "dispatch", {}, db)
    gate.resolve_approval(approval, False, db)
    with pytest.raises(PermissionError):
        department_router.dispatch_repo("yt_ig_instagrapi", [], approval, db, True)


def test_autonomous_agent_writes_vein(db, tmp_path):
    vault_dir = tmp_path / "vault"
    vault_dir.mkdir()
    (vault_dir / "veins").mkdir()
    agent = AutonomousAgent("edit a youtube video and add captions", None, db, str(vault_dir))
    report = agent.run()
    assert report["picked"], "agent picked no repos"
    assert Path(report["vein_path"]).exists()
    assert all(n.get("kind") != "hub" for n in [vault_db.get_node(db, r) for r in report["picked"]])
    assert len(report["probes"]) + len(report["queued_approvals"]) == len(report["picked"])


def test_api_routes(db, monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    import routes_departments

    monkeypatch.setattr(routes_departments, "DB", db)
    app = FastAPI()
    app.include_router(routes_departments.router)
    client = TestClient(app)

    assert client.get("/api/departments").status_code == 200
    graph = client.get("/api/vault/graph")
    assert graph.status_code == 200 and len(graph.json()["nodes"]) > 0

    blocked = client.post(
        "/api/departments/youtube/dispatch",
        json={"repo_id": "yt_ig_instagrapi", "args": [], "dry_run": True},
    )
    assert blocked.status_code == 403

    missing = client.post(
        "/api/departments/youtube/dispatch",
        json={"repo_id": "nope/nope", "args": [], "dry_run": True},
    )
    assert missing.status_code == 404

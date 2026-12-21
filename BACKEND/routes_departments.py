# BACKEND/routes_departments.py
"""FastAPI routes for departments, the vault graph, and gated dispatch."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

import department_router as dr
import vault_db
import vault_sync

router = APIRouter()
DB = vault_db.DEFAULT_DB

# Injected by server.py at boot: callable(permission_name) -> bool.
# None (standalone tests) = no check; server runtime always sets it.
PERMISSION_CHECK = None


def _workspace_allowed() -> bool:
    if PERMISSION_CHECK is None:
        return True
    try:
        return bool(PERMISSION_CHECK("workspace_read"))
    except Exception:
        return False


class DispatchReq(BaseModel):
    repo_id: str
    args: list[str] = []
    approval_id: str | None = None
    dry_run: bool = False


@router.get("/api/departments")
def api_departments():
    counts = vault_db.department_counts(DB)
    graph = vault_db.query_graph(DB)
    lanes: dict[str, list[str]] = {}
    for node in graph["nodes"]:
        if node.get("kind") == "repo" and node.get("lane"):
            lanes.setdefault(node.get("dept") or "unknown", [])
            if node["lane"] not in lanes[node.get("dept") or "unknown"]:
                lanes[node.get("dept") or "unknown"].append(node["lane"])
    return {"departments": counts, "lanes": lanes, "total": sum(counts.values())}


@router.get("/api/departments/{dept}/repos")
def api_dept_repos(dept: str, q: str = "", lane: str | None = None, limit: int = 50):
    if q:
        rows = vault_db.search_nodes(DB, q, dept, limit)
    else:
        rows = [
            n for n in vault_db.query_graph(DB, dept, None)["nodes"]
            if n.get("kind") == "repo"
        ]
    return [r for r in rows if not lane or r.get("lane") == lane][:limit]


@router.get("/api/vault/graph")
def api_graph(dept: str | None = None, tag: str | None = None):
    return vault_db.query_graph(DB, dept, tag)


@router.post("/api/vault/sync")
def api_sync():
    if not _workspace_allowed():
        raise HTTPException(403, "I need your permission to use your files and memory \u2014 allow it in Settings, then Permissions")
    return vault_sync.sync_vault_to_db()


@router.post("/api/departments/{dept}/dispatch")
def api_dispatch(dept: str, req: DispatchReq):
    if not _workspace_allowed():
        raise HTTPException(403, "I need your permission to use your files and memory \u2014 allow it in Settings, then Permissions")
    try:
        return dr.dispatch_repo(req.repo_id, req.args, req.approval_id, DB, req.dry_run)
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except KeyError as e:
        raise HTTPException(404, str(e))

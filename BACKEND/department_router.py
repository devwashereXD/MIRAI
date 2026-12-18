# BACKEND/department_router.py
"""Match a prompt to department repos and dispatch them behind the approval gate."""
import json
import shlex
import subprocess

import gate
import vault_db
from vault_db import DEFAULT_DB


def match_repos(prompt: str, dept: str | None = None, db_path: str = DEFAULT_DB, limit: int = 5) -> list[dict]:
    """FTS5 lookup over the vault. Returns full node rows, best match first."""
    return vault_db.search_nodes(db_path, prompt, dept, limit)


def lane_scores(prompt: str) -> list[tuple[float, str, str]]:
    """Map a goal onto (department, lane) pairs using the shared vocabulary.

    FTS alone fails on intent words: "captioned shorts" contains no repo name,
    so it lands on whichever lane happens to share a token. Scoring the goal
    against the same keyword table the ingestor uses gives a real intent match.
    """
    from pdf_ingestor import RULES

    text = (prompt or "").lower()
    best: dict[tuple[str, str], float] = {}
    for words, (dept, lane) in RULES:
        hits = sum(1.0 for word in words if word in text)
        if not hits:
            continue
        key = (dept, lane)
        best[key] = max(best.get(key, 0.0), hits)
    return sorted(
        ((score, dept, lane) for (dept, lane), score in best.items()),
        reverse=True,
    )


def plan_repos(
    prompt: str,
    dept: str | None = None,
    db_path: str = DEFAULT_DB,
    max_lanes: int = 6,
) -> list[dict]:
    """One repo per intent-matched lane, FTS filling whatever slots remain."""
    picks: list[dict] = []
    seen: set[str] = set()

    for _score, d, lane in lane_scores(prompt):
        if dept and d != dept:
            continue
        rows = vault_db.list_repos(db_path, d, lane, limit=1)
        if not rows:
            continue
        node = rows[0]
        if node["id"] in seen:
            continue
        picks.append(node)
        seen.add(node["id"])
        if len(picks) >= max_lanes:
            return picks

    if len(picks) < max_lanes:
        for node in vault_db.search_nodes(db_path, prompt, dept, max_lanes * 3):
            if node.get("kind") != "repo" or node["id"] in seen:
                continue
            picks.append(node)
            seen.add(node["id"])
            if len(picks) >= max_lanes:
                break
    return picks


def dispatch_repo(
    repo_id: str,
    args: list[str] | None = None,
    approval_id: str | None = None,
    db_path: str = DEFAULT_DB,
    dry_run: bool = False,
    timeout: int = 120,
) -> dict:
    """Run one repo's probe command.

    CONFIRM_WRITE repos raise PermissionError unless approval_id resolves to an
    approved gate row.
    """
    node = vault_db.get_node(db_path, repo_id)
    if not node:
        raise KeyError(f"Unknown repo_id: {repo_id}")

    meta = json.loads(node.get("meta_json") or "{}")
    tier = meta.get("tier", "SAFE_READ")
    run_cmd = meta.get("run_cmd", "")

    if tier == "CONFIRM_WRITE":
        gate.assert_approved(approval_id, db_path)

    cmd = shlex.split(run_cmd) + list(args or [])
    if dry_run or not cmd:
        return {"ok": True, "dry_run": True, "repo_id": repo_id, "tier": tier, "cmd": cmd}

    try:
        p = subprocess.run(cmd, shell=False, capture_output=True, text=True, timeout=timeout)
        return {
            "ok": p.returncode == 0,
            "returncode": p.returncode,
            "cmd": cmd,
            "stdout": (p.stdout or "")[:8192],
            "stderr": (p.stderr or "")[:8192],
        }
    except (FileNotFoundError, subprocess.TimeoutExpired) as e:
        return {"ok": False, "returncode": -1, "cmd": cmd, "stdout": "", "stderr": str(e)[:8192]}

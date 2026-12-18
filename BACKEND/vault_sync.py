"""Two-way sync between the markdown vault and SQLite.

Markdown is the source of truth a human edits in Obsidian; SQLite is the index
the app queries. Stdlib only.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any

from vault_db import init_vault_db, replace_edges, upsert_node

WIKILINK_RE = re.compile(r"\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]")
FM_RE = re.compile(r"\A---\r?\n(.*?)\r?\n---\r?\n?", re.S)
TAGS_RE = re.compile(r"^tags:\s*\[(.*?)\]\s*$", re.M)


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-")


def _frontmatter_block(meta: dict, tags: list[str], extra: list[str] | None = None) -> str:
    lines = ["---"]
    for key, value in meta.items():
        if value is None:
            continue
        if isinstance(value, (list, tuple)):
            lines.append(f"{key}: [{', '.join(str(v) for v in value)}]")
        else:
            text = str(value).replace('"', "'")
            lines.append(f'{key}: "{text}"' if (" " in text or ":" in text) else f"{key}: {text}")
    lines.append(f"tags: [{', '.join(tags)}]")
    lines.extend(extra or [])
    lines.append("---")
    return "\n".join(lines)


def seed_vault(
    manifest_path: str = "skills/departments.json",
    vault_dir: str = "vault",
) -> int:
    """Write one hub note per department plus one note per repo. Returns note count."""
    with open(manifest_path, encoding="utf-8") as fh:
        manifest = json.load(fh)

    repos: list[dict] = manifest["repos"]
    departments = manifest.get("departments", {})

    by_dept: dict[str, list[dict]] = {}
    for repo in repos:
        by_dept.setdefault(repo["dept"], []).append(repo)

    os.makedirs(os.path.join(vault_dir, "veins"), exist_ok=True)
    keep = os.path.join(vault_dir, "veins", ".gitkeep")
    if not os.path.exists(keep):
        open(keep, "w", encoding="utf-8").close()

    written = 0
    for dept, items in by_dept.items():
        folder = os.path.join(vault_dir, "departments", dept)
        os.makedirs(folder, exist_ok=True)

        lanes: dict[str, list[dict]] = {}
        for item in items:
            lanes.setdefault(item["lane"], []).append(item)

        hub_lines = [
            _frontmatter_block(
                {"id": f"dept_{dept}_index", "kind": "hub", "dept": dept, "title": f"{dept} department"},
                [dept, "hub"],
            ),
            f"# {dept.title()} department",
            "",
            f"{len(items)} repos across {len(lanes)} lanes.",
            "",
        ]
        for lane in sorted(lanes):
            hub_lines.append(f"## {lane}")
            for item in sorted(lanes[lane], key=lambda r: r["repo"].lower()):
                hub_lines.append(
                    f"- [[departments/{dept}/{_slug(item['repo'])}]] - `{item['repo']}` ({item['tier']})"
                )
            hub_lines.append("")

        gated = [i["repo"] for i in items if i["tier"] == "CONFIRM_WRITE"]
        hub_lines.append("## Write gate")
        hub_lines.append(
            "Requires approval: " + (", ".join(f"`{g}`" for g in gated) if gated else "none")
        )
        hub_lines.append("")

        hub_path = os.path.join(folder, "_index.md")
        with open(hub_path, "w", encoding="utf-8") as fh:
            fh.write("\n".join(hub_lines))
        written += 1

        for item in items:
            lane_peers = sorted(
                (p for p in lanes[item["lane"]] if p["repo"] != item["repo"]),
                key=lambda r: r["repo"].lower(),
            )
            links = [f"[[departments/{dept}/_index]]"]
            if lane_peers:
                links.append(f"[[departments/{dept}/{_slug(lane_peers[0]['repo'])}]]")

            body = [
                _frontmatter_block(
                    {
                        "id": item["id"],
                        "kind": "repo",
                        "dept": item["dept"],
                        "lane": item["lane"],
                        "repo": item["repo"],
                        "tier": item["tier"],
                        "run_cmd": item["run_cmd"],
                    },
                    item.get("tags") or [item["dept"], item["lane"]],
                    [f"repo_url: https://github.com/{item['repo']}"],
                ),
                f"# {item['repo']}",
                "",
                (item.get("summary") or "").strip() or f"{item['repo']} ({item['lane']}).",
                "",
                f"Lane: `{item['lane']}` · Tier: `{item['tier']}`",
                f"Probe: `{item['run_cmd']}`",
                "",
                "Links: " + " ".join(links),
                "",
            ]
            path = os.path.join(folder, f"{_slug(item['repo'])}.md")
            with open(path, "w", encoding="utf-8") as fh:
                fh.write("\n".join(body))
            written += 1

    return written


def parse_md(md_path: str) -> tuple[dict, list[str], list[str], str]:
    """Return (frontmatter dict, tags, wikilink targets, markdown body).

    The body matters: it carries each note's description, and that text is what
    full-text search actually matches on.
    """
    with open(md_path, encoding="utf-8", errors="replace") as fh:
        text = fh.read()

    meta: dict[str, Any] = {}
    body = text
    match = FM_RE.match(text)
    if match:
        body = text[match.end():]
        for line in match.group(1).splitlines():
            if ":" not in line:
                continue
            key, _, raw = line.partition(":")
            key = key.strip()
            raw = raw.strip()
            if not key:
                continue
            if raw.startswith("[") and raw.endswith("]"):
                meta[key] = [v.strip().strip("\"'") for v in raw[1:-1].split(",") if v.strip()]
            else:
                meta[key] = raw.strip("\"'")

    tags = [t.lower() for t in (meta.get("tags") or []) if t]
    links = [m.group(1).strip() for m in WIKILINK_RE.finditer(text)]
    return meta, tags, links, body.strip()


def sync_vault_to_db(
    vault_dir: str = "vault",
    db_path: str = "mirai.db",
) -> dict:
    """Walk the vault, resolve wikilinks, upsert everything into SQLite."""
    init_vault_db(db_path)

    notes: list[tuple[str, dict, list[str], list[str], str]] = []
    for root, _dirs, files in os.walk(vault_dir):
        for name in files:
            if not name.endswith(".md"):
                continue
            full = os.path.join(root, name)
            rel = os.path.relpath(full, vault_dir).replace("\\", "/")
            meta, tags, links, body = parse_md(full)
            notes.append((rel, meta, tags, links, body))

    # path (without .md) -> node id, so [[wikilinks]] resolve to real rows.
    path_to_id: dict[str, str] = {}
    for rel, meta, _tags, _links, _body in notes:
        node_id = meta.get("id") or _slug(rel[:-3])
        path_to_id[rel[:-3]] = node_id
        path_to_id[rel[:-3].lstrip("/")] = node_id

    nodes_written = 0
    edges_written = 0
    pending_edges: list[tuple[str, list[tuple[str, str]]]] = []

    for rel, meta, tags, links, note_body in notes:
        node_id = meta.get("id") or _slug(rel[:-3])
        title = meta.get("title") or os.path.basename(rel)[:-3]
        if meta.get("kind") == "repo" and meta.get("repo"):
            title = meta["repo"]

        edges: list[tuple[str, str]] = []
        for link in links:
            target = path_to_id.get(link) or path_to_id.get(link.lstrip("/"))
            if target and target != node_id:
                edges.append((target, "link"))
        pending_edges.append((node_id, edges))

        # Index the real note text, not just the frontmatter keys. Without this,
        # full-text search can never match a repo by what it actually does.
        meta_text = " ".join(
            str(v) for k, v in meta.items() if k not in {"id", "tags", "kind"}
        )
        body = f"{meta_text} {meta.get('repo') or ''} {note_body}".strip()

        # Pass 1: nodes only. Edges are written after every node exists.
        upsert_node(
            db_path,
            {
                "id": node_id,
                "kind": meta.get("kind") or "note",
                "dept": meta.get("dept"),
                "lane": meta.get("lane"),
                "title": title,
                "path": rel,
                "body": body.strip(),
                "meta_json": json.dumps({k: v for k, v in meta.items() if k != "tags"}),
            },
            tags=tags,
            edges=[],
        )
        nodes_written += 1

    # Pass 2: now that all ids exist, resolve and write edges.
    for node_id, edges in pending_edges:
        if edges:
            edges_written += replace_edges(db_path, node_id, edges)

    return {
        "notes": len(notes),
        "nodes": nodes_written,
        "edges": edges_written,
        "db": db_path,
    }


if __name__ == "__main__":
    n = seed_vault()
    print("notes written:", n)
    print("sync:", sync_vault_to_db())

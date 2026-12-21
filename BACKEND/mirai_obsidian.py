"""Obsidian-Brain compliant persistent vault logger for MIRAI.

Follows obsidian-brain rules:
- Vault layout: 00-Index.md, agent/, workspaces/, decisions/, daily/, personal/
- Never modifies or deletes anything in personal/
- Append-only dated entries with valid YAML properties and [[wikilinks]]
- Redacts API keys, bearer tokens, and secret assignments before writing
"""

from __future__ import annotations

import datetime as dt
import io
import os
import re
import zipfile
from pathlib import Path
from typing import Any

_REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_VAULT_ROOT = Path(os.getenv("MIRAI_OBSIDIAN_VAULT", str(_REPO_ROOT / "obsidian_vault")))

_SECRET_PATTERNS = [
    re.compile(r"nvapi-[A-Za-z0-9_\-]{12,}", re.I),
    re.compile(r"sk-[A-Za-z0-9_\-]{12,}", re.I),
    re.compile(r"AIza[0-9A-Za-z_\-]{20,}"),
    re.compile(r"Bearer\s+[A-Za-z0-9._\-]{12,}", re.I),
    re.compile(
        r"\b([A-Z_]*(?:API_KEY|SECRET|TOKEN|PASSWORD)[A-Z_]*)\s*[:=]\s*['\"]?[^\s'\"]{6,}['\"]?",
        re.I,
    ),
]


def redact_secrets(text: str) -> str:
    """Strip known credential patterns before anything enters Obsidian notes."""
    out = str(text or "")
    for pat in _SECRET_PATTERNS:
        out = pat.sub("[REDACTED]", out)
    return out


VAULT_EXT_DIRS = ("Chats", "Brain", "Knowledge", "Skills", "Self")


def _ensure_vault(root: Path = DEFAULT_VAULT_ROOT) -> dict[str, Path]:
    today = dt.date.today().isoformat()
    dirs = {
        "root": root,
        "agent": root / "agent",
        "workspaces": root / "workspaces",
        "decisions": root / "decisions",
        "daily": root / "daily",
        "personal": root / "personal",
        "chats": root / "Chats",
        "brain": root / "Brain",
        "knowledge": root / "Knowledge",
        "skills": root / "Skills",
        "self": root / "Self",
    }
    for d in dirs.values():
        d.mkdir(parents=True, exist_ok=True)

    index_path = root / "00-Index.md"
    if not index_path.exists():
        index_path.write_text(
            "---\n"
            "type: index\n"
            "workspace: project-mirai\n"
            "status: active\n"
            f"date: {today}\n"
            "tags: [index, mirai]\n"
            "---\n\n"
            "# MIRAI Obsidian Vault\n\n"
            "Shared persistent memory maintained by MIRAI whenever you say **\"memorize it\"**.\n\n"
            "## Map\n"
            "- [[workspaces/project-mirai|Project MIRAI Workspace]]\n"
            "- [[agent/memorized|Memorized Facts]]\n"
            f"- [[daily/{today}|Today's Log ({today})]]\n\n"
            "> [!note] Safety\n"
            "> `personal/` is strictly read-only for agents. Secrets are redacted before writing.\n",
            encoding="utf-8",
        )

    ws_path = dirs["workspaces"] / "project-mirai.md"
    if not ws_path.exists():
        ws_path.write_text(
            "---\n"
            "type: workspace\n"
            "workspace: project-mirai\n"
            "status: active\n"
            f"date: {today}\n"
            "tags: [workspace, mirai]\n"
            "---\n\n"
            "# Project MIRAI\n\n"
            "Local autonomous assistant with NVIDIA NIM routing, Edge-TTS voice, Code-Mode token optimization, and Obsidian-backed memory.\n\n"
            "See [[00-Index]] and [[agent/memorized]].\n",
            encoding="utf-8",
        )

    mem_path = dirs["agent"] / "memorized.md"
    if not mem_path.exists():
        mem_path.write_text(
            "---\n"
            "type: memory\n"
            "workspace: project-mirai\n"
            "status: active\n"
            f"date: {today}\n"
            "tags: [memory, memorized]\n"
            "---\n\n"
            "# Memorized Facts\n\n"
            "Append-only log of notes saved via **\"memorize it\"**. Links: [[00-Index]] · [[workspaces/project-mirai]].\n\n",
            encoding="utf-8",
        )

    daily_path = dirs["daily"] / f"{today}.md"
    if not daily_path.exists():
        daily_path.write_text(
            "---\n"
            "type: daily\n"
            "workspace: project-mirai\n"
            "status: active\n"
            f"date: {today}\n"
            "tags: [daily, log]\n"
            "---\n\n"
            f"# Daily Log — {today}\n\n"
            "Links: [[00-Index]] · [[workspaces/project-mirai]] · [[agent/memorized]].\n\n",
            encoding="utf-8",
        )

    # Self-improvement docs (seeded once; updated atomically by reflection)
    for doc_name, heading in (
        ("USER_POV.md", "How Vasu thinks, decides, and prefers things explained."),
        ("SELF_IMPROVE.md", "Lessons MIRAI has learned about serving Vasu better."),
    ):
        p = dirs["self"] / doc_name
        if not p.exists():
            p.write_text(
                "---\ntype: self\nstatus: active\n"
                f"date: {today}\ntags: [self, mirai]\n---\n\n"
                f"# {doc_name[:-3].replace('_', ' ')}\n\n{heading}\n",
                encoding="utf-8",
            )

    return {**dirs, "index": index_path, "workspace": ws_path, "memorized": mem_path, "daily_note": daily_path}


def vault_slug(text: str, fallback: str = "untitled") -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", str(text or "").lower()).strip("-")
    return (slug[:60].strip("-") or fallback)


def _unique_md_path(folder: Path, base: str) -> Path:
    candidate = folder / f"{base}.md"
    n = 2
    while candidate.exists():
        candidate = folder / f"{base}-{n}.md"
        n += 1
    return candidate


def atomic_write_text(path: Path, content: str) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(content, encoding="utf-8")
    tmp.replace(path)


def read_self_doc(name: str, root: Path = DEFAULT_VAULT_ROOT) -> str:
    safe = Path(str(name or "")).name
    if safe not in {"USER_POV.md", "SELF_IMPROVE.md"}:
        return ""
    paths = _ensure_vault(root)
    try:
        return redact_secrets((paths["self"] / safe).read_text(encoding="utf-8", errors="ignore"))
    except OSError:
        return ""


def write_chat_backup(
    title: str,
    messages: list[dict[str, Any]],
    provider: str = "",
    model: str = "",
    root: Path = DEFAULT_VAULT_ROOT,
) -> dict[str, Any]:
    """Write one full conversation to vault/Chats/{YYYY-MM-DD}_{slug}.md (never overwrites)."""
    paths = _ensure_vault(root)
    today = dt.date.today().isoformat()
    slug = vault_slug(title or "chat")
    target = _unique_md_path(paths["chats"], f"{today}_{slug}")
    lines = [
        "---",
        f"date: {today}",
        f"title: {redact_secrets(str(title or 'Chat'))[:120]}",
        f"model: {redact_secrets(str(model or ''))[:120]}",
        f"provider: {redact_secrets(str(provider or ''))[:60]}",
        "tags: [mirai, chat-backup]",
        "---",
        "",
        f"# {redact_secrets(str(title or 'Chat'))[:160]}",
        "",
    ]
    for m in messages or []:
        role = str((m or {}).get("role") or "user")
        who = "You" if role == "user" else "MIRAI"
        body = redact_secrets(str((m or {}).get("text") or (m or {}).get("body") or "")).strip()
        if body:
            lines.append(f"## {who}\n\n{body}\n")
    atomic_write_text(target, "\n".join(lines))
    return {"ok": True, "path": str(target.relative_to(root)), "filename": target.name}


def save_knowledge_dump(
    title: str,
    text: str,
    source_url: str = "",
    root: Path = DEFAULT_VAULT_ROOT,
) -> dict[str, Any]:
    paths = _ensure_vault(root)
    today = dt.date.today().isoformat()
    slug = vault_slug(title or "knowledge")
    target = _unique_md_path(paths["knowledge"], f"{today}_{slug}")
    body = redact_secrets(str(text or "")).strip()
    front = [
        "---",
        "type: knowledge",
        f"date: {today}",
        f"title: {redact_secrets(str(title or 'Knowledge'))[:120]}",
    ]
    if source_url:
        front.append(f"source: {redact_secrets(str(source_url))[:300]}")
    front += ["tags: [knowledge, dump]", "---", "", f"# {redact_secrets(str(title or 'Knowledge'))[:160]}", ""]
    atomic_write_text(target, "\n".join(front) + body + "\n")
    return {"ok": True, "path": str(target.relative_to(root)), "filename": target.name}


def list_knowledge_items(root: Path = DEFAULT_VAULT_ROOT) -> list[dict[str, Any]]:
    paths = _ensure_vault(root)
    items: list[dict[str, Any]] = []
    for md in sorted(paths["knowledge"].glob("*.md"), reverse=True):
        try:
            head = md.read_text(encoding="utf-8", errors="ignore")[:600]
        except OSError:
            continue
        title = md.stem
        for line in head.splitlines():
            if line.startswith("title:"):
                title = line.split(":", 1)[1].strip()
                break
        items.append({"filename": md.name, "title": title, "path": f"Knowledge/{md.name}"})
    return items[:50]


def index_vault_file(rel_path: str, title: str, body: str, kind: str = "note", root: Path = DEFAULT_VAULT_ROOT) -> bool:
    """Best-effort index into mirai.db nodes/nodes_fts. Returns True on success."""
    try:
        import vault_db

        node_id = vault_slug(rel_path.replace("/", "-"))[:80] or "vault-note"
        vault_db.upsert_node(
            vault_db.DEFAULT_DB,
            {
                "id": node_id,
                "kind": kind,
                "title": (title or rel_path)[:160],
                "path": rel_path,
                "body": redact_secrets(str(body or ""))[:12000],
            },
            tags=["vault", kind],
        )
        return True
    except Exception:
        return False


# ── Hidden internal log (never shown in main chat) ───────────────────────────
LOG_DIR = Path(__file__).resolve().parent / "logs"
LOG_FILE = LOG_DIR / "mirai_internal.jsonl"


def internal_log(event: str, detail: str = "") -> None:
    try:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        if LOG_FILE.exists() and LOG_FILE.stat().st_size > 5_000_000:
            stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
            LOG_FILE.replace(LOG_DIR / f"mirai_internal-{stamp}.jsonl")
        entry = {
            "ts": dt.datetime.now(dt.timezone.utc).isoformat(),
            "event": str(event)[:60],
            "detail": redact_secrets(str(detail or ""))[:600],
        }
        with LOG_FILE.open("a", encoding="utf-8") as fh:
            fh.write(json_line(entry) + "\n")
    except Exception:
        pass


def json_line(obj: dict) -> str:
    import json as _json

    return _json.dumps(obj, ensure_ascii=False)


def read_internal_logs(limit: int = 200) -> list[dict[str, Any]]:
    if not LOG_FILE.exists():
        return []
    try:
        lines = LOG_FILE.read_text(encoding="utf-8", errors="ignore").splitlines()[-max(1, min(1000, limit)):]
    except OSError:
        return []
    out: list[dict[str, Any]] = []
    for line in lines:
        try:
            import json as _json

            out.append(_json.loads(line))
        except Exception:
            continue
    return out


def archive_internal_logs() -> dict[str, Any]:
    """Rotate (never wipe) the internal log: rename with timestamp, start fresh."""
    if not LOG_FILE.exists():
        return {"ok": True, "archived": None}
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    dest = LOG_DIR / f"mirai_internal-{stamp}.jsonl"
    LOG_FILE.replace(dest)
    return {"ok": True, "archived": dest.name}


def memorize_to_obsidian(
    content: str,
    *,
    tag: str = "memorized",
    workspace: str = "project-mirai",
    author: str = "mirai",
    root: Path = DEFAULT_VAULT_ROOT,
) -> dict[str, Any]:
    """Append a redacted, timestamped receipt to agent/memorized.md and daily/YYYY-MM-DD.md."""
    clean = redact_secrets(content).strip()
    if not clean:
        return {"ok": False, "error": "Nothing to memorize."}
    clean_one_line = re.sub(r"\s+", " ", clean)[:1200]
    safe_tag = re.sub(r"[^a-zA-Z0-9_-]", "", tag or "memorized")[:24] or "memorized"
    now = dt.datetime.now()
    date_str = now.date().isoformat()
    time_str = now.strftime("%H:%M")

    paths = _ensure_vault(root)
    entry = f"- {date_str} {time_str} [{author}] ({safe_tag}) {clean_one_line} — [[workspaces/{workspace}]]\n"

    with paths["memorized"].open("a", encoding="utf-8") as fh:
        fh.write(entry)
    with paths["daily_note"].open("a", encoding="utf-8") as fh:
        fh.write(entry)

    return {
        "ok": True,
        "date": date_str,
        "time": time_str,
        "saved_text": clean_one_line,
        "vault_root": str(root),
        "files": [
            f"obsidian_vault/agent/memorized.md",
            f"obsidian_vault/daily/{date_str}.md",
        ],
    }


def search_obsidian_vault(
    query: str,
    limit: int = 6,
    root: Path = DEFAULT_VAULT_ROOT,
) -> dict[str, Any]:
    """Search agent/, workspaces/, decisions/, and daily/ markdown files (never modifies personal/)."""
    paths = _ensure_vault(root)
    terms = [t for t in re.findall(r"[a-zA-Z0-9]{2,}", (query or "").lower())]
    hits: list[dict[str, Any]] = []
    scan_dirs = [paths["agent"], paths["workspaces"], paths["decisions"], paths["daily"]]
    for folder in scan_dirs:
        if not folder.exists():
            continue
        for md in sorted(folder.glob("*.md"), reverse=True):
            try:
                text = md.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
            for line in text.splitlines():
                stripped = line.strip()
                if not stripped or stripped.startswith("---") or not stripped.startswith("- "):
                    continue
                low = stripped.lower()
                score = sum(1 for t in terms if t in low) if terms else 1
                if score > 0:
                    hits.append(
                        {
                            "note": f"{folder.name}/{md.name}",
                            "line": stripped[:260],
                            "score": score,
                        }
                    )
    hits.sort(key=lambda h: h["score"], reverse=True)
    return {"ok": True, "count": len(hits), "matches": hits[: max(1, min(12, limit))]}


_STOPWORDS = frozenset({
    "the", "and", "for", "that", "this", "with", "from", "have", "what", "when",
    "where", "which", "who", "how", "why", "are", "was", "were", "will", "would",
    "could", "should", "can", "may", "might", "you", "your", "our", "their",
    "about", "into", "over", "under", "after", "before", "just", "like", "need",
    "help", "make", "tell", "give", "show", "please", "want", "know", "does",
    "did", "not", "but", "all", "any", "some", "more", "than", "then", "also",
    "there", "here", "been", "being", "its", "they", "them", "she", "him", "his",
    "her", "hey", "hello", "mirai", "yes", "okay", "sure", "very", "much",
})


def _extract_content_terms(query: str) -> list[str]:
    return [
        t for t in re.findall(r"[a-zA-Z0-9]{3,}", (query or "").lower())
        if t not in _STOPWORDS
    ]


def get_relevant_obsidian_context(
    query: str,
    limit: int = 3,
    max_chars: int = 520,
    root: Path = DEFAULT_VAULT_ROOT,
) -> list[dict[str, str]]:
    """Return top deduplicated, redacted Obsidian bullets relevant to query (excludes personal/)."""
    terms = _extract_content_terms(query)
    if not terms:
        return []
    paths = _ensure_vault(root)
    scan_dirs = [paths["agent"], paths["decisions"], paths["workspaces"], paths["daily"]]
    candidates: list[tuple[int, str, str, str]] = []
    seen_payloads: set[str] = set()
    for folder in scan_dirs:
        if not folder.exists():
            continue
        for md in sorted(folder.glob("*.md"), reverse=True):
            try:
                text = md.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
            for line in text.splitlines():
                stripped = line.strip()
                if not stripped or stripped.startswith("---") or not stripped.startswith("- "):
                    continue
                low = stripped.lower()
                matched = sum(1 for t in terms if re.search(rf"\b{re.escape(t)}", low))
                if matched <= 0:
                    continue
                safe_line = redact_secrets(stripped[2:].strip())
                # Deduplicate identical bullets mirrored between agent/memorized.md and daily/.
                dedupe_key = re.sub(r"^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s*", "", safe_line).lower()
                if dedupe_key in seen_payloads:
                    continue
                seen_payloads.add(dedupe_key)
                recency = md.name if re.match(r"^\d{4}-\d{2}-\d{2}", md.name) else ""
                candidates.append((matched, recency, f"{folder.name}/{md.name}", safe_line[:220]))

    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    selected: list[dict[str, str]] = []
    used = 0
    for _score, _rec, note, line in candidates:
        if len(selected) >= max(1, min(6, limit)):
            break
        if used + len(line) > max_chars and selected:
            break
        selected.append({"note": note, "text": line})
        used += len(line)
    return selected


def get_obsidian_status(root: Path = DEFAULT_VAULT_ROOT) -> dict[str, Any]:
    """Return read-only summary of the Obsidian vault (excluding personal/)."""
    paths = _ensure_vault(root)
    note_count = sum(
        len(list(paths[k].glob("*.md")))
        for k in ("agent", "workspaces", "decisions", "daily")
        if paths[k].exists()
    )
    daily_lines: list[str] = []
    if paths["daily_note"].exists():
        daily_lines = [
            ln.strip()
            for ln in paths["daily_note"].read_text(encoding="utf-8", errors="ignore").splitlines()
            if ln.strip().startswith("- ")
        ][-8:]
    return {
        "ok": True,
        "vault_path": str(root),
        "note_count": note_count,
        "today_log": f"daily/{paths['daily_note'].name}",
        "recent_entries": daily_lines,
    }


_ALLOWED_EXPORT_DIRS = ("agent", "daily", "decisions", "workspaces")


def list_obsidian_notes(root: Path = DEFAULT_VAULT_ROOT) -> list[dict[str, Any]]:
    """List downloadable markdown notes (strictly excluding personal/)."""
    paths = _ensure_vault(root)
    notes: list[dict[str, Any]] = []
    idx = paths["index"]
    if idx.exists():
        notes.append({
            "path": "00-Index.md",
            "name": "00-Index.md",
            "folder": "root",
            "size_bytes": idx.stat().st_size,
        })
    for folder_name in _ALLOWED_EXPORT_DIRS:
        folder = paths[folder_name]
        if not folder.exists():
            continue
        for md in sorted(folder.glob("*.md"), reverse=True):
            notes.append({
                "path": f"{folder_name}/{md.name}",
                "name": md.name,
                "folder": folder_name,
                "size_bytes": md.stat().st_size,
            })
    return notes


def read_obsidian_note_for_download(rel_path: str, root: Path = DEFAULT_VAULT_ROOT) -> tuple[str, str]:
    """Safely read one allowed markdown note (redacted) for attachment download."""
    _ensure_vault(root)
    clean = str(rel_path or "").replace("\\", "/").strip().lstrip("/")
    if not clean or ".." in clean or not clean.lower().endswith(".md"):
        raise ValueError("Invalid markdown note path.")
    if clean == "00-Index.md":
        target = (root / "00-Index.md").resolve()
    else:
        parts = clean.split("/")
        if len(parts) != 2 or parts[0] not in _ALLOWED_EXPORT_DIRS:
            raise ValueError("Only agent/, daily/, decisions/, workspaces/, or 00-Index.md can be downloaded.")
        target = (root / parts[0] / parts[1]).resolve()
    if root.resolve() not in target.parents or not target.is_file():
        raise FileNotFoundError("Markdown note not found.")
    return target.name, redact_secrets(target.read_text(encoding="utf-8", errors="ignore"))


def build_obsidian_zip_bytes(root: Path = DEFAULT_VAULT_ROOT) -> bytes:
    """Bundle all non-personal Obsidian markdown notes into an in-memory zip archive."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for item in list_obsidian_notes(root):
            _name, content = read_obsidian_note_for_download(item["path"], root)
            zf.writestr(item["path"], content.encode("utf-8"))
    return buf.getvalue()

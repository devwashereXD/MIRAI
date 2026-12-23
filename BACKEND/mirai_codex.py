"""Codex-style workspace coding tools for MIRAI's agent loop (backend-only).

Extends the existing Code Mode agent loop with the capabilities a Codex-style
coding agent has on top of read-only inspection:
  - workspace_write_file : create or overwrite a workspace source file
  - workspace_edit_file  : exact-string patch of an existing workspace file
  - run_command          : run tests/lint read-only; everything else needs approval
  - git_status / git_diff / git_log : read-only repository inspection
  - git_commit           : stage named files and commit (needs approval)

Every effectful call returns a compact approval request tied to the existing
``/confirm`` token flow (``MiraiStateStore.issue_confirmation``). Read-only
tools run immediately. Secret files (.env, keys, certs), databases, excluded
directories (node_modules, venv, .git, dist...) and path traversal are always
refused, and destructive shell patterns are hard-blocked before approval.

No new dependencies, no background work, no UI changes. Everything stays
inert unless the user granted the existing ``workspace_read`` permission.
"""

from __future__ import annotations

import difflib
import os
import re
import shlex
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

WORKSPACE_ROOT = Path(__file__).resolve().parent.parent

MAX_WRITE_BYTES = 200_000
MAX_READ_BYTES = 512_000
MAX_DIFF_CHARS = 2800
MAX_COMMAND_CHARS = 600
MAX_COMMAND_TIMEOUT_S = 60
DEFAULT_COMMAND_TIMEOUT_S = 30
MAX_OUTPUT_CHARS = 1600
MAX_STDERR_CHARS = 1200
MAX_COMMIT_PATHS = 20

_SKIP_DIRS = {
    "node_modules",
    "venv",
    ".venv",
    ".git",
    "__pycache__",
    "dist",
    "build",
    "out",
    "test-results",
    "playwright-report",
    ".wrangler",
    ".codex-attachments",
    "vault",
}

_BLOCKED_NAME_SUFFIXES = {".pem", ".key", ".pfx", ".db", ".sqlite", ".sqlite3"}
_PROTECTED_NAMES = {
    "mirai.db",
    "mirai.db-wal",
    "mirai.db-shm",
    "mirai_memory.db",
    "mirai_brain.db",
    "mirai_video_studio.db",
}

CODEX_SYSTEM_HINT = (
    "Coding tools (workspace_read granted): discover them with mirai_search and run with mirai_execute - "
    "workspace_write_file, workspace_edit_file, run_command, git_status, git_diff, git_log, git_commit. "
    "Read a file before editing it, keep edits minimal, and verify with tests or lint via run_command. "
    "Edit, commit, and non-read-only shell calls return requires_confirmation and show the user an "
    "Approve/Deny card; if a call returns requires_confirmation, tell the user you are waiting for approval "
    "and never claim the action ran until a tool result confirms it."
)

CODEX_TOOL_NAMES = frozenset(
    {
        "workspace_write_file",
        "workspace_edit_file",
        "run_command",
        "git_status",
        "git_diff",
        "git_log",
        "git_commit",
    }
)

CODEX_TOOL_SCHEMAS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "workspace_write_file",
            "description": "Create or overwrite a workspace code file. Needs user approval before writing; secrets, env files, and databases are blocked.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Relative workspace path, e.g. 'BACKEND/note.py'."},
                    "content": {"type": "string", "description": "Complete UTF-8 file content (max 200 KB)."},
                },
                "required": ["path", "content"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "workspace_edit_file",
            "description": "Patch an existing workspace code file by replacing an exact old_string with new_string. Needs approval; returns a unified diff.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Relative workspace path."},
                    "old_string": {"type": "string", "description": "Exact text to find in the file."},
                    "new_string": {"type": "string", "description": "Replacement text."},
                    "replace_all": {"type": "boolean", "description": "Replace every occurrence (default false requires a unique match)."},
                },
                "required": ["path", "old_string", "new_string"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_command",
            "description": "Run a shell command in the workspace. Read-only test/lint commands (pytest, unittest, py_compile, ruff check, git status/diff/log) run directly; other commands need approval. Destructive commands are blocked.",
            "parameters": {
                "type": "object",
                "properties": {
                    "command": {"type": "string", "description": "Command line, e.g. 'python -m pytest BACKEND/tests -q'."},
                    "cwd": {"type": "string", "description": "Optional relative working directory inside the workspace."},
                    "timeout_s": {"type": "integer", "description": "Timeout in seconds (1-60, default 30)."},
                },
                "required": ["command"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "git_status",
            "description": "Show the workspace git branch and short status of changed files.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "git_diff",
            "description": "Show the workspace git diff patch for all files or one relative path.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Optional relative file or directory."},
                    "staged": {"type": "boolean", "description": "Show staged changes when true."},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "git_log",
            "description": "Show recent workspace git commits.",
            "parameters": {
                "type": "object",
                "properties": {"limit": {"type": "integer", "description": "Number of commits (1-20)."}},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "git_commit",
            "description": "Stage the listed workspace files and create a git commit. Needs user approval; never pushes.",
            "parameters": {
                "type": "object",
                "properties": {
                    "message": {"type": "string", "description": "Commit message."},
                    "paths": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Relative paths to include in the commit.",
                    },
                },
                "required": ["message", "paths"],
            },
        },
    },
]


# ── workspace path safety ────────────────────────────────────────────────────


def _root() -> Path:
    return Path(WORKSPACE_ROOT).resolve()


def _blocked_name(name: str) -> bool:
    low = name.lower()
    if low in _PROTECTED_NAMES:
        return True
    if low == ".env" or (low.startswith(".env.") and low != ".env.example"):
        return True
    return Path(low).suffix in _BLOCKED_NAME_SUFFIXES


def _resolve_relative(
    rel_path: str,
    *,
    for_write: bool = False,
    block_scripts: bool = True,
) -> tuple[Path | None, str]:
    """Resolve a workspace-relative path, refusing traversal, secrets and excluded dirs."""
    raw = str(rel_path or "").strip().replace("\\", "/")
    if not raw or len(raw) > 300 or "\x00" in raw:
        return None, "A valid workspace-relative path is required."
    if os.path.isabs(raw) or re.match(r"^[a-zA-Z]:", raw):
        return None, "Use a path relative to the workspace root."
    root = _root()
    try:
        candidate = (root / raw).resolve()
        candidate.relative_to(root)
    except Exception:
        return None, "Path is outside the workspace."
    parts = candidate.relative_to(root).parts
    if not parts:
        return None, "Path must name a file inside the workspace."
    if any(part in _SKIP_DIRS for part in parts):
        return None, "That directory is excluded for safety."
    if _blocked_name(candidate.name):
        return None, "Secret, environment, and database files are blocked."
    if for_write:
        if candidate.exists() and candidate.is_dir():
            return None, "Path is a directory, not a file."
        if block_scripts and candidate.suffix.lower() in {".exe", ".dll", ".bat", ".cmd", ".ps1", ".vbs"}:
            return None, "Executable and script files cannot be written by the agent."
    return candidate, ""


def _rel(candidate: Path) -> str:
    return str(candidate.relative_to(_root())).replace("\\", "/")


def _read_text(candidate: Path, max_bytes: int = MAX_READ_BYTES) -> tuple[str | None, str]:
    try:
        size = candidate.stat().st_size
    except OSError:
        return None, "File is unavailable."
    if size > max_bytes:
        return None, f"File is too large to edit safely ({size} bytes)."
    try:
        with open(candidate, "r", encoding="utf-8", newline="") as handle:
            return handle.read(), ""
    except UnicodeDecodeError:
        return None, "File is not UTF-8 text."
    except OSError as exc:
        return None, f"Could not read file: {exc}"


def _write_text(candidate: Path, content: str) -> None:
    candidate.parent.mkdir(parents=True, exist_ok=True)
    with open(candidate, "w", encoding="utf-8", newline="") as handle:
        handle.write(content)


def _unified_diff(rel_path: str, before: str, after: str) -> tuple[str, int, int]:
    diff_lines = list(
        difflib.unified_diff(
            before.splitlines(),
            after.splitlines(),
            fromfile=f"a/{rel_path}",
            tofile=f"b/{rel_path}",
            lineterm="",
            n=2,
        )
    )
    added = sum(1 for line in diff_lines if line.startswith("+") and not line.startswith("+++"))
    removed = sum(1 for line in diff_lines if line.startswith("-") and not line.startswith("---"))
    text = "\n".join(diff_lines)
    if len(text) > MAX_DIFF_CHARS:
        text = text[:MAX_DIFF_CHARS] + "\n... (diff truncated)"
    return text, added, removed


# ── write / edit executors ───────────────────────────────────────────────────


def write_file(path: str, content: str) -> dict[str, Any]:
    candidate, err = _resolve_relative(path, for_write=True)
    if candidate is None:
        return {"ok": False, "error": err}
    if not isinstance(content, str):
        return {"ok": False, "error": "content must be a string."}
    encoded = content.encode("utf-8", errors="replace")
    if len(encoded) > MAX_WRITE_BYTES:
        return {"ok": False, "error": f"Content exceeds the {MAX_WRITE_BYTES // 1000} KB write limit."}
    existed = candidate.exists()
    before = ""
    if existed:
        before, read_err = _read_text(candidate)
        if before is None:
            return {"ok": False, "error": read_err}
    try:
        _write_text(candidate, content)
    except OSError as exc:
        return {"ok": False, "error": f"Write failed: {exc}"}
    rel_path = _rel(candidate)
    diff, added, removed = _unified_diff(rel_path, before, content)
    return {
        "ok": True,
        "tool": "workspace_write_file",
        "path": rel_path,
        "created": not existed,
        "bytes": len(encoded),
        "lines_added": added,
        "lines_removed": removed,
        "diff": diff if existed else "",
    }


def edit_file(path: str, old_string: str, new_string: str, replace_all: bool = False) -> dict[str, Any]:
    candidate, err = _resolve_relative(path, for_write=True)
    if candidate is None:
        return {"ok": False, "error": err}
    if not candidate.is_file():
        return {"ok": False, "error": f"File does not exist: {path}"}
    if not isinstance(old_string, str) or not old_string:
        return {"ok": False, "error": "old_string must be non-empty."}
    if not isinstance(new_string, str):
        return {"ok": False, "error": "new_string must be a string."}
    if len(old_string) > 20_000 or len(new_string.encode("utf-8", errors="replace")) > MAX_WRITE_BYTES:
        return {"ok": False, "error": "Edit text is too large."}
    text, read_err = _read_text(candidate)
    if text is None:
        return {"ok": False, "error": read_err}

    old_value, new_value = old_string, new_string
    crlf_note = ""
    if old_value not in text and "\r\n" in text and "\r\n" not in old_value:
        old_value = old_value.replace("\n", "\r\n")
        new_value = new_value.replace("\n", "\r\n")
        crlf_note = " (matched CRLF line endings)"
    count = text.count(old_value)
    if count == 0:
        return {"ok": False, "error": "old_string was not found in the file. Read it again and copy the exact text."}
    if count > 1 and not replace_all:
        return {
            "ok": False,
            "error": f"old_string appears {count} times. Provide more surrounding context or set replace_all=true.",
        }
    updated = text.replace(old_value, new_value) if replace_all else text.replace(old_value, new_value, 1)
    try:
        _write_text(candidate, updated)
    except OSError as exc:
        return {"ok": False, "error": f"Write failed: {exc}"}
    rel_path = _rel(candidate)
    diff, added, removed = _unified_diff(rel_path, text, updated)
    return {
        "ok": True,
        "tool": "workspace_edit_file",
        "path": rel_path,
        "replacements": count if replace_all else 1,
        "lines_added": added,
        "lines_removed": removed,
        "diff": diff,
        "note": crlf_note.strip(),
    }


# ── git helpers ──────────────────────────────────────────────────────────────


def _cap(text: str, limit: int) -> tuple[str, bool]:
    if len(text) <= limit:
        return text, False
    return text[:limit] + f"\n... ({len(text) - limit} more characters)", True


def _git(args: list[str], timeout_s: float = 15.0) -> dict[str, Any]:
    git_bin = shutil.which("git")
    if not git_bin:
        return {"ok": False, "error": "git is not installed or not on PATH."}
    try:
        proc = subprocess.run(
            [git_bin, *args],
            cwd=str(_root()),
            capture_output=True,
            timeout=timeout_s,
            shell=False,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "git timed out."}
    except OSError as exc:
        return {"ok": False, "error": f"git failed to start: {exc}"}
    stdout = proc.stdout.decode("utf-8", errors="replace")
    stderr = proc.stderr.decode("utf-8", errors="replace")
    return {
        "ok": proc.returncode == 0,
        "exit_code": proc.returncode,
        "stdout": stdout,
        "stderr": stderr,
    }


def git_status() -> dict[str, Any]:
    res = _git(["status", "--short", "--branch"])
    if not res.get("ok"):
        return {
            "ok": False,
            "error": (res.get("stderr") or res.get("error") or "git status failed.").strip()[:400],
        }
    lines = [line for line in res.get("stdout", "").splitlines() if line.strip()]
    branch = ""
    changes: list[str] = []
    for line in lines:
        if line.startswith("##"):
            branch = line[2:].strip()
        else:
            changes.append(line.rstrip())
    return {"ok": True, "tool": "git_status", "branch": branch, "changes": changes[:60], "clean": not changes}


def git_diff(path: str = "", staged: bool = False) -> dict[str, Any]:
    args = ["diff"]
    if staged:
        args.append("--cached")
    rel_path = ""
    if path:
        candidate, err = _resolve_relative(path)
        if candidate is None:
            return {"ok": False, "error": err}
        rel_path = _rel(candidate)
        args.extend(["--", rel_path])
    res = _git(args, timeout_s=20.0)
    if not res.get("ok"):
        return {
            "ok": False,
            "error": (res.get("stderr") or res.get("error") or "git diff failed.").strip()[:400],
        }
    patch, truncated = _cap(res.get("stdout", ""), MAX_DIFF_CHARS)
    return {
        "ok": True,
        "tool": "git_diff",
        "path": rel_path or ".",
        "staged": bool(staged),
        "diff": patch or "No differences.",
        "truncated": truncated,
    }


def git_log(limit: int = 5) -> dict[str, Any]:
    bounded = max(1, min(int(limit or 5), 20))
    res = _git(["log", f"-n{bounded}", "--oneline", "--decorate"])
    if not res.get("ok"):
        return {
            "ok": False,
            "error": (res.get("stderr") or res.get("error") or "git log failed.").strip()[:400],
        }
    lines, truncated = _cap(res.get("stdout", ""), 2000)
    return {"ok": True, "tool": "git_log", "commits": [ln for ln in lines.splitlines() if ln.strip()], "truncated": truncated}


def git_commit(message: str, paths: list[str]) -> dict[str, Any]:
    msg = re.sub(r"\s+", " ", str(message or "")).strip()
    if not msg or len(msg) > 200:
        return {"ok": False, "error": "Commit message must be 1-200 characters."}
    if not isinstance(paths, list) or not paths:
        return {"ok": False, "error": "Provide at least one relative path to commit."}
    if len(paths) > MAX_COMMIT_PATHS:
        return {"ok": False, "error": f"Too many paths (max {MAX_COMMIT_PATHS})."}
    rel_paths: list[str] = []
    for item in paths:
        candidate, err = _resolve_relative(str(item), for_write=True, block_scripts=False)
        if candidate is None:
            return {"ok": False, "error": f"{item}: {err}"}
        rel_paths.append(_rel(candidate))
    add = _git(["add", "--", *rel_paths])
    if not add.get("ok"):
        return {
            "ok": False,
            "error": (add.get("stderr") or add.get("error") or "git add failed.").strip()[:400],
        }
    commit = _git(["commit", "-m", msg, "--", *rel_paths], timeout_s=30.0)
    if not commit.get("ok"):
        detail = (commit.get("stdout") or "") + (commit.get("stderr") or "")
        return {"ok": False, "error": (detail or "git commit failed.").strip()[:400]}
    summary = commit.get("stdout", "").strip()
    return {
        "ok": True,
        "tool": "git_commit",
        "message": msg,
        "paths": rel_paths,
        "summary": summary[:600],
    }


# ── command policy + executor ────────────────────────────────────────────────

_BLOCKED_COMMAND_RES = (
    re.compile(r"(^|[&|;\s])rm\s+(-[a-z-]+\s+)*", re.I),
    re.compile(r"\b(rmdir|rd\s+/s|del\s+/[a-z]|erase\s+/[a-z]|remove-item|ri)\b", re.I),
    re.compile(r"\b(format\s+[a-z]:|diskpart|bcdedit|shutdown|restart-computer|stop-computer)\b", re.I),
    re.compile(r"\b(taskkill|stop-process|kill\s+-9|pkill|killall)\b", re.I),
    re.compile(r"\b(reg\s+(delete|add|import)|sc\s+(delete|stop|config)|net\s+user|takeown|icacls|set-executionpolicy)\b", re.I),
    re.compile(r"\b(git\s+(push|reset|clean|filter-branch)|git\s+checkout\s+--|git\s+branch\s+-[dD])\b", re.I),
    re.compile(r"(os\._exit|kill[_-]?switch|mirai\.db|mirai_memory\.db)", re.I),
    re.compile(r"(\.env\b|(^|\s)env\s*:)", re.I),
    re.compile(r"\b(curl|wget|iwr|invoke-webrequest|invoke-restmethod|start-bitstransfer|netcat|nc)\b", re.I),
    re.compile(r"(^|\s)(format|mkfs|cipher)(\s|$)", re.I),
    re.compile(r">\s*([a-z]:|\\\\)", re.I),
)

_SAFE_PY_MODULES = {"pytest", "unittest", "py_compile", "compileall", "ruff", "tabnanny", "json.tool"}
_SAFE_GIT_READ = {"status", "diff", "log", "show", "branch", "rev-parse", "describe", "blame", "shortlog"}
_SAFE_GIT_BRANCH_FLAGS = {"--list", "-a", "--all", "-r", "--remotes", "-v", "-vv", "--show-current", "--no-color"}
_GIT_DIFF_BLOCKED_ARGS = {"--no-index", "--pathspec-from-file"}
_META_RE = re.compile(r"[;&|<>`$\n\r]")


def _strip_quotes(token: str) -> str:
    if len(token) >= 2 and token[0] == token[-1] and token[0] in {'"', "'"}:
        return token[1:-1]
    return token


def _blocked_reason(command: str) -> str:
    try:
        from gate import is_blocked_action

        if is_blocked_action("run_command", {"command": command}):
            return "That command matches a blocked destructive/secret pattern."
    except Exception:
        pass
    for rx in _BLOCKED_COMMAND_RES:
        if rx.search(command):
            return "That command matches a blocked destructive/secret pattern."
    return ""


def _arg_escapes_workspace(token: str) -> bool:
    """Reject absolute paths and parent-directory traversal in safe-mode arguments."""
    value = _strip_quotes(token)
    if not value or value.startswith("-"):
        return False
    normalized = value.replace("\\", "/")
    if os.path.isabs(value) or re.match(r"^[a-zA-Z]:", normalized) or normalized.startswith("//"):
        return True
    return ".." in normalized.split("/")


def _safe_argv(command: str) -> list[str] | None:
    """Return an argv list for read-only verification commands, else None."""
    if _META_RE.search(command):
        return None
    try:
        raw_tokens = shlex.split(command, posix=False)
    except ValueError:
        return None
    tokens = [_strip_quotes(t) for t in raw_tokens if t]
    if not tokens or len(tokens) > 40:
        return None
    if any(_arg_escapes_workspace(t) for t in tokens[1:]):
        return None
    base = Path(tokens[0]).name.lower()
    if base in {"python", "python3", "py"}:
        if len(tokens) >= 3 and tokens[1] == "-m" and tokens[2].lower() in _SAFE_PY_MODULES:
            return [sys.executable, *tokens[1:]]
        return None
    if base in {"pytest", "py.test"}:
        return tokens
    if base == "git":
        if len(tokens) < 2:
            return None
        sub = tokens[1].lower()
        low_tokens = [t.lower() for t in tokens]
        if any(
            t in {"--output", "-o", "--ext-diff", "--textconv"}
            or t.startswith("--output=")
            or any(t.startswith(blocked + "=") for blocked in _GIT_DIFF_BLOCKED_ARGS)
            or t in _GIT_DIFF_BLOCKED_ARGS
            for t in low_tokens
        ):
            return None
        if sub == "stash":
            if len(tokens) >= 3 and tokens[2].lower() == "list":
                return tokens
            return None
        if sub == "branch":
            # Only allow read-only branch listings; mutating flags need approval.
            rest = tokens[2:]
            if all(t.lower() in _SAFE_GIT_BRANCH_FLAGS for t in rest):
                return tokens
            return None
        if sub in _SAFE_GIT_READ:
            return tokens
        return None
    if base == "ruff":
        if len(tokens) >= 2 and tokens[1].lower() == "check":
            return tokens
        return None
    if base == "node":
        if len(tokens) >= 2 and tokens[1] == "--check":
            return tokens
        return None
    if base == "npx":
        if len(tokens) >= 3 and tokens[1].lower() == "tsc" and "--noEmit" in tokens:
            return tokens
        return None
    if base in {"npm", "npm.cmd"}:
        if len(tokens) >= 3 and tokens[1].lower() == "run" and tokens[2].lower() in {"lint", "test", "typecheck"}:
            return tokens
        if len(tokens) >= 2 and tokens[1].lower() == "test":
            return tokens
        return None
    return None


def _resolve_exe(tokens: list[str]) -> str:
    first = tokens[0]
    try:
        if Path(first).resolve() == Path(sys.executable).resolve():
            return sys.executable
    except OSError:
        pass
    if os.path.isabs(first) or "/" in first or "\\" in first:
        return ""
    return shutil.which(first) or ""


def _wrap_for_windows(argv: list[str]) -> list[str]:
    if os.name == "nt" and Path(argv[0]).suffix.lower() in {".cmd", ".bat"}:
        return [os.environ.get("COMSPEC", "cmd.exe"), "/d", "/s", "/c", subprocess.list2cmdline(argv)]
    return argv


def classify_command(command: str) -> tuple[str, list[str] | str]:
    """Return ('blocked', reason) | ('safe', argv) | ('approval', '')."""
    cmd = str(command or "").strip()
    if not cmd or len(cmd) > MAX_COMMAND_CHARS:
        return "blocked", f"Command must be 1-{MAX_COMMAND_CHARS} characters."
    reason = _blocked_reason(cmd)
    if reason:
        return "blocked", reason
    argv = _safe_argv(cmd)
    if argv is not None:
        return "safe", argv
    return "approval", ""


def run_command(
    command: str,
    cwd: str = "",
    timeout_s: int = DEFAULT_COMMAND_TIMEOUT_S,
    approved: bool = False,
) -> dict[str, Any]:
    cmd = str(command or "").strip()
    mode, payload = classify_command(cmd)
    if mode == "blocked":
        return {"ok": False, "blocked": True, "error": str(payload)}
    if mode == "approval" and not approved:
        return {"ok": False, "requires_confirmation": True}

    workdir = _root()
    rel_cwd = ""
    if cwd:
        candidate, err = _resolve_relative(cwd)
        if candidate is None:
            return {"ok": False, "error": err}
        if not candidate.is_dir():
            return {"ok": False, "error": f"Working directory does not exist: {cwd}"}
        workdir = candidate
        rel_cwd = _rel(candidate)

    try:
        timeout = max(1, min(int(timeout_s or DEFAULT_COMMAND_TIMEOUT_S), MAX_COMMAND_TIMEOUT_S))
    except (TypeError, ValueError):
        timeout = DEFAULT_COMMAND_TIMEOUT_S

    if mode == "safe":
        assert isinstance(payload, list)
        exe = _resolve_exe(payload)
        if not exe:
            return {"ok": False, "error": f"Command not found on PATH: {payload[0]}"}
        argv = _wrap_for_windows([exe, *payload[1:]])
        env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"}
    else:
        if os.name == "nt":
            shell_bin = shutil.which("powershell") or shutil.which("pwsh") or "powershell"
            argv = [shell_bin, "-NoProfile", "-NonInteractive", "-Command", cmd]
        else:
            argv = ["/bin/sh", "-lc", cmd]
        env = {**os.environ, "PYTHONIOENCODING": "utf-8"}

    try:
        proc = subprocess.run(
            argv,
            cwd=str(workdir),
            capture_output=True,
            timeout=timeout,
            env=env,
            shell=False,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"Command timed out after {timeout}s.", "timeout": True, "command": cmd}
    except OSError as exc:
        return {"ok": False, "error": f"Command failed to start: {exc}", "command": cmd}

    stdout_raw = proc.stdout.decode("utf-8", errors="replace")
    stderr_raw = proc.stderr.decode("utf-8", errors="replace")
    stdout, out_cut = _cap(stdout_raw, MAX_OUTPUT_CHARS)
    stderr, err_cut = _cap(stderr_raw, MAX_STDERR_CHARS)
    return {
        "ok": proc.returncode == 0,
        "tool": "run_command",
        "command": cmd,
        "cwd": rel_cwd or ".",
        "mode": "safe" if mode == "safe" else "approved",
        "exit_code": proc.returncode,
        "stdout": stdout,
        "stderr": stderr,
        "truncated": bool(out_cut or err_cut),
    }


# ── planning + approval execution ────────────────────────────────────────────


def codex_prepare(name: str, args: dict[str, Any]) -> dict[str, Any]:
    """Validate and either run a read-only Codex tool or build an approval request."""
    if name not in CODEX_TOOL_NAMES:
        return {"status": "error", "error": f"Unknown Codex tool: {name}"}
    if not isinstance(args, dict):
        return {"status": "error", "error": "Tool arguments must be a JSON object."}

    if name == "git_status":
        return {"status": "done", "result": git_status()}
    if name == "git_log":
        return {"status": "done", "result": git_log(int(args.get("limit", 5) or 5))}
    if name == "git_diff":
        return {"status": "done", "result": git_diff(str(args.get("path", "") or ""), bool(args.get("staged", False)))}
    if name == "git_commit":
        message = str(args.get("message", "") or "")
        paths = args.get("paths")
        if not isinstance(paths, list) or not paths:
            return {"status": "error", "error": "paths must be a non-empty list of relative paths."}
        msg = re.sub(r"\s+", " ", message).strip()
        if not msg or len(msg) > 200:
            return {"status": "error", "error": "Commit message must be 1-200 characters."}
        if len(paths) > MAX_COMMIT_PATHS:
            return {"status": "error", "error": f"Too many paths (max {MAX_COMMIT_PATHS})."}
        rel_paths: list[str] = []
        for item in paths:
            candidate, err = _resolve_relative(str(item), for_write=True, block_scripts=False)
            if candidate is None:
                return {"status": "error", "error": f"{item}: {err}"}
            rel_paths.append(_rel(candidate))
        return {
            "status": "approval",
            "args": {"message": msg, "paths": rel_paths},
            "execute_args": {"message": msg, "paths": rel_paths},
            "summary": f"Commit {len(rel_paths)} file(s): {msg}",
        }
    if name == "run_command":
        command = str(args.get("command", "") or "").strip()
        cwd = str(args.get("cwd", "") or "").strip()
        timeout_s = args.get("timeout_s", DEFAULT_COMMAND_TIMEOUT_S)
        mode, payload = classify_command(command)
        if mode == "blocked":
            return {"status": "done", "result": {"ok": False, "blocked": True, "error": str(payload)}}
        if mode == "safe":
            return {"status": "done", "result": run_command(command, cwd, timeout_s, approved=False)}
        if cwd:
            candidate, err = _resolve_relative(cwd)
            if candidate is None:
                return {"status": "error", "error": err}
            if not candidate.is_dir():
                return {"status": "error", "error": f"Working directory does not exist: {cwd}"}
            cwd = _rel(candidate)
            run_args = {"command": command, "cwd": cwd, "timeout_s": timeout_s}
        else:
            run_args = {"command": command, "timeout_s": timeout_s}
        return {
            "status": "approval",
            "args": {"command": command, **({"cwd": cwd} if cwd else {})},
            "execute_args": run_args,
            "summary": f"Run command: {command[:140]}",
        }
    if name == "workspace_write_file":
        path = str(args.get("path", "") or "")
        content = args.get("content")
        candidate, err = _resolve_relative(path, for_write=True)
        if candidate is None:
            return {"status": "error", "error": err}
        if not isinstance(content, str):
            return {"status": "error", "error": "content must be a string."}
        if len(content.encode("utf-8", errors="replace")) > MAX_WRITE_BYTES:
            return {"status": "error", "error": f"Content exceeds the {MAX_WRITE_BYTES // 1000} KB write limit."}
        rel_path = _rel(candidate)
        existed = candidate.exists()
        added = removed = 0
        if existed:
            before, read_err = _read_text(candidate)
            if before is None:
                return {"status": "error", "error": read_err}
            _, added, removed = _unified_diff(rel_path, before, content)
        else:
            added = len(content.splitlines())
        action = "Overwrite" if existed else "Create"
        return {
            "status": "approval",
            "args": {
                "path": rel_path,
                "mode": action.lower(),
                "bytes": len(content.encode("utf-8", errors="replace")),
                "lines_added": added,
                "lines_removed": removed,
            },
            "execute_args": {"path": rel_path, "content": content},
            "summary": f"{action} {rel_path} (+{added}/-{removed} lines)",
        }
    if name == "workspace_edit_file":
        path = str(args.get("path", "") or "")
        old_string = args.get("old_string")
        new_string = args.get("new_string")
        replace_all = bool(args.get("replace_all", False))
        candidate, err = _resolve_relative(path, for_write=True)
        if candidate is None:
            return {"status": "error", "error": err}
        if not candidate.is_file():
            return {"status": "error", "error": f"File does not exist: {path}"}
        if not isinstance(old_string, str) or not old_string:
            return {"status": "error", "error": "old_string must be non-empty."}
        if not isinstance(new_string, str):
            return {"status": "error", "error": "new_string must be a string."}
        if len(old_string) > 20_000 or len(new_string.encode("utf-8", errors="replace")) > MAX_WRITE_BYTES:
            return {"status": "error", "error": "Edit text is too large."}
        text, read_err = _read_text(candidate)
        if text is None:
            return {"status": "error", "error": read_err}
        match_old = old_string
        if match_old not in text and "\r\n" in text and "\r\n" not in match_old:
            match_old = match_old.replace("\n", "\r\n")
        occurrences = text.count(match_old)
        if occurrences == 0:
            return {"status": "error", "error": "old_string was not found. Read the file again and copy the exact text."}
        if occurrences > 1 and not replace_all:
            return {
                "status": "error",
                "error": f"old_string appears {occurrences} times. Add context or set replace_all=true.",
            }
        replaced = occurrences if replace_all else 1
        rel_path = _rel(candidate)
        return {
            "status": "approval",
            "args": {
                "path": rel_path,
                "replacements": replaced,
                "old_chars": len(old_string),
                "new_chars": len(new_string),
            },
            "execute_args": {
                "path": rel_path,
                "old_string": old_string,
                "new_string": new_string,
                "replace_all": replace_all,
            },
            "summary": f"Edit {rel_path} ({replaced} replacement{'s' if replaced != 1 else ''})",
        }
    return {"status": "error", "error": f"Unsupported Codex tool: {name}"}


def codex_execute_approved(name: str, args: dict[str, Any]) -> dict[str, Any]:
    """Execute a previously approved Codex tool call (re-validates everything)."""
    if not isinstance(args, dict):
        return {"ok": False, "error": "Invalid approved arguments."}
    if name == "workspace_write_file":
        return write_file(str(args.get("path", "") or ""), args.get("content"))
    if name == "workspace_edit_file":
        return edit_file(
            str(args.get("path", "") or ""),
            args.get("old_string"),
            args.get("new_string"),
            bool(args.get("replace_all", False)),
        )
    if name == "run_command":
        return run_command(
            str(args.get("command", "") or ""),
            str(args.get("cwd", "") or ""),
            args.get("timeout_s", DEFAULT_COMMAND_TIMEOUT_S),
            approved=True,
        )
    if name == "git_commit":
        return git_commit(str(args.get("message", "") or ""), args.get("paths"))
    return {"ok": False, "error": f"Unsupported Codex tool: {name}"}


# ── coding-intent detection (controls agent loop budget only) ────────────────

_CODING_ACTION_RE = re.compile(
    r"\b(edit|patch|write|create|add|update|fix|refactor|implement|rename|append|insert|replace|"
    r"remove|delete|run|execute|test|lint|debug|commit|stage|diff|git|apply)\b",
    re.I,
)
_CODING_TARGET_RE = re.compile(
    r"\b(file|files|code|function|class|method|module|script|test|tests|bug|typo|route|endpoint|"
    r"component|config|repo|repository|branch|commit|diff|status|pytest|unittest|npm|build|lint|readme)\b|"
    r"\.(?:py|js|jsx|ts|tsx|css|html|json|md|toml|yml|yaml|txt|bat|ps1|sh)\b|```",
    re.I,
)


def is_codex_task(prompt: str) -> bool:
    """Detect code-editing / command tasks to give the tool loop more turns."""
    text = str(prompt or "")
    return bool(text and _CODING_ACTION_RE.search(text) and _CODING_TARGET_RE.search(text))

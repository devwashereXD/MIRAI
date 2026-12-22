import asyncio
import hmac
import ipaddress
import json
import os
import sys
import hashlib
import secrets
import signal
import socket
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from mirai_intelligence import (
    INSTALLED_SKILLS_CATALOG,
    PERSONA_DIRECTIVES,
    MiraiStateStore,
    build_mirai_system_prompt,
    execute_allowlisted_device_action,
    fetch_weather,
    get_system_telemetry,
    is_diagnostics_query,
    is_greeting,
    run_mirai_intelligence,
    run_security_audit,
    safe_calculate,
    search_live_news,
    search_wikipedia,
)
from mirai_nim import (
    PROVIDER_HEALTH_HOOKS,
    gemini_free_chat_allowlist,
    get_nim_api_key,
    get_nim_base_url,
    get_role_model_chain,
    nvidia_free_allowlist,
)
from mirai_token_optimizer import get_token_stats, should_reflect
from mirai_tts import DEFAULT_TTS_PROVIDER, synthesize_speech, tts_providers_available
from mirai_brain_store import MiraiBrainStore
from ultron_features import (
    AGENT_TEMPLATES,
    AppTracker,
    WakeWordService,
    browser_fetch_text,
    calendar_upcoming,
    capture_screenshot_b64,
    channel_registry,
    email_unread_count,
    pilot_click,
    pilot_list_controls,
    start_companion_overlay,
    telegram_poll,
)

if getattr(sys, "frozen", False):
    _dotenv_path = Path(sys.executable).resolve().with_name(".env")
else:
    _dotenv_path = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=_dotenv_path, override=False)

MAX_REQUEST_BODY_BYTES = 256 * 1024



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

class RequestBodyLimitMiddleware:
    """Buffer small requests and reject oversized bodies before JSON parsing."""

    def __init__(self, app, max_body_bytes: int = MAX_REQUEST_BODY_BYTES) -> None:
        self.app = app
        self.max_body_bytes = max_body_bytes

    async def __call__(self, scope, receive, send) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        content_length = next(
            (value for key, value in scope.get("headers", []) if key.lower() == b"content-length"),
            b"",
        )
        if content_length:
            try:
                if int(content_length) > self.max_body_bytes:
                    await self._reject(send)
                    return
            except ValueError:
                await self._reject(send, status=400, detail="Invalid Content-Length header.")
                return

        chunks: list[bytes] = []
        body_size = 0
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            body_size += len(chunk)
            if body_size > self.max_body_bytes:
                await self._reject(send)
                return
            chunks.append(chunk)
            if not message.get("more_body", False):
                break

        body = b"".join(chunks)
        replayed = False

        async def replay_body():
            nonlocal replayed
            if replayed:
                return {"type": "http.request", "body": b"", "more_body": False}
            replayed = True
            return {"type": "http.request", "body": body, "more_body": False}

        await self.app(scope, replay_body, send)

    @staticmethod
    async def _reject(send, status: int = 413, detail: str = "Request body exceeds the 256 KiB limit.") -> None:
        payload = json.dumps({"detail": detail}).encode("utf-8")
        await send({
            "type": "http.response.start",
            "status": status,
            "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(payload)).encode("ascii"))],
        })
        await send({"type": "http.response.body", "body": payload, "more_body": False})


def _paired_devices_db() -> str:
    return str(Path(__file__).resolve().parent / "mirai.db")


_PAIRED_TABLE_READY = False


def _ensure_paired_devices_table(db_path: str | None = None) -> None:
    global _PAIRED_TABLE_READY
    if _PAIRED_TABLE_READY and db_path is None:
        return
    import sqlite3

    conn = sqlite3.connect(db_path or _paired_devices_db(), timeout=10.0)
    _apply_pragmas(conn)
    try:
        conn.execute(
            "CREATE TABLE IF NOT EXISTS paired_devices ("
            "id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT 'device',"
            " token_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL,"
            " last_seen_at INTEGER NOT NULL DEFAULT 0, revoked INTEGER NOT NULL DEFAULT 0)"
        )
        conn.commit()
        if db_path is None:
            _PAIRED_TABLE_READY = True
    finally:
        conn.close()


def _device_token_valid(token: str) -> bool:
    import sqlite3

    if not token:
        return False
    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
    try:
        _ensure_paired_devices_table()
        conn = sqlite3.connect(_paired_devices_db(), timeout=10.0)
        _apply_pragmas(conn)
        try:
            row = conn.execute(
                "SELECT id, last_seen_at FROM paired_devices WHERE token_hash = ? AND revoked = 0",
                (digest,),
            ).fetchone()
            if not row:
                return False
            now = int(time.time())
            if now - int(row[1] or 0) > 60:
                conn.execute("UPDATE paired_devices SET last_seen_at = ? WHERE id = ?", (now, row[0]))
                conn.commit()
            return True
        finally:
            conn.close()
    except Exception:
        return False


class BackendAccessMiddleware:
    """Keep the API loopback-only unless a server-side bearer token is configured."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        scope_type = scope.get("type")
        if scope_type not in {"http", "websocket"}:
            await self.app(scope, receive, send)
            return
        if scope_type == "http" and scope.get("method") == "OPTIONS":
            await self.app(scope, receive, send)
            return
        if scope_type == "http" and scope.get("path", "").endswith("/api/devices/pair/complete"):
            await self.app(scope, receive, send)
            return

        expected_token = os.getenv("MIRAI_API_TOKEN", "").strip()
        client_host = (scope.get("client") or ("", 0))[0]
        is_loopback = False
        try:
            is_loopback = ipaddress.ip_address(client_host).is_loopback
        except ValueError:
            pass

        # Additive device-token auth (Phase 6): paired devices present a Bearer
        # token whose SHA-256 hash matches a non-revoked paired_devices row.
        # Existing MIRAI_API_TOKEN + loopback behavior below is unchanged.
        headers = {key.lower(): value for key, value in scope.get("headers", [])}
        auth_header = headers.get(b"authorization", b"").decode("latin-1").strip()
        presented_token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
        if scope_type == "websocket" and not presented_token:
            protocols = headers.get(b"sec-websocket-protocol", b"").decode("latin-1").split(",")
            presented_token = next(
                (item.strip()[len("mirai-auth."):] for item in protocols if item.strip().startswith("mirai-auth.")),
                "",
            )
        device_authorized = bool(presented_token) and _device_token_valid(presented_token)
        if expected_token or device_authorized:
            authorized = device_authorized or (
                bool(presented_token) and bool(expected_token) and hmac.compare_digest(presented_token, expected_token)
            )
            if not authorized:
                await self._deny(scope_type, send, 401, "A valid MIRAI bearer token is required.")
                return
        elif not is_loopback:
            await self._deny(scope_type, send, 403, "MIRAI backend access is limited to loopback clients.")
            return

        await self.app(scope, receive, send)

    @staticmethod
    async def _deny(scope_type, send, status: int, detail: str) -> None:
        if scope_type == "websocket":
            await send({"type": "websocket.close", "code": 1008, "reason": detail})
            return
        payload = json.dumps({"detail": detail}).encode("utf-8")
        await send({
            "type": "http.response.start",
            "status": status,
            "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(payload)).encode("ascii"))],
        })
        await send({"type": "http.response.body", "body": payload, "more_body": False})


app = FastAPI(title="MIRAI Cloud Core", version="4.0.0")
app.add_middleware(RequestBodyLimitMiddleware)
app.add_middleware(BackendAccessMiddleware)
_DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5199",
    "http://127.0.0.1:5199",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:8011",
    "http://127.0.0.1:8011",
    "https://appassets.androidplatform.net",
]
_EXTRA_ORIGINS = [
    o.strip() for o in os.getenv("MIRAI_ALLOWED_ORIGINS", "").split(",") if o.strip()
]
ALLOWED_ORIGINS = list(dict.fromkeys(_DEFAULT_ORIGINS + _EXTRA_ORIGINS))
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

# Department vault routes (Obsidian graph + gated repo dispatch).
try:
    from routes_departments import router as departments_router

    app.include_router(departments_router)
except Exception as _dept_exc:  # pragma: no cover - keep the core app bootable
    print(f"[mirai] department routes unavailable: {_dept_exc}", file=sys.stderr)

# Autonomous AI routes: goal queue, run history, approval flow, worker switch.
try:
    from routes_agent import router as agent_router
    from routes_agent import start_worker_on_boot

    app.include_router(agent_router)
except Exception as _agent_exc:  # pragma: no cover - keep the core app bootable
    print(f"[mirai] autonomous routes unavailable: {_agent_exc}", file=sys.stderr)
    start_worker_on_boot = None

# Provider registry: settings, provider list and the API-key slot.
try:
    from routes_providers import router as providers_router

    app.include_router(providers_router)
except Exception as _prov_exc:  # pragma: no cover - keep the core app bootable
    print(f"[mirai] provider routes unavailable: {_prov_exc}", file=sys.stderr)


async def _apply_schema() -> None:
    try:
        import db_schema

        info = db_schema.init_schema()
        print(f"[mirai] schema ready: {len(info['tables'])} tables")
    except Exception as exc:  # pragma: no cover - never block boot
        print(f"[mirai] schema init failed: {exc}", file=sys.stderr)


_FOCUS_STATE: dict = {"active": False, "ends_at": 0.0, "started_at": 0.0, "sites": []}


def _focus_status() -> dict:
    import time as _time

    active = bool(_FOCUS_STATE.get("active")) and _time.time() < float(_FOCUS_STATE.get("ends_at") or 0)
    distractions = 0
    sites = _FOCUS_STATE.get("sites") or []
    if active and sites:
        for sample in APP_TRACKER.snapshot(120):
            title = str(sample.get("app") or "").lower()
            if any(site in title for site in sites):
                distractions += 1
    return {
        "active": active,
        "remaining_s": max(0, int(float(_FOCUS_STATE.get("ends_at") or 0) - _time.time())) if active else 0,
        "sites": sites,
        "distractions": distractions,
    }


def _job_due(job: dict, now) -> bool:
    """Schedules: daily:HH:MM | weekday:HH:MM | once:<ISO datetime>."""
    if not job.get("enabled"):
        return False
    from datetime import datetime as _dt

    schedule = str(job.get("schedule") or "").strip()
    last_date = str(job.get("last_run_at") or "")[:10]
    today = now.date().isoformat()
    if schedule.startswith("once:"):
        try:
            due = _dt.fromisoformat(schedule[5:].replace("Z", "+00:00")).replace(tzinfo=None)
        except Exception:
            return False
        return not job.get("last_run_at") and now >= due
    for prefix, weekday_only in (("daily:", False), ("weekday:", True)):
        if schedule.startswith(prefix):
            if last_date == today:
                return False
            if weekday_only and now.weekday() >= 5:
                return False
            try:
                hh_s, mm_s = schedule[len(prefix):].split(":")[:2]
                due_dt = now.replace(hour=int(hh_s), minute=int(mm_s), second=0, microsecond=0)
            except Exception:
                return False
            return now >= due_dt
    return False


async def _run_scheduled_job(job: dict) -> None:
    prompt = "morning brief" if job.get("kind") == "morning_brief" else (job.get("prompt") or job.get("name") or "")
    result = await run_mirai_intelligence(
        raw_prompt=prompt,
        state=STATE,
        user_name="",
        history=[],
        default_api_key=NVIDIA_API_KEY,
        thread_id=f"job:{job.get('id')}",
    )
    text = str(result.get("body") or result.get("reply") or "")
    STATE.memory.record_job_run(
        job["id"], text, disable_once=str(job.get("schedule", "")).startswith("once:")
    )


async def _job_scheduler_loop() -> None:
    from datetime import datetime as _dt

    while True:
        try:
            now = _dt.now()
            for job in STATE.memory.list_jobs():
                if _job_due(job, now):
                    await _run_scheduled_job(job)
        except Exception as exc:  # pragma: no cover - scheduler must survive tick failures
            print(f"[mirai] job scheduler tick failed: {exc}", file=sys.stderr)
        await asyncio.sleep(30)


async def _start_autonomous_worker() -> None:
    await _apply_schema()
    try:
        APP_TRACKER.start()
    except Exception as exc:  # pragma: no cover - tracker is best-effort
        print(f"[mirai] app tracker failed: {exc}", file=sys.stderr)
    telegram_token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    if telegram_token:
        try:
            allowed_ids = {
                int(x.strip())
                for x in os.getenv("TELEGRAM_ALLOWED_CHAT_IDS", "").split(",")
                if x.strip().lstrip("-").isdigit()
            }

            async def _telegram_reply(item: dict) -> str:
                result = await run_mirai_intelligence(
                    raw_prompt=item.get("text", ""),
                    state=STATE,
                    user_name=item.get("user_name", ""),
                    history=[],
                    default_api_key=NVIDIA_API_KEY,
                    thread_id=f"telegram:{item.get('chat_id')}",
                )
                return str(result.get("body") or result.get("reply") or "")

            asyncio.create_task(telegram_poll(telegram_token, allowed_ids, _telegram_reply))
            print("[mirai] telegram channel: polling enabled")
        except Exception as exc:  # pragma: no cover - never block boot
            print(f"[mirai] telegram channel failed: {exc}", file=sys.stderr)
    try:
        asyncio.create_task(_job_scheduler_loop())
    except Exception as exc:  # pragma: no cover - never block boot
        print(f"[mirai] job scheduler failed: {exc}", file=sys.stderr)
    if start_worker_on_boot is None:
        return
    if not _feature_enabled("autonomous_agent"):
        print("[mirai] autonomous worker: idle (feature.autonomous_agent OFF)")
        return
    try:
        print(f"[mirai] autonomous worker: {start_worker_on_boot()}")
    except Exception as exc:  # pragma: no cover - never block boot
        print(f"[mirai] autonomous worker failed: {exc}", file=sys.stderr)


try:
    app.add_event_handler("startup", _start_autonomous_worker)
except AttributeError:  # FastAPI >= 0.16x dropped the shim; Starlette's router keeps it
    app.router.add_event_handler("startup", _start_autonomous_worker)

INFISICAL_ACTIVE = bool(os.getenv("INFISICAL_PROJECT_ID") or os.getenv("INFISICAL_TOKEN"))
NVIDIA_API_KEY = get_nim_api_key()
NIM_BASE_URL = get_nim_base_url()

STATE = MiraiStateStore()

# Inject the live permission checker into the departments router (no circular import).
try:
    import routes_departments as _routes_departments

    _routes_departments.PERMISSION_CHECK = lambda name: bool(STATE.permissions.get(name, False))
except Exception:
    pass

# ── Live provider key health (LEDs) — updated by gateway hooks + probes ─────
_PROVIDER_HEALTH_ENV = {
    "nvidia": "NVIDIA_API_KEY",
    "openrouter": "OPENROUTER_API_KEY",
    "gemini": "GEMINI_API_KEY",
    "omniroute": "OMNIROUTE_API_KEY",
}
_PROVIDER_HEALTH: dict[str, dict] = {
    p: {"led": "gray", "http_status": None, "detail": "Not checked yet.", "updated_at": 0.0}
    for p in _PROVIDER_HEALTH_ENV
}
_PROVIDER_HEALTH_LOCK = threading.Lock()


def _led_for_status(status_code, has_key: bool) -> str:
    if not has_key:
        return "gray"
    if status_code == 200:
        return "green"
    if status_code == 429:
        return "amber"
    if status_code in {401, 403}:
        return "red"
    if status_code:
        return "amber"
    return "gray"


def _note_provider_result(provider: str, status_code: int) -> None:
    prov = (provider or "").strip().lower()
    if prov not in _PROVIDER_HEALTH_ENV:
        return
    env_name = _PROVIDER_HEALTH_ENV[prov]
    has_key = bool(os.getenv(env_name, "").strip())
    led = _led_for_status(status_code, has_key)
    if led == "red":
        detail = f"Expired/Invalid — replace {env_name} in BACKEND/.env"
    elif led == "amber":
        detail = "Rate-limited — auto-failover may be active."
    elif led == "green":
        detail = "Key OK."
    elif led == "gray":
        detail = f"Add {env_name} on the server to enable."
    else:
        detail = "Not checked yet."
    with _PROVIDER_HEALTH_LOCK:
        _PROVIDER_HEALTH[prov] = {
            "led": led,
            "http_status": status_code or None,
            "detail": detail,
            "updated_at": time.monotonic(),
        }


PROVIDER_HEALTH_HOOKS.append(_note_provider_result)
APP_TRACKER = AppTracker()
WAKE_WORD = WakeWordService()
_brain = MiraiBrainStore()
_VALID_BRAINS = {"normal", "ultra", "backup_free", "uncensored"}


_SECURITY_AUDIT_CACHE: dict[str, dict] = {}
_SECURITY_AUDIT_IN_FLIGHT: set[str] = set()
_SECURITY_AUDIT_LOCK = threading.Lock()


def _refresh_security_audit_cache(subdir: str) -> None:
    try:
        summary = run_security_audit(subdir)
    except Exception:
        summary = {"ok": False, "error": "Security audit failed."}
    with _SECURITY_AUDIT_LOCK:
        _SECURITY_AUDIT_CACHE[subdir] = summary
        _SECURITY_AUDIT_IN_FLIGHT.discard(subdir)


def _security_audit_snapshot(subdir: str) -> dict:
    with _SECURITY_AUDIT_LOCK:
        cached = _SECURITY_AUDIT_CACHE.get(subdir)
        if cached is not None:
            return cached
        if subdir not in _SECURITY_AUDIT_IN_FLIGHT:
            _SECURITY_AUDIT_IN_FLIGHT.add(subdir)
            threading.Thread(
                target=_refresh_security_audit_cache,
                args=(subdir,),
                daemon=True,
                name="mirai-security-audit",
            ).start()
    return {
        "ok": True,
        "pending": True,
        "files_scanned": 0,
        "findings": [],
        "message": "Security audit is running in the background.",
    }


class DeviceActionRequest(BaseModel):
    action: str = Field(max_length=40)
    target: str = Field(default="", max_length=120)
    confirmation_token: str = Field(default="", max_length=64)


class BrainSwitchRequest(BaseModel):
    brain: str


class ModelSelectRequest(BaseModel):
    model: str = Field(default="", max_length=120)
    # nvidia (default) | openrouter | gemini | auto — server resolves base URL + key.
    provider: str = Field(default="nvidia", max_length=40)


class SwitchersRequest(BaseModel):
    switchers: dict = Field(default_factory=dict)


class KillSwitchRequest(BaseModel):
    engaged: bool


class PermissionsUpdateRequest(BaseModel):
    permissions: dict[str, bool] = Field(default_factory=dict)
    grant_all: bool = False


class ConfirmRequest(BaseModel):
    token: str
    approve: bool = False


class AgentTaskCreateRequest(BaseModel):
    request: str = Field(min_length=1, max_length=8000)
    thread_id: str = Field(default="default", max_length=128)


class AgentTaskUpdateRequest(BaseModel):
    status: Optional[str] = Field(default=None, max_length=32)
    plan: Optional[list[dict]] = Field(default=None, max_length=32)
    checkpoint: Optional[dict] = None
    result: Optional[dict] = None
    error: Optional[str] = Field(default=None, max_length=2000)


class MemoryStoreRequest(BaseModel):
    key: str = Field(min_length=1, max_length=128)
    content: str = Field(min_length=1, max_length=2000)
    scope: str = Field(default="global", max_length=64)


class ReminderCreateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    due_at: str = Field(min_length=1, max_length=64)


class ReminderDoneRequest(BaseModel):
    done: bool = True


class JobCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    kind: str = Field(default="prompt", max_length=32)
    prompt: str = Field(default="", max_length=4000)
    schedule: str = Field(min_length=1, max_length=120)


class FocusStartRequest(BaseModel):
    minutes: int = Field(default=30, ge=1, le=480)
    sites: list[str] = Field(default_factory=list, max_length=20)


class LearnSkillRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    steps: str = Field(min_length=1, max_length=8000)


class PilotClickRequest(BaseModel):
    index: int = Field(ge=0, le=500)


class BrowserFetchRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2000)


class TtsRequest(BaseModel):
    text: str = Field(max_length=20_000)
    voice: Optional[str] = Field(default=None, max_length=120)
    persona: str = "casual"
    rate: str = "+4%"
    pitch: str = "+2Hz"
    # "edge" (default) or "gemini" (needs server-side GEMINI_API_KEY).
    provider: Optional[str] = Field(default=None, max_length=20)


class CloudAgentRequest(BaseModel):
    prompt: str = Field(default="", max_length=32_000)
    message: str = Field(default="", max_length=32_000)
    user_name: str = Field(default="", max_length=80)
    project_memory: list[str] = Field(default_factory=list, max_length=50)
    history: list[dict] = Field(default_factory=list, max_length=8)
    brain: str = Field(default="", max_length=40)
    persona: str = "casual"
    mode_override: str = ""
    effort: str = Field(default="", max_length=16)
    lite: bool = False
    thread_id: str = Field(default="default", max_length=128)
    custom_skill: str = Field(default="", max_length=1200)


_PERSONA_TTS_PROSODY = {
    "casual": ("+4%", "+2Hz"),
    "kawaii": ("+9%", "+8Hz"),
    "sarcastic": ("-2%", "-3Hz"),
    "logical": ("+2%", "+0Hz"),
    "professional": ("+2%", "+1Hz"),
}


async def _handle_agent_request(req: CloudAgentRequest) -> dict:
    raw_prompt = (req.prompt or req.message or "").strip()
    if not raw_prompt:
        return {"ok": False, "reply": "I'm listening."}

    # Phase 4 slash commands (feature-gated; OFF = treated as normal chat)
    if raw_prompt.startswith("/") and _feature_enabled("skill_creator") and not raw_prompt.startswith("/git"):
        _slash_text = _slash_reply(raw_prompt)
        if _slash_text is not None:
            return {
                "ok": True, "reply": _slash_text, "body": _slash_text, "title": "",
                "items": [], "steps": [], "plan": [], "mode": "astra",
                "provider_used": STATE.nim.get_manual_provider(),
            }
    if raw_prompt.startswith("/git ") and _feature_enabled("git_analyst"):
        _rest = raw_prompt[5:].strip()
        _target, _, _task = _rest.partition(" ")
        _gr = await _git_analyze(_target, _task)
        _text = _gr.get("summary") or _gr.get("error") or "Git analysis finished."
        return {
            "ok": bool(_gr.get("ok")), "reply": _text, "body": _text, "title": "Git Analysis",
            "items": [], "steps": [], "plan": [], "mode": "astra",
            "provider_used": _gr.get("provider_used") or STATE.nim.get_manual_provider(),
            "model": _gr.get("model") or "",
        }

    _effort_brains = {"off": "backup_free", "low": "backup_free", "medium": "normal", "high": "ultra", "extra": "ultra"}
    _brain_override = req.brain if req.brain in _VALID_BRAINS else ""
    if not _brain_override and req.effort in _effort_brains:
        _brain_override = _effort_brains[req.effort]
    if req.lite:
        _brain_override = "backup_free"

    result = await run_mirai_intelligence(
        raw_prompt=raw_prompt,
        state=STATE,
        user_name=req.user_name,
        project_memory=req.project_memory,
        history=req.history,
        default_api_key=NVIDIA_API_KEY,
        mode_override=req.mode_override or ("astra" if req.lite else ""),
        brain_override=_brain_override,
        persona=req.persona if req.persona in PERSONA_DIRECTIVES else "casual",
        thread_id=req.thread_id or "default",
        custom_skill=req.custom_skill,
    )
    # Quota-aware reflection: count turns, reflect every N (background, feature-gated)
    if _feature_enabled("self_improvement"):
        try:
            import db_schema as _db_schema

            _count = int(_db_schema.get_setting("reflection.turn_count", db_path=_db_schema.DEFAULT_DB) or 0) + 1
            _db_schema.set_setting("reflection.turn_count", str(_count), db_path=_db_schema.DEFAULT_DB)
            if should_reflect(_count):
                asyncio.create_task(_run_reflection())
        except Exception:
            pass

    return {
        "ok": True,
        "reply": result["body"],
        "brain": req.brain if req.brain in _VALID_BRAINS else STATE.active_brain,
        "selected_skills": [s["tool"] for s in result.get("steps", [])],
        "tool_trace": [s["detail"] for s in result.get("steps", [])],
        **result,
        "requested_effort": req.effort,
        "lite": req.lite,
        "usage": result.get("usage") or {},
        "context_window": result.get("context_window"),
        "latency_ms": result.get("latency_ms"),
        "provider_used": result.get("provider_used") or STATE.nim.get_manual_provider(),
        "failover_from": result.get("failover_from"),
    }


@app.get("/health")
def health():
    return {
        "status": "online",
        "cloud_agent": True,
        "nim_ready": bool(get_nim_api_key()),
        "nim_base_url": NIM_BASE_URL,
        "infisical_protected": INFISICAL_ACTIVE,
        "telegram_enabled": bool(os.getenv("TELEGRAM_BOT_TOKEN", "").strip()),
        "active_brain": STATE.active_brain,
        "selected_model": STATE.nim.get_manual_model(),
        "selected_provider": STATE.nim.get_manual_provider(),
        "tts_engine": "gemini" if DEFAULT_TTS_PROVIDER == "gemini" else "edge-tts",
        "tts_default": DEFAULT_TTS_PROVIDER,
        "tts_providers": tts_providers_available(),
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "openrouter_configured": bool(os.getenv("OPENROUTER_API_KEY", "").strip()),
        "kill_switch": STATE.kill_switch,
        "memory_entries": STATE.memory.count_memories(),
        "skills_count": len(INSTALLED_SKILLS_CATALOG),
        "personas": list(PERSONA_DIRECTIVES.keys()),
        "engine": "mirai-nim-moa-v4",
        "telemetry": get_system_telemetry(nonblocking=True)
        if STATE.permissions.get("system_telemetry", False)
        else None,
    }


@app.get("/api/skills")
def list_skills():
    public_skills = [
        {key: skill[key] for key in ("id", "name", "description", "source") if key in skill}
        for skill in INSTALLED_SKILLS_CATALOG
    ]
    return {
        "ok": True,
        "count": len(public_skills),
        "skills": public_skills,
        "security_summary": _security_audit_snapshot("BACKEND")
        if STATE.permissions.get("workspace_read", False)
        else {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions."},
    }


@app.post("/api/tasks")
def create_agent_task(req: AgentTaskCreateRequest):
    try:
        task = STATE.memory.create_task(req.request, req.thread_id)
    except ValueError as exc:
        return Response(status_code=422, content=json.dumps({"ok": False, "error": str(exc)}), media_type="application/json")
    return {"ok": True, "task": task}


@app.get("/api/tasks")
def list_agent_tasks(limit: int = 50):
    return {"ok": True, "tasks": STATE.memory.list_tasks(limit)}


@app.get("/api/tasks/{task_id}")
def get_agent_task(task_id: str):
    task = STATE.memory.get_task(task_id)
    if not task:
        return Response(status_code=404, content=json.dumps({"ok": False, "error": "Task not found."}), media_type="application/json")
    return {"ok": True, "task": task}


@app.post("/api/tasks/{task_id}")
def update_agent_task(task_id: str, req: AgentTaskUpdateRequest):
    try:
        task = STATE.memory.update_task(task_id, status=req.status, plan=req.plan,
                                        checkpoint=req.checkpoint, result=req.result, error=req.error)
    except ValueError as exc:
        return Response(status_code=409, content=json.dumps({"ok": False, "error": str(exc)}), media_type="application/json")
    if not task:
        return Response(status_code=404, content=json.dumps({"ok": False, "error": "Task not found."}), media_type="application/json")
    return {"ok": True, "task": task}


@app.get("/api/tokens")
def token_optimization_stats():
    from mirai_code_mode import get_code_mode_stats
    from mirai_intelligence import MIRAI_TOOL_SCHEMAS

    return {
        "ok": True,
        **get_token_stats(),
        "code_mode": get_code_mode_stats(MIRAI_TOOL_SCHEMAS),
        "nim_perf": STATE.nim.get_perf_stats(),
    }


@app.get("/api/code-mode/stats")
def code_mode_stats_ep():
    from mirai_code_mode import get_code_mode_stats
    from mirai_intelligence import MIRAI_TOOL_SCHEMAS

    return {"ok": True, **get_code_mode_stats(MIRAI_TOOL_SCHEMAS)}


@app.get("/api/obsidian/logs")
def obsidian_logs_ep():
    from mirai_obsidian import get_obsidian_status

    return get_obsidian_status()


@app.get("/api/obsidian/notes")
def obsidian_notes_ep():
    from mirai_obsidian import list_obsidian_notes

    return {"ok": True, "notes": list_obsidian_notes()}


@app.get("/api/obsidian/download")
def obsidian_download_ep(note: str):
    import re as _re
    from fastapi import HTTPException as _HTTPException
    from fastapi.responses import Response
    from mirai_obsidian import read_obsidian_note_for_download

    try:
        filename, content = read_obsidian_note_for_download(note)
    except ValueError as exc:
        raise _HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise _HTTPException(status_code=404, detail=str(exc)) from exc
    safe_name = _re.sub(r"[^a-zA-Z0-9._-]", "_", filename) or "note.md"
    return Response(
        content=content.encode("utf-8"),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
    )


@app.get("/api/obsidian/export.zip")
def obsidian_export_zip_ep():
    from fastapi.responses import Response
    from mirai_obsidian import build_obsidian_zip_bytes

    data = build_obsidian_zip_bytes()
    return Response(
        content=data,
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="mirai-obsidian-vault.zip"'},
    )


_MODEL_DISCOVERY_CACHE: dict = {
    "at": 0.0,
    "openrouter_free": [],
    "gemini_models": [],
    "openrouter_rich": [],
    "gemini_ctx": {},
}


def _is_zero_price(value) -> bool:
    try:
        return float(value) == 0.0
    except (TypeError, ValueError):
        return str(value).strip() in {"0", "0.0", ""}


def _openrouter_free_entries(data: list) -> list[dict]:
    """Rich zero-priced chat entries from an OpenRouter /models payload.

    Excludes paid, sentinel (-1), unknown-pricing, and non-text-output
    (e.g. music) models. Pure function — unit-tested without network.
    """
    out: list[dict] = []
    for item in data or []:
        if not isinstance(item, dict) or not item.get("id"):
            continue
        pricing = item.get("pricing") or {}
        if not (_is_zero_price(pricing.get("prompt")) and _is_zero_price(pricing.get("completion"))):
            continue
        modality = str((item.get("architecture") or {}).get("modality") or "")
        output = modality.split("->")[-1] if "->" in modality else modality
        if "audio" in output:
            continue
        supported = item.get("supported_parameters") or []
        out.append(
            {
                "id": str(item["id"]),
                "context_window": item.get("context_length"),
                "supports_vision": "image" in modality,
                "supports_tools": "tools" in supported,
            }
        )
        if len(out) >= 50:
            break
    return out


async def _discover_provider_models(force: bool = False) -> dict:
    """Automatic model discovery (cached 10 min, never exposes keys).

    OpenRouter: only models whose pricing is exactly zero are reported.
    Gemini: OpenAI-compatible model list, chat models only.
    NVIDIA NIM has no pricing field, so its models are listed as key-access.
    """
    now = time.monotonic()
    if not force and _MODEL_DISCOVERY_CACHE["at"] > 0 and now - _MODEL_DISCOVERY_CACHE["at"] < 600:
        return _MODEL_DISCOVERY_CACHE
    openrouter_free: list[str] = []
    openrouter_rich: list[dict] = []
    gemini_models: list[str] = []
    gemini_ctx: dict = {}
    try:
        import httpx

        or_base = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").strip().rstrip("/")
        or_key = os.getenv("OPENROUTER_API_KEY", "").strip()
        headers = {"Accept": "application/json"}
        if or_key:
            headers["Authorization"] = f"Bearer {or_key}"
        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.get(f"{or_base}/models", headers=headers)
            if res.status_code == 200:
                openrouter_rich = _openrouter_free_entries(res.json().get("data") or [])
                openrouter_free = [e["id"] for e in openrouter_rich]
    except Exception:
        openrouter_free = []
        openrouter_rich = []
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if gemini_key:
        try:
            import httpx

            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(
                    "https://generativelanguage.googleapis.com/v1beta/openai/models",
                    headers={"Authorization": f"Bearer {gemini_key}", "Accept": "application/json"},
                )
                if res.status_code == 200:
                    for item in res.json().get("data") or []:
                        mid = str((item or {}).get("id") or "")
                        if not mid:
                            continue
                        low = mid.lower()
                        if any(skip in low for skip in ("embedding", "tts", "image", "audio", "aqa")):
                            continue
                        clean_id = mid.removeprefix("models/")
                        gemini_models.append(clean_id)
                        ctx_val = (item or {}).get("context_length") or (item or {}).get("inputTokenLimit")
                        if ctx_val:
                            gemini_ctx[clean_id] = int(ctx_val)
                        if len(gemini_models) >= 50:
                            break
        except Exception:
            gemini_models = []
    omniroute_models: list[dict] = []
    omni_key = os.getenv("OMNIROUTE_API_KEY", "").strip()
    if omni_key:
        try:
            import httpx

            omni_base = os.getenv("OMNIROUTE_BASE_URL", "http://127.0.0.1:20128/v1").strip().rstrip("/")
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(
                    f"{omni_base}/models",
                    headers={"Authorization": f"Bearer {omni_key}", "Accept": "application/json"},
                )
                if res.status_code == 200:
                    for item in res.json().get("data") or []:
                        if not isinstance(item, dict) or not item.get("id"):
                            continue
                        pricing = item.get("pricing") or {}
                        if not (_is_zero_price(pricing.get("prompt")) and _is_zero_price(pricing.get("completion"))):
                            continue
                        low = str(item["id"]).lower()
                        if any(s in low for s in ("lyria", "tts", "transcri")):
                            continue
                        omniroute_models.append(
                            {"id": str(item["id"]), "context_window": item.get("context_length")}
                        )
                        if len(omniroute_models) >= 50:
                            break
        except Exception:
            omniroute_models = []
    _MODEL_DISCOVERY_CACHE.update(
        {
            "at": now,
            "openrouter_free": openrouter_free,
            "gemini_models": gemini_models,
            "openrouter_rich": openrouter_rich,
            "gemini_ctx": gemini_ctx,
            "omniroute_models": omniroute_models,
        }
    )
    return _MODEL_DISCOVERY_CACHE


def _rich_model(mid: str, provider: str, cost_tier: str, ctx=None, vision=False, tools=True, available=True) -> dict:
    return {
        "id": mid,
        "provider": provider,
        "capability": ["chat", "vision"] if vision else ["chat"],
        "cost_tier": cost_tier,
        "context_window": ctx,
        "supports_tools": bool(tools),
        "supports_vision": bool(vision),
        "available": bool(available),
    }


def _build_providers_payload(live: list, discovered: dict) -> list[dict]:
    nv_allow = set(nvidia_free_allowlist())
    g_allow = set(gemini_free_chat_allowlist())
    nv_models = [
        _rich_model(
            m, "nvidia",
            "verified_free" if m in nv_allow else "unknown",
            vision=("vl" in m.lower() or "vision" in m.lower()),
        )
        for m in live[:50]
    ]
    live_set = set(live)
    for m in sorted(nv_allow):
        if m not in live_set:
            nv_models.append(_rich_model(m, "nvidia", "verified_free", vision=("vl" in m.lower()), available=False))
    or_rich = {
        e["id"]: e
        for e in (discovered.get("openrouter_rich") or [])
        if isinstance(e, dict) and e.get("id")
    }
    or_models = [
        _rich_model(
            e["id"], "openrouter", "verified_free",
            ctx=e.get("context_window"), vision=bool(e.get("supports_vision")),
            tools=bool(e.get("supports_tools")),
        )
        for e in or_rich.values()
    ]
    if not or_models:
        or_models = [
            _rich_model(m, "openrouter", "verified_free")
            for m in (discovered.get("openrouter_free") or [])
        ]
    gem_ctx = discovered.get("gemini_ctx") or {}
    gemini_models = discovered.get("gemini_models") or []
    g_models = [
        _rich_model(
            m, "gemini",
            "verified_free" if m in g_allow else "unknown",
            ctx=gem_ctx.get(m), vision=True,
        )
        for m in gemini_models
    ]
    return [
        {"id": "nvidia", "label": "NVIDIA NIM", "active": bool(live), "models_count": len(live), "models": nv_models},
        {"id": "openrouter", "label": "OpenRouter (Free)", "active": bool(os.getenv("OPENROUTER_API_KEY", "").strip()), "models_count": len(or_models), "models": or_models},
        {"id": "gemini", "label": "Google Gemini", "active": bool(os.getenv("GEMINI_API_KEY", "").strip()), "models_count": len(gemini_models), "models": g_models},
        {
            "id": "omniroute",
            "label": "OmniRoute (Free)",
            "active": bool(os.getenv("OMNIROUTE_API_KEY", "").strip()),
            "models_count": len(discovered.get("omniroute_models") or []),
            "models": [
                _rich_model(str(m.get("id")), "omniroute", "verified_free", ctx=m.get("context_window"))
                for m in (discovered.get("omniroute_models") or [])
                if isinstance(m, dict) and m.get("id")
            ],
        },
    ]


@app.get("/api/nim/models")
async def list_nim_models(
):
    key = get_nim_api_key()
    gemini_ready = bool(os.getenv("GEMINI_API_KEY", "").strip())
    openrouter_ready = bool(os.getenv("OPENROUTER_API_KEY", "").strip())
    live = await STATE.nim.list_models(key) if key else []
    discovered = await _discover_provider_models()
    free_models = discovered.get("openrouter_free") or []
    gemini_models = discovered.get("gemini_models") or []
    return {
        "ok": True,
        "base_url": NIM_BASE_URL,
        "selected_model": STATE.nim.get_manual_model(),
        "selected_provider": STATE.nim.get_manual_provider(),
        "tts_engine": "gemini" if DEFAULT_TTS_PROVIDER == "gemini" else "edge-tts",
        "tts_default": DEFAULT_TTS_PROVIDER,
        "tts_providers": tts_providers_available(),
        "gemini_configured": gemini_ready,
        "openrouter_configured": openrouter_ready,
        "providers": _build_providers_payload(live, discovered),
        "role_chains": {
            role: get_role_model_chain(role)
            for role in ("astra", "nano", "fable", "ultra", "critic")
        },
        "available_count": len(live),
        "available_models": live[:50],
    }


@app.post("/api/nim/model")
def select_nim_model(req: ModelSelectRequest):
    try:
        selected = STATE.nim.set_manual_model(req.model, req.provider)
    except ValueError as exc:
        return Response(
            status_code=400,
            content=json.dumps({"ok": False, "error": str(exc)}),
            media_type="application/json",
        )
    return {
        "ok": True,
        "selected_model": selected,
        "mode": "manual" if selected else "auto",
    }


@app.post("/api/nim/models/refresh")
async def refresh_nim_models():
    before = set(_MODEL_DISCOVERY_CACHE.get("openrouter_free") or []) | set(
        _MODEL_DISCOVERY_CACHE.get("gemini_models") or []
    )
    discovered = await _discover_provider_models(force=True)
    after = set(discovered.get("openrouter_free") or []) | set(discovered.get("gemini_models") or [])
    return {
        "ok": True,
        "added_free": sorted(after - before),
        "removed_free": sorted(before - after),
        "free_count": len(after),
    }


_PROVIDER_HEALTH_LAST: dict = {"at": 0.0}


async def _probe_provider_health(force: bool = False) -> dict:
    import httpx

    if not force and time.monotonic() - _PROVIDER_HEALTH_LAST["at"] < 300 and _PROVIDER_HEALTH_LAST["at"] > 0:
        with _PROVIDER_HEALTH_LOCK:
            snap = dict(_PROVIDER_HEALTH)
        if not _feature_enabled("omniroute_fallback"):
            snap.pop("omniroute", None)
        return {"ok": True, "providers": snap, "cached": True}
    probes: list[tuple[str, str, dict]] = []
    nv_key = get_nim_api_key()
    if nv_key:
        probes.append(("nvidia", f"{NIM_BASE_URL}/models", {"Authorization": f"Bearer {nv_key}"}))
    else:
        _note_provider_result("nvidia", 0)
    or_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if or_key:
        or_base = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").strip().rstrip("/")
        probes.append(("openrouter", f"{or_base}/key", {"Authorization": f"Bearer {or_key}"}))
    else:
        _note_provider_result("openrouter", 0)
    g_key = os.getenv("GEMINI_API_KEY", "").strip()
    if g_key:
        probes.append(("gemini", "https://generativelanguage.googleapis.com/v1beta/models", {"x-goog-api-key": g_key}))
    else:
        _note_provider_result("gemini", 0)
    omni_key = os.getenv("OMNIROUTE_API_KEY", "").strip()
    if omni_key:
        omni_base = os.getenv("OMNIROUTE_BASE_URL", "http://127.0.0.1:20128/v1").strip().rstrip("/")
        probes.append(("omniroute", f"{omni_base}/models", {"Authorization": f"Bearer {omni_key}"}))
    else:
        _note_provider_result("omniroute", 0)
    async def _probe_one(client, prov_url_headers):
        prov, url, headers = prov_url_headers
        try:
            res = await client.get(url, headers={**headers, "Accept": "application/json"})
            _note_provider_result(prov, res.status_code)
        except Exception:
            _note_provider_result(prov, 0)

    async with httpx.AsyncClient(timeout=10.0) as client:
        await asyncio.gather(*[_probe_one(client, p) for p in probes], return_exceptions=True)
    _PROVIDER_HEALTH_LAST["at"] = time.monotonic()
    with _PROVIDER_HEALTH_LOCK:
        snapshot = dict(_PROVIDER_HEALTH)
    if not _feature_enabled("omniroute_fallback"):
        snapshot.pop("omniroute", None)
    return {"ok": True, "providers": snapshot, "cached": False}


@app.get("/api/providers/health")
async def get_provider_health():
    return await _probe_provider_health(force=False)


@app.post("/api/providers/health/check")
async def check_provider_health():
    return await _probe_provider_health(force=True)


_SWITCHER_KEYS = ("chat", "vision", "tts", "stt", "starred")


FEATURE_KEYS = (
    "wake_word",
    "autonomous_agent",
    "mcp_hub",
    "auto_write_5s",
    "obsidian_second_brain",
    "self_improvement",
    "gemma4_knowledge",
    "skill_creator",
    "git_analyst",
    "multi_device",
    "omniroute_fallback",
)


@app.get("/api/settings/features")
def get_features_ep():
    import db_schema

    feats = {
        k: db_schema.get_setting(f"feature.{k}", db_path=db_schema.DEFAULT_DB) == "true"
        for k in FEATURE_KEYS
    }
    phrase = db_schema.get_setting("wakeword.phrase", db_path=db_schema.DEFAULT_DB) or "hey mirai"
    return {"ok": True, "features": feats, "wake_phrase": phrase}


@app.post("/api/settings/features")
def set_features_ep(req: SwitchersRequest):
    import db_schema

    saved: dict = {}
    for key, value in (req.switchers or {}).items():
        if key == "wake_phrase":
            phrase = str(value or "").strip()[:80]
            if phrase:
                db_schema.set_setting("wakeword.phrase", phrase, db_path=db_schema.DEFAULT_DB)
                saved["wake_phrase"] = phrase
            continue
        if key not in FEATURE_KEYS:
            continue
        on = value is True  # strict: JSON true only (string "false" must stay OFF)
        db_schema.set_setting(f"feature.{key}", "true" if on else "false", db_path=db_schema.DEFAULT_DB)
        saved[key] = on
    # Turning the autonomous agent ON starts its worker immediately.
    if saved.get("autonomous_agent") is True and start_worker_on_boot is not None:
        try:
            start_worker_on_boot()
        except Exception:
            pass
    return {"ok": True, "saved": saved}


_WAKE_EVENTS: list[dict] = []


@app.post("/api/wakeword/trigger")
def wakeword_trigger_ep(req: SwitchersRequest):
    phrase = str((req.switchers or {}).get("phrase") or "").strip()[:120]
    if not _feature_enabled("wake_word"):
        return {"ok": False, "error": "Wake word is turned off. Turn it on in Settings, then Feature Controls."}
    if not STATE.permissions.get("voice_audio", False):
        return {"ok": False, "error": "Microphone is turned off — allow it in Settings, then Permissions"}
    _WAKE_EVENTS.append({"ts": time.monotonic(), "phrase": phrase or "hey mirai"})
    del _WAKE_EVENTS[:-50]
    return {"ok": True, "events": len(_WAKE_EVENTS)}


@app.get("/api/wakeword/events")
def wakeword_events_ep():
    if not _feature_enabled("wake_word"):
        return {"ok": True, "events": []}
    return {"ok": True, "events": list(_WAKE_EVENTS)}


@app.get("/api/settings/switchers")
def get_switchers():
    import db_schema

    out: dict = {}
    for part in _SWITCHER_KEYS:
        raw = db_schema.get_setting(f"switcher.{part}", db_path=db_schema.DEFAULT_DB)
        default = [] if part == "starred" else {}
        if raw is None:
            out[part] = default
            continue
        try:
            out[part] = json.loads(raw)
        except Exception:
            out[part] = default
    return {"ok": True, "switchers": out}


@app.post("/api/settings/switchers")
def set_switchers(req: SwitchersRequest):
    import db_schema

    saved: dict = {}
    for part, value in (req.switchers or {}).items():
        if part not in _SWITCHER_KEYS:
            continue
        text = json.dumps(value)
        if len(text) > 8000:
            continue
        db_schema.set_setting(f"switcher.{part}", text, db_path=db_schema.DEFAULT_DB)
        saved[part] = value
    return {"ok": True, "saved": saved}


# ── Phase 4: vault backup, hidden log, reflection, knowledge, skills, git ───

def _feature_enabled(name: str) -> bool:
    try:
        import db_schema

        return db_schema.get_setting(f"feature.{name}", db_path=db_schema.DEFAULT_DB) == "true"
    except Exception:
        return False


def _feature_gate(name: str, label: str) -> dict | None:
    if _feature_enabled(name):
        return None
    return {
        "ok": False,
        "error": f"{label} is turned off. Turn it on in Settings, then Feature Controls.",
    }


_REFLECTION_RUNNING = False


async def _run_reflection() -> dict:
    """Hermes-style self-improvement pass: update USER_POV.md + SELF_IMPROVE.md atomically."""
    global _REFLECTION_RUNNING
    if _REFLECTION_RUNNING:
        return {"ok": False, "error": "Reflection already running."}
    _REFLECTION_RUNNING = True
    try:
        return await _run_reflection_inner()
    finally:
        _REFLECTION_RUNNING = False


async def _run_reflection_inner() -> dict:
    from mirai_obsidian import atomic_write_text, internal_log, read_self_doc, redact_secrets

    turns = STATE.memory.recent_turns(limit=40)
    if not turns:
        return {"ok": False, "error": "No recent conversation to reflect on yet."}
    transcript = "\n".join(
        f"[{t.get('role')}] {str(t.get('content') or '')[:500]}" for t in turns[-30:]
    )
    prompt = (
        "You are MIRAI's reflection pass. From the recent conversation, produce TWO short markdown docs.\n"
        "Reply with ONLY JSON: {\"user_pov\": \"...\", \"self_improve\": \"...\"}\n"
        "user_pov: how this user thinks, decides, and prefers answers (max 1200 chars, bullet lines).\n"
        "self_improve: concrete lessons for MIRAI to serve this user better (max 1200 chars, bullet lines).\n"
        "No preamble, no fences.\n\nRecent conversation:\n" + transcript[-12000:]
    )
    res = await STATE.nim.chat_completion(
        api_key=get_nim_api_key(),
        role="nano",
        messages=[{"role": "user", "content": prompt}],
        tools=None,
        temperature=0.3,
        max_tokens=900,
        timeout_s=45.0,
    )
    if not res or not res.get("content"):
        return {"ok": False, "error": "Reflection model unavailable right now."}
    raw = res["content"].strip().strip("`")
    if raw.startswith("json"):
        raw = raw[4:].strip()
    try:
        parsed = json.loads(raw)
    except Exception:
        return {"ok": False, "error": "Reflection output could not be read; nothing was changed."}
    from mirai_obsidian import _ensure_vault

    paths = _ensure_vault()
    updated: list[str] = []
    for key, doc in (("user_pov", "USER_POV.md"), ("self_improve", "SELF_IMPROVE.md")):
        text = str(parsed.get(key) or "").strip()
        if not text:
            continue
        body = redact_secrets(text)[:4000]
        atomic_write_text(
            paths["self"] / doc,
            f"---\ntype: self\nstatus: active\ntags: [self, mirai]\n---\n\n# {doc[:-3].replace('_', ' ')}\n\n{body}\n",
        )
        updated.append(doc)
    internal_log("reflection", f"updated={','.join(updated) or 'none'}")
    return {"ok": bool(updated), "updated": updated}


@app.post("/api/settings/reflect")
async def reflect_now_ep():
    gate = _feature_gate("self_improvement", "Self-improvement")
    if gate:
        return gate
    return await _run_reflection()


@app.get("/api/settings/logs")
def get_internal_logs(limit: int = 200):
    from mirai_obsidian import read_internal_logs

    return {"ok": True, "logs": read_internal_logs(limit=limit)}


@app.delete("/api/settings/logs")
def delete_internal_logs():
    from mirai_obsidian import archive_internal_logs, internal_log

    result = archive_internal_logs()
    internal_log("logs_archived", f"archived={result.get('archived')}")
    return {"ok": True, "archived": result.get("archived")}


class ChatBackupRequest(BaseModel):
    title: str = Field(default="Chat", max_length=160)
    messages: list = Field(default_factory=list, max_length=500)
    provider: str = Field(default="", max_length=60)
    model: str = Field(default="", max_length=120)


@app.post("/api/chat/backup")
def chat_backup_ep(req: ChatBackupRequest):
    gate = _feature_gate("obsidian_second_brain", "Obsidian Second Brain")
    if gate:
        return gate
    from mirai_obsidian import index_vault_file, internal_log, write_chat_backup

    result = write_chat_backup(req.title, req.messages, provider=req.provider, model=req.model)
    if result.get("ok"):
        index_vault_file(result["path"], req.title, req.title, kind="chat-backup")
        internal_log("chat_backup", result["path"])
    return result


class KnowledgeDumpRequest(BaseModel):
    title: str = Field(default="", max_length=200)
    text: str = Field(default="", max_length=60_000)
    url: str = Field(default="", max_length=500)


@app.get("/api/knowledge/items")
def knowledge_items_ep():
    from mirai_obsidian import list_knowledge_items

    return {"ok": True, "items": list_knowledge_items()}


@app.post("/api/knowledge/dump")
def knowledge_dump_ep(req: KnowledgeDumpRequest):
    gate = _feature_gate("obsidian_second_brain", "Obsidian Second Brain")
    if gate:
        return gate
    from mirai_obsidian import index_vault_file, internal_log, save_knowledge_dump

    if not req.text.strip():
        return {"ok": False, "error": "Nothing to save yet — paste some notes first."}
    result = save_knowledge_dump(req.title or "Knowledge dump", req.text, req.url)
    if result.get("ok"):
        index_vault_file(result["path"], req.title or "Knowledge", req.text, kind="knowledge")
        internal_log("knowledge_dump", result["path"])
    return result


@app.post("/api/knowledge/synthesize")
async def knowledge_synthesize_ep(req: KnowledgeDumpRequest):
    """Gemma 4 synthesis: AI Studio primary → OpenRouter :free failover."""
    gate = _feature_gate("gemma4_knowledge", "Gemma 4 Knowledge Hub")
    if gate:
        return gate
    import httpx

    from mirai_obsidian import index_vault_file, internal_log, save_knowledge_dump

    source_text = (req.text or "").strip()
    if not source_text:
        return {"ok": False, "error": "Paste or pick some notes first, then synthesize."}
    prompt = (
        "You are MIRAI's knowledge synthesizer. Distill the notes into a clear, "
        "useful markdown brief: key ideas, mental models, decisions, and open questions.\n\nNotes:\n"
        + source_text[:12000]
    )
    attempts: list[tuple[str, str, str, str]] = []
    g_key = os.getenv("GEMINI_API_KEY", "").strip()
    if g_key:
        attempts.append(("gemini", "https://generativelanguage.googleapis.com/v1beta/openai", g_key, "gemma-4-31b-it"))
    or_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if or_key:
        attempts.append(("openrouter", os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").strip().rstrip("/"), or_key, "google/gemma-4-31b-it:free"))
    summary = ""
    used_provider = used_model = ""
    for provider, base, key, model_id in attempts:
        payload: dict = {
            "model": model_id,
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0.3,
            "max_tokens": 1200,
        }
        if provider == "openrouter":
            payload["allow_fallbacks"] = False
        try:
            async with httpx.AsyncClient(timeout=45.0) as client:
                res = await client.post(
                    f"{base}/chat/completions",
                    headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                    json=payload,
                )
            _note_provider_result(provider, res.status_code)
            if res.status_code == 200:
                data = res.json()
                summary = str((((data.get("choices") or [{}])[0].get("message") or {}).get("content")) or "").strip()
                if summary:
                    used_provider, used_model = provider, str(data.get("model") or model_id)
                    break
        except Exception:
            _note_provider_result(provider, 0)
            continue
    if not summary:
        return {"ok": False, "error": "Synthesis is unavailable right now — your notes are still saved as a dump."}
    saved = save_knowledge_dump(f"{req.title or 'Knowledge'} — synthesis", summary, req.url)
    if saved.get("ok"):
        index_vault_file(saved["path"], req.title or "Knowledge synthesis", summary, kind="knowledge")
    internal_log("knowledge_synthesize", f"provider={used_provider} model={used_model}")
    return {"ok": True, "summary": summary, "provider": used_provider, "model": used_model, "path": saved.get("path", "")}


def _skill_slug(name: str) -> str:
    import re as _re

    return _re.sub(r"[^a-z0-9]+", "-", (name or "").lower()).strip("-")[:60]


def _slash_reply(prompt: str) -> str | None:
    """Handle /skill, /skills, /run-skill, /delete-skill. None = not a slash command."""
    text = (prompt or "").strip()
    if not text.startswith("/"):
        return None
    from mirai_obsidian import _ensure_vault, atomic_write_text, index_vault_file, internal_log, redact_secrets

    paths = _ensure_vault()
    skills_dir = paths["skills"]
    if text.startswith("/skills"):
        files = sorted(p.name for p in skills_dir.glob("*.md"))
        if not files:
            return "No skills saved yet. Create one with /skill <name> <what it does>."
        return "Saved skills:\n" + "\n".join(f"- {f[:-3]}" for f in files)
    if text.startswith("/delete-skill"):
        name = _skill_slug(text.removeprefix("/delete-skill").strip())
        target = skills_dir / f"{name}.md"
        if not target.exists():
            return f"No skill named '{name}' found."
        target.unlink()
        internal_log("skill_delete", name)
        return f"Deleted skill '{name}'."
    if text.startswith("/run-skill"):
        rest = text.removeprefix("/run-skill").strip()
        name_raw, _, skill_input = rest.partition(" ")
        name = _skill_slug(name_raw)
        target = skills_dir / f"{name}.md"
        if not target.exists():
            return f"No skill named '{name}' found. Use /skills to list them."
        instructions = redact_secrets(target.read_text(encoding="utf-8", errors="ignore"))[:4000]
        internal_log("skill_run", name)
        return (
            f"Skill '{name}' loaded (instructions only — tools still need your permission):\n\n"
            f"{instructions}\n\n---\nInput: {skill_input.strip() or '(none)'}"
        )
    if text.startswith("/create-skill"):
        goal = text.removeprefix("/create-skill").strip()
        if not goal:
            return "Tell me the goal: /create-skill <what the skill should do>"
        name = _skill_slug(" ".join(goal.split()[:4]))
        desc = goal
    elif text.startswith("/skill"):
        rest = text.removeprefix("/skill").strip()
        name_raw, _, desc = rest.partition(" ")
        name = _skill_slug(name_raw)
        if not name or not desc.strip():
            return "Use: /skill <name> <what it does>"
        desc = desc.strip()
    else:
        return None
    content = (
        "---\n"
        f"name: {name}\n"
        f"trigger: \"{redact_secrets(desc)[:200]}\"\n"
        "tags: [skill, mirai]\n"
        "---\n\n"
        f"# Skill: {name}\n\n"
        f"## Purpose\n{redact_secrets(desc)[:1200]}\n\n"
        "## Instructions\n"
        "- Follow the purpose above. Keep answers concise and verifiable.\n"
        "- Tools and device actions still require the usual permissions and confirmations.\n\n"
        "## Input\n<string describing the input this skill expects>\n\n"
        "## Output\n<string describing the expected output shape>\n\n"
        "## Tools allowed\n- read-only workspace tools (permission-gated)\n"
    )
    target = skills_dir / f"{name}.md"
    atomic_write_text(target, content)
    index_vault_file(f"Skills/{name}.md", f"Skill: {name}", content, kind="skill")
    internal_log("skill_create", name)
    return f"Skill '{name}' created and saved to your vault (Skills/{name}.md). Try it with /run-skill {name} <input>."


_GIT_SKIP_DIRS = {"node_modules", ".git", "venv", ".venv", "dist", "build", "out", "__pycache__", "test-results", "playwright-report", ".wrangler"}
_GIT_SKIP_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".exe", ".dll", ".so", ".dylib", ".pyc", ".lock", ".min.js", ".map", ".zip", ".7z", ".ico"}


async def _git_analyze(target: str, task: str) -> dict:
    """Token-budgeted repo analysis → vault/Brain/Repos/{repo}.md + mirai.db node."""
    import subprocess

    from mirai_obsidian import _ensure_vault, atomic_write_text, index_vault_file, internal_log, redact_secrets
    from mirai_token_optimizer import trim_tool_output

    target = (target or "").strip()
    if not target:
        return {"ok": False, "error": "Tell me a repo path or GitHub URL to analyze."}
    context_parts: list[str] = []
    repo_name = "repo"
    if target.startswith("http://github.com/") or target.startswith("https://github.com/"):
        if not STATE.permissions.get("browser_automation", False):
            return {"ok": False, "error": "Web access is turned off — allow it in Settings, then Permissions, to analyze a GitHub repo."}
        import httpx

        slug = target.removeprefix("https://github.com/").removeprefix("http://github.com/").strip("/")
        parts = slug.split("/")
        if len(parts) < 2:
            return {"ok": False, "error": "That GitHub link doesn't look like owner/repo."}
        repo_name = parts[1].removesuffix(".git")
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                meta_res = await client.get(
                    f"https://api.github.com/repos/{parts[0]}/{parts[1]}",
                    headers={"Accept": "application/vnd.github+json", "User-Agent": "MIRAI-GitAnalyst"},
                )
                if meta_res.status_code != 200:
                    return {"ok": False, "error": f"GitHub returned HTTP {meta_res.status_code} for that repo."}
                meta = meta_res.json()
                context_parts.append(f"# {meta.get('full_name')}\n{meta.get('description') or ''}\ndefault branch: {meta.get('default_branch')}")
                tree_res = await client.get(
                    f"https://api.github.com/repos/{parts[0]}/{parts[1]}/git/trees/{meta.get('default_branch', 'main')}?recursive=1",
                    headers={"Accept": "application/vnd.github+json", "User-Agent": "MIRAI-GitAnalyst"},
                )
                paths = []
                if tree_res.status_code == 200:
                    for entry in (tree_res.json().get("tree") or [])[:400]:
                        p = str(entry.get("path") or "")
                        if entry.get("type") == "blob" and any(seg in _GIT_SKIP_DIRS for seg in p.split("/")):
                            continue
                        if Path(p).suffix.lower() in _GIT_SKIP_EXTS:
                            continue
                        paths.append(p)
                context_parts.append("## Files\n" + "\n".join(paths[:200]))
                for wanted in ("README.md", "package.json", "pyproject.toml"):
                    if wanted in paths:
                        raw = await client.get(
                            f"https://raw.githubusercontent.com/{parts[0]}/{parts[1]}/{meta.get('default_branch', 'main')}/{wanted}",
                            headers={"User-Agent": "MIRAI-GitAnalyst"},
                        )
                        if raw.status_code == 200:
                            context_parts.append(f"## {wanted}\n" + raw.text[:6000])
        except Exception as exc:
            return {"ok": False, "error": f"Could not fetch that repo ({type(exc).__name__})."}
    else:
        if not STATE.permissions.get("workspace_read", False):
            return {"ok": False, "error": "File access is turned off — allow it in Settings, then Permissions, to analyze a local repo."}
        root = Path(target).expanduser().resolve()
        if not root.is_dir():
            return {"ok": False, "error": "That local path doesn't exist or isn't a folder."}
        repo_name = root.name
        try:
            log_res = subprocess.run(
                ["git", "-C", str(root), "log", "--oneline", "-20"],
                capture_output=True, text=True, timeout=15,
            )
            if log_res.returncode == 0 and log_res.stdout.strip():
                context_parts.append("## Recent commits\n" + log_res.stdout.strip()[:2000])
        except Exception:
            pass
        collected: list[Path] = []
        for path in root.rglob("*"):
            if not path.is_file():
                continue
            if any(seg in _GIT_SKIP_DIRS for seg in path.parts):
                continue
            if path.suffix.lower() in _GIT_SKIP_EXTS or path.name in {"package-lock.json", "yarn.lock", "pnpm-lock.yaml", "Cargo.lock", "go.sum"}:
                continue
            collected.append(path)
            if len(collected) >= 300:
                break
        context_parts.append("## Files\n" + "\n".join(str(p.relative_to(root)) for p in collected[:200]))
        budget = 24000
        for path in collected:
            if budget <= 0:
                break
            if path.name.lower().startswith("readme") or path.name in {"package.json", "pyproject.toml", "Cargo.toml", "go.mod"}:
                try:
                    chunk = path.read_text(encoding="utf-8", errors="ignore")[:6000]
                except OSError:
                    continue
                context_parts.append(f"## {path.name}\n" + chunk)
                budget -= len(chunk)

    context = trim_tool_output(redact_secrets("\n\n".join(context_parts)), 16000)
    res = await STATE.nim.chat_completion(
        api_key=get_nim_api_key(),
        role="astra",
        messages=[
            {
                "role": "user",
                "content": (
                    "You are MIRAI's Git Analyst. From this repo snapshot, write a concise markdown "
                    "report: architecture overview, key modules, bottlenecks/risks, feature map, and "
                    "an actionable implementation plan"
                    + (f" for this task: {task.strip()[:400]}" if task.strip() else "")
                    + f".\n\n{context}"
                ),
            }
        ],
        tools=None,
        temperature=0.3,
        max_tokens=1500,
        timeout_s=60.0,
    )
    summary = str((res or {}).get("content") or "").strip()
    if not summary:
        return {"ok": False, "error": "Analysis model unavailable right now — try again in a moment."}
    paths = _ensure_vault()
    repos_dir = paths["brain"] / "Repos"
    repos_dir.mkdir(parents=True, exist_ok=True)
    slug = _skill_slug(repo_name)
    dest = repos_dir / f"{slug}.md"
    n = 2
    while dest.exists():
        dest = repos_dir / f"{slug}-{n}.md"
        n += 1
    atomic_write_text(dest, f"# Repo analysis: {repo_name}\n\nTarget: {target}\nTask: {task.strip()[:300]}\n\n{summary}\n")
    index_vault_file(f"Brain/Repos/{dest.name}", f"Repo analysis: {repo_name}", summary, kind="repo-analysis")
    internal_log("git_analyze", f"{repo_name} -> Brain/Repos/{dest.name}")
    return {
        "ok": True,
        "path": f"Brain/Repos/{dest.name}",
        "summary": summary,
        "provider_used": (res or {}).get("provider_used"),
        "model": (res or {}).get("model"),
    }


class GitAnalyzeRequest(BaseModel):
    target: str = Field(default="", max_length=500)
    task: str = Field(default="", max_length=1000)


@app.post("/api/git/analyze")
async def git_analyze_ep(req: GitAnalyzeRequest):
    gate = _feature_gate("git_analyst", "Git Analyst")
    if gate:
        return gate
    return await _git_analyze(req.target, req.task)


# ── Phase 6: multi-device pairing, MCP hub, action cancel, graceful kill ────

def _request_is_loopback(request: Request) -> bool:
    try:
        return ipaddress.ip_address(request.client.host).is_loopback if request.client else False
    except Exception:
        return False


def _lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        try:
            return socket.gethostbyname(socket.gethostname())
        except Exception:
            return "127.0.0.1"


_PAIR_CODES: dict[str, float] = {}


class PairCompleteRequest(BaseModel):
    code: str = Field(default="", max_length=12)
    name: str = Field(default="device", max_length=80)


@app.post("/api/devices/pair/start")
def pair_start_ep(request: Request):
    gate = _feature_gate("multi_device", "Multi-device pairing")
    if gate:
        return gate
    if not _request_is_loopback(request):
        return {"ok": False, "error": "Pairing can only start from this computer (loopback)."}
    _now_mono = time.monotonic()
    for _stale in [c for c, exp in _PAIR_CODES.items() if exp < _now_mono]:
        _PAIR_CODES.pop(_stale, None)
    code = f"{secrets.randbelow(1_000_000):06d}"
    _PAIR_CODES[code] = _now_mono + 120
    tunnel = os.getenv("MIRAI_TUNNEL_URL", "").strip().rstrip("/")
    url = tunnel or f"http://{_lan_ip()}:8765"
    return {"ok": True, "code": code, "url": url, "expires_in": 120}


@app.post("/api/devices/pair/complete")
def pair_complete_ep(req: PairCompleteRequest):
    gate = _feature_gate("multi_device", "Multi-device pairing")
    if gate:
        return gate
    code = (req.code or "").strip()
    expiry = _PAIR_CODES.pop(code, None)
    if expiry is None or time.monotonic() > expiry:
        return {"ok": False, "error": "That pairing code is wrong or expired. Start pairing again on the computer."}
    import sqlite3
    import uuid

    token = secrets.token_urlsafe(32)
    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
    device_id = uuid.uuid4().hex[:12]
    now = int(time.time())
    _ensure_paired_devices_table()
    conn = sqlite3.connect(_paired_devices_db(), timeout=10.0)
    _apply_pragmas(conn)
    try:
        conn.execute(
            "INSERT INTO paired_devices (id, name, token_hash, created_at, last_seen_at, revoked) VALUES (?,?,?,?,?,0)",
            (device_id, (req.name or "device")[:80], digest, now, now),
        )
        conn.commit()
    finally:
        conn.close()
    return {"ok": True, "device_id": device_id, "token": token}


@app.get("/api/devices")
def list_devices_ep():
    gate = _feature_gate("multi_device", "Multi-device pairing")
    if gate:
        return {**gate, "devices": []}
    import sqlite3

    _ensure_paired_devices_table()
    conn = sqlite3.connect(_paired_devices_db(), timeout=10.0)
    _apply_pragmas(conn)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute(
            "SELECT id, name, created_at, last_seen_at, revoked FROM paired_devices ORDER BY created_at DESC"
        ).fetchall()
        return {"ok": True, "devices": [dict(r) for r in rows]}
    finally:
        conn.close()


@app.post("/api/devices/{device_id}/revoke")
def revoke_device_ep(device_id: str, request: Request):
    gate = _feature_gate("multi_device", "Multi-device pairing")
    if gate:
        return gate
    if not _request_is_loopback(request):
        return {"ok": False, "error": "Revoking devices can only be done from this computer."}
    import sqlite3

    _ensure_paired_devices_table()
    conn = sqlite3.connect(_paired_devices_db(), timeout=10.0)
    _apply_pragmas(conn)
    try:
        conn.execute("UPDATE paired_devices SET revoked = 1 WHERE id = ?", (device_id,))
        conn.commit()
    finally:
        conn.close()
    return {"ok": True, "revoked": device_id}


@app.get("/api/mcp/servers")
async def mcp_servers_ep():
    gate = _feature_gate("mcp_hub", "MCP hub")
    if gate:
        return {**gate, "servers": []}
    from mirai_mcp import refresh_servers

    return {"ok": True, "servers": await refresh_servers()}


@app.post("/api/mcp/refresh")
async def mcp_refresh_ep():
    gate = _feature_gate("mcp_hub", "MCP hub")
    if gate:
        return {**gate, "servers": []}
    from mirai_mcp import refresh_servers

    return {"ok": True, "servers": await refresh_servers()}


@app.post("/api/actions/{action_id}/cancel")
def cancel_action_ep(action_id: str):
    """Cancel a pending write (5s countdown abort / manual cancel). Always safe."""
    try:
        from gate import get_approval, resolve_approval

        rec = get_approval(action_id)
        if rec:
            resolve_approval(action_id, False)
            return {"ok": True, "cancelled": action_id, "status": "denied"}
    except Exception:
        pass
    try:
        result = STATE.resolve_confirmation(action_id, False)
        return {"ok": True, "cancelled": action_id, "result": result}
    except Exception as exc:
        return {"ok": False, "error": f"Could not cancel that action: {type(exc).__name__}"}


class KillRequest(BaseModel):
    shutdown: bool = False


@app.post("/api/kill")
async def kill_ep(req: KillRequest, request: Request, background_tasks: BackgroundTasks):
    """Graceful halt (any authenticated UI) + optional loopback-only clean shutdown.

    No os._exit: shutdown uses SIGTERM so Uvicorn closes connections and
    SQLite WAL flushes cleanly.
    """
    from mirai_obsidian import internal_log

    STATE.kill_switch = True
    cancelled = 0
    try:
        from gate import list_pending, resolve_approval

        for rec in list_pending():
            resolve_approval(rec["id"], False)
            cancelled += 1
    except Exception:
        pass
    try:
        WAKE_WORD.stop()
    except Exception:
        pass
    internal_log("kill_halt", f"pending_cancelled={cancelled} shutdown={bool(req.shutdown)}")
    if req.shutdown:
        if not _request_is_loopback(request):
            return {"ok": False, "error": "Shutdown can only be requested from this computer.", "halted": True}
        def _terminate():
            time.sleep(0.5)
            os.kill(os.getpid(), signal.SIGTERM)

        background_tasks.add_task(_terminate)
    return {"ok": True, "halted": True, "cancelled_pending": cancelled, "shutdown": bool(req.shutdown)}


@app.get("/api/prompt")
def get_active_prompt():
    return {
        "ok": True,
        "engine": "mirai-nim-moa-v4",
        "active_brain": STATE.active_brain,
        "astra_prompt": build_mirai_system_prompt("astra", brain=STATE.active_brain),
        "fable_prompt": build_mirai_system_prompt("fable", brain=STATE.active_brain),
    }


@app.post("/tts")
async def synthesize_tts(req: TtsRequest):
    rate, pitch = _PERSONA_TTS_PROSODY.get(req.persona, (req.rate, req.pitch))
    audio, media_type = await synthesize_speech(
        req.text,
        provider=req.provider,
        voice=req.voice,
        rate=rate if req.rate == "+4%" else req.rate,
        pitch=pitch if req.pitch == "+2Hz" else req.pitch,
    )
    if not audio:
        return Response(status_code=503, content=b"")
    return Response(content=audio, media_type=media_type)


@app.post("/brain/switch")
def switch_brain(req: BrainSwitchRequest):
    brain = req.brain.strip().lower()
    if brain not in _VALID_BRAINS:
        return {"ok": False, "error": f"Unsupported brain '{req.brain}'."}
    STATE.active_brain = brain
    return {"ok": True, "active_brain": STATE.active_brain}


@app.post("/kill-switch")
def toggle_kill_switch(req: KillSwitchRequest):
    STATE.kill_switch = bool(req.engaged)
    return {"ok": True, "kill_switch": STATE.kill_switch}


@app.get("/api/permissions")
def get_permissions():
    return {
        "ok": True,
        "permissions": STATE.get_permissions(),
        "kill_switch": STATE.kill_switch,
    }


@app.post("/api/permissions")
def update_permissions(req: PermissionsUpdateRequest):
    if req.grant_all:
        all_on = {k: True for k in STATE.get_permissions().keys()}
        STATE.update_permissions(all_on)
    elif req.permissions:
        STATE.update_permissions(req.permissions)
    return {
        "ok": True,
        "permissions": STATE.get_permissions(),
        "kill_switch": STATE.kill_switch,
    }


@app.post("/confirm")
def confirm_action(req: ConfirmRequest):
    return STATE.resolve_confirmation(req.token.strip(), bool(req.approve))


@app.post("/api/device")
async def device_control(req: DeviceActionRequest):
    try:
        from gate import is_blocked_action

        if is_blocked_action(req.action, {"target": req.target}):
            return {"ok": False, "error": "That action is blocked for safety and can never run."}
    except Exception:
        pass
    if STATE.kill_switch and req.action.lower().strip() != "telemetry":
        return {"ok": False, "spoken": "Actions are currently paused."}
    if req.action.lower().strip() == "telemetry":
        if not STATE.permissions.get("system_telemetry", False):
            return {"ok": False, "error": "Computer health check is turned off — allow it in Settings, then Permissions."}
        return execute_allowlisted_device_action(req.action, req.target)
    if not STATE.permissions.get("device_control", False):
        return {"ok": False, "error": "Device control is turned off — allow it in Settings, then Permissions."}
    if not req.confirmation_token:
        return {
            "ok": False,
            "requires_confirmation": True,
            "error": "Device actions require an explicit confirmation token.",
        }
    return STATE.resolve_confirmation(req.confirmation_token, True)


@app.post("/api/agent")
async def api_agent(
    req: CloudAgentRequest,
):
    return await _handle_agent_request(req)


@app.post("/chat")
async def cloud_chat_compat(
    req: CloudAgentRequest,
):
    return await _handle_agent_request(req)


@app.get("/api/search")
async def api_search(q: str = "", name: str = ""):
    if not q.strip():
        return {"ok": False, "items": []}
    if STATE.kill_switch:
        return {"ok": False, "items": []}
    greeting_name = f" {name}" if name else ""
    if is_greeting(q):
        return {
            "ok": True,
            "kind": "chat",
            "title": "",
            "body": f"Hey{greeting_name}. What are we working on today?",
            "items": [],
            "highlights": [],
            "mode": "astra",
        }
    if is_diagnostics_query(q):
        if not STATE.permissions.get("system_telemetry", False):
            return {"ok": False, "error": "Computer health check is turned off — allow it in Settings, then Permissions.", "items": []}
        tel = get_system_telemetry()
        return {
            "ok": True,
            "kind": "diagnostics",
            "title": "System Overview",
            "subtitle": tel["os"],
            "body": (
                f"{name + ', e' if name else 'E'}verything is running smoothly â€” CPU is at {tel['cpu_percent']}%, "
                f"memory is {tel['ram_used_gb']} of {tel['ram_total_gb']} GB ({tel['ram_percent']}%), "
                f"and storage is at {tel['disk_percent']}%."
            ),
            "items": [],
            "highlights": [],
            "mode": "astra",
        }
    if not STATE.permissions.get("web_search", False):
        return {"ok": False, "error": "Web search is turned off — allow it in Settings, then Permissions.", "items": []}
    items = await search_live_news(q, limit=5)
    if items:
        return {
            "ok": True,
            "kind": "briefing",
            "title": q.strip().rstrip("?"),
            "subtitle": "",
            "body": f"Here's the latest for you{greeting_name}:",
            "items": items,
            "highlights": [],
            "mode": "fable",
        }
    wiki = await search_wikipedia(q)
    if wiki:
        return {
            "ok": True,
            "kind": "briefing",
            "title": wiki["title"],
            "subtitle": "",
            "body": wiki["extract"],
            "items": [
                {
                    "index": 1,
                    "title": wiki["title"],
                    "summary": wiki["extract"][:180],
                    "source": "Wikipedia",
                    "date": datetime.now().strftime("%b %d, %Y"),
                    "url": wiki["url"],
                }
            ] if wiki.get("url") else [],
            "highlights": [],
            "mode": "astra",
        }
    return {"ok": False, "items": []}


# --- New: Settings / API key verification ---
@app.post("/api/settings/verify-key")
async def verify_api_key(req: dict):
    """Soft-gate activation. Never logs or persists an unverified key."""
    key = str(req.get("key", "") or "").strip()
    if not key:
        return {"ok": True, "activated": False, "message": "No key provided - running in offline mode"}
    base = os.getenv("NIM_BASE_URL", "https://integrate.api.nvidia.com").strip()
    try:
        import httpx
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                base.rstrip("/") + "/v1/models",
                headers={"Authorization": "Bearer " + key},
            )
        if resp.status_code == 200:
            STATE.api_key = key
            return {"ok": True, "activated": True, "message": "API key verified and activated"}
        if resp.status_code in (401, 403):
            return {"ok": False, "activated": False, "message": "Key rejected by provider (401/403)"}
        return {"ok": False, "activated": False, "message": "Verification failed (HTTP " + str(resp.status_code) + ")"}
    except Exception:
        return {"ok": False, "activated": False, "message": "Could not reach the provider - check the backend URL"}
# --- New: Brain / notes endpoint ---
brain = MiraiBrainStore()


def _brain_permission_error() -> Optional[Response]:
    if STATE.permissions.get("workspace_read", False):
        return None
    return Response(
        status_code=403,
        content=json.dumps({"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions"}),
        media_type="application/json",
    )


@app.post("/api/nodes")
async def save_node(req: dict):
    if denied := _brain_permission_error():
        return denied
    kind = str(req.get("kind", "note") or "note").strip()
    title = str(req.get("title", "") or "")[:200]
    body = str(req.get("body", "") or "")[:16_000]
    meta_json = req.get("meta_json") if isinstance(req.get("meta_json"), dict) else None
    try:
        result = brain.create_node(kind=kind, title=title, body=body, meta_json=meta_json)
    except ValueError as exc:
        return Response(status_code=422, content=json.dumps({"ok": False, "error": str(exc)}), media_type="application/json")
    return {"ok": True, "stored": result}


@app.get("/api/nodes")
async def list_nodes_kv(kind: str = "", limit: int = 100, offset: int = 0):
    if denied := _brain_permission_error():
        return denied
    k = kind.strip()
    safe_limit = max(1, min(int(limit), 500))
    safe_offset = max(0, int(offset))
    result = brain.list_nodes(kind=k if k else None, limit=safe_limit, offset=safe_offset)
    return {"ok": True, "nodes": result}


@app.patch("/api/nodes/{node_id}")
async def update_node_kv(node_id: str, req: dict):
    if denied := _brain_permission_error():
        return denied
    title = str(req["title"])[:200] if req.get("title") is not None else None
    body = str(req["body"])[:16_000] if req.get("body") is not None else None
    meta_json = req.get("meta_json") if isinstance(req.get("meta_json"), dict) else None
    result = brain.update_node(
        node_id=node_id,
        title=title,
        body=body,
        meta_json=meta_json,
    )
    if not result:
        return Response(status_code=404, content=json.dumps({"ok": False, "error": "Node not found."}), media_type="application/json")
    return {"ok": True, "node": result}


@app.delete("/api/nodes/{node_id}")
async def delete_node_kv(node_id: str):
    if denied := _brain_permission_error():
        return denied
    deleted = brain.delete_node(node_id)
    if not deleted:
        return Response(status_code=404, content=json.dumps({"ok": False, "error": "Node not found."}), media_type="application/json")
    return {"ok": True, "deleted": True}


@app.post("/api/edges")
async def create_edge(req: dict):
    if denied := _brain_permission_error():
        return denied
    from_id = str(req.get("from_id", "") or "").strip()
    to_id = str(req.get("to_id", "") or "").strip()
    relation = str(req.get("relation", "") or "").strip()
    meta_json = req.get("meta_json") if isinstance(req.get("meta_json"), dict) else None
    if from_id and to_id and relation in ("vein_next", "cites_repo", "link"):
        result = brain.link_nodes(from_id=from_id, to_id=to_id, relation=relation, meta_json=meta_json)
        if result:
            return {"ok": True, "created": True, "edge": result}
        return Response(status_code=404, content=json.dumps({"ok": False, "error": "Node not found"}), media_type="application/json")
    return Response(
        status_code=422,
        content=json.dumps({"ok": False, "error": "Invalid edge data: from_id, to_id, and relation (vein_next|cites_repo|link) are required"}),
        media_type="application/json",
    )


@app.post("/api/graph")
async def update_graph(req: dict):
    if denied := _brain_permission_error():
        return denied
    from_id = req.get("from_id")
    to_id = req.get("to_id")
    relation = req.get("relation")
    meta_json = req.get("meta_json") if isinstance(req.get("meta_json"), dict) else None
    if from_id and to_id and relation:
        if relation not in ("vein_next", "cites_repo", "link"):
            return Response(status_code=422, content=json.dumps({"ok": False, "error": "Invalid relation type"}), media_type="application/json")
        result = brain.link_nodes(from_id=str(from_id), to_id=str(to_id), relation=str(relation), meta_json=meta_json)
        if not result:
            return Response(status_code=404, content=json.dumps({"ok": False, "error": "Node not found"}), media_type="application/json")
        return {"ok": True, "updated": True, "node": result}
    key = str(req.get("key", "default") or "default")[:64]
    data = req.get("data", {})
    with brain._session() as conn:
        existing = conn.execute("SELECT 1 FROM edges WHERE id = ?", (key,)).fetchone()
        if existing:
            conn.execute("UPDATE edges SET meta_json = ? WHERE id = ?", (json.dumps(data), key))
        else:
            now = datetime.now().isoformat(timespec="seconds")
            conn.execute(
                "INSERT INTO edges (id, from_id, relation, to_id, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (key, "", "link", "", json.dumps(data), now),
            )
    return {"ok": True, "updated": True, "id": key}


@app.get("/api/graph")
async def get_graph():
    if denied := _brain_permission_error():
        return denied
    result = brain.graph()
    return {"ok": True, "graph": result}


@app.get("/api/activity")
async def get_activity():
    """Foreground-app samples (Ultron tracker); telemetry-permission gated."""
    if not STATE.permissions.get("system_telemetry", False):
        return {"ok": False, "error": "Computer health check is turned off — allow it in Settings, then Permissions", "samples": []}
    return {"ok": True, "samples": APP_TRACKER.snapshot()}


@app.get("/api/memory")
def list_memory(scope: str = "global", limit: int = 50):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions", "memories": []}
    return {"ok": True, "memories": STATE.memory.list_memories(scope, limit)}


@app.post("/api/memory/store")
def store_memory_ep(req: MemoryStoreRequest):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions"}
    return STATE.memory.store_memory(req.key, req.content, req.scope)


@app.delete("/api/memory")
def delete_memory_ep(scope: str = "global", key: str = ""):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions"}
    return {"ok": True, "deleted": STATE.memory.delete_memory(scope, key)}


@app.get("/api/reminders")
def list_reminders_ep(limit: int = 50):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions", "reminders": []}
    return {"ok": True, "reminders": STATE.memory.list_reminders(limit)}


@app.post("/api/reminders")
def create_reminder_ep(req: ReminderCreateRequest):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions"}
    try:
        return {"ok": True, "reminder": STATE.memory.create_reminder(req.text, req.due_at)}
    except ValueError as exc:
        return Response(status_code=422, content=json.dumps({"ok": False, "error": str(exc)}), media_type="application/json")


@app.post("/api/reminders/{reminder_id}/complete")
def complete_reminder_ep(reminder_id: str, req: ReminderDoneRequest):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions"}
    reminder = STATE.memory.set_reminder_done(reminder_id, req.done)
    if not reminder:
        return Response(status_code=404, content=json.dumps({"ok": False, "error": "Reminder not found."}), media_type="application/json")
    return {"ok": True, "reminder": reminder}


@app.delete("/api/reminders/{reminder_id}")
def delete_reminder_ep(reminder_id: str):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions"}
    return {"ok": True, "deleted": STATE.memory.delete_reminder(reminder_id)}


@app.get("/api/jobs")
def list_jobs_ep():
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions", "jobs": []}
    return {"ok": True, "jobs": STATE.memory.list_jobs()}


@app.post("/api/jobs")
def create_job_ep(req: JobCreateRequest):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions"}
    try:
        return {"ok": True, "job": STATE.memory.create_job(req.name, req.kind, req.prompt, req.schedule)}
    except ValueError as exc:
        return Response(status_code=422, content=json.dumps({"ok": False, "error": str(exc)}), media_type="application/json")


@app.delete("/api/jobs/{job_id}")
def delete_job_ep(job_id: str):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions"}
    return {"ok": True, "deleted": STATE.memory.delete_job(job_id)}


@app.post("/api/jobs/{job_id}/run")
async def run_job_ep(job_id: str):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions"}
    job = next((j for j in STATE.memory.list_jobs() if j["id"] == job_id), None)
    if not job:
        return Response(status_code=404, content=json.dumps({"ok": False, "error": "Job not found."}), media_type="application/json")
    await _run_scheduled_job(job)
    updated = next((j for j in STATE.memory.list_jobs() if j["id"] == job_id), job)
    return {"ok": True, "job": updated}


@app.post("/api/skills/learn")
def learn_skill_ep(req: LearnSkillRequest):
    """Save a remembered workflow as a skill-scope memory (Roamies Skills)."""
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions"}
    return STATE.memory.store_memory(req.name, req.steps, scope="skills")


@app.post("/api/focus/start")
def focus_start_ep(req: FocusStartRequest):
    import time as _time

    if not STATE.permissions.get("system_telemetry", False):
        return {"ok": False, "error": "Computer health check is turned off — allow it in Settings, then Permissions"}
    now = _time.time()
    _FOCUS_STATE.update(
        {
            "active": True,
            "started_at": now,
            "ends_at": now + req.minutes * 60,
            "sites": [s.strip().lower() for s in req.sites if s and s.strip()],
        }
    )
    return {"ok": True, "focus": _focus_status()}


@app.post("/api/focus/stop")
def focus_stop_ep():
    _FOCUS_STATE["active"] = False
    return {"ok": True, "focus": _focus_status()}


@app.get("/api/focus/status")
def focus_status_ep():
    return {"ok": True, "focus": _focus_status()}


SHORTCUT_LINKS = [
    {"id": "appearance", "label": "Appearance & Orbs", "path": "?go=appearance", "detail": "Orb designs, themes, personas"},
    {"id": "memory", "label": "Memory", "path": "?go=memory", "detail": "What MIRAI remembers (API: /api/memory)"},
    {"id": "routines", "label": "Routines & Reminders", "path": "?go=routines", "detail": "Reminders, scheduled jobs, focus (API: /api/jobs)"},
    {"id": "permissions", "label": "Permissions", "path": "?go=permissions", "detail": "Telemetry, workspace, device, mic, vision gates"},
    {"id": "voice", "label": "Voice / Mic Modes", "path": "?go=voice", "detail": "No-Mic default, Mic-On push-to-talk + wake word (API: /api/voice/status)"},
    {"id": "vision", "label": "Screen Vision", "path": "?go=vision", "detail": "Capture screen panel (API: /api/vision/capture)"},
    {"id": "stats", "label": "System Pulse & Stats", "path": "?go=stats", "detail": "Live backend, skills, activity (API: /api/stats/overview)"},
    {"id": "connection", "label": "AI & Connection", "path": "?go=connection", "detail": "Brains, effort, Lite mode, channels (API: /api/channels)"},
    {"id": "agents", "label": "Agents", "path": "?go=agents", "detail": "Agent templates (API: /api/agents)"},
    {"id": "pilot", "label": "Pilot Controls", "path": "?go=pilot", "detail": "Numbered UIA controls (API: /api/pilot/controls)"},
    {"id": "browser", "label": "Browser Fetch", "path": "?go=browser", "detail": "Page text fetch (API: /api/browser/fetch)"},
    {"id": "palette", "label": "Command Palette", "path": "?go=palette", "detail": "Ctrl+K quick actions"},
    {"id": "companion", "label": "Companion Orb", "path": "?go=companion", "detail": "Mini orb in the corner (set in pre-setup wizard)"},
    {"id": "install", "label": "Install MIRAI", "path": "?go=install", "detail": "Windows / PWA / Web App / APK options"},
]


@app.get("/api/shortcuts")
def list_shortcuts_ep():
    """Deep-link directory so users can find every feature (UI + API)."""
    return {"ok": True, "shortcuts": SHORTCUT_LINKS}


@app.get("/api/channels")
def list_channels_ep():
    """Channel/connector registry with honest configured states."""
    return {"ok": True, "channels": channel_registry()}


@app.post("/api/channels/email/check")
def email_check_ep():
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions", "unread": 0}
    return email_unread_count()


@app.get("/api/calendar/upcoming")
def calendar_upcoming_ep(limit: int = 5):
    if not STATE.permissions.get("workspace_read", False):
        return {"ok": False, "error": "I need your permission to use your files and memory — allow it in Settings, then Permissions", "events": []}
    return calendar_upcoming(limit)


@app.get("/api/agents")
def list_agents_ep():
    custom = STATE.memory.list_memories("agents", 50)
    return {
        "ok": True,
        "templates": AGENT_TEMPLATES,
        "custom": [{"name": c["key"], "prompt": c["content"]} for c in custom],
    }


@app.get("/api/stats/overview")
def stats_overview_ep():
    """Dashboard aggregate (Ultron System Overview analogue)."""
    if not STATE.permissions.get("system_telemetry", False):
        return {"ok": False, "error": "Computer health check is turned off — allow it in Settings, then Permissions"}
    tasks = STATE.memory.list_tasks(100)
    jobs = STATE.memory.list_jobs()
    reminders = STATE.memory.list_reminders(100)
    by_status: dict[str, int] = {}
    for task in tasks:
        by_status[task["status"]] = by_status.get(task["status"], 0) + 1
    return {
        "ok": True,
        "tokens": get_token_stats(),
        "memories": STATE.memory.count_memories(),
        "tasks_by_status": by_status,
        "jobs_enabled": sum(1 for j in jobs if j["enabled"]),
        "jobs_total": len(jobs),
        "reminders_pending": sum(1 for r in reminders if not r["done"]),
        "focus": _focus_status(),
        "telegram_enabled": bool(os.getenv("TELEGRAM_BOT_TOKEN", "").strip()),
    }


@app.get("/api/voice/status")
def voice_status_ep():
    return {"ok": True, "wake": WAKE_WORD.status(), "push_to_talk": True, "default_mode": "no-mic"}


class TranscribeRequest(BaseModel):
    audio_b64: str = Field(default="", max_length=400_000)
    mime_type: str = Field(default="audio/webm", max_length=60)


@app.post("/api/voice/transcribe")
async def transcribe_voice_ep(req: TranscribeRequest):
    """Server STT (auto:free-stt): OpenRouter free → Gemini audio → browser fallback.

    Gated by the same voice_audio permission as the mic itself. On any
    failure returns {"fallback": "browser_stt"} so the frontend instantly
    uses browser SpeechRecognition instead of dead air.
    """
    import base64

    if not STATE.permissions.get("voice_audio", False):
        return {
            "ok": False,
            "fallback": "browser_stt",
            "error": "Microphone is turned off — allow it in Settings, then Permissions",
        }
    if not req.audio_b64:
        return {"ok": False, "fallback": "browser_stt", "error": "No audio received."}
    try:
        audio_bytes = base64.b64decode(req.audio_b64, validate=True)
    except Exception:
        return {"ok": False, "fallback": "browser_stt", "error": "Audio could not be read."}
    if not audio_bytes or len(audio_bytes) > 300_000:
        return {"ok": False, "fallback": "browser_stt", "error": "Audio was empty or too long."}
    mime = req.mime_type if req.mime_type.startswith("audio/") else "audio/webm"

    # 1) OpenRouter free STT model (explicit :free suffix only — zero-cost guard)
    or_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if or_key:
        try:
            import httpx

            or_base = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").strip().rstrip("/")
            headers = {"Authorization": f"Bearer {or_key}"}
            async with httpx.AsyncClient(timeout=15.0) as client:
                lst = await client.get(f"{or_base}/audio/transcriptions/models", headers=headers)
                free_stt = []
                if lst.status_code == 200:
                    for item in lst.json().get("data") or lst.json().get("models") or []:
                        mid = str((item or {}).get("id") or "")
                        if mid.endswith(":free"):
                            free_stt.append(mid)
                for model_id in free_stt[:1]:
                    res = await client.post(
                        f"{or_base}/audio/transcriptions",
                        headers=headers,
                        files={"file": ("audio.webm", audio_bytes, mime)},
                        data={"model": model_id},
                        timeout=60.0,
                    )
                    _note_provider_result("openrouter", res.status_code)
                    if res.status_code == 200:
                        text = str(res.json().get("text") or "").strip()
                        if text:
                            return {"ok": True, "text": text, "provider": "openrouter", "model": model_id}
        except Exception:
            pass

    # 2) Gemini multimodal audio transcription (free-allowlisted models only)
    g_key = os.getenv("GEMINI_API_KEY", "").strip()
    if g_key:
        try:
            import httpx

            from mirai_nim import gemini_free_chat_allowlist

            allow = [m for m in gemini_free_chat_allowlist() if "flash" in m] or ["gemini-2.5-flash"]
            async with httpx.AsyncClient(timeout=60.0) as client:
                res = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{allow[0]}:generateContent",
                    headers={"x-goog-api-key": g_key, "Content-Type": "application/json"},
                    json={
                        "contents": [
                            {
                                "parts": [
                                    {"text": "Transcribe this audio exactly. Reply with the transcript only."},
                                    {"inlineData": {"mimeType": mime, "data": req.audio_b64}},
                                ]
                            }
                        ]
                    },
                )
            _note_provider_result("gemini", res.status_code)
            if res.status_code == 200:
                parts = (
                    res.json().get("candidates", [{}])[0].get("content", {}).get("parts", [])
                )
                text = "".join(str((p or {}).get("text") or "") for p in parts).strip()
                if text:
                    return {"ok": True, "text": text, "provider": "gemini", "model": allow[0]}
        except Exception:
            pass

    return {
        "ok": False,
        "fallback": "browser_stt",
        "error": "Server transcription is unavailable right now — your browser will listen instead.",
    }


@app.post("/api/voice/wake/start")
def wake_start_ep():
    if not STATE.permissions.get("voice_audio", False):
        return {"ok": False, "error": "Microphone is turned off — allow it in Settings, then Permissions", "wake": WAKE_WORD.status()}
    return {"ok": True, "wake": WAKE_WORD.start()}


@app.post("/api/voice/wake/stop")
def wake_stop_ep():
    if not STATE.permissions.get("voice_audio", False):
        return {"ok": False, "error": "Microphone is turned off — allow it in Settings, then Permissions", "wake": WAKE_WORD.status()}
    return {"ok": True, "wake": WAKE_WORD.stop()}


@app.get("/api/pilot/controls")
def pilot_controls_ep(limit: int = 40):
    if not STATE.permissions.get("device_control", False):
        return {"ok": False, "error": "Device control is turned off — allow it in Settings, then Permissions", "controls": []}
    return pilot_list_controls(limit)


@app.post("/api/pilot/click")
def pilot_click_ep(req: PilotClickRequest):
    if not STATE.permissions.get("device_control", False):
        return {"ok": False, "error": "Device control is turned off — allow it in Settings, then Permissions"}
    return pilot_click(req.index)


@app.post("/api/browser/fetch")
def browser_fetch_ep(req: BrowserFetchRequest):
    if not STATE.permissions.get("browser_automation", False):
        return {"ok": False, "error": "Browser control is turned off — allow it in Settings, then Permissions"}
    return browser_fetch_text(req.url)


@app.post("/api/companion/start")
def companion_start_ep():
    if not STATE.permissions.get("device_control", False):
        return {"ok": False, "error": "Device control is turned off — allow it in Settings, then Permissions"}
    return start_companion_overlay()


@app.post("/api/vision/capture")
async def capture_vision():
    """Capture the primary screen (Ultron VisionMode, capture-only slice)."""
    if not STATE.permissions.get("screen_vision", False):
        return {"ok": False, "error": "Screen vision is turned off — allow it in Settings, then Permissions"}
    return capture_screenshot_b64()


class VisionAnalyzeRequest(BaseModel):
    image_data_url: str = Field(..., max_length=200_000)
    question: str = Field(
        default="Briefly describe what is in view, including any people, objects, or text.",
        max_length=400,
    )
    source: str = Field(default="camera", max_length=20)


@app.post("/api/vision/analyze")
async def analyze_vision_ep(req: VisionAnalyzeRequest):
    """Analyze a live camera frame (user-tapped) or screen capture via NVIDIA VL models."""
    if req.source != "camera" and not STATE.permissions.get("screen_vision", False):
        return {"ok": False, "error": "Screen vision is turned off — allow it in Settings, then Permissions"}
    api_key = (NVIDIA_API_KEY or os.getenv("NVIDIA_NIM_API_KEY", "")).strip()
    return await STATE.nim.analyze_image(
        api_key=api_key,
        image_data_url=req.image_data_url,
        question=req.question,
    )


@app.websocket("/ws/ultron")
async def ultron_ws(websocket: WebSocket):
    origin = websocket.headers.get("origin")
    if origin and origin not in ALLOWED_ORIGINS:
        await websocket.close(code=1008)
        return
    await websocket.accept()

    async def push_progress(phase: str, _status_text: str) -> None:
        await websocket.send_json({"phase": phase, "statusText": "Thinking..."})

    async def push_token(delta: str) -> None:
        await websocket.send_json({"phase": "token", "delta": delta})

    try:
        while True:
            raw = await websocket.receive_text()
            data = json.loads(raw)
            prompt = data.get("prompt", "")
            project_memory = data.get("projectMemory", [])
            user_name = data.get("userName", "")
            history = data.get("history", [])
            mode_override = data.get("modeOverride", "")
            custom_skill = str(data.get("customSkill") or "")[:1200]
            persona = str(data.get("persona") or "casual")

            await push_progress("thinking", "Thinking...")
            await asyncio.sleep(0.1)

            result = await run_mirai_intelligence(
                raw_prompt=prompt,
                state=STATE,
                user_name=user_name,
                project_memory=project_memory,
                history=history,
                default_api_key=NVIDIA_API_KEY,
                mode_override=mode_override,
                persona=persona if persona in PERSONA_DIRECTIVES else "casual",
                custom_skill=custom_skill,
                on_progress=push_progress,
                on_token=push_token,
            )
            await websocket.send_json({"phase": "results", "result": result})
    except WebSocketDisconnect:
        pass

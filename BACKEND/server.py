import asyncio
import hmac
import ipaddress
import json
import os
import sys
from datetime import datetime
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, Response, WebSocket, WebSocketDisconnect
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
from mirai_nim import get_nim_api_key, get_nim_base_url, get_role_model_chain
from mirai_token_optimizer import get_token_stats
from mirai_tts import synthesize_speech_mp3

if getattr(sys, "frozen", False):
    _dotenv_path = Path(sys.executable).resolve().with_name(".env")
else:
    _dotenv_path = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=_dotenv_path, override=False)

MAX_REQUEST_BODY_BYTES = 256 * 1024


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

        expected_token = os.getenv("MIRAI_API_TOKEN", "").strip()
        client_host = (scope.get("client") or ("", 0))[0]
        is_loopback = False
        try:
            is_loopback = ipaddress.ip_address(client_host).is_loopback
        except ValueError:
            pass

        if expected_token:
            headers = {key.lower(): value for key, value in scope.get("headers", [])}
            auth_header = headers.get(b"authorization", b"").decode("latin-1").strip()
            presented_token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
            if scope_type == "websocket" and not presented_token:
                protocols = headers.get(b"sec-websocket-protocol", b"").decode("latin-1").split(",")
                presented_token = next(
                    (item.strip()[len("mirai-auth."):] for item in protocols if item.strip().startswith("mirai-auth.")),
                    "",
                )
            authorized = bool(presented_token) and hmac.compare_digest(presented_token, expected_token)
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
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)

INFISICAL_ACTIVE = bool(os.getenv("INFISICAL_PROJECT_ID") or os.getenv("INFISICAL_TOKEN"))
NVIDIA_API_KEY = get_nim_api_key()
NIM_BASE_URL = get_nim_base_url()

STATE = MiraiStateStore()
_VALID_BRAINS = {"normal", "ultra", "backup_free", "uncensored"}


class DeviceActionRequest(BaseModel):
    action: str = Field(max_length=40)
    target: str = Field(default="", max_length=120)
    confirmation_token: str = Field(default="", max_length=64)


class BrainSwitchRequest(BaseModel):
    brain: str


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


class TtsRequest(BaseModel):
    text: str = Field(max_length=20_000)
    voice: Optional[str] = Field(default=None, max_length=120)
    persona: str = "casual"
    rate: str = "+4%"
    pitch: str = "+2Hz"


class CloudAgentRequest(BaseModel):
    prompt: str = Field(default="", max_length=32_000)
    message: str = Field(default="", max_length=32_000)
    user_name: str = Field(default="", max_length=80)
    project_memory: list[str] = Field(default_factory=list, max_length=50)
    history: list[dict] = Field(default_factory=list, max_length=8)
    brain: str = Field(default="", max_length=40)
    persona: str = "casual"
    mode_override: str = ""
    thread_id: str = Field(default="default", max_length=128)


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

    result = await run_mirai_intelligence(
        raw_prompt=raw_prompt,
        state=STATE,
        user_name=req.user_name,
        project_memory=req.project_memory,
        history=req.history,
        default_api_key=NVIDIA_API_KEY,
        mode_override=req.mode_override,
        brain_override=req.brain if req.brain in _VALID_BRAINS else "",
        persona=req.persona if req.persona in PERSONA_DIRECTIVES else "casual",
        thread_id=req.thread_id or "default",
    )
    return {
        "ok": True,
        "reply": result["body"],
        "brain": req.brain if req.brain in _VALID_BRAINS else STATE.active_brain,
        "selected_skills": [s["tool"] for s in result.get("steps", [])],
        "tool_trace": [s["detail"] for s in result.get("steps", [])],
        **result,
    }


@app.get("/health")
def health():
    return {
        "status": "online",
        "cloud_agent": True,
        "nim_ready": bool(get_nim_api_key()),
        "nim_base_url": NIM_BASE_URL,
        "infisical_protected": INFISICAL_ACTIVE,
        "active_brain": STATE.active_brain,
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
        "security_summary": run_security_audit("BACKEND")
        if STATE.permissions.get("workspace_read", False)
        else {"ok": False, "error": "Workspace read permission is disabled."},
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
    return {"ok": True, **get_token_stats()}


@app.get("/api/nim/models")
async def list_nim_models(
):
    key = get_nim_api_key()
    live = await STATE.nim.list_models(key) if key else []
    return {
        "ok": True,
        "base_url": NIM_BASE_URL,
        "role_chains": {
            role: get_role_model_chain(role)
            for role in ("astra", "nano", "fable", "ultra", "critic")
        },
        "available_count": len(live),
        "available_models": live[:50],
    }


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
    audio = await synthesize_speech_mp3(
        req.text,
        voice=req.voice,
        rate=rate if req.rate == "+4%" else req.rate,
        pitch=pitch if req.pitch == "+2Hz" else req.pitch,
    )
    if not audio:
        return Response(status_code=503, content=b"")
    return Response(content=audio, media_type="audio/mpeg")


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
    if STATE.kill_switch and req.action.lower().strip() != "telemetry":
        return {"ok": False, "spoken": "Actions are currently paused."}
    if req.action.lower().strip() == "telemetry":
        if not STATE.permissions.get("system_telemetry", False):
            return {"ok": False, "error": "System telemetry permission is disabled."}
        return execute_allowlisted_device_action(req.action, req.target)
    if not STATE.permissions.get("device_control", False):
        return {"ok": False, "error": "Device control permission is disabled."}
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
            return {"ok": False, "error": "System telemetry permission is disabled.", "items": []}
        tel = get_system_telemetry()
        return {
            "ok": True,
            "kind": "diagnostics",
            "title": "System Overview",
            "subtitle": tel["os"],
            "body": (
                f"{name + ', e' if name else 'E'}verything is running smoothly — CPU is at {tel['cpu_percent']}%, "
                f"memory is {tel['ram_used_gb']} of {tel['ram_total_gb']} GB ({tel['ram_percent']}%), "
                f"and storage is at {tel['disk_percent']}%."
            ),
            "items": [],
            "highlights": [],
            "mode": "astra",
        }
    if not STATE.permissions.get("web_search", False):
        return {"ok": False, "error": "Web search permission is disabled.", "items": []}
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


@app.websocket("/ws/ultron")
async def ultron_ws(websocket: WebSocket):
    origin = websocket.headers.get("origin")
    if origin and origin not in ALLOWED_ORIGINS:
        await websocket.close(code=1008)
        return
    await websocket.accept()

    async def push_progress(phase: str, _status_text: str) -> None:
        await websocket.send_json({"phase": phase, "statusText": "Thinking..."})

    try:
        while True:
            raw = await websocket.receive_text()
            data = json.loads(raw)
            prompt = data.get("prompt", "")
            project_memory = data.get("projectMemory", [])
            user_name = data.get("userName", "")
            history = data.get("history", [])
            mode_override = data.get("modeOverride", "")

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
                on_progress=push_progress,
            )
            await websocket.send_json({"phase": "results", "result": result})
    except WebSocketDisconnect:
        pass

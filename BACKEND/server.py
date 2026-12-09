import asyncio
import json
import os
from datetime import datetime
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, Header, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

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

load_dotenv()

app = FastAPI(title="MIRAI Cloud Core", version="4.0.0")
_DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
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
    allow_headers=["Content-Type", "Authorization", "X-Nvidia-Key"],
)

INFISICAL_ACTIVE = bool(os.getenv("INFISICAL_PROJECT_ID") or os.getenv("INFISICAL_TOKEN"))
NVIDIA_API_KEY = get_nim_api_key()
NIM_BASE_URL = get_nim_base_url()

STATE = MiraiStateStore()
_VALID_BRAINS = {"normal", "ultra", "backup_free", "uncensored"}


class DeviceActionRequest(BaseModel):
    action: str
    target: str = ""


class BrainSwitchRequest(BaseModel):
    brain: str


class KillSwitchRequest(BaseModel):
    engaged: bool


class PermissionsUpdateRequest(BaseModel):
    permissions: dict[str, bool] = {}
    grant_all: bool = False


class ConfirmRequest(BaseModel):
    token: str
    approve: bool = False


class TtsRequest(BaseModel):
    text: str
    voice: Optional[str] = None
    persona: str = "casual"
    rate: str = "+4%"
    pitch: str = "+2Hz"


class CloudAgentRequest(BaseModel):
    prompt: str = ""
    message: str = ""
    user_name: str = ""
    project_memory: list[str] = []
    history: list[dict] = []
    brain: str = ""
    persona: str = "casual"
    mode_override: str = ""
    thread_id: str = "default"


_PERSONA_TTS_PROSODY = {
    "casual": ("+4%", "+2Hz"),
    "kawaii": ("+9%", "+8Hz"),
    "sarcastic": ("-2%", "-3Hz"),
    "logical": ("+2%", "+0Hz"),
    "professional": ("+2%", "+1Hz"),
}


async def _handle_agent_request(req: CloudAgentRequest, x_nvidia_key: str) -> dict:
    raw_prompt = (req.prompt or req.message or "").strip()
    if not raw_prompt:
        return {"ok": False, "reply": "I'm listening."}

    result = await run_mirai_intelligence(
        raw_prompt=raw_prompt,
        state=STATE,
        user_name=req.user_name,
        project_memory=req.project_memory,
        history=req.history,
        override_api_key=x_nvidia_key,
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
        "nim_ready": bool(get_nim_api_key(NVIDIA_API_KEY)),
        "nim_base_url": NIM_BASE_URL,
        "infisical_protected": INFISICAL_ACTIVE,
        "active_brain": STATE.active_brain,
        "kill_switch": STATE.kill_switch,
        "memory_entries": STATE.memory.count_memories(),
        "skills_count": len(INSTALLED_SKILLS_CATALOG),
        "personas": list(PERSONA_DIRECTIVES.keys()),
        "engine": "mirai-nim-moa-v4",
        "telemetry": get_system_telemetry(nonblocking=True),
    }


@app.get("/api/skills")
def list_skills():
    return {
        "ok": True,
        "count": len(INSTALLED_SKILLS_CATALOG),
        "skills": INSTALLED_SKILLS_CATALOG,
        "security_summary": run_security_audit("BACKEND"),
    }


@app.get("/api/tokens")
def token_optimization_stats():
    return {"ok": True, **get_token_stats()}


@app.get("/api/nim/models")
async def list_nim_models(
    x_nvidia_key: Optional[str] = Header(default="", alias="X-Nvidia-Key"),
):
    key = get_nim_api_key(x_nvidia_key or NVIDIA_API_KEY)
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
    return execute_allowlisted_device_action(req.action, req.target)


@app.post("/api/agent")
async def api_agent(
    req: CloudAgentRequest,
    x_nvidia_key: Optional[str] = Header(default="", alias="X-Nvidia-Key"),
):
    return await _handle_agent_request(req, x_nvidia_key or "")


@app.post("/chat")
async def cloud_chat_compat(
    req: CloudAgentRequest,
    x_nvidia_key: Optional[str] = Header(default="", alias="X-Nvidia-Key"),
):
    return await _handle_agent_request(req, x_nvidia_key or "")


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

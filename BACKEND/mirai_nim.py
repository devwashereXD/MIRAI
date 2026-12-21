"""Unified Single-API NVIDIA NIM Gateway.

Routes every MIRAI cognitive role (Astra fast chat, Fable planner/executor,
Ultra deep reasoning, Nano quick classification, and Adversarial Critic) through
one OpenAI-compatible NVIDIA NIM endpoint (https://integrate.api.nvidia.com/v1).
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
import time
from collections.abc import AsyncGenerator
from pathlib import Path
from typing import Any, Optional

import httpx
from cachetools import TTLCache

from mirai_token_optimizer import count_tokens, optimize_messages

try:
    import orjson as _orjson
except Exception:
    _orjson = None

DEFAULT_NIM_BASE_URL = "https://integrate.api.nvidia.com/v1"


def get_nim_base_url() -> str:
    raw = os.getenv("NVIDIA_NIM_BASE_URL", DEFAULT_NIM_BASE_URL).strip().rstrip("/")
    return raw or DEFAULT_NIM_BASE_URL


def get_nim_api_key() -> str:
    return (
        os.getenv("NVIDIA_API_KEY", "")
        or os.getenv("NVIDIA_NIM_API_KEY", "")
    ).strip()


# ── Provider health hooks (server.py registers LED updates here) ─────────────
PROVIDER_HEALTH_HOOKS: list = []


def report_provider_result(provider: str, status_code: int) -> None:
    for hook in list(PROVIDER_HEALTH_HOOKS):
        try:
            hook(provider, status_code)
        except Exception:
            pass


# ── Zero-cost allowlists (env-configurable; NEVER infer "free" by listing) ───
# Bootstrap defaults verified live 2026-12-20 against each provider's /models.
NVIDIA_FREE_ALLOWLIST_DEFAULT = [
    "google/gemma-3-12b-it",
    "qwen/qwen4-35b-a3b",
    "moonshotai/kimi-k3.1-pro",
    "nvidia/nemotron-3.5-lightning-30b-a3b",
    "nvidia/nemotron-3.5-bolt-e4b",
    "nvidia/nemotron-3.5-super-vl-120b-a12b",
]
GEMINI_FREE_CHAT_ALLOWLIST_DEFAULT = [
    "gemma-4-31b-it",
    "gemma-4-26b-a4b-it",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-flash-latest",
    "gemini-flash-lite-latest",
]


def _env_csv(name: str) -> Optional[list[str]]:
    raw = os.getenv(name, "").strip()
    if not raw:
        return None
    return [part.strip() for part in raw.split(",") if part.strip()]


def nvidia_free_allowlist() -> list[str]:
    return _env_csv("NVIDIA_FREE_MODELS_ALLOWLIST") or list(NVIDIA_FREE_ALLOWLIST_DEFAULT)


def gemini_free_chat_allowlist() -> list[str]:
    return _env_csv("GEMINI_FREE_CHAT_ALLOWLIST") or list(GEMINI_FREE_CHAT_ALLOWLIST_DEFAULT)


_SAFE_MODEL_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$")
_RANKING_FILE = Path(__file__).resolve().parent / "nim_eval_ranking.json"

_CODE_TASK_RE = re.compile(
    r"```|traceback|syntaxerror|typeerror|exception|\b(python|javascript|typescript|react|jsx|tsx|sql|regex|dockerfile|fastapi|uvicorn|css|html|bash|powershell|refactor|debug|stack trace|unit test|endpoint|algorithm|function)\b",
    re.I,
)
_REASONING_TASK_RE = re.compile(
    r"\b(compare|trade-?off|architecture|step[- ]by[- ]step|prove|analyz[es]|design|system design|strategy|pros and cons|why does|root cause|optimize|critique|edge case)\b",
    re.I,
)
_MATH_LOGIC_RE = re.compile(
    r"\b(probability|percent|percentage|equation|derivative|integral|compound interest|ratio|convert|days between|how many days|puzzle|solve|calculate|estimate)\b",
    re.I,
)


def classify_prompt_task(prompt: str) -> dict[str, Any]:
    """Classify prompt complexity locally (0 extra LLM tokens) to pick role & critic check."""
    text = str(prompt or "").strip()
    if not text:
        return {"task": "chat", "recommended_role": "astra", "needs_critic": False}
    if _CODE_TASK_RE.search(text):
        return {"task": "code", "recommended_role": "fable", "needs_critic": True}
    if _MATH_LOGIC_RE.search(text):
        return {"task": "math_logic", "recommended_role": "fable", "needs_critic": True}
    if _REASONING_TASK_RE.search(text) or (len(text) >= 220 and "?" in text):
        return {"task": "reasoning", "recommended_role": "fable", "needs_critic": True}
    return {"task": "chat", "recommended_role": "astra", "needs_critic": False}


def _load_eval_ranking(role: str) -> list[str]:
    if not _RANKING_FILE.exists():
        return []
    try:
        data = json.loads(_RANKING_FILE.read_text(encoding="utf-8"))
        ranked = (data.get("roles") or {}).get(role) or []
        return [str(m) for m in ranked if isinstance(m, str) and _SAFE_MODEL_ID_RE.match(m)]
    except Exception:
        return []


def get_role_model_chain(role: str) -> list[str]:
    """Return ordered NIM model candidates per specialist role, ranked by live benchmarks."""
    chains: dict[str, tuple[str, list[str]]] = {
        "astra": (
            "MIRAI_NIM_ASTRA_MODEL",
            [
                "google/gemma-3-12b-it",
                "qwen/qwen4-35b-a3b",
                "moonshotai/kimi-k3.1-pro",
                "nvidia/nemotron-3.5-lightning-30b-a3b",
                "nvidia/nemotron-3.5-bolt-e4b",
                "deepseek-ai/deepseek-v4-flash",
            ],
        ),
        "nano": (
            "MIRAI_NIM_NANO_MODEL",
            [
                "google/gemma-3-12b-it",
                "qwen/qwen4-35b-a3b",
                "nvidia/nemotron-3.5-bolt-e4b",
                "nvidia/nvidia-nemotron-nano-9b-v2",
            ],
        ),
        "fable": (
            "MIRAI_NIM_FABLE_MODEL",
            [
                "moonshotai/kimi-k3.1-pro",
                "qwen/qwen4-35b-a3b",
                "nvidia/nemotron-3.5-lightning-30b-a3b",
                "google/gemma-3-12b-it",
                "deepseek-ai/deepseek-v4-pro",
            ],
        ),
        "ultra": (
            "MIRAI_NIM_ULTRA_MODEL",
            [
                "moonshotai/kimi-k3.1-pro",
                "qwen/qwen4-35b-a3b",
                "nvidia/nemotron-3.5-lightning-30b-a3b",
                "nvidia/nemotron-3.5-super-vl-120b-a12b",
                "deepseek-ai/deepseek-v4-pro",
            ],
        ),
        "critic": (
            "MIRAI_NIM_CRITIC_MODEL",
            [
                "qwen/qwen4-35b-a3b",
                "moonshotai/kimi-k3.1-pro",
                "google/gemma-3-12b-it",
                "nvidia/llama-3.3-nemotron-super-49b-v1.5",
            ],
        ),
    }
    env_key, defaults = chains.get(role, chains["fable"])
    eval_ranked = _load_eval_ranking(role)
    custom = os.getenv(env_key, "").strip()
    ordered = ([custom] if custom else []) + eval_ranked + defaults
    return list(dict.fromkeys(m for m in ordered if m))


def clean_model_output(text: str) -> str:
    """Strip internal <think> scratchpad tags and tidy inline LaTeX math for plain display."""
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", text or "", flags=re.I)
    cleaned = cleaned.replace("\\times", "×").replace("\\div", "÷").replace("\\cdot", "·").replace("\\pm", "±")
    cleaned = re.sub(r"\$([^$\n]{1,64})\$", lambda m: m.group(1).strip(), cleaned)
    return cleaned.strip()


class NvidiaNimGateway:
    """Async OpenAI-compatible NVIDIA NIM client with automatic model fallback."""

    _MANUAL_PROVIDERS = ("nvidia", "openrouter", "gemini", "auto", "omniroute")
    _PROVIDER_KEY_ENVS = {
        "nvidia": ("NVIDIA_API_KEY", "NVIDIA_NIM_API_KEY"),
        "openrouter": ("OPENROUTER_API_KEY",),
        "gemini": ("GEMINI_API_KEY",),
        "omniroute": ("OMNIROUTE_API_KEY",),
    }

    def __init__(self, base_url: Optional[str] = None) -> None:
        self.base_url = (base_url or get_nim_base_url()).rstrip("/")
        self._preferred_role_model: dict[str, str] = {}
        self._manual_model: str = ""
        self._manual_provider: str = "nvidia"
        self._model_failures: dict[str, int] = {}
        self._http_client: Optional[httpx.AsyncClient] = None
        self._http_loop_id: Optional[int] = None
        self._response_cache: TTLCache = TTLCache(maxsize=128, ttl=300)
        self._cache_hits: int = 0
        self._cache_tokens_saved: int = 0
        self._discovery_cache: dict[str, Any] = {"at": 0.0, "nvidia": [], "gemini": [], "openrouter_free": [], "ctx": {}}
        self._last_stream_meta: dict[str, Any] = {}

    def _get_client(self) -> httpx.AsyncClient:
        loop_id = id(asyncio.get_running_loop())
        if self._http_client is None or self._http_client.is_closed or self._http_loop_id != loop_id:
            self._http_client = httpx.AsyncClient(
                limits=httpx.Limits(max_connections=20, max_keepalive_connections=10, keepalive_expiry=60.0),
                timeout=30.0,
            )
            self._http_loop_id = loop_id
        return self._http_client

    def get_perf_stats(self) -> dict[str, Any]:
        return {
            "pooled_http": True,
            "orjson_active": _orjson is not None,
            "cache_entries": len(self._response_cache),
            "cache_hits": self._cache_hits,
            "cache_tokens_saved": self._cache_tokens_saved,
        }

    def _cache_key(self, role: str, model_hint: str, messages: list[dict[str, Any]], max_tokens: int) -> str:
        raw = json.dumps({"r": role, "m": model_hint, "msg": messages, "mt": max_tokens}, sort_keys=True, ensure_ascii=False)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]

    def set_manual_model(self, model_id: str, provider: str = "nvidia") -> str:
        clean = (model_id or "").strip()
        prov = (provider or "nvidia").strip().lower()
        if prov not in self._MANUAL_PROVIDERS:
            raise ValueError("Invalid provider.")
        if not clean:
            self._manual_model = ""
            self._manual_provider = "nvidia"
            return ""
        if prov == "auto" and clean != "auto:free":
            raise ValueError("Auto mode requires model 'auto:free'.")
        if not _SAFE_MODEL_ID_RE.match(clean):
            raise ValueError("Invalid model identifier.")
        self._manual_model = clean
        self._manual_provider = prov
        return clean

    def get_manual_model(self) -> str:
        return self._manual_model

    def get_manual_provider(self) -> str:
        return self._manual_provider or "nvidia"

    def _provider_base(self, provider: str) -> str:
        if provider == "openrouter":
            return (
                os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").strip().rstrip("/")
                or "https://openrouter.ai/api/v1"
            )
        if provider == "gemini":
            return "https://generativelanguage.googleapis.com/v1beta/openai"
        if provider == "omniroute":
            return (
                os.getenv("OMNIROUTE_BASE_URL", "http://127.0.0.1:20128/v1").strip().rstrip("/")
                or "http://127.0.0.1:20128/v1"
            )
        return self.base_url

    def _provider_key(self, provider: str) -> str:
        for env_name in self._PROVIDER_KEY_ENVS.get(provider, ()):
            value = os.getenv(env_name, "").strip()
            if value:
                return value
        return ""

    def _active_route(self) -> tuple[str, str]:
        """(base_url, api_key) for an explicit non-NVIDIA manual selection."""
        if not self._manual_model or self._manual_provider in ("nvidia", "auto"):
            return "", ""
        prov = self._manual_provider
        return self._provider_base(prov), self._provider_key(prov)

    def _omniroute_fallback_enabled(self) -> bool:
        try:
            import sqlite3

            db_path = Path(__file__).resolve().parent / "mirai.db"
            if not db_path.exists():
                return False
            conn = sqlite3.connect(str(db_path), timeout=5.0)
            try:
                row = conn.execute(
                    "SELECT value FROM settings WHERE key = 'feature.omniroute_fallback'"
                ).fetchone()
                return bool(row and str(row[0]).strip().lower() == "true")
            finally:
                conn.close()
        except Exception:
            return False

    def _is_auto_free(self) -> bool:
        return self._manual_provider == "auto" and self._manual_model == "auto:free"

    @staticmethod
    def _zero_price(value) -> bool:
        try:
            return float(value) == 0.0
        except (TypeError, ValueError):
            return str(value).strip() in {"0", "0.0", ""}

    @staticmethod
    def openrouter_free_chat_models(data: list) -> list[str]:
        """Zero-priced, text-output OpenRouter models only (music/audio-out excluded)."""
        out: list[str] = []
        for item in data or []:
            if not isinstance(item, dict) or not item.get("id"):
                continue
            pricing = item.get("pricing") or {}
            if not (NvidiaNimGateway._zero_price(pricing.get("prompt")) and NvidiaNimGateway._zero_price(pricing.get("completion"))):
                continue
            modality = str((item.get("architecture") or {}).get("modality") or "")
            output = modality.split("->")[-1] if "->" in modality else modality
            if "audio" in output:
                continue
            out.append(str(item["id"]))
        return out

    async def _discover_free(self) -> dict[str, Any]:
        """Cached (10 min) zero-cost candidates per provider. Never returns keys."""
        import time as _time

        cache = self._discovery_cache
        if cache["at"] > 0 and _time.monotonic() - cache["at"] < 600:
            return cache
        if getattr(self, "_discovering", False):
            return cache  # stampede guard: serve stale while a refresh runs
        self._discovering = True
        nvidia_free: list[str] = []
        gemini_free: list[str] = []
        or_free: list[str] = []
        ctx: dict[str, int] = {}
        n_key = get_nim_api_key()
        if n_key:
            live = await self.list_models(n_key)
            allow = set(nvidia_free_allowlist())
            nvidia_free = [m for m in live if m in allow]
        g_key = self._provider_key("gemini")
        if g_key:
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    res = await client.get(
                        "https://generativelanguage.googleapis.com/v1beta/openai/models",
                        headers={"Authorization": f"Bearer {g_key}", "Accept": "application/json"},
                    )
                    if res.status_code == 200:
                        allow_g = set(gemini_free_chat_allowlist())
                        for item in res.json().get("data") or []:
                            mid = str((item or {}).get("id") or "").removeprefix("models/")
                            if mid in allow_g:
                                gemini_free.append(mid)
            except Exception:
                gemini_free = []
        omni_models: list[str] = []
        omni_key = self._provider_key("omniroute")
        if omni_key:
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    res = await client.get(
                        f"{self._provider_base('omniroute')}/models",
                        headers={"Authorization": f"Bearer {omni_key}", "Accept": "application/json"},
                    )
                    if res.status_code == 200:
                        for item in res.json().get("data") or []:
                            if not isinstance(item, dict) or not item.get("id"):
                                continue
                            pricing = item.get("pricing") or {}
                            if not (self._zero_price(pricing.get("prompt")) and self._zero_price(pricing.get("completion"))):
                                continue
                            low = str(item["id"]).lower()
                            if any(s in low for s in ("lyria", "tts", "transcri", "image-gen")):
                                continue
                            omni_models.append(str(item["id"]))
                            if len(omni_models) >= 10:
                                break
            except Exception:
                omni_models = []
        or_key = self._provider_key("openrouter")
        or_base = self._provider_base("openrouter")
        try:
            headers = {"Accept": "application/json"}
            if or_key:
                headers["Authorization"] = f"Bearer {or_key}"
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(f"{or_base}/models", headers=headers)
                if res.status_code == 200:
                    data = res.json().get("data") or []
                    or_free = self.openrouter_free_chat_models(data)
                    for item in data:
                        if isinstance(item, dict) and item.get("id") and item.get("context_length"):
                            ctx[str(item["id"])] = int(item["context_length"])
        except Exception:
            or_free = []
        cache.update({"at": _time.monotonic(), "nvidia": nvidia_free, "gemini": gemini_free, "openrouter_free": or_free, "omniroute_free": omni_models, "ctx": ctx})
        self._discovering = False
        return cache

    def _auto_attempts(self, discovered: dict[str, Any]) -> list[tuple[str, str, str, str]]:
        """Ordered (provider, base_url, api_key, model) zero-cost attempts."""
        attempts: list[tuple[str, str, str, str]] = []
        n_key = self._provider_key("nvidia")
        if n_key:
            for m in (discovered.get("nvidia") or [])[:3]:
                attempts.append(("nvidia", self.base_url, n_key, m))
        g_key = self._provider_key("gemini")
        if g_key:
            for m in (discovered.get("gemini") or [])[:2]:
                attempts.append(("gemini", self._provider_base("gemini"), g_key, m))
        or_key = self._provider_key("openrouter")
        if or_key:
            attempts.append(("openrouter", self._provider_base("openrouter"), or_key, "openrouter/free"))
        omni_key = self._provider_key("omniroute")
        if omni_key and self._omniroute_fallback_enabled():
            for m in (discovered.get("omniroute_free") or [])[:2]:
                attempts.append(("omniroute", self._provider_base("omniroute"), omni_key, m))
        return attempts

    def _candidate_models(self, role: str) -> list[str]:
        candidates = get_role_model_chain(role)
        cached = self._preferred_role_model.get(role)
        if cached and cached in candidates:
            candidates = [cached, *[m for m in candidates if m != cached]]
        # Demote models with repeated timeouts/failures in Auto mode
        healthy = [m for m in candidates if self._model_failures.get(m, 0) < 2]
        degraded = [m for m in candidates if self._model_failures.get(m, 0) >= 2]
        ordered = [*healthy, *degraded]
        if self._manual_model:
            return [self._manual_model, *[m for m in ordered if m != self._manual_model]]
        return ordered

    async def list_models(self, api_key: str) -> list[str]:
        if not api_key:
            return []
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(
                    f"{self.base_url}/models",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Accept": "application/json",
                    },
                )
                if res.status_code != 200:
                    return []
                data = res.json().get("data") or []
                return [str(item["id"]) for item in data if isinstance(item, dict) and item.get("id")]
        except Exception:
            return []

    async def _chat_completion_auto(
        self,
        *,
        role: str,
        messages: list[dict[str, Any]],
        tools: Optional[list[dict[str, Any]]] = None,
        temperature: float = 0.4,
        max_tokens: int = 2048,
        timeout_s: float = 30.0,
    ) -> Optional[dict[str, Any]]:
        """auto:free — NVIDIA Free → Gemini Free → openrouter/free (allow_fallbacks:false).

        Every candidate is allowlist-verified or explicit-$0; nothing paid or
        unknown-pricing is ever attempted. Reports provider health per attempt.
        """
        discovered = await self._discover_free()
        attempts = self._auto_attempts(discovered)
        if not attempts:
            return None
        optimized_messages, token_meta = optimize_messages(messages)
        client = self._get_client()
        failover_from: Optional[str] = None
        # ctx-aware budgeting happens per-attempt via discovery cache in stream/completion paths
        _t_start = time.monotonic()
        for provider, base, key, model_id in attempts:
            payload: dict[str, Any] = {
                "model": model_id,
                "messages": optimized_messages,
                "temperature": temperature,
                "top_p": 0.9,
                "max_tokens": max_tokens,
                "stream": False,
            }
            if tools:
                payload["tools"] = tools
                payload["tool_choice"] = "auto"
            if provider == "openrouter":
                payload["allow_fallbacks"] = False
            try:
                _timeout = (
                    httpx.Timeout(connect=1.5, read=timeout_s, write=10.0, pool=5.0)
                    if provider == "omniroute"
                    else timeout_s
                )
                res = await client.post(
                    f"{base}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {key}",
                        "Content-Type": "application/json",
                        "Accept": "application/json",
                    },
                    json=payload,
                    timeout=_timeout,
                )
            except Exception:
                report_provider_result(provider, 0)
                failover_from = failover_from or provider
                continue
            report_provider_result(provider, res.status_code)
            if res.status_code != 200:
                failover_from = failover_from or provider
                continue
            data = _orjson.loads(res.content) if _orjson is not None else res.json()
            choice = (data.get("choices") or [{}])[0]
            msg = choice.get("message") or {}
            actual_model = str(data.get("model") or model_id)
            self._preferred_role_model[role] = actual_model
            return {
                "model": actual_model,
                "content": clean_model_output(msg.get("content") or ""),
                "tool_calls": msg.get("tool_calls") or [],
                "raw_message": msg,
                "usage": data.get("usage") or {},
                "token_optimization": token_meta,
                "provider_used": provider,
                "failover_from": failover_from,
                "latency_ms": int((time.monotonic() - _t_start) * 1000),
                "context_window": (discovered.get("ctx") or {}).get(model_id),
            }
        return None

    async def chat_completion(
        self,
        *,
        api_key: str,
        role: str,
        messages: list[dict[str, Any]],
        tools: Optional[list[dict[str, Any]]] = None,
        temperature: float = 0.4,
        max_tokens: int = 2048,
        timeout_s: float = 30.0,
    ) -> Optional[dict[str, Any]]:
        """Execute a chat completion, falling back across the role's models.

        An explicit manual selection on another provider (OpenRouter/Gemini)
        routes that single model to its own OpenAI-compatible endpoint with
        its server-side env key; Auto/NVIDIA behavior is unchanged.
        """
        if self._is_auto_free():
            return await self._chat_completion_auto(
                role=role, messages=messages, tools=tools,
                temperature=temperature, max_tokens=max_tokens, timeout_s=timeout_s,
            )
        route_base, route_key = self._active_route()
        eff_key = route_key or api_key
        if not eff_key:
            return None
        eff_base = route_base or self.base_url
        eff_provider = self._manual_provider if route_base else "nvidia"
        _t_start = time.monotonic()

        if self._manual_model and self._manual_provider != "nvidia":
            candidates = [self._manual_model]
        else:
            candidates = self._candidate_models(role)
        _ctx_hint = (self._discovery_cache.get("ctx") or {}).get(self._manual_model or (candidates[0] if candidates else ""))
        optimized_messages, token_meta = optimize_messages(messages, context_window=_ctx_hint)

        # Serve identical non-tool, low-temp requests straight from TTL cache (0 LLM tokens).
        use_cache = (not tools) and temperature <= 0.45 and len(optimized_messages) <= 6
        ckey = self._cache_key(role, f"{eff_base}::{candidates[0] if candidates else ''}", optimized_messages, max_tokens) if use_cache else ""
        if ckey and ckey in self._response_cache:
            cached = dict(self._response_cache[ckey])
            saved_est = int(token_meta.get("tokens_after") or 0) + count_tokens(str(cached.get("content") or ""))
            self._cache_hits += 1
            self._cache_tokens_saved += saved_est
            cached["cache_hit"] = True
            return cached

        headers = {
            "Authorization": f"Bearer {eff_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

        client = self._get_client()
        for model_id in candidates:
            payload: dict[str, Any] = {
                "model": model_id,
                "messages": optimized_messages,
                "temperature": temperature,
                "top_p": 0.9,
                "max_tokens": max_tokens,
                "stream": False,
            }
            if tools:
                payload["tools"] = tools
                payload["tool_choice"] = "auto"

            try:
                res = await client.post(
                    f"{eff_base}/chat/completions",
                    headers=headers,
                    json=payload,
                    timeout=timeout_s,
                )
            except Exception:
                self._model_failures[model_id] = self._model_failures.get(model_id, 0) + 1
                continue

            report_provider_result(eff_provider, res.status_code)
            if res.status_code in {401, 403}:
                return {"error": f"Model provider authentication rejected ({res.status_code})."}

            # Continue to the next documented model if this model rejects the request.
            if res.status_code in {400, 404, 422}:
                self._model_failures[model_id] = self._model_failures.get(model_id, 0) + 1
                continue

            if res.status_code != 200:
                self._model_failures[model_id] = self._model_failures.get(model_id, 0) + 1
                continue

            data = _orjson.loads(res.content) if _orjson is not None else res.json()
            choice = (data.get("choices") or [{}])[0]
            msg = choice.get("message") or {}
            self._model_failures.pop(model_id, None)
            self._preferred_role_model[role] = model_id
            result = {
                "model": model_id,
                "content": clean_model_output(msg.get("content") or ""),
                "tool_calls": msg.get("tool_calls") or [],
                "raw_message": msg,
                "usage": data.get("usage") or {},
                "token_optimization": token_meta,
                "provider_used": eff_provider,
                "failover_from": None,
                "latency_ms": int((time.monotonic() - _t_start) * 1000),
                "context_window": (self._discovery_cache.get("ctx") or {}).get(model_id),
            }
            if ckey and result["content"] and not result["tool_calls"]:
                self._response_cache[ckey] = dict(result)
            return result
        return None

    async def analyze_image(
        self,
        *,
        api_key: str,
        image_data_url: str,
        question: str = "Describe what you see briefly, including any people or main objects.",
        timeout_s: float = 25.0,
    ) -> dict[str, Any]:
        """Analyze an image: Gemini Free Vision → NVIDIA Free VL → OpenRouter :free Vision."""
        if not image_data_url.startswith("data:image/"):
            return {"ok": False, "error": "Expected a valid data:image/* payload."}
        discovered = await self._discover_free()
        attempts: list[tuple[str, str, str, str]] = []  # (provider, base, key, model)
        g_key = self._provider_key("gemini")
        if g_key:
            g_live = set(discovered.get("gemini") or [])
            for m in ("gemini-2.5-flash", "gemma-4-31b-it", "gemini-flash-latest"):
                if not g_live or m in g_live:
                    attempts.append(("gemini", self._provider_base("gemini"), g_key, m))
                    break
        n_key = self._provider_key("nvidia") or api_key
        if n_key:
            for m in (
                "nvidia/nemotron-3.5-super-vl-120b-a12b",
                "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
            ):
                attempts.append(("nvidia", self.base_url, n_key, m))
        or_key = self._provider_key("openrouter")
        if or_key:
            or_vision = [
                m for m in (discovered.get("openrouter_free") or [])
                if any(k in m for k in ("super-vl", "nano-omni", "gemma-4"))
            ][:2] or ["openrouter/free"]
            for m in or_vision:
                attempts.append(("openrouter", self._provider_base("openrouter"), or_key, m))
        if not attempts:
            return {"ok": False, "error": "No vision API key configured on backend."}
        messages = [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": question.strip()[:400]},
                    {"type": "image_url", "image_url": {"url": image_data_url}},
                ],
            }
        ]
        client = self._get_client()
        last_err = "Vision model unavailable right now."
        for provider, base, key, model_id in attempts:
            payload: dict[str, Any] = {
                "model": model_id,
                "messages": messages,
                "temperature": 0.2,
                "max_tokens": 360,
                "stream": False,
            }
            if provider == "openrouter":
                payload["allow_fallbacks"] = False
            try:
                res = await client.post(
                    f"{base}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {key}",
                        "Content-Type": "application/json",
                        "Accept": "application/json",
                    },
                    json=payload,
                    timeout=timeout_s,
                )
            except Exception as exc:
                report_provider_result(provider, 0)
                last_err = f"{model_id} request failed: {type(exc).__name__}"
                continue
            report_provider_result(provider, res.status_code)
            if res.status_code == 200:
                data = _orjson.loads(res.content) if _orjson is not None else res.json()
                txt = clean_model_output((((data.get("choices") or [{}])[0].get("message") or {}).get("content")) or "")
                if txt:
                    return {"ok": True, "model": str(data.get("model") or model_id), "provider_used": provider, "description": txt}
            elif res.status_code == 503 and provider == "nvidia":
                last_err = "Vision safety screening on NVIDIA NIM is temporarily unavailable (503). Local face/person reticle is still active."
            else:
                last_err = f"Vision API returned HTTP {res.status_code}."
        return {"ok": False, "error": last_err}

    async def chat_completion_stream(
        self,
        *,
        api_key: str,
        role: str,
        messages: list[dict[str, Any]],
        temperature: float = 0.35,
        max_tokens: int = 2048,
        timeout_s: float = 60.0,
    ) -> AsyncGenerator[str, None]:
        """Yield content deltas from a NIM SSE stream. Tools are not supported here."""
        _t0 = time.monotonic()
        if self._is_auto_free():
            attempts = self._auto_attempts(await self._discover_free())
        else:
            route_base, route_key = self._active_route()
            eff_key = route_key or api_key
            if not eff_key:
                return
            eff_base = route_base or self.base_url
            eff_provider = self._manual_provider if route_base else "nvidia"
            if self._manual_model and self._manual_provider != "nvidia":
                cand = [self._manual_model]
            else:
                cand = self._candidate_models(role)
            attempts = [(eff_provider, eff_base, eff_key, m) for m in cand]
        if not attempts:
            return
        _ctx_hint = (self._discovery_cache.get("ctx") or {}).get(self._manual_model or "")
        optimized_messages, _token_meta = optimize_messages(messages, context_window=_ctx_hint)
        failover_from: Optional[str] = None
        async with httpx.AsyncClient(timeout=timeout_s) as client:
            for provider, base, key, model_id in attempts:
                payload: dict[str, Any] = {
                    "model": model_id,
                    "messages": optimized_messages,
                    "temperature": temperature,
                    "top_p": 0.9,
                    "max_tokens": max_tokens,
                    "stream": True,
                }
                if provider == "openrouter":
                    payload["allow_fallbacks"] = False
                headers = {
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                    "Accept": "text/event-stream",
                }
                try:
                    async with client.stream(
                        "POST", f"{base}/chat/completions", headers=headers, json=payload
                    ) as res:
                        report_provider_result(provider, res.status_code)
                        if res.status_code != 200:
                            failover_from = failover_from or provider
                            continue
                        self._preferred_role_model[role] = model_id
                        self._last_stream_meta = {
                            "provider_used": provider,
                            "model": model_id,
                            "failover_from": failover_from,
                            "latency_ms": int((time.monotonic() - _t0) * 1000),
                        }
                        async for line in res.aiter_lines():
                            if not line.startswith("data:"):
                                continue
                            data = line[5:].strip()
                            if data == "[DONE]":
                                break
                            try:
                                chunk = json.loads(data)
                            except Exception:
                                continue
                            choices = chunk.get("choices") or []
                            if not choices:
                                continue
                            delta = (choices[0].get("delta") or {}).get("content") or ""
                            if delta:
                                yield delta
                        return
                except Exception:
                    continue

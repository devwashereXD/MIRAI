"""Unified Single-API NVIDIA NIM Gateway.

Routes every MIRAI cognitive role (Astra fast chat, Fable planner/executor,
Ultra deep reasoning, Nano quick classification, and Adversarial Critic) through
one OpenAI-compatible NVIDIA NIM endpoint (https://integrate.api.nvidia.com/v1).
"""

from __future__ import annotations

import os
import re
from typing import Any, Optional

import httpx

from mirai_token_optimizer import optimize_messages

DEFAULT_NIM_BASE_URL = "https://integrate.api.nvidia.com/v1"


def get_nim_base_url() -> str:
    raw = os.getenv("NVIDIA_NIM_BASE_URL", DEFAULT_NIM_BASE_URL).strip().rstrip("/")
    return raw or DEFAULT_NIM_BASE_URL


def get_nim_api_key(override_key: str = "") -> str:
    return (
        override_key
        or os.getenv("NVIDIA_API_KEY", "")
        or os.getenv("NVIDIA_NIM_API_KEY", "")
    ).strip()


def get_role_model_chain(role: str) -> list[str]:
    """Return ordered NIM model candidates per specialist role, honoring env overrides."""
    chains: dict[str, tuple[str, list[str]]] = {
        "astra": (
            "MIRAI_NIM_ASTRA_MODEL",
            [
                "deepseek-ai/deepseek-v4-flash",
                "deepseek-ai/deepseek-v3.2",
                "nvidia/llama-3.1-nemotron-70b-instruct",
                "qwen/qwen2.5-7b-instruct",
            ],
        ),
        "nano": (
            "MIRAI_NIM_NANO_MODEL",
            [
                "nvidia/llama-3.1-nemotron-nano-8b-v1",
                "qwen/qwen2.5-7b-instruct",
                "deepseek-ai/deepseek-v4-flash",
            ],
        ),
        "fable": (
            "MIRAI_NIM_FABLE_MODEL",
            [
                "deepseek-ai/deepseek-v3.2",
                "nvidia/llama-3.3-nemotron-super-49b-v1.5",
                "deepseek-ai/deepseek-v4-pro-0813",
                "nvidia/llama-3.1-nemotron-70b-instruct",
            ],
        ),
        "ultra": (
            "MIRAI_NIM_ULTRA_MODEL",
            [
                "nvidia/llama-3.1-nemotron-ultra-253b-v1",
                "deepseek-ai/deepseek-v3.2",
                "nvidia/llama-3.3-nemotron-super-49b-v1.5",
            ],
        ),
        "critic": (
            "MIRAI_NIM_CRITIC_MODEL",
            [
                "nvidia/llama-3.3-nemotron-super-49b-v1.5",
                "deepseek-ai/deepseek-v3.2",
                "nvidia/llama-3.1-nemotron-70b-instruct",
            ],
        ),
    }
    env_key, defaults = chains.get(role, chains["fable"])
    custom = os.getenv(env_key, "").strip()
    ordered = [custom, *defaults] if custom else defaults
    return list(dict.fromkeys(m for m in ordered if m))


def clean_model_output(text: str) -> str:
    """Strip internal <think> scratchpad tags so user output remains crisp."""
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", text or "", flags=re.I)
    return cleaned.strip()


class NvidiaNimGateway:
    """Async OpenAI-compatible NVIDIA NIM client with automatic model fallback."""

    def __init__(self, base_url: Optional[str] = None) -> None:
        self.base_url = (base_url or get_nim_base_url()).rstrip("/")
        self._preferred_role_model: dict[str, str] = {}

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
        """Execute a NIM chat completion, falling back across the role's NIM models."""
        if not api_key:
            return None

        optimized_messages, token_meta = optimize_messages(messages)
        candidates = get_role_model_chain(role)
        cached = self._preferred_role_model.get(role)
        if cached and cached in candidates:
            candidates = [cached, *[m for m in candidates if m != cached]]

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

        async with httpx.AsyncClient(timeout=timeout_s) as client:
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
                        f"{self.base_url}/chat/completions",
                        headers=headers,
                        json=payload,
                    )
                except Exception:
                    continue

                if res.status_code in {401, 403}:
                    return {"error": f"NVIDIA NIM authentication rejected ({res.status_code})."}

                # Some NIM models reject `tools`; retry the next candidate or without tools if last
                if res.status_code in {400, 404, 422}:
                    if tools and model_id == candidates[-1]:
                        payload.pop("tools", None)
                        payload.pop("tool_choice", None)
                        try:
                            res = await client.post(
                                f"{self.base_url}/chat/completions",
                                headers=headers,
                                json=payload,
                            )
                        except Exception:
                            continue
                    else:
                        continue

                if res.status_code != 200:
                    continue

                data = res.json()
                choice = (data.get("choices") or [{}])[0]
                msg = choice.get("message") or {}
                self._preferred_role_model[role] = model_id
                return {
                    "model": model_id,
                    "content": clean_model_output(msg.get("content") or ""),
                    "tool_calls": msg.get("tool_calls") or [],
                    "raw_message": msg,
                    "usage": data.get("usage") or {},
                    "token_optimization": token_meta,
                }
        return None

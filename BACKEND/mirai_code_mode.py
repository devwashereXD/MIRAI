"""Cloudflare Code-Mode pattern (search + execute) for MIRAI tool calling.

Instead of sending every full tool JSON schema on every LLM request, Code Mode
exposes two compact primitives:
  - mirai_search(query): lazily discover matching tool signatures
  - mirai_execute(tool, args, batch): execute one tool or chain a small batch
This dramatically cuts prompt token overhead while keeping every permission check.
"""

from __future__ import annotations

import json
import re
from typing import Any

from mirai_token_optimizer import count_tokens

CODE_MODE_TOOL_SCHEMAS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "mirai_search",
            "description": "Search available MIRAI tools lazily and return compact matching signatures.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Keyword(s), e.g. 'math', 'obsidian', 'unit', 'web'."},
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "mirai_execute",
            "description": "Run one MIRAI tool or a short chained batch (max 5 calls) and return compact results.",
            "parameters": {
                "type": "object",
                "properties": {
                    "tool": {"type": "string", "description": "Exact tool name from mirai_search."},
                    "args": {"type": "object", "description": "Tool arguments object."},
                    "batch": {
                        "type": "array",
                        "description": "Optional list of {tool, args} objects to execute together (max 5).",
                        "items": {"type": "object"},
                    },
                },
            },
        },
    },
]

_CM_STATS: dict[str, int] = {
    "turns": 0,
    "full_schema_tokens": 0,
    "code_mode_tokens": 0,
    "tokens_saved": 0,
}


def search_tool_catalog(schemas: list[dict[str, Any]], query: str, limit: int = 5) -> list[dict[str, Any]]:
    """Return compact matching tool signatures from the full catalog."""
    terms = re.findall(r"[a-zA-Z0-9_]{2,}", (query or "").lower())
    scored: list[tuple[int, dict[str, Any]]] = []
    for item in schemas:
        fn = item.get("function") or {}
        name = str(fn.get("name") or "")
        desc = str(fn.get("description") or "")
        props = list(((fn.get("parameters") or {}).get("properties") or {}).keys())
        hay = f"{name} {desc} {' '.join(props)}".lower()
        score = sum(2 if t in name.lower() else 1 for t in terms if t in hay) if terms else 1
        if score > 0:
            scored.append(
                (
                    score,
                    {
                        "tool": name,
                        "args": props,
                        "summary": desc[:100],
                    },
                )
            )
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [sig for _, sig in scored[: max(1, min(8, limit))]]


def measure_code_mode_savings(full_schemas: list[dict[str, Any]]) -> dict[str, Any]:
    full_tok = count_tokens(json.dumps(full_schemas, separators=(",", ":")))
    cm_tok = count_tokens(json.dumps(CODE_MODE_TOOL_SCHEMAS, separators=(",", ":")))
    saved = max(0, full_tok - cm_tok)
    pct = round((saved / full_tok) * 100.0, 1) if full_tok else 0.0
    return {
        "full_schema_tokens": full_tok,
        "code_mode_tokens": cm_tok,
        "saved_per_turn": saved,
        "reduction_pct": pct,
    }


def record_code_mode_turn(full_schemas: list[dict[str, Any]]) -> dict[str, Any]:
    delta = measure_code_mode_savings(full_schemas)
    _CM_STATS["turns"] += 1
    _CM_STATS["full_schema_tokens"] += delta["full_schema_tokens"]
    _CM_STATS["code_mode_tokens"] += delta["code_mode_tokens"]
    _CM_STATS["tokens_saved"] += delta["saved_per_turn"]
    return delta


def get_code_mode_stats(full_schemas: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    preview = measure_code_mode_savings(full_schemas or [])
    return {
        "enabled": True,
        "primitives": ["mirai_search", "mirai_execute"],
        **preview,
        "session_turns": _CM_STATS["turns"],
        "session_tokens_saved": _CM_STATS["tokens_saved"],
    }

"""MIRAI Token Optimization Engine.

Combines OpenAI `tiktoken` BPE token budgeting, `bm25s` sparse lexical chunk
selection, and deterministic whitespace/boilerplate pruning to cut LLM token
overhead before dispatching requests to NVIDIA NIM.
"""

from __future__ import annotations

import os
import re
from typing import Any

try:
    import tiktoken

    _ENCODING = tiktoken.get_encoding("cl100k_base")
except Exception:
    _ENCODING = None

try:
    import bm25s
except Exception:
    bm25s = None


_STATS: dict[str, int] = {
    "requests_optimized": 0,
    "tokens_before": 0,
    "tokens_after": 0,
    "tokens_saved": 0,
    "history_compacted": 0,
    "summaries_created": 0,
}


def _extract_text_for_count(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, dict) and item.get("type") == "text":
                parts.append(str(item.get("text") or ""))
            elif isinstance(item, dict) and item.get("type") == "image_url":
                parts.append("[image]")
        return " ".join(parts)
    return str(content or "")


def count_tokens(text: str) -> int:
    """Count exact tokens using cl100k_base (falls back to 4-char heuristic)."""
    if not text:
        return 0
    if _ENCODING is not None:
        return len(_ENCODING.encode(text, disallowed_special=()))
    return max(1, (len(text) + 3) // 4)


def compress_text(text: str) -> str:
    """Safely prune redundant horizontal spaces and excessive blank lines."""
    if not text:
        return ""
    # Preserve fenced code blocks while normalizing prose around them
    parts = re.split(r"(```[\s\S]*?```)", text)
    out: list[str] = []
    for idx, part in enumerate(parts):
        if idx % 2 == 1:
            out.append(part.strip())
            continue
        cleaned = re.sub(r"[ \t]+", " ", part)
        cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
        cleaned = "\n".join(line.rstrip() for line in cleaned.splitlines())
        out.append(cleaned.strip())
    return "\n".join(p for p in out if p).strip()


def select_relevant_chunks(query: str, chunks: list[str], top_k: int = 4) -> list[str]:
    """Use bm25s sparse retrieval to keep only the highest-signal context chunks."""
    clean_chunks = [c.strip() for c in chunks if c and c.strip()]
    if len(clean_chunks) <= top_k or not query.strip() or bm25s is None:
        return clean_chunks[:top_k]

    try:
        corpus_tokens = bm25s.tokenize(clean_chunks, stopwords="en", show_progress=False)
        retriever = bm25s.BM25()
        retriever.index(corpus_tokens, show_progress=False)
        query_tokens = bm25s.tokenize([query], stopwords="en", show_progress=False)
        docs, _ = retriever.retrieve(query_tokens, corpus=clean_chunks, k=min(top_k, len(clean_chunks)), show_progress=False)
        return list(docs[0]) if len(docs) > 0 else clean_chunks[:top_k]
    except Exception:
        return clean_chunks[:top_k]


def trim_tool_output(text: str, limit: int = 1200) -> str:
    """Head+tail truncation for oversized tool/git outputs fed back to the LLM."""
    s = str(text or "")
    if len(s) <= limit:
        return s
    head_len = (limit * 2) // 3
    tail_len = max(0, limit - head_len)
    dropped = len(s) - limit
    tail = s[-tail_len:] if tail_len else ""
    return f"{s[:head_len]} …[truncated {dropped} chars]… {tail}".strip()


def cap_injected_text(text: str, cap: int = 2000) -> str:
    """Bound injected context blocks (Obsidian snippets, USER_POV, SELF_IMPROVE)."""
    s = str(text or "")
    if len(s) <= cap:
        return s
    return s[:cap].rstrip() + " …[capped]"


def should_reflect(turn_count: int) -> bool:
    """Quota-aware reflection gating: every MIRAI_REFLECT_EVERY turns (default 10)."""
    try:
        every = int(os.getenv("MIRAI_REFLECT_EVERY", "10") or "10")
    except ValueError:
        every = 10
    every = max(1, every)
    return turn_count > 0 and turn_count % every == 0


def summarize_messages(older: list[dict[str, Any]], cap: int = 1200) -> str:
    """Extractive rolling summary (zero LLM cost): first line per older turn."""
    bits: list[str] = []
    for om in older:
        role = str(om.get("role") or "")
        if role == "system":
            # Fold a prior recap message back into the rolling summary.
            raw = compress_text(_extract_text_for_count(om.get("content")))
            if raw.startswith("Earlier chat recap:"):
                bits.append(raw.removeprefix("Earlier chat recap:").strip())
            continue
        if role not in {"user", "assistant", "tool"}:
            continue
        txt = compress_text(_extract_text_for_count(om.get("content")))
        if not txt:
            continue
        first = txt.splitlines()[0][:110] if txt.splitlines() else txt[:110]
        bits.append(f"{role[0].upper()}: {first}")
    return cap_injected_text(" | ".join(bits), cap)


def optimize_messages(
    messages: list[dict[str, Any]],
    max_input_tokens: int = 6000,
    context_window: int | None = None,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Compress message contents and enforce a strict token budget.

    Phase 2: sliding-window + rolling summary kicks in earlier when the
    active model's context window is known (prompt > 50% of window).
    """
    if not messages:
        return [], {"tokens_before": 0, "tokens_after": 0, "tokens_saved": 0}

    before = sum(count_tokens(_extract_text_for_count(m.get("content"))) for m in messages)

    compressed: list[dict[str, Any]] = []
    for msg in messages:
        copy = dict(msg)
        if isinstance(copy.get("content"), str):
            copy["content"] = compress_text(copy["content"])
        compressed.append(copy)

    # Compact older middle turns when conversation grows past 8 messages (saves prompt tokens).
    has_sys = compressed[0].get("role") == "system"
    head_idx = 1 if has_sys else 0
    middle_count = len(compressed) - head_idx - 6
    if middle_count >= 2:
        older = compressed[head_idx : head_idx + middle_count]
        recap_bits = []
        for om in older[-6:]:
            role = str(om.get("role") or "")
            if role not in {"user", "assistant"}:
                continue
            txt = compress_text(_extract_text_for_count(om.get("content")))
            if txt:
                recap_bits.append(f"{role[0].upper()}: {txt[:90]}")
        if recap_bits:
            recap_cap = 1200 if context_window else 420
            recap_msg = {
                "role": "system",
                "content": "Earlier chat recap: " + " | ".join(recap_bits)[:recap_cap],
            }
            compressed = [*compressed[:head_idx], recap_msg, *compressed[head_idx + middle_count :]]
            _STATS["history_compacted"] += 1
            _STATS["summaries_created"] += 1

    # Preserve system prompt (index 0) and latest message; trim oldest middle turns if over budget.
    # With a known context window, slide the window once prompt exceeds 50% of it:
    # collapse everything except system + last 6 turns into the rolling summary.
    def total_tok(items: list[dict[str, Any]]) -> int:
        return sum(count_tokens(_extract_text_for_count(m.get("content"))) for m in items)

    budget = max_input_tokens
    if context_window and context_window > 0:
        budget = min(budget, max(200, int(context_window * 0.5)))
        if total_tok(compressed) > budget and len(compressed) > head_idx + 6:
            older = compressed[head_idx:-6]
            if older:
                summary = summarize_messages(older, cap=1200)
                if summary:
                    compressed = [
                        *compressed[:head_idx],
                        {"role": "system", "content": f"Rolling summary of earlier conversation: {summary}"},
                        *compressed[-6:],
                    ]
                    _STATS["summaries_created"] += 1

    while len(compressed) > 2 and total_tok(compressed) > budget:
        # Remove the oldest non-system turn (never drop system/recap messages)
        drop_idx = next(
            (i for i in range(head_idx, len(compressed)) if compressed[i].get("role") != "system"),
            None,
        )
        if drop_idx is None:
            break
        compressed.pop(drop_idx)

    after = total_tok(compressed)
    saved = max(0, before - after)
    _STATS["requests_optimized"] += 1
    _STATS["tokens_before"] += before
    _STATS["tokens_after"] += after
    _STATS["tokens_saved"] += saved

    return compressed, {
        "tokens_before": before,
        "tokens_after": after,
        "tokens_saved": saved,
    }


def get_token_stats() -> dict[str, Any]:
    return {
        "tiktoken_active": _ENCODING is not None,
        "bm25s_active": bm25s is not None,
        **_STATS,
    }

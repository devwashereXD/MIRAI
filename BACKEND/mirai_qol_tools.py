"""Safe local QoL tools for MIRAI (units, dates, text stats, JSON, hashes)."""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import uuid
from typing import Any

_LENGTH_TO_M = {
    "mm": 0.001,
    "cm": 0.01,
    "m": 1.0,
    "km": 1000.0,
    "in": 0.0254,
    "ft": 0.3048,
    "yd": 0.9144,
    "mi": 1609.344,
}
_WEIGHT_TO_KG = {
    "mg": 1e-6,
    "g": 0.001,
    "kg": 1.0,
    "oz": 0.028349523125,
    "lb": 0.45359237,
}
_DATA_TO_B = {
    "b": 1.0,
    "kb": 1024.0,
    "mb": 1024.0**2,
    "gb": 1024.0**3,
    "tb": 1024.0**4,
}
_TIME_TO_S = {
    "ms": 0.001,
    "s": 1.0,
    "sec": 1.0,
    "min": 60.0,
    "h": 3600.0,
    "hr": 3600.0,
    "day": 86400.0,
    "wk": 604800.0,
}


def unit_convert(value: float, from_unit: str, to_unit: str) -> dict[str, Any]:
    """Convert common length, weight, temperature, data size, and time units."""
    f = str(from_unit or "").strip().lower()
    t = str(to_unit or "").strip().lower()
    v = float(value)

    if f in {"c", "f", "k"} and t in {"c", "f", "k"}:
        c = v if f == "c" else (v - 32.0) * 5.0 / 9.0 if f == "f" else v - 273.15
        out = c if t == "c" else c * 9.0 / 5.0 + 32.0 if t == "f" else c + 273.15
        return {"ok": True, "input": f"{v:g} {f}", "output": f"{round(out, 4):g} {t}", "value": round(out, 4)}

    for table in (_LENGTH_TO_M, _WEIGHT_TO_KG, _DATA_TO_B, _TIME_TO_S):
        if f in table and t in table:
            out = (v * table[f]) / table[t]
            return {"ok": True, "input": f"{v:g} {f}", "output": f"{round(out, 6):g} {t}", "value": round(out, 6)}

    return {"ok": False, "error": f"Unsupported unit conversion: {from_unit} -> {to_unit}."}


def date_time_info(action: str = "now", date_a: str = "", date_b: str = "") -> dict[str, Any]:
    """Return current date/time info or calculate days between two YYYY-MM-DD dates."""
    act = str(action or "now").strip().lower()
    if act == "diff" and date_a and date_b:
        try:
            d1 = dt.date.fromisoformat(date_a.strip()[:10])
            d2 = dt.date.fromisoformat(date_b.strip()[:10])
        except ValueError:
            return {"ok": False, "error": "Use YYYY-MM-DD format for date_a and date_b."}
        delta = (d2 - d1).days
        return {"ok": True, "date_a": d1.isoformat(), "date_b": d2.isoformat(), "days": delta}
    now_local = dt.datetime.now().astimezone()
    now_utc = dt.datetime.now(dt.timezone.utc)
    return {
        "ok": True,
        "local": now_local.isoformat(timespec="seconds"),
        "weekday": now_local.strftime("%A"),
        "utc": now_utc.isoformat(timespec="seconds"),
    }


def text_stats(text: str) -> dict[str, Any]:
    """Compute word, char, sentence, line counts and estimated reading time."""
    s = str(text or "")
    words = len(s.split())
    chars = len(s)
    lines = len(s.splitlines()) if s else 0
    sentences = max(0, sum(s.count(ch) for ch in ".!?"))
    read_sec = int(round((words / 200.0) * 60)) if words else 0
    return {
        "ok": True,
        "words": words,
        "characters": chars,
        "lines": lines,
        "sentences": sentences,
        "reading_time_sec": read_sec,
    }


def json_format(raw: str, indent: int = 2) -> dict[str, Any]:
    """Validate and pretty-print (or minify when indent=0) a JSON string."""
    s = str(raw or "").strip()
    if len(s) > 32768:
        return {"ok": False, "error": "JSON input exceeds 32 KiB limit."}
    try:
        parsed = json.loads(s)
    except json.JSONDecodeError as exc:
        return {"ok": False, "error": f"Invalid JSON: {exc}"}
    pretty = (
        json.dumps(parsed, separators=(",", ":"), ensure_ascii=False)
        if indent <= 0
        else json.dumps(parsed, indent=min(4, indent), ensure_ascii=False)
    )
    return {"ok": True, "formatted": pretty[:8000]}


def hash_or_uuid(kind: str = "uuid", text: str = "") -> dict[str, Any]:
    """Generate a UUIDv4 or SHA-256 checksum (never used for storing secrets)."""
    k = str(kind or "uuid").strip().lower()
    if k == "uuid":
        return {"ok": True, "uuid": str(uuid.uuid4())}
    if k in {"sha256", "hash"}:
        digest = hashlib.sha256(str(text or "").encode("utf-8")).hexdigest()
        return {"ok": True, "sha256": digest}
    return {"ok": False, "error": "kind must be 'uuid' or 'sha256'."}

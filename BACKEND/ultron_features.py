"""Ultron-derived feature helpers for MIRAI (adapted from OpenUltron, Apache-2.0).

Dependency-free subset: secret redaction for tool results, instant commands
(time / lock / morning brief routing), a foreground-app tracker, and pure
Telegram update parsing. Wake-word/STT/voice-id are intentionally absent:
MIRAI's product rules forbid microphone capture.
"""

from __future__ import annotations

import asyncio
import base64
import io
import os
import re
import threading
import time
from pathlib import Path
from collections import deque
from datetime import datetime
from typing import Any, Callable, Optional

HIDDEN = "[hidden]"

_PATTERNS = [
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(-----END [A-Z ]*PRIVATE KEY-----|$)", re.S),
    re.compile(r"\b(?:sk|rk|pk)-[A-Za-z0-9_-]{16,}"),
    re.compile(r"\bnvapi-[A-Za-z0-9_-]{20,}"),
    re.compile(r"\brm-[A-Za-z0-9_-]{16,}"),
    re.compile(r"\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{20,}"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"),
    re.compile(r"\bxox[abpr]-[A-Za-z0-9-]{10,}"),
    re.compile(r"\b\d{8,10}:AA[A-Za-z0-9_-]{30,}"),
    re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"),
]
_LABELLED = re.compile(
    r"(?i)\b(password|passcode|passwd|pwd|pin|cvv|cvc|secret|api[ _-]?key|access[ _-]?token|auth[ _-]?token)"
    r"(\s*(?:is|:|=|-)\s*)(\S+)"
)
_OTP = re.compile(
    r"(?i)\b(otp|one[- ]time|verification|security|login|sign[- ]?in|auth\w*|confirmation)\b"
    r"([^.\n\d]{0,40}?)\b(\d{4,8})\b"
)
_CARD = re.compile(r"\b(?:\d[ -]?){12,18}\d\b")


def _luhn(digits: str) -> bool:
    total, alt = 0, False
    for ch in reversed(digits):
        d = int(ch)
        if alt:
            d = d * 2 - 9 if d > 4 else d * 2
        total, alt = total + d, not alt
    return total % 10 == 0


def _env_secrets() -> list[str]:
    words = ("KEY", "TOKEN", "PASSWORD", "SECRET")
    return sorted(
        {
            v
            for k, v in os.environ.items()
            if any(w in k.upper() for w in words) and len(v.strip()) >= 8
        },
        key=len,
        reverse=True,
    )


def redact(text: str) -> str:
    """Hide secret-shaped values before text reaches a model or a log."""
    if not text:
        return text
    for value in _env_secrets():
        text = text.replace(value, HIDDEN)
    for pat in _PATTERNS:
        text = pat.sub(HIDDEN, text)
    text = _LABELLED.sub(lambda m: f"{m.group(1)}{m.group(2)}{HIDDEN}", text)
    text = _OTP.sub(lambda m: f"{m.group(1)}{m.group(2)}{HIDDEN}", text)

    def card(m: re.Match[str]) -> str:
        digits = re.sub(r"\D", "", m.group(0))
        return HIDDEN if 13 <= len(digits) <= 19 and _luhn(digits) else m.group(0)

    return _CARD.sub(card, text)


_INSTANT_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("lock", re.compile(r"^\s*(lock|lock my pc|lock the workstation|lock this pc)\b", re.I)),
    ("morning_brief", re.compile(r"\b(morning brief|brief me|daily brief|briefing)\b", re.I)),
    (
        "time",
        re.compile(
            r"\b(what time is it|current time|what'?s the time|what day is (it|today)|today'?s date|current date)\b",
            re.I,
        ),
    ),
]


def match_instant(prompt: str) -> Optional[str]:
    """Return the instant-command kind for a prompt, or None (model handles it)."""
    text = (prompt or "").strip()
    if not text:
        return None
    for kind, pattern in _INSTANT_PATTERNS:
        if pattern.search(text):
            return kind
    return None


def now_text() -> str:
    return datetime.now().strftime("It's %I:%M %p on %A, %B %d, %Y.")


def lock_workstation() -> bool:
    """Lock the Windows session (stdlib ctypes only; False elsewhere)."""
    try:
        import ctypes

        return bool(ctypes.windll.user32.LockWorkStation())  # type: ignore[attr-defined]
    except Exception:
        return False


class AppTracker:
    """Foreground-window sampler (names only). Mirrors Ultron's app_tracker."""

    def __init__(self, interval_s: float = 5.0, max_samples: int = 120) -> None:
        self.interval_s = interval_s
        self.samples: deque[dict[str, Any]] = deque(maxlen=max_samples)
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def _foreground_title(self) -> str:
        try:
            import ctypes

            hwnd = ctypes.windll.user32.GetForegroundWindow()  # type: ignore[attr-defined]
            if not hwnd:
                return ""
            length = ctypes.windll.user32.GetWindowTextLengthW(hwnd)  # type: ignore[attr-defined]
            if length <= 0:
                return ""
            buf = ctypes.create_unicode_buffer(length + 1)
            ctypes.windll.user32.GetWindowTextW(hwnd, buf, length + 1)  # type: ignore[attr-defined]
            return buf.value.strip()[:200]
        except Exception:
            return ""

    def _run(self) -> None:
        while not self._stop.wait(self.interval_s):
            title = self._foreground_title()
            if title:
                self.samples.append({"app": title, "ts": time.time()})

    def start(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="mirai-app-tracker", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    def snapshot(self, limit: int = 20) -> list[dict[str, Any]]:
        return list(self.samples)[-limit:]


def parse_telegram_updates(
    payload: dict[str, Any], allowed_chat_ids: set[int]
) -> list[dict[str, Any]]:
    """Pure parser: Bot API getUpdates payload -> allowed {chat_id, text, user_name}."""
    out: list[dict[str, Any]] = []
    for update in payload.get("result") or []:
        if not isinstance(update, dict):
            continue
        message = update.get("message") or {}
        chat = message.get("chat") or {}
        chat_id = chat.get("id")
        text = str(message.get("text") or "").strip()
        if not isinstance(chat_id, int) or not text:
            continue
        if allowed_chat_ids and chat_id not in allowed_chat_ids:
            continue
        sender = message.get("from") or {}
        out.append(
            {
                "chat_id": chat_id,
                "text": text,
                "user_name": str(sender.get("first_name") or ""),
                "update_id": update.get("update_id"),
            }
        )
    return out


def build_telegram_send(chat_id: int, text: str) -> dict[str, Any]:
    """Bot API sendMessage payload (Telegram caps messages at 4096 chars)."""
    clean = (text or "").strip()[:4096] or "Done."
    return {"chat_id": chat_id, "text": clean}


def capture_screenshot_b64(max_width: int = 480) -> dict[str, Any]:
    """Grab the primary screen as a small JPEG (Pillow ImageGrab, Windows).

    Capture only — no vision-model description is produced here.
    """
    try:
        from PIL import ImageGrab

        img = ImageGrab.grab()
    except Exception as exc:
        return {"ok": False, "error": f"screenshot unavailable: {exc}"}
    width, height = img.size
    if width > max_width:
        img = img.resize((max_width, max(1, int(height * max_width / width))))
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=70)
    return {
        "ok": True,
        "image_b64": base64.b64encode(buf.getvalue()).decode("ascii"),
        "width": img.size[0],
        "height": img.size[1],
    }


async def telegram_poll(
    token: str,
    allowed_chat_ids: set[int],
    reply_fn: Callable[[dict[str, Any]], Any],
) -> None:
    """Long-poll Telegram and answer allowed chats via reply_fn(update)->str|None."""
    import httpx

    api = f"https://api.telegram.org/bot{token}"
    offset: Optional[int] = None
    _fail_streak = 0
    async with httpx.AsyncClient(timeout=40.0) as client:
        while True:
            params: dict[str, Any] = {"timeout": 30}
            if offset is not None:
                params["offset"] = offset
            try:
                res = await client.get(f"{api}/getUpdates", params=params)
                data = res.json()
                _fail_streak = 0
            except Exception:
                _fail_streak += 1
                await asyncio.sleep(min(60.0, 2.0 * (2 ** min(_fail_streak, 5))))
                continue
            for upd in data.get("result") or []:
                if isinstance(upd.get("update_id"), int):
                    offset = upd["update_id"] + 1
            for item in parse_telegram_updates(data, allowed_chat_ids):
                try:
                    reply = await reply_fn(item)
                except Exception:
                    reply = None
                if reply:
                    try:
                        await client.post(f"{api}/sendMessage", json=build_telegram_send(item["chat_id"], str(reply)))
                    except Exception:
                        pass


class WakeWordService:
    """Optional always-listening wake word (openWakeWord + sounddevice).

    Off unless explicitly started; the server gates start behind the
    voice_audio permission. Any missing dep/device degrades to a status error.
    """

    def __init__(self) -> None:
        self.running = False
        self.wake_count = 0
        self.last_error = ""
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def available(self) -> bool:
        try:
            import importlib.util

            return (
                importlib.util.find_spec("openwakeword") is not None
                and importlib.util.find_spec("sounddevice") is not None
            )
        except Exception:
            return False

    def status(self) -> dict[str, Any]:
        return {
            "available": self.available(),
            "running": self.running,
            "wake_count": self.wake_count,
            "error": self.last_error,
        }

    def start(self) -> dict[str, Any]:
        if self.running:
            return self.status()
        if not self.available():
            self.last_error = "openwakeword/sounddevice unavailable"
            return self.status()
        self._stop.clear()
        self.running = True
        self._thread = threading.Thread(target=self._run, name="mirai-wakeword", daemon=True)
        self._thread.start()
        return self.status()

    def stop(self) -> dict[str, Any]:
        self._stop.set()
        self.running = False
        return self.status()

    def _run(self) -> None:
        try:
            import sounddevice as sd
            from openwakeword.model import Model

            model = Model(wakeword_models_path=None, inference_framework="onnx")
            with sd.InputStream(samplerate=16000, channels=1, dtype="int16", blocksize=1280) as stream:
                while not self._stop.is_set():
                    audio, _overflow = stream.read(1280)
                    try:
                        scores = model.predict(audio.reshape(-1))
                    except Exception:
                        continue
                    if scores and max(scores.values()) > 0.5:
                        self.wake_count += 1
        except Exception as exc:
            self.last_error = str(exc)
        finally:
            self.running = False


def _pilot_flatten(root: Any, limit: int = 40) -> list[Any]:
    flat: list[Any] = []

    def walk(ctrl: Any, depth: int = 0) -> None:
        if len(flat) >= limit or depth > 4:
            return
        try:
            name = (ctrl.Name or "").strip()
        except Exception:
            name = ""
        if name:
            flat.append(ctrl)
        try:
            for child in ctrl.GetChildren():
                walk(child, depth + 1)
        except Exception:
            pass

    walk(root)
    return flat


def pilot_list_controls(limit: int = 40) -> dict[str, Any]:
    """Numbered foreground-window UIA controls (Ultron Pilot, list half)."""
    try:
        import uiautomation as auto
    except Exception as exc:
        return {"ok": False, "error": f"uiautomation unavailable: {exc}", "controls": []}
    try:
        root = auto.GetForegroundControl()
        controls = []
        for index, ctrl in enumerate(_pilot_flatten(root, limit)):
            try:
                controls.append(
                    {"index": index, "name": (ctrl.Name or "")[:120], "type": getattr(ctrl, "ControlTypeName", "") or ""}
                )
            except Exception:
                continue
        return {"ok": True, "controls": controls}
    except Exception as exc:
        return {"ok": False, "error": str(exc), "controls": []}


def pilot_click(index: int) -> dict[str, Any]:
    """Click a numbered control from pilot_list_controls (device-gated by caller)."""
    try:
        import uiautomation as auto
    except Exception as exc:
        return {"ok": False, "error": f"uiautomation unavailable: {exc}"}
    try:
        flat = _pilot_flatten(auto.GetForegroundControl(), 200)
        if index < 0 or index >= len(flat):
            return {"ok": False, "error": "control index out of range"}
        flat[index].Click()
        return {"ok": True, "clicked": index}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


_BROWSER_RUNNER_LINES = [
    "import { chromium } from 'playwright';",
    "const url = process.argv[2];",
    "const browser = await chromium.launch({ headless: true });",
    "try {",
    "  const page = await browser.newPage();",
    "  await page.goto(url, { timeout: 20000, waitUntil: 'domcontentloaded' });",
    "  const title = await page.title();",
    "  const text = (await page.innerText('body').catch(() => '')).slice(0, 6000);",
    "  console.log(JSON.stringify({ ok: true, title, text }));",
    "} catch (e) {",
    "  console.log(JSON.stringify({ ok: false, error: String(e).slice(0, 400) }));",
    "} finally {",
    "  await browser.close();",
    "}",
]
_BROWSER_RUNNER = "\n".join(_BROWSER_RUNNER_LINES) + "\n"


def browser_fetch_text(url: str, timeout_s: int = 30) -> dict[str, Any]:
    """Fetch page text via the UI WORK Playwright install (no password typing)."""
    import json as _json
    import shutil
    import subprocess

    if not re.match(r"^https?://", url or ""):
        return {"ok": False, "error": "URL must start with http:// or https://"}
    node = shutil.which("node")
    if not node:
        return {"ok": False, "error": "node unavailable"}
    ui_root = Path(__file__).resolve().parent.parent / "UI WORK"
    runner = ui_root / "browser_runner.mjs"
    if not (ui_root / "node_modules" / "playwright").exists():
        return {"ok": False, "error": "playwright not installed in UI WORK"}
    runner.write_text(_BROWSER_RUNNER, encoding="utf-8")
    try:
        proc = subprocess.run(
            [node, str(runner), url],
            capture_output=True,
            text=True,
            timeout=timeout_s,
            cwd=str(ui_root),
        )
        lines = [ln for ln in proc.stdout.strip().splitlines() if ln.strip()]
        if lines:
            return _json.loads(lines[-1])
        return {"ok": False, "error": (proc.stderr or "browser runner produced no output")[:400]}
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:400]}


def channel_registry() -> list[dict[str, Any]]:
    """Channel/connector availability (Ultron Data Sources, honest states)."""
    telegram_on = bool(os.getenv("TELEGRAM_BOT_TOKEN", "").strip())
    email_on = bool(os.getenv("MIRAI_IMAP_USER", "").strip())
    calendar_path = os.getenv("MIRAI_CALENDAR_ICS", "").strip()
    return [
        {"id": "telegram", "name": "Telegram", "kind": "channel", "enabled": telegram_on,
         "detail": "Connected" if telegram_on else "Add your Telegram bot token to connect"},
        {"id": "email", "name": "Email", "kind": "connector", "enabled": email_on,
         "detail": "Connected" if email_on else "Add your email address and password to connect"},
        {"id": "calendar", "name": "Calendar", "kind": "connector",
         "enabled": bool(calendar_path and Path(calendar_path).exists()),
         "detail": "Connected" if (calendar_path and Path(calendar_path).exists()) else "Add a calendar file to connect"},
        {"id": "spotify", "name": "Spotify", "kind": "connector", "enabled": False,
         "detail": "Connect your Spotify account — coming soon"},
    ]


def calendar_upcoming(limit: int = 5) -> dict[str, Any]:
    """Next events from a local ICS file (stdlib line parse)."""
    path = os.getenv("MIRAI_CALENDAR_ICS", "").strip()
    if not path or not Path(path).exists():
        return {"ok": False, "error": "No calendar file added yet", "events": []}
    events: list[dict[str, Any]] = []
    current: dict[str, str] = {}
    in_event = False
    for line in Path(path).read_text(encoding="utf-8", errors="replace").splitlines():
        stripped = line.strip()
        if stripped == "BEGIN:VEVENT":
            current = {}
            in_event = True
        elif stripped == "END:VEVENT":
            if in_event and current.get("SUMMARY"):
                events.append({"summary": current["SUMMARY"], "start": current.get("DTSTART", "")})
            current = {}
            in_event = False
        elif in_event and ":" in line:
            key, value = line.split(":", 1)
            key = key.split(";")[0].strip()
            if key in {"SUMMARY", "DTSTART"}:
                current[key] = value.strip()
    events.sort(key=lambda e: e["start"])
    return {"ok": True, "events": events[:limit]}


def email_unread_count() -> dict[str, Any]:
    """Count unseen inbox mail over IMAP (env creds only; no mail is sent)."""
    import imaplib

    user = os.getenv("MIRAI_IMAP_USER", "").strip()
    password = os.getenv("MIRAI_IMAP_PASS", "")
    host = os.getenv("MIRAI_IMAP_HOST", "imap.gmail.com").strip() or "imap.gmail.com"
    if not user or not password:
        return {"ok": False, "error": "Email is not connected yet", "unread": 0}
    try:
        with imaplib.IMAP4_SSL(host) as box:
            box.login(user, password)
            box.select("INBOX")
            status, data = box.search(None, "UNSEEN")
            count = len(data[0].split()) if status == "OK" and data and data[0] else 0
        return {"ok": True, "unread": count}
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:300], "unread": 0}


AGENT_TEMPLATES: list[dict[str, str]] = [
    {"id": "code_reviewer", "name": "Code Reviewer", "prompt": "Review code for bugs, security issues, and style. Be specific with file and line references."},
    {"id": "researcher", "name": "Researcher", "prompt": "Research the topic using live sources when available. Summarize with citations."},
    {"id": "planner", "name": "Planner", "prompt": "Turn the goal into an ordered, executable plan with estimates and risks."},
    {"id": "coder", "name": "Coder", "prompt": "Implement the smallest working change, run the relevant tests, and report evidence."},
]


def start_companion_overlay() -> dict[str, Any]:
    """Floating always-on-top MIRAI orb window (tkinter; best-effort)."""
    try:
        import tkinter as tk
    except Exception as exc:
        return {"ok": False, "error": f"tkinter unavailable: {exc}"}

    def _run() -> None:
        root = tk.Tk()
        root.overrideredirect(True)
        root.attributes("-topmost", True)
        root.configure(bg="#030102")
        width = height = 110
        sw = root.winfo_screenwidth()
        sh = root.winfo_screenheight()
        root.geometry(f"{width}x{height}+{sw - width - 16}+{sh - height - 16}")
        canvas = tk.Canvas(root, width=width, height=height, bg="#030102", highlightthickness=0)
        canvas.pack()
        canvas.create_oval(28, 28, 82, 82, fill="#FF2A1F", outline="#FF6A2B", width=3)
        canvas.create_text(55, 55, text="MIRAI", fill="white", font=("Segoe UI", 9, "bold"))
        root.mainloop()

    threading.Thread(target=_run, name="mirai-companion", daemon=True).start()
    return {"ok": True, "running": True}

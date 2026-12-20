"""Expressive Neural TTS Engine for MIRAI.

Default provider is Edge TTS (free, no key). Google Gemini TTS is used only
when explicitly selected (MIRAI_TTS_PROVIDER=gemini or per-request provider)
and GEMINI_API_KEY is configured server-side.
"""

from __future__ import annotations

import base64
import hashlib
import io
import os
import re
import wave
from collections import OrderedDict
from typing import Optional

import edge_tts
import httpx

DEFAULT_VOICE = os.getenv("MIRAI_TTS_VOICE", "en-US-AvaMultilingualNeural")
FALLBACK_VOICES = [DEFAULT_VOICE, "en-US-AriaNeural", "en-US-JennyNeural"]
_MAX_CACHE_ITEMS = 48
_AUDIO_CACHE: OrderedDict[str, bytes] = OrderedDict()


def prepare_spoken_text(raw: str) -> str:
    """Normalize Markdown/code replies into natural conversational speech."""
    text = str(raw or "")
    text = re.sub(r"```[\s\S]*?```", " I have shared the code below. ", text)
    text = re.sub(r"`([^`]+)`", r"\1", text)
    text = re.sub(r"https?://([^\s/]+)[^\s]*", r"\1", text)
    text = re.sub(r"^[#>\-*]+\s*", "", text, flags=re.M)
    text = re.sub(r"[*_~]+", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > 850:
        cutoff = text[:850].rfind(".")
        text = text[: cutoff + 1] if cutoff > 200 else text[:850]
    return text


async def synthesize_speech_mp3(
    text: str,
    voice: Optional[str] = None,
    rate: str = "+4%",
    pitch: str = "+2Hz",
) -> Optional[bytes]:
    """Synthesize warm, expressive neural MP3 audio for MIRAI."""
    spoken = prepare_spoken_text(text)
    if not spoken:
        return None

    chosen = (voice or DEFAULT_VOICE).strip()
    cache_key = hashlib.sha256(f"{chosen}|{rate}|{pitch}|{spoken}".encode("utf-8")).hexdigest()
    if cache_key in _AUDIO_CACHE:
        _AUDIO_CACHE.move_to_end(cache_key)
        return _AUDIO_CACHE[cache_key]

    voice_pool = list(dict.fromkeys([chosen, *FALLBACK_VOICES]))
    for candidate_voice in voice_pool:
        try:
            communicate = edge_tts.Communicate(
                text=spoken,
                voice=candidate_voice,
                rate=rate,
                pitch=pitch,
            )
            chunks: list[bytes] = []
            async for chunk in communicate.stream():
                if chunk.get("type") == "audio" and chunk.get("data"):
                    chunks.append(chunk["data"])
            audio_bytes = b"".join(chunks)
            if audio_bytes:
                _AUDIO_CACHE[cache_key] = audio_bytes
                while len(_AUDIO_CACHE) > _MAX_CACHE_ITEMS:
                    _AUDIO_CACHE.popitem(last=False)
                return audio_bytes
        except Exception:
            continue
    return None


# ── Gemini TTS (opt-in; Edge TTS remains the default) ────────────────────────

GEMINI_TTS_MODEL = os.getenv("GEMINI_TTS_MODEL", "gemini-2.5-flash-preview-tts")
GEMINI_TTS_VOICE = os.getenv("GEMINI_TTS_VOICE", "Kore")
DEFAULT_TTS_PROVIDER = os.getenv("MIRAI_TTS_PROVIDER", "edge").strip().lower()
_GEMINI_CACHE: OrderedDict[str, bytes] = OrderedDict()


def tts_providers_available() -> dict[str, bool]:
    return {
        "edge": True,
        "gemini": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "openrouter": bool(os.getenv("OPENROUTER_API_KEY", "").strip()),
        "fish": bool(os.getenv("OPENROUTER_API_KEY", "").strip()),
    }


def _pcm_to_wav(pcm: bytes, sample_rate: int = 24000) -> bytes:
    """Wrap raw 16-bit mono PCM (Gemini AUDIO modality) in a WAV container."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm)
    return buf.getvalue()


async def synthesize_gemini_speech(
    text: str,
    voice: Optional[str] = None,
) -> Optional[bytes]:
    """Synthesize WAV speech via Gemini TTS. Returns None on any failure."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    spoken = prepare_spoken_text(text)
    if not spoken:
        return None
    # Edge-style voice names (contain '-') are meaningless for Gemini.
    chosen = (voice or "").strip()
    if not chosen or "-" in chosen:
        chosen = GEMINI_TTS_VOICE
    cache_key = hashlib.sha256(f"gemini|{GEMINI_TTS_MODEL}|{chosen}|{spoken}".encode("utf-8")).hexdigest()
    if cache_key in _GEMINI_CACHE:
        _GEMINI_CACHE.move_to_end(cache_key)
        return _GEMINI_CACHE[cache_key]
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            res = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_TTS_MODEL}:generateContent",
                headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
                json={
                    "contents": [{"parts": [{"text": spoken}]}],
                    "generationConfig": {
                        "responseModalities": ["AUDIO"],
                        "speechConfig": {
                            "voiceConfig": {
                                "prebuiltVoiceConfig": {"voiceName": chosen}
                            }
                        },
                    },
                },
            )
        try:
            from mirai_nim import report_provider_result

            report_provider_result("gemini", res.status_code)
        except Exception:
            pass
        if res.status_code != 200:
            return None
        parts = (
            res.json()
            .get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [])
        )
        for part in parts:
            data = ((part or {}).get("inlineData") or {}).get("data")
            if data:
                wav_bytes = _pcm_to_wav(base64.b64decode(data))
                _GEMINI_CACHE[cache_key] = wav_bytes
                while len(_GEMINI_CACHE) > _MAX_CACHE_ITEMS:
                    _GEMINI_CACHE.popitem(last=False)
                return wav_bytes
    except Exception:
        return None
    return None


FISH_TTS_MODEL = os.getenv("OPENROUTER_FISH_TTS_MODEL", "fish-audio/s3-pro:free")


async def synthesize_fish_speech(text: str, voice: Optional[str] = None) -> Optional[bytes]:
    """OpenRouter Fish Audio free TTS. Zero-cost guard: only `:free` models."""
    api_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    model = (FISH_TTS_MODEL or "").strip()
    if not api_key or not model.endswith(":free"):
        return None
    spoken = prepare_spoken_text(text)
    if not spoken:
        return None
    base = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").strip().rstrip("/")
    body: dict = {"model": model, "input": spoken}
    chosen = (voice or "").strip()
    if chosen and "-" not in chosen:
        body["voice"] = chosen
    try:
        from mirai_nim import report_provider_result

        async with httpx.AsyncClient(timeout=30.0) as client:
            res = await client.post(
                f"{base}/audio/speech",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json=body,
            )
        report_provider_result("openrouter", res.status_code)
        if res.status_code == 200 and res.content:
            return res.content
    except Exception:
        try:
            from mirai_nim import report_provider_result

            report_provider_result("openrouter", 0)
        except Exception:
            pass
        return None
    return None


async def synthesize_speech(
    text: str,
    provider: Optional[str] = None,
    voice: Optional[str] = None,
    rate: str = "+4%",
    pitch: str = "+2Hz",
) -> tuple[Optional[bytes], str]:
    """Dispatch TTS. Returns (audio, media_type).

    Default is Edge TTS. `auto:free-tts` chain: Fish Audio Free (OpenRouter)
    → Gemini Free → Edge. Explicit `gemini`/`fish` fall back to Edge so
    speech never breaks; paid/unknown models are never attempted.
    """
    wanted = (provider or DEFAULT_TTS_PROVIDER or "edge").strip().lower()
    avail = tts_providers_available()
    if wanted in ("auto", "auto:free-tts"):
        if avail.get("fish"):
            audio = await synthesize_fish_speech(text, voice=voice)
            if audio:
                return audio, "audio/mpeg"
        if avail.get("gemini"):
            wav_bytes = await synthesize_gemini_speech(text, voice=voice)
            if wav_bytes:
                return wav_bytes, "audio/wav"
    elif wanted == "fish":
        if avail.get("fish"):
            audio = await synthesize_fish_speech(text, voice=voice)
            if audio:
                return audio, "audio/mpeg"
    elif wanted == "gemini" and avail.get("gemini"):
        wav_bytes = await synthesize_gemini_speech(text, voice=voice)
        if wav_bytes:
            return wav_bytes, "audio/wav"
    audio = await synthesize_speech_mp3(text, voice=voice, rate=rate, pitch=pitch)
    return audio, "audio/mpeg"

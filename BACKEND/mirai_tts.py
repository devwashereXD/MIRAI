"""Expressive Neural TTS Engine for MIRAI via edge-tts."""

from __future__ import annotations

import hashlib
import os
import re
from collections import OrderedDict
from typing import Optional

import edge_tts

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

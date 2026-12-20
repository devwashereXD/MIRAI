import { getPersona } from './miraiPersonas';

// Expressive Voice Controller for MIRAI:
// 1. Uses neural edge-tts audio (/tts) streamed through Web Audio AnalyserNode so
//    the 3D orbs react dynamically to MIRAI's real vocal cadence.
// 2. Falls back seamlessly to prosody-chunked female Web Speech synthesis offline.

const FEMALE_VOICE_HINTS = [
  'ava',
  'emma',
  'aria',
  'jenny',
  'sonia',
  'libby',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'zira',
  'hazel',
  'google uk english female',
  'google us english',
  'female',
];

let currentAudio = null;
let audioCtx = null;
let analyserRaf = null;
let speechCancelToken = 0;

function setLiveSpeechLevel(val) {
  if (typeof window !== 'undefined') {
    window.__MIRAI_SPEECH_LEVEL__ = Math.max(0, Math.min(1, Number(val) || 0));
  }
}

function stopAnalyserLoop() {
  if (analyserRaf !== null) {
    cancelAnimationFrame(analyserRaf);
    analyserRaf = null;
  }
  setLiveSpeechLevel(0);
}

function pickFemaleVoice() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  const english = voices.filter((v) => /^en/i.test(v.lang));
  const pool = english.length > 0 ? english : voices;
  for (const hint of FEMALE_VOICE_HINTS) {
    const match = pool.find((v) => v.name.toLowerCase().includes(hint));
    if (match) return match;
  }
  return pool[0] || null;
}

function splitSpeechChunks(text) {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) return [text];
  const merged = [];
  for (const s of sentences) {
    if (merged.length > 0 && (merged[merged.length - 1].length + s.length < 110)) {
      merged[merged.length - 1] += ` ${s}`;
    } else {
      merged.push(s);
    }
  }
  return merged;
}

function cleanSpeechText(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' I have shared the code below. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/https?:\/\/([^\s/]+)[^\s]*/g, '$1')
    .replace(/[#*`>_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 720);
}

function attachAudioAnalyser(audioEl) {
  if (typeof window === 'undefined') return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    const source = audioCtx.createMediaElementSource(audioEl);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;
    source.connect(analyser);
    analyser.connect(audioCtx.destination);

    const buf = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (currentAudio !== audioEl || audioEl.ended) {
        stopAnalyserLoop();
        return;
      }
      if (audioEl.paused) {
        analyserRaf = requestAnimationFrame(tick);
        return;
      }
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const norm = (buf[i] - 128) / 128;
        sum += norm * norm;
      }
      const rms = Math.sqrt(sum / buf.length);
      setLiveSpeechLevel(Math.min(1, rms * 4.2));
      analyserRaf = requestAnimationFrame(tick);
    };
    analyserRaf = requestAnimationFrame(tick);
  } catch {
    // Graceful fallback if Web Audio node attachment is unavailable
  }
}

export function stopMiraiSpeech(onStop) {
  speechCancelToken += 1;
  stopAnalyserLoop();
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
  onStop?.();
}

export async function speakMiraiText({
  text,
  apiBase = '',
  persona = 'casual',
  rateScale = 1,
  preferCloudOnly = false,
  ttsProvider = null,
  onStart,
  onEnd,
}) {
  const cleanText = cleanSpeechText(text);
  if (!cleanText) return;
  const p = getPersona(persona);
  const clampedScale = Math.max(0.8, Math.min(1.35, Number(rateScale) || 1));

  stopMiraiSpeech();
  const token = speechCancelToken;

  // 1. Primary expressive Neural TTS via backend /tts
  if (!preferCloudOnly && apiBase !== null) {
    const ttsUrl = `${apiBase || ''}/tts`;
    try {
      const res = await fetch(ttsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText, persona, ...(ttsProvider ? { provider: ttsProvider } : {}) }),
      });
      if (token !== speechCancelToken) return;
      if (res.ok) {
        const blob = await res.blob();
        if (token !== speechCancelToken) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.playbackRate = clampedScale;
        currentAudio = audio;
        attachAudioAnalyser(audio);
        onStart?.();
        audio.onended = () => {
          URL.revokeObjectURL(url);
          if (currentAudio === audio) currentAudio = null;
          stopAnalyserLoop();
          onEnd?.();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          if (currentAudio === audio) currentAudio = null;
          stopAnalyserLoop();
          onEnd?.();
        };
        await audio.play();
        return;
      }
    } catch {}
  }

  if (token !== speechCancelToken) return;

  // 2. Expressive chunked Web Speech fallback with natural cadence modulation
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    onEnd?.();
    return;
  }

  const chunks = splitSpeechChunks(cleanText);
  const voice = pickFemaleVoice();
  let syntheticTimer = null;

  const stopSyntheticPulse = () => {
    if (syntheticTimer) {
      clearInterval(syntheticTimer);
      syntheticTimer = null;
    }
    setLiveSpeechLevel(0);
  };

  try {
    onStart?.();
    syntheticTimer = setInterval(() => {
      const phase = Date.now() * 0.011;
      const lvl = 0.28 + 0.55 * Math.abs(Math.sin(phase) * Math.cos(phase * 0.43));
      setLiveSpeechLevel(lvl);
    }, 50);

    for (let i = 0; i < chunks.length; i++) {
      if (token !== speechCancelToken) break;
      await new Promise((resolve) => {
        const utter = new SpeechSynthesisUtterance(chunks[i]);
        if (voice) utter.voice = voice;
        const isQuestion = chunks[i].endsWith('?');
        utter.rate = Math.max(0.7, Math.min(1.6, (p.voice.rate + (i === 0 ? -0.01 : 0.02)) * clampedScale));
        utter.pitch = p.voice.pitch + (isQuestion ? 0.03 : 0);
        utter.onend = () => resolve();
        utter.onerror = () => resolve();
        window.speechSynthesis.speak(utter);
      });
      if (token !== speechCancelToken) break;
      if (i < chunks.length - 1) {
        await new Promise((r) => setTimeout(r, 85));
      }
    }
  } finally {
    stopSyntheticPulse();
    if (token === speechCancelToken) onEnd?.();
  }
}

import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

// MIRAI voice-input modes:
// - No-Mic (default): Voice Input permission off -> disabled mic-off button.
// - Mic-On: permission on -> push-to-talk dictation via Web Speech API;
//   transcript fills the prompt box (typed prompts and TTS replies unchanged).
export default function MicButton({ enabled, onTranscript, onInterim, onListeningChange, sttMode = 'browser', apiBase = '' }) {
  const [listening, setListening] = useState(false);
  const recogRef = useRef(null);
  const recorderRef = useRef(null);
  const uploadingRef = useRef(false);
  const chunksRef = useRef([]);
  const recorderTimerRef = useRef(0);
  const streamRef = useRef(null);
  const rafRef = useRef(0);
  const ctxRef = useRef(null);

  const stopLevelMeter = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    try { ctxRef.current?.close(); } catch { /* noop */ }
    ctxRef.current = null;
    window.__MIRAI_SPEECH_LEVEL__ = 0;
  };

  // Voice-activity feedback: feed mic level into the shared level var the
  // Riya ring reads while listening/speaking.
  const startLevelMeter = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!streamRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        window.__MIRAI_SPEECH_LEVEL__ = Math.min(1, Math.sqrt(sum / data.length) * 4);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      /* meter is best-effort; recognition still works without it */
    }
  };

  useEffect(
    () => () => {
      try {
        recogRef.current?.abort();
      } catch {
        /* noop */
      }
      try {
        if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop();
      } catch {
        /* noop */
      }
      if (recorderTimerRef.current) clearTimeout(recorderTimerRef.current);
      stopLevelMeter();
    },
    []
  );

  useEffect(() => {
    const kick = () => {
      if (!enabled || listening || uploadingRef.current) return;
      if (sttMode === 'auto' && navigator.mediaDevices?.getUserMedia && window.MediaRecorder) startRecording();
      else startRecognition();
    };
    window.addEventListener('mirai:mic-start', kick);
    return () => window.removeEventListener('mirai:mic-start', kick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, listening, sttMode]);

  if (!enabled) {
    return (
      <button
        type="button"
        className="attach-btn mic-btn"
        disabled
        aria-label="Voice input off"
        title="Voice Input (Mic) is off — enable it in Customize & Security"
      >
        <MicOff size={16} />
      </button>
    );
  }

  const setListen = (v) => {
    setListening(v);
    onListeningChange?.(v);
    if (!v) stopLevelMeter();
  };

  const startRecognition = () => {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) {
      setListen(false);
      return;
    }
    const recog = new Ctor();
    recogRef.current = recog;
    recog.lang = 'en-US';
    recog.interimResults = true;
    recog.maxAlternatives = 1;
    recog.onresult = (event) => {
      let interim = '';
      let final = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const alt = event.results[i]?.[0]?.transcript || '';
        if (event.results[i].isFinal) final += alt;
        else interim += alt;
      }
      if (interim) onInterim?.(interim.trim());
      if (final.trim()) {
        onInterim?.('');
        onTranscript(final.trim());
      }
    };
    recog.onend = () => setListen(false);
    recog.onerror = () => setListen(false);
    setListen(true);
    startLevelMeter();
    try {
      recog.start();
    } catch {
      setListen(false);
    }
  };

  // Auto STT: record audio, transcribe on the server (free chain), and fall
  // back to browser SpeechRecognition on any failure — never dead air.
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => window.MediaRecorder.isTypeSupported(m)) || '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = rec;
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data?.size) chunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        setListen(false);
        if (!blob.size) return;
        uploadingRef.current = true;
        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          const b64 = String(dataUrl).split(',')[1] || '';
          const res = await fetch(`${apiBase}/api/voice/transcribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audio_b64: b64, mime_type: blob.type || 'audio/webm' }),
          });
          const data = await res.json().catch(() => null);
          if (data?.ok && data.text) {
            onInterim?.('');
            onTranscript(data.text);
            uploadingRef.current = false;
            return;
          }
        } catch {
          /* fall through to browser recognition */
        }
        uploadingRef.current = false;
        startRecognition();
      };
      setListen(true);
      startLevelMeter();
      rec.start();
      recorderTimerRef.current = setTimeout(() => {
        try {
          if (rec.state !== 'inactive') rec.stop();
        } catch {
          /* noop */
        }
      }, 20000);
    } catch {
      startRecognition();
    }
  };


  const toggle = () => {
    if (uploadingRef.current) return;
    if (listening) {
      try {
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
        else recogRef.current?.stop();
      } catch {
        /* noop */
      }
      return;
    }
    if (sttMode === 'auto' && navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
      startRecording();
      return;
    }
    startRecognition();
  };

  return (
    <button
      type="button"
      className={`attach-btn mic-btn ${listening ? 'listening' : ''}`}
      onClick={toggle}
      aria-label={listening ? 'Stop voice input' : 'Voice input'}
      title={
        window.SpeechRecognition || window.webkitSpeechRecognition || (sttMode === 'auto' && window.MediaRecorder)
          ? listening
            ? 'Listening… click to stop'
            : 'Voice input — push to talk'
          : 'Voice input is not supported in this browser'
      }
    >
      <Mic size={16} />
    </button>
  );
}

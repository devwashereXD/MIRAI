import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  CameraOff,
  FlipHorizontal,
  ScanEye,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { resolveBackendBase } from '../services/miraiApiBase';

export default function MiraiCameraMode({ open, onClose, apiBase, onSpeak }) {
  const base = resolveBackendBase(apiBase);
  const videoRef = useRef(null);
  const overlayRef = useRef(null);
  const grabRef = useRef(null);
  const streamRef = useRef(null);
  const detectTimerRef = useRef(null);
  const autoTimerRef = useRef(null);
  const prevGrayRef = useRef(null);

  const [active, setActive] = useState(false);
  const [facing, setFacing] = useState('user');
  const [error, setError] = useState('');
  const [detectMode, setDetectMode] = useState('off');
  const [peopleCount, setPeopleCount] = useState(0);
  const [question, setQuestion] = useState('What do you see? Describe any person or object briefly.');
  const [answer, setAnswer] = useState('');
  const [modelUsed, setModelUsed] = useState('');
  const [busy, setBusy] = useState(false);
  const [autoWatch, setAutoWatch] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);

  const stopCamera = useCallback(() => {
    clearInterval(detectTimerRef.current);
    clearInterval(autoTimerRef.current);
    detectTimerRef.current = null;
    autoTimerRef.current = null;
    prevGrayRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    const ov = overlayRef.current;
    if (ov) ov.getContext('2d')?.clearRect(0, 0, ov.width, ov.height);
    setActive(false);
    setAutoWatch(false);
    setPeopleCount(0);
    setDetectMode('off');
  }, []);

  useEffect(() => {
    if (!open) stopCamera();
    return () => stopCamera();
  }, [open, stopCamera]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const runDetectorTick = useCallback(async () => {
    const vid = videoRef.current;
    const ov = overlayRef.current;
    const grab = grabRef.current;
    if (!vid || !ov || !grab || vid.readyState < 2) return;
    const w = vid.videoWidth || 640;
    const h = vid.videoHeight || 480;
    if (ov.width !== w || ov.height !== h) {
      ov.width = w;
      ov.height = h;
    }
    const ctx = ov.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // Prefer native Chromium FaceDetector API (on-device, instant, zero upload).
    if ('FaceDetector' in window) {
      try {
        const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 6 });
        const faces = await detector.detect(vid);
        setDetectMode('FaceDetector');
        setPeopleCount(faces.length);
        ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent-bright').trim() || '#ffe600';
        ctx.lineWidth = 2.5;
        ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
        faces.forEach((f, idx) => {
          const b = f.boundingBox;
          const bx = facing === 'user' ? w - b.x - b.width : b.x;
          ctx.strokeRect(bx, b.y, b.width, b.height);
          ctx.fillStyle = 'rgba(0,0,0,0.62)';
          ctx.fillRect(bx, Math.max(0, b.y - 22), 78, 20);
          ctx.fillStyle = '#fff';
          ctx.fillText(`Person ${idx + 1}`, bx + 6, Math.max(14, b.y - 8));
        });
        return;
      } catch {
        /* fallback to local motion box */
      }
    }

    // Fallback: lightweight local motion/silhouette zone tracker (never uploads video).
    const gw = 96;
    const gh = 72;
    grab.width = gw;
    grab.height = gh;
    const gctx = grab.getContext('2d', { willReadFrequently: true });
    gctx.drawImage(vid, 0, 0, gw, gh);
    const frame = gctx.getImageData(0, 0, gw, gh).data;
    const gray = new Uint8Array(gw * gh);
    for (let i = 0; i < gw * gh; i += 1) {
      gray[i] = (frame[i * 4] * 3 + frame[i * 4 + 1] * 6 + frame[i * 4 + 2]) / 10;
    }
    const prev = prevGrayRef.current;
    prevGrayRef.current = gray;
    setDetectMode('Local Motion');
    if (!prev) return;

    let minX = gw;
    let minY = gh;
    let maxX = -1;
    let maxY = -1;
    let hits = 0;
    for (let y = 0; y < gh; y += 1) {
      for (let x = 0; x < gw; x += 1) {
        if (Math.abs(gray[y * gw + x] - prev[y * gw + x]) > 24) {
          hits += 1;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (hits > 45 && maxX > minX && maxY > minY) {
      setPeopleCount(1);
      const rawX = (minX / gw) * w;
      const rw = ((maxX - minX) / gw) * w;
      const rx = facing === 'user' ? w - rawX - rw : rawX;
      const ry = (minY / gh) * h;
      const rh = ((maxY - minY) / gh) * h;
      ctx.strokeStyle = 'rgba(255,255,255,0.78)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      ctx.fillRect(rx, Math.max(0, ry - 22), 92, 20);
      ctx.fillStyle = '#fff';
      ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Active Subject', rx + 6, Math.max(14, ry - 8));
    } else {
      setPeopleCount(0);
    }
  }, [facing]);

  const startCamera = useCallback(
    async (mode = facing) => {
      stopCamera();
      setError('');
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera API is unavailable on this browser.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setActive(true);
        detectTimerRef.current = setInterval(() => {
          void runDetectorTick();
        }, 380);
      } catch (err) {
        setError(
          err?.name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access in your browser bar.'
            : `Could not start camera: ${err?.message || 'device busy'}`
        );
      }
    },
    [facing, runDetectorTick, stopCamera]
  );

  const captureAndAsk = useCallback(
    async (promptText = question) => {
      const vid = videoRef.current;
      if (!vid || !active || vid.readyState < 2 || busy) return;
      setBusy(true);
      try {
        const cw = 480;
        const ch = Math.max(240, Math.round((vid.videoHeight / (vid.videoWidth || 640)) * cw));
        const off = document.createElement('canvas');
        off.width = cw;
        off.height = ch;
        off.getContext('2d').drawImage(vid, 0, 0, cw, ch);
        const dataUrl = off.toDataURL('image/jpeg', 0.72);
        const res = await fetch(`${base}/api/vision/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_data_url: dataUrl,
            question: String(promptText || 'What do you see?').slice(0, 380),
            source: 'camera',
          }),
        });
        const data = await res.json().catch(() => null);
        if (data?.ok && data.description) {
          setAnswer(data.description);
          setModelUsed(data.model || '');
          if (speakReplies) onSpeak?.(data.description);
        } else {
          setModelUsed('');
          setAnswer(
            data?.error ||
              'Vision service unavailable right now. Local detection reticle stays active.'
          );
        }
      } catch {
        setAnswer('Could not reach backend vision route. Check that MIRAI backend is running.');
      } finally {
        setBusy(false);
      }
    },
    [active, base, busy, onSpeak, question, speakReplies]
  );

  useEffect(() => {
    clearInterval(autoTimerRef.current);
    autoTimerRef.current = null;
    if (open && active && autoWatch) {
      autoTimerRef.current = setInterval(() => {
        void captureAndAsk();
      }, 6000);
    }
    return () => {
      clearInterval(autoTimerRef.current);
      autoTimerRef.current = null;
    };
  }, [open, active, autoWatch, captureAndAsk]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="mirai-camera-modal"
            role="dialog"
            aria-label="MIRAI Live Camera Mode"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mirai-tool-head">
              <div className="mirai-tool-title">
                <ScanEye size={16} />
                <span>Camera Mode</span>
                {active && <span className="cam-live-dot" title="Camera active" />}
              </div>
              <div className="mirai-tool-actions">
                <span className="connector-badge perm">
                  {active ? `${detectMode} · ${peopleCount} detected` : 'Off · Private'}
                </span>
                <button
                  type="button"
                  className="icon-btn small"
                  onClick={() => {
                    const next = facing === 'user' ? 'environment' : 'user';
                    setFacing(next);
                    if (active) void startCamera(next);
                  }}
                  aria-label="Flip camera"
                  title="Flip front / back camera"
                >
                  <FlipHorizontal size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn small"
                  onClick={onClose}
                  aria-label="Close camera mode"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <div className="cam-stage">
              <video ref={videoRef} playsInline muted className={`cam-video ${facing === 'user' ? 'mirror' : ''}`} />
              <canvas ref={overlayRef} className="cam-overlay" />
              <canvas ref={grabRef} className="cam-hidden" />
              {!active && (
                <div className="cam-placeholder">
                  <Camera size={28} />
                  <p>{error || 'Tap Start Camera to enable on-device detection and visual Q&A.'}</p>
                  <button type="button" className="mirai-cam-start-btn" onClick={() => void startCamera()}>
                    <Camera size={14} /> Start Camera
                  </button>
                </div>
              )}
            </div>

            <div className="cam-controls">
              <div className="cam-btn-row">
                {active ? (
                  <button type="button" className="presetup-chip" onClick={stopCamera}>
                    <CameraOff size={12} /> Stop Camera
                  </button>
                ) : (
                  <button type="button" className="presetup-chip active" onClick={() => void startCamera()}>
                    <Camera size={12} /> Start
                  </button>
                )}
                <button
                  type="button"
                  className={`presetup-chip ${autoWatch ? 'active' : ''}`}
                  disabled={!active}
                  onClick={() => setAutoWatch((v) => !v)}
                >
                  {autoWatch ? 'Auto-Watch ON (6s)' : 'Auto-Watch'}
                </button>
                <button
                  type="button"
                  className={`presetup-chip ${speakReplies ? 'active' : ''}`}
                  onClick={() => setSpeakReplies((v) => !v)}
                >
                  <Volume2 size={12} /> {speakReplies ? 'Speak Replies' : 'Silent'}
                </button>
              </div>

              <form
                className="mr-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void captureAndAsk();
                }}
              >
                <input
                  className="mr-input"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask about what's in view…"
                  aria-label="Ask MIRAI about camera view"
                />
                <button type="submit" className="mr-mini-btn" disabled={!active || busy}>
                  <Send size={12} /> {busy ? 'Looking…' : 'Ask'}
                </button>
              </form>

              {answer && (
                <div className="cam-answer">
                  <p>{answer}</p>
                  {modelUsed && <span className="install-hint">Analyzed by {modelUsed} · Frames are not stored.</span>}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

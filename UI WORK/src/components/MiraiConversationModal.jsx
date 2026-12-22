import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, useReducedMotion, AnimatePresence } from 'motion/react';
import { ArrowUp, Volume2, VolumeX, X, Radio, RotateCcw, Eye, MessageSquare, Sparkles } from 'lucide-react';
import { MeshGradient } from '@paper-design/shaders-react';
import OrbPersonaController from './OrbPersonaController';
import MiraiConversationMotionField from './MiraiConversationMotionField';
import { getPersona, PERSONA_ORDER, PERSONAS } from '../services/miraiPersonas';
import MicButton from './MicButton';
import ModelSwitcher from './ModelSwitcher';
import { resolveBackendBase } from '../services/miraiApiBase';

const VOICE_RING_DOTS = Array.from({ length: 48 }, (_, index) => {
  const angle = (index / 48) * Math.PI * 2 - Math.PI / 2;
  return {
    index,
    x: 180 + Math.cos(angle) * 136,
    y: 180 + Math.sin(angle) * 136,
  };
});

const RIYA_QUICK_PROMPTS = [
  'Brief me on my day',
  "What's trending today?",
  'Check device vitals',
  'Help me focus',
];

const PACE_OPTIONS = [
  { id: 0.9, label: '0.9×' },
  { id: 1, label: '1.0×' },
  { id: 1.15, label: '1.15×' },
];

export default function MiraiConversationModal({
  userName,
  theme,
  customColor = '',
  activeTheme,
  persona = 'casual',
  onPersonaChange,
  onOpenVision,
  renderOrb,
  onRunAgent,
  onSpeak,
  onStopSpeech,
  onClose,
  micEnabled = false,
  ttsProvider = 'edge',
  onTtsProviderChange,
}) {
  const reduceMotion = useReducedMotion();
  const [convPhase, setConvPhase] = useState('idle'); // 'idle' | 'thinking' | 'speaking'
  const [statusLabel, setStatusLabel] = useState('Ready · Voice Active');
  const [userLine, setUserLine] = useState('');
  const [miraiLine, setMiraiLine] = useState(
    () => `I'm Riya, your voice inside MIRAI${userName ? `, ${userName}` : ''}. Ask anything and I'll speak back.`
  );
  const [draft, setDraft] = useState('');
  const [muted, setMuted] = useState(false);
  const [rateScale, setRateScale] = useState(1);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [turns, setTurns] = useState([]);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [micPerm, setMicPerm] = useState('unknown');
  const [sttMode, setSttMode] = useState(() => {
    try { return localStorage.getItem('mirai_stt_mode') || 'browser'; } catch { return 'browser'; }
  });
  const [handsFree, setHandsFree] = useState(() => {
    try { return localStorage.getItem('mirai_handsfree') !== '0'; } catch { return true; }
  });
  const [localMic, setLocalMic] = useState(() => {
    try { return localStorage.getItem('mirai_local_mic') === '1'; } catch { return false; }
  });
  const effectiveMicEnabled = micEnabled || localMic;
  const handsFreeRef = useRef(handsFree);
  useEffect(() => { handsFreeRef.current = handsFree; }, [handsFree]);
  const switcherApiBase = resolveBackendBase();
  // Lite shader on touch/small screens: WebGL mesh gradients stall and paint
  // black rectangles on low-VRAM Android GPUs (seen in user recording).
  const liteShader = useMemo(
    () =>
      (typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 640)) ||
      (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) <= 4),
    []
  );

  const mountedRef = useRef(true);
  const abortRef = useRef(null);
  const mutedRef = useRef(muted);
  const rateRef = useRef(rateScale);
  const onTurnCbRef = useRef(null);
  const onStopSpeechRef = useRef(null);
  const micEnabledRef = useRef(micEnabled);
  useEffect(() => { micEnabledRef.current = effectiveMicEnabled; }, [effectiveMicEnabled]);
  const ringBarsRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    rateRef.current = rateScale;
  }, [rateScale]);

  useEffect(() => {
    onStopSpeechRef.current = onStopSpeech;
  }, [onStopSpeech]);

  useEffect(() => {
    const group = ringBarsRef.current;
    if (!group) return undefined;
    const bars = Array.from(group.querySelectorAll('line'));
    if (reduceMotion) {
      bars.forEach((bar) => {
        bar.style.transform = '';
        bar.style.opacity = '';
      });
      return undefined;
    }

    let frame = 0;
    let easedLevel = 0;
    const animate = () => {
      const ph = group.closest('.mirai-conv-orb-stage')?.dataset.phase;
      const speaking = ph === 'speaking' || ph === 'listening';
      const targetLevel = speaking
        ? Math.max(0, Math.min(1, Number(window.__MIRAI_SPEECH_LEVEL__) || 0))
        : 0;
      easedLevel += (targetLevel - easedLevel) * 0.3;
      const now = performance.now() * 0.009;
      bars.forEach((bar, index) => {
        const sweep = 0.36 + 0.64 * ((Math.sin(now - index * 0.42) + 1) / 2);
        const height = speaking ? 0.24 + easedLevel * (0.55 + sweep * 1.35) : 1;
        const opacity = speaking ? 0.22 + easedLevel * (0.38 + sweep * 0.48) : 0.22;
        bar.style.transform = `scaleY(${height.toFixed(3)})`;
        bar.style.opacity = opacity.toFixed(3);
      });
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frame);
      bars.forEach((bar) => {
        bar.style.transform = '';
        bar.style.opacity = '';
      });
    };
  }, [reduceMotion]);

  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        if (historyOpen) setHistoryOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [historyOpen, onClose]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (abortRef.current) abortRef.current.abort();
      onStopSpeechRef.current?.();
    };
  }, []);

  const speakRiyaLine = useCallback(
    async (lineText) => {
      if (!lineText || mutedRef.current) return;
      setConvPhase('speaking');
      setStatusLabel('Speaking...');
      await onSpeak(lineText, {
        rateScale: rateRef.current,
        onStart: () => {
          if (mountedRef.current) {
            setConvPhase('speaking');
            setStatusLabel('Speaking...');
          }
        },
        onEnd: () => {
          if (!mountedRef.current) return;
          setConvPhase('idle');
          setStatusLabel('Ready');
          if (handsFreeRef.current && micEnabledRef.current) {
            setTimeout(() => {
              if (mountedRef.current) window.dispatchEvent(new CustomEvent('mirai:mic-start'));
            }, 350);
          }
        },
      });
    },
    [onSpeak]
  );

  const greetedRef = useRef(false);
  useEffect(() => {
    if (!greetedRef.current && convPhase === 'idle') {
      greetedRef.current = true;
      if (!mutedRef.current) speakRiyaLine(miraiLine);
    }
  }, [convPhase, miraiLine, speakRiyaLine]);

  const handleTurn = useCallback(
    async (text) => {
      const clean = text.trim();
      if (!clean) return;

      onStopSpeech?.();
      if (abortRef.current) abortRef.current.abort();

      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setUserLine(clean);
      setDraft('');
      setConvPhase('thinking');
      setStatusLabel('Thinking...');

      try {
        const res = await onRunAgent({
          prompt: clean,
          signal: ctrl.signal,
          onStep: (stepText) => {
            if (mountedRef.current) setStatusLabel(stepText);
          },
        });
        if (!mountedRef.current) return;
        if (ctrl.signal.aborted) {
          setConvPhase('idle');
          setStatusLabel('Ready');
          return;
        }

        const headlineText = Array.isArray(res?.items) && res.items.length
          ? res.items
              .slice(0, 2)
              .map((item) => item?.title || item?.label || '')
              .filter(Boolean)
              .join(' — ')
          : '';
        const rawReply = [res?.body || res?.title || `I heard you, ${userName || 'friend'}.`, headlineText]
          .filter(Boolean)
          .join(' ');
        const reply =
          rawReply
            .replace(/```[\s\S]*?```/g, '')
            .replace(/[#*`>_]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 420) || 'Done.';

        setMiraiLine(reply);
        setTurns((prev) => [...prev.slice(-7), { id: Date.now(), user: clean, reply }]);

        if (mutedRef.current) {
          setConvPhase('idle');
          setStatusLabel('Muted · Ready');
          return;
        }

        await speakRiyaLine(reply);
      } catch (err) {
        if (!mountedRef.current) return;
        if (err?.name === 'AbortError') return;
        setMiraiLine(`I couldn't complete that right now${userName ? `, ${userName}` : ''}.`);
        setConvPhase('idle');
        setStatusLabel('Ready');
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
      }
    },
    [onRunAgent, onStopSpeech, speakRiyaLine, userName]
  );

  useEffect(() => {
    onTurnCbRef.current = handleTurn;
  }, [handleTurn]);

  useEffect(() => {
    if (!micEnabled || !navigator.permissions?.query) return undefined;
    let perm = null;
    navigator.permissions
      .query({ name: 'microphone' })
      .then((p) => {
        perm = p;
        setMicPerm(p.state);
        p.onchange = () => setMicPerm(p.state);
      })
      .catch(() => {});
    return () => {
      if (perm) perm.onchange = null;
    };
  }, [micEnabled]);

  const handleMicListening = useCallback((v) => {
    setListening(v);
    if (v) {
      setLiveTranscript('');
      setConvPhase((prev) => (prev === 'idle' ? 'listening' : prev));
      setStatusLabel('Listening… speak now');
    } else {
      setLiveTranscript('');
      setConvPhase((prev) => (prev === 'listening' ? 'idle' : prev));
      setStatusLabel((prev) => (prev.startsWith('Listening') ? 'Ready' : prev));
    }
  }, []);

  const handleInterrupt = useCallback(() => {
    onStopSpeech?.();
    setConvPhase('idle');
    setStatusLabel('Ready — your turn');
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [onStopSpeech]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        onStopSpeechRef.current?.();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (draft.trim()) handleTurn(draft);
  };

  const orbVariant =
    convPhase === 'speaking'
      ? 'saying'
      : convPhase === 'thinking' || convPhase === 'listening'
      ? 'thinking'
      : 'idle';

  const orbSize =
    typeof window !== 'undefined' && window.innerWidth < 520 ? 184 : 236;

  return (
    <motion.div
      className="mirai-conv-overlay"
      data-theme={theme}
      data-phase={convPhase}
      style={activeTheme?.cssVars}
      initial={{ opacity: 0, scale: 0.985, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.99, y: -6 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="horizon-shader-wrap" aria-hidden="true">
        {liteShader ? (
          <div
            style={{
              width: '100%',
              height: '100%',
              opacity: 0.92,
              background: `radial-gradient(120% 90% at 50% 0%, ${activeTheme.mesh[1]}55 0%, transparent 55%), radial-gradient(90% 70% at 80% 100%, ${activeTheme.mesh[0]}44 0%, transparent 60%), #000000`,
            }}
          />
        ) : (
          <MeshGradient
            colors={activeTheme.mesh}
            distortion={convPhase === 'speaking' ? 0.96 : 0.86}
            swirl={0.55}
            speed={reduceMotion ? 0 : convPhase === 'speaking' ? 1.05 : 0.65}
            scale={1.15}
            style={{ width: '100%', height: '100%', opacity: 0.92 }}
          />
        )}
        <div className="horizon-fade-mask" />
      </div>
      <MiraiConversationMotionField phase={convPhase} />

      <header className="mirai-conv-top">
        <div className="mirai-conv-pill" role="status" aria-live="polite">
          <Radio size={13} className={convPhase !== 'idle' ? 'pulse-icon' : ''} />
          <span>RIYA</span>
          <span className="riya-sub-badge">MIRAI Voice</span>
          <span className="riya-status-sep" aria-hidden="true">·</span>
          <span>{statusLabel}</span>
          <span className="mirai-net-tag">{getPersona(persona).label}</span>
        </div>

        <div className="mirai-conv-top-actions">
          <div className="riya-pace-pill" role="group" aria-label="Voice pace">
            {PACE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`riya-pace-btn ${rateScale === opt.id ? 'active' : ''}`}
                onClick={() => setRateScale(opt.id)}
                title={`Voice speed ${opt.label}`}
              >
                {rateScale === opt.id && (
                  <motion.span
                    layoutId="riyaPaceBg"
                    className="riya-spring-bg"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <span style={{ position: 'relative', zIndex: 1 }}>{opt.label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => speakRiyaLine(miraiLine)}
            aria-label="Replay last reply"
            title="Replay Riya's reply"
            disabled={convPhase === 'thinking' || muted}
          >
            <RotateCcw size={15} />
          </button>
          {turns.length > 0 && (
            <button
              type="button"
              className={`icon-btn ${historyOpen ? 'active-tint' : ''}`}
              onClick={() => setHistoryOpen((v) => !v)}
              aria-label="Toggle voice session log"
              title={`Session turns (${turns.length})`}
            >
              <MessageSquare size={15} />
            </button>
          )}
          {onOpenVision && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                onClose();
                onOpenVision();
              }}
              aria-label="Open Screen Vision"
              title="Open Screen Vision in Hub"
            >
              <Eye size={15} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              if (next) {
                onStopSpeech?.();
                setConvPhase('idle');
                setStatusLabel('Muted · Ready');
              } else {
                setStatusLabel('Ready');
              }
            }}
            aria-label={muted ? 'Unmute voice' : 'Mute voice'}
            title={muted ? 'Unmute voice' : 'Mute voice'}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            type="button"
            className="presetup-chip"
            style={{ borderColor: '#ff2a5f', color: '#fecaca', background: 'rgba(255,42,95,0.85)', fontWeight: 800, padding: '6px 10px' }}
            title="Stop everything now (graceful halt)"
            onClick={async () => {
              onStopSpeech?.();
              try {
                await fetch(`${switcherApiBase}/api/kill`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({}),
                });
              } catch {}
              onClose?.();
            }}
          >
            ■ KILL
          </button>
          <button
            type="button"
            className="mirai-exit-btn"
            onClick={onClose}
            aria-label="Exit MIRAI conversation mode · RIYA"
          >
            <X size={15} />
            <span>Back to Chat</span>
          </button>
        </div>
      </header>

      <div className="mirai-conv-center">
        <div
          className="mirai-conv-orb-stage"
          data-phase={convPhase}
          aria-label={`RIYA is ${statusLabel.toLowerCase()}`}
          onClick={convPhase === 'speaking' ? handleInterrupt : undefined}
          style={convPhase === 'speaking' ? { cursor: 'pointer' } : undefined}
          title={convPhase === 'speaking' ? 'Tap to interrupt Riya' : undefined}
        >
          <svg className="mirai-conv-audio-ring" viewBox="0 0 360 360" aria-hidden="true">
            <circle className="mirai-conv-ring-track" cx="180" cy="180" r="136" />
            <circle className="mirai-conv-ring-orbit" cx="180" cy="180" r="153" />
            <g className="mirai-conv-ring-dots">
              {VOICE_RING_DOTS.map(({ index, x, y }) => (
                <circle key={index} cx={x} cy={y} r={index % 4 === 0 ? 2 : 1.35} />
              ))}
            </g>
            <g ref={ringBarsRef} className="mirai-conv-ring-bars">
              {Array.from({ length: 48 }, (_, index) => (
                <g key={index} transform={`rotate(${index * 7.5} 180 180)`}>
                  <line
                    className="mirai-conv-ring-bar"
                    x1="180"
                    y1="17"
                    x2="180"
                    y2={29 + ((index * 5) % 9)}
                    style={{ '--bar-delay': `${(index % 12) * -0.065}s` }}
                  />
                </g>
              ))}
            </g>
          </svg>
          <div className="mirai-conv-orb-core" data-custom-color={customColor ? '1' : '0'}>
            <OrbPersonaController isGenerating={convPhase !== 'idle'}>
              {renderOrb(orbSize, orbVariant)}
            </OrbPersonaController>
          </div>
        </div>

        <div className="mirai-conv-transcript" aria-live="polite" aria-atomic="true">
          {userLine && (
            <p className="mirai-conv-user">
              <span className="mirai-conv-speaker">You</span>
              <span>&ldquo;{userLine}&rdquo;</span>
            </p>
          )}
          {(listening || liveTranscript) && (
            <p className="mirai-conv-user" aria-live="polite">
              <span className="mirai-conv-speaker">You</span>
              <span>&ldquo;{liveTranscript || 'Listening…'}&rdquo;</span>
            </p>
          )}
          <div className="mirai-conv-reply-wrap">
            <span className="mirai-conv-speaker mirai-conv-speaker-ai">RIYA</span>
            <p className="mirai-conv-reply">{miraiLine}</p>
          </div>
        </div>

        <AnimatePresence>
          {historyOpen && turns.length > 0 && (
            <motion.div
              className="riya-history-drawer"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="riya-history-head">
                <span>Recent Riya Turns</span>
                <button type="button" className="mini-icon-btn" onClick={() => setHistoryOpen(false)} aria-label="Close turn history">
                  <X size={12} />
                </button>
              </div>
              <div className="riya-history-list">
                {turns.slice().reverse().map((t) => (
                  <div key={t.id} className="riya-history-item">
                    <strong>You: {t.user}</strong>
                    <span>Riya: {t.reply}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <footer className="mirai-conv-bottom">
        <div className="mirai-conv-controls">
          {onPersonaChange && (
            <div className="riya-dock-strip" aria-label="Riya persona mode">
              {PERSONA_ORDER.map((id) => {
                const cfg = PERSONAS[id];
                const isAct = persona === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`riya-persona-chip ${isAct ? 'active' : ''}`}
                    onClick={() => onPersonaChange(id)}
                  >
                    {isAct && (
                      <motion.span
                        layoutId="riyaPersonaBg"
                        className="riya-spring-bg"
                        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                      />
                    )}
                    <span style={{ position: 'relative', zIndex: 1 }}>{cfg.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {!userLine && convPhase === 'idle' && (
            <div className="riya-quick-starters">
              {RIYA_QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  className="riya-starter-chip"
                  onClick={() => {
                    handleTurn(qp);
                    inputRef.current?.focus();
                  }}
                >
                  <Sparkles size={11} />
                  <span>{qp}</span>
                </button>
              ))}
            </div>
          )}

          {convPhase === 'speaking' && (
            <button
              type="button"
              className="riya-starter-chip"
              onClick={handleInterrupt}
              title="Stop Riya and talk"
            >
              <VolumeX size={11} />
              <span>Stop &amp; talk</span>
            </button>
          )}

          <button
            type="button"
            className={`presetup-chip ${handsFree ? 'active' : ''}`}
            onClick={() => {
              const next = !handsFree;
              setHandsFree(next);
              try { localStorage.setItem('mirai_handsfree', next ? '1' : '0'); } catch {}
              if (next) window.dispatchEvent(new CustomEvent('mirai:mic-start'));
            }}
            title="Hands-free: Riya listens again automatically after she speaks"
            aria-pressed={handsFree}
          >
            🙌 Hands-free {handsFree ? 'ON' : 'OFF'}
          </button>
          <ModelSwitcher apiBase={switcherApiBase} kind="tts" value={ttsProvider} onTtsChange={onTtsProviderChange} />
          <ModelSwitcher
            apiBase={switcherApiBase}
            kind="stt"
            sttMode={sttMode}
            onSttChange={(v) => {
              setSttMode(v);
              try { localStorage.setItem('mirai_stt_mode', v); } catch {}
            }}
          />
          <MicButton
            enabled={effectiveMicEnabled}
            onTranscript={(text) => {
              setLiveTranscript('');
              handleTurn(text);
            }}
            onInterim={(text) => setLiveTranscript(text)}
            onListeningChange={handleMicListening}
            sttMode={sttMode}
            apiBase={switcherApiBase}
          />
          <span className="install-hint" role="status">
            {!effectiveMicEnabled
              ? (
                <>
                  Microphone is off. <button
                    type="button"
                    className="presetup-chip active"
                    onClick={async () => {
                      try {
                        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                        stream.getTracks().forEach((t) => t.stop());
                        setLocalMic(true);
                        try { localStorage.setItem('mirai_local_mic', '1'); } catch {}
                        window.dispatchEvent(new CustomEvent('mirai:mic-start'));
                      } catch {
                        setMicPerm('denied');
                      }
                    }}
                  >
                    🎤 Turn on microphone
                  </button>
                </>
              )
              : listening
              ? 'Listening… speak now.'
              : micPerm === 'denied'
              ? 'Microphone is blocked by your browser — allow it in your browser site settings.'
              : !(window.SpeechRecognition || window.webkitSpeechRecognition)
              ? "Voice typing isn't supported in this browser — you can type instead."
              : 'Microphone ready — tap the mic and talk.'}
          </span>

          <form className="mirai-conv-input" onSubmit={handleFormSubmit}>
            <input
              ref={inputRef}
              id="mirai-conv-input"
              name="miraiConvInput"
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Talk to Riya${userName ? `, ${userName}` : ''}...`}
              aria-label="Message Mirai · Riya"
            />
            <button
              type="submit"
              className={`action-btn ${draft.trim() ? 'ready' : ''}`}
              aria-label="Send"
            >
              <ArrowUp size={16} />
            </button>
          </form>
        </div>
      </footer>
    </motion.div>
  );
}


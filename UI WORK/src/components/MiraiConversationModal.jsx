import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowUp, Volume2, VolumeX, X, Radio } from 'lucide-react';
import { MeshGradient } from '@paper-design/shaders-react';
import OrbPersonaController from './OrbPersonaController';
import MiraiConversationMotionField from './MiraiConversationMotionField';
import { getPersona } from '../services/miraiPersonas';

const VOICE_RING_DOTS = Array.from({ length: 48 }, (_, index) => {
  const angle = (index / 48) * Math.PI * 2 - Math.PI / 2;
  return {
    index,
    x: 180 + Math.cos(angle) * 136,
    y: 180 + Math.sin(angle) * 136,
  };
});

export default function MiraiConversationModal({
  userName,
  theme,
  activeTheme,
  persona = 'casual',
  renderOrb,
  onRunAgent,
  onSpeak,
  onStopSpeech,
  onClose,
}) {
  const reduceMotion = useReducedMotion();
  const [convPhase, setConvPhase] = useState('idle'); // 'idle' | 'thinking' | 'speaking'
  const [statusLabel, setStatusLabel] = useState('Type to talk · MIRAI speaks back');
  const [userLine, setUserLine] = useState('');
  const [miraiLine, setMiraiLine] = useState(
    () => `I'm here${userName ? `, ${userName}` : ''}. Type a message and I'll speak back.`
  );
  const [draft, setDraft] = useState('');
  const [muted, setMuted] = useState(false);

  const mountedRef = useRef(true);
  const abortRef = useRef(null);
  const mutedRef = useRef(muted);
  const onTurnCbRef = useRef(null);
  const onStopSpeechRef = useRef(null);
  const ringBarsRef = useRef(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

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
      const speaking = group.closest('.mirai-conv-orb-stage')?.dataset.phase === 'speaking';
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
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (abortRef.current) abortRef.current.abort();
      onStopSpeechRef.current?.();
    };
  }, []);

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

        if (mutedRef.current) {
          setConvPhase('idle');
          setStatusLabel('Muted · Ready');
          return;
        }

        setConvPhase('speaking');
        setStatusLabel('Speaking...');
        await onSpeak(reply, {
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
          },
        });
      } catch (err) {
        if (!mountedRef.current) return;
        if (err?.name === 'AbortError') {
          return;
        }
        setMiraiLine(`I couldn't complete that right now${userName ? `, ${userName}` : ''}.`);
        setConvPhase('idle');
        setStatusLabel('Ready');
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
      }
    },
    [onRunAgent, onSpeak, onStopSpeech, userName]
  );

  useEffect(() => {
    onTurnCbRef.current = handleTurn;
  }, [handleTurn]);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (draft.trim()) handleTurn(draft);
  };

  const orbVariant =
    convPhase === 'speaking'
      ? 'saying'
      : convPhase === 'thinking'
      ? 'thinking'
      : 'idle';

  const orbSize =
    typeof window !== 'undefined' && window.innerWidth < 520 ? 190 : 250;

  return (
    <motion.div
      className="mirai-conv-overlay"
      data-theme={theme}
      data-phase={convPhase}
      initial={{ opacity: 0, scale: 0.985, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.99, y: -6 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="horizon-shader-wrap" aria-hidden="true">
        <MeshGradient
          colors={activeTheme.mesh}
          distortion={convPhase === 'speaking' ? 0.46 : 0.3}
          swirl={0.45}
          speed={reduceMotion ? 0 : convPhase === 'speaking' ? 0.16 : 0.08}
          scale={1.3}
          grainMixer={0.12}
          style={{ width: '100%', height: '100%' }}
        />
        <div className="horizon-veil" />
      </div>
      <MiraiConversationMotionField phase={convPhase} />
      <div className="hex-lattice-bg" aria-hidden="true" />

      <header className="mirai-conv-top">
        <div className="mirai-conv-pill" role="status" aria-live="polite">
          <Radio size={13} className={convPhase !== 'idle' ? 'pulse-icon' : ''} />
          <span>MIRAI · {statusLabel}</span>
          <span className="mirai-net-tag">{getPersona(persona).label}</span>
        </div>

        <div className="mirai-conv-top-actions">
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
              }
            }}
            aria-label={muted ? 'Unmute voice' : 'Mute voice'}
            title={muted ? 'Unmute voice' : 'Mute voice'}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            type="button"
            className="mirai-exit-btn"
            onClick={onClose}
            aria-label="Exit MIRAI conversation mode"
          >
            <X size={15} />
            <span>Back to Chat</span>
          </button>
        </div>
      </header>

      <div className="mirai-conv-center">
        <div className="mirai-conv-orb-stage" data-phase={convPhase} aria-label={`MIRAI is ${statusLabel.toLowerCase()}`}>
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
          <div className="mirai-conv-orb-core">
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
          <div className="mirai-conv-reply-wrap">
            <span className="mirai-conv-speaker mirai-conv-speaker-ai">MIRAI</span>
            <p className="mirai-conv-reply">{miraiLine}</p>
          </div>
        </div>
      </div>

      <footer className="mirai-conv-bottom">
        <div className="mirai-conv-controls">
          <form className="mirai-conv-input" onSubmit={handleFormSubmit}>
            <input
              id="mirai-conv-input"
              name="miraiConvInput"
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Type a message for Mirai${userName ? `, ${userName}` : ''}...`}
              aria-label="Message Mirai"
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

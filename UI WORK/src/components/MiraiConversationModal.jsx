import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import { Mic, MicOff, ArrowUp, Volume2, VolumeX, X, Radio } from 'lucide-react';
import { MeshGradient } from '@paper-design/shaders-react';
import OrbPersonaController from './OrbPersonaController';
import { getPersona } from '../services/miraiPersonas';

export default function MiraiConversationModal({
  userName,
  theme,
  activeTheme,
  persona = 'casual',
  onChangePersona,
  renderOrb,
  onRunAgent,
  onSpeak,
  onStopSpeech,
  onClose,
}) {
  const [convPhase, setConvPhase] = useState('idle'); // 'idle' | 'listening' | 'thinking' | 'speaking'
  const [statusLabel, setStatusLabel] = useState('Tap the mic or type to talk');
  const [userLine, setUserLine] = useState('');
  const [miraiLine, setMiraiLine] = useState(
    () => `I'm here${userName ? `, ${userName}` : ''}. Speak naturally — I'm listening.`
  );
  const [draft, setDraft] = useState('');
  const [autoListen, setAutoListen] = useState(true);
  const [muted, setMuted] = useState(false);

  const mountedRef = useRef(true);
  const recRef = useRef(null);
  const abortRef = useRef(null);
  const autoListenRef = useRef(autoListen);
  const mutedRef = useRef(muted);
  const onTurnCbRef = useRef(null);
  const onStopSpeechRef = useRef(null);

  useEffect(() => {
    autoListenRef.current = autoListen;
  }, [autoListen]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    onStopSpeechRef.current = onStopSpeech;
  }, [onStopSpeech]);

  const stopListening = useCallback(() => {
    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {}
      recRef.current = null;
    }
  }, []);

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
      stopListening();
      if (abortRef.current) abortRef.current.abort();
      onStopSpeechRef.current?.();
    };
  }, [stopListening]);

  const startListening = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setStatusLabel('Voice mic unavailable in this browser — type below');
      return;
    }
    stopListening();
    onStopSpeech?.();

    const rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;

    rec.onstart = () => {
      if (!mountedRef.current) return;
      setConvPhase('listening');
      setStatusLabel('Listening...');
    };

    rec.onresult = (evt) => {
      if (!mountedRef.current) return;
      let interim = '';
      let finalText = '';
      for (let i = evt.resultIndex; i < evt.results.length; i++) {
        const chunk = evt.results[i][0]?.transcript || '';
        if (evt.results[i].isFinal) finalText += chunk;
        else interim += chunk;
      }
      if (interim) setUserLine(interim);
      if (finalText.trim()) {
        recRef.current = null;
        onTurnCbRef.current?.(finalText.trim());
      }
    };

    rec.onerror = () => {
      if (!mountedRef.current) return;
      recRef.current = null;
      setConvPhase((prev) => (prev === 'listening' ? 'idle' : prev));
      setStatusLabel('Ready');
    };

    rec.onend = () => {
      recRef.current = null;
      if (mountedRef.current) {
        setConvPhase((prev) => (prev === 'listening' ? 'idle' : prev));
      }
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      recRef.current = null;
    }
  }, [onStopSpeech, stopListening]);

  const handleTurn = useCallback(
    async (text) => {
      const clean = text.trim();
      if (!clean) return;

      stopListening();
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
            if (autoListenRef.current) {
              setTimeout(() => {
                if (mountedRef.current) startListening();
              }, 280);
            }
          },
        });
      } catch (err) {
        if (!mountedRef.current) return;
        if (err?.name === 'AbortError') {
          setConvPhase('idle');
          setStatusLabel('Ready');
          return;
        }
        setMiraiLine(`I couldn't complete that right now${userName ? `, ${userName}` : ''}.`);
        setConvPhase('idle');
        setStatusLabel('Ready');
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
      }
    },
    [onRunAgent, onSpeak, onStopSpeech, startListening, stopListening, userName]
  );

  useEffect(() => {
    onTurnCbRef.current = handleTurn;
  }, [handleTurn]);

  const toggleMic = () => {
    if (convPhase === 'listening') {
      stopListening();
      setConvPhase('idle');
      setStatusLabel('Paused');
    } else if (convPhase === 'speaking') {
      onStopSpeech?.();
      startListening();
    } else {
      startListening();
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (draft.trim()) handleTurn(draft);
  };

  const orbVariant =
    convPhase === 'speaking'
      ? 'saying'
      : convPhase === 'thinking'
      ? 'thinking'
      : convPhase === 'listening'
      ? 'finding'
      : 'idle';

  const orbSize =
    typeof window !== 'undefined' && window.innerWidth < 520 ? 190 : 250;

  return (
    <motion.div
      className="mirai-conv-overlay"
      data-theme={theme}
      initial={{ opacity: 0, scale: 0.985, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.99, y: -6 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="horizon-shader-wrap" aria-hidden="true">
        <MeshGradient
          colors={activeTheme.mesh}
          distortion={convPhase === 'speaking' ? 0.92 : 0.68}
          swirl={0.45}
          speed={convPhase === 'speaking' ? 0.55 : 0.28}
          scale={1.3}
          grainMixer={0.12}
          style={{ width: '100%', height: '100%' }}
        />
        <div className="horizon-veil" />
      </div>
      <div className="hex-lattice-bg" aria-hidden="true" />

      <header className="mirai-conv-top">
        <div className="mirai-conv-pill">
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
              if (next) onStopSpeech?.();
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
        <OrbPersonaController
          persona={persona}
          onChangePersona={onChangePersona}
          size={orbSize}
          isGenerating={convPhase !== 'idle'}
        >
          {renderOrb(orbSize, orbVariant)}
        </OrbPersonaController>

        <div className="mirai-conv-transcript">
          {userLine && <p className="mirai-conv-user">&ldquo;{userLine}&rdquo;</p>}
          <p className="mirai-conv-reply">{miraiLine}</p>
        </div>
      </div>

      <footer className="mirai-conv-bottom">
        <div className="mirai-conv-controls">
          <button
            type="button"
            className={`mirai-mic-btn ${convPhase === 'listening' ? 'listening' : ''}`}
            onClick={toggleMic}
            aria-label={convPhase === 'listening' ? 'Stop listening' : 'Speak to MIRAI'}
          >
            {convPhase === 'listening' ? <MicOff size={22} /> : <Mic size={22} />}
          </button>

          <form className="mirai-conv-input" onSubmit={handleFormSubmit}>
            <input
              id="mirai-conv-input"
              name="miraiConvInput"
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Speak or type to Mirai${userName ? `, ${userName}` : ''}...`}
              aria-label="Message Mirai in conversation mode"
            />
            <button
              type="submit"
              className={`action-btn ${draft.trim() ? 'ready' : ''}`}
              aria-label="Send"
            >
              <ArrowUp size={16} />
            </button>
          </form>

          <button
            type="button"
            className={`mirai-autoloop-btn ${autoListen ? 'active' : ''}`}
            onClick={() => setAutoListen((v) => !v)}
            title="Automatically keep listening after Mirai speaks"
          >
            Auto-Listen: {autoListen ? 'On' : 'Off'}
          </button>
        </div>
      </footer>
    </motion.div>
  );
}

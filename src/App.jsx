import React, { useState, useCallback, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AudioLines, ArrowUp, X, ShieldAlert, Cpu, Check, Ban } from 'lucide-react';
import { MeshGradient } from '@paper-design/shaders-react';
import FieryOrb from './components/FieryOrb';
import TransformingHexOrb from './components/TransformingHexOrb';
import SingularityOrb from './components/SingularityOrb';
import { AuroraText, BorderTrail, Magnetic } from './components/MotionPrimitives';

const VARIANTS = [
  { id: 'still', label: 'Still' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'saying', label: 'Saying' },
  { id: 'finding', label: 'Finding' },
  { id: 'results', label: 'Results' },
  { id: 'shatter', label: 'Shatter' },
  { id: 'vortex', label: 'Vortex' },
];

const BRAINS = [
  { id: 'normal', label: 'Normal' },
  { id: 'ultra', label: 'Ultra' },
  { id: 'backup_free', label: 'Nano' },
  { id: 'uncensored', label: 'Raw' },
];

const THEMES = {
  red: {
    label: 'Red',
    mesh: ['#050102', '#3a0408', '#a81014', '#ff3b1f'],
    aurora: ['#ffffff', '#ff8847', '#ff2a1f', '#ffc099'],
  },
  blue: {
    label: 'Blue',
    mesh: ['#02050c', '#051f4d', '#0b5ed7', '#2bc4ff'],
    aurora: ['#ffffff', '#72e6ff', '#1688ff', '#b8f4ff'],
  },
  fusion: {
    label: 'Fusion',
    mesh: ['#04020a', '#4d0826', '#1246b8', '#ff3b26'],
    aurora: ['#ffffff', '#52d8ff', '#ff4026', '#c99eff'],
  },
};

export default function App() {
  const [input, setInput] = useState('');
  const [phase, setPhase] = useState('idle'); // 'idle' | 'searching' | 'found' | 'sheet'
  const [orbMode, setOrbMode] = useState('singularity'); // 'singularity' | 'transform' | 'normal'
  const [theme, setTheme] = useState('red'); // 'red' | 'blue' | 'fusion'
  const [variant, setVariant] = useState('still');
  const [queryText, setQueryText] = useState('');

  // Live Ultron backend state
  const [activeBrain, setActiveBrain] = useState('normal');
  const [killSwitch, setKillSwitch] = useState(false);
  const [health, setHealth] = useState(null);
  const [listening, setListening] = useState(false);
  const [responseState, setResponseState] = useState({
    reply: '',
    spokenName: '',
    brain: 'normal',
    selectedSkills: [],
    pendingConfirmation: null,
    error: '',
  });

  const frameRef = useRef(null);
  const audioRef = useRef(null);
  const recognitionRef = useRef(null);
  const activeTheme = THEMES[theme] || THEMES.red;

  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetch('/health');
      if (!res.ok) return;
      const data = await res.json();
      setHealth(data);
      if (data.active_brain) setActiveBrain(data.active_brain);
      if (typeof data.kill_switch === 'boolean') setKillSwitch(data.kill_switch);
    } catch {
      // Daemon offline or starting
    }
  }, []);

  useEffect(() => {
    fetchHealth();
    const id = setInterval(fetchHealth, 5000);
    return () => clearInterval(id);
  }, [fetchHealth]);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
  }, []);

  const speakText = useCallback(async (text) => {
    if (!text) return;
    stopAudio();
    try {
      const res = await fetch('/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      setVariant('saying');
      audio.onended = () => {
        URL.revokeObjectURL(url);
        audioRef.current = null;
        setVariant('results');
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        audioRef.current = null;
      };
      await audio.play().catch(() => {});
    } catch {
      // Ignore audio playback errors
    }
  }, [stopAudio]);

  const handlePointerMove = useCallback((e) => {
    const el = frameRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--cursor-x', `${e.clientX - rect.left}px`);
    el.style.setProperty('--cursor-y', `${e.clientY - rect.top}px`);
  }, []);

  const sendPrompt = useCallback(async (promptText) => {
    const trimmed = (promptText || '').trim();
    if (!trimmed || phase === 'searching') return;

    stopAudio();
    setQueryText(trimmed);
    setPhase('searching');
    setVariant('thinking');
    setInput('');

    try {
      const res = await fetch('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed }),
      });
      const data = await res.json();
      setVariant('finding');
      setPhase('found');

      const replyText = data.reply || data.error || 'No response received.';
      setResponseState({
        reply: replyText,
        spokenName: data.spoken_name || data.brain || activeBrain,
        brain: data.brain || activeBrain,
        selectedSkills: data.selected_skills || [],
        pendingConfirmation: data.pending_confirmation || null,
        error: data.ok === false ? (data.error || 'Error') : '',
      });

      setTimeout(() => {
        setPhase('sheet');
        setVariant('results');
        speakText(replyText);
      }, 650);
    } catch (err) {
      setResponseState({
        reply: `Could not reach Ultron daemon at 127.0.0.1:8000 (${err.message}).`,
        spokenName: 'Offline',
        brain: activeBrain,
        selectedSkills: [],
        pendingConfirmation: null,
        error: err.message,
      });
      setPhase('sheet');
      setVariant('shatter');
    }
  }, [phase, activeBrain, stopAudio, speakText]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim()) {
      toggleVoiceInput();
      return;
    }
    sendPrompt(input);
  };

  const toggleVoiceInput = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setQueryText('Voice Input');
      setResponseState({
        reply: 'Web Speech API is unavailable in this browser. Type your prompt below or use voice_loop.py.',
        spokenName: activeBrain,
        brain: activeBrain,
        selectedSkills: [],
        pendingConfirmation: null,
        error: '',
      });
      setPhase('sheet');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      setVariant('still');
      return;
    }
    const rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (evt) => {
      const transcript = evt.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript.trim()) {
        sendPrompt(transcript);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setVariant('still');
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    setListening(true);
    setVariant('finding');
    rec.start();
  };

  const handleBrainSwitch = async (brainId) => {
    setActiveBrain(brainId);
    try {
      await fetch('/brain/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brain: brainId }),
      });
      fetchHealth();
      speakText(`Switched brain to ${brainId}`);
    } catch {}
  };

  const handleKillToggle = async () => {
    const next = !killSwitch;
    setKillSwitch(next);
    setVariant(next ? 'shatter' : 'still');
    try {
      await fetch('/kill-switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engaged: next }),
      });
      fetchHealth();
      speakText(next ? 'Kill switch engaged. All tools blocked.' : 'Kill switch cleared.');
    } catch {}
  };

  const handleConfirm = async (approve) => {
    const pending = responseState.pendingConfirmation;
    if (!pending?.token) return;
    try {
      const res = await fetch('/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: pending.token, approve }),
      });
      const out = await res.json();
      const summary = approve
        ? `Executed ${pending.tool}: ${JSON.stringify(out)}`
        : `Denied ${pending.tool}.`;
      setResponseState((prev) => ({
        ...prev,
        reply: summary,
        pendingConfirmation: null,
      }));
      speakText(approve ? `Executed ${pending.tool}` : `Action denied`);
    } catch {}
  };

  const resetToIdle = () => {
    stopAudio();
    setPhase('idle');
    setQueryText('');
    setVariant('still');
  };

  return (
    <div className="app-shell">
      <main
        ref={frameRef}
        className="device-frame"
        data-theme={theme}
        onPointerMove={handlePointerMove}
      >
        <div className="cursor-spotlight" aria-hidden="true" />
        <div className="hex-lattice-bg" aria-hidden="true" />

        <div className="horizon-shader-wrap" aria-hidden="true">
          <MeshGradient
            colors={activeTheme.mesh}
            distortion={0.75}
            swirl={0.35}
            speed={phase === 'searching' ? 0.9 : 0.25}
            style={{ width: '100%', height: '100%', opacity: 0.68 }}
          />
          <div className="horizon-fade-mask" />
        </div>

        {/* Top Control Row: Orb Mode + Theme */}
        <header className="top-controls">
          <div className="segmented-pill" role="group" aria-label="Orb mode">
            {[
              { id: 'singularity', label: 'Singularity' },
              { id: 'transform', label: 'Hex' },
              { id: 'normal', label: 'Fluid' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                className={`seg-btn ${orbMode === m.id ? 'active' : ''}`}
                onClick={() => setOrbMode(m.id)}
              >
                {orbMode === m.id && (
                  <motion.span
                    layoutId="orbModeBg"
                    className="seg-btn-bg"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  />
                )}
                <span className="seg-btn-label">{m.label}</span>
              </button>
            ))}
          </div>

          <div className="segmented-pill" role="group" aria-label="Color theme">
            {Object.entries(THEMES).map(([id, cfg]) => (
              <button
                key={id}
                type="button"
                className={`seg-btn ${theme === id ? 'active' : ''}`}
                onClick={() => setTheme(id)}
              >
                {theme === id && (
                  <motion.span
                    layoutId="themeBg"
                    className="seg-btn-bg"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  />
                )}
                <span className="seg-btn-label">{cfg.label}</span>
              </button>
            ))}
          </div>
        </header>

        {/* Live Ultron Brain + Kill Switch + Telemetry Bar */}
        <div className="ultron-bar">
          <div className="segmented-pill" role="group" aria-label="Ultron brain">
            {BRAINS.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`seg-btn ${activeBrain === b.id ? 'active' : ''}`}
                onClick={() => handleBrainSwitch(b.id)}
              >
                {activeBrain === b.id && (
                  <motion.span
                    layoutId="brainBg"
                    className="seg-btn-bg"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  />
                )}
                <span className="seg-btn-label">{b.label}</span>
              </button>
            ))}
          </div>

          <div className="ultron-meta">
            <span className="telemetry-chip" title="Ultron RSS / PC RAM">
              <Cpu size={11} />
              {health ? `${health.ultron_rss_mb}MB` : 'Offline'}
            </span>
            <button
              type="button"
              className={`kill-pill ${killSwitch ? 'engaged' : ''}`}
              onClick={handleKillToggle}
              title="Toggle Global Kill Switch"
            >
              <ShieldAlert size={11} />
              <span>{killSwitch ? 'KILLED' : 'Kill'}</span>
            </button>
          </div>
        </div>

        {/* Orb Stage */}
        <section className={`orb-stage ${phase === 'sheet' ? 'orb-blurred' : ''}`}>
          <AnimatePresence mode="wait">
            {orbMode === 'singularity' ? (
              <motion.div
                key="singularity-orb"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.3 }}
              >
                <SingularityOrb
                  size={236}
                  variant={variant}
                  theme={theme}
                  isActive={phase === 'searching' || phase === 'found' || listening}
                />
              </motion.div>
            ) : orbMode === 'normal' ? (
              <motion.div
                key="normal-orb"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.3 }}
              >
                <FieryOrb
                  size={218}
                  variant={variant}
                  theme={theme}
                  isActive={phase === 'searching' || phase === 'found' || listening}
                />
              </motion.div>
            ) : (
              <motion.div
                key="transform-orb"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.3 }}
              >
                <TransformingHexOrb
                  size={236}
                  variant={variant}
                  theme={theme}
                  isActive={phase === 'searching' || phase === 'found' || listening}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* 7-Variation Switcher */}
        <nav className="variant-switcher" aria-label="Orb animation variations">
          {VARIANTS.map((v) => {
            const isSelected = variant === v.id;
            return (
              <button
                key={v.id}
                type="button"
                className={`variant-pill ${isSelected ? 'active' : ''}`}
                onClick={() => setVariant(v.id)}
              >
                {isSelected && (
                  <motion.span
                    layoutId="activeVariantPill"
                    className="variant-pill-bg"
                    transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                  />
                )}
                <span className="variant-pill-label">{v.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Center Content */}
        <section className="content-stage">
          <AnimatePresence mode="wait">
            {phase === 'idle' && (
              <motion.div
                key="idle"
                className="greeting-block"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              >
                <p className="greeting-sub">
                  {listening ? 'Listening...' : `Ultron Core · ${activeBrain}`}
                </p>
                <h1 className="greeting-main">
                  How can I <AuroraText colors={activeTheme.aurora}>help</AuroraText>
                  <br />
                  you today?
                </h1>
              </motion.div>
            )}

            {phase === 'found' && (
              <motion.div
                key="found"
                className="found-block"
                initial={{ opacity: 0, scale: 0.96, filter: 'blur(8px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              >
                <h2 className="found-title">
                  <AuroraText colors={activeTheme.aurora}>Great!</AuroraText>
                  <br />
                  Here is what
                  <br />I found
                </h2>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Bottom Dock */}
        <footer className="input-dock">
          <AnimatePresence mode="wait">
            {phase === 'searching' || phase === 'found' ? (
              <motion.div
                key="searching-pill"
                className="searching-pill"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.25 }}
              >
                <BorderTrail size={44} duration={2.2} />
                <div className="searching-dots">
                  <span />
                  <span />
                  <span />
                </div>
                <span>{phase === 'searching' ? 'Thinking...' : 'Synthesizing...'}</span>
              </motion.div>
            ) : (
              <motion.form
                key="input-bar"
                className="glass-input-bar"
                onSubmit={handleSubmit}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.28 }}
              >
                {input.trim().length > 0 && <BorderTrail size={64} duration={3.6} />}
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={listening ? 'Listening...' : 'Ask Ultron anything...'}
                  aria-label="Ask Ultron anything"
                />
                <Magnetic intensity={0.32} range={70}>
                  <button
                    type="submit"
                    className={`action-btn ${input.trim() || listening ? 'ready' : ''}`}
                    aria-label={input.trim() ? 'Send message' : 'Voice input'}
                  >
                    {input.trim() ? <ArrowUp size={17} /> : <AudioLines size={17} />}
                  </button>
                </Magnetic>
              </motion.form>
            )}
          </AnimatePresence>
          <div className="home-indicator" aria-hidden="true" />
        </footer>

        {/* Full-Height Frosted Glass Sheet */}
        <AnimatePresence>
          {phase === 'sheet' && (
            <motion.div
              className="glass-sheet"
              initial={{ opacity: 0, y: 34, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="sheet-header">
                <button
                  type="button"
                  className="sheet-close-btn"
                  onClick={resetToIdle}
                  aria-label="Close response"
                >
                  <X size={16} />
                </button>
                <div className="sheet-query-pill">{queryText}</div>
              </div>

              <div className="sheet-body">
                <div className="sheet-section">
                  <h3>{responseState.spokenName || 'Ultron Core'}</h3>
                  <p className="sheet-reply-text">{responseState.reply}</p>
                </div>

                {responseState.pendingConfirmation && (
                  <div className="confirm-card">
                    <div className="confirm-label">
                      Confirm <strong>{responseState.pendingConfirmation.tool}</strong>{' '}
                      {JSON.stringify(responseState.pendingConfirmation.args)}
                    </div>
                    <div className="confirm-actions">
                      <button type="button" className="confirm-ok" onClick={() => handleConfirm(true)}>
                        <Check size={13} /> Approve
                      </button>
                      <button type="button" className="confirm-no" onClick={() => handleConfirm(false)}>
                        <Ban size={13} /> Deny
                      </button>
                    </div>
                  </div>
                )}

                {responseState.selectedSkills.length > 0 && (
                  <div className="sheet-section">
                    <h3>Selected Niche Skills ({responseState.selectedSkills.length})</h3>
                    <div className="skill-pills-wrap">
                      {responseState.selectedSkills.map((sk) => (
                        <span key={sk} className="skill-chip">
                          {sk}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="sheet-cards-row">
                  <div className="visual-card card-1">
                    <div>
                      <div className="card-kicker">Brain</div>
                      <span>{responseState.brain}</span>
                    </div>
                  </div>
                  <div className="visual-card card-2">
                    <div>
                      <div className="card-kicker">Skills Used</div>
                      <span>{responseState.selectedSkills.length} Matched</span>
                    </div>
                  </div>
                  <div className="visual-card card-3">
                    <div>
                      <div className="card-kicker">Daemon RSS</div>
                      <span>{health ? `${health.ultron_rss_mb} MB` : '--'}</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

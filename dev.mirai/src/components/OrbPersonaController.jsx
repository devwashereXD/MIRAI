import React, { useState, useRef, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Sparkles, Heart, Flame, Cpu, Briefcase } from 'lucide-react';
import { PERSONAS, PERSONA_ORDER } from '../services/miraiPersonas';

const HOLD_THRESHOLD_MS = 460;

const PERSONA_ICONS = {
  casual: Sparkles,
  kawaii: Heart,
  sarcastic: Flame,
  logical: Cpu,
  professional: Briefcase,
};

// Angles in degrees around the top/sides of the orb so all 5 stay clear of text below
const ORBIT_ANGLES = [-165, -127, -90, -53, -15];

export default function OrbPersonaController({
  persona = 'casual',
  onChangePersona,
  size = 240,
  isGenerating = false,
  children,
}) {
  const [holding, setHolding] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState(null);

  const hostRef = useRef(null);
  const progressCircleRef = useRef(null);
  const nodeRefs = useRef({});
  const holdTimerRef = useRef(null);
  const ringTimerRef = useRef(null);
  const rafRef = useRef(null);
  const holdStartRef = useRef(0);
  const menuOpenRef = useRef(false);
  const holdingRef = useRef(false);
  const hoveredRef = useRef(null);

  const currentPersona = PERSONAS[persona] || PERSONAS.casual;
  const radius = Math.max(138, Math.round(size * 0.62));

  const stopChargeTimers = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (ringTimerRef.current) {
      clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const closeMenu = useCallback(() => {
    stopChargeTimers();
    holdingRef.current = false;
    menuOpenRef.current = false;
    hoveredRef.current = null;
    setHolding(false);
    setMenuOpen(false);
    setHoveredId(null);
  }, [stopChargeTimers]);

  useEffect(() => {
    return () => stopChargeTimers();
  }, [stopChargeTimers]);

  const activatePersona = useCallback(
    (selectedId) => {
      if (!selectedId || !PERSONAS[selectedId]) {
        closeMenu();
        return;
      }
      // Re-selecting / clicking the currently active persona returns to default Casual
      if (selectedId === persona && persona !== 'casual') {
        onChangePersona?.('casual');
      } else {
        onChangePersona?.(selectedId);
      }
      closeMenu();
    },
    [closeMenu, onChangePersona, persona]
  );

  const hitTestOrbit = useCallback((clientX, clientY) => {
    let bestId = null;
    let bestDist = 66;
    for (const id of PERSONA_ORDER) {
      const el = nodeRefs.current[id];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dist = Math.hypot(clientX - cx, clientY - cy);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = id;
      }
    }
    hoveredRef.current = bestId;
    setHoveredId(bestId);
  }, []);

  useEffect(() => {
    const onWinMove = (e) => {
      if (!menuOpenRef.current || !holdingRef.current) return;
      hitTestOrbit(e.clientX, e.clientY);
    };

    const onWinUp = (e) => {
      if (!holdingRef.current) return;
      stopChargeTimers();
      holdingRef.current = false;
      setHolding(false);

      if (menuOpenRef.current) {
        hitTestOrbit(e.clientX, e.clientY);
        const target = hoveredRef.current;
        if (target) {
          activatePersona(target);
        } else {
          // Keep menu clickable if user simply held and released right in center
          menuOpenRef.current = true;
        }
      }
    };

    window.addEventListener('pointermove', onWinMove, { passive: true });
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
    };
  }, [activatePersona, hitTestOrbit, stopChargeTimers]);

  const handleOrbPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    stopChargeTimers();
    holdingRef.current = true;
    holdStartRef.current = performance.now();

    ringTimerRef.current = setTimeout(() => {
      if (!holdingRef.current) return;
      setHolding(true);
      const stepCharge = () => {
        if (!holdingRef.current) return;
        const elapsed = performance.now() - holdStartRef.current;
        const pct = Math.min(1, elapsed / HOLD_THRESHOLD_MS);
        if (progressCircleRef.current) {
          progressCircleRef.current.style.strokeDashoffset = String(circumference * (1 - pct));
        }
        if (pct < 1) {
          rafRef.current = requestAnimationFrame(stepCharge);
        }
      };
      rafRef.current = requestAnimationFrame(stepCharge);
    }, 105);

    holdTimerRef.current = setTimeout(() => {
      if (!holdingRef.current) return;
      menuOpenRef.current = true;
      setMenuOpen(true);
    }, HOLD_THRESHOLD_MS);
  };

  const handleBadgeClick = () => {
    if (persona !== 'casual') {
      onChangePersona?.('casual');
      closeMenu();
      return;
    }
    const next = !menuOpen;
    menuOpenRef.current = next;
    setMenuOpen(next);
  };

  const circumference = 2 * Math.PI * 48;

  return (
    <div ref={hostRef} className="orb-persona-host">
      <div
        className={`hero-orb-wrap ${isGenerating ? 'active' : ''} ${holding ? 'is-holding' : ''}`}
        onPointerDown={handleOrbPointerDown}
        onContextMenu={(e) => {
          e.preventDefault();
          const next = !menuOpen;
          menuOpenRef.current = next;
          setMenuOpen(next);
        }}
        title="Touch and hold orb to switch MIRAI persona mode"
      >
        <div className="orb-hud-reticle" aria-hidden="true" />

        {holding && !menuOpen && (
          <svg
            className="orb-hold-ring"
            viewBox="0 0 100 100"
            aria-hidden="true"
          >
            <circle
              cx="50"
              cy="50"
              r="48"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="1.8"
            />
            <circle
              ref={progressCircleRef}
              cx="50"
              cy="50"
              r="48"
              fill="none"
              stroke={currentPersona.accent}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference}
              transform="rotate(-90 50 50)"
            />
          </svg>
        )}

        {children}

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              className="persona-orbit-layer"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.88 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {PERSONA_ORDER.map((id, idx) => {
                const cfg = PERSONAS[id];
                const Icon = PERSONA_ICONS[id] || Sparkles;
                const rad = (ORBIT_ANGLES[idx] * Math.PI) / 180;
                const x = Math.round(Math.cos(rad) * radius);
                const y = Math.round(Math.sin(rad) * radius);
                const isSelected = persona === id;
                const isHovered = hoveredId === id;
                return (
                  <button
                    key={id}
                    ref={(el) => {
                      nodeRefs.current[id] = el;
                    }}
                    type="button"
                    className={`persona-orbit-node ${isSelected ? 'selected' : ''} ${isHovered ? 'hovered' : ''}`}
                    style={{
                      transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${isHovered ? 1.15 : 1})`,
                      '--p-accent': cfg.accent,
                      '--p-bg': cfg.badgeBg,
                    }}
                    onPointerEnter={() => {
                      hoveredRef.current = id;
                      setHoveredId(id);
                    }}
                    onPointerLeave={() => {
                      hoveredRef.current = null;
                      setHoveredId(null);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      activatePersona(id);
                    }}
                    aria-label={`${cfg.label} persona${isSelected ? ' (click to reset to Casual)' : ''}`}
                  >
                    <Icon size={14} />
                    <span>{cfg.label}</span>
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {(menuOpen || persona !== 'casual') && (
        <button
          type="button"
          className={`persona-status-chip ${persona !== 'casual' ? 'custom' : ''}`}
          style={{ '--p-accent': currentPersona.accent, '--p-bg': currentPersona.badgeBg }}
          onClick={handleBadgeClick}
          title={
            persona !== 'casual'
              ? `Click to deactivate ${currentPersona.label} and return to Casual`
              : 'Hold the orb or click to pick a persona'
          }
        >
          <span className="persona-chip-dot" aria-hidden="true" />
          <span>
            {persona !== 'casual' ? (
              <>
                <strong>{currentPersona.label}</strong> · Click to reset
              </>
            ) : (
              'Select Persona Mode'
            )}
          </span>
        </button>
      )}
    </div>
  );
}

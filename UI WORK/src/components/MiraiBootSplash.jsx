import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import MiraiOrb from './MiraiOrb';
import { getSavedOrbDesign } from '../services/miraiOrbDesigns';

const HEX_COUNT = 10;
const HEX_RADIUS = 7;

export default function MiraiBootSplash({ theme = 'red', onComplete }) {
  const [progress, setProgress] = useState(0);
  const splashRef = useRef(null);
  const hexRefs = useRef([]);
  const targetRef = useRef({ x: -100, y: -100, active: false });
  const shellsRef = useRef(
    Array.from({ length: HEX_COUNT }, (_, i) => ({
      x: -100,
      y: -100,
      vx: 0,
      vy: 0,
      angle: i * 36,
      lag: 0.08 + i * 0.02,
    }))
  );
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  // GPU-only hex particle trail attached directly to the splash overlay container.
  useEffect(() => {
    const splash = splashRef.current;
    if (!splash) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;

    const onMove = (e) => {
      targetRef.current = { x: e.clientX, y: e.clientY, active: true };
    };
    const onLeave = () => {
      targetRef.current.active = false;
    };

    splash.addEventListener('pointermove', onMove, { passive: true });
    splash.addEventListener('pointerleave', onLeave, { passive: true });

    let raf = 0;
    const animate = () => {
      const target = targetRef.current;
      const shells = shellsRef.current;
      for (let i = 0; i < shells.length; i += 1) {
        const s = shells[i];
        const el = hexRefs.current[i];
        if (!el) continue;
        if (!target.active) {
          el.style.opacity = '0';
          continue;
        }
        if (s.x < -50) {
          s.x = target.x;
          s.y = target.y;
        }
        s.vx = (s.vx + (target.x - s.x) * s.lag * 0.45) * 0.84;
        s.vy = (s.vy + (target.y - s.y) * s.lag * 0.45) * 0.84;
        s.x += s.vx;
        s.y += s.vy;
        s.angle = (s.angle + 1.4 + i * 0.15) % 360;
        el.style.opacity = String((1 - i * 0.08).toFixed(2));
        el.style.transform = `translate3d(${(s.x - HEX_RADIUS).toFixed(1)}px, ${(s.y - HEX_RADIUS).toFixed(1)}px, 0) rotate(${s.angle.toFixed(1)}deg)`;
      }
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      splash.removeEventListener('pointermove', onMove);
      splash.removeEventListener('pointerleave', onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    const startedAt = performance.now();
    const duration = 6000;
    const timer = window.setInterval(() => {
      const next = Math.min(100, Math.floor(((performance.now() - startedAt) / duration) * 100));
      setProgress(next);
      if (next >= 100) {
        window.clearInterval(timer);
        onCompleteRef.current?.();
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, []);

  const status =
    progress < 28
      ? 'Preparing your workspace'
      : progress < 56
      ? 'Loading your preferences'
      : progress < 84
      ? 'Checking available connections'
      : 'Opening your home screen';

  return (
    <motion.div
      ref={splashRef}
      className="mirai-boot-splash"
      data-theme={theme}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      role="status"
      aria-label="Starting MIRAI"
    >
      <div className="hex-trail-layer" aria-hidden="true">
        {Array.from({ length: HEX_COUNT }, (_, i) => (
          <div
            key={i}
            ref={(node) => {
              hexRefs.current[i] = node;
            }}
            className="mirai-hex-shell"
            style={{ opacity: 0 }}
          >
            <svg viewBox="0 0 14 14" width="14" height="14">
              <polygon
                points="7,1 12.124,3.5 12.124,10.5 7,13 1.876,10.5 1.876,3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
              />
            </svg>
          </div>
        ))}
      </div>

      <div className="mirai-boot-center">
        <motion.div
          className="mirai-boot-orb"
          initial={{ scale: 0.68, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="mirai-boot-ring outer" aria-hidden="true" />
          <span className="mirai-boot-ring inner" aria-hidden="true" />
          <MiraiOrb design={getSavedOrbDesign()} size={168} theme={theme} isActive />
        </motion.div>

        <motion.div
          className="mirai-boot-wordmark"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
        >
          MIRAI
        </motion.div>

        <motion.div
          className="mirai-boot-status"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.28 }}
        >
          {status}
        </motion.div>

        <div className="mirai-boot-progress-row">
          <div
            className="mirai-boot-track"
            role="progressbar"
            aria-label="MIRAI startup progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <motion.div className="mirai-boot-bar" animate={{ scaleX: progress / 100 }} />
          </div>
          <span className="mirai-boot-percent">{progress}%</span>
        </div>
      </div>
    </motion.div>
  );
}

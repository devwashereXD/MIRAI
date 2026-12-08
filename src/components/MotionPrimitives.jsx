import React, { useRef, useState, useEffect } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';

/**
 * Magnetic wrapper inspired by ibelick/motion-primitives.
 * Pulls interactive controls gently toward the cursor on hover.
 */
export function Magnetic({ children, intensity = 0.35, range = 90 }) {
  const ref = useRef(null);
  const [hovered, setHovered] = useState(false);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, { stiffness: 180, damping: 16, mass: 0.25 });
  const springY = useSpring(y, { stiffness: 180, damping: 16, mass: 0.25 });

  useEffect(() => {
    const onMove = (e) => {
      if (!ref.current || !hovered) return;
      const rect = ref.current.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width / 2);
      const dy = e.clientY - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy);
      if (dist <= range) {
        const factor = (1 - dist / range) * intensity;
        x.set(dx * factor);
        y.set(dy * factor);
      } else {
        x.set(0);
        y.set(0);
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [hovered, intensity, range, x, y]);

  return (
    <motion.div
      ref={ref}
      style={{ x: springX, y: springY, display: 'inline-flex' }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => {
        setHovered(false);
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * AuroraText inspired by akaieuan/trickle-UI-kit.
 * Pure-CSS animated gradient sweep across key display words.
 */
export function AuroraText({
  children,
  colors = ['#ffffff', '#ff7b47', '#ff2a1f', '#ffb38a'],
  duration = 6500,
  className = '',
}) {
  return (
    <span
      className={`aurora-text ${className}`}
      style={{
        backgroundImage: `linear-gradient(120deg, ${colors.join(', ')})`,
        animationDuration: `${duration}ms`,
      }}
    >
      {children}
    </span>
  );
}

/**
 * BorderTrail inspired by ibelick/motion-primitives.
 * Smooth luminous highlight orbiting along a rounded container border.
 */
export function BorderTrail({ size = 56, duration = 4.5 }) {
  return (
    <div className="border-trail-mask" aria-hidden="true">
      <motion.div
        className="border-trail-beam"
        style={{
          width: size,
          offsetPath: `rect(0 auto auto 0 round ${size}px)`,
        }}
        animate={{ offsetDistance: ['0%', '100%'] }}
        transition={{ repeat: Infinity, duration, ease: 'linear' }}
      />
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

// Persistent hex shells that trail the pointer across the entire app
const HEX_COUNT = 14;
const HEX_RADIUS = 7;

export default function HexTrail() {
  const [shells, setShells] = useState([]);
  const frameRef = useRef(null);
  const targetRef = useRef({ x: 0, y: 0 });
  const lagRef = useRef([]);

  useEffect(() => {
    const onMove = (e) => {
      targetRef.current = { x: e.clientX, y: e.clientY };
    };

    window.addEventListener('pointermove', onMove);

    // Initialize lag factors once
    for (let i = 0; i < HEX_COUNT; i++) {
      lagRef.current[i] = 0.06 + i * 0.018;
    }

    // Initialize shells state
    const initialShells = Array.from({ length: HEX_COUNT }, () => ({ x: 0, y: 0, vx: 0, vy: 0 }));
    setShells(initialShells);

    let raf = 0;
    const animate = () => {
      const target = targetRef.current;
      setShells(prev => prev.map((shell, i) => {
        const lag = lagRef.current[i];
        const vx = shell.vx + (target.x - shell.x) * lag * 0.4;
        const vy = shell.vy + (target.y - shell.y) * lag * 0.4;
        const dampedVx = vx * 0.88;
        const dampedVy = vy * 0.88;
        return {
          x: shell.x + dampedVx,
          y: shell.y + dampedVy,
          vx: dampedVx,
          vy: dampedVy,
        };
      }));
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);
    frameRef.current = raf;

    return () => {
      window.removeEventListener('pointermove', onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      className="hex-trail-layer"
      aria-hidden="true"
      style={{ pointerEvents: 'none', position: 'fixed', inset: 0, zIndex: 9999 }}
    >
      {shells.map((shell, i) =>
        shell && (
          <motion.div
            key={i}
            className="mirai-hex-shell"
            style={{
              left: shell.x - HEX_RADIUS,
              top: shell.y - HEX_RADIUS,
              opacity: 1 - i * 0.06,
            }}
            animate={{ rotate: 360 }}
            transition={{ duration: 4 + i * 0.3, repeat: Infinity, ease: 'linear' }}
          >
            <svg viewBox="0 0 14 14" width="14" height="14">
              <polygon
                points="7,1 12.124,3.5 12.124,10.5 7,13 1.876,10.5 1.876,3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
              />
            </svg>
          </motion.div>
        )
      )}
    </div>
  );
}
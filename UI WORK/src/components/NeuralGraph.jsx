import React, { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';

const THEME_HEX = {
  red: { node: '#ff4d2e', link: 'rgba(255, 75, 45, 0.28)', core: '#ff2a1f' },
  blue: { node: '#46d6ff', link: 'rgba(70, 214, 255, 0.28)', core: '#147eff' },
  fusion: { node: '#c084fc', link: 'rgba(165, 115, 255, 0.3)', core: '#ff3526' },
};

/**
 * Hidden-by-default Obsidian-inspired Neural Knowledge Graph drawer/overlay.
 */
export default function NeuralGraph({ threads = [], theme = 'red', onClose }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = 480;
    const height = 340;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pal = THEME_HEX[theme] || THEME_HEX.red;
    const cx = width / 2;
    const cy = height / 2;

    const labels = [
      'MIRAI CORE',
      ...threads.map((t) => t.title.slice(0, 18)),
      'Singularity',
      'Hex Armor',
      'Last30Days',
      'Obsidian Vault',
    ];

    const nodes = labels.map((label, i) => {
      if (i === 0) return { label, x: cx, y: cy, r: 9, angle: 0, dist: 0, speed: 0 };
      const angle = (i / (labels.length - 1)) * Math.PI * 2;
      const dist = 78 + (i % 3) * 32;
      return {
        label,
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist,
        r: 4.5,
        angle,
        dist,
        speed: 0.14 + (i % 3) * 0.05,
      };
    });

    let t = 0;
    let animId;
    const loop = () => {
      t += 0.016;
      ctx.clearRect(0, 0, width, height);

      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        const a = n.angle + t * n.speed;
        n.x = cx + Math.cos(a) * n.dist;
        n.y = cy + Math.sin(a) * n.dist * 0.78;
      }

      // Edges
      ctx.strokeStyle = pal.link;
      ctx.lineWidth = 1;
      for (let i = 1; i < nodes.length; i++) {
        ctx.beginPath();
        ctx.moveTo(nodes[0].x, nodes[0].y);
        ctx.lineTo(nodes[i].x, nodes[i].y);
        ctx.stroke();

        if (i + 1 < nodes.length && i % 2 === 1) {
          ctx.beginPath();
          ctx.moveTo(nodes[i].x, nodes[i].y);
          ctx.lineTo(nodes[i + 1].x, nodes[i + 1].y);
          ctx.stroke();
        }
      }

      // Nodes & labels
      nodes.forEach((n, idx) => {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = idx === 0 ? pal.core : pal.node;
        ctx.shadowColor = pal.core;
        ctx.shadowBlur = idx === 0 ? 14 : 8;
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.fillStyle = 'rgba(255,255,255,0.78)';
        ctx.font = idx === 0 ? '600 11px Inter, sans-serif' : '400 10.5px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(n.label, n.x, n.y + n.r + 13);
      });

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [threads, theme]);

  return (
    <motion.div
      className="cmd-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="graph-modal"
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ duration: 0.25 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="graph-header">
          <span>Neural Knowledge Graph</span>
          <button
            type="button"
            className="icon-btn small"
            onClick={onClose}
            aria-label="Close graph"
          >
            <X size={14} />
          </button>
        </div>
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: 'auto', display: 'block' }}
        />
      </motion.div>
    </motion.div>
  );
}

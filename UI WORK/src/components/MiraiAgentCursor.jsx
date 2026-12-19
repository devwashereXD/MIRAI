import { useEffect, useRef, useState } from 'react';

export function dispatchAgentCursor({ target, label = '', x, y, click = true } = {}) {
  try {
    window.dispatchEvent(
      new CustomEvent('mirai:agent-cursor', { detail: { target, label, x, y, click } })
    );
  } catch {
    /* ignore non-browser env */
  }
}

export default function MiraiAgentCursor({ enabled = true }) {
  const [cursor, setCursor] = useState({
    visible: false,
    x: 160,
    y: 120,
    label: '',
    clicking: false,
  });
  const hideTimerRef = useRef(null);
  const clickTimerRef = useRef(null);

  useEffect(() => {
    if (!enabled) return undefined;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;

    const handleMove = (evt) => {
      const detail = evt?.detail || {};
      let nx = typeof detail.x === 'number' ? detail.x : window.innerWidth * 0.5;
      let ny = typeof detail.y === 'number' ? detail.y : 64;
      if (detail.target) {
        const el =
          typeof detail.target === 'string'
            ? document.querySelector(detail.target)
            : detail.target;
        if (el && typeof el.getBoundingClientRect === 'function') {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 || rect.height > 0) {
            nx = Math.round(rect.left + rect.width * 0.5);
            ny = Math.round(rect.top + rect.height * 0.5);
          }
        }
      }
      nx = Math.max(18, Math.min(window.innerWidth - 18, nx));
      ny = Math.max(18, Math.min(window.innerHeight - 18, ny));

      setCursor({
        visible: true,
        x: nx,
        y: ny,
        label: String(detail.label || '').slice(0, 32),
        clicking: false,
      });

      clearTimeout(clickTimerRef.current);
      clearTimeout(hideTimerRef.current);
      if (detail.click !== false) {
        clickTimerRef.current = setTimeout(() => {
          setCursor((prev) => ({ ...prev, clicking: true }));
        }, 320);
      }
      hideTimerRef.current = setTimeout(() => {
        setCursor((prev) => ({ ...prev, visible: false, clicking: false }));
      }, 1550);
    };

    window.addEventListener('mirai:agent-cursor', handleMove);
    return () => {
      window.removeEventListener('mirai:agent-cursor', handleMove);
      clearTimeout(clickTimerRef.current);
      clearTimeout(hideTimerRef.current);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      className={`mirai-agent-cursor ${cursor.visible ? 'visible' : ''} ${cursor.clicking ? 'clicking' : ''}`}
      style={{ transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)` }}
      aria-hidden="true"
    >
      <span className="mirai-agent-cursor-ring" />
      <svg className="mirai-agent-cursor-arrow" width="18" height="20" viewBox="0 0 18 20" fill="none">
        <path
          d="M2.2 1.8L15.4 9.2L9.3 10.6L6.6 17.2L2.2 1.8Z"
          fill="var(--accent-bright)"
          stroke="#050507"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
      {cursor.label && <span className="mirai-agent-cursor-label">{cursor.label}</span>}
    </div>
  );
}

import { useEffect, useMemo, useState, useRef, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, RotateCcw } from 'lucide-react';
import { resolveBackendBase } from '../services/miraiApiBase';

const STORAGE_KEY = 'mirai-system-pulse-pos-v2';

function clampOffsets(x, y, el) {
  if (typeof window === 'undefined' || !el) return { x, y };
  const rect = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const minX = -(rect.left - x) + 8;
  const maxX = vw - (rect.right - x) - 8;
  const minY = -(rect.top - y) + 8;
  const maxY = vh - (rect.bottom - y) - 8;
  return {
    x: Math.round(Math.min(Math.max(x, Math.min(minX, maxX)), Math.max(minX, maxX))),
    y: Math.round(Math.min(Math.max(y, Math.min(minY, maxY)), Math.max(minY, maxY))),
  };
}

function buildEcgPoints(mode) {
  if (mode === 'offline') return '0,12 200,12';
  const amp = mode === 'heavy' ? 10.5 : mode === 'warning' ? 8.5 : 7;
  const cycles = mode === 'heavy' ? 3 : 2;
  const pts = [];
  for (let x = 0; x <= 200; x += 2.5) {
    const phase = ((x / 200) * cycles) % 1;
    const pWave = Math.exp(-Math.pow((phase - 0.28) / 0.06, 2)) * amp * 0.22;
    const qDip = -Math.exp(-Math.pow((phase - 0.39) / 0.025, 2)) * amp * 0.22;
    const rPeak = Math.exp(-Math.pow((phase - 0.44) / 0.03, 2)) * amp;
    const sDip = -Math.exp(-Math.pow((phase - 0.49) / 0.028, 2)) * amp * 0.35;
    const tWave = Math.exp(-Math.pow((phase - 0.64) / 0.075, 2)) * amp * 0.3;
    const y = 12 - (pWave + qDip + rPeak + sDip + tWave);
    pts.push(`${x.toFixed(1)},${Math.max(1.2, Math.min(22.8, y)).toFixed(2)}`);
  }
  return pts.join(' ');
}

export default function SystemPulse({ floating = false, apiBase }) {
  const [health, setHealth] = useState(null);
  const [activity, setActivity] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [latencyMs, setLatencyMs] = useState(null);
  const [pos, setPos] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return parsed;
        }
      }
    } catch {}
    return { x: 0, y: 0 };
  });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const latestPosRef = useRef(pos);
  const cardRef = useRef(null);

  useEffect(() => {
    latestPosRef.current = pos;
  }, [pos]);

  const savePos = useCallback((nextPos) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextPos));
    } catch {}
  }, []);

  useEffect(() => {
    if (!floating) return undefined;
    const reclamp = () => {
      const el = cardRef.current;
      if (!el) return;
      const cur = latestPosRef.current;
      if (cur.x === 0 && cur.y === 0) return;
      const next = clampOffsets(cur.x, cur.y, el);
      if (next.x !== cur.x || next.y !== cur.y) {
        setPos(next);
        savePos(next);
      }
    };
    const raf = requestAnimationFrame(reclamp);
    window.addEventListener('resize', reclamp, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', reclamp);
    };
  }, [floating, expanded, savePos]);

  useEffect(() => {
    const onOpenPulse = () => setExpanded(true);
    window.addEventListener('mirai:expand-pulse', onOpenPulse);
    return () => window.removeEventListener('mirai:expand-pulse', onOpenPulse);
  }, []);

  useEffect(() => {
    let alive = true;
    const base = resolveBackendBase(apiBase);
    const load = async () => {
      const started = performance.now();
      try {
        const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2500) });
        if (alive) setLatencyMs(performance.now() - started);
        setHealth(alive && res.ok ? await res.json() : null);
      } catch {
        if (alive) {
          setHealth(null);
          setLatencyMs(performance.now() - started);
        }
      }
      try {
        const res = await fetch(`${base}/api/activity`, { signal: AbortSignal.timeout(2500) });
        if (alive && res.ok) setActivity(await res.json());
      } catch {
        /* activity optional */
      }
    };
    load();
    const timer = setInterval(load, 6000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [apiBase]);

  // Group repeated active-window titles cleanly so the list stays scannable.
  const apps = useMemo(() => {
    if (!activity?.ok) return [];
    const raw = (activity.samples || []).slice(-18).reverse();
    const grouped = [];
    for (const s of raw) {
      const name = String(s?.app || '').trim();
      if (!name) continue;
      const last = grouped[grouped.length - 1];
      if (last && last.app === name) {
        last.count += 1;
      } else {
        grouped.push({ app: name, count: 1 });
      }
      if (grouped.length >= 4) break;
    }
    return grouped;
  }, [activity]);

  const cpuLoad = health?.telemetry?.cpu_percent;
  const loadScore =
    typeof cpuLoad === 'number'
      ? cpuLoad
      : latencyMs == null
      ? null
      : latencyMs > 800
      ? 85
      : latencyMs > 300
      ? 55
      : 20;
  const pulseMode = !health
    ? 'offline'
    : loadScore != null && loadScore >= 75
    ? 'heavy'
    : loadScore != null && loadScore >= 45
    ? 'warning'
    : 'normal';

  const ecgPoints = useMemo(() => buildEcgPoints(pulseMode), [pulseMode]);

  const onPointerDown = useCallback(
    (e) => {
      if (!floating) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('button')) return;
      setDragging(true);
      dragStartRef.current = {
        x: e.clientX - latestPosRef.current.x,
        y: e.clientY - latestPosRef.current.y,
      };
      e.preventDefault();
    },
    [floating]
  );

  useEffect(() => {
    if (!dragging) return undefined;
    const onPointerMove = (e) => {
      const rawX = e.clientX - dragStartRef.current.x;
      const rawY = e.clientY - dragStartRef.current.y;
      setPos(clampOffsets(rawX, rawY, cardRef.current));
    };
    const onPointerUp = () => {
      setDragging(false);
      savePos(latestPosRef.current);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [dragging, savePos]);

  const resetPosition = () => {
    const zero = { x: 0, y: 0 };
    setPos(zero);
    savePos(zero);
  };

  const cardStyle =
    floating && (pos.x !== 0 || pos.y !== 0)
      ? { transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }
      : undefined;

  return (
    <div
      ref={cardRef}
      className={`system-pulse-card pulse-${pulseMode} ${floating ? 'system-pulse-floating' : ''} ${
        floating && !expanded ? 'collapsed' : ''
      } ${dragging ? 'dragging' : ''}`}
      id="system-pulse"
      aria-label="System pulse"
      style={cardStyle}
      onPointerDown={onPointerDown}
    >
      <div className="system-pulse-head-row">
        <button
          type="button"
          className="system-pulse-head system-pulse-toggle"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label="Toggle system pulse details"
          title="System Pulse — click to expand/collapse (drag card to move)"
        >
          <Activity size={13} />
          <span>System Pulse</span>
          <span className={`system-pulse-dot ${health ? 'on' : 'off'}`} aria-hidden="true" />
        </button>
        {floating && expanded && (pos.x !== 0 || pos.y !== 0) && (
          <button
            type="button"
            className="system-pulse-reset"
            onClick={resetPosition}
            aria-label="Reset pulse position"
            title="Snap back to top-left corner"
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>

      <svg className="ecg-line" viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true">
        <polyline className="ecg-base" points={ecgPoints} />
        <polyline className="ecg-runner" points={ecgPoints} />
      </svg>

      <AnimatePresence initial={false}>
        {(!floating || expanded) && (
          <motion.div
            key="pulse-body"
            className="system-pulse-body"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="system-pulse-rows">
              <div>
                <span>Backend</span>
                <strong>{health ? 'Online' : 'Offline'}</strong>
              </div>
              <div>
                <span>Skills</span>
                <strong>{health?.skills_count ?? '—'}</strong>
              </div>
              <div>
                <span>Engine</span>
                <strong>{health?.engine ?? '—'}</strong>
              </div>
              <div>
                <span>Telegram</span>
                <strong>{health ? (health.telegram_enabled ? 'On' : 'Off') : '—'}</strong>
              </div>
            </div>
            {activity && !activity.ok ? (
              <div className="system-pulse-note">Recent apps hidden — telemetry is off.</div>
            ) : apps.length ? (
              <div className="system-pulse-apps">
                {apps.map((item, idx) => (
                  <div key={idx} className="system-pulse-app mr-row" title={item.app}>
                    <span className="pulse-app-name">{item.app}</span>
                    {item.count > 1 && <span className="pulse-app-count">×{item.count}</span>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="system-pulse-note">No recent app activity yet.</div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

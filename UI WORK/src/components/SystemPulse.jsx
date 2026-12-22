import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Activity } from 'lucide-react';
import { resolveBackendBase } from '../services/miraiApiBase';

function buildEcgPoints(mode, loadScore = 20, phaseOffset = 0) {
  if (mode === 'offline') return '0,12 200,12';
  const normalized = Math.max(0, Math.min(100, Number(loadScore ?? 20))) / 100;
  const baseAmp = mode === 'heavy' ? 9.6 : mode === 'warning' ? 8.0 : 6.4;
  const amp = Math.min(11.0, baseAmp + normalized * 2.2);
  const cycles = mode === 'heavy' ? 3 : normalized > 0.5 ? 2.5 : 2;
  const pts = [];
  for (let x = 0; x <= 200; x += 2.5) {
    const phase = ((x / 200) * cycles + phaseOffset) % 1;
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

  useEffect(() => {
    const onOpenPulse = () => setExpanded(true);
    window.addEventListener('mirai:expand-pulse', onOpenPulse);
    return () => window.removeEventListener('mirai:expand-pulse', onOpenPulse);
  }, []);

  useEffect(() => {
    let alive = true;
    let failStreak = 0;
    const base = resolveBackendBase(apiBase);
    const load = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const started = performance.now();
      let nextHealth = null;
      try {
        const res = await fetch(`${base}/health`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(2500),
        });
        if (alive) setLatencyMs(Math.round(performance.now() - started));
        if (alive && res.ok) {
          nextHealth = await res.json();
          setHealth(nextHealth);
          failStreak = 0;
        } else if (alive) {
          setHealth(null);
          failStreak += 1;
        }
      } catch {
        if (alive) {
          setHealth(null);
          setLatencyMs(Math.round(performance.now() - started));
          failStreak += 1;
        }
      }
      if (!nextHealth) return;
      try {
        const res = await fetch(`${base}/api/activity`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(2500),
        });
        if (alive && res.ok) setActivity(await res.json());
      } catch {
        /* activity optional */
      }
    };
    load();
    let timer = 0;
    const schedule = () => {
      const delay = failStreak ? Math.min(30000, 2500 * 2 ** Math.min(failStreak, 4)) : 2500;
      timer = setTimeout(async () => {
        await load();
        if (alive) schedule();
      }, delay);
    };
    schedule();
    const onRefresh = () => load();
    const onVis = () => {
      if (document.visibilityState === 'visible') load();
    };
    window.addEventListener('mirai:health-refresh', onRefresh);
    window.addEventListener('focus', onRefresh);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener('mirai:health-refresh', onRefresh);
      window.removeEventListener('focus', onRefresh);
      document.removeEventListener('visibilitychange', onVis);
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
  const ramLoad = health?.telemetry?.ram_percent;
  const diskLoad = health?.telemetry?.disk_percent;
  const hasHardwareTelemetry = typeof cpuLoad === 'number' || typeof ramLoad === 'number';
  const loadScore = hasHardwareTelemetry
    ? Math.max(Number(cpuLoad || 0), Number(ramLoad || 0) * 0.85)
    : latencyMs == null
    ? 20
    : latencyMs > 800
    ? 85
    : latencyMs > 280
    ? 55
    : Math.min(40, Math.max(12, Math.round(latencyMs / 6)));
  const killSwitchOn = Boolean(health?.kill_switch);
  const nimReady = health ? health.nim_ready !== false : false;
  const pulseMode = !health
    ? 'offline'
    : killSwitchOn || loadScore >= 75
    ? 'heavy'
    : !nimReady || loadScore >= 45
    ? 'warning'
    : 'normal';

  const sweepDuration =
    pulseMode === 'offline'
      ? 0
      : Math.max(0.85, Math.min(1.75, 1.7 - (Math.min(100, loadScore) / 100) * 0.85));
  const phaseOffset = health ? ((health.memory_entries || 0) % 5) * 0.04 : 0;
  const ecgPoints = useMemo(
    () => buildEcgPoints(pulseMode, loadScore, phaseOffset),
    [pulseMode, loadScore, phaseOffset]
  );

  const backendStatusLabel = !health
    ? 'Offline'
    : killSwitchOn
    ? 'Kill Switch'
    : !nimReady
    ? 'NIM Standby'
    : latencyMs != null
    ? `Online · ${latencyMs} ms`
    : 'Online';

  const cardStyle = sweepDuration ? { '--ecg-duration': `${sweepDuration.toFixed(2)}s` } : undefined;

  return (
    <div
      className={`system-pulse-card pulse-${pulseMode} ${floating ? 'system-pulse-floating' : ''} ${
        floating && !expanded ? 'collapsed' : ''
      }`}
      id="system-pulse"
      aria-label="System pulse"
      style={cardStyle}
    >
      <div className="system-pulse-head-row">
        <button
          type="button"
          className="system-pulse-head system-pulse-toggle"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label="Toggle system pulse details"
          title="System status — tap to show or hide"
        >
          <Activity size={13} className={health ? 'pulse-activity-icon' : ''} />
          <span>System</span>
          {floating && !expanded && (
            <svg className="ecg-line ecg-inline" viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true">
              <polyline className="ecg-base" points={ecgPoints} />
              <polyline className="ecg-runner" points={ecgPoints} />
            </svg>
          )}
          {health && (
            <span className="pulse-latency-badge">
              {typeof cpuLoad === 'number' ? `${Math.round(cpuLoad)}%` : latencyMs != null ? `${latencyMs}ms` : ''}
            </span>
          )}
          <span className={`system-pulse-dot ${health ? 'on' : 'off'}`} aria-hidden="true" />
        </button>
      </div>

      {(!floating || expanded) && (
        <svg className="ecg-line" viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true">
          <polyline className="ecg-base" points={ecgPoints} />
          <polyline className="ecg-glow" points={ecgPoints} />
          <polyline className="ecg-runner" points={ecgPoints} />
        </svg>
      )}

      <AnimatePresence initial={false}>
        {(!floating || expanded) && (
          <motion.div
            key="pulse-body"
            className="system-pulse-body"
            initial={{ opacity: 0, height: 0, y: -4 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            style={{ overflow: 'hidden' }}
          >
            <div className="system-pulse-rows">
              <div>
                <span>Backend</span>
                <strong>{backendStatusLabel}</strong>
              </div>
              <div>
                <span>Skills · Brain</span>
                <strong>
                  {health ? `${health.skills_count ?? 0} · ${health.active_brain ?? 'normal'}` : '—'}
                </strong>
              </div>
              <div>
                <span>Engine</span>
                <strong>{health?.engine ?? '—'}</strong>
              </div>
              <div>
                <span>Memory · TG</span>
                <strong>
                  {health
                    ? `${health.memory_entries ?? 0} · ${health.telegram_enabled ? 'On' : 'Off'}`
                    : '—'}
                </strong>
              </div>
            </div>
            {health?.telemetry && (
              <div className="system-pulse-meters">
                {typeof cpuLoad === 'number' && (
                  <div className="system-pulse-meter">
                    <div className="system-pulse-meter-head">
                      <span>CPU</span>
                      <strong>{Math.round(cpuLoad)}%</strong>
                    </div>
                    <div className="system-pulse-meter-track">
                      <div
                        className="system-pulse-meter-fill"
                        style={{ transform: `scaleX(${Math.max(0.03, Math.min(1, cpuLoad / 100))})` }}
                      />
                    </div>
                  </div>
                )}
                {typeof ramLoad === 'number' && (
                  <div className="system-pulse-meter">
                    <div className="system-pulse-meter-head">
                      <span>RAM</span>
                      <strong>
                        {health.telemetry.ram_used_gb != null
                          ? `${health.telemetry.ram_used_gb}/${health.telemetry.ram_total_gb} GB`
                          : `${Math.round(ramLoad)}%`}
                      </strong>
                    </div>
                    <div className="system-pulse-meter-track">
                      <div
                        className="system-pulse-meter-fill"
                        style={{ transform: `scaleX(${Math.max(0.03, Math.min(1, ramLoad / 100))})` }}
                      />
                    </div>
                  </div>
                )}
                {typeof diskLoad === 'number' && (
                  <div className="system-pulse-meter">
                    <div className="system-pulse-meter-head">
                      <span>Disk</span>
                      <strong>{Math.round(diskLoad)}%</strong>
                    </div>
                    <div className="system-pulse-meter-track">
                      <div
                        className="system-pulse-meter-fill"
                        style={{ transform: `scaleX(${Math.max(0.03, Math.min(1, diskLoad / 100))})` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
            {activity && !activity.ok ? (
              <div className="system-pulse-note">Recent apps &amp; hardware vitals hidden — telemetry is off.</div>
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
              <div className="system-pulse-note">
                {health ? 'No recent app activity yet.' : 'Local backend offline — waiting for connection.'}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Star, Info, Volume2, Mic } from 'lucide-react';
import { resolveBackendBase } from '../services/miraiApiBase';

const LED_COLORS = { green: '#22c55e', amber: '#f59e0b', red: '#ef4444', gray: '#6b7280' };
const PROVIDER_SHORT = { nvidia: 'NV', openrouter: 'OR', gemini: 'GM', omniroute: 'OM' };

function fmtWin(n) {
  if (!n) return '—';
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
}

/**
 * Dark model/voice switcher synced with the backend switcher settings.
 * kind="chat": searchable grouped model list with health LEDs + starred pins.
 * kind="tts":  Edge (default) / Gemini / Auto-free chips.
 * kind="stt":  Auto-free / Browser chips.
 */
export default function ModelSwitcher({ apiBase, kind = 'chat', value = '', onChange, onTtsChange, sttMode = 'auto', onSttChange }) {
  const base = resolveBackendBase(apiBase);
  const [providers, setProviders] = useState([]);
  const [health, setHealth] = useState({});
  const [starred, setStarred] = useState([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [modelsRes, healthRes, switchRes] = await Promise.all([
        fetch(`${base}/api/nim/models`).catch(() => null),
        fetch(`${base}/api/providers/health`).catch(() => null),
        fetch(`${base}/api/settings/switchers`).catch(() => null),
      ]);
      if (modelsRes?.ok) {
        const data = await modelsRes.json();
        if (Array.isArray(data.providers)) setProviders(data.providers);
      }
      if (healthRes?.ok) {
        const data = await healthRes.json();
        if (data.providers) setHealth(data.providers);
      }
      if (switchRes?.ok) {
        const data = await switchRes.json();
        if (Array.isArray(data.switchers?.starred)) setStarred(data.switchers.starred);
      }
    } finally {
      setLoading(false);
    }
  }, [base]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const refresh = async () => {
    setLoading(true);
    try {
      await fetch(`${base}/api/nim/models/refresh`, { method: 'POST' }).catch(() => null);
      await fetch(`${base}/api/providers/health/check`, { method: 'POST' }).catch(() => null);
      await loadAll();
    } finally {
      setLoading(false);
    }
  };

  const toggleStar = async (key) => {
    setStarred((prev) => {
      const next = prev.includes(key) ? prev.filter((s) => s !== key) : [...prev, key];
      fetch(`${base}/api/settings/switchers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ switchers: { starred: next } }),
      }).catch(() => null);
      return next;
    });
  };

  const redOnes = Object.entries(health).filter(([, v]) => v?.led === 'red');

  const allModels = useMemo(
    () =>
      providers.flatMap((p) =>
        (p.models || [])
          .filter((m) => !m.capability || m.capability.includes(kind === 'vision' ? 'vision' : 'chat'))
          .map((m) => ({ ...m, providerId: p.id, providerLabel: p.label }))
      ),
    [providers, kind]
  );
  const filtered = query.trim()
    ? allModels.filter((m) => m.id.toLowerCase().includes(query.trim().toLowerCase()))
    : allModels;
  const current = allModels.find((m) => (value ? `${m.providerId}|${m.id}` === value || m.id === value : false));

  if (kind === 'tts') {
    return (
      <div className="model-switcher" role="group" aria-label="Voice provider">
        <div className="model-provider-pills">
          <button type="button" className={`presetup-chip ${value === 'edge' ? 'active' : ''}`} onClick={() => onTtsChange?.('edge')}>
            <Volume2 size={12} /> Edge TTS (Default)
          </button>
          <button
            type="button"
            className={`presetup-chip ${value === 'gemini' ? 'active' : ''}`}
            onClick={() => onTtsChange?.('gemini')}
            title="Google Gemini voices (server key)"
          >
            <Volume2 size={12} /> Gemini Voice
          </button>
          <button type="button" className={`presetup-chip ${value === 'auto:free-tts' ? 'active' : ''}`} onClick={() => onTtsChange?.('auto:free-tts')} title="Fish Audio free → Gemini → Edge">
            <Volume2 size={12} /> Auto (Free)
          </button>
        </div>
      </div>
    );
  }

  if (kind === 'stt') {
    return (
      <div className="model-switcher" role="group" aria-label="Speech recognition">
        <div className="model-provider-pills">
          <button type="button" className={`presetup-chip ${sttMode === 'auto' ? 'active' : ''}`} onClick={() => onSttChange?.('auto')}>
            <Mic size={12} /> Auto (Free) STT
          </button>
          <button type="button" className={`presetup-chip ${sttMode === 'browser' ? 'active' : ''}`} onClick={() => onSttChange?.('browser')}>
            <Mic size={12} /> Browser STT
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="model-switcher">
      <div className="model-provider-pills" aria-label="Provider health">
        {['nvidia', 'openrouter', 'gemini', 'omniroute'].map((pid) => (
          <span key={pid} className="model-status-chip" title={health[pid]?.detail || ''}>
            <span style={{ color: LED_COLORS[health[pid]?.led] || LED_COLORS.gray }}>●</span>{' '}
            {pid === 'nvidia' ? 'NVIDIA' : pid === 'openrouter' ? 'OpenRouter' : pid === 'omniroute' ? 'OmniRoute' : 'Gemini'}
          </span>
        ))}
        <button type="button" className="presetup-chip" onClick={refresh} disabled={loading} title="Refresh models + test keys">
          <RefreshCw size={11} className={loading ? 'pulse-icon' : ''} /> {loading ? 'Testing…' : 'Test Keys'}
        </button>
      </div>
      {redOnes.length > 0 && (
        <div className="install-hint" role="alert" style={{ color: '#f87171' }}>
          ⚠ {redOnes.map(([p]) => `${p} key invalid`).join(', ')} — replace in BACKEND/.env
        </div>
      )}
      <div className="model-select-row">
        <button
          type="button"
          className="presetup-chip"
          style={{ flex: 1, justifyContent: 'space-between' }}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          <span>{current ? `${current.providerLabel}: ${current.id}` : 'Auto (Best free model per task)'}</span>
          <span aria-hidden="true">{open ? '▴' : '▾'}</span>
        </button>
      </div>
      {open && (
        <div className="model-switcher-panel" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input
            className="cloud-field"
            style={{ width: '100%' }}
            placeholder="Search models…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search models"
          />
          <button
            type="button"
            className="presetup-chip"
            onClick={() => {
              onChange?.('nvidia', '');
              setOpen(false);
            }}
          >
            ✓ Auto (Best free model per task)
          </button>
          {providers.map((p) => {
            const rows = filtered.filter((m) => m.providerId === p.id);
            if (!rows.length) return null;
            const led = health[p.id]?.led || 'gray';
            return (
              <div key={p.id}>
                <div className="sidebar-section-label">
                  <span style={{ color: LED_COLORS[led] }}>●</span> [{PROVIDER_SHORT[p.id] || '··'}] {p.label}
                </div>
                {rows.map((m) => {
                  const key = `${m.providerId}|${m.id}`;
                  const isActive = current && current.id === m.id && current.providerId === m.providerId;
                  const info = `${m.id}\ncost: ${m.cost_tier}${m.cost_tier === 'verified_free' ? ' ($0)' : ''}${m.cost_tier === 'verified_free' && m.provider === 'nvidia' ? ' — Allowlisted' : ''}\ncontext: ${fmtWin(m.context_window)}\ntools: ${m.supports_tools ? 'yes' : 'no'} · vision: ${m.supports_vision ? 'yes' : 'no'}\navailable: ${m.available ? 'yes' : 'no'}`;
                  return (
                    <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className={`presetup-chip ${isActive ? 'active' : ''}`}
                        style={{ flex: 1, justifyContent: 'flex-start', opacity: m.available === false ? 0.45 : 1 }}
                        disabled={m.available === false}
                        onClick={() => {
                          onChange?.(m.providerId, m.id);
                          setOpen(false);
                        }}
                        title={info}
                      >
                        <span style={{ fontWeight: 800 }}>[{PROVIDER_SHORT[m.providerId] || '··'}]</span>
                        <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.25 }}>
                          <span>
                            {m.providerLabel}: {m.id} {isActive ? '✓' : ''}
                          </span>
                          {m.cost_tier === 'verified_free' && <span style={{ fontWeight: 700 }}>Free</span>}
                        </span>
                      </button>
                      <button type="button" className="presetup-chip" onClick={() => toggleStar(key)} aria-label={`Star ${m.id}`} title={info}>
                        {starred.includes(key) ? <Star size={12} fill="currentColor" /> : <Star size={12} />}
                      </button>
                      <span className="presetup-chip" title={info} aria-label={`Info about ${m.id}`}>
                        <Info size={12} />
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {!filtered.length && <p className="install-hint">No models match your search.</p>}
        </div>
      )}
    </div>
  );
}

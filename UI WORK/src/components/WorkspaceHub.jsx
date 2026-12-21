import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Bot,
  Check,
  Compass,
  Eye,
  FolderGit2,
  Globe,
  Mic,
  MousePointerClick,
  Play,
  Pause,
  RefreshCw,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import VisionPanel from './VisionPanel';
import ConnectorsPanel from './ConnectorsPanel';
import SkillStudioPanel from './SkillStudioPanel';
import ObsidianDownloader from './ObsidianDownloader';
import { resolveBackendBase } from '../services/miraiApiBase';

const HUB_TABS = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'connectors', label: 'Browser (10)', icon: Globe },
  { id: 'skill_studio', label: 'Skill Studio', icon: Sparkles },
  { id: 'vision', label: 'Screen Vision', icon: Eye },
  { id: 'agents', label: 'Agents & Autonomy', icon: Bot },
  { id: 'device', label: 'Pilot, Web & Mic', icon: MousePointerClick },
  { id: 'vault', label: 'Skills & Vault', icon: FolderGit2 },
];

export default function WorkspaceHub({
  open,
  tab = 'overview',
  onTabChange,
  onClose,
  apiBase,
  onUsePrompt,
  onOpenSettingsTab,
  onOpenBrowser,
  onOpenCamera,
}) {
  const base = resolveBackendBase(apiBase);

  const [stats, setStats] = useState(null);
  const [statsErr, setStatsErr] = useState('');
  const [channels, setChannels] = useState([]);
  const [companionNote, setCompanionNote] = useState('');

  const [agentsData, setAgentsData] = useState({ templates: [], custom: [] });
  const [autoStatus, setAutoStatus] = useState(null);
  const [approvals, setApprovals] = useState([]);
  const [runs, setRuns] = useState([]);
  const [goalInput, setGoalInput] = useState('');
  const [goalDept, setGoalDept] = useState('');
  const [autoNote, setAutoNote] = useState('');
  const [autoBusy, setAutoBusy] = useState(false);

  const [voiceStatus, setVoiceStatus] = useState(null);
  const [pilotControls, setPilotControls] = useState([]);
  const [pilotNote, setPilotNote] = useState('');
  const [fetchUrl, setFetchUrl] = useState('https://example.com');
  const [fetchResult, setFetchResult] = useState(null);
  const [fetchBusy, setFetchBusy] = useState(false);

  const [skills, setSkills] = useState([]);
  const [skillQuery, setSkillQuery] = useState('');
  const [depts, setDepts] = useState(null);
  const [selectedDept, setSelectedDept] = useState('');
  const [deptRepos, setDeptRepos] = useState([]);
  const [vaultNote, setVaultNote] = useState('');
  const [pilotText, setPilotText] = useState('');
  const [pilotResult, setPilotResult] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const fetchJson = useCallback(
    async (path, init) => {
      const res = await fetch(`${base}${path}`, init);
      return res.json().catch(() => null);
    },
    [base]
  );

  const loadOverview = useCallback(async () => {
    const [st, ch] = await Promise.all([
      fetchJson('/api/stats/overview').catch(() => null),
      fetchJson('/api/channels').catch(() => null),
    ]);
    if (st?.ok) {
      setStats(st);
      setStatsErr('');
    } else {
      setStats(null);
      setStatsErr(st?.error || 'Enable System Telemetry in Permissions for live usage overview.');
    }
    if (ch?.ok) setChannels(ch.channels || []);
  }, [fetchJson]);

  const loadAgents = useCallback(async () => {
    const [ag, st, ap, rn] = await Promise.all([
      fetchJson('/api/agents').catch(() => null),
      fetchJson('/api/agent/status').catch(() => null),
      fetchJson('/api/agent/approvals?status=pending').catch(() => null),
      fetchJson('/api/agent/runs?limit=8').catch(() => null),
    ]);
    if (ag?.ok) setAgentsData({ templates: ag.templates || [], custom: ag.custom || [] });
    if (st) setAutoStatus(st);
    if (ap?.approvals) setApprovals(ap.approvals);
    if (rn?.runs) setRuns(rn.runs);
  }, [fetchJson]);

  const loadDevice = useCallback(async () => {
    const vc = await fetchJson('/api/voice/status').catch(() => null);
    if (vc?.ok) setVoiceStatus(vc);
  }, [fetchJson]);

  const loadVault = useCallback(async () => {
    const [sk, dp] = await Promise.all([
      fetchJson('/api/skills').catch(() => null),
      fetchJson('/api/departments').catch(() => null),
    ]);
    if (sk?.ok) setSkills(sk.skills || []);
    if (dp?.departments) setDepts(dp);
  }, [fetchJson]);

  useEffect(() => {
    if (!open) return;
    if (tab === 'overview') loadOverview();
    else if (tab === 'agents') loadAgents();
    else if (tab === 'device') loadDevice();
    else if (tab === 'vault') loadVault();
  }, [open, tab, loadOverview, loadAgents, loadDevice, loadVault]);

  const filteredSkills = useMemo(() => {
    const q = skillQuery.trim().toLowerCase();
    const list = !q
      ? skills
      : skills.filter(
          (s) =>
            String(s.name || '').toLowerCase().includes(q) ||
            String(s.description || '').toLowerCase().includes(q) ||
            String(s.source || '').toLowerCase().includes(q)
        );
    return list.slice(0, 40);
  }, [skills, skillQuery]);

  const handleStartCompanion = async () => {
    setCompanionNote('');
    const data = await fetchJson('/api/companion/start', { method: 'POST' }).catch(() => null);
    setCompanionNote(
      data?.ok
        ? 'Desktop companion orb launched.'
        : data?.error || 'Enable Device Control in Permissions to launch companion overlay.'
    );
  };

  const handleGoalAction = async (queueOnly) => {
    const goal = goalInput.trim();
    if (!goal) return;
    setAutoBusy(true);
    setAutoNote('');
    const path = queueOnly ? '/api/agent/queue' : '/api/agent/run';
    const payload = queueOnly
      ? { goal, dept: goalDept || null }
      : { goal, dept: goalDept || null, dry_run: true, limit: 6 };
    const data = await fetchJson(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => null);
    setAutoBusy(false);
    if (data?.run_id) {
      setAutoNote(`Dry-run ${data.run_id} finished (${(data.picked || []).length} tools picked).`);
      setGoalInput('');
    } else if (data?.ok) {
      setAutoNote('Goal added to autonomous queue.');
      setGoalInput('');
    } else {
      setAutoNote(data?.detail || data?.error || 'Could not reach autonomous runner.');
    }
    loadAgents();
  };

  const toggleWorker = async () => {
    const currentlyRunning = Boolean(autoStatus?.worker?.running);
    const data = await fetchJson('/api/agent/worker', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !currentlyRunning }),
    }).catch(() => null);
    if (data?.worker || data?.ok !== undefined) loadAgents();
  };

  const resolveApproval = async (id, approved) => {
    await fetchJson(`/api/agent/approvals/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approved }),
    }).catch(() => null);
    loadAgents();
  };

  const toggleWake = async () => {
    const running = Boolean(voiceStatus?.wake?.running);
    const data = await fetchJson(running ? '/api/voice/wake/stop' : '/api/voice/wake/start', {
      method: 'POST',
    }).catch(() => null);
    if (data?.wake) setVoiceStatus((prev) => ({ ...(prev || {}), wake: data.wake }));
    if (data?.ok === false) setPilotNote(data.error || 'Enable Voice Input (Mic) in Permissions.');
  };

  const scanControls = async () => {
    setPilotNote('');
    const data = await fetchJson('/api/pilot/controls?limit=35').catch(() => null);
    if (data?.ok) {
      setPilotControls(data.controls || []);
      if (!(data.controls || []).length) setPilotNote('No foreground UIA controls detected.');
    } else {
      setPilotControls([]);
      setPilotNote(data?.error || 'Enable Device Control in Permissions to inspect UI controls.');
    }
  };

  const clickControl = async (idx) => {
    const data = await fetchJson('/api/pilot/click', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ index: idx }),
    }).catch(() => null);
    setPilotNote(data?.ok ? `Clicked control #${idx}.` : data?.error || 'Click blocked.');
  };

  const runBrowserFetch = async (e) => {
    e.preventDefault();
    if (!fetchUrl.trim()) return;
    setFetchBusy(true);
    setFetchResult(null);
    const data = await fetchJson('/api/browser/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: fetchUrl.trim() }),
    }).catch(() => null);
    setFetchBusy(false);
    setFetchResult(data || { ok: false, error: 'Backend unreachable for browser fetch.' });
  };

  const loadDeptRepos = async (dept) => {
    setSelectedDept(dept);
    const rows = await fetchJson(`/api/departments/${encodeURIComponent(dept)}/repos?limit=30`).catch(() => null);
    if (Array.isArray(rows)) setDeptRepos(rows);
  };

  const syncVault = async () => {
    setVaultNote('Syncing Obsidian vault...');
    const res = await fetchJson('/api/vault/sync', { method: 'POST' }).catch(() => null);
    setVaultNote(res ? 'Vault index synced to database.' : 'Could not sync vault.');
    loadVault();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          onClick={onClose}
        >
          <motion.div
            className="settings-modal hub-modal"
            role="dialog"
            aria-label="Workspace Hub"
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
          <div className="settings-header">
            <div>
              <span className="settings-kicker">ALL CAPABILITIES · SORTED</span>
              <h2>Workspace Hub</h2>
              <p>Your computer's health, screen vision, helpers, skills and connections — explained simply.</p>
            </div>
            <button type="button" className="icon-btn small" onClick={onClose} aria-label="Close workspace hub">
              <X size={14} />
            </button>
          </div>

          <nav className="settings-section-nav hub-tab-nav" aria-label="Workspace hub tabs">
            {HUB_TABS.map((t) => {
              const Icon = t.icon;
              const isActive = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`settings-nav-item ${isActive ? 'active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onTabChange?.(t.id)}
                >
                  {isActive && <motion.span layoutId="hubTabBg" className="seg-btn-bg" />}
                  <Icon size={12} style={{ position: 'relative', zIndex: 1 }} />
                  <span style={{ position: 'relative', zIndex: 1 }}>{t.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="settings-stack">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={tab}
                className="hub-tab-panel"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              >
            {tab === 'overview' && (
              <>
                <section className="settings-section-card" aria-label="Live telemetry stats">
                  <div className="mr-row">
                    <div className="sidebar-section-label">System Overview</div>
                    <button type="button" className="presetup-chip" onClick={loadOverview}>
                      <RefreshCw size={11} /> Refresh
                    </button>
                  </div>
                  {statsErr ? (
                    <div className="hub-empty-gate">
                      <p className="install-hint">{statsErr}</p>
                      <button
                        type="button"
                        className="presetup-chip active"
                        onClick={() => {
                          onClose?.();
                          onOpenSettingsTab?.('permissions');
                        }}
                      >
                        Open Permissions
                      </button>
                    </div>
                  ) : stats ? (
                    <div className="hub-kpi-grid">
                      <div className="hub-kpi">
                        <span>Saved Memory</span>
                        <strong>{stats.memories ?? 0}</strong>
                      </div>
                      <div className="hub-kpi">
                        <span>Pending Reminders</span>
                        <strong>{stats.reminders_pending ?? 0}</strong>
                      </div>
                      <div className="hub-kpi">
                        <span>Jobs Active</span>
                        <strong>{stats.jobs_enabled ?? 0}/{stats.jobs_total ?? 0}</strong>
                      </div>
                      <div className="hub-kpi">
                        <span>Focus Mode</span>
                        <strong>{stats.focus?.active ? `${stats.focus.remaining_s}s` : 'Off'}</strong>
                      </div>
                    </div>
                  ) : (
                    <p className="install-hint">Loading stats…</p>
                  )}
                </section>

                <section className="settings-section-card" aria-label="Channels and connectors">
                  <div className="sidebar-section-label">Connections</div>
                  <div className="gateway-grid">
                    {channels.map((ch) => (
                      <div key={ch.id} className="gateway-row">
                        <div>
                          <div className="hub-item-title">{ch.name}</div>
                          <div className="hub-item-sub">{ch.detail}</div>
                        </div>
                        <span className={`gateway-pill ${ch.enabled ? 'granted' : ''}`}>
                          {ch.enabled ? 'Connected' : 'Not connected yet'}
                        </span>
                      </div>
                    ))}
                    {!channels.length && <p className="install-hint">Backend offline or no channels reported.</p>}
                  </div>
                </section>

                <section className="settings-section-card" aria-label="Desktop companion overlay">
                  <div className="mr-row">
                    <div>
                      <div className="sidebar-section-label">Desktop Companion Orb</div>
                      <p className="install-hint">Opens a floating always-on-top mini orb on Windows.</p>
                    </div>
                    <button type="button" className="presetup-chip active" onClick={handleStartCompanion}>
                      <Sparkles size={12} /> Launch Overlay
                    </button>
                  </div>
                  {companionNote && <p className="install-hint">{companionNote}</p>}
                </section>
              </>
            )}

            {tab === 'vision' && (
              <section className="settings-section-card" aria-label="Screen vision workspace">
                <div className="sidebar-section-label">Local Screen Capture</div>
                <p className="install-hint">
                  Requires Screen Vision permission in Settings. Captures the primary display cleanly on-device.
                </p>
                <VisionPanel apiBase={base} />
              </section>
            )}

            {tab === 'agents' && (
              <>
                <section className="settings-section-card" aria-label="Agent templates">
                  <div className="sidebar-section-label">Quick Persona Specialists</div>
                  <div className="hub-templates-grid">
                    {agentsData.templates.map((tpl) => (
                      <div key={tpl.id} className="hub-template-card">
                        <div className="hub-item-title">{tpl.name}</div>
                        <p className="hub-item-sub">{tpl.prompt}</p>
                        <button
                          type="button"
                          className="presetup-chip"
                          onClick={() => {
                            onUsePrompt?.(`[${tpl.name}] `);
                            onClose?.();
                          }}
                        >
                          Load in Chat
                        </button>
                      </div>
                    ))}
                    {!agentsData.templates.length && (
                      <p className="install-hint">
                        Connect to the local backend to browse specialist templates and queued runs.
                      </p>
                    )}
                  </div>
                </section>

                <section className="settings-section-card" aria-label="Autonomous goal runner">
                  <div className="mr-row">
                    <div className="sidebar-section-label">Autonomous Runner</div>
                    <button type="button" className="presetup-chip active" onClick={toggleWorker}>
                      {autoStatus?.worker?.running ? <Pause size={11} /> : <Play size={11} />}
                      <span>{autoStatus?.worker?.running ? 'Pause Worker' : 'Start Worker'}</span>
                    </button>
                  </div>
                  <div className="mr-form">
                    <input
                      className="mr-input"
                      value={goalInput}
                      onChange={(e) => setGoalInput(e.target.value)}
                      placeholder="Describe an autonomous goal…"
                      aria-label="Autonomous goal"
                    />
                    <select
                      className="mr-input hub-select"
                      value={goalDept}
                      onChange={(e) => setGoalDept(e.target.value)}
                      aria-label="Department filter"
                    >
                      <option value="">Auto department</option>
                      <option value="coding">Coding</option>
                      <option value="youtube">Media / YouTube</option>
                      <option value="business">Business</option>
                    </select>
                    <button
                      type="button"
                      className="presetup-chip active"
                      disabled={autoBusy}
                      onClick={() => handleGoalAction(false)}
                    >
                      <Compass size={11} /> {autoBusy ? 'Running…' : 'Dry-Run'}
                    </button>
                    <button
                      type="button"
                      className="presetup-chip"
                      disabled={autoBusy}
                      onClick={() => handleGoalAction(true)}
                    >
                      Queue
                    </button>
                  </div>
                  {autoNote && <p className="install-hint">{autoNote}</p>}

                  {approvals.length > 0 && (
                    <div className="system-pulse-apps">
                      <div className="sidebar-section-label">Pending Write Approvals ({approvals.length})</div>
                      {approvals.map((ap) => (
                        <div key={ap.id} className="system-pulse-app mr-row">
                          <span>
                            <strong>{ap.actor}</strong> · {ap.action}
                          </span>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="presetup-chip active"
                              onClick={() => resolveApproval(ap.id, true)}
                            >
                              <Check size={11} /> Approve
                            </button>
                            <button
                              type="button"
                              className="presetup-chip"
                              onClick={() => resolveApproval(ap.id, false)}
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {runs.length > 0 && (
                    <div className="system-pulse-apps">
                      <div className="sidebar-section-label">Recent Runs</div>
                      {runs.map((r) => (
                        <div key={r.id} className="system-pulse-app mr-row">
                          <span>{r.goal}</span>
                          <span className="mr-path">{r.status || 'done'}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}

            {tab === 'device' && (
              <>
                <section className="settings-section-card" aria-label="Wake word service">
                  <div className="mr-row">
                    <div>
                      <div className="sidebar-section-label">Voice Wake-Up</div>
                      <p className="install-hint">
                        {voiceStatus?.wake?.available
                          ? voiceStatus.wake.running
                            ? `Listening (${voiceStatus.wake.wake_count} triggers)`
                            : 'Ready — turn on the microphone in Settings to use it'
                          : 'Voice wake-up is not available right now.'}
                      </p>
                    </div>
                    <button type="button" className="presetup-chip active" onClick={toggleWake}>
                      <Mic size={11} /> {voiceStatus?.wake?.running ? 'Stop Wake' : 'Start Wake'}
                    </button>
                  </div>
                </section>

                <section className="settings-section-card" aria-label="UI automation pilot">
                  <div className="mr-row">
                    <div className="sidebar-section-label">Window Helper</div>
                    <button type="button" className="presetup-chip active" onClick={scanControls}>
                      <Wrench size={11} /> Scan Foreground Window
                    </button>
                  </div>
                  {pilotNote && <p className="install-hint">{pilotNote}</p>}
                  <div className="system-pulse-apps hub-scroll-list">
                    {pilotControls.map((c) => (
                      <div key={c.index} className="system-pulse-app mr-row">
                        <span>
                          <strong>#{c.index}</strong> {c.name} <span className="mr-path">{c.type}</span>
                        </span>
                        <button type="button" className="presetup-chip" onClick={() => clickControl(c.index)}>
                          Click
                        </button>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="settings-section-card" aria-label="Browser text fetch">
                  <div className="sidebar-section-label">Headless Web Reader (Playwright)</div>
                  <form className="mr-form" onSubmit={runBrowserFetch}>
                    <input
                      className="mr-input"
                      type="url"
                      value={fetchUrl}
                      onChange={(e) => setFetchUrl(e.target.value)}
                      placeholder="https://..."
                      aria-label="Page URL to fetch"
                    />
                    <button type="submit" className="presetup-chip active" disabled={fetchBusy}>
                      <Globe size={11} /> {fetchBusy ? 'Reading…' : 'Fetch Text'}
                    </button>
                  </form>
                  {fetchResult && (
                    <div className="hub-fetch-preview">
                      {fetchResult.ok ? (
                        <>
                          <div className="hub-item-title">{fetchResult.title || 'Loaded Page'}</div>
                          <pre className="hub-pre">{fetchResult.text || ''}</pre>
                        </>
                      ) : (
                        <p className="install-hint">{fetchResult.error || 'Fetch unavailable.'}</p>
                      )}
                    </div>
                  )}
                </section>
              </>
            )}

            {tab === 'device' && typeof window !== 'undefined' && !!window.MiraiPilot && (
              <section className="settings-section-card" aria-label="Android pilot by name">
                <div className="sidebar-section-label">Android Pilot (click by name)</div>
                <p className="install-hint">
                  MIRAI can tap buttons on this phone by their label. Enable on this phone in
                  Settings, then Accessibility, then MIRAI Pilot.
                </p>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="cloud-field"
                    style={{ flex: 1 }}
                    placeholder="Button label, e.g. Settings"
                    value={pilotText}
                    onChange={(e) => setPilotText(e.target.value)}
                    aria-label="Android button label"
                  />
                  <button
                    type="button"
                    className="presetup-chip"
                    onClick={() => {
                      try {
                        const r = window.MiraiPilot.clickByName(pilotText);
                        setPilotResult(typeof r === 'string' ? r : JSON.stringify(r));
                      } catch {
                        setPilotResult('error:bridge-failed');
                      }
                    }}
                  >
                    Tap it
                  </button>
                </div>
                {pilotResult && <p className="install-hint" role="status">Pilot: {pilotResult}</p>}
              </section>
            )}

            {tab === 'vault' && (
              <>
                <section className="settings-section-card" aria-label="Department repository vault">
                  <div className="mr-row">
                    <div className="sidebar-section-label">Department Repository Graph</div>
                    <button type="button" className="presetup-chip" onClick={syncVault}>
                      <RefreshCw size={11} /> Sync Vault
                    </button>
                  </div>
                  {vaultNote && <p className="install-hint">{vaultNote}</p>}
                  <div className="presetup-chips">
                    {Object.entries(depts?.departments || {}).map(([name, count]) => (
                      <button
                        key={name}
                        type="button"
                        className={`presetup-chip ${selectedDept === name ? 'active' : ''}`}
                        onClick={() => loadDeptRepos(name)}
                      >
                        {name} ({count})
                      </button>
                    ))}
                  </div>
                  {deptRepos.length > 0 && (
                    <div className="system-pulse-apps hub-scroll-list">
                      {deptRepos.map((repo) => (
                        <div key={repo.id} className="system-pulse-app mr-row">
                          <span>
                            <strong>{repo.title || repo.id}</strong> · {repo.lane || 'core'}
                          </span>
                          <span className="mr-path">{repo.tier || 'SAFE_READ'}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="settings-section-card" aria-label="Installed skill catalog">
                  <div className="mr-row">
                    <div className="sidebar-section-label">Indexed Skills ({skills.length})</div>
                  </div>
                  <div className="mr-form">
                    <Search size={13} />
                    <input
                      className="mr-input"
                      value={skillQuery}
                      onChange={(e) => setSkillQuery(e.target.value)}
                      placeholder="Filter skills (e.g. react, obsidian, video)…"
                      aria-label="Filter installed skills"
                    />
                  </div>
                  <div className="system-pulse-apps hub-scroll-list">
                    {filteredSkills.map((sk) => (
                      <div key={sk.id} className="system-pulse-app">
                        <div className="mr-row">
                          <strong>{sk.name}</strong>
                          <span className="mr-path">{sk.source}</span>
                        </div>
                        {sk.description && <div className="hub-item-sub">{sk.description}</div>}
                      </div>
                    ))}
                  {!filteredSkills.length && <p className="install-hint">No matching skills found.</p>}
                  </div>
                </section>

                <ObsidianDownloader apiBase={base} />
              </>
            )}
            {tab === 'skill_studio' && <SkillStudioPanel />}
            {tab === 'connectors' && (
              <ConnectorsPanel
                onUsePrompt={(txt) => {
                  onClose?.();
                  onUsePrompt?.(txt);
                }}
                onOpenSettingsTab={(sec) => {
                  onClose?.();
                  onOpenSettingsTab?.(sec);
                }}
                onOpenBrowser={(url, mode) => {
                  onClose?.();
                  onOpenBrowser?.(url, mode);
                }}
                onOpenCamera={() => {
                  onClose?.();
                  onOpenCamera?.();
                }}
                onSwitchHubTab={(nextTab) => onTabChange?.(nextTab)}
              />
            )}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
}

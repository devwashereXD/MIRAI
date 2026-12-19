import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Briefcase,
  Calendar,
  Camera,
  Check,
  Copy,
  Cpu,
  Database,
  FileText,
  FolderKanban,
  HardDrive,
  Lock,
  Mail,
  Mic,
  Palette,
  Sparkles,
  Timer,
  Trash2,
} from 'lucide-react';
import { resolveBackendBase } from '../services/miraiApiBase';

// MIRAI Memory, Brain Notes, Routines, Focus, Calendar/Email & Deep-Link Shortcuts.
async function apiJson(apiBase, path, init) {
  const res = await fetch(`${resolveBackendBase(apiBase)}${path}`, init);
  return res.json().catch(() => null);
}

export function MemoryPanel({ apiBase }) {
  const [memories, setMemories] = useState([]);
  const [note, setNote] = useState(null);
  const [keyInput, setKeyInput] = useState('');
  const [contentInput, setContentInput] = useState('');

  const load = useCallback(async () => {
    const data = await apiJson(apiBase, '/api/memory?scope=global&limit=30').catch(() => null);
    if (data?.ok) {
      setMemories(data.memories || []);
      setNote(null);
    } else {
      setMemories([]);
      setNote(data?.error || 'Memory unavailable — enable Workspace Files in Permissions.');
    }
  }, [apiBase]);

  useEffect(() => {
    load();
  }, [load]);

  const add = async () => {
    if (!keyInput.trim() || !contentInput.trim()) return;
    const data = await apiJson(apiBase, '/api/memory/store', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: keyInput.trim(), content: contentInput.trim(), scope: 'global' }),
    }).catch(() => null);
    if (data?.ok) {
      setKeyInput('');
      setContentInput('');
      load();
    } else {
      setNote(data?.error || 'Could not save memory.');
    }
  };

  const forget = async (key) => {
    await apiJson(apiBase, `/api/memory?scope=global&key=${encodeURIComponent(key)}`, {
      method: 'DELETE',
    }).catch(() => null);
    load();
  };

  return (
    <div className="system-pulse-card" aria-label="Memory">
      <div className="system-pulse-head">
        <Database size={13} />
        <span>What I remember</span>
      </div>
      {note && <div className="system-pulse-note">{note}</div>}
      <div className="system-pulse-apps">
        {memories.map((m) => (
          <div key={m.key} className="system-pulse-app mr-row">
            <span>
              <strong>{m.key}</strong>: {m.content}
            </span>
            <button
              type="button"
              className="presetup-chip"
              onClick={() => forget(m.key)}
              aria-label={`Forget ${m.key}`}
            >
              Forget
            </button>
          </div>
        ))}
        {!memories.length && !note && (
          <div className="system-pulse-note">Nothing remembered yet. Teach me below.</div>
        )}
      </div>
      <div className="mr-form">
        <input
          className="mr-input"
          value={keyInput}
          onChange={(e) => setKeyInput(e.target.value)}
          placeholder="Key (e.g. coffee_pref)"
          aria-label="Memory key"
        />
        <input
          className="mr-input"
          value={contentInput}
          onChange={(e) => setContentInput(e.target.value)}
          placeholder="What to remember…"
          aria-label="Memory value"
        />
        <button type="button" className="presetup-chip" onClick={add}>
          Remember
        </button>
      </div>
    </div>
  );
}

export function BrainNotesPanel({ apiBase }) {
  const [nodes, setNodes] = useState([]);
  const [edgesCount, setEdgesCount] = useState(0);
  const [noteBody, setNoteBody] = useState('');
  const [skillName, setSkillName] = useState('');
  const [skillSteps, setSkillSteps] = useState('');
  const [statusNote, setStatusNote] = useState('');

  const load = useCallback(async () => {
    const [nd, gr] = await Promise.all([
      apiJson(apiBase, '/api/nodes?limit=40').catch(() => null),
      apiJson(apiBase, '/api/graph').catch(() => null),
    ]);
    if (nd?.ok && Array.isArray(nd.nodes)) {
      setNodes(nd.nodes);
      setStatusNote('');
    } else if (nd?.error) {
      setNodes([]);
      setStatusNote(nd.error);
    }
    if (gr?.ok && gr.graph) {
      setEdgesCount((gr.graph.edges || []).length);
    }
  }, [apiBase]);

  useEffect(() => {
    load();
  }, [load]);

  const saveNote = async () => {
    const clean = noteBody.trim();
    if (!clean) return;
    const data = await apiJson(apiBase, '/api/nodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'note',
        title: clean.split('\n')[0].slice(0, 48),
        body: clean,
      }),
    }).catch(() => null);
    if (data?.ok) {
      setNoteBody('');
      setStatusNote('');
      load();
    } else {
      setStatusNote(data?.error || 'Could not save note — enable Workspace Files in Permissions.');
    }
  };

  const deleteNote = async (id) => {
    await apiJson(apiBase, `/api/nodes/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(
      () => null
    );
    load();
  };

  const learnWorkflow = async () => {
    if (!skillName.trim() || !skillSteps.trim()) return;
    const data = await apiJson(apiBase, '/api/skills/learn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: skillName.trim(), steps: skillSteps.trim() }),
    }).catch(() => null);
    if (data?.ok) {
      setSkillName('');
      setSkillSteps('');
      setStatusNote('Saved workflow skill into MIRAI memory.');
    } else {
      setStatusNote(data?.error || 'Enable Workspace Files in Permissions to save workflows.');
    }
  };

  return (
    <div className="system-pulse-card" aria-label="Brain notes and workflows">
      <div className="mr-row">
        <div className="system-pulse-head">
          <FileText size={13} />
          <span>Knowledge Notes</span>
        </div>
        <span className="mr-path">
          {nodes.length} nodes · {edgesCount} links
        </span>
      </div>
      {statusNote && <div className="system-pulse-note">{statusNote}</div>}

      <div className="system-pulse-apps">
        {nodes.map((n) => (
          <div key={n.id} className="system-pulse-app mr-row">
            <span>
              <strong>{n.title || 'Untitled'}</strong> · {String(n.body || '').slice(0, 72)}
            </span>
            <button
              type="button"
              className="mini-icon-btn danger"
              onClick={() => deleteNote(n.id)}
              aria-label={`Delete note ${n.title || n.id}`}
            >
              <Trash2 size={11} />
            </button>
          </div>
        ))}
        {!nodes.length && !statusNote && (
          <div className="system-pulse-note">
            No knowledge notes yet. Capture ideas using [[wikilinks]] below.
          </div>
        )}
      </div>

      <div className="mr-form">
        <textarea
          className="mr-input mr-textarea"
          value={noteBody}
          onChange={(e) => setNoteBody(e.target.value)}
          placeholder="Write a note. Use [[wikilinks]] to connect ideas..."
          rows={3}
          aria-label="Knowledge note body"
        />
        <button type="button" className="presetup-chip active" onClick={saveNote}>
          Save Note
        </button>
      </div>

      <div className="mr-form" style={{ marginTop: 12 }}>
        <input
          className="mr-input"
          value={skillName}
          onChange={(e) => setSkillName(e.target.value)}
          placeholder="Teach workflow name…"
          aria-label="Workflow name"
        />
        <input
          className="mr-input"
          value={skillSteps}
          onChange={(e) => setSkillSteps(e.target.value)}
          placeholder="Steps MIRAI should repeat…"
          aria-label="Workflow steps"
        />
        <button type="button" className="presetup-chip" onClick={learnWorkflow}>
          Save Skill
        </button>
      </div>
    </div>
  );
}

export function RoutinesPanel({ apiBase }) {
  const [reminders, setReminders] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [focus, setFocus] = useState(null);
  const [events, setEvents] = useState([]);
  const [emailStatus, setEmailStatus] = useState('');
  const [note, setNote] = useState(null);
  const [remText, setRemText] = useState('');
  const [remDue, setRemDue] = useState('');
  const [jobName, setJobName] = useState('');
  const [jobPrompt, setJobPrompt] = useState('');
  const [jobSchedule, setJobSchedule] = useState('daily:08:00');
  const [focusSites, setFocusSites] = useState('youtube.com');

  const load = useCallback(async () => {
    const [rems, jobList, focusStatus, cal] = await Promise.all([
      apiJson(apiBase, '/api/reminders?limit=30').catch(() => null),
      apiJson(apiBase, '/api/jobs').catch(() => null),
      apiJson(apiBase, '/api/focus/status').catch(() => null),
      apiJson(apiBase, '/api/calendar/upcoming?limit=5').catch(() => null),
    ]);
    if (rems?.ok) {
      setReminders(rems.reminders || []);
      setNote(null);
    } else {
      setNote(rems?.error || 'Reminders unavailable — enable Workspace Files in Permissions.');
    }
    if (jobList?.ok) setJobs(jobList.jobs || []);
    if (focusStatus?.ok) setFocus(focusStatus.focus);
    if (cal?.ok) setEvents(cal.events || []);
  }, [apiBase]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (path, init) => {
    const data = await apiJson(apiBase, path, init).catch(() => null);
    if (data && data.ok === false) setNote(data.error || 'Action failed.');
    load();
    return data;
  };

  const checkInbox = async () => {
    const res = await apiJson(apiBase, '/api/channels/email/check', { method: 'POST' }).catch(
      () => null
    );
    if (res?.ok) setEmailStatus(`${res.unread ?? 0} unseen email(s)`);
    else setEmailStatus(res?.error || 'Email is not connected yet. Connect it in Workspace Hub, then Connections.');
  };

  return (
    <div className="system-pulse-card" aria-label="Routines">
      <div className="system-pulse-head">
        <Timer size={13} />
        <span>Routines, Calendar &amp; Focus</span>
      </div>
      {note && <div className="system-pulse-note">{note}</div>}

      <div className="system-pulse-rows">
        <div>
          <span>Morning brief</span>
          <strong>Daily · Ctrl+K</strong>
        </div>
        <div>
          <span>Focus</span>
          <strong>
            {focus?.active ? `Active · ${focus.distractions} distractions` : 'Off'}
          </strong>
        </div>
      </div>

      <div className="mr-form">
        <input
          className="mr-input"
          value={remText}
          onChange={(e) => setRemText(e.target.value)}
          placeholder="Remind me to…"
          aria-label="Reminder text"
        />
        <input
          className="mr-input"
          type="datetime-local"
          value={remDue}
          onChange={(e) => setRemDue(e.target.value)}
          aria-label="Reminder due"
        />
        <button
          type="button"
          className="presetup-chip"
          onClick={() => {
            if (!remText.trim() || !remDue) return;
            act('/api/reminders', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text: remText.trim(), due_at: remDue }),
            });
            setRemText('');
          }}
        >
          <Bell size={12} /> Add reminder
        </button>
      </div>
      <div className="system-pulse-apps">
        {reminders.map((r) => (
          <div key={r.id} className="system-pulse-app mr-row">
            <span>
              {r.done ? '✓ ' : ''}
              {r.text} · {String(r.due_at).replace('T', ' ').slice(0, 16)}
            </span>
            <div className="row-actions">
              <button
                type="button"
                className="presetup-chip"
                onClick={() =>
                  act(`/api/reminders/${r.id}/complete`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ done: !r.done }),
                  })
                }
              >
                <Check size={11} /> Done
              </button>
              <button
                type="button"
                className="mini-icon-btn danger"
                onClick={() => act(`/api/reminders/${r.id}`, { method: 'DELETE' })}
                aria-label={`Delete reminder ${r.text}`}
              >
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        ))}
        {!reminders.length && <div className="system-pulse-note">No commitments yet.</div>}
      </div>

      <div className="mr-form">
        <input
          className="mr-input"
          value={jobName}
          onChange={(e) => setJobName(e.target.value)}
          placeholder="Job name"
          aria-label="Job name"
        />
        <input
          className="mr-input"
          value={jobPrompt}
          onChange={(e) => setJobPrompt(e.target.value)}
          placeholder="Prompt (empty = morning brief)"
          aria-label="Job prompt"
        />
        <input
          className="mr-input"
          value={jobSchedule}
          onChange={(e) => setJobSchedule(e.target.value)}
          placeholder="daily:08:00 · weekday:09:00"
          aria-label="Job schedule"
        />
        <button
          type="button"
          className="presetup-chip"
          onClick={() => {
            if (!jobName.trim()) return;
            act('/api/jobs', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: jobName.trim(),
                kind: jobPrompt.trim() ? 'prompt' : 'morning_brief',
                prompt: jobPrompt.trim(),
                schedule: jobSchedule.trim() || 'daily:08:00',
              }),
            });
            setJobName('');
            setJobPrompt('');
          }}
        >
          <Briefcase size={12} /> Schedule job
        </button>
      </div>
      <div className="system-pulse-apps">
        {jobs.map((j) => (
          <div key={j.id} className="system-pulse-app mr-row">
            <span>
              {j.name} · {j.schedule}
              {j.last_run_at ? ` · last ${String(j.last_run_at).replace('T', ' ').slice(0, 16)}` : ''}
            </span>
            <div className="row-actions">
              <button
                type="button"
                className="presetup-chip"
                onClick={() => act(`/api/jobs/${j.id}/run`, { method: 'POST' })}
              >
                Run now
              </button>
              <button
                type="button"
                className="mini-icon-btn danger"
                onClick={() => act(`/api/jobs/${j.id}`, { method: 'DELETE' })}
                aria-label={`Delete job ${j.name}`}
              >
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        ))}
        {!jobs.length && <div className="system-pulse-note">No scheduled jobs yet.</div>}
      </div>

      <div className="mr-form">
        <input
          className="mr-input"
          value={focusSites}
          onChange={(e) => setFocusSites(e.target.value)}
          placeholder="Watch sites, comma separated"
          aria-label="Focus watch sites"
        />
        <button
          type="button"
          className="presetup-chip"
          onClick={() =>
            act('/api/focus/start', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                minutes: 30,
                sites: focusSites
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              }),
            })
          }
        >
          Start focus · 30m
        </button>
        <button
          type="button"
          className="presetup-chip"
          onClick={() => act('/api/focus/stop', { method: 'POST' })}
        >
          Stop focus
        </button>
      </div>

      <div className="mr-form" style={{ alignItems: 'center' }}>
        <button type="button" className="presetup-chip" onClick={checkInbox}>
          <Mail size={11} /> Check Inbox
        </button>
        <button type="button" className="presetup-chip" onClick={load}>
          <Calendar size={11} /> Refresh Calendar
        </button>
        {emailStatus && <span className="mr-path">{emailStatus}</span>}
      </div>

      {events.length > 0 && (
        <div className="system-pulse-apps">
          {events.map((ev, i) => (
            <div key={i} className="system-pulse-app mr-row">
              <span>{ev.summary}</span>
              <span className="mr-path">{ev.start}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export const SHORTCUT_LINKS = [
  { id: 'hub', label: 'Workspace Hub', path: '?go=hub', detail: 'Overview, Vision, Agents, Pilot & Skills' },
  { id: 'appearance', label: 'Appearance & Orbs', path: '?go=appearance', detail: 'Orb designs, themes, personas' },
  { id: 'memory', label: 'Memory & Notes', path: '?go=memory', detail: 'Key-value memory & [[wikilink]] notes' },
  { id: 'routines', label: 'Routines & Reminders', path: '?go=routines', detail: 'Reminders, scheduled jobs, focus' },
  { id: 'permissions', label: 'Permissions', path: '?go=permissions', detail: 'Telemetry, workspace, device, mic, vision' },
  { id: 'vision', label: 'Screen Vision', path: '?go=vision', detail: 'Local screen capture panel' },
  { id: 'agents', label: 'Agents & Autonomy', path: '?go=agents', detail: 'Templates, goal queue & approvals' },
  { id: 'pilot', label: 'Pilot, Web & Mic', path: '?go=pilot', detail: 'UIA controls, browser reader & wake word' },
  { id: 'vault', label: 'Skills & Vault', path: '?go=vault', detail: '184 indexed skills & department repos' },
  { id: 'stats', label: 'System Pulse & Stats', path: '?go=stats', detail: 'Live floating pulse & telemetry overview' },
  { id: 'connection', label: 'AI & Connection', path: '?go=connection', detail: 'Mode, backend URL & channels' },
  { id: 'palette', label: 'Command Palette', path: '?go=palette', detail: 'Ctrl+K unified search bar' },
  { id: 'install', label: 'Install MIRAI', path: '?go=install', detail: 'Windows / PWA / Web App / APK options' },
];

export function ShortcutsPanel() {
  const [copied, setCopied] = useState('');
  const copyLink = async (link) => {
    const url = `${window.location.origin}${window.location.pathname}${link.path}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(link.id);
    } catch {
      setCopied('');
    }
  };
  return (
    <div className="system-pulse-card" aria-label="Shortcut links">
      <div className="system-pulse-head">
        <Sparkles size={13} />
        <span>Shortcut Links</span>
      </div>
      <div className="system-pulse-apps">
        {SHORTCUT_LINKS.map((link) => (
          <div key={link.id} className="system-pulse-app mr-row">
            <span>
              <strong>{link.label}</strong> · {link.detail} · <span className="mr-path">{link.path}</span>
            </span>
            <button
              type="button"
              className="presetup-chip"
              onClick={() => copyLink(link)}
              aria-label={`Copy deep link ${link.id}`}
            >
              <Copy size={11} /> {copied === link.id ? 'Copied' : 'Copy'}
            </button>
          </div>
        ))}
      </div>
      <div className="system-pulse-note">
        Tip: press Ctrl+K anywhere for grouped commands &amp; navigation. Backend index: GET /api/shortcuts.
      </div>
    </div>
  );
}

export { Camera, Cpu, FolderKanban, HardDrive, Lock, Mic, Palette };

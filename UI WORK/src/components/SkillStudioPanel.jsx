import { useEffect, useMemo, useState } from 'react';
import { Check, Download, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';

export const ACTIVE_SKILL_KEY = 'mirai_custom_skill_v1';
export const ACTIVE_SKILL_PROMPT_KEY = 'mirai_custom_skill_prompt_v1';
const SLOTS_KEY = 'mirai_custom_skill_slots_v1';
const MAX_SLOTS = 5;

export const SKILL_PRESETS = [
  {
    id: 'balanced',
    name: 'Balanced Jarvis',
    role: 'Sharp personal assistant & engineer',
    verbosity: 'concise',
    directness: 'honest',
    structure: 'bullets',
    reasoning: 'explain',
    rules: 'Lead with the answer. Skip filler. Flag risks honestly and suggest the smallest clean fix.',
  },
  {
    id: 'reviewer',
    name: 'Strict Code Reviewer',
    role: 'Senior staff engineer',
    verbosity: 'concise',
    directness: 'pushback',
    structure: 'bullets',
    reasoning: 'tradeoffs',
    rules: 'Prioritize bugs, security holes, edge cases, and simpler designs over style nitpicks. Always state what is unverified.',
  },
  {
    id: 'tutor',
    name: 'Exam & Study Tutor',
    role: 'Patient first-principles teacher',
    verbosity: 'balanced',
    directness: 'gentle',
    structure: 'steps',
    reasoning: 'explain',
    rules: 'Explain ideas simply first, give one concrete example, then ask a short check question to confirm understanding.',
  },
  {
    id: 'strategist',
    name: 'Startup Strategist',
    role: 'Honest co-founder',
    verbosity: 'concise',
    directness: 'pushback',
    structure: 'bullets',
    reasoning: 'tradeoffs',
    rules: 'Say no to weak ideas directly. Compare effort vs impact, focus on shipping fast, and give concrete next steps.',
  },
  {
    id: 'exec',
    name: 'Concise Executive',
    role: 'Ultra-crisp briefer',
    verbosity: 'concise',
    directness: 'honest',
    structure: 'bullets',
    reasoning: 'quick',
    rules: 'Keep replies under 5 short bullets whenever possible. Put the decision or number first.',
  },
  {
    id: 'researcher',
    name: 'Deep Researcher',
    role: 'Evidence-first analyst',
    verbosity: 'detailed',
    directness: 'honest',
    structure: 'steps',
    reasoning: 'tradeoffs',
    rules: 'Separate verified facts from assumptions. Compare options side by side and explicitly list uncertainties.',
  },
];

const VERBOSITY_MAP = {
  concise: 'Keep answers tight and concise.',
  balanced: 'Use balanced length with clear examples when useful.',
  detailed: 'Provide thorough, complete explanations with edge cases.',
};
const DIRECTNESS_MAP = {
  gentle: 'Keep feedback warm, supportive, and encouraging.',
  honest: 'Be candid and objective — never flatter or guess.',
  pushback: 'Actively challenge weak assumptions and say no to bad ideas with reasons.',
};
const STRUCTURE_MAP = {
  conversational: 'Reply in clean natural prose.',
  bullets: 'Use compact scannable bullets when listing more than two points.',
  steps: 'Break multi-part answers into clear numbered steps.',
};
const REASONING_MAP = {
  quick: 'Give the answer directly with minimal preamble.',
  explain: 'Briefly explain the why behind your answer.',
  tradeoffs: 'Call out key trade-offs, risks, and alternatives.',
};

export function compileSkillPrompt(profile) {
  if (!profile) return '';
  const lines = [];
  if (profile.name || profile.role) {
    lines.push(`Active Skill: ${profile.name || 'Custom'}${profile.role ? ` — ${profile.role}` : ''}`);
  }
  if (VERBOSITY_MAP[profile.verbosity]) lines.push(VERBOSITY_MAP[profile.verbosity]);
  if (DIRECTNESS_MAP[profile.directness]) lines.push(DIRECTNESS_MAP[profile.directness]);
  if (STRUCTURE_MAP[profile.structure]) lines.push(STRUCTURE_MAP[profile.structure]);
  if (REASONING_MAP[profile.reasoning]) lines.push(REASONING_MAP[profile.reasoning]);
  const rules = String(profile.rules || '').trim();
  if (rules) lines.push(`Custom rules: ${rules}`);
  return lines.join('\n').slice(0, 1200);
}

function loadActive() {
  try {
    const raw = JSON.parse(localStorage.getItem(ACTIVE_SKILL_KEY) || 'null');
    if (raw && typeof raw === 'object') return raw;
  } catch {
    /* default */
  }
  return { ...SKILL_PRESETS[0], enabled: false };
}

function loadSlots() {
  try {
    const raw = JSON.parse(localStorage.getItem(SLOTS_KEY) || '[]');
    return Array.isArray(raw) ? raw.slice(0, MAX_SLOTS) : [];
  } catch {
    return [];
  }
}

export default function SkillStudioPanel() {
  const [profile, setProfile] = useState(loadActive);
  const [slots, setSlots] = useState(loadSlots);
  const [savedNotice, setSavedNotice] = useState('');

  const compiled = useMemo(() => compileSkillPrompt(profile), [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_SKILL_KEY, JSON.stringify(profile));
      localStorage.setItem(ACTIVE_SKILL_PROMPT_KEY, profile.enabled ? compiled : '');
    } catch {
      /* ignore quota */
    }
  }, [profile, compiled]);

  useEffect(() => {
    const syncFromChat = () => {
      setProfile(loadActive());
      setSlots(loadSlots());
    };
    window.addEventListener('mirai:skill-updated', syncFromChat);
    return () => window.removeEventListener('mirai:skill-updated', syncFromChat);
  }, []);

  const flash = (msg) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(''), 2000);
  };

  const applyPreset = (preset) => {
    setProfile({ ...preset, enabled: true });
    flash(`Applied ${preset.name}`);
  };

  const saveSlot = () => {
    const label = (profile.name || 'Custom Skill').trim().slice(0, 36);
    const id = `sk-${Date.now()}`;
    const next = [{ ...profile, id, name: label, enabled: true }, ...slots].slice(0, MAX_SLOTS);
    setSlots(next);
    try {
      localStorage.setItem(SLOTS_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
    flash(`Saved "${label}"`);
  };

  const deleteSlot = (id) => {
    const next = slots.filter((s) => s.id !== id);
    setSlots(next);
    try {
      localStorage.setItem(SLOTS_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  };

  const downloadSkillMd = () => {
    const safeSlug = (profile.name || 'mirai-skill')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'mirai-skill';
    const md = [
      '---',
      `name: ${safeSlug}`,
      `role: ${profile.role || 'custom assistant'}`,
      `verbosity: ${profile.verbosity}`,
      `directness: ${profile.directness}`,
      `structure: ${profile.structure}`,
      `reasoning: ${profile.reasoning}`,
      'type: skill',
      'tags: [mirai, skill]',
      '---',
      '',
      `# ${profile.name || 'MIRAI Custom Skill'}`,
      '',
      compiled,
      '',
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeSlug}.SKILL.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    flash(`Downloaded ${safeSlug}.SKILL.md`);
  };

  return (
    <section className="settings-section-card" aria-label="Skill Studio">
      <div className="mr-row">
        <div>
          <div className="sidebar-section-label">
            <Sparkles size={12} /> Skill Studio — Shape MIRAI
          </div>
          <p className="install-hint">
            Customize how MIRAI thinks, writes, and pushes back. Applied live to every reply (never overrides security rules).
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(profile.enabled)}
          aria-label="Toggle custom skill active"
          className={`connector-toggle ${profile.enabled ? 'on' : ''}`}
          onClick={() => setProfile((p) => ({ ...p, enabled: !p.enabled }))}
        >
          <span />
        </button>
      </div>

      <div className="skill-studio-status">
        <span className={`connector-badge ${profile.enabled ? 'live' : 'setup'}`}>
          {profile.enabled ? `Active: ${profile.name || 'Custom'}` : 'Off · Default MIRAI'}
        </span>
        {savedNotice && (
          <span className="install-hint">
            <Check size={11} /> {savedNotice}
          </span>
        )}
      </div>

      <div className="skill-preset-row">
        {SKILL_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`presetup-chip ${profile.enabled && profile.name === preset.name ? 'active' : ''}`}
            onClick={() => applyPreset(preset)}
          >
            {preset.name}
          </button>
        ))}
      </div>

      <div className="skill-fields-grid">
        <label className="skill-field">
          <span>Skill Name</span>
          <input
            className="mr-input"
            value={profile.name || ''}
            maxLength={40}
            onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value, enabled: true }))}
            placeholder="e.g. Strict Code Reviewer"
          />
        </label>
        <label className="skill-field">
          <span>Role</span>
          <input
            className="mr-input"
            value={profile.role || ''}
            maxLength={80}
            onChange={(e) => setProfile((p) => ({ ...p, role: e.target.value, enabled: true }))}
            placeholder="e.g. Honest co-founder"
          />
        </label>
      </div>

      <div className="skill-controls-grid">
        <div className="skill-control-group">
          <span className="skill-control-label">Length</span>
          <div className="skill-seg">
            {Object.keys(VERBOSITY_MAP).map((k) => (
              <button
                key={k}
                type="button"
                className={`presetup-chip ${profile.verbosity === k ? 'active' : ''}`}
                onClick={() => setProfile((p) => ({ ...p, verbosity: k, enabled: true }))}
              >
                {k}
              </button>
            ))}
          </div>
        </div>
        <div className="skill-control-group">
          <span className="skill-control-label">Honesty</span>
          <div className="skill-seg">
            {Object.keys(DIRECTNESS_MAP).map((k) => (
              <button
                key={k}
                type="button"
                className={`presetup-chip ${profile.directness === k ? 'active' : ''}`}
                onClick={() => setProfile((p) => ({ ...p, directness: k, enabled: true }))}
              >
                {k === 'pushback' ? 'push back' : k}
              </button>
            ))}
          </div>
        </div>
        <div className="skill-control-group">
          <span className="skill-control-label">Format</span>
          <div className="skill-seg">
            {Object.keys(STRUCTURE_MAP).map((k) => (
              <button
                key={k}
                type="button"
                className={`presetup-chip ${profile.structure === k ? 'active' : ''}`}
                onClick={() => setProfile((p) => ({ ...p, structure: k, enabled: true }))}
              >
                {k === 'conversational' ? 'prose' : k}
              </button>
            ))}
          </div>
        </div>
        <div className="skill-control-group">
          <span className="skill-control-label">Reasoning</span>
          <div className="skill-seg">
            {Object.keys(REASONING_MAP).map((k) => (
              <button
                key={k}
                type="button"
                className={`presetup-chip ${profile.reasoning === k ? 'active' : ''}`}
                onClick={() => setProfile((p) => ({ ...p, reasoning: k, enabled: true }))}
              >
                {k}
              </button>
            ))}
          </div>
        </div>
      </div>

      <label className="skill-field">
        <span>Custom Instructions ({(profile.rules || '').length}/800)</span>
        <textarea
          className="mr-input skill-textarea"
          rows={3}
          maxLength={800}
          value={profile.rules || ''}
          onChange={(e) => setProfile((p) => ({ ...p, rules: e.target.value, enabled: true }))}
          placeholder="Write exact rules for how MIRAI should think, format, or answer…"
        />
      </label>

      <div className="skill-actions-row">
        <button type="button" className="presetup-chip active" onClick={saveSlot}>
          <Plus size={12} /> Save Slot ({slots.length}/{MAX_SLOTS})
        </button>
        <button type="button" className="presetup-chip" onClick={downloadSkillMd}>
          <Download size={12} /> Download SKILL.md
        </button>
        <button
          type="button"
          className="presetup-chip"
          onClick={() => {
            setProfile({ ...SKILL_PRESETS[0], enabled: false });
            flash('Reset to default MIRAI');
          }}
        >
          <RotateCcw size={12} /> Reset
        </button>
      </div>

      {slots.length > 0 && (
        <div className="skill-slots-list">
          <div className="skill-control-label">Saved Profiles</div>
          {slots.map((slot) => (
            <div key={slot.id} className="system-pulse-app mr-row">
              <button
                type="button"
                className="skill-slot-load"
                onClick={() => {
                  setProfile({ ...slot, enabled: true });
                  flash(`Loaded "${slot.name}"`);
                }}
              >
                <strong>{slot.name}</strong>
                <span>{slot.role || 'Custom'}</span>
              </button>
              <button
                type="button"
                className="icon-btn small"
                aria-label={`Delete ${slot.name}`}
                onClick={() => deleteSlot(slot.id)}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

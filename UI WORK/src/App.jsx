import React, { Suspense, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  Camera,
  Plug,
  Square,
  PanelLeft,
  Plus,
  Copy,
  Check,
  Globe,
  ExternalLink,
  RotateCcw,
  Volume2,
  Terminal,
  Cpu,
  X,
  Network,
  FolderKanban,
  MessageSquare,
  Trash2,
  ShieldAlert,
  Ban,
  Paperclip,
  User,
  SlidersHorizontal,
  Radio,
  Cloud,
  Download,
  ShieldCheck,
  Hexagon,
  Orbit,
  Flame,
  Bell,
  Command,
  LayoutGrid,
  Eye,
  Sparkles,
  Calendar,
  Pencil,
} from 'lucide-react';
import { MeshGradient } from '@paper-design/shaders-react';
import MiraiOrb from './components/MiraiOrb';
import NeuralGraph from './components/NeuralGraph';
const MiraiConversationModal = React.lazy(() => import('./components/MiraiConversationModal'));
import ModelSwitcher from './components/ModelSwitcher';
import MiraiBootSplash from './components/MiraiBootSplash';
import WelcomeTour from './components/WelcomeTour';
import OrbPersonaController from './components/OrbPersonaController';
import SystemPulse from './components/SystemPulse';
import CommandPalette from './components/CommandPalette';
const WorkspaceHub = React.lazy(() => import('./components/WorkspaceHub'));
import MiraiAgentCursor, { dispatchAgentCursor } from './components/MiraiAgentCursor';
const MiraiBrowserPanel = React.lazy(() => import('./components/MiraiBrowserPanel'));
const MiraiCameraMode = React.lazy(() => import('./components/MiraiCameraMode'));
import MicButton from './components/MicButton';
import { BrainNotesPanel, MemoryPanel, RoutinesPanel, ShortcutsPanel } from './components/MemoryRoutines';
import { AuroraText, BorderTrail, Magnetic, DecryptScramble } from './components/MotionPrimitives';
import { runMiraiCloudAgent } from './services/miraiCloudAgent';
import { runLocalChatAction } from './services/miraiChatActions';
import { speakMiraiText, stopMiraiSpeech } from './services/miraiVoice';
import { PERSONAS, PERSONA_ORDER, getPersona } from './services/miraiPersonas';
import {
  MIRAI_THEMES,
  resolveActiveTheme,
  CUSTOM_FUSION_MAX_SLOTS,
  encodeCustomFusion,
  isCustomFusionSpec,
  loadSavedCustomFusions,
  saveCustomFusions,
} from './services/miraiThemes';
import { getSavedOrbDesign, ORB_DESIGNS } from './services/miraiOrbDesigns';
import {
  detectDevicePlatform,
  queryBrowserPermissions,
  requestBrowserPermission,
  requestAllBrowserPermissions,
} from './services/miraiPermissions';

function safeUrl(url) {
  if (!url || typeof url !== 'string') return '';
  return /^https?:\/\//i.test(url.trim()) ? url.trim() : '';
}

const IS_MIRAI_TEAM_BUILD = import.meta.env.VITE_MIRAI_TEAM_MODE === 'true';

const LOCAL_API_BASE =
  typeof window !== 'undefined' && window.location.port === '8765'
    ? ''
    : 'http://127.0.0.1:8765';
const SEARCH_API_BASE = LOCAL_API_BASE;

function needsLiveWebSearch(text) {
  const low = text.toLowerCase();
  return /\b(news|today|todays|today's|latest|headline|headlines|update|updates|weather|price|stock|score|match|search|current|what's happening|trending|autocare)\b/.test(
    low
  );
}

const BRAINS = [
  { id: 'normal', label: 'Normal' },
  { id: 'ultra', label: 'Ultra' },
  { id: 'backup_free', label: 'Nano' },
  { id: 'uncensored', label: 'Raw' },
];

function renderInlineMarkdown(text) {
  const tokens = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return <strong key={idx}>{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return <code key={idx} className="inline-code">{tok.slice(1, -1)}</code>;
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return <em key={idx}>{tok.slice(1, -1)}</em>;
    }
    return tok;
  });
}

function renderEditorialBody(body, onCopyCode) {
  const parts = String(body || '').split(/```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g);
  const nodes = [];
  for (let i = 0; i < parts.length; i += 3) {
    const prose = parts[i];
    if (prose && prose.trim()) {
      prose.split(/\r?\n\r?\n/).forEach((block, bIdx) => {
        const lines = block.split(/\r?\n/).filter((l) => l.trim());
        if (lines.length === 0) return;
        const isBullets = lines.every((l) => /^[-*]\s+/.test(l.trim()));
        if (isBullets) {
          nodes.push(
            <ul key={`ul-${i}-${bIdx}`} className="editorial-list">
              {lines.map((l, li) => (
                <li key={li}>{renderInlineMarkdown(l.trim().replace(/^[-*]\s+/, ''))}</li>
              ))}
            </ul>
          );
          return;
        }
        lines.forEach((line, lIdx) => {
          const trimmed = line.trim();
          if (/^#{1,3}\s+/.test(trimmed)) {
            nodes.push(
              <h3 key={`h-${i}-${bIdx}-${lIdx}`} className="editorial-subhead">
                {renderInlineMarkdown(trimmed.replace(/^#{1,3}\s+/, ''))}
              </h3>
            );
          } else {
            nodes.push(
              <p key={`p-${i}-${bIdx}-${lIdx}`}>{renderInlineMarkdown(trimmed)}</p>
            );
          }
        });
      });
    }
    const lang = parts[i + 1];
    const code = parts[i + 2];
    if (code !== undefined) {
      nodes.push(
        <div key={`c-${i}`} className="codex-code-block">
          <div className="codex-code-head">
            <span>{lang || 'code'}</span>
            <button type="button" onClick={() => onCopyCode(code)}>
              Copy
            </button>
          </div>
          <pre>
            <code>{code}</code>
          </pre>
        </div>
      );
    }
  }
  return nodes;
}

const VARIANTS = [
  { id: 'still', label: 'Still' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'saying', label: 'Saying' },
  { id: 'finding', label: 'Finding' },
  { id: 'results', label: 'Results' },
  { id: 'shatter', label: 'Shatter' },
  { id: 'vortex', label: 'Vortex' },
];

const THEMES = MIRAI_THEMES;

const QUICK_PROMPTS = [
  { icon: Globe, label: "What's happening in the news today?" },
  { icon: Cpu, label: 'Help me plan my day' },
  { icon: Terminal, label: 'Check my device status' },
];

const INITIAL_PROJECTS = [
  {
    id: 'p-1',
    name: 'Mirai Core',
    sharedMemory: ['Obsidian Vault Sync', '3D Shader Pipeline'],
    chats: [
      { id: 'pc-1', title: 'Neural Architecture', messages: [] },
      { id: 'pc-2', title: 'Shader Optimization', messages: [] },
    ],
  },
];

const INITIAL_CHATS = [
  { id: 'c-1', title: 'Daily Briefing', messages: [] },
  { id: 'c-2', title: 'Quick Diagnostics', messages: [] },
];

function loadSaved(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function loadProjects() {
  const projects = loadSaved('mirai_projects', INITIAL_PROJECTS);
  if (!Array.isArray(projects)) return INITIAL_PROJECTS;
  // Drop the removed OpenMausBot companion project from saved state.
  return projects.filter((project) => project?.id !== 'p-openmausbot');
}

function buildOfflineFallback(prompt, _projectContext, userName) {
  const low = prompt.toLowerCase().trim();
  const greetName = userName ? ` ${userName}` : '';
  if (['hi', 'hello', 'hey', 'hello gpt', 'hello ultron', 'hello mirai', 'hi mirai'].includes(low)) {
    return {
      kind: 'chat',
      title: '',
      body: `Hey${greetName}. What are we working on today?`,
      items: [],
      highlights: [],
    };
  }
  return {
    kind: 'chat',
    title: '',
    body: `${userName ? `${userName}, ` : ''}I couldn't reach that right now. Try sending it again in a moment.`,
    items: [],
    highlights: [],
  };
}

class OrbFallbackBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.setState({ failed: true });
  }
  render() {
    if (this.state.failed) {
      const s = this.props.size || 180;
      return (
        <div
          aria-hidden="true"
          style={{
            width: s,
            height: s,
            borderRadius: '50%',
            background: 'radial-gradient(circle at 35% 35%, rgba(255,255,255,0.35), rgba(255,42,95,0.25) 45%, rgba(0,0,0,0.9) 75%)',
            border: '1px solid rgba(255,255,255,0.18)',
          }}
        />
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [userName, setUserName] = useState(() => localStorage.getItem('mirai_user_name') || '');
  const [nameDraft, setNameDraft] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [projects, setProjects] = useState(() => loadProjects());
  const [chats, setChats] = useState(() => loadSaved('mirai_chats', INITIAL_CHATS));
  const [activeRef, setActiveRef] = useState({ type: 'chat', chatId: 'c-1' });
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 768 : true
  );
  const [orbSize, setOrbSize] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 480 ? 200 : 252
  );
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [phase, setPhase] = useState('idle'); // 'idle' | 'thinking' | 'finding' | 'saying' | 'results'
  const [statusText, setStatusText] = useState('Thinking...');
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('mirai_theme') || 'red';
    return ['violet', 'gold', 'emerald', 'titanium'].includes(saved) ? 'red' : saved;
  });
  const [themePopoverOpen, setThemePopoverOpen] = useState(false);
  const themePopoverRef = useRef(null);
  const [customColor, setCustomColor] = useState(() => {
    try { return localStorage.getItem('mirai_custom_accent') || ''; } catch { return ''; }
  });
  const [savedFusions, setSavedFusions] = useState(() => loadSavedCustomFusions());
  const [fusionColorA, setFusionColorA] = useState('#ff3b1f');
  const [fusionColorB, setFusionColorB] = useState('#1ea7ff');
  const [fusionName, setFusionName] = useState('');
  const [fusionNote, setFusionNote] = useState('');
  const [orbDesign, setOrbDesign] = useState(() => getSavedOrbDesign());
  // Roamies-style pre-setup wizard (MIRAI version): look + size preview before first run completes.
  const [previewDesign, setPreviewDesign] = useState(() => getSavedOrbDesign());
  const [previewSize, setPreviewSize] = useState('default');
  const [companionOn, setCompanionOn] = useState(() => {
    try { return localStorage.getItem('mirai_companion_orb') === '1'; } catch { return false; }
  });
  const PRESETUP_LINES = { hex: 'AT YOUR SERVICE.', singularity: 'READY WHEN YOU ARE.', fiery: "LET'S GO HOT." };
  const [persona, setPersona] = useState(() => localStorage.getItem('mirai_persona') || 'casual');
  const [manualVariant, setManualVariant] = useState('still');
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [graphOpen, setGraphOpen] = useState(false);
  const [hubOpen, setHubOpen] = useState(false);
  const [hubTab, setHubTab] = useState('overview');
  const [browserOpen, setBrowserOpen] = useState(false);
  const [browserLaunch, setBrowserLaunch] = useState({ url: '', mode: 'embed' });
  const [cameraOpen, setCameraOpen] = useState(false);
  const [agentCursorEnabled, setAgentCursorEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem('mirai_agent_cursor_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState('look');
  const [miraiConvOpen, setMiraiConvOpen] = useState(false);
  const [booting, setBooting] = useState(true);
  // Lite shell shader: WebGL mesh gradients paint flickering black tiles on
  // capture/GPU-weak machines (phone + Snipping Tool recordings). Phones and
  // <=6-thread PCs get a static CSS gradient instead.
  const liteShaderShell = useMemo(
    () =>
      (typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 900)) ||
      (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) <= 6),
    []
  );
  const [tourOpen, setTourOpen] = useState(() => localStorage.getItem('mirai_tour_completed_v1') !== '1');
  const [permPromptOpen, setPermPromptOpen] = useState(
    () => localStorage.getItem('mirai_perms_prompted') !== '1'
  );
  const [installTarget, setInstallTarget] = useState('pwa');
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installNotice, setInstallNotice] = useState('');
  const [browserPerms, setBrowserPerms] = useState({
    notifications: 'prompt',
    geolocation: 'prompt',
    storage: 'prompt',
  });
  const [backendPerms, setBackendPerms] = useState({
    system_telemetry: false,
    workspace_read: false,
    web_search: false,
    browser_automation: false,
    device_control: false,
    voice_audio: false,
    screen_vision: false,
  });
  const devicePlatform = useMemo(() => detectDevicePlatform(), []);
  const [cloudConfig, setCloudConfig] = useState(() => {
    const saved = loadSaved('mirai_cloud_config', { mode: 'auto', cloudUrl: '' });
    return {
      mode: saved?.mode || 'auto',
      cloudUrl: typeof saved?.cloudUrl === 'string' ? saved.cloudUrl : '',
    };
  });
  const [infisicalProtected, setInfisicalProtected] = useState(false);
  const [telemetry, setTelemetry] = useState(null);
  const [activeBrain, setActiveBrain] = useState('normal');
  const [selectedModel, setSelectedModel] = useState(() => {
    try { return localStorage.getItem('mirai_selected_model') || ''; } catch { return ''; }
  });
  const [nimModels, setNimModels] = useState([]);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [ttsEngine, setTtsEngine] = useState('edge-tts');
  const [ttsProvider, setTtsProvider] = useState(() => {
    try { return localStorage.getItem('mirai_tts_provider') || 'edge'; } catch { return 'edge'; }
  });
  const [ttsProviders, setTtsProviders] = useState({ edge: true, gemini: false });
  const [modelProviders, setModelProviders] = useState([]);
  const [selectedProvider, setSelectedProvider] = useState(() => {
    try { return localStorage.getItem('mirai_selected_provider') || 'nvidia'; } catch { return 'nvidia'; }
  });
  const [modelStatus, setModelStatus] = useState('');
  const [sysLogs, setSysLogs] = useState([]);
  const [features, setFeatures] = useState({});
  const [wakePhrase, setWakePhrase] = useState('hey mirai');
  const [knowledgeTitle, setKnowledgeTitle] = useState('');
  const [knowledgeText, setKnowledgeText] = useState('');
  const [knowledgeUrl, setKnowledgeUrl] = useState('');
  const [knowledgeItems, setKnowledgeItems] = useState([]);
  const [pairInfo, setPairInfo] = useState(null);
  const [pairCode, setPairCode] = useState('');
  const [pairedDevices, setPairedDevices] = useState([]);
  const [killSwitch, setKillSwitch] = useState(false);

  const shellRef = useRef(null);
  const rippleLayerRef = useRef(null);
  const chatEndRef = useRef(null);
  const messagesScrollRef = useRef(null);
  const abortRef = useRef(null);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);
  const audioRef = useRef(null);
  const cancelledRef = useRef(false);
  const fileInputRef = useRef(null);
  const chatInputRef = useRef(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 1800);
  }, []);

  useEffect(() => {
    try { localStorage.setItem('mirai_projects', JSON.stringify(projects)); } catch {}
  }, [projects]);

  useEffect(() => {
    try { localStorage.setItem('mirai_chats', JSON.stringify(chats)); } catch {}
  }, [chats]);

  useEffect(() => {
    try { localStorage.setItem('mirai_theme', theme); } catch {}
  }, [theme]);

  useEffect(() => {
    try {
      if (customColor) localStorage.setItem('mirai_custom_accent', customColor);
      else localStorage.removeItem('mirai_custom_accent');
    } catch {}
  }, [customColor]);

  useEffect(() => {
    try { localStorage.setItem('mirai_orb_design', orbDesign); } catch {}
  }, [orbDesign]);

  useEffect(() => {
    try { localStorage.setItem('mirai_persona', persona); } catch {}
  }, [persona]);

  useEffect(() => {
    try { localStorage.setItem('mirai_cloud_config', JSON.stringify(cloudConfig)); } catch {}
  }, [cloudConfig]);

  const [backendUrl, setBackendUrl] = useState(() => {
    try {
      const saved = localStorage.getItem('mirai_backend_url');
      if (saved) return JSON.parse(saved);
    } catch {}
    // Default: same-origin when hosted on https, otherwise http://127.0.0.1:8765
    if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
      return window.location.origin;
    }
    return 'http://127.0.0.1:8765';
  });

  useEffect(() => {
    try { localStorage.setItem('mirai_backend_url', JSON.stringify(backendUrl)); } catch {}
  }, [backendUrl]);

  const openHub = useCallback((tab = 'overview') => {
    setHubTab(tab);
    setHubOpen(true);
  }, []);

  const saveUserName = (e) => {
    e.preventDefault();
    const clean = nameDraft.trim();
    if (!clean) return;
    localStorage.setItem('mirai_user_name', clean);
    setUserName(clean);
    setNameDraft('');
    setOrbDesign(previewDesign);
    setCompanionOn(previewSize === 'companion');
    try { localStorage.setItem('mirai_companion_orb', previewSize === 'companion' ? '1' : '0'); } catch {}
    setEditingName(false);
    speakText(`Hello ${clean}. Mirai core is online.`);
  };

  const activeProject = useMemo(
    () =>
      activeRef.type === 'project'
        ? projects.find((p) => p.id === activeRef.projectId) || null
        : null,
    [activeRef.projectId, activeRef.type, projects]
  );

  const activeThread = useMemo(
    () =>
      activeRef.type === 'project'
        ? activeProject?.chats.find((c) => c.id === activeRef.chatId) || {
            id: 'empty',
            title: 'Select a chat',
            messages: [],
          }
        : chats.find((c) => c.id === activeRef.chatId) ||
          chats[0] || { id: 'empty', title: 'New Chat', messages: [] },
    [activeProject, activeRef.chatId, activeRef.type, chats]
  );

  const hasMessages = activeThread.messages.length > 0;

  const ctxMeter = useMemo(() => {
    const msgs = activeThread.messages || [];
    const lastUsage = [...msgs].reverse().find((m) => m.usage)?.usage;
    const est = Math.ceil(msgs.reduce((s, m) => s + String(m.body || m.text || '').length, 0) / 4);
    const used = Number(lastUsage?.total_tokens) > 0 ? Number(lastUsage.total_tokens) : est;
    const selCtx = (modelProviders || [])
      .flatMap((p) => p.models || [])
      .find((m) => (typeof m === 'string' ? m : m.id) === selectedModel)?.context_window;
    const win = Number(selCtx) > 0 ? Number(selCtx) : 128000;
    return {
      used,
      win,
      pct: Math.min(100, Math.round((used / win) * 100)),
      estimated: !(Number(lastUsage?.total_tokens) > 0),
    };
  }, [activeThread, modelProviders, selectedModel]);

  const clearContext = () => {
    if (!activeThread || activeThread.id === 'empty') return;
    if (activeRef.type === 'project') {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === activeRef.projectId
            ? { ...p, chats: p.chats.map((c) => (c.id === activeRef.chatId ? { ...c, messages: [] } : c)) }
            : p
        )
      );
    } else {
      setChats((prev) => prev.map((c) => (c.id === activeRef.chatId ? { ...c, messages: [] } : c)));
    }
    showToast('Context cleared');
  };

  // Ultron ApprovalBell (MIRAI style): pending device confirmations across chats.
  const firstPending = useMemo(() => {
    const findIn = (msgs) => (msgs || []).find((m) => m.pendingConfirmation);
    for (const c of chats) {
      const hit = findIn(c.messages);
      if (hit) return { type: 'chat', chatId: c.id, msgId: hit.id };
    }
    for (const p of projects) {
      for (const c of p.chats || []) {
        const hit = findIn(c.messages);
        if (hit) return { type: 'project', projectId: p.id, chatId: c.id, msgId: hit.id };
      }
    }
    return null;
  }, [chats, projects]);
  const pendingCount = useMemo(() => {
    let n = 0;
    const scan = (msgs) => (msgs || []).forEach((m) => { if (m.pendingConfirmation) n += 1; });
    chats.forEach((c) => scan(c.messages));
    projects.forEach((p) => (p.chats || []).forEach((c) => scan(c.messages)));
    return n;
  }, [chats, projects]);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Deep links: ?go=hub|vision|agents|pilot|vault|memory|routines|permissions|stats|palette|â€¦
  useEffect(() => {
    try {
      const go = new URLSearchParams(window.location.search).get('go');
      if (!go) return;
      const hubMap = {
        hub: 'overview',
        overview: 'overview',
        vision: 'vision',
        agents: 'agents',
        pilot: 'device',
        browser: 'device',
        device: 'device',
        vault: 'vault',
        departments: 'vault',
        skills: 'vault',
      };
      const sectionMap = {
        appearance: 'look',
        companion: 'look',
        memory: 'memory',
        routines: 'routines',
        shortcuts: 'shortcuts',
        permissions: 'permissions',
        voice: 'permissions',
        mic: 'permissions',
        connection: 'connection',
        channels: 'connection',
        install: 'install',
      };
      if (go === 'palette') {
        setPaletteOpen(true);
        return;
      }
      if (go === 'stats' || go === 'pulse') {
        window.dispatchEvent(new CustomEvent('mirai:expand-pulse'));
        return;
      }
      if (hubMap[go]) {
        openHub(hubMap[go]);
        return;
      }
      const section = sectionMap[go];
      if (section) {
        setSettingsOpen(true);
        setSettingsSection(section);
        setTimeout(() => document.getElementById(`settings-${section}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 350);
      }
    } catch {}
  }, [openHub]);
  const activeTheme = useMemo(
    () => resolveActiveTheme(theme, customColor),
    [theme, customColor]
  );

  const isFusionActive = isCustomFusionSpec(customColor);
  const singleCustomHex = isFusionActive ? '' : customColor;
  const activeFusionSlot = useMemo(
    () =>
      isFusionActive
        ? savedFusions.find((s) => encodeCustomFusion(s.colorA, s.colorB) === customColor) || null
        : null,
    [customColor, isFusionActive, savedFusions]
  );
  const activeThemeBadgeLabel = activeFusionSlot
    ? activeFusionSlot.name
    : isFusionActive
    ? 'Fusion'
    : singleCustomHex
    ? 'Custom'
    : activeTheme.label;

  const applyCustomFusion = useCallback((colorA, colorB) => {
    const spec = encodeCustomFusion(colorA, colorB);
    if (!spec) return;
    setCustomColor(spec);
  }, []);

  const handleSaveFusionSlot = useCallback(() => {
    if (savedFusions.length >= CUSTOM_FUSION_MAX_SLOTS) {
      setFusionNote(`All ${CUSTOM_FUSION_MAX_SLOTS} slots are full — delete one to save another.`);
      return;
    }
    const spec = encodeCustomFusion(fusionColorA, fusionColorB);
    if (!spec) return;
    const nextIdx = savedFusions.length + 1;
    const label = fusionName.trim().slice(0, 18) || `Fusion ${nextIdx}`;
    const slot = {
      id: `cf-${Date.now()}-${nextIdx}`,
      name: label,
      colorA: fusionColorA.toLowerCase(),
      colorB: fusionColorB.toLowerCase(),
    };
    const nextList = [...savedFusions, slot];
    setSavedFusions(nextList);
    saveCustomFusions(nextList);
    setCustomColor(spec);
    setFusionName('');
    setFusionNote(`Saved "${label}" (${nextList.length}/${CUSTOM_FUSION_MAX_SLOTS}).`);
  }, [fusionColorA, fusionColorB, fusionName, savedFusions]);

  const handleDeleteFusionSlot = useCallback(
    (slotId) => {
      const target = savedFusions.find((s) => s.id === slotId);
      const nextList = savedFusions.filter((s) => s.id !== slotId);
      setSavedFusions(nextList);
      saveCustomFusions(nextList);
      if (target && encodeCustomFusion(target.colorA, target.colorB) === customColor) {
        setCustomColor('');
      }
      setFusionNote(target ? `Deleted "${target.name}" (${nextList.length}/${CUSTOM_FUSION_MAX_SLOTS}).` : '');
    },
    [customColor, savedFusions]
  );
  const isGenerating = phase === 'thinking' || phase === 'finding' || phase === 'saying';

  useEffect(() => {
    const editor = chatInputRef.current;
    if (!editor || editor.tagName !== 'TEXTAREA') return;
    editor.style.height = 'auto';
    editor.style.height = `${Math.min(editor.scrollHeight, 160)}px`;
  }, [input]);

  const allThreadsForGraph = [
    ...projects.flatMap((p) => p.chats),
    ...chats,
  ];

  const fetchHealth = useCallback(async () => {
    if (cloudConfig.mode === 'cloud') {
      setTelemetry(null);
      return;
    }
    try {
      const h2 = await fetch(`${backendUrl}/health`, {
        signal: AbortSignal.timeout(1200),
      });
      if (h2.ok) {
        const d2 = await h2.json();
        if (typeof d2.infisical_protected === 'boolean') {
          setInfisicalProtected(d2.infisical_protected);
        }
        if (d2.telemetry || d2.pc_ram_load_pct !== undefined) {
          setTelemetry(
            d2.telemetry || {
              ram_percent: d2.pc_ram_load_pct,
              rss_mb: d2.ultron_rss_mb,
              disk_free_gb: d2.disk_free_gb,
            }
          );
        }
        if (d2.active_brain) setActiveBrain(d2.active_brain);
        if (typeof d2.selected_model === 'string') setSelectedModel(d2.selected_model);
        if (typeof d2.gemini_configured === 'boolean') setGeminiConfigured(d2.gemini_configured);
        if (typeof d2.tts_engine === 'string' && d2.tts_engine) setTtsEngine(d2.tts_engine);
        if (typeof d2.kill_switch === 'boolean') setKillSwitch(d2.kill_switch);
      }
    } catch {
      // Offline local backend; browser/cloud modes remain available
    }
  }, [backendUrl, cloudConfig.mode]);

  useEffect(() => {
    fetchHealth();
    const id = setInterval(fetchHealth, 15000);
    return () => clearInterval(id);
  }, [fetchHealth]);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    stopMiraiSpeech(() => setIsVoiceActive(false));
  }, []);

  const speakText = useCallback(
    async (text, callbacks = {}) => {
      if (!text) return;
      await speakMiraiText({
        text,
        apiBase: SEARCH_API_BASE,
        persona,
        rateScale: callbacks.rateScale,
        preferCloudOnly: cloudConfig.mode === 'cloud',
        ttsProvider,
        onStart: () => {
          setIsVoiceActive(true);
          callbacks.onStart?.();
        },
        onEnd: () => {
          setIsVoiceActive(false);
          callbacks.onEnd?.();
        },
      });
    },
    [cloudConfig.mode, persona, ttsProvider]
  );

  useEffect(() => {
    const onResize = () => setOrbSize(window.innerWidth < 480 ? 200 : 252);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      const target = e.target;
      const isTyping =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarOpen((o) => !o);
      } else if (
        e.key === '/' &&
        !isTyping &&
        !paletteOpen &&
        !hubOpen &&
        !settingsOpen &&
        !graphOpen &&
        !miraiConvOpen &&
        !tourOpen &&
        !permPromptOpen
      ) {
        e.preventDefault();
        chatInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (isGenerating) {
          cancelledRef.current = true;
          abortRef.current?.abort();
          setPhase('idle');
        }
        setPaletteOpen(false);
        setThemePopoverOpen(false);
        setHubOpen(false);
        setGraphOpen(false);
        setSettingsOpen(false);
        setEditingName(false);
        stopAudio();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [graphOpen, hubOpen, isGenerating, miraiConvOpen, paletteOpen, permPromptOpen, settingsOpen, stopAudio, tourOpen]);

  useEffect(() => {
    if (!themePopoverOpen) return undefined;
    const onPointerDown = (e) => {
      if (themePopoverRef.current && !themePopoverRef.current.contains(e.target)) {
        setThemePopoverOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [themePopoverOpen]);

  // Zero-lag GPU-only subtle click ripple inside isolated fixed overlay layer
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;
    const onPointerDown = (e) => {
      const layer = rippleLayerRef.current;
      if (!layer || (e.button !== 0 && e.pointerType === 'mouse')) return;
      const dot = document.createElement('span');
      dot.className = 'subtle-click-ripple';
      dot.style.left = `${e.clientX}px`;
      dot.style.top = `${e.clientY}px`;
      layer.appendChild(dot);
      const cleanup = () => dot.remove();
      dot.addEventListener('animationend', cleanup, { once: true });
      setTimeout(cleanup, 360);
    };
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setInstallNotice('MIRAI is installed on this device.');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const refreshPermissions = useCallback(async () => {
    const bp = await queryBrowserPermissions();
    setBrowserPerms(bp);
    try {
      const res = await fetch(`${backendUrl}/api/permissions`, {
        signal: AbortSignal.timeout(1200),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.permissions) setBackendPerms(data.permissions);
        window.dispatchEvent(new CustomEvent('mirai:health-refresh'));
      }
    } catch {}
  }, [backendUrl]);

  // Refresh backend perms on mount too, so Riya's mic gate
  // (micEnabled={backendPerms.voice_audio}) is correct after reload.
  useEffect(() => {
    refreshPermissions();
  }, [refreshPermissions]);

  useEffect(() => {
    if (settingsOpen) {
      refreshPermissions();
    }
  }, [settingsOpen, refreshPermissions]);

  const handleInstallApp = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setInstallNotice('Installing MIRAI app...');
        setInstallPrompt(null);
      }
      return;
    }
    if (devicePlatform === 'iOS') {
      setInstallNotice('In Safari, tap Share -> Add to Home Screen to install MIRAI.');
    } else if (devicePlatform === 'Android') {
      setInstallNotice('Open browser menu -> Install app / Add to Home screen.');
    } else {
      setInstallNotice('Use browser address bar Install icon, or run installers/install-mirai.bat (Windows) / install-mirai-unix.sh (macOS/Linux).');
    }
  };

  const handleToggleBackendPerm = async (key) => {
    const nextVal = !backendPerms[key];
    setBackendPerms((prev) => ({ ...prev, [key]: nextVal }));
    try {
      await fetch(`${backendUrl}/api/permissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: { [key]: nextVal } }),
      });
      window.dispatchEvent(new CustomEvent('mirai:health-refresh'));
    } catch {}
  };

  const handleGrantAllPermissions = async () => {
    const nextBrowser = await requestAllBrowserPermissions();
    setBrowserPerms(nextBrowser);
    try {
      const res = await fetch(`${backendUrl}/api/permissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grant_all: true }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.permissions) setBackendPerms(data.permissions);
        window.dispatchEvent(new CustomEvent('mirai:health-refresh'));
      }
    } catch {}
  };

  const orbVariant = isVoiceActive
    ? 'saying'
    : phase !== 'idle'
    ? phase
    : manualVariant;

  const nearBottomRef = useRef(true);
  useEffect(() => {
    if (nearBottomRef.current) chatEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [activeThread.messages.length, phase]);

  const pointerRafRef = useRef(null);
  const pointerPosRef = useRef({ x: 0, y: 0 });
  const handlePointerMove = useCallback((e) => {
    pointerPosRef.current.x = e.clientX;
    pointerPosRef.current.y = e.clientY;
    if (pointerRafRef.current) return;
    pointerRafRef.current = requestAnimationFrame(() => {
      pointerRafRef.current = null;
      const el = shellRef.current;
      if (!el) return;
      const px = pointerPosRef.current.x;
      const py = pointerPosRef.current.y;
      el.style.setProperty('--cursor-x', `${px}px`);
      el.style.setProperty('--cursor-y', `${py}px`);
      const nx = (px / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (py / Math.max(1, window.innerHeight) - 0.5) * 2;
      el.style.setProperty('--orb-px', `${(nx * 10).toFixed(2)}px`);
      el.style.setProperty('--orb-py', `${(ny * 8).toFixed(2)}px`);
    });
  }, []);

  const appendMessage = (target, msg) => {
    if (target.type === 'project') {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === target.projectId
            ? {
                ...p,
                chats: p.chats.map((c) =>
                  c.id === target.chatId ? { ...c, messages: [...c.messages, msg] } : c
                ),
              }
            : p
        )
      );
    } else {
      setChats((prev) =>
        prev.map((c) =>
          c.id === target.chatId ? { ...c, messages: [...c.messages, msg] } : c
        )
      );
    }
  };

  const updateMessage = (target, msgId, patch) => {
    const applyPatch = (m) => (m.id === msgId ? { ...m, ...patch } : m);
    if (target.type === 'project') {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === target.projectId
            ? {
                ...p,
                chats: p.chats.map((c) =>
                  c.id === target.chatId ? { ...c, messages: c.messages.map(applyPatch) } : c
                ),
              }
            : p
        )
      );
    } else {
      setChats((prev) =>
        prev.map((c) =>
          c.id === target.chatId ? { ...c, messages: c.messages.map(applyPatch) } : c
        )
      );
    }
  };

  const handleFileAttach = async (e) => {
    const files = Array.from(e.target.files || []);
    const loaded = await Promise.all(
      files.slice(0, 3).map(
        (f) =>
          new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve({
                name: f.name,
                content: typeof reader.result === 'string' ? reader.result.slice(0, 4000) : '',
              });
            reader.onerror = () => resolve({ name: f.name, content: '' });
            reader.readAsText(f);
          })
      )
    );
    setAttachments((prev) => [...prev, ...loaded]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const sendPrompt = async (text) => {
    const trimmed = text.trim();
    if ((!trimmed && attachments.length === 0) || isGenerating) return;

    const currentAttachments = attachments;
    const attachText = currentAttachments.length
      ? `\n\n[Attached files:\n${currentAttachments
          .map((a) => `--- ${a.name} ---\n${a.content}`)
          .join('\n')}]`
      : '';
    const displayPrompt =
      trimmed || `Analyzed ${currentAttachments.map((a) => a.name).join(', ')}`;

    // Instant local command: battery status without any LLM call (works on Android too)
    if (/^battery\b/i.test(trimmed) && attachments.length === 0 && navigator.getBattery) {
      try {
        const batt = await navigator.getBattery();
        const pct = Math.round((batt.level || 0) * 100);
        const battMsg = { id: `u-${Date.now()}`, role: 'user', text: displayPrompt };
        const battTarget =
          activeRef.type === 'project' && activeProject
            ? { type: 'project', projectId: activeProject.id, chatId: activeThread.id }
            : { type: 'chat', chatId: activeThread.id };
        appendMessage(battTarget, battMsg);
        appendMessage(battTarget, {
          id: `msg-${Date.now()}`,
          role: 'ultron',
          title: '',
          subtitle: '',
          body: `Battery at ${pct}%${batt.charging ? ' (charging)' : ''}.`,
          items: [],
          highlights: [],
          pendingConfirmation: null,
        });
        setInput('');
        return;
      } catch {
        /* fall through to normal flow */
      }
    }

    stopAudio();
    cancelledRef.current = false;
    const userMsg = { id: `u-${Date.now()}`, role: 'user', text: displayPrompt };
    const target =
      activeRef.type === 'project' && activeProject
        ? { type: 'project', projectId: activeProject.id, chatId: activeThread.id }
        : { type: 'chat', chatId: activeThread.id };

    if (target.type === 'project') {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === target.projectId
            ? {
                ...p,
                sharedMemory: [...p.sharedMemory, displayPrompt.slice(0, 24)],
                chats: p.chats.map((c) =>
                  c.id === target.chatId
                    ? {
                        ...c,
                        title: c.messages.length === 0 ? displayPrompt.slice(0, 24) : c.title,
                        messages: [...c.messages, userMsg],
                      }
                    : c
                ),
              }
            : p
        )
      );
    } else {
      setChats((prev) =>
        prev.map((c) =>
          c.id === target.chatId
            ? {
                ...c,
                title: c.messages.length === 0 ? displayPrompt.slice(0, 24) : c.title,
                messages: [...c.messages, userMsg],
              }
            : c
        )
      );
    }

    setInput('');
    setAttachments([]);

    const setBackendPermValue = async (key, nextVal) => {
      setBackendPerms((prev) => ({ ...prev, [key]: nextVal }));
      try {
        await fetch(`${backendUrl}/api/permissions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ permissions: { [key]: nextVal } }),
        });
        window.dispatchEvent(new CustomEvent('mirai:health-refresh'));
      } catch {}
    };

    const localAction = runLocalChatAction(displayPrompt, {
      apiBase: backendUrl,
      openBrowser: (url = '', mode = 'embed') => {
        dispatchAgentCursor({ target: '#mirai-browser-trigger', label: 'Opening Browser' });
        setBrowserLaunch({ url, mode });
        setBrowserOpen(true);
      },
      openCamera: () => {
        dispatchAgentCursor({ target: '#mirai-camera-trigger', label: 'Opening Camera' });
        setCameraOpen(true);
      },
      openHub: (tabName) => openHub(tabName),
      openRiya: () => {
        stopAudio();
        setMiraiConvOpen(true);
      },
      openSettings: (sec) => {
        setSettingsOpen(true);
        setSettingsSection(sec);
      },
      setTheme: (id) => {
        setCustomColor('');
        setTheme(id);
      },
      setAgentCursor: (enabled) => {
        setAgentCursorEnabled(enabled);
        try {
          localStorage.setItem('mirai_agent_cursor_v1', enabled ? '1' : '0');
        } catch {}
      },
      setBackendPerm: setBackendPermValue,
      goHome,
      createNewChat,
    });

    if (localAction) {
      if (!localAction.silent) {
        appendMessage(target, {
          id: `msg-${Date.now()}`,
          role: 'ultron',
          title: '',
          subtitle: '',
          body: localAction.body,
          items: [],
          highlights: [],
          pendingConfirmation: null,
          pendingPermGrant: localAction.pendingPermGrant || null,
          effort: localAction.effort || 'low',
        });
      }
      setPhase('idle');
      setStatusText('');
      return;
    }

    setStatusText('Thinking...');
    setPhase('thinking');

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let streamMsgId = null;
    let streamText = '';

    try {
      const result = await runMiraiCloudAgent({
        prompt: displayPrompt,
        attachText,
        userName,
        persona,
        activeProject,
        activeThread,
        cloudConfig,
        brain: activeBrain,
        localApiBase: backendUrl,
        localSearchBase: SEARCH_API_BASE,
        needsWeb: needsLiveWebSearch(displayPrompt),
        onStep: (stepText) => {
          if (cancelledRef.current) return;
          setStatusText(stepText || 'Thinking...');
          setPhase('thinking');
        },
        signal: ctrl.signal,
        onToken: (delta) => {
          if (cancelledRef.current || !delta) return;
          if (!streamMsgId) {
            streamMsgId = `msg-${Date.now()}`;
            appendMessage(target, {
              id: streamMsgId,
              role: 'ultron',
              title: '',
              subtitle: '',
              body: '',
              items: [],
              highlights: [],
              pendingConfirmation: null,
            });
          }
          streamText += delta;
          updateMessage(target, streamMsgId, { body: streamText });
          setPhase('saying');
        },
      });

      if (cancelledRef.current) return;

      if (result) {
        const reply = {
          id: streamMsgId || `msg-${Date.now()}`,
          role: 'ultron',
          title: result.title || '',
          subtitle: result.subtitle || '',
          body: result.body,
          items: result.items || [],
          highlights: [],
          pendingConfirmation: result.pendingConfirmation || null,
          effort: result.effort || '',
          providerUsed: result.provider_used || '',
          modelUsed: result.model || '',
          failoverFrom: result.failover_from || null,
          latencyMs: result.latency_ms || null,
          usage: result.usage || null,
          contextWindow: result.context_window || null,
        };
        if (streamMsgId) {
          updateMessage(target, streamMsgId, reply);
        } else {
          appendMessage(target, reply);
        }
        setPhase('results');
        if (result.failover_from) showToast('Switched to a free backup model');
        // Do not speak infrastructure/configuration errors as if they were an answer.
        if (!['unavailable', 'configuration-required'].includes(result.transport)) {
          speakText(result.body);
        }
        fetchHealth();
        setTimeout(() => setPhase('idle'), 1600);
        return;
      }

      const fallbackReply = {
        id: `msg-${Date.now()}`,
        role: 'ultron',
        ...buildOfflineFallback(displayPrompt, activeProject, userName),
      };
      appendMessage(target, fallbackReply);
      setPhase('results');
      setTimeout(() => setPhase('idle'), 1600);
    } catch (err) {
      if (cancelledRef.current || err.name === 'AbortError') return;
      const fallbackReply = {
        id: `msg-${Date.now()}`,
        role: 'ultron',
        ...buildOfflineFallback(displayPrompt, activeProject, userName),
      };
      appendMessage(target, fallbackReply);
      setPhase('results');
      setTimeout(() => setPhase('idle'), 1600);
    } finally {
      abortRef.current = null;
    }
  };

  const stopGenerating = () => {
    cancelledRef.current = true;
    if (abortRef.current) abortRef.current.abort();
    setPhase('idle');
  };

  const fetchNimModels = useCallback(async () => {
    if (cloudConfig.mode === 'cloud') return;
    try {
      const res = await fetch(`${backendUrl}/api/nim/models`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.available_models)) setNimModels(data.available_models);
      if (typeof data.selected_model === 'string') setSelectedModel(data.selected_model);
      if (typeof data.gemini_configured === 'boolean') setGeminiConfigured(data.gemini_configured);
      if (Array.isArray(data.providers)) setModelProviders(data.providers);
      if (data.tts_providers && typeof data.tts_providers === 'object') setTtsProviders(data.tts_providers);
      if (typeof data.selected_provider === 'string' && data.selected_provider) setSelectedProvider(data.selected_provider);
      if (typeof data.tts_engine === 'string' && data.tts_engine) setTtsEngine(data.tts_engine);
      setModelStatus(
        data.available_count > 0
          ? `${data.available_count} live NVIDIA models loaded.`
          : 'Showing built-in models (Auto). Connect the PC app for the live list.'
      );
    } catch {
      setModelStatus('Connect the MIRAI app on this PC to browse live models here.');
    }
  }, [backendUrl, cloudConfig.mode]);

  const switchModel = useCallback(
    async (encoded) => {
      const raw = String(encoded || '').trim();
      const sep = raw.indexOf('|');
      const provider = sep > 0 ? raw.slice(0, sep) : selectedProvider || 'nvidia';
      const clean = sep > 0 ? raw.slice(sep + 1) : raw;
      setSelectedModel(clean);
      setSelectedProvider(provider);
      try {
        if (clean) localStorage.setItem('mirai_selected_model', clean);
        else localStorage.removeItem('mirai_selected_model');
        localStorage.setItem('mirai_selected_provider', provider);
      } catch {}
      try {
        const res = await fetch(`${backendUrl}/api/nim/model`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: clean, provider }),
        });
        if (res.ok) {
          setModelStatus(clean ? `Active model: ${clean}` : 'Active model: Auto (role routing)');
        } else {
          setModelStatus('Could not update model on backend.');
        }
      } catch {
        setModelStatus('Saved preference locally; backend offline.');
      }
    },
    [backendUrl, selectedProvider]
  );

  const loadFeatures = useCallback(async () => {
    try {
      const res = await fetch(`${backendUrl}/api/settings/features`, { signal: AbortSignal.timeout(4000) });
      const data = await res.json().catch(() => null);
      if (data?.ok) {
        setFeatures(data.features || {});
        if (data.wake_phrase) setWakePhrase(data.wake_phrase);
      }
    } catch {}
  }, [backendUrl]);

  const toggleFeature = useCallback(
    async (key, on) => {
      setFeatures((prev) => ({ ...prev, [key]: on }));
      try {
        await fetch(`${backendUrl}/api/settings/features`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ switchers: { [key]: on } }),
        });
      } catch {}
    },
    [backendUrl]
  );

  const saveWakePhrase = useCallback(async () => {
    try {
      await fetch(`${backendUrl}/api/settings/features`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ switchers: { wake_phrase: wakePhrase } }),
      });
      showToast('Wake phrase saved');
    } catch {}
  }, [backendUrl, wakePhrase]);

  // Wake word (best-effort browser SpeechRecognition; only when feature + mic on)
  useEffect(() => {
    if (!features.wake_word || !backendPerms.voice_audio) return undefined;
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) return undefined;
    let stopped = false;
    let recog = null;
    let restartTimer = 0;
    const phrase = (wakePhrase || 'hey mirai').toLowerCase().trim();
    const start = () => {
      if (stopped) return;
      try {
        recog = new Ctor();
        recog.lang = 'en-US';
        recog.continuous = true;
        recog.interimResults = true;
        recog.onresult = (event) => {
          let heard = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            heard += `${event.results[i]?.[0]?.transcript || ''} `;
          }
          if (phrase && heard.toLowerCase().includes(phrase)) {
            stopped = true; // prevent onend-restart from fighting Riya's mic
            fetch(`${backendUrl}/api/wakeword/trigger`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ switchers: { phrase } }),
            }).catch(() => null);
            try { recog.stop(); } catch {}
            stopAudio();
            setMiraiConvOpen(true);
          }
        };
        recog.onend = () => {
          if (!stopped) restartTimer = setTimeout(start, 1200);
        };
        recog.onerror = (event) => {
          if (stopped) return;
          // Permanent errors (permission/capture/service) must not retry-loop.
          if (event?.error && ['not-allowed', 'audio-capture', 'service-not-allowed'].includes(event.error)) {
            stopped = true;
            return;
          }
          restartTimer = setTimeout(start, 2000);
        };
        recog.start();
      } catch {
        if (!stopped) restartTimer = setTimeout(start, 2000);
      }
    };
    start();
    return () => {
      stopped = true;
      if (restartTimer) clearTimeout(restartTimer);
      try { recog?.abort(); } catch {}
    };
  }, [features.wake_word, backendPerms.voice_audio, wakePhrase, backendUrl]);

  useEffect(() => {
    loadFeatures();
  }, [loadFeatures]);

  useEffect(() => {
    if (settingsOpen) loadFeatures();
  }, [settingsOpen, loadFeatures]);

  const loadSysLogs = useCallback(async () => {
    try {
      const res = await fetch(`${backendUrl}/api/settings/logs?limit=100`);
      const data = await res.json().catch(() => null);
      if (data?.ok) setSysLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch {}
  }, [backendUrl]);

  const runReflectionNow = useCallback(async () => {
    try {
      const res = await fetch(`${backendUrl}/api/settings/reflect`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      showToast(data?.ok ? `Reflection saved: ${(data.updated || []).join(', ') || 'no changes'}` : data?.error || 'Reflection unavailable.');
    } catch {
      showToast('Reflection failed — is the local backend running?');
    }
  }, [backendUrl]);

  const loadKnowledgeItems = useCallback(async () => {
    try {
      const res = await fetch(`${backendUrl}/api/knowledge/items`);
      const data = await res.json().catch(() => null);
      if (data?.ok) setKnowledgeItems(Array.isArray(data.items) ? data.items : []);
    } catch {}
  }, [backendUrl]);

  const dumpKnowledge = useCallback(async () => {
    if (!knowledgeText.trim()) {
      showToast('Paste some notes first.');
      return;
    }
    try {
      const res = await fetch(`${backendUrl}/api/knowledge/dump`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: knowledgeTitle, text: knowledgeText, url: knowledgeUrl }),
      });
      const data = await res.json().catch(() => null);
      showToast(data?.ok ? 'Saved to My Knowledge ✓' : data?.error || 'Could not save.');
      if (data?.ok) {
        setKnowledgeText('');
        loadKnowledgeItems();
      }
    } catch {
      showToast('Save failed — is the local backend running?');
    }
  }, [backendUrl, knowledgeTitle, knowledgeText, knowledgeUrl, loadKnowledgeItems]);

  const synthesizeKnowledge = useCallback(async () => {
    if (!knowledgeText.trim()) {
      showToast('Paste some notes first, then synthesize.');
      return;
    }
    try {
      const res = await fetch(`${backendUrl}/api/knowledge/synthesize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: knowledgeTitle, text: knowledgeText, url: knowledgeUrl }),
      });
      const data = await res.json().catch(() => null);
      showToast(data?.ok ? `Synthesis saved ✓ (${data.provider || ''})` : data?.error || 'Synthesis unavailable.');
      if (data?.ok) loadKnowledgeItems();
    } catch {
      showToast('Synthesis failed — is the local backend running?');
    }
  }, [backendUrl, knowledgeTitle, knowledgeText, knowledgeUrl, loadKnowledgeItems]);

  useEffect(() => {
    if (settingsOpen) {
      fetchNimModels();
    }
  }, [settingsOpen, fetchNimModels]);

  const switchBrain = async (brainId) => {
    setActiveBrain(brainId);
    try {
      await fetch(`${backendUrl}/brain/switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brain: brainId }),
      });
      fetchHealth();
      speakText(`Switched brain to ${brainId}`);
    } catch {}
  };

  const toggleKillSwitch = async () => {
    const next = !killSwitch;
    setKillSwitch(next);
    try {
      await fetch(`${backendUrl}/kill-switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engaged: next }),
      });
      fetchHealth();
      speakText(next ? 'Kill switch engaged. All tools blocked.' : 'Kill switch cleared.');
    } catch {}
  };

  const handleConfirmPermGrant = async (msgId, permKey, permLabel, approve) => {
    if (approve) {
      setBackendPerms((prev) => ({ ...prev, [permKey]: true }));
      try {
        await fetch(`${backendUrl}/api/permissions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ permissions: { [permKey]: true } }),
        });
        window.dispatchEvent(new CustomEvent('mirai:health-refresh'));
      } catch {}
    }
    const statusBlock = approve
      ? `\n\nEnabled **${permLabel}**.`
      : `\n\nKept **${permLabel}** off.`;
    const updateMsg = (m) =>
      m.id === msgId ? { ...m, body: `${m.body}${statusBlock}`, pendingPermGrant: null } : m;
    setProjects((prev) =>
      prev.map((p) => ({
        ...p,
        chats: (p.chats || []).map((c) => ({ ...c, messages: (c.messages || []).map(updateMsg) })),
      }))
    );
    setChats((prev) =>
      prev.map((c) => ({ ...c, messages: (c.messages || []).map(updateMsg) }))
    );
  };

  const handleConfirmToken = async (msgId, token, approve) => {
    try {
      const res = await fetch(`${backendUrl}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, approve }),
      });
      const out = await res.json();
      const statusBlock = approve
        ? `\n\n\`\`\`json\n${JSON.stringify(out, null, 2)}\n\`\`\``
        : '\n\nAction denied.';
      const updateMsg = (m) =>
        m.id === msgId ? { ...m, body: `${m.body}${statusBlock}`, pendingConfirmation: null } : m;
      setProjects((prev) =>
        prev.map((p) => ({
          ...p,
          chats: p.chats.map((c) => ({ ...c, messages: c.messages.map(updateMsg) })),
        }))
      );
      setChats((prev) => prev.map((c) => ({ ...c, messages: c.messages.map(updateMsg) })));
      speakText(approve ? 'Approved and executed' : 'Action denied');
    } catch {}
  };

  // Phase 6: 5-second auto-write countdown (only when feature.auto_write_5s is ON)
  const [countdownLeft, setCountdownLeft] = useState(null);
  const countdownHandledRef = useRef('');
  const pendingMsg = (activeThread.messages || []).find((m) => m.pendingConfirmation) || null;
  const pendingToken = pendingMsg?.pendingConfirmation?.token || '';
  useEffect(() => {
    if (!features.auto_write_5s || !pendingMsg || !pendingToken) {
      setCountdownLeft(null);
      return undefined;
    }
    if (countdownHandledRef.current === pendingToken) return undefined;
    setCountdownLeft(5);
    const msgId = pendingMsg.id;
    const iv = setInterval(() => {
      setCountdownLeft((n) => {
        if (n === null) return null;
        if (n <= 1) {
          clearInterval(iv);
          countdownHandledRef.current = pendingToken;
          handleConfirmToken(msgId, pendingToken, true);
          return 0;
        }
        return n - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [features.auto_write_5s, pendingToken]);

  const cancelPendingWrite = async () => {
    if (!pendingMsg || !pendingToken) return;
    countdownHandledRef.current = pendingToken;
    try {
      await fetch(`${backendUrl}/api/actions/${encodeURIComponent(pendingToken)}/cancel`, { method: 'POST' });
    } catch {}
    handleConfirmToken(pendingMsg.id, pendingToken, false);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isGenerating) {
      stopGenerating();
    } else if (input.trim() || attachments.length > 0) {
      sendPrompt(input);
    }
  };

  const createNewChat = () => {
    const newId = `c-${Date.now()}`;
    setChats((prev) => [{ id: newId, title: 'New Chat', messages: [] }, ...prev]);
    setActiveRef({ type: 'chat', chatId: newId });
    setPhase('idle');
    setTimeout(() => chatInputRef.current?.focus(), 40);
  };

  const goHome = useCallback(() => {
    stopAudio();
    const existingEmpty = chats.find((c) => !c.messages?.length);
    if (existingEmpty) {
      setActiveRef({ type: 'chat', chatId: existingEmpty.id });
    } else {
      const newId = `c-${Date.now()}`;
      setChats((prev) => [{ id: newId, title: 'New Chat', messages: [] }, ...prev]);
      setActiveRef({ type: 'chat', chatId: newId });
    }
    setPhase('idle');
    setTimeout(() => chatInputRef.current?.focus(), 40);
  }, [chats, stopAudio]);

  const toggleAgentCursor = useCallback(() => {
    setAgentCursorEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mirai_agent_cursor_v1', next ? '1' : '0');
      } catch {
        /* ignore quota */
      }
      if (next) dispatchAgentCursor({ target: '.hud-topbar', label: 'Agentic Cursor ON', click: false });
      return next;
    });
  }, []);

  useEffect(() => {
    const onAltBack = (e) => {
      if (e.altKey && e.key === 'ArrowLeft' && hasMessages) {
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        goHome();
      }
    };
    window.addEventListener('keydown', onAltBack);
    return () => window.removeEventListener('keydown', onAltBack);
  }, [goHome, hasMessages]);

  const createNewProject = () => {
    const pId = `p-${Date.now()}`;
    const cId = `pc-${Date.now()}`;
    setProjects((prev) => [
      {
        id: pId,
        name: `Project ${prev.length + 1}`,
        sharedMemory: ['Shared Core'],
        chats: [{ id: cId, title: 'Overview', messages: [] }],
      },
      ...prev,
    ]);
    setActiveRef({ type: 'project', projectId: pId, chatId: cId });
    setPhase('idle');
  };

  const addChatToProject = (projectId) => {
    const cId = `pc-${Date.now()}`;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? { ...p, chats: [{ id: cId, title: 'New Project Chat', messages: [] }, ...p.chats] }
          : p
      )
    );
    setActiveRef({ type: 'project', projectId, chatId: cId });
    setPhase('idle');
  };

  const deleteProject = (e, projectId) => {
    e.stopPropagation();
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (activeRef.type === 'project' && activeRef.projectId === projectId && chats[0]) {
      setActiveRef({ type: 'chat', chatId: chats[0].id });
    }
  };

  const deleteProjectChat = (e, projectId, chatId) => {
    e.stopPropagation();
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId ? { ...p, chats: p.chats.filter((c) => c.id !== chatId) } : p
      )
    );
  };

  const deleteChat = (e, chatId) => {
    e.stopPropagation();
    setChats((prev) => {
      const next = prev.filter((c) => c.id !== chatId);
      if (activeRef.type === 'chat' && activeRef.chatId === chatId) {
        if (next[0]) setActiveRef({ type: 'chat', chatId: next[0].id });
        else if (projects[0]?.chats[0]) {
          setActiveRef({ type: 'project', projectId: projects[0].id, chatId: projects[0].chats[0].id });
        }
      }
      return next;
    });
  };

  const copyText = (id, text) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    showToast('Copied to clipboard');
    setTimeout(() => setCopiedId(null), 1600);
  };

  const closeMiraiConv = useCallback(() => setMiraiConvOpen(false), []);

  const renderOrb = (size, customVariant) => {
    const activeVar = customVariant || orbVariant;
    return (
      <OrbFallbackBoundary size={size}>
        <MiraiOrb
          design={orbDesign}
          size={size}
          variant={activeVar}
          theme={theme}
          customColor={customColor}
          isActive={isGenerating}
        />
      </OrbFallbackBoundary>
    );
  };

  const runAgentInConversation = useCallback(
    ({ prompt, signal, onStep }) =>
      runMiraiCloudAgent({
        prompt,
        userName,
        persona,
        activeProject,
        activeThread,
        cloudConfig,
        brain: activeBrain,
        localApiBase: backendUrl,
        localSearchBase: SEARCH_API_BASE,
        needsWeb: needsLiveWebSearch(prompt),
        onStep,
        signal,
      }),
    [activeBrain, activeProject, activeThread, backendUrl, cloudConfig, persona, userName]
  );

  return (
    <MotionConfig reducedMotion="user">
    <div
      ref={shellRef}
      className="ultron-workspace"
      data-theme={theme}
      data-orb-design={orbDesign}
      style={activeTheme.cssVars}
      onPointerMove={handlePointerMove}
    >
      <div ref={rippleLayerRef} className="click-ripple-layer" aria-hidden="true" />

      <div className="cursor-spotlight" aria-hidden="true" />
      <div className="horizon-shader-wrap" aria-hidden="true">
        {!booting &&
          (liteShaderShell ? (
            <div
              style={{
                width: '100%',
                height: '100%',
                opacity: 0.92,
                background: `radial-gradient(120% 90% at 50% 0%, ${activeTheme.mesh[1]}55 0%, transparent 55%), radial-gradient(90% 70% at 80% 100%, ${activeTheme.mesh[0]}44 0%, transparent 60%), #000000`,
              }}
            />
          ) : (
            <MeshGradient
              colors={activeTheme.mesh}
              distortion={0.95}
              swirl={0.55}
              speed={phase === 'finding' ? 1.25 : 0.72}
              style={{ width: '100%', height: '100%', opacity: 0.92 }}
            />
          ))}
        <div className="horizon-fade-mask" />
      </div>

      <AnimatePresence initial={false}>
        {sidebarOpen && (
          <motion.div
            className="sidebar-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {sidebarOpen && (
          <motion.aside
            className="ultron-sidebar"
            initial={{ x: -260, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -260, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
          >
            <div className="sidebar-brand">
              <span className="brand-mark">MIRAI</span>
              <button
                type="button"
                className="icon-btn mobile-only"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close sidebar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sidebar-actions-row">
              <button type="button" className="new-chat-btn" onClick={createNewChat}>
                <Plus size={14} />
                <span>New Chat</span>
              </button>
              <button type="button" className="new-chat-btn" onClick={createNewProject}>
                <FolderKanban size={14} />
                <span>Project</span>
              </button>
            </div>

            <div className="thread-list">
              <div className="sidebar-section-label">Projects · Shared Memory</div>
              {projects.map((p) => (
                <div key={p.id} className="project-group">
                  <div className="project-header-row">
                    <span className="project-title">
                      <FolderKanban size={12} />
                      {p.name}
                    </span>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="mini-icon-btn"
                        onClick={() => addChatToProject(p.id)}
                        title="Add chat to project"
                        aria-label={`Add chat to ${p.name}`}
                      >
                        <Plus size={12} />
                      </button>
                      <button
                        type="button"
                        className="mini-icon-btn danger"
                        onClick={(e) => deleteProject(e, p.id)}
                        title="Delete project"
                        aria-label={`Delete ${p.name}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  <div className="project-chats">
                    {p.chats.map((c) => {
                      const isAct = activeRef.type === 'project' && activeRef.chatId === c.id;
                      return (
                        <div
                          key={c.id}
                          className={`thread-item nested ${isAct ? 'active' : ''}`}
                          onClick={() => setActiveRef({ type: 'project', projectId: p.id, chatId: c.id })}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') setActiveRef({ type: 'project', projectId: p.id, chatId: c.id });
                          }}
                        >
                          <span className="thread-title-text">{c.title}</span>
                          <button
                            type="button"
                            className="mini-icon-btn danger item-del"
                            onClick={(e) => deleteProjectChat(e, p.id, c.id)}
                            aria-label={`Delete ${c.title}`}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="sidebar-section-label" style={{ marginTop: 10 }}>
                Chats · Individual Memory
              </div>
              {chats.map((c) => {
                const isAct = activeRef.type === 'chat' && activeRef.chatId === c.id;
                return (
                  <div
                    key={c.id}
                    className={`thread-item ${isAct ? 'active' : ''}`}
                    onClick={() => setActiveRef({ type: 'chat', chatId: c.id })}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setActiveRef({ type: 'chat', chatId: c.id });
                    }}
                  >
                    <span className="thread-title-text">
                      <MessageSquare size={12} style={{ marginRight: 6, opacity: 0.6 }} />
                      {c.title}
                    </span>
                    <button
                      type="button"
                      className="mini-icon-btn danger item-del"
                      onClick={(e) => deleteChat(e, c.id)}
                      aria-label={`Delete ${c.title}`}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="sidebar-controls">
              <button
                type="button"
                className="user-profile-btn"
                onClick={() => openHub('overview')}
              >
                <LayoutGrid size={13} />
                <span>Workspace Hub</span>
              </button>
              <button
                type="button"
                className="user-profile-btn"
                onClick={() => {
                  setNameDraft(userName);
                  setEditingName(true);
                }}
              >
                <User size={13} />
                <span>{userName || 'Set Your Name'}</span>
              </button>
              <button
                type="button"
                className="user-profile-btn"
                onClick={() => setSettingsOpen(true)}
              >
                <SlidersHorizontal size={13} />
                <span>Customize &amp; Security</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <main className="ultron-main">
        <header className="hud-topbar">
          <div className="hud-left">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSidebarOpen((o) => !o)}
              aria-label="Toggle sidebar"
            >
              <PanelLeft size={17} />
            </button>
            {hasMessages && (
              <button
                type="button"
                className="hud-home-btn"
                onClick={goHome}
                aria-label="Back to home screen"
                title="Back to Home Screen (Alt+Left)"
              >
                <ArrowLeft size={14} />
                <span>Home</span>
              </button>
            )}
            <span className="hud-session-title">{activeThread.title}</span>
            {userName && !editingName && (
              <button
                type="button"
                className="hud-mode-badge"
                onClick={() => {
                  setSettingsOpen(true);
                  setSettingsSection('look');
                }}
                title="Active persona & brain mode"
              >
                <span className="greeting-dot" aria-hidden="true" />
                <span>{getPersona(persona).label}</span>
                <span className="hud-mode-sep">·</span>
                <span>{BRAINS.find((b) => b.id === activeBrain)?.label || 'Normal'}</span>
              </button>
            )}
          </div>

          <div className="hud-right-actions">
            <div className="hud-theme-wrap" ref={themePopoverRef}>
              <button
                type="button"
                className="hud-theme-btn"
                onClick={() => setThemePopoverOpen((o) => !o)}
                aria-expanded={themePopoverOpen}
                aria-label="Quick switch color theme"
                title="Quick switch color theme"
              >
                <span
                  className="hud-theme-dot"
                  style={{ background: singleCustomHex || activeTheme.swatchBg || activeTheme.swatch }}
                  aria-hidden="true"
                />
                <span className="hud-theme-label">{activeThemeBadgeLabel}</span>
              </button>
              <AnimatePresence>
                {themePopoverOpen && (
                  <motion.div
                    className="hud-theme-popover"
                    role="dialog"
                    aria-label="Quick theme switcher"
                    initial={{ opacity: 0, y: -6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.97 }}
                    transition={{ duration: 0.14 }}
                  >
                    <div className="hud-theme-popover-title">Quick Theme</div>
                    <div className="hud-theme-grid">
                      {Object.entries(MIRAI_THEMES).map(([id, cfg]) => {
                        const isAct = !customColor && theme === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            className={`theme-swatch-btn ${isAct ? 'active' : ''}`}
                            onClick={() => {
                              setCustomColor('');
                              setTheme(id);
                              setThemePopoverOpen(false);
                            }}
                          >
                            <span
                              className="theme-swatch-dot"
                              style={{ background: cfg.swatchBg || cfg.swatch }}
                              aria-hidden="true"
                            />
                            <span>{cfg.label}</span>
                          </button>
                        );
                      })}
                      <label className={`theme-swatch-btn theme-custom-picker ${singleCustomHex ? 'active' : ''}`} title="Custom accent color">
                        <span
                          className="theme-swatch-dot"
                          style={{
                            background: singleCustomHex || 'conic-gradient(#ff3b1f, #ffe600, #1ea7ff, #f4f4f5, #ff3b1f)',
                          }}
                          aria-hidden="true"
                        />
                        <span>Custom</span>
                        <input
                          type="color"
                          aria-label="Quick custom accent color"
                          value={singleCustomHex || activeTheme.swatch || '#ff3b1f'}
                          onChange={(e) => setCustomColor(e.target.value)}
                        />
                      </label>
                    </div>
                    {savedFusions.length > 0 && (
                      <>
                        <div className="hud-popover-sublabel">Saved Fusions ({savedFusions.length}/{CUSTOM_FUSION_MAX_SLOTS})</div>
                        <div className="hud-theme-grid">
                          {savedFusions.map((slot) => {
                            const spec = encodeCustomFusion(slot.colorA, slot.colorB);
                            const isAct = customColor === spec;
                            return (
                              <button
                                key={slot.id}
                                type="button"
                                className={`theme-swatch-btn ${isAct ? 'active' : ''}`}
                                onClick={() => {
                                  applyCustomFusion(slot.colorA, slot.colorB);
                                  setThemePopoverOpen(false);
                                }}
                              >
                                <span
                                  className="theme-swatch-dot"
                                  style={{ background: `linear-gradient(135deg, ${slot.colorA} 46%, ${slot.colorB} 54%)` }}
                                  aria-hidden="true"
                                />
                                <span>{slot.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <button
              type="button"
              className="mirai-mode-btn"
              onClick={() => {
                stopAudio();
                setMiraiConvOpen(true);
              }}
              aria-label="Open MIRAI Conversation Mode · RIYA"
              title="Open RIYA (MIRAI Voice Conversation)"
            >
              <Radio size={14} />
              <span>RIYA</span>
              <span className="mirai-mode-sub">Voice</span>
            </button>
            {features.obsidian_second_brain && (
            <button
              type="button"
              className="presetup-chip"
              onClick={async () => {
                try {
                  const msgs = activeThread.messages || [];
                  const last = [...msgs].reverse().find((m) => m.providerUsed || m.modelUsed);
                  const res = await fetch(`${backendUrl}/api/chat/backup`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      title: activeThread.title || 'Chat',
                      messages: msgs.map((m) => ({ role: m.role, text: m.text || m.body || '' })),
                      provider: last?.providerUsed || '',
                      model: last?.modelUsed || '',
                    }),
                  });
                  const data = await res.json().catch(() => null);
                  showToast(data?.ok ? `Saved to Obsidian Vault ✓ (${data.filename || ''})` : data?.error || 'Backup could not be saved.');
                } catch {
                  showToast('Backup failed — is the local backend running?');
                }
              }}
              title="Save this chat to your Obsidian vault as .md"
            >
              Backup .md
            </button>
            )}
            <button
              type="button"
              className="presetup-chip"
              style={{ borderColor: '#ff2a5f', color: '#fecaca', background: 'rgba(255,42,95,0.85)', fontWeight: 800 }}
              title="Stop everything now (graceful halt)"
              onClick={async () => {
                stopAudio();
                setMiraiConvOpen(false);
                try {
                  await fetch(`${backendUrl}/api/kill`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({}),
                  });
                } catch {}
                showToast('MIRAI TERMINATED — All active sessions closed');
              }}
            >
              ■ KILL SWITCH
            </button>
            <button
              type="button"
              className="icon-btn approval-btn"
              aria-label="Pending approvals"
              title={pendingCount ? `${pendingCount} pending approval(s)` : 'No pending approvals'}
              onClick={() => {
                if (!firstPending) return;
                setActiveRef(
                  firstPending.type === 'project'
                    ? { type: 'project', projectId: firstPending.projectId, chatId: firstPending.chatId }
                    : { type: 'chat', chatId: firstPending.chatId }
                );
                setSidebarOpen(true);
                setTimeout(() => {
                  document.getElementById(`msg-${firstPending.msgId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 350);
              }}
            >
              <Bell size={15} />
              {pendingCount > 0 && <span className="approval-badge">{pendingCount}</span>}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => openHub('overview')}
              aria-label="Open workspace hub"
              title="Workspace Hub (Stats, Vision, Agents, Pilot, Skills)"
            >
              <LayoutGrid size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              title="Command palette (Ctrl+K)"
            >
              <Command size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open settings"
              title="Customize"
            >
              <SlidersHorizontal size={15} />
            </button>
          </div>
        </header>

        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          actions={[
            { id: 'home', group: 'Actions', label: 'Back to Home Screen', hint: 'Alt+Left', onSelect: () => goHome() },
            { id: 'new-chat', group: 'Actions', label: 'New Chat', hint: 'Fresh thread', onSelect: () => createNewChat() },
            { id: 'new-project', group: 'Actions', label: 'New Project', hint: 'Shared memory', onSelect: () => createNewProject() },
            { id: 'open-browser', group: 'Actions', label: 'Open Built-in Browser', hint: 'Live + Reader', onSelect: () => { dispatchAgentCursor({ target: '#mirai-browser-trigger', label: 'Opening Browser' }); setBrowserOpen(true); } },
            { id: 'open-camera', group: 'Actions', label: 'Open Live Camera Mode', hint: 'Person HUD', onSelect: () => { dispatchAgentCursor({ target: '#mirai-camera-trigger', label: 'Opening Camera' }); setCameraOpen(true); } },
            { id: 'hub-connectors', group: 'Workspace Hub', label: 'Browser Connectors (10)', hint: 'Everyday apps', onSelect: () => { dispatchAgentCursor({ target: '[aria-label="Open workspace hub"]', label: 'Opening Browser Apps' }); openHub('connectors'); } },
            { id: 'hub-skill-studio', group: 'Workspace Hub', label: 'Skill Studio (Shape MIRAI)', hint: 'Custom rules', onSelect: () => openHub('skill_studio') },
            { id: 'hub-obsidian-dl', group: 'Workspace Hub', label: 'Obsidian MD / ZIP Downloader', hint: 'Export vault', onSelect: () => openHub('vault') },
            { id: 'agent-cursor-toggle', group: 'Appearance', label: agentCursorEnabled ? 'Disable Agentic Cursor' : 'Enable Agentic Cursor', hint: agentCursorEnabled ? 'ON' : 'OFF', onSelect: toggleAgentCursor },
            { id: 'conversation', group: 'Actions', label: 'Open RIYA · Voice Conversation', hint: 'MIRAI Voice', onSelect: () => { stopAudio(); setMiraiConvOpen(true); } },
            { id: 'brief', group: 'Actions', label: 'Morning Brief', hint: 'Instant', onSelect: () => { void sendPrompt('morning brief'); } },
            { id: 'time', group: 'Actions', label: 'What time is it?', hint: 'Instant', onSelect: () => { void sendPrompt('what time is it'); } },
            { id: 'lock', group: 'Actions', label: 'Lock this PC', hint: 'Instant · gated', onSelect: () => { void sendPrompt('lock my pc'); } },
            { id: 'hub-overview', group: 'Workspace Hub', label: 'Workspace Hub · Overview', hint: 'Overview', onSelect: () => openHub('overview') },
            { id: 'hub-vision', group: 'Workspace Hub', label: 'Screen Vision Capture', hint: 'Camera', onSelect: () => openHub('vision') },
            { id: 'hub-agents', group: 'Workspace Hub', label: 'Agents, Queue & Approvals', hint: 'Autonomy', onSelect: () => openHub('agents') },
            { id: 'hub-device', group: 'Workspace Hub', label: 'Pilot UIA, Browser & Wake Word', hint: 'Device', onSelect: () => openHub('device') },
            { id: 'hub-vault', group: 'Workspace Hub', label: 'Skills & Department Vault', hint: 'Catalog', onSelect: () => openHub('vault') },
            { id: 'pulse', group: 'Workspace Hub', label: 'Expand System Pulse', hint: 'Live HUD', onSelect: () => window.dispatchEvent(new CustomEvent('mirai:expand-pulse')) },
            { id: 'neural-graph', group: 'Workspace Hub', label: 'Toggle Neural Graph', hint: 'Canvas', onSelect: () => setGraphOpen((g) => !g) },
            ...BRAINS.map((b) => ({
              id: `brain-${b.id}`,
              group: 'AI & Brain',
              label: `Brain: ${b.label}`,
              hint: activeBrain === b.id ? 'Active' : b.id,
              onSelect: () => switchBrain(b.id),
            })),
            {
              id: 'model-auto',
              group: 'AI & Brain',
              label: 'Model: Auto (Role Routing)',
              hint: !selectedModel ? 'Active' : 'NIM',
              onSelect: () => switchModel(''),
            },
            ...nimModels.slice(0, 6).map((mId) => ({
              id: `model-${mId}`,
              group: 'AI & Brain',
              label: `Model: ${mId}`,
              hint: selectedModel === mId ? 'Active' : 'NIM',
              onSelect: () => switchModel(mId),
            })),
            { id: 'kill-switch', group: 'AI & Brain', label: killSwitch ? 'Resume tools' : 'Pause all tools', hint: 'Safety', onSelect: toggleKillSwitch },
            {
              id: 'orb-cycle',
              group: 'Appearance',
              label: 'Cycle Orb Design',
              hint: orbDesign,
              onSelect: () => {
                const ids = ORB_DESIGNS.map((o) => o.id);
                setOrbDesign(ids[(ids.indexOf(orbDesign) + 1) % ids.length]);
              },
            },
            { id: 'theme-red', group: 'Appearance', label: 'Theme: Red', onSelect: () => { setTheme('red'); setCustomColor(''); } },
            { id: 'theme-blue', group: 'Appearance', label: 'Theme: Blue', onSelect: () => { setTheme('blue'); setCustomColor(''); } },
            { id: 'theme-fusion', group: 'Appearance', label: 'Theme: Fusion', onSelect: () => { setTheme('fusion'); setCustomColor(''); } },
            { id: 'theme-electric-yellow', group: 'Appearance', label: 'Theme: Electric Yellow', onSelect: () => { setTheme('electric_yellow'); setCustomColor(''); } },
            { id: 'theme-deep-red', group: 'Appearance', label: 'Theme: Deep Red', onSelect: () => { setTheme('deep_red'); setCustomColor(''); } },
            { id: 'theme-bw-fusion', group: 'Appearance', label: 'Theme: B&W Fusion', onSelect: () => { setTheme('bw_fusion'); setCustomColor(''); } },
            ...savedFusions.map((slot) => ({
              id: `fusion-${slot.id}`,
              group: 'Appearance',
              label: `Fusion: ${slot.name}`,
              hint: `${slot.colorA} + ${slot.colorB}`,
              onSelect: () => applyCustomFusion(slot.colorA, slot.colorB),
            })),
            { id: 'memory', group: 'Settings', label: 'Memory & Brain Notes', hint: 'Settings', onSelect: () => { setSettingsOpen(true); setSettingsSection('memory'); } },
            { id: 'routines', group: 'Settings', label: 'Routines, Calendar & Focus', hint: 'Settings', onSelect: () => { setSettingsOpen(true); setSettingsSection('routines'); } },
            { id: 'shortcuts', group: 'Settings', label: 'Deep-Link Shortcuts', hint: 'Settings', onSelect: () => { setSettingsOpen(true); setSettingsSection('shortcuts'); } },
            { id: 'settings', group: 'Settings', label: 'Customize & Security', hint: 'All tabs', onSelect: () => setSettingsOpen(true) },
          ]}
        />

        {companionOn && userName && (
          <button
            type="button"
            className="mini-companion"
            onClick={() => setMiraiConvOpen(true)}
            aria-label="Open MIRAI Conversation Mode"
            title="MIRAI companion"
          >
            {renderOrb(52)}
          </button>
        )}

        <div className="main-stage-viewport">
          <AnimatePresence>
            {!booting &&
              Boolean(userName) &&
              !editingName &&
              !hasMessages &&
              !settingsOpen &&
              !hubOpen &&
              !paletteOpen &&
              !graphOpen &&
              !miraiConvOpen &&
              !tourOpen &&
              !permPromptOpen && (
                <motion.div
                  key="system-pulse-stage"
                  className="system-pulse-stage-wrap"
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                >
                  <SystemPulse floating apiBase={backendUrl} />
                </motion.div>
              )}
          </AnimatePresence>
          <AnimatePresence mode="wait" initial={false}>
        {!userName || editingName ? (
          <motion.section
            key="page-onboarding"
            className="hero-stage page-stage"
            initial={{ opacity: 0, y: 6, scale: 0.992 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.992 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="hero-orb-wrap presetup-stage">
              <div className="orb-hud-reticle" aria-hidden="true" />
              <MiraiOrb
                design={previewDesign}
                size={previewSize === 'small' ? 88 : previewSize === 'companion' ? 132 : orbSize}
                variant={orbVariant}
                theme={theme}
                isActive={false}
              />
              <div className="presetup-bubble" role="status">{PRESETUP_LINES[previewDesign] || 'READY.'}</div>
            </div>

            <div className="greeting-block">
              <div className="greeting-user-badge">
                <span className="greeting-dot" aria-hidden="true" />
                <AuroraText colors={activeTheme.aurora} duration={7000} className="greeting-user-name">
                  <DecryptScramble text="Mirai Core Online" duration={650} />
                </AuroraText>
              </div>
              <h1 className="greeting-main">
                Hi, I&apos;m <AuroraText colors={activeTheme.aurora}>Mirai</AuroraText>.
              </h1>
              <p className="presetup-tagline">
                I live in your workspace, help with your work and keep you on track. Setup takes about a minute — then, what should I call you?
              </p>
            </div>

            <div className="presetup-choices">
              <div className="presetup-group">
                <span className="presetup-label">My look</span>
                <span className="presetup-hint">Each has its own feel. Change it in Settings.</span>
                <div className="presetup-chips" role="group" aria-label="Choose orb look">
                  {ORB_DESIGNS.map((orb) => (
                    <button
                      key={orb.id}
                      type="button"
                      className={`presetup-chip ${previewDesign === orb.id ? 'active' : ''}`}
                      onClick={() => setPreviewDesign(orb.id)}
                      aria-pressed={previewDesign === orb.id}
                    >
                      {orb.label.replace(' Orb', '')}
                    </button>
                  ))}
                </div>
              </div>
              <div className="presetup-group">
                <span className="presetup-label">My size</span>
                <span className="presetup-hint">Companion lives in the corner of your screen.</span>
                <div className="presetup-chips" role="group" aria-label="Choose orb size">
                  {[['default', 'Default'], ['small', 'Small'], ['companion', 'Companion']].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`presetup-chip ${previewSize === id ? 'active' : ''}`}
                      onClick={() => setPreviewSize(id)}
                      aria-pressed={previewSize === id}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <form className="onboarding-name-form" onSubmit={saveUserName}>
              <input
                id="mirai-user-name"
                name="miraiUserName"
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="Enter your name..."
                autoFocus
                aria-label="Your name"
              />
              <button type="submit" className="onboarding-submit-btn">
                LET&apos;S GO
              </button>
              {editingName && userName && (
                <button
                  type="button"
                  className="onboarding-cancel-btn"
                  onClick={() => setEditingName(false)}
                >
                  Cancel
                </button>
              )}
            </form>
          </motion.section>
        ) : !hasMessages ? (
          <motion.section
            key="page-hero"
            className="hero-stage page-stage"
            initial={{ opacity: 0, y: 6, scale: 0.992 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.992 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <>
            <OrbPersonaController
              isGenerating={isGenerating}
            >
              {renderOrb(orbSize)}
            </OrbPersonaController>

            <div className="greeting-block">
              <div className="greeting-user-badge">
                <span className="greeting-dot" aria-hidden="true" />
                <span className="greeting-prefix">Hello,</span>
                <AuroraText colors={activeTheme.aurora} duration={7000} className="greeting-user-name">
                  <DecryptScramble text={userName} duration={260} />
                </AuroraText>
              </div>
              <h1 className="greeting-main">
                How can <AuroraText colors={activeTheme.aurora}>Mirai</AuroraText> assist you today?
              </h1>
            </div>

            <div className="quick-prompts">
              {QUICK_PROMPTS.map((qp, qpIdx) => {
                const Icon = qp.icon;
                return (
                  <motion.button
                    key={qp.label}
                    type="button"
                    className="quick-chip"
                    onClick={() => sendPrompt(qp.label)}
                    initial={{ opacity: 0, y: 10, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                      duration: 0.24,
                      delay: 0.04 + qpIdx * 0.05,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    whileHover={{ y: -2, scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                  >
                    <Icon size={14} className="quick-chip-icon" />
                    <span>{qp.label}</span>
                  </motion.button>
                );
              })}
            </div>

            <motion.div
              className="hero-tech-dock"
              aria-label="Quick workspace capabilities"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <button
                type="button"
                className="tech-dock-item highlight"
                onClick={() => {
                  stopAudio();
                  setMiraiConvOpen(true);
                }}
              >
                <Radio size={13} />
                <span>Talk to Riya</span>
              </button>
              <button type="button" className="tech-dock-item" onClick={() => openHub('vision')}>
                <Eye size={13} />
                <span>Screen Vision</span>
              </button>
              <button type="button" className="tech-dock-item" onClick={() => openHub('agents')}>
                <Sparkles size={13} />
                <span>Agents</span>
              </button>
              <button
                type="button"
                className="tech-dock-item"
                onClick={() => {
                  setSettingsOpen(true);
                  setSettingsSection('routines');
                }}
              >
                <Calendar size={13} />
                <span>Routines</span>
              </button>
              <button type="button" className="tech-dock-item" onClick={() => openHub('overview')}>
                <LayoutGrid size={13} />
                <span>Workspace Hub</span>
              </button>
            </motion.div>
            </>
          </motion.section>
        ) : (
          <motion.section
            key={`page-chat-${activeThread.id}`}
            className="chat-stage page-stage"
            aria-label="MIRAI Chat Window"
            initial={{ opacity: 0, y: 6, scale: 0.992 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.992 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="docked-orb-header">
              <div className="docked-orb-left">
                {renderOrb(64)}
                <div className="docked-orb-meta">
                  <span className="orb-live-title">MIRAI</span>
                  <span className="orb-live-state">
                    {isGenerating ? (
                      statusText
                    ) : isVoiceActive ? (
                      <>Speaking to <span className="inline-user-accent">{userName}</span>...</>
                    ) : (
                      <>Online · <span className="inline-user-accent">{userName}</span></>
                    )}
                  </span>
                </div>
              </div>
              <div className="docked-orb-header-actions">
                <button
                  type="button"
                  className="chat-reset-btn"
                  onClick={() => {
                    stopAudio();
                    setMiraiConvOpen(true);
                  }}
                  title="Continue with Riya Voice"
                >
                  <Radio size={13} />
                  <span>Riya</span>
                </button>
                <button
                  type="button"
                  className="chat-reset-btn"
                  onClick={createNewChat}
                  aria-label="Start new chat"
                  title="New Chat"
                >
                  <Plus size={13} />
                  <span>New Chat</span>
                </button>
              </div>
            </div>

            <div
              ref={messagesScrollRef}
              className="messages-scroll"
              onScroll={(e) => {
                const el = e.currentTarget;
                const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                nearBottomRef.current = distFromBottom <= 120;
                setShowScrollDown(distFromBottom > 80);
              }}
            >
              {activeThread.messages.map((m, idx) =>
                m.role === 'user' ? (
                  <motion.div
                    key={m.id}
                    className="msg-row user"
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="msg-user-actions">
                      <button
                        type="button"
                        className="msg-user-copy"
                        onClick={() => copyText(m.id, m.text)}
                        aria-label="Copy prompt"
                        title="Copy prompt"
                      >
                        {copiedId === m.id ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                      <button
                        type="button"
                        className="msg-user-copy"
                        onClick={() => {
                          setInput(m.text);
                          setTimeout(() => chatInputRef.current?.focus(), 40);
                        }}
                        aria-label="Edit prompt"
                        title="Edit prompt"
                      >
                        <Pencil size={12} />
                      </button>
                    </div>
                    <div className="msg-user-pill">{m.text}</div>
                  </motion.div>
                ) : (
                  <motion.div
                    key={m.id}
                    id={`msg-${m.id}`}
                    className="msg-row ultron"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                  >
                    <div className="msg-ultron-card ultron-editorial-reply">
                      <div className="msg-mirai-head">
                        <span className="msg-mirai-badge">
                          <span className="greeting-dot" aria-hidden="true" />
                          <span>MIRAI</span>
                        </span>
                        {m.highlights && m.highlights[0] && (
                          <span className="msg-mode-tag">{m.highlights[0]}</span>
                        )}
                      </div>
                      {(m.providerUsed || m.modelUsed || m.latencyMs) && (
                        <div className="install-hint" style={{ margin: '2px 0 4px' }}>
                          {[m.providerUsed, m.modelUsed, m.latencyMs ? `${m.latencyMs}ms` : null].filter(Boolean).join(' • ')}
                          {m.failoverFrom ? ' • failover' : ''}
                        </div>
                      )}

                      {m.title && (
                        <div className="editorial-header">
                          <h2 className="editorial-title">{m.title}</h2>
                          {m.subtitle && <p className="editorial-subtitle">{m.subtitle}</p>}
                        </div>
                      )}

                      <div className="editorial-body">
                        {renderEditorialBody(m.body, (code) => copyText(`${m.id}-code`, code))}
                      </div>

                      {m.pendingPermGrant && (
                        <div className="confirm-card">
                          <span className="confirm-label">
                            Enable <strong>{m.pendingPermGrant.label}</strong>?
                          </span>
                          <div className="confirm-actions">
                            <button
                              type="button"
                              className="confirm-btn allow"
                              onClick={() =>
                                handleConfirmPermGrant(
                                  m.id,
                                  m.pendingPermGrant.key,
                                  m.pendingPermGrant.label,
                                  true
                                )
                              }
                            >
                              <Check size={12} /> Approve
                            </button>
                            <button
                              type="button"
                              className="confirm-btn deny"
                              onClick={() =>
                                handleConfirmPermGrant(
                                  m.id,
                                  m.pendingPermGrant.key,
                                  m.pendingPermGrant.label,
                                  false
                                )
                              }
                            >
                              <Ban size={12} /> Deny
                            </button>
                          </div>
                        </div>
                      )}

                      {m.pendingConfirmation && (
                        <div className="confirm-card">
                          <span className="confirm-label">
                            Confirm <strong>{m.pendingConfirmation.tool}</strong>{' '}
                            {JSON.stringify(m.pendingConfirmation.args)}
                          </span>
                          <div className="confirm-actions">
                            <button
                              type="button"
                              className="confirm-ok"
                              onClick={() =>
                                handleConfirmToken(m.id, m.pendingConfirmation.token, true)
                              }
                            >
                              <Check size={12} /> Approve
                            </button>
                            <button
                              type="button"
                              className="confirm-no"
                              onClick={() =>
                                handleConfirmToken(m.id, m.pendingConfirmation.token, false)
                              }
                            >
                              <Ban size={12} /> Deny
                            </button>
                          </div>
                        </div>
                      )}

                      {m.items && m.items.length > 0 && (
                        <div className="news-feed-list">
                          <div className="news-section-heading">
                            <Globe size={15} className="news-globe-icon" />
                            <span>Live Headlines</span>
                          </div>
                          {m.items.map((item) => (
                            <article key={item.index} className="news-item-card">
                              <div className="news-item-meta">
                                <span className="news-source-badge">{item.source}</span>
                                <span className="news-date">{item.date}</span>
                              </div>
                              <h3 className="news-item-title">
                                {item.index}. {item.title}
                              </h3>
                              <p className="news-item-summary">{item.summary}</p>
                              {safeUrl(item.url) && (
                                <a
                                  href={safeUrl(item.url)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="news-read-link"
                                >
                                  <span>Read full report</span>
                                  <ExternalLink size={12} />
                                </a>
                              )}
                            </article>
                          ))}
                        </div>
                      )}

                      <div className="reply-actions-bar">
                        <button
                          type="button"
                          className="reply-action-btn"
                          onClick={() =>
                            copyText(
                              m.id,
                              [m.title, m.body, ...(m.items || []).map((i) => `${i.title} - ${i.url}`)].filter(Boolean).join('\n\n')
                            )
                          }
                          aria-label="Copy response"
                          title="Copy"
                        >
                          {copiedId === m.id ? <Check size={14} /> : <Copy size={14} />}
                        </button>
                        <button
                          type="button"
                          className="reply-action-btn"
                          onClick={() => speakText(m.body)}
                          aria-label="Read response aloud"
                          title="Speak"
                        >
                          <Volume2 size={14} />
                        </button>
                        {idx > 0 && activeThread.messages[idx - 1]?.role === 'user' && (
                          <button
                            type="button"
                            className="reply-action-btn"
                            onClick={() => sendPrompt(activeThread.messages[idx - 1].text)}
                            aria-label="Regenerate response"
                            title="Regenerate"
                          >
                            <RotateCcw size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )
              )}

              {isGenerating && (
                <div className="msg-ultron-card searching-card">
                  <div className="searching-inline">
                    <Globe size={15} className="searching-globe" />
                    <span>{statusText}</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <AnimatePresence>
              {showScrollDown && (
                <motion.button
                  type="button"
                  className="scroll-bottom-btn"
                  initial={{ opacity: 0, y: 8, x: '-50%', scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, x: '-50%', scale: 1 }}
                  exit={{ opacity: 0, y: 8, x: '-50%', scale: 0.9 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  onClick={() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
                  aria-label="Scroll to latest message"
                  title="Jump to latest"
                >
                  <ArrowDown size={15} />
                </motion.button>
              )}
            </AnimatePresence>
          </motion.section>
        )}
          </AnimatePresence>
        </div>

        {userName && !editingName && (
        <footer className="input-dock">
          {isVoiceActive && (
            <>
              <div className="voice-eq-bar" aria-hidden="true">
                {Array.from({ length: 12 }, (_, idx) => (
                  <span key={idx} style={{ animationDelay: `${idx * 0.07}s` }} />
                ))}
              </div>
              <button
                type="button"
                className="qol-voice-pill"
                onClick={stopAudio}
                aria-label="Stop MIRAI voice playback"
                title="Stop speaking (Esc)"
              >
                <Square size={10} fill="currentColor" />
                <span>Stop speaking · Esc</span>
              </button>
            </>
          )}
          {attachments.length > 0 && (
            <div className="attachments-row">
              {attachments.map((att, idx) => (
                <span key={`${att.name}-${idx}`} className="attach-chip">
                  <span>{att.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={`Remove ${att.name}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
          {pendingMsg && features.auto_write_5s && countdownLeft !== null && (
            <div
              role="alert"
              style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8,
                background: 'rgba(255,42,95,0.18)', border: '1px solid #ff2a5f', borderRadius: 10,
                padding: '8px 12px', marginBottom: 8,
              }}
            >
              <span className="install-hint" style={{ color: '#fecaca' }}>
                ⚠ MIRAI will run: {pendingMsg.pendingConfirmation.tool} {JSON.stringify(pendingMsg.pendingConfirmation.args || {})} in {countdownLeft}s — tap Cancel to stop.
              </span>
              <button type="button" className="presetup-chip" style={{ borderColor: '#ff2a5f', color: '#fecaca' }} onClick={cancelPendingWrite}>
                ✕ CANCEL
              </button>
            </div>
          )}
          {hasMessages && (
            <div style={{ marginBottom: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="install-hint">
                  {(ctxMeter.used >= 1000 ? `${(ctxMeter.used / 1000).toFixed(1)}k` : ctxMeter.used)} / {(ctxMeter.win / 1000).toFixed(0)}k • {ctxMeter.pct}%{ctxMeter.estimated ? ' ~est' : ''}
                </span>
                {ctxMeter.pct >= 80 && (
                  <button type="button" className="presetup-chip" onClick={clearContext}>
                    Clear Context
                  </button>
                )}
              </div>
              <div style={{ height: 2, background: 'rgba(255,255,255,0.12)', borderRadius: 2, marginTop: 3 }}>
                <div
                  style={{
                    height: '100%',
                    width: `${ctxMeter.pct}%`,
                    background: ctxMeter.pct < 70 ? '#38bdf8' : ctxMeter.pct < 90 ? '#f59e0b' : '#ff2a5f',
                    borderRadius: 2,
                  }}
                />
              </div>
            </div>
          )}
          <div className="chat-input-wrap">
          <form className="glass-input-bar" onSubmit={handleSubmit}>
            <div className="glass-input-aura" aria-hidden="true" />
            {input.trim().length > 0 && <BorderTrail size={64} duration={3.6} />}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              style={{ display: 'none' }}
              onChange={handleFileAttach}
            />
            <button
              type="button"
              className="attach-btn"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach file"
              title="Attach file"
            >
              <Paperclip size={16} />
            </button>
            <button
              id="mirai-browser-trigger"
              type="button"
              className="attach-btn"
              onClick={() => {
                dispatchAgentCursor({ target: '#mirai-browser-trigger', label: 'Opening Browser' });
                setBrowserOpen(true);
              }}
              aria-label="Open built-in browser"
              title="Built-in Browser"
            >
              <Globe size={15} />
            </button>
            <button
              id="mirai-camera-trigger"
              type="button"
              className="attach-btn"
              onClick={() => {
                dispatchAgentCursor({ target: '#mirai-camera-trigger', label: 'Opening Camera' });
                setCameraOpen(true);
              }}
              aria-label="Open camera mode"
              title="Live Camera Mode"
            >
              <Camera size={15} />
            </button>
            <button
              type="button"
              className="attach-btn"
              onClick={() => {
                dispatchAgentCursor({ target: '[aria-label="Open workspace hub"]', label: 'Browser Connectors' });
                openHub('connectors');
              }}
              aria-label="Open connectors"
              title="Browser Connectors (10)"
            >
              <Plug size={15} />
            </button>
            <MicButton enabled={Boolean(backendPerms.voice_audio)} onTranscript={(text) => setInput(text)} />
            <textarea
              ref={chatInputRef}
              id="mirai-chat-input"
              name="miraiChatInput"
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !e.nativeEvent?.isComposing) {
                  e.preventDefault();
                  if (!isGenerating && (e.currentTarget.value.trim() || attachments.length > 0)) {
                    void sendPrompt(e.currentTarget.value);
                  }
                  return;
                }
                if (e.key === 'ArrowUp' && !input.trim()) {
                  const lastUser = [...(activeThread.messages || [])]
                    .reverse()
                    .find((m) => m.role === 'user' && m.text);
                  if (lastUser) {
                    e.preventDefault();
                    setInput(lastUser.text);
                  }
                }
              }}
              placeholder={isGenerating ? statusText : `Message MIRAI, ${userName}...`}
              disabled={isGenerating}
              aria-label="Reply to Mirai"
              aria-multiline="true"
            />
            <Magnetic intensity={0.32} range={70}>
              <button
                type="submit"
                className={`action-btn ${input.trim() || attachments.length > 0 || isGenerating ? 'ready' : ''}`}
                aria-label={isGenerating ? 'Stop generating' : 'Send message'}
                disabled={!isGenerating && !input.trim() && attachments.length === 0}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {isGenerating ? (
                    <motion.span
                      key="stop-icon"
                      initial={{ opacity: 0, scale: 0.72, rotate: -20 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0 }}
                      exit={{ opacity: 0, scale: 0.72, rotate: 20 }}
                      transition={{ duration: 0.14 }}
                      style={{ display: 'inline-flex' }}
                    >
                      <Square size={14} fill="currentColor" />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="send-icon"
                      initial={{ opacity: 0, scale: 0.72, rotate: 18 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0 }}
                      exit={{ opacity: 0, scale: 0.72, rotate: -18 }}
                      transition={{ duration: 0.14 }}
                      style={{ display: 'inline-flex' }}
                    >
                      <ArrowUp size={17} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            </Magnetic>
          </form>
          </div>
          <div className="input-qol-hints" aria-hidden="true">
            <span><kbd>/</kbd> Focus</span>
            <span><kbd>â†‘</kbd> Recall</span>
            <span><kbd>Ctrl+K</kbd> Commands</span>
            <span><kbd>Ctrl+B</kbd> Sidebar</span>
          </div>
        </footer>
        )}
      </main>

      <AnimatePresence>
        {graphOpen && (
          <NeuralGraph
            threads={allThreadsForGraph}
            theme={theme}
            onClose={() => setGraphOpen(false)}
          />
        )}
      </AnimatePresence>

      {hubOpen && (
        <Suspense fallback={null}>
      <WorkspaceHub
        open={hubOpen}
        tab={hubTab}
        onTabChange={setHubTab}
        onClose={() => setHubOpen(false)}
        apiBase={backendUrl}
        onUsePrompt={(txt) => {
          setInput(txt);
          setTimeout(() => chatInputRef.current?.focus(), 60);
        }}
        onOpenSettingsTab={(sec) => {
          setSettingsOpen(true);
          setSettingsSection(sec);
          setTimeout(
            () => document.getElementById(`settings-${sec}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
            260
          );
        }}
        onOpenBrowser={(url = '', mode = 'embed') => {
          dispatchAgentCursor({ target: '#mirai-browser-trigger', label: 'Opening Browser' });
          setBrowserLaunch({ url, mode });
          setBrowserOpen(true);
        }}
        onOpenCamera={() => {
          dispatchAgentCursor({ target: '#mirai-camera-trigger', label: 'Opening Camera' });
          setCameraOpen(true);
        }}
      />
        </Suspense>
      )}

      {browserOpen && (
        <Suspense fallback={null}>
      <MiraiBrowserPanel
        open={browserOpen}
        initialUrl={browserLaunch.url}
        initialMode={browserLaunch.mode}
        onClose={() => setBrowserOpen(false)}
        apiBase={backendUrl}
        onAskMirai={(txt) => {
          setInput(txt);
          setTimeout(() => chatInputRef.current?.focus(), 60);
        }}
      />
        </Suspense>
      )}

      {cameraOpen && (
        <Suspense fallback={null}>
      <MiraiCameraMode
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        apiBase={backendUrl}
        onSpeak={(text) => {
          void speakMiraiText(text, { persona, apiBase: backendUrl, ttsProvider });
        }}
      />
        </Suspense>
      )}

      <MiraiAgentCursor enabled={agentCursorEnabled} />

      {/* Hidden-by-default Settings & Security Utilities Drawer */}
      <AnimatePresence>
        {settingsOpen && (
          <motion.div
            className="cmd-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSettingsOpen(false)}
          >
            <motion.div
              className="settings-modal"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="settings-header">
                <div>
                  <span className="settings-kicker">PERSONAL SPACE</span>
                  <h2>Settings</h2>
                  <p>Shape how MIRAI looks, connects, and uses device access.</p>
                </div>
                <button
                  type="button"
                  className="icon-btn small"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Close settings"
                >
                  <X size={14} />
                </button>
              </div>

              <nav className="settings-section-nav" aria-label="Settings sections">
                {[
                  { id: 'connection', label: 'Brain & Keys' },
                  { id: 'breaker', label: 'Feature Breaker Box' },
                  { id: 'devices', label: 'Devices & Sidecars' },
                  { id: 'look', label: 'System' },
                ].map((item) => {
                  const isActive = settingsSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`settings-nav-item ${isActive ? 'active' : ''}`}
                      aria-current={isActive ? 'location' : undefined}
                      onClick={() => {
                        setSettingsSection(item.id);
                        document.getElementById(`settings-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      }}
                    >
                      {isActive && <motion.span layoutId="settingsTabBg" className="seg-btn-bg" />}
                      <span style={{ position: 'relative', zIndex: 1 }}>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="settings-stack">
                <section className="settings-section-card" id="settings-look" aria-label="Appearance and personality">
                <div className="sidebar-section-label">Appearance Theme</div>
                <div className="theme-swatch-grid" role="group" aria-label="Color theme presets">
                  {Object.entries(THEMES).map(([id, cfg]) => {
                    const isAct = !customColor && theme === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`theme-swatch-btn ${isAct ? 'active' : ''}`}
                        onClick={() => {
                          setCustomColor('');
                          setTheme(id);
                        }}
                      >
                        <span
                          className="theme-swatch-dot"
                          style={{ background: cfg.swatchBg || cfg.swatch }}
                          aria-hidden="true"
                        />
                        <span>{cfg.label}</span>
                      </button>
                    );
                  })}
                  <label className={`theme-swatch-btn theme-custom-picker ${singleCustomHex ? 'active' : ''}`} title="Pick any custom accent color">
                    <span
                      className="theme-swatch-dot"
                      style={{
                        background: singleCustomHex || 'conic-gradient(#ff3b1f, #ffe600, #1ea7ff, #f4f4f5, #ff3b1f)',
                      }}
                      aria-hidden="true"
                    />
                    <span>Custom</span>
                    <input
                      type="color"
                      aria-label="Custom accent color"
                      value={singleCustomHex || activeTheme.swatch || '#ff3b1f'}
                      onChange={(e) => setCustomColor(e.target.value)}
                    />
                  </label>
                </div>

                <div className="fusion-maker-card" aria-label="Custom fusion theme maker">
                  <div className="fusion-maker-head">
                    <span className="fusion-maker-title">Custom Fusion Maker</span>
                    <span className="fusion-slot-count">{savedFusions.length}/{CUSTOM_FUSION_MAX_SLOTS} slots</span>
                  </div>
                  <div
                    className="fusion-preview-bar"
                    style={{ background: `linear-gradient(110deg, ${fusionColorA} 0%, ${fusionColorB} 100%)` }}
                    aria-hidden="true"
                  />
                  <div className="fusion-maker-row">
                    <label className="fusion-color-pill" title="Pick first fusion color">
                      <span className="theme-swatch-dot" style={{ background: fusionColorA }} aria-hidden="true" />
                      <span>{fusionColorA.toUpperCase()}</span>
                      <input
                        type="color"
                        aria-label="Fusion color 1"
                        value={fusionColorA}
                        onChange={(e) => setFusionColorA(e.target.value)}
                      />
                    </label>
                    <label className="fusion-color-pill" title="Pick second fusion color">
                      <span className="theme-swatch-dot" style={{ background: fusionColorB }} aria-hidden="true" />
                      <span>{fusionColorB.toUpperCase()}</span>
                      <input
                        type="color"
                        aria-label="Fusion color 2"
                        value={fusionColorB}
                        onChange={(e) => setFusionColorB(e.target.value)}
                      />
                    </label>
                    <input
                      type="text"
                      className="fusion-name-input"
                      value={fusionName}
                      maxLength={18}
                      onChange={(e) => setFusionName(e.target.value)}
                      placeholder="Slot name (optional)"
                      aria-label="Fusion slot name"
                    />
                  </div>
                  <div className="fusion-maker-actions">
                    <button
                      type="button"
                      className="presetup-chip"
                      onClick={() => {
                        applyCustomFusion(fusionColorA, fusionColorB);
                        setFusionNote('Applied preview fusion.');
                      }}
                    >
                      Apply Fusion
                    </button>
                    <button
                      type="button"
                      className="presetup-chip active"
                      onClick={handleSaveFusionSlot}
                      disabled={savedFusions.length >= CUSTOM_FUSION_MAX_SLOTS}
                    >
                      Save Slot ({savedFusions.length}/{CUSTOM_FUSION_MAX_SLOTS})
                    </button>
                  </div>
                  {fusionNote && <div className="fusion-maker-note" role="status">{fusionNote}</div>}
                  {savedFusions.length > 0 && (
                    <div className="fusion-slot-list" role="list" aria-label="Saved custom fusion slots">
                      {savedFusions.map((slot) => {
                        const spec = encodeCustomFusion(slot.colorA, slot.colorB);
                        const isAct = customColor === spec;
                        return (
                          <div key={slot.id} className={`fusion-slot-chip ${isAct ? 'active' : ''}`} role="listitem">
                            <button
                              type="button"
                              className="fusion-slot-apply"
                              onClick={() => {
                                setFusionColorA(slot.colorA);
                                setFusionColorB(slot.colorB);
                                applyCustomFusion(slot.colorA, slot.colorB);
                              }}
                              title={`Apply ${slot.name} (${slot.colorA} + ${slot.colorB})`}
                            >
                              <span
                                className="theme-swatch-dot"
                                style={{ background: `linear-gradient(135deg, ${slot.colorA} 46%, ${slot.colorB} 54%)` }}
                                aria-hidden="true"
                              />
                              <span>{slot.name}</span>
                            </button>
                            <button
                              type="button"
                              className="fusion-slot-del"
                              onClick={() => handleDeleteFusionSlot(slot.id)}
                              aria-label={`Delete fusion slot ${slot.name}`}
                              title={`Delete ${slot.name}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="sidebar-section-label">Orb Design</div>
                <div className="segmented-pill full orb-design-picker" role="group" aria-label="Choose orb design">
                  {ORB_DESIGNS.map((orb) => {
                    const OrbIcon = orb.id === 'hex' ? Hexagon : orb.id === 'singularity' ? Orbit : Flame;
                    return (
                      <button
                        key={orb.id}
                        type="button"
                        className={`seg-btn ${orbDesign === orb.id ? 'active' : ''}`}
                        onClick={() => setOrbDesign(orb.id)}
                        aria-pressed={orbDesign === orb.id}
                        aria-label={orb.label}
                      >
                        {orbDesign === orb.id && <motion.span layoutId="setOrbDesignBg" className="seg-btn-bg" />}
                        <OrbIcon size={14} aria-hidden="true" />
                        <span className="seg-btn-label">{orb.label.replace(' Orb', '')}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="sidebar-section-label">Orb Motion</div>
                <div className="variant-switcher">
                  {VARIANTS.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      className={`variant-pill ${orbVariant === v.id ? 'active' : ''}`}
                      onClick={() => {
                        setPhase('idle');
                        setManualVariant(v.id);
                      }}
                    >
                      {orbVariant === v.id && <span className="variant-pill-bg" />}
                      <span className="variant-pill-label">{v.label}</span>
                    </button>
                  ))}
                </div>

                <div className="sidebar-section-label">Persona Mode</div>
                <div className="segmented-pill full">
                  {PERSONA_ORDER.map((id) => {
                    const pCfg = PERSONAS[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`seg-btn ${persona === id ? 'active' : ''}`}
                        onClick={() => setPersona(persona === id && id !== 'casual' ? 'casual' : id)}
                      >
                        {persona === id && <motion.span layoutId="setPersonaBg" className="seg-btn-bg" />}
                        <span className="seg-btn-label">{pCfg.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="sidebar-section-label">Intelligence Mode</div>
                <div className="segmented-pill full">
                  {BRAINS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`seg-btn ${activeBrain === b.id ? 'active' : ''}`}
                      onClick={() => switchBrain(b.id)}
                    >
                      {activeBrain === b.id && <motion.span layoutId="setBrainBg" className="seg-btn-bg" />}
                      <span className="seg-btn-label">{b.label}</span>
                    </button>
                  ))}
                </div>

                </section>

                <section className="settings-section-card" id="settings-connection" aria-label="AI connection">
                <div className="sidebar-section-label">{IS_MIRAI_TEAM_BUILD ? 'Team AI' : 'Connection (Internet-Ready)'}</div>
                {IS_MIRAI_TEAM_BUILD ? (
                  <div className="cloud-input-group">
                    <p className="cloud-key-note">This team version uses Cloudflare Workers AI on its free daily allowance. It pauses when the free limit is reached.</p>
                  </div>
                ) : (
                  <>
                    <div className="segmented-pill full">
                      {[
                        { id: 'auto', label: 'Auto' },
                        { id: 'cloud', label: 'Internet Only' },
                        { id: 'local', label: 'Local' },
                      ].map((cm) => (
                        <button
                          key={cm.id}
                          type="button"
                          className={`seg-btn ${cloudConfig.mode === cm.id ? 'active' : ''}`}
                          onClick={() => setCloudConfig((prev) => ({ ...prev, mode: cm.id }))}
                        >
                          {cloudConfig.mode === cm.id && <motion.span layoutId="setConnBg" className="seg-btn-bg" />}
                          <span className="seg-btn-label">{cm.label}</span>
                        </button>
                      ))}
                    </div>

                    <form className="cloud-input-group" onSubmit={(e) => e.preventDefault()}>
                      <input
                        id="mirai-backend-url"
                        name="backendUrl"
                        type="url"
                        className="cloud-field"
                        value={backendUrl}
                        onChange={(e) => setBackendUrl(e.target.value)}
                        placeholder="Advanced: connection address (only change if MIRAI support told you to)"
                        aria-label="Local Backend URL"
                      />
                      <input
                        id="mirai-cloud-url"
                        name="cloudUrl"
                        type="url"
                        className="cloud-field"
                        value={cloudConfig.cloudUrl}
                        onChange={(e) => setCloudConfig((prev) => ({ ...prev, cloudUrl: e.target.value }))}
                        placeholder="Optional Cloud Server URL (https://...)"
                        aria-label="Optional Cloud Server URL"
                      />
                      <p className="cloud-key-note">NVIDIA access is configured on the server. MIRAI never stores or transmits API keys from browser storage.</p>
                    </form>

                    <div className="model-switcher-card" aria-label="AI Model and Voice switcher">
                      <div className="fusion-maker-head">
                        <span className="fusion-maker-title">Model &amp; Voice Switcher</span>
                        <span className="fusion-slot-count">
                          {selectedModel ? 'Manual' : 'Auto'}
                        </span>
                      </div>
                      <ModelSwitcher
                        apiBase={backendUrl}
                        kind="chat"
                        value={selectedModel ? (selectedProvider && selectedProvider !== 'nvidia' ? `${selectedProvider}|${selectedModel}` : selectedModel) : ''}
                        onChange={(provider, model) => switchModel(!model ? '' : provider === 'nvidia' ? model : `${provider}|${model}`)}
                      />
                      <div className="model-provider-pills" role="group" aria-label="Voice provider">
                        <button
                          type="button"
                          className={`presetup-chip ${ttsProvider === 'edge' ? 'active' : ''}`}
                          onClick={() => {
                            setTtsProvider('edge');
                            try { localStorage.setItem('mirai_tts_provider', 'edge'); } catch {}
                          }}
                        >
                          ðEdge TTS (Default)
                        </button>
                        <button
                          type="button"
                          className={`presetup-chip ${ttsProvider === 'gemini' ? 'active' : ''}`}
                          disabled={!ttsProviders.gemini}
                          title={ttsProviders.gemini ? 'Use Google Gemini voices' : 'Add GEMINI_API_KEY on the server to enable Gemini voices'}
                          onClick={() => {
                            setTtsProvider('gemini');
                            try { localStorage.setItem('mirai_tts_provider', 'gemini'); } catch {}
                          }}
                        >
                          ðGemini Voice
                        </button>
                        <button
                          type="button"
                          className={`presetup-chip ${ttsProvider === 'auto:free-tts' ? 'active' : ''}`}
                          onClick={() => {
                            setTtsProvider('auto:free-tts');
                            try { localStorage.setItem('mirai_tts_provider', 'auto:free-tts'); } catch {}
                          }}
                          title="Free chain: Fish Audio → Gemini → Edge"
                        >
                          Auto (Free)
                        </button>
                      </div>
                      {modelStatus && <div className="fusion-maker-note" role="status">{modelStatus}</div>}
                      <div className="model-switcher" style={{ marginTop: 8 }}>
                        <div className="fusion-maker-head">
                          <span className="fusion-maker-title">Feature Controls (all OFF by default)</span>
                        </div>
                        <div id="settings-breaker" style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10 }}>
                          {[
                            ['wake_word', 'Wake word (“Wake Up MIRAI”)'],
                            ['autonomous_agent', 'Autonomous agent worker'],
                            ['mcp_hub', 'MCP tool hub'],
                            ['auto_write_5s', '5-second auto-write countdown'],
                            ['obsidian_second_brain', 'Obsidian second brain + backups'],
                            ['self_improvement', 'Self-improvement reflection'],
                            ['gemma4_knowledge', 'Gemma 4 knowledge hub'],
                            ['skill_creator', 'Skill creator (/skill)'],
                            ['git_analyst', 'Git analyst (/git)'],
                            ['multi_device', 'Multi-device pairing'],
                            ['omniroute_fallback', 'OmniRoute fallback (local gateway)'],
                          ].map(([key, label]) => (
                            <label key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} className="install-hint">
                              <span>{label}</span>
                              <input
                                type="checkbox"
                                checked={Boolean(features[key])}
                                onChange={(e) => toggleFeature(key, e.target.checked)}
                                aria-label={label}
                              />
                            </label>
                          ))}
                          <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                            <input
                              className="cloud-field"
                              style={{ flex: 1 }}
                              value={wakePhrase}
                              onChange={(e) => setWakePhrase(e.target.value)}
                              aria-label="Wake phrase"
                              placeholder="Wake phrase"
                            />
                            <button type="button" className="presetup-chip" onClick={saveWakePhrase}>Save phrase</button>
                          </div>
                        </div>
                        {features.multi_device && (
                          <div id="settings-devices" style={{ marginBottom: 10 }}>
                            <div className="fusion-maker-head">
                              <span className="fusion-maker-title">Multi-Device Pairing</span>
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                              <button
                                type="button"
                                className="presetup-chip"
                                onClick={async () => {
                                  try {
                                    const res = await fetch(`${backendUrl}/api/devices/pair/start`, { method: 'POST' });
                                    const data = await res.json().catch(() => null);
                                    if (data?.ok) {
                                      setPairInfo(data);
                                      try { localStorage.setItem('mirai_paired_url', data.url); } catch {}
                                    } else showToast(data?.error || 'Pairing could not start.');
                                  } catch {
                                    showToast('Pairing failed — is the local backend running?');
                                  }
                                }}
                              >
                                Start Pairing (2-min code)
                              </button>
                              <button
                                type="button"
                                className="presetup-chip"
                                onClick={async () => {
                                  try {
                                    const res = await fetch(`${backendUrl}/api/devices`);
                                    const data = await res.json().catch(() => null);
                                    if (data?.ok) setPairedDevices(data.devices || []);
                                  } catch {}
                                }}
                              >
                                Devices
                              </button>
                            </div>
                            {pairInfo && (
                              <p className="install-hint">
                                On your phone open <strong>{pairInfo.url}</strong> and enter code <strong>{pairInfo.code}</strong> (expires in 2 minutes).
                              </p>
                            )}
                            <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                              <input
                                className="cloud-field"
                                style={{ flex: 1 }}
                                placeholder="Pairing code from the computer"
                                value={pairCode}
                                onChange={(e) => setPairCode(e.target.value)}
                                aria-label="Pairing code"
                              />
                              <button
                                type="button"
                                className="presetup-chip"
                                onClick={async () => {
                                  try {
                                    const res = await fetch(`${backendUrl}/api/devices/pair/complete`, {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ code: pairCode.trim(), name: 'Phone' }),
                                    });
                                    const data = await res.json().catch(() => null);
                                    if (data?.ok && data.token) {
                                      try {
                                        localStorage.setItem('mirai_device_token', data.token);
                                        if (backendUrl) localStorage.setItem('mirai_paired_url', backendUrl);
                                      } catch {}
                                      showToast('Device connected ✓');
                                      setTimeout(() => window.location.reload(), 600);
                                    } else {
                                      showToast(data?.error || 'That code is wrong or expired.');
                                    }
                                  } catch {
                                    showToast('Could not reach MIRAI backend at the URL above.');
                                  }
                                }}
                              >
                                Connect this device
                              </button>
                            </div>
                            {pairedDevices.map((d) => (
                              <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} className="install-hint">
                                <span><span style={{ color: d.revoked ? '#6b7280' : '#22c55e' }}>●</span> {d.name} {d.revoked ? '(revoked)' : ''}</span>
                                {!d.revoked && (
                                  <button
                                    type="button"
                                    className="presetup-chip"
                                    onClick={async () => {
                                      await fetch(`${backendUrl}/api/devices/${d.id}/revoke`, { method: 'POST' }).catch(() => null);
                                      setPairedDevices((prev) => prev.map((x) => (x.id === d.id ? { ...x, revoked: 1 } : x)));
                                    }}
                                  >
                                    Revoke
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="fusion-maker-head">
                          <span className="fusion-maker-title">My Knowledge</span>
                        </div>
                        <input
                          className="cloud-field"
                          style={{ width: '100%', marginBottom: 6 }}
                          placeholder="Title (e.g. My startup framework)"
                          value={knowledgeTitle}
                          onChange={(e) => setKnowledgeTitle(e.target.value)}
                          aria-label="Knowledge title"
                        />
                        <textarea
                          className="cloud-field"
                          style={{ width: '100%', minHeight: 70, marginBottom: 6 }}
                          placeholder="Dump raw notes, beliefs, frameworks, links…"
                          value={knowledgeText}
                          onChange={(e) => setKnowledgeText(e.target.value)}
                          aria-label="Knowledge notes"
                        />
                        <input
                          className="cloud-field"
                          style={{ width: '100%', marginBottom: 6 }}
                          placeholder="Source URL (optional)"
                          value={knowledgeUrl}
                          onChange={(e) => setKnowledgeUrl(e.target.value)}
                          aria-label="Knowledge source URL"
                        />
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button type="button" className="presetup-chip" onClick={dumpKnowledge}>Save Dump</button>
                          <button type="button" className="presetup-chip" onClick={synthesizeKnowledge} title="Summarize with Gemma 4 (free)">Synthesize with Gemma 4</button>
                          <button type="button" className="presetup-chip" onClick={loadKnowledgeItems}>My Items</button>
                        </div>
                        {knowledgeItems.length > 0 && (
                          <div className="install-hint" style={{ marginTop: 6 }}>
                            {knowledgeItems.slice(0, 8).map((it) => (
                              <div key={it.filename}>• {it.title}</div>
                            ))}
                          </div>
                        )}
                        {features.self_improvement && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                            <button type="button" className="presetup-chip" onClick={runReflectionNow}>Run Reflection Now</button>
                          </div>
                        )}
                        <details style={{ marginTop: 8 }}>
                          <summary className="install-hint" onClick={() => loadSysLogs()}>Hidden System Logs</summary>
                          <div className="install-hint" style={{ maxHeight: 160, overflowY: 'auto', marginTop: 6 }}>
                            {sysLogs.length === 0 ? 'No log entries yet.' : sysLogs.slice(-30).map((l, i) => (
                              <div key={i}>[{l.event}] {l.detail}</div>
                            ))}
                          </div>
                        </details>
                      </div>
                    </div>
                    </>
                    )}
                      <div className="settings-actions-grid">
                  <button
                    type="button"
                    className="user-profile-btn"
                    onClick={() => {
                      setSettingsOpen(false);
                      openHub('overview');
                    }}
                  >
                    <LayoutGrid size={13} />
                    <span>Workspace Hub</span>
                  </button>
                  <button
                    type="button"
                    className="user-profile-btn"
                    onClick={() => {
                      setSettingsOpen(false);
                      setGraphOpen(true);
                    }}
                  >
                    <Network size={13} />
                    <span>Memory Graph</span>
                  </button>
                  <button
                    type="button"
                    className={`kill-switch-btn ${killSwitch ? 'engaged' : ''}`}
                    onClick={toggleKillSwitch}
                  >
                    <ShieldAlert size={13} />
                    <span>{killSwitch ? 'Paused — tap to resume' : 'Pause all tools'}</span>
                  </button>
                </div>

                </section>

                <section className="settings-section-card" id="settings-permissions" aria-label="Permissions">
                <div className="sidebar-section-label">Permission Gateways</div>
                <div className="gateway-panel">
                  <div className="gateway-header-row">
                    <span className="gateway-sub">Device &amp; Core Access</span>
                    <button
                      type="button"
                      className="gateway-grant-all-btn"
                      onClick={handleGrantAllPermissions}
                    >
                      <ShieldCheck size={12} />
                      <span>Grant All</span>
                    </button>
                  </div>
                  <div className="gateway-grid">
                    {[
                      { key: 'notifications', label: 'Notifications' },
                      { key: 'geolocation', label: 'Location' },
                      { key: 'storage', label: 'Offline Storage' },
                    ].map((item) => {
                      const state = browserPerms[item.key] || 'prompt';
                      return (
                        <div key={item.key} className="gateway-row">
                          <span>{item.label}</span>
                          <button
                            type="button"
                            className={`gateway-pill ${state === 'granted' ? 'granted' : ''}`}
                            onClick={async () => {
                              const next = await requestBrowserPermission(item.key);
                              setBrowserPerms((prev) => ({ ...prev, [item.key]: next }));
                            }}
                          >
                            {state === 'granted' ? 'Granted' : state === 'denied' ? 'Blocked' : 'Allow'}
                          </button>
                        </div>
                      );
                    })}
                    {[
                      { key: 'system_telemetry', label: 'System Telemetry' },
                      { key: 'workspace_read', label: 'Workspace Files' },
                      { key: 'web_search', label: 'Live Web & News' },
                      { key: 'browser_automation', label: 'Browser Harness' },
                      { key: 'device_control', label: 'Device Control' },
                      { key: 'voice_audio', label: 'Voice Input (Mic)' },
                      { key: 'screen_vision', label: 'Screen Vision' },
                    ].map((cap) => {
                      const enabled = Boolean(backendPerms[cap.key]);
                      return (
                        <div key={cap.key} className="gateway-row">
                          <span>{cap.label}</span>
                          <button
                            type="button"
                            className={`gateway-pill ${enabled ? 'granted' : ''}`}
                            onClick={() => handleToggleBackendPerm(cap.key)}
                          >
                            {enabled ? 'Enabled' : 'Disabled'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                </section>

                <section className="settings-section-card" id="settings-memory" aria-label="Memory">
                <div className="sidebar-section-label">Memory &amp; Knowledge Notes</div>
                <MemoryPanel apiBase={backendUrl} />
                <BrainNotesPanel apiBase={backendUrl} />
                </section>

                <section className="settings-section-card" id="settings-routines" aria-label="Routines">
                <div className="sidebar-section-label">Routines &amp; Commitments</div>
                <RoutinesPanel apiBase={backendUrl} />
                </section>

                <section className="settings-section-card" id="settings-shortcuts" aria-label="Shortcut links">
                <div className="sidebar-section-label">Shortcut Links</div>
                <ShortcutsPanel />
                </section>

                <section className="settings-section-card" id="settings-install" aria-label="Install MIRAI">
                <div className="sidebar-section-label">Custom Installer ({devicePlatform})</div>
                <div className="installer-box">
                  <div className="segmented-pill full">
                    {[
                      { id: 'windows', label: 'Windows' },
                      { id: 'pwa', label: 'PWA' },
                      { id: 'webapp', label: 'Web App' },
                      { id: 'apk', label: 'APK 5+' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`seg-btn ${installTarget === opt.id ? 'active' : ''}`}
                        onClick={() => {
                          setInstallTarget(opt.id);
                          setInstallNotice('');
                        }}
                      >
                        {installTarget === opt.id && (
                          <motion.span layoutId="setInstallBg" className="seg-btn-bg" />
                        )}
                        <span className="seg-btn-label">{opt.label}</span>
                      </button>
                    ))}
                  </div>

                  {installTarget === 'windows' && (
                    <div className="install-target-body">
                      <p className="install-hint">
                        Setup bundles the UI and local backend. It lets you choose an install folder and includes a safe key template.
                      </p>
                      <button
                        type="button"
                        className="install-app-btn"
                        onClick={() => {
                          window.open('https://github.com/devwashereXD/MIRAI/releases/download/v1.0-latest/MIRAI-Setup.exe', '_blank', 'noopener,noreferrer');
                          setInstallNotice('Downloading MIRAI-Setup.exe from GitHub Releases.');
                        }}
                      >
                        <Download size={14} />
                        <span>Download MIRAI Setup</span>
                      </button>
                    </div>
                  )}

                  {installTarget === 'pwa' && (
                    <div className="install-target-body">
                      <p className="install-hint">
                        Standalone app for Chrome, Edge, Windows, macOS, Android &amp; iOS.
                      </p>
                      <button
                        type="button"
                        className="install-app-btn"
                        onClick={handleInstallApp}
                      >
                        <Download size={14} />
                        <span>{installPrompt ? `Install MIRAI PWA (${devicePlatform})` : 'Install MIRAI PWA'}</span>
                      </button>
                    </div>
                  )}

                  {installTarget === 'webapp' && (
                    <div className="install-target-body">
                      <p className="install-hint">
                        Zero-install live browser mode. Share or bookmark this URL, or deploy <code>UI WORK/dist</code> + <code>api/agent.js</code>.
                      </p>
                      <button
                        type="button"
                        className="install-app-btn"
                        onClick={() => {
                          navigator.clipboard?.writeText(window.location.origin);
                          setInstallNotice(`Copied Web App URL: ${window.location.origin}`);
                        }}
                      >
                        <Globe size={14} />
                        <span>Copy Web App URL</span>
                      </button>
                    </div>
                  )}

                  {installTarget === 'apk' && (
                    <div className="install-target-body">
                      <p className="install-hint">
                        Android 5.0+ (API 21+) APK builds via GitHub Actions workflow (<code>.github/workflows/build-mirai-apk.yml</code>) or the local Gradle project in <code>android/</code>.
                      </p>
                      <button
                        type="button"
                        className="install-app-btn"
                        onClick={() => {
                          window.open('https://github.com/devwashereXD/MIRAI/releases/latest/download/MIRAI-android5-debug.apk', '_blank', 'noopener,noreferrer');
                          setInstallNotice('Opening direct Android 5+ APK download (or check GitHub Actions/Releases after build finishes).');
                        }}
                      >
                        <Download size={14} />
                        <span>Open Android 5+ APK Builds</span>
                      </button>
                    </div>
                  )}

                  {installNotice && <p className="install-hint">{installNotice}</p>}
                </div>

                <div className="security-status-row">
                  <Cloud size={14} />
                  <span>
                    {cloudConfig.mode === 'cloud'
                      ? 'NVIDIA NIM Cloud Mode Active'
                      : `NVIDIA NIM Core · ${infisicalProtected ? 'Protected' : 'Ready'}`}
                    {telemetry ? ` · RAM ${telemetry.ram_percent ?? '--'}%` : ''}
                  </span>
                </div>
                </section>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {booting && (
          <OrbFallbackBoundary size={180}>
            <MiraiBootSplash theme={theme} onComplete={() => setBooting(false)} />
          </OrbFallbackBoundary>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!booting && tourOpen && userName && !editingName && (
          <WelcomeTour onComplete={() => setTourOpen(false)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!booting && userName && !editingName && !tourOpen && permPromptOpen && (
          <motion.div
            className="cmd-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="settings-modal"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="graph-header">
                <span>Enable MIRAI Permissions</span>
                <button
                  type="button"
                  className="icon-btn small"
                  onClick={() => {
                    localStorage.setItem('mirai_perms_prompted', '1');
                    setPermPromptOpen(false);
                  }}
                  aria-label="Skip permissions"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="settings-stack">
                <p className="install-hint">
                  Allow MIRAI to access local info, task alerts, and device control when you choose:
                </p>
                <div className="gateway-panel">
                  <div className="gateway-row"><span>Location · Local weather &amp; info</span><span className="gateway-pill granted">Context</span></div>
                  <div className="gateway-row"><span>Notifications · Job completion alerts</span><span className="gateway-pill granted">Alerts</span></div>
                  <div className="gateway-row"><span>Accessibility &amp; Device Control</span><span className="gateway-pill granted">Control</span></div>
                </div>
                <button
                  type="button"
                  className="install-app-btn"
                  onClick={async () => {
                    await handleGrantAllPermissions();
                    localStorage.setItem('mirai_perms_prompted', '1');
                    setPermPromptOpen(false);
                  }}
                >
                  <ShieldCheck size={14} />
                  <span>Allow All &amp; Continue</span>
                </button>
                <button
                  type="button"
                  className="user-profile-btn"
                  onClick={() => {
                    localStorage.setItem('mirai_perms_prompted', '1');
                    setPermPromptOpen(false);
                  }}
                >
                  <span>Skip for now</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            key="mirai-toast"
            className="mirai-toast"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -10, x: '-50%', scale: 0.96 }}
            animate={{ opacity: 1, y: 0, x: '-50%', scale: 1 }}
            exit={{ opacity: 0, y: -8, x: '-50%', scale: 0.96 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="greeting-dot" aria-hidden="true" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {miraiConvOpen && (
          <Suspense fallback={null}>
          <MiraiConversationModal
            userName={userName}
            theme={theme}
            customColor={customColor}
            activeTheme={activeTheme}
            persona={persona}
            onPersonaChange={setPersona}
            onOpenVision={() => openHub('vision')}
            renderOrb={renderOrb}
            onRunAgent={runAgentInConversation}
            onSpeak={speakText}
            onStopSpeech={stopAudio}
            onClose={closeMiraiConv}
            micEnabled={Boolean(backendPerms.voice_audio)}
            ttsProvider={ttsProvider}
            onTtsProviderChange={(v) => {
              setTtsProvider(v);
              try { localStorage.setItem('mirai_tts_provider', v); } catch {}
            }}
          />
          </Suspense>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}

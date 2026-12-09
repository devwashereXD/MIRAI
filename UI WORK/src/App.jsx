import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowUp,
  ArrowDown,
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
} from 'lucide-react';
import { MeshGradient } from '@paper-design/shaders-react';
import MiraiOrb from './components/MiraiOrb';
import NeuralGraph from './components/NeuralGraph';
import MiraiConversationModal from './components/MiraiConversationModal';
import MiraiBootSplash from './components/MiraiBootSplash';
import WelcomeTour from './components/WelcomeTour';
import OrbPersonaController from './components/OrbPersonaController';
import { AuroraText, BorderTrail, Magnetic, DecryptScramble } from './components/MotionPrimitives';
import { runMiraiCloudAgent } from './services/miraiCloudAgent';
import { speakMiraiText, stopMiraiSpeech } from './services/miraiVoice';
import { PERSONAS, PERSONA_ORDER } from './services/miraiPersonas';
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
const API_BASE = LOCAL_API_BASE;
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

const THEMES = {
  red: {
    label: 'Red',
    mesh: ['#050102', '#3a0408', '#a81014', '#ff3b1f'],
    aurora: ['#ffffff', '#ff8847', '#ff2a1f', '#ffc099'],
  },
  blue: {
    label: 'Blue',
    mesh: ['#02050c', '#051f4d', '#0b5ed7', '#2bc4ff'],
    aurora: ['#ffffff', '#72e6ff', '#1688ff', '#b8f4ff'],
  },
  fusion: {
    label: 'Fusion',
    mesh: ['#04020a', '#4d0826', '#1246b8', '#ff3b26'],
    aurora: ['#ffffff', '#52d8ff', '#ff4026', '#c99eff'],
  },
};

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
  {
    id: 'p-openmausbot',
    name: 'OpenMausBot · NVIDIA NIM',
    sharedMemory: [
      'OpenMausBotV2 companion repository: https://github.com/harmanhanjra/OpenMausBotV2',
      'OpenMausBot desktop workspace runs locally at http://127.0.0.1:8799 when its desktop app is open.',
      'Use NVIDIA NIM as the model provider. Add the user’s NVIDIA key only in OpenMausBot → App Settings, then choose an NVIDIA model for the bot.',
      'MIRAI does not read, copy, or share the NVIDIA key. Do not enable Box or Composio services without explicit user approval.',
    ],
    chats: [{ id: 'pc-openmausbot', title: 'NVIDIA Agent Team', messages: [] }],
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
  if (
    projects.some((project) => project?.id === 'p-openmausbot') ||
    localStorage.getItem('mirai_openmausbot_project_dismissed') === '1'
  ) {
    return projects;
  }
  return [...projects, INITIAL_PROJECTS.find((project) => project.id === 'p-openmausbot')];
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
  const [theme, setTheme] = useState(() => localStorage.getItem('mirai_theme') || 'red');
  const [orbDesign, setOrbDesign] = useState(() => getSavedOrbDesign());
  const [persona, setPersona] = useState(() => localStorage.getItem('mirai_persona') || 'casual');
  const [manualVariant, setManualVariant] = useState('still');
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [graphOpen, setGraphOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState('look');
  const [miraiConvOpen, setMiraiConvOpen] = useState(false);
  const [booting, setBooting] = useState(true);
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
  const [killSwitch, setKillSwitch] = useState(false);

  const shellRef = useRef(null);
  const rippleLayerRef = useRef(null);
  const chatEndRef = useRef(null);
  const messagesScrollRef = useRef(null);
  const abortRef = useRef(null);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const audioRef = useRef(null);
  const cancelledRef = useRef(false);
  const fileInputRef = useRef(null);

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
    try { localStorage.setItem('mirai_orb_design', orbDesign); } catch {}
  }, [orbDesign]);

  useEffect(() => {
    try { localStorage.setItem('mirai_persona', persona); } catch {}
  }, [persona]);

  useEffect(() => {
    try { localStorage.setItem('mirai_cloud_config', JSON.stringify(cloudConfig)); } catch {}
  }, [cloudConfig]);

  const saveUserName = (e) => {
    e.preventDefault();
    const clean = nameDraft.trim();
    if (!clean) return;
    localStorage.setItem('mirai_user_name', clean);
    setUserName(clean);
    setNameDraft('');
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
  const isOpenMausBotProject = activeRef.type === 'project' && activeRef.projectId === 'p-openmausbot';
  const activeTheme = THEMES[theme] || THEMES.red;
  const isGenerating = phase === 'thinking' || phase === 'finding';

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
      const h2 = await fetch(`${SEARCH_API_BASE}/health`, {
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
        if (typeof d2.kill_switch === 'boolean') setKillSwitch(d2.kill_switch);
      }
    } catch {
      // Offline local backend; browser/cloud modes remain available
    }
  }, [cloudConfig.mode]);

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
        preferCloudOnly: cloudConfig.mode === 'cloud',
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
    [cloudConfig.mode, persona]
  );

  useEffect(() => {
    const onResize = () => setOrbSize(window.innerWidth < 480 ? 200 : 252);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setGraphOpen(false);
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
      const res = await fetch(`${SEARCH_API_BASE}/api/permissions`, {
        signal: AbortSignal.timeout(1200),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.permissions) setBackendPerms(data.permissions);
      }
    } catch {}
  }, []);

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
      await fetch(`${SEARCH_API_BASE}/api/permissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: { [key]: nextVal } }),
      });
    } catch {}
  };

  const handleGrantAllPermissions = async () => {
    const nextBrowser = await requestAllBrowserPermissions();
    setBrowserPerms(nextBrowser);
    try {
      const res = await fetch(`${SEARCH_API_BASE}/api/permissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grant_all: true }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.permissions) setBackendPerms(data.permissions);
      }
    } catch {}
  };

  const orbVariant = isVoiceActive
    ? 'saying'
    : phase !== 'idle'
    ? phase
    : manualVariant;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'auto' });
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
      el.style.setProperty('--cursor-x', `${pointerPosRef.current.x}px`);
      el.style.setProperty('--cursor-y', `${pointerPosRef.current.y}px`);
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
    setStatusText('Thinking...');
    setPhase('thinking');

    const ctrl = new AbortController();
    abortRef.current = ctrl;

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
        localApiBase: API_BASE,
        localSearchBase: SEARCH_API_BASE,
        needsWeb: needsLiveWebSearch(displayPrompt),
        onStep: (stepText) => {
          if (cancelledRef.current) return;
          setStatusText(stepText || 'Thinking...');
          setPhase('thinking');
        },
        signal: ctrl.signal,
      });

      if (cancelledRef.current) return;

      if (result) {
        const reply = {
          id: `msg-${Date.now()}`,
          role: 'ultron',
          title: result.title || '',
          subtitle: result.subtitle || '',
          body: result.body,
          items: result.items || [],
          highlights: [],
          pendingConfirmation: result.pendingConfirmation || null,
        };
        appendMessage(target, reply);
        setPhase('results');
        speakText(result.body);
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

  const switchBrain = async (brainId) => {
    setActiveBrain(brainId);
    try {
      await fetch(`${API_BASE}/brain/switch`, {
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
      await fetch(`${API_BASE}/kill-switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engaged: next }),
      });
      fetchHealth();
      speakText(next ? 'Kill switch engaged. All tools blocked.' : 'Kill switch cleared.');
    } catch {}
  };

  const handleConfirmToken = async (msgId, token, approve) => {
    try {
      const res = await fetch(`${API_BASE}/confirm`, {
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
  };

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
    if (projectId === 'p-openmausbot') {
      localStorage.setItem('mirai_openmausbot_project_dismissed', '1');
    }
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
    setTimeout(() => setCopiedId(null), 1600);
  };

  const closeMiraiConv = useCallback(() => setMiraiConvOpen(false), []);

  const renderOrb = (size, customVariant) => {
    const activeVar = customVariant || orbVariant;
    return <MiraiOrb design={orbDesign} size={size} variant={activeVar} theme={theme} isActive={isGenerating} />;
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
        localApiBase: API_BASE,
        localSearchBase: SEARCH_API_BASE,
        needsWeb: needsLiveWebSearch(prompt),
        onStep,
        signal,
      }),
    [activeBrain, activeProject, activeThread, cloudConfig, persona, userName]
  );

  return (
    <MotionConfig reducedMotion="user">
    <div
      ref={shellRef}
      className="ultron-workspace"
      data-theme={theme}
      data-orb-design={orbDesign}
      onPointerMove={handlePointerMove}
    >
      <div ref={rippleLayerRef} className="click-ripple-layer" aria-hidden="true" />

      <div className="cursor-spotlight" aria-hidden="true" />
      <div className="hex-lattice-bg" aria-hidden="true" />
      <div className="horizon-shader-wrap" aria-hidden="true">
        <MeshGradient
          colors={activeTheme.mesh}
          distortion={0.75}
          swirl={0.35}
          speed={phase === 'finding' ? 0.9 : 0.25}
          style={{ width: '100%', height: '100%', opacity: 0.65 }}
        />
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
                      {p.id === 'p-openmausbot' && (
                        <button
                          type="button"
                          className="mini-icon-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            window.open('http://127.0.0.1:8799', '_blank', 'noopener,noreferrer');
                          }}
                          title="Open the local OpenMausBot workspace"
                          aria-label="Open the local OpenMausBot workspace"
                        >
                          <ExternalLink size={12} />
                        </button>
                      )}
                      {p.id === 'p-openmausbot' && (
                        <button
                          type="button"
                          className="mini-icon-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            window.open('https://github.com/harmanhanjra/OpenMausBotV2', '_blank', 'noopener,noreferrer');
                          }}
                          title="Open the OpenMausBotV2 GitHub repository"
                          aria-label="Open the OpenMausBotV2 GitHub repository"
                        >
                          <ExternalLink size={12} />
                        </button>
                      )}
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
            <span className="hud-session-title">{activeThread.title}</span>
          </div>

          <div className="hud-right-actions">
            <button
              type="button"
              className="mirai-mode-btn"
              onClick={() => {
                stopAudio();
                setMiraiConvOpen(true);
              }}
              aria-label="Open MIRAI Conversation Mode"
              title="Open MIRAI Conversation Mode"
            >
              <Radio size={14} />
              <span>MIRAI</span>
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

        <div className="main-stage-viewport">
          <AnimatePresence mode="wait" initial={false}>
        {!userName || editingName ? (
          <motion.section
            key="page-onboarding"
            className="hero-stage page-stage"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="hero-orb-wrap">
              <div className="orb-hud-reticle" aria-hidden="true" />
              {renderOrb(orbSize)}
            </div>

            <div className="greeting-block">
              <div className="greeting-user-badge">
                <span className="greeting-dot" aria-hidden="true" />
                <AuroraText colors={activeTheme.aurora} duration={7000} className="greeting-user-name">
                  <DecryptScramble text="Mirai Core Online" duration={650} />
                </AuroraText>
              </div>
              <h1 className="greeting-main">
                Hello, I&apos;m <AuroraText colors={activeTheme.aurora}>Mirai</AuroraText>.
                <br />
                What should I call you?
              </h1>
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
                Continue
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
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            {!isOpenMausBotProject && <>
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
              {QUICK_PROMPTS.map((qp) => {
                const Icon = qp.icon;
                return (
                  <button
                    key={qp.label}
                    type="button"
                    className="quick-chip"
                    onClick={() => sendPrompt(qp.label)}
                  >
                    <Icon size={14} className="quick-chip-icon" />
                    <span>{qp.label}</span>
                  </button>
                );
              })}
            </div>
            </>}

            {isOpenMausBotProject && (
              <section className="openmaus-workspace-card" aria-label="OpenMausBot integration">
                <div className="openmaus-card-head">
                  <span className="openmaus-card-icon"><Network size={16} /></span>
                  <div>
                    <span className="openmaus-eyebrow">CONNECTED PROJECT</span>
                    <h2>OpenMausBot</h2>
                  </div>
                  <span className="openmaus-provider-pill">NVIDIA NIM</span>
                </div>
                <p className="openmaus-card-copy">
                  Open your local agent workspace from here. Add your NVIDIA key inside OpenMausBot settings; MIRAI never reads or copies it.
                </p>
                <ol className="openmaus-setup-steps">
                  <li><span>1</span>Open OpenMausBot on this device.</li>
                  <li><span>2</span>In App Settings, choose NVIDIA and paste your key.</li>
                  <li><span>3</span>Choose an NVIDIA model for each bot.</li>
                </ol>
                <div className="openmaus-card-actions">
                  <button
                    type="button"
                    className="openmaus-launch-btn"
                    onClick={() => window.open('http://127.0.0.1:8799', '_blank', 'noopener,noreferrer')}
                    aria-label="Open OpenMausBot workspace"
                  >
                    <ExternalLink size={14} />
                    <span>Open companion</span>
                  </button>
                  <a
                    className="openmaus-repo-link"
                    href="https://github.com/harmanhanjra/OpenMausBotV2"
                    target="_blank"
                    rel="noreferrer"
                  >
                    View project <ArrowUp size={12} />
                  </a>
                </div>
              </section>
            )}
          </motion.section>
        ) : (
          <motion.section
            key={`page-chat-${activeThread.id}`}
            className="chat-stage page-stage"
            aria-label="MIRAI Chat Window"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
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

            <div
              ref={messagesScrollRef}
              className="messages-scroll"
              onScroll={(e) => {
                const el = e.currentTarget;
                const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                setShowScrollDown(distFromBottom > 80);
              }}
            >
              {activeThread.messages.map((m, idx) =>
                m.role === 'user' ? (
                  <div key={m.id} className="msg-row user">
                    <div className="msg-user-pill">{m.text}</div>
                  </div>
                ) : (
                  <motion.div
                    key={m.id}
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

                      {m.title && (
                        <div className="editorial-header">
                          <h2 className="editorial-title">{m.title}</h2>
                          {m.subtitle && <p className="editorial-subtitle">{m.subtitle}</p>}
                        </div>
                      )}

                      <div className="editorial-body">
                        {renderEditorialBody(m.body, (code) => copyText(`${m.id}-code`, code))}
                      </div>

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

            {showScrollDown && (
              <button
                type="button"
                className="scroll-bottom-btn"
                onClick={() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
                aria-label="Scroll to latest message"
              >
                <ArrowDown size={15} />
              </button>
            )}
          </motion.section>
        )}
          </AnimatePresence>
        </div>

        {userName && !editingName && (
        <footer className="input-dock">
          {isVoiceActive && (
            <div className="voice-eq-bar" aria-hidden="true">
              {Array.from({ length: 12 }, (_, idx) => (
                <span key={idx} style={{ animationDelay: `${idx * 0.07}s` }} />
              ))}
            </div>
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
          <form className="glass-input-bar" onSubmit={handleSubmit}>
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
            <input
              id="mirai-chat-input"
              name="miraiChatInput"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={isGenerating ? statusText : `Reply to Mirai, ${userName}...`}
              disabled={isGenerating}
              aria-label="Reply to Mirai"
            />
            <Magnetic intensity={0.32} range={70}>
              <button
                type="submit"
                className={`action-btn ${input.trim() || attachments.length > 0 || isGenerating ? 'ready' : ''}`}
                aria-label={isGenerating ? 'Stop generating' : 'Send message'}
                disabled={!isGenerating && !input.trim() && attachments.length === 0}
              >
                {isGenerating ? (
                  <Square size={14} fill="currentColor" />
                ) : (
                  <ArrowUp size={17} />
                )}
              </button>
            </Magnetic>
          </form>
        </footer>
        )}
      </main>

      <AnimatePresence>
        {cmdOpen && (
          <motion.div
            className="cmd-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCmdOpen(false)}
          >
            <motion.div
              className="cmd-modal"
              initial={{ opacity: 0, scale: 0.96, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -10 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
            >
              <input
                type="text"
                className="cmd-search"
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Jump to engine, palette, or variation..."
              />
              <div className="cmd-list">
                {[
                  { label: 'New Chat', action: createNewChat },
                  { label: 'New Project', action: createNewProject },
                  { label: 'Change User Name', action: () => { setNameDraft(userName); setEditingName(true); } },
                  { label: 'Toggle Neural Graph', action: () => setGraphOpen((g) => !g) },
                  { label: 'Toggle Kill Switch', action: toggleKillSwitch },
                  ...BRAINS.map((b) => ({
                    label: `Brain: ${b.label} (${b.id})`,
                    action: () => switchBrain(b.id),
                  })),
                  { label: 'Palette: Crimson Red', action: () => setTheme('red') },
                  { label: 'Palette: Electric Blue', action: () => setTheme('blue') },
                  { label: 'Palette: Fusion', action: () => setTheme('fusion') },
                  ...VARIANTS.map((v) => ({
                    label: `Variation: ${v.label}`,
                    action: () => {
                      setPhase('idle');
                      setManualVariant(v.id);
                    },
                  })),
                ]
                  .filter((item) => item.label.toLowerCase().includes(cmdQuery.toLowerCase()))
                  .map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      className="cmd-item"
                      onClick={() => {
                        item.action();
                        setCmdOpen(false);
                        setCmdQuery('');
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {graphOpen && (
          <NeuralGraph
            threads={allThreadsForGraph}
            theme={theme}
            onClose={() => setGraphOpen(false)}
          />
        )}
      </AnimatePresence>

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
                  { id: 'look', label: 'Appearance' },
                  { id: 'connection', label: 'AI & connection' },
                  { id: 'permissions', label: 'Permissions' },
                  { id: 'install', label: 'Install' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`settings-nav-item ${settingsSection === item.id ? 'active' : ''}`}
                    aria-current={settingsSection === item.id ? 'location' : undefined}
                    onClick={() => {
                      setSettingsSection(item.id);
                      document.getElementById(`settings-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>

              <div className="settings-stack">
                <section className="settings-section-card" id="settings-look" aria-label="Appearance and personality">
                <div className="sidebar-section-label">Appearance Theme</div>
                <div className="segmented-pill full">
                  {Object.entries(THEMES).map(([id, cfg]) => (
                    <button
                      key={id}
                      type="button"
                      className={`seg-btn ${theme === id ? 'active' : ''}`}
                      onClick={() => setTheme(id)}
                    >
                      {theme === id && <motion.span layoutId="setThemeBg" className="seg-btn-bg" />}
                      <span className="seg-btn-label">{cfg.label}</span>
                    </button>
                  ))}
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
                        id="mirai-cloud-url"
                        name="cloudUrl"
                        type="url"
                        className="cloud-field"
                        value={cloudConfig.cloudUrl}
                        onChange={(e) => setCloudConfig((prev) => ({ ...prev, cloudUrl: e.target.value }))}
                        placeholder="Optional Cloud Server URL (https://...)"
                        aria-label="Optional Cloud Server URL"
                      />
                      <p className="cloud-key-note">NVIDIA access is configured on the server. MIRAI does not save or send API keys from this device.</p>
                    </form>
                  </>
                )}

                <div className="settings-actions-grid">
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
                    <span>{killSwitch ? 'Paused (Resume)' : 'Pause Tools'}</span>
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
        {booting && <MiraiBootSplash theme={theme} onComplete={() => setBooting(false)} />}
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
        {miraiConvOpen && (
          <MiraiConversationModal
            userName={userName}
            theme={theme}
            activeTheme={activeTheme}
            persona={persona}
            renderOrb={renderOrb}
            onRunAgent={runAgentInConversation}
            onSpeak={speakText}
            onStopSpeech={stopAudio}
            onClose={closeMiraiConv}
          />
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}

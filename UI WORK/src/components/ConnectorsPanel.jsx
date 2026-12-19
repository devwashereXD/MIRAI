import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  Bot,
  Calculator,
  Calendar,
  Camera,
  CloudSun,
  Cpu,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderGit2,
  Globe,
  HardDrive,
  Mail,
  MessageSquare,
  Newspaper,
  Search,
  Send,
  Video,
  Volume2,
} from 'lucide-react';

const STORAGE_KEY = 'mirai_connectors_v1';

// 10 everyday browser connectors people actually use regularly.
export const BROWSER_CONNECTORS = [
  { id: 'google', name: 'Google Search', url: 'https://www.google.com/search?q=', home: 'https://www.google.com', mode: 'Reader / Tab', icon: Search, searchable: true },
  { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/results?search_query=', home: 'https://www.youtube.com', mode: 'Tab / Reader', icon: Video, searchable: true },
  { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com', home: 'https://chatgpt.com', mode: 'New Tab', icon: Bot },
  { id: 'github', name: 'GitHub', url: 'https://github.com/search?q=', home: 'https://github.com', mode: 'Reader / Tab', icon: FolderGit2, searchable: true },
  { id: 'gmail', name: 'Gmail', url: 'https://mail.google.com', home: 'https://mail.google.com', mode: 'New Tab', icon: Mail },
  { id: 'gdrive', name: 'Google Drive', url: 'https://drive.google.com', home: 'https://drive.google.com', mode: 'New Tab', icon: HardDrive },
  { id: 'wikipedia', name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Special:Search?search=', home: 'https://en.wikipedia.org/wiki/Main_Page', mode: 'Live Frame', icon: BookOpen, searchable: true },
  { id: 'reddit', name: 'Reddit', url: 'https://www.reddit.com/search/?q=', home: 'https://www.reddit.com', mode: 'Reader / Tab', icon: MessageSquare, searchable: true },
  { id: 'notion', name: 'Notion', url: 'https://www.notion.so', home: 'https://www.notion.so', mode: 'New Tab', icon: FileText },
  { id: 'linkedin', name: 'LinkedIn', url: 'https://www.linkedin.com', home: 'https://www.linkedin.com', mode: 'New Tab', icon: Globe },
];

// Hidden by default so the workspace stays clean unless explicitly revealed.
export const CONNECTOR_CATALOG = [
  { id: 'obsidian', name: 'Obsidian Vault', group: 'Workspace', status: 'Live', defaultOn: true, desc: 'Auto-recall & "memorize it" daily logs', icon: BookOpen, prompt: 'what did I memorize?' },
  { id: 'memory_db', name: 'Persistent Memory', group: 'Workspace', status: 'Live', defaultOn: true, desc: 'Local SQLite long-term facts & threads', icon: Database, prompt: 'what do you remember about my project?' },
  { id: 'reminders', name: 'Reminders', group: 'Workspace', status: 'Live', defaultOn: true, desc: 'Create and track local task reminders', icon: Bell, action: 'settings:routines' },
  { id: 'local_calendar', name: 'Local Calendar', group: 'Workspace', status: 'Live', defaultOn: true, desc: 'Upcoming events and focus schedule', icon: Calendar, action: 'settings:routines' },
  { id: 'browser_builtin', name: 'Built-in Browser', group: 'Web', status: 'Live', defaultOn: true, desc: 'In-app preview + Reader mode page fetch', icon: Globe, action: 'open:browser' },
  { id: 'camera_mode', name: 'Live Camera Mode', group: 'Vision', status: 'Permission', defaultOn: true, desc: 'On-device person reticle & visual Q&A', icon: Camera, action: 'open:camera' },
  { id: 'screen_vision', name: 'Screen Vision', group: 'Vision', status: 'Permission', defaultOn: false, desc: 'Capture screen only after permission', icon: Eye, action: 'hub:vision' },
  { id: 'voice_tts', name: 'Edge-TTS Voice', group: 'System', status: 'Live', defaultOn: true, desc: 'Persona-tuned spoken replies (no key)', icon: Volume2, prompt: 'say hello in one crisp line' },
  { id: 'calc_units', name: 'Calculator & Units', group: 'Workspace', status: 'Live', defaultOn: true, desc: 'Exact math, conversions, JSON, hashes', icon: Calculator, prompt: 'Convert 100 km to miles' },
  { id: 'web_search', name: 'Web Search', group: 'Web', status: 'Permission', defaultOn: false, desc: 'Gated live web search & news lookup', icon: Search, action: 'settings:permissions' },
  { id: 'wikipedia', name: 'Wikipedia Knowledge', group: 'Web', status: 'Permission', defaultOn: false, desc: 'Reference lookup when web search is on', icon: FileText, action: 'settings:permissions' },
  { id: 'weather', name: 'Weather', group: 'Web', status: 'Permission', defaultOn: false, desc: 'Local forecasts (requires web search)', icon: CloudSun, prompt: 'What is the weather today?' },
  { id: 'tech_news', name: 'Hacker News Feed', group: 'Web', status: 'Permission', defaultOn: false, desc: 'Trending engineering links', icon: Newspaper, prompt: 'What is trending on Hacker News?' },
  { id: 'telemetry', name: 'System Telemetry', group: 'System', status: 'Permission', defaultOn: false, desc: 'CPU, RAM, disk & System Pulse stats', icon: Activity, action: 'settings:permissions' },
  { id: 'device_control', name: 'Device Control', group: 'System', status: 'Permission', defaultOn: false, desc: 'Confirmed PC actions & app launch', icon: Cpu, action: 'settings:permissions' },
  { id: 'local_files', name: 'Local Workspace', group: 'Dev', status: 'Permission', defaultOn: false, desc: 'Read/grep repo files inside sandbox', icon: FolderGit2, action: 'settings:permissions' },
  { id: 'github', name: 'GitHub', group: 'Dev', status: 'Launch', defaultOn: false, desc: 'Repo access (API token needed for edits)', icon: Bot, url: 'https://github.com/devwashereXD/MIRAI' },
  { id: 'gmail', name: 'Gmail', group: 'Apps', status: 'Setup', defaultOn: false, desc: 'Requires Google OAuth before automation', icon: Mail, url: 'https://mail.google.com' },
  { id: 'google_drive', name: 'Google Drive', group: 'Apps', status: 'Setup', defaultOn: false, desc: 'Requires Google OAuth before file read', icon: HardDrive, url: 'https://drive.google.com' },
  { id: 'telegram', name: 'Telegram Bot', group: 'Apps', status: 'Setup', defaultOn: false, desc: 'Chat with MIRAI from Telegram, even away from your computer', icon: Send, action: 'hub:overview' },
];

function loadEnabledMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') return raw;
  } catch {
    /* fallback to defaults */
  }
  const init = {};
  for (const c of CONNECTOR_CATALOG) init[c.id] = Boolean(c.defaultOn);
  return init;
}

export default function ConnectorsPanel({
  onUsePrompt,
  onOpenSettingsTab,
  onOpenBrowser,
  onOpenCamera,
  onSwitchHubTab,
}) {
  const [showAllConnectors, setShowAllConnectors] = useState(false);
  const [enabledMap, setEnabledMap] = useState(loadEnabledMap);
  const [query, setQuery] = useState('');
  const [webQuery, setWebQuery] = useState('');
  const [onlyEnabled, setOnlyEnabled] = useState(false);

  useEffect(() => {
    const onVis = (evt) => {
      if (typeof evt?.detail?.show === 'boolean') setShowAllConnectors(evt.detail.show);
    };
    window.addEventListener('mirai:connectors-visibility', onVis);
    return () => window.removeEventListener('mirai:connectors-visibility', onVis);
  }, []);

  const toggleConnector = (id) => {
    setEnabledMap((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore storage quota */
      }
      return next;
    });
  };

  const activeCount = useMemo(
    () => CONNECTOR_CATALOG.filter((c) => enabledMap[c.id]).length,
    [enabledMap]
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CONNECTOR_CATALOG.filter((c) => {
      if (onlyEnabled && !enabledMap[c.id]) return false;
      if (!q) return true;
      return `${c.name} ${c.group} ${c.status} ${c.desc}`.toLowerCase().includes(q);
    });
  }, [query, onlyEnabled, enabledMap]);

  const openBrowserConnector = (bc) => {
    const q = webQuery.trim();
    const targetUrl = q && bc.searchable ? `${bc.url}${encodeURIComponent(q)}` : bc.home;
    if (bc.mode === 'New Tab') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    onOpenBrowser?.(targetUrl, bc.mode === 'Live Frame' ? 'embed' : 'reader');
  };

  const handleAction = (c) => {
    if (c.url) {
      window.open(c.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (c.action === 'open:browser') {
      onOpenBrowser?.();
      return;
    }
    if (c.action === 'open:camera') {
      onOpenCamera?.();
      return;
    }
    if (c.action?.startsWith('hub:')) {
      onSwitchHubTab?.(c.action.slice(4));
      return;
    }
    if (c.action?.startsWith('settings:')) {
      onOpenSettingsTab?.(c.action.slice(9));
      return;
    }
    if (c.prompt) {
      onUsePrompt?.(c.prompt);
    }
  };

  return (
    <>
      <section className="settings-section-card" aria-label="10 browser connectors">
        <div className="mr-row">
          <div>
            <div className="sidebar-section-label">Browser Connectors ({BROWSER_CONNECTORS.length})</div>
            <p className="install-hint">
              Everyday web apps you actually use. Live Frame opens inside MIRAI; auth/blocked sites open in Reader or a new tab.
            </p>
          </div>
        </div>
        <div className="mr-form">
          <Search size={13} />
          <input
            className="mr-input"
            value={webQuery}
            onChange={(e) => setWebQuery(e.target.value)}
            placeholder="Optional search query for Google, YouTube, GitHub, Wikipedia, Reddit…"
            aria-label="Browser connector search query"
          />
        </div>
        <div className="browser-connectors-grid">
          {BROWSER_CONNECTORS.map((bc) => {
            const Icon = bc.icon;
            return (
              <div key={bc.id} className="connector-card enabled">
                <div className="connector-top">
                  <div className="connector-title-wrap">
                    <span className="connector-icon" aria-hidden="true">
                      <Icon size={14} />
                    </span>
                    <div>
                      <div className="connector-name">{bc.name}</div>
                      <div className="connector-group">{bc.mode}</div>
                    </div>
                  </div>
                </div>
                <div className="connector-foot">
                  <button
                    type="button"
                    className="mr-mini-btn"
                    onClick={() => openBrowserConnector(bc)}
                  >
                    Open
                  </button>
                  <a
                    className="icon-btn small"
                    href={webQuery.trim() && bc.searchable ? `${bc.url}${encodeURIComponent(webQuery.trim())}` : bc.home}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${bc.name} in new tab`}
                    title="Open in new tab"
                  >
                    <ExternalLink size={11} />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="settings-section-card" aria-label="Hidden connectors catalog">
        <div className="mr-row">
          <div>
            <div className="sidebar-section-label">
              {showAllConnectors ? `All Connectors (${activeCount} / ${CONNECTOR_CATALOG.length})` : 'Connectors Hidden'}
            </div>
            <p className="install-hint">
              {showAllConnectors
                ? 'Pick only the connectors MIRAI should operate.'
                : 'All 20 system/app connectors are hidden to keep your workspace clean.'}
            </p>
          </div>
          <button
            type="button"
            className={`presetup-chip ${showAllConnectors ? 'active' : ''}`}
            onClick={() => setShowAllConnectors((v) => !v)}
          >
            {showAllConnectors ? (
              <>
                <EyeOff size={12} /> Hide All
              </>
            ) : (
              <>
                <Eye size={12} /> Show ({CONNECTOR_CATALOG.length})
              </>
            )}
          </button>
        </div>

        {showAllConnectors && (
          <>
            <div className="mr-form" style={{ marginTop: 10 }}>
              <Search size={13} />
              <input
                className="mr-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter connectors…"
                aria-label="Search connectors"
              />
              <button
                type="button"
                className={`presetup-chip ${onlyEnabled ? 'active' : ''}`}
                onClick={() => setOnlyEnabled((v) => !v)}
              >
                {onlyEnabled ? 'Enabled' : 'All'}
              </button>
            </div>
            <div className="connectors-grid">
              {visible.map((c) => {
                const Icon = c.icon;
                const isOn = Boolean(enabledMap[c.id]);
                const statusClass =
                  c.status === 'Live' ? 'live' : c.status === 'Permission' ? 'perm' : 'setup';
                return (
                  <div key={c.id} className={`connector-card ${isOn ? 'enabled' : ''}`}>
                    <div className="connector-top">
                      <div className="connector-title-wrap">
                        <span className="connector-icon" aria-hidden="true">
                          <Icon size={14} />
                        </span>
                        <div>
                          <div className="connector-name">{c.name}</div>
                          <div className="connector-group">{c.group}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isOn}
                        aria-label={`Toggle ${c.name}`}
                        className={`connector-toggle ${isOn ? 'on' : ''}`}
                        onClick={() => toggleConnector(c.id)}
                      >
                        <span />
                      </button>
                    </div>
                    <p className="connector-desc">{c.desc}</p>
                    <div className="connector-foot">
                      <span className={`connector-badge ${statusClass}`}>{c.status}</span>
                      <button
                        type="button"
                        className="mr-mini-btn"
                        onClick={() => handleAction(c)}
                      >
                        {c.url ? (
                          <>
                            Open <ExternalLink size={11} />
                          </>
                        ) : c.action?.startsWith('settings:') ? (
                          'Configure'
                        ) : c.prompt ? (
                          'Use'
                        ) : (
                          'Open'
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </>
  );
}

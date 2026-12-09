import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MeshGradient } from '@paper-design/shaders-react';
import { Download, Globe, ShieldCheck, ArrowUpRight, Smartphone, Monitor } from 'lucide-react';
import TransformingHexOrb from './TransformingHexOrb';

const IS_MIRAI_TEAM_BUILD = import.meta.env.VITE_MIRAI_TEAM_MODE === 'true';
const ANDROID_APK_URL = IS_MIRAI_TEAM_BUILD
  ? 'https://github.com/devwashereXD/MIRAI/releases/download/v2.1/MIRAI-Team-android5.apk'
  : 'https://github.com/devwashereXD/MIRAI/releases/download/v2.0/MIRAI-android5-debug.apk';
import OrbPersonaController from './OrbPersonaController';
import { AuroraText } from './MotionPrimitives';
import {
  detectDevicePlatform,
  queryBrowserPermissions,
  requestAllBrowserPermissions,
} from '../services/miraiPermissions';

const THEMES = {
  red: {
    label: 'Red',
    aurora: ['#ffffff', '#ff7b47', '#ff2a1f', '#ffb38a'],
    mesh: ['#030102', '#260303', '#8c0d07', '#e62e14'],
  },
  blue: {
    label: 'Blue',
    aurora: ['#ffffff', '#63e2ff', '#147eff', '#b3f0ff'],
    mesh: ['#02050c', '#04142b', '#0a3d8f', '#1e90ff'],
  },
  fusion: {
    label: 'Fusion',
    aurora: ['#ff6b4a', '#ffffff', '#4fd6ff', '#c68cff'],
    mesh: ['#05020a', '#2b0618', '#0a3875', '#ff3526'],
  },
};

export default function InstallerPage() {
  const [theme, setTheme] = useState(() => localStorage.getItem('mirai_theme') || 'red');
  const [persona, setPersona] = useState(() => localStorage.getItem('mirai_persona') || 'casual');
  const [orbVariant, setOrbVariant] = useState('idle');
  const [installPrompt, setInstallPrompt] = useState(null);
  const [statusNote, setStatusNote] = useState('');
  const [permCount, setPermCount] = useState(0);
  const [orbSize, setOrbSize] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 480 ? 180 : 220
  );

  const shellRef = useRef(null);
  const rippleLayerRef = useRef(null);
  const pointerRafRef = useRef(null);
  const pointerPosRef = useRef({ x: 0, y: 0 });
  const devicePlatform = useMemo(() => detectDevicePlatform(), []);
  const activeTheme = THEMES[theme] || THEMES.red;
  const appHref =
    typeof window !== 'undefined' && window.location.hostname.endsWith('pages.dev') ? '/app' : '/';

  useEffect(() => {
    try {
      localStorage.setItem('mirai_theme', theme);
    } catch {}
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('mirai_persona', persona);
    } catch {}
  }, [persona]);

  useEffect(() => {
    const onResize = () => setOrbSize(window.innerWidth < 480 ? 180 : 220);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  useEffect(() => {
    queryBrowserPermissions().then((bp) => {
      const granted = Object.values(bp).filter((v) => v === 'granted').length;
      setPermCount(granted);
    });
  }, []);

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

  const handlePointerMove = (e) => {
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
  };

  const handleInstallPwa = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const res = await installPrompt.userChoice;
      setStatusNote(res?.outcome === 'accepted' ? 'Installing MIRAI PWA...' : 'Install dismissed.');
      setInstallPrompt(null);
      return;
    }
    setStatusNote('Open browser menu -> Install MIRAI (Chrome/Edge) or Safari Share -> Add to Home Screen.');
  };

  const handleGrantPerms = async () => {
    const res = await requestAllBrowserPermissions();
    const granted = Object.values(res).filter((v) => v === 'granted').length;
    setPermCount(granted);
    setStatusNote(
      granted > 0
        ? `Granted ${granted}/4 device permissions! Click Launch MIRAI Web App to start.`
        : 'Permissions skipped or blocked — enable in browser site settings anytime.'
    );
  };

  return (
    <div
      ref={shellRef}
      className="ultron-workspace installer-workspace"
      data-theme={theme}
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
          speed={0.28}
          style={{ width: '100%', height: '100%', opacity: 0.65 }}
        />
        <div className="horizon-fade-mask" />
      </div>

      <main className="installer-live-scroll">
        <div className="installer-live-inner">
          <header className="hud-topbar">
            <div className="hud-left">
              <span className="brand-mark" style={{ fontSize: 15 }}>MIRAI</span>
            </div>

            <div className="segmented-pill">
              {Object.entries(THEMES).map(([id, cfg]) => (
                <button
                  key={id}
                  type="button"
                  className={`seg-btn ${theme === id ? 'active' : ''}`}
                  onClick={() => setTheme(id)}
                >
                  {theme === id && <span className="seg-btn-bg" />}
                  <span className="seg-btn-label">{cfg.label}</span>
                </button>
              ))}
            </div>
          </header>

          <section className="installer-live-hero">
            <OrbPersonaController
              persona={persona}
              onChangePersona={setPersona}
              size={orbSize}
              isGenerating={false}
            >
              <TransformingHexOrb
                size={orbSize}
                variant={orbVariant}
                theme={theme}
                onClick={() => {
                  setOrbVariant((v) => (v === 'idle' ? 'results' : 'idle'));
                }}
              />
            </OrbPersonaController>

            <div className="greeting-block">
              <div className="greeting-user-badge">
                <span className="greeting-dot" aria-hidden="true" />
                <span className="greeting-prefix">Interactive Core ·</span>
                <AuroraText colors={activeTheme.aurora} duration={7000} className="greeting-user-name">
                  {devicePlatform}
                </AuroraText>
              </div>
              <h1 className="greeting-main">
                Install <AuroraText colors={activeTheme.aurora}>Mirai</AuroraText> Anywhere
              </h1>
              <p className="installer-hero-sub">
                Click the orb to shatter &amp; swirl · Hold the orb to preview persona modes · Pick your install target below.
              </p>
            </div>

            <div className="installer-cta-row">
              <a className="onboarding-submit-btn installer-link-btn" href={appHref}>
                <span>Launch MIRAI Web App</span>
                <ArrowUpRight size={15} />
              </a>
              <a
                className="chat-reset-btn installer-link-btn"
                href="https://github.com/devwashereXD/MIRAI"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>GitHub Repo</span>
              </a>
            </div>
          </section>

          <section className="installer-cards-grid" aria-label="Install Targets">
            <article className="installer-live-card">
              <div className="installer-card-head">
                <Monitor size={16} className="quick-chip-icon" />
                <h2>1. Windows Desktop (.exe)</h2>
              </div>
              <p>Windows desktop app. AI replies need your own NVIDIA key; it stays on your PC and is never included in the download.</p>
              <code>MIRAI-Windows.exe</code>
              <a
                className="chat-reset-btn installer-card-btn"
                href="https://github.com/devwashereXD/MIRAI/releases/download/v1.0-latest/MIRAI-Windows.exe"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Download size={13} />
                <span>Download Windows .exe</span>
              </a>
            </article>

            <article className="installer-live-card">
              <div className="installer-card-head">
                <Download size={16} className="quick-chip-icon" />
                <h2>2. PWA (All Devices)</h2>
              </div>
              <p>Standalone app for Chrome, Edge, Windows, macOS, Android &amp; iOS.</p>
              <code>/manifest.webmanifest · /sw.js</code>
              <button
                type="button"
                className="install-app-btn installer-card-btn"
                onClick={handleInstallPwa}
              >
                <Download size={13} />
                <span>{installPrompt ? `Install PWA (${devicePlatform})` : 'Install MIRAI PWA'}</span>
              </button>
            </article>

            <article className="installer-live-card">
              <div className="installer-card-head">
                <Globe size={16} className="quick-chip-icon" />
                <h2>3. Web App (Zero Install)</h2>
              </div>
              <p>Instant live browser AI with weather, news search &amp; 5 personas.</p>
              <code>https://mirai-81b.pages.dev/app</code>
              <a className="chat-reset-btn installer-card-btn" href={appHref}>
                <Globe size={13} />
                <span>Open Web App</span>
              </a>
            </article>

            <article className="installer-live-card">
              <div className="installer-card-head">
                <Smartphone size={16} className="quick-chip-icon" />
                <h2>4. {IS_MIRAI_TEAM_BUILD ? 'Team Android 5+ APK' : 'Android 5+ APK'}</h2>
              </div>
              <p>{IS_MIRAI_TEAM_BUILD
                ? 'The team build opens the hosted app and asks for your shared team key.'
                : 'Install on Android phones and tablets running Android 5.0 or newer.'}</p>
              <code>{IS_MIRAI_TEAM_BUILD ? 'MIRAI-Team-android5.apk' : 'MIRAI-android5-debug.apk'}</code>
              <a
                className="chat-reset-btn installer-card-btn"
                href={ANDROID_APK_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Download size={13} />
                <span>{IS_MIRAI_TEAM_BUILD ? 'Download Team APK 5+' : 'Download APK 5+'}</span>
              </a>
            </article>
          </section>

          <section className="installer-perms-bar">
            <div>
              <h3>Permission Gateways ({permCount}/4 Ready)</h3>
              <p>Pre-authorize Microphone, Notifications, Location &amp; Persistent Storage for MIRAI.</p>
            </div>
            <button type="button" className="gateway-grant-all-btn" onClick={handleGrantPerms}>
              <ShieldCheck size={13} />
              <span>Grant Device Permissions</span>
            </button>
          </section>

          <section className="installer-story-card" aria-label="Creator Story and Credits">
            <div className="story-eyebrow">CREATOR STORY &amp; CREDITS</div>
            <h2>Built by Vasu (devwashereXD)</h2>
            <p>
              MIRAI started with a simple frustration: most AI assistants feel like sterile chat boxes stuck in a browser tab—slow, forgetful, and disconnected from the device you actually use.
            </p>
            <p>
              I wanted an AI that felt alive and personal—with a reactive hex-armor core, a natural voice, five switchable personalities right from the orb, and real device awareness across microphone, location, notifications, and system controls.
            </p>
            <p>
              Every detail here—from stripping out generic clutter and optimizing token speed to shipping one-click builds for Windows, Android 5+, PWA, and the web—was built so anyone can run MIRAI anywhere in seconds.
            </p>
            <div className="story-credits-row">
              <span><strong>Concept, Direction &amp; Product:</strong> Vasu (devwashereXD)</span>
              <span><strong>Stack:</strong> React · Vite · FastAPI · NVIDIA NIM · Cloudflare Pages</span>
            </div>
          </section>

          {statusNote && <p className="installer-live-status">{statusNote}</p>}
        </div>
      </main>
    </div>
  );
}

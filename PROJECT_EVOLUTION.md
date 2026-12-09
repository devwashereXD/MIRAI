# Project MIRAI — Complete Evolution Since Birth

A chronological record of how **MIRAI** evolved from its initial prototype (`PROJECT-ULTRON`) into a cross-platform autonomous AI workspace.

---

## 1. Birth (`PROJECT-ULTRON` Prototype)
- **Core Idea:** Build a personal AI assistant that feels alive rather than a generic browser chat box.
- **Initial Stack:** React + Vite frontend (`UI WORK/`) paired with a local Python FastAPI backend (`BACKEND/`), custom canvas orbs, and dark obsidian-glass styling.

## 2. Rebrand to `MIRAI` & Voice Integration
- **Identity:** Renamed from Ultron to **MIRAI** with a female neural voice (`edge-tts` in `BACKEND/mirai_tts.py` + Web Audio / Speech fallback in `UI WORK/src/services/miraiVoice.js`).
- **User Personalization:** Added onboarding name capture so MIRAI addresses the user (`Vasu`) naturally in greetings, chat, and voice mode.
- **Conversation Mode:** Built `MiraiConversationModal.jsx` — full-screen voice-first overlay with live captions, speech-to-text, auto-listen loop, and `Back to Chat` exit.

## 3. Intelligence Core & Bug Fixes (`mirai-nim-moa-v4`)
- **Fixed Irrelevant Replies:** Eliminated un-gated Wikipedia fallback dumps (e.g., returning random articles on `"Help me plan my day"`), routed `Auto` mode to `127.0.0.1:8765/api/agent` first, and added strict keyword/encyclopedic guards.
- **NVIDIA NIM MoA Engine:** Implemented `NvidiaNimGateway` (`astra`, `nano`, `fable`, `ultra`, `critic`) with `BACKEND/mirai_memory.py` (persistent SQLite memory), live Open-Meteo weather, RSS/Hacker News briefings, safe math, hardware telemetry, and consent-gated device actions (`/confirm`).

## 4. 5 Personas, Single Signature Orb & UI Polish
- **5 Persona Modes:** Added `Casual` (default), `Kawaii`, `Sarcastic`, `Logical`, and `Professional` across `miraiPersonas.js`, `mirai_intelligence.py`, and `miraiVoice.js` prosody.
- **Touch-and-Hold Radial Switcher:** Built `OrbPersonaController.jsx` so holding the orb orbits out all 5 personas; hovering and releasing activates a mode, and clicking the active mode resets to `Casual`.
- **UI & Speed:** Replaced generic OS scrollbars with 5px dark-glass scrollbars, standardized the entire website on **`TransformingHexOrb`** (removing `SingularityOrb` and `FieryOrb`), added `.subtle-click-ripple`, `MiraiBootSplash.jsx`, and GPU-composited page transitions.

## 5. Token Optimization, Permissions & Custom App Icon
- **Token Efficiency:** Installed `tiktoken` (`0.14.0`) + `bm25s` (`0.3.17`) into `BACKEND/mirai_token_optimizer.py` and wired pre-flight message compression + `GET /api/tokens`.
- **Proactive Permission Gateways:** Added launch-time permission prompts + `Customize & Security` controls for **Microphone**, **Location**, **Notifications**, **Offline Storage**, and **Accessibility / Device Control**, plus Android runtime permissions + `WebChromeClient` grants in `android/`.
- **App Icon & All-Screen Support:** Set the red hex-orb icon (`mirai-icon.jpg` / Android `ic_launcher.jpg`) and added `env(safe-area-inset-*)` + mobile/tablet/desktop responsive rules.

## 6. Cloud Portfolio, Desktop `.exe`, Android 5+ `.apk` & OpenCode Handoff
- **Cloudflare Pages (`https://mirai-81b.pages.dev/`):** Deployed as Vasu's (`devwashereXD`) permanent cloud backup & portfolio site featuring the live `TransformingHexOrb` Installer Home (`/`), creator story & credits, and live Web App (`/app`).
- **GitHub (`https://github.com/devwashereXD/MIRAI`):** Automated CI pipelines building `MIRAI-Windows.exe` (PyInstaller standalone launcher `mirai_desktop.py`) and `MIRAI-android5-debug.apk` (`minSdk 21`) to GitHub Releases (`v1.0-latest` & `v2.0`).
- **Portable Handoff:** Packaged `Desktop\project MIRAI\` (`AGENTS.md`, `AGENT_HANDOFF.md`, `PROJECT_EVOLUTION.md`, clean codebase, and `dev.mirai\`).

---

## 7. UI Components, React Stack & Open-Source Packages Used

### Frontend (`UI WORK/package.json`)
- **Core:** `react` (`^19.3.1`), `react-dom` (`^19.3.1`), `vite` (`^8.4.0`), `@vitejs/plugin-react` (`^6.3.0`), `oxlint` (`^1.94.0`).
- **Motion & Shaders:** `motion` (`^15.0.1` — `AnimatePresence`, `MotionConfig`, `motion`), `@paper-design/shaders-react` (`^0.0.84` — `MeshGradient` horizon).
- **Icons:** `lucide-react` (`^1.88.0`).
- **Custom & Fetched UI Components (`UI WORK/src/components/`):**
  - `TransformingHexOrb.jsx` (single active signature orb across Website, Installer, and Conversation Mode)
  - `OrbPersonaController.jsx` (touch-and-hold radial 5-persona switcher)
  - `MiraiBootSplash.jsx` (on-theme startup ignition animation)
  - `MiraiConversationModal.jsx` (full-screen voice overlay)
  - `InstallerPage.jsx` (Cloudflare portfolio & 4-target installer landing page)
  - `MotionPrimitives.jsx` (`AuroraText`, `BorderTrail`, `Magnetic`, `DecryptScramble`)
  - `NeuralGraph.jsx` (memory graph modal)
  - `reactbits/` (`BlurText`, `ShinyText`, `SpotlightCard`, `StarBorder`, `BorderGlow`, `ClickSpark` fetched from `reactbits.dev`)

### Backend & Token/Browser Utilities (`BACKEND/requirements.txt`)
- **Server:** `fastapi` (`>=0.115.0`), `uvicorn[standard]` (`>=0.32.0`), `websockets` (`>=13.0`), `httpx` (`>=0.27.0`), `psutil` (`>=6.0.0`), `python-dotenv` (`>=1.0.1`).
- **Voice:** `edge-tts` (`>=7.0.0`).
- **Token Optimization & Context:** `tiktoken` (`openai/tiktoken`, `0.14.0`), `bm25s` (`xhluca/bm25s`, `0.3.17`).
- **Browser Automation & Packaging:** `browser-harness` (`0.1.16`), `pyinstaller` (for `MIRAI-Windows.exe`), `android/` native WebView Gradle project (for `MIRAI-android5-debug.apk`).

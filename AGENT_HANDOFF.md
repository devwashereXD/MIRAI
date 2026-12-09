# MIRAI · Complete AI Agent Handoff & Continuation Guide

Use this file to continue building **MIRAI** in **OpenCode**, **Claude Code**, **Codex**, **Cursor**, or any coding agent with zero context or quality loss.

---

## 1. What MIRAI Is
**MIRAI** is Vasu's (`devwashereXD`) autonomous AI assistant across **Web, PWA, Windows Desktop (`.exe`), and Android 5.0+ (`.apk`)**, backed by a FastAPI + NVIDIA NIM Mixture-of-Agents (MoA) engine and hosted on Cloudflare Pages (`https://mirai-81b.pages.dev/`).

## 2. Folder Layout in This Bundle
- `BACKEND/` — FastAPI v4 server (`127.0.0.1:8765`), NVIDIA NIM gateway (`mirai_nim.py`), intelligence & tools (`mirai_intelligence.py`), `tiktoken` + `bm25s` token optimizer (`mirai_token_optimizer.py`), SQLite memory (`mirai_memory.py`), Edge-TTS female voice (`mirai_tts.py`), standalone `.exe` launcher (`mirai_desktop.py`), and unit tests (`test_mirai_engine.py`).
- `UI WORK/` — React 19 + Vite frontend (`App.jsx`, `InstallerPage.jsx`, `MiraiOrb.jsx` with the three user-selectable orb designs, `OrbPersonaController.jsx`, `MiraiBootSplash.jsx`, `MiraiConversationModal.jsx`, `miraiCloudAgent.js`, `miraiPermissions.js`, `miraiPersonas.js`, `miraiVoice.js`, PWA `manifest.webmanifest` + `sw.js` + `mirai-icon.jpg`).
- `dev.mirai/` — Standalone copy of the **Cloudflare Pages Portfolio & Backup Site** (`install.html`, `InstallerPage.jsx`, `functions/_middleware.js`, `functions/api/agent.js`, `wrangler.toml`, `public/`).
- `android/` — Native Android 5.0+ (`minSdk 21`) WebView wrapper (`AndroidManifest.xml`, `MainActivity.java`, `mipmap-xxxhdpi/ic_launcher.jpg`).
- `installers/` — One-click Windows (`.bat` / `.ps1`) and macOS/Linux (`.sh`) setup scripts.
- `.github/workflows/` — Automated CI for `MIRAI-Windows.exe` (`build-windows-exe.yml`), `MIRAI-android5-debug.apk` (`build-mirai-apk.yml`), and `playwright.yml`.
- Root `src/` and `package.json` — Additional Vite shell and Playwright harness; `playwright.config.js` serves `UI WORK/` at port 5199.

### Verified Continuation State (2026-12-09)
- Read `AGENTS.md`; five persona modes remain available in Settings. Orb hold-to-switch and microphone input have been removed; typed prompts and MIRAI's spoken TTS replies remain.
- The Pages Function and `turnstile.html` are under `UI WORK/`; matching copies are kept in `dev.mirai/`. Android APK CI packages `UI WORK/dist`.
- Backend capabilities default to denied, request bodies are capped at 256 KiB, device actions require permission plus confirmation, and NVIDIA credentials are read only from server environment variables.
- FastAPI accepts loopback clients by default. Set server-side `MIRAI_API_TOKEN` to require a shared bearer token for remote HTTP/WebSocket clients; this is not per-user authentication or a rate limit. Keep public exposure disabled until tenant isolation and durable abuse controls exist.
- Local skill discovery includes project/user Codex roots, Codex plugin skill caches, `.agents/skills`, and Gemini skill roots. The catalog contains metadata only; `skill_lookup` reads a matching `SKILL.md` on demand only when `workspace_read` is enabled. Skill instructions are reference data and cannot grant permissions or add missing integrations.
- This workstation indexed 157 local skill files, including video/motion/image workflows, browser harness, React, spreadsheets, and Obsidian guides. No Weaviate guide or runtime integration is present. See `docs/AUTONOMY_CAPABILITY_MAP.md` for actual capabilities and gaps.
- Backend tests blank NVIDIA credentials by default; tests that exercise model tool calls inject fake keys and mocked responses.
- Fable now selects up to five relevant installed skills for substantial tasks and treats their instructions as untrusted reference material; it does not claim tools that are not connected.
- The conversation screen uses the supplied clips as design references: a CSS/SVG neon loop sits behind the selected orb, and its audio ring responds per bar to MIRAI's measured TTS playback level. Reduced-motion preferences are honored.
- The user can choose Transforming Hex, Singularity, or Fiery Orb in Customize & Security → Orb Design. The choice is stored in local preferences and is used throughout app, conversation, installer, and team-gate views.
- Projects include an optional OpenMausBotV2 companion link. It opens the local app at `127.0.0.1:8799` when running and keeps NVIDIA key entry in the companion's App Settings; MIRAI never copies the key.
- The browser harness now verifies conversation mode at 390×844, the speaking ring, seamless motion animation, reduced-motion behavior, and the OpenMausBot project links across Chromium, Firefox, and WebKit.
- Local Playwright passed the 21-test baseline across Chromium, Firefox, and WebKit; the focused OpenMausBot project-link regression also passed in all three. GitHub Actions on commit `6caffb9` passed browser, Android APK, and Windows EXE workflows. Release assets are refreshed at `v2.0` and `v1.0-latest`.
- See `engineering/TASK_STATE.md` for tested changes, blockers, and exact next steps. This supplied source bundle has no `.git` directory, so its prior local commit history and working-tree baseline are unavailable; the canonical GitHub repository is linked above.

### Latest UI and Deployment Pass (2026-12-10)
- Startup now reports progress from 0 to 100 over roughly six seconds, then offers a first-run guide once per browser profile.
- Settings uses responsive glass cards with backdrop blur; persona changes stay in Settings. The screenshot's unwanted header “Try again” control is absent and covered by a three-browser assertion.
- The OpenMausBot project entry launches its local workspace when installed and running; it gives separate NVIDIA-key setup steps and never shares MIRAI credentials.
- Cloudflare Pages `mirai` was updated from a clean `UI WORK` build with Pages Functions. The live home, app, installer, and manifest routes returned 200. No NVIDIA/Turnstile secret was uploaded; only the no-key greeting path was exercised.
- GitHub now has a workflow that compiles the path-selectable per-user `MIRAI-Setup.exe`. Its build/release must be checked in Actions after the continuation commit is pushed.
- The OpenMausBot setup file on this PC is unsigned. Two approved UI launch attempts returned no installer window; local installation remains unverified and no Windows safety prompt was bypassed.
- Latest local checks: backend 18/18, production and team Vite builds pass, lint exits 0 with warnings, Playwright 29 passed / 4 expected skips, and the 20-cycle Settings stress passed in Chromium. See `docs/TEST_RESULTS.md` for scope and limits.

## 3. Backend API Contract (`127.0.0.1:8765`)
- `GET /health` — Status, `mirai-nim-moa-v4`, `skills_count`, `telemetry`, `nim_ready`.
- `POST /api/agent` & `POST /chat` — Unified reasoning + live tools (weather, news, calc, diagnostics, workspace audit).
- `GET /api/permissions` & `POST /api/permissions` — Process-local capability toggles (all default denied) + `grant_all`.
- `GET /api/tokens` — `tiktoken` + `bm25s` token optimization metrics.
- `GET /api/skills` — Local skill metadata (`id`, name, description, source; no file paths) + permission-gated security audit summary. Full instructions are loaded through the model tool only when workspace-read permission is enabled.
- `POST /tts` — Edge-TTS MP3 synthesis with persona prosody.
- `WS /ws/ultron` — Live progress/status events; not token-by-token response streaming.

## 4. Current Status & Next Steps for Any Continuing Agent
- **Live Sites & Releases:**
  - Cloudflare Portfolio & Installer: `https://mirai-81b.pages.dev/` (Web App at `/app`)
  - GitHub Repo: `https://github.com/devwashereXD/MIRAI`
  - Windows Installer Release: `MIRAI-Setup.exe` (`v1.0-latest`, after its GitHub build completes)
  - Android 5+ `.apk` Release: `MIRAI-android5-debug.apk` (`v1.0-latest` / `v2.0`)
- **Recommended Next Upgrades:**
  1. Set `NVIDIA_API_KEY` only as a backend or Cloudflare Pages server-side secret; also configure Turnstile site/secret keys before cloud inference.
  2. Implement end-to-end token streaming from the backend into `App.jsx`; the current WebSocket emits progress/status events, not token deltas.

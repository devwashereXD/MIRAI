# AGENTS.md — MIRAI Continuation Rules (OpenCode / Codex / Any AI Agent)

Read `AGENT_HANDOFF.md` before making changes.

## Creator & Vision
- Creator: **Vasu** (`devwashereXD`, GitHub: `https://github.com/devwashereXD/MIRAI`)
- Live Cloudflare Portfolio & Backup Site: `https://mirai-81b.pages.dev/` (Web App at `/app`)

## Non-Negotiable UI & Product Rules
1. **Selectable Orb Designs:** Keep `TransformingHexOrb`, `SingularityOrb`, and `FieryOrb` available through the user's Orb Design setting. Default to `TransformingHexOrb`; preserve the selected design across the app and in local preferences.
2. **Classic Orb-First Interface:** Keep the clean obsidian-glass layout (`red`, `blue`, `fusion` themes), custom 5px dark-glass scrollbars, `.subtle-click-ripple`, and GPU-composited transitions. Never expose developer jargon in the primary UI.
3. **5 Persona Modes:** `casual` (default), `kawaii`, `sarcastic`, `logical`, `professional` — selectable only in Customize & Security → Persona Mode; they affect replies and Edge-TTS prosody. The orb has no hold-to-switch gesture.
4. **No Irrelevant Fallbacks:** Never return off-topic Wikipedia articles for greetings, daily planning, or general prompts.
5. **Proactive Permissions:** Never request microphone access or offer speech input. Keep typed prompts and spoken TTS replies. Request Location and Notifications only when needed; gate Accessibility/Device Control behind its explicit permission (`App.jsx` + `miraiPermissions.js` + `android/`).
6. **Responsive All-Screen:** Preserve `env(safe-area-inset-*)` and mobile/tablet/desktop breakpoints in `UI WORK/src/index.css`.

## Commands
- **Backend tests:** `cd BACKEND && .\venv\Scripts\python -m unittest -v test_mirai_engine.py`
- **Backend server:** `cd BACKEND && .\venv\Scripts\uvicorn server:app --host 127.0.0.1 --port 8765`
- **Frontend lint & build:** `cd "UI WORK" && npm run lint && npm run build`
- **Frontend dev:** `cd "UI WORK" && npm run dev`

## Current Security Baseline (2026-12-09)
- Backend capability flags default to **denied**; tests opt in explicitly. Keep workspace, network, telemetry, and device actions behind their matching permission.
- Backend HTTP bodies are capped at 256 KiB. NVIDIA keys are server-side only (`NVIDIA_API_KEY` / `NVIDIA_NIM_API_KEY`); do not restore browser key fields or `X-Nvidia-Key` forwarding.
- Device actions require both `device_control` permission and explicit confirmation. Keep Android WebView native messaging restricted to the appassets origin and main frame.
- FastAPI access is loopback-only by default. `MIRAI_API_TOKEN` enables remote access behind one shared bearer token; it does not provide user identity, tenant isolation, or durable rate limiting. Do not expose the backend publicly until those controls are designed and verified. CORS and Turnstile are not authentication or a durable rate limiter.
- Current findings, checks, deployment prerequisites, and resumable work are tracked in `docs/SECURITY_AUDIT.md`, `docs/TEST_RESULTS.md`, and `engineering/TASK_STATE.md`.

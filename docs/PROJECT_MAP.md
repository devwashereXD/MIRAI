# MIRAI Project Map

**Checked:** 2026-12-09. This workspace is a source bundle without `.git` metadata.

## Main Components

| Area | Location | Role |
|---|---|---|
| React/Vite app | `UI WORK/` | Main web/PWA app, settings, orb, personas, voice, client services |
| Pages edge API | `UI WORK/functions/api/agent.js` | Cloudflare `/api/agent`, NVIDIA calls, Turnstile validation, HN-only live fallback |
| Turnstile page | `UI WORK/public/turnstile.html` | Renders the public Cloudflare widget in an iframe |
| FastAPI backend | `BACKEND/server.py` | Local API, permissions, TTS, device confirmation, WebSocket status |
| Agent runtime | `BACKEND/mirai_intelligence.py` | Task routing, NIM tool loop, allowlisted tools, SQLite memory |
| NVIDIA gateway | `BACKEND/mirai_nim.py` | OpenAI-compatible NVIDIA NIM API client and role model chains |
| Token optimizer | `BACKEND/mirai_token_optimizer.py` | `tiktoken` token stats and BM25 relevant chunk selection |
| Memory | `BACKEND/mirai_memory.py` | SQLite conversations and project memory |
| Android wrapper | `android/app/` | WebView assets, location/notification runtime permissions; no microphone access |
| Backup Pages copy | `dev.mirai/` | Copy of Pages routes and public files; not the frontend build source for Android CI |
| Root harness | `tests/`, `playwright.config.js` | Playwright smoke tests against `UI WORK/` at port 5199 |
| CI | `.github/workflows/` | Playwright, Windows executable, Android APK workflows |

Root `src/` and `package.json` are a second Vite shell used by the repository's browser harness setup. The Android workflow builds `UI WORK`, then copies `UI WORK/dist` into Android assets.

## Key Configuration

- Backend secret placeholders: `BACKEND/.env.example`; copy to `BACKEND/.env` only for local development.
- UI build placeholders: `UI WORK/.env.example`; Turnstile site key is public build configuration, never a secret.
- Cloudflare Pages config: `UI WORK/wrangler.toml` and `dev.mirai/wrangler.toml`.
- User interface rules: `AGENTS.md`.
- Current resume state: `engineering/TASK_STATE.md`.

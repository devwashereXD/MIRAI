# OpenCode Changes Log — who changed what, and why

**Author:** OpenCode (Muse Ember 1.1), coordinator/builder in this repo.
Rule followed: extend existing stacks, never rebuild; verify by tests/builds; no secrets in code or commits.

## What you asked → what I changed → why

### 1. Riya mic gate stuck OFF after reload
- Changed `UI WORK/src/App.jsx`: backend permissions also refresh on mount (before: only when Settings opened).
- Why: Riya mic reads `voice_audio` from that state; reload left it stale-OFF.

### 2. Hide developer UI (beginner-friendly)
- `BACKEND/mirai_intelligence.py`: morning brief printed raw memory dicts → plain "You mentioned recently: ..." sentences.
- `BACKEND/ultron_features.py`, `server.py`, `mirai_intelligence.py`: 40+ error strings with raw keys (`TELEGRAM_BOT_TOKEN`, `screen_vision permission disabled`) → plain sentences ("Screen vision is turned off — allow it in Settings, then Permissions").
- `App.jsx`: removed visible `LOW` effort badge; backend-URL placeholder reworded as Advanced hint.
- `WorkspaceHub.jsx`: telemetry/pilot jargon → plain words; "Channels & Connectors" → "Connections"; "Not configured" → "Not connected yet"; wake-word text → plain; "Window Control Pilot (UIA)" → "Window Helper".
- `ConnectorsPanel.jsx`, `MemoryRoutines.jsx`: plain copy. Tests updated to assert friendly copy and no raw keys.

### 3. Riya voice gaps
- `MicButton.jsx`: interim live transcription + mic level meter feeding the ring animation.
- `MiraiConversationModal.jsx`: listening phase, live transcript line, tap-orb/Stop & talk interrupt (verified live), always-visible mic button + status (off/ready/blocked/unsupported).
- `index.css`: centered mic button; pinned convo input flex (form overlapped mic row).
- Honest limit: real speech capture unexercised (test browser has no mic).

### 4. Your env (3 keys) + Gemini voice (Edge default) + model switcher
- Merged Gemini/NVIDIA/OpenRouter keys into `BACKEND/.env` (gitignored, never printed). Desktop copy deleted on your confirmation.
- `BACKEND/mirai_tts.py`: Gemini TTS opt-in (`x-goog-api-key` header, PCM→WAV); Edge stays default + fallback. Verified live both.
- `BACKEND/mirai_nim.py`: gateway manual provider routing (NVIDIA/OpenRouter/Gemini, server-side keys); Auto unchanged.
- `BACKEND/server.py`: `/api/nim/models` automatic discovery (NVIDIA live, OpenRouter verified-$0, Gemini list, 10-min cache); `/tts` provider param; `/api/nim/model` provider field; health reports keys + TTS default.
- `BACKEND/db_schema.py`: OpenRouter provider registered with env toggles.
- Frontend `App.jsx`: data-driven provider pills + grouped models with Free tags; Voice chips (Edge default / Gemini). `miraiVoice.js` passes provider. `InstallerPage.jsx`: env-driven download links (`VITE_MIRAI_*_URL`) with current URLs as fallbacks.

### 5. Playwright Riya-phase failures
- `tests/mirai.spec.js`: accepts `speaking|idle`. Why: test predated auto-greeting; feature intended, test stale.

### 6. Codex's pass ("positive, see")
- Reviewed diff-by-diff, verified (backend 34/34, build OK, its 2 new Playwright tests pass), committed `0d71968`. Fixed one regression: Hub tab label restored to "Overview". Root legacy `src/` deletion was Codex's edit; verified + committed (one `git revert` undoes it).

### 7. Coordination / ops
- Board updates (`engineering/MULTI_AGENT_PLAN.md`): roster, relay to Kilo, secret scan (clean). Killed Antigravity stub process. Cloudflare deploys on your yes. Stress: backend 1600 req/0 err, in-app 600/0.

## Deliberately NOT changed
- `MainActivity.java`, `mirai_memory.db` schema, permission semantics (only error words), auth middleware. No duplicate stacks. Live redeploy of latest commits + Play Store rebuild pending your go.

## Known honesty items
- Backend STT doesn't exist yet (browser-only) — Phase 3. OpenRouter free list includes music models — Phase 1 tagging excludes. NVIDIA "free" = key-accessible allowlist (no upstream pricing field).

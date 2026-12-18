# Ultron → MIRAI feature map

Source: OpenUltron (`OpenUltron-buildable.zip`, RE in `Desktop/REVERSE_ENGINEERING.md`).
Status key: **done** = in MIRAI now · **partial** = subset shipped · **deferred** = needs backend/deps · **blocked** = conflicts with MIRAI rules (AGENTS.md: no mic, server-side keys only, loopback default).

## Backend / engine
| Ultron feature | MIRAI status |
|---|---|
| Approval-gated tool brain (confirm pattern) | partial — device confirmations exist; instant lock gated |
| Secret redaction on tool results (`ultron_safety.redact`) | done — ported in `ultron_features.redact`, applied to tool results |
| Instant regex commands (time/volume/lock/…) | partial — time, lock, morning brief shipped; volume/brightness deferred (needs pycaw/WMI deps) |
| Telegram channel | done (env-gated) — `telegram_poll`, allowlist, disabled without token |
| App tracker (foreground sampler) | done — `AppTracker` + gated `/api/activity` + System Pulse UI |
| Morning brief / reminders / calendar | partial — morning brief instant + reminders CRUD + scheduled-jobs scheduler shipped; calendar deferred |
| Memory list/store/forget, commitments, routines/focus, save-workflow skills, effort/Lite | done — `/api/memory`, `/api/reminders`, `/api/jobs` (+30s scheduler loop), `/api/focus/*`, `/api/skills/learn`, effort→brain + lite→astra/backup_free mapping; backend 30/30 tests |
| Pilot mode (UIA control) | deferred — needs Ultron `desktop_control.py` port + permission design |
| Browser control (Playwright profile) | partial — harness exists for tests; runtime browser tool deferred |
| Vision (local screen read) | partial — capture endpoint + panel shipped; describe-via-vision-model deferred |
| Wake word + STT + voice-id | blocked — MIRAI no-mic rule; also needs `voice` extras (torch) out of low-RAM scope |
| Edge-TTS voice | done — MIRAI already ships Edge-TTS (`mirai_tts.py`, 7.4.2) |
| OmniRoute brain routing | blocked-in-practice — MIRAI uses NIM directly; OmniRoute proxy not present |
| Owner lock / phone link | done-equivalent — `MIRAI_API_TOKEN` loopback/bearer gate |
| Bug bounty scope-leash | deferred — niche recon tooling, no MIRAI need yet |
| Self-dev loop | blocked — protected-file model conflicts; never auto-push rule retained |
| Rust memory backends (6) | deferred — no cargo on this PC; MIRAI keeps SQLite memory |
| Agents/tools/channels registries (24/60/30 upstream) | partial — MIRAI has its own tool schemas + skills discovery; upstream registries not adopted |

## UI / HUD
| Ultron UI | MIRAI status |
|---|---|
| Orb HUD (click shatter, effort animation) | done-equivalent — 3 selectable orbs, TTS-level ring bars, phase speed |
| SystemPulse | done — MIRAI glass card (backend/skills/engine/activity) |
| ApprovalBell | done — header bell, pending badge, jump-to-message |
| CommandPalette (Ctrl+K) | done — glass palette, instant commands wired |
| VisionMode | partial — capture panel shipped; model description deferred |
| UltronTour / SetupScreen | done-equivalent — WelcomeTour + onboarding name flow |
| InferenceSourceSetup | blocked — MIRAI forbids browser key fields (server-side only) |
| OptInModal (analytics) | not adopted — MIRAI has permission prompts; PostHog stubbed off upstream too |
| CostComparison / EnergyDashboard / TraceDebugger | deferred — MIRAI has token stats endpoint; UI panels not ported |
| MicButton / wake UI | blocked — no-mic rule |

## Layout rule for transfers
Sidebar = navigation + live cards (Pulse, Vision). Header = mode, approvals, palette, settings. Stage = orb hero/chat. Every ported feature lands as a MIRAI-glass component in those slots; no Ultron branding or HUD chrome carries over.

## 2026-12-18 update — mic rule revoked by user, full remaining set

- Mic modes: No-Mic default retained; Mic-On unlocks push-to-talk (browser) + wake-word service (openWakeWord/sounddevice, `voice_audio`-gated, off unless started). Voice-id enrollment still deferred.
- Pilot: UIA foreground control list + numbered click (`/api/pilot/*`, device_control-gated).
- Browser runtime: page text fetch via UI WORK Playwright runner (`/api/browser/fetch`, browser_automation-gated).
- Channels/connectors: registry with honest states (`/api/channels`), IMAP unread check, ICS calendar parsing; Spotify/Gmail need user OAuth/creds.
- Agents: builtin templates + custom agents stored in memory (`/api/agents`, `/api/skills/learn`).
- Dashboard stats: `/api/stats/overview` (tokens, tasks, jobs, reminders, focus; telemetry-gated).
- Desktop companion overlay: tkinter always-on-top orb (`/api/companion/start`, device-gated, env-opt-in).
- Still deferred: Rust memory (no cargo; MIRAI SQLite kept), self-dev loop (conflicts approval model), bugbounty (niche), wake-word model fine-tuning and voice-id enrollment.

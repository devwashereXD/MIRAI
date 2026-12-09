# Task State

**Date:** 2026-12-09 (Asia/Kolkata)
**Objective:** Continue the pasted MIRAI 2.0 engineering directive and the creator's autonomous agent hub direction.
**Status:** In progress. Local skill indexing, permission-gated skill instructions, the reference-led conversation refresh, and user-selectable orb designs are implemented. Full workflow integrations, hosting identity, and mobile/device verification remain open.

## Repository Safety

- The supplied source bundle had no `.git` directory. Its prior local commit history and working-tree baseline cannot be recovered; this update is being prepared from a fresh shallow clone of canonical `main`.
- A pre-change snapshot is retained outside the repository; no secret archive was included.
- Do not inspect `secrets_backup.zip`; it is ignored by `.gitignore`.

## Completed

- Server-only NVIDIA keys; current model chain IDs; no tool-call fallback to plain completion.
- FastAPI request body cap, per-field limits, denied-by-default permissions, gated local tools/telemetry/search, and device permission + confirmation.
- Network gate: loopback-only unless server-side `MIRAI_API_TOKEN` is configured; remote HTTP/WebSocket access then requires the shared bearer token.
- Increased device confirmation entropy to 256 random bits.
- Pages Turnstile Siteverify checks; frontend key migration cleanup; no irrelevant browser offline reply.
- Android native messaging remains restricted to the appassets origin and main frame; external top-level links are HTTPS-only and cleartext is disabled. Microphone speech capture is removed.
- Added project/docs/engineering continuation files and corrected stale Playbook claims.
- Installed dependencies: Node root and `UI WORK` npm installs; backend virtualenv; isolated scanner CLIs in Temp.
- Expanded local skill discovery to project/user Codex, Codex plugin cache, `.agents`, and Gemini skill roots. This workstation currently indexes 157 skill files; IDs and descriptions are public metadata, while local file paths remain server-side.
- Added ranked skill lookup and on-demand `SKILL.md` loading behind `workspace_read`, with instruction-size limits and redaction for known provider/bearer key assignments. System guidance treats skill contents as untrusted reference text, not permissions or executable integrations.
- Updated conversation mode using the two supplied MP4 references: seamless theme-colored SVG trails run behind the selected orb, and a dotted ring follows conversation phase and measured MIRAI TTS level. Reduced-motion preference disables the animation. No reference MP4 was copied into the app bundle.
- Kept all three authored orb components and added a persistent user selector in Customize & Security. The default remains Transforming Hex; Singularity and Fiery selections apply across chat, voice conversation, installer, and team gate.
- Wired the conversation ring to MIRAI's existing TTS audio-level signal and fixed the audio analyser startup race.
- Removed microphone input from the web and Android app, including capture prompts, Android speech-recognition bridge, and manifest permission. Typed prompts and TTS output remain; conversation ring bars now follow measured TTS amplitude individually.
- Removed orb hold-to-change-persona behavior. All five persona choices remain in Customize & Security → Persona Mode.
- Added an optional OpenMausBotV2 project entry with local-app and GitHub links plus NVIDIA NIM setup guidance. NVIDIA credentials remain in OpenMausBot's own App Settings; MIRAI does not copy them or configure Box/Composio.
- Added agent guidance to select up to five relevant skills for substantial tasks, while distinguishing skill references from available tools and permissions.
- Hardened test isolation so backend unit tests blank real NIM credentials by default; tests with fake model calls opt in explicitly.
- Added [AUTONOMY_CAPABILITY_MAP.md](../docs/AUTONOMY_CAPABILITY_MAP.md), which maps the supplied repository shortlist and requested Obsidian, Weaviate, media, browser, conversation, hosting, and device-control gaps without describing unconnected skill guides as tools.

## Verified Checks

- Backend unittest: 18 passed in 0.868 s, including new skill discovery/permission/redaction coverage. Final test setup does not send prompts to live NIM.
- Skill catalog smoke check: 157 files found; topic matching returned local video, motion, image, browser, React, spreadsheet, and Obsidian guides. No Weaviate guide was installed.
- Windows installer completed; `MIRAI.lnk` points to the project launcher, and both local services returned HTTP 200. The launcher preview now binds to `127.0.0.1`.
- Playwright: the 21-test baseline passed across Chromium, Firefox, and WebKit. The OpenMausBot project-link regression passed separately in Chromium, Firefox, and WebKit (3/3).
- Vite build: passed with 2,758 modules; frontend lint exits 0 with existing React hooks/ref warnings.
- OpenMausBotV2 Windows x64 package build: succeeded for version 0.1.15. Its automated suite reported 188 passed / 45 skipped and 8 Electron security tests passed. This build is unsigned; live NIM auth was not tested because no key was supplied to the companion.
- OpenMausBotV2's included local CUA mouse driver is macOS-only. Windows users can use its NVIDIA chat provider, but this build does not control the local Windows mouse; cloud computer features are not configured.
- GitHub Actions on `6caffb9`: Playwright, Android APK, and Windows EXE jobs all succeeded. The `v2.0` APK and `v1.0-latest` Windows EXE release assets were refreshed.
- Gitleaks filtered scan: 0 findings; Trivy: 0 npm CVEs, 0 misconfigurations, 0 secrets, 24 low license notices.
- Earlier profession UI exercise: 30 sample prompts rendered with mocked local NIM replies; 1,000 local `/health` requests at 40-way concurrency had 0 failures (p95 55.4 ms).
- Semgrep and ZAP scans blocked by local tool startup/engine errors; Android SDK/build/device absent; live NIM authentication remains unverified.

## Exact Resume Instructions

1. Read `AGENTS.md`, `AGENT_HANDOFF.md`, `docs/SECURITY_AUDIT.md`, `docs/TEST_RESULTS.md`, and this file.
2. For future Git work, start from a full clone of the canonical repository; the supplied source bundle does not preserve local history.
3. Close P1 security items before public use: implement per-user FastAPI identity/endpoint authorization and tenant isolation; add durable Cloudflare rate limiting and spend limits. The current shared backend token is only a network gate.
4. Configure a test NVIDIA key and Turnstile secrets in a non-production environment; validate real NIM auth/model/tool support.
5. Install Android SDK/Gradle, build APK, run Android Lint, then verify location/notification prompts and TTS playback on an emulator and physical device; microphone capture is intentionally absent.
6. Add and verify real adapters for Obsidian, media workflows, and browser automation; skill instructions alone do not connect these tools.
7. Decide whether vector memory is needed before adding Weaviate; design namespace, retention, encryption, deletion, and offline behavior first.
8. Rerun Semgrep in supported Linux/CI and ZAP passive scan after updating compatible tools.
9. GitHub CI is verified for commit `6caffb9`; Cloudflare production deployment remains unverified and was not performed.

# Test Results

**Run:** 2026-12-09, local Windows workspace. The separately requested checks are grouped below.

## Backend

- **PASSED:** `cd BACKEND; .\venv\Scripts\python.exe -m unittest -v test_mirai_engine.py` — 18 tests passed in 0.868 s. Includes skill catalog discovery, permission denial, API-key redaction, loopback/bearer checks, CORS allowlists, 256 KiB request cap, client NVIDIA header rejection, device confirmation, SQLite persistence, and mocked NIM tool loops.
- **PASSED:** Skill discovery indexed 157 local `SKILL.md` files. Topic lookup matched video editing, motion graphics, image generation, browser harness, React, spreadsheets, and Obsidian. No Weaviate skill was found. Catalog responses omit filesystem paths; full instructions require `workspace_read`.
- **PASSED (local lookup stress):** 3,000 topic searches against the 157-entry catalog completed in 5.628 s (1.876 ms average, max 12 results); no exceptions. This exercises local skill ranking only, not model inference or media tools.
- **PASSED:** Backend test setup replaces locally configured NIM credentials with blank values; mocked tool-loop tests use fake credentials. The final suite run did not send prompts to live NIM.
- **PASSED:** `python -m pip check` — no broken requirements.
- **Warning:** Starlette emits a deprecation warning for `httpx` use in `TestClient`; tests still pass.
- **NOT VERIFIED:** Live NIM auth/response, real external tool results, network deployment, or account rate limits. Unit tests do not use live credentials.

## Frontend

- **PASSED:** `npm test -- --reporter=line` from root — all 18 Playwright tests passed across Chromium, Firefox, and WebKit (50.1 s), including mobile conversation motion, reduced-motion, live TTS-level ring response, and switching/persisting all three orb designs.
- **PASSED:** `npm run build` in `UI WORK/` — Vite 8.4.1 transformed 2,758 modules and produced the production bundle.
- **PASSED WITH WARNINGS:** `npm run lint` in `UI WORK/` exits 0. It reports existing React hooks/ref warnings, including the existing FieryOrb hook dependency warning; no new warning was introduced by the orb selector or conversation-level response.
- **PASSED (local UI harness):** 30 profession-specific sample prompts rendered through the installed app with locally stubbed NIM responses; third-party asset requests were blocked. No prompt was sent to a live model.
- **PASSED (loopback load):** 1,000 `/health` requests at 40 concurrent workers completed with 0 failures in 823 ms; p95 was 55.4 ms. This is a local endpoint check, not production or model-throughput performance.
- **PASSED:** root and UI `npm ci` reported 0 npm audit vulnerabilities each.

## Security Scans

- **PASSED:** Gitleaks 8.30.1 scan of the prepared source tree (`--no-git`) — 0 findings; Git history was not scanned.
- **PASSED:** Trivy 0.77.0 scan of the same source tree — 0 npm vulnerabilities, 0 misconfigurations, 0 secrets, and 24 low license notices. No Python lockfile was present.
- **BLOCKED:** Semgrep 1.188.0 fails with `semgrep-core rule validation failed` for both registry and local rules on this Windows host.
- **BLOCKED:** ZAP 2.17.1 local passive scan; daemon startup failed with a Network add-on `localServers` null exception before issuing requests to the app.
- **PASSED:** Source syntax is covered by backend tests and Vite build. No complete SAST/DAST claim is made.

## Android

- **PASSED (GitHub Actions, commit `6caffb9`):** Android 5+ debug APK packaging succeeded and refreshed the `v2.0` release asset. Windows EXE packaging and the browser harness also passed for this commit.
- **NOT VERIFIED:** Local Android Lint, emulator/device permissions, microphone capture/transcription, location, notifications, or crash behavior. No Android SDK variables, `adb`, or `gradle` command is installed. Android Java bridge changes were code-reviewed only.

## Production / Deployment

- **NOT VERIFIED:** Docker image build/runtime. The Dockerfile passed the static Trivy configuration scan, but Docker is not installed on this PC.
- **PASSED (GitHub Actions, commit `6caffb9`):** Playwright, Android APK, and Windows EXE workflows all succeeded. The Android release asset and Windows executable were refreshed.
- **NOT VERIFIED:** Cloudflare Pages deployment, `turnstile.html` public key configuration, backend secrets, health endpoint, live NIM, spend controls, or production logs. No deployment was performed.
- **NOT VERIFIED:** The original source bundle's prior Git history; it was supplied without `.git` metadata.

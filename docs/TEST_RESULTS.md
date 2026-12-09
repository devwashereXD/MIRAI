# Test Results

**Run:** 2026-12-09, local Windows workspace. The separately requested checks are grouped below.

## Backend

- **PASSED:** `cd BACKEND; .\venv\Scripts\python.exe -m unittest -v test_mirai_engine.py` — 17 tests passed in 0.904 s, including loopback default/remote bearer checks, local UI/Playwright CORS allowlist checks, default-deny tool checks, 256 KiB body rejection, client NVIDIA header ignored, high-entropy device confirmation, SQLite persistence, and mocked NIM tool loops.
- **PASSED:** `python -m pip check` — no broken requirements.
- **Warning:** Starlette emits a deprecation warning for `httpx` use in `TestClient`; tests still pass.
- **NOT VERIFIED:** Live NIM auth/response, real external tool results, network deployment, or account rate limits; no NVIDIA credentials present.

## Frontend

- **PASSED:** `npm run build` in `UI WORK/` — Vite 8.4.1, 2,752 modules transformed, production output generated.
- **PASSED WITH WARNINGS:** `npm run lint` in `UI WORK/` exits 0. Oxlint reports React hooks/ref warnings in existing component code and two `App.jsx` effects; no automatic lint failure.
- **PASSED:** `npm test -- --headed --workers=1` from root — all 12 Playwright smoke tests passed across Chromium, Firefox, and WebKit (35.3 s). The final serial run avoided timeouts seen during a three-worker headed run.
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

- **NOT VERIFIED:** Gradle/APK build, Android Lint, emulator, device permissions, microphone capture/transcription, location, notifications, or crash behavior. No Android SDK variables, `adb`, or `gradle` command is installed. Android Java bridge changes were code-reviewed only.

## Production / Deployment

- **NOT VERIFIED:** Docker image build/runtime. The Dockerfile passed the static Trivy configuration scan, but Docker is not installed on this PC.
- **NOT VERIFIED:** Cloudflare Pages deployment, `turnstile.html` public key configuration, backend secrets, health endpoint, live NIM, spend controls, or production logs. No deployment was performed.
- **NOT VERIFIED:** The original source bundle's prior Git history; it was supplied without `.git` metadata.

# Next Actions

1. **User identity and isolation:** replace the optional shared FastAPI bearer gate with authenticated caller identity; authorize every control/agent/tool endpoint; bind thread IDs and SQLite memory to that identity. Keep backend loopback-only for normal use until complete.
2. **Abuse controls:** configure Cloudflare rate limiting/bot rules and NVIDIA spend alerts; add durable per-user budgets and request logging with secret redaction.
3. **NIM verification:** in staging set `NVIDIA_API_KEY`, `TURNSTILE_SECRET_KEY`, allowed hostname and site key. Verify model support, auth, function calls, latency, usage metadata, error paths; record actual results.
4. **Android:** install SDK 34 / Gradle, run APK build and Android Lint, then test mic permission, capture, stop, transcript edit, submit, TTS and interruptions on emulator/device.
5. **Static/dynamic scans:** run Semgrep on Linux/CI; diagnose ZAP add-on startup, then passive scan `127.0.0.1` only. Add a pinned Python lockfile and rerun Trivy/pip audit.
6. **Feature verification:** expand Playwright beyond boot smoke tests to settings, permission states, message submission, errors, mobile viewport and voice UI; test file processing if retained.
7. **CI and sync:** after entering canonical Git checkout, compare files, add security workflows/Dependabot only after rules are tuned, then review diff before any push/deploy.

# Known Issues

## P1 / High

- FastAPI is loopback-only by default; Docker binds `0.0.0.0` but remote access requires server-side `MIRAI_API_TOKEN`. The token is shared and grants access to global controls, so user identity, tenant isolation, and endpoint roles remain missing; do not expose publicly.
- Cloudflare NIM endpoint has no durable rate limit or authenticated user budget; Turnstile alone does not prevent spend abuse.
- SQLite memory is not authenticated/tenant-scoped; unsafe for multi-user public hosting.

## P2 / Medium

- Semgrep 1.188.0 engine fails rule validation on this Windows host.
- ZAP 2.17.1 daemon startup fails in its Network add-on before its API becomes available.
- Python dependency ranges are not locked; Trivy could not produce an installed Python CVE inventory.
- Android build, Lint, emulator/device permission flow and real speech capture are unverified due missing SDK/Gradle/ADB.
- Cloudflare Turnstile allowlists currently cover known hostnames/origins only; custom domains need coordinated config changes.
- WebSocket reports progress/status, not token streaming. Cloudflare agent does not use the local full tool registry.
- No full Android Accessibility Service, general browser automation or file upload route was found.
- Oxlint passes but reports React hook/ref warnings; no lint baseline exists to classify old vs new.

## P3 / Informational

- No `.git` metadata or remote in this bundle; history scanning, branch checkpointing, GitHub synchronization and CodeQL setup are unavailable here.
- `Starlette` emits an `httpx` deprecation warning for the current test client.

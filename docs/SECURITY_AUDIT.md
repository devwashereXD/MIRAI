# MIRAI Security Audit

**Review date:** 2026-12-09. Scope: local source bundle, unit tests, filtered source scans, and local UI. No third-party target or production attack was performed. No Claude audit was used.

## Findings

### High — FastAPI has only a shared network gate, without user identity or tenant isolation

- **Affected:** `BACKEND/server.py` routes including `POST /api/permissions`, `/confirm`, `/brain/switch`, `/kill-switch`, `/api/device`, `/api/agent`; `BACKEND/Dockerfile` listens on `0.0.0.0`.
- **Reproduction:** With no `MIRAI_API_TOKEN`, a non-loopback client is denied. With the server token configured, a remote client without a matching bearer is denied; a matching bearer can call process-wide control endpoints such as `/api/permissions`.
- **Impact:** The default loopback gate prevents ordinary remote network access. A shared bearer does not distinguish callers: anyone who obtains it can change global permissions and access data/actions allowed by those permissions. A reachable shared-token backend is not safe for public or multi-user use.
- **Root cause:** The middleware supplies a network boundary and optional shared secret, but there is no authenticated principal, endpoint role policy, or tenant ownership model. CORS does not stop raw HTTP clients.
- **Remediation:** Keep the backend loopback-only unless remote access is specifically needed and securely provisioned. Before public/multi-user hosting, add per-user identity and endpoint authorization, bind thread IDs and SQLite memory to the principal, and add durable rate limits. Never put a long-lived shared token in static JS.
- **Verification:** `test_backend_network_gate_and_optional_bearer_token` covers loopback default, remote denial, token-required denial, and matching bearer access. Per-user authorization and tenant isolation remain open.

### High — Cloudflare NIM spend has no durable rate limit

- **Affected:** `UI WORK/functions/api/agent.js` and the duplicated `dev.mirai/functions/api/agent.js`.
- **Reproduction:** A client can repeatedly submit valid Turnstile challenges and call the public `/api/agent` endpoint. CORS restricts browser reads but does not prevent direct clients or repeated challenge solving.
- **Impact:** If Cloudflare secrets are configured, abusive calls can consume NVIDIA credits and service capacity.
- **Root cause:** Turnstile proves a challenge token once; there is no server-side per-IP/account quota, durable throttle, or authenticated user budget.
- **Remediation:** Configure Cloudflare rate limiting/bot controls and add server-side request budgets before enabling a production NIM key. Monitor and set NVIDIA spend limits in the account.
- **Verification:** Function fails closed when the Turnstile secret/token is missing or invalid. Rate limiting was not deployed or verified.

### High — Shared backend memory has no authenticated user boundary

- **Affected:** `BACKEND/mirai_memory.py`, `MiraiStateStore`, `/api/agent` request `thread_id`.
- **Reproduction:** A reachable backend accepts caller-supplied thread IDs and has no identity/session authorization tying an ID to a user.
- **Impact:** A caller that can guess/reuse a thread ID may read or append conversation/project memory. Public multi-user hosting risks cross-user leakage and memory poisoning.
- **Remediation:** Do not host this backend for multiple users. Add authenticated ownership checks and tenant-scoped storage, and bind thread IDs to the authenticated principal.
- **Verification:** SQLite persistence test passes for one local store; tenant isolation is NOT VERIFIED and no auth exists.

### Medium — Prompt injection defenses are advisory, not a hard sandbox

- **Affected:** NIM system prompt and tool loop in `BACKEND/mirai_intelligence.py`.
- **Reproduction:** Supply malicious instructions in user-provided/retrieved content asking the model to misuse an available tool. The system prompt tells the model to treat retrieved text as untrusted, but the runtime does not isolate all content or prove model compliance.
- **Impact:** Model can be manipulated to request allowed reads/searches or produce misleading output. Current device actions still require an explicit confirmation token and permission.
- **Remediation:** Keep tools narrow, validate every argument/permission in code, require explicit approval for consequential actions, and add adversarial tool-call regression tests for indirect prompt injection.
- **Verification:** Tool calls are allowlisted, JSON arguments are bounded, duplicate calls are blocked, and total calls are capped at 16. Broader injection testing is incomplete.

### Medium — Pages hostname allowlist and widget parent list are fixed to known hosts

- **Affected:** `UI WORK/functions/api/agent.js`, `UI WORK/public/turnstile.html`.
- **Impact:** Custom production domains may fail Turnstile validation or fail to render the challenge unless the server hostname env and parent-origin list are updated together.
- **Remediation:** Add each verified production domain to Turnstile settings, `TURNSTILE_ALLOWED_HOSTNAMES`, and the widget parent-origin allowlist; add an integration check.
- **Verification:** Default `mirai-81b.pages.dev`, appassets, localhost dev are represented in current code; custom domains were not tested.

## Fixes Made in This Session

- Removed browser-supplied NVIDIA key handling and sanitized legacy localStorage `cloudKey` values.
- Updated NIM model IDs against NVIDIA's current API reference; tool-call incompatibility no longer retries as plain completion.
- Added a 256 KiB ASGI request body cap, per-field Pydantic limits, denied-by-default permissions, and permission checks at tool dispatch and direct telemetry/search routes.
- Required device permission plus confirmation and retained kill-switch checks.
- Replaced 48-bit device-confirmation tokens with cryptographically random 256-bit tokens.
- Added Cloudflare server-side Turnstile Siteverify validation for cloud NIM requests, action/hostname checks, body/prompt limits, timeouts and safe errors.
- Added explicit loopback CORS origins for the installed preview (`5173`) and Playwright harness (`5199`); regression test verifies those origins and rejects an untrusted origin.
- Replaced Android's all-frame `addJavascriptInterface` bridge with origin- and main-frame-restricted WebMessageListener. External top-level navigation and WebView resource grants are constrained; cleartext traffic is disabled.
- Added `.gitignore` exclusion for `secrets_backup.zip` without opening the archive.
- Hardened `BACKEND/Dockerfile`: copy the modules needed at runtime, run as UID 10001, and check `/health` with a container health check.

## Bug-Hunting Lessons and Exercises

1. **Follow the trust boundary, not the UI.** Researcher clue: a settings screen may ask permission, but each backend tool must check it too. Reproduce by disabling `workspace_read` and calling a tool directly. Fix in `_dispatch_nim_tool`; regression: `test_sensitive_tools_respect_default_denials`.
2. **Count bytes before parsing.** Researcher clue: character limits on one JSON field do not constrain unrelated fields or a huge request body. Reproduce with a request larger than 256 KiB. Fix at ASGI receive boundary; regression: `test_request_body_byte_limit_rejects_large_json`.
3. **A header from a client is not a secret store.** Researcher clue: browser key settings often end up in localStorage, APK assets, and logs. Reproduce by sending `X-Nvidia-Key`; backend test proves it is ignored. Fix: only server environment variables carry provider secrets.
4. **CORS is not authorization.** Researcher clue: CORS affects browser response access, not direct HTTP clients. Reproduce with a command-line client against a reachable API. The backend network gate blocks remote clients by default and can require a shared bearer, but per-user authentication/authorization remains open.
5. **Native bridges widen impact.** Android documents that `addJavascriptInterface` objects are available to all frames. Reproduce by loading a page with an iframe and checking for the bridge. Fix: use `WebViewCompat.addWebMessageListener` with strict origin and main-frame validation.

## Scanner / Scope Limits

- Gitleaks scanned the prepared source tree with `--no-git`: 0 findings. Git history was not scanned.
- Trivy scanned the same prepared source tree: 0 npm vulnerabilities, 0 misconfigurations, 0 secrets, and 24 low license notices. Python requirements were not pinned into a lockfile.
- Semgrep 1.188.0 failed rule validation on Windows for both public and local rules.
- ZAP 2.17.1 passive scan did not start; daemon logged a Network add-on startup exception. Dynamic testing remains NOT VERIFIED.
- No production testing, live NIM request, Android build/device test, or GitHub history scan was performed.

## Primary Documentation Checked

- NVIDIA endpoint/model reference: [NVIDIA NIM LLM API reference](https://docs.api.nvidia.com/nim/reference/llm-apis).
- Turnstile verification: [Cloudflare server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).
- Android bridge scope: [AndroidX WebViewCompat reference](https://developer.android.com/reference/androidx/webkit/WebViewCompat) and [WebView `addJavascriptInterface` security note](https://developer.android.com/reference/android/webkit/WebView).

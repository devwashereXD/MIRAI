# API Reference

FastAPI accepts loopback clients by default (documented at `127.0.0.1:8765`). When server-side `MIRAI_API_TOKEN` is set, HTTP and WebSocket clients must present the shared bearer token; without it, non-loopback clients are denied. This is a network access gate, not per-user identity, tenant authorization, or rate limiting. Do not expose the service publicly. HTTP bodies are capped at 256 KiB. Browser CORS is an origin policy, not authentication.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Service/NIM status; telemetry omitted (`null`) when telemetry permission is denied |
| GET | `/api/skills` | Tool catalog; workspace audit summary is permission-gated |
| GET | `/api/tokens` | Token optimizer statistics |
| GET | `/api/nim/models` | Configured model chains; optional live model listing when a server key exists |
| GET | `/api/prompt` | Active system prompt diagnostic endpoint; sensitive prompt details are exposed to local callers |
| GET | `/api/permissions` | Current process-local permission flags and kill-switch state |
| POST | `/api/permissions` | Updates process-wide permission flags or grants all; protected only by the network access gate |
| POST | `/api/agent`, `/chat` | Main request: prompt/message, user, bounded history, memory snippets, brain/persona/thread ID |
| GET | `/api/search?q=...` | Greeting, telemetry or permission-gated search response |
| POST | `/api/device` | Telemetry or allowlisted device action; action requires permission and confirmation token |
| POST | `/confirm` | Resolves pending device action using a short-lived, high-entropy in-memory token; also protected by the network access gate |
| POST | `/brain/switch` | Changes active reasoning mode |
| POST | `/kill-switch` | Toggles local tool/action pause |
| POST | `/tts` | Returns `audio/mpeg`; text limited to 20,000 characters |
| WS | `/ws/ultron` | Progress/status messages; checks Origin against local allowlist when supplied |

NIM secrets are read only from server variables `NVIDIA_API_KEY` or `NVIDIA_NIM_API_KEY`; there is no `X-Nvidia-Key` API contract. Pages `/api/agent` has a separate Cloudflare Function contract and Turnstile flow, described in `DEPLOYMENT_GUIDE.md`.

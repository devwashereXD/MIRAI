# Feature Inventory

Statuses reflect source review and the checks in `TEST_RESULTS.md`; a visible control alone is not proof of end-to-end operation.

| Feature | Current status | Evidence / limit |
|---|---|---|
| Five persona modes in Settings | Implemented | Persona tone maps to replies and Edge-TTS prosody; orb hold gesture removed |
| Three selectable orb designs | Implemented | Transforming Hex is the default; Singularity and Fiery remain available from Settings and persist across the app |
| Red/blue/fusion theme, responsive layout | Implemented; browser smoke only | CSS exists; no screenshot/accessibility regression suite |
| Local NIM MoA and function calling | Implemented but live inference NOT VERIFIED | Mocked multi-turn regression passes; no NVIDIA key configured |
| Cloud NIM chat | Implemented but NOT VERIFIED | Pages Function uses server key + Turnstile; no deployed secret/account verification |
| Cloud research/search | Partial | HN Algolia fallback only for a narrow live-search intent; no general web search in Pages Function |
| Local tools (workspace, calculator, weather, public URL, memory, telemetry) | Implemented with permission gates | Tool loop tests; tool use blocked until relevant capability is enabled |
| Destructive/device actions | Allowlisted with confirmation | Backend confirmation/permission regression passes; not equivalent to broad desktop automation |
| Conversation/project memory | Implemented locally | SQLite persistence test passes; no authenticated multi-user isolation |
| Token optimization | Implemented | `tiktoken`/BM25 test and `/api/tokens` endpoint pass |
| TTS | Implemented; provider reachability NOT VERIFIED | normalization and mocked endpoint test pass; requires Edge-TTS network service |
| Spoken replies | Implemented | MIRAI speaks its replies; the orb and conversation ring respond to TTS audio level |
| Voice input | Removed | No microphone permission, speech recognition, or voice-input controls; users type prompts |
| Notifications/location permission prompts | Partial | browser/native permissions exist; Android runtime and location flow not device-tested |
| Accessibility/device control on Android | NOT IMPLEMENTED as a full accessibility service | Only allowlisted desktop actions exist; no Android accessibility service is present |
| File upload/document processing | Partial / NOT VERIFIED | Agent prompt supports attachment context; no upload API was found in current FastAPI route inventory |
| Streaming | Partial | WebSocket status progress only; no token stream |
| Backend network access gate | Implemented | Loopback-only by default; optional shared `MIRAI_API_TOKEN` bearer for remote HTTP/WebSocket clients; not per-user auth |
| Per-user identity / tenant isolation / durable rate limiting | Missing | Required before public or multi-user backend/edge usage |
| Windows installer / APK CI | Workflow present; current build NOT VERIFIED | GitHub workflows exist, but no CI run was triggered |

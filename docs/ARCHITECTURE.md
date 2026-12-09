# MIRAI Architecture

## Request Paths

### Local backend

`UI WORK/src/App.jsx` → `miraiCloudAgent.js` → FastAPI `/api/agent` → `run_mirai_intelligence()` → NVIDIA NIM chat completions and allowlisted tool dispatch → SQLite thread memory → UI response. The backend binds to loopback in the documented developer command. JSON request bodies are limited to 256 KiB; Pydantic applies tighter per-field limits.

### Cloudflare Pages

`App.jsx` → `miraiCloudAgent.js` → Pages `/api/agent` → server-side `env.NVIDIA_API_KEY` → `https://integrate.api.nvidia.com/v1/chat/completions`. With a key configured, the Function requires a server-validated Cloudflare Turnstile token and checks action/hostname. The cloud route currently makes a single chat completion; it does not share the local backend tool registry or SQLite memory. Without a key it handles greetings and limited Hacker News queries, then reports unavailable.

### Android

The APK hosts the built `UI WORK/dist` in `WebViewAssetLoader` at `https://appassets.androidplatform.net`. It requests OS microphone/location/notification grants, scopes WebView media/location grants to appassets, and uses `WebViewCompat.addWebMessageListener` for main-frame voice commands. Speech recognition is supplied by Android `SpeechRecognizer` and the installed device service; physical capture/transcription has not been tested here.

## Components and State

- FastAPI owns backend permissions and kill switch in process memory; these reset on server restart.
- `MiraiMemoryStore` persists conversation/project data in SQLite. The optional backend bearer token is shared across callers; there is no authenticated user identity or tenant isolation layer.
- The NIM runtime has bounded turns, a 16-call cap, argument size checks, duplicate-call blocking, per-tool timeouts, and confirmation tokens for allowlisted device actions.
- Frontend localStorage stores UI preferences, threads and the legacy cloud config object; startup migration clears any old `cloudKey` value.
- No token-by-token model streaming is wired to the UI. `/ws/ultron` emits progress/status messages.

## Deployment Shape

Cloudflare Pages builds the `UI WORK` directory to `dist`. The root Android workflow packages the same build. `BACKEND/Dockerfile` copies the backend modules and prompt, runs the process as UID 10001, and includes a health check. Uvicorn listens on `0.0.0.0`; backend middleware permits loopback by default and requires server-side `MIRAI_API_TOKEN` for remote clients. This shared token does not provide per-user identity, tenant isolation, or rate limiting; the image is not safe for public exposure.

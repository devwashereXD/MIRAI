# Deployment Guide

## Local Development

1. Create `BACKEND/.env` from `BACKEND/.env.example`; keep secrets out of source control.
2. Install backend dependencies in a Python 3.12 virtual environment from `BACKEND/requirements.txt`.
3. Run FastAPI bound to loopback: `uvicorn server:app --host 127.0.0.1 --port 8765`.
4. Install UI dependencies and run `npm run dev` from `UI WORK/`.
5. Enable only the permissions needed in MIRAI settings. Backend flags reset after restart.

## Cloudflare Pages

Configure project root `UI WORK`, build command `npm run build`, output `dist`. Build-time public variables:

- `VITE_TURNSTILE_SITE_KEY` — public Turnstile site key.
- `VITE_TURNSTILE_WIDGET_URL` — optional HTTPS URL of the Pages origin hosting `turnstile.html`.

Configure server-side Pages secrets/variables:

- `NVIDIA_API_KEY` — server-only NVIDIA credential.
- `TURNSTILE_SECRET_KEY` — server-only Siteverify secret.
- `TURNSTILE_ALLOWED_HOSTNAMES` — comma-separated verified hostnames; defaults to `mirai-81b.pages.dev`.
- `MIRAI_ALLOWED_ORIGINS` — optional comma-separated allowed app origins.
- `NVIDIA_NIM_BASE_URL` and `MIRAI_NIM_ASTRA_MODEL` — optional endpoint/model settings.

The Turnstile widget must also list the actual parent origins in `UI WORK/public/turnstile.html`. Cloud inference fails closed if its server secret or valid token is absent. Set Cloudflare rate limiting and usage alerts before adding a live NIM key.

## FastAPI / Docker

The local developer command binds to `127.0.0.1`. The Dockerfile includes the required backend modules, runs as an unprivileged user, and defines a health check; Uvicorn binds to `0.0.0.0` inside the container. Backend middleware allows loopback clients by default. For controlled remote use, set a long random `MIRAI_API_TOKEN` as a server-side environment variable; remote HTTP and WebSocket clients must send it as a bearer credential (WebSocket clients may use the `mirai-auth.<token>` subprotocol). This is one shared token and does not isolate users or limit request volume. **Do not publish this container or bind the backend to a public/LAN interface** until per-user authorization, tenant-scoped memory, and durable rate/spend limits are implemented and tested.

## Current Deployment Status

Verified 2026-12-10:
- Cloudflare Pages project `mirai` was deployed from a clean `UI WORK` production build with its Pages Functions. `/`, `/app`, `/install`, `/install.html`, and `/manifest.webmanifest` returned HTTP 200.
- A no-key greeting request to `/api/agent` returned HTTP 200. This check did not call NVIDIA or any paid model endpoint.
- No NVIDIA or Turnstile production secret was configured or uploaded. Cloud model inference remains fail-closed until access control and durable request/spend limits are configured.
- GitHub remains the source of the Windows installer build. The workflow now compiles a path-selectable per-user `MIRAI-Setup.exe`, but this change still needs a successful GitHub Actions build before the updated installer release is verified.

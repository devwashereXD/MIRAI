# MIRAI Team Cloudflare Build

The team app is a separate Cloudflare Worker. It uses `UI WORK/wrangler.team.toml` and serves the team-only frontend build from `UI WORK/dist-team`. The regular MIRAI Pages site and its NVIDIA configuration are separate.

The team Android APK is a separate `team` build type. It opens the hosted `/app` URL so the shared-key session stays same-origin, and its native bridge is allowlisted only for the team Worker host. It is built and published as `MIRAI-Team-android5.apk` in GitHub Release `v2.1`; the standard Android APK remains a separate build.

## Team access

- Share one randomly generated access code with the 10 teammates.
- Cloudflare stores only the SHA-256 hash of the access code plus a separate session-signing secret. Neither value belongs in Git or frontend settings.
- Successful unlocks create a secure, HTTP-only session cookie that expires after 7 days.
- This is one shared team group, not individual accounts. Rotating the access-code hash prevents new unlocks; rotating the session secret also ends existing sessions.

## AI and free-use cap

- The Worker calls Cloudflare Workers AI model `@cf/meta/llama-3.2-3b-instruct`. It does not use the NVIDIA key.
- A durable daily budget stops this Worker at an estimated 8,500 neurons, below Cloudflare's 10,000-neuron Workers Free daily allocation. The counter resets at 00:00 UTC. Per-IP request limits also protect access-key attempts and chat bursts.
- Keep the Cloudflare account on Workers Free. Free-plan requests stop when the included AI allocation is exhausted; do not upgrade to Workers Paid or add AI Gateway credits if the requirement remains zero charges. Cloudflare's free AI allocation is shared across the account.

## Rebuild and deploy

From `UI WORK`:

```powershell
npm run build:team
npx wrangler deploy --config wrangler.team.toml
```

The Worker secrets are `MIRAI_TEAM_CODE_SHA256` and `MIRAI_TEAM_SESSION_SECRET`. Provision or rotate them with `wrangler secret put`; never put the plaintext team code in this repository. The deployed URL is `https://mirai-team.atlas-lead-console.workers.dev/` (`/app` opens the app).

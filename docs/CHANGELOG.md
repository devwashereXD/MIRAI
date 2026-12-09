# Changelog

## 2026-12-10 — UI polish and release preparation

- Removed the header-level “Try again” control, refined the Settings layout with a frosted-glass treatment, and softened the screen backdrop when Settings is open.
- Added a 0–100 startup sequence that completes in about six seconds and a short first-run guide that appears once.
- Added an OpenMausBot project card with a local launch action and separate NVIDIA setup guidance; MIRAI does not read or copy the companion's provider key.
- Corrected frontend backend-service URLs to the FastAPI port (`8765`) and removed a duplicate health request.
- Added a selectable-folder, per-user Windows installer workflow; package templates contain no provider credentials.
- Deployed the production Pages app and Pages Function from a clean staging folder with no secret files. Cloud AI stays fail-closed because no NVIDIA or Turnstile secret is configured on Pages.

## 2026-12-09 — Security and continuation pass

- Removed browser-side NVIDIA key handling and cleaned legacy saved `cloudKey` values.
- Updated NIM role model chains to current documented IDs and removed silent tool-call-to-chat fallback.
- Added a 256 KiB backend request cap, bounded request fields, denied-by-default permissions, tool permission enforcement, and direct device confirmation checks.
- Replaced 48-bit device-confirmation values with cryptographically random 256-bit tokens.
- Added Cloudflare Turnstile Siteverify/action/hostname checks and request/time limits to the Pages NIM path.
- Removed microphone speech input from the web and Android clients; kept TTS playback. Restricted the Android WebView bridge to appassets main-frame messages and disabled cleartext traffic.
- Added scanner/tool evaluation and project continuation/security documentation.
- Kept all five personas available from Settings; removed orb hold-to-switch.
- Added an optional OpenMausBotV2 project entry with local-app and GitHub links and NVIDIA NIM setup guidance. Provider credentials stay in OpenMausBot's own settings.

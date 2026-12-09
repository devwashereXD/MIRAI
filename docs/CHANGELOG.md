# Changelog

## 2026-12-09 — Security and continuation pass

- Removed browser-side NVIDIA key handling and cleaned legacy saved `cloudKey` values.
- Updated NIM role model chains to current documented IDs and removed silent tool-call-to-chat fallback.
- Added a 256 KiB backend request cap, bounded request fields, denied-by-default permissions, tool permission enforcement, and direct device confirmation checks.
- Replaced 48-bit device-confirmation values with cryptographically random 256-bit tokens.
- Added Cloudflare Turnstile Siteverify/action/hostname checks and request/time limits to the Pages NIM path.
- Added editable Android speech transcription state flow; restricted the Android WebView bridge to appassets main-frame messages and disabled cleartext traffic.
- Added scanner/tool evaluation and project continuation/security documentation.
- Preserved the five personas per `AGENTS.md`.

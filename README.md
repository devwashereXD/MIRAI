# MIRAI

[![Windows Build](https://github.com/devwashereXD/MIRAI/actions/workflows/build-windows-exe.yml/badge.svg)](https://github.com/devwashereXD/MIRAI/actions/workflows/build-windows-exe.yml)
[![Android APK](https://github.com/devwashereXD/MIRAI/actions/workflows/build-mirai-apk.yml/badge.svg)](https://github.com/devwashereXD/MIRAI/actions/workflows/build-mirai-apk.yml)
[![Playwright](https://github.com/devwashereXD/MIRAI/actions/workflows/playwright.yml/badge.svg)](https://github.com/devwashereXD/MIRAI/actions/workflows/playwright.yml)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare%20Pages-Live-ff4b2b?logo=cloudflarepages&logoColor=white)](https://mirai-81b.pages.dev/)
[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Personal AI assistant with a React/Vite frontend, FastAPI backend, Edge-TTS voice mode, and NVIDIA NIM routing. Runs on web, PWA, Windows desktop, and Android 5.0+.

## Why I Built MIRAI

Most AI tools feel like sterile chat boxes stuck inside a browser tab. They forget context between sessions, look identical, and either lock you into one cloud provider or require ten different scripts just to run locally.

I started building MIRAI (originally experimenting under a local project codenamed Ultron) because I wanted an assistant that actually feels alive on my own devices—something with a reactive visual core (`TransformingHexOrb`), a real voice that switches tone depending on my mood, and a single workspace that follows me from my Windows desktop to my phone without losing memory.

Every piece here was iterated to solve real friction I ran into:
- Replacing generic chat chrome with an interactive obsidian-glass interface, a voice-reactive conversation orb, and persona controls in Settings.
- Keeping it fast and useful even when offline or without an API key, while scaling up to NVIDIA NIM models when you want deep reasoning.
- Shipping one-click installers (`Windows .exe`, `PWA`, `Web App`, and `Android 5+ APK`) so anyone can try it in seconds instead of wrestling with setup docs.

## Downloads & Live Site

| Target | Link |
| --- | --- |
| Installer & Web Hub | [mirai-81b.pages.dev](https://mirai-81b.pages.dev/) |
| Web App / PWA | [mirai-81b.pages.dev/app](https://mirai-81b.pages.dev/app) |
| Windows Desktop installer | [MIRAI-Setup.exe](https://github.com/devwashereXD/MIRAI/releases/download/v1.0-latest/MIRAI-Setup.exe) |
| Windows Desktop executable | [MIRAI-Windows.exe](https://github.com/devwashereXD/MIRAI/releases/download/v1.0-latest/MIRAI-Windows.exe) |
| Android 5.0+ (`.apk`) | [MIRAI-android5-debug.apk](https://github.com/devwashereXD/MIRAI/releases/latest/download/MIRAI-android5-debug.apk) |

## What's Inside

- `BACKEND/` — FastAPI server (`127.0.0.1:8765`), SQLite memory, `edge-tts` voice synthesis, `tiktoken`/`bm25s` context pruning, and PyInstaller desktop launcher (`mirai_desktop.py`).
- `UI WORK/` — Vite + React UI with three selectable orb designs, three color themes, five persona modes in Settings, a voice-reactive conversation view, one-time first-run guide, PWA support, and Cloudflare Pages Functions.
- `android/` — Android 5.0+ (`minSdk 21`) project for APK builds.
- `installers/` — Per-user Windows setup package (with a selectable install folder and no provider key bundled), and macOS/Linux (`.sh`) setup scripts.

The desktop installer creates a Start menu shortcut and can add a desktop shortcut. Enter NVIDIA credentials only into the backend's server-side `BACKEND/.env`; the web bundle and Windows installer contain no live provider key.

## Local Setup

Backend:
```powershell
cd BACKEND
python -m venv venv
.\venv\Scripts\pip install -r requirements.txt
.\venv\Scripts\uvicorn server:app --host 127.0.0.1 --port 8765
```

Frontend:
```powershell
cd "UI WORK"
npm install
npm run dev
```

Tests & build:
```powershell
cd BACKEND && .\venv\Scripts\python -m unittest -v test_mirai_engine.py
cd "UI WORK" && npm run lint && npm run build
```

## License

[MIT](LICENSE)

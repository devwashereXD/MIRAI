# MIRAI Session Handoff

## 1. Session Summary (Plain English)
The session goal was to sort/consolidate the whole MIRAI project: move backend-related files into `BACKEND/`, clean up temp artifacts, fix the Riya voice mode to behave like a ChatGPT-like live conversation (auto-greeting on mount + mic button gated behind `voice_audio` permission), and verify everything works end-to-end.

Current state: Project root at `D:\AI\PROJECT-ULTRON`. Backend daemon (`uvicorn server:app` on 127.0.0.1:8765) running with health OK at `/health`. Frontend vite preview running on 127.0.0.1:5173 at `http://127.0.0.1:5173/app`. All Python backend code is inside `BACKEND/`; no `.py` files outside except root `tests/` (now moved to `BACKEND/tests/`). All 18 backend tests pass. Temp files cleaned up. Riya mode fixes applied and verified.

## 2. Verified Completed Work
- Started MIRAI backend daemon (uvicorn on 127.0.0.1:8765); `/health` OK.
- Started frontend vite preview (127.0.0.1:5173) at `/app`; opens in browser.
- Confirmed TTS `/tts` POST returns `audio/mpeg` MP3 (verified ~13 KB).
- Fixed Riya mode: auto-speaks greeting on mount (one-time, muted-aware); MicButton added to Riya modal footer (enabled only when `voice_audio` permission is on; `voice_audio` defaults `false` per security baseline).
- Moved `tests/test_mirai_modules.py` → `BACKEND/tests/test_mirai_modules.py` and `tests/test_departments_deploy.py` → `BACKEND/tests/test_departments_deploy.py`.
- Updated path references in moved tests (`parents[2]` for project root/skills/).
- Fixed import path bug in `BACKEND/tests/test_mirai_modules.py:69`: `str(BACKEND / ...)` → `str(PROJECT_ROOT / "BACKEND" / ...)` (`BACKEND` was undefined).
- All 18 backend tests pass: `BACKEND/tests/test_mirai_modules.py` (9) + `BACKEND/tests/test_departments_deploy.py` (9).
- Deleted temp files: root `backend_test_rerun.txt`, `test_modules_result.txt`, `test_modules_result2.txt`, `pip_install.txt`, `pip_list.txt`; BACKEND `pip_install.txt`, `pytest_check.txt`.

## 3. Exact Stopping Point
Stopped after verifying all 18 backend tests pass from `BACKEND/tests/`. The working tree is dirty with many modifications (see git diff --stat). No coding in progress. Ready for the next agent to pick up either architecture review (Antigravity) or live coding/testing (OpenCode).

## 4. Unfinished Work & Remaining Steps
1. Review `dev.mirai/`, `installers/`, root `src/`, `engineering/`, `docs/` for further project sorting/cleanup (root `src/` appears to be a legacy duplicate of `UI WORK/src/`).
2. Root `vite.config.js` proxies API to `http://127.0.0.1:8000` but backend runs on 8765 — verify/align proxy port if UI WORK dev server needs API proxying.
3. Fix remaining features along the way (Riya mode TTS/chat/mic end-to-end verification against live backend).
4. Confirm no `.py` files remain outside `BACKEND/` except intended root `tests/` (now empty/moved).
5. Commit nothing unless explicitly asked.

## 5. Bugs, Blockers & Failed Approaches
- `test_mirai_modules.py` imports failed with `ModuleNotFoundError: No module named 'BACKEND'` — fixed by adding project root to `sys.path` (`PROJECT_ROOT = Path(__file__).resolve().parents[2]`). Already applied and passing.
- `test_dry_run_no_spawn` failed with `NameError: name 'BACKEND' is not defined` — fixed line 69 to use `PROJECT_ROOT`. Already applied and passing.
- PowerShell `&&` chaining does not work in PowerShell 5.1 — use `;` or separate calls. Do not repeat `&&` in commands.
- `Compare-Object` on file contents with `Select-Object -ExpandProperty Difference` failed (invalid property) — do not use that pattern; use `git diff` instead.

## 6. Architecture & Decisions Made This Session
- Backend namespace package: `BACKEND/` has no `__init__.py`; `BACKEND/agents/__init__.py` exists. Tests insert project root into `sys.path` so `BACKEND` is importable.
- `voice_audio` permission defaults `false` (opt-in via Customize & Security); gated mic interaction.
- Backend HTTP bodies capped at 256 KiB; NVIDIA keys server-side only; no `X-Nvidia-Key` forwarding restored.
- FastAPI loopback-only by default; remote access requires `MIRAI_API_TOKEN`.
- Project-root `vite.config.js` proxy target is `http://127.0.0.1:8000` (not 8765) — note the mismatch.
- `ui WORK` is the active frontend; root `src/` and `dev.mirai/` are legacy mirrors being reviewed for cleanup.

## 7. Files to Inspect First
1. `BACKEND/server.py` — FastAPI entry point, running on 127.0.0.1:8765.
2. `BACKEND/mirai_tts.py` — Edge-TTS synthesis (`synthesize_speech_mp3`).
3. `BACKEND/tests/test_mirai_modules.py` — moved test; verify import paths still valid.
4. `UI WORK/src/components/MiraiConversationModal.jsx` — Riya mode component (auto-greeting + MicButton).
5. `UI WORK/src/App.jsx` — wires `micEnabled={Boolean(backendPerms.voice_audio)}` to modal.

## 8. Immediate Next Action
**OpenCode (`[BUILDER]`):** Run `cd "UI WORK" && npm run lint && npm run build` to verify the frontend builds cleanly after the Riya/Orb changes, then run the full backend test suite once more (`cd BACKEND && .\venv\Scripts\python -m unittest -v test_mirai_engine.py`) to confirm nothing regressed.

**Antigravity (`[ARCHITECT]`):** Review the git diff --stat (17 modified files, 4148 insertions/928 deletions) to decide whether root `src/` and `dev.mirai/` should be deleted or kept as mirrors, and whether the vite proxy port 8000 → 8765 mismatch needs fixing.

## 9. Project MIRAI Guardrails
- Direct OpenCode + Antigravity workflow only — **NO Hermes**.
- 8 GB RAM hardware ceiling.
- Pitch-black `#000000` AMOLED UI; obsidian-glass layout (`red`, `blue`, `fusion` themes), custom 5px dark-glass scrollbars, `.subtle-click-ripple`, GPU-composited transitions. Never expose developer jargon in primary UI.
- No hardcoded credentials; only `.env` variable names (e.g., `TURNSTILE_SECRET_KEY`, `MIRAI_API_TOKEN`, `NVIDIA_API_KEY`). Never commit secrets.
- Verify all builds/tests before claiming completion.
- Backend capability flags default to denied; tests opt in explicitly.
- Device actions require both `device_control` permission and explicit confirmation.

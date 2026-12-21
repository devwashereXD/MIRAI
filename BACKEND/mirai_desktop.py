"""Standalone Windows Desktop launcher for MIRAI.

Serves the pre-built MIRAI Web UI alongside the FastAPI NIM MoA backend on
http://127.0.0.1:8765/ and opens a standalone desktop app window via Edge/Chrome
app mode (falling back to the default browser).
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

MIRAI_PORT = int(os.environ.get('MIRAI_PORT', '8765'))

from fastapi.staticfiles import StaticFiles
import uvicorn


def _resolve_ui_dist() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        bundled = Path(sys._MEIPASS) / "ui_dist"
        if bundled.is_dir():
            return bundled
    repo_dist = Path(__file__).resolve().parent.parent / "UI WORK" / "dist"
    return repo_dist


def _is_port_open(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.4)
        return sock.connect_ex((host, port)) == 0


def _open_desktop_window(url: str) -> None:
    for _ in range(30):
        if _is_port_open("127.0.0.1", MIRAI_PORT):
            break
        time.sleep(0.25)

    edge_candidates = [
        shutil.which("msedge"),
        os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
    ]
    chrome_candidates = [
        shutil.which("chrome"),
        os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
        os.path.expandvars(r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"),
    ]

    for exe in [*edge_candidates, *chrome_candidates]:
        if exe and Path(exe).is_file():
            try:
                subprocess.Popen([exe, f"--app={url}"])
                return
            except Exception:
                continue

    webbrowser.open(url)


def main() -> None:
    if _is_port_open("127.0.0.1", MIRAI_PORT):
        _open_desktop_window(f"http://127.0.0.1:{MIRAI_PORT}/")
        return

    import server  # noqa: WPS433 ??? imported after frozen path checks

    ui_dist = _resolve_ui_dist()
    if ui_dist.is_dir():
        server.app.mount("/", StaticFiles(directory=str(ui_dist), html=True), name="mirai-ui")

    threading.Thread(
        target=_open_desktop_window,
        args=(f"http://127.0.0.1:{MIRAI_PORT}/",),
        daemon=True,
    ).start()

    uvicorn.run(server.app, host="127.0.0.1", port=MIRAI_PORT, log_level="warning")


if __name__ == "__main__":
    main()


"""MIRAI MCP Client Hub — lean by design (8GB RAM / Windows 11).

No heavy dependencies: MCP servers are spoken to over stdio with newline-
delimited JSON-RPC 2.0 via asyncio subprocesses, started lazily only when
feature.mcp_hub is ON and a refresh/tool call needs them. A built-in local
toolset (network diagnostics + ADB listing) always works with zero installs.
"""

from __future__ import annotations

import asyncio
import json
import os
import shutil
import socket
import subprocess
from pathlib import Path
from typing import Any

CONFIG_PATH = Path(__file__).resolve().parent / "mcp_servers.json"


def _lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        try:
            return socket.gethostbyname(socket.gethostname())
        except Exception:
            return "127.0.0.1"


def builtin_tools() -> list[dict[str, Any]]:
    return [
        {
            "name": "network_info",
            "description": "Local network diagnostics: hostname, LAN IP, loopback reachability.",
            "server": "mirai-local",
        },
        {
            "name": "adb_devices",
            "description": "List connected Android devices via ADB (if installed).",
            "server": "mirai-local",
        },
    ]


async def call_builtin_tool(name: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
    args = args or {}
    if name == "network_info":
        lan = _lan_ip()
        reachable = False
        try:
            with socket.create_connection(("127.0.0.1", 8765), timeout=2):
                reachable = True
        except Exception:
            reachable = False
        return {
            "ok": True,
            "hostname": socket.gethostname(),
            "lan_ip": lan,
            "backend_loopback_reachable": reachable,
        }
    if name == "adb_devices":
        adb = shutil.which("adb")
        if not adb:
            return {"ok": False, "error": "ADB is not installed on this PC."}
        try:
            proc = await asyncio.create_subprocess_exec(
                adb, "devices", stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
            )
            out, _err = await asyncio.wait_for(proc.communicate(), timeout=10)
            lines = [ln.strip() for ln in out.decode("utf-8", errors="ignore").splitlines() if ln.strip()]
            devices = [ln for ln in lines if not ln.lower().startswith("list of")]
            return {"ok": True, "devices": devices}
        except Exception as exc:
            return {"ok": False, "error": f"ADB failed: {type(exc).__name__}"}
    return {"ok": False, "error": f"Unknown built-in tool: {name}"}


def load_server_configs() -> list[dict[str, Any]]:
    try:
        data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        servers = data.get("servers") if isinstance(data, dict) else data
        return [s for s in (servers or []) if isinstance(s, dict) and s.get("command")]
    except Exception:
        return []


class StdioMcpClient:
    """Minimal MCP stdio client: initialize → tools/list, newline-delimited JSON-RPC."""

    def __init__(self, command: str, args: list[str] | None = None, env: dict[str, str] | None = None):
        self.command = command
        self.args = list(args or [])
        self.env = {**os.environ, **(env or {})}
        self._proc: asyncio.subprocess.Process | None = None
        self._next_id = 1

    async def _request(self, method: str, params: dict[str, Any] | None = None, timeout: float = 15.0) -> dict:
        if self._proc is None or self._proc.returncode is not None:
            self._proc = await asyncio.create_subprocess_exec(
                self.command, *self.args,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
                env=self.env,
            )
        req_id = self._next_id
        self._next_id += 1
        payload = {"jsonrpc": "2.0", "id": req_id, "method": method, "params": params or {}}
        assert self._proc.stdin is not None and self._proc.stdout is not None
        self._proc.stdin.write((json.dumps(payload) + "\n").encode("utf-8"))
        await self._proc.stdin.drain()
        import time as _time

        deadline = _time.monotonic() + timeout
        while True:
            remaining = deadline - _time.monotonic()
            if remaining <= 0:
                raise RuntimeError("MCP request timed out.")
            line = await asyncio.wait_for(self._proc.stdout.readline(), timeout=remaining)
            if not line:
                raise RuntimeError("MCP server closed the connection.")
            try:
                msg = json.loads(line.decode("utf-8", errors="ignore"))
            except Exception:
                continue
            if msg.get("id") == req_id:
                return msg.get("result") or {}

    async def list_tools(self) -> list[dict[str, Any]]:
        await self._request("initialize", {
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": {"name": "mirai", "version": "1.0"},
        })
        result = await self._request("tools/list", {})
        return [t for t in (result.get("tools") or []) if isinstance(t, dict)]

    async def close(self) -> None:
        if self._proc is not None and self._proc.returncode is None:
            try:
                self._proc.terminate()
                await asyncio.wait_for(self._proc.wait(), timeout=3)
            except Exception:
                try:
                    self._proc.kill()
                except Exception:
                    pass
        self._proc = None


async def refresh_servers() -> list[dict[str, Any]]:
    """Probe configured MCP servers; never raises. Built-in tools always listed."""
    out: list[dict[str, Any]] = [
        {"name": "mirai-local", "transport": "builtin", "status": "online", "tools": builtin_tools()}
    ]
    for cfg in load_server_configs():
        name = str(cfg.get("name") or "server")
        client = StdioMcpClient(str(cfg["command"]), cfg.get("args") or [], cfg.get("env") or {})
        try:
            tools = await client.list_tools()
            out.append({"name": name, "transport": "stdio", "status": "online", "tools": tools})
        except Exception as exc:
            out.append({"name": name, "transport": "stdio", "status": f"offline ({type(exc).__name__})", "tools": []})
        finally:
            await client.close()
    return out

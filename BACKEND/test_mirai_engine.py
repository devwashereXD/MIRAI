"""Comprehensive verification suite for MIRAI Dual-Mode NVIDIA NIM MoA Harness."""

import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402

import mirai_intelligence as mi  # noqa: E402
from mirai_memory import MiraiMemoryStore  # noqa: E402
from mirai_nim import clean_model_output, get_role_model_chain  # noqa: E402
from mirai_tts import prepare_spoken_text  # noqa: E402
import server  # noqa: E402


class MiraiHarnessTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._db_path = Path(self._tmp_dir.name) / "test_memory.db"
        # Unit tests must never send prompts using a developer's real NIM credential.
        for key_target, key_name in (
            (mi, "get_nim_api_key"),
            (server, "get_nim_api_key"),
        ):
            key_patcher = patch.object(key_target, key_name, return_value="")
            key_patcher.start()
            self.addCleanup(key_patcher.stop)
        server_key_patcher = patch.object(server, "NVIDIA_API_KEY", "")
        server_key_patcher.start()
        self.addCleanup(server_key_patcher.stop)
        server.STATE = mi.MiraiStateStore(memory=MiraiMemoryStore(self._db_path))
        # Baseline tests opt in explicitly; production starts with permissions denied.
        server.STATE.update_permissions({key: True for key in mi.DEFAULT_PERMISSIONS})
        self.client = TestClient(server.app, client=("127.0.0.1", 50000))

    def tearDown(self) -> None:
        self._tmp_dir.cleanup()

    def test_single_api_nim_role_derivation_and_think_cleaning(self) -> None:
        for role in ("astra", "nano", "fable", "ultra", "critic"):
            chain = get_role_model_chain(role)
            self.assertGreaterEqual(len(chain), 2)
        cleaned = clean_model_output("<think>internal chain of thought</think>\nFinal crisp reply.")
        self.assertEqual(cleaned, "Final crisp reply.")

    def test_persistent_sqlite_memory_survives_reopen(self) -> None:
        mem1 = MiraiMemoryStore(self._db_path)
        res = mem1.store_memory("preferred_stack", "FastAPI + React + NVIDIA NIM", scope="project")
        self.assertTrue(res["ok"])

        mem2 = MiraiMemoryStore(self._db_path)
        recalled = mem2.recall_memory("NVIDIA NIM stack")
        self.assertEqual(len(recalled), 1)
        self.assertEqual(recalled[0]["key"], "preferred_stack")

    def test_agent_task_records_persist_and_enforce_transitions(self) -> None:
        created = self.client.post("/api/tasks", json={"request": "Create a project brief", "thread_id": "project-1"})
        self.assertEqual(created.status_code, 200)
        task = created.json()["task"]
        self.assertEqual(task["status"], "queued")
        started = self.client.post(f"/api/tasks/{task['id']}", json={
            "status": "running", "plan": [{"step": "draft", "status": "pending"}],
            "checkpoint": {"next_step": 0},
        })
        self.assertEqual(started.status_code, 200)
        self.assertEqual(started.json()["task"]["checkpoint"]["next_step"], 0)
        reopened = MiraiMemoryStore(self._db_path).get_task(task["id"])
        self.assertEqual(reopened["plan"][0]["step"], "draft")
        invalid = self.client.post(f"/api/tasks/{task['id']}", json={"status": "queued"})
        self.assertEqual(invalid.status_code, 409)
        paused = self.client.post(f"/api/tasks/{task['id']}", json={"status": "paused"})
        self.assertEqual(paused.json()["task"]["status"], "paused")
        resumed = self.client.post(f"/api/tasks/{task['id']}", json={"status": "running"})
        self.assertEqual(resumed.json()["task"]["status"], "running")

    def test_workspace_security_and_real_sandbox_syntax_check(self) -> None:
        blocked_traversal = mi.workspace_read_file("../../Windows/win.ini")
        self.assertFalse(blocked_traversal["ok"])
        blocked_env = mi.workspace_read_file("BACKEND/.env")
        self.assertFalse(blocked_env["ok"])

        py_check = mi.run_sandboxed_check("python_syntax", "BACKEND/server.py")
        self.assertTrue(py_check["ok"])
        self.assertEqual(py_check["status"], "passed")

        grep_res = mi.workspace_grep("MiraiStateStore", "BACKEND")
        self.assertTrue(grep_res["ok"])
        self.assertTrue(any("mirai_intelligence.py" in m for m in grep_res["matches"]))

    def test_skill_catalog_loads_matching_instructions_only_with_workspace_permission(self) -> None:
        skills_root = Path(self._tmp_dir.name) / "installed-skills"
        skill_file = skills_root / "video-editing" / "SKILL.md"
        skill_file.parent.mkdir(parents=True)
        skill_file.write_text(
            "---\n"
            "name: Video Editing Workflow\n"
            "description: Edit video, motion graphics, captions, and exports.\n"
            "---\n"
            "Use a timeline, review the cut, then export.\n"
            "NVIDIA_API_KEY=example-secret-must-not-escape\n",
            encoding="utf-8",
        )
        catalog, paths = mi.discover_installed_skills([("test skills", skills_root)])
        self.assertEqual(len(catalog), 1)
        self.assertEqual(catalog[0]["name"], "Video Editing Workflow")
        self.assertNotIn("path", catalog[0])
        self.assertEqual(paths[catalog[0]["id"]], skill_file.resolve())

        with (
            patch.object(mi, "INSTALLED_SKILLS_CATALOG", catalog),
            patch.object(mi, "INSTALLED_SKILL_PATHS", paths),
        ):
            denied_state = mi.MiraiStateStore(memory=MiraiMemoryStore(self._db_path))
            denied = asyncio.run(mi._dispatch_nim_tool(
                "skill_lookup",
                json.dumps({"query": "video editing", "include_instructions": True}),
                denied_state,
                [],
            ))
            self.assertFalse(denied["ok"])
            self.assertIn("permission to use your files", denied["error"])

            public_metadata = asyncio.run(mi._dispatch_nim_tool(
                "skill_lookup",
                json.dumps({"query": "video editing"}),
                denied_state,
                [],
            ))
            self.assertTrue(public_metadata["ok"])
            self.assertNotIn("instructions", public_metadata)
            self.assertNotIn(str(skill_file), json.dumps(public_metadata))

            allowed_state = mi.MiraiStateStore(memory=MiraiMemoryStore(self._db_path))
            allowed_state.update_permissions({"workspace_read": True})
            loaded = asyncio.run(mi._dispatch_nim_tool(
                "skill_lookup",
                json.dumps({"query": "video editing", "include_instructions": True}),
                allowed_state,
                [],
            ))
            self.assertTrue(loaded["ok"])
            self.assertIn("Use a timeline", loaded["instructions"])
            self.assertNotIn("example-secret-must-not-escape", loaded["instructions"])

    def test_multi_turn_nim_moa_tool_loop_and_adversarial_critic(self) -> None:
        """Prove multi-turn parallel tool execution, self-correction, and MoA critic repair."""
        call_counter = {"n": 0}

        async def fake_nim_chat(*, api_key, role, messages, tools=None, **kwargs):
            call_counter["n"] += 1
            if role == "critic":
                # Simulate critic catching a hint/leakage and returning a clean repaired draft
                return {
                    "model": "nvidia/llama-3.3-nemotron-super-49b-v1.5",
                    "content": "VERDICT: REVISE\nEverything in `BACKEND/server.py` passed syntax verification, and `(18 * 4) + 8` equals **80**.",
                    "tool_calls": [],
                }
            if call_counter["n"] == 1:
                # Turn 1: emit parallel tool calls + one malformed JSON tool call to test self-correction
                return {
                    "model": "deepseek-ai/deepseek-v4-pro",
                    "content": "",
                    "tool_calls": [
                        {
                            "id": "tc_1",
                            "type": "function",
                            "function": {
                                "name": "run_sandboxed_check",
                                "arguments": json.dumps({"check_type": "python_syntax", "path": "BACKEND/server.py"}),
                            },
                        },
                        {
                            "id": "tc_2",
                            "type": "function",
                            "function": {
                                "name": "calculate",
                                "arguments": "{bad json",
                            },
                        },
                    ],
                }
            if call_counter["n"] == 2:
                # Turn 2: self-correct the malformed calculation and store memory
                return {
                    "model": "deepseek-ai/deepseek-v4-pro",
                    "content": "",
                    "tool_calls": [
                        {
                            "id": "tc_3",
                            "type": "function",
                            "function": {
                                "name": "calculate",
                                "arguments": json.dumps({"expression": "(18 * 4) + 8"}),
                            },
                        },
                        {
                            "id": "tc_4",
                            "type": "function",
                            "function": {
                                "name": "memory_store",
                                "arguments": json.dumps({"key": "verified_server", "content": "server.py syntax ok"}),
                            },
                        },
                    ],
                }
            # Turn 3: executor draft containing a hint that the critic should strip
            return {
                "model": "deepseek-ai/deepseek-v4-pro",
                "content": "Using run_sandboxed_check: server.py is valid and (18 * 4) + 8 = 80.",
                "tool_calls": [],
            }

        with patch.object(server, "NVIDIA_API_KEY", "nvapi-test-token"), patch.object(
            server.STATE.nim, "chat_completion", side_effect=fake_nim_chat
        ):
            res = self.client.post(
                "/api/agent",
                json={
                    "prompt": "Audit BACKEND/server.py syntax and verify (18 * 4) + 8",
                    "user_name": "Alex",
                },
            ).json()

        self.assertTrue(res["ok"])
        self.assertEqual(res["mode"], "fable")
        self.assertEqual(res["verification"]["retries"], 1)  # critic repaired draft
        self.assertNotIn("run_sandboxed_check", res["reply"])
        self.assertIn("80", res["reply"])
        recalled = server.STATE.memory.recall_memory("verified_server")
        self.assertEqual(len(recalled), 1)

    def test_token_streaming_synthesis_forwards_deltas(self) -> None:
        """Exhausted-turn synthesis streams tokens to on_token and joins into final text."""

        async def fake_chat(*, api_key, role, messages, tools=None, **kwargs):
            return {
                "model": "fake-model",
                "content": "",
                "tool_calls": [
                    {
                        "id": "tc_s1",
                        "type": "function",
                        "function": {
                            "name": "calculate",
                            "arguments": json.dumps({"expression": "(18 * 4) + 8"}),
                        },
                    }
                ],
            }

        async def fake_stream(*, api_key, role, messages, **kwargs):
            for delta in ("The ", "answer ", "is 80."):
                yield delta

        tokens: list[str] = []

        async def collect(delta: str) -> None:
            tokens.append(delta)

        state = server.STATE
        with patch.object(state.nim, "chat_completion", side_effect=fake_chat), patch.object(
            state.nim, "chat_completion_stream", side_effect=lambda **kw: fake_stream(**kw)
        ):
            run = asyncio.run(
                mi._run_nim_agent_loop(
                    api_key="nvapi-test-token",
                    role="astra",
                    system_prompt="sys",
                    user_prompt="calc (18*4)+8",
                    history=[],
                    attach_ctx="",
                    state=state,
                    max_turns=1,
                    steps=[],
                    on_token=collect,
                )
            )

        self.assertEqual(tokens, ["The ", "answer ", "is 80."])
        self.assertEqual(run["text"], "The answer is 80.")

    def test_ultron_redact_patterns(self) -> None:
        from ultron_features import redact

        self.assertNotIn("nvapi-1234567890abcdefghijklmnopqrstuv", redact("key nvapi-1234567890abcdefghijklmnopqrstuv end"))
        self.assertIn("[hidden]", redact("password: hunter2"))
        self.assertNotIn("hunter2", redact("password: hunter2"))
        self.assertNotIn("4111111111111111", redact("card 4111 1111 1111 1111"))
        self.assertEqual(redact("hello world"), "hello world")

    def test_instant_time_and_lock_gate(self) -> None:
        res = self.client.post("/api/agent", json={"prompt": "what time is it", "user_name": "Alex"}).json()
        self.assertTrue(res["ok"])
        self.assertIn("It's", res["reply"])

        server.STATE.permissions["device_control"] = False
        locked = self.client.post("/api/agent", json={"prompt": "lock my pc", "user_name": "Alex"}).json()
        self.assertIn("device control is disabled", locked["reply"])

    def test_activity_endpoint_permission_gate(self) -> None:
        server.STATE.permissions["system_telemetry"] = False
        denied = self.client.get("/api/activity").json()
        self.assertFalse(denied["ok"])

        server.STATE.permissions["system_telemetry"] = True
        allowed = self.client.get("/api/activity").json()
        self.assertTrue(allowed["ok"])
        self.assertIsInstance(allowed["samples"], list)

    def test_telegram_update_parsing_allowlist(self) -> None:
        from ultron_features import parse_telegram_updates

        payload = {
            "result": [
                {"update_id": 1, "message": {"chat": {"id": 111}, "from": {"first_name": "Alex"}, "text": "hello"}},
                {"update_id": 2, "message": {"chat": {"id": 999}, "from": {"first_name": "Eve"}, "text": "hi"}},
                {"update_id": 3, "message": {"chat": {"id": 111}, "text": ""}},
            ]
        }
        parsed = parse_telegram_updates(payload, {111})
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0]["text"], "hello")
        self.assertEqual(parsed[0]["user_name"], "Alex")

    def test_vision_capture_permission_gate(self) -> None:
        server.STATE.permissions["screen_vision"] = False
        denied = self.client.post("/api/vision/capture").json()
        self.assertFalse(denied["ok"])
        # Beginner-friendly copy: plain sentence, no raw permission key leaked.
        self.assertIn("Screen vision is turned off", denied["error"])
        self.assertNotIn("screen_vision", denied["error"])

        server.STATE.permissions["screen_vision"] = True
        result = self.client.post("/api/vision/capture").json()
        self.assertIn("ok", result)
        if result["ok"]:
            self.assertTrue(result["image_b64"])
            self.assertGreater(result["width"], 0)

    def test_gateway_manual_provider_routing(self) -> None:
        import os
        from unittest.mock import patch as _patch

        from mirai_nim import NvidiaNimGateway

        gw = NvidiaNimGateway()
        with _patch.dict(os.environ, {"OPENROUTER_API_KEY": "test-key"}):
            gw.set_manual_model("some/model:free", "openrouter")
            base, key = gw._active_route()
            self.assertEqual(key, "test-key")
            self.assertIn("openrouter.ai", base)
        gw.set_manual_model("", "openrouter")
        self.assertEqual(gw.get_manual_model(), "")
        self.assertEqual(gw._active_route(), ("", ""))
        with self.assertRaises(ValueError):
            gw.set_manual_model("x", "bogus-provider")

    def test_gemini_tts_pcm_wav_wrap(self) -> None:
        from mirai_tts import _pcm_to_wav, tts_providers_available

        wav = _pcm_to_wav(b"\x00\x00" * 240)
        self.assertTrue(wav.startswith(b"RIFF"))
        self.assertIn(b"WAVE", wav[:12])
        providers = tts_providers_available()
        self.assertTrue(providers["edge"])  # Edge TTS stays the default

    def test_openrouter_free_filter_zero_cost_only(self) -> None:
        fake = [
            {"id": "google/gemma-4-31b-it:free", "pricing": {"prompt": "0", "completion": "0"},
             "architecture": {"modality": "text+image+video->text"}, "context_length": 262144,
             "supported_parameters": ["tools"]},
            {"id": "vendor/paid-model", "pricing": {"prompt": "0.000001", "completion": "0.000002"},
             "architecture": {"modality": "text->text"}},
            {"id": "vendor/sentinel", "pricing": {"prompt": "-1", "completion": "-1"},
             "architecture": {"modality": "text->text"}},
            {"id": "google/lyria-4", "pricing": {"prompt": "0", "completion": "0"},
             "architecture": {"modality": "text+audio->text+audio"}},
            {"id": "openrouter/free", "pricing": {"prompt": "0", "completion": "0"},
             "architecture": {"modality": "text+image->text"}},
        ]
        entries = server._openrouter_free_entries(fake)
        ids = [e["id"] for e in entries]
        self.assertEqual(ids, ["google/gemma-4-31b-it:free", "openrouter/free"])
        self.assertTrue(entries[0]["supports_tools"])
        self.assertTrue(entries[0]["supports_vision"])
        self.assertEqual(entries[0]["context_window"], 262144)

    def test_led_mapping(self) -> None:
        self.assertEqual(server._led_for_status(200, True), "green")
        self.assertEqual(server._led_for_status(429, True), "amber")
        self.assertEqual(server._led_for_status(401, True), "red")
        self.assertEqual(server._led_for_status(403, True), "red")
        self.assertEqual(server._led_for_status(200, False), "gray")
        self.assertEqual(server._led_for_status(0, True), "gray")

    def test_gateway_auto_attempts_order(self) -> None:
        import os
        from unittest.mock import patch as _patch

        from mirai_nim import NvidiaNimGateway

        gw = NvidiaNimGateway()
        gw.set_manual_model("auto:free", "auto")
        self.assertTrue(gw._is_auto_free())
        env = {
            "NVIDIA_API_KEY": "nv-key",
            "GEMINI_API_KEY": "gem-key",
            "OPENROUTER_API_KEY": "or-key",
        }
        discovered = {
            "nvidia": ["m/n1", "m/n2", "m/n3", "m/n4"],
            "gemini": ["g1", "g2", "g3"],
            "openrouter_free": ["google/gemma-4-31b-it:free"],
        }
        with _patch.dict(os.environ, env):
            attempts = gw._auto_attempts(discovered)
        providers = [a[0] for a in attempts]
        self.assertEqual(providers[:3], ["nvidia", "nvidia", "nvidia"])
        self.assertEqual(providers[3:5], ["gemini", "gemini"])
        self.assertEqual(attempts[-1][0], "openrouter")
        self.assertEqual(attempts[-1][3], "openrouter/free")
        with self.assertRaises(ValueError):
            gw.set_manual_model("some/model", "auto")

    def test_switchers_roundtrip(self) -> None:
        import db_schema
        from unittest.mock import patch as _patch

        tmp_db = str(Path(self._tmp_dir.name) / "switchers.db")
        db_schema.init_schema(tmp_db)
        payload = {"switchers": {"chat": {"provider": "auto", "model": "auto:free"}, "starred": ["openrouter/free"]}}
        with _patch.object(db_schema, "DEFAULT_DB", tmp_db):
            saved = self.client.post("/api/settings/switchers", json=payload).json()
            self.assertTrue(saved["ok"])
            got = self.client.get("/api/settings/switchers").json()
        self.assertEqual(got["switchers"]["chat"], {"provider": "auto", "model": "auto:free"})
        self.assertEqual(got["switchers"]["starred"], ["openrouter/free"])
        self.assertEqual(got["switchers"]["tts"], {})

    def test_token_trimming_and_reflection_gate(self) -> None:
        import os
        from unittest.mock import patch as _patch

        from mirai_token_optimizer import (
            cap_injected_text,
            should_reflect,
            trim_tool_output,
        )

        long_text = "A" * 3000
        trimmed = trim_tool_output(long_text, 1200)
        self.assertLessEqual(len(trimmed), 1230)
        self.assertIn("truncated", trimmed)
        self.assertTrue(trimmed.startswith("AAA"))
        capped = cap_injected_text("x" * 5000, 2000)
        self.assertTrue(capped.endswith("…[capped]"))
        self.assertLessEqual(len(capped), 2012)
        with _patch.dict(os.environ, {"MIRAI_REFLECT_EVERY": "10"}):
            self.assertFalse(should_reflect(9))
            self.assertTrue(should_reflect(10))
            self.assertTrue(should_reflect(20))
            self.assertFalse(should_reflect(0))

    def test_optimizer_sliding_window_summary(self) -> None:
        from mirai_token_optimizer import optimize_messages

        msgs = [{"role": "system", "content": "You are MIRAI."}]
        for i in range(20):
            msgs.append({"role": "user", "content": f"question {i} " + ("word " * 60)})
            msgs.append({"role": "assistant", "content": f"answer {i} " + ("reply " * 60)})
        optimized, meta = optimize_messages(msgs, context_window=600)
        joined = " ".join(str(m.get("content") or "") for m in optimized)
        self.assertIn("Rolling summary of earlier conversation", joined)
        self.assertLess(meta["tokens_after"], meta["tokens_before"])
        self.assertEqual(optimized[0]["role"], "system")
        self.assertEqual(optimized[-1]["role"], "assistant")

    def test_tts_auto_free_chain_falls_back_safely(self) -> None:
        import asyncio as _asyncio

        from mirai_tts import synthesize_speech

        async def _run():
            # No OpenRouter key in test env -> auto chain must still yield Edge audio.
            with patch.dict("os.environ", {"OPENROUTER_API_KEY": "", "GEMINI_API_KEY": ""}, clear=False):
                with patch(
                    "mirai_tts.synthesize_speech_mp3",
                    new=AsyncMock(return_value=b"ID3EDGE"),
                ):
                    audio, media = await synthesize_speech("hello", provider="auto:free-tts")
            return audio, media

        audio, media = _asyncio.run(_run())
        self.assertEqual(audio, b"ID3EDGE")
        self.assertEqual(media, "audio/mpeg")

    def test_transcribe_gated_fallback_without_mic_permission(self) -> None:
        server.STATE.permissions["voice_audio"] = False
        res = self.client.post("/api/voice/transcribe", json={"audio_b64": "AAAA"}).json()
        self.assertFalse(res["ok"])
        self.assertEqual(res.get("fallback"), "browser_stt")

    def test_chat_backup_never_overwrites(self) -> None:
        from pathlib import Path as _P

        from mirai_obsidian import write_chat_backup

        vault = _P(self._tmp_dir.name) / "vault"
        msgs = [{"role": "user", "text": "hello"}, {"role": "assistant", "body": "hi there"}]
        first = write_chat_backup("My Chat", msgs, provider="nvidia", model="m1", root=vault)
        second = write_chat_backup("My Chat", msgs, provider="nvidia", model="m1", root=vault)
        self.assertTrue(first["ok"])
        self.assertTrue(second["ok"])
        self.assertNotEqual(first["filename"], second["filename"])
        self.assertTrue((vault / first["path"]).exists())
        self.assertTrue((vault / second["path"]).exists())
        content = (vault / first["path"]).read_text(encoding="utf-8")
        self.assertIn("chat-backup", content)
        self.assertIn("## You", content)

    def test_knowledge_dump_list_and_log_archive(self) -> None:
        from pathlib import Path as _P

        import mirai_obsidian as _obs

        vault = _P(self._tmp_dir.name) / "vault2"
        saved = _obs.save_knowledge_dump("My Framework", "Use first principles.", root=vault)
        self.assertTrue(saved["ok"])
        items = _obs.list_knowledge_items(root=vault)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["title"], "My Framework")

        log_file = _P(self._tmp_dir.name) / "logs" / "mirai_internal.jsonl"
        log_dir = log_file.parent
        with patch.object(_obs, "LOG_FILE", log_file), patch.object(_obs, "LOG_DIR", log_dir):
            _obs.internal_log("test_event", "hello")
            archived = _obs.archive_internal_logs()
            self.assertTrue(archived["ok"])
            self.assertIsNotNone(archived["archived"])
            self.assertTrue((log_dir / archived["archived"]).exists())
            self.assertFalse(log_file.exists())

    def test_skill_slash_commands_gated(self) -> None:
        import db_schema

        # Feature OFF by default: slash text goes to normal intelligence (no key -> offline path, no skill file)
        res_off = self.client.post("/api/agent", json={"prompt": "/skill unit-probe-skill does probe things"}).json()
        self.assertNotIn("created and saved", str(res_off.get("body") or ""))
        db_schema.set_setting("feature.skill_creator", "true")
        try:
            created = self.client.post(
                "/api/agent", json={"prompt": "/skill unit-probe-skill does probe things"}
            ).json()
            self.assertIn("created and saved", created.get("body") or "")
            listed = self.client.post("/api/agent", json={"prompt": "/skills"}).json()
            self.assertIn("unit-probe-skill", listed.get("body") or "")
            ran = self.client.post(
                "/api/agent", json={"prompt": "/run-skill unit-probe-skill hello input"}
            ).json()
            self.assertIn("hello input", ran.get("body") or "")
            deleted = self.client.post("/api/agent", json={"prompt": "/delete-skill unit-probe-skill"}).json()
            self.assertIn("Deleted", deleted.get("body") or "")
        finally:
            db_schema.set_setting("feature.skill_creator", "false")

    def test_git_analyze_local_repo(self) -> None:
        import subprocess

        import db_schema

        repo = Path(self._tmp_dir.name) / "sample-repo"
        repo.mkdir()
        (repo / "README.md").write_text("# Sample\nA tiny demo project.\n", encoding="utf-8")
        (repo / "main.py").write_text("print('hello')\n", encoding="utf-8")
        subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
        subprocess.run(["git", "-C", str(repo), "config", "user.email", "test@example.com"], check=True)
        subprocess.run(["git", "-C", str(repo), "config", "user.name", "Tester"], check=True)
        subprocess.run(["git", "-C", str(repo), "add", "."], check=True)
        subprocess.run(
            ["git", "-C", str(repo), "-c", "commit.gpgsign=false", "commit", "-qm", "init"],
            check=True,
        )
        db_schema.set_setting("feature.git_analyst", "true")
        captured: dict = {}

        async def _fake_chat(**kwargs):
            captured.update(kwargs)
            return {"content": "# Architecture\nDemo app.\n## Plan\n- ship it", "model": "fake-model", "provider_used": "nvidia"}

        try:
            with patch.object(server.STATE.nim, "chat_completion", new=AsyncMock(side_effect=_fake_chat)):
                res = self.client.post(
                    "/api/git/analyze", json={"target": str(repo), "task": "review it"}
                ).json()
        finally:
            db_schema.set_setting("feature.git_analyst", "false")
            for md in (Path(__file__).resolve().parent.parent / "obsidian_vault" / "Brain" / "Repos").glob("sample-repo*.md"):
                md.unlink(missing_ok=True)
        self.assertTrue(res["ok"], res)
        self.assertIn("Architecture", res["summary"])
        self.assertIn("sample-repo", res["path"])

    def test_features_default_off_and_toggle(self) -> None:
        import db_schema
        from unittest.mock import patch as _patch

        tmp_db = str(Path(self._tmp_dir.name) / "features.db")
        db_schema.init_schema(tmp_db)
        with _patch.object(db_schema, "DEFAULT_DB", tmp_db):
            got = self.client.get("/api/settings/features").json()
            self.assertTrue(got["ok"])
            self.assertTrue(all(v is False for v in got["features"].values()))
            self.assertEqual(len(got["features"]), 11)  # incl. omniroute_fallback
            saved = self.client.post(
                "/api/settings/features",
                json={"switchers": {"wake_word": True, "bogus_key": True, "wake_phrase": "hey mirai"}},
            ).json()
            self.assertTrue(saved["saved"].get("wake_word"))
            self.assertNotIn("bogus_key", saved["saved"])
            got2 = self.client.get("/api/settings/features").json()
            self.assertTrue(got2["features"]["wake_word"])
            # Strict-Python-bool regression: JSON string "false" must NOT enable.
            self.client.post("/api/settings/features", json={"switchers": {"wake_word": "false"}})
            got3 = self.client.get("/api/settings/features").json()
            self.assertFalse(got3["features"]["wake_word"])
            self.client.post("/api/settings/features", json={"switchers": {"wake_word": True}})
            self.assertEqual(got2["wake_phrase"], "hey mirai")
            # Wake trigger: gated by voice permission
            server.STATE.permissions["voice_audio"] = False
            denied = self.client.post("/api/wakeword/trigger", json={"switchers": {"phrase": "hey mirai"}}).json()
            self.assertFalse(denied["ok"])
            server.STATE.permissions["voice_audio"] = True
            ok_res = self.client.post("/api/wakeword/trigger", json={"switchers": {"phrase": "hey mirai"}}).json()
            self.assertTrue(ok_res["ok"])
            events = self.client.get("/api/wakeword/events").json()
            self.assertGreaterEqual(len(events["events"]), 1)

    def test_blocked_actions_hard_rejected(self) -> None:
        from gate import is_blocked_action

        self.assertTrue(is_blocked_action("open_app", {"target": "read .env file"}))
        self.assertTrue(is_blocked_action("shell", {"target": "rm -rf /tmp/x"}))
        self.assertFalse(is_blocked_action("open_app", {"target": "notepad"}))
        res = self.client.post("/api/device", json={"action": "open_app", "target": ".env"}).json()
        self.assertFalse(res["ok"])
        self.assertIn("blocked for safety", res.get("error") or "")

    def test_pairing_flow_and_revoke(self) -> None:
        import db_schema
        from unittest.mock import patch as _patch

        tmp_db = str(Path(self._tmp_dir.name) / "paired.db")
        db_schema.init_schema(tmp_db)
        db_schema.set_setting("feature.multi_device", "true", db_path=tmp_db)
        with _patch.object(db_schema, "DEFAULT_DB", tmp_db), _patch.object(
            server, "_paired_devices_db", lambda: tmp_db
        ):
            started = self.client.post("/api/devices/pair/start").json()
            self.assertTrue(started["ok"], started)
            code = started["code"]
            self.assertEqual(len(code), 6)
            wrong = self.client.post("/api/devices/pair/complete", json={"code": "000000", "name": "phone"}).json()
            self.assertFalse(wrong["ok"])
            paired = self.client.post(
                "/api/devices/pair/complete", json={"code": code, "name": "phone"}
            ).json()
            self.assertTrue(paired["ok"], paired)
            token = paired["token"]
            self.assertTrue(server._device_token_valid(token))
            devices = self.client.get("/api/devices").json()
            self.assertEqual(len(devices["devices"]), 1)
            revoked = self.client.post(f"/api/devices/{paired['device_id']}/revoke").json()
            self.assertTrue(revoked["ok"])
            self.assertFalse(server._device_token_valid(token))

    def test_kill_graceful_halt_cancels_pending(self) -> None:
        import gate as _gate

        aid = _gate.require_approval("test", "open_app", {"target": "notepad"})
        res = self.client.post("/api/kill", json={}).json()
        self.assertTrue(res["ok"])
        self.assertTrue(res["halted"])
        self.assertGreaterEqual(res["cancelled_pending"], 1)
        self.assertTrue(server.STATE.kill_switch)
        self.assertEqual((_gate.get_approval(aid) or {}).get("status"), "denied")
        server.STATE.kill_switch = False

    def test_mcp_builtin_tools(self) -> None:
        import asyncio as _asyncio

        from mirai_mcp import call_builtin_tool

        info = _asyncio.run(call_builtin_tool("network_info"))
        self.assertTrue(info["ok"])
        self.assertIn("lan_ip", info)
        adb = _asyncio.run(call_builtin_tool("adb_devices"))
        self.assertIn("ok", adb)

    def test_blocked_actions_hard_rejected(self) -> None:
        from gate import is_blocked_action

        self.assertTrue(is_blocked_action("open_app", {"target": "read .env file"}))
        self.assertTrue(is_blocked_action("shell", {"target": "rm -rf /tmp/x"}))
        self.assertFalse(is_blocked_action("open_app", {"target": "notepad"}))
        res = self.client.post("/api/device", json={"action": "open_app", "target": ".env"}).json()
        self.assertFalse(res["ok"])
        self.assertIn("blocked for safety", res.get("error") or "")

    def test_pairing_flow_and_revoke(self) -> None:
        import db_schema
        from unittest.mock import patch as _patch

        tmp_db = str(Path(self._tmp_dir.name) / "paired.db")
        db_schema.init_schema(tmp_db)
        db_schema.set_setting("feature.multi_device", "true", db_path=tmp_db)
        with _patch.object(db_schema, "DEFAULT_DB", tmp_db), _patch.object(
            server, "_paired_devices_db", lambda: tmp_db
        ):
            started = self.client.post("/api/devices/pair/start").json()
            self.assertTrue(started["ok"], started)
            code = started["code"]
            self.assertEqual(len(code), 6)
            wrong = self.client.post("/api/devices/pair/complete", json={"code": "000000", "name": "phone"}).json()
            self.assertFalse(wrong["ok"])
            paired = self.client.post(
                "/api/devices/pair/complete", json={"code": code, "name": "phone"}
            ).json()
            self.assertTrue(paired["ok"], paired)
            token = paired["token"]
            self.assertTrue(server._device_token_valid(token))
            devices = self.client.get("/api/devices").json()
            self.assertEqual(len(devices["devices"]), 1)
            revoked = self.client.post(f"/api/devices/{paired['device_id']}/revoke").json()
            self.assertTrue(revoked["ok"])
            self.assertFalse(server._device_token_valid(token))

    def test_kill_graceful_halt_cancels_pending(self) -> None:
        import gate as _gate

        aid = _gate.require_approval("test", "open_app", {"target": "notepad"})
        res = self.client.post("/api/kill", json={}).json()
        self.assertTrue(res["ok"])
        self.assertTrue(res["halted"])
        self.assertGreaterEqual(res["cancelled_pending"], 1)
        self.assertTrue(server.STATE.kill_switch)
        self.assertEqual((_gate.get_approval(aid) or {}).get("status"), "denied")
        server.STATE.kill_switch = False

    def test_mcp_builtin_tools(self) -> None:
        import asyncio as _asyncio

        from mirai_mcp import call_builtin_tool

        info = _asyncio.run(call_builtin_tool("network_info"))
        self.assertTrue(info["ok"])
        self.assertIn("lan_ip", info)
        adb = _asyncio.run(call_builtin_tool("adb_devices"))
        self.assertIn("ok", adb)

    def test_departments_dispatch_requires_workspace_permission(self) -> None:
        import routes_departments as _rd
        from unittest.mock import patch as _patch

        with _patch.object(_rd, "PERMISSION_CHECK", lambda name: False):
            res = self.client.post(
                "/api/departments/youtube/dispatch",
                json={"repo_id": "yt_ig_instagrapi", "args": [], "dry_run": True},
            )
            self.assertEqual(res.status_code, 403)
        with _patch.object(_rd, "PERMISSION_CHECK", lambda name: True):
            res2 = self.client.post("/api/vault/sync")
            self.assertNotEqual(res2.status_code, 403)

    def test_sqlite_pragmas_applied(self) -> None:
        import db_schema

        tmp_db = str(Path(self._tmp_dir.name) / "pragma.db")
        db_schema.init_schema(tmp_db)
        conn = db_schema.connect(tmp_db)
        try:
            self.assertEqual(conn.execute("PRAGMA journal_mode").fetchone()[0].lower(), "wal")
            self.assertEqual(conn.execute("PRAGMA busy_timeout").fetchone()[0], 5000)
            self.assertEqual(conn.execute("PRAGMA foreign_keys").fetchone()[0], 1)
            self.assertEqual(conn.execute("PRAGMA synchronous").fetchone()[0], 1)
        finally:
            conn.close()

    def test_fts_nasty_queries_do_not_crash(self) -> None:
        import vault_db

        tmp_db = str(Path(self._tmp_dir.name) / "fts.db")
        vault_db.init_vault_db(tmp_db)
        vault_db.upsert_node(
            tmp_db,
            {"id": "n1", "kind": "note", "title": "Well-known test", "body": "a well-known fact about robots"},
        )
        for q in ('"unclosed', "a-b-c", "NEAR(", "AND OR NOT", "", "   ", '"""'):
            result = vault_db.search_nodes(tmp_db, q)
            self.assertIsInstance(result, list)
        hits = vault_db.search_nodes(tmp_db, "well-known robots")
        self.assertTrue(hits)

    def test_auto_attempts_order_and_omni_gate(self) -> None:
        import os
        from unittest.mock import patch as _patch

        from mirai_nim import NvidiaNimGateway

        gw = NvidiaNimGateway()
        gw.set_manual_model("auto:free", "auto")
        discovered = {
            "nvidia": ["m/n1", "m/n2", "m/n3", "m/n4"],
            "gemini": ["g1", "g2", "g3"],
            "openrouter_free": ["google/gemma-4-31b-it:free"],
            "omniroute_free": ["ddgw/gpt-5.4-mini"],
        }
        env = {"NVIDIA_API_KEY": "nv", "GEMINI_API_KEY": "gm", "OPENROUTER_API_KEY": "or", "OMNIROUTE_API_KEY": "om"}
        with _patch.dict(os.environ, env):
            off = [a[0] for a in gw._auto_attempts(discovered)]
            self.assertNotIn("omniroute", off)
            self.assertEqual(off[-1], "openrouter")
            with _patch.object(gw, "_omniroute_fallback_enabled", return_value=True):
                on = [a[0] for a in gw._auto_attempts(discovered)]
            self.assertEqual(on[-2:], ["openrouter", "omniroute"])
            self.assertEqual(on[-1], "omniroute")

    def test_health_omits_omniroute_when_flag_off(self) -> None:
        res = self.client.post("/api/providers/health/check").json()
        self.assertTrue(res["ok"])
        self.assertNotIn("omniroute", res["providers"])

    def test_provider_health_gray_without_keys(self) -> None:
        import os
        from unittest.mock import patch as _patch

        env = {k: v for k, v in os.environ.items() if k not in ("NVIDIA_API_KEY", "NVIDIA_NIM_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY")}
        with _patch.dict(os.environ, env, clear=True):
            res = self.client.post("/api/providers/health/check").json()
        self.assertTrue(res["ok"])
        for prov in ("nvidia", "openrouter", "gemini"):
            self.assertEqual(res["providers"][prov]["led"], "gray", prov)

    def test_memory_store_list_delete_roundtrip(self) -> None:
        stored = self.client.post(
            "/api/memory/store",
            json={"key": "coffee_pref", "content": "black coffee, no sugar", "scope": "global"},
        ).json()
        self.assertTrue(stored["ok"])

        listed = self.client.get("/api/memory", params={"scope": "global"}).json()
        self.assertTrue(listed["ok"])
        self.assertTrue(any(m["key"] == "coffee_pref" for m in listed["memories"]))

        deleted = self.client.delete("/api/memory", params={"scope": "global", "key": "coffee_pref"}).json()
        self.assertTrue(deleted["deleted"])
        listed_after = self.client.get("/api/memory", params={"scope": "global"}).json()
        self.assertFalse(any(m["key"] == "coffee_pref" for m in listed_after["memories"]))

    def test_reminders_crud(self) -> None:
        created = self.client.post(
            "/api/reminders",
            json={"text": "Call Alex", "due_at": "2099-01-01T09:00:00"},
        ).json()
        self.assertTrue(created["ok"])
        reminder_id = created["reminder"]["id"]
        self.assertFalse(created["reminder"]["done"])

        listed = self.client.get("/api/reminders").json()
        self.assertTrue(any(r["id"] == reminder_id for r in listed["reminders"]))

        completed = self.client.post(f"/api/reminders/{reminder_id}/complete", json={"done": True}).json()
        self.assertTrue(completed["reminder"]["done"])

        deleted = self.client.delete(f"/api/reminders/{reminder_id}").json()
        self.assertTrue(deleted["deleted"])

    def test_jobs_create_and_run_records_result(self) -> None:
        created = self.client.post(
            "/api/jobs",
            json={"name": "Time check", "kind": "prompt", "prompt": "what time is it", "schedule": "once:2000-01-01T00:00:00"},
        ).json()
        self.assertTrue(created["ok"])
        job_id = created["job"]["id"]

        ran = self.client.post(f"/api/jobs/{job_id}/run").json()
        self.assertTrue(ran["ok"])
        self.assertTrue(ran["job"]["last_run_at"])
        self.assertFalse(ran["job"]["enabled"])  # once-jobs disable after running

    def test_focus_session_lifecycle(self) -> None:
        started = self.client.post("/api/focus/start", json={"minutes": 30, "sites": ["youtube.com"]}).json()
        self.assertTrue(started["ok"])
        self.assertTrue(started["focus"]["active"])
        self.assertEqual(started["focus"]["sites"], ["youtube.com"])

        stopped = self.client.post("/api/focus/stop").json()
        self.assertTrue(stopped["ok"])
        self.assertFalse(stopped["focus"]["active"])

    def test_effort_and_lite_fields_echoed(self) -> None:
        res = self.client.post(
            "/api/agent",
            json={"prompt": "hi", "effort": "extra", "lite": True},
        ).json()
        self.assertTrue(res["ok"])
        self.assertEqual(res["requested_effort"], "extra")
        self.assertTrue(res["lite"])

    def test_channels_agents_stats_endpoints(self) -> None:
        channels = self.client.get("/api/channels").json()
        self.assertTrue(channels["ok"])
        ids = [c["id"] for c in channels["channels"]]
        self.assertIn("telegram", ids)
        self.assertIn("email", ids)
        self.assertIn("calendar", ids)

        agents = self.client.get("/api/agents").json()
        self.assertTrue(any(a["id"] == "code_reviewer" for a in agents["templates"]))

        stats = self.client.get("/api/stats/overview").json()
        self.assertTrue(stats["ok"])
        self.assertIn("tokens", stats)
        self.assertIn("jobs_total", stats)

        server.STATE.permissions["workspace_read"] = False
        email = self.client.post("/api/channels/email/check").json()
        self.assertFalse(email["ok"])

    def test_voice_pilot_browser_gates(self) -> None:
        server.STATE.permissions["voice_audio"] = False
        denied = self.client.post("/api/voice/wake/start").json()
        self.assertFalse(denied["ok"])

        status = self.client.get("/api/voice/status").json()
        self.assertTrue(status["ok"])
        self.assertIn("wake", status)
        self.assertEqual(status["default_mode"], "no-mic")

        server.STATE.permissions["device_control"] = False
        pilot = self.client.get("/api/pilot/controls").json()
        self.assertFalse(pilot["ok"])

        server.STATE.permissions["browser_automation"] = False
        fetch = self.client.post("/api/browser/fetch", json={"url": "notaurl"}).json()
        self.assertFalse(fetch["ok"])

    def test_shortcuts_directory(self) -> None:
        res = self.client.get("/api/shortcuts").json()
        self.assertTrue(res["ok"])
        ids = [s["id"] for s in res["shortcuts"]]
        for expected in ("vision", "voice", "memory", "routines", "palette", "companion"):
            self.assertIn(expected, ids)
        for link in res["shortcuts"]:
            self.assertTrue(link["path"].startswith("?go="))

    def test_agent_route_ignores_client_supplied_nvidia_key(self) -> None:
        from unittest.mock import AsyncMock

        fake_result = {"body": "Server-configured inference only.", "steps": []}
        with patch.object(server, "NVIDIA_API_KEY", ""), patch.object(
            server, "run_mirai_intelligence", new=AsyncMock(return_value=fake_result)
        ) as run_agent:
            response = self.client.post(
                "/api/agent",
                headers={"X-Nvidia-Key": "nvapi-test-token"},
                json={"prompt": "Say hello."},
            )

        self.assertTrue(response.json()["ok"])
        self.assertEqual(run_agent.await_args.kwargs["default_api_key"], "")

    def test_device_route_requires_confirmation_and_respects_permission(self) -> None:
        direct = self.client.post("/api/device", json={"action": "open_app", "target": "notepad"}).json()
        self.assertFalse(direct["ok"])
        self.assertTrue(direct["requires_confirmation"])

        token = server.STATE.issue_confirmation(
            "device_control", {"action": "open_app", "target": "notepad"}
        )["token"]
        self.assertGreaterEqual(len(token), 40)
        server.STATE.permissions["device_control"] = False
        denied = self.client.post("/confirm", json={"token": token, "approve": True}).json()
        self.assertFalse(denied["ok"])
        self.assertIn("turned off", denied["error"])

    def test_agent_request_limits_bound_prompt_and_context(self) -> None:
        oversized_prompt = self.client.post("/api/agent", json={"prompt": "x" * 32_001})
        oversized_history = self.client.post(
            "/api/agent",
            json={"prompt": "hello", "history": [{"role": "user", "text": "x"}] * 9},
        )
        self.assertEqual(oversized_prompt.status_code, 422)
        self.assertEqual(oversized_history.status_code, 422)

    def test_request_body_byte_limit_rejects_large_json(self) -> None:
        payload = b'{"prompt":"' + (b"x" * (server.MAX_REQUEST_BODY_BYTES + 1)) + b'"}'
        response = self.client.post(
            "/api/agent",
            content=payload,
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(response.status_code, 413)

    def test_sensitive_tools_respect_default_denials(self) -> None:
        state = mi.MiraiStateStore(
            memory=MiraiMemoryStore(Path(self._tmp_dir.name) / "denied_memory.db")
        )
        self.assertFalse(state.get_permissions()["workspace_read"])
        self.assertFalse(state.get_permissions()["device_control"])

        denied = asyncio.run(mi._dispatch_nim_tool("workspace_list_files", "{}", state, []))
        self.assertFalse(denied["ok"])
        self.assertIn("turned off", denied["error"])

        server.STATE.update_permissions({key: False for key in mi.DEFAULT_PERMISSIONS})
        blocked_action = self.client.post("/api/agent", json={"prompt": "open notepad"}).json()
        self.assertIsNone(blocked_action["pending_confirmation"])
        self.assertEqual(blocked_action["verification"]["status"], "blocked")
        self.assertIsNone(self.client.get("/health").json()["telemetry"])

        denied_search = self.client.get("/api/search", params={"q": "latest news"}).json()
        self.assertIn("turned off", denied_search["error"])

    def test_backend_network_gate_and_optional_bearer_token(self) -> None:
        remote = TestClient(server.app, client=("203.0.113.25", 50001))
        loopback_only = remote.get("/health")
        self.assertEqual(loopback_only.status_code, 403)

        with patch.dict("os.environ", {"MIRAI_API_TOKEN": "mirai-test-bearer-token"}):
            missing_token = remote.get("/health")
            accepted = remote.get(
                "/health",
                headers={"Authorization": "Bearer mirai-test-bearer-token"},
            )
        self.assertEqual(missing_token.status_code, 401)
        self.assertEqual(accepted.status_code, 200)

    def test_cors_allows_local_ui_and_playwright_origins_only(self) -> None:
        for origin in (
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:5199",
            "http://127.0.0.1:5199",
        ):
            with self.subTest(origin=origin):
                response = self.client.options(
                    "/health",
                    headers={
                        "Origin": origin,
                        "Access-Control-Request-Method": "GET",
                    },
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.headers.get("access-control-allow-origin"), origin)

        blocked = self.client.options(
            "/health",
            headers={
                "Origin": "https://untrusted.example",
                "Access-Control-Request-Method": "GET",
            },
        )
        self.assertEqual(blocked.status_code, 400)
        self.assertNotIn("access-control-allow-origin", blocked.headers)

    def test_zero_tool_or_key_hint_leakage_offline(self) -> None:
        with (
            patch.object(mi, "search_live_news", new=AsyncMock(return_value=[])),
            patch.object(mi, "search_hacker_news", new=AsyncMock(return_value=[])),
            patch.object(mi, "search_wikipedia", new=AsyncMock(return_value=None)),
        ):
            res = self.client.post(
                "/chat",
                json={"message": "[Identity: You are MIRAI. The user's name is Sam;]\nexplain gravity"},
            ).json()
        self.assertTrue(res["ok"])
        low = res["reply"].lower()
        self.assertNotIn("gemini", low)
        self.assertNotIn("api_key", low)
        self.assertNotIn("nvidia_api_key", low)
        self.assertNotIn("backend/.env", low)

    def test_tts_normalization_and_endpoint(self) -> None:
        spoken = prepare_spoken_text("Here is **your** code:\n```python\nprint(1)\n```\nCheck https://example.com/docs")
        self.assertNotIn("**", spoken)
        self.assertNotIn("print(1)", spoken)
        self.assertIn("I have shared the code below", spoken)

        with patch("server.synthesize_speech", new=AsyncMock(return_value=(b"ID3FAKEAUDIO", "audio/mpeg"))):
            tts_res = self.client.post("/tts", json={"text": "Hello from Mirai"})
        self.assertEqual(tts_res.status_code, 200)
        self.assertEqual(tts_res.headers["content-type"], "audio/mpeg")
        self.assertEqual(tts_res.content, b"ID3FAKEAUDIO")

        with patch("server.synthesize_speech", new=AsyncMock(return_value=(b"RIFFF", "audio/wav"))) as mock_tts:
            gemini_res = self.client.post("/tts", json={"text": "Hello from Mirai", "provider": "gemini"})
        self.assertEqual(gemini_res.status_code, 200)
        self.assertEqual(gemini_res.headers["content-type"], "audio/wav")
        self.assertEqual(mock_tts.call_args.kwargs.get("provider"), "gemini")

    def test_health_nim_models_and_consent_gate(self) -> None:
        h = self.client.get("/health").json()
        self.assertEqual(h["engine"], "mirai-nim-moa-v4")
        self.assertIn("nim_base_url", h)
        self.assertEqual(h["memory_entries"], 0)

        models_res = self.client.get("/api/nim/models").json()
        self.assertTrue(models_res["ok"])
        self.assertIn("fable", models_res["role_chains"])

        gated = self.client.post("/api/agent", json={"prompt": "open notepad"}).json()
        token = gated["pending_confirmation"]["token"]
        with patch.object(
            mi,
            "execute_allowlisted_device_action",
            return_value={"ok": True, "spoken": "Launching notepad."},
        ) as mock_exec:
            ok_res = self.client.post("/confirm", json={"token": token, "approve": True}).json()
        self.assertTrue(ok_res["ok"])
        mock_exec.assert_called_once_with("open_app", "notepad")

    def test_five_personas_day_planner_and_skills_registry(self) -> None:
        """Verify all 5 personas respond distinctly and day planner never dumps irrelevant Wikipedia."""
        for p_id in ("casual", "kawaii", "sarcastic", "logical", "professional"):
            hi_res = self.client.post(
                "/api/agent",
                json={"prompt": "hi", "user_name": "Vasu", "persona": p_id},
            ).json()
            self.assertTrue(hi_res["ok"])
            self.assertEqual(hi_res["persona"], p_id)

        kawaii_res = self.client.post("/api/agent", json={"prompt": "hi", "user_name": "Vasu", "persona": "kawaii"}).json()
        sarcastic_res = self.client.post("/api/agent", json={"prompt": "hi", "user_name": "Vasu", "persona": "sarcastic"}).json()
        self.assertNotEqual(kawaii_res["reply"], sarcastic_res["reply"])

        with (
            patch.object(mi, "search_wikipedia", new=AsyncMock(return_value={"title": "Irrelevant", "extract": "Hymn", "url": "https://example.com"})) as mock_wiki,
            patch.object(mi, "get_nim_api_key", return_value=""),
        ):
            plan_res = self.client.post(
                "/api/agent",
                json={"prompt": "Help me plan my day", "user_name": "Vasu", "persona": "logical"},
            ).json()
        self.assertTrue(plan_res["ok"])
        self.assertNotIn("Irrelevant", plan_res["reply"])
        self.assertIn("Execution Protocol", plan_res["reply"])
        mock_wiki.assert_not_called()

        skills_res = self.client.get("/api/skills").json()
        self.assertTrue(skills_res["ok"])
        self.assertIn("skills", skills_res)
        self.assertTrue(all(set(skill).issubset({"id", "name", "description", "source"}) for skill in skills_res["skills"]))
        self.assertNotIn('"path":', json.dumps(skills_res["skills"]).lower())
        self.assertTrue(skills_res["security_summary"]["ok"])

    def test_permission_gateways_endpoint(self) -> None:
        """Verify /api/permissions GET, per-gateway toggle, and grant_all."""
        initial = self.client.get("/api/permissions").json()
        self.assertTrue(initial["ok"])
        self.assertIn("device_control", initial["permissions"])

        toggled = self.client.post(
            "/api/permissions",
            json={"permissions": {"browser_automation": False}},
        ).json()
        self.assertTrue(toggled["ok"])
        self.assertFalse(toggled["permissions"]["browser_automation"])

        granted = self.client.post("/api/permissions", json={"grant_all": True}).json()
        self.assertTrue(granted["ok"])
        self.assertTrue(all(granted["permissions"].values()))

    def test_token_optimization_and_endpoint(self) -> None:
        """Verify tiktoken budgeting, bm25s chunk selection, and /api/tokens."""
        from mirai_token_optimizer import optimize_messages, select_relevant_chunks

        bloated = [
            {"role": "system", "content": "You are MIRAI.    \n\n\n\nFollow rules."},
            {"role": "user", "content": "Old irrelevant turn " * 120},
            {"role": "user", "content": "Explain    token    budgeting cleanly."},
        ]
        pruned, meta = optimize_messages(bloated, max_input_tokens=80)
        self.assertLess(meta["tokens_after"], meta["tokens_before"])
        self.assertGreater(meta["tokens_saved"], 0)
        self.assertEqual(pruned[-1]["content"], "Explain token budgeting cleanly.")

        top = select_relevant_chunks(
            "weather forecast tokyo",
            ["unrelated css padding rules", "Tokyo weather temperature and wind", "sql schema migration notes"],
            top_k=1,
        )
        self.assertEqual(len(top), 1)
        self.assertIn("Tokyo", top[0])

        stats = self.client.get("/api/tokens").json()
        self.assertTrue(stats["ok"])
        self.assertTrue(stats["tiktoken_active"])
        self.assertTrue(stats["bm25s_active"])

    def test_brain_graph_routes_gate_and_cors(self) -> None:
        """Verify brain nodes/graph CRUD, workspace_read gating, and PATCH/DELETE CORS."""
        from mirai_brain_store import MiraiBrainStore

        tmp_brain = MiraiBrainStore(Path(self._tmp_dir.name) / "test_brain.db")
        with patch.object(server, "brain", tmp_brain):
            created = self.client.post("/api/nodes", json={"kind": "note", "title": "Spec", "body": "[[Obsidian]]"})
            self.assertEqual(created.status_code, 200)
            node_id = created.json()["stored"]["id"]

            fallback = self.client.post("/api/graph", json={"key": "layout", "data": {"x": 10}})
            self.assertEqual(fallback.status_code, 200)
            self.assertTrue(fallback.json()["ok"])

            fallback_update = self.client.post("/api/graph", json={"key": "layout", "data": {"x": 20}})
            self.assertEqual(fallback_update.status_code, 200)

            deleted = self.client.delete(f"/api/nodes/{node_id}")
            self.assertEqual(deleted.status_code, 200)

            self.client.post("/api/permissions", json={"permissions": {"workspace_read": False}})
            denied = self.client.get("/api/nodes")
            self.assertEqual(denied.status_code, 403)

        cors = self.client.options(
            "/api/memory",
            headers={"Origin": "http://127.0.0.1:8011", "Access-Control-Request-Method": "DELETE"},
        )
        self.assertEqual(cors.status_code, 200)
        self.assertIn("DELETE", cors.headers.get("access-control-allow-methods", ""))
        self.assertIn("PATCH", cors.headers.get("access-control-allow-methods", ""))


    def test_codex_tools_default_denied_and_approval_flow(self) -> None:
        import mirai_codex

        root = Path(self._tmp_dir.name) / "codex_root"
        (root / "src").mkdir(parents=True)
        (root / "src" / "app.py").write_text("def greet():\n    return 'hi'\n", encoding="utf-8")
        state = mi.MiraiStateStore(memory=MiraiMemoryStore(Path(self._tmp_dir.name) / "codex_mem.db"))
        edit_args = {"path": "src/app.py", "old_string": "'hi'", "new_string": "'bye'"}
        write_args = {"path": "src/new.py", "content": "print('new')\n"}

        # Default: workspace_read is OFF, so the Codex tools stay inert.
        denied = asyncio.run(
            mi._dispatch_nim_tool("workspace_edit_file", json.dumps(edit_args), state, [])
        )
        self.assertFalse(denied["ok"])
        self.assertIn("permission", denied["error"])

        state.update_permissions({"workspace_read": True})
        server.STATE.update_permissions({"workspace_read": True})
        with patch.object(mirai_codex, "WORKSPACE_ROOT", root):
            # Secret files and traversal are refused before any confirmation exists.
            secret = asyncio.run(
                mi._dispatch_nim_tool(
                    "workspace_write_file", json.dumps({"path": ".env", "content": "X=1"}), state, []
                )
            )
            self.assertFalse(secret["ok"])
            traversal = asyncio.run(
                mi._dispatch_nim_tool(
                    "workspace_write_file", json.dumps({"path": "../outside.txt", "content": "no"}), state, []
                )
            )
            self.assertFalse(traversal["ok"])

            pending: list[dict] = []
            plan = asyncio.run(
                mi._dispatch_nim_tool("workspace_edit_file", json.dumps(edit_args), state, [], pending)
            )
            self.assertTrue(plan.get("requires_confirmation"), plan)
            self.assertEqual(len(pending), 1)
            preview = pending[0]
            self.assertEqual(preview["tool"], "workspace_edit_file")
            self.assertEqual(preview["args"]["path"], "src/app.py")
            self.assertNotIn("old_string", preview["args"])  # compact approval card payload
            self.assertIn("'hi'", (root / "src" / "app.py").read_text(encoding="utf-8"))

            # Only one approval request may be outstanding per reply.
            second = asyncio.run(
                mi._dispatch_nim_tool("workspace_write_file", json.dumps(write_args), state, [], pending)
            )
            self.assertFalse(second["ok"])
            self.assertIn("already pending", second["error"])
            self.assertEqual(len(pending), 1)

            # Revoking the permission before approval blocks execution.
            token = preview["token"]
            state.permissions["workspace_read"] = False
            refused = state.resolve_confirmation(token, True)
            self.assertFalse(refused["ok"])
            self.assertIn("permission", refused["error"].lower())
            state.permissions["workspace_read"] = True
            self.assertIn("'hi'", (root / "src" / "app.py").read_text(encoding="utf-8"))

            # Approve through the existing /confirm route -> edit runs, diff returned.
            pending_a: list[dict] = []
            asyncio.run(
                mi._dispatch_nim_tool("workspace_edit_file", json.dumps(edit_args), server.STATE, [], pending_a)
            )
            approved = self.client.post(
                "/confirm", json={"token": pending_a[0]["token"], "approve": True}
            ).json()
            self.assertTrue(approved["ok"], approved)
            self.assertTrue(approved["approved"])
            self.assertEqual(approved["tool"], "workspace_edit_file")
            self.assertIn("+    return 'bye'", approved["diff"])
            self.assertIn("'bye'", (root / "src" / "app.py").read_text(encoding="utf-8"))

            # Deny leaves the workspace untouched.
            pending_d: list[dict] = []
            asyncio.run(
                mi._dispatch_nim_tool("workspace_write_file", json.dumps(write_args), server.STATE, [], pending_d)
            )
            denied_confirm = self.client.post(
                "/confirm", json={"token": pending_d[0]["token"], "approve": False}
            ).json()
            self.assertFalse(denied_confirm["approved"])
            self.assertFalse((root / "src" / "new.py").exists())

            # Approve a new-file write -> created with exact content.
            pending_w: list[dict] = []
            asyncio.run(
                mi._dispatch_nim_tool("workspace_write_file", json.dumps(write_args), server.STATE, [], pending_w)
            )
            ok_write = self.client.post(
                "/confirm", json={"token": pending_w[0]["token"], "approve": True}
            ).json()
            self.assertTrue(ok_write["ok"], ok_write)
            self.assertTrue(ok_write["created"])
            self.assertEqual((root / "src" / "new.py").read_text(encoding="utf-8"), "print('new')\n")

            # Ambiguous edits are rejected at plan time (no approval card issued).
            pending_amb: list[dict] = []
            ambiguous = asyncio.run(
                mi._dispatch_nim_tool(
                    "workspace_edit_file",
                    json.dumps({"path": "src/app.py", "old_string": "e", "new_string": "E"}),
                    server.STATE,
                    [],
                    pending_amb,
                )
            )
            self.assertFalse(ambiguous["ok"])
            self.assertIn("appears", ambiguous["error"])
            self.assertEqual(pending_amb, [])

    def test_codex_run_command_policy_and_approval(self) -> None:
        import mirai_codex

        root = Path(self._tmp_dir.name) / "cmd_root"
        root.mkdir()
        (root / "ok.py").write_text("x = 1\n", encoding="utf-8")
        server.STATE.update_permissions({"workspace_read": True})
        with patch.object(mirai_codex, "WORKSPACE_ROOT", root):
            # Read-only verification commands run immediately (no approval card).
            safe = asyncio.run(
                mi._dispatch_nim_tool(
                    "run_command", json.dumps({"command": "python -m py_compile ok.py"}), server.STATE, []
                )
            )
            self.assertTrue(safe["ok"], safe)
            self.assertEqual(safe["exit_code"], 0)
            self.assertEqual(safe["mode"], "safe")

            # Destructive / secret / network push commands are hard-blocked.
            for bad in (
                "rm -rf /",
                "git push origin main",
                "cat .env",
                'powershell -Command "Remove-Item -Recurse ."',
            ):
                blocked = asyncio.run(
                    mi._dispatch_nim_tool("run_command", json.dumps({"command": bad}), server.STATE, [])
                )
                self.assertFalse(blocked["ok"], bad)
                self.assertTrue(blocked.get("blocked"), blocked)

            # Shell chaining disqualifies the safe allowlist -> needs approval.
            pending: list[dict] = []
            chained = asyncio.run(
                mi._dispatch_nim_tool(
                    "run_command",
                    json.dumps({"command": "python -m py_compile ok.py & echo hi"}),
                    server.STATE,
                    [],
                    pending,
                )
            )
            self.assertTrue(chained.get("requires_confirmation"), chained)
            self.assertEqual(len(pending), 1)
            self.assertIn("echo hi", pending[0]["args"]["command"])

            # Git mutations other than diff/log/status and path escapes are NOT safe-mode.
            for needs_ok in (
                "git branch -m other",
                "git diff --no-index a b",
                "python -m pytest ../outside",
            ):
                mode, payload = mirai_codex.classify_command(needs_ok)
                self.assertEqual(mode, "approval", f"{needs_ok} -> {mode} {payload}")
            self.assertEqual(mirai_codex.classify_command("git branch --show-current")[0], "safe")
            self.assertEqual(mirai_codex.classify_command("git status --short")[0], "safe")

            # Non-allowlisted command requires approval, then runs on /confirm.
            pending2: list[dict] = []
            plan = asyncio.run(
                mi._dispatch_nim_tool(
                    "run_command",
                    json.dumps({"command": "Write-Output codex-ok"}),
                    server.STATE,
                    [],
                    pending2,
                )
            )
            self.assertTrue(plan.get("requires_confirmation"), plan)
            approved = self.client.post(
                "/confirm", json={"token": pending2[0]["token"], "approve": True}
            ).json()
            self.assertTrue(approved["ok"], approved)
            self.assertIn("codex-ok", approved["stdout"])

    def test_codex_git_status_diff_commit_flow(self) -> None:
        import shutil as _shutil
        import subprocess as _sp
        import mirai_codex

        if not _shutil.which("git"):
            self.skipTest("git not available")
        root = Path(self._tmp_dir.name) / "git_root"
        root.mkdir()

        def _git(*args: str) -> str:
            proc = _sp.run(["git", *args], cwd=str(root), capture_output=True, text=True, timeout=20)
            self.assertEqual(proc.returncode, 0, proc.stderr + proc.stdout)
            return proc.stdout

        _git("init", "-q")
        _git("config", "user.email", "mirai-test@example.invalid")
        _git("config", "user.name", "Mirai Test")
        _git("config", "commit.gpgsign", "false")
        (root / "app.py").write_text("value = 1\n", encoding="utf-8")
        _git("add", "--", "app.py")
        _git("commit", "-q", "-m", "Initial commit")
        (root / "app.py").write_text("value = 2\n", encoding="utf-8")
        (root / "notes.txt").write_text("draft\n", encoding="utf-8")

        server.STATE.update_permissions({"workspace_read": True})
        with patch.object(mirai_codex, "WORKSPACE_ROOT", root):
            status = asyncio.run(mi._dispatch_nim_tool("git_status", "{}", server.STATE, []))
            self.assertTrue(status["ok"], status)
            self.assertTrue(any("app.py" in c for c in status["changes"]), status["changes"])
            self.assertTrue(any("notes.txt" in c for c in status["changes"]), status["changes"])

            diff = asyncio.run(
                mi._dispatch_nim_tool("git_diff", json.dumps({"path": "app.py"}), server.STATE, [])
            )
            self.assertTrue(diff["ok"], diff)
            self.assertIn("-value = 1", diff["diff"])
            self.assertIn("+value = 2", diff["diff"])

            log = asyncio.run(mi._dispatch_nim_tool("git_log", json.dumps({"limit": 5}), server.STATE, []))
            self.assertIn("Initial commit", "\n".join(log["commits"]))

            pending: list[dict] = []
            plan = asyncio.run(
                mi._dispatch_nim_tool(
                    "git_commit",
                    json.dumps({"message": "Update app value", "paths": ["app.py"]}),
                    server.STATE,
                    [],
                    pending,
                )
            )
            self.assertTrue(plan.get("requires_confirmation"), plan)
            approved = self.client.post(
                "/confirm", json={"token": pending[0]["token"], "approve": True}
            ).json()
            self.assertTrue(approved["ok"], approved)
            self.assertIn("Update app value", approved["summary"])

            log2 = asyncio.run(mi._dispatch_nim_tool("git_log", json.dumps({"limit": 5}), server.STATE, []))
            self.assertIn("Update app value", "\n".join(log2["commits"]))
            status2 = asyncio.run(mi._dispatch_nim_tool("git_status", "{}", server.STATE, []))
            self.assertIn("?? notes.txt", status2["changes"])
            self.assertNotIn("app.py", "\n".join(status2["changes"]))

    def test_codex_edit_through_agent_loop_returns_pending_confirmation(self) -> None:
        import mirai_codex

        root = Path(self._tmp_dir.name) / "loop_root"
        root.mkdir()
        (root / "greet.py").write_text("print('hello')\n", encoding="utf-8")
        calls = {"n": 0}

        async def fake_nim_chat(*, api_key, role, messages, tools=None, **kwargs):
            calls["n"] += 1
            if calls["n"] == 1:
                return {
                    "model": "codex-test-model",
                    "content": "",
                    "tool_calls": [
                        {
                            "id": "tc_edit_1",
                            "type": "function",
                            "function": {
                                "name": "mirai_execute",
                                "arguments": json.dumps(
                                    {
                                        "tool": "workspace_edit_file",
                                        "args": {
                                            "path": "greet.py",
                                            "old_string": "'hello'",
                                            "new_string": "'hey'",
                                        },
                                    }
                                ),
                            },
                        }
                    ],
                }
            return {
                "model": "codex-test-model",
                "content": "Tap Approve to apply the greeting edit.",
                "tool_calls": [],
            }

        server.STATE.update_permissions({"workspace_read": True})
        with patch.object(mirai_codex, "WORKSPACE_ROOT", root), patch.object(
            server, "NVIDIA_API_KEY", "nvapi-test-token"
        ), patch.object(server.STATE.nim, "chat_completion", side_effect=fake_nim_chat):
            res = self.client.post("/api/agent", json={"prompt": "Fix the typo in greet.py"}).json()
            self.assertTrue(res["ok"], res)
            pending = res["pending_confirmation"]
            self.assertIsNotNone(pending, res)
            self.assertEqual(pending["tool"], "workspace_edit_file")
            self.assertEqual(pending["args"]["path"], "greet.py")
            self.assertEqual(res["verification"]["status"], "awaiting_consent")
            self.assertIn("'hello'", (root / "greet.py").read_text(encoding="utf-8"))
            confirmed = self.client.post(
                "/confirm", json={"token": pending["token"], "approve": True}
            ).json()
            self.assertTrue(confirmed["ok"], confirmed)
            self.assertIn("'hey'", (root / "greet.py").read_text(encoding="utf-8"))

        # Code Mode search exposes the new coding tools.
        from mirai_code_mode import search_tool_catalog

        edit_hits = [m["tool"] for m in search_tool_catalog(mi.MIRAI_TOOL_SCHEMAS, "edit file", 6)]
        self.assertIn("workspace_edit_file", edit_hits)
        cmd_hits = [m["tool"] for m in search_tool_catalog(mi.MIRAI_TOOL_SCHEMAS, "run command shell", 6)]
        self.assertIn("run_command", cmd_hits)
        git_hits = [m["tool"] for m in search_tool_catalog(mi.MIRAI_TOOL_SCHEMAS, "git diff commit", 6)]
        self.assertIn("git_commit", git_hits)


if __name__ == "__main__":
    unittest.main()

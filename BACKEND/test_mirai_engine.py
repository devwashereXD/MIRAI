"""Comprehensive verification suite for MIRAI Dual-Mode NVIDIA NIM MoA Harness."""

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
        server.STATE = mi.MiraiStateStore(memory=MiraiMemoryStore(self._db_path))
        self.client = TestClient(server.app)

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
                    "model": "deepseek-ai/deepseek-v3.2",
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
                    "model": "deepseek-ai/deepseek-v3.2",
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
                "model": "deepseek-ai/deepseek-v3.2",
                "content": "Using run_sandboxed_check: server.py is valid and (18 * 4) + 8 = 80.",
                "tool_calls": [],
            }

        with patch.object(server.STATE.nim, "chat_completion", side_effect=fake_nim_chat):
            res = self.client.post(
                "/api/agent",
                headers={"X-Nvidia-Key": "nvapi-test-token"},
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

        with patch("server.synthesize_speech_mp3", new=AsyncMock(return_value=b"ID3FAKEAUDIO")):
            tts_res = self.client.post("/tts", json={"text": "Hello from Mirai"})
        self.assertEqual(tts_res.status_code, 200)
        self.assertEqual(tts_res.headers["content-type"], "audio/mpeg")
        self.assertEqual(tts_res.content, b"ID3FAKEAUDIO")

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

        with patch.object(mi, "search_wikipedia", new=AsyncMock(return_value={"title": "Irrelevant", "extract": "Hymn", "url": "https://example.com"})) as mock_wiki:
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


if __name__ == "__main__":
    unittest.main()

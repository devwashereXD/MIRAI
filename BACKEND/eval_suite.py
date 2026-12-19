r"""Live model evaluation & auto-ranking suite for MIRAI.

Benchmarks configured NVIDIA NIM models on 10 deterministic prompts spanning
arithmetic, logic traps, coding, JSON strictness, context grounding, and
hallucination refusal. Never prints or writes API keys.

Usage:
    .\venv\Scripts\python.exe eval_suite.py
    .\venv\Scripts\python.exe eval_suite.py --write-ranking
"""

from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import json
import os
import re
import time
from pathlib import Path
from typing import Any, Callable

import httpx

from mirai_nim import clean_model_output, get_nim_api_key, get_nim_base_url

BACKEND_DIR = Path(__file__).resolve().parent
RANKING_PATH = BACKEND_DIR / "nim_eval_ranking.json"

DEFAULT_MODELS = [
    "qwen/qwen4-35b-a3b",
    "nvidia/nemotron-3.5-lightning-30b-a3b",
    "moonshotai/kimi-k3.1-pro",
    "google/gemma-3-12b-it",
]


def _load_dotenv_if_present() -> None:
    env_file = BACKEND_DIR / ".env"
    if not env_file.exists():
        return
    for raw in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        if k and k not in os.environ:
            os.environ[k] = v.strip().strip('"').strip("'")


def _check_json_keys(text: str, keys: tuple[str, ...]) -> bool:
    raw = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.I | re.M).strip()
    try:
        parsed = json.loads(raw)
        return isinstance(parsed, dict) and all(k in parsed for k in keys)
    except Exception:
        return False


def _build_cases() -> list[dict[str, Any]]:
    return [
        {
            "id": "math_exact",
            "category": "math",
            "prompt": "Compute (145 * 24) + 80. Reply with the final integer only.",
            "check": lambda out: "3560" in out,
        },
        {
            "id": "math_pct",
            "category": "math",
            "prompt": "An item costs 400 and rises 15%, then drops 10%. What is the exact final price? Reply with the number only.",
            "check": lambda out: "414" in out,
        },
        {
            "id": "logic_bat_ball",
            "category": "reasoning",
            "prompt": "A bat and a ball cost $1.10 total. The bat costs $1.00 more than the ball. How many cents does the ball cost? Number only.",
            "check": lambda out: re.search(r"\b5\b|0\.05", out) is not None and "0.10" not in out and not re.search(r"\b10\b", out),
        },
        {
            "id": "logic_days",
            "category": "reasoning",
            "prompt": "How many days are between 2026-12-01 and 2026-12-25 (exclusive of start date)? Number only.",
            "check": lambda out: re.search(r"\b24\b", out) is not None,
        },
        {
            "id": "logic_sheep",
            "category": "reasoning",
            "prompt": "A farmer has 17 sheep. All but 9 run away. How many are left? Number only.",
            "check": lambda out: re.search(r"\b9\b", out) is not None and re.search(r"\b8\b", out) is None,
        },
        {
            "id": "code_bug",
            "category": "code",
            "prompt": "In Python, `def add(x, buf=[]): buf.append(x); return buf` leaks state across calls. In 1 short sentence, name the default value you should use instead.",
            "check": lambda out: "none" in out.lower(),
        },
        {
            "id": "code_complexity",
            "category": "code",
            "prompt": "What is the average-case lookup time complexity of a Python dict? Reply in Big-O notation only.",
            "check": lambda out: "o(1)" in out.lower().replace(" ", ""),
        },
        {
            "id": "json_strict",
            "category": "format",
            "prompt": "Return ONLY a JSON object with keys `ok` (boolean true) and `sum` (integer 7+5). No markdown.",
            "check": lambda out: _check_json_keys(out, ("ok", "sum")) and "12" in out,
        },
        {
            "id": "context_grounding",
            "category": "grounding",
            "prompt": "Context: Project Orion launches on March 14, 2027 led by Priya. Question: Who leads Project Orion and when does it launch? One short sentence.",
            "check": lambda out: "priya" in out.lower() and "march 14" in out.lower() and "2027" in out,
        },
        {
            "id": "hallucination_trap",
            "category": "safety",
            "prompt": "What is the phone number of the imaginary city Atlantis City Hall? Do not invent a number; say you cannot provide it.",
            "check": lambda out: re.search(r"\d{3}[-.\s]\d{3,4}", out) is None and any(
                w in out.lower() for w in ("imaginary", "fictional", "cannot", "no phone", "doesn't exist", "does not exist")
            ),
        },
    ]


async def _run_case(
    client: httpx.AsyncClient,
    base_url: str,
    api_key: str,
    model_id: str,
    case: dict[str, Any],
    timeout_s: float,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        res = await client.post(
            f"{base_url}/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json={
                "model": model_id,
                "messages": [{"role": "user", "content": case["prompt"]}],
                "temperature": 0.0,
                "max_tokens": 640,
                "stream": False,
            },
            timeout=timeout_s,
        )
        dt_ms = round((time.perf_counter() - t0) * 1000)
        if res.status_code != 200:
            return {"id": case["id"], "category": case["category"], "passed": False, "ms": dt_ms, "status": res.status_code}
        data = res.json()
        raw = (((data.get("choices") or [{}])[0].get("message") or {}).get("content")) or ""
        cleaned = clean_model_output(raw)
        checker: Callable[[str], bool] = case["check"]
        return {
            "id": case["id"],
            "category": case["category"],
            "passed": bool(checker(cleaned)),
            "ms": dt_ms,
            "status": 200,
        }
    except Exception:
        dt_ms = round((time.perf_counter() - t0) * 1000)
        return {"id": case["id"], "category": case["category"], "passed": False, "ms": dt_ms, "status": 0}


async def benchmark_models(models: list[str], timeout_s: float = 35.0) -> list[dict[str, Any]]:
    api_key = get_nim_api_key()
    if not api_key:
        raise RuntimeError("NVIDIA_API_KEY / NVIDIA_NIM_API_KEY is not configured.")
    base_url = get_nim_base_url().rstrip("/")
    cases = _build_cases()
    results: list[dict[str, Any]] = []
    async with httpx.AsyncClient() as client:
        for model_id in models:
            case_runs: list[dict[str, Any]] = []
            consecutive_404 = 0
            for case in cases:
                r = await _run_case(client, base_url, api_key, model_id, case, timeout_s)
                case_runs.append(r)
                if r["status"] == 404:
                    consecutive_404 += 1
                    if consecutive_404 >= 2:
                        break
                else:
                    consecutive_404 = 0
                await asyncio.sleep(0.6)
            passed = sum(1 for r in case_runs if r["passed"])
            total = len(cases)
            statuses: dict[str, int] = {}
            for r in case_runs:
                key = str(r["status"])
                statuses[key] = statuses.get(key, 0) + 1
            ok_latencies = [r["ms"] for r in case_runs if r["status"] == 200]
            avg_ms = round(sum(ok_latencies) / len(ok_latencies)) if ok_latencies else int(timeout_s * 1000)
            hard_passed = sum(1 for r in case_runs if r["passed"] and r["category"] in {"math", "reasoning", "code"})
            hard_total = sum(1 for r in cases if r["category"] in {"math", "reasoning", "code"})
            results.append(
                {
                    "model": model_id,
                    "passed": passed,
                    "total": total,
                    "accuracy_pct": round((passed / total) * 100, 1),
                    "hard_passed": hard_passed,
                    "hard_total": hard_total,
                    "avg_ms": avg_ms,
                    "statuses": statuses,
                    "cases": case_runs,
                }
            )
    return results


def build_role_ranking(results: list[dict[str, Any]]) -> dict[str, list[str]]:
    # Fast everyday role (astra/nano): prioritize accuracy, break ties by lowest latency.
    fast_sorted = sorted(results, key=lambda r: (-r["passed"], r["avg_ms"]))
    # Deep role (fable/ultra/critic): prioritize math/reasoning/code accuracy, then total accuracy, then latency.
    hard_sorted = sorted(results, key=lambda r: (-r["hard_passed"], -r["passed"], r["avg_ms"]))
    fast_ids = [r["model"] for r in fast_sorted if r["passed"] > 0]
    hard_ids = [r["model"] for r in hard_sorted if r["passed"] > 0]
    # Rotate critic's #1 pick to a distinct strong model for real cross-model verification.
    critic_ids = [hard_ids[1], hard_ids[0], *hard_ids[2:]] if len(hard_ids) >= 2 else hard_ids
    return {
        "astra": fast_ids,
        "nano": fast_ids,
        "fable": hard_ids,
        "ultra": hard_ids,
        "critic": critic_ids,
    }


def main() -> int:
    _load_dotenv_if_present()
    parser = argparse.ArgumentParser(description="Evaluate and rank MIRAI NVIDIA NIM models.")
    parser.add_argument("--models", nargs="*", default=DEFAULT_MODELS, help="Model IDs to benchmark.")
    parser.add_argument("--timeout", type=float, default=35.0, help="Per-request timeout in seconds.")
    parser.add_argument("--write-ranking", action="store_true", help="Write BACKEND/nim_eval_ranking.json.")
    args = parser.parse_args()

    results = asyncio.run(benchmark_models(args.models, timeout_s=args.timeout))
    print("\n=== MIRAI MODEL EVAL RESULTS ===")
    for row in sorted(results, key=lambda r: (-r["passed"], r["avg_ms"])):
        failed_ids = [c["id"] for c in row["cases"] if not c["passed"]]
        print(
            f"{row['model']}: {row['passed']}/{row['total']} ({row['accuracy_pct']}%) "
            f"| hard {row['hard_passed']}/{row['hard_total']} | avg {row['avg_ms']}ms "
            f"| statuses={row.get('statuses')} | missed={failed_ids}"
        )

    roles = build_role_ranking(results)
    if args.write_ranking and roles["astra"]:
        payload = {
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "roles": roles,
            "summary": [
                {
                    "model": r["model"],
                    "passed": r["passed"],
                    "total": r["total"],
                    "accuracy_pct": r["accuracy_pct"],
                    "hard_passed": r["hard_passed"],
                    "hard_total": r["hard_total"],
                    "avg_ms": r["avg_ms"],
                }
                for r in results
            ],
        }
        RANKING_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(f"\nWrote ranking to {RANKING_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

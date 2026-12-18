"""Standard-library PDF ingestor for MIRAI department manifests.

Extracts GitHub repo references from the two source PDFs and classifies each
into a department, lane, safety tier and deterministic CLI template.

No third-party dependencies. Python 3.12 stdlib only.
"""

from __future__ import annotations

import base64
import json
import os
import re
import zlib
from typing import Iterable

PDF_DIR = r"C:\Users\my pc\AppData\Local\Temp\opencode\uploads"
PDFS = ["20_Claude_Skills_By_Sama.pdf", "100_Things_to_Install_in_Claude.pdf"]

BONUS_IG = {
    "id": "yt_ig_instagrapi",
    "dept": "youtube",
    "lane": "instagram",
    "repo": "subzeroid/instagrapi",
    "run_cmd": "python -m instagrapi",
    "tier": "CONFIRM_WRITE",
    "tags": ["instagram", "social", "reels"],
    "summary": "Instagram Reels/media automation (owner handles thumbnails).",
}

DEPARTMENTS = {
    "business": ["scraping", "shopify", "analytics", "browser", "crm", "marketing"],
    "youtube": ["ingest", "edit", "captions", "motion", "audio", "upload", "instagram"],
    "coding": ["search", "ast", "reverse", "lint", "test", "git", "ops", "agents"],
}

# repo/context keywords -> (dept, lane)
RULES: list[tuple[tuple[str, ...], tuple[str, str]]] = [
    (("shopify", "ecommerce", "storefront", "product-page", "liquid"), ("business", "shopify")),
    (("scrap", "crawl", "crawler", "spider", "selenium", "puppeteer", "playwright", "scraper"), ("business", "scraping")),
    (("analytics", "metabase", "superset", "duckdb", "posthog", "dashboard", "metrics"), ("business", "analytics")),
    (("browser", "extension", "chrome", "firefox"), ("business", "browser")),
    (("crm", "salesforce", "hubspot", "pipeline", "lead-gen", "outreach"), ("business", "crm")),
    (("marketing", "seo", "cro", "brand", "copywriting", "landing-page", "funnel", "advertis"), ("business", "marketing")),
    (("whisper", "transcri", "yt-dlp", "youtube-dl", "video-download", "ingest"), ("youtube", "ingest")),
    (("ffmpeg", "auto-editor", "remotion", "moviepy", "video-edit", "clip", "cut"), ("youtube", "edit")),
    (("caption", "subtitle", "srt", "vtt", "transcript"), ("youtube", "captions")),
    (("motion", "animation", "manim", "lottie", "shader", "three-js", "gsap", "hyperframe"), ("youtube", "motion")),
    (("audio", "demucs", "tts", "voice", "fish-audio", "music", "sox", "speech"), ("youtube", "audio")),
    (("upload", "publish", "postiz", "crosspost", "instagram", "tiktok", "reels", "social-media"), ("youtube", "upload")),
    (("ripgrep", "fzf", "fd-find", "code-search", "grep"), ("coding", "search")),
    (("tree-sitter", "ast", "parser", "semantic", "code-graph", "understand"), ("coding", "ast")),
    (("reverse", "ghidra", "radare", "decompil", "binary", "ida-pro"), ("coding", "reverse")),
    (("lint", "ruff", "eslint", "selene", "stylua", "formatter", "prettier"), ("coding", "lint")),
    (("pytest", "jest", "vitest", "playwright-test", "test-runner", "testing"), ("coding", "test")),
    (("worktree", "git-diff", "gh-cli", "git-hook", "git-lfs", "gitignore"), ("coding", "git")),
    (("docker", "kubernetes", "deploy", "terraform", "infra", "devops"), ("coding", "ops")),
    (("agent", "mcp", "llm", "skill", "prompt", "claude", "openai", "gemini"), ("coding", "agents")),
]

WRITE_WORDS = (
    "publish", "upload", "shopify", "post", "push", "deploy", "send", "buy",
    "instagram", "tiktok", "crosspost", "write", "delete", "admin",
)

REPO_RE = re.compile(r"github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)")
TRAILING = ".,;:)]}'\"<>"


def _clean_repo(owner: str, name: str) -> str | None:
    name = name.rstrip(TRAILING)
    if name.endswith(".git"):
        name = name[:-4]
    owner = owner.strip(TRAILING)
    if not owner or not name:
        return None
    if owner.lower() in {"www", "gist", "raw", "api", "docs", "help", "support", "blog"}:
        return None
    if len(owner) < 2 or len(name) < 2:
        return None
    if not re.match(r"^[A-Za-z0-9_.-]+$", owner) or not re.match(r"^[A-Za-z0-9_.-]+$", name):
        return None
    return f"{owner}/{name}"


def _iter_streams(data: bytes) -> Iterable[bytes]:
    """Yield every stream body, plus decoded variants (ASCII85 and/or Flate)."""
    i = 0
    while True:
        j = data.find(b"stream", i)
        if j < 0:
            return
        k = j + 6
        if data[k:k + 2] == b"\r\n":
            k += 2
        elif data[k:k + 1] in (b"\n", b"\r"):
            k += 1
        e = data.find(b"endstream", k)
        if e < 0:
            return

        raw = data[k:e]
        i = e + 9

        candidates: list[bytes] = [raw]
        stripped = raw.strip(b"\r\n")
        for src in (stripped, stripped.rstrip(b"~>")):
            for adobe in (True, False):
                try:
                    candidates.append(base64.a85decode(src, adobe=adobe))
                except Exception:
                    pass
        for cand in list(candidates):
            try:
                candidates.append(zlib.decompress(cand))
            except Exception:
                pass
            try:
                candidates.append(zlib.decompress(cand.lstrip()))
            except Exception:
                pass

        yield from candidates


def _pdf_text(data: bytes) -> str:
    """Best-effort literal-string harvest from decoded streams."""
    chunks: list[str] = []
    for stream in _iter_streams(data):
        if b"Tj" not in stream and b"TJ" not in stream:
            continue
        printable = sum(1 for b in stream if 32 <= b < 127 or b in (9, 10, 13))
        if printable / max(1, len(stream)) < 0.80:
            continue
        buf: list[str] = []
        for token in re.finditer(rb"\((?:[^()\\]|\\.)*\)|T\*|Td|TD|ET", stream):
            tok = token.group(0)
            if tok.startswith(b"("):
                val = (tok[1:-1]
                       .replace(b"\\(", b"(")
                       .replace(b"\\)", b")")
                       .replace(b"\\\\", b"\\"))
                buf.append(val.decode("latin1", "ignore"))
            else:
                buf.append("\n")
        text = "".join(buf)
        if text.strip():
            chunks.append(text)
    return "\n".join(chunks)


def extract_pdf_repos_stdlib(pdf_path: str) -> list[dict]:
    """Return [{"repo": "owner/name", "summary": "..."}] found in one PDF."""
    with open(pdf_path, "rb") as fh:
        data = fh.read()

    text = _pdf_text(data)

    # URI annotations survive custom font encodings.
    uri_blob = "\n".join(
        m.group(1).decode("latin1", "ignore")
        for m in re.finditer(rb"/URI\s*\(([^)]*)\)", data)
    )

    found: dict[str, dict] = {}
    for blob in (uri_blob, text):
        for match in REPO_RE.finditer(blob):
            repo = _clean_repo(match.group(1), match.group(2))
            if not repo:
                continue
            key = repo.lower()
            if key in found:
                continue
            start = max(0, match.start() - 240)
            context = re.sub(r"\s{2,}", " ", blob[start:match.end()])
            found[key] = {"repo": repo, "summary": context.strip()[-220:]}

    return list(found.values())


def _keyword_weights(haystacks: list[str]) -> dict[str, float]:
    """Inverse-document-frequency weights.

    A keyword present in nearly every repo ("skill", "claude", "agent") is a
    useless discriminator, so it earns almost no weight. A rare, specific word
    ("ghidra", "demucs", "shopify") earns a lot.
    """
    total = max(1, len(haystacks))
    df: dict[str, int] = {}
    for hay in haystacks:
        for words, _target in RULES:
            for word in words:
                if word in hay:
                    df[word] = df.get(word, 0) + 1
    return {word: total / max(1, count) for word, count in df.items()}


GENERIC_NAME_TOKENS = {
    "skill", "skills", "claude", "claudecode", "agent", "agents", "mcp",
    "awesome", "tool", "tools", "ai", "llm", "prompt", "prompts", "repo",
    "code", "app", "server", "client", "cli", "sdk", "api", "the", "and",
}


def _name_tokens(repo: str) -> str:
    """Repo name with generic vendor words stripped, dash-normalised."""
    name = repo.split("/", 1)[1].lower()
    parts = re.split(r"[-_.]+", name)
    kept = [p for p in parts if p and p not in GENERIC_NAME_TOKENS]
    return " ".join(kept)


def classify_repo(
    repo: str,
    context: str,
    weights: dict[str, float] | None = None,
) -> tuple[str, str, str, str]:
    """Return (dept, lane, tier, run_cmd).

    Two passes:
      1. The repo name with vendor noise stripped ("ui-ux-pro-max-skill" ->
         "ui ux pro max"). Names are the strongest signal of what a repo does.
      2. IDF-weighted scoring over the full summary, so a word present in every
         repo cannot hijack a specific one.
    """
    clean_context = re.sub(r"github\.com/\S+", " ", context).lower()
    haystack = f"{repo.lower()} {clean_context}"
    name_only = _name_tokens(repo)

    dept, lane = "coding", "agents"

    # Pass 1: name tokens, triple weight.
    best_name = 0.0
    for words, target in RULES:
        score = sum(3.0 * (weights or {}).get(w, 1.0) for w in words if w in name_only)
        if score > best_name:
            best_name = score
            dept, lane = target

    # Pass 2: full text, only if the name said nothing.
    if best_name <= 0:
        best_score = 0.0
        for words, target in RULES:
            score = sum((weights or {}).get(w, 1.0) for w in words if w in haystack)
            if score > best_score:
                best_score = score
                dept, lane = target

        if best_score <= 0:
            name = repo.split("/", 1)[1].lower()
            if any(t in name for t in ("video", "ffmpeg", "clip", "caption", "subtitle")):
                dept, lane = "youtube", "edit"
            elif any(t in name for t in ("scrap", "crawl", "seo", "market")):
                dept, lane = "business", "marketing"
            else:
                dept, lane = "coding", "agents"

    tier = "CONFIRM_WRITE" if any(w in haystack for w in WRITE_WORDS) else "SAFE_READ"

    # Deterministic, side-effect-free probe: proves the repo resolves without installing.
    run_cmd = f"git ls-remote https://github.com/{repo}.git HEAD"
    return dept, lane, tier, run_cmd


def _slug(repo: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", repo.lower()).strip("-")


def _resolve_pdf(pdf_dir: str, name: str) -> str | None:
    """Find a PDF directly in pdf_dir or in any nested upload subfolder."""
    direct = os.path.join(pdf_dir, name)
    if os.path.isfile(direct):
        return direct
    if not os.path.isdir(pdf_dir):
        return None
    for root, _dirs, files in os.walk(pdf_dir):
        if name in files:
            return os.path.join(root, name)
    return None


def build_departments_manifest(
    pdf_dir: str = PDF_DIR,
    out_json: str = "skills/departments.json",
) -> dict:
    repos: dict[str, dict] = {}
    warnings: list[str] = []
    raw: list[dict] = []

    for name in PDFS:
        path = _resolve_pdf(pdf_dir, name)
        if not path:
            warnings.append(f"missing pdf: {name}")
            continue
        try:
            entries = extract_pdf_repos_stdlib(path)
        except Exception as exc:  # noqa: BLE001 - keep going, record it
            warnings.append(f"{name}: {exc}")
            continue
        if not entries:
            warnings.append(f"no repos extracted from {name}")
        raw.extend(entries)

    # Deduplicate across both PDFs before weighting.
    deduped: dict[str, dict] = {}
    for entry in raw:
        key = entry["repo"].lower()
        if key not in deduped:
            deduped[key] = entry

    haystacks = [
        f"{e['repo'].lower()} {re.sub(r'github.com/\\S+', ' ', e['summary']).lower()}"
        for e in deduped.values()
    ]
    weights = _keyword_weights(haystacks)

    for key, entry in deduped.items():
        repo = entry["repo"]
        dept, lane, tier, run_cmd = classify_repo(repo, entry["summary"], weights)
        repos[key] = {
            "id": f"{dept[:2]}_{lane}_{_slug(repo)}".replace("--", "-"),
            "dept": dept,
            "lane": lane,
            "repo": repo,
            "run_cmd": run_cmd,
            "tier": tier,
            "tags": sorted({dept, lane, tier.lower().replace("_", "-")}),
            "summary": entry["summary"][:180],
        }

    repos[BONUS_IG["repo"].lower()] = dict(BONUS_IG)

    # Balance departments: overflow from an over-full dept moves to the smallest.
    buckets: dict[str, list[dict]] = {d: [] for d in DEPARTMENTS}
    for item in repos.values():
        buckets[item["dept"]].append(item)

    target = max(1, len(repos) // len(DEPARTMENTS))
    for dept in sorted(buckets, key=lambda d: -len(buckets[d])):
        while len(buckets[dept]) > target:
            donor = min((d for d in buckets if d != dept), key=lambda d: len(buckets[d]))
            moved = buckets[dept].pop()
            moved["dept"] = donor
            buckets[donor].append(moved)

    ordered = sorted(
        (item for items in buckets.values() for item in items),
        key=lambda x: (x["dept"], x["lane"], x["repo"].lower()),
    )

    manifest = {
        "departments": {
            dept: {
                "lanes": DEPARTMENTS[dept],
                "count": len(buckets[dept]),
                "write_gate": sorted(
                    {i["repo"] for i in buckets[dept] if i["tier"] == "CONFIRM_WRITE"}
                ),
            }
            for dept in ("business", "youtube", "coding")
        },
        "repos": ordered,
    }

    os.makedirs(os.path.dirname(out_json) or ".", exist_ok=True)
    with open(out_json, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2, ensure_ascii=False)

    return {"manifest": manifest, "count": len(ordered), "warnings": warnings}


if __name__ == "__main__":
    result = build_departments_manifest()
    print("repos:", result["count"])
    for dept, info in result["manifest"]["departments"].items():
        print(f"  {dept}: {info['count']} (gated {len(info['write_gate'])})")
    for warn in result["warnings"]:
        print("  warn:", warn)

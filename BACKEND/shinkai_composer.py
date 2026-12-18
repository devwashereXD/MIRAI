"""Shinkai / motion-graphics video composer.

Generates a HyperFrames composition (HTML canvas) from a style preset, renders
it with the local HyperFrames CLI, grades it with FFmpeg, and verifies the
output with ffprobe.

Nothing here downloads assets. Every visual is CSS, SVG and a GSAP timeline, so
the render is deterministic and fully local.

Usage:
    python BACKEND/shinkai_composer.py --preset shinkai --out out/shinkai.mp4
    python BACKEND/shinkai_composer.py --preset mg --title "MIRAI"
    python BACKEND/shinkai_composer.py --preset shinkai --project-only
"""

from __future__ import annotations

import argparse
import json
import os
import random
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)
_BACKEND = os.path.join(ROOT, "BACKEND")
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

from style_presets import get_preset, grade_filter, sky_gradient_css  # noqa: E402

SKILLS = os.path.join(os.path.expanduser("~"), ".claude", "skills")
CLI = os.path.join(SKILLS, "hyperframes", "scripts", "plugin-cli.mjs")
NODE = shutil.which("node") or "node"
FFMPEG = shutil.which("ffmpeg") or "ffmpeg"
FFPROBE = shutil.which("ffprobe") or "ffprobe"


# --------------------------------------------------------------------------- #
# visual layers
# --------------------------------------------------------------------------- #

def _grain_uri() -> str:
    """Deterministic SVG fractal-noise tile as a data URI (no network)."""
    svg = (
        "<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'>"
        "<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' "
        "numOctaves='3' stitchTiles='stitch'/></filter>"
        "<rect width='180' height='180' filter='url(%23n)'/></svg>"
    )
    return "url(\"data:image/svg+xml," + svg.replace("<", "%3C").replace(">", "%3E").replace("#", "%23") + "\")"


def _cloud_puffs(layer_index: int, width: int, height: int) -> str:
    """A band of soft radial puffs. Seeded, so every render is identical."""
    rng = random.Random(1000 + layer_index)
    count = 9 + layer_index * 3
    parts = []
    for _ in range(count):
        cx = round(rng.uniform(0, 200), 1)
        cy = round(rng.uniform(6, 94), 1)
        rx = round(rng.uniform(7, 17), 1)
        ry = round(rng.uniform(3, 8), 1)
        alpha = round(rng.uniform(0.35, 0.85), 2)
        parts.append(
            f"radial-gradient(ellipse {rx}% {ry}% at {cx}% {cy}%, "
            f"rgba(255,240,225,{alpha}) 0%, rgba(255,240,225,0) 68%)"
        )
    return ", ".join(parts)


def _rays_markup(preset: dict) -> str:
    rays = preset.get("god_rays") or {}
    count = int(rays.get("count", 7))
    angle = float(rays.get("angle_deg", -28.0))
    spread = float(rays.get("spread_deg", 24.0))
    opacity = float(rays.get("opacity", 0.28))
    length = int(rays.get("length", 1600))
    color = rays.get("color", "#FFF6D8")

    out = []
    for i in range(count):
        frac = 0.0 if count == 1 else (i / (count - 1)) - 0.5
        deg = round(angle + frac * spread, 2)
        width = round(18 + abs(frac) * 10, 1)
        op = round(opacity * (1.0 - abs(frac) * 0.75), 3)
        out.append(
            f'<div class="ray" style="width:{width}px;height:{length}px;'
            f'transform:rotate({deg}deg);'
            f'background:linear-gradient(to top, rgba(255,246,216,0) 0%, '
            f'rgba(255,246,216,{op}) 45%, rgba(255,246,216,0) 100%);'
            f'color:{color};"></div>'
        )
    return "".join(out)


def build_html(preset: dict, title: str = "", subtitle: str = "") -> str:
    w = int(preset["width"])
    h = int(preset["height"])
    dur = float(preset["duration"])
    sky = sky_gradient_css(preset)
    sun = preset.get("sun") or {}
    haze = preset.get("haze") or {}
    sun_x = round(float(sun.get("x", 0.72)) * 100, 2)
    sun_y = round(float(sun.get("y", 0.28)) * 100, 2)
    sun_r = int(sun.get("radius", 420))
    sun_color = sun.get("color", "#FFE8A3")
    core_op = float(sun.get("core_opacity", 0.92))
    bloom_op = float(sun.get("bloom_opacity", 0.38))
    grain = float(preset.get("grain", 0.0))
    vignette = float(preset.get("vignette", 0.0))
    haze_color = haze.get("color", "#A7C7E7")
    haze_op = float(haze.get("opacity", 0.24))
    haze_fade = float(haze.get("bottom_fade", 0.38))

    clouds = preset.get("clouds") or []
    # Vertical bands, far (high, thin) to near (low, shallow). Keeps the clouds
    # in the sky instead of painting over the whole frame.
    bands = [(4, 42), (16, 40), (30, 36), (52, 26)]
    cloud_divs = []
    cloud_tweens = []
    for layer in clouds:
        idx = int(layer["layer"])
        speed = float(layer["speed"])
        blur = float(layer["blur"])
        op = float(layer["opacity"])
        travel = round(speed * dur, 2)
        top, band_h = bands[idx % len(bands)]
        cloud_divs.append(
            f'<div class="cloud" id="cloud{idx}" data-layout-allow-overflow style="'
            f'top:{top}%;height:{band_h}%;'
            f'opacity:{op};filter:blur({blur}px);'
            f'background:{_cloud_puffs(idx, w, h)};"></div>'
        )
        cloud_tweens.append(
            f'tl.fromTo("#cloud{idx}", {{x:0}}, {{x:-{travel}, duration:{dur}, '
            f'ease:"none"}}, 0);'
        )

    title_markup = ""
    if title.strip():
        subtitle_markup = (
            f'<div id="subtitle" class="caption">{subtitle}</div>' if subtitle.strip() else ""
        )
        title_markup = (
            f'<div id="titleclip" class="clip layer" data-start="0" '
            f'data-duration="{dur}" data-track-index="3">'
            f'<div id="titleblock"><div id="title" class="caption">{title}</div>'
            f"{subtitle_markup}</div></div>"
        )

    return f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={w}, height={h}" />
    <title>{title or preset['label']}</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: {w}px; height: {h}px; overflow: hidden; background: #000; }}
      #root {{ position: relative; width: 100%; height: 100%; overflow: hidden; }}
      .layer {{ position: absolute; inset: 0; }}
      #skyfill {{ position: absolute; inset: 0; background: {sky}; }}
      #haze {{
        position: absolute; left: 0; right: 0; bottom: 0; height: 100%;
        background: linear-gradient(to bottom,
          rgba(167,199,231,0) {round((1 - haze_fade) * 100, 2)}%,
          {haze_color} 100%);
        opacity: {haze_op};
      }}
      #sunwrap {{
        position: absolute; left: {sun_x}%; top: {sun_y}%;
        width: 0; height: 0; transform-origin: center;
      }}
      #bloom {{
        position: absolute; left: {-sun_r * 2}px; top: {-sun_r * 2}px;
        width: {sun_r * 4}px; height: {sun_r * 4}px; border-radius: 50%;
        background: radial-gradient(circle,
          rgba(255,232,163,{round(bloom_op * 0.9, 3)}) 0%,
          rgba(255,232,163,{round(bloom_op * 0.45, 3)}) 28%,
          rgba(255,232,163,0) 70%);
        filter: blur(38px);
      }}
      #suncore {{
        position: absolute; left: {-sun_r}px; top: {-sun_r}px;
        width: {sun_r * 2}px; height: {sun_r * 2}px; border-radius: 50%;
        background: radial-gradient(circle,
          {sun_color} 0%,
          rgba(255,232,163,{round(core_op * 0.65, 3)}) 42%,
          rgba(255,232,163,0) 76%);
        filter: blur(6px);
      }}
      #rayswrap {{
        position: absolute; left: {sun_x}%; top: {sun_y}%;
        width: 0; height: 0; transform-origin: center;
      }}
      .ray {{
        position: absolute; left: 0; bottom: 0;
        transform-origin: 50% 100%;
        filter: blur(14px);
        mix-blend-mode: screen;
      }}
      .cloud {{
        position: absolute; left: 0;
        width: 300%;
        mix-blend-mode: screen;
        will-change: transform;
      }}
      #grain {{
        position: absolute; inset: 0; pointer-events: none;
        background-image: {_grain_uri()};
        background-repeat: repeat;
        opacity: {grain};
        mix-blend-mode: overlay;
      }}
      #vig {{
        position: absolute; inset: 0; pointer-events: none;
        background: radial-gradient(ellipse 78% 78% at 50% 46%,
          rgba(0,0,0,0) 42%, rgba(10,12,24,{vignette}) 100%);
      }}
      .caption {{
        font-family: Inter, "Segoe UI", "Helvetica Neue", sans-serif;
        color: #FFF7E8; letter-spacing: 0.02em;
        text-shadow: 0 2px 26px rgba(10,18,48,0.55);
      }}
      #titleblock {{
        position: absolute; left: 8%; bottom: 14%;
        display: flex; flex-direction: column; gap: 14px;
        padding: 26px 40px 30px 34px;
        border-radius: 18px;
        background: linear-gradient(100deg,
          rgba(6,10,28,0.72) 0%, rgba(6,10,28,0.48) 62%, rgba(6,10,28,0) 100%);
        backdrop-filter: blur(2px);
      }}
      #title {{ font-size: 92px; font-weight: 600; letter-spacing: -0.02em; }}
      #subtitle {{ font-size: 34px; font-weight: 400; opacity: 0.88; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="{preset['name']}" data-start="0"
         data-duration="{dur}" data-width="{w}" data-height="{h}" data-fps="{preset['fps']}">
      <div id="skyclip" class="clip layer" data-start="0" data-duration="{dur}" data-track-index="0">
        <div id="skyfill" data-layout-allow-occlusion></div>
        <div id="haze"></div>
      </div>
      <div id="sunclip" class="clip layer" data-start="0" data-duration="{dur}" data-track-index="0">
        <div id="sunwrap" data-layout-allow-overflow><div id="bloom"></div><div id="suncore"></div></div>
      </div>
      <div id="raysclip" class="clip layer" data-start="0" data-duration="{dur}" data-track-index="1">
        <div id="rayswrap">{_rays_markup(preset)}</div>
      </div>
      <div id="cloudclip" class="clip layer" data-start="0" data-duration="{dur}" data-track-index="2">
        {"".join(cloud_divs)}
      </div>
      <div id="overlayclip" class="clip layer" data-start="0" data-duration="{dur}" data-track-index="4">
        <div id="grain"></div>
        <div id="vig"></div>
      </div>
      {title_markup}
    </div>
    <script>
      const tl = gsap.timeline({{ paused: true }});
      {chr(10).join("      " + t for t in cloud_tweens)}
      tl.fromTo("#sunwrap", {{ scale: 1 }}, {{ scale: 1.05, duration: {dur}, ease: "sine.inOut" }}, 0);
      tl.fromTo("#rayswrap", {{ rotate: 0, opacity: 0.85 }},
                {{ rotate: 2.2, opacity: 1, duration: {dur}, ease: "sine.inOut" }}, 0);
      window.__timelines["{preset['name']}"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
"""


def build_mg_html(preset: dict, title: str = "", subtitle: str = "") -> str:
    """Clean motion-graphics composition: flat palette, type, geometric wipe."""
    w = int(preset["width"])
    h = int(preset["height"])
    dur = float(preset["duration"])
    p = preset["palette"]
    t = preset["type"]
    ease = preset.get("easing", "cubic-bezier(0.22, 1, 0.36, 1)")
    title = title or "MIRAI"
    subtitle = subtitle or "department vault online"

    return f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={w}, height={h}" />
    <title>{title}</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: {w}px; height: {h}px; overflow: hidden; background: {p['bg']}; }}
      #root {{ position: relative; width: 100%; height: 100%; overflow: hidden;
               background: {p['bg']}; font-family: {t['family']}; }}
      .layer {{ position: absolute; inset: 0; }}
      #accentbar {{ position: absolute; left: 0; top: 0; width: 100%; height: 10px;
                    background: linear-gradient(90deg, {p['accent']}, {p['accent_2']}); }}
      #typeblock {{ position: absolute; left: 96px; bottom: 168px;
                    display: flex; flex-direction: column; gap: 26px; }}
      #title {{ font-size: {t['title_px']}px; font-weight: 700; letter-spacing: -0.03em;
                color: {p['fg']}; }}
      #subtitle {{ font-size: {t['body_px']}px; font-weight: 400; color: {p['muted']};
                   letter-spacing: 0.02em; }}
      #rule {{ width: 0px; height: 4px; background: {p['accent']}; }}
      #vignette {{ position: absolute; inset: 0;
                   background: radial-gradient(ellipse 80% 80% at 50% 50%,
                     rgba(0,0,0,0) 45%, rgba(0,0,0,{preset.get('vignette', 0.2)}) 100%); }}
      #wipe {{ position: absolute; left: 0; top: 0; width: 100%; height: 100%;
               background: {p['accent']}; transform-origin: right center; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="{preset['name']}" data-start="0"
         data-duration="{dur}" data-width="{w}" data-height="{h}" data-fps="{preset['fps']}">
      <div id="bgelip" class="clip layer" data-start="0" data-duration="{dur}" data-track-index="0">
        <div id="accentbar"></div>
      </div>
      <div id="wipeclip" class="clip layer" data-start="0" data-duration="{dur}" data-track-index="1">
        <div id="wipe"></div>
      </div>
      <div id="typeclip" class="clip layer" data-start="0" data-duration="{dur}" data-track-index="2">
        <div id="typeblock">
          <div id="title">{title}</div>
          <div id="rule"></div>
          <div id="subtitle">{subtitle}</div>
        </div>
      </div>
      <div id="vigclip" class="clip layer" data-start="0" data-duration="{dur}" data-track-index="3">
        <div id="vignette"></div>
      </div>
    </div>
    <script>
      const tl = gsap.timeline({{ paused: true }});
      tl.fromTo("#wipe", {{ scaleX: 1 }}, {{ scaleX: 0, duration: 0.9,
        ease: "power4.inOut" }}, 0.15);
      tl.fromTo("#title", {{ y: 46, opacity: 0 }}, {{ y: 0, opacity: 1,
        duration: 0.85, ease: "power3.out" }}, 0.75);
      tl.fromTo("#rule", {{ width: 0 }}, {{ width: 320, duration: 0.7,
        ease: "power3.out" }}, 1.05);
      tl.fromTo("#subtitle", {{ y: 28, opacity: 0 }}, {{ y: 0, opacity: 1,
        duration: 0.75, ease: "power3.out" }}, 1.25);
      tl.to("#typeblock", {{ opacity: 0, duration: 0.6, ease: "power2.in" }},
        Math.max(1.6, {dur} - 0.8));
      window.__timelines["{preset['name']}"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
"""


# --------------------------------------------------------------------------- #
# project + render
# --------------------------------------------------------------------------- #

def _run(cmd: list[str], cwd: str | None = None, timeout: int = 1800) -> dict:
    try:
        p = subprocess.run(
            cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout, shell=False
        )
        return {
            "ok": p.returncode == 0,
            "code": p.returncode,
            "stdout": (p.stdout or "")[-4000:],
            "stderr": (p.stderr or "")[-4000:],
        }
    except FileNotFoundError:
        return {"ok": False, "code": -1, "stdout": "", "stderr": f"not found: {cmd[0]}"}
    except subprocess.TimeoutExpired:
        return {"ok": False, "code": -2, "stdout": "", "stderr": f"timeout after {timeout}s"}


def write_project(
    preset_name: str = "shinkai",
    project_dir: str | None = None,
    title: str = "",
    subtitle: str = "",
) -> dict:
    preset = get_preset(preset_name)
    project_dir = project_dir or os.path.join(ROOT, "video-studio", f"{preset_name}-plate")
    os.makedirs(project_dir, exist_ok=True)

    html = (
        build_mg_html(preset, title, subtitle)
        if preset_name == "mg"
        else build_html(preset, title, subtitle)
    )
    index = os.path.join(project_dir, "index.html")
    with open(index, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(html)

    hyperframes = {
        "$schema": "https://hyperframes.heygen.com/schema/hyperframes.json",
        "registry": "https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry",
        "paths": {
            "blocks": "compositions",
            "components": "compositions/components",
            "assets": "assets",
        },
        "media": {"autoProxy": True},
    }
    meta = {"id": os.path.basename(project_dir), "name": os.path.basename(project_dir)}
    for name, payload in (("hyperframes.json", hyperframes), ("meta.json", meta)):
        with open(os.path.join(project_dir, name), "w", encoding="utf-8", newline="\n") as fh:
            json.dump(payload, fh, indent=2)
            fh.write("\n")
    os.makedirs(os.path.join(project_dir, "assets"), exist_ok=True)

    return {"project_dir": project_dir, "index": index, "preset": preset}


def check(project_dir: str) -> dict:
    if not os.path.isfile(CLI):
        return {"ok": False, "stderr": f"HyperFrames CLI missing: {CLI}", "stdout": ""}
    return _run([NODE, CLI, "check", "--json"], cwd=project_dir, timeout=900)


def render_plate(project_dir: str, out_path: str, fps: int = 30, timeout: int = 2400) -> dict:
    os.makedirs(os.path.dirname(os.path.abspath(out_path)) or ".", exist_ok=True)
    return _run(
        [NODE, CLI, "render", "-o", out_path, "--fps", str(int(fps))],
        cwd=project_dir,
        timeout=timeout,
    )


def grade(src: str, dst: str, preset: dict) -> dict:
    """Apply the preset's FFmpeg grade chain and encode settings."""
    os.makedirs(os.path.dirname(os.path.abspath(dst)) or ".", exist_ok=True)
    vf = grade_filter(preset)
    enc = preset.get("encode") or {}
    cmd = [FFMPEG, "-y", "-i", src]
    if vf:
        cmd += ["-vf", vf]
    cmd += [
        "-c:v", enc.get("codec", "libx264"),
        "-crf", str(enc.get("crf", 18)),
        "-preset", enc.get("preset", "medium"),
        "-pix_fmt", enc.get("pix_fmt", "yuv420p"),
        "-r", str(preset["fps"]),
        "-movflags", "+faststart",
        dst,
    ]
    return _run(cmd, timeout=1800)


def probe(path: str) -> dict:
    result = _run(
        [
            FFPROBE, "-v", "error",
            "-select_streams", "v:0",
            "-show_entries", "stream=width,height,r_frame_rate,nb_frames,codec_name",
            "-show_entries", "format=duration,size",
            "-of", "json", path,
        ],
        timeout=180,
    )
    if not result["ok"]:
        return {"ok": False, "raw": result["stderr"], "path": path}
    try:
        data = json.loads(result["stdout"])
    except json.JSONDecodeError:
        return {"ok": False, "raw": result["stdout"], "path": path}
    stream = (data.get("streams") or [{}])[0]
    fmt = data.get("format") or {}
    return {
        "ok": True,
        "path": path,
        "width": int(stream.get("width", 0)),
        "height": int(stream.get("height", 0)),
        "fps": stream.get("r_frame_rate"),
        "codec": stream.get("codec_name"),
        "frames": stream.get("nb_frames"),
        "duration": float(fmt.get("duration", 0.0)),
        "bytes": int(fmt.get("size", 0)),
    }


def verify(path: str, preset: dict) -> tuple[bool, list[str]]:
    """Assert the render matches the preset contract."""
    info = probe(path)
    problems: list[str] = []
    if not info.get("ok"):
        return False, [f"ffprobe failed: {info.get('raw', '')[:300]}"]

    if info["width"] != preset["width"] or info["height"] != preset["height"]:
        problems.append(
            f"size {info['width']}x{info['height']} != "
            f"{preset['width']}x{preset['height']}"
        )
    expected_fps = f"{preset['fps']}/1"
    if info["fps"] != expected_fps:
        problems.append(f"fps {info['fps']} != {expected_fps}")
    lo = preset["duration"] - 0.2
    hi = preset["duration"] + 0.2
    if not (lo <= info["duration"] <= hi):
        problems.append(f"duration {info['duration']:.2f}s outside {lo:.1f}-{hi:.1f}s")
    if info["bytes"] < 200_000:
        problems.append(f"suspiciously small file: {info['bytes']} bytes")
    return not problems, problems


def compose(
    preset_name: str = "shinkai",
    out_path: str = "",
    title: str = "",
    subtitle: str = "",
    project_only: bool = False,
) -> dict:
    built = write_project(preset_name, None, title, subtitle)
    preset = built["preset"]
    project_dir = built["project_dir"]
    report: dict = {"preset": preset_name, "project_dir": project_dir, "index": built["index"]}

    chk = check(project_dir)
    report["check_ok"] = chk["ok"]
    report["check_out"] = (chk.get("stdout") or chk.get("stderr") or "")[-1500:]
    if project_only:
        return report

    out_path = out_path or os.path.join(ROOT, "out", f"{preset_name}.mp4")
    raw_path = os.path.join(project_dir, "raw.mp4")

    rnd = render_plate(project_dir, raw_path, preset["fps"])
    report["render_ok"] = rnd["ok"]
    report["render_out"] = (rnd.get("stdout") or rnd.get("stderr") or "")[-2000:]
    if not rnd["ok"]:
        return report

    grd = grade(raw_path, out_path, preset)
    report["grade_ok"] = grd["ok"]
    report["grade_out"] = (grd.get("stderr") or "")[-1200:]

    final = out_path if grd["ok"] else raw_path
    ok, problems = verify(final, preset)
    report.update({"out": final, "verified": ok, "problems": problems, "probe": probe(final)})
    return report


def main() -> int:
    ap = argparse.ArgumentParser(description="Render a MIRAI style plate.")
    ap.add_argument("--preset", default="shinkai", choices=["shinkai", "mg"])
    ap.add_argument("--out", default="")
    ap.add_argument("--title", default="")
    ap.add_argument("--subtitle", default="")
    ap.add_argument("--project-only", action="store_true")
    args = ap.parse_args()

    report = compose(args.preset, args.out, args.title, args.subtitle, args.project_only)
    printable = {k: v for k, v in report.items() if k not in {"check_out", "render_out", "grade_out"}}
    print(json.dumps(printable, indent=2))
    if not args.project_only:
        for key in ("check_out", "render_out", "grade_out"):
            if report.get(key):
                print(f"--- {key} (tail) ---")
                print(report[key])
    return 0 if report.get("verified") or args.project_only else 1


if __name__ == "__main__":
    sys.exit(main())

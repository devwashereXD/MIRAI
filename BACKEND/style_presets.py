"""Style presets for the MIRAI video studio.

Two looks, both fully local:

  shinkai  - Makoto Shinkai anime-film look: layered dusk sky, sun bloom, god
             rays, volumetric haze, film grain. Rendered through HyperFrames
             (HTML/CSS canvas) then graded with FFmpeg.
  mg       - clean motion graphics: flat palette, sharp type, geometric
             transitions. No film grain, no bloom.

Every number here is a single source of truth. The composer reads these dicts,
so changing a preset changes the render without touching composer logic.
"""

from __future__ import annotations

import copy

# Verified real HyperFrames registry blocks (queried from the live catalog,
# never guessed): parallax-zoom, cinematic-zoom, blur-in, grain-overlay,
# chromatic-radial-split, shimmer-sweep, vignette, domain-warp-dissolve.

SHINKAI = {
    "name": "shinkai",
    "label": "Shinkai dusk",
    "width": 1920,
    "height": 1080,
    "fps": 24,
    "duration": 14.0,
    # Vertical sky gradient, top (y=0.0) to horizon (y=1.0).
    "sky": [
        {"stop": 0.00, "color": "#0A1B4E"},
        {"stop": 0.38, "color": "#1F5FB8"},
        {"stop": 0.72, "color": "#F28C6B"},
        {"stop": 1.00, "color": "#FFF1C1"},
    ],
    # Four parallax cloud bands. speed is px/s at 1920 wide; blur in px.
    "clouds": [
        {"layer": 0, "speed": 6, "blur": 2.0, "opacity": 0.55, "scale": 1.00},
        {"layer": 1, "speed": 16, "blur": 1.0, "opacity": 0.62, "scale": 1.15},
        {"layer": 2, "speed": 34, "blur": 0.0, "opacity": 0.70, "scale": 1.35},
        {"layer": 3, "speed": 62, "blur": 0.0, "opacity": 0.42, "scale": 1.60},
    ],
    "sun": {
        "x": 0.72,
        "y": 0.28,
        "radius": 420,
        "color": "#FFE8A3",
        "core_opacity": 0.92,
        "bloom_opacity": 0.38,
    },
    "god_rays": {
        "count": 7,
        "angle_deg": -28.0,
        "spread_deg": 24.0,
        "opacity": 0.28,
        "color": "#FFF6D8",
        "length": 1600,
    },
    "haze": {
        "color": "#A7C7E7",
        "opacity": 0.24,
        "bottom_fade": 0.38,
    },
    "grain": 0.09,
    "chromatic_aberration_px": 1.5,
    "ca_edges_only": True,
    "vignette": 0.22,
    # Block names are real catalog entries, not invented.
    "blocks": [
        "parallax-zoom",
        "blur-in",
        "grain-overlay",
        "chromatic-radial-split",
        "shimmer-sweep",
        "vignette",
    ],
    "encode": {
        "crf": 16,
        "preset": "slow",
        "pix_fmt": "yuv420p",
        "codec": "libx264",
    },
    # Applied after the HTML render, in this order.
    "grade_filters": [
        "eq=contrast=1.06:saturation=1.14",
        "rgbashift=rh=1:bh=-1",
        "noise=alls=6:allf=t+u",
    ],
}

MG = {
    "name": "mg",
    "label": "Clean motion graphics",
    "width": 1920,
    "height": 1080,
    "fps": 30,
    "duration": 12.0,
    "palette": {
        "bg": "#0B0D12",
        "fg": "#F5F7FB",
        "accent": "#5B8CFF",
        "accent_2": "#FFB454",
        "muted": "#8A93A6",
    },
    "grid": {"columns": 12, "gutter": 32, "margin": 96},
    "type": {"family": "Inter, Segoe UI, sans-serif", "title_px": 104, "body_px": 40},
    "easing": "cubic-bezier(0.22, 1, 0.36, 1)",
    "blocks": [
        "cinematic-zoom",
        "domain-warp-dissolve",
        "shimmer-sweep",
        "vignette",
    ],
    "encode": {
        "crf": 18,
        "preset": "medium",
        "pix_fmt": "yuv420p",
        "codec": "libx264",
    },
    "grade_filters": [
        "eq=contrast=1.02:saturation=1.02",
    ],
}

PRESETS = {"shinkai": SHINKAI, "mg": MG}


def get_preset(name: str = "shinkai") -> dict:
    """Return a deep copy of a preset so callers cannot mutate the source."""
    key = (name or "shinkai").strip().lower()
    if key not in PRESETS:
        raise KeyError(f"unknown preset {name!r}; available: {sorted(PRESETS)}")
    return copy.deepcopy(PRESETS[key])


def list_presets() -> list[dict]:
    """Lightweight summary for the UI preset picker."""
    return [
        {
            "name": p["name"],
            "label": p["label"],
            "width": p["width"],
            "height": p["height"],
            "fps": p["fps"],
            "duration": p["duration"],
        }
        for p in PRESETS.values()
    ]


def sky_gradient_css(preset: dict) -> str:
    """CSS linear-gradient for the preset sky, top to bottom."""
    stops = preset.get("sky") or []
    if not stops:
        return "linear-gradient(180deg, #000000 0%, #000000 100%)"
    parts = [
        f"{s['color']} {round(float(s['stop']) * 100, 2):g}%" for s in stops
    ]
    return "linear-gradient(180deg, " + ", ".join(parts) + ")"


def grade_filter(preset: dict) -> str:
    """FFmpeg -vf chain for the post-render grade."""
    filters = preset.get("grade_filters") or []
    return ",".join(filters)


def css_variables(preset: dict) -> dict:
    """Convenience map of preset values as CSS custom properties."""
    width = preset["width"]
    height = preset["height"]
    out = {
        "--vf-w": f"{width}px",
        "--vf-h": f"{height}px",
        "--vf-sky": sky_gradient_css(preset),
        "--vf-grain": str(preset.get("grain", 0)),
        "--vf-vignette": str(preset.get("vignette", 0)),
    }
    sun = preset.get("sun")
    if sun:
        out["--vf-sun-x"] = f"{round(sun['x'] * 100, 2):g}%"
        out["--vf-sun-y"] = f"{round(sun['y'] * 100, 2):g}%"
        out["--vf-sun-size"] = f"{sun['radius'] * 2}px"
        out["--vf-sun-color"] = sun["color"]
    haze = preset.get("haze")
    if haze:
        out["--vf-haze-color"] = haze["color"]
        out["--vf-haze-opacity"] = str(haze["opacity"])
        out["--vf-haze-fade"] = f"{round(haze['bottom_fade'] * 100, 2):g}%"
    palette = preset.get("palette")
    if palette:
        for key, value in palette.items():
            out[f"--vf-{key.replace('_', '-')}"] = value
    return out


if __name__ == "__main__":
    for summary in list_presets():
        print(
            f"{summary['name']:<8} {summary['width']}x{summary['height']} "
            f"{summary['fps']}fps {summary['duration']}s  ({summary['label']})"
        )
    s = get_preset("shinkai")
    print("sky:", sky_gradient_css(s))
    print("grade:", grade_filter(s))
    print("blocks:", ", ".join(s["blocks"]))
    print("css vars:", len(css_variables(s)))

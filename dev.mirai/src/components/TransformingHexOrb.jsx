import React, { useEffect, useRef, useState, useCallback } from 'react';

/**
 * Generates a frequency-4 Goldberg polyhedron (12 pentagons + 150 hexagons = 162 3D tiles)
 * matching the dense, faceted geodesic armor sphere from the reference video.
 */
function buildGoldbergTiles(freq = 4) {
  const phi = (1 + Math.sqrt(5)) / 2;
  const rawVerts = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  });

  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  const vertMap = new Map();
  const verts = [];
  const getVertIdx = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    const nx = v[0] / l, ny = v[1] / l, nz = v[2] / l;
    const key = `${Math.round(nx * 10000)},${Math.round(ny * 10000)},${Math.round(nz * 10000)}`;
    if (vertMap.has(key)) return vertMap.get(key);
    const idx = verts.length;
    verts.push([nx, ny, nz]);
    vertMap.set(key, idx);
    return idx;
  };

  const subTris = [];
  for (const [ia, ib, ic] of faces) {
    const va = rawVerts[ia], vb = rawVerts[ib], vc = rawVerts[ic];
    const grid = [];
    for (let i = 0; i <= freq; i++) {
      grid[i] = [];
      for (let j = 0; j <= freq - i; j++) {
        const k = freq - i - j;
        const p = [
          (va[0] * i + vb[0] * j + vc[0] * k) / freq,
          (va[1] * i + vb[1] * j + vc[1] * k) / freq,
          (va[2] * i + vb[2] * j + vc[2] * k) / freq,
        ];
        grid[i][j] = getVertIdx(p);
      }
    }
    for (let i = 0; i < freq; i++) {
      for (let j = 0; j < freq - i; j++) {
        const a = grid[i][j];
        const b = grid[i + 1][j];
        const c = grid[i][j + 1];
        subTris.push([a, b, c]);
        if (i + j + 1 < freq) {
          const d = grid[i + 1][j + 1];
          subTris.push([b, d, c]);
        }
      }
    }
  }

  const adj = Array.from({ length: verts.length }, () => []);
  for (const [a, b, c] of subTris) {
    const va = verts[a], vb = verts[b], vc = verts[c];
    const cx = (va[0] + vb[0] + vc[0]) / 3;
    const cy = (va[1] + vb[1] + vc[1]) / 3;
    const cz = (va[2] + vb[2] + vc[2]) / 3;
    const cl = Math.hypot(cx, cy, cz);
    const center = [cx / cl, cy / cl, cz / cl];
    adj[a].push(center);
    adj[b].push(center);
    adj[c].push(center);
  }

  return verts.map((normal, idx) => {
    const [nx, ny, nz] = normal;
    const up = Math.abs(ny) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let tx = up[1] * nz - up[2] * ny;
    let ty = up[2] * nx - up[0] * nz;
    let tz = up[0] * ny - up[1] * nx;
    const tl = Math.hypot(tx, ty, tz);
    tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty;
    const by = nz * tx - nx * tz;
    const bz = nx * ty - ny * tx;

    const corners = adj[idx]
      .map((p) => {
        const dx = p[0] - nx, dy = p[1] - ny, dz = p[2] - nz;
        return { p, angle: Math.atan2(dx * bx + dy * by + dz * bz, dx * tx + dy * ty + dz * tz) };
      })
      .sort((a, b) => a.angle - b.angle)
      .map((item) => item.p);

    return {
      normal,
      corners,
      seed: ((idx * 9301 + 49297) % 233280) / 233280,
    };
  });
}

const GOLDBERG_TILES = buildGoldbergTiles(4);

const THEME_PALETTES = {
  red: {
    coreBright: 'rgba(255, 165, 95, 0.72)',
    coreMid: 'rgba(255, 22, 14, 0.52)',
    coreDeep: 'rgba(110, 4, 8, 0.25)',
    halo: 'rgba(255, 28, 16, ',
    backHex: [210, 14, 14],
    frontDark: [18, 6, 7],
    edgeGlow: [255, 42, 22],
    specColor: [255, 240, 232],
    rimWave: 'rgba(255, 65, 32, ',
  },
  blue: {
    coreBright: 'rgba(180, 245, 255, 0.75)',
    coreMid: 'rgba(20, 175, 255, 0.52)',
    coreDeep: 'rgba(6, 48, 140, 0.25)',
    halo: 'rgba(28, 175, 255, ',
    backHex: [22, 168, 255],
    frontDark: [6, 12, 22],
    edgeGlow: [46, 204, 255],
    specColor: [232, 250, 255],
    rimWave: 'rgba(72, 215, 255, ',
  },
  fusion: {
    coreBright: 'rgba(255, 230, 245, 0.74)',
    coreMid: 'rgba(215, 42, 165, 0.48)',
    coreDeep: 'rgba(24, 65, 195, 0.28)',
    halo: 'rgba(165, 58, 255, ',
    backHex: [255, 38, 32],
    frontDark: [12, 8, 18],
    edgeGlow: [75, 188, 255],
    specColor: [242, 246, 255],
    rimWave: 'rgba(130, 185, 255, ',
  },
};

const VARIANT_PARAMS = {
  still: {
    rotSpeed: 0.22,
    aperture: 0.16,
    waveAmp: 0.24,
    waveFreq: 1.3,
    liftMax: 0.04,
    rippleStrength: 0.0,
    glow: 0.55,
  },
  thinking: {
    rotSpeed: 0.52,
    aperture: 0.42,
    waveAmp: 0.48,
    waveFreq: 2.5,
    liftMax: 0.12,
    rippleStrength: 0.3,
    glow: 0.85,
  },
  saying: {
    rotSpeed: 0.68,
    aperture: 0.54,
    waveAmp: 0.68,
    waveFreq: 6.4,
    liftMax: 0.18,
    rippleStrength: 0.85,
    glow: 1.0,
  },
  finding: {
    rotSpeed: 1.45,
    aperture: 0.62,
    waveAmp: 0.58,
    waveFreq: 4.4,
    liftMax: 0.22,
    rippleStrength: 0.65,
    glow: 1.0,
  },
  results: {
    rotSpeed: 0.36,
    aperture: 0.28,
    waveAmp: 0.34,
    waveFreq: 1.9,
    liftMax: 0.08,
    rippleStrength: 0.4,
    glow: 0.85,
  },
  shatter: {
    rotSpeed: 0.95,
    aperture: 0.78,
    waveAmp: 0.75,
    waveFreq: 3.6,
    liftMax: 0.32,
    rippleStrength: 0.75,
    glow: 1.0,
  },
  vortex: {
    rotSpeed: 2.15,
    aperture: 0.52,
    waveAmp: 0.6,
    waveFreq: 5.5,
    liftMax: 0.16,
    rippleStrength: 0.7,
    glow: 0.95,
  },
};

/**
 * TransformingHexOrb
 * Main 3D hollow Goldberg geodesic sphere (162 hex/pentagon tiles) inspired by the attachment:
 * - Renders inner back-wall lattice lit intensely by the fiery/electric core
 * - Volumetric plasma core glows visibly *through* the gaps
 * - Front metallic armor plates part, lift, and glint with crisp upper-right specular reflections
 */
export default function TransformingHexOrb({
  variant = 'still',
  theme = 'red',
  isActive = false,
  onClick,
  size = 264,
}) {
  const canvasRef = useRef(null);
  const [bursting, setBursting] = useState(false);
  const timerRef = useRef(null);

  const propsRef = useRef({ variant, theme, isActive, bursting });
  useEffect(() => {
    propsRef.current = { variant, theme, isActive, bursting };
  }, [variant, theme, isActive, bursting]);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const handleClick = useCallback(
    (e) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      setBursting(true);
      timerRef.current = setTimeout(() => setBursting(false), 3200);
      if (onClick) onClick(e);
    },
    [onClick]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = size / 2;
    const cy = size / 2;
    const baseR = size * 0.34;

    const state = {
      ...VARIANT_PARAMS.still,
      time: 0,
      rotY: 0.4,
      rotX: 0.25,
    };

    let animId;
    let lastTime = performance.now();

    const render = (now) => {
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.05);
      lastTime = now;

      const { variant: v, theme: th, isActive: active, bursting: burst } = propsRef.current;
      const effectiveKey = active || burst ? 'shatter' : v;
      const target = VARIANT_PARAMS[effectiveKey] || VARIANT_PARAMS.still;
      const pal = THEME_PALETTES[th] || THEME_PALETTES.red;

      const lerp = Math.min(1, dt * 4.5);
      const liveLevel =
        typeof window !== 'undefined' && typeof window.__MIRAI_SPEECH_LEVEL__ === 'number'
          ? window.__MIRAI_SPEECH_LEVEL__
          : 0;
      const vocalBoost = effectiveKey === 'saying' ? liveLevel * 0.24 : 0;
      state.rotSpeed += (target.rotSpeed - state.rotSpeed) * lerp;
      state.aperture += (Math.min(0.95, target.aperture + vocalBoost) - state.aperture) * lerp;
      state.waveAmp += (target.waveAmp - state.waveAmp) * lerp;
      state.waveFreq += (target.waveFreq - state.waveFreq) * lerp;
      state.liftMax += (target.liftMax + vocalBoost * 0.35 - state.liftMax) * lerp;
      state.rippleStrength += (target.rippleStrength - state.rippleStrength) * lerp;
      state.glow += (target.glow - state.glow) * lerp;

      state.time += dt;
      state.rotY += dt * state.rotSpeed;
      state.rotX = 0.26 + Math.sin(state.time * 0.55) * 0.2;

      ctx.clearRect(0, 0, size, size);

      const t = state.time;
      const cosY = Math.cos(state.rotY), sinY = Math.sin(state.rotY);
      const cosX = Math.cos(state.rotX), sinX = Math.sin(state.rotX);

      // 1. Subtle outer atmospheric glow strictly clamped inside canvas
      const auraR = Math.min(size * 0.488, baseR * 1.42);
      const auraGrad = ctx.createRadialGradient(cx, cy, baseR * 0.3, cx, cy, auraR);
      auraGrad.addColorStop(0, `${pal.halo}${0.18 * state.glow})`);
      auraGrad.addColorStop(0.6, `${pal.halo}${0.06 * state.glow})`);
      auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();

      // 2. Dark obsidian spherical cavity backing so inner glowing tiles pop cleanly
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.99, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(2, 1, 3, 0.92)';
      ctx.fill();

      // Helper to rotate & project all 162 tiles
      const rotVec = (vec) => {
        const x1 = vec[0] * cosY + vec[2] * sinY;
        const z1 = -vec[0] * sinY + vec[2] * cosY;
        const y2 = vec[1] * cosX - z1 * sinX;
        const z2 = vec[1] * sinX + z1 * cosX;
        return [x1, y2, z2];
      };

      const tiles = GOLDBERG_TILES.map((tile) => {
        const rn = rotVec(tile.normal);
        // Traveling iris-wave pattern (creates open glowing caverns + solid armor clusters like video!)
        const wave1 = Math.sin(rn[0] * 3.1 + rn[1] * 2.4 + t * state.waveFreq * 0.75);
        const wave2 = Math.cos(rn[2] * 3.4 - rn[1] * 2.1 - t * state.waveFreq * 0.55);
        const field = (wave1 * 0.55 + wave2 * 0.45); // -1..1
        const open = Math.max(0, Math.min(1, state.aperture + field * state.waveAmp));

        // Tiles in open regions shrink & lift outward, revealing the glowing interior!
        const tileScale = Math.max(0.08, 0.94 - open * 0.86);
        const lift = 1 + open * state.liftMax;

        const pts2d = tile.corners.map((c) => {
          const rc = rotVec(c);
          const vx = (rn[0] + (rc[0] - rn[0]) * tileScale) * lift;
          const vy = (rn[1] + (rc[1] - rn[1]) * tileScale) * lift;
          const vz = (rn[2] + (rc[2] - rn[2]) * tileScale) * lift;
          const persp = 3.1 / (3.1 - vz * 0.72);
          return {
            x: cx + vx * baseR * persp,
            y: cy + vy * baseR * persp,
          };
        });

        return { rn, pts2d, z: rn[2], open, tileScale };
      });

      const backTiles = tiles.filter((tile) => tile.z < 0).sort((a, b) => a.z - b.z);
      const frontTiles = tiles.filter((tile) => tile.z >= 0).sort((a, b) => a.z - b.z);

      // 3. Draw BACK HEMISPHERE tiles (lit intensely from inside core, seen through front gaps!)
      for (const tile of backTiles) {
        if (tile.tileScale < 0.14) continue;
        const centerDist = Math.hypot(tile.rn[0], tile.rn[1]);
        const coreLight = Math.max(0.15, 1 - centerDist * 0.85) * state.glow;

        let bCol = pal.backHex;
        if (th === 'fusion' && tile.rn[0] > 0) bCol = [28, 172, 255];

        ctx.beginPath();
        tile.pts2d.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();

        ctx.fillStyle = `rgba(${Math.round(bCol[0] * coreLight)}, ${Math.round(
          bCol[1] * coreLight
        )}, ${Math.round(bCol[2] * coreLight)}, ${0.65 * coreLight})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${bCol[0]}, ${bCol[1]}, ${bCol[2]}, ${0.32 * coreLight})`;
        ctx.lineWidth = 0.75;
        ctx.stroke();
      }

      // 4. Translucent inner volumetric plasma core (additive, lets back-wall hexes shine through!)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const coreR = baseR * (0.78 + Math.sin(t * state.waveFreq) * 0.03);
      const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
      coreGrad.addColorStop(0, pal.coreBright);
      coreGrad.addColorStop(0.45, pal.coreMid);
      coreGrad.addColorStop(0.85, pal.coreDeep);
      coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 5. Draw FRONT HEMISPHERE metallic obsidian hex armor plates
      const lx = 0.45, ly = -0.58, lz = 0.68; // Upper-right studio key light (like Video 1)

      for (const tile of frontTiles) {
        if (tile.tileScale < 0.12) continue;
        const [nx, ny, nz] = tile.rn;
        const dotL = Math.max(0, nx * lx + ny * ly + nz * lz);
        const spec = Math.pow(dotL, 5.5);
        const rimGlow = Math.max(0, 1 - nz) * 0.5 + tile.open * 0.7;

        let edgeRGB = pal.edgeGlow;
        if (th === 'fusion' && nx > 0) edgeRGB = [46, 204, 255];

        const rCol = Math.min(
          255,
          Math.round(pal.frontDark[0] * (0.4 + nz * 0.6) + pal.specColor[0] * spec * 0.95 + edgeRGB[0] * tile.open * 0.18)
        );
        const gCol = Math.min(
          255,
          Math.round(pal.frontDark[1] * (0.4 + nz * 0.6) + pal.specColor[1] * spec * 0.95 + edgeRGB[1] * tile.open * 0.18)
        );
        const bCol = Math.min(
          255,
          Math.round(pal.frontDark[2] * (0.4 + nz * 0.6) + pal.specColor[2] * spec * 0.95 + edgeRGB[2] * tile.open * 0.18)
        );

        ctx.beginPath();
        tile.pts2d.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();

        ctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, 0.96)`;
        ctx.fill();

        // Hot backlit bevel along hex tile edges
        ctx.strokeStyle = `rgba(${edgeRGB[0]}, ${edgeRGB[1]}, ${edgeRGB[2]}, ${Math.min(
          0.95,
          (0.18 + rimGlow * 0.55) * state.glow
        )})`;
        ctx.lineWidth = 0.85 + tile.open * 0.7;
        ctx.stroke();
      }

      // 6. Optional billowing talking plasma rim wave during Saying / active variations
      if (state.rippleStrength > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pts = 72;
        ctx.beginPath();
        for (let i = 0; i <= pts; i++) {
          const a = (i / pts) * Math.PI * 2;
          const wave =
            Math.sin(a * 7 + t * state.waveFreq * 0.85) * 0.045 * state.rippleStrength +
            Math.cos(a * 5 - t * state.waveFreq * 0.6) * 0.025 * state.rippleStrength;
          const rr = baseR * (1.03 + wave);
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.strokeStyle = `${pal.rimWave}${0.48 * state.rippleStrength})`;
        ctx.lineWidth = 2.0;
        ctx.shadowColor = pal.coreMid;
        ctx.shadowBlur = 12;
        ctx.stroke();
        ctx.restore();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [size]);

  return (
    <div
      className="fiery-orb-stage-inner"
      style={{ width: size, height: size }}
      onClick={handleClick}
      role="button"
      tabIndex={0}
      aria-label={`Transforming Hex Orb (${variant}, ${theme}) — click to shatter & swirl`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick(e);
        }
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          display: 'block',
          cursor: 'pointer',
        }}
      />
    </div>
  );
}

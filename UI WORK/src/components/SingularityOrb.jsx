import React, { useEffect, useRef, useState, useCallback } from 'react';

const PALETTES = {
  red: {
    rimBright: [255, 195, 130],
    rimMid: [255, 52, 22],
    rimDeep: [130, 8, 12],
    cloudGlow: 'rgba(255, 48, 20, ',
    ribbonTail: 'rgba(180, 14, 16, 0)',
    ribbonMid: 'rgba(255, 54, 24, ',
    ribbonHot: 'rgba(255, 225, 165, ',
    flareCore: 'rgba(255, 248, 228, ',
    emberColor: [255, 145, 55],
    halo: 'rgba(255, 38, 18, ',
  },
  blue: {
    rimBright: [210, 250, 255],
    rimMid: [38, 198, 255],
    rimDeep: [8, 52, 155],
    cloudGlow: 'rgba(38, 192, 255, ',
    ribbonTail: 'rgba(12, 70, 180, 0)',
    ribbonMid: 'rgba(36, 188, 255, ',
    ribbonHot: 'rgba(220, 252, 255, ',
    flareCore: 'rgba(240, 253, 255, ',
    emberColor: [105, 225, 255],
    halo: 'rgba(32, 178, 255, ',
  },
  fusion: {
    rimBright: [255, 232, 250],
    rimMid: [185, 65, 255],
    rimDeep: [18, 72, 195],
    cloudGlow: 'rgba(165, 72, 255, ',
    ribbonTail: 'rgba(32, 80, 210, 0)',
    ribbonMid: 'rgba(255, 65, 42, ',
    ribbonHot: 'rgba(140, 232, 255, ',
    flareCore: 'rgba(255, 250, 255, ',
    emberColor: [255, 130, 95],
    halo: 'rgba(165, 65, 255, ',
  },
};

const VARIANT_CONFIG = {
  still: {
    speed: 0.45,
    rimWaveAmp: 0.018,
    rimWaveFreq: 1.5,
    rimBrightness: 0.55,
    ribbonEnergy: 0.38,
    emberOpacity: 0.18,
    speechMode: false,
    crownOpacity: 0.0,
  },
  thinking: {
    speed: 1.45,
    rimWaveAmp: 0.042,
    rimWaveFreq: 2.8,
    rimBrightness: 0.78,
    ribbonEnergy: 0.72,
    emberOpacity: 0.48,
    speechMode: false,
    crownOpacity: 0.0,
  },
  saying: {
    speed: 2.05,
    rimWaveAmp: 0.075,
    rimWaveFreq: 6.5,
    rimBrightness: 0.96,
    ribbonEnergy: 0.88,
    emberOpacity: 0.58,
    speechMode: true,
    crownOpacity: 0.0,
  },
  finding: {
    speed: 3.4,
    rimWaveAmp: 0.068,
    rimWaveFreq: 5.2,
    rimBrightness: 1.0,
    ribbonEnergy: 1.0,
    emberOpacity: 1.0,
    speechMode: false,
    crownOpacity: 0.0,
  },
  results: {
    speed: 0.85,
    rimWaveAmp: 0.024,
    rimWaveFreq: 2.0,
    rimBrightness: 0.85,
    ribbonEnergy: 0.65,
    emberOpacity: 0.35,
    speechMode: false,
    crownOpacity: 1.0,
  },
  shatter: {
    speed: 2.8,
    rimWaveAmp: 0.092,
    rimWaveFreq: 4.8,
    rimBrightness: 1.0,
    ribbonEnergy: 1.0,
    emberOpacity: 0.95,
    speechMode: false,
    crownOpacity: 0.0,
  },
  vortex: {
    speed: 4.2,
    rimWaveAmp: 0.058,
    rimWaveFreq: 7.5,
    rimBrightness: 0.95,
    ribbonEnergy: 0.95,
    emberOpacity: 0.9,
    speechMode: false,
    crownOpacity: 0.0,
  },
};

function traceSmoothClosed(ctx, pts) {
  const n = pts.length;
  if (n < 3) return;
  const startMidX = (pts[n - 1].x + pts[0].x) * 0.5;
  const startMidY = (pts[n - 1].y + pts[0].y) * 0.5;
  ctx.moveTo(startMidX, startMidY);
  for (let i = 0; i < n; i++) {
    const next = pts[(i + 1) % n];
    const midX = (pts[i].x + next.x) * 0.5;
    const midY = (pts[i].y + next.y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  ctx.closePath();
}

function traceSmoothOpen(ctx, pts) {
  if (pts.length < 2) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const xc = (pts[i].x + pts[i + 1].x) * 0.5;
    const yc = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

/**
 * SingularityOrb
 * Fuses the void-core billowing rim clouds (WhatsApp_Video_2026-12-07_at_11.19.16_PM.mp4)
 * with silky 3D comet orbital ribbons & floating ember motes.
 */
export default function SingularityOrb({
  variant = 'still',
  theme = 'red',
  isActive = false,
  onClick,
  size = 264,
}) {
  const canvasRef = useRef(null);
  const [bursting, setBursting] = useState(false);
  const timerRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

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

  const handlePointerMove = useCallback((e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerRef.current.tx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    pointerRef.current.ty = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
  }, []);

  const handlePointerLeave = useCallback(() => {
    pointerRef.current.tx = 0;
    pointerRef.current.ty = 0;
  }, []);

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
    const baseR = size * 0.33;

    const embers = Array.from({ length: 30 }, (_, i) => ({
      angle: (i / 30) * Math.PI * 2,
      tilt: ((i * 73) % 100) / 100 - 0.5,
      speed: 0.65 + ((i * 37) % 100) / 70,
      orbitScale: 0.68 + ((i * 53) % 100) / 145, // both inside and orbiting outside
      size: 1.8 + ((i * 29) % 10) * 0.3,
      phase: i * 0.7,
    }));

    const ribbons = [
      { rx: 0.52, ry: 0.32, rz: 0.14, speed: 0.58, phase: 0.1, arcLen: Math.PI * 1.42, lw: 2.3, hot: true },
      { rx: -0.74, ry: 0.62, rz: -0.45, speed: -0.72, phase: 1.9, arcLen: Math.PI * 1.32, lw: 1.9, hot: true },
      { rx: 0.22, ry: -0.9, rz: 0.62, speed: 0.84, phase: 3.6, arcLen: Math.PI * 1.24, lw: 1.5, hot: false },
      { rx: -0.42, ry: -0.48, rz: -0.82, speed: -0.52, phase: 5.1, arcLen: Math.PI * 1.15, lw: 1.3, hot: false },
    ];

    const state = {
      ...VARIANT_CONFIG.still,
      speechBlend: 0,
      time: 0,
    };

    let animId;
    let lastTime = performance.now();

    const render = (now) => {
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.05);
      lastTime = now;

      const { variant: v, theme: th, isActive: active, bursting: burst } = propsRef.current;
      const effectiveKey = active || burst ? 'finding' : v;
      const target = VARIANT_CONFIG[effectiveKey] || VARIANT_CONFIG.still;
      const pal = PALETTES[th] || PALETTES.red;

      const k = Math.min(1, dt * 4.2);
      state.speed += (target.speed - state.speed) * k;
      state.rimWaveAmp += (target.rimWaveAmp - state.rimWaveAmp) * k;
      state.rimWaveFreq += (target.rimWaveFreq - state.rimWaveFreq) * k;
      state.rimBrightness += (target.rimBrightness - state.rimBrightness) * k;
      state.ribbonEnergy += (target.ribbonEnergy - state.ribbonEnergy) * k;
      state.emberOpacity += (target.emberOpacity - state.emberOpacity) * k;
      state.crownOpacity += (target.crownOpacity - state.crownOpacity) * k;
      state.speechBlend += ((target.speechMode ? 1 : 0) - state.speechBlend) * k;

      pointerRef.current.x += (pointerRef.current.tx - pointerRef.current.x) * Math.min(1, dt * 6);
      pointerRef.current.y += (pointerRef.current.ty - pointerRef.current.y) * Math.min(1, dt * 6);

      state.time += dt * state.speed;
      const t = state.time;

      // Live vocal amplitude + organic fallback cadence
      const liveLevel =
        typeof window !== 'undefined' && typeof window.__MIRAI_SPEECH_LEVEL__ === 'number'
          ? window.__MIRAI_SPEECH_LEVEL__
          : 0;
      const organicWave = 0.35 + 0.65 * Math.max(0, 0.5 + 0.5 * Math.sin(t * 2.2) * Math.cos(t * 1.05));
      const voiceDrive = liveLevel > 0.02 ? 0.25 + liveLevel * 0.95 : organicWave;
      const speechEnv = 1 - state.speechBlend + state.speechBlend * voiceDrive;

      const r = baseR * (1 + Math.sin(t * 1.3) * 0.012 + (speechEnv - 1) * 0.045 * state.speechBlend);

      ctx.clearRect(0, 0, size, size);

      // 1. Soft atmospheric outer glow (clamped inside canvas so zero square clip)
      const auraR = Math.min(size * 0.488, r * 1.44);
      const auraGrad = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, auraR);
      auraGrad.addColorStop(0, `${pal.halo}${0.18 * state.rimBrightness})`);
      auraGrad.addColorStop(0.55, `${pal.halo}${0.06 * state.rimBrightness})`);
      auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();

      // 2. Pitch-dark gravitational singularity core + inner billowing rim clouds (Video 2!)
      const rimPtsOuter = [];
      const lobeCount = 6;
      const rimSegments = 56;
      for (let i = 0; i < rimSegments; i++) {
        const a = (i / rimSegments) * Math.PI * 2;
        const w =
          (Math.sin(a * lobeCount + t * state.rimWaveFreq) * state.rimWaveAmp +
            Math.cos(a * (lobeCount - 2) - t * state.rimWaveFreq * 0.72) * (state.rimWaveAmp * 0.65) +
            Math.sin(a * (lobeCount + 3) + t * state.rimWaveFreq * 1.3) * (state.rimWaveAmp * 0.35)) *
          speechEnv;
        const rr = r * (1 + w);
        rimPtsOuter.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr });
      }

      ctx.save();
      ctx.beginPath();
      traceSmoothClosed(ctx, rimPtsOuter);
      ctx.fillStyle = '#020104';
      ctx.fill();
      ctx.clip();

      // Inward-bleeding smoky plasma clouds hugging the silhouette rim (exact Video 2 effect!)
      ctx.globalCompositeOperation = 'lighter';
      const cloudGrad = ctx.createRadialGradient(cx, cy, r * 0.42, cx, cy, r * 1.06);
      cloudGrad.addColorStop(0, 'rgba(0,0,0,0)');
      cloudGrad.addColorStop(0.58, `${pal.cloudGlow}${0.08 * state.rimBrightness})`);
      cloudGrad.addColorStop(0.86, `${pal.cloudGlow}${0.38 * state.rimBrightness * speechEnv})`);
      cloudGrad.addColorStop(1, `rgba(${pal.rimBright[0]}, ${pal.rimBright[1]}, ${pal.rimBright[2]}, ${0.55 * state.rimBrightness})`);
      ctx.fillStyle = cloudGrad;
      ctx.fillRect(0, 0, size, size);

      // 3. Silky 3D Euler-rotated comet ribbons sweeping inside the dark sphere (Image 1, ultra-smooth!)
      const pxShift = pointerRef.current.x * 0.35;
      const pyShift = pointerRef.current.y * 0.35;
      const samples = 42;

      ribbons.forEach((rib, idx) => {
        const rot = t * rib.speed + rib.phase;
        const tiltX = rib.rx + pyShift + Math.sin(t * 0.4 + idx) * (0.1 + state.ribbonEnergy * 0.14);
        const tiltY = rib.ry + pxShift + t * 0.2 * (idx % 2 === 0 ? 1 : -1);
        const tiltZ = rib.rz + t * 0.14;

        const cosX = Math.cos(tiltX), sinX = Math.sin(tiltX);
        const cosY = Math.cos(tiltY), sinY = Math.sin(tiltY);
        const cosZ = Math.cos(tiltZ), sinZ = Math.sin(tiltZ);

        const pts = [];
        for (let i = 0; i <= samples; i++) {
          const prog = i / samples;
          const u = rot + prog * rib.arcLen;
          let x = Math.cos(u), y = Math.sin(u), z = 0;

          const y1 = y * cosX - z * sinX;
          const z1 = y * sinX + z * cosX;
          y = y1; z = z1;

          const x2 = x * cosY + z * sinY;
          const z2 = -x * sinY + z * cosY;
          x = x2; z = z2;

          const x3 = x * cosZ - y * sinZ;
          const y3 = x * sinZ + y * cosZ;
          x = x3; y = y3;

          pts.push({ x: cx + x * r * 0.94, y: cy + y * r * 0.94 });
        }

        const pStart = pts[0];
        const pEnd = pts[pts.length - 1];

        // Soft glowing trail
        const trailGrad = ctx.createLinearGradient(pStart.x, pStart.y, pEnd.x, pEnd.y);
        trailGrad.addColorStop(0, pal.ribbonTail);
        trailGrad.addColorStop(0.5, `${pal.ribbonMid}${0.22 + state.ribbonEnergy * 0.35})`);
        trailGrad.addColorStop(0.88, `${pal.ribbonHot}${0.45 + state.ribbonEnergy * 0.45})`);
        trailGrad.addColorStop(1, 'rgba(255,255,255,0.06)');

        ctx.beginPath();
        traceSmoothOpen(ctx, pts);
        ctx.strokeStyle = trailGrad;
        ctx.lineWidth = rib.lw * (1.4 + state.ribbonEnergy * 1.1);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = `${pal.ribbonMid}0.75)`;
        ctx.shadowBlur = 12;
        ctx.stroke();

        // Crisp hot inner core line
        ctx.beginPath();
        traceSmoothOpen(ctx, pts);
        ctx.strokeStyle = trailGrad;
        ctx.lineWidth = rib.lw * 0.72;
        ctx.shadowBlur = 6;
        ctx.stroke();

        // Comet head flare
        if (rib.hot) {
          const tip = pts[Math.floor(pts.length * 0.88)];
          const flR = r * (0.1 + state.ribbonEnergy * 0.12);
          const flG = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, flR);
          flG.addColorStop(0, `${pal.flareCore}${0.45 + state.ribbonEnergy * 0.5})`);
          flG.addColorStop(0.38, `${pal.ribbonMid}${0.3 + state.ribbonEnergy * 0.35})`);
          flG.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = flG;
          ctx.beginPath();
          ctx.arc(tip.x, tip.y, flR, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      ctx.restore();

      // 4. Razor-bright undulating rim contour (signature Video 2 glow)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let pass = 0; pass < 2; pass++) {
        const pts = [];
        for (let i = 0; i < rimSegments; i++) {
          const a = (i / rimSegments) * Math.PI * 2;
          const w =
            (Math.sin(a * lobeCount + t * state.rimWaveFreq + pass * 1.2) * state.rimWaveAmp +
              Math.cos(a * (lobeCount - 2) - t * state.rimWaveFreq * 0.72) * (state.rimWaveAmp * 0.65)) *
            speechEnv;
          const rr = r * (1 + w);
          pts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr });
        }
        ctx.beginPath();
        traceSmoothClosed(ctx, pts);
        const [br, bg, bb] = pass === 0 ? pal.rimBright : pal.rimMid;
        ctx.strokeStyle = `rgba(${br}, ${bg}, ${bb}, ${
          (pass === 0 ? 0.68 : 0.38) * state.rimBrightness * speechEnv
        })`;
        ctx.lineWidth = pass === 0 ? 1.8 : 3.2;
        ctx.shadowColor = `rgb(${pal.rimMid[0]}, ${pal.rimMid[1]}, ${pal.rimMid[2]})`;
        ctx.shadowBlur = pass === 0 ? 10 : 18;
        ctx.stroke();
      }
      ctx.restore();

      // 5. Crisp orbital precision crown for Results state
      if (state.crownOpacity > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const arc0 = t * 0.8;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.11, arc0, arc0 + Math.PI * 1.2);
        ctx.strokeStyle = `rgba(${pal.rimBright[0]}, ${pal.rimBright[1]}, ${pal.rimBright[2]}, ${0.52 * state.crownOpacity})`;
        ctx.lineWidth = 1.5;
        ctx.shadowColor = `rgb(${pal.rimMid[0]}, ${pal.rimMid[1]}, ${pal.rimMid[2]})`;
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.restore();
      }

      // 6. Floating 3D ember motes inside & orbiting the sphere (Image 1 aesthetic)
      if (state.emberOpacity > 0.03) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const [er, eg, eb] = pal.emberColor;
        embers.forEach((em) => {
          const a = em.angle + t * em.speed;
          const rad = r * em.orbitScale;
          const ex = cx + Math.cos(a) * rad;
          const ey = cy + Math.sin(a) * rad * (0.48 + Math.sin(em.tilt * Math.PI + t * 0.4) * 0.42);
          const alpha = state.emberOpacity * (0.28 + 0.62 * Math.sin(t * 3.2 + em.phase));
          if (alpha <= 0.02) return;

          const gr = em.size * (0.8 + state.emberOpacity * 0.45);
          const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, gr);
          g.addColorStop(0, `rgba(255, 245, 225, ${alpha})`);
          g.addColorStop(0.45, `rgba(${er}, ${eg}, ${eb}, ${alpha * 0.7})`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(ex, ey, gr, 0, Math.PI * 2);
          ctx.fill();
        });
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
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      role="button"
      tabIndex={0}
      aria-label={`Singularity Orb (${variant}, ${theme}) — click to ignite swirl`}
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

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'motion/react';
import { SmokeRing, Warp } from '@paper-design/shaders-react';

const PALETTES = {
  red: {
    warpStill: ['#060102', '#3a0307', '#9e0b12', '#d91c18'],
    warpActive: ['#1c0304', '#b80d12', '#ff3b1a', '#ffbe55'],
    ringStill: ['#ff4526', '#a80b12', '#330205'],
    ringActive: ['#fff6db', '#ff942e', '#ff2419', '#7d060c'],
    halo: 'rgba(255, 58, 25, 0.48)',
    haloDeep: 'rgba(180, 14, 16, 0.2)',
    rippleColor: 'rgba(255, 88, 38, ',
    sparkCore: '#fff5d6',
    sparkMid: '#ff8b2e',
  },
  blue: {
    warpStill: ['#02050c', '#051f4d', '#0b5ed7', '#2bc4ff'],
    warpActive: ['#03091a', '#0b44b8', '#1ea7ff', '#c9f5ff'],
    ringStill: ['#3be0ff', '#0b5cd6', '#041236'],
    ringActive: ['#e8fbff', '#5ee3ff', '#1688ff', '#07246b'],
    halo: 'rgba(42, 185, 255, 0.48)',
    haloDeep: 'rgba(12, 75, 190, 0.22)',
    rippleColor: 'rgba(85, 220, 255, ',
    sparkCore: '#e8fbff',
    sparkMid: '#3ad4ff',
  },
  fusion: {
    warpStill: ['#05020a', '#4a0728', '#1546b8', '#ff3526'],
    warpActive: ['#0d0318', '#9c0c34', '#268cff', '#ff9640'],
    ringStill: ['#52d1ff', '#ff3b26', '#160936'],
    ringActive: ['#fff2e0', '#4dd8ff', '#ff3824', '#6d128a'],
    halo: 'rgba(185, 70, 255, 0.45)',
    haloDeep: 'rgba(25, 110, 235, 0.22)',
    rippleColor: 'rgba(130, 180, 255, ',
    sparkCore: '#ffffff',
    sparkMid: '#ff6e42',
  },
};

const VARIANT_MOTION = {
  still: {
    // Calm, poised, minimal dark core — zero distracting outer wire loops
    warpSpeed: 0.45,
    warpSwirl: 0.38,
    warpDistortion: 0.14,
    warpScale: 1.2,
    ringSpeed: 0.42,
    ringThickness: 0.045,
    ringNoiseScale: 1.35,
    ringRadius: 0.37,
    ringInnerShape: 0.92,
    haloOpacity: 0.22,
    haloScale: 1.0,
    rippleAmp: 0.0,
    rippleFreq: 1.2,
    rippleOpacity: 0.0,
    speechMode: false,
    resultsCrown: 0.0,
    morphDuration: 5.0,
    animateShape: {
      scale: [1, 1.014, 1],
      borderRadius: '50% 50% 50% 50% / 50% 50% 50% 50%',
    },
    flameOpacity: 0.08,
    sparksOpacity: 0,
  },
  thinking: {
    warpSpeed: 2.2,
    warpSwirl: 1.15,
    warpDistortion: 0.42,
    warpScale: 1.0,
    ringSpeed: 1.9,
    ringThickness: 0.32,
    ringNoiseScale: 2.2,
    ringRadius: 0.35,
    ringInnerShape: 1.25,
    haloOpacity: 0.55,
    haloScale: 1.05,
    rippleAmp: 0.025,
    rippleFreq: 3.0,
    rippleOpacity: 0.38,
    speechMode: false,
    resultsCrown: 0.0,
    morphDuration: 2.4,
    animateShape: {
      scaleX: [0.98, 1.03, 0.985, 1.025, 0.98],
      scaleY: [1.025, 0.98, 1.03, 0.985, 1.025],
      borderRadius: [
        '49% 51% 50% 50% / 51% 49% 50% 50%',
        '51% 49% 48% 52% / 49% 51% 50% 50%',
        '49% 51% 50% 50% / 51% 49% 50% 50%',
      ],
    },
    flameOpacity: 0.45,
    sparksOpacity: 0.35,
  },
  saying: {
    // Natural vocal cadence + billowing silky plasma rim waves
    warpSpeed: 2.8,
    warpSwirl: 0.72,
    warpDistortion: 0.38,
    warpScale: 0.95,
    ringSpeed: 2.2,
    ringThickness: 0.19,
    ringNoiseScale: 1.75,
    ringRadius: 0.38,
    ringInnerShape: 0.96,
    haloOpacity: 0.72,
    haloScale: 1.07,
    rippleAmp: 0.068,
    rippleFreq: 6.2,
    rippleOpacity: 0.92,
    speechMode: true,
    resultsCrown: 0.0,
    morphDuration: 1.35,
    animateShape: {
      scale: [0.985, 1.045, 0.992, 1.058, 1.005, 1.035, 0.985],
      borderRadius: [
        '48% 52% 51% 49% / 51% 49% 50% 50%',
        '52% 48% 48% 52% / 49% 51% 52% 48%',
        '49% 51% 52% 48% / 51% 48% 49% 51%',
        '48% 52% 51% 49% / 51% 49% 50% 50%',
      ],
    },
    flameOpacity: 0.62,
    sparksOpacity: 0.4,
  },
  finding: {
    warpSpeed: 5.5,
    warpSwirl: 1.65,
    warpDistortion: 0.68,
    warpScale: 0.82,
    ringSpeed: 4.5,
    ringThickness: 0.52,
    ringNoiseScale: 2.8,
    ringRadius: 0.38,
    ringInnerShape: 1.55,
    haloOpacity: 0.95,
    haloScale: 1.14,
    rippleAmp: 0.055,
    rippleFreq: 5.0,
    rippleOpacity: 0.72,
    speechMode: false,
    resultsCrown: 0.0,
    morphDuration: 1.35,
    animateShape: {
      scaleX: [0.97, 1.05, 0.98, 1.04, 0.97],
      scaleY: [1.04, 0.98, 1.05, 0.97, 1.04],
      borderRadius: [
        '47% 53% 52% 48% / 53% 47% 49% 51%',
        '53% 47% 47% 53% / 48% 52% 51% 49%',
        '47% 53% 52% 48% / 53% 47% 49% 51%',
      ],
    },
    flameOpacity: 1.0,
    sparksOpacity: 1.0,
  },
  results: {
    // High-clarity luminous focus crown + smooth laminar aurora flow
    warpSpeed: 0.9,
    warpSwirl: 0.42,
    warpDistortion: 0.18,
    warpScale: 1.08,
    ringSpeed: 0.95,
    ringThickness: 0.16,
    ringNoiseScale: 1.4,
    ringRadius: 0.4,
    ringInnerShape: 0.85,
    haloOpacity: 0.68,
    haloScale: 1.06,
    rippleAmp: 0.01,
    rippleFreq: 1.8,
    rippleOpacity: 0.48,
    speechMode: false,
    resultsCrown: 1.0,
    morphDuration: 3.4,
    animateShape: {
      scale: [1, 1.022, 1],
      borderRadius: '50% 50% 50% 50% / 50% 50% 50% 50%',
    },
    flameOpacity: 0.38,
    sparksOpacity: 0.28,
  },
  shatter: {
    warpSpeed: 4.8,
    warpSwirl: 1.9,
    warpDistortion: 0.78,
    warpScale: 0.78,
    ringSpeed: 3.8,
    ringThickness: 0.6,
    ringNoiseScale: 3.2,
    ringRadius: 0.36,
    ringInnerShape: 1.75,
    haloOpacity: 0.9,
    haloScale: 1.16,
    rippleAmp: 0.075,
    rippleFreq: 6.2,
    rippleOpacity: 0.82,
    speechMode: false,
    resultsCrown: 0.0,
    morphDuration: 1.25,
    animateShape: {
      scaleX: [0.95, 1.07, 0.96, 1.05, 0.95],
      scaleY: [1.06, 0.95, 1.06, 0.96, 1.06],
      borderRadius: [
        '46% 54% 52% 48% / 54% 46% 48% 52%',
        '54% 46% 46% 54% / 47% 53% 52% 48%',
        '46% 54% 52% 48% / 54% 46% 48% 52%',
      ],
    },
    flameOpacity: 0.95,
    sparksOpacity: 0.95,
  },
  vortex: {
    warpSpeed: 6.5,
    warpSwirl: 2.35,
    warpDistortion: 0.62,
    warpScale: 0.85,
    ringSpeed: 5.2,
    ringThickness: 0.42,
    ringNoiseScale: 2.5,
    ringRadius: 0.37,
    ringInnerShape: 1.4,
    haloOpacity: 0.88,
    haloScale: 1.12,
    rippleAmp: 0.055,
    rippleFreq: 8.5,
    rippleOpacity: 0.76,
    speechMode: false,
    resultsCrown: 0.0,
    morphDuration: 1.0,
    animateShape: {
      scaleX: [0.97, 1.03, 0.97],
      scaleY: [1.03, 0.97, 1.03],
      borderRadius: [
        '48% 52% 50% 50% / 51% 49% 52% 48%',
        '52% 48% 49% 51% / 48% 52% 50% 50%',
        '48% 52% 50% 50% / 51% 49% 52% 48%',
      ],
    },
    flameOpacity: 0.9,
    sparksOpacity: 0.85,
  },
};

const RISING_SPARKS = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  x: ((i * 37) % 120) - 60,
  drift: ((i * 23) % 40) - 20,
  size: 2.5 + (i % 4) * 1.3,
  duration: 1.3 + (i % 5) * 0.32,
  delay: (i % 7) * 0.18,
}));

/**
 * Normal liquid-fire / electric-plasma orb with billowing talking rim waves (Video 2).
 */
export default function FieryOrb({
  variant = 'still',
  theme = 'red',
  isActive = false,
  onClick,
  size = 256,
}) {
  const [bursting, setBursting] = useState(false);
  const timerRef = useRef(null);
  const rippleCanvasRef = useRef(null);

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

  const effectiveKey = isActive || bursting ? 'finding' : variant;
  const preset = VARIANT_MOTION[effectiveKey] || VARIANT_MOTION.still;
  const pal = PALETTES[theme] || PALETTES.red;

  const isEnergized = effectiveKey !== 'still';
  const warpColors = isEnergized ? pal.warpActive : pal.warpStill;
  const ringColors = isEnergized ? pal.ringActive : pal.ringStill;

  const ripplePropsRef = useRef({ preset, pal });
  useEffect(() => {
    ripplePropsRef.current = { preset, pal };
  }, [preset, pal]);

  // Billowing plasma contour wave ring (inspired by Video 2)
  useEffect(() => {
    const canvas = rippleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = size / 2;
    const cy = size / 2;
    const rBase = size * 0.39;
    let amp = preset.rippleAmp;
    let freq = preset.rippleFreq;
    let rOp = preset.rippleOpacity;
    let crown = preset.resultsCrown;
    let speechBlend = preset.speechMode ? 1 : 0;
    let time = 0;
    let last = performance.now();
    let animId;

    const loop = (now) => {
      const dt = Math.min(Math.max((now - last) / 1000, 0.001), 0.05);
      last = now;
      const { preset: p, pal: c } = ripplePropsRef.current;
      const k = Math.min(1, dt * 4.5);
      amp += (p.rippleAmp - amp) * k;
      freq += (p.rippleFreq - freq) * k;
      rOp += (p.rippleOpacity - rOp) * k;
      crown += (p.resultsCrown - crown) * k;
      speechBlend += ((p.speechMode ? 1 : 0) - speechBlend) * k;
      time += dt;

      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Live vocal amplitude + organic fallback cadence
      const liveLevel =
        typeof window !== 'undefined' && typeof window.__MIRAI_SPEECH_LEVEL__ === 'number'
          ? window.__MIRAI_SPEECH_LEVEL__
          : 0;
      const organicWave =
        0.32 + 0.68 * Math.max(0, 0.5 + 0.5 * Math.sin(time * 3.1) * Math.cos(time * 1.45));
      const voiceDrive = liveLevel > 0.02 ? 0.22 + liveLevel * 1.05 : organicWave;
      const speechEnv = 1 - speechBlend + speechBlend * voiceDrive;

      if (rOp > 0.01) {
        for (let l = 0; l < 2; l++) {
          const lobes = 5 + l * 3;
          const pts = 72;
          ctx.beginPath();
          for (let i = 0; i <= pts; i++) {
            const a = (i / pts) * Math.PI * 2;
            const wave =
              (Math.sin(a * lobes + time * freq + l * 1.4) * amp +
                Math.cos(a * (lobes - 2) - time * freq * 0.65) * (amp * 0.6)) *
              speechEnv;
            const rr = rBase * (1 + wave);
            const px = cx + Math.cos(a) * rr;
            const py = cy + Math.sin(a) * rr;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.strokeStyle = `${c.rippleColor}${(l === 0 ? 0.58 : 0.28) * rOp * speechEnv})`;
          ctx.lineWidth = l === 0 ? 2.1 : 1.3;
          ctx.shadowColor = c.halo;
          ctx.shadowBlur = 14;
          ctx.stroke();
        }
      }

      // Crisp orbital precision crown for Results state
      if (crown > 0.02) {
        const arcStart = time * 0.7;
        ctx.beginPath();
        ctx.arc(cx, cy, rBase * 1.07, arcStart, arcStart + Math.PI * 1.15);
        ctx.strokeStyle = `${c.rippleColor}${0.55 * crown})`;
        ctx.lineWidth = 1.6;
        ctx.shadowColor = c.halo;
        ctx.shadowBlur = 10;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, rBase * 1.13, -arcStart * 0.7, -arcStart * 0.7 + Math.PI * 0.75);
        ctx.strokeStyle = `${c.rippleColor}${0.3 * crown})`;
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }

      ctx.restore();
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [size]);

  return (
    <motion.div
      className="fiery-orb-stage-inner"
      style={{ width: size, height: size }}
      onClick={handleClick}
      role="button"
      tabIndex={0}
      aria-label={`Normal Chatbot Orb (${effectiveKey}, ${theme}) — click to ignite swirl`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick(e);
        }
      }}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.94 }}
    >
      {/* 1. Ambient Halo */}
      <motion.div
        className="orb-ambient-halo"
        style={{
          background: `radial-gradient(circle at 50% 50%, ${pal.halo} 0%, ${pal.haloDeep} 45%, transparent 72%)`,
        }}
        animate={{ opacity: preset.haloOpacity, scale: preset.haloScale }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        aria-hidden="true"
      />

      {/* 2. Upward Flame Crown */}
      <motion.div
        className="orb-flame-crown"
        style={{
          background: `radial-gradient(ellipse at 50% 62%, ${pal.halo} 0%, ${pal.haloDeep} 45%, transparent 74%)`,
        }}
        animate={{
          opacity: preset.flameOpacity,
          scaleY: [1, 1.12, 0.96, 1.08, 1],
          rotate: [-3, 4, -2, 3, -3],
        }}
        transition={{
          opacity: { duration: 0.45 },
          scaleY: { repeat: Infinity, duration: 1.5, ease: 'easeInOut' },
          rotate: { repeat: Infinity, duration: 2.1, ease: 'easeInOut' },
        }}
        aria-hidden="true"
      />

      {/* 3. Morphing Liquid-Fire / Plasma Sphere */}
      <motion.div
        className="orb-shader-mask"
        animate={preset.animateShape}
        transition={{
          repeat: Infinity,
          duration: preset.morphDuration,
          ease: 'easeInOut',
        }}
      >
        <Warp
          colors={warpColors}
          speed={preset.warpSpeed}
          swirl={preset.warpSwirl}
          distortion={preset.warpDistortion}
          softness={1}
          proportion={0.55}
          shape="checks"
          shapeScale={0.18}
          scale={preset.warpScale}
          fit="cover"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            opacity: 0.9,
          }}
        />

        <div className="orb-smoke-overlay">
          <SmokeRing
            colorBack="#00000000"
            colors={ringColors}
            speed={preset.ringSpeed}
            noiseScale={preset.ringNoiseScale}
            noiseIterations={4}
            radius={preset.ringRadius}
            thickness={preset.ringThickness}
            innerShape={preset.ringInnerShape}
            scale={1.06}
            fit="contain"
            style={{ width: '100%', height: '100%', display: 'block' }}
          />
        </div>

        <div className="orb-glass-dome" aria-hidden="true" />
      </motion.div>

      {/* 4. Billowing Talking Rim Ripples */}
      <canvas
        ref={rippleCanvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: `${size}px`,
          height: `${size}px`,
          pointerEvents: 'none',
        }}
        aria-hidden="true"
      />

      {/* 5. Rising Sparks */}
      <motion.div
        className="orb-rising-sparks"
        animate={{ opacity: preset.sparksOpacity }}
        transition={{ duration: 0.4 }}
        aria-hidden="true"
      >
        {RISING_SPARKS.map((sp) => (
          <motion.span
            key={sp.id}
            className="orb-spark-ember"
            style={{
              width: sp.size,
              height: sp.size,
              left: `calc(50% + ${sp.x}px)`,
              bottom: '28%',
              background: `radial-gradient(circle, ${pal.sparkCore} 0%, ${pal.sparkMid} 55%, transparent 100%)`,
              boxShadow: `0 0 10px ${pal.sparkMid}`,
            }}
            animate={{
              y: [0, -110 - (sp.id % 4) * 18],
              x: [0, sp.drift, sp.drift * 0.4],
              opacity: [0, 0.95, 0],
              scale: [0.5, 1.15, 0.2],
            }}
            transition={{
              repeat: Infinity,
              duration: sp.duration,
              delay: sp.delay,
              ease: 'easeOut',
            }}
          />
        ))}
      </motion.div>
    </motion.div>
  );
}

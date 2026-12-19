// Shared MIRAI color theme registry + dynamic custom accent derivation.

export const MIRAI_THEMES = {
  red: {
    id: 'red',
    label: 'Red',
    swatch: '#ff3b1f',
    mesh: ['#050102', '#3a0408', '#a81014', '#ff3b1f'],
    aurora: ['#ffffff', '#ff8847', '#ff2a1f', '#ffc099'],
    orb: {
      coreBright: 'rgba(255, 165, 95, 0.72)',
      coreMid: 'rgba(255, 22, 14, 0.52)',
      coreDeep: 'rgba(110, 4, 8, 0.25)',
      halo: 'rgba(255, 28, 16, ',
      backHex: [210, 14, 14],
      frontDark: [18, 6, 7],
      edgeGlow: [255, 42, 22],
      specColor: [255, 240, 232],
      rimWave: 'rgba(255, 65, 32, ',
      singularity: {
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
      fiery: {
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
    },
  },
  blue: {
    id: 'blue',
    label: 'Blue',
    swatch: '#1ea7ff',
    mesh: ['#02050c', '#051f4d', '#0b5ed7', '#2bc4ff'],
    aurora: ['#ffffff', '#72e6ff', '#1688ff', '#b8f4ff'],
    orb: {
      coreBright: 'rgba(180, 245, 255, 0.75)',
      coreMid: 'rgba(20, 175, 255, 0.52)',
      coreDeep: 'rgba(6, 48, 140, 0.25)',
      halo: 'rgba(28, 175, 255, ',
      backHex: [22, 168, 255],
      frontDark: [6, 12, 22],
      edgeGlow: [46, 204, 255],
      specColor: [232, 250, 255],
      rimWave: 'rgba(72, 215, 255, ',
      singularity: {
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
      fiery: {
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
    },
  },
  fusion: {
    id: 'fusion',
    label: 'Fusion',
    swatch: '#a855f7',
    mesh: ['#04020a', '#4d0826', '#1246b8', '#ff3b26'],
    aurora: ['#ffffff', '#52d8ff', '#ff4026', '#c99eff'],
    orb: {
      coreBright: 'rgba(255, 230, 245, 0.74)',
      coreMid: 'rgba(215, 42, 165, 0.48)',
      coreDeep: 'rgba(24, 65, 195, 0.28)',
      halo: 'rgba(165, 58, 255, ',
      backHex: [255, 38, 32],
      backHexAlt: [28, 172, 255],
      frontDark: [12, 8, 18],
      edgeGlow: [75, 188, 255],
      edgeGlowAlt: [46, 204, 255],
      specColor: [242, 246, 255],
      rimWave: 'rgba(130, 185, 255, ',
      singularity: {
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
      fiery: {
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
    },
  },
  electric_yellow: {
    id: 'electric_yellow',
    label: 'Electric Yellow',
    swatch: '#ffe600',
    mesh: ['#060501', '#292302', '#8f7b00', '#ffe600'],
    aurora: ['#ffffff', '#fff780', '#ffe600', '#facc15'],
    orb: {
      coreBright: 'rgba(255, 250, 175, 0.8)',
      coreMid: 'rgba(255, 226, 16, 0.56)',
      coreDeep: 'rgba(98, 80, 4, 0.28)',
      halo: 'rgba(255, 230, 12, ',
      backHex: [255, 224, 18],
      frontDark: [15, 14, 5],
      edgeGlow: [255, 240, 66],
      specColor: [255, 253, 225],
      rimWave: 'rgba(255, 238, 72, ',
      singularity: {
        rimBright: [255, 252, 188],
        rimMid: [255, 226, 20],
        rimDeep: [108, 88, 6],
        cloudGlow: 'rgba(255, 226, 18, ',
        ribbonTail: 'rgba(108, 88, 6, 0)',
        ribbonMid: 'rgba(255, 228, 22, ',
        ribbonHot: 'rgba(255, 252, 198, ',
        flareCore: 'rgba(255, 255, 235, ',
        emberColor: [255, 238, 84],
        halo: 'rgba(255, 228, 20, ',
      },
      fiery: {
        warpStill: ['#060501', '#292302', '#8f7b00', '#ffe600'],
        warpActive: ['#141102', '#7a6800', '#ffdf00', '#fff9a6'],
        ringStill: ['#fff04d', '#b59900', '#241f02'],
        ringActive: ['#ffffff', '#fff785', '#ffe600', '#705f00'],
        halo: 'rgba(255, 230, 0, 0.5)',
        haloDeep: 'rgba(148, 124, 0, 0.25)',
        rippleColor: 'rgba(255, 238, 70, ',
        sparkCore: '#ffffeb',
        sparkMid: '#ffe600',
      },
    },
  },
  deep_red: {
    id: 'deep_red',
    label: 'Deep Red',
    swatch: '#a80c1c',
    mesh: ['#040001', '#260106', '#660410', '#ad0c1e'],
    aurora: ['#ffe0e4', '#ff475b', '#b80c1f', '#6b0410'],
    orb: {
      coreBright: 'rgba(255, 130, 145, 0.72)',
      coreMid: 'rgba(176, 10, 28, 0.56)',
      coreDeep: 'rgba(72, 2, 10, 0.34)',
      halo: 'rgba(184, 12, 30, ',
      backHex: [172, 10, 28],
      frontDark: [16, 4, 6],
      edgeGlow: [224, 24, 48],
      specColor: [255, 228, 232],
      rimWave: 'rgba(220, 32, 54, ',
      singularity: {
        rimBright: [255, 152, 166],
        rimMid: [186, 14, 34],
        rimDeep: [76, 4, 12],
        cloudGlow: 'rgba(178, 12, 30, ',
        ribbonTail: 'rgba(76, 4, 12, 0)',
        ribbonMid: 'rgba(190, 16, 36, ',
        ribbonHot: 'rgba(255, 168, 180, ',
        flareCore: 'rgba(255, 232, 236, ',
        emberColor: [232, 52, 72],
        halo: 'rgba(182, 14, 32, ',
      },
      fiery: {
        warpStill: ['#040001', '#260106', '#660410', '#ad0c1e'],
        warpActive: ['#140103', '#6e0512', '#c41026', '#ff8594'],
        ringStill: ['#d91c34', '#6b0410', '#1c0104'],
        ringActive: ['#ffe4e8', '#ff596e', '#b50c20', '#4d020b'],
        halo: 'rgba(184, 12, 30, 0.48)',
        haloDeep: 'rgba(92, 4, 14, 0.28)',
        rippleColor: 'rgba(224, 36, 58, ',
        sparkCore: '#ffe6ea',
        sparkMid: '#e01b32',
      },
    },
  },
  bw_fusion: {
    id: 'bw_fusion',
    label: 'B&W Fusion',
    swatch: '#f4f4f5',
    swatchBg: 'linear-gradient(135deg, #09090b 46%, #ffffff 54%)',
    mesh: ['#020203', '#141418', '#52525b', '#f4f4f5'],
    aurora: ['#ffffff', '#a1a1aa', '#18181b', '#ffffff'],
    orb: {
      coreBright: 'rgba(255, 255, 255, 0.82)',
      coreMid: 'rgba(165, 168, 178, 0.48)',
      coreDeep: 'rgba(20, 20, 26, 0.34)',
      halo: 'rgba(244, 244, 248, ',
      backHex: [244, 244, 248],
      backHexAlt: [48, 48, 56],
      frontDark: [9, 9, 12],
      edgeGlow: [255, 255, 255],
      edgeGlowAlt: [130, 130, 146],
      specColor: [255, 255, 255],
      rimWave: 'rgba(244, 244, 248, ',
      singularity: {
        rimBright: [255, 255, 255],
        rimMid: [168, 168, 178],
        rimDeep: [24, 24, 30],
        cloudGlow: 'rgba(235, 235, 242, ',
        ribbonTail: 'rgba(24, 24, 30, 0)',
        ribbonMid: 'rgba(195, 195, 205, ',
        ribbonHot: 'rgba(255, 255, 255, ',
        flareCore: 'rgba(255, 255, 255, ',
        emberColor: [232, 232, 240],
        halo: 'rgba(244, 244, 248, ',
      },
      fiery: {
        warpStill: ['#020203', '#141418', '#52525b', '#f4f4f5'],
        warpActive: ['#050507', '#27272a', '#d4d4d8', '#ffffff'],
        ringStill: ['#ffffff', '#52525b', '#09090b'],
        ringActive: ['#ffffff', '#e4e4e7', '#71717a', '#18181b'],
        halo: 'rgba(255, 255, 255, 0.44)',
        haloDeep: 'rgba(63, 63, 70, 0.28)',
        rippleColor: 'rgba(244, 244, 248, ',
        sparkCore: '#ffffff',
        sparkMid: '#d4d4d8',
      },
    },
  },
};

export function hexToRgbTuple(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixRgb(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

export const CUSTOM_FUSION_MAX_SLOTS = 3;
export const CUSTOM_FUSIONS_STORAGE_KEY = 'mirai_custom_fusions_v1';

export function encodeCustomFusion(colorA, colorB) {
  const a = String(colorA || '').trim().toLowerCase();
  const b = String(colorB || '').trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(a) || !/^#[0-9a-f]{6}$/.test(b)) return '';
  return `fusion:${a},${b}`;
}

export function parseCustomFusion(spec) {
  const match = String(spec || '').trim().match(/^fusion:(#[0-9a-fA-F]{6}),(#[0-9a-fA-F]{6})$/);
  if (!match) return null;
  return { colorA: match[1].toLowerCase(), colorB: match[2].toLowerCase() };
}

export function isCustomFusionSpec(spec) {
  return Boolean(parseCustomFusion(spec));
}

export function loadSavedCustomFusions() {
  try {
    const raw = localStorage.getItem(CUSTOM_FUSIONS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          /^#[0-9a-fA-F]{6}$/.test(String(item.colorA || '')) &&
          /^#[0-9a-fA-F]{6}$/.test(String(item.colorB || ''))
      )
      .slice(0, CUSTOM_FUSION_MAX_SLOTS)
      .map((item, idx) => ({
        id: item.id,
        name: String(item.name || `Fusion ${idx + 1}`).trim().slice(0, 18) || `Fusion ${idx + 1}`,
        colorA: String(item.colorA).toLowerCase(),
        colorB: String(item.colorB).toLowerCase(),
      }));
  } catch {
    return [];
  }
}

export function saveCustomFusions(list) {
  try {
    const clean = (Array.isArray(list) ? list : []).slice(0, CUSTOM_FUSION_MAX_SLOTS);
    localStorage.setItem(CUSTOM_FUSIONS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* ignore storage quota failures */
  }
}

export function resolveActiveTheme(themeId, customHex = '') {
  const base = MIRAI_THEMES[themeId] || MIRAI_THEMES.red;
  const fusion = parseCustomFusion(customHex);
  if (fusion) {
    const rgbA = hexToRgbTuple(fusion.colorA);
    const rgbB = hexToRgbTuple(fusion.colorB);
    if (rgbA && rgbB) {
      const brightA = mixRgb(rgbA, [255, 255, 255], 0.3);
      const brightB = mixRgb(rgbB, [255, 255, 255], 0.3);
      const midBlend = mixRgb(rgbA, rgbB, 0.5);
      const deepA = mixRgb(rgbA, [4, 4, 10], 0.72);
      const deepB = mixRgb(rgbB, [4, 4, 10], 0.74);
      const darkVoid = mixRgb(midBlend, [2, 2, 6], 0.94);
      const hexA = rgbToHex(...rgbA);
      const hexB = rgbToHex(...rgbB);
      const hexBrightA = rgbToHex(...brightA);
      const hexBrightB = rgbToHex(...brightB);
      const hexDeepA = rgbToHex(...deepA);
      const hexDeepB = rgbToHex(...deepB);
      const hexVoid = rgbToHex(...darkVoid);

      return {
        ...base,
        label: 'Custom Fusion',
        swatch: hexA,
        swatchBg: `linear-gradient(135deg, ${hexA} 46%, ${hexB} 54%)`,
        mesh: [hexVoid, hexDeepA, hexB, hexA],
        aurora: ['#ffffff', hexBrightB, hexA, hexBrightA],
        cssVars: {
          '--accent-core': hexA,
          '--accent-bright': hexBrightB,
          '--accent-glow': `rgba(${midBlend[0]}, ${midBlend[1]}, ${midBlend[2]}, 0.18)`,
          '--accent-pill-bg': `rgba(${rgbA[0]}, ${rgbA[1]}, ${rgbA[2]}, 0.34)`,
          '--accent-pill-border': `rgba(${brightB[0]}, ${brightB[1]}, ${brightB[2]}, 0.56)`,
          '--border-glass': `rgba(${midBlend[0]}, ${midBlend[1]}, ${midBlend[2]}, 0.28)`,
        },
        orb: {
          coreBright: `rgba(${brightA[0]}, ${brightA[1]}, ${brightA[2]}, 0.78)`,
          coreMid: `rgba(${midBlend[0]}, ${midBlend[1]}, ${midBlend[2]}, 0.5)`,
          coreDeep: `rgba(${deepB[0]}, ${deepB[1]}, ${deepB[2]}, 0.3)`,
          halo: `rgba(${midBlend[0]}, ${midBlend[1]}, ${midBlend[2]}, `,
          backHex: rgbA,
          backHexAlt: rgbB,
          frontDark: mixRgb(midBlend, [6, 6, 12], 0.92),
          edgeGlow: brightA,
          edgeGlowAlt: brightB,
          specColor: [250, 252, 255],
          rimWave: `rgba(${brightB[0]}, ${brightB[1]}, ${brightB[2]}, `,
          singularity: {
            rimBright: brightA,
            rimMid: midBlend,
            rimDeep: deepB,
            cloudGlow: `rgba(${midBlend[0]}, ${midBlend[1]}, ${midBlend[2]}, `,
            ribbonTail: `rgba(${deepB[0]}, ${deepB[1]}, ${deepB[2]}, 0)`,
            ribbonMid: `rgba(${rgbA[0]}, ${rgbA[1]}, ${rgbA[2]}, `,
            ribbonHot: `rgba(${brightB[0]}, ${brightB[1]}, ${brightB[2]}, `,
            flareCore: 'rgba(255, 252, 255, ',
            emberColor: brightA,
            halo: `rgba(${midBlend[0]}, ${midBlend[1]}, ${midBlend[2]}, `,
          },
          fiery: {
            warpStill: [hexVoid, hexDeepA, hexB, hexA],
            warpActive: [hexVoid, hexDeepB, hexA, hexBrightB],
            ringStill: [hexBrightB, hexA, hexDeepB],
            ringActive: ['#ffffff', hexBrightB, hexA, hexDeepA],
            halo: `rgba(${midBlend[0]}, ${midBlend[1]}, ${midBlend[2]}, 0.48)`,
            haloDeep: `rgba(${deepB[0]}, ${deepB[1]}, ${deepB[2]}, 0.24)`,
            rippleColor: `rgba(${brightB[0]}, ${brightB[1]}, ${brightB[2]}, `,
            sparkCore: '#ffffff',
            sparkMid: hexBrightB,
          },
        },
      };
    }
  }

  const rgb = hexToRgbTuple(customHex);
  if (!rgb) return base;

  const brightRgb = mixRgb(rgb, [255, 255, 255], 0.32);
  const deepRgb = mixRgb(rgb, [4, 4, 8], 0.72);
  const darkVoid = mixRgb(rgb, [3, 3, 6], 0.94);
  const hexMain = rgbToHex(...rgb);
  const hexBright = rgbToHex(...brightRgb);
  const hexDeep = rgbToHex(...deepRgb);
  const hexVoid = rgbToHex(...darkVoid);

  return {
    ...base,
    label: 'Custom',
    swatch: hexMain,
    mesh: [hexVoid, hexDeep, hexMain, hexBright],
    aurora: ['#ffffff', hexBright, hexMain, '#f8fafc'],
    cssVars: {
      '--accent-core': hexMain,
      '--accent-bright': hexBright,
      '--accent-glow': `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.16)`,
      '--accent-pill-bg': `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.36)`,
      '--accent-pill-border': `rgba(${brightRgb[0]}, ${brightRgb[1]}, ${brightRgb[2]}, 0.56)`,
      '--border-glass': `rgba(${brightRgb[0]}, ${brightRgb[1]}, ${brightRgb[2]}, 0.24)`,
    },
    orb: {
      coreBright: `rgba(${brightRgb[0]}, ${brightRgb[1]}, ${brightRgb[2]}, 0.74)`,
      coreMid: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.52)`,
      coreDeep: `rgba(${deepRgb[0]}, ${deepRgb[1]}, ${deepRgb[2]}, 0.28)`,
      halo: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, `,
      backHex: rgb,
      frontDark: mixRgb(rgb, [8, 8, 12], 0.92),
      edgeGlow: brightRgb,
      specColor: [248, 250, 255],
      rimWave: `rgba(${brightRgb[0]}, ${brightRgb[1]}, ${brightRgb[2]}, `,
      singularity: {
        rimBright: brightRgb,
        rimMid: rgb,
        rimDeep: deepRgb,
        cloudGlow: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, `,
        ribbonTail: `rgba(${deepRgb[0]}, ${deepRgb[1]}, ${deepRgb[2]}, 0)`,
        ribbonMid: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, `,
        ribbonHot: `rgba(${brightRgb[0]}, ${brightRgb[1]}, ${brightRgb[2]}, `,
        flareCore: 'rgba(255, 252, 255, ',
        emberColor: brightRgb,
        halo: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, `,
      },
      fiery: {
        warpStill: [hexVoid, hexDeep, hexMain, hexBright],
        warpActive: [hexVoid, hexDeep, hexMain, '#ffffff'],
        ringStill: [hexBright, hexMain, hexDeep],
        ringActive: ['#ffffff', hexBright, hexMain, hexDeep],
        halo: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.46)`,
        haloDeep: `rgba(${deepRgb[0]}, ${deepRgb[1]}, ${deepRgb[2]}, 0.24)`,
        rippleColor: `rgba(${brightRgb[0]}, ${brightRgb[1]}, ${brightRgb[2]}, `,
        sparkCore: '#ffffff',
        sparkMid: hexBright,
      },
    },
  };
}

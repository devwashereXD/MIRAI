# PROJECT ULTRON — UI Design System

## Overview
A dark obsidian AI assistant interface featuring three interactive orb engines, three color themes, and seven kinetic states.

## Orb Engines (`src/components/`)
1. **Singularity (`SingularityOrb.jsx`)**
   - Pitch-dark gravitational singularity core with inward-bleeding billowing plasma rim clouds, silky 3D Euler-rotated comet ribbons, floating 3D ember motes, and cursor-tracked parallax.
2. **Hex (`TransformingHexOrb.jsx`)**
   - 162-tile frequency-4 Goldberg geodesic armor sphere (12 pentagons + 150 hexagons) with back-hemisphere core illumination, additive interior glow, and upper-right metallic specular plates that part and lift in 3D waves.
3. **Fluid (`FieryOrb.jsx`)**
   - Paper Shaders WebGL `<Warp />` + `<SmokeRing />` core layered with organic speech-cadence rim waves, rising convection sparks, and a dual orbital Results crown.

## Animation Variations
- **Still**: Calm, minimal poised idle state (settles back automatically after click bursts).
- **Thinking**: Concentric magma/plasma churning and rotational deepening.
- **Saying**: Natural vocal speech-cadence envelope (`speechEnv`) with billowing plasma rim waves.
- **Finding**: Rapid swirl velocity with rising ember particles (also triggered on click / search).
- **Results**: Settled high-clarity luminance with precision orbital crown.
- **Shatter**: Maximum 3D hex separation and plasma flare turbulence.
- **Vortex**: High-speed dual-axis rotational vortex.

## Color Themes (`src/index.css`)
- **Red**: Obsidian `#050102`, core `#ff2a1f`, ember `#ff6a2b`
- **Blue**: Deep void `#02050c`, core `#147eff`, cyan `#46d6ff`
- **Fusion**: Cosmic void `#05020a`, crimson + electric cyan fusion

## Embodied Skills & Libraries
- `@paper-design/shaders-react` (`SmokeRing`, `Warp`, `MeshGradient`)
- `motion` (`motion/react` spring layout pills, `AnimatePresence`, `Magnetic`, `BorderTrail`)
- `lucide-react` crisp minimal iconography
- Patterns from `superdesign`, `design-taste-frontend`, `better-design`, `hallmark`, `cursify`, `canvas-ui`, `motion-primitives`, `trickle-UI-kit`, `hyperiux-components`, and `uilayouts`.

## Run Standalone
```powershell
cd "D:\AI\PROJECT-ULTRON\UI WORK"
npm install
npm run dev
```

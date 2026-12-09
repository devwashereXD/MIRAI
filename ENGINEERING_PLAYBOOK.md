# Project MIRAI · Master Engineering Playbook & Technical Guide

**Audience:** Software engineers, UI/UX builders, indie founders, and continuing AI coding agents (`OpenCode`, `Codex`, `Claude Code`, `Cursor`) working on **MIRAI** (`PROJECT-ULTRON` / `Desktop\project MIRAI`).
**Authoring Basis:** This guide includes historical architecture notes; verify current behavior in source and `docs/` before relying on an implementation claim.

> **Current source-of-truth note (2026-12-09):** This playbook contains historical implementation notes and some deployment claims that no longer match the source. Use `AGENTS.md`, `AGENT_HANDOFF.md`, and `docs/` for current behavior. NVIDIA keys are server-only; frontend `X-Nvidia-Key` support and direct browser NIM calls have been removed. Backend permissions now default to denied, Android voice messaging is origin/main-frame restricted, and Android cleartext traffic is disabled. FastAPI is loopback-only by default and supports an optional shared bearer token for remote clients; user identity, tenant isolation, and durable rate limits remain missing, so do not expose it publicly.

---

## Table of Contents

1. **System Vision & High-Level Architecture**
2. **Frontend Craft: Obsidian Glass, `TransformingHexOrb`, & 120fps Smoothness**
3. **Interaction Design: Touch-and-Hold Radial Persona Switcher & 5 Personas**
4. **Voice Pipeline: Edge-TTS, Web Audio, & Full-Screen Conversation Mode**
5. **Backend AI Harness: FastAPI v4, NVIDIA NIM MoA, SQLite Memory, & Deterministic Safety**
6. **Stopping AI Hallucinations: Timeout Engineering & Relevance Guards**
7. **Token Optimization & Agent Context Engineering (`tiktoken`, `bm25s`, `ctx_index.py`)**
8. **Cross-Platform Delivery: PWA, Responsive Auto-Adjust, & Proactive Permissions**
9. **Cloudflare Pages Portfolio & Edge Functions Architecture**
10. **Native Packaging & CI/CD: `MIRAI-Windows.exe`, Android 5+ APK, Git Hygiene, & Encrypted Secrets**
11. **Actionable Engineering Tips, Anti-Patterns, & Release Checklists**

---

## 1. System Vision & High-Level Architecture

Most personal AI projects fall into one of two traps: either they wrap a single cloud API inside a generic chat template with zero local resilience, or they wire together dozens of brittle Python scripts that only run on the author's machine. **MIRAI** (originally prototyped under `PROJECT-ULTRON` and evolved for Vasu / `devwashereXD`) was designed to solve both problems while maintaining consumer-grade visual polish.

### 1.1 Dual-Plane Execution Model

Rather than forcing every user interaction through one fragile network path, MIRAI splits execution cleanly across two cooperative planes:

1. **Local Intelligent Core (`BACKEND/`, Python 3.12 + FastAPI v4 on `127.0.0.1:8765`):**
   - Runs locally on Windows (either via Python `venv` or bundled inside standalone `MIRAI-Windows.exe`).
   - Owns heavy orchestration (`mirai_intelligence.py`), NVIDIA NIM Mixture-of-Agents routing (`mirai_nim.py`), token budgeting & lexical retrieval (`mirai_token_optimizer.py`), persistent SQLite memory (`mirai_memory.py`), neural speech synthesis (`mirai_tts.py`), security auditing (`run_security_audit`), permission persistence (`/api/permissions`), and consent-gated system controls (`/confirm`, `/api/device`).
2. **Browser-Native & Edge Cloud Plane (`UI WORK/`, React 19 + Vite 8 + Cloudflare Pages Functions):**
   - Serves both the **Interactive Installer & Portfolio Hub** (`install.html` / `InstallerPage.jsx`, hosted at `/` on Cloudflare Pages `https://mirai-81b.pages.dev/`) and the **MIRAI Workspace & PWA** (`index.html` / `App.jsx`, hosted at `/app` on Cloudflare Pages and `/` in local development).
   - Contains a complete client-side fallback & routing layer (`UI WORK/src/services/miraiCloudAgent.js`) plus Cloudflare Edge serverless endpoint (`UI WORK/functions/api/agent.js`). If a user opens MIRAI from a phone or another computer where `127.0.0.1:8765` is unreachable, MIRAI automatically transitions to Cloud Edge / direct Browser-Native tools (`fetchBrowserWeather`, `fetchHackerNews`, `fetchWikipediaSummary`, `callDirectCloudNim`) with zero crash screens or dead buttons.

### 1.2 Why Classic Minimalism Beat Over-Engineered Bento Dashboards

During UI iteration, we tested adding a rich Bento Home Screen (`MiraiHomeScreen.jsx`) using heavy third-party animated cards and full-viewport canvas spark wrappers (`ClickSpark`). While visually impressive in isolation, live testing revealed an immediate UX truth: extra landing chrome between the user and the assistant creates friction, increases bundle size, and makes the workspace feel slower.

Reverting the active app launch path straight back into `.hero-stage` (centered `TransformingHexOrb`, `Hello, <Name>`, `"How can Mirai assist you today?"`, 3 quick prompt chips, and the floating `.glass-input-bar`) while moving the **4-target Custom Installer & Creator Story** onto the dedicated entry page (`InstallerPage.jsx` at `https://mirai-81b.pages.dev/`) gave MIRAI the best of both worlds:
- **Public Visitors / Portfolio / Downloads** land on `https://mirai-81b.pages.dev/` with an interactive orb, story credits, permission pre-authorization, and 4 install options (`Windows .exe`, `PWA`, `Web App`, `Android 5+ APK`).
- **Active Users** inside `/app` or desktop `.exe` launch directly into a focused, distraction-free AI workspace in under a second.

**Engineering Tip #1 — Separate Discovery UX from Work UX:** Never force daily power users through a marketing or bento dashboard every time they want to ask a question. Put installation, creator story, and multi-platform downloads at the outer threshold (`InstallerPage.jsx`), and keep the inner workspace (`App.jsx`) one click away from input.

---

## 2. Frontend Craft: Obsidian Glass, `TransformingHexOrb`, & 120fps Smoothness

Premium feel is mostly invisible performance engineering. Users rarely notice when an app drops from 60fps to 42fps on a conscious level, yet they immediately describe one interface as "buttery smooth" and another as "heavy" or "laggy." Over multiple optimization passes on `UI WORK/`, we identified and fixed five concrete rendering bottlenecks that commonly poison modern React + Shader + Framer Motion apps.

### 2.1 Single Signature Orb Consolidation

Early builds carried three separate orb engines: `SingularityOrb.jsx`, `FieryOrb.jsx`, and `TransformingHexOrb.jsx`, toggled via `orbMode` state in Settings and the `Ctrl+K` Command Palette. Carrying three separate particle/shader/canvas loops caused three subtle issues:
1. Switching views or testing states pulled extra canvas/WebGL code into the primary JS bundle (`main.js` weighed `123.55 kB` before cleanup).
2. Maintaining consistent click feedback, hover states, and theme palettes across three diverging orb renderers doubled regression surface area.
3. Users associate brand identity with a single unmistakable visual core—not a settings menu of three unrelated spheres.

By standardizing the entire platform (`App.jsx`, `InstallerPage.jsx`, `MiraiConversationModal.jsx`) exclusively on `TransformingHexOrb.jsx`, two concrete improvements landed immediately:
- The primary `main` JS bundle dropped from `123.55 kB` down to `72.36 kB` (gzip `22.76 kB`)—a **~41% reduction** in initial main bundle weight.
- Every surface (Installer Home hero, Chat hero, docked `64px` chat header orb, and Conversation Mode centerpiece) shares identical hex-armor physics, shatter-on-click swirl, and theme-accurate crimson/electric-blue/fusion lighting.

### 2.2 Zero-Reflow Pointer Tracking (`handlePointerMove`)

One of the subtlest performance killers in reactive UIs is reading DOM layout geometry inside a high-frequency mouse listener. Originally, `App.jsx` attached this handler to `.ultron-workspace`:

```jsx
const handlePointerMove = useCallback((e) => {
  const el = shellRef.current;
  if (!el) return;
  const rect = el.getBoundingClientRect(); // Forces synchronous layout calculation!
  el.style.setProperty('--cursor-x', `${e.clientX - rect.left}px`);
  el.style.setProperty('--cursor-y', `${e.clientY - rect.top}px`);
}, []);
```

Because `pointermove` fires up to 120–1000 times per second on high-polling gaming mice and precision trackpads, calling `getBoundingClientRect()` inside `handlePointerMove` forces the browser to validate dirty layout trees synchronously on every event, and mutating CSS variables directly inside un-throttled events piles redundant style recalculations between paints.

Because `.ultron-workspace` fills the viewport (`position: relative; height: 100%; width: 100%`), we replaced synchronous geometry reads with **`requestAnimationFrame` coalescing**:

```jsx
const pointerRafRef = useRef(null);
const pointerPosRef = useRef({ x: 0, y: 0 });
const handlePointerMove = useCallback((e) => {
  pointerPosRef.current.x = e.clientX;
  pointerPosRef.current.y = e.clientY;
  if (pointerRafRef.current) return;
  pointerRafRef.current = requestAnimationFrame(() => {
    pointerRafRef.current = null;
    const el = shellRef.current;
    if (!el) return;
    el.style.setProperty('--cursor-x', `${pointerPosRef.current.x}px`);
    el.style.setProperty('--cursor-y', `${pointerPosRef.current.y}px`);
  });
}, []);
```

This guarantees:
- **Zero forced reflows** on mouse movement.
- **At most one CSS custom-property write per monitor refresh frame**, keeping `.cursor-spotlight` locked smoothly to the pointer without starving JS execution.

### 2.3 Isolating Click Ripples (`contain: strict` vs React State vs Canvas Sparks)

When implementing subtle click feedback, we tested three approaches and directly observed why two of them felt inferior to the third:
1. **Approach A — Full-Viewport React Bits `<ClickSpark>`:** Attaches an overlay wrapper isolating the whole root tree (`isolation: isolate`), recalculates burst coordinates/color channels, and creates visible starburst lines. Visually loud for an obsidian minimal interface and adds root wrapper indirection.
2. **Approach B — Appending `<span>` Directly to Flex Root (`.ultron-workspace`):** Mutating children of a top-level `display: flex` container that holds WebGL (`MeshGradient`) and `backdrop-filter` panels triggers unnecessary container invalidation on every pointer click.
3. **Approach C — `setClickRipple(...)` inside `App.jsx`:** Triggers a React re-render of the entire ~2,000-line `App` component tree just to mount a 320ms circle animation.

**The Winning Architecture (Zero-Reflow Isolated Overlay):**
In `App.jsx` and `index.css`, we dedicated a completely isolated portal-like static container inside `.ultron-workspace`:

```css
.click-ripple-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  contain: strict;
  z-index: 60;
}

.subtle-click-ripple {
  position: fixed;
  width: 28px;
  height: 28px;
  margin-left: -14px;
  margin-top: -14px;
  border-radius: 50%;
  border: 1px solid var(--accent-bright);
  pointer-events: none;
  z-index: 60;
  will-change: transform, opacity;
  animation: subtleRipple 320ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
```

And in `App.jsx`, a single passive `window.addEventListener('pointerdown', ..., { passive: true })` creates the `<span class="subtle-click-ripple">`, mounts it inside `rippleLayerRef.current` (which has CSS **`contain: strict`** so the browser knows child mutations cannot possibly affect outside layout or paint!), and removes it on `animationend` (with a `360ms` fallback timeout), skipping altogether when `prefers-reduced-motion: reduce` is active. Result: **zero React re-renders, zero layout invalidation, and clean 120fps click ripples** even on rapid multi-clicks.

### 2.4 Stopping `backdrop-filter` Bloat & Transition Contention

Glassmorphism (`backdrop-filter: blur(...)`) is one of the most GPU-expensive CSS features in Chromium when misused. Two anti-patterns surfaced during profiling:
1. **Nested `backdrop-filter` inside scrolling areas:** `.chat-stage` already had `backdrop-filter: blur(26px)`, yet every `.msg-ultron-card` message bubble inside `.messages-scroll` ALSO declared `backdrop-filter: blur(22px)`. Double-pass Gaussian blur across multiple scrolling cards forces heavy offscreen render-target copies every scroll frame. Removing `backdrop-filter` from `.msg-ultron-card` (keeping crisp `background: rgba(255, 255, 255, 0.045)` + `1px solid var(--border-glass)`) and adding `contain: layout style` to `.messages-scroll` made chat scrolling effortless while preserving the exact frosted look.
2. **Animating `scale(...)` on `backdrop-filter` Surfaces & Overlapping WebGL Canvases:** When we added transitional stages in `App.jsx` using `<AnimatePresence mode="popLayout">` with `scale: 0.985 -> 1`, two things happened simultaneously during a Hero ↔ Chat switch:
   - `popLayout` kept the outgoing `.hero-stage` alive (`position: absolute`) while mounting the incoming `.chat-stage`, meaning two orb canvases and heavy blurred layers competed at once.
   - Scaling a `backdrop-filter: blur(26px)` surface fractionally between `0.985` and `1.0` invalidated Chromium's blur cache on every animation frame.

Switching to **`<AnimatePresence mode="wait" initial={false}>`** with pure compositor properties (`opacity` and `y: 6 -> 0 -> -4`, **`160ms`**, `ease: [0.22, 1, 0.36, 1]`) and **zero `scale`** on `.chat-stage` eliminated blur cache invalidation and prevented dual-canvas contention. Meanwhile, setting `initial={false}` ensures the app does not stall or play exit/enter jitter on initial mount.

### 2.5 Custom Dark-Glass Scrollbars & Smooth Boot Ignition

Default operating system scrollbars (especially Windows Chromium's thick light-grey bars) break immersion inside dark glass interfaces. Declaring global thin scrollbars in `index.css` fixes every scroll container uniformly:

```css
* {
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.16) transparent;
}
*::-webkit-scrollbar {
  width: 5px;
  height: 5px;
}
*::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.14);
  border-radius: 999px;
}
*::-webkit-scrollbar-thumb:hover {
  background: var(--accent-bright);
}
```

For startup presence, `MiraiBootSplash.jsx` overlays the exact active `.ultron-workspace` background (`radial-gradient(circle at 50% 44%, var(--accent-glow), var(--bg-void) 66%)`) rather than a jarring separate page—running a crisp `1.25s` orbital ring + `MIRAI` wordmark + progress bar sweep (`280ms` under reduced motion, or instant dismiss on click) before fading upward (`y: -4`, `opacity: 0`) straight into the ready UI.

**Engineering Tip #2 — Never Put Two Heavy `<AnimatePresence mode="popLayout">` Canvas Stages Together:** If both your entering and leaving views own `<canvas>`/`WebGL` loops or `backdrop-filter` surfaces, prefer fast sequential `mode="wait"` (`110ms–160ms`) over `mode="popLayout"`, and avoid `scale(...)` on blurred glass containers.

---

## 3. Interaction Design: Touch-and-Hold Radial Persona Switcher & 5 Personas

A truly personal assistant shouldn't require opening a nested Settings drawer just to change how it talks to you. **MIRAI** exposes **5 Persona Modes**—**`Casual`** (default), **`Kawaii`**, **`Sarcastic`**, **`Logical`**, and **`Professional`**—accessible directly from the orb itself via `OrbPersonaController.jsx`.

### 3.1 Preserving Clean Resting State While Unlocking Rich Gestures

One design failure we fixed early was displaying permanent instruction text below the orb (`"Persona: Casual · Hold orb to switch"`). While informative for a demo video, persistent chrome under the orb clutters the minimalist resting screen. The fix in `OrbPersonaController.jsx` is clean:
- While `persona === 'casual'` and the menu is closed (`!menuOpen`), the UI shows **zero extra badge** beneath the orb. It looks identical to the clean minimal hero.
- Holding the orb for **`460ms` (`HOLD_THRESHOLD_MS`)** triggers the circular charge ring and fans out all 5 persona satellites radially across the upper hemisphere (`ORBIT_ANGLES = [-165, -127, -90, -53, -15]`, keeping text below the orb completely unobstructed).
- As soon as a non-default persona (`Kawaii`, `Sarcastic`, `Logical`, `Professional`) is activated, a compact accent-tinted status pill appears beneath the orb (`<Persona> · Click to reset`), giving both clear static state feedback and a one-click reset back to `Casual`.

### 3.2 Eliminating 60fps React Re-Renders During Hold Gestures

Our first implementation of `handleOrbPointerDown` called `setHolding(true)` immediately on millisecond 0 and fired `setChargePct(pct)` inside `requestAnimationFrame` every ~16ms. That meant **even a quick normal tap** on `TransformingHexOrb` forced React to re-render the orb wrapper at 60fps for no reason!

The engineered solution uses two timing safeguards:
1. **`105ms` Deadband (`ringTimerRef`):** Normal clicks release well under `105ms`, so `setHolding(true)` never fires and quick taps trigger **zero React re-renders**.
2. **Direct SVG Attribute Mutation (`progressCircleRef`):** Once hold crosses `105ms`, the animation loop updates `progressCircleRef.current.style.strokeDashoffset = String(circumference * (1 - pct))` directly on the SVG `<circle>` DOM node instead of calling React `setState` every frame.

### 3.3 Continuous Pointer-Up Activation & Orbit Hit-Testing

Because touch users drag their finger away from the center of the orb and lift, standard React `onClick` handlers on buttons won't fire on touch-drag-release! `OrbPersonaController.jsx` attaches global `pointermove`, `pointerup`, and `pointercancel` window listeners during active holds and runs `hitTestOrbit(clientX, clientY)` using Euclidean distance (`Math.hypot(clientX - cx, clientY - cy) < 66`) against each satellite's bounding rect.
- Hovering/dragging over any of the 5 orbital nodes highlights it smoothly (`scale(1.15)`).
- Releasing the hold over a highlighted node immediately activates that persona.
- Re-selecting or clicking an already active non-casual persona toggles smoothly back to default `Casual` (`if (selectedId === persona && persona !== 'casual') onChangePersona('casual')`).
- Desktop right-click (`onContextMenu`) also toggles the orbit open cleanly for mouse-only accessibility without requiring a hold.

---

## 4. Voice Pipeline: Edge-TTS, Web Audio, & Full-Screen Conversation Mode

Having a female AI persona only feels coherent when her spoken voice matches her personality and responds reliably across desktops, laptops, and mobile browsers.

### 4.1 Hybrid Speech Architecture (`miraiVoice.js` + `mirai_tts.py` + `server.py`)

Browser Web Speech API (`window.speechSynthesis`) varies wildly across machines—some systems default to robotic male voices unless carefully filtered, and browsers enforce arbitrary utterance timeouts on long strings. To give MIRAI a consistently natural voice without breaking offline/cloud browser sessions:

1. **Primary Neural Voice (`POST /tts` on `127.0.0.1:8765`):** Uses Microsoft `edge-tts` (`>=7.0.0`) inside `BACKEND/mirai_tts.py` with `prepare_spoken_text()` normalizing markdown, code blocks, URLs, and symbols into natural speech. Crucially, `server.py` maps each active persona to distinct rate and pitch prosody (`_PERSONA_TTS_PROSODY`):
   - `casual`: `rate="+4%"`, `pitch="+2Hz"`
   - `kawaii`: `rate="+9%"`, `pitch="+8Hz"` (brighter, faster anime companion cadence)
   - `sarcastic`: `rate="-2%"`, `pitch="-3Hz"` (dryer, slightly slower deadpan delivery)
   - `logical`: `rate="+2%"`, `pitch="+0Hz"`
   - `professional`: `rate="+2%"`, `pitch="+1Hz"`
2. **Browser Cloud-Safe Fallback (`miraiVoice.js`):** When `cloudConfig.mode === 'cloud'` (like on Cloudflare Pages `mirai-81b.pages.dev/app`) or when the local backend is offline, `miraiVoice.js` automatically falls back to browser Web Speech synthesis, selecting high-quality female English voices and mirroring persona pitch/rate modulation cleanly in chunked sentences so utterances never stall mid-paragraph.

### 4.2 Conversation Mode (`MiraiConversationModal.jsx`) & Headline Aggregation Fix

During end-to-end verification of `MiraiConversationModal.jsx`, testing `"What's happening in AI news today?"` revealed a subtle UX bug: the backend returns structured live news responses containing an introductory sentence in `res.body` (`"Here's what I found for you Vasu:"`) alongside the actual news headlines inside `res.items[]`. Because Conversation Mode only read `res?.body || res?.title`, MIRAI literally spoke `"Here's what I found for you Vasu:"` and stopped without reading any news!

The fix inside `handleTurn` extracts up to the top 2 item titles and appends them cleanly before passing text to speech synthesis (`slice(0, 420)` after stripping markdown formatting):

```jsx
const headlineText = Array.isArray(res?.items) && res.items.length
  ? res.items
      .slice(0, 2)
      .map((item) => item?.title || item?.label || '')
      .filter(Boolean)
      .join(' — ')
  : '';
const rawReply = [res?.body || res?.title || `I heard you, ${userName || 'friend'}.`, headlineText]
  .filter(Boolean)
  .join(' ');
```

This turned Conversation Mode from silent intro stubs into genuine spoken briefings while keeping spoken captions crisp on mobile and desktop screens.

---

## 5. Backend AI Harness: FastAPI v4, NVIDIA NIM MoA, SQLite Memory, & Deterministic Safety

MIRAI's local brain lives in `BACKEND/` and is exposed via `BACKEND/server.py` (`FastAPI(title="MIRAI Cloud Core", version="4.0.0")`) listening on `127.0.0.1:8765`. Understanding how its components collaborate is essential for extending MIRAI safely without breaking offline reliability or Desktop `.exe` packaging.

### 5.1 Unified Single-API Mixture-of-Agents (`mirai_nim.py`)

`BACKEND/mirai_nim.py` implements **`NvidiaNimGateway`**: an OpenAI-compatible HTTP client targeting `https://integrate.api.nvidia.com/v1` (overridable via `NVIDIA_NIM_BASE_URL`). It reads credentials only from the server process (`NVIDIA_API_KEY` or `NVIDIA_NIM_API_KEY`); browser requests cannot override them.

Each cognitive role maps to an ordered fallback model chain (`get_role_model_chain(role)`), honoring optional environment overrides:
- **`astra`**: `deepseek-ai/deepseek-v4-flash`, `nvidia/nemotron-3.5-bolt-e4b`, `nvidia/nvidia-nemotron-nano-9b-v2`.
- **`nano`**: `nvidia/nvidia-nemotron-nano-9b-v2`, `nvidia/nemotron-3.5-bolt-e4b`, `deepseek-ai/deepseek-v4-flash`.
- **`fable`**: `deepseek-ai/deepseek-v4-pro`, `nvidia/llama-3.3-nemotron-super-49b-v1.5`, `nvidia/nemotron-3-super-120b-a12b`.
- **`ultra`**: `nvidia/llama-3.1-nemotron-ultra-253b-v1`, `deepseek-ai/deepseek-v4-pro`, `nvidia/llama-3.3-nemotron-super-49b-v1.5`.
- **`critic`**: `nvidia/llama-3.3-nemotron-super-49b-v1.5`, `deepseek-ai/deepseek-v4-pro`, `nvidia/nemotron-3-super-120b-a12b`.

Model catalog IDs were checked against NVIDIA's current API reference on 2026-12-09. Live inference, tool compatibility, and account limits were not verified because no NIM credential is configured.

Two practical resilience behaviors inside `NvidiaNimGateway.chat_completion`:
1. **Per-Role Working Model Cache (`self._preferred_role_model[role]`):** Once a model in the chain returns `200 OK`, subsequent requests prioritize that proven model first instead of burning latency probing unavailable preview IDs on every turn.
2. **Tool Rejection & `<think>` Stripping:** Tool-call requests do not silently retry as plain chat on the final candidate. A model/tool incompatibility moves through configured candidates and reports failure if none works. `clean_model_output()` strips `<think>...</think>` tags before display or TTS.

### 5.2 Persistent SQLite Memory & Project Context (`mirai_memory.py` + `MiraiStateStore`)

Inside `mirai_intelligence.py`, `MiraiStateStore` coordinates:
- **SQLite Memory (`MiraiMemoryStore`):** Persists factual notes, project knowledge, and thread continuity to disk across server restarts (`memory_entries` reported on `/health`).
- **Workspace Skills Index (`INSTALLED_SKILLS_CATALOG`, `discover_installed_skills()`):** Scans global skill directories (`~/.gemini/config/skills` and `~/.agents/skills`) at startup, indexing `60+` installed skills and exposing them via `GET /api/skills` alongside `run_security_audit("BACKEND")`.
- **Consent-Gated Action Execution (`issue_confirmation` & `resolve_confirmation`):** Potentially impactful device actions (`open_app`, allowlisted actions) never execute silently on an LLM hallucination. Instead, `_dispatch_nim_tool` issues a short-lived `mirai_<hex>` confirmation token (`CONFIRMATION_TTL_SECONDS`) returned in `pending_confirmation`, rendering an **Approve / Deny** card inside the UI chat stream that posts back to `POST /confirm`. A global `kill_switch` (`POST /kill-switch`) immediately blocks any tool execution (`execute_allowlisted_device_action`) except non-destructive telemetry checks.

### 5.3 Workspace Security Scanning & Eliminating False Positives (`run_security_audit`)

`mirai_intelligence.py` includes `run_security_audit()` to catch common vulnerabilities across `.py`, `.js`, `.jsx`, `.ts`, and `.tsx` source files (`unsafe_eval`, `dangerous_inner_html`, `wildcard_cors`, `hardcoded_key`).

During QA verification on `BACKEND/`, `run_security_audit("BACKEND")` flagged `"BACKEND/test_mirai_engine.py: potential hardcoded_key match"`! Why? Because our unit test deliberately passes a synthetic mock key (`"nvapi-test-token"`) to test offline NIM rejection, and our original `hardcoded_key` regex matched any `nvapi-` prefix (`re.compile(r"(?:nvapi-|AIza...|sk-...)")`) inside `test_*.py` files!

**Fix Applied in `mirai_intelligence.py`:**
1. Tightened key-format entropy matching (`nvapi-[A-Za-z0-9_-]{16,}`) so short documentation/prefix references aren't false positives.
2. Identified test suites (`is_test_file = item.name.startswith("test_") or ".test." in item.name`) and skipped only `hardcoded_key` checks on test files (while keeping `unsafe_eval`, `dangerous_inner_html`, and `wildcard_cors` active everywhere!). Re-running `run_security_audit()` confirmed clean verification across `33` files (`"findings": []`, `"ok": true`).

---

## 6. Stopping AI Hallucinations: Timeout Engineering & Relevance Guards

One of the highest-stakes bugs we fixed in MIRAI—visually caught in live screen recordings—occurred when a user simply asked `"Help me plan my day"` and MIRAI confidently answered with a full Wikipedia biography of the 19th-century hymn **"It Is Well With My Soul"**!

Understanding **both** halves of that failure is a textbook lesson in full-stack AI systems debugging.

### 6.1 Root Cause 1: Sequentially Blocking Dead Ports Before Reaching Live Services

In the original `miraiCloudAgent.js` and `App.jsx`:
- Frontend `API_BASE` pointed to legacy port `http://127.0.0.1:8000`, while MIRAI's upgraded FastAPI v4 core (`server.py`) ran on `http://127.0.0.1:8765`.
- Because legacy port `8000` either hung past timeout (>20s) or wasn't running the v4 planner, requests either timed out or tripped un-gated offline fallback paths (`fetchWikipediaSummary`) before `8765/api/agent` ever had a chance to answer.
- Worse, `fetchHealth()` inside `App.jsx` polled `127.0.0.1:8000/health` every 5 seconds **before** `127.0.0.1:8765/health`, causing sluggish telemetry refresh and stalling health UI indicators.

**The Routing & Timeout Fix:**
1. In `miraiCloudAgent.js`, **`Auto` mode** now hits `localSearchBase` (`http://127.0.0.1:8765/api/agent`) **first**. Legacy `127.0.0.1:8000/chat` is kept strictly as an optional fallback with a tightly bounded **`1500ms` timeout** (`withTimeout(signal, 1500)`) so an unresponsive port can never freeze the user experience.
2. In `App.jsx`, `fetchHealth()` queries `SEARCH_API_BASE` (`127.0.0.1:8765/health`) first with `AbortSignal.timeout(1200)`, probes legacy `:8000` with an `800ms` timeout, and polls at a calm `15000ms` cadence.

### 6.2 Root Cause 2: Blind Knowledge Fallbacks (`search_wikipedia` / `fetchHackerNews`)

Why did `"Help me plan my day"` match *"It Is Well With My Soul"*? Because Wikipedia's search API (`list=search`) treats every multi-word English phrase using full-text BM25 across millions of articles—the words *"help"*, *"plan"*, *"my"* appear heavily across hymn lyrics and obscure trivia—and if the client returns article #0 blindly without checking intent or lexical overlap, any normal conversational sentence turns into random Wikipedia trivia!

We fixed this symmetrically in **both** the Python backend (`mirai_intelligence.py`) and the browser fallback (`miraiCloudAgent.js`):
1. **Intent-First Fast Handlers:** Added persona-aware handling for greetings (`hi`, `hello`, `hey`) and daily planning prompts (`plan my day`, `daily plan`, `my schedule`, `routine`) via `buildGreetingByPersona(persona, userName)` and `buildDayPlanByPersona(persona, userName)` BEFORE any search tool can run.
2. **Encyclopedic Intent Gate (`isEncyclopedicQuery` / `is_encyclopedic_query`):** Wikipedia lookup is strictly restricted to factual/definitional/entity questions (or unknown nouns where a user explicitly asks `"what is..."`, `"who is..."`, `"explain..."`, `"history of..."`). Conversational prompts, planning requests, device commands, and math never trigger Wikipedia.
3. **Keyword Overlap Verification (`extractKeywords`):** Removes common English stop-words (`"help"`, `"plan"`, `"what"`, `"today"`, `"news"`, etc.), checks the remaining meaningful query keywords against returned Hacker News titles (`fetchHackerNews`) and Wikipedia titles/extracts (`fetchWikipediaSummary`), and **discards** any search result that fails lexical relevance.

When verified with unit tests (`test_five_personas_day_planner_and_skills_registry`) patching `search_wikipedia` to return an irrelevant `"Hymn"` mock, MIRAI returned the persona-formatted Logical daily plan (`Execution Protocol`) and confirmed `mock_wiki.assert_not_called()`.

**Engineering Tip #3 — Fallbacks Need Strict Relevance Gates, Not "Always Return Something":** A silent fallback to generic search results feels worse to users than saying "I didn't catch that" or answering directly with intent-matched templates. Always pair search tools with intent gates + keyword intersection checks on results.

---

## 7. Token Optimization & Agent Context Engineering (`tiktoken`, `bm25s`, `ctx_index.py`)

Token waste hurts AI applications in two places:
1. **At runtime inside MIRAI**, bloated system prompts, multi-turn conversation histories, and huge attached files burn NIM quotas, push latency upward, and trigger context-limit truncation.
2. **During development inside coding agents (`Antigravity`, `OpenCode`, `Codex`)**, agents frequently re-read entire 2,000-line files repeatedly when resuming sessions or searching for one symbol—burning context windows rapidly and degrading reasoning accuracy once compaction kicks in.

We engineered lightweight, zero-bloat solutions for **both** sides.

### 7.1 Runtime Token Engine (`BACKEND/mirai_token_optimizer.py`)

When choosing open-source token optimization packages on GitHub/PyPI, we deliberately evaluated heavyweight neural prompt compressors like `microsoft/LLMLingua` against lightweight lexical/tokenizer tools:
- **`llmlingua`** pulls in PyTorch + HuggingFace Transformers (~2–4 GB on disk, slow cold imports, and prohibitive bloat for a standalone `MIRAI-Windows.exe` PyInstaller bundle).
- **`tiktoken` (`openai/tiktoken`, `0.14.0`) + `bm25s` (`xhluca/bm25s`, `0.3.17`)** add exact Rust-backed BPE token counting (`cl100k_base`) and ultra-fast sparse lexical retrieval in a fraction of a second with tiny bundle footprint (`MIRAI-Windows.exe` built cleanly at `~19.7 MB` total).

Inside `BACKEND/mirai_token_optimizer.py`, MIRAI runs four composable steps:
1. **`count_tokens(text)`:** Exact `cl100k_base` token counts via `tiktoken` (graceful 4-char heuristic fallback only if tokenizer initialization fails).
2. **`compress_text(text)`:** Uses `re.split(r"(```[\s\S]*?```)", text)` so **fenced code blocks are preserved verbatim** (never corrupting indentation or whitespace-sensitive Python!), while prose around code collapses redundant spaces/tabs (`[ \t]+ -> " "`), excessive blank lines (`\n{3,} -> \n\n`), and trailing spaces.
3. **`select_relevant_chunks(query, chunks, top_k=4)`:** Uses `bm25s.BM25` indexing with English stopword filtering so attached documents, logs, or project memories are ranked against the actual prompt and only the top-K highest-signal chunks enter context.
4. **`optimize_messages(messages, max_input_tokens=6000)`:** Compresses all text turns, preserves index `0` (`system` prompt) and the latest user turn, and drops oldest middle turns whenever cumulative `tiktoken` counts exceed `max_input_tokens`.

We wired `optimize_messages()` directly inside `NvidiaNimGateway.chat_completion()` (`BACKEND/mirai_nim.py`) and exposed cumulative session savings metrics (`requests_optimized`, `tokens_before`, `tokens_after`, `tokens_saved`, `tiktoken_active`, `bm25s_active`) at `GET /api/tokens` (`BACKEND/server.py`), verified cleanly by `test_token_optimization_and_endpoint`.

### 7.2 Coding Agent Context Engineering (`ctx_index.py`, `AGENTS.md`, `AGENT_HANDOFF.md`)

To keep AI coding agents (Antigravity locally via global skill `server-context-utils` + `GEMINI.md`, and continuing OpenCode/Codex agents via `AGENTS.md` + `AGENT_HANDOFF.md` + `PROJECT_EVOLUTION.md`) driving at peak efficiency without re-reading whole files:
1. **`ctx_index.py map <repo-root>`:** Parses Python files using standard-library `ast` (`FunctionDef`, `AsyncFunctionDef`, `ClassDef`, plus FastAPI `@app.(get|post|put|delete|websocket)` route regexes) and JS/JSX files for top-level exports/functions/components. Outputs exact line counts, `tiktoken` token weights, and `symbol:line` coordinates across all source files (`50` files mapped cleanly in `PROJECT-ULTRON`).
2. **`ctx_index.py search <repo-root> "<query>" --top 4 --budget 1400`:** Splits codebases into ~55-line overlapping windows, indexes them with `bm25s`, and returns ONLY top-ranked windows up to a hard `tiktoken` budget (for example, returning 2 exact slices totaling `785` tokens inside an `800`-token budget).
3. **Rule Discipline (`AGENTS.md` / `GEMINI.md`):** Instructs any continuing agent to consult `AGENT_HANDOFF.md` / `ctx_index.py map` / `rg -n` first, then call targeted `StartLine..EndLine` reads of 30–100 lines rather than burning 5,000+ tokens scanning `App.jsx` or `index.css` from line 1.

**Engineering Tip #4 — Protect Code Blocks During Any Text Compression:** Never blindly strip whitespace or collapse indentation globally across LLM prompts. Splitting on fenced ```` ```...``` ```` blocks before normalizing prose gives clean token savings without breaking Python or YAML snippets.

---

## 8. Cross-Platform Delivery: PWA, Responsive Auto-Adjust, & Proactive Permissions

Shipping MIRAI across Windows Desktop, Chrome/Edge PWA, Cloudflare Web App, and Android 5.0+ APK required solving three subtle cross-platform challenges: installability without breaking local Vite HMR, auto-adjusting across any screen/notch geometry, and asking for real device permissions proactively instead of burying them inside Settings.

### 8.1 Progressive Web App & Safe Service Worker (`manifest.webmanifest`, `sw.js`, `main.jsx`)

To trigger browser installability (`beforeinstallprompt`) across Chrome, Edge, Windows, macOS, and Android while maintaining a clean custom icon:
- `UI WORK/public/mirai-icon.jpg` (`1024×1024`) serves as the unified icon referenced by `index.html`, `install.html`, and `manifest.webmanifest` (`purpose: "any maskable"`), with matching native placement at `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.jpg` (`android:icon="@mipmap/ic_launcher"`).
- **Safe Service Worker (`UI WORK/public/sw.js`):** A naive cache-first service worker will aggressively break Vite's dev HMR WebSocket (`/@vite`), `node_modules` pre-bundles, and dynamic backend routes (`/api/*` or `127.0.0.1:8765`). Our `sw.js` uses a strict bypass list (`request.method !== 'GET'`, ports `'8765'`/`'8000'`, `/api/`, `/@`, `node_modules`) paired with **network-first with cache fallback** for static `basic` shell assets so updates deploy cleanly without stale bundle lock-in.

### 8.2 Unified 4-Target Custom Installer (`Windows`, `PWA`, `Web App`, `APK 5+`)

Inside both the app's Settings drawer (`App.jsx` → **Custom Installer**) and the Cloudflare Portfolio Hub (`InstallerPage.jsx` + CLI `installers/install-mirai-windows.ps1`), MIRAI presents all four installation options cleanly side-by-side:
1. **Windows Desktop (`.exe` / CLI):** Direct download of `MIRAI-Windows.exe` from GitHub Releases (`v1.0-latest`), or script-based setup via `installers/install-mirai.bat` / `install-mirai-windows.ps1` (which also creates Desktop `MIRAI.lnk` and supports macOS/Linux via `install-mirai-unix.sh`).
2. **PWA (All Devices):** Captures Chrome/Edge `beforeinstallprompt` natively for 1-click install, with exact fallback guidance for Android Chrome menu and iOS/iPadOS Safari (**Share → Add to Home Screen**).
3. **Web App (Zero Install):** Instant browser launch (`/app` on Cloudflare Pages, `/` locally) backed by `functions/api/agent.js` and client-side tools.
4. **Android 5+ APK (API 21+):** Native Android WebView APK built from `android/` and published directly to GitHub Releases (`MIRAI-android5-debug.apk`).

### 8.3 Proactive Permission Gateways (Browser, Backend, & Android)

Permissions fail silently when tucked only behind a gear icon—users assume voice or local weather simply "doesn't work." MIRAI addresses permissions across three layers:

1. **Launch-Time Prompt (`UI WORK/src/App.jsx`):** Once `MiraiBootSplash` finishes and the user name is set (if `localStorage.getItem('mirai_perms_prompted') !== '1'`), MIRAI presents a clean Obsidian Glass **Enable MIRAI Permissions** prompt clearly explaining **Microphone** (talk with MIRAI), **Location** (local weather & info), **Notifications** (job completion alerts), and **Accessibility & Device Control** (control device actions), offering **Allow All & Continue** and **Skip for now**.
2. **Browser Capability Service (`UI WORK/src/services/miraiPermissions.js`):**
   - Queries live `navigator.permissions` (`microphone`, `geolocation`), `Notification.permission`, and `navigator.storage.persisted()` without failing in browsers that restrict certain permission query names.
   - Requests audio streams cleanly and immediately stops tracks (`stream.getTracks().forEach(t => t.stop())`) after authorization so the microphone LED doesn't stay lit idly.
3. **Backend Persistent Capability Gateways (`BACKEND/server.py` & `MiraiStateStore`):**
   - `GET /api/permissions` and `POST /api/permissions` manage backend flags (`system_telemetry`, `workspace_read`, `web_search`, `browser_automation`, `device_control`, `voice_audio`, `notifications`) including 1-click `grant_all`.
4. **Native Android Runtime & WebView Grants (`android/`):**
   - `AndroidManifest.xml` declares `INTERNET`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, and `POST_NOTIFICATIONS`.
   - `MainActivity.java` invokes `requestPermissions(...)` at launch (`Build.VERSION.SDK_INT >= 23`, including `POST_NOTIFICATIONS` on Android 13+ API 33), enables `settings.setGeolocationEnabled(true)`, and hooks `WebChromeClient.onPermissionRequest` + `onGeolocationPermissionsShowPrompt` so the bundled `WebViewAssetLoader` WebView receives live audio and location permissions cleanly.

### 8.4 Responsive Auto-Adjust Across Every Screen (`UI WORK/src/index.css`)

Supporting small mobile viewports (`320px–375px`), iPhone/Android notches, short landscape windows, tablets, and ultrawide monitors simultaneously requires defensive viewport styling:
- **Safe Area Insets:** `.ultron-workspace` applies `env(safe-area-inset-top/bottom/left/right, 0px)` alongside `height: 100dvh` (`viewport-fit=cover` in HTML meta tags) so UI bars never hide behind iOS home indicators or Android camera cutouts.
- **Zero-Overflow Responsive Grids:** Instead of `repeat(auto-fit, minmax(210px, 1fr))` (which produces an orphan 3+1 layout on tablet widths and risks horizontal scroll below 250px inner width), `.installer-cards-grid` uses strict breakpoint grids: **`4 columns`** on wide screens (`>960px`), balanced **`2×2`** on tablets (`<=960px`), and **`1 column`** on narrow mobile (`<=560px`), paired with `minmax(min(100%, 210px), 1fr)` safety.
- **Short-Screen Height Compression:** `@media (max-height: 680px)` tightens hero spacing (`gap: 12px`), and `@media (max-width: 640px)` scales `clamp(22px, 6.2vw, 28px)` display headings, compact quick chips, and `calc(100vw - 24px)` modal widths.

---

## 9. Cloudflare Pages Portfolio & Edge Functions Architecture

Vasu's Cloudflare Pages deployment (`https://mirai-81b.pages.dev/`) serves two roles simultaneously: a permanent cloud backup where MIRAI runs even when the local PC is turned off, and a public developer portfolio highlighting the **Built by Vasu (`devwashereXD`)** story, live `TransformingHexOrb`, and direct downloads.

### 9.1 Vite Multi-Page Build + Staging Clean Route Separation

Notice the routing tension we solved cleanly:
- **Local Development (`http://localhost:5173/`):** Developers want `/` to boot straight into the active MIRAI workspace (`index.html`).
- **Cloudflare Pages Portfolio (`https://mirai-81b.pages.dev/`):** Public visitors arriving at `/` should see the **Interactive Installer & Portfolio Hub** (`install.html` → `InstallerPage.jsx`), while clicking **"Launch MIRAI Web App"** navigates to **`/app`**.

We implemented this cleanly in two layers without duplicating React code:
1. **`UI WORK/vite.config.js`:** Configures Rollup multi-page inputs (`main: resolve(__dirname, 'index.html')` and `install: resolve(__dirname, 'install.html')`). Both share Vite's built component chunks (`TransformingHexOrb`, `OrbPersonaController`, CSS, Motion), keeping `install` lightweight (`~9.26–10.56 kB` entry JS + shared chunks) while still running live WebGL `MeshGradient` and canvas hex physics.
2. **Cloudflare Routing (`functions/_middleware.js` + `cf_upload.py`):**
   - For Git-connected Cloudflare Pages builds, `UI WORK/functions/_middleware.js` routes the installer and app, while `UI WORK/functions/api/agent.js` handles `POST /api/agent` using only server-side `env.NVIDIA_API_KEY`. When that key is configured, the function requires a verified Cloudflare Turnstile token.
   - For fast CLI / API Direct Asset Uploads (`cf_upload.py` using Cloudflare Pages `/upload-token` JWT + `pages/assets/upload` + `upsert-hashes` + `POST /deployments`), the staging script moves built `dist/index.html` → `dist_cf/app.html` (which Cloudflare Pretty URLs serves cleanly at `/app`), promotes `dist/install.html` → `dist_cf/index.html`, and updates `manifest.webmanifest`'s `start_url` to `/app.html`. That guarantees `https://mirai-81b.pages.dev/` loads the live `TransformingHexOrb` portfolio/installer immediately while `https://mirai-81b.pages.dev/app` loads the full workspace!

**Important Deployment Note:** The Pages Function requires an edge deployment; a static asset-only deployment cannot provide NIM inference. `miraiCloudAgent.js` uses the Pages Function or a configured local backend; it does not send an NVIDIA credential from the browser. The public Worker still needs Cloudflare rate limiting and an authentication design before production use.

---

## 10. Native Packaging & CI/CD: `MIRAI-Windows.exe`, Android 5+ APK, Git Hygiene, & Encrypted Secrets

### 10.1 Standalone Windows Desktop App (`BACKEND/mirai_desktop.py` + `build-windows-exe.yml`)

End users on Windows should not have to install Python, create a `venv`, install Node.js, or manually launch two terminal windows just to run MIRAI. **`BACKEND/mirai_desktop.py`** packages the entire frontend and backend into a single double-clickable **`MIRAI-Windows.exe`**:
1. Resolves bundled `ui_dist` assets cleanly via `sys._MEIPASS` when frozen inside PyInstaller (`--onefile`), falling back to repo `UI WORK/dist` during local runs.
2. Checks `_is_port_open("127.0.0.1", 8765)` first—if MIRAI is already running, it simply opens the desktop window without spawning a duplicate server.
3. Mounts `StaticFiles(directory=str(ui_dist), html=True)` onto `server.app` at `/` cleanly (mounted *after* FastAPI registers all `/api/*`, `/health`, `/tts`, `/confirm`, and `/ws/ultron` endpoints so API routes keep top priority!).
4. Launches `uvicorn.run(server.app, host="127.0.0.1", port=8765)` while a background daemon thread waits for port `8765` and launches Microsoft Edge (`msedge.exe --app=http://127.0.0.1:8765/`) or Chrome (`chrome.exe --app=...`)—giving a genuine borderless native desktop app window!

In CI (`.github/workflows/build-windows-exe.yml` on `windows-latest`), GitHub builds `UI WORK/dist`, installs `BACKEND/requirements.txt` + `pyinstaller`, passes `--add-data "UI WORK\dist;ui_dist"`, explicitly includes dynamic Uvicorn hidden imports (`uvicorn.logging`, `uvicorn.loops.auto`, `uvicorn.protocols.http.auto`, `uvicorn.protocols.websockets.auto`, `uvicorn.lifespan.on`), and uploads `MIRAI-Windows.exe` directly to permanent GitHub Releases (`v1.0-latest` — verified `19,712,328` bytes live on `v1.0-latest`).

### 10.2 Android 5+ (`minSdk 21`) APK Pipeline & Debugging CI

Our Android wrapper (`android/`) builds cleanly via Gradle (`gradle-version: '8.7'`, JDK 17) in `.github/workflows/build-mirai-apk.yml` using `npm run build -- --base ./` (relative asset paths for `WebViewAssetLoader`).
- Two practical lessons emerged during verification:
  1. **Actions Artifacts vs Permanent Releases:** `actions/upload-artifact@v4` packages outputs inside a `.zip` that expires after 90 days and sits hidden inside individual Actions runs. Adding a Release publish step (`gh release create` / `gh release upload --clobber`) gives permanent direct `.apk` / `.exe` download URLs (`releases/latest/download/...` and `releases/tag/v2.0`).
  2. **Avoid Concurrent Release Tag Races & Always Inspect Failed Steps:** During final verification on commit `971b372`, `Playwright Browser Harness` and `Build MIRAI Windows EXE` both succeeded while `Build MIRAI Android 5+ APK` failed inside `Build Debug APK (minSdk 21)`—proof of why you MUST verify every workflow run individually after final edits rather than assuming CI stayed green. Note that when adding `ic_launcher.jpg` (`mipmap-xxxhdpi/ic_launcher.jpg`) or touching `MainActivity.java`/`AndroidManifest.xml`, re-inspecting the Android Gradle log confirms whether resource compilation or concurrent workflow steps failed.

### 10.3 Clean Open-Source Git Presentation & Encrypted Secrets (`pyzipper`)

Public repositories immediately reveal whether care was taken before publishing:
- **Never commit AI agent anchor files or local virtualenvs:** Keep `GEMINI.md` locally (for workspace speed) while listing `GEMINI.md`, `venv/`, `.env`, `*.db`, `*.sqlite*`, `dist/`, and generated launcher scripts inside `.gitignore`. If such files entered earlier commits, `git rm --cached` + rewriting clean history (`git checkout --orphan clean-main`) ensures zero leftover traces in public commit history.
- **Human-Readable `README.md` + `LICENSE`:** Include clean CI status badges, real live/download links, an authentic origin story (`Why I Built MIRAI` + credits for `Vasu / devwashereXD`), directory structure, setup commands, and an explicit `MIT` `LICENSE`.
- **Encrypted Credential Handoff (`secrets_backup.zip` + `pack_secrets.py`):** Never commit plaintext `.env` secrets or echo API keys into chat logs. Use AES-256 encrypted ZIP archives (`pyzipper.WZ_AES`, password entered via hidden `getpass` or `pack_secrets.bat`) stored locally in the portable handoff folder (`Desktop\project MIRAI\`) alongside `.env.example`.

---

## 11. Actionable Engineering Tips, Anti-Patterns, & Release Checklists

For any engineer or continuing AI agent extending MIRAI (`OpenCode`, `Claude Code`, `Codex`, `Antigravity`), apply these battle-tested rules on every feature:

### 11.1 Performance & Motion Rules
1. **Never call `getBoundingClientRect()` on `pointermove` or `scroll`.** Cache static container bounds on resize or use `clientX`/`clientY` coalesced through `requestAnimationFrame`.
2. **Never mutate root flex children for ephemeral effects.** Put pointer ripples/toasts in a dedicated `position: fixed; inset: 0; pointer-events: none; contain: strict;` overlay layer.
3. **Never stack `backdrop-filter: blur(...)` inside scrolling child cards** when a parent container already blurs the backdrop.
4. **Never animate `scale` on `backdrop-filter` glass containers during route swaps.** Use pure compositor `opacity` + small `translateY` (`6px–8px`) with sequential `AnimatePresence mode="wait"` (`140ms–160ms`) if views own `<canvas>`/`WebGL` orbs.
5. **Avoid 60fps React `setState` on continuous gesture/hold loops.** Use a short deadband (`~100ms`) before visual feedback renders and mutate SVG/CSS transform attributes via `ref` rather than re-rendering React component trees every frame.
6. **Respect `prefers-reduced-motion: reduce`** in both CSS (`@media`) and JS (`MotionConfig reducedMotion="user"` + shorter `MiraiBootSplash` timeouts).

### 11.2 AI Systems & Tooling Rules
7. **Bound every fallback network call aggressively.** Legacy ports or optional secondary backends (`127.0.0.1:8000`) must have strict short timeouts (`800ms–1500ms`) after checking your primary v4 core (`127.0.0.1:8765`).
8. **Gate general search fallbacks cleanly.** Restrict Wikipedia/knowledge fallbacks behind explicit encyclopedic intent checks (`is_encyclopedic_query`) + stop-word-stripped lexical overlap (`extractKeywords`) so casual chat or day-planning prompts never return unrelated encyclopedia trivia.
9. **Protect fenced code blocks during prompt compression.** Always split prompts on ```` ```...``` ```` fences before normalizing whitespace (`compress_text`), and reserve heavy neural compressors (like PyTorch-backed libraries) only for servers that aren't packaging lean single-file desktop executables.
10. **Index symbols before reading full files.** Run `ctx_index.py map` / `ctx_index.py search` or `rg -n` first, then view only the exact `30–100` line slices you need (`StartLine..EndLine`). Preserve unrelated comments and docstrings cleanly.

### 11.3 Reliability, Security, & Verification Checklists
11. **Keep test fixtures out of hardcoded-secret false positives**, without disabling real vulnerability checks (`eval`, `dangerouslySetInnerHTML`, wildcard CORS, real-length secret prefixes) in production modules.
12. **Clean up media tracks immediately after requesting permissions.** When calling `getUserMedia({ audio: true })` purely to request microphone permission upfront, stop every track right away (`track.stop()`) so the hardware microphone isn't held open idle.
13. **Never treat a CI workflow file as passed until the actual run finishes green.** Inspect every job step (`gh` / GitHub Actions API), check Release asset presence directly (`MIRAI-Windows.exe`, `MIRAI-android5-debug.apk`), verify HTTP `200` on deployed Cloudflare endpoints (`/` and `/app`), and re-run local unit tests (`python -m unittest -v test_mirai_engine.py`) and frontend `oxlint` + `vite build` after every final edit.

---

*Built & Directed by Vasu (`devwashereXD`). Handoff package preserved in `Desktop\project MIRAI\` (with isolated Cloudflare portfolio/backup source in `dev.mirai\`).*

---

## 12. Deep Code Walkthroughs & Exact Module Contracts

When another engineer or AI coding agent takes over an active repository, the single biggest source of regressions is misunderstanding implicit module contracts. Below is the verified architecture map and responsibility boundary across MIRAI's primary files inside `UI WORK/`, `BACKEND/`, `dev.mirai/`, and `android/`.

### 12.1 Frontend Orchestrator (`UI WORK/src/App.jsx`)

`App.jsx` serves strictly as the state coordinator, persistence bridge (`localStorage`), overlay host, and visual wrapper—never implementing business logic that belongs in services or backend routes. Its persistent state keys (`mirai_projects`, `mirai_chats`, `mirai_theme`, `mirai_persona`, `mirai_cloud_config`, `mirai_user_name`, `mirai_perms_prompted`) survive full page reloads automatically.

Key structural invariants you must preserve when editing `App.jsx`:
- **Three Mutual-Exclusion Stage Pages:** Inside `.main-stage-viewport` (`<AnimatePresence mode="wait" initial={false}>`), only one stage mounts at any moment:
  1. `page-onboarding` (`!userName || editingName`) — asks `"Hello, I'm Mirai. What should I call you?"` and captures `userName`.
  2. `page-hero` (`!hasMessages`) — hosts `<OrbPersonaController>` wrapping `<TransformingHexOrb size={orbSize} />`, the localized user greeting badge, and the 3 quick-action chips (`QUICK_PROMPTS`).
  3. `page-chat-${activeThread.id}` (`hasMessages`) — hosts the compact `64px` docked orb header, `.messages-scroll`, editorial message cards (`renderEditorialBody` + live news `items[]` + `/confirm` action cards), and auto-scroll anchor.
- **Keep Settings & Utilities Behind Drawer Boundaries:** Appearance, persona selection, intelligence mode, connection selection, Cloud URL, **Permission Gateways**, Custom Installer, Memory Graph, and Pause Tools live in the settings drawer or command modal. Do not add a browser-side NVIDIA key field.
- **Respect `abortRef` & `cancelledRef` on Turn Cancellation:** Clicking **Stop** during generation triggers `abortRef.current.abort()`, sets `cancelledRef.current = true`, halts active voice output (`stopAudio()`), and guards `sendPrompt()` against stale late-resolving promises appending out-of-order messages.

### 12.2 Cloud & Fallback Execution Router (`UI WORK/src/services/miraiCloudAgent.js`)

`runMiraiCloudAgent()` chooses the configured local backend or the Cloudflare Pages Function. The browser does not call NVIDIA or Gemini directly and does not store provider credentials.

Its execution precedence in `Auto` mode (`mode === 'auto'`) follows a deliberate latency and capability order:
1. **Optional Custom Cloud Relay (`cloudConfig.cloudUrl`):** Checked first with timeout if explicitly supplied by the user.
2. **Primary Local v4 Core (`http://127.0.0.1:8765/api/agent`):** Sends bounded prompt/context, persona, brain, and thread data. Credentials remain in the backend environment; no client key header is sent.
3. **Bounded Legacy Compatibility Fallback (`http://127.0.0.1:8000/chat`):** Tightly wrapped with `withTimeout(signal, 1500)` (`1.5s` max) so legacy setups still work while hung ports never freeze the chat interface.
4. **Browser-Native Autonomous Agent (Step 3 when `mode !== 'local'`):** Evaluates local deterministic intents cleanly without external LLM dependence:
   - Greetings (`buildGreetingByPersona`)
   - Daily schedule / planner (`buildDayPlanByPersona`)
   - Live browser telemetry (`navigator.hardwareConcurrency`, `navigator.deviceMemory`, `navigator.connection`)
   - Safe arithmetic evaluation (`safeEvaluateMath` regex-guarded expression evaluator)
   - Live time & date
   - Live Open-Meteo geocoding + forecast (`fetchBrowserWeather`)
   - Stop-word-filtered Hacker News live discussions (`fetchHackerNews`, only when `needsWeb` is true)
   - Strict encyclopedic Wikipedia lookups (`fetchWikipediaSummary`, gated behind `isEncyclopedicQuery` + lexical keyword checks)
   - Cloud inference is server-routed through the Pages Function or local backend. Browser-side NIM/Gemini calls and user API-key fields are not supported.

**Extension Rule:** Whenever adding a new offline tool or persona helper (such as unit conversions, reminders, or developer utilities), implement it symmetrically inside **both** `BACKEND/mirai_intelligence.py` and `UI WORK/src/services/miraiCloudAgent.js` so `Local` mode, `Auto` mode, and static `Cloudflare Pages` mode deliver identical quality!

### 12.3 Interactive Signature Orb (`UI WORK/src/components/TransformingHexOrb.jsx`)

`TransformingHexOrb` combines HTML5 2D Canvas geometry, state-interpolated visual presets (`idle`, `thinking`, `finding`, `saying`, `results`), and interactive shatter-and-swirl click physics across three palettes (`red`, `blue`, `fusion`).
- All animation presets interpolate smoothly via frame-delta lerp factors rather than abrupt property jumps, so transitioning from `idle` → `thinking` → `saying` → `results` feels physical and continuous.
- Notice why `size` should be set dynamically on window resize (`180px–252px` in hero stages, `64px` in the docked chat header) using DPR scaling (`Math.min(window.devicePixelRatio || 1, 2)`): capping DPR at `2` keeps visuals razor-sharp on Retina/4K displays without multiplying fill-rate cost by 9× on 3× DPR mobile screens!

### 12.4 Voice Pipeline & Prosody Sync (`miraiVoice.js` + `mirai_tts.py` + `server.py`)

Both backend `edge-tts` (`POST /tts`) and browser Web Speech fallback (`miraiVoice.js`) consume the unified `persona` identifier (`casual`, `kawaii`, `sarcastic`, `logical`, `professional`).
- Always sanitize markdown syntax, URLs, and fenced code blocks before speaking (`prepare_spoken_text` in Python and regex cleanup in `miraiVoice.js` / `MiraiConversationModal.jsx`) so MIRAI doesn't read raw asterisks, backticks, or `https://...` hashes aloud.
- Always invoke `onStopSpeech()` (`stopMiraiSpeech()`) right before starting a new turn, closing Conversation Mode (`Escape` / `Back to Chat`), toggling Mute, or stopping generation cleanly.

### 12.5 Backend FastAPI Core (`BACKEND/server.py` + `mirai_intelligence.py`)

Key endpoints & contracts exposed on `127.0.0.1:8765`:
- `GET /health` → Returns service and NIM readiness; `telemetry` is `null` while the system-telemetry permission is denied.
- `POST /api/agent` & `POST /chat` → Unified JSON execution endpoint accepting bounded `CloudAgentRequest` data. No client-supplied NVIDIA key is accepted.
- `GET /api/skills` → Returns the tool catalog; a workspace security scan is included only when `workspace_read` is enabled.
- `GET /api/permissions` & `POST /api/permissions` → Reads or mutates in-memory capability toggles (`system_telemetry`, `workspace_read`, `web_search`, `browser_automation`, `device_control`, `voice_audio`, `notifications`) plus bulk `grant_all`. All begin denied and reset when the backend restarts.
- `GET /api/tokens` → Reports `tiktoken_active`, `bm25s_active`, `requests_optimized`, `tokens_before`, `tokens_after`, and cumulative `tokens_saved`.
- `POST /tts` → Synthesizes persona-modulated MP3 speech bytes via `edge-tts` (returns `503` cleanly if unavailable so the client seamlessly swaps to Web Speech fallback).
- `POST /confirm`, `POST /brain/switch`, `POST /kill-switch`, `POST /api/device`, `GET /api/nim/models`, `GET /api/prompt`, `GET /api/search`, `WS /ws/ultron`.

### 12.6 Test Harness (`BACKEND/test_mirai_engine.py`)

MIRAI's backend maintains 10 fast, deterministic unit tests verifying real FastAPI endpoints via `TestClient` without needing live external cloud credentials:
1. `test_health_nim_models_and_consent_gate`: Validates `/health`, `/api/nim/models`, and human-in-the-loop `/confirm` token enforcement before executing `open_app`.
2. `test_single_api_nim_role_derivation_and_think_cleaning`: Ensures single `NVIDIA_API_KEY` routes all 5 specialist roles and strips `<think>` tags.
3. `test_multi_turn_nim_moa_tool_loop_and_adversarial_critic`: Verifies parallel tool-call execution, self-correction loops, and adversarial critic checks via mocked `httpx`/NIM responses.
4. `test_persistent_sqlite_memory_survives_reopen`: Proves `MiraiMemoryStore` persists records across SQLite database close & reopen.
5. `test_workspace_security_and_real_sandbox_syntax_check`: Confirms path-traversal blocking and real `py_compile`/JSON syntax checks.
6. `test_tts_normalization_and_endpoint`: Tests markdown/code-block normalization for natural speech + `/tts`.
7. `test_zero_tool_or_key_hint_leakage_offline`: Ensures offline mode stays clean without exposing internal developer setup instructions or fake tool output.
8. `test_five_personas_day_planner_and_skills_registry`: Tests all 5 personas (`casual`, `kawaii`, `sarcastic`, `logical`, `professional`), proves `"Help me plan my day"` never calls Wikipedia, and checks `/api/skills`.
9. `test_permission_gateways_endpoint`: Validates `/api/permissions` `GET`, single-permission toggle, and `grant_all: true`.
10. `test_token_optimization_and_endpoint`: Validates `tiktoken` compression (`tokens_after < tokens_before`), `bm25s` relevance ranking, and `/api/tokens`.

---

## 13. Real Bug Postmortems & Edge Cases Solved in Production

Documenting failures openly prevents the next developer or agent from re-introducing fixed regressions. Here are seven real issues discovered and resolved during MIRAI's build and QA cycles:

### Postmortem 1 — Irrelevant Wikipedia `"It Is Well With My Soul"` Replies
- **Symptom:** Asking `"Help me plan my day"` returned an unrelated summary of a 19th-century Christian hymn.
- **Root Causes:** Unresponsive legacy port `8000` timed out before reaching `8765`, and un-gated `fetchWikipediaSummary()` treated conversational strings as full-text Wikipedia searches without checking intent or keyword overlap.
- **Permanent Fix:** Routed `Auto` mode to `127.0.0.1:8765/api/agent` first; capped `:8000` timeout at `1500ms`; implemented intent-first persona planners (`buildDayPlanByPersona`); added `isEncyclopedicQuery` + `extractKeywords` intersection verification across both frontend and backend.

### Postmortem 2 — Conversation Mode Spoke Intro Without News Headlines
- **Symptom:** Asking `"What's happening in AI news today?"` inside `MiraiConversationModal` only displayed and spoke `"Here's what I found for you Vasu:"` while omitting the fetched articles.
- **Root Cause:** Structured live-search responses split intro prose (`res.body`) from article lists (`res.items[]`), and modal handler `handleTurn` ignored `res.items`.
- **Permanent Fix:** Extracted up to 2 top item titles (`res.items.slice(0, 2)`) and joined them cleanly with `res.body` before speech synthesis and caption rendering (`420` chars).

### Postmortem 3 — Hold-Orb Progress Animation Forced 60fps React Re-Renders
- **Symptom:** Even brief normal taps on `TransformingHexOrb` triggered continuous `requestAnimationFrame` React state updates inside `OrbPersonaController`.
- **Root Cause:** Calling `setHolding(true)` on millisecond `0` and calling `setChargePct(pct)` per frame.
- **Permanent Fix:** Added a `105ms` deadband (`ringTimerRef`) before displaying the hold ring and updated SVG `strokeDashoffset` directly via `progressCircleRef.current.style` instead of triggering React re-renders.

### Postmortem 4 — Blur Cache Thrashing & Dual Canvas Contention During Stage Transitions
- **Symptom:** Switching Hero ↔ Chat or opening overlays felt less fluid than the baseline build.
- **Root Cause:** Combining `<AnimatePresence mode="popLayout">` with `scale: 0.985 -> 1` on `.chat-stage` forced Chromium to hold two WebGL/canvas orbs concurrently while re-sampling `backdrop-filter: blur(26px)` at fractional scales, compounded by redundant nested `backdrop-filter: blur(22px)` on `.msg-ultron-card` children and un-throttled `getBoundingClientRect()` on `pointermove`.
- **Permanent Fix:** Removed nested `backdrop-filter` from `.msg-ultron-card`, switched pointer spotlight updates to `requestAnimationFrame` without layout queries, isolated click ripples in a `contain: strict` fixed layer, and used sequential `<AnimatePresence mode="wait" initial={false}>` with pure `opacity` and `translateY(6px -> 0)`.

### Postmortem 5 — Security Audit Flagging Test Suites as Hardcoded Keys
- **Symptom:** `run_security_audit("BACKEND")` reported a false-positive `hardcoded_key` finding inside `BACKEND/test_mirai_engine.py`.
- **Root Cause:** Test fixtures used `"nvapi-test-token"` to exercise auth-rejection paths, matching a permissive `nvapi-` regex.
- **Permanent Fix:** Tightened key entropy matching (`nvapi-[A-Za-z0-9_-]{16,}`) and excluded `test_*.py` / `.test.` files strictly from `hardcoded_key` checks while keeping XSS/eval/CORS audits enabled across all code.

### Postmortem 6 — GitHub Actions Built `.apk` Invisible on Releases Page
- **Symptom:** Running `Build MIRAI Android 5+ APK` succeeded cleanly (`48215152747`), yet visiting the repository or `/releases` showed no downloadable `.apk`.
- **Root Cause:** `actions/upload-artifact@v4` stores files inside ephemeral `.zip` workflow artifacts rather than publishing binary assets to **GitHub Releases**. Meanwhile, pushing two workflows targeting the same release tag (`v1.0-latest`) created tag race risks until separated (`v2.0` for Android 5+ APK).
- **Permanent Fix:** Added explicit `permissions: contents: write` and `gh release create / upload --clobber` publication steps producing direct `.exe` (`MIRAI-Windows.exe`) and `.apk` (`MIRAI-android5-debug.apk`) Release URLs, while always inspecting failed Gradle step logs individually during CI verification.

### Postmortem 7 — Service Worker Breaking Dev HMR & Dynamic APIs
- **Symptom:** Aggressive cache-first PWA service workers break Vite module updates (`/@vite`) and stale-cache live `/api/` health/agent endpoints.
- **Root Cause:** Intercepting `POST` calls, localhost API ports, or Vite dev module URLs inside `fetch` handlers.
- **Permanent Fix:** `UI WORK/public/sw.js` explicitly early-returns without calling `event.respondWith` on non-`GET` methods, ports `8765`/`8000`, `/api/`, `/@`, and `node_modules`, and serves static shell assets network-first with cache fallback.

---

## 14. Developer Playbook for Continuing With OpenCode, Codex, or Any Model

If you are opening **`Desktop\project MIRAI\`** in **OpenCode**, **Claude Code**, **Codex**, or **Cursor** (or resuming work after switching models), follow these concrete workflows to move fast without introducing subtle bugs.

### 14.1 Bootstrapping a Fresh Machine From `Desktop\project MIRAI`

1. **Read First (Zero Blind Guessing):** Open `AGENTS.md`, `AGENT_HANDOFF.md`, and `PROJECT_EVOLUTION.md` before running edits. If working inside a workspace with `ctx_index.py`, generate a symbol map first rather than reading large files end-to-end.
2. **Backend Setup (`BACKEND/`):**
   ```powershell
   cd BACKEND
   python -m venv venv
   .\venv\Scripts\pip install -r requirements.txt
   .\venv\Scripts\python -m unittest -v test_mirai_engine.py
   ```
   Confirm all `10` tests pass (`OK`) before changing backend code.
3. **Secrets Restoration (Optional Cloud NIM Keys):** If restoring saved credentials from `secrets_backup.zip`, extract `.env` with the archive password into `BACKEND\.env` (never commit `.env` to Git!). Verify `git status` confirms `.env` remains untracked.
4. **Frontend Setup (`UI WORK/`):**
   ```powershell
   cd "UI WORK"
   npm install
   npm run lint
   npm run build
   ```
   Confirm `0` oxlint errors and successful generation of both `dist/index.html` and `dist/install.html`.

### 14.2 Adding a New Tool to MIRAI Safely

Whenever adding a capability (for instance, clipboard history search, Pomodoro timer, Git status briefing, or calendar lookup):
1. Implement the pure deterministic core helper in `BACKEND/mirai_intelligence.py` with strict workspace/path validation (`_resolve_safe_workspace_path`) and short network timeouts (`<= 6s`) for any HTTP fetches.
2. Register its OpenAI function schema so NIM `fable` / `astra` roles can invoke it cleanly, and gate any write/system-mutating action behind `STATE.issue_confirmation(...)` + `/confirm`.
3. Add a lightweight browser/fallback handler in `UI WORK/src/services/miraiCloudAgent.js` if browser-capable (so `mirai-81b.pages.dev/app` preserves feature parity).
4. Add an automated test inside `BACKEND/test_mirai_engine.py` verifying both happy path and failure/rejection paths, then re-run `unittest`.

### 14.3 Adding a New Persona Mode Across All Surfaces

Adding a 6th persona (for example `mentor` or `hacker`) requires updating three synchronized touchpoints:
1. `UI WORK/src/services/miraiPersonas.js`: Add entry to `PERSONAS` and `PERSONA_ORDER` (accent color, badge background, concise system directive, personalized greeting builder, daily planner formatter).
2. `UI WORK/src/components/OrbPersonaController.jsx`: Add matching Lucide icon in `PERSONA_ICONS` and ensure `ORBIT_ANGLES` evenly spaces all radial satellites cleanly above the orb centerline so text below remains unclipped.
3. `BACKEND/mirai_intelligence.py` & `BACKEND/server.py`: Register matching key inside `PERSONA_DIRECTIVES` and `_PERSONA_TTS_PROSODY` (`rate`, `pitch`) so NIM prompts, offline backend greetings/planners, and Edge-TTS voice pitch align seamlessly.

### 14.4 Maintaining Clean Separation Between Local App & Cloudflare Portfolio (`dev.mirai/`)

- All interactive portfolio/backup code (`InstallerPage.jsx`, `install.html`, `functions/_middleware.js`, `functions/api/agent.js`, `wrangler.toml`) is mirrored inside `Desktop\project MIRAI\dev.mirai\` for isolated deployment.
- Remember the dual-build rule: `npm run build` inside `UI WORK` builds `dist/index.html` (Workspace App) and `dist/install.html` (Portfolio/Installer). On **Cloudflare Pages**, either:
  - Link `devwashereXD/MIRAI` in **Cloudflare Dashboard → Pages → Settings → Builds & deployments** (`Root directory: UI WORK`, `Build command: npm run build`, `Build output directory: dist`) so `functions/_middleware.js` and `functions/api/agent.js` run server-side; **or**
  - Deploy static snapshots cleanly by mapping `dist/install.html` → `/` and `dist/index.html` → `/app.html` (`mirai-81b.pages.dev/app`).

### 14.5 The Pre-Release 6-Point Verification Gate

Never call a release "done" or "shipped" until every step below is re-executed **after** your final edit and observed passing directly:
1. **Backend Regression Suite:** `.\venv\Scripts\python -m unittest -v test_mirai_engine.py` → All tests passing (`OK`), zero skipped assertions.
2. **Security Audit Check:** `run_security_audit()` → `"ok": true`, zero unintended `findings` in production modules.
3. **Frontend Lint & Multi-Page Build:** `npm run lint` (`0` errors) and `npm run build` (`dist/index.html` + `dist/install.html` verified).
4. **Live Smoke Check (When Daemons Active):** Verify `GET /health`, `GET /api/permissions`, `GET /api/tokens`, `"weather in Tokyo"`, and `"Help me plan my day"` across personas.
5. **Cloudflare Production URLs:** Confirm `HTTP 200` on both `https://mirai-81b.pages.dev/` (Portfolio/Installer with `TransformingHexOrb`) and `https://mirai-81b.pages.dev/app` (Web App & PWA).
6. **Git & CI Hygiene:** Confirm `git status` is clean, zero internal agent docs (`GEMINI.md`) or secret `.env` files are tracked in Git (`git ls-files`), and inspect **each** GitHub Actions workflow (`build-windows-exe.yml`, `build-mirai-apk.yml`, `playwright.yml`) plus GitHub Releases assets (`MIRAI-Windows.exe`, `MIRAI-android5-debug.apk`) directly rather than assuming success.

---

*Built & Directed by Vasu (`devwashereXD`). Keep shipping cleanly.*

---

## 15. Design Token Architecture, Modal Inheritance, & Android `WebViewAssetLoader` Reference

Understanding why MIRAI switches cleanly between **Red**, **Blue**, and **Fusion** palettes across every button, modal, scrollbar, boot splash, and orb state makes UI customization effortless and bug-free.

### 15.1 Theme Token Propagation (`UI WORK/src/index.css` & `MiraiConversationModal.jsx`)

Instead of duplicating React style props across dozens of components, MIRAI defines CSS Custom Properties once at `:root` (default Obsidian Crimson `red`) and overrides them strictly on `.ultron-workspace[data-theme='blue']` and `.ultron-workspace[data-theme='fusion']`:
- **Surface & Borders:** `--bg-void`, `--bg-sidebar`, `--surface-glass`, `--surface-card`, `--border-glass`.
- **Accents & Interactive Pills:** `--accent-core`, `--accent-bright`, `--accent-glow`, `--accent-pill-bg`, `--accent-pill-border`.
- **Typography:** `--font-sans` (`Plus Jakarta Sans`), `--font-display` (`Space Grotesk`), `--font-mono` (`JetBrains Mono`).

**Crucial Inheritance Tip:** Any top-level fixed portal or fullscreen overlay (`MiraiConversationModal`, `MiraiBootSplash`, or standalone `InstallerPage`) MUST also declare `data-theme={theme}` on its root node if rendered outside or alongside `.ultron-workspace` selectors, OR inherit cleanly inside `.ultron-workspace`. Notice that `MiraiBootSplash` sets `data-theme={theme}`, `InstallerPage` stores/reads `localStorage.getItem('mirai_theme')` identically on `document.body.setAttribute('data-theme', t)`, and `App.jsx` passes `theme` explicitly into `MiraiConversationModal` and `TransformingHexOrb` so canvas glow fills and DOM borders never fall out of sync.

When modifying CSS palettes:
- **Never hardcode red hex values (`#ff2a1f`) inside component styles.** Reference `var(--accent-core)`, `var(--accent-bright)`, or `var(--accent-glow)` so Blue and Fusion themes apply automatically.
- **Avoid `transition: all` on theme containers.** Transition only `background-color`, `border-color`, or `color` cleanly over short timings (`0.14s–0.3s`), so switching palettes never causes sluggish smears or border flicker across 30 nested cards at once.

### 15.2 Bundled Android WebView Serving (`android/.../MainActivity.java`)

Older Android WebViews (back to Android 5.0 Lollipop, API 21+) treat `file:///android_asset/` URLs as opaque null origins, which blocks ES module scripts (`type="module"` emitted by Vite!), breaks `localStorage` consistency, and triggers CORS errors on internal relative fetches.
- **Why `WebViewAssetLoader` Solves This Cleanly:** Inside `MainActivity.java`, `androidx.webkit.WebViewAssetLoader` intercepts HTTPS requests targeting `https://appassets.androidplatform.net/assets/public/index.html` and streams compiled APK assets directly with real HTTPS origin semantics (`DOMStorage` works, Vite ES modules load without CORS blocks, relative `./assets/...` paths resolved via `npm run build -- --base ./` resolve natively).
- **Cleartext Traffic:** `android:usesCleartextTraffic` is not enabled; remote requests must use HTTPS. The APK's appassets WebView calls the Cloudflare endpoint over HTTPS.
- **Handling Audio & Geolocation Prompts Inside WebView:** Native `requestPermissions(...)` in Android `Activity` grants OS-level permission to the Android app, **not automatically** to JavaScript running inside `WebView`! Both halves are mandatory:
  1. `MainActivity.requestRuntimePermissions()` prompts Android OS (`RECORD_AUDIO`, `ACCESS_FINE_LOCATION`, `POST_NOTIFICATIONS`).
  2. `WebChromeClient.onPermissionRequest` and `onGeolocationPermissionsShowPrompt` grant only appassets-origin audio/location requests. Native voice messages use `WebViewCompat.addWebMessageListener` with the appassets origin and main-frame checks; this still requires Android SDK/device validation.

### 15.3 Quick Reference Map for All Documentation & Utilities

Inside **`Desktop\project MIRAI\`**:
- [AGENTS.md](AGENTS.md) — Core rules, persona list, forbidden regressions, and quick terminal commands automatically read by OpenCode/Codex/Cursor.
- [AGENT_HANDOFF.md](AGENT_HANDOFF.md) — High-level architecture map, API endpoints, and next steps.
- [PROJECT_EVOLUTION.md](PROJECT_EVOLUTION.md) — Chronological history from `PROJECT-ULTRON` birth plus exact library versions.
- [ENGINEERING_PLAYBOOK.md](ENGINEERING_PLAYBOOK.md) — This comprehensive guide covering frontend smoothness, motion engineering, backend MoA, relevance guards, token compression, permissions, Cloudflare deployment, packaging, bug postmortems, and release checklists.
- [dev.mirai/](dev.mirai/) — Isolated Cloudflare portfolio/backup source tree ready for independent Pages deploys.
- [secrets_backup.zip](secrets_backup.zip) + [pack_secrets.bat](pack_secrets.bat) — AES-256 encrypted secrets vault workflow (`pyzipper`).

Treat this folder as a self-contained engineering snapshot: keep tests green, keep permissions transparent, guard fallbacks strictly, protect the UI's speed above visual clutter, and ship every update cleanly to both GitHub and Cloudflare Pages.

# Performance Report

**Measurement date:** 2026-12-09. Measurements are from local build and tests, not from a phone or production deployment.

- Production Vite build transformed 2,752 modules; the final build reported 3.91 s including local CSS/plugin work.
- Largest emitted JavaScript file: 374.50 kB raw / 125.35 kB gzip. This bundle includes the primary React/shader code.
- Other emitted chunks include 73.09 kB raw main entry and smaller lazy-loaded installer/measurement chunks.
- Playwright smoke suite: 12 tests across Chromium/Firefox/WebKit in about 1 minute. This measures harness time, not app startup.
- Backend suite: 17 tests passed in 0.904 s. No NIM/network latency or phone performance measurement was possible.
- Local loopback check: 1,000 `/health` requests with 40 concurrent workers, 0 failures, 823 ms total and 55.4 ms p95. This does not measure model throughput or production capacity.
- UI sample: 30 profession-specific prompt/response cycles rendered through the installed app with stubbed responses. No live NIM key was configured, so answer quality and inference latency remain unmeasured.

No battery, RAM, cold-start, audio-latency, real network, or device frame-rate baseline was captured. Next measure on a physical Android device before making mobile performance claims.

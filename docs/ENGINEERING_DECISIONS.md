# Engineering Decisions

## 2026-12-09

1. **Keep all five personas in Settings.** Users select Casual, Kawaii, Sarcastic, Logical, or Professional from Customize & Security. The orb has no hold-to-switch gesture.
2. **Server-only NVIDIA credentials.** A browser-supplied header or localStorage value is not a safe secret boundary. Backend and Pages functions read configured server environment only.
3. **Fail closed on cloud NIM challenge failure.** A configured NIM key requires a Siteverify secret and a token with the expected action and hostname.
4. **Denied-by-default backend permissions.** Local capabilities should remain off until the user enables them. Tests set permissions explicitly to keep ordinary test scenarios deterministic.
5. **Bound HTTP request bodies at ASGI ingress.** Pydantic field limits alone do not prevent oversized JSON from being parsed first.
6. **Use a frame/origin-scoped Android message bridge.** `addJavascriptInterface` is injected into every frame. AndroidX WebMessageListener allows appassets origin and main-frame checks.
7. **Do not deploy from this bundle.** There is no `.git` metadata or remote state, no NIM/Cloudflare secrets, and public rate limiting/auth are not ready.

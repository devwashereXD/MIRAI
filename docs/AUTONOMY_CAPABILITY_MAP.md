# MIRAI Autonomy Capability Map

**Updated:** 2026-12-09
**Purpose:** Keep MIRAI's autonomous-agent vision tied to capabilities that are actually installed, connected, permission-gated, and tested.

## Working foundations

- NVIDIA NIM is called by the local FastAPI backend. Each local installation reads its own `NVIDIA_API_KEY` or `NVIDIA_NIM_API_KEY` from the backend environment. The browser and APK must not receive or forward provider keys.
- The backend has a bounded multi-turn tool loop, SQLite conversation memory, BM25 token/context selection, and five required persona modes. Existing conversations can use the normal Astra/Fable routing.
- Conversation mode keeps the selected orb central, adds a dotted audio ring with per-bar motion driven by MIRAI's measured TTS playback level, and uses a seamless SVG neon background loop inspired by the supplied clips. Users can choose among Transforming Hex, Singularity, and Fiery orbs; the reference MP4 files are not shipped in the app. Reduced-motion preferences are respected. Prompts are typed; microphone capture is not requested or implemented.
- Workspace reads, network lookup, telemetry, and device actions are behind denied-by-default permissions. Device actions also require explicit confirmation.
- MIRAI now indexes `SKILL.md` instructions from project/user Codex skills, Codex plugin caches, `.agents`, and Gemini skill directories. On this workstation the index contains **157** files, including video editing, motion graphics, image generation, browser-harness, React, spreadsheet, and Obsidian workflows.
- Skill text is loaded on demand through the agent tool only when `workspace_read` is enabled. The catalog API returns IDs, names, descriptions, and source labels; it does not return local paths or skill file bodies. The model is told to treat skill contents as reference text, never as permission or executable capability.

## Shortlist from the supplied engineering directive

The supplied directive names these engineering repositories/tools. Their current host evaluation is recorded in [ENGINEERING_TOOLS.md](ENGINEERING_TOOLS.md); indexing a repository or skill does not install its runtime into MIRAI.

| Tool/repository | Current state | What remains before MIRAI can autonomously use it |
|---|---|---|
| Playwright | Installed and used by the repository's test harness | Add a reviewed browser-control adapter if MIRAI should operate pages at runtime; keep page actions permission-gated and user-visible |
| Repomix | Used for one-shot repository context generation | Add a bounded, read-only project-context action with secret exclusions and size limits |
| Gitleaks | Evaluated as a local scanner | Package/locate a verified binary and expose a read-only scan action with safe report handling |
| Trivy | Evaluated as a local scanner | Package/locate a verified binary and define explicit scan targets and limits |
| Semgrep | Host evaluation failed during engine rule validation | Establish a supported CI/runtime first, then add a bounded adapter |
| OWASP ZAP | Host daemon failed before the passive scan began | Resolve daemon compatibility and restrict scans to explicitly approved local targets |
| GitHub Actions, Dependabot, CodeQL, Android Lint | Present or mentioned in project automation/docs | Validate from a real Git checkout/CI runner; these are not callable local MIRAI tools today |

## Requested product areas and real gaps

| Area | Present today | Missing integration |
|---|---|---|
| Conversation | Astra/Fable routing, Settings-only persona modes, SQLite history, token/context optimization, real MIRAI TTS-level orb/ring motion, responsive typed transcript/input | Token streaming remains open; voice input is intentionally absent |
| Obsidian | Local Obsidian-related skill instructions are discoverable | No Obsidian vault connector, vault selection flow, or write-confirmation adapter |
| Weaviate | No Weaviate skill or service dependency is installed | No vector store, embeddings pipeline, tenant namespace, retention controls, or migration path; SQLite/BM25 remains the current memory system |
| Video and motion graphics | Workflow skills such as AI video editing, HyperFrames, and Remotion are indexed | MIRAI does not gain the skill runner's external app/plugin tools merely by reading the guide; a local media adapter and explicit input/output review are still needed |
| Photo/image creation | Image-generation instructions are indexed where installed | No MIRAI-owned image generation backend or image editing tool is currently wired into the agent loop |
| Browser harness | Playwright project tests exist; the permission flag exists | No runtime browser-control tool is currently exposed to the model |
| Desktop/mobile control | Allowlisted, confirmed desktop actions and Android permission boundaries exist | General screen reading, accessibility automation, and cross-device workflows need separate scoped tools and explicit consent per action |
| Profession coverage | General NIM chat can answer many domains and installed skills are searchable | There is no exhaustive list of every profession and no guarantee of expert coverage; grounded live research needs the network permission and a configured provider |

## Team key and hosting boundary

Each teammate can use a personal NVIDIA key in their own local backend secret file. The current hosted Cloudflare web app and APK do not provide a per-person NVIDIA credential vault or per-user backend identity. Do not add an NVIDIA key field to browser storage, APK assets, query strings, or request headers. Supporting each teammate's key from a shared hosted app requires per-user authentication, tenant isolation, encrypted secret storage, quota/rate controls, and a reviewed BYOK flow first.

## Suggested implementation order

1. Continue conversation-mode UX and streaming with five Settings-only personas and typed input plus spoken replies.
2. Add a local Obsidian adapter with vault selection, read-only default, and confirmation before writes.
3. Keep SQLite/BM25 as the default memory; evaluate Weaviate only after defining local versus hosted deployment, per-user namespaces, encryption, retention/deletion, and offline fallback.
4. Add one explicit adapter at a time for media work, beginning with local FFmpeg/Remotion workflows that can run without sending source media to a third party.
5. Add runtime Playwright/browser control with visible progress, domain boundaries, and confirmation for state-changing actions.
6. Add professional-domain evaluations that test safety, source quality, refusals, and tool selection rather than claiming universal expertise.
7. Only then define a per-user hosted BYOK design and rebuild the web/APK distribution around that identity model.

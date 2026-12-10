# MIRAI Repository and Skill Branch Map

> Obsidian-style index for routing an objective to a profession, use case, relevant skill guides, and runnable tools. This is a discovery map, not a claim that each guide or repository is already an installed MIRAI tool.

## Index

- [[#Profession branches|Profession branches]]
- [[#Cross-cutting tool repositories|Cross-cutting tool repositories]]
- [[#Runtime rule|Runtime rule]]
- [[#Gaps|Gaps]]

## Profession branches

### Software and IT

- **Use cases:** build or review apps, debug code, inspect repositories, test browser flows, audit dependencies and secrets.
- **Skill guides:** React/frontend engineering, app building, reverse engineering, browser harness, security review.
- **Repositories/tools:** MIRAI backend and UI; Playwright; Repomix; Gitleaks; Trivy; Semgrep (host validation failed); OWASP ZAP (host daemon failed).
- **Runnable today:** MIRAI's own bounded backend tool loop and Playwright test harness. Other scanners need working, permission-gated adapters before agent use.

### Design, video, and media

- **Use cases:** motion graphics, video editing, transcripts, image creation, 3D assets.
- **Skill guides:** Remotion, HyperFrames, FFmpeg, AI video editor, reverse-video, imagegen, Meshy, Canva.
- **Repositories/tools:** Remotion and HyperFrames workflows; FFmpeg; Canva and Meshy integrations where connected.
- **Runnable today:** local FFmpeg/Remotion commands only where installed and explicitly exposed; guides alone do not run those tools.

### Research and writing

- **Use cases:** sourced research, current news, documentation, transcripts, business contact discovery, plans and reports.
- **Skill guides:** Firecrawl, deep research, news coverage, video transcripts, read-docs, business research, app-copy.
- **Repositories/tools:** browser/network research adapters and connected Firecrawl tools.
- **Runnable today:** existing backend network tools only when their permission is granted; connected services depend on configuration.

### Business and operations

- **Use cases:** market research, pricing comparisons, lead generation, job search, travel planning, property research.
- **Skill guides:** markets and filings, prices and plans, find leads, job postings, flights and hotels, property listings, spreadsheets.
- **Repositories/tools:** spreadsheet workflows and relevant connected data providers.
- **Runnable today:** spreadsheet skill workflows where the spreadsheet tool is connected; external data actions require network permission and provider availability.

### Personal knowledge and learning

- **Use cases:** organize notes, retrieve project context, create summaries, continue long tasks.
- **Skill guides:** Obsidian, documents, presentations, skill discovery.
- **Repositories/tools:** MIRAI SQLite/BM25 memory; local Obsidian vaults when an adapter and vault permission are configured.
- **Runnable today:** SQLite conversation memory and skill lookup. No Obsidian vault connector or Google Drive adapter is currently verified.

### Device and automation work

- **Use cases:** operate supported desktop/mobile actions, manage files, automate browser tasks.
- **Skill guides:** computer use, browser harness, OpenDots/OpenBot research.
- **Repositories/tools:** MIRAI Android WebView shell; Playwright; OpenDots has moved to OpenBot upstream.
- **Runnable today:** only explicitly allowlisted, permission-gated, confirmed device actions. No general Android accessibility harness or OpenBot runtime is integrated.

## Cross-cutting tool repositories

| Repository/tool | Branches served | State |
| --- | --- | --- |
| MIRAI core | All | FastAPI, React/Vite, SQLite/BM25, bounded NIM tool loop |
| Playwright | Software, research, automation | Test harness installed; no general model-controlled browser adapter |
| Repomix | Software, project context | Evaluated for one-shot repository context; no runtime adapter |
| Gitleaks / Trivy | Software, security | Evaluated locally; no packaged agent adapters |
| OpenDots → OpenBot | Automation, personal assistant | OpenDots is no longer maintained; assess current OpenBot upstream before integration |
| Obsidian | Knowledge work | Skill guide discoverable; vault adapter absent |
| Google Drive | Cross-device files | No OAuth-backed file connector verified |

## Runtime rule

For each substantial task, classify the objective, select no more than five relevant skill guides, and separately confirm that every required executable tool is installed, connected, permission-enabled, and tested. Do not treat a skill document as executable capability. Show the selected skills and tool status to the user.

## Gaps

- The local workstation catalog contains 157 skill files, but their repository origins and executable dependencies have not all been audited.
- Profession labels are routing categories, not a promise of expert coverage.
- A future catalog sync should add canonical repository URL, revision/license, supported platforms, dependencies, tool adapters, permissions, and verification status to each entry.

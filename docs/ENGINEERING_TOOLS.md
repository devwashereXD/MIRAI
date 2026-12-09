# Engineering Tools Evaluation

Evaluated 2026-12-09 for this Windows 11 / Node 24 / Python 3.12 workspace. CLI installs are isolated under `%TEMP%\mirai-engineering-tools`; no scanner was added to app dependencies.

| Tool | Version / license | Result |
|---|---|---|
| Playwright | Project lockfile; Apache-2.0 | Installed in root harness; Chromium, Firefox, WebKit browsers installed; 12 smoke checks passed |
| Oxlint | UI lockfile | Frontend lint ran; exit 0 with React hook/ref warnings |
| Repomix | 1.19.0 / MIT | One-shot `npx --yes repomix@1.19.0`; 46-file filtered context generated at about 31,001 tokens; built-in security check found no suspicious files |
| Gitleaks | 8.30.1 / MIT | Official release ZIP checksum matched; final filtered 119-file tree scan found 0 leaks. No Git history scan because `.git` is absent. |
| Semgrep | 1.188.0 / LGPL-2.1 | Installed with `uv tool install semgrep==1.188.0`; both registry and local rules failed with `semgrep-core rule validation failed`; static scan is NOT VERIFIED on this host. |
| Trivy | 0.77.0 / Apache-2.0 | Official release ZIP checksum matched. Final filtered scan: 0 npm vulnerabilities, 0 misconfigurations, 0 secrets, 24 low-severity license notices. Python requirements are ranges, so no pinned Python dependency inventory was produced. |
| OWASP ZAP | 2.17.1 / Apache-2.0 | Official Core ZIP installed in temp. Local daemon startup failed with a Network add-on `localServers` null exception before issuing scan requests; dynamic scan NOT VERIFIED. |
| npm audit | npm registry audit | Root and `UI WORK` installs reported 0 vulnerabilities each. |
| pip check | Python venv | No broken requirements. This is consistency checking, not a CVE audit. |
| Android Lint / Gradle | N/A on this host | Android SDK variables, `adb`, and `gradle` unavailable. Flutter is not used. |
| CodeQL / Dependabot | Not run | No `.git` checkout/remote state; GitHub-side configuration cannot be validated from this bundle. Existing Actions workflows are present. |

## Repeatable Commands

```powershell
npm ci
cd "UI WORK"; npm ci; npm run lint; npm run build
cd ..; npm test
cd BACKEND; .\venv\Scripts\python.exe -m unittest -v test_mirai_engine.py
uv tool run semgrep==1.188.0 scan --config p/security-audit --metrics=off .
```

Gitleaks/Trivy binaries and reports are temporary, not project tools: `%TEMP%\mirai-engineering-tools\gitleaks-8.30.1\gitleaks.exe`, `%TEMP%\mirai-engineering-tools\trivy-0.77.0\trivy.exe`. Keep secrets archives and env files out of any context/scanner copies.

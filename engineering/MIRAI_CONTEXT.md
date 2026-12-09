This file is a merged representation of a subset of the codebase, containing specifically included files and files not matching ignore patterns, combined into a single document by Repomix.
The content has been processed where content has been compressed (code blocks are separated by ⋮---- delimiter).

# File Summary

## Purpose
This file contains a packed representation of a subset of the repository's contents that is considered the most important context.
It is designed to be easily consumable by AI systems for analysis, code review,
or other automated processes.

## File Format
The content is organized as follows:
1. This summary section
2. Repository information
3. Directory structure
4. Repository files (if enabled)
5. Multiple file entries, each consisting of:
  a. A header with the file path (## File: path/to/file)
  b. The full contents of the file in a code block

## Usage Guidelines
- This file should be treated as read-only. Any changes should be made to the
  original repository files, not this packed version.
- When processing this file, use the file path to distinguish
  between different files in the repository.
- Be aware that this file may contain sensitive information. Handle it with
  the same level of security as you would the original repository.

## Notes
- Some files may have been excluded based on .gitignore rules and Repomix's configuration
- Binary files are not included in this packed representation. Please refer to the Repository Structure section for a complete list of file paths, including binary files
- Only files matching these patterns are included: AGENTS.md, AGENT_HANDOFF.md, .codex/instructions.md, docs/*.md, engineering/*.md, BACKEND/Dockerfile, BACKEND/server.py, BACKEND/mirai_intelligence.py, BACKEND/mirai_nim.py, BACKEND/mirai_memory.py, BACKEND/mirai_token_optimizer.py, BACKEND/mirai_tts.py, BACKEND/test_mirai_engine.py, BACKEND/requirements.txt, UI WORK/src/App.jsx, UI WORK/src/services/**/*.js, UI WORK/src/components/TransformingHexOrb.jsx, UI WORK/src/components/OrbPersonaController.jsx, UI WORK/src/index.css, UI WORK/functions/api/agent.js, UI WORK/public/turnstile.html, UI WORK/.env.example, android/app/src/main/AndroidManifest.xml, android/app/src/main/java/ai/mirai/app/MainActivity.java, android/app/build.gradle, .github/workflows/*.yml, playwright.config.js, tests/mirai.spec.js
- Files matching these patterns are excluded: engineering/MIRAI_CONTEXT.md, .env, .env.*, **/.env, **/.env.*, secrets_backup.zip, **/*.db, **/node_modules/**, **/venv/**, **/dist/**, **/build/**, playwright-report/**, test-results/**
- Files matching patterns in .gitignore are excluded
- Files matching default ignore patterns are excluded
- Content has been compressed - code blocks are separated by ⋮---- delimiter
- Files are sorted by Git change count (files with more changes are at the bottom)

# Directory Structure
````
.codex/
  instructions.md
.github/
  workflows/
    build-mirai-apk.yml
    build-windows-exe.yml
    playwright.yml
android/
  app/
    src/
      main/
        java/
          ai/
            mirai/
              app/
                MainActivity.java
        AndroidManifest.xml
    build.gradle
BACKEND/
  Dockerfile
  mirai_intelligence.py
  mirai_memory.py
  mirai_nim.py
  mirai_token_optimizer.py
  mirai_tts.py
  requirements.txt
  server.py
  test_mirai_engine.py
docs/
  API_REFERENCE.md
  ARCHITECTURE.md
  CHANGELOG.md
  DEPLOYMENT_GUIDE.md
  ENGINEERING_DECISIONS.md
  ENGINEERING_TOOLS.md
  FEATURE_INVENTORY.md
  PERFORMANCE_REPORT.md
  PROJECT_MAP.md
  SECURITY_AUDIT.md
  TEST_RESULTS.md
engineering/
  KNOWN_ISSUES.md
  NEXT_ACTIONS.md
  SECURITY_FINDINGS.md
  SESSION_SUMMARY.md
  TASK_STATE.md
tests/
  mirai.spec.js
UI WORK/
  functions/
    api/
      agent.js
  public/
    turnstile.html
  src/
    components/
      OrbPersonaController.jsx
      TransformingHexOrb.jsx
    services/
      miraiCloudAgent.js
      miraiPermissions.js
      miraiPersonas.js
      miraiTurnstile.js
      miraiVoice.js
    App.jsx
    index.css
AGENT_HANDOFF.md
AGENTS.md
playwright.config.js
````

# Files

## File: .codex/instructions.md
````markdown
# MIRAI Continuation Instructions

1. Read `AGENTS.md` and `AGENT_HANDOFF.md` before edits.
2. Preserve the five personas, `TransformingHexOrb`, obsidian-glass layout, permission prompts, safe-area CSS, and desktop/mobile breakpoints. The pasted MIRAI 2.0 directive's persona-removal request conflicts with the explicit non-negotiable product rule.
3. Keep NVIDIA credentials server-side. Never add a client API-key field, client key header, or key to an APK/bundle/log.
4. Treat network results, retrieved pages, files, and model tool arguments as untrusted. Gate tools with backend permissions, schema/size limits, timeouts, duplicate detection, and confirmation for device actions.
5. FastAPI is loopback-only by default. `MIRAI_API_TOKEN` allows remote clients with a shared bearer token, but does not provide user identity, tenant isolation, or durable rate limiting. Do not expose the server or Docker image publicly until those controls are designed and verified. CORS and Turnstile do not provide authentication.
6. Do not claim live NVIDIA, Android hardware, or deployment behavior without evidence. Record blockers in `engineering/TASK_STATE.md` and results in `docs/TEST_RESULTS.md`.
7. This bundle has no `.git` metadata. Do not invent a branch, remote, baseline commit, or successful GitHub sync.

Current source documentation is in `docs/` and resumable status is in `engineering/`.
````

## File: .github/workflows/build-mirai-apk.yml
````yaml
name: Build MIRAI Android 5+ APK

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  build-apk:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v5

      - uses: actions/setup-node@v5
        with:
          node-version: '20'

      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'

      - name: Build MIRAI Web Bundle
        working-directory: UI WORK
        run: |
          npm ci || npm install
          npm run build -- --base ./

      - name: Stage web assets into Android project
        run: |
          rm -rf android/app/src/main/assets/public
          mkdir -p android/app/src/main/assets
          cp -r "UI WORK/dist" android/app/src/main/assets/public

      - uses: gradle/actions/setup-gradle@v3
        with:
          gradle-version: '8.7'

      - name: Build Debug APK (minSdk 21)
        working-directory: android
        run: |
          set +e
          gradle assembleDebug --no-daemon --stacktrace > "$RUNNER_TEMP/gradle.log" 2>&1
          status=$?
          if [ $status -ne 0 ]; then
            tail -n 60 "$RUNNER_TEMP/gradle.log" | sed -e 's/%/%25/g' -e 's/\r/%0D/g' | awk '{printf "%s%%0A", $0}' > "$RUNNER_TEMP/err.txt"
            echo "::error title=GradleFailure::$(cat "$RUNNER_TEMP/err.txt" | head -c 6000)"
            exit $status
          fi
          tail -n 20 "$RUNNER_TEMP/gradle.log"

      - name: Upload MIRAI Android 5+ APK
        uses: actions/upload-artifact@v4
        with:
          name: MIRAI-android5-debug-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk

      - name: Publish APK to GitHub Release (v2.0)
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          cp android/app/build/outputs/apk/debug/app-debug.apk MIRAI-android5-debug.apk
          if gh release view v2.0 >/dev/null 2>&1; then
            gh release upload v2.0 MIRAI-android5-debug.apk --clobber
          else
            gh release create v2.0 MIRAI-android5-debug.apk --title "MIRAI v2.0 (Android 5+ APK)" --notes "Responsive all-screen UI, new MIRAI orb icon, and proactive Mic/Location/Notification/Device permissions." --latest
          fi
````

## File: .github/workflows/build-windows-exe.yml
````yaml
name: Build MIRAI Windows EXE

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  build-windows-exe:
    runs-on: windows-latest
    timeout-minutes: 25
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v5

      - uses: actions/setup-node@v5
        with:
          node-version: '20'

      - uses: actions/setup-python@v5
        with:
          python-version: '3.12'

      - name: Build MIRAI Web UI
        working-directory: UI WORK
        run: |
          npm ci || npm install
          npm run build

      - name: Install Python Dependencies & PyInstaller
        working-directory: BACKEND
        run: |
          python -m pip install --upgrade pip
          pip install -r requirements.txt pyinstaller

      - name: Package MIRAI-Windows.exe
        run: |
          pyinstaller `
            --noconfirm `
            --onefile `
            --name MIRAI-Windows `
            --paths BACKEND `
            --add-data "UI WORK\dist;ui_dist" `
            --add-data "BACKEND\prompts;prompts" `
            --hidden-import uvicorn.logging `
            --hidden-import uvicorn.loops.auto `
            --hidden-import uvicorn.protocols.http.auto `
            --hidden-import uvicorn.protocols.websockets.auto `
            --hidden-import uvicorn.lifespan.on `
            BACKEND\mirai_desktop.py

      - name: Upload MIRAI Windows EXE Artifact
        uses: actions/upload-artifact@v4
        with:
          name: MIRAI-Windows-exe
          path: dist/MIRAI-Windows.exe

      - name: Publish MIRAI-Windows.exe to GitHub Release (latest)
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          Copy-Item "dist\MIRAI-Windows.exe" "MIRAI-Windows.exe" -Force
          gh release view v1.0-latest 2>$null
          if ($LASTEXITCODE -eq 0) {
            gh release upload v1.0-latest MIRAI-Windows.exe --clobber
          } else {
            gh release create v1.0-latest MIRAI-Windows.exe --title "MIRAI Desktop & Android Releases (Latest)" --notes "Automated Windows EXE and Android 5+ APK builds from main." --latest
          }
````

## File: .github/workflows/playwright.yml
````yaml
name: Playwright Browser Harness

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
  workflow_dispatch:

jobs:
  test:
    name: Browser harness (${{ matrix.browser }})
    runs-on: ubuntu-latest
    timeout-minutes: 30
    strategy:
      fail-fast: false
      matrix:
        browser: [chromium, firefox, webkit]
    steps:
      - uses: actions/checkout@v5

      - uses: actions/setup-node@v5
        with:
          node-version: 20

      - name: Install harness
        run: npm install

      - name: Install UI deps
        working-directory: "UI WORK"
        run: npm install

      - name: Install ${{ matrix.browser }}
        run: npx playwright install --with-deps ${{ matrix.browser }}

      - name: Run harness
        run: |
          set +e
          npx playwright test --project=${{ matrix.browser }} > "$RUNNER_TEMP/pw.log" 2>&1
          status=$?
          if [ $status -ne 0 ]; then
            tail -n 80 "$RUNNER_TEMP/pw.log" | sed -e 's/%/%25/g' -e 's/\r/%0D/g' | awk '{printf "%s%%0A", $0}' > "$RUNNER_TEMP/err.txt"
            echo "::error title=PlaywrightFailure::$(cat "$RUNNER_TEMP/err.txt" | head -c 6000)"
            exit $status
          fi
          tail -n 10 "$RUNNER_TEMP/pw.log"

      - name: Upload report
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: playwright-report-${{ matrix.browser }}
          path: playwright-report/
          retention-days: 7
````

## File: android/app/src/main/java/ai/mirai/app/MainActivity.java
````java
package ai.mirai.app;
⋮----
import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
⋮----
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
⋮----
import org.json.JSONObject;
⋮----
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
⋮----
public class MainActivity extends Activity {
private static final int REQ_PERMS = 1001;
private static final String APP_ASSET_HOST = "appassets.androidplatform.net";
private final Handler mainHandler = new Handler(Looper.getMainLooper());
private WebView web;
private SpeechRecognizer speechRecognizer;
private boolean speechActive;
private final Runnable speechTimeout = () -> {
⋮----
private void dispatchVoiceState(String state, String message) {
⋮----
private void dispatchTranscript(String transcript) {
⋮----
private void startVoiceRecognitionOnUiThread() {
⋮----
@Override public void onReadyForSpeech(Bundle params) {
⋮----
@Override public void onBeginningOfSpeech() { }
@Override public void onRmsChanged(float rmsdB) { }
@Override public void onBufferReceived(byte[] buffer) { }
⋮----
@Override public void onEndOfSpeech() {
⋮----
@Override public void onError(int error) {
⋮----
@Override public void onResults(Bundle results) {
⋮----
@Override public void onPartialResults(Bundle partialResults) { }
@Override public void onEvent(int eventType, Bundle params) { }
⋮----
private void stopVoiceRecognitionOnUiThread() {
⋮----
private void releaseSpeechRecognizer() {
⋮----
private boolean isMiraiAppOrigin(Uri uri) {
⋮----
private void requestRuntimePermissions() {
⋮----
protected void onCreate(Bundle savedInstanceState) {
⋮----
public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
⋮----
// Keep navigation inside MIRAI if no external browser can handle the link.
⋮----
public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
⋮----
public void onPermissionRequest(final PermissionRequest request) {
⋮----
public void onGeolocationPermissionsShowPrompt(
⋮----
public void onBackPressed() {
⋮----
protected void onDestroy() {
````

## File: android/app/src/main/AndroidManifest.xml
````xml
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.RECORD_AUDIO" />
  <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
  <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
  <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

  <application
    android:label="MIRAI"
    android:icon="@mipmap/ic_launcher"
    android:hardwareAccelerated="true"
    android:theme="@android:style/Theme.DeviceDefault.NoActionBar">

    <activity
      android:name=".MainActivity"
      android:exported="true"
      android:configChanges="orientation|screenSize|keyboardHidden">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
    </activity>

  </application>
</manifest>
````

## File: android/app/build.gradle
````
plugins {
  id 'com.android.application'
}

android {
  namespace 'ai.mirai.app'
  compileSdk 34

  defaultConfig {
    applicationId 'ai.mirai.app'
    minSdk 21
    targetSdk 34
    versionCode 1
    versionName '1.0'
  }

  buildTypes {
    release {
      minifyEnabled false
    }
  }

  compileOptions {
    sourceCompatibility JavaVersion.VERSION_17
    targetCompatibility JavaVersion.VERSION_17
  }
}

dependencies {
  implementation 'androidx.webkit:webkit:1.8.0'
}
````

## File: BACKEND/Dockerfile
````dockerfile
FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt

COPY server.py mirai_intelligence.py mirai_nim.py mirai_memory.py mirai_token_optimizer.py mirai_tts.py ./
COPY prompts/ ./prompts/

RUN useradd --system --uid 10001 --create-home mirai \
    && chown -R mirai:mirai /app
USER mirai

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.getenv('PORT', '8000') + '/health', timeout=2)"

CMD ["sh", "-c", "uvicorn server:app --host 0.0.0.0 --port ${PORT:-8000}"]
````

## File: BACKEND/mirai_intelligence.py
````python
"""MIRAI Dual-Mode Intelligence & MoA Agentic Harness.

Unifies ChatGPT Astra conversational simplicity and Claude Fable multi-turn
agentic execution behind one NVIDIA NIM API (NvidiaNimGateway), backed by
persistent SQLite memory, concurrent tool calling, sandboxed verification
checks, consent gating, and an adversarial critic pass.
"""
⋮----
PROJECT_ROOT = Path(__file__).resolve().parent.parent
CONFIRMATION_TTL_SECONDS = 300
MAX_FABLE_TURNS = 8
MAX_ASTRA_TURNS = 3
MAX_AGENT_TOOL_CALLS = 16
⋮----
SAFE_URLS: dict[str, str] = {
⋮----
SAFE_APPS: dict[str, list[str]] = {
⋮----
_VOLUME_VK_MAP: dict[str, int] = {
⋮----
_SAFE_OPS = {
⋮----
_SKIP_DIRS = {"node_modules", "venv", ".git", "__pycache__", "dist"}
⋮----
MIRAI_IDENTITY_CORE = (
⋮----
MIRAI_ASTRA_DIRECTIVE = (
⋮----
MIRAI_FABLE_DIRECTIVE = (
⋮----
BRAIN_STYLE_HINTS: dict[str, str] = {
⋮----
PERSONA_DIRECTIVES: dict[str, str] = {
⋮----
_STOPWORDS = {
⋮----
def discover_installed_skills() -> list[dict[str, str]]
⋮----
"""Index installed local skills so MIRAI shares repo knowledge."""
roots = [
skills: list[dict[str, str]] = []
seen: set[str] = set()
⋮----
skill_md = child / "SKILL.md"
⋮----
desc = ""
⋮----
head = skill_md.read_text(encoding="utf-8", errors="ignore")[:1400]
m = re.search(r"description:\s*[\"']?(.+?)(?:[\"']?\r?\n)", head)
⋮----
desc = m.group(1).strip()
⋮----
INSTALLED_SKILLS_CATALOG = discover_installed_skills()
⋮----
_GREETING_SET = {
⋮----
_DIAGNOSTIC_KEYWORDS = (
⋮----
_HEAVY_KEYWORDS = (
⋮----
_WORKSPACE_KEYWORDS = (
⋮----
MIRAI_TOOL_SCHEMAS: list[dict[str, Any]] = [
⋮----
"""Assemble the canonical MIRAI prompt for the selected cognitive mode and persona."""
p_key = persona if persona in PERSONA_DIRECTIVES else "casual"
parts = [
⋮----
top_names = ", ".join(s["name"] for s in INSTALLED_SKILLS_CATALOG[:24])
⋮----
cleaned = [str(m).strip() for m in project_memory[-8:] if str(m).strip()]
⋮----
mem_lines = [f"- {m['key']}: {m['content']}" for m in recalled_memories[:6]]
⋮----
"""Strip frontend context wrappers so routing evaluates the real user query."""
text = str(raw_text or "").strip()
extracted_name = user_name.strip()
extracted_memory = list(project_memory or [])
extracted_history = list(history or [])
extracted_persona = (persona or "casual").strip().lower()
attach_context = ""
⋮----
id_match = re.match(r"^\[Identity:[^\]]*\]\s*", text, flags=re.S)
⋮----
block = id_match.group(0)
⋮----
nm = re.search(r"The user's name is ([^;\n\]]+)", block)
⋮----
extracted_name = nm.group(1).strip()
pm = re.search(r"Persona Mode:\s*([a-z]+)", block, flags=re.I)
⋮----
extracted_persona = pm.group(1).lower()
text = text[id_match.end():].lstrip()
⋮----
p_tag = re.match(r"^\[Persona:\s*([a-z]+)\]\s*", text, flags=re.I)
⋮----
extracted_persona = p_tag.group(1).lower()
text = text[p_tag.end():].lstrip()
⋮----
mem_match = re.match(r"^\[Project\s+[^\]]+?shared memory:\s*([^\]]+)\]\s*", text, flags=re.S)
⋮----
extracted_memory = [s.strip() for s in mem_match.group(1).split(",") if s.strip()]
text = text[mem_match.end():].lstrip()
⋮----
hist_match = re.match(r"^\[Recent conversation context:\s*(.*?)\]\s*", text, flags=re.S)
⋮----
role = "assistant" if speaker.strip().lower() == "mirai" else "user"
⋮----
text = text[hist_match.end():].lstrip()
⋮----
web_match = re.match(r"^\[Live web headlines already fetched:\s*(.*?)\]\s*", text, flags=re.S)
prefetched_web = ""
⋮----
prefetched_web = web_match.group(1).strip()
text = text[web_match.end():].lstrip()
⋮----
att_idx = text.find("[Attached files:")
⋮----
attach_context = text[att_idx:].strip()
text = text[:att_idx].strip()
⋮----
def detect_device_action(prompt: str) -> Optional[dict[str, str]]
⋮----
"""Detect allowlisted local Windows device control intents."""
low = prompt.lower().strip()
⋮----
def is_greeting(text: str) -> bool
⋮----
low = re.sub(r"[^\w\s]", "", text.lower()).strip()
⋮----
def is_diagnostics_query(text: str) -> bool
⋮----
low = text.lower()
⋮----
"""Route normal conversation to Astra simplicity and complex work to Fable."""
clean = prompt.strip()
low = clean.lower()
words = re.findall(r"\S+", clean)
reasons: list[str] = []
⋮----
device_action = detect_device_action(clean)
⋮----
has_math = bool(
has_weather = bool(re.search(r"\bweather(?:\s+in|\s+at|\s+for)?\s+[a-zA-Z]", low))
has_url = bool(re.search(r"https?://[^\s<>\"']+", clean))
wants_diag = is_diagnostics_query(clean)
wants_workspace = any(k in low for k in _WORKSPACE_KEYWORDS) and any(
wants_news = bool(
has_heavy_kw = any(k in low for k in _HEAVY_KEYWORDS)
multi_part = (
⋮----
is_heavy = bool(
⋮----
mode = "astra"
⋮----
mode = "fable"
⋮----
mode = "fable" if is_heavy else "astra"
⋮----
intent = "diagnostics"
⋮----
intent = "math"
⋮----
intent = "weather"
⋮----
intent = "workspace_inspect"
⋮----
intent = "research"
⋮----
intent = "heavy_execution"
⋮----
intent = "general_chat"
⋮----
effort = "low"
⋮----
effort = "xhigh" if (brain == "ultra" or has_attachments or (has_heavy_kw and multi_part)) else "high"
⋮----
plan: list[str] = []
⋮----
def get_system_telemetry(nonblocking: bool = False) -> dict[str, Any]
⋮----
cpu = psutil.cpu_percent(interval=None if nonblocking else 0.05)
mem = psutil.virtual_memory()
disk = psutil.disk_usage("/")
⋮----
def strip_html(raw: str) -> str
⋮----
clean = re.sub(r"<[^>]+>", " ", raw or "")
⋮----
def safe_calculate(expr: str) -> Optional[str]
⋮----
"""Safely evaluate basic arithmetic via AST with bounded exponents."""
cleaned = expr.strip().replace("^", "**")
⋮----
tree = ast.parse(cleaned, mode="eval")
⋮----
def _eval(node: ast.AST) -> float | int
⋮----
left = _eval(node.left)
right = _eval(node.right)
⋮----
val = _eval(tree)
⋮----
val = int(val)
⋮----
def is_public_url(url: str) -> bool
⋮----
"""Validate http/https URL and block private/loopback SSRF targets."""
⋮----
parsed = urllib.parse.urlparse(url)
⋮----
infos = socket.getaddrinfo(parsed.hostname, None)
⋮----
ip = ipaddress.ip_address(info[4][0])
⋮----
def _resolve_safe_workspace_path(rel_path: str) -> Optional[Path]
⋮----
"""Resolve a path strictly inside PROJECT_ROOT while blocking secret files."""
⋮----
candidate = (PROJECT_ROOT / rel_path).resolve()
⋮----
def workspace_list_files(subdir: str = "", limit: int = 40) -> dict[str, Any]
⋮----
target = (PROJECT_ROOT / subdir).resolve() if subdir else PROJECT_ROOT
⋮----
bounded = max(1, min(int(limit or 40), 60))
files: list[str] = []
⋮----
def workspace_read_file(path: str, start_line: int = 1, end_line: int = 120) -> dict[str, Any]
⋮----
target = _resolve_safe_workspace_path(path)
⋮----
s = max(1, int(start_line or 1))
e = max(s, min(s + 149, int(end_line or s + 119)))
lines = target.read_text(encoding="utf-8", errors="ignore").splitlines()
selected = lines[s - 1 : e]
numbered = "\n".join(f"{idx}: {line}" for idx, line in enumerate(selected, start=s))
⋮----
def workspace_grep(pattern: str, subdir: str = "") -> dict[str, Any]
⋮----
matches: list[str] = []
⋮----
rx = re.compile(pattern, re.I)
⋮----
rx = re.compile(re.escape(pattern), re.I)
⋮----
rel = str(p.relative_to(PROJECT_ROOT)).replace("\\", "/")
⋮----
def run_sandboxed_check(check_type: str, path: str) -> dict[str, Any]
⋮----
node_bin = shutil.which("node")
⋮----
proc = subprocess.run([node_bin, "--check", str(target)], capture_output=True, text=True, timeout=8)
⋮----
def safe_workspace_inspect(query: str) -> dict[str, Any]
⋮----
listed = workspace_list_files("", limit=36)
backend_py = PROJECT_ROOT / "BACKEND" / "server.py"
endpoints: list[str] = []
⋮----
src_text = backend_py.read_text(encoding="utf-8", errors="ignore")
endpoints = re.findall(r'@app\.(?:get|post|websocket)\("([^"]+)"\)', src_text)
⋮----
def run_security_audit(subdir: str = "") -> dict[str, Any]
⋮----
"""Read-only bug-hunter & Infisical hygiene audit across workspace code."""
base = _resolve_safe_workspace_path(subdir) if subdir else PROJECT_ROOT
⋮----
patterns = [
findings: list[str] = []
scanned = 0
⋮----
is_test_file = item.name.startswith("test_") or ".test." in item.name
⋮----
text = item.read_text(encoding="utf-8", errors="ignore")
rel = str(item.relative_to(PROJECT_ROOT)).replace("\\", "/")
⋮----
def execute_allowlisted_device_action(action: str, target: str = "") -> dict[str, Any]
⋮----
"""Shared allowlisted device executor used by both /api/device and /confirm."""
act = action.lower().strip()
tgt = target.lower().strip()
⋮----
tel = get_system_telemetry()
batt = psutil.sensors_battery()
batt_str = f", battery at {round(batt.percent)}%" if batt else ""
⋮----
vk = _VOLUME_VK_MAP[act]
⋮----
taps = 3 if "volume_" in act and act != "volume_mute" else 1
⋮----
async def search_live_news(query: str, limit: int = 5) -> list[dict[str, Any]]
⋮----
encoded = urllib.parse.quote(query)
url = f"https://news.google.com/rss/search?q={encoded}&hl=en-IN&gl=IN&ceid=IN:en"
items: list[dict[str, Any]] = []
⋮----
res = await client.get(url, headers={"User-Agent": "Mozilla/5.0"})
⋮----
root = ET.fromstring(res.content.decode("utf-8", errors="replace"))
⋮----
raw_title = item.findtext("title") or "Untitled Update"
link = item.findtext("link") or ""
pub_date = item.findtext("pubDate") or ""
source_el = item.find("source")
source_name = source_el.text if source_el is not None and source_el.text else "Web Source"
desc = strip_html(item.findtext("description") or "")
title = raw_title.rsplit(" - ", 1)[0].strip() if " - " in raw_title else raw_title
short_date = pub_date[:16] if pub_date else datetime.now().strftime("%b %d, %Y")
summary = (
⋮----
def _extract_keywords(query: str) -> list[str]
⋮----
words = [w.lower() for w in re.findall(r"[a-zA-Z0-9]{3,}", query or "")]
⋮----
def is_encyclopedic_query(query: str) -> bool
⋮----
low = (query or "").lower().strip()
⋮----
async def search_hacker_news(query: str, limit: int = 4) -> list[dict[str, Any]]
⋮----
url = "https://hn.algolia.com/api/v1/search"
kws = _extract_keywords(query)
⋮----
res = await client.get(url, params={"query": query, "hitsPerPage": limit * 2})
⋮----
hits = res.json().get("hits") or []
out: list[dict[str, Any]] = []
⋮----
title = str(h.get("title") or "")
link = str(h.get("url") or "")
⋮----
async def search_wikipedia(query: str) -> Optional[dict[str, str]]
⋮----
clean_q = re.sub(r"^(what is|what are|who is|who was|tell me about|explain|define|history of)\s+", "", query.strip(), flags=re.I)
⋮----
kws = _extract_keywords(clean_q)
⋮----
s_res = await client.get(
title_slug = clean_q.replace(" ", "_")
⋮----
hits = s_res.json().get("query", {}).get("search") or []
⋮----
title_slug = hits[0]["title"].replace(" ", "_")
res = await client.get(
⋮----
data = res.json()
title = data.get("title", clean_q)
extract = data.get("extract", "")
⋮----
haystack = f"{title} {extract[:240]}".lower()
⋮----
async def fetch_weather(location: str) -> Optional[dict[str, Any]]
⋮----
loc = location.strip()
⋮----
g = await client.get(
⋮----
results = g.json().get("results") or []
⋮----
place = results[0]
w = await client.get(
⋮----
cur = w.json().get("current") or {}
⋮----
async def fetch_public_url_excerpt(url: str) -> Optional[str]
⋮----
page = await client.get(url, headers={"User-Agent": "MiraiAgent/1.0"})
⋮----
snippet = strip_html(page.text[:15000])[:1400]
⋮----
async def run_with_stall_guard(coro: Awaitable[Any], timeout_s: float = 8.5, default: Any = None) -> Any
⋮----
def refine_search_query(prompt: str) -> str
⋮----
stop = {
tokens = [t for t in re.findall(r"[a-zA-Z0-9.-]+", prompt) if t.lower() not in stop]
⋮----
DEFAULT_PERMISSIONS: dict[str, bool] = {
⋮----
class MiraiStateStore
⋮----
"""Thread-safe state for brain selection, kill switch, consent tokens, permissions, memory, and NIM gateway."""
⋮----
def __init__(self, memory: Optional[MiraiMemoryStore] = None, nim: Optional[NvidiaNimGateway] = None) -> None
⋮----
def get_permissions(self) -> dict[str, bool]
⋮----
def update_permissions(self, updates: dict[str, Any]) -> dict[str, bool]
⋮----
def issue_confirmation(self, tool: str, args: dict[str, Any]) -> dict[str, Any]
⋮----
now = time.time()
expired = [k for k, v in self._pending.items() if now - v["created_at"] > CONFIRMATION_TTL_SECONDS]
⋮----
token = secrets.token_urlsafe(32)
⋮----
def resolve_confirmation(self, token: str, approve: bool) -> dict[str, Any]
⋮----
record = self._pending.pop(token, None)
⋮----
res = execute_allowlisted_device_action(
⋮----
"""Execute one NIM tool call safely, returning JSON-serializable observations."""
⋮----
args = json.loads(raw_args) if isinstance(raw_args, str) and raw_args.strip() else (raw_args or {})
⋮----
required_permission = {
⋮----
val = safe_calculate(str(args.get("expression", "")))
⋮----
rows = state.memory.recall_memory(args.get("query", ""), args.get("scope"))
⋮----
q = str(args.get("query", "")).lower().strip()
matches = [
⋮----
w = await run_with_stall_guard(fetch_weather(args.get("city", "")), 6.5)
⋮----
excerpt = await run_with_stall_guard(fetch_public_url_excerpt(args.get("url", "")), 6.5)
⋮----
wiki = await run_with_stall_guard(search_wikipedia(args.get("topic", "")), 6.5)
⋮----
q = str(args.get("query", "")).strip()
⋮----
combined = [*(news or []), *(hn or [])]
⋮----
def _compact_tool_history(messages: list[dict[str, Any]]) -> list[dict[str, Any]]
⋮----
"""Compact stale tool messages when a multi-turn loop grows long."""
⋮----
compacted: list[dict[str, Any]] = []
cutoff = len(messages) - 6
⋮----
content = str(msg.get("content") or "")
⋮----
"""True multi-turn ReAct tool-calling loop over NVIDIA NIM."""
messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}]
⋮----
r = "assistant" if m.get("role") in {"assistant", "ultron"} else "user"
txt = str(m.get("text") or m.get("body") or "").strip()[:500]
⋮----
user_content = f"{user_prompt}\n\n{attach_ctx}".strip() if attach_ctx else user_prompt
⋮----
collected_items: list[dict[str, Any]] = []
evidence_notes: list[str] = []
seen_tool_calls: set[tuple[str, str]] = set()
tool_call_count = 0
used_model = ""
final_text = ""
⋮----
messages = _compact_tool_history(messages)
res = await state.nim.chat_completion(
⋮----
used_model = res.get("model") or used_model
tool_calls = res.get("tool_calls") or []
⋮----
tool_calls = []
content = res.get("content") or ""
⋮----
final_text = content
⋮----
remaining_calls = MAX_AGENT_TOOL_CALLS - tool_call_count
⋮----
final_text = "I reached the safe tool-call limit before finishing. Please narrow the task and try again."
⋮----
tool_limit_hit = len(tool_calls) > remaining_calls
tool_calls = tool_calls[:remaining_calls]
⋮----
# Execute all tool calls emitted in this turn concurrently
async def _exec_one(tc: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]
⋮----
fn = tc.get("function") or {}
⋮----
t_name = fn.get("name", "")
t_args = fn.get("arguments", "{}")
⋮----
decoded_args = json.loads(t_args) if isinstance(t_args, str) else t_args
canonical_args = json.dumps(decoded_args, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
⋮----
canonical_args = str(t_args)
signature = (str(t_name), canonical_args)
⋮----
out = await _dispatch_nim_tool(t_name, t_args, state, collected_items)
⋮----
batch_results = await asyncio.gather(*(_exec_one(tc) for tc in tool_calls))
⋮----
fn_payload = tc.get("function") if isinstance(tc, dict) else None
fn_name = fn_payload.get("name", "tool") if isinstance(fn_payload, dict) else "tool"
⋮----
serialized = json.dumps(out, ensure_ascii=False)[:3000]
⋮----
final_res = await state.nim.chat_completion(
final_text = (final_res or {}).get("content") or "I reached the safe tool-call limit before finishing. Please narrow the task and try again."
used_model = (final_res or {}).get("model") or used_model
⋮----
# Exhausted max_turns after tool calls: synthesize final answer cleanly
⋮----
final_text = final_res["content"]
used_model = final_res.get("model") or used_model
⋮----
"""MoA Adversarial Critic pass: catches unverified claims or tool/hint leakage."""
⋮----
critic_prompt = (
obs = "\n".join(evidence_notes[-8:]) if evidence_notes else "No external tool outputs."
⋮----
out = res["content"].strip()
⋮----
revised = out[len("VERDICT: REVISE") :].strip(" :\n")
⋮----
def _select_nim_role(mode: str, brain: str) -> str
⋮----
def _build_persona_greeting(persona: str, user_name: str) -> str
⋮----
name = f" {user_name}" if user_name else ""
⋮----
def _build_persona_day_plan(persona: str, user_name: str) -> str
⋮----
who = user_name or "there"
hour = datetime.now().hour
period = "Morning" if hour < 12 else "Afternoon" if hour < 17 else "Evening"
⋮----
"""Clean, natural MIRAI prose when offline/unkeyed — zero tool names or irrelevant junk."""
⋮----
low = clean_prompt.lower()
⋮----
greeting = f" {user_name}" if user_name else ""
⋮----
"""Execute MIRAI's dual-mode Astra + Fable NVIDIA NIM MoA harness."""
parsed = parse_structured_message(
clean_prompt = parsed["prompt"]
u_name = parsed["user_name"]
active_persona = parsed.get("persona", "casual")
p_mem = parsed["project_memory"]
hist = parsed["history"]
attach_ctx = parsed["attach_context"]
prefetched_web = parsed["prefetched_web"]
brain = brain_override or state.active_brain
⋮----
async def notify(phase: str, msg: str) -> None
⋮----
route = classify_task_mode(
mode = route["mode"]
effort = route["effort"]
greeting_name = f" {u_name}" if u_name else ""
name_prefix = f"{u_name}, " if u_name else ""
⋮----
# Persist user turn in SQLite memory
⋮----
# 1. Astra instant greeting
⋮----
body = _build_persona_greeting(active_persona, u_name)
⋮----
# 2. Global Kill Switch
⋮----
body = f"{name_prefix}actions and live lookups are currently paused."
⋮----
# 3. Consent Gate for allowlisted Windows device actions
⋮----
pending = state.issue_confirmation("device_control", route["device_action"])
act_label = route["device_action"]["action"].replace("_", " ")
tgt_label = f" {route['device_action']['target']}" if route["device_action"].get("target") else ""
⋮----
# 4. Direct Astra Diagnostics
⋮----
body = f"{name_prefix}system telemetry is disabled. Enable its permission to view device diagnostics."
⋮----
body = (
⋮----
steps: list[dict[str, str]] = []
recalled = state.memory.recall_memory(clean_prompt, limit=6)
api_key = (default_api_key or get_nim_api_key()).strip()
⋮----
# 5. Unified NVIDIA NIM Multi-Turn MoA Loop when NIM key is configured
⋮----
role = _select_nim_role(mode, brain)
sys_prompt = build_mirai_system_prompt(
⋮----
nim_run = await _run_nim_agent_loop(
⋮----
final_text = nim_run.get("text") or ""
revised = False
⋮----
items = nim_run.get("items") or []
⋮----
# 6. Deterministic Parallel Grounded Pipeline (runs cleanly with zero NIM key)
evidence_lines: list[str] = []
⋮----
retries = 0
⋮----
math_match = re.search(
⋮----
ans = safe_calculate(math_match.group(1))
⋮----
ws = safe_workspace_inspect(clean_prompt)
⋮----
low_clean = clean_prompt.lower()
⋮----
audit = run_security_audit() if state.permissions.get("workspace_read", False) else {"ok": False}
⋮----
findings_txt = (
⋮----
sample_sk = ", ".join(f"`{s['name']}`" for s in INSTALLED_SKILLS_CATALOG[:16])
⋮----
is_planning = any(k in low_clean for k in ("plan my day", "plan the day", "daily plan", "my schedule", "routine"))
⋮----
async_tasks: list[tuple[str, Awaitable[Any]]] = []
⋮----
w_match = re.search(r"weather(?:\s+in|\s+at|\s+for)?\s+([a-zA-Z\s,.-]{2,40})", clean_prompt, re.I)
⋮----
city = re.sub(r"\b(today|now|right now|please)\b", "", w_match.group(1), flags=re.I).strip(" ?.,")
⋮----
url_match = re.search(r"https?://[^\s<>\"']+", clean_prompt)
⋮----
wants_news = bool(re.search(r"\b(news|latest|headline|headlines|update|updates|article|articles|trending|today)\b", clean_prompt, re.I)) and not is_planning
wants_encyclopedic = is_encyclopedic_query(clean_prompt)
⋮----
result_map: dict[str, Any] = {}
⋮----
results = await asyncio.gather(*(task for _, task in async_tasks))
result_map = {name: val for (name, _), val in zip(async_tasks, results)}
⋮----
w = result_map["weather"]
⋮----
news_items = result_map.get("news") or []
hn_items = result_map.get("hn") or []
wiki = result_map.get("wiki")
⋮----
news_items = []
⋮----
hn_items = []
⋮----
base_idx = len(items)
⋮----
body_text = f"Here's what I found for you{greeting_name}:"
⋮----
body_text = _build_offline_clean_reply(clean_prompt, u_name, mode, evidence_lines, persona=active_persona)
⋮----
verification = {
````

## File: BACKEND/mirai_memory.py
````python
"""Persistent SQLite memory store for MIRAI across sessions and tasks."""
⋮----
DEFAULT_DB_PATH = Path(__file__).resolve().parent / "mirai_memory.db"
⋮----
class MiraiMemoryStore
⋮----
"""Thread-safe lightweight SQLite memory for facts, preferences, and turns."""
⋮----
def __init__(self, db_path: Optional[Path | str] = None) -> None
⋮----
env_path = os.getenv("MIRAI_MEMORY_DB", "").strip()
⋮----
@contextmanager
    def _session(self) -> Iterator[sqlite3.Connection]
⋮----
conn = sqlite3.connect(str(self.db_path), timeout=10.0)
⋮----
def _init_schema(self) -> None
⋮----
def store_memory(self, key: str, content: str, scope: str = "global") -> dict[str, Any]
⋮----
clean_scope = (scope or "global").strip()[:64]
clean_key = key.strip()[:128]
clean_content = content.strip()[:2000]
⋮----
now = datetime.now().isoformat(timespec="seconds")
⋮----
q = (query or "").strip().lower()
tokens = [t for t in q.split() if len(t) >= 2]
⋮----
rows = conn.execute(
⋮----
scored: list[tuple[int, dict[str, str]]] = []
⋮----
hay = f"{row['key']} {row['content']} {row['scope']}".lower()
score = sum(2 if tok in row["key"].lower() else 1 for tok in tokens if tok in hay) if tokens else 1
⋮----
def append_turn(self, thread_id: str, role: str, content: str, mode: str = "astra") -> None
⋮----
clean = (content or "").strip()
⋮----
def count_memories(self) -> int
⋮----
row = conn.execute("SELECT COUNT(*) AS cnt FROM memories").fetchone()
````

## File: BACKEND/mirai_nim.py
````python
"""Unified Single-API NVIDIA NIM Gateway.

Routes every MIRAI cognitive role (Astra fast chat, Fable planner/executor,
Ultra deep reasoning, Nano quick classification, and Adversarial Critic) through
one OpenAI-compatible NVIDIA NIM endpoint (https://integrate.api.nvidia.com/v1).
"""
⋮----
DEFAULT_NIM_BASE_URL = "https://integrate.api.nvidia.com/v1"
⋮----
def get_nim_base_url() -> str
⋮----
raw = os.getenv("NVIDIA_NIM_BASE_URL", DEFAULT_NIM_BASE_URL).strip().rstrip("/")
⋮----
def get_nim_api_key() -> str
⋮----
def get_role_model_chain(role: str) -> list[str]
⋮----
"""Return ordered NIM model candidates per specialist role, honoring env overrides."""
chains: dict[str, tuple[str, list[str]]] = {
⋮----
custom = os.getenv(env_key, "").strip()
ordered = [custom, *defaults] if custom else defaults
⋮----
def clean_model_output(text: str) -> str
⋮----
"""Strip internal <think> scratchpad tags so user output remains crisp."""
cleaned = re.sub(r"<think>[\s\S]*?</think>", "", text or "", flags=re.I)
⋮----
class NvidiaNimGateway
⋮----
"""Async OpenAI-compatible NVIDIA NIM client with automatic model fallback."""
⋮----
def __init__(self, base_url: Optional[str] = None) -> None
⋮----
async def list_models(self, api_key: str) -> list[str]
⋮----
res = await client.get(
⋮----
data = res.json().get("data") or []
⋮----
"""Execute a NIM chat completion, falling back across the role's NIM models."""
⋮----
candidates = get_role_model_chain(role)
cached = self._preferred_role_model.get(role)
⋮----
candidates = [cached, *[m for m in candidates if m != cached]]
⋮----
headers = {
⋮----
payload: dict[str, Any] = {
⋮----
res = await client.post(
⋮----
# Continue to the next documented model if this model rejects the request.
⋮----
data = res.json()
choice = (data.get("choices") or [{}])[0]
msg = choice.get("message") or {}
````

## File: BACKEND/mirai_token_optimizer.py
````python
"""MIRAI Token Optimization Engine.

Combines OpenAI `tiktoken` BPE token budgeting, `bm25s` sparse lexical chunk
selection, and deterministic whitespace/boilerplate pruning to cut LLM token
overhead before dispatching requests to NVIDIA NIM.
"""
⋮----
_ENCODING = tiktoken.get_encoding("cl100k_base")
⋮----
_ENCODING = None
⋮----
bm25s = None
⋮----
_STATS: dict[str, int] = {
⋮----
def count_tokens(text: str) -> int
⋮----
"""Count exact tokens using cl100k_base (falls back to 4-char heuristic)."""
⋮----
def compress_text(text: str) -> str
⋮----
"""Safely prune redundant horizontal spaces and excessive blank lines."""
⋮----
# Preserve fenced code blocks while normalizing prose around them
parts = re.split(r"(```[\s\S]*?```)", text)
out: list[str] = []
⋮----
cleaned = re.sub(r"[ \t]+", " ", part)
cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
cleaned = "\n".join(line.rstrip() for line in cleaned.splitlines())
⋮----
def select_relevant_chunks(query: str, chunks: list[str], top_k: int = 4) -> list[str]
⋮----
"""Use bm25s sparse retrieval to keep only the highest-signal context chunks."""
clean_chunks = [c.strip() for c in chunks if c and c.strip()]
⋮----
corpus_tokens = bm25s.tokenize(clean_chunks, stopwords="en", show_progress=False)
retriever = bm25s.BM25()
⋮----
query_tokens = bm25s.tokenize([query], stopwords="en", show_progress=False)
⋮----
"""Compress message contents and enforce a strict token budget."""
⋮----
before = sum(count_tokens(str(m.get("content") or "")) for m in messages)
⋮----
compressed: list[dict[str, Any]] = []
⋮----
copy = dict(msg)
⋮----
# Preserve system prompt (index 0) and latest message; trim oldest middle turns if over budget
def total_tok(items: list[dict[str, Any]]) -> int
⋮----
# Remove the oldest non-system turn
drop_idx = 1 if compressed[0].get("role") == "system" else 0
⋮----
after = total_tok(compressed)
saved = max(0, before - after)
⋮----
def get_token_stats() -> dict[str, Any]
````

## File: BACKEND/mirai_tts.py
````python
"""Expressive Neural TTS Engine for MIRAI via edge-tts."""
⋮----
DEFAULT_VOICE = os.getenv("MIRAI_TTS_VOICE", "en-US-AvaMultilingualNeural")
FALLBACK_VOICES = [DEFAULT_VOICE, "en-US-AriaNeural", "en-US-JennyNeural"]
_MAX_CACHE_ITEMS = 48
_AUDIO_CACHE: OrderedDict[str, bytes] = OrderedDict()
⋮----
def prepare_spoken_text(raw: str) -> str
⋮----
"""Normalize Markdown/code replies into natural conversational speech."""
text = str(raw or "")
text = re.sub(r"```[\s\S]*?```", " I have shared the code below. ", text)
text = re.sub(r"`([^`]+)`", r"\1", text)
text = re.sub(r"https?://([^\s/]+)[^\s]*", r"\1", text)
text = re.sub(r"^[#>\-*]+\s*", "", text, flags=re.M)
text = re.sub(r"[*_~]+", "", text)
text = re.sub(r"\s+", " ", text).strip()
⋮----
cutoff = text[:850].rfind(".")
text = text[: cutoff + 1] if cutoff > 200 else text[:850]
⋮----
"""Synthesize warm, expressive neural MP3 audio for MIRAI."""
spoken = prepare_spoken_text(text)
⋮----
chosen = (voice or DEFAULT_VOICE).strip()
cache_key = hashlib.sha256(f"{chosen}|{rate}|{pitch}|{spoken}".encode("utf-8")).hexdigest()
⋮----
voice_pool = list(dict.fromkeys([chosen, *FALLBACK_VOICES]))
⋮----
communicate = edge_tts.Communicate(
chunks: list[bytes] = []
⋮----
audio_bytes = b"".join(chunks)
````

## File: BACKEND/requirements.txt
````
fastapi>=0.115.0
uvicorn[standard]>=0.32.0
websockets>=13.0
python-dotenv>=1.0.1
psutil>=6.0.0
httpx>=0.27.0
edge-tts>=7.0.0
tiktoken>=0.8.0
bm25s>=0.2.0
````

## File: BACKEND/server.py
````python
MAX_REQUEST_BODY_BYTES = 256 * 1024
⋮----
class RequestBodyLimitMiddleware
⋮----
"""Buffer small requests and reject oversized bodies before JSON parsing."""
⋮----
def __init__(self, app, max_body_bytes: int = MAX_REQUEST_BODY_BYTES) -> None
⋮----
async def __call__(self, scope, receive, send) -> None
⋮----
content_length = next(
⋮----
chunks: list[bytes] = []
body_size = 0
⋮----
message = await receive()
⋮----
chunk = message.get("body", b"")
⋮----
body = b"".join(chunks)
replayed = False
⋮----
async def replay_body()
⋮----
replayed = True
⋮----
@staticmethod
    async def _reject(send, status: int = 413, detail: str = "Request body exceeds the 256 KiB limit.") -> None
⋮----
payload = json.dumps({"detail": detail}).encode("utf-8")
⋮----
class BackendAccessMiddleware
⋮----
"""Keep the API loopback-only unless a server-side bearer token is configured."""
⋮----
def __init__(self, app) -> None
⋮----
scope_type = scope.get("type")
⋮----
expected_token = os.getenv("MIRAI_API_TOKEN", "").strip()
client_host = (scope.get("client") or ("", 0))[0]
is_loopback = False
⋮----
is_loopback = ipaddress.ip_address(client_host).is_loopback
⋮----
headers = {key.lower(): value for key, value in scope.get("headers", [])}
auth_header = headers.get(b"authorization", b"").decode("latin-1").strip()
presented_token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
⋮----
protocols = headers.get(b"sec-websocket-protocol", b"").decode("latin-1").split(",")
presented_token = next(
authorized = bool(presented_token) and hmac.compare_digest(presented_token, expected_token)
⋮----
@staticmethod
    async def _deny(scope_type, send, status: int, detail: str) -> None
⋮----
app = FastAPI(title="MIRAI Cloud Core", version="4.0.0")
⋮----
_DEFAULT_ORIGINS = [
_EXTRA_ORIGINS = [
ALLOWED_ORIGINS = list(dict.fromkeys(_DEFAULT_ORIGINS + _EXTRA_ORIGINS))
⋮----
INFISICAL_ACTIVE = bool(os.getenv("INFISICAL_PROJECT_ID") or os.getenv("INFISICAL_TOKEN"))
NVIDIA_API_KEY = get_nim_api_key()
NIM_BASE_URL = get_nim_base_url()
⋮----
STATE = MiraiStateStore()
_VALID_BRAINS = {"normal", "ultra", "backup_free", "uncensored"}
⋮----
class DeviceActionRequest(BaseModel)
⋮----
action: str = Field(max_length=40)
target: str = Field(default="", max_length=120)
confirmation_token: str = Field(default="", max_length=64)
⋮----
class BrainSwitchRequest(BaseModel)
⋮----
brain: str
⋮----
class KillSwitchRequest(BaseModel)
⋮----
engaged: bool
⋮----
class PermissionsUpdateRequest(BaseModel)
⋮----
permissions: dict[str, bool] = Field(default_factory=dict)
grant_all: bool = False
⋮----
class ConfirmRequest(BaseModel)
⋮----
token: str
approve: bool = False
⋮----
class TtsRequest(BaseModel)
⋮----
text: str = Field(max_length=20_000)
voice: Optional[str] = Field(default=None, max_length=120)
persona: str = "casual"
rate: str = "+4%"
pitch: str = "+2Hz"
⋮----
class CloudAgentRequest(BaseModel)
⋮----
prompt: str = Field(default="", max_length=32_000)
message: str = Field(default="", max_length=32_000)
user_name: str = Field(default="", max_length=80)
project_memory: list[str] = Field(default_factory=list, max_length=50)
history: list[dict] = Field(default_factory=list, max_length=8)
brain: str = Field(default="", max_length=40)
⋮----
mode_override: str = ""
thread_id: str = Field(default="default", max_length=128)
⋮----
_PERSONA_TTS_PROSODY = {
⋮----
async def _handle_agent_request(req: CloudAgentRequest) -> dict
⋮----
raw_prompt = (req.prompt or req.message or "").strip()
⋮----
result = await run_mirai_intelligence(
⋮----
@app.get("/health")
def health()
⋮----
@app.get("/api/skills")
def list_skills()
⋮----
@app.get("/api/tokens")
def token_optimization_stats()
⋮----
key = get_nim_api_key()
live = await STATE.nim.list_models(key) if key else []
⋮----
@app.get("/api/prompt")
def get_active_prompt()
⋮----
@app.post("/tts")
async def synthesize_tts(req: TtsRequest)
⋮----
audio = await synthesize_speech_mp3(
⋮----
@app.post("/brain/switch")
def switch_brain(req: BrainSwitchRequest)
⋮----
brain = req.brain.strip().lower()
⋮----
@app.post("/kill-switch")
def toggle_kill_switch(req: KillSwitchRequest)
⋮----
@app.get("/api/permissions")
def get_permissions()
⋮----
@app.post("/api/permissions")
def update_permissions(req: PermissionsUpdateRequest)
⋮----
all_on = {k: True for k in STATE.get_permissions().keys()}
⋮----
@app.post("/confirm")
def confirm_action(req: ConfirmRequest)
⋮----
@app.post("/api/device")
async def device_control(req: DeviceActionRequest)
⋮----
@app.get("/api/search")
async def api_search(q: str = "", name: str = "")
⋮----
greeting_name = f" {name}" if name else ""
⋮----
tel = get_system_telemetry()
⋮----
items = await search_live_news(q, limit=5)
⋮----
wiki = await search_wikipedia(q)
⋮----
@app.websocket("/ws/ultron")
async def ultron_ws(websocket: WebSocket)
⋮----
origin = websocket.headers.get("origin")
⋮----
async def push_progress(phase: str, _status_text: str) -> None
⋮----
raw = await websocket.receive_text()
data = json.loads(raw)
prompt = data.get("prompt", "")
project_memory = data.get("projectMemory", [])
user_name = data.get("userName", "")
history = data.get("history", [])
mode_override = data.get("modeOverride", "")
````

## File: BACKEND/test_mirai_engine.py
````python
"""Comprehensive verification suite for MIRAI Dual-Mode NVIDIA NIM MoA Harness."""
⋮----
BACKEND_DIR = Path(__file__).resolve().parent
⋮----
from fastapi.testclient import TestClient  # noqa: E402
⋮----
import mirai_intelligence as mi  # noqa: E402
from mirai_memory import MiraiMemoryStore  # noqa: E402
from mirai_nim import clean_model_output, get_role_model_chain  # noqa: E402
from mirai_tts import prepare_spoken_text  # noqa: E402
import server  # noqa: E402
⋮----
class MiraiHarnessTests(unittest.TestCase)
⋮----
def setUp(self) -> None
⋮----
# Baseline tests opt in explicitly; production starts with permissions denied.
⋮----
def tearDown(self) -> None
⋮----
def test_single_api_nim_role_derivation_and_think_cleaning(self) -> None
⋮----
chain = get_role_model_chain(role)
⋮----
cleaned = clean_model_output("<think>internal chain of thought</think>\nFinal crisp reply.")
⋮----
def test_persistent_sqlite_memory_survives_reopen(self) -> None
⋮----
mem1 = MiraiMemoryStore(self._db_path)
res = mem1.store_memory("preferred_stack", "FastAPI + React + NVIDIA NIM", scope="project")
⋮----
mem2 = MiraiMemoryStore(self._db_path)
recalled = mem2.recall_memory("NVIDIA NIM stack")
⋮----
def test_workspace_security_and_real_sandbox_syntax_check(self) -> None
⋮----
blocked_traversal = mi.workspace_read_file("../../Windows/win.ini")
⋮----
blocked_env = mi.workspace_read_file("BACKEND/.env")
⋮----
py_check = mi.run_sandboxed_check("python_syntax", "BACKEND/server.py")
⋮----
grep_res = mi.workspace_grep("MiraiStateStore", "BACKEND")
⋮----
def test_multi_turn_nim_moa_tool_loop_and_adversarial_critic(self) -> None
⋮----
"""Prove multi-turn parallel tool execution, self-correction, and MoA critic repair."""
call_counter = {"n": 0}
⋮----
async def fake_nim_chat(*, api_key, role, messages, tools=None, **kwargs)
⋮----
# Simulate critic catching a hint/leakage and returning a clean repaired draft
⋮----
# Turn 1: emit parallel tool calls + one malformed JSON tool call to test self-correction
⋮----
# Turn 2: self-correct the malformed calculation and store memory
⋮----
# Turn 3: executor draft containing a hint that the critic should strip
⋮----
res = self.client.post(
⋮----
self.assertEqual(res["verification"]["retries"], 1)  # critic repaired draft
⋮----
recalled = server.STATE.memory.recall_memory("verified_server")
⋮----
def test_agent_route_ignores_client_supplied_nvidia_key(self) -> None
⋮----
fake_result = {"body": "Server-configured inference only.", "steps": []}
⋮----
response = self.client.post(
⋮----
def test_device_route_requires_confirmation_and_respects_permission(self) -> None
⋮----
direct = self.client.post("/api/device", json={"action": "open_app", "target": "notepad"}).json()
⋮----
token = server.STATE.issue_confirmation(
⋮----
denied = self.client.post("/confirm", json={"token": token, "approve": True}).json()
⋮----
def test_agent_request_limits_bound_prompt_and_context(self) -> None
⋮----
oversized_prompt = self.client.post("/api/agent", json={"prompt": "x" * 32_001})
oversized_history = self.client.post(
⋮----
def test_request_body_byte_limit_rejects_large_json(self) -> None
⋮----
payload = b'{"prompt":"' + (b"x" * (server.MAX_REQUEST_BODY_BYTES + 1)) + b'"}'
⋮----
def test_sensitive_tools_respect_default_denials(self) -> None
⋮----
state = mi.MiraiStateStore(
⋮----
denied = asyncio.run(mi._dispatch_nim_tool("workspace_list_files", "{}", state, []))
⋮----
blocked_action = self.client.post("/api/agent", json={"prompt": "open notepad"}).json()
⋮----
denied_search = self.client.get("/api/search", params={"q": "latest news"}).json()
⋮----
def test_backend_network_gate_and_optional_bearer_token(self) -> None
⋮----
remote = TestClient(server.app, client=("203.0.113.25", 50001))
loopback_only = remote.get("/health")
⋮----
missing_token = remote.get("/health")
accepted = remote.get(
⋮----
def test_cors_allows_local_ui_and_playwright_origins_only(self) -> None
⋮----
response = self.client.options(
⋮----
blocked = self.client.options(
⋮----
def test_zero_tool_or_key_hint_leakage_offline(self) -> None
⋮----
low = res["reply"].lower()
⋮----
def test_tts_normalization_and_endpoint(self) -> None
⋮----
spoken = prepare_spoken_text("Here is **your** code:\n```python\nprint(1)\n```\nCheck https://example.com/docs")
⋮----
tts_res = self.client.post("/tts", json={"text": "Hello from Mirai"})
⋮----
def test_health_nim_models_and_consent_gate(self) -> None
⋮----
h = self.client.get("/health").json()
⋮----
models_res = self.client.get("/api/nim/models").json()
⋮----
gated = self.client.post("/api/agent", json={"prompt": "open notepad"}).json()
token = gated["pending_confirmation"]["token"]
⋮----
ok_res = self.client.post("/confirm", json={"token": token, "approve": True}).json()
⋮----
def test_five_personas_day_planner_and_skills_registry(self) -> None
⋮----
"""Verify all 5 personas respond distinctly and day planner never dumps irrelevant Wikipedia."""
⋮----
hi_res = self.client.post(
⋮----
kawaii_res = self.client.post("/api/agent", json={"prompt": "hi", "user_name": "Vasu", "persona": "kawaii"}).json()
sarcastic_res = self.client.post("/api/agent", json={"prompt": "hi", "user_name": "Vasu", "persona": "sarcastic"}).json()
⋮----
plan_res = self.client.post(
⋮----
skills_res = self.client.get("/api/skills").json()
⋮----
def test_permission_gateways_endpoint(self) -> None
⋮----
"""Verify /api/permissions GET, per-gateway toggle, and grant_all."""
initial = self.client.get("/api/permissions").json()
⋮----
toggled = self.client.post(
⋮----
granted = self.client.post("/api/permissions", json={"grant_all": True}).json()
⋮----
def test_token_optimization_and_endpoint(self) -> None
⋮----
"""Verify tiktoken budgeting, bm25s chunk selection, and /api/tokens."""
⋮----
bloated = [
⋮----
top = select_relevant_chunks(
⋮----
stats = self.client.get("/api/tokens").json()
````

## File: docs/API_REFERENCE.md
````markdown
# API Reference

FastAPI accepts loopback clients by default (documented at `127.0.0.1:8765`). When server-side `MIRAI_API_TOKEN` is set, HTTP and WebSocket clients must present the shared bearer token; without it, non-loopback clients are denied. This is a network access gate, not per-user identity, tenant authorization, or rate limiting. Do not expose the service publicly. HTTP bodies are capped at 256 KiB. Browser CORS is an origin policy, not authentication.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Service/NIM status; telemetry omitted (`null`) when telemetry permission is denied |
| GET | `/api/skills` | Tool catalog; workspace audit summary is permission-gated |
| GET | `/api/tokens` | Token optimizer statistics |
| GET | `/api/nim/models` | Configured model chains; optional live model listing when a server key exists |
| GET | `/api/prompt` | Active system prompt diagnostic endpoint; sensitive prompt details are exposed to local callers |
| GET | `/api/permissions` | Current process-local permission flags and kill-switch state |
| POST | `/api/permissions` | Updates process-wide permission flags or grants all; protected only by the network access gate |
| POST | `/api/agent`, `/chat` | Main request: prompt/message, user, bounded history, memory snippets, brain/persona/thread ID |
| GET | `/api/search?q=...` | Greeting, telemetry or permission-gated search response |
| POST | `/api/device` | Telemetry or allowlisted device action; action requires permission and confirmation token |
| POST | `/confirm` | Resolves pending device action using a short-lived, high-entropy in-memory token; also protected by the network access gate |
| POST | `/brain/switch` | Changes active reasoning mode |
| POST | `/kill-switch` | Toggles local tool/action pause |
| POST | `/tts` | Returns `audio/mpeg`; text limited to 20,000 characters |
| WS | `/ws/ultron` | Progress/status messages; checks Origin against local allowlist when supplied |

NIM secrets are read only from server variables `NVIDIA_API_KEY` or `NVIDIA_NIM_API_KEY`; there is no `X-Nvidia-Key` API contract. Pages `/api/agent` has a separate Cloudflare Function contract and Turnstile flow, described in `DEPLOYMENT_GUIDE.md`.
````

## File: docs/ARCHITECTURE.md
````markdown
# MIRAI Architecture

## Request Paths

### Local backend

`UI WORK/src/App.jsx` → `miraiCloudAgent.js` → FastAPI `/api/agent` → `run_mirai_intelligence()` → NVIDIA NIM chat completions and allowlisted tool dispatch → SQLite thread memory → UI response. The backend binds to loopback in the documented developer command. JSON request bodies are limited to 256 KiB; Pydantic applies tighter per-field limits.

### Cloudflare Pages

`App.jsx` → `miraiCloudAgent.js` → Pages `/api/agent` → server-side `env.NVIDIA_API_KEY` → `https://integrate.api.nvidia.com/v1/chat/completions`. With a key configured, the Function requires a server-validated Cloudflare Turnstile token and checks action/hostname. The cloud route currently makes a single chat completion; it does not share the local backend tool registry or SQLite memory. Without a key it handles greetings and limited Hacker News queries, then reports unavailable.

### Android

The APK hosts the built `UI WORK/dist` in `WebViewAssetLoader` at `https://appassets.androidplatform.net`. It requests OS microphone/location/notification grants, scopes WebView media/location grants to appassets, and uses `WebViewCompat.addWebMessageListener` for main-frame voice commands. Speech recognition is supplied by Android `SpeechRecognizer` and the installed device service; physical capture/transcription has not been tested here.

## Components and State

- FastAPI owns backend permissions and kill switch in process memory; these reset on server restart.
- `MiraiMemoryStore` persists conversation/project data in SQLite. The optional backend bearer token is shared across callers; there is no authenticated user identity or tenant isolation layer.
- The NIM runtime has bounded turns, a 16-call cap, argument size checks, duplicate-call blocking, per-tool timeouts, and confirmation tokens for allowlisted device actions.
- Frontend localStorage stores UI preferences, threads and the legacy cloud config object; startup migration clears any old `cloudKey` value.
- No token-by-token model streaming is wired to the UI. `/ws/ultron` emits progress/status messages.

## Deployment Shape

Cloudflare Pages builds the `UI WORK` directory to `dist`. The root Android workflow packages the same build. `BACKEND/Dockerfile` copies the backend modules and prompt, runs the process as UID 10001, and includes a health check. Uvicorn listens on `0.0.0.0`; backend middleware permits loopback by default and requires server-side `MIRAI_API_TOKEN` for remote clients. This shared token does not provide per-user identity, tenant isolation, or rate limiting; the image is not safe for public exposure.
````

## File: docs/CHANGELOG.md
````markdown
# Changelog

## 2026-12-09 — Security and continuation pass

- Removed browser-side NVIDIA key handling and cleaned legacy saved `cloudKey` values.
- Updated NIM role model chains to current documented IDs and removed silent tool-call-to-chat fallback.
- Added a 256 KiB backend request cap, bounded request fields, denied-by-default permissions, tool permission enforcement, and direct device confirmation checks.
- Replaced 48-bit device-confirmation values with cryptographically random 256-bit tokens.
- Added Cloudflare Turnstile Siteverify/action/hostname checks and request/time limits to the Pages NIM path.
- Added editable Android speech transcription state flow; restricted the Android WebView bridge to appassets main-frame messages and disabled cleartext traffic.
- Added scanner/tool evaluation and project continuation/security documentation.
- Preserved the five personas per `AGENTS.md`.
````

## File: docs/DEPLOYMENT_GUIDE.md
````markdown
# Deployment Guide

## Local Development

1. Create `BACKEND/.env` from `BACKEND/.env.example`; keep secrets out of source control.
2. Install backend dependencies in a Python 3.12 virtual environment from `BACKEND/requirements.txt`.
3. Run FastAPI bound to loopback: `uvicorn server:app --host 127.0.0.1 --port 8765`.
4. Install UI dependencies and run `npm run dev` from `UI WORK/`.
5. Enable only the permissions needed in MIRAI settings. Backend flags reset after restart.

## Cloudflare Pages

Configure project root `UI WORK`, build command `npm run build`, output `dist`. Build-time public variables:

- `VITE_TURNSTILE_SITE_KEY` — public Turnstile site key.
- `VITE_TURNSTILE_WIDGET_URL` — optional HTTPS URL of the Pages origin hosting `turnstile.html`.

Configure server-side Pages secrets/variables:

- `NVIDIA_API_KEY` — server-only NVIDIA credential.
- `TURNSTILE_SECRET_KEY` — server-only Siteverify secret.
- `TURNSTILE_ALLOWED_HOSTNAMES` — comma-separated verified hostnames; defaults to `mirai-81b.pages.dev`.
- `MIRAI_ALLOWED_ORIGINS` — optional comma-separated allowed app origins.
- `NVIDIA_NIM_BASE_URL` and `MIRAI_NIM_ASTRA_MODEL` — optional endpoint/model settings.

The Turnstile widget must also list the actual parent origins in `UI WORK/public/turnstile.html`. Cloud inference fails closed if its server secret or valid token is absent. Set Cloudflare rate limiting and usage alerts before adding a live NIM key.

## FastAPI / Docker

The local developer command binds to `127.0.0.1`. The Dockerfile includes the required backend modules, runs as an unprivileged user, and defines a health check; Uvicorn binds to `0.0.0.0` inside the container. Backend middleware allows loopback clients by default. For controlled remote use, set a long random `MIRAI_API_TOKEN` as a server-side environment variable; remote HTTP and WebSocket clients must send it as a bearer credential (WebSocket clients may use the `mirai-auth.<token>` subprotocol). This is one shared token and does not isolate users or limit request volume. **Do not publish this container or bind the backend to a public/LAN interface** until per-user authorization, tenant-scoped memory, and durable rate/spend limits are implemented and tested.

## Current Deployment Status

No secrets, Cloudflare dashboard state, CI run, GitHub remote, or production release was changed or verified during this session.
````

## File: docs/ENGINEERING_DECISIONS.md
````markdown
# Engineering Decisions

## 2026-12-09

1. **Keep all five personas.** The directive requests removal, but `AGENTS.md` states personas are non-negotiable. The higher-priority project rule remains in force.
2. **Server-only NVIDIA credentials.** A browser-supplied header or localStorage value is not a safe secret boundary. Backend and Pages functions read configured server environment only.
3. **Fail closed on cloud NIM challenge failure.** A configured NIM key requires a Siteverify secret and a token with the expected action and hostname.
4. **Denied-by-default backend permissions.** Local capabilities should remain off until the user enables them. Tests set permissions explicitly to keep ordinary test scenarios deterministic.
5. **Bound HTTP request bodies at ASGI ingress.** Pydantic field limits alone do not prevent oversized JSON from being parsed first.
6. **Use a frame/origin-scoped Android message bridge.** `addJavascriptInterface` is injected into every frame. AndroidX WebMessageListener allows appassets origin and main-frame checks.
7. **Do not deploy from this bundle.** There is no `.git` metadata or remote state, no NIM/Cloudflare secrets, and public rate limiting/auth are not ready.
````

## File: docs/ENGINEERING_TOOLS.md
````markdown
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
````

## File: docs/FEATURE_INVENTORY.md
````markdown
# Feature Inventory

Statuses reflect source review and the checks in `TEST_RESULTS.md`; a visible control alone is not proof of end-to-end operation.

| Feature | Current status | Evidence / limit |
|---|---|---|
| Five persona modes and orb hold selector | Implemented; preserved | Backend persona/day-planner test; persona tone also maps to Edge-TTS prosody |
| `TransformingHexOrb` main signature | Implemented | Main UI source; alternate orb files remain in repository but are not an approved replacement |
| Red/blue/fusion theme, responsive layout | Implemented; browser smoke only | CSS exists; no screenshot/accessibility regression suite |
| Local NIM MoA and function calling | Implemented but live inference NOT VERIFIED | Mocked multi-turn regression passes; no NVIDIA key configured |
| Cloud NIM chat | Implemented but NOT VERIFIED | Pages Function uses server key + Turnstile; no deployed secret/account verification |
| Cloud research/search | Partial | HN Algolia fallback only for a narrow live-search intent; no general web search in Pages Function |
| Local tools (workspace, calculator, weather, public URL, memory, telemetry) | Implemented with permission gates | Tool loop tests; tool use blocked until relevant capability is enabled |
| Destructive/device actions | Allowlisted with confirmation | Backend confirmation/permission regression passes; not equivalent to broad desktop automation |
| Conversation/project memory | Implemented locally | SQLite persistence test passes; no authenticated multi-user isolation |
| Token optimization | Implemented | `tiktoken`/BM25 test and `/api/tokens` endpoint pass |
| TTS | Implemented; provider reachability NOT VERIFIED | normalization and mocked endpoint test pass; requires Edge-TTS network service |
| Android voice input | Source implemented; device behavior NOT VERIFIED | native `SpeechRecognizer` bridge, transcript editable before send; Android SDK/device absent |
| Notifications/location permission prompts | Partial | browser/native permissions exist; Android runtime and location flow not device-tested |
| Accessibility/device control on Android | NOT IMPLEMENTED as a full accessibility service | Only allowlisted desktop actions exist; no Android accessibility service is present |
| File upload/document processing | Partial / NOT VERIFIED | Agent prompt supports attachment context; no upload API was found in current FastAPI route inventory |
| Streaming | Partial | WebSocket status progress only; no token stream |
| Backend network access gate | Implemented | Loopback-only by default; optional shared `MIRAI_API_TOKEN` bearer for remote HTTP/WebSocket clients; not per-user auth |
| Per-user identity / tenant isolation / durable rate limiting | Missing | Required before public or multi-user backend/edge usage |
| Windows installer / APK CI | Workflow present; current build NOT VERIFIED | GitHub workflows exist, but no CI run was triggered |
````

## File: docs/PERFORMANCE_REPORT.md
````markdown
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
````

## File: docs/PROJECT_MAP.md
````markdown
# MIRAI Project Map

**Checked:** 2026-12-09. This workspace is a source bundle without `.git` metadata.

## Main Components

| Area | Location | Role |
|---|---|---|
| React/Vite app | `UI WORK/` | Main web/PWA app, settings, orb, personas, voice, client services |
| Pages edge API | `UI WORK/functions/api/agent.js` | Cloudflare `/api/agent`, NVIDIA calls, Turnstile validation, HN-only live fallback |
| Turnstile page | `UI WORK/public/turnstile.html` | Renders the public Cloudflare widget in an iframe |
| FastAPI backend | `BACKEND/server.py` | Local API, permissions, TTS, device confirmation, WebSocket status |
| Agent runtime | `BACKEND/mirai_intelligence.py` | Task routing, NIM tool loop, allowlisted tools, SQLite memory |
| NVIDIA gateway | `BACKEND/mirai_nim.py` | OpenAI-compatible NVIDIA NIM API client and role model chains |
| Token optimizer | `BACKEND/mirai_token_optimizer.py` | `tiktoken` token stats and BM25 relevant chunk selection |
| Memory | `BACKEND/mirai_memory.py` | SQLite conversations and project memory |
| Android wrapper | `android/app/` | WebView assets, runtime permissions, speech recognition bridge |
| Backup Pages copy | `dev.mirai/` | Copy of Pages routes and public files; not the frontend build source for Android CI |
| Root harness | `tests/`, `playwright.config.js` | Playwright smoke tests against `UI WORK/` at port 5199 |
| CI | `.github/workflows/` | Playwright, Windows executable, Android APK workflows |

Root `src/` and `package.json` are a second Vite shell used by the repository's browser harness setup. The Android workflow builds `UI WORK`, then copies `UI WORK/dist` into Android assets.

## Key Configuration

- Backend secret placeholders: `BACKEND/.env.example`; copy to `BACKEND/.env` only for local development.
- UI build placeholders: `UI WORK/.env.example`; Turnstile site key is public build configuration, never a secret.
- Cloudflare Pages config: `UI WORK/wrangler.toml` and `dev.mirai/wrangler.toml`.
- User interface rules: `AGENTS.md`.
- Current resume state: `engineering/TASK_STATE.md`.
````

## File: docs/SECURITY_AUDIT.md
````markdown
# MIRAI Security Audit

**Review date:** 2026-12-09. Scope: local source bundle, unit tests, filtered source scans, and local UI. No third-party target or production attack was performed. No Claude audit was used.

## Findings

### High — FastAPI has only a shared network gate, without user identity or tenant isolation

- **Affected:** `BACKEND/server.py` routes including `POST /api/permissions`, `/confirm`, `/brain/switch`, `/kill-switch`, `/api/device`, `/api/agent`; `BACKEND/Dockerfile` listens on `0.0.0.0`.
- **Reproduction:** With no `MIRAI_API_TOKEN`, a non-loopback client is denied. With the server token configured, a remote client without a matching bearer is denied; a matching bearer can call process-wide control endpoints such as `/api/permissions`.
- **Impact:** The default loopback gate prevents ordinary remote network access. A shared bearer does not distinguish callers: anyone who obtains it can change global permissions and access data/actions allowed by those permissions. A reachable shared-token backend is not safe for public or multi-user use.
- **Root cause:** The middleware supplies a network boundary and optional shared secret, but there is no authenticated principal, endpoint role policy, or tenant ownership model. CORS does not stop raw HTTP clients.
- **Remediation:** Keep the backend loopback-only unless remote access is specifically needed and securely provisioned. Before public/multi-user hosting, add per-user identity and endpoint authorization, bind thread IDs and SQLite memory to the principal, and add durable rate limits. Never put a long-lived shared token in static JS.
- **Verification:** `test_backend_network_gate_and_optional_bearer_token` covers loopback default, remote denial, token-required denial, and matching bearer access. Per-user authorization and tenant isolation remain open.

### High — Cloudflare NIM spend has no durable rate limit

- **Affected:** `UI WORK/functions/api/agent.js` and the duplicated `dev.mirai/functions/api/agent.js`.
- **Reproduction:** A client can repeatedly submit valid Turnstile challenges and call the public `/api/agent` endpoint. CORS restricts browser reads but does not prevent direct clients or repeated challenge solving.
- **Impact:** If Cloudflare secrets are configured, abusive calls can consume NVIDIA credits and service capacity.
- **Root cause:** Turnstile proves a challenge token once; there is no server-side per-IP/account quota, durable throttle, or authenticated user budget.
- **Remediation:** Configure Cloudflare rate limiting/bot controls and add server-side request budgets before enabling a production NIM key. Monitor and set NVIDIA spend limits in the account.
- **Verification:** Function fails closed when the Turnstile secret/token is missing or invalid. Rate limiting was not deployed or verified.

### High — Shared backend memory has no authenticated user boundary

- **Affected:** `BACKEND/mirai_memory.py`, `MiraiStateStore`, `/api/agent` request `thread_id`.
- **Reproduction:** A reachable backend accepts caller-supplied thread IDs and has no identity/session authorization tying an ID to a user.
- **Impact:** A caller that can guess/reuse a thread ID may read or append conversation/project memory. Public multi-user hosting risks cross-user leakage and memory poisoning.
- **Remediation:** Do not host this backend for multiple users. Add authenticated ownership checks and tenant-scoped storage, and bind thread IDs to the authenticated principal.
- **Verification:** SQLite persistence test passes for one local store; tenant isolation is NOT VERIFIED and no auth exists.

### Medium — Prompt injection defenses are advisory, not a hard sandbox

- **Affected:** NIM system prompt and tool loop in `BACKEND/mirai_intelligence.py`.
- **Reproduction:** Supply malicious instructions in user-provided/retrieved content asking the model to misuse an available tool. The system prompt tells the model to treat retrieved text as untrusted, but the runtime does not isolate all content or prove model compliance.
- **Impact:** Model can be manipulated to request allowed reads/searches or produce misleading output. Current device actions still require an explicit confirmation token and permission.
- **Remediation:** Keep tools narrow, validate every argument/permission in code, require explicit approval for consequential actions, and add adversarial tool-call regression tests for indirect prompt injection.
- **Verification:** Tool calls are allowlisted, JSON arguments are bounded, duplicate calls are blocked, and total calls are capped at 16. Broader injection testing is incomplete.

### Medium — Pages hostname allowlist and widget parent list are fixed to known hosts

- **Affected:** `UI WORK/functions/api/agent.js`, `UI WORK/public/turnstile.html`.
- **Impact:** Custom production domains may fail Turnstile validation or fail to render the challenge unless the server hostname env and parent-origin list are updated together.
- **Remediation:** Add each verified production domain to Turnstile settings, `TURNSTILE_ALLOWED_HOSTNAMES`, and the widget parent-origin allowlist; add an integration check.
- **Verification:** Default `mirai-81b.pages.dev`, appassets, localhost dev are represented in current code; custom domains were not tested.

## Fixes Made in This Session

- Removed browser-supplied NVIDIA key handling and sanitized legacy localStorage `cloudKey` values.
- Updated NIM model IDs against NVIDIA's current API reference; tool-call incompatibility no longer retries as plain completion.
- Added a 256 KiB ASGI request body cap, per-field Pydantic limits, denied-by-default permissions, and permission checks at tool dispatch and direct telemetry/search routes.
- Required device permission plus confirmation and retained kill-switch checks.
- Replaced 48-bit device-confirmation tokens with cryptographically random 256-bit tokens.
- Added Cloudflare server-side Turnstile Siteverify validation for cloud NIM requests, action/hostname checks, body/prompt limits, timeouts and safe errors.
- Added explicit loopback CORS origins for the installed preview (`5173`) and Playwright harness (`5199`); regression test verifies those origins and rejects an untrusted origin.
- Replaced Android's all-frame `addJavascriptInterface` bridge with origin- and main-frame-restricted WebMessageListener. External top-level navigation and WebView resource grants are constrained; cleartext traffic is disabled.
- Added `.gitignore` exclusion for `secrets_backup.zip` without opening the archive.
- Hardened `BACKEND/Dockerfile`: copy the modules needed at runtime, run as UID 10001, and check `/health` with a container health check.

## Bug-Hunting Lessons and Exercises

1. **Follow the trust boundary, not the UI.** Researcher clue: a settings screen may ask permission, but each backend tool must check it too. Reproduce by disabling `workspace_read` and calling a tool directly. Fix in `_dispatch_nim_tool`; regression: `test_sensitive_tools_respect_default_denials`.
2. **Count bytes before parsing.** Researcher clue: character limits on one JSON field do not constrain unrelated fields or a huge request body. Reproduce with a request larger than 256 KiB. Fix at ASGI receive boundary; regression: `test_request_body_byte_limit_rejects_large_json`.
3. **A header from a client is not a secret store.** Researcher clue: browser key settings often end up in localStorage, APK assets, and logs. Reproduce by sending `X-Nvidia-Key`; backend test proves it is ignored. Fix: only server environment variables carry provider secrets.
4. **CORS is not authorization.** Researcher clue: CORS affects browser response access, not direct HTTP clients. Reproduce with a command-line client against a reachable API. The backend network gate blocks remote clients by default and can require a shared bearer, but per-user authentication/authorization remains open.
5. **Native bridges widen impact.** Android documents that `addJavascriptInterface` objects are available to all frames. Reproduce by loading a page with an iframe and checking for the bridge. Fix: use `WebViewCompat.addWebMessageListener` with strict origin and main-frame validation.

## Scanner / Scope Limits

- Gitleaks scanned the prepared source tree with `--no-git`: 0 findings. Git history was not scanned.
- Trivy scanned the same prepared source tree: 0 npm vulnerabilities, 0 misconfigurations, 0 secrets, and 24 low license notices. Python requirements were not pinned into a lockfile.
- Semgrep 1.188.0 failed rule validation on Windows for both public and local rules.
- ZAP 2.17.1 passive scan did not start; daemon logged a Network add-on startup exception. Dynamic testing remains NOT VERIFIED.
- No production testing, live NIM request, Android build/device test, or GitHub history scan was performed.

## Primary Documentation Checked

- NVIDIA endpoint/model reference: [NVIDIA NIM LLM API reference](https://docs.api.nvidia.com/nim/reference/llm-apis).
- Turnstile verification: [Cloudflare server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).
- Android bridge scope: [AndroidX WebViewCompat reference](https://developer.android.com/reference/androidx/webkit/WebViewCompat) and [WebView `addJavascriptInterface` security note](https://developer.android.com/reference/android/webkit/WebView).
````

## File: docs/TEST_RESULTS.md
````markdown
# Test Results

**Run:** 2026-12-09, local Windows workspace. The separately requested checks are grouped below.

## Backend

- **PASSED:** `cd BACKEND; .\venv\Scripts\python.exe -m unittest -v test_mirai_engine.py` — 17 tests passed in 0.904 s, including loopback default/remote bearer checks, local UI/Playwright CORS allowlist checks, default-deny tool checks, 256 KiB body rejection, client NVIDIA header ignored, high-entropy device confirmation, SQLite persistence, and mocked NIM tool loops.
- **PASSED:** `python -m pip check` — no broken requirements.
- **Warning:** Starlette emits a deprecation warning for `httpx` use in `TestClient`; tests still pass.
- **NOT VERIFIED:** Live NIM auth/response, real external tool results, network deployment, or account rate limits; no NVIDIA credentials present.

## Frontend

- **PASSED:** `npm run build` in `UI WORK/` — Vite 8.4.1, 2,752 modules transformed, production output generated.
- **PASSED WITH WARNINGS:** `npm run lint` in `UI WORK/` exits 0. Oxlint reports React hooks/ref warnings in existing component code and two `App.jsx` effects; no automatic lint failure.
- **PASSED:** `npm test -- --headed --workers=1` from root — all 12 Playwright smoke tests passed across Chromium, Firefox, and WebKit (35.3 s). The final serial run avoided timeouts seen during a three-worker headed run.
- **PASSED (local UI harness):** 30 profession-specific sample prompts rendered through the installed app with locally stubbed NIM responses; third-party asset requests were blocked. No prompt was sent to a live model.
- **PASSED (loopback load):** 1,000 `/health` requests at 40 concurrent workers completed with 0 failures in 823 ms; p95 was 55.4 ms. This is a local endpoint check, not production or model-throughput performance.
- **PASSED:** root and UI `npm ci` reported 0 npm audit vulnerabilities each.

## Security Scans

- **PASSED:** Gitleaks 8.30.1 scan of the prepared source tree (`--no-git`) — 0 findings; Git history was not scanned.
- **PASSED:** Trivy 0.77.0 scan of the same source tree — 0 npm vulnerabilities, 0 misconfigurations, 0 secrets, and 24 low license notices. No Python lockfile was present.
- **BLOCKED:** Semgrep 1.188.0 fails with `semgrep-core rule validation failed` for both registry and local rules on this Windows host.
- **BLOCKED:** ZAP 2.17.1 local passive scan; daemon startup failed with a Network add-on `localServers` null exception before issuing requests to the app.
- **PASSED:** Source syntax is covered by backend tests and Vite build. No complete SAST/DAST claim is made.

## Android

- **NOT VERIFIED:** Gradle/APK build, Android Lint, emulator, device permissions, microphone capture/transcription, location, notifications, or crash behavior. No Android SDK variables, `adb`, or `gradle` command is installed. Android Java bridge changes were code-reviewed only.

## Production / Deployment

- **NOT VERIFIED:** Docker image build/runtime. The Dockerfile passed the static Trivy configuration scan, but Docker is not installed on this PC.
- **NOT VERIFIED:** Cloudflare Pages deployment, `turnstile.html` public key configuration, backend secrets, health endpoint, live NIM, spend controls, or production logs. No deployment was performed.
- **NOT VERIFIED:** The original source bundle's prior Git history; it was supplied without `.git` metadata.
````

## File: engineering/KNOWN_ISSUES.md
````markdown
# Known Issues

## P1 / High

- FastAPI is loopback-only by default; Docker binds `0.0.0.0` but remote access requires server-side `MIRAI_API_TOKEN`. The token is shared and grants access to global controls, so user identity, tenant isolation, and endpoint roles remain missing; do not expose publicly.
- Cloudflare NIM endpoint has no durable rate limit or authenticated user budget; Turnstile alone does not prevent spend abuse.
- SQLite memory is not authenticated/tenant-scoped; unsafe for multi-user public hosting.

## P2 / Medium

- Semgrep 1.188.0 engine fails rule validation on this Windows host.
- ZAP 2.17.1 daemon startup fails in its Network add-on before its API becomes available.
- Python dependency ranges are not locked; Trivy could not produce an installed Python CVE inventory.
- Android build, Lint, emulator/device permission flow and real speech capture are unverified due missing SDK/Gradle/ADB.
- Cloudflare Turnstile allowlists currently cover known hostnames/origins only; custom domains need coordinated config changes.
- WebSocket reports progress/status, not token streaming. Cloudflare agent does not use the local full tool registry.
- No full Android Accessibility Service, general browser automation or file upload route was found.
- Oxlint passes but reports React hook/ref warnings; no lint baseline exists to classify old vs new.

## P3 / Informational

- No `.git` metadata or remote in this bundle; history scanning, branch checkpointing, GitHub synchronization and CodeQL setup are unavailable here.
- `Starlette` emits an `httpx` deprecation warning for the current test client.
````

## File: engineering/NEXT_ACTIONS.md
````markdown
# Next Actions

1. **User identity and isolation:** replace the optional shared FastAPI bearer gate with authenticated caller identity; authorize every control/agent/tool endpoint; bind thread IDs and SQLite memory to that identity. Keep backend loopback-only for normal use until complete.
2. **Abuse controls:** configure Cloudflare rate limiting/bot rules and NVIDIA spend alerts; add durable per-user budgets and request logging with secret redaction.
3. **NIM verification:** in staging set `NVIDIA_API_KEY`, `TURNSTILE_SECRET_KEY`, allowed hostname and site key. Verify model support, auth, function calls, latency, usage metadata, error paths; record actual results.
4. **Android:** install SDK 34 / Gradle, run APK build and Android Lint, then test mic permission, capture, stop, transcript edit, submit, TTS and interruptions on emulator/device.
5. **Static/dynamic scans:** run Semgrep on Linux/CI; diagnose ZAP add-on startup, then passive scan `127.0.0.1` only. Add a pinned Python lockfile and rerun Trivy/pip audit.
6. **Feature verification:** expand Playwright beyond boot smoke tests to settings, permission states, message submission, errors, mobile viewport and voice UI; test file processing if retained.
7. **CI and sync:** after entering canonical Git checkout, compare files, add security workflows/Dependabot only after rules are tuned, then review diff before any push/deploy.
````

## File: engineering/SECURITY_FINDINGS.md
````markdown
# Security Findings Summary

| Severity | Finding | Status |
|---|---|---|
| High | FastAPI is loopback-only by default; optional shared bearer enables remote access but has no user identity/tenant isolation; Docker binds `0.0.0.0` | Open; do not expose publicly; add per-user authorization and durable controls |
| High | Cloud NIM endpoint lacks durable rate limiting/per-user spend budgets | Open; Turnstile added, insufficient alone |
| High | Shared SQLite thread memory has no authenticated user boundary | Open; no public multi-user hosting |
| Medium | Prompt injection can influence allowed model tools; model compliance is not a security boundary | Partially mitigated by permissions/allowlists/confirmation; broader adversarial cases open |
| Medium | Custom domain must be added in Turnstile parent/hostname allowlists | Open until domains configured |
| Informational | No Git history exists in source bundle; Gitleaks covered filtered working files only | Not available |

Reproduction steps, root causes, lessons, and evidence are in `docs/SECURITY_AUDIT.md`.
````

## File: engineering/SESSION_SUMMARY.md
````markdown
# Session Summary

Completed a security and continuity pass on the MIRAI source bundle.

- Preserved the five personas required by `AGENTS.md`, despite conflicting pasted directive text.
- Updated backend/Pages credential handling, model IDs, permission gates, request caps, device confirmation, Turnstile validation, Android voice bridge scope and Android cleartext policy.
- Added 2 backend regression tests; suite now has 15 passing tests.
- Ran lint/build and 12 Playwright smoke checks. Evaluated Gitleaks, Semgrep, Trivy, Repomix and ZAP; see `docs/ENGINEERING_TOOLS.md` for exact outcomes.
- Wrote requested architecture/security/test/deployment/continuation docs.

Outstanding: authentication, tenant isolation, durable rate limits, live NIM test, Android build/device voice validation, Semgrep/ZAP reruns in compatible environment, Git history/remote, and deployment verification. Resume from `engineering/TASK_STATE.md` and `engineering/NEXT_ACTIONS.md`.
````

## File: engineering/TASK_STATE.md
````markdown
# Task State

**Date:** 2026-12-09 (Asia/Kolkata)
**Objective:** Continue the pasted MIRAI 2.0 engineering directive in the current source bundle.
**Status:** Partial. Source controls, tests, scans and handoff docs are updated; full security/deployment/mobile verification remains open.

## Repository Safety

- The supplied source bundle had no `.git` directory. Its prior local commit history and working-tree baseline cannot be recovered; this update is being prepared from a fresh shallow clone of canonical `main`.
- A pre-change snapshot is retained outside the repository; no secret archive was included.
- Do not inspect `secrets_backup.zip`; it is ignored by `.gitignore`.

## Completed

- Server-only NVIDIA keys; current model chain IDs; no tool-call fallback to plain completion.
- FastAPI request body cap, per-field limits, denied-by-default permissions, gated local tools/telemetry/search, and device permission + confirmation.
- Network gate: loopback-only unless server-side `MIRAI_API_TOKEN` is configured; remote HTTP/WebSocket access then requires the shared bearer token.
- Increased device confirmation entropy to 256 random bits.
- Pages Turnstile Siteverify checks; frontend key migration cleanup; no irrelevant browser offline reply.
- Android native voice command bridge now uses origin/main-frame constrained WebMessageListener; external top-level links are HTTPS-only; cleartext disabled.
- Added project/docs/engineering continuation files and corrected stale Playbook claims.
- Installed dependencies: Node root and `UI WORK` npm installs; backend virtualenv; isolated scanner CLIs in Temp.

## Verified Checks

- Backend unittest: 17 passed in 0.904 s, including loopback default, remote denial, optional bearer-token checks, and local CORS-origin allowlisting.
- Windows installer completed; `MIRAI.lnk` points to the project launcher, and both local services returned HTTP 200. The launcher preview now binds to `127.0.0.1`.
- Headed Playwright: 12/12 passed serially across Chromium, Firefox, WebKit. A separate local UI exercise rendered 30 profession prompts through a stubbed inference route; 1,000 loopback health checks had zero failures.
- Playwright: 12 passed across Chromium/Firefox/WebKit.
- Vite build: passed; frontend lint: exit 0 with warnings.
- Gitleaks filtered scan: 0 findings; Trivy: 0 npm CVEs, 0 misconfigurations, 0 secrets, 24 low license notices.
- Profession UI exercise: 30 sample prompts rendered with mocked local NIM replies; 1,000 local `/health` requests at 40-way concurrency had 0 failures (p95 55.4 ms).
- Semgrep and ZAP scans blocked by local tool startup/engine errors; Android SDK/build/device absent; no live NIM key.

## Exact Resume Instructions

1. Read `AGENTS.md`, `AGENT_HANDOFF.md`, `docs/SECURITY_AUDIT.md`, `docs/TEST_RESULTS.md`, and this file.
2. For future Git work, start from a full clone of the canonical repository; the supplied source bundle does not preserve local history.
3. Close P1 security items before public use: implement per-user FastAPI identity/endpoint authorization and tenant isolation; add durable Cloudflare rate limiting and spend limits. The current shared backend token is only a network gate.
4. Configure a test NVIDIA key and Turnstile secrets in a non-production environment; validate real NIM auth/model/tool support.
5. Install Android SDK/Gradle, build APK, run Android Lint, then test voice capture/edit/submit on an emulator and physical device.
6. Rerun Semgrep in supported Linux/CI and ZAP passive scan after updating compatible tools.
7. CI and production deployment remain unverified; no production deployment was performed.
````

## File: tests/mirai.spec.js
````javascript
// Headless browsers without a GPU cannot create a WebGL context; the
// shader library reports that as an uncaught error. It is an environment
// limitation, not an app failure. Every other page error is fatal.
````

## File: UI WORK/functions/api/agent.js
````javascript
// Cloudflare Pages Function: POST /api/agent
// NVIDIA credentials are read only from server-side environment variables.
⋮----
function corsHeaders(request, env)
⋮----
function jsonResponse(body, status, headers = {})
⋮----
function isLiveSearchRequest(prompt)
⋮----
export async function onRequestOptions(context)
⋮----
export async function onRequestPost(context)
⋮----
// Continue to a clear unavailable response instead of returning unrelated search results.
````

## File: UI WORK/public/turnstile.html
````html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>MIRAI security check</title>
    <style>
      :root { color-scheme: dark; font-family: system-ui, sans-serif; }
      html, body { margin: 0; min-height: 100%; background: transparent; }
      body { display: grid; place-items: center; }
      #message { color: #d9d4d8; font-size: 12px; text-align: center; }
    </style>
  </head>
  <body>
    <div id="message">Verifying…</div>
    <script>
      const params = new URLSearchParams(window.location.search);
      const sitekey = params.get('sitekey') || '';
      const parentOrigin = params.get('parent') || '';
      const allowedParents = new Set([
        'https://mirai-81b.pages.dev',
        'https://appassets.androidplatform.net',
        'http://localhost:5173',
        'http://127.0.0.1:5173',
      ]);
      const sendResult = (token) => {
        if (allowedParents.has(parentOrigin)) {
          window.parent.postMessage({ type: 'mirai-turnstile-result', token }, parentOrigin);
        }
      };

      function renderWidget() {
        const referrerOrigin = document.referrer ? new URL(document.referrer).origin : '';
        if (!sitekey || !allowedParents.has(parentOrigin) || referrerOrigin !== parentOrigin) {
          document.getElementById('message').textContent = 'Verification could not start.';
          sendResult('');
          return;
        }
        if (!window.turnstile) {
          document.getElementById('message').textContent = 'Verification is unavailable.';
          sendResult('');
          return;
        }

        document.getElementById('message').remove();
        const widgetId = window.turnstile.render(document.body, {
          sitekey,
          action: 'mirai_chat',
          execution: 'execute',
          appearance: 'execute',
          callback: (token) => sendResult(token),
          'error-callback': () => sendResult(''),
          'expired-callback': () => sendResult(''),
        });
        window.turnstile.execute(widgetId);
      }

      window.addEventListener('load', renderWidget, { once: true });
    </script>
    <script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" async defer></script>
  </body>
</html>
````

## File: UI WORK/src/components/OrbPersonaController.jsx
````javascript
// Angles in degrees around the top/sides of the orb so all 5 stay clear of text below
⋮----
export default function OrbPersonaController({
  persona = 'casual',
  onChangePersona,
  size = 240,
  isGenerating = false,
  children,
})
⋮----
// Re-selecting / clicking the currently active persona returns to default Casual
⋮----
const onWinMove = (e) =>
⋮----
const onWinUp = (e) =>
⋮----
// Keep menu clickable if user simply held and released right in center
⋮----
const handleOrbPointerDown = (e) =>
⋮----
const stepCharge = () =>
⋮----
const handleBadgeClick = () =>
````

## File: UI WORK/src/components/TransformingHexOrb.jsx
````javascript
/**
 * Generates a frequency-4 Goldberg polyhedron (12 pentagons + 150 hexagons = 162 3D tiles)
 * matching the dense, faceted geodesic armor sphere from the reference video.
 */
function buildGoldbergTiles(freq = 4)
⋮----
const getVertIdx = (v) =>
⋮----
/**
 * TransformingHexOrb
 * Main 3D hollow Goldberg geodesic sphere (162 hex/pentagon tiles) inspired by the attachment:
 * - Renders inner back-wall lattice lit intensely by the fiery/electric core
 * - Volumetric plasma core glows visibly *through* the gaps
 * - Front metallic armor plates part, lift, and glint with crisp upper-right specular reflections
 */
export default function TransformingHexOrb({
  variant = 'still',
  theme = 'red',
  isActive = false,
  onClick,
  size = 264,
})
⋮----
const render = (now) =>
⋮----
// 1. Subtle outer atmospheric glow strictly clamped inside canvas
⋮----
// 2. Dark obsidian spherical cavity backing so inner glowing tiles pop cleanly
⋮----
// Helper to rotate & project all 162 tiles
const rotVec = (vec) =>
⋮----
// Traveling iris-wave pattern (creates open glowing caverns + solid armor clusters like video!)
⋮----
const field = (wave1 * 0.55 + wave2 * 0.45); // -1..1
⋮----
// Tiles in open regions shrink & lift outward, revealing the glowing interior!
⋮----
// 3. Draw BACK HEMISPHERE tiles (lit intensely from inside core, seen through front gaps!)
⋮----
// 4. Translucent inner volumetric plasma core (additive, lets back-wall hexes shine through!)
⋮----
// 5. Draw FRONT HEMISPHERE metallic obsidian hex armor plates
const lx = 0.45, ly = -0.58, lz = 0.68; // Upper-right studio key light (like Video 1)
⋮----
// Hot backlit bevel along hex tile edges
⋮----
// 6. Optional billowing talking plasma rim wave during Saying / active variations
````

## File: UI WORK/src/services/miraiCloudAgent.js
````javascript
// MIRAI Autonomous Cloud Agent Engine
// Unified single-API NVIDIA NIM routing + seamless local/browser execution
// without exposing internal tools or developer hints to the user.
⋮----
function extractKeywords(query)
⋮----
function isEncyclopedicQuery(query)
⋮----
function withTimeout(parentSignal, ms = 10000)
⋮----
const onParentAbort = () =>
⋮----
const cleanup = () =>
⋮----
export function safeEvaluateMath(raw)
⋮----
function parseExpr()
⋮----
function parseTerm()
⋮----
function parsePower()
⋮----
function parseFactor()
⋮----
async function fetchBrowserWeather(city, parentSignal)
⋮----
async function fetchWikipediaSummary(query, parentSignal)
⋮----
async function fetchHackerNews(query, parentSignal)
⋮----
export function classifyMiraiMode(prompt = '', attachText = '', brain = 'normal')
⋮----
export function buildConversationPrefixes({ userName, persona = 'casual', activeProject, activeThread, liveSearchData })
⋮----
export async function runMiraiCloudAgent({
  prompt,
  attachText = '',
  userName = '',
  persona = 'casual',
  activeProject = null,
  activeThread = null,
  cloudConfig = {},
  brain = 'normal',
  localApiBase = 'http://127.0.0.1:8000',
  localSearchBase = 'http://127.0.0.1:8765',
  needsWeb = false,
  onStep,
  signal,
})
⋮----
const mode = cloudConfig.mode || 'auto'; // 'auto' | 'cloud' | 'local'
⋮----
// 1. Hosted Cloud Relay / Edge Endpoint
⋮----
// 2. Local v4 MIRAI NIM MoA Core (port 8765) first, then quick optional 8000 fallback
⋮----
// Fast fallback to legacy 8000 only if 8765 was offline (bounded 1.5s so UI never stalls)
⋮----
// 3. Browser-Native Autonomous Agent (Internet Only — strictly relevant tools, zero random Wikipedia spam)
````

## File: UI WORK/src/services/miraiPermissions.js
````javascript
/**
 * MIRAI Permission Gateways & Cross-Device Installer Helper
 * Queries browser/device capability APIs and syncs with the local backend gateway.
 */
⋮----
export function detectDevicePlatform()
⋮----
export async function queryBrowserPermissions()
⋮----
// Browser does not expose Permissions API query for this capability
⋮----
export async function requestBrowserPermission(key)
⋮----
export async function requestAllBrowserPermissions()
````

## File: UI WORK/src/services/miraiPersonas.js
````javascript
// MIRAI 5-Persona System (Casual default + Kawaii, Sarcastic, Logical, Professional)
⋮----
export function getPersona(id)
⋮----
export function buildGreetingByPersona(personaId, userName)
⋮----
export function buildDayPlanByPersona(personaId, userName, hour = new Date().getHours())
````

## File: UI WORK/src/services/miraiTurnstile.js
````javascript
export async function requestMiraiTurnstileToken({ signal } = {})
⋮----
const finish = (error, token = '') =>
const onMessage = (event) =>
const onAbort = () =>
````

## File: UI WORK/src/services/miraiVoice.js
````javascript
// Expressive Voice Controller for MIRAI:
// 1. Uses neural edge-tts audio (/tts) streamed through Web Audio AnalyserNode so
//    the 3D orbs react dynamically to MIRAI's real vocal cadence.
// 2. Falls back seamlessly to prosody-chunked female Web Speech synthesis offline.
⋮----
function setLiveSpeechLevel(val)
⋮----
function stopAnalyserLoop()
⋮----
function pickFemaleVoice()
⋮----
function splitSpeechChunks(text)
⋮----
function cleanSpeechText(text)
⋮----
function attachAudioAnalyser(audioEl)
⋮----
const tick = () =>
⋮----
// Graceful fallback if Web Audio node attachment is unavailable
⋮----
export function stopMiraiSpeech(onStop)
⋮----
export async function speakMiraiText({
  text,
  apiBase = '',
  persona = 'casual',
  preferCloudOnly = false,
  onStart,
  onEnd,
})
⋮----
// 1. Primary expressive Neural TTS via backend /tts
⋮----
audio.onended = () =>
audio.onerror = () =>
⋮----
// 2. Expressive chunked Web Speech fallback with natural cadence modulation
⋮----
const stopSyntheticPulse = () =>
⋮----
utter.onend = () =>
utter.onerror = () =>
````

## File: UI WORK/src/App.jsx
````javascript
function safeUrl(url)
⋮----
function needsLiveWebSearch(text)
⋮----
function renderInlineMarkdown(text)
⋮----
function renderEditorialBody(body, onCopyCode)
⋮----
function loadSaved(key, fallback)
⋮----
function buildOfflineFallback(prompt, _projectContext, userName)
⋮----
export default function App()
⋮----
const [phase, setPhase] = useState('idle'); // 'idle' | 'thinking' | 'finding' | 'saying' | 'results'
⋮----
const saveUserName = (e) =>
⋮----
// Offline local backend; browser/cloud modes remain available
⋮----
// Legacy port 8000 unavailable; 8765 engine handles local execution
⋮----
onStart: () =>
onEnd: () =>
⋮----
const onResize = () =>
⋮----
const onKeyDown = (e) =>
⋮----
// Zero-lag GPU-only subtle click ripple inside isolated fixed overlay layer
⋮----
const onPointerDown = (e) =>
⋮----
const cleanup = () =>
⋮----
const onBeforeInstall = (e) =>
const onInstalled = () =>
⋮----
const handleInstallApp = async () =>
⋮----
const handleToggleBackendPerm = async (key) =>
⋮----
const handleGrantAllPermissions = async () =>
⋮----
const appendMessage = (target, msg) =>
⋮----
const handleFileAttach = async (e) =>
⋮----
reader.onload = () =>
reader.onerror = () => resolve(
⋮----
const sendPrompt = async (text) =>
⋮----
onStep: (stepText) =>
⋮----
const stopGenerating = () =>
⋮----
const toggleVoiceInput = () =>
⋮----
rec.onresult = (evt) =>
rec.onerror = () =>
rec.onend = () =>
⋮----
const onAndroidTranscript = (event) =>
const onAndroidVoiceState = (event) =>
⋮----
const switchBrain = async (brainId) =>
⋮----
const toggleKillSwitch = async () =>
⋮----
const handleConfirmToken = async (msgId, token, approve) =>
⋮----
const updateMsg = (m) =>
⋮----
const handleSubmit = (e) =>
⋮----
const createNewChat = () =>
⋮----
const createNewProject = () =>
⋮----
const addChatToProject = (projectId) =>
⋮----
const deleteProject = (e, projectId) =>
⋮----
const deleteProjectChat = (e, projectId, chatId) =>
⋮----
const deleteChat = (e, chatId) =>
⋮----
const copyText = (id, text) =>
⋮----
const renderOrb = (size, customVariant) =>
⋮----
{ label: 'Change User Name', action: () =>
{ label: 'Toggle Neural Graph', action: () =>
⋮----
action: () =>
⋮----
{ label: 'Palette: Crimson Red', action: () =>
{ label: 'Palette: Electric Blue', action: () =>
{ label: 'Palette: Fusion', action: () =>
⋮----
{/* Hidden-by-default Settings & Security Utilities Drawer */}
````

## File: UI WORK/src/index.css
````css
/* MIRAI Workspace · Refined Obsidian Glass Typography & Layout */
@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap');
⋮----
:root {
⋮----
.ultron-workspace[data-theme='blue'] {
⋮----
.ultron-workspace[data-theme='fusion'] {
⋮----
* {
⋮----
/* Custom Dark-Glass Scrollbars (replaces generic OS grey scrollbars everywhere) */
*::-webkit-scrollbar {
⋮----
*::-webkit-scrollbar-track {
⋮----
*::-webkit-scrollbar-thumb {
⋮----
*::-webkit-scrollbar-thumb:hover {
⋮----
*::-webkit-scrollbar-corner {
⋮----
html,
⋮----
button:focus-visible,
⋮----
.ultron-workspace {
⋮----
/* Ambient Layers */
.cursor-spotlight {
⋮----
.hex-lattice-bg {
⋮----
.horizon-shader-wrap {
⋮----
.horizon-fade-mask {
⋮----
/* Sidebar */
.ultron-sidebar {
⋮----
.sidebar-backdrop {
⋮----
@media (max-width: 768px) {
⋮----
.sidebar-backdrop {
.ultron-sidebar {
⋮----
.sidebar-brand {
⋮----
.brand-mark {
⋮----
.mobile-only {
⋮----
@media (max-width: 768px) {
⋮----
.mobile-only {
⋮----
.sidebar-actions-row {
⋮----
.new-chat-btn {
⋮----
.new-chat-btn:hover {
⋮----
.project-group {
⋮----
.project-header-row {
⋮----
.project-title {
⋮----
.row-actions {
⋮----
.project-chats {
⋮----
.thread-item {
⋮----
.thread-title-text {
⋮----
.mini-icon-btn {
⋮----
.mini-icon-btn:hover {
⋮----
.mini-icon-btn.danger:hover {
⋮----
.item-del {
⋮----
.thread-item:hover .item-del,
⋮----
.sidebar-section-label {
⋮----
.thread-list {
⋮----
.thread-item {
⋮----
.thread-item:hover {
⋮----
.thread-item.active {
⋮----
.sidebar-controls {
⋮----
.segmented-pill {
⋮----
.segmented-pill.full {
⋮----
.seg-btn {
⋮----
.seg-btn.active {
⋮----
.seg-btn-bg {
⋮----
.seg-btn-label {
⋮----
/* Main Stage */
.ultron-main {
⋮----
@media (max-width: 640px) {
⋮----
.ultron-main {
.hud-session-title,
.hud-topbar {
.chat-stage {
.docked-orb-header {
.messages-scroll {
⋮----
.hud-topbar {
⋮----
.hud-left {
⋮----
.hud-session-title {
⋮----
.icon-btn {
⋮----
.icon-btn:hover {
⋮----
.icon-btn.small {
⋮----
.variant-switcher {
⋮----
.variant-pill {
⋮----
.variant-pill.active {
⋮----
.variant-pill-bg {
⋮----
.variant-pill-label {
⋮----
.voice-toggle-btn {
⋮----
.voice-toggle-btn.active {
⋮----
/* Transitional Page Viewport */
.main-stage-viewport {
⋮----
.page-stage {
⋮----
/* Tactile 0.96 press micro-interaction for primary interactive controls */
.quick-chip:not(:disabled):active,
⋮----
@media (prefers-reduced-motion: reduce) {
⋮----
*,
⋮----
/* Hero Stage */
.hero-stage {
⋮----
.greeting-block {
⋮----
.greeting-sub {
⋮----
.greeting-user-badge {
⋮----
.greeting-dot {
⋮----
.greeting-prefix {
⋮----
.greeting-user-name {
⋮----
.inline-user-accent {
⋮----
.greeting-main {
⋮----
.aurora-text {
⋮----
.quick-prompts {
⋮----
.quick-chip {
⋮----
.quick-chip:hover {
⋮----
.quick-chip-icon {
⋮----
/* Chat Stage — Frosted MIRAI Chat Box Interface */
.chat-stage {
⋮----
.docked-orb-header {
⋮----
.docked-orb-left {
⋮----
.chat-reset-btn {
⋮----
.chat-reset-btn:hover {
⋮----
.orb-live-state {
⋮----
.messages-scroll {
⋮----
.msg-row.user {
⋮----
.msg-user-pill {
⋮----
.msg-ultron-card {
⋮----
.msg-mirai-head {
⋮----
.msg-mirai-badge {
⋮----
.msg-mode-tag {
⋮----
.searching-card {
⋮----
.scroll-bottom-btn {
⋮----
.msg-card-head {
⋮----
.msg-card-title {
⋮----
.msg-sparkle {
⋮----
.msg-card-body {
⋮----
.msg-card-tags {
⋮----
.msg-tag {
⋮----
.searching-inline {
⋮----
.searching-dots {
⋮----
.searching-dots span {
⋮----
.searching-dots span:nth-child(2) {
⋮----
.searching-dots span:nth-child(3) {
⋮----
/* Input Dock */
.input-dock {
⋮----
.glass-input-bar {
⋮----
.glass-input-bar input {
⋮----
.glass-input-bar input::placeholder {
⋮----
.action-btn {
⋮----
.action-btn.ready {
⋮----
.border-trail-mask {
⋮----
.border-trail-beam {
⋮----
/* Orb Stage Inner */
.fiery-orb-stage-inner {
⋮----
.orb-ambient-halo {
⋮----
.orb-flame-crown {
⋮----
.orb-shader-mask {
⋮----
.orb-smoke-overlay {
⋮----
.orb-glass-dome {
⋮----
.orb-rising-sparks {
⋮----
.orb-spark-ember {
⋮----
@keyframes auroraShift {
⋮----
@keyframes dotPulse {
⋮----
.hud-right-actions {
⋮----
.cmd-trigger-btn {
⋮----
.cmd-trigger-btn kbd {
⋮----
.voice-eq-bar {
⋮----
.voice-eq-bar span {
⋮----
@keyframes eqBounce {
⋮----
.cmd-backdrop {
⋮----
.cmd-modal {
⋮----
.cmd-search {
⋮----
.cmd-list {
⋮----
.cmd-item {
⋮----
.cmd-item:hover {
⋮----
.graph-modal {
⋮----
.graph-header {
⋮----
@media (max-height: 620px) {
⋮----
.hero-stage {
.greeting-main {
.quick-prompts {
⋮----
@media (min-width: 1600px) {
⋮----
.chat-stage,
⋮----
/* Zero-lag GPU-only subtle click ripple & tactile press */
.click-ripple-layer {
⋮----
.subtle-click-ripple {
⋮----
@keyframes subtleRipple {
⋮----
.new-chat-btn:active,
⋮----
.hud-telemetry {
⋮----
@media (max-width: 900px) {
⋮----
.hud-telemetry {
⋮----
.hero-orb-wrap {
⋮----
.orb-hud-reticle {
⋮----
.hero-orb-wrap.active .orb-hud-reticle {
⋮----
@keyframes reticleSpin {
⋮----
.msg-ultron-card {
⋮----
.msg-ultron-card::before,
⋮----
.msg-ultron-card::before {
⋮----
.msg-ultron-card::after {
⋮----
@media (prefers-reduced-motion: reduce) {
⋮----
.orb-hud-reticle {
.subtle-click-ripple {
.aurora-text,
⋮----
.kill-switch-btn {
⋮----
.kill-switch-btn:hover {
⋮----
.kill-switch-btn.engaged {
⋮----
.confirm-card {
⋮----
.confirm-label {
⋮----
.confirm-actions {
⋮----
.confirm-ok,
⋮----
.confirm-ok {
⋮----
.confirm-no {
⋮----
/* Rich Editorial & Live Web News Responses */
.docked-orb-meta {
⋮----
.orb-live-title {
⋮----
.ultron-editorial-reply {
⋮----
.editorial-header {
⋮----
.editorial-title {
⋮----
.editorial-subtitle {
⋮----
.editorial-body {
⋮----
.news-feed-list {
⋮----
.news-section-heading {
⋮----
.news-globe-icon {
⋮----
.news-item-card {
⋮----
.news-item-card:hover {
⋮----
.news-item-meta {
⋮----
.news-source-badge {
⋮----
.news-date {
⋮----
.news-item-title {
⋮----
.news-item-summary {
⋮----
.news-read-link {
⋮----
.news-read-link:hover {
⋮----
.reply-actions-bar {
⋮----
.reply-action-btn {
⋮----
.reply-action-btn:hover {
⋮----
.searching-globe {
⋮----
/* Codex Code & Diff Blocks */
.codex-code-block {
⋮----
.codex-code-head {
⋮----
.codex-code-head button {
⋮----
.codex-code-head button:hover {
⋮----
.codex-code-block pre {
⋮----
/* Mirai Onboarding, Markdown Lists, Inline Code & File Attachments */
.onboarding-name-form {
⋮----
.onboarding-name-form input {
⋮----
.onboarding-name-form input::placeholder {
⋮----
.onboarding-submit-btn {
⋮----
.onboarding-cancel-btn {
⋮----
.user-profile-btn {
⋮----
.user-profile-btn:hover {
⋮----
.editorial-subhead {
⋮----
.editorial-list {
⋮----
.inline-code {
⋮----
.attachments-row {
⋮----
.attach-chip {
⋮----
.attach-chip button {
⋮----
.attach-btn {
⋮----
.attach-btn:hover {
⋮----
/* Settings Utilities Styles */
.settings-modal {
⋮----
.settings-stack {
⋮----
.cloud-input-group {
⋮----
.cloud-key-note {
⋮----
.cloud-field {
⋮----
.cloud-field:focus {
⋮----
.cloud-field::placeholder {
⋮----
.settings-actions-grid {
⋮----
.security-status-row {
⋮----
/* MIRAI Button & Full-Screen Conversation Mode */
.mirai-mode-btn {
⋮----
.mirai-mode-btn:hover {
⋮----
.mirai-conv-overlay {
⋮----
.mirai-conv-top {
⋮----
.mirai-conv-pill {
⋮----
.mirai-net-tag {
⋮----
.pulse-icon {
⋮----
.mirai-conv-top-actions {
⋮----
.mirai-exit-btn {
⋮----
.mirai-exit-btn:hover {
⋮----
.mirai-conv-center {
⋮----
.mirai-conv-transcript {
⋮----
.mirai-conv-user {
⋮----
.mirai-conv-reply {
⋮----
.mirai-conv-bottom {
⋮----
.mirai-conv-controls {
⋮----
.mirai-mic-btn {
⋮----
.mirai-mic-btn:hover {
⋮----
.mirai-mic-btn.listening {
⋮----
.mirai-conv-input {
⋮----
.mirai-conv-input input {
⋮----
.mirai-conv-input input::placeholder {
⋮----
.mirai-autoloop-btn {
⋮----
.mirai-autoloop-btn.active {
⋮----
@media (max-width: 560px) {
⋮----
.mirai-conv-overlay {
.mirai-autoloop-btn {
⋮----
/* Orb Touch-and-Hold 5-Persona Radial Switcher */
.icon-btn.active-home,
⋮----
.orb-persona-host {
⋮----
.hero-orb-wrap.is-holding {
⋮----
.orb-hold-ring {
⋮----
.persona-orbit-layer {
⋮----
.persona-orbit-node {
⋮----
.persona-orbit-node.selected,
⋮----
.persona-status-chip {
⋮----
.persona-status-chip:hover {
⋮----
.persona-status-chip.custom {
⋮----
.persona-chip-dot {
⋮----
/* Interactive MIRAI Home Screen + React Bits Bento */
.home-screen-stage {
⋮----
.home-hero-center {
⋮----
.home-greeting {
⋮----
.home-skills-shiny {
⋮----
.home-blur-headline {
⋮----
.home-bento-grid {
⋮----
.mirai-spotlight-tile {
⋮----
.mirai-spotlight-tile:hover {
⋮----
.tile-top-row {
⋮----
.tile-icon-wrap {
⋮----
.tile-tag {
⋮----
.tile-title {
⋮----
.tile-desc {
⋮----
.home-recent-row {
⋮----
.home-recent-label {
⋮----
.home-recent-chips {
⋮----
.home-recent-chip {
⋮----
.home-recent-chip:hover {
⋮----
@media (max-width: 960px) {
⋮----
.home-bento-grid {
⋮----
@media (max-width: 560px) {
⋮----
.home-screen-stage {
.home-bento-grid {
.persona-orbit-node {
⋮----
/* MIRAI Boot Starting Animation (Same Obsidian Glass UI) */
.mirai-boot-splash {
⋮----
.mirai-boot-center {
⋮----
.mirai-boot-orb {
⋮----
.mirai-boot-ring {
⋮----
.mirai-boot-ring.outer {
⋮----
.mirai-boot-ring.inner {
⋮----
.mirai-boot-core {
⋮----
.mirai-boot-wordmark {
⋮----
.mirai-boot-status {
⋮----
.mirai-boot-track {
⋮----
.mirai-boot-bar {
⋮----
/* Permission Gateways & Cross-Device Installer */
.gateway-panel,
⋮----
.gateway-header-row {
⋮----
.gateway-sub {
⋮----
.gateway-grant-all-btn,
⋮----
.gateway-grant-all-btn:active,
⋮----
.gateway-grid {
⋮----
.gateway-row {
⋮----
.gateway-pill {
⋮----
.gateway-pill.granted {
⋮----
.install-hint {
⋮----
.installer-scripts-hint {
⋮----
.installer-scripts-hint code {
⋮----
.install-target-body {
⋮----
.install-target-body code {
⋮----
/* Live Interactive Installer Home Page */
.installer-workspace {
⋮----
.installer-live-scroll {
⋮----
.installer-live-inner {
⋮----
.installer-live-hero {
⋮----
.installer-hero-sub {
⋮----
.installer-cta-row {
⋮----
.installer-link-btn {
⋮----
.installer-cards-grid {
⋮----
.installer-live-card {
⋮----
.installer-card-head {
⋮----
.installer-card-head h2 {
⋮----
.installer-live-card p {
⋮----
.installer-live-card code {
⋮----
.installer-card-btn {
⋮----
.installer-perms-bar {
⋮----
.installer-perms-bar h3 {
⋮----
.installer-perms-bar p {
⋮----
.installer-live-status {
⋮----
/* Auto-adjust across all screens: small mobile, tablet, landscape, notch safe areas */
.ultron-workspace {
⋮----
.installer-cards-grid {
⋮----
@media (max-width: 640px) {
⋮----
.ultron-main {
.hud-topbar {
.greeting-main {
.quick-prompts {
.quick-chip {
.settings-modal {
.installer-live-scroll {
⋮----
@media (max-height: 680px) {
⋮----
.hero-stage {
.greeting-user-badge {
⋮----
/* Professional 2x2 / 4-col grid & Creator Story section */
.installer-live-inner {
⋮----
.installer-cards-grid {
⋮----
@media (max-width: 960px) {
⋮----
.installer-cards-grid {
⋮----
@media (max-width: 560px) {
⋮----
.installer-cards-grid {
⋮----
.installer-story-card {
⋮----
.story-eyebrow {
⋮----
.installer-story-card h2 {
⋮----
.installer-story-card p {
⋮----
.story-credits-row {
⋮----
.story-credits-row strong {
````

## File: AGENT_HANDOFF.md
````markdown
# MIRAI · Complete AI Agent Handoff & Continuation Guide

Use this file to continue building **MIRAI** in **OpenCode**, **Claude Code**, **Codex**, **Cursor**, or any coding agent with zero context or quality loss.

---

## 1. What MIRAI Is
**MIRAI** is Vasu's (`devwashereXD`) autonomous AI assistant across **Web, PWA, Windows Desktop (`.exe`), and Android 5.0+ (`.apk`)**, backed by a FastAPI + NVIDIA NIM Mixture-of-Agents (MoA) engine and hosted on Cloudflare Pages (`https://mirai-81b.pages.dev/`).

## 2. Folder Layout in This Bundle
- `BACKEND/` — FastAPI v4 server (`127.0.0.1:8765`), NVIDIA NIM gateway (`mirai_nim.py`), intelligence & tools (`mirai_intelligence.py`), `tiktoken` + `bm25s` token optimizer (`mirai_token_optimizer.py`), SQLite memory (`mirai_memory.py`), Edge-TTS female voice (`mirai_tts.py`), standalone `.exe` launcher (`mirai_desktop.py`), and unit tests (`test_mirai_engine.py`).
- `UI WORK/` — React 19 + Vite frontend (`App.jsx`, `InstallerPage.jsx`, `TransformingHexOrb.jsx`, `OrbPersonaController.jsx`, `MiraiBootSplash.jsx`, `MiraiConversationModal.jsx`, `miraiCloudAgent.js`, `miraiPermissions.js`, `miraiPersonas.js`, `miraiVoice.js`, PWA `manifest.webmanifest` + `sw.js` + `mirai-icon.jpg`).
- `dev.mirai/` — Standalone copy of the **Cloudflare Pages Portfolio & Backup Site** (`install.html`, `InstallerPage.jsx`, `functions/_middleware.js`, `functions/api/agent.js`, `wrangler.toml`, `public/`).
- `android/` — Native Android 5.0+ (`minSdk 21`) WebView wrapper (`AndroidManifest.xml`, `MainActivity.java`, `mipmap-xxxhdpi/ic_launcher.jpg`).
- `installers/` — One-click Windows (`.bat` / `.ps1`) and macOS/Linux (`.sh`) setup scripts.
- `.github/workflows/` — Automated CI for `MIRAI-Windows.exe` (`build-windows-exe.yml`), `MIRAI-android5-debug.apk` (`build-mirai-apk.yml`), and `playwright.yml`.
- Root `src/` and `package.json` — Additional Vite shell and Playwright harness; `playwright.config.js` serves `UI WORK/` at port 5199.

### Verified Continuation State (2026-12-09)
- Read `AGENTS.md`; its five persona modes and orb-first rules remain authoritative. The pasted directive's request to remove personas conflicts with those explicit project rules, so personas are preserved.
- The Pages Function and `turnstile.html` are under `UI WORK/`; matching copies are kept in `dev.mirai/`. Android APK CI packages `UI WORK/dist`.
- Backend capabilities default to denied, request bodies are capped at 256 KiB, device actions require permission plus confirmation, and NVIDIA credentials are read only from server environment variables.
- FastAPI accepts loopback clients by default. Set server-side `MIRAI_API_TOKEN` to require a shared bearer token for remote HTTP/WebSocket clients; this is not per-user authentication or a rate limit. Keep public exposure disabled until tenant isolation and durable abuse controls exist.
- See `engineering/TASK_STATE.md` for tested changes, blockers, and exact next steps. This supplied source bundle has no `.git` directory, so its prior local commit history and working-tree baseline are unavailable; the canonical GitHub repository is linked above.

## 3. Backend API Contract (`127.0.0.1:8765`)
- `GET /health` — Status, `mirai-nim-moa-v4`, `skills_count`, `telemetry`, `nim_ready`.
- `POST /api/agent` & `POST /chat` — Unified reasoning + live tools (weather, news, calc, diagnostics, workspace audit).
- `GET /api/permissions` & `POST /api/permissions` — Process-local capability toggles (all default denied) + `grant_all`.
- `GET /api/tokens` — `tiktoken` + `bm25s` token optimization metrics.
- `GET /api/skills` — Indexed workspace skills + security audit summary.
- `POST /tts` — Edge-TTS MP3 synthesis with persona prosody.
- `WS /ws/ultron` — Live progress/status events; not token-by-token response streaming.

## 4. Current Status & Next Steps for Any Continuing Agent
- **Live Sites & Releases:**
  - Cloudflare Portfolio & Installer: `https://mirai-81b.pages.dev/` (Web App at `/app`)
  - GitHub Repo: `https://github.com/devwashereXD/MIRAI`
  - Windows `.exe` Release: `MIRAI-Windows.exe` (`v1.0-latest`)
  - Android 5+ `.apk` Release: `MIRAI-android5-debug.apk` (`v1.0-latest` / `v2.0`)
- **Recommended Next Upgrades:**
  1. Set `NVIDIA_API_KEY` only as a backend or Cloudflare Pages server-side secret; also configure Turnstile site/secret keys before cloud inference.
  2. Implement end-to-end token streaming from the backend into `App.jsx`; the current WebSocket emits progress/status events, not token deltas.
````

## File: AGENTS.md
````markdown
# AGENTS.md — MIRAI Continuation Rules (OpenCode / Codex / Any AI Agent)

Read `AGENT_HANDOFF.md` before making changes.

## Creator & Vision
- Creator: **Vasu** (`devwashereXD`, GitHub: `https://github.com/devwashereXD/MIRAI`)
- Live Cloudflare Portfolio & Backup Site: `https://mirai-81b.pages.dev/` (Web App at `/app`)

## Non-Negotiable UI & Product Rules
1. **Single Signature Orb:** Use `TransformingHexOrb` (`UI WORK/src/components/TransformingHexOrb.jsx`) everywhere. Do NOT re-introduce `SingularityOrb` or `FieryOrb` into the website.
2. **Classic Orb-First Interface:** Keep the clean obsidian-glass layout (`red`, `blue`, `fusion` themes), custom 5px dark-glass scrollbars, `.subtle-click-ripple`, and GPU-composited transitions. Never expose developer jargon in the primary UI.
3. **5 Persona Modes:** `casual` (default), `kawaii`, `sarcastic`, `logical`, `professional` — switched by holding the orb (`OrbPersonaController.jsx`), affecting replies and Edge-TTS prosody.
4. **No Irrelevant Fallbacks:** Never return off-topic Wikipedia articles for greetings, daily planning, or general prompts.
5. **Proactive Permissions:** App must ask for Microphone, Location, Notifications, and Accessibility/Device Control (`App.jsx` + `miraiPermissions.js` + `android/`).
6. **Responsive All-Screen:** Preserve `env(safe-area-inset-*)` and mobile/tablet/desktop breakpoints in `UI WORK/src/index.css`.

## Commands
- **Backend tests:** `cd BACKEND && .\venv\Scripts\python -m unittest -v test_mirai_engine.py`
- **Backend server:** `cd BACKEND && .\venv\Scripts\uvicorn server:app --host 127.0.0.1 --port 8765`
- **Frontend lint & build:** `cd "UI WORK" && npm run lint && npm run build`
- **Frontend dev:** `cd "UI WORK" && npm run dev`

## Current Security Baseline (2026-12-09)
- Backend capability flags default to **denied**; tests opt in explicitly. Keep workspace, network, telemetry, and device actions behind their matching permission.
- Backend HTTP bodies are capped at 256 KiB. NVIDIA keys are server-side only (`NVIDIA_API_KEY` / `NVIDIA_NIM_API_KEY`); do not restore browser key fields or `X-Nvidia-Key` forwarding.
- Device actions require both `device_control` permission and explicit confirmation. Keep Android WebView native messaging restricted to the appassets origin and main frame.
- FastAPI access is loopback-only by default. `MIRAI_API_TOKEN` enables remote access behind one shared bearer token; it does not provide user identity, tenant isolation, or durable rate limiting. Do not expose the backend publicly until those controls are designed and verified. CORS and Turnstile are not authentication or a durable rate limiter.
- Current findings, checks, deployment prerequisites, and resumable work are tracked in `docs/SECURITY_AUDIT.md`, `docs/TEST_RESULTS.md`, and `engineering/TASK_STATE.md`.
````

## File: playwright.config.js
````javascript

````

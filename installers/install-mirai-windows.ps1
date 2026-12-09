param(
  [ValidateSet("menu", "windows", "pwa", "webapp", "apk")]
  [string]$Target = "menu"
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RootDir "BACKEND"
$UiDir = Join-Path $RootDir "UI WORK"

function Install-WindowsApp {
  Write-Host "`n[Windows Desktop] Installing MIRAI..." -ForegroundColor Cyan
  $py = Get-Command python -ErrorAction SilentlyContinue
  if (-not $py) { throw "Python 3.10+ is required. Install Python from https://python.org and re-run." }
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { throw "Node.js 18+ is required. Install Node.js from https://nodejs.org and re-run." }

  Set-Location $BackendDir
  if (-not (Test-Path "venv")) {
    Write-Host "[1/4] Creating Python virtual environment..."
    python -m venv venv
  }
  Write-Host "[2/4] Installing MIRAI backend packages..."
  & ".\venv\Scripts\python.exe" -m pip install --upgrade pip
  & ".\venv\Scripts\pip.exe" install -r requirements.txt

  Set-Location $UiDir
  Write-Host "[3/4] Installing UI dependencies and building MIRAI..."
  npm install
  npm run build

  Write-Host "[4/4] Creating Desktop shortcut..."
  $LaunchBat = Join-Path $RootDir "installers\launch-mirai.bat"
  $BatContent = @"
@echo off
cd /d "$BackendDir"
start "MIRAI Backend" /min cmd /c "venv\Scripts\uvicorn.exe server:app --host 127.0.0.1 --port 8765"
cd /d "$UiDir"
start "MIRAI UI" /min cmd /c "npm run preview -- --port 5173 --host 127.0.0.1"
timeout /t 2 /nobreak >nul
start http://localhost:5173/
"@
  Set-Content -Path $LaunchBat -Value $BatContent -Encoding ASCII

  $Desktop = [Environment]::GetFolderPath("Desktop")
  $ShortcutPath = Join-Path $Desktop "MIRAI.lnk"
  $WshShell = New-Object -ComObject WScript.Shell
  $Shortcut = $WshShell.CreateShortcut($ShortcutPath)
  $Shortcut.TargetPath = $LaunchBat
  $Shortcut.WorkingDirectory = $RootDir
  $Shortcut.Description = "Launch MIRAI Autonomous AI"
  $Shortcut.Save()
  Write-Host "Installed! Launch MIRAI from your Desktop shortcut." -ForegroundColor Green
}

function Start-WebOrPwa([string]$ModeName) {
  Write-Host "`n[$ModeName] Preparing MIRAI Web & PWA server..." -ForegroundColor Cyan
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { throw "Node.js 18+ is required." }
  Set-Location $UiDir
  if (-not (Test-Path "node_modules")) { npm install }
  if (-not (Test-Path "dist")) { npm run build }
  Write-Host "Opening http://localhost:5173/..." -ForegroundColor Green
  if ($ModeName -eq "PWA") {
    Write-Host "Tip: In Chrome or Edge, click the Install icon in the address bar (or Customize & Security -> Install MIRAI)." -ForegroundColor Yellow
  }
  Start-Process "http://localhost:5173/"
  npm run preview -- --port 5173 --host 127.0.0.1
}

function Show-ApkSetup {
  Write-Host "`n[Android 5+ APK] MIRAI Android 5.0+ (API 21+) Packaging" -ForegroundColor Cyan
  Write-Host "Option A (Easiest - Cloud Build via GitHub Actions):"
  Write-Host "  1. Push this repository to GitHub (workflow .github/workflows/build-mirai-apk.yml is included)."
  Write-Host "  2. Open your repo -> Actions -> Build MIRAI Android 5+ APK -> Download 'MIRAI-android5-debug-apk'."
  Write-Host ""
  Write-Host "Option B (Local Android SDK Build):"
  Write-Host "  cd `"$UiDir`""
  Write-Host "  npm run build -- --base ./"
  Write-Host "  cd `"$RootDir\android`""
  Write-Host "  gradle assembleDebug"
  Write-Host "  APK: android\app\build\outputs\apk\debug\app-debug.apk"
  Write-Host "  (Requires JDK 17 + Android SDK; the web bundle is staged into app/src/main/assets/public)"
}

if ($Target -eq "menu") {
  Write-Host "==========================================" -ForegroundColor Cyan
  Write-Host "      MIRAI Unified Custom Installer      " -ForegroundColor Cyan
  Write-Host "==========================================" -ForegroundColor Cyan
  Write-Host "Choose which target you want to install:"
  Write-Host "  [1] Windows Desktop App (Backend + UI + Desktop Shortcut)"
  Write-Host "  [2] PWA (Installable Chrome / Edge / Mobile App)"
  Write-Host "  [3] Web App (Local Preview / Browser Mode)"
  Write-Host "  [4] Android 5+ APK (Cloud CI Build / Local Capacitor)"
  $choice = Read-Host "`nEnter 1, 2, 3, or 4"
  switch ($choice) {
    "1" { Install-WindowsApp }
    "2" { Start-WebOrPwa "PWA" }
    "3" { Start-WebOrPwa "Web App" }
    "4" { Show-ApkSetup }
    default { Write-Host "Invalid choice. Re-run and enter 1-4." -ForegroundColor Red }
  }
} elseif ($Target -eq "windows") {
  Install-WindowsApp
} elseif ($Target -eq "pwa") {
  Start-WebOrPwa "PWA"
} elseif ($Target -eq "webapp") {
  Start-WebOrPwa "Web App"
} elseif ($Target -eq "apk") {
  Show-ApkSetup
}

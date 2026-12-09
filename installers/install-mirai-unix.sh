#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$ROOT_DIR/BACKEND"
UI_DIR="$ROOT_DIR/UI WORK"

echo "=== MIRAI Cross-Platform Installer (macOS / Linux) ==="

command -v python3 >/dev/null 2>&1 || { echo "Python 3.10+ is required."; exit 1; }
command -v node >/dev/null 2>&1 || { echo "Node.js 18+ is required."; exit 1; }

cd "$BACKEND_DIR"
if [ ! -d "venv" ]; then
  echo "[1/4] Creating Python virtual environment..."
  python3 -m venv venv
fi
echo "[2/4] Installing MIRAI backend dependencies..."
./venv/bin/python -m pip install --upgrade pip
./venv/bin/pip install -r requirements.txt

cd "$UI_DIR"
echo "[3/4] Installing UI dependencies and building MIRAI..."
npm install
npm run build

LAUNCHER="$ROOT_DIR/installers/launch-mirai.sh"
cat > "$LAUNCHER" <<EOF
#!/usr/bin/env bash
cd "$BACKEND_DIR" && ./venv/bin/uvicorn server:app --host 127.0.0.1 --port 8765 &
BACK_PID=\$!
cd "$UI_DIR" && npm run preview -- --port 5173 --host &
UI_PID=\$!
sleep 2
if command -v open >/dev/null 2>&1; then
  open "http://localhost:5173/"
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:5173/"
fi
trap "kill \$BACK_PID \$UI_PID 2>/dev/null || true" EXIT
wait
EOF
chmod +x "$LAUNCHER"

OS_NAME="$(uname -s)"
if [ "$OS_NAME" = "Darwin" ]; then
  DESKTOP_CMD="$HOME/Desktop/MIRAI.command"
  cp "$LAUNCHER" "$DESKTOP_CMD"
  chmod +x "$DESKTOP_CMD"
  echo "[4/4] Created macOS Desktop launcher: $DESKTOP_CMD"
elif [ "$OS_NAME" = "Linux" ]; then
  APPS_DIR="$HOME/.local/share/applications"
  mkdir -p "$APPS_DIR"
  cat > "$APPS_DIR/mirai.desktop" <<EOF
[Desktop Entry]
Name=MIRAI
Comment=MIRAI Autonomous AI Workspace
Exec=$LAUNCHER
Terminal=true
Type=Application
Categories=Utility;Development;
EOF
  echo "[4/4] Created Linux desktop entry: $APPS_DIR/mirai.desktop"
fi

echo "MIRAI installation complete!"

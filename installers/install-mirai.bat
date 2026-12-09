@echo off
setlocal
powershell -ExecutionPolicy Bypass -File "%~dp0install-mirai-windows.ps1"
if errorlevel 1 (
  echo.
  echo Installation encountered an error. Press any key to exit.
  pause >nul
)

@echo off
setlocal
echo [LitSift] Stopping PyMuPDF4LLM local helper...

:: 1. Try graceful HTTP shutdown via /shutdown endpoint
powershell -NoProfile -Command "try { $null = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/shutdown' -Method Post -TimeoutSec 2 -ErrorAction Stop; Write-Host '[LitSift] Helper server stopped gracefully.' } catch { exit 1 }" >nul 2>&1
if %ERRORLEVEL% equ 0 goto done

:: 2. Fallback: Terminate any process bound to port 8765
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8765" ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)

:done
echo [LitSift] Helper stopped.

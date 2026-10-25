@echo off
setlocal
echo [LitSift] Unregistering litsift:// custom protocol...
reg delete "HKCU\Software\Classes\litsift" /f >nul 2>&1
if %ERRORLEVEL% equ 0 (
    echo [LitSift] Successfully unregistered litsift:// protocol handler.
) else (
    echo [LitSift] Protocol handler was not registered or already removed.
)

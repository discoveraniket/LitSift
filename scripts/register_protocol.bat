@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
set "SILENT_VBS=%SCRIPT_DIR%start_helper_silent.vbs"

echo [LitSift] Registering litsift:// custom protocol (headless) for current user...
reg add "HKCU\Software\Classes\litsift" /v "" /t REG_SZ /d "URL:LitSift Protocol" /f >nul
reg add "HKCU\Software\Classes\litsift" /v "URL Protocol" /t REG_SZ /d "" /f >nul
reg add "HKCU\Software\Classes\litsift\shell\open\command" /v "" /t REG_SZ /d "wscript.exe \"%SILENT_VBS%\" \"%%1\"" /f >nul

if %ERRORLEVEL% equ 0 (
    echo [LitSift] Successfully registered litsift:// protocol handler in headless mode!
    echo Clicking "Launch Parser (1-Click)" in LitSift will now automatically start the local helper silently in the background.
) else (
    echo [ERROR] Failed to register protocol handler.
)

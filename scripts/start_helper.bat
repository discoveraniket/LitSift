@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
set "ROOT_DIR=%SCRIPT_DIR%.."
set "PYTHON_EXE="
set "PYTHONW_EXE="

:: 1. Check existing virtual environments
if exist "%SCRIPT_DIR%helper\.venv\Scripts\pythonw.exe" (
    set "PYTHONW_EXE=%SCRIPT_DIR%helper\.venv\Scripts\pythonw.exe"
    set "PYTHON_EXE=%SCRIPT_DIR%helper\.venv\Scripts\python.exe"
) else if exist "%SCRIPT_DIR%pdf_eval\.venv\Scripts\pythonw.exe" (
    set "PYTHONW_EXE=%SCRIPT_DIR%pdf_eval\.venv\Scripts\pythonw.exe"
    set "PYTHON_EXE=%SCRIPT_DIR%pdf_eval\.venv\Scripts\python.exe"
) else if exist "%ROOT_DIR%\experiments\pdf_parser_eval\.venv\Scripts\pythonw.exe" (
    set "PYTHONW_EXE=%ROOT_DIR%\experiments\pdf_parser_eval\.venv\Scripts\pythonw.exe"
    set "PYTHON_EXE=%ROOT_DIR%\experiments\pdf_parser_eval\.venv\Scripts\python.exe"
)

:: 2. Fallback to system python if venv not found
if "%PYTHONW_EXE%"=="" (
    where pythonw >nul 2>&1
    if %ERRORLEVEL% equ 0 (
        set "PYTHONW_EXE=pythonw"
        set "PYTHON_EXE=python"
    ) else (
        where python >nul 2>&1
        if %ERRORLEVEL% equ 0 (
            set "PYTHON_EXE=python"
            set "PYTHONW_EXE=python"
        ) else (
            echo [ERROR] Python not found. Please install Python 3.10+ or set up the virtual environment.
            exit /b 1
        )
    )
)

:: 3. Check for foreground switch (--foreground or -f)
if "%1"=="--foreground" goto run_foreground
if "%1"=="-f" goto run_foreground

:: 4. Headless mode (default): Launch detached via pythonw without keeping a console window
start "" "%PYTHONW_EXE%" "%SCRIPT_DIR%helper\server.py"
exit /b 0

:run_foreground
echo [LitSift] Starting PyMuPDF4LLM local helper on http://127.0.0.1:8765 (foreground mode)...
title LitSift PDF Helper
"%PYTHON_EXE%" "%SCRIPT_DIR%helper\server.py"

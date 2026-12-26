@echo off
setlocal EnableExtensions

title PlanMyDay AI - Workshop Launcher
cd /d "%~dp0"

echo.
echo ===========================================================
echo   PlanMyDay AI
echo   "Don't just plan your day. Create an experience."
echo ===========================================================
echo.

REM 1. Locate Python (needs ONLY Python installed!)
set "PY_CMD="
where py >nul 2>nul
if %ERRORLEVEL%==0 (
    py -3 --version >nul 2>nul
    if %ERRORLEVEL%==0 set "PY_CMD=py -3"
)
if not defined PY_CMD (
    where python >nul 2>nul
    if %ERRORLEVEL%==0 (
        python --version >nul 2>nul
        if %ERRORLEVEL%==0 set "PY_CMD=python"
    )
)
if not defined PY_CMD (
    echo [ERROR] Python was not found on this computer.
    echo Please install Python 3.11, 3.12, or 3.13 from:
    echo   https://www.python.org/downloads/
    echo IMPORTANT: Tick "Add python.exe to PATH" during installation.
    echo.
    pause
    exit /b 1
)

echo [1/5] Using Python:
%PY_CMD% --version

REM 2. Create .env from .env.example on first run (Demo Mode works with no key!)
if not exist ".env" (
    if exist ".env.example" (
        copy /Y ".env.example" ".env" >nul
        echo [2/5] Created .env from .env.example (Demo Mode ready — add GEMINI_API_KEY anytime).
    )
) else (
    echo [2/5] Found existing .env configuration.
)

REM 3. Create virtual environment inside backend\.venv
if not exist "backend\.venv\Scripts\python.exe" (
    echo [3/5] Creating virtual environment (first run only)...
    %PY_CMD% -m venv "backend\.venv"
    if %ERRORLEVEL% neq 0 (
        echo [ERROR] Failed to create virtual environment.
        pause
        exit /b 1
    )
) else (
    echo [3/5] Virtual environment ready.
)

set "VENV_PY=%~dp0backend\.venv\Scripts\python.exe"

REM 4. Install core backend dependencies once (cached via stamp file)
if not exist "backend\.venv\.core_installed" (
    echo [4/5] Installing Python packages (first run only, may take 1-3 minutes)...
    "%VENV_PY%" -m pip install --upgrade pip >nul 2>nul
    "%VENV_PY%" -m pip install -r "backend\requirements.txt"
    if %ERRORLEVEL% neq 0 (
        echo [ERROR] Failed to install Python packages. Check your internet connection.
        pause
        exit /b 1
    )
    echo ok>"backend\.venv\.core_installed"
) else (
    echo [4/5] Core Python packages already installed.
)

REM Optional: rebuild frontend ONLY if --build-frontend flag is passed
if /I "%~1"=="--build-frontend" (
    where npm.cmd >nul 2>nul
    if %ERRORLEVEL%==0 (
        echo [OPT] Rebuilding React frontend...
        pushd frontend
        call npm.cmd install && call npm.cmd run build
        popd
    ) else (
        echo [WARN] npm not found; serving prebuilt frontend\dist instead.
    )
)

REM Optional: install local Hugging Face neural ML models ONLY if --install-ml flag is passed
if /I "%~1"=="--install-ml" (
    echo [OPT] Installing optional Hugging Face ML packages (torch, transformers, sentence-transformers)...
    "%VENV_PY%" -m pip install -r "backend\requirements-ml.txt"
)

if not exist "frontend\dist\index.html" (
    echo [WARN] frontend\dist\index.html not found!
    echo Run "start.bat --build-frontend" with Node.js installed, or check the README.
)

REM 5. Launch FastAPI serving both API + prebuilt React SPA on http://127.0.0.1:8000
echo.
echo [5/5] Starting PlanMyDay AI on http://127.0.0.1:8000
echo       Press Ctrl+C in this window to stop the server.
echo       API docs: http://127.0.0.1:8000/docs
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:8000"
pushd backend
"%VENV_PY%" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
popd

endlocal

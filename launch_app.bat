@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
echo Starting Sticker Maker...

set "PY_EXE="

rem 1. User-local Python installations
for /d %%D in ("%LOCALAPPDATA%\Programs\Python\Python3*") do (
    if exist "%%~fD\python.exe" (
        "%%~fD\python.exe" -c "import sys" >nul 2>&1
        if !errorlevel! equ 0 (
            set "PY_EXE=%%~fD\python.exe"
            goto :found_py
        )
    )
)

rem 2. python on PATH
python -c "import sys" >nul 2>&1
if %errorlevel% equ 0 ( set "PY_EXE=python" & goto :found_py )

rem 3. py launcher
py -3 -c "import sys" >nul 2>&1
if %errorlevel% equ 0 ( set "PY_EXE=py -3" & goto :found_py )

echo ERROR: Python 3 not found. Please install it from https://python.org
pause
exit /b 1

:found_py
echo Using: %PY_EXE%
echo.

rem Install / upgrade dependencies
echo Installing dependencies...
%PY_EXE% -m pip install -q -r "%~dp0requirements.txt"
if %errorlevel% neq 0 (
    echo WARNING: Some packages may not have installed correctly.
)
echo.

rem Check for .env
if not exist "%~dp0.env" (
    echo WARNING: No .env file found.
    echo Please copy .env.example to .env and add your ROBOFLOW_API_KEY.
    echo.
)

rem Launch
%PY_EXE% "%~dp0server.py"
if %errorlevel% neq 0 (
    echo.
    echo Server exited with an error.
    pause
)

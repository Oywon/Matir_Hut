@echo off
setlocal
cd /d "%~dp0"
if exist ".venv\avatar\PIL" set "PYTHONPATH=%CD%\.venv\avatar;%PYTHONPATH%"
if not exist "dist\index.html" (
  call npm.cmd run build
  if errorlevel 1 goto failed
)
python tools\local_app.py
if errorlevel 1 goto failed
exit /b 0
:failed
echo See README.md for local prerequisites.
pause
exit /b 1

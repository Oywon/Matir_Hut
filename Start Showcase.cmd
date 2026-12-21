@echo off
setlocal
cd /d "%~dp0" || exit /b 1
echo Demo login: http://127.0.0.1:4187/login
echo Username and password: 123456
call "Start Matir Hat.cmd"

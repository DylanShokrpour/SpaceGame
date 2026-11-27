@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PYTHON=py -3"
py -3 -V >nul 2>&1
if errorlevel 1 set "PYTHON=python"
%PYTHON% -u launch.py
if errorlevel 1 pause

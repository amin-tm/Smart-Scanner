@echo off
setlocal
cd /d "%~dp0"
title ScanLite - Build Windows installer
call npm ci
if errorlevel 1 goto :error
call npm run dist:win
if errorlevel 1 goto :error
echo ScanLite installer is ready in release.
pause
exit /b 0
:error
echo Build failed. See the errors above.
pause
exit /b 1

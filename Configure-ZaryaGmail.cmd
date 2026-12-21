@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Configure-ZaryaGmail.ps1"
echo.
pause

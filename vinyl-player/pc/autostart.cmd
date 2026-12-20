@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Start the service at Windows logon: "autostart.cmd" = on, "autostart.cmd off" = off
node run.mjs --autostart %1
echo.
pause

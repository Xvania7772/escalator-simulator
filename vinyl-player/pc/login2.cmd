@echo off
chcp 65001 >nul
cd /d "%~dp0"
node run.mjs --login2
pause

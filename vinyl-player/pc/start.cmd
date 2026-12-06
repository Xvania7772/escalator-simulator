@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Vinyl archives
node run.mjs
echo.
pause

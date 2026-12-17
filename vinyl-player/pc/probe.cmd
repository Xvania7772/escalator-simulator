@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Vinyl probe
rem Разведка канала-кандидата: probe.cmd FLAC_musicforthesoul (без имени — спросит)
set CH=%1
if "%CH%"=="" set /p CH=Канал (например FLAC_musicforthesoul): 
node probe.mjs %CH%
echo.
pause

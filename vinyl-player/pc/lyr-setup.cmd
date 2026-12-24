@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Vinyl lyrics setup
rem Python 3.12 + models for lyrics timing (about 12 GB on disk). Everything goes into the lyr folder; delete it to uninstall.
rem torch must be the CUDA 12.8 build: RTX 50 needs it, and Whisper needs cublas64_12.dll from it
if not exist lyr mkdir lyr
py -3.12 --version >nul 2>nul || winget install -e --id Python.Python.3.12 --accept-source-agreements --accept-package-agreements
if not exist lyr\venv\Scripts\python.exe py -3.12 -m venv lyr\venv
if not exist lyr\venv\Scripts\python.exe (echo Python 3.12 not found - open a new window and run again & goto end)
set PY=lyr\venv\Scripts\python.exe
%PY% -m pip install --upgrade pip
%PY% -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128 || goto end
%PY% -m pip install demucs==4.1.0 faster-whisper==1.2.1 "onnx-asr[cpu,hub]==0.13.0" || goto end
set PYTHONUTF8=1
set HF_HUB_DISABLE_TELEMETRY=1
set HF_HOME=%~dp0lyr\models\hf
set TORCH_HOME=%~dp0lyr\models\torch
%PY% lyr.py --warm
:end
echo.
pause

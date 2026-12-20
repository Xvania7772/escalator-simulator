@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Vinyl service
rem Turn off QuickEdit in this window: a stray click puts it into "Select" mode and Windows freezes the script until Esc
powershell -NoProfile -ExecutionPolicy Bypass -Command "$k=Add-Type -Name K -Namespace W -PassThru -MemberDefinition '[DllImport(\"kernel32.dll\")]public static extern IntPtr GetStdHandle(int h);[DllImport(\"kernel32.dll\")]public static extern bool GetConsoleMode(IntPtr h,out uint m);[DllImport(\"kernel32.dll\")]public static extern bool SetConsoleMode(IntPtr h,uint m);';$h=$k::GetStdHandle(-10);$m=0;[void]$k::GetConsoleMode($h,[ref]$m);[void]$k::SetConsoleMode($h,(($m -band (-bnot 0x40)) -bor 0x80))" 2>nul
:loop
node run.mjs --service
rem 3 = already running in another window: just close. Other errors: restart in 10 min (no "press any key" windows left behind)
if errorlevel 3 goto end
if errorlevel 1 (echo. & echo Error - restarting in 10 minutes. Close this window to stop. & timeout /t 600 /nobreak >nul & goto loop)
:end

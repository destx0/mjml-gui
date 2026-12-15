@echo off
rem mahMail render worker: real Classic Outlook renders for mahMail in this PC's browser.
rem Nothing to install, no token. Listens on http://127.0.0.1:24818 (this PC only).
rem   start-outlook-worker.bat
rem   start-outlook-worker.bat -WordWorkers 6 -NoOutlook
rem   start-outlook-worker.bat -SelfTest           (render a sample with Word and open it)
setlocal
cd /d "%~dp0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -STA -File "%~dp0mahmail-worker.ps1" %*
if errorlevel 1 pause
endlocal

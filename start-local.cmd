@echo off
setlocal
cd /d "%~dp0"
set "NODE=node.exe"
where node.exe >nul 2>&1
if errorlevel 1 set "NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "dist\index.html" (
 echo Run pnpm install and pnpm build first.
 pause
 exit /b 1
)
"%NODE%" node_modules\vite\bin\vite.js preview --host 127.0.0.1 --port 5197 --open
if errorlevel 1 pause

@echo off
setlocal
cd /d "%~dp0"
set "NODE=node.exe"
where node.exe >nul 2>&1
if errorlevel 1 set "NODE="
if exist "dist\InsightFlow.html" (
 start "" "%~dp0dist\InsightFlow.html"
 exit /b 0
)
if not exist "dist\index.html" (
 echo Run pnpm install and pnpm build first.
 pause
 exit /b 1
)
if not defined NODE (
 echo Install Node.js 24 or open the portable HTML file.
 pause
 exit /b 1
)
"%NODE%" node_modules\vite\bin\vite.js preview --host 127.0.0.1 --port 5197 --open
if errorlevel 1 pause

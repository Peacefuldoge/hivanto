@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Hivantoji Setup
where git >nul 2>nul || goto prerequisites
where npm >nul 2>nul || goto prerequisites
node -e "const [m,n]=process.versions.node.split('.').map(Number);process.exit(m>22||m===22&&n>=16?0:1)" || goto prerequisites
set "HV_DIR=%LOCALAPPDATA%\Hivantoji\app"
set "HV_URL=https://github.com/Peacefuldoge/hivantoji.git"
if not exist "%HV_DIR%" git clone --branch main -- "%HV_URL%" "%HV_DIR%"
if errorlevel 1 goto failed
pushd "%HV_DIR%" || goto failed
git remote get-url origin | findstr /l /x /c:"%HV_URL%" >nul || goto failed
git branch --show-current | findstr /x main >nul || goto failed
git status --porcelain >nul || goto failed
for /f "delims=" %%A in ('git status --porcelain') do goto failed
node bin/hivantoji.mjs --version | findstr /l /x /c:"2.5.2" >nul || node bin/hivantoji.mjs update
if errorlevel 1 goto failed
node bin/hivantoji.mjs setup
if errorlevel 1 goto failed
echo Setup complete. To start a new workspace run node bin/hivantoji.mjs project new in the installation directory. Restart connected AI clients when idle.
pause
exit /b 0
:prerequisites
echo Please install Git and Node.js 22.16+ with npm, then run this file again.
pause
exit /b 1
:failed
echo Setup cancelled or incomplete. Check the network, installation directory and client registration.
pause
exit /b 1

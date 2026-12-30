@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Hivanto Setup
where git >nul 2>nul || goto prerequisites
where npm >nul 2>nul || goto prerequisites
node -e "const [m,n]=process.versions.node.split('.').map(Number);process.exit(m>22||m===22&&n>=16?0:1)" || goto prerequisites
set "HV_DIR=%LOCALAPPDATA%\Hivanto\app"
set "HV_URL=https://github.com/Peacefuldoge/hivanto.git"
if not exist "%HV_DIR%" git clone --branch main -- "%HV_URL%" "%HV_DIR%"
if errorlevel 1 goto failed
pushd "%HV_DIR%" || goto failed
git remote get-url origin | findstr /l /x /c:"%HV_URL%" >nul || goto failed
git branch --show-current | findstr /x main >nul || goto failed
git status --porcelain >nul || goto failed
for /f "delims=" %%A in ('git status --porcelain') do goto failed
echo Select a trusted Git project. Setup will preserve existing grants and register detected AI clients.
powershell.exe -NoProfile -STA -Command "Add-Type -AssemblyName System.Windows.Forms; $d=New-Object Windows.Forms.FolderBrowserDialog; $d.Description='Choose a trusted Git repository for Hivanto'; if($d.ShowDialog() -ne 'OK'){exit 2}; node bin/hivanto.mjs setup --root $d.SelectedPath; exit $LASTEXITCODE"
if errorlevel 1 goto failed
echo Setup complete. Restart connected AI clients when idle.
pause
exit /b 0
:prerequisites
echo Please install Git and Node.js 22.16+ with npm, then run this file again.
pause
exit /b 1
:failed
echo Setup cancelled or incomplete. Check the project, network, installation directory and client registration.
pause
exit /b 1

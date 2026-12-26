@echo off
chcp 65001 >nul
cd /d "%~dp0.."
where node >nul 2>nul
if errorlevel 1 (
  echo 此扫码工具需要 Node.js 20 或更高版本。也可直接打开在线版。
  pause
  exit /b 1
)
node build.cjs && node tools\phone.cjs
if errorlevel 1 pause

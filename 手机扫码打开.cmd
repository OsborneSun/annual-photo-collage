@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 此扫码工具需要 Node.js 18 或更高版本。也可直接在电脑浏览器打开年度照片拼图.html。
  pause
  exit /b 1
)
node tools\phone.cjs
if errorlevel 1 pause

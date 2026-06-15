@echo off
chcp 65001 >nul
title 🃏 皇家21点 - 服务器

echo.
echo ╔══════════════════════════════════════╗
echo ║     🃏 皇家21点 - 多人联机        ║
echo ║        服务器启动中...             ║
echo ╚══════════════════════════════════════╝
echo.

:: 1. 启动 Node 服务器
echo [1/3] 启动游戏服务器...
start "21点服务器" /MIN node "%~dp0server\index.js"
timeout /t 4 /nobreak >nul

:: 验证服务器
curl -s -o nul http://localhost:3000/ 2>nul
if %errorlevel% neq 0 (
    echo ❌ 服务器启动失败！
    pause
    exit /b 1
)
echo ✅ 服务器已就绪

:: 2. 启动公网隧道
echo [2/3] 启动公网隧道...
start "隧道" /MIN ssh -o ServerAliveInterval=30 -o StrictHostKeyChecking=no -R 80:localhost:3000 serveo.net
timeout /t 8 /nobreak >nul

:: 3. 打开游戏页面
echo [3/3] 打开游戏页面...
start http://localhost:3000

echo.
echo ╔══════════════════════════════════════╗
echo ║  ✅ 服务器已启动！                 ║
echo ║                                    ║
echo ║  本地: http://localhost:3000       ║
echo ║  公网: 看上方隧道输出             ║
echo ║                                    ║
echo ║  ⚠️ 关闭此窗口会停止服务          ║
echo ╚══════════════════════════════════════╝
echo.
pause

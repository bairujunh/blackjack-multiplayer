@echo off
chcp 65001 >nul
title 皇家21点 - 服务守护 🃏

:START
echo ========================================
echo 🃏 皇家21点服务器启动中...
echo 时间: %date% %time%
echo ========================================

:: 启动 Node 服务器
echo 🔧 启动游戏服务器...
start "BlackjackServer" /MIN node "%~dp0server\index.js"

:: 等待服务器就绪
timeout /t 5 /nobreak >nul

:: 启动隧道
echo 🌐 启动公网隧道...
start "Tunnel" /MIN ssh -i %USERPROFILE%\.ssh\blackjack_serveo -o ServerAliveInterval=30 -o StrictHostKeyChecking=no -R blackjack-bai:80:localhost:3000 serveo.net

echo ✅ 服务已启动！
echo 📋 隧道URL每5分钟自动检查，如断开会自动重连...
echo.
echo ⚠️ 关闭此窗口会停止所有服务！

:: 每5分钟检查服务器是否还在
:LOOP
timeout /t 300 /nobreak >nul
curl -s -o nul -w "%%{http_code}" http://localhost:3000/ 2>nul | find "200" >nul
if %errorlevel% neq 0 (
    echo [%time%] ⚠️ 服务器无响应，重启中...
    taskkill /FI "WINDOWTITLE eq BlackjackServer" /F 2>nul
    start "BlackjackServer" /MIN node "%~dp0server\index.js"
)
goto LOOP

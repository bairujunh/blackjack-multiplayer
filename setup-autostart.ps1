# 皇家21点 - 开机自启配置
# 右键此文件 → "使用 PowerShell 运行"

$scriptPath = "$PSScriptRoot\start-server.bat"
$taskName = "RoyalBlackjackServer"

# 删除旧任务（如果存在）
schtasks /Delete /TN $taskName /F 2>$null

# 创建新任务：用户登录时自动启动
schtasks /Create /F /TN $taskName /SC ONLOGON /TR "`"$scriptPath`"" /RL HIGHEST /IT

Write-Host "============================================" -ForegroundColor Green
Write-Host "✅ 开机自启已配置！" -ForegroundColor Yellow
Write-Host "任务名称: $taskName" -ForegroundColor White
Write-Host "下次开机时自动启动21点服务器" -ForegroundColor Gray
Write-Host "============================================" -ForegroundColor Green

# 手动启动一次
Write-Host "现在启动服务器..." -ForegroundColor Yellow
Start-Process -FilePath "cmd.exe" -ArgumentList "/c `"$scriptPath`"" -WindowStyle Minimized

Write-Host "✅ 服务器启动中，稍等5秒..." -ForegroundColor Yellow
Start-Sleep -Seconds 5

Write-Host "访问 http://localhost:3000 打开游戏" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Green
pause

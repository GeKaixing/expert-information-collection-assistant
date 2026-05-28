@echo off
chcp 65001 >nul
title 达人查重桥接服务

echo ========================================
echo   达人查重桥接服务 - Windows启动器
echo ========================================
echo.
echo 正在启动桥接服务...
echo.

:: 获取脚本所在目录
set SCRIPT_DIR=%~dp0

:: 启动PowerShell桥接服务
start /B /MIN "" powershell.exe -ExecutionPolicy Bypass -WindowStyle Hidden -File "%SCRIPT_DIR%bridge-server-win.ps1"

:: 等待服务启动
timeout /t 3 /nobreak >nul

:: 检查服务是否启动
powershell -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8899/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { Write-Host '✅ 桥接服务已启动' -ForegroundColor Green; exit 0 } else { exit 1 } } catch { exit 1 }"

if %errorlevel% equ 0 (
    echo ✅ 服务健康检查通过！
    echo.
    echo 其他同事浏览器已可连接到此服务
    echo 地址: http://DESKTOP-Q9BFRBI:8899/
    echo.
    echo 注意: 首次启动会弹出Windows防火墙提示，
    echo 请点击 "允许访问" 以让其他电脑连接。
) else (
    echo ⚠️ 服务可能还在启动中，请手动验证：
    echo    http://127.0.0.1:8899/health
    echo.
    echo 如果启动失败，右键以管理员身份运行：
    echo    %SCRIPT_DIR%bridge-server-win.ps1
)

echo.
echo 服务进程在后台运行，关闭此窗口不影响服务。
echo 如需停止服务，请打开任务管理器结束
echo powershell.exe 进程中带 bridge-server 的条目。
echo.
pause

<#
.SYNOPSIS
达人查重桥接服务 - Windows PowerShell 原生版
直接在 Windows 上运行，不依赖 WSL 端口转发
其他同事的浏览器扩展通过 background.js 连接到此服务

用法（任选一种）:
  方式A: 右键 -> 使用 PowerShell 运行
  方式B: powershell -ExecutionPolicy Bypass -File "C:\Users\admin\Desktop\达人信息采集助手\bridge-server-win.ps1"

首次运行会弹出 Windows 防火墙提示，请点击"允许访问"。
之后在任务栏保留 PowerShell 窗口即可。
#>

$port = 8899
$cachePath = "C:\Users\admin\Desktop\talent_cache.json"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  达人查重桥接服务 (Windows PowerShell版)" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "端口: $port"
Write-Host "缓存: $cachePath"
Write-Host ""
Write-Host "其他同事的浏览器 extension 地址:" -ForegroundColor Yellow
Write-Host "  http://DESKTOP-Q9BFRBI:$port/health" -ForegroundColor Yellow
Write-Host ""
Write-Host "⚠️  首次运行会弹出防火墙提示，请点击"允许访问"" -ForegroundColor Yellow
Write-Host "⚠️  保持此窗口打开，最小化即可" -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Cyan

# 尝试添加防火墙规则 (静默，忽略权限错误)
try {
    $rule = Get-NetFirewallRule -DisplayName "TalentBridge-8899" -ErrorAction SilentlyContinue
    if (-not $rule) {
        New-NetFirewallRule -DisplayName "TalentBridge-8899" -Direction Inbound -Protocol TCP -LocalPort $port -Action Allow -ErrorAction SilentlyContinue | Out-Null
    }
} catch {}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://+:$port/")
try {
    $listener.Start()
    Write-Host "✅ 服务已就绪！" -ForegroundColor Green
    Write-Host "   健康检查: http://127.0.0.1:$port/health"
    Write-Host "   按 Ctrl+C 停止服务"
    Write-Host ""
} catch {
    Write-Host "❌ 启动失败: $_" -ForegroundColor Red
    Write-Host ""
    Write-Host "可能原因:"
    Write-Host "  1. 端口已被占用 → 先用管理员身份运行: netstat -ano | findstr :8899"
    Write-Host "  2. 权限不足 → 右键选择「以管理员身份运行」"
    Write-Host ""
    pause
    exit 1
}

while ($listener.IsListening) {
    try {
        $context = $listener.GetContext()
    } catch {
        break
    }

    $request = $context.Request
    $response = $context.Response

    $path = $request.Url.AbsolutePath.TrimEnd('/')

    # CORS headers
    $response.Headers.Add("Access-Control-Allow-Origin", "*")
    $response.Headers.Add("Access-Control-Allow-Methods", "GET, OPTIONS")
    $response.Headers.Add("Access-Control-Allow-Headers", "Content-Type")
    $response.ContentType = "application/json; charset=utf-8"

    # CORS preflight
    if ($request.HttpMethod -eq "OPTIONS") {
        $response.StatusCode = 204
        $response.Close()
        continue
    }

    $body = ""

    if ($path -eq "/health" -or $path -eq "") {
        $body = '{"status":"ok","mode":"windows-powershell"}'
    }
    elseif ($path -eq "/dump") {
        if (Test-Path $cachePath) {
            try {
                $raw = Get-Content $cachePath -Raw -Encoding UTF8
                $data = $raw | ConvertFrom-Json
                $names = @($data.records | Where-Object { $_.name } | ForEach-Object { $_.name.Trim() } | Sort-Object)
                $escaped = $names | ForEach-Object { '"' + $_.Replace('\', '\\').Replace('"', '\"') + '"' }
                $body = "{`"total`":$($names.Count),`"names`":[$($escaped -join ',')]}"
            } catch {
                $body = '{"total":0,"names":[]}'
            }
        } else {
            $body = '{"total":0,"names":[]}'
        }
    }
    elseif ($path -eq "/check") {
        $qs = [System.Web.HttpUtility]::ParseQueryString($request.Url.Query)
        $name = $qs["name"]
        if ([string]::IsNullOrWhiteSpace($name)) {
            $body = '{"duplicate":false}'
        } else {
            $name = $name.Trim()
            $found = $false
            if (Test-Path $cachePath) {
                try {
                    $raw = Get-Content $cachePath -Raw -Encoding UTF8
                    $data = $raw | ConvertFrom-Json
                    $found = ($data.records | Where-Object { $_.name -and $_.name.Trim() -eq $name } | Select-Object -First 1) -ne $null
                } catch {}
            }
            $body = "{`"duplicate`":$($found.ToString().ToLower())}"
        }
    }
    else {
        $response.StatusCode = 404
        $body = '{"error":"unknown endpoint"}'
    }

    $buffer = [System.Text.Encoding]::UTF8.GetBytes($body)
    $response.ContentLength64 = $buffer.Length
    $response.OutputStream.Write($buffer, 0, $buffer.Length)
    $response.Close()

    $ts = Get-Date -Format "HH:mm:ss"
    Write-Host "[$ts] $($request.RemoteEndPoint.Address) $($request.HttpMethod) $($request.Url.AbsolutePath) → $($response.StatusCode)"
}

$listener.Stop()
Write-Host "`n服务已停止"
pause

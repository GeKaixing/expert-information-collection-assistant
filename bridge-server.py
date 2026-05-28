# -*- coding: utf-8 -*-
"""
达人查重桥接服务 - Windows原生版 (使用系统内置PowerShell)
==============
原理：用 Windows 系统自带的 PowerShell 启动一个轻量 TCP HTTP 服务器，
不需要安装 Python，不需要 WSL 端口转发。

用法：双击 start-bridge.bat 即可启动
或者：powershell -ExecutionPolicy Bypass -File bridge-server-win.ps1

缓存读取路径: C:/Users/admin/Desktop/talent_cache.json
（由 Hermes cron 每5分钟自动更新）
"""
import http.server
import json
import urllib.parse
import sys
import os
import platform

# 检测是否在Windows上跑
IS_WINDOWS = platform.system() == "Windows"

if IS_WINDOWS:
    # Windows 原生路径
    CACHE_PATH = r"C:\Users\admin\Desktop\talent_cache.json"
else:
    CACHE_PATH = "/mnt/c/Users/admin/Desktop/talent_cache.json"

class DuplicateCheckHandler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)
        path = parsed.path.rstrip("/")

        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()

        if path == "/health":
            return self._respond({"status": "ok", "mode": "native"})

        if path == "/check":
            name = (params.get("name") or [""])[0].strip()
            return self._respond(self._check_duplicate(name))

        if path == "/dump":
            names = self._load_names()
            return self._respond({"total": len(names), "names": sorted(names)})

        self._respond({"error": "unknown endpoint"})

    def _load_names(self):
        try:
            with open(CACHE_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
        except (FileNotFoundError, json.JSONDecodeError):
            return set()

        records = data.get("records", [])
        return {r.get("name", "").strip() for r in records if r.get("name")}

    def _check_duplicate(self, name):
        if not name:
            return {"duplicate": False}
        names = self._load_names()
        return {"duplicate": name.strip() in names}

    def _respond(self, data):
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode("utf-8"))

    def log_message(self, format, *args):
        print(f"[Bridge-Win] {args[0]} {args[1]} {args[2]}")

if __name__ == "__main__":
    port = 8899
    
    if IS_WINDOWS:
        print(f"⚠️  在 Windows 上直接运行 Python 需要先安装 Python")
        print(f"   建议使用 PowerShell 版本: bridge-server-win.ps1")
        print(f"   或双击 start-bridge.bat")
        sys.exit(1)
    
    server = http.server.HTTPServer(("0.0.0.0", port), DuplicateCheckHandler)
    print(f"✅ 达人查重桥接服务 (Python版) 已启动: http://0.0.0.0:{port}/")
    print(f"   健康检查: http://127.0.0.1:{port}/health")
    print(f"   缓存路径: {CACHE_PATH}")
    print(f"   按 Ctrl+C 停止")
    server.serve_forever()

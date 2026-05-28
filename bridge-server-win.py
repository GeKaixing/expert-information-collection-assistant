#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
达人查重桥接服务 - Windows原生版
在Windows上直接运行，不需要经过WSL端口转发
CACHE_PATH 使用Windows路径
用法: python3 bridge-server-win.py
"""
import http.server
import json
import urllib.parse
import sys
import os

# Windows原生路径
CACHE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "talent_cache.json")
CACHE_PATH = os.path.normpath(CACHE_PATH)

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
            return self._respond({"status": "ok", "mode": "windows-native"})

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
    server = http.server.HTTPServer(("0.0.0.0", port), DuplicateCheckHandler)
    print(f"✅ 达人查重桥接服务 (Windows原生版) 已启动: http://0.0.0.0:{port}/")
    print(f"   健康检查: http://127.0.0.1:{port}/health")
    print(f"   缓存路径: {CACHE_PATH}")
    print(f"   本机IP: http://<你的局域网IP>:{port}/health")
    print(f"   其它同事浏览器中 background.js 应配置此IP")
    print(f"   (按 Ctrl+C 停止)")
    server.serve_forever()

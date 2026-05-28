#!/usr/bin/env python3
"""
达人查重桥接服务 - 精简版
只缓存达人昵称，只做精确匹配
运行: python3 /tmp/talent-duplicate-server.py
端口: 8899
"""
import http.server
import json
import urllib.parse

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
            return self._respond({"status": "ok"})

        if path == "/check":
            name = (params.get("name") or [""])[0].strip()
            return self._respond(self._check_duplicate(name))

        if path == "/dump":
            names = self._load_names()
            return self._respond({"total": len(names), "names": sorted(names)})

        self._respond({"error": "unknown endpoint"})

    def _load_names(self):
        """读取缓存文件，提取所有达人昵称"""
        try:
            with open(CACHE_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
        except (FileNotFoundError, json.JSONDecodeError):
            return set()

        records = data.get("records", [])
        return {r.get("name", "").strip() for r in records if r.get("name")}

    def _check_duplicate(self, name):
        """查重：精确匹配达人昵称"""
        if not name:
            return {"duplicate": False}
        names = self._load_names()
        return {"duplicate": name.strip() in names}

    def _respond(self, data):
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode("utf-8"))

    def log_message(self, format, *args):
        print(f"[Bridge] {args[0]} {args[1]} {args[2]}")

if __name__ == "__main__":
    port = 8899
    server = http.server.HTTPServer(("0.0.0.0", port), DuplicateCheckHandler)
    print(f"✅ 达人查重桥接服务已启动: http://0.0.0.0:{port}/")
    print(f"   健康检查: http://127.0.0.1:{port}/health")
    print(f"   查重API:  http://127.0.0.1:{port}/check?name=达人昵称")
    print(f"   缓存路径: {CACHE_PATH}")
    print(f"   (按 Ctrl+C 停止)")
    server.serve_forever()

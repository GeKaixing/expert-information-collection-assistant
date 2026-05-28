#!/usr/bin/env python3
"""
达人查重桥接服务 - 供Chrome扩展调用的HTTP API
运行: python3 /tmp/talent-duplicate-server.py
端口: 8899
"""

import http.server
import json
import os
import re
import urllib.parse

# 缓存文件路径（Windows桌面，Hermes定时任务写入）
CACHE_PATH = "/mnt/c/Users/admin/Desktop/talent_cache.json"

# 从来源页面URL提取达人ID (talentAppid)
def extract_talent_id(url):
    if not url:
        return ""
    m = re.search(r'talentAppid=([a-zA-Z0-9_]+)', url)
    return m.group(1) if m else ""

class DuplicateCheckHandler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)
        path = parsed.path.rstrip("/")

        # CORS头 - 允许任何来源调用
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()

        if path == "/health":
            self._respond({"status": "ok"})
            return

        if path == "/check":
            name = (params.get("name") or [""])[0].strip()
            talent_id = (params.get("id") or [""])[0].strip()
            result = self._check_duplicate(name, talent_id)
            self._respond(result)
            return

        if path == "/dump":
            index, records = self._load_cache()
            names = list({r.get("name", "") for r in records if r.get("name")})
            self._respond({"total": len(names), "names": names})
            return

        self._respond({"error": "unknown endpoint", "endpoints": ["/health", "/check", "/dump"]})

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def _load_cache(self):
        """读取缓存文件，返回{(name, tid): record}字典"""
        if not os.path.exists(CACHE_PATH):
            return {}, []
        try:
            with open(CACHE_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
            records = data.get("records", [])
            index = {}
            for r in records:
                name = (r.get("name") or "").strip()
                tid = (r.get("talent_id") or "").strip()
                if name:
                    key = (name, tid)
                    index[name] = r
                if tid:
                    index[tid] = r
            return index, records
        except (json.JSONDecodeError, IOError):
            return {}, []

    def _normalize_name(self, name):
        """标准化名称：去空格、去常见后缀"""
        name = name.strip().lower()
        for suffix in ["带货新人", "的橱窗", "的视频号"]:
            name = name.replace(suffix, "")
        return name.strip()

    def _check_duplicate(self, name, talent_id):
        """查重核心逻辑 - 只做精确匹配，避免误报"""
        index, records = self._load_cache()
        matches = []

        # 1. 按达人ID精确匹配（最准确）
        if talent_id and talent_id in index:
            r = index[talent_id]
            if r.get("talent_id") == talent_id:
                matches.append({
                    "match_type": "talent_id",
                    "name": r.get("name", ""),
                    "talent_id": talent_id,
                    "registrar": r.get("registrar", ""),
                    "record_id": r.get("record_id", ""),
                    "source_url": r.get("source_url", "")
                })

        # 2. 按名称精确匹配（去后缀后完全一致才算）
        if name and not matches:
            normalized_name = self._normalize_name(name)
            for r in records:
                r_name = self._normalize_name(r.get("name", ""))
                if r_name == normalized_name:
                    matches.append({
                        "match_type": "name",
                        "name": r.get("name", ""),
                        "talent_id": r.get("talent_id", ""),
                        "registrar": r.get("registrar", ""),
                        "record_id": r.get("record_id", ""),
                        "source_url": r.get("source_url", "")
                    })
                    break

        return {
            "duplicate": len(matches) > 0,
            "matches": matches,
            "cache_size": len(records),
            "cache_time": os.path.getmtime(CACHE_PATH) if os.path.exists(CACHE_PATH) else 0
        }

    def _respond(self, data):
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode("utf-8"))

    def log_message(self, format, *args):
        print(f"[Bridge] {args[0]} {args[1]} {args[2]}")


if __name__ == "__main__":
    port = 8899
    server = http.server.HTTPServer(("0.0.0.0", port), DuplicateCheckHandler)
    print(f"✅ 达人查重桥接服务已启动: http://0.0.0.0:{port}/")
    print(f"   健康检查: http://127.0.0.1:{port}/health")
    print(f"   查重API:  http://127.0.0.1:{port}/check?name=达人名称&id=wx_id")
    print(f"   缓存路径: {CACHE_PATH}")
    print(f"   (按 Ctrl+C 停止)")
    server.serve_forever()

/**
 * 达人信息采集助手 - 后台 Service Worker
 * 代理 HTTP 请求，绕过 HTTPS 页面的混合内容限制
 */

const BRIDGE_BASE = "http://DESKTOP-Q9BFRBI:8899";

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "fetchBridge") {
    const url = BRIDGE_BASE + request.path;
    fetch(url, { signal: AbortSignal.timeout(5000) })
      .then((resp) => {
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        return resp.json();
      })
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true; // 保持 message channel 打开（异步响应）
  }
});

/**
 * 达人信息采集助手 - 后台 Service Worker
 * 代理 HTTP 请求，绕过 HTTPS 页面的混合内容限制
 *
 * 配置说明：
 * - 你自己的浏览器：127.0.0.1 即可（桥接服务在 WSL 自动端口转发）
 * - 其他同事：把下面改成你的电脑局域网 IP（如 192.168.1.28）
 */

const BRIDGE_HOSTS = ["DESKTOP-Q9BFRBI:8899", "192.168.1.28:8899", "127.0.0.1:8899"];

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "fetchBridge") {
    // 逐个尝试，直到成功
    tryOne(0, request.path, sendResponse);
    return true; // 保持 message channel 打开
  }
});

function tryOne(index, path, sendResponse) {
  if (index >= BRIDGE_HOSTS.length) {
    sendResponse({ ok: false, error: "all hosts failed" });
    return;
  }
  const url = "http://" + BRIDGE_HOSTS[index] + path;
  fetch(url, { signal: AbortSignal.timeout(3000) })
    .then((resp) => {
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      return resp.json();
    })
    .then((data) => sendResponse({ ok: true, data }))
    .catch(() => tryOne(index + 1, path, sendResponse));
}

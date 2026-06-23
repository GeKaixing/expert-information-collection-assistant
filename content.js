(function () {
  const ROOT_ID = "creator-info-assistant-root";

  if (document.getElementById(ROOT_ID)) {
    return;
  }

  const labels = {
    nickname: ["达人昵称", "昵称", "达人", "用户名", "账号名称", "名称"],
    wechat: ["微信号", "微信", "VX", "wx", "wechat"],
    phone: ["手机号", "手机", "联系电话", "电话", "联系方式"],
    score: ["达人评分", "评分"],
    salesAmount: ["带货销售额", "销售额", "成交金额", "GMV"],
    averageOrderValue: ["客单价", "平均客单价"],
    fansCount: ["粉丝数", "粉丝"],
    fanProfile: ["粉丝特征", "粉丝画像", "粉丝人群"],
    totalSales: ["总销量", "销量"],
    buyerCount: ["跟买人数", "购买人数", "买家数"],
    repeatCustomers: ["回头客", "复购人数", "回头客数", "复购率"],
    categoryShare: ["品类占比", "类目占比", "品类分布", "类目分布"]
  };

  const generalValuePattern = "[^\\n，,。；;：:]{1,80}(?:[%万亿千kK+元件单人笔个])?";
  const metricValuePattern = "[¥￥]?[\\d,.]+\\s*(?:[万亿千kKwW%元件单人笔个次+]{0,4})(?:\\s*[-~至到]\\s*[¥￥]?[\\d,.]+\\s*(?:[万亿千kKwW%元件单人笔个次+]{0,4}))?";
  const storageKey = "creatorInfoAssistantLatest";
  const followSheetUrl = "https://doc.weixin.qq.com/smartsheet/s3_Aa4ARwapACICNCRqsJ0K1RDCvkCii?scode=AOcASgcZAGE5q5pkbYAa4ARwapACI&tab=q979lj&viewId=vukaF8";
  const debugEnabled = true;

  // 查重桥接服务 - 配置主机的局域网地址
  // 你自己的浏览器用 http://127.0.0.1:8899
  // 同事的浏览器改成你的电脑主机名或静态IP
  const BRIDGE_BASE = "http://DESKTOP-Q9BFRBI:8899";
  const BRIDGE_ENDPOINT = BRIDGE_BASE + "/check";
  let fillSheetInProgress = false;

  /** 通过 background 代理安全请求桥接服务（规避混合内容限制） */
  function bridgeFetch(path) {
    return new Promise((resolve) => {
      try {
        if (chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({ type: "fetchBridge", path }, (resp) => {
            if (chrome.runtime.lastError || !resp) {
              resolve(null);
              return;
            }
            resolve(resp.ok ? resp.data : null);
          });
        } else {
          // 降级：直接 fetch（仅对 127.0.0.1 有效）
          fetch(BRIDGE_BASE + path, { signal: AbortSignal.timeout(5000) })
            .then((r) => r.ok ? r.json() : null)
            .then(resolve)
            .catch(() => resolve(null));
        }
      } catch (e) {
        resolve(null);
      }
    });
  }

  // ─── 本地缓存查重（替代桥接服务） ────────────────
  let _cachedNames = null;

  async function loadLocalTalentNames() {
    if (_cachedNames) return _cachedNames;
    try {
      const url = chrome.runtime.getURL('data/talent_cache.json');
      const resp = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      _cachedNames = new Set(
        (data.records || [])
          .map(r => (r.name || '').trim().toLowerCase())
          .filter(Boolean)
      );
      debugLog('本地缓存加载: ' + _cachedNames.size + '个达人');
      return _cachedNames;
    } catch (e) {
      debugLog('本地缓存加载失败', e.message);
      return new Set();
    }
  }

  function isWeixinSheetPage() {
    return location.hostname === "doc.weixin.qq.com";
  }

  function isTalentSquarePage() {
    const path = location.pathname;
    return location.hostname === "store.weixin.qq.com" &&
      (path === "/shop/findersquare/find" || path === "/shop/findersquare/find/");
  }

  async function mountTalentSquareDuplicateCheck() {
    debugLog("SQ duplicate check: 启动");
    // 从桥接服务加载所有达人名称列表
    let cacheNames = [];
    try {
      const names = await loadLocalTalentNames();
      cacheNames = [...names];
      debugLog("SQ duplicate check: 本地加载" + cacheNames.length + "个名称");
    } catch (e) {
      debugLog("SQ duplicate check: 本地缓存不可用", e.message);
      return;
    }

    const BADGE_CLASS = "cia-sq-dup";
    const SKIP_TEXTS = ["评分", "粉丝数", "带货销售额", "直播销售额", "短视频销售额", "公众号销售额", "操作", "详情"];

    function applyBadges() {
      const divs = querySelectorAllDeep("div");
      for (const div of divs) {
        const cls = String(div.className || "");
        if (!cls.includes("flex-row") || !cls.includes("items-center")) continue;
        if (div.closest("#" + ROOT_ID)) continue;

        const text = (div.textContent || "").trim();
        if (!text || text.length > 40 || SKIP_TEXTS.includes(text)) continue;
        if (div.querySelector("." + BADGE_CLASS)) continue;

        const normalized = text.toLowerCase();
        if (cacheNames.includes(normalized)) {
          const badge = document.createElement("span");
          badge.className = BADGE_CLASS;
          badge.textContent = "已重复";
          badge.style.cssText = "display:inline-block;background:#ff4444;color:#fff;font-size:10px;padding:1px 4px;border-radius:2px;margin-left:4px;font-weight:600;line-height:14px;vertical-align:middle;";
          div.appendChild(badge);
        }
      }
    }

    // 等待页面渲染后标记，最多等10秒
    for (let i = 0; i < 10; i++) {
      applyBadges();
      const hasRows = querySelectorAllDeep("div.flex.flex-row.items-center").some(
        (d) => !d.closest("#" + ROOT_ID) && (d.textContent || "").trim().length <= 40
      );
      if (hasRows) break;
      await sleep(1000);
    }

    // 监听DOM变化（翻页、筛选等），自动重标记
    const observer = new MutationObserver(() => {
      clearTimeout(window._ciaBadgeTimer);
      window._ciaBadgeTimer = setTimeout(applyBadges, 600);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    debugLog("SQ duplicate check: 完成初始化");
  }

  function storageGet(key) {
    return new Promise((resolve) => {
      if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
        const val = JSON.parse(localStorage.getItem(key) || "null");
        console.log("[CIA STORAGE] GET", key, val ? {nickname:val.nickname, salesAmount:val.salesAmount, liveAvgAmount:val.liveAvgAmount} : null, new Error().stack?.split('\n').slice(2,4).join(' '));
        resolve(val);
        return;
      }

      chrome.storage.local.get(key, (result) => {
        const val = result[key] || null;
        console.log("[CIA STORAGE] GET", key, val ? {nickname:val.nickname, salesAmount:val.salesAmount, liveAvgAmount:val.liveAvgAmount} : null, new Error().stack?.split('\n').slice(2,4).join(' '));
        resolve(val);
      });
    });
  }

  function storageSet(key, value) {
    console.log("[CIA STORAGE] SET", key, value ? {nickname:value.nickname, salesAmount:value.salesAmount, liveAvgAmount:value.liveAvgAmount, keys:Object.keys(value).slice(0,10)} : null, new Error().stack?.split('\n').slice(2,4).join(' '));
    return new Promise((resolve) => {
      if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
        localStorage.setItem(key, JSON.stringify(value));
        resolve();
        return;
      }

      chrome.storage.local.set({ [key]: value }, resolve);
    });
  }

  function debugLog(label, data) {
    if (!debugEnabled) {
      return;
    }

    console.log(`[CIA] ${label}`, data || "");
  }

  function normalizeText(value) {
    return String(value || "")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{2,}/g, "\n")
      .trim();
  }

  function getPageText() {
    return normalizeText(getDeepText(document));
  }

  function getDeepText(root) {
    const chunks = [];
    const visitedRoots = new Set();

    collectDeepText(root, chunks, visitedRoots);
    return chunks.join("\n");
  }

  function collectDeepText(root, chunks, visitedRoots) {
    if (!root || visitedRoots.has(root)) {
      return;
    }

    visitedRoots.add(root);

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const text = normalizeText(node.nodeValue);
        const parent = node.parentElement;

        if (!text || !parent || parent.closest(`#${ROOT_ID}`)) {
          return NodeFilter.FILTER_REJECT;
        }

        if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName)) {
          return NodeFilter.FILTER_REJECT;
        }

        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let textNode = walker.nextNode();

    while (textNode) {
      chunks.push(textNode.nodeValue);
      textNode = walker.nextNode();
    }

    const elements = root.querySelectorAll ? Array.from(root.querySelectorAll("*")) : [];
    for (const element of elements) {
      if (element.shadowRoot) {
        collectDeepText(element.shadowRoot, chunks, visitedRoots);
      }
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  function isVisible(node) {
    if (!node || !node.getBoundingClientRect) {
      return false;
    }

    const rect = node.getBoundingClientRect();
    const style = window.getComputedStyle(node);
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.visibility !== "hidden" &&
      style.display !== "none" &&
      style.opacity !== "0"
    );
  }

  function isInViewport(rect) {
    return (
      rect.left >= 0 &&
      rect.top >= 0 &&
      rect.right <= window.innerWidth &&
      rect.bottom <= window.innerHeight
    );
  }

  function findByLabels(text, labelList, valuePattern) {
    for (const label of labelList) {
      const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pattern = new RegExp(
        `${escapedLabel}\\s*[:：]?\\s*(${valuePattern})`,
        "i"
      );
      const match = text.match(pattern);

      if (match && match[1]) {
        return cleanValue(match[1]);
      }
    }

    return "";
  }

  function cleanValue(value) {
    let s = normalizeText(value);
    // 数字类值（含千位分隔符逗号）原样保留，不做分隔符截断
    if (/^[¥￥]?\d[\d,.]*(?:\s*[万亿kKwW%元件单人笔个次+]{0,4})?$/.test(s)) return s;
    return s
      .replace(/[，,。；;].*$/, "")
      .replace(/\s{2,}.*/, "")
      .trim();
  }

  function findMetricByLabels(text, labelList) {
    return findByLabels(text, labelList, metricValuePattern) || findLineValue(text, labelList);
  }

  function findTextByLabels(text, labelList) {
    return findByLabels(text, labelList, generalValuePattern) || findLineValue(text, labelList);
  }

  function getTextLines(text) {
    return normalizeText(text)
      .split("\n")
      .map((line) => cleanValue(line))
      .filter(Boolean);
  }

  function findLineValue(text, labelList) {
    const lines = getTextLines(text);

    for (const label of labelList) {
      const index = lines.findIndex((line) => line === label || line.endsWith(label));

      if (index < 0) {
        continue;
      }

      const value = lines[index + 1] || "";
      const percent = lines[index + 2] && /^(?:占\s*)?[\d.]+%$/.test(lines[index + 2]) ? lines[index + 2] : "";

      if (value && !labelList.includes(value)) {
        return percent ? `${value} ${percent}` : value;
      }
    }

    return "";
  }

  function findFanProfile(text) {
    const lines = getTextLines(text);
    const start = lines.findIndex((line) => line.includes("粉丝特征"));

    if (start < 0) {
      return "";
    }

    const profileLabels = ["性别", "年龄", "地域", "人群类别", "购物偏好", "购买力区间"];
    const parts = [];

    for (const label of profileLabels) {
      const index = lines.findIndex((line, lineIndex) => lineIndex > start && line === label);

      if (index < 0) {
        continue;
      }

      const value = lines[index + 1] || "";
      const percent = lines[index + 2] && /^(?:占\s*)?[\d.]+%$/.test(lines[index + 2]) ? lines[index + 2] : "";

      if (value) {
        parts.push(`${label}：${value}${percent ? `（${percent}）` : ""}`);
      }
    }

    return parts.join("；");
  }

  function findFanProfileField(text, labelName) {
    const lines = getTextLines(text);
    const start = lines.findIndex((line) => line.includes("粉丝特征"));
    if (start < 0) return "";

    const index = lines.findIndex((line, lineIndex) => lineIndex > start && line === labelName);
    if (index < 0) return "";

    const value = lines[index + 1] || "";
    const percent = lines[index + 2] && /^(?:占\s*)?[\d.]+%$/.test(lines[index + 2]) ? lines[index + 2] : "";

    return value ? `${value}${percent ? ` ${percent}` : ""}` : "";
  }

  function isPercentText(value) {
    return /^(?:占\s*)?[\d.]+%$/.test(value);
  }

  function formatCategoryShare(category, percent) {
    return [category, percent].filter(Boolean).join(" ");
  }

  function findCategoryShares(text) {
    const lines = getTextLines(text);
    const start = lines.findIndex((line) =>
      labels.categoryShare.some((label) => line === label || line.endsWith(label))
    );

    if (start < 0) {
      return ["", "", ""];
    }

    const stopLabels = [
      ...labels.salesAmount,
      ...labels.averageOrderValue,
      ...labels.fansCount,
      ...labels.fanProfile,
      ...labels.totalSales,
      ...labels.buyerCount,
      ...labels.repeatCustomers,
      "带货渠道",
      "联系",
      "邀请带货"
    ];
    const shares = [];

    for (let index = start + 1; index < lines.length && shares.length < 3; index += 1) {
      const line = lines[index];

      if (stopLabels.includes(line)) {
        break;
      }

      const inlineMatch = line.match(/^(.+?)\s*((?:占\s*)?[\d.]+%)$/);
      if (inlineMatch) {
        shares.push(formatCategoryShare(inlineMatch[1], inlineMatch[2]));
        continue;
      }

      const nextLine = lines[index + 1] || "";
      if (line && isPercentText(nextLine)) {
        shares.push(formatCategoryShare(line, nextLine));
        index += 1;
      }
    }

    return [shares[0] || "", shares[1] || "", shares[2] || ""];
  }

  function findScoreInDom() {
    const scoreLabel = querySelectorAllDeep("*").find((node) => {
      if (!isVisible(node) || node.closest(`#${ROOT_ID}`)) {
        return false;
      }

      return cleanValue(node.textContent || "") === "评分";
    });

    if (!scoreLabel || !scoreLabel.parentElement) {
      return "";
    }

    const scoreText = normalizeText(scoreLabel.parentElement.innerText || scoreLabel.parentElement.textContent || "");
    const scoreMatch = scoreText.match(/评分\s*([0-5](?:\.\d{1,2})?)/);

    if (scoreMatch) {
      return scoreMatch[1];
    }

    const nearbyText = normalizeText(scoreLabel.parentElement.parentElement ? scoreLabel.parentElement.parentElement.innerText : "");
    const nearbyMatch = nearbyText.match(/评分\s*([0-5](?:\.\d{1,2})?)/);
    return nearbyMatch ? nearbyMatch[1] : "";
  }

  async function extractLiveVideoMetrics() {
    const labelMap = {
      "直播销售额": "liveSales",
      "场均成交额": "liveAvgAmount",
      "场均观看人数": "liveAvgViewers",
      "总带货场次": "liveTotalShows",
      "视频销售额": "videoSales",
      "条均成交额": "videoAvgAmount",
      "条均点赞数": "videoAvgLikes",
      "总带货条数": "videoTotalVideos"
    };

    function scanDOM() {
      const result = {
        liveSales: "", liveAvgAmount: "", liveAvgViewers: "", liveTotalShows: "",
        videoSales: "", videoAvgAmount: "", videoAvgLikes: "", videoTotalVideos: ""
      };
      const metricBoxes = querySelectorAllDeep("div");
      for (const box of metricBoxes) {
        if (!isVisible(box) || box.closest(`#${ROOT_ID}`)) continue;
        const cls = String(box.className || "");
        if (!cls.includes("w-[25%]") || !cls.includes("h-[94px]")) continue;
        const children = Array.from(box.children);
        if (children.length < 2) continue;
        const label = cleanValue(children[0].textContent || "");
        const value = cleanValue(children[1].textContent || "");
        const key = labelMap[label];
        if (key) result[key] = value;
      }
      return result;
    }

    // 首次扫描
    let result = scanDOM();

    // 如果直播带货全部为空，等待页面渲染后重试（最多3次）
    for (let attempt = 0; attempt < 3; attempt++) {
      const hasLive = result.liveSales || result.liveAvgAmount ||
                      result.liveAvgViewers || result.liveTotalShows;
      const hasVideo = result.videoSales || result.videoAvgAmount ||
                       result.videoAvgLikes || result.videoTotalVideos;
      if (hasLive || hasVideo) break;
      await sleep(600);
      result = scanDOM();
    }

    return result;
  }

  function findChannelTabs() {
    // Find the 直播带货/短视频带货 tab bar
    return querySelectorAllDeep("div").filter((node) => {
      if (!isVisible(node) || node.closest(`#${ROOT_ID}`)) return false;
      const text = cleanValue(node.textContent || "");
      return (text === "直播带货" || text === "短视频带货") &&
        String(node.className || "").includes("channel-tab") &&
        node.children.length === 0;
    });
  }

  async function clickChannelTab(tabText) {
    const tabs = findChannelTabs();
    for (const tab of tabs) {
      if (cleanValue(tab.textContent || "") === tabText) {
        // Check if already active
        if (String(tab.className || "").includes("channel-tab--active")) return true;
        tab.dispatchEvent(new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          view: window
        }));
        await sleep(800);
        return true;
      }
    }
    return false;
  }

  async function extractCreatorInfo() {
    const text = getPageText();
    const phoneMatch = text.match(/(?:^|[^\w])(?:\+?86[-\s]?)?(1[3-9]\d[-\s]?\d{4}[-\s]?\d{4})/);
    const wechat =
      findByLabels(text, labels.wechat, "[a-zA-Z][-_a-zA-Z0-9]{5,30}") ||
      ((text.match(/\b(wxid_[a-zA-Z0-9]{6,32})\b/i) || [])[1] || "");
    const nickname =
      findNicknameInDom() ||
      findByLabels(text, labels.nickname, "[^\n，,。；;：:]{2,30}") ||
      findNearbyNickname(text) ||
      document.title.replace(/[-_|].*$/, "").trim();
    const categoryShares = findCategoryShares(text);
    const cooperationMethod = findCooperationMethods();

    // Extract 直播带货 metrics (visible by default)
    const liveMetrics = await extractLiveVideoMetrics();

    // Switch to 短视频带货 tab and extract
    let videoMetrics = { videoSales: "", videoAvgAmount: "", videoAvgLikes: "", videoTotalVideos: "" };
    const switched = await clickChannelTab("短视频带货");
    if (switched) {
      videoMetrics = await extractLiveVideoMetrics();
      // Switch back to 直播带货 tab (restore default UI)
      await clickChannelTab("直播带货");
    }

    return {
      nickname,
      wechat,
      phone: phoneMatch ? phoneMatch[1].replace(/[-\s]/g, "") : "",
      score: findScoreInDom() || findMetricByLabels(text, labels.score),
      salesAmount: findMetricByLabels(text, labels.salesAmount),
      averageOrderValue: findMetricByLabels(text, labels.averageOrderValue),
      fansCount: findMetricByLabels(text, labels.fansCount),
      cooperationMethod,
      fanProfileGender: findFanProfileField(text, "性别"),
      fanProfileAge: findFanProfileField(text, "年龄"),
      fanProfileRegion: findFanProfileField(text, "地域"),
      fanProfileDemographic: findFanProfileField(text, "人群类别"),
      fanProfileShopping: findFanProfileField(text, "购物偏好"),
      fanProfilePurchasing: findFanProfileField(text, "购买力区间"),
      fanProfile: findFanProfile(text) || findTextByLabels(text, labels.fanProfile),
      totalSales: findMetricByLabels(text, labels.totalSales),
      buyerCount: findMetricByLabels(text, labels.buyerCount),
      repeatCustomers: findMetricByLabels(text, labels.repeatCustomers),
      categoryShare1: categoryShares[0],
      categoryShare2: categoryShares[1],
      categoryShare3: categoryShares[2],
      sourceUrl: location.href,
      capturedAt: new Date().toLocaleString(),
      // 直播带货 fields
      liveSales: liveMetrics.liveSales,
      liveAvgAmount: liveMetrics.liveAvgAmount,
      liveAvgViewers: liveMetrics.liveAvgViewers,
      liveTotalShows: liveMetrics.liveTotalShows,
      // 短视频带货 fields
      videoSales: videoMetrics.videoSales,
      videoAvgAmount: videoMetrics.videoAvgAmount,
      videoAvgLikes: videoMetrics.videoAvgLikes,
      videoTotalVideos: videoMetrics.videoTotalVideos
    };
  }

  function findNicknameInDom() {
    const profileContainers = querySelectorAllDeep("div").filter((node) => {
      const className = String(node.className || "");
      return (
        className.includes("flex") &&
        className.includes("flex-col") &&
        className.includes("justify-center")
      );
    });

    for (const container of profileContainers) {
      const directSpan = Array.from(container.children).find(
        (child) =>
          child.tagName === "SPAN" &&
          String(child.className || "").includes("font-medium")
      );
      const nickname = cleanNicknameText(directSpan ? directSpan.textContent : "");

      if (nickname) {
        return nickname;
      }
    }

    return "";
  }

  function querySelectorAllDeep(selector, root = document) {
    const matches = [];
    const nodes = Array.from(root.querySelectorAll(selector));
    const allNodes = Array.from(root.querySelectorAll("*"));

    matches.push(...nodes);

    for (const node of allNodes) {
      if (node.shadowRoot) {
        matches.push(...querySelectorAllDeep(selector, node.shadowRoot));
      }
    }

    return matches;
  }

  function cleanNicknameText(value) {
    const nickname = cleanValue(value);

    if (!nickname || nickname.length > 40) {
      return "";
    }

    return nickname;
  }

  function findNearbyNickname(text) {
    const knownContactIndex = Math.min(
      ...["微信", "微信号", "手机号", "电话", "联系方式"]
        .map((word) => text.indexOf(word))
        .filter((index) => index >= 0)
    );

    if (!Number.isFinite(knownContactIndex)) {
      return "";
    }

    const beforeContact = text.slice(Math.max(0, knownContactIndex - 120), knownContactIndex);
    const lines = beforeContact
      .split("\n")
      .map((line) => cleanValue(line))
      .filter((line) => line.length >= 2 && line.length <= 30);

    return lines[lines.length - 1] || "";
  }

  function findCooperationMethods() {
    const nodes = querySelectorAllDeep('[class*="whitespace-nowrap"][class*="text-[14px]"]');
    const methods = nodes
      .filter((node) => isVisible(node) && !node.closest(`#${ROOT_ID}`))
      .map((node) => cleanValue(node.textContent || ""))
      .filter((text) => text && text.length <= 10 && /^[\u4e00-\u9fa5]+$/.test(text));
    const unique = [...new Set(methods)];
    return unique.join("、");
  }

  function createField(id, label, value, placeholder) {
    const field = document.createElement("label");
    field.className = "cia-field";
    field.htmlFor = id;

    const caption = document.createElement("span");
    caption.textContent = label;

    const input = document.createElement("input");
    input.id = id;
    input.value = value || "";
    input.placeholder = placeholder || "";

    field.append(caption, input);
    return field;
  }

  function createButton(className, text) {
    const button = document.createElement("button");
    button.className = className;
    button.type = "button";
    button.textContent = text;
    button.addEventListener("mousedown", (event) => event.preventDefault());
    return button;
  }

  async function checkDuplicate(name) {
    if (!name) return { duplicate: false };
    try {
      const names = await loadLocalTalentNames();
      return { duplicate: names.has(name.trim().toLowerCase()) };
    } catch (e) {
      debugLog("checkDuplicate error", e.message);
      return { duplicate: false };
    }
  }

  function createWarningBanner() {
    const banner = document.createElement("div");
    banner.id = "cia-duplicate-warning";
    banner.style.cssText = "display:none;background:#fff0f0;border:2px solid #ff4444;border-radius:8px;padding:10px;margin-bottom:10px;font-size:13px;color:#cc0000;";
    banner.innerHTML = '<strong>⚠️ 重复检测：</strong><span id="cia-duplicate-msg">该达人可能已在跟进表中</span>';
    return banner;
  }

  function showDuplicateWarning(info) {
    const banner = document.querySelector("#cia-duplicate-warning");
    const msg = document.querySelector("#cia-duplicate-msg");
    if (!banner || !msg) return;
    if (!info || !info.duplicate) { banner.style.display = "none"; return; }
    msg.innerHTML = '该达人已在跟进表中不再自动获取联系方式，请确认是否真的需要重复录入！';
    banner.style.display = "block";
  }

  // ─── 等级计算 ───────────────────────────────────
  function parseValueWan(text) {
    if (!text) return 0;
    let s = String(text).replace(/[¥￥,]/g, "").trim();
    const hasWan = s.includes("万");
    const m = s.match(/(\d+(?:\.\d+)?)/);
    if (!m) return 0;
    const num = parseFloat(m[1]);
    return hasWan ? num : num / 10000;
  }

  function getSalesGrade(text) {
    const v = parseValueWan(text);
    if (v >= 20) return "S+";
    if (v >= 10) return "S";
    if (v >= 5) return "A";
    return "B";
  }

  function getAvgOrderGrade(text) {
    const v = parseValueWan(text);
    if (v >= 1) return "S+";
    if (v >= 0.5) return "S";
    if (v >= 0.1) return "A";
    return "B";
  }

  function getScoreGrade(text) {
    const v = parseFloat(String(text || "").replace(/[^0-9.]/g, "")) || 0;
    if (v >= 4.8) return "S+";
    if (v >= 4.7) return "S";
    if (v >= 4.6) return "A";
    return "B";
  }

  function getGradeColor(grade) {
    switch (grade) {
      case "S+": return "#f97316";  // 橙
      case "S": return "#22c55e";  // 绿
      case "A": return "#3b82f6";  // 蓝
      case "B": return "#9ca3af";  // 灰
      default: return "#e5e7eb";
    }
  }

  // ─── 综合达人评分计算 ─────────────────
  // S+→5, S→4, A→3, B→2
  function gradeToScore(grade) {
    switch (grade) {
      case "S+": return 5;
      case "S": return 4;
      case "A": return 3;
      case "B": return 2;
      default: return 0;
    }
  }

  // 从数值得分转回等级
  function scoreToGrade(num) {
    if (num >= 4.5) return "S+";
    if (num >= 3.5) return "S";
    if (num >= 2.5) return "A";
    return "B";
  }

  // 综合达人评分 = 近30天结算GMV×0.7 + 近30天条均转化×0.2 + 达人评分×0.1
  function calcComprehensiveGrade(salesGrade, avgOrderGrade, scoreGrade) {
    const s1 = gradeToScore(salesGrade);
    const s2 = gradeToScore(avgOrderGrade);
    const s3 = gradeToScore(scoreGrade);
    const total = s1 * 0.7 + s2 * 0.2 + s3 * 0.1;
    return scoreToGrade(total);
  }

  // ─── Sonner 风格弹窗 ──────────────────────────────
  function showSonner(message, type) {
    type = type || "info";
    const bgColor = type === "warning" ? "#f97316" : type === "error" ? "#ef4444" : "#3b82f6";
    const icon = type === "warning" ? "⚠️" : type === "error" ? "✖" : "ℹ️";
    const id = "cia-sonner-" + Date.now();
    const sonner = document.createElement("div");
    sonner.id = id;
    sonner.style.cssText =
      "position:fixed;bottom:100px;left:50%;transform:translateX(-50%);" +
      "z-index:999999;display:flex;align-items:center;gap:10px;" +
      "padding:14px 20px;border-radius:10px;background:#1c1c1e;color:#fff;" +
      "font-size:14px;line-height:1.4;max-width:420px;box-shadow:0 16px 48px rgba(0,0,0,0.3);" +
      "border-left:4px solid " + bgColor + ";" +
      "animation:ciaSonnerIn 0.3s ease-out;";
    sonner.innerHTML =
      '<span style="font-size:18px;flex-shrink:0;">' + icon + '</span>' +
      '<span>' + message.replace(/\n/g, '<br>') + '</span>';
    // 注入关键帧动画
    if (!document.getElementById("cia-sonner-style")) {
      const style = document.createElement("style");
      style.id = "cia-sonner-style";
      style.textContent =
        "@keyframes ciaSonnerIn{from{opacity:0;transform:translateX(-50%) translateY(20px)}to{opacity:1;transform:translateX(-50%) translateY(0)}}" +
        "@keyframes ciaSonnerOut{from{opacity:1;transform:translateX(-50%) translateY(0)}to{opacity:0;transform:translateX(-50%) translateY(20px)}}";
      document.head.appendChild(style);
    }
    document.body.appendChild(sonner);
    setTimeout(() => {
      sonner.style.animation = "ciaSonnerOut 0.3s ease-in forwards";
      setTimeout(() => sonner.remove(), 350);
    }, 5000);
  }

  function updateGradeCircles() {
    const sales = (document.querySelector("#cia-sales-amount")?.value || "").trim();
    const avgOrder = (document.querySelector("#cia-live-avg-amount")?.value || "").trim();
    const score = (document.querySelector("#cia-score")?.value || "").trim();
    const c1 = document.querySelector("#cia-grade-sales");
    const c2 = document.querySelector("#cia-grade-avg-order");
    const c3 = document.querySelector("#cia-grade-score");
    const c4 = document.querySelector("#cia-grade-comprehensive");
    if (!c1 || !c2 || !c3) return;
    const set = (el, grade) => { if (el) { el.textContent = grade; el.style.background = getGradeColor(grade); } };
    const g1 = sales ? getSalesGrade(sales) : "--";
    const g2 = avgOrder ? getAvgOrderGrade(avgOrder) : "--";
    const g3 = score ? getScoreGrade(score) : "--";
    set(c1, g1);
    set(c2, g2);
    set(c3, g3);
    // 综合评分：三个都有才计算
    if (c4 && g1 !== "--" && g2 !== "--" && g3 !== "--") {
      set(c4, calcComprehensiveGrade(g1, g2, g3));
    } else if (c4) {
      set(c4, "--");
      // IM 页不弹等级计算提示
      if (!isImPage()) {
        const missing = [];
        if (!sales) missing.push("带货销售额");
        if (!avgOrder) missing.push("场均成交额");
        if (!score) missing.push("达人评分");
        let msg = "❌ 无法自动计算\n";
        msg += "缺" + missing.join("、") + "，请手动填写【达人等级】和【综合达人评分】";
        showSonner(msg, "warning");
      }
    }
  }

  function createGradeCircle(id, title) {
    const el = document.createElement("div");
    el.id = id;
    el.className = "cia-grade-circle";
    el.textContent = "--";
    el.title = title;
    el.style.background = "#e5e7eb";
    return el;
  }

  function copyFormData(form) {
    const data = {
      "达人昵称": form.querySelector("#cia-nickname").value.trim(),
      "微信号": form.querySelector("#cia-wechat").value.trim(),
      "手机号": form.querySelector("#cia-phone").value.trim(),
      "达人评分": form.querySelector("#cia-score").value.trim(),
      "带货销售额": form.querySelector("#cia-sales-amount").value.trim(),
      "客单价": form.querySelector("#cia-average-order-value").value.trim(),
      "粉丝数": form.querySelector("#cia-fans-count").value.trim(),
      "合作方式": form.querySelector("#cia-cooperation-method").value.trim(),
      "粉丝特征-性别": form.querySelector("#cia-fan-profile-gender").value.trim(),
      "粉丝特征-年龄": form.querySelector("#cia-fan-profile-age").value.trim(),
      "粉丝特征-地域": form.querySelector("#cia-fan-profile-region").value.trim(),
      "粉丝特征-人群": form.querySelector("#cia-fan-profile-demographic").value.trim(),
      "粉丝特征-购物偏好": form.querySelector("#cia-fan-profile-shopping").value.trim(),
      "粉丝特征-购买力": form.querySelector("#cia-fan-profile-purchasing").value.trim(),
      "粉丝特征": form.querySelector("#cia-fan-profile").value.trim(),
      "总销量": form.querySelector("#cia-total-sales").value.trim(),
      "跟买人数": form.querySelector("#cia-buyer-count").value.trim(),
      "回头客": form.querySelector("#cia-repeat-customers").value.trim(),
      "品类占比1": form.querySelector("#cia-category-share-1").value.trim(),
      "品类占比2": form.querySelector("#cia-category-share-2").value.trim(),
      "品类占比3": form.querySelector("#cia-category-share-3").value.trim(),
      "来源页面": form.querySelector("#cia-source-url").value.trim(),
      "采集时间": form.querySelector("#cia-captured-at").value.trim(),
      "直播带货-直播销售额": form.querySelector("#cia-live-sales").value.trim(),
      "直播带货-场均成交额": form.querySelector("#cia-live-avg-amount").value.trim(),
      "直播带货-场均观看人数": form.querySelector("#cia-live-avg-viewers").value.trim(),
      "直播带货-总带货场次": form.querySelector("#cia-live-total-shows").value.trim(),
      "短视频带货-视频销售额": form.querySelector("#cia-video-sales").value.trim(),
      "短视频带货-条均成交额": form.querySelector("#cia-video-avg-amount").value.trim(),
      "短视频带货-条均点赞数": form.querySelector("#cia-video-avg-likes").value.trim(),
      "短视频带货-总带货条数": form.querySelector("#cia-video-total-videos").value.trim()
    };

    return Object.entries(data)
      .map(([key, value]) => `${key}：${value}`)
      .join("\n");
  }

  function createSheetRow(info) {
    // 列顺序对齐达人跟进表（2026-06-03，含系统列共36列）
    // 达人昵称, 跟进状态, 登记人, 创建人(系统), 创建时间(系统),
    // 微信号, 手机号, 达人评分, 带货销售额, 客单价, 粉丝数, 合作方式,
    // 粉丝特征-性别/年龄/地域/人群/购物偏好/购买力, 粉丝特征(汇总),
    // 总销量, 跟买人数, 回头客, 品类占比1-3, 来源页面, 采集时间,
    // 直播带货-直播销售额/场均成交额/场均观看人数/总带货场次,
    // 短视频带货-视频销售额/条均成交额/条均点赞数/总带货条数,
    // 达人等级, 综合达人评分
    // 计算综合达人评分
    const salesGrade = info.salesAmount ? getSalesGrade(info.salesAmount) : null;
    const avgGrade = info.liveAvgAmount ? getAvgOrderGrade(info.liveAvgAmount) : null;
    const scoreGrade = info.score ? getScoreGrade(info.score) : null;
    const compGrade = (salesGrade && avgGrade && scoreGrade)
      ? calcComprehensiveGrade(salesGrade, avgGrade, scoreGrade)
      : "";
    const values = [
      info.nickname,                  //  0: 达人昵称
      "",                             //  1: 跟进状态（销售手填）
      "",                             //  2: 登记人（系统自动）
      "",                             //  3: 创建人（系统列）
      "",                             //  4: 创建时间（系统列）
      info.wechat,                    //  5: 微信号
      info.phone,                     //  6: 手机号
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      info.score,                     //  7: 达人评分
      info.salesAmount,               //  8: 带货销售额
      info.averageOrderValue,         //  9: 客单价
      info.fansCount,                 // 10: 粉丝数
      info.cooperationMethod,         // 11: 合作方式
      info.fanProfileGender,          // 12: 粉丝特征-性别
      info.fanProfileAge,             // 13: 粉丝特征-年龄
      info.fanProfileRegion,          // 14: 粉丝特征-地域
      info.fanProfileDemographic,     // 15: 粉丝特征-人群
      info.fanProfileShopping,        // 16: 粉丝特征-购物偏好
      info.fanProfilePurchasing,      // 17: 粉丝特征-购买力
      info.fanProfile,                // 18: 粉丝特征(汇总)
      info.totalSales,                // 19: 总销量
      info.buyerCount,                // 20: 跟买人数
      info.repeatCustomers,           // 21: 回头客
      info.categoryShare1,            // 22: 品类占比1
      info.categoryShare2,            // 23: 品类占比2
      info.categoryShare3,            // 24: 品类占比3
      info.sourceUrl,                 // 25: 来源页面
      info.capturedAt,                // 26: 采集时间
      info.liveSales,                 // 27: 直播带货-直播销售额
      info.liveAvgAmount,             // 28: 直播带货-场均成交额
      info.liveAvgViewers,            // 29: 直播带货-场均观看人数
      info.liveTotalShows,            // 30: 直播带货-总带货场次
      info.videoSales,                // 31: 短视频带货-视频销售额
      info.videoAvgAmount,            // 32: 短视频带货-条均成交额
      info.videoAvgLikes,             // 33: 短视频带货-条均点赞数
      info.videoTotalVideos,          // 34: 短视频带货-总带货条数
      "",                             // 35: 登记时间（表格自己填充字段）
      "",                             // 35: 带货销售额格式化（公式字段）
      "",                             // 35: 达人场均成交额格式化（公式字段）
      "",                             // 35: 达人销售额等级（公式字段）
      "",                             // 35: 达人场均成交额等级（公式字段）
      "",                             // 35: 达人评分等级（公式字段）
      compGrade                       // 36: 达人等级
    ];

    return values.map((value) => String(value || "").replace(/\t/g, " ").replace(/\n/g, " ")).join("\t");
  }

  async function saveLatestInfo(info) {
    await storageSet(storageKey, {
      ...info,
      sheetRow: createSheetRow(info)
    });
  }

  function readFormInfo() {
    const g = (id) => (document.querySelector(id)?.value || "").trim();
    return {
      nickname: g("#cia-nickname"),
      wechat: g("#cia-wechat"),
      phone: g("#cia-phone"),
      score: g("#cia-score"),
      salesAmount: g("#cia-sales-amount"),
      averageOrderValue: g("#cia-average-order-value"),
      fansCount: g("#cia-fans-count"),
      cooperationMethod: g("#cia-cooperation-method"),
      fanProfileGender: g("#cia-fan-profile-gender"),
      fanProfileAge: g("#cia-fan-profile-age"),
      fanProfileRegion: g("#cia-fan-profile-region"),
      fanProfileDemographic: g("#cia-fan-profile-demographic"),
      fanProfileShopping: g("#cia-fan-profile-shopping"),
      fanProfilePurchasing: g("#cia-fan-profile-purchasing"),
      fanProfile: g("#cia-fan-profile"),
      totalSales: g("#cia-total-sales"),
      buyerCount: g("#cia-buyer-count"),
      repeatCustomers: g("#cia-repeat-customers"),
      categoryShare1: g("#cia-category-share-1"),
      categoryShare2: g("#cia-category-share-2"),
      categoryShare3: g("#cia-category-share-3"),
      sourceUrl: g("#cia-source-url"),
      capturedAt: g("#cia-captured-at"),
      liveSales: g("#cia-live-sales"),
      liveAvgAmount: g("#cia-live-avg-amount"),
      liveAvgViewers: g("#cia-live-avg-viewers"),
      liveTotalShows: g("#cia-live-total-shows"),
      videoSales: g("#cia-video-sales"),
      videoAvgAmount: g("#cia-video-avg-amount"),
      videoAvgLikes: g("#cia-video-avg-likes"),
      videoTotalVideos: g("#cia-video-total-videos")
    };
  }

  async function copyText(text) {
    await navigator.clipboard.writeText(text);
  }

  function dispatchPaste(text) {
    const target = document.activeElement && document.activeElement !== document.body
      ? document.activeElement
      : document;
    let handled = false;

    try {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      const event = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: data
      });

      handled = !target.dispatchEvent(event);

      if (!handled && target !== document) {
        handled = !document.dispatchEvent(event);
      }
    } catch (error) {
      handled = false;
    }

    if (!handled && document.queryCommandSupported && document.queryCommandSupported("insertText")) {
      handled = document.execCommand("insertText", false, text);
    }

    return handled;
  }

  async function fillSheet(status) {
    if (fillSheetInProgress) {
      debugLog("fill skipped: already in progress");
      return;
    }

    fillSheetInProgress = true;

    const info = await storageGet(storageKey);

    if (!info || !info.sheetRow) {
      status.textContent = "还没有最新达人数据，请先在微信小店页面采集一次";
      fillSheetInProgress = false;
      return;
    }

    try {
      await copyText(info.sheetRow);
      const focused = await focusNewSheetRowFromToolbar();

      if (!focused) {
        status.textContent = "没有找到屏幕内的顶部“添加一行”按钮，已复制表格行";
        return;
      }

      const pasted = dispatchPaste(info.sheetRow);
      status.textContent = pasted
        ? `已尝试填入：${info.nickname || "未命名达人"}`
        : `已复制表格行，请点击第一格后按 Cmd+V：${info.nickname || "未命名达人"}`;
    } finally {
      window.setTimeout(() => {
        fillSheetInProgress = false;
      }, 1000);
    }
  }

  function clickAt(x, y) {
    const target = document.elementFromPoint(x, y);

    if (!target) {
      return false;
    }

    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      target.dispatchEvent(new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        view: window
      }));
    }

    return true;
  }

  function clickElement(node) {
    if (!node) {
      return false;
    }

    const rect = node.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    debugLog("clickElement", {
      tag: node.tagName,
      className: String(node.className || ""),
      ariaLabel: node.getAttribute("aria-label"),
      title: node.getAttribute("title"),
      text: cleanValue(node.textContent || ""),
      rect: {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      },
      x: Math.round(x),
      y: Math.round(y)
    });

    try {
      node.dispatchEvent(new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        view: window
      }));
    } catch (error) {
      return clickAt(x, y);
    }

    return true;
  }

  function getSheetAddRowTarget() {
    const ariaButton = Array.from(document.querySelectorAll('[aria-label="添加一行"]'))
      .find((node) => {
        const rect = node.getBoundingClientRect();
        return isVisible(node) && isInViewport(rect);
      });

    if (ariaButton) {
      debugLog("add-row target: aria", describeNode(ariaButton));
      return { node: ariaButton };
    }

    const toolbarButton = Array.from(document.querySelectorAll("button,[role='button'],div,span"))
      .map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          node,
          rect,
          text: cleanValue(node.textContent || node.getAttribute("aria-label") || node.getAttribute("title") || "")
        };
      })
      .filter(({ rect, text }) =>
        text.includes("添加一行") &&
        rect.width > 0 &&
        rect.height > 0 &&
        isInViewport(rect) &&
        rect.top >= 90 &&
        rect.top <= 150
      )
      .sort((a, b) => (a.rect.width * a.rect.height) - (b.rect.width * b.rect.height))[0];

    if (toolbarButton) {
      debugLog("add-row target: toolbar text", describeNode(toolbarButton.node));
      return {
        node: toolbarButton.node,
        x: toolbarButton.rect.left + toolbarButton.rect.width / 2,
        y: toolbarButton.rect.top + toolbarButton.rect.height / 2
      };
    }

    return null;
  }

  function findVisibleTextElement(text) {
    return Array.from(document.querySelectorAll("button,[role='button'],div,span"))
      .find((node) => cleanValue(node.textContent || "").includes(text) && isVisible(node));
  }

  function describeNode(node) {
    if (!node) {
      return null;
    }

    const rect = node.getBoundingClientRect();
    return {
      tag: node.tagName,
      className: String(node.className || ""),
      ariaLabel: node.getAttribute("aria-label"),
      title: node.getAttribute("title"),
      text: cleanValue(node.textContent || ""),
      rect: {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      }
    };
  }

  function getSheetRowCandidates(headerRect) {
    return Array.from(document.querySelectorAll("div,span"))
      .map((node) => {
        const rect = node.getBoundingClientRect();
        const text = cleanValue(node.textContent || "");
        return {
          number: /^\d+$/.test(text) ? Number(text) : NaN,
          rect,
          text
        };
      })
      .filter(({ number, rect }) =>
        Number.isFinite(number) &&
        rect.width > 0 &&
        rect.height > 0 &&
        rect.width <= 80 &&
        rect.height <= 48 &&
        rect.top >= 140 &&
        rect.top <= window.innerHeight - 80 &&
        (!headerRect || (rect.left < headerRect.left && rect.left >= headerRect.left - 120))
      );
  }

  function getMaxVisibleRowNumber() {
    const nicknameHeader = findVisibleTextElement("达人昵称");
    const headerRect = nicknameHeader ? nicknameHeader.getBoundingClientRect() : null;
    const row = getSheetRowCandidates(headerRect)
      .sort((a, b) => b.number - a.number)[0];

    return row ? row.number : 0;
  }

  function getSheetRowDebugInfo() {
    const nicknameHeader = findVisibleTextElement("达人昵称");
    const headerRect = nicknameHeader ? nicknameHeader.getBoundingClientRect() : null;

    return {
      header: headerRect ? {
        left: Math.round(headerRect.left),
        top: Math.round(headerRect.top),
        width: Math.round(headerRect.width),
        height: Math.round(headerRect.height)
      } : null,
      rows: getSheetRowCandidates(headerRect)
        .map((row) => ({
          number: row.number,
          text: row.text,
          rect: {
            left: Math.round(row.rect.left),
            top: Math.round(row.rect.top),
            width: Math.round(row.rect.width),
            height: Math.round(row.rect.height)
          }
        }))
        .sort((a, b) => a.rect.top - b.rect.top)
    };
  }

  function getNewSheetCellPoint() {
    const nicknameHeader = findVisibleTextElement("达人昵称");
    const headerRect = nicknameHeader ? nicknameHeader.getBoundingClientRect() : null;
    const rowNumberCandidates = getSheetRowCandidates(headerRect);
    const firstRow = (
      rowNumberCandidates
        .filter((row) => row.number === 1)
        .sort((a, b) => a.rect.top - b.rect.top)[0] ||
      rowNumberCandidates.sort((a, b) => a.rect.top - b.rect.top)[0]
    );
    const x = headerRect
      ? headerRect.left + Math.min(Math.max(headerRect.width / 2, 48), 140)
      : Math.min(Math.max(window.innerWidth * 0.2, 280), window.innerWidth - 40);
    const y = firstRow
      ? firstRow.rect.top + firstRow.rect.height / 2
      : Math.min(250, window.innerHeight - 80);

    debugLog("target cell point", {
      firstRow: firstRow ? {
        number: firstRow.number,
        text: firstRow.text,
        rect: {
          left: Math.round(firstRow.rect.left),
          top: Math.round(firstRow.rect.top),
          width: Math.round(firstRow.rect.width),
          height: Math.round(firstRow.rect.height)
        }
      } : null,
      x: Math.round(x),
      y: Math.round(y)
    });

    return { x, y };
  }

  async function focusNewSheetRowFromToolbar() {
    const addTarget = getSheetAddRowTarget();

    if (!addTarget) {
      return false;
    }

    debugLog("before add rows", getSheetRowDebugInfo());
    const rowNumberBeforeAdd = getMaxVisibleRowNumber();
    debugLog("before add max row", rowNumberBeforeAdd);

    if (addTarget.node) {
      clickElement(addTarget.node);
    } else {
      clickAt(addTarget.x, addTarget.y);
    }

    for (let attempt = 0; attempt < 20; attempt += 1) {
      await sleep(100);

      if (getMaxVisibleRowNumber() > rowNumberBeforeAdd) {
        break;
      }
    }

    debugLog("after add rows", getSheetRowDebugInfo());
    await sleep(150);
    debugLog("after focus active element", describeNode(document.activeElement));
    return true;
  }

  async function addCurrentCreatorToSheet(status) {
    if (status) {
      status.textContent = "正在采集并打开达人跟进表...";
    }

    let info;
    if (isImPage()) {
      // IM 页面：用 storage 已有数据 + 表单当前编辑的值
      const stored = await storageGet(storageKey) || {};
      const formValues = readFormInfo();
      info = { ...stored };
      for (const key of Object.keys(formValues)) {
        if (formValues[key]) info[key] = formValues[key];
      }
    } else {
      const extracted = await extractCreatorInfo();
      const formValues = readFormInfo();
      info = { ...extracted, ...formValues };
    }
    const payload = {
      ...info,
      sheetRow: createSheetRow(info)
    };

    await storageSet(storageKey, payload);
    await storageSet(storageKey + "_autoFill", true);
    await copyText(payload.sheetRow).catch(() => { });
    // 等待 storage 跨标签页传播，避免新标签页读不到 _autoFill
    await sleep(500);

    // ─── 检查达人等级是否已计算 ──
    const salesGrade = info.salesAmount ? getSalesGrade(info.salesAmount) : null;
    const avgGrade = info.liveAvgAmount ? getAvgOrderGrade(info.liveAvgAmount) : null;
    const scoreGrade = info.score ? getScoreGrade(info.score) : null;
    if (!salesGrade || !avgGrade || !scoreGrade) {
      const missing = [];
      if (!info.salesAmount) missing.push("带货销售额");
      if (!info.liveAvgAmount) missing.push("场均成交额");
      if (!info.score) missing.push("达人评分");
      const msg = "❌ 缺少" + missing.join("、") + "，请到表格中手动填写【达人等级】";
      showSonner(msg, "warning");
    }

    const sheetWindow = window.open(followSheetUrl, "_blank");

    if (!sheetWindow && status) {
      status.textContent = "浏览器拦截了打开表格，已复制表格行，请手动打开达人跟进表粘贴";
      return;
    }

    if (status) {
      status.textContent = `已打开达人跟进表并自动填入：${info.nickname || "未命名达人"}`;
    }
  }

  async function mountSheetAssistant() {
    const root = document.createElement("div");
    root.id = ROOT_ID;

    const button = createButton("cia-floating-button", "填表");
    const panel = document.createElement("section");
    panel.className = "cia-panel";
    panel.setAttribute("aria-label", "达人信息填表工具");

    const title = document.createElement("h2");
    title.textContent = "填入达人数据";

    const hint = document.createElement("p");
    hint.className = "cia-status";
    hint.textContent = "点击“填入表格”后，会点击顶部“添加一行”，然后直接填入当前焦点行。";

    const latest = document.createElement("p");
    latest.className = "cia-status";

    const actions = document.createElement("div");
    actions.className = "cia-actions";

    const fillButton = createButton("", "填入表格");
    const copyRowButton = createButton("", "复制表格行");
    const status = document.createElement("p");
    status.className = "cia-status";
    status.setAttribute("role", "status");

    // ── 添加微信按钮（填表左边） ──
    const addWechatBtn = document.createElement("button");
    addWechatBtn.className = "cia-add-wechat-btn";
    addWechatBtn.textContent = "微";
    addWechatBtn.title = "复制微信号并打开微信";
    addWechatBtn.style.cssText = "width:56px;height:56px;border:0;border-radius:28px;background:#07c160;color:#fff;cursor:pointer;font-size:18px;font-weight:700;box-shadow:0 12px 28px rgba(7,193,96,0.28);margin-right:8px;";
    addWechatBtn.addEventListener("click", async () => {
      const info = await storageGet(storageKey);
      const wechat = info?.wechat || "";
      if (!wechat) {
        status.textContent = "⚠ 还没有达人数据或没有微信号";
        return;
      }
      try {
        await navigator.clipboard.writeText(wechat);
        status.textContent = `已复制微信号: ${wechat}，正在打开微信...`;
      } catch {
        status.textContent = `微信号: ${wechat}（请手动复制添加）`;
      }
      try { window.open("weixin://", "_blank"); } catch { }
    });

    // 按钮容器：微 + 填表 横排
    const btnContainer = document.createElement("div");
    btnContainer.style.cssText = "display:flex;flex-direction:row;align-items:center;gap:0;";
    btnContainer.append(addWechatBtn, button);

    actions.append(fillButton, copyRowButton);
    panel.append(title, hint, latest, actions, status);
    root.append(panel, btnContainer);
    document.documentElement.append(root);

    button.addEventListener("click", async () => {
      const isOpen = panel.classList.toggle("cia-panel-open");
      if (!isOpen) {
        return;
      }

      const info = await storageGet(storageKey);
      latest.textContent = info ? `最新数据：${info.nickname || "未命名达人"}` : "还没有最新达人数据";
      status.textContent = "";
    });
    fillButton.addEventListener("click", () => fillSheet(status));
    copyRowButton.addEventListener("click", async () => {
      const info = await storageGet(storageKey);

      if (!info || !info.sheetRow) {
        status.textContent = "还没有最新达人数据，请先在微信小店页面采集一次";
        return;
      }

      await copyText(info.sheetRow);
      status.textContent = "已复制表格行，可直接在第一格粘贴";
    });

    // Auto-fill when opened from 添加到达人跟进表
    (async () => {
      // 轮询 _autoFill 标记（最多等 6 秒，跨标签页 storage 传播需要时间）
      let autoFill = false;
      for (let attempt = 0; attempt < 30; attempt++) {
        autoFill = await storageGet(storageKey + "_autoFill");
        if (autoFill) break;
        await sleep(200);
      }
      if (autoFill) {
        await storageSet(storageKey + "_autoFill", false);
        // Wait for sheet DOM key element to appear
        for (let attempt = 0; attempt < 60; attempt++) {
          const addBtn = document.querySelector('[aria-label="添加一行"]') ||
            Array.from(document.querySelectorAll("button,[role='button']")).find(
              (n) => cleanValue(n.textContent || "").includes("添加一行")
            );
          if (addBtn) break;
          await sleep(300);
        }
        // Wait for data to be synced
        for (let attempt = 0; attempt < 30; attempt++) {
          const info = await storageGet(storageKey);
          if (info && info.sheetRow) break;
          await sleep(200);
        }
        status.textContent = "正在自动填入...";
        // Small delay for Vue reactivity
        await sleep(800);
        await fillSheet(status);
        // 弹出 sonner 提示达人等级未自动生成
        const filledInfo = await storageGet(storageKey);
        if (filledInfo) {
          const salesGrade = filledInfo.salesAmount ? getSalesGrade(filledInfo.salesAmount) : null;
          const avgGrade = filledInfo.liveAvgAmount ? getAvgOrderGrade(filledInfo.liveAvgAmount) : null;
          const scoreGrade = filledInfo.score ? getScoreGrade(filledInfo.score) : null;
          if (!salesGrade || !avgGrade || !scoreGrade) {
            const missing = [];
            if (!filledInfo.salesAmount) missing.push("带货销售额");
            if (!filledInfo.liveAvgAmount) missing.push("场均成交额");
            if (!filledInfo.score) missing.push("达人评分");
            showSonner("❌ 缺少" + missing.join("、") + "，请到表格中手动填写【达人等级】", "warning");
          }
        }
      }
    })();

  }

  async function togglePanel(panel, form, status) {
    const isOpen = panel.classList.toggle("cia-panel-open");

    if (isOpen) {
      // 提取数据（不再自动点击获取联系方式）
      const quickName = findNicknameInDom() ||
        findByLabels(getPageText(), labels.nickname, "[^\n，,。；;：:]{2,30}") || "";
      const dupInfo = quickName ? await checkDuplicate(quickName) : null;
      const isDuplicate = dupInfo?.duplicate === true;

      let info;
      if (isImPage()) {
        // IM 页面：直接用 storage 已有数据，不解析 DOM
        info = await storageGet(storageKey) || {};
        console.log("[CIA Debug] IM页 storage加载 完整dump", JSON.stringify({
          ...info,
          sheetRowPreview: (info.sheetRow || "").substring(0, 80),
          keyCount: Object.keys(info).length
        }, null, 2));

        // 先尝试从 popover 提取
        let contactInfo = extractContactFromPopover();
        debugLog("togglePanel IM: 首次popover提取", contactInfo);
        if (contactInfo.wechat && !info.wechat) info.wechat = contactInfo.wechat;
        if (contactInfo.phone && !info.phone) info.phone = contactInfo.phone;

        // 如果 storage 和 popover 都没拿到联系方式，主动点击查看联系方式
        if (!info.wechat && !info.phone) {
          const link = findContactLink();
          if (link) {
            debugLog("togglePanel IM: 重新点击查看联系方式按钮");
            try {
              link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
            } catch (e) {
              link.click();
            }
            await sleep(800);
            contactInfo = extractContactFromPopover();
            if (contactInfo.wechat && !info.wechat) info.wechat = contactInfo.wechat;
            if (contactInfo.phone && !info.phone) info.phone = contactInfo.phone;
            debugLog("togglePanel IM: 联系方式提取结果", contactInfo);
            if (contactInfo.wechat || contactInfo.phone) {
              await saveContactToStorage(contactInfo);
            }
          }
        }
      } else {
        info = await extractCreatorInfo();
        console.log("[CIA Debug] 达人页提取", JSON.stringify({
          nickname: info.nickname,
          salesAmount: info.salesAmount,
          liveAvgAmount: info.liveAvgAmount
        }));
        // 合并 storage 已有数据：页面提取不到的字段，用之前的数据补上
        const stored = await storageGet(storageKey) || {};
        const mergeFields = [
          'nickname','wechat','phone','score','salesAmount','averageOrderValue',
          'fansCount','cooperationMethod','fanProfileGender','fanProfileAge',
          'fanProfileRegion','fanProfileDemographic','fanProfileShopping',
          'fanProfilePurchasing','fanProfile','totalSales','buyerCount',
          'repeatCustomers','categoryShare1','categoryShare2','categoryShare3',
          'sourceUrl','capturedAt','liveSales','liveAvgAmount','liveAvgViewers',
          'liveTotalShows','videoSales','videoAvgAmount','videoAvgLikes','videoTotalVideos'
        ];
        for (const key of mergeFields) {
          if (!info[key] && stored[key]) {
            info[key] = stored[key];
          }
        }
      }

      // ── 达人广场详情页：每次点击采集先清空旧联系方式 ──
      const isFinderDetail = location.hostname === "store.weixin.qq.com" &&
        location.pathname === "/shop/findersquare/finder-detail";
      if (isFinderDetail) {
        // 清除 merge 进来的上个达人的联系方式，从当前页重新提取
        info.wechat = "";
        info.phone = "";
        debugLog("togglePanel finder-detail: 已清空旧联系方式，准备从 popover 重新提取");
      }

      // ── 非 IM 页：尝试点击"联系"弹出 popover 提取联系方式 ──
      if (!isImPage() && !isWeixinSheetPage()) {
        const link = findContactLink();
        if (link && (!info.wechat || !info.phone)) {
          debugLog("togglePanel: 点击查看联系方式按钮", { tag: link.tagName, text: (link.textContent || "").trim() });
          try {
            link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
          } catch (e) {
            link.click();
          }
          await sleep(800);
          const contactInfo = extractContactFromPopover();
          if (contactInfo.wechat && !info.wechat) info.wechat = contactInfo.wechat;
          if (contactInfo.phone && !info.phone) info.phone = contactInfo.phone;
          if (contactInfo.wechat || contactInfo.phone) {
            debugLog("togglePanel: popover 提取到联系方式", contactInfo);
          }
        }
      }

      // ── 存储保存 ──
      if (!isImPage()) {
        console.log("[CIA Debug] 保存到storage", JSON.stringify({
          nickname: info.nickname,
          salesAmount: info.salesAmount,
          liveAvgAmount: info.liveAvgAmount
        }));
        await saveLatestInfo(info);
      }

      // 重复检测：仅清空表单显示
      if (isDuplicate) {
        info.wechat = "";
        info.phone = "";
      }

      showDuplicateWarning(dupInfo);

      console.log("[CIA Debug] 表单赋值前 info.wechat=%s info.phone=%s", info.wechat, info.phone);

      form.querySelector("#cia-nickname").value = info.nickname;
      form.querySelector("#cia-wechat").value = info.wechat;
      form.querySelector("#cia-phone").value = info.phone;
      form.querySelector("#cia-score").value = info.score;
      form.querySelector("#cia-sales-amount").value = info.salesAmount;
      form.querySelector("#cia-live-avg-amount").value = info.liveAvgAmount;

      console.log("[CIA Debug] 表单填充后读取", JSON.stringify({
        salesInput: document.querySelector("#cia-sales-amount")?.value,
        liveAvgInput: document.querySelector("#cia-live-avg-amount")?.value
      }));
      form.querySelector("#cia-average-order-value").value = info.averageOrderValue;
      form.querySelector("#cia-fans-count").value = info.fansCount;
      form.querySelector("#cia-cooperation-method").value = info.cooperationMethod;
      form.querySelector("#cia-fan-profile-gender").value = info.fanProfileGender;
      form.querySelector("#cia-fan-profile-age").value = info.fanProfileAge;
      form.querySelector("#cia-fan-profile-region").value = info.fanProfileRegion;
      form.querySelector("#cia-fan-profile-demographic").value = info.fanProfileDemographic;
      form.querySelector("#cia-fan-profile-shopping").value = info.fanProfileShopping;
      form.querySelector("#cia-fan-profile-purchasing").value = info.fanProfilePurchasing;
      form.querySelector("#cia-fan-profile").value = info.fanProfile;
      form.querySelector("#cia-total-sales").value = info.totalSales;
      form.querySelector("#cia-buyer-count").value = info.buyerCount;
      form.querySelector("#cia-repeat-customers").value = info.repeatCustomers;
      form.querySelector("#cia-category-share-1").value = info.categoryShare1;
      form.querySelector("#cia-category-share-2").value = info.categoryShare2;
      form.querySelector("#cia-category-share-3").value = info.categoryShare3;
      form.querySelector("#cia-source-url").value = info.sourceUrl;
      form.querySelector("#cia-captured-at").value = info.capturedAt;
      form.querySelector("#cia-live-sales").value = info.liveSales;
      form.querySelector("#cia-live-avg-amount").value = info.liveAvgAmount;
      form.querySelector("#cia-live-avg-viewers").value = info.liveAvgViewers;
      form.querySelector("#cia-live-total-shows").value = info.liveTotalShows;
      form.querySelector("#cia-video-sales").value = info.videoSales;
      form.querySelector("#cia-video-avg-amount").value = info.videoAvgAmount;
      form.querySelector("#cia-video-avg-likes").value = info.videoAvgLikes;
      form.querySelector("#cia-video-total-videos").value = info.videoTotalVideos;

      // 更新等级圆环
      updateGradeCircles();

      if (status) {
        status.textContent = "已获取当前页面信息";
      }
    }
  }

  // ─── IM聊天页：自动获取联系方式 ──────────────────
  function isImPage() {
    return location.hostname === "store.weixin.qq.com" &&
      (location.pathname === "/shop/kf/collab/im" ||
       location.pathname.startsWith("/shop/kf/collab/im"));
  }

  function extractContactFromPopover() {
    // 基于真实 DOM 结构提取联系方式
    // 结构: .contact-popover__item > i(class包含wechat/call) + span.contact-popover__value(有值) / .contact-popover__empty(暂无)

    let wechat = "", phone = "";

    // 查找所有 contact-popover__item
    const items = document.querySelectorAll('.contact-popover__item');
    for (const item of items) {
      const icon = item.querySelector('i');
      if (!icon) continue;

      const iconClass = icon.className || '';

      // 微信号条目：含 wechat 图标的
      if (iconClass.includes('wechat')) {
        const valueEl = item.querySelector('.contact-popover__value');
        if (valueEl) wechat = valueEl.textContent.trim();
        // valueEl 不存在表示 "暂无"，wechat 保持 ""
      }

      // 手机号码条目：含 call-on 图标的
      if (iconClass.includes('call')) {
        const valueEl = item.querySelector('.contact-popover__value');
        if (valueEl) phone = valueEl.textContent.trim();
      }
    }

    return { wechat, phone };
  }

  function findContactLink() {
    // 多种策略查找"查看联系方式"按钮
    // 策略1: DOM 选择器（不用 isVisible 过滤——按钮可能在过渡动画中）
    let el = document.querySelector('a.kf-link.contact-link');
    if (el) return el;

    // 策略2: 所有可点击元素中包含"查看联系方式"的
    el = Array.from(document.querySelectorAll('a, button, div, span, [role="button"]')).find(n =>
      (n.textContent || '').includes('查看联系方式') &&
      !n.closest('#creator-info-assistant-root')
    );
    if (el) return el;

    // 策略3: 任何以"联系"开头且自身文本较短的可点击元素
    el = Array.from(document.querySelectorAll('a, button, div, span, [role="button"]')).find(n => {
      const text = (n.textContent || '').trim();
      return /^联系/.test(text) && text.length <= 6 &&
        !n.closest('#creator-info-assistant-root');
    });
    if (el) return el;

    // 策略4: 任何 weui 样式的"联系"按钮（weui-desktop-btn 等）
    el = Array.from(document.querySelectorAll('[class*="weui"]')).find(n => {
      const text = (n.textContent || '').trim();
      return (text === '联系' || text === '查看联系方式') &&
        !n.closest('#creator-info-assistant-root');
    });
    if (el) return el;

    return null;
  }

  /** 保存联系方式到 storage（有已有数据则合并，无则新建） */
  async function saveContactToStorage(contact) {
    const existing = await storageGet(storageKey);
    if (existing) {
      existing.wechat = contact.wechat || existing.wechat || "";
      existing.phone = contact.phone || existing.phone || "";
      existing.sheetRow = createSheetRow(existing);
      await storageSet(storageKey, existing);
      debugLog("IM page: 联系方式已合并存入storage", { wechat: contact.wechat, phone: contact.phone });
    } else {
      const newData = {
        wechat: contact.wechat || "",
        phone: contact.phone || "",
        sourceUrl: location.href,
        capturedAt: new Date().toLocaleString()
      };
      newData.sheetRow = createSheetRow(newData);
      await storageSet(storageKey, newData);
      debugLog("IM page: 联系方式已存入新记录", { wechat: contact.wechat, phone: contact.phone });
    }
  }

  async function mountImPage() {
    debugLog("IM page: 自动采集联系方式");

    // 先等页面渲染完成
    await sleep(1500);

    // 如果 popover 已经显示，直接提取（不需要找按钮）
    if (document.querySelector('.contact-popover')) {
      const contact = extractContactFromPopover();
      debugLog("IM page: popover 已存在，直接提取", contact);
      if (contact.wechat || contact.phone) {
        await saveContactToStorage(contact);
      }
      return;
    }

    let foundContact = false;
    debugLog("IM page: 开始轮询查找联系方式按钮");
    for (let attempt = 0; attempt < 25; attempt++) {
      const contactLink = findContactLink();
      if (contactLink) {
        debugLog("IM page: 找到查看联系方式按钮", { tag: contactLink.tagName, text: contactLink.textContent?.trim() });

        // 点击弹出popover
        try {
          contactLink.dispatchEvent(new MouseEvent("click", {
            bubbles: true, cancelable: true, view: window
          }));
        } catch (e) {
          contactLink.click();
        }

        await sleep(600);

        let contact = null;
        for (let retry = 0; retry < 8; retry++) {
          contact = extractContactFromPopover();
          if (contact && (contact.wechat || contact.phone)) break;
          await sleep(300);
        }

        if (!contact) contact = { wechat: "", phone: "" };
        debugLog("IM page: 提取到联系方式", contact);

        if (contact.wechat || contact.phone) {
          await saveContactToStorage(contact);
          foundContact = true;
        }
        break;
      }
      await sleep(500);
    }

    if (!foundContact) {
      debugLog("IM page: 轮询结束，未找到联系方式按钮");
    }
  }

  function mount() {
    if (isWeixinSheetPage()) {
      mountSheetAssistant();
      return;
    }

    if (isTalentSquarePage()) {
      mountTalentSquareDuplicateCheck();
      return;
    }

    if (isImPage()) {
      mountImPage();
      // 不 return，继续走通用采集UI
    }

    const root = document.createElement("div");
    root.id = ROOT_ID;

    const button = document.createElement("button");
    button.className = "cia-floating-button";
    button.type = "button";
    button.textContent = "采集";

    const panel = document.createElement("section");
    panel.className = "cia-panel";
    panel.setAttribute("aria-label", "达人信息采集表单");

    const title = document.createElement("h2");
    title.textContent = "达人信息";

    const form = document.createElement("form");
    form.className = "cia-form";
    form.append(
      createField("cia-nickname", "达人昵称", "", "例如：美歌学堂"),
      createField("cia-wechat", "微信号", "", "例如：wxid_hkyiwlyjr9xy12"),
      createField("cia-phone", "手机号", "", "例如：18948162148"),
      createField("cia-score", "达人评分", "", "例如：4.76"),
      createField("cia-sales-amount", "带货销售额", "", "例如：23.5万"),
      createField("cia-average-order-value", "客单价", "", "例如：89元"),
      createField("cia-fans-count", "粉丝数", "", "例如：12.8万"),
      createField("cia-cooperation-method", "合作方式", "", "例如：直播、短视频"),
      createField("cia-fan-profile-gender", "粉丝特征-性别", "", "例如：女 94.1%"),
      createField("cia-fan-profile-age", "粉丝特征-年龄", "", "例如：40岁-49岁 39.7%"),
      createField("cia-fan-profile-region", "粉丝特征-地域", "", "例如：三线城市 22.4%"),
      createField("cia-fan-profile-demographic", "粉丝特征-人群", "", "例如：小镇女 39%"),
      createField("cia-fan-profile-shopping", "粉丝特征-购物偏好", "", "例如：教育培训 90%"),
      createField("cia-fan-profile-purchasing", "粉丝特征-购买力", "", "例如：￥50以下 95.3%"),
      createField("cia-fan-profile", "粉丝特征(汇总)", "", "例如：女性 25-34岁"),
      createField("cia-total-sales", "总销量", "", "例如：2.1万件"),
      createField("cia-buyer-count", "跟买人数", "", "例如：836人"),
      createField("cia-repeat-customers", "回头客", "", "例如：18%"),
      createField("cia-category-share-1", "品类占比1", "", "例如：运动户外 84.3%"),
      createField("cia-category-share-2", "品类占比2", "", "例如：个人护理 13.7%"),
      createField("cia-category-share-3", "品类占比3", "", "例如：美妆护肤 1.4%"),
      createField("cia-source-url", "来源页面", "", ""),
      createField("cia-captured-at", "采集时间", "", ""),
      createField("cia-live-sales", "直播带货-直播销售额", "", "例如：￥50万-100万"),
      createField("cia-live-avg-amount", "直播带货-场均成交额", "", "例如：￥1万-5万"),
      createField("cia-live-avg-viewers", "直播带货-场均观看人数", "", "例如：1万-3万"),
      createField("cia-live-total-shows", "直播带货-总带货场次", "", "例如：25"),
      createField("cia-video-sales", "短视频带货-视频销售额", "", "例如：￥0"),
      createField("cia-video-avg-amount", "短视频带货-条均成交额", "", "例如：￥0"),
      createField("cia-video-avg-likes", "短视频带货-条均点赞数", "", "例如：0"),
      createField("cia-video-total-videos", "短视频带货-总带货条数", "", "例如：0")
    );

    // ── 手动编辑表单自动保存到storage ──
    let _ciaFormSaveTimer = null;
    form.addEventListener('input', () => {
      clearTimeout(_ciaFormSaveTimer);
      _ciaFormSaveTimer = setTimeout(async () => {
        const formValues = readFormInfo();
        const stored = await storageGet(storageKey) || {};
        const merged = { ...stored, ...formValues };
        const hasData = Object.values(formValues).some(v => v);
        if (!hasData) return;
        merged.sheetRow = createSheetRow(merged);
        await storageSet(storageKey, merged);
        updateGradeCircles();
      }, 500);
    });

    const actions = document.createElement("div");
    actions.className = "cia-actions";

    const refreshButton = document.createElement("button");
    refreshButton.type = "button";
    refreshButton.textContent = "重新获取";

    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.textContent = "复制信息";

    const addToSheetButton = document.createElement("button");
    addToSheetButton.type = "button";
    addToSheetButton.textContent = "添加到达人跟进表";

    const status = document.createElement("p");
    status.className = "cia-status";
    status.setAttribute("role", "status");

    actions.append(refreshButton, copyButton, addToSheetButton);
    panel.append(title, createWarningBanner(), form, actions, status);
    const buttonRow = document.createElement("div");
    buttonRow.className = "cia-button-row";
    const compCircle = document.createElement("div");
    compCircle.id = "cia-grade-comprehensive";
    compCircle.className = "cia-grade-circle-comprehensive";
    compCircle.textContent = "--";
    compCircle.title = "综合达人评分";
    compCircle.style.background = "#e5e7eb";
    buttonRow.append(
      createGradeCircle("cia-grade-sales", "带货销售额等级"),
      createGradeCircle("cia-grade-avg-order", "场均成交额等级"),
      createGradeCircle("cia-grade-score", "达人评分等级"),
      compCircle,
      button
    );
    root.append(panel, buttonRow);
    document.documentElement.append(root);

    button.addEventListener("click", () => togglePanel(panel, form, status));
    refreshButton.addEventListener("click", async () => {
      panel.classList.remove("cia-panel-open");
      await togglePanel(panel, form, status);
    });
    copyButton.addEventListener("click", async () => {
      const text = copyFormData(form);

      try {
        await copyText(text);
        status.textContent = "已复制到剪贴板";
      } catch (error) {
        status.textContent = "复制失败，请手动选择表单内容";
      }
    });
    addToSheetButton.addEventListener("click", () => addCurrentCreatorToSheet(status));

    // 自动初始化等级圆环（无需点击采集）
    (async () => {
      // IM 页面不执行自动填充，交给 togglePanel
      if (isImPage()) return;
      // 等页面渲染
      await sleep(1200);
      // 轮询直到评分和场均成交额出现（页面数据加载完成）
      let score = "", avgOrder = "";
      for (let attempt = 0; attempt < 5; attempt++) {
        score = findScoreInDom();
        if (!avgOrder) {
          const text = getPageText();
          avgOrder = findMetricByLabels(text, ["场均成交额"]) || "";
        }
        if (score && avgOrder) break;
        await sleep(500);
      }
      if (!score) return; // 页面无达人数据
      const text = getPageText();
      const salesAmount = findMetricByLabels(text, labels.salesAmount);
      if (!avgOrder) avgOrder = findMetricByLabels(text, ["场均成交额"]) || "";
      const scoreInput = document.querySelector("#cia-score");
      const salesInput = document.querySelector("#cia-sales-amount");
      const avgInput = document.querySelector("#cia-live-avg-amount");
      if (scoreInput) scoreInput.value = score;
      if (salesInput) salesInput.value = salesAmount;
      if (avgInput) avgInput.value = avgOrder;
      updateGradeCircles();
    })();
  }

  mount();
})();

(function () {
  "use strict";

  const CACHE_KEY = "jcc-guide-maomi-snapshot-v1";
  const CACHE_VERSION = 1;
  const STATUS_KEY = "jcc-guide-maomi-sync-status-v1";
  const LEGACY_CACHE_KEYS = ["jcc-guide-synced-snapshot-v1", "jcc-guide-sync-status-v1"];
  const STATIC_MAOMI = window.JCC_MAOMI_DATA || null;
  const STATIC_LINEUP = window.JCC_LINEUP_DATA || null;
  const BASE_STATIC_SIGNATURE = snapshotSignature(STATIC_MAOMI, STATIC_LINEUP);
  const GITHUB_REPO = "zhangr16/zzHouse";
  const GITHUB_BRANCH = "main";
  const SNAPSHOT_DIR = "jcc-guide/assets/js";
  const REMOTE_SOURCES = [
    {
      id: "jsdelivr",
      label: "jsDelivr",
      base: `https://cdn.jsdelivr.net/gh/${GITHUB_REPO}@${GITHUB_BRANCH}/${SNAPSHOT_DIR}`,
      crossOrigin: true,
    },
    {
      id: "fastly",
      label: "Fastly",
      base: `https://fastly.jsdelivr.net/gh/${GITHUB_REPO}@${GITHUB_BRANCH}/${SNAPSHOT_DIR}`,
      crossOrigin: true,
    },
    {
      id: "raw",
      label: "GitHub Raw",
      base: `https://raw.githubusercontent.com/${GITHUB_REPO}/${GITHUB_BRANCH}/${SNAPSHOT_DIR}`,
      crossOrigin: true,
    },
    {
      id: "origin",
      label: "当前站点",
      base: "assets/js",
      crossOrigin: false,
    },
  ];
  const REQUEST_TIMEOUT_MS = 15000;

  let syncing = false;
  let toastTimer = 0;
  let resetTimer = 0;

  function getStorage(name) {
    try {
      return window[name] || null;
    } catch (error) {
      return null;
    }
  }

  function snapshotSignature(maomi, lineup) {
    const generation = String(maomi?.meta?.generation || maomi?.meta?.updatedAt || "").trim();
    const gameVersion = String(maomi?.meta?.gameVersion || lineup?.gameVersion || "").trim();
    const lineupUpdatedAt = String(lineup?.updatedAt || "").trim();
    const lineupCodeUpdatedAt = String(lineup?.lineupCodeUpdatedAt || "").trim();
    const compCount = Array.isArray(lineup?.comps) ? lineup.comps.length : 0;
    return [generation, gameVersion, lineupUpdatedAt, lineupCodeUpdatedAt, compCount].join("|");
  }

  function isValidSnapshot(maomi, lineup) {
    return Boolean(
      maomi &&
        typeof maomi === "object" &&
        maomi.meta &&
        typeof maomi.meta === "object" &&
        maomi.catalog &&
        Array.isArray(maomi.catalog.units) &&
        maomi.catalog.units.length &&
        maomi.stats &&
        typeof maomi.stats === "object" &&
        lineup &&
        typeof lineup === "object" &&
        Array.isArray(lineup.comps) &&
        lineup.comps.length
    );
  }

  function activeSnapshot() {
    return {
      maomi: window.JCC_MAOMI_DATA || null,
      lineup: window.JCC_LINEUP_DATA || null,
    };
  }

  function removeCache() {
    try {
      const storage = getStorage("localStorage");
      if (storage) storage.removeItem(CACHE_KEY);
    } catch (error) {}
  }

  function cleanupLegacyCache() {
    try {
      const storage = getStorage("localStorage");
      if (!storage) return;
      LEGACY_CACHE_KEYS.forEach((key) => storage.removeItem(key));
    } catch (error) {}
  }

  function readCache() {
    try {
      const storage = getStorage("localStorage");
      if (!storage) return null;
      const raw = storage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== CACHE_VERSION) return null;
      if (parsed.baseStaticSignature !== BASE_STATIC_SIGNATURE) return null;
      if (!isValidSnapshot(parsed.maomiData, parsed.lineupData)) return null;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  function restoreCachedSnapshot() {
    cleanupLegacyCache();
    const cached = readCache();
    if (!cached) {
      try {
        const storage = getStorage("localStorage");
        if (storage && storage.getItem(CACHE_KEY)) removeCache();
      } catch (error) {}
      return false;
    }
    window.JCC_MAOMI_DATA = cached.maomiData;
    window.JCC_LINEUP_DATA = cached.lineupData;
    return true;
  }

  function formatUpdatedDate(value) {
    const match = String(value || "")
      .trim()
      .match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (!match) return String(value || "").trim();
    return `${match[1]}.${match[2].padStart(2, "0")}.${match[3].padStart(2, "0")}`;
  }

  function getElements() {
    return {
      button: document.querySelector("#updatePill"),
      label: document.querySelector("#updatePill .sync-label"),
      date: document.querySelector("#updatePillDate"),
      toast: document.querySelector("#syncToast"),
    };
  }

  function updateButtonDate(value) {
    const { date } = getElements();
    const displayDate = formatUpdatedDate(value);
    if (date && displayDate) date.textContent = displayDate;
  }

  function setButtonState(state, labelText) {
    const { button, label } = getElements();
    if (!button) return;
    if (resetTimer) {
      window.clearTimeout(resetTimer);
      resetTimer = 0;
    }
    button.classList.toggle("is-syncing", state === "syncing");
    button.classList.toggle("is-success", state === "success");
    button.classList.toggle("has-error", state === "error");
    button.disabled = state === "syncing" || state === "success";
    button.setAttribute("aria-busy", state === "syncing" ? "true" : "false");
    if (state === "syncing") {
      button.setAttribute("aria-label", "正在同步 MaomiTFT 最新快照");
      button.title = "正在同步 MaomiTFT 最新快照…";
    } else if (state === "error") {
      button.setAttribute("aria-label", "同步失败，点击重试");
      button.title = "同步失败，点击重试";
    } else if (state === "success") {
      button.setAttribute("aria-label", "MaomiTFT 数据同步成功");
      button.title = "MaomiTFT 数据同步成功";
    } else {
      const displayDate = formatUpdatedDate(activeSnapshot().maomi?.meta?.updatedAt);
      const title = displayDate
        ? `点击同步 MaomiTFT 最新快照 · 当前为 ${displayDate} 数据`
        : "点击同步 MaomiTFT 最新快照";
      button.setAttribute("aria-label", title);
      button.title = title;
    }
    if (label && labelText) label.textContent = labelText;
  }

  function showToast(message, type = "progress", duration = 0) {
    const { toast } = getElements();
    if (!toast) return;
    if (toastTimer) {
      window.clearTimeout(toastTimer);
      toastTimer = 0;
    }
    toast.textContent = message;
    toast.className = `sync-toast is-${type}`;
    toast.hidden = false;
    void toast.offsetWidth;
    toast.classList.add("is-visible");
    if (duration > 0) {
      toastTimer = window.setTimeout(() => {
        toast.classList.remove("is-visible");
        toast.hidden = true;
        toastTimer = 0;
      }, duration);
    }
  }

  function describeError(error) {
    const raw = String(error?.message || "未知错误").trim();
    if (/Failed to fetch|NetworkError|Load failed|network request failed/i.test(raw)) {
      return "网络连接失败，请检查网络后重试";
    }
    if (/请求超时|AbortError|aborted/i.test(raw)) {
      return "同步源响应超时，请稍后重试";
    }
    if (/HTTP 5\d\d/.test(raw)) {
      return "同步源暂时不可用，请稍后重试";
    }
    if (/HTTP 404/.test(raw)) {
      return "最新快照尚未发布，请稍后重试";
    }
    return raw.length > 92 ? `${raw.slice(0, 90)}…` : raw;
  }

  function parseWindowSnapshot(source, globalKey) {
    const text = String(source || "")
      .replace(/^\uFEFF/, "")
      .trim();
    const prefix = new RegExp(`^window\\.${globalKey}\\s*=\\s*`);
    if (!prefix.test(text)) throw new Error(`${globalKey} 数据格式不正确`);
    const payload = text.replace(prefix, "").replace(/;\s*$/, "");
    return JSON.parse(payload);
  }

  async function fetchText(url, source, timeoutMs) {
    if (typeof window.fetch !== "function") throw new Error("当前浏览器不支持网络请求");
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : 0;
    try {
      const response = await window.fetch(url, {
        cache: "no-store",
        credentials: source.crossOrigin ? "omit" : "same-origin",
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } finally {
      if (timer) window.clearTimeout(timer);
    }
  }

  async function fetchSnapshotFromSource(source, stamp) {
    const [maomiSource, lineupSource] = await Promise.all([
      fetchText(`${source.base}/maomi-data.js?v=${stamp}`, source, REQUEST_TIMEOUT_MS),
      fetchText(`${source.base}/lineup-data.js?v=${stamp}`, source, REQUEST_TIMEOUT_MS),
    ]);
    const maomiData = parseWindowSnapshot(maomiSource, "JCC_MAOMI_DATA");
    const lineupData = parseWindowSnapshot(lineupSource, "JCC_LINEUP_DATA");
    if (!isValidSnapshot(maomiData, lineupData)) {
      throw new Error(`${source.label} 返回的数据结构不完整`);
    }
    return { maomiData, lineupData, source };
  }

  function formatSyncSummary(snapshot) {
    const date = formatUpdatedDate(snapshot.maomiData?.meta?.updatedAt) || "未知日期";
    const matchCount = Number(snapshot.maomiData?.meta?.matchCount || snapshot.lineupData?.matchCount);
    const compCount = Number(snapshot.lineupData?.compCount || snapshot.lineupData?.comps?.length) || 0;
    return [
      date,
      Number.isFinite(matchCount) && matchCount > 0 ? `${matchCount.toLocaleString("zh-CN")} 局` : "",
      compCount ? `${compCount} 套阵容` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }

  async function syncNow() {
    if (syncing) return;
    const storage = getStorage("localStorage");
    if (!storage) {
      setButtonState("error", "同步失败");
      showToast("当前浏览器无法保存同步数据，请检查隐私模式设置", "error", 7000);
      return;
    }

    syncing = true;
    setButtonState("syncing", "同步中");
    const active = activeSnapshot();
    const activeSignature = snapshotSignature(active.maomi, active.lineup);
    const stamp = Date.now();
    let loaded = null;
    let lastError = null;

    try {
      for (const source of REMOTE_SOURCES) {
        try {
          showToast(`正在检查 ${source.label} 最新快照…`, "progress");
          loaded = await fetchSnapshotFromSource(source, stamp);
          break;
        } catch (error) {
          lastError = error;
          console.warn(`[jcc-sync] ${source.label} 同步失败`, error);
        }
      }

      if (!loaded) throw lastError || new Error("没有可用的同步源");

      const nextSignature = snapshotSignature(loaded.maomiData, loaded.lineupData);
      const unchanged = nextSignature === activeSignature;
      const summary = formatSyncSummary(loaded);

      if (unchanged) {
        syncing = false;
        setButtonState("success", "已同步");
        updateButtonDate(loaded.maomiData?.meta?.updatedAt);
        showToast(`已是最新数据 · ${summary}`, "success", 5000);
        resetTimer = window.setTimeout(() => {
          if (!syncing) setButtonState("idle", "同步");
        }, 5000);
        return;
      }

      const cachePayload = {
        version: CACHE_VERSION,
        savedAt: Date.now(),
        baseStaticSignature: BASE_STATIC_SIGNATURE,
        source: loaded.source.id,
        maomiData: loaded.maomiData,
        lineupData: loaded.lineupData,
      };
      try {
        storage.setItem(CACHE_KEY, JSON.stringify(cachePayload));
      } catch (error) {
        throw new Error("同步成功但浏览器缓存空间不足，无法保存最新数据");
      }

      syncing = false;
      setButtonState("success", "已同步");
      updateButtonDate(loaded.maomiData?.meta?.updatedAt);
      showToast(`同步成功 · ${summary}`, "success");
      try {
        const session = getStorage("sessionStorage");
        if (session) {
          session.setItem(
            STATUS_KEY,
            JSON.stringify({
              type: "success",
              message: `已同步至当前浏览器 · ${summary}`,
            })
          );
        }
      } catch (error) {}
      resetTimer = window.setTimeout(() => {
        window.location.reload();
      }, 450);
    } catch (error) {
      syncing = false;
      console.error("[jcc-sync] 同步失败", error);
      setButtonState("error", "同步失败");
      showToast(`同步失败：${describeError(error)}`, "error", 8000);
    }
  }

  function restorePostReloadStatus() {
    try {
      const session = getStorage("sessionStorage");
      if (!session) return;
      const raw = session.getItem(STATUS_KEY);
      if (!raw) return;
      session.removeItem(STATUS_KEY);
      const status = JSON.parse(raw);
      if (status?.message) {
        showToast(status.message, status.type || "success", 6000);
      }
    } catch (error) {}
  }

  function initUI() {
    const { button, toast } = getElements();
    if (!button) return;
    if (!toast) {
      const created = document.createElement("div");
      created.id = "syncToast";
      created.className = "sync-toast";
      created.setAttribute("role", "status");
      created.setAttribute("aria-live", "polite");
      created.setAttribute("aria-atomic", "true");
      created.hidden = true;
      document.body.appendChild(created);
    }
    button.type = "button";
    button.addEventListener("click", syncNow);
    setButtonState("idle", "同步");
    updateButtonDate(activeSnapshot().maomi?.meta?.updatedAt);
    restorePostReloadStatus();
  }

  restoreCachedSnapshot();

  window.JCC_DATA_SYNC = {
    syncNow,
    clearCache: removeCache,
    getCache: readCache,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initUI, { once: true });
  } else {
    initUI();
  }
})();

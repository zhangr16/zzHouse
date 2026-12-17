(function () {
  "use strict";

  const CACHE_KEY = "jcc-guide-synced-snapshot-v1";
  const CACHE_VERSION = 1;
  const STATUS_KEY = "jcc-guide-sync-status-v1";
  const CORE = window.JCC_SYNC_CORE;
  const STATIC_DATAJ = window.JCC_DATAJ_DATA || null;
  const STATIC_LINEUP = window.JCC_LINEUP_DATA || null;
  const STATIC_FINGERPRINT = snapshotFingerprint(STATIC_DATAJ, STATIC_LINEUP);

  let syncing = false;
  let toastTimer = 0;
  let resetTimer = 0;

  function hashString(input) {
    let hash = 2166136261;
    for (let index = 0; index < input.length; index += 1) {
      hash ^= input.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function snapshotFingerprint(dataj, lineup) {
    try {
      const datajHash = hashString(JSON.stringify(dataj || null));
      const lineupHash = hashString(JSON.stringify(lineup || null));
      return `${datajHash}.${lineupHash}`;
    } catch (error) {
      return "";
    }
  }

  function isValidSnapshot(dataj, lineup) {
    return Boolean(
      dataj &&
        typeof dataj === "object" &&
        dataj.items &&
        dataj.heroes &&
        Array.isArray(dataj.hexes) &&
        lineup &&
        typeof lineup === "object" &&
        Array.isArray(lineup.comps) &&
        lineup.comps.length
    );
  }

  function getStorage(name) {
    try {
      return window[name] || null;
    } catch (error) {
      return null;
    }
  }

  function readCache() {
    try {
      const storage = getStorage("localStorage");
      if (!storage) return null;
      const raw = storage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== CACHE_VERSION) return null;
      if (parsed.baseStaticFingerprint !== STATIC_FINGERPRINT) return null;
      if (!isValidSnapshot(parsed.datajData, parsed.lineupData)) return null;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  function removeCache() {
    try {
      const storage = getStorage("localStorage");
      if (storage) storage.removeItem(CACHE_KEY);
    } catch (error) {
      // Storage may be unavailable in private browsing or restricted webviews.
    }
  }

  function restoreCachedSnapshot() {
    const cached = readCache();
    if (!cached) {
      try {
        const storage = getStorage("localStorage");
        if (storage && storage.getItem(CACHE_KEY)) removeCache();
      } catch (error) {
        // Ignore storage access errors.
      }
      return false;
    }
    window.JCC_DATAJ_DATA = cached.datajData;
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
      button.setAttribute("aria-label", "正在同步 DataJ 最新数据");
      button.title = "正在同步 DataJ 最新数据…";
    } else if (state === "error") {
      button.setAttribute("aria-label", "同步失败，点击重试");
      button.title = "同步失败，点击重试";
    } else if (state === "success") {
      button.setAttribute("aria-label", "DataJ 数据同步成功");
      button.title = "DataJ 数据同步成功";
    } else {
      const displayDate = formatUpdatedDate(window.JCC_DATAJ_DATA?.updatedAt);
      button.setAttribute("aria-label", "点击同步 DataJ 最新数据");
      button.title = displayDate
        ? `点击同步 DataJ 最新数据 · 当前为 ${displayDate} 数据`
        : "点击同步 DataJ 最新数据";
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
      return "DataJ 响应超时，请稍后重试";
    }
    if (/HTTP 5\d\d/.test(raw)) {
      return "DataJ 服务暂时不可用，请稍后重试";
    }
    if (/请求 DataJ 失败/.test(raw)) {
      return raw.replace(/^请求 DataJ 失败/, "DataJ 同步失败");
    }
    return raw.length > 92 ? `${raw.slice(0, 90)}…` : raw;
  }

  function formatSyncSummary(result) {
    const date = formatUpdatedDate(result.datajData.updatedAt);
    const battleCount = Number(result.datajData.battleCount);
    const countText = Number.isFinite(battleCount) ? `${battleCount.toLocaleString("zh-CN")} 局` : "";
    const compCount = Number(result.lineupData.compCount) || result.lineupData.comps.length;
    return [date, countText, `${compCount} 套阵容`].filter(Boolean).join(" · ");
  }

  async function syncNow() {
    if (syncing) return;
    const { button } = getElements();
    if (!CORE || typeof CORE.syncSnapshots !== "function") {
      setButtonState("error", "同步失败");
      showToast("同步模块加载失败，请刷新页面后重试", "error", 7000);
      return;
    }
    const storage = getStorage("localStorage");
    if (!storage) {
      setButtonState("error", "同步失败");
      showToast("当前浏览器无法保存同步数据，请检查隐私模式设置", "error", 7000);
      return;
    }

    syncing = true;
    setButtonState("syncing", "同步中");
    showToast("正在连接 DataJ…", "progress");
    const activeDataj = window.JCC_DATAJ_DATA;
    const activeLineup = window.JCC_LINEUP_DATA;
    const activeFingerprint = snapshotFingerprint(activeDataj, activeLineup);

    try {
      const result = await CORE.syncSnapshots({
        localData: window.JCC_DATA,
        oldDataJ: activeDataj,
        oldLineup: activeLineup,
        fitData: window.JCC_EQUIP_FIT_DATA || { items: [] },
        loadGameData: "auto",
        timeoutMs: 45000,
        gameDataTimeoutMs: 45000,
        retries: 2,
        retryDelayMs: 900,
        onProgress: (progress) => {
          const message = progress?.message || "正在同步…";
          showToast(message, "progress");
          if (button) button.title = message;
        },
      });

      if (!isValidSnapshot(result?.datajData, result?.lineupData)) {
        throw new Error("DataJ 返回的数据结构不完整");
      }

      const nextFingerprint = snapshotFingerprint(result.datajData, result.lineupData);
      const unchanged = nextFingerprint === activeFingerprint;
      const cachePayload = {
        version: CACHE_VERSION,
        savedAt: Date.now(),
        baseStaticFingerprint: STATIC_FINGERPRINT,
        datajData: result.datajData,
        lineupData: result.lineupData,
      };

      try {
        storage.setItem(CACHE_KEY, JSON.stringify(cachePayload));
      } catch (error) {
        throw new Error("同步成功但本地缓存空间不足，无法保存最新数据");
      }

      const summary = formatSyncSummary(result);
      if (unchanged) {
        syncing = false;
        setButtonState("success", "已同步");
        updateButtonDate(result.datajData.updatedAt);
        showToast(`已是最新数据 · ${summary}`, "success", 5000);
        resetTimer = window.setTimeout(() => {
          if (!syncing) setButtonState("idle", "同步");
        }, 5000);
        return;
      }

      syncing = false;
      setButtonState("success", "已同步");
      showToast(`同步成功 · ${summary}`, "success");
      try {
        const session = getStorage("sessionStorage");
        if (session) session.setItem(
          STATUS_KEY,
          JSON.stringify({
            type: "success",
            message: `已同步至当前浏览器 · ${summary}`,
          })
        );
      } catch (error) {
        // A missing sessionStorage only loses the post-reload toast.
      }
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
    } catch (error) {
      // Ignore unavailable sessionStorage.
    }
  }

  function initUI() {
    const { button, toast } = getElements();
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
    if (button) {
      button.type = "button";
      button.addEventListener("click", syncNow);
      setButtonState("idle", "同步");
      updateButtonDate(window.JCC_DATAJ_DATA?.updatedAt);
    }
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

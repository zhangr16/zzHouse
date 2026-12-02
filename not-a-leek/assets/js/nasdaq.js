import { fetchEastmoneyKline } from "./eastmoney-jsonp.js?v=20261202b";

const numberFormat = new Intl.NumberFormat("zh-CN");
const IS_LOCAL_PAGE = location.protocol === "file:" || ["localhost", "127.0.0.1", ""].includes(location.hostname);
const API_BASE = window.NOT_A_LEEK_NASDAQ_API
  ?? `${window.NOT_A_LEEK_API_ORIGIN || (IS_LOCAL_PAGE ? "http://127.0.0.1:3000" : location.origin)}/api/not-a-leek/nasdaq`;
const FAVORITES_KEY = "not-a-leek-nasdaq-favorites-v1";

let indexRange = 60;
let stockRange = 60;
let indexKline = [];
let activeStock = null;
let activeStockKline = [];
let stockFavorites = [];
let stockSearchResults = [];
let stockSearchTimer = 0;
let stockSearchController = null;
let stockLoadToken = 0;
let toastTimer = 0;
const stockKlineCache = new Map();

const elements = {
  dataSource: document.getElementById("data-source"),
  refreshButton: document.getElementById("refresh-button"),
  stockJumpButton: document.getElementById("stock-jump-button"),
  klineTabs: document.getElementById("kline-tabs"),
  klineChart: document.getElementById("kline-chart"),
  klineLast: document.getElementById("kline-last"),
  klinePosition: document.getElementById("kline-position"),
  klineMa20: document.getElementById("kline-ma20"),
  klineVolumeRatio: document.getElementById("kline-volume-ratio"),
  stockCard: document.getElementById("stock-card"),
  stockTabs: document.getElementById("stock-tabs"),
  stockSearchForm: document.getElementById("stock-search-form"),
  stockSearchInput: document.getElementById("stock-search-input"),
  stockSearchResults: document.getElementById("stock-search-results"),
  stockSearchStatus: document.getElementById("stock-search-status"),
  stockQuick: document.getElementById("stock-quick"),
  watchlistCount: document.getElementById("watchlist-count"),
  stockFavorites: document.getElementById("stock-favorites"),
  stockEmpty: document.getElementById("stock-empty"),
  stockDetail: document.getElementById("stock-detail"),
  stockName: document.getElementById("stock-name"),
  stockCode: document.getElementById("stock-code"),
  stockFavoriteToggle: document.getElementById("stock-favorite-toggle"),
  stockLast: document.getElementById("stock-last"),
  stockChange: document.getElementById("stock-change"),
  stockPosition: document.getElementById("stock-position"),
  stockMa20: document.getElementById("stock-ma20"),
  stockChart: document.getElementById("stock-chart"),
  toast: document.getElementById("toast")
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function signedPercent(value, digits = 2) {
  const number = Number(value) || 0;
  return `${number > 0 ? "+" : ""}${number.toFixed(digits)}%`;
}

function formatAmount(value) {
  const number = Number(value) || 0;
  if (number >= 1e12) return `${(number / 1e12).toFixed(2)} 万亿`;
  if (number >= 1e8) return `${(number / 1e8).toFixed(0)} 亿`;
  if (number >= 1e4) return `${(number / 1e4).toFixed(0)} 万`;
  return numberFormat.format(number);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { elements.toast.hidden = true; }, 2800);
}

function apiUrl(path, params = {}) {
  const url = new URL(`${API_BASE.replace(/\/$/, "")}${path}`, location.href);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  });
  return url.href;
}

async function fetchJson(path, { params, signal, timeout = 10000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const abort = () => controller.abort();
  signal?.addEventListener?.("abort", abort, { once: true });
  try {
    const response = await fetch(apiUrl(path, params), { cache: "no-store", signal: controller.signal });
    if (!response.ok) {
      let detail = "";
      try {
        const body = await response.json();
        if (body?.error) detail = `：${body.error}`;
      } catch {}
      throw new Error(`HTTP ${response.status}${detail}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", abort);
  }
}

function friendlyApiError(error) {
  return /HTTP 404/.test(String(error?.message || ""))
    ? `接口 404：后端服务未连接（${API_BASE}），请先部署 server`
    : error?.message || "请稍后重试";
}

function movingAverage(rows, period) {
  const values = new Array(rows.length).fill(null);
  let sum = 0;
  for (let index = 0; index < rows.length; index += 1) {
    const close = Number(rows[index].close);
    if (!Number.isFinite(close)) continue;
    sum += close;
    if (index >= period) {
      const previous = Number(rows[index - period].close);
      if (Number.isFinite(previous)) sum -= previous;
    }
    if (index >= period - 1) values[index] = sum / period;
  }
  return values;
}

function svgLinePath(values, xFor, yFor) {
  let path = "";
  let started = false;
  values.forEach((value, index) => {
    if (!Number.isFinite(value)) {
      started = false;
      return;
    }
    path += `${started ? " L" : " M"} ${xFor(index).toFixed(2)} ${yFor(value).toFixed(2)}`;
    started = true;
  });
  return path.trim();
}

function normalizeKlineRows(kline) {
  return (Array.isArray(kline) ? kline : [])
    .map(row => {
      const rawChange = row.changePercent;
      const changePercent = rawChange === null || rawChange === undefined || rawChange === ""
        ? null
        : Number(rawChange);
      return {
        date: String(row.date || ""),
        open: Number(row.open),
        close: Number(row.close),
        high: Number(row.high),
        low: Number(row.low),
        amount: Number(row.amount) || 0,
        changePercent: Number.isFinite(changePercent) ? changePercent : null
      };
    })
    .filter(row => row.date && [row.open, row.close, row.high, row.low].every(Number.isFinite));
}

function axisPrice(value) {
  return value >= 1000 ? Math.round(value).toString() : value.toFixed(2);
}

function buildKlineView(kline, rangeValue, { gradientId = "nasdaq-kline-glow", ariaLabel = "日K走势" } = {}) {
  const rows = normalizeKlineRows(kline);
  if (!rows.length) return null;
  const visibleCount = Math.max(20, Number(rangeValue) || 60);
  const start = Math.max(0, rows.length - visibleCount);
  const data = rows.slice(start);
  const ma5 = movingAverage(rows, 5).slice(start);
  const ma20 = movingAverage(rows, 20).slice(start);
  const width = 960;
  const height = 380;
  const left = 16;
  const right = 74;
  const top = 18;
  const priceBottom = 258;
  const volumeTop = 292;
  const volumeBottom = 348;
  const plotWidth = width - left - right;
  const plotHeight = priceBottom - top;
  const rawMax = Math.max(...data.map(row => row.high));
  const rawMin = Math.min(...data.map(row => row.low));
  const padding = Math.max((rawMax - rawMin) * 0.06, rawMax * 0.002);
  const maxPrice = rawMax + padding;
  const minPrice = rawMin - padding;
  const priceRange = Math.max(maxPrice - minPrice, 0.01);
  const step = plotWidth / data.length;
  const bodyWidth = Math.max(2, Math.min(10, step * 0.58));
  const xFor = index => left + step * index + step / 2;
  const yFor = value => top + ((maxPrice - value) / priceRange) * plotHeight;
  const maxAmount = Math.max(...data.map(row => row.amount), 1);
  const volumeHeight = volumeBottom - volumeTop;
  const grid = Array.from({ length: 5 }, (_, index) => {
    const value = minPrice + (priceRange / 4) * index;
    const y = yFor(value);
    return `<g><line x1="${left}" y1="${y.toFixed(2)}" x2="${width - right}" y2="${y.toFixed(2)}" stroke="rgba(255,255,255,.055)" stroke-dasharray="3 6"/><text x="${width - right + 8}" y="${(y + 3).toFixed(2)}" fill="rgba(218,228,246,.34)" font-size="10">${axisPrice(value)}</text></g>`;
  }).join("");
  const labelStep = Math.max(1, Math.ceil(data.length / 7));
  const xLabels = data.map((row, index) => {
    if (index % labelStep !== 0 && index !== data.length - 1) return "";
    return `<text x="${xFor(index).toFixed(2)}" y="${height - 10}" text-anchor="middle" fill="rgba(218,228,246,.32)" font-size="10">${escapeHtml(row.date.slice(5).replace("-", "/"))}</text>`;
  }).join("");
  const candles = data.map((row, index) => {
    const x = xFor(index);
    const up = row.close >= row.open;
    const color = up ? "#ff6f86" : "#45e0a2";
    const bodyTop = yFor(Math.max(row.open, row.close));
    const bodyBottom = yFor(Math.min(row.open, row.close));
    const bodyHeight = Math.max(1.4, bodyBottom - bodyTop);
    const volumeBarHeight = Math.max(1, (row.amount / maxAmount) * volumeHeight);
    return `<g>
      <title>${escapeHtml(row.date)} · 开 ${row.open.toFixed(2)} · 收 ${row.close.toFixed(2)} · 高 ${row.high.toFixed(2)} · 低 ${row.low.toFixed(2)} · 涨跌 ${signedPercent(row.changePercent ?? 0)} · 成交额 ${formatAmount(row.amount)}</title>
      <line x1="${x.toFixed(2)}" y1="${yFor(row.high).toFixed(2)}" x2="${x.toFixed(2)}" y2="${yFor(row.low).toFixed(2)}" stroke="${color}" stroke-width="1.2"/>
      <rect x="${(x - bodyWidth / 2).toFixed(2)}" y="${bodyTop.toFixed(2)}" width="${bodyWidth.toFixed(2)}" height="${bodyHeight.toFixed(2)}" rx="${Math.min(2, bodyWidth / 2).toFixed(2)}" fill="${color}"/>
      <rect x="${(x - bodyWidth / 2).toFixed(2)}" y="${(volumeBottom - volumeBarHeight).toFixed(2)}" width="${bodyWidth.toFixed(2)}" height="${volumeBarHeight.toFixed(2)}" rx="1" fill="${color}" opacity="${up ? "0.3" : "0.24"}"/>
    </g>`;
  }).join("");
  const last = data[data.length - 1];
  const lastColor = last.close >= last.open ? "#ff6f86" : "#45e0a2";
  const lastY = yFor(last.close);
  const positionPct = rawMax === rawMin ? 50 : ((last.close - rawMin) / (rawMax - rawMin)) * 100;
  const ma20ForLast = ma20[ma20.length - 1];
  const ma20Deviation = Number.isFinite(ma20ForLast) && ma20ForLast ? ((last.close / ma20ForLast) - 1) * 100 : null;
  const recentAmounts = data.slice(-20).map(row => row.amount).filter(value => value > 0);
  const averageAmount = recentAmounts.reduce((sum, value) => sum + value, 0) / Math.max(1, recentAmounts.length);
  const volumeRatio = averageAmount > 0 && last.amount > 0 ? last.amount / averageAmount : null;
  const previous = data[data.length - 2];
  const changePercent = last.changePercent !== null
    ? last.changePercent
    : previous?.close ? ((last.close / previous.close) - 1) * 100 : 0;
  const html = `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(ariaLabel)}">
      <defs>
        <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#67d9ff" stop-opacity=".08"/>
          <stop offset="1" stop-color="#67d9ff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect x="${left}" y="${top}" width="${plotWidth}" height="${plotHeight}" fill="url(#${gradientId})" rx="6"/>
      ${grid}
      <line x1="${left}" y1="${lastY.toFixed(2)}" x2="${width - right}" y2="${lastY.toFixed(2)}" stroke="${lastColor}" stroke-opacity=".4" stroke-dasharray="4 5"/>
      ${candles}
      <path d="${svgLinePath(ma5, xFor, yFor)}" fill="none" stroke="#ffc85a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>
      <path d="${svgLinePath(ma20, xFor, yFor)}" fill="none" stroke="#67d9ff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>
      <text x="${left}" y="${volumeTop - 9}" fill="rgba(218,228,246,.32)" font-size="9">成交额</text>
      <text x="${left}" y="${top - 5}" fill="rgba(218,228,246,.32)" font-size="9">价格</text>
      <rect x="${width - right + 6}" y="${(lastY - 10).toFixed(2)}" width="62" height="20" rx="5" fill="${lastColor}" opacity=".16"/>
      <text x="${width - right + 37}" y="${(lastY + 4).toFixed(2)}" text-anchor="middle" fill="${lastColor}" font-size="10" font-weight="700">${last.close.toFixed(2)}</text>
      ${xLabels}
    </svg>
  `;
  return { html, last, lastColor, positionPct, ma20Deviation, volumeRatio, changePercent };
}

function positionColor(value) {
  return value >= 80 ? "#ff6f86" : value <= 20 ? "#45e0a2" : "#67d9ff";
}

function deviationColor(value) {
  if (value === null) return "rgba(244,247,253,.95)";
  return value > 0.05 ? "#ff6f86" : value < -0.05 ? "#45e0a2" : "#67d9ff";
}

function applySummary(view, refs) {
  refs.last.textContent = view.last.close.toFixed(2);
  refs.last.style.color = view.lastColor;
  refs.position.textContent = `${Math.round(view.positionPct)}%`;
  refs.position.style.color = positionColor(view.positionPct);
  refs.ma20.textContent = view.ma20Deviation === null ? "—" : signedPercent(view.ma20Deviation);
  refs.ma20.style.color = deviationColor(view.ma20Deviation);
}

function renderIndexChart() {
  const view = buildKlineView(indexKline, indexRange, {
    gradientId: "nasdaq-index-glow",
    ariaLabel: "纳斯达克指数日K走势"
  });
  if (!view) {
    elements.klineChart.innerHTML = '<div class="chart-loading">暂无纳斯达克指数走势数据</div>';
    return;
  }
  applySummary(view, { last: elements.klineLast, position: elements.klinePosition, ma20: elements.klineMa20 });
  elements.klineVolumeRatio.textContent = view.volumeRatio === null ? "—" : `${view.volumeRatio.toFixed(2)}x`;
  elements.klineVolumeRatio.style.color = view.volumeRatio === null
    ? "rgba(244,247,253,.95)"
    : view.volumeRatio >= 1.2
      ? "#ffc85a"
      : view.volumeRatio < 0.8
        ? "#45e0a2"
        : "rgba(244,247,253,.95)";
  elements.klineChart.innerHTML = view.html;
}

function applyIndexData(data) {
  indexKline = Array.isArray(data.kline) ? data.kline : [];
  if (!indexKline.length) throw new Error("空 K 线");
  renderIndexChart();
  if (data.cached) {
    const age = Number(data.cacheAgeHours);
    const ageText = Number.isFinite(age)
      ? age < 1 ? "不到 1 小时前" : `${age.toFixed(1)} 小时前`
      : "缓存时间未知";
    elements.dataSource.textContent = `东方财富 · ${data.name || "纳斯达克"}（缓存）`;
    elements.dataSource.title = `实时行情暂不可用，展示 ${ageText} 的缓存`;
    if (data.stale) showToast(`实时行情暂不可用，展示 ${ageText} 的缓存数据`);
  } else {
    const suffix = data.source === "jsonp" ? "（直连）" : "";
    elements.dataSource.textContent = `东方财富 · ${data.name || "纳斯达克"}${suffix}`;
    elements.dataSource.title = "";
  }
}

async function fetchEastmoneyIndex() {
  try {
    return await fetchEastmoneyKline({ secid: "100.IXIC", range: 90, timeout: 8000 });
  } catch {
    const fallback = await fetchEastmoneyKline({ secid: "100.NDX", range: 90, timeout: 8000 });
    if (!/100/.test(fallback.name)) fallback.name = "纳斯达克100";
    return fallback;
  }
}

async function loadIndex(showToastOnError = true) {
  elements.klineChart.innerHTML = '<div class="chart-loading">正在读取纳斯达克指数走势…</div>';
  try {
    const data = await fetchJson("/index", { params: { range: 90 }, timeout: 12000 });
    applyIndexData(data);
    return true;
  } catch (error) {
    try {
      const fallback = await fetchEastmoneyIndex();
      applyIndexData({ ...fallback, source: "jsonp" });
      return true;
    } catch (fallbackError) {
      elements.klineChart.innerHTML = '<div class="chart-loading">纳斯达克指数读取失败：云端接口和浏览器直连都不可用</div>';
      if (showToastOnError) {
        showToast(`纳指读取失败：${friendlyApiError(error)}；直连失败：${fallbackError.message || "未知错误"}`);
      }
      return false;
    }
  }
}

function renderStockChart() {
  const view = buildKlineView(activeStockKline, stockRange, {
    gradientId: "nasdaq-stock-glow",
    ariaLabel: `${activeStock?.name || "个股"}日K走势`
  });
  if (!view) {
    elements.stockChart.innerHTML = '<div class="chart-loading">暂无个股走势数据</div>';
    return;
  }
  applySummary(view, { last: elements.stockLast, position: elements.stockPosition, ma20: elements.stockMa20 });
  elements.stockChange.textContent = signedPercent(view.changePercent);
  elements.stockChange.style.color = view.changePercent > 0.005 ? "#ff6f86" : view.changePercent < -0.005 ? "#45e0a2" : "rgba(244,247,253,.7)";
  elements.stockChart.innerHTML = view.html;
}

function resetStockMetrics() {
  [elements.stockLast, elements.stockChange, elements.stockPosition, elements.stockMa20].forEach(element => {
    element.textContent = "—";
    element.style.color = "rgba(244,247,253,.95)";
  });
}

function setStockStatus(message, isError = false) {
  elements.stockSearchStatus.textContent = message;
  elements.stockSearchStatus.classList.toggle("error", isError);
}

function hideStockSearchResults() {
  stockSearchResults = [];
  elements.stockSearchResults.hidden = true;
  elements.stockSearchResults.innerHTML = "";
}

function renderStockSearchResults(results) {
  stockSearchResults = results;
  if (!results.length) {
    hideStockSearchResults();
    return;
  }
  elements.stockSearchResults.innerHTML = results.map((stock, index) => `
    <button class="stock-result" type="button" data-stock-index="${index}">
      <span class="stock-result-name">${escapeHtml(stock.name)}</span>
      <span class="stock-result-code">${escapeHtml(stock.code)}</span>
      <span class="stock-result-market">${escapeHtml(stock.market || "纳斯达克")}</span>
    </button>
  `).join("");
  elements.stockSearchResults.hidden = false;
}

function loadFavorites() {
  try {
    const parsed = JSON.parse(window.localStorage?.getItem(FAVORITES_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter(stock => stock?.code && stock?.secid && stock?.name).slice(0, 30) : [];
  } catch {
    return [];
  }
}

function saveFavorites() {
  try {
    window.localStorage?.setItem(FAVORITES_KEY, JSON.stringify(stockFavorites));
  } catch {}
}

function isFavorite(stock) {
  return Boolean(stock?.secid) && stockFavorites.some(item => item.secid === stock.secid);
}

function updateFavoriteButton() {
  const active = isFavorite(activeStock);
  elements.stockFavoriteToggle.textContent = active ? "★ 已收藏" : "☆ 收藏";
  elements.stockFavoriteToggle.classList.toggle("active", active);
  elements.stockFavoriteToggle.setAttribute?.("aria-pressed", String(active));
}

function renderFavorites() {
  elements.watchlistCount.textContent = `${stockFavorites.length} 只`;
  if (!stockFavorites.length) {
    elements.stockFavorites.innerHTML = `
      <div class="watchlist-empty">
        <strong>还没有自选</strong>
        <span>搜索纳斯达克股票后点“收藏”，股票就会集中显示在这个模块里。</span>
      </div>
    `;
    return;
  }
  elements.stockFavorites.innerHTML = stockFavorites.map(stock => `
    <div class="watchlist-item ${activeStock?.secid === stock.secid ? "active" : ""}">
      <button class="watchlist-select" type="button" data-fav-select="${escapeHtml(stock.secid)}" title="查看 ${escapeHtml(stock.name)} 走势">
        <span class="watchlist-name">${escapeHtml(stock.name)}</span>
        <span class="watchlist-meta">${escapeHtml(stock.code)} · ${escapeHtml(stock.market || "纳斯达克")}</span>
      </button>
      <button class="watchlist-remove" type="button" data-fav-remove="${escapeHtml(stock.secid)}" aria-label="从自选移除 ${escapeHtml(stock.name)}">×</button>
    </div>
  `).join("");
}

function toggleFavorite() {
  if (!activeStock) return;
  const existed = isFavorite(activeStock);
  stockFavorites = existed
    ? stockFavorites.filter(stock => stock.secid !== activeStock.secid)
    : [...stockFavorites, activeStock].slice(-30);
  saveFavorites();
  renderFavorites();
  updateFavoriteButton();
  showToast(existed ? `已取消收藏 ${activeStock.name}` : `已收藏 ${activeStock.name}`);
}

async function loadStockKline(stock, force = false) {
  const token = ++stockLoadToken;
  const cached = !force && stockKlineCache.get(stock.secid);
  if (cached && Date.now() - cached.at < 60 * 1000) {
    activeStockKline = cached.kline;
    renderStockChart();
    setStockStatus(`已加载 ${stock.name} · ${activeStockKline.length} 个交易日`);
    return;
  }
  resetStockMetrics();
  elements.stockChart.innerHTML = '<div class="chart-loading">正在读取个股走势…</div>';
  setStockStatus(`正在读取 ${stock.name || stock.code} 的行情…`);
  try {
    const data = await fetchJson("/kline", { params: { secid: stock.secid, range: 90 }, timeout: 12000 });
    if (token !== stockLoadToken) return;
    activeStockKline = Array.isArray(data.kline) ? data.kline : [];
    if (!activeStockKline.length) throw new Error("云端返回空 K 线");
    if (data.name) {
      activeStock.name = data.name;
      elements.stockName.textContent = data.name;
    }
    stockKlineCache.set(stock.secid, { at: Date.now(), kline: activeStockKline });
    renderStockChart();
    setStockStatus(`已加载 ${activeStock.name} · ${activeStockKline.length} 个交易日`);
  } catch (error) {
    if (token !== stockLoadToken) return;
    try {
      const fallback = await fetchEastmoneyKline({ secid: stock.secid, range: 90, timeout: 8000 });
      if (token !== stockLoadToken) return;
      activeStockKline = fallback.kline;
      if (fallback.name) {
        activeStock.name = fallback.name;
        elements.stockName.textContent = fallback.name;
      }
      stockKlineCache.set(stock.secid, { at: Date.now(), kline: activeStockKline });
      renderStockChart();
      setStockStatus(`已加载 ${activeStock.name} · ${activeStockKline.length} 个交易日（浏览器直连东方财富）`);
    } catch (fallbackError) {
      if (token !== stockLoadToken) return;
      resetStockMetrics();
      elements.stockChart.innerHTML = '<div class="chart-loading">个股行情读取失败：云端接口和浏览器直连都不可用</div>';
      setStockStatus(`行情读取失败：${friendlyApiError(error)}；直连失败：${fallbackError.message || "未知错误"}`, true);
    }
  }
}

function selectStock(stock) {
  if (!stock?.secid) return;
  activeStock = { code: stock.code, name: stock.name, secid: stock.secid, market: stock.market || "纳斯达克" };
  hideStockSearchResults();
  elements.stockSearchInput.value = activeStock.name;
  elements.stockEmpty.hidden = true;
  elements.stockDetail.hidden = false;
  elements.stockName.textContent = activeStock.name;
  elements.stockCode.textContent = `${activeStock.code} · ${activeStock.market}`;
  updateFavoriteButton();
  renderFavorites();
  loadStockKline(activeStock);
}

async function performSearch(query, { selectFirst = false } = {}) {
  const value = String(query || "").trim();
  if (!value) {
    hideStockSearchResults();
    setStockStatus("搜索纳斯达克股票，查看走势并收藏到自选。");
    return;
  }
  stockSearchController?.abort();
  const controller = new AbortController();
  stockSearchController = controller;
  setStockStatus("正在搜索…");
  try {
    const data = await fetchJson("/search", { params: { q: value }, signal: controller.signal, timeout: 8000 });
    if (controller !== stockSearchController) return;
    const results = Array.isArray(data.results) ? data.results : [];
    if (!results.length) {
      hideStockSearchResults();
      setStockStatus("没有找到匹配的纳斯达克股票，请试试代码或完整名称。", true);
      return;
    }
    renderStockSearchResults(results);
    if (selectFirst) return selectStock(results[0]);
    setStockStatus(data.source === "local" ? "东方财富搜索暂不可用，先显示本地常用股票。" : `找到 ${results.length} 个结果，点击选择。`);
  } catch (error) {
    if (controller !== stockSearchController) return;
    hideStockSearchResults();
    setStockStatus(error.name === "AbortError" ? "搜索超时，请稍后重试。" : `搜索失败：${friendlyApiError(error)}`, true);
  }
}

async function refreshAll() {
  elements.refreshButton.classList.add("busy");
  elements.refreshButton.textContent = "刷新中…";
  stockKlineCache.clear();
  try {
    const indexOk = await loadIndex(false);
    if (activeStock) await loadStockKline(activeStock, true);
    showToast(indexOk ? "纳斯达克行情已刷新" : "纳指刷新失败，请确认后端服务已更新");
  } finally {
    elements.refreshButton.textContent = "刷新行情";
    elements.refreshButton.classList.remove("busy");
  }
}

elements.klineTabs.addEventListener("click", event => {
  const button = event.target.closest("button[data-kline-range]");
  if (!button) return;
  indexRange = Number(button.dataset.klineRange) || 60;
  elements.klineTabs.querySelectorAll("button").forEach(item => item.classList.toggle("active", item === button));
  renderIndexChart();
});

elements.stockTabs.addEventListener("click", event => {
  const button = event.target.closest("button[data-stock-range]");
  if (!button) return;
  stockRange = Number(button.dataset.stockRange) || 60;
  elements.stockTabs.querySelectorAll("button").forEach(item => item.classList.toggle("active", item === button));
  if (activeStockKline.length) renderStockChart();
});

elements.stockSearchForm.addEventListener("submit", event => {
  event.preventDefault();
  clearTimeout(stockSearchTimer);
  performSearch(elements.stockSearchInput.value, { selectFirst: true });
});

elements.stockSearchInput.addEventListener("input", () => {
  clearTimeout(stockSearchTimer);
  const query = elements.stockSearchInput.value.trim();
  if (!query) {
    hideStockSearchResults();
    setStockStatus("搜索纳斯达克股票，查看走势并收藏到自选。");
    return;
  }
  stockSearchTimer = setTimeout(() => performSearch(query), 280);
});

elements.stockSearchInput.addEventListener("keydown", event => {
  if (event.key === "Escape") hideStockSearchResults();
});

elements.stockSearchResults.addEventListener("click", event => {
  const button = event.target.closest("[data-stock-index]");
  if (!button) return;
  const stock = stockSearchResults[Number(button.dataset.stockIndex)];
  if (stock) selectStock(stock);
});

elements.stockFavorites.addEventListener("click", event => {
  const removeButton = event.target.closest("[data-fav-remove]");
  if (removeButton) {
    stockFavorites = stockFavorites.filter(stock => stock.secid !== removeButton.dataset.favRemove);
    saveFavorites();
    renderFavorites();
    updateFavoriteButton();
    return;
  }
  const selectButton = event.target.closest("[data-fav-select]");
  if (!selectButton) return;
  const stock = stockFavorites.find(item => item.secid === selectButton.dataset.favSelect);
  if (stock) {
    selectStock(stock);
    elements.stockCard.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }
});

elements.stockFavoriteToggle.addEventListener("click", toggleFavorite);
elements.refreshButton.addEventListener("click", refreshAll);
elements.stockJumpButton.addEventListener("click", () => {
  elements.stockCard.scrollIntoView?.({ behavior: "smooth", block: "start" });
  setTimeout(() => elements.stockSearchInput.focus?.(), 350);
});
elements.stockQuick.addEventListener("click", event => {
  const button = event.target.closest("[data-stock-query]");
  if (!button) return;
  elements.stockSearchInput.value = button.dataset.stockQuery;
  performSearch(button.dataset.stockQuery, { selectFirst: true });
});
document.addEventListener?.("click", event => {
  if (!elements.stockSearchForm.contains?.(event.target)) hideStockSearchResults();
});
document.addEventListener?.("keydown", event => {
  if (event.key === "Escape") hideStockSearchResults();
});

stockFavorites = loadFavorites();
renderFavorites();
loadIndex();

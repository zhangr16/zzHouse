import { fetchEastmoneyKline } from "./eastmoney-jsonp.js?v=20261202c";
import { buildLongTermPlan, computeIndexMetrics } from "./longterm-plan.js?v=20261210b";
import { loadEastmoneyFundDirect } from "./fund-source.js?v=20261202b";

const numberFormat = new Intl.NumberFormat("zh-CN");
const API_BASE = window.NOT_A_LEEK_NASDAQ_API
  ?? `${window.NOT_A_LEEK_API_ORIGIN || "http://127.0.0.1:3000"}/api/not-a-leek/nasdaq`;
const FUND_API = window.NOT_A_LEEK_FUND_API
  ?? `${window.NOT_A_LEEK_API_ORIGIN || "http://127.0.0.1:3000"}/api/not-a-leek/fund`;
const FAVORITES_KEY = "not-a-leek-nasdaq-favorites-v1";

let fundRange = 60;
let stockRange = 60;
let indexRange = 90;
let fundKline = [];
let indexKline = [];
let activeStock = null;
let activeStockKline = [];
let stockFavorites = [];
let stockSearchResults = [];
let stockSearchTimer = 0;
let stockSearchController = null;
let stockLoadToken = 0;
let toastTimer = 0;
let dataLoadingCount = 0;
let dataLoadingTimer = 0;
let lastRetailSentiment = null;
let latestLongTermPlan = null;

const elements = {
  dataSource: document.getElementById("data-source"),
  refreshButton: document.getElementById("refresh-button"),
  stockJumpButton: document.getElementById("stock-jump-button"),
  decisionCard: document.getElementById("decision-card"),
  decisionAction: document.getElementById("decision-action"),
  decisionBadge: document.getElementById("decision-badge"),
  decisionSummary: document.getElementById("decision-summary"),
  decisionDate: document.getElementById("decision-date"),
  decisionSentiment: document.getElementById("decision-sentiment"),
  decisionSentimentNote: document.getElementById("decision-sentiment-note"),
  decisionTrend: document.getElementById("decision-trend"),
  decisionTrendNote: document.getElementById("decision-trend-note"),
  decisionFund: document.getElementById("decision-fund"),
  decisionFundNote: document.getElementById("decision-fund-note"),
  decisionQuality: document.getElementById("decision-quality"),
  decisionQualityNote: document.getElementById("decision-quality-note"),
  decisionReasons: document.getElementById("decision-reasons"),
  decisionNext: document.getElementById("decision-next"),
  klineTabs: document.getElementById("kline-tabs"),
  klineChart: document.getElementById("kline-chart"),
  klineLast: document.getElementById("kline-last"),
  klineChange: document.getElementById("kline-change"),
  klinePosition: document.getElementById("kline-position"),
  klineMa20: document.getElementById("kline-ma20"),
  retailCard: document.getElementById("retail-card"),
  retailBadge: document.getElementById("retail-badge"),
  retailSummary: document.getElementById("retail-summary"),
  retailScore: document.getElementById("retail-score"),
  retailLabel: document.getElementById("retail-label"),
  retailMeter: document.getElementById("retail-meter"),
  retailVxn: document.getElementById("retail-vxn"),
  retailVxnDetail: document.getElementById("retail-vxn-detail"),
  retailPutCall: document.getElementById("retail-putcall"),
  retailPutCallDetail: document.getElementById("retail-putcall-detail"),
  retailChange: document.getElementById("retail-change"),
  retailChangeDetail: document.getElementById("retail-change-detail"),
  retailReturn5: document.getElementById("retail-return5"),
  retailCrowding: document.getElementById("retail-crowding"),
  retailTop: document.getElementById("retail-top"),
  retailHint: document.getElementById("retail-hint"),
  sentimentQualityCard: document.getElementById("sentiment-quality-card"),
  sentimentQualityGrade: document.getElementById("sentiment-quality-grade"),
  sentimentQualityScore: document.getElementById("sentiment-quality-score"),
  sentimentQualityScoreNote: document.getElementById("sentiment-quality-score-note"),
  sentimentQualityCoverage: document.getElementById("sentiment-quality-coverage"),
  sentimentQualityCoverageNote: document.getElementById("sentiment-quality-coverage-note"),
  sentimentQualityDates: document.getElementById("sentiment-quality-dates"),
  sentimentQualityDateNote: document.getElementById("sentiment-quality-date-note"),
  sentimentQualitySources: document.getElementById("sentiment-quality-sources"),
  sentimentQualitySourceNote: document.getElementById("sentiment-quality-source-note"),
  sentimentQualityNote: document.getElementById("sentiment-quality-note"),
  indexTabs: document.getElementById("index-tabs"),
  indexEyebrow: document.getElementById("index-eyebrow"),
  indexTitle: document.getElementById("index-title"),
  indexChart: document.getElementById("index-chart"),
  indexLast: document.getElementById("index-last"),
  indexChange: document.getElementById("index-change"),
  indexPosition: document.getElementById("index-position"),
  indexMa20: document.getElementById("index-ma20"),
  longtermCard: document.getElementById("longterm-card"),
  longtermRegime: document.getElementById("longterm-regime"),
  longtermSummary: document.getElementById("longterm-summary"),
  longtermAction: document.getElementById("longterm-action"),
  longtermActionNote: document.getElementById("longterm-action-note"),
  longtermPace: document.getElementById("longterm-pace"),
  longtermPaceDetail: document.getElementById("longterm-pace-detail"),
  longtermMarket: document.getElementById("longterm-market"),
  longtermMarketDetail: document.getElementById("longterm-market-detail"),
  longtermTrend: document.getElementById("longterm-trend"),
  longtermTrendDetail: document.getElementById("longterm-trend-detail"),
  longtermTriggers: document.getElementById("longterm-triggers"),
  longtermReasons: document.getElementById("longterm-reasons"),
  longtermRisks: document.getElementById("longterm-risks"),
  longtermAdvice: document.getElementById("longterm-advice"),
  longtermDisclaimer: document.getElementById("longterm-disclaimer"),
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
  toast: document.getElementById("toast"),
  dataLoading: document.getElementById("data-loading"),
  dataLoadingText: document.getElementById("data-loading-text")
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

function clamp(value, min = 0, max = 100) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function shortDate(value) {
  const text = String(value || "");
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(5) : text || "—";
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

function revealDetails(element) {
  const details = element?.closest?.("details");
  if (details) details.open = true;
}

function startDataLoading(message = "正在加载纳斯达克指数、情绪与基金净值…") {
  dataLoadingCount += 1;
  clearTimeout(dataLoadingTimer);
  elements.dataLoading?.classList.remove("done");
  document.body.dataset.loading = "true";
  if (elements.dataLoadingText) elements.dataLoadingText.textContent = message;
}

function finishDataLoading(message = "数据加载完成") {
  dataLoadingCount = Math.max(0, dataLoadingCount - 1);
  if (dataLoadingCount > 0) return;
  if (elements.dataLoadingText) elements.dataLoadingText.textContent = message;
  elements.dataLoading?.classList.add("done");
  clearTimeout(dataLoadingTimer);
  dataLoadingTimer = setTimeout(() => {
    if (dataLoadingCount === 0) document.body.dataset.loading = "false";
  }, 650);
}

function apiUrl(path, params = {}) {
  const url = new URL(`${API_BASE.replace(/\/$/, "")}${path}`, location.href);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  });
  return url.href;
}

async function fetchJson(path, { params, signal, timeout = 10000 } = {}) {
  return fetchJsonUrl(apiUrl(path, params), { signal, timeout });
}

async function fetchJsonUrl(url, { signal, timeout = 10000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const abort = () => controller.abort();
  signal?.addEventListener?.("abort", abort, { once: true });
  try {
    const response = await fetch(url, { cache: "no-store", signal: controller.signal });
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

function friendlyApiError(error, endpoint = API_BASE) {
  return /HTTP 404/.test(String(error?.message || ""))
    ? `接口 404：本地 server 未启动或仍是旧进程（${endpoint}），请重启 server`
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

function normalizeFundRows(kline) {
  return (Array.isArray(kline) ? kline : [])
    .map(row => {
      const nav = Number(row.nav ?? row.close);
      const rawChange = row.changePercent;
      const changePercent = rawChange === null || rawChange === undefined || rawChange === ""
        ? null
        : Number(rawChange);
      return {
        date: String(row.date || ""),
        nav,
        close: nav,
        changePercent: Number.isFinite(changePercent) ? changePercent : null
      };
    })
    .filter(row => row.date && Number.isFinite(row.nav))
    .sort((left, right) => left.date.localeCompare(right.date));
}

function axisNav(value) {
  return Number(value).toFixed(value >= 100 ? 1 : value >= 10 ? 2 : 4);
}

function buildFundNavView(kline, rangeValue, {
  gradientId = "fund-nav-glow",
  ariaLabel = "基金净值走势",
  seriesLabel = "单位净值",
  valueDigits = 4
} = {}) {
  const rows = normalizeFundRows(kline);
  if (!rows.length) return null;
  const visibleCount = Math.max(20, Number(rangeValue) || 60);
  const start = Math.max(0, rows.length - visibleCount);
  const data = rows.slice(start);
  const ma5 = movingAverage(rows, 5).slice(start);
  const ma20 = movingAverage(rows, 20).slice(start);
  const width = 960;
  const height = 360;
  const left = 16;
  const right = 78;
  const top = 18;
  const bottom = 330;
  const plotWidth = width - left - right;
  const plotHeight = bottom - top;
  const rawMax = Math.max(...data.map(row => row.nav));
  const rawMin = Math.min(...data.map(row => row.nav));
  const padding = Math.max((rawMax - rawMin) * 0.08, rawMax * 0.002);
  const maxNav = rawMax + padding;
  const minNav = rawMin - padding;
  const navRange = Math.max(maxNav - minNav, 0.0001);
  const step = plotWidth / data.length;
  const xFor = index => left + step * index + step / 2;
  const yFor = value => top + ((maxNav - value) / navRange) * plotHeight;
  const grid = Array.from({ length: 5 }, (_, index) => {
    const value = minNav + (navRange / 4) * index;
    const y = yFor(value);
    return `<g><line x1="${left}" y1="${y.toFixed(2)}" x2="${width - right}" y2="${y.toFixed(2)}" stroke="rgba(255,255,255,.055)" stroke-dasharray="3 6"/><text x="${width - right + 8}" y="${(y + 3).toFixed(2)}" fill="rgba(218,228,246,.34)" font-size="10">${axisNav(value)}</text></g>`;
  }).join("");
  const labelStep = Math.max(1, Math.ceil(data.length / 7));
  const xLabels = data.map((row, index) => {
    if (index % labelStep !== 0 && index !== data.length - 1) return "";
    return `<text x="${xFor(index).toFixed(2)}" y="${height - 10}" text-anchor="middle" fill="rgba(218,228,246,.32)" font-size="10">${escapeHtml(row.date.slice(5).replace("-", "/"))}</text>`;
  }).join("");
  const navValues = data.map(row => row.nav);
  const linePath = svgLinePath(navValues, xFor, yFor);
  const firstX = xFor(0);
  const lastIndex = data.length - 1;
  const lastX = xFor(lastIndex);
  const areaPath = linePath ? `${linePath} L ${lastX.toFixed(2)} ${bottom} L ${firstX.toFixed(2)} ${bottom} Z` : "";
  const last = data[lastIndex];
  const previous = lastIndex > 0 ? data[lastIndex - 1] : null;
  const changePercent = last.changePercent !== null
    ? last.changePercent
    : previous?.nav ? ((last.nav / previous.nav) - 1) * 100 : 0;
  const lastColor = changePercent >= 0 ? "#ff6f86" : "#45e0a2";
  const lastY = yFor(last.nav);
  const positionPct = rawMax === rawMin ? 50 : ((last.nav - rawMin) / (rawMax - rawMin)) * 100;
  const ma20ForLast = ma20[ma20.length - 1];
  const ma20Deviation = Number.isFinite(ma20ForLast) && ma20ForLast ? ((last.nav / ma20ForLast) - 1) * 100 : null;
  const html = `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(ariaLabel)}">
      <defs>
        <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#67d9ff" stop-opacity=".2"/>
          <stop offset="1" stop-color="#67d9ff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${grid}
      <path d="${areaPath}" fill="url(#${gradientId})"/>
      <path d="${linePath}" fill="none" stroke="#67d9ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="${svgLinePath(ma5, xFor, yFor)}" fill="none" stroke="#ffc85a" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>
      <path d="${svgLinePath(ma20, xFor, yFor)}" fill="none" stroke="#45e0a2" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity=".82"/>
      <line x1="${left}" y1="${lastY.toFixed(2)}" x2="${width - right}" y2="${lastY.toFixed(2)}" stroke="${lastColor}" stroke-opacity=".4" stroke-dasharray="4 5"/>
      <circle cx="${lastX.toFixed(2)}" cy="${lastY.toFixed(2)}" r="4" fill="${lastColor}">
        <title>${escapeHtml(last.date)} · ${escapeHtml(seriesLabel)} ${last.nav.toFixed(valueDigits)} · ${signedPercent(changePercent)}</title>
      </circle>
      <rect x="${width - right + 5}" y="${(lastY - 10).toFixed(2)}" width="70" height="20" rx="5" fill="${lastColor}" opacity=".16"/>
      <text x="${width - right + 40}" y="${(lastY + 4).toFixed(2)}" text-anchor="middle" fill="${lastColor}" font-size="10" font-weight="700">${last.nav.toFixed(valueDigits)}</text>
      ${xLabels}
    </svg>
  `;
  return { html, last, lastColor, positionPct, ma20Deviation, changePercent };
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

function renderFundChart() {
  const view = buildFundNavView(fundKline, fundRange, {
    gradientId: "fund-nav-glow-main",
    ariaLabel: "021277 基金单位净值走势"
  });
  if (!view) {
    elements.klineChart.innerHTML = '<div class="chart-loading">暂无基金净值走势数据</div>';
    return;
  }
  elements.klineLast.textContent = view.last.nav.toFixed(4);
  elements.klineLast.style.color = view.lastColor;
  elements.klineChange.textContent = signedPercent(view.changePercent, 2);
  elements.klineChange.style.color = view.changePercent > 0.005 ? "#ff6f86" : view.changePercent < -0.005 ? "#45e0a2" : "rgba(244,247,253,.7)";
  elements.klinePosition.textContent = `${Math.round(view.positionPct)}%`;
  elements.klinePosition.style.color = positionColor(view.positionPct);
  elements.klineMa20.textContent = view.ma20Deviation === null ? "—" : signedPercent(view.ma20Deviation);
  elements.klineMa20.style.color = deviationColor(view.ma20Deviation);
  elements.klineChart.innerHTML = view.html;
}

function applyFundData(data) {
  fundKline = Array.isArray(data.kline) ? data.kline : [];
  if (!fundKline.length) throw new Error("基金净值返回为空");
  renderFundChart();
  const latestDate = String(data.latest?.date || "");
  const directSuffix = /direct/.test(String(data.source || "")) ? " · 直连" : "";
  elements.dataSource.textContent = `基金净值 · ${data.code || "021277"}${latestDate ? ` · ${latestDate.slice(5)}` : ""}${directSuffix}`;
  elements.dataSource.title = `${data.name || "基金"} · 单位净值 ${Number(data.latest?.nav || 0).toFixed(4)}`;
  renderLongTermPlan();
}

async function fetchFundData(range = 240) {
  const url = new URL(FUND_API, location.href);
  url.searchParams.set("code", "021277");
  url.searchParams.set("range", String(range));
  return fetchJsonUrl(url.href, { timeout: 12000 });
}

async function loadFund(showToastOnError = true) {
  elements.klineChart.innerHTML = '<div class="chart-loading">正在读取 021277 基金净值…</div>';
  try {
    const data = await fetchFundData(240);
    applyFundData(data);
    return true;
  } catch (localError) {
    try {
      const direct = await loadEastmoneyFundDirect({ code: "021277", range: 240, timeout: 12000 });
      applyFundData(direct);
      showToast("本地接口未更新，已切换东方财富基金直连");
      return true;
    } catch (directError) {
      fundKline = [];
      elements.klineChart.innerHTML = '<div class="chart-loading">基金净值读取失败：本地接口不可用，东方财富直连也失败</div>';
      if (showToastOnError) {
        showToast(`基金净值读取失败：${friendlyApiError(localError, FUND_API)}；直连：${directError.message || "未知错误"}`);
      }
      renderLongTermPlan();
      return false;
    }
  }
}

function renderIndexChart() {
  const view = buildFundNavView(indexKline, indexRange, {
    gradientId: "nasdaq-index-glow",
    ariaLabel: "纳斯达克综合指数走势",
    seriesLabel: "指数点位",
    valueDigits: 2
  });
  if (!view) {
    elements.indexChart.innerHTML = '<div class="chart-loading">暂无纳斯达克综合指数走势</div>';
    return;
  }
  elements.indexLast.textContent = view.last.nav.toFixed(2);
  elements.indexLast.style.color = view.lastColor;
  elements.indexChange.textContent = signedPercent(view.changePercent, 2);
  elements.indexChange.style.color = view.changePercent > 0.005 ? "#ff6f86" : view.changePercent < -0.005 ? "#45e0a2" : "rgba(244,247,253,.7)";
  elements.indexPosition.textContent = `${Math.round(view.positionPct)}%`;
  elements.indexPosition.style.color = positionColor(view.positionPct);
  elements.indexMa20.textContent = view.ma20Deviation === null ? "—" : signedPercent(view.ma20Deviation);
  elements.indexMa20.style.color = deviationColor(view.ma20Deviation);
  elements.indexChart.innerHTML = view.html;
}

function applyIndexData(data) {
  indexKline = Array.isArray(data.kline) ? data.kline : [];
  if (!indexKline.length) throw new Error("纳指综合指数返回为空");
  const sourceSuffix = data.source === "nasdaq-official"
    ? " · NASDAQ官方"
    : data.source === "eastmoney"
      ? " · 东方财富"
      : "";
  if (elements.indexEyebrow) {
    elements.indexEyebrow.textContent = (data.secid === "100.IXIC"
      ? "NASDAQ COMPOSITE · IXIC"
      : data.secid === "100.NDX"
        ? "NASDAQ 100 · NDX"
        : "NASDAQ INDEX · TREND") + sourceSuffix;
  }
  if (elements.indexTitle) elements.indexTitle.textContent = data.name || "纳斯达克综合指数";
  renderIndexChart();
  renderDecision();
}

async function loadIndex(showToastOnError = true) {
  elements.indexChart.innerHTML = '<div class="chart-loading">正在读取纳斯达克综合指数…</div>';
  try {
    const data = await fetchJson("/index", { params: { range: 240 }, timeout: 12000 });
    applyIndexData(data);
    return true;
  } catch (localError) {
    for (const secid of ["100.IXIC", "100.NDX"]) {
      try {
        const direct = await fetchEastmoneyKline({ secid, range: 240, timeout: 6000, attempts: 1 });
        applyIndexData(direct);
        showToast("纳指指数本地接口不可用，已切换东方财富直连");
        return true;
      } catch {}
    }
    indexKline = [];
    elements.indexChart.innerHTML = '<div class="chart-loading">纳指综合指数读取失败</div>';
    renderDecision();
    if (showToastOnError) showToast(`纳指综合指数读取失败：${friendlyApiError(localError, `${API_BASE}/index`)}`);
    return false;
  }
}

function buildRetailSignal(sentiment) {
  const rows = (Array.isArray(fundKline) ? fundKline : [])
    .filter(row => Number.isFinite(Number(row.close)));
  const last = rows.length ? rows[rows.length - 1] : null;
  const previous5 = rows.length >= 6 ? rows[rows.length - 6] : null;
  const previous20 = rows.length >= 21 ? rows[rows.length - 21] : null;
  const return5 = last && previous5
    ? ((Number(last.close) / Number(previous5.close)) - 1) * 100
    : null;
  const return20 = last && previous20
    ? ((Number(last.close) / Number(previous20.close)) - 1) * 100
    : null;
  const momentumScore = return20 === null ? 50 : clamp(50 + return20 * 4);
  const directionScore = Number.isFinite(Number(sentiment.directionScore)) ? Number(sentiment.directionScore) : null;
  const attentionScore = Number.isFinite(Number(sentiment.attentionScore)) ? Number(sentiment.attentionScore) : null;
  const parts = [{ score: momentumScore, weight: 0.2 }];
  if (directionScore !== null) parts.push({ score: directionScore, weight: 0.4 });
  if (attentionScore !== null) parts.push({ score: attentionScore, weight: 0.4 });
  const totalWeight = parts.reduce((total, part) => total + part.weight, 0);
  const crowdingScore = round(parts.reduce((total, part) => total + part.score * part.weight, 0) / totalWeight);
  let hint = "关注度与价格动量都较平稳，保持观察。";
  if (directionScore !== null && directionScore >= 70 && return5 !== null && return5 >= 3) {
    hint = "情绪偏贪婪且短期涨幅偏大，逆向提示：谨防追高。";
  } else if (directionScore !== null && directionScore <= 30 && return5 !== null && return5 <= -3) {
    hint = "情绪偏恐惧且短期跌幅偏大，逆向提示：关注超跌反弹。";
  } else if (attentionScore !== null && attentionScore >= 65 && return5 !== null && return5 >= 3) {
    hint = "关注度升温且短期涨幅偏大，逆向提示：谨防追高。";
  } else if (attentionScore !== null && attentionScore >= 65 && return5 !== null && return5 <= -3) {
    hint = "恐慌讨论升温，逆向提示：关注超跌反弹。";
  }
  return { return5, return20, momentumScore, crowdingScore, hint };
}

function retailTone(score) {
  return score >= 65 ? "strong" : score <= 40 ? "weak" : "neutral";
}

function buildRetailSummary(sentiment) {
  const parts = [];
  const cnn = sentiment.sources?.cnn;
  if (cnn?.ok) {
    parts.push(`CNN Fear & Greed ${Number(cnn.score).toFixed(1)}（${cnn.label || cnn.rating || "—"}）`);
  }
  const vxn = sentiment.sources?.vxn;
  const vxnPercentile = Number(vxn?.percentile);
  if (vxn?.ok) {
    parts.push(`VXN ${Number(vxn.value).toFixed(2)}${Number.isFinite(vxnPercentile) ? `（分位 ${vxnPercentile.toFixed(1)}%）` : ""}`);
  }
  const putCall = sentiment.sources?.putCall;
  const putCallPercentile = Number(putCall?.percentile);
  if (putCall?.ok) {
    const putCallValue = putCall.unit === "score"
      ? `${Math.round(Number(putCall.value))} 分`
      : Number(putCall.value).toFixed(2);
    const rawValue = Number(putCall.rawValue);
    const rawPercentile = Number(putCall.rawPercentile);
    const fallback = putCall.fallback
      ? ` · ${putCall.basis === "daily-page" ? "CBOE 每日页" : "CNN 分量"}`
      : "";
    const rawDetail = Number.isFinite(rawValue)
      ? `原始比例 ${rawValue.toFixed(2)}${Number.isFinite(rawPercentile) ? ` / 分位 ${rawPercentile.toFixed(1)}%` : ""}`
      : "";
    parts.push(`Put/Call ${putCallValue}${rawDetail ? `（${rawDetail}）` : Number.isFinite(putCallPercentile) ? `（分位 ${putCallPercentile.toFixed(1)}%）` : ""}${fallback}`);
  }
  const vix = sentiment.sources?.vix;
  if (vix?.ok) parts.push(`VIX ${Number(vix.value).toFixed(2)}`);
  const apewisdom = sentiment.sources?.apewisdom;
  if (apewisdom?.ok) {
    parts.push(`Reddit 提及 ${numberFormat.format(apewisdom.totalMentions || 0)} 次 / ${apewisdom.matchedSymbols || 0} 只`);
  }
  return parts.length ? parts.join(" · ") : "情绪方向数据暂不可用";
}

function renderMarketSourceMetric(valueElement, detailElement, source, digits = 2) {
  const value = Number(source?.value);
  if (!valueElement || !source?.ok || !Number.isFinite(value)) {
    if (valueElement) valueElement.textContent = "—";
    if (detailElement) detailElement.textContent = "暂不可用";
    return;
  }
  valueElement.textContent = value.toFixed(digits);
  const percentile = Number(source.percentile);
  const rawValue = Number(source.rawValue);
  const rawPercentile = Number(source.rawPercentile);
  const date = source.date ? ` · ${source.date}` : "";
  const fallback = source.fallback
    ? ` · ${source.basis === "daily-page" ? "CBOE 每日页" : "CNN 分量"}`
    : "";
  if (detailElement) {
    if (source.unit === "score" && Number.isFinite(rawValue)) {
      detailElement.textContent = `原始比例 ${rawValue.toFixed(2)}${Number.isFinite(rawPercentile) ? ` · 分位 ${rawPercentile.toFixed(1)}%` : ""}${date}${fallback}`;
    } else {
      detailElement.textContent = Number.isFinite(percentile)
        ? `历史分位 ${percentile.toFixed(1)}%${date}${fallback}`
        : `历史分位暂不可用${date}${fallback}`;
    }
  }
  const score = Number(source.sentimentScore);
  valueElement.style.color = Number.isFinite(score)
    ? score >= 65 ? "var(--red)" : score <= 40 ? "var(--green)" : ""
    : "";
}

function renderSentimentQuality(quality, error = null) {
  if (!elements.sentimentQualityCard) return;
  if (!quality) {
    elements.sentimentQualityCard.dataset.quality = "unknown";
    elements.sentimentQualityGrade.textContent = "未评估";
    elements.sentimentQualityGrade.className = "quality-grade unknown";
    elements.sentimentQualityScore.textContent = "—";
    elements.sentimentQualityScoreNote.textContent = "当前接口没有质量元数据";
    elements.sentimentQualityCoverage.textContent = "—";
    elements.sentimentQualityCoverageNote.textContent = "无法判断独立来源数量";
    elements.sentimentQualityDates.textContent = "—";
    elements.sentimentQualityDateNote.textContent = "无法判断数据时效";
    elements.sentimentQualitySources.textContent = "—";
    elements.sentimentQualitySourceNote.textContent = "无法判断备用源状态";
    elements.sentimentQualityNote.textContent = error
      ? `情绪数据读取失败：${friendlyApiError(error)}`
      : "当前情绪接口未返回质量评估，请重启或更新本地 server。";
    return;
  }

  const score = Math.round(Number(quality.score) || 0);
  const gradeLabels = { A: "A · 高可信", B: "B · 可用", C: "C · 偏低", D: "D · 低", E: "E · 不可用" };
  const directionSources = (Array.isArray(quality.sources) ? quality.sources : [])
    .filter(source => source.kind === "direction" && source.ok && source.date)
    .sort((left, right) => left.date.localeCompare(right.date));
  const oldest = directionSources[0]?.date || "";
  const latest = directionSources[directionSources.length - 1]?.date || "";
  const sourceStatusLabels = { ok: "正常", fallback: "兜底", failed: "失败", stale: "过期" };
  const sourceText = (Array.isArray(quality.sources) ? quality.sources : [])
    .map(source => `${source.label} ${sourceStatusLabels[source.status] || source.status}`)
    .join(" · ");
  const reasons = Array.isArray(quality.reasons) && quality.reasons.length
    ? `未通过发布门槛：${quality.reasons.join("；")}。`
    : "已通过发布门槛。";
  const warnings = Array.isArray(quality.warnings) && quality.warnings.length
    ? ` 注意：${quality.warnings.join("；")}。`
    : "";
  const confidenceText = quality.confidence === "high" ? "高置信" : quality.confidence === "medium" ? "中等置信" : "低置信";

  elements.sentimentQualityCard.dataset.quality = quality.publishable ? "ok" : "low";
  elements.sentimentQualityGrade.textContent = gradeLabels[quality.grade] || quality.grade || "未评估";
  elements.sentimentQualityGrade.className = `quality-grade ${quality.publishable ? "ok" : "low"}`;
  elements.sentimentQualityScore.textContent = `${score} / 100`;
  elements.sentimentQualityScoreNote.textContent = `${confidenceText} · ${quality.publishable ? "可发布" : "仅参考"}`;
  elements.sentimentQualityCoverage.textContent = `${Math.round((Number(quality.directionCoverage) || 0) * 100)}%`;
  elements.sentimentQualityCoverageNote.textContent = `${quality.independentSources ?? 0}/${quality.configuredSources ?? 4} 个独立来源 · ${quality.availableSources ?? 0} 个方向源`;
  elements.sentimentQualityDates.textContent = oldest ? (oldest === latest ? oldest.slice(5) : `${oldest.slice(5)} → ${latest.slice(5)}`) : "—";
  elements.sentimentQualityDateNote.textContent = quality.maxSourceAgeDays === null || quality.maxSourceAgeDays === undefined
    ? "无法判断延迟"
    : `最旧 ${quality.maxSourceAgeDays} 天 · 日期跨度 ${quality.dateSpreadDays ?? "—"} 天`;
  elements.sentimentQualitySources.textContent = `${quality.fallbackSources ?? 0} / ${quality.failedSources ?? 0}`;
  elements.sentimentQualitySourceNote.textContent = quality.attentionReliable
    ? "Reddit 可比样本正常"
    : "Reddit 样本偏弱或不可用";
  elements.sentimentQualityNote.textContent = `${reasons}${warnings}${sourceText ? ` 来源：${sourceText}。` : ""}`;
}

function renderRetail(sentiment) {
  lastRetailSentiment = sentiment;
  const direction = Number(sentiment.directionScore);
  const attention = Number(sentiment.attentionScore);
  const hasDirection = Number.isFinite(direction);
  const hasAttention = Number.isFinite(attention);
  const score = hasDirection ? Math.round(direction) : null;
  const signal = buildRetailSignal(sentiment);
  const tone = score === null ? "neutral" : retailTone(score);
  const qualityLow = Boolean(sentiment.quality && sentiment.quality.publishable === false);
  elements.retailCard?.setAttribute("aria-busy", "false");
  elements.retailBadge.textContent = `${sentiment.directionLabel || "方向未知"}${qualityLow ? " · 低置信" : ""}`;
  elements.retailBadge.className = `quant-badge ${tone}`;
  elements.retailSummary.textContent = buildRetailSummary(sentiment);
  elements.retailScore.textContent = score === null ? "—" : String(score);
  elements.retailLabel.textContent = sentiment.directionLabel || "方向未知";
  elements.retailMeter.style.width = `${score === null ? 0 : score}%`;
  elements.retailMeter.className = tone;
  renderMarketSourceMetric(elements.retailVxn, elements.retailVxnDetail, sentiment.sources?.vxn, 2);
  const putCallSource = sentiment.sources?.putCall;
  renderMarketSourceMetric(
    elements.retailPutCall,
    elements.retailPutCallDetail,
    putCallSource,
    putCallSource?.unit === "score" ? 0 : 2
  );
  elements.retailChange.textContent = hasAttention ? `${Math.round(attention)} / 100` : "—";
  elements.retailChange.style.color = hasAttention
    ? attention >= 65 ? "var(--red)" : attention <= 40 ? "var(--green)" : ""
    : "";
  const mentionChange = Number(sentiment.mentionChangePct);
  elements.retailChangeDetail.textContent = Number.isFinite(mentionChange)
    ? `提及量 ${mentionChange >= 0 ? "+" : ""}${mentionChange.toFixed(1)}%`
    : "关注度数据";
  elements.retailReturn5.textContent = signal.return5 === null ? "—" : signedPercent(signal.return5, 1);
  elements.retailReturn5.style.color = signal.return5 === null ? "" : signal.return5 > 0 ? "var(--red)" : "var(--green)";
  elements.retailCrowding.textContent = `${signal.crowdingScore} / 100`;
  elements.retailCrowding.style.color = signal.crowdingScore >= 65 ? "var(--red)" : signal.crowdingScore <= 40 ? "var(--green)" : "";
  elements.retailTop.innerHTML = (sentiment.top || []).map(item => {
    const itemChange = item.mentionChangePct;
    const positive = itemChange === null || itemChange >= 0;
    return `<div class="quant-signal ${positive ? "positive" : "negative"}">
      <span>${escapeHtml(item.ticker)}</span>
      <strong>${numberFormat.format(item.mentions || 0)}</strong>
      <small>${item.lowSample ? "24h 前样本不足" : itemChange === null ? "24h 前无数据" : `24h ${itemChange >= 0 ? "+" : ""}${itemChange.toFixed(1)}%`} · 排名 ${item.rank ?? "—"}</small>
    </div>`;
  }).join("");
  elements.retailHint.textContent = `${sentiment.hint || signal.hint}${qualityLow ? " 数据质量未过发布门槛，仅作观察。" : ""}`;
  renderSentimentQuality(sentiment.quality);
  renderLongTermPlan();
}

function renderDecision() {
  if (!elements.decisionCard) return;
  const sentiment = lastRetailSentiment;
  const plan = latestLongTermPlan;
  const fundMetrics = plan?.metrics || computeIndexMetrics(fundKline);
  const indexMetrics = computeIndexMetrics(indexKline);
  const directionScore = finiteNumber(sentiment?.directionScore);
  const directionLabel = sentiment?.directionLabel || "方向未知";
  const attentionScore = finiteNumber(sentiment?.attentionScore);
  const cnn = sentiment?.sources?.cnn?.ok ? sentiment.sources.cnn : null;
  const quality = sentiment?.quality;
  const qualityLow = Boolean(quality && quality.publishable === false);
  const qualityScore = finiteNumber(quality?.score);
  const fundNav = finiteNumber(fundMetrics.last);
  const fundChange = finiteNumber(fundMetrics.latestChangePercent);
  const fundReturn5 = finiteNumber(fundMetrics.return5);
  const indexLast = finiteNumber(indexMetrics.last);
  const indexChange = finiteNumber(indexMetrics.latestChangePercent);
  const indexMa20 = finiteNumber(indexMetrics.ma20Deviation);
  const indexPosition = finiteNumber(indexMetrics.position60);
  const tone = qualityLow ? "neutral" : plan?.tone || "neutral";
  const action = plan?.action || (sentiment || fundNav !== null ? "观察等待" : "等待数据");

  elements.decisionCard.dataset.tone = tone;
  elements.decisionAction.textContent = action;
  elements.decisionBadge.className = `decision-badge ${tone}`;
  elements.decisionBadge.textContent = qualityLow
    ? "低置信"
    : directionScore !== null
      ? directionLabel
      : plan
        ? action
        : "等待信号";

  const dateParts = [];
  if (fundMetrics.lastDate) dateParts.push(`净值 ${shortDate(fundMetrics.lastDate)}`);
  if (indexMetrics.lastDate) dateParts.push(`指数 ${shortDate(indexMetrics.lastDate)}`);
  elements.decisionDate.textContent = dateParts.join(" · ") || "—";

  if (!sentiment && fundNav === null && indexLast === null) {
    elements.decisionSummary.textContent = "正在等待纳指情绪、指数行情和 021277 基金净值返回…";
  } else if (qualityLow) {
    const sentimentText = directionScore === null
      ? "纳指情绪数据未通过质量门槛"
      : `纳指情绪 ${Math.round(directionScore)} 分（${directionLabel}），但数据质量未过发布门槛`;
    elements.decisionSummary.textContent = `${sentimentText}；今天暂停依据情绪加减仓，021277 只保留净值趋势观察。`;
  } else {
    const summaryParts = [];
    if (directionScore !== null) summaryParts.push(`纳指情绪 ${Math.round(directionScore)} 分（${directionLabel}）`);
    if (indexLast !== null) {
      summaryParts.push(`指数 ${indexLast.toFixed(0)} 点${indexMa20 === null ? "" : `、MA20 ${signedPercent(indexMa20)}`}`);
    }
    if (fundNav !== null) {
      summaryParts.push(`021277 净值 ${fundNav.toFixed(4)}${fundReturn5 === null ? "" : `、5 日 ${signedPercent(fundReturn5)}`}`);
    }
    summaryParts.push(`规则结论：${action}${plan?.paceShort ? `，${plan.paceShort}` : ""}`);
    elements.decisionSummary.textContent = `${summaryParts.join("；")}。`;
  }

  elements.decisionSentiment.textContent = directionScore === null ? "—" : `${Math.round(directionScore)} · ${directionLabel}`;
  const cnnText = cnn
    ? `CNN ${Number(cnn.score).toFixed(1)}（${cnn.label || cnn.rating || "—"}）`
    : "CNN 暂无";
  const attentionText = attentionScore === null ? "关注度暂无" : `Reddit 关注 ${Math.round(attentionScore)}`;
  elements.decisionSentimentNote.textContent = `${cnnText} · ${attentionText}`;

  elements.decisionTrend.textContent = indexLast === null ? "—" : indexLast.toFixed(2);
  const trendNotes = [];
  if (indexChange !== null) trendNotes.push(`日 ${signedPercent(indexChange)}`);
  if (indexMa20 !== null) trendNotes.push(`MA20 ${signedPercent(indexMa20)}`);
  if (indexPosition !== null) trendNotes.push(`区间位置 ${Math.round(indexPosition)}%`);
  elements.decisionTrendNote.textContent = trendNotes.join(" · ") || "纳指行情待补";

  elements.decisionFund.textContent = fundNav === null ? "—" : fundNav.toFixed(4);
  const fundNotes = [];
  if (fundChange !== null) fundNotes.push(`日 ${signedPercent(fundChange)}`);
  if (fundReturn5 !== null) fundNotes.push(`5 日 ${signedPercent(fundReturn5)}`);
  if (fundMetrics.ma200Deviation !== null) {
    fundNotes.push(fundMetrics.ma200Deviation >= 0 ? "MA200 上方" : "MA200 下方");
  }
  elements.decisionFundNote.textContent = fundNotes.join(" · ") || "净值数据待补";

  elements.decisionQuality.className = `decision-quality-chip ${qualityLow ? "low" : quality ? "ok" : "unknown"}`;
  elements.decisionQuality.textContent = quality ? `数据 ${quality.grade || "—"} · ${Math.round(qualityScore || 0)}` : "数据质量 未评估";
  if (!quality) {
    elements.decisionQualityNote.textContent = "当前接口没有质量元数据";
  } else if (qualityLow) {
    elements.decisionQualityNote.textContent = quality.reasons?.[0] || "未通过发布门槛";
  } else {
    const coverage = Math.round((Number(quality.directionCoverage) || 0) * 100);
    elements.decisionQualityNote.textContent = `${coverage}% 覆盖 · ${quality.independentSources ?? "—"} 个独立源 · 可发布`;
  }

  const reasonItems = [];
  if (directionScore !== null) {
    const cnnReason = cnn ? ` · CNN ${cnn.label || cnn.rating || "—"}` : "";
    reasonItems.push(`情绪 ${Math.round(directionScore)} 分（${directionLabel}）${cnnReason}`);
  }
  if (fundReturn5 !== null) {
    const longTrend = fundMetrics.ma200Deviation === null
      ? ""
      : fundMetrics.ma200Deviation >= 0 ? " · MA200 上方" : " · MA200 下方";
    reasonItems.push(`基金 5 日 ${signedPercent(fundReturn5)}${longTrend}`);
  }
  if (indexMa20 !== null) reasonItems.push(`纳指相对 MA20 ${signedPercent(indexMa20)}`);
  if (!reasonItems.length && quality) reasonItems.push(`情绪数据质量 ${quality.grade || "—"} · ${Math.round(qualityScore || 0)} 分`);
  elements.decisionReasons.innerHTML = reasonItems.slice(0, 2).map(item => `<span>${escapeHtml(item)}</span>`).join("");

  if (qualityLow) {
    elements.decisionNext.textContent = "下一步：先确认数据源恢复，暂停依据情绪加减仓；021277 仍按原长期计划持有并观察净值。";
  } else if (plan?.status === "trim") {
    elements.decisionNext.textContent = "下一步：只处理 10%–20% 的浮盈，不做一次性清仓；单日大涨不追加。";
  } else if (plan?.status === "add") {
    elements.decisionNext.textContent = "下一步：只使用计划增量资金，按 2–3 批投入，不追单日反弹。";
  } else if (plan?.status === "add-light") {
    elements.decisionNext.textContent = "下一步：先用 1/3 增量资金试探；恐慌继续升温或回撤扩大时再补下一批。";
  } else if (plan?.status === "pause") {
    elements.decisionNext.textContent = "下一步：不追高，底仓继续持有；等待情绪回落或出现明确回撤再动增量资金。";
  } else if (plan?.status === "observe") {
    elements.decisionNext.textContent = "下一步：先等情绪与净值数据补齐，不生成方向性操作。";
  } else {
    elements.decisionNext.textContent = "下一步：底仓不动，等待 CNN ≤ 30、≥ 75，或基金回撤达到规则阈值再动作。";
  }
}

function renderLongTermPlan() {
  if (!elements.longtermRegime) return;
  const plan = buildLongTermPlan({ sentiment: lastRetailSentiment, kline: fundKline });
  latestLongTermPlan = plan;
  elements.longtermCard?.setAttribute("aria-busy", "false");
  elements.longtermRegime.className = `strategy-regime ${plan.tone}`;
  elements.longtermRegime.textContent = plan.action;
  elements.longtermSummary.textContent = `规则动作：${plan.action}，${plan.paceShort}。净值与触发明细见下方。`;
  elements.longtermAction.textContent = plan.action;
  elements.longtermAction.className = `strategy-action-value ${plan.side}`;
  elements.longtermActionNote.textContent = `执行节奏：${plan.actionNote}`;
  elements.longtermActionNote.title = plan.paceDetail;
  elements.longtermPace.textContent = plan.paceShort;
  elements.longtermPaceDetail.textContent = plan.paceDetail;
  elements.longtermMarket.textContent = plan.marketShort;
  elements.longtermMarketDetail.textContent = plan.marketDetail;
  elements.longtermTrend.textContent = plan.trendShort;
  elements.longtermTrendDetail.textContent = plan.trendDetail;
  elements.longtermTriggers.innerHTML = plan.triggers.map(item => `
    <div class="strategy-trigger ${item.active ? "active" : ""} ${item.state}" title="${escapeHtml(item.detail)}">
      <i class="strategy-trigger-dot"></i>
      <span class="strategy-trigger-copy">
        <span>${escapeHtml(item.label)} · ${escapeHtml(item.value)}</span>
        <small>${escapeHtml(item.detail)}</small>
      </span>
    </div>
  `).join("");
  if (elements.longtermAdvice) {
    elements.longtermAdvice.innerHTML = plan.advice.map(item => `
      <div class="strategy-advice-item ${item.tone}">
        <strong>${escapeHtml(item.label)}</strong>
        <span>${escapeHtml(item.text)}</span>
      </div>
    `).join("");
  }
  elements.longtermReasons.innerHTML = plan.reasons.map(reason => `<li>${escapeHtml(reason)}</li>`).join("");
  elements.longtermRisks.innerHTML = plan.riskControls.map(control => `<li>${escapeHtml(control)}</li>`).join("");
  elements.longtermDisclaimer.textContent = plan.disclaimer;
  renderDecision();
}

async function loadRetailSentiment() {
  try {
    const data = await fetchJson("/sentiment", { timeout: 12000 });
    renderRetail(data);
    return true;
  } catch (error) {
    lastRetailSentiment = null;
    renderSentimentQuality(null, error);
    elements.retailCard?.setAttribute("aria-busy", "false");
    elements.retailBadge.textContent = "不可用";
    elements.retailBadge.className = "quant-badge neutral";
    elements.retailSummary.textContent = `散户关注度读取失败：${friendlyApiError(error)}`;
    elements.retailHint.textContent = "纳指情绪数据暂时不可用；行情走势不受影响。";
    renderLongTermPlan();
    return false;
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

async function loadStockKline(stock) {
  const token = ++stockLoadToken;
  resetStockMetrics();
  elements.stockChart.innerHTML = '<div class="chart-loading">正在读取个股走势…</div>';
  setStockStatus(`正在读取 ${stock.name || stock.code} 的行情…`);
  try {
    const data = await fetchJson("/kline", { params: { secid: stock.secid, range: 90 }, timeout: 8000 });
    if (token !== stockLoadToken) return false;
    activeStockKline = Array.isArray(data.kline) ? data.kline : [];
    if (!activeStockKline.length) throw new Error("本地接口返回空 K 线");
    if (data.name) {
      activeStock.name = data.name;
      elements.stockName.textContent = data.name;
    }
    renderStockChart();
    const sourceLabel = data.source === "nasdaq-official" ? "纳斯达克官方行情" : "东方财富本地接口";
    setStockStatus(`已加载 ${activeStock.name} · ${activeStockKline.length} 个交易日（${sourceLabel}）`);
    return true;
  } catch (localError) {
    if (token !== stockLoadToken) return false;
    try {
      const direct = await fetchEastmoneyKline({ secid: stock.secid, range: 90, timeout: 6000 });
      if (token !== stockLoadToken) return false;
      activeStockKline = Array.isArray(direct.kline) ? direct.kline : [];
      if (!activeStockKline.length) throw new Error("东方财富返回空 K 线");
      if (direct.name) {
        activeStock.name = direct.name;
        elements.stockName.textContent = direct.name;
      }
      renderStockChart();
      setStockStatus(`已加载 ${activeStock.name} · ${activeStockKline.length} 个交易日（浏览器直连东方财富）`);
      return true;
    } catch (directError) {
      if (token !== stockLoadToken) return false;
      resetStockMetrics();
      elements.stockChart.innerHTML = '<div class="chart-loading">个股行情读取失败：本地接口和浏览器直连都不可用</div>';
      setStockStatus(`行情读取失败：本地接口：${friendlyApiError(localError)}；直连失败：${directError.message || "未知错误"}`, true);
      return false;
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
  startDataLoading("正在刷新纳斯达克指数、情绪与基金净值…");
  try {
    const fundOk = await loadFund(false);
    const indexOk = await loadIndex(false);
    const stockOk = activeStock ? await loadStockKline(activeStock) : true;
    await loadRetailSentiment();
    if (fundOk && stockOk && indexOk) showToast("基金净值、纳指指数与情绪数据已刷新");
    else if (!fundOk && !stockOk && !indexOk) showToast("基金净值、纳指指数和个股行情都刷新失败");
    else showToast("部分数据刷新失败，请查看对应模块状态");
  } finally {
    finishDataLoading("数据已刷新");
    elements.refreshButton.textContent = "刷新数据";
    elements.refreshButton.classList.remove("busy");
  }
}

elements.klineTabs.addEventListener("click", event => {
  const button = event.target.closest("button[data-kline-range]");
  if (!button) return;
  fundRange = Number(button.dataset.klineRange) || 60;
  elements.klineTabs.querySelectorAll("button").forEach(item => item.classList.toggle("active", item === button));
  renderFundChart();
});

elements.indexTabs.addEventListener("click", event => {
  const button = event.target.closest("button[data-index-range]");
  if (!button) return;
  indexRange = Number(button.dataset.indexRange) || 90;
  elements.indexTabs.querySelectorAll("button").forEach(item => item.classList.toggle("active", item === button));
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
    revealDetails(elements.stockCard);
    elements.stockCard.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }
});

elements.stockFavoriteToggle.addEventListener("click", toggleFavorite);
elements.refreshButton.addEventListener("click", refreshAll);
elements.stockJumpButton.addEventListener("click", () => {
  revealDetails(elements.stockCard);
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
startDataLoading();
Promise.allSettled([loadRetailSentiment(), loadFund(), loadIndex()]).finally(() => {
  if (lastRetailSentiment) renderRetail(lastRetailSentiment);
  else renderLongTermPlan();
  finishDataLoading();
});

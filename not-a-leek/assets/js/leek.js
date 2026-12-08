import { createSentimentAdapter } from "./sentiment-data.js?v=20261202i";
import { fetchEastmoneyKline } from "./eastmoney-jsonp.js?v=20261202c";
import { createQuantTrend } from "./quant-trend.js?v=20261207g";

const adapter = createSentimentAdapter();
let quantShowIndex = false;
const quantTrend = createQuantTrend({
  market: "a",
  onIndex: () => {
    quantShowIndex = true;
    quantTrend.load(quantIndexTarget());
  },
  onEvent: event => {
    if (event.target?.kind !== "index") return;
    if (event.loading) resetTomorrowForecast("计算中");
    else if (event.error) resetTomorrowForecast("暂不可用");
    else if (event.data) renderTomorrowForecast(event.data);
  }
});
const numberFormat = new Intl.NumberFormat("zh-CN");
const stanceLabels = { bullish: "看多", neutral: "中性", bearish: "看空" };
const API_ORIGIN = window.NOT_A_LEEK_API_ORIGIN || "http://127.0.0.1:3000";
const STOCK_API_BASE = window.NOT_A_LEEK_STOCK_API
  ?? `${API_ORIGIN}/api/not-a-leek/stocks`;
const SENTIMENT_API_BASE = window.NOT_A_LEEK_SENTIMENT_API
  ?? `${API_ORIGIN}/api/not-a-leek/sentiment`;
const REFRESH_API = siblingApiUrl(SENTIMENT_API_BASE, "refresh");
const DIAGNOSTICS_API = siblingApiUrl(SENTIMENT_API_BASE, "diagnostics");
const STOCK_FAVORITES_KEY = "not-a-leek-favorites-v1";
let currentData = null;
let range = 30;
let klineRange = 60;
let stockRange = 60;
let stockSearchResults = [];
let stockSearchTimer = 0;
let stockSearchController = null;
let activeStock = null;
let activeStockKline = [];
let stockLoadToken = 0;
let stockFavorites = [];
let toastTimer = 0;

const elements = {
  dataSource: document.getElementById("data-source"),
  dataAlert: document.getElementById("data-alert"),
  dataAlertText: document.getElementById("data-alert-text"),
  dataAlertAction: document.getElementById("data-alert-action"),
  refreshButton: document.getElementById("refresh-button"),
  stockJumpButton: document.getElementById("stock-jump-button"),
  tradeDate: document.getElementById("trade-date"),
  gaugeCard: document.getElementById("gauge-card"),
  gaugeRing: document.getElementById("gauge-ring"),
  gaugeScore: document.getElementById("gauge-score"),
  gaugeLabel: document.getElementById("gauge-label"),
  scoreChange: document.getElementById("score-change"),
  gaugeSummary: document.getElementById("gauge-summary"),
  percentile: document.getElementById("percentile"),
  zScore: document.getElementById("z-score"),
  signalBadge: document.getElementById("signal-badge"),
  signalLabel: document.getElementById("signal-label"),
  signalDescription: document.getElementById("signal-description"),
  signalAction: document.getElementById("signal-action"),
  confidenceBar: document.getElementById("confidence-bar"),
  confidenceValue: document.getElementById("confidence-value"),
  signalList: document.getElementById("signal-list"),
  strategyRegime: document.getElementById("strategy-regime"),
  strategyObserve: document.getElementById("strategy-observe"),
  strategySummary: document.getElementById("strategy-summary"),
  strategyTarget: document.getElementById("strategy-target"),
  strategyCash: document.getElementById("strategy-cash"),
  strategyAction: document.getElementById("strategy-action"),
  strategyUrgency: document.getElementById("strategy-urgency"),
  strategySample: document.getElementById("strategy-sample"),
  strategySampleNote: document.getElementById("strategy-sample-note"),
  strategyConfidence: document.getElementById("strategy-confidence"),
  strategyConfidenceBar: document.getElementById("strategy-confidence-bar"),
  strategyTriggers: document.getElementById("strategy-triggers"),
  strategyReasons: document.getElementById("strategy-reasons"),
  strategyRisks: document.getElementById("strategy-risks"),
  strategyDisclaimer: document.getElementById("strategy-disclaimer"),
  bullishValue: document.getElementById("bullish-value"),
  bullStack: document.getElementById("bull-stack"),
  neutralStack: document.getElementById("neutral-stack"),
  bearStack: document.getElementById("bear-stack"),
  stanceSummary: document.getElementById("stance-summary"),
  mentionCount: document.getElementById("mention-count"),
  mentionChange: document.getElementById("mention-change"),
  crowdingValue: document.getElementById("crowding-value"),
  crowdingBar: document.getElementById("crowding-bar"),
  marketBreadth: document.getElementById("market-breadth"),
  advanceCount: document.getElementById("advance-count"),
  declineCount: document.getElementById("decline-count"),
  marketIndexNote: document.getElementById("market-index-note"),
  trendChart: document.getElementById("trend-chart"),
  trendTabs: document.getElementById("trend-tabs"),
  klineChart: document.getElementById("kline-chart"),
  klineTabs: document.getElementById("kline-tabs"),
  klineLast: document.getElementById("kline-last"),
  klinePosition: document.getElementById("kline-position"),
  klineMa20: document.getElementById("kline-ma20"),
  klineVolumeRatio: document.getElementById("kline-volume-ratio"),
  forecastConfidence: document.getElementById("forecast-confidence"),
  forecastNote: document.getElementById("forecast-note"),
  tomorrowCard: document.getElementById("tomorrow-card"),
  tomorrowClose: document.getElementById("tomorrow-close"),
  tomorrowChange: document.getElementById("tomorrow-change"),
  tomorrowRange: document.getElementById("tomorrow-range"),
  stockTabs: document.getElementById("stock-tabs"),
  stockCard: document.getElementById("stock-card"),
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
  topicList: document.getElementById("topic-list"),
  feedNote: document.getElementById("feed-note"),
  feedList: document.getElementById("feed-list"),
  feedModal: document.getElementById("feed-modal"),
  feedModalClose: document.getElementById("feed-modal-close"),
  feedModalMeta: document.getElementById("feed-modal-meta"),
  feedModalTitle: document.getElementById("feed-modal-title"),
  feedModalContent: document.getElementById("feed-modal-content"),
  feedModalStats: document.getElementById("feed-modal-stats"),
  feedModalLink: document.getElementById("feed-modal-link"),
  narrative: document.getElementById("narrative"),
  disclaimer: document.getElementById("disclaimer"),
  generatedTime: document.getElementById("generated-time"),
  toast: document.getElementById("toast")
};

function siblingApiUrl(apiUrl, endpoint) {
  try {
    const url = new URL(apiUrl, location.href);
    url.pathname = url.pathname.replace(/\/sentiment\/?$/, `/${endpoint}`);
    url.search = "";
    return url.href;
  } catch {
    return "";
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function safeExternalUrl(value) {
  try {
    const url = new URL(String(value));
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function percent(value, digits = 0) {
  return `${(Number(value || 0) * 100).toFixed(digits)}%`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function signedPercent(value, digits = 2) {
  const number = Number(value || 0);
  return `${number > 0 ? "+" : ""}${number.toFixed(digits)}%`;
}

function formatAmount(value) {
  const number = Number(value) || 0;
  if (number >= 1e12) return `${(number / 1e12).toFixed(2)} 万亿`;
  if (number >= 1e8) return `${(number / 1e8).toFixed(0)} 亿`;
  if (number >= 1e4) return `${(number / 1e4).toFixed(0)} 万`;
  return numberFormat.format(number);
}

function formatTradeDate(value) {
  if (!value) return "—";
  const date = new Date(`${value}T12:00:00+08:00`);
  if (Number.isNaN(date.getTime())) return value;
  const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][date.getDay()];
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")} ${weekday}`;
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

function signalTone(level) {
  if (["extreme-hot", "risk"].includes(level)) return "risk";
  if (["cool", "fear", "extreme-fear", "safe"].includes(level)) return "safe";
  if (level === "neutral") return "neutral";
  return "";
}

function gaugeColor(score) {
  if (score >= 75) return "var(--red)";
  if (score >= 60) return "var(--amber)";
  if (score >= 45) return "var(--cyan)";
  return "var(--green)";
}

function showToast(message) {
  if (!elements.toast) return;
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { elements.toast.hidden = true; }, 2800);
}

function renderGauge(data) {
  const summary = data.summary;
  const historyDays = Math.max(0, Number(data.meta?.historyDays) || 0);
  const score = Math.round(Number(summary.sentimentScore) || 0);
  const change = Number(summary.change) || 0;
  elements.gaugeRing.style.setProperty("--gauge-score", `${Math.max(0, Math.min(100, score))}%`);
  elements.gaugeRing.style.setProperty("--gauge-color", gaugeColor(score));
  elements.gaugeScore.textContent = String(score);
  elements.gaugeLabel.textContent = summary.temperature || "—";
  elements.scoreChange.textContent = historyDays ? `${change >= 0 ? "较昨日 +" : "较昨日 "}${change.toFixed(1)}` : "首个交易日";
  elements.scoreChange.className = `score-change ${historyDays === 0 ? "flat" : change > 0 ? "up" : change < 0 ? "down" : "flat"}`;
  elements.gaugeSummary.textContent = historyDays >= 5
    ? `情绪温度位于近期 ${summary.percentile || 0}% 分位，讨论量和看多表达同步升温。`
    : `历史样本正在积累（${historyDays} 天），当前情绪分数为 ${score}，暂不构成稳定的历史分位。`;
  elements.percentile.textContent = historyDays >= 5 ? `${summary.percentile || 0}%` : "积累中";
  const zScore = Number(summary.zScore || 0);
  elements.zScore.textContent = `${zScore >= 0 ? "+" : ""}${zScore.toFixed(2)}`;
  elements.tradeDate.textContent = formatTradeDate(data.tradeDate);
}

function renderSignal(data) {
  const signal = data.summary.signal || {};
  const tone = signalTone(signal.level);
  elements.signalBadge.className = `signal-badge ${tone}`.trim();
  elements.signalBadge.textContent = signal.label || "观察";
  elements.signalLabel.textContent = signal.label || "等待信号";
  elements.signalDescription.textContent = signal.description || "暂无足够数据形成明确信号。";
  elements.signalAction.textContent = signal.action || "保持观察，等待更多确认条件。";
  const confidence = Math.max(0, Math.min(100, Math.round(Number(signal.confidence || 0) * 100)));
  elements.confidenceBar.style.width = `${confidence}%`;
  elements.confidenceValue.textContent = `${confidence}%`;
  elements.signalList.innerHTML = (data.signals || []).map(item => `
    <div class="signal-item ${item.passed ? "" : "failed"}" title="${escapeHtml(item.detail || "")}">
      <span class="signal-icon">${item.passed ? "✓" : "×"}</span>
      <span class="signal-item-copy">
        <span>${escapeHtml(item.label)} · ${escapeHtml(signalDisplayValue(item))}</span>
        <small class="signal-threshold">阈值 ${escapeHtml(item.threshold)} · ${item.passed ? "已触发" : "未触发"}</small>
        <small class="signal-explain">${escapeHtml(signalExplanation(item))}</small>
      </span>
    </div>
  `).join("");
}

function signalDisplayValue(item) {
  if (/Z-Score/i.test(item.label || "") && /样本不足|少于 5 天/.test(item.detail || "")) return "样本不足";
  return item.value;
}

function signalExplanation(item) {
  const explanations = {
    "sentiment-z": "情绪比近期平均高多少个标准差；+2 表示明显偏热。",
    "volume-z": "讨论量比近期平均高多少个标准差；+1.5 表示讨论突然放大。",
    "crowding": "市场拥挤程度；75 以上算拥挤。",
    "persistence": "情绪连续偏热的天数；连续 2 天以上才算持续过热。"
  };
  const base = explanations[item.key] || "这是一个辅助确认条件。";
  const detail = String(item.detail || "").trim();
  return detail && !base.includes(detail) ? `${base}${detail}` : base;
}

function renderMetrics(data) {
  const summary = data.summary;
  const market = data.market || {};
  const bullish = Number(summary.bullish) || 0;
  const neutral = Number(summary.neutral) || 0;
  const bearish = Number(summary.bearish) || 0;
  const mentionChange = Number(summary.mentionChange) || 0;
  elements.bullishValue.textContent = percent(bullish);
  elements.bullStack.style.width = percent(bullish);
  elements.neutralStack.style.width = percent(neutral);
  elements.bearStack.style.width = percent(bearish);
  elements.stanceSummary.textContent = `中性 ${percent(neutral)} · 看空 ${percent(bearish)}`;
  elements.mentionCount.textContent = numberFormat.format(summary.mentionCount || 0);
  elements.mentionChange.textContent = `较昨日 ${mentionChange >= 0 ? "+" : ""}${percent(mentionChange, 1)}`;
  elements.mentionChange.className = `metric-change ${mentionChange < 0 ? "down" : ""}`.trim();
  const crowding = Math.max(0, Math.min(100, Number(summary.crowding) || 0));
  elements.crowdingValue.textContent = `${crowding} / 100`;
  elements.crowdingBar.style.width = `${crowding}%`;
  const breadth = Number(market.breadth) || 0;
  elements.marketBreadth.textContent = `${breadth.toFixed(1)}%`;
  elements.advanceCount.textContent = numberFormat.format(market.advance || 0);
  elements.declineCount.textContent = numberFormat.format(market.decline || 0);
  elements.marketIndexNote.textContent = `${market.indexName || "指数"} ${signedPercent(market.indexChange || 0)} · 成交额 ${market.turnover || "—"}`;
}

function numberValue(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function fallbackStrategy(data) {
  const score = clamp(numberValue(data?.summary?.sentimentScore, 50), 0, 100);
  const historyDays = Math.max(0, numberValue(data?.meta?.historyDays, 0));
  const observationMode = historyDays < 20;
  const band = score <= 20
    ? { regime: "extreme-low", label: "极度悲观", target: 0.85, side: "buy", action: "分批加仓" }
    : score <= 40
      ? { regime: "low", label: "偏悲观", target: 0.7, side: "buy", action: "逢低加仓" }
      : score <= 60
        ? { regime: "neutral", label: "中性", target: 0.5, side: "hold", action: "维持基准仓位" }
        : score <= 75
          ? { regime: "high", label: "偏乐观", target: 0.3, side: "sell", action: "分批减仓" }
          : { regime: "extreme-high", label: "极度乐观", target: 0.15, side: "sell", action: "显著减仓" };
  const targetPositionPct = Math.round(band.target * 100);
  return {
    regime: band.regime,
    regimeLabel: band.label,
    side: band.side,
    actionLabel: band.action,
    mechanicalAction: band.action,
    targetPosition: band.target,
    targetPositionPct,
    cashPositionPct: 100 - targetPositionPct,
    batchSize: 0.15,
    batchSizePct: 15,
    maxSingleAdjustment: 0.2,
    confidence: 0.3,
    observationMode,
    historyDays,
    urgency: band.side === "hold" ? "low" : "medium",
    summary: `情绪 ${score.toFixed(1)}，按逆向框架参考权益仓位 ${targetPositionPct}%。${observationMode ? "历史样本不足，当前只作观察参考。" : ""}`,
    reasons: [
      `情绪温度 ${score.toFixed(1)}，落在${band.label}区间。`,
      observationMode ? `仅有 ${historyDays} 个历史交易日样本，当前只作观察参考。` : "历史样本已可用于区间判断。",
      "系统只调整权益仓位参考，不做空、不加杠杆。"
    ],
    triggers: [
      {
        label: "情绪温度",
        value: `${score.toFixed(1)} / 100`,
        active: true,
        detail: `当前落在${band.label}区间`
      },
      {
        label: "历史样本",
        value: `${historyDays} 天`,
        active: !observationMode,
        detail: observationMode ? "样本不足 20 天，进入观察模式" : "样本已积累，可用于历史分位"
      }
    ],
    riskControls: ["单次调仓不超过 20 个百分点。", "不使用杠杆、不做空。"],
    disclaimer: "前端兜底策略仅作仓位管理研究，不构成投资建议。"
  };
}

function renderStrategy(data) {
  const strategy = data.strategy || fallbackStrategy(data);
  const side = ["buy", "sell", "hold"].includes(strategy.side) ? strategy.side : "hold";
  const tone = side === "buy" ? "safe" : side === "sell" ? "risk" : "neutral";
  const targetPct = Number(strategy.targetPositionPct) || Math.round((Number(strategy.targetPosition) || 0) * 100);
  const cashPct = numberValue(strategy.cashPositionPct, 100 - targetPct);
  const confidence = Math.round(clamp(Number(strategy.confidence) || 0, 0, 1) * 100);
  const historyDays = Math.max(0, numberValue(strategy.historyDays, numberValue(data?.meta?.historyDays, 0)));
  const observationMode = Boolean(strategy.observationMode);

  elements.strategyRegime.className = `strategy-regime ${tone}`;
  elements.strategyRegime.textContent = `情绪区间 · ${strategy.regimeLabel || "—"}`;
  elements.strategyObserve.hidden = !observationMode;
  elements.strategySummary.textContent = strategy.summary || "—";
  elements.strategyTarget.textContent = `${targetPct}%`;
  elements.strategyTarget.className = `strategy-target-value ${side}`;
  elements.strategyCash.textContent = `现金 ${cashPct}%`;
  elements.strategyAction.textContent = strategy.mechanicalAction || strategy.actionLabel || "—";
  elements.strategyAction.className = `strategy-action-value ${side}`;
  elements.strategyUrgency.textContent = "不涉及个人实际仓位";
  elements.strategySample.textContent = `${historyDays} 天`;
  elements.strategySampleNote.textContent = observationMode ? "样本不足，当前进入观察模式" : "样本已积累，可参考历史分位";
  elements.strategyConfidence.textContent = `${confidence}%`;
  elements.strategyConfidenceBar.style.width = `${confidence}%`;
  elements.strategyDisclaimer.textContent = strategy.disclaimer || "仅作仓位管理研究，不构成投资建议。";
  elements.strategyTriggers.innerHTML = (strategy.triggers || []).map(trigger => `
    <div class="strategy-trigger ${trigger.active ? "active" : ""}" title="${escapeHtml(trigger.detail || "")}">
      <i class="strategy-trigger-dot"></i>
      <span class="strategy-trigger-copy">
        <span>${escapeHtml(trigger.label)} · ${escapeHtml(trigger.value)}</span>
        <small>${escapeHtml(trigger.detail || `阈值 ${trigger.threshold}`)}</small>
      </span>
    </div>
  `).join("");
  elements.strategyReasons.innerHTML = (strategy.reasons || []).map(reason => `<li>${escapeHtml(reason)}</li>`).join("");
  elements.strategyRisks.innerHTML = (strategy.riskControls || []).map(control => `<li>${escapeHtml(control)}</li>`).join("");
}

function smoothPath(points) {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    const middleX = (previous.x + point.x) / 2;
    path += ` C ${middleX} ${previous.y}, ${middleX} ${point.y}, ${point.x} ${point.y}`;
  }
  return path;
}

function renderChart(trend, rangeValue) {
  const data = (trend || []).slice(-Math.max(2, rangeValue));
  if (!data.length) {
    elements.trendChart.innerHTML = '<div class="chart-loading">暂无趋势数据</div>';
    return;
  }

  const width = 760;
  const height = 330;
  const left = 44;
  const right = 18;
  const top = 24;
  const plotWidth = width - left - right;
  const scoreHeight = 196;
  const scoreBottom = top + scoreHeight;
  const volumeTop = 248;
  const volumeBottom = 298;
  const volumeHeight = 42;
  const scores = data.map(item => Number(item.score) || 0);
  const volumes = data.map(item => Number(item.volume) || 0);
  const maxVolume = Math.max(...volumes, 1);
  const pointX = index => data.length === 1 ? left + plotWidth / 2 : left + index * (plotWidth / (data.length - 1));
  const pointY = value => top + ((100 - Math.max(0, Math.min(100, value))) / 100) * scoreHeight;
  const points = data.map((item, index) => ({ x: pointX(index), y: pointY(Number(item.score) || 0), item }));
  const linePath = smoothPath(points);
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${scoreBottom} L ${points[0].x} ${scoreBottom} Z`;
  const y70 = pointY(70);
  const y30 = pointY(30);
  const labelStep = Math.max(1, Math.ceil(data.length / 6));
  const gridLines = [0, 25, 50, 75, 100].map(value => {
    const y = pointY(value);
    return `<g><line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" stroke="rgba(255,255,255,.055)" stroke-dasharray="3 5"/><text x="${left - 9}" y="${y + 3}" text-anchor="end" fill="rgba(218,228,246,.3)" font-size="10">${value}</text></g>`;
  }).join("");
  const xLabels = data.map((item, index) => {
    if (index % labelStep !== 0 && index !== data.length - 1) return "";
    const x = pointX(index);
    const label = String(item.date || "").slice(5).replace("-", "/");
    return `<text x="${x}" y="${height - 12}" text-anchor="middle" fill="rgba(218,228,246,.32)" font-size="10">${escapeHtml(label)}</text>`;
  }).join("");
  const volumeBars = data.map((item, index) => {
    const volume = Number(item.volume) || 0;
    const barHeight = Math.max(2, (volume / maxVolume) * volumeHeight);
    const barWidth = Math.min(18, Math.max(4, plotWidth / data.length * 0.5));
    return `<rect x="${pointX(index) - barWidth / 2}" y="${volumeBottom - barHeight}" width="${barWidth}" height="${barHeight}" rx="2" fill="rgba(103,217,255,.24)"><title>${escapeHtml(item.date)} · 讨论量 ${numberFormat.format(volume)}</title></rect>`;
  }).join("");
  const dots = points.map(point => {
    const current = point.item === data[data.length - 1];
    return `<circle cx="${point.x}" cy="${point.y}" r="${current ? 5 : 2.4}" fill="${current ? gaugeColor(Number(point.item.score) || 0) : 'rgba(240,247,255,.68)'}" stroke="${current ? '#08131f' : 'transparent'}" stroke-width="2"><title>${escapeHtml(point.item.date)} · 情绪 ${point.item.score} · 讨论量 ${numberFormat.format(point.item.volume || 0)}</title></circle>`;
  }).join("");
  const lastPoint = points[points.length - 1];
  const scoreLabelX = Math.min(width - right - 34, lastPoint.x + 12);
  const currentScore = Number(data[data.length - 1].score) || 0;

  elements.trendChart.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="散户情绪温度与讨论量趋势">
      <defs>
        <linearGradient id="sentiment-line" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#67d9ff"/>
          <stop offset=".65" stop-color="#ffc85a"/>
          <stop offset="1" stop-color="#ff6f86"/>
        </linearGradient>
        <linearGradient id="sentiment-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#67d9ff" stop-opacity=".2"/>
          <stop offset="1" stop-color="#67d9ff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect x="${left}" y="${top}" width="${plotWidth}" height="${Math.max(0, y70 - top)}" fill="rgba(255,111,134,.035)"/>
      <rect x="${left}" y="${y30}" width="${plotWidth}" height="${Math.max(0, scoreBottom - y30)}" fill="rgba(69,224,162,.035)"/>
      ${gridLines}
      <line x1="${left}" y1="${y70}" x2="${width - right}" y2="${y70}" stroke="rgba(255,111,134,.25)" stroke-dasharray="5 6"/>
      <line x1="${left}" y1="${y30}" x2="${width - right}" y2="${y30}" stroke="rgba(69,224,162,.24)" stroke-dasharray="5 6"/>
      <text x="${width - right}" y="${y70 - 5}" text-anchor="end" fill="rgba(255,111,134,.5)" font-size="9">偏热 70</text>
      <text x="${width - right}" y="${y30 + 11}" text-anchor="end" fill="rgba(69,224,162,.5)" font-size="9">偏冷 30</text>
      <path d="${areaPath}" fill="url(#sentiment-area)"/>
      <path d="${linePath}" fill="none" stroke="url(#sentiment-line)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${volumeBars}
      ${dots}
      <circle cx="${lastPoint.x}" cy="${lastPoint.y}" r="10" fill="${gaugeColor(currentScore)}" opacity=".12"/>
      <text x="${scoreLabelX}" y="${lastPoint.y - 10}" text-anchor="end" fill="${gaugeColor(currentScore)}" font-size="11" font-weight="700">${currentScore.toFixed(1)}</text>
      <text x="${left}" y="${volumeTop - 9}" fill="rgba(218,228,246,.3)" font-size="9">讨论量</text>
      ${xLabels}
    </svg>
  `;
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

function buildKlineView(kline, rangeValue, { gradientId = "kline-glow", ariaLabel = "日K走势", latestPrice = null } = {}) {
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

  const highs = data.map(row => row.high);
  const lows = data.map(row => row.low);
  const rawMax = Math.max(...highs);
  const rawMin = Math.min(...lows);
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
  const displayPrice = Number.isFinite(Number(latestPrice)) && Number(latestPrice) > 0
    ? Number(latestPrice)
    : last.close;
  const lastColor = displayPrice >= last.open ? "#ff6f86" : "#45e0a2";
  const lastY = yFor(Math.max(minPrice, Math.min(maxPrice, displayPrice)));
  const positionPct = rawMax === rawMin
    ? 50
    : ((displayPrice - rawMin) / (rawMax - rawMin)) * 100;
  const ma20ForLast = ma20[ma20.length - 1];
  const ma20Deviation = Number.isFinite(ma20ForLast) && ma20ForLast
    ? ((displayPrice / ma20ForLast) - 1) * 100
    : null;
  const recentAmounts = data.slice(-20).map(row => row.amount).filter(value => value > 0);
  const averageAmount = recentAmounts.reduce((sum, value) => sum + value, 0)
    / Math.max(1, recentAmounts.length);
  const volumeRatio = averageAmount > 0 && last.amount > 0 ? last.amount / averageAmount : null;

  const previous = data[data.length - 2];
  const changePercent = last.changePercent !== null
    ? last.changePercent
    : previous?.close
      ? ((last.close / previous.close) - 1) * 100
      : 0;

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
      <text x="${width - right + 37}" y="${(lastY + 4).toFixed(2)}" text-anchor="middle" fill="${lastColor}" font-size="10" font-weight="700">${displayPrice.toFixed(2)}</text>
      ${xLabels}
    </svg>
  `;

  return { html, last, lastColor, displayPrice, positionPct, ma20Deviation, volumeRatio, changePercent };
}

function renderKlineChart(kline, rangeValue, latestPrice = null) {
  const view = buildKlineView(kline, rangeValue, {
    gradientId: "kline-glow-index",
    ariaLabel: "上证指数日K走势",
    latestPrice
  });
  if (!view) {
    elements.klineChart.innerHTML = '<div class="chart-loading">暂无指数走势数据，请先运行一次东方财富采集</div>';
    elements.klineLast.textContent = "—";
    elements.klinePosition.textContent = "—";
    elements.klineMa20.textContent = "—";
    elements.klineVolumeRatio.textContent = "—";
    return;
  }

  elements.klineLast.textContent = view.displayPrice.toFixed(2);
  elements.klineLast.style.color = view.lastColor;
  elements.klinePosition.textContent = `${Math.round(view.positionPct)}%`;
  elements.klinePosition.style.color = positionColor(view.positionPct);
  elements.klineMa20.textContent = view.ma20Deviation === null ? "—" : signedPercent(view.ma20Deviation);
  elements.klineMa20.style.color = deviationColor(view.ma20Deviation);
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

function stockApiUrl(path, params = {}) {
  const url = new URL(`${STOCK_API_BASE.replace(/\/$/, "")}${path}`, location.href);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  });
  return url.href;
}

async function fetchStockJson(path, { params, signal, timeout = 10000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const abort = () => controller.abort();
  signal?.addEventListener?.("abort", abort, { once: true });
  try {
    const response = await fetch(stockApiUrl(path, params), {
      cache: "no-store",
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", abort);
  }
}

function loadStockFavorites() {
  try {
    const raw = window.localStorage?.getItem(STOCK_FAVORITES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(stock => (
      /^\d{6}$/.test(String(stock?.code || ""))
      && /^[0-2]\.\d{5,6}$/.test(String(stock?.secid || ""))
      && String(stock?.name || "").trim()
    )).slice(0, 30);
  } catch {
    return [];
  }
}

function saveStockFavorites() {
  try {
    window.localStorage?.setItem(STOCK_FAVORITES_KEY, JSON.stringify(stockFavorites));
  } catch {}
}

function isFavoriteStock(stock) {
  return Boolean(stock?.secid) && stockFavorites.some(item => item.secid === stock.secid);
}

function updateStockFavoriteButton() {
  if (!elements.stockFavoriteToggle) return;
  const active = isFavoriteStock(activeStock);
  elements.stockFavoriteToggle.textContent = active ? "★ 已收藏" : "☆ 收藏";
  elements.stockFavoriteToggle.classList.toggle("active", active);
  elements.stockFavoriteToggle.setAttribute?.("aria-pressed", String(active));
}

function renderStockFavorites() {
  if (!elements.stockFavorites) return;
  if (elements.watchlistCount) elements.watchlistCount.textContent = `${stockFavorites.length} 只`;
  if (!stockFavorites.length) {
    elements.stockFavorites.innerHTML = `
      <div class="watchlist-empty">
        <strong>还没有自选</strong>
        <span>搜索个股后点“收藏”，股票就会集中显示在这个模块里。</span>
      </div>
    `;
    return;
  }
  elements.stockFavorites.innerHTML = stockFavorites.map(stock => `
    <div class="watchlist-item ${activeStock?.secid === stock.secid ? "active" : ""}">
      <button class="watchlist-select" type="button" data-fav-select="${escapeHtml(stock.secid)}" title="查看 ${escapeHtml(stock.name)} 走势">
        <span class="watchlist-name">${escapeHtml(stock.name)}</span>
        <span class="watchlist-meta">${escapeHtml(stock.code)} · ${escapeHtml(stock.market || "A股")}</span>
      </button>
      <button class="watchlist-remove" type="button" data-fav-remove="${escapeHtml(stock.secid)}" aria-label="从自选移除 ${escapeHtml(stock.name)}">×</button>
    </div>
  `).join("");
}

function setStockStatus(message, isError = false) {
  if (!elements.stockSearchStatus) return;
  elements.stockSearchStatus.textContent = message;
  elements.stockSearchStatus.classList.toggle("error", isError);
}

function hideStockSearchResults() {
  stockSearchResults = [];
  if (!elements.stockSearchResults) return;
  elements.stockSearchResults.hidden = true;
  elements.stockSearchResults.innerHTML = "";
}

function renderStockSearchResults(results) {
  stockSearchResults = Array.isArray(results) ? results : [];
  if (!stockSearchResults.length) {
    hideStockSearchResults();
    return;
  }
  elements.stockSearchResults.innerHTML = stockSearchResults.map((stock, index) => `
    <button class="stock-result" type="button" data-stock-index="${index}">
      <span class="stock-result-name">${escapeHtml(stock.name)}</span>
      <span class="stock-result-code">${escapeHtml(stock.code)}</span>
      <span class="stock-result-market">${escapeHtml(stock.market || "A股")}</span>
    </button>
  `).join("");
  elements.stockSearchResults.hidden = false;
}

function positionColor(value) {
  return value >= 80 ? "#ff6f86" : value <= 20 ? "#45e0a2" : "#67d9ff";
}

function deviationColor(value) {
  if (value === null) return "rgba(244,247,253,.95)";
  return value > 0.05 ? "#ff6f86" : value < -0.05 ? "#45e0a2" : "#67d9ff";
}

function resetStockMetrics() {
  [elements.stockLast, elements.stockChange, elements.stockPosition, elements.stockMa20].forEach(element => {
    if (!element) return;
    element.textContent = "—";
    element.style.color = "rgba(244,247,253,.95)";
  });
}

function renderStockChart(kline, rangeValue) {
  const view = buildKlineView(kline, rangeValue, {
    gradientId: "kline-glow-stock",
    ariaLabel: `${activeStock?.name || "个股"}日K走势`
  });
  if (!view) {
    resetStockMetrics();
    elements.stockChart.innerHTML = '<div class="chart-loading">暂无个股走势数据</div>';
    return;
  }

  elements.stockLast.textContent = view.last.close.toFixed(2);
  elements.stockLast.style.color = view.lastColor;
  elements.stockChange.textContent = signedPercent(view.changePercent);
  elements.stockChange.style.color = view.changePercent > 0.005
    ? "#ff6f86"
    : view.changePercent < -0.005
      ? "#45e0a2"
      : "rgba(244,247,253,.7)";
  elements.stockPosition.textContent = `${Math.round(view.positionPct)}%`;
  elements.stockPosition.style.color = positionColor(view.positionPct);
  elements.stockMa20.textContent = view.ma20Deviation === null ? "—" : signedPercent(view.ma20Deviation);
  elements.stockMa20.style.color = deviationColor(view.ma20Deviation);
  elements.stockChart.innerHTML = view.html;
}

async function loadStockKline(stock) {
  if (!stock?.secid) return;
  const token = ++stockLoadToken;

  resetStockMetrics();
  elements.stockChart.innerHTML = '<div class="chart-loading">正在读取个股走势…</div>';
  setStockStatus(`正在读取 ${stock.name || stock.code} 的行情…`);
  try {
    const data = await fetchStockJson("/kline", {
      params: { secid: stock.secid, range: 90 },
      timeout: 8000
    });
    if (token !== stockLoadToken) return;
    activeStockKline = Array.isArray(data.kline) ? data.kline : [];
    if (!activeStockKline.length) throw new Error("本地接口返回空 K 线");
    if (data.name) {
      activeStock.name = data.name;
      elements.stockName.textContent = data.name;
    }
    if (data.code) elements.stockCode.textContent = `${data.code} · ${activeStock.market || data.market || "A股"}`;
    renderStockChart(activeStockKline, stockRange);
    setStockStatus(`已加载 ${activeStock.name} · ${activeStockKline.length} 个交易日（本地接口）`);
  } catch (localError) {
    if (token !== stockLoadToken) return;
    try {
      const direct = await fetchEastmoneyKline({ secid: stock.secid, range: 90, timeout: 6000 });
      if (token !== stockLoadToken) return;
      activeStockKline = Array.isArray(direct.kline) ? direct.kline : [];
      if (!activeStockKline.length) throw new Error("东方财富返回空 K 线");
      if (direct.name) {
        activeStock.name = direct.name;
        elements.stockName.textContent = direct.name;
      }
      if (direct.code) elements.stockCode.textContent = `${direct.code} · ${activeStock.market || "A股"}`;
      renderStockChart(activeStockKline, stockRange);
      setStockStatus(`已加载 ${activeStock.name} · ${activeStockKline.length} 个交易日（浏览器直连东方财富）`);
    } catch (directError) {
      if (token !== stockLoadToken) return;
      resetStockMetrics();
      elements.stockChart.innerHTML = '<div class="chart-loading">个股行情读取失败：本地接口和浏览器直连都不可用</div>';
      setStockStatus(`行情读取失败：本地接口：${friendlyApiError(localError)}；直连失败：${directError.message || "未知错误"}`, true);
    }
  }
}

function selectStock(stock) {
  if (!stock?.secid) return;
  activeStock = {
    code: String(stock.code || ""),
    name: String(stock.name || stock.code || "个股"),
    secid: stock.secid,
    market: stock.market || "A股"
  };
  hideStockSearchResults();
  elements.stockSearchInput.value = activeStock.name;
  elements.stockEmpty.hidden = true;
  elements.stockDetail.hidden = false;
  elements.stockName.textContent = activeStock.name;
  elements.stockCode.textContent = `${activeStock.code} · ${activeStock.market}`;
  updateStockFavoriteButton();
  renderStockFavorites();
  quantShowIndex = false;
  loadStockKline(activeStock);
  quantTrend.load(quantTarget());
}

function quantTarget(data = currentData) {
  if (activeStock?.secid && !quantShowIndex) {
    return {
      secid: activeStock.secid,
      name: activeStock.name,
      code: activeStock.code,
      kind: "stock"
    };
  }
  return quantIndexTarget(data);
}

function quantIndexTarget(data = currentData) {
  return {
    secid: "1.000001",
    name: data?.market?.indexName || "上证指数",
    code: "000001",
    kind: "index"
  };
}

function buildTomorrowForecast(data) {
  const close = Number(data.metrics?.close);
  if (!Number.isFinite(close) || close <= 0) return null;
  const ma5 = Number(data.metrics?.ma5);
  const ma20 = Number(data.metrics?.ma20);
  const slope20 = data.metrics?.maSlope20 === null || data.metrics?.maSlope20 === undefined
    ? null
    : Number(data.metrics.maSlope20);
  const return5 = data.metrics?.return5 === null || data.metrics?.return5 === undefined
    ? null
    : Number(data.metrics.return5);
  const rsi = data.metrics?.rsi === null || data.metrics?.rsi === undefined
    ? null
    : Number(data.metrics.rsi);
  const volatility20 = data.metrics?.volatility20 === null || data.metrics?.volatility20 === undefined
    ? null
    : Number(data.metrics.volatility20);

  const distance5 = Number.isFinite(ma5) && ma5 > 0 ? (close / ma5 - 1) * 100 : 0;
  const spread = Number.isFinite(ma5) && Number.isFinite(ma20) && ma20 > 0 ? (ma5 / ma20 - 1) * 100 : 0;
  const trend = distance5 * 0.3
    + spread * 0.35
    + (Number.isFinite(slope20) ? slope20 * 0.2 : 0);
  const momentum = Number.isFinite(return5) ? return5 * 0.08 : 0;
  const meanReversion = Number.isFinite(rsi) ? (50 - rsi) * 0.012 : 0;
  const forward5 = data.forward?.[5] || data.forward?.["5"] || {};
  const historicalReturn = forward5.avgReturn === null || forward5.avgReturn === undefined
    ? null
    : Number(forward5.avgReturn);
  const historical = Number.isFinite(historicalReturn) ? (historicalReturn / 5) * 0.25 : 0;
  const expectedPct = clamp(trend + momentum + meanReversion + historical, -1.2, 1.2);
  const predictedClose = close * (1 + expectedPct / 100);
  const dailyVolatility = Number.isFinite(volatility20) && volatility20 > 0
    ? volatility20 / Math.sqrt(252)
    : 0.8;
  const band = Math.max(0.25, dailyVolatility * 0.9);
  return {
    close,
    predictedClose,
    changePoints: predictedClose - close,
    changePct: expectedPct,
    low: predictedClose * (1 - band / 100),
    high: predictedClose * (1 + band / 100),
    tone: expectedPct > 0 ? "positive" : expectedPct < 0 ? "negative" : "neutral"
  };
}

function renderTomorrowForecast(data) {
  const forecast = buildTomorrowForecast(data);
  if (!forecast || !elements.tomorrowClose) {
    resetTomorrowForecast("暂不可用");
    return;
  }
  const sign = forecast.changePoints >= 0 ? "+" : "";
  elements.tomorrowCard.className = `tomorrow-card ${forecast.tone}`;
  elements.tomorrowClose.textContent = forecast.predictedClose.toFixed(2);
  elements.tomorrowChange.textContent = `预计 ${sign}${forecast.changePoints.toFixed(2)} 点（${signedPercent(forecast.changePct, 2)}）`;
  elements.tomorrowChange.className = forecast.tone;
  elements.tomorrowRange.textContent = `预测区间 ${forecast.low.toFixed(2)} ~ ${forecast.high.toFixed(2)} · 昨收 ${forecast.close.toFixed(2)}`;
  elements.forecastConfidence.textContent = "规则模型估算";
  elements.forecastNote.textContent = "基于均线结构、5 日动量、RSI 与历史同分区表现的规则估算，不保证准确，不构成投资建议。";
}

function resetTomorrowForecast(message = "计算中") {
  if (!elements.tomorrowClose) return;
  const unavailable = message === "暂不可用";
  elements.tomorrowCard.className = "tomorrow-card neutral";
  elements.tomorrowClose.textContent = "—";
  elements.tomorrowChange.textContent = unavailable ? "量化接口失败，明日预测暂不生成" : "等待趋势数据…";
  elements.tomorrowChange.className = "";
  elements.tomorrowRange.textContent = "预测区间 —";
  elements.forecastConfidence.textContent = unavailable ? "预测暂不可用" : "等待量化数据";
}

async function performStockSearch(query, { selectFirst = false } = {}) {
  const value = String(query || "").trim();
  if (!value) {
    hideStockSearchResults();
    setStockStatus("搜索任意 A 股，查看具体走势并收藏到自选。");
    return;
  }
  stockSearchController?.abort();
  const controller = new AbortController();
  stockSearchController = controller;
  setStockStatus("正在搜索…");
  try {
    const data = await fetchStockJson("/search", {
      params: { q: value },
      signal: controller.signal,
      timeout: 8000
    });
    if (controller !== stockSearchController) return;
    const results = Array.isArray(data.results) ? data.results : [];
    if (!results.length) {
      hideStockSearchResults();
      setStockStatus("没有找到匹配的 A 股，请试试完整代码或名称。", true);
      return;
    }
    renderStockSearchResults(results);
    if (selectFirst) {
      selectStock(results[0]);
      return;
    }
    setStockStatus(data.source === "local"
      ? "东方财富搜索暂不可用，先显示本地常用股票。"
      : `找到 ${results.length} 个结果，点击选择。`);
  } catch (error) {
    if (controller !== stockSearchController) return;
    hideStockSearchResults();
    setStockStatus(error.name === "AbortError" ? "搜索超时，请稍后重试。" : `搜索失败：${friendlyApiError(error)}`, true);
  }
}

function toggleActiveStockFavorite() {
  if (!activeStock) return;
  const existed = isFavoriteStock(activeStock);
  stockFavorites = existed
    ? stockFavorites.filter(stock => stock.secid !== activeStock.secid)
    : [...stockFavorites, activeStock].slice(-30);
  saveStockFavorites();
  renderStockFavorites();
  updateStockFavoriteButton();
  showToast(existed ? `已取消收藏 ${activeStock.name}` : `已收藏 ${activeStock.name}`);
}

function renderTopics(data) {
  elements.topicList.innerHTML = (data.topics || []).map((topic, index) => {
    const change = Number(topic.change) || 0;
    return `
      <div class="topic-item">
        <span class="topic-rank">${String(index + 1).padStart(2, "0")}</span>
        <span class="topic-name">${escapeHtml(topic.name)}</span>
        <span class="topic-track"><i style="width:${Math.max(0, Math.min(100, Number(topic.heat) || 0))}%"></i></span>
        <span class="topic-change ${change > 0 ? "up" : change < 0 ? "down" : "flat"}">${change > 0 ? "+" : ""}${Math.round(change * 100)}%</span>
      </div>
    `;
  }).join("");
}

function renderFeed(data) {
  const items = data.items || [];
  elements.feedNote.textContent = `${items.length} 条样本 · 点击查看详情`;
  elements.feedList.innerHTML = items.map((item, index) => {
    const stance = ["bullish", "neutral", "bearish"].includes(item.stance) ? item.stance : "neutral";
    return `
      <article class="feed-item" data-feed-index="${index}" tabindex="0" role="button" aria-label="查看 ${escapeHtml(item.title)} 详情">
        <div class="feed-top">
          <span class="feed-source">${escapeHtml(item.source)} · ${escapeHtml(item.author)}</span>
          <span class="feed-stance ${stance}">${stanceLabels[stance] || "中性"}</span>
        </div>
        <strong class="feed-title">${escapeHtml(item.title)}</strong>
        <div class="feed-bottom">
          <span>${escapeHtml(item.metrics)}</span>
          <span>${escapeHtml(item.time)} · 详情 →</span>
        </div>
      </article>
    `;
  }).join("");
}

function openFeedDetail(index) {
  const item = currentData?.items?.[index];
  if (!item || !elements.feedModal) return;
  const stance = ["bullish", "neutral", "bearish"].includes(item.stance) ? item.stance : "neutral";
  const stock = item.stockName ? `${item.stockName}${item.stockCode ? ` ${item.stockCode}` : ""}` : "";
  elements.feedModalMeta.innerHTML = `
    <span class="feed-stance ${stance}">${stanceLabels[stance] || "中性"}</span>
    <span>${escapeHtml(item.source || "股吧")} · ${escapeHtml(item.author || "匿名用户")}</span>
  `;
  elements.feedModalTitle.textContent = item.title || "无标题";
  elements.feedModalContent.textContent = String(item.content || "").trim()
    || "当前数据源只提供标题和互动数据，暂无正文摘要。";
  elements.feedModalStats.textContent = [stock, item.metrics, item.time].filter(Boolean).join(" · ") || "—";
  const url = safeExternalUrl(item.url);
  if (url) {
    elements.feedModalLink.href = url;
    elements.feedModalLink.hidden = false;
  } else {
    elements.feedModalLink.hidden = true;
    elements.feedModalLink.removeAttribute("href");
  }
  elements.feedModal.hidden = false;
  document.body.classList?.add("modal-open");
  elements.feedModalClose?.focus?.();
}

function closeFeedDetail() {
  if (!elements.feedModal) return;
  elements.feedModal.hidden = true;
  document.body.classList?.remove("modal-open");
}

function render(data, source, apiError = null) {
  currentData = data;
  document.body.dataset.loading = "false";
  const isMock = data.mode === "mock";
  const usingSeed = data.meta?.snapshotFile === "seed.json";
  const marketOnly = Boolean(data.meta?.marketOnly);
  elements.dataSource.textContent = isMock
    ? (source === "api" ? "API · 演示数据" : apiError ? "演示数据 · 未连后端" : "本地演示数据")
    : marketOnly ? "东方财富数据 · 行情已更新" : usingSeed ? "东方财富数据 · 种子快照（本地）" : "东方财富数据 · 本地服务";
  elements.dataSource.title = apiError
    ? `接口请求失败：${apiError.message || "未知错误"}`
    : marketOnly
      ? `行情已更新至 ${data.meta?.marketTradeDate || "最新交易日"}；股吧情绪仍为 ${data.meta?.sentimentTradeDate || data.tradeDate || "上一交易日"}`
      : usingSeed ? `当前展示种子快照（${data.tradeDate || "未知日期"}），点“刷新数据”抓取最新数据` : "";
  elements.dataSource.className = `data-chip ${isMock ? "mock" : "live"}`;
  renderGauge(data);
  renderSignal(data);
  renderMetrics(data);
  renderStrategy(data);
  renderChart(data.trend || [], range);
  renderKlineChart(data.market?.kline || [], klineRange, data.market?.indexPrice);
  renderTopics(data);
  renderFeed(data);
  elements.narrative.textContent = data.narrative || "—";
  elements.disclaimer.textContent = data.disclaimer || "本页面仅作市场情绪研究，不构成投资建议。";
  elements.generatedTime.textContent = formatDateTime(data.generatedAt);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function formatHours(value) {
  const hours = Number(value);
  if (!Number.isFinite(hours)) return "未知时间";
  if (hours < 1) return "不到 1 小时";
  if (hours < 48) return `${hours.toFixed(1)} 小时`;
  return `${(hours / 24).toFixed(1)} 天`;
}

function setDataAlert(message = "") {
  if (!elements.dataAlert) return;
  elements.dataAlert.hidden = !message;
  if (message) elements.dataAlertText.textContent = message;
}

async function describeDataProblem(apiError) {
  if (apiError) {
    return `情绪接口请求失败：${apiError.message || "未知错误"}。接口地址：${SENTIMENT_API_BASE}`;
  }
  try {
    const diagnostics = await requestJsonWithTimeout(DIAGNOSTICS_API, {}, 6000);
    const latest = diagnostics.latest || {};
    const seed = diagnostics.seed || {};
    const refreshState = diagnostics.refresh || {};
    if (latest.exists && latest.error) {
      return `本地快照读取失败：${latest.error}。请点“立即采集”重新生成快照。`;
    }
    if (latest.exists && latest.stale) {
      return `本地快照已过期（${formatHours(latest.ageHours)}前更新），请点“立即采集”抓取最新数据。`;
    }
    if (!latest.exists) {
      if (seed.exists && seed.stale) {
        return `本地种子快照已过期（${formatHours(seed.ageHours)}前更新），请点“立即采集”抓取最新数据。`;
      }
      if (seed.exists) {
        return `本地种子快照可用（${seed.tradeDate || "未知日期"}），但情绪接口返回了演示数据，请点“立即采集”重试。`;
      }
      const reason = refreshState.ok === false
        ? `最近一次采集失败：${refreshState.error || "未知原因"}`
        : "服务启动后还没有完成过采集";
      return `本地还没有真实快照，${reason}。点“立即采集”会抓取东方财富股吧数据，通常需要 30-60 秒。`;
    }
    return `当前使用 ${latest.mode || "未知模式"} 快照（${latest.tradeDate || "未知日期"}，${latest.posts ?? "?"} 条帖子，${formatHours(latest.ageHours)}前更新）。如果仍显示演示数据，请点“立即采集”。`;
  } catch (error) {
    if (/HTTP 404/.test(String(error?.message || ""))) {
      return "诊断接口 404：本地 server 未启动或版本过旧，请重启 npm start 后再试。";
    }
    return `情绪接口已连通但返回演示数据；诊断接口读取失败：${error.message || "未知错误"}`;
  }
}

async function requestJsonWithTimeout(url, options = {}, timeout = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      ...options,
      cache: "no-store",
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function friendlyApiError(error) {
  const message = String(error?.message || "");
  if (/HTTP 404/.test(message)) {
    return `接口 404：本地 server 未连接（${API_ORIGIN}），请先运行 npm start`;
  }
  if (window.NOT_A_LEEK_LOCAL_API && /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(message)) {
    return `本地接口未连接（${API_ORIGIN}），请先在 server 目录运行 npm start`;
  }
  return message || "请稍后重试";
}

function isEastmoneyEmptyMessage(message) {
  return /returned no posts|no posts|empty|repeated failures|request aborted/i.test(String(message || ""));
}

async function describeCurrentSnapshot() {
  try {
    const diagnostics = await requestJsonWithTimeout(DIAGNOSTICS_API, {}, 6000);
    const latest = diagnostics.latest || {};
    if (latest.exists) {
      return `，看板仍展示 ${latest.tradeDate || "未知日期"} 的快照（${formatHours(latest.ageHours)}前更新）`;
    }
  } catch {}
  if (currentData?.tradeDate) {
    return `，看板仍展示 ${currentData.tradeDate} 的快照`;
  }
  return "，看板仍展示上一次的快照";
}

async function describeRefreshFailure(error, reason) {
  const raw = String(error?.message || "");
  if (/HTTP 404/.test(raw)) {
    return "采集失败：接口 404，请先启动本地 server，再点“立即采集”。";
  }
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(raw) && window.NOT_A_LEEK_LOCAL_API) {
    return `采集失败：本地接口未连接（${API_ORIGIN}），请先在 server 目录运行 npm start。`;
  }
  const snapshotLabel = await describeCurrentSnapshot();
  if (isEastmoneyEmptyMessage(raw) || isEastmoneyEmptyMessage(reason)) {
    return `采集失败：东方财富本次没有返回帖子（可能限流或页面为空），没有写入新数据${snapshotLabel}。网络恢复后直接点“立即采集”即可；按钮与 npm run refresh:seed 是同一套采集逻辑。`;
  }
  return `采集失败：${reason}，没有写入新数据${snapshotLabel}。请检查网络后重试；按钮与 npm run refresh:seed 是同一套采集逻辑。`;
}

async function triggerDataRefresh() {
  const button = elements.refreshButton;
  if (button.classList.contains("busy")) return;
  button.classList.add("busy");
  button.textContent = "更新中…";
  elements.dataSource.textContent = "正在采集东方财富…";
  const startedAt = Date.now();
  try {
    const result = await requestJsonWithTimeout(REFRESH_API, { method: "POST" }, 8000);
    if (!result.accepted && result.reason === "crawl_running") {
      showToast("已有采集任务在运行，正在等待最新数据");
      await sleep(3500);
      await refresh(false);
      return;
    }
    if (!result.accepted && result.reason !== "already_running") {
      throw new Error("更新任务没有启动");
    }

    let status = result.status || {};
    while (status.running) {
      const seconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      button.textContent = `更新中 ${seconds}s`;
      if (Date.now() - startedAt > 180000) throw new Error("更新超时，请稍后重试");
      await sleep(1500);
      status = await requestJsonWithTimeout(`${REFRESH_API}/status`, {}, 6000);
    }
    if (status.ok === false) throw new Error(status.error || "采集失败");

    const loaded = await refresh(false);
    if (!loaded) throw new Error("采集完成，但看板数据读取失败");
    const summary = status.summary || {};
    const score = Number(summary.sentimentScore);
    if (summary.marketOnly) {
      setDataAlert(`行情已更新至 ${summary.marketTradeDate || "最新交易日"}，但股吧情绪仍为 ${summary.sentimentTradeDate || "上一交易日"}（本次帖子采集失败）。`);
      showToast(`行情已更新 · 情绪仍为 ${summary.sentimentTradeDate || "上一交易日"}`);
    } else if (summary.partial) {
      const covered = summary.coveredStocks ?? summary.stocks ?? "?";
      const requested = summary.requestedStocks ?? "?";
      setDataAlert(`本次只采集到 ${covered}/${requested} 只股票，已保留部分数据。稍后可再点“立即采集”补齐。`);
      showToast(`部分数据已更新 · ${covered}/${requested} 只股票`);
    } else {
      showToast(Number.isFinite(score) ? `数据已更新 · 情绪 ${score.toFixed(1)}` : "数据已更新");
    }
  } catch (error) {
    const reason = friendlyApiError(error);
    elements.dataSource.textContent = "采集失败";
    setDataAlert(await describeRefreshFailure(error, reason));
    showToast(`更新失败：${reason}`);
  } finally {
    button.textContent = "刷新数据";
    button.classList.remove("busy");
  }
}

async function refresh(manual = false) {
  elements.refreshButton.classList.add("busy");
  elements.dataSource.textContent = "正在读取…";
  try {
    const { data, source, error } = await adapter.load(range);
    render(data, source, error);
    quantTrend.load(quantTarget(data), { silent: true });
    if (window.NOT_A_LEEK_LOCAL_API_BLOCKED) {
      setDataAlert("当前页面是 HTTPS，浏览器会拦截本地 HTTP 接口。请用 http://127.0.0.1:8000/not-a-leek/ 打开本地页面，并先启动 server。");
    } else if (data.mode === "mock") {
      setDataAlert(await describeDataProblem(error));
    } else if (data.meta?.marketOnly) {
      setDataAlert(`行情已更新至 ${data.meta?.marketTradeDate || "最新交易日"}，但股吧情绪仍为 ${data.meta?.sentimentTradeDate || data.tradeDate || "上一交易日"}（本次帖子采集失败）。`);
    } else if (data.meta?.snapshotFile === "seed.json") {
      setDataAlert(`当前展示种子快照（${data.tradeDate || "未知日期"}），点“立即采集”抓取最新数据。`);
    } else {
      setDataAlert("");
    }
    if (manual) {
      showToast(error
        ? `接口未连接，已加载本地演示数据（${error.message || "未知错误"}）`
        : source === "api" ? "情绪数据已刷新" : "已加载本地演示数据");
    }
    return true;
  } catch (error) {
    elements.dataSource.textContent = "读取失败";
    elements.trendChart.innerHTML = '<div class="chart-loading">数据读取失败，请稍后刷新</div>';
    elements.klineChart.innerHTML = '<div class="chart-loading">数据读取失败，请稍后刷新</div>';
    showToast(`情绪数据读取失败：${error.message || "未知错误"}`);
    return false;
  } finally {
    elements.refreshButton.classList.remove("busy");
  }
}

elements.trendTabs.addEventListener("click", event => {
  const button = event.target.closest("button[data-range]");
  if (!button) return;
  const nextRange = Number(button.dataset.range) || 30;
  if (nextRange === range) return;
  range = nextRange;
  elements.trendTabs.querySelectorAll("button").forEach(item => item.classList.toggle("active", item === button));
  if (currentData) renderChart(currentData.trend || [], range);
});

elements.klineTabs.addEventListener("click", event => {
  const button = event.target.closest("button[data-kline-range]");
  if (!button) return;
  const nextRange = Number(button.dataset.klineRange) || 60;
  if (nextRange === klineRange) return;
  klineRange = nextRange;
  elements.klineTabs.querySelectorAll("button").forEach(item => item.classList.toggle("active", item === button));
  if (currentData) renderKlineChart(currentData.market?.kline || [], klineRange, currentData.market?.indexPrice);
});

elements.stockTabs.addEventListener("click", event => {
  const button = event.target.closest("button[data-stock-range]");
  if (!button) return;
  const nextRange = Number(button.dataset.stockRange) || 60;
  if (nextRange === stockRange) return;
  stockRange = nextRange;
  elements.stockTabs.querySelectorAll("button").forEach(item => item.classList.toggle("active", item === button));
  if (activeStockKline.length) renderStockChart(activeStockKline, stockRange);
});

elements.stockSearchForm.addEventListener("submit", event => {
  event.preventDefault();
  clearTimeout(stockSearchTimer);
  performStockSearch(elements.stockSearchInput.value, { selectFirst: true });
});

elements.stockSearchInput.addEventListener("input", () => {
  clearTimeout(stockSearchTimer);
  const query = elements.stockSearchInput.value.trim();
  if (!query) {
    hideStockSearchResults();
    setStockStatus("搜索任意 A 股，查看具体走势并收藏到自选。");
    return;
  }
  stockSearchTimer = setTimeout(() => performStockSearch(query), 280);
});

elements.stockSearchInput.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    hideStockSearchResults();
    return;
  }
  if (event.key === "ArrowDown") {
    const first = elements.stockSearchResults.querySelector?.("button");
    if (first) {
      event.preventDefault();
      first.focus();
    }
  }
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
    const secid = removeButton.dataset.favRemove;
    stockFavorites = stockFavorites.filter(stock => stock.secid !== secid);
    saveStockFavorites();
    renderStockFavorites();
    updateStockFavoriteButton();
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

elements.stockFavoriteToggle.addEventListener("click", toggleActiveStockFavorite);

document.addEventListener?.("click", event => {
  if (!elements.stockSearchForm.contains?.(event.target)) hideStockSearchResults();
});

elements.feedList.addEventListener("click", event => {
  const card = event.target.closest("[data-feed-index]");
  if (!card) return;
  openFeedDetail(Number(card.dataset.feedIndex));
});

elements.feedList.addEventListener("keydown", event => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest("[data-feed-index]");
  if (!card) return;
  event.preventDefault();
  openFeedDetail(Number(card.dataset.feedIndex));
});

elements.feedModalClose.addEventListener("click", closeFeedDetail);
elements.feedModal.addEventListener("click", event => {
  if (event.target === elements.feedModal) closeFeedDetail();
});
document.addEventListener?.("keydown", event => {
  if (event.key === "Escape") {
    closeFeedDetail();
    hideStockSearchResults();
  }
});

stockFavorites = loadStockFavorites();
renderStockFavorites();
elements.stockJumpButton.addEventListener("click", () => {
  elements.stockCard.scrollIntoView?.({ behavior: "smooth", block: "start" });
  setTimeout(() => elements.stockSearchInput.focus?.(), 350);
});
elements.stockQuick.addEventListener("click", event => {
  const button = event.target.closest("[data-stock-query]");
  if (!button) return;
  const query = button.dataset.stockQuery;
  elements.stockSearchInput.value = query;
  performStockSearch(query, { selectFirst: true });
});
elements.refreshButton.addEventListener("click", triggerDataRefresh);
elements.dataAlertAction?.addEventListener("click", triggerDataRefresh);
refresh(false);

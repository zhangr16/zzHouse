import { createSentimentAdapter } from "./sentiment-data.js?v=20261210a";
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
    if (event.loading) {
      latestQuantTrend = { loading: true };
      resetTomorrowForecast("计算中");
    } else if (event.error) {
      latestQuantTrend = { error: event.error };
      resetTomorrowForecast("暂不可用");
    } else if (event.data) {
      latestQuantTrend = { data: event.data };
      renderTomorrowForecast(event.data);
    }
    renderDecision(currentData);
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
const POSITION_SETTINGS_KEY = "not-a-leek-position-settings-v1";
const ALERT_SETTINGS_KEY = "not-a-leek-alert-settings-v1";
const ALERT_HISTORY_KEY = "not-a-leek-alert-history-v1";
const DEFAULT_ALERT_SETTINGS = Object.freeze({
  enabled: false,
  browser: false,
  sentimentHigh: 75,
  sentimentLow: 25,
  crowdingHigh: 80,
  indexDrop: 1.5,
  refreshMinutes: 10
});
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
let positionSettings = loadPositionSettings();
let alertSettings = loadAlertSettings();
let alertHistory = loadAlertHistory();
let lastAlertCheckAt = null;
let alertRefreshTimer = 0;
let toastTimer = 0;
let latestQuantTrend = null;

const elements = {
  dataSource: document.getElementById("data-source"),
  dataAlert: document.getElementById("data-alert"),
  dataAlertText: document.getElementById("data-alert-text"),
  dataAlertAction: document.getElementById("data-alert-action"),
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
  decisionPosition: document.getElementById("decision-position"),
  decisionPositionNote: document.getElementById("decision-position-note"),
  decisionQuality: document.getElementById("decision-quality"),
  decisionQualityNote: document.getElementById("decision-quality-note"),
  decisionReasons: document.getElementById("decision-reasons"),
  decisionNext: document.getElementById("decision-next"),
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
  positionForm: document.getElementById("position-form"),
  positionCurrent: document.getElementById("position-current"),
  positionCapital: document.getElementById("position-capital"),
  positionReset: document.getElementById("position-reset"),
  positionEmpty: document.getElementById("position-empty"),
  positionPlan: document.getElementById("position-plan"),
  positionCurrentValue: document.getElementById("position-current-value"),
  positionTargetValue: document.getElementById("position-target-value"),
  positionGapValue: document.getElementById("position-gap-value"),
  positionActionValue: document.getElementById("position-action-value"),
  positionNote: document.getElementById("position-note"),
  positionBatches: document.getElementById("position-batches"),
  alertStatus: document.getElementById("alert-status"),
  alertForm: document.getElementById("alert-form"),
  alertSentimentHigh: document.getElementById("alert-sentiment-high"),
  alertSentimentLow: document.getElementById("alert-sentiment-low"),
  alertCrowdingHigh: document.getElementById("alert-crowding-high"),
  alertIndexDrop: document.getElementById("alert-index-drop"),
  alertRefreshMinutes: document.getElementById("alert-refresh-minutes"),
  alertEnabled: document.getElementById("alert-enabled"),
  alertBrowser: document.getElementById("alert-browser"),
  alertTest: document.getElementById("alert-test"),
  alertRulesPreview: document.getElementById("alert-rules-preview"),
  alertHistory: document.getElementById("alert-history"),
  alertClear: document.getElementById("alert-clear"),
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
  qualityCard: document.getElementById("quality-card"),
  qualityGrade: document.getElementById("quality-grade"),
  qualityScore: document.getElementById("quality-score"),
  qualityCoverage: document.getElementById("quality-coverage"),
  qualityCoverageNote: document.getElementById("quality-coverage-note"),
  qualityPosts: document.getElementById("quality-posts"),
  qualityPostsNote: document.getElementById("quality-posts-note"),
  qualityAuthors: document.getElementById("quality-authors"),
  qualityDateNote: document.getElementById("quality-date-note"),
  qualityNote: document.getElementById("quality-note"),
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

function revealDetails(element) {
  const details = element?.closest?.("details");
  if (details) details.open = true;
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
  const hasCrowding = summary.crowding !== null && summary.crowding !== undefined && Number.isFinite(Number(summary.crowding));
  const crowding = hasCrowding ? Math.max(0, Math.min(100, Number(summary.crowding))) : null;
  elements.crowdingValue.textContent = crowding === null ? "样本不足" : `${Math.round(crowding)} / 100`;
  elements.crowdingBar.style.width = `${crowding ?? 0}%`;
  const hasBreadth = market.breadth !== null && market.breadth !== undefined && Number.isFinite(Number(market.breadth));
  const breadth = hasBreadth ? Number(market.breadth) : null;
  elements.marketBreadth.textContent = breadth === null ? "样本不足" : `${breadth.toFixed(1)}%`;
  elements.advanceCount.textContent = Number.isFinite(Number(market.advance)) ? numberFormat.format(Number(market.advance)) : "—";
  elements.declineCount.textContent = Number.isFinite(Number(market.decline)) ? numberFormat.format(Number(market.decline)) : "—";
  const changeText = Number.isFinite(Number(market.indexChange)) ? signedPercent(Number(market.indexChange)) : "涨跌数据不可用";
  elements.marketIndexNote.textContent = `${market.indexName || "指数"} ${changeText} · 成交额 ${market.turnover || "—"}`;
}

function renderQuality(data) {
  const quality = data.meta?.quality;
  if (!quality) {
    elements.qualityGrade.textContent = "未评估";
    elements.qualityGrade.className = "quality-grade unknown";
    elements.qualityScore.textContent = "—";
    elements.qualityCoverage.textContent = "—";
    elements.qualityCoverageNote.textContent = "当前快照没有质量元数据";
    elements.qualityPosts.textContent = "—";
    elements.qualityPostsNote.textContent = "—";
    elements.qualityAuthors.textContent = "—";
    elements.qualityDateNote.textContent = `情绪 ${data.tradeDate || "—"}`;
    elements.qualityNote.textContent = data.mode === "mock" ? "演示数据不参与质量评估。" : "当前快照未附带质量评估，请重新采集。";
    elements.qualityCard.dataset.quality = "unknown";
    return;
  }

  const gradeLabels = { A: "A · 可信", B: "B · 良好", C: "C · 合格", D: "D · 偏低", E: "E · 不可用" };
  const coverage = Math.round((Number(quality.coverageRate) || 0) * 100);
  elements.qualityGrade.textContent = gradeLabels[quality.grade] || quality.grade || "未评估";
  elements.qualityGrade.className = `quality-grade ${quality.publishable ? "ok" : "low"}`;
  elements.qualityScore.textContent = `${Math.round(Number(quality.score) || 0)} / 100`;
  elements.qualityCoverage.textContent = `${quality.coveredStocks ?? 0} / ${quality.requestedStocks ?? 0}`;
  elements.qualityCoverageNote.textContent = `覆盖率 ${coverage}% · 至少 ${quality.gates?.minStocks ?? 20} 只`;
  elements.qualityPosts.textContent = numberFormat.format(Number(quality.postCount) || 0);
  elements.qualityPostsNote.textContent = `门槛 ${numberFormat.format(Number(quality.gates?.minPosts) || 0)} 条 · 重复率 ${Math.round(Number(quality.duplicateRate || 0) * 100)}%`;
  elements.qualityAuthors.textContent = numberFormat.format(Number(quality.uniqueAuthors) || 0);
  const sentimentDate = data.meta?.sentimentTradeDate || data.tradeDate || "—";
  const marketDate = data.meta?.marketTradeDate || data.market?.kline?.at?.(-1)?.date || "—";
  elements.qualityDateNote.textContent = `情绪 ${sentimentDate} · 行情 ${marketDate}`;
  const sourceText = Object.entries(data.meta?.sourceBreakdown || {})
    .map(([key, count]) => `${key === "sina-guba" ? "新浪股吧" : key === "eastmoney-guba" ? "东方财富股吧" : key} ${numberFormat.format(Number(count) || 0)} 条`)
    .join(" · ");
  const reasonText = Array.isArray(quality.reasons) && quality.reasons.length
    ? `未通过发布门槛：${quality.reasons.join("；")}。`
    : "本次快照通过发布门槛，可用于情绪与反向信号计算。";
  const warnText = Array.isArray(quality.warnings) && quality.warnings.length
    ? ` 注意：${quality.warnings.join("；")}。`
    : "";
  elements.qualityNote.textContent = `${reasonText}${warnText}${sourceText ? ` 样本来源：${sourceText}。` : ""}`;
  elements.qualityCard.dataset.quality = quality.publishable ? "ok" : "low";
}

function numberValue(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function readStorage(key, fallback) {
  try {
    const raw = window.localStorage?.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage?.setItem(key, JSON.stringify(value));
  } catch {}
}

function normalizePercent(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? clamp(number, 0, 100) : null;
}

function normalizeCapital(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function loadPositionSettings() {
  const saved = readStorage(POSITION_SETTINGS_KEY, {});
  return {
    current: normalizePercent(saved?.current),
    capital: normalizeCapital(saved?.capital)
  };
}

function savePositionSettings() {
  writeStorage(POSITION_SETTINGS_KEY, positionSettings);
}

function normalizeAlertSettings(raw = {}) {
  const source = raw && typeof raw === "object" ? raw : {};
  const high = clamp(numberValue(source.sentimentHigh, DEFAULT_ALERT_SETTINGS.sentimentHigh), 50, 100);
  const low = clamp(numberValue(source.sentimentLow, DEFAULT_ALERT_SETTINGS.sentimentLow), 0, 50);
  return {
    enabled: Boolean(source.enabled),
    browser: Boolean(source.browser),
    sentimentHigh: high,
    sentimentLow: Math.min(low, Math.max(0, high - 5)),
    crowdingHigh: clamp(numberValue(source.crowdingHigh, DEFAULT_ALERT_SETTINGS.crowdingHigh), 50, 100),
    indexDrop: clamp(numberValue(source.indexDrop, DEFAULT_ALERT_SETTINGS.indexDrop), 0.2, 20),
    refreshMinutes: clamp(Math.round(numberValue(source.refreshMinutes, DEFAULT_ALERT_SETTINGS.refreshMinutes)), 0, 60)
  };
}

function loadAlertSettings() {
  return normalizeAlertSettings(readStorage(ALERT_SETTINGS_KEY, {}));
}

function saveAlertSettings() {
  writeStorage(ALERT_SETTINGS_KEY, alertSettings);
}

function loadAlertHistory() {
  const saved = readStorage(ALERT_HISTORY_KEY, []);
  return (Array.isArray(saved) ? saved : [])
    .filter(item => item && item.id && item.triggeredAt)
    .slice(0, 50);
}

function saveAlertHistory() {
  writeStorage(ALERT_HISTORY_KEY, alertHistory.slice(0, 50));
}

function formatMoney(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return "—";
  return `¥${numberFormat.format(Math.round(number))}`;
}

function buildPositionPlan(data, currentPct, capital) {
  const strategy = data?.strategy || fallbackStrategy(data);
  const targetPct = clamp(
    numberValue(strategy.targetPositionPct, numberValue(strategy.targetPosition, 0.5) * 100),
    0,
    100
  );
  const execution = strategy.executionPlan;
  const serverCurrentPct = Number(execution?.currentPosition) * 100;
  if (execution && Number.isFinite(serverCurrentPct) && Math.abs(serverCurrentPct - currentPct) < 0.01) {
    return execution;
  }

  const gapPct = targetPct - currentPct;
  if (Math.abs(gapPct) < 2.5) {
    return {
      currentPosition: currentPct / 100,
      gap: gapPct / 100,
      side: "hold",
      actionLabel: "维持仓位",
      totalAdjustment: 0,
      plannedAdjustment: 0,
      planTargetPosition: targetPct / 100,
      batches: [],
      note: "当前仓位与参考仓位接近，暂不需要调仓。"
    };
  }

  const side = gapPct > 0 ? "buy" : "sell";
  const observationMode = Boolean(strategy.observationMode);
  const plannedGapPct = observationMode ? Math.min(Math.abs(gapPct), 20) : Math.abs(gapPct);
  const batchSizePct = clamp(numberValue(strategy.batchSizePct, 15), 5, 20);
  const count = Math.min(5, Math.max(1, Math.ceil(plannedGapPct / batchSizePct)));
  const stepPct = plannedGapPct / count;
  const planTargetPct = clamp(currentPct + (side === "buy" ? plannedGapPct : -plannedGapPct), 0, 100);
  const batches = [];
  let positionPct = currentPct;
  for (let index = 0; index < count; index += 1) {
    const nextPct = index === count - 1
      ? planTargetPct
      : clamp(positionPct + (side === "buy" ? stepPct : -stepPct), 0, 100);
    const sizePct = Math.abs(nextPct - positionPct);
    batches.push({
      index: index + 1,
      side,
      size: sizePct / 100,
      positionAfter: nextPct / 100,
      amount: capital ? capital * sizePct / 100 : null
    });
    positionPct = nextPct;
  }

  return {
    currentPosition: currentPct / 100,
    gap: gapPct / 100,
    side,
    actionLabel: observationMode
      ? `观察 · 分批${side === "buy" ? "加仓" : "减仓"}`
      : `分批${side === "buy" ? "加仓" : "减仓"}`,
    totalAdjustment: Math.abs(gapPct) / 100,
    plannedAdjustment: plannedGapPct / 100,
    planTargetPosition: planTargetPct / 100,
    batches,
    note: observationMode
      ? `历史样本不足，先只演练调整 ${Math.round(plannedGapPct)} 个百分点，其余等待样本积累。`
      : side === "buy"
        ? "按参考仓位分批加仓，单批不超过 20 个百分点；加仓后复核情绪与止跌确认。"
        : "按参考仓位分批减仓，单批不超过 20 个百分点；减仓后复核拥挤度与趋势。"
  };
}

function renderPositionPlan(data = currentData) {
  if (!elements.positionPlan || !elements.positionEmpty) return;
  const currentPct = normalizePercent(positionSettings.current);
  if (currentPct === null) {
    if (elements.strategyUrgency) elements.strategyUrgency.textContent = "不涉及个人实际仓位";
    elements.positionPlan.hidden = true;
    elements.positionEmpty.hidden = false;
    elements.positionEmpty.innerHTML = `
      <strong>尚未输入当前仓位</strong>
      <span>输入后即可看到与参考仓位的差额、分批方向和每批金额。</span>
    `;
    return;
  }
  if (!data) {
    elements.positionPlan.hidden = true;
    elements.positionEmpty.hidden = false;
    elements.positionEmpty.innerHTML = `
      <strong>正在读取情绪数据</strong>
      <span>数据到达后会自动生成调仓计划。</span>
    `;
    return;
  }

  const capital = normalizeCapital(positionSettings.capital);
  const plan = buildPositionPlan(data, currentPct, capital);
  const strategy = data.strategy || fallbackStrategy(data);
  const targetPct = clamp(
    numberValue(strategy.targetPositionPct, numberValue(strategy.targetPosition, 0.5) * 100),
    0,
    100
  );
  const gapPct = numberValue(plan.gap, 0) * 100;
  const actionTone = ["buy", "sell", "hold"].includes(plan.side) ? plan.side : "hold";

  if (elements.strategyUrgency) elements.strategyUrgency.textContent = "按本机仓位计算，不上传";
  elements.positionEmpty.hidden = true;
  elements.positionPlan.hidden = false;
  elements.positionCurrentValue.textContent = `${currentPct.toFixed(0)}%`;
  elements.positionTargetValue.textContent = `${targetPct.toFixed(0)}%`;
  elements.positionGapValue.textContent = `${gapPct > 0 ? "+" : ""}${gapPct.toFixed(0)}%`;
  elements.positionGapValue.className = actionTone;
  elements.positionActionValue.textContent = plan.actionLabel || "—";
  elements.positionActionValue.className = actionTone;
  elements.positionNote.textContent = plan.note || "—";

  const batches = Array.isArray(plan.batches) ? plan.batches : [];
  if (!batches.length) {
    elements.positionBatches.innerHTML = `
      <div class="position-batch-empty">当前仓位与参考仓位接近，暂不需要分批操作。</div>
    `;
    return;
  }
  elements.positionBatches.innerHTML = batches.map(batch => {
    const side = batch.side || actionTone;
    const amount = batch.amount ?? (capital ? capital * numberValue(batch.size, 0) : null);
    return `
      <div class="position-batch ${side}">
        <span>第 ${batch.index || "—"} 批</span>
        <strong>${side === "buy" ? "加仓" : "减仓"} ${Math.abs(numberValue(batch.size, 0) * 100).toFixed(0)}%</strong>
        <small>${amount ? `${formatMoney(amount)} · ` : ""}调后 ${Math.round(numberValue(batch.positionAfter, 0) * 100)}%</small>
      </div>
    `;
  }).join("");
}

function applyPositionInputs() {
  if (elements.positionCurrent) {
    elements.positionCurrent.value = positionSettings.current === null ? "" : String(Math.round(positionSettings.current));
  }
  if (elements.positionCapital) {
    elements.positionCapital.value = positionSettings.capital === null ? "" : String(positionSettings.capital);
  }
}

function buildAlertCandidates(data) {
  if (!data || data.mode === "mock" || !data.summary) return [];
  const score = clamp(numberValue(data.summary.sentimentScore, 50), 0, 100);
  const crowding = clamp(numberValue(data.summary.crowding, 0), 0, 100);
  const indexChange = numberValue(data.market?.indexChange, 0);
  const tradeDate = data.tradeDate || data.meta?.marketTradeDate || new Date().toISOString().slice(0, 10);
  const sampleText = data.meta?.historyDays
    ? `历史样本 ${data.meta.historyDays} 天`
    : "历史样本不足";
  const candidates = [];

  if (score >= alertSettings.sentimentHigh) {
    candidates.push({
      id: `${tradeDate}:sentiment-high`,
      level: "risk",
      title: `情绪进入高位 · ${score.toFixed(1)} 分`,
      body: `东方财富股吧情绪达到 ${score.toFixed(1)}，高于阈值 ${alertSettings.sentimentHigh}；${sampleText}。`
    });
  }
  if (score <= alertSettings.sentimentLow) {
    candidates.push({
      id: `${tradeDate}:sentiment-low`,
      level: "safe",
      title: `情绪进入低位 · ${score.toFixed(1)} 分`,
      body: `东方财富股吧情绪降至 ${score.toFixed(1)}，低于阈值 ${alertSettings.sentimentLow}；${sampleText}。`
    });
  }
  if (crowding >= alertSettings.crowdingHigh) {
    candidates.push({
      id: `${tradeDate}:crowding-high`,
      level: "risk",
      title: `交易拥挤度升高 · ${Math.round(crowding)} 分`,
      body: `市场拥挤度达到 ${Math.round(crowding)}，高于阈值 ${alertSettings.crowdingHigh}，注意追高风险。`
    });
  }
  if (indexChange <= -alertSettings.indexDrop) {
    candidates.push({
      id: `${tradeDate}:index-drop`,
      level: "risk",
      title: `大盘快速下跌 · ${signedPercent(indexChange, 2)}`,
      body: `${data.market?.indexName || "上证指数"} 当日跌幅 ${signedPercent(indexChange, 2)}，超过阈值 -${alertSettings.indexDrop.toFixed(1)}%。`
    });
  }
  return candidates;
}

function isAlertRecorded(candidate) {
  return alertHistory.some(item => item.id === candidate.id);
}

function renderAlertForm() {
  if (!elements.alertForm) return;
  elements.alertSentimentHigh.value = alertSettings.sentimentHigh;
  elements.alertSentimentLow.value = alertSettings.sentimentLow;
  elements.alertCrowdingHigh.value = alertSettings.crowdingHigh;
  elements.alertIndexDrop.value = alertSettings.indexDrop;
  elements.alertRefreshMinutes.value = alertSettings.refreshMinutes;
  elements.alertEnabled.checked = alertSettings.enabled;
  elements.alertBrowser.checked = alertSettings.browser;
  const supported = "Notification" in window;
  elements.alertBrowser.disabled = !supported;
  elements.alertBrowser.title = supported ? "" : "当前浏览器不支持系统通知";
}

function renderAlertRulesPreview() {
  if (!elements.alertRulesPreview) return;
  elements.alertRulesPreview.innerHTML = `
    <span class="alert-rule-chip">情绪 ≥ ${alertSettings.sentimentHigh}</span>
    <span class="alert-rule-chip">情绪 ≤ ${alertSettings.sentimentLow}</span>
    <span class="alert-rule-chip">拥挤度 ≥ ${alertSettings.crowdingHigh}</span>
    <span class="alert-rule-chip">上证 ≤ -${alertSettings.indexDrop.toFixed(1)}%</span>
    <span class="alert-rule-chip muted">${alertSettings.refreshMinutes > 0 ? `每 ${alertSettings.refreshMinutes} 分钟检查` : "仅手动刷新时检查"}</span>
  `;
}

function renderAlertStatus(data = currentData) {
  if (!elements.alertStatus) return;
  if (!alertSettings.enabled) {
    elements.alertStatus.className = "alert-status";
    elements.alertStatus.textContent = "未开启";
    elements.alertStatus.title = "保存规则并勾选“启用监控”后开始检查";
    return;
  }
  if (!data || data.mode === "mock") {
    elements.alertStatus.className = "alert-status";
    elements.alertStatus.textContent = data ? "等待真实数据" : "等待数据";
    elements.alertStatus.title = "演示数据不会触发预警，连接本地服务并刷新后开始检查";
    return;
  }
  const pending = buildAlertCandidates(data).filter(candidate => !isAlertRecorded(candidate));
  elements.alertStatus.className = `alert-status live${pending.length ? " warning" : ""}`;
  elements.alertStatus.textContent = pending.length ? `待确认 · ${pending.length} 条` : "监控中";
  elements.alertStatus.title = lastAlertCheckAt
    ? `上次检查：${formatDateTime(lastAlertCheckAt.toISOString())}`
    : "页面打开时会自动检查";
}

function renderAlertHistory() {
  if (!elements.alertHistory) return;
  if (!alertHistory.length) {
    elements.alertHistory.innerHTML = `
      <div class="alert-empty">
        <strong>暂无预警记录</strong>
        <span>启用监控后，命中规则会记录在这里，同一交易日同一规则只提醒一次。</span>
      </div>
    `;
    return;
  }
  elements.alertHistory.innerHTML = alertHistory.slice(0, 12).map(item => `
    <article class="alert-item ${item.level === "safe" ? "safe" : "risk"}">
      <div>
        <strong>${escapeHtml(item.title)}</strong>
        <p>${escapeHtml(item.body)}</p>
      </div>
      <time>${escapeHtml(formatDateTime(item.triggeredAt))}</time>
    </article>
  `).join("");
}

function sendBrowserNotification(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return false;
  try {
    new Notification(title, { body, tag: "not-a-leek-alert" });
    return true;
  } catch {
    return false;
  }
}

async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    showToast("当前浏览器不支持系统通知，仍会保留页面内预警记录");
    return false;
  }
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") {
    showToast("浏览器通知已被拒绝，可在浏览器站点设置中重新允许");
    return false;
  }
  try {
    const permission = await Notification.requestPermission();
    return permission === "granted";
  } catch {
    return false;
  }
}

function evaluateAlerts(data = currentData) {
  lastAlertCheckAt = new Date();
  if (!alertSettings.enabled || !data) {
    renderAlertStatus(data);
    return;
  }
  if (data.mode === "mock") {
    renderAlertStatus(data);
    return;
  }
  const candidates = buildAlertCandidates(data).filter(candidate => !isAlertRecorded(candidate));
  if (!candidates.length) {
    renderAlertStatus(data);
    return;
  }
  const triggeredAt = new Date().toISOString();
  const newItems = candidates.map(candidate => ({ ...candidate, triggeredAt }));
  alertHistory = [...newItems, ...alertHistory].slice(0, 50);
  saveAlertHistory();
  renderAlertHistory();
  renderAlertStatus(data);
  showToast(`预警：${newItems[0].title}`);
  if (alertSettings.browser) {
    const title = newItems.length === 1 ? `韭菜预警 · ${newItems[0].title}` : `韭菜预警 · ${newItems.length} 条规则触发`;
    sendBrowserNotification(title, newItems.map(item => item.body).join("\n"));
  }
}

function scheduleAlertRefresh() {
  clearInterval(alertRefreshTimer);
  alertRefreshTimer = 0;
  if (!alertSettings.enabled || alertSettings.refreshMinutes <= 0) return;
  alertRefreshTimer = window.setInterval(() => {
    if (document.hidden) return;
    refresh(false, { auto: true });
  }, alertSettings.refreshMinutes * 60000);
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

function renderDecision(data) {
  if (!elements.decisionCard || !data) return;
  const summary = data.summary || {};
  const market = data.market || {};
  const strategy = data.strategy || fallbackStrategy(data);
  const signal = summary.signal || {};
  const quality = data.meta?.quality;
  const side = ["buy", "sell", "hold"].includes(strategy.side) ? strategy.side : "hold";
  const tone = side === "buy" ? "safe" : side === "sell" ? "risk" : "neutral";
  const score = Number(summary.sentimentScore);
  const targetPct = Number(strategy.targetPositionPct) || Math.round((Number(strategy.targetPosition) || 0) * 100);
  const historyDays = Math.max(0, numberValue(strategy.historyDays, numberValue(data.meta?.historyDays, 0)));
  const observationMode = Boolean(strategy.observationMode);
  const qualityScore = Number(quality?.score);
  const qualityGrade = quality?.grade || "未评估";
  const qualityLow = Boolean(quality && quality.publishable === false);
  const displayTone = qualityLow ? "neutral" : tone;
  const trend = latestQuantTrend?.data;
  const trendScore = Number(trend?.score);
  const trendLabel = trend?.label || "计算中";
  const trendConfidence = Number(trend?.confidence);
  const temperature = summary.temperature || signal.label || "等待信号";
  const action = strategy.mechanicalAction || strategy.actionLabel || signal.action || "保持观察";
  const displayAction = qualityLow
    ? "暂停操作"
    : observationMode
      ? side === "sell" ? "观察为主 · 暂缓减仓" : side === "buy" ? "观察为主 · 小仓试探" : "观察为主"
      : action;
  const crowding = Number(summary.crowding);
  const percentile = Number(summary.percentile);
  const indexChange = Number(market.indexChange);
  const breadth = Number(market.breadth);

  elements.decisionCard.dataset.tone = displayTone;
  elements.decisionAction.textContent = displayAction;
  elements.decisionBadge.className = `decision-badge ${displayTone}`;
  elements.decisionBadge.textContent = qualityLow ? "低置信" : observationMode ? "观察模式" : temperature;
  elements.decisionSummary.textContent = qualityLow
    ? "当前快照没有通过数据质量门槛，情绪、趋势和仓位信号暂不作为操作依据。"
    : strategy.summary || signal.description || "暂未形成明确结论，保持观察。";
  elements.decisionDate.textContent = formatTradeDate(data.tradeDate);

  elements.decisionSentiment.textContent = Number.isFinite(score) ? `${Math.round(score)} · ${temperature}` : "—";
  elements.decisionSentimentNote.textContent = Number.isFinite(percentile)
    ? `历史分位 ${percentile}%${Number.isFinite(crowding) ? ` · 拥挤度 ${Math.round(crowding)}` : ""}`
    : `历史样本 ${historyDays} 天，分位暂不可用`;

  if (trend) {
    elements.decisionTrend.textContent = Number.isFinite(trendScore) ? `${Math.round(trendScore)} · ${trendLabel}` : "—";
    elements.decisionTrendNote.textContent = Number.isFinite(trendConfidence)
      ? `趋势置信度 ${Math.round(trendConfidence * 100)}%`
      : "趋势评分仅供参考";
  } else if (latestQuantTrend?.error) {
    elements.decisionTrend.textContent = "暂不可用";
    elements.decisionTrendNote.textContent = "量化接口未返回趋势评分";
  } else {
    elements.decisionTrend.textContent = "计算中";
    elements.decisionTrendNote.textContent = "正在读取历史行情";
  }

  elements.decisionPosition.textContent = `${targetPct}%`;
  elements.decisionPositionNote.textContent = observationMode
    ? "样本不足，当前只作观察"
    : `现金参考 ${Math.max(0, 100 - targetPct)}% · ${historyDays} 天样本`;
  elements.decisionQuality.textContent = quality ? `${qualityGrade} · ${Math.round(qualityScore || 0)}` : "未评估";
  elements.decisionQualityNote.textContent = qualityLow
    ? (quality?.reasons?.[0] || "数据未通过发布门槛")
    : quality ? "已通过发布门槛" : "当前接口没有质量元数据";

  const reasonItems = [];
  if (Number.isFinite(score)) {
    const percentileText = Number.isFinite(percentile) ? `，历史分位 ${percentile}%` : "";
    const crowdingText = Number.isFinite(crowding) ? `，拥挤度 ${Math.round(crowding)}` : "";
    reasonItems.push(`情绪 ${Math.round(score)} 分（${temperature}）${percentileText}${crowdingText}`);
  }
  if (Number.isFinite(indexChange)) {
    const breadthText = Number.isFinite(breadth) ? `，上涨家数占比 ${breadth.toFixed(1)}%` : "";
    reasonItems.push(`${market.indexName || "上证指数"} ${signedPercent(indexChange)}${breadthText}`);
  }
  if (quality) reasonItems.push(`数据质量 ${qualityGrade} ${Math.round(qualityScore || 0)} 分，${qualityLow ? "暂不用于强信号" : "可用于当前判断"}`);
  elements.decisionReasons.innerHTML = reasonItems.slice(0, 3).map(item => `<span>${escapeHtml(item)}</span>`).join("");

  if (qualityLow) {
    elements.decisionNext.textContent = "下一步：先等待数据质量恢复，暂不执行情绪驱动的加减仓。";
  } else if (observationMode) {
    elements.decisionNext.textContent = side === "sell"
      ? "下一步：历史样本不足，暂不执行减仓动作；继续积累样本，并观察高拥挤是否持续。"
      : side === "buy"
        ? "下一步：历史样本不足，只允许小仓位试探，不把当前信号当成确定方向。"
        : "下一步：继续积累历史样本，暂不根据单一信号做方向性操作。";
  } else if (side === "buy") {
    elements.decisionNext.textContent = "下一步：按计划分批执行，单日大涨不追；下一轮重点看情绪是否继续降温和指数是否站稳 MA20。";
  } else if (side === "sell") {
    elements.decisionNext.textContent = "下一步：只处理部分浮盈，不一次性清仓；下一轮重点看情绪是否回落和成交额是否继续放大。";
  } else {
    elements.decisionNext.textContent = "下一步：维持原计划，等待情绪进入 70 以上或 30 以下的明确区间。";
  }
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
  const usingSinaGuba = Object.keys(data.meta?.sourceBreakdown || {}).some(key => key === "sina-guba");
  elements.dataSource.textContent = isMock
    ? (source === "api" ? "API · 演示数据" : apiError ? "演示数据 · 未连后端" : "本地演示数据")
    : marketOnly ? "东方财富数据 · 行情已更新"
      : usingSinaGuba ? "东方财富行情 · 新浪股吧"
        : usingSeed ? "东方财富数据 · 种子快照（本地）" : "东方财富数据 · 本地服务";
  elements.dataSource.title = apiError
    ? `接口请求失败：${apiError.message || "未知错误"}`
    : marketOnly
      ? `行情已更新至 ${data.meta?.marketTradeDate || "最新交易日"}；股吧情绪仍为 ${data.meta?.sentimentTradeDate || data.tradeDate || "上一交易日"}`
      : usingSeed ? `当前展示种子快照（${data.tradeDate || "未知日期"}），点“刷新数据”抓取最新数据` : "";
  elements.dataSource.className = `data-chip ${isMock ? "mock" : "live"}`;
  renderGauge(data);
  renderSignal(data);
  renderMetrics(data);
  renderQuality(data);
  renderStrategy(data);
  renderDecision(data);
  renderPositionPlan(data);
  evaluateAlerts(data);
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

function qualityAlertText(quality) {
  const reasons = Array.isArray(quality?.reasons) && quality.reasons.length
    ? quality.reasons.join("；")
    : "股票覆盖或有效样本不足";
  return `本次采集质量不足，未覆盖最新快照：${reasons}。历史有效快照保持不变，可稍后重试采集。`;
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
    if (summary.published === false || summary.quality?.publishable === false) {
      setDataAlert(qualityAlertText(summary.quality));
      showToast("本次数据质量不足，已保留上一份有效快照");
    } else if (summary.marketOnly) {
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

async function refresh(manual = false, options = {}) {
  elements.refreshButton.classList.add("busy");
  elements.dataSource.textContent = "正在读取…";
  try {
    const position = options.position === undefined ? positionSettings.current : options.position;
    const { data, source, error } = await adapter.load(range, { position });
    render(data, source, error);
    quantTrend.load(quantTarget(data), { silent: true });
    if (window.NOT_A_LEEK_LOCAL_API_BLOCKED) {
      setDataAlert("当前页面是 HTTPS，浏览器会拦截本地 HTTP 接口。请用 http://127.0.0.1:8000/not-a-leek/ 打开本地页面，并先启动 server。");
    } else if (data.mode === "mock") {
      setDataAlert(await describeDataProblem(error));
    } else if (data.meta?.quality?.publishable === false) {
      setDataAlert(qualityAlertText(data.meta.quality));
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
    revealDetails(elements.stockCard);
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
  revealDetails(elements.stockCard);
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

applyPositionInputs();
renderPositionPlan(null);
renderAlertForm();
renderAlertRulesPreview();
renderAlertHistory();
renderAlertStatus();
scheduleAlertRefresh();

elements.positionForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const rawPosition = elements.positionCurrent.value.trim();
  const current = rawPosition === "" ? null : normalizePercent(rawPosition);
  const capital = normalizeCapital(elements.positionCapital.value);
  positionSettings = { current, capital };
  savePositionSettings();
  applyPositionInputs();
  renderPositionPlan(currentData);
  if (current === null) {
    showToast("当前仓位已清空");
    return;
  }

  const submit = event.currentTarget.querySelector('button[type="submit"]');
  const originalLabel = submit?.textContent || "生成调仓计划";
  if (submit) {
    submit.disabled = true;
    submit.textContent = "计算中…";
  }
  try {
    const { data } = await adapter.load(range, { position: current });
    if (data.mode === "mock" && currentData && currentData.mode !== "mock") {
      renderPositionPlan(currentData);
      renderAlertStatus(currentData);
      showToast("策略接口未更新，已按当前快照生成本地调仓计划");
    } else {
      currentData = data;
      renderStrategy(data);
      renderPositionPlan(data);
      renderAlertStatus(data);
      showToast("调仓计划已更新");
    }
  } catch (error) {
    showToast(`调仓计划更新失败：${friendlyApiError(error)}`);
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = originalLabel;
    }
  }
});

elements.positionReset?.addEventListener("click", () => {
  positionSettings = { current: null, capital: null };
  savePositionSettings();
  applyPositionInputs();
  renderPositionPlan(currentData);
  showToast("本机仓位设置已清空");
});

elements.alertForm?.addEventListener("submit", async event => {
  event.preventDefault();
  alertSettings = normalizeAlertSettings({
    enabled: elements.alertEnabled.checked,
    browser: elements.alertBrowser.checked,
    sentimentHigh: elements.alertSentimentHigh.value,
    sentimentLow: elements.alertSentimentLow.value,
    crowdingHigh: elements.alertCrowdingHigh.value,
    indexDrop: elements.alertIndexDrop.value,
    refreshMinutes: elements.alertRefreshMinutes.value
  });
  if (alertSettings.browser) {
    const granted = await requestNotificationPermission();
    if (!granted) alertSettings.browser = false;
  }
  saveAlertSettings();
  renderAlertForm();
  renderAlertRulesPreview();
  scheduleAlertRefresh();
  showToast(alertSettings.enabled ? "预警规则已保存" : "预警监控已关闭");
  evaluateAlerts(currentData);
});

elements.alertTest?.addEventListener("click", async () => {
  const granted = await requestNotificationPermission();
  if (!granted) return;
  const sent = sendBrowserNotification(
    "我不是韭菜 · 测试通知",
    "浏览器通知已开启。页面打开时会按你设置的阈值检查情绪和行情。"
  );
  showToast(sent ? "测试通知已发送" : "通知发送失败，请检查浏览器设置");
});

elements.alertClear?.addEventListener("click", () => {
  alertHistory = [];
  saveAlertHistory();
  renderAlertHistory();
  renderAlertStatus(currentData);
  showToast("预警记录已清空");
});

document.addEventListener?.("visibilitychange", () => {
  if (!document.hidden && alertSettings.enabled) refresh(false, { auto: true });
});

refresh(false);

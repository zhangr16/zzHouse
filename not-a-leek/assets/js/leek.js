import { createSentimentAdapter } from "./sentiment-data.js";

const adapter = createSentimentAdapter();
const numberFormat = new Intl.NumberFormat("zh-CN");
const stanceLabels = { bullish: "看多", neutral: "中性", bearish: "看空" };
const sourceColors = ["#67d9ff", "#45e0a2", "#ffc85a", "#b38bff", "#ff6f86"];
let currentData = null;
let range = 30;
let klineRange = 60;
let toastTimer = 0;

const elements = {
  dataSource: document.getElementById("data-source"),
  refreshButton: document.getElementById("refresh-button"),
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
  klineChange: document.getElementById("kline-change"),
  klineAmplitude: document.getElementById("kline-amplitude"),
  klineAmount: document.getElementById("kline-amount"),
  sourceList: document.getElementById("source-list"),
  marketIndexName: document.getElementById("market-index-name"),
  indexChange: document.getElementById("index-change"),
  turnover: document.getElementById("turnover"),
  limitUp: document.getElementById("limit-up"),
  limitDown: document.getElementById("limit-down"),
  marketBarAdvance: document.getElementById("market-bar-advance"),
  marketNote: document.getElementById("market-note"),
  topicList: document.getElementById("topic-list"),
  feedNote: document.getElementById("feed-note"),
  feedList: document.getElementById("feed-list"),
  narrative: document.getElementById("narrative"),
  disclaimer: document.getElementById("disclaimer"),
  generatedTime: document.getElementById("generated-time"),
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

function percent(value, digits = 0) {
  return `${(Number(value || 0) * 100).toFixed(digits)}%`;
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

function compactNumber(value) {
  const number = Number(value || 0);
  if (number >= 100000000) return `${(number / 100000000).toFixed(1)}亿`;
  if (number >= 10000) return `${(number / 10000).toFixed(1)}万`;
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
        <span>${escapeHtml(item.label)} · ${escapeHtml(item.value)}</span>
        <small>阈值 ${escapeHtml(item.threshold)}</small>
      </span>
    </div>
  `).join("");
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

function renderKlineChart(kline, rangeValue) {
  const rows = (Array.isArray(kline) ? kline : [])
    .map(row => ({
      date: String(row.date || ""),
      open: Number(row.open),
      close: Number(row.close),
      high: Number(row.high),
      low: Number(row.low),
      amount: Number(row.amount) || 0,
      changePercent: Number(row.changePercent) || 0
    }))
    .filter(row => row.date && [row.open, row.close, row.high, row.low].every(Number.isFinite));

  if (!rows.length) {
    elements.klineChart.innerHTML = '<div class="chart-loading">暂无指数走势数据，请先运行一次东方财富采集</div>';
    elements.klineLast.textContent = "—";
    elements.klineChange.textContent = "—";
    elements.klineAmplitude.textContent = "—";
    elements.klineAmount.textContent = "—";
    return;
  }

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
    return `<g><line x1="${left}" y1="${y.toFixed(2)}" x2="${width - right}" y2="${y.toFixed(2)}" stroke="rgba(255,255,255,.055)" stroke-dasharray="3 6"/><text x="${width - right + 8}" y="${(y + 3).toFixed(2)}" fill="rgba(218,228,246,.34)" font-size="10">${Math.round(value)}</text></g>`;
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
      <title>${escapeHtml(row.date)} · 开 ${row.open.toFixed(2)} · 收 ${row.close.toFixed(2)} · 高 ${row.high.toFixed(2)} · 低 ${row.low.toFixed(2)} · 涨跌 ${signedPercent(row.changePercent)} · 成交额 ${formatAmount(row.amount)}</title>
      <line x1="${x.toFixed(2)}" y1="${yFor(row.high).toFixed(2)}" x2="${x.toFixed(2)}" y2="${yFor(row.low).toFixed(2)}" stroke="${color}" stroke-width="1.2"/>
      <rect x="${(x - bodyWidth / 2).toFixed(2)}" y="${bodyTop.toFixed(2)}" width="${bodyWidth.toFixed(2)}" height="${bodyHeight.toFixed(2)}" rx="${Math.min(2, bodyWidth / 2).toFixed(2)}" fill="${color}"/>
      <rect x="${(x - bodyWidth / 2).toFixed(2)}" y="${(volumeBottom - volumeBarHeight).toFixed(2)}" width="${bodyWidth.toFixed(2)}" height="${volumeBarHeight.toFixed(2)}" rx="1" fill="${color}" opacity="${up ? "0.3" : "0.24"}"/>
    </g>`;
  }).join("");

  const last = data[data.length - 1];
  const first = data[0];
  const lastColor = last.close >= last.open ? "#ff6f86" : "#45e0a2";
  const lastY = yFor(last.close);
  const rangeChange = first.close ? ((last.close - first.close) / first.close) * 100 : 0;
  const amplitude = rawMin ? ((rawMax - rawMin) / rawMin) * 100 : 0;

  elements.klineLast.textContent = last.close.toFixed(2);
  elements.klineLast.style.color = lastColor;
  elements.klineChange.textContent = signedPercent(rangeChange);
  elements.klineChange.style.color = rangeChange >= 0 ? "#ff6f86" : "#45e0a2";
  elements.klineAmplitude.textContent = `${amplitude.toFixed(2)}%`;
  elements.klineAmount.textContent = formatAmount(last.amount);

  elements.klineChart.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="上证指数日K走势">
      <defs>
        <linearGradient id="kline-glow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#67d9ff" stop-opacity=".08"/>
          <stop offset="1" stop-color="#67d9ff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect x="${left}" y="${top}" width="${plotWidth}" height="${plotHeight}" fill="url(#kline-glow)" rx="6"/>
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
}

function renderSources(data) {
  elements.sourceList.innerHTML = (data.sources || []).map((source, index) => {
    const score = Math.max(0, Math.min(100, Number(source.score) || 0));
    const weight = Math.round((Number(source.weight) || 0) * 100);
    const color = sourceColors[index % sourceColors.length];
    return `
      <div class="source-item">
        <div class="source-line">
          <span class="source-name"><i class="source-dot" style="background:${color};box-shadow:0 0 10px ${color}"></i>${escapeHtml(source.name)}</span>
          <span class="source-meta"><b>${score.toFixed(0)}</b> · 权重 ${weight}%</span>
        </div>
        <div class="source-track"><i style="width:${score}%;background:linear-gradient(90deg,${color},rgba(255,255,255,.55))"></i></div>
      </div>
    `;
  }).join("");
}

function renderMarket(data) {
  const market = data.market || {};
  elements.marketIndexName.textContent = market.indexName || "—";
  elements.indexChange.textContent = signedPercent(market.indexChange || 0);
  elements.indexChange.style.color = Number(market.indexChange) >= 0 ? "var(--red)" : "var(--green)";
  elements.turnover.textContent = market.turnover || "—";
  elements.limitUp.textContent = numberFormat.format(market.limitUp || 0);
  elements.limitDown.textContent = numberFormat.format(market.limitDown || 0);
  const advance = Number(market.advance) || 0;
  const decline = Number(market.decline) || 0;
  const total = Math.max(1, advance + decline);
  elements.marketBarAdvance.style.width = `${(advance / total) * 100}%`;
  elements.marketNote.textContent = `上涨 ${numberFormat.format(advance)} 家 · 下跌 ${numberFormat.format(decline)} 家 · 市场宽度 ${Number(market.breadth || 0).toFixed(1)}%`;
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
  elements.feedNote.textContent = `${items.length} 条样本 · 按互动热度排序`;
  elements.feedList.innerHTML = items.map(item => {
    const stance = ["bullish", "neutral", "bearish"].includes(item.stance) ? item.stance : "neutral";
    return `
      <article class="feed-item">
        <div class="feed-top">
          <span class="feed-source">${escapeHtml(item.source)} · ${escapeHtml(item.author)}</span>
          <span class="feed-stance ${stance}">${stanceLabels[stance] || "中性"}</span>
        </div>
        <strong class="feed-title">${escapeHtml(item.title)}</strong>
        <div class="feed-bottom">
          <span>${escapeHtml(item.metrics)}</span>
          <span>${escapeHtml(item.time)}</span>
        </div>
      </article>
    `;
  }).join("");
}

function render(data, source) {
  currentData = data;
  document.body.dataset.loading = "false";
  const isMock = data.mode === "mock";
  elements.dataSource.textContent = isMock
    ? (source === "api" ? "API · 演示数据" : "本地演示数据")
    : "东方财富数据";
  elements.dataSource.className = `data-chip ${isMock ? "mock" : "live"}`;
  renderGauge(data);
  renderSignal(data);
  renderMetrics(data);
  renderChart(data.trend || [], range);
  renderKlineChart(data.market?.kline || [], klineRange);
  renderSources(data);
  renderMarket(data);
  renderTopics(data);
  renderFeed(data);
  elements.narrative.textContent = data.narrative || "—";
  elements.disclaimer.textContent = data.disclaimer || "本页面仅作市场情绪研究，不构成投资建议。";
  elements.generatedTime.textContent = formatDateTime(data.generatedAt);
}

async function refresh(manual = false) {
  elements.refreshButton.classList.add("busy");
  elements.dataSource.textContent = "正在读取…";
  try {
    const { data, source } = await adapter.load(range);
    render(data, source);
    if (manual) showToast(source === "api" ? "情绪数据已刷新" : "已加载本地演示数据");
  } catch (error) {
    elements.dataSource.textContent = "读取失败";
    elements.trendChart.innerHTML = '<div class="chart-loading">数据读取失败，请稍后刷新</div>';
    elements.klineChart.innerHTML = '<div class="chart-loading">数据读取失败，请稍后刷新</div>';
    showToast(`情绪数据读取失败：${error.message || "未知错误"}`);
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
  if (currentData) renderKlineChart(currentData.market?.kline || [], klineRange);
});

elements.refreshButton.addEventListener("click", () => refresh(true));
refresh(false);

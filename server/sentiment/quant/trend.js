const DEFAULT_MIN_DAYS = 45;
const DEFAULT_WARMUP_DAYS = 30;
const DEFAULT_HORIZONS = [5, 20];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

function average(values) {
  const usable = values.filter(Number.isFinite);
  if (!usable.length) return null;
  return usable.reduce((sum, value) => sum + value, 0) / usable.length;
}

function standardDeviation(values) {
  const usable = values.filter(Number.isFinite);
  if (usable.length < 2) return null;
  const mean = average(usable);
  const variance = usable.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (usable.length - 1);
  return Math.sqrt(variance);
}

function percentile(values, ratio) {
  const usable = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!usable.length) return null;
  const position = clamp(Number(ratio) || 0, 0, 1) * (usable.length - 1);
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return usable[lower];
  const weight = position - lower;
  return usable[lower] * (1 - weight) + usable[upper] * weight;
}

function normalizeKline(kline) {
  const seen = new Set();
  return (Array.isArray(kline) ? kline : [])
    .map(row => ({
      date: String(row?.date || ""),
      open: Number(row?.open),
      close: Number(row?.close),
      high: Number(row?.high),
      low: Number(row?.low),
      amount: Math.max(0, Number(row?.amount) || 0),
      changePercent: Number.isFinite(Number(row?.changePercent)) ? Number(row.changePercent) : null
    }))
    .filter(row => row.date && [row.open, row.close, row.high, row.low].every(Number.isFinite))
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter(row => {
      if (seen.has(row.date)) return false;
      seen.add(row.date);
      return true;
    });
}

function movingAverageSeries(values, period) {
  const result = new Array(values.length).fill(null);
  let sum = 0;
  for (let index = 0; index < values.length; index += 1) {
    sum += values[index];
    if (index >= period) sum -= values[index - period];
    if (index >= period - 1) result[index] = sum / period;
  }
  return result;
}

function rsiSeries(closes, period = 14) {
  const result = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;
  let gain = 0;
  let loss = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = closes[index] - closes[index - 1];
    if (change >= 0) gain += change;
    else loss -= change;
  }
  let averageGain = gain / period;
  let averageLoss = loss / period;
  result[period] = averageLoss === 0 ? 100 : 100 - 100 / (1 + averageGain / averageLoss);
  for (let index = period + 1; index < closes.length; index += 1) {
    const change = closes[index] - closes[index - 1];
    const currentGain = Math.max(0, change);
    const currentLoss = Math.max(0, -change);
    averageGain = (averageGain * (period - 1) + currentGain) / period;
    averageLoss = (averageLoss * (period - 1) + currentLoss) / period;
    result[index] = averageLoss === 0 ? 100 : 100 - 100 / (1 + averageGain / averageLoss);
  }
  return result;
}

function buildSeries(rows) {
  const closes = rows.map(row => row.close);
  const amounts = rows.map(row => row.amount);
  return {
    closes,
    ma5: movingAverageSeries(closes, 5),
    ma20: movingAverageSeries(closes, 20),
    rsi14: rsiSeries(closes, 14),
    amount20: movingAverageSeries(amounts, 20)
  };
}

function calculateScoreAt(rows, series, index) {
  if (index < 29 || index >= rows.length) return null;
  const close = rows[index].close;
  const ma5 = series.ma5[index];
  const ma20 = series.ma20[index];
  const priorMa20 = series.ma20[index - 10];
  const rsi = series.rsi14[index];
  const amount20 = series.amount20[index];
  const return5 = index >= 5 && rows[index - 5].close > 0
    ? (close / rows[index - 5].close - 1) * 100
    : null;
  const return20 = index >= 20 && rows[index - 20].close > 0
    ? (close / rows[index - 20].close - 1) * 100
    : null;
  if (![ma5, ma20, priorMa20, rsi].every(Number.isFinite)) return null;

  const distance20 = ma20 > 0 ? (close / ma20 - 1) * 100 : 0;
  const maSpread = ma20 > 0 ? (ma5 / ma20 - 1) * 100 : 0;
  const maSlope20 = priorMa20 > 0 ? (ma20 / priorMa20 - 1) * 100 : 0;
  const volumeRatio = amount20 > 0 && rows[index].amount > 0 ? rows[index].amount / amount20 : null;
  const returns = [];
  for (let cursor = Math.max(1, index - 19); cursor <= index; cursor += 1) {
    const previous = rows[cursor - 1]?.close;
    if (previous > 0) returns.push(rows[cursor].close / previous - 1);
  }
  const dailyVolatility = standardDeviation(returns);
  const volatility20 = dailyVolatility === null ? null : dailyVolatility * Math.sqrt(252) * 100;

  const trendFactor = clamp(distance20 / 6, -1, 1) * 0.45
    + clamp(maSpread / 3, -1, 1) * 0.25
    + clamp(maSlope20 / 4, -1, 1) * 0.3;
  const momentumFactor = clamp((return5 ?? 0) / 5, -1, 1) * 0.45
    + clamp((return20 ?? 0) / 12, -1, 1) * 0.55;
  let rsiFactor = clamp((rsi - 50) / 24, -1, 1);
  if (rsi >= 78) rsiFactor -= 0.2;
  if (rsi <= 22) rsiFactor += 0.1;
  const momentumDirection = Math.sign(return5 ?? return20 ?? 0);
  const volumeFactor = volumeRatio === null
    ? 0
    : clamp((volumeRatio - 1) / 0.8, -1, 1) * momentumDirection;
  const riskFactor = volatility20 === null ? 0 : clamp((25 - volatility20) / 18, -1, 1);

  const weighted = trendFactor * 0.38
    + momentumFactor * 0.27
    + clamp(rsiFactor, -1, 1) * 0.15
    + volumeFactor * 0.12
    + riskFactor * 0.08;
  const score = clamp(50 + weighted * 50, 0, 100);
  const agreement = Math.abs(clamp(rsiFactor, -1, 1)) + Math.abs(trendFactor) + Math.abs(momentumFactor);
  const confidence = clamp(0.3 + Math.min(0.2, rows.length / 240 * 0.2) + Math.min(0.2, agreement / 3 * 0.2), 0.3, 0.9);

  return {
    score,
    confidence,
    factors: {
      trend: trendFactor,
      momentum: momentumFactor,
      rsi: clamp(rsiFactor, -1, 1),
      volume: volumeFactor,
      risk: riskFactor
    },
    metrics: {
      close,
      ma5,
      ma20,
      distance20,
      maSpread,
      maSlope20,
      return5,
      return20,
      rsi,
      volumeRatio,
      volatility20
    }
  };
}

function scoreBand(score) {
  return clamp(Math.floor(clamp(score, 0, 100) / 20), 0, 4);
}

function scoreLabel(score) {
  if (score >= 70) return { label: "强势", direction: "bullish", tone: "strong" };
  if (score >= 60) return { label: "偏强", direction: "bullish", tone: "strong" };
  if (score >= 52) return { label: "略偏强", direction: "bullish", tone: "lean-strong" };
  if (score >= 48) return { label: "震荡", direction: "neutral", tone: "neutral" };
  if (score >= 40) return { label: "略偏弱", direction: "bearish", tone: "lean-weak" };
  if (score >= 30) return { label: "偏弱", direction: "bearish", tone: "weak" };
  return { label: "弱势", direction: "bearish", tone: "weak" };
}

function forwardStats(rows, scores, currentBand, horizon) {
  const samples = [];
  for (let index = 0; index <= rows.length - horizon - 1; index += 1) {
    if (scores[index] === null || scoreBand(scores[index].score) !== currentBand) continue;
    const start = rows[index].close;
    const end = rows[index + horizon].close;
    if (start > 0 && end > 0) samples.push((end / start - 1) * 100);
  }
  const positive = samples.filter(value => value > 0).length;
  return {
    horizon,
    available: samples.length >= 5,
    sampleCount: samples.length,
    winRate: samples.length ? positive / samples.length * 100 : null,
    avgReturn: samples.length ? average(samples) : null,
    medianReturn: samples.length ? percentile(samples, 0.5) : null,
    lowReturn: samples.length ? percentile(samples, 0.25) : null,
    highReturn: samples.length ? percentile(samples, 0.75) : null
  };
}

function backtest(rows, scores) {
  let strategyEquity = 1;
  let benchmarkEquity = 1;
  let peak = 1;
  let maxDrawdown = 0;
  let signalCount = 0;
  let directionalHits = 0;
  let simulatedDays = 0;

  for (let index = DEFAULT_WARMUP_DAYS - 1; index < rows.length - 1; index += 1) {
    const current = scores[index];
    if (!current) continue;
    const nextReturn = rows[index + 1].close / rows[index].close - 1;
    if (!Number.isFinite(nextReturn)) continue;
    const position = current.score >= 60 ? 1 : current.score <= 40 ? 0 : 0.5;
    strategyEquity *= 1 + position * nextReturn;
    benchmarkEquity *= 1 + nextReturn;
    peak = Math.max(peak, strategyEquity);
    maxDrawdown = Math.min(maxDrawdown, strategyEquity / peak - 1);
    simulatedDays += 1;
    if (current.score >= 60 || current.score <= 40) {
      signalCount += 1;
      if ((current.score >= 60 && nextReturn > 0) || (current.score <= 40 && nextReturn < 0)) {
        directionalHits += 1;
      }
    }
  }

  return {
    days: simulatedDays,
    signalCount,
    hitRate: signalCount ? directionalHits / signalCount * 100 : null,
    strategyReturn: (strategyEquity - 1) * 100,
    benchmarkReturn: (benchmarkEquity - 1) * 100,
    excessReturn: (strategyEquity - benchmarkEquity) * 100,
    maxDrawdown: Math.abs(maxDrawdown * 100),
    positionRule: "评分≥60持有，≤40空仓，其余半仓；不加杠杆、不做空"
  };
}

function buildSignals(latest, bandLabel) {
  const metrics = latest.metrics;
  const trendPositive = metrics.distance20 >= 0 && metrics.maSpread >= 0 && metrics.maSlope20 >= 0;
  const trendNegative = metrics.distance20 <= 0 && metrics.maSpread <= 0 && metrics.maSlope20 <= 0;
  const volumeTone = metrics.volumeRatio === null
    ? "neutral"
    : metrics.volumeRatio >= 1 && (metrics.return5 ?? 0) >= 0
      ? "positive"
      : metrics.volumeRatio >= 1 && (metrics.return5 ?? 0) < 0
        ? "negative"
        : "neutral";
  return [
    {
      key: "trend",
      label: "均线结构",
      value: trendPositive ? "多头排列" : trendNegative ? "空头排列" : "交织",
      tone: trendPositive ? "positive" : trendNegative ? "negative" : "neutral",
      detail: `MA5 ${metrics.ma5.toFixed(2)} · MA20 ${metrics.ma20.toFixed(2)} · 20日斜率 ${round(metrics.maSlope20, 2)}%`
    },
    {
      key: "momentum",
      label: "20日动量",
      value: `${metrics.return20 >= 0 ? "+" : ""}${round(metrics.return20, 2)}%`,
      tone: metrics.return20 > 1 ? "positive" : metrics.return20 < -1 ? "negative" : "neutral",
      detail: `近5日 ${metrics.return5 >= 0 ? "+" : ""}${round(metrics.return5, 2)}%，20日动量用于判断趋势惯性`
    },
    {
      key: "rsi",
      label: "RSI(14)",
      value: round(metrics.rsi, 1).toFixed(1),
      tone: metrics.rsi >= 55 && metrics.rsi < 78 ? "positive" : metrics.rsi <= 45 ? "negative" : "neutral",
      detail: "50以上偏强，80以上偏热，30以下偏冷"
    },
    {
      key: "volume",
      label: "量能确认",
      value: metrics.volumeRatio === null ? "—" : `${round(metrics.volumeRatio, 2).toFixed(2)}x`,
      tone: volumeTone,
      detail: "当日成交额相对近20日均额；放量上涨加分，放量下跌减分"
    },
    {
      key: "risk",
      label: "20日波动率",
      value: metrics.volatility20 === null ? "—" : `${round(metrics.volatility20, 1).toFixed(1)}%`,
      tone: metrics.volatility20 !== null && metrics.volatility20 <= 18 ? "positive" : metrics.volatility20 >= 32 ? "negative" : "neutral",
      detail: `当前评分落在${bandLabel}区间，波动率过高会压低评分`
    }
  ];
}

function analyzeTrend({ kline, name = "", code = "", secid = "", market = "a", range = null } = {}) {
  const rows = normalizeKline(kline);
  if (rows.length < DEFAULT_MIN_DAYS) {
    const error = new Error(`insufficient_data: need at least ${DEFAULT_MIN_DAYS} trading days`);
    error.code = "INSUFFICIENT_DATA";
    error.statusCode = 422;
    throw error;
  }
  const series = buildSeries(rows);
  const scores = rows.map((_, index) => calculateScoreAt(rows, series, index));
  const latest = scores[scores.length - 1];
  if (!latest) {
    const error = new Error("trend_score_unavailable");
    error.statusCode = 422;
    throw error;
  }
  const label = scoreLabel(latest.score);
  const band = scoreBand(latest.score);
  const forward = Object.fromEntries(DEFAULT_HORIZONS.map(horizon => [horizon, forwardStats(rows, scores, band, horizon)]));
  const resultBacktest = backtest(rows, scores);
  const signals = buildSignals(latest, label.label);
  const forward5 = forward[5];
  const summary = `趋势评分 ${round(latest.score, 1).toFixed(1)}/100，${label.label}。${
    forward5.available
      ? `历史上同评分区间未来5日上涨比例 ${round(forward5.winRate, 0)}%（${forward5.sampleCount}次样本），平均 ${forward5.avgReturn >= 0 ? "+" : ""}${round(forward5.avgReturn, 2)}%。`
      : "同评分区间历史样本不足，暂不展示未来区间统计。"
  }`;

  return {
    market,
    secid,
    code: String(code || ""),
    name: String(name || code || secid || ""),
    asOf: rows[rows.length - 1].date,
    range: Number(range) || rows.length,
    score: round(latest.score, 1),
    label: label.label,
    direction: label.direction,
    tone: label.tone,
    confidence: round(latest.confidence, 2),
    metrics: {
      close: round(latest.metrics.close, 2),
      ma5: round(latest.metrics.ma5, 2),
      ma20: round(latest.metrics.ma20, 2),
      distance20: round(latest.metrics.distance20, 2),
      maSlope20: round(latest.metrics.maSlope20, 2),
      return5: round(latest.metrics.return5, 2),
      return20: round(latest.metrics.return20, 2),
      rsi: round(latest.metrics.rsi, 2),
      volumeRatio: latest.metrics.volumeRatio === null ? null : round(latest.metrics.volumeRatio, 2),
      volatility20: latest.metrics.volatility20 === null ? null : round(latest.metrics.volatility20, 2)
    },
    forward,
    backtest: {
      ...resultBacktest,
      hitRate: resultBacktest.hitRate === null ? null : round(resultBacktest.hitRate, 1),
      strategyReturn: round(resultBacktest.strategyReturn, 2),
      benchmarkReturn: round(resultBacktest.benchmarkReturn, 2),
      excessReturn: round(resultBacktest.excessReturn, 2),
      maxDrawdown: round(resultBacktest.maxDrawdown, 2)
    },
    signals,
    summary,
    disclaimer: "趋势评分和滚动回测仅使用历史行情，不预测具体点位，也不保证未来收益；回测未计交易成本和滑点，不构成投资建议。"
  };
}

module.exports = {
  DEFAULT_HORIZONS,
  DEFAULT_MIN_DAYS,
  analyzeTrend,
  buildSeries,
  calculateScoreAt,
  normalizeKline,
  scoreLabel
};

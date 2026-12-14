const DEFAULT_QUALITY_GATES = Object.freeze({
  minCoverageRate: 0.7,
  minStocks: 20,
  minPosts: 100,
  minScore: 60
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function logScale(value, target) {
  if (value <= 0) return 0;
  return clamp(Math.log1p(value) / Math.log1p(Math.max(1, target)), 0, 1);
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function percentText(value) {
  return `${Math.round(value * 100)}%`;
}

function isMarketComplete(market = {}) {
  const hasKline = Array.isArray(market.kline) && market.kline.length > 0;
  const hasChange = market.indexChange !== null
    && market.indexChange !== undefined
    && Number.isFinite(Number(market.indexChange));
  const breadth = Number(market.breadth);
  const active = finiteNumber(market.advance) + finiteNumber(market.decline);
  const hasBreadth = market.breadth !== null
    && market.breadth !== undefined
    && Number.isFinite(breadth)
    && (active > 0 || finiteNumber(market.sampleSize) >= 500);
  return { hasKline, hasChange, hasBreadth, complete: hasKline && hasChange && hasBreadth };
}

function resolveRequestedStocks(snapshot, options = {}) {
  const meta = snapshot?.meta || {};
  return Math.max(0, finiteNumber(
    options.requestedStocks ?? meta.requestedStocks ?? meta.stocksCovered,
    0
  ));
}

function evaluateSnapshotQuality(snapshot, options = {}) {
  const gates = { ...DEFAULT_QUALITY_GATES, ...(options.gates || {}) };
  const meta = snapshot?.meta || {};
  const summary = snapshot?.summary || {};
  const market = snapshot?.market || {};
  const requestedStocks = resolveRequestedStocks(snapshot, options);
  const coveredStocks = Math.max(0, finiteNumber(meta.coveredStocks ?? meta.stocksCovered));
  const stockCount = Math.max(0, finiteNumber(meta.uniqueStocks ?? coveredStocks));
  const postCount = Math.max(0, finiteNumber(meta.postCount));
  const uniqueAuthors = Math.max(0, finiteNumber(meta.uniqueAuthors));
  const duplicateCount = Math.max(0, finiteNumber(meta.duplicateCount));
  const historyDays = Math.max(0, finiteNumber(meta.historyDays));
  const sampleTotal = postCount + duplicateCount;
  const duplicateRate = sampleTotal ? duplicateCount / sampleTotal : 0;
  const neutralShare = clamp(finiteNumber(summary.neutral), 0, 1);
  const coverageRate = requestedStocks ? clamp(coveredStocks / requestedStocks, 0, 1) : 0;
  const poolDenominator = Math.max(requestedStocks, gates.minStocks);
  const poolCoverageRate = poolDenominator ? clamp(coveredStocks / poolDenominator, 0, 1) : 0;
  const marketState = isMarketComplete(market);

  const coveragePoints = poolCoverageRate * 35;
  const volumePoints = logScale(postCount, 500) * 20;
  const stockPoints = logScale(stockCount, 50) * 15;
  const authorPoints = logScale(uniqueAuthors, 100) * 10;
  const marketPoints = (marketState.hasKline ? 4 : 0)
    + (marketState.hasChange ? 3 : 0)
    + (marketState.hasBreadth ? 3 : 0);
  const historyPoints = logScale(historyDays, 20) * 10;
  const score = round(clamp(
    coveragePoints + volumePoints + stockPoints + authorPoints + marketPoints + historyPoints,
    0,
    100
  ));

  const reasons = [];
  if (coverageRate < gates.minCoverageRate) {
    reasons.push(`股票覆盖率 ${percentText(coverageRate)}，低于 ${percentText(gates.minCoverageRate)}`);
  }
  if (stockCount < gates.minStocks) reasons.push(`有效股票 ${stockCount} 只，少于 ${gates.minStocks} 只`);
  if (postCount < gates.minPosts) reasons.push(`有效帖子 ${postCount} 条，少于 ${gates.minPosts} 条`);
  if (score < gates.minScore) reasons.push(`质量分 ${score}，低于 ${gates.minScore}`);

  const warnings = [];
  if (meta.marketOnly || meta.staleSentiment) warnings.push("情绪样本来自上一交易日，行情已单独更新");
  if (meta.partial) warnings.push("本次采集存在失败股票或中断");
  if (!marketState.complete) warnings.push("行情字段不完整，市场宽度或涨跌数据可能不可用");
  if (meta.sentimentTradeDate && meta.marketTradeDate && meta.sentimentTradeDate !== meta.marketTradeDate) {
    warnings.push(`情绪日期 ${meta.sentimentTradeDate} 与行情日期 ${meta.marketTradeDate} 不一致`);
  }
  if (duplicateRate > 0.2) warnings.push(`重复或限流样本占 ${percentText(duplicateRate)}`);
  if (neutralShare > 0.9) warnings.push(`中性帖占比 ${percentText(neutralShare)}，情绪识别可能偏钝`);
  if (historyDays < 5) warnings.push(`历史样本仅 ${historyDays} 个交易日，分位与 Z-Score 不可靠`);

  const publishable = reasons.length === 0;
  const seedEligible = publishable && !meta.marketOnly && !meta.staleSentiment;
  let grade = "E";
  if (score >= 85) grade = "A";
  else if (score >= 70) grade = "B";
  else if (score >= 60) grade = "C";
  else if (score >= 40) grade = "D";

  return {
    version: 1,
    score,
    grade,
    publishable,
    seedEligible,
    coverageRate: round(coverageRate, 3),
    poolCoverageRate: round(poolCoverageRate, 3),
    requestedStocks,
    coveredStocks,
    stockCount,
    postCount,
    uniqueAuthors,
    duplicateRate: round(duplicateRate, 3),
    neutralShare: round(neutralShare, 3),
    historyDays,
    duplicateCount,
    marketComplete: marketState.complete,
    gates: {
      minCoverageRate: gates.minCoverageRate,
      minStocks: gates.minStocks,
      minPosts: gates.minPosts,
      minScore: gates.minScore
    },
    reasons,
    warnings
  };
}

function attachSnapshotQuality(snapshot, options = {}) {
  if (!snapshot || typeof snapshot !== "object") return snapshot;
  snapshot.meta = {
    ...(snapshot.meta || {}),
    quality: evaluateSnapshotQuality(snapshot, options)
  };
  return snapshot;
}

function isPublishableSnapshot(snapshot, options = {}) {
  if (!snapshot || snapshot.mode !== "live") return false;
  const quality = options.fresh
    ? evaluateSnapshotQuality(snapshot, options)
    : snapshot.meta?.quality || evaluateSnapshotQuality(snapshot, options);
  return Boolean(quality?.publishable) && !snapshot.meta?.marketOnly && !snapshot.meta?.staleSentiment;
}

module.exports = {
  DEFAULT_QUALITY_GATES,
  evaluateSnapshotQuality,
  attachSnapshotQuality,
  isPublishableSnapshot,
  isMarketComplete
};

const DEFAULT_PARAMS = Object.freeze({
  version: "contrarian-v1",
  minHistoryDays: 20,
  maxBatches: 5,
  maxSingleAdjustment: 0.2,
  minTargetPosition: 0.1,
  maxTargetPosition: 0.9,
  crowdingHigh: 80,
  crowdingLow: 20,
  percentileHigh: 90,
  percentileLow: 10,
  bands: [
    {
      max: 20,
      regime: "extreme-low",
      label: "极度悲观",
      target: 0.85,
      side: "buy",
      actionLabel: "分批加仓",
      urgency: "high"
    },
    {
      max: 40,
      regime: "low",
      label: "偏悲观",
      target: 0.7,
      side: "buy",
      actionLabel: "逢低加仓",
      urgency: "medium"
    },
    {
      max: 60,
      regime: "neutral",
      label: "中性",
      target: 0.5,
      side: "hold",
      actionLabel: "维持基准仓位",
      urgency: "low"
    },
    {
      max: 75,
      regime: "high",
      label: "偏乐观",
      target: 0.3,
      side: "sell",
      actionLabel: "分批减仓",
      urgency: "medium"
    },
    {
      max: 100,
      regime: "extreme-high",
      label: "极度乐观",
      target: 0.15,
      side: "sell",
      actionLabel: "显著减仓",
      urgency: "high"
    }
  ]
});

const BASE_RISK_CONTROLS = Object.freeze([
  "情绪指标来自东方财富股吧与市场横截面，不代表机构资金真实流向。",
  "极端情绪可能持续，不一次性清仓或满仓。",
  "情绪偏冷但指数仍在加速下跌时，先等待止跌确认。",
  "不使用杠杆、不做空；只调整权益仓位与现金比例。"
]);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 4) {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

function numberOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizePosition(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return clamp(number > 1 ? number / 100 : number, 0, 1);
}

function pickBand(score, bands) {
  return bands.find(band => score <= band.max) || bands[bands.length - 1];
}

function trailingStreak(trend, score) {
  const rows = Array.isArray(trend) ? trend : [];
  if (!rows.length) return 0;
  const threshold = score >= 75 ? 75 : score >= 60 ? 60 : score <= 20 ? 20 : score <= 40 ? 40 : 50;
  let streak = 0;
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const value = Number(rows[index]?.score);
    if (!Number.isFinite(value)) break;
    const matched = threshold >= 50 ? value >= threshold : value <= threshold;
    if (!matched) break;
    streak += 1;
  }
  return streak;
}

function normalizeSnapshot(snapshot) {
  const summary = snapshot?.summary || {};
  const market = snapshot?.market || {};
  const meta = snapshot?.meta || {};
  const trend = Array.isArray(snapshot?.trend) ? snapshot.trend : [];
  const score = clamp(numberOr(summary.sentimentScore, 50), 0, 100);
  return {
    tradeDate: snapshot?.tradeDate || "",
    score,
    percentile: clamp(numberOr(summary.percentile, 50), 0, 100),
    zScore: numberOr(summary.zScore, 0),
    crowding: clamp(numberOr(summary.crowding, 50), 0, 100),
    mentionChange: numberOr(summary.mentionChange, 0),
    historyDays: Math.max(0, numberOr(meta.historyDays, Math.max(0, trend.length - 1))),
    postCount: Math.max(0, numberOr(meta.postCount, 0)),
    indexChange: numberOr(market.indexChange, 0),
    breadth: clamp(numberOr(market.breadth, 50), 0, 100),
    trend
  };
}

function buildTriggers(input, band, streak, observationMode, confirmedHigh, confirmedLow, params) {
  const sentimentActive = band.side !== "hold";
  const percentileActive = !observationMode
    && (input.percentile >= params.percentileHigh || input.percentile <= params.percentileLow);
  const crowdingActive = input.crowding >= params.crowdingHigh
    || input.crowding <= params.crowdingLow;
  return [
    {
      key: "sentiment",
      label: "情绪温度",
      value: `${input.score.toFixed(1)} / 100`,
      threshold: "≤40 加仓 / ≥60 减仓",
      active: sentimentActive,
      detail: `当前落在${band.label}区间`
    },
    {
      key: "history-percentile",
      label: "历史分位",
      value: observationMode ? "样本不足" : `${Math.round(input.percentile)}%`,
      threshold: "≥90% / ≤10%",
      active: percentileActive,
      detail: observationMode ? `仅有 ${input.historyDays} 个历史交易日` : "用于确认情绪是否处于历史极端"
    },
    {
      key: "crowding",
      label: "交易拥挤度",
      value: `${Math.round(input.crowding)} / 100`,
      threshold: "≥80 / ≤20",
      active: crowdingActive,
      detail: "由市场宽度、成交额与涨跌停结构合成"
    },
    {
      key: "persistence",
      label: "情绪持续",
      value: `${streak} 天`,
      threshold: "≥2 天",
      active: streak >= 2,
      detail: "连续处于同一情绪区间时信号更稳定"
    },
    {
      key: "price-confirmation",
      label: "价格确认",
      value: `${input.indexChange >= 0 ? "+" : ""}${input.indexChange.toFixed(2)}% · 宽度 ${input.breadth.toFixed(1)}%`,
      threshold: "与情绪同向",
      active: confirmedHigh || confirmedLow,
      detail: confirmedHigh
        ? "指数或市场宽度与偏热情绪同向"
        : confirmedLow
          ? "指数或市场宽度出现止跌修复"
          : "价格行为尚未给出明确确认"
    }
  ];
}

function buildExecutionPlan({
  target,
  currentPosition,
  batchSize,
  observationMode,
  fallingLow,
  confirmedHigh,
  maxBatches = DEFAULT_PARAMS.maxBatches,
  maxSingleAdjustment = DEFAULT_PARAMS.maxSingleAdjustment,
  minHistoryDays = DEFAULT_PARAMS.minHistoryDays
}) {
  const normalized = normalizePosition(currentPosition);
  if (normalized === null) {
    return {
      currentPosition: null,
      gap: null,
      side: null,
      actionLabel: "待输入当前仓位",
      totalAdjustment: null,
      batches: [],
      note: "输入当前权益仓位后，可生成分批调仓计划。"
    };
  }

  const gap = round(target - normalized);
  const absoluteGap = Math.abs(gap);
  if (absoluteGap < 0.025) {
    return {
      currentPosition: normalized,
      gap,
      side: "hold",
      actionLabel: "维持仓位",
      totalAdjustment: 0,
      batches: [],
      note: "当前仓位与目标接近，暂不需要调仓。"
    };
  }

  const side = gap > 0 ? "buy" : "sell";
  const plannedGap = observationMode ? Math.min(absoluteGap, 0.2) : absoluteGap;
  const planTarget = round(normalized + (gap > 0 ? plannedGap : -plannedGap));
  const normalizedBatch = clamp(numberOr(batchSize, 0.15), 0.05, 0.2);
  const count = Math.min(
    maxBatches,
    Math.max(1, Math.ceil(plannedGap / normalizedBatch))
  );
  const stepSize = round(plannedGap / count);
  let position = normalized;
  const batches = Array.from({ length: count }, (_, index) => {
    const remaining = round(planTarget - position);
    const step = index === count - 1
      ? remaining
      : (side === "buy" ? 1 : -1) * Math.min(stepSize, Math.abs(remaining));
    position = round(position + step);
    return {
      index: index + 1,
      side,
      size: round(Math.abs(step)),
      positionAfter: position,
      note: side === "buy" ? "加仓后复核情绪与止跌确认" : "减仓后复核拥挤度与趋势"
    };
  });

  let note = side === "buy"
    ? `按参考仓位分批加仓，单批不超过 ${Math.round(maxSingleAdjustment * 100)} 个百分点。`
    : `按参考仓位分批减仓，单批不超过 ${Math.round(maxSingleAdjustment * 100)} 个百分点。`;
  if (fallingLow && side === "buy") {
    note = "情绪偏冷但价格仍在走弱，先等待止跌确认，再执行加仓。";
  } else if (confirmedHigh && side === "sell") {
    note = "情绪与价格同步偏热，可优先降低拥挤方向和高杠杆暴露。";
  }
  if (observationMode) {
    note = `历史样本不足 ${minHistoryDays} 天，先只演练调整 ${Math.round(plannedGap * 100)} 个百分点，其余等待样本积累。`;
  }

  return {
    currentPosition: normalized,
    gap,
    side,
    actionLabel: observationMode
      ? `观察 · 分批${side === "buy" ? "加仓" : "减仓"}`
      : `分批${side === "buy" ? "加仓" : "减仓"}`,
    totalAdjustment: round(absoluteGap),
    plannedAdjustment: round(plannedGap),
    planTargetPosition: planTarget,
    batches,
    note
  };
}

function buildReasons(input, band, target, observationMode, adjustments, streak, confirmedHigh, confirmedLow) {
  const reasons = [
    `情绪温度 ${input.score.toFixed(1)}，落在${band.label}区间，逆向框架对应参考权益仓位约 ${Math.round(target * 100)}%。`
  ];
  if (adjustments.percentile !== 0) {
    reasons.push(
      `历史分位 ${Math.round(input.percentile)}%，处于历史${adjustments.percentile < 0 ? "高位" : "低位"}，参考仓位${adjustments.percentile < 0 ? "下调" : "上调"} 5 个百分点。`
    );
  }
  if (adjustments.crowding !== 0) {
    reasons.push(
      `交易拥挤度 ${Math.round(input.crowding)}，处于${adjustments.crowding < 0 ? "高拥挤" : "低拥挤"}区，参考仓位${adjustments.crowding < 0 ? "下调" : "上调"} 5 个百分点。`
    );
  }
  if (confirmedHigh) {
    reasons.push("上证涨跌与市场宽度和偏热情绪同向，减仓信号得到部分确认。");
  } else if (confirmedLow) {
    reasons.push("指数或市场宽度出现止跌修复，加仓信号得到部分确认。");
  }
  if (streak >= 2) {
    reasons.push(`情绪已连续 ${streak} 个交易日处于同一区间，极端状态可能仍在延续，调仓应分批进行。`);
  }
  if (observationMode) {
    reasons.push(
      `仅有 ${input.historyDays} 个历史交易日样本，历史分位和 Z-Score 还不稳定；当前结果只作为仓位参考，不构成强交易信号。`
    );
  }
  reasons.push("系统只调整权益仓位与现金比例，不做空、不加杠杆。");
  return reasons;
}

function buildContrarianStrategy(snapshot, options = {}) {
  const params = { ...DEFAULT_PARAMS, ...(options.params || {}) };
  const input = normalizeSnapshot(snapshot);
  const band = pickBand(input.score, params.bands);
  const observationMode = input.historyDays < params.minHistoryDays;
  const streak = trailingStreak(input.trend, input.score);
  const highSide = band.side === "sell";
  const lowSide = band.side === "buy";
  const confirmedHigh = highSide && (input.indexChange >= 0.5 || input.breadth >= 60);
  const confirmedLow = lowSide && (input.indexChange >= 0 || input.breadth >= 45);
  const fallingLow = lowSide && (input.indexChange <= -0.8 || input.breadth <= 35);
  const adjustments = { percentile: 0, crowding: 0, price: 0 };

  let target = band.target;
  if (!observationMode && input.percentile >= params.percentileHigh) {
    target -= 0.05;
    adjustments.percentile = -0.05;
  } else if (!observationMode && input.percentile <= params.percentileLow) {
    target += 0.05;
    adjustments.percentile = 0.05;
  }
  if (input.crowding >= params.crowdingHigh) {
    target -= 0.05;
    adjustments.crowding = -0.05;
  } else if (input.crowding <= params.crowdingLow) {
    target += 0.05;
    adjustments.crowding = 0.05;
  }
  if (confirmedHigh) {
    target -= 0.05;
    adjustments.price = -0.05;
  } else if (confirmedLow) {
    target += 0.05;
    adjustments.price = 0.05;
  }
  target = round(clamp(target, params.minTargetPosition, params.maxTargetPosition), 2);

  let confidence = 0.3;
  if (input.postCount >= 500) confidence += 0.15;
  else if (input.postCount >= 100) confidence += 0.08;
  else if (input.postCount > 0) confidence += 0.03;
  confidence += Math.min(0.2, input.historyDays / 100);
  if (Math.abs(input.zScore) >= 1.5) confidence += 0.08;
  if (input.crowding >= params.crowdingHigh || input.crowding <= params.crowdingLow) confidence += 0.05;
  if (streak >= 2) confidence += 0.05;
  confidence = round(clamp(confidence, 0.2, 0.9), 2);
  if (observationMode) confidence = Math.min(confidence, 0.4);

  const batchSize = observationMode
    ? 0.1
    : band.regime === "extreme-low" || band.regime === "extreme-high"
      ? 0.15
      : band.regime === "neutral"
        ? 0.1
        : 0.2;
  const executionPlan = buildExecutionPlan({
    target,
    currentPosition: options.currentPosition,
    batchSize,
    observationMode,
    fallingLow,
    confirmedHigh,
    maxBatches: params.maxBatches,
    maxSingleAdjustment: params.maxSingleAdjustment,
    minHistoryDays: params.minHistoryDays
  });
  const triggers = buildTriggers(input, band, streak, observationMode, confirmedHigh, confirmedLow, params);
  const reasons = buildReasons(input, band, target, observationMode, adjustments, streak, confirmedHigh, confirmedLow);
  const targetPct = Math.round(target * 100);
  const actionLabel = observationMode ? `观察为主 · 参考 ${targetPct}%` : band.actionLabel;
  const riskControls = [
    BASE_RISK_CONTROLS[0],
    `单次调仓不超过 ${Math.round(params.maxSingleAdjustment * 100)} 个百分点，分 2-${params.maxBatches} 批完成。`,
    ...BASE_RISK_CONTROLS.slice(1),
    `历史样本少于 ${params.minHistoryDays} 天时，策略只作观察，不构成强信号。`
  ];
  const summary = `情绪 ${input.score.toFixed(1)} 落在${band.label}区间，情绪对应的参考权益仓位约 ${targetPct}%。${
    observationMode ? "历史样本不足，当前只作观察参考。" : "按分批纪律执行，不追涨、不梭哈。"
  }`;

  return {
    version: params.version,
    tradeDate: input.tradeDate,
    regime: band.regime,
    regimeLabel: band.label,
    side: band.side,
    actionLabel,
    mechanicalAction: band.actionLabel,
    targetPosition: target,
    targetPositionPct: targetPct,
    cashPositionPct: 100 - targetPct,
    batchSize,
    batchSizePct: Math.round(batchSize * 100),
    maxSingleAdjustment: params.maxSingleAdjustment,
    maxBatches: params.maxBatches,
    urgency: observationMode ? "low" : band.urgency,
    confidence,
    observationMode,
    historyDays: input.historyDays,
    percentile: Math.round(input.percentile),
    zScore: round(input.zScore, 2),
    crowding: Math.round(input.crowding),
    inputs: {
      sentimentScore: round(input.score, 1),
      percentile: Math.round(input.percentile),
      zScore: round(input.zScore, 2),
      crowding: Math.round(input.crowding),
      mentionChange: round(input.mentionChange, 3),
      historyDays: input.historyDays,
      postCount: input.postCount,
      indexChange: round(input.indexChange, 2),
      breadth: round(input.breadth, 1)
    },
    summary,
    reasons,
    triggers,
    executionPlan,
    riskControls,
    disclaimer: "参考仓位按可投资金计算。本策略只做仓位管理，不做空、不加杠杆，不预测短期涨跌，也不保证收益。它是个人交易纪律框架，不构成投资建议。"
  };
}

module.exports = {
  DEFAULT_PARAMS,
  buildContrarianStrategy,
  buildExecutionPlan,
  normalizePosition
};

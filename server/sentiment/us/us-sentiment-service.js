const { createCnnFearGreedService } = require("./cnn-fear-greed");
const { createFredVixService } = require("./fred-vix");
const { createApeWisdomService } = require("./apewisdom-service");
const { createCboeVxnService } = require("./cboe-vxn");
const { createCboePutCallService } = require("./cboe-put-call");

const DEFAULT_QUALITY_GATES = Object.freeze({
  minScore: 70,
  minIndependentSources: 2,
  minDirectionCoverage: 0.7,
  maxSourceAgeDays: 4,
  maxDateSpreadDays: 3
});

const DIRECTION_SOURCE_DEFS = Object.freeze([
  { key: "cnn", label: "CNN Fear & Greed", provider: "cnn", weight: 0.25 },
  { key: "vxn", label: "CBOE VXN", provider: "cboe-vxn", weight: 0.4 },
  { key: "putCall", label: "CBOE Put/Call", provider: "cboe-put-call", weight: 0.25 },
  { key: "vix", label: "VIX", provider: "fred-vix", weight: 0.1 }
]);

function clamp(value, min = 0, max = 100) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function weightedScore(parts) {
  const available = parts.filter(part => Number.isFinite(Number(part.score)));
  if (!available.length) return null;
  const totalWeight = available.reduce((total, part) => total + part.weight, 0);
  return round(available.reduce((total, part) => total + Number(part.score) * part.weight, 0) / totalWeight);
}

function computeMomentum(kline = []) {
  const rows = (Array.isArray(kline) ? kline : [])
    .filter(row => Number.isFinite(Number(row?.close)));
  const last = rows.length ? rows[rows.length - 1] : null;
  const previous5 = rows.length >= 6 ? rows[rows.length - 6] : null;
  const previous20 = rows.length >= 21 ? rows[rows.length - 21] : null;
  const return5 = last && previous5
    ? ((Number(last.close) / Number(previous5.close)) - 1) * 100
    : null;
  const return20 = last && previous20
    ? ((Number(last.close) / Number(previous20.close)) - 1) * 100
    : null;
  return {
    return5: return5 === null ? null : round(return5),
    return20: return20 === null ? null : round(return20),
    momentumScore: return20 === null ? 50 : round(clamp(50 + return20 * 4))
  };
}

function labelFromScore(score) {
  if (score === null) return "方向未知";
  if (score >= 75) return "极度贪婪";
  if (score >= 60) return "贪婪";
  if (score >= 40) return "中性";
  if (score >= 25) return "恐惧";
  return "极度恐惧";
}

function normalizeDate(value) {
  if (typeof value === "number" || /^\d{10,13}$/.test(String(value || ""))) {
    const number = Number(value);
    const date = new Date(number < 100000000000 ? number * 1000 : number);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  }
  const match = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? match[0] : null;
}

function dayNumber(value) {
  const date = normalizeDate(value);
  if (!date) return null;
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function sourceAgeDays(value, nowValue) {
  const sourceDay = dayNumber(value);
  const currentDay = dayNumber(nowValue);
  if (sourceDay === null || currentDay === null) return null;
  return Math.max(0, Math.round((currentDay - sourceDay) / 86400000));
}

function buildSourceStatus({
  key,
  label,
  ok,
  date,
  fallback = false,
  error = null,
  provider,
  weight = null,
  kind = "direction",
  nowIso
}) {
  const ageDays = sourceAgeDays(date, nowIso);
  let status = "ok";
  if (!ok) status = "failed";
  else if (fallback) status = "fallback";
  else if (ageDays !== null && ageDays > 4) status = "stale";
  return {
    key,
    label,
    kind,
    ok: Boolean(ok),
    status,
    provider: provider || null,
    weight,
    date: normalizeDate(date),
    ageDays,
    fallback: Boolean(fallback),
    error: error || null
  };
}

function buildSentimentQuality({
  cnn,
  vix,
  vxn,
  putCall,
  attention,
  directionScore,
  errors = {},
  nowValue,
  gates: gateOverrides = {}
}) {
  const gates = { ...DEFAULT_QUALITY_GATES, ...gateOverrides };
  const nowIso = normalizeDate(nowValue) || new Date(nowValue).toISOString().slice(0, 10);
  const values = { cnn, vix, vxn, putCall };
  const sources = DIRECTION_SOURCE_DEFS.map(definition => {
    const value = values[definition.key];
    const fallback = definition.key === "putCall" && Boolean(value?.fallback);
    const cnnFallback = fallback && (value?.source === "cnn-put-call" || value?.provider === "cnn");
    const provider = cnnFallback ? "cnn" : (value?.provider || value?.source || definition.provider);
    const weight = cnnFallback ? 0.1 : definition.weight;
    const date = definition.key === "cnn" ? value?.timestamp : value?.date;
    const sourceError = definition.key === "putCall"
      ? (value?.rawError || errors.putCallRaw || errors.putCall || null)
      : errors[definition.key] || null;
    return buildSourceStatus({
      key: definition.key,
      label: definition.label,
      ok: Boolean(value),
      date,
      fallback,
      error: sourceError,
      provider,
      weight,
      kind: "direction",
      nowIso
    });
  });
  const attentionDate = attention?.generatedAt || null;
  const attentionFallback = Boolean(attention && attention.scope && attention.scope !== "nasdaq");
  const attentionReliable = Boolean(
    attention
    && !attentionFallback
    && Number(attention.comparisonCoverage ?? 1) >= 0.5
  );
  sources.push(buildSourceStatus({
    key: "apewisdom",
    label: "ApeWisdom Reddit",
    ok: Boolean(attention),
    date: attentionDate,
    fallback: attentionFallback,
    error: errors.apewisdom || null,
    provider: "apewisdom",
    kind: "attention",
    nowIso
  }));

  const directionSources = sources.filter(source => source.kind === "direction");
  const availableDirectionSources = directionSources.filter(source => source.ok);
  const independentProviders = new Set(availableDirectionSources.map(source => source.provider));
  const independentSources = independentProviders.size;
  const directionCoverage = round(clamp(
    availableDirectionSources.reduce((total, source) => total + Number(source.weight || 0), 0),
    0,
    1
  ) * 100) / 100;
  const datedSources = availableDirectionSources.filter(source => source.date);
  const ages = datedSources.map(source => source.ageDays).filter(Number.isFinite);
  const maxSourceAgeDays = ages.length ? Math.max(...ages) : null;
  const dateValues = datedSources.map(source => dayNumber(source.date)).filter(Number.isFinite);
  const dateSpreadDays = dateValues.length
    ? Math.round((Math.max(...dateValues) - Math.min(...dateValues)) / 86400000)
    : null;
  const fallbackSources = sources.filter(source => source.fallback);
  const failedSources = sources.filter(source => !source.ok);

  const coveragePoints = directionCoverage * 45;
  const independencePoints = Math.min(independentSources / 4, 1) * 20;
  const freshnessPoints = maxSourceAgeDays === null
    ? 0
    : maxSourceAgeDays <= 2
      ? 15
      : maxSourceAgeDays <= gates.maxSourceAgeDays
        ? 10
        : maxSourceAgeDays <= 7
          ? 4
          : 0;
  const fallbackPoints = fallbackSources.length ? 0 : 10;
  const attentionPoints = !attention ? 0 : attentionReliable ? 10 : 6;
  const score = round(clamp(
    coveragePoints + independencePoints + freshnessPoints + fallbackPoints + attentionPoints,
    0,
    100
  ));

  const reasons = [];
  if (directionScore === null) reasons.push("方向分数不可用");
  if (independentSources < gates.minIndependentSources) {
    reasons.push(`独立方向来源 ${independentSources} 个，少于 ${gates.minIndependentSources} 个`);
  }
  if (directionCoverage < gates.minDirectionCoverage) {
    reasons.push(`方向权重覆盖 ${Math.round(directionCoverage * 100)}%，低于 ${Math.round(gates.minDirectionCoverage * 100)}%`);
  }
  if (maxSourceAgeDays !== null && maxSourceAgeDays > gates.maxSourceAgeDays) {
    reasons.push(`最旧方向数据已延迟 ${maxSourceAgeDays} 天`);
  }
  if (score < gates.minScore) reasons.push(`质量分 ${score}，低于 ${gates.minScore}`);

  const warnings = [];
  if (putCall?.fallback) {
    const cnnFallback = putCall.source === "cnn-put-call" || putCall.provider === "cnn";
    warnings.push(cnnFallback
      ? "CBOE 原始 Put/Call 不可用，当前使用 CNN 分量兜底"
      : "CBOE Put/Call 历史文件不可用，当前使用 CBOE 每日统计页比例兜底");
  }
  if (dateSpreadDays !== null && dateSpreadDays > gates.maxDateSpreadDays) {
    warnings.push(`方向源日期跨度 ${dateSpreadDays} 天`);
  }
  if (maxSourceAgeDays !== null && maxSourceAgeDays > 2) {
    warnings.push(`部分方向源延迟 ${maxSourceAgeDays} 天`);
  }
  if (failedSources.length) {
    warnings.push(`失败来源：${failedSources.map(source => source.label).join("、")}`);
  }
  if (!attention) warnings.push("Reddit 关注度不可用");
  else if (attentionFallback) warnings.push("纳指匹配不足，关注度已退化为美股热门榜");
  else if (!attentionReliable) warnings.push("Reddit 可比样本不足，关注度变化仅供参考");

  const publishable = reasons.length === 0;
  let grade = "E";
  if (score >= 85) grade = "A";
  else if (score >= 70) grade = "B";
  else if (score >= 60) grade = "C";
  else if (score >= 40) grade = "D";
  const confidence = score >= 85 && publishable
    ? "high"
    : score >= 70 && publishable
      ? "medium"
      : "low";

  return {
    version: 1,
    score,
    grade,
    confidence,
    publishable,
    directionCoverage,
    independentSources,
    availableSources: availableDirectionSources.length,
    configuredSources: directionSources.length,
    fallbackSources: fallbackSources.length,
    failedSources: failedSources.length,
    maxSourceAgeDays,
    dateSpreadDays,
    attentionReliable,
    gates,
    reasons,
    warnings,
    sources
  };
}

function buildHint(directionScore, attentionScore) {
  if (directionScore === null && attentionScore === null) {
    return "情绪方向与关注度暂不可用，保持观察。";
  }
  if (directionScore === null) {
    return attentionScore >= 65
      ? "散户关注度升温，但情绪方向暂不可用，先观察。"
      : "散户关注度较低，情绪方向暂不可用。";
  }
  if (attentionScore === null) {
    if (directionScore >= 70) return "情绪偏贪婪，关注度数据暂不可用，谨慎追高。";
    if (directionScore <= 30) return "情绪偏恐惧，关注度数据暂不可用，等待企稳。";
    return "情绪中性，保持观察。";
  }
  if (directionScore >= 75 && attentionScore >= 60) {
    return "极度贪婪 + 高关注，逆向提示：降低仓位、谨防追高。";
  }
  if (directionScore >= 60 && attentionScore >= 50) {
    return "偏贪婪 + 关注度升温，逆向提示：谨慎追高。";
  }
  if (directionScore <= 25 && attentionScore >= 60) {
    return "极度恐惧 + 高关注，逆向提示：关注超跌反弹。";
  }
  if (directionScore <= 40 && attentionScore >= 50) {
    return "偏恐惧 + 关注度升温，逆向提示：关注企稳信号。";
  }
  if (directionScore >= 60) return "情绪偏贪婪但关注度不高，谨慎追涨。";
  if (directionScore <= 40) return "情绪偏恐惧但关注度不高，等待企稳。";
  return "情绪与关注度较平稳，保持观察。";
}

function buildComposite({ cnn, vix, vxn, putCall, attention, kline = [], errors = {}, now = () => new Date() }) {
  const generatedAt = now();
  const directionScore = weightedScore([
    { score: cnn?.score, weight: 0.25 },
    { score: vix?.sentimentScore, weight: 0.1 },
    { score: vxn?.sentimentScore, weight: 0.4 },
    { score: putCall?.sentimentScore, weight: putCall?.fallback ? 0.1 : 0.25 }
  ]);
  const attentionScore = Number.isFinite(Number(attention?.heatScore)) ? Number(attention.heatScore) : null;
  const momentum = computeMomentum(kline);
  const crowdingScore = weightedScore([
    { score: directionScore, weight: 0.5 },
    { score: attentionScore, weight: 0.5 }
  ]);
  const quality = buildSentimentQuality({
    cnn,
    vix,
    vxn,
    putCall,
    attention,
    directionScore,
    errors,
    nowValue: generatedAt
  });

  return {
    source: "us-sentiment",
    generatedAt: generatedAt.toISOString(),
    directionScore,
    directionLabel: labelFromScore(directionScore),
    directionLabelSource: directionScore === null ? "none" : "composite",
    cnnLabel: cnn?.label || null,
    directionChange: cnn?.change ?? null,
    directionChangeSource: "cnn",
    attentionScore,
    attentionLabel: attention?.heatLabel || (attentionScore === null ? "未知" : "关注度"),
    mentionChangePct: attention?.mentionChangePct ?? null,
    crowdingScore,
    hint: buildHint(directionScore, attentionScore),
    momentum,
    top: attention?.top || [],
    sources: {
      cnn: {
        ok: Boolean(cnn),
        error: errors.cnn || null,
        ...(cnn || {})
      },
      vix: {
        ok: Boolean(vix),
        error: errors.vix || null,
        ...(vix || {})
      },
      vxn: {
        ok: Boolean(vxn),
        error: errors.vxn || null,
        ...(vxn || {})
      },
      putCall: {
        ok: Boolean(putCall),
        error: errors.putCall || null,
        rawError: errors.putCallRaw || null,
        ...(putCall || {})
      },
      apewisdom: {
        ok: Boolean(attention),
        error: errors.apewisdom || null,
        totalMentions: attention?.totalMentions ?? null,
        previousMentions: attention?.previousMentions ?? null,
        matchedSymbols: attention?.matchedSymbols ?? null,
        heatScore: attention?.heatScore ?? null,
        mentionChangePct: attention?.mentionChangePct ?? null
      }
    },
    quality
  };
}

function describeError(reason) {
  return String(reason?.message || reason || "unknown error");
}

function withTimeout(task, timeoutMs, label) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timeout`)), timeoutMs);
  });
  return Promise.race([Promise.resolve().then(task), timeout])
    .finally(() => clearTimeout(timer));
}

function createUsSentimentService(options = {}) {
  const sourceTimeoutMs = Math.max(1500, Number(options.sourceTimeoutMs || 8000));
  const cnnService = options.cnnService || createCnnFearGreedService({
    timeoutMs: Math.min(sourceTimeoutMs, 5000),
    ...(options.cnnOptions || {})
  });
  const vixService = options.vixService || createFredVixService({
    timeoutMs: sourceTimeoutMs,
    ...(options.vixOptions || {})
  });
  const vxnService = options.vxnService || createCboeVxnService({
    timeoutMs: sourceTimeoutMs,
    ...(options.vxnOptions || {})
  });
  const putCallService = options.putCallService || createCboePutCallService({
    timeoutMs: sourceTimeoutMs,
    ...(options.putCallOptions || {})
  });
  const apeWisdomService = options.apeWisdomService || createApeWisdomService({
    timeoutMs: sourceTimeoutMs,
    ...(options.apeWisdomOptions || {})
  });
  const now = options.now || (() => new Date());

  async function getSentiment({ kline = [] } = {}) {
    const [cnnResult, vixResult, vxnResult, putCallResult, apeResult] = await Promise.allSettled([
      withTimeout(() => cnnService.getFearGreed(), sourceTimeoutMs, "cnn"),
      withTimeout(() => vixService.getVix(), sourceTimeoutMs, "vix"),
      withTimeout(() => vxnService.getSnapshot(), sourceTimeoutMs, "vxn"),
      withTimeout(() => putCallService.getSnapshot(), sourceTimeoutMs, "putCall"),
      withTimeout(() => apeWisdomService.getAttention(), sourceTimeoutMs, "apewisdom")
    ]);
    return buildComposite({
      cnn: cnnResult.status === "fulfilled" ? cnnResult.value : null,
      vix: vixResult.status === "fulfilled" ? vixResult.value : null,
      vxn: vxnResult.status === "fulfilled" ? vxnResult.value : null,
      putCall: putCallResult.status === "fulfilled"
        ? putCallResult.value
        : (cnnResult.status === "fulfilled" ? cnnResult.value?.putCall || null : null),
      attention: apeResult.status === "fulfilled" ? apeResult.value : null,
      kline,
      errors: {
        cnn: cnnResult.status === "rejected" ? describeError(cnnResult.reason) : null,
        vix: vixResult.status === "rejected" ? describeError(vixResult.reason) : null,
        vxn: vxnResult.status === "rejected" ? describeError(vxnResult.reason) : null,
        putCall: putCallResult.status === "rejected" && !(cnnResult.status === "fulfilled" && cnnResult.value?.putCall)
          ? describeError(putCallResult.reason)
          : null,
        putCallRaw: putCallResult.status === "rejected" ? describeError(putCallResult.reason) : null,
        apewisdom: apeResult.status === "rejected" ? describeError(apeResult.reason) : null
      },
      now
    });
  }

  return { getSentiment };
}

module.exports = {
  createUsSentimentService,
  buildComposite,
  buildSentimentQuality,
  computeMomentum,
  buildHint,
  labelFromScore,
  normalizeDate,
  sourceAgeDays,
  DEFAULT_QUALITY_GATES
};

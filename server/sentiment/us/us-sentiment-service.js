const { createCnnFearGreedService } = require("./cnn-fear-greed");
const { createFredVixService } = require("./fred-vix");
const { createApeWisdomService } = require("./apewisdom-service");
const { createCboeVxnService } = require("./cboe-vxn");
const { createCboePutCallService } = require("./cboe-put-call");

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

  return {
    source: "us-sentiment",
    generatedAt: now().toISOString(),
    directionScore,
    directionLabel: cnn?.label || labelFromScore(directionScore),
    directionChange: cnn?.change ?? null,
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
    }
  };
}

function describeError(reason) {
  return String(reason?.message || reason || "unknown error");
}

function createUsSentimentService(options = {}) {
  const cnnService = options.cnnService || createCnnFearGreedService(options.cnnOptions);
  const vixService = options.vixService || createFredVixService(options.vixOptions);
  const vxnService = options.vxnService || createCboeVxnService(options.vxnOptions);
  const putCallService = options.putCallService || createCboePutCallService(options.putCallOptions);
  const apeWisdomService = options.apeWisdomService || createApeWisdomService(options.apeWisdomOptions);
  const now = options.now || (() => new Date());

  async function getSentiment({ kline = [] } = {}) {
    const [cnnResult, vixResult, vxnResult, putCallResult, apeResult] = await Promise.allSettled([
      cnnService.getFearGreed(),
      vixService.getVix(),
      vxnService.getSnapshot(),
      putCallService.getSnapshot(),
      apeWisdomService.getAttention()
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
  computeMomentum,
  buildHint,
  labelFromScore
};

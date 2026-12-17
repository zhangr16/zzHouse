export const DEFAULT_FUND = Object.freeze({
  code: "021277",
  name: "广发全球精选股票(QDII)C"
});

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function round(value, digits = 1) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function average(values) {
  if (!values.length || values.some(value => !Number.isFinite(value))) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function signedPercent(value, digits = 1) {
  if (!Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

function percentFrom(last, previous) {
  if (!Number.isFinite(last) || !Number.isFinite(previous) || previous === 0) return null;
  return round(((last / previous) - 1) * 100);
}

function trigger(label, value, detail, state = "none") {
  return { label, value, detail, state, active: state !== "none" };
}

export function computeIndexMetrics(kline = []) {
  const rows = (Array.isArray(kline) ? kline : [])
    .filter(row => row?.date && finite(row?.close) !== null)
    .map(row => ({ ...row, close: finite(row.close), changePercent: finite(row.changePercent) }));
  const lastRow = rows.length ? rows[rows.length - 1] : null;
  const last = lastRow?.close ?? null;
  const closeBack = offset => rows.length >= offset ? rows[rows.length - offset].close : null;
  const ma = period => rows.length >= period ? average(rows.slice(-period).map(row => row.close)) : null;
  const recent60 = rows.slice(-60).map(row => row.close);
  const recent240 = rows.slice(-240).map(row => row.close);
  const high60 = recent60.length ? Math.max(...recent60) : null;
  const low60 = recent60.length ? Math.min(...recent60) : null;
  const high240 = recent240.length ? Math.max(...recent240) : null;
  const ma20 = ma(20);
  const ma60 = ma(60);
  const ma200 = ma(200);

  return {
    sampleSize: rows.length,
    lastDate: lastRow?.date || null,
    last,
    latestChangePercent: finite(lastRow?.changePercent),
    return5: percentFrom(last, closeBack(6)),
    return20: percentFrom(last, closeBack(21)),
    ma20: round(ma20, 2),
    ma60: round(ma60, 2),
    ma200: round(ma200, 2),
    ma20Deviation: percentFrom(last, ma20),
    ma60Deviation: percentFrom(last, ma60),
    ma200Deviation: percentFrom(last, ma200),
    drawdown60: percentFrom(last, high60),
    drawdown240: percentFrom(last, high240),
    position60: Number.isFinite(high60) && Number.isFinite(low60) && high60 !== low60
      ? round(((last - low60) / (high60 - low60)) * 100)
      : null
  };
}

function marketSnapshot(sentiment = {}) {
  const cnn = sentiment?.sources?.cnn?.ok ? sentiment.sources.cnn : null;
  const vix = sentiment?.sources?.vix?.ok ? sentiment.sources.vix : null;
  const vxn = sentiment?.sources?.vxn?.ok ? sentiment.sources.vxn : null;
  const putCall = sentiment?.sources?.putCall?.ok ? sentiment.sources.putCall : null;
  return {
    cnnScore: finite(cnn?.score),
    cnnLabel: cnn?.label || cnn?.rating || "未知",
    vixValue: finite(vix?.value),
    vxnValue: finite(vxn?.value),
    vxnPercentile: finite(vxn?.percentile),
    putCallScore: finite(putCall?.sentimentScore),
    putCallUnit: putCall?.unit || null,
    putCallPercentile: finite(putCall?.percentile ?? putCall?.rawPercentile),
    putCallFallback: Boolean(putCall?.fallback),
    putCallFallbackLabel: putCall?.fallback
      ? (putCall?.basis === "daily-page" ? "CBOE 每日页" : "CNN 分量")
      : "",
    directionScore: finite(sentiment?.directionScore),
    directionLabel: sentiment?.directionLabel || "方向未知",
    attentionScore: finite(sentiment?.attentionScore),
    crowdingScore: finite(sentiment?.crowdingScore),
    qualityPublishable: sentiment?.quality ? sentiment.quality.publishable !== false : true,
    qualityScore: finite(sentiment?.quality?.score),
    qualityReasons: Array.isArray(sentiment?.quality?.reasons) ? sentiment.quality.reasons : []
  };
}

function buildTriggers(market, metrics) {
  const cnn = market.cnnScore;
  const vix = market.vixValue;
  const vxn = market.vxnValue;
  const putCall = market.putCallScore;
  const return5 = metrics.return5;
  const ma200Deviation = metrics.ma200Deviation;
  const drawdown60 = metrics.drawdown60;
  const attention = market.attentionScore;
  const attentionFear = attention !== null && attention >= 60
    && ((market.cnnScore !== null && market.cnnScore <= 30) || (market.directionScore !== null && market.directionScore <= 30));
  const attentionGreed = attention !== null && attention >= 60
    && ((market.cnnScore !== null && market.cnnScore >= 65) || (market.directionScore !== null && market.directionScore >= 65));

  return [
    trigger(
      "CNN 恐惧贪婪",
      cnn === null ? "—" : cnn.toFixed(1),
      cnn === null ? "数据暂不可用" : "≤20 分批加仓 · ≥75 分批减仓",
      cnn !== null && cnn <= 20 ? "buy" : cnn !== null && cnn >= 75 ? "sell" : cnn !== null && cnn >= 65 ? "watch" : "none"
    ),
    trigger(
      "VIX 恐慌指数",
      vix === null ? "—" : vix.toFixed(2),
      vix === null ? "数据暂不可用" : "≥30 恐慌 · ≤14 过度乐观",
      vix !== null && vix >= 30 ? "buy" : vix !== null && vix <= 14 ? "sell" : vix !== null && vix >= 25 ? "watch" : "none"
    ),
    trigger(
      "纳指 VXN",
      vxn === null ? "—" : vxn.toFixed(2),
      vxn === null
        ? "数据暂不可用"
        : `≥30 纳指恐慌 · ≤16 过度乐观${market.vxnPercentile === null ? "" : ` · 分位 ${market.vxnPercentile.toFixed(1)}%`}`,
      vxn !== null && vxn >= 30 ? "buy" : vxn !== null && vxn <= 16 ? "sell" : vxn !== null && vxn >= 26 ? "watch" : "none"
    ),
    trigger(
      "Put/Call 情绪",
      putCall === null ? "—" : market.putCallUnit === "score" ? `${Math.round(putCall)} 分` : putCall.toFixed(2),
      putCall === null
        ? "数据暂不可用"
        : `≤25 防御升温 · ≥75 过度乐观${market.putCallPercentile === null ? "" : ` · 分位 ${market.putCallPercentile.toFixed(1)}%`}${market.putCallFallbackLabel ? ` · ${market.putCallFallbackLabel}` : ""}`,
      putCall !== null && putCall <= 25 ? "buy" : putCall !== null && putCall >= 75 ? "sell" : putCall !== null && putCall >= 65 ? "watch" : "none"
    ),
    trigger(
      "基金 5 日涨跌",
      signedPercent(return5),
      return5 === null ? "历史行情不足" : "≤-5% 关注加仓 · ≥+5% 关注减仓",
      return5 !== null && return5 <= -5 ? "buy" : return5 !== null && return5 >= 5 ? "sell" : return5 !== null && Math.abs(return5) >= 3 ? "watch" : "none"
    ),
    trigger(
      "MA200 长期趋势",
      ma200Deviation === null ? "—" : `偏离 ${signedPercent(ma200Deviation)}`,
      ma200Deviation === null ? "不足 200 个净值日样本" : ma200Deviation >= 0 ? "基金净值在长期均线上方" : "净值跌破长期均线，暂停加仓并复查",
      ma200Deviation !== null && ma200Deviation < 0 ? "watch" : "none"
    ),
    trigger(
      "近 60 日回撤",
      signedPercent(drawdown60),
      drawdown60 === null ? "历史行情不足" : "≤-10% 进入逆向加仓观察",
      drawdown60 !== null && drawdown60 <= -10 ? "buy" : drawdown60 !== null && drawdown60 <= -6 ? "watch" : "none"
    ),
    trigger(
      "Reddit 关注度",
      attention === null ? "—" : `${Math.round(attention)} / 100`,
      attention === null ? "关注度数据暂不可用" : "只在极端情绪 + 高关注时作为确认",
      attentionFear ? "buy" : attentionGreed ? "sell" : attention !== null && attention >= 65 ? "watch" : "none"
    )
  ];
}

function scoreSignals(market, metrics) {
  const cnn = market.cnnScore;
  const vix = market.vixValue;
  const vxn = market.vxnValue;
  const putCall = market.putCallScore;
  const return5 = metrics.return5;
  const ma200Deviation = metrics.ma200Deviation;
  const drawdown60 = metrics.drawdown60;
  const ma20Deviation = metrics.ma20Deviation;
  const attention = market.attentionScore;
  const attentionFear = attention !== null && attention >= 60
    && ((cnn !== null && cnn <= 30) || (market.directionScore !== null && market.directionScore <= 30));
  const attentionGreed = attention !== null && attention >= 60
    && ((cnn !== null && cnn >= 65) || (market.directionScore !== null && market.directionScore >= 65));

  const addScore = (cnn !== null && cnn <= 20 ? 3 : cnn !== null && cnn <= 30 ? 1 : 0)
    + (vix !== null && vix >= 30 ? 2 : vix !== null && vix >= 25 ? 1 : 0)
    + (vxn !== null && vxn >= 30 ? 2 : vxn !== null && vxn >= 26 ? 1 : 0)
    + (vxn !== null && market.vxnPercentile !== null && market.vxnPercentile >= 90 ? 1 : 0)
    + (putCall !== null && putCall <= 25 ? 1 : 0)
    + (return5 !== null && return5 <= -5 ? 2 : return5 !== null && return5 <= -3 ? 1 : 0)
    + (drawdown60 !== null && drawdown60 <= -10 ? 1 : 0)
    + (ma200Deviation !== null && ma200Deviation < 0 ? 1 : 0)
    + (attentionFear ? 1 : 0);

  const trimScore = (cnn !== null && cnn >= 75 ? 3 : cnn !== null && cnn >= 65 ? 2 : cnn !== null && cnn >= 60 ? 1 : 0)
    + (vix !== null && vix <= 14 ? 2 : 0)
    + (vxn !== null && vxn <= 16 ? 2 : 0)
    + (putCall !== null && putCall >= 75 ? 1 : 0)
    + (return5 !== null && return5 >= 5 ? 2 : return5 !== null && return5 >= 3 ? 1 : 0)
    + (ma20Deviation !== null && ma20Deviation >= 8 ? 1 : 0)
    + (attentionGreed ? 1 : 0);

  return {
    addScore,
    trimScore,
    strongAdd: addScore >= 4 || (cnn !== null && cnn <= 20 && return5 !== null && return5 <= -3),
    strongTrim: trimScore >= 4 || (cnn !== null && cnn >= 75),
    pauseAdd: trimScore >= 2
  };
}

function choosePlan(market, metrics, scores) {
  if (market.qualityPublishable === false) {
    const reasonText = market.qualityReasons.length
      ? market.qualityReasons.join("；")
      : "独立来源或数据时效不足";
    return {
      status: "quality-pause",
      tone: "neutral",
      side: "hold",
      action: "观望等待",
      paceShort: "暂不操作",
      paceDetail: `情绪数据质量未过门槛：${reasonText}。暂停依据情绪加减仓，仅保留基金净值观察。`
    };
  }
  if (market.cnnScore === null && market.vixValue === null && metrics.sampleSize === 0) {
    return {
      status: "observe",
      tone: "neutral",
      side: "hold",
      action: "等待数据",
      paceShort: "暂不操作",
      paceDetail: "情绪与基金净值数据尚未到位，不生成方向性建议。"
    };
  }
  if (scores.strongTrim) {
    return {
      status: "trim",
      tone: "risk",
      side: "sell",
      action: "分批减仓",
      paceShort: "减 10%–20%",
      paceDetail: "基础仓保留，只了结部分浮盈；单次不超过持仓的 10%，最多分两批。"
    };
  }
  if (scores.strongAdd) {
    return {
      status: "add",
      tone: "safe",
      side: "buy",
      action: "分批加仓",
      paceShort: "分 2–3 批",
      paceDetail: "基础仓不动；只用计划增量资金，按 2–3 批投入，避免一次打满。"
    };
  }
  const mildAdd = scores.addScore >= 3 || (scores.addScore >= 2 && metrics.return5 !== null && metrics.return5 <= -3);
  if (mildAdd) {
    return {
      status: "add-light",
      tone: "safe",
      side: "buy",
      action: "小幅加仓",
      paceShort: "先投 1/3 增量",
      paceDetail: "先投一小批试探，若恐慌继续升温再分批补，不追单日反弹。"
    };
  }
  if (scores.pauseAdd) {
    return {
      status: "pause",
      tone: "neutral",
      side: "hold",
      action: "暂停加仓",
      paceShort: "不追高",
      paceDetail: "基础仓继续持有，增量资金暂缓；等待情绪回落或出现明确回撤。"
    };
  }
  return {
    status: "hold",
    tone: "neutral",
    side: "hold",
    action: "持有观察",
    paceShort: "基础仓不动",
    paceDetail: "维持原定投/持有计划；单日涨跌不触发操作，等待极端情绪或趋势信号。"
  };
}

function buildSummary(plan, market, metrics) {
  const changeText = metrics.latestChangePercent === null
    ? ""
    : `，日涨跌 ${signedPercent(metrics.latestChangePercent, 2)}`;
  const navText = metrics.last === null
    ? "021277 基金净值暂无"
    : `021277 最新净值 ${metrics.last.toFixed(4)}${metrics.lastDate ? `（${metrics.lastDate.slice(5)}）` : ""}${changeText}`;
  const cnnText = market.cnnScore === null ? "CNN 暂无" : `CNN ${market.cnnScore.toFixed(1)}（${market.cnnLabel}）`;
  const vxnText = market.vxnValue === null
    ? "VXN 暂无"
    : `VXN ${market.vxnValue.toFixed(2)}${market.vxnPercentile === null ? "" : `（分位 ${market.vxnPercentile.toFixed(1)}%）`}`;
  const putCallText = market.putCallScore === null
    ? "Put/Call 暂无"
    : `Put/Call ${Math.round(market.putCallScore)} 分${market.putCallFallbackLabel ? `（${market.putCallFallbackLabel}）` : ""}`;
  const vixText = market.vixValue === null ? "VIX 暂无" : `VIX ${market.vixValue.toFixed(2)}`;
  const return5Text = metrics.return5 === null ? "基金 5 日涨跌暂无" : `基金 5 日 ${signedPercent(metrics.return5)}`;
  const trendText = metrics.ma200Deviation === null
    ? "MA200 样本不足"
    : `MA200 ${metrics.ma200Deviation >= 0 ? "上方" : "下方"} ${Math.abs(metrics.ma200Deviation).toFixed(1)}%`;

  const lead = `${navText}，${cnnText}、${vxnText}、${putCallText}、${vixText}，${return5Text}，${trendText}。`;
  if (plan.status === "quality-pause") return `${lead} 情绪数据质量不足，暂停依据情绪加减仓，先观察。`;
  if (plan.status === "observe") return `${lead} 数据不足，先观察，不生成操作结论。`;
  if (plan.status === "trim") return `${lead} 情绪偏热，适合把部分浮盈分批落袋，但不做一次性清仓。`;
  if (plan.status === "add") return `${lead} 恐慌与回撤形成共振，可用增量资金分批加仓，基础仓不动。`;
  if (plan.status === "add-light") return `${lead} 已出现偏恐惧信号，先小批试探，不急着把增量资金打满。`;
  if (plan.status === "pause") return `${lead} 情绪偏热但未到强减仓阈值，暂停追高，基础仓继续持有。`;
  return `${lead} 情绪和趋势没有形成极端共振，维持长期持有与定投节奏。`;
}

function buildAdvice(plan, market) {
  const vxnSignal = market.vxnValue === null
    ? "VXN 数据恢复后再确认"
    : `VXN ≥ 30${market.vxnPercentile === null ? "" : ` 或分位 ≥ 90%`}`;
  return [
    {
      label: "现在怎么做",
      text: `${plan.action}：${plan.paceDetail}`,
      tone: plan.tone === "safe" ? "buy" : plan.tone === "risk" ? "sell" : "hold"
    },
    {
      label: "底仓",
      text: "021277 底仓继续持有；逆向操作只动计划增量资金，单次不超过增量资金的 1/3。",
      tone: "hold"
    },
    {
      label: "加仓条件",
      text: `${vxnSignal} → 先投 1/3 增量；若 CNN ≤ 30 或基金 5 日 ≤ -3%，再补第二批；不追单日反弹。`,
      tone: "buy"
    },
    {
      label: "减仓条件",
      text: "CNN ≥ 75 或 VXN ≤ 16，且基金 5 日 ≥ +5%；只减浮盈 10%–20%，不做一次性清仓。",
      tone: "sell"
    },
    {
      label: "暂停与复查",
      text: "基金净值跌破 MA200 连续 3 个净值日，或组合回撤达 12%–15%：暂停操作并复盘。",
      tone: "watch"
    }
  ];
}

export function buildLongTermPlan({ sentiment = {}, kline = [], fund = DEFAULT_FUND } = {}) {
  const market = marketSnapshot(sentiment);
  const metrics = computeIndexMetrics(kline);
  const scores = scoreSignals(market, metrics);
  const plan = choosePlan(market, metrics, scores);

  const marketShort = market.cnnScore !== null
    ? `${market.cnnLabel} ${Math.round(market.cnnScore)}`
    : market.directionScore !== null
      ? `情绪 ${Math.round(market.directionScore)}`
      : "数据不足";
  const marketDetail = [
    market.cnnScore === null ? "CNN 暂无" : `CNN ${market.cnnScore.toFixed(1)}`,
    market.vixValue === null ? "VIX 暂无" : `VIX ${market.vixValue.toFixed(2)}`,
    market.directionScore === null ? "情绪分暂无" : `情绪分 ${Math.round(market.directionScore)}`,
    market.attentionScore === null ? "关注度暂无" : `关注度 ${Math.round(market.attentionScore)}`
  ].join(" · ");

  const trendShort = metrics.ma200Deviation === null
    ? "趋势待补"
    : metrics.ma200Deviation >= 0 ? "MA200 上方" : "MA200 下方";
  const trendDetail = [
    metrics.ma200Deviation === null ? "MA200 样本不足" : `MA200 ${signedPercent(metrics.ma200Deviation)}`,
    metrics.drawdown60 === null ? "60 日回撤暂无" : `60 日回撤 ${signedPercent(metrics.drawdown60)}`,
    metrics.return5 === null ? "5 日涨跌暂无" : `5 日 ${signedPercent(metrics.return5)}`
  ].join(" · ");

  const reasons = [
    `情绪数据质量：${market.qualityScore === null ? "未评估" : `${Math.round(market.qualityScore)}/100`}${market.qualityPublishable ? "" : `，未过门槛（${market.qualityReasons.join("；")}）`}。`,
    `情绪方向：${market.cnnScore === null ? "CNN 暂无" : `CNN ${market.cnnScore.toFixed(1)}（${market.cnnLabel}）`}；${market.vxnValue === null ? "纳指 VXN 暂无" : `VXN ${market.vxnValue.toFixed(2)}（分位 ${market.vxnPercentile === null ? "—" : `${market.vxnPercentile.toFixed(1)}%`}）`}；${market.putCallScore === null ? "Put/Call 暂无" : `Put/Call ${Math.round(market.putCallScore)} 分${market.putCallFallbackLabel ? `（${market.putCallFallbackLabel}）` : ""}`}；${market.vixValue === null ? "VIX 暂无" : `VIX ${market.vixValue.toFixed(2)}`}；${market.attentionScore === null ? "Reddit 关注度暂无" : `Reddit 关注度 ${Math.round(market.attentionScore)}/100`}；${market.crowdingScore === null ? "拥挤度暂无" : `拥挤度 ${Math.round(market.crowdingScore)}/100`}。`,
    `基金净值位置：5 日 ${signedPercent(metrics.return5)}，20 日 ${signedPercent(metrics.return20)}，${metrics.ma200Deviation === null ? "MA200 样本不足" : `MA200 偏离 ${signedPercent(metrics.ma200Deviation)}`}。`,
    "执行原则：基础仓长期持有；逆向操作只使用计划增量资金，情绪极端时也只做小幅调整。"
  ];

  return {
    fundCode: fund.code,
    fundName: fund.name,
    ...plan,
    summary: buildSummary(plan, market, metrics),
    actionNote: plan.paceShort,
    marketShort,
    marketDetail,
    trendShort,
    trendDetail,
    metrics,
    scores,
    advice: buildAdvice(plan, market),
    triggers: buildTriggers(market, metrics),
    reasons,
    riskControls: [
      "单次使用计划增量资金不超过 1/3，两次操作间隔至少 5 个交易日。",
      "组合回撤达到 12%–15%，或基金净值跌破 MA200 连续 3 个净值日未收回：暂停操作并复盘。",
      "不融资、不加杠杆；不因单日涨跌改变长期计划。",
      "QDII 净值通常滞后 1 个交易日，并受汇率、额度和溢价影响；C 类先确认持有期与赎回费。"
    ],
    disclaimer: "基于公开市场情绪与基金净值趋势的规则化参考，不构成个性化投资建议；CNN/VIX 为美股全市场情绪，不代表纳指或单只基金专属信号；基金申赎与费率以基金公司公告为准。"
  };
}

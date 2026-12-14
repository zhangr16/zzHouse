const { analyzePost, hashText, normalizeText } = require("./analyzer");
const { evaluateSnapshotQuality, isPublishableSnapshot } = require("./quality");

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

function finiteOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function standardDeviation(values) {
  if (values.length < 2) return 0;
  const average = mean(values);
  return Math.sqrt(values.reduce((total, value) => total + (value - average) ** 2, 0) / values.length);
}

function zScore(value, values) {
  if (values.length < 5) return 0;
  const deviation = standardDeviation(values);
  if (!deviation) return 0;
  return (value - mean(values)) / deviation;
}

function formatAmount(amount) {
  const value = Number(amount) || 0;
  if (value >= 1000000000000) return `${(value / 1000000000000).toFixed(2)} 万亿`;
  if (value >= 100000000) return `${(value / 100000000).toFixed(0)} 亿`;
  if (value > 0) return `${(value / 10000).toFixed(0)} 万`;
  return "—";
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Shanghai"
  });
}

function tradeDateNow(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
}

function temperatureOf(score) {
  if (score >= 80) return "过热";
  if (score >= 65) return "偏热";
  if (score >= 45) return "中性";
  if (score >= 30) return "偏冷";
  return "冰冷";
}

function hotStreak(scores) {
  let streak = 0;
  for (let index = scores.length - 1; index >= 0; index -= 1) {
    if (scores[index] >= 70) streak += 1;
    else break;
  }
  return streak;
}

function preparePosts(posts) {
  const seenIds = new Set();
  const seenTexts = new Set();
  const authorCounts = new Map();
  const prepared = [];
  let spamCount = 0;
  let duplicateCount = 0;
  for (const post of posts) {
    const analysis = analyzePost(post);
    if (analysis.spam) {
      spamCount += 1;
      continue;
    }
    const textKey = normalizeText(`${post.title}|${post.content.slice(0, 100)}`);
    if ((post.id && seenIds.has(post.id)) || (textKey && seenTexts.has(textKey))) {
      duplicateCount += 1;
      continue;
    }
    const authorHash = hashText(post.authorId || post.author || post.id);
    const capKey = `${post.stockCode}:${authorHash}`;
    const authorCount = authorCounts.get(capKey) || 0;
    if (authorCount >= 3) {
      duplicateCount += 1;
      continue;
    }
    authorCounts.set(capKey, authorCount + 1);
    if (post.id) seenIds.add(post.id);
    if (textKey) seenTexts.add(textKey);
    const readWeight = Math.log1p(Math.max(0, Number(post.readCount) || 0)) * 0.35;
    const commentWeight = Math.log1p(Math.max(0, Number(post.commentCount) || 0)) * 0.55;
    prepared.push({
      ...post,
      ...analysis,
      authorHash,
      weight: 1 + readWeight + commentWeight
    });
  }
  return { prepared, spamCount, duplicateCount };
}

function buildSnapshot({
  posts,
  market,
  previousSnapshots = [],
  generatedAt = new Date(),
  stocksCovered = 0,
  requestedStocks = 0,
  qualityGates = undefined
}) {
  const { prepared, spamCount, duplicateCount } = preparePosts(posts);
  if (!prepared.length) throw new Error("no usable eastmoney posts");

  const totalWeight = prepared.reduce((total, post) => total + post.weight, 0) || 1;
  const stanceWeight = { bullish: 0, neutral: 0, bearish: 0 };
  prepared.forEach(post => { stanceWeight[post.stance] += post.weight; });
  const bullish = stanceWeight.bullish / totalWeight;
  const neutral = stanceWeight.neutral / totalWeight;
  const bearish = stanceWeight.bearish / totalWeight;
  const gubaScore = clamp(50 + (bullish - bearish) * 62, 0, 100);
  const indexChange = finiteOrNull(market?.indexChange);
  const rawBreadth = finiteOrNull(market?.breadth);
  const breadth = rawBreadth === null ? null : clamp(rawBreadth, 0, 100);
  const totalAmount = Number(market?.totalAmount) || 0;
  const limitUp = finiteOrNull(market?.limitUp);
  const limitDown = finiteOrNull(market?.limitDown);
  const limitBalance = limitUp === null || limitDown === null
    ? null
    : clamp(50 + ((limitUp - limitDown) / (limitUp + limitDown + 10)) * 50, 0, 100);
  const activity = totalAmount > 0 ? clamp((totalAmount / 1200000000000) * 100, 0, 100) : null;
  const crowdingParts = [];
  if (breadth !== null) crowdingParts.push([breadth, 0.5]);
  if (activity !== null) crowdingParts.push([activity, 0.3]);
  if (limitBalance !== null) crowdingParts.push([limitBalance, 0.2]);
  const crowdingWeight = crowdingParts.reduce((total, [, weight]) => total + weight, 0);
  const crowding = crowdingWeight
    ? clamp(crowdingParts.reduce((total, [value, weight]) => total + value * weight, 0) / crowdingWeight, 0, 100)
    : null;
  const discussionCount = prepared.length + prepared.reduce((total, post) => total + (Number(post.commentCount) || 0), 0);
  const popularityScore = clamp(50 + Math.log1p(discussionCount) * 5, 0, 100);
  const marketScore = clamp(
    50 + (indexChange ?? 0) * 8 + (breadth === null ? 0 : (breadth - 50) * 0.7),
    0,
    100
  );
  const sentimentScore = clamp(gubaScore * 0.65 + popularityScore * 0.25 + marketScore * 0.1, 0, 100);

  const history = previousSnapshots
    .filter(snapshot => snapshot?.tradeDate && snapshot?.summary)
    .filter(snapshot => isPublishableSnapshot(snapshot, { gates: qualityGates, fresh: true }))
    .sort((a, b) => String(a.tradeDate).localeCompare(String(b.tradeDate)))
    .slice(-60);
  const tradeDate = market?.tradeDate || tradeDateNow(new Date(generatedAt));
  const trend = history.map(snapshot => ({
    date: snapshot.tradeDate,
    score: round(Number(snapshot.summary.sentimentScore) || 0),
    volume: Number(snapshot.summary.mentionCount) || 0
  }));
  trend.push({ date: tradeDate, score: round(sentimentScore), volume: discussionCount });
  const previousScores = trend.slice(0, -1).map(item => item.score).slice(-20);
  const previousVolumes = trend.slice(0, -1).map(item => item.volume).slice(-20);
  const sentimentZ = zScore(sentimentScore, previousScores);
  const volumeZ = zScore(discussionCount, previousVolumes);
  const previous = history[history.length - 1] || null;
  const change = previous ? sentimentScore - (Number(previous.summary.sentimentScore) || 0) : 0;
  const percentile = previousScores.length
    ? (previousScores.filter(score => score <= sentimentScore).length / previousScores.length) * 100
    : 50;
  const persistence = hotStreak(trend.map(item => item.score));
  const mentionChange = previous?.summary?.mentionCount
    ? (discussionCount - Number(previous.summary.mentionCount)) / Number(previous.summary.mentionCount)
    : 0;

  const conditions = [
    {
      key: "sentiment-z",
      label: "情绪 Z-Score",
      value: previousScores.length < 5 ? "样本不足" : `${sentimentZ >= 0 ? "+" : ""}${sentimentZ.toFixed(2)}`,
      threshold: "≥ +2.00",
      passed: sentimentZ >= 2,
      detail: previousScores.length < 5 ? "历史样本少于 5 天，暂不构成有效信号" : "情绪温度显著高于近期均值"
    },
    {
      key: "volume-z",
      label: "讨论量 Z-Score",
      value: previousVolumes.length < 5 ? "样本不足" : `${volumeZ >= 0 ? "+" : ""}${volumeZ.toFixed(2)}`,
      threshold: "≥ +1.50",
      passed: volumeZ >= 1.5,
      detail: previousVolumes.length < 5 ? "历史讨论量样本不足" : "股吧讨论量相对近期均值明显放大"
    },
    {
      key: "crowding",
      label: "交易拥挤度",
      value: crowding === null ? "样本不足" : `${Math.round(crowding)} / 100`,
      threshold: "≥ 75",
      passed: crowding !== null && crowding >= 75,
      detail: crowding === null ? "市场宽度与成交结构均不可用" : "由市场宽度、成交额与涨跌停结构合成"
    },
    {
      key: "persistence",
      label: "极端情绪持续",
      value: `连续 ${persistence} 天`,
      threshold: "≥ 2 天",
      passed: persistence >= 2,
      detail: "情绪连续处于 70 以上的偏热区间"
    }
  ];
  const passed = conditions.filter(item => item.passed).length;
  const confidence = clamp(0.4 + Math.log1p(prepared.length) / 24 + passed * 0.08, 0.4, 0.92);
  let signal;
  if (sentimentZ >= 2.5 && crowding >= 85 && persistence >= 3) {
    signal = {
      level: "extreme-hot",
      label: "极端乐观 · 反向警惕",
      action: "降低追高仓位，回避最拥挤的方向，保留现金与防守仓",
      description: "情绪、讨论量和拥挤度同时处于极值，短线一致性过强。优先管理回撤风险，而不是继续追逐热点。"
    };
  } else if (sentimentZ >= 2 && volumeZ >= 1.5 && crowding >= 75 && persistence >= 2) {
    signal = {
      level: "caution",
      label: "偏热 · 反向谨慎",
      action: "不追高，降低杠杆与拥挤题材暴露",
      description: "情绪与讨论量同步升至高位，短线一致性偏强。更适合等待情绪回落和分歧出现，而不是继续追涨。"
    };
  } else if (sentimentZ <= -2 && volumeZ >= 1.5) {
    signal = {
      level: "fear",
      label: "偏冷 · 反向观察",
      action: "关注错杀与止跌确认，不急于一次性抄底",
      description: "恐慌表达和讨论量同步放大，市场可能进入情绪宣泄阶段。等待成交量、指数和强势股出现止跌确认。"
    };
  } else if (sentimentScore >= 65) {
    signal = {
      level: "hot",
      label: "偏热 · 保持观察",
      action: "控制追高节奏，等待情绪与价格重新匹配",
      description: "股吧情绪偏热，但尚未形成完整极值组合。适合观察拥挤度是否继续上升。"
    };
  } else if (sentimentScore <= 35) {
    signal = {
      level: "cool",
      label: "偏冷 · 保持观察",
      action: "留意恐慌后的修复机会，等待确认信号",
      description: "当前情绪偏冷，仍需等待讨论量和价格行为给出进一步确认。"
    };
  } else {
    signal = {
      level: "neutral",
      label: "中性 · 观察",
      action: "保持中性仓位，等待更清晰的极端信号",
      description: "当前情绪没有形成明显极值，反向交易的价值有限。"
    };
  }

  const themeStats = new Map();
  prepared.forEach(post => {
    post.themes.forEach(theme => {
      const current = themeStats.get(theme) || { heat: 0, bullish: 0, bearish: 0 };
      current.heat += post.weight;
      if (post.stance === "bullish") current.bullish += post.weight;
      if (post.stance === "bearish") current.bearish += post.weight;
      themeStats.set(theme, current);
    });
  });
  const maxThemeHeat = Math.max(1, ...[...themeStats.values()].map(item => item.heat));
  const previousTopics = new Map((previous?.topics || []).map(topic => [topic.name, Number(topic.heat) || 0]));
  const topics = [...themeStats.entries()]
    .map(([name, stats]) => ({
      name,
      heat: round((stats.heat / maxThemeHeat) * 100),
      change: previousTopics.size
        ? round(((stats.heat / maxThemeHeat) * 100 - (previousTopics.get(name) || 0)) / 100, 2)
        : 0,
      stance: stats.bullish > stats.bearish * 1.2 ? "bullish" : stats.bearish > stats.bullish * 1.2 ? "bearish" : "neutral"
    }))
    .sort((a, b) => b.heat - a.heat)
    .slice(0, 6);

  const items = prepared
    .slice()
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 6)
    .map(post => ({
      source: post.source === "sina-guba" ? "新浪股吧" : "东方财富股吧",
      author: post.author,
      title: post.title || post.content.slice(0, 48) || "无标题帖子",
      content: String(post.content || "").slice(0, 400),
      url: post.sourceUrl || "",
      stockCode: post.stockCode,
      stockName: post.stockName,
      readCount: Math.round(post.readCount),
      commentCount: Math.round(post.commentCount),
      publishedAt: post.publishedAt,
      metrics: `阅读 ${Math.round(post.readCount).toLocaleString("zh-CN")} · 评论 ${Math.round(post.commentCount).toLocaleString("zh-CN")}`,
      time: formatTime(post.publishedAt),
      stance: post.stance,
      heat: Math.round(clamp(50 + post.weight * 5, 50, 100))
    }));

  const topTopic = topics[0]?.name || "暂无集中主题";
  const narrative = `东方财富股吧今日纳入 ${prepared.length} 条有效样本，看多占比 ${(bullish * 100).toFixed(0)}%，看空占比 ${(bearish * 100).toFixed(0)}%。讨论最集中的方向是${topTopic}，当前情绪温度为 ${sentimentScore.toFixed(1)}，处于${temperatureOf(sentimentScore)}区间。${signal.description}`;
  const sources = [
    {
      key: "guba",
      name: "东方财富股吧",
      weight: 0.65,
      score: round(gubaScore),
      volume: prepared.length,
      change: round(mentionChange, 2),
      stance: { bullish: round(bullish, 3), neutral: round(neutral, 3), bearish: round(bearish, 3) }
    },
    {
      key: "popularity",
      name: "东方财富人气",
      weight: 0.25,
      score: round(popularityScore),
      volume: discussionCount,
      change: round(mentionChange, 2),
      stance: { bullish: round(bullish, 3), neutral: round(neutral, 3), bearish: round(bearish, 3) }
    },
    {
      key: "market",
      name: "东方财富行情",
      weight: 0.1,
      score: round(marketScore),
      volume: market?.sampleSize || 0,
      change: indexChange === null ? null : round(indexChange / 100, 3),
      stance: { bullish: 0, neutral: 1, bearish: 0 }
    }
  ];

  const uniqueStocks = new Set(prepared.map(post => String(post.stockCode || ""))).size;
  const uniqueAuthors = new Set(prepared.map(post => post.authorHash)).size;
  const sourceBreakdown = prepared.reduce((counts, post) => {
    const key = post.source || "eastmoney-guba";
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
  const snapshot = {
    tradeDate,
    generatedAt: new Date(generatedAt).toISOString(),
    mode: "live",
    summary: {
      sentimentScore: round(sentimentScore),
      temperature: temperatureOf(sentimentScore),
      percentile: Math.round(percentile),
      change: round(change),
      bullish: round(bullish, 3),
      neutral: round(neutral, 3),
      bearish: round(bearish, 3),
      mentionCount: discussionCount,
      mentionChange: round(mentionChange, 3),
      crowding: crowding === null ? null : Math.round(crowding),
      zScore: round(sentimentZ, 2),
      signal: {
        level: signal.level,
        label: signal.label,
        action: signal.action,
        confidence: round(confidence, 2),
        description: signal.description
      }
    },
    market: {
      indexName: market?.indexName || "上证指数",
      indexPrice: Number(market?.indexPrice) || null,
      indexChange: indexChange === null ? null : round(indexChange, 2),
      turnover: formatAmount(totalAmount),
      limitUp: limitUp ?? null,
      limitDown: limitDown ?? null,
      advance: finiteOrNull(market?.advance),
      decline: finiteOrNull(market?.decline),
      breadth: breadth === null ? null : round(breadth, 1),
      kline: Array.isArray(market?.kline) ? market.kline.slice(-90) : []
    },
    sources,
    signals: conditions,
    trend: trend.slice(-30),
    topics,
    items,
    narrative,
    disclaimer: "数据来自东方财富公开股吧与行情页面，仅用于市场情绪研究，不构成投资建议。请遵守数据服务条款并控制抓取频率。",
    meta: {
      provider: "eastmoney",
      stocksCovered,
      requestedStocks: requestedStocks || stocksCovered,
      uniqueStocks,
      uniqueAuthors,
      sourceBreakdown,
      postCount: prepared.length,
      spamCount,
      duplicateCount,
      historyDays: history.length
    }
  };
  snapshot.meta.quality = evaluateSnapshotQuality(snapshot, { gates: qualityGates });
  return snapshot;
}

module.exports = { buildSnapshot, tradeDateNow, formatAmount };

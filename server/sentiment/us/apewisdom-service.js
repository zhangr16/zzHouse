const APEWISDOM_URL = process.env.APEWISDOM_URL
  || "https://apewisdom.io/api/v1.0/filter/all-stocks/page/1";
const DEFAULT_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 4500;
const MIN_CHANGE_PREVIOUS_MENTIONS = 10;
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const NASDAQ_SYMBOLS = new Set([
  "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "GOOG", "META", "TSLA", "AVGO", "COST",
  "NFLX", "AMD", "ADBE", "CSCO", "PEP", "TMUS", "TXN", "AMGN", "QCOM", "INTU",
  "ISRG", "AMAT", "MU", "LRCX", "BKNG", "HON", "PANW", "KLAC", "SNPS", "CDNS",
  "MELI", "ASML", "ARM", "PLTR", "APP", "MSTR", "ABNB", "PYPL", "CRWD", "DDOG",
  "FAST", "GILD", "MDLZ", "ADP", "VRTX", "REGN", "SBUX", "CTAS", "CEG", "CHTR",
  "CSX", "DXCM", "EXC", "FTNT", "IDXX", "KDP", "KHC", "LULU", "MAR", "MRNA",
  "MNST", "ORLY", "ODFL", "PCAR", "PAYX", "ROST", "TEAM", "VRSK", "WDAY", "XEL",
  "ZS", "ALGN", "BIIB", "CPRT", "EA", "ILMN", "MDB", "OKTA", "RIVN", "ZM",
  "MRVL", "SMCI", "MCHP", "ON", "NXPI", "ADSK", "WBD", "DLTR", "EBAY", "JD"
]);

function clamp(value, min = 0, max = 100) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeRow(row) {
  const ticker = String(row?.ticker || row?.symbol || "").trim().toUpperCase();
  if (!ticker) return null;
  const mentions = Math.max(0, finiteNumber(row.mentions) ?? 0);
  const previousMentions = Math.max(
    0,
    finiteNumber(row.mentions_24h_ago ?? row.mentions24hAgo) ?? mentions
  );
  return {
    ticker,
    name: String(row.name || ticker),
    mentions,
    previousMentions,
    comparisonReliable: previousMentions >= MIN_CHANGE_PREVIOUS_MENTIONS,
    upvotes: Math.max(0, finiteNumber(row.upvotes) ?? 0),
    rank: finiteNumber(row.rank),
    previousRank: finiteNumber(row.rank_24h_ago)
  };
}

function buildAttention(rows, now) {
  const normalized = rows.map(normalizeRow).filter(Boolean);
  if (!normalized.length) throw new Error("apewisdom returned no usable rows");

  let matched = normalized.filter(row => NASDAQ_SYMBOLS.has(row.ticker));
  let scope = "nasdaq";
  if (matched.length < 5) {
    matched = normalized.slice(0, 20);
    scope = "us";
  }

  const totalMentions = matched.reduce((total, row) => total + row.mentions, 0);
  const previousMentions = matched.reduce((total, row) => total + row.previousMentions, 0);
  const totalUpvotes = matched.reduce((total, row) => total + row.upvotes, 0);
  const reliableRows = matched.filter(row => row.comparisonReliable);
  const comparisonCoverage = matched.length ? round((reliableRows.length / matched.length) * 100) / 100 : 0;
  const mentionChangePct = previousMentions > 0
    ? ((totalMentions - previousMentions) / previousMentions) * 100
    : 0;
  const top = matched
    .slice()
    .sort((a, b) => b.mentions - a.mentions)
    .slice(0, 8)
    .map(row => ({
      ...row,
      mentionChangePct: row.comparisonReliable && row.previousMentions > 0
        ? round(((row.mentions - row.previousMentions) / row.previousMentions) * 100)
        : null,
      lowSample: !row.comparisonReliable
    }));
  const topFiveMentions = top.slice(0, 5).reduce((total, row) => total + row.mentions, 0);

  const attentionScore = clamp((totalMentions / 3000) * 100);
  const accelerationScore = clamp(50 + mentionChangePct * 1.5);
  const heatScore = round(attentionScore * 0.5 + accelerationScore * 0.5);
  const concentrationScore = totalMentions > 0 ? round((topFiveMentions / totalMentions) * 100) : 0;
  const heatLabel = heatScore >= 65 ? "关注度升温" : heatScore <= 40 ? "关注度降温" : "关注度平稳";

  return {
    source: "apewisdom",
    scope,
    generatedAt: now().toISOString(),
    totalMentions,
    previousMentions,
    mentionChangePct: round(mentionChangePct),
    totalUpvotes,
    matchedSymbols: matched.length,
    reliableSymbols: reliableRows.length,
    comparisonCoverage,
    totalRows: normalized.length,
    top,
    attentionScore: round(attentionScore),
    accelerationScore: round(accelerationScore),
    concentrationScore,
    heatScore,
    heatLabel,
    changeReliable: previousMentions > 0 && comparisonCoverage >= 0.5,
    comparisonMinPreviousMentions: MIN_CHANGE_PREVIOUS_MENTIONS
  };
}

function buildSignal(attention, kline = []) {
  const rows = (Array.isArray(kline) ? kline : [])
    .filter(row => finiteNumber(row?.close) !== null);
  const last = rows.length ? rows[rows.length - 1] : null;
  const previous5 = rows.length >= 6 ? rows[rows.length - 6] : null;
  const previous20 = rows.length >= 21 ? rows[rows.length - 21] : null;
  const return5 = last && previous5
    ? ((Number(last.close) / Number(previous5.close)) - 1) * 100
    : null;
  const return20 = last && previous20
    ? ((Number(last.close) / Number(previous20.close)) - 1) * 100
    : null;
  const momentumScore = return20 === null ? 50 : clamp(50 + return20 * 4);
  const crowdingScore = round(attention.heatScore * 0.6 + momentumScore * 0.4);

  let hint = "关注度与价格动量都较平稳，保持观察。";
  if (attention.heatScore >= 65 && return5 !== null && return5 >= 3) {
    hint = "关注度升温且短期涨幅偏大，逆向提示：谨防追高。";
  } else if (attention.heatScore >= 65 && return5 !== null && return5 <= -3) {
    hint = "恐慌讨论升温，逆向提示：关注超跌反弹。";
  } else if (attention.heatScore <= 40 && return20 !== null && return20 >= 5) {
    hint = "关注度冷清但趋势偏强，谨慎追涨。";
  } else if (attention.heatScore <= 40 && return20 !== null && return20 <= -5) {
    hint = "关注度低迷且趋势偏弱，等待企稳。";
  }

  return {
    ...attention,
    momentum: {
      return5: return5 === null ? null : round(return5),
      return20: return20 === null ? null : round(return20),
      momentumScore: round(momentumScore)
    },
    crowdingScore,
    hint
  };
}

function createApeWisdomService(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const cacheTtlMs = Math.max(30000, Number(options.cacheTtlMs || DEFAULT_CACHE_TTL_MS));
  const timeoutMs = Math.max(1500, Number(options.timeoutMs || DEFAULT_TIMEOUT_MS));
  const now = options.now || (() => new Date());
  const url = options.url || APEWISDOM_URL;
  let cache = null;

  async function fetchRows() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        headers: {
          "accept": "application/json",
          "user-agent": USER_AGENT
        },
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`apewisdom HTTP ${response.status}`);
      const data = await response.json();
      const rows = Array.isArray(data?.results) ? data.results : [];
      if (!rows.length) throw new Error("apewisdom returned no rows");
      return rows;
    } finally {
      clearTimeout(timer);
    }
  }

  async function getAttention() {
    if (cache && Date.now() - cache.at < cacheTtlMs) return cache.value;
    const rows = await fetchRows();
    const value = buildAttention(rows, now);
    cache = { at: Date.now(), value };
    return value;
  }

  function diagnostics() {
    return {
      cached: Boolean(cache),
      cachedAt: cache ? new Date(cache.at).toISOString() : null
    };
  }

  return { getAttention, buildSignal, diagnostics };
}

module.exports = {
  createApeWisdomService,
  buildAttention,
  buildSignal,
  normalizeRow,
  NASDAQ_SYMBOLS,
  MIN_CHANGE_PREVIOUS_MENTIONS
};

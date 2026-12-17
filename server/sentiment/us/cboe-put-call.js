const { createCboeHistoryService, normalizeDate } = require("./cboe-history");

const CBOE_DAILY_STATS_URL = "https://www.cboe.com/markets/us/options/market-statistics/daily/";
const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 5000;
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const PUT_CALL_URLS = process.env.CBOE_PUT_CALL_URL
  ? [process.env.CBOE_PUT_CALL_URL]
  : [
    "https://cdn.cboe.com/api/global/us_indices/daily_prices/CPC_History.csv",
    "https://cdn.cboe.com/api/global/us_indices/daily_prices/CPCE_History.csv"
  ];

function createCboePutCallService(options = {}) {
  const historyService = createCboeHistoryService({
    ...options,
    source: "cboe-put-call",
    label: "CBOE Put/Call",
    unit: "ratio",
    urls: options.urls || (options.url ? [options.url] : PUT_CALL_URLS)
  });
  const fetchImpl = options.fetchImpl || fetch;
  const hasCustomHistoryUrls = Boolean(options.url || (Array.isArray(options.urls) && options.urls.length));
  const dailyPageUrls = (
    Array.isArray(options.dailyPageUrls)
      ? options.dailyPageUrls
      : [options.dailyPageUrl || process.env.CBOE_DAILY_STATS_URL || CBOE_DAILY_STATS_URL]
  ).filter(Boolean);
  const hasExplicitDailyPage = Boolean(options.dailyPageUrl || (Array.isArray(options.dailyPageUrls) && options.dailyPageUrls.length));
  const dailyFallbackEnabled = options.dailyPageFallback ?? (hasExplicitDailyPage || !hasCustomHistoryUrls);
  const cacheTtlMs = Math.max(60000, Number(options.cacheTtlMs || DEFAULT_CACHE_TTL_MS));
  const timeoutMs = Math.max(1500, Number(options.timeoutMs || DEFAULT_TIMEOUT_MS));
  let dailyCache = null;

  async function fetchDailyPage(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        headers: {
          "accept": "text/html,application/xhtml+xml",
          "user-agent": USER_AGENT,
          "referer": "https://www.cboe.com/"
        },
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`CBOE daily stats HTTP ${response.status}`);
      return await response.text();
    } finally {
      clearTimeout(timer);
    }
  }

  async function getDailyFallback() {
    if (dailyCache && Date.now() - dailyCache.at < cacheTtlMs) return dailyCache.value;
    let lastError = null;
    for (const url of dailyPageUrls) {
      try {
        const parsed = parseCboeDailyPutCallHtml(await fetchDailyPage(url));
        const value = {
          source: "cboe-put-call",
          provider: "cboe-put-call",
          label: "CBOE Put/Call",
          unit: "ratio",
          fallback: true,
          basis: "daily-page",
          value: parsed.ratio,
          rawValue: parsed.ratio,
          date: parsed.date,
          previous: null,
          change: null,
          rawPercentile: null,
          percentile: null,
          sentimentScore: parsed.sentimentScore,
          sampleSize: 0,
          url
        };
        dailyCache = { at: Date.now(), value };
        return value;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error("CBOE daily put/call unavailable");
  }

  async function getSnapshot() {
    if (!dailyFallbackEnabled) return historyService.getSnapshot();
    try {
      return await Promise.any([
        historyService.getSnapshot(),
        getDailyFallback()
      ]);
    } catch (aggregateError) {
      const errors = Array.isArray(aggregateError?.errors) ? aggregateError.errors : [];
      const historyError = errors[0];
      const dailyError = errors[1];
      throw new Error(`CBOE history: ${historyError?.message || "unavailable"}; daily page: ${dailyError?.message || "unavailable"}`);
    }
  }

  function diagnostics() {
    return {
      ...historyService.diagnostics(),
      dailyPageUrl: dailyPageUrls[0] || null,
      dailyPageCached: Boolean(dailyCache),
      dailyPageCachedAt: dailyCache ? new Date(dailyCache.at).toISOString() : null
    };
  }

  return { getSnapshot, diagnostics };
}

function clamp(value, min = 0, max = 100) {
  return Math.min(max, Math.max(min, value));
}

function putCallRatioToSentimentScore(ratio) {
  const value = Number(ratio);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(clamp(((1.1 - value) / 0.6) * 100) * 10) / 10;
}

function parseCboeDailyPutCallHtml(html) {
  const normalized = String(html || "").replace(/\\"/g, '"');
  const patterns = [
    /"TOTAL PUT\/CALL RATIO"\s*,\s*"value"\s*:\s*"([0-9]+(?:\.[0-9]+)?)"/i,
    /TOTAL PUT\/CALL RATIO<\/td>\s*<td[^>]*>\s*([0-9]+(?:\.[0-9]+)?)\s*<\/td>/i,
    /"EQUITY PUT\/CALL RATIO"\s*,\s*"value"\s*:\s*"([0-9]+(?:\.[0-9]+)?)"/i
  ];
  let ratio = null;
  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    const value = Number(match?.[1]);
    if (Number.isFinite(value) && value > 0) {
      ratio = value;
      break;
    }
  }
  if (ratio === null) throw new Error("CBOE daily put/call ratio missing");
  const dateMatch = normalized.match(/"selectedDate"\s*:\s*"(\d{4}-\d{2}-\d{2})"/i);
  return {
    ratio,
    date: normalizeDate(dateMatch?.[1]) || null,
    sentimentScore: putCallRatioToSentimentScore(ratio)
  };
}

module.exports = {
  createCboePutCallService,
  parseCboeDailyPutCallHtml,
  putCallRatioToSentimentScore,
  PUT_CALL_URLS
};

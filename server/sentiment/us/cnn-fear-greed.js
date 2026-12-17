const CNN_URL = "https://production.dataviz.cnn.io/index/fearandgreed/graphdata";
const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 4500;
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const RATING_LABELS = {
  "extreme fear": "极度恐惧",
  "fear": "恐惧",
  "neutral": "中性",
  "greed": "贪婪",
  "extreme greed": "极度贪婪"
};

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function labelFromScore(score) {
  if (score >= 75) return "极度贪婪";
  if (score >= 60) return "贪婪";
  if (score >= 40) return "中性";
  if (score >= 25) return "恐惧";
  return "极度恐惧";
}

function normalizePointDate(value) {
  if (typeof value === "number" || /^\d{10,13}$/.test(String(value || ""))) {
    const number = Number(value);
    const date = new Date(number < 100000000000 ? number * 1000 : number);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  }
  const text = String(value || "").trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? match[0] : null;
}

function orderSeriesByDate(points) {
  const dated = points.filter(point => point.date);
  if (dated.length < 2) return points;
  const byDate = new Map();
  const undated = [];
  for (const point of points) {
    if (point.date) byDate.set(point.date, point);
    else undated.push(point);
  }
  const ordered = [...byDate.values()];
  if (ordered.length >= 2 && ordered[0].date > ordered[ordered.length - 1].date) {
    ordered.reverse();
  }
  return undated.length ? [...undated, ...ordered] : ordered;
}

function normalizePutCallComponent(payload) {
  const section = payload?.put_call_options || payload?.putCallOptions || payload?.put_call;
  if (!section || typeof section !== "object") return null;
  const points = orderSeriesByDate(
    (Array.isArray(section.data) ? section.data : [])
      .map(point => ({
        date: normalizePointDate(point?.x ?? point?.date),
        value: finiteNumber(point?.y ?? point?.value ?? point?.score)
      }))
      .filter(point => point.value !== null)
  );
  const currentPoint = points[points.length - 1] || null;
  const sectionScore = finiteNumber(section.score);
  const rawCurrent = currentPoint?.value ?? null;
  const current = sectionScore ?? rawCurrent;
  if (current === null) return null;
  const rawPrevious = points.length >= 2
    ? points[points.length - 2].value
    : finiteNumber(section.previous_close);
  const values = points.slice(-252).map(point => point.value).sort((left, right) => left - right);
  const below = rawCurrent === null ? 0 : values.filter(value => value <= rawCurrent).length;
  const rawPercentile = values.length && rawCurrent !== null ? (below / values.length) * 100 : null;
  const hasSectionScore = sectionScore !== null;
  return {
    source: "cnn-put-call",
    label: "Put/Call",
    unit: hasSectionScore ? "score" : "ratio",
    fallback: true,
    value: current,
    rawValue: rawCurrent,
    rawPrevious: rawPrevious ?? null,
    rawChange: rawPrevious === undefined || rawPrevious === null || rawCurrent === null
      ? null
      : Math.round((rawCurrent - rawPrevious) * 10000) / 10000,
    date: normalizePointDate(section.timestamp) || currentPoint?.date || null,
    previous: hasSectionScore ? null : (rawPrevious ?? null),
    change: hasSectionScore
      ? null
      : rawPrevious === undefined || rawPrevious === null
        ? null
        : Math.round((current - rawPrevious) * 100) / 100,
    rawPercentile: rawPercentile === null ? null : Math.round(rawPercentile * 10) / 10,
    percentile: hasSectionScore || rawPercentile === null ? null : Math.round(rawPercentile * 10) / 10,
    sentimentScore: hasSectionScore
      ? current
      : rawPercentile === null ? null : Math.round((100 - rawPercentile) * 10) / 10,
    sampleSize: values.length
  };
}

function normalizeFearGreed(payload) {
  const current = payload?.fear_and_greed;
  const score = finiteNumber(current?.score);
  if (score === null) throw new Error("cnn fear&greed score missing");
  const rating = String(current?.rating || "").trim().toLowerCase();
  const previousClose = finiteNumber(current?.previous_close);
  const previousWeek = finiteNumber(current?.previous_1_week);
  const previousMonth = finiteNumber(current?.previous_1_month);
  const previousYear = finiteNumber(current?.previous_1_year);
  return {
    score,
    rating,
    label: RATING_LABELS[rating] || labelFromScore(score),
    timestamp: current?.timestamp || null,
    previousClose,
    previousWeek,
    previousMonth,
    previousYear,
    change: previousClose === null ? null : Math.round((score - previousClose) * 10) / 10,
    weeklyChange: previousWeek === null ? null : Math.round((score - previousWeek) * 10) / 10,
    monthlyChange: previousMonth === null ? null : Math.round((score - previousMonth) * 10) / 10,
    putCall: normalizePutCallComponent(payload)
  };
}

async function fetchWithRetry(fetchImpl, url, options, attempts = 1, timeoutMs = DEFAULT_TIMEOUT_MS) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1500, Number(timeoutMs) || DEFAULT_TIMEOUT_MS));
    try {
      const response = await fetchImpl(url, { ...options, signal: controller.signal });
      if (!response.ok) throw new Error(`cnn fear&greed HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, 800));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error("cnn fear&greed unavailable");
}

function createCnnFearGreedService(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const cacheTtlMs = Math.max(60000, Number(options.cacheTtlMs || DEFAULT_CACHE_TTL_MS));
  const timeoutMs = Math.max(1500, Number(options.timeoutMs || DEFAULT_TIMEOUT_MS));
  const attempts = Math.max(1, Number(options.attempts || 1));
  const now = options.now || (() => new Date());
  const baseUrl = options.url || CNN_URL;
  let cache = null;

  async function getFearGreed() {
    if (cache && Date.now() - cache.at < cacheTtlMs) return cache.value;
    const payload = await fetchWithRetry(fetchImpl, baseUrl, {
      headers: {
        "accept": "application/json",
        "user-agent": USER_AGENT,
        "origin": "https://www.cnn.com",
        "referer": "https://www.cnn.com/markets/fear-and-greed"
      }
    }, attempts, timeoutMs);
    const value = normalizeFearGreed(payload);
    cache = { at: Date.now(), value };
    return value;
  }

  function diagnostics() {
    return {
      cached: Boolean(cache),
      cachedAt: cache ? new Date(cache.at).toISOString() : null
    };
  }

  return { getFearGreed, diagnostics };
}

module.exports = {
  createCnnFearGreedService,
  normalizeFearGreed,
  normalizePutCallComponent,
  labelFromScore
};

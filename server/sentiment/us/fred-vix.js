const FRED_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=VIXCLS";
const CBOE_VIX_URL = process.env.CBOE_VIX_URL
  || "https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv";
const DEFAULT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 4500;
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeDate(value) {
  const text = String(value || "").trim();
  const us = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : "";
}

function parseVixCsv(text) {
  const lines = String(text || "").replace(/^\uFEFF/, "").trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error("fred vix csv has no rows");
  const headers = lines[0].split(",").map(item => item.trim().toLowerCase());
  const dateIndex = Math.max(0, headers.findIndex(item => item === "observation_date" || item === "date"));
  let valueIndex = headers.findIndex(item => item === "vixcls" || item === "close" || item === "value" || item === "last");
  if (valueIndex < 0) valueIndex = headers.length >= 5 ? 4 : 1;
  if (valueIndex === dateIndex) valueIndex = dateIndex === 0 ? 1 : 0;

  const rows = lines.slice(1)
    .map(line => {
      const columns = line.split(",");
      const date = normalizeDate(columns[dateIndex]);
      const value = finiteNumber(columns[valueIndex]);
      return date && value !== null ? { date, value } : null;
    })
    .filter(Boolean)
    .sort((left, right) => left.date.localeCompare(right.date));
  if (!rows.length) throw new Error("fred vix csv has no rows");
  return rows.filter((row, index) => index === 0 || row.date !== rows[index - 1].date);
}

function buildVixSnapshot(rows, windowSize = 252) {
  if (!rows.length) throw new Error("fred vix csv has no rows");
  const current = rows[rows.length - 1];
  const previous = rows.length >= 2 ? rows[rows.length - 2] : null;
  const previous5 = rows.length >= 6 ? rows[rows.length - 6] : null;
  const history = rows.slice(-Math.max(30, windowSize));
  const values = history.map(row => row.value).sort((a, b) => a - b);
  const below = values.filter(value => value <= current.value).length;
  const percentile = values.length ? (below / values.length) * 100 : 50;
  const sentimentScore = 100 - percentile;
  return {
    value: current.value,
    date: current.date,
    previous: previous?.value ?? null,
    change: previous ? Math.round((current.value - previous.value) * 100) / 100 : null,
    fiveDayChange: previous5 ? Math.round((current.value - previous5.value) * 100) / 100 : null,
    percentile: Math.round(percentile * 10) / 10,
    sentimentScore: Math.round(sentimentScore * 10) / 10,
    sampleSize: values.length
  };
}

async function fetchWithRetry(fetchImpl, url, options, attempts = 1, timeoutMs = DEFAULT_TIMEOUT_MS) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1500, Number(timeoutMs) || DEFAULT_TIMEOUT_MS));
    try {
      const response = await fetchImpl(url, { ...options, signal: controller.signal });
      if (!response.ok) throw new Error(`fred vix HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, 800));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error("fred vix unavailable");
}

function createFredVixService(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const cacheTtlMs = Math.max(60000, Number(options.cacheTtlMs || DEFAULT_CACHE_TTL_MS));
  const timeoutMs = Math.max(1500, Number(options.timeoutMs || DEFAULT_TIMEOUT_MS));
  const urls = (Array.isArray(options.urls) ? options.urls : [options.url || CBOE_VIX_URL, FRED_URL]).filter(Boolean);
  let cache = null;

  async function getVix() {
    if (cache && Date.now() - cache.at < cacheTtlMs) return cache.value;
    const tasks = urls.map(async url => {
      const text = await fetchWithRetry(fetchImpl, url, {
        headers: {
          "accept": "text/csv,text/plain,*/*",
          "user-agent": USER_AGENT,
          "referer": "https://www.cboe.com/"
        }
      }, 1, timeoutMs);
      const value = {
        source: /cboe/i.test(url) ? "cboe-vix" : "fred-vix",
        ...buildVixSnapshot(parseVixCsv(text))
      };
      cache = { at: Date.now(), value };
      return value;
    });
    try {
      return await Promise.any(tasks);
    } catch (aggregateError) {
      const errors = Array.isArray(aggregateError?.errors) ? aggregateError.errors : [];
      throw errors[errors.length - 1] || aggregateError || new Error("fred vix unavailable");
    }
  }

  function diagnostics() {
    return {
      cached: Boolean(cache),
      cachedAt: cache ? new Date(cache.at).toISOString() : null
    };
  }

  return { getVix, diagnostics };
}

module.exports = {
  createFredVixService,
  parseVixCsv,
  buildVixSnapshot,
  CBOE_VIX_URL,
  FRED_URL
};

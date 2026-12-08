const FRED_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=VIXCLS";
const DEFAULT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function parseVixCsv(text) {
  const rows = String(text || "")
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map(line => {
      const [date, rawValue] = line.split(",");
      const value = finiteNumber(rawValue);
      return date && value !== null ? { date, value } : null;
    })
    .filter(Boolean);
  if (!rows.length) throw new Error("fred vix csv has no rows");
  return rows;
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

async function fetchWithRetry(fetchImpl, url, options, attempts = 2) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, options);
      if (!response.ok) throw new Error(`fred vix HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, 800));
    }
  }
  throw lastError || new Error("fred vix unavailable");
}

function createFredVixService(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const cacheTtlMs = Math.max(60000, Number(options.cacheTtlMs || DEFAULT_CACHE_TTL_MS));
  const url = options.url || FRED_URL;
  let cache = null;

  async function getVix() {
    if (cache && Date.now() - cache.at < cacheTtlMs) return cache.value;
    const text = await fetchWithRetry(fetchImpl, url, {
      headers: {
        "accept": "text/csv",
        "user-agent": USER_AGENT
      }
    });
    const value = buildVixSnapshot(parseVixCsv(text));
    cache = { at: Date.now(), value };
    return value;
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
  buildVixSnapshot
};

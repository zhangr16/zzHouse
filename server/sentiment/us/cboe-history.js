const DEFAULT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 12000;
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function finiteNumber(value) {
  const number = Number(String(value ?? "").replace(/,/g, "").trim());
  return Number.isFinite(number) ? number : null;
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeDate(value) {
  const text = String(value || "").trim();
  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const us = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  return "";
}

function parseCboeHistoryCsv(text) {
  const lines = String(text || "").replace(/^\uFEFF/, "").trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error("CBOE history csv has no rows");
  const headers = lines[0].split(",").map(item => item.trim().toLowerCase());
  const dateIndex = Math.max(0, headers.findIndex(item => item === "date" || item === "observation_date"));
  let valueIndex = headers.findIndex(item => /^(close|value|last|ratio|put_call_ratio|putcallratio)$/.test(item));
  if (valueIndex < 0) valueIndex = headers.length >= 5 ? 4 : 1;
  if (valueIndex === dateIndex) valueIndex = dateIndex === 0 ? 1 : 0;

  const rows = [];
  for (const line of lines.slice(1)) {
    const columns = line.split(",");
    const date = normalizeDate(columns[dateIndex]);
    const value = finiteNumber(columns[valueIndex]);
    if (!date || value === null || value <= 0) continue;
    rows.push({ date, value });
  }
  if (!rows.length) throw new Error("CBOE history csv has no usable rows");
  rows.sort((left, right) => left.date.localeCompare(right.date));
  return rows.filter((row, index) => index === 0 || row.date !== rows[index - 1].date);
}

function buildCboeSnapshot(rows, { windowSize = 252, invert = true } = {}) {
  if (!rows.length) throw new Error("CBOE history has no rows");
  const current = rows[rows.length - 1];
  const previous = rows.length >= 2 ? rows[rows.length - 2] : null;
  const previous5 = rows.length >= 6 ? rows[rows.length - 6] : null;
  const history = rows.slice(-Math.max(30, Number(windowSize) || 252));
  const values = history.map(row => row.value).sort((a, b) => a - b);
  const below = values.filter(value => value <= current.value).length;
  const percentile = values.length ? (below / values.length) * 100 : 50;
  const sentimentScore = invert ? 100 - percentile : percentile;
  return {
    value: current.value,
    date: current.date,
    previous: previous?.value ?? null,
    change: previous ? round(current.value - previous.value) : null,
    fiveDayChange: previous5 ? round(current.value - previous5.value) : null,
    percentile: round(percentile, 1),
    sentimentScore: round(sentimentScore, 1),
    sampleSize: values.length
  };
}

async function fetchWithRetry(fetchImpl, url, options, attempts = 2, timeoutMs = DEFAULT_TIMEOUT_MS) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { ...options, signal: controller.signal });
      if (!response.ok) throw new Error(`CBOE history HTTP ${response.status}`);
      return { text: await response.text(), url };
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, 800));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error("CBOE history unavailable");
}

function createCboeHistoryService(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const cacheTtlMs = Math.max(60000, Number(options.cacheTtlMs || DEFAULT_CACHE_TTL_MS));
  const timeoutMs = Math.max(1000, Number(options.timeoutMs || DEFAULT_TIMEOUT_MS));
  const attempts = Math.max(1, Number(options.attempts || 1));
  const windowSize = Math.max(30, Number(options.windowSize || 252));
  const urls = (Array.isArray(options.urls) ? options.urls : [options.url]).filter(Boolean);
  if (!urls.length) throw new Error("CBOE history url is required");
  const source = options.source || "cboe";
  const label = options.label || source;
  const unit = options.unit || "value";
  const invert = options.invert !== false;
  let cache = null;

  async function getSnapshot() {
    if (cache && Date.now() - cache.at < cacheTtlMs) return cache.value;
    let lastError = null;
    for (const url of urls) {
      try {
        const response = await fetchWithRetry(fetchImpl, url, {
          headers: {
            "accept": "text/csv,text/plain,*/*",
            "user-agent": USER_AGENT,
            "referer": "https://www.cboe.com/"
          }
        }, attempts, timeoutMs);
        const value = {
          source,
          label,
          unit,
          ...buildCboeSnapshot(parseCboeHistoryCsv(response.text), { windowSize, invert }),
          url: response.url
        };
        cache = { at: Date.now(), value };
        return value;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error("CBOE history unavailable");
  }

  function diagnostics() {
    return {
      cached: Boolean(cache),
      cachedAt: cache ? new Date(cache.at).toISOString() : null,
      url: urls[0]
    };
  }

  return { getSnapshot, diagnostics };
}

module.exports = {
  createCboeHistoryService,
  parseCboeHistoryCsv,
  buildCboeSnapshot,
  normalizeDate
};

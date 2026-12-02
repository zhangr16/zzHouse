const fs = require("node:fs/promises");
const path = require("node:path");
const { createEastmoneyClient } = require("./client");
const { parseIndexKline, stripHtml } = require("./parser");

const INDEX_SECIDS = ["100.IXIC", "100.NDX"];
const SEARCH_CACHE_TTL = 5 * 60 * 1000;
const KLINE_CACHE_TTL = 60 * 1000;
const DEFAULT_CACHE_FILE = path.join(__dirname, "../../data/eastmoney/nasdaq-index.json");
const DEFAULT_INDEX_TIMEOUT_MS = 6000;
const DEFAULT_INDEX_DEADLINE_MS = 3000;
const DEFAULT_CACHE_MAX_AGE_HOURS = 72;
const LOCAL_STOCKS = [
  { code: "AAPL", name: "苹果", secid: "105.AAPL" },
  { code: "MSFT", name: "微软", secid: "105.MSFT" },
  { code: "NVDA", name: "英伟达", secid: "105.NVDA" },
  { code: "AMZN", name: "亚马逊", secid: "105.AMZN" },
  { code: "GOOGL", name: "谷歌A", secid: "105.GOOGL" },
  { code: "META", name: "Meta", secid: "105.META" },
  { code: "TSLA", name: "特斯拉", secid: "105.TSLA" },
  { code: "AVGO", name: "博通", secid: "105.AVGO" },
  { code: "NFLX", name: "奈飞", secid: "105.NFLX" },
  { code: "AMD", name: "超威半导体", secid: "105.AMD" },
  { code: "INTC", name: "英特尔", secid: "105.INTC" },
  { code: "QCOM", name: "高通", secid: "105.QCOM" },
  { code: "COST", name: "好市多", secid: "105.COST" },
  { code: "CSCO", name: "思科", secid: "105.CSCO" },
  { code: "ADBE", name: "Adobe", secid: "105.ADBE" },
  { code: "PEP", name: "百事", secid: "105.PEP" },
  { code: "TMUS", name: "T-Mobile", secid: "105.TMUS" },
  { code: "TXN", name: "德州仪器", secid: "105.TXN" },
  { code: "AMGN", name: "安进", secid: "105.AMGN" },
  { code: "PDD", name: "拼多多", secid: "105.PDD" },
  { code: "JD", name: "京东", secid: "105.JD" },
  { code: "BIDU", name: "百度", secid: "105.BIDU" }
];

function pick(source, keys, fallback = "") {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return fallback;
}

function normalizeQuery(value) {
  return String(value || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 30);
}

function normalizeSearchRow(row) {
  const code = String(pick(row, ["Code", "code", "SecurityCode"], "")).trim().toUpperCase();
  const name = stripHtml(pick(row, ["Name", "name", "SecurityName"], ""));
  const secid = String(pick(row, ["QuoteID", "quoteId", "QuoteId", "secid"], "")).trim();
  if (!code || !name || !/^105\.[A-Za-z0-9.\-]{1,12}$/.test(secid)) return null;
  return {
    code,
    name,
    secid,
    market: "纳斯达克"
  };
}

function extractSearchRows(payload) {
  const table = payload?.QuotationCodeTable || payload?.quotationCodeTable || payload?.data?.QuotationCodeTable;
  const rows = table?.Data ?? table?.data ?? payload?.data?.Data ?? payload?.data;
  if (Array.isArray(rows)) return rows;
  if (rows && typeof rows === "object") return Object.values(rows);
  return [];
}

function dedupeStocks(stocks) {
  const seen = new Set();
  return stocks.filter(stock => {
    if (!stock?.secid || seen.has(stock.secid)) return false;
    seen.add(stock.secid);
    return true;
  });
}

function localMatches(query) {
  const lower = query.toLowerCase();
  return LOCAL_STOCKS.filter(stock => (
    stock.code.toLowerCase().includes(lower) || stock.name.toLowerCase().includes(lower)
  ));
}

function roundHours(value) {
  return Math.round(value * 10) / 10;
}

function indexDisplayName(secid, rawName) {
  const name = stripHtml(rawName || "");
  if (secid === "100.NDX") return /100|纳指100/.test(name) ? name : "纳斯达克100";
  if (secid === "100.IXIC") return name || "纳斯达克综合指数";
  return name || "纳斯达克";
}

function withDeadline(promise, ms, message = "index fetch deadline exceeded") {
  let timer = null;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

function createNasdaqService(options = {}) {
  const indexTimeoutMs = Math.max(2000, Number(options.indexTimeoutMs || process.env.NASDAQ_INDEX_TIMEOUT_MS || DEFAULT_INDEX_TIMEOUT_MS));
  const indexDeadlineMs = Math.max(indexTimeoutMs, Number(options.indexDeadlineMs || process.env.NASDAQ_INDEX_DEADLINE_MS || DEFAULT_INDEX_DEADLINE_MS));
  const cacheMaxAgeHours = Math.max(1, Number(options.cacheMaxAgeHours || process.env.NASDAQ_CACHE_MAX_AGE_HOURS || DEFAULT_CACHE_MAX_AGE_HOURS));
  const cacheFile = options.cacheFile === undefined
    ? (process.env.NASDAQ_CACHE_FILE || null)
    : options.cacheFile;
  const client = options.client || createEastmoneyClient({ timeoutMs: indexTimeoutMs });
  const searchCache = new Map();
  const klineCache = new Map();
  let indexCache = null;
  let persistedCache = null;
  let persistedLoaded = false;
  let lastIndexError = null;
  let lastIndexErrorAt = null;

  async function loadPersistedCache() {
    if (!cacheFile) return null;
    if (persistedLoaded) return persistedCache;
    persistedLoaded = true;
    try {
      const parsed = JSON.parse(await fs.readFile(cacheFile, "utf8"));
      const at = Date.parse(parsed?.at || "");
      if (Number.isFinite(at) && Array.isArray(parsed?.value?.kline) && parsed.value.kline.length) {
        persistedCache = { at: parsed.at, value: parsed.value };
      }
    } catch {}
    return persistedCache;
  }

  async function savePersistedCache(value) {
    if (!cacheFile) return;
    const payload = { at: new Date().toISOString(), value };
    persistedCache = payload;
    persistedLoaded = true;
    try {
      await fs.mkdir(path.dirname(cacheFile), { recursive: true });
      const temporary = `${cacheFile}.tmp`;
      await fs.writeFile(temporary, `${JSON.stringify(payload)}\n`, "utf8");
      await fs.rename(temporary, cacheFile);
    } catch {}
  }

  function cachedResult(cache, range) {
    const ageHours = Math.max(0, (Date.now() - Date.parse(cache.at)) / 3600000);
    return {
      ...cache.value,
      name: indexDisplayName(cache.value.secid, cache.value.name),
      range,
      cached: true,
      cachedAt: cache.at,
      cacheAgeHours: roundHours(ageHours),
      stale: ageHours > cacheMaxAgeHours
    };
  }

  async function fetchIndexLive(range) {
    const attempts = await Promise.allSettled(INDEX_SECIDS.map(async secid => {
      const payload = await client.fetchKline(secid, range, { retries: 0, timeoutMs: indexTimeoutMs });
      const kline = parseIndexKline(payload);
      if (!kline.length) throw new Error(`${secid} kline empty`);
      return {
        secid,
        code: String(payload?.data?.code || secid.split(".")[1] || ""),
        name: indexDisplayName(secid, payload?.data?.name),
        market: "纳斯达克",
        kline
      };
    }));
    const success = attempts.find(result => result.status === "fulfilled");
    if (success) return success.value;
    const failure = attempts.find(result => result.status === "rejected");
    throw failure?.reason || new Error("index_kline_unavailable");
  }

  async function lookupSymbol(query) {
    if (!/^[A-Za-z.]{1,8}$/.test(query)) return null;
    const code = query.toUpperCase();
    const secid = `105.${code}`;
    try {
      const payload = await client.fetchKline(secid, 5, { retries: 0, timeoutMs: indexTimeoutMs });
      const name = stripHtml(payload?.data?.name || "");
      return name ? [{ code, name, secid, market: "纳斯达克" }] : null;
    } catch {
      return null;
    }
  }

  async function searchStocks(rawQuery) {
    const query = normalizeQuery(rawQuery);
    if (!query) return { results: [], source: "empty" };
    const cached = searchCache.get(query.toLowerCase());
    if (cached && Date.now() - cached.at < SEARCH_CACHE_TTL) return cached.value;

    const local = localMatches(query);
    let remote = [];
    try {
      const payload = await client.searchStocks(query);
      remote = extractSearchRows(payload).map(normalizeSearchRow).filter(Boolean);
    } catch {}

    if (!remote.length) {
      remote = (await lookupSymbol(query)) || [];
    }

    const value = {
      results: dedupeStocks([...remote, ...local]).slice(0, 12),
      source: remote.length ? "eastmoney" : local.length ? "local" : "none"
    };
    searchCache.set(query.toLowerCase(), { at: Date.now(), value });
    return value;
  }

  async function getKline(rawSecid, rawRange = 90) {
    const secid = String(rawSecid || "").trim();
    if (!/^\d{1,3}\.[A-Za-z0-9.\-]{1,12}$/.test(secid)) {
      const error = new Error("invalid_secid");
      error.statusCode = 400;
      throw error;
    }
    const range = Math.max(30, Math.min(240, Math.floor(Number(rawRange) || 90)));
    const cached = klineCache.get(secid);
    if (cached && Date.now() - cached.at < KLINE_CACHE_TTL) return { ...cached.value, range };

    const payload = await client.fetchKline(secid, range, { retries: 0, timeoutMs: indexTimeoutMs });
    const data = payload?.data;
    const kline = parseIndexKline(payload);
    if (!kline.length) {
      const error = new Error("kline_unavailable");
      error.statusCode = 502;
      throw error;
    }
    const value = {
      secid,
      code: String(data?.code || secid.split(".")[1] || ""),
      name: stripHtml(data?.name || ""),
      market: secid.startsWith("105.") ? "纳斯达克" : "美股",
      kline
    };
    klineCache.set(secid, { at: Date.now(), value });
    return { ...value, range };
  }

  async function getIndexKline(rawRange = 90) {
    const range = Math.max(30, Math.min(240, Math.floor(Number(rawRange) || 90)));
    if (indexCache && Date.now() - indexCache.at < KLINE_CACHE_TTL) {
      return { ...indexCache.value, range, cached: false };
    }

    const persisted = await loadPersistedCache();
    const fallback = persisted ? cachedResult(persisted, range) : null;
    const live = fetchIndexLive(range).then(async value => {
      indexCache = { at: Date.now(), value };
      await savePersistedCache(value).catch(() => {});
      return { ...value, range, cached: false };
    });

    if (fallback) {
      try {
        return await withDeadline(live, indexDeadlineMs);
      } catch (error) {
        lastIndexError = error;
        lastIndexErrorAt = new Date().toISOString();
        return fallback;
      }
    }

    try {
      return await live;
    } catch (error) {
      lastIndexError = error;
      lastIndexErrorAt = new Date().toISOString();
      error.statusCode = 502;
      throw error;
    }
  }

  async function diagnostics() {
    const persisted = await loadPersistedCache();
    const ageHours = persisted ? Math.max(0, (Date.now() - Date.parse(persisted.at)) / 3600000) : null;
    return {
      cacheFile: cacheFile || null,
      cache: persisted ? {
        exists: true,
        cachedAt: persisted.at,
        ageHours: roundHours(ageHours),
        stale: ageHours > cacheMaxAgeHours,
        secid: persisted.value.secid || null,
        name: persisted.value.name || null,
        points: Array.isArray(persisted.value.kline) ? persisted.value.kline.length : 0
      } : { exists: false, path: cacheFile || null },
      lastError: lastIndexError ? {
        message: lastIndexError.message || String(lastIndexError),
        at: lastIndexErrorAt
      } : null
    };
  }

  return { searchStocks, getKline, getIndexKline, diagnostics };
}

module.exports = {
  createNasdaqService,
  INDEX_SECIDS,
  LOCAL_STOCKS,
  DEFAULT_CACHE_FILE
};

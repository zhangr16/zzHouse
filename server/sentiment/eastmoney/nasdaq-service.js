const { createEastmoneyClient } = require("./client");
const { parseIndexKline, stripHtml } = require("./parser");
const { fetchNasdaqOfficialKline, INDEX_SYMBOLS } = require("../us/nasdaq-official");
const { fetchSinaUsKline } = require("../sina-us-kline");

const INDEX_SECIDS = ["100.IXIC", "100.NDX"];
const SEARCH_CACHE_TTL = 5 * 60 * 1000;
const DEFAULT_INDEX_TIMEOUT_MS = 6000;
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

function describeError(error) {
  const cause = error?.cause;
  return [error?.message || String(error), cause?.code, cause?.message].filter(Boolean).join(" / ");
}

function indexDisplayName(secid, rawName) {
  const name = stripHtml(rawName || "");
  if (secid === "100.NDX") return /100|纳指100/.test(name) ? name : "纳斯达克100";
  if (secid === "100.IXIC") return name || "纳斯达克综合指数";
  return name || "纳斯达克";
}

function createNasdaqService(options = {}) {
  const indexTimeoutMs = Math.max(2000, Number(options.indexTimeoutMs || process.env.NASDAQ_INDEX_TIMEOUT_MS || DEFAULT_INDEX_TIMEOUT_MS));
  const client = options.client || createEastmoneyClient({ timeoutMs: indexTimeoutMs });
  const officialFetcher = options.officialFetcher || fetchNasdaqOfficialKline;
  const sinaFetcher = options.sinaFetcher !== undefined
    ? options.sinaFetcher
    : (options.client ? null : fetchSinaUsKline);
  const searchCache = new Map();
  let lastIndexError = null;
  let lastIndexErrorAt = null;

  async function fetchIndexLive(range) {
    const errors = [];
    for (const secid of INDEX_SECIDS) {
      const config = INDEX_SYMBOLS[secid] || { name: indexDisplayName(secid, ""), market: "纳斯达克" };
      try {
        const payload = await client.fetchKline(secid, range, { retries: 0, timeoutMs: indexTimeoutMs });
        const kline = parseIndexKline(payload);
        if (!kline.length) throw new Error(`${secid} kline empty`);
        return {
          secid,
          code: String(payload?.data?.code || secid.split(".")[1] || ""),
          name: indexDisplayName(secid, payload?.data?.name),
          market: "纳斯达克",
          source: "eastmoney",
          kline
        };
      } catch (error) {
        errors.push(`eastmoney ${secid}: ${describeError(error)}`);
      }

      if (typeof sinaFetcher === "function") {
        try {
          const fallback = await sinaFetcher({
            secid,
            range,
            name: config.name,
            market: "纳斯达克",
            timeoutMs: indexTimeoutMs
          });
          if (!fallback?.kline?.length) throw new Error(`${secid} sina kline empty`);
          return {
            ...fallback,
            secid,
            code: fallback.code || secid.split(".")[1] || "",
            name: indexDisplayName(secid, fallback.name || config.name),
            market: "纳斯达克",
            source: fallback.source || "sina-us"
          };
        } catch (error) {
          errors.push(`sina ${secid}: ${describeError(error)}`);
        }
      }
    }

    const officialErrors = [];
    for (const secid of INDEX_SECIDS) {
      const config = INDEX_SYMBOLS[secid];
      if (!config) continue;
      try {
        const official = await officialFetcher({
          symbol: config.symbol,
          assetclass: "index",
          secid,
          range,
          name: config.name,
          market: config.market,
          timeoutMs: indexTimeoutMs
        });
        if (!official?.kline?.length) throw new Error("nasdaq official index kline empty");
        return { ...official, secid, name: indexDisplayName(secid, official.name || config.name) };
      } catch (error) {
        officialErrors.push(`${secid}: ${describeError(error)}`);
      }
    }
    throw new Error([
      ...errors,
      `nasdaq-official: ${officialErrors.join(" | ") || "unavailable"}`
    ].join("; "));
  }

  async function fetchOfficialStock(secid, range) {
    if (!secid.startsWith("105.")) throw new Error("nasdaq official fallback only supports 105 market");
    const code = secid.slice(4).toUpperCase();
    return officialFetcher({
      symbol: code,
      assetclass: "stocks",
      secid,
      range,
      name: code,
      market: "纳斯达克",
      timeoutMs: indexTimeoutMs
    });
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

    let eastmoneyError = null;
    try {
      const payload = await client.fetchKline(secid, range, { retries: 0, timeoutMs: indexTimeoutMs });
      const data = payload?.data;
      const kline = parseIndexKline(payload);
      if (!kline.length) throw new Error("kline_unavailable");
      return {
        secid,
        code: String(data?.code || secid.split(".")[1] || ""),
        name: stripHtml(data?.name || ""),
        market: secid.startsWith("105.") ? "纳斯达克" : "美股",
        source: "eastmoney",
        range,
        kline
      };
    } catch (error) {
      eastmoneyError = error;
    }

    let sinaError = null;
    if (typeof sinaFetcher === "function") {
      const localName = LOCAL_STOCKS.find(stock => stock.secid === secid)?.name || secid.slice(4).toUpperCase();
      try {
        const fallback = await sinaFetcher({
          secid,
          range,
          name: localName,
          market: secid.startsWith("105.") ? "纳斯达克" : "美股",
          timeoutMs: indexTimeoutMs
        });
        if (!fallback?.kline?.length) throw new Error("sina us stock kline empty");
        return { ...fallback, secid, range, name: fallback.name || localName };
      } catch (error) {
        sinaError = error;
      }
    }

    let officialError = null;
    try {
      const official = await fetchOfficialStock(secid, range);
      if (!official?.kline?.length) throw new Error("nasdaq official stock kline empty");
      return { ...official, secid, range };
    } catch (error) {
      officialError = error;
    }

    const error = new Error(
      [
        `eastmoney: ${describeError(eastmoneyError)}`,
        sinaError ? `sina: ${describeError(sinaError)}` : null,
        `nasdaq-official: ${describeError(officialError)}`
      ].filter(Boolean).join("; ")
    );
    error.statusCode = 502;
    throw error;
  }

  async function getIndexKline(rawRange = 90) {
    const range = Math.max(30, Math.min(240, Math.floor(Number(rawRange) || 90)));
    try {
      const value = await fetchIndexLive(range);
      return { ...value, range };
    } catch (error) {
      lastIndexError = error;
      lastIndexErrorAt = new Date().toISOString();
      error.statusCode = 502;
      throw error;
    }
  }

  async function diagnostics() {
    return {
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
  LOCAL_STOCKS
};

const { createEastmoneyClient } = require("./client");
const { parseIndexKline, stripHtml } = require("./parser");
const { fetchTencentKline } = require("../tencent-kline");
const localStocks = require("./stocks.json");

const SEARCH_CACHE_TTL = 5 * 60 * 1000;

function describeError(error) {
  const cause = error?.cause;
  return [error?.message || String(error), cause?.code, cause?.message].filter(Boolean).join(" / ");
}

function pick(source, keys, fallback = "") {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return fallback;
}

function inferSecid(code) {
  const value = String(code || "").trim();
  if (!/^\d{6}$/.test(value)) return "";
  if (/^(6|9)/.test(value)) return `1.${value}`;
  if (/^(0|2|3|4|8)/.test(value)) return `0.${value}`;
  return "";
}

function marketLabel(row, secid) {
  const name = String(pick(row, ["SecurityTypeName", "securityTypeName", "MarketName"], "")).trim();
  if (name) return name;
  const market = String(secid).split(".")[0];
  return market === "1" ? "沪市" : market === "2" ? "北交所" : "深市";
}

function normalizeSearchRow(row) {
  const code = String(pick(row, ["Code", "code", "SecurityCode"], "")).trim();
  const name = stripHtml(pick(row, ["Name", "name", "SecurityName"], ""));
  let secid = String(pick(row, ["QuoteID", "quoteId", "QuoteId", "secid"], "")).trim();
  if (!secid) secid = inferSecid(code);
  if (!/^\d{6}$/.test(code) || !name || !/^[0-2]\.\d{5,6}$/.test(secid)) return null;

  const classify = String(pick(row, ["Classify", "classify", "SecurityTypeName", "securityTypeName"], "")).toLowerCase();
  if (/index|fund|bond|hk|us|bstock|指数|基金|债券|港股|美股|期货/.test(classify)) return null;
  if (!classify && /指数/.test(name)) return null;

  return {
    code,
    name,
    secid,
    market: marketLabel(row, secid)
  };
}

function extractSearchRows(payload) {
  const table = payload?.QuotationCodeTable || payload?.quotationCodeTable || payload?.data?.QuotationCodeTable;
  const rows = table?.Data ?? table?.data ?? payload?.data?.Data ?? payload?.data;
  if (Array.isArray(rows)) return rows;
  if (rows && typeof rows === "object") return Object.values(rows);
  return [];
}

function normalizeQuery(value) {
  return String(value || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 30);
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
  return localStocks
    .filter(stock => String(stock.code).includes(lower) || String(stock.name).toLowerCase().includes(lower))
    .map(stock => ({
      code: String(stock.code),
      name: stock.name,
      secid: inferSecid(stock.code),
      market: /^6/.test(stock.code) ? "沪市" : "深市"
    }))
    .filter(stock => stock.secid);
}

function createStockService(options = {}) {
  const stockTimeoutMs = Math.max(2000, Number(options.timeoutMs || process.env.STOCK_KLINE_TIMEOUT_MS || 8000));
  const client = options.client || createEastmoneyClient({ timeoutMs: stockTimeoutMs });
  const tencentFetcher = options.tencentFetcher !== undefined
    ? options.tencentFetcher
    : (options.client ? null : fetchTencentKline);
  const searchCache = new Map();

  async function lookupByCode(query) {
    const secid = inferSecid(query);
    if (!secid) return null;
    try {
      const payload = await client.fetchKline(secid, 5);
      const data = payload?.data;
      const name = stripHtml(data?.name || "");
      return name ? [{ code: query, name, secid, market: marketLabel({}, secid) }] : null;
    } catch {
      return null;
    }
  }

  async function searchStocks(rawQuery) {
    const query = normalizeQuery(rawQuery);
    if (!query) return { results: [], source: "empty" };

    const cached = searchCache.get(query);
    if (cached && Date.now() - cached.at < SEARCH_CACHE_TTL) return cached.value;

    const local = localMatches(query);
    let remote = [];
    try {
      const payload = await client.searchStocks(query);
      remote = extractSearchRows(payload).map(normalizeSearchRow).filter(Boolean);
    } catch {}

    if (!remote.length && /^\d{6}$/.test(query)) {
      remote = (await lookupByCode(query)) || [];
    }

    const value = {
      results: dedupeStocks([...remote, ...local]).slice(0, 12),
      source: remote.length ? "eastmoney" : local.length ? "local" : "none"
    };
    searchCache.set(query, { at: Date.now(), value });
    return value;
  }

  async function getKline(rawSecid, rawRange = 90) {
    const secid = String(rawSecid || "").trim();
    if (!/^[0-2]\.\d{5,6}$/.test(secid)) {
      const error = new Error("invalid_secid");
      error.statusCode = 400;
      throw error;
    }
    const range = Math.max(30, Math.min(240, Math.floor(Number(rawRange) || 90)));

    let eastmoneyError = null;
    try {
      const payload = await client.fetchKline(secid, range, { retries: 0, timeoutMs: stockTimeoutMs });
      const data = payload?.data;
      const kline = parseIndexKline(payload);
      if (!kline.length) throw new Error("kline_unavailable");
      return {
        secid,
        code: String(data?.code || secid.split(".")[1] || ""),
        name: stripHtml(data?.name || ""),
        market: marketLabel({}, secid),
        source: "eastmoney",
        range,
        kline
      };
    } catch (error) {
      eastmoneyError = error;
    }

    let tencentError = null;
    if (typeof tencentFetcher === "function") {
      try {
        const fallback = await tencentFetcher({
          secid,
          range,
          market: marketLabel({}, secid),
          timeoutMs: stockTimeoutMs
        });
        if (!fallback?.kline?.length) throw new Error("tencent kline empty");
        return { ...fallback, secid, range };
      } catch (error) {
        tencentError = error;
      }
    }

    const error = new Error([
      `eastmoney: ${describeError(eastmoneyError)}`,
      tencentError ? `tencent: ${describeError(tencentError)}` : null
    ].filter(Boolean).join("; "));
    error.statusCode = 502;
    throw error;
  }

  return { searchStocks, getKline };
}

module.exports = { createStockService, inferSecid };

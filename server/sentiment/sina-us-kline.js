const DEFAULT_TIMEOUT_MS = 8000;
const API_URL = process.env.SINA_US_KLINE_URL
  || "https://stock.finance.sina.com.cn/usstock/api/openapi.php/US_MinKService.getDailyK";
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const INDEX_SYMBOLS = Object.freeze({
  "100.IXIC": ".IXIC",
  "100.NDX": ".NDX"
});
const INDEX_NAMES = Object.freeze({
  "100.IXIC": "纳斯达克综合指数",
  "100.NDX": "纳斯达克100"
});

function finiteNumber(value) {
  const number = Number(String(value ?? "").replace(/,/g, "").trim());
  return Number.isFinite(number) ? number : null;
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function toSinaSymbol(secid) {
  const value = String(secid || "").trim();
  if (INDEX_SYMBOLS[value]) return INDEX_SYMBOLS[value];
  const match = value.match(/^105\.([A-Za-z0-9.\-]{1,12})$/i);
  return match ? match[1].toUpperCase() : "";
}

function parseSinaUsKlinePayload(payload, { secid = "", symbol = "", name = "", market = "纳斯达克", range = 240 } = {}) {
  const rows = payload?.result?.data;
  if (!Array.isArray(rows) || !rows.length) throw new Error(`sina us kline empty for ${symbol || secid}`);

  const kline = rows
    .map(row => {
      const date = String(row?.d || "").trim();
      const close = finiteNumber(row?.c);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || close === null || close <= 0) return null;
      const open = finiteNumber(row?.o) ?? close;
      const high = finiteNumber(row?.h) ?? close;
      const low = finiteNumber(row?.l) ?? close;
      const volume = Math.max(0, finiteNumber(row?.v) ?? 0);
      const amount = Math.max(0, finiteNumber(row?.a) ?? 0);
      return { date, open, close, high, low, volume, amount, changePercent: null };
    })
    .filter(Boolean)
    .sort((left, right) => left.date.localeCompare(right.date))
    .filter((row, index, list) => index === 0 || row.date !== list[index - 1].date);

  if (!kline.length) throw new Error(`sina us kline has no usable rows for ${symbol || secid}`);
  kline.forEach((row, index) => {
    const previous = kline[index - 1];
    row.changePercent = previous?.close ? round(((row.close / previous.close) - 1) * 100) : null;
  });

  const code = secid.startsWith("105.")
    ? secid.slice(4).toUpperCase()
    : String(secid).split(".")[1] || symbol.replace(/^\./, "");
  return {
    secid,
    code,
    name: name || INDEX_NAMES[secid] || code,
    market,
    source: "sina-us",
    kline: kline.slice(-Math.max(30, Math.min(240, Number(range) || 240)))
  };
}

async function fetchSinaUsKline({
  secid,
  range = 240,
  name = "",
  market = "纳斯达克",
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch
} = {}) {
  const symbol = toSinaSymbol(secid);
  if (!symbol) throw new Error("sina us kline unsupported secid");
  const url = new URL(API_URL);
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("_", String(Date.now()));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(2000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS));
  try {
    const response = await fetchImpl(url, {
      headers: {
        "accept": "application/json, text/plain, */*",
        "referer": "https://finance.sina.com.cn/",
        "user-agent": USER_AGENT
      },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`sina us kline HTTP ${response.status}`);
    const payload = await response.json();
    const statusCode = Number(payload?.result?.status?.code);
    if (Number.isFinite(statusCode) && statusCode !== 0) {
      throw new Error(`sina us kline status ${statusCode}`);
    }
    return parseSinaUsKlinePayload(payload, { secid, symbol, name, market, range });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  API_URL,
  INDEX_SYMBOLS,
  toSinaSymbol,
  parseSinaUsKlinePayload,
  fetchSinaUsKline
};

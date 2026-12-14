const NASDAQ_API_BASE = process.env.NASDAQ_OFFICIAL_API_BASE
  || "https://api.nasdaq.com/api/quote";
const DEFAULT_TIMEOUT_MS = 8000;
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const INDEX_SYMBOLS = Object.freeze({
  "100.IXIC": { symbol: "COMP", name: "纳斯达克综合指数", market: "纳斯达克" },
  "100.NDX": { symbol: "NDX", name: "纳斯达克100", market: "纳斯达克" }
});

function finiteNumber(value) {
  const number = Number(String(value ?? "").replace(/[$,%\s,]/g, ""));
  return Number.isFinite(number) ? number : null;
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeDate(value) {
  const text = String(value || "").trim();
  const us = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? iso[0] : "";
}

function dateDaysAgo(days, now = new Date()) {
  const date = new Date(now.getTime() - Math.max(1, days) * 86400000);
  return date.toISOString().slice(0, 10);
}

function parseNasdaqHistorical(payload, { secid = "", range = 90, name = "", market = "美股" } = {}) {
  const data = payload?.data;
  const rows = data?.tradesTable?.rows;
  if (!Array.isArray(rows) || !rows.length) throw new Error("nasdaq official history empty");
  const kline = rows
    .map(row => {
      const close = finiteNumber(row?.close);
      const date = normalizeDate(row?.date);
      if (!date || close === null || close <= 0) return null;
      const volume = Math.max(0, finiteNumber(row?.volume) ?? 0);
      return {
        date,
        open: finiteNumber(row?.open) ?? close,
        close,
        high: finiteNumber(row?.high) ?? close,
        low: finiteNumber(row?.low) ?? close,
        volume,
        amount: close * volume,
        changePercent: null
      };
    })
    .filter(Boolean)
    .sort((left, right) => left.date.localeCompare(right.date));
  if (!kline.length) throw new Error("nasdaq official history has no usable rows");
  kline.forEach((row, index) => {
    const previous = kline[index - 1];
    row.changePercent = previous?.close
      ? round(((row.close / previous.close) - 1) * 100, 2)
      : null;
  });
  return {
    secid,
    code: String(data?.symbol || secid.split(".")[1] || "").trim(),
    name: name || String(data?.symbol || secid || "").trim(),
    market,
    source: "nasdaq-official",
    kline: kline.slice(-Math.max(30, Math.min(240, Number(range) || 90)))
  };
}

async function fetchNasdaqOfficialKline({
  symbol,
  assetclass = "stocks",
  secid = "",
  range = 90,
  name = "",
  market = "美股",
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
  now = () => new Date()
} = {}) {
  const normalizedSymbol = String(symbol || "").trim().toUpperCase();
  if (!/^[A-Z.]{1,12}$/.test(normalizedSymbol)) throw new Error("invalid nasdaq official symbol");
  const safeRange = Math.max(30, Math.min(240, Number(range) || 90));
  const url = new URL(`${NASDAQ_API_BASE}/${encodeURIComponent(normalizedSymbol)}/historical`);
  url.searchParams.set("assetclass", assetclass);
  url.searchParams.set("fromdate", dateDaysAgo(Math.max(180, safeRange * 2), now()));
  url.searchParams.set("limit", String(safeRange));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(2000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS));
  try {
    const response = await fetchImpl(url, {
      headers: {
        "accept": "application/json, text/plain, */*",
        "accept-language": "en-US,en;q=0.9",
        "origin": "https://www.nasdaq.com",
        "referer": "https://www.nasdaq.com/",
        "user-agent": USER_AGENT
      },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`nasdaq official HTTP ${response.status}`);
    const payload = await response.json();
    if (payload?.status?.rCode && Number(payload.status.rCode) !== 200) {
      const detail = payload?.status?.bCodeMessage?.[0]?.errorMessage || `rCode ${payload.status.rCode}`;
      throw new Error(`nasdaq official ${detail}`);
    }
    return parseNasdaqHistorical(payload, { secid, range: safeRange, name, market });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  NASDAQ_API_BASE,
  INDEX_SYMBOLS,
  parseNasdaqHistorical,
  fetchNasdaqOfficialKline,
  normalizeDate,
  dateDaysAgo
};

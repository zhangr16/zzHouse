const DEFAULT_TIMEOUT_MS = 8000;
const KLINE_URL = process.env.TENCENT_KLINE_URL || "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get";
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function finiteNumber(value) {
  const number = Number(String(value ?? "").replace(/,/g, "").trim());
  return Number.isFinite(number) ? number : null;
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function toTencentSymbol(secid) {
  const match = String(secid || "").trim().match(/^([0-2])\.(\d{5,6})$/);
  if (!match) return "";
  const market = match[1] === "1" ? "sh" : match[1] === "0" ? "sz" : "bj";
  return `${market}${match[2]}`;
}

function parseTencentKlinePayload(payload, { symbol, secid = "", name = "", market = "A股", range = 90 } = {}) {
  if (!symbol) throw new Error("tencent kline symbol is required");
  const item = payload?.data?.[symbol];
  const rows = Array.isArray(item?.qfqday) ? item.qfqday : Array.isArray(item?.day) ? item.day : [];
  if (!rows.length) throw new Error(`tencent kline empty for ${symbol}`);

  const kline = rows
    .map(row => {
      const date = String(row?.[0] || "").trim();
      const open = finiteNumber(row?.[1]);
      const close = finiteNumber(row?.[2]);
      const high = finiteNumber(row?.[3]);
      const low = finiteNumber(row?.[4]);
      const volume = finiteNumber(row?.[5]) ?? 0;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || close === null || close <= 0) return null;
      return {
        date,
        open: open ?? close,
        close,
        high: high ?? close,
        low: low ?? close,
        volume: Math.max(0, volume),
        amount: 0,
        changePercent: null
      };
    })
    .filter(Boolean)
    .sort((left, right) => left.date.localeCompare(right.date))
    .filter((row, index, list) => index === 0 || row.date !== list[index - 1].date);

  if (!kline.length) throw new Error(`tencent kline has no usable rows for ${symbol}`);
  kline.forEach((row, index) => {
    const previous = kline[index - 1];
    row.changePercent = previous?.close ? round(((row.close / previous.close) - 1) * 100) : null;
  });

  const safeRange = Math.max(1, Math.min(240, Math.floor(Number(range) || 90)));
  const quote = item?.qt?.[symbol];
  const code = String(secid).split(".")[1] || symbol.replace(/^(sh|sz|bj)/i, "");
  return {
    secid,
    code,
    name: String(quote?.[1] || name || code),
    market,
    source: "tencent",
    kline: kline.slice(-safeRange)
  };
}

async function fetchTencentKline({
  secid,
  range = 90,
  name = "",
  market = "A股",
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch
} = {}) {
  const symbol = toTencentSymbol(secid);
  if (!symbol) throw new Error("tencent kline only supports A-share secid");
  const safeRange = Math.max(1, Math.min(240, Math.floor(Number(range) || 90)));
  const url = new URL(KLINE_URL);
  url.searchParams.set("param", `${symbol},day,,,${safeRange},qfq`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(2000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS));
  try {
    const response = await fetchImpl(url, {
      headers: {
        "accept": "application/json, text/plain, */*",
        "referer": "https://gu.qq.com/",
        "user-agent": USER_AGENT
      },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`tencent kline HTTP ${response.status}`);
    const payload = await response.json();
    if (payload?.code !== undefined && Number(payload.code) !== 0) {
      throw new Error(`tencent kline ${payload?.msg || `code ${payload.code}`}`);
    }
    return parseTencentKlinePayload(payload, { symbol, secid, name, market, range: safeRange });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  KLINE_URL,
  toTencentSymbol,
  parseTencentKlinePayload,
  fetchTencentKline
};

const DEFAULT_FUND_CODE = "021277";
const FUND_PROFILES = {
  "021277": {
    name: "广发全球精选股票(QDII)C",
    type: "QDII",
    currency: "CNY"
  }
};
const DEFAULT_TIMEOUT_MS = 9000;
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function round(value, digits = 4) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeCode(value) {
  return String(value || "").trim();
}

function validateCode(code) {
  if (!/^\d{6}$/.test(code)) {
    const error = new Error("invalid_fund_code");
    error.statusCode = 400;
    throw error;
  }
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findAssignment(text, variableName) {
  const pattern = new RegExp(`var\\s+${escapeRegExp(variableName)}\\s*=\\s*`);
  const match = pattern.exec(text);
  return match ? match.index + match[0].length : -1;
}

function extractStringAssignment(text, variableName) {
  const start = findAssignment(text, variableName);
  if (start < 0) return null;
  const quote = text[start];
  if (quote !== '"' && quote !== "'") return null;
  let escaped = false;
  for (let index = start + 1; index < text.length; index += 1) {
    const character = text[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === "\\") {
      escaped = true;
      continue;
    }
    if (character === quote) {
      const literal = text.slice(start, index + 1);
      try {
        return JSON.parse(quote === '"' ? literal : `"${literal.slice(1, -1).replace(/"/g, '\\"')}"`);
      } catch {
        return literal.slice(1, -1);
      }
    }
  }
  return null;
}

function extractArrayAssignment(text, variableName) {
  const start = findAssignment(text, variableName);
  if (start < 0 || text[start] !== "[") return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === "[") depth += 1;
    if (character === "]") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, index + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function dateFromTimestamp(value) {
  const timestamp = finite(value);
  if (timestamp === null) return "";
  const date = new Date(timestamp + 8 * 60 * 60 * 1000);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function parsePingzhongData(text, { code = DEFAULT_FUND_CODE, range = 240 } = {}) {
  const trend = extractArrayAssignment(String(text || ""), "Data_netWorthTrend");
  if (!Array.isArray(trend) || !trend.length) throw new Error("fund net worth trend missing");
  const accumulated = extractArrayAssignment(String(text || ""), "Data_ACWorthTrend") || [];
  const accumulatedByTime = new Map((Array.isArray(accumulated) ? accumulated : [])
    .map(item => [finite(item?.[0]), finite(item?.[1])])
    .filter(([time, value]) => time !== null && value !== null));
  const name = extractStringAssignment(String(text || ""), "fS_name")
    || FUND_PROFILES[code]?.name
    || `基金 ${code}`;

  const rows = trend
    .map(item => {
      const time = finite(item?.x);
      const nav = finite(item?.y);
      if (time === null || nav === null) return null;
      return {
        date: dateFromTimestamp(time),
        close: nav,
        nav,
        accNav: accumulatedByTime.get(time) ?? null,
        changePercent: finite(item?.equityReturn)
      };
    })
    .filter(row => row?.date && Number.isFinite(row.nav))
    .sort((left, right) => left.date.localeCompare(right.date));

  if (!rows.length) throw new Error("fund net worth rows empty");
  rows.forEach((row, index) => {
    if (row.changePercent !== null) return;
    const previous = rows[index - 1];
    row.changePercent = previous?.nav ? round(((row.nav / previous.nav) - 1) * 100, 2) : null;
  });

  const safeRange = Math.max(30, Math.min(240, Math.floor(Number(range) || 240)));
  const kline = rows.slice(-safeRange).map(row => ({
    date: row.date,
    close: round(row.nav, 4),
    nav: round(row.nav, 4),
    accNav: round(row.accNav, 4),
    changePercent: row.changePercent
  }));
  const latest = kline[kline.length - 1];
  const profile = FUND_PROFILES[code] || {};

  return {
    source: "eastmoney-fund",
    code,
    name,
    type: profile.type || "场外基金",
    currency: profile.currency || "CNY",
    range: safeRange,
    updatedAt: new Date().toISOString(),
    latest: {
      date: latest.date,
      nav: latest.nav,
      accNav: latest.accNav,
      changePercent: latest.changePercent
    },
    kline
  };
}

function createFundService(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const timeoutMs = Math.max(2000, Number(options.timeoutMs || DEFAULT_TIMEOUT_MS));

  async function getFund(rawCode = DEFAULT_FUND_CODE, rawRange = 240) {
    const code = normalizeCode(rawCode || DEFAULT_FUND_CODE);
    validateCode(code);
    const range = Math.max(30, Math.min(240, Math.floor(Number(rawRange) || 240)));
    const url = options.url
      ? options.url.replace("{code}", encodeURIComponent(code))
      : `https://fund.eastmoney.com/pingzhongdata/${encodeURIComponent(code)}.js?v=${Date.now()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        headers: {
          "accept": "application/javascript,text/javascript,*/*;q=0.8",
          "accept-language": "zh-CN,zh;q=0.9",
          "cache-control": "no-cache",
          "pragma": "no-cache",
          "referer": `https://fund.eastmoney.com/${encodeURIComponent(code)}.html`,
          "user-agent": USER_AGENT
        },
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`eastmoney fund HTTP ${response.status}`);
      return parsePingzhongData(await response.text(), { code, range });
    } catch (error) {
      const wrapped = new Error(error?.message || String(error));
      wrapped.statusCode = error?.statusCode || 502;
      throw wrapped;
    } finally {
      clearTimeout(timer);
    }
  }

  return { getFund };
}

module.exports = {
  createFundService,
  parsePingzhongData,
  dateFromTimestamp,
  DEFAULT_FUND_CODE,
  FUND_PROFILES
};

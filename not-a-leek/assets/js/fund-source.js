const FUND_SCRIPT_BASE = "https://fund.eastmoney.com/pingzhongdata";
const FUND_PROFILES = {
  "021277": {
    name: "广发全球精选股票(QDII)C",
    type: "QDII",
    currency: "CNY"
  }
};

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

function dateFromTimestamp(value) {
  const timestamp = finite(value);
  if (timestamp === null) return "";
  const date = new Date(timestamp + 8 * 60 * 60 * 1000);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function buildSnapshot({ code, name, trend, accumulated = [], range = 240, source = "eastmoney-fund-direct" }) {
  if (!Array.isArray(trend) || !trend.length) throw new Error("东方财富基金净值数据为空");
  const accumulatedByTime = new Map((Array.isArray(accumulated) ? accumulated : [])
    .map(item => [finite(item?.[0]), finite(item?.[1])])
    .filter(([time, value]) => time !== null && value !== null));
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
  if (!rows.length) throw new Error("东方财富基金净值行为空");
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
    source,
    code,
    name: name || profile.name || `基金 ${code}`,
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

export function buildFundSnapshotFromGlobals({ code, range = 240 } = {}) {
  return buildSnapshot({
    code,
    name: window.fS_name,
    trend: window.Data_netWorthTrend,
    accumulated: window.Data_ACWorthTrend,
    range,
    source: "eastmoney-fund-direct"
  });
}

export function loadEastmoneyFundDirect({ code = "021277", range = 240, timeout = 12000 } = {}) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const url = `${FUND_SCRIPT_BASE}/${encodeURIComponent(code)}.js?v=${Date.now()}`;
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      script.remove();
    };
    const fail = message => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };
    const timer = setTimeout(() => fail("东方财富基金直连超时"), timeout);
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.src = url;
    script.onload = () => {
      if (settled) return;
      try {
        const data = buildFundSnapshotFromGlobals({ code, range });
        settled = true;
        cleanup();
        resolve(data);
      } catch (error) {
        fail(error?.message || "东方财富基金直连解析失败");
      }
    };
    script.onerror = () => fail("东方财富基金直连失败");
    document.head.appendChild(script);
  });
}

export { buildSnapshot as buildFundSnapshot, dateFromTimestamp, FUND_PROFILES };

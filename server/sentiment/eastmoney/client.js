const config = require("./config");

const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function parseJsonText(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) throw new Error("empty response");
  try {
    return JSON.parse(trimmed);
  } catch {}
  const start = trimmed.search(/[\[{]/);
  const objectEnd = trimmed.lastIndexOf("}");
  const arrayEnd = trimmed.lastIndexOf("]");
  const end = Math.max(objectEnd, arrayEnd);
  if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
  throw new Error("response is not json");
}

function createEastmoneyClient(options = {}) {
  const rateLimitMs = Math.max(200, Number(options.rateLimitMs || config.rateLimitMs));
  const timeoutMs = Math.max(1000, Number(options.timeoutMs || config.timeoutMs));
  let nextRequestAt = 0;

  async function waitForSlot() {
    const now = Date.now();
    const delay = Math.max(0, nextRequestAt - now);
    if (delay) await sleep(delay);
    nextRequestAt = Date.now() + rateLimitMs + Math.floor(Math.random() * 120);
  }

  async function requestText(url, { referer = "https://guba.eastmoney.com/", retries = 2, accept = "application/json, text/plain, */*", requestTimeoutMs } = {}) {
    let lastError;
    const effectiveTimeout = Math.max(1000, Number(requestTimeoutMs || timeoutMs));
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      await waitForSlot();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), effectiveTimeout);
      try {
        let origin = "";
        try {
          origin = new URL(referer).origin;
        } catch {}
        const jsonRequest = String(accept).includes("json");
        const response = await fetch(url, {
          headers: {
            "accept": accept,
            "accept-language": "zh-CN,zh;q=0.9",
            "cache-control": "no-cache",
            "pragma": "no-cache",
            "referer": referer,
            "user-agent": USER_AGENT,
            ...(origin ? { origin } : {}),
            ...(jsonRequest ? {
              "sec-ch-ua": '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
              "sec-ch-ua-mobile": "?0",
              "sec-ch-ua-platform": '"macOS"',
              "sec-fetch-dest": "empty",
              "sec-fetch-mode": "cors",
              "sec-fetch-site": "same-site"
            } : {})
          },
          signal: controller.signal
        });
        if (!response.ok) {
          const error = new Error(`HTTP ${response.status}`);
          error.status = response.status;
          throw error;
        }
        return await response.text();
      } catch (error) {
        lastError = error;
        if (attempt >= retries) break;
        const retryBase = error.status === 403 || error.status === 429 ? 4000 : 1400;
        await sleep(retryBase * (attempt + 1));
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError || new Error("request failed");
  }

  async function requestJson(url, options = {}) {
    return parseJsonText(await requestText(url, options));
  }

  function buildUrl(endpoint, params) {
    const url = new URL(endpoint);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    });
    return url.href;
  }

  async function fetchGubaPage(stock, { page = 1, pageSize = config.pageSize, sorttype = 1, retries = 2 } = {}) {
    const callbackName = `jQuery${Date.now()}`;
    const url = buildUrl(config.endpoints.guba, {
      code: stock.code,
      type: 0,
      page,
      ps: pageSize,
      sorttype,
      cb: callbackName,
      callback: callbackName,
      _: Date.now()
    });
    return requestJson(url, {
      referer: `https://guba.eastmoney.com/list,${stock.code}.html`,
      retries
    });
  }

  function buildGubaHtmlUrl(stock, { page = 1, variant = "default" } = {}) {
    const code = encodeURIComponent(stock.code);
    const base = config.endpoints.gubaHtml.replace("{code}", code);
    if (page <= 1) return base;
    const pageText = String(page);
    if (variant === "legacy") return base.replace(/\.html(?=\?|$)/, `_${pageText}.html`);
    return config.endpoints.gubaHtmlPage
      .replace("{code}", code)
      .replace("{page}", pageText);
  }

  async function fetchGubaHtml(stock, { page = 1, variant = "default", retries = 2 } = {}) {
    const endpoint = buildGubaHtmlUrl(stock, { page, variant });
    return requestText(endpoint, {
      referer: `https://guba.eastmoney.com/list,${stock.code}.html`,
      accept: "text/html,application/xhtml+xml",
      retries
    });
  }

  async function fetchQuote(secid = "1.000001") {
    const url = buildUrl(config.endpoints.quote, {
      ut: config.ut,
      secid,
      fltt: 2,
      invt: 2,
      fields: "f43,f47,f48,f57,f58,f170,f104,f105,f106,f107,f108"
    });
    return requestJson(url, { referer: "https://quote.eastmoney.com/", retries: 0 });
  }

  async function fetchIndexQuote(secid = "1.000001") {
    return fetchQuote(secid);
  }

  async function searchStocks(keyword) {
    const url = buildUrl(config.endpoints.stockSearch, {
      input: keyword,
      type: 14,
      count: 12,
      token: "D43BF722C8E33BDC906FB84D85E326E8",
      _: Date.now()
    });
    return requestJson(url, { referer: "https://quote.eastmoney.com/", retries: 0 });
  }

  async function fetchMarketOverview() {
    try {
      const listed = await fetchIndexList();
      const diff = listed?.data?.diff;
      const rows = Array.isArray(diff) ? diff : diff && typeof diff === "object" ? Object.values(diff) : [];
      const findRow = (market, code) => rows.find(row => String(row.f13) === String(market) && String(row.f12) === code)
        || rows.find(row => String(row.f12) === code);
      const shanghai = findRow(1, "000001");
      const shenzhen = findRow(0, "399001");
      if (shanghai && shenzhen) {
        return { shanghai: { data: shanghai }, shenzhen: { data: shenzhen } };
      }
      if (shanghai) return { shanghai: { data: shanghai } };
    } catch {}

    const [shanghai, shenzhen] = await Promise.allSettled([
      fetchIndexQuote("1.000001"),
      fetchIndexQuote("0.399001")
    ]);
    if (shanghai.status !== "fulfilled" && shenzhen.status !== "fulfilled") {
      throw shanghai.reason || shenzhen.reason || new Error("market overview failed");
    }
    return {
      shanghai: shanghai.status === "fulfilled" ? shanghai.value : null,
      shenzhen: shenzhen.status === "fulfilled" ? shenzhen.value : null
    };
  }

  async function fetchIndexList() {
    const url = buildUrl(config.endpoints.indexList, {
      ut: config.ut,
      fltt: 2,
      invt: 2,
      secids: "1.000001,0.399001",
      fields: "f2,f3,f4,f6,f12,f13,f14,f104,f105,f106,f107,f108"
    });
    return requestJson(url, { referer: "https://quote.eastmoney.com/", retries: 0 });
  }

  async function fetchKline(secid, limit = 90, options = {}) {
    const url = buildUrl(config.endpoints.indexKline, {
      secid,
      ut: config.ut,
      fields1: "f1,f2,f3,f4,f5,f6",
      fields2: "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61",
      klt: 101,
      fqt: 1,
      end: "20500101",
      lmt: Math.max(30, Math.min(240, Number(limit) || 90))
    });
    return requestJson(url, {
      referer: "https://quote.eastmoney.com/",
      retries: options.retries ?? 1,
      requestTimeoutMs: options.timeoutMs
    });
  }

  async function fetchIndexKline(limit = 90) {
    return fetchKline("1.000001", limit);
  }

  async function fetchMarketList() {
    const url = buildUrl(config.endpoints.marketList, {
      ut: config.ut,
      pn: 1,
      pz: 6000,
      po: 1,
      np: 1,
      fltt: 2,
      invt: 2,
      fid: "f3",
      fs: "m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23",
      fields: "f2,f3,f6,f12,f14"
    });
    return requestJson(url, { referer: "https://quote.eastmoney.com/center/gridlist.html" });
  }

  return {
    fetchGubaPage,
    fetchGubaHtml,
    fetchIndexQuote,
    fetchQuote,
    searchStocks,
    fetchMarketOverview,
    fetchIndexKline,
    fetchKline,
    fetchMarketList
  };
}

module.exports = { createEastmoneyClient };

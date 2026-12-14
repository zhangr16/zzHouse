const path = require("node:path");

const dataRoot = process.env.EASTMONEY_DATA_DIR
  || path.join(__dirname, "../../data/eastmoney");

module.exports = {
  dataRoot,
  stocksFile: process.env.EASTMONEY_STOCKS_FILE || path.join(__dirname, "stocks.json"),
  rateLimitMs: Number(process.env.EASTMONEY_RATE_LIMIT_MS || 450),
  timeoutMs: Number(process.env.EASTMONEY_TIMEOUT_MS || 12000),
  pageSize: Math.max(5, Math.min(50, Number(process.env.EASTMONEY_PAGE_SIZE || 30))),
  pages: Math.max(1, Math.min(5, Number(process.env.EASTMONEY_PAGES || 1))),
  stockLimit: Math.max(0, Number(process.env.EASTMONEY_STOCK_LIMIT || 0)),
  maxAgeHours: Math.max(1, Number(process.env.EASTMONEY_MAX_AGE_HOURS || 120)),
  qualityGates: {
    minCoverageRate: Math.max(0, Math.min(1, Number(process.env.EASTMONEY_MIN_COVERAGE_RATE || 0.7))),
    minStocks: Math.max(0, Number(process.env.EASTMONEY_MIN_STOCKS || 20)),
    minPosts: Math.max(0, Number(process.env.EASTMONEY_MIN_POSTS || 100)),
    minScore: Math.max(0, Math.min(100, Number(process.env.EASTMONEY_MIN_QUALITY_SCORE || 60)))
  },
  gubaFallbackEnabled: process.env.EASTMONEY_GUBA_FALLBACK !== "0",
  sinaGubaRateLimitMs: Math.max(300, Number(process.env.SINA_GUBA_RATE_LIMIT_MS || 900)),
  ut: process.env.EASTMONEY_UT || "fa5fd1943c7b386f172d6893dbfba10b",
  endpoints: {
    guba: process.env.EASTMONEY_GUBA_API || "https://gbapi.eastmoney.com/webarticlelist/api/Article/Articlelist",
    gubaHtml: process.env.EASTMONEY_GUBA_HTML || "https://guba.eastmoney.com/list,{code}.html",
    gubaHtmlPage: process.env.EASTMONEY_GUBA_HTML_PAGE || "https://guba.eastmoney.com/list,{code},f_{page}.html",
    quote: process.env.EASTMONEY_QUOTE_API || "https://push2.eastmoney.com/api/qt/stock/get",
    stockSearch: process.env.EASTMONEY_STOCK_SEARCH_API || "https://searchapi.eastmoney.com/api/suggest/get",
    indexList: process.env.EASTMONEY_INDEX_LIST_API || "https://push2.eastmoney.com/api/qt/ulist.np/get",
    indexKline: process.env.EASTMONEY_INDEX_KLINE_API || "https://push2his.eastmoney.com/api/qt/stock/kline/get",
    marketList: process.env.EASTMONEY_MARKET_LIST_API || "https://push2.eastmoney.com/api/qt/clist/get"
  }
};

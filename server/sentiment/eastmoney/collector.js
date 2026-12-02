const fs = require("node:fs/promises");
const path = require("node:path");
const config = require("./config");
const { createEastmoneyClient } = require("./client");
const { parseGubaPage, parseGubaHtml, parseMarketOverview, parseIndexKline, parseMarketList } = require("./parser");
const { buildSnapshot, tradeDateNow } = require("./aggregate");

async function readStocks(file) {
  const raw = await fs.readFile(file, "utf8");
  const stocks = JSON.parse(raw);
  if (!Array.isArray(stocks)) throw new Error("stock list must be an array");
  return stocks.filter(stock => stock?.code).map(stock => ({
    code: String(stock.code),
    name: String(stock.name || stock.code)
  }));
}

async function writeJson(file, data) {
  const temporary = `${file}.tmp`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await fs.rename(temporary, file);
}

async function readPreviousSnapshots(dailyDir, tradeDate) {
  let names = [];
  try {
    names = await fs.readdir(dailyDir);
  } catch {
    return [];
  }
  const files = names
    .filter(name => /^\d{4}-\d{2}-\d{2}\.json$/.test(name))
    .filter(name => name.slice(0, 10) < tradeDate)
    .sort()
    .slice(-60);
  const snapshots = [];
  for (const name of files) {
    try {
      snapshots.push(JSON.parse(await fs.readFile(path.join(dailyDir, name), "utf8")));
    } catch {}
  }
  return snapshots;
}

function describePayload(payload) {
  try {
    const text = typeof payload === "string" ? payload : JSON.stringify(payload);
    return String(text).replace(/\s+/g, " ").slice(0, 240);
  } catch {
    return String(payload).slice(0, 240);
  }
}

function describeError(error) {
  const cause = error?.cause;
  return [error?.message || String(error), cause?.code, cause?.message]
    .filter(Boolean)
    .join(" / ");
}

async function fetchStockPosts(client, stock, { pages, pageSize, now, logger, skipApi = false }) {
  const posts = [];
  let apiError = null;
  let lastPayload;
  let apiEmpty = false;

  if (!skipApi) {
    try {
      for (let page = 1; page <= pages; page += 1) {
        const payload = await client.fetchGubaPage(stock, { page, pageSize });
        lastPayload = payload;
        const parsed = parseGubaPage(payload, stock, now);
        posts.push(...parsed);
        if (parsed.length < pageSize) break;
      }
      if (posts.length) return { posts, source: "api", apiEmpty: false };
      apiEmpty = true;
      logger?.warn?.(`eastmoney guba ${stock.code} api returned no posts: ${describePayload(lastPayload)}`);
    } catch (error) {
      apiError = error;
      apiEmpty = true;
    }
  } else {
    apiError = new Error("api skipped after repeated empty responses");
  }

  if (typeof client.fetchGubaHtml === "function") {
    try {
      const html = await client.fetchGubaHtml(stock);
      const parsed = parseGubaHtml(html, stock, now).slice(0, Math.max(pageSize * pages, pageSize));
      if (parsed.length) return { posts: parsed, source: "html", apiEmpty };
      const linkCount = (html.match(/\/news,\d{5,6},\d+\.html/g) || []).length;
      logger?.warn?.(`eastmoney guba ${stock.code} html fallback returned no posts (${html.length} bytes, ${linkCount} news links)`);
      if (!apiError) apiError = new Error("html page returned no posts");
    } catch (error) {
      apiError = apiError
        ? new Error(`${apiError.message}; html fallback failed: ${error.message}`)
        : error;
    }
  }

  if (posts.length) return { posts, source: "api", apiEmpty: false };
  if (apiError) throw apiError;
  return { posts: [], source: "empty", apiEmpty };
}

async function collectEastmoneyOnce(options = {}) {
  const logger = options.logger || console;
  const generatedAt = options.generatedAt || new Date();
  const tradeDate = options.tradeDate || tradeDateNow(generatedAt);
  const dataRoot = options.dataRoot || config.dataRoot;
  const stocks = await readStocks(options.stocksFile || config.stocksFile);
  const stockLimit = Math.max(0, Number(options.stockLimit ?? config.stockLimit));
  const selectedStocks = stockLimit ? stocks.slice(0, stockLimit) : stocks;
  const pageSize = Math.max(5, Number(options.pageSize || config.pageSize));
  const pages = Math.max(1, Number(options.pages || config.pages));
  const client = options.client || createEastmoneyClient({
    rateLimitMs: options.rateLimitMs || config.rateLimitMs,
    timeoutMs: options.timeoutMs || config.timeoutMs
  });

  const posts = [];
  let failureStreak = 0;
  let emptyStreak = 0;
  let lastError = null;
  let apiEmptyStreak = 0;
  let skipApi = false;

  for (const stock of selectedStocks) {
    try {
      const result = await fetchStockPosts(client, stock, { pages, pageSize, now: generatedAt, logger, skipApi });
      const stockPosts = result.posts.length;
      posts.push(...result.posts);
      if (result.apiEmpty) {
        apiEmptyStreak += 1;
        if (apiEmptyStreak >= 2 && !skipApi) {
          skipApi = true;
          logger.warn?.("eastmoney guba api unavailable, switching to html-only for remaining stocks");
        }
      } else {
        apiEmptyStreak = 0;
        skipApi = false;
      }
      if (stockPosts === 0) emptyStreak += 1;
      else emptyStreak = 0;
      failureStreak = 0;
      const sourceLabel = result.source === "html" ? " (html fallback)" : "";
      logger.log?.(`eastmoney guba ${stock.code} ${stock.name}: ${stockPosts} posts${sourceLabel}`);
      if (emptyStreak >= 5) throw new Error("eastmoney guba returned no posts for 5 consecutive stocks");
    } catch (error) {
      if (error.message.includes("returned no posts for 5 consecutive stocks")) throw error;
      lastError = error;
      failureStreak += 1;
      logger.warn?.(`eastmoney guba ${stock.code} failed: ${describeError(error)}`);
      if (failureStreak >= 5) {
        throw new Error(`eastmoney guba request aborted after repeated failures: ${error.message}`);
      }
    }
  }

  if (!posts.length) throw lastError || new Error("eastmoney guba returned no posts");

  let market = {
    indexName: "上证指数",
    indexChange: 0,
    totalAmount: 0,
    advance: 0,
    decline: 0,
    limitUp: 0,
    limitDown: 0,
    breadth: 50,
    sampleSize: 0,
    tradeDate
  };
  let marketError = null;
  const quoteTask = typeof client.fetchMarketOverview === "function"
    ? client.fetchMarketOverview()
    : client.fetchIndexQuote();
  const klineTask = typeof client.fetchIndexKline === "function"
    ? client.fetchIndexKline(90)
    : Promise.resolve(null);
  const [quoteResult, marketResult, klineResult] = await Promise.allSettled([
    quoteTask,
    client.fetchMarketList(),
    klineTask
  ]);
  let quoteStats = null;
  if (quoteResult.status === "fulfilled") {
    quoteStats = parseMarketOverview(quoteResult.value);
    market = {
      ...market,
      ...quoteStats,
      tradeDate
    };
  } else {
    const quoteError = describeError(quoteResult.reason);
    marketError = `quote failed: ${quoteError}`;
    logger.warn?.(`eastmoney quote failed: ${quoteError}`);
  }
  if (marketResult.status === "fulfilled") {
    const listed = parseMarketList(marketResult.value);
    market.sampleSize = listed.sampleSize;
    if (!quoteStats?.totalAmount && !listed.sampleLimited) market.totalAmount = listed.totalAmount;
    if (!quoteStats?.advance) {
      if (!listed.sampleLimited) {
        market.advance = listed.advance;
        market.decline = listed.decline;
        market.flat = listed.flat;
        market.limitUp = listed.limitUp;
        market.limitDown = listed.limitDown;
        market.breadth = listed.breadth;
      } else {
        logger.warn?.(`eastmoney market list sample limited to ${listed.sampleSize} rows; ignoring breadth counts`);
        marketError = [marketError, `market list sample limited to ${listed.sampleSize} rows`].filter(Boolean).join("; ");
      }
    }
    market.tradeDate = tradeDate;
  } else {
    const marketListError = `market list failed: ${describeError(marketResult.reason)}`;
    marketError = [marketError, marketListError].filter(Boolean).join("; ");
    logger.warn?.(`eastmoney ${marketListError}`);
  }
  if (typeof client.fetchIndexKline === "function") {
    if (klineResult.status === "fulfilled") {
      const kline = parseIndexKline(klineResult.value);
      if (kline.length) market.kline = kline;
      else logger.warn?.("eastmoney index kline returned no rows");
    } else {
      logger.warn?.(`eastmoney index kline failed: ${describeError(klineResult.reason)}`);
    }
  }

  const rawDir = path.join(dataRoot, "raw", tradeDate);
  const dailyDir = path.join(dataRoot, "daily");
  await fs.mkdir(rawDir, { recursive: true });
  await fs.writeFile(path.join(rawDir, "posts.jsonl"), posts.map(post => JSON.stringify(post)).join("\n") + "\n", "utf8");
  await writeJson(path.join(rawDir, "market.json"), market);

  const previousSnapshots = await readPreviousSnapshots(dailyDir, tradeDate);
  const snapshot = buildSnapshot({
    posts,
    market,
    previousSnapshots,
    generatedAt,
    stocksCovered: selectedStocks.length
  });
  if (marketError) snapshot.meta.marketError = marketError;
  snapshot.meta.files = {
    rawPosts: path.relative(process.cwd(), path.join(rawDir, "posts.jsonl")),
    rawMarket: path.relative(process.cwd(), path.join(rawDir, "market.json")),
    daily: path.relative(process.cwd(), path.join(dailyDir, `${tradeDate}.json`))
  };

  const dailyFile = path.join(dailyDir, `${tradeDate}.json`);
  const latestFile = path.join(dataRoot, "latest.json");
  await writeJson(dailyFile, snapshot);
  await writeJson(latestFile, snapshot);
  return snapshot;
}

let activeCollection = null;

async function collectEastmoney(options = {}) {
  if (activeCollection) {
    const error = new Error("eastmoney collection already running");
    error.code = "COLLECTION_IN_PROGRESS";
    throw error;
  }
  activeCollection = collectEastmoneyOnce(options);
  try {
    return await activeCollection;
  } finally {
    activeCollection = null;
  }
}

function isCollectionRunning() {
  return Boolean(activeCollection);
}

module.exports = { collectEastmoney, isCollectionRunning };

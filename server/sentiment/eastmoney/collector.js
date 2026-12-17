const fs = require("node:fs/promises");
const path = require("node:path");
const config = require("./config");
const { createEastmoneyClient } = require("./client");
const { parseGubaPage, parseGubaHtml, parseMarketOverview, parseIndexKline, parseMarketList } = require("./parser");
const { buildSnapshot, tradeDateNow, formatAmount } = require("./aggregate");
const { evaluateSnapshotQuality, isPublishableSnapshot } = require("./quality");
const { createGubaFallbackChain, createDefaultGubaFallbackSources } = require("../sources/guba-fallback");
const { fetchTencentKline } = require("../tencent-kline");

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

async function readJsonFile(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
}

function buildMarketOnlySnapshot(previous, market, generatedAt, details = {}) {
  if (!previous?.summary || !previous?.market) return null;
  const kline = Array.isArray(market.kline) ? market.kline : [];
  const lastKline = kline.length ? kline[kline.length - 1] : null;
  const quotePrice = Number(market.indexPrice);
  const hasQuotePrice = Number.isFinite(quotePrice) && quotePrice > 0;
  const quoteUpdated = Boolean(details.quoteUpdated);
  if (!lastKline && !(quoteUpdated && hasQuotePrice)) return null;

  const snapshot = JSON.parse(JSON.stringify(previous));
  const previousMarket = snapshot.market || {};
  snapshot.generatedAt = generatedAt.toISOString();
  snapshot.market = {
    ...previousMarket,
    indexName: market.indexName || previousMarket.indexName || "上证指数",
    indexPrice: lastKline?.close ?? (quoteUpdated && hasQuotePrice ? quotePrice : previousMarket.indexPrice ?? null),
    indexChange: quoteUpdated && Number.isFinite(Number(market.indexChange))
      ? Number(market.indexChange)
      : (Number.isFinite(Number(previousMarket.indexChange)) ? Number(previousMarket.indexChange) : null),
    turnover: quoteUpdated && Number(market.totalAmount) > 0 ? formatAmount(market.totalAmount) : previousMarket.turnover,
    kline: kline.length ? kline.slice(-90) : (previousMarket.kline || [])
  };
  snapshot.meta = {
    ...(snapshot.meta || {}),
    marketOnly: true,
    staleSentiment: true,
    sentimentTradeDate: snapshot.tradeDate || null,
    marketTradeDate: lastKline?.date || snapshot.meta?.marketTradeDate || null,
    marketUpdatedAt: generatedAt.toISOString(),
    collectionError: details.error || null
  };
  if (details.marketError) snapshot.meta.marketError = details.marketError;
  return snapshot;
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

function shanghaiDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function backfillParseAnchor(tradeDate) {
  return new Date(`${tradeDate.slice(0, 4)}-01-01T12:00:00+08:00`);
}

function normalizeBackfillDate(value) {
  const text = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error(`invalid date: ${text || "(empty)"}`);
  const date = new Date(`${text}T12:00:00+08:00`);
  if (Number.isNaN(date.getTime()) || shanghaiDateKey(date) !== text) throw new Error(`invalid date: ${text}`);
  return text;
}

async function readDailySnapshots(dailyDir) {
  let names = [];
  try {
    names = await fs.readdir(dailyDir);
  } catch {
    return [];
  }
  const snapshots = [];
  for (const name of names.filter(item => /^\d{4}-\d{2}-\d{2}\.json$/.test(item)).sort()) {
    try {
      const snapshot = JSON.parse(await fs.readFile(path.join(dailyDir, name), "utf8"));
      if (snapshot?.tradeDate && snapshot?.summary) snapshots.push(snapshot);
    } catch {}
  }
  return snapshots.sort((left, right) => String(left.tradeDate).localeCompare(String(right.tradeDate)));
}

async function publishBackfillSnapshots(dataRoot, logger, options = {}) {
  const dailyDir = path.join(dataRoot, "daily");
  const snapshots = await readDailySnapshots(dailyDir);
  const latestFile = path.join(dataRoot, "latest.json");
  const seedFile = path.join(dataRoot, "seed.json");
  const current = await readJsonFile(latestFile);
  const qualityGates = options.qualityGates || config.qualityGates;
  const eligible = snapshots
    .filter(snapshot => isPublishableSnapshot(snapshot, { gates: qualityGates, fresh: true }))
    .map(snapshot => {
      snapshot.meta = snapshot.meta || {};
      snapshot.meta.quality = evaluateSnapshotQuality(snapshot, { gates: qualityGates });
      return snapshot;
    });
  const latestDaily = eligible[eligible.length - 1] || null;
  const currentPublishable = isPublishableSnapshot(current, { gates: qualityGates, fresh: true });
  const useDaily = latestDaily && (!currentPublishable || String(latestDaily.tradeDate) > String(current.tradeDate || ""));
  const published = useDaily ? JSON.parse(JSON.stringify(latestDaily)) : current;
  if (!published || !isPublishableSnapshot(published, { gates: qualityGates, fresh: true })) return null;

  const trendMap = new Map();
  for (const snapshot of eligible) {
    trendMap.set(String(snapshot.tradeDate), {
      date: String(snapshot.tradeDate),
      score: Math.round(Number(snapshot.summary?.sentimentScore) || 0),
      volume: Number(snapshot.summary?.mentionCount) || 0
    });
  }
  published.trend = [...trendMap.values()]
    .filter(item => item?.date)
    .sort((left, right) => String(left.date).localeCompare(String(right.date)))
    .slice(-30);
  published.meta = {
    ...(published.meta || {}),
    backfillHistoryUpdatedAt: new Date().toISOString(),
    published: true
  };
  published.meta.quality = evaluateSnapshotQuality(published, { gates: qualityGates });

  await writeJson(latestFile, published);
  if (published.meta.quality.seedEligible) {
    await writeJson(seedFile, published);
    logger?.log?.(`eastmoney backfill published: latest ${published.tradeDate}, seed synced`);
  } else {
    logger?.warn?.(`eastmoney backfill published latest ${published.tradeDate}, seed kept unchanged (low quality)`);
  }
  return published;
}

async function fetchIndexKlineRows(client, { limit = 90, fallbackFetcher = null, timeoutMs = 8000 } = {}) {
  let primaryError = null;
  if (typeof client?.fetchIndexKline === "function") {
    try {
      const kline = parseIndexKline(await client.fetchIndexKline(limit));
      if (kline.length) return { kline, source: "eastmoney" };
      primaryError = new Error("eastmoney index kline returned no rows");
    } catch (error) {
      primaryError = error;
    }
  } else {
    primaryError = new Error("eastmoney index kline unavailable");
  }

  if (typeof fallbackFetcher === "function") {
    try {
      const fallback = await fallbackFetcher({
        secid: "1.000001",
        range: limit,
        name: "上证指数",
        market: "沪市",
        timeoutMs
      });
      if (!fallback?.kline?.length) throw new Error("tencent index kline empty");
      return { kline: fallback.kline, source: fallback.source || "tencent" };
    } catch (error) {
      throw new Error(`eastmoney: ${describeError(primaryError)}; tencent: ${describeError(error)}`);
    }
  }

  throw primaryError || new Error("index kline unavailable");
}

async function fetchBackfillMarket(client, tradeDate, logger, fallbackFetcher = null) {
  const market = {
    indexName: "上证指数",
    indexPrice: null,
    indexChange: 0,
    totalAmount: 0,
    advance: 0,
    decline: 0,
    limitUp: 0,
    limitDown: 0,
    breadth: 50,
    sampleSize: 0,
    tradeDate,
    kline: []
  };
  try {
    const { kline } = await fetchIndexKlineRows(client, { limit: 240, fallbackFetcher });
    const index = kline.findIndex(row => row.date === tradeDate);
    if (index < 0) {
      return { market, partial: true, error: `${tradeDate} 没有指数行情，可能不是交易日` };
    }
    const row = kline[index];
    return {
      market: {
        ...market,
        indexPrice: row.close,
        indexChange: row.changePercent,
        totalAmount: row.amount,
        kline: kline.slice(0, index + 1).slice(-90)
      },
      partial: true,
      error: null
    };
  } catch (error) {
    logger?.warn?.(`eastmoney backfill ${tradeDate} market failed: ${describeError(error)}`);
    return { market, partial: true, error: describeError(error) };
  }
}

async function fetchBackfillStockPosts(client, stock, { tradeDate, pageSize, maxPages, sorttype, logger, parseNow }) {
  const posts = [];
  let pagesFetched = 0;
  let rowsSeen = 0;
  for (let page = 1; page <= maxPages; page += 1) {
    let payload;
    try {
      payload = await client.fetchGubaPage(stock, { page, pageSize, sorttype, retries: 1 });
    } catch (error) {
      if (posts.length) {
        logger?.warn?.(`eastmoney backfill ${stock.code} stopped at page ${page}: ${describeError(error)}`);
        break;
      }
      throw error;
    }
    pagesFetched = page;
    const rows = parseGubaPage(payload, stock, parseNow);
    if (!rows.length) {
      if (page === 1) logger?.warn?.(`eastmoney backfill ${stock.code} sorttype=${sorttype} page 1 empty: ${describePayload(payload)}`);
      break;
    }
    rowsSeen += rows.length;
    const targetPosts = rows.filter(post => shanghaiDateKey(post.publishedAt) === tradeDate);
    posts.push(...targetPosts);
    const dateKeys = rows.map(post => shanghaiDateKey(post.publishedAt)).filter(Boolean).sort();
    const newestDate = dateKeys[dateKeys.length - 1];
    if (newestDate && newestDate < tradeDate) break;
    if (rows.length < pageSize) break;
  }
  return { posts, pagesFetched, rowsSeen };
}

async function fetchBackfillHtmlPosts(client, stock, { tradeDate, maxPages, logger }) {
  const posts = [];
  const seenIds = new Set();
  let pagesFetched = 0;
  let rowsSeen = 0;
  let lastHtml = "";
  let lastError = null;
  const parseNow = backfillParseAnchor(tradeDate);

  for (let page = 1; page <= maxPages; page += 1) {
    const variants = page === 1 ? ["default"] : ["default", "legacy"];
    let selectedRows = null;
    let selectedNewRows = null;

    for (const variant of variants) {
      try {
        const html = await client.fetchGubaHtml(stock, { page, variant, retries: page === 1 ? 1 : 0 });
        pagesFetched += 1;
        lastHtml = html;
        const rows = parseGubaHtml(html, stock, parseNow);
        const newRows = rows.filter(row => !seenIds.has(row.id));
        if (newRows.length) {
          selectedRows = rows;
          selectedNewRows = newRows;
          break;
        }
      } catch (error) {
        lastError = error;
      }
    }

    if (!selectedRows?.length) {
      if (page === 1) {
        const detail = lastError
          ? describeError(lastError)
          : `${String(lastHtml || "").length} bytes${isGubaBlocked(lastHtml) ? ", identity verification page" : ""}`;
        logger?.warn?.(`eastmoney backfill ${stock.code} html page 1 empty: ${detail}`);
      }
      break;
    }

    selectedRows.forEach(row => seenIds.add(row.id));
    rowsSeen += selectedNewRows.length;
    const targetPosts = selectedNewRows.filter(post => shanghaiDateKey(post.publishedAt) === tradeDate);
    posts.push(...targetPosts);
    const dateKeys = selectedRows.map(post => shanghaiDateKey(post.publishedAt)).filter(Boolean).sort();
    const oldestDate = dateKeys[0];
    if (oldestDate && oldestDate < tradeDate) break;
  }

  return { posts, pagesFetched, rowsSeen };
}

function mergeBackfillPosts(posts) {
  const seen = new Set();
  return posts.filter(post => {
    const key = post.id || post.sourceUrl || `${post.stockCode}-${post.publishedAt}-${post.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function collectEastmoneyBackfill(options = {}) {
  const logger = options.logger || console;
  const dataRoot = options.dataRoot || config.dataRoot;
  const dates = [...new Set((Array.isArray(options.dates) ? options.dates : [options.date])
    .map(normalizeBackfillDate))].sort();
  if (!dates.length) throw new Error("at least one backfill date is required");

  const stocks = await readStocks(options.stocksFile || config.stocksFile);
  const stockLimit = Math.max(0, Number(options.stockLimit ?? 0));
  const selectedStocks = stockLimit ? stocks.slice(0, stockLimit) : stocks;
  const pageSize = Math.max(5, Math.min(50, Number(options.pageSize || 50)));
  const maxPages = Math.max(1, Math.min(100, Number(options.maxPages || 20)));
  const configuredSorttype = options.sorttype === undefined || options.sorttype === null
    ? null
    : Number(options.sorttype);
  const sorttype = Number.isFinite(configuredSorttype) ? configuredSorttype : null;
  const failureCooldownMs = Math.max(0, Number(options.failureCooldownMs ?? 8000));
  const pause = options.pause || (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const client = options.client || createEastmoneyClient({
    rateLimitMs: options.rateLimitMs || config.rateLimitMs,
    timeoutMs: options.timeoutMs || config.timeoutMs
  });
  const qualityGates = options.qualityGates || config.qualityGates;
  const indexFallbackFetcher = options.tencentIndexFetcher !== undefined
    ? options.tencentIndexFetcher
    : (options.client ? null : fetchTencentKline);
  const results = [];

  for (const tradeDate of dates) {
    logger.log?.(`eastmoney backfill start: ${tradeDate}`);
    const marketResult = await fetchBackfillMarket(client, tradeDate, logger, indexFallbackFetcher);
    const posts = [];
    let coveredStocks = 0;
    let failedStocks = 0;
    let pagesFetched = 0;
    let failureStreak = 0;
    let apiEmptyStreak = 0;
    let apiDisabled = false;
    let htmlFallbackStocks = 0;

    const noteFailure = async () => {
      failureStreak += 1;
      if (failureStreak >= 5) {
        failureStreak = 0;
        if (failureCooldownMs) await pause(failureCooldownMs);
      }
    };

    for (const stock of selectedStocks) {
      let apiResult = { posts: [], pagesFetched: 0, rowsSeen: 0 };
      let apiError = null;

      if (!apiDisabled) {
        try {
          for (const candidate of sorttype === null ? [1, 0] : [sorttype]) {
            const attempt = await fetchBackfillStockPosts(client, stock, {
              tradeDate,
              pageSize,
              maxPages,
              sorttype: candidate,
              logger,
              parseNow: backfillParseAnchor(tradeDate)
            });
            pagesFetched += attempt.pagesFetched;
            apiResult = attempt;
            if (attempt.posts.length || attempt.rowsSeen) break;
          }
        } catch (error) {
          apiError = error;
          logger.warn?.(`eastmoney backfill ${tradeDate} ${stock.code} api failed: ${describeError(error)}`);
          await noteFailure();
        }

        if (apiResult.rowsSeen) {
          apiEmptyStreak = 0;
        } else {
          apiEmptyStreak += 1;
          if (apiEmptyStreak >= 3) {
            apiDisabled = true;
            logger.warn?.("eastmoney backfill json api unavailable; switching to html-only for remaining stocks");
          }
        }
      }

      let htmlResult = { posts: [], pagesFetched: 0, rowsSeen: 0 };
      if (!apiResult.posts.length && typeof client.fetchGubaHtml === "function") {
        try {
          htmlResult = await fetchBackfillHtmlPosts(client, stock, { tradeDate, maxPages, logger });
          pagesFetched += htmlResult.pagesFetched;
          if (htmlResult.rowsSeen) htmlFallbackStocks += 1;
        } catch (error) {
          logger.warn?.(`eastmoney backfill ${tradeDate} ${stock.code} html failed: ${describeError(error)}`);
          await noteFailure();
        }
      }

      const stockPosts = mergeBackfillPosts([...apiResult.posts, ...htmlResult.posts]);
      if (stockPosts.length) {
        posts.push(...stockPosts);
        coveredStocks += 1;
        failureStreak = 0;
        const source = apiResult.posts.length && htmlResult.posts.length
          ? "api+html"
          : (apiResult.posts.length ? "api" : "html");
        logger.log?.(`eastmoney backfill ${tradeDate} ${stock.code} ${stock.name}: ${stockPosts.length} posts (${source})`);
      } else {
        failedStocks += 1;
        if (apiError) logger.warn?.(`eastmoney backfill ${tradeDate} ${stock.code} failed: ${describeError(apiError)}`);
      }
    }

    if (!posts.length) {
      results.push({
        tradeDate,
        ok: false,
        error: marketResult.error || "没有找到目标日期帖子",
        pagesFetched,
        coveredStocks,
        failedStocks
      });
      logger.warn?.(`eastmoney backfill ${tradeDate}: no posts`);
      continue;
    }

    const rawDir = path.join(dataRoot, "raw", tradeDate);
    const dailyDir = path.join(dataRoot, "daily");
    await fs.mkdir(rawDir, { recursive: true });
    await fs.writeFile(path.join(rawDir, "posts.jsonl"), posts.map(post => JSON.stringify(post)).join("\n") + "\n", "utf8");
    await writeJson(path.join(rawDir, "market.json"), marketResult.market);

    const generatedAt = new Date();
    const previousSnapshots = await readPreviousSnapshots(dailyDir, tradeDate);
    const snapshot = buildSnapshot({
      posts,
      market: marketResult.market,
      previousSnapshots,
      generatedAt,
      stocksCovered: coveredStocks,
      requestedStocks: selectedStocks.length,
      qualityGates
    });
    snapshot.meta = {
      ...snapshot.meta,
      backfill: true,
      backfillSource: "eastmoney-guba-paged",
      requestedStocks: selectedStocks.length,
      coveredStocks,
      failedStocks,
      partial: failedStocks > 0,
      pagesFetched,
      htmlFallbackStocks,
      apiUnavailable: apiDisabled,
      marketDataPartial: marketResult.partial,
      marketError: marketResult.error,
      sentimentTradeDate: tradeDate,
      marketTradeDate: tradeDate,
      files: {
        rawPosts: path.relative(process.cwd(), path.join(rawDir, "posts.jsonl")),
        rawMarket: path.relative(process.cwd(), path.join(rawDir, "market.json")),
        daily: path.relative(process.cwd(), path.join(dailyDir, `${tradeDate}.json`))
      }
    };
    snapshot.meta.quality = evaluateSnapshotQuality(snapshot, { gates: qualityGates });
    await writeJson(path.join(dailyDir, `${tradeDate}.json`), snapshot);
    results.push({
      tradeDate,
      ok: true,
      publishable: snapshot.meta.quality.publishable,
      posts: snapshot.meta.postCount,
      stocks: coveredStocks,
      pagesFetched,
      sentimentScore: snapshot.summary.sentimentScore,
      files: snapshot.meta.files
    });
    const qualityLabel = snapshot.meta.quality.publishable ? "quality ok" : "kept in daily only";
    logger.log?.(`eastmoney backfill done: ${tradeDate}, ${snapshot.meta.postCount} posts (${qualityLabel})`);
  }

  const published = results.some(result => result.ok && result.publishable)
    ? await publishBackfillSnapshots(dataRoot, logger, { qualityGates })
    : null;
  return { results, publishedTradeDate: published?.tradeDate || null };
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

function isGubaBlocked(html) {
  return /身份核实|安全验证|人机验证|验证码|访问过于频繁|access denied/i.test(String(html || ""));
}

async function fetchStockPosts(client, stock, { pages, pageSize, now, logger, skipApi = false, fallbackChain = null }) {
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
      const blocked = isGubaBlocked(html);
      logger?.warn?.(`eastmoney guba ${stock.code} html fallback returned no posts (${html.length} bytes, ${linkCount} news links${blocked ? ", identity verification page" : ""})`);
      if (!apiError) apiError = new Error(blocked ? "html page blocked by identity verification" : "html page returned no posts");
    } catch (error) {
      apiError = apiError
        ? new Error(`${apiError.message}; html fallback failed: ${error.message}`)
        : error;
    }
  }

  if (posts.length) return { posts, source: "api", apiEmpty: false };
  if (fallbackChain) {
    try {
      const fallback = await fallbackChain.fetchPosts(stock, { pages, pageSize, now, logger });
      if (fallback.posts.length) {
        logger?.log?.(`eastmoney guba ${stock.code} fallback ${fallback.source}: ${fallback.posts.length} posts`);
        return { posts: fallback.posts, source: `fallback:${fallback.source}`, apiEmpty };
      }
    } catch (error) {
      apiError = apiError
        ? new Error(`${apiError.message}; fallback failed: ${error.message}`)
        : error;
      logger?.warn?.(`eastmoney guba ${stock.code} fallback failed: ${describeError(error)}`);
    }
  }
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
  const failureCooldownMs = Math.max(0, Number(options.failureCooldownMs ?? 8000));
  const pause = options.pause || (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const client = options.client || createEastmoneyClient({
    rateLimitMs: options.rateLimitMs || config.rateLimitMs,
    timeoutMs: options.timeoutMs || config.timeoutMs
  });
  const indexFallbackFetcher = options.tencentIndexFetcher !== undefined
    ? options.tencentIndexFetcher
    : (options.client ? null : fetchTencentKline);
  const qualityGates = options.qualityGates || config.qualityGates;
  const fallbackEnabled = options.gubaFallbackEnabled ?? config.gubaFallbackEnabled;
  const fallbackSources = options.gubaFallbackSources === undefined
    ? (options.client || !fallbackEnabled ? [] : createDefaultGubaFallbackSources({
      timeoutMs: options.timeoutMs || config.timeoutMs,
      rateLimitMs: config.sinaGubaRateLimitMs
    }))
    : options.gubaFallbackSources;
  const fallbackChain = Array.isArray(fallbackSources) && fallbackSources.length
    ? createGubaFallbackChain({ sources: fallbackSources })
    : null;
  const sourceCounts = {};

  const posts = [];
  let failureStreak = 0;
  let emptyStreak = 0;
  let lastError = null;
  let apiEmptyStreak = 0;
  let skipApi = false;
  let coveredStocks = 0;
  let failedStocks = 0;
  let partial = false;

  for (const stock of selectedStocks) {
    try {
      const result = await fetchStockPosts(client, stock, {
        pages,
        pageSize,
        now: generatedAt,
        logger,
        skipApi,
        fallbackChain
      });
      const stockPosts = result.posts.length;
      posts.push(...result.posts);
      if (stockPosts > 0) sourceCounts[result.source] = (sourceCounts[result.source] || 0) + stockPosts;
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
      else {
        emptyStreak = 0;
        coveredStocks += 1;
      }
      failureStreak = 0;
      const sourceLabel = result.source === "html" ? " (html fallback)" : "";
      logger.log?.(`eastmoney guba ${stock.code} ${stock.name}: ${stockPosts} posts${sourceLabel}`);
      if (emptyStreak >= 5) {
        if (posts.length) {
          partial = true;
          logger.warn?.("eastmoney guba returned no posts for 5 consecutive stocks; keeping partial snapshot");
        } else {
          lastError = new Error("eastmoney guba returned no posts for 5 consecutive stocks");
          logger.warn?.("eastmoney guba returned no posts for 5 consecutive stocks; trying market data only");
        }
        break;
      }
    } catch (error) {
      lastError = error;
      failureStreak += 1;
      failedStocks += 1;
      logger.warn?.(`eastmoney guba ${stock.code} failed: ${describeError(error)}`);
      if (failureStreak >= 5) {
        if (posts.length) {
          partial = true;
          logger.warn?.("eastmoney guba failed for 5 consecutive stocks; keeping partial snapshot and continuing");
        } else {
          logger.warn?.("eastmoney guba failed for 5 consecutive stocks; cooling down before continuing");
        }
        failureStreak = 0;
        if (failureCooldownMs) await pause(failureCooldownMs);
      }
    }
  }

  let market = {
    indexName: "上证指数",
    indexPrice: null,
    indexChange: null,
    totalAmount: 0,
    advance: null,
    decline: null,
    limitUp: null,
    limitDown: null,
    breadth: null,
    sampleSize: 0,
    tradeDate: null
  };
  let marketError = null;
  const quoteTask = typeof client.fetchMarketOverview === "function"
    ? client.fetchMarketOverview()
    : client.fetchIndexQuote();
  const klineTask = typeof client.fetchIndexKline === "function" || typeof indexFallbackFetcher === "function"
    ? fetchIndexKlineRows(client, {
      limit: 90,
      fallbackFetcher: indexFallbackFetcher,
      timeoutMs: options.timeoutMs || config.timeoutMs
    })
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
  if (klineResult.status === "fulfilled") {
    const kline = klineResult.value?.kline || [];
    if (kline.length) {
      market.kline = kline;
      const last = kline[kline.length - 1];
      market.tradeDate = last.date || tradeDate;
      const currentChange = Number(market.indexChange);
      const lastChange = Number(last.changePercent);
      if ((market.indexChange == null || !Number.isFinite(currentChange)) && Number.isFinite(lastChange)) {
        market.indexChange = last.changePercent;
      }
      const currentPrice = Number(market.indexPrice);
      const lastClose = Number(last.close);
      if ((market.indexPrice == null || !Number.isFinite(currentPrice) || currentPrice <= 0) && Number.isFinite(lastClose) && lastClose > 0) {
        market.indexPrice = last.close;
      }
      if (!Number.isFinite(Number(market.totalAmount)) || Number(market.totalAmount) <= 0) {
        market.totalAmount = Number(last.amount) || 0;
      }
    } else {
      logger.warn?.("index kline returned no rows");
    }
  } else {
    logger.warn?.(`index kline failed: ${describeError(klineResult.reason)}`);
  }
  if (!market.tradeDate) market.tradeDate = tradeDate;

  if (!posts.length) {
    const previous = await readJsonFile(path.join(dataRoot, "latest.json"));
    const merged = buildMarketOnlySnapshot(previous, market, generatedAt, {
      error: lastError ? describeError(lastError) : "eastmoney guba returned no posts",
      marketError,
      quoteUpdated: quoteResult.status === "fulfilled"
    });
    if (!merged) throw lastError || new Error("eastmoney guba returned no posts");
    merged.meta.quality = evaluateSnapshotQuality(merged, { gates: qualityGates });
    merged.meta.published = merged.meta.quality.publishable;
    logger.warn?.(`eastmoney guba unavailable; updated market only (${merged.meta.marketTradeDate || "latest"})`);
    if (merged.meta.published) await writeJson(path.join(dataRoot, "latest.json"), merged);
    else logger.warn?.("eastmoney market-only snapshot not published because the underlying sentiment sample is below quality gates");
    return merged;
  }

  const rawDir = path.join(dataRoot, "raw", tradeDate);
  const dailyDir = path.join(dataRoot, "daily");
  await fs.mkdir(rawDir, { recursive: true });
  await fs.writeFile(path.join(rawDir, "posts.jsonl"), posts.map(post => JSON.stringify(post)).join("\n") + "\n", "utf8");
  await writeJson(path.join(rawDir, "market.json"), market);

  const previousSnapshots = await readPreviousSnapshots(dailyDir, tradeDate);
  failedStocks = Math.max(0, selectedStocks.length - coveredStocks);
  const snapshot = buildSnapshot({
    posts,
    market,
    previousSnapshots,
    generatedAt,
    stocksCovered: coveredStocks,
    requestedStocks: selectedStocks.length,
    qualityGates
  });
  snapshot.meta.partial = partial || failedStocks > 0;
  snapshot.meta.requestedStocks = selectedStocks.length;
  snapshot.meta.failedStocks = failedStocks;
  snapshot.meta.coveredStocks = coveredStocks;
  snapshot.meta.rawSourceBreakdown = sourceCounts;
  snapshot.meta.marketTradeDate = market.tradeDate || market.kline?.at(-1)?.date || null;
  snapshot.meta.sentimentTradeDate = tradeDate;
  snapshot.meta.marketUpdatedAt = generatedAt.toISOString();
  if (marketError) snapshot.meta.marketError = marketError;
  snapshot.meta.quality = evaluateSnapshotQuality(snapshot, { gates: qualityGates });
  snapshot.meta.published = snapshot.meta.quality.publishable;
  snapshot.meta.files = {
    rawPosts: path.relative(process.cwd(), path.join(rawDir, "posts.jsonl")),
    rawMarket: path.relative(process.cwd(), path.join(rawDir, "market.json")),
    daily: path.relative(process.cwd(), path.join(dailyDir, `${tradeDate}.json`))
  };

  const dailyFile = path.join(dailyDir, `${tradeDate}.json`);
  const latestFile = path.join(dataRoot, "latest.json");
  await writeJson(dailyFile, snapshot);
  if (snapshot.meta.quality.publishable) {
    await writeJson(latestFile, snapshot);
    logger.log?.(`eastmoney snapshot published: ${snapshot.tradeDate}, quality ${snapshot.meta.quality.score}`);
  } else {
    logger.warn?.(`eastmoney snapshot kept in daily only: ${snapshot.meta.quality.reasons.join("; ")}`);
  }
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

module.exports = {
  collectEastmoney,
  collectEastmoneyBackfill,
  isCollectionRunning,
  shanghaiDateKey
};

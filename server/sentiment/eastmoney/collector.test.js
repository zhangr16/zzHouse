const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { collectEastmoney, collectEastmoneyBackfill } = require("./collector");

const logger = { log() {}, warn() {} };
const LOW_QUALITY_GATES = Object.freeze({
  minCoverageRate: 0,
  minStocks: 0,
  minPosts: 1,
  minScore: 0
});

const previousSnapshot = {
  tradeDate: "2026-12-01",
  generatedAt: "2026-12-01T10:09:37.308Z",
  mode: "live",
  summary: {
    sentimentScore: 61.9,
    signal: { label: "中性" },
    mentionCount: 1415
  },
  market: {
    indexName: "上证指数",
    indexChange: -0.58,
    turnover: "8873 亿",
    kline: [
      {
        date: "2026-12-01",
        open: 3644.2,
        close: 3653.22,
        high: 3667.18,
        low: 3640.41,
        volume: 546740435,
        amount: 887296263000.5,
        amplitude: 0.73,
        changePercent: -0.58,
        changeAmount: -21.27,
        turnover: 1.12
      }
    ]
  },
  meta: {
    provider: "eastmoney",
    postCount: 1415,
    stocksCovered: 50
  }
};

function createFakeClient() {
  return {
    async fetchGubaPage() {
      return { re: [], count: 0 };
    },
    async fetchGubaHtml() {
      return "<html><body>blocked</body></html>";
    },
    async fetchMarketOverview() {
      return {
        data: {
          f43: 3673.21,
          f48: 900000000000,
          f58: "上证指数",
          f170: 0.55,
          f104: 3000,
          f105: 2000,
          f106: 100,
          f107: 50,
          f108: 5
        }
      };
    },
    async fetchMarketList() {
      return { data: { diff: [] } };
    },
    async fetchIndexKline() {
      return {
        data: {
          klines: [
            "2026-12-01,3644.20,3653.22,3667.18,3640.41,546740435,887296263000.5,0.73,-0.58,-21.27,1.12",
            "2026-12-02,3650.00,3673.21,3680.00,3645.00,560000000,900000000000,0.96,0.55,19.99,1.15"
          ]
        }
      };
    }
  };
}

async function makeFixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "eastmoney-collector-"));
  const dataRoot = path.join(root, "data");
  const stocksFile = path.join(root, "stocks.json");
  await fs.mkdir(dataRoot, { recursive: true });
  await fs.writeFile(stocksFile, JSON.stringify([
    { code: "600000", name: "浦发银行" },
    { code: "600036", name: "招商银行" },
    { code: "601318", name: "中国平安" },
    { code: "600030", name: "中信证券" },
    { code: "601688", name: "华泰证券" }
  ]), "utf8");
  await fs.writeFile(path.join(dataRoot, "latest.json"), JSON.stringify(previousSnapshot), "utf8");
  return { root, dataRoot, stocksFile };
}

test("股吧失败但行情成功时保留情绪并更新指数", async () => {
  const { root, dataRoot, stocksFile } = await makeFixture();
  try {
    const snapshot = await collectEastmoney({
      dataRoot,
      stocksFile,
      client: createFakeClient(),
      generatedAt: new Date("2026-12-02T07:30:00Z"),
      tradeDate: "2026-12-02",
      pageSize: 5,
      pages: 1,
      failureCooldownMs: 0,
      logger
    });

    assert.equal(snapshot.tradeDate, "2026-12-01");
    assert.equal(snapshot.meta.marketOnly, true);
    assert.equal(snapshot.meta.staleSentiment, true);
    assert.equal(snapshot.meta.sentimentTradeDate, "2026-12-01");
    assert.equal(snapshot.meta.marketTradeDate, "2026-12-02");
    assert.equal(snapshot.market.indexPrice, 3673.21);
    assert.equal(snapshot.market.kline.at(-1).close, 3673.21);
    assert.equal(snapshot.summary.sentimentScore, 61.9);

    const saved = JSON.parse(await fs.readFile(path.join(dataRoot, "latest.json"), "utf8"));
    assert.equal(saved.meta.marketOnly, true);
    assert.equal(saved.market.kline.at(-1).date, "2026-12-02");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("没有历史情绪快照且股吧失败时不写行情快照", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "eastmoney-collector-"));
  try {
    const dataRoot = path.join(root, "data");
    const stocksFile = path.join(root, "stocks.json");
    await fs.mkdir(dataRoot, { recursive: true });
    await fs.writeFile(stocksFile, JSON.stringify([
      { code: "600000", name: "浦发银行" },
      { code: "600036", name: "招商银行" },
      { code: "601318", name: "中国平安" },
      { code: "600030", name: "中信证券" },
      { code: "601688", name: "华泰证券" }
    ]), "utf8");

    await assert.rejects(() => collectEastmoney({
      dataRoot,
      stocksFile,
      client: createFakeClient(),
      generatedAt: new Date("2026-12-02T07:30:00Z"),
      tradeDate: "2026-12-02",
      pageSize: 5,
      pages: 1,
      failureCooldownMs: 0,
      logger
    }), /no posts/i);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("连续失败后冷却并继续采集剩余股票", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "eastmoney-collector-"));
  try {
    const dataRoot = path.join(root, "data");
    const stocksFile = path.join(root, "stocks.json");
    const stocks = Array.from({ length: 6 }, (_, index) => ({
      code: String(600000 + index),
      name: `测试股票${index + 1}`
    }));
    await fs.mkdir(dataRoot, { recursive: true });
    await fs.writeFile(stocksFile, JSON.stringify(stocks), "utf8");
    await fs.writeFile(path.join(dataRoot, "latest.json"), JSON.stringify(previousSnapshot), "utf8");

    const baseClient = createFakeClient();
    let requested = 0;
    const client = {
      ...baseClient,
      async fetchGubaPage(stock) {
        requested += 1;
        if (stock.code !== stocks[5].code) throw new Error("blocked");
        return {
          re: [{
            post_id: "1001",
            post_title: "第六条股票成功",
            post_content: "测试内容",
            post_publish_time: "2026-12-02 10:00:00",
            stockbar_code: stock.code,
            stockbar_name: stock.name
          }]
        };
      },
      async fetchGubaHtml() {
        throw new Error("blocked");
      }
    };

    const snapshot = await collectEastmoney({
      dataRoot,
      stocksFile,
      client,
      generatedAt: new Date("2026-12-02T07:30:00Z"),
      tradeDate: "2026-12-02",
      pageSize: 5,
      pages: 1,
      qualityGates: LOW_QUALITY_GATES,
      failureCooldownMs: 0,
      logger
    });

    assert.equal(requested, 6);
    assert.equal(snapshot.tradeDate, "2026-12-02");
    assert.equal(snapshot.meta.postCount, 1);
    assert.equal(snapshot.meta.coveredStocks, 1);
    assert.equal(snapshot.meta.failedStocks, 5);
    assert.equal(snapshot.meta.partial, true);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("按日期回补会筛选目标日帖子并发布历史趋势", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "eastmoney-backfill-"));
  try {
    const dataRoot = path.join(root, "data");
    const stocksFile = path.join(root, "stocks.json");
    const stocks = [
      { code: "600000", name: "浦发银行" },
      { code: "600036", name: "招商银行" }
    ];
    await fs.mkdir(path.join(dataRoot, "daily"), { recursive: true });
    await fs.writeFile(stocksFile, JSON.stringify(stocks), "utf8");

    const before = {
      tradeDate: "2026-12-03",
      generatedAt: "2026-12-03T07:30:00.000Z",
      mode: "live",
      summary: { sentimentScore: 55, mentionCount: 100, signal: { label: "中性" } },
      market: { indexName: "上证指数", kline: [] },
      trend: [{ date: "2026-12-03", score: 55, volume: 100 }],
      meta: { provider: "eastmoney", postCount: 100 }
    };
    await fs.writeFile(path.join(dataRoot, "latest.json"), JSON.stringify(before), "utf8");
    await fs.writeFile(path.join(dataRoot, "seed.json"), JSON.stringify(before), "utf8");
    await fs.writeFile(path.join(dataRoot, "daily/2026-12-03.json"), JSON.stringify(before), "utf8");

    const client = {
      ...createFakeClient(),
      async fetchGubaPage(stock, { page }) {
        if (page > 1) return { re: [] };
        return {
          re: [
            {
              post_id: `${stock.code}-1`,
              post_title: `${stock.name}目标日看多`,
              post_content: "目标日内容",
              post_publish_time: "2026-12-04 10:00:00",
              stockbar_code: stock.code,
              stockbar_name: stock.name
            },
            {
              post_id: `${stock.code}-2`,
              post_title: `${stock.name}非目标日`,
              post_content: "不应进入回补",
              post_publish_time: "2026-12-03 10:00:00",
              stockbar_code: stock.code,
              stockbar_name: stock.name
            }
          ]
        };
      },
      async fetchIndexKline() {
        return {
          data: {
            klines: [
              "2026-12-03,3600.00,3610.00,3620.00,3590.00,100,100000000000,0.8,0.2,7.00,1.0",
              "2026-12-04,3610.00,3620.00,3630.00,3600.00,120,120000000000,0.8,0.3,10.00,1.1",
              "2026-12-05,3620.00,3615.00,3635.00,3605.00,110,110000000000,0.8,-0.1,-4.00,1.0"
            ]
          }
        };
      }
    };

    const response = await collectEastmoneyBackfill({
      dates: ["2026-12-04"],
      dataRoot,
      stocksFile,
      client,
      pageSize: 5,
      maxPages: 2,
      qualityGates: LOW_QUALITY_GATES,
      failureCooldownMs: 0,
      logger
    });

    assert.equal(response.results[0].ok, true);
    assert.equal(response.results[0].tradeDate, "2026-12-04");
    assert.equal(response.results[0].posts, 2);
    assert.equal(response.publishedTradeDate, "2026-12-04");

    const raw = await fs.readFile(path.join(dataRoot, "raw/2026-12-04/posts.jsonl"), "utf8");
    assert.equal(raw.trim().split("\n").length, 2);
    assert.equal(raw.includes("非目标日"), false);

    const latest = JSON.parse(await fs.readFile(path.join(dataRoot, "latest.json"), "utf8"));
    const seed = JSON.parse(await fs.readFile(path.join(dataRoot, "seed.json"), "utf8"));
    assert.equal(latest.tradeDate, "2026-12-04");
    assert.equal(latest.meta.backfill, true);
    assert.deepEqual(latest.trend.map(item => item.date), ["2026-12-03", "2026-12-04"]);
    assert.deepEqual(seed, latest);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("股吧接口为空时按日期回补会使用 HTML 分页", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "eastmoney-backfill-html-"));
  try {
    const dataRoot = path.join(root, "data");
    const stocksFile = path.join(root, "stocks.json");
    const stocks = [{ code: "600000", name: "浦发银行" }];
    await fs.mkdir(path.join(dataRoot, "daily"), { recursive: true });
    await fs.writeFile(stocksFile, JSON.stringify(stocks), "utf8");

    const htmlPage = (items) => `<html><body><table>${items.map(item => `
      <tr class="listitem">
        <td><div class="title"><a href="/news,600000,${item.id}.html">${item.title}</a></div></td>
        <td class="author">测试用户</td>
        <td class="read">100</td>
        <td class="reply">5</td>
        <td class="update">${item.time}</td>
      </tr>`).join("")}</table></body></html>`;

    const pages = new Map([
      [1, htmlPage([{ id: "101", title: "今天帖子", time: "12-07 10:00" }])],
      [2, htmlPage([
        { id: "102", title: "目标日帖子 A", time: "12-04 09:30" },
        { id: "103", title: "目标日帖子 B", time: "12-04 14:30" }
      ])],
      [3, htmlPage([{ id: "104", title: "更早帖子", time: "12-02 09:30" }])]
    ]);

    const client = {
      ...createFakeClient(),
      async fetchGubaPage() {
        return { re: [], count: 0 };
      },
      async fetchGubaHtml(stock, { page }) {
        return pages.get(page) || "<html><body>empty</body></html>";
      }
    };

    const response = await collectEastmoneyBackfill({
      dates: ["2026-12-04"],
      dataRoot,
      stocksFile,
      client,
      pageSize: 50,
      maxPages: 5,
      qualityGates: LOW_QUALITY_GATES,
      failureCooldownMs: 0,
      logger
    });

    assert.equal(response.results[0].ok, true);
    assert.equal(response.results[0].posts, 2);
    assert.equal(response.results[0].stocks, 1);

    const snapshot = JSON.parse(await fs.readFile(path.join(dataRoot, "daily/2026-12-04.json"), "utf8"));
    assert.equal(snapshot.meta.htmlFallbackStocks, 1);
    assert.equal(snapshot.meta.postCount, 2);
    assert.equal(snapshot.meta.partial, false);

    const raw = await fs.readFile(path.join(dataRoot, "raw/2026-12-04/posts.jsonl"), "utf8");
    assert.equal(raw.includes("目标日帖子"), true);
    assert.equal(raw.includes("更早帖子"), false);
    assert.equal(raw.includes("今天帖子"), false);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("低质量实时采集只写 daily，不覆盖已有 latest", async () => {
  const { root, dataRoot, stocksFile } = await makeFixture();
  try {
    const client = {
      ...createFakeClient(),
      async fetchGubaPage(stock) {
        if (stock.code !== "600000") return { re: [] };
        return {
          re: [{
            post_id: "low-quality-1",
            post_title: "只有一只股票的一条帖子",
            post_content: "不足以代表市场",
            post_publish_time: "2026-12-02 10:00:00",
            stockbar_code: stock.code,
            stockbar_name: stock.name
          }]
        };
      }
    };

    const snapshot = await collectEastmoney({
      dataRoot,
      stocksFile,
      client,
      generatedAt: new Date("2026-12-02T07:30:00Z"),
      tradeDate: "2026-12-02",
      pageSize: 5,
      pages: 1,
      failureCooldownMs: 0,
      logger
    });

    assert.equal(snapshot.meta.published, false);
    assert.equal(snapshot.meta.quality.publishable, false);
    const latest = JSON.parse(await fs.readFile(path.join(dataRoot, "latest.json"), "utf8"));
    const daily = JSON.parse(await fs.readFile(path.join(dataRoot, "daily/2026-12-02.json"), "utf8"));
    assert.equal(latest.tradeDate, "2026-12-01");
    assert.equal(daily.tradeDate, "2026-12-02");
    assert.equal(daily.meta.quality.publishable, false);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("低质量回补不会覆盖 50 股票的最新快照和 seed", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "eastmoney-backfill-quality-"));
  try {
    const dataRoot = path.join(root, "data");
    const stocksFile = path.join(root, "stocks.json");
    const stocks = [
      { code: "600000", name: "浦发银行" },
      { code: "600036", name: "招商银行" }
    ];
    await fs.mkdir(path.join(dataRoot, "daily"), { recursive: true });
    await fs.writeFile(stocksFile, JSON.stringify(stocks), "utf8");
    const goodLatest = {
      mode: "live",
      tradeDate: "2026-12-01",
      generatedAt: "2026-12-01T10:00:00.000Z",
      summary: { sentimentScore: 61.9, neutral: 0.4 },
      market: {
        indexChange: -0.58,
        breadth: 52,
        advance: 2600,
        decline: 2400,
        kline: [{ date: "2026-12-01", close: 3653.22 }]
      },
      trend: [{ date: "2026-12-01", score: 62, volume: 1415 }],
      meta: {
        provider: "eastmoney",
        requestedStocks: 50,
        coveredStocks: 50,
        stocksCovered: 50,
        uniqueStocks: 50,
        postCount: 1415,
        uniqueAuthors: 600,
        historyDays: 20
      }
    };
    await fs.writeFile(path.join(dataRoot, "latest.json"), JSON.stringify(goodLatest), "utf8");
    await fs.writeFile(path.join(dataRoot, "daily/2026-12-01.json"), JSON.stringify(goodLatest), "utf8");

    const client = {
      ...createFakeClient(),
      async fetchGubaPage(stock) {
        return {
          re: [{
            post_id: `${stock.code}-low`,
            post_title: "目标日低覆盖帖子",
            post_content: "只有两只股票，不能发布",
            post_publish_time: "2026-12-04 10:00:00",
            stockbar_code: stock.code,
            stockbar_name: stock.name
          }]
        };
      },
      async fetchIndexKline() {
        return {
          data: {
            klines: [
              "2026-12-03,3600.00,3610.00,3620.00,3590.00,100,100000000000,0.8,0.2,7.00,1.0",
              "2026-12-04,3610.00,3620.00,3630.00,3600.00,120,120000000000,0.8,0.3,10.00,1.1"
            ]
          }
        };
      }
    };

    const response = await collectEastmoneyBackfill({
      dates: ["2026-12-04"],
      dataRoot,
      stocksFile,
      client,
      pageSize: 5,
      maxPages: 1,
      failureCooldownMs: 0,
      logger
    });

    assert.equal(response.results[0].ok, true);
    assert.equal(response.results[0].publishable, false);
    assert.equal(response.publishedTradeDate, null);
    const latest = JSON.parse(await fs.readFile(path.join(dataRoot, "latest.json"), "utf8"));
    assert.equal(latest.tradeDate, "2026-12-01");
    const daily = JSON.parse(await fs.readFile(path.join(dataRoot, "daily/2026-12-04.json"), "utf8"));
    assert.equal(daily.meta.quality.publishable, false);
    await assert.rejects(() => fs.readFile(path.join(dataRoot, "seed.json"), "utf8"), /ENOENT/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("东方财富股吧被拦截时会使用备用股吧源", async () => {
  const { root, dataRoot, stocksFile } = await makeFixture();
  try {
    const fallback = {
      name: "sina-test",
      async fetchPosts(stock) {
        return {
          source: "sina-test",
          posts: [{
            id: `sina-${stock.code}`,
            title: `${stock.name}看多加仓`,
            content: "备用源样本",
            author: `作者${stock.code}`,
            authorId: stock.code,
            stockCode: stock.code,
            stockName: stock.name,
            readCount: 100,
            commentCount: 5,
            publishedAt: "2026-12-02T02:00:00.000Z",
            sourceUrl: `https://guba.sina.com.cn/?s=thread&tid=${stock.code}`,
            source: "sina-guba"
          }]
        };
      }
    };

    const snapshot = await collectEastmoney({
      dataRoot,
      stocksFile,
      client: createFakeClient(),
      gubaFallbackSources: [fallback],
      generatedAt: new Date("2026-12-02T07:30:00Z"),
      tradeDate: "2026-12-02",
      pageSize: 5,
      pages: 1,
      qualityGates: LOW_QUALITY_GATES,
      failureCooldownMs: 0,
      logger
    });

    assert.equal(snapshot.meta.postCount, 5);
    assert.equal(snapshot.meta.coveredStocks, 5);
    assert.equal(snapshot.meta.partial, false);
    assert.equal(snapshot.meta.sourceBreakdown["sina-guba"], 5);
    assert.equal(snapshot.items[0].source, "新浪股吧");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("行情接口缺少指数价格时使用 K 线收盘价补齐", async () => {
  const { root, dataRoot, stocksFile } = await makeFixture();
  try {
    const client = {
      ...createFakeClient(),
      async fetchMarketOverview() {
        return {
          data: {
            f48: 0,
            f58: "上证指数",
            f104: 3000,
            f105: 2000
          }
        };
      },
      async fetchGubaPage(stock) {
        return {
          re: [{
            post_id: `${stock.code}-1`,
            post_title: `${stock.name}看多加仓`,
            post_content: "行情兜底回归样本",
            post_publish_time: "2026-12-02 10:00:00",
            stockbar_code: stock.code,
            stockbar_name: stock.name
          }]
        };
      }
    };

    const snapshot = await collectEastmoney({
      dataRoot,
      stocksFile,
      client,
      generatedAt: new Date("2026-12-02T07:30:00Z"),
      tradeDate: "2026-12-02",
      pageSize: 5,
      pages: 1,
      qualityGates: LOW_QUALITY_GATES,
      failureCooldownMs: 0,
      logger
    });

    assert.equal(snapshot.market.indexPrice, 3673.21);
    assert.equal(snapshot.market.indexChange, 0.55);
    assert.equal(snapshot.meta.marketTradeDate, "2026-12-02");
    assert.equal(snapshot.meta.sentimentTradeDate, "2026-12-02");
    assert.equal(snapshot.meta.marketUpdatedAt, "2026-12-02T07:30:00.000Z");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

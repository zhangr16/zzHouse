const test = require("node:test");
const assert = require("node:assert/strict");
const { createRefreshService } = require("./refresh-service");

const logger = { log() {}, warn() {} };

test("刷新任务启动后记录成功结果", async () => {
  let resolveCollect;
  const collected = new Promise(resolve => { resolveCollect = resolve; });
  const service = createRefreshService({
    collect: () => collected,
    isCollectionRunning: () => false,
    logger
  });

  const start = service.start();
  assert.equal(start.accepted, true);
  assert.equal(service.status().running, true);

  const duplicate = service.start();
  assert.equal(duplicate.accepted, false);
  assert.equal(duplicate.reason, "already_running");

  resolveCollect({
    tradeDate: "2026-12-01",
    summary: { sentimentScore: 61.9, signal: { label: "偏乐观" } },
    meta: { postCount: 30, stocksCovered: 3 }
  });
  await collected;
  await new Promise(resolve => setTimeout(resolve, 0));

  const status = service.status();
  assert.equal(status.running, false);
  assert.equal(status.ok, true);
  assert.equal(status.summary.posts, 30);
  assert.equal(status.summary.sentimentScore, 61.9);
});

test("已有采集任务运行时拒绝重复启动", () => {
  const service = createRefreshService({
    collect: async () => ({}),
    isCollectionRunning: () => true,
    logger
  });

  const result = service.start();
  assert.equal(result.accepted, false);
  assert.equal(result.reason, "crawl_running");
});

test("部分成功时记录覆盖股票数", async () => {
  let resolveCollect;
  const collected = new Promise(resolve => { resolveCollect = resolve; });
  const service = createRefreshService({
    collect: () => collected,
    isCollectionRunning: () => false,
    logger
  });

  assert.equal(service.start().accepted, true);
  resolveCollect({
    tradeDate: "2026-12-02",
    summary: { sentimentScore: 55, signal: { label: "中性" } },
    meta: {
      postCount: 120,
      stocksCovered: 8,
      partial: true,
      requestedStocks: 50,
      coveredStocks: 8
    }
  });
  await collected;
  await new Promise(resolve => setTimeout(resolve, 0));

  const status = service.status();
  assert.equal(status.ok, true);
  assert.equal(status.summary.partial, true);
  assert.equal(status.summary.coveredStocks, 8);
  assert.equal(status.summary.requestedStocks, 50);
});

test("仅更新行情时记录行情日期和情绪日期", async () => {
  let resolveCollect;
  const collected = new Promise(resolve => { resolveCollect = resolve; });
  const service = createRefreshService({
    collect: () => collected,
    isCollectionRunning: () => false,
    logger
  });

  assert.equal(service.start().accepted, true);
  resolveCollect({
    tradeDate: "2026-12-01",
    summary: { sentimentScore: 61.9, signal: { label: "中性" } },
    meta: {
      postCount: 1415,
      stocksCovered: 50,
      marketOnly: true,
      marketTradeDate: "2026-12-02",
      sentimentTradeDate: "2026-12-01"
    }
  });
  await collected;
  await new Promise(resolve => setTimeout(resolve, 0));

  const status = service.status();
  assert.equal(status.ok, true);
  assert.equal(status.summary.marketOnly, true);
  assert.equal(status.summary.marketTradeDate, "2026-12-02");
  assert.equal(status.summary.sentimentTradeDate, "2026-12-01");
});

test("采集失败时记录错误", async () => {
  const service = createRefreshService({
    collect: async () => { throw new Error("network unavailable"); },
    isCollectionRunning: () => false,
    logger
  });

  assert.equal(service.start().accepted, true);
  await new Promise(resolve => setTimeout(resolve, 0));
  const status = service.status();
  assert.equal(status.running, false);
  assert.equal(status.ok, false);
  assert.match(status.error, /network unavailable/);
});

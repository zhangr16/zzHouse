const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateSnapshotQuality, isPublishableSnapshot } = require("./quality");

function snapshot(overrides = {}) {
  const meta = {
    provider: "eastmoney",
    requestedStocks: 50,
    coveredStocks: 50,
    stocksCovered: 50,
    uniqueStocks: 50,
    postCount: 600,
    uniqueAuthors: 280,
    duplicateCount: 20,
    historyDays: 20,
    sentimentTradeDate: "2026-12-08",
    marketTradeDate: "2026-12-08",
    ...overrides.meta
  };
  return {
    mode: "live",
    tradeDate: "2026-12-08",
    summary: {
      sentimentScore: 58,
      neutral: 0.42,
      ...overrides.summary
    },
    market: {
      indexChange: 0.55,
      breadth: 56,
      advance: 2800,
      decline: 2200,
      sampleSize: 5200,
      kline: [{ date: "2026-12-08", close: 3639.59 }],
      ...overrides.market
    },
    meta
  };
}

test("覆盖充分的快照可以通过发布门槛", () => {
  const data = snapshot();
  const quality = evaluateSnapshotQuality(data);
  assert.equal(quality.publishable, true);
  assert.equal(quality.seedEligible, true);
  assert.equal(quality.coverageRate, 1);
  assert.ok(quality.score >= 85);
});

test("单股票、16 条帖子会被拒绝发布", () => {
  const data = snapshot({
    meta: {
      requestedStocks: 1,
      coveredStocks: 1,
      stocksCovered: 1,
      uniqueStocks: 1,
      postCount: 16,
      uniqueAuthors: 12,
      duplicateCount: 2,
      historyDays: 3
    }
  });
  const quality = evaluateSnapshotQuality(data);
  assert.equal(quality.publishable, false);
  assert.equal(quality.seedEligible, false);
  assert.ok(quality.score < 60);
  assert.match(quality.reasons.join("；"), /有效股票 1 只/);
  assert.match(quality.reasons.join("；"), /有效帖子 16 条/);
});

test("29/50 股票覆盖不足时拒绝发布", () => {
  const data = snapshot({
    meta: { coveredStocks: 29, stocksCovered: 29, uniqueStocks: 29, postCount: 846 }
  });
  const quality = evaluateSnapshotQuality(data);
  assert.equal(quality.publishable, false);
  assert.equal(quality.coverageRate, 0.58);
  assert.match(quality.reasons.join("；"), /股票覆盖率 58%/);
});

test("行情单独更新不能被当作 seed 情绪快照", () => {
  const data = snapshot({ meta: { marketOnly: true, staleSentiment: true } });
  const quality = evaluateSnapshotQuality(data);
  assert.equal(quality.publishable, true);
  assert.equal(quality.seedEligible, false);
  assert.equal(isPublishableSnapshot(data), false);
  assert.match(quality.warnings.join("；"), /上一交易日/);
});

test("市场宽度缺失时质量分会下降并给出警告", () => {
  const data = snapshot({ market: { breadth: null, advance: null, decline: null, sampleSize: 0 } });
  const quality = evaluateSnapshotQuality(data);
  assert.equal(quality.marketComplete, false);
  assert.ok(quality.score < 100);
  assert.match(quality.warnings.join("；"), /行情字段不完整/);
});

test("中性帖过多会提示情绪识别偏钝", () => {
  const data = snapshot({ summary: { neutral: 0.93 } });
  const quality = evaluateSnapshotQuality(data);
  assert.match(quality.warnings.join("；"), /中性帖占比 93%/);
});

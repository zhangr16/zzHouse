const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildContrarianStrategy,
  buildExecutionPlan,
  normalizePosition
} = require("./strategy");

function snapshot(overrides = {}) {
  return {
    tradeDate: "2026-12-01",
    summary: {
      sentimentScore: 50,
      percentile: 50,
      zScore: 0,
      crowding: 50,
      mentionChange: 0,
      ...(overrides.summary || {})
    },
    market: {
      indexChange: 0,
      breadth: 50,
      ...(overrides.market || {})
    },
    meta: {
      historyDays: 30,
      postCount: 1200,
      ...(overrides.meta || {})
    },
    trend: overrides.trend || [
      { date: "2026-11-28", score: 50, volume: 1000 },
      { date: "2026-12-01", score: 50, volume: 1000 }
    ]
  };
}

test("极度乐观时降低参考权益仓位", () => {
  const result = buildContrarianStrategy(snapshot({
    summary: { sentimentScore: 88, percentile: 96, zScore: 2.6, crowding: 88, mentionChange: 0.5 },
    market: { indexChange: 1.2, breadth: 82 },
    trend: [
      { date: "2026-11-27", score: 82, volume: 1000 },
      { date: "2026-11-28", score: 85, volume: 1000 },
      { date: "2026-12-01", score: 88, volume: 1000 }
    ]
  }));

  assert.equal(result.regime, "extreme-high");
  assert.equal(result.side, "sell");
  assert.equal(result.observationMode, false);
  assert.ok(result.targetPosition <= 0.15);
  assert.ok(result.confidence >= 0.7);
  assert.match(result.summary, /极度乐观/);
});

test("极度悲观时提高参考权益仓位，但下跌中提示等待止跌", () => {
  const result = buildContrarianStrategy(snapshot({
    summary: { sentimentScore: 12, percentile: 4, zScore: -2.4, crowding: 18, mentionChange: 0.4 },
    market: { indexChange: -1.2, breadth: 22 },
    trend: [
      { date: "2026-11-27", score: 18, volume: 1000 },
      { date: "2026-11-28", score: 15, volume: 1000 },
      { date: "2026-12-01", score: 12, volume: 1000 }
    ]
  }), { currentPosition: 0.2 });

  assert.equal(result.regime, "extreme-low");
  assert.equal(result.side, "buy");
  assert.ok(result.targetPosition >= 0.85);
  assert.match(result.executionPlan.note, /等待止跌确认/);
  assert.ok(result.reasons.some(reason => reason.includes("不做空")));
});

test("中性情绪维持基准仓位", () => {
  const result = buildContrarianStrategy(snapshot({
    summary: { sentimentScore: 48, percentile: 50, zScore: 0, crowding: 50 },
    market: { indexChange: 0.1, breadth: 50 },
    trend: [
      { date: "2026-11-28", score: 47, volume: 1000 },
      { date: "2026-12-01", score: 48, volume: 1000 }
    ]
  }));

  assert.equal(result.regime, "neutral");
  assert.equal(result.side, "hold");
  assert.equal(result.targetPosition, 0.5);
});

test("0 分位、0 拥挤度和 0 情绪分不会被当成默认值", () => {
  const result = buildContrarianStrategy(snapshot({
    summary: { sentimentScore: 0, percentile: 0, zScore: -3, crowding: 0 },
    market: { indexChange: 0.3, breadth: 0 },
    trend: [
      { date: "2026-11-28", score: 0, volume: 1000 },
      { date: "2026-12-01", score: 0, volume: 1000 }
    ]
  }));

  assert.equal(result.inputs.sentimentScore, 0);
  assert.equal(result.inputs.percentile, 0);
  assert.equal(result.inputs.crowding, 0);
  assert.equal(result.regime, "extreme-low");
  assert.ok(result.targetPosition >= 0.9);
});

test("历史样本不足时进入观察模式并压低置信度", () => {
  const result = buildContrarianStrategy(snapshot({
    summary: { sentimentScore: 61.9, percentile: 50, zScore: 0, crowding: 60 },
    market: { indexChange: -0.58, breadth: 29.5 },
    meta: { historyDays: 0, postCount: 1415 },
    trend: [{ date: "2026-12-01", score: 61.9, volume: 9360 }]
  }));

  assert.equal(result.observationMode, true);
  assert.ok(result.confidence <= 0.4);
  assert.ok(result.reasons.some(reason => reason.includes("历史交易日样本")));
  assert.match(result.actionLabel, /观察/);
});

test("根据当前仓位生成不超过单批上限的分批计划", () => {
  const plan = buildExecutionPlan({
    target: 0.1,
    currentPosition: 0.8,
    batchSize: 0.15,
    observationMode: false,
    fallingLow: false,
    confirmedHigh: true
  });

  assert.equal(plan.side, "sell");
  assert.ok(Math.abs(plan.totalAdjustment - 0.7) < 1e-9);
  assert.ok(plan.batches.length > 1);
  assert.ok(plan.batches.every(batch => batch.size <= 0.2 + 1e-9));
  assert.equal(plan.batches.at(-1).positionAfter, 0.1);
});

test("未输入当前仓位时只返回参考仓位", () => {
  const result = buildContrarianStrategy(snapshot());
  assert.equal(result.executionPlan.currentPosition, null);
  assert.equal(result.executionPlan.side, null);
  assert.deepEqual(result.executionPlan.batches, []);
});

test("仓位参数同时兼容小数和百分数", () => {
  assert.equal(normalizePosition(0.6), 0.6);
  assert.equal(normalizePosition(60), 0.6);
  assert.equal(normalizePosition("40%"), null);
  assert.equal(normalizePosition(null), null);
});

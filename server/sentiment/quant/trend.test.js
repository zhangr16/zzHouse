const test = require("node:test");
const assert = require("node:assert/strict");
const {
  analyzeTrend,
  buildSeries,
  calculateScoreAt
} = require("./trend");

function makeKline(length, direction = 0) {
  const rows = [];
  let close = 100;
  for (let index = 0; index < length; index += 1) {
    const drift = direction * 0.35;
    const wave = Math.sin(index / 7) * 0.55;
    close = Math.max(10, 100 + drift * index + wave);
    const date = new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10);
    rows.push({
      date,
      open: close - direction * 0.08,
      close,
      high: close + 0.8,
      low: close - 0.8,
      amount: 1_000_000_000 * (1 + index / length),
      changePercent: direction * 0.3
    });
  }
  return rows;
}

test("持续上涨行情得到偏强评分和有效回测", () => {
  const result = analyzeTrend({ kline: makeKline(260, 1), name: "上涨样本" });
  assert.ok(result.score >= 60, `expected strong score, got ${result.score}`);
  assert.equal(result.direction, "bullish");
  assert.ok(result.forward[5].sampleCount > 0);
  assert.ok(result.backtest.days > 100);
  assert.ok(result.backtest.strategyReturn > 0);
  assert.ok(result.backtest.hitRate === null || Number.isFinite(result.backtest.hitRate));
});

test("持续下跌行情得到偏弱评分", () => {
  const result = analyzeTrend({ kline: makeKline(260, -1), name: "下跌样本" });
  assert.ok(result.score <= 40, `expected weak score, got ${result.score}`);
  assert.equal(result.direction, "bearish");
  assert.ok(result.backtest.maxDrawdown >= 0);
});

test("横盘行情不给出极端方向", () => {
  const rows = makeKline(260, 0);
  const result = analyzeTrend({ kline: rows });
  assert.ok(result.score > 25 && result.score < 75, `unexpected sideways score ${result.score}`);
  assert.ok(["bullish", "neutral", "bearish"].includes(result.direction));
});

test("评分只依赖当前及之前的 K 线", () => {
  const rows = makeKline(260, 1);
  const series = buildSeries(rows);
  const before = calculateScoreAt(rows, series, 180);
  const mutated = rows.map((row, index) => index > 180 ? { ...row, close: row.close * 3 } : row);
  const mutatedSeries = buildSeries(mutated);
  const after = calculateScoreAt(mutated, mutatedSeries, 180);
  assert.equal(Math.round(before.score * 1000), Math.round(after.score * 1000));
});

test("历史不足时返回明确错误", () => {
  assert.throws(
    () => analyzeTrend({ kline: makeKline(20, 0) }),
    /insufficient_data/
  );
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { createQuantService } = require("./service");

function kline(length = 60) {
  return Array.from({ length }, (_, index) => ({
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    open: 100 + index,
    close: 101 + index,
    high: 102 + index,
    low: 99 + index,
    amount: 1_000_000_000 + index
  }));
}

test("按 market 选择 A 股或纳指 K 线服务", async () => {
  const calls = [];
  const service = createQuantService({
    stockService: {
      async getKline(secid, range) {
        calls.push(["a", secid, range]);
        return { secid, name: "上证指数", code: "000001", kline: kline() };
      }
    },
    nasdaqService: {
      async getKline(secid, range) {
        calls.push(["nasdaq", secid, range]);
        return { secid, name: "纳斯达克", code: "IXIC", kline: kline() };
      }
    }
  });

  const a = await service.getTrend({ market: "a", secid: "1.000001", range: 240 });
  const nasdaq = await service.getTrend({ market: "nasdaq", secid: "100.IXIC", range: 90 });
  assert.equal(a.name, "上证指数");
  assert.equal(nasdaq.name, "纳斯达克");
  assert.deepEqual(calls, [
    ["a", "1.000001", 240],
    ["nasdaq", "100.IXIC", 120]
  ]);
});

test("非法市场或缺失 secid 会返回 400", async () => {
  const service = createQuantService({
    stockService: { async getKline() {} },
    nasdaqService: { async getKline() {} }
  });
  await assert.rejects(() => service.getTrend({ market: "jp", secid: "1.000001" }), error => error.statusCode === 400);
  await assert.rejects(() => service.getTrend({ market: "a", secid: "" }), error => error.statusCode === 400);
});

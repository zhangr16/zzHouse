const test = require("node:test");
const assert = require("node:assert/strict");
const { parseNasdaqHistorical, dateDaysAgo } = require("./nasdaq-official");

test("解析纳斯达克官方历史行情并按日期升序", () => {
  const value = parseNasdaqHistorical({
    data: {
      symbol: "COMP",
      tradesTable: {
        rows: [
          { date: "12/09/2026", close: "24,026.10", open: "23,900.20", high: "24,100.00", low: "23,850.00", volume: "1,200,000" },
          { date: "12/08/2026", close: "23,800.50", open: "23,700.10", high: "23,900.00", low: "23,650.00", volume: "--" }
        ]
      }
    }
  }, { secid: "100.IXIC", range: 90, name: "纳斯达克综合指数", market: "纳斯达克" });
  assert.equal(value.source, "nasdaq-official");
  assert.equal(value.code, "COMP");
  assert.equal(value.kline.length, 2);
  assert.equal(value.kline[0].date, "2026-12-08");
  assert.equal(value.kline[0].volume, 0);
  assert.equal(value.kline[1].close, 24026.1);
  assert.equal(value.kline[1].amount, 24026.1 * 1200000);
  assert.equal(value.kline[1].changePercent, 0.95);
});

test("纳斯达克官方空行情会被拒绝", () => {
  assert.throws(
    () => parseNasdaqHistorical({ data: { tradesTable: { rows: [] } } }, { secid: "100.IXIC" }),
    /history empty/
  );
});

test("官方行情起始日期按范围向后推算", () => {
  assert.equal(dateDaysAgo(10, new Date("2026-12-10T00:00:00Z")), "2026-11-30");
});

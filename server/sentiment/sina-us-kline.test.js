const test = require("node:test");
const assert = require("node:assert/strict");
const { toSinaSymbol, parseSinaUsKlinePayload } = require("./sina-us-kline");

test("美股 secid 能映射为新浪代码", () => {
  assert.equal(toSinaSymbol("100.IXIC"), ".IXIC");
  assert.equal(toSinaSymbol("100.NDX"), ".NDX");
  assert.equal(toSinaSymbol("105.NVDA"), "NVDA");
  assert.equal(toSinaSymbol("1.600519"), "");
});

test("解析新浪美股 K 线并计算最新交易日涨跌幅", () => {
  const value = parseSinaUsKlinePayload({
    result: {
      data: [
        { d: "2026-12-14", o: "100", h: "102", l: "99", c: "100", v: "1000", a: "0" },
        { d: "2026-12-15", o: "101", h: "106", l: "100", c: "105", v: "1200", a: "0" }
      ]
    }
  }, { secid: "100.IXIC", symbol: ".IXIC", range: 240 });

  assert.equal(value.code, "IXIC");
  assert.equal(value.name, "纳斯达克综合指数");
  assert.equal(value.source, "sina-us");
  assert.equal(value.kline.length, 2);
  assert.equal(value.kline[1].changePercent, 5);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { toTencentSymbol, parseTencentKlinePayload, fetchTencentKline } = require("./tencent-kline");

test("A 股 secid 能映射为腾讯 K 线代码", () => {
  assert.equal(toTencentSymbol("1.600519"), "sh600519");
  assert.equal(toTencentSymbol("0.000001"), "sz000001");
  assert.equal(toTencentSymbol("2.830799"), "bj830799");
  assert.equal(toTencentSymbol("100.IXIC"), "");
});

test("解析腾讯 K 线并计算涨跌幅", () => {
  const value = parseTencentKlinePayload({
    data: {
      sh600519: {
        qfqday: [
          ["2026-12-14", "100", "100", "102", "99", "1000"],
          ["2026-12-15", "101", "105", "106", "100", "1200"]
        ],
        qt: {
          sh600519: ["1", "贵州茅台"]
        }
      }
    }
  }, { symbol: "sh600519", secid: "1.600519", range: 1 });

  assert.equal(value.name, "贵州茅台");
  assert.equal(value.source, "tencent");
  assert.equal(value.kline.length, 1);
  assert.equal(value.kline[0].date, "2026-12-15");
  assert.equal(value.kline[0].changePercent, 5);
});

test("腾讯 K 线优先读取前复权数据", async () => {
  const value = await fetchTencentKline({
    secid: "1.600519",
    range: 30,
    fetchImpl: async url => {
      assert.equal(new URL(String(url)).searchParams.get("param"), "sh600519,day,,,30,qfq");
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            code: 0,
            data: {
              sh600519: {
                qfqday: [["2026-12-15", "100", "101", "102", "99", "1000"]]
              }
            }
          };
        }
      };
    }
  });
  assert.equal(value.kline[0].close, 101);
});

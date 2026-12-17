const test = require("node:test");
const assert = require("node:assert/strict");
const { createStockService, inferSecid } = require("./stock-service");

function klinePayload() {
  return {
    data: {
      code: "600519",
      name: "贵州茅台",
      klines: [
        "2026-11-28,1500,1510,1520,1490,100,1000000,1.2,0.5,7.5,0.1",
        "2026-12-01,1510,1560,1570,1505,130,1300000,1.2,3.31,50,0.1"
      ]
    }
  };
}

test("股票代码可以推断东方财富 secid", () => {
  assert.equal(inferSecid("600519"), "1.600519");
  assert.equal(inferSecid("000001"), "0.000001");
  assert.equal(inferSecid("300750"), "0.300750");
  assert.equal(inferSecid("123"), "");
});

test("搜索只保留 A 股，并过滤指数结果", async () => {
  const service = createStockService({
    client: {
      async searchStocks() {
        return {
          QuotationCodeTable: {
            Data: [
              { Code: "600519", Name: "贵州茅台", QuoteID: "1.600519", Classify: "AStock", SecurityTypeName: "沪A" },
              { Code: "000001", Name: "上证指数", QuoteID: "1.000001", Classify: "Index", SecurityTypeName: "指数" }
            ]
          }
        };
      }
    }
  });

  const result = await service.searchStocks("茅台");
  assert.equal(result.source, "eastmoney");
  assert.deepEqual(result.results, [
    { code: "600519", name: "贵州茅台", secid: "1.600519", market: "沪A" }
  ]);
});

test("远程搜索失败时回退本地常用股票", async () => {
  const service = createStockService({
    client: {
      async searchStocks() {
        throw new Error("network unavailable");
      }
    }
  });

  const result = await service.searchStocks("茅台");
  assert.equal(result.source, "local");
  assert.equal(result.results[0].secid, "1.600519");
});

test("个股 K 线按 secid 获取并解析，且每次都请求最新数据", async () => {
  let calls = 0;
  const service = createStockService({
    client: {
      async fetchKline(secid) {
        calls += 1;
        assert.equal(secid, "1.600519");
        return klinePayload();
      }
    }
  });

  const first = await service.getKline("1.600519", 90);
  const second = await service.getKline("1.600519", 90);
  assert.equal(first.name, "贵州茅台");
  assert.equal(first.kline.length, 2);
  assert.equal(first.kline[1].close, 1560);
  assert.equal(second.code, "600519");
  assert.equal(calls, 2);
});

test("非法 secid 会被拒绝", async () => {
  const service = createStockService({ client: {} });
  await assert.rejects(() => service.getKline("https://example.com", 90), /invalid_secid/);
});

test("个股 K 线请求失败时不回退缓存，直接返回 502", async () => {
  const service = createStockService({
    client: { async fetchKline() { throw new Error("offline"); } }
  });
  await assert.rejects(
    () => service.getKline("0.300059", 90),
    error => error.statusCode === 502 && /offline/.test(error.message)
  );
});

test("东财个股 K 线失败时回退腾讯行情", async () => {
  const service = createStockService({
    client: { async fetchKline() { throw new Error("offline"); } },
    tencentFetcher: async ({ secid, market }) => ({
      secid,
      code: "600519",
      name: "贵州茅台",
      market,
      source: "tencent",
      kline: [{ date: "2026-12-16", open: 1500, close: 1510, high: 1520, low: 1490, volume: 100, amount: 0, changePercent: 0.6 }]
    })
  });
  const result = await service.getKline("1.600519", 90);
  assert.equal(result.source, "tencent");
  assert.equal(result.kline[0].close, 1510);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { createNasdaqService } = require("./nasdaq-service");

function payload(code, name) {
  return {
    data: {
      code,
      name,
      klines: [
        "2026-11-28,100,101,102,99,1000,1000000,3,1,1,0.1",
        "2026-12-01,101,104,105,100,1200,1200000,4,2.97,3,0.1"
      ]
    }
  };
}

test("纳指搜索只保留纳斯达克市场股票", async () => {
  const service = createNasdaqService({
    client: {
      async searchStocks() {
        return {
          QuotationCodeTable: {
            Data: [
              { Code: "AAPL", Name: "苹果", QuoteID: "105.AAPL", Classify: "USStock" },
              { Code: "BABA", Name: "阿里巴巴", QuoteID: "106.BABA", Classify: "USStock" }
            ]
          }
        };
      }
    }
  });
  const result = await service.searchStocks("苹果");
  assert.equal(result.source, "eastmoney");
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].secid, "105.AAPL");
});

test("纳指搜索失败时回退本地常用股票", async () => {
  const service = createNasdaqService({
    client: { async searchStocks() { throw new Error("offline"); } }
  });
  const result = await service.searchStocks("英伟达");
  assert.equal(result.source, "local");
  assert.equal(result.results[0].secid, "105.NVDA");
});

test("纳指指数优先使用 IXIC，失败后回退 NDX", async () => {
  const calls = [];
  const service = createNasdaqService({
    client: {
      async fetchKline(secid) {
        calls.push(secid);
        if (secid === "100.IXIC") throw new Error("unavailable");
        return payload("NDX", "纳斯达克100");
      }
    }
  });
  const result = await service.getIndexKline(90);
  assert.deepEqual(calls, ["100.IXIC", "100.NDX"]);
  assert.equal(result.secid, "100.NDX");
  assert.equal(result.kline.length, 2);
});

test("纳指个股 K 线可以解析，且每次都请求最新数据", async () => {
  let calls = 0;
  const service = createNasdaqService({
    client: {
      async fetchKline(secid) {
        calls += 1;
        assert.equal(secid, "105.AAPL");
        return payload("AAPL", "苹果");
      }
    }
  });
  const first = await service.getKline("105.AAPL", 90);
  const second = await service.getKline("105.AAPL", 90);
  assert.equal(first.name, "苹果");
  assert.equal(first.kline[1].close, 104);
  assert.equal(second.code, "AAPL");
  assert.equal(calls, 2);
});

test("纳指指数请求失败时不回退缓存，直接返回 502", async () => {
  const service = createNasdaqService({
    client: { async fetchKline() { throw new Error("offline"); } },
    officialFetcher: async () => { throw new Error("official offline"); }
  });

  await assert.rejects(
    () => service.getIndexKline(90),
    error => error.statusCode === 502 && /offline/.test(error.message)
  );
  const diagnostics = await service.diagnostics();
  assert.match(diagnostics.lastError.message, /offline/);
});

test("纳指个股请求失败时不回退缓存，直接返回 502", async () => {
  const service = createNasdaqService({
    client: { async fetchKline() { throw new Error("offline"); } },
    officialFetcher: async () => { throw new Error("official offline"); }
  });
  await assert.rejects(
    () => service.getKline("105.NVDA", 90),
    error => error.statusCode === 502 && /offline/.test(error.message)
  );
});

test("东财指数失败时回退纳斯达克官方行情", async () => {
  const service = createNasdaqService({
    client: { async fetchKline() { throw new Error("eastmoney offline"); } },
    officialFetcher: async ({ symbol, assetclass, secid }) => {
      assert.equal(symbol, "COMP");
      assert.equal(assetclass, "index");
      assert.equal(secid, "100.IXIC");
      return {
        secid,
        code: symbol,
        name: "纳斯达克综合指数",
        market: "纳斯达克",
        source: "nasdaq-official",
        kline: [
          { date: "2026-12-08", open: 100, close: 101, high: 102, low: 99, volume: 0, amount: 0, changePercent: null },
          { date: "2026-12-09", open: 101, close: 103, high: 104, low: 100, volume: 0, amount: 0, changePercent: 1.98 }
        ]
      };
    }
  });
  const result = await service.getIndexKline(90);
  assert.equal(result.secid, "100.IXIC");
  assert.equal(result.source, "nasdaq-official");
  assert.equal(result.kline.at(-1).close, 103);
});

test("东财个股东失败时回退纳斯达克官方行情", async () => {
  const service = createNasdaqService({
    client: { async fetchKline() { throw new Error("eastmoney offline"); } },
    officialFetcher: async ({ symbol, assetclass, secid }) => {
      assert.equal(symbol, "AAPL");
      assert.equal(assetclass, "stocks");
      assert.equal(secid, "105.AAPL");
      return {
        secid,
        code: symbol,
        name: symbol,
        market: "纳斯达克",
        source: "nasdaq-official",
        kline: [
          { date: "2026-12-09", open: 350, close: 352, high: 353, low: 349, volume: 1000, amount: 352000, changePercent: 0.57 }
        ]
      };
    }
  });
  const result = await service.getKline("105.AAPL", 90);
  assert.equal(result.source, "nasdaq-official");
  assert.equal(result.kline[0].close, 352);
});

test("纳指指数东财失败后优先回退新浪并保持 IXIC 优先", async () => {
  const sinaCalls = [];
  const service = createNasdaqService({
    client: { async fetchKline() { throw new Error("eastmoney offline"); } },
    sinaFetcher: async ({ secid, name }) => {
      sinaCalls.push(secid);
      return {
        secid,
        code: "IXIC",
        name,
        market: "纳斯达克",
        source: "sina-us",
        kline: [{ date: "2026-12-15", open: 23000, close: 23106, high: 23200, low: 22900, volume: 1, amount: 0, changePercent: -0.87 }]
      };
    },
    officialFetcher: async () => { throw new Error("official should not be called"); }
  });
  const result = await service.getIndexKline(240);
  assert.deepEqual(sinaCalls, ["100.IXIC"]);
  assert.equal(result.source, "sina-us");
  assert.equal(result.kline.at(-1).date, "2026-12-15");
});

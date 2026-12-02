const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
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

test("纳指个股 K 线可以解析并缓存", async () => {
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
  assert.equal(calls, 1);
});

test("纳指指数请求失败时回退磁盘缓存", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "nasdaq-cache-"));
  const cacheFile = path.join(directory, "nasdaq-index.json");
  await fs.writeFile(cacheFile, JSON.stringify({
    at: new Date(Date.now() - 3600000).toISOString(),
    value: {
      secid: "100.IXIC",
      code: "IXIC",
      name: "纳斯达克综合指数",
      market: "纳斯达克",
      kline: [
        { date: "2026-11-28", open: 100, close: 101, high: 102, low: 99, volume: 1000, amount: 1000000 },
        { date: "2026-12-01", open: 101, close: 104, high: 105, low: 100, volume: 1200, amount: 1200000 }
      ]
    }
  }));
  const service = createNasdaqService({
    cacheFile,
    client: { async fetchKline() { throw new Error("offline"); } }
  });

  const result = await service.getIndexKline(90);
  assert.equal(result.cached, true);
  assert.equal(result.secid, "100.IXIC");
  assert.equal(result.kline.length, 2);
  const diagnostics = await service.diagnostics();
  assert.equal(diagnostics.cache.exists, true);
  assert.match(diagnostics.lastError.message, /offline/);
  await fs.rm(directory, { recursive: true, force: true });
});

test("纳指指数成功时写入磁盘缓存", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "nasdaq-cache-"));
  const cacheFile = path.join(directory, "nasdaq-index.json");
  const service = createNasdaqService({
    cacheFile,
    client: {
      async fetchKline(secid) {
        return payload(secid === "100.IXIC" ? "IXIC" : "NDX", "纳斯达克综合指数");
      }
    }
  });

  const result = await service.getIndexKline(90);
  assert.equal(result.cached, false);
  const saved = JSON.parse(await fs.readFile(cacheFile, "utf8"));
  assert.equal(saved.value.secid, "100.IXIC");
  assert.equal(saved.value.kline.length, 2);
  await fs.rm(directory, { recursive: true, force: true });
});

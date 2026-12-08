const test = require("node:test");
const assert = require("node:assert/strict");
const { createFundService, parsePingzhongData } = require("./fund-service");

function fixture() {
  return `var fS_name = "广发全球精选股票(QDII)C";
var fS_code = "021277";
var Data_netWorthTrend = [
  {"x":1763740800000,"y":1.2,"equityReturn":0.5,"unitMoney":""},
  {"x":1763827200000,"y":1.23,"equityReturn":2.5,"unitMoney":""},
  {"x":1763913600000,"y":1.21,"equityReturn":-1.63,"unitMoney":""}
];
var Data_ACWorthTrend = [[1763740800000,1.2],[1763827200000,1.23],[1763913600000,1.21]];`;
}

test("解析东财基金净值历史并保留最新净值", () => {
  const result = parsePingzhongData(fixture(), { code: "021277", range: 30 });
  assert.equal(result.name, "广发全球精选股票(QDII)C");
  assert.equal(result.type, "QDII");
  assert.equal(result.latest.date, "2025-11-24");
  assert.equal(result.latest.nav, 1.21);
  assert.equal(result.latest.changePercent, -1.63);
  assert.equal(result.kline.length, 3);
});

test("基金净值缺失日涨跌时按前一日净值补算", () => {
  const text = `var Data_netWorthTrend = [
    {"x":1763740800000,"y":1},
    {"x":1763827200000,"y":1.1}
  ];`;
  const result = parsePingzhongData(text, { code: "021277", range: 30 });
  assert.equal(result.kline[1].changePercent, 10);
});

test("基金服务请求东财并返回最新数据", async () => {
  let requestedUrl = "";
  const service = createFundService({
    url: "https://fund.eastmoney.com/pingzhongdata/{code}.js",
    fetchImpl: async url => {
      requestedUrl = url;
      return { ok: true, text: async () => fixture() };
    }
  });
  const result = await service.getFund("021277", 60);
  assert.match(requestedUrl, /021277\.js$/);
  assert.equal(result.code, "021277");
  assert.equal(result.latest.nav, 1.21);
});

test("基金代码不合法时直接拒绝", async () => {
  const service = createFundService({ fetchImpl: async () => { throw new Error("should not fetch"); } });
  await assert.rejects(
    () => service.getFund("abc", 60),
    error => error.statusCode === 400 && /invalid_fund_code/.test(error.message)
  );
});

test("基金接口失败时不回退缓存", async () => {
  const service = createFundService({
    fetchImpl: async () => ({ ok: false, status: 503 })
  });
  await assert.rejects(
    () => service.getFund("021277", 60),
    error => error.statusCode === 502 && /HTTP 503/.test(error.message)
  );
});

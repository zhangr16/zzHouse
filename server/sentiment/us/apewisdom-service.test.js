const test = require("node:test");
const assert = require("node:assert/strict");
const { createApeWisdomService, buildAttention, buildSignal } = require("./apewisdom-service");

const rows = [
  { rank: 1, ticker: "NVDA", name: "NVIDIA", mentions: 563, upvotes: 2166, rank_24h_ago: 1, mentions_24h_ago: 513 },
  { rank: 2, ticker: "SPY", name: "SPDR S&P 500", mentions: 284, upvotes: 900, rank_24h_ago: 2, mentions_24h_ago: 280 },
  { rank: 3, ticker: "MRVL", name: "Marvell", mentions: 162, upvotes: 400, rank_24h_ago: 5, mentions_24h_ago: 140 },
  { rank: 4, ticker: "TSLA", name: "Tesla", mentions: 200, upvotes: 700, rank_24h_ago: 3, mentions_24h_ago: 150 },
  { rank: 5, ticker: "AAPL", name: "Apple", mentions: 120, upvotes: 300, rank_24h_ago: 4, mentions_24h_ago: 100 },
  { rank: 6, ticker: "MSFT", name: "Microsoft", mentions: 80, upvotes: 200, rank_24h_ago: 7, mentions_24h_ago: 90 }
];

function fakeResponse(payload) {
  return {
    ok: true,
    status: 200,
    async json() {
      return payload;
    }
  };
}

test("只统计纳指成分并计算关注度", () => {
  const attention = buildAttention(rows, () => new Date("2026-12-02T08:00:00Z"));
  assert.equal(attention.scope, "nasdaq");
  assert.equal(attention.totalMentions, 1125);
  assert.equal(attention.previousMentions, 993);
  assert.equal(attention.matchedSymbols, 5);
  assert.equal(attention.reliableSymbols, 5);
  assert.equal(attention.comparisonCoverage, 1);
  assert.equal(attention.changeReliable, true);
  assert.equal(attention.top[0].ticker, "NVDA");
  assert.ok(!attention.top.some(row => row.ticker === "SPY"));
  assert.ok(attention.heatScore >= 0 && attention.heatScore <= 100);
});

test("纳指成分不足时回退到美股热门", () => {
  const attention = buildAttention([
    { ticker: "SPY", mentions: 300, mentions_24h_ago: 250 },
    { ticker: "QQQ", mentions: 200, mentions_24h_ago: 180 }
  ], () => new Date("2026-12-02T08:00:00Z"));
  assert.equal(attention.scope, "us");
  assert.equal(attention.matchedSymbols, 2);
});

test("24 小时前样本过低时不展示失真的个股变化率", () => {
  const attention = buildAttention([
    { ticker: "NVDA", mentions: 120, mentions_24h_ago: 1 },
    { ticker: "MSFT", mentions: 80, mentions_24h_ago: 2 },
    { ticker: "AAPL", mentions: 70, mentions_24h_ago: 3 },
    { ticker: "AMZN", mentions: 60, mentions_24h_ago: 4 },
    { ticker: "META", mentions: 50, mentions_24h_ago: 5 }
  ], () => new Date("2026-12-02T08:00:00Z"));
  assert.equal(attention.scope, "nasdaq");
  assert.equal(attention.reliableSymbols, 0);
  assert.equal(attention.comparisonCoverage, 0);
  assert.equal(attention.changeReliable, false);
  assert.equal(attention.top[0].mentionChangePct, null);
  assert.equal(attention.top[0].lowSample, true);
});

test("热度高且短期涨幅大时给出追高提示", () => {
  const kline = Array.from({ length: 21 }, (_, index) => ({
    date: `2026-11-${String(index + 1).padStart(2, "0")}`,
    close: index === 20 ? 20000 : index === 15 ? 19000 : 18000
  }));
  const signal = buildSignal({
    heatScore: 80,
    heatLabel: "关注度升温",
    top: [],
    totalMentions: 2000,
    mentionChangePct: 20
  }, kline);
  assert.match(signal.hint, /谨防追高/);
  assert.equal(signal.momentum.return5, 5.3);
  assert.ok(signal.crowdingScore >= 80);
});

test("关注度接口有缓存", async () => {
  let calls = 0;
  const service = createApeWisdomService({
    fetchImpl: async () => {
      calls += 1;
      return fakeResponse({ results: rows });
    },
    now: () => new Date("2026-12-02T08:00:00Z")
  });
  const first = await service.getAttention();
  const second = await service.getAttention();
  assert.equal(calls, 1);
  assert.equal(first.heatScore, second.heatScore);
});

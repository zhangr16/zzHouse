const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeFearGreed } = require("./cnn-fear-greed");
const { parseVixCsv, buildVixSnapshot, createFredVixService } = require("./fred-vix");
const { parseCboeHistoryCsv, buildCboeSnapshot, createCboeHistoryService } = require("./cboe-history");
const { createCboePutCallService, parseCboeDailyPutCallHtml, putCallRatioToSentimentScore } = require("./cboe-put-call");
const { createUsSentimentService, buildComposite, computeMomentum } = require("./us-sentiment-service");

test("解析 CNN Fear & Greed", () => {
  const value = normalizeFearGreed({
    fear_and_greed: {
      score: 30.8,
      rating: "fear",
      timestamp: "2026-12-02T08:17:01+00:00",
      previous_close: 34.97,
      previous_1_week: 20.91,
      previous_1_month: 19.39,
      previous_1_year: 23.26
    },
    put_call_options: {
      score: 50.2,
      timestamp: "2026-12-02T00:00:00Z",
      data: [
        { x: 1796083200000, y: 0.70 },
        { x: 1796169600000, y: 0.744620651507839 }
      ]
    }
  });
  assert.equal(value.score, 30.8);
  assert.equal(value.label, "恐惧");
  assert.equal(value.change, -4.2);
  assert.equal(value.weeklyChange, 9.9);
  assert.equal(value.putCall.source, "cnn-put-call");
  assert.equal(value.putCall.unit, "score");
  assert.equal(value.putCall.value, 50.2);
  assert.equal(value.putCall.change, null);
  assert.equal(value.putCall.percentile, null);
  assert.equal(value.putCall.rawValue, 0.744620651507839);
  assert.ok(Math.abs(value.putCall.rawPrevious - 0.70) < 1e-9);
  assert.ok(Math.abs(value.putCall.rawChange - 0.0446) < 0.001);
  assert.equal(value.putCall.rawPercentile, 100);
  assert.equal(value.putCall.date, "2026-12-02");
  assert.equal(value.putCall.fallback, true);
});

test("CNN Put/Call 数据倒序时仍取最新一日", () => {
  const value = normalizeFearGreed({
    fear_and_greed: { score: 40, rating: "neutral" },
    put_call_options: {
      score: 48,
      timestamp: "2026-12-02T00:00:00Z",
      data: [
        { x: 1796169600000, y: 0.744620651507839 },
        { x: 1796083200000, y: 0.70 }
      ]
    }
  });
  assert.equal(value.putCall.value, 48);
  assert.equal(value.putCall.rawValue, 0.744620651507839);
  assert.ok(Math.abs(value.putCall.rawPrevious - 0.70) < 1e-9);
});

test("解析 FRED VIX 并计算历史分位", () => {
  const rows = parseVixCsv([
    "observation_date,VIXCLS",
    "2026-11-25,18.10",
    "2026-11-26,17.80",
    "2026-11-27,17.50",
    "2026-11-28,17.20",
    "2026-11-29,17.00",
    "2026-12-02,16.50"
  ].join("\n"));
  const value = buildVixSnapshot(rows, 30);
  assert.equal(value.value, 16.5);
  assert.equal(value.previous, 17);
  assert.equal(value.change, -0.5);
  assert.equal(value.fiveDayChange, -1.6);
  assert.equal(value.sentimentScore, 83.3);
});

test("VIX 主源失败时自动切换备用 CSV", async () => {
  const service = createFredVixService({
    urls: ["https://cboe.example/vix.csv", "https://fred.example/vix.csv"],
    fetchImpl: async url => {
      if (String(url).includes("cboe")) {
        return { ok: false, status: 503, async text() { return ""; } };
      }
      return {
        ok: true,
        status: 200,
        async text() {
          return "observation_date,VIXCLS\n2026-12-14,20\n2026-12-15,21";
        }
      };
    }
  });
  const value = await service.getVix();
  assert.equal(value.source, "fred-vix");
  assert.equal(value.value, 21);
});

test("解析 CBOE VXN 并计算反向情绪分", () => {
  const lines = ["DATE,OPEN,HIGH,LOW,CLOSE"];
  for (let index = 1; index <= 30; index += 1) {
    const date = `12/${String(index).padStart(2, "0")}/2026`;
    const value = 10 + index - 1;
    lines.push(`${date},${value},${value},${value},${value}`);
  }
  const value = buildCboeSnapshot(parseCboeHistoryCsv(lines.join("\n")), { windowSize: 30 });
  assert.equal(value.value, 39);
  assert.equal(value.date, "2026-12-30");
  assert.equal(value.change, 1);
  assert.equal(value.fiveDayChange, 5);
  assert.equal(value.percentile, 100);
  assert.equal(value.sentimentScore, 0);
  assert.equal(value.sampleSize, 30);
});

test("解析 CBOE Put/Call 比例列", () => {
  const rows = parseCboeHistoryCsv([
    "DATE,PUT_CALL_RATIO",
    "11/28/2026,0.80",
    "12/01/2026,0.95",
    "12/02/2026,1.20"
  ].join("\n"));
  const value = buildCboeSnapshot(rows, { windowSize: 30 });
  assert.equal(value.value, 1.2);
  assert.equal(value.date, "2026-12-02");
  assert.equal(value.sentimentScore, 0);
});

test("CBOE 数据源失败时会尝试备用 URL", async () => {
  const service = createCboeHistoryService({
    urls: ["https://bad.example/vxn.csv", "https://good.example/vxn.csv"],
    fetchImpl: async url => {
      if (url.includes("bad")) return { ok: false, status: 403, async text() { return ""; } };
      return {
        ok: true,
        status: 200,
        async text() {
          return "DATE,OPEN,HIGH,LOW,CLOSE\n12/01/2026,20,20,20,20\n12/02/2026,21,21,21,21";
        }
      };
    }
  });
  const value = await service.getSnapshot();
  assert.equal(value.value, 21);
  assert.equal(value.url, "https://good.example/vxn.csv");
});

test("CBOE Put/Call 历史文件失败时回退到每日统计页", async () => {
  const html = '<script>{"ratios":[{"name":"TOTAL PUT/CALL RATIO","value":"1.01"}],"selectedDate":"2026-12-14"}</script>';
  const parsed = parseCboeDailyPutCallHtml(html);
  assert.equal(parsed.ratio, 1.01);
  assert.equal(parsed.date, "2026-12-14");
  assert.equal(parsed.sentimentScore, 15);
  assert.equal(putCallRatioToSentimentScore(0.8), 50);

  const service = createCboePutCallService({
    urls: ["https://bad.example/cpc.csv"],
    dailyPageUrl: "https://cboe.example/daily/",
    fetchImpl: async url => {
      if (String(url).includes("bad.example")) {
        return { ok: false, status: 403, async text() { return ""; } };
      }
      return { ok: true, status: 200, async text() { return html; } };
    }
  });
  const value = await service.getSnapshot();
  assert.equal(value.fallback, true);
  assert.equal(value.provider, "cboe-put-call");
  assert.equal(value.basis, "daily-page");
  assert.equal(value.value, 1.01);
  assert.equal(value.sentimentScore, 15);
  assert.equal(value.date, "2026-12-14");
});

test("CNN 缺失时 VIX、VXN 与 CBOE 每日 Put/Call 仍可通过质量门槛", () => {
  const result = buildComposite({
    cnn: null,
    vix: { sentimentScore: 8.3, value: 25.4, date: "2026-12-15" },
    vxn: { sentimentScore: 6.7, value: 32.04, date: "2026-12-15" },
    putCall: {
      source: "cboe-put-call",
      provider: "cboe-put-call",
      sentimentScore: 15,
      value: 1.01,
      date: "2026-12-14",
      fallback: true,
      basis: "daily-page"
    },
    attention: {
      heatScore: 79.1,
      heatLabel: "关注度升温",
      generatedAt: "2026-12-16T03:00:00Z",
      comparisonCoverage: 0.8,
      top: []
    },
    now: () => new Date("2026-12-16T03:00:00Z")
  });
  assert.equal(result.quality.publishable, true);
  assert.equal(result.quality.grade, "B");
  assert.equal(result.quality.directionCoverage, 0.75);
  assert.equal(result.quality.independentSources, 3);
  assert.match(result.quality.warnings.join("；"), /CBOE 每日统计页/);
});

test("CNN、VIX、VXN 与 Put/Call 合成方向分数", () => {
  const result = buildComposite({
    cnn: { score: 30.8, label: "恐惧", change: -4.2 },
    vix: { sentimentScore: 65, value: 18.2 },
    vxn: { sentimentScore: 20, value: 24.5 },
    putCall: { sentimentScore: 80, value: 0.72 },
    attention: { heatScore: 57.1, heatLabel: "关注度平稳", mentionChangePct: 13.3, totalMentions: 1125, matchedSymbols: 5, top: [] },
    kline: [],
    now: () => new Date("2026-12-02T08:00:00Z")
  });
  assert.equal(result.directionScore, 42.2);
  assert.equal(result.directionLabel, "中性");
  assert.equal(result.cnnLabel, "恐惧");
  assert.equal(result.directionLabelSource, "composite");
  assert.equal(result.attentionScore, 57.1);
  assert.equal(result.crowdingScore, 49.7);
  assert.equal(result.sources.cnn.ok, true);
  assert.equal(result.sources.vix.ok, true);
  assert.equal(result.sources.vxn.ok, true);
  assert.equal(result.sources.putCall.ok, true);
});

test("贪婪且高关注时给出逆向减仓提示", () => {
  const result = buildComposite({
    cnn: { score: 82, label: "极度贪婪" },
    vix: { sentimentScore: 90 },
    attention: { heatScore: 75, heatLabel: "关注度升温", top: [] },
    kline: []
  });
  assert.match(result.hint, /降低仓位/);
  assert.ok(result.crowdingScore >= 75);
});

test("CBOE Put/Call CSV 失败时回退到 CNN Put/Call 分项", async () => {
  const service = createUsSentimentService({
    cnnService: {
      async getFearGreed() {
        return {
          score: 45,
          label: "中性",
          putCall: { source: "cnn-put-call", value: 42, sentimentScore: 42, percentile: 40, fallback: true }
        };
      }
    },
    vixService: { async getVix() { return { sentimentScore: 55, value: 18 }; } },
    vxnService: { async getSnapshot() { return { value: 24, sentimentScore: 45, percentile: 55 }; } },
    putCallService: { async getSnapshot() { throw new Error("CBOE history HTTP 403"); } },
    apeWisdomService: { async getAttention() { return { heatScore: 50, heatLabel: "关注度平稳", top: [] }; } },
    now: () => new Date("2026-12-02T08:00:00Z")
  });
  const result = await service.getSentiment();
  assert.equal(result.sources.putCall.ok, true);
  assert.equal(result.sources.putCall.source, "cnn-put-call");
  assert.equal(result.sources.putCall.value, 42);
  assert.equal(result.sources.putCall.error, null);
  assert.equal(result.sources.putCall.rawError, "CBOE history HTTP 403");
  assert.equal(result.quality.publishable, false);
  assert.equal(result.quality.independentSources, 3);
  assert.equal(result.quality.fallbackSources, 1);
  assert.match(result.quality.warnings.join("；"), /CNN 分量兜底/);
});

test("只有关注度时方向为空但仍有提示", () => {
  const result = buildComposite({
    cnn: null,
    vix: null,
    attention: { heatScore: 70, heatLabel: "关注度升温", top: [] },
    kline: []
  });
  assert.equal(result.directionScore, null);
  assert.equal(result.directionLabel, "方向未知");
  assert.match(result.hint, /关注度升温/);
});

test("动量按 5 日和 20 日收盘计算", () => {
  const kline = Array.from({ length: 21 }, (_, index) => ({
    date: `2026-11-${String(index + 1).padStart(2, "0")}`,
    close: index === 20 ? 20000 : index === 15 ? 19000 : 18000
  }));
  const momentum = computeMomentum(kline);
  assert.equal(momentum.return5, 5.3);
  assert.equal(momentum.return20, 11.1);
});

test("情绪质量会识别兜底、独立来源和日期延迟", () => {
  const result = buildComposite({
    cnn: {
      score: 28.8,
      label: "恐惧",
      timestamp: "2026-12-09T23:59:43+00:00",
      putCall: {
        source: "cnn-put-call",
        sentimentScore: 24.8,
        value: 24.8,
        date: "2026-12-09",
        fallback: true
      }
    },
    vix: { sentimentScore: 15.5, value: 21.83, date: "2026-12-08" },
    vxn: { sentimentScore: 15.1, value: 28.87, date: "2026-12-09" },
    putCall: {
      source: "cnn-put-call",
      sentimentScore: 24.8,
      value: 24.8,
      date: "2026-12-09",
      fallback: true
    },
    attention: {
      heatScore: 86.3,
      heatLabel: "关注度升温",
      generatedAt: "2026-12-10T03:45:38.519Z",
      scope: "nasdaq",
      comparisonCoverage: 0.75,
      totalMentions: 2175,
      matchedSymbols: 24,
      top: []
    },
    now: () => new Date("2026-12-10T03:45:38.519Z")
  });
  assert.equal(result.directionLabel, "极度恐惧");
  assert.equal(result.quality.publishable, true);
  assert.equal(result.quality.grade, "B");
  assert.equal(result.quality.directionCoverage, 0.85);
  assert.equal(result.quality.independentSources, 3);
  assert.equal(result.quality.maxSourceAgeDays, 2);
  assert.equal(result.quality.dateSpreadDays, 1);
  assert.match(result.quality.warnings.join("；"), /CNN 分量兜底/);
});

test("单一方向来源不会通过质量发布门槛", () => {
  const result = buildComposite({
    vxn: { sentimentScore: 20, value: 32, date: "2026-12-09" },
    attention: {
      heatScore: 80,
      heatLabel: "关注度升温",
      generatedAt: "2026-12-10T03:45:38.519Z",
      scope: "nasdaq",
      comparisonCoverage: 0.8,
      top: []
    },
    now: () => new Date("2026-12-10T03:45:38.519Z")
  });
  assert.equal(result.quality.publishable, false);
  assert.equal(result.quality.independentSources, 1);
  assert.match(result.quality.reasons.join("；"), /独立方向来源 1 个/);
  assert.match(result.quality.reasons.join("；"), /方向权重覆盖 40%/);
});

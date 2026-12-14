const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { syncSeed, isValidSnapshot } = require("./seed-sync");

function validSnapshot() {
  return {
    mode: "live",
    tradeDate: "2026-12-02",
    generatedAt: "2026-12-02T04:25:00.000Z",
    trend: [{ date: "2026-12-02", sentiment: 58.5 }],
    summary: { sentimentScore: 58.5, neutral: 0.4 },
    market: {
      indexChange: 0.4,
      breadth: 55,
      advance: 2800,
      decline: 2200,
      kline: [{ date: "2026-12-02", close: 3667.76 }]
    },
    meta: {
      requestedStocks: 50,
      coveredStocks: 50,
      stocksCovered: 50,
      uniqueStocks: 50,
      postCount: 300,
      uniqueAuthors: 120,
      historyDays: 20
    }
  };
}

function tempFiles() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "seed-sync-"));
  return {
    directory,
    latestFile: path.join(directory, "latest.json"),
    seedFile: path.join(directory, "seed.json")
  };
}

test("有效快照会同步到 seed.json", () => {
  const files = tempFiles();
  try {
    fs.writeFileSync(files.latestFile, JSON.stringify(validSnapshot()), "utf8");
    const result = syncSeed(files);
    assert.equal(result.tradeDate, "2026-12-02");
    assert.equal(result.posts, 300);
    assert.equal(result.quality.publishable, true);
    assert.deepEqual(JSON.parse(fs.readFileSync(files.seedFile, "utf8")), validSnapshot());
  } finally {
    fs.rmSync(files.directory, { recursive: true, force: true });
  }
});

test("无效快照不会覆盖已有的 seed.json", () => {
  const files = tempFiles();
  try {
    fs.writeFileSync(files.seedFile, JSON.stringify({ mode: "seed", trend: [] }), "utf8");
    fs.writeFileSync(files.latestFile, JSON.stringify({ mode: "live", trend: [] }), "utf8");
    assert.equal(isValidSnapshot({ mode: "live", trend: [] }), false);
    assert.throws(() => syncSeed(files), /数据质量不足/);
    assert.deepEqual(JSON.parse(fs.readFileSync(files.seedFile, "utf8")), { mode: "seed", trend: [] });
  } finally {
    fs.rmSync(files.directory, { recursive: true, force: true });
  }
});

test("低质量 latest 不会覆盖已有的 seed", () => {
  const files = tempFiles();
  try {
    const seed = validSnapshot();
    fs.writeFileSync(files.seedFile, JSON.stringify(seed), "utf8");
    const lowQuality = {
      ...validSnapshot(),
      tradeDate: "2026-12-04",
      meta: {
        requestedStocks: 1,
        coveredStocks: 1,
        stocksCovered: 1,
        uniqueStocks: 1,
        postCount: 16,
        uniqueAuthors: 12,
        historyDays: 3
      }
    };
    fs.writeFileSync(files.latestFile, JSON.stringify(lowQuality), "utf8");
    assert.throws(() => syncSeed(files), /有效股票 1 只/);
    assert.deepEqual(JSON.parse(fs.readFileSync(files.seedFile, "utf8")), seed);
  } finally {
    fs.rmSync(files.directory, { recursive: true, force: true });
  }
});

test("latest.json 不存在时直接报错", () => {
  const files = tempFiles();
  try {
    assert.throws(() => syncSeed(files), /ENOENT/);
  } finally {
    fs.rmSync(files.directory, { recursive: true, force: true });
  }
});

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
    meta: { postCount: 30 }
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
    assert.equal(result.posts, 30);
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
    assert.throws(() => syncSeed(files), /不是有效的 live 快照/);
    assert.deepEqual(JSON.parse(fs.readFileSync(files.seedFile, "utf8")), { mode: "seed", trend: [] });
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

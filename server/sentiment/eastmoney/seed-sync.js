const fs = require("node:fs");
const path = require("node:path");
const config = require("./config");
const { evaluateSnapshotQuality, isPublishableSnapshot } = require("./quality");

const DEFAULT_LATEST_FILE = process.env.EASTMONEY_LATEST_FILE
  || path.join(config.dataRoot, "latest.json");
const DEFAULT_SEED_FILE = process.env.EASTMONEY_SEED_FILE
  || path.join(config.dataRoot, "seed.json");

function isValidSnapshot(data, options = {}) {
  return Boolean(data)
    && data.mode === "live"
    && Array.isArray(data.trend)
    && data.trend.length > 0
    && isPublishableSnapshot(data, options);
}

function syncSeed({
  latestFile = DEFAULT_LATEST_FILE,
  seedFile = DEFAULT_SEED_FILE,
  qualityGates = config.qualityGates
} = {}) {
  const raw = fs.readFileSync(latestFile, "utf8");
  const data = JSON.parse(raw);
  if (!isValidSnapshot(data, { gates: qualityGates, fresh: true })) {
    const quality = evaluateSnapshotQuality(data, { gates: qualityGates });
    const detail = quality.reasons.length ? `：${quality.reasons.join("；")}` : "";
    const error = new Error(`latest.json 数据质量不足，未覆盖 seed.json${detail}`);
    error.code = "INVALID_SNAPSHOT";
    error.quality = quality;
    throw error;
  }

  fs.mkdirSync(path.dirname(seedFile), { recursive: true });
  const temporary = `${seedFile}.tmp`;
  fs.writeFileSync(temporary, raw, "utf8");
  fs.renameSync(temporary, seedFile);

  return {
    latestFile,
    seedFile,
    tradeDate: data.tradeDate || null,
    posts: data.meta?.postCount ?? null,
    generatedAt: data.generatedAt || null,
    quality: data.meta?.quality || evaluateSnapshotQuality(data, { gates: qualityGates })
  };
}

module.exports = {
  syncSeed,
  isValidSnapshot,
  DEFAULT_LATEST_FILE,
  DEFAULT_SEED_FILE
};

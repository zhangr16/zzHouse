const fs = require("node:fs");
const path = require("node:path");
const config = require("./config");

const DEFAULT_LATEST_FILE = process.env.EASTMONEY_LATEST_FILE
  || path.join(config.dataRoot, "latest.json");
const DEFAULT_SEED_FILE = process.env.EASTMONEY_SEED_FILE
  || path.join(config.dataRoot, "seed.json");

function isValidSnapshot(data) {
  return Boolean(data)
    && data.mode === "live"
    && Array.isArray(data.trend)
    && data.trend.length > 0;
}

function syncSeed({ latestFile = DEFAULT_LATEST_FILE, seedFile = DEFAULT_SEED_FILE } = {}) {
  const raw = fs.readFileSync(latestFile, "utf8");
  const data = JSON.parse(raw);
  if (!isValidSnapshot(data)) {
    const error = new Error("latest.json 不是有效的 live 快照，未覆盖 seed.json");
    error.code = "INVALID_SNAPSHOT";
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
    generatedAt: data.generatedAt || null
  };
}

module.exports = {
  syncSeed,
  isValidSnapshot,
  DEFAULT_LATEST_FILE,
  DEFAULT_SEED_FILE
};

const fs = require("node:fs/promises");
const path = require("node:path");
const config = require("./eastmoney/config");
const { attachSnapshotQuality, evaluateSnapshotQuality } = require("./eastmoney/quality");

const latestFile = process.env.EASTMONEY_LATEST_FILE || path.join(config.dataRoot, "latest.json");
const seedFile = process.env.EASTMONEY_SEED_FILE || path.join(config.dataRoot, "seed.json");

function roundHours(value) {
  return Math.round(value * 10) / 10;
}

function snapshotAgeHours(data, stat) {
  const generatedAt = Date.parse(data?.generatedAt || "");
  const base = Number.isFinite(generatedAt) ? generatedAt : stat.mtimeMs;
  return Math.max(0, (Date.now() - base) / 3600000);
}

function describeSnapshot(file, data, ageHours, stale) {
  return {
    exists: true,
    path: file,
    ageHours: roundHours(ageHours),
    stale,
    generatedAt: data.generatedAt || null,
    tradeDate: data.tradeDate || null,
    mode: data.mode || null,
    posts: data.meta?.postCount ?? null,
    stocks: data.meta?.stocksCovered ?? null,
    quality: data.meta?.quality || evaluateSnapshotQuality(data, { fresh: true })
  };
}

async function readSnapshot(file) {
  const stat = await fs.stat(file);
  const raw = await fs.readFile(file, "utf8");
  const data = JSON.parse(raw);
  const ageHours = snapshotAgeHours(data, stat);
  return { data, ageHours, stale: ageHours > config.maxAgeHours };
}

async function loadSnapshot(file) {
  const snapshot = await readSnapshot(file);
  if (snapshot.stale) {
    const error = new Error(`eastmoney snapshot is stale (${roundHours(snapshot.ageHours)}h > ${config.maxAgeHours}h)`);
    error.code = "SNAPSHOT_STALE";
    throw error;
  }
  return snapshot;
}

async function inspectSnapshot(file) {
  try {
    const snapshot = await readSnapshot(file);
    return describeSnapshot(file, snapshot.data, snapshot.ageHours, snapshot.stale);
  } catch (error) {
    if (error.code === "ENOENT") return { exists: false, path: file, stale: false };
    return { exists: true, path: file, stale: false, error: error.message };
  }
}

async function fetchDaily() {
  let latestError = null;
  for (const file of [latestFile, seedFile]) {
    try {
      const { data, ageHours } = await loadSnapshot(file);
      const snapshot = {
        ...data,
        meta: {
          ...(data.meta || {}),
          provider: "eastmoney",
          snapshotAgeHours: roundHours(ageHours),
          snapshotFile: file === seedFile ? "seed.json" : "latest.json"
        }
      };
      return attachSnapshotQuality(snapshot, { fresh: true });
    } catch (error) {
      if (file === latestFile) {
        latestError = error;
        continue;
      }
      if (error.code === "ENOENT" && latestError) throw latestError;
      throw error;
    }
  }
  throw latestError || new Error("eastmoney snapshot unavailable");
}

module.exports = {
  name: "eastmoney",
  fetchDaily,
  latestFile,
  seedFile,
  inspectSnapshot,
  inspectLatest: () => inspectSnapshot(latestFile),
  inspectSeed: () => inspectSnapshot(seedFile)
};

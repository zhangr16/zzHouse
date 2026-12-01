const fs = require("node:fs/promises");
const path = require("node:path");
const config = require("./eastmoney/config");

const latestFile = process.env.EASTMONEY_LATEST_FILE || path.join(config.dataRoot, "latest.json");

async function fetchDaily() {
  const stat = await fs.stat(latestFile);
  const ageHours = (Date.now() - stat.mtimeMs) / 3600000;
  if (ageHours > config.maxAgeHours) throw new Error("eastmoney snapshot is stale");
  const raw = await fs.readFile(latestFile, "utf8");
  const data = JSON.parse(raw);
  data.meta = {
    ...(data.meta || {}),
    provider: "eastmoney",
    snapshotAgeHours: Math.round(ageHours * 10) / 10
  };
  return data;
}

module.exports = {
  name: "eastmoney",
  fetchDaily,
  latestFile
};

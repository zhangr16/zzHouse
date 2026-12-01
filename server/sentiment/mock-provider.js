const fs = require("node:fs/promises");
const path = require("node:path");

const dataFile = process.env.SENTIMENT_DATA_FILE
  || path.join(__dirname, "mock-sentiment.json");

let cachedData = null;

async function fetchDaily() {
  if (cachedData) return JSON.parse(JSON.stringify(cachedData));
  const raw = await fs.readFile(dataFile, "utf8");
  cachedData = JSON.parse(raw);
  return JSON.parse(JSON.stringify(cachedData));
}

module.exports = {
  name: "mock",
  fetchDaily
};

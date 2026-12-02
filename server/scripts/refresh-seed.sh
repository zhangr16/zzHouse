#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
node scripts/crawl-eastmoney.js "$@"

node -e '
const fs = require("node:fs");
const latest = "data/eastmoney/latest.json";
const seed = "data/eastmoney/seed.json";
const data = JSON.parse(fs.readFileSync(latest, "utf8"));
if (!data || data.mode !== "live" || !Array.isArray(data.trend) || !data.trend.length) {
  console.error("latest.json 不是有效的 live 快照，未覆盖 seed.json");
  process.exit(1);
}
fs.copyFileSync(latest, seed);
console.log(`seed updated: ${seed} (${data.tradeDate || "unknown"}, ${data.meta?.postCount ?? "?"} posts)`);
'

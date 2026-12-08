const { syncSeed } = require("../sentiment/eastmoney/seed-sync");

try {
  const result = syncSeed();
  console.log(`seed updated: ${result.seedFile} (${result.tradeDate || "unknown"}, ${result.posts ?? "?"} posts)`);
} catch (error) {
  console.error(`seed sync failed: ${error?.message || error}`);
  process.exitCode = 1;
}

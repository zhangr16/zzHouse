const dns = require("node:dns");
const { collectEastmoneyBackfill } = require("../sentiment/eastmoney/collector");

dns.setDefaultResultOrder("ipv4first");

const args = new Map(
  process.argv.slice(2)
    .filter(item => item.startsWith("--"))
    .map(item => {
      const [key, value = "true"] = item.slice(2).split("=");
      return [key, value];
    })
);

async function main() {
  const dateValue = args.get("date") || args.get("dates");
  if (!dateValue) {
    throw new Error("请使用 --date=YYYY-MM-DD[,YYYY-MM-DD] 指定要回补的交易日");
  }
  const dates = dateValue.split(",").map(item => item.trim()).filter(Boolean);
  const response = await collectEastmoneyBackfill({
    dates,
    stockLimit: args.has("limit") ? Number(args.get("limit")) : undefined,
    pageSize: args.has("page-size") ? Number(args.get("page-size")) : undefined,
    maxPages: args.has("max-pages") ? Number(args.get("max-pages")) : undefined,
    sorttype: args.has("sorttype") ? Number(args.get("sorttype")) : undefined,
    failureCooldownMs: args.has("cooldown-ms") ? Number(args.get("cooldown-ms")) : undefined
  });
  console.log(JSON.stringify(response, null, 2));
  if (response.results.some(item => !item.ok)) process.exitCode = 1;
}

main().catch(error => {
  console.error(`eastmoney backfill failed: ${error.message}`);
  process.exitCode = 1;
});

const dns = require("node:dns");
const { collectEastmoney } = require("../sentiment/eastmoney/collector");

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
  const snapshot = await collectEastmoney({
    stockLimit: args.has("limit") ? Number(args.get("limit")) : undefined,
    pages: args.has("pages") ? Number(args.get("pages")) : undefined,
    pageSize: args.has("page-size") ? Number(args.get("page-size")) : undefined
  });
  console.log(JSON.stringify({
    tradeDate: snapshot.tradeDate,
    sentimentScore: snapshot.summary.sentimentScore,
    signal: snapshot.summary.signal.label,
    posts: snapshot.meta.postCount,
    stocks: snapshot.meta.stocksCovered,
    quality: snapshot.meta.quality,
    published: snapshot.meta.published,
    sourceBreakdown: snapshot.meta.sourceBreakdown,
    files: snapshot.meta.files
  }, null, 2));
}

main().catch(error => {
  console.error(`eastmoney crawl failed: ${error.message}`);
  process.exitCode = 1;
});

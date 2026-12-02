const { createNasdaqService, DEFAULT_CACHE_FILE } = require("../sentiment/eastmoney/nasdaq-service");

async function main() {
  const range = Number(process.argv[2]) || 90;
  const cacheFile = process.env.NASDAQ_CACHE_FILE || DEFAULT_CACHE_FILE;
  const service = createNasdaqService({ cacheFile });
  const data = await service.getIndexKline(range);
  console.log(JSON.stringify({
    ok: true,
    secid: data.secid,
    name: data.name,
    range: data.range,
    points: data.kline.length,
    cached: Boolean(data.cached),
    cachedAt: data.cachedAt || null,
    cacheAgeHours: data.cacheAgeHours ?? null,
    cacheFile
  }, null, 2));
}

main().catch(error => {
  console.error(`nasdaq seed failed: ${error?.message || error}`);
  process.exitCode = 1;
});

const { createUsSentimentService } = require("../sentiment/us/us-sentiment-service");

async function main() {
  const service = createUsSentimentService();
  const data = await service.getSentiment({ kline: [] });
  console.log(JSON.stringify(data, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

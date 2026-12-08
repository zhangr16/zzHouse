const HEADERS = {
  "accept": "*/*",
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
};

async function probe(name, url, accept = "*/*") {
  try {
    const response = await fetch(url, {
      headers: {
        ...HEADERS,
        "accept": accept
      }
    });
    const contentType = response.headers.get("content-type") || "unknown";
    const text = await response.text();
    console.log(`\n${name}: HTTP ${response.status}, ${text.length} bytes, ${contentType}`);
    console.log(text.slice(0, 280).replace(/\s+/g, " "));
  } catch (error) {
    console.log(`\n${name}: failed ${error.message}`);
  }
}

async function main() {
  await probe(
    "fred-vix-csv",
    "https://fred.stlouisfed.org/graph/fredgraph.csv?id=VIXCLS",
    "text/csv"
  );
  await probe(
    "stooq-vix-csv",
    "https://stooq.com/q/d/l/?s=%5Evix&i=d",
    "text/csv"
  );
  await probe(
    "google-news-rss",
    "https://news.google.com/rss/search?q=nasdaq&hl=en-US&gl=US&ceid=US:en",
    "application/rss+xml"
  );
  await probe(
    "yahoo-rss-alt",
    "https://finance.yahoo.com/rss/headline?s=%5EIXIC",
    "application/rss+xml"
  );
  await probe(
    "cnn-dataviz",
    "https://dataviz.cnn.io/index/fearandgreed/graphdata",
    "application/json"
  );
  await probe(
    "cnn-production-ts",
    `https://production.dataviz.cnn.io/index/fearandgreed/graphdata?ts=${Date.now()}`,
    "application/json"
  );
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

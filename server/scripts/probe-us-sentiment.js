const SYMBOLS = ["AAPL", "NVDA", "TSLA", "MSFT", "AMZN"];
const HEADERS = {
  "accept": "application/json",
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
};

async function probeStockTwits(symbol) {
  const url = `https://api.stocktwits.com/api/2/streams/symbol/${symbol}.json?limit=30`;
  try {
    const response = await fetch(url, { headers: HEADERS });
    const contentType = response.headers.get("content-type") || "";
    const text = await response.text();
    if (!/json/i.test(contentType)) {
      console.log(`${symbol}: HTTP ${response.status}, non-JSON (${contentType || "unknown"}): ${text.slice(0, 120)}`);
      return;
    }
    const data = JSON.parse(text);
    const messages = Array.isArray(data.messages) ? data.messages : [];
    const bullish = messages.filter(item => item?.entities?.sentiment?.basic === "Bullish").length;
    const bearish = messages.filter(item => item?.entities?.sentiment?.basic === "Bearish").length;
    console.log(`${symbol}: HTTP ${response.status}, ${messages.length} messages, bull ${bullish}, bear ${bearish}`);
    if (messages[0]) console.log(`  first: ${String(messages[0].body || "").slice(0, 80)}`);
  } catch (error) {
    console.log(`${symbol}: failed ${error.message}`);
  }
}

async function probeApeWisdom() {
  const url = "https://apewisdom.io/api/v1.0/filter/all-stocks/page/1";
  try {
    const response = await fetch(url, { headers: HEADERS });
    const data = await response.json();
    const rows = Array.isArray(data.results) ? data.results : [];
    console.log(`apewisdom: HTTP ${response.status}, ${rows.length} rows`);
    for (const row of rows.slice(0, 3)) {
      console.log(`  ${row.ticker || row.symbol || "?"} mentions=${row.mentions ?? "?"} rank=${row.rank ?? "?"}`);
    }
    if (rows[0]) console.log(`  raw: ${JSON.stringify(rows[0]).slice(0, 600)}`);
  } catch (error) {
    console.log(`apewisdom: failed ${error.message}`);
  }
}

async function probeCnnFearGreed() {
  const url = "https://production.dataviz.cnn.io/index/fearandgreed/graphdata";
  try {
    const response = await fetch(url, {
      headers: {
        ...HEADERS,
        "referer": "https://edition.cnn.com/"
      }
    });
    const contentType = response.headers.get("content-type") || "";
    const text = await response.text();
    console.log(`cnn fear&greed: HTTP ${response.status}, ${text.length} bytes, ${contentType || "unknown"}`);
    if (/json/i.test(contentType)) {
      const data = JSON.parse(text);
      const current = data?.fear_and_greed || data?.fear_and_greed_historical?.data?.at(-1);
      console.log(`  score=${current?.score ?? "?"} rating=${current?.rating ?? "?"} timestamp=${current?.timestamp ?? "?"}`);
    } else {
      console.log(`  body: ${text.slice(0, 120)}`);
    }
  } catch (error) {
    console.log(`cnn fear&greed: failed ${error.message}`);
  }
}

async function probeAaii() {
  const url = "https://www.aaii.com/sentimentsurvey";
  try {
    const response = await fetch(url, {
      headers: {
        ...HEADERS,
        "accept": "text/html,application/xhtml+xml"
      }
    });
    const text = await response.text();
    console.log(`aaii: HTTP ${response.status}, ${text.length} bytes, bullish=${/Bullish/i.test(text)}, bearish=${/Bearish/i.test(text)}`);
  } catch (error) {
    console.log(`aaii: failed ${error.message}`);
  }
}

async function probeCboeVix() {
  const url = "https://cdn.cboe.com/api/global/us_indices/daily_prices/_VIX.json";
  try {
    const response = await fetch(url, { headers: HEADERS });
    const contentType = response.headers.get("content-type") || "";
    const text = await response.text();
    console.log(`cboe vix: HTTP ${response.status}, ${text.length} bytes, ${contentType || "unknown"}`);
    if (/json/i.test(contentType)) {
      const data = JSON.parse(text);
      const rows = Array.isArray(data) ? data : data?.data || [];
      console.log(`  last=${JSON.stringify(rows.at(-1)).slice(0, 200)}`);
    }
  } catch (error) {
    console.log(`cboe vix: failed ${error.message}`);
  }
}

async function probeReddit(subreddit) {
  const url = `https://www.reddit.com/r/${subreddit}/hot.json?limit=50`;
  try {
    const response = await fetch(url, {
      headers: {
        ...HEADERS,
        "accept": "application/json"
      }
    });
    const contentType = response.headers.get("content-type") || "";
    const text = await response.text();
    console.log(`reddit r/${subreddit}: HTTP ${response.status}, ${text.length} bytes, ${contentType || "unknown"}`);
    if (/json/i.test(contentType)) {
      const data = JSON.parse(text);
      const posts = data?.data?.children || [];
      console.log(`  posts=${posts.length}`);
      for (const post of posts.slice(0, 3)) {
        console.log(`  ${String(post?.data?.title || "").slice(0, 80)} | upvotes=${post?.data?.ups ?? "?"}`);
      }
    } else {
      console.log(`  body: ${text.slice(0, 120)}`);
    }
  } catch (error) {
    console.log(`reddit r/${subreddit}: failed ${error.message}`);
  }
}

async function probeYahooRss() {
  const url = "https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EIXIC&region=US&lang=en-US";
  try {
    const response = await fetch(url, {
      headers: {
        ...HEADERS,
        "accept": "application/rss+xml,application/xml,text/xml"
      }
    });
    const text = await response.text();
    const titles = [...text.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g)]
      .map(match => match[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim())
      .filter(Boolean);
    console.log(`yahoo rss: HTTP ${response.status}, ${text.length} bytes, ${titles.length} headlines`);
    if (titles[0]) console.log(`  first: ${titles[0].slice(0, 100)}`);
  } catch (error) {
    console.log(`yahoo rss: failed ${error.message}`);
  }
}

async function probeYahooVix() {
  const url = "https://query1.finance.yahoo.com/v8/finance/chart/%5EVIX?range=5d&interval=1d";
  try {
    const response = await fetch(url, { headers: HEADERS });
    const contentType = response.headers.get("content-type") || "";
    const text = await response.text();
    console.log(`yahoo vix: HTTP ${response.status}, ${text.length} bytes, ${contentType || "unknown"}`);
    if (/json/i.test(contentType)) {
      const data = JSON.parse(text);
      const result = data?.chart?.result?.[0];
      const closes = result?.indicators?.quote?.[0]?.close || [];
      console.log(`  last=${closes.at(-1)} prev=${closes.at(-2)}`);
    }
  } catch (error) {
    console.log(`yahoo vix: failed ${error.message}`);
  }
}

async function probeCnnHtml() {
  const url = "https://www.cnn.com/markets/fear-and-greed";
  try {
    const response = await fetch(url, {
      headers: {
        ...HEADERS,
        "accept": "text/html,application/xhtml+xml"
      }
    });
    const text = await response.text();
    console.log(`cnn html: HTTP ${response.status}, ${text.length} bytes, fearGreed=${/fear.{0,20}greed/i.test(text)}`);
  } catch (error) {
    console.log(`cnn html: failed ${error.message}`);
  }
}

async function probeAaiiExcel() {
  const url = "https://www.aaii.com/files/surveys/sentiment.xls";
  try {
    const response = await fetch(url, { headers: HEADERS });
    const buffer = await response.arrayBuffer();
    const contentType = response.headers.get("content-type") || "";
    console.log(`aaii xls: HTTP ${response.status}, ${buffer.byteLength} bytes, ${contentType || "unknown"}`);
  } catch (error) {
    console.log(`aaii xls: failed ${error.message}`);
  }
}

async function main() {
  for (const symbol of SYMBOLS) await probeStockTwits(symbol);
  await probeApeWisdom();
  await probeCnnFearGreed();
  await probeCnnHtml();
  await probeAaii();
  await probeAaiiExcel();
  await probeCboeVix();
  await probeReddit("wallstreetbets");
  await probeReddit("stocks");
  await probeYahooRss();
  await probeYahooVix();
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

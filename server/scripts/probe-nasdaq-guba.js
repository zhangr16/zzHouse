const { createEastmoneyClient } = require("../sentiment/eastmoney/client");
const { parseGubaPage, parseGubaHtml } = require("../sentiment/eastmoney/parser");

const DEFAULT_CODES = [
  "usAAPL",
  "usNDX",
  "usIXIC",
  "usQQQ",
  "usSPY",
  "us_NDX",
  "us_IXIC",
  "NDX",
  "IXIC",
  "105.NDX",
  "105.IXIC",
  "100.NDX",
  "100.IXIC",
  "us_AAPL",
  "AAPL",
  "105.AAPL",
  "106.AAPL"
];

const codes = process.argv.slice(2).filter(item => !item.startsWith("--"));
const flags = new Set(process.argv.slice(2).filter(item => item.startsWith("--")));
const candidates = codes.length ? codes : DEFAULT_CODES;

function preview(posts) {
  const first = posts[0];
  return first ? ` | ${String(first.title || "").slice(0, 40)}` : "";
}

async function dumpSearch(client, query) {
  try {
    const payload = await client.searchStocks(query);
    const table = payload?.QuotationCodeTable || payload?.quotationCodeTable || payload?.data?.QuotationCodeTable;
    const rows = table?.Data ?? table?.data ?? payload?.data?.Data ?? payload?.data;
    const list = Array.isArray(rows) ? rows : rows && typeof rows === "object" ? Object.values(rows) : [];
    console.log(`\nsearch "${query}": ${list.length} rows`);
    for (const row of list.slice(0, 8)) {
      console.log(JSON.stringify(row).slice(0, 500));
    }
  } catch (error) {
    console.log(`search "${query}" failed: ${error.message}`);
  }
}

async function probeQuotePage(symbol) {
  const url = `https://quote.eastmoney.com/us/${symbol}.html`;
  try {
    const response = await fetch(url, {
      headers: {
        "accept": "text/html,application/xhtml+xml",
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
      }
    });
    const html = await response.text();
    const links = [...new Set(
      [...html.matchAll(/guba\.eastmoney\.com\/list,([^"'&<>]+)\.html/g)].map(match => match[1])
    )];
    console.log(`${symbol} quote page: ${response.status}, ${html.length} bytes, guba links: ${links.join(", ") || "none"}`);
  } catch (error) {
    console.log(`${symbol} quote page failed: ${error.message}`);
  }
}

async function main() {
  const client = createEastmoneyClient({
    rateLimitMs: 500,
    timeoutMs: 10000
  });
  if (flags.has("--search")) {
    await dumpSearch(client, "纳斯达克");
    await dumpSearch(client, "AAPL");
  }
  if (flags.has("--quote")) {
    await probeQuotePage("NDX");
    await probeQuotePage("IXIC");
    await probeQuotePage("QQQ");
    await probeQuotePage("SPY");
    await probeQuotePage("AAPL");
  }
  if (flags.has("--search") || flags.has("--quote")) return;

  const now = new Date();
  for (const code of candidates) {
    const stock = { code, name: code };
    try {
      const payload = await client.fetchGubaPage(stock, { page: 1, pageSize: 5, retries: 0 });
      const posts = parseGubaPage(payload, stock, now);
      console.log(`${code} api: ${posts.length} posts${preview(posts)}`);
    } catch (error) {
      console.log(`${code} api failed: ${error.message}`);
    }
    try {
      const html = await client.fetchGubaHtml(stock, { retries: 0 });
      const posts = parseGubaHtml(html, stock, now);
      console.log(`${code} html: ${posts.length} posts (${html.length} bytes)${preview(posts)}`);
    } catch (error) {
      console.log(`${code} html failed: ${error.message}`);
    }
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

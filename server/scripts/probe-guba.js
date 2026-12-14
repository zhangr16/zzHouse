const fs = require("node:fs");
const path = require("node:path");
const { createEastmoneyClient } = require("../sentiment/eastmoney/client");
const { parseGubaPage, parseGubaHtml } = require("../sentiment/eastmoney/parser");

const stockFile = process.env.EASTMONEY_STOCKS_FILE
  || path.join(__dirname, "../sentiment/eastmoney/stocks.json");
const stocks = JSON.parse(fs.readFileSync(stockFile, "utf8"));
const codes = process.argv.slice(2).filter(item => !item.startsWith("--"));
const selected = (codes.length ? codes : stocks.slice(0, 5).map(stock => stock.code))
  .map(code => stocks.find(stock => String(stock.code) === String(code)) || { code: String(code), name: String(code) });

function isBlocked(html) {
  return /身份核实|安全验证|人机验证|验证码|访问过于频繁|access denied/i.test(String(html || ""));
}

async function main() {
  const client = createEastmoneyClient({ rateLimitMs: 300, timeoutMs: 10000 });
  for (const stock of selected) {
    const result = { code: stock.code, name: stock.name };
    try {
      const payload = await client.fetchGubaPage(stock, { page: 1, pageSize: 30, retries: 1 });
      const rows = Array.isArray(payload?.re) ? payload.re : [];
      result.api = { rows: rows.length, posts: parseGubaPage(payload, stock).length, count: payload?.count ?? null };
    } catch (error) {
      result.api = { error: error.message, status: error.status || null };
    }
    try {
      const html = await client.fetchGubaHtml(stock, { page: 1, retries: 1 });
      result.html = {
        bytes: html.length,
        links: (html.match(/\/news,\d{5,6},\d+\.html/g) || []).length,
        posts: parseGubaHtml(html, stock).length,
        blocked: isBlocked(html),
        title: (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim().slice(0, 80)
      };
    } catch (error) {
      result.html = { error: error.message, status: error.status || null };
    }
    console.log(JSON.stringify(result));
  }
}

main().catch(error => {
  console.error(`guba probe failed: ${error.message}`);
  process.exitCode = 1;
});

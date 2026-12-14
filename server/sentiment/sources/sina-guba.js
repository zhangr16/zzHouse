const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_RATE_LIMIT_MS = 900;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function stripHtml(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/\s+/g, " ")
    .trim();
}

function parseCount(value) {
  const number = Number(String(value || "").replace(/[^\d]/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function shanghaiDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function parseSinaPublishedAt(value, now = new Date()) {
  const text = String(value || "").trim();
  if (!text) return now.toISOString();
  const absolute = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (absolute) {
    const date = new Date(
      Number(absolute[1]),
      Number(absolute[2]) - 1,
      Number(absolute[3]),
      Number(absolute[4] || 0),
      Number(absolute[5] || 0)
    );
    return Number.isNaN(date.getTime()) ? now.toISOString() : date.toISOString();
  }
  const relative = text.match(/^(今天|昨天)\s*(\d{1,2}):(\d{2})/);
  if (relative) {
    const date = new Date(now);
    if (relative[1] === "昨天") date.setDate(date.getDate() - 1);
    date.setHours(Number(relative[2]), Number(relative[3]), 0, 0);
    return date.toISOString();
  }
  const monthDay = text.match(/(\d{1,2})月(\d{1,2})日(?:\s*(\d{1,2}):(\d{2}))?/);
  if (monthDay) {
    let year = now.getFullYear();
    const date = new Date(
      year,
      Number(monthDay[1]) - 1,
      Number(monthDay[2]),
      Number(monthDay[3] || 0),
      Number(monthDay[4] || 0)
    );
    if (date.getTime() > now.getTime() + 86400000) {
      year -= 1;
      date.setFullYear(year);
    }
    return date.toISOString();
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? now.toISOString() : parsed.toISOString();
}

function toSinaSymbol(code) {
  const value = String(code || "").trim();
  if (!/^\d{6}$/.test(value)) return "";
  if (/^(6|9)/.test(value)) return `sh${value}`;
  if (/^(0|2|3)/.test(value)) return `sz${value}`;
  if (/^(4|8)/.test(value)) return `bj${value}`;
  return "";
}

function parseSinaGubaHtml(html, stock, now = new Date()) {
  const text = String(html || "");
  if (!text.trim()) return [];
  const posts = [];
  const seen = new Set();
  const rows = [...text.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  for (const match of rows) {
    const row = match[1];
    const link = row.match(/<a\b[^>]*href=["']([^"']*[?&]s=thread[^"']*?\btid=(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!link || seen.has(link[2])) continue;
    const title = stripHtml(link[3]);
    if (!title) continue;
    seen.add(link[2]);
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(cell => stripHtml(cell[1]));
    const authorMatch = row.match(/<div\b[^>]*class=["'][^"']*\bauthor\b[^"']*["'][^>]*>[\s\S]*?<a\b([^>]*)>([\s\S]*?)<\/a>/i);
    const authorAttrs = authorMatch?.[1] || "";
    const author = stripHtml(authorMatch?.[2] || "") || stripHtml(authorAttrs.match(/title=["']([^"']+)["']/i)?.[1] || "") || "新浪股吧用户";
    const userId = authorAttrs.match(/href=["'][^"']*\/u\/(\d+)[^"']*["']/i)?.[1] || author;
    const timeText = cells[cells.length - 1] || "";
    const sourceUrl = new URL(link[1], "https://guba.sina.com.cn/").href;
    posts.push({
      id: `sina-${link[2]}`,
      title,
      content: "",
      author,
      authorId: userId,
      stockCode: String(stock.code),
      stockName: String(stock.name || stock.code),
      readCount: parseCount(cells[0]),
      commentCount: parseCount(cells[1]),
      publishedAt: parseSinaPublishedAt(timeText, now),
      sourceUrl,
      source: "sina-guba"
    });
  }
  return posts;
}

function createSinaGubaSource(options = {}) {
  const timeoutMs = Math.max(1000, Number(options.timeoutMs || DEFAULT_TIMEOUT_MS));
  const rateLimitMs = Math.max(300, Number(options.rateLimitMs || DEFAULT_RATE_LIMIT_MS));
  const fetchImpl = options.fetchImpl || fetch;
  let nextRequestAt = 0;

  async function waitForSlot() {
    const delay = Math.max(0, nextRequestAt - Date.now());
    if (delay) await sleep(delay);
    nextRequestAt = Date.now() + rateLimitMs;
  }

  async function fetchHtml(stock, page) {
    const symbol = toSinaSymbol(stock.code);
    if (!symbol) throw new Error(`invalid sina stock code: ${stock.code}`);
    await waitForSlot();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `https://guba.sina.com.cn/?s=bar&name=${encodeURIComponent(symbol)}&type=0&page=${page}`;
      const response = await fetchImpl(url, {
        headers: {
          "accept": "text/html,application/xhtml+xml",
          "accept-language": "zh-CN,zh;q=0.9",
          "referer": "https://guba.sina.com.cn/",
          "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
        },
        signal: controller.signal
      });
      if (!response.ok) {
        const error = new Error(`sina guba HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      return new TextDecoder("gb18030").decode(buffer);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    name: "sina-guba",
    async fetchPosts(stock, { pages = 1, pageSize = 30, now = new Date() } = {}) {
      const posts = [];
      const seen = new Set();
      const maxPages = Math.max(1, Math.min(10, Number(pages) || 1));
      const limit = Math.max(5, Number(pageSize) || 30);
      for (let page = 1; page <= maxPages; page += 1) {
        const html = await fetchHtml(stock, page);
        const parsed = parseSinaGubaHtml(html, stock, now);
        const newPosts = parsed.filter(post => !seen.has(post.id));
        newPosts.forEach(post => seen.add(post.id));
        posts.push(...newPosts);
        if (parsed.length < limit) break;
      }
      if (!posts.length) throw new Error("sina guba returned no posts");
      return {
        posts: posts.slice(0, Math.max(limit * maxPages, limit)),
        source: "sina-guba",
        rowsSeen: posts.length
      };
    }
  };
}

module.exports = {
  createSinaGubaSource,
  parseSinaGubaHtml,
  parseSinaPublishedAt,
  toSinaSymbol,
  shanghaiDateKey
};

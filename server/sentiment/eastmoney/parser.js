function pick(source, keys, fallback = undefined) {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return fallback;
}

function toNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value ?? "").replace(/,/g, "").trim();
  if (!text || text === "-" || text === "--") return null;
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const number = Number(match[0]);
  if (!Number.isFinite(number)) return null;
  if (text.includes("亿")) return number * 100000000;
  if (text.includes("万")) return number * 10000;
  return number;
}

function stripHtml(value) {
  return String(value ?? "")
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

function toIso(value, now = new Date()) {
  if (value === undefined || value === null || value === "") return now.toISOString();
  if (typeof value === "number" || /^\d{10,13}$/.test(String(value))) {
    const number = Number(value);
    const date = new Date(number < 100000000000 ? number * 1000 : number);
    return Number.isNaN(date.getTime()) ? now.toISOString() : date.toISOString();
  }
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text) || /^\d{4}\/\d{2}\/\d{2}/.test(text)) {
    const date = new Date(text.replace(/\//g, "-"));
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  const monthDay = text.match(/^(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})/);
  if (monthDay) {
    const date = new Date(now.getFullYear(), Number(monthDay[1]) - 1, Number(monthDay[2]), Number(monthDay[3]), Number(monthDay[4]));
    return date.toISOString();
  }
  const relative = text.match(/^(今天|昨天)\s*(\d{1,2}):(\d{2})/);
  if (relative) {
    const offset = relative[1] === "昨天" ? 1 : 0;
    const date = new Date(now);
    date.setDate(date.getDate() - offset);
    date.setHours(Number(relative[2]), Number(relative[3]), 0, 0);
    return date.toISOString();
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? now.toISOString() : parsed.toISOString();
}

function findArray(payload) {
  const candidates = [
    payload?.data?.list,
    payload?.data?.replies,
    payload?.data?.articles,
    payload?.data?.posts,
    payload?.data?.re,
    payload?.data?.re?.list,
    payload?.data?.re?.data,
    payload?.data?.data,
    payload?.data?.data?.re,
    payload?.result?.data?.list,
    payload?.result?.data?.re,
    payload?.result?.data?.re?.list,
    payload?.result?.list,
    payload?.result?.re,
    payload?.article_list?.re,
    payload?.list,
    payload?.re,
    payload?.re?.list,
    payload?.re?.data,
    payload?.data,
    payload
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate;
    if (candidate && typeof candidate === "object" && candidate.diff) {
      if (Array.isArray(candidate.diff)) return candidate.diff;
      return Object.values(candidate.diff);
    }
  }
  return [];
}

function normalizePost(raw, stock, now = new Date()) {
  const title = stripHtml(pick(raw, ["post_title", "title", "article_title", "name"], ""));
  const content = stripHtml(pick(raw, ["post_content", "content", "article_content", "summary", "digest"], ""));
  const authorSource = pick(raw, ["user_nickname", "post_user", "user_name", "author", "nickname"], "匿名用户");
  const authorObject = authorSource && typeof authorSource === "object" ? authorSource : null;
  const author = stripHtml(authorObject
    ? pick(authorObject, ["user_nickname", "nickname", "user_name", "name"], "匿名用户")
    : authorSource) || "匿名用户";
  const authorId = String(pick(
    raw,
    ["user_id", "author_id", "post_user_id", "uid"],
    authorObject ? pick(authorObject, ["user_id", "author_id", "uid", "id"], author) : author
  ));
  const id = String(pick(raw, ["post_id", "article_id", "id", "reply_id"], "") || `${stock.code}-${authorId}-${title}-${content}`.slice(0, 120));
  const stockCode = String(pick(raw, ["stockbar_code", "stock_code", "code"], stock.code));
  const stockName = stripHtml(pick(raw, ["stockbar_name", "stock_name", "name"], stock.name));
  const publishedAt = toIso(pick(raw, ["post_publish_time", "publish_time", "create_time", "post_time", "time"], ""), now);
  const rawSourceUrl = pick(raw, ["post_url", "url", "source_url"], "");
  const sourceUrl = rawSourceUrl
    ? normalizeGubaUrl(rawSourceUrl)
    : (/^\d+$/.test(id) ? `https://guba.eastmoney.com/news,${stockCode},${id}.html` : "");
  return {
    id,
    stockCode,
    stockName,
    title,
    content,
    author,
    authorId,
    publishedAt,
    readCount: toNumber(pick(raw, ["post_click_count", "click_count", "read_count", "views", "view_count"], 0)) || 0,
    commentCount: toNumber(pick(raw, ["post_comment_count", "comment_count", "reply_count", "comments"], 0)) || 0,
    sourceUrl
  };
}

function parseGubaPage(payload, stock, now = new Date()) {
  return findArray(payload)
    .map(raw => normalizePost(raw, stock, now))
    .filter(post => post.title || post.content);
}

function decodeEntities(value) {
  return String(value ?? "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

function normalizeGubaUrl(href) {
  let url = decodeEntities(href).trim();
  if (url.startsWith("//")) return `https:${url}`;
  if (url.startsWith("/")) return `https://guba.eastmoney.com${url}`;
  if (!/^https?:/i.test(url)) return `https://guba.eastmoney.com/${url.replace(/^\.?\//, "")}`;
  return url;
}

function htmlClassText(block, className) {
  const pattern = new RegExp(`<(span|td|div|em|a)[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`, "i");
  const match = block.match(pattern);
  return match ? stripHtml(match[2]) : "";
}

function htmlLinkTitle(anchorTag, innerHtml) {
  const titleMatch = anchorTag.match(/\btitle=["']([^"']*)["']/i);
  return stripHtml(titleMatch ? decodeEntities(titleMatch[1]) : innerHtml);
}

function htmlTimeText(block) {
  const text = stripHtml(block);
  const match = text.match(/(?:20\d{2}[-/])?\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?|(?:今天|昨天)\s*\d{1,2}:\d{2}/);
  return match ? match[0] : "";
}

function htmlMetricText(block, labels) {
  const text = stripHtml(block);
  for (const label of labels) {
    const match = text.match(new RegExp(`${label}\\s*[:：]?\\s*(\\d+(?:\\.\\d+)?\\s*[万亿]?)`));
    if (match) return match[1];
  }
  return "";
}

function htmlAuthorText(block) {
  const match = block.match(/<a[^>]+href=["'][^"']*(?:\/user\/|blog|space)[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
  return match ? stripHtml(match[1]) : "";
}

function htmlTitleAnchor(block) {
  const titleBlock = block.match(/<div[^>]*class=["'][^"']*\btitle\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const scope = titleBlock ? titleBlock[1] : block;
  const link = scope.match(/<a\b([^>]*)>([\s\S]*?)<\/a>/i);
  if (!link) return null;
  const attrs = link[1];
  const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1] || "";
  return {
    href,
    postId: attrs.match(/\bdata-postid=["'](\d+)["']/i)?.[1] || "",
    title: htmlLinkTitle(link[0], link[2]),
    guba: href.match(/\/news,(\d{5,6}),(\d+)\.html/i)
  };
}

function parseListitemRows(text, stock) {
  const rows = [];
  const rowPattern = /<tr[^>]*class=["'][^"']*\blistitem\b[^"']*["'][^>]*>([\s\S]*?)<\/tr>/gi;
  let match;
  while ((match = rowPattern.exec(text))) {
    const block = match[1];
    const anchor = htmlTitleAnchor(block);
    if (!anchor?.title) continue;
    if (anchor.guba && anchor.guba[1] !== String(stock.code)) continue;
    const id = anchor.guba ? anchor.guba[2] : anchor.postId;
    if (!id) continue;
    rows.push({
      id,
      stockCode: anchor.guba ? anchor.guba[1] : String(stock.code),
      title: anchor.title,
      author: htmlClassText(block, "author") || htmlAuthorText(block) || "股吧用户",
      readCount: toNumber(htmlClassText(block, "read")) || 0,
      commentCount: toNumber(htmlClassText(block, "reply")) || 0,
      time: htmlClassText(block, "update") || htmlTimeText(block),
      sourceUrl: normalizeGubaUrl(anchor.href)
    });
  }
  return rows;
}

function parseGubaHtml(html, stock, now = new Date()) {
  const text = String(html || "");
  if (!text.trim()) return [];

  let rows = parseListitemRows(text, stock);

  if (!rows.length) {
    const blocks = text.split(/<[a-z][\w:-]*[^>]*class=["'][^"']*\bnormal_post\b[^"']*["'][^>]*>/i);
    for (let index = 1; index < blocks.length; index += 1) {
      const block = blocks[index];
      const link = block.match(/<a\b[^>]*href=["']([^"']*\/news,(\d{5,6}),(\d+)\.html[^"']*)["'][^>]*>([\s\S]*?)<\/a>/i);
      if (!link) continue;
      if (link[2] !== String(stock.code)) continue;
      const anchorTag = link[0].match(/^<a\b[^>]*>/i)?.[0] || "";
      rows.push({
        id: link[3],
        stockCode: link[2],
        title: htmlLinkTitle(anchorTag, link[4]),
        author: htmlClassText(block, "l3") || htmlClassText(block, "author") || htmlAuthorText(block) || "股吧用户",
        readCount: toNumber(htmlClassText(block, "l1")) || toNumber(htmlClassText(block, "read")) || toNumber(htmlMetricText(block, ["阅读", "浏览", "点击"])) || 0,
        commentCount: toNumber(htmlClassText(block, "l2")) || toNumber(htmlClassText(block, "reply")) || toNumber(htmlMetricText(block, ["评论", "回复"])) || 0,
        time: htmlClassText(block, "l5") || htmlClassText(block, "update") || htmlTimeText(block),
        sourceUrl: normalizeGubaUrl(link[1])
      });
    }
  }

  if (!rows.length) {
    const linkPattern = /<a\b[^>]*href=["']([^"']*\/news,(\d{5,6}),(\d+)\.html[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
    const seen = new Set();
    let match;
    while ((match = linkPattern.exec(text))) {
      if (seen.has(match[3])) continue;
      if (match[2] !== String(stock.code)) continue;
      seen.add(match[3]);
      const anchorTag = match[0].match(/^<a\b[^>]*>/i)?.[0] || "";
      const title = htmlLinkTitle(anchorTag, match[4]);
      if (!title) continue;
      rows.push({
        id: match[3],
        stockCode: match[2],
        title,
        author: "股吧用户",
        readCount: 0,
        commentCount: 0,
        time: "",
        sourceUrl: normalizeGubaUrl(match[1])
      });
    }
  }

  return rows
    .map(row => normalizePost({
      post_id: row.id,
      stockbar_code: row.stockCode || stock.code,
      stockbar_name: stock.name,
      post_title: row.title,
      post_content: "",
      user_nickname: row.author,
      user_id: row.author,
      post_publish_time: row.time || now,
      post_click_count: row.readCount,
      post_comment_count: row.commentCount,
      post_url: row.sourceUrl
    }, stock, now))
    .filter(post => post.title);
}

function parseIndexQuote(payload) {
  const data = payload?.data || {};
  const change = toNumber(data.f170);
  const amount = toNumber(data.f48);
  const price = toNumber(data.f43);
  const quote = {
    indexName: stripHtml(data.f58 || data.f14 || "上证指数"),
    indexPrice: price,
    indexChange: change ?? toNumber(data.f3) ?? null,
    totalAmount: amount ?? toNumber(data.f6) ?? 0
  };
  const countFields = {
    advance: "f104",
    decline: "f105",
    flat: "f106",
    limitUp: "f107",
    limitDown: "f108"
  };
  for (const [key, field] of Object.entries(countFields)) {
    const value = toNumber(data[field]);
    if (value !== null) quote[key] = value;
  }
  if (Number.isFinite(quote.advance) && Number.isFinite(quote.decline)) {
    const active = quote.advance + quote.decline;
    quote.breadth = active ? (quote.advance / active) * 100 : null;
  }
  return quote;
}

function parseMarketOverview(payload) {
  if (!payload) return parseIndexQuote({});
  const shanghai = parseIndexQuote(payload.shanghai ?? payload);
  if (!payload.shenzhen) return shanghai;
  const shenzhen = parseIndexQuote(payload.shenzhen);
  const overview = {
    indexName: shanghai.indexName || "上证指数",
    indexPrice: shanghai.indexPrice ?? null,
    indexChange: shanghai.indexChange ?? null,
    totalAmount: (shanghai.totalAmount || 0) + (shenzhen.totalAmount || 0)
  };
  for (const key of ["advance", "decline", "flat", "limitUp", "limitDown"]) {
    const values = [shanghai[key], shenzhen[key]].filter(value => Number.isFinite(value));
    if (values.length) overview[key] = values.reduce((total, value) => total + value, 0);
  }
  if (Number.isFinite(overview.advance) && Number.isFinite(overview.decline)) {
    const active = overview.advance + overview.decline;
    overview.breadth = active ? (overview.advance / active) * 100 : null;
  }
  return overview;
}

function parseIndexKline(payload) {
  const rows = payload?.data?.klines;
  if (!Array.isArray(rows)) return [];
  return rows
    .map(line => {
      const parts = String(line).split(",");
      if (parts.length < 7) return null;
      const row = {
        date: parts[0],
        open: toNumber(parts[1]),
        close: toNumber(parts[2]),
        high: toNumber(parts[3]),
        low: toNumber(parts[4]),
        volume: toNumber(parts[5]) || 0,
        amount: toNumber(parts[6]) || 0,
        amplitude: toNumber(parts[7]),
        changePercent: toNumber(parts[8]),
        changeAmount: toNumber(parts[9]),
        turnover: toNumber(parts[10])
      };
      return row.date && [row.open, row.close, row.high, row.low].every(Number.isFinite) ? row : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function parseMarketList(payload) {
  const rows = findArray(payload);
  let advance = 0;
  let decline = 0;
  let flat = 0;
  let limitUp = 0;
  let limitDown = 0;
  let totalAmount = 0;
  for (const row of rows) {
    const change = toNumber(pick(row, ["f3", "changePercent", "change"], null));
    if (change === null) continue;
    const code = String(pick(row, ["f12", "code"], ""));
    const name = stripHtml(pick(row, ["f14", "name"], ""));
    const amount = toNumber(pick(row, ["f6", "amount"], 0)) || 0;
    totalAmount += amount;
    if (change > 0) advance += 1;
    else if (change < 0) decline += 1;
    else flat += 1;
    const isWideLimit = /^(30|68|8)/.test(code);
    const limit = /ST/i.test(name) ? 4.8 : isWideLimit ? 19.5 : 9.8;
    if (change >= limit) limitUp += 1;
    if (change <= -limit) limitDown += 1;
  }
  const active = advance + decline;
  return {
    advance,
    decline,
    flat,
    limitUp,
    limitDown,
    totalAmount,
    breadth: active ? (advance / active) * 100 : null,
    sampleSize: rows.length,
    sampleLimited: rows.length < 500
  };
}

module.exports = {
  parseGubaPage,
  parseGubaHtml,
  parseIndexQuote,
  parseMarketOverview,
  parseIndexKline,
  parseMarketList,
  stripHtml,
  toNumber
};

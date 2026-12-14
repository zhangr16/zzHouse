const { createSinaGubaSource } = require("../sentiment/sources/sina-guba");

const HEADERS = {
  "accept-language": "zh-CN,zh;q=0.9",
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
};
const codes = process.argv.slice(2).filter(item => !item.startsWith("--"));
const selected = codes.length ? codes : ["600000"];

function isBlocked(text) {
  return /身份核实|安全验证|人机验证|验证码|访问过于频繁|重新登录|请刷新页面/.test(String(text || ""));
}

function preview(value, length = 48) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, length);
}

async function probeSina(code) {
  const stock = { code, name: code };
  try {
    const source = createSinaGubaSource({ timeoutMs: 10000, rateLimitMs: 500 });
    const result = await source.fetchPosts(stock, { pages: 1, pageSize: 30, now: new Date() });
    const latest = result.posts.map(post => post.publishedAt).sort().at(-1);
    return {
      source: "sina-guba",
      ok: true,
      posts: result.posts.length,
      latest,
      sample: preview(result.posts[0]?.title)
    };
  } catch (error) {
    return { source: "sina-guba", ok: false, error: error.message, status: error.status || null };
  }
}

async function probeThs(code) {
  try {
    const response = await fetch(`https://guba.10jqka.com.cn/${encodeURIComponent(code)}/`, {
      headers: { ...HEADERS, "accept": "text/html,application/xhtml+xml", "referer": "https://guba.10jqka.com.cn/" }
    });
    const text = await response.text();
    const pids = [...text.matchAll(/data-pid="(\d+)"/g)].map(match => match[1]);
    const contents = [...text.matchAll(/<div[^>]*class="word-content"[^>]*>([\s\S]*?)<\/div>/gi)]
      .map(match => preview(match[1].replace(/<[^>]+>/g, " ")));
    return {
      source: "10jqka-guba",
      ok: response.ok && pids.length > 0,
      status: response.status,
      bytes: text.length,
      items: new Set(pids).size,
      sample: contents[0] || "",
      blocked: isBlocked(text),
      note: /<title>同花顺投顾平台<\/title>/i.test(text) ? "页面偏投顾内容流，股票针对性需进一步验证" : ""
    };
  } catch (error) {
    return { source: "10jqka-guba", ok: false, error: error.message };
  }
}

async function probeXueqiu(code) {
  const symbol = /^(6|9)/.test(code) ? `SH${code}` : `SZ${code}`;
  try {
    const home = await fetch("https://xueqiu.com/", { headers: HEADERS });
    const cookies = typeof home.headers.getSetCookie === "function" ? home.headers.getSetCookie() : [];
    const cookie = cookies.map(value => value.split(";")[0]).join("; ");
    const response = await fetch(`https://xueqiu.com/statuses/search.json?count=10&comment=0&symbol=${symbol}&hl=0&source=all&sort=time&page=1`, {
      headers: { ...HEADERS, "accept": "application/json", "referer": "https://xueqiu.com/", ...(cookie ? { cookie } : {}) }
    });
    const text = await response.text();
    let posts = 0;
    try {
      const payload = JSON.parse(text);
      posts = Array.isArray(payload?.list) ? payload.list.length : 0;
    } catch {}
    return {
      source: "xueqiu",
      ok: response.ok && posts > 0,
      status: response.status,
      posts,
      blocked: isBlocked(text),
      error: response.ok ? null : preview(text, 100)
    };
  } catch (error) {
    return { source: "xueqiu", ok: false, error: error.message };
  }
}

async function main() {
  for (const code of selected) {
    console.log(`\n${code}`);
    for (const probe of [probeSina, probeThs, probeXueqiu]) {
      console.log(JSON.stringify(await probe(code)));
    }
  }
}

main().catch(error => {
  console.error(`guba source probe failed: ${error.message}`);
  process.exitCode = 1;
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseSinaGubaHtml, parseSinaPublishedAt, toSinaSymbol } = require("./sina-guba");
const { createGubaFallbackChain } = require("./guba-fallback");

const fixture = `
<table>
  <tr class="tit_tr"><th>点击</th><th>回复</th><th>标题</th><th>作者</th><th>发表时间</th></tr>
  <tr>
    <td><span class="red">364</span></td>
    <td><span class="red">12</span></td>
    <td><a href="/?s=thread&tid=949566&bid=977" class=" linkblack f14">银行板块今天能不能突破</a></td>
    <td><div class="author"><a href='/u/6195761309' title='敬业的罗伯特'>敬业的罗伯特</a></div></td>
    <td>12月9日 10:30</td>
  </tr>
  <tr class="tr2">
    <td><span class="red">88</span></td>
    <td><span class="red">3</span></td>
    <td><a href="/?s=thread&tid=949563&bid=977" class=" linkblack f14">看空，等回调</a></td>
    <td><div class="author"><a href='/u/3031084391' title='新浪财经客户端'>新浪财经客户端</a></div></td>
    <td>12月8日 15:01</td>
  </tr>
</table>`;

test("新浪股票代码会转换成 sh/sz/bj 前缀", () => {
  assert.equal(toSinaSymbol("600000"), "sh600000");
  assert.equal(toSinaSymbol("300059"), "sz300059");
  assert.equal(toSinaSymbol("830799"), "bj830799");
  assert.equal(toSinaSymbol("AAPL"), "");
});

test("新浪股吧 HTML 可以解析标题、作者、阅读和评论", () => {
  const posts = parseSinaGubaHtml(fixture, { code: "600000", name: "浦发银行" }, new Date("2026-12-10T12:00:00+08:00"));
  assert.equal(posts.length, 2);
  assert.equal(posts[0].title, "银行板块今天能不能突破");
  assert.equal(posts[0].author, "敬业的罗伯特");
  assert.equal(posts[0].readCount, 364);
  assert.equal(posts[0].commentCount, 12);
  assert.equal(posts[0].source, "sina-guba");
  assert.match(posts[0].sourceUrl, /tid=949566/);
  assert.equal(new Date(posts[0].publishedAt).getMonth(), 11);
});

test("新浪无年份日期会推断最近一年", () => {
  const now = new Date("2026-01-03T12:00:00+08:00");
  const published = new Date(parseSinaPublishedAt("12月30日", now));
  assert.equal(published.getFullYear(), 2025);
  assert.equal(published.getMonth(), 11);
});

test("备用源链会在第一个源失败时继续尝试下一个源", async () => {
  const chain = createGubaFallbackChain({
    sources: [
      { name: "broken", async fetchPosts() { throw new Error("blocked"); } },
      { name: "works", async fetchPosts() { return { posts: [{ id: "1", title: "看多" }], source: "works" }; } }
    ]
  });
  const result = await chain.fetchPosts({ code: "600000" }, {});
  assert.equal(result.source, "works");
  assert.equal(result.posts.length, 1);
  assert.equal(result.attempts[0].source, "broken");
});

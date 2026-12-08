# 东方财富情绪采集

该模块只使用东方财富数据：

- 东方财富股吧帖子、阅读数和评论数
- 东方财富人气与讨论量代理指标
- 东方财富指数行情与市场横截面

市场宽度和涨跌家数优先取上证指数、深证成指行情中的涨跌家数字段，成交额取沪深两市之和。行情列表仅作兜底，且样本不足 500 行时不会用于计算市场宽度，避免把“涨幅前 100 名”误当成全市场。

## 采集

```bash
cd server
npm run crawl:eastmoney -- --limit=20 --pages=1 --page-size=30
```

`--limit` 用于控制股票数量，首次接入建议先用 20 只验证接口和解析结果。

### 按日期回补

```bash
npm run backfill:eastmoney -- --date=2026-12-02,2026-12-04 --limit=50 --page-size=50 --max-pages=20
```

回补任务按每只股票的股吧历史列表向前分页，只保留目标交易日的帖子。优先使用股吧 JSON 接口；连续 3 只股票都返回空列表时，会自动切换为 HTML 列表分页，兼容 `list,600000,f_2.html` 和 `list,600000_2.html` 两种分页格式。成功结果会写入对应的 `raw` 与 `daily` 文件，并把 `daily` 历史重新合并到 `latest.json`、`seed.json`。如果目标日没有抓到帖子，不会写入快照。

历史回补的行情来自东财指数 K 线，只能完整取得指数点位、涨跌幅和成交额；历史涨跌家数和涨跌停数量无法从当日 K 线还原，因此 `meta.marketDataPartial` 会为 `true`。

## 输出

```text
server/data/eastmoney/raw/YYYY-MM-DD/posts.jsonl
server/data/eastmoney/raw/YYYY-MM-DD/market.json
server/data/eastmoney/daily/YYYY-MM-DD.json
server/data/eastmoney/latest.json
```

`latest.json` 超过 `EASTMONEY_MAX_AGE_HOURS` 后会被判定为过期，API 自动回退到 mock 数据。

## 逆向仓位策略

`strategy.js` 把聚合后的情绪快照翻译成整体情绪参考：情绪温度越低，参考权益仓位越高；情绪温度越高，参考权益仓位越低。默认映射为 `0-20 → 85%`、`20-40 → 70%`、`40-60 → 50%`、`60-75 → 30%`、`75-100 → 15%`，再根据历史分位、交易拥挤度和价格确认做 5 个百分点级别微调。看板页面只展示这个整体参考，不要求填写个人仓位。

该模块只做仓位管理：

- 不做空、不加杠杆
- 单次调仓不超过 20 个百分点
- 极端情绪分 2-5 批执行
- 情绪偏冷但指数仍在加速下跌时等待止跌确认
- 历史样本少于 20 天时进入观察模式，不输出强交易建议

策略会在 `server/sentiment/service.js` 中动态附加到接口返回值，因此旧的 `latest.json` 不需要重新采集也能看到新的 `strategy` 字段。运行 `npm run test:strategy` 可以验证极端高、极端低、中性、观察模式和分批计划。

## 量化走势

`server/sentiment/quant/` 提供独立的趋势评分与滚动回测：使用最近 240 个交易日 K 线，按均线结构、动量、RSI、量能和波动率计算 `0-100` 趋势评分，并统计当前评分区间过去在未来 5/20 日的表现。它不预测具体点位，回测未计交易成本和滑点。

```bash
npm run test:quant
```

## 接口覆盖

接口地址可以通过环境变量覆盖：

```text
EASTMONEY_GUBA_API
EASTMONEY_GUBA_HTML
EASTMONEY_GUBA_HTML_PAGE
EASTMONEY_QUOTE_API
EASTMONEY_INDEX_LIST_API
EASTMONEY_INDEX_KLINE_API
EASTMONEY_MARKET_LIST_API
```

解析器兼容常见的 `re`、`data.list`、`data.diff`、`result.data.list` 以及 JSONP 包裹格式。股吧接口返回空列表或请求失败时，采集器会自动请求 `EASTMONEY_GUBA_HTML` 指向的股吧列表页并从 HTML 中提取帖子链接。

如果日志出现 `api returned no posts`，会同时打印响应摘要；出现 `html fallback returned no posts` 时，会打印页面字节数与新闻链接数量，便于判断是接口字段变化还是触发了访问限制。

如果东方财富调整 HTML 分页路径，可以把 `EASTMONEY_GUBA_HTML_PAGE` 设置为包含 `{code}` 和 `{page}` 的模板，例如：

```bash
EASTMONEY_GUBA_HTML_PAGE='https://guba.eastmoney.com/list,{code},f_{page}.html' \
  npm run backfill:eastmoney -- --date=2026-12-02,2026-12-04 --max-pages=20
```

默认地址来自东方财富公开页面常用接口，首次运行如果遇到 403、404 或解析失败，应先在浏览器 Network 面板确认当前可用地址，再通过上述环境变量覆盖，不要通过提高频率或绕过访问限制解决。

## 合规

默认请求间隔为 450ms，遇到连续失败会中止采集。请遵守东方财富服务条款、robots 规则和数据使用限制，不要提高请求频率、绕过登录或验证码，也不要将采集内容用于未授权传播。

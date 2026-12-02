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

## 接口覆盖

接口地址可以通过环境变量覆盖：

```text
EASTMONEY_GUBA_API
EASTMONEY_GUBA_HTML
EASTMONEY_QUOTE_API
EASTMONEY_INDEX_LIST_API
EASTMONEY_INDEX_KLINE_API
EASTMONEY_MARKET_LIST_API
```

解析器兼容常见的 `re`、`data.list`、`data.diff`、`result.data.list` 以及 JSONP 包裹格式。股吧接口返回空列表或请求失败时，采集器会自动请求 `EASTMONEY_GUBA_HTML` 指向的股吧列表页并从 HTML 中提取帖子链接。

如果日志出现 `api returned no posts`，会同时打印响应摘要；出现 `html fallback returned no posts` 时，会打印页面字节数与新闻链接数量，便于判断是接口字段变化还是触发了访问限制。

默认地址来自东方财富公开页面常用接口，首次运行如果遇到 403、404 或解析失败，应先在浏览器 Network 面板确认当前可用地址，再通过上述环境变量覆盖，不要通过提高频率或绕过访问限制解决。

## 合规

默认请求间隔为 450ms，遇到连续失败会中止采集。请遵守东方财富服务条款、robots 规则和数据使用限制，不要提高请求频率、绕过登录或验证码，也不要将采集内容用于未授权传播。

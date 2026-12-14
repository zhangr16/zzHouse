# 云上禅寺 + 散户情绪数据服务

这是云上禅寺多人 MVP 的 CloudBase 云托管 WebSocket 服务。当前版本支持：

- 房间加入/离开
- 最多 10 人同房间（可用 `MAX_PLAYERS` 调整）
- 玩家位置、朝向、行走状态同步
- 跪拜、炫技、敲钟、木鱼、上香动作广播
- 同房间文字聊天与最近 50 条房间消息
- 心跳、断线清理、客户端自动重连
- 东方财富股吧情绪采集、每日聚合与散户情绪 API
- 东方财富基金历史净值、MA200 与长期持有参考接口
- 趋势评分、历史同分区统计与滚动回测 API

当前版本故意不接入数据库和账号体系，房间状态全部在服务进程内存中，适合先验证多人体验。

## 本地运行

```bash
cd server
npm install
npm start
```

服务默认监听 `3000`，健康检查地址是 `http://127.0.0.1:3000/healthz`。

前端本地打开时可以通过 URL 覆盖联机地址：

```text
http://localhost:8000/cloud-worship/?ws=ws://127.0.0.1:3000/ws&room=demo
```

## 部署到 CloudBase 云托管

1. 在 CloudBase 控制台创建云托管服务，选择本目录作为代码来源。
2. 构建方式选择 Dockerfile，端口填写 `3000`。
3. 健康检查路径填写 `/healthz`。
4. 最小实例数和最大实例数都设为 `1`，避免缩容断开 WebSocket，也避免多实例导致房间状态分裂。
5. 开启公网访问，并绑定自定义域名；WebSocket 路径是 `/ws`。
6. 在前端 `cloud-worship/index.html` 中配置：

```html
<script>
  window.CLOUD_TEMPLE_WS = "wss://你的云托管域名/ws";
</script>
```

如果使用 CloudBase 默认域名，也需要把完整 `wss://` 地址填进去。

### 服务器上的数据更新

服务器上没有 macOS launchd，Docker 镜像默认使用服务内置调度器：

- `EASTMONEY_AUTO_CRAWL=1`
- `EASTMONEY_AUTO_CRAWL_TIMES=12:30,15:10`（北京时间）
- 工作日每天 12:30、15:10 各执行一次全量采集
- 服务启动时如果 `latest.json` 缺失或已超过 120 小时，会自动补跑一次

容器必须把持久化存储挂到 `/app/data`，否则容器重建后 `latest.json` 会丢失。CloudBase 云托管中建议挂载 CFS/持久卷到 `/app/data`，并保持最小、最大实例数都为 `1`，避免多个实例重复采集。

如果不想使用内置调度器，可以设置 `EASTMONEY_AUTO_CRAWL=0`，改用外部 cron、CloudBase 定时任务或 `docker exec` 执行：

```bash
docker exec <容器名> node scripts/crawl-eastmoney.js --limit=50 --page-size=30 --pages=1
```

采集结果仍会写入容器内的 `/app/data/eastmoney`，所以同样需要持久化目录。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 服务监听端口 |
| `MAX_PLAYERS` | `10` | 单房间最大人数，范围 2–20 |
| `SENTIMENT_DATA_FILE` | `sentiment/mock-sentiment.json` | 散户情绪 mock 数据文件路径 |
| `EASTMONEY_DATA_DIR` | `server/data/eastmoney` | 东方财富采集与快照目录 |
| `EASTMONEY_STOCKS_FILE` | `server/sentiment/eastmoney/stocks.json` | 股票池配置文件 |
| `EASTMONEY_STOCK_LIMIT` | `0` | 限制采集股票数量，`0` 表示全部 |
| `EASTMONEY_PAGE_SIZE` | `30` | 每只股票单页帖子数 |
| `EASTMONEY_PAGES` | `1` | 每只股票抓取页数 |
| `EASTMONEY_RATE_LIMIT_MS` | `450` | 请求间隔毫秒数，最低 200 |
| `EASTMONEY_MAX_AGE_HOURS` | `120` | 快照超过该时长后回退 mock |
| `EASTMONEY_MIN_COVERAGE_RATE` | `0.7` | 发布快照所需的最低股票覆盖率 |
| `EASTMONEY_MIN_STOCKS` | `20` | 发布快照所需的最少有效股票数 |
| `EASTMONEY_MIN_POSTS` | `100` | 发布快照所需的最少有效帖子数 |
| `EASTMONEY_MIN_QUALITY_SCORE` | `60` | 发布快照所需的最低数据质量分 |
| `EASTMONEY_GUBA_FALLBACK` | `1` | 东方财富股吧失败时是否切换到新浪股吧备用源，设为 `0` 可关闭 |
| `SINA_GUBA_RATE_LIMIT_MS` | `900` | 新浪股吧备用源请求间隔毫秒数，最低 300 |
| `EASTMONEY_AUTO_CRAWL` | `0`（Docker 镜像默认 `1`） | 是否在服务进程内定时采集 |
| `EASTMONEY_AUTO_CRAWL_TIMES` | `12:30,15:10` | 定时采集时间，北京时间，逗号分隔多个时间；旧的单值变量 `EASTMONEY_AUTO_CRAWL_TIME` 仍兼容 |
| `EASTMONEY_AUTO_CRAWL_STARTUP` | `1` | 启动时快照缺失或过期是否补跑一次 |
| `EASTMONEY_GUBA_API` | 东方财富股吧接口 | 可覆盖的股吧接口地址 |
| `EASTMONEY_GUBA_HTML` | 东方财富股吧列表页 | 接口返回空时使用的 HTML 兜底地址，`{code}` 会替换为股票代码 |
| `EASTMONEY_QUOTE_API` | 东方财富行情接口 | 可覆盖的指数行情接口地址 |
| `EASTMONEY_INDEX_LIST_API` | 东方财富指数列表接口 | 指数行情接口失败时，用于获取沪深指数涨跌家数的兜底地址 |
| `EASTMONEY_INDEX_KLINE_API` | 东方财富日 K 接口 | 用于“大A走势”上证指数日 K、成交额和 MA 均线 |
| `EASTMONEY_MARKET_LIST_API` | 东方财富行情列表接口 | 可覆盖的市场横截面接口地址 |
| `EASTMONEY_UT` | 东方财富公开请求参数 | 行情接口的公开 `ut` 参数，可按需覆盖 |

## 散户情绪数据接口

```text
GET /api/not-a-leek/sentiment?range=30
```

返回“我不是韭菜”情绪看板使用的数据。服务端优先读取 `server/data/eastmoney/latest.json`，没有可用快照时自动回退到东方财富口径的 mock 数据。

接口可选传入当前权益仓位，服务端会顺便返回分批调仓计划：

```text
GET /api/not-a-leek/sentiment?range=30&position=60
```

`position` 可以传 `0-1` 的小数或 `0-100` 的百分数，例如 `60` 表示当前六成仓。

看板页面本身只展示整体情绪和参考仓位，不要求输入个人仓位；`position` 参数仅用于外部调用或后续扩展。

### 手动刷新采集

```text
POST /api/not-a-leek/refresh
GET  /api/not-a-leek/refresh/status
```

页面右上角“刷新数据”和提示条里的“立即采集”走同一个刷新接口：先启动一次东方财富采集，再轮询状态，采集成功后自动重新加载看板。采集任务异步执行，接口会立即返回，不会阻塞页面。同一时间只允许一个采集任务运行；如果定时任务正在跑，刷新接口会返回 `crawl_running`。按钮和 `npm run refresh:seed` 使用同一套采集逻辑，不需要为了按钮生效额外执行命令。

如果一次采集中途连续失败，但前面已经抓到部分股票，采集器会保留这部分快照并标记 `meta.partial = true`；前端会提示实际覆盖了多少只股票，而不是把整次结果丢掉。

快照发布前会生成 `meta.quality`，综合股票覆盖率、有效帖子数、股票数、唯一作者数、历史天数和行情完整性计算 0-100 分。低于发布门槛时，本次结果只写入 `daily/{日期}.json` 供审计，不会覆盖 `latest.json` 或 `seed.json`；单个股票的回填也不能覆盖覆盖充分的实时快照。页面“数据质量”面板会显示质量分、股票覆盖、有效帖子、唯一作者以及具体未通过原因。

采集异常时先运行诊断，确认是接口空返回、HTML 空壳还是“身份核实”拦截：

```bash
npm run probe:guba
npm run probe:guba -- 600000 600036 601318
```

输出会列出每只股票的 API 行数、HTML 字节数、新闻链接数、解析帖子数，以及是否命中身份核实页。

如果要比较备用股吧源，可以运行：

```bash
npm run probe:guba-sources -- 600000 600036 601318
```

当前默认把新浪股吧作为东方财富股吧失败后的备用情绪源；快照中的 `meta.sourceBreakdown` 会记录有效样本来源。同花顺页面目前可访问，但内容偏投顾流，股票针对性不足；雪球接口需要登录，暂不作为自动兜底。备用源默认开启，设置 `EASTMONEY_GUBA_FALLBACK=0` 可以关闭。

如果股吧帖子完全抓不到、但东方财富的指数行情接口可用，采集器会写回“仅行情”快照：保留上一交易日的情绪数据，同时更新上证指数、成交额和 K 线，并标记 `meta.marketOnly = true`、`meta.sentimentTradeDate` 和 `meta.marketTradeDate`。页面会明确提示“行情已更新至某日，但股吧情绪仍为上一交易日”，避免把旧情绪当成新数据。

### 个股搜索与走势

```text
GET /api/not-a-leek/stocks/search?q=茅台
GET /api/not-a-leek/stocks/kline?secid=1.600519&range=90
```

搜索接口使用东方财富股票搜索，只返回 A 股，并过滤指数、基金、债券等结果；网络不可用时会回退到 `server/sentiment/eastmoney/stocks.json` 里的常用股票。K 线接口按东方财富 `secid` 返回日 K，前端会用同一套区间位置、MA20 偏离和量能比逻辑绘制个股走势。

页面的“我的自选”保存在浏览器 `localStorage`，不会上传到服务端。收藏数量上限为 30 只。

### 基金净值与纳斯达克情绪

```text
GET /api/not-a-leek/fund?code=021277&range=240
GET /api/not-a-leek/nasdaq/index?range=90
GET /api/not-a-leek/nasdaq/search?q=AAPL
GET /api/not-a-leek/nasdaq/kline?secid=105.AAPL&range=90
GET /api/not-a-leek/nasdaq/sentiment
```

纳指主页面 `not-a-leek/index.html` 现在以 `021277 广发全球精选股票(QDII)C` 为主观察对象，A 股页位于 `not-a-leek/a-share.html`，旧 `not-a-leek/nasdaq.html` 会兼容跳转到纳指主页。基金单位净值来自东方财富 `pingzhongdata/{code}.js`，接口返回最近最多 240 个净值日，供主图、5/20 日涨跌、MA200、回撤和长期持有操作台使用。页面优先请求本地接口；本地 404 或不可用时，会改用浏览器直连同一份东财基金脚本，并在数据标签上标明“直连”，不使用旧快照兜底。

“纳斯达克市场情绪”由五部分组成：CNN Fear & Greed 提供 0-100 的情绪方向，CBOE `VXN` 提供纳指 100 波动率及 252 日历史分位，CBOE `Put/Call` 提供看跌/看涨期权成交比，FRED `VIXCLS` 提供大盘 VIX 参考，ApeWisdom 提供 Reddit 提及量/关注度。方向分默认权重为 VXN 40%、Put/Call 25%、CNN 25%、VIX 10%；某个来源失败时会按可用来源自动重新归一化，不会阻塞整个接口。如果 CBOE 原始 Put/Call CSV 被拒绝，会自动使用 CNN Fear & Greed 中的 `put_call_options` 分项作为兜底，权重降为 10% 以避免与 CNN 总分重复计算。CNN 兜底时，`value` 是 0-100 分项分数，`rawValue` 才是原始 Put/Call 比例，两者量纲不同，因此 `change` 返回 `null`，仅提供 `rawChange` 与 `rawPercentile`。接口会合成方向分数、关注度、拥挤度和逆向提示；前端把基金自身 5 日/20 日净值动量与纳指情绪合成拥挤度和长期操作参考。东方财富股吧情绪当前不可用时，这一模块不受影响。

情绪接口同时返回 `quality` 元数据：质量分、等级、独立来源数、方向权重覆盖、各来源日期与延迟、兜底/失败数量、发布门槛和警告。默认至少需要 2 个独立方向来源、70% 方向权重覆盖，且最旧方向数据不超过 4 天；不满足时 `quality.publishable=false`，页面会标记“低置信”，长期操作台暂停依据情绪加减仓。CNN 总分与其 Put/Call 分项不会被当成两个独立来源。ApeWisdom 个股 24 小时前提及量低于 10 次时不再展示夸张的百分比变化，只标记“24 小时前样本不足”。

纳指综合指数走势图放在“纳斯达克市场情绪”模块内，指数优先使用东方财富 `100.IXIC`（纳斯达克综合指数），不可用时回退 `100.NDX`（纳斯达克 100）；两者都失败后再调用纳斯达克官方行情接口（`COMP` / `NDX`）。个股与指数都保留东方财富优先、纳斯达克官方行情兜底的顺序，响应中的 `source=eastmoney` 或 `source=nasdaq-official` 标明实际来源。个股搜索只保留 `105.` 市场的纳斯达克股票。所有行情请求失败时直接返回 502，不使用旧快照兜底。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `NASDAQ_INDEX_TIMEOUT_MS` | `6000` | 单个纳指指数 K 线请求超时 |
| `STOCK_KLINE_TIMEOUT_MS` | `8000` | 单只个股 K 线请求超时 |
| `CBOE_VXN_URL` | CBOE `VXN_History.csv` | CBOE VXN 日度历史 CSV |
| `CBOE_PUT_CALL_URL` | CBOE `CPC_History.csv` | CBOE Put/Call 日度历史 CSV，未配置时自动尝试 `CPC`、`CPCE` |

可以用 `npm run probe:cboe` 单独检查 VXN、Put/Call 原始 CSV，以及 CNN 的 Put/Call 兜底分项是否可访问及解析。

### 量化走势

```text
GET /api/not-a-leek/quant/trend?market=a&secid=1.000001&range=240
GET /api/not-a-leek/quant/trend?market=a&secid=0.300059&range=240
GET /api/not-a-leek/quant/trend?market=nasdaq&secid=100.IXIC&range=240
GET /api/not-a-leek/quant/trend?market=nasdaq&secid=105.AAPL&range=240
```

接口会拉取最近最多 240 个交易日 K 线，计算：

- 趋势评分：由均线结构、5/20 日动量、RSI、量能和波动率加权得到 `0-100` 分。
- 历史同分区统计：当前评分区间过去在未来 5/20 日的上涨比例、平均收益和样本数。
- 滚动回测：每个交易日只使用当时及之前的数据生成评分，按“≥60 持有、≤40 空仓、其余半仓”模拟次日收益，返回次日方向命中率、策略收益、基准收益和最大回撤。

趋势评分不是价格预测：它只把历史行情压缩成一个方向参考，回测也未计交易成本和滑点。运行 `npm run test:quant` 可以验证上涨、下跌、横盘、数据不足和无未来数据泄漏。

### 前端统一走本地服务

`not-a-leek/index.html`（纳指主页）和 `not-a-leek/a-share.html`（A 股页）默认都请求 `http://127.0.0.1:3000`，不再把 CloudBase 作为数据源。基金净值本地接口优先，失败时回退浏览器直连东方财富基金脚本；个股 K 线在本地接口失败时仍会回退浏览器 JSONP 直连东方财富。

- 每次展示或刷新都请求最新行情，不做 K 线落盘缓存，也不在失败时返回旧数据。
- 本地接口失败时状态栏会显示原因；个股 K 线还会再尝试浏览器直连。
- 数据仍然只来自东方财富，不引入第三方行情源。

服务端启动时会设置 `dns.setDefaultResultOrder("ipv4first")`，减少 IPv6 出口不通导致的 `fetch failed`。

### 本地分析怎么打开

先启动数据服务：

```bash
cd /Users/zhangrunze/泽泽小屋/server
npm start
```

另开一个终端启动静态页：

```bash
cd /Users/zhangrunze/泽泽小屋
python3 -m http.server 8000
```

然后打开：

```text
http://127.0.0.1:8000/not-a-leek/
http://127.0.0.1:8000/not-a-leek/a-share.html
```

不要用 HTTPS 的 CloudBase 静态页访问本地接口：浏览器会以 mixed content 拦截 `http://127.0.0.1:3000`，页面会给出提示。如果本地 API 换了端口，可以用 `?api=http://127.0.0.1:3001` 临时覆盖；`?api=reset` 恢复默认。

### 本机仓位与预警

A 股页的“我的仓位与调仓计划”会把当前权益仓位通过 `position` 参数传给情绪接口，服务端沿用现有分批调仓逻辑返回缺口、批次和建议动作。账户总资金只用于把批次换算成金额，不参与策略计算。

仓位设置、预警规则和预警记录只保存在当前浏览器的 `localStorage`，不会上传到服务端。预警在页面打开时检查，可手动刷新或设置自动检查间隔；浏览器系统通知需要用户主动授权。演示数据不会触发预警，同一交易日同一规则只记录一次。

### A 股页仍显示演示数据

基金净值和纳指接口都是实时请求东方财富，不依赖本地快照；A 股情绪接口读取的是本地 `server/data/eastmoney/latest.json`。

服务端现在按下面的顺序取快照：

1. `latest.json`：采集任务写入的最新快照。
2. `seed.json`：本地种子快照，保证首次打开页面或当天抓取失败时仍有真实数据可看。
3. mock：前两者都不存在或都超过 `EASTMONEY_MAX_AGE_HOURS`（默认 120 小时）时，才回退演示数据。

页面在演示数据状态下会显示一条提示，说明是“快照不存在”“快照过期”还是“最近采集失败”，并带一个“立即采集”按钮。也可以直接查看：

```text
GET /api/not-a-leek/diagnostics
```

返回 `latest`、`seed` 和 `refresh` 三部分：

- `latest` / `seed`：是否存在、快照年龄、交易日、帖子数、股票数、是否过期。
- `refresh`：最近一次手动采集的运行状态、成功与否和错误信息。

not-a-leek 现在按本地分析使用，不需要把数据发布到云端；种子快照可以用最近一次成功采集覆盖：

```bash
cd server
npm run refresh:seed -- --limit=50 --page-size=30 --pages=1
```

`refresh:seed` 会先执行东方财富采集，校验 `latest.json` 是有效的 `live` 快照，再覆盖 `seed.json`。如果本次采集已经成功，只想把 `latest.json` 同步成 `seed.json`，可以直接执行：

```bash
npm run sync:seed
```

如果 `/api/not-a-leek/refresh/status` 一直显示 `fetch failed`，或日志里反复出现 `html fallback returned no posts`，说明本机当前访问不了东方财富股吧（网络或上游限流），此时按钮和 `refresh:seed` 都会失败；检查网络并等上游恢复后，直接再点一次“立即采集”即可。

### 逆向仓位策略框架

情绪看板只回答“大家现在偏乐观还是偏悲观”，策略层再把它翻译成个人仓位纪律：

> 大家情绪高涨时降低权益仓位，大家情绪低落时提高权益仓位；只做仓位增减，不做空、不加杠杆。

默认把情绪温度映射为参考权益仓位：

| 情绪温度 | 状态 | 参考权益仓位 |
| --- | --- | --- |
| `0-20` | 极度悲观 | `80-90%` |
| `20-40` | 偏悲观 | `65-75%` |
| `40-60` | 中性 | `40-60%` |
| `60-75` | 偏乐观 | `25-35%` |
| `75-100` | 极度乐观 | `10-20%` |

在基础映射上还会做三类微调：

- 历史分位 `≥90%` 或 `≤10%` 时，参考仓位下调或上调 5 个百分点。
- 交易拥挤度 `≥80` 或 `≤20` 时，参考仓位下调或上调 5 个百分点。
- 指数涨跌、市场宽度与情绪同向时，确认减仓或加仓信号；情绪偏冷但指数仍在加速下跌时，执行计划提示等待止跌确认。

历史样本少于 20 个交易日时自动进入“观察模式”：置信度上限 40%，分批计划只演练前 20 个百分点，不把策略结果当成强交易信号。

接口返回的 `strategy` 字段包含：

- `regime` / `regimeLabel`：情绪区间
- `targetPosition` / `targetPositionPct`：参考权益仓位
- `actionLabel`：系统动作
- `batchSize`：建议单批调整幅度
- `confidence`：信号置信度
- `observationMode`：是否处于观察模式
- `reasons`：触发原因
- `triggers`：情绪、历史分位、拥挤度、持续性和价格确认
- `executionPlan`：外部调用传入 `position` 时生成的分批调仓计划
- `riskControls`：风险纪律

策略只做仓位管理，不预测短期涨跌，也不保证收益，不构成投资建议。

情绪输入来自东方财富股吧的散户表达、讨论热度和行情横截面，不代表机构资金真实流向；策略输出的是个人权益仓位框架，不是单只股票的买卖指令。

如果要按自己的风险偏好调整仓位区间，修改 `server/sentiment/eastmoney/strategy.js` 里的 `DEFAULT_PARAMS.bands`、`crowdingHigh`、`crowdingLow` 和 `minHistoryDays` 即可。

运行策略单元测试：

```bash
cd server
npm run test:strategy
```

### 东方财富采集

```bash
cd server
npm install
npm run crawl:eastmoney -- --limit=20 --pages=1 --page-size=30
```

首次建议先用 `--limit=20` 验证接口和解析。采集成功后会生成：

```text
server/data/eastmoney/raw/YYYY-MM-DD/posts.jsonl
server/data/eastmoney/raw/YYYY-MM-DD/market.json
server/data/eastmoney/daily/YYYY-MM-DD.json
server/data/eastmoney/latest.json
```

数据链路只使用东方财富的股吧、人气关注和行情横截面，不接入抖音、雪球、微博等外部平台。采集器默认限频 450ms、失败重试、连续失败中止；请遵守东方财富服务条款，不要提高频率或绕过访问限制。

更完整的采集说明见 `sentiment/eastmoney/README.md`。

### 从 mock 切换真实数据

1. 安装服务端依赖并启动 API：

```bash
cd server
npm install
npm start
```

2. 另开终端运行一次采集：

```bash
cd server
npm run crawl:eastmoney -- --limit=20 --pages=1 --page-size=30
```

3. 采集成功后刷新“我不是韭菜”页面。本地静态页面会自动请求 `http://127.0.0.1:3000/api/not-a-leek/sentiment`。

4. 页面右上角显示“东方财富数据”表示正在使用真实快照；显示“API · 演示数据”或“本地演示数据”表示 `latest.json` 不存在、已过期或接口不可用。

采集器只在执行 `crawl:eastmoney` 时更新 `latest.json`；服务启动和页面刷新都不会主动抓取。快照超过 `EASTMONEY_MAX_AGE_HOURS=120` 后会回退 mock。

本机的 `crawl-daily.sh` 在采集成功后会继续执行 `sync:seed`，自动把 `latest.json` 复制成 `seed.json`。本地分析直接读取这两个文件，不需要再同步到云端。

### 每日自动采集（macOS launchd）

项目提供工作日 `12:30`、`15:10` 自动采集脚本，默认抓取 50 只股票：

```bash
cd /Users/zhangrunze/泽泽小屋/server/scripts
./install-daily-crawl.sh
```

安装后：

- 日志：`~/codex_andy/logs/eastmoney-crawl.log`
- 查看状态：`launchctl print gui/$(id -u)/com.zeze.eastmoney-crawl`
- 手动立即执行：`./crawl-daily.sh --force`
- 抓取成功后会同步更新 `latest.json` 和 `seed.json`
- 只检查命令不执行：`DRY_RUN=1 ./crawl-daily.sh`
- 卸载：

```bash
launchctl bootout gui/$(id -u)/com.zeze.eastmoney-crawl
rm ~/Library/LaunchAgents/com.zeze.eastmoney-crawl.plist
```

如果升级或切换了 Node 版本，重新执行一次安装脚本，让它更新 plist 里的 Node 路径。

### 按日期回补 A 股情绪

如果某个交易日采集失败、`daily/YYYY-MM-DD.json` 缺失，可以按东方财富股吧历史列表分页回补：

```bash
cd /Users/zhangrunze/泽泽小屋/server
npm run backfill:eastmoney -- --date=2026-12-02,2026-12-04 --limit=50 --page-size=50 --max-pages=20
```

- `--date` 支持逗号分隔多个交易日，脚本会按日期升序处理。
- 每只股票最多向前翻 `--max-pages` 页，只保留目标日期发布的帖子。
- 成功后会写入 `raw/YYYY-MM-DD/` 和 `daily/YYYY-MM-DD.json`。
- 如果回补日期比当前 `latest.json` 更新，会自动提升为最新快照，并同步到 `seed.json`。
- 无论是否提升，都会把可用的 `daily` 历史重新合并到页面趋势中。
- 历史行情只能从东财指数 K 线取得指数点位、涨跌和成交额，涨跌家数无法还原，因此回补快照的 `meta.marketDataPartial` 会标记为 `true`。
- 如果目标日期没有抓到帖子，不会生成伪造快照。

如果 `npm start` 提示 `EADDRINUSE`，说明 3000 端口已有旧服务在运行：

```bash
lsof -nP -iTCP:3000 -sTCP:LISTEN
kill <占用端口的PID>
npm start
```

也可以临时使用 `PORT=3001 npm start`，但本地静态页面默认请求 3000，需要同时修改 API 地址或通过 `window.NOT_A_LEEK_SENTIMENT_API` 覆盖。

## 协议

客户端 -> 服务端：

```json
{ "type": "join", "roomId": "lobby", "nickname": "香客" }
{ "type": "move", "x": 0, "z": 3, "heading": 3.14, "animation": "walk" }
{ "type": "action", "action": "pray" }
{ "type": "chat", "text": "一起静心吧" }
{ "type": "ping" }
```

服务端 -> 客户端：

```json
{ "type": "welcome", "playerId": "...", "roomId": "lobby", "players": [], "messages": [] }
{ "type": "snapshot", "serverTime": 0, "players": [] }
{ "type": "player_join", "player": {} }
{ "type": "player_leave", "playerId": "..." }
{ "type": "action", "playerId": "...", "animation": "bell", "duration": 1400 }
{ "type": "chat", "playerId": "...", "nickname": "香客", "text": "一起静心吧", "at": 0 }
{ "type": "pong" }
```

## 后续建议

- 接入 CloudBase 身份认证，服务端校验登录态后再分配 `playerId`
- 房间元数据和香火统计写入 CloudBase 数据库
- 多实例扩容时引入 Redis 做房间路由和广播
- 增加消息频率限制、昵称过滤和房间容量策略

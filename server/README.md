# 云上禅寺 + 散户情绪数据服务

这是云上禅寺多人 MVP 的 CloudBase 云托管 WebSocket 服务。当前版本支持：

- 房间加入/离开
- 最多 10 人同房间（可用 `MAX_PLAYERS` 调整）
- 玩家位置、朝向、行走状态同步
- 跪拜、炫技、敲钟、木鱼、上香动作广播
- 同房间文字聊天与最近 50 条房间消息
- 心跳、断线清理、客户端自动重连
- 东方财富股吧情绪采集、每日聚合与散户情绪 API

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
- `EASTMONEY_AUTO_CRAWL_TIMES=11:45,15:10`（北京时间）
- 工作日每天 11:45、15:10 各执行一次全量采集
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
| `EASTMONEY_AUTO_CRAWL` | `0`（Docker 镜像默认 `1`） | 是否在服务进程内定时采集 |
| `EASTMONEY_AUTO_CRAWL_TIMES` | `11:45,15:10` | 定时采集时间，北京时间，逗号分隔多个时间；旧的单值变量 `EASTMONEY_AUTO_CRAWL_TIME` 仍兼容 |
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

页面右上角“刷新数据”会先启动一次东方财富采集，再轮询状态，采集成功后自动重新加载看板。采集任务异步执行，接口会立即返回，不会阻塞页面。同一时间只允许一个采集任务运行；如果定时任务正在跑，刷新接口会返回 `crawl_running`。

### 个股搜索与走势

```text
GET /api/not-a-leek/stocks/search?q=茅台
GET /api/not-a-leek/stocks/kline?secid=1.600519&range=90
```

搜索接口使用东方财富股票搜索，只返回 A 股，并过滤指数、基金、债券等结果；网络不可用时会回退到 `server/sentiment/eastmoney/stocks.json` 里的常用股票。K 线接口按东方财富 `secid` 返回日 K，前端会用同一套区间位置、MA20 偏离和量能比逻辑绘制个股走势。

页面的“我的自选”保存在浏览器 `localStorage`，不会上传到服务端。收藏数量上限为 30 只。

### 纳斯达克行情

```text
GET /api/not-a-leek/nasdaq/index?range=90
GET /api/not-a-leek/nasdaq/search?q=AAPL
GET /api/not-a-leek/nasdaq/kline?secid=105.AAPL&range=90
```

纳指版页面是 `not-a-leek/nasdaq.html`，复用指数走势、区间位置、MA20 偏离、量能比、个股搜索和自选收藏。指数优先使用东方财富 `100.IXIC`（纳斯达克综合指数），不可用时回退 `100.NDX`（纳斯达克 100）。个股搜索只保留 `105.` 市场的纳斯达克股票，自选使用独立的 `localStorage` 键。

A 股版的散户情绪与逆向仓位模块依赖东方财富股吧口径，暂不套用到纳斯达克。

纳指指数请求现在有短超时、并行回退和落盘缓存：

- `100.IXIC` 和 `100.NDX` 并行请求，单次超时默认 6 秒，失败不再串行等 24 秒；有缓存时最多等 3 秒就返回缓存。
- 请求成功后会写入 `server/data/eastmoney/nasdaq-index.json`。
- 云端再次请求失败时优先返回最近一次成功快照，响应里带 `cached: true`、`cachedAt`、`cacheAgeHours` 和 `stale`。
- 页面右上角会显示“东方财富 · 纳斯达克（缓存）”，缓存过期时会额外提示。

第一次部署或云端完全访问不了东方财富时，可以在本地先生成一份种子缓存：

```bash
cd server
npm run seed:nasdaq
```

成功后会把 `data/eastmoney/nasdaq-index.json` 写入本地；如果用 Git 部署，把这个文件一起提交，容器冷启动时就有兜底数据。相关环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `NASDAQ_INDEX_TIMEOUT_MS` | `6000` | 单个纳指 K 线请求超时 |
| `NASDAQ_INDEX_DEADLINE_MS` | `3000` | 有缓存时等待实时行情的上限，超过就返回缓存 |
| `NASDAQ_CACHE_MAX_AGE_HOURS` | `72` | 超过该时长标记为 `stale`，但仍会返回缓存而不是 502 |
| `NASDAQ_CACHE_FILE` | `server/data/eastmoney/nasdaq-index.json` | 纳指缓存文件路径 |

### 云端访问不了东方财富时的行情兜底

部分云托管出口访问 `push2his.eastmoney.com` 会超时或失败，表现为个股 K 线 HTTP 502。页面现在会在服务端接口失败后，用浏览器 JSONP 直连东方财富 K 线接口再试一次：

- A 股个股、纳斯达克个股都会走这个兜底。
- 纳指指数优先用服务端缓存；没有缓存时也会尝试浏览器直连。
- 数据仍然只来自东方财富，不引入第三方行情源。
- 成功时状态栏会显示“浏览器直连东方财富”或右上角显示“（直连）”。

这个兜底要求打开页面的浏览器本身能访问东方财富；如果浏览器所在网络也不通，才会显示最终失败提示。

### 正式环境为什么会出现 404

CloudBase「Web 应用托管」默认只发布 `npm run build` 生成的 `dist` 静态文件，不会同时启动 Node 服务，所以正式域名下的 `/api/not-a-leek/*` 会直接 404：

```text
https://<环境名>.webapps.tcloudbase.com/api/not-a-leek/nasdaq/index?range=90
```

这时 A 股页会自动回退到 `data/mock-sentiment.json`，右上角显示“本地演示数据”；纳指页没有 mock 兜底，会直接报接口 404。

处理方式：

1. 把本目录 `server/` 重新部署到 CloudBase 云托管，确认启动日志出现 `not-a-leek api: /sentiment, /stocks/*, /nasdaq/*, /refresh, /diagnostics`。
2. 确认云托管地址的 `/healthz` 返回 `ok`。
3. 静态页面会按下面的顺序选择 API 地址：
   - URL 参数 `?api=https://你的云托管域名`（会记住到 localStorage，传 `?api=reset` 清除）
   - `window.NOT_A_LEEK_API_ORIGIN`
   - 本地页面：`http://127.0.0.1:3000`
   - 非本地页面：默认使用现有云托管服务 `https://temple-realtime-352396-5-1253854600.sh.run.tcloudbase.com`
   - 传 `?api=same` 可强制使用同源 `/api`（适合已经配好反向代理的域名）

如果换了新的云托管服务，只需要在 `not-a-leek/assets/js/api-config.js` 里改 `DEFAULT_REMOTE_ORIGIN`，或者打开页面时加一次 `?api=https://新域名`。

### A 股页仍显示演示数据

纳指接口是实时请求东方财富 K 线，不依赖本地快照；A 股情绪接口读取的是 `server/data/eastmoney/latest.json`。云托管每次重建容器都会清空 `/app/data`，如果没有挂载持久卷，`latest.json` 就会消失，接口只能回退 mock。

服务端现在按下面的顺序取快照：

1. `latest.json`：采集任务写入的最新快照。
2. `seed.json`：随镜像发布的种子快照，保证新容器第一次打开页面就有真实数据。
3. mock：前两者都不存在或都超过 `EASTMONEY_MAX_AGE_HOURS`（默认 120 小时）时，才回退演示数据。

页面在演示数据状态下会显示一条提示，说明是“快照不存在”“快照过期”还是“最近采集失败”，并带一个“立即采集”按钮。也可以直接查看：

```text
GET /api/not-a-leek/diagnostics
```

返回 `latest`、`seed` 和 `refresh` 三部分：

- `latest` / `seed`：是否存在、快照年龄、交易日、帖子数、股票数、是否过期。
- `refresh`：最近一次手动采集的运行状态、成功与否和错误信息。

长期使用建议把 CloudBase CFS/持久卷挂载到 `/app/data`，否则每次重新部署后都要等采集任务重新跑一遍。种子快照可以用最近一次成功采集覆盖：

```bash
cd server
cp data/eastmoney/latest.json data/eastmoney/seed.json
```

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

### 每日自动采集（macOS launchd）

项目提供工作日 `11:45`、`15:10` 自动采集脚本，默认抓取 50 只股票：

```bash
cd /Users/zhangrunze/泽泽小屋/server/scripts
./install-daily-crawl.sh
```

安装后：

- 日志：`~/codex_andy/logs/eastmoney-crawl.log`
- 查看状态：`launchctl print gui/$(id -u)/com.zeze.eastmoney-crawl`
- 手动立即执行：`./crawl-daily.sh --force`
- 只检查命令不执行：`DRY_RUN=1 ./crawl-daily.sh`
- 卸载：

```bash
launchctl bootout gui/$(id -u)/com.zeze.eastmoney-crawl
rm ~/Library/LaunchAgents/com.zeze.eastmoney-crawl.plist
```

如果升级或切换了 Node 版本，重新执行一次安装脚本，让它更新 plist 里的 Node 路径。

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

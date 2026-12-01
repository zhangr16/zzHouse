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

项目提供工作日 `15:10` 自动采集脚本，默认抓取 50 只股票：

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

# Cheng World 赛车排行榜服务

独立 Go WebSocket 服务，使用 PostgreSQL。只负责赛车当天分组榜单，不同步地图、车况或存档，不接入原站的留言/通用 WebSocket。

## 本地开发

准备 Go 1.24+ 和专用测试数据库。没有本地测试库时单元测试仍可运行；集成测试仅使用显式提供的 `TEST_DATABASE_URL`，为自己创建临时 schema，并在退出时清理。不要填生产数据库地址。

```sh
go test ./...
TEST_DATABASE_URL='postgres://localhost/cheng_race_test?sslmode=disable' go test ./...
```

以后部署时需要明确配置下列环境变量，不把凭据提交进仓库：

| 变量 | 用途 |
| --- | --- |
| `DATABASE_URL` | 专属数据库或 schema 的 PostgreSQL DSN；服务不修改其他表 |
| `RACE_TOKEN_SECRET` | 至少 32 个随机字节，采用无填充 base64url；服务重启保留，轮换会使旧匿名令牌失效 |
| `RACE_ALLOWED_ORIGINS` | 逗号分隔的精确 http(s) Origin，例如 `http://localhost:5173`，不允许通配 |
| `RACE_TRUSTED_PROXY_CIDRS` | 可选。仅信任明确列出的直连代理，由该代理覆盖清洗 `CF-Connecting-IP`。默认忽略代理头。 |
| `RACE_LISTEN_ADDR` | 监听地址，默认 `127.0.0.1:8080`；容器内为 `0.0.0.0:8080` |

先用授予该 schema DDL 的账号显式执行 `go run . -migrate`，再以受限应用读写账号运行 `go run .`。容器构建上下文为 `backend/`，用 `-migrate` 参数运行一次迁移；Docker 构建不需要数据库凭据。正式站点用已有的 TLS 入口对外提供 `wss://…/race`，前端构建设置 `VITE_RACE_SERVER_URL`；不配该变量时本地计时照常可用。路由 `GET /healthz` 仅用于进程探活。反向代理默认按代理地址共用连线限额。只有代理会删除用户传入的 `CF-Connecting-IP` 并写入可信值、且服务无法绕过代理直接访问时，才应把代理实际连入 IP（例如独立 loopback 的 `127.0.0.1/32`）加入 `RACE_TRUSTED_PROXY_CIDRS`。不要配置所有地址或未经隔离的共享网段。

## 数据与协议

- 每个「赛道 + 上海时间日期」返回当天前 10；两款车共用一张榜，每位匿名访客只保留当天跨车型最快成绩，同分按较早写入排序。日期以服务端接受提交时为准；重置锚点是上海当天 00:00 的 UTC epoch 毫秒。
- 二进制 MessagePack。握手发送 `circuitHello {track,car,token?}`，回复 `circuitInit {track,car,token,circuitResetTime,circuitLeaderboard}`；令牌长期签名，前端只持有不可伪造的匿名 ID，无账号。请求 `circuitRead {track,car}` 更新当前车型标识，回复 `circuitUpdate`；提交成功和跨日都会更新已订阅的客户端。排行榜项为 `[tag, countryCode, durationMs]`，不显示车型。消息保留当前车型字段用于兼容前端及绑定本次计时；后端仅在内部保存最佳成绩的实际车型。
- 计时开始发送 `circuitRunStart {requestId,track,car}`，回复 `circuitRun {requestId,track,car,nonce}`。完赛提交 `circuitInsert {requestId,track,car,nonce,tag,countryCode,duration,checkpointTimings}`。回复 `circuitAck {requestId,track,car,ok,error?}`。有效赛道为 `circuit-main`，车型为 `xiaomi-su7-ultra` 或 `xiaomi-yu7-2025`；赛道现有八道编号门，提交含回到起点后的第九个绝对累计毫秒，严格递增且末项等于总时长。
- 同一连接内最后一次成功提交的 requestId/nonce 可重新获取 ACK，避免因 ACK 丢失造成重复写入。旧连接断开后须重新开赛；已接受成绩仍会保留。限速、一次性挑战、服务器时间上限和分段校验仅防明显误报与重放，**不是竞技级反作弊**，不证明客户端没有伪造驾驶过程。

## 地图留言（可选、先审后发）

- 先跑已有的 `-migrate`，再把后端 `WHISPERS_ENABLED=1` 和前端 `VITE_WHISPERS_SERVER_URL=wss://…/whispers` 配好。没开后端开关时 `/whispers` 不注册；不依赖旧的综合在线服务。生产上线前请先用测试域名验证，不要在仓库、前端或聊天里保存数据库凭据/令牌密钥。
- 浏览器绑定单独签名匿名身份，留言长 1–30 个 Unicode 字符、不支持 HTML 和控制字符、可选国旗；提交位置须在游戏地图范围内。每身份只允许一条待审记录，并有身份、连接来源和队列上限。提交成功只表示已进入待审队列，绝不直接展示。重试保留同一请求 ID，不能用相同 ID 改写内容。
- 复用排行榜的精确 Origin 白名单、可信代理规则、访问连接上限。仅保存偏移/地图内坐标，不保存确切现实位置。限流存的是经服务端密钥 HMAC 的来源地址，不是明文 IP；数据库只对服务和授权审阅人员开放。
- 审核需要服务所在受控环境内的命令行与数据库权限，没有公开管理入口。先用 `go run . -whisper-admin=list` 检查待审列表，再执行 `go run . -whisper-admin=approve -whisper-id <id>` 发布，或 `go run . -whisper-admin=delete -whisper-id <id>` 拒绝/撤下并清除正文、国旗。部署容器后可通过同一容器入口传递这些参数。审批后约 3 秒内同步；地图最多展示最近批准的 30 条。
- 授权运维任务可定期运行 `-whisper-admin=prune`，清理超过 7 天的待审、30 天的删除记录和发布超 365 天的留言。默认不自动执行删除。
- WebSocket 二进制 MessagePack：`whispersHello {token?}` → `whispersInit {token,whispers}`；提交 `whispersInsert {requestId,position:[x,y,z],message,countryCode?}` → `whispersAck {requestId,ok,id?,status?,error?}`。初始和实时快照 `whispersSnapshot {whispers}` 都只包含已批准项 `{id,position,message,countryCode,createdAt}`；`createdAt` 是毫秒时间戳。

## 内容管理后台（项目配置 / 留言审核）

- 另加了 `003_portfolio.sql`，按原流程用服务二进制的 `-migrate` 运行，只新增项目表，不改原留言表或状态。先在独立测试库验证，再迁移正式库。
- 测试/部署镜像：仓库根目录执行 `docker build -f backend/Dockerfile.admin -t cheng-race-admin .`。原 Dockerfile 的构建方式不变。本地也可在仓库根目录执行 `npx vite build --config admin.vite.config.js`，用 `CHENG_ADMIN_UI_DIR` 指向生成的 `dist-admin`。
- 管理页是同一个 Go 服务的 `/admin/`。使用 Cloudflare Access 的邮箱验证码登录，不再使用单独的管理密钥。把 `/admin`、`/admin/*`、`/api/admin`、`/api/admin/*` 配给同一个 Access 应用，只允许管理员邮箱；**不要**保护游戏公开接口。保持 Go 仅在私有网络中监听。设置 `CHENG_ADMIN_ACCESS_ISSUER`（团队 HTTPS 域名）、`CHENG_ADMIN_ACCESS_AUD`（该 Access 应用的 AUD）、`CHENG_ADMIN_ACCESS_EMAIL`（管理员邮箱）和 `CHENG_ADMIN_ORIGIN`（公开后台的精确 HTTPS Origin）。Go 验证 Access 签名、应用和用户身份，写接口还检查同源请求。未配置 Access 时不挂载管理路由；带后台网页的镜像如果配置缺失会拒绝启动。普通玩家不受影响。
- 封面暂用 HTTPS 图片直链，可不填，使用自有图片并允许游戏原站跨域读取。草稿和已发布快照分离；首次发布前保留原展区，发布空列表后则展示空展区。游戏默认从现有比赛 API 同源的 `/api/projects` 读取，可用 `VITE_PROJECTS_API_URL` 覆盖；测试站 Origin 必须在测试 Go 服务的 `RACE_ALLOWED_ORIGINS` 中。后端不可用时回退到随游戏打包的展区。
- 留言审核复用现有 `WHISPERS_ENABLED` 和数据库操作。拒绝／撤下仍会清空原文，不可恢复；通过后由原有地图刷新机制同步。

## 节日活动（河畔圣诞区）

- 部署前用现有 `-migrate` 应用 `004_world_seasons.sql`。它只新增并初始化 `cheng_world_season`；默认启用 12-01 至 12-31，重复迁移不会覆盖已发布设置。若数据库分离表所有者与应用账号，为应用账号单独授予新表的 `SELECT, UPDATE`，无需授予建表、插入或删除权限。
- `GET /api/world-season` 对游戏公开，只返回启用状态和日期，与项目接口共用精确 Origin 白名单。管理页读取及更新用 `/api/admin/world-season`，沿用 Cloudflare Access 和同源写入检查。并发编辑会收到冲突提示，不会覆盖另一个已保存的版本。
- 日期为北京时间每年重复的月–日，首尾都包含，可跨年。关闭后不生成圣诞区模型、碰撞及互动。刷新游戏后生效；请求失败时使用本设备最近验证过的设置，首次离线回退到原有 12 月时间。其他节日场景仍需先实现素材与玩法。


### Map showcase configuration
The admin page uses the existing Cloudflare Access email login. Its 地图展台 tab edits
localized welcome text, map labels, social pedestals, and lab cards. Saving edits
changes only the draft; publishing replaces the public snapshot atomically.
Game reads `GET /api/world-showcase` at startup; before first publish the existing
bundled content stays in use. Apply `005_world_showcase.sql` before rolling out the
backend, and grant only `SELECT, UPDATE` on `cheng_world_showcase` to the runtime role.
External lab covers must be HTTPS and allow browser CORS.

### Visitor logs

`POST /api/visits` accepts origin-checked visit and play signals from the game.
`GET /api/admin/visits` requires the same Cloudflare Access authorization as the other admin APIs.
Sessions are keyed by a signed anonymous browser ID, not IP. A 30-minute gap starts a new visit;
active time is estimated from foreground heartbeats. Public IPs are read only from a verified
trusted proxy or the underlying connection, never the event body. The full publicly routable
address is visible only to the authenticated admin; do not export or log the response.
Records expire after 30 days and hourly cleanup removes expired rows. Browser Do Not Track
and Global Privacy Control prevent collection. On rollout, run the existing explicit migration
command before deploying the backend. The frontend continues to work when telemetry is unavailable.

### 单域名部署：cw.hcsi.cc

Cloudflare Worker 提供游戏静态页面，Cloudflare Tunnel 将 `/api`、`/api/*`、`/admin`、`/admin/*` 交给现有 Go 服务。`/admin` 由 Go 转到 `/admin/`。只保护管理页面和管理 API，不能对游戏公开 API 或 WebSocket 启用 Access。沿用同一个 Access 应用和其签发的 AUD。

游戏构建使用 `VITE_RACE_SERVER_URL=wss://cw.hcsi.cc/api/race` 和 `VITE_WHISPERS_SERVER_URL=wss://cw.hcsi.cc/api/whispers`。后端设置 `RACE_ALLOWED_ORIGINS` 包含 `https://cw.hcsi.cc`，并将 `CHENG_ADMIN_ORIGIN` 设为此精确 HTTPS 来源。旧的 Go 路由 `/race`、`/whispers` 和 `/healthz` 保留，分别对应 `/api/race`、`/api/whispers` 和 `/api/healthz`。数据库不需要迁移。

# 架构：本仓库自身结构

> 代码事实摘要。最后核对：2026-12-01，`master` 提交 `4bf50e0`（**P3-0d 月度硬关账/重述已按授权合并 master**：merge `4bf50e0`（parents `c1d5a6e` + `c8cf3f8`），代码 HEAD `c8cf3f8`（产品代码 `5873c2a`），origin/master 同步；040 会计期间/关账快照 + 关账/重开 API + 写入/建单守卫 + Web 维护页「会计期间」页签；合并后收尾在 `codex/p3-0d-closeout`（仅 docs/.dsh））。历史：P3-0c 已合并 master（merge `b1e95db`，代码 HEAD `3b657db`）；**测试预检 L0/L1/L2/L3 已合并**（merge `effd89b`，代码 HEAD `a0974ca`）；P2-3 收尾 `2ad1eb2`；Web 加载态 merge `89cb29e`、E2E P0 收尾 merge `62faf3a` 等已合并。测试预检收口文档见 `docs/TEST_PREFLIGHT_ACCEPTANCE.md`；合并后收尾在 `codex/test-preflight-closeout`（仅 docs/.dsh）。

## 1. 仓库布局

```text
package.json            npm workspaces = apps/api, apps/web, packages/contracts
AGENTS.md               项目硬约束（会话规则、红线、验证纪律）
apps/api/               Express 5 后端 + SQL 迁移 + 域测试
apps/web/               Umi Max + Ant Design Pro v6 工作台
apps/miniapp/           原生微信小程序（当前只读；目标端侧作业见 docs/DEVICE_ENDPOINT_SPEC.md）
apps/pda/               Kotlin Android（Room + WorkManager + OkHttp）
packages/contracts/     Zod 契约、文案、常量、状态映射（前后端共享）
scripts/                初始化/迁移/备份/性能与验收脚本
tests/e2e/              Playwright 用例与夹具
tests/performance/      浏览器性能脚本
docs/                   规格、台账、验收、生成的 API 文档
playwright.config.ts    主套件（4313 + 5176）
playwright.catalog.config.ts  目录套件（4312 + 5175）
```

根脚本只负责编排：`dev`（并发 API+Web）、`typecheck`、`build`（typecheck + Web 构建）、`test`（API + 小程序 + token 检查）、`test:e2e`、`openapi`、`backup`、`restore`、`setup:*`、`miniapp:prepare`；测试预检新增 `check:copy`（L0 文案静态扫描）、`check:preflight`（typecheck + 文案/token/裸 title）与 `test:e2e:impact`（L1 变更路径→受影响 E2E）（`package.json` scripts）。

## 2. 运行拓扑

```text
浏览器 ──HTTP──> Web 5174 ──/api 代理──> API 4311 ──TCP──> MySQL 3307 (maozhi_dev_sample)
PDA ────HTTP──> API 4310/4313（设备端点白名单）
小程序 ─HTTP──> API 4310/api/v1
Playwright ───> Web 5176 / 5175 ──> API 4313 / 4312 ──> 临时测试库
```

- API 只监听 `127.0.0.1`（`apps/api/src/server.ts:74`），CORS 白名单写死在 `app.ts:17-28`。
- Web 开发代理：`/api/` → `http://127.0.0.1:4311`；测试环境走 `API_TARGET`，默认 4313（`apps/web/config/proxy.ts`）。

## 3. API 分层

```text
server.ts       进程启动：配置、连库、就绪断言、维护服务、调度器、监听
app.ts          Express 应用：安全中间件、body 限额、路由挂载、统一错误
routes.ts       业务路由聚合：鉴权 + 各 feature router
features/<域>/  router → controller → service/command → repository/read-model → SQL
db/             Database 封装、事务、迁移、种子、就绪检查
shared/         审计、幂等、错误、散列、日志、命令锁
middleware/     trace、鉴权、渠道、错误响应
```

### 3.1 启动顺序（server.ts）

1. 读取本地连接配置（`db/config.ts`），打开连接池。
2. 校验 `app_meta.identity='maozhi-local-mysql8-v1'`，否则拒绝启动。
3. 校验 MySQL 8。
4. 逐项执行就绪断言：catalog、handoff、lifecycle、stocktake（含盲盘/发现）、boundary、corrections、master、audit；并硬性检查 `023`、`029`、`026`、`027`、`021`、`016` 迁移已应用，否则抛错。
5. 创建 `MaintenanceService`，恢复中断的备份/恢复任务，`BackupFiles.prepare()`。
6. 创建 `MaintenanceScheduler`，注入通知扫描 `scanMessages`；`scheduleEnabled(env)` 默认在非 test 环境启动。
7. 监听 4311；`SIGINT/SIGTERM` 时先停调度器、等维护任务收敛、再关库。

### 3.2 中间件链（app.ts）

顺序敏感，改动前先读 `app.ts:37-75`：

1. 标记批量 JSON 路由（`/api/v1/inbound`、`/outbound/:id/scan-records/batch`）→ `res.locals.bulkJson`。
2. `trace`：生成 `X-Request-Id` 与 `res.locals.traceId`，完成时记结构化日志。
3. `beginAuditRequest`：建立审计 attempt（含路由目标），**早于** body 解析与鉴权。
4. `helmet()`、`cors({ origin: origins, credentials: true })`。
5. `express.json` 分档限额：`/web/exports` 用 `JSON_BODY_BYTES.exports`，`/stock/peek` 用 `STOCK_PEEK_BODY_LIMIT_BYTES`，批量路由用 `.bulk`，其余 `.normal`。
6. `cookieParser()`；Origin 不在白名单直接 403。
7. 挂载：`/api/v1/health` → `/auth` → `/me` → `/messages` → `/maintenance` → `/api/v1` 业务路由。
8. 兜底 404；`retainRequestFailure` 记录失败尝试；`errors` 输出统一错误体。

### 3.3 路由与鉴权

- `businessRouter` 先 `requireAuth(db)`，再把业务路由挂到 `/api/v1`（`routes.ts:32-85`）。
- `requireChannel('web'|'pda')`：校验会话渠道；Web 写操作还要求 Origin 命中白名单且无 `Authorization` 头（`middleware/http.ts:47-59`）。
- 只读端点（`GET /outbound`、`GET /outbound/:id`、`GET /stock`）不限定渠道，Web/PDA/小程序都能读；条码目录读取显式拒绝小程序（`catalog/router.ts:115-120`）。
- 统一响应：`{ code, message, data, traceId }`；错误经 `errors` 统一为同结构，校验错误 422、超限 413、未知异常 500（`middleware/http.ts:69-105`）。

## 4. 横切机制

### 4.1 数据库与事务

- `Database` 封装 `all/get/run`、`transaction`、`readSnapshot`、`withConnection`（`db/mysql.ts`）。
- 连接池：`utf8mb4`、`timezone: 'Z'`、`dateStrings: true`、`decimalNumbers: false`、`bigNumberStrings: true`、`connectionLimit: 8`、`multipleStatements: false`。
- `transaction`：`REPEATABLE READ` + `START TRANSACTION`；`readSnapshot`：`REPEATABLE READ` + `START TRANSACTION READ ONLY`。
- 事务结局未知：`executeTransaction` 在 COMMIT 失败时抛 `TransactionOutcomeUnknown`，HTTP 返回 `TRANSACTION_OUTCOME_UNKNOWN`，提示先查单据状态再重试；连接被销毁而不是复用（`db/transaction-outcome.ts`、`db/mysql.ts:38-42`）。
- 写操作串行化：`lockInventoryWriter` 对 `app_meta.identity` 行 `FOR UPDATE`，全局库存写入按同一把锁排队（`inventory/operation.ts:21-24`）。

### 4.2 幂等

- 表 `idempotent_commands(command_key, payload_hash, result_json)`；键格式 `scope:username:key`。
- `replayCommand` / `saveCommand`：同键同正文返回首次结果；同键不同正文抛 `IDEMPOTENCY_CONFLICT`（`shared/idempotency.ts`）。
- 出库命令另用 `shared/command.ts`：`lockPlan`（锁 outbound_orders）、`replay`、`checkRevision(plan.revision, digest)`。

### 4.3 审计

- `beginAuditRequest` 用 `AsyncLocalStorage` 建立 attempt，记录路由目标、traceId、操作者、输入、事务阶段（started/rolled_back/committed/unknown）。
- 业务命令内调用 `audit(...)` 写 `operation_log`（before/after 投影）；失败请求由 `retainRequestFailure` 记录尝试。
- 审计查询与脱敏在 `features/audit`：列表、时间线、对象事件、关联摘要、脱敏原始数据、诊断 JSON。

### 4.4 金额/重量与日期

- 重量单位：内部 `weightGrams` 整数，落库 `weight_tonnes DECIMAL`；`db/weight.ts` 提供 `gramsToDecimal` / `decimalToGrams`（单格）与 `decimalSumToGrams`（合计），避免浮点误差。
- 业务日期：`Asia/Shanghai`，`YYYYMMDD` 作为单号日期键；入账口径按上海日（`document-numbering/repository.ts:5-14`）。
- 月份/区间统计另加 `+8h` 偏移（如 `reports/read.ts:10`）。

## 5. 契约包与 OpenAPI

- `packages/contracts/src/*.ts` 是唯一契约来源：请求/响应 Zod schema、错误与文案常量、状态→中文映射、限额常量。
- API 用同一 schema 做输入解析与输出断言（如 `detailSchema.parse`、`inboundReceiptSchema.parse`）。
- Web 用同一 schema 校验响应（`apps/web/src/api/client.ts:60`）。
- `npm run openapi` 生成 `docs/api/openapi.json` 与 `docs/api/ENDPOINTS.md`；生成器在 `scripts/openapi.ts`、`apps/api/src/openapi.ts`。

## 6. Web 分层

```text
config/routes.ts    路由与菜单（27 个路径；15 个侧栏项分 6 组 + 1 个页头入口，消息中心不在侧栏）
config/config.ts    Umi Max 配置：antd、ProLayout、代理、mfsu 排除 contracts
config/proxy.ts     开发/测试代理
src/app.tsx         ConfigProvider + theme token + QueryClient + ProLayout mix 壳（官方 header、侧栏 208）+ 全局错误
src/pages/          路由入口，只做组装
src/features/<域>/  页面主体、hooks、query keys、文案、表格列
src/api/            fetch 封装：envelope 校验、超时、ApiError、错误上报
src/components/     BusinessList、app-header（官方 header 槽位）、app-shell（内容区包装）、sidebar-menu、form-protection、StatusTag、ui
src/theme/          design tokens（T1_THEME_TOKENS）
src/lib/            通用工具
```

- 全局 `QueryClient`：query 重试 1 次，mutation 网络模式 `always`、不重试；mutation 成功/失败后默认失效工作台与看板查询（`app.tsx:24-38`）。
- 401 时清空会话 query；`AuthGate` 保护业务页并保留目的地址。
- 主题只用 token：`ConfigProvider` 注入 `T1_THEME_TOKENS` + `borderRadius 8` + `Inter, Microsoft YaHei`。
- `headScripts` 提前发起工作台/看板请求，缩短首屏（`config/config.ts:13-16`）。
- 侧栏菜单：`components/sidebar-menu` 把路由菜单聚成固定六组（组名、组内顺序见 `docs/WEB_UX_SPEC.md` §1.1），`menuContentRender` 注入 `defaultOpenKeys` 并按登录身份在 localStorage 记忆折叠状态；「库存盘点」角标取工作台待办聚合（>0 显示）；消息中心 `hideInMenu`，只从页头铃铛进 `/messages`。见 `docs/WEB_UX_SPEC.md` §1.2–1.3。

### 6.1 加载态（2026-11-29 加载态批）

- **路由切换**：Umi 约定文件 `src/loading.tsx` 是所有懒加载路由的 Suspense fallback；按 URL 选列表/详情/表单/工作台/登录页面骨架，保留 ProLayout 头部与侧栏，内容区 120ms 后出现骨架（`components/loading/route-skeleton.tsx`），`role=status` + `aria-busy` + 「正在加载页面」。骨架期 `.content-page` 让出内距，由骨架自带宽 24，避免双内距与横跳（`components/app-shell/style.css` 的 `:has([data-testid='page-loading'])`）。
- **列表首载**：`BusinessListResults` 在 `isPending` 且无数据时渲染 `ListTable` 的 `skeleton` 模式（`components/BusinessList/table.tsx`）：复用真实列管线（`matchedSummary` 按 `productCodes` 过滤、ProTable `columnsState` 排序/固定列、`useColumnLayout` 宽度、选择/展开列），显示 6 行占位；骨架期 `columnsState.onChange`、表头 resize/sort 不落盘，指针交互禁用。`usePreferences` 暴露 `ready`（服务端列偏好应用到 store 后的下一提交置真），未就绪前只出 `role=status` 占位，避免列集合中途重排。
- **刷新/筛选**：列表查询用 `keepPreviousData` 保留旧行，工具栏小 Spin 带 `role=status` 与 `aria-busy`，不闪骨架；排序/翻页语义不变（`docs/WEB_UX_SPEC.md` §4）。
- **详情/表单**：`components/loading/page-data-skeleton.tsx` 分 `detail`/`form`/`plain` 形态，带 `role=status`/`aria-busy`，用于入库/出库详情与编辑、盘点查询态、`AuthGate`。
- **图表**：`components/ui/chart-loading.tsx` 供看板 `AnalysisPlot` 的 Suspense fallback；工作台趋势用 `features/workbench/trend-panel.tsx` 的 `TrendPanel`/`TrendFallback` 保留卡片标题、280px 图表位与折叠「每日明细」占位，fallback 与加载后 section 同高（366px）。
- 只用 antd `Skeleton`/`Spin` 与既有 token；未新增 UI 库，未改接口/库存。E2E 见 `tests/e2e/web-loading-route.spec.ts`、`web-list-states.spec.ts`。

## 7. PDA（Android）

> 当前代码是扫码/离线补传基础；**目标端侧口径（2026-12-01 生效）**见 `docs/DEVICE_ENDPOINT_SPEC.md`：与小程序功能对等，可查库存、看入/出库单、扫码/选件重桶；设备为 Mobydata m71（480×800、Android 9/API 28、实体扫码/广播、可离线），必须无网作业并联网自动上传；不确认/不扣库存。

- 目录：`auth`（会话）、`data`（Room 实体/DAO/迁移）、`network`（OkHttp ApiClient）、`scan`（计划/扫码/提交/目录/交接仓库）、`sync`（WorkManager Worker）、`ui`（`*Screen.kt`，经典 Android View：LinearLayout/TextView/AlertDialog，不是 Compose）。
- 离线优先：计划与条码目录先下载到 Room，扫码事实本地保存，联网后按原 UUID/正文补传；`WorkManager` 负责重试。
- 端点白名单只允许 `127.0.0.1:4310`、`10.0.2.2:4310`、`localhost:4310`（`ApiClient.kt:23`）；会话 8 小时过期后队列保留。
- 包名/渠道：debug 后缀 `.debug`，使用独立 applicationId 不覆盖旧包；扫码枪键盘输入 + Enter 与手输条码。

## 8. 微信小程序

> 当前代码是只读查询；**目标端侧口径（2026-12-01 生效）**见 `docs/DEVICE_ENDPOINT_SPEC.md`：与 PDA 功能对等，可相机扫码、查库存、看入/出库单、选件重桶、回传 Web；不确认/不扣库存；没有扫码纸单。

- 原生小程序（非 Taro/uni-app），Vant Weapp 组件；页面仅 `login`、`outbound`、`detail`（`apps/miniapp/app.json`）。
- 只读：没有写入/扫码入口；会话失效、分页、前缀查询、空态/错误态在 `utils/` 与页面内处理。
- API 基址固定为 `http://127.0.0.1:4310/api/v1`（`apps/miniapp/config.js`）。

## 9. 数据层与迁移

- `apps/api/migrations/` 共 100 个 SQL = 50 对 `NNN_*.up.sql` / `.down.sql`，最高 `050_stock_aggregate_key`（P3-1：`stock`→`stock_aggregate`、`product_id` 回填进主键、`stock` 读兼容视图；守卫在 `db/aggregate-key-migration.ts`；049 为 P3-0e 异常包/粗位置/循环盘点，048 为 P2-6 商品/批次导入；042 为 `line_batch_grade`（P3-3a：`inbound_lines` 加 `batch_id`/`batch_no_snapshot`/`grade`/`measure_mode`/`piece_weights_json`，`outbound_lines` 加前四列；存量回填 `package_tonne`、down 有批次/等级/件重/非默认模式时拒绝；**两表 CHECK `batch_id IS NOT NULL OR grade IS NULL`（等级依附批次，无批号=无等级）**；分支 `codex/p3-3a-line-batch-grade` 已合并 master（merge `3ace2b1`；docs merge `679b014`），042 按 B 收口、A 归 P3-3b 前置）；041 为 `owner.role`/`disabled_at`（基础多用户，已合并 master merge `e8061a8`）；040 为 `accounting_periods`（`accounting_periods` + `accounting_period_snapshots` + `accounting_period_snapshot_lines`：会计期间与关账快照，down 由 `migrate.ts` 的 `guardedTables` 守卫三表；P3-0d 已合并 master，merge `4bf50e0`）；039 为 `stock_journal.effective_date` + `effective_date_source` + 归属日索引（P3-0a/b，派生列，可 down/再迁移）；038 为 `custom_field_index` + `custom_field_index_jobs`（可搜索字段值索引与回填任务；down 由 `migrate.ts` 的 `guardedTables` 守卫两表）；037 为 7 类对象表加 `custom_fields JSON NULL`（down 在任一表有值时由 `migrate.ts` 拒绝）；036 为 `custom_field_defs`（自定义字段定义：7 类对象、`UNIQUE(object_type,field_key)`、7 项 CHECK）；035 为 `product_batches`（批次主数据 + `master_products(owner_code,id)` 复合外键；无 `grade` 列）；032 的 down 守卫在 `db/owner-migration.ts`（033 up 前置守卫同文件），034 的 preflight/down 守卫在 `db/product-identity-migration.ts`，035/036/038/040 的回退守卫用 `migrate.ts` 的 `guardedTables`，037 的 down 守卫在 `migrate.ts` 内联检查 7 表 `JSON_LENGTH(custom_fields)>0`，042 的 down 守卫在 `migrate.ts` 内联检查单据行批次/等级/件重证据。038 已随 P2-5 合并 master（merge `d9a031f`，代码 HEAD `6e2d679`、收尾 `7add1f0`）；039 已随 P3-0a/b 合并 master（merge `8eee934`）；040 已随 P3-0d 合并 master（merge `4bf50e0`）；041 已随基础多用户合并 master（merge `e8061a8`）；042 已随 P3-3a 合并 master（merge `3ace2b1`；docs merge `679b014`，origin/master 同步；预览库 042 已应用）。
- 迁移器：`apps/api/src/db/migrate.ts` 维护每号迁移的 `guardedTables`，迁移前后校验表指纹；`scripts/mysql/migrate.ts` 提供 up/down 入口。
- 状态表 `schema_migrations`；启动断言依赖其中 `state='applied'`。
- 只读检查模块：`db/*-readiness.ts`（catalog、handoff、lifecycle、stocktake、boundary、corrections、master、audit）。
- 备份/恢复：`scripts/backup.ts`、`scripts/restore.ts`，以及 `features/maintenance` 的异步任务与隔离恢复库。
- 种子：`db/seed.ts`、`seed-catalog.ts`、`seed-masters.ts`、`seed-history.ts`、`seed-test.ts`。

## 10. 脚本与测试

| 类别 | 位置 | 用途 |
|---|---|---|
| 初始化 | `scripts/setup-sample.ts`、`setup-demo.ts` | 导入样本/原型库 |
| 迁移 | `scripts/mysql/migrate.ts`、`test-database.ts` | 应用/回退、创建/回收临时测试库（含启动 `sweepStaleDatabases` 清理异常残留） |
| 备份恢复 | `backup.ts`、`restore.ts` | 单事务导出、隔离恢复 |
| 验证器 | `scripts/verify-*.ts` | 迁移、盘点、库存来源、导出性能、浏览器性能等 |
| 契约 | `scripts/openapi.ts` | 生成 OpenAPI 与接口清单 |
| 测试服务 | `scripts/e2e-api.ts`、`e2e-endpoints.ts`、`e2e-teardown.ts` | 独立测试 API（启动回收残留库）与端口；Playwright `globalTeardown` 结束时回收本轮临时库 |
| 小程序 | `scripts/prepare-miniapp.ts` | 准备 Vant 发行资源 |
| 前端检查 | `scripts/check-design-tokens.ts`、`check-hover-tooltip.mjs` | 裸值/悬浮提示检查 |
| 预检（L0） | `scripts/check-copy.ts`、`scripts/copy/*`、`scripts/design-tokens/allowlist.json` | `check:preflight` = typecheck + 文案静态扫描 + design-tokens + 裸 DOM title，不启浏览器；文案只扫 `apps/web/src` 的字符串/模板/JSX（注释不参与），命中 15 个禁用词即 `file:line` 失败；allowlist 分业务短语/文件级 business/legacy 存量，`--strict` 供清理批 |
| 预检（L1） | `scripts/e2e-impact.ts`、`scripts/e2e-impact/{map,changes}.ts`、`tests/e2e/impact-map.json` | 变更集 = `git diff`（含删除）+ 未跟踪文件；路径前缀→受影响 spec（最长前缀；119 spec/**103 前缀**）；无映射 fail closed（列出路径 exit 1）；`scripts/`、`scripts/mysql/` 与 E2E 服务器/夹具脚本映射 `all`（不再整体 skip）；删除 spec 明确 fail closed；主套件与目录套件分别用对应 config 串行运行 |

- API 测试：`apps/api/tests/*.test.ts`，覆盖各域命令、边界、迁移、并发与集成；含 `fixture.ts` 等夹具。
- Web 测试：`apps/web/tests/` 下的纯函数/渲染测试。
- E2E：`tests/e2e/*.spec.ts`，主套件 + 目录套件；夹具会建临时库并删库，不能当只读命令使用。鉴权会话默认走 `tests/e2e/session.ts` 的服务级登录（直接调产品 `login()`，不产生 HTTP `/api/v1/auth/login`，不占 20 次/15 分钟限流）；仅 identity 与 workbench AuthGate 用例覆盖 HTTP 登录。失败证据、JSON 报告与 E2E API 日志落 `.local/e2e-artifacts/{main,report.json,e2e-api.log}`（`.local/` 不进 Git）；`scripts/e2e-teardown.ts` 经 Playwright `globalTeardown` 回收本轮临时库，`scripts/e2e-api.ts` 启动时按指针回收上次库并 sweep >120 min 的 `maozhi_test_*`/`maozhi_restore_*`。
- 性能：`tests/performance/`、`scripts/verify-*-performance.ts`。
- 测试预检命令：`npm run check:preflight`（L0，不启浏览器）与 `npm run test:e2e:impact -- --base=<ref>`（L1，默认 `HEAD`，批次收口用 `origin/master`；`--dry-run`/`--paths` 仅供排障）。L1 变更集含 `git diff` 的删除文件与 `git status --porcelain -z --untracked-files=all` 的未跟踪文件；impact-map 覆盖全部 E2E spec（119 spec/103 前缀），新增/改名 spec 或目录必须同步，单测会校验覆盖；无映射路径不得跳过或退回 smoke，删除 spec 明确 fail closed。失败证据/flaky/登录预算仍按 `docs/E2E_FLAKE_LEDGER.md` 与 `AGENTS.md` 执行。
- L3 纪律（2026-12-01 起）：`npm run test:e2e` 的 L3 要求主套件与目录套件分别执行、分别记录、分别判定（不因主套件失败跳过目录套件）；同 SHA 同条件只允许一次常规 L3，失败先冻结证据并缩小复现、根因分类，修复落新 SHA 后再做 L3，禁止同 SHA 反复全量碰绿；FL 关闭按 `docs/E2E_FLAKE_LEDGER.md` §1.1；「L3 通过 / flaky 关闭 / 可合并」三个结论分离，合并需用户明确批准。规则见 `AGENTS.md`「L3 失败诊断与重跑纪律」与 `docs/DECISION_LOG.md`「测试治理与 L3 失败诊断（生效）」。

## 11. 环境变量与命令

| 变量 | 作用 |
|---|---|
| `NODE_ENV` | `production` 禁止启动 API；`test` 默认关闭维护调度器 |
| `CATALOG_PUBLISH_ENABLED` | 目录发布开关，默认关闭（`app.ts:33`） |
| `MAINTENANCE_SCHEDULER_ENABLED` | 显式覆盖维护调度器 |
| `API_TARGET` | Web 测试代理指向的 API |
| `UMI_ENV` | 选择 Web 代理配置（dev/test） |

常用命令：`npm run dev`、`npm run test`、`npm run build`、`npm run test:e2e`、`npm run check:preflight`、`npm run test:e2e:impact -- --base=<ref>`、`npm run openapi`、`npm run miniapp:prepare`、`npm run backup`、`npm run restore -- <path> RECOVER`、`apps/pda/gradlew.bat -p apps/pda assembleDebug testDebugUnitTest lintDebug`。

- 本地测试 MySQL：`127.0.0.1:3307` 是项目独立实例（`scripts/mysql/start.ps1` 启动并生成 `.local/mysql/my.ini`，buffer pool 1G / redo 512M；脚本 UTF-8 带 BOM、生成文件无 BOM，PowerShell 5.1 可执行），与 3306 的 MySQL80 服务不是同一实例。

## 12. 值得注意的结构性事实

- 业务路由集中在 `routes.ts`，但各域自身也有 router（`stockMovementRouter`、`stocktakeRouter`、`reportRouter`、`catalogRouter` 等），定位时先看 `routes.ts` 再进 feature。
- `features/outbound` 同时承担「计划」与「读取模型」；真正的分批发货在 `features/shipments`，扫码在 `features/scan` 与 `features/scan-workbench`，容易混淆。`features/work-list`（P4-1）只读写作业会话/作业项/作业事件（043），不写库存/流水/发货，三端共用同一路由。
- 库存写入只有 `features/inventory/posting.ts` 一条主通道；所有扣减/增加都必须经过它，便于审计与不变量收敛。
- `features/web-lists` 与 `features/web-exports` 是 Web 专用读模型/导出，不在旧版 PDA/小程序契约内。
- 多处使用「显式渠道」（`requireChannel`）限制 Web/PDA/小程序能力；041 起再加入 admin/operator 双角色（`requireRole('admin')`，账号管理与业务写入口均已挂载），但仍不是通用权限点体系。

## 13. 待确认

- `apps/api/src/openapi-schemas.ts` 与 `openapi.ts` 的具体覆盖范围未逐条核对；生成物以 `docs/api/openapi.json` 为准。
- `docs/api/ENDPOINTS.md` 记录的路径数（约 165）可能随代码演进变化；以重新生成结果为准。
- PDA 的 Room schema 版本与迁移细节未逐版本核对；以 `apps/pda/app/schemas` 与 `CatalogMigration.kt` 为准。

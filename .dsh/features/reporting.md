# 功能：工作台、报表、列表与导出

> 代码事实摘要。最后核对：2026-11-30，`master` 提交 `89cb29e`（**Web 加载态批已合并**：merge `89cb29e`、代码 HEAD `5c6fff4`、收口 `3d35c62`，origin/master 同步）。
> 权威规格：`docs/REPORT_SPEC.md`（算术口径 D1–D7）、`docs/WORKBENCH_SPEC.md`、`docs/REPORTS_PAGE_SPEC.md`、`docs/WEB_UX_SPEC.md`、`docs/P1_2_OWNER_FILTER_SPEC.md`。

## 1. 职责

为 Web 提供只读分析面：工作台/数据看板、四类报表、业务列表读模型、统一异步导出与列偏好。所有读模型都在只读事务快照内计算；报表口径以「已入账」为基准，未来日期拒绝，缺失/断链标「不可验证」而不是填零。

**P3-3b1 报表层边界（2026-12-03）**：四类报表（月度汇总/出入库明细/周转率/库存库龄）的余额、周转与库龄仍只按 `stock_journal` 的**聚合层** `packages_delta/tonnes_delta` 汇总，件重桶 `pieces_delta` 尚未并入；`ReportShell` 在报表页显示可见提示「报表余额仅含聚合层（包/吨）；件重桶库存尚未并入本页合计，P3-3b2 并入桶后统一」，不得把报表合计当作总库存。库存页可分别查看聚合层/件重桶层；报表并入桶与分层视图归 P3-3b2/P3-2。工作台「今日入库/出库」与 14 日趋势同样只按聚合层，页面显示 `data-testid=workbench-layer-notice` 的可见提示；并入桶归 P3-3b2（P3B1-1）。

## 2. 入口

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `GET /api/v1/web/dashboard` | 工作台：多区块 + 一致性校验标记 |
| HTTP | `GET /api/v1/web/analysis` | 数据看板聚合；`no-store`，按查询（含 `owner`）缓存 |
| HTTP | `GET /api/v1/web/reports/:kind` | `details`、`monthly`、`turnover`、`aging`；均接受 `owner` 过滤 |
| HTTP | `GET /api/v1/web/lists/inbound`、`outbound`、`stock`、`/web/lists/:kind/statuses` | Web 列表读模型、状态映射、筛选合计；接受 `owner` 过滤 |
| HTTP | `POST /api/v1/web/exports`、`GET /web/exports/active`、`/:id`、`/:id/download`、`POST /:id/cancel` | 异步导出 |
| HTTP | `GET/PUT /api/v1/me/list-preferences/:kind` | 列偏好（按用户 + 列表类型） |
| Web 页面 | `apps/web/src/pages/{workbench,dashboard}.tsx`、`pages/reports/{details,monthly,turnover,aging}.tsx` | 工作台、看板、报表 |
| Web 交互 | `apps/web/src/features/{workbench,analysis,reports,web-exports,web-lists,list-preferences}/*` | 图表、表格、筛选、导出面板 |

## 3. 执行流程

### 3.1 工作台（`workbench/read.ts`）

- 在只读快照内读取：当前时间、最大流水 id、日期更正数；按上海日（`+8h` 后取日，再以 `+08:00` 为日界）计算统计区间（`workbench/metrics.ts:16-19`）。
- 区块：今日收发、待办、目录健康、交接证据、车辆单据、最近动态；每块独立 `block()` 包裹。
- 任一区块失败不影响其他块：失败标 `verification='failed'`，数据缺失标 `unverifiable` 并给文案原因；连接级严重错误直接抛出。
- 输出 `asOf`、`watermark`、`basis='posted'`、`verification`。

### 3.2 数据看板（`analysis/*`）

- `GET /web/analysis`：`Cache-Control: no-store`；内部按日期范围与口径做短时缓存（`analysis/cache.ts`）。
- 聚合移动、时长、衍生指标；只读快照，不写库。

### 3.3 报表（`reports/*`）

1. 参数经 `reportQuerySchema` 等校验；`validateQuery` 拒绝未来截止日（422 `REPORT_FUTURE`）。
2. `owner` 只接受已存在的货主编码（多值逗号）；未知编码 422 `OWNER_NOT_FOUND`；缺省为全部启用货主，显式编码可含停用货主（`master-data/owner-filter.ts`）。
3. `reportSnapshot`：在只读事务内固化基础数据；`interactionModel` 计算表格、图表、对账与分页。
3. 返回 `rows`、元数据、视图字段与 `viewToken`（用于导出复用同一快照）。
4. 周转率/库龄走 `derivedReportReader`（`db.readSnapshot`）；明细/月度走 `readReport`。
5. 更正后的「重述」口径在 `restated*.ts` 中计算，不覆盖原流水。

### 3.4 列表读模型（`web-lists/*`）

- 入库/出库/库存三类列表：筛选、排序、分页、列设置、状态映射。
- `owner` 过滤与报表同口径：缺省只查启用货主，显式编码可含停用货主，未知编码 422；出库另支持顶部快捷状态 `quickStatus`。行内返回 `ownerName`（货主名称当前值，缺失「历史未记录」）。
- 合计覆盖**当前筛选的全部匹配行**，不是当前页。
- 反查缓存 `reverse-summary-cache.ts`；状态中文映射集中在 contracts 的 `list-display.ts`。
- 自定义字段筛选（P2-5，038；已合并 master：merge `d9a031f`）：入/出库列表在 controller 先摘出 `cf.<fieldKey>=值`（`custom-fields/filter.ts`）再按原严格 schema 解析其余参数；字段必须 `active+searchable` 且回填成功，否则 422（`CUSTOM_FIELD_FILTER_UNKNOWN`/`NOT_SEARCHABLE`/`NOT_INDEXED`/`FILTER_INVALID`）；与既有条件同一 WHERE（`custom_field_index` 的 `EXISTS` 子查询），文本包含、下拉/数字/日期/布尔精确、重复取或；商品/货主/批次列表同规则（`master-data/read.ts`、`batches/read.ts`）。行级对象没有独立列表，不参与筛选。

### 3.5 导出（`web-exports/*`）

1. `POST /web/exports`：`requestId` 幂等；同一时间只允许一个任务；第二请求明确提示「已有导出在进行」。
2. 范围：全部筛选结果 / 当前页 / 跨页选中（上限 5000 条）；输出 XLSX 或 CSV；报表类只允许 XLSX。
3. 服务端按键集分批（每批约 1000 条）在快照内生成；失败/取消不暴露部分文件。
4. 文件有有效期；服务重启后未完成任务标记失败，需重新生成（README 与 `files.ts` 恢复逻辑）。
5. 下载校验归属、大小、SHA。
6. 自定义字段导出列（P2-5，038；已合并 master：merge `d9a031f`）：请求 `columns` 用 `custom:<fieldKey>`，服务端只接受 `active+exportable` 字段并换成中文 `label` 作表头（`features/custom-fields/export-columns.ts`）；值读对象表 `custom_fields`，数字按「值+单位」与 `decimal_places`、日期/布尔/下拉中文化、空值「—」；只对 `inbound`/`outbound` 的 `document_summary` 生效，命中行导出与其它列表带该列 422 `EXPORT_COLUMNS`；`rowToken`/`viewToken` 仍按列表原样行计算（导出注入值不参与选中校验）。

### 3.6 列偏好（`list-preferences/*`）

- 键：当前用户 + 列表类型；保存列顺序/宽度/显隐；空 `columns` 表示重置。
- 服务端持久化，刷新/清缓存不丢。
- 读取未就绪时 `usePreferences` 的 `ready=false`，列表首载骨架不渲染（避免列集合中途重排）；骨架期不写回列偏好（`components/BusinessList/table.tsx` 的 skeleton 模式）。

## 4. 数据流与表

| 表/结构 | 用途 |
|---|---|
| `stock`、`stock_journal` | 库存与流水，所有报表的底层事实 |
| `inbound_receipts`/`inbound_lines`、`outbound_orders`/`outbound_lines`、`outbound_shipments` | 单据与发货事实 |
| `document_corrections`、`document_date_corrections` | 数量更正与日期更正（重述口径） |
| `user_list_preferences` | 列偏好 |
| `operation_log` | 审计（导出/导入等操作留痕） |
| 内存 + 文件系统 | 导出任务与产物（`ExportFiles`） |
| 进程内缓存 | 看板聚合、反查合计（非持久） |

## 5. 依赖

- 上游：库存/单据/主数据/更正/条码目录（仅工作台健康区块）。
- 下游：Web 页面与导出；不写业务表。
- 契约：`reports.ts`、`report-fields.ts`、`report-query.ts`、`report-view.ts`、`report-derived.ts`、`report-charts.ts`、`report-metadata.ts`、`report-interactions.ts`、`report-reconciliation.ts`、`analysis.ts`、`workbench.ts`、`web-list*.ts`、`web-export.ts`、`export-kind.ts`、`list-display.ts`、`owner-filter.ts`。

## 6. 关键不变量与易错点

1. 报表以「已入账」为基准（`basis='posted'`）；扫码记录与条码目录不参与报表。
2. 未来日期不是已入账区间，直接 422。
3. 缺失期初/断链不填零、不补平，标「不可验证」。
4. 列表合计是「筛选全量」，不是当前页；导出范围必须与界面提示一致。
5. 导出必须复用同一只读快照；不允许跨快照拼接。
6. 报表/看板的缓存有失效边界（写后失效、时间窗口），不要假设实时。
7. 界面只显示业务中文；原始值仅审计详情折叠区例外。
8. 货主过滤只改变读范围，不改变库存写链与确认链路；报表快捷条件查询/重置、导出与看板/报表互跳、下钻都必须保留 `owner`。

## 7. 已知缺口 / 待确认

- 周转率冷首屏性能未达目标（README、`docs/README.md` §4）。
- `docs/FULLSTACK_AUDIT.md` F05：库存对账 SQL 在「有流水但无有效库存格」时会漏报（P1，属校验工具盲区）。
- 看板/工作台区块数与字段以 `docs/WORKBENCH_SPEC.md` 为准；本文件只列代码中实际读取的区块。
- 导出的具体上限常量（条数、字节、时长）在 contracts 与 `web-exports/preflight.ts`，本文件未展开数值。

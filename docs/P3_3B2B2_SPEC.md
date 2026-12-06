# P3-3b2b-2 报表并入实桶 + 全部层合并视图 + StockBalance 只读：本批理解 + 短规格（无迁移）

> 批次：P3-3b2b-2（P3-3b2b 的第二段），分支 `codex/p3-3b2b2-reports-layers`，起点 `master@ad9702a`（P3-3b2b-1 合并后收尾）。**已按用户批准以 `--no-ff` 合并 master：merge `510a358`（parents `ad9702a` + `76dfb6d`），origin/master 同步**；合并后收尾 `codex/p3-3b2b2-closeout` 仅 docs/.dsh。**本批无迁移**，下一个迁移号仍为 **048（P2-6）**。
> 本批**只做读口径与展示**：四类报表（月度汇总/出入库明细/周转率/库存库龄）与工作台「今日入库/出库、14 日趋势」并入 `is_shadow=0` 实桶；统一只读 `StockBalance` 双层读模型；Web 库存页新增「全部层」合并视图并移除报表/工作台/库存页的「仅聚合层」提示。
> **不做**：旧聚合切换工具（保留/可重建/实盘/影子/接管）、盘点写入改动、入库件重单撤销/更正（保持 409 `BUCKET_LAYER_UNSUPPORTED`）、`stock`→`stock_aggregate`（P3-1）、出库确认/撤销/更正/调整/盘点的写入路径改动、PDA/小程序、P2-6 导入、历史单据迁移、桶键/`is_shadow` 语义变更。
> 口径以本文件为准；`P3_3B_SPEC` §3/§4/§5.4 的桶键、层契约、影子/切换语义、`MULTI_OWNER_SPEC` §5.5/§13.1/§13.2/§13.4 的双层合计与按层核对规则**不回改**。验收记录在 `./archive/acceptance/P3_3B2B2_ACCEPTANCE.md`（收口批产出）。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 范围 | ① **统一只读读模型**：新增 `StockBalance` 只读服务，集中定义「聚合层 = `stock`/`inventory_layer='aggregate'` 流水」「件重桶层 = `stock_buckets.is_shadow=0`/`bucket` 流水」「合计 = 聚合 + 实桶（1 件 = 1 包；吨 = 件数×整数克 ÷ 1e6，4 位小数）」「影子桶不计」的唯一换算；`stock/as-of`、040 关账快照、库存列表/小计、按层待发/可发、库存页库龄改由它提供，工作台复用同一换算公式；旧 `/stock` 维持 P3-3b1 的 union 实现（本批不改）。② **报表并入实桶**：报表投影把桶流水归一成「层内等价包/克」并按层链重放（每链 before/after 独立校验），月度/明细/周转/库龄/重述/图表/导出在**分层各自成立后**再合计；明细增「库存层」列。③ **工作台并入实桶**：今日入库/出库、环比与 14 日趋势的包/吨合计含实桶，块级 `verification`/原因语义不变。④ **Web 库存页「全部层」合并视图**：默认视图一行一「仓库 × 货主 × 商品」，显示聚合层/件重桶层/合计三层数量与分层待发/可发，展开看分层明细；保留聚合层、件重桶层两个视图；不新增路由/侧栏。⑤ **删除「仅聚合层」提示**并改为合口径说明。 |
| 涉及文件 | 本规格；`P3_3B_SPEC` §4.4/§4.6/§8/§9/§10；`REPORT_SPEC`（并入口径）；`WORKBENCH_SPEC`（并入口径）；`STOCK_PAGE_SPEC`（全部层视图）；`DECISION_LOG`；`IMPLEMENTATION_PLAN`；`docs/README`。实现清单见 §11。 |
| 必须守住的不变量 | ① **一层只算一次**：一行只属一层；桶行 `packages_delta/tonnes_delta` 与聚合前后值恒为 0，聚合行 `pieces_*` 与桶键列恒为 NULL；合计 = 聚合 + 实桶，从不把桶件数写回聚合表。② **影子桶不计**：`is_shadow=1` 不进入任何余额、合计、可用量、报表、趋势、库龄、导出；影子也不写流水（本批无写路径）。③ **缺证据不填 0**：层链断点、缺 before/after、缺桶余额、未知来源一律保持「不可验证/空值」并给中文原因；不得为了出数把未知当 0。④ **既有聚合口径不回归**：只有聚合层的仓品，其报表/工作台/库存页结果必须与改造前逐字段一致（`posted-report-baseline` 等价、报表分档、周转公式、库存页待发/可发语义不变）。⑤ **层间不换算**：桶→聚合只允许「1 件 = 1 包（合计包数）」与「件数 × 具体件重（折吨）」两种展示换算；禁止把桶吨数再写成聚合包/吨、禁止按平均件重/区间反推桶。⑥ **读取不写库**：本批所有接口只读；连续调用前后 `stock`、`stock_buckets`、`stock_journal`、`operation_log`、`accounting_period_snapshots` 不变。⑦ 端侧不参与本批；Web 仍是唯一确认点。 |
| 明确不做 | 旧聚合切换工具（含 `P3_3B_SPEC` §5 的保留/可重建/实盘/影子/接管、`stock.bucket_switch` 成对流水）；`StockBalance` 的写服务（`applyInbound/applyOutbound/...` 仍留在各写入模块，本批只做只读查询）；盘点/调整/出库/撤销/更正的写入路径与错误码；入库件重单撤销/更正（409 保持）；`stock`→`stock_aggregate` 与 `product_id` 键（P3-1）；报表按货主/层重构的完整 P5-1 范围（行号、计量模式等）；超限导出、预占/锁定、切换期影子台账；桶层盲盘/发现行/导出；PDA/小程序页面。 |
| 验证 | L0 `check:preflight`（含文案与 token 扫描）；定向 API 单测（A+B 分层账本、逐层 FIFO、锚点、明细层字段、工作台、库存页合并行/排序/导出、旧库 045 缺失回退、只读零写入）；受影响 E2E（报表、工作台、库存页三层视图与桶明细，1440/1280）；L2 `npm run build` + 受影响 E2E；L3 由收口批执行。 |

## 2. 范围与边界

### 2.1 本批做

- 只读读模型 `StockBalance`（`apps/api/src/features/stock/balance.ts`，名称可保持）：统一层换算 SQL 片段与只读查询，供报表、工作台、库存页、截止库存、040 快照、按层可用量共用；旧 `/stock` 与 `/stock/by-source` 保持 P3-3b1 既有实现。
- 报表读引擎：流水归一（层 + 桶键 + 层内等价包/克）、逐层账本/链校验、月度/明细/周转/库龄/重述/锚点/对账/导出并入实桶；四报表页面不再显示「仅聚合层」。
- 工作台：今日 KPI、环比、14 日趋势并入实桶；移除「仅聚合层」提示，改口径说明。
- Web 库存页：新增「全部层」默认合并视图（三层数量、分层待发/可发、展开分层明细），保留「聚合层」「件重桶层」视图；移除桶面板里「报表与工作台仍只含聚合层」的旧句。
- 测试与验收：A+B 夹具、SQL/API 单测、受影响 E2E、1440/1280 截图、旧库回退回归。

### 2.2 本批不做（含明确延期）

| 项 | 处理 | 去向 |
|---|---|---|
| 旧聚合切换工具（保留/可重建/实盘/影子/接管） | 不实现；影子桶仍不写流水、不计入任何读数 | P3-3b2b-3 |
| `StockBalance` 写服务 | 不重写写入路径；确认/撤销/更正/盘点/调整仍走现有模块 | P3-2/切换批（如需要） |
| 盘点写入/差异回写 | 不改 | 已完成于 P3-3b2b-1 |
| 入库件重单撤销/更正 | 保持 409 `BUCKET_LAYER_UNSUPPORTED` | 后续批次 |
| `stock`→`stock_aggregate`、`product_id` 主键 | 不改表 | P3-1 |
| 报表按货主/层完整重构（行号、计量模式、按层分组） | 只加「库存层」与桶键必要列，不做按层分组/按货主分组重构 | P5-1 |
| 桶层盲盘/发现行/导出 | 不改 | 后续批次 |
| 预占/锁定库存、单桶预留 | 不做；可发仅为计划提示 | 首版不做 |
| 端侧页面/接口 | 不改；旧 `/stock` 已含两层合计 | P4-2/后续 |

## 3. 层口径与统一只读 `StockBalance`

### 3.1 层定义（不回改）

- **聚合层**：`stock`（`source_del_flag=0`）当前余额；流水 `inventory_layer='aggregate'`（历史回填），数量在 `packages_delta/tonnes_delta` 与 `packages_before/after/tonnes_before/after`，桶键列与 `pieces_*` 全 NULL。
- **件重桶层**：`stock_buckets` 中 `is_shadow=0` 的实桶（`pieces>0` 计入，`pieces=0` 的空桶保留行但不计）；流水 `inventory_layer='bucket'`，数量只在 `pieces_delta/pieces_before/pieces_after/piece_weight_grams`，聚合 delta 与聚合前后值恒为 0；桶键 = 仓库 + 货主 + `product_id` + `batch_id`（可空）+ `grade`（可空，无批号=无等级）+ `piece_weight_grams`。
- **合计**：包数 = 聚合包数 + Σ实桶件数（1 件 = 1 包）；吨数 = 聚合吨 + Σ(件数 × 具体件重克) ÷ 1e6，按 `DECIMAL(12,4)` 汇总后显示 4 位小数、100g 粒度。**合计永远由分层数相加得到，禁止先把两层混成一列再反算**（`MULTI_OWNER_SPEC` §5.5/§13.1、`UX_STANDARDS` §2.9/§3）。
- **影子桶**：`is_shadow=1` 只服务切换批次；本批所有查询显式 `is_shadow=0`；影子不写流水，因此也不会进入任何流水口径。

### 3.2 只读读模型（本批新增，替代各处散落的两层 SQL）

`StockBalance`（只读）本批落地以下能力；表内标注「P3-2」的为显式延期（T4-F5），不得把延期项写成已实现：

| 能力 | 语义 | 主要消费者 |
|---|---|---|
| `layerDelta(alias, layered)` / `journalLayerSums(layered)` | 单一 SQL 片段：聚合行取 `packages_delta/tonnes_delta`，桶行取 `pieces_delta` 与 `pieces_delta*piece_weight_grams/1e6`；`layered=false`（旧库无 045）时退化为只读聚合列。`journalLayerSums` 由 `layerDelta` 组成，工作台复用 `layerDelta` | `stock/as-of.ts`、`accounting-periods/snapshot.ts`、`workbench/movement-query.ts`（旧 `/stock`、`/stock/by-source` 维持 b1 实现，不在本批收敛） |
| `cellBalanceSource(query, owners, {bucketsReady, sort})` | 全部层合并列表/导出的数据源：每「仓库 × 货主 × 商品」返回 `aggPackages/aggTonnes`、`bucketPieces/bucketGrams`、合计与 `sourceRow`（历史导入库龄用）；keyset 与普通分页共用 | `web-lists/stock.ts`、库存页库龄、库存导出 |
| `cellBalances(db, filter, at)`（**P3-2 延期**） | 统一「当前/按业务日期」两种来源的通用单元格读模型；本批只实现当前时点的合并数据源与 as-of/040 各自的既有查询，不新增双模式通用 API | 计划 P3-2；本批不宣称已实现 |
| `bucketKeyBalances(db, keys)` | 按完整桶键返回 `pieces/grams`（`is_shadow=0`，NULL 批次/等级用 NULL 安全等值） | 库存页件重桶视图/小计、库龄逐层核对 |
| `pendingByLayer(db, keys)` | 按出库行 `measure_mode` 拆分待发：`package_tonne` → 聚合层包/吨；`piece_weight` → 桶层件数（计划件数按 `planned_packages`，吨按 `planned_weight_tonnes`）；口径与现有 `pendingStockSql` 一致（减有效已发/更正、只统计 `open/partially_shipped`） | 库存列表待发/可发 |
| `available(layer)`（**按行计算，无独立 API**） | 层内可发 = 层内在库 − 层内待发；**只读提示，不做预占**，允许负数表示计划缺口；`/web/lists/stock` 以 `layers.aggregate|bucket.available` 返回 | 库存列表、页面；独立 `StockBalance.available()` 归 P3-2 |

- **统一换算**：只允许上述 1 件=1 包与件×克重折吨；页面/报表不得再写 `CASE WHEN inventory_layer='bucket'` 的第二套换算。
- **旧库回退**：`stockJournalLayersReady`/`stockBucketsReady` 为假时（未应用 045/044 的演练库），所有读路径必须只按聚合层工作、SQL 不引用不存在的列；不得 500。`layered` 事实每次请求解析一次并传入片段。
- **不写**：本模块不提供写方法；切换/盘点/调整/确认/撤销/更正仍由各自模块写库，本批不改其事务与错误码。

## 4. 报表并入实桶（读口径）

### 4.1 流水归一与逐层账本

- 报表投影读取的流水分两类：聚合行进入「聚合链」（键 = 仓库 + 商品），桶行进入「桶链」（键 = 仓库 + 商品 + 完整桶键，NULL 安全）。
- 每个事件增加层内量：`inventoryLayer`（`aggregate`/`bucket`）、桶键（`productId/batchId/grade/pieceWeightGrams`，聚合行为 null）、`piecesDelta/piecesBefore/piecesAfter`、`deltaPackages/deltaGrams`（桶行 = 件数变化 / 件数×克重；聚合行沿用现值）、`layerBefore*/layerAfter*`（桶行 = 件数前后×克重；聚合行沿用聚合前后值）。业务量 `packages/weightGrams` 仍按方向取号（出库为负），口径不变。
- **逐链重放**：每链维护自己的 `previous`、期初/期末边界与链校验（`after = before + delta`、方向、非负、时间单调）。**不得把两层的 before/after 拼成一条链**（否则出现假断点/假 0）。月度行 = 同月各链行相加：期初/期末/收发/调整/其他逐项相加；`checkState` 仅当所有链可验证才为「可验证」，原因合并去重（≤12 条）。
- **桶链期初 = 0**：044 桶表从空开始、桶只能由新系统写入，桶链首笔 `before` 必须为 0；因此桶链在首笔之前可证明为 0。**聚合链不套用此规则**，继续按 T0/导入锚点与「期初无证据即空值」的现口径（禁止为出数改变既有聚合基线）。
- **收发存等式按层分别成立后合计**：`期初 + 入库 − 出库 ± 调整 = 期末`（`MULTI_OWNER_SPEC` §13.2）；对账差额按合计口径计算（`期末 − 期初 − 净入库 − 调整 − 其他`），不为凑平填调整列。
- **单数/操作数**：`documentCounts` 仍按「月份 × 仓 × 品 × 类型」对单据去重；同一单据同时含聚合行与桶行时只计 1 张（现有 `COUNT(DISTINCT 单据)` 已满足，需补混合层用例）。`detailTotal` 按流水行计数（桶行是独立明细行）。
- **图表/`monthlyDocuments`/`facets`**：沿用现有事件与单据口径，不按层重复计数；同一单据多桶行不重复计单。

### 4.2 明细（`/reports/details`）

- 一行仍 = 一笔库存流水（桶行一行一个桶键）；数量列为层内等价量：聚合行同现值；桶行 `packages = piecesDelta` 取号、`weightGrams = piecesDelta×pieceWeightGrams` 取号，`before/after` 为**该桶键**的前后件数/折吨（列含义由「库存层」列说明）。
- 新增字段：`inventoryLayer`（`aggregate|bucket`，内部键，界面不直出）、`inventoryLayerLabel`（「聚合层」/「件重桶层」）、`batchNo`/`grade`/`pieceWeightGrams`（桶行有值、聚合行为空，界面空值显示 `—`，不显示 UUID）。
- 默认列：**库存层（可见）**、批次/等级/具体件重（默认隐藏，可在列设置与导出启用）；不显示 `product_id`/`batch_id` 等 UUID。导出与屏幕同列、同名、同排序（`report-fields` 单一来源）。
- **基线比较**：`posted-report-baseline` 的逐字段回归改为「按基线字段集合逐行比较 + 新增字段显式断言」，不得重生成基线、不得放宽既有字段比较；聚合层结果逐字段不变。
- **明细筛选**：方向/时间/货主/仓库/商品筛选不变；桶行按同一业务日期/入账时间参与筛选与下钻；`checkState` 取合计单元格同月状态。

### 4.3 周转率（`/reports/turnover`）

- 分子 `O` = 区间有效净出库吨（含桶出库；撤销/更正按现有有效口径），分母 `M = ΣQ(d)/D`，其中 `Q(d)` = 当日聚合层日终吨 + 桶层日终折吨（逐链日终值相加）。
- 完整日只当**所有参与链**的当日日终余额均可验证时才计入；任一链缺边界/为负/非单调，按现有规则标「不可验证」并给原因，不丢坏日、不缩 D、不以 0 起算。
- 公式、四位/一位小数、零分母与 O<0 的展示规则不变；不新增年化、不新增按层次数（分层周转归 P3-2/P5-1）。
- 调整/盘点笔数说明沿用现有事件计数（含桶调整/桶盘点流水），不计入 O。

### 4.4 库龄（`/reports/aging`）

- **逐层 FIFO 后再合计**（`MULTI_OWNER_SPEC` §13.4）：聚合链沿用现有 FIFO（层 ID = 操作 ID，起龄优先业务日、否则上海入账日）；每个桶链单独 FIFO（层 ID = 该流水行 ID，因为同一入库确认会按克重生成多行；出库分配按「操作 + 桶键」记录，撤销恢复原桶键/原层、不生成当天新层）。
- 截止日：先按合并口径得到截止余额（聚合 + Σ实桶，取同一水位），再分别重放到截止日末；五档吨数 = 各链五档之和；`无法归龄 = 截止吨 − 已归龄吨`；覆盖率按合计吨计算。
- 任一链 tainted（链断/缺证据/已耗用层被撤销等）只把该链余额计入「无法归龄」，不污染其他链；全部链不可验证时才整格不可验证。`fifoBasis` 文案改为明确「按层 FIFO 后合计」。
- **逐链隔离（T4-F3）**：合并行的 `checkState` 只用于展示与导出，不作为链级归龄门槛；聚合链断链/锚点不一致时，干净桶链仍按自身 FIFO 进入五档，断链聚合余额进入「无法归龄」。实现不得再用「合并行可验证」一刀切 gate 所有链。
- 报表五档 0–30/31–90/91–180/181–365/>365 不变；库存页复用核心但保留 0–30/31–60/61–90/91–180/>180 分档（`STOCK_PAGE_SPEC` §12）；桶键件重不参与年龄计算。

### 4.5 锚点、对账与水位

- **聚合锚点**：每格最后一条聚合流水的 `after` 必须等于 `stock` 行（`source_del_flag=0`），历史导入 `source_row_json.stock_qty/stock_weight` 校验不变。
- **桶锚点（新增）**：每个桶键最后一条桶流水的 `after` 必须等于 `stock_buckets.pieces`（`is_shadow=0`，NULL 安全匹配）；不一致标「桶层末笔余额与当前件数不一致」，并把该格合计标不可验证；`stock_buckets` 中不存在的桶键按 0 比较（实桶删除只允许在切换批，本批不会发生）。
- **写回位置（T4-F1）**：`buildProjection` 先 `mergeChains` 再 `validateAnchors`，锚点失败必须同时标记层链与 `cell.periods`（合并行），不得只写 `chain.periods`；否则报表行仍显示「可验证」。聚合锚点与桶锚点负例都必须落到合并行。
- `missingClosing` 仅当该格既无 `stock` 行也无实桶余额时才标记；只有桶库存的格不得被误标「缺少期末库存」。
- `sourceDiagnostics`（软删/无法判定来源行数）口径不变；桶行按 `master_products.inventory_eligible` 归类，来源无法判定时按现有规则提示，不猜。
- `reportSnapshot.watermarks.journalMaxId` 已含桶流水，前进语义不变；不得用层过滤掉证据。报表内容随桶写入变化（预期），导出令牌/水位校验沿用。

### 4.6 重述视图（`basis=restated`）

- `readDatedEvents` 必须一并读取桶行的层/桶键字段；重述桥接与重述月报的收发量含桶行（按有效业务日期归期）。
- `restatedBalance` 仍为「不可验证（尚无认证 T0/覆盖事件登记）」，不因并入桶而改变结论；不得宣称重述余额可验证。

### 4.7 看板/分析（共享引擎，必须同口径）

- `/dashboard`（`analysis`）与报表**共用** `buildProjection` 与 `derivedRows`（库龄/周转）；若只改报表不改看板，同一页面会出现「图表含桶、月度/热力不含桶」的新不一致。
- 因此 `analysis/movement-query.ts` 与 `reports/analysis-ledger.ts` 的流水聚合必须同批归一（桶行按 §4.1 换算），使看板月度/对比/热力/Top/库龄/周转一致并入实桶；不新增看板提示（已与报表一致），其既有 `verification/reason` 语义不变。
- 若队长决定看板不进本批，则必须把 `analysis` 投影显式限定为聚合层并补可见口径提示，**不得半并入**；该取舍需在派发合同/台账写明。

## 5. 工作台并入实桶（`/`）

- `workbench/movement-query.ts`：历史段与链接段都取层列并按 §3.1 换算；`SUM` 后的包/克即两层合计；`previousWindow` 环比同日口径。今日入库/出库、环比、14 日趋势的数值、单位、四位小数与缺失原因规则不变。
- `dashboardMovements` 的「未知时间/未知来源」判定沿用：桶行缺有效入账时间仍计入 `missingTime`，整块标不可验证；不得把桶行当 0 静默跳过。
- **移除** `workbench-layer-notice` 警告块与对应 E2E 断言；在页面已有的「数据截至 … · 按入账时间」辅助行追加口径文案（`workbenchCopy.basis`）：「含聚合层与件重桶层合计；件重桶按 1 件 = 1 包、件数×具体件重折吨」。不新增警告条、不改变工作台信息密度/首屏结构。
- 最近变动/审计行已由 P3-3b1 带层字段，不改。

## 6. Web 库存页：全部层合并视图（`/stock`）

### 6.1 视图与 URL

- 视图切换沿用页内 `Segmented`（`aria-label="库存层视图"`）：**全部层（默认）/ 聚合层 / 件重桶层**；URL `?layer=all|aggregate|bucket`，**缺省 = all**；`layer=bucket` 保持现有件重桶明细面板；`layer=aggregate` 保留改造前的聚合层单层列表（用于对照/下钻）。
- 不新增路由、侧栏或页面；报表 drilldown 的 `warehouseCodes`/`productCode`/`owner` 继续透传，缺省进入全部层合并视图；切换视图保留筛选、清空分页/排序（与现状一致）。

### 6.2 合并行口径（`layer=all`）

- 键 = 仓库 + 货主 + 商品；行集 = **live 聚合行的仓品 ∪ 实桶仓品**（含「只有桶库存」的仓品，聚合层为 0），商品须 `inventory_eligible=1`；`source=erp-product`/`scope=inventory` 过滤不变。
- 行数量语义：`packages/weightGrams/onHand` 改为**两层合计**（1 件 = 1 包、件×克重折吨），新增 `bucket{pieces,weightGrams}` 与 `total{packages,weightGrams}`（与 onHand 相同值用于显式读）；`layers.aggregate.onHand` 为聚合层原值。聚合层单层视图（`layer=aggregate`）保持 `packages/weightGrams` = 聚合层原义。
- 待发/可发：`pending/available` 改为两层合计；新增 `layers.aggregate.pending/available` 与 `layers.bucket.pending{pieces,weightGrams}/available`；按 §3.2 `pendingByLayer` 拆分；负可发保留负号与主题错误色（计划缺口），不做预占。
- 库龄：合并行返回合计五档 + 不可归龄（按 §4.4 逐层 FIFO 后合计），不再只按聚合层；缺证据显示 `—`。
- 排序：`sortBy=packages|weightGrams` 在 `layer=all` 下按**合计**排序，`layer=aggregate` 按聚合层；`warehouseCode/productCode/productName` 不变；分页 50/100/200、`total` = 合并行数。
- 小计：沿用现有 `subtotal`（聚合层）、`bucketSubtotal`（实桶）与页面「合计」三项，口径不随视图切换改变（始终按当前筛选范围）；影子桶不计。
- **导出（T4-F4）**：`kind=stock` 的 keyset 导出必须基于同一合并关系，逐批与列表同序、同筛选、同合计；`layer=all`（默认）时数量列名必须标「合计」（`库存包数（合计）`/`库存重量（吨，合计）`/`待发（合计）`/`可发（合计）`），`layer=aggregate` 保持改造前列名；导出表头断言必须覆盖两种视图。导出行数上限与失败提示沿用（不截断），不得导出桶 UUID/内部编码。
- 性能：列表仍为 **1 次列表请求**；待发/库龄按当前页批量查询（不逐行请求）；`stock-pending`/`stock-aging-summary` 的「一次请求、无逐行请求」断言保持。

### 6.3 展开行、操作与删除的旧提示

- 展开行（现有 Peek）：先显示「分层明细」块（聚合层 包/吨、件重桶层 件/吨、合计 包/吨），再显示最近变动（现有行为）；分层数据取当前行，不额外请求。
- 行操作：有 live 聚合行 → 保留「调整库存」（抽屉 before/after 用聚合层值）；有实桶 → 次操作「查看件重桶」跳 `?layer=bucket` 并保留筛选（不新增主操作、不与主操作并排）。桶级「调整件数」仍在件重桶视图（管理员），合并行不重复。
- 删除 `bucketCopy.readOnlyHint` 中「报表与工作台仍只含聚合层」；改口径说明：「报表/工作台/本页合计均含实桶；影子桶不计；件重桶按 1 件 = 1 包、件数×具体件重折吨」。
- 件重桶视图的空/错/无桶状态、筛选（批号/等级/具体件重）、排序、调整入口保持不变。

### 6.4 文案与视觉

- 层名必须作为中文文字出现（聚合层/件重桶层/合计），不只靠列位/颜色；库值 `aggregate/bucket` 不出现在界面/导出。
- 列宽、行高与 token 遵循 `VISUAL_SPEC`/`UX_STANDARDS`；全部层父行 44px、展开分层 36px 紧凑档（`VISUAL_SPEC`）；1440/1280 无整页横向溢出（表内横滚允许）。
- 不新增 UI 库/图表库；沿用 antd 6.7 + ProComponents + 现有 `BusinessList`/`Card`/`Segmented` 与 token。

## 7. 按层可用量（统一口径）

- 待发 = 未完成出库单（`open/partially_shipped`）计划 − 有效已发 − 未抵消更正，只算 `source_del_flag=0`；按行 `measure_mode` 归层：`package_tonne` 归聚合层，`piece_weight` 归桶层（计划件数 = `planned_packages`）。
- 可发 = 层内在库 − 层内待发；两层分别计算再合计；允许负值（计划缺口），不做预占、不写 reservation 表、不影响出库确认。
- **T4-F6 取舍（登记）**：`layer=aggregate` 视图只显示聚合层，其待发/可发**只计 `package_tonne` 行**，不再把件重行计划量压到聚合库存上；因此与改造前「所有行都算进待发」不再逐字段一致，这是本批有意的口径修正。混合层真实待发/可发看 `layer=all`（聚合+桶分开再合计）；页面与导出均保留分层值，不把两层混成一列。
- 出库确认仍以服务端锁定复核为唯一权威（`P3_3B2A` 口径：按桶候选 + `FOR UPDATE` 复核，聚合层现有校验不变）；页面可发只是提示，不得被当作预占或扣减依据。
- 负库存告警、零库存开关、停用货主/商品资格规则不变。

## 8. 提示移除与替代文案

| 位置 | 现在 | 本批后 |
|---|---|---|
| 报表页（`report-shell.tsx`，`data-testid="report-layer-notice"`） | 警告「报表余额仅含聚合层…P3-3b2 并入桶后统一」 | **删除警告**；页面「统计方式/口径」说明改为「余额/收发/周转/库龄 = 聚合层 + 实桶（1 件 = 1 包；件数×具体件重折吨），按层重放后合计；影子桶不计」 |
| 工作台（`page.tsx`，`data-testid="workbench-layer-notice"`） | 提示「今日入库/出库与 14 日趋势仅含聚合层…」 | **删除提示块**；`workbenchCopy.basis` 追加「含聚合层与件重桶层合计」 |
| 库存页桶面板（`bucket-copy.readOnlyHint`） | 「报表与工作台仍只含聚合层」 | 改为「报表/工作台/本页合计已含实桶；影子桶不计」 |
| 明细表/导出 | 无层列 | 新增「库存层」列（聚合层/件重桶层） |

- 文案集中在 `packages/contracts`（copy 表 / 映射），页面不散落硬编码；只显示业务中文，不出现 `aggregate/bucket`、UUID、内部 ID；L0 文案扫描零违规（如需新词须进 allowlist 并注明业务原因）。
- 趋势图/图表说明沿用现有 ECharts 封装；不因并入桶新增无数据依据的趋势/预测。

## 9. 旧库回退与兼容

- 未应用 045（无 `inventory_layer`/`pieces_*`）或未应用 044（无 `stock_buckets`）的演练/回归库：报表、工作台、库存页、截止库存、040 快照必须**只按聚合层**工作且 SQL 不引用缺失列；结果与改造前一致，不 500、不空表。
- 043/044/045/046/047 既有迁移测试与「固定次数回退」测试全部保持通过；不新增迁移、不修改迁移文件。
- 端侧旧 `/stock`（PDA/小程序）已是两层合计（`outbound/read-models.ts`，P3-3b1），本批不改该实现，数值不变。

## 10. 迁移与编号

- **本批无迁移**：不新增/不修改 `apps/api/migrations/*`、不改 `migrate.ts`、不应用任何库；下一个迁移号仍为 **048（P2-6）**。
- 不新增数据表/列/索引；如实现中发现必须加索引才能满足现有性能门槛，先停下报告（不得自行扩迁移）。

## 11. 涉及文件（实现清单）

| 层 | 文件 |
|---|---|
| 契约 | `packages/contracts/src/reports.ts`（明细行新字段）、`report-fields.ts`（库存层/批次/等级/件重列与默认可见）、`web-list.ts`（`bucket/total/layers` 与分层待发可发）、`report-metadata.ts`/`report-view.ts`（口径文案）、`workbench.ts`+`workbench-copy.ts`、`stock-buckets.ts`/`stock-aging.ts`（复用）、`messages.ts`/copy 表（层中文映射） |
| 读模型 | 新增 `apps/api/src/features/stock/balance.ts`（`journalLayerSums`/`cellBalances`/`bucketBalances`/`pendingByLayer`/`available`），`db/schema-support.ts` 复用 |
| 报表 API | `features/reports/{sql,normalize,types,periods,accumulate,projection,analysis-ledger,anchors,diagnostics,copy,read,interaction-model,detail-page,restated-events,restated-months,bridge,derived-rows,derived-balances,turnover-basis,turnover-movements,fifo,fifo-buckets,counts,display-totals}.ts` 按 §4 调整 |
| 工作台/分析 | `features/workbench/{movement-query,movements,read}.ts`、`features/analysis/{movement-query,read}.ts`（同口径，见 §4.7） |
| 库存 API | `features/stock/{as-of,aging,aging-projection,buckets,pending,pending-query,balance}.ts`、`features/web-lists/stock.ts`、`features/web-exports/{read,keyset,keyset-sql,pending-stock}.ts`、`features/accounting-periods/snapshot.ts` |
| Web | `features/stock/{workspace,list-columns,list-subtotal,table-summary,page-totals,available-stock,adjustment-drawer,use-adjust-stock,peek-content,bucket-copy,bucket-panel}.tsx`、`features/reports/{report-shell,columns}.tsx`、`features/workbench/page.tsx`、`business-copy`/`workbench-copy`/`report copy` 引用 |
| 测试 | `apps/api/tests/`：报表 A+B（monthly/details/turnover/aging/anchors/restated/export）、workbench、库存列表/库龄/待发、旧库回退、只读零写入；fixtures/seed 支持桶；`tests/e2e/`：库存三层视图、报表并入、工作台；`tests/e2e/impact-map.json` 映射新 spec |
| 文档 | 本规格、`P3_3B_SPEC`、`REPORT_SPEC`、`WORKBENCH_SPEC`、`STOCK_PAGE_SPEC`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`docs/README`；收口批补 `./archive/acceptance/P3_3B2B2_ACCEPTANCE.md`、`PRODUCT_MASTER`、`.dsh` |

## 12. 测试与验收（t2/t3/t4/t5）

- **夹具**：同仓品构造聚合层 A（包/吨）+ 实桶 B（多桶键，含 NULL 批次/未分级、不同克重、影子桶 C）+ 混合单据（同单含包/吨行与件重行）；另一仓品只有桶库存；再一组只有聚合层（回归基线）。
- **报表**：月度合计 = A+B、逐层收发存各自成立、差额 0；明细含桶行与库存层列、桶行数量=件数/折吨、before/after 为桶键值；单数不因多桶行重复；周转 O/M 含桶、缺链时不可验证；库龄五档 = 各链之和、无法归龄守恒、影子不计；锚点（聚合 vs `stock`、桶 vs `stock_buckets`）双向负例；重述桥接含桶且重述余额仍不可验证；导出表头/列/合计与屏幕一致。
- **工作台**：今日/环比/14 日趋势含桶；桶行缺时间仍整块不可验证；一次共享请求不变。
- **库存页**：`layer=all` 行集含桶-only 仓品、`packages/weightGrams` = 合计、分层待发/可发正确、排序/分页/导出同序、小计三项不变、展开分层明细；`layer=aggregate` 与改造前列表逐字段一致；`layer=bucket` 面板不回归；调整入口只对聚合行出现；空/错/无桶状态保持。
- **旧库/回退**：未应用 045/044 时各读路径聚合层结果不变、无 SQL 错误；043/044/045/046/047 迁移与回退测试通过。
- **只读**：每次读接口前后 `stock`/`stock_buckets`/`stock_journal`/`operation_log` 指纹不变；`EXPLAIN`/请求数满足现有性能门槛（报表 2000/批、库龄批量、库存 1 列表请求）。
- **E2E**：新增库存三层视图 spec + 报表并入 spec；更新 `report-derived`、`workbench` 的「仅聚合层」断言（改为断言提示不存在/口径文案）、`stock-buckets`（合并视图与筛选保留）、`stock-aging-summary`/`stock-pending`/`sidebar-table-layout`（列/行数/宽度）；新 spec 必须登记 `tests/e2e/impact-map.json`。1440/1280 截图存 `.local/evidence/`（不进 Git）。
- **分层执行**：t2 API/读模型 + 单测；t3 Web + 受影响 E2E；t4 独立验证/评审（必须覆盖 A+B、影子、旧库回退、只读零写入、明细基线）；t5 收口 L3（完整 test + 主/目录 E2E 分别记录）、验收记录、台账/计划/`.dsh`。不得用 t1 的文档检查代替 L2/L3。
- **边界声明**：代码完成 ≠ 构建通过 ≠ 浏览器验证；不得写成「件重库存全部可用」——切换工具、入库件重撤销/更正、盲盘/发现行/导出、P3-1/P5-1 仍未完成。

## 13. 风险与取舍

1. **为什么逐层重放而不是把两层拼一条链**：桶行聚合前后值恒 0、桶键各不相同；拼链会产生假断点、假 0 期初和错误 FIFO。逐链重放让「收发存按层核对、再合计」自然成立（`MULTI_OWNER_SPEC` §13.2/§13.4），也让影子桶天然不进入。
2. **为什么桶链期初是 0、聚合链不是**：桶表由 044 新建、无 T0/历史导入，首笔 before 必为 0；聚合层有历史导入与 T0 缺口，沿用「无证据即空值」的保守口径。改聚合口径会破坏既有报表基线与验收证据，不在本批。
3. **为什么明细加层列而不是把两层合并成一行**：明细一行 = 一笔流水，桶行与聚合行是不同业务事实；层列 + 桶键列让「包/吨、件/吨」各自可核对，避免混列（`UX_STANDARDS` §2.9）。
4. **为什么周转/库龄只给合计**：按层次数/分层视图属 P3-2/P5-1；本批先保证合计不丢桶、不重算、不宣称分层指标。
5. **为什么库存页保留三个视图**：`WEB_UX_SPEC` §14.1/`VISUAL_SPEC` 已定「全部层/聚合层/件重桶层」；全部层用于日常，聚合层用于与旧口径对照，件重桶层用于逐桶查看与管理员调件数；不新增路由/侧栏。
6. **性能**：桶流水按「每次确认×每个不同克重」一行，规模远小于件数；报表仍按 2000/批、库存页 1 次列表 + 当前页批量待发/库龄；若 `EXPLAIN` 显示退化，优先用 045 既有索引（`journal_effective_layer`/`journal_bucket_key`/`bucket` 主键）而不是新增迁移。
7. **看板取舍**：看板与报表共用投影/派生引擎，若不同批归一会产生同页两种口径；本批按 §4.7 同批归一。若队长决定看板不进本批，必须显式限定 + 可见提示，不得半并入。

## 14. 交接

- t2：实现 §3–§5、§9 与读数相关契约/单测（不含 Web）；先做 `StockBalance` 与报表归一，再改工作台/库存列表；不得改写入路径与迁移。
- t3：Web 库存页三层视图、明细层列、提示替换、工作台文案；补 1440/1280 截图与受影响 E2E；不得新增路由/侧栏或 UI 库。
- t4：独立验证/评审（重点 A+B、影子、旧库回退、只读零写入、基线字段、请求数/性能门槛）。
- t5：收口 L3、`./archive/acceptance/P3_3B2B2_ACCEPTANCE.md`、`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`.dsh`；**未合并 master 前不得写「已合并」；合并需用户明确批准**。

## 15. t4 评审修复（2026-12-04，F1–F6）

t4 独立评审 `needs_revision`（@`52d32e9`）后按 findings 修复；新提交交 t7 复核。范围仍为只读报表口径与展示，不改写入/盘点/切换/迁移。

| # | 修复或登记 | 落点 |
|---|---|---|
| T4-F1（high） | **锚点写回合并行**：`buildProjection` 先 `mergeChains` 再 `validateAnchors`，锚点失败改为同时标记层链与 `cell.periods`（`markChainInterval`），聚合锚点/桶锚点负例都使合并月度行「不可验证」，正例保持「可验证」 | `reports/anchors.ts`、`reports/projection.ts`；`report-buckets.test.ts` 两条负例 + A+B 正例 |
| T4-F2（high） | **历史导入库龄**：`cellBalanceSource` 合并查询返回 `sourceRow`（聚合分支 `stock.source_row_json`、桶分支 NULL），`stockItems` 传入 `AgingCell.sourceRow`；历史导入行恢复按层归龄（示例：2 包/0.6 吨历史入库在库存页落 31–60 档，不再全部无法归龄） | `stock/balance.ts`、`web-lists/stock.ts`、`stock/aging.ts`；`report-buckets.test.ts` 历史入库用例 |
| T4-F3（medium） | **库龄逐链隔离**：链级归龄不再以合并行 `checkState` 一刀切 gate；聚合链断链只把聚合余额计入「无法归龄」，干净桶链仍进五档 | `reports/derived-rows.ts`；断链聚合 + 干净桶链用例（桶 611,000 进 31–90、不可归龄 6,000,000） |
| T4-F4（medium） | **导出表头**：`layer=all` 库存导出数量列名标「合计」（`stockListFields('all')`），`layer=aggregate` 保持原列名；job 列标签与 writer 使用同一字段源；补两种视图表头断言 | `packages/contracts/src/list-display.ts`、`web-exports/{generate,job}.ts`；`web-exports.test.ts` |
| T4-F5（low） | **StockBalance 收敛/延期**：本批已把层换算收敛到 `layerDelta`/`journalLayerSums`（as-of/040、工作台复用）并删除未使用 `cellSubtotal`；`cellBalances(db, filter, at)`、独立 `available(layer)` 与看板 CTE/旧 `/stock` 的跨路径统一查询**显式延期 P3-2**，不在本批宣称已实现 | `stock/balance.ts`、本文件 §3.2；台账 P3B2B2-17 |
| T4-F6（low） | **aggregate 待发/可发口径登记**：聚合层视图只计 `package_tonne` 行（与聚合库存同层），不再把件重计划量压到聚合层；与改造前不完全逐字段一致属有意修正，全部层视图看合计与分层值 | 本文件 §7、`STOCK_PAGE_SPEC`；`report-buckets.test.ts` 断言 aggregate pending=2/600000 |

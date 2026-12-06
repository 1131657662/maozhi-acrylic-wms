# P3-2 完整 StockBalance 双层读模型 + 删除 `stock` 兼容视图：本批理解 + 051 设计

> 批次：P3-2（`MULTI_OWNER_SPEC` §15.3 P3 第 2 批），分支 `codex/p3-2-stock-balance`，起点 `master@037a3ddd`（`merge: P3-1 closeout`）。
> **迁移判断：本批需要 051**（删除 P3-1 的 `stock` 读兼容视图；不改表结构、不搬数据）。**t1 只交规格与设计**：不创建 `051_*.sql`、不改 `migrate.ts`、不改业务代码/测试/夹具/Web、不应用预览或样本库、不合并 master；051 与读模型归 t2 实现并在克隆库演练。
> 口径以本文件 + `MULTI_OWNER_SPEC` §5.5/§5.6/§5.8/§13.1/§15.3 + `DECISION_LOG` P31-6/P31-15/P3B2B2-2/P3B2B2-17/P3B0-14 + P32-1…15 为准。桶层 044–049 结构、`stock_journal` 契约、账本/盘点/切换写入语义**不回改**。
> 状态（2026-12-05）：P3-2 已完成并合并 master **`1704078a`**（代码/L3 `32bc152a`）；051 已应用预览、`stock` 视图删除；验收见 [P3_2_ACCEPTANCE.md](./archive/acceptance/P3_2_ACCEPTANCE.md)。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 只读核对 | ① 当前 `master` = `037a3ddd`，分支自该提交创建；工作区另有与本批无关的未提交 docs 改动（设备/现场口径），原样保留、**不纳入本批提交**；② `apps/api/migrations` 最新为 `050_stock_aggregate_key`，**下一号 051**；③ `IMPLEMENTATION_PLAN` P3-2 行仍「未开工」，前置 P3-1 已按 FL-11 例外合并 master `1041addc`、收尾 `037a3ddd`，050 已应用预览；④ 与本批直接相关的生效决定：P31-6（视图由 P3-2 接管读后删除、P5 前必须移除）、P31-15（`stock` 视图 = aggregate UNION legacy，TEMPTABLE）、P3B2B2-2/10/17（只读 StockBalance 已落地 `layerDelta`/`journalLayerSums`/`cellBalanceSource`/`bucketKeyBalances`/`pendingByLayer`；`cellBalances`、独立 `available`、看板 CTE/旧 `/stock` 跨路径统一 **显式延期 P3-2**）、P3B0-14（桶行聚合 delta=0、总量=聚合+实桶）、D2（聚合层不区分批次/等级）；⑤ 规格：`MULTI_OWNER_SPEC` §5.5/§5.6/§5.8、`P3_3B_SPEC` §4.4、`STOCK_PAGE_SPEC`、`REPORT_SPEC`。 |
| 范围 | ① **051 迁移**：删除 `stock` 兼容视图（`DROP VIEW stock`），保留 `stock_aggregate` 与 `stock_legacy` 物理表；up/down 守卫、down 精确重建视图、迁移链与新测试；② **读路径切换**：所有运行时读由 `stock` 视图切到 `stock_aggregate`（新库）或 `stock` 基表（未应用 050 的旧库），用统一表名解析 helper，禁止再新增 `FROM stock`；③ **完整只读 `StockBalance`**：补齐 `getAggregate`/`getBuckets`/`bucketBalances`/`cellBalances(db,filter,at)`/`totalPackages`/`totalTonnes`/独立 `available`，并让 `pendingByLayer` 带 owner 维度；④ **接消费方**：库存页/导出、报表锚点与分析 CTE、盘点快照/差异/守卫、旧 `/stock` 出库可用量与出库选桶候选、主数据停用守卫、单据证据、负库存告警、粗位置、备份基线；⑤ **`stock_legacy` 只读归档**：退出日常读、不并入 aggregate、不删、不建触发器、备份/恢复仍包含；⑥ 测试/夹具/验收 SQL/迁移链同步。 |
| 涉及文件（设计） | 迁移：`apps/api/migrations/051_stock_view_drop.{up,down}.sql`、`apps/api/src/db/{migrate,stock-view-migration}.ts`；读模型：`features/stock/{balance,buckets,pending,pending-query,as-of,source-repository,rough-location/service}.ts`、`features/web-lists/stock.ts`、`features/web-exports/{pending-stock,read}.ts`；消费方：`features/stocktake/{create,preview,owner-guard,discovery-validation}.ts`、`features/cycle-count/{create,preview}.ts`、`features/reports/anchors.ts`、`features/analysis/movement-query.ts`、`features/accounting-periods/snapshot.ts`、`features/outbound/read-models.ts`、`features/shipments/bucket-options.ts`、`features/master-data/{references,owners}.ts`、`features/document-lifecycle/{document,proof,inbound-proof}.ts`、`features/notifications/source-alerts.ts`、`features/maintenance/baseline.ts`；结构探测/夹具：`db/schema-support.ts`、`db/{seed-test,seed-history}.ts`、`scripts/stock-fixture.ts`、`scripts/e2e-source-fixtures.ts`；测试：新 `stock-view-drop-migration.test.ts`、`stock-balance.test.ts`，改 050 迁移测试、down 链、约 175 处测试读 SQL、38 处 E2E 读 SQL、13 个 `scripts/sql/verify-*.sql`；文档：本文件、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`docs/README`。 |
| 必须守住的不变量 | ① **库存零变化**：051 只删视图；`stock_aggregate`（样本 126 行/4637 包/1393.1562 吨）、`stock_legacy`（1 行 P001，软删 0/0）、`stock_journal`（846）、`stock_buckets`（0）、单据/操作/审计行数与内容不变。② **日常读不再含 legacy**：历史归档行不进入库存页/报表/盘点/可用量/备份 inventory 指纹；`stock_legacy` 只作只读归档。③ **一层只算一次**：合计 = 聚合 + Σ实桶（1 件 = 1 包；吨 = 件数×整数克÷1e6，DECIMAL(12,4)）；影子桶不计；桶行聚合 delta 恒 0。④ **读结果不回归**：对 `source_del_flag=0` 的库存与桶余额，P3-2 前后库存页/报表/盘点/截止库存/旧 `/stock` 的字段、金额、排序、合计逐项不变；移除视图只是换数据源。⑤ **旧库可运行**：未应用 050 的 `through` 库继续读 `stock` 基表；未应用 044/045 时桶/层片段不拼、不 500。⑥ **视图不可回潮**：运行时、测试、验收 SQL 不得再依赖 `stock` 视图；051 后 `stock` 名称不再存在。⑦ **无第二事实来源、无预占**：不建触发器、不复制库存、不建 reservation 表；`available` 只读提示。⑧ **迁移可逆**：051 down 精确重建 050 视图，050 down 仍可继续；down 链顺序不变。 |
| 明确不做 | 不改 044–049/`stock_journal`/`stock_buckets` 结构或语义；不把写服务（`applyInbound/applyOutbound/applyAdjust/applyStocktake/reverse`）搬进 `StockBalance`（写路径仍留各模块）；不做库存预占/锁定；不做分层周转/分层列、报表按货主/层完整重构（P5-1）；不做库存页新增路由/侧栏/新列/分层筛选（P5-1）；不改 Web/端侧页面与契约字段；不迁历史单据/期初；不做 P2-6/P5-1；不应用 `maozhi_dev_sample`/生产；不合并 master。 |
| 验证 | L0 `check:preflight`；051 up/down/再 up 克隆演练（视图存在性、定义/列、逐行指纹、旧库回退）；`StockBalance` 定向单测（聚合/桶/合计/可用量/owner 待发/旧库退化/只读）；读路径回归（库存页、报表、盘点、出库可用量、主数据守卫、单据证据、备份）；受影响 E2E；L2 `npm run build` + 定向测试；L3 由 t5 收口（完整 `npm run test`/`npm run test:e2e` 各一次，主/目录分别记录）。 |
| 预计提交 | t1 文档 1 笔（本文件+台账+计划+README）；t2 读模型/表名解析 1 笔 + 051/守卫/测试 1 笔 + 消费方/夹具/验收 SQL 1–2 笔；t3 独立验证；t4 评审；t5 收口。分支自 `037a3ddd`，不回补、不合并。 |

### 1.1 迁移前结构事实（050 后、051 前，t1 只读核对）

| 项 | 现状 |
|---|---|
| `stock` | **VIEW**，`stock_aggregate UNION ALL stock_legacy`（TEMPTABLE；列 = aggregate 12 列）；对 `source_del_flag=0` 的行与普通 `SELECT` 可见；`IS_UPDATABLE=NO` |
| `stock_aggregate` | BASE TABLE；主键 `(warehouse_code,owner_code,product_id,source_del_flag)`；`product_code` 保留并带等价唯一键 `stock_aggregate_code_uq`；`product_id NOT NULL` |
| `stock_legacy` | BASE TABLE；050 前 `stock` 的 11 个原列 + `product_id NULL` + `legacy_reason`/`migrated_at`；只收软删 0/0 且商品无法解析行（预览 1 行 P001） |
| 桶/流水 | `stock_buckets`（044/045/047）、`stock_journal`（045 层/桶键列）均不属于本批结构变更；影子桶 `is_shadow=1` 不参与任何读 |
| 预览指纹（P3-1 收尾） | `stock` 视图 127 行 = aggregate 126 + legacy 1；4637 包/1393.1562 吨；journal 846；bucket 0；050 applied；dev/sample 仍 049 |

### 1.2 现有 `balance.ts` 能力与缺口（P3-3b2b-2 遗留）

| 能力 | 现状 | P3-2 目标 |
|---|---|---|
| 层换算 | `layerDelta`/`journalLayerSums` 已统一聚合/桶 delta 与折吨 | 保留；补 alias 字段名变体供 `analysis` 复用，禁止第二套 CASE |
| 当前合并列表 | `cellBalanceSource` 已按仓库×货主×商品返回 aggregate/bucket/total，供分页/导出 | 保留；改为读 `stock_aggregate`（解析表名）并补非分页 `cellBalances` |
| 桶键余额 | `bucketKeyBalances` 已按完整桶键返回件/克 | 扩展为通用 `bucketBalances(db, filter)` |
| 待发/可发 | `pendingByLayer` 仅按「仓库+商品」聚合；库存页按货主多行会共用同一待发 | 补 owner 维度（`o.owner_code`），键改为仓库+货主+商品；可发按行计算 |
| 独立 `available` | 缺（P3B2B2-17 F5 延期） | 新增只读 `available(db, key, layer, bucketKey?)` |
| `cellBalances(at)` | 缺（P3B2B2-17 F5 延期） | 新增「当前/按业务日期」统一单元读模型 |
| 旧 `/stock`/看板 CTE | 各自拼两层 SQL（P3B2B2-17 F5 延期） | 改由 `StockBalance` 提供，删除重复 CASE |
| 视图依赖 | 19 个运行时文件、28 处 `FROM stock`/`SHOW COLUMNS FROM stock` | 全部切到解析表名；051 后无运行时读视图 |

## 2. 051 迁移设计

### 2.1 迁移判断与命名

- 编号 **051**（050 之后首号，不复用不跳号）；文件 `apps/api/migrations/051_stock_view_drop.up.sql` / `.down.sql`；
- `migrate.ts` 注册 `{ id: '051_stock_view_drop', guardedTables: [] }`；up 前置 `preflightStockViewDrop`，down 守卫 `guardStockViewDown`（`apps/api/src/db/stock-view-migration.ts`）；
- **只删视图，不改表、不迁数据**；`stock_aggregate`/`stock_legacy`/`stock_journal`/`stock_buckets` 均不触碰。

### 2.2 up

```sql
-- 051 (P3-2) 删除 P3-1 的 stock 读兼容视图；aggregate/legacy 物理表保持不动。
SET SESSION lock_wait_timeout=5;
DROP VIEW stock;
```

要求：

- 不用 `IF EXISTS`：视图不存在（未完成 050、已被手工删除或 051 中断）必须显式失败，由 `migrate.ts` 的「已变更或中断，须检查后恢复」拦下；
- 051 **必须在读路径切换提交之后**才允许创建/应用：先让产品代码不再 `FROM stock`，再删视图，避免部署半套（代码仍读视图而视图已删）；
- 视图删除只影响 `information_schema.TABLES` 与备份对象清单；`stock_aggregate`/`stock_legacy` 行数、包、吨、来源、粗位置不变。

### 2.3 up 前置守卫（`preflightStockViewDrop`）

| 守卫 | 失败条件 |
|---|---|
| `stock` 必须是 VIEW（不是 BASE TABLE/不存在） | `051 前置失败：stock 不是 P3-1 兼容视图（未迁移或已被删除）` |
| `stock_aggregate` 必须是 BASE TABLE，`product_id` 为 NOT NULL，主键含 `product_id` | `051 前置失败：stock_aggregate 结构不完整` |
| `stock_legacy` 必须是 BASE TABLE，且含 `legacy_reason`/`migrated_at` | `051 前置失败：stock_legacy 缺失或结构不完整` |
| `stock` 视图定义必须同时包含 `stock_aggregate`、`stock_legacy`，且为 UNION | `051 前置失败：stock 视图已被改写（不是 aggregate UNION legacy）` |
| `stock` 视图列与 `stock_aggregate` 列名/类型一致（tinyint(1) 归一 tinyint） | `051 前置失败：stock 视图列与基表不一致` |
| `stock_legacy` 行必须全部 `source_del_flag=1 AND packages=0 AND weight_tonnes=0` | `051 前置失败：stock_legacy 含非归档行` |
| `stock_aggregate` 的 `product_id` 全部非空且 `code↔id` 可解析 | `051 前置失败：聚合库存商品身份无法解析` |

### 2.4 down（精确重建 050 视图）

```sql
CREATE ALGORITHM=UNDEFINED SQL SECURITY INVOKER VIEW stock AS
  SELECT warehouse_code, owner_code, product_code, product_id, packages, weight_tonnes,
         source_id, source_del_flag, source_row_json,
         rough_area, packaging_trait, rough_location_updated_at
  FROM stock_aggregate
  UNION ALL
  SELECT warehouse_code, owner_code, product_code, product_id,
         packages, weight_tonnes, source_id, source_del_flag, source_row_json,
         rough_area, packaging_trait, rough_location_updated_at
  FROM stock_legacy;
```

- `guardStockViewDown` 先行：`stock` 名称必须不存在（视图或表都拒绝）；`stock_aggregate` 为 BASE TABLE 且 `product_id` 非空/可解析；`stock_legacy` 存在且仍全部软删 0/0；否则拒绝且保持原结构；
- 重建后必须与 050 的 `SHOW CREATE VIEW` 逐列一致（列名、顺序、类型；`SQL SECURITY INVOKER`、`ALGORITHM=UNDEFINED`）；
- down 顺序：**051 down（重建视图）→ 050 down（`guardAggregateKeyDown` 校验视图后 DROP VIEW、还原表名/键/列、把 legacy 行插回 `stock`）**。不得跳过 051 直接回退 050；`migrate.ts` 逆序已保证。

### 2.5 迁移链与数据验证

- 新增 `apps/api/tests/stock-view-drop-migration.test.ts`：从 049 建库播种 → up 到 050（视图存在）→ up 到 051（视图消失、aggregate/legacy 行与指纹不变）→ down 到 050（视图重建、定义/列/行数一致）→ down 到 049（050 还原）→ 再 up 到 051；
- 拒绝演练：`stock` 不存在/是基础表、视图被改写成只查 aggregate、legacy 含非 0/0 行、`product_id` 为空或身份不一致、down 前 `stock` 名称已存在；
- 050 专属测试（`stock-aggregate-migration.test.ts`）用 `migrateUp(db, '050_stock_aggregate_key')` 或 `createTestDatabase('049…')` 隔离 050 行为；全量 `migrateUp` 的断言改为「051 后 `stock` 不存在」；全量 down 链各加一次 `migrateDown(db); // 051 stock 视图`（仅从最新 schema 开始的序列；`through<051` 建库/仅 `rewindTo` 文件不涉及）；
- `schema_migrations` 最新号/计数、备份断言（`maintenance-backup.test.ts` 的 `VIEW stock`）、恢复核验、`stock_aggregate` 指纹断言同步；
- 预览/样本/生产：t1 不应用；t2 只在新鲜克隆演练；应用预览按 P3-1 先例另立批准（备份+指纹+用户确认），不得默认执行。

## 3. 完整只读 `StockBalance`

### 3.1 层口径（不回改）

- **聚合层**：`stock_aggregate` 中 `source_del_flag=0` 的当前余额；流水 `inventory_layer='aggregate'`，数量在 `packages_delta/tonnes_delta` 与 `packages_before/after/tonnes_before/after`，桶键列与 `pieces_*` 全 NULL；
- **件重桶层**：`stock_buckets` 中 `is_shadow=0` 的实桶（`pieces>0` 计入合计/可用量，`pieces=0` 的空桶保留行但不计）；流水 `inventory_layer='bucket'`，数量只在 `pieces_delta/piece_weight_grams/pieces_before/after`，聚合 delta 与聚合前后值恒 0；
- **合计**：包数 = 聚合包数 + Σ实桶件数（1 件 = 1 包）；吨数 = 聚合吨 + Σ(件数×具体件重克)÷1e6，按 `DECIMAL(12,4)` 汇总、显示 4 位小数；**合计永远由分层数相加，禁止先混再反算**；影子桶不计；
- **`stock_legacy` 不参与**：任何日常读、合计、可用量、库龄、报表、盘点、导出都不读 `stock_legacy`；只在迁移/恢复/审计归档中使用。

### 3.2 表名解析 helper

`apps/api/src/db/schema-support.ts` 增加（或等价模块）：

```ts
export async function stockAggregateReady(db: Database): Promise<boolean>;
export async function stockReadTable(db: Database): Promise<'stock_aggregate' | 'stock'>;
```

- 以 `information_schema.TABLES` 判断 `stock_aggregate` 是否为 BASE TABLE；存在返回 `'stock_aggregate'`，否则返回 `'stock'`（未应用 050 的旧库）；
- 正结果按 `readCacheClock` 缓存，负结果每次复查（同一测试库可能在会话内迁移）；
- **只返回两个白名单字面量**，调用方不得把外部输入拼进表名；
- 运行时读一律使用 helper；允许保留 `FROM stock` 的例外只有：迁移 001–051 历史 SQL、050/049/032 迁移守卫（运行在 050 前状态）、`through<050` 的测试/schema 分支、`stock_legacy` 自身。

### 3.3 只读 API（`features/stock/balance.ts`）

| API | 语义 | 主要消费者 |
|---|---|---|
| `getAggregate(db, key)` | 单单元聚合余额：`{ packages, weightGrams, sourceRow, exists }`；`source_del_flag=0`，按 `warehouse+owner+product_id`（无 id 时按 `product_code`）定位；空行为 0/false | 单据证据、调整货主候选、盘点差异、单点核对 |
| `aggregateRows(db, filter)` | 批量聚合行：仓/货主/商品/商品列表/软删过滤，返回原始行（含 `ownerCode`、`productCode`、`packages`、`tonnes`、`sourceRow`）；不按 owner 合并 | 报表锚点（保持 P5-1 前的仓+品单元格口径）、停用守卫、负库存告警、盘点快照、粗位置 |
| `getBuckets(db, key, opts?)` | 按仓+货主+商品（可选 `batchId`/`grade`/`pieceWeightGrams`）返回实桶 `{ batchId, grade, pieceWeightGrams, pieces, weightGrams }`；`is_shadow=0`；`opts.includeEmpty` 默认 false；完整键 `<=>` NULL 安全 | 出库选桶候选、桶级盘点、库存页桶层、`available` |
| `bucketBalances(db, filter)` | 批量桶行（仓/货主/商品列表/批次/等级/件重），返回完整桶键与件/克；按 `is_shadow=0`；用于盘点快照/差异、库龄逐层核对 | 盘点、库龄、库存页 |
| `cellBalances(db, filter, at?)` | 统一单元读模型：每「仓库×货主×商品」返回 `aggregate{packages,weightGrams}`、`bucket{pieces,weightGrams}`、`total{packages,weightGrams}`；`at` 缺省=当前（`stock_aggregate`+`stock_buckets`）；`at.businessDate`=按 `stock_journal.effective_date<=?` 逐层汇总；支持 `productCodes`/`warehouseCodes`/`ownerCodes`/`source`、`includeZero`（按商品主数据补零行，供盘点快照） | 库存页/导出、截止库存、盘点快照、报表锚点、旧 `/stock` |
| `totalPackages(cell)` / `totalTonnes(cell)` | 由分层值相加；禁止接收已混合的合计再反算 | 所有消费方 |
| `available(db, key, layer, bucketKey?)` | 层内可发 = 层内在库 − 层内待发；`layer='aggregate'` 返回包/克，`layer='bucket'` 返回件/克；给 `bucketKey` 时只看该桶；**只读提示、不预占、允许负数**；确认仍以实时加锁复核为唯一权威 | 库存页、出库计划提示（后续）、PDA 查询 |
| `pendingByLayer(db, keys)` | 待发按出库行 `measure_mode` 拆层；**键 = 仓库+货主+商品**（`pendingStockSql` 增 `o.owner_code` 分组）；只统计 `open/partially_shipped`、减有效已发/更正；返回 `aggregate{packages,weightGrams}`/`bucket{pieces,weightGrams}` | 库存页、导出、`available` |
| `layerDelta(alias, layered)` / `journalLayerSums(layered, alias?)` | 既有唯一换算片段；P3-2 补 `layerDeltaColumns({layerCol,piecesCol,gramsCol,packagesCol,tonnesCol})` 供 `analysis` 的已别名结果复用 | 截止库存、040 快照、工作台、看板 |
| `cellBalanceSource(...)` | 分页/keyset 数据源，保留；SQL 表名由 helper 解析 | 库存页、导出 |

- **写服务不搬**：`applyInbound/applyOutbound/applyAdjust/applyStocktake/reverse` 仍在各写入模块（P3-1 已把基表/键写完）；`StockBalance` 本批保持只读，避免把 8 条写入事务与错误码搬动造成回归。`MULTI_OWNER_SPEC` §5.8 的写方法保留为**服务边界目标**，P3-2 只交付读侧；台账 P32-4 写明，文档不得宣称写服务已统一。
- **旧库退化**：`stockJournalLayersReady=false` 时流水只读聚合列；`stockBucketsReady=false` 时不拼桶 SQL、`getBuckets` 返回空、`cellBalances` 的 bucket 为 0；不得引用不存在的列导致 500。
- **只读**：本模块不导出 `INSERT/UPDATE/DELETE`；`FOR UPDATE` 锁定读只在写入事务模块内。

### 3.4 关闭 P3B2B2-17 F5 延期项

| 延期项 | P3-2 处理 |
|---|---|
| `cellBalances(db, filter, at)` | 新增；当前/业务日期两种来源同形状 |
| 独立 `available(layer)` | 新增；按仓库+货主+商品（桶可加完整键）计算，只读 |
| 看板 CTE 重复层 CASE | `analysis/movement-query.ts` 改用 `layerDeltaColumns`，删除第二套 CASE；数值不变 |
| 旧 `/stock` 跨路径 | `outbound/read-models.stockRows` 改用 `cellBalances` 合计（仓库+商品，保持旧契约无 owner） |
| `stock` 视图 | 051 删除；读路径全部切到 helper |

## 4. 读路径接入（消费方矩阵）

| 消费方 | 现状/文件 | P3-2 目标 | 不变量/测试 |
|---|---|---|---|
| 库存页/列表/小计/导出 | `web-lists/stock.ts`、`web-exports/{read,pending-stock}.ts` 读视图 + 桶小计 | 表名解析；`cellBalanceSource`/`cellBalances`/`bucketBalances`；`pendingByLayer` owner 维度；三种视图（all/aggregate/bucket）与列不变 | 单 owner 结果逐字段不变；两 owner 同仓同品时待发只落到对应 owner；分页/排序/合计/导出表头不变；E2E 库存页 |
| 报表锚点 | `reports/anchors.ts` 读视图 | 改 `aggregateRows`（保持 P5-1 前仓+品单元口径）+ `bucketBalances`；锚点写回/负例不变 | 报表基线逐字段不变；桶锚点不变 |
| 报表/看板分析 CTE | `analysis/movement-query.ts` 第二套 CASE | `layerDeltaColumns`；数值不变 | 看板/报表合计与 P3-3b2b-2 一致 |
| 截止库存/040 快照 | `stock/as-of.ts`、`accounting-periods/snapshot.ts` 用 `journalLayerSums` | 余额行可由 `cellBalances(at)` 提供（筛选/命名/待确认不变）；040 保持 | as-of 行/合计/日期语义不变；040 快照指纹不变 |
| 盘点快照/差异/守卫 | `stocktake/{create,preview,owner-guard,discovery-validation}.ts`、`cycle-count/{create,preview}.ts` 读视图/基表 | 只读预览/差异/守卫走 `cellBalances`/`aggregateRows`/`bucketBalances`；写事务内锁定/校验 SQL 用解析表名（不能走只读服务加锁）；G1 语义不变 | 快照行/哈希/差异/422 不变；含桶盘点分层不变；旧库 fail closed |
| 旧 `/stock` 出库可用量 | `outbound/read-models.ts` 读视图 + 桶 UNION | 改 `cellBalances` 合计（仓+品），旧契约字段/排序不变 | PDA/小程序读值 = 聚合+实桶；影子不计 |
| 出库选桶候选 | `shipments/bucket-options.ts` 直读桶表 | 改 `getBuckets`（完整桶键、件/克、批号显示由调用方补） | 候选 id/排序/409 语义不变；确认加锁复核不变 |
| 主数据停用/货主候选 | `master-data/references.ts`、`owners.ts` 读视图 | 解析表名 + `aggregateRows`/桶守卫 | 货主/仓库停用仍拒绝非零库存与实桶；422 文案不变 |
| 单据证据 | `document-lifecycle/{document,proof,inbound-proof}.ts` 按仓库+商品读视图 | 文档读取补 `ownerCode`；证据按仓+货主+商品走 `getAggregate`，消除多货主歧义 | 单货主结果不变；多货主不再取错行；撤销/更正阻断语义不变 |
| 负库存告警 | `notifications/source-alerts.ts` 读视图 | 解析表名；仍只报聚合负数（桶件数 CHECK≥0） | 告警行/文案不变 |
| 粗位置选项 | `stock/rough-location/service.ts` 读视图 | 解析表名；写路径仍 `stock_aggregate` | 选项去重/上限/审计不变 |
| 备份基线/恢复 | `maintenance/baseline.ts` 读视图；恢复 SQL 去 definer | 读 `stock_aggregate`；inventory cells 不再含 legacy 行；`tables` 仍含 `stock_legacy`；恢复兼容旧备份的 VIEW 语句 | 恢复核验：aggregate 126/4637/1393.1562；legacy 1 行；无 `stock` 视图 |
| 商品资格/种子 | `db/product-eligibility.ts`（012 迁移内）、`seed-test/seed-history` | 012 迁移保持 `stock`（运行时点早于 050）；种子用 helper 判定表名 | 旧 `through<050` 可播种；新库写 aggregate + product_id |

- **统一规则**：页面/报表/盘点/可用量的只读查询必须调用 `StockBalance` 或其导出的片段；写入事务内的锁定读/校验 SQL 允许继续留在写入模块，但表名必须经 helper 解析，且不得新增业务分支。
- **接口/字段不变**：`/web/lists/stock`、`/stock`、`/stock/as-of`、`/stock/by-source`、报表、导出、盘点的响应字段、排序、分页、单位、小数位、错误码全部保持；P3-2 不新增公开路由。

## 5. `stock_legacy` 只读归档

- 051 后 `stock_legacy` **不再被任何运行时读**（视图已删，聚合读不 UNION legacy）；不并入 `stock_aggregate`、不删除、不重建为视图；
- **只读边界**：产品代码不 `INSERT/UPDATE/DELETE`；不建触发器（恢复/迁移需要按原样写回归档行；P3-1 已明确「不建触发器」）；归档/删除/迁移到冷存储另行立项，按会计留存与用户确认执行；
- **备份/恢复**：`stock_legacy` 作为物理表进入备份对象与恢复；恢复后其行仍为软删 0/0；库存 `inventory` 指纹只来自 `stock_aggregate`（样本 126 行/4637 包/1393.1562 吨），不再把 legacy 行算进日常库存；
- **验收**：`grep -R "stock_legacy" apps/api/src` 只允许出现在迁移守卫/迁移测试/归档说明；`stock_legacy` 行数/内容在 051 前后逐行相等。

## 6. 测试、夹具与验收 SQL

### 6.1 迁移/结构

- 新增 051 迁移测试（§2.5）；050 测试隔离到 `through 050`；
- 全量 down 链序列各加一次 051 回退（约 30 个文件、含循环计数）；`rewindTo` 自动包含；
- `maintenance-backup` 断言改为包含 `stock_aggregate`/`stock_legacy`、不再包含 `VIEW stock`；恢复物理库存测试继续读 aggregate；
- `owner-base`/`p3-0e`/`master-import` 等 `schema_migrations` 计数/最新号断言顺延 051。

### 6.2 API/读模型

- 新增 `stock-balance.test.ts`：聚合单点/批量、桶完整键 NULL 安全、合计 1 件=1 包/折吨、`cellBalances` 当前 vs as-of、`available` 层内减待发（含负数）、owner 维度待发（两货主同仓同品）、旧库无桶/无层退化、只读（调用前后指纹不变）；
- 既有库存页/报表/盘点/出库/主数据/证据/备份测试：最新 schema 的 `SELECT … FROM stock` 改 `stock_aggregate`（或 helper）；**旧 `through<050` 测试保留 `stock`**；`scripts/stock-fixture.ts` 先解析表名再 `SHOW COLUMNS`；`scripts/e2e-source-fixtures.ts` 同；
- 迁移测试中「最新 schema」的读取改 `stock_aggregate`；`stock-aggregate-migration.test.ts` 的视图断言仅在 through 050 场景保留；
- **读 SQL 条数断言**（如 `stock-pending-read.test.ts` 的 9 条）只在 P3-2 有意的统一查询后更新，并说明前后差异；不得为凑数字删除断言。

### 6.3 E2E/验收 SQL/脚本

- `tests/e2e/*` 38 处 `FROM stock` 改 `stock_aggregate`（E2E 只跑最新 schema）；夹具写已走 `insertStockCell`，无需改入口；
- `scripts/sql/verify-*.sql`（13 个）改 `stock_aggregate`；`verify-inventory-posting.sql`/`verify-stocktake.sql`/`verify-document-lifecycle.sql`/`verify-owner-base.sql` 等语句数与列断言不变；
- `scripts/{owner-base-checks,owner-base-rehearsal,report-reconciliation,verify-posting-compatibility,verify-list-performance,verify-stocktake-migration,pda/evidence-stage}.ts|sql` 改 `stock_aggregate`；`scripts/b6i/*` 诊断同步并改用真实索引名（不参与门禁）；
- `scripts/b6b`、`report-*-fixtures` 已用 `insertStockCell`，helper 内部解析即可。

## 7. 验收清单

| 项 | 期望 |
|---|---|
| 051 up | `stock` 不存在；`stock_aggregate` 126 行/4637 包/1393.1562 吨；`stock_legacy` 1 行 P001 软删 0/0；journal 846；bucket 0；逐行指纹不变 |
| 051 down | 视图重建且定义/列/类型与 050 一致；行数 = aggregate + legacy；050 down 仍可继续并逐行还原 |
| 运行时读 | `grep` 无运行时 `FROM stock`（白名单外）；全部读走解析表名；051 前后页面/报表/盘点/可用量结果一致 |
| 双层合计 | 聚合 A + 实桶 B = 合计；影子不计；`available` = 层内在库 − 层内待发（不预占） |
| owner 待发 | 两货主同仓同品，待发只落到有出库计划的货主；另一货主可发不减少 |
| 旧库 | `through<050` 读 `stock` 基表正常；无 044/045 时桶/层片段不引用不存在列；不 500 |
| 归档 | `stock_legacy` 不进入日常读/合计/备份 inventory；行内容不变；无触发器 |
| 测试 | L0/build exit 0；定向 API/迁移单测全绿；受影响 E2E 通过；L3 由 t5 执行并分别记录主/目录 |

## 8. 风险与停线条件

| # | 风险 | 缓解 | 停线 |
|---|---|---|---|
| R1 | 漏改一处运行时 `FROM stock`，051 后 500 | 建立白名单 grep + 逐文件清单 + 受影响 E2E；先切代码后删视图 | 任一运行时读仍依赖视图 |
| R2 | 旧库（through<050）读 `stock_aggregate` 失败 | `stockReadTable` 解析 + 旧库测试分支 | 旧库测试因表名失败 |
| R3 | 读结果悄悄改变（库存页/报表/盘点） | 预览克隆只读对比 + fixture 逐字段断言；只换表不换口径 | 任一合计/行数/排序与 051 前不一致且未登记 |
| R4 | owner 待发修正改变既有 API | 单 owner 结果不变；新增两 owner 用例；台账登记 | 单 owner 数值变化 |
| R5 | 051 down 视图定义与 050 不一致 | `SHOW CREATE VIEW` 对比 + 列/类型断言；down 守卫 | 定义/列/类型差异 |
| R6 | 备份/恢复把 legacy 当日常库存或丢归档 | baseline 读 aggregate；tables 含 legacy；恢复演练 | inventory 指纹含 legacy 或 legacy 丢失 |
| R7 | 范围蔓延到写服务/分层周转/Web 新列 | 本规格不做清单；发现扩大先停下报告 | 触碰写路径事务/错误码或 P5-1 范围 |
| R8 | `stock_legacy` 被误读写 | grep + 只读边界 + 051 legacy 守卫 | 出现产品写/读 legacy |
| R9 | 删视图后热点查询变慢或索引不匹配 | `EXPLAIN` 库存页/报表/盘点查询；补 owner 条件；必要时登记索引批 | p95 超 §16.5 且未定性 |

## 9. 交付拆分与交接

| 步骤 | 内容 | 产出 |
|---|---|---|
| t1（本文件） | 本批理解、051 up/down/守卫、StockBalance API、消费方矩阵、归档与测试设计 | `P3_2_SPEC.md`、`DECISION_LOG` P32-1…12、计划/README |
| t2 | 读模型/表名解析 + 消费方切换 → 051 SQL/注册/守卫/迁移测试 → 测试/夹具/验收 SQL/迁移链；先跑定向与受影响 E2E | 代码与单测；克隆 up/down 记录 |
| t3 | 独立验证：051、读模型、旧库、owner 待发、归档、备份恢复、只读 | 验证记录 |
| t4 | 独立评审（规格符合性、范围、回退/证据、无自审批） | verdict |
| t5 | 收口：验收记录、L2、L3（完整 test/E2E 各一次，主/目录分别记录）、FL 台账 | `archive/acceptance/P3_2_ACCEPTANCE.md` |

规则：分支自 `037a3ddd`、不回补；未合并前不得写「已合并」；不得写成「双层库存全部完成」（P5-1/P2-6 仍未完成）；合并/推送需用户明确批准。

## 10. 文档与台账落点

- 本文件：P3-2 设计与边界；
- `DECISION_LOG`：P32-1…12（051、视图删除顺序、表名解析、只读 StockBalance、消费方、down/回退、legacy 归档、测试/夹具、不变量、t1 边界、不做项、基线）；
- `IMPLEMENTATION_PLAN` P3-2 行：051 归本批、t1 已完成、链接本文件；
- `docs/README.md`：登记本文件；
- `MULTI_OWNER_SPEC` §5.5/§5.6/§5.8 口径已存在，本批只按 §5.4 的整数克实现、不重复定义；§5.8 写服务仍按各写入模块，P3-2 只交付读侧并登记；
- `.dsh`：t1 纯设计，不改代码/结构，暂不更新；t2 落地后按差异更新 `features/inventory.md`。

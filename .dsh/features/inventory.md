# 功能：库存与盘点

> 代码事实摘要。最后核对：2026-12-05，分支 `codex/p3-2-stock-balance`（P3-2 已完成，代码/L3 `32bc152a`；已合并 master `1704078a`；051 已应用预览，`stock` 视图删除）；051 删除 `stock` 兼容视图，运行时读统一走 `stock_aggregate`（旧库回退 `stock` 基表）。历史：**P3-1 050 已按 FL-11 例外合并 master `1041addc`**（`stock` → `stock_aggregate` + `product_id` 键、`stock_legacy`、兼容视图）；**P3-0d 已按授权合并**（merge `4bf50e0`、代码 HEAD `c8cf3f8`）；**P3-0a/b 已合并**（merge `8eee934`、代码 HEAD `614b2b2`）。
> 权威规格：`docs/DOMAIN_RULES.md`、`docs/STOCK_PAGE_SPEC.md`、`docs/STOCKTAKE_SPEC.md`、`docs/REPORT_SPEC.md`。

## 1. 职责

库存是本系统的账实核心：以 `(仓库, 货主, 商品 UUID)` 为库存格（032 起 `owner_code` 进主键；050/P3-1 起物理表为 `stock_aggregate`、`product_id` 进主键），所有增减都必须经过 `features/inventory/posting.ts` 写入 `stock_aggregate` 与 `stock_journal`；扫码、报表、条码目录都不直接改库存。P3-2（051）删除 `stock` 兼容视图：日常读一律经 `db/schema-support.ts` 的 `stockReadTable` 解析（新库 `stock_aggregate`、未应用 050 的旧库 `stock`），`stock_legacy` 只作只读归档、不参与任何日常读。统一只读读模型在 `features/stock/balance.ts`（`getAggregate`/`aggregateRows`/`getBuckets`/`bucketBalances`/`cellBalances(at)`/`totalPackages`/`totalWeightGrams`/`totalTonnes`/`available`/`pendingByLayer`），页面/报表/盘点/可用量只读查询应调用它。盘点通过固定快照 + 锁仓 + 差异回写修正库存；032 后、P5-2 前盘点按「该仓该商品唯一货主」运行：G1 守卫（P1-3 上线）在建单/继续录入/预览/回写时检查，多货主歧义（含库存行全为零但货主不唯一）返回 422 `STOCKTAKE_OWNER_AMBIGUOUS`，回写按商品各自货主记库存与流水。

**P3-3b1 当前边界（2026-12-03，已合并 master `ab364b4`）**：044 已注册/应用、045 已建桶层结构（层列/桶键/FK/索引/CHECK、switch runs、`switch_run_id`、`stock.bucket_switch`、down 守卫）。**t2 起入库确认已按件重行写桶**：同仓+货主+商品 UUID+可选批次+可选等级+具体克重归组，同克重合并，只写实桶；桶层流水 `packages_delta/tonnes_delta=0`，聚合层不重复计入。**读路径已适配**：`GET /stock/buckets`、`/web/lists/stock` 的 `bucketSubtotal`、截止库存、040 关账快照、来源库存/小计、旧 `/stock` 合计、备份基线（`inventory.buckets`）、货主/仓库停用守卫都算「聚合+实桶」；P3-3b2b1 起聚合层盘点不再因存在实桶被整体拒绝，改为按 `inventory_layer` 分层建单。含桶入库单的撤销/更正已由 P3-3b2c 按原桶键支持（撤销按有效净额反向回原桶、更正只改原桶键件数，纯桶单聚合层零变化；证据不足/同键后续动作仍阻断），`BUCKET_LAYER_UNSUPPORTED` 对入库不再返回。**t3 起 Web 库存页可看桶**：库存概览按「聚合层 / 件重桶层（实桶）/ 两层合计」分列，页面内 Segmented 切 `/stock?layer=bucket` 只读展示实桶（商品/型号/批号/等级/具体件重/件数/吨），不新增路由/侧栏，不提供出库扣桶或库存调整。**P3-3b2a（已完成并合并 master `b167f12`，origin 同步；代码/L3 `ac1a242`）**：出库确认按件重行选具体桶扣减 `stock_buckets` 并写桶层流水（`inventory/outbound-bucket-posting.ts`），发货明细桶明细由同事务流水派生；出库撤销/更正回原桶键，046 `document_correction_bucket_lines` 存桶级更正证据（046 已应用预览，库存/流水指纹不变）；`GET /outbound/:id/bucket-options` 只读候选。**P3-3b2b-2 起报表/工作台/看板已并入实桶，库存页默认「全部层」合并行；报表/工作台的「仅含聚合层」提示已删除**（分层周转/分层列仍归 P3-2/P5-1）。**t5 收口（`2f5ed73`）并已按用户批准合并 master（merge `ab364b4`，origin 同步；收尾 `codex/p3-3b1-closeout` 仅 docs/.dsh）**：完整单测 849/849、E2E 主 409/409 + 目录 20/20；验收 `docs/P3_3B1_ACCEPTANCE.md`；FL-13 保持 OPEN。

**P5-0 盘盈实际货主（2026-12-05，分支 `codex/p5-0-ledger-consistency`，最终代码 `8e5903c5`）**：052 给 `stocktake_discovery_lines` 加 `owner_code`（创建时取商品货主、NOT NULL、FK `master_owners`；update 触发器把 owner 与 id/仓库/商品/actor/created_at/version 一起视为不可改写）。盘盈读模型返回 `ownerCode/ownerName`；`inventory/discovery-posting.ts` 回写与流水使用 `d.owner_code`，不再以 `resolvedOwnerSql` 回退默认货主；旧库（未应用 052）仍回退商品货主。非默认货主盘盈验收 `p5-0-attribution-consistency`。

**P3-3b2b1 桶级盘点与桶级调整（已完成并已按用户批准合并 master `1f9e578`，parents `6c16f8e` + `af93034`，origin 同步；代码/L3 `36e6c28`；t11 复审 pass；L3 单测 873/873、E2E 主 416/416 + 目录 20/20；047 已应用预览、指纹不变）**：047 给 `stocktakes` 加 `inventory_layer`（`aggregate`/`bucket`，一张单只盘一层），新增 `stocktake_bucket_snapshots`（不可变完整桶键快照）与 `stocktake_bucket_readings`（逐桶读数，NULL=未盘）。API：`POST /stocktakes` 支持 `inventoryLayer:'bucket'`（按完整桶键快照、同仓锁仓；桶层盲盘/无实桶 422）；`PUT /stocktakes/:id/bucket-lines` 按完整桶键保存件数（版本/幂等）；`GET /stocktakes/:id/lines` 与盘点头按层返回件数/折吨；预览/回写/作废只动 `stock_buckets.pieces` 与桶层流水（聚合列 0，不写 `stock`、不转聚合）；聚合/桶层路由错配 422，桶层导出/发现行 422。`POST /stock/bucket-adjustments`（管理员）只调已有实桶件数，货主是桶键定位项，`expectedPieces` 乐观校验、原因必填，不跨货主/不新建桶键/不写聚合。Web：盘点新建可选「盘点层」（桶层固定明盘并提示无桶 422），列表显示层标签与层筛选，详情按桶键展示商品/型号/批号/等级/具体件重/系统件数/实盘件数/差异件数/折吨，录入抽屉只填实盘件数，导出禁用，发现行/盲盘隐藏；库存页桶层行（管理员）新增「调整件数」抽屉（只读桶键、调整后预览、原因、`STALE_BUCKET` 保留输入并刷新）。**「只看差异/只看未盘」过滤未实现（聚合盘点页/API 同样未实现），本批登记延期、不新增参数/开关**。**仍不做（后续 b2b-2/b2b-3/b2c）**：报表/工作台并入实桶（b2b-2）、全层视图/聚合→桶切换/`StockBalance`（b2b-3）、桶层盲盘/发现行/导出、入库件重单撤销/更正（b2c）。验收 SQL `scripts/sql/verify-stocktake.sql` 已分层：聚合 query3 限定 `inventory_layer='aggregate'`，并补桶层差异/前后值/流水约束/当前余额/分层不变量查询；桶当前余额 query7 只校验「已完成桶层盘点」涉及的桶键且要求同仓（另一仓同桶键不误报；测试可能直接改桶件数而无流水，跨 spec 顺序风险；新增直接改桶 spec 须重跑 3-spec 组合）。outbound-bucket-ui 的随机批号/断言耦合已登记 FL-16 并改为按桶行文本断言。
**P3-3b2b-2 报表并入实桶 + 全部层合并视图 + 只读 StockBalance（已完成并已按用户批准合并 master `510a358`，parents `ad9702a` + `76dfb6d`，origin 同步；2026-12-04）**：库存列表默认 `layer=all` 合并行（含桶-only 仓品，`packages/weightGrams/onHand/pending/available`=两层合计，`bucket/total/layers.*` 分层值），`layer=aggregate` 保留单层；待发按出库行 `measure_mode` 拆层、不预占；库存页库龄逐层 FIFO 后合计，历史入库行以 `stock.source_row_json` 作为 `AgingCell.sourceRow` 归龄；只读 StockBalance（`stock/balance.ts`）提供 `layerDelta`/`journalLayerSums`/`cellBalanceSource`/`pendingByLayer`（`cellBalances`/独立 `available` 延期 P3-2）。无迁移；L3 代码 `ab12de1`：单测 883/883、E2E 主 419/419 + 目录 20/20；验收 `docs/P3_3B2B2_ACCEPTANCE.md`；合并后收尾 `codex/p3-3b2b2-closeout` 仅 docs/.dsh。

**P3-1 聚合库存表改名与 product_id 键（050，分支 `codex/p3-1-stock-aggregate`，起点 `master@16c9654d`；已按 FL-11 例外合并 master `1041addc`）**：050 把物理表 `stock` 改名 `stock_aggregate`，按 `master_products.code` 回填 `product_id` 并把主键改为 `(warehouse_code, owner_code, product_id, source_del_flag)`，保留 `product_code` 历史别名与等价唯一键 `stock_aggregate_code_uq`。**t6 历史例外（t4 F1）**：软删且 0/0、商品已无法解析的存量行（如 preview `WH001/S0001/P001`）先复制到 `stock_legacy`（原 11 列原值 + `product_id` NULL + `legacy_reason`/`migrated_at`，不建占位商品）后从 `stock` 删除；`stock` 兼容视图 = `stock_aggregate UNION ALL stock_legacy`（历史行 `product_id` 为 NULL），保留旧读与总行数；因 UNION 只能 **TEMPTABLE**（不支持 MERGE），读会物化结果集，是 P3-1 过渡期代价，P3-2 `StockBalance` 接管读后删除视图。活行或非零无法解析仍 fail closed。写入统一走 `stock_aggregate` 并同时写 `product_code`/`product_id`（`inventory/posting.ts`、`inventory/stocktake-posting.ts`、`inventory/discovery-posting.ts`、`cycle-count/post.ts`、`stock/bucket-switch/{promote,shared,cells,runs}.ts`、`stock/rough-location/service.ts`；含 `FOR UPDATE` 的写事务读也指向基表）；视图不可写，夹具/测试的 `UPDATE/DELETE stock` 已改 `stock_aggregate`，纯读（库存列表/报表/工作台/备份基线/盘点建单与预览/流转 SQL）继续读视图。**050 不新增 stock 复合外键**（行层/桶层已由 044 保证商品属货主；保留 G1 多货主守卫对历史形状数据的可测性）；不建触发器、不复制数据。迁移守卫 `db/aggregate-key-migration.ts`：up 前拒绝「stock 不是基础表 / product_id 已存在 / 活行或非零无法解析 / 行货主与商品货主不一致 / 旧键重复」（软删 0/0 历史行允许移入 legacy）；down 前拒绝「product_id 为空或身份不一致 / legacy 非软删 0/0 / 回退后旧键或 source_id 重复 / 兼容视图未同时引用两表或列类型不一致」，down 先把 legacy 行原样插回 `stock` 再回退结构，逐行指纹精确还原。F2 硬门禁：`scripts/sql/verify-inventory-posting.sql` 的窗口/`GROUP BY`/`JOIN` 补 `owner_code`、语句数仍 3；`inventory-posting-sql.test.ts` 与 `stock-aggregate-migration.test.ts`（含历史形状/四类拒绝/逐行指纹）。测试/夹具走 `scripts/stock-fixture.ts` 列探测写入口（旧 `through<050` 库仍写 `stock`）。验收 `docs/P3_1_ACCEPTANCE.md`：preview 克隆 127/4637/1393.1562、journal 846；L3 单测 926/926、E2E 主 435/436（FL-11 既有）+ 目录 20/20；已按 FL-11 例外合并 master `1041addc`（FL-11 保持 OPEN），050 已应用预览（127=aggregate 126+legacy 1/P001）。


## 2. 入口

### 2.1 库存查询

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `GET /api/v1/stock` | 旧版库存读取（所有渠道可读） |
| HTTP | `GET /api/v1/web/lists/stock` | Web 列表读模型：筛选、分页、合计、库龄/待发投影；`owner` 缺省仅启用货主，行返回 `ownerName`，表格默认显示货主列（名称）。**P3-3b2b-2 起 `layer=all`（默认）返回全部层合并行**：行集 = live 聚合行 ∪ 实桶仓品，`packages/weightGrams/onHand/pending/available` 为两层合计（1 件 = 1 包、件×克重折吨），新增 `bucket`/`total`/`layers.aggregate|bucket`；`layer=aggregate` 保留单层列表；待发按出库行 `measure_mode` 拆层，不预占 |
| HTTP | `GET /api/v1/stock/by-source`、`journal` | 按来源（scope/source）反查库存与流水 |
| HTTP | `GET /api/v1/stock/buckets` | 件重桶只读列表（只含 `is_shadow=0` 实桶）：仓/货主/商品/型号/批号/等级/具体克重/件数/折重，支持货主范围与筛选、分页、汇总 |
| HTTP | `GET /api/v1/stock/journal` | 最近流水（`limit`） |
| HTTP | `GET /api/v1/stock/movements` | 流水分页（仓库/商品精确过滤 + 可选 `owner`，只读快照；行返回 `ownerName`） |
| HTTP | `GET /api/v1/stock/as-of` | 按业务日期截止库存：`effective_date<=date` 汇总包/吨，负数行标记，并返回待确认入/出库清单；与当前库存/报表口径隔离 |
| HTTP | `GET /api/v1/stock/as-of/export` | 截止库存 XLSX/CSV 导出；中文表头，只写仓库/货主/商品名称与包吨，负数行标「负库存，需核对」 |
| HTTP | `POST /api/v1/stock/peek` | 最多 200 个仓品、各取最近 3 条流水（单条 SQL） |
| HTTP | `POST /api/v1/stock/adjustments` | 手工调整（原因必填、幂等、乐观校验） |
| HTTP | `POST /api/v1/stock/bucket-adjustments` | 桶级手工调整（管理员）：只调已有实桶件数，货主为桶键定位项，`expectedPieces` 乐观校验；不跨货主/不新建桶键/不写聚合（P3-3b2b1） |
| Web 页面 | `apps/web/src/pages/stock.tsx`、`pages/stock-journal.tsx` | 库存概览、流水 |
| Web 交互 | `apps/web/src/features/stock/*` | 表格、流水抽屉、调整弹窗、库龄投影 |
| Web 交互 | `apps/web/src/features/stock/as-of-*.tsx`、`use-as-of*.ts`、`as-of-*.ts` | 库存页右上「截止日查询」抽屉（P3-0b）：快捷截止日（今天/上月末/本月末，本月末未到达时禁用）、仓库/货主/商品筛选、汇总表与合计行、负数提示、待确认入/出库清单、XLSX/CSV 导出；入口挂在库存概览页头，不新增侧栏或路由 |
| Web 交互 | `apps/web/src/features/stock/bucket-*.{ts,tsx}`、`use-stock-buckets.ts` | 库存页「聚合层 / 件重桶层」Segmented（P3-3b1，`?layer=bucket` 保留筛选）：桶层只读实桶列表与件/吨小计，批号/等级/具体件重筛选，空/错误/无桶状态；不提供出库扣桶与库存调整 |
| Web 交互 | `apps/web/src/features/stock/{workspace,list-columns,layer-breakdown,use-stock-peek}.tsx` | 库存页三视图（P3-3b2b-2）：Segmented「全部层（默认）/ 聚合层 / 件重桶层」，URL `?layer=all|aggregate|bucket`（缺省 = all）。全部层一行 = 仓库 × 货主 × 商品，包/吨/待发/可发为两层合计（列名标「合计」）；展开行先显示分层明细（聚合层包/吨、件重桶层件/吨、合计），再显示最近流水，分层值取当前行不额外请求。合并行只有存在可调聚合余额时才给「调整库存」，有实桶给次操作「查看件重桶」跳 `?layer=bucket` 并保留筛选；聚合层视图保持改造前单层列表 |

### 2.2 盘点

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `POST /api/v1/stocktakes` | 建单（仓库/可选商品范围、明盘/盲盘） |
| HTTP | `GET /api/v1/stocktakes`、`/stocktakes/:id`、`/stocktakes/:id/lines` | 列表、详情、行 |
| HTTP | `GET /api/v1/stocktakes/options/products` | 可选商品（仅库存资格 + 启用） |
| HTTP | `PUT /api/v1/stocktakes/:id/lines/:product` | 保存单行实盘（可空，表示未录） |
| HTTP | `PUT /api/v1/stocktakes/:id/bucket-lines` | 桶层逐桶实盘件数（完整桶键由快照决定、版本校验与幂等；不改库存，P3-3b2b1） |
| HTTP | `POST /api/v1/stocktakes/:id/reveal` | 盲盘揭示系统数 |
| HTTP | `GET /api/v1/stocktakes/:id/preview` | 差异预览、阻断项、token |
| HTTP | `GET /api/v1/stocktakes/:id/export` | 导出盘点表 |
| HTTP | `POST/PATCH/DELETE /api/v1/stocktakes/:id/discoveries[/:lineId]` | 盘盈发现行 |
| HTTP | `POST /api/v1/stocktakes/:id/post` | 按差异回写并结束 |
| HTTP | `POST /api/v1/stocktakes/:id/void` | 作废并释放锁仓 |
| Web 页面 | `apps/web/src/pages/stocktakes/{index,new,detail}.tsx` | 盘点清单、建单、详情 |
| Web 交互 | `apps/web/src/features/stocktake/*` | 录入、预览、揭示、发现行、回写 |
| Web 交互 | `apps/web/src/features/stocktake/bucket-*.tsx`、`use-save-bucket-reading.ts` | 盘点页件重桶层（P3-3b2b1）：建单层选择、逐桶件数录入、差异/合计、回写/作废、导出禁用与空/错误/锁仓态 |
| Web 交互 | `apps/web/src/features/stock/bucket-adjustment-drawer.tsx`、`use-adjust-bucket.ts` | 库存页件重桶层行「调整件数」（管理员）：只读桶键、调整量/原因、调整后预览；`STALE_BUCKET` 保留输入并刷新 |

## 3. 执行流程

### 3.1 库存写入主通道（`inventory/posting.ts`）

`postInventory` / `postInboundLines` / `postPreparedInventory` 的共同步骤：

1. `assertWarehouseOpen`：该仓库若在盘点窗口内，拒绝确认、调整、撤销与更正。
2. `activeMaster(warehouse)` 校验仓库启用。
3. `balances`：`requireInventoryProduct`（有资格、启用）→ 按 `(warehouse, owner, product)` 锁定库存行 → 读取 before → 校验 `expected`（防止陈旧值）→ 计算 after → 非负 → 不超数据库精度。
4. `writeChange`：`INSERT ... ON DUPLICATE KEY UPDATE` 写 `stock_aggregate`（050 起含 `owner_code`、`product_code`、`product_id`；商品身份由 `master_products.code` 解析）；插 `stock_journal`（含 `owner_code`、delta、before/after、operation、来源单据/行、correction；聚合行 `product_id` 仍为 NULL）。
5. 所有调用方必须在同一事务内先 `lockInventoryWriter`（全局写锁），再锁单据/盘点单；`owner_code` 由单据货主透传（入库/出库/更正/撤销），手工调整优先用请求 `ownerCode`、未传时只取该库存格唯一货主（**多货主 → 422 `STOCK_ADJUST_OWNER_AMBIGUOUS`；无任何库存行 → 422 `STOCK_ADJUST_OWNER_REQUIRED`，均不回退默认货主**），盘点按商品解析唯一货主（G1；不再整仓单一 owner）。

### 3.2 手工调整（`stock/adjust.ts`）

- body：仓库、商品、包数/重量差额、原因、可选 `ownerCode`、可选 `expected` 当前值。
- 事务 + 全局锁 + 幂等（`stock.adjust`）+ 解析货主 → `createOperation('stock.adjust')` → `postInventory` → 审计。
- 货主解析（P1-3）：显式 `ownerCode` 优先；未传时仅接受该库存格唯一货主；多货主 → 422 `STOCK_ADJUST_OWNER_AMBIGUOUS`；无任何库存行 → 422 `STOCK_ADJUST_OWNER_REQUIRED`（「库存调整必须指定货主」），不再回退默认货主。
- 当前值与 `expected` 不符返回 `STALE_STOCK`（保留输入，提示刷新）。

### 3.3 盘点建单（`stocktake/create.ts:14-98`）

1. 事务 + 全局锁 + 幂等（`stocktake.create`）；模式 `open`（明盘，默认）或 `blind`（盲盘）。
2. 仓库必须启用且没有进行中的盘点窗口（`assertWarehouseOpen`）。
3. **G1 货主歧义守卫**（`stocktake/owner-guard.ts`）：按「仓 + 商品」判定，同仓同商品有库存货主数 >1，或多个货主库存行全为零而无法唯一定位货主 → 422 `STOCKTAKE_OWNER_AMBIGUOUS`，消息与 `data.products` 列出受影响商品/货主。建单只检查本单范围商品；继续录入检查该行商品；预览/回写检查「快照 + 发现行」商品。
4. 生成单号 `PD-YYYYMMDD-<uuid13>`；记录 `snapshot_at`、`journal_watermark`（该仓当前最大流水 id）。
5. 快照 `stocktake_snapshots`（按商品解析唯一货主：有库存货主 > 唯一库存行货主 > 默认货主）：
   - 指定商品：必须全部有库存资格；可生成零库存快照。
   - 整仓：仅取「有库存行且（商品启用 或 库存非零）」的有资格商品。
   - 快照为空 → `EMPTY_STOCKTAKE`。
6. 写 `snapshot_hash`、`line_count`；初始化 `stocktake_readings`（每商品一行，实盘可空）。
7. 写 `stocktake_windows(active_warehouse, started_at)`：该仓进入「盘点暂停」。
8. 审计（盲盘时用 `publicHeader` 隐藏系统数）。

### 3.4 录入与揭示

- `PUT /stocktakes/:id/lines/:product` 保存实盘包数/重量；**未录不是零**（`NULL` 保留）。
- 盲盘：`visibility.ts` 判断是否隐藏系统数；`POST reveal` 记录揭示动作并切换可见性，留审计。
- 发现行：快照外新出现的库存格，通过 discoveries 增/改/删；回写时与盘点差异一起入账。

### 3.5 预览（`stocktake/preview.ts`）

- 返回差异行、`changedCount`、`blockers`、`unposted`、`token`。
- 阻断项包括：库存相对快照漂移、快照后存在未入账收发货（需显式确认）、状态/窗口异常。
- `unposted` 列出快照时点之后的未入账单据，默认禁止回写。

### 3.6 回写（`stocktake/post.ts:48-75`）

1. 事务 + 全局锁 + 锁盘点单行。
2. `lockUnpostedOrders` 锁定相关单据；幂等（`stocktake.post`）。
3. `lockCounting`：状态必须 `counting`，且窗口归属本单。
4. 重新预览：`blockers` 必须为空、`token` 必须匹配（防陈旧预览）。
5. 存在 `unposted` 时，必须 `acknowledgeSnapshotBasis=true`，并写审计 `stocktake.snapshot-basis.acknowledge`。
6. `createOperation('stocktake.post')`；`postCountedInventory`（差异）+ `postDiscoveredInventory`（盘盈）。
7. 断言实际变化行数 == 预览的 `changedCount`，否则回滚（`STOCKTAKE_CHANGE_MISMATCH`）。
8. 置 `completed`、`closed_at`、`close_reason`、`operation_id`；释放窗口；写审计与幂等结果。

### 3.7 作废（`stocktake/void.ts`）

- 仅 `counting` 可作废；校验 `revision`；置 `voided`、记录原因、释放窗口；写审计。
- 作废不回写任何库存。

### 3.8 截止库存（P3-0b，只读；已合并 master `8eee934`）

- `GET /stock/as-of` 与导出只读 `stock_journal.effective_date`，**不读 `stock` 当前值**，因此不改当前库存/报表口径；本接口不做关账/快照（关账与关账快照见 [system.md](system.md) §2.7，P3-0d）。
- 汇总：`source_del_flag=0`、商品 `inventory_eligible=1`、`effective_date<=date`（DATE 比较即含当天 23:59:59.999），按仓库/货主/商品 SUM 包数与吨数；净额为零的格不返回。负数行 `negative=true`，响应给 `negativeRows` 计数。
- 待确认：已入账前 `inbound_receipts.posting_state='pending' AND status='pending'`、`outbound_orders.status IN ('open','partially_shipped')` 且有效业务日期（有日期更正取最新，否则 `business_date`）`<=date`；出库的待发量复用 `web-lists/outbound-actual.ts` 的实发/更正口径。每类最多 200 条，返回 `total` 与 `truncated`；行同时给 `businessDate` 与 `effectiveBusinessDate`。
- 筛选：`warehouse`/`product` 为编码或名称包含匹配；`owner` 为显式货主码（逐码校验），未指定时包含全部货主（含停用），便于历史对账。
- 导出列固定为 仓库/货主/商品/包数/吨数/截止日/数据提示，不写内部编码或 UUID；行数受 `WEB_EXPORT_MAX_ROWS` 限制，超出 422。
- Web（P3-0b）：库存概览页头「截止日查询」打开只读抽屉，默认查到今天并自动查询；快捷截止日为今天/上月末/本月末，本月末是未来日期时按钮禁用（截止日不得晚于上海今天，日期选择器同样禁用未来日期）。查询按钮提交一次请求（输入过程中不请求）；抽屉内展示合计、汇总表（仅名称与包/吨）、`negativeRows>0` 时的「N 行负库存，需核对」提示与行内「负库存，需核对」标记，以及按业务日期过滤的待确认入/出库清单。导出按最近一次查询条件直链下载（XLSX 默认，可切 CSV），失败（如行数超上限）在抽屉内显示中文原因。

### 3.9 撤销/更正业务日期（P3-0c，已合并 master：merge `b1e95db`，代码 HEAD `3b657db`）

- 请求：单笔撤销 `POST /{inbound|outbound}/:id/reverse`、批量撤销 `POST /web/lifecycle/batch-reverse`、数量更正 `POST /{inbound|outbound}/:id/corrections` 均可带可选 `effectiveBusinessDate`（`z.iso.date`，合法日历日且不晚于上海今天，否则 422 且零写入）。
- 缺省归属日：撤销 = 该单**全部库存流水**（确认 + 数量更正）的最晚 `effective_date`，回退单据有效业务日、再回退操作日；**不用今天**。更正 = 被更正原行确认流水归属日（多行取最晚、只算差额≠0 行）。多批次/多行取最晚保证截止该日净额归零/已更正。
- 写入：只给本次新增反向/差额流水写 `effective_date`（`inventory/posting.ts` 的 `StockChange.effective` 与 `post*` 的 `effective` 覆盖）；原流水、库存行数、单据头与发货记录不变；数量只按撤销/更正本身增减。
- 审计：`execute.ts`/`corrections/create.ts` 的 before/after 记 `effectiveBusinessDate`、`effectiveBusinessDateBasis`（`original_journal`/`document_business_date`/`user`/`operation`）、`effectiveBusinessDateSource`、`originalEffectiveDates`；未改日期时 before=after。显式用户日期仍写 `source='business_date'`（039 CHECK 三值），靠 basis 区分。
- F1/日期更正：`effectiveDateFor` 的 `outbound.confirm` = 最新日期更正 > 发货批次 `business_date` > 单据日期（`inbound.confirm` 同理取最新更正优先），与 039 回填一致；日期更正同步移动该单 confirm 与数量更正流水。039 未改；其 down/up 仍按 P3-0a 操作日回填撤销/更正（派生列 caveat，AF-P3-0C-2）。
- Web：撤销/更正/批量撤销抽屉显示原业务日并可改选（禁未来），未改选不显式传参；提交后失效 `asOf` 查询键刷新截止库存。只读预览/摘要字段：`effectiveBusinessDate`/`effectiveBusinessDateBasis`/`originalEffectiveDates`（更正摘要另有 `documentEffectiveBusinessDate` 与逐行/逐批次日期）。

### 3.10 聚合库存切桶（P3-3b2b-3，已完成并已合并 master `b0bd793`；代码/L3 `ea2822c1`；合并后收尾 `codex/p3-3b2b3-closeout` 仅 docs/.dsh）

- 入口：`GET /stock/bucket-switch/cells`、`POST /stock/bucket-switch/preview`、`POST /stock/bucket-switch/runs`、`GET /stock/bucket-switch/runs`、`GET /stock/bucket-switch/runs/:id`、`POST /stock/bucket-switch/runs/:id/{reconcile|promote|abort|retry}`；全部 web + admin（维护页「库存切换」页签），写接口带 `Idempotency-Key`。
- 只处理 `stock.source_del_flag=0` 的 live 聚合 cell；`source_del_flag=1` 历史快照不参与 expected/水位/置 0。旧库未应用 045 时接口 409 `BUCKET_SWITCH_UNSUPPORTED`，写入守卫 no-op。
- 建 run：锁 cell；expected=当前包/克重；`journal_watermark`=该 cell aggregate 层 `MAX(stock_journal.id)`（仅 del=0）。写 `stock_bucket_switch_runs(status='shadow')` + 影子桶（`is_shadow=1`、`switch_run_id`），**不写流水、不改 `stock`**；同业务键影子行原地复用（含 promoted/aborted/superseded 留下的 0 件行）；仍有件数的 aborted/superseded 影子行须走接管。
- 候选两类：**可重建**仅限纯聚合 cell（无实桶/桶流水，全部 aggregate 流水可追溯到 `inbound.confirm` 件重行且 Σ件数/Σ折吨=stock）；**实盘**逐完整桶键录件数，合计必须与 expected 精确相等；差异先用既有聚合层盘点对齐，切换事务内不写差异。
- 提升：单事务（`lockInventoryWriter` → run → cell → 影子行排序锁）；校验 expected/水位/影子合计；写同一 `stock.bucket_switch` 操作的成对流水（aggregate `-expected` + 每桶 `+pieces`，净额 0），只把 del=0 cell 置 0；同键无实桶则转正、已有实桶则并入并把影子行 `pieces=0` 保留；失败零库存写入、run 置 `aborted`（409 `BUCKET_SWITCH_STALE`）。
- abort 只改状态并留审计；retry 仅接受 `aborted` 或显式 `abandonShadow` 的 shadow，旧 run → `superseded`，影子行原地改归属/件数，不再候选置 0 保留，零删除；接管时可复用任意非 shadow run 的 0 件影子行（接管链两次换键可回旧桶键）。
- 审计：四类动作的 before/after 含 `cell`（仓/货主/商品身份与名称）、expected 包/克重、`watermark`、`shadowKeys`（完整桶键+件数）与影子合计；接管/提升在改写影子行前冻结旧证据，避免原地复用后不可追溯。
- 守卫：`stock/bucket-switch/guard.ts` 的 `assertNoShadowSwitch` 挂在 `postInboundLines`/`prepareInventory`/聚合盘点回写/盘盈发现行；影子期该 cell 的 aggregate 变动 409 `BUCKET_SWITCH_IN_PROGRESS`，桶层写入与日期更正不拦；聚合层盘点建单在影子期 409。
- Web（t3）：系统维护页新增「库存切换」页签（不新增路由/侧栏，整页仍 admin-only）。`features/stock/bucket-switch/`：可切 cell 表（商品/型号、聚合包/吨、候选来源、运行状态、盘点暂停、发起切换）、运行表（状态/expected/影子合计/详情/对账/提升/中止/接管）、发起抽屉（来源选择、实盘候选逐桶编辑、预检对账、原因与确认）、提升/中止二次确认、只读对账弹窗、运行详情（影子行与审计事件）、接管抽屉（只提供逐桶实盘；影子期需显式放弃）。409 写失败按动作显示中文提示；旧库 409 显示「未启用切换工具」。E2E `tests/e2e/bucket-switch.spec.ts` 覆盖列表/空错态/预检/建影子/提升/中止/接管/1440·1280/仓管员不可见。
- 展示口径：商品「型号」取 `master_products.model`（本地商品字段，`source_model` 仅是旧 ERP 快照列）；盘点状态列显示「盘点暂停/未暂停」状态值，不把动作词当状态；预检、详情、对账不展示 `stock_journal.id` 内部水位值（仅服务端校验与审计原始数据可用）。
- 验证与边界：切换单测 9/9；L3 完整单测 **892/892**、E2E **主 423/423 + 目录 20/20**（exit 0/flaky 0）；验收 `docs/P3_3B2B3_ACCEPTANCE.md`。**已按用户批准合并 master `b0bd793`**。**P3-3b2c 入库件重单撤销/更正已完成并已按用户批准以 FL-11 例外合并 master（merge `7bba0e1b`，origin 同步；代码/L3 `3ffa048c`）**：撤销按完整原桶键反向回补、更正按原桶键改件数（换桶/改具体件重须撤销重录），纯桶单聚合层零变化；L3 单测 901/901、E2E 主 425/426（FL-11 例外，保持 OPEN）+ 目录 20/20；无迁移，预览库仍 047 applied，未写预览/样本库。验收 `docs/P3_3B2C_ACCEPTANCE.md`。

## 4. 数据流与表

| 表 | 用途 | 关键点 |
|---|---|---|
| `stock_aggregate` | 库存格（050 起物理表） | 050 主键 `(warehouse_code, owner_code, product_id, source_del_flag)` + 唯一键 `(warehouse_code, owner_code, product_code, source_del_flag)`；包数/吨数；051 起 `stock` 兼容视图已删除，运行时读由 `stockReadTable` 指向本表 |
| `stock_legacy` | 050 历史例外 / 051 只读归档 | 只存「软删且 0/0 且商品无法解析」的存量行：原 11 列 + `product_id`(NULL) + `legacy_reason`/`migrated_at`；051 后不并入 `stock_aggregate`、不参与日常读/合计/可用量，备份/恢复仍包含该物理表；归档/删除另行立项 |
| `stock_journal` | 库存流水 | 每次变化一行；含 delta、before/after、operation、来源；P2-1 起行内附 `productName`（join `master_products`），流水「商品」列显示「品名 · 历史编码」，内部 UUID 编码不展示；P3-0a 起含 `effective_date`（业务日期）与 `effective_date_source`（`business_date`/`operation`/`created_at` 推算标记）；P3-0c 起撤销/更正流水按可选业务日写归属日（缺省该单全部流水最晚日） |
| `stock_buckets` | 件重桶库存层 | 桶键 = 仓 + 货主 + `product_id` + 可选 `batch_id` + 可选 `grade` + 具体克重；`is_shadow=0` 为实桶；P3-3b1 起按件重确认入库逐桶 upsert；P3-3b2a 起出库确认/撤销/更正按桶增减（不新建桶、不删除空桶行） |
| `document_correction_bucket_lines` | 046 桶更正证据 | 完整桶键 + `pieces_before/after/delta` + `shipment_line_id`；按 `(correction_id,outbound_line_id)` 归属，行级证据仍在 `document_correction_lines`；046 未就绪时聚合读路径可用、桶更正 409 |
| `stock_bucket_switch_runs` | 045 切换运行 | live cell + expected 包/吨 + aggregate 水位 + status（`shadow/promoted/aborted/superseded`）+ 提升操作/接管链；影子桶 `stock_buckets.switch_run_id` 归属，任何状态都不删除 |
| `inventory_operations` | 操作台账 | `stock.adjust`、`stocktake.post`、`inbound.confirm` 等 |
| `stocktakes` | 盘点单 | 状态 `counting/completed/voided`、`snapshot_hash`、`journal_watermark`、`mode` |
| `stocktake_snapshots` | 固定快照 | 建单时冻结系统数；之后不随库存变化 |
| `stocktake_readings` | 实盘 | 可空；未录不等于 0 |
| `stocktake_windows` | 锁仓窗口 | `warehouse_code` + 生成列 `active_warehouse`（释放后为 NULL）唯一；释放后恢复写入 |
| `stocktake_discoveries` | 盘盈发现行 | 快照外新库存格 |
| `outbound_orders` | 未入账检查 | 预览/回写时判断快照后是否有未入账收发货 |

## 5. 依赖

- 上游：主数据（商品资格/启用、仓库）、业务日期、单据编号（盘点单号内部生成）。
- 下游：盘点回写调用 `inventory/posting.ts`；`stocktake/window.ts` 被入库/出库/调整/更正共同调用；报表与库龄读取 `stock_journal`。
- 契约：`stock-journal.ts`、`stock-movements.ts`、`stock-source.ts`、`stock-aging.ts`、`stock-as-of.ts`、`inventory-scope.ts`、`stocktake*.ts`、`inventory-posting.ts`。

## 6. 关键不变量与易错点

1. 库存只能通过明确确认链路（入库确认、发货确认、调整、撤销、更正、盘点回写）改变；扫码与条码目录不参与。
2. 同一事务内：操作台账 + 库存 + 流水 + 单据状态 + 审计 + 幂等，缺一不可。
3. 全局写锁 `lockInventoryWriter` 是单用户设计下的串行化手段；不要绕过它直接写 `stock_aggregate`（051 起 `stock` 视图已删除，运行时读必须用 `stockReadTable`）。
4. 盘点期间该仓暂停库存写入；窗口释放只能由回写或作废触发。
5. 快照固定：预览会校验漂移，不能用预览之外的数值强行覆盖。
6. 未录入的实盘不是 0；差异 = 实盘 − 系统数，仅在明确录入后成立。快照表由触发器禁止 UPDATE/DELETE（迁移 009），不可改写。
7. 库存非负、不超精度；调整和陈旧值校验在 `balances` 内统一执行。

## 7. 已知缺口 / 待确认

- `docs/FULLSTACK_AUDIT.md` F01：盘前已存在的停用商品可能被误判为盘中新增，导致预览漂移（P1，需按最新代码复核）。
- 同审计 F08：多格合计已改为合计口径独立换算（`db/weight.ts` 的 `decimalSumToGrams`），合计可超单格上限但仍须是安全整数克；单格精度不变。
- 盘点单导出与报表的列口径以 `docs/STOCKTAKE_SPEC.md` 为准，本文件未逐列核对。
- 库龄/待发的具体分档阈值来自 contracts 常量，不在本文件展开。
- 库存页三视图（全部层/聚合层/件重桶层）与分层筛选/列：三视图已由 P3-3b2b-2 落地；分层筛选/分层列仍归 P5-1，P3-2 不做。

## 8. P3-0e 异常包 / 粗位置 / 循环盘点（2026-12-04，t2 API 实现；049）

- **迁移 050（P3-1）**：`stock` → `stock_aggregate` + `product_id` 回填/新主键 + `stock_aggregate_code_uq`；软删 0/0 无法解析历史行 → `stock_legacy`；`stock` 视图 = `stock_aggregate UNION ALL stock_legacy`（TEMPTABLE）；`db/aggregate-key-migration.ts` 的 preflight/down guard；不新增 stock 复合外键、不动 `stock_journal`/`stock_buckets`/044–049。
- **迁移 049**：新增 `exception_packages`、`cycle_counts`（`inventory_layer=aggregate|bucket`）、`cycle_count_snapshots`/`cycle_count_readings`（聚合层，按货主+商品）、`cycle_count_bucket_snapshots`/`cycle_count_bucket_readings`（桶层，完整桶键 + `batch_key`/`grade_key` 生成列）、`cycle_count_cells`（`inventory_layer` + 完整桶键；聚合行 `piece_weight_grams=0`）；`stock`/`stock_buckets` 加 `rough_area`/`packaging_trait`/`rough_location_updated_at` 与区域索引。两张快照表由触发器禁止 UPDATE/DELETE。`migrate.ts` 注册 + `guardP3_0EDown`（任一新表非空或粗位置有值拒绝回退），`schema-support.p3_0eReady` 探测；旧库三组接口 409 `SCHEMA_NOT_MIGRATED`、守卫 no-op。
- **异常包**：`features/exception-packages/*`，`GET/POST /exception-packages`、`POST /exception-packages/:id/void`（admin）。只写 `exception_packages` 与审计，不写库存/流水/操作；作废只改 `voided_at/void_reason/voided_by`，不删除。
- **粗位置**：`features/stock/rough-location/*`，`PATCH /stock/rough-location`（聚合层 live 行或完整桶键实桶）、`GET /stock/rough-locations/options`。只改信息列与 `rough_location_updated_at`，写审计；不进库存键、不写流水。库存列表/桶列表读模型按 `p3_0eReady` 决定是否带 `roughArea`/`packagingTrait`（旧库返回 NULL 字段不报错）。
- **循环盘点**：`features/cycle-count/*`，`GET/POST /cycle-counts`、`GET /cycle-counts/due`、`GET /cycle-counts/:id[/lines|/preview]`、`PUT /cycle-counts/:id/readings`（聚合层）、`PUT /cycle-counts/:id/bucket-readings`（桶层）、`POST /cycle-counts/:id/post|void`。建单在全局写锁内固定快照并写 `cycle_count_cells`；同仓 `active_warehouse` 唯一，与 `stocktake_windows` 双向互斥。回写复用 `stocktake.post` 操作类型：聚合层只写差异行 `stock`+聚合流水；桶层只改 `stock_buckets.pieces` 并写 `inventory_layer='bucket'` 流水（聚合列/前后值 0），不写 `stock`；两层都校验当前值=快照、token/版本、会计期间，失败零写入；完成后写 `next_due_on`。
- **守卫**：`features/cycle-count/guard.ts` 的 `assertAggregateCellsOpen`（聚合写入：`inventory/posting.ts`、切换提升）与 `assertBucketCellsOpen`（桶写入：`inventory/bucket-posting.ts`、`inventory/outbound-bucket-posting.ts`、`stock/bucket-adjust.ts`）按层匹配活动 cell，命中 409 `CYCLE_COUNT_CELL_PAUSED`；`assertNoActiveCycleCount` 供全仓盘点建单与停用引用（`master-data/references.ts`）。不锁全仓、日期更正不加守卫。
- **契约/审计**：`exception-packages.ts`、`cycle-count.ts`、`stock-rough-location.ts`；审计动作 `exception_package.*`、`stock.rough_location.update`、`cycle_count.*`；`webStockRowSchema`/`stockBucketRowSchema` 增可选 `roughArea`/`packagingTrait`。审计投影 `audit/projection.ts` 的 `cycle-count` 目标不按 `source_del_flag` 过滤（`cycle_counts` 无该列），否则对象时间线与工作台最近操作按 500 失败。
- **t6 修正（t4 F1–F7）**：循环盘点列表/详情/行/预览读接口先查 `p3_0eReady`（048 库 409 不 500）；聚合回写在写差异行前再 `assertNoShadowSwitch`（影子期 409 零写入）；预览阻断补「商品失效」与「当前月关账」；粗位置审计带层/批号/等级/具体件重/更新时间，桶层 `target_id` 追加 `#b/g/w` 摘要，`cycle_count.create` 审计带层/抽盘区域/比例/锁定格数；单号 10 位十六进制；异常包列表合计只计未作废行（`total` 仍按筛选）。建单前只读预检不提供（规格 §2.2 延期）。
- **t5 收口（2026-12-04，未合并 master）**：t7 复审 pass；L3 代码 `f49464a3` 单测 **921/921**、主 E2E **435/436**（唯一失败 FL-09 `list-ux-a-resize` outbound 长任务 52ms，既有环境 flaky、L-6 例外；隔离 repeat5 9/10）、目录 **20/20**。首轮 `2c1efe13` 的 cycle-count 失败为测试选择器（strict mode 命中页头+对象链接），修复后重做 L3；按纪律未宣称 L3 全绿、未重跑同 SHA。验收 `docs/P3_0E_ACCEPTANCE.md`；**已按 FL-09 例外合并 master `26503937`（parents `972eb0a5`+`5f92beeb`），049 已应用预览（指纹 127/4637/1393.1562 不变），未写样本库；下一批 P3-1/P3-2**。
- **Web（t3，2026-12-04）**：`features/exception-packages/*` 台账页 `/exceptions`（日期范围/仓库/货主/商品/原因/状态筛选、合计包数、登记抽屉、admin 作废）；`features/cycle-count/*` 列表 `/cycle-counts`（到期提示、层/周期/状态筛选、建单抽屉、作废）与详情 `/cycle-counts/:id`（聚合层包/吨或桶层逐桶件数录入、差异、预览回写、作废、审计时间线）；库存页聚合层/件重桶层各加「区域」「包装特征」列与 `rough-location/drawer`，全部层只在展开分层明细显示并维护各层值。侧栏库存组 15→17（`DECISION_LOG` P3E-14），1280×800 侧栏内部滚动。

## 9. P3-2 完整 StockBalance 与删除 `stock` 视图（051，已完成并合并 master `1704078a`，代码/L3 `32bc152a`）

- **迁移**：`apps/api/migrations/051_stock_view_drop.{up,down}.sql`；`migrate.ts` 注册 `051_stock_view_drop`，`db/stock-view-migration.ts` 提供 `preflightStockViewDrop`/`guardStockViewDown`。up 只 `DROP VIEW stock`（校验视图=aggregate UNION legacy、列/类型、legacy 全软删 0/0、`product_id` 可解析）；down 重建 050 视图（`ALGORITHM=UNDEFINED SQL SECURITY INVOKER`），回退顺序 051 → 050。051 后 `stock` 名称不存在，`stock_legacy` 保留。
- **表名解析**：`db/schema-support.ts` 的 `stockAggregateReady`/`stockReadTable` 按 `information_schema` 返回 `stock_aggregate` 或 `stock`（未应用 050 的旧库）；按 `readCacheClock.version` 缓存/失效，迁移 down 后不会继续命中旧表。
- **读模型**：`features/stock/balance.ts` 补齐 `getAggregate`/`aggregateRows`/`getBuckets`/`bucketBalances`/`cellBalances(db,filter,at)`/`totalPackages`/`totalWeightGrams`/`totalTonnes`/`available`；`pendingByLayer` 键改为仓库+货主+商品（`pending-query.ts` 用 `o.owner_code`，兼容未应用 044 的旧库），`layerDeltaColumns` 供看板复用。写服务仍在各写入模块，`StockBalance` 只读。
- **消费方**：库存列表/导出（`web-lists/stock.ts`、`web-exports/pending-stock.ts`）用 `cellBalanceSource`/`pendingByLayer`；旧 `/stock`（`outbound/read-models.ts`）用 `cellBalances`；选桶候选（`shipments/bucket-options.ts`）用 `getBuckets`；`stock-balance.test` 覆盖 `getAggregate`/`cellBalances(at)`/`available`。报表锚点（`reports/anchors.ts`）、看板 CTE（`analysis/movement-query.ts`）、盘点/循环盘点（`stocktake/*`、`cycle-count/*`）、主数据守卫、单据证据（按仓+货主+商品）、负库存告警、粗位置、备份基线按 `stockReadTable` 解析表名；写入事务内锁定/校验 SQL 仍留在各写入模块，仅换表名。备份/恢复不再含 `stock` 视图。
- **测试/夹具**：新增 `apps/api/tests/stock-view-drop-migration.test.ts`（051 up/down/再 up、拒绝条件、逐行指纹）与 `stock-balance.test.ts`（聚合/桶/合计/owner 可用量/只读）；050 测试隔离到 through 050；全量 down 链补 051 一步；最新 schema 测试/脚本/E2E 读 SQL 改 `stock_aggregate`，`through<050` 保留 `stock`。
- **验收/L3（t5）**：`docs/P3_2_ACCEPTANCE.md`；`32bc152a` 一次常规 L3——完整单测 936/936、E2E 主 436/436 + 目录 20/20（exit 0/flaky 0）；`check:preflight`/`build` exit 0；**051 已应用预览（`stock` 视图删除；aggregate 126 行/4637 包/1393.1562 吨、legacy 1、journal 846、bucket 0）、已合并 master `1704078a`（parents `037a3ddd` + `ce1460c1`）；合并后收尾仅 docs/.dsh；P3 完成、下一批 P5-0**。

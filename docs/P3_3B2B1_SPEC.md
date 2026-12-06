# P3-3b2b-1 桶级盘点与桶级调整：本批理解 + 短规格（047）

> 批次：P3-3b2b-1（P3-3b2b 的前半段），分支 `codex/p3-3b2b1-bucket-stocktake`，起点 `master@6c16f8e`（P3-3b2a 合并后收尾），迁移 **047**。
> 本批**只做**：按完整桶键逐桶盘件数（明盘）、沿用同仓锁仓、差异预览/回写/作废；桶级手工调整（件数、货主定位、原因）；**只动桶层**、不转聚合；Web 盘点页支持桶层并给出桶调整入口。
> **不做**：报表/工作台并入实桶、`StockBalance`/「全部层」合并视图、旧聚合切换工具（保留/可重建/实盘/影子/接管）、入库件重单撤销/更正、桶层发现行/盲盘、桶层 XLSX 导出、聚合层调整改造。
> 口径以本文件为准；`P3_3B_SPEC` §3/§4/§5.4 的桶键、层契约、影子/切换语义不回改。验收记录在 `archive/acceptance/P3_3B2B1_ACCEPTANCE.md`（收口批产出）。
> **状态（2026-12-03）**：t1 规格 + **047**；t2 桶层盘点/调整 API；t3 Web；t4/t7/t9 findings 已修（t6/t8/t10），**t11 复审 pass**；**t5 收口完成；已按用户批准以 `--no-ff` 合并 master `1f9e578`（parents `6c16f8e` + `af93034`，origin/master 同步；代码/L3 `36e6c28`）**：完整单测 **873/873**、完整 E2E **主 416/416 + 目录 20/20**（exit 0/flaky 0）；**047 已应用预览、指纹不变**；合并后收尾 `codex/p3-3b2b1-closeout` 仅 docs/.dsh，不再合并。验收 [P3_3B2B1_ACCEPTANCE.md](./archive/acceptance/P3_3B2B1_ACCEPTANCE.md)。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 范围 | ① **桶层盘点**：建单时显式选择 `inventory_layer='bucket'`；按 `warehouse + owner + product_id + batch_id(NULL=无批号) + grade(NULL=未分级) + piece_weight_grams` 逐桶快照系统件数，录入实盘件数；差异预览后回写；作废释放锁仓；② **回写只动桶层**：更新 `stock_buckets.pieces` 并写 `inventory_layer='bucket'` 流水（聚合列全 0），**不写/不置 0 聚合层 `stock`，不写 `stock.bucket_switch`、不转聚合**；③ **桶级手工调整**：对已有实桶按完整桶键调整件数（`piecesDelta` + `expectedPieces` 乐观校验），货主作为桶键必需项显式定位、原因必填；只写桶层流水与审计；④ **047**：盘点头加 `inventory_layer`，新增桶层快照/读数两表（NULL 归一键、不可变快照、读数版本）。 |
| 涉及文件 | `docs/P3_3B2B1_SPEC.md`（本文件）、`docs/P3_3B_SPEC.md`、`docs/STOCKTAKE_SPEC.md`、`docs/DECISION_LOG.md`、`docs/IMPLEMENTATION_PLAN.md`、`apps/api/migrations/047_bucket_stocktake.{up,down}.sql`、`apps/api/src/db/migrate.ts`、`apps/api/src/db/bucket-migration.ts`、`apps/api/tests/bucket-stocktake-migration.test.ts` + 既有「固定次数回退」迁移测试；t2/t3 实现文件见 §9。 |
| 必须守住的不变量 | ① **一层只算一次**：桶层盘点/调整只改 `stock_buckets.pieces` 与桶行流水；聚合层 `stock`、聚合流水、040 快照的聚合口径不得被本批改写；② 桶行聚合列 `packages_delta/tonnes_delta` 与 `packages_*/tonnes_*` 全 0，必须带完整桶键（无批号/未分级为 NULL）与 `product_code` 历史别名；③ 桶键件重是**完全相等的具体单件重量**（整数克、100g 整数倍），不按区间/档位/平均件重；④ 无批号=无等级，等级禁止空串；⑤ 只读/只写 `is_shadow=0` 实桶，影子桶不参与快照、差异、回写与调整；⑥ 回写/调整后 `stock_buckets.pieces ≥ 0`，且逐桶键 `SUM(pieces_delta)` 与 `pieces` 前后值一致；⑦ 同仓仍只允许一张进行中盘点（沿用 `stocktake_windows`），盘点期间该仓入/出库确认、库存调整、撤销/更正全部 409；⑧ 端侧不写桶、不确认库存；Web 是唯一确认点。 |
| 明确不做 | 桶层盲盘与揭示；桶层盘盈发现行（快照外新桶键）；桶层 XLSX 空白表/结果导出；报表/工作台并入实桶、删除「仅聚合层」提示；聚合→桶切换/影子/接管（含 `P3_3B_SPEC` §5.3 的「实盘切换」）；`StockBalance`/「全部层」视图；库存调整聚合层改造；入库件重单撤销/更正（保持 409 `BUCKET_LAYER_UNSUPPORTED`）；P2-6 导入；历史单据迁移；桶键/`is_shadow` 语义变更。 |
| 验证 | L0 `check:preflight`；047 up/down/再 up、up 半迁移守卫、down 数据守卫、桶键 NULL 唯一性/精度/等级依附批次/FK 负例、快照不可变触发器、库存/流水指纹不变；定向 API 单测（建单/计数/预览/回写/作废/调整/锁仓/422 零写入）；受影响 E2E（盘点页桶层、库存页桶调整）；L2 构建；L3 由收口批执行。 |

## 2. 范围与边界

### 2.1 分层盘点模型（本批确立）

- `stocktakes.inventory_layer ∈ {'aggregate','bucket'}`，默认 `aggregate`（历史行由默认值回填，不回写业务数据）。**一张盘点单只盘一层**：
  - `aggregate`：沿用现有产品快照（包/吨），行为不变；
  - `bucket`：只按桶键快照/录入/回写件数，**不看也不改聚合层**。
- 同仓同时只能有一张进行中盘点（`stocktake_windows` 唯一约束不变）；聚合层与桶层盘点**串行**，不能并行。
- 两层库存可能同时存在；各层盘点互不覆盖，**本批不提供「全层」合并盘点或合并差异**（归后续批次）。页面在创建/详情显著标注「仅盘<层>；另一层不参与本次盘点」。
- **不得把未盘的层当作 0**：混合仓要盘全，必须分别建聚合层单与桶层单（串行）并各自回写；不得只盘一层就把另一层当 0，也不得把桶盘点结果当作聚合层结果后宣称「全盘完成」。
- **取代 P3-3b1 的临时守卫**：`POST /stocktakes` 不再因为该仓存在实桶而整体拒绝聚合层盘点；改为按请求的层分开建单，并在页面标注层。原 `STOCKTAKE_BUCKET_LAYER_UNSUPPORTED` 建单拒绝删除；桶层自身不再返回该错误。

### 2.2 本批不做（含明确延期）

| 项 | 处理 | 去向 |
|---|---|---|
| 桶层盲盘/揭示 | `inventoryLayer='bucket'` + `mode='blind'` → 422 `STOCKTAKE_BUCKET_BLIND_UNSUPPORTED`；页面桶层只提供明盘 | 后续批次 |
| 桶层盘盈发现行（快照外新桶键） | 保存/回写时桶键不在快照 → 422 `STOCKTAKE_BUCKET_LINE_MISSING`；不新建桶 | 后续批次；现场新桶先按入库/后续发现行处理 |
| 桶层 XLSX 导出 | 接口 422 `STOCKTAKE_BUCKET_EXPORT_UNSUPPORTED`；页面导出按钮禁用并提示 | 后续批次 |
| §5.3 聚合→桶「实盘切换」 | 不实现；桶层盘点**不把聚合 cell 置 0、不写成对切换流水** | 切换工具批次 |
| 报表/工作台并入桶 | 保持 P3B1-1 的「仅聚合层」提示 | P3-3b2b-2 |
| 全层视图/`StockBalance` | 不实现 | P3-1/P3-2 后续 |
| 入库件重单撤销/更正 | 保持 409 `BUCKET_LAYER_UNSUPPORTED` | 后续批次 |
| 聚合层库存调整改造 | `stock.adjust` 聚合路径不变；桶调整走新接口 | 不在本批 |

## 3. 047 迁移：盘点头分层 + 桶层快照/读数

### 3.1 盘点头分层

```sql
ALTER TABLE stocktakes
  ADD COLUMN inventory_layer VARCHAR(16) NOT NULL DEFAULT 'aggregate' AFTER scope_kind,
  ADD CONSTRAINT stocktake_inventory_layer_chk CHECK(inventory_layer IN ('aggregate','bucket'));
```

- 历史盘点行自动为 `aggregate`，不重标、不删改任何业务数据；库存/流水指纹不变。
- 盲盘与桶层的组合由服务层拒绝，不用数据库 CHECK 固化（后续支持桶层盲盘时无需再改 CHECK）。

### 3.2 `stocktake_bucket_snapshots`（不可变桶键快照）

| 列 | 类型 | 说明 |
|---|---|---|
| `stocktake_id` | `CHAR(36) NOT NULL` | FK → `stocktakes(id)` |
| `owner_code` | `VARCHAR(80) NOT NULL` | FK → `master_owners(code)`；桶货主，必填、不推断 |
| `product_id` | `CHAR(36) NOT NULL` | 商品 UUID；`(owner_code, product_id)` → `master_products(owner_code,id)` |
| `product_code` | `VARCHAR(80) NOT NULL` | 商品编码快照（历史别名/展示） |
| `product_name` | `VARCHAR(200) NOT NULL` | 商品名称快照（展示） |
| `batch_id` | `CHAR(36) NULL` | 空=无批号；`(batch_id, product_id)` → `product_batches(id,product_id)` |
| `grade` | `VARCHAR(32) NULL` | 空=未分级；禁止空串；`batch_id` 为空时必须为空 |
| `batch_key` / `grade_key` | 生成列 `IFNULL(...,'') STORED` | NULL 归一键（同 044/046） |
| `piece_weight_grams` | `INT NOT NULL` | 具体单件重量，`>0` 且 100 的整数倍 |
| `pieces` | `INT NOT NULL` | 快照系统件数，`>=0` |

- 主键：`(stocktake_id, owner_code, product_id, batch_key, grade_key, piece_weight_grams)`；同一盘点同一桶键只有一行。
- 索引：`(stocktake_id, product_code)`（明细展示）、`(owner_code, product_id)` 与 `(batch_id, product_id)`（FK）。
- 不建到 `stock_buckets` 的外键：`stock_buckets` 主键含 `is_shadow`，无法用 FK 表达「只引用实桶」；快照创建只从 `is_shadow=0` 取数，回写时按完整桶键加锁复核。
- **不可变**：`BEFORE UPDATE` / `BEFORE DELETE` 触发器直接 `SIGNAL SQLSTATE '45000'`（与 009 快照同口径）；单条 `SIGNAL` 语句，避免迁移切分问题。
- 快照只收**当前实桶且 `pieces>0`** 的桶键；零件实桶不生成行（本批不提供空桶盘盈，见 §2.2）。

### 3.3 `stocktake_bucket_readings`（逐桶读数）

| 列 | 类型 | 说明 |
|---|---|---|
| `stocktake_id` / `owner_code` / `product_id` / `batch_id` / `grade` / `batch_key` / `grade_key` / `piece_weight_grams` | 同快照 | 复合 PK，同时作为快照复合外键子列 |
| `pieces` | `INT NULL` | 实盘件数；**NULL=未盘，不当作 0**；`>=0` |
| `revision` | `INT UNSIGNED NOT NULL DEFAULT 0` | 行级并发版本 |
| `updated_by` / `updated_at` | `VARCHAR(80) NULL` / `DATETIME(3) NULL` | 最近录入人/时间；FK `updated_by` → `owner(username)` |

- 主键同快照键；复合 FK 指向 `stocktake_bucket_snapshots` 的同名键 `ON DELETE RESTRICT`；`updated_by` FK。
- CHECK：`pieces IS NULL OR pieces>=0`、件重 `>0` 且 100 的整数倍、等级依附批次、等级非空串。
- 创建时由服务端从快照 `INSERT ... SELECT` 生成读数行（`pieces=NULL`），与快照同一事务。

### 3.4 up / down / 注册

- up：`SET SESSION lock_wait_timeout=5`；先拒绝半迁移（列/表已存在），加列与 CHECK，建两表与触发器；**不触碰 `stock`/`stock_journal`**。
- down：`migrate.ts` 的 `guardedTables` 先拒绝两表有任何行（快照/读数是盘点证据，禁止随迁移删除）；自定义 down guard 再拒绝 `stocktakes.inventory_layer='bucket'` 的表头；然后 `DROP TABLE stocktake_bucket_readings` → `stocktake_bucket_snapshots` → 删除盘点头 CHECK/列。
- 注册：`migrate.ts` 条目 `{ id: '047_bucket_stocktake', guardedTables: ['stocktake_bucket_snapshots', 'stocktake_bucket_readings'] }`，并接 `preflightBucketStocktakeUp` / `guardBucketStocktakeDown`（`db/bucket-migration.ts`）。
- 既有「按固定次数回退」的迁移测试各补一次 047 回退（046 之后、045 之前的空表回退）；新增 047 up/down/再 up、触发器与约束负例、历史盘点头回填 `aggregate`、指纹不变测试。
- 迁移号：**047 归 P3-3b2b-1；P2-6 顺延 048**。之后仍取当时下一可用号，不预锁。

## 4. 桶层盘点 API

### 4.1 建单（`POST /api/v1/stocktakes`）

- 契约增加 `inventoryLayer: 'aggregate'|'bucket'`（默认 `aggregate`）；`mode` 默认 `open`。
- `bucket` + `blind` → 422 `STOCKTAKE_BUCKET_BLIND_UNSUPPORTED`（任何写前拒绝）。
- `bucket` 建单在 `lockInventoryWriter`、仓库有效、`assertWarehouseOpen`、幂等重放之后：
  1. 按 `scope_kind`（全部/指定商品）从 `stock_buckets b JOIN master_products p` 取 `is_shadow=0 AND pieces>0` 的桶键；商品资格 = `p.inventory_eligible=1 AND p.source_del_flag=0`；指定商品只取 `p.active=1`，全仓允许停用商品（与聚合快照一致）；
  2. 写 `stocktake_bucket_snapshots`，计算 `snapshot_hash`（按完整桶键稳定排序）与 `line_count`；
  3. 同事务 `INSERT ... SELECT` 生成 `stocktake_bucket_readings`（`pieces=NULL`）；
  4. 无任何桶 → 422 `EMPTY_BUCKET_STOCKTAKE`（桶层不能生成零库存快照，因为没有桶键可盘）；
  5. 写审计与幂等结果、创建锁仓窗口。
- 聚合层建单保持原逻辑（产品快照/读数/发现行），只多写 `inventory_layer='aggregate'`；不再因存在实桶而拒绝。

### 4.2 列表/详情/明细

- `GET /stocktakes` 与 `GET /stocktakes/:id` 返回 `inventoryLayer`；列表支持可选 `inventoryLayer` 筛选并显示层标签（聚合层/件重桶层）。
- `GET /stocktakes/:id/lines` 按层分支：
  - `bucket`：每行一个桶键，返回 `productCode/productName/productModel` 与 `bucket:{ownerCode,ownerName,batchId,batchNo,grade,pieceWeightGrams}`；沿用 `snapshot/actual/packages/weightGrams` 字段时：`packages=件数`、`weightGrams=件数×piece_weight_grams`（折吨仅展示），`packagesDelta/weightDeltaGrams` 为件数/折吨差异。
  - 分页/关键字沿用（商品编码/名称/批号），每页上限不变。
- 盘点头汇总：`snapshotPackages/actualPackages/packagesDelta` 在桶层表示件数；`*WeightGrams` 为桶折吨合计（整数克）。聚合层字段含义不变。
- 桶层不返回/不生成发现行；`GET /stocktakes/:id/export` 返回 422 `STOCKTAKE_BUCKET_EXPORT_UNSUPPORTED`。

### 4.3 保存读数（新 `PUT /api/v1/stocktakes/:id/bucket-lines`）

请求（`Idempotency-Key` 必填；Web 登录 + 同源）：

```json
{
  "ownerCode": "…",
  "productCode": "…",
  "batchId": "uuid|null",
  "grade": "string|null",
  "pieceWeightGrams": 305500,
  "pieces": 12,
  "expectedRevision": 3
}
```

- 服务端按完整桶键（NULL 安全）在 `stocktake_bucket_readings` 定位；缺行 → 422 `STOCKTAKE_BUCKET_LINE_MISSING`；行 `revision` 不符 → 409 `STALE_READING`（输入保留）。
- 校验件数 `>=0`、`pieces` 为整数；件重/批次/等级由快照决定，客户端不得改键（键不匹配即缺行）。
- 同事务更新读数（`revision+1`、`updated_by/updated_at`）、盘点头 `revision+1`、审计、幂等结果；盲盘隐藏逻辑不适用于桶层（桶层无盲盘）。
- 聚合层沿用 `PUT /stocktakes/:id/lines/:product`；对桶层单调用旧路由 → 422 `STOCKTAKE_LAYER_MISMATCH`，反之亦然。

### 4.4 差异预览（`GET /stocktakes/:id/preview`）

- 契约形状不变（`stocktake + token + unposted + blockers`），按层计算：
  - `bucket`：逐桶比较快照 `pieces` 与读数 `pieces`；未录（NULL）→ `STOCKTAKE_INCOMPLETE` 阻断；当前 `stock_buckets.pieces` 与快照不符 → `STOCKTAKE_STOCK_DRIFT`；全仓范围内存在快照外 `pieces>0` 实桶 → 同样视为漂移/额外行阻断；
  - 继续记录现有未入账清单 ACK 与 `journal_watermark`；token 必须绑定桶读数 `(完整桶键, revision)` 集合、快照 hash、清单、水位与 header revision，任一变化旧 token 失效。
- 桶层**不返回聚合层差异**；页面明确「本次仅件重桶层」。

### 4.5 回写（`POST /stocktakes/:id/post`）

锁序与聚合层一致：`lockInventoryWriter` → 盘点头 `FOR UPDATE` → 未入账单据锁 → 幂等重放 → `lockCounting`（校验窗口归属）→ 预览/令牌/ACK → 逐桶写入 → 终态/释放窗口/审计/幂等。

逐桶写入（仅差异行）：

1. 按快照键 `SELECT ... FROM stock_buckets WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_key=? AND grade_key=? AND piece_weight_grams=? AND is_shadow=0 FOR UPDATE`；缺行或当前 `pieces<>快照 pieces` → 409 `STOCKTAKE_BUCKET_DRIFT`，整笔回滚；受影响行数必须为 1。
2. `UPDATE stock_buckets SET pieces=实盘件数, updated_at=UTC_TIMESTAMP(3)`；空桶保留行（`pieces=0`），不删除。
3. 写一行桶层 `stock_journal`：`inventory_layer='bucket'`、完整桶键、`product_code` 当前编码、`pieces_delta=实盘-快照`、`pieces_before/after`、`packages_delta=tonnes_delta=0`、`packages_before/after=tonnes_before/after=0`、`effective_date/effective_date_source` 按操作归属日（`stocktake.post`），`operation_id` 为本次操作，`order_id/inbound_receipt_id/correction_id/source_line_id` 均 NULL。
4. 校验本次写入差异行数 = 预览 `changedCount`（不一致 409 回滚）；更新 `stocktakes.status='completed'`、`operation_id`、`revision+1`、`close_reason`；释放 `stocktake_windows`；写审计与幂等结果。
5. **禁止**：写 `stock`、写聚合行、写 `stock.bucket_switch`、把桶件数并入聚合包数、按聚合余额拆分/置 0。任一步失败整笔回滚，盘点保持进行中。

### 4.6 作废（`POST /stocktakes/:id/void`）

- 原有接口不变：不改库存/流水、保留已录数据、释放锁仓、终态 `voided`；桶层同样适用（不删除快照/读数，作为审计证据）。
- 作废后不可重开，只能新建；重复作废按原错误返回。

### 4.7 错误码（中文直出）

| 码 | HTTP | 场景 |
|---|---|---|
| `STOCKTAKE_BUCKET_BLIND_UNSUPPORTED` | 422 | 桶层 + 盲盘 |
| `EMPTY_BUCKET_STOCKTAKE` | 422 | 范围内没有 `pieces>0` 实桶 |
| `STOCKTAKE_LAYER_MISMATCH` | 422 | 用聚合/桶路由操作另一层盘点单 |
| `STOCKTAKE_BUCKET_LINE_MISSING` | 422 | 保存/回写使用的桶键不在快照 |
| `STOCKTAKE_BUCKET_DRIFT` | 409 | 回写时桶件数已变化/桶缺失，整笔回滚 |
| `STOCKTAKE_BUCKET_EXPORT_UNSUPPORTED` | 422 | 桶层导出（延期） |
| `STALE_READING` | 409 | 读数版本过期（沿用） |
| `STOCKTAKE_INCOMPLETE` / `STOCKTAKE_STOCK_DRIFT` / `STOCKTAKE_WINDOW_LOST` | 409 | 沿用现有语义 |
| `WAREHOUSE_STOCKTAKE_PAUSED` | 409 | 盘点窗口内调整/确认（沿用） |
| `SCHEMA_NOT_MIGRATED` | 409 | 数据库未应用 047 时请求桶层盘点（fail closed，不拼桶表 SQL） |

## 5. 桶级手工调整 API

### 5.1 路由与请求

`POST /api/v1/stock/bucket-adjustments`（Web 渠道、登录 + 同源、管理员守卫与聚合调整一致；`Idempotency-Key` 必填）：

```json
{
  "warehouseCode": "…",
  "ownerCode": "…",
  "productCode": "…",
  "batchId": "uuid|null",
  "grade": "string|null",
  "pieceWeightGrams": 305500,
  "piecesDelta": -2,
  "expectedPieces": 12,
  "reason": "实物核对后更正"
}
```

- **货主是桶键必需项**：必须显式传 `ownerCode`，服务端不推断默认货主/候选；这落实 P3B1-3 中「库存调整货主」的桶层口径。`ownerCode` **只是定位字段，不是可修改的调整字段**。
- 本批**没有「调整货主」动作，也不按普通调整字段处理货主**：货主+商品由 `master_products(owner_code,id)` 绑定，改货主等于改商品归属/货权，属转移业务，**另排批次**；本批只调已有实桶的**件数 + 原因**，不跨货主、不新建桶键。
- 桶必须已存在（`is_shadow=0`）：不存在 → 422 `BUCKET_NOT_FOUND`，**不新建桶键**；件重/批次/等级不可通过调整修改。

### 5.2 服务端校验与写入

1. `lockInventoryWriter` → 幂等重放 → 仓库有效 + `assertWarehouseOpen` → 货主有效（`activeMaster`）→ 商品有库存资格、启用、未软删且属于该货主 → 批次存在且属于商品/货主 → 等级依附批次/非空串 → 件重整数克且 100 的整数倍。
2. `SELECT ... FROM stock_buckets WHERE 完整桶键 AND is_shadow=0 FOR UPDATE`；缺行 422；`pieces <> expectedPieces` → 409 `STALE_BUCKET`（提示刷新，输入保留）。
3. `after = before + piecesDelta`；`piecesDelta<>0`；`after>=0` 且不超过 `INT` 上限；否则 422 `INSUFFICIENT_BUCKET_STOCK` / `BUCKET_OVERFLOW`。
4. 创建 `inventory_operations`，类型 **`stock.adjust`**（不新增枚举），`target_id = ${warehouseCode}/${productCode}`（与聚合调整的引用解析兼容），`reason` 落操作。
5. `UPDATE stock_buckets SET pieces=after, updated_at=UTC_TIMESTAMP(3)`；写一行桶层流水（同 §4.5 第 3 步字段；`pieces_delta` 为调整量）；归属日/关账守卫按 `effectiveDateFor` + `assertPeriodsOpen`；写审计（before/after 含完整桶键与件数）；保存幂等结果。
6. **禁止**写 `stock`/聚合流水、删除空桶、改桶键、把调整量转成聚合包/吨；任一步失败整笔回滚。

### 5.3 边界与错误

| 码 | HTTP | 场景 |
|---|---|---|
| `BUCKET_NOT_FOUND` | 422 | 桶键不存在或不是实桶（含影子桶） |
| `STALE_BUCKET` | 409 | 当前件数≠`expectedPieces` |
| `INSUFFICIENT_BUCKET_STOCK` | 422 | 调整后件数为负 |
| `BUCKET_OVERFLOW` | 422 | 超过 `INT` 上限 |
| `BUCKET_KEY_INVALID` | 422 | 货主缺失/批次等级不合法/件重非 100g 整数倍（实现中货主/商品/批次失效分别复用 `MASTER_DATA_INACTIVE`/`PRODUCT_NOT_INVENTORY`/`BUCKET_BATCH_MISMATCH`/`LINE_BATCH_NOT_FOUND`，同为 422） |
| `WAREHOUSE_STOCKTAKE_PAUSED` / `PERIOD_CLOSED` | 409 | 沿用现有守卫 |

## 6. Web（t3）

- **不新增路由/侧栏**：盘点页与库存页复用现有入口。
- 盘点新建抽屉：新增「盘点层」二选一（聚合层默认 / 件重桶层）；选桶层时模式固定明盘并显示说明；提交后按层进入详情。无桶时显示后端 `EMPTY_BUCKET_STOCKTAKE` 中文提示。
- 列表：层标签列/角标（聚合层 / 件重桶层）；进行中/已完成/已作废、差异、锁仓时长等沿用。
- 详情（桶层）：表列为 商品/型号/批号/等级/具体件重(kg)/系统件数/实盘件数/差异件数/折吨(只读)；录入抽屉只填实盘件数（整数≥0）；合计显示「盘盈/盘亏 X 桶 / ±Y 件」；**本批未实现「只看差异/只看未盘」过滤（聚合盘点页同样没有该开关/API 参数），已在 `DECISION_LOG` P3B2B1-9 登记延期**；盲盘揭示、发现行、导出入口在桶层隐藏或禁用并给中文提示；回写抽屉沿用原因/预览令牌/未入账 ACK；作废沿用。
- 库存页「件重桶层」面板：行操作新增次操作「调整件数」（admin），抽屉显示只读桶键与货主/商品/型号/批号/等级/具体件重、当前件数、调整量、调整后预览、原因；`STALE_BUCKET` 保留输入并刷新；不新增主操作，不与主操作并排。
- 文案按 `UX_STANDARDS` 中文映射，不展示 UUID/内部编码；颜色/间距只用 token；1440/1280 截图存 `.local/evidence/`，不进 Git。

## 7. 测试与验收（t2/t3/t4/t5）

- **047 迁移**：up/down/再 up；半迁移预检；down 有桶快照/读数或桶层盘点头拒绝；历史盘点头回填 `aggregate`；桶键 NULL 唯一性、`pieces>=0`、100g 精度、等级依附批次/空串、批次跨商品、商品跨货主负例；快照 UPDATE/DELETE 被触发器拒绝；`stock`/`stock_journal` 指纹不变。
- **建单/锁仓**：桶层建单生成快照+读数、无桶 422、盲盘 422、同仓第二张 409、建单后该仓入库/出库确认/调整/撤销/更正 409、其他仓正常；聚合层建单在存在实桶时不再被整体拒绝（分层标注）。
- **计数/预览**：按完整桶键保存、NULL 批次/等级键、版本冲突、未录阻断、快照漂移、快照外正件数桶（全仓）阻断、token 随读数/清单变化失效、盲盘路由拒绝。
- **回写**：差异只写桶层；`stock` 与聚合流水零变化；桶流水逐键 `SUM(pieces_delta)` 与 `stock_buckets.pieces` 一致、聚合列全 0；零差异回写只终结不写流水；写库中途失败整笔回滚且盘点仍进行中；重复回写只生效一次；作废零写入并释放窗口。
- **调整**：件数增减/归零保留桶行、`expectedPieces` 过期 409、缺桶/影子桶 422、负件数 422、批次/等级/货主校验 422、盘点窗口内 409、关账 409、幂等重放、审计 before/after、`stock` 不变、桶流水一致。
- **回归**：聚合盘点（明盘/盲盘/发现行/导出）不变；入库建桶、出库扣桶、撤销/更正、as-of/040 快照/库存列表/来源小计等已适配总量 = 聚合 + 实桶；报表/工作台「仅聚合层」提示仍在；`npm run check:preflight`、`npm run build`、受影响 E2E。
- **F1 验收资产缺口（2026-12-03，t6 修复）**：`scripts/sql/verify-stocktake.sql` 原聚合 query3 未按 `t.inventory_layer` 作用域，桶层盘点的差异流水没有 `stocktake_snapshots`/发现行，被 `(s.product_code IS NULL AND d.id IS NULL)` 误计 mismatch。复现：单跑 `stocktake.spec.ts` **3/3**；与 `stocktake-buckets.spec.ts` 同库顺序 **5 passed / 1 failed**（`stocktake.spec.ts:87`，query3 mismatches=2；证据 `.local/e2e-t4-control.log`、`.local/e2e-t4-pair.log`）。t6 给 query3 加 `inventory_layer='aggregate'` 并补桶层差异/前后值/流水约束/当前余额/分层不变量查询；修复后同序 **6/6**（`.local/e2e-t6-pair.log`）。**这是旧验收 SQL 的资产缺口，不是产品回归；不修改产品业务逻辑。**
- **T7-F1 跨 spec 顺序风险（2026-12-03，t8/t10 修复）**：t6 的 query7「桶当前余额 = 最后一条桶流水 after」原为全局校验；既有 `outbound-bucket-ui.spec.ts:386` 为模拟并发直接 `UPDATE stock_buckets SET pieces=0`（无流水），使 `outbound-bucket-ui + stocktake-buckets + stocktake.spec` 同库顺序下 `stocktake.spec` 的 verify SQL 失败（连续 3 次 **9 passed / 1 failed**；offender `W04/306000`，`pieces=0` vs `last_after=1`）。t8 把 query7 限定到**已完成桶层盘点涉及的桶键**（`EXISTS stocktake_bucket_snapshots + status='completed'`），t10 补 `AND t.warehouse_code=j.warehouse_code`（另一仓同桶键不再误报；跨仓探针 base=0 → 他仓裸改=0 → 还原=0 → 本仓裸改=1）。桶盘点自身差异守恒/前后值/流水约束仍由 query4/5/6 覆盖。**跨 spec 风险：测试可能直接改桶件数而不写流水，verify SQL 不得把全局桶余额当跨 spec 断言；新增直接改桶的 spec 时必须重跑 3-spec 组合。** 修复后同库顺序 mix2–mix4 **10/10 连续 3 次全绿**（t10 复跑 mix1–mix3 亦 10/10）；证据 `.local/e2e-t8-mix1.log`～`mix4.log`、`.local/e2e-t10-mix1.log`～`mix3.log`。
- **T9-F1 测试资产修复（2026-12-03，t10）**：`outbound-bucket-ui.spec.ts` 的 `batchNo=C-${randomUUID().slice(0,8)}` 可能包含子串 `306`（8 位十六进制任一 3 位窗口命中概率约 **1/680**），原断言 `not.toContainText('306')` 会误报 306 桶未删除（t8 mix1 实测批号 `C-cc306fca`）。t10 将断言改为按桶行文本 `not.toContainText('306 kg')` / `toContainText('305.5 kg')`，**不删断言、不放宽覆盖**；处置登记 `E2E_FLAKE_LEDGER` FL-16。改前 t8 mix1 1 次失败（9 passed/1 failed）；改后单用例 `--repeat-each=5` **5/5**、3-spec 同库顺序 **10/10 × 3 次**；证据 `.local/e2e-t10-repeat5.log`、`.local/e2e-t10-mix1..3.log`。
- 验收边界：代码完成 ≠ 构建通过 ≠ 浏览器验证 ≠ 实体设备/生产验收；不得把本批写成「件重库存全部可用」或「切换/报表已并入」。

## 8. 风险与取舍

1. **为什么盘点头加层而不是新建一套盘点头**：盘点单号、状态、锁仓窗口、ACK、审计、幂等、Web 列表/详情都可复用；另建一套会复制状态机并与 `stocktake_windows` 的唯一锁仓语义冲突。快照/读数按层分表，避免在原产品快照主键上塞桶键。
2. **为什么桶层盘点不置 0 聚合、不写成对切换流水**：本批目标是「盘桶层自身」，不是把历史聚合余额转成桶；`P3_3B_SPEC` §5.3 的切换实盘需要 expected/水位/成对流水与接管链，归切换工具批次。混合仓库按层各盘一次，避免一次盘点同时改两层造成口径不清。
3. **为什么货主是定位项而不是可改项**：`master_products(owner_code,id)` 决定商品归属；改桶货主等于改商品归属，属转移业务。桶调整显式传货主，避免聚合调整曾出现的「货主候选推断」歧义。
4. **为什么不允许调整新建桶/桶层发现行**：新桶键意味着新库存身份，必须由入库（件重实录）或后续受控路径产生；调整只改已有实桶件数，防止凭空造库存。现场发现新桶的盘盈能力显式延期，不用调整冒充盘点。
5. **为什么不支持桶层盲盘/导出**：盲盘隐藏面依赖产品快照投影，桶层需要另一套白名单与令牌；导出列也需另定义。本批先保证计数/差异/回写/作废闭合，两处显式 422/禁用，不静默降级。

## 9. 涉及文件（实现清单）与交接

| 层 | 文件 |
|---|---|
| 契约 | `packages/contracts/src/stocktake.ts`（`inventoryLayer`、桶行/save schema）、`stock-buckets.ts`（调整请求/响应）、`messages.ts`/`stocktake-copy.ts`（中文文案） |
| API | `features/stocktake/{create,read-model,controller,router,save-reading,preview,post,export,visibility}.ts` 按层分支；新建 `features/stocktake/bucket-read-model.ts`、`features/stocktake/save-bucket-reading.ts`；`features/inventory/bucket-stocktake-posting.ts`；`features/stock/bucket-adjust.ts`、`bucket-adjust-controller.ts`、`routes.ts`、`openapi` |
| 迁移 | `apps/api/migrations/047_bucket_stocktake.{up,down}.sql`、`apps/api/src/db/migrate.ts`、`apps/api/src/db/bucket-migration.ts`、`apps/api/tests/bucket-stocktake-migration.test.ts`、既有迁移回退计数测试 |
| Web | `apps/web/src/features/stocktake/{create,list,lines,reading-drawer,post-panel,exports,detail}.tsx`（按层）、`features/stock/bucket-panel.tsx` + 新 bucket adjustment 抽屉/hook；不新增路由/侧栏 |
| 文档/生成物 | `docs/P3_3B2B1_SPEC.md`、`P3_3B_SPEC`、`STOCKTAKE_SPEC`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`（收口）、`docs/api`（`npm run openapi`）、`.dsh`（收口） |

交接：

- t2 只做桶层盘点/调整 API + 单测（047 已由 t1 注册并附迁移测试；t2 不重写迁移）；
- t3（Web）接桶层盘点/调整，补 1440/1280 截图（`.local/evidence/`）；
- t4 独立验证与评审（必须覆盖 §7 的负例/锁仓/回滚/聚合不变）；
- t5 收口 L3、`P3_3B2B1_ACCEPTANCE`、台账/计划/`.dsh`；**已按用户批准合并 master `1f9e578`（origin 同步），合并后收尾仅 docs/.dsh、不再合并**。

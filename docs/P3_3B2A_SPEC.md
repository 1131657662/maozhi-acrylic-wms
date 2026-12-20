# P3-3b2a 出库扣桶：本批理解 + 短规格（046）

## R1 生效补充（2026-12-20；D3 实际库存身份、F16/F17 请求与桶载荷）

> 本节由 R1-W0 写入；**取代**下文/旧决定中“确认与 `bucket-options` 按计划行批次/等级精确相等过滤、实际桶批号/等级取自计划行”的口径（`DECISION_LOG` P3B2A-2/P3B2A-6 已标注部分取代；R1-03/R1-14/R1-15）；其余只读候选、加锁复核、整笔回滚、按原桶扣减/撤销/更正继续生效。旧文保留为历史。

- **D3 限制（P13-WX 兼容，不回退小程序）**：计划行明确指定批号/等级的维度必须精确匹配实际桶；未指定某一维度时该维度通配，允许选择符合其余条件的实际库存；留空不等于“只选未分批/只选未分级”；实际桶自身始终满足“无批号=无等级”。计划行批号/等级只是限制，不是实际库存归属。
- **候选 `GET /outbound/{id}/bucket-options`**：只读 `is_shadow=0 AND pieces>0` 实桶，按单据仓库/货主/商品 + D3 过滤；每个候选返回自己的 `batchId/batchNo/grade/pieceWeightGrams/pieces/weightGrams` 与含行+完整实际桶键的稳定 `id`（跨批同重不碰撞）；行级 `batchId/batchNo/grade` 仅表示计划限制；返回全部候选不截断、不锁库存。
- **确认载荷**：件重行提交 `bucketGroups: [{batchId, grade, amounts:[[pieceWeightGrams, pieces],…]}]`（完整实际桶身份显式随请求；`pieces>0`），或旧对象 `buckets`（≤200 仅兼容/重放），同一行二选一；每行实际桶数 ≤10,000；服务端在同一确认事务内按完整实际桶键 `FOR UPDATE` 复核存在/归属/计划限制/余额，校验 `Σpieces=actualPackages`、`Σpieces×grams=actualWeightGrams`、重复键/换桶/计划不符/不足 409/422 零写入；扣减只按实际完整桶键回原桶；包/吨行/未发行/零实发行不得带桶。`/confirm` 与 `/shipments` 同一上限 192MiB、同一命令语义。
- **Web**：选择器每候选按实际批号/等级/件重显示与独立输入，表单键/合计用完整桶键，提交取候选自身身份组成 `bucketGroups`；10,000 桶分页/虚拟显示全部，不截断不丢输入。旧 `bucketSelections`/`bucketCounts`（只传件重、服务端派生批号等级）**已废弃不实现**。
- **请求上限/预检/文案**：见 `REQUEST_LIMITS_SPEC` §2/§5（normal 10KiB、bucketCommand 192MiB、workList 1MiB 合并兼容预留；Web 实际 UTF-8 字节预检；413 新文案）。
- **状态**：R1 已实现（`52eea023`+`7688bea2`）、t17/t19 独立验证通过（D3/10k 确认/10k 更正 repeat3 3/3）、t22/t23/t33 评审 pass；真实仅等级计划行 065 合并后集成回归与 R22-L2 边界见 [R1_ACCEPTANCE.md](R1_ACCEPTANCE.md)。

> 批次：P3-3b2a（P3-3b2 的前半段），分支 `codex/p3-3b2a-outbound-bucket`，起点 `master@ba4e510`（P3-3b1 合并后收尾），迁移 **046**。
> 本批**只做**：Web 按件重行选具体桶实发、服务端按桶扣减并写桶层流水、发货记录/差异、出库撤销/更正回原桶键、按桶可用量；**不做**盘点、报表、切换、聚合层改造。
> 口径以本文件为准；`P3_3B_SPEC` §3/§4/§5.4/§8 的桶键、层契约、影子/切换语义不回改。验收记录在 `archive/acceptance/P3_3B2A_ACCEPTANCE.md`（收口批产出）。
> **状态（2026-12-03）**：P3-3b2a **已完成并已按用户批准合并 master**（merge `b167f12`，origin 同步；合并后收尾 `codex/p3-3b2a-closeout` 仅 docs/.dsh）；代码/L3 最终 **`ac1a242`**（t1 `e56e679` → t2 `3b24b63` → t3 `7023ad0` → t6 `97f5d68` → t7 pass → t5 `45ac577` + `ac1a242`）；L3 单测 866/866、E2E 主 413/413 + 目录 20/20（exit 0/flaky 0）；046 已应用预览且指纹不变。FL-14 保持 OPEN、FL-15 已关闭；P2-6 顺延 047。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 范围 | ① 出库确认：`measure_mode='piece_weight'` 行按完整桶键选具体桶实发，服务端按桶扣减 `stock_buckets`，只写桶层流水；`package_tonne` 行保持聚合层路径；② 发货记录/差异：发货明细带桶明细（由同事务桶流水派生，不另建重复来源），计划/实发/已更正数量按层一致；③ 撤销/更正：出库单按桶反向/更正必须回**原桶键**（`product_id + batch_id + grade + piece_weight_grams`），不得写聚合行或新建桶；④ 按桶可用量：Web 选桶前读只读候选，确认时服务端加锁复核；⑤ **046**：新增 `document_correction_bucket_lines`，保存桶层更正的完整桶键与前后件数证据。 |
| 涉及文件 | `docs/P3_3B2A_SPEC.md`（本文件）、`docs/DECISION_LOG.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/P3_3B_SPEC.md`、`docs/PRODUCT_MASTER.md`、`apps/api/migrations/046_bucket_correction.{up,down}.sql`、`apps/api/src/db/migrate.ts`、`apps/api/tests/bucket-correction-migration.test.ts` + 既有迁移回退计数测试；实现文件清单见 §9（t2/t3 按此落地）。 |
| 必须守住的不变量 | ① **一行一层**：`piece_weight` 确认只扣桶层、只写桶行；`package_tonne` 只扣聚合层；同一行/同一确认不得同时写两层；② 桶行聚合列 `packages_delta/tonnes_delta` 与 `packages_*/tonnes_*` 全 0，桶行必须带完整桶键与 `product_code` 历史别名；③ 桶键件重是**完全相等的具体单件重量**（整数克、100g 精度），不按区间/档位、不用平均件重；④ 无批号=无等级；桶选择必须与出库行的批次/等级一致；⑤ 可发量只读 `is_shadow=0` 实桶；影子桶永不计、不写流水；⑥ 每次扣减 `stock_buckets.pieces` 必须 ≥0，且与桶流水 `SUM(pieces_delta)` 逐键相等；⑦ 撤销/更正只回原桶键，禁止层间互转、禁止把 305.5kg 的反向写到 306.0kg；⑧ 发货明细的桶明细与桶流水同事务、同 `operation_id + source_line_id`，不产生第二套可漂移的发货桶来源；⑨ 端侧（PDA/小程序）仍只提交作业结果，不扣桶；Web 是唯一确认点；⑩ 不改 `stock` 聚合口径、不改盘点/报表/切换/`StockBalance`。 |
| 明确不做 | 桶级盘点与差异回写；报表/工作台并入桶（保留「仅聚合层」提示）；旧聚合切换工具（保留/可重建/实盘/影子）；`StockBalance` 双层服务与「全部层」合并视图；库存调整的桶层改写（`stock.adjust` 仍只写聚合层）；**入库件重单的撤销/更正仍保持 409 `BUCKET_LAYER_UNSUPPORTED`**（见 §2.2）；P2-6 导入；历史单据迁移；端侧页面；桶键/`is_shadow` 语义变更。 |
| 验证 | L0 `check:preflight`；046 up/down/再 up、down 数据守卫、FK/CHECK 负例、库存/流水指纹不变；定向 API 单测（选桶确认/可用量/撤销/更正/混合层/负库存/幂等）；受影响 E2E（出库确认、发货记录、撤销、更正）；L2 构建；L3 由收口批执行。 |

## 2. 范围与边界

### 2.1 本批做

1. **出库确认按桶实发**（§4）：Web 对 `piece_weight` 行逐桶选件数；服务端校验并扣桶、写桶层流水、写发货明细。
2. **发货记录/差异**（§5）：发货明细展示每行 `measureMode` 与桶明细；计划/实发/已更正按层一致。
3. **出库撤销/更正回原桶键**（§6）：撤销整单与数量更正都按原桶键反向；桶层更正的完整证据落 046。
4. **按桶可用量**（§7）：Web 选桶候选只读接口 + 确认时加锁复核。
5. **046 迁移**（§8）：只为桶层更正证据建表，不动 `stock`/`stock_journal`。

### 2.2 本批不做（含明确延期）

| 项 | 处理 | 原因/去向 |
|---|---|---|
| 入库件重单的撤销/更正 | **保持 409 `BUCKET_LAYER_UNSUPPORTED`**（P3-3b1 t6 的显式拒绝不撤） | 本批标题/范围是「出库扣桶」；入库桶反向需要入库更正链与 Web 入口单独设计，**不能靠本批顺带放开**。由队长排期到后续批次（不属于已定的 P3-3b2b：桶级盘点/报表/切换/全层视图）。 |
| 库存调整写桶层 | 不改；`stock.adjust` 仍只写聚合层 | 桶级调整涉及货主候选与盘点口径（P3B1-3 延期项），留给后续批次。 |
| 桶级盘点 | 保持 P3-3b1 的 422 `STOCKTAKE_BUCKET_LAYER_UNSUPPORTED` | P3-3b2b。 |
| 报表/工作台并入桶 | 保持「仅聚合层」可见提示 | P3-3b2b。 |
| 切换工具、影子提升、`stock.bucket_switch` 写入 | 不新增/不改 | P3-3b2b；本批只读 `is_shadow=0`。 |
| `StockBalance` 服务、`stock`→`stock_aggregate` | 不做 | P3-1/P3-2。 |

## 3. 术语与层契约（不回改）

- **桶键**：`warehouse_code + owner_code + product_id + batch_id(NULL=未分批) + grade(NULL=未分级) + piece_weight_grams`；`batch_key/grade_key` 为 044 生成列，只写 `batch_id/grade`。
- **桶行**：`stock_journal.inventory_layer='bucket'`，`product_id` 非空、`batch_id/grade` 按桶键可空、`pieces_delta/piece_weight_grams/pieces_before/pieces_after` 非空且 `pieces_after-pieces_before=pieces_delta`；`packages_delta=tonnes_delta=0`、`packages_*/tonnes_*` 全 0；`product_code` 必须写商品当前 `code`（历史别名，NOT NULL）。
- **聚合行**：`inventory_layer='aggregate'`，桶键列与 `pieces_*` 全 NULL，聚合 delta/before/after 语义不变。
- **一层只算一次**：总包数 = `Σ aggregate.packages_delta + Σ bucket.pieces_delta`；总吨 = `Σ aggregate.tonnes_delta + Σ bucket(pieces_delta × piece_weight_grams)/1e6`；按桶扣减不写聚合行，因此既有聚合消费者结果不变。

## 4. 出库确认按桶实发

### 4.1 请求契约（`packages/contracts/src/outbound-actual.ts`）

在 `actualQuantitySchema` 增加**可选** `buckets`（严格对象数组，最多 200 项，元素不允许未知字段）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `batchId` | `uuid \| null` | 必须等于出库行的 `batch_id`（无批号=null） |
| `grade` | `string(1..32) \| null` | 必须等于出库行的 `grade`；无批次时必须 null，禁止空串 |
| `pieceWeightGrams` | `int > 0`、`multipleOf(100)` | 具体单件重量；不是区间/档位 |
| `pieces` | `int > 0`、≤ `OUTBOUND_ACTUAL_MAX_PACKAGES` | 本桶实发件数（1 件 = 1 包） |

规则：

- `measure_mode='piece_weight'` 的行：`buckets` **必填且 ≥1 项**；`actualPackages` 必须等于 `Σ pieces`，`actualWeightGrams` 必须等于 `Σ pieces × piece_weight_grams`（服务端校验，不信任客户端汇总）；同一行内桶键不得重复。
- `measure_mode='package_tonne'` 的行：`buckets` 必须缺省（传了即 422）。
- 桶键的 `product_id/warehouse/owner` 不由客户端传：由单据行/单头派生（避免伪造）。
- 撤销请求不携带桶选择（`lifecycle` 命令只有原因/业务日期）；撤销按原桶流水反向，不由客户端重选。

### 4.2 服务端校验与扣减（`posts` 前）

1. 先走既有 `assertShipmentOrder`、`checkRevision`、`validateActuals`、`validateOverages`、业务日期与会计期间守卫（顺序不变）。
2. 按行读取 `outbound_lines` 的 `measure_mode/batch_id/grade/product_id`；校验 `buckets` 与行模式、批次、等级、商品一致（`BUCKET_SCOPE_MISMATCH`）。
3. 对每个桶键 `SELECT ... FROM stock_buckets WHERE warehouse_code=? AND owner_code=? AND product_id=? AND batch_id<=>? AND grade<=>? AND piece_weight_grams=? AND is_shadow=0 FOR UPDATE`；缺行或 `pieces < 本次件数` → `INSUFFICIENT_BUCKET_STOCK`（409，提示库存已变化、输入保留）。
4. 同一事务内按桶更新 `stock_buckets.pieces = pieces - 本次件数`（空桶保留行，不删除），并写桶层流水（§4.3）。
5. 聚合层行照旧 `prepareInventory/postPreparedInventory` 写 `stock`；**桶层行不写 `stock`**，也不把件数加进聚合包数。
6. 任一行失败整笔回滚（含发货头/行、桶、流水、幂等结果、审计）。

### 4.3 桶层流水（同事务，`source_line_id` 必填）

每条所选桶写一行 `stock_journal`：

- `operation_id` = 本次 `outbound.confirm` 操作；`order_id` = 出库单；`source_line_id` = 出库明细行 id（用于发货明细反查/更正/撤销）；
- `warehouse_code/owner_code/product_code/product_id/batch_id/grade/piece_weight_grams` 取完整桶键；
- `inventory_layer='bucket'`；`pieces_delta = -本次件数`；`pieces_before/after` = 扣减前后该桶件数（`after-before=delta`、均 ≥0）；
- `packages_delta=tonnes_delta=0`，`packages_before/after=tonnes_before/after=0`；
- `effective_date/effective_date_source` 与本次操作归属日一致（与其他流水同口径，日期更正会自然移动桶行）；
- `correction_id` 为 NULL；`created_at` 统一。

聚合行照旧由 `writeChange` 写；桶行不得走 `writeChange` 的 `stock` upsert。

### 4.4 混合层单据

同一出库单可以同时有 `package_tonne` 与 `piece_weight` 行（同一商品两层必须拆行，沿用 `MULTI_OWNER_SPEC` §5.2）。确认时按行分别处理：聚合行写聚合流水、桶行写桶流水；发货头/状态/审计只写一次；`shipmentStockChanges` 必须按层分组，禁止把桶件数并入聚合 delta。

### 4.5 错误码（中文直出）

| 码 | HTTP | 场景 |
|---|---|---|
| `BUCKET_REQUIRED` | 422 | 件重行未选桶 |
| `BUCKET_NOT_ALLOWED` | 422 | 包/吨行传了桶 |
| `BUCKET_KEY_INVALID` | 422 | 桶键字段缺失/重复/件重非 100g 整数倍/`grade` 无批次或空串 |
| `BUCKET_SCOPE_MISMATCH` | 422 | 所选桶不属于该行的商品/批次/等级/仓库/货主 |
| `BUCKET_QUANTITY_MISMATCH` | 422 | `actualPackages/actualWeightGrams` 与桶件数/折吨不一致 |
| `INSUFFICIENT_BUCKET_STOCK` | 409 | 桶件数不足或桶已变化（输入保留，要求刷新核对） |
| `BUCKET_LAYER_UNSUPPORTED` | 409 | 入库件重单撤销/更正（本批不做，保持拒绝） |

前端文案按 `UX_STANDARDS` 中文映射；不在界面展示 UUID/内部编码。

## 5. 发货记录与差异

- `outbound_shipment_lines` **不新增桶列/桶表**：桶明细由同事务桶流水派生（`operation_id = shipment.operation_id AND source_line_id = shipment_line.order_line_id`，`inventory_layer='bucket'`），完整桶键、件数、克重、`pieces_delta` 都在流水里；单一事实来源，避免发货表与流水漂移。
- 发货明细读模型（`features/shipments/read.ts`）为每行返回 `measureMode` 与 `buckets`：`{batchId,batchNo,grade,pieceWeightGrams,pieces,weightGrams,effectivePieces,effectiveWeightGrams}`；聚合行 `buckets=[]`。`packages/weightGrams` 仍为该行实发合计（件重行 = Σ件数 × 克重）。
- 计划/实发/已更正/待发：件重行按件数/折吨显示（1 件 = 1 包），`remainingLines`/`remainingTotal`/短关/完成口径复用现有字段，不另造层字段；`overageReason` 仍按行必填（超待发数量时）。
- 发货明细保存后不可改；桶明细随流水只读，界面标注「件重桶」。

## 6. 撤销/更正回原桶键（仅出库）

### 6.1 撤销（`outbound.reverse`）

1. 预览（`document-lifecycle/proof.ts`）增加**按层**证据：
   - 聚合行：沿用现有 `originalShipmentEvidence` / `shipmentReversalRows` / `foldProduct`，但 SQL 必须只取 `inventory_layer='aggregate'`，不得把桶行（聚合 delta=0）混进聚合折叠。
   - 桶行：按 `operation_id + source_line_id` 取原确认桶流水，按**完整桶键**（NULL 安全）分组，校验：`SUM(pieces_delta) < 0`、每键最后一条 `pieces_after` 等于当前 `stock_buckets.pieces`、该桶键在最后一条之后没有后续桶流水（有则 `DOWNSTREAM_DEPENDENCY`）、桶未删除/未改键。
   - 混合单：两侧都校验通过才 `allowed`；任一侧证据不完整 → 现有 `ORIGINAL_EVIDENCE_MISSING`/`DOWNSTREAM_DEPENDENCY` 中文阻断。
2. 预览行契约增加可选 `layer: 'aggregate'|'bucket'` 与桶键/件数字段（`piecesDelta/piecesBefore/piecesAfter/pieceWeightGrams/batchId/batchNo/grade`）；聚合行保持原字段与含义；Web 抽屉分层展示（件重桶行显示件数/克重，不显示成 0 包 0 吨）。
3. 执行（`document-lifecycle/execute.ts`）：桶行按原桶键写**正数** `pieces_delta`（`pieces_before/after` 取当前桶值），`inventory_layer='bucket'`、`packages_*/tonnes_*` 全 0、`order_id`/`effective_date` 按撤销口径；聚合行照旧。**不新增/删除桶、不写聚合行冲桶、不改原桶键。** 净额为零（如桶件数已全部更正为 0）时 `lines=[]` 仍允许撤销：只写撤销操作与关闭证据，不写库存流水（不得因空 lines 500）。
4. 撤销按单/批量撤销复用同一事务；`document_closures`、审计、幂等、业务日期/会计期间守卫不变；失败整笔回滚。

### 6.2 更正（`stock.correct`，046）

1. 请求：`correctionInputSchema.lines[]` 增加可选 `buckets`（与 §4.1 同键 + `pieces`，此处 `pieces` 是**更正后该桶的绝对件数**，允许 0 表示该桶不再发）。规则：
   - 仅对出库 `piece_weight` 明细行有效；`package_tonne` 行传 `buckets` → 422。
   - 行必须选择具体发货明细（`shipmentLineId`，多批次时必填，沿用现有规则）。
   - `buckets` 只允许出现该发货明细**原桶键的子集**；未列出的原桶键视为更正后 0；不允许出现原发货没有的桶键（不换桶/不凭空加桶）；`pieces≥0`，可减可增（增件受该桶可用量限制）；重复桶键 422。
   - 件重行的 `packages/weightGrams` 仍按行的有效件数/折吨填写（1 件 = 1 包），服务端校验等于 `Σ buckets.pieces` 与 `Σ pieces×grams`；不一致 422 `BUCKET_QUANTITY_MISMATCH`。
2. 计算：`before` = 该发货明细当前有效桶件数（原确认桶流水 + 前序桶更正，按完整桶键），`delta = after - before`；只保留 `delta≠0` 的桶行。桶层 `stock` 变化 = `-delta`（少发=加回桶，超发被禁止）。
   - 未变化的件重行返回**零差额**行并由末尾过滤，不单行 422；只有整笔所有行都无变化才返回 422 `CORRECTION_NO_CHANGE`（Web 更正抽屉会提交全部行，改一行不能因其他行未变而失败）。
3. 落库（同一事务）：
   - `document_corrections` 头照旧（`stock.correct` 操作、reason、revision、归属日）；
   - **行级证据**：聚合行写 `document_correction_lines` 的包/吨；桶行也写该表的**行级汇总**（1 件 = 1 包、折吨），供有效数量/待发/更正链沿用现有口径；**桶键与逐桶前后件数只写 046**；
   - **桶行**写 `document_correction_bucket_lines`（046：完整桶键 + `pieces_before/after/delta` + `shipment_line_id`），并更新 `stock_buckets.pieces = pieces - delta`、写桶层流水（`correction_id` + `source_line_id`，聚合列全 0）；
   - 更正桶流水 `order_id = NULL`（与既有聚合更正一致，只靠 `correction_id` 归属；日期更正按 `correction_id` 子查询移动）；不得把聚合行写进 046。
4. 读模型：`correctionSchema.lines` 的行级数量来自 `document_correction_lines`，桶行另带 `buckets`（来自 046，只含发生变化且 `delta≠0` 的桶）；`correctionSummary` 的每行/每发货批次 `original/effective/delta` 对件重行按件数/折吨计算；更正链证据校验按层分别进行（桶层用 046 + 桶流水，聚合层沿用现有）。
   - 046 与桶流水的归属键是 `(correction_id, outbound_line_id)`：一次更正含多条件重行时，不能只按 `correction_id` 建映射，否则第二行会被误归到第一行、摘要/发货记录 effective 残留且后续更正误 409。
5. 归属日/关账/审计/幂等/offset 与 P3-0c 口径不变；桶流水带 `source_line_id`/`correction_id`/`effective_date`，日期更正按 `correction_id` 同时移动。

### 6.3 边界

- 更正只能改**已发件数**，不能把桶换成另一件重/批次/等级（要换桶只能撤销后重发）；不新建桶行、不删桶行。
- 撤销/更正后 `stock_buckets.pieces` 必须 ≥0；桶流水逐键 `SUM(pieces_delta)` = `stock_buckets.pieces`。
- 聚合层与桶层不得互相冲抵；混合单的聚合更正仍只动聚合层。

## 7. 按桶可用量

- 新增只读接口 `GET /outbound/:id/bucket-options`（Web 渠道，登录+同源，不新增权限点）：按出库单的仓库/货主与每条 `piece_weight` 行的商品/批次/等级，返回 `stock_buckets.is_shadow=0 AND pieces>0` 的候选桶（稳定 `id`、完整桶键、件数、折吨、批号显示名）；`package_tonne` 行返回空数组。响应含 `id/revision/digest`，供 Web 以当前版本提交；不写任何表、不锁库存。
- 候选只读、可过期；**确认时以 §4.2 的 `FOR UPDATE` 复核为唯一权威**，候选过期返回 `INSUFFICIENT_BUCKET_STOCK`，输入保留。
- 可用量只读 `stock_buckets`，不依赖 046；没有 044/045 的库由 `schema-support` 守卫（`stockBucketsReady`/`stockJournalLayersReady`）fail closed，不拼桶 SQL。046 只服务更正证据读取，未应用 046 的旧库不得执行桶更正。
- **046 就绪检测（F4）**：`correctionBucketLinesReady` 检查 `document_correction_bucket_lines`。未就绪时聚合出库更正/详情/发货记录仍可用（只读聚合证据、跳过 046 与桶更正映射）；桶更正写入返回 409 `BUCKET_LAYER_UNSUPPORTED`（中文说明聚合更正可用），不得 500。

## 8. 046 迁移 `046_bucket_correction`

### 8.1 新表 `document_correction_bucket_lines`（桶层更正证据）

> 分工：`document_correction_lines` 保存行级证据（聚合包/吨或件重行的件数/折吨汇总），046 保存**发生变化的桶键与逐桶前后件数**；二者由 `correction_id + outbound_line_id` 对应，读模型合并。

| 列 | 类型 | 说明 |
|---|---|---|
| `correction_id` | `CHAR(36) NOT NULL` | FK → `document_corrections(id)` |
| `outbound_line_id` | `VARCHAR(80) NOT NULL` | FK → `outbound_lines(id)` |
| `shipment_line_id` | `BIGINT UNSIGNED NOT NULL` | 与 `outbound_line_id` 组成复合 FK → `outbound_shipment_lines(id, order_line_id)`（本迁移补父表 `UNIQUE(id, order_line_id)`） |
| `owner_code` | `VARCHAR(80) NOT NULL` | 桶货主；`(owner_code, product_id)` → `master_products(owner_code,id)` |
| `product_id` | `CHAR(36) NOT NULL` | 桶商品 |
| `batch_id` | `CHAR(36) NULL` | 空=无批号；`(batch_id, product_id)` → `product_batches(id, product_id)` |
| `grade` | `VARCHAR(32) NULL` | 空=未分级；禁止空串；`batch_id` 为空时必须为空 |
| `batch_key` / `grade_key` | 生成列 `IFNULL(...,'')` STORED | NULL 归一键（同 044） |
| `piece_weight_grams` | `INT NOT NULL` | `>0` 且 100 的整数倍 |
| `pieces_before` / `pieces_after` / `pieces_delta` | `INT NOT NULL` | `after-before=delta`、均 ≥0、`delta<>0` |

约束：主键 `(correction_id, outbound_line_id, product_id, batch_key, grade_key, piece_weight_grams)`；索引 `(shipment_line_id)`、`(owner_code,product_id)`、`(batch_id,product_id)`、`(outbound_line_id, product_id, batch_key, grade_key, piece_weight_grams)`；CHECK：件数前后一致、件重精度、等级依附批次、等级非空串。**不写库存**；表为空时库存/流水指纹不变。

### 8.2 up / down

- up：`SET SESSION lock_wait_timeout=5`；先拒绝半迁移状态（表/父唯一键已存在）；`ALTER TABLE outbound_shipment_lines ADD UNIQUE KEY shipment_line_identity(id, order_line_id)`；建表。语句尽量合并/幂等，不触碰 `stock`/`stock_journal`。
- down：`migrate.ts` 的 `guardedTables` 先拒绝「表内有任何行」（更正证据，禁止随迁移删除）；再 `DROP TABLE`、删除父表唯一键 `shipment_line_identity`；顺序不可颠倒（FK 依赖父索引）。
- 注册：`migrate.ts` 条目 `{ id: '046_bucket_correction', guardedTables: ['document_correction_bucket_lines'] }`；既有「按固定次数回退」的迁移测试各补一次 046 回退；新增 046 up/down/再 up + 守卫/负例测试。

### 8.3 迁移号

046 归 P3-3b2a；**P2-6 顺延 047**。047 之后仍取当时下一可用号，不预锁。

## 9. 涉及文件（实现清单）

| 层 | 文件 |
|---|---|
| 契约 | `packages/contracts/src/outbound-actual.ts`、`outbound-shipments.ts`、`corrections.ts`、`document-lifecycle.ts`（如预览行新增层字段）、`stock-buckets.ts`（桶候选响应） |
| 出库确认 | `features/shipments/create.ts`、`policy.ts`、`features/outbound/shipments.ts`、`features/inventory/posting.ts`（新增桶层写入口，**不改聚合 `writeChange` 语义**） |
| 可用量/发货记录 | 新建 `features/stock/bucket-options.ts`（或 `features/shipments/bucket-options.ts`）+ 路由、`features/shipments/read.ts`、`features/shipments/display.ts` |
| 撤销 | `features/document-lifecycle/{proof,shipment-proof,preview,execute}.ts`、`packages/contracts` 预览 schema |
| 更正 | `features/corrections/{prepare,create,read,summary,evidence,shipment-basis}.ts`、046 读模型、`features/inventory/posting.ts` 桶层更正 |
| 迁移 | `apps/api/migrations/046_bucket_correction.{up,down}.sql`、`apps/api/src/db/migrate.ts`、`apps/api/tests/bucket-correction-migration.test.ts`、既有迁移回退计数测试 |
| Web | `apps/web/src/features/outbound/*`（确认抽屉逐桶选择/合计校验/候选空态）、`features/shipments/*`（发货记录桶明细）、`features/corrections/*`（桶行/桶选择）、`features/document-lifecycle/*`（分层预览）；不新增路由/侧栏 |
| 文档/生成物 | `docs/P3_3B2A_SPEC.md`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`docs/api`（`npm run openapi`）、`.dsh`（收口） |

接口（Web 渠道，登录 + 同源；不新增权限点）：

- `POST /outbound/:id/shipments`（既有确认，请求 `lines[].buckets` 扩展）；
- `POST /outbound/:id/shipments/plan`、`/short-close`、`/complete` 不变；
- `GET /outbound/:id/bucket-options`（新增只读候选）；
- `GET /outbound/:id/shipments`（响应行加 `measureMode`/`buckets`）；
- 撤销/更正沿用既有 `POST /web/lifecycle/...`、`POST /web/corrections/...`（请求/响应按 §6 扩展）。

## 10. 测试与验收（t2/t3/t4/t5）

- **046 迁移**：up/down/再 up；down 有行拒绝；父唯一键/FK/CHECK 负例（桶键重复、`after-before≠delta`、件重 305550g、无批次带等级、空串等级、跨商品批次、发货行不属于该订单行）；库存/流水指纹 `stock` 127/4637/1393.1562、`stock_journal` 846 不变（预览克隆口径）。
- **确认**：件重行选桶扣减、桶流水逐键对账、`stock` 聚合不变、空桶保留；件数/重量不一致、重复桶键、跨行/跨批次/跨等级、影子桶、件数不足、混合层单据、幂等重放、失败整笔回滚。
- **发货记录**：发货明细按 `operation_id + source_line_id` 返回桶明细；聚合行 `buckets=[]`；短关/完成/差异口径不变。
- **撤销**：桶层预览/执行回原桶键（305.5kg 不写 306.0kg）、下游依赖/证据不完整阻断、混合单两层同时反向、归属日与关账 409、批量撤销。
- **更正**：桶层按桶键绝对件数更正、`document_correction_bucket_lines` 证据、聚合行仍走原表、混合单、更正链、超发/加桶/换桶 422、负库存 409、日期更正同时移动桶流水。
- **可用量**：候选只读、只读实桶、`pieces>0`、按行批次/等级过滤、过期候选确认 409。
- **回归**：入库建桶/读路径/盘点拒绝不变；旧 `/stock` 与 as-of/040 快照/来源小计仍 = 聚合 + 实桶；报表/工作台仍有「仅聚合层」提示；`npm run check:preflight`、`npm run build`。
- 验收边界：代码完成 ≠ 构建通过 ≠ 浏览器验证 ≠ 实体设备/生产验收；不得把本批写成「件重库存全部可用」（盘点/报表/切换仍待 P3-3b2b）。

## 11. 风险与取舍

1. **为什么不为发货桶明细建表**：桶流水已是同事务写、带完整桶键与 `source_line_id` 的不可变证据；另建发货桶表会形成第二套可漂移来源，撤销/更正还要对两边对账。用流水派生即可满足「发货记录/差异」。
2. **为什么更正证据要 046**：更正单是业务单据，`document_correction_lines` 是聚合层证据（包/吨、按原行唯一）；桶更正需要完整桶键与件数前后值，塞进原表会破坏其 CHECK/主键/既有读路径。046 按层分工，读模型合并。
3. **为什么入库桶撤销/更正不在本批**：需要入库更正链、Web 入口与验收单独设计；本批保持显式 409 拒绝，避免只冲一层造成库存漂移。**这是已知缺口，需队长排期后续批次**。
4. **混合层单据**：同单两层同时存在时，撤销/更正/发货明细都按层处理；测试必须覆盖，不得只验单层。
5. **不新增权限点**：仍为登录 + Web 同源；仓管员确认发货保留，撤销/更正仍走管理员守卫。

## 12. 交接

- t2（出库扣桶 API）先实现 046 注册/确认/可用量/撤销/更正与单测；
- t3（Web 按桶实发）接 `/bucket-options` 与 `shipments` 扩展，补 1440/1280 截图（`.local/evidence/`，不进 Git）；
- t4 独立验证与评审（必须覆盖 §10 的负例/混合层/回原桶键）；
- t5 收口 L3、验收记录、台账/计划/`.dsh`；本批不合并 master，合并需用户明确批准。

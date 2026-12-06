# P1-1 货主底座与迁移 032 规格（P1_1_OWNER_BASE_SPEC）

> 状态：**P1-1 已实现并合并 master（merge `f1e78ff`，origin/master 同步 `f1e78ff`；代码 HEAD `747e36d`）、032 已启用**。本文件是 [MULTI_OWNER_SPEC](MULTI_OWNER_SPEC.md) §14 与 P1-1 批次的 032 落地规格与验收口径；迁移与代码已落 `apps/api/migrations/032_owner_base.*`，复核按 `AGENTS.md` 只读核对（当前最高 `032_owner_base`）。
>
> 来源与权威：`MULTI_OWNER_SPEC` §2/§4/§14/§15/§18（用户 2026-11-27 确认）；`AGENTS.md` 红线；`docs/DOMAIN_RULES.md`；`docs/MASTER_DATA_SPEC.md`；`docs/NUMBERING_SPEC.md`；实测迁移 `001`–`032` 的表结构；`apps/api/src/db/migrate.ts` 的迁移驱动事实。冲突时：`AGENTS.md` → `DOMAIN_RULES` → `MULTI_OWNER_SPEC`（业务口径）→ 本文件（032 落地细节）。
>
> 本文件登记 5 条落地口径澄清（§2.5 货主表主键列名、§3.4 `stock` 主键含货主、§5.3 联系人回退口径、§5.5 计数器不回退、§6.4 出库历史名称）、过渡守卫（§3.6 方案 A + G0–G5）与影响面清单（§2.3 API 45 文件、§2.4 契约 8 文件），都写在 `DECISION_LOG.md`「多货主 P1 文档就绪与 032 交付口径（生效）」；Web 20/E2E 16 spec + 2 helper 由界面批 t5 写入 `P1_2_OWNER_FILTER_SPEC.md`。实施时不得自行改成别的做法。

## 0. 阅读约定

### 0.1 标识

| 标识 | 含义 |
|---|---|
| `master_owners` | 货主表（原 `master_suppliers` 改名）；主键列 `code`，`S` + 4 位系统流水 |
| `owner_code` | 货主编码；引用表（单据/库存/流水/联系人档案）的货主列；内部标识、界面不展示 |
| `is_default` | 默认货主标记，全系统恰好一条 |
| `owner_ref_code` | `party_contacts` 的物理货主关联列（原 `supplier_code`），参与生成列 `owner_code` |
| `aggregate` | 聚合层库存（按包/吨）；032 只给现有 `stock` 加货主，不改名 |
| `P1-1..P1-5` | `MULTI_OWNER_SPEC` §15.1 的阶段批次 |

### 0.2 本文件的边界

- 只描述 **P1-1**：货主表、默认货主、联系人重建、单据/库存/流水货主列与回填、回滚、验收、提交拆分。
- 不描述 P1-2（API/契约）、P1-3（Web 文案与货主页签）、P1-4（货主过滤）、P1-5（回归与迁移验收）；也不描述 P2–P5 的商品 UUID/批次/桶层/条码/选择/任务/自定义字段/盘点。
- 本文件不是实现授权；实施批仍要经过 `AGENTS.md` 的只读核对、本批理解、用户确认与验收流程。

## 1. 范围与不做

### 1.1 P1-1 做

1. `master_suppliers` → `master_owners` 改名 + 扩列（默认货主、默认客户、两个偏好模式、默认唯一约束、内部编码不展示的语义由 API/UI 层落实）；
2. 创建唯一默认货主，承接全部存量库存/商品/单据/条码/扫码记录；
3. `party_contacts` 生成列/CHECK/FK/UNIQUE/索引重建，`party_type` 行值 `supplier`→`owner`；`party_contact_defaults` 行值与 FK 重建；
4. 单据/库存/流水加货主列并回填：`inbound_receipts.owner_code`（改名）、`outbound_orders.owner_code`、`stock.owner_code`（进主键）、`stock_journal.owner_code`；
5. 入库历史单据原供应商编码写入 `legacy_supplier_code`、供应商名称快照改名 `owner_name_snapshot` 并保值；
6. 放宽 `outbound_orders.customer_name` 为 NULL（R8）：只放宽列、存量不改写、显示统一「未填写客户」（§3.5/§6.3）；
7. **过渡期服务端限制（方案 A）**：P1-1/P1-2 新建入库/出库只接受默认货主，其他货主返回 422 `OWNER_NOT_SELECTABLE_UNTIL_P1_3`（中文原因），直到 P1-3 上线 G1 盘点歧义守卫后放开（§3.3/§3.6/§7.9）；
8. 迁移验收 SQL、克隆库 up/down 演练与回填报告，含 §2.3 的 45 文件适配核对表。

### 1.2 P1-1 不做（本批严禁顺手做）

| 不做 | 归属阶段 |
|---|---|
| `master_products` 的 `product_id`/`owner_code`/`external_code`、重复商品清单 | P2-1 |
| `product_batches` 建表、批次/等级字段 | P2-2 |
| `custom_field_defs`/`custom_field_index`、字段配置页签 | P2-3..P2-5 |
| `stock` → `stock_aggregate` 改名、`product_id` 进入库存键、`stock_buckets` 建表 | P3-1/P3-2 |
| 入库/出库行的 `measure_mode`、`batch_id`、`grade`、`piece_weights_json`、`line_position` 回填、`inbound_lines` 新列 | P3-3/P4-1 |
| `pick_channel`、`outbound_pick_selections`、`outbound_selection_reviews`、`pick_tasks`/`pick_task_lines` | P4-1/P4-2/P4-8 |
| 条码目录按货主（`catalog_head.owner_code` 等）、`scan_facts`/`scan_fact_context` 货主列、PDA 目录 | P4-6/P4-7 |
| `stocktakes`/快照/读数的货主与层列、盘点锁仓改按货主 | P5-2 |
| 报表/看板/库存页货主过滤与文案 | P1-4/P5-1 |
| 任何 Web/小程序/PDA 界面改动、任何中文字案替换 | P1-3/P4-8 |
| 老 ERP 历史单据迁移、未完成单据承接 | 永不（`CUTOVER_PLAN`、§14.10） |
| 为 100g 精度新增克列/迁移 | 永不（§18 C23） |

## 2. 现状事实（2026-11-27 只读核对）

### 2.1 迁移与驱动

| 事实 | 依据 |
|---|---|
| 最高迁移 `032_owner_base`，032 已启用并合并 master（merge `f1e78ff`，origin/master 同步） | `apps/api/migrations/`、`apps/api/src/db/migrate.ts` |
| 迁移按 `;` 拆分逐条执行，`multipleStatements: false`，**不能用 `DELIMITER`、存储过程、事件**；同一连接内可用会话变量，但优先用集合式 SQL | `apps/api/src/db/migrate.ts` `statements()`；`apps/api/src/db/mysql.ts` |
| 032 必须同时登记到 `migrate.ts` 的 `migrations` 常量数组，否则 `migrateUp` 不会执行；`guardedTables` 用于"表非空即拒绝回退"，032 的表永远非空，因此改用**专用 down 守卫函数** | `migrate.ts` `migrations`/`migrateDown` |
| up 前写入 `schema_migrations(state='applying')`，成功后 `applied`；down 前 `reverting`，成功后删行；SQL 内容变更会使 checksum 不匹配并报错 | `migrate.ts` |
| 迁移内可 `SET SESSION lock_wait_timeout=5`（017 先例），不要改全局 | `017_document_extra_fields.up.sql` |

### 2.2 表结构事实

| 表 | 事实 |
|---|---|
| `master_suppliers`（002/003/012/014/022） | 主键列 **`code`**；`name`、`active TINYINT(1)`、`created_at`、`updated_at`、`source_del_flag`、`source_row_json`、`memo`、`legacy_code`、`search_text` + `master_suppliers_search_text` 索引。014 已为**当时存量**供应商回填 `legacy_code=code`；014 之后经 API 新建的供应商可能 `legacy_code` 为空——032 up 会统一补成 `code` 作为"迁移来源"标记（§4.1 步骤 4a/§4.3），down 条件 2 依赖该标记（§5.1） |
| `inbound_receipts`（002/003/008/011/012/017/030/031） | `supplier_code VARCHAR(80) NOT NULL` + FK→`master_suppliers(code)`（隐式名 `inbound_receipts_ibfk_1`）；`supplier_name_snapshot`；`posting_state IN ('legacy','pending','confirmed','reversed','voided')`；已有 `business_date`、`bill_type`、`container_no`、`delivery_no`、`vehicle_id`/`vehicle_no`、`contact_id`、`warehouse_name_snapshot`、`snapshot_origin`/`snapshot_captured_at` |
| `party_contacts`（012） | `party_type VARCHAR(16) CHECK IN ('customer','supplier')`（隐式名 `party_contacts_chk_1`）；`customer_code`、`supplier_code` 恰一非空（`contact_owner` CHECK）；**已有生成列 `owner_code=COALESCE(customer_code,supplier_code)` STORED**；`UNIQUE contact_owner_key(id,party_type,owner_code)`、`INDEX contact_owner_list(party_type,owner_code,active,id)`；两个 FK（隐式名 `party_contacts_ibfk_1`/`_2`） |
| `party_contact_defaults`（012） | 列 `party_type`、`party_code`、`contact_id`；PK `(party_type,party_code)`；FK `(contact_id,party_type,party_code)→party_contacts(id,party_type,owner_code)`（隐式名 `party_contact_defaults_ibfk_1`）；**没有 `supplier_code` 列** |
| `outbound_orders`（001/002/003/008/010/011/012/016/017/019） | **没有任何供应商/货主列**；`customer_code` 可空；`status`、`business_date`、`bill_type`、`container_no`、`scan_closed_at`、短关四列、`warehouse_name_snapshot`、`contact_id`、`vehicle_id` 等 |
| `stock`（001/003） | 列 `warehouse_code`、`product_code`、`packages`、`weight_tonnes`、`source_id`、`source_del_flag`、`source_row_json`；PK `(warehouse_code,product_code,source_del_flag)`；`UNIQUE stock_source_id(source_id)`；包/吨 CHECK `>=0` |
| `stock_journal`（001/002/003/008/011/016/031） | `order_id` 可空、`inbound_receipt_id` 可空、`correction_id`、`source_line_id`、`warehouse_code`、`product_code`、`packages_delta`、`tonnes_delta DECIMAL(12,4)`、`INDEX journal_cell_sequence(warehouse_code,product_code,source_del_flag,id)` 等；003 已删除"同一单据同一商品唯一流水" |
| `outbound_shipments`/`outbound_shipment_lines` | 无货主列；货主由订单推导，032 不改 |
| `scan_facts`/`scan_fact_context`/条码目录/盘点/自定义字段 | 032 **不改**，按 §1.2 归属后续阶段 |
| `sample_marks` | **当前不存在**，032 不建、不回填（§18 C13） |

### 2.3 代码影响面：`apps/api/src` 全量 45 个 stock/stock_journal 读写文件（R1）

**为什么必须全量适配**：032 把 `stock.owner_code` 放进主键并设 NOT NULL、`stock_journal.owner_code` 设 NOT NULL。所有"按 `(warehouse_code, product_code)` 读/锁/写库存"的 SQL 若不带货主，会出现三类错误：① `INSERT` 缺 NOT NULL 列直接失败；② `SELECT ... FOR UPDATE`/`ON DUPLICATE KEY UPDATE` 命中其他货主的行（读错余额、扣错库存、负库存校验失效）；③ 与 `stock` 按 `(warehouse, product)` 联表时多货主各行重复计数（盘点、对账、证据校验）。因此**不能用"全部货主"兜底**：可聚合的只有只读报表的合计；任何"当前余额、加锁、扣减、盘点快照、反查证据"都必须落到唯一货主。

计数口径（2026-11-27 复核修正 + 2026-11-28 t5 补列）：**45 = 39 个直接含 `stock`/`stock_journal` SQL 的文件 + 6 个无 SQL 但负责把 owner 传入写链的入口**（`corrections/create.ts`、`corrections/prepare.ts`、`shipments/create.ts`、`stock/adjust.ts`、`stocktake/post.ts`、`inbound/confirm.ts`）。t3 报 43、本次复核补入 `features/maintenance/baseline.ts`（备份基线逐格指纹）与计数修正；t5 复核补入 `features/stocktake/window.ts`（盘点窗口/流水水位，C 类）并把计数修正为 45；另有 `db/migrate.ts` 因登记 032 与 down 守卫必改（A，不计入 45）、`db/product-eligibility.ts` 只做商品资格全局计数（C，不计入 45，单列在表尾）。

owner 来源代号：`OI` 入库单 `inbound_receipts.owner_code`；`OO` 出库单 `outbound_orders.owner_code`；`OA` 调整单请求 `ownerCode`（P1-2 契约；P1-1 过渡期写默认货主，P1-3 删除回退）；`OT` 盘点单 owner（P5-2 才有列；**过渡期取该仓该商品库存行的唯一 owner**）；`OS` 库存行自身 `owner_code`；`OD` 默认货主（种子/迁移）；`OG` 只读合计（全货主，仅报表）。

动作代号：**A=032 合入即红**（编译失败或写库失败，P1-1 必须同批改）；**B=多货主正确性**（单默认货主时可运行，但非默认货主产生库存前必须补 owner：盘点/证据/过滤，最迟 P1-3 G1 或 P1-4）；**C=核对不改**（语义仍成立，登记理由）。

| # | 文件 | 用法 | owner 来源 | 动作与改什么 |
|---:|---|---|---|---|
| 1 | `features/inventory/posting.ts` | 读 stock FOR UPDATE / 写 stock / 写 stock_journal | OI/OO/OA | **A**：`StockChange` 增加 `ownerCode`；`balances()` 的 SELECT 与 `writeChange()` 的 INSERT/ON DUPLICATE 加 `owner_code`；journal INSERT 加 `owner_code`；锁序仍按 `(warehouse,owner,product)` 排序防死锁 |
| 2 | `features/inventory/stocktake-posting.ts` | 读/联表 stock、写 stock+journal、`FOR UPDATE` | OT（过渡期唯一库存行 owner） | **A**：validateRows/锁定/`writeBatch` 全部补 owner；联表条件 `b.warehouse_code=? AND b.owner_code=? AND b.product_code=?`；过渡期 owner 必须唯一，否则 422 `STOCKTAKE_OWNER_AMBIGUOUS`（P5-2 改由 `stocktakes.owner_code`） |
| 3 | `features/inventory/discovery-posting.ts` | 读/锁 stock、写 stock+journal | OT（同上） | **A**：零账面校验按「该仓该商品·该 owner」；写入带 owner；歧义同 2 拒绝 |
| 4 | `db/seed-history.ts` | 写 stock+journal（历史种子） | OD/种子货主 | **A**：种子建默认货主后写 `owner_code`；历史行 owner=默认货主 |
| 5 | `db/seed-test.ts` | 写 stock（测试夹具） | OD/种子货主 | **A**：INSERT 加 owner_code，默认货主先建 |
| 6 | `features/stocktake/create.ts` | 创建时快照联表 stock | OT | **B**（P1-3 G1）：`LEFT JOIN stock s` 补 `owner_code`；多货主下不能只按 (warehouse,product)，歧义按 §3.6 G1 拒绝 |
| 7 | `features/stocktake/discovery-validation.ts` | 读 stock `FOR UPDATE`、联表 stock | OT | **B**（P1-3 G1）：两处查询补 owner；无 owner 时按唯一行解析，歧义拒绝 |
| 8 | `features/stocktake/preview.ts` | 读/联表 stock | OT | **B**（P1-3 G1）：预览差异按 owner 限定，避免把其他货主余额当账面 |
| 9 | `features/reports/sql.ts` | 读 stock_journal（`balanceFrom`/`ledgerFrom`） | OG / 行 owner | **A（编译）**：`LEFT JOIN master_suppliers su` 必须改 `master_owners`；`su.name` 语义改货主名称；字段列表补 `s.owner_code`（B 的过滤在 P5-1） |
| 10 | `features/document-lifecycle/inbound-proof.ts` | 读 stock+journal（证据） | OI/OS | **B**（P1-3 前）：按单据 owner 校验余额与流水，防止把别家余额当本单证据 |
| 11 | `features/document-lifecycle/proof.ts` | 读 stock+journal（证据） | OI/OO/OS | **B**（P1-3 前）：同上 |
| 12 | `features/document-lifecycle/execute.ts` | 读 journal；经 posting 写（撤销/作废） | OI/OO | **A**：把单据 owner 传入 posting；反向流水 owner 与原单一致 |
| 13 | `features/corrections/create.ts` | 经 posting 预锁/写 | OI/OO | **A**：把原单 owner 传入 `prepareInventory`/`postPreparedInventory` |
| 14 | `features/corrections/prepare.ts` | 经 posting 预锁 stock | OI/OO | **A**：同上（虽无 SQL，必须透传 owner） |
| 15 | `features/shipments/create.ts` | 经 posting 写（出库确认发货） | OO | **A**：`shipmentStockChanges` 与 `postInventory` 带 order owner |
| 16 | `features/stock/adjust.ts` | 经 posting 写 | OA | **A**：请求体 `ownerCode` 透传；P1-1 过渡写默认货主（P1-3 删除回退：未传 `ownerCode` 时只用该库存格唯一货主；多货主 → 422 `STOCK_ADJUST_OWNER_AMBIGUOUS`，无库存行 → 422 `STOCK_ADJUST_OWNER_REQUIRED`，均不猜默认货主） |
| 17 | `features/stocktake/post.ts` | 调盘点/发现行 posting | OT | **A**：解析唯一 owner 后传入两个 posting 函数 |
| 18 | `features/inbound/confirm.ts` | 经 posting 写入库 | OI | **A**：确认时把 `inbound_receipts.owner_code` 传入 |
| 19 | `features/corrections/reversal.ts` | 读 journal（只读，反向由 lifecycle 执行） | OI/OO | **B**（P1-3 前）：反向计划按原单 owner；流水校验带 owner |
| 20 | `features/corrections/evidence.ts` | 读 journal | OI/OO | **B**（P1-3 前）：证据查询按 owner 限定，避免跨货主串证 |
| 21 | `features/corrections/shipment-basis.ts` | 读 journal | OO/OS | **B**：按发货单 owner 过滤；无 owner 会多算其他货主（P1-4 落地） |
| 22 | `features/corrections/shipment-evidence.ts` | 读 journal | OO/OS | **B**：同上 |
| 23 | `features/corrections/summary.ts` | 读 journal | OO/OG | **B**：加 owner 维度 |
| 24 | `features/document-lifecycle/preview.ts` | 读 journal | OI/OO | **B**：按 owner 限定影响行 |
| 25 | `features/document-lifecycle/shipment-proof.ts` | 读 journal | OO | **B**：同上 |
| 26 | `features/outbound/original-actual.ts` | 读 journal（历史实际） | OO | **B**：按订单 owner 过滤 |
| 27 | `features/stock/journal.ts` | 读 stock_journal | OS/OG | **B**：列表加 owner 列与过滤（P1-4），默认全部 |
| 28 | `features/stock/movement-row.ts` | `movementFrom` 读 stock_journal | OS/OG | **B**：字段与过滤补 owner |
| 29 | `features/stock/source-repository.ts` | 读 stock+journal（来源反查） | OS/OG | **B**：来源视图补 owner |
| 30 | `features/stock/window.ts` | 读 journal 水位（`MAX(id)` 按仓） | OG | **C**：按仓水位语义不变；不登记为必改 |
| 31 | `features/web-lists/stock.ts` | 读 stock 列表 | OS/OG | **B**：列表列/筛选加 owner（P1-4） |
| 32 | `features/outbound/read-models.ts` | 读 stock 余额 | OS/OG | **B**：余额按 owner 输出/过滤 |
| 33 | `features/reports/anchors.ts` | 联表 stock+products | OG | **B**：报表 anchor 按 owner 分组（P5-1）；P1-1 不改口径 |
| 34 | `features/reports/analysis-ledger.ts` | 读 journal | OG | **B**：加 owner 维度 |
| 35 | `features/reports/diagnostics.ts` | 读 journal | OG | **B**：诊断行加 owner |
| 36 | `features/reports/projection.ts` | 读 journal | OG | **B**：投影加 owner |
| 37 | `features/reports/snapshot.ts` | 读 journal | OG | **B**：快照加 owner |
| 38 | `features/analysis/movement-query.ts` | 读 journal | OG | **B**：看板查询加 owner（P5-1） |
| 39 | `features/workbench/movement-query.ts` | 读 journal | OG | **B**：工作台加 owner（P5-1） |
| 40 | `features/workbench/read.ts` | 读 journal | OG | **B**：同上 |
| 41 | `features/notifications/source-alerts.ts` | 读 stock（负库存告警） | OS/OG | **B**：告警锚点带 owner，文案不显示编码 |
| 42 | `features/master-data/references.ts` | 读 stock+journal（停用守卫） | OG + 单货主 | **B**：仓库停用仍按全货主合计；货主停用需按该 owner 检查（P1-3）；P1-1 保持仓库守卫语义并登记新守卫 |
| 43 | `db/correction-migration.ts` | 读 journal（011 down 守卫） | 无 | **C**：只用 `correction_id`，与 owner 无关；登记不改 |
| 44 | `features/maintenance/baseline.ts` | 读 stock 合计与逐格指纹（备份/恢复基线） | OG | **C**（核对不改）：P1-1 单默认货主下指纹不变，不改 SQL；多货主后逐格指纹需含 `owner_code` 才能稳定区分，属 027 基线重建时补 owner（§10 #10），P1-1 只验证指纹不变 |
| 45 | `features/stocktake/window.ts` | 读 `stock_journal` 水位（`MAX(id)` 按仓）与盘点锁仓窗口 | OG | **C**（t5 补列，核对不改）：按仓水位与锁窗口语义不变，不按货主过滤；盘点按货主隔离属 P5-2 |
| — | `db/migrate.ts` | 迁移注册/down 守卫/guardedTables | 无 | **A**：登记 `032_owner_base`、补 down 守卫函数（见 §5.1），不计入 45 |
| — | `db/product-eligibility.ts` | 读 stock 计数（商品资格） | OG | **C**：商品资格是全局属性，不按货主；查询不破坏。（不计入 45：仅全局资格计数，无 owner 语义） |

> 说明：`features/stock/journal-row.ts`、`features/stock/movements.ts`、`features/stock/peek.ts`、`features/stock/pending.ts`、`features/stock/pending-query.ts`、`features/stock/source-service.ts`、`features/stock/source-controller.ts`、`features/stock/adjust-controller.ts` 只消费上述 SQL 常量或做路由/字段映射，不直接出现 `stock`/`stock_journal` 表名；其中 `journal-row.ts` 输出结构在 P1-4 加 owner 字段时随 27/28 一起改。

**P1-1 实施文件数（实数）**：`apps/api/src` **45 个文件 = A 类 13（032 合入即红，P1-1 同批改）+ B 类 28（多货主正确性，最迟 P1-3 G1/P1-4 补）+ C 类 4 核对不改（`stock/window.ts`、`stocktake/window.ts`、`correction-migration.ts`、`baseline.ts`，P1-1 不改）**（B 类在 P1-1 只保证"SQL 可执行 + owner 透传"，过滤/展示留 P1-4）＋ `db/migrate.ts` 1 个（A，不计入 45）＋迁移 `032_owner_base.up/down.sql` 2 个＋演练/验收脚本（`scripts/`，P1-1 第 4 笔）；`db/product-eligibility.ts` 为核对项 C、不计入 45。**不是"约 16/20 文件"**。契约 8 见 §2.4；Web 20 / **E2E 16 spec + 2 helper**（核心定位 13 见 `P1_2_OWNER_FILTER_SPEC.md` §8.1）由界面批 t5 维护，本文件只给计数与归属，不重复维护清单。

> 复核锚点（t3 点名，实施时按此三处先改）：`features/inventory/posting.ts:36/61/66`（stock 余额 SELECT / stock INSERT / journal INSERT 均缺 owner）、`features/inventory/stocktake-posting.ts:30/46`（盘盈盘亏 stock / journal 批量 INSERT）、`features/inventory/discovery-posting.ts:49/64`（发现行 stock / journal INSERT）。三处都必须带 `owner_code`，否则 032 后 INSERT 缺 NOT NULL 列、SELECT/联表读错货主行。

### 2.4 契约 8 文件影响面（R4，供 P1-2 派工；不属 P1-1 代码批）

静态核对 2026-11-27，按 `supplier` 关键字取并集；P1-1 不改契约文件，P1-2 按本表落地并跑 `npm run openapi`。

| 文件（`packages/contracts/src`） | 现状 | P1-2 改什么 |
|---|---|---|
| `master-data.ts` | 主数据枚举含 `suppliers` | 枚举/路由改 `owners`，保留旧 `suppliers` 仅作已废弃别名；货主字段 `code` 内部不出参 |
| `party-contacts.ts` | `partyType` 含 `supplier` | `owner` 枚举、`ownerCode` 字段、默认项约束；旧值仅迁移期兼容 |
| `inbound.ts` | `supplierCode`/`supplierName`（契约字段，不是 `supplierNameSnapshot`；快照名在库表/读模型） | 改 `ownerCode`/`ownerName`；请求/响应保持向后兼容一阶段（旧字段读入映射，不双写） |
| `list-display.ts` | 列/筛选标签「供应商」 | 改「货主」；货主编码列移除；历史名称列可选且默认不导出 |
| `web-list-query.ts` | 列表查询参数无 `owner` | 只增 `owner`（多值逗号，可显式含停用货主编码供历史查询）；空值=全部**启用**货主；未知编码 422；不新增停用开关参数（用户 2026-11-28；`P1_2` §3/§12、`DECISION_LOG` Q6） |
| `analysis.ts` | 排行契约键为 `tops.suppliers`（`tops = {products,customers,suppliers}`，元素 `{code,name,inboundGrams,outboundGrams,rankedGrams}`） | 改 `tops.owners`；Web 消费处 `data.suppliers` 随契约批改 `owners`；`partner` 字段在报表 normalizer/出库读模型另有位置，不在 analysis 排行键内，P1-2 不在此处改 partner |
| `audit-registry.ts` | 审计对象类型含 `suppliers` | 类型改 `owners`，旧审计记录只读展示不改写 |
| `numbering-policy.ts` | 主数据编码类别含供应商 | 改「货主」；`S` 前缀与位宽不变 |

> 说明：`inventory-posting.ts`、`stock-source.ts` 等契约的 owner 维度属 P1-4/P5 过滤与 `StockBalance`（P3），不在本 8 文件内；P1-2 若新增 `ownerCode` 到库存契约，须单列并计入契约变更，不得混入本次"改名"范围。Web 20 / E2E 16 spec + 2 helper（核心定位 13）的清单与断言由 t5 在 `P1_2_OWNER_FILTER_SPEC.md` §8.1 维护，本文只保留计数。

### 2.5 口径澄清一：货主表主键列名


`MULTI_OWNER_SPEC` §2.2/§14.1 写"`supplier_code` 列改名 `owner_code`"，但 `master_suppliers` 的实际主键列是 **`code`**（002），且 §2.3 货主档案字段表也写 `code`。落地口径：

- **`master_owners` 保留主键列名 `code`**（与 `master_customers`/`master_warehouses` 一致，`master_code_counters` 与 `NUMBERING_SPEC` 不用改）；
- "`supplier_code` → `owner_code`"只作用于**引用列**：`inbound_receipts.supplier_code`、`party_contacts.supplier_code`（改造成 `owner_ref_code`）；
- 该澄清已登记台账；若用户要求货主表也改叫 `owner_code`，须先改 §2.3 字段表与 `NUMBERING_SPEC`，再改本规格。

## 3. 目标结构（032 之后）

### 3.1 `master_owners`

| 列 | 类型/约束 | 说明 |
|---|---|---|
| `code` | `VARCHAR(80) PRIMARY KEY` | `S` + 4 位；内部标识、界面不展示 |
| `name` | `VARCHAR(200) NOT NULL` | 货主名称 |
| `active` | `TINYINT(1) NOT NULL DEFAULT 1 CHECK(active IN (0,1))` | 停用不可新建引用 |
| `is_default` | `TINYINT(1) NOT NULL DEFAULT 0 CHECK(is_default IN (0,1))` | 默认货主 |
| `default_owner_guard` | `TINYINT GENERATED ALWAYS AS(CASE WHEN is_default=1 THEN 1 ELSE NULL END) STORED` | 配合 `UNIQUE` 保证"至多一条默认"（NULL 可重复） |
| `default_customer_code` | `VARCHAR(80) NULL` + FK→`master_customers(code)` | 出库客户默认值 |
| `preferred_measure_mode` | `VARCHAR(16) NULL` + CHECK ∈ {`package_tonne`,`piece_weight`} | 只作新建行预选 |
| `preferred_pick_mode` | `VARCHAR(16) NULL` + CHECK ∈ {`scan`,`manual`} | 只作界面默认焦点 |
| `memo`、`legacy_code`、`search_text`、`source_del_flag`、`source_row_json`、`created_at`、`updated_at` | 沿用 | **业务字段存量数据不动**；唯一例外是 `legacy_code`：除"老 ERP 编码"外，032 起兼作**迁移来源标记**，步骤 4a 仅把为空的补成 `code`（用户 2026-11-28 选 A，见 §5.4 ④），API/客户端不得写入或改写；其余列不写 |
| 约束 | `UNIQUE owner_default_guard_uq(default_owner_guard)`；`CHECK owner_default_active_chk(NOT(is_default=1 AND active=0))` | 默认货主不可停用 |

- "默认货主不可删除"没有 DB 级 DELETE 守卫，由 API 只提供停用/编辑、不提供删除落实（P1-3/P1-2）。
- "全系统恰好一条"由迁移创建 + 唯一约束保证"至多一条"；"至少一条"由 `P1-1` 验收 SQL 与 API 守卫保证（业务上不允许删默认货主）。
- `S` 计数器与编码格式不变；`legacy_code` 仍指老 ERP 编码，**不是**货主关联列（§2.3）。

### 3.2 联系人两张表

| 表 | 032 后 |
|---|---|
| `party_contacts` | `party_type IN ('customer','owner')`；物理列 `customer_code`/`owner_ref_code`（恰一非空）；生成列 `owner_code=COALESCE(customer_code,owner_ref_code)` STORED；`UNIQUE contact_owner_key(id,party_type,owner_code)`；`INDEX contact_owner_list(party_type,owner_code,active,id)`；`owner_ref_code` FK→`master_owners(code)` |
| `party_contact_defaults` | `party_type IN ('customer','owner')`（行值迁移）；`party_code` 值沿用原编码；PK 不变；FK `(contact_id,party_type,party_code)→party_contacts(id,party_type,owner_code)` 重建 |

### 3.3 单据/库存/流水

| 表 | 032 后 | 新写要求 |
|---|---|---|
| `inbound_receipts` | `owner_code VARCHAR(80) NOT NULL` FK→`master_owners`；`owner_name_snapshot`（原 `supplier_name_snapshot` 改名，值不动）；`legacy_supplier_code VARCHAR(80) NULL`（原 `supplier_code` 值） | **过渡限制（方案 A）**：P1-1/P1-2 服务端只接受默认货主，其他货主返回 422 `OWNER_NOT_SELECTABLE_UNTIL_P1_3`（中文「该货主暂不可用于新单，P1-3 起开放」）；**P1-3 起放开**到全部启用货主。字段名改 owner_code，新建必填 |
| `outbound_orders` | `owner_code VARCHAR(80) NULL` FK→`master_owners`；`owner_name_snapshot VARCHAR(200) NULL`；`customer_name VARCHAR(200) NULL`（032 放宽，原 001 为 NOT NULL）；索引 `(owner_code,status,created_at DESC,id DESC)` | 同上：P1-1/P1-2 新单只允许默认货主（422 同上），服务端写默认货主；**P1-3 迁移 033 收紧 owner_code NOT NULL** 并删除回退；空客户写 NULL，历史空串保留（§3.5） |
| `stock` | `owner_code VARCHAR(80) NOT NULL` FK；PK 改为 `(warehouse_code,owner_code,product_code,source_del_flag)` | 由单据货主写入（过渡期只能默认货主）；不改包/吨值与 CHECK |
| `stock_journal` | `owner_code VARCHAR(80) NOT NULL` FK | 由单据/操作货主写入（过渡期只能默认货主）；不改 before/after 与精度 |

> 032 后的临时状态：商品还没有货主（P2-1）、库存表还没改名 `stock_aggregate`（P3-1）、桶层不存在（P3-2）——这是**计划内的中间态**，不得为了"看起来完整"提前建列/建表。

### 3.4 口径澄清二：`stock` 主键包含货主

`MULTI_OWNER_SPEC` §15.1 只说"库存货主列回填"，P3-1 才改名并加 `product_id` 键。但 P1-3 起可建新货主，若 `stock` 主键不含 `owner_code`，两个货主同一仓库同一商品会撞同一行，库存必错。落地口径：

- 032 直接把 `owner_code` 放进 `stock` 主键：`(warehouse_code,owner_code,product_code,source_del_flag)`；
- 与目标键 `(warehouse_code,owner_code,product_id,source_del_flag)` 只差 `product_code→product_id`，P3-1 再换，不返工；
- 加列必须在同一迁移内先回填默认货主、再换主键，顺序见 §4.3。

### 3.5 客户名称为空（R8）

`MULTI_OWNER_SPEC` §2.6/§10.1、Q7 要求「空客户保存成功并显示未填写客户」，但 001 的 `outbound_orders.customer_name` 是 **NOT NULL**，当前写单必带客户名。032 一并放宽，口径固定为：

| 项 | 规则 |
|---|---|
| DDL | `outbound_orders.customer_name` 改为 `VARCHAR(200) NULL`（只放宽，不加默认值、不加 CHECK） |
| 存量回填 | **不改写**：历史行保持原值；历史 `''` 空串保留（种子/历史导入会写空串，见 `db/seed-history.ts`），不批量转 NULL、不补「未填写客户」字样 |
| 新写（P1-2/P1-3） | 客户为空写 `NULL`；`customer_code` 与 `customer_name` 成对为空或成对有值；`customer_name` 一旦有值仍保留名称快照 |
| 历史/显示口径 | `NULL` 与 `''` 在界面、详情、纸单、导出、报表**统一显示「未填写客户」**（`UX_STANDARDS` 空值通用规则的专项例外），不显示空白/`null`；不猜补、不回写 |
| 统计 | 报表/对账单列「未填写客户」，不并入任何真实客户；`customer_code` 为空的历史单不因名称空串而算有客户 |
| 异常清单 | 存量中 `customer_code` 非空但 `customer_name` 为空/空串的行列入迁移报告异常清单（不阻断迁移），P1-2 起由契约校验阻断新增 |

### 3.6 过渡守卫：非默认货主库存 vs 盘点/报表（R4，P1-3～P5-2）

032 之后、P5-2 之前存在一段"库存已按货主、盘点与按货主报表还没适配"的窗口。若不设守卫，会出现：多货主同商品同仓时盘点快照 `(stocktake_id, product_code)` 无法区分货主（重复行/错盘），或报表把某货主余额当成全部。批次顺序与守卫固定如下，任何一批都不得跳过：

| # | 时间点/批次 | 必须成立 | 落地位置 |
|---:|---|---|---|
| G0 | P1-1～P1-2（方案 A：服务端限制） | **守卫**：新建入库/出库的单据服务端只接受默认货主；请求其他货主一律 422 `OWNER_NOT_SELECTABLE_UNTIL_P1_3`（中文原因），不得只靠前端置灰。因此非默认货主库存恒为 0（作为验收断言，而非仅承诺）；P1-2 的主数据候选接口对"新单可用"只返回默认货主 | P1-1 最小适配（inbound/outbound create 校验）＋ P1-2 候选接口 ＋ P1-1 负向测试 |
| G1 | P1-3（首次允许非默认货主建单） | **盘点歧义守卫必须先于/同批上线**：创建盘点、继续录入、回写前检查该仓每个商品「有库存的货主数 ≤ 1」；超过 1 返回 422 `STOCKTAKE_OWNER_AMBIGUOUS`，提示先按货主分仓/清零或等 P5-2。G1 未上线时不得放开 G0 的默认货主限制 | 盘点模块（`stocktake/create`、`preview`、`post`）＋ P1-3 发布门禁 |
| G2 | P1-3～P1-4 | 所有列表/报表/导出/看板默认「全部货主」合计，合计口径正确；不得静默挑一个货主，也不得声称"按货主拆分"；P1-4 加 `owner` 过滤后才提供按货主查询 | P1-4 查询与页面 |
| G3 | P1-4 | 货主过滤默认全部、可切单货主；历史停用货主手动可选；盘点列表不加货主过滤（留 P5-2） | P1-4 验收 |
| G4 | P1-3 起 | 货主停用守卫按「该货主」库存/进行中引用检查（不是全货主合计）；仓库停用仍按全货主合计 | 主数据守卫 |
| G5 | P5-2 | 盘点加 `stocktakes.owner_code` 与快照/读数货主键，盘点按货主隔离、同仓串行；**G1 守卫在 P5-2 迁移同批移除**，不得提前删 | P5-2 迁移与验收 |

- **为什么不能"全部货主"兜底**：只读合计可以全货主；盘点快照、库存余额、扣减与证据必须唯一货主。G0 用服务端限制把非默认货主库存挡在门外，G1 是放开后唯一允许"先拒绝、后适配"的过渡手段，拒绝理由必须是中文且可操作（提示受影响商品与货主）。
- **P1-3 实现口径（2026-11-28，生效）**：G1 按「仓 + 商品」判定并覆盖 create/继续录入/preview/discovery-validation/post；除「>1 个有库存货主」外，同一商品多个货主库存行全为零（无法唯一确定货主）也返回 `STOCKTAKE_OWNER_AMBIGUOUS`；盘点快照、差异核对与回写按商品解析唯一货主（有库存货主 > 唯一库存行货主 > 默认货主），不再整仓取单一 owner。详见 `MULTI_OWNER_SPEC` §15.7 第 2 条。
- **顺序约束**：P1-1/P1-2（G0 服务端限制）→ P1-3（先上线 G1，再放开非默认货主建单，同批 033）→ P3（双层库存/入库件重）→ P4 → P5-1（报表按货主/层）→ P5-2（盘点按货主，移除 G1）。若 P5-2 提前，可提前移除 G1，但必须同批补盘点 owner 键并重跑盘点回归。
- **验收**：G0 阶段必须有负向用例（新入库/出库选非默认货主 → 422 中文原因）并校验非默认货主 `stock` 行数 = 0；G1 生效期间必须有负向用例（同仓同商品两货主库存 → 创建盘点 422、回写 422）；G2 阶段必须有"全货主合计=各货主之和"的对账用例。

## 4. 迁移 032 up

### 4.1 步骤清单（顺序不可调）

1. 会话锁等待上限 `lock_wait_timeout=5`；
2. 先摘掉两处指向 `master_suppliers` 的外键（`inbound_receipts.supplier_code`、`party_contacts.supplier_code`）与 `party_contact_defaults`→`party_contacts` 的外键（后者为步骤 6 重建联系人让路），避免依赖 `RENAME TABLE` 自动改写外键；
3. `RENAME TABLE master_suppliers TO master_owners`；
4. `master_owners` 扩列 + 默认唯一约束 + 默认客户 FK + CHECK；搜索索引改名；
4a. **写迁移标记**：`UPDATE master_owners SET legacy_code=code WHERE is_default=0 AND legacy_code IS NULL`——把 014 之后新建、`legacy_code` 为空的存量供应商补成"迁移来源"（与 014 的既有回填一致）；此时默认货主尚未插入，`is_default=0` 覆盖全部行；down 条件 2 用该标记区分迁移来源与 032 后新建货主；
5. 取号（`master_code_counters` 的 `S` 计数器 +1）并插入默认货主（`legacy_code` 保持 NULL、`is_default=1`）；
6. 重建 `party_contacts`（生成列/CHECK/索引/FK/行值），再重建 `party_contact_defaults` 行值与 FK；
7. `inbound_receipts`：先落 `legacy_supplier_code`，再改名列，再重建 FK/索引；
8. `outbound_orders`：放宽 `customer_name` 为 NULL、加货主与名称快照、回填默认货主与名称、建 FK/索引（可空）；
9. `stock`：加列、回填、改 NOT NULL、换主键、建 FK；
10. `stock_journal`：加列、按单据回填、兜底默认货主、改 NOT NULL、建 FK。

### 4.2 联系人重建顺序（对照 012 事实，防撞列/破 CHECK）

```sql
-- 6.1 先加物理列并从 supplier_code 回填（此时生成列 owner_code 仍在，不受影响）
ALTER TABLE party_contacts ADD COLUMN owner_ref_code VARCHAR(80) NULL AFTER supplier_code;
UPDATE party_contacts SET owner_ref_code=supplier_code;

-- 6.2 删依赖对象：命名 CHECK、依赖生成列的两个索引、party_type 旧 CHECK
--     隐式约束名以 SHOW CREATE TABLE 为准（012：party_contacts_chk_1 = party_type）
ALTER TABLE party_contacts
  DROP CHECK contact_owner,
  DROP CHECK party_contacts_chk_1,
  DROP INDEX contact_owner_key,
  DROP INDEX contact_owner_list;

-- 6.3 删生成列与旧物理列（生成列必须先无索引引用）
ALTER TABLE party_contacts DROP COLUMN owner_code, DROP COLUMN supplier_code;

-- 6.4 新物理列 FK → master_owners
ALTER TABLE party_contacts
  ADD CONSTRAINT contact_owner_ref_fk FOREIGN KEY(owner_ref_code) REFERENCES master_owners(code) ON DELETE RESTRICT;

-- 6.5 重建生成列（列名仍是 owner_code，表达式换成 owner_ref_code）
ALTER TABLE party_contacts
  ADD COLUMN owner_code VARCHAR(80) GENERATED ALWAYS AS(COALESCE(customer_code,owner_ref_code)) STORED;

-- 6.6 先改行值，再加 CHECK（顺序颠倒会因存量 supplier 行校验失败）
UPDATE party_contacts SET party_type='owner' WHERE party_type='supplier';
UPDATE party_contact_defaults SET party_type='owner' WHERE party_type='supplier';

-- 6.7 新 CHECK：类型枚举 + 归属恰一
ALTER TABLE party_contacts
  ADD CONSTRAINT contact_party_type CHECK(party_type IN ('customer','owner')),
  ADD CONSTRAINT contact_owner CHECK(
    (party_type='customer' AND customer_code IS NOT NULL AND owner_ref_code IS NULL)
    OR (party_type='owner' AND owner_ref_code IS NOT NULL AND customer_code IS NULL)),
  ADD UNIQUE KEY contact_owner_key(id,party_type,owner_code),
  ADD INDEX contact_owner_list(party_type,owner_code,active,id);

-- 6.8 重建默认联系人 FK（列名未变，值沿用原编码）
ALTER TABLE party_contact_defaults
  ADD CONSTRAINT party_contact_default_fk FOREIGN KEY(contact_id,party_type,party_code)
  REFERENCES party_contacts(id,party_type,owner_code) ON DELETE RESTRICT;
```

### 4.3 表与列 DDL 与回填

```sql
SET SESSION lock_wait_timeout=5;

-- 1) 临时摘掉外键（隐式名以 SHOW CREATE TABLE 为准）
ALTER TABLE inbound_receipts DROP FOREIGN KEY inbound_receipts_ibfk_1;
ALTER TABLE party_contacts DROP FOREIGN KEY party_contacts_ibfk_2;
ALTER TABLE party_contact_defaults DROP FOREIGN KEY party_contact_defaults_ibfk_1;

-- 2) 改名
RENAME TABLE master_suppliers TO master_owners;

-- 3a) 货主扩列（先只加列；全部行 is_default=0，可通过后面的 CHECK）
ALTER TABLE master_owners
  ADD COLUMN is_default TINYINT(1) NOT NULL DEFAULT 0 CHECK(is_default IN (0,1)),
  ADD COLUMN default_customer_code VARCHAR(80) NULL,
  ADD COLUMN preferred_measure_mode VARCHAR(16) NULL,
  ADD COLUMN preferred_pick_mode VARCHAR(16) NULL;

-- 3b) 生成列/唯一/CHECK/FK 与搜索索引改名（生成列依赖 3a）
ALTER TABLE master_owners
  ADD COLUMN default_owner_guard TINYINT GENERATED ALWAYS AS(CASE WHEN is_default=1 THEN 1 ELSE NULL END) STORED,
  ADD UNIQUE KEY owner_default_guard_uq(default_owner_guard),
  ADD CONSTRAINT owner_default_active_chk CHECK(NOT(is_default=1 AND active=0)),
  ADD CONSTRAINT owner_default_customer_fk FOREIGN KEY(default_customer_code) REFERENCES master_customers(code) ON DELETE RESTRICT,
  ADD CONSTRAINT owner_preferred_measure_chk CHECK(preferred_measure_mode IS NULL OR preferred_measure_mode IN ('package_tonne','piece_weight')),
  ADD CONSTRAINT owner_preferred_pick_chk CHECK(preferred_pick_mode IS NULL OR preferred_pick_mode IN ('scan','manual')),
  RENAME INDEX master_suppliers_search_text TO master_owners_search_text;

-- 4a) 迁移标记：把 014 之后新建、legacy_code 为空的存量供应商补成迁移来源（默认货主此时还未插入）
UPDATE master_owners SET legacy_code=code WHERE is_default=0 AND legacy_code IS NULL;

-- 4) 取号并建默认货主（号码不复用；已有 S 计数器就 +1；默认货主 legacy_code 保持 NULL、is_default=1）
INSERT INTO master_code_counters(prefix,`last_value`) VALUES('S',1)
  ON DUPLICATE KEY UPDATE `last_value`=`last_value`+1;
INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default,legacy_code)
SELECT CONCAT('S',LPAD(`last_value`,4,'0')),'默认货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,1,NULL
FROM master_code_counters WHERE prefix='S';

-- 5) 联系人重建：见 §4.2（6.1–6.8）

-- 6) 入库单：原供应商编码留证 → 改列名 → 重建 FK/索引
ALTER TABLE inbound_receipts ADD COLUMN legacy_supplier_code VARCHAR(80) NULL AFTER supplier_code;
UPDATE inbound_receipts SET legacy_supplier_code=supplier_code;
ALTER TABLE inbound_receipts
  RENAME COLUMN supplier_code TO owner_code,
  RENAME COLUMN supplier_name_snapshot TO owner_name_snapshot;
ALTER TABLE inbound_receipts
  ADD CONSTRAINT inbound_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  ADD INDEX inbound_owner_created(owner_code,created_at DESC,id DESC);

-- 7) 出库单：加货主与名称快照、放宽 customer_name（R8），回填默认货主（可空，033 才收紧）
ALTER TABLE outbound_orders
  MODIFY COLUMN customer_name VARCHAR(200) NULL,
  ADD COLUMN owner_code VARCHAR(80) NULL AFTER customer_name,
  ADD COLUMN owner_name_snapshot VARCHAR(200) NULL AFTER owner_code;
UPDATE outbound_orders
  SET owner_code=(SELECT code FROM master_owners WHERE is_default=1),
      owner_name_snapshot=(SELECT name FROM master_owners WHERE is_default=1)
  WHERE owner_code IS NULL;
-- customer_name 存量不改写：NULL 与 '' 均保留，显示统一按「未填写客户」（§3.5/§6.3）
ALTER TABLE outbound_orders
  ADD CONSTRAINT outbound_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  ADD INDEX outbound_owner_status_created(owner_code,status,created_at DESC,id DESC);

-- 8) 聚合库存：加货主 → 回填 → 收紧 → 换主键；FK 单独一条（避免换主键与建 FK 同语句）
ALTER TABLE stock ADD COLUMN owner_code VARCHAR(80) NULL AFTER warehouse_code;
UPDATE stock SET owner_code=(SELECT code FROM master_owners WHERE is_default=1);
ALTER TABLE stock
  MODIFY COLUMN owner_code VARCHAR(80) NOT NULL,
  DROP PRIMARY KEY,
  ADD PRIMARY KEY(warehouse_code,owner_code,product_code,source_del_flag);
ALTER TABLE stock
  ADD CONSTRAINT stock_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT;

-- 9) 流水：加货主 → 按单据回填 → 兜底默认货主 → 收紧 → FK
ALTER TABLE stock_journal ADD COLUMN owner_code VARCHAR(80) NULL AFTER warehouse_code;
UPDATE stock_journal j JOIN inbound_receipts r ON r.id=j.inbound_receipt_id
  SET j.owner_code=r.owner_code WHERE j.inbound_receipt_id IS NOT NULL;
UPDATE stock_journal j JOIN outbound_orders o ON o.id=j.order_id
  SET j.owner_code=o.owner_code WHERE j.order_id IS NOT NULL AND j.owner_code IS NULL;
UPDATE stock_journal SET owner_code=(SELECT code FROM master_owners WHERE is_default=1) WHERE owner_code IS NULL;
ALTER TABLE stock_journal
  MODIFY COLUMN owner_code VARCHAR(80) NOT NULL,
  ADD CONSTRAINT journal_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT;
```

实施注意（必须核对，不得照抄猜名）：

1. 所有隐式约束/索引名（`inbound_receipts_ibfk_1`、`party_contacts_ibfk_1/_2`、`party_contact_defaults_ibfk_1`、`party_contacts_chk_1`、`supplier_code` 上的 FK 索引名）以克隆库 `SHOW CREATE TABLE` 为准；改名后用 `RENAME INDEX`/重建索引兜住索引名，避免"表对了、索引还叫 supplier"。
2. 迁移脚本里不要出现 `DELIMITER`/`CREATE PROCEDURE`/`CREATE TRIGGER`；需要多步回填就多条语句（驱动逐条执行）。
3. 若克隆库已存在 `is_default=1`（演练重跑），步骤 4 的插入会被 `WHERE` 条件挡掉；重跑前必须整库恢复，不允许在已迁移库上"补跑"。
4. `UPDATE ... JOIN` 在 032 只用于回填；若驱动把多表 UPDATE 按单语句执行无问题（现有迁移已有 JOIN UPDATE 先例，020）。
5. 若 `master_code_counters` 无 `S` 行且已存在 `S0001` 编码的供应商（理论上 014 会建计数器，不应出现）：迁移必须**失败并停止**，不得跳过或改号。

## 5. down 与回滚

### 5.1 拒绝回退条件（写入 `migrate.ts` 专用守卫）

down 只允许在"迁移后没有产生非默认货主业务数据"时执行；下列检查任一不满足即抛错（中文原因格式同 030/031/017），不允许"先删再报错"：

| # | 检查 | SQL（示意） | 不满足时的含义 |
|---:|---|---|---|
| 1 | 默认货主存在且唯一 | `SELECT COUNT(*) FROM master_owners WHERE is_default=1` = 1 | 默认货主被改名/删除/重复，结构已不可逆 |
| 2 | 无**迁移后新建**的货主 | `SELECT code FROM master_owners WHERE is_default=0 AND legacy_code IS NULL LIMIT 1` 为空。**032 up 步骤 4a 已对全部存量非默认货主执行 `UPDATE master_owners SET legacy_code=code WHERE legacy_code IS NULL`**（含 014 之后经 API 新建、原本为空的供应商），因此 `legacy_code` 非空=迁移来源（可回退合并回供应商）、为空=032 后新建（回退无供应商来源）；默认货主 `is_default=1` 不参与该判定 | 已新建货主 → 回退会丢主数据；前向修复或由用户决定删除，本规格不接受静默丢失（§5.4） |
| 3 | 单据/库存/流水不挂非默认货主 | `inbound_receipts`、`outbound_orders`、`stock`、`stock_journal` 中 `owner_code IS NULL OR owner_code<>(SELECT code FROM master_owners WHERE is_default=1)` 均空 | 有非默认货主业务数据，或列被写成 NULL → 前向修复 |
| 4 | 入库留证完整（回退必需） | `SELECT id FROM inbound_receipts WHERE legacy_supplier_code IS NULL LIMIT 1` 为空 | 无法恢复 `supplier_code`，回退会造空外键 |
| 5a | 默认货主**没有联系人** | `SELECT id FROM party_contacts WHERE party_type='owner' AND owner_ref_code=(SELECT code FROM master_owners WHERE is_default=1) LIMIT 1` 为空 | D6 会把默认货主编码写成 `supplier_code`，D7 删默认货主后成为孤儿 → D10 建 FK 失败；拒绝原因「拒绝回退：默认货主存在联系人，回退会丢失归属」 |
| 5b | 默认货主**没有默认联系人** | `SELECT 1 FROM party_contact_defaults WHERE party_type='owner' AND party_code=(SELECT code FROM master_owners WHERE is_default=1) LIMIT 1` 为空 | 同上；拒绝原因「拒绝回退：默认货主存在默认联系人」 |
| 5c | 迁移来源联系人无孤儿 | `party_type='owner'` 且 `owner_ref_code<>默认货主` 的行，其 `owner_ref_code` 均能在 `master_owners` 找到 | 回退会产生孤儿联系人 |
| 6 | 无 032 之后的后续迁移 | 若已应用 033/P3/P4/P5 迁移（`product_id`、`stock_buckets`、`pick_channel` 等），先按各自 down 回退到 032 | 跨批回退不在本 down 职责内 |

> **与 §5.3 的关系**：迁移来源货主（`legacy_code` 非空）的联系人可机械映射回 `supplier`；**默认货主的联系人/默认项不可映射**（回退后无对应供应商），因此由 5a/5b 明确拒绝并给中文原因，不留在 D6 之后才发现 FK 建不起来。条件 2 已拒绝所有迁移后新建货主，故其联系人不进入回退路径。

### 5.2 down 可执行顺序（R2）

顺序固定为"**先恢复入库原供应商编码 → 再删默认货主 → 再改回表名并重建 FK**"，不得颠倒；每步单独一条语句（驱动按 `;` 拆分，`multipleStatements=false`）。

```sql
-- D1 流水：去掉货主列（FK 先删）
ALTER TABLE stock_journal DROP FOREIGN KEY journal_owner_fk, DROP COLUMN owner_code;

-- D2 聚合库存：恢复 031 主键后再删列
ALTER TABLE stock DROP FOREIGN KEY stock_owner_fk;
ALTER TABLE stock DROP PRIMARY KEY, ADD PRIMARY KEY(warehouse_code,product_code,source_del_flag);
ALTER TABLE stock DROP COLUMN owner_code;

-- D3 出库单：先去掉货主列；customer_name 恢复 031 的 NOT NULL（NULL 归一为空串，见 §5.4）
ALTER TABLE outbound_orders
  DROP FOREIGN KEY outbound_owner_fk,
  DROP INDEX outbound_owner_status_created,
  DROP COLUMN owner_name_snapshot,
  DROP COLUMN owner_code;
UPDATE outbound_orders SET customer_name='' WHERE customer_name IS NULL;
ALTER TABLE outbound_orders MODIFY COLUMN customer_name VARCHAR(200) NOT NULL;

-- D4 入库单：先用 legacy_supplier_code 恢复 supplier_code，再改回列名与删留证列
ALTER TABLE inbound_receipts DROP FOREIGN KEY inbound_owner_fk, DROP INDEX inbound_owner_created;
ALTER TABLE inbound_receipts
  RENAME COLUMN owner_code TO supplier_code,
  RENAME COLUMN owner_name_snapshot TO supplier_name_snapshot;
UPDATE inbound_receipts SET supplier_code=legacy_supplier_code;
ALTER TABLE inbound_receipts DROP COLUMN legacy_supplier_code;

-- D5 联系人默认项：类型回 supplier（FK 先删）
ALTER TABLE party_contact_defaults DROP FOREIGN KEY party_contact_default_fk;
UPDATE party_contact_defaults SET party_type='supplier' WHERE party_type='owner';

-- D6 联系人：删新约束/生成列 → 恢复 supplier_code → 恢复旧生成列/CHECK/UNIQUE/索引
ALTER TABLE party_contacts
  DROP UNIQUE KEY contact_owner_key,
  DROP INDEX contact_owner_list,
  DROP CHECK contact_owner,
  DROP CHECK contact_party_type,
  DROP COLUMN owner_code;
ALTER TABLE party_contacts ADD COLUMN supplier_code VARCHAR(80) NULL AFTER owner_ref_code;
UPDATE party_contacts SET supplier_code=owner_ref_code;
ALTER TABLE party_contacts DROP FOREIGN KEY contact_owner_ref_fk, DROP COLUMN owner_ref_code;
UPDATE party_contacts SET party_type='supplier' WHERE party_type='owner';
ALTER TABLE party_contacts
  ADD COLUMN owner_code VARCHAR(80) GENERATED ALWAYS AS(COALESCE(customer_code,supplier_code)) STORED;
ALTER TABLE party_contacts
  ADD CONSTRAINT contact_party_type CHECK(party_type IN ('customer','supplier')),
  ADD CONSTRAINT contact_owner CHECK(
    (party_type='customer' AND customer_code IS NOT NULL AND supplier_code IS NULL)
    OR (party_type='supplier' AND supplier_code IS NOT NULL AND customer_code IS NULL)),
  ADD UNIQUE KEY contact_owner_key(id,party_type,owner_code),
  ADD INDEX contact_owner_list(party_type,owner_code,active,id);

-- D7 删除默认货主：此时 inbound/outbound/stock/journal 的 FK 与 contact_owner_ref_fk 均已摘除
DELETE FROM master_owners WHERE is_default=1;

-- D8 货主表回退：删新约束与新列，索引名还原
ALTER TABLE master_owners
  DROP FOREIGN KEY owner_default_customer_fk,
  DROP INDEX owner_default_guard_uq,
  DROP CHECK owner_default_active_chk,
  DROP CHECK owner_preferred_measure_chk,
  DROP CHECK owner_preferred_pick_chk,
  DROP COLUMN default_owner_guard,
  DROP COLUMN is_default,
  DROP COLUMN default_customer_code,
  DROP COLUMN preferred_measure_mode,
  DROP COLUMN preferred_pick_mode,
  RENAME INDEX master_owners_search_text TO master_suppliers_search_text;

-- D9 表名回退
RENAME TABLE master_owners TO master_suppliers;

-- D10 重建 031 的外键（约束名沿用 012 的隐式名，便于 SHOW CREATE 对比；索引由 FK 自动建）
ALTER TABLE inbound_receipts
  ADD CONSTRAINT inbound_receipts_ibfk_1 FOREIGN KEY(supplier_code) REFERENCES master_suppliers(code) ON DELETE RESTRICT;
ALTER TABLE party_contacts
  ADD CONSTRAINT party_contacts_ibfk_2 FOREIGN KEY(supplier_code) REFERENCES master_suppliers(code) ON DELETE RESTRICT;
ALTER TABLE party_contact_defaults
  ADD CONSTRAINT party_contact_defaults_ibfk_1 FOREIGN KEY(contact_id,party_type,party_code)
  REFERENCES party_contacts(id,party_type,owner_code) ON DELETE RESTRICT;

-- D11 不回退 master_code_counters（§5.5）
```

执行要点：

1. **D4 必须在 D7 之前**：`legacy_supplier_code` 是恢复 `supplier_code` 的唯一来源；若先删默认货主再读留证，行值仍可读但一旦漏读就永久丢失证据。
2. **D4/D5/D6 都先摘 FK**：D4 摘 `inbound_owner_fk`；D5 摘 `party_contact_default_fk`；D6 摘 `contact_owner_ref_fk`，否则 D7 删除默认货主会被外键拒绝。
3. `customer_name` 的 `NULL → ''` 是 031 结构（NOT NULL）的必要归一，属**已接受差异**，写入演练报告（§5.4）。
4. 索引/约束物理名允许与原自动名不同（MySQL 自动命名），但表、列、主键列序、唯一键、FK 目标与 `ON DELETE` 行为必须与 031 一致。
5. **D1–D10 不回退 `legacy_code`**：032 步骤 4a 写入的迁移标记保留，属 §5.4 ④ 已接受差异；报告只写回填行数，不逐行，也不在 down 里补 `UPDATE ... SET legacy_code=NULL`。
6. down 只在克隆库演练或"无新数据"的本地库执行；开发样本库已有新业务时按前向修复，不盲目回退（§14.11）。

### 5.3 口径澄清三：§14.2 第 12 步「已存在 owner 联系人先拒绝」的落地

`MULTI_OWNER_SPEC` §14.2 第 12 步写"若已存在 `party_type='owner'` 的联系人/默认项，先拒绝；否则逆序恢复"。但**迁移本身就产生 owner 联系人/默认项**（存量送货档案全部改 owner），照字面执行会让 032 永不可回退。落地口径：

- 联系人可**机械映射回退**：`owner_ref_code → supplier_code`、`party_type='owner' → 'supplier'`、恢复生成列 `COALESCE(customer_code,supplier_code)`（D5/D6）；
- 但只有**迁移来源货主**（014 已回填 `legacy_code=code`，即原供应商档案）的联系人能这样映射；**默认货主的联系人/默认项没有对应供应商**，D6 后 `supplier_code` 会成为孤儿、D10 建 FK 失败，因此由 §5.1 条件 5a/5b **明确拒绝**并给中文原因，不再宣称"全部可映射"；
- 迁移后新建货主（`legacy_code` 为空）由 §5.1 条件 2 拒绝，其联系人不进入回退路径；
- 与 §5.1 一致：条件 1–6 全过时，迁移来源联系人与默认项的数量/归属在回退前后逐项相等（§7.7 第 3 步核对）；"存在 owner 联系人"本身不是拒绝理由，"存在默认货主联系人"才是；
- 该澄清已登记台账；若用户要求更严格（例如保留任意 owner 联系人就拒绝），则 down 只能在"迁移后未创建任何联系人"的库演练，须在 P1-5 记录写明，不能假装可回退。

### 5.4 down 演练与已接受差异

克隆库必须完整跑一次 `migrateDown` 032（§7.7）：

1. 演练前记录 031 基线指纹（表/列/主键/唯一键/FK/行数与关键合计），并单独记录 `master_suppliers` 中 `legacy_code IS NULL` 的**迁移来源**供应商行数（即步骤 4a 将回填的行数）；
2. 应用 032 → 跑 §7.1–§7.9 → 回退 032；
3. 逐项比对：结构与数据回到 031；**只允许以下 4 项差异**，并在报告单列（不逐行打印）：
   - **①** `master_code_counters.S` 比迁移前 +1（§5.5）；
   - **②** `customer_name` 中迁移后产生的 `NULL` 被归一为 `''`（D3）；
   - **③** FK/索引物理名与 031 的自动名不同（行为一致）；
   - **④（用户 2026-11-28 选 A 接受）** 迁移来源供应商的 `legacy_code` 由 `NULL` 变为自身 `code`：032 步骤 4a 一次性写入、**down 的 D1–D10 不回退该列**。只影响内部迁移标记（`legacy_code` 本就承载老 ERP 编码/迁移来源，不展示、不参与业务），**库存包/吨、单据、流水、金额、客户、日期、状态均不变**；报告只写"回填行数 = N（迁移前 `legacy_code IS NULL` 的非默认货主行数）"，不逐行列出；重跑 up 因条件 `legacy_code IS NULL` 不再命中，不会二次改写。
4. 拒绝条件验证（逐条，中文原因）：①新建一个 `legacy_code` 为空的非默认货主 → 条件 2 拒绝；②把一张单/一行库存挂非默认货主，或把 owner 写成 NULL → 条件 3 拒绝；③给默认货主建一个联系人/默认项 → 条件 5a/5b 拒绝；④清空一张入库单的 `legacy_supplier_code` → 条件 4 拒绝；
5. **不接受**"迁移后新建、无业务数据的货主随 down 丢失"：条件 2 直接拒绝，必须先由用户决定删除该货主或前向修复，不得静默丢主数据；
6. 任何一项差异超出上述 4 项清单即视为 down 不合格，停止并修脚本，不得带病合入。

### 5.5 口径澄清四：编号计数器不回退

`NUMBERING_SPEC` §3.1 规则 2「流水号全局递增，不复用，删除不回收」。032 down 删除默认货主行，但**不把 `S` 计数器减回去**：

- 回滚后 `master_code_counters.S` 比迁移前大 1，属**已接受差异**，演练报告必须单列这一行（不是"指纹完全一致"）；
- 重跑 up 会得到下一个编号（如 `S0002`）的默认货主，编码变化不影响业务（编码不展示、不参与单据）；
- 想"回滚后完全复原"只能整库恢复备份，不能靠 down 改计数器（会违反不复用规则）。

## 6. 历史单据与名称快照

### 6.1 迁移处理

| 数据 | 处理 |
|---|---|
| 存量入库单 | `owner_code=默认货主`；`legacy_supplier_code=原 supplier_code`；`owner_name_snapshot` 保留原 `supplier_name_snapshot` **值**；单号/业务日期/状态/数量/客户/商品/库位均不改 |
| 存量出库单 | 新增 `owner_code=默认货主`、`owner_name_snapshot=迁移时默认货主名称`；`customer_name` 原值（含空串）不动；单号/日期/状态/客户编码/数量不改 |
| 存量发货记录/更正/流水 | 不新增货主列；货主由订单/入库单推导；`stock_journal.owner_code` 回填并与单据一致（校验差异 = 0） |
| 存量聚合库存 | `owner_code=默认货主`；包数/吨数/`source_del_flag`/`source_id` 原值保留；迁移前后逐仓逐品差 0 |
| 存量条码/扫码/盘点 | 032 不加列（P4/P5）；数据不删不改 |
| 存量联系人 | `party_type='owner'`、`owner_ref_code=原 supplier_code`；默认项 `party_type='owner'`、`party_code` 值不变 |

### 6.2 显示口径（P1-3 落地，032 只保证数据可解析）

- 货主列显示「默认货主」（按 `owner_code` 解析现行名称）；入库历史单可另显示「历史名称：X」（X 为原供应商名称快照，措辞不出现"供应商"）；
- 出库历史单没有原供应商证据，**只显示迁移时的名称快照**，不得写成"原供应商"；
- 快照缺失显示「历史未记录」；历史名称只作说明，不参与库存、对账、筛选；
- 列表/筛选/报表按 `owner_code` 分组，不按历史名称拆货主（§14.12）。

### 6.3 客户为空的历史与显示口径（R8）

- 存量单据 `customer_name` 可能是 NULL（032 后新写）或空串（历史/种子导入），**两种都保留原值**；032 不批量改写、不补占位符、不按订单号猜客户。
- 界面、详情、纸单、导出、报表统一显示「未填写客户」（`UX_STANDARDS` 空值通用规则的专项例外，不用「—」）；`customer_name` 空但 `customer_code` 有值属异常行，进迁移异常清单，显示仍按名称空处理并提示核对。
- 历史单据的客户名快照沿用原值；改名/停用客户不回写历史；客户为空不阻断确认与出库，但确认时写审计（`CUSTOMER_MISSING`，P1-2 契约）。
- 报表/对账单列「未填写客户」，不并入任何真实客户；统计口径：客户为空 = `customer_code IS NULL AND (customer_name IS NULL OR TRIM(customer_name)='')`，不按名称字符串猜。
- 032 只放宽列；"空客户可保存"的接口与提示在 P1-2/P1-3 落地，P1-1 验收只核对存量分布（§7.8）。

### 6.4 口径澄清五：出库历史名称来源

`MULTI_OWNER_SPEC` §14.12 只写"入库历史单保留原供应商名称"，未写出库（原模型没有供应商字段）。落地口径：

- 出库历史单 `owner_name_snapshot` 回填**迁移时的默认货主名称**（`SELECT name FROM master_owners WHERE is_default=1`），作为不受后续改名影响的冻结快照；
- 因此出库历史单的「历史名称：X」= 迁移时的默认货主名称，**不是**"原供应商"；界面与导出都不得出现供应商措辞；
- 该澄清已登记台账；若用户希望出库历史留空显示「历史未记录」，改成 `NULL` 也可，但必须在 P1-3 前定稿，不得实施时临时改。

## 7. 验收 SQL

在克隆库执行：迁移前后各跑一次"计数与合计指纹"，迁移后跑结构/约束/一致性检查。**以下全部必须为 0 或与期望值相等**，否则停止、不应用到开发库。

### 7.1 结构与约束

```sql
-- 旧表已不存在（1 行，count=0）
SELECT COUNT(*) FROM information_schema.tables
WHERE table_schema=DATABASE() AND table_name='master_suppliers';
-- 新列齐全（期望 5）
SELECT COUNT(*) FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='master_owners'
  AND column_name IN ('is_default','default_owner_guard','default_customer_code','preferred_measure_mode','preferred_pick_mode');
-- stock 主键前两列（期望 2 行，依次 warehouse_code、owner_code）
SELECT column_name FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name='stock' AND index_name='PRIMARY' AND seq_in_index<=2 ORDER BY seq_in_index;
-- 单据/流水货主列非空（各期望 1 = IS_NULLABLE 为 NO）
SELECT table_name,column_name,is_nullable FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name IN ('inbound_receipts','stock','stock_journal')
  AND column_name='owner_code';
-- 外键存在（期望 4：inbound_owner_fk、outbound_owner_fk、stock_owner_fk、journal_owner_fk）
SELECT COUNT(*) FROM information_schema.table_constraints
WHERE table_schema=DATABASE() AND constraint_type='FOREIGN KEY'
  AND constraint_name IN ('inbound_owner_fk','outbound_owner_fk','stock_owner_fk','journal_owner_fk');
-- 联系人生成列/CHECK/UNIQUE（期望非空）
SELECT column_name,generation_expression FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='party_contacts' AND column_name='owner_code';
-- customer_name 已放宽（期望 1 行，is_nullable='YES'）
SELECT is_nullable FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='outbound_orders' AND column_name='customer_name';
```

### 7.2 数量与恒等式

```sql
-- 计数指纹：迁移前后必须逐项相等
SELECT 'inbound_receipts' k,COUNT(*) c FROM inbound_receipts
UNION ALL SELECT 'inbound_lines',COUNT(*) FROM inbound_lines
UNION ALL SELECT 'outbound_orders',COUNT(*) FROM outbound_orders
UNION ALL SELECT 'outbound_lines',COUNT(*) FROM outbound_lines
UNION ALL SELECT 'outbound_shipments',COUNT(*) FROM outbound_shipments
UNION ALL SELECT 'outbound_shipment_lines',COUNT(*) FROM outbound_shipment_lines
UNION ALL SELECT 'stock',COUNT(*) FROM stock
UNION ALL SELECT 'stock_journal',COUNT(*) FROM stock_journal
UNION ALL SELECT 'customers',COUNT(*) FROM master_customers
UNION ALL SELECT 'warehouses',COUNT(*) FROM master_warehouses
UNION ALL SELECT 'vehicles',COUNT(*) FROM master_vehicles
UNION ALL SELECT 'contacts',COUNT(*) FROM party_contacts
UNION ALL SELECT 'contact_defaults',COUNT(*) FROM party_contact_defaults
ORDER BY k;

-- 聚合库存：迁移前后按仓+商品合计必须一致（迁移前另存结果，迁移后含 owner 全为默认货主）
SELECT warehouse_code,product_code,SUM(packages) pk,SUM(weight_tonnes) t
FROM stock GROUP BY warehouse_code,product_code ORDER BY warehouse_code,product_code;

-- 单据/发货合计不变（吨用克/1e6 核对）
SELECT 'inbound' k,SUM(packages) pk,SUM(weight_tonnes) t FROM inbound_lines
UNION ALL SELECT 'outbound_plan',SUM(planned_packages),SUM(planned_weight_tonnes) FROM outbound_lines
UNION ALL SELECT 'shipment',SUM(packages),SUM(weight_grams)/1000000 FROM outbound_shipment_lines;
```

### 7.3 货主与默认货主

```sql
-- 默认货主恰好 1 条（1）
SELECT COUNT(*) FROM master_owners WHERE is_default=1;
-- 非默认货主数 = 迁移前 master_suppliers 行数（迁移后总货主数 = 该数 + 1 条默认货主）
SELECT COUNT(*) FROM master_owners WHERE is_default=0;
-- 默认货主启用且名字非空（1 / 0）
SELECT COUNT(*) FROM master_owners WHERE is_default=1 AND active=1 AND CHAR_LENGTH(TRIM(name))>0;
SELECT COUNT(*) FROM master_owners WHERE is_default=1 AND active=0;   -- 0
-- S 计数器存在且 ≥1（1）
SELECT COUNT(*) FROM master_code_counters WHERE prefix='S' AND `last_value`>=1;
-- 迁移标记回填完整（0）：迁移前先记录 "legacy_code IS NULL AND is_default=0" 的行数（应为 014 后新建的供应商数），
-- 032 后必须为 0；这些行全部得到 legacy_code=code，down 条件 2 才能可靠区分新建货主
SELECT COUNT(*) FROM master_owners WHERE is_default=0 AND legacy_code IS NULL;
-- 标记与编码一致（0）：迁移来源货主的 legacy_code 必须等于自身 code
SELECT COUNT(*) FROM master_owners WHERE is_default=0 AND legacy_code<>code;
```

### 7.4 非空与孤儿

```sql
SELECT
 (SELECT COUNT(*) FROM inbound_receipts WHERE owner_code IS NULL) inbound_null,
 (SELECT COUNT(*) FROM stock WHERE owner_code IS NULL) stock_null,
 (SELECT COUNT(*) FROM stock_journal WHERE owner_code IS NULL) journal_null,
 (SELECT COUNT(*) FROM outbound_orders WHERE owner_code IS NULL) outbound_null,   -- 过渡期 0；P1-3 后仍必须 0
 (SELECT COUNT(*) FROM inbound_receipts r LEFT JOIN master_owners o ON o.code=r.owner_code WHERE o.code IS NULL) inbound_orphan,
 (SELECT COUNT(*) FROM outbound_orders r LEFT JOIN master_owners o ON o.code=r.owner_code WHERE o.code IS NULL) outbound_orphan,
 (SELECT COUNT(*) FROM stock r LEFT JOIN master_owners o ON o.code=r.owner_code WHERE o.code IS NULL) stock_orphan,
 (SELECT COUNT(*) FROM stock_journal r LEFT JOIN master_owners o ON o.code=r.owner_code WHERE o.code IS NULL) journal_orphan;
-- 期望全部 0 列
```

### 7.5 流水与单据一致、历史留证

```sql
-- 流水货主与单据货主不一致（0）
SELECT COUNT(*) FROM stock_journal j JOIN inbound_receipts r ON r.id=j.inbound_receipt_id WHERE j.owner_code<>r.owner_code;
SELECT COUNT(*) FROM stock_journal j JOIN outbound_orders o ON o.id=j.order_id WHERE j.owner_code<>o.owner_code;
-- 存量单据全部挂默认货主（各 0 = 不等于默认货主的行）
SELECT COUNT(*) FROM inbound_receipts WHERE owner_code<>(SELECT code FROM master_owners WHERE is_default=1);
SELECT COUNT(*) FROM outbound_orders WHERE owner_code<>(SELECT code FROM master_owners WHERE is_default=1);
SELECT COUNT(*) FROM stock WHERE owner_code<>(SELECT code FROM master_owners WHERE is_default=1);
-- 入库历史留证完整（0 = 空值）
SELECT COUNT(*) FROM inbound_receipts WHERE legacy_supplier_code IS NULL;
-- 入库快照只改名不改值：迁移前后 supplier_name_snapshot 非空数 = owner_name_snapshot 非空数
SELECT COUNT(*) FROM inbound_receipts WHERE owner_name_snapshot IS NOT NULL;
```

### 7.6 联系人

```sql
-- 类型枚举合法（0）
SELECT COUNT(*) FROM party_contacts WHERE party_type NOT IN ('customer','owner');
-- 归属孤儿（各 0）
SELECT COUNT(*) FROM party_contacts c LEFT JOIN master_customers cu ON cu.code=c.customer_code
 WHERE c.party_type='customer' AND cu.code IS NULL;
SELECT COUNT(*) FROM party_contacts c LEFT JOIN master_owners o ON o.code=c.owner_ref_code
 WHERE c.party_type='owner' AND o.code IS NULL;
-- 生成列与物理列一致（0）
SELECT COUNT(*) FROM party_contacts WHERE owner_code<>COALESCE(customer_code,owner_ref_code);
-- 每货主默认唯一（0 行）
SELECT party_type,party_code,COUNT(*) FROM party_contact_defaults GROUP BY party_type,party_code HAVING COUNT(*)>1;
-- 默认项指向有效联系人（0）
SELECT COUNT(*) FROM party_contact_defaults d
 LEFT JOIN party_contacts c ON c.id=d.contact_id AND c.party_type=d.party_type AND c.owner_code=d.party_code
 WHERE c.id IS NULL;
-- 默认项目标货主存在（0）
SELECT COUNT(*) FROM party_contact_defaults d LEFT JOIN master_owners o ON o.code=d.party_code
 WHERE d.party_type='owner' AND o.code IS NULL;
-- 联系人/默认项计数 = 迁移前（对照 7.2 指纹）
```

### 7.7 回滚演练（down 必须成功）

1. **演练数据来源**：克隆库必须含 014 之后经 API 新建、`legacy_code` 为空的存量供应商至少 1 条（否则验证不到 032 up 步骤 4a 的回填；迁移前记录 `is_default=0 AND legacy_code IS NULL` 行数，032 后应为 0，见 §7.3），并含默认货主、无联系人/默认项；再准备一组"032 后新建货主 + 一张挂该货主的草稿单"用于拒绝用例；
2. 克隆库应用 032 → 跑完 §7.1–§7.9 → 记录指纹；
3. 按 §5.2 `D1–D10` 执行 `migrateDown`，顺序不得调整（**先 D4 恢复 `inbound.supplier_code=legacy_supplier_code`，再 D7 删默认货主，再 D9/D10 改回表名并重建 FK**）；
4. 结构核对回 031：`master_suppliers` 存在、`inbound_receipts.supplier_code` NOT NULL + FK、`party_contacts.supplier_code` + 旧生成列/CHECK/UNIQUE/索引、`stock` 主键 `(warehouse_code,product_code,source_del_flag)`、`outbound_orders` 无货主列且 `customer_name` NOT NULL；
5. 数据与迁移前指纹比对：**除 §5.4 四项已接受差异外逐项一致**（①计数器 +1；②`customer_name` NULL→`''`；③FK/索引物理名；④迁移来源供应商 `legacy_code` NULL→`code`）；校验 SQL：

```sql
-- ④-1 回填规模：N=迁移前记录 "is_default=0 AND legacy_code IS NULL" 的行数（本次被 4a 回填的数量）；
--     M=迁移后 "legacy_code=code" 的行数（全部迁移来源，含 014 已回填者）。报告写 N 与 M，不逐行；N≤M。
SELECT COUNT(*) AS legacy_equal_code FROM master_suppliers WHERE legacy_code=code;
-- ④-2 业务表指纹不变（迁移前后各跑一次，逐项相等；示例为库存与服务单据）
SELECT 'stock' k,COUNT(*) c,COALESCE(SUM(packages),0) pk,COALESCE(SUM(weight_tonnes),0) t FROM stock
UNION ALL SELECT 'inbound',COUNT(*),0,0 FROM inbound_receipts
UNION ALL SELECT 'outbound',COUNT(*),0,0 FROM outbound_orders
UNION ALL SELECT 'journal',COUNT(*),0,0 FROM stock_journal;
-- ④-3 legacy_code 只被步骤 4a 改写：值必须等于 code，不存在其它值
SELECT COUNT(*) FROM master_suppliers WHERE legacy_code IS NOT NULL AND legacy_code<>code;
```
6. 拒绝条件验证（§5.1）：①新建 `legacy_code` 为空的非默认货主（或使用预置的"032 后新建货主"）→ 条件 2 拒绝；②把单据/库存挂非默认货主或 owner 写成 NULL → 条件 3 拒绝；③给默认货主建联系人/默认项 → 条件 5a/5b 拒绝；④清空 `legacy_supplier_code` → 条件 4 拒绝；
7. 演练记录写 `archive/acceptance/P1_1_ACCEPTANCE.md`（实施批产出，本文件不代写），必须含 down 命令、exit code、结构与数据比对结果、步骤 4a 回填前后行数（④）；**down 未成功或差异超出 4 项即 P1-1 不合格，不得合入**。

### 7.8 客户名称为空（R8）

```sql
-- 存量分布（迁移前后分别记录；032 本身不产生新的 NULL，只放宽列）
SELECT
  SUM(customer_name IS NULL) AS name_null,
  SUM(customer_name='') AS name_empty,
  SUM(customer_code IS NOT NULL AND (customer_name IS NULL OR TRIM(customer_name)='')) AS code_without_name
FROM outbound_orders;
-- 期望：迁移前后 name_null/name_empty/code_without_name 三项相等；code_without_name 为异常清单，逐条进迁移报告
-- 新写检查（P1-2 后）：有客户编码必有名称；无客户时必须二者皆空
SELECT COUNT(*) FROM outbound_orders
WHERE (customer_code IS NULL) <> (customer_name IS NULL OR TRIM(customer_name)='');
```

- 032 验收只要求"列已放宽 + 存量三项计数不变 + 异常清单被记录"；"空客户可保存并显示未填写客户"属 P1-2/P1-3 功能验收（§6.3）。

### 7.9 过渡期服务端限制（方案 A，G0）

```sql
-- 历史/信息项：P1-1/P1-2 期间非默认货主库存必须为 0（服务端限制的结果，不是承诺）。
-- P1-3 放开 G0 后允许非默认货主库存，该计数只作迁移前后对照，不再断言为 0
-- （与 scripts/verify-owner-base.ts 的 informational 口径一致）。
SELECT COUNT(*) FROM stock
WHERE owner_code<>(SELECT code FROM master_owners WHERE is_default=1);
```

- 负向接口用例（P1-1 测试笔 / P1-2 API 测试）：`POST /inbound`、`POST /outbound` 传非默认货主 → 422 `OWNER_NOT_SELECTABLE_UNTIL_P1_3`，中文原因「该货主暂不可用于新单，P1-3 起开放」；传默认货主 → 成功。**P1-3 起该守卫已删除**（`OWNER_NOT_SELECTABLE_UNTIL_P1_3` 全仓 0 命中）。
- 候选接口（P1-2）：`/master/owners?status=active` 对"新单可用"只返回默认货主，或用独立 `selectableForNewDocuments=true` 过滤；P1-3 上线 G1 后放开——**P1-3 起该参数只过滤 `active=1`，返回全部启用货主**。
- 时间边界：P1-3 同批先上线 G1、再放开默认货主限制并执行 033；两笔顺序在 P1-3 派发合同中固定，不得先放开后补守卫（已按此执行，见 `archive/acceptance/P1_3_ACCEPTANCE.md`）。
- **库存调整货主口径（P1-3 t5 修复，生效）**：请求 `ownerCode` 优先；未传时只接受该仓该商品唯一库存行货主；多货主 → **422 `STOCK_ADJUST_OWNER_AMBIGUOUS`**；无任何库存行 → **422 `STOCK_ADJUST_OWNER_REQUIRED`**（中文「库存调整必须指定货主」），禁止回退默认货主。

## 8. 禁止项（032 交付红线）

1. 不改任何单号、业务日期、状态、客户、商品、包数、吨数、`source_del_flag`、`source_id`、行号；**只加货主与改名，唯一例外是步骤 4a 写 `legacy_code` 迁移标记**（补空、值为 `code`，只影响内部标记，业务字段仍不动；用户 2026-11-28 选 A，见 §5.4 ④）；
2. 不删除任何历史行；不物理删除供应商→货主数据；不把默认货主当"临时脏数据"清理；
3. 不改 `S` 前缀、不改编码格式、不重编存量编码；`legacy_code` 语义仍是老 ERP 编码 + 迁移来源标记，不得当货主关联列；除 032 步骤 4a 的一次性回填外，任何批次都不得改写 `legacy_code`；
4. 不把 `master_products`/`product_batches`/`stock_buckets`/`outbound_pick_selections`/`pick_tasks`/`custom_field_*`/条码/盘点列塞进 032（§1.2）；
5. 不迁移老 ERP 历史单据、不承接未完成单据；032 的"补默认货主"只作用于本系统存量；
6. 不在 032 里做 Web/小程序/PDA 文案与界面，不删旧接口别名（P1-2 才加 owners、阶段 5 才删别名）；
7. 不改 `frozen` 语义、不动库存写链的事务/流水/审计顺序、不改 100g 精度与既有 CHECK；
8. 不 `DROP` `product_code` 历史别名列、不删 `stock.journal_cell_sequence` 等既有索引（换主键时只换主键）；
9. 不用 `DELIMITER`/存储过程/触发器；不在迁移里读 `.local` 文件或外部参数；
10. 不在已迁移库上"补跑/改脚本重跑"；脚本变更必须整库恢复后重来（checksum 会拒绝）；
11. 不用"全部货主"兜底任何**写路径或单货主读路径**（库存余额、加锁、扣减、盘点快照、证据反查必须唯一货主；只有只读合计可全货主），见 §2.3/§3.6；
12. 不改写 `customer_name` 存量值（含空串）：032 只放宽列，空值显示在 P1-2/P1-3 统一映射「未填写客户」，见 §3.5；
13. 不越批移除 §3.6 的 G1 盘点歧义守卫：P5-2 迁移同批才允许删除，P1-3 上线非默认货主建单前必须先有 G1；
14. 不在 P1-3 的 G1 上线前放开 §3.6 G0 的默认货主限制（P1-1/P1-2 新单只允许默认货主），也不得用前端置灰代替服务端 422 校验；
15. 不允许 API/客户端写入或改写 `master_owners.legacy_code`（032 步骤 4a 的迁移来源标记，P1-2 契约不得暴露该字段），否则 down 条件 2 会误判迁移来源。

## 9. 提交拆分与验收门禁

### 9.1 本文档批（已完成，只改文档）

| 提交 | 内容 |
|---|---|
| `docs(agents,domain): 多货主红线与领域规则` | `AGENTS.md`、`DOMAIN_RULES.md` |
| `docs(master,numbering): 货主/SKU/批次/编码` | `MASTER_DATA_SPEC.md`、`NUMBERING_SPEC.md` |
| `docs(log,readme): 台账与索引术语` | `DECISION_LOG.md`、`README.md` |
| `docs(p1): 迁移 032 与 P1 规格` | `P1_1_OWNER_BASE_SPEC.md`（及界面批 `P1_2_OWNER_FILTER_SPEC.md`） |
| `docs(p1): 032 规格修复（t3 R1/R2/R4/R8/R9）` | `P1_1_OWNER_BASE_SPEC.md`、`MULTI_OWNER_SPEC.md`、`IMPLEMENTATION_PLAN.md`（本修复提交；只补规格与批次表，不动代码） |

验证：`git diff --check`；文档内交叉引用可达；无代码/迁移/页面改动（`git status` 只含 `docs/` 与 `AGENTS.md`）。**纯文档批不要求单测/构建/截图**；若 docs 被构建校验覆盖，按实际校验结果记录。

### 9.2 P1-1 实施批（预计 5 笔，开工时按用户确认再定）

| # | 提交 | 内容 | 依赖 |
|---|---|---|---|
| 1 | `feat(db): 032 owner base migration` | `032_owner_base.up.sql`/`.down.sql`（含 §5.2 D1–D10 的 down）、`migrate.ts` 登记迁移 + `guardOwnerBaseDown`（§5.1 六条） | 本规格 |
| 2 | `feat(api): adapt owner base` | 45 文件（§2.3）：A 类 13 个（032 合入即红的写链/种子/契约改名）必改，B 类 28 个保证「SQL 可执行 + owner 透传」（多货主盘点/过滤最迟 P1-3 G1/P1-4），C 类 4 个登记不改（`stock/window.ts`、`stocktake/window.ts`、`correction-migration.ts`、`baseline.ts`，P1-1 不改、027 基线重建时补 owner）；`db/migrate.ts`；**本笔同时实现 §3.6 G0 服务端限制**（P1-1/P1-2 新入库/出库只接受默认货主，422）；**REST 契约字段名本笔不变**，P1-2 才改契约与文案 | 1 |
| 3 | `test(api,web): adapt owner base` | 单测夹具、种子与 `P1_2_OWNER_FILTER_SPEC.md` §8.1 的 E2E 影响表（16 spec + 2 helper，核心定位 13）适配；**补 §7.9 G0 负向用例**（非默认货主 422、默认货主成功）；不新增测试框架 | 2 |
| 4 | `chore(scripts): 032 rehearsal & verify` | 迁移前后指纹 + §7 验收 SQL（含 §7.8 客户分布、§7.9 非默认库存=0）、克隆库 up/down 演练脚本（§5.2/§5.4） | 1 |
| 5 | `docs(acceptance): P1_1_ACCEPTANCE` | 迁移/回填报告、down 演练记录、**§5.4 四项已接受差异**（计数器 +1、NULL→''、FK/索引名、迁移来源 `legacy_code` NULL→`code` 的行数）、§2.3 45 文件核对表、G0 负向用例结果 | 1–4 |

> 为什么第 2 笔必须在本批：032 改名/改主键后 API 立即引用不存在的表或写入缺 owner 的行，构建、单测与库存写链都会红；把它算进 P1-1 是"可合入最小适配"，P1-2 仍负责契约、别名与文案。

### 9.2.1 后续批（不在 P1-1 内，只登记依赖）

| 批次 | 内容 | 迁移 | 前置 |
|---|---|---|---|
| P1-2 | `/master/owners`、旧别名、契约 8 文件与文案；`customer_name` 空值与 `ownerCode` 契约；**候选接口按 G0 只返回默认货主给新单，直到 P1-3** | 无 | P1-1 应用 |
| P1-3 | Web 货主页签/文案/纸单/导出；**先上线 G1 盘点歧义守卫，再放开 G0 默认货主限制**；**033 收紧 `outbound_orders.owner_code NOT NULL` 并删除默认货主回退** | **033** | P1-2 完成且 G1 已上线 |
| P1-4 | 入库/出库/库存/报表/看板货主过滤默认全部；**不含盘点**（盘点留 P5-2） | 无 | P1-3 |
| P1-5 | 回归与迁移验收：`033` 已应用、owner 空值 0、聚合差 0、联系人约束、E2E | 无 | P1-1..P1-4 |

### 9.3 验收门禁（全过才允许应用开发库）

1. 克隆库（库名匹配 `maozhi_(dev|dev_sample|test_*|restore_*)`，独立临时库优先）up/down 各一次；down 按 §5.2 顺序**成功**并留下记录；**down 后仅允许 §5.4 四项已接受差异**（计数器 +1、`customer_name` NULL→`''`、FK/索引物理名、迁移来源 `legacy_code` NULL→`code`），并被 §7.7 的校验 SQL 与回填行数证明；§5.1 拒绝条件逐条验证（含默认货主联系人 5a/5b、`legacy_code` 空货主条件 2）；
2. §7.1–§7.9 全部 0 或与期望一致；§7.2 指纹逐项相等；§7.8 存量客户三项计数不变；§7.9 非默认货主库存=0；`stock` 逐仓逐品差 0（含零余额/软删行）；
3. `npm run test` 全绿、`npm run build` exit 0；涉及的 API/契约/Web 单测与相关 E2E 通过（文档批不跑，实施批必须跑）；**G0 负向用例（非默认货主 422）必须通过**；
4. 45 文件核对表（§2.3）逐项签字：A 类改完、B 类 SQL 可执行且 owner 已透传、C 类有理由（`stock/window.ts` 与 `stocktake/window.ts` 按仓水位/锁窗口语义不变，`baseline` P1-1 不改、只验证指纹不变，027 基线重建时补 owner）；不得用"全部货主"兜底写路径；
5. 不新增设计 Token、不引入新库/字体、无迁移外代码顺手改；
6. 验收记录区分「代码完成 / 构建通过 / 本地库演练 / 实体设备 / 生产验收」，未做的写未做；
7. 应用开发库前备份 + 指纹；不得写 `maozhi_dev_sample` 以外的库，不得写生产。

### 9.4 开发就绪度（go/no-go）

| 项 | 结论 |
|---|---|
| 业务口径 | **go**：§18 C1/C3/C4/C5/C25–C27 已落到红线与领域规则；Q1–Q22 全关闭 |
| 迁移设计 | **go**：up 顺序、联系人重建、回填、主键、FK、`customer_name` 放宽已写到可执行粒度；5 条口径澄清已登记 |
| 回退（R2） | **go**：§5.2 D1–D10 可执行；先恢复 `inbound.supplier_code` 再删默认货主再重建 FK；§5.1/§5.3 口径一致；§5.4 已列接受差异；§7.7 要求 down 成功 |
| 代码影响面（R1） | **go**：`apps/api/src` 45 文件逐项清单（§2.3：39 直接 SQL + 6 写入口）+ `db/migrate.ts` + 2 个迁移 SQL；A 类 13、B 类 28、C 类 4（`stock/window.ts`、`stocktake/window.ts`、`correction-migration.ts`、`baseline` 只核对）；不再用估算 |
| 契约（R4） | **go**：契约 8 文件逐项改法（§2.4），归 P1-2；不在 P1-1 改契约 |
| Web/E2E（R4） | **go（交接 t5）**：Web 20 / E2E 16 spec + 2 helper（核心定位 13）的清单与断言由 t5 写入 `P1_2_OWNER_FILTER_SPEC.md` §8.1，本文件只保留计数与归属，不重复维护 |
| 过渡守卫（R4） | **go（有条件）**：采用方案 A——P1-1/P1-2 服务端只允许默认货主（422，§3.6 G0/§7.9），P1-3 先上线 G1 再放开并执行 033，P5-2 同批移除 G1；条件写死在 §3.6/§9.2.1/§9.3；`MULTI_OWNER_SPEC` §15.7 同步 |
| 客户为空（R8） | **go**：032 只放宽列 + 存量不改写 + 显示统一「未填写客户」+ §7.8 计数门禁 |
| 033 收紧（R9） | **go**：已写入 §3.3/§9.2.1 与 `MULTI_OWNER_SPEC` §15.1；P1-3 必须在 Web 能选货主后执行 |
| 腈纶/品类通用性 | **go**：032 只加货主与批次/等级路径（P2）这类通用仓储维度，不新增旦数/孔数/光泽/色号/生产线/生产厂等腈纶专有列；专有属性一律走自定义字段（§18 C20/C21），换品类不需改 032 结构 |
| 盘点边界 | **go**：P1-4 不含盘点；032 后、P5-2 前盘点按「该仓该商品唯一 owner」运行，多货主歧义 422（§2.3 #2/#3）；不再标待确认 |
| 不做 | 生产/实体设备验收、老 ERP 迁移、P2+ 结构，均不在 P1-1 承诺 |

## 10. 风险与待确认

| # | 风险/待确认 | 处理 |
|---|---|---|
| 1 | 隐式约束名与 `SHOW CREATE TABLE` 不一致 → DDL 报错 | 实施第一笔在克隆库 `SHOW CREATE TABLE` 落实名，DDL 用实名；不允许猜 |
| 2 | `stock` 换主键期间锁表 | 合成库数据量小；应用开发库前停写（`AGENTS.md` 预览纪律），必要时先备份 |
| 3 | 默认货主计数器回退差异 | 写入回滚演练报告，已接受（§5.5） |
| 4 | 出库历史名称口径 | 采用迁移时默认货主名称快照；若用户改主意，P1-3 前定稿（§6.4） |
| 5 | 盘点多货主歧义（032 后、P5-2 前） | 过渡期以「该仓该商品库存行唯一 owner」运行；歧义返回 422 `STOCKTAKE_OWNER_AMBIGUOUS`；P5-2 改 `stocktakes.owner_code` 后同批移除守卫（§3.6 G1/G5、§9.4） |
| 6 | 货主编码不展示 vs 编码唯一但名称可重复 | 列表需靠状态/联系人等辨识；重名允许，不允许用编码列救场 |
| 7 | `party_contacts` 旧 CHECK 名 `party_contacts_chk_1` 若在目标库不同 | 由 §4.3「实施注意 1」用 `SHOW CREATE TABLE` 落实名；顺序仍"先删索引/CHECK → 再删列" |
| 8 | 过渡期出库单默认货主回退代码 | P1-1/P1-2 同时受 G0 服务端限制（只允许默认货主）；P1-3 先上线 G1 再放开并删除回退，033 收紧；P1-1 验收记录写明这是临时口径（§3.6/§7.9） |
| 9 | 样本/种子数据 | 032 后 `seed*.ts` 必须写 `master_owners`、默认货主与 `stock.owner_code`；不得为新结构造两份主数据 |
| 10 | 旧备份基线（027）与新 `stock` 主键 | 032 后指纹与 032 前基线不同；P1-1 需重建一次基线或在报告中标注旧基线不可比（`features/maintenance/baseline.ts` 为 C 类不改，027 基线重建时补 owner） |
| 11 | 迁移标记被业务改写导致 down 条件 2 误判 | `legacy_code` 只由 032 步骤 4a 回填；P1-2 契约不得暴露/允许写该字段（§8 #15）；演练必须覆盖"014 后新建供应商"与"032 后新建货主"两类数据（§7.7） |

## 11. 修订记录

- 2026-11-27：按 `MULTI_OWNER_SPEC` §14 与 P1-1 批次新建本规格；核对 001–031 实际结构（含 012 生成列/CHECK/FK、016 发货、031 证据列），写入 032 up/down、回填、验收 SQL、禁止项、提交拆分与 go/no-go；登记 5 条口径澄清（货主表主键列名、`stock` 主键含货主、outbound 过渡可空、计数器不回退、出库历史名称）。代码与迁移均未实现。
- 2026-11-27（t4 修复，回应 t3 R1/R2/R4/R8/R9）：§2.3 改为 `apps/api/src` **43 文件全量清单**（39 直接 SQL + 4 写入口，逐项 owner 来源与改法，取消"约 16/20"）；§2.4 登记契约 8 文件逐项改法（Web 20/E2E 13 交 t5 写 P1_2）；§3.5/§6.3/§7.8 补 `customer_name` NULL 迁移与历史口径；§3.6 新增 G0–G5 过渡守卫（非默认货主库存 vs 盘点/报表）；§5 重写为可执行 down（D1–D10：先恢复 `inbound.supplier_code` → 再删默认货主 → 再改表名并重建 FK），统一 §5.1/§5.3 拒绝口径并新增 §5.4 演练与接受差异；§9.2.1 登记 033/P1-3 收紧；§9.3/§9.4/§10 更新门禁、go/no-go 与盘点过渡守卫。仍只改文档，未写代码/迁移。
- 2026-11-27（t7 二次修复，回应 t6 复核）：§5.1 条件 2 改为「`is_default=0 AND legacy_code IS NULL` 才拒绝」以区分迁移来源与新建货主，条件 3 改为 `owner_code IS NULL OR owner_code<>默认货主`，新增 5a/5b 拒绝默认货主联系人/默认项并给中文原因，§5.3 改掉"全部可映射"表述；§3.6 采用**方案 A**：P1-1/P1-2 服务端只允许默认货主（422，新增 §7.9），P1-3 先上线 G1 再放开，§9.4 改为"go（有条件）"；§2.3 补入 `baseline.ts` 并按实际组成改写为 **44 = 38 直接 SQL + 6 写入口**（A13/B29/C2），删除重复的"2 个透传调用点"说明；§2.4 修正 `inbound.ts`（`supplierCode`/`supplierName`）与 `analysis.ts`（`tops.suppliers`，partner 另在报表 normalizer）两行；同步 MULTI_OWNER_SPEC §15.1/§15.7、IMPLEMENTATION_PLAN 与 P1_2 的契约归属/Q12 状态。仍只改文档，未写代码/迁移。
- 2026-11-27（t9 三次修复，回应 t8 复核）：①**迁移标记可判定**——§2.2/§4.1 新增步骤 4a、§4.3 新增 `UPDATE master_owners SET legacy_code=code WHERE is_default=0 AND legacy_code IS NULL`（在插入默认货主前，覆盖 014 后新建、legacy_code 为空的存量供应商），§5.1 条件 2 说明同步、§7.3 增标记回填验收、§7.7 增演练数据来源与拒绝用例；②E2E 口径统一为 **16 spec + 2 helper（核心定位 13 见 P1_2 §8.1）**，§9.2 第 3 笔改引 P1_2 §8.1 影响表；③`baseline.ts` 改为 **C 类**（P1-1 不改、027 基线重建时补 owner），计数同步为 **A13/B28/C3**（§2.3/§9.2/§9.3/§9.4）；④P1_2 Q12 现状列改为「原 §15.1 P1-4 曾含盘点，已在 6a9fc8b 修订为不含盘点」、§2 盘点行改为「已修订（6a9fc8b，无待修项）」。仍只改文档，未写代码/迁移。
- 2026-11-28（t11，用户选 A）：把 032 步骤 4a 的 `legacy_code` NULL→`code` 登记为 **§5.4 第 4 项已接受差异**——只影响内部迁移标记，库存/单据/流水/金额/客户/日期/状态不变；down 的 D1–D10 不回退该列，报告只写回填行数（不逐行）；§7.7 第 5 步改为「除 §5.4 四项外逐项一致」并补校验 SQL（回填行数、业务表指纹、`legacy_code=code` 一致性）；§9.3 门禁、§5.2 执行要点、§3.1/§8 #1/#3 例外说明、§9.2 验收记录清单同步；MULTI_OWNER_SPEC §14/§15、DECISION_LOG、IMPLEMENTATION_PLAN 同步该决定。仍只改文档，未写代码/迁移。
- 2026-11-28（t5，E2E 适配批）：§2.3 补列 `features/stocktake/window.ts`（读 `stock_journal` 水位与盘点锁仓窗口，C 类，核对不改），计数由 44 = 38 直接 SQL + 6 写入口修正为 **45 = 39 + 6**、**A13/B28/C4**，同步 §1.1 第 8 条、§9.2 第 2/5 笔、§9.3 门禁与 §9.4 go 结论；不新增代码改动，仅修正影响面清单（t2 复核发现漏列）。

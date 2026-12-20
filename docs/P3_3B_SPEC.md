# P3-3b0 件重桶底座：A（行商品身份）+ stock_buckets 044（短规格 + 迁移设计）

## R1 生效补充（2026-12-20；F03 关账库存自动重算）

> 本节取代 §4.4 中“单层查询可用合并关账快照/缺依据返回空或 0”的旧口径（旧文保留为历史；`DECISION_LOG` R1-07，用户 U-02）。

- **三来源 × 三层判定**：全部层（`layer=all`）优先使用关账时保存的库存（按仓+货主+商品合并值）；单层（`layer=aggregate|bucket`）在自动模式（`auto`）下**必须按 `stock_journal` 重算**并明确标注（返回 `basis=recalc`，原因标明仅单层按流水重算）；用户显式选择关账记录（`close`）而该记录只有合并值、不支持单层时，返回 422 明确原因并提供切换入口。
- **禁止**：不得把合并数量显示成聚合层或实桶层任一层的库存；不得把缺少分层依据显示为 0 行/零库存；**本次不新增任何分层关账快照表/列**，关账快照仍只保存按仓+货主+商品合并值。
- **一致性**：预览、导出、截止库存查询共用同一数据源与判定；旧库/旧快照兼容按现有 schema 守卫；测试覆盖 auto/close × all/aggregate/bucket × 预览/导出/查询，close+单层 422 零数据返回且给出切换入口。
- **状态**：R1 已实现（`5d08f687` F03）、t16/t19 独立验证通过、t20 评审 pass；未执行完整 L3/合并/推送，边界见 [R1_ACCEPTANCE.md](R1_ACCEPTANCE.md)。

> 批次：P3-3b0（P3-3b 的前置段），起点 `master@c1ad379`（P4-1 合并后收尾），迁移 **044**。
> 本批**只写 `docs/` 与 044 DDL**，不写入库/出库、不建桶、不做按桶扣减、不改 Web/端侧。
> **状态边界（2026-12-03）：P3-3b0 已按用户批准合并 master（merge `f3523b1`，origin 同步），交付「规格 + 044 DDL」；P3-3b1 已注册/应用 044、新增 045、入库建桶并合并 master（merge `ab364b4`）：按件重行确认只写 `stock_buckets` 实桶与桶层流水（聚合 delta 0），无批号/无等级可建桶、同克重合并；新增 `GET /stock/buckets`，`/web/lists/stock` 增 `bucketSubtotal`，截止库存/040 快照/来源库存与旧 `/stock`/备份基线/停用守卫含实桶，含桶盘点与撤销/更正显式拒绝；Web 库存页看桶（聚合/件重桶分层小计 + `?layer=bucket` 只读实桶列表，不新增路由/侧栏、不提供出库扣桶）。**P3-3b2 已拆为 P3-3b2a（出库扣桶，迁移 046；短规格 `P3_3B2A_SPEC.md`）、P3-3b2b-1（桶级盘点/桶级调整，迁移 047；短规格 `P3_3B2B1_SPEC.md`）与 P3-3b2b 其余（报表/工作台并入桶、切换工具、`StockBalance`/全部层视图）。P3-3b2a 已完成并已按用户批准合并 master `b167f12`（origin 同步；代码/L3 `ac1a242`；046 已应用预览；F1–F6、O1/O2 已修，t7 pass；验收 `archive/acceptance/P3_3B2A_ACCEPTANCE.md`）。P3-3b2b-1 已完成并已按用户批准合并 master `1f9e578`（parents `6c16f8e` + `af93034`；代码/L3 `36e6c28`；验收 `archive/acceptance/P3_3B2B1_ACCEPTANCE.md`）：按完整桶键逐桶盘件数、只改桶层不转聚合、桶级手工调整件数与货主定位；**报表/工作台并入、全层视图、切换工具、入库件重撤销/更正当批不做**。**P3-3b2b-2 已完成并已按用户批准合并 master `510a358`（parents `ad9702a` + `76dfb6d`，origin 同步；分支 `codex/p3-3b2b2-reports-layers`，起点 `master@ad9702a`，短规格 `P3_3B2B2_SPEC.md` + 验收 `./archive/acceptance/P3_3B2B2_ACCEPTANCE.md`，无迁移；代码/L3 `ab12de1`，L3 单测 883/883、E2E 主 419/419 + 目录 20/20）：报表/工作台/看板并入实桶、全部层合并视图与只读 `StockBalance`；切换工具仍归 b2b-3、入库件重撤销/更正归 b2c**。本批不得写成「件重库存全部可用」**；`StockBalance` 写服务/切换期可用量仍归后续批次。**P3-3b2b-3 已完成并已按用户批准合并 master `b0bd793`（parents `4719a19e` + `b7216d5`，origin 同步；合并后收尾 `codex/p3-3b2b3-closeout` 仅 docs/.dsh）：分支 `codex/p3-3b2b3-bucket-switch`（起点 `master@4719a19e`），短规格 `P3_3B2B3_SPEC.md` + 验收 `archive/acceptance/P3_3B2B3_ACCEPTANCE.md`，无迁移（048 仍 P2-6），代码/L3 `ea2822c1`（单测 892/892、E2E 主 423/423 + 目录 20/20），只做 §5.4 切换运行/影子/提升/abort/接管与写入守卫/Web 运维入口；不动日常入出库、盘点、报表口径。**P3-3b2c 已完成并已按用户批准以 FL-11 例外合并 master（2026-12-04；merge `7bba0e1b`，parents `29e1346c` + `34821131`，origin/master 同步）：分支 `codex/p3-3b2c-inbound-bucket-reversal`（起点 `master@29e1346c`），短规格 `P3_3B2C_SPEC.md` + 验收 `archive/acceptance/P3_3B2C_ACCEPTANCE.md`；代码/L3 `3ffa048c`；无迁移（048 仍 P2-6）。只做已确认入库件重单的撤销/更正（撤销按完整原桶键回补、更正按原桶键改件数、聚合零变化、审计/证据/幂等/状态），移除入库桶 409 延期；不做出库/盘点/切换/端侧、不改 044–047。t4 独立评审 pass；t5 L3 代码 `3ffa048c`：完整单测 901/901、E2E 主 425/426（唯一失败为既有 FL-11 `reports-charts:56` turnover，隔离 repeat5 10/10 未复现、保持 OPEN）+ 目录 20/20，**L3 主套件非全绿、不宣称通过**；用户批准以 FL-11 例外合并（例外 ≠ FL-11 关闭）。合并后收尾 `codex/p3-3b2c-closeout` 仅 docs/.dsh。**
> 业务总纲仍以 `MULTI_OWNER_SPEC` §5.1–§5.8/§14、`DOMAIN_RULES` §1/§3、`DECISION_LOG`「P3-3a」与「P3-3b0」为准；冲突处按本文件（044 尚未启用，P3-3b1 落地时以本文件为口径）。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 范围 | ① 写本规格：A（行 `product_id`/`owner_code` + 回填 + `product_batches UNIQUE(id,product_id)` + 复合外键 + 行商品与单头货主一致 + 有批次行 `product_id` 非空）、桶键与 NULL 唯一性、双层不重复、旧聚合切换（保留/重建/实盘/影子）、期初与历史 JSON 不可唯一还原、up/down/回填/守卫；② 写 `044_bucket_base.{up,down}.sql`：行身份与复合外键、`stock_buckets` 基础表与约束。 |
| 涉及文件 | `docs/P3_3B_SPEC.md`（本文件）、`docs/DECISION_LOG.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/MULTI_OWNER_SPEC.md` §5.4/§14.1/§15.3、`apps/api/migrations/044_bucket_base.{up,down}.sql`。 |
| 必须守住的不变量 | ① 一行一层：`package_tonne` 行只进聚合层，`piece_weight` 行只进桶层，禁止同一行同时写两层；② 可发量/合计 = 聚合层 + 实桶（`is_shadow=0`），影子桶不计；③ 桶键件重是**完全相等的具体单件重量**，不按区间/档位；④ 无批号=无等级，不存在「无批次的等级桶」；⑤ 044 不改 `stock`/`stock_journal` 数据，库存指纹零变化；⑥ A 的历史例外只允许历史软删来源快照，不用默认货主或猜测商品掩盖异常；⑦ 本批不注册迁移、不应用预览/样本库。 |
| 明确不做 | 入库确认建桶、出库确认扣桶、按桶可用量与库存页两层（P3-3b1/P3-3b2）、`stock_journal` 层列、`StockBalance` 服务（P3-2）、`stock`→`stock_aggregate` 与读模型（P3-1）、Web/端侧、P2-6 导入、历史单据迁移、批次/等级主数据扩展。 |
| 验证 | 044 在 **预览克隆副本** 上按 `migrate.ts` 同款语句切分执行 up/down/再 up；六类 up 守卫与 down 桶数据守卫；库存/流水指纹不变；down 后 `SHOW CREATE TABLE` 与 up 前完全一致；桶键 NULL 唯一性、件重 100g、等级依附批次、影子/实桶共存、批次跨商品拒绝；043 迁移测试回归 1/1。 |

## 2. A：行商品身份与复合外键

### 2.1 列与回填（044）

| 表 | 列 | 类型 | 空值 | 说明 |
|---|---|---|---|---|
| `inbound_lines` | `owner_code` | `VARCHAR(80)` | NULL（仅历史例外） | 回填 = `inbound_receipts.owner_code`；新写入必填（CHECK 见 §2.3） |
| `inbound_lines` | `product_id` | `CHAR(36)` | NULL（仅历史例外） | 回填 = `master_products.id WHERE code=product_code`（`code` 是主键，无歧义） |
| `outbound_lines` | `owner_code` | `VARCHAR(80)` | NULL（仅历史例外） | 回填 = `outbound_orders.owner_code` |
| `outbound_lines` | `product_id` | `CHAR(36)` | NULL（仅历史例外） | 同上 |

- 回填顺序：先 `UPDATE ... JOIN` 单头补 `owner_code`，再 `UPDATE ... JOIN master_products` 补 `product_id`；两表各自独立。**不按名称/规格模糊匹配商品，不按默认货主补货主**。
- `product_code` 保留为历史别名/排障列，行商品身份以 `product_id` 为准；`stock` 仍按 `product_code` 聚合（P3-1 才改键），二者通过 `master_products.code ↔ id` 一对一映射。

### 2.2 父表复合唯一键

| 表 | 唯一键 | 用途 |
|---|---|---|
| `product_batches` | `UNIQUE(id, product_id)` | 行/桶的 `(batch_id, product_id)` 复合外键父索引；保证「批次属于该商品」 |
| `inbound_receipts` | `UNIQUE(id, owner_code)` | 入库行 `(receipt_id, owner_code)` 复合外键父索引 |
| `outbound_orders` | `UNIQUE(id, owner_code)` | 出库行 `(order_id, owner_code)` 复合外键父索引 |

`id` 单列主键不能作为复合外键的父索引，必须补上面三组（与主键并存，冗余但必要）。

### 2.3 行复合外键与 CHECK

| 约束 | 定义 | 保证 |
|---|---|---|
| `inbound_line_doc_owner_fk` / `outbound_line_doc_owner_fk` | `(receipt_id/order_id, owner_code)` → 单头 `(id, owner_code)` `ON DELETE RESTRICT` | **行货主 = 单头货主**（单头 id 唯一，不存在同 id 多货主） |
| `inbound_line_product_owner_fk` / `outbound_line_product_owner_fk` | `(owner_code, product_id)` → `master_products(owner_code, id)` `ON DELETE RESTRICT` | **行商品属于该货主**（即单头货主） |
| `inbound_line_batch_product_fk` / `outbound_line_batch_product_fk` | `(batch_id, product_id)` → `product_batches(id, product_id)` `ON DELETE RESTRICT` | **批次属于该行商品**；结合 035 的批次 `(owner_code, product_id)` → 商品复合外键，**批次货主 = 行货主** |
| `inbound_line_owner_identity_chk` / `outbound_line_owner_identity_chk` | `owner_code IS NOT NULL OR (source_id IS NOT NULL AND source_del_flag=1)` | 正常行（`source_id` 为空）必须有货主；只有历史软删来源快照可空 |
| `inbound_line_batch_product_chk` / `outbound_line_batch_product_chk` | `batch_id IS NULL OR product_id IS NOT NULL` | **有批次行 `product_id` 非空** |
| `inbound_line_product_identity_chk` / `outbound_line_product_identity_chk` | `product_id IS NOT NULL OR (source_id IS NOT NULL AND source_del_flag=1)` | 正常行必须有商品身份；只有历史软删来源快照可空 |

- 042 的 `inbound_line_batch_fk`/`outbound_line_batch_fk`（`batch_id` 单列 → `product_batches(id)`）**保留不删**：它保证「批次存在」，044 的复合外键保证「批次归属」。down 只拆 044 新增部分，回到 042 结构。
- 服务端仍保留 042 的 422 校验（`LINE_BATCH_OWNER_MISMATCH`/`LINE_BATCH_PRODUCT_MISMATCH`/`LINE_PRODUCT_NOT_UNIQUE` 等）用于**可读错误**；044 是数据库兜底，不替代服务端中文报错。顺序：服务端校验 → 写行（同事务）→ 库层 FK/CHECK 再兜底。

### 2.4 为什么行上要 `owner_code`

只在行上放 `product_id` 无法表达「行商品与单头货主一致」：复合外键必须落在同一张表的列上，而单头货主在另一张表。加了 `owner_code` 后可用两条复合外键分别锁「行货主=单头货主」与「行商品属于该货主」。`owner_code` 是**派生冗余列**（由单头货主回填，不允许独立修改），单头货主本身自 P3-3a 起不可改（`OWNER_NOT_EDITABLE`），不存在更新漂移。

### 2.5 历史例外（不猜、不清 NULL）

044 允许 `product_id`/`owner_code` 为空**仅限历史来源软删快照**（`source_id IS NOT NULL AND source_del_flag=1`）：`product_id` 空 = 商品编码无法解析；`owner_code` 空 = 单头已不存在（孤儿）。异常必须能被列出、被解释，不能用「清 NULL」或「补默认货主」掩盖。

预览克隆 `maozhi_preview_ee33f6c8441a55c0` 实测（2026-12-02，共 190 入库行 / 551 出库行）：

| 例外 | 行数 | 明细 |
|---|---|---|
| `product_id` 为空 | 入库 4 + 出库 1 | 历史 ERP 快照行引用 `product_code='P001'`，该商品不在 `master_products`；5 行全部 `source_del_flag=1` |
| `owner_code` 为空 | 出库 1 | `erp-outbound-line-443` 的单头 `erp-orphan-order-…` 已不存在（孤儿历史快照），无「单头货主」可比 |

定位 SQL（P3-3b1 应用 044 前必须先跑，结果只能解释不能猜）：

```sql
SELECT 'inbound' src, l.id, l.product_code, l.receipt_id doc_id, l.source_del_flag
FROM inbound_lines l LEFT JOIN master_products p ON p.code=l.product_code
WHERE p.code IS NULL
UNION ALL
SELECT 'outbound', l.id, l.product_code, l.order_id, l.source_del_flag
FROM outbound_lines l LEFT JOIN master_products p ON p.code=l.product_code
WHERE p.code IS NULL;

SELECT l.id, l.order_id, l.source_id, l.source_del_flag
FROM outbound_lines l LEFT JOIN outbound_orders o ON o.id=l.order_id
WHERE o.id IS NULL;
```

- 非历史软删来源快照出现空商品/空货主/孤儿单头 → 044 up 守卫直接失败（见 §7.2），先修数据再迁移。
- 这 5+1 行不参与任何库存、批次或桶计算；它们只是被软删的历史快照，保留原值。

### 2.6 与 042「按 B 收口」的关系

042 按 B 收口：行上只有 `product_code`，库层只保证批次存在，货主+商品一致性由服务端校验 + 验收 SQL 计数 0。044 是 P3-3a 明确的 **A（P3-3b 前置）**：把 `product_id`/`owner_code` 落行并用复合外键硬化。042 的字段语义（批次可空、等级依附批次、`measure_mode`、具体件重 100g）**不回改**。A 的完成时点 = **P3-3b 第一次使用件重库存之前**，即 P3-3b1 注册/应用 044 的同一批。

## 3. `stock_buckets` 桶键与 NULL 唯一性

### 3.1 业务键

**仓库 + 货主 + 商品 UUID + 可选批次 + 可选等级 + 具体件重（整数克）**。

| 列 | 类型 | 说明 |
|---|---|---|
| `warehouse_code` | `VARCHAR(80) NOT NULL` | FK → `master_warehouses(code)` |
| `owner_code` | `VARCHAR(80) NOT NULL` | FK → `master_owners(code)` |
| `product_id` | `CHAR(36) NOT NULL` | FK `(owner_code, product_id)` → `master_products(owner_code,id)` |
| `batch_id` | `CHAR(36) NULL` | 空 = 未分批（无批号件重桶）；FK `(batch_id, product_id)` → `product_batches(id, product_id)` |
| `grade` | `VARCHAR(32) NULL` | 空 = 未分级；**不允许空串**；`batch_id` 为空时必须为空 |
| `batch_key` | `CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED` | NULL 归一键（见 §3.2） |
| `grade_key` | `VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED` | NULL 归一键 |
| `piece_weight_grams` | `INT NOT NULL` | 具体单件重量（克），`>0` 且 100 的整数倍；**不是区间/档位** |
| `pieces` | `INT NOT NULL DEFAULT 0` | 件数（1 件 = 1 包），`>=0` |
| `is_shadow` | `TINYINT(1) NOT NULL DEFAULT 0` | 0=实桶，1=切换影子候选（见 §3.4）；不参与库存口径 |
| `last_location_code` / `last_stack_code` / `last_inbound_at` | 可空 | 只记最近一次入库位置/时间，仅展示、不进键、不校验 |
| `created_at` / `updated_at` | `DATETIME(3) NOT NULL` | 写入方提供 |

主键：`(warehouse_code, owner_code, product_id, batch_key, grade_key, piece_weight_grams, is_shadow)`。
辅助索引：`(owner_code,product_id)`（商品/货主查询 + FK）、`(batch_id,product_id)`（FK）、`(owner_code,product_id,batch_key,grade_key)`（按批次/等级筛选）、`(owner_code,product_id,piece_weight_grams)`（按件重筛选）。

### 3.2 为什么用生成列而不是「唯一索引 + NULL」

MySQL 的唯一索引把 NULL 当作互不相等：若直接把可空 `batch_id`/`grade` 放进唯一键，同一「无批次、未分级、305.5kg」可以插入任意多行，桶键不唯一、余额会翻倍。`batch_key`/`grade_key` 用 `IFNULL(...,'')` 把 NULL 折叠成非空哨兵再进主键，于是：

- `batch_id IS NULL` ⇔ `batch_key=''`：无批次桶只有一个身份；
- `grade IS NULL` ⇔ `grade_key=''`：未分级桶只有一个身份；
- `grade` 禁止空串（CHECK），因此 `''` 只可能来自 NULL，不会与真实等级混淆；
- 无批次时 `grade` 必须为空（CHECK），**不存在「无批次的等级桶」**。

`batch_key`/`grade_key` 由数据库生成，任何写入路径都不能伪造；插入/更新只写 `batch_id`/`grade`。

### 3.3 约束清单

| 约束 | 定义 |
|---|---|
| `bucket_warehouse_fk` / `bucket_owner_fk` | 仓库、货主必须存在 |
| `bucket_product_owner_fk` | `(owner_code, product_id)` → 商品；桶商品属于桶货主 |
| `bucket_batch_product_fk` | `(batch_id, product_id)` → 批次；批次属于桶商品（进而货主一致） |
| `bucket_grade_batch_chk` | `batch_id IS NOT NULL OR grade IS NULL` |
| `bucket_grade_not_blank_chk` | `grade IS NULL OR CHAR_LENGTH(grade)>0` |
| `bucket_weight_chk` | `piece_weight_grams>0 AND MOD(piece_weight_grams,100)=0`（100g 精度） |
| `bucket_pieces_chk` | `pieces>=0` |
| `bucket_shadow_chk` | `is_shadow IN (0,1)` |

### 3.4 影子桶（`is_shadow`）

- 业务键仍是 §3.1 的 6 列；`is_shadow` 只是「实桶 / 影子候选」的生命周期维度，避免影子候选与实桶互撞。
- 同一业务键最多 1 条实桶（`is_shadow=0`）+ 1 条影子桶（`is_shadow=1`）。
- 影子行必须归属一个切换运行：045 给 `stock_buckets` 加 `switch_run_id`（可空），`is_shadow=1` 时必须有 run，实桶必须为 NULL（见 §5.4）；044 不建该列。
- **所有可发量、合计、扣减、报表只读 `is_shadow=0`**；影子桶只在切换准备与对账中出现（§5.4）。
- 正常入库确认只写 `is_shadow=0`；影子写入只能来自切换工具，且必须有审计。

### 3.5 显示口径

- 桶显示「件数 × 具体单件重量（kg，1 位小数）= 折吨（4 位小数）」；吨数用 `gramsToDecimal` 换算，不落库、不进键。
- 批号显示取批次主数据当前 `batch_no`；批次改批号不拆分/合并桶，也不回写历史单据快照（042 行快照不变）。
- 不展示内部 UUID/编码（沿用全站文案约束）。

## 4. 双层库存只算一次

### 4.1 一行一层

| 行 `measure_mode` | 确认入库 | 确认出库 |
|---|---|---|
| `package_tonne` | 只写聚合层 `stock`（包数/吨数） | 只扣聚合层 |
| `piece_weight` | 只写桶层 `stock_buckets`（按 §3.1 键归组件数） | 只扣桶层（按选定的具体桶） |

- 同一行**禁止同时写两层**；同一商品两种库存都有时，出库拆成两行分别计划/实发（`MULTI_OWNER_SPEC` §5.2）。
- 入库确认时行的 `measure_mode` 决定层；确认后模式锁定。出库在生成首个选择/发货记录后模式锁定。
- 桶层入库按 `piece_weights_json` 的**逐个具体克重**分组：同一重量合并件数，不同重量分桶；**不按范围切桶、不用平均件重**。

### 4.2 合计与可发量

- 可发量/合计 = 聚合层（`stock.packages`/`weight_tonnes`） + Σ 实桶（`pieces`/`pieces×piece_weight_grams`），**影子桶不计**。
- 总包数口径 = 聚合层包数 + 桶层件数（1 件 = 1 包），但页面必须分层展示、标注层，不能混成一列。
- 汇总由统一 `StockBalance` 读模型提供（**P3-3b2b-2 落地只读实现**，`P3_3B2B2_SPEC` §3），页面不得直接拼两层 SQL；本批不做写服务。
- 空桶（`pieces=0`）保留行用于显示最近位置/历史，不计入可发量。

### 4.3 流水契约（层、delta、切换）

`stock_journal` 的层列**不在 044**，由 P3-3b1 的 045 迁移补齐（044 与 045 都未在本批实现/注册）。契约如下，b1/b2 不得自行改口径：

| 列（045） | 聚合行 | 桶行 |
|---|---|---|
| `inventory_layer VARCHAR(16) NOT NULL DEFAULT 'aggregate'` | `aggregate` | `bucket` |
| `product_id CHAR(36) NULL` | `NULL` | 桶商品 UUID（非空）；FK `(owner_code, product_id) → master_products(owner_code,id)` |
| `batch_id CHAR(36) NULL` | `NULL` | 桶批次；无批次桶为 `NULL`；FK `(batch_id, product_id) → product_batches(id,product_id)`（依赖 044 的 `UNIQUE(id,product_id)`） |
| `grade VARCHAR(32) NULL` | `NULL` | 桶等级；未分级 `NULL`；禁止空串；`batch_id` 为空时必须为 `NULL`（无批号=无等级） |
| `pieces_delta INT NULL` | `NULL` | 件数增减（1 件 = 1 包，可为负） |
| `piece_weight_grams INT NULL` | `NULL` | 该桶的具体单件重量（整数克，100 的整数倍） |
| `pieces_before` / `pieces_after INT NULL` | `NULL` | 该桶前后件数（`pieces_after - pieces_before = pieces_delta`） |
| `packages_delta` / `tonnes_delta` | 聚合层包/吨增减（现状不变） | **必须为 0** |
| `packages_before/after`、`tonnes_before/after` | 聚合层前后值（现状不变） | **必须为 0**（桶前后值看 `pieces_*`） |

- **列顺序与依赖（045）**：`ALTER TABLE stock_journal ADD COLUMN product_id CHAR(36) NULL AFTER product_code, ADD COLUMN batch_id CHAR(36) NULL AFTER product_id, ADD COLUMN grade VARCHAR(32) NULL AFTER batch_id, ADD COLUMN inventory_layer VARCHAR(16) NOT NULL DEFAULT 'aggregate' AFTER grade, ...`。`product_id` 由 045 一并加，**不等 P3-1**（P3-1 只把 `stock` 改名/加 `product_id` 键，不改 journal 契约）；但 `batch_id` 的复合 FK 依赖 044 的 `product_batches UNIQUE(id,product_id)`，因此顺序固定 **044 → 045**，P3-1 可在 044/045 前后，均不得回改 045 的桶键列。
- **为什么桶行聚合 delta 写 0**：现有所有按 `packages_delta/tonnes_delta` 求和的消费者（as-of、040 快照、报表）会自动等于**聚合层**，不会把桶件数误加进聚合包数，也不会因新列而重复计数；代价是它们**只反映聚合层**；任何“总库存”口径必须按 §4.4 处理（已适配读路径 = 聚合+实桶，或可见标注“仅聚合层”并登记延期），未适配前不得宣称总量。
- 045 增加 CHECK `journal_layer_values`：`aggregate` 行 `pieces_*`、`product_id`、`batch_id`、`grade` 全 NULL；`bucket` 行 `product_id` 非空、`pieces_delta`/`piece_weight_grams`/`pieces_before`/`pieces_after` 非空、前后差 = delta、前后 ≥0、克重 >0 且 `MOD(...,100)=0`、`batch_id IS NOT NULL OR grade IS NULL`、`grade IS NULL OR CHAR_LENGTH(grade)>0`、聚合列（含 before/after）全 0。既有 `journal_posting_values` 对桶行按 0=0 成立。
- `product_code` 仍是 `NOT NULL` 历史别名：**桶行也必须写 `product_code`**（取商品当前 `code`），否则既有 join/展示会断；`product_id` 是桶身份，二者由 `master_products.code ↔ id` 一一对应。
- 历史回填：全部 `inventory_layer='aggregate'`、`pieces_*`/`product_id`/`batch_id`/`grade` 为 NULL；**不把任何历史流水改写成桶**。
- 索引（045）：`journal_product_owner(owner_code,product_id)` 与 `journal_batch_product(batch_id,product_id)` 供两条 FK；`journal_balance_layer(warehouse_code,owner_code,product_id,inventory_layer,id)` 供逐层余额；`journal_bucket_key(inventory_layer,warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,id)` 供按桶键对账/反向；`journal_effective_layer(inventory_layer,effective_date,warehouse_code,owner_code,product_code)` 供 as-of/关账按层汇总。既有 `journal_cell_sequence` 保留。
- 合计：总包数 = `Σ aggregate.packages_delta + Σ bucket.pieces_delta`；总吨数 = `Σ aggregate.tonnes_delta + Σ bucket(pieces_delta × piece_weight_grams)/1e6`（100g 精度，用整数克换算）。**影子桶不写流水**，因此天然不计入。
- 更正/撤销/盘点/调整：聚合层改包/吨，桶层改件数；桶层反向必须回原桶键（`product_id + batch_id + grade + piece_weight_grams`），即用原桶的完整键写反向 `pieces_delta`，**不允许层间互转**（切换/实盘见 §5）。
- 切换不是第三层：`inventory_layer` 只有 `aggregate`/`bucket`；切换用**成对流水**表示（§5.4），识别靠 `inventory_operations.operation_type='stock.bucket_switch'`，不新增层枚举值。

### 4.4 受影响读路径与归属（F2）

**硬门禁**：P3-3b1 在第一次写桶库存前，必须完成下表中“b1”归属的读路径适配（至少统一一个读取助手或分层小计）；未能并入桶的报表/工作台必须显示可见“仅聚合层”提示并在 DECISION_LOG 登记延期（P3B1-1），**不得宣称总库存**；盘点在 b2 前必须对含实桶的 cell 直接拒绝（不得只按聚合层盘点后回写）。**P3-3b2b-1 起上述盘点临时守卫由分层盘点取代**：聚合层盘点只写聚合、桶层盘点只写桶件数，各单显式标注层且不互相覆盖（见 `P3_3B2B1_SPEC`）。

| 读路径 | 现状 | 目标口径 | 归属 |
|---|---|---|---|
| 039 截止库存 `stock/as-of.ts` | 按 `effective_date` 汇总 `stock_journal` 聚合 delta | 总量 = 聚合 + 实桶（按有效业务日；桶流水同日期）；本批改由 `StockBalance.journalLayerSums/cellBalances` 统一换算，结果不变 | **b1**（已完成，本批统一片段） |
| 040 关账快照 `accounting-periods/snapshot.ts` | 汇总 journal 聚合 delta 写快照行 | 快照总量 = 聚合 + 实桶；重开/重述仍以总量对账；本批统一到 `StockBalance` 片段，结果不变 | **b1**（已完成，本批统一片段） |
| 报表 `reports/sql.ts`（`balanceFrom`）、`reports/anchors.ts`、`reports/analysis-ledger.ts`、`reports/projection.ts`、`reports/diagnostics.ts` | journal 聚合余额/周转/锚点 | **本批并入实桶**：桶流水归一为层内等价包/克并逐层重放；余额/收发/周转/库龄/明细/重述/导出 = 聚合 + 实桶（影子不计），按层核对后合计；明细增「库存层」列；删除「仅聚合层」提示；分层周转/分层列归 P3-2/P5-1 | **P3-3b2b-2**（`P3_3B2B2_SPEC` §4）/ **P3-2**（分层视图） |
| 流水/动态 `stock/journal.ts`、`stock/movement-row.ts`、`analysis/movement-query.ts`、`workbench/*` | 只读聚合 delta | movements/peek/最近变动 API 与 Web 显示 `inventoryLayer`/`piecesDelta`/`pieceWeightGrams`（b1 已完成）；**工作台今日/出库、环比与 14 日趋势本批并入实桶**并删除「仅聚合层」提示；看板/分析共用投影与派生引擎，同批归一 | **b1**（流水层字段/最近变动）/ **P3-3b2b-2**（工作台 + 看板同口径） |
| 库存列表/汇总 `web-lists/stock.ts` | 只读 `stock` 表 + 桶小计 | **本批新增「全部层」合并视图**：行集 = live 聚合行 ∪ 实桶仓品（含桶-only），`packages/weightGrams/onHand/待发/可发` = 两层合计，`layers.*` 保留分层值；库龄逐层 FIFO 后合计；保留聚合层/件重桶层视图；导出按同一合并关系；分层筛选项归 P3-2 | **P3-3b2b-2**（`P3_3B2B2_SPEC` §6）/ **P3-2**（分层筛选/列） |
| Web `/stock/by-source` 合计与小计（`stock/source-repository.ts` 的 `sourceStockRows`/`sourceStockSubtotal`、`stock/source-service.ts`、路由） | 只读 `stock` 表（`source_del_flag=0`，按商品 `source_kind` 过滤）；小计只含聚合行 | 合计/小计 = 该来源聚合行 + 该来源商品的**实桶**（桶按 `product_id → master_products.source_kind` 归来源；影子不计）；若产品来源无法归类，实桶进 `unclassified` 提示；API 必须返回分层字段与来源小计，未含实桶时不得显示为总量 | **b1** |
| 来源流水 `stock/source-repository.ts` 的 `sourceJournalRows`、`stock/journal-row.ts` | 只取 journal 聚合 delta 并格式化为包/吨 | 返回桶行的 `inventoryLayer/piecesDelta/pieceWeightGrams/piecesBefore/After`；聚合行桶键为 NULL、桶行聚合 delta=0；来源过滤按 `product_code`/`product_id` 命中桶行 | **b1**（API）/ **b2**（Web 展示） |
| 旧确认实发 `outbound/original-actual.ts`（`legacyConfirmationFrom`/`originalActualSql`） | 从 `stock_journal` 取 pre-016 `outbound.confirm` 且无 shipment 的 `-packages_delta`/`-tonnes_delta` 求和 | **层中立、不受影响**：该分支只覆盖 016 前的聚合确认；桶行来自 b2 的现代确认且必有 shipment，且桶行聚合 delta=0，双重排除；b1 用 fixture 验证旧实发数值不变 | **b1**（验证，不改口径） |
| 日期更正/归属日 `inventory/effective-date.ts`（`originalJournalDates`/`documentJournalDates`/`correctionLineEffectiveDates`） | 按 operation/document/`source_line_id` 读 journal 的 `effective_date`，不区分层 | **层中立**：算法不按层过滤；b1 写桶行时必须带同样的 `order_id`/`inbound_receipt_id`/`correction_id`/`source_line_id` 与 `effective_date`，日期更正会自然同时移动桶流水；若桶行缺这些引用才会漏移，属 b1 写入缺陷。无需加层过滤，也禁止只移动聚合行 | **b1**（入库桶写引用）/ **b2**（出库桶写引用） |
| 出库可用量 `outbound/read-models.ts` | 只读 `stock` 表 | 按桶选具体桶、按层扣减 | **b2**（b2 前不得承诺件重可发量） |
| 主数据停用守卫 `master-data/references.ts` | 只查 `stock` 非零 | 货主/仓库停用必须同时拒绝非零实桶 | **b1** |
| 备份基线 `maintenance/baseline.ts` | `stock` 行指纹 | 基线指纹增加 `stock_buckets`（实桶行数/件数/克重和） | **b1** |
| 负库存告警 `notifications/source-alerts.ts` | `stock` 负数 | 桶件数 CHECK ≥0，桶不会负；聚合负库存口径不变，补验证即可 | **b1**（验证） |
| 盘点 `stocktake/*`、`inventory/stocktake-posting.ts`、`discovery-posting.ts` | 只读/只写聚合 `stock` | P3-3b1 的临时守卫（含实桶即 422 `STOCKTAKE_BUCKET_LAYER_UNSUPPORTED`）由 **P3-3b2b-1 分层盘点**取代：盘点头 `inventory_layer` 显式分层，聚合层盘点只写聚合、桶层盘点只写桶件数（不转聚合、不置 0 聚合）；桶层不做盲盘/发现行/导出（见 `P3_3B2B1_SPEC`） | **P3-3b2b-1** |
| 库存写入 `inventory/posting.ts` | 聚合写 | 按行模式写一层；桶行 `pieces_before/after`；聚合行不变 | **b1**（入库桶）/ **b2**（出库桶） |
| 单据证据 `document-lifecycle/proof.ts`、`inbound-proof.ts`、`corrections/*` | `stock` 当前值 vs journal | 按层/桶键比较；切换/更正不串层 | **b1**（出库由 b2a 补齐）/ **b2c**（入库桶反向与更正） |
| 商品资格 `db/product-eligibility.ts` | 查 `stock` 是否存在 | 同时检查 `stock_buckets` | **b1** |
| 货主候选 `master-data/owners.ts` | 从 `stock` 取货主 | **聚合调整仍只写聚合层**：b1 不把桶货主并入候选（避免桶-only cell 误写聚合库存）；桶级调整由 `P3-3b2b-1` 的 `POST /stock/bucket-adjustments` 显式传 `ownerCode`（不推断候选，P3B1-3 的桶层口径） | **P3-3b2b-1**（桶层）/ 聚合层保持 |
| 备份/报表水位 `reports/snapshot.ts`、`workbench/read.ts` 的 `MAX(stock_journal.id)` | 全表 max id | 切换/桶流水会使水位前进，语义不变；不得用层过滤掉证据 | **b1**（验证） |

**验收（b1/b2 必须带）**：同一 fixture 下，聚合 cell = A（包/吨）、实桶 = B（件/克），则**已适配的总量读路径**（as-of、040 快照、库存列表分层小计、`/stock/by-source` 小计、旧 `/stock` 合计、备份基线等）= A+B；分层视图 = A / B 各自；影子桶不计；桶行聚合 delta=0，故适配前后的聚合层结果不变（无重复计数）；040 关账快照/重述总量不变；含桶 cell 的盘点在 b2 前被拒绝；`maintenance/baseline` 指纹包含桶行；**P3-3b1 的「报表/工作台仅聚合层」提示由 P3-3b2b-2 并入实桶后删除（`P3_3B2B2_SPEC` §4/§5）**；`/stock/by-source` 来源流水能按层显示桶行；旧确认实发数值不变；日期更正同时移动聚合与桶流水。

### 4.5 禁止清单

- 禁止同一行/同一笔确认同时写聚合层与桶层；禁止把桶件数再累加进聚合包数。
- 禁止桶行填写非 0 的 `packages_delta/tonnes_delta`（否则聚合消费者重复计数），也禁止聚合行填写 `pieces_*`。
- 禁止把影子桶计入可发量、合计、库存页或扣减候选；禁止影子桶写流水。
- 禁止只适配一个消费者就宣称“总量正确”；未适配的视图必须标明“仅聚合层”。
- 禁止用聚合层吨数 ÷ 假设件重推算桶；禁止把聚合库存「自动迁移」成桶。
- 禁止无批次桶带等级；禁止等级空串与 NULL 混用。
- 禁止按 300–305kg 之类区间建桶或选择。

### 4.6 对账（P3-3b1 验收 SQL 必须覆盖）

- 逐仓/货主/商品：`stock` 包数/吨数与 `stock_journal` **aggregate** 层流水累计一致；`stock_buckets` 件数与 **bucket** 层 `pieces_delta` 按**完整桶键**（`warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams`）逐键一致；聚合行的 `product_id/batch_id/grade` 必须为 NULL，不得用聚合行的空键去碰桶键。
- 反向/更正：桶层反向流水的 `(product_id,batch_id,grade,piece_weight_grams)` 必须等于原桶键；不得把 305.5kg 的反向写到 306.0kg 桶，也不得用聚合行冲桶。
- 桶键比较必须用 NULL 安全等值（SQL `<=>` 或 `COALESCE` 归一），因为无批次/未分级桶的 `batch_id/grade` 为 NULL；普通 `=` 会把 NULL 桶漏掉或误配。
- 总量：**已适配读路径**（as-of/040 关账快照/库存列表分层小计与「全部层」合并行/来源库存与旧 `/stock`/备份基线等）= `stock` 聚合 + Σ实桶；**P3-3b2b-2 起四类报表与工作台今日/趋势同样 = 聚合 + 实桶（影子不计），按层链重放后合计，不再有「仅聚合层」提示**；分层周转/分层列仍归 P3-2/P5-1，不得把合计宣称为分层指标。
- 同一业务键实桶唯一（主键保证）；`is_shadow=1` 的行不出现在任何可发量查询，也没有流水。
- 每笔确认只产生一层流水（按 `source_line_id` 分组，层集合大小 = 1）；桶行聚合 delta 恒 0，聚合行桶键列恒 NULL。
- 切换成对流水净额 0（聚合 -N/-W + 桶 +pieces×grams），且总量前后相等。

## 5. 从 042 聚合库存切换

042 之前/之后的存量都是聚合层（`stock` 按仓+货主+商品+`source_del_flag`）。件重桶层上线时，**默认不迁移存量**；只有显式选择并满足条件才转换。四条路径按优先级：

### 5.1 保留聚合（默认，P3-3b1 上线口径）

- 存量聚合行原样保留，不生成桶；旧货继续按包/吨出入库。
- 新 `piece_weight` 入库只进桶层；同一商品可同时有聚合行与桶行，合计按 §4.2。
- 已知限制（D2）：聚合库存不能按批次/等级查询或扣减；要按批次库存必须走件重桶。
- 不产生任何迁移/换算流水；库存指纹零变化。

### 5.2 可重建（受控、逐 cell，不作为默认）

只对同时满足以下全部条件的**live 聚合 cell（`source_del_flag=0`）**允许重建；`source_del_flag=1` 的历史来源快照永不重建/切换：

1. 该 cell 自首次候选入库以来，**全部**已确认库存变动都是 `piece_weight` 入库确认，且每条都有 `piece_weights_json`、批次/等级与当前一致；或变动是可精确抵消的撤销（原桶原件数恢复）。
2. 该 cell **没有任何** `package_tonne` 入库、聚合出库、数量更正、盘点回写、手工调整；否则无法判断剩余件属于哪个桶。
3. 重建候选桶的 `Σ件数 = stock.packages` 且 `Σ(件数×克重) = stock.weight_tonnes`（按 100g 精确相等），否则中止。
4. 逐 cell 显式勾选、备份、审计；不批量自动执行。

重建执行：在同一事务内写实桶（`is_shadow=0`）、只把该 `source_del_flag=0` 聚合 cell 包数/吨数置 0（del=1 行不动）、写**成对切换流水**（§5.4 第 4 步：aggregate 侧 `-N/-W` + bucket 侧 `+pieces×grams`，同一 `stock.bucket_switch` 操作），**总量不变**；失败整笔回滚。

### 5.3 实盘（混合历史/有出库历史时推荐）

- **本节是「聚合→桶」的切换实盘，不等同于 P3-3b2b-1 的桶层自身盘点**：P3-3b2b-1 只数桶层现有实桶、只改 `stock_buckets.pieces`，**不把聚合 cell 置 0、不写成对切换流水、不做盲盘/发现行**；本节切换实盘仍随切换工具批次实现。
- 以桶为单位的盘点：按「仓库+货主+商品+批次+等级+具体件重」逐桶盘件数（P3-3b2b-1 的桶层自身盘点只支持明盘，盲盘按 `P3_3B2B1_SPEC` §2.2 延期），差异预览后回写；只对 `source_del_flag=0` 的 live cell 回写/置 0，`del=1` 历史行不参与。
- 回写时写实桶件数，并把对应 live 聚合 cell 置 0；**必须写同款成对切换流水**（同一 `stock.bucket_switch` 操作：aggregate 侧 `-N/-W` + bucket 侧 `+pieces×grams`，净额 0，桶行带完整桶键），差异按盘点差异记录，不伪装成入库/出库；只作用于 `source_del_flag=0`。
- 一张盘点单只盘一个货主、同仓串行（沿用 `STOCKTAKE_SPEC`），盘点期间锁仓。
- 实盘是**唯一**允许在历史不可重建时把聚合余额转成桶余额的路径。

### 5.4 影子写入（切换前的对账期）

影子/切换的审计与水位由 045 提供（P3-3b0 只设计；P3-3b2b-3 实现，见 `P3_3B2B3_SPEC.md`）：`stock_bucket_switch_runs` + `stock_buckets.switch_run_id`。

| 列（045） | 说明 |
|---|---|
| `id` | 运行 UUID |
| `warehouse_code`/`owner_code`/`product_id`/`source_del_flag` | 被切换的**live** 聚合 cell；`source_del_flag` 必须为 0（CHECK `source_del_flag=0`），历史来源快照 `del=1` 永不切换 |
| `expected_packages`/`expected_tonnes` | 影子创建时该 cell（`source_del_flag=0`）的聚合值 |
| `journal_watermark BIGINT` | 影子创建时该 cell 的 **aggregate 层** `MAX(stock_journal.id)`，过滤 `source_del_flag=0`（不含 bucket 层、不含 del=1 历史流水） |
| `status` | `shadow`/`promoted`/`aborted`/`superseded`，不得删除 run |
| `created_by`/`created_at`/`promoted_operation_id`/`promoted_at` | 审计 |
| `reopened_from_run_id`/`superseded_by_run_id`/`superseded_at`/`superseded_by` | 重开/接管链与审计（可空，自引用只做逻辑引用，不建删除级联） |

1. 创建：目标 cell 必须存在 `stock` 行且 `source_del_flag=0`（只有 del=1 或两者共存时只允许 del=0；对 del=1 请求返回 422 `BUCKET_SWITCH_NOT_LIVE`）；同一 live cell 同时最多 1 条 `status='shadow'` 的 run（创建事务内按 cell 行锁校验，冲突 409 `BUCKET_SWITCH_IN_PROGRESS`）；写 run（`status='shadow'`，`source_del_flag=0`）+ 影子行（`is_shadow=1` 且 `switch_run_id=run.id`）。**同键已有 `is_shadow=1` 行时不得插入重复行**：若它是已 `promoted` run 留下的 0 件行，可直接复用并改 `switch_run_id`/`pieces`（写审计）；若来自 `aborted`/`superseded`/`shadow`，必须走 §5.4 第 6 步接管事务，不得单独改归属。**不写流水、不改聚合层**。同一商品 del=0/1 共存时，del=1 行原样保留，不参与 expected_*、水位或提升。
2. 对账：`Σ影子件数`、`Σ影子吨数` 必须与 `expected_*` 完全相等；不等则只修映射/数据，不提升。
3. **并发水位**（必须可校验，不能只写“校验无并发变动”）：
   - 影子期内该 cell 的 **aggregate 层**变动（`package_tonne` 入库、聚合出库、数量更正、盘点回写、手工调整）会使提升失败：写入端在变动前检查是否存在 `status='shadow'` 的 run → 409 `BUCKET_SWITCH_IN_PROGRESS`（主闸）；提升事务内再校验 `stock` 当前包/吨 = `expected_*`（`source_del_flag=0`），且该 cell `source_del_flag=0` 的 aggregate 层不存在 `id > journal_watermark` 的流水（backstop）；del=1 行与其流水不参与。任一不符 → 中止、零写入、run 记 `aborted`（保留影子行待重算/重对账）。
   - 影子期内允许 **bucket 层**写入（新 `piece_weight` 入库），因为不改变 aggregate 水位；提升时按同键合并件数，不能重复计入。
4. 提升（promotion）单事务：全局写锁 + `SELECT stock ... WHERE source_del_flag=0 FOR UPDATE` cell → 校验水位 → 写 `stock.bucket_switch` 操作（045 扩展 `inventory_operations.operation_type` 枚举）与**成对流水**：
   - aggregate 行：`inventory_layer='aggregate'`，`packages_delta=-expected_packages`、`tonnes_delta=-expected_tonnes`，before/after 为该 cell；`product_id/batch_id/grade` 必须为 NULL（聚合行不带桶键）；
   - bucket 行：每个影子桶键一条，`inventory_layer='bucket'`、`product_id/batch_id/grade/piece_weight_grams` 取完整桶键、`pieces_delta=+pieces`、`pieces_before/after`；
   - 两侧净额 0（桶吨 `Σpieces×grams` 必须精确等于 `expected_tonnes`），总量不变；**不存在 `inventory_layer='switch'` 第三层**；
   - **只把 `source_del_flag=0` 的聚合 cell 包/吨置 0**，del=1 行原样保留；影子行转实桶：同键无实桶时 `is_shadow=0` 转正；同键已有实桶时把件数并入实桶并把影子行 `pieces=0` 保留（**不删除**，审计可追溯）；run=`promoted` + `promoted_operation_id`；写审计；
   - 切换流水受会计期间守卫（关账月 409 `PERIOD_CLOSED`），`effective_date` 必须合法且不早于该 cell 现有流水。
5. 任一步失败整笔回滚，影子行与 run 保留待复核。

6. **abort 后的重跑/重开/接管（F7，不得卡死）**：
   - `aborted` run 的影子行保留为审计痕迹（`is_shadow=1`、`switch_run_id=旧 run`、可 `pieces=0`），不参与任何库存口径，也**不删除**。
   - 重试必须走**接管事务**（`retry`/`reopen`，需原因与操作人；也可由新 run 携带 `reopenedFromRunId`）：
     1. 锁旧 run；旧 run 必须是 `aborted`（或 `shadow` 显式放弃），`promoted`/`superseded` 拒绝（409 `BUCKET_SWITCH_NOT_RETRYABLE`）；对 del=1 的 cell 仍是 422 `BUCKET_SWITCH_NOT_LIVE`。
     2. 在同一事务内按当前 live cell 重算 `expected_*` 与 `journal_watermark`，创建新 run（`status='shadow'`、`reopened_from_run_id=旧 run`）。
     3. 旧 run 置 `superseded` + `superseded_by_run_id=新 run` + `superseded_at/by`，写审计（旧 run 的 status、影子行 before/after）。
     4. **接管旧影子行**：对新候选仍需要的同键行，`UPDATE stock_buckets SET switch_run_id=新 run, pieces=重算值 ... WHERE switch_run_id=旧 run AND is_shadow=1`（**原地更新，不插入重复影子行**，因此不撞 `(业务键,is_shadow)` 唯一键）；对不再候选的旧键，把 `pieces` 置 0 并保留旧 run 归属（审计痕迹），不得删除。
     5. 新候选出现旧 run 没有的桶键时，直接插入新影子行（这些键未被占用，不冲突）；若该键恰好有旧 `pieces=0` 影子行，必须在接管事务内复用/更新该行，不得插入重复。
     6. 接管事务成功后才允许对旧影子行做任何改动；失败整笔回滚，旧 run/影子行保持原状。
   - **主键冲突规则**：同业务键最多 1 条 `is_shadow=1`；创建/接管一律“复用同键行 + 改 `switch_run_id`/`pieces`”，不新建重复行；该规则适用于任何旧 run（含已 `promoted` 的 0 件影子行）；旧 run 的零件影子行不会阻止新 run 复用同键，也不会被计入合计。
   - 只要旧 run 是 `aborted`/`superseded`，其 `promoted` 永远不允许；`shadow` run 存在时普通新建仍 409 `BUCKET_SWITCH_IN_PROGRESS`，必须显式接管。

### 5.5 禁止

- 禁止默认自动切换、禁止按比例/平均值拆分聚合库存、禁止把聚合出库改写成桶出库。
- 禁止在影子/重建/实盘之外修改 `is_shadow`；禁止**无痕删除**影子行/run 掩盖对账差异；abort 后只能按 §5.4 第 6 步做受审计的接管/置零，旧 run 与影子行必须保留可追溯。
- 禁止影子行写流水、禁止新增 `inventory_layer='switch'` 之类的第三层。
- 禁止在 `status='shadow'` 的 run 存在时对该 cell 做 aggregate 层变动；水位校验不得省略。
- 禁止对 `source_del_flag=1` 的历史 cell 创建/提升切换 run；禁止把 del=1 行计入 expected_*、水位或置 0。
- 禁止层间互转（聚合→桶只能走本节切换/实盘，桶→聚合不允许）。

## 6. 期初与历史 JSON 不可唯一还原

### 6.1 为什么不能从 042 数据反推桶

- `stock` 聚合层不记批次、等级、件重，一个 cell 是多张单据、多次出入库的净额；`stock_journal` 也没有桶键。
- `piece_weights_json` 只存在于 **042 之后**的 `piece_weight` 入库行；042 之前的行全部 `package_tonne`，没有件重明细。
- 即使某 cell 的历史入库行都有件重明细，**聚合出库没有桶身份**：无法知道出掉的是 305.5kg 还是 306.0kg，剩余件数/重量不唯一。
- 批次/等级可空，历史行可能跨多个批次；同一 cell 可能混合多个批号、多个等级、多个件重。
- 因此「按历史 JSON 反推当前桶」不唯一、不可审计；任何近似（平均件重、总量÷件数、FIFO 假设）都会造出假库存。

### 6.2 期初口径

- 期初库存仍只导「仓库 + 货主 + 商品 + 包数 + 吨数」到**聚合层**（`MULTI_OWNER_SPEC` §14.10）；不生成桶、不生成批次/等级。
- 期初不写 `stock_buckets`；需要按批次/件重管理时，按 §5.2 重建（证据齐全）或 §5.3 实盘（推荐）。
- 期初/历史导入不得引用 042 行字段来「补齐」桶；导入只写聚合层。

### 6.3 允许产生桶余额的来源（穷举）

1. P3-3b1 起的新 `piece_weight` 入库确认（逐件实录）。
2. §5.2 可重建（条件全部满足、逐 cell 审计）。
3. P3-3b2b-1 的**桶层自身盘点**回写（只改已有实桶件数并写桶层流水；不置 0 聚合、不写成对切换流水）。
4. §5.4 影子提升（本质是 2 或 §5.3 切换实盘的受控执行）。
5. P3-3b2b-1 的**桶级手工调整**（只调整已有实桶件数，货主/商品/批次/等级/件重定位，原因必填并审计；**不新建桶键**）。
6. §5.3 切换实盘（聚合→桶，属切换工具批次；本批未实现）。

除此之外任何路径产生桶余额都视为缺陷。

### 6.4 反例（写测试用）

- 聚合 100 包 / 30.55 吨，历史 042 JSON 有 305.5kg×60、306.0kg×40：聚合出库 10 包后剩余件数/重量不唯一 → 不可重建。
- 同一 cell 两个批次各 50 包，无批次出库 10 包 → 不知道扣哪个批次 → 不可重建。
- 042 前的入库行无 `piece_weights_json` → 不可重建。

## 7. 044 迁移

### 7.1 up 顺序（16 条语句，实测）

1. 会话 `lock_wait_timeout=5`。
2. **up 前守卫**（临时表 + 命名 CHECK，只用 042 已有列；失败时结构零变化）：商品无法解析（非历史）、**有批次但商品无法解析（任意来源，含历史软删快照）**、行商品货主≠单头货主、批次商品≠行商品、批次货主≠单头货主、非历史孤儿单头。六项分别预演三条待建 CHECK 的谓词（见 §7.2）。
3. 父表复合唯一键：`product_batches(id,product_id)`、`inbound_receipts(id,owner_code)`、`outbound_orders(id,owner_code)`。
4. 行加 `owner_code`/`product_id`（可空）。
5. 回填（单头货主 → 行货主；`product_code` → `product_id`）。
6. 行复合外键/索引/身份 CHECK（§2.3），042 单列批次 FK 保留。
7. 建 `stock_buckets`（§3），无数据写入。

### 7.2 up 守卫（实测均失败且零结构）

| 场景 | 约束名 | 结果 |
|---|---|---|
| 非历史行 `product_code` 无对应商品 | `p3_3b0_product_unresolved_chk` | 中断，新增列/表/唯一键均为 0 |
| **任意来源（含历史软删快照）`batch_id` 非空但 `product_code` 无对应商品** | `p3_3b0_batch_unresolved_chk` | 中断，新增列/表/唯一键均为 0（F1 修复） |
| 行商品货主 ≠ 单头货主 | `p3_3b0_product_owner_chk` | 同上 |
| 批次商品 ≠ 行商品 | `p3_3b0_batch_product_chk` | 同上 |
| 批次货主 ≠ 单头货主 | `p3_3b0_batch_owner_chk` | 同上 |
| 非历史行单头不存在（孤儿） | `p3_3b0_doc_orphan_chk` | 同上 |

守卫必须先于任何 DDL：失败时只留临时表（连接结束自动消失），库结构不变。

**三条待建 CHECK 的预演映射（F1）**：① owner identity `owner_code IS NOT NULL OR 历史软删` ← `line_doc_orphan`（非历史行没有单头 ⇒ 回填后 owner 为空）；② product identity `product_id IS NOT NULL OR 历史软删` ← `product_unresolved`；③ batch product `batch_id IS NULL OR product_id IS NOT NULL` ← `batch_unresolved`（商品无法解析）+ `batch_product_mismatch`（商品可解析但批次不属于该商品）。缺 `batch_unresolved` 时，历史软删行可合法拥有 NULL `product_id`、却因 `batch_id` 非空在 DDL 中途触发 CHECK，留下部分结构（t2 F1 复现）；044 已补该守卫，P3-3b1 应用前必须再跑同款检测。

### 7.3 down 顺序与守卫（9 条语句，实测）

1. **down 守卫**：`stock_buckets` 行数必须为 0（`p3_3b0_bucket_rows_chk`）；有桶/影子桶就是库存证据，拒绝回退。
2. `DROP TABLE stock_buckets`。
3. 入库行：删 3 个复合 FK → 3 个索引 → 3 个 CHECK → `product_id`/`owner_code` 列。
4. 出库行同上。
5. 删父表三个复合唯一键（`outbound_orders` → `inbound_receipts` → `product_batches`，必须在行 FK 之后）。

行 `owner_code`/`product_id` 是派生的冗余身份，down 删除不丢业务证据；042 的列/CHECK/FK 原样保留。

### 7.3.1 045（P3-3b1）down 守卫与 down→up 重放（F3 设计，本批不实现）

045 会新增 `stock_journal.inventory_layer/pieces_*` 与桶键列 `product_id/batch_id/grade`、`stock_bucket_switch_runs`、`stock_buckets.switch_run_id`，并把 `inventory_operations.operation_type` 枚举扩到 `stock.bucket_switch`。`migrateDown` 是**逆序**执行：先回 045、再回 044。若 045 down 直接删层列/桶键列，桶/切换流水会被重标/丢失层信息，随后 044 down 才因桶数据拒绝，留下不一致中间态。因此 045 down 必须：

1. 在删任何列前自定义守卫（`migrate.ts` guard 函数，参照 041/042）拒绝：存在 `stock_journal.inventory_layer='bucket'` 的流水；或存在 `inventory_operations.operation_type='stock.bucket_switch'` 的操作/流水；或 `stock_bucket_switch_runs` 有任意行（任何 status）；或 `stock_buckets` 有实桶/影子桶。
2. 守卫通过（只有聚合数据）后，按 **FK → 索引 → CHECK → 列/表/枚举** 顺序删：先删 `journal_product_owner`/`journal_batch_product` 两条 FK 与 `journal_balance_layer`/`journal_bucket_key`/`journal_effective_layer` 索引，再删 `journal_layer_values` CHECK，再删 `product_id`/`batch_id`/`grade`/`inventory_layer`/`pieces_*` 列；`stock_bucket_switch_runs` 与 `stock_buckets.switch_run_id` 一并删；`inventory_operations.operation_type` 枚举回退前先删 `stock.bucket_switch` 行（守卫已保证不存在）。历史聚合流水回填 `aggregate` 的结构可安全回退。
3. `guardedTables` 至少含 `stock_bucket_switch_runs`；操作/层流水的拒绝由自定义 guard 完成（纯表计数不够）。
4. **down→up 重放**：仅有聚合数据时，045 down → up 与 044 down → up 必须结构一致、聚合流水重新回填 `aggregate`、无桶/切换行；有桶/切换证据时 045 down 先拒绝，绝不重标为 `aggregate`。该重放是 b1 的验收项（§9）。

### 7.4 演练结果（2026-12-02）

在预览克隆副本（`mysqldump` 只读复制到临时库）上执行：

| 项 | 结果 |
|---|---|
| 库存/流水指纹 | up 前 `stock` 127 行 / 4637 包 / 1393.1562 吨、`stock_journal` 846 行；up 后与 down 后**完全相同** |
| up（`mysql` CLI 与 `migrate.ts` 同款语句切分各一次） | 16 条语句 OK；再次 up 由迁移状态机拦截（未注册时不涉及） |
| down（桶为空） | 9 条语句 OK；`SHOW CREATE TABLE inbound_lines/outbound_lines` 与 up 前**逐字符相等** |
| down（桶非空） | 拒绝：`p3_3b0_bucket_rows_chk` |
| up 守卫六类 | 均拒绝且零结构（§7.2） |
| **F1 历史软删入库快照 + `batch_id` + 无法解析商品** | 修复前 t2 复现：守卫放行、DDL 中途 `inbound_line_batch_product_chk` 失败并留下列/父键；**修复后** `p3_3b0_batch_unresolved_chk` 拒绝，新增列/表/父唯一键均为 0 |
| **F1 历史软删出库快照 + `batch_id` + 无法解析商品（孤儿单头）** | 同上，`p3_3b0_batch_unresolved_chk` 拒绝且零结构 |
| 044 修复后 up → down → 再 up | 通过；down 后 `SHOW CREATE TABLE` 与 up 前逐字符相等；指纹仍 127/4637/1393.1562、846 行 |
| 桶键 NULL 唯一性 | 无批次/未分级 305.5kg 重复插入 → `Duplicate entry ... for key 'stock_buckets.PRIMARY'` |
| 影子/实桶共存 | 同键 `is_shadow=1` 可插入；第二条实桶被主键拒绝 |
| 等级依附批次 | 有等级无批次 → `bucket_grade_batch_chk`；空串等级（有批次）→ `bucket_grade_not_blank_chk` |
| 100g 精度 | 305550 克 → `bucket_weight_chk` |
| 批次跨商品 | 桶/行引用他商品批次 → `1452` 外键失败 |
| 行商品跨货主 | 行货主 S0002 + 商品属 S0001 → `inbound_line_product_owner_fk` 失败 |
| 非历史行空货主 | → `inbound_line_owner_identity_chk` 失败 |
| 有批次行无 `product_id` | → `inbound_line_batch_product_chk` 失败 |
| 历史软删来源快照空货主/空商品 | 允许（§2.5） |
| 043 迁移回归 | `work-list-migration.test.ts` 1/1 pass（当时 044 未注册，不影响既有链；现 044 staged、仍未注册） |
| `git diff --check` | exit 0 |

### 7.5 为什么本批**不注册** 044（P3-3b1 交接）

044 一旦注册进 `apps/api/src/db/migrate.ts`，所有测试/开发库都会应用它；而现有入库/出库行写入（`features/inbound`、`features/outbound`、seed、fixtures）还没有写 `owner_code`/`product_id`，会被新 CHECK/外键拒绝，等于让应用和测试整批失败。本批范围只允许 docs + 044 DDL，因此：

- **044 已随 P3-3b0 合并 master（merge `f3523b1`，origin 同步），但 staged：未注册、未应用**；预览库仍是 043，`maozhi_dev_sample` 未动。**P3-3b0 的交付状态只能写「DDL staged（未应用）」；不得写成「044 已应用」或「件重库存已可用」。**
- P3-3b1 的**第一个提交**必须同时完成：
  1. 所有 `inbound_lines`/`outbound_lines` 写入路径带 `owner_code`/`product_id`（单头货主 + 行商品 UUID；批次行必须带 `product_id`）；
  2. seed/fixtures/测试补这两列；
  3. `migrate.ts` 注册 `044_bucket_base`，`guardedTables: ['stock_buckets']`（down 桶数据守卫；SQL 内已有同名守卫）；应用前先在目标库跑 §7.2 六项检测（尤其 `batch_unresolved`），把异常清单修到 0 再迁移；
  4. 应用 044 到预览克隆并记录库存指纹不变；
  5. 新增 **045**：`stock_journal` 层列/pieces 列 + 桶键列 `product_id/batch_id/grade`（§4.3，含两条 FK/逐层/桶键索引）、`stock_bucket_switch_runs`（`source_del_flag=0`、`superseded_by_run_id`/`reopened_from_run_id`）+ `stock_buckets.switch_run_id`（§5.4）、`inventory_operations.operation_type` 扩 `stock.bucket_switch`，并按 §7.3.1 实现 down 守卫与 down→up 重放；045 完成且 §4.4 的 b1 读路径适配（`StockBalance.total`、`/stock/by-source` 小计等）通过后，才允许第一次桶写入。
- 在 1–3 完成前，**不得**在任何环境应用 044（§7.4 的演练只在临时副本）；第 4 步是完成 1–3 后的应用动作，第 5 步完成前不得有第一次桶写入。044 现在虽已在 master，但注册/应用仍必须按上面五步在 P3-3b1 同批完成。

### 7.6 环境状态

- 预览 `maozhi_preview_ee33f6c8441a55c0`：仍是 043，`stock` 127/4637/1393.1562、`stock_journal` 846；**044 staged、未注册、未应用**。
- 开发样本库 `maozhi_dev_sample`：未应用 043/044，未写。
- 临时演练库（`maozhi_tmp_p33b0_*`）在演练后删除；只读 dump 在 `.local/`，不进 Git。

## 8. 后续批次边界

| 批次 | 内容 | 依赖 |
|---|---|---|
| **P3-3b1 入库建桶** | 注册/应用 044（先跑六项 preflight）；行写入补身份列；**045**：journal 层/pieces 列 + 桶键列 `product_id/batch_id/grade` + 两条 FK/逐层/桶键索引、switch runs（含 `source_del_flag=0`、reopen/supersede 列）、`switch_run_id`、`stock.bucket_switch` 操作类型、down 守卫与 down→up 重放；确认入库按 `piece_weight` 逐件建桶、按 §4 只写一层；切换工具（保留/重建/实盘/影子，按 §5.4 live cell/水位/成对流水/接管）；**§4.4 b1 门禁**：as-of/040 快照/库存列表分层小计/`/stock/by-source` 小计/来源流水/停用守卫/备份基线/单据证据/盘点拒绝等适配；**报表页与工作台今日/趋势当前仅聚合层并显示可见提示（P3B1-1），并入桶延期 P3-3b2**；库存页两层最小实现 | 本批 + P3-2 读模型口径 |
| **P3-3b2a 出库扣桶** | Web 按件重行选具体桶实发；服务端按桶扣减 `stock_buckets` 并写桶层流水（聚合列全 0）；发货记录/差异（桶明细由同事务流水派生）；**出库**撤销/更正回原桶键；按桶可用量；迁移 **046** `document_correction_bucket_lines`（桶层更正证据）；不改聚合层/盘点/报表/切换；入库件重单撤销/更正仍保持 409 延期 | P3-3b1 |
| **P3-3b2b-1 桶级盘点/桶级调整（已完成并合并 master `1f9e578`，代码/L3 `36e6c28`）** | 盘点头 `inventory_layer` 分层；桶层按完整桶键逐桶盘件数（明盘）、差异预览/回写/作废、同仓锁仓；只改桶层 `stock_buckets.pieces` 与桶流水，**不转聚合/不置 0 聚合**；桶级手工调整件数（货主显式定位、原因、`expectedPieces`）；**047** 桶层快照/读数；Web 盘点页桶层 + 库存页桶调整入口；不做盲盘/发现行/导出/报表并入/切换/全层视图 | P3-3b2a |
| **P3-3b2b-2 报表并入实桶 + 全部层合并视图 + StockBalance 只读（已开工，短规格 `P3_3B2B2_SPEC`，无迁移）** | 四类报表与工作台 KPI/趋势并入实桶（桶流水归一为层内等价包/克、逐层重放后合计，影子不计）、明细增「库存层」列并删除「仅聚合层」提示；Web 库存页「全部层」默认合并视图（三层数量/分层待发可发/展开分层明细，保留聚合层与件重桶层视图）；统一只读 `StockBalance`（`journalLayerSums`/`cellBalances`/`bucketBalances`/`pendingByLayer`）；不写库、不改迁移 | P3-3b2a、P3-3b2b-1 |
| **P3-3b2b-3** | **已完成并已按用户批准合并 master `b0bd793`**（parents `4719a19e` + `b7216d5`，origin 同步；分支 `codex/p3-3b2b3-bucket-switch`，起点 `master@4719a19e`；短规格 `P3_3B2B3_SPEC.md` + 验收 `archive/acceptance/P3_3B2B3_ACCEPTANCE.md`；代码/L3 `ea2822c1`；无迁移，048 仍 P2-6；L3 单测 892/892、E2E 主 423/423 + 目录 20/20）：旧聚合切换工具（保留/可重建/实盘/影子/提升/abort/接管，`stock.bucket_switch` 成对流水与 switch runs）；切换期影子台账/接管链、写入端守卫与维护页运维入口；只处理 live cell、零删除、不改日常入出库/盘点/报表口径 | P3-1/P3-2、b2b-2 |
| **P3-3b2c** | **已完成并已按用户批准以 FL-11 例外合并 master（merge `7bba0e1b`，parents `29e1346c` + `34821131`，origin 同步；2026-12-04）**：短规格 `P3_3B2C_SPEC.md` + 验收 `archive/acceptance/P3_3B2C_ACCEPTANCE.md`；代码/L3 `3ffa048c`；**无迁移，048 仍 P2-6**。已确认入库件重单撤销/更正——撤销按完整原桶键回补、更正按原桶键改件数（折吨随件数）、聚合层零变化、审计/证据/幂等/状态沿用；复用现有 Web 更正/撤销抽屉；t4 pass；L3 单测 901/901、E2E 主 425/426（既有 FL-11 例外，保持 OPEN）+ 目录 20/20，**L3 主套件非全绿**；不做出库/盘点/切换/端侧 | P3-3b2a、P3-3b2b-1/b2b-2/b2b-3 |
| P3-1 | `stock`→`stock_aggregate` + `product_id` 键、读模型兼容 | F2 前置；不阻塞 044 |
| P3-2 | `StockBalance` 双层服务 + 库存页两层（**只读读模型与「全部层」合并视图已由 P3-3b2b-2 提前落地；写服务/分层筛选与列仍看 P3-2**） | P3-1/044 |

- 044 的桶键与 `is_shadow` 语义在 P3-3b1/P3-3b2 **不得回改**；如需新增维度（如货主维度开关）另立迁移与台账。
- 端侧（PDA/小程序）只提交作业结果，不写桶、不扣桶；Web 是唯一确认点（`DEVICE_ENDPOINT_SPEC`）。

## 9. 测试与验收（P3-3b1 必须补）

- 迁移测试：044 up/down/再 up、**六类 up 守卫**、down 桶数据守卫、回填计数、库存/流水指纹不变、结构快照相等。
- **F1 守卫用例**：入库/出库两表分别造「历史软删来源快照（`source_id` 非空且 `source_del_flag=1`）+ `batch_id` 非空 + `product_code` 无法解析」→ up 必须由 `p3_3b0_batch_unresolved_chk` 拒绝，且 `new_cols/bucket_table/parent_uq` 均为 0；再补非历史无法解析、行商品跨货主、批次跨商品、非历史孤儿单头，证明六项守卫先于 DDL、失败零结构。
- 库层约束测试：桶键 NULL 唯一性、影子/实桶共存、等级依附批次、空串等级、100g 精度、批次跨商品、行商品跨货主、有批次行 `product_id` 非空、历史软删例外。
- **F2 流水/读路径用例**：构造聚合 cell A + 实桶 B（含影子桶）→ 断言 as-of、040 关账快照、库存列表分层小计、`/stock/by-source` 来源小计、旧 `/stock` 等**已适配总量** = A+B；分层视图 = A / B；影子桶不计；桶行 `packages_delta/tonnes_delta=0`，适配前后聚合层结果不变；旧确认实发（legacy 分支）数值不变；含实桶 cell 的盘点在 b2 前 422 拒绝；备份基线指纹包含桶行；**报表页与工作台今日/趋势当前仅聚合层，必须显示可见「仅聚合层」提示（P3B1-1），报表/工作台并入桶属 P3-3b2**；movements/peek 在仅 043 的旧结构库上不得引用 045 层列（存在性守卫 + 043 回归）。
- **F3 切换用例**：`inventory_layer` 仅 `aggregate`/`bucket`；切换流水为同一 `stock.bucket_switch` 操作下的成对行（aggregate `-N/-W` + bucket `+pieces×grams`，bucket 行带完整桶键），净额 0；切换前后总量不变；影子期 aggregate 层变动 → 409/提升中止且零写入；bucket 层写入不影响水位；045 down 在存在 bucket/switch 流水或 switch run（任意 status，含 `superseded`）时拒绝；仅有聚合数据时 045 down→up、044 down→up 结构一致且聚合流水回填 `aggregate`，不重标切换行。
- **F4 桶键流水用例**：桶行必须写全 `product_id/batch_id/grade/piece_weight_grams`（无批次/未分级为 NULL），聚合行四列全 NULL；`journal_layer_values` 拒绝「bucket 行 product_id 空」「batch 非空 grade 空串」「聚合行带桶键」；按完整桶键 `SUM(pieces_delta)` = `stock_buckets.pieces`；305.5kg 桶的反向/更正必须写 305.5kg 原键，不得写 306.0kg 或聚合行；045 桶键 FK 在 044 未应用时无法建立（顺序 044→045）。
- **F5 读路径补例**：`/stock/by-source` 的来源小计 = 该来源聚合 + 该来源商品实桶（影子不计；无法归类时显式提示），来源流水能显示桶行层/件数/克重；旧确认实发（`originalActualSql` 的 legacy 分支）在桶写入前后数值不变；日期更正同时移动同一 operation/`source_line_id` 的聚合与桶流水，桶行缺引用即判失败；商品资格/未归属诊断/桶查询纳入实桶；桶级盘点/调整见 `P3_3B2B1_SPEC`，`stockOwnerForCell` 聚合调整候选仍只写聚合层（P3B1-3 的聚合部分）。
- **F6 live cell 用例**：同一商品同时有 `source_del_flag=0/1` 两行；run 只允许 del=0，expected/水位只读 del=0；提升只把 del=0 置 0，del=1 行与流水不变；对 del=1 创建 run → 422 `BUCKET_SWITCH_NOT_LIVE`；del=1 存在不影响 del=0 的切换。
- **F7 abort/重跑用例**：制造 abort（影子期 aggregate 变动）→ 重对账 → 接管新 run；旧 run 置 `superseded` 且有审计，影子行原地改 `switch_run_id`/`pieces`（同键不新增重复行，不撞主键），不再候选的旧键置 0 保留；旧 aborted/superseded run 不能提升；新候选新键可插入；全程无删除、总量不变。
- 现有测试：所有行写入 fixture/seed 补 `owner_code`/`product_id`；「最新迁移」计数测试随 044（以及 b1 的 045、b2a 的 046、b2b-1 的 047）顺延（只补一次 down、不放宽断言）。
- 验收证据：迁移演练跑 up/down/再 up；库存指纹；约束负例；F1/F2/F3 用例；受影响 API/E2E；L0/L1 按 `AGENTS.md` 测试分层执行。

## 10. 不做（再次声明）

入库建桶/出库扣桶/按桶实发、`stock_aggregate`、Web/端侧、切换工具、历史单据迁移、P2-6 导入、等级/批次主数据扩展、多租户/权限。**P3-3b0 交付本规格 + 044 DDL（已合并 master `f3523b1`）；P3-3b1 已注册/应用 044、新增 045、入库建桶与 Web 看桶（已合并 master `ab364b4`）；P3-3b2a 只做出库扣桶与 046；P3-3b2b-1 只做桶层盘点/桶级调整与 047（`P3_3B2B1_SPEC`，已完成并合并 master `1f9e578`）**；**P3-3b2b-2 只做报表/工作台并入实桶、全部层合并视图与只读 `StockBalance`（`P3_3B2B2_SPEC`，无迁移；已完成并合并 master `510a358`，验收 `./archive/acceptance/P3_3B2B2_ACCEPTANCE.md`）**；**P3-3b2b-3 只做切换运行/影子/提升/abort/接管与守卫（`P3_3B2B3_SPEC`，无迁移；已完成并合并 master `b0bd793`）**；**P3-3b2c 只做入库件重单撤销/更正（`P3_3B2C_SPEC`，无迁移；已完成并已按用户批准以 FL-11 例外合并 master `7bba0e1b`；L3 主套件因既有 FL-11 非全绿、FL-11 保持 OPEN）**。

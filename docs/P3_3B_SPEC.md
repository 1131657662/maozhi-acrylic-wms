# P3-3b0 件重桶底座：A（行商品身份）+ stock_buckets 044（短规格 + 迁移设计）

> 批次：P3-3b0（P3-3b 的前置段），起点 `master@c1ad379`（P4-1 合并后收尾），迁移 **044**。
> 本批**只写 `docs/` 与 044 DDL**，不写入库/出库、不建桶、不做按桶扣减、不改 Web/端侧。
> **状态边界（2026-12-02，用户/队长确认）：P3-3b0 只交付「规格 + 044 DDL 就绪」，044 从未注册、从未应用、从未启用件重库存。任何文档、验收记录或汇报都不得写成「044 已应用」或「件重库存已可用」。P3-3b1 的第一个提交必须同批完成：①所有入/出库行写入补 `owner_code`/`product_id`；②seed/fixtures/测试补这两列；③`migrate.ts` 注册 044；④应用预览并记录库存指纹；⑤`stock_journal` 层列迁移完成后，才允许第一次桶写入。**
> 业务总纲仍以 `MULTI_OWNER_SPEC` §5.1–§5.8/§14、`DOMAIN_RULES` §1/§3、`DECISION_LOG`「P3-3a」与「P3-3b0」为准；冲突处按本文件（044 尚未启用，P3-3b1 落地时以本文件为口径）。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 范围 | ① 写本规格：A（行 `product_id`/`owner_code` + 回填 + `product_batches UNIQUE(id,product_id)` + 复合外键 + 行商品与单头货主一致 + 有批次行 `product_id` 非空）、桶键与 NULL 唯一性、双层不重复、旧聚合切换（保留/重建/实盘/影子）、期初与历史 JSON 不可唯一还原、up/down/回填/守卫；② 写 `044_bucket_base.{up,down}.sql`：行身份与复合外键、`stock_buckets` 基础表与约束。 |
| 涉及文件 | `docs/P3_3B_SPEC.md`（本文件）、`docs/DECISION_LOG.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/MULTI_OWNER_SPEC.md` §5.4/§14.1/§15.3、`apps/api/migrations/044_bucket_base.{up,down}.sql`。 |
| 必须守住的不变量 | ① 一行一层：`package_tonne` 行只进聚合层，`piece_weight` 行只进桶层，禁止同一行同时写两层；② 可发量/合计 = 聚合层 + 实桶（`is_shadow=0`），影子桶不计；③ 桶键件重是**完全相等的具体单件重量**，不按区间/档位；④ 无批号=无等级，不存在「无批次的等级桶」；⑤ 044 不改 `stock`/`stock_journal` 数据，库存指纹零变化；⑥ A 的历史例外只允许历史软删来源快照，不用默认货主或猜测商品掩盖异常；⑦ 本批不注册迁移、不应用预览/样本库。 |
| 明确不做 | 入库确认建桶、出库确认扣桶、按桶可用量与库存页两层（P3-3b1/P3-3b2）、`stock_journal` 层列、`StockBalance` 服务（P3-2）、`stock`→`stock_aggregate` 与读模型（P3-1）、Web/端侧、P2-6 导入、历史单据迁移、批次/等级主数据扩展。 |
| 验证 | 044 在 **预览克隆副本** 上按 `migrate.ts` 同款语句切分执行 up/down/再 up；五类 up 守卫与 down 桶数据守卫；库存/流水指纹不变；down 后 `SHOW CREATE TABLE` 与 up 前完全一致；桶键 NULL 唯一性、件重 100g、等级依附批次、影子/实桶共存、批次跨商品拒绝；043 迁移测试回归 1/1。 |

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
- 汇总由统一 `StockBalance` 读模型提供（P3-2/P3-3b1 实现），页面不得直接拼两层 SQL。
- 空桶（`pieces=0`）保留行用于显示最近位置/历史，不计入可发量。

### 4.3 流水层

- 每笔库存写入必须能区分层：`stock_journal` 需要 `inventory_layer`（`aggregate`/`bucket`）与桶键列。**044 不加这些列**；P3-3b1 在第一次桶写入前以新迁移补 `stock_journal`，并保证聚合层历史流水回填 `aggregate`。
- 在 044 与 P3-3b1 之间不存在桶写入路径，因此不会出现「有桶余额但流水无层」的窗口。
- 更正/撤销/盘点/调整：聚合层改包/吨，桶层改件数；**不允许层间互转**（切换/实盘见 §5）。

### 4.4 禁止清单

- 禁止同一行/同一笔确认同时写聚合层与桶层；禁止把桶件数再累加进聚合包数。
- 禁止把影子桶计入可发量、合计、库存页或扣减候选。
- 禁止用聚合层吨数 ÷ 假设件重推算桶；禁止把聚合库存「自动迁移」成桶。
- 禁止无批次桶带等级；禁止等级空串与 NULL 混用。
- 禁止按 300–305kg 之类区间建桶或选择。

### 4.5 对账（P3-3b1 验收 SQL 必须覆盖）

- 逐仓/货主/商品：`stock` 包数/吨数与 `stock_journal` 聚合层流水累计一致；`stock_buckets` 件数与桶层流水累计一致。
- 同一业务键实桶唯一（主键保证）；`is_shadow=1` 的行不出现在任何可发量查询。
- 每笔确认只产生一层流水（按 `source_line_id` 分组，层集合大小 = 1）。

## 5. 从 042 聚合库存切换

042 之前/之后的存量都是聚合层（`stock` 按仓+货主+商品+`source_del_flag`）。件重桶层上线时，**默认不迁移存量**；只有显式选择并满足条件才转换。四条路径按优先级：

### 5.1 保留聚合（默认，P3-3b1 上线口径）

- 存量聚合行原样保留，不生成桶；旧货继续按包/吨出入库。
- 新 `piece_weight` 入库只进桶层；同一商品可同时有聚合行与桶行，合计按 §4.2。
- 已知限制（D2）：聚合库存不能按批次/等级查询或扣减；要按批次库存必须走件重桶。
- 不产生任何迁移/换算流水；库存指纹零变化。

### 5.2 可重建（受控、逐 cell，不作为默认）

只对同时满足以下全部条件的聚合 cell 允许重建：

1. 该 cell 自首次候选入库以来，**全部**已确认库存变动都是 `piece_weight` 入库确认，且每条都有 `piece_weights_json`、批次/等级与当前一致；或变动是可精确抵消的撤销（原桶原件数恢复）。
2. 该 cell **没有任何** `package_tonne` 入库、聚合出库、数量更正、盘点回写、手工调整；否则无法判断剩余件属于哪个桶。
3. 重建候选桶的 `Σ件数 = stock.packages` 且 `Σ(件数×克重) = stock.weight_tonnes`（按 100g 精确相等），否则中止。
4. 逐 cell 显式勾选、备份、审计；不批量自动执行。

重建执行：在同一事务内写实桶（`is_shadow=0`）、把该聚合 cell 包数/吨数置 0、写切换审计与流水（层=切换），**总量不变**；失败整笔回滚。

### 5.3 实盘（混合历史/有出库历史时推荐）

- 以桶为单位的盘点：按「仓库+货主+商品+批次+等级+具体件重」逐桶盘件数（可盲盘），差异预览后回写。
- 回写时写实桶件数，并把对应聚合 cell 置 0；差异按盘点差异记录，不伪装成入库/出库。
- 一张盘点单只盘一个货主、同仓串行（沿用 `STOCKTAKE_SPEC`），盘点期间锁仓。
- 实盘是**唯一**允许在历史不可重建时把聚合余额转成桶余额的路径。

### 5.4 影子写入（切换前的对账期）

1. 对选定的聚合 cell，按 §5.2 的候选规则算出候选桶，写 `stock_buckets` 且 `is_shadow=1`；**不写流水、不改聚合层**。
2. 对账：`Σ影子件数`、`Σ影子吨数` 必须与聚合 cell 完全相等；不等则只修映射/数据，不提升。
3. 提升（promotion）在一个事务内：校验无并发变动 → 若同键无实桶则把影子行改 `is_shadow=0`，若已有实桶则把影子件数并入实桶后删影子行 → 聚合 cell 包数/吨数置 0 → 写切换审计与流水。
4. 提升前后总量必须相等；任一步失败整笔回滚，影子行保留待复核。
5. 影子行存在期间，该 cell 的新 `piece_weight` 入库仍写实桶；提升时按同键合并，不能重复计入。

### 5.5 禁止

- 禁止默认自动切换、禁止按比例/平均值拆分聚合库存、禁止把聚合出库改写成桶出库。
- 禁止在影子/重建/实盘之外修改 `is_shadow`；禁止删除影子行掩盖对账差异。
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
3. §5.3 实盘回写。
4. §5.4 影子提升（本质是 2 或 3 的受控执行）。

除此之外任何路径产生桶余额都视为缺陷。

### 6.4 反例（写测试用）

- 聚合 100 包 / 30.55 吨，历史 042 JSON 有 305.5kg×60、306.0kg×40：聚合出库 10 包后剩余件数/重量不唯一 → 不可重建。
- 同一 cell 两个批次各 50 包，无批次出库 10 包 → 不知道扣哪个批次 → 不可重建。
- 042 前的入库行无 `piece_weights_json` → 不可重建。

## 7. 044 迁移

### 7.1 up 顺序（16 条语句，实测）

1. 会话 `lock_wait_timeout=5`。
2. **up 前守卫**（临时表 + 命名 CHECK，只用 042 已有列；失败时结构零变化）：商品无法解析、行商品货主≠单头货主、批次商品≠行商品、批次货主≠单头货主、非历史孤儿单头。
3. 父表复合唯一键：`product_batches(id,product_id)`、`inbound_receipts(id,owner_code)`、`outbound_orders(id,owner_code)`。
4. 行加 `owner_code`/`product_id`（可空）。
5. 回填（单头货主 → 行货主；`product_code` → `product_id`）。
6. 行复合外键/索引/身份 CHECK（§2.3），042 单列批次 FK 保留。
7. 建 `stock_buckets`（§3），无数据写入。

### 7.2 up 守卫（实测均失败且零结构）

| 场景 | 约束名 | 结果 |
|---|---|---|
| 非历史行 `product_code` 无对应商品 | `p3_3b0_product_unresolved_chk` | 中断，新增列/表/唯一键均为 0 |
| 行商品货主 ≠ 单头货主 | `p3_3b0_product_owner_chk` | 同上 |
| 批次商品 ≠ 行商品 | `p3_3b0_batch_product_chk` | 同上 |
| 批次货主 ≠ 单头货主 | `p3_3b0_batch_owner_chk` | 同上 |
| 非历史行单头不存在（孤儿） | `p3_3b0_doc_orphan_chk` | 同上 |

守卫必须先于任何 DDL：失败时只留临时表（连接结束自动消失），库结构不变。

### 7.3 down 顺序与守卫（9 条语句，实测）

1. **down 守卫**：`stock_buckets` 行数必须为 0（`p3_3b0_bucket_rows_chk`）；有桶/影子桶就是库存证据，拒绝回退。
2. `DROP TABLE stock_buckets`。
3. 入库行：删 3 个复合 FK → 3 个索引 → 3 个 CHECK → `product_id`/`owner_code` 列。
4. 出库行同上。
5. 删父表三个复合唯一键（`outbound_orders` → `inbound_receipts` → `product_batches`，必须在行 FK 之后）。

行 `owner_code`/`product_id` 是派生的冗余身份，down 删除不丢业务证据；042 的列/CHECK/FK 原样保留。

### 7.4 演练结果（2026-12-02）

在预览克隆副本（`mysqldump` 只读复制到临时库）上执行：

| 项 | 结果 |
|---|---|
| 库存/流水指纹 | up 前 `stock` 127 行 / 4637 包 / 1393.1562 吨、`stock_journal` 846 行；up 后与 down 后**完全相同** |
| up（`mysql` CLI 与 `migrate.ts` 同款语句切分各一次） | 16 条语句 OK；再次 up 由迁移状态机拦截（未注册时不涉及） |
| down（桶为空） | 9 条语句 OK；`SHOW CREATE TABLE inbound_lines/outbound_lines` 与 up 前**逐字符相等** |
| down（桶非空） | 拒绝：`p3_3b0_bucket_rows_chk` |
| up 守卫五类 | 均拒绝且零结构（§7.2） |
| 桶键 NULL 唯一性 | 无批次/未分级 305.5kg 重复插入 → `Duplicate entry ... for key 'stock_buckets.PRIMARY'` |
| 影子/实桶共存 | 同键 `is_shadow=1` 可插入；第二条实桶被主键拒绝 |
| 等级依附批次 | 有等级无批次 → `bucket_grade_batch_chk`；空串等级（有批次）→ `bucket_grade_not_blank_chk` |
| 100g 精度 | 305550 克 → `bucket_weight_chk` |
| 批次跨商品 | 桶/行引用他商品批次 → `1452` 外键失败 |
| 行商品跨货主 | 行货主 S0002 + 商品属 S0001 → `inbound_line_product_owner_fk` 失败 |
| 非历史行空货主 | → `inbound_line_owner_identity_chk` 失败 |
| 有批次行无 `product_id` | → `inbound_line_batch_product_chk` 失败 |
| 历史软删来源快照空货主/空商品 | 允许（§2.5） |
| 043 迁移回归 | `work-list-migration.test.ts` 1/1 pass（044 未注册，不影响既有链） |

### 7.5 为什么本批**不注册** 044（P3-3b1 交接）

044 一旦注册进 `apps/api/src/db/migrate.ts`，所有测试/开发库都会应用它；而现有入库/出库行写入（`features/inbound`、`features/outbound`、seed、fixtures）还没有写 `owner_code`/`product_id`，会被新 CHECK/外键拒绝，等于让应用和测试整批失败。本批范围只允许 docs + 044 DDL，因此：

- **044 文件已就绪，但未注册、未应用**；预览库仍是 043，`maozhi_dev_sample` 未动。**P3-3b0 的交付状态只能写「DDL 就绪（未应用）」；不得写成「044 已应用」或「件重库存已可用」。**
- P3-3b1 的**第一个提交**必须同时完成：
  1. 所有 `inbound_lines`/`outbound_lines` 写入路径带 `owner_code`/`product_id`（单头货主 + 行商品 UUID；批次行必须带 `product_id`）；
  2. seed/fixtures/测试补这两列；
  3. `migrate.ts` 注册 `044_bucket_base`，`guardedTables: ['stock_buckets']`（down 桶数据守卫；SQL 内已有同名守卫）；
  4. 应用 044 到预览克隆并记录库存指纹不变；
  5. 新增 `stock_journal` 层列迁移（§4.3）后，才允许第一次桶写入。
- 在 1–3 完成前，**不得**在任何环境应用 044（§7.4 的演练只在临时副本）；第 4 步是完成 1–3 后的应用动作，第 5 步完成前不得有第一次桶写入。

### 7.6 环境状态

- 预览 `maozhi_preview_ee33f6c8441a55c0`：仍是 043，`stock` 127/4637/1393.1562、`stock_journal` 846；**044 未应用**。
- 开发样本库 `maozhi_dev_sample`：未应用 043/044，未写。
- 临时演练库（`maozhi_tmp_p33b0_*`）在演练后删除；只读 dump 在 `.local/`，不进 Git。

## 8. 后续批次边界

| 批次 | 内容 | 依赖 |
|---|---|---|
| **P3-3b1 入库建桶** | 注册/应用 044；行写入补身份列；`stock_journal` 层列迁移；确认入库按 `piece_weight` 逐件建桶、按 §4 只写一层；切换工具（保留/重建/实盘/影子）；库存页两层读模型最小实现 | 本批 + P3-2 读模型口径 |
| **P3-3b2 出库扣桶** | Web 逐桶实发、按桶扣减、撤销/更正/盘点/调整桶层适配、`StockBalance.available` 按桶 | P3-3b1 |
| P3-1 | `stock`→`stock_aggregate` + `product_id` 键、读模型兼容 | F2 前置；不阻塞 044 |
| P3-2 | `StockBalance` 双层服务 + 库存页两层 | P3-1/044 |

- 044 的桶键与 `is_shadow` 语义在 P3-3b1/P3-3b2 **不得回改**；如需新增维度（如货主维度开关）另立迁移与台账。
- 端侧（PDA/小程序）只提交作业结果，不写桶、不扣桶；Web 是唯一确认点（`DEVICE_ENDPOINT_SPEC`）。

## 9. 测试与验收（P3-3b1 必须补）

- 迁移测试：044 up/down/再 up、五类 up 守卫、down 桶数据守卫、回填计数、库存/流水指纹不变、结构快照相等。
- 库层约束测试：桶键 NULL 唯一性、影子/实桶共存、等级依附批次、空串等级、100g 精度、批次跨商品、行商品跨货主、有批次行 `product_id` 非空、历史软删例外。
- 业务测试：确认入库只写一层、两层合计不重复、影子不计入可发量、切换（重建/实盘/影子）总量不变、失败整笔回滚。
- 现有测试：所有行写入 fixture/seed 补 `owner_code`/`product_id`；「最新迁移」计数测试随 044 顺延（只补一次 down、不放宽断言）。
- 验收证据：迁移演练跑 up/down/再 up；库存指纹；约束负例；受影响 API/E2E；L0/L1 按 `AGENTS.md` 测试分层执行。

## 10. 不做（再次声明）

入库建桶/出库扣桶/按桶实发、`stock_journal` 层列、`StockBalance`、`stock_aggregate`、Web/端侧、盘点桶层改造、历史单据迁移、P2-6 导入、等级/批次主数据扩展、多租户/权限。**本批只交付本规格 + 044 DDL（未注册、未应用）。**

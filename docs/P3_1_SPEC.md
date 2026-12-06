# P3-1 聚合库存表改名 `stock_aggregate` 与 `product_id` 键：本批理解 + 050 设计

> 批次：P3-1（`MULTI_OWNER_SPEC` §15.3 P3 第 1 批），分支 `codex/p3-1-stock-aggregate`（已按 FL-11 例外合并 master `1041addc`），起点 `master@16c9654d`（`merge: P3-0e closeout verification note`）。
> **迁移判断：本批需要 050**（`stock` 改名 + `product_id` 键 + 回填）。**t1 只交规格与设计**：不创建 `050_*.sql`、不改 `migrate.ts`、不改业务代码、不应用预览/样本库、不合并 master；050 归 t2 实现并在克隆库演练。
> 口径以本文件 + `MULTI_OWNER_SPEC` §5.3/§14.1/§14.4/§14.8/§15.3 + `DECISION_LOG` P31-1…12 为准；`P3_3B_SPEC`/044–049 的桶层结构、`stock_journal` 契约、报表/工作台/库存页口径**不回改**。
> 状态（2026-12-05）：P3-1 已实现并已按用户批准的 FL-11 例外合并 master `1041addc`；050 已应用预览（`stock`=VIEW 127 行 = aggregate 126 + legacy 1/P001）；L3 单测 926/926、E2E 主 435/436（FL-11 保持 OPEN）+ 目录 20/20；验收见 `archive/acceptance/P3_1_ACCEPTANCE.md`。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 只读核对 | ① 当前 `master` = `16c9654d`，工作区另有 6 个未提交 docs 改动（出库事实/设备/领域规则等，非本批，不纳入本批提交）；② `apps/api/migrations` 最新为 `049_p3_0e_exception_cycle_count`，**下一号 050**；③ `IMPLEMENTATION_PLAN` P3-1 行状态「未开工」，前置 F2 为硬门禁；④ `DECISION_LOG` 中与 P3-1 直接相关的生效决定：032 已把 `owner_code` 加入 `stock` 主键且「改名与 `product_id` 键仍按 §15 P3-1 实施」、D2「聚合层不区分批次/等级」、P3B0-12「044 归 P3-3b0」、P3B0-14「桶层流水契约」；⑤ 规格：`MULTI_OWNER_SPEC` §5.3/§14.1/§14.4/§14.8/§16.2、`P3_3B_SPEC` §4.3/§4.4、`P1_1_OWNER_BASE_SPEC` §2.4（改名/PID 归 P3-1）。 |
| 范围 | ① **F2 硬门禁先行**：`scripts/sql/verify-inventory-posting.sql` 的窗口/GROUP/JOIN 补 `owner_code`；② **050 迁移**：`stock` → `stock_aggregate`，回填 `product_id`，主键改 `(warehouse_code, owner_code, product_id, source_del_flag)`，`product_code` 保留为历史别名列；③ **读模型兼容**：建可合并（MERGE）兼容视图 `stock` 承接现有 32 文件 53 处读 SQL 与 13 个验收 SQL；④ **写路径**：8 条库存写语句与其锁定读改 `stock_aggregate` 并同写 `product_code`/`product_id`；⑤ 种子/测试/夹具/E2E 补齐 `product_id`；⑥ 迁移预检/回退守卫、历史验证与验收记录。 |
| 涉及文件（设计） | 迁移：`apps/api/migrations/050_stock_aggregate_key.{up,down}.sql`、`apps/api/src/db/{migrate,aggregate-key-migration}.ts`；SQL：`scripts/sql/verify-inventory-posting.sql`；写路径：`features/inventory/{posting,stocktake-posting,discovery-posting}.ts`、`features/cycle-count/post.ts`、`features/stock/bucket-switch/promote.ts`、`features/stock/rough-location/service.ts`；种子/夹具：`db/{seed-test,seed-history}.ts`、`apps/api/tests/*fixture*.ts`、`tests/e2e/*helper*.ts`、`scripts/*fixture*.ts`；测试：050 迁移测试 + 既有 down 链/结构/备份断言；文档：本文件、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`docs/README`。 |
| 必须守住的不变量 | ① **库存零变化**：迁移前后逐仓逐货主逐商品（含零余额与 `source_del_flag=1` 软删行）包数/吨数差 0；`stock_journal`/`stock_buckets`/单据/操作/审计行数与内容不变。② **键唯一且可回退**：新键 `(warehouse,owner,product_id,source_del_flag)` 与旧键 `(warehouse,owner,product_code,source_del_flag)` 都是唯一键（`product_code` 是全局唯一别名，`master_products.code` 为 PK；商品 `code` 不可编辑）。③ **`product_id` 100% 可解析**：回填按 `master_products.code = stock.product_code`（044/035 已用同一映射）；未解析 = 0 才允许迁移。④ **`product_code` 不删**：保留为历史别名；所有写路径同时写两个身份列。⑤ **桶层与流水不动**：不改 044–049、不改 `stock_journal`（045 已有 `product_id`，聚合历史行保持 NULL，不回填）、不改 `stock_buckets`/切换/盘点/报表/工作台/库存页口径。⑥ **业务规则不变**：数量、负库存、计量模式、`source_del_flag`/`source_id`、货主、权限、审计、幂等、归属日/关账守卫全部沿用；本批只搬表名/键，不新增业务行为。⑦ **读模型响应不变**：API 字段/排序/合计与迁移前一致。 |
| 明确不做 | 桶层建表/扣桶/盘点/切换（044–049 与已合并批次）；`StockBalance` 服务与库存页两层（P3-2）；报表/看板按货主/层重构（P5-1）；Web/端侧页面；`stock_journal` 任何列或历史回填；历史单据迁移/期初重导；多租户/RBAC；应用 `maozhi_dev_sample`/预览/生产库（须另立备份+指纹+用户确认）；合并/推送 master；为兼容视图新增第二套读写事实来源；删除 `product_code` 或改商品 `code` 语义。 |
| 验证 | L0 `check:preflight`；F2 多货主单测；050 up/down/再 up 克隆演练（结构、**逐行数据指纹**、回退守卫、视图 = aggregate+legacy、legacy 行原样恢复）；定向 API 单测（入/出库确认、调整、撤销、更正、盘点、循环盘点、切换、粗位置、备份基线、恢复核验）；受影响 E2E（`inventory-posting`/`stock-*`/`inbound-*`/`outbound-*`/盘点/备份）；L2 `npm run build` + 受影响 E2E；L3 由 t5 收口执行（完整 `npm run test`/`npm run test:e2e` 各一次，主/目录分别记录）。 |
| 预计提交 | t1 文档 1 笔（本文件+台账+计划+README）；t2 F2 1 笔 + 050/写路径/夹具 2–3 笔；t3 验证记录；t4 评审；t5 验收/收口。分支自 `16c9654d`，不回补、不合并。 |

### 1.1 迁移前结构事实（来自 001–049，t1 只读核对）

`stock` 当前列顺序：`warehouse_code`、`owner_code`（032 插在仓后）、`product_code`、`packages`、`weight_tonnes`、`source_id`、`source_del_flag`、`source_row_json`、`rough_area`、`packaging_trait`、`rough_location_updated_at`（049 追加）。

| 项 | 现状 |
|---|---|
| 主键 | `(warehouse_code, owner_code, product_code, source_del_flag)`（032 重建） |
| 唯一键 | `stock_source_id(source_id)`（003） |
| 外键 | `stock_owner_fk(owner_code) → master_owners(code)`（032）；002 的 `stock_product_fk`/`stock_warehouse_fk` 已由 003 删除且未重建（`product_code` 仅靠应用层与 `master_products.code` 对齐） |
| 索引 | 032 `stock_owner_fk` 自动建的 `owner_code` 索引、002 遗留的 `product_code` 索引（是否仍在以 `SHOW INDEX` 为准）、049 的 `stock_rough_area_idx(warehouse_code, rough_area)`——**t2 必须在克隆库执行 `SHOW INDEX FROM stock` 记录真实清单后再写 DDL**，不得凭本表猜名删索引 |
| 商品身份 | `master_products`：`code` 主键 + `id` UUID（034，`UNIQUE(product_identity_uq)`）+ `(owner_code,id)` 唯一（035 `product_owner_identity_uq`）+ `(owner_code,name,model)` 唯一；商品 `code` 创建后不可编辑（`editableColumns.products` 不含 `code`），因此 `code ↔ id` 稳定 1:1 |
| 引用方 | 32 个 API 文件 53 处 `FROM/JOIN/INTO/UPDATE stock`；13 个 `scripts/sql/verify-*.sql`；19 个 API 测试文件 21 条 `INSERT INTO stock`；7 处 E2E 夹具写入；约 12 处 `scripts/` 造数/诊断；48 个测试文件含 `migrateDown` 序列 |

## 2. F2 硬门禁（必须先于 050 落地）

### 2.1 缺陷

`scripts/sql/verify-inventory-posting.sql` 的三条语句全部只按 `(warehouse_code, product_code)` 关联/分区：

- 第 11–14 行：`ROW_NUMBER()`/`LAG()` 的 `PARTITION BY warehouse_code,product_code` 缺少 `owner_code`；
- 第 17/23 行：`GROUP BY warehouse_code,product_code` 缺少 `owner_code`；
- 第 28/31–32 行：`LEFT JOIN stock s ON s.warehouse_code=… AND s.product_code=… AND s.source_del_flag=0` 缺少 `owner_code`。

P1-3 起同仓同商品可有多个货主（G1 守卫只拦盘点歧义，不拦日常入库/出库），上述写法会把两个货主的流水串成一条链：`chain_breaks>0`、`LAG/SUM` 跨货主、`LEFT JOIN` 一对多放大行，`balanced=1` 假失败。该 SQL 被 `tests/e2e/inventory-posting.spec.ts:145-158` 直接执行并断言 **语句数 = 3**、`balanced=1`/`mismatches=0`；当前样本库只有默认货主，故现有完整 E2E（主套件 435 例）未暴露。

### 2.2 修复（保持 3 条语句，不改 E2E 计数）

| 位置 | 改法 |
|---|---|
| `movements` CTE | 三个 `PARTITION BY warehouse_code,product_code` → `PARTITION BY warehouse_code,owner_code,product_code` |
| `grouped` CTE | `GROUP BY warehouse_code,product_code` → `GROUP BY warehouse_code,owner_code,product_code`；`SELECT` 显式带 `owner_code` |
| 第二条 JOIN | `s.warehouse_code=g.warehouse_code AND s.owner_code=g.owner_code AND s.product_code=g.product_code AND s.source_del_flag=0` |
| 第三条 JOIN/GROUP | JOIN 加 `s.owner_code=j.owner_code`；`GROUP BY j.warehouse_code,j.owner_code,j.product_code`；`SELECT` 带 `owner_code` |

要求：语句数仍为 3（E2E 断言不变）；列顺序以 E2E 的 `balanced in row`/`mismatches` 判定为准，新增列不参与断言。

### 2.3 F2 验收

1. 新增单测（如 `apps/api/tests/inventory-posting-sql.test.ts`）：同一仓+商品建两个货主、各写 2 条聚合流水（含一条跨货主时间交错的链），执行三条语句，断言两个货主各自 `balanced=1`、`chain_breaks=0`、无多余行；仅一个货主时结果与旧 SQL 一致。
2. 既有 `inventory-posting.spec.ts` 不改断言仍 3/3 语句通过。
3. F2 修复独立提交，不夹带 050；**F2 未通过不得开始 050 实现**（`IMPLEMENTATION_PLAN` P3 前置）。

### 2.4 同类 `owner` 缺失（登记，不在本批修）

`scripts/sql/verify-document-lifecycle.sql:36`、`verify-stocktake.sql:142`、`verify-owner-base.sql:40`、`verify-stock-sources.sql` 也有只按 `(warehouse_code, product_code)` 关联 `stock` 的写法；它们分别被 `document-lifecycle.spec`/`correction-success`、`stocktake.spec`/`stocktake-post`、P1-5 验收、`stock-source` 使用，当前测试数据只有单货主，故未暴露。**P3-1 只按硬门禁修 F2 指定的 `verify-inventory-posting.sql`**；若本批 E2E/单测首次引入多货主数据导致这些脚本假失败，按同一「JOIN/GROUP 加 `owner_code`」改法修复并登记，不提前扩大改动面。

## 3. 050 迁移设计

### 3.1 迁移判断与命名

- 编号 **050**（049 之后首号，不复用不跳号）；文件名 `apps/api/migrations/050_stock_aggregate_key.up.sql` / `.down.sql`；
- `migrate.ts` 注册 `{ id: '050_stock_aggregate_key', guardedTables: [] }`——本迁移改名/加列/回填并新建历史例外表 `stock_legacy`；down 守卫走专用函数（§3.6），**不要**用 `guardedTables` 拦 `stock`/`stock_legacy`（回退必须保留并还原库存行）。

### 3.2 目标结构

| 项 | 目标 |
|---|---|
| 表名 | `stock_aggregate`（可解析库存物理表）；`stock_legacy`（历史例外行，见下）；`stock` 变为兼容视图 |
| 列 | 原列全部保留；`product_id CHAR(36) NOT NULL`（在 `product_code` 后）；`product_code VARCHAR(80) NOT NULL` 保留为历史别名 |
| 主键 | `(warehouse_code, owner_code, product_id, source_del_flag)` |
| 唯一键 | `stock_source_id(source_id)`（保留）、`stock_aggregate_code_uq(warehouse_code, owner_code, product_code, source_del_flag)`（新增；与主键等价，用于旧键读写、回退安全与别名一致性） |
| 外键 | 保留 `stock_owner_fk`；**不新增 stock 的 `(owner_code,product_id)` 复合外键**（见 §3.8：行层/桶层已由 044 保证商品属货主，聚合层沿用历史无 product FK 的形状，保住 G1 多货主守卫的可测性） |
| 索引 | FK 索引 `owner_code`、`stock_aggregate_code_uq`、`stock_rough_area_idx`；`product_code` 旧索引按克隆库实际清单去重，不重复建 |
| 约束 | `packages/weight_tonnes >= 0`、`source_del_flag IN (0,1)` 全部保留；不新增业务 CHECK |

不在 `product_code` 上重建 FK：003 已删除该 FK，别名一致性由「`code` 全局唯一 + 双唯一键 + 应用层映射」保证；重建 FK 只会增加删/改商品编码时的误拒面，且新复合 FK 已覆盖货主-商品归属。

**历史例外 `stock_legacy`（t4 F1 / 2026-12-05）**：只收「`source_del_flag=1` 且 `packages=0` 且 `weight_tonnes=0` 且商品无法解析」的存量行；列 = 050 前 `stock` 的 **11 个原列**（原值）+ `product_id CHAR(36) NULL`（恒 NULL，仅用于 UNION 视图类型对齐）+ `legacy_reason`/`migrated_at`；主键沿用旧库存键，`source_id` 唯一。**不建占位商品、不猜商品**。活行或非零无法解析仍 fail closed。

### 3.3 up 步骤（DDL 草图）

```sql
SET SESSION lock_wait_timeout=5;

-- 0) 历史例外：只把「软删且 0/0 且商品无法解析」的行复制到 stock_legacy 后从 stock 删除
CREATE TABLE stock_legacy (... 11 个原列 + product_id NULL + legacy_reason + migrated_at ...);
INSERT INTO stock_legacy(...)
SELECT ..., '050:soft-deleted zero unresolved product', UTC_TIMESTAMP(3)
FROM stock s LEFT JOIN master_products p ON p.code=s.product_code
WHERE p.id IS NULL AND s.source_del_flag=1 AND s.packages=0 AND s.weight_tonnes=0;
DELETE FROM stock WHERE (warehouse_code,owner_code,product_code,source_del_flag) IN
  (SELECT warehouse_code,owner_code,product_code,source_del_flag FROM stock_legacy);

-- 1) 影子列 + 回填（preflight 已保证剩余行都能解析）
ALTER TABLE stock ADD COLUMN product_id CHAR(36) NULL AFTER product_code;
UPDATE stock s JOIN master_products p ON p.code = s.product_code
  SET s.product_id = p.id WHERE s.product_id IS NULL;

-- 2) 收紧 + 新键（product_code 保留等价唯一键，供旧键读写与 down 还原）
ALTER TABLE stock
  MODIFY COLUMN product_id CHAR(36) NOT NULL,
  ADD UNIQUE KEY stock_aggregate_code_uq(warehouse_code, owner_code, product_code, source_del_flag),
  DROP PRIMARY KEY,
  ADD PRIMARY KEY(warehouse_code, owner_code, product_id, source_del_flag);

-- 3) 改名 + 读模型兼容视图：aggregate 只含可解析行；视图 UNION legacy，保留历史行与总行数
RENAME TABLE stock TO stock_aggregate;
CREATE SQL SECURITY INVOKER VIEW stock AS
  SELECT warehouse_code, owner_code, product_code, product_id, packages, weight_tonnes,
         source_id, source_del_flag, source_row_json,
         rough_area, packaging_trait, rough_location_updated_at
  FROM stock_aggregate
  UNION ALL
  SELECT warehouse_code, owner_code, product_code, product_id, packages, weight_tonnes,
         source_id, source_del_flag, source_row_json,
         rough_area, packaging_trait, rough_location_updated_at
  FROM stock_legacy;
```

要求：

- 单一 `ALTER` 内完成收紧/加键/换主键，失败整条 DDL 回滚、表名不变；`RENAME` 与 `CREATE VIEW` 在 DDL 之后，失败时 050 状态 `applying`，由 `migrate.ts` 的「已变更或中断，须检查后恢复」拦下，不允许半套上线；
- **UNION 视图只能 TEMPTABLE**（MySQL 不支持 UNION + MERGE）；读路径语义不变，但每次查询会物化结果集，是 P3-1 过渡期的已知性能代价，P3-2 `StockBalance` 接管读后删除视图；
- 若克隆库已有 `product_code` 旧索引/重名索引，t2 按实际清单调整（可保留、可显式 `DROP INDEX`，但 down 必须还原到 050 前的清单）；
- 视图列清单**显式**书写（`SELECT *` 在 MySQL 创建时即固化，不要依赖未来列自动出现）。

### 3.4 回填规则（存量 + 生产口径）

1. 映射源：`master_products.code = stock.product_code`（`code` 是 PK、全局唯一，044 对单据行用同一映射）；
2. 不改任何数量、`source_id`、`source_del_flag`、`source_row_json`、粗位置列；
3. 历史例外：**仅** `source_del_flag=1 AND packages=0 AND weight_tonnes=0 AND 商品无法解析` 的行允许移入 `stock_legacy`（原列原值 + 原因/时间），不建占位商品；**活行或非零无法解析行**由 preflight 拒绝并列出最多 20 条（仓库/货主/商品/flag/包/吨），修复后重跑；
4. 断言 `product.owner_code = stock.owner_code`——正常数据必然一致（032 全部归默认货主、034 商品同批归默认货主，之后新行由 044 复合外键保证）；不一致同样拒绝；
5. **生产/样本库回填**：本批只在临时/克隆库演练。是否应用到 `maozhi_dev_sample`/预览/生产库，按 `MULTI_OWNER_SPEC` §14.11 另立备份+指纹+用户确认，不得在本批默认执行，也不得用「克隆已迁移」代替应用记录。

### 3.5 迁移前置守卫（`apps/api/src/db/aggregate-key-migration.ts`）

`preflightAggregateKey(connection)`（`migrate.ts` 在写 `applying` 前调用）：

| 守卫 | 失败文案（中文） |
|---|---|
| `information_schema.TABLES` 中 `stock` 必须是 `BASE TABLE`（不是视图），且 `product_id` 列不存在 | 聚合库存表结构不符合 050 前置 |
| `stock s LEFT JOIN master_products p ON p.code=s.product_code WHERE p.id IS NULL AND NOT (s.source_del_flag=1 AND s.packages=0 AND s.weight_tonnes=0)` 为 0（此时 `product_id` 列尚未创建，守卫不得引用它） | 存在不能迁移的无法解析库存行（仅允许软删且 0/0 的历史行移入 `stock_legacy`），禁止迁移（列出前 20 条） |
| `p.owner_code <> s.owner_code` 为 0 | 库存行货主与商品货主不一致，禁止迁移 |
| `(warehouse_code,owner_code,product_code,source_del_flag)` 重复为 0（防御） | 聚合库存旧键重复，禁止迁移 |
| （050 不建 stock 复合外键，故不再校验该唯一键；行/桶层 FK 由 044 保证） | — |

### 3.6 down 设计

顺序：守卫 → `DROP VIEW IF EXISTS stock` → 删索引/列/主键 → 改名回 `stock` → **把 `stock_legacy` 行原样插回 `stock`** → 删除 `stock_legacy`。

```sql
-- 守卫由 migrate.ts 的 guardAggregateKeyDown 先行：
--   ①stock_aggregate 的 product_id 全部非空且可解析；
--   ②JOIN master_products 后与 stock_legacy 合并不出现重复旧键/source_id；
--   ③stock_legacy 行均为「软删且 0/0」；
--   ④stock 视图同时引用 stock_aggregate 与 stock_legacy、列类型与基表一致。
DROP VIEW IF EXISTS stock;
ALTER TABLE stock_aggregate
  DROP PRIMARY KEY,
  DROP INDEX stock_aggregate_code_uq,
  DROP COLUMN product_id,
  ADD PRIMARY KEY(warehouse_code, owner_code, product_code, source_del_flag);
RENAME TABLE stock_aggregate TO stock;
INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_id,
  source_del_flag,source_row_json,rough_area,packaging_trait,rough_location_updated_at)
SELECT ... FROM stock_legacy;
DROP TABLE stock_legacy;
```

- 列/主键调整保持「先删后加」的显式顺序。

- **数据还原**：`stock_legacy` 行按原列原值插回 `stock`，逐行指纹精确还原；可解析行只回结构，数量/软删/来源原样保留（`code ↔ id` 1:1）；
- **已接受差异**：索引物理名（`stock_aggregate_code_uq` 消失，旧 PK 重建为 PRIMARY）、`stock` 视图消失、`owners`/商品数据不动；演练报告逐项写明；
- **拒绝条件**：无法解析的 `product_id`、legacy 非「软删且 0/0」、旧键/source_id 冲突、视图被改写、050 状态不完整（`applying`/`reverting`）——命中即拒绝并保持原结构。

### 3.7 不改清单

`stock_journal`（045 的层/桶键列与聚合历史行 NULL 保持）、`stock_buckets`、044–049、`stocktake_*`、`cycle_count_*`、`inventory_operations`/`operation_log`/`idempotent_commands`、`master_products` 结构、报表/工作台/库存页查询口径与响应字段。

回退顺序依赖 `migrate.ts` 的逆序：049/003/032 的 down 仍写 `ALTER TABLE stock …`，必须先回退 050（视图删除、表名还原）后才能执行；不得跳过 050 直接回退更早迁移。

### 3.8 实现口径调整（2026-12-05，t2；不扩大范围）

- **不新增 stock 的 `(owner_code, product_id)` 复合外键**：t1 草案有该 FK，但 044 已对单据行/桶层建立「商品属货主」复合外键，聚合库存由这些写入派生；再加 FK 会在 050 前置把「历史跨货主库存行」全部拒绝，并让 G1/多货主守卫失去可构造的测试数据（`owner-p1-3`、`stocktake-owner-guard` 用历史形状验证 422）。因此 050 只加 `product_id` 列/主键/等价唯一键；up 前置仍拒绝「无法解析商品」与「行货主与商品货主不一致」，防止带病迁移。
- **写入路径**：`requireInventoryProduct` 返回商品 `id`；`balances()` 把 `productId` 附到 `PostedChange`；盘点/发现行/循环盘点的批量 INSERT 通过 JOIN `master_products` 取 `id`。锁读全部指向 `stock_aggregate`。
- **夹具**：`scripts/stock-fixture.ts` 按 `SHOW COLUMNS FROM stock` 探测 `owner_code`/`product_id`/`source_del_flag`/`source_row_json`/`rough_area`，旧 `through<050` 库继续写 `stock`，新库写 `stock_aggregate` 并解析 `product_id`；`SRC-MISSING` 对抗夹具用匿名 `product_id` 保留「未识别来源」历史形状。
- **迁移链测试**：从全量 schema 回退的序列各加一次 `migrateDown(...) // 050`；使用 `rewindTo()` 的测试自动包含 050，无需改动。
- **t6 修 t4 F1（2026-12-05）**：历史库存在「软删 0/0 且商品无法解析」行（preview `WH001/S0001/P001`），原 preflight 会整体拒绝 050。改为先把这类行移入 `stock_legacy`（原列原值 + 原因/时间，不建占位商品）再从 `stock` 删除；`stock` 视图改为 `stock_aggregate UNION ALL stock_legacy`，总行数/旧读保留；down 先校验再原样插回 `stock`。UNION 视图只能 TEMPTABLE，已登记为过渡期性能代价。

## 4. 读模型兼容与兼容视图

### 4.1 决策：53 处读 SQL 走兼容视图 `stock`

- 直接机械改名 53 处读 SQL + 13 个验收 SQL 风险大且会触碰报表/盘点/备份口径；建兼容视图可让**现有读模型零改动**，同时让写路径显式迁移到新键；
- 仓库已有同一模式先例：006 把 `scan_catalog` 改名归档后建 `scan_catalog` 兼容视图，`maintenance/baseline-tables.ts` 已支持视图指纹（无主键时按全列 OFFSET 读取、`SHOW CREATE` 取 `Create View`）；
- 因需保留历史例外行，视图必须 `stock_aggregate UNION ALL stock_legacy`；MySQL 对 UNION 视图只能 `TEMPTABLE`（不支持 MERGE），每次读会物化结果集。P3-1 接受该过渡成本（样本 127 行；P3-2 `StockBalance` 接管读后删除视图），不新增第二事实来源。

### 4.2 视图语义与限制

| 项 | 规则 |
|---|---|
| 读 | 现有 `FROM/JOIN stock` 全部继续可用；列与基表一致（含 `product_id`，历史行 NULL），`SELECT *` 只多一列、按名取值不受影响；UNION 视图为 TEMPTABLE |
| 写 | **视图不可写**（TEMPTABLE）：产品代码与测试夹具一律 `INSERT/UPDATE/DELETE stock_aggregate`；写入同时写 `product_code`/`product_id`。`product_id NOT NULL` 使漏改写入显式报错，不会静默写入半套身份 |
| 锁 | 写路径的 `SELECT … FOR UPDATE` 一律指向 `stock_aggregate`，不依赖视图的加锁行为；迁移演练仍要验证一次视图 `FOR UPDATE` 的基表加锁可复现（仅作记录，不作为写路径依赖） |
| 语义 | 视图不是第二事实来源：不建触发器、不复制数据、不做层/货主推断；`stock` 与 `stock_aggregate` 永远同源 |
| 生命周期 | P3-1 保留；**P3-2 由 `StockBalance` 接管读后删除视图**（届时取当时下一个迁移号，或并入 P3-2 迁移），删除前不得新增 `FROM stock` 读引用；P5 前必须移除。删除视图时 `stock_legacy` **保留为只读历史表**（不并入 `stock_aggregate`、不删除、不参与日常可用量），其归档/删除须另行立项并按会计留存与用户确认执行 |

### 4.3 谁必须改（写路径，t2）

| 文件 | 语句 | 改法 |
|---|---|---|
| `features/inventory/posting.ts` | 读 `SELECT … FROM stock … FOR UPDATE`；`INSERT INTO stock … ON DUPLICATE KEY UPDATE` | 改 `stock_aggregate`；`requireInventoryProduct` 返回商品 `id`，`balances()` 把 `productId` 附到 `PostedChange`，INSERT 同时写两列 |
| `features/stocktake/posting.ts` | 同款锁定读 + `INSERT` | 同上 |
| `features/inventory/discovery-posting.ts` | `INSERT` | 同上 |
| `features/cycle-count/post.ts` | `UPDATE` + `INSERT` | `UPDATE stock_aggregate`；INSERT 补 `product_id` |
| `features/stock/bucket-switch/promote.ts` | 校验读 + `UPDATE stock SET packages=0` | 改 `stock_aggregate` |
| `features/stock/bucket-switch/{shared,cells,runs}.ts` | 锁定读/校验读 | 改 `stock_aggregate` |
| `features/stock/rough-location/service.ts` | 锁定读 + `UPDATE stock SET rough_*` | 改 `stock_aggregate`（仍按 owner+product_code+flag 定位，`product_id` 由列已有值不变） |
| `features/stocktake/{owner-guard,discovery-validation}.ts` | 写入事务内的货主解析/发现行守卫 | 改 `stock_aggregate`（读口径不变，只换表名） |

要求：不改数量/负库存/幂等/审计/归属日/关账/盘点锁仓/切换守卫逻辑；不新增业务字段；`product_code` 与 `product_id` 必须同时写，且两者映射由 `master_products.code` 校验（不一致 409/422 中文）。

### 4.4 谁不改

- 纯读路径（`stock/balance.ts`、`web-lists/stock.ts`、`reports/*`、`workbench/*`、`master-data/references.ts`、`document-lifecycle/proof.ts`、`notifications/*`、`maintenance/baseline.ts`、`stocktake/{create,preview}.ts`、`cycle-count/{create,preview}.ts` 等）继续读视图 `stock`；
- 13 个 `scripts/sql/verify-*.sql` 与 E2E 的只读 SQL 不改（视图承接）；
- 所有 API 响应/排序/合计不变；`/stock`、`/web/lists/stock`、报表、导出、看板字段不变。

### 4.5 只读脚本/诊断例外

- `scripts/b6i/plans.ts` 的 `SHOW INDEX FROM stock` 与 `FORCE INDEX(stock_product_fk)` 指向物理表/旧索引：**改为 `stock_aggregate` 并按 050 后索引清单更新**（诊断脚本，不参与门禁）；
- `scripts/verify-posting-compatibility.ts`、`scripts/owner-base-checks.ts` 等只读 `SELECT` 保持（视图可用）；
- `scripts/*fixture*.ts` 的 `INSERT INTO stock` 必须补 `product_id`（见 §5.5）。

## 5. 种子、夹具与测试影响

### 5.1 `apps/api/src/db` 种子

- `seed-test.ts`：沿用现有版本分支（`ownerBase`/`lineIdentity`），新增 `aggregateIdentity = SHOW COLUMNS FROM stock LIKE 'product_id'`；有列时写 `INSERT INTO stock_aggregate(…, product_code, product_id, …)`（`product_id` 取刚插入商品的 `id`），无列时保留旧 SQL——保证 `through<050` 的旧库测试仍可播种；
- `seed-history.ts`（样例 CSV 导入）：按同样列探测分支；有 `product_id` 时用 `INSERT … SELECT id FROM master_products WHERE code=?` 子查询，无列时走旧 SQL；导入前后库存指纹必须相等（不新增/不丢行）。

### 5.2 API 测试 21 条 `INSERT INTO stock`

- 最新 schema 的测试（`fixture()` 全量迁移）直接改 `stock_aggregate` 并补 `product_id`；
- **跑在旧 `through` schema 的测试必须版本分支**：已确认 `master-migration.test.ts`（through 011，且无 owner）、`owner-p1-3.test.ts`（through 032）、`switchFixture(047)`、`exportFixture(037)`、`discoveryFixture`/`handoff.test` 等；统一在 `scripts/stock-fixture.ts` 提供 `insertStockCell/insertStockRows`（探测 `product_id`/`owner_code` 列后二选一 SQL），上述文件改用它，避免 21 处各写分支；
- 迁移链测试：从全量 schema（含 050）开始回退的序列，在**每段序列开头各加一次** `await migrateDown(db); // 050 聚合改名`，注释与断言顺延；仅用 `through<050` 建库再回退的文件不涉及；`rewindTo()` 不受影响；`schema_migrations` 计数/最新号断言（如 `master-import-migration.test.ts:50`、`p3-0e-migration.test.ts:49`）确认无写死 049；
- `owner-base.test.ts:117` 的 `information_schema.STATISTICS` 主键断言从 `table_name='stock'` 改 `'stock_aggregate'`（视图无索引）；
- `p3-0e-migration.test.ts` 的 `SHOW COLUMNS FROM stock` 走视图仍返回列，不改；其 down 序列需加 050 一步。

### 5.3 E2E 夹具（最新 schema）

7 处写入补 `product_id`（`(SELECT id FROM master_products WHERE code=?)`）：`inventory-helpers.ts`、`stocktake-helpers.ts`、`bucket-switch.spec.ts`、`cycle-count.spec.ts`、`outbound-bucket-ui.spec.ts`、`stock-movements.spec.ts`、`stock-rough-location.spec.ts`。只读 SQL（`SELECT … FROM stock`、`SELECT * FROM stock` 前后比较）不改，列多一列不影响断言。

### 5.4 迁移/备份测试

- 050 迁移测试新建 `apps/api/tests/stock-aggregate-migration.test.ts`：up/结构/回填/down/再 up/**历史 P001 形状（移入 stock_legacy、视图 UNION 行数保留、down 逐行原样恢复）**/guard 拒绝（活行/非零无法解析、非基础表、product_id 已存在、down 旧键重复/legacy 非 0/0/身份不一致/视图改写）/逐行指纹；
- `maintenance` 备份基线：视图会出现在 `information_schema.TABLES` 列表且指纹走视图分支（已有 `scan_catalog` 先例）——备份/恢复核验断言若写死表集合或索引，需按 050 后清单更新；`restore-physical-stock.test.ts` 的 `SELECT … FROM stock` 保持可用。

### 5.5 `scripts/` 造数与诊断

约 12 处 `INSERT INTO stock`（`e2e-list-fixtures`、`e2e-source-fixtures`、`report-*fixtures`、`b6i/*`、`b6b/stock-diagnostic` 等）补 `product_id`；仅对最新 schema 的脚本可直接写 `stock_aggregate`，对可能运行于旧库的脚本用列探测分支。`b6i/plans.ts` 的 `SHOW INDEX FROM stock` 改 `stock_aggregate`。

## 6. 历史验证与验收（迁移批）

### 6.1 迁移前基线（克隆库）

1. 备份 + `schema_migrations` 状态；2. `SHOW CREATE TABLE stock` 与 `SHOW INDEX FROM stock` 原文快照；3. 数据指纹：行数、`SUM(packages)`、`SUM(weight_tonnes)`、按 `(warehouse,owner,product_code,source_del_flag)` 的**逐行 JSON 哈希**（12 个旧列）、`stock_journal` 行数与内容哈希、`stock_buckets` 行数；4. 记录无法解析商品行，并区分「软删 0/0（可移入 legacy）」与「活行/非零（必须为 0）」。

### 6.2 up 后校验（全部必须为 0/相等）

迁移前把逐行包/吨与汇总写入临时快照表 `stock_snapshot_before`（会话临时表或演练库内普通表，迁移后比对再删；不进入产品结构、不写入样本库），并把汇总指纹同时导出到 `.local/evidence/`。

```sql
-- 身份完整、键一致、无重复
SELECT COUNT(*) AS null_pid FROM stock_aggregate WHERE product_id IS NULL;
SELECT COUNT(*) AS null_code FROM stock_aggregate WHERE product_code IS NULL;
SELECT COUNT(*) AS duplicate_key FROM (
  SELECT 1 FROM stock_aggregate GROUP BY warehouse_code,owner_code,product_id,source_del_flag HAVING COUNT(*)>1) d;
SELECT COUNT(*) AS code_mismatch FROM stock_aggregate s
  JOIN master_products p ON p.code=s.product_code WHERE p.id<>s.product_id;
SELECT COUNT(*) AS legacy_invalid FROM stock_legacy
  WHERE NOT (source_del_flag=1 AND packages=0 AND weight_tonnes=0);

-- 库存零变化（与迁移前快照比对）
SELECT COUNT(*) AS rows_changed FROM stock_aggregate s
  LEFT JOIN stock_snapshot_before b USING (warehouse_code,owner_code,product_code,source_del_flag)
  WHERE b.product_code IS NULL OR b.packages<>s.packages OR b.weight_tonnes<>s.weight_tonnes;
SELECT COUNT(*) AS lost_rows FROM stock_snapshot_before b
  LEFT JOIN stock_aggregate s USING (warehouse_code,owner_code,product_code,source_del_flag)
  WHERE s.product_code IS NULL;

-- 视图 = aggregate + legacy（行数/包/吨/逐行哈希）
SELECT (SELECT COUNT(*) FROM stock) AS view_rows,
       (SELECT COUNT(*) FROM stock_aggregate) AS aggregate_rows,
       (SELECT COUNT(*) FROM stock_legacy) AS legacy_rows,
       (SELECT COALESCE(SUM(packages),0) FROM stock) AS view_packages,
       (SELECT COALESCE(SUM(weight_tonnes),0) FROM stock) AS view_tonnes;

-- 流水/桶/单据不变（与迁移前相等）
SELECT COUNT(*), COALESCE(SUM(packages_delta),0), COALESCE(SUM(tonnes_delta),0) FROM stock_journal;
```

### 6.3 down / 再 up 演练

- up → 校验 → down（结构回到 050 前：列/主键/索引/FK 逐项一致、视图消失、`stock_legacy` 行原样回到 `stock`、**逐行 JSON 指纹与 up 前精确一致**）→ 再 up（结构与 down 前一致）；任一步差非 0 即停线；
- 拒绝演练：构造无法解析的 `product_id`/down 旧键重复/legacy 非 0/0/视图改写（在临时副本），确认守卫拒绝且结构未变；构造活行/非零无法解析商品/货主不一致的库存行，确认 up 前置拒绝且零结构变化。

### 6.4 预览/样本/生产边界

- 本批不写 `maozhi_dev_sample`、不应用预览库、不连生产；应用须单独立项（备份+指纹+用户确认）；
- 报告里分别写「代码完成 / 单测通过 / 构建通过 / 克隆演练 / 预览应用 / 生产验收」，不得互相替代。

### 6.5 验收清单（对照 `MULTI_OWNER_SPEC` §14.8/§16.2）

| 项 | 期望 |
|---|---|
| 逐仓逐货主逐商品包/吨差 | 0（含零余额与软删行） |
| `stock` 行数 / `SUM` | 迁移前后相等（样本参考：预览克隆 127 行 / 4637 包 / 1393.1562 吨，来自团队只读指纹记录） |
| `product_id` 空值 / 无法解析 / 货主不一致 / legacy 非 0/0 | 0 / 0 / 0 / 0 |
| `stock_journal` 行数与内容、`stock_buckets` | 不变（样本参考：journal 846、bucket 0） |
| 视图与 aggregate+legacy | 行数 = aggregate 行数 + legacy 行数；包/吨/逐行哈希与迁移前一致 |
| up/down/再 up | 结构一致、数据指纹一致、拒绝条件生效 |
| 业务回归 | 入/出库确认、撤销、更正、调整、盘点、循环盘点、切换、粗位置、备份基线、恢复核验定向单测全绿；受影响 E2E 通过 |

## 7. 风险与停线条件

| # | 风险 | 缓解 | 停线 |
|---|---|---|---|
| R1 | 漏改写入走视图，出现半套身份 | `product_id NOT NULL` 快速失败；全量 `grep` 写语句清单；单测覆盖确认/撤销/更正/调整/盘点/切换 | 任一写路径仍 `INTO stock` 或写入 NULL `product_id` |
| R2 | 读 SQL 因 UNION 视图变慢 | UNION 只能 TEMPTABLE；对库存列表/报表/备份热点测时；必要时把热点读改 `stock_aggregate`（不改口径），P3-2 删除视图 | p95 超 `MULTI_OWNER_SPEC` §16.5 且未定性 |
| R3 | 回填错挂商品 | `code` 为 PK 的 1:1 映射 + 货主一致守卫 + 逐行指纹 + down 可逆 | 任一无法解析/货主不一致 |
| R4 | 兼容视图被当成第二来源 | 不建触发器/不复制数据/禁止写入；`P3-2` 负责删除并登记 | 出现视图专属写逻辑或视图与基表不一致 |
| R5 | 迁移链测试大面积失效 | 统一加 050 一步、`rewindTo` 不动、先跑 down 链单测再跑全量 | down 链/结构断言失败未定性 |
| R6 | 备份/恢复把视图当表 | 沿用 `baseline-tables.ts` 视图分支；备份/恢复核验更新断言并演练 | 恢复核验差异未说明 |
| R7 | 旧库（through<050）测试/脚本失败 | `stock-fixture` 列探测分支 + 种子版本分支 | 旧库失败被当成新库问题或跳过 |
| R8 | 范围蔓延（顺手改报表/桶层/StockBalance） | 本规格不做清单；发现必须扩大时停下报告 | 触碰 044–049/`stock_journal`/报表口径 |
| R9 | 历史例外被扩大成「任意无法解析行都放过」 | 只允许软删 0/0；活行/非零仍 fail closed；legacy 行带原因/时间，down 原样恢复；单测覆盖四类拒绝 | 任一活行/非零无法解析被迁走或 legacy 被改写 |

## 8. 交付拆分与交接

| 步骤 | 内容 | 产出 |
|---|---|---|
| t1（本文件） | 本批理解、F2 修复设计、050 up/down/回填/视图设计、读模型兼容、回滚与历史验证、风险与边界 | `P3_1_SPEC.md`、`DECISION_LOG` P31-1…12、计划/README |
| t2 | F2 修复独立提交 → 050 SQL + 迁移注册/守卫 → 8 条写路径 + 种子/夹具/E2E + 050 迁移测试（**已完成 2026-12-05**：L0/build exit 0；迁移链 938 例 933 pass，5 个 B8a 失败修复后四文件重跑 10/10；定向写路径 23/23；新测试 5/5；未应用任何库） | 代码与单测；克隆库 up/down 记录 |
| t3 | 独立验证：F2 多货主、050 结构/回填/视图/锁定读、写路径回归、旧库 fail closed、备份/恢复 | 验证记录 |
| t4 | 独立评审（规格符合性、范围、回退/证据、无自审批） | verdict |
| t5 | 收口：验收记录、L2、L3（完整 test/E2E 各一次，主/目录分别记录）、FL 台账 | `archive/acceptance/P3_1_ACCEPTANCE.md` |
| t6 | 修 t4 F1：`stock_legacy` 分流 + UNION 视图 + down 原样恢复 + 历史形状测试 + F2/F3/F4 低项；preview 新鲜克隆 up/down/再 up 证据 | 新 SHA 交 t7 |

规则：分支自 `16c9654d`、不回补；未合并前不得写「已合并」；不得写成「双层库存可用」（P3-2 仍未完成）；合并/推送需用户明确批准。

## 9. 文档与台账落点

- 本文件：P3-1 设计与边界；
- `DECISION_LOG`：P31-1…15（迁移号 050、F2 先行、改名与双唯一键、`product_id` 回填、兼容视图与生命周期、写路径、down 守卫、测试/夹具、历史验证、范围与交付拆分、t6 历史例外）；
- `IMPLEMENTATION_PLAN` P3-1 行：050 已创建/已注册，链接本文件；
- `docs/README.md`：登记本文件；
- `MULTI_OWNER_SPEC` §5.3/§14.1：口径已存在，本批不重复定义、不回改；
- `.dsh`：本批 t1 纯设计，不改代码/结构，暂不更新；t2 落地后由实现批按差异更新 `features/inventory.md`。

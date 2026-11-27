# P1-1 货主底座与迁移 032 规格（P1_1_OWNER_BASE_SPEC）

> 状态：**文档就绪（2026-11-27），实现未开始**。本文件只把 [MULTI_OWNER_SPEC](MULTI_OWNER_SPEC.md) §14 与 P1-1 批次落成可执行的迁移规格；不改代码、不建 032 文件、不动数据库。开工前须按 `AGENTS.md` 只读核对实际最高迁移号（本文件核对时最高 `031_inbound_line_evidence`，下一号 `032`）。
>
> 来源与权威：`MULTI_OWNER_SPEC` §2/§4/§14/§15/§18（用户 2026-11-27 确认）；`AGENTS.md` 红线；`docs/DOMAIN_RULES.md`；`docs/MASTER_DATA_SPEC.md`；`docs/NUMBERING_SPEC.md`；实测迁移 `001`–`031` 的表结构；`apps/api/src/db/migrate.ts` 的迁移驱动事实。冲突时：`AGENTS.md` → `DOMAIN_RULES` → `MULTI_OWNER_SPEC`（业务口径）→ 本文件（032 落地细节）。
>
> 本文件登记 5 条落地口径澄清（§2.4 货主表主键列名、§3.4 `stock` 主键含货主、§5.2 联系人回退口径、§5.4 计数器不回退、§6.3 出库历史名称），都写在 `DECISION_LOG.md`「多货主 P1 文档就绪与 032 交付口径（生效）」；实施时不得自行改成别的做法。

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
6. 迁移验收 SQL、克隆库 up/down 演练与回填报告。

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
| 最高迁移 `031_inbound_line_evidence`，032 未启用 | `apps/api/migrations/` |
| 迁移按 `;` 拆分逐条执行，`multipleStatements: false`，**不能用 `DELIMITER`、存储过程、事件**；同一连接内可用会话变量，但优先用集合式 SQL | `apps/api/src/db/migrate.ts` `statements()`；`apps/api/src/db/mysql.ts` |
| 032 必须同时登记到 `migrate.ts` 的 `migrations` 常量数组，否则 `migrateUp` 不会执行；`guardedTables` 用于"表非空即拒绝回退"，032 的表永远非空，因此改用**专用 down 守卫函数** | `migrate.ts` `migrations`/`migrateDown` |
| up 前写入 `schema_migrations(state='applying')`，成功后 `applied`；down 前 `reverting`，成功后删行；SQL 内容变更会使 checksum 不匹配并报错 | `migrate.ts` |
| 迁移内可 `SET SESSION lock_wait_timeout=5`（017 先例），不要改全局 | `017_document_extra_fields.up.sql` |

### 2.2 表结构事实

| 表 | 事实 |
|---|---|
| `master_suppliers`（002/003/012/014/022） | 主键列 **`code`**；`name`、`active TINYINT(1)`、`created_at`、`updated_at`、`source_del_flag`、`source_row_json`、`memo`、`legacy_code`、`search_text` + `master_suppliers_search_text` 索引 |
| `inbound_receipts`（002/003/008/011/012/017/030/031） | `supplier_code VARCHAR(80) NOT NULL` + FK→`master_suppliers(code)`（隐式名 `inbound_receipts_ibfk_1`）；`supplier_name_snapshot`；`posting_state IN ('legacy','pending','confirmed','reversed','voided')`；已有 `business_date`、`bill_type`、`container_no`、`delivery_no`、`vehicle_id`/`vehicle_no`、`contact_id`、`warehouse_name_snapshot`、`snapshot_origin`/`snapshot_captured_at` |
| `party_contacts`（012） | `party_type VARCHAR(16) CHECK IN ('customer','supplier')`（隐式名 `party_contacts_chk_1`）；`customer_code`、`supplier_code` 恰一非空（`contact_owner` CHECK）；**已有生成列 `owner_code=COALESCE(customer_code,supplier_code)` STORED**；`UNIQUE contact_owner_key(id,party_type,owner_code)`、`INDEX contact_owner_list(party_type,owner_code,active,id)`；两个 FK（隐式名 `party_contacts_ibfk_1`/`_2`） |
| `party_contact_defaults`（012） | 列 `party_type`、`party_code`、`contact_id`；PK `(party_type,party_code)`；FK `(contact_id,party_type,party_code)→party_contacts(id,party_type,owner_code)`（隐式名 `party_contact_defaults_ibfk_1`）；**没有 `supplier_code` 列** |
| `outbound_orders`（001/002/003/008/010/011/012/016/017/019） | **没有任何供应商/货主列**；`customer_code` 可空；`status`、`business_date`、`bill_type`、`container_no`、`scan_closed_at`、短关四列、`warehouse_name_snapshot`、`contact_id`、`vehicle_id` 等 |
| `stock`（001/003） | 列 `warehouse_code`、`product_code`、`packages`、`weight_tonnes`、`source_id`、`source_del_flag`、`source_row_json`；PK `(warehouse_code,product_code,source_del_flag)`；`UNIQUE stock_source_id(source_id)`；包/吨 CHECK `>=0` |
| `stock_journal`（001/002/003/008/011/016/031） | `order_id` 可空、`inbound_receipt_id` 可空、`correction_id`、`source_line_id`、`warehouse_code`、`product_code`、`packages_delta`、`tonnes_delta DECIMAL(12,4)`、`INDEX journal_cell_sequence(warehouse_code,product_code,source_del_flag,id)` 等；003 已删除"同一单据同一商品唯一流水" |
| `outbound_shipments`/`outbound_shipment_lines` | 无货主列；货主由订单推导，032 不改 |
| `scan_facts`/`scan_fact_context`/条码目录/盘点/自定义字段 | 032 **不改**，按 §1.2 归属后续阶段 |
| `sample_marks` | **当前不存在**，032 不建、不回填（§18 C13） |

### 2.3 代码影响面（P1-1 最小适配，不作为功能开发）

只读核对（`apps/api/src`、`apps/web/src`、`packages/contracts`）：

- 引用 `master_suppliers` / `supplier_code` / `supplier_name_snapshot` / `master/suppliers` 的文件约 16（API）+ 3（Web）+ 1（契约）；集中在 `features/inbound/*`、`features/master-data/*`、`features/web-lists/inbound.ts`、`features/reports/*`、`db/seed*.ts`、`db/migrate.ts`。
- 032 合并后这些引用必须同步改成 `master_owners`/`owner_code`/`owner_name_snapshot`，否则构建与测试直接失败——这属于 **P1-1 的"可合入最小适配"**，不是 P1-2 的功能范围；P1-2 才新增 `/master/owners` 契约、旧别名与新文案。
- `apps/miniapp`、`apps/pda` 零命中，032 不牵动。

### 2.4 口径澄清一：货主表主键列名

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
| `memo`、`legacy_code`、`search_text`、`source_del_flag`、`source_row_json`、`created_at`、`updated_at` | 沿用 | 存量数据不动 |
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
| `inbound_receipts` | `owner_code VARCHAR(80) NOT NULL` FK→`master_owners`；`owner_name_snapshot`（原 `supplier_name_snapshot` 改名，值不动）；`legacy_supplier_code VARCHAR(80) NULL`（原 `supplier_code` 值） | 沿用现有"供货方"选择，字段名改 owner_code；新建必填 |
| `outbound_orders` | `owner_code VARCHAR(80) NULL` FK→`master_owners`；`owner_name_snapshot VARCHAR(200) NULL`；索引 `(owner_code,status,created_at DESC,id DESC)` | 过渡期（P1-1~P1-2）由最小适配写默认货主；**P1-3 迁移 033 收紧 NOT NULL** 并删除回退 |
| `stock` | `owner_code VARCHAR(80) NOT NULL` FK；PK 改为 `(warehouse_code,owner_code,product_code,source_del_flag)` | 由单据货主写入；不改包/吨值与 CHECK |
| `stock_journal` | `owner_code VARCHAR(80) NOT NULL` FK | 由单据/操作货主写入；不改 before/after 与精度 |

> 032 后的临时状态：商品还没有货主（P2-1）、库存表还没改名 `stock_aggregate`（P3-1）、桶层不存在（P3-2）——这是**计划内的中间态**，不得为了"看起来完整"提前建列/建表。

### 3.4 口径澄清二：`stock` 主键包含货主

`MULTI_OWNER_SPEC` §15.1 只说"库存货主列回填"，P3-1 才改名并加 `product_id` 键。但 P1-3 起可建新货主，若 `stock` 主键不含 `owner_code`，两个货主同一仓库同一商品会撞同一行，库存必错。落地口径：

- 032 直接把 `owner_code` 放进 `stock` 主键：`(warehouse_code,owner_code,product_code,source_del_flag)`；
- 与目标键 `(warehouse_code,owner_code,product_id,source_del_flag)` 只差 `product_code→product_id`，P3-1 再换，不返工；
- 加列必须在同一迁移内先回填默认货主、再换主键，顺序见 §4.3。

## 4. 迁移 032 up

### 4.1 步骤清单（顺序不可调）

1. 会话锁等待上限 `lock_wait_timeout=5`；
2. 先摘掉两处指向 `master_suppliers` 的外键（`inbound_receipts.supplier_code`、`party_contacts.supplier_code`）与 `party_contact_defaults`→`party_contacts` 的外键（后者为步骤 6 重建联系人让路），避免依赖 `RENAME TABLE` 自动改写外键；
3. `RENAME TABLE master_suppliers TO master_owners`；
4. `master_owners` 扩列 + 默认唯一约束 + 默认客户 FK + CHECK；搜索索引改名；
5. 取号（`master_code_counters` 的 `S` 计数器 +1）并插入默认货主；
6. 重建 `party_contacts`（生成列/CHECK/索引/FK/行值），再重建 `party_contact_defaults` 行值与 FK；
7. `inbound_receipts`：先落 `legacy_supplier_code`，再改名列，再重建 FK/索引；
8. `outbound_orders`：加列、回填默认货主与名称、建 FK/索引（可空）；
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

-- 4) 取号并建默认货主（号码不复用；已有 S 计数器就 +1）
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

-- 7) 出库单：加货主与名称快照，回填默认货主（可空，033 才收紧）
ALTER TABLE outbound_orders
  ADD COLUMN owner_code VARCHAR(80) NULL AFTER customer_name,
  ADD COLUMN owner_name_snapshot VARCHAR(200) NULL AFTER owner_code;
UPDATE outbound_orders
  SET owner_code=(SELECT code FROM master_owners WHERE is_default=1),
      owner_name_snapshot=(SELECT name FROM master_owners WHERE is_default=1)
  WHERE owner_code IS NULL;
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

down 前必须全部为真，否则抛错（中文原因，格式同 030/031/017）：

| 检查 | SQL（示意） |
|---|---|
| 默认货主仍存在 | `SELECT code FROM master_owners WHERE is_default=1` 有且仅 1 行 |
| 无非默认货主 | `SELECT code FROM master_owners WHERE is_default=0 LIMIT 1` 空 |
| 无业务数据挂非默认货主 | `inbound_receipts`/`outbound_orders`/`stock`/`stock_journal` 中 `owner_code<>(SELECT code FROM master_owners WHERE is_default=1)` 均空 |
| 无 P1-3 之后新增列/表 | 若未来批次已加 `product_id`、`stock_buckets`、`pick_channel` 等，本 down 不负责（先按各自 down 回退） |
| 联系人可机械回退 | 所有 `party_type='owner'` 行的 `owner_ref_code` 均能在 `master_owners` 找到（否则回退会产生孤儿） |

### 5.2 口径澄清三：§14.2 第 12 步「已存在 owner 联系人先拒绝」的落地

`MULTI_OWNER_SPEC` §14.2 第 12 步写"若已存在 `party_type='owner'` 的联系人/默认项，先拒绝；否则逆序恢复"。但**迁移本身就产生 owner 联系人/默认项**（存量送货档案全部改 owner），照字面执行会让 032 永不可回退。落地口径：

- 联系人可**机械映射回退**：`owner_ref_code → supplier_code`、`party_type='owner' → 'supplier'`、恢复生成列 `COALESCE(customer_code,supplier_code)`；
- 因此拒绝条件收窄为"存在**非默认货主**的联系人/默认项、或业务数据挂非默认货主"（见 §5.1），默认货主与存量联系人可安全回退；
- 该澄清已登记台账；若用户要求更严格（例如保留 owner 联系人就拒绝），则该 down 只能在"迁移后未创建任何联系人的空库"演练，须在 P1-5 验收记录中写明，不能假装可回退。

### 5.3 down 顺序（与 up 严格相反）

1. `stock_journal`：`DROP FOREIGN KEY journal_owner_fk`、`DROP COLUMN owner_code`；
2. `stock`：`DROP FOREIGN KEY stock_owner_fk`、`DROP PRIMARY KEY`、`ADD PRIMARY KEY(warehouse_code,product_code,source_del_flag)`、`DROP COLUMN owner_code`；
3. `outbound_orders`：`DROP FOREIGN KEY outbound_owner_fk`、`DROP INDEX outbound_owner_status_created`、`DROP COLUMN owner_name_snapshot`、`DROP COLUMN owner_code`；
4. `inbound_receipts`：`DROP FOREIGN KEY inbound_owner_fk`、`DROP INDEX inbound_owner_created`、`RENAME COLUMN owner_code TO supplier_code`、`RENAME COLUMN owner_name_snapshot TO supplier_name_snapshot`、`DROP COLUMN legacy_supplier_code`（回退即放弃留证，验收记录写明）；
5. `party_contact_defaults`：`DROP FOREIGN KEY`，`UPDATE party_type 'owner'→'supplier'`；
6. `party_contacts`：`DROP UNIQUE KEY contact_owner_key`、`DROP INDEX contact_owner_list`、`DROP CHECK contact_owner`、`DROP CHECK contact_party_type`、`DROP COLUMN owner_code`（生成列）、`ADD COLUMN supplier_code VARCHAR(80) NULL`、`UPDATE supplier_code=owner_ref_code`、`DROP FOREIGN KEY contact_owner_ref_fk`、`DROP COLUMN owner_ref_code`、`UPDATE party_type 'owner'→'supplier'`、恢复旧 `contact_owner` CHECK 与 `party_type IN ('customer','supplier')` CHECK（原 `party_contacts_chk_1`）、生成列 `owner_code=COALESCE(customer_code,supplier_code)`、`UNIQUE contact_owner_key`、`INDEX contact_owner_list`；
7. `DELETE FROM master_owners WHERE is_default=1`（此时无任何 FK 引用）；
8. `master_owners`：`DROP FOREIGN KEY owner_default_customer_fk`、`DROP INDEX owner_default_guard_uq`、`DROP CHECK owner_default_active_chk`、`DROP CHECK owner_preferred_measure_chk`、`DROP CHECK owner_preferred_pick_chk`、删 5 个新列（`default_owner_guard`、`is_default`、`default_customer_code`、`preferred_measure_mode`、`preferred_pick_mode`）、`RENAME INDEX master_owners_search_text TO master_suppliers_search_text`；
9. `RENAME TABLE master_owners TO master_suppliers`；
10. 重建 `inbound_receipts.supplier_code` 与 `party_contacts.supplier_code` 到 `master_suppliers(code)` 的外键（含 `party_contact_defaults` 到 `party_contacts` 的 FK，若步骤 5 已删除）；
11. **不回退 `master_code_counters`**（口径澄清四，见 §5.4）。

### 5.4 口径澄清四：编号计数器不回退

`NUMBERING_SPEC` §3.1 规则 2「流水号全局递增，不复用，删除不回收」。032 down 删除默认货主行，但**不把 `S` 计数器减回去**：

- 回滚后 `master_code_counters.S` 比迁移前大 1，属**已接受差异**，演练报告必须单列这一行（不是"指纹完全一致"）；
- 重跑 up 会得到下一个编号（如 `S0002`）的默认货主，编码变化不影响业务（编码不展示、不参与单据）；
- 想"回滚后完全复原"只能整库恢复备份，不能靠 down 改计数器（会违反不复用规则）。

## 6. 历史单据与名称快照

### 6.1 迁移处理

| 数据 | 处理 |
|---|---|
| 存量入库单 | `owner_code=默认货主`；`legacy_supplier_code=原 supplier_code`；`owner_name_snapshot` 保留原 `supplier_name_snapshot` **值**；单号/业务日期/状态/数量/客户/商品/库位均不改 |
| 存量出库单 | 新增 `owner_code=默认货主`、`owner_name_snapshot=迁移时默认货主名称`；单号/日期/状态/客户/数量不改 |
| 存量发货记录/更正/流水 | 不新增货主列；货主由订单/入库单推导；`stock_journal.owner_code` 回填并与单据一致（校验差异 = 0） |
| 存量聚合库存 | `owner_code=默认货主`；包数/吨数/`source_del_flag`/`source_id` 原值保留；迁移前后逐仓逐品差 0 |
| 存量条码/扫码/盘点 | 032 不加列（P4/P5）；数据不删不改 |
| 存量联系人 | `party_type='owner'`、`owner_ref_code=原 supplier_code`；默认项 `party_type='owner'`、`party_code` 值不变 |

### 6.2 显示口径（P1-3 落地，032 只保证数据可解析）

- 货主列显示「默认货主」（按 `owner_code` 解析现行名称）；入库历史单可另显示「历史名称：X」（X 为原供应商名称快照，措辞不出现"供应商"）；
- 出库历史单没有原供应商证据，**只显示迁移时的名称快照**，不得写成"原供应商"；
- 快照缺失显示「历史未记录」；历史名称只作说明，不参与库存、对账、筛选；
- 列表/筛选/报表按 `owner_code` 分组，不按历史名称拆货主（§14.12）。

### 6.3 口径澄清五：出库历史名称来源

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

### 7.7 回滚演练

1. 克隆库应用 032 → 跑完 §7.1–§7.6 → 记录指纹；
2. `migrateDown` 回退 032 → 结构回到 031 状态（`master_suppliers` 存在、`party_contacts.supplier_code` + 生成列、`stock` 旧主键、`outbound_orders` 无货主列）；
3. 数据与迁移前指纹比对：除 `master_code_counters` 的 `S` 行 +1（§5.4）外必须逐项一致；
4. 拒绝条件验证：故意建一个非默认货主 / 或把一张单挂非默认货主，确认 down 抛「拒绝回退：已有非默认货主或其业务数据」；
5. 演练记录写 `P1_1_ACCEPTANCE.md`（实施批产出，本文件不代写）。

## 8. 禁止项（032 交付红线）

1. 不改任何单号、业务日期、状态、客户、商品、包数、吨数、`source_del_flag`、`source_id`、行号；只加货主与改名；
2. 不删除任何历史行；不物理删除供应商→货主数据；不把默认货主当"临时脏数据"清理；
3. 不改 `S` 前缀、不改编码格式、不重编存量编码；`legacy_code` 语义仍是老 ERP 编码，不得当货主关联列；
4. 不把 `master_products`/`product_batches`/`stock_buckets`/`outbound_pick_selections`/`pick_tasks`/`custom_field_*`/条码/盘点列塞进 032（§1.2）；
5. 不迁移老 ERP 历史单据、不承接未完成单据；032 的"补默认货主"只作用于本系统存量；
6. 不在 032 里做 Web/小程序/PDA 文案与界面，不删旧接口别名（P1-2 才加 owners、阶段 5 才删别名）；
7. 不改 `frozen` 语义、不动库存写链的事务/流水/审计顺序、不改 100g 精度与既有 CHECK；
8. 不 `DROP` `product_code` 历史别名列、不删 `stock.journal_cell_sequence` 等既有索引（换主键时只换主键）；
9. 不用 `DELIMITER`/存储过程/触发器；不在迁移里读 `.local` 文件或外部参数；
10. 不在已迁移库上"补跑/改脚本重跑"；脚本变更必须整库恢复后重来（checksum 会拒绝）。

## 9. 提交拆分与验收门禁

### 9.1 本文档批（已完成，只改文档）

| 提交 | 内容 |
|---|---|
| `docs(agents,domain): 多货主红线与领域规则` | `AGENTS.md`、`DOMAIN_RULES.md` |
| `docs(master,numbering): 货主/SKU/批次/编码` | `MASTER_DATA_SPEC.md`、`NUMBERING_SPEC.md` |
| `docs(log,readme): 台账与索引术语` | `DECISION_LOG.md`、`README.md` |
| `docs(p1): 迁移 032 与 P1 规格` | `P1_1_OWNER_BASE_SPEC.md`（及界面批 `P1_2_OWNER_FILTER_SPEC.md`） |

验证：`git diff --check`；文档内交叉引用可达；无代码/迁移/页面改动（`git status` 只含 `docs/` 与 `AGENTS.md`）。**纯文档批不要求单测/构建/截图**；若 docs 被构建校验覆盖，按实际校验结果记录。

### 9.2 P1-1 实施批（预计 5 笔，开工时按用户确认再定）

| # | 提交 | 内容 | 依赖 |
|---|---|---|---|
| 1 | `feat(db): 032 owner base migration` | `032_owner_base.up.sql`/`.down.sql`；`migrate.ts` 登记迁移 + down 守卫 | 本规格 |
| 2 | `feat(api): adapt owner base` | 最小适配：表名/列名/`party_type`/查询与种子；**REST 契约字段名本笔不变**（现有 `supplierCode` 等映射到 `owner_code` 列），P1-2 才改契约与文档；不新增 `/master/owners`、不改文案 | 1 |
| 3 | `test(api,web): adapt owner base` | 单测夹具、E2E fixture、种子适配；不新增测试框架 | 2 |
| 4 | `chore(scripts): 032 rehearsal & verify` | 迁移前后指纹 + §7 验收 SQL 脚本、克隆库 up/down 演练脚本 | 1 |
| 5 | `docs(acceptance): P1_1_ACCEPTANCE` | 迁移/回填报告、演练记录、已知差异（计数器 +1） | 1–4 |

> 为什么第 2 笔必须在本批：032 改名后 API 立即引用不存在的表，构建/测试会红；把它算进 P1-1 是"可合入最小适配"，P1-2 仍负责契约、别名与文案。

### 9.3 验收门禁（全过才允许应用开发库）

1. 克隆库（库名匹配 `maozhi_(dev|dev_sample|test_*|restore_*)`，独立临时库优先）up/down 各一次；down 拒绝条件验证；
2. §7.1–§7.6 全部 0 或与期望一致；§7.2 指纹逐项相等；`stock` 逐仓逐品差 0（含零余额/软删行）；
3. `npm run test` 全绿、`npm run build` exit 0；涉及的 API/契约/Web 单测与相关 E2E 通过（文档批不跑，实施批必须跑）；
4. 不新增设计 Token、不引入新库/字体、无迁移外代码顺手改；
5. 验收记录区分「代码完成 / 构建通过 / 本地库演练 / 实体设备 / 生产验收」，未做的写未做；
6. 应用开发库前备份 + 指纹；不得写 `maozhi_dev_sample` 以外的库，不得写生产。

### 9.4 开发就绪度（go/no-go）

| 项 | 结论 |
|---|---|
| 业务口径 | **go**：§18 C1/C3/C4/C5/C25–C27 已落到红线与领域规则；Q1–Q22 全关闭 |
| 迁移设计 | **go**：up 顺序、联系人重建、回填、主键、FK 已写到可执行粒度；5 条口径澄清已登记 |
| 回退 | **go（有条件）**：可回退到 031 结构；计数器 +1 为已接受差异；§5.2 口径已登记 |
| 代码影响面 | **go**：约 20 个文件，均为表名/列名/类型适配；P1-1 含"最小适配" |
| 腈纶/品类通用性 | **go**：032 只加货主与批次/等级路径（P2）这类通用仓储维度，不新增旦数/孔数/光泽/色号/生产线/生产厂等腈纶专有列；专有属性一律走自定义字段（§18 C20/C21），换品类不需改 032 结构 |
| 未决 | P1-4 文本含"盘点过滤"，但 `stocktakes.owner_code` 属 P5-2；P1-3 的 033 收紧 NOT NULL 需在 P1-3 开工时再确认（见 §10） |
| 不做 | 生产/实体设备验收、老 ERP 迁移、P2+ 结构，均不在 P1-1 承诺 |

## 10. 风险与待确认

| # | 风险/待确认 | 处理 |
|---|---|---|
| 1 | 隐式约束名与 `SHOW CREATE TABLE` 不一致 → DDL 报错 | 实施第一笔在克隆库 `SHOW CREATE TABLE` 落实名，DDL 用实名；不允许猜 |
| 2 | `stock` 换主键期间锁表 | 合成库数据量小；应用开发库前停写（`AGENTS.md` 预览纪律），必要时先备份 |
| 3 | 默认货主计数器回退差异 | 写入回滚演练报告，已接受（§5.4） |
| 4 | 出库历史名称口径 | 采用迁移时默认货主名称快照；若用户改主意，P1-3 前定稿（§6.3） |
| 5 | P1-4 盘点筛选 | `MULTI_OWNER_SPEC` §15.1 P1-4 文本含"盘点"，但盘点货主列属 P5-2；**待确认**：P1-4 是否只做入库/出库/库存/报表/看板，盘点留 P5-2 并同步修 §15.1 文本；不得在 P1-4 临时加 `stocktakes.owner_code` 而不登记 |
| 6 | 货主编码不展示 vs 编码唯一但名称可重复 | 列表需靠状态/联系人等辨识；重名允许，不允许用编码列救场 |
| 7 | `party_contacts` 旧 CHECK 名 `party_contacts_chk_1` 若在目标库不同 | 由 §4.3「实施注意 1」用 `SHOW CREATE TABLE` 落实名；顺序仍"先删索引/CHECK → 再删列" |
| 8 | 过渡期出库单默认货主回退代码 | 必须在 P1-3 删除并收紧 NOT NULL；P1-1 验收记录写明这是临时口径 |
| 9 | 样本/种子数据 | 032 后 `seed*.ts` 必须写 `master_owners` 与默认货主；不得为新结构造两份主数据 |

## 11. 修订记录

- 2026-11-27：按 `MULTI_OWNER_SPEC` §14 与 P1-1 批次新建本规格；核对 001–031 实际结构（含 012 生成列/CHECK/FK、016 发货、031 证据列），写入 032 up/down、回填、验收 SQL、禁止项、提交拆分与 go/no-go；登记 5 条口径澄清（货主表主键列名、`stock` 主键含货主、outbound 过渡可空、计数器不回退、出库历史名称）。代码与迁移均未实现。

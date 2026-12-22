# P5-2 跨月余量与货主对账单：本批理解 + 054 迁移设计

## R1 生效设计补充（2026-12-20）

- **有效日共享实现**：F02/SR01 抽取共享有效日 SQL/helper（沿用 `outboundTripEffectiveDateSql` 的趟级更正链语义，整单兼容分支只用于 053/054 前的历史已确认趟，不混入 mirror）；确认、月单抽取/覆盖、重述/看板/报表、分析查询统一调用，禁止各消费者各自拼口径。无迁移；旧库按 schema 守卫回退。
- **F07 数据模型**：迁移 068 放宽 `document_correction_lines.correction_line_nonzero`；净零行由服务层校验“行 delta 非零 OR 存在逐桶非零变化且 Σ桶 delta=行 delta”；入库与出库均写行级汇总 + 桶证据；`bucketOnlyLines` 仅兼容历史无行记录；月单/报表过滤零差额行；down 存在零差额行时拒绝回退。
- **F05/F06 设计**：067 新增 `outbound_line_closure_revisions` 追加式修订链并放宽结束量唯一/CHECK；有效结束量按包/吨分别以计划−有效实发重算；结单守卫统一抽取并覆盖 settle/complete/short-close。
- **F09/F10 设计**：原版读取显式 `version=1`（缺失 409 `STATEMENT_ORIGINAL_MISSING`，文案见 `P5_2_SPEC` R1）；读模型双日期字段 `businessDate`+`effectiveBusinessDate`（不写回原表列）；趟/发货/打印新内容与 F02 同源 `outboundTripBusinessDateSql`（含历史整单兼容），订单级 `effectiveBusinessDate` 有已确认趟取最新已确认趟有效日、无确认趟取单据级整单日期更正投影；多趟不互相覆盖、入账事实按趟；历史重印取原版本快照；计费为最终业务验收前置（U-09），不因 R1 或四组 L3 写成已最终验收。
- **详细规则与验收**：见 `P5_2_SPEC` R1 节与 `DECISION_LOG` R1-05/R1-06/R1-09/R1-10/R1-12。

> 状态：2026-12-06 t1 规格/设计，**requirements 门禁通过**；**本文件不创建迁移、不写产品代码/测试/Web、不应用数据库、不合并 master**。
> 上游：[P5_2_SPEC.md](P5_2_SPEC.md)、[P5_1_DESIGN.md](./archive/design/P5_1_DESIGN.md)、[P3_0D_SPEC.md](P3_0D_SPEC.md)、[PRINT_SPEC.md](PRINT_SPEC.md)「货主月度对账单」、[REPORTS_UI_OPTIMIZATION_PLAN.md](REPORTS_UI_OPTIMIZATION_PLAN.md)。
> 分支/worktree：`codex/p5-2-owner-statements` / `.local/p5-2-work`，起点 `master@1f923f4d`。

## 1. 本批理解

### 1.1 一句话

月单是**业务月对账文档**：只取当月已确认的入库/出库事实，跨月余量留原单；原版 v1 不可变、可重印，事实变化后出更正版 vN；内部硬关账只拦「本月已发生待入账」，余量待提只提示。只增加 `/statements` 一个侧栏入口与隐藏详情。

### 1.2 只读核对

| 项 | 结论 |
|---|---|
| 分支/起点 | `master@1f923f4d`（P5-1 closeout 合并后）；worktree `.local/p5-2-work` 工作区干净 |
| 迁移 | `apps/api/migrations` 最新 **053**（P5-1，已合并并应用预览）；**054 可用**，归 P5-2 |
| 路由 | P5-1 基线 `apps/web/config/routes.ts` 30 条 path、11 条 `hideInMenu`；**P5-2 后实测 32 条 path、12 条 `hideInMenu`**（见 `P5_2_SPEC` §3.1/§3.2） |
| 侧栏 | P5-1 基线 `SIDEBAR_GROUPS` 六组 2/2/4/4/3/2 = 17 项；**P5-2 后 18 项**；`sidebar-ia.spec.ts` P5-1 断言 17 |
| 相关实现 | 会计期间 pending 仍在 `accounting-periods/pending.ts`：出库按 `open/partially_shipped` 整单剩余拦截（P5-2 要改为 `unposted`/`carryover` 分离）；日期更正为 `/:kind/:id/date-corrections` 整单路径；P5-1 已有 `outbound_trips`/`outbound_shipments.trip_id`；无月单表/接口 |
| 相关生效决定 | `P50-1…10`（四态实发）、`P51-1…15`（趟次/计划变更/待归行）、2026-12-05「PDA 整趟离线与每月货主对账单」「跨月提货对账」「已发月单更正」、`P3-0d` 关账、`P9` 六报表 |
| 明确不做 | PDA/小程序页面与队列、B9 积木/正式样张、计费/单价/费用、按趟重开/改车号/改数量、历史单据迁移、多租户/RBAC/审批、库存键/桶键/`stock_journal` 结构/既有报表默认口径、报表中心/页内 tabs |

### 1.3 关键落差

1. 现有会计期间把「计划中/部分发货整单剩余」当 pending 拦截，与用户已确认的「余量待提只提示」冲突；必须按 §7 分 `unposted` / `carryover`。
2. 现有日期更正只有整单层级；P5-1 一趟一条发货记录后，整单改期会把多趟一起改，必须增加趟级更正并对多趟整单更正 422。
3. 现有报表按入账日归月，不能直接当业务月月单；月单需独立读模型 + 快照 + 版本。
4. 页面清单/侧栏文档仍有 27/15/16 旧数字；本批以 routes.ts 与 sidebar-menu 实测为准统一。

## 2. 现状（只读核对要点）

### 2.1 趟次与发货

- `outbound_trips`：`status IN ('loading','weight_pending','confirmed','cancelled')`；同一单唯一活动趟；确认趟有 `business_date`。
- `outbound_shipments`：一确认趟一条，`trip_id`、`business_date`、`vehicle_no`、`operator`、`operation_id`；`outbound_shipment_lines` 存本趟逐行包/克。
- `stock_journal`：确认流水 `operation_id` 指向 `inventory_operations`，出库可通过 `outbound_shipments.operation_id` 反查本趟流水；`effective_date` 已在 P3-0a 回填/维护。
- 数量更正：`document_corrections` + `document_correction_lines`（按原行、包/吨 delta、原因、`operation_id`）；`stock_journal.correction_id` 可反查更正流水。
- 整单撤销：反向流水；文档进入终态，原确认事实不再作为有效事实。

### 2.2 入库

- `inbound_receipts`：`posting_state IN ('legacy','pending','confirmed','reversed','voided')`、`status`、`business_date`、`confirmation_operation_id`；`inbound_lines` 存包/吨。
- 日期更正与数量更正结构与出库共用 `document_date_corrections` / `document_corrections`。

### 2.3 会计期间

- `040`：`accounting_periods` / `accounting_period_snapshots` / `accounting_period_snapshot_lines`；关账前统计 pending，有则 422；关账后写入口 409。
- `pending.ts` 现状：入库 `posting_state='pending' AND status='pending'`；出库 `status IN ('open','partially_shipped')` 整单剩余。**P5-2 要拆成四类 `unposted` + 一类 `carryover`。**

### 2.4 页面

- 侧栏六组 17 项；报表分析组 4 项；无 `/statements`；无月单表/接口。
- 会计期间在 `/maintenance` 页签内，不新增路由。

## 3. 月单模型

### 3.1 文档与版本

```
monthly_statement_documents (一货主一业务月一行；单号稳定)
        │
        └─ monthly_statements (版本)
             v1 original ──► v2 correction ──► v3 correction ...
                  │                │
                  └─ lines 快照    └─ lines 快照 + changes（相对上一版）
```

- **v1 原版**：首次生成，`version=1`、`status='original'`、`reason=NULL`、`supersedes_*` 为空；生成后不可改/删。
- **vN 更正版**：`version=上一版+1`、`status='correction'`、原因必填、`supersedes_statement_id` 指向上一版；完整重算整月 + `changes` 差额区。
- **版本链**：同 `document_id` 下版本号连续；唯一键 `(document_id, version)`。不允许跳号、覆盖、删除。
- **单号**：`monthly_statement_documents.statement_no = DZ + YYYYMM + '-' + LPAD(owner_seq,3)`；`owner_seq` 在期间内按生成顺序分配，文档表 `UNIQUE(period, owner_seq)` 与 `UNIQUE(owner_code, period)`；版本单独显示「第 N 版」。单号跨版本不变。
- **快照**：头存货主名、生成人显示名、合计、期初/期末参考、警告；行存仓库名、商品名/型号、批号、等级、客户名、车号、来源单号/趟次；重印只读快照。

### 3.2 行模型

| 字段 | 说明 |
|---|---|
| `direction` | `inbound` / `outbound` |
| `line_kind` | `fact`（已确认事实）/ `correction`（数量更正差额） |
| `source_kind` | `outbound_trip` / `inbound_receipt` / `outbound_correction` / `inbound_correction` |
| `source_id` / `source_no` | 来源主键/来源记录号（多态，不设外键；更正行为更正单号） |
| `document_no` | 原业务单据号（出库单/入库单；更正行也指向原单） |
| `trip_id` / `trip_no` / `vehicle_no` | 出库趟次；入库为空 |
| `business_date` | 该行归月的有效业务日 |
| `warehouse_code/name`、`product_code/name/model`、`batch_no`、`grade` | 生成时快照 |
| `customer_name` | 出库客户；空显示「未填写客户」；入库为空 |
| `packages` / `weight_tonnes` | `fact` 非负；`correction` 可正可负（至少一个非 0） |
| `reason` | 更正原因；`fact` 为空 |

**取数口径**：

1. **出库 fact**：`outbound_trips.status='confirmed'` → `outbound_shipments` → 每条 `outbound_shipment_lines` 一行；数量 = 本趟该行原始实发包/克；业务日 = 趟有效业务日（最新趟级更正 > `trip.business_date`）；客户/车号/仓库/商品/批次/等级来自生成时快照。
2. **入库 fact**：`inbound_receipts.posting_state='confirmed'` 且未撤销/作废 → `inbound_lines` 一行；数量 = 原始实收包/吨；业务日 = 最新日期更正 > `receipt.business_date`。
3. **数量更正行**：`document_correction_lines`（`offset_operation_id IS NULL` 的有效更正）→ 每行一条 `correction`；数量 = `packages_delta`/`tonnes_delta`（带符号）；业务日 = 该更正 `stock_journal.effective_date`（为空时按 P3-0a 回退 `effective_date_source`/上海 `created_at`；P3-0c 默认原业务日，可显式选当前月）。被整单撤销/作废的原单，其更正行一并排除。这样「货主明确要求本月体现」时，管理员在更正时选本月记账日即可，同一差额只出现一次，**不需要额外调整行/表**。
4. **撤销/作废**：整单撤销/作废的原始单不再产生 fact 行；其差额在更正版 `changes` 中体现（`removed` 或数量变化）。不做部分撤销（系统只支持整单）。
5. **排除**：待确认入库、进行中/待补重量/已取消趟次、待归行、未关闭作业会话、扫码/选件重桶预填、计划量、库存调整、盘点、取样、异常包、转移/退货/调拨。
6. **无有效业务日**：不入任何月份，`warnings.unattributed` 记录数量与前 50 个单号；不补 0、不猜测。

> 说明：数量更正行按更正记账日归月，而不是强行摊回原趟。原因是 `document_correction_lines` 只到原计划行，不携带趟次；强行按趟分摊会在多趟同行的单据上造假。按 P3-0c 的显式记账日归月既符合业务日期口径，也满足「本月单列调整只计一次」。

### 3.3 合计与参考库存

- 入库合计 = `SUM(packages/weight)` where direction=inbound（fact + correction）；出库合计同理；不互相抵销。
- 期初/期末参考 = 按货主在月初前一日/月末的截止库存（`stock_journal.effective_date` 口径，聚合层+实桶合计）；无法计算时 NULL，界面显示「—」+原因。
- 参考数不是强等式，不参与方向合计；不把调整/盘点塞进月单事实行。

## 4. 版本、快照与重印

### 4.1 生成流程

1. 校验：月份 `YYYY-MM`、合法范围、货主存在且启用（停用 422 `OWNER_INACTIVE`）、`mode` 合法；`correction` 必须已有上一版且原因 2–500 字。
2. 加锁：`GET_LOCK('p52:statement:<owner>:<period>')`（版本串行）；首次生成再取 `GET_LOCK('p52:statement:seq:<period>')` 分配 `owner_seq`。
3. 幂等：`replayCommand/saveCommand` scope `statement.generate`；同键同正文返回首次结果；同键不同正文 409。
4. 读一致快照：单事务 `REPEATABLE READ` 内读取事实、更正、库存参考、主数据名称；首次生成先落 `monthly_statement_documents`（分配单号/owner_seq）再落版本头，更正版复用文档；随后落行 + changes + 审计；失败整笔回滚。
5. 无差异：`correction` 与上一版事实/合计/参考一致 → 422 `STATEMENT_NO_CHANGES`，不落版本。
6. 并发版本：`expectedLatestVersion`（可选）与当前最新不一致 → 409 `STATEMENT_VERSION_CONFLICT`，提示刷新。

### 4.2 差额区（changes）

- 以「来源 + 行」为键对比上一版与本版：新增行（`added`）、删除行（`removed`）、数量/日期/车号/客户变化（`changed`）；每条含包/吨前后值与差额、原因（取自更正/撤销原因或「业务日期更正」）。
- `changes` 落库供 vN 重印与详情展示；v1 无 changes。
- 差额区不是完整月单的替代；详情与打印同时展示完整行 + 差额区（折叠）。

### 4.3 重印

- `POST /statements/:id/print`：读该版本快照，返回打印数据 + 记录 `statement.print`（版本、时间、操作人、结果、补打原因可选）；**不重算、不联当前主数据**。
- B9 前：详情页打印态（`?print=1` 或弹层）+ 浏览器打印，不新增路由；B9 后：积木模板仍取该快照。
- 重印 v1 永远得到首次快照；更正/改名/停用不影响。

### 4.4 停用货主

- 查询/详情/重印：不校验 `active`；列表默认启用货主，显式 `ownerCode` 可查停用。
- 生成：`active=0` → 422 `OWNER_INACTIVE`；重新启用后可生成，历史版本不重建。

## 5. 054 迁移设计

### 5.1 DDL（`054_p52_statements.up.sql`）

```sql
-- A 月单文档身份（一货主一业务月一行；单号跨版本稳定）
CREATE TABLE monthly_statement_documents (
  id CHAR(36) PRIMARY KEY,
  statement_no VARCHAR(32) NOT NULL,
  period CHAR(7) NOT NULL,
  owner_seq INT UNSIGNED NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  created_by VARCHAR(80) NOT NULL,
  UNIQUE KEY p52_doc_no(statement_no),
  UNIQUE KEY p52_doc_seq(period, owner_seq),
  UNIQUE KEY p52_doc_owner_period(owner_code, period),
  KEY p52_doc_list(period, owner_code),
  CONSTRAINT p52_doc_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT p52_doc_user_fk FOREIGN KEY(created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT p52_doc_period_chk CHECK(period REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT p52_doc_seq_chk CHECK(owner_seq >= 1)
) ENGINE=InnoDB;

-- B 月单版本头（一文档多版本）
CREATE TABLE monthly_statements (
  id CHAR(36) PRIMARY KEY,
  document_id CHAR(36) NOT NULL,
  version INT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'original',
  supersedes_statement_id CHAR(36) NULL,
  supersedes_version INT UNSIGNED NULL,
  owner_name_snapshot VARCHAR(200) NOT NULL,
  reason VARCHAR(500) NULL,
  generated_at DATETIME(3) NOT NULL,
  generated_by VARCHAR(80) NOT NULL,
  generated_by_name VARCHAR(200) NOT NULL,
  line_count INT UNSIGNED NOT NULL DEFAULT 0,
  total_inbound_packages INT NOT NULL DEFAULT 0,
  total_inbound_weight_tonnes DECIMAL(14,4) NOT NULL DEFAULT 0,
  total_outbound_packages INT NOT NULL DEFAULT 0,
  total_outbound_weight_tonnes DECIMAL(14,4) NOT NULL DEFAULT 0,
  opening_packages INT NULL,
  opening_weight_tonnes DECIMAL(14,4) NULL,
  closing_packages INT NULL,
  closing_weight_tonnes DECIMAL(14,4) NULL,
  unattributed_count INT UNSIGNED NOT NULL DEFAULT 0,
  warnings_json JSON NULL,
  UNIQUE KEY p52_statement_version(document_id, version),
  KEY p52_statement_list(document_id, version DESC),
  CONSTRAINT p52_statement_doc_fk FOREIGN KEY(document_id) REFERENCES monthly_statement_documents(id) ON DELETE RESTRICT,
  CONSTRAINT p52_statement_user_fk FOREIGN KEY(generated_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT p52_statement_supersedes_fk FOREIGN KEY(supersedes_statement_id) REFERENCES monthly_statements(id) ON DELETE RESTRICT,
  CONSTRAINT p52_statement_status_chk CHECK(status IN ('original','correction')),
  CONSTRAINT p52_statement_version_chk CHECK(version >= 1),
  CONSTRAINT p52_statement_original_chk CHECK(status <> 'original' OR (version=1 AND supersedes_statement_id IS NULL AND reason IS NULL)),
  CONSTRAINT p52_statement_correction_chk CHECK(status <> 'correction' OR (version>1 AND supersedes_statement_id IS NOT NULL AND CHAR_LENGTH(TRIM(reason))>=2))
) ENGINE=InnoDB;

-- C 月单事实/更正行快照
CREATE TABLE monthly_statement_lines (
  id CHAR(36) PRIMARY KEY,
  statement_id CHAR(36) NOT NULL,
  line_no INT UNSIGNED NOT NULL,
  direction VARCHAR(8) NOT NULL,
  line_kind VARCHAR(12) NOT NULL,
  source_kind VARCHAR(24) NOT NULL,
  source_id VARCHAR(80) NOT NULL,
  source_no VARCHAR(100) NOT NULL,
  document_no VARCHAR(100) NOT NULL,
  trip_id CHAR(36) NULL,
  trip_no INT UNSIGNED NULL,
  business_date DATE NOT NULL,
  vehicle_no VARCHAR(100) NULL,
  customer_name VARCHAR(200) NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  warehouse_name VARCHAR(200) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  product_model VARCHAR(200) NULL,
  batch_no VARCHAR(64) NULL,
  grade VARCHAR(32) NULL,
  packages INT NOT NULL,
  weight_tonnes DECIMAL(14,4) NOT NULL,
  reason VARCHAR(500) NULL,
  UNIQUE KEY p52_line_no(statement_id, line_no),
  KEY p52_line_direction(statement_id, direction, business_date, line_no),
  CONSTRAINT p52_line_statement_fk FOREIGN KEY(statement_id) REFERENCES monthly_statements(id) ON DELETE RESTRICT,
  CONSTRAINT p52_line_direction_chk CHECK(direction IN ('inbound','outbound')),
  CONSTRAINT p52_line_kind_chk CHECK(line_kind IN ('fact','correction')),
  CONSTRAINT p52_line_source_chk CHECK(source_kind IN ('outbound_trip','inbound_receipt','outbound_correction','inbound_correction')),
  CONSTRAINT p52_line_qty_chk CHECK((line_kind='fact' AND packages>=0 AND weight_tonnes>=0)
    OR (line_kind='correction' AND (packages<>0 OR weight_tonnes<>0)))
) ENGINE=InnoDB;

-- D 更正版差额区
CREATE TABLE monthly_statement_changes (
  id CHAR(36) PRIMARY KEY,
  statement_id CHAR(36) NOT NULL,
  change_no INT UNSIGNED NOT NULL,
  change_kind VARCHAR(8) NOT NULL,
  direction VARCHAR(8) NOT NULL,
  source_kind VARCHAR(24) NOT NULL,
  source_id VARCHAR(80) NOT NULL,
  source_no VARCHAR(100) NOT NULL,
  document_no VARCHAR(100) NOT NULL,
  trip_no INT UNSIGNED NULL,
  business_date DATE NOT NULL,
  packages_before INT NOT NULL DEFAULT 0,
  tonnes_before DECIMAL(14,4) NOT NULL DEFAULT 0,
  packages_after INT NOT NULL DEFAULT 0,
  tonnes_after DECIMAL(14,4) NOT NULL DEFAULT 0,
  packages_delta INT NOT NULL DEFAULT 0,
  tonnes_delta DECIMAL(14,4) NOT NULL DEFAULT 0,
  reason VARCHAR(500) NOT NULL,
  UNIQUE KEY p52_change_no(statement_id, change_no),
  CONSTRAINT p52_change_statement_fk FOREIGN KEY(statement_id) REFERENCES monthly_statements(id) ON DELETE RESTRICT,
  CONSTRAINT p52_change_kind_chk CHECK(change_kind IN ('added','removed','changed')),
  CONSTRAINT p52_change_direction_chk CHECK(direction IN ('inbound','outbound'))
) ENGINE=InnoDB;

-- E 趟级业务日期更正链（只增不改）
CREATE TABLE outbound_trip_date_corrections (
  id CHAR(36) PRIMARY KEY,
  trip_id CHAR(36) NOT NULL,
  order_id VARCHAR(80) NOT NULL,
  seq INT UNSIGNED NOT NULL,
  before_date DATE NOT NULL,
  after_date DATE NOT NULL,
  reason VARCHAR(500) NOT NULL,
  actor VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY p52_trip_correction_seq(trip_id, seq),
  KEY p52_trip_correction_order(order_id, created_at),
  CONSTRAINT p52_trip_correction_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT,
  CONSTRAINT p52_trip_correction_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT p52_trip_correction_user_fk FOREIGN KEY(actor) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT p52_trip_correction_reason_chk CHECK(CHAR_LENGTH(TRIM(reason))>=2),
  CONSTRAINT p52_trip_correction_date_chk CHECK(after_date>=DATE('2000-01-01'))
) ENGINE=InnoDB;
```

说明：

- `packages` 允许负数仅用于 `correction`；`DECIMAL(14,4)` 与吨位 4 位一致；包数合计用 `INT`（月单行数有限，单笔包数不会溢出；如实现需要可改 `BIGINT`，不改业务口径）。
- `statement_no` **跨版本不变**，唯一性在文档表 `UNIQUE(statement_no)`；版本表用 `UNIQUE(document_id, version)`，界面显示「单号 + 第 N 版」。文档与版本分离避免「同一单号多版本」与唯一键冲突。
- `supersedes_statement_id` 由应用层校验必须属于同一 `document_id` 且为上一版；DB 只保证自引用存在。
- `monthly_statement_lines.source_id` 不设多态外键；来源删除由业务禁止（单据不物理删除）。
- `warnings_json` 存 `{unattributed:{count,items:[{sourceNo,businessDate}]}}`，最多 50 条。
- **不新增** `operation_type`；月单生成/重印写 `operation_log`（`statement.generate`/`statement.print`）与 `idempotent_commands`，不写 `stock_journal`。
- 054 不改 040/053 任何表；只在 `migrate.ts` 注册新表并加入 `guardedTables`。

### 5.2 down 与旧库

- down 顺序：`monthly_statement_changes` → `monthly_statement_lines` → `monthly_statements` → `monthly_statement_documents` → `outbound_trip_date_corrections`（先子后父）。
- down 守卫：任一表有数据即拒绝回退（已生成对账单/更正证据不可静默丢弃）；空表才允许。
- 旧库（无 054）：`/statements*`、趟级更正接口 409 `SCHEMA_NOT_MIGRATED`；既有出库/确认/整单日期更正/会计期间/报表不 500、不改行为（多趟整单 422 判断在旧库可先按 053 的 trips 判断，053 已存在）。

### 5.3 迁移链测试

- `p5-2-migration.test.ts`：054 up/down/再 up；CHECK 正反例（原版/更正版、数量符号、来源枚举）；唯一键（文档单号、期间货主、期间序号、文档版本、趟更正序号）；同文档多版本共享单号的允许用例；down 有数据拒绝；外键拒绝未知货主/未知趟。
- 既有全量回退序列（13+ 段）各补 054 down 一步；`migrate.ts` 的 `guardedTables` 断言同步。

## 6. 趟级日期更正设计

### 6.1 有效日期解析

- `outbound_trip_effective_date(trip)` = 最新 `outbound_trip_date_corrections.after_date`，否则 `outbound_trips.business_date`。
- 040 快照 / P5-2 月单 / 出库列表显示 / 打印都可以用该表达式；既有整单日期更正的 `effectiveBusinessDateSql('outbound')` 只用于单趟单据兼容，不用于多趟月单。

### 6.2 更正命令

1. 校验：单存在、趟属于单、`trip.status='confirmed'`；`businessDate` 合法、不晚于上海今天；原因 2–500；幂等键。`businessDate` 与当前有效日期相同 → 422 `TRIP_DATE_UNCHANGED`（中文「新业务日期与当前有效业务日期相同，未新增更正记录」），零写入。
2. 关账/仓库守卫：锁旧/新期间行，任一 `closed` → 409 `PERIOD_CLOSED`（与 P3-0a/0d 一致）；锁出库单后读取 `warehouse_code` 并调用 `assertWarehouseOpen`，仓库盘点暂停 → 409 `WAREHOUSE_STOCKTAKE_PAUSED`（与整单更正一致）。
3. 写更正行 `seq = max+1`；`before_date` = 当前有效日期；更新该趟确认流水 `stock_journal.effective_date`（`operation_id = shipment.operation_id`，`effective_date_source='business_date'`）；**不改** `outbound_trips.business_date`、`outbound_shipments.business_date`、数量、车号、客户、其他趟。整单兼容 mirror 同日不写 `before_date=after_date` 空链。
4. 审计 `outbound-trip.date-correction`（before/after/reason/trip/order）；失败尝试另记。
5. 不改已生成月单；提示管理员「如需更新已出月单，请生成该月更正版」。

### 6.3 多趟整单 422

- 既有 `POST /api/v1/:kind/:id/date-corrections` 的 `outbound` 分支增加：
  `SELECT COUNT(*) FROM outbound_trips WHERE order_id=?` ≥ 2 → 422 `TRIP_LEVEL_DATE_CORRECTION_REQUIRED`，零写入（不写更正、不移动流水、不写审计业务表）。
- 单趟（0/1 趟）仍走原逻辑；`inbound` 不变。
- OpenAPI 补 422 说明与新接口；Web 在出库详情对多趟单隐藏/禁用整单更正，提示「按趟更正」。

## 7. 硬关账分类设计

### 7.1 `unposted` 查询（阻断）

```sql
-- 1) 入库待确认
SELECT r.id, r.receipt_no, effective_inbound_date, r.warehouse_code, r.owner_code, SUM(l.packages), SUM(l.weight_tonnes)
FROM inbound_receipts r JOIN inbound_lines l ...
WHERE r.source_del_flag=0 AND r.posting_state='pending' AND r.status='pending'
  AND effective_inbound_date BETWEEN ? AND ?;

-- 2) 活动趟/待补重量
SELECT t.id, o.order_no, t.trip_no, t.status, t.opened_at,
       COALESCE(t.business_date, DATE(上海(t.opened_at))) AS effective_date, o.warehouse_code, o.owner_code
FROM outbound_trips t JOIN outbound_orders o ON o.id=t.order_id
WHERE o.source_del_flag=0 AND t.status IN ('loading','weight_pending')
  AND COALESCE(t.business_date, DATE(上海(t.opened_at))) BETWEEN ? AND ?;

-- 3) 待归行
SELECT p.id, o.order_no, t.trip_no, p.packages, p.weight_tonnes ...
FROM outbound_pending_items p JOIN outbound_trips t ... JOIN outbound_orders o ...
WHERE p.status='pending' AND COALESCE(t.business_date, DATE(上海(t.opened_at))) BETWEEN ? AND ?;

-- 4) 未关闭作业会话
SELECT s.id, o.order_no, s.attempt_no, s.created_at ...
FROM outbound_work_sessions s JOIN outbound_orders o ON o.id=s.order_id
WHERE s.status='open' AND DATE(上海(s.created_at)) BETWEEN ? AND ?;
```

- 四类分别计数/列 items；任一 >0 → 关账 422。
- `unposted.total` = 四类计数之和（不去重，因为一张单可能同时有趟和会话；Web 按类别展示，不合并成「待确认出库」一个数）。
- 活动趟若已有 `business_date` 用它；没有则用开趟上海日期（草稿没有确认业务日）。

### 7.2 `carryover` 查询（提示）

1. 取 `outbound_orders.status IN ('open','partially_shipped')` 且 `source_del_flag=0`。
2. 用 `outboundActuals` 计算剩余包/克；剩余 >0 才入选。
3. 排除 §7.1 已命中的 order_id（按单去重，`unposted` 优先）。
4. 归月日期 = 单据有效业务日（`effectiveBusinessDateSql('outbound')`，整单口径）；没有有效业务日的历史单不归月（提示 `unattributed`，不阻断）。
5. 返回 `count/packages/weightGrams/items/truncated`；不进入 422 条件；关账审计 `accounting-period.close` 的 after_json 记录 carryover 摘要。

### 7.3 API 形状（P3-0d 增量变更）

```ts
type AccountingPeriodPending = {
  unposted: {
    inbound: { count: number; items: PendingInbound[]; truncated: boolean };
    outboundTrips: { count: number; items: PendingTrip[]; truncated: boolean };
    pendingItems: { count: number; items: PendingItem[]; truncated: boolean };
    openSessions: { count: number; items: OpenSession[]; truncated: boolean };
    total: number;
  };
  carryover: { count: number; packages: number; weightGrams: number; items: CarryoverOrder[]; truncated: boolean };
};
```

- `GET /accounting-periods` 列表项：`unpostedCount`、`carryoverCount`（替换原 `inbound/outbound` 计数；OpenAPI/契约同步）。
- `GET /accounting-periods/{period}`、关账 422 `data.pending` 使用上述结构。
- 旧字段不保留别名：当前只有 Web 消费；t2 同批更新契约、OpenAPI、测试与 Web。若实现期发现外部消费者，回写本设计与台账后再定兼容层。

## 8. API 契约摘要

| 方法 | 路径 | 角色 | 关键校验/错误 |
|---|---|---|---|
| GET | `/api/v1/statements` | web | `period` 可选、`ownerCode` 可选（含停用）、`status` 可选；分页；返回最新版本列表+版本数 |
| GET | `/api/v1/statements/:id` | web | 404 `STATEMENT_NOT_FOUND`；返回头/行/参考/差额/版本链 |
| POST | `/api/v1/statements/generate` | admin | `Idempotency-Key`；`period`、`ownerCode`（字符串/数组/`allOwnersWithData`）、`mode`、`reason?`、`expectedLatestVersion?`；422/409 见 §4.1；批量停用/无数据 skipped |
| POST | `/api/v1/statements/:id/print` | web | 返回快照打印数据 + 审计；404/409 旧库 |
| GET | `/api/v1/outbound/:id/trips/:tripId/date-corrections` | web | 更正链 |
| POST | `/api/v1/outbound/:id/trips/:tripId/date-corrections` | admin | `Idempotency-Key`；`businessDate`、`reason`；同日 422 `TRIP_DATE_UNCHANGED`；盘点暂停 409 `WAREHOUSE_STOCKTAKE_PAUSED`；422/409 见 §6 |
| POST | `/api/v1/outbound/:id/date-corrections`（既有） | admin | ≥2 趟 → 422 `TRIP_LEVEL_DATE_CORRECTION_REQUIRED` |

批量生成：`POST /statements/generate` 的 `ownerCode` 支持字符串数组（最多 100 个）或 `allOwnersWithData:true`；逐货主返回 `{ownerCode, result:'created'|'unchanged'|'skipped'|'failed', statementId?, reason?}`；整批不因单货主失败回滚其他货主，但每个失败必须有中文原因；批量也为每货主写独立幂等结果/审计。**批量 skipped 条件**：停用货主（原版/更正）与无数据货主（原版）返回 `skipped` + 中文原因且零月单/零版本落库，其他货主继续；单货主行为不变（停用 422 `OWNER_INACTIVE`、无数据仍允许 0 行原版）。**本批页面只提供一个主操作「生成月单」**，批量在弹窗内勾选。

## 9. Web 设计

### 9.1 列表 `/statements`

- 页头：16px 图标 + 「货主对账单」+ 一句说明；唯一主操作「生成月单」（admin）。
- 筛选：业务月（月份选择，默认上海当前月）、货主（默认启用，显式可查停用）、状态（全部/原版/更正版）；两行内。
- 表格：货主、业务月、版本、状态、生成时间、生成人、入库合计（包/吨）、出库合计（包/吨）、版本数、操作（查看/重印）。
- 空态：本月无月单 → 说明 + 生成入口；停用货主显式查询 → 正常列出历史。
- 生成弹窗：月份 + 货主（单选）+ 勾选「为本月有收发数据的启用货主批量生成」；提交后展示逐货主结果；停用货主/无数据/已存在分别给原因；失败可重试。
- 分页/排序/URL 条件持久化；1440/1280 页面不横滚（表格内部横滚）。

### 9.2 详情 `/statements/:id`（隐藏）

- 页头：单号、货主、业务月、版本（第 N 版）、状态（原版/更正版）、生成时间/人、原因（更正版）。
- 汇总卡：入库合计、出库合计、期初参考、期末参考；参考数带「参考库存」说明与不可计算的「—」。
- 版本链：同月各版本（v1/v2…）可切换；不新增路由，用 `?version=` 或版本 id 链接。
- 事实行表：方向用 `Segmented` 过滤（全部/入库/出库），不加页内 tabs；列含业务日期、方向、单号、趟次、车号、客户、仓库、商品、批号、等级、包数、吨数、类型（事实/更正）、原因。
- 差额区：仅更正版显示，折叠；列变更类型、来源、前后包吨、差额、原因。
- 重印：按钮打开打印态（同一 URL `?print=1` 或弹层），按快照渲染；显示打印审计提示。
- operator：无生成/更正入口；重印可用。
- 空/错：404 回列表；旧库 409 中文原因；版本冲突提示刷新；无权限 403 中文。

### 9.3 出库详情趟级更正

- 趟次区新增「更正业务日期」（admin，已确认趟）；抽屉展示原日期、新日期、原因；多趟单的整单更正入口禁用并提示「请按趟更正」。
- 只改该趟；成功后刷新该趟与相关月单提示，不自动重出月单。

### 9.4 会计期间页签

- 月份列表显示「待入账 N · 余量待提 M」；详情分四类 `unposted` + `carryover`；关账弹窗只在 `unposted` 时拦截；`carryover` 用提示条「余量留原单，下月实际提走再计」。
- 不新增路由/页内 tabs（沿用现有页签）。

### 9.5 视觉与文案

- 只用现有 token/antd 6.7/ProComponents；不新增 UI 库/字体/裸色值。
- 状态中文：原版/更正版、事实/更正、待入账/余量待提、参考库存；不显示 `original`/`correction`/UUID/货主编码。
- 1440/1280 截图存 `.local/evidence/`，不进 Git；打印态另给 1440 截图。

## 10. 权限与审计

| 动作 | admin | operator | 审计 |
|---|---|---|---|
| 查看/详情/版本链 | ✅ | ✅ | — |
| 重印 | ✅ | ✅ | `statement.print`（版本、时间、人、结果） |
| 生成原版/更正版 | ✅ | 403 | `statement.generate`（owner/period/version/mode/changes 摘要） |
| 趟级日期更正 | ✅ | 403 | `outbound-trip.date-correction`（before/after/reason/trip/no） |
| 关账/重开 | ✅ | 403 | 沿用 `accounting-period.close/reopen` |

失败尝试按既有 `request_failures`/审计规则记录真实账号；被拒绝零写入。

## 11. 验收映射与测试计划

| 规格验收 | API/单测 | E2E/页面 |
|---|---|---|
| P52-A1 跨月余量 | `p5-2-statements`：11 月 96/12 月 4 包；余量不动 | `statements.spec` 生成 11 月 v1 只 96 |
| P52-A2 出库多趟 | 多趟/多客户/多批次行与合计 | 列表/详情列与合计 |
| P52-A3 更正版 | 趟更正后 v2 完整+差额；v1 不变 | 版本链、差额区 |
| P52-A4 单趟更正 | 只动该趟流水/日期 | 出库详情更正抽屉 |
| P52-A5 多趟整单 422 | `TRIP_LEVEL_DATE_CORRECTION_REQUIRED` 零写入 | 整单入口禁用提示 |
| P52-A6 原版重印 | 快照字段逐项一致；改名/停用后不变 | 打印态 1440 截图 |
| P52-A7 停用货主 | 查询/重印 200；生成 422 | 列表显式筛选/生成禁用 |
| P52-A8 关账 unposted | 四类分别 422/零写入；关账成功 | 期间详情四类/拦截 |
| P52-A9 carryover | 只有余量时关账 200；carryover 摘要 | 提示条/关账成功 |
| P52-A10 入库辅助 | 入库 fact + 更正行 | 入库方向行/合计 |
| 权限 | operator 生成/更正 403；页面隐藏 | 角色切换 E2E |
| 旧库/迁移 | 054 up/down/再 up、旧库 409 | — |
| 库存指纹 | 生成/重印/更正前后聚合/桶/journal 零变化 | — |

测试文件（t2/t3 新建）：`apps/api/tests/p5-2-statements.test.ts`、`p5-2-trip-date.test.ts`、`p5-2-migration.test.ts`；扩展 `accounting-period.test.ts`/`accounting-period-guard.test.ts`；E2E `tests/e2e/statements.spec.ts`、`period-close.spec.ts`（carryover）、`outbound-trip-date.spec.ts`；`tests/e2e/impact-map.json` 增映射；`sidebar-ia.spec.ts` 17→18（P5-2 实施批同步）。

## 12. 任务拆分与写入范围

| 任务 | 范围 | 不写 |
|---|---|---|
| t2（API/迁移） | 054 + 注册/守卫；`statements` 读/生成/打印 API；趟级更正 API + 多趟 422；会计期间 `unposted`/`carryover`；契约/OpenAPI；定向 API/迁移测试 | Web 页面、E2E、样本/预览库、合并 |
| t3（Web） | `/statements` 列表/详情/打印态；出库详情趟级更正；会计期间页签；E2E/截图/impact-map/sidebar 17→18 | API 口径、迁移、库存写链 |
| t4（评审/验收） | 独立 requirements/review 之外的实现复核、L2/L3、验收文档、台账收尾 | 未经批准扩大范围 |

**t1 只改 docs**：不建 054、不改 `apps/`/`packages/`/`tests/`/`scripts/`、不应用数据库、不合并/推送。

## 13. 边界、风险与待确认

| ID | 风险/待确认 | 处理 |
|---|---|---|
| O1 | 月单“每月自动生成/发送”未定 | 本批只做管理员手动生成；定时/发送随 B9/正式样张另定 |
| O2 | 正式对账单列名/分组/单位/小计/版式未定 | P5-2 只保证数据合同/版本/快照/打印态；B9 模板后接 |
| O3 | 计费/单价/费用 | 明确后置；月单不含金额 |
| O4 | 跨月「本月单列调整」 | 用 P3-0c 更正显式记账日实现，不新增调整表；正式账单期调整随计费阶段 |
| O5 | 无有效业务日的历史行 | 不计入、给 `unattributed` 提示，不猜补 |
| O6 | 多趟单据的整单日期更正 | 422 按趟；单趟兼容路径保留 |
| O7 | 关账月内更正 | 仍 409 `PERIOD_CLOSED`；先重开再更正/重出月单 |
| O8 | 批量生成上限/性能 | 单批最多 100 货主；逐货主事务，失败不拖垮整批 |

## 14. 建议登记 `DECISION_LOG` 的条目（P52-1…14）

| # | 决定 |
|---|---|
| P52-1 | 月单按业务月+货主，只取已确认入库/出库事实；跨月余量留原单，下月实提再计 |
| P52-2 | 月单 v1 原版不可变、可重印；vN 更正版完整重算+差额区；版本连续不覆盖 |
| P52-3 | 原版重印按快照，不联当前主数据；改名/停用/后续更正不影响 |
| P52-4 | 只做趟级业务日期更正；多趟整单更正 422；其他趟/车号/数量/流水不变 |
| P52-5 | 硬关账只阻断 `unposted`（待确认入库/活动趟/待归行/未关闭会话）；`carryover` 只提示 |
| P52-6 | `/statements` 是报表分析组独立第 7 入口/对账文档，不并入 P9 六报表、不扩报表中心、不加页内 tabs |
| P52-7 | admin 生成/更正/关账；operator 只读（重印可） |
| P52-8 | 停用货主历史月单可查/重印；新生成 422 `OWNER_INACTIVE` |
| P52-9 | 054 归 P5-2；P12-1 起迁移号顺延 055+ |
| P52-10 | 月单生成/重印不写库存/流水；不改既有报表默认口径 |
| P52-11 | 无有效业务日行不计入，给 `unattributed`；不补 0/不猜测 |
| P52-12 | P9 实施不得删除/并入 `/statements`；报表分析组 P9 后 7 项 |
| P52-13 | 本月单列调整用 P3-0c 更正记账日实现；计费/费用后置 |
| P52-14 | 页内不加 tabs；版本切换用选择/链接；打印态同 URL 不新增路由 |

## 15. 修订记录

- 2026-12-06 t1：创建本设计与 [P5_2_SPEC.md](P5_2_SPEC.md)；只读核对 routes.ts/sidebar-menu/PAGE_INVENTORY 实际计数；登记 5 项口径、P9 关系、硬关账字段级分类、054 设计、A1–A9+入库辅助；未写产品代码/测试/迁移。

# P3-0e 异常包台账 + 粗位置/包装特征 + 循环盘点：本批理解 + 字段级规格（迁移 049）

## R1 生效补充（2026-12-20；F04 循环盘点期间切换提升守卫）

> 在 §6.5 写入口插入点基础上补充：`stock.bucket-switch.promote` 除聚合层 cell 守卫外，必须在**同一全局写锁事务内、写任何库存/流水之前**，对每个目标实桶的**完整桶键**（货主+商品+可空实际批次+可空实际等级+具体件重克）调用 `assertBucketCellsOpen`；任一命中 409 `CYCLE_COUNT_CELL_PAUSED`（保留盘点单号与处理入口提示），不改变 run 状态（不置 aborted）、零写入；未抽中键放行。聚合/桶双守卫均保留，不得把拒绝写入 `abortedForStale`。回归：创建抽中桶的循环盘点→切换提升被拒且 run/库存/流水零变化→盘点解除后可正常提升；未抽中桶正常提升。R1 已实现（`5d08f687`）、t16/t19 独立验证通过、t20 评审 pass；未执行完整 L3/合并/推送，边界见 [R1_ACCEPTANCE.md](R1_ACCEPTANCE.md)（`DECISION_LOG` R1-08/R1-21）。

> 批次：**P3-0e**（P3-0 库存真实性收尾段），分支 `codex/p3-0e-exceptions-cycle-count`，起点 `master@972eb0a5`（P2-6 合并后收尾）。本任务 t1 **只交付规格与 049 迁移判断**：不改产品代码、不建表、不写页面、不写样本库/预览库、不合并 master。
> **2026-12-04 用户确认范围变更（t2 实现口径）**：循环盘点**必须支持件重桶层**（一张单只盘一层：`inventory_layer=aggregate|bucket`），聚合层口径保持；049 增 `cycle_count_bucket_snapshots`/`cycle_count_bucket_readings`，并把库存格暂停扩到**完整桶键**（货主+商品+可选批次+可选等级+具体件重克）。桶层回写只改 `stock_buckets.pieces` 与桶层流水，聚合层零变化。
> 口径优先级：本文件 > `PRODUCT_MASTER` §6.2 的产品意图；与 `STOCKTAKE_SPEC`/`MULTI_OWNER_SPEC` §13.3 冲突处**只对「循环盘点」这一新单据类型按本文件**，全仓盘点（`stocktakes`）行为不变（§6.1）。
> 实现与验收：t2（049+API）→ t3（Web+E2E）→ t4（独立验证与评审）→ t5（L3/验收/台账/`.dsh`）；验收记录 `./archive/acceptance/P3_0E_ACCEPTANCE.md` 由收口批产出。

> **2026-12-05 页面收口设计（只登记，未实现）**：`/exceptions`、`/cycle-counts`、`/cycle-counts/:id` 的最终态与施工顺序见 [CYCLE_COUNT_EXCEPTION_REDESIGN.md](CYCLE_COUNT_EXCEPTION_REDESIGN.md)、[CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md](CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md) 和 [STOCK_GROUP_UI_OPTIMIZATION_PLAN.md](STOCK_GROUP_UI_OPTIMIZATION_PLAN.md) P6-2…P6-4。该设计**不改本批业务口径**（异常包零库存副作用；循环盘点只锁抽中格、两层分开、只写差异行），只修页面结构/快照/审计/状态语义/危险操作层级。P5 完成并合并后按 P6-2 → P6-3 → P6-4 逐页施工，开工前再把本页范围登记到本规格/台账。
>
> **2026-12-08 P6-2 异常包台账 requirements 门禁通过（后已实现并合并 `cbc52248`/`6ade3a90`；057 已应用本地预览）**：基线 `master@f7838307`（P6-1 已合并），工作区 `.local/p6-2-work`、分支 `codex/p6-2-exception-ledger`。P6-2 施工/验收口径以本文件 **§15** 为准；与 §4/§9/§10.1 冲突处以 §15 为准。规格快照结论：**新增迁移 057 `product_model_snapshot`**（登记时冻结 + 历史行回填）；页面计数保持 **34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；T1 只改文档，不写产品代码/测试/迁移、不合并/不 push。
>
> **2026-12-08 P6-3 循环盘点列表/日程 requirements 门禁通过（生效，实现未开始）**：基线 `master@6ade3a90`（P6-2 已合并、057 已应用本地预览），工作区 `.local/p6-3-work`、分支 `codex/p6-3-cycle-list`。P6-3 施工/验收口径以本文件 **§16** 为准；与 §6/§10.3 冲突处以 §16 为准。页面计数保持 **34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；不改 API/契约/迁移/库存锁语义/权限；P6-4 详情/读数不做；T1 只改文档，不写产品代码/测试/迁移、不合并/不 push。
>
> **2026-12-14 P19 修订提示（requirements 定稿，用户已批准开工（批次 P19；T1 完成））**：库存组定稿还原与整改以 [P19_SPEC.md](P19_SPEC.md) 为合同，本文件历史条款保留。P19 涉及：①§15 异常包在登记前增加只读核对摘要+用户确认（取消保留草稿、不新增接口/页面/假写入、保留权限/草稿/幂等/作废/有效包数口径，P2-06）；②§16 循环盘点列表保留未盘/差异筛选（可入高级筛选，服务端分页前过滤，整单统计不变，盲盘未揭示不新增泄露），详情筛选保留（P19-12）；③§17 循环盘点详情聚合层重量默认折算保留并补显式「恢复默认」与 `weight_source=estimated|manual` 服务端持久化（060 增列），盲盘未揭示保持手填且禁止 estimated（P19-11）；连续录入保存后按整单未盘数量跨页定位下一行/桶（21 行全仓、51 行循环，P19-12）；④`/cycle-counts/:id` 与 `/cycle-counts` 不新增 Web 路由/侧栏/权限点；同仓仍只允许一张进行中循环盘点。逐条见 `DECISION_LOG` P19-11/P19-12/P19-13 与 `P19_SPEC` §4.7/§5.7。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 范围 | ① **异常包台账**：新表 + 登记/列表/作废 API + Web 台账页；只记包数/原因/日期/货主/仓/商品/批次/等级/备注，**不扫码、不绑包、不拦出库、不写库存/流水**。② **粗位置/包装特征**：库存行（聚合层 `stock` + 实桶 `stock_buckets`）新增**选填信息字段**（区域 + 包装特征），库存页查看与维护（可后补）；**不建库位档案、不进库存键、不校验、不做移库/容量**；入库单**不新增行字段**（§5.1 决策与理由）。③ **循环盘点**：新单据 `cycle_counts`（快照 + 读数 + **库存格级暂停**，`inventory_layer=aggregate\|bucket` 一张单只盘一层），按周期（周/月/季）抽盘（区域/指定商品/随机比例），**不锁全仓**；聚合层按包/吨、件重桶层按**完整桶键**逐桶盘件数；差异回写按层只写差异行（桶层只改实桶件数与桶流水、聚合零变化）；与全仓盘点**同仓互斥**，全仓盘点仍整仓锁。 |
| 涉及文件 | 本规格；`DECISION_LOG`（P3E-1…12）、`IMPLEMENTATION_PLAN`（本节 + 批次表行）、`DOMAIN_RULES` §11、`STOCKTAKE_SPEC` §18、`STOCK_PAGE_SPEC` P3-0e 段、`PRODUCT_MASTER` §5/§6.2/§7、`docs/README.md` 索引；实现清单见 §13。 |
| 必须守住的不变量 | ① **异常包零库存副作用**：登记/作废前后 `stock`、`stock_journal`、`inventory_operations`、`stock_buckets` 指纹不变；不参与可用量/待发/报表/盘点差异；不拦截任何出库确认；不建包装/条码绑定。② **粗位置不是库存属性**：两列不进任何库存键/主键/唯一键，不参与数量、金额、负库存、盘点差异、报表口径与校验；不建库位主数据；不写流水。③ **循环盘点只锁抽中的库存格**：聚合层只暂停被抽中 `(仓+货主+商品)` 的聚合数量变动；件重桶层只暂停被抽中的**完整桶键**（仓+货主+商品+批次+等级+具体件重克）；同仓其他 cell/桶键、其他仓库、另一层写入照常；不写 `stocktake_windows`、不产生整仓暂停。④ **快照不可变**：`cycle_count_snapshots`/`cycle_count_bucket_snapshots` 只允许 INSERT（库层触发器拒绝 UPDATE/DELETE），范围创建后不可改/不可刷新。⑤ **差异只来自「实盘 − 快照」**：回写前当前库存（聚合包/吨或桶件数）必须等于快照（cell 已暂停，出现漂移即 409 不写）；只写差异行，零差异不写流水；聚合层不写桶层、桶层不写聚合层；不写发现行/盘盈行（聚合层指定商品的零账面行按差异写）。⑥ **同仓盘点互斥**：全仓盘点进行中不能建循环盘点，循环盘点进行中不能建全仓盘点；同仓同时最多一张进行中循环盘点（两层也只能串行）。⑦ **复用现有盘点入账语义**：差异流水 `operation_type='stocktake.post'`（中文「盘点回写」）、归属日=操作上海日、受会计期间关账守卫、负库存禁止、审计与幂等沿用；聚合层写聚合流水，桶层写桶流水（`inventory_layer='bucket'`、聚合列全 0）；**不新增 operation_type、不改报表类型映射**。⑧ **不改既有日常口径**：全仓盘点、入库/出库/调整/撤销/更正、桶层、报表、工作台在无循环盘点时的行为、SQL 结果与错误码不变；新增守卫只在存在进行中循环盘点时对锁定格生效。⑨ 端侧（PDA/小程序）不参与本批；Web 是唯一确认点。 |
| 明确不做 | 循环盘点盲盘/揭示、盘盈发现行、只读导出（XLSX/CSV）、「只看差异/只看未盘」筛选、工作台待办/消息通知、端侧入口、异常包导出台账/图片附件/关联单据/重量/吨数、入库行粗位置字段、按区域筛选库存页、粗位置变更历史（只保留审计）、库位/垛位主数据、移库/移垛/容量、多租户/RBAC、P2-6/P3-1/P3-2/P5-1 任何改动、历史单据迁移。详见 §2.2。 |
| 验证 | 本批 t1：文档一致性 + 049 判断可复核（结构逐项对照现有迁移；不改代码）。t2：049 up/down 演练（新表非空/新列有值拒绝回退）+ API 定向单测 + 旧库 fail closed/守卫 no-op + `check:preflight`/`build`/`openapi`。t3：受影响 E2E（台账页、库存页粗位置、循环盘点列表/详情/读数/预览/回写/作废/权限/空错态，1440/1280）。t5：L3 完整 test + 主/目录 E2E 分别记录（同 SHA 同条件一次），`./archive/acceptance/P3_0E_ACCEPTANCE.md`、台账/计划/`.dsh`。 |

## 2. 范围与边界

### 2.1 本批做

- **异常包台账**：049 新表 `exception_packages`；登记/列表/作废 API 与契约；Web「异常包台账」入口（列表/筛选/登记抽屉/作废确认）；审计。
- **粗位置/包装特征**：049 给 `stock`、`stock_buckets` 各加 `rough_area`/`packaging_trait`/`rough_location_updated_at` 与索引；`PATCH /stock/rough-location` 维护、候选值只读接口；库存页聚合层/件重桶层视图显示与维护；审计。
- **循环盘点**：049 新表 `cycle_counts`/`cycle_count_snapshots`/`cycle_count_readings`/`cycle_count_bucket_snapshots`/`cycle_count_bucket_readings`/`cycle_count_cells`；建单（层：聚合/件重桶；区域/指定商品/随机比例）、读数（聚合包/吨、桶键件数）、预览、回写、作废 API；库存格/桶键级写入守卫；与全仓盘点互斥；Web「循环盘点」列表/详情（选层、桶键计数、差异/回写）；审计与幂等。
- 文档：本规格、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`DOMAIN_RULES`、`STOCKTAKE_SPEC`、`STOCK_PAGE_SPEC`、`PRODUCT_MASTER`、`docs/README.md`；t5 补验收/计划/台账/`.dsh`。

### 2.2 本批不做（含明确延期）

| 项 | 处理 | 去向 |
|---|---|---|
| 循环盘点盲盘/揭示 | 不做；两层都只支持明盘 | 后续批次（复用全仓盘点能力） |
| 桶层发现行/盘盈新桶键 | 不做；桶层只盘快照内已有实桶（含 0 件? 不含：只含 `pieces>0`） | 后续批次 |
| 循环盘点导出（空白表/结果 XLSX） | 不做，页面不提供入口（两层） | 后续批次 |
| 「只看差异 / 只看未盘」 | 与聚合盘点同样未实现（P3B2B1-9 已登记）；本批两层都不加 | 统一后续批次 |
| 工作台待办/消息通知（待盘提醒） | 不做；只在循环盘点列表给到期提示 | 后续批次 |
| 循环盘点建单前只读预检（预计行数/涉及货主/锁定格） | 不做；Web 直接提交建单，以建单响应（lineCount/lockedCellCount）展示实际结果 | 后续按需立项 |
| 异常包导出、图片/附件、关联入库/出库单、吨数/件重、包装/条码绑定 | 不做；备注可写文本单号（仅文本，不解析、不建外键） | 后续按需求立项 |
| 粗位置入库行录入（入库单新增字段） | 不做；见 §5.1 决策 | 若现场确需入库即填，另立批次 |
| 库存页按区域筛选、粗位置变更历史页 | 不做；只保留审计记录 | 后续批次 |
| 库位/垛位档案、移库/移垛、容量/分配、PDA/小程序查粗位置 | 不做（红线：位置只作信息字段） | 不做 |
| 全仓盘点、入/出库、调整、撤销/更正、桶层、报表、工作台口径改动 | 不做；只新增「锁定格」守卫 | — |
| 迁移 044–048 语义、`stocktake_windows`、`stocktake_*` 结构 | 不改 | — |
| 样本库/预览库写入、合并 master | 不做 | 需用户批准 |

## 3. 迁移判断：**需要迁移，编号 049**

### 3.1 结论

- **需要 049**：三块能力都缺结构，且不能靠现有表安全承载（逐项见 §3.2）。`049` 归本批；`050` 及以后未启用。P2-6 的 `048` 已合并/已应用预览，本批不动。
- **不新增 operation_type**：循环盘点差异回写复用 `inventory_operations.operation_type='stocktake.post'`（009 已允许），不改 `inventory_operation_type` CHECK、不改 `stock_journal` 列、不改报表类型映射；流水 `reason` 由服务端写成「循环盘点 `<单号>`：<用户原因>」以保留可追溯性。
- **不复用 `stocktakes`**：`stocktake_snapshots` 主键只有 `(stocktake_id, product_code)`、无货主，无法表达同仓同商品多货主的抽盘行；`stocktake_windows.active_warehouse` 唯一会把整仓锁死，与「不锁全仓」直接冲突；`stocktakes` 无周期/范围字段。改造 `stocktakes` 会同时冲击 P3-3b2b-1 桶层盘点与全仓盘点回写，风险大于新表。
- **桶层独立两张表**：桶层快照/读数按**完整桶键**（含 NULL 归一的 `batch_key`/`grade_key`）独立成表，与聚合层快照分开，避免在聚合快照主键上塞可选桶列；cell 暂停表用 `inventory_layer` + `piece_weight_grams=0` 表示聚合行、`>0` 表示桶行，一张表即可同时支撑两层守卫。
- **不复活 044 预留列**：`stock_buckets.last_location_code`/`last_stack_code`/`last_inbound_at` 是 `MULTI_OWNER_SPEC` 的「库位/垛位」旧意图，从未写入、无展示；本批不复用、不删除、不写入，按「历史预留列（未启用）」保留。粗位置口径只用本批新增的 `rough_area`/`packaging_trait`。

### 3.2 逐项核对

| 需求 | 现有结构 | 结论 |
|---|---|---|
| 异常包台账（数量/原因/日期/货主/仓/商品/批次/等级/备注、作废留痕） | 无任何表；自定义字段（P2-4/P2-5）是可搜索扩展值，不承载台账行/作废/编号 | **049 新表** |
| 粗位置（区域）与包装特征（选填、可后补） | `stock` 无位置列；`stock_buckets` 只有 044 预留 `last_*`（未启用） | **049 给两层加列 + 索引** |
| 循环盘点头（周期/范围/日期/状态/快照/进度/水位/回写操作） | `stocktakes` 无周期/范围列，整仓唯一窗口 | **049 新表 `cycle_counts`** |
| 循环盘点快照（按货主 + 商品，不可变） | `stocktake_snapshots` 无货主、主键不允许同商品多货主 | **049 新表 `cycle_count_snapshots`** |
| 循环盘点读数（包/吨独立、行版本） | `stocktake_readings` 无货主 | **049 新表 `cycle_count_readings`** |
| 桶层快照/读数（完整桶键、件数、行版本） | `stocktake_bucket_snapshots`/`stocktake_bucket_readings` 属全仓盘点单，不能表达循环盘点头 | **049 新表 `cycle_count_bucket_snapshots`/`cycle_count_bucket_readings`** |
| 库存格级暂停（聚合按仓+货主+商品；桶层按完整桶键；可释放、不可重复） | `stocktake_windows` 按仓唯一，粒度不符 | **049 新表 `cycle_count_cells`（含层与桶键列）** |
| 回写流水/审计/幂等 | `inventory_operations`（`stocktake.post`）、`stock_journal`、`operation_log`、`idempotent_commands` | 够用，不改 |
| 停用守卫（商品/仓库/货主被进行中循环盘点引用） | `master-data/references.ts` 只查 `stocktakes` | 代码扩展（t2），无结构变更 |
| 备份/恢复 | `maintenance/baseline.ts` 按 `information_schema` 全表取指纹，新表自动纳入；库存摘要只汇总 `stock`/`stock_buckets` | 无需改动 |

### 3.3 049 结构（t2 按此落 SQL，字段不可静默增减）

**A. `exception_packages`（异常包台账，只增不改，作废留痕）**

```sql
CREATE TABLE exception_packages (
  id CHAR(36) PRIMARY KEY,
  number VARCHAR(80) NOT NULL UNIQUE,
  owner_code VARCHAR(80) NOT NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_name_snapshot VARCHAR(200) NOT NULL,
  batch_id CHAR(36) NULL,
  batch_no_snapshot VARCHAR(64) NULL,
  grade VARCHAR(32) NULL,
  packages INT NOT NULL CHECK (packages > 0),
  reason_code VARCHAR(16) NOT NULL CHECK (reason_code IN ('damaged','wet','contaminated','other')),
  business_date DATE NOT NULL,
  remark VARCHAR(500) NULL,
  voided_at DATETIME(3) NULL,
  void_reason VARCHAR(500) NULL,
  voided_by VARCHAR(80) NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY exception_date_id (business_date, id),
  KEY exception_warehouse_date (warehouse_code, business_date, id),
  KEY exception_owner_date (owner_code, business_date, id),
  KEY exception_product (product_id),
  KEY exception_batch (batch_id, product_id),
  CONSTRAINT exception_owner_fk FOREIGN KEY (owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT exception_warehouse_fk FOREIGN KEY (warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT exception_product_owner_fk FOREIGN KEY (owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  CONSTRAINT exception_product_code_fk FOREIGN KEY (product_code) REFERENCES master_products(code) ON DELETE RESTRICT,
  CONSTRAINT exception_batch_product_fk FOREIGN KEY (batch_id, product_id)
    REFERENCES product_batches(id, product_id) ON DELETE RESTRICT,
  CONSTRAINT exception_created_by_fk FOREIGN KEY (created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT exception_voided_by_fk FOREIGN KEY (voided_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT exception_grade_batch_chk CHECK (batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT exception_grade_not_blank_chk CHECK (grade IS NULL OR CHAR_LENGTH(grade) > 0),
  CONSTRAINT exception_other_remark_chk CHECK (reason_code <> 'other' OR (remark IS NOT NULL AND CHAR_LENGTH(TRIM(remark)) > 0)),
  CONSTRAINT exception_void_chk CHECK ((voided_at IS NULL AND void_reason IS NULL AND voided_by IS NULL)
    OR (voided_at IS NOT NULL AND void_reason IS NOT NULL AND voided_by IS NOT NULL))
) ENGINE=InnoDB;
```

**B. `stock` / `stock_buckets` 粗位置与包装特征（信息字段，不进键）**

```sql
ALTER TABLE stock
  ADD COLUMN rough_area VARCHAR(64) NULL,
  ADD COLUMN packaging_trait VARCHAR(64) NULL,
  ADD COLUMN rough_location_updated_at DATETIME(3) NULL,
  ADD CONSTRAINT stock_rough_area_chk CHECK (rough_area IS NULL OR (CHAR_LENGTH(TRIM(rough_area)) > 0 AND CHAR_LENGTH(rough_area) <= 64)),
  ADD CONSTRAINT stock_packaging_trait_chk CHECK (packaging_trait IS NULL OR (CHAR_LENGTH(TRIM(packaging_trait)) > 0 AND CHAR_LENGTH(packaging_trait) <= 64)),
  ADD KEY stock_rough_area (warehouse_code, rough_area);
ALTER TABLE stock_buckets
  ADD COLUMN rough_area VARCHAR(64) NULL,
  ADD COLUMN packaging_trait VARCHAR(64) NULL,
  ADD COLUMN rough_location_updated_at DATETIME(3) NULL,
  ADD CONSTRAINT bucket_rough_area_chk CHECK (rough_area IS NULL OR (CHAR_LENGTH(TRIM(rough_area)) > 0 AND CHAR_LENGTH(rough_area) <= 64)),
  ADD CONSTRAINT bucket_packaging_trait_chk CHECK (packaging_trait IS NULL OR (CHAR_LENGTH(TRIM(packaging_trait)) > 0 AND CHAR_LENGTH(packaging_trait) <= 64)),
  ADD KEY bucket_rough_area (warehouse_code, rough_area);
```

**C. `cycle_counts`（循环盘点头）**

```sql
CREATE TABLE cycle_counts (
  id CHAR(36) PRIMARY KEY,
  number VARCHAR(80) NOT NULL UNIQUE,
  warehouse_code VARCHAR(80) NOT NULL,
  inventory_layer VARCHAR(16) NOT NULL DEFAULT 'aggregate' CHECK (inventory_layer IN ('aggregate','bucket')),
  cycle_type VARCHAR(16) NOT NULL CHECK (cycle_type IN ('weekly','monthly','quarterly')),
  scope_kind VARCHAR(16) NOT NULL CHECK (scope_kind IN ('area','products','sample')),
  scope_area VARCHAR(64) NULL,
  sample_percent TINYINT UNSIGNED NULL,
  business_date DATE NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'counting' CHECK (status IN ('counting','completed','voided')),
  snapshot_at DATETIME(3) NOT NULL,
  journal_watermark BIGINT UNSIGNED NOT NULL,
  snapshot_hash CHAR(64) NOT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  line_count INT UNSIGNED NOT NULL,
  next_due_on DATE NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  closed_at DATETIME(3) NULL,
  close_reason VARCHAR(500) NULL,
  operation_id CHAR(36) NULL UNIQUE,
  active_warehouse VARCHAR(80) GENERATED ALWAYS AS (IF(status='counting', warehouse_code, NULL)) STORED,
  UNIQUE KEY cycle_active_warehouse (active_warehouse),
  KEY cycle_status_date (status, business_date, id),
  KEY cycle_warehouse_date (warehouse_code, business_date, id),
  KEY cycle_due (next_due_on),
  CONSTRAINT cycle_warehouse_fk FOREIGN KEY (warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_created_by_fk FOREIGN KEY (created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT cycle_operation_fk FOREIGN KEY (operation_id) REFERENCES inventory_operations(id) ON DELETE RESTRICT,
  CONSTRAINT cycle_scope_area_chk CHECK ((scope_kind = 'area' AND scope_area IS NOT NULL AND CHAR_LENGTH(TRIM(scope_area)) > 0)
    OR (scope_kind <> 'area' AND scope_area IS NULL)),
  CONSTRAINT cycle_sample_chk CHECK ((scope_kind = 'sample' AND sample_percent BETWEEN 1 AND 100)
    OR (scope_kind <> 'sample' AND sample_percent IS NULL))
) ENGINE=InnoDB;
```

**D. `cycle_count_snapshots`（不可变快照，按货主 + 商品）**

```sql
CREATE TABLE cycle_count_snapshots (
  cycle_count_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  packages INT NOT NULL CHECK (packages >= 0),
  weight_tonnes DECIMAL(12,4) NOT NULL CHECK (weight_tonnes >= 0),
  PRIMARY KEY (cycle_count_id, owner_code, product_code),
  KEY cycle_snapshot_product (cycle_count_id, product_id),
  CONSTRAINT cycle_snapshot_head_fk FOREIGN KEY (cycle_count_id) REFERENCES cycle_counts(id) ON DELETE RESTRICT,
  CONSTRAINT cycle_snapshot_owner_fk FOREIGN KEY (owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_snapshot_product_owner_fk FOREIGN KEY (owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  CONSTRAINT cycle_snapshot_product_code_fk FOREIGN KEY (product_code) REFERENCES master_products(code) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TRIGGER cycle_count_snapshot_no_update BEFORE UPDATE ON cycle_count_snapshots
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cycle count snapshots are immutable';
CREATE TRIGGER cycle_count_snapshot_no_delete BEFORE DELETE ON cycle_count_snapshots
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cycle count snapshots are immutable';
```

**E. `cycle_count_readings`（读数，包/吨独立，行版本）**

```sql
CREATE TABLE cycle_count_readings (
  cycle_count_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  packages INT NULL CHECK (packages IS NULL OR packages >= 0),
  weight_tonnes DECIMAL(12,4) NULL CHECK (weight_tonnes IS NULL OR weight_tonnes >= 0),
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  updated_by VARCHAR(80) NULL,
  updated_at DATETIME(3) NULL,
  PRIMARY KEY (cycle_count_id, owner_code, product_code),
  CONSTRAINT cycle_reading_snapshot_fk FOREIGN KEY (cycle_count_id, owner_code, product_code)
    REFERENCES cycle_count_snapshots(cycle_count_id, owner_code, product_code) ON DELETE RESTRICT,
  CONSTRAINT cycle_reading_updated_by_fk FOREIGN KEY (updated_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT cycle_reading_pair_chk CHECK ((packages IS NULL) = (weight_tonnes IS NULL))
) ENGINE=InnoDB;
```

**F. `cycle_count_bucket_snapshots`（件重桶层不可变快照，完整桶键）**

```sql
CREATE TABLE cycle_count_bucket_snapshots (
  cycle_count_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  batch_id CHAR(36) NULL,
  grade VARCHAR(32) NULL,
  batch_key CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED,
  grade_key VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED,
  piece_weight_grams INT NOT NULL,
  pieces INT NOT NULL CHECK (pieces >= 0),
  PRIMARY KEY (cycle_count_id, owner_code, product_code, batch_key, grade_key, piece_weight_grams),
  KEY cycle_bucket_snapshot_product (cycle_count_id, product_id),
  KEY cycle_bucket_snapshot_batch (batch_id, product_id),
  CONSTRAINT cycle_bucket_snapshot_head_fk FOREIGN KEY (cycle_count_id) REFERENCES cycle_counts(id) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_snapshot_owner_fk FOREIGN KEY (owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_snapshot_product_owner_fk FOREIGN KEY (owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_snapshot_batch_product_fk FOREIGN KEY (batch_id, product_id)
    REFERENCES product_batches(id, product_id) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_snapshot_weight_chk CHECK (piece_weight_grams > 0 AND MOD(piece_weight_grams,100) = 0),
  CONSTRAINT cycle_bucket_snapshot_grade_batch_chk CHECK (batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT cycle_bucket_snapshot_grade_not_blank_chk CHECK (grade IS NULL OR CHAR_LENGTH(grade) > 0)
) ENGINE=InnoDB;
CREATE TRIGGER cycle_count_bucket_snapshot_no_update BEFORE UPDATE ON cycle_count_bucket_snapshots
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cycle count bucket snapshots are immutable';
CREATE TRIGGER cycle_count_bucket_snapshot_no_delete BEFORE DELETE ON cycle_count_bucket_snapshots
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cycle count bucket snapshots are immutable';
```

**G. `cycle_count_bucket_readings`（逐桶读数，NULL=未盘，行版本）**

```sql
CREATE TABLE cycle_count_bucket_readings (
  cycle_count_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  batch_id CHAR(36) NULL,
  grade VARCHAR(32) NULL,
  batch_key CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED,
  grade_key VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED,
  piece_weight_grams INT NOT NULL,
  pieces INT NULL CHECK (pieces IS NULL OR pieces >= 0),
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  updated_by VARCHAR(80) NULL,
  updated_at DATETIME(3) NULL,
  PRIMARY KEY (cycle_count_id, owner_code, product_code, batch_key, grade_key, piece_weight_grams),
  CONSTRAINT cycle_bucket_reading_snapshot_fk FOREIGN KEY (
    cycle_count_id, owner_code, product_code, batch_key, grade_key, piece_weight_grams)
    REFERENCES cycle_count_bucket_snapshots(
      cycle_count_id, owner_code, product_code, batch_key, grade_key, piece_weight_grams) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_reading_updated_by_fk FOREIGN KEY (updated_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_reading_weight_chk CHECK (piece_weight_grams > 0 AND MOD(piece_weight_grams,100) = 0),
  CONSTRAINT cycle_bucket_reading_grade_batch_chk CHECK (batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT cycle_bucket_reading_grade_not_blank_chk CHECK (grade IS NULL OR CHAR_LENGTH(grade) > 0)
) ENGINE=InnoDB;
```

**H. `cycle_count_cells`（库存格/桶键级暂停；释放保留历史行）**

```sql
CREATE TABLE cycle_count_cells (
  cycle_count_id CHAR(36) NOT NULL,
  inventory_layer VARCHAR(16) NOT NULL CHECK (inventory_layer IN ('aggregate','bucket')),
  warehouse_code VARCHAR(80) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  batch_id CHAR(36) NULL,
  grade VARCHAR(32) NULL,
  batch_key CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED,
  grade_key VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED,
  piece_weight_grams INT NOT NULL DEFAULT 0,
  released_at DATETIME(3) NULL,
  active_flag TINYINT GENERATED ALWAYS AS (IF(released_at IS NULL, 1, NULL)) STORED,
  PRIMARY KEY (cycle_count_id, owner_code, product_code, batch_key, grade_key, piece_weight_grams),
  UNIQUE KEY cycle_active_cell (
    warehouse_code, owner_code, product_code, batch_key, grade_key, piece_weight_grams, active_flag),
  KEY cycle_cell_lookup (warehouse_code, owner_code, product_code, inventory_layer),
  CONSTRAINT cycle_cell_head_fk FOREIGN KEY (cycle_count_id) REFERENCES cycle_counts(id) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_warehouse_fk FOREIGN KEY (warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_owner_fk FOREIGN KEY (owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_product_owner_fk FOREIGN KEY (owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_product_code_fk FOREIGN KEY (product_code) REFERENCES master_products(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_batch_product_fk FOREIGN KEY (batch_id, product_id)
    REFERENCES product_batches(id, product_id) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_layer_chk CHECK (
    (inventory_layer = 'aggregate' AND piece_weight_grams = 0 AND batch_id IS NULL AND grade IS NULL)
    OR (inventory_layer = 'bucket' AND piece_weight_grams > 0 AND MOD(piece_weight_grams,100) = 0)),
  CONSTRAINT cycle_cell_grade_batch_chk CHECK (batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT cycle_cell_grade_not_blank_chk CHECK (grade IS NULL OR CHAR_LENGTH(grade) > 0)
) ENGINE=InnoDB;
```

### 3.4 注册、回退与旧库

- `apps/api/src/db/migrate.ts` 注册 `049_p3_0e_exception_cycle_count`，`guardedTables` = 上述 7 张新表；新增 `guardP3_0EDown`：
  - 任一新表非空 → 拒绝回退；
  - `stock`/`stock_buckets` 存在非空 `rough_area`/`packaging_trait`/`rough_location_updated_at` → 拒绝回退（删列即丢业务记录）；
  - 触发器用 `DROP TRIGGER IF EXISTS`（演练可先手工拆触发器等对象）；down 顺序：cells → bucket readings → bucket snapshots → readings → snapshots → cycle_counts → exception_packages → 索引/列。
- `schema-support.ts` 增 `p3_0eReady(db)`（7 张表 + `cycle_counts.inventory_layer` + `stock.rough_area` + `stock_buckets.rough_area` 列存在，按 `readCacheClock` 缓存）。未应用 049 的旧库：
  - 异常包/粗位置/循环盘点接口 **fail closed**：409 `SCHEMA_NOT_MIGRATED`（中文「数据库未应用 P3-0e 迁移（049），该功能暂不可用」），不 500；
  - 循环盘点 cell 守卫 **no-op**；日常入/出库/调整/撤销/更正/盘点路径行为不变；
  - 现有读写 SQL 不得引用新列/新表，除非 `p3_0eReady` 为真。
- **不修改 044–048**；`stocktake_windows`/`stocktake_*` 结构不动。

## 4. 异常包台账（字段级）

### 4.1 定位与不变量

异常包 = **现场发现包装异常（破包、受潮、污染等）的包数量记录**。它是**记录台账，不是库存动作**：既不改变库存，也不要求先登记才能出库；不绑定到具体包/件/条码/托盘，不生成任务，不拦截任何单据。

必须守住（t2 单测与 t4 复核逐条断言）：

1. 登记/作废 **零库存副作用**：前后 `stock`、`stock_buckets`、`stock_journal`、`inventory_operations` 行数/内容指纹不变；
2. 不参与可用量、待发、库龄、报表、盘点差异、成本/对账；
3. 不写 `stocktake_windows`，不影响入/出库确认与任何守卫；
4. 台账行**只增不改**：创建后数量/原因/日期/商品/批次/等级不可编辑，错误走「作废 + 重新登记」；
5. 作废不删除行，保留原值与作废人/时间/原因；
6. 无条码、无扫码、无包装绑定、无件级追溯。

### 4.2 字段（对应 §3.3 A）

| 字段 | 键 | 类型/必填 | 说明 |
|---|---|---|---|
| 单号 | `number` | VARCHAR(80) 系统 | `YC-<YYYYMMDD>-<10 位十六进制>`；列表显示，内部 id 不展示 |
| 货主 | `owner_code` | FK 必填 | 必须等于商品所属货主（复合外键兜底）；新单不预选默认货主 |
| 仓库 | `warehouse_code` | FK 必填 | 启用仓库 |
| 商品 | `product_id` + `product_code` | FK 必填 | `product_code` 为历史别名；列表显示品名·规格 |
| 商品名称快照 | `product_name_snapshot` | VARCHAR(200) 必填 | 登记时冻结；商品改名不回写 |
| 商品规格快照 | `product_model_snapshot` | VARCHAR(200) 可空 | 登记时冻结；商品改规格不回写。**P6-2 迁移 057 新增**；历史行按迁移时 `master_products.model` 回填（best-effort，非登记时值） |
| 批次 | `batch_id` | FK 可空 | 必须存在且属于该商品/货主；不要求批次启用（停用批次仍可登记，历史记录不受影响） |
| 批号快照 | `batch_no_snapshot` | VARCHAR(64) 可空 | 批次改名不回写 |
| 等级 | `grade` | VARCHAR(32) 可空 | **等级依附批次**：有等级必须有批次；无批次=无等级；空串拒绝 |
| 包数 | `packages` | INT 必填 | **> 0** 整数；只记包数，不记吨/件/件重；不做 100g 或吨位换算 |
| 原因 | `reason_code` | 必填 | `damaged` 破损 / `wet` 受潮 / `contaminated` 污染 / `other` 其他；`other` 必须填备注 |
| 日期 | `business_date` | DATE 必填 | 异常发生日；缺省今天；**禁止未来日期**；允许历史日期（不校验会计期间，本表不产生流水） |
| 备注 | `remark` | VARCHAR(500) 可空 | 可写文本单号/位置等，仅文本，不解析、不建外键 |
| 作废 | `voided_at`/`void_reason`/`voided_by` | 可空 | 三者同时有值或同时为空；作废原因 1–500 字 |
| 登记人/时间 | `created_by`/`created_at`/`updated_at` | 系统 | `updated_at` 只随作废变化 |

### 4.3 校验、权限与审计

- 校验：货主/仓库/商品存在且启用（停用主数据只能读历史，不得新增引用；与现有主数据守卫一致）；商品必须属货主；批次只需存在且属该商品/货主（停用批次允许）；`packages>0` 且 ≤ 1,000,000；原因白名单；`other` 备注必填；日期非未来；等级依附批次；单号服务端生成不接收。
- 权限：登记 = admin/operator；作废 = **admin only**（台账纠错属更正类，按 041 口径）。
- 审计：`exception_package.create`（after 全量业务字段，含名称/规格快照）、`exception_package.void`（**before = 完整原行**；after = 原行 + 作废原因/人/时间）；`target_id` = 台账 id；列表不出现 UUID。P6-2 只补字段，不新增审计动作。
- 幂等：登记/作废均要求 `Idempotency-Key`，同键同正文重放原结果，异正文 409。
- 并发：作废以 `voided_at IS NULL` 条件更新，重复作废 409 `EXCEPTION_PACKAGE_VOIDED`；登记无需行锁。

### 4.4 API（web 通道）

| 方法/路径 | 说明 |
|---|---|
| `GET /exception-packages` | 列表：`dateFrom`/`dateTo`（缺省本月）、`warehouseCode`、`ownerCode`、`productKeyword`（**快照名/编码/规格快照**，转义 LIKE `%/_`）、`reason`、`status`（`active`/`voided`/全部）、`page`/`pageSize`（20/50/100/200）、`sortBy=date\|packages`；返回单号/日期/货主/仓库/**`productNameSnapshot`/`productModelSnapshot`**/批号/等级/包数/原因中文/备注/状态/登记人/登记时间；`total` 按筛选计数（可含已作废），**合计 `{packages}` 只含未作废（有效）行**；因 `status=voided` 时合计自然为 0。**不再返回当前主数据的 `productName`/`productModel`**（见 §15.3）。 |
| `POST /exception-packages` | 登记（正文 `ownerCode`/`warehouseCode`/`productCode`/`batchId?`/`grade?`/`packages`/`reason`/`businessDate`/`remark?`）；返回台账行（含名称/规格快照）。列表即台账全量视图，不提供单独详情端点。 |
| `POST /exception-packages/:id/void` | 作废：原因必填；admin；返回作废后行。 |

错误码：`EXCEPTION_PACKAGE_NOT_FOUND`(404)、`EXCEPTION_PACKAGE_VOIDED`(409)、`EXCEPTION_PACKAGE_INVALID`(422，数量/日期/原因/等级/批次/备注)、`SCHEMA_NOT_MIGRATED`(409)。契约放 `packages/contracts/src/exception-packages.ts`，文案映射集中（原因/状态中文），OpenAPI 由 `npm run openapi` 生成。

## 5. 粗位置与包装特征（库存信息字段）

### 5.1 落点决策：落在**库存行**，不入入库单

- **主存储**：`stock`（聚合层 live 行，`source_del_flag=0`）与 `stock_buckets`（`is_shadow=0` 实桶行）各持一份：`rough_area`（区域）、`packaging_trait`（包装特征）、`rough_location_updated_at`（最近更新时间）。
- **维护入口**：库存概览页（聚合层视图、件重桶层视图）行内「更新粗位置」抽屉；可清空、可后补；不新增路由。
- **为什么不在入库单加字段**：粗位置/包装特征是**实物存放信息**，不是单据数量事实；入库单确认后即历史凭证，位置可后补、可调整，写进入库行会造成「单据快照 vs 当前存放」两套事实与回写歧义，并波及入库确认/撤销/更正事务。`PRODUCT_MASTER` §5 的「入库缺口」由库存页维护覆盖；若现场确需入库即填，另立批次（本批不做）。
- **不进库存键**：两列不参与主键/唯一键/`source_del_flag`/桶键，不参与任何库存数量、金额、负库存、盘点差异、报表与可用量计算；同仓同商品不同层可各自维护不同值（不自动同步）。
- **不建库位档案**：不做库位/垛位主数据、不做编码校验、不做容量/占用、不做移库/移垛、不做任务分配；输入为自由文本（≤64，去首尾空白，空串存 NULL）。
- **候选值**：只读接口返回该仓已有非空值去重列表用于联想，**不是主数据**，无增删改入口；候选为空时允许直接输入。

### 5.2 语义与不变量

1. 只允许更新**已存在的 live 行**：聚合层 `stock(warehouse, owner, product, source_del_flag=0)`；桶层完整桶键（仓+货主+商品 UUID+批次?+等级?+具体件重克）且 `is_shadow=0`。目标不存在 → 404（聚合层 `STOCK_CELL_NOT_FOUND`；桶层复用 `BUCKET_NOT_FOUND` 422，与桶调整一致），**不新建库存行/桶**。
2. 更新不写 `stock_journal`、不写 `inventory_operations`、不改包/吨/件数、不触发任何盘点/关账/影子切换守卫；仅写一行 `operation_log` 审计。
3. 聚合层与桶层互相独立；不因更新聚合行而改同商品实桶，反之亦然。
4. 允许在盘点/循环盘点/关账期间更新（不影响数量与账期）；不改变循环盘点已固定的区域快照。
5. 更新后 `rough_location_updated_at = UTC_TIMESTAMP(3)`；未提交的字段保持不变（`PATCH` 语义：未出现的键不修改，显式 `null` 清空，空串按 `null` 处理）。

### 5.3 API（web 通道，admin/operator 均可）

| 方法/路径 | 说明 |
|---|---|
| `PATCH /stock/rough-location` | 正文：`layer`（`aggregate`\|`bucket`）、`warehouseCode`、`ownerCode`、`productCode`、`bucket?`（桶层必填：`batchId?`/`grade?`/`pieceWeightGrams`）、`roughArea?`、`packagingTrait?`；返回更新后行与审计提示。幂等（同值重复提交只写一次审计或写一次无变化审计，二者择一由 t2 固定并测）。 |
| `GET /stock/rough-locations/options?warehouseCode=` | 返回 `{ areas: string[], traits: string[] }`：该仓 live 行非空值去重（≤200，按出现频次/字典序由 t2 固定）；只读、不建档案。 |

错误码：`STOCK_CELL_NOT_FOUND`(404)、`BUCKET_NOT_FOUND`(422，复用)、`ROUGH_LOCATION_INVALID`(422，长度/空白/字符非法)、`SCHEMA_NOT_MIGRATED`(409)。读模型：`/web/lists/stock` 聚合行返回 `roughArea`/`packagingTrait`；`/stock/buckets` 每行返回自己的值；全部层合并行返回聚合行值（页面在全部层视图**不展示**这两列，见 §10）。审计：`stock.rough_location.update`（kind=stock，before/after 含层、完整键、区域/包装特征），`target_id` = `warehouseCode/ownerCode/productCode`（桶层追加桶键摘要），列表不展示 UUID。

## 6. 循环盘点

### 6.1 定位与「与全仓盘点关系」

- **目标**：在不停整仓作业的前提下，按周/月/季抽一部分库存核对实物，差异按盘点口径回写。
- **新单据类型**：`cycle_counts` + 快照/读数/cell 暂停；**独立于 `stocktakes`**，不出现在 `/stocktakes` 列表，不写 `stocktake_windows`。**一张单只盘一层**：`inventory_layer='aggregate'` 盘聚合层包/吨；`'bucket'` 盘件重桶层逐桶件数（完整桶键）。
- **两层范围**：聚合层按仓 + 货主 + 商品的包/吨；桶层按仓 + 货主 + 商品 + 可选批次 + 可选等级 + 具体件重克的实桶件数。两层可分别循环盘，但**同仓同一时间只允许一张进行中循环盘点**（串行）。
- **与全仓盘点**：

| 维度 | 全仓盘点（现有 `stocktakes`，不变） | 循环盘点（本批 `cycle_counts`） |
|---|---|---|
| 范围 | 整仓（或指定商品）快照 | 抽盘：区域 / 指定商品 / 随机比例 |
| 暂停粒度 | **整仓窗口**（`stocktake_windows` 唯一） | **仅被抽中的库存格**（`cycle_count_cells`） |
| 同仓并发 | 同仓同时 1 张，串行 | 同仓同时最多 1 张；与全仓盘点**互斥** |
| 层 | 聚合层或桶层（047） | **聚合层或件重桶层**（本批，一张单只盘一层） |
| 盲盘/发现行/导出 | 有（既有） | 无（延期） |
| 差异回写 | `stocktake.post`，整仓窗口释放 | `stocktake.post`；聚合层写聚合流水，桶层只改实桶件数与桶流水；释放 cell 暂停 |
| 周期 | 无 | 周/月/季 + 到期提示 |

- `MULTI_OWNER_SPEC` §13.3 / Q9「整仓锁 + 同仓串行」**继续只适用于全仓盘点**；循环盘点按行带货主、cell 级暂停，不使用整仓窗口，也不适用 G1「一商品一货主」推断（每行货主显式）。该边界写入 `DECISION_LOG` P3E-6。
- 互斥实现：建循环盘点时若该仓存在 `stocktake_windows` 活动窗口 → 409 `CYCLE_COUNT_WAREHOUSE_PAUSED`；建全仓盘点时若该仓存在进行中循环盘点 → 409（`CYCLE_COUNT_ACTIVE_EXISTS`，全仓盘点建单侧复用中文提示与码，t2 固定）。同时可依赖 `cycle_counts.active_warehouse` 唯一键兜底并发。

### 6.2 范围与抽盘（创建时一次固定）

| `scope_kind` | 选行规则 | 约束 |
|---|---|---|
| `area` 按区域 | 该仓 `rough_area = scope_area`、`source_del_flag=0` 且 `(packages>0 OR weight_tonnes>0)` 的聚合行；每行带自己的货主；商品只需未软删（有历史库存的停用商品也可盘） | 区域必填（去空白 ≤64）；无匹配 → 422 `CYCLE_COUNT_SCOPE_EMPTY`；区域为自由文本，不做档案校验 |
| `products` 指定商品 | 显式商品列表（≤200），商品须 `inventory_eligible=1`、`source_del_flag=0`、所属货主启用；按「仓 × 商品所属货主 × 商品」生成行，**允许零账面行**（该仓无该 cell 或余额为 0）；停用但有历史库存的商品允许（与区域口径一致） | 全部商品都无资格 → 422；零账面行在页面标「零账面」，用于发现盘盈 |
| `sample` 随机抽盘 | 该仓全部 live 聚合正余额行（商品未软删），按 `CRC32(CONCAT(cycle_count_id, owner_code, product_code))` 升序取前 `max(1, CEIL(总行数 × sample_percent / 100))` 行 | `sample_percent` 1–100 必填；同单可复算（id 为种子），跨轮不同 |

- 行集上限 2,000；超过 → 422 `CYCLE_COUNT_SCOPE_INVALID`（提示缩小范围）。快照行 = 行集；`line_count` 与 `snapshot_hash` 落头；创建后范围不可改、不提供刷新快照（只能作废重建）。
- **桶层选行**：`area` 取该仓 `stock_buckets.is_shadow=0 AND pieces>0 AND rough_area=scope_area`；`products` 取所选商品的全部实桶（`pieces>0`，无零账面行）；`sample` 在全部正件数实桶中按 `CRC32(CONCAT(id, owner_code, product_code, batch_key, grade_key, piece_weight_grams))` 取前 N。无实桶 → 422 `CYCLE_COUNT_SCOPE_EMPTY`（桶层不生成零快照、无发现行）。
- 创建事务顺序固定：`lockInventoryWriter`（与所有库存写入串行）→ 校验仓库/货主启用、互斥与 `active_warehouse` 唯一 → 按层读 live 行生成行集并写对应快照/读数占位（聚合包/吨 NULL、桶件数 NULL）→ 为每行写一条 `cycle_count_cells`（聚合层 `piece_weight_grams=0`、桶层完整桶键；`released_at NULL`）→ 头/审计/幂等。**快照与 cell 暂停在同一事务内建立**，不存在「快照已定但未锁」的窗口；任一 cell 已被占用 → 409（同仓唯一已先拦，保留兜底）。
- `journal_watermark` = 创建时该仓 `stock_journal`（`source_del_flag=0`）`MAX(id)`，仅作审计/backstop，不用于阻止其他格写入。
- 货主停用/仓库停用：进行中循环盘点涉及的货主/仓库/商品算「进行中引用」，`master-data/references.ts` 增查（`kind='cycle_count'`，单号中文），阻止停用。

### 6.3 周期与到期提示

- `cycle_type`：`weekly` 周盘 / `monthly` 月盘 / `quarterly` 季盘；只作节奏与提示，**不阻止**同周期多次抽盘（不同区域可多次）。
- `business_date`：盘点日期，缺省今天，禁止未来；`next_due_on` 在**回写完成**时写入 = `DATE(closed_at + 8h) + 周期`（周=+7 天、月=+1 自然月、季=+3 自然月；月末按 MySQL `DATE_ADD` 结果，不手写 30 天）。
- 到期提示：`GET /cycle-counts/due` 返回各启用仓库的最近一张已完成循环盘点（`lastCountedOn`/`cycleType`/`nextDueOn`）与 `overdue`（今天 > `nextDueOn`）；从未盘过返回 `nextDueOn=null`、`overdue=false`，页面显示「未安排循环盘点」。**只在循环盘点列表展示，不进入工作台待办/消息通知**（延期）。
- 作废单不推进到期（`next_due_on` 只在 completed 时写）。

### 6.4 读数规则（沿用 `STOCKTAKE_SPEC` §5/§11 的既有口径）

- 包数、吨数独立录入与校验；空值 = 未盘（不当作 0）；实盘包数 ≥ 0；吨数 ≥ 0；吨数默认按「系统吨数 ÷ 系统包数 × 实盘包数」折算（按整数克算后四舍五入到 100g），可手工覆盖；系统包数为 0 的行（含零账面行）**吨数必填**。
- 聚合层单行保存：`PUT /cycle-counts/:id/readings`，正文含 `ownerCode`/`productCode`/`actual{packages,weightGrams}`/`expectedRevision`；
- 件重桶层逐桶保存：`PUT /cycle-counts/:id/bucket-readings`，正文含 `ownerCode`/`productCode`/`batchId?`/`grade?`/`pieceWeightGrams`/`pieces`/`expectedRevision`（完整桶键由快照决定，不在范围 → 422 `CYCLE_COUNT_LINE_MISSING`）。
- 行版本冲突 409 `STALE_READING`（复用现有文案）且不丢输入；每次保存递增行 `revision` 与头 `revision`，写 `cycle_count.reading` 审计（before/after 实盘值）。要求 `Idempotency-Key`（同 `stocktake.reading`）；层不匹配 422 `CYCLE_COUNT_LAYER_MISMATCH`。
- 只有 `status='counting'` 可录；终态只读 409 `CYCLE_COUNT_CLOSED`。明盘实时显示差异；**无盲盘**。
- 不支持批量/键盘/只看差异/只看未盘（延期，与聚合盘点一致）。

### 6.5 库存格暂停（cell 锁）与并发

- 暂停语义：创建后到回写/作废前，**只**阻止被抽中格的数量变动：聚合层单 = 阻止该 `(仓+货主+商品)` 的聚合数量变动（不阻止桶层）；桶层单 = 阻止该**完整桶键**的桶写入（不阻止聚合层、不阻止同商品其他桶键）。同仓其他 cell、其他仓库照常。
- 暂停的实现是持久化行（`cycle_count_cells.active_flag`），不是长事务/数据库锁；全局库存写锁只用于串行写入口（沿用 `lockInventoryWriter`）。
- 守卫函数两组：`assertAggregateCellsOpen(db, warehouse, cells)` 按 `(warehouse, owner, product)` 匹配 `inventory_layer='aggregate'` 的活动格；`assertBucketCellsOpen(db, warehouse, keys)` 按完整桶键（含 `batch_key`/`grade_key` NULL 归一）匹配 `inventory_layer='bucket'` 的活动格。命中 → 409 `CYCLE_COUNT_CELL_PAUSED`（中文消息带单号与「循环盘点」入口）；两条查询都只发一条 SQL、无 049 或表为空 no-op。
- 插入点（详细见 §7）：聚合层入库确认（`package_tonne` 行）、出库确认/分批/调整/撤销/更正中的聚合部分、聚合库存调整、切换提升；桶层件重入库、出库扣桶、撤销/更正桶部分、桶级调整；**日期更正不加守卫**。
- 读路径（库存列表/流水/报表/截止库存/看板）**不因循环盘点改变口径**；不新增「盘点中」过滤，避免把暂停写成库存冻结。

### 6.6 差异预览与回写

- 预览 `GET /cycle-counts/:id/preview`（只读）：返回逐行快照/实盘/差异、合计（盘盈/盘亏行数与包/吨；桶层按件数/折吨）、阻断项、`token`。阻断项：未录完、商品失效（停用/删除/无库存资格）、**当前库存 ≠ 快照**（聚合包/吨或桶件数漂移）、cell 暂停归属异常、当前月已关账（按操作上海日；早于 post 暴露，post 仍以 409 兜底且零写入）。token 绑定头 `revision` + 全部读数版本集合 + `snapshot_hash` + `journal_watermark`；任一变化使旧 token 失效（409 `CYCLE_COUNT_STALE`）。
- 回写 `POST /cycle-counts/:id/post`（幂等）：正文 `reason`（必填 1–500）+ `expectedRevision` + `expectedToken`；**无未入账 ACK**（其他 cell 的单据不影响本格快照，cell 已暂停，锁外无并发写）。事务顺序：
  1. `lockInventoryWriter` → 锁 `cycle_counts` 头（`FOR UPDATE`，状态是唯一闸门）→ 按层锁定本单涉及的行：聚合层按 `(owner_code, product_code)` 排序锁现有 `stock` 行（零账面行没有行可锁，由全局写锁串行 + 回写前复验兜底）；桶层按 `(owner_code, product_id, batch_key, grade_key, piece_weight_grams)` 排序锁 `stock_buckets` 实桶行 → 锁 `cycle_count_cells` 活动行；
  2. 重放幂等 → 状态/版本/token/预览阻断项复验；
  3. **逐行校验当前库存 = 快照**：聚合层零账面行当前必须不存在或包/吨为 0；桶层当前实桶件数必须等于快照（缺桶/件数变化即漂移）；不等 → 409 不写；读数完整；商品仍存在、未软删且 `inventory_eligible=1`（停用但仍有资格的商品允许）；
  4. 计算 `delta = 实盘 − 快照`，**只写差异行**：
     - 聚合层：`stock` 按主键 UPSERT（显式 `source_del_flag=0`；零账面盘盈则插入 0→N）、`stock_journal`（`packages_delta/tonnes_delta` + 前后值，`inventory_layer='aggregate'` 且 **`product_id`/`batch_id`/`grade`/`pieces_*` 全 NULL**（满足 045 `journal_layer_values` 聚合分支）、`effective_date=操作上海日`、`effective_date_source='operation'`）；零差异行不写流水；
     - 桶层：只 `UPDATE stock_buckets SET pieces=? WHERE <完整桶键> AND is_shadow=0 AND pieces=<快照件数>`（每次更新必须恰好 1 行，否则 409）+ `insertBucketJournal`（`inventory_layer='bucket'`、完整桶键、`pieces_delta/before/after`、聚合列与前后值全 0）；**不写 `stock`、不写聚合流水、不置 0、不新建桶键、零差异不写流水**；
  5. 聚合层 `assertNoShadowSwitch`（按差异 cell，正常已被 §7 守卫拦截，保留 backstop）；两层都 `assertPeriodsOpen`（操作日；关账月 409 `PERIOD_CLOSED`，零写入）；
  6. 释放本单全部 cell（`released_at`）→ 头 `completed`、`operation_id`、`closed_at`、`close_reason`、`next_due_on` → 审计（before=预览摘要，after=头+差异摘要）→ 幂等结果。
  - `inventory_operations`：`operation_type='stocktake.post'`、`target_id=cycle_count.id`、`reason='循环盘点 <单号>：<用户原因>'`（总长 ≤500，超长拒绝 422，不截断）。
  - 任一步失败整笔回滚：库存/流水/头状态/cell 释放均不发生；单保持 `counting` 可重试。
- 差异符号：盘盈 `+`、盘亏 `−`；实盘 0 且快照 >0 = 盘亏清空，允许；负库存不可能（实盘 ≥0）。
- **不写 `stocktake_windows`、不写 `stocktake_*`、不建发现行、不把差异伪装成入库/出库**；聚合层单不写桶层，桶层单不写聚合层（只写实桶与桶流水）。

### 6.7 作废

- 仅 `counting` 可作废（`reason` 必填）；不改库存/流水、不删快照/读数/cell 行（只 `released_at`）、释放暂停；写 `cycle_count.void` 审计；终态不可重开，只能新建。
- 作废不写 `next_due_on`；重复作废 409 `CYCLE_COUNT_CLOSED`。

### 6.8 错误码（新增，页面只显示中文）

| code | HTTP | 场景 |
|---|---|---|
| `CYCLE_COUNT_NOT_FOUND` | 404 | 单不存在 |
| `CYCLE_COUNT_CLOSED` | 409 | 已完成/已作废仍录入、回写、作废 |
| `CYCLE_COUNT_ACTIVE_EXISTS` | 409 | 同仓已有进行中循环盘点（含全仓盘点建单侧提示） |
| `CYCLE_COUNT_WAREHOUSE_PAUSED` | 409 | 该仓有进行中全仓盘点，不能建循环盘点 |
| `CYCLE_COUNT_SCOPE_INVALID` | 422 | 范围/区域/商品/比例非法、行集超 2000、商品无资格 |
| `CYCLE_COUNT_SCOPE_EMPTY` | 422 | 区域/随机/商品在该仓无可盘行（商品范围至少需 1 个有效商品） |
| `CYCLE_COUNT_INCOMPLETE` | 422 | 存在未盘行（或零账面行未填吨） |
| `CYCLE_COUNT_STALE` | 409 | token/版本失效、库存偏离快照、cell 归属异常 |
| `CYCLE_COUNT_CELL_LOCK_LOST` | 409 | 预览发现活动 cell 数与行数不符（暂停归属异常） |
| `CYCLE_COUNT_CHANGE_MISMATCH` | 409 | 回写实际变化行数与预览 changedCount 不符（事务回滚） |
| `CYCLE_COUNT_PRODUCT_INVALID` | 409 | 预览阻断：抽盘商品已停用/删除/无库存资格 |
| `PERIOD_CLOSED` | 409 | 预览阻断/回写拒绝：当前月已关账（复用） |
| `CYCLE_COUNT_CELL_PAUSED` | 409 | 写入命中被暂停的库存格（守卫） |
| `CYCLE_COUNT_LAYER_MISMATCH` | 422 | 聚合层单调用桶层录入或反之 |
| `CYCLE_COUNT_LINE_MISSING` | 422 | 商品/桶键不在本次抽盘范围 |
| `CYCLE_COUNT_REASON_TOO_LONG` | 422 | 「循环盘点 <单号>：原因」超过 500 字 |
| `STALE_READING` | 409 | 行版本冲突（复用） |
| `SCHEMA_NOT_MIGRATED` | 409 | 旧库未应用 049（fail closed） |

## 7. 写入端守卫清单（只加守卫，不改口径）

| 写入路径 | 落点 | 行为 |
|---|---|---|
| 入库确认（`package_tonne` 行） | `inventory/posting.ts` `postInboundLines` | 命中 cell → 409 `CYCLE_COUNT_CELL_PAUSED`；件重行不受影响 |
| 出库确认 / 分批发货（聚合行） | `inventory/posting.ts` `prepareInventory` | 同上 |
| 聚合库存调整 | 同上（`stock.adjust` 聚合） | 同上 |
| 入库/出库撤销、数量更正（聚合部分） | `postInboundLines` / `prepareInventory` | 同上；桶层部分不拦 |
| 切换提升（`stock.bucket_switch` 写聚合） | `features/stock/bucket-switch/promote.ts` | 命中 cell → 409（复用 `CYCLE_COUNT_CELL_PAUSED`） |
| 建影子切换 run | `bucket-switch/shadow.ts` | 不拦（不改库存）；页面在循环盘点期间给提示 |
| 件重入库（`postInboundBuckets`）、入库件重撤销/更正（`postInboundBucketDeltas`） | `inventory/bucket-posting.ts` | 命中桶键 cell → 409 `CYCLE_COUNT_CELL_PAUSED`；未命中桶键（同商品其他桶键/新桶键）不拦 |
| 出库扣桶 / 出库桶撤销/更正 | `inventory/outbound-bucket-posting.ts` | 命中桶键 → 409；同商品其他桶键不拦 |
| 桶级手工调整 | `stock/bucket-adjust.ts` | 命中桶键 → 409；另一个桶键照常 |
| 聚合层写入遇桶层循环盘点（或反之） | 两套守卫分别按 `inventory_layer` 匹配 | **不互相拦截**（一层一张单） |
| 日期更正 | `date-corrections/create.ts` | **不拦**（只改归属日、不改余额；与全仓盘点整仓窗口不同，见 §6.1） |
| 全仓盘点建单 | `stocktake/create.ts` | 该仓有活动循环盘点 → 409 |
| 循环盘点建单 | 本批 `cycle-count/create.ts` | 该仓有 `stocktake_windows` → 409；`active_warehouse` 冲突 → 409 |
| 商品/仓库/货主停用 | `master-data/references.ts` | 进行中循环盘点涉及的商品/仓库/货主算引用（`kind='cycle_count'`） |
| 旧库（未应用 049） | `p3_0eReady=false` | 守卫 no-op；三组接口 409 `SCHEMA_NOT_MIGRATED`；日常路径 200/不 500 |

- 守卫必须**批量**查询（一次写入的全部 cell 一条 SQL），不得逐行查询；无活动循环盘点时不得改变任何 SQL 结果、错误码或数量；失败整笔回滚（不写部分库存）。
- 插单/建单等不写库存的路径不加守卫。

## 8. API 契约汇总（t2）

- 契约：`packages/contracts/src/exception-packages.ts`、`cycle-count.ts`（含聚合层与桶层读数、层枚举、行字段 `bucket?`）、`stock-rough-location.ts`，并从 `index.ts` 导出；中文文案/枚举映射集中在各契约 copy（页面不出现 `damaged/area/bucket/counting/UUID`）。
- 审计注册：`packages/contracts/src/audit-registry.ts` 新增 §9 的 7 类动作（异常包 kind=`exception`、粗位置 kind=`stock`、循环盘点 kind=`stocktake`，中文标签与展示字段按 §9）。
- OpenAPI：`npm run openapi` 生成 `docs/api/` 并提交。
- 路由：`features/exception-packages/{router,controller,service,copy,openapi}.ts`、`features/cycle-count/{router,controller,create,readings,preview,post,void,read-model,guard,copy,openapi}.ts`、`features/stock/rough-location/{router,controller,service,copy,openapi}.ts`；`routes.ts` 挂载；全部 web 通道（`requireChannel('web', origins)`）。
- 循环盘点接口：`GET /cycle-counts`、`GET /cycle-counts/due`、`POST /cycle-counts`、`GET /cycle-counts/:id`、`GET /cycle-counts/:id/lines`、`GET /cycle-counts/:id/preview`、`PUT /cycle-counts/:id/readings`（聚合层）、`PUT /cycle-counts/:id/bucket-readings`（桶层）、`POST /cycle-counts/:id/post`、`POST /cycle-counts/:id/void`。
- 权限：异常包登记/粗位置/循环盘点读写 = 登录用户（admin/operator）；异常包作废 = `requireRole('admin')`。
- 幂等：`exception_package.create/void`、`cycle_count.create/post/void`、`cycle_count.reading` 均要求 `Idempotency-Key`；同键同正文重放、异正文 409（沿用 `replayCommand`/`saveCommand`）。
- 序号：`YC-<YYYYMMDD>-<10 位十六进制>`、`XPD-<YYYYMMDD>-<10 位十六进制>`（沿用现有日期+随机十六进制风格，不改 `NUMBERING_SPEC` 台账/计数器）。

## 9. 审计

| 动作 | kind / dangerous | 触发 | before/after |
|---|---|---|---|
| `exception_package.create` | `exception` / 否 | 登记 | after = 全部业务字段（含名称快照、规格快照、备注） |
| `exception_package.void` | `exception` / **是** | 作废 | **before = 完整原行**（单号、日期、货主/仓库名称、名称/规格快照、批号、等级、包数、原因、备注、状态、登记人/时间）；after = 原行 + 作废原因/人/时间 |
| `stock.rough_location.update` | `stock` / 否 | 更新粗位置 | before/after = 层（聚合层/件重桶层）、批号、等级、具体件重克、区域/包装特征、更新时间；`target_id` = `仓/货主/商品`，桶层追加 `#b=<批号或->;g=<等级或->;w=<克重>g`（≤100 字符，完整键另见 before/after） |
| `cycle_count.create` | `stocktake` / 否 | 建单 | after = 单号、日期、周期、层（聚合层/件重桶层）、范围类型、抽盘区域、抽盘比例、行数、锁定格数 |
| `cycle_count.reading` | `stocktake` / 否 | 单行保存 | before/after = 实盘包/吨 + 行版本 |
| `cycle_count.post` | `stocktake` / **是** | 回写 | before = 预览摘要（逐行差异/合计/token）；after = 头终态 + operationId + 差异摘要 |
| `cycle_count.void` | `stocktake` / **是** | 作废 | before/after = 头状态 + 原因；不删快照 |

- 审计 `fields` 只列业务字段（单号、日期、仓/货主/商品名称、批号、等级、包数、原因、区域/包装特征、差异摘要等），不列 UUID/内部水位；审计列表/详情按现有投影显示中文动作与业务值；UUID/内部水位值只在登录态审计详情「原始数据」出现。
- 回写审计与库存/流水/终态/幂等同一事务，失败整笔回滚；作废审计与 cell 释放同事务。

## 10. Web 入口（t3）

### 10.1 异常包台账

- **路由不变**：`/exceptions`「异常包台账」（侧栏入口，`@ant-design/icons` 16px 线性图标，不加底色）；不新增子路由、不新增侧栏项，P6-2 后仍 **34 path / 12 hideInMenu / 20 侧栏 / 5 报表**。
- 页面结构：页头（图标+标题+一句描述+唯一主操作「登记异常包」）→ 一条说明 → 状态 tabs（全部/已登记/已作废，写 URL）→ 日期范围/仓库/原因三快捷条件 + 查询/重置/高级筛选 → 生效 chips → 有效包数汇总 → 7 列表格 → 分页。删除与页头重复的蓝色 Alert。
- 默认 7 列：日期、单号、商品与来源、包数、原因、状态、操作；商品与来源第二行放仓库/货主/批号/等级；1440/1280 均直接看到包数/原因/状态；行展开显示备注、登记人/时间、作废原因/人/时间；不新增详情接口。
- 主操作「登记异常包」（打开抽屉）；危险操作「作废」只进 admin 的「更多 ▾」，二次确认抽屉；operator 不渲染入口。
- 登记抽屉（720px、两列）：货主/仓库 → 商品 → 批次/等级 → 包数/原因 → 异常发生日期 → 备注；原因不预选；`other` 备注必填；日期默认今天、禁未来；提交锁、失败保留输入、成功刷新列表与合计。
- 页面明确提示（非阻断）：「只登记数量，不扫码、不绑包、不影响出库与库存」。不提供导出/附件/批量/编辑。

### 10.2 粗位置/包装特征（库存页）

- 聚合层视图、件重桶层视图各增两列「区域」「包装特征」，空值显示 `—`；行操作/次操作「更新粗位置」打开抽屉（区域、包装特征、候选值联想、可清空）；成功后刷新列表。
- **全部层合并视图不显示这两列**（避免把聚合行信息误读为两层合并事实）；展开分层明细可见各层值并可直接维护该层（聚合层行给聚合入口，实桶行给桶入口）。
- 两列不参与排序/导出/筛选（本批不做）；抽屉内文案说明「只记大概位置，不建库位档案，不影响库存」。
- 权限：admin/operator 均可；失败/冲突（行不存在）给中文提示并刷新。

### 10.3 循环盘点

- **新路由** `/cycle-counts`「循环盘点」（侧栏入口，排在「库存盘点」之后）；详情 `/cycle-counts/:id`（隐藏菜单）；不新增 `new` 页，建单用列表页抽屉。
- 列表：到期提示条（该仓 `overdue` 时显示「`<仓库>` 循环盘点已到期（上次 YYYY-MM-DD，周期月盘）」）；筛选＝仓库/状态/**层**/周期/日期范围；列＝单号、仓库、**层（聚合层/件重桶层）**、周期、范围（区域名/指定商品 N 项/随机 N%）、盘点日期、进度（已盘/总行）、差异（盘盈/盘亏行数）、锁定格数、状态、创建人/时间、操作；主操作「新建循环盘点」；行操作「继续/查看」「作废」。
- 建单抽屉：仓库（必填）→ **盘点层（聚合层/件重桶层，必填，默认聚合层）** → 周期（周/月/季，必填）→ 范围（按区域：区域输入+候选；指定商品：多选，≤200；随机抽盘：比例 1–100）→ 盘点日期（默认今天，禁未来）→ 说明；桶层无实桶时提示 422；该仓有全仓盘点或进行中循环盘点时禁用并说明。**不提供建单前只读预检接口**（预计行数/涉及货主/锁定格以建单响应为准，见 §2.2 延期项）。
- 详情（聚合层）：头部单号/仓库/层/周期/范围/日期/状态/锁格数/进度；明细表＝货主、商品（品名·规格）、系统包数、实盘包数、系统吨数、实盘吨数、差异包/吨、状态（未盘/已盘/有差异/零账面）；行内录入包/吨（独立、折算默认值、手工覆盖提示）。
- 详情（件重桶层）：明细表＝货主、商品（品名·规格）、批号、等级、具体件重（kg）、系统件数、实盘件数、差异件数、折吨；逐桶录入件数（0 允许、空=未盘）；不显示包/吨录入。
- 两层共用：「回写」为唯一主操作（预览 → 原因 → 二次确认，显示差异合计、锁定格、关账/漂移阻断）；次操作「作废」（原因+二次确认）。终态只读；不提供导出/盲盘/发现行/只看差异。
- 空/错/权限/并发（409 保留输入并刷新）与 1440/1280 无整页横向溢出；`impact-map.json` 增加新 spec（`exception-packages.spec.ts`、`cycle-count.spec.ts`、粗位置并入 `stock-layers`/新 `stock-rough-location.spec.ts`）；截图只进 `.local/evidence/`。

## 11. 测试与验收（t2–t5）

**049 迁移**：up/down/再 up 演练；新表/列/索引/触发器存在；`cycle_active_warehouse`、`cycle_active_cell` 唯一性；快照 UPDATE/DELETE 被触发器拒绝；down 在任一新表非空、或 `rough_area`/`packaging_trait` 有值时拒绝且结构不变；P2-6 后 `048 applied` 的库升级后旧表数据指纹不变；启动守卫要求 049 已应用。

**异常包**：登记后 `stock`/`stock_buckets`/`stock_journal`/`inventory_operations` 指纹不变；`packages<=0`、未来日期、`other` 无备注、等级无批次、跨货主商品/批次、停用主数据 → 422；作废后行保留、状态/原因/人/时间正确、重复作废 409；列表筛选/合计/分页/URL；幂等重放；operator 登记成功、operator 作废 403、admin 成功；列表无 UUID/库值。

**粗位置**：更新聚合行/实桶行后库存数量与流水不变、审计一条；清空/部分字段 PATCH；非 live 行/不存在桶 → 404/422；长度超限/空白 → 422；只读接口去重且有界；旧库（未应用 049）→ 409 不 500。

**循环盘点（聚合层）**：三种范围选行正确（区域只有该区域正余额行；指定商品含零账面行；随机比例行数与确定性可复算）；快照不可变；建单锁 cell、同仓第二张 409、与全仓盘点双向互斥；**不锁全仓**：同仓其他商品入/出库确认成功、被锁 cell 409、其他仓成功、同商品件重入库成功（另一层）、日期更正成功；读数版本冲突、未录完不能回写；回写只写差异行（零差异行无流水）、前后值/流水净额与库存一致、零账面盘盈可插入库存行、盘亏清空允许、桶层零变化；漂移 → 409 零写入；关账月 409；cell 释放后可再次写入；作废释放锁且库存不变；重复回写只生效一次；幂等/并发；停用守卫；审计。

**循环盘点（件重桶层）**：按完整桶键（无批次/无等级/有批次多等级）选行与回写；桶层**不锁全仓/不锁整品**：同商品另一桶键的桶调整/出入库照常、被抽中桶键 409；聚合层其他商品/同商品聚合写入不受桶层循环盘点影响；回写只改 `stock_buckets.pieces` 并写 bucket 流水（`packages_delta/tonnes_delta/前后值=0`、`pieces_*` 正确），`stock` 与聚合流水零变化，影子桶不计；缺桶/件数变化/键变化 → 409 零写入；桶层速查「无实桶 422、不生成零快照」；层错配 422；作废释放桶键暂停。

**t6 回归（F1–F7）**：048 库 `GET /cycle-counts`、`/:id`、`/:id/lines`、`/:id/preview` 均 409 `SCHEMA_NOT_MIGRATED` 不 500；聚合回写在影子切换期 409 零写入（assertNoShadowSwitch backstop）；预览阻断项含商品失效与当前月关账，post 仍 409 零写入；粗位置审计 before/after 含层/批号/等级/具体件重/区域/包装特征/更新时间且 bucket `target_id` 带桶键摘要；`cycle_count.create` 审计含层/抽盘区域/比例/锁定格数；单号 10 位十六进制；异常包合计只含未作废行。

**Web/E2E**：三处入口与权限、空/错/加载、筛选/URL、抽屉校验与输入保留、作废/回写二次确认、1440/1280；`impact-map` 全覆盖；L2 `build` + 受影响 E2E；L3 由 t5 在最终 SHA 执行（完整 test + 主/目录 E2E 分别记录、`retries=0`、同 SHA 同条件一次）。

**边界声明**：代码完成 ≠ 构建通过 ≠ 浏览器验证 ≠ 实体设备/生产验收；不得写成「件重库存全部可循环盘点」或「异常包已接入出库控制」。

## 12. 风险与取舍

1. **为什么循环盘点要 cell 锁而不是完全不暂停**：完全不暂停时，从计数到回写之间任何收发都会让「实盘 − 快照」失真，无法归因；cell 级暂停是「不锁全仓」与「差异可算」的最小折中，且暂停是持久化业务状态，不是长事务锁。
2. **为什么两层用同一单据类型、分表存储**：聚合层与桶层的身份、数量、流水列完全不同（包/吨 vs 完整桶键/件数），混在一张快照表会让主键与 CHECK 二选一；用同头 + 两张快照/读数表 + 一张带层与桶键的 cell 表，既保持「一张单只盘一层」的简单语义，又让守卫只按层匹配，互不干扰。用户已确认循环盘点必须覆盖件重桶层（2026-12-04），不再把桶层循环盘点延期。
3. **为什么允许指定商品零账面行**：抽盘的主要价值之一是发现未入账货；零账面行盘盈按差异写库存并留审计，不新建「发现行」表，也不把差异伪装成入库。
4. **为什么不复用 `stocktakes`**：见 §3.1；改造现有快照主键与整仓窗口会同时冲击桶层盘点与既有回写，回归面大于新表。
5. **为什么异常包不拦出库**：产品口径明确「不拦出库」；异常包是损耗/现场记录，不是库存状态机；拦出库会把台账变成第二个库存事实来源，违背单一库存事实红线。
6. **为什么粗位置改库存行而不改单据**：见 §5.1；单据是历史凭证，存放位置是当前实物信息，后补/调整不应回写单据。
7. **性能**：cell 守卫按一次写入的 cell 集合单条 SQL；循环盘点列表/详情走头表索引与 `(cycle_count_id, owner_code, product_code)` 主键；随机抽盘在创建时一次完成（≤2,000 行），不在读取时重算。

## 13. 涉及文件（实现清单）

| 层 | 文件 |
|---|---|
| 迁移 | `apps/api/migrations/049_p3_0e_exception_cycle_count.{up,down}.sql`；`apps/api/src/db/migrate.ts`（注册 + `guardedTables` + `guardP3_0EDown`）；`apps/api/src/db/schema-support.ts`（`p3_0eReady`） |
| 契约 | `packages/contracts/src/{exception-packages,cycle-count,stock-rough-location}.ts`、`index.ts`、`audit-registry.ts`、文案映射 |
| API | `features/exception-packages/*`；`features/cycle-count/*`；`features/stock/rough-location/*`；`routes.ts`；写入守卫 `features/inventory/posting.ts`、`features/stock/bucket-switch/promote.ts`、`features/stocktake/create.ts`、`features/master-data/references.ts`；Web 读模型 `web-lists/stock`、`stock/bucket-router` |
| Web | `apps/web/config/routes.ts`（两路由）；`features/exception-packages/*`；`features/cycle-count/*`；`features/stock/{rough-location-drawer,list-columns,workspace}.tsx`；`features/sidebar-menu`（入口/角标按现有机制） |
| 测试 | `apps/api/tests/p3-0e-migration.test.ts`、`{exception-packages,cycle-count,cycle-count-buckets,stock-rough-location}.test.ts`；`tests/e2e/{exception-packages,cycle-count}.spec.ts`（粗位置可并入 stock 相关 spec）+ `tests/e2e/impact-map.json`；既有入/出库/调整/盘点/桶层回归 |
| 文档 | 本规格；`DECISION_LOG` P3E-1…12；`IMPLEMENTATION_PLAN`；`DOMAIN_RULES` §11；`STOCKTAKE_SPEC` §18；`STOCK_PAGE_SPEC` P3-0e 段；`PRODUCT_MASTER`；`docs/README.md`；t5 补 `./archive/acceptance/P3_0E_ACCEPTANCE.md`/`AUDIT_FINDINGS`/`.dsh` |

## 14. 交接

- **t2（API/049）**：先落 049（7 张表 + 粗位置列/索引 + cycle_counts.inventory_layer）+ `migrate.ts`/`schema-support` + down 守卫与演练；再异常包 → 粗位置 → 循环盘点（建单/两层读数/预览/两层回写/作废）→ 聚合层与桶层两组写入守卫 + 停用引用；契约/OpenAPI/单测同批；不得改 044–048、不得改日常数量口径、不得写样本库/预览。
- **t3（Web/E2E）**：两新路由 + 库存页两列/抽屉 + 循环盘点**选层、聚合包/吨录入、桶键件数录入、差异/回写/作废**；不新增 UI 库、颜色/间距只用 token；1440/1280 截图、`impact-map`、定向 E2E；不改后端口径。
- **t4（独立验证/评审）**：重点 049 回退守卫、异常包零副作用、粗位置不进键、cell 锁粒度与「不锁全仓」、快照不可变、漂移/关账/幂等/并发、与全仓盘点互斥、停用守卫、Web 权限与输入保留；verdict/findings。
- **t5（收口）**：L3 最终 SHA（完整 test + 主/目录 E2E 分别记录）、`./archive/acceptance/P3_0E_ACCEPTANCE.md`、`IMPLEMENTATION_PLAN`/`DECISION_LOG`/`PRODUCT_MASTER`/`AUDIT_FINDINGS`/`.dsh`；**不合并 master，合并需用户明确批准**；不写样本库/预览。

## 15. P6-2 异常包台账收口口径（生效，2026-12-08 requirements 门禁通过；实现未开始）

> **2026-12-13 P17 修订（requirements 定稿，实现未开始）**：库存组 11 页全量改版以 [STOCK_GROUP_V2_SPEC.md](STOCK_GROUP_V2_SPEC.md) 为唯一施工合同。本节 §15.1–§15.10 继续有效；P17 追加「重置保留当前页签」「独立日期范围」「单行展开」「草稿/必填校验」「有效包数与作废条数独立」；不新增状态计数 API、不新增详情路由/导出。页面计数以 P17 当前 **40/15/23/7** 为准（本节 34/12/20/5 为 P6-2 历史基线）。

> 基线 `master@f7838307`（P6-1 已合并）；工作区 `.local/p6-2-work`、分支 `codex/p6-2-exception-ledger`。设计来源 [CYCLE_COUNT_EXCEPTION_REDESIGN.md](CYCLE_COUNT_EXCEPTION_REDESIGN.md) §3/§6.1/§9、[CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md](CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md)、[STOCK_GROUP_UI_OPTIMIZATION_PLAN.md](STOCK_GROUP_UI_OPTIMIZATION_PLAN.md) §3；本节是 P6-2 施工与验收的唯一页面/字段口径，与 §4/§9/§10.1 冲突时以本节为准。T1 只改文档，不写产品代码/测试/迁移、不合并/不 push。

### 15.1 范围、计数与不变量

- **只重做 `/exceptions` 台账**：不写 `stock`/`stock_buckets`/`stock_journal`/`inventory_operations`；不拦出库、不参与可用量/待发/库龄/报表/盘点差异；不扫码、不绑包、不做件级追溯。
- **不做**：详情路由、导出、编辑、附件、批量、扫码/绑包、库存拦截、新权限点、新审计动作、新 UI 库/字体；P6-3/P6-4 循环盘点不在本批。
- **计数不变**：P6-2 后保持 **34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；`/exceptions` 仍是库存组第 6 项，不新增路由/侧栏/隐藏路由。
- **零库存副作用**：登记/作废前后库存、桶、流水、操作指纹不变；此条沿用 §4.1，P6-2 不得放宽。

### 15.2 迁移 057（结论：新增 `product_model_snapshot`）

为避免「商品名用历史快照、规格却跟当前主数据变」的半快照状态，P6-2 **选择补规格快照列**，而不是在列头标注「规格按当前资料」。

| 项 | 口径 |
|---|---|
| 编号/文件 | **057**：`apps/api/migrations/057_p62_exception_model_snapshot.up.sql` / `.down.sql` |
| up | `ALTER TABLE exception_packages ADD COLUMN product_model_snapshot VARCHAR(200) NULL AFTER product_name_snapshot;` 然后 `UPDATE exception_packages e JOIN master_products p ON p.code=e.product_code SET e.product_model_snapshot=p.model;` |
| 回填来源 | 只取 `master_products.model`（与现有列表 `p.model` 展示一致）；不取 `source_model`、不做名称/规格推断 |
| 回填性质 | **best-effort**：057 之前的行拿到的是「迁移时当前规格」，不是登记时规格；规格为空则保持 `NULL`。不得在界面宣称历史行规格一定是登记时值 |
| down | `ALTER TABLE exception_packages DROP COLUMN product_model_snapshot;`（只丢快照列；不删台账行、不改库存；回退即接受历史规格丢失） |
| 注册/守卫 | `apps/api/src/db/migrate.ts` 注册 `{ id: '057_p62_exception_model_snapshot', guardedTables: [] }`；`schema-support.ts` 增 `p62Ready`（检查 `exception_packages.product_model_snapshot` 列）。异常包三个接口先判 `p3_0eReady`（049，缺失沿用 049 文案）再判 `p62Ready`（057，缺失 409 `SCHEMA_NOT_MIGRATED` 中文「数据库未应用 P6-2 迁移（057），异常包台账暂不可用」）。**不把 057 并入 `p3_0eReady`**，避免循环盘点/粗位置被 057 绑住 |
| 影响面 | 057 只加一列并回填，不写库存/流水、不改 049 既有列/索引/约束；049 不改写 |

### 15.3 行契约与历史快照

- `exceptionPackageRowSchema` 行字段改为 **`productNameSnapshot`（必填）**、**`productModelSnapshot`（可空）**、`productCode`；**移除当前主数据的 `productName`/`productModel`**，页面不得再从 `master_products` 取名/规格冒充历史值。
- 列表 SQL 不再为名称/规格 `JOIN master_products`；只保留货主/仓库名称 JOIN。`getExceptionPackage`、登记返回、作废返回都读快照列。
- 登记时在同一 `INSERT` 写入 `product_name_snapshot=product.name`、`product_model_snapshot=product.model`（`product.model` 为空则 `NULL`）；创建前的商品查询需补选 `model`。
- 货主/仓库名称仍按当前主数据显示（049 无名称快照列）；P6-2 **不新增货主/仓库快照列**，此边界写入 §15.9。
- 既有 API/E2E 断言若使用 `productName`/`productModel`，随实现同步改为快照字段；不得保留两套字段让页面误用。
- 契约改名后，P6-2 之前写入 `idempotent_commands.result_json` 的旧行形状不再保证可重放；当前仅本地合成数据、生产未上线，**不迁移历史幂等缓存**，T2 用新幂等键验收重放。

### 15.4 关键词、筛选、合计与 URL

- `productKeyword`：trim 后 ≤80 字；同时匹配 `e.product_name_snapshot`、`e.product_code`、`e.product_model_snapshot`；**不匹配当前主数据**。
- LIKE 转义：先把 `\`、`%`、`_` 转义，再拼 `%…%`，SQL 显式 `ESCAPE '\\'`；不得把用户输入直接拼进 SQL。
- 快捷条件只有 3 个：日期范围（默认本月 1 日至上海今天）、仓库、原因；高级筛选抽屉放货主、商品关键词；状态只由 tabs 控制，不再作为筛选字段。
- 生效 chips：日期范围、仓库、原因、货主、商品关键词各一枚，可单独移除；「清空」恢复默认本月 + 全部仓库/原因，并删除 `status`。**P17 修订（C6）**：重置/清空**保留当前状态页签**与 pageSize；只有「全部」页签才删除 `status`；日期改为独立范围选择（默认本月、禁未来、倒置给中文反馈），不因重置把页签切回「全部」。
- URL：`status`、`dateFrom`、`dateTo`、`warehouseCode`、`ownerCode`、`reason`、`productKeyword`、`page`、`pageSize`、`sortBy`、`direction`；刷新/分享保持条件；`status=active|voided`，全部时删除。
- 合计：`summary.packages` = 当前全部筛选（**含 status 条件**）下未作废行的包数之和；`total` = 当前筛选可见行数。因此「已作废」tab 的有效包数自然为 0，不另造语义。
- **状态计数（tabs 括号）本批不做**：不新增 `summary.activeCount/voidedCount`，tabs 只显示文字；避免多一次聚合与伪造计数。后续需要另批登记。
- 排序仍只允许 `date`/`packages`；分页 20/50/100/200。

### 15.5 页面结构、7 列、行展开与抽屉

**页头与说明**

- `WarningOutlined` 16px + 标题「异常包台账」20/28 + 一句描述「记录包装异常的包数、原因与日期；只做台账，不改库存、不拦出库」。
- 唯一主操作「登记异常包」；说明只保留页头下一条 info 行「只登记数量，不扫码、不绑包、不影响出库与库存」，删除重复蓝色 Alert。

**状态 tabs**

- 全部 / 已登记 / 已作废；下划线 2px 主色；写 URL，不把状态塞进筛选行；无计数括号。

**筛选**

- 单行：日期范围、仓库、原因、查询、重置、高级筛选；生效 chips 另起一行；筛选区在 1440/1280 不折成三行。
- 仓库/货主用联想选择；筛选态传 `canCreate={false}`，**隐藏「新增基础资料」**；新增入口只保留在登记抽屉。
- 商品关键词用 `AutoComplete`/输入框，候选显示「品名 · 规格」，提交文本 `productKeyword`；不用精确商品选择冒充关键词。

**表格（默认 7 列；1280 也完整）**

| 列 | 宽度 | 说明 |
|---|---:|---|
| 日期 | 100 | `YYYY-MM-DD` |
| 单号 | 190 | 文本/可复制；无详情路由、不做链接 |
| 商品与来源 | 自适应 | 第一行 `productNameSnapshot` + `productModelSnapshot`；第二行「仓库 · 货主 · 批次（批号） · 等级」，空批号/等级不显示 |
| 包数 | 70 | 右对齐、整数 |
| 原因 | 90 | 中文（破损/受潮/污染/其他）；不用库值 |
| 状态 | 90 | 已登记/已作废 Tag；已作废行文字次色 |
| 操作 | 64 | admin 且 active 显示「更多 ▾」；operator/已作废显示「—」 |

- 行高 44；表头 12 次色；数字右对齐；不整行染色；`scroll.x` 收敛到 0/自适应，1440/1280 均无页面横滚。
- **行展开**：首列展开图标；展开显示备注、登记人/登记时间、作废原因/作废人/作废时间；一次只展开一行；只使用列表已有字段，不新增详情接口。
- 列设置保留；备注/登记人/时间默认收进展开行。

**作废**

- 只从行「更多 ▾」进入，菜单项危险色；打开 480–520px 抽屉，显示记录摘要（日期、商品、包数、原因）+ 作废原因必填 + 说明「记录保留为已作废，不能恢复；库存不变」。
- operator 不渲染入口；重复作废由服务端 409 兜底并显示中文。

**登记抽屉**

- 720px 两列；分组：异常对象（货主/仓库 → 商品 → 批次/等级）→ 异常信息（包数/原因 → 异常发生日期 → 备注）。
- 原因不预选、placeholder「请选择异常原因」；`other` 备注必填；日期默认今天、禁未来；包数 >0 整数；顶部说明只形成台账。
- 保留草稿、未保存保护、提交锁、失败保留输入；成功后关闭抽屉、刷新列表和合计，提示「异常包已登记：YC-…」。

**空/错/加载**

- 默认本月空：「本月暂无异常包记录」+「登记异常包」+「查看全部时间」；筛选空：「没有符合条件的记录」+「清空条件」；已作废 tab 空：「暂无已作废记录」。
- 加载：表内骨架，保留筛选；失败：原因 + 重试，保留条件与页码。

### 15.6 审计（作废 before 必须是完整原行）

- `exception_package.void`：
  - `before` = 完整原行：`number`、`businessDate`、`ownerName`、`warehouseName`、`productNameSnapshot`、`productModelSnapshot`、`batchNo`、`grade`、`packages`、`reason`（中文）、`remark`、`status='active'`、`createdBy`、`createdAt`。
  - `after` = `before` + `status='voided'`、`voidReason`、`voidedBy`、`voidedAt`。
- `exception_package.create`：after 增 `productNameSnapshot`/`productModelSnapshot`/`remark`，与列表字段同名。
- `packages/contracts/src/audit-registry.ts` 的 `exception_package.void.fields` 扩为上述业务字段（不含 UUID/内部 id）；审计列表/详情仍按中文动作与业务值显示。

### 15.7 权限、错误与幂等

- 列表/登记：登录用户（admin/operator）；作废：**admin only**，路由 `requireRole('admin')` 不变；operator 直接调接口 403，页面不渲染入口。
- 重复作废 409 `EXCEPTION_PACKAGE_VOIDED` 中文；不存在 404；包数/日期/原因/等级/批次/备注 422；未应用 057 409 `SCHEMA_NOT_MIGRATED`。
- 登记/作废继续要求 `Idempotency-Key`；同键同正文重放原结果，异正文 409；不新增权限点/状态机。

### 15.8 验收（P62-A1…A14）

| # | 验收 |
|---|---|
| P62-A1 | `/exceptions` 可达；页面计数仍 **34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；无新路由/侧栏/隐藏路由 |
| P62-A2 | tabs 全部/已登记/已作废可切换且写 URL；刷新/分享保持；全部时 URL 无 `status` |
| P62-A3 | 日期/仓库/原因三快捷 + 高级（货主/商品关键词）+ 生效 chips + 清空恢复本月；筛选态无「新增基础资料」 |
| P62-A4 | 7 列完整；1440/1280 无页面横滚，包数/原因/状态首屏可见；第二行仓库/货主/批号/等级 |
| P62-A5 | 行展开显示备注/登记人时间/作废信息；一次只展开一行 |
| P62-A6 | 商品改名/改规格后历史行用 `productNameSnapshot`/`productModelSnapshot` 不跟变；057 前历史行规格为迁移时值且界面不宣称登记时值 |
| P62-A7 | `productKeyword` 命中快照名/编码/规格快照；`%`、`_`、`\` 按字面匹配；不命中当前主数据新名 |
| P62-A8 | 作废审计 `before` 为完整原行、`after` 含原因/人/时间；审计注册字段可见；列表不出现 UUID |
| P62-A9 | 登记抽屉原因不预选、`other` 备注必填、日期禁未来、包数 >0；草稿/提交锁/失败保留/成功刷新 |
| P62-A10 | 作废仅 admin；operator 无入口且 API 403；作废 480–520 抽屉含摘要与不可恢复说明；重复作废 409 中文 |
| P62-A11 | 有效包数汇总只含未作废；已作废 tab 为 0；`total` 与可见行一致 |
| P62-A12 | 空/错/加载三态；默认月空/筛选空/已作废 tab 空文案分离；错误重试保留条件与页码 |
| P62-A13 | 登记/作废前后 `stock`/`stock_buckets`/`stock_journal`/`inventory_operations` 指纹不变；不拦出库、不写库存/流水 |
| P62-A14 | 057 up/down/再 up 演练；旧库（056）异常包接口 409 不 500；直接 E2E/API/构建证据按 L2 收口 |

### 15.9 不做与边界

- 不做 P6-3/P6-4 循环盘点、详情路由、导出、编辑、附件、批量、扫码/绑包、库存/出库拦截、新权限点、状态 tabs 计数。
- **P17 追加**：行展开一次只展开一行；登记抽屉保留草稿/提交锁/失败保留/其他原因备注必填/日期禁未来/包数>0；切换货主清空失效商品/批次/等级；有效包数与作废条数独立；operator 可登记无作废入口，admin 作废需原因+确认，重复 409；实际库存不变。
- 不新增货主/仓库名称快照列；货主/仓库改名会反映在台账（本批只修商品名/规格）。
- 不改 049 表结构/索引/约束，不改库存读模型/写链/报表口径；不引入新 UI 库/字体；不合并/不 push。

### 15.10 涉及文件（实现清单）

| 层 | 文件 |
|---|---|
| 迁移 | `apps/api/migrations/057_p62_exception_model_snapshot.{up,down}.sql`；`apps/api/src/db/migrate.ts`（注册）；`apps/api/src/db/schema-support.ts`（`p62Ready`） |
| 契约 | `packages/contracts/src/exception-packages.ts`（行字段/查询/文案）；`packages/contracts/src/audit-registry.ts`（作废字段） |
| API | `apps/api/src/features/exception-packages/{service,controller,router}.ts`（快照读写、关键词转义、审计完整原行、p62Ready） |
| Web | `apps/web/src/features/exception-packages/{page,columns,copy,create-drawer,void-drawer}.tsx`；`apps/web/src/pages/exceptions/index.tsx` 不变 |
| 测试 | `apps/api/tests/exception-packages.test.ts`、`apps/api/tests/p6-2-migration.test.ts`；`tests/e2e/exceptions-ledger.spec.ts`（P6-2 由 `exception-packages.spec.ts` 重命名）；`tests/e2e/impact-map.json`（覆盖本 spec，不改路径映射） |

## 16. P6-3 循环盘点列表/日程收口口径（生效，2026-12-08 requirements 门禁通过；实现未开始）

> **2026-12-13 P17 修订（requirements 定稿，实现未开始）**：本节 §16.1–§16.11 继续有效；P17 追加高级日期范围/单号、层联动提示、新建前范围核对（只读）、冲突显示仓库名、日程/列表独立失败；列表 8 列与 tabs 不做计数不变。P17 不新增路由/API/迁移；页面计数以 **40/15/23/7** 为准（本节 34/12/20/5 为 P6-3 历史基线）。

> 基线 `master@6ade3a90`（P6-2 已合并、057 已应用本地预览）；工作区 `.local/p6-3-work`、分支 `codex/p6-3-cycle-list`。本节把 `CYCLE_COUNT_EXCEPTION_REDESIGN` §4.1/§4.2 固化为可施工口径；P6-4 详情/读数不在本批。

### 16.1 范围、计数与不变量

- 只重做 `/cycle-counts` 列表/日程与列表页「新建循环盘点」抽屉；`/cycle-counts/:id` 详情/读数不改（P6-4）。
- **页面计数保持 34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；`/cycle-counts` 仍是库存组第 5 项，不新增路由/侧栏/隐藏路由。
- 不新增 API、契约字段、迁移、权限点、审计动作；列表/日程使用现有 `GET /cycle-counts`、`GET /cycle-counts/due`、`POST /cycle-counts`、`POST /cycle-counts/:id/void`。
- 业务不变量不变：一张单只盘一层；只暂停抽中的库存格/桶键、不锁全仓；只写差异行；创建/作废沿用现有事务与幂等；不改库存/流水口径。
- 页面读操作零写入；创建只锁格/不写库存，作废只释放格/不改库存。

### 16.2 日程卡（全部启用仓库三态）

- 位置：页头下第一块卡片，标题「循环盘点日程」，右上说明「只在本页提示，不进入工作台待办」。
- 数据：`GET /cycle-counts/due` 的**全部 `items`**；不按 `overdue` 过滤，不逐仓渲染 Alert。接口已按 `master_warehouses.active=1` 返回全部启用仓库。
- 列（6 列）：仓库、最近盘点、周期、下次到期、状态、操作。
  - 仓库：`warehouseName`；不显示编码。
  - 最近盘点：`lastCountedOn`（YYYY-MM-DD），空显示 `—`。
  - 周期：`cycleType` 中文（周盘/月盘/季盘），空 `—`。
  - 下次到期：`nextDueOn`（YYYY-MM-DD），空 `—`。
  - 状态：`nextDueOn == null` → **未安排**（info）；`overdue == true` → **已到期**（warning）；其余 → **未到期**（default）。三态都必须出现，不能只显示已到期。
  - 操作：`新建` 链接/按钮，打开新建抽屉并预填该仓 `warehouseCode`；不新增路由。
- 顺序：按 `/due` 返回顺序（仓库编码）原样展示，本批不前端重排；「未安排」= 从未完成过循环盘点，进行中单不改变日程，完成回写后才推进 `nextDueOn`。
- 仓库多时卡片内纵向滚动（约 6 行高度、表头固定），不撑高页面、不页面横滚；不新增「查看全部仓库」路由。
- 空：无启用仓库时显示「暂无启用仓库，请先在基础资料维护启用仓库」+ 去 `/master-data?tab=warehouses` 的链接；不显示空表头。
- 错/加载：日程块独立加载/错误/重试，不阻塞下方列表；加载用 3 行骨架，错误给中文原因 + 重试，保留列表。

### 16.3 列表（默认 8 列）

- 表头标题「循环盘点记录」，右上「列设置」；分页 20/50/100/200；行高沿用库存组列表密度（约 44px）。
- 默认 8 列与宽度（合计最小约 994px，1280 仍完整可见；1440 由范围列吸收余量）：

| 列 | 宽度 | 内容与规则 |
|---|---:|---|
| 单号 | 180 | `number`，链接到 `/cycle-counts/:id`；左固定；支持键盘 Enter |
| 仓库 | 100 | `warehouseName`；停用仓用现有 `GET /master/warehouses?status=all` 只读判定加「已停用」Tag；无法判定时不显示标签，不显示编码 |
| 范围 | 200 | 第一行：按区域 `按区域：<scopeArea>`；指定商品 `指定商品 N 项`（聚合层，N=lineCount）/`指定商品 N 桶`（桶层，N=lineCount）；随机 `随机 N%`。第二行：`聚合层/件重桶层 · 周盘/月盘/季盘` |
| 盘点日期 | 104 | `businessDate`，YYYY-MM-DD |
| 实盘进度 | 110 | 第一行 `recordedCount / lineCount 行`（桶层 `桶`）；第二行 `锁定 N 格`（`lockedCellCount`） |
| 差异 | 130 | 第一行 `changedCount 行`（桶层 `桶`）；第二行带符号 `±N 包/件 · ±X.XXXX 吨`（`packagesDelta` + `weightDeltaGrams`）；非零用 warning 文字，零用次色 |
| 状态 | 90 | `counting` 进行中（warning）/`completed` 已完成（success）/`voided` 已作废（default） |
| 操作 | 80 | 进行中：`继续`（链接）+ `更多 ▾`（仅「作废」danger）；已完成/已作废：仅 `查看`（无更多） |

- `createdBy`/`createdAt` 保留在列定义但默认隐藏，可在「列设置」开启；锁定格数不单独占列；不恢复 12 列。
- 不整行染色、不铺红底；差异只用文字/数字与状态标签表达。
- 行点击进入详情；单号链接支持键盘 Enter；行内链接、更多菜单、分页、筛选阻止冒泡，不误跳。
- 不新增排序（接口无排序参数）；固定 `business_date DESC, created_at DESC, id DESC`（接口现序）。

### 16.4 tabs、快捷筛选、高级筛选、chips 与 URL

- 状态 tabs（下划线，不用卡片/按钮堆）：全部/进行中/已完成/已作废。
  - key：`all`/`counting`/`completed`/`voided`；**全部删除 URL `status`**，其余写 `status=counting|completed|voided`。
  - 切换 tab 保留快捷/高级条件与 `pageSize`，`page` 回 1；刷新/分享保持。
  - **不做 tabs 计数**（不新增 summary/4 次请求）。
- 快捷 3 项（单行，1440/1280 不换行）：仓库 `warehouseCode`（启用仓库选择，`canCreate={false}`）、盘点层 `inventoryLayer`（全部层/聚合层/件重桶层）、周期 `cycleType`（全部周期/周盘/月盘/季盘）。
- 高级筛选（右侧抽屉 420–480）：盘点日期范围 `dateFrom/dateTo`（允许单端、可清空）、单号关键词 `keyword`（trim ≤80）；应用后 `page=1`，取消不改条件。
- **不设默认日期范围**：首屏为全部时间；日期只在用户设置后生效。筛选态与全部时间空态文案分开。
- 生效 chips：只显示当前生效条件（日期/仓库/层/周期/单号），单个可移除；无生效条件时隐藏 chips 行；「清空」清除快捷+高级并 `page=1`，**保留当前 tab 与 pageSize**。
- 筛选行右侧：`查询`（primary）/`重置`/`高级筛选`；重置=清空快捷+高级并 `page=1`，保留 tab/pageSize。
- URL 白名单：`status`、`warehouseCode`、`inventoryLayer`、`cycleType`、`dateFrom`、`dateTo`、`keyword`、`page`、`pageSize`；非法值按默认处理，不透传给 API。`pageSize` 仅 20/50/100/200，默认 20；`page` 正整数，默认 1。
- 筛选/翻页请求期间保留上次列表；不因加载清空表格。

### 16.5 操作、作废与权限

- 行操作：进行中 `继续` 进详情；终态 `查看`；更多菜单只在进行中出现，菜单项「作废」danger。
- 作废：480–520px 抽屉，显示单号/仓库/状态摘要 + 原因必填（1–500）+「作废不改库存、保留快照与已录数据、释放锁格、不可恢复」；提交锁/失败保留；成功后刷新列表与日程。
- 作废仅 `counting`；终态无入口；重复作废 409 中文；版本冲突 409 保留输入并提示刷新核对后重试。
- **权限沿用现有**：创建/查看/继续/作废均为登录用户（admin/operator），不新增权限点、不做 admin-only；operator 与 admin 看到相同入口。
- 创建/作废后 `cycleCountKeys` 相关列表与 `due` 失效刷新；不新增后端审计动作。

### 16.6 新建循环盘点抽屉（列表页承接）

- 720px，四段分组：**盘点对象**（仓库/盘点层，两列）→ **盘点规则**（周期/抽盘范围，两列）→ **范围明细**（按区域/指定商品/随机比例）→ **盘点日期**。
- 字段与默认：仓库必填（启用仓）；盘点层必填默认聚合层；周期必填默认月盘；抽盘范围必填默认按区域；范围明细随范围类型切换；盘点日期默认上海今天、禁未来。
- 顶部 info：「只暂停抽中的库存格，不锁全仓」；层切换显示聚合层包/吨或桶层逐桶件数提示；区域候选来自现有粗位置候选（只读）；指定商品多选 ≤200；随机比例 1–100。
- 仓库冲突：以现有「进行中全仓盘点 + 进行中循环盘点」查询检测；冲突时**显示仓库名称**（主数据名称优先，其次进行中行 `warehouseName`，兜底「该仓库」），不显示编码；提交禁用并说明原因。检测查询失败不阻断提交，由服务端 409 兜底，页面显示中文业务原因。
- 草稿/提交锁/失败保留输入沿用现有 `useFormDraft`/`useSubmitLock`；关闭有未保存提示；成功 `message` 后跳现有 `/cycle-counts/:id`（详情重做归 P6-4）。
- **不提供建单前只读预检**；不新增 API；不提供跨层一张单/整仓锁。

### 16.7 空/错/加载、权限与 1440/1280

- 分区状态：日程块与列表块独立；日程失败不影响列表；列表失败/加载不清日程。
- 列表空：无条件「暂无循环盘点」+「新建循环盘点」；筛选态「没有符合条件的循环盘点」+「清空筛选」；保留当前 tab。
- 列表错：中文原因 + 重试；旧库 409 `SCHEMA_NOT_MIGRATED` 显示迁移提示；刷新保留旧数据。
- 加载：首屏列表骨架；翻页/刷新小 loading，不清表；日程 3 行骨架。
- 权限：登录态（AuthGate）；admin/operator 同权；401 走现有登录跳转；403 不出现新入口。
- 1440/1280：页面无横向滚动；8 列完整可见；日程 6 列完整；表内横滚仅在 <1280 或缩放时出现，单号/操作固定；页头/筛选/分页不溢出。
- 不引入新 UI 库/字体，颜色/间距只用现有 token；图标只用 `@ant-design/icons`。

### 16.8 验收（P63-A1…A14）

| # | 验收 |
|---|---|
| P63-A1 | `/cycle-counts` 可达；页面计数仍 **34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；`routes.ts`/侧栏无新增/删除；无新隐藏路由 |
| P63-A2 | 日程列出**全部启用仓库**，三态「已到期/未到期/未安排」都能出现；未安排不被过滤；不逐仓 Alert；只在本页提示、不进工作台待办 |
| P63-A3 | 日程 6 列（仓库/最近盘点/周期/下次到期/状态/操作）完整；日期/周期空值显示 `—`；行「新建」预填仓库；多仓卡片内滚动、页面不横滚 |
| P63-A4 | 列表默认 8 列完整；1440/1280 首屏可见；范围第二行显示层/周期；进度第二行显示锁定格；差异第二行带符号包/件与吨；不出现 12 列 |
| P63-A5 | 创建人/创建时间默认隐藏、列设置可开启；不整行染色；行点击/单号 Enter 进详情；终态无「更多」 |
| P63-A6 | tabs 全部/进行中/已完成/已作废写 URL；刷新/分享保持；全部时 URL 无 `status`；不做计数；切 tab 保留筛选/pageSize、页码回 1 |
| P63-A7 | 快捷仓库/层/周期 + 高级日期/单号 + 生效 chips/清空；无默认日期；单端日期可用；非法 URL 回退默认；清空保留 tab/pageSize |
| P63-A8 | 作废只在进行中「更多 ▾」，无行内红字；480–520 抽屉原因必填/不可恢复说明；终态无入口；admin/operator 同权；重复/版本冲突 409 中文且输入保留 |
| P63-A9 | 新建抽屉 720px 四段分组；三种范围/两层/日期/冲突检测；冲突显示仓库名称不显示编码并禁用提交；服务端 409 中文兜底；草稿/提交锁/失败保留；成功进详情；无建单前预检 |
| P63-A10 | 日程与列表空/错/加载分区；列表刷新保留旧数据；无条件下空态给新建、筛选态空态给清空；错误重试保留条件 |
| P63-A11 | 登录态 admin/operator 均可查看/新建/继续/作废；无新权限点/隐藏入口；401 走登录 |
| P63-A12 | 无 API/契约/迁移 diff；列表读零写入；创建只锁格、作废只释放格，`stock`/`stock_buckets`/`stock_journal` 不变；幂等/锁语义沿用 |
| P63-A13 | 1440/1280 截图；页面无横向滚动；日程 6 列、列表 8 列完整；筛选行单行；分页不溢出 |
| P63-A14 | `tests/e2e/cycle-count.spec.ts` 旧断言（逐仓 Alert、行内作废、旧列）随页面同步；`impact-map` 不改映射；L0/build + 定向 E2E 证据 |

### 16.9 不做与边界

- 不做 P6-4 详情/读数、详情版面/状态语义/危险操作层级、读数抽屉刷新；列表只保留现有详情入口，不改详情。
- 不做导出、盲盘、发现行、只看差异/未盘、跨层一张单、整仓锁、工作台待办、tabs 计数、保存视图。
- 不改 API/契约/迁移/库存锁语义/权限点/审计动作；不新增路由/侧栏/隐藏路由。
- 不新增「停用仓」接口字段；仓库停用标签只用现有主数据只读接口，判定失败不猜测。
- 不引入新 UI 库/字体；不合并/push。

### 16.10 涉及文件（实现清单）

| 层 | 文件 |
|---|---|
| Web | `apps/web/src/features/cycle-count/{list,schedule,table,filters,advanced-filters,query-chips,list-params,copy,create-drawer,void-drawer}.tsx/ts`；`apps/web/src/pages/cycle-counts/index.tsx` 保持薄壳 |
| 测试 | `tests/e2e/cycle-count.spec.ts`（日程三态/8 列/tabs/更多作废/抽屉）；`tests/e2e/impact-map.json`（已有 `apps/web/src/features/cycle-count/` 映射，不改路径） |
| 不改 | `apps/api/`、`packages/contracts/`、`apps/api/migrations/`、权限/审计/库存锁实现 |

### 16.11 T1 边界

- 本节只登记 requirements/设计口径；T1 不写产品代码/测试/迁移、不应用数据库、不合并/push。
- 实现中的字段/文案微调回写本节与 `DECISION_LOG` P63-*；改业务口径须先改本节。

---

## 17. P6-4 循环盘点详情/读数收口口径（生效，2026-12-08 requirements 门禁通过；实现未开始）

> **2026-12-13 P17 修订（requirements 定稿，实现未开始）**：本节 §17.1–§17.11 继续有效；**§17.9「不做只看差异/未盘」被 P17-8 取代**——P17 起聚合层与件重桶层都支持服务端 `filter=all|unrecorded|changed`（分页前过滤、整单统计、回写范围不变、盲盘未揭示不可查差异）。P17 另追加连续录入（保存后定位下一未盘格/桶）与桶层 329.0 kg×3=0.9870 吨读数断言；不新增详情路由/迁移（118/059）。

> 基线 `master@e1fa431c`（P6-1/P6-2/P6-3 已合并；预览 P6-3 head `3f37beee`）；工作区 `.local/p6-4-5-work`、分支 `codex/p6-4-5-stock-details`。本节把 `CYCLE_COUNT_EXCEPTION_REDESIGN` §4.2–§4.5 的详情/读数最终态固化为可施工口径；列表/日程归 P6-3，已冻结不改。字段级细节以本节为准，设计来源仍为 §4.3/§4.4。

### 17.1 范围、路由、计数与不变量

- 只重做 `/cycle-counts/:id` 详情页与聚合层/件重桶层两个读数抽屉；不改 `/cycle-counts` 列表/日程、不改创建/作废列表入口。
- `/cycle-counts/:id` 路由**已存在且 hidden**，P6-4 不新增/删除路由，页面计数保持 **34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；P6-5 再新增 2 条隐藏路由，合并发布单元最终 **36/14/20/5**。
- API：保留现有 `GET /cycle-counts/:id`、`GET /cycle-counts/:id/lines`、`GET /cycle-counts/:id/preview`、`PUT /cycle-counts/:id/readings`、`PUT /cycle-counts/:id/bucket-readings`、`POST /cycle-counts/:id/post`、`POST /cycle-counts/:id/void`；**只新增 1 个只读精确行查询**（§17.7），不改现有契约字段/错误语义。
- **无迁移**（下一号 058 不动，P6-4 不建迁移）；不改库存键/桶键/`stock_aggregate`/`stock_buckets`/`stock_journal`/`StockBalance`/回写口径/锁语义；不新增权限点、审计动作、路由或侧栏。
- 业务不变量：一张单只盘一层；只暂停抽中的库存格/桶键、不锁全仓；只写差异行，零差异不写流水；聚合层只改聚合数量，桶层只改实桶件数与桶流水；详情/读数读操作零写入；回写/作废沿用现有事务、幂等与 cell 释放逻辑。

### 17.2 页面结构（详情）

- 页头：左侧返回箭头 + 面包屑来源（优先来源页；缺省 `/cycle-counts`），标题为单号；右侧状态 Tag（进行中 warning / 已完成 success / 已作废 default）+ 层 Tag（聚合层/件重桶层）+ 周期 Tag（周盘/月盘/季盘）。**不再右上「返回列表」按钮**。
- 标题下一行描述：`仓库名 · 抽盘范围 · 盘点日期 YYYY-MM-DD`，不显示仓库编码、UUID、snapshotHash。
- **KPI 4 卡**（等宽，数字 28/36、标签 12/20、单位 14）：
  1. 实盘进度：`recordedCount / lineCount`，聚合层单位「行」、桶层单位「桶」；副文案「已录 N，剩 M 未盘」。
  2. 差异行数：`changedCount`，聚合层「行」、桶层「桶」；副文案「与账面不一致」。
  3. 差异合计：第一行带符号包/件（`packagesDelta`），第二行带符号吨（`weightDeltaGrams`，4 位）；零显示 `0`。
  4. 锁定格数：`lockedCellCount` 格；副文案「回写/作废前暂停本层」。
- **状态信息条**（单条 Alert/提示，不重复）：
  - 进行中：`本次抽中的库存格在回写/作废前暂停本层数量变动；其他库存格、其他仓库不受影响。`
  - 已完成：`本次抽中的库存格已释放；盘点结果只读。`
  - 已作废：`已作废，快照与读数保留；库存未变。`
- **盘点概览**：紧凑 2–3 列（`ProDescriptions` 或等价布局），字段：仓库、盘点层、周期、抽盘范围、盘点日期、状态、开始时间、完成时间（终态才显示）、回写原因（终态才显示）、下次到期（存在才显示）。不堆 12 项大表格。
- 明细表、操作记录时间线顺序不变：概览 → 盘点明细 → 操作记录。
- 终态：无底部写操作条，明细操作列显示 `—`；页头状态表达终态，不再把「已终结」写在操作列。

### 17.3 明细状态与列（聚合层/桶层）

- **状态计算（唯一口径）**：
  - `actual == null` → **未盘**；
  - `actual` 存在且 `packages/weightGrams` 与 `snapshot` 完全相等 → **已盘**；
  - 其余 → **有差异**；零账面行实盘 > 0 也必须是**有差异（盘盈）**。
- **零账面**是附加标签（`zeroBook = snapshot.packages === 0 && snapshot.weightGrams === 0`），不是状态：未盘时显示「未盘 + 零账面」；实盘 > 0 时显示「有差异（盘盈）+ 零账面」；实盘 = 0 时显示「已盘 + 零账面」。禁止把「零账面」直接当状态文本。
- 聚合层列（默认 9 列，顺序固定）：货主、商品（名称 + 规格第二行）、系统包数、系统吨数、实盘包数、实盘吨数、差异（`±包 / ±吨`）、状态、操作。状态列必须可见。
- 桶层列（默认 11 列，顺序固定）：货主、商品（名称 + 规格第二行）、批号、等级、具体件重（kg，1 位）、系统件数、实盘件数、差异件数、折吨（实盘吨，4 位）、状态、操作。状态列必须可见。
- 操作：进行中显示 `录入`（未盘）/`修改`（已盘/有差异）；终态显示 `—`。`录入/修改` 打开对应层读数抽屉。
- 行高 44；数字右对齐等宽；吨 4 位、包/件整数；不整行染色、不铺红底；差异用数字与状态标签，warning/error 仅文字色。
- 1280：聚合层表格不出现页面横滚，9 列完整可见（建议列宽合计 ≤990：110/190/80/100/80/100/140/96/76）；桶层允许表格内部横滚，但**状态与操作固定右侧可见**（商品固定左侧），页面本身不横滚。

### 17.4 唯一主操作、底部操作条与危险操作

- 进行中底部固定操作条：左侧 `已录 N / M 行（桶）；回写后释放 K 个库存格`；右侧 `更多 ▾` + primary `核对差异并回写`。
- `更多 ▾` 仅含 **作废**（danger，二次确认/490–520px 抽屉 + 原因必填），不与其他操作并排；终态不显示底部操作条与「更多」。
- primary 点击先取回写预览（现有 `GET /preview`），抽屉显示差异汇总、阻断项、已录进度、回写原因；存在阻断项时提交禁用并逐条中文说明；**不允许静默回写**。
- 409/版本冲突：保留抽屉输入与原因，提示「刷新核对后重试」，提供刷新预览；刷新后 token/revision 更新。未录完、漂移、关账阻断等错误只显示中文业务原因，不暴露错误码/UUID。
- 回写成功后刷新详情/明细/列表/日程相关查询，页面进入已完成只读态。

### 17.5 读数抽屉与完整行身份刷新

- **聚合层抽屉**：显示系统包/吨、当前已保存值、实盘包/吨；包数变化时吨数按系统比例折算（100g 精度、可手工覆盖）；0 必须明确填；空 = 未盘（不写入 0）；保存只改读数，不改库存。
- **桶层抽屉**：桶键（货主/批号/等级/具体件重）只读；显示系统件数、当前已保存、实盘件数；0 允许；空 = 未盘。
- **刷新必须按完整行身份取行**：调用 §17.7 `lines/by-key`，聚合层用 `ownerCode + productCode`，桶层用 `ownerCode + productCode + batchId + grade + pieceWeightGrams`；**禁止**再用 `keyword + pageSize` 后前端 `find`（行多时可能找不到）。刷新后用返回行的 `revision` 与当前值更新 `current`，不重置用户尚未提交的输入值，只更新「已保存值/版本」基准。
- 保存沿用 `Idempotency-Key`、提交锁、失败保留输入、`expectedRevision` 冲突 409 `STALE_READING` 中文提示；刷新失败时保留输入并提示重试，不静默丢弃。
- **P17 追加**：保存成功后定位下一未盘行/桶；空值不自动保存；连续录入不新增保存接口；「未盘/差异」筛选只影响明细展示，统计与回写仍按整单；桶层 329.0 kg×3 = 0.9870 吨为只读折吨断言。
- 抽屉尺寸沿用聚合 500px、桶层 520px；不新增字段、不做批量录入、不做只看差异/未盘。

### 17.6 空/错/加载、权限与审计

- 404 `CYCLE_COUNT_NOT_FOUND`：结果态「循环盘点不存在或已被删除」+ 返回列表；不显示空表头。
- 旧库 409 `SCHEMA_NOT_MIGRATED`：保留中文迁移提示（现有 049 文案），不 500。
- 加载：页头骨架 + KPI 骨架 + 明细骨架；刷新保留旧数据；错误分区显示中文原因 + 重试，页头与返回仍可用。
- 权限：登录态，admin/operator 同权（沿用现有创建/读数/回写/作废权限）；不新增 admin-only 入口、不新增权限点；401 走现有登录跳转。
- 审计：详情/读数/刷新/预览为只读，不写审计；回写/作废沿用现有 `cycle_count.post`/`cycle_count.void` 中文动作与业务字段，不露 UUID；作废保留快照与读数，仅释放 cell。
- 1440/1280：页面无横向滚动；1440 KPI 4 列、1280 KPI 4 列（最小 180）或 2×2；1280 明细状态/操作可见；不引入新 UI 库/字体，颜色/间距/圆角只用 token，图标只用 `@ant-design/icons`。

### 17.7 新增只读 API：按完整行身份取行

#### 17.7.1 `GET /api/v1/cycle-counts/:id/lines/by-key`

- 权限：登录态（web 通道）；只读，不写审计/库存/流水，不加 `FOR UPDATE`。
- 查询（strict，未知参数 422）：
  - 聚合层：`ownerCode`、`productCode` 必填。
  - 桶层：`ownerCode`、`productCode`、`pieceWeightGrams` 必填；`batchId`（UUID，省略=null）、`grade`（≤32，省略=null）；`pieceWeightGrams` 必须为正整数且 100 的倍数。
- 响应：单个 `cycleCountLineSchema`（不是 `{items,total}`）；`revision` 为该行当前版本。
- 错误：单据不存在 404 `CYCLE_COUNT_NOT_FOUND`；层与参数不匹配 422 `CYCLE_COUNT_LAYER_MISMATCH`（如聚合层单带桶键、桶层单缺桶键）；行不在本次快照 422 `CYCLE_COUNT_LINE_MISSING`（中文「该盘点行不在本次抽盘范围中，请刷新明细」）。
- 实现：复用 `aggregateReadingLine`/`bucketReadingLine` 的完整行身份 SQL 与 `aggregateLine`/`bucketLine` 映射；返回前不修改数据。路由注册在现有 `/cycle-counts/:id/lines` 之后；OpenAPI 新增 operation；现有 `/lines` 列表契约不变。
- 兼容：仅新增只读查询，不替代 `/lines` 分页列表；列表仍用于明细表展示，抽屉刷新只用 `by-key`。

### 17.8 验收（P64-A1…A14）

| # | 验收 |
|---|---|
| P64-A1 | `/cycle-counts/:id` 可达；路由/侧栏无新增；P6-4 单独保持 **34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；合并发布单元最终 36/14/20/5 |
| P64-A2 | 页头返回箭头/面包屑来源正确；单号 + 状态/层/周期 Tag；无右上「返回列表」；描述不含编码/UUID |
| P64-A3 | KPI 4 卡（实盘进度/差异行数/差异合计/锁定格数）数字与单位正确；聚合层「行」、桶层「桶」；差异带符号、吨 4 位 |
| P64-A4 | 三态信息条文案正确切换；进行中/已完成/已作废各自只显示一条，不重复 |
| P64-A5 | 概览 2–3 列紧凑；终态显示完成时间/回写原因；存在下次到期才显示；不出现 12 项大表格 |
| P64-A6 | 明细状态严格按 actual/snapshot 计算：未盘/已盘/有差异；零账面是附加标签；零账面实盘 >0 显示「有差异（盘盈）」；「零账面」不作状态 |
| P64-A7 | 聚合层 9 列、桶层 11 列完整；状态/操作 1280 可见；操作 `录入/修改` 仅进行中，终态 `—`；不整行染色 |
| P64-A8 | 进行中底部操作条：左进度/锁格说明，右 `更多→作废` + primary 回写；危险不与 primary 并排；终态无底部操作条 |
| P64-A9 | 回写先预览：差异汇总/阻断项/进度/原因；阻断项禁用提交；409 保留输入并提示刷新；不静默回写；成功后只读态 |
| P64-A10 | 读数抽屉：系统/已保存/实盘；聚合吨折算 100g 可覆盖；桶键只读；0 允许、空=未盘；保存只改读数不改库存 |
| P64-A11 | 刷新走 `lines/by-key` 完整行身份：聚合 2 键、桶 5 键；行多/同名商品不依赖关键词分页；刷新后 revision/已保存值更新，未提交输入保留 |
| P64-A12 | 404/旧库 409/空/错/加载分区；页头与返回可用；admin/operator 同权；401 走登录；无新权限点 |
| P64-A13 | 读操作零写入：库存聚合/实桶/流水/审计指纹不变；回写只写差异、零差异不写流水、桶层聚合零变化；作废只释放 cell；无迁移 |
| P64-A14 | 1440/1280 截图与定向 E2E/API：页面无横滚、聚合 9 列完整、桶层状态/操作可见；旧 `cycle-count.spec.ts` 详情断言随页面同步；`impact-map` 已覆盖 `features/cycle-count/`；无新 UI 库/字体 |

### 17.9 不做与边界

- 不做列表/日程重做（P6-3 已冻结）、不做导出、盲盘、发现行、跨层一张单、整仓锁、工作台待办、tabs 计数、保存视图。**「只看差异/未盘」原不做项已被 P17-8 取代**：P17 起聚合层与件重桶层均支持服务端筛选（分页前过滤、整单统计、回写范围不变、盲盘未揭示不可查差异）。
- 不改回写口径/库存锁语义/聚合与桶层写链/关账守卫/权限点/审计动作/迁移；不新增详情路由。
- 不新增列设置之外的视图、不新增批量读数、不把「零账面」做成状态。
- 不引入新 UI 库/字体；不合并/push（由队长按用户批准处理）。

### 17.10 涉及文件（实现清单）

| 层 | 文件 |
|---|---|
| Web | `apps/web/src/features/cycle-count/{detail,lines,copy,post-panel,post-drawer,reading-drawer,bucket-reading-drawer,keys}.tsx/ts`；`apps/web/src/pages/cycle-counts/detail.tsx` 保持薄壳 |
| API/契约 | `apps/api/src/features/cycle-count/{router,controller,read-model,openapi}.ts`；`packages/contracts/src/cycle-count.ts`（新增 `cycleCountLineKeyQuerySchema`，复用 `cycleCountLineSchema`）；`npm run openapi` 产物 |
| 测试 | `tests/e2e/cycle-count.spec.ts`（详情/读数/回写断言同步）；定向 API 测试新增 by-key 行身份/层不匹配/404/422；`tests/e2e/impact-map.json` 已有 `features/cycle-count/` 映射，不改路径 |
| 不改 | `apps/api/migrations/`（下一号 058 不动）、库存写链/锁/权限/审计实现、列表/日程页面 |

### 17.11 T1 边界

- 本节只登记 requirements/设计口径；T1 不写产品代码/测试/迁移、不应用数据库、不合并/push。
- 实现中的字段/文案/接口微调回写本节与 `DECISION_LOG` P64-*；改业务口径须先改本节。

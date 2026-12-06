# P1-5 回归与迁移验收记录（P1_5_REGRESSION）

> 状态：**只读回归完成，结论 pass（无阻塞项）**；2 项验收工具缺陷登记为非阻塞（见 §8.1 F1/F2），未改代码、未写样本库、未合并。
> 执行：2026-11-29（Asia/Shanghai），设计收口批独立成员（reviewer）；本记录只写回归证据与结论，不重复 `MULTI_OWNER_SPEC` §15.1/§16 的业务定义。
> 规格依据：[MULTI_OWNER_SPEC.md](../../MULTI_OWNER_SPEC.md) §15.1 P1-5、§16.2 数据/迁移验收；[P1_1_OWNER_BASE_SPEC.md](../../P1_1_OWNER_BASE_SPEC.md) §9.2.1/§9.3；[P1_3_ACCEPTANCE.md](../.././archive/acceptance/P1_3_ACCEPTANCE.md)；[DECISION_LOG.md](../../DECISION_LOG.md)。
> 口径优先级：`AGENTS.md` → `DOMAIN_RULES.md` → `MULTI_OWNER_SPEC.md` → 本记录。

## 1. 范围、口径与只读声明

**做**（本批合同）：

1. 单货主行为不变：入库/出库/盘点/库存/报表主链的行为证据；
2. 033 已应用、`owner_code` 空值 0、`outbound_orders.owner_code` NOT NULL；
3. 聚合库存差 0、流水/单据货主一致；
4. 联系人 / 默认货主 / 停用 / 同名约束；
5. 复用 master 已有的完整 `test` / E2E / 目录套件证据，**不重复全量**；缺项补只读脚本；
6. 写本记录并给出 P2 建议（§8.3）。

**不做**：不写产品代码与测试、不改迁移、不写/重置任何业务库、不合并、不推送；不把「代码完成 + 本地自动化」写成实体设备或生产验收。

**只读声明**：全部数据库核对都通过 `maozhi_*` 白名单库的只读连接完成——`SET SESSION TRANSACTION READ ONLY` + `USE` + `SELECT`/`SHOW`，未执行 INSERT/UPDATE/DDL，未创建或删除任何库表；唯一的网络调用是 `GET /api/v1/health`（只读健康检查）。核对脚本放在 `.local/p1-5/`（`.gitignore` 忽略，不进 Git），SQL 全文见 §7 便于复跑。

**未重复全量**：本批未运行 `npm run test` / `npm run test:e2e`；按 `AGENTS.md`「测试分层与验证节奏（生效）」的纯文档/回归口径，复用上一轮完整证据并注明 HEAD（§2、§6.1）。

## 2. 代码基线与数据集

| 项 | 值 |
|---|---|
| 代码基线 | **master `b29d333`**（merge: multi owner P1-3 closeout；代码即 P1-3 的 `6c509d9` + 收口 `20c6433`） |
| 验证时 HEAD | `17c4527`（本记录写入时；`b29d333` 之后的 master 提交均为 docs-only，`git diff --stat b29d333 HEAD -- apps packages scripts tests` = **0 行**，故代码结论对 `b29d333` 成立。若之后 master 再前进，只需复核该 diff 仍为 0；期间工作区有其他成员的 docs 改动，无产品代码改动） |
| 主数据集 | `maozhi_preview_ee33f6c8441a55c0`（常驻预览 4311/5174 实际库，`.local/fixed-preview.mts:24` 断言库名前缀 `maozhi_preview_`） |
| 基线数据集 | `maozhi_dev_sample`（**031 结构，未迁移**——`archive/acceptance/P1_1_ACCEPTANCE.md` §7「未应用开发样本库」既定，非本批失败） |
| 联系人补充数据集 | `maozhi_test_5513579f16ac95a7a2021c04`（033 已应用、含 4 条联系人的 E2E 临时库残留，只读使用） |

### 2.1 主数据集事实（只读核对）

| 项 | 值 |
|---|---|
| 迁移状态 | `032_owner_base` applied @ 2026-11-28 02:35:35.875；`033_outbound_owner_required` applied @ 2026-11-28 16:58:50.112；两者 `schema_migrations.checksum` 均等于当前 `.up.sql` 的 sha256（LF 归一） |
| 货主 | 4 条：`S0001` 默认货主（active=1，032 建立）、`S0002`（created 2026-11-28 02:51:39，**032 之后新建**，`legacy_code` 为 NULL）、`SUPP000001`（迁移来源，active=0）、`SUPP000002`（迁移来源，active=1） |
| 入库 | 121 张：115 legacy（导入历史，`owner_name_snapshot` 为空）+ 3 confirmed + 1 pending + 1 reversed + 1 voided；全部 `owner_code=S0001` |
| 出库 | 422 张：414 audited（导入历史）+ 3 confirmed + 1 open + 1 partially_shipped + 2 short_closed + 1 submit；全部 `owner_code=S0001`，名称快照「默认货主」 |
| 库存 | 127 行（其中 50 行零余额、1 行软删），合计 4637 包 / 1393.1562 吨，**全部属于 `S0001`** |
| 流水 | 846 行（828 行为导入历史 `operation_id IS NULL`，18 行为新过账，24 行软删），全部 `owner_code=S0001` |
| 盘点 | 3 张（1 completed / 2 voided），无 `owner_code` 列（P5-2 前仓级口径） |
| 联系人 | `party_contacts` 0 行、`party_contact_defaults` 0 行（数据级联系人约束在主数据集上为**空集通过**，见 §5.2） |

## 3. 033 已应用（验收项 2）

| 检查 | 方法 | 结果 |
|---|---|---|
| 迁移登记 | `schema_migrations` 查询 | `032`、`033` 均 `applied`，时间戳见 §2.1 |
| 迁移文件与库一致 | 比对 `checksum` 与 `sha256(.up.sql)` | 两条均 **match** |
| 出库货主收紧 | `information_schema.columns` | `outbound_orders.owner_code` = `varchar(80) NOT NULL`（`IS_NULLABLE=NO`） |
| 其余三表货主 | 同上 | `inbound_receipts` / `stock` / `stock_journal` 的 `owner_code` 均 `NOT NULL` |
| 032 建立的外键仍在 | `information_schema.key_column_usage` | 5 条引用 `master_owners(code)`：`inbound_owner_fk`、`outbound_owner_fk`、`stock_owner_fk`、`journal_owner_fk`、`contact_owner_ref_fk`（033 不重建） |
| 库存主键含货主 | `information_schema.statistics` | `stock` PRIMARY = (`warehouse_code`,`owner_code`,`product_code`,`source_del_flag`) |
| 迁移顺序与守卫 | 读 `apps/api/src/db/migrate.ts:143-144,200,243`、`owner-migration.ts:49-52` | 032 先于 033 注册；033 up 前 `guardOutboundOwnerRequiredUp` 要求默认货主唯一存在，否则拒绝迁移（不静默跳过） |
| 033 down 范围 | 读 `033_outbound_owner_required.down.sql` | 仅 `MODIFY ... NULL`，不删货主/单据/流水；down 由 P1-3 用例断言列回到 `YES`（`owner-p1-3.test.ts:46-52`） |

> 「已应用」的范围必须按库声明：本地合计 **56 个 `maozhi_(dev|dev_sample|test_*|restore_*|preview_*)` 库已应用 033**（预览克隆 + `test_*`/`restore_*` 演练残留）；`maozhi_dev_sample` 仍是 031（既定）。把 032/033 应用到开发样本库需要用户确认 + 备份 + 指纹（`P1_1` §9.3），不在本批。

## 4. owner 空值、孤儿与流水一致（验收项 2、3）

主数据集与补充数据集（033 已应用）只读结果：

| 检查 | 主数据集 | 补充数据集 |
|---|---:|---:|
| `inbound_receipts.owner_code IS NULL` | 0 | 0 |
| `outbound_orders.owner_code IS NULL` | 0 | 0 |
| `stock.owner_code IS NULL` | 0 | 0 |
| `stock_journal.owner_code IS NULL` | 0 | 0 |
| 四表 owner 孤儿（`LEFT JOIN master_owners` 无匹配） | 0 / 0 / 0 / 0 | 0 |
| 流水↔入库单货主不一致（`j.owner_code<>r.owner_code`） | 0 | 0 |
| 流水↔出库单货主不一致（`j.owner_code<>o.owner_code`） | 0 | 0 |
| 入库 `legacy_supplier_code` 空（无法回退留证） | 0 | — |

信息项（**不是失败**）：

- **入库名称快照与当前货主名不一致 = 6**：6 张 P1-1/P1-3 人工验证单据（`RK-2026*`、`PV-RK-*`）快照为「宁波中新腈纶有限公司」，当前 `S0001` 名称为「默认货主」。快照按创建时名称保存、改名不回写（`master-snapshots.test.ts` 冻结该行为；`MULTI_OWNER_SPEC` §14.12「历史名称/历史未记录」），故不计为失败；115 张导入历史入库单快照为空，界面按「历史未记录」显示。
- 主数据集所有单据/库存/流水都在默认货主上（`docNonDefault=0`、`nonDefaultStock=0`）——这是 G0 期数据现状，不是约束；P1-3 起允许非默认货主（见 §8.1 F4 证据边界）。

## 5. 聚合库存差 0、联系人、默认货主/停用/同名（验收项 3、4）

### 5.1 聚合库存差 0

三种独立口径，结论一致：

1. **流水链对账（按 仓 + 货主 + 商品 分区）**：沿用仓库既有 `scripts/sql/verify-inventory-posting.sql` 的口径，但把 `owner_code` 加入分区（032 后同一仓+商品可有多货主），核对「期初 + 增量 = 当前库存 = 最后一条 `after`，且链无断点」。
   - 结果：**6 个分区组、unbalanced = 0**；`operation_id IS NOT NULL` 的流水**没有**找不到库存行的组（0）；828 行导入历史按设计不重放（与仓库脚本注释一致）。
2. **与 031 基线逐仓逐品比对**：`maozhi_dev_sample`（031）与迁移后克隆（033）按 (`warehouse_code`,`product_code`) 合计包数/吨数。
   - **124 个共有键差 0**；0 个键只在基线（无丢失）；
   - 3 个键只在迁移后克隆：`W01/003` 70 包 21 吨、`W01/011` 20 包 6 吨、`W01/014` 20 包 6 吨（合计 +110 包 / +33 吨）。归因：迁移后克隆中 `created_at > 032.applied_at` 的入库单数 = **0**（032 之后未新增业务单据），且 **032/033 的 SQL 只写 `owner_code`，不写包数/吨数、不增删库存行**，故这 3 个键是克隆库在迁移前已有的库存行（与当前 `maozhi_dev_sample` 现状不同的历史差异），**不是迁移引入**；迁移本身对数量恒等。
3. **迁移演练指纹（复用）**：`P1-1`/`P1-3` 克隆库演练上下迁移前后指纹逐项一致（入库 1/1、出库 3/3、库存 1 行 6 包 1.8 吨、联系人 1、流水 0），见 `.local/p1-3-rehearsal.log`（`result: PASS`，`before`/`after` 相同，`acceptedDifferences` 仅 §5.4 四项）。

**全货主合计 = 各货主之和**：主数据集库存只有 `S0001` 一个货主，按货主分组合计 4637 包 / 1393.1562 吨 = 全量合计（无聚合中间表，合计即同一批行的 `SUM`）；多货主情形见 §8.1 F4。

### 5.2 联系人约束

| 检查 | 主数据集（0 行） | 补充数据集（4 行：3 customer + 1 owner，2 个默认项） |
|---|---:|---:|
| `party_type NOT IN ('customer','owner')` | 0 | 0 |
| 货主联系人孤儿（`owner_ref_code` 无货主） | 0 | 0 |
| 客户联系人孤儿 | 0 | 0 |
| 生成列不一致（`owner_code<>COALESCE(customer_code,owner_ref_code)`） | 0 | 0 |
| party_type 与归属列不匹配（拆开 `contact_owner` 条件复算） | 0 | 0 |
| 同一往来单位默认联系人多条 | 0 | 0 |
| 默认项孤儿（指向不存在/不匹配的联系人） | 0 | 0 |
| 默认项指向不存在货主 | 0 | 0 |

结构约束（主数据集，032 建立）：

- `party_contacts.owner_code` 为 `STORED GENERATED ... = coalesce(customer_code, owner_ref_code)`；
- `CHECK contact_owner`（customer 只填 `customer_code`、owner 只填 `owner_ref_code`）、`CHECK contact_party_type`（仅 customer/owner）；
- `UNIQUE contact_owner_key(id,party_type,owner_code)`；`party_contacts.owner_ref_code` FK → `master_owners(code)`；
- `party_contact_defaults` 主键 (`party_type`,`party_code`) 从结构上保证「每往来单位默认唯一」，另有 FK (`contact_id`,`party_type`,`party_code`) → `party_contacts`。

行为证据（复用，`npm run test` 717/717 内含）：`owner-base.test.ts`（032 联系人重建：类型改 owner、生成列、默认项、迁移标记）、`master-b6a.test.ts`（默认联系人切换、停用、历史快照不随改名）、`master-guards.test.ts`（联系人归属/停用 422）、`contacts-write.ts:71,96`（`CONTACT_INACTIVE`、`CONTACT_IN_USE` 中文 422）。

### 5.3 默认货主、停用、同名

| 约束 | 证据 | 结论 |
|---|---|---|
| 默认货主唯一 | `master_owners` 唯一索引 `owner_default_guard_uq(default_owner_guard)`（生成列 `is_default=1 → 1`，否则 NULL）；数据 `defaults=1` | 通过（1 条默认、active=1、名称非空） |
| 默认货主不可停用 | `CHECK owner_default_active_chk`（`is_default=1 AND active=0` 拒绝）+ `master-data/service.ts:89-90` 422 `DEFAULT_OWNER_REQUIRED` + `owner-base.test.ts:259` | 通过 |
| 停用按该货主的库存判断 | `master-data/references.ts:41-46` 只看该货主 `stock`（`source_del_flag=0 AND (packages<>0 OR weight_tonnes<>0)`）→ 422 `OWNER_HAS_STOCK` | 通过 |
| 停用按该货主的进行中引用 | `references.ts:14-37,49-70`：pending 入库、open/frozen/partially_shipped 出库、counting 盘点、未过账调整 → 422 `MASTER_IN_USE` + 单号 | 通过 |
| 仓库停用仍按全货主合计 | `references.ts:79-86` 不看 owner → 422 `WAREHOUSE_HAS_STOCK`；`owner-p1-3.test.ts:105-118` G4 用例 | 通过 |
| 停用货主不能进新单 | `master-data/search-query.ts:14-16`（`selectableForNewDocuments` 只过滤 `active=1`）、`catalogs.ts:36` `MASTER_DATA_INACTIVE`、`owner-filter.test.ts:90-99` | 通过 |
| 同名货主允许 | `master_owners` 唯一索引只有 `PRIMARY(code)` 与 `owner_default_guard_uq`，**name 无唯一约束**；当前 `duplicatesByName=0`（无同名数据，允许重名） | 通过（结构允许；见 F4 说明无同名专项用例） |
| 重名靠联系人与地址区分、不展示编码 | `WEB_UX_SPEC` §1.5/§14.4、`P1_2_OWNER_FILTER_SPEC` Q11；`tests/e2e/owner-filter.spec.ts:220-231`（货主页签显示默认客户/计量/拣货，**不展示、不可复制货主编码**） | 通过（E2E 在 372/372 内） |

## 6. 单货主行为不变（验收项 1）与「零供应商」

### 6.1 复用 master 完整证据（未重跑）

| 证据 | 命令 | 结果 | 日志/记录 |
|---|---|---|---|
| 完整测试 | `npm run test` | **717 / 717 pass，fail 0，skip 0**（1431s） | `.local/t4-test.log`（2026-11-28 23:55，代码即 `6c509d9`/`20c6433`，merge `b29d333` 未改代码）；`P1_3_ACCEPTANCE.md` §5.4 |
| 主 E2E | `npx playwright test` | **372 / 372 pass**（39.5m，API 4313 + Web 5176，独立临时库） | `.local/t4-e2e-main2.log`；`P1_3_ACCEPTANCE.md` §5.7 |
| 目录 E2E | `npx playwright test -c playwright.catalog.config.ts` | **20 / 20 pass**（4.5m，4312/5175） | `.local/t4-e2e-catalog.log` |
| 构建 | `npm run build`（严格 typecheck + Umi 构建） | **EXIT=0** | `.local/review-t8-build.log`（合并门禁 t8 复核）；`P1_3_ACCEPTANCE.md` §5.4 |
| 迁移演练 | `npx tsx scripts/owner-base-rehearsal.ts` | **PASS**：up 后 `docNull=0`、`outboundOwnerNull=0`、`outboundOwnerNullable=0`、`nonDefaultStock=0`；032+033 down 成功；拒绝条件逐条验证；前后指纹一致 | `.local/p1-3-rehearsal.log`；`P1_3_ACCEPTANCE.md` §5.2 |
| 货主专项用例 | `npx tsx --test apps/api/tests/owner-*.test.ts apps/api/tests/stocktake-owner-guard.test.ts` | 全绿（在 717/717 内逐条确认：032 up/down、033、G0 放开、G4、调整货主 422、页签字段、G1 四条） | `.local/t4-test.log` 中对应 `✔` 行 |

主链覆盖（`npm run test` 含 212 个 `apps/api/tests/*.test.ts` + 小程序 + design-tokens；E2E 共 115 个 spec）：入库（inbound-* 11 个 spec、入库确认/撤销/更正/日期/单据编号用例）、出库（outbound-* 8 个 spec + `inventory-outbound`、确认/分批发货/短关/更正/扫码不扣库存用例）、盘点（stocktake-* 5 个 spec、快照/差异/回写/盲盘/证据）、库存（stock-* 5 个 spec、调整/流水/来源/库龄/Peek）、报表与看板（report* 7 个 spec + `analysis-dashboard`、四类报表与导出/下钻用例）。**代码与合并后 master 完全一致，这些数字即 `b29d333` 的证据。**

### 6.2 数据层单货主核对

主数据集业务数据全部归属 `S0001`（§2.1），等价于「单货主库」：

- 流水链对账 0 不平衡（§5.1-1）；
- 四表 owner 空值/孤儿 0、流水↔单据货主不一致 0（§4）；
- 与 031 基线逐仓逐品比对：共有键差 0、无丢失（§5.1-2）；
- 库存总量/来源/过账状态分布与 P1-3 收口值一致（127 行、4637 包、1393.1562 吨；18 行新过账流水、828 行导入历史）。

**唯一有意的行为变化**：P1-3 起新入库/出库必须显式选择货主、不预选默认货主、出库新单 `ownerCode` 必填且编辑不可改（`DECISION_LOG`「多货主 P1-3 实现批：G1 上线、放开 G0、033 收紧、G4 与货主页签（生效，实现口径）」、`P1_3_ACCEPTANCE.md` §2）。这是已批准的规则，不是回归；E2E 已按新口径断言（`outbound.spec.ts` 断言新表单货主初始为空、`web-ux-b-drafts` 先选货主）。

### 6.3 零「供应商」

`rg 供应商` 在 `apps/web/src`、`packages/contracts/src`、`apps/api/src`、`apps/api/migrations` 的命中数均为 **0**（旧表名/旧别名只保留在数据层与迁移脚本，界面零出现）。

## 7. 本次补充的只读检查（脚本不入 Git）

| 脚本（`.local/p1-5/`） | 用途 |
|---|---|
| `regression.ts` | 主数据集 + 基线 + 联系人补充数据集的全量只读核对（本记录 §3–§5 数据来源）；输出见 `regression.json` |
| `run-owner-checks.ts` | 复用仓库 `scripts/owner-base-checks.ts`，指向 033 克隆库执行（避免直接读 031 的 dev_sample 报错） |
| `verify-preview-exitcode.ts` | 原样复刻 `scripts/verify-owner-base.ts` 的失败分类与退出码，指向 033 克隆库，用于定位 F1 |
| `aggregate-diff.ts` / `delta-detail.ts` | 031 基线 vs 033 克隆的逐仓逐品差异与差异归因 |
| `find-rich.ts` / `db-inventory.ts` | 本地库清单与「哪些库已应用 033 / 是否含非默认货主数据」扫描 |
| `distribution.ts` | 预览克隆的单据状态、流水过账/导入、软删与零余额分布 |

聚合对账 SQL（可单独执行，只读）：

```sql
WITH movements AS (
  SELECT j.*, ROW_NUMBER() OVER(PARTITION BY j.warehouse_code,j.owner_code,j.product_code ORDER BY j.id) AS first_row,
    ROW_NUMBER() OVER(PARTITION BY j.warehouse_code,j.owner_code,j.product_code ORDER BY j.id DESC) AS last_row,
    LAG(j.packages_after) OVER(PARTITION BY j.warehouse_code,j.owner_code,j.product_code ORDER BY j.id) AS prev_packages,
    LAG(j.tonnes_after) OVER(PARTITION BY j.warehouse_code,j.owner_code,j.product_code ORDER BY j.id) AS prev_tonnes
  FROM stock_journal j WHERE j.operation_id IS NOT NULL AND j.source_del_flag=0
), grouped AS (
  SELECT warehouse_code,owner_code,product_code,SUM(packages_delta) AS packages_delta,SUM(tonnes_delta) AS tonnes_delta,
    MAX(CASE WHEN first_row=1 THEN packages_before END) AS opening_packages,
    MAX(CASE WHEN first_row=1 THEN tonnes_before END) AS opening_tonnes,
    MAX(CASE WHEN last_row=1 THEN packages_after END) AS last_packages,
    MAX(CASE WHEN last_row=1 THEN tonnes_after END) AS last_tonnes,
    SUM(CASE WHEN first_row>1 AND (prev_packages<>packages_before OR prev_tonnes<>tonnes_before) THEN 1 ELSE 0 END) AS chain_breaks
  FROM movements GROUP BY warehouse_code,owner_code,product_code
)
SELECT g.*, s.packages AS current_packages, s.weight_tonnes AS current_tonnes,
  (s.product_code IS NOT NULL AND s.packages=g.opening_packages+g.packages_delta
    AND s.weight_tonnes=g.opening_tonnes+g.tonnes_delta AND s.packages=g.last_packages
    AND s.weight_tonnes=g.last_tonnes AND g.chain_breaks=0) AS balanced
FROM grouped g LEFT JOIN stock s
  ON s.warehouse_code=g.warehouse_code AND s.owner_code=g.owner_code
 AND s.product_code=g.product_code AND s.source_del_flag=0;
-- 期望：balanced=0 的行数为 0
```

## 8. 发现、证据边界与结论

### 8.1 发现（无阻塞项）

| 编号 | 严重度 | 问题 | 影响 / 建议 |
|---|---|---|---|
| **F1** | 中 | `scripts/verify-owner-base.ts` 的失败分类已过时：`defaultOwners` 期望值应为 1 却按「≠0 即失败」判定；`legacyNull` 在 032 后新建货主时必然 >0（预览克隆 `S0002`，created 02:51，晚于 032 的 02:35）也被判失败；脚本硬编码 `.local/mysql/dev.json`（031，直接抛 `Table 'maozhi_dev_sample.master_owners' doesn't exist`） | 实测：直跑 `npx tsx scripts/verify-owner-base.ts` → exit 1（无 `master_owners`）；把同一检查集指向 033 克隆 → `failures=[[defaultOwners,1],[legacyNull,1]]`、exit 1。**验收工具误导，不是数据缺陷**。建议另批改为期望值表（`newOwnerColumns=5`、`defaultOwners=1`、`outboundOwnerNullable=0` 等）、`legacyNull` 降为信息项（或只按「迁移时点」核对）、库名参数化并在验收记录写明库名；本批只登记不修（不写代码） |
| **F2** | 低 | `scripts/sql/verify-inventory-posting.sql` 的窗口函数按 (`warehouse_code`,`product_code`) 分区，**未含 `owner_code`**；该 SQL 被 `tests/e2e/inventory-posting.spec.ts:145-157` 直接执行并断言 `balanced=1` | P1-3 起同仓同商品可有两个货主，链式「上一行 after vs 本行 before」会跨货主串行，产生 `chain_breaks>0` 的**假失败**。当前所有库业务数据都只有默认货主，372/372 未暴露。建议在 P3-1（库存按货主/按层）前把 `PARTITION BY` 加 `owner_code`；本批已用 owner 版 SQL 得到 0 不平衡（§5.1-1） |
| **F3** | 低 | 本地 3307 实例残留 1226 个 `maozhi_*` 库：`dev` 1、`dev_sample` 1、`preview` 1、`test_*` 217、`restore_*` 1004、`heat/theme` 2；其中 **56 个已应用 033**（按 `maozhi_` 前缀的 `dev` / `dev_sample` / `preview` / `test_*` / `restore_*` 枚举） | 不影响 P1-5 结论，但（a）「033 已应用」必须按库声明，（b）实例资源占用与误连风险。清理属破坏性操作，须用户确认后另做，本批未删任何库 |
| **F4** | 低（证据边界） | 本地**没有任何非默认货主的单据/库存/流水**：56 个已应用 033 的本地库（含预览克隆）的 `outbound/inbound/stock` 非默认货主计数均为 0 | 「全货主合计 = 各货主之和」「多货主出库/盘点」只有单测/E2E 证据（`owner-p1-3.test.ts` 双货主调整互不影响、`stocktake-owner-guard.test.ts` 四例、`owner-filter.test.ts` 过滤与候选、E2E `owner-filter.spec.ts` 10 例），**无持久化数据证据**；同名双货主也无专项用例（结构上 name 无唯一约束）。若要演示多货主数据，须另立受控造数/应用决定，不得在本批静默写样本库 |
| **F5** | 信息 | 6 张入库单名称快照 ≠ 当前货主名称（§4 信息项） | 快照语义正确，非缺陷 |
| **F6** | 信息 | `maozhi_dev_sample` 仍 031；032/033 未应用到开发样本库 | 既定（`archive/acceptance/P1_1_ACCEPTANCE.md` §7）；应用需用户确认 + 备份 + 指纹（`P1_1` §9.3）。另：预览克隆因存在 032 后新建货主，**032 down 会被 `guardOwnerBaseDown` 拒绝**（设计如此），回退证据只来自干净克隆演练 |

### 8.2 证据边界

- **代码完成**：是（P1-1/P1-2/P1-3 已合并 master `b29d333`）。
- **构建通过**：是（`npm run build` EXIT=0，`b29d333` 代码）。
- **完整自动化**：717/717 单测、主 E2E 372/372、目录 E2E 20/20（复用上一轮，未重跑）。
- **本地库只读核对**：是（预览克隆 033 + 一个 033 联系人库 + 031 基线比对）。
- **未做**：开发样本库应用 032/033、多货主持久化数据、实体 PDA/微信真机、生产验收；本批未写任何库、未改代码、未合并。

### 8.3 结论

**P1-5：pass（无阻塞项）。** 依据：033 已在迁移库应用且列已 `NOT NULL`（§3）；四表 owner 空值/孤儿/流水↔单据货主不一致均为 0（§4）；聚合库存差 0（共有键差 0、流水链 0 不平衡、演练前后指纹一致，§5.1）；联系人无孤儿/默认唯一、默认货主唯一且不可停用、停用按该货主、同名允许且不展示编码（§5.2/§5.3）；单货主主链沿用 717/717 + 372/372 + 20/20 + build 0 的完整证据，且数据层单货主对账 0 差异（§6）；零「供应商」（§6.3）。F1/F2 是**验收/测试工具**缺陷，不影响上述业务结论，但应在其后续批次修复。

**P2 go/no-go 建议：go（有条件）。**

1. **P1-5 无阻塞失败项**，满足 `IMPLEMENTATION_PLAN` P2 门禁①「P1-5 回归无阻塞项」；门禁②（`P2_SPEC` 经用户确认）与门禁③（分支自当时 master 新建）由队长/用户确认。
2. 条件 A：**P2 首个迁移批（P2-1/034）之前修 F1**，或改用库名参数化的核对脚本，否则 P2 的迁移验收会继续得到误导性的 exit 1。
3. 条件 B：**P3-1 前修 F2**（owner 进窗口分区），避免多货主数据出现后 E2E 假失败。
4. 条件 C：是否把 032/033 应用到 `maozhi_dev_sample` 必须单独立项（备份 + 指纹 + 用户确认）；P2 不得默认写开发样本库，也不得靠「预览克隆已 033」代替开发库应用记录。
5. 条件 D：P2 期间库存零变化（迁移差 0、业务差 0）；本记录的多货主数据空白（F4）不构成 P2 阻塞，但不得据此宣称「多货主数据已验收」。

## 9. 修订记录

- 2026-11-29：新建本记录（P1-5 回归与迁移验收，只读）。核对 master `b29d333`（验证时 HEAD `17c4527`，其间提交均为 docs-only，`apps/packages/scripts/tests` 差异 0）；复用 P1-3 完整 test/E2E/构建/演练证据；补充 033 应用与 checksum、owner 空值/孤儿、按货主分区的聚合对账、031↔033 逐仓逐品比对、联系人/默认货主/停用/同名约束、零供应商等只读核对；登记 F1–F6（F1 中、F2/F3/F4 低、F5/F6 信息），给出 P2 go（有条件）。未改代码、未写样本库、未合并。

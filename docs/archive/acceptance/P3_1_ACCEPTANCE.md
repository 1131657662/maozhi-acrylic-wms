# P3-1 聚合库存表改名与 `product_id` 键：验收记录

> 批次：P3-1（`MULTI_OWNER_SPEC` §15.3 P3 第 1 批），分支 `codex/p3-1-stock-aggregate`（已按 FL-11 例外合并 master），起点 `master@16c9654d`。
> 代码/L3 SHA：`df3f7fbb`；合并：**merge `1041addc`**（parents `16c9654d` + `bc14a9be`，`--no-ff`）；合并后收尾：`codex/p3-1-closeout`（仅 docs/.dsh）。
> 结论：**代码、构建、单测通过；完整 E2E 主套件 435/436（唯一失败为既有 FL-11 `reports-charts:56` turnover），目录套件 20/20；按纪律不宣称 L3 全绿；已按用户批准的 FL-11 例外合并 master `1041addc`，FL-11 保持 OPEN。**
> 规格：[P3_1_SPEC.md](../../P3_1_SPEC.md)；台账 `DECISION_LOG` P31-1…17；计划 `IMPLEMENTATION_PLAN` P3-1。

## 1. 交付内容

| 项 | 结果 |
|---|---|
| F2 硬门禁 | `scripts/sql/verify-inventory-posting.sql` 的窗口/`PARTITION BY`/`GROUP BY`/`JOIN` 全部补 `owner_code`，语句数仍 3；`inventory-posting-sql.test.ts` 覆盖历史两货主同码各自平衡 |
| 050 迁移 | `stock` → `stock_aggregate`；`product_id` 按 `master_products.code` 回填并进主键 `(warehouse_code,owner_code,product_id,source_del_flag)`；`product_code` 保留 + 等价唯一键 `stock_aggregate_code_uq`；**不新增 stock 复合外键**（P31-13） |
| 历史例外（t4 F1） | 软删且 0/0、商品无法解析的存量行移入 `stock_legacy`（原 11 列原值 + `product_id` NULL + `legacy_reason`/`migrated_at`，不建占位商品）；活行/非零无法解析仍 fail closed |
| 读模型兼容 | `stock` = `stock_aggregate UNION ALL stock_legacy`（TEMPTABLE；历史行 `product_id` NULL），保留旧读与总行数；写路径统一 `stock_aggregate`；API/报表字段与口径不变 |
| 写路径 | `inventory/{posting,stocktake-posting,discovery-posting}`、`cycle-count/post`、`bucket-switch/{promote,shared,cells,runs}`、`rough-location/service`、`stocktake/{owner-guard,discovery-validation}` 改基表并写 `product_id` |
| 迁移守卫 | `db/aggregate-key-migration.ts`：up 拒绝非基础表/product_id 已存在/活行或非零无法解析/货主不一致/旧键重复；down 拒绝 product_id 空或身份不一致/legacy 非 0/0/旧键或 source_id 冲突/视图未同时引用两表或列类型不一致；down 原样恢复 legacy 行后删表 |
| 夹具/兼容 | `scripts/stock-fixture.ts` 列探测；旧 `through<050` 库仍写 `stock`；13 段迁移回退序列补 050；维护恢复 SQL 守卫兼容 INVOKER 视图；备份断言改 `stock_aggregate` + `VIEW stock` |
| 测试 | `stock-aggregate-migration.test.ts` 4 例（历史 P001、活行/非零/非基础表/product_id 已存在拒绝、down/再 up 逐行指纹、down 四类拒绝） |

## 2. 提交链

| 提交 | 内容 |
|---|---|
| `6f6569a2` | t1 规格与 050 设计（docs） |
| `5b928f51` | F2 + 050 迁移 + 写路径/夹具/恢复兼容 + 测试（78 文件） |
| `cbb3bd1b` | t3 修备份 dump 过期断言（E2E） |
| `df3f7fbb` | t6 修 t4 F1：`stock_legacy` 分流 + UNION 视图 + down 原样恢复 + F2/F3/F4（39 文件） |
| t5 收口提交 | 本验收、台账/计划/README、`.dsh`、t7 两项文档 low findings（docs-only） |

## 3. 验证结果

### 3.1 L0 / 构建

| 命令 | 结果 |
|---|---|
| `npm run check:preflight` | exit 0（typecheck、文案 0 命中、token 新增 0、裸 DOM title 0） |
| `npm run build` | exit 0（`typecheck` + Web 构建） |

### 3.2 L3 完整单测（代码 `df3f7fbb`）

| 命令 | 结果 |
|---|---|
| `npm run test` | **926/926 pass，0 fail，exit 0**（3008667 ms，约 50m08s） |

日志：`.local/evidence/p3-1-t6/full-test.log`。

### 3.3 L3 完整 E2E（代码 `df3f7fbb`；`retries=0`，主/目录分别记录、不短路）

| 套件 | 结果 | 用时 |
|---|---|---|
| 主套件 | **435 passed / 1 failed / 0 skipped / 0 flaky，exit 1** | 3104.1s（51.7m） |
| 目录套件 | **20/20 passed，exit 0** | 348.7s（5.8m） |
| 总退出码 | 1（主套件失败；目录套件已独立执行并通过） | — |

唯一失败：`tests/e2e/reports-charts.spec.ts:56:3`「B7a-2 turnover shortening the default date preset also shortens the chart」——`shortened.report.fromDay` 期望 `2026-04-01`、实得 `2025-11-01`（抓到页面初始默认区间请求）。该用例即既有 **FL-11**，本轮为复发，不是 P3-1 改动路径（未改报表/图表与 `reports-charts.spec.ts`）。

- 失败证据冻结：`.local/evidence/p3-1-t5/l3-r1/`（main.log、catalog.log、summary.json、report.json、e2e-api.log、`failure-reports-charts/` trace/error-context/截图）。
- 隔离复现（同机/同配置/独立临时库，`--repeat-each=5`）：`npx playwright test tests/e2e/reports-charts.spec.ts:56 --repeat-each=5 --retries=0` → **10/10 passed（1.3m）**，未复现；日志 `.local/evidence/p3-1-t5/fl-11-repeat5.log`。
- 按纪律：**L3 未通过（主 435/436）；FL-11 保持 OPEN，未关闭；不用重试刷绿、不重跑同 SHA 全量**。三个结论分离：① L3 未通过；② FL-11 为既有环境/测试时序，本轮 1 次复发 + 隔离 10/10 未复现，保持 OPEN；③ 用户已批准 FL-11 例外并合并 master `1041addc`（例外 ≠ FL-11 关闭），见 §7。

### 3.4 preview 新鲜克隆 up/down/再 up（t6 执行、t7 独立复验）

- 源库：`maozhi_preview_ee33f6c8441a55c0`（049）→ mysqldump 克隆到临时 `maozhi_test_*`。
- BEFORE / UP / DOWN / RE-UP 均为 **127 行 / 4637 包 / 1393.1562 吨、journal 846、bucket 0**。
- UP：`stock`=VIEW，126 行 `stock_aggregate` + 1 行 `stock_legacy` = 视图 127；legacy 行 11 个原列逐列原值（含 `source_row_json`）、`product_id` NULL、`legacy_reason`/`migrated_at` 有值；无占位商品；aggregate 无 P001、`product_id` NULL=0、无法解析=0、货主不一致=0；视图 `IS_UPDATABLE=NO`。
- DOWN：`stock` 恢复基础表 127 行，逐行 JSON 指纹与结构（列/索引/FK）与迁移前一致；`stock_legacy` 已删、`product_id` 列已移除。
- 克隆与临时库已 DROP。证据：`.local/evidence/p3-1-t6/clone-rehearsal.log`；t7 独立复验见 `.local/evidence/p3-1-review-t7/`。

### 3.5 定向与专项

| 项 | 结果 |
|---|---|
| 迁移测试 `stock-aggregate-migration.test.ts` | 4/4 pass |
| 定向 A（视图/UPDATE 相关 20 文件） | 78/78 pass |
| 定向 B（maintenance + 迁移链 16 文件） | 39/39 pass |
| `maintenance-backup` + `maintenance-restore{,-cli,-report}` | 10/10 pass（视图 DEFINER/INVOKER 与备份断言修复后） |
| t7 独立验证 | F1 修复 **pass**；fail-closed/残留写视图/门禁复验通过；仅 2 项文档 low findings 已在 t5 修复 |

## 4. t7 低优先级项处理

| 项 | 处理 |
|---|---|
| DECISION_LOG P31-5/P31-11 仍按生效呈现 | 两行已标「**已废弃（被 P31-15 取代）**」；P31-5 的 MERGE 口径、P31-11 的「视图=基表」由 P31-15 的 UNION/TEMPTABLE、aggregate+legacy 逐行指纹取代 |
| P3_1_SPEC §4.2 未写 `stock_legacy` 后续处置 | 已补：P3-2 删除 `stock` 视图后，`stock_legacy` 保留为只读历史表，不并入 aggregate、不参与日常可用量；归档/删除另行立项并按会计留存与用户确认 |
| §3.2「12 个原列」不准确 | 更正为 **11 个原列** + `product_id` NULL + `legacy_reason`/`migrated_at`（同步 `.dsh` 与 P31-15） |

## 5. 边界与未做

- **预览已应用 050**：`maozhi_preview_ee33f6c8441a55c0` 已应用 `050_stock_aggregate_key`（用户已批准；备份 + 指纹 + 确认）；`maozhi_dev_sample`、`maozhi_dev` 仍为 049，未应用。
- **已按用户批准的 FL-11 例外合并 master `1041addc`**；`FL-11` 保持 **OPEN**（例外 ≠ 关闭）；未合并其他批次的代码。
- 未改桶层（044–049）、`stock_journal`、报表/工作台/库存页口径与业务规则；未做 `StockBalance`（P3-2）、Web/端侧、P5-1、历史单据迁移。
- P3-2 删除 `stock` 视图与 `StockBalance` 接管读仍待后续批次；`stock_legacy` 仅为过渡历史表。
- E2E 主套件非全绿（FL-11 既有），**L3 未通过 ≠ FL-11 已解决 ≠ 可合并**；用户已批准 FL-11 例外合并 master `1041addc`（例外 ≠ 关闭）。

## 6. 证据索引

| 内容 | 路径 |
|---|---|
| 验收/规格 | `docs/P3_1_ACCEPTANCE.md`、`docs/P3_1_SPEC.md` |
| 台账/计划 | `docs/DECISION_LOG.md` P31-1…17、`docs/IMPLEMENTATION_PLAN.md` P3-1 |
| 完整单测 | `.local/evidence/p3-1-t6/full-test.log` |
| L0/构建 | `.local/evidence/p3-1-t6/preflight.log`、`build.log` |
| L3 E2E 冻结 | `.local/evidence/p3-1-t5/l3-r1/`（含 `failure-reports-charts/`） |
| FL-11 隔离 | `.local/evidence/p3-1-t5/fl-11-repeat5.log` |
| 克隆演练 | `.local/evidence/p3-1-t6/clone-rehearsal.log` |
| 定向 A/B | `.local/evidence/p3-1-t6/targeted-a.log`、`targeted-b.log` |
| t7 独立验证 | `.local/evidence/p3-1-review-t7/` |

## 7. 合并后收尾（t8，2026-12-05）

| 项 | 结果 |
|---|---|
| 合并 | **merge `1041addc`**（`merge: P3-1 stock aggregate (FL-11 exception)`，parents `16c9654d` + `bc14a9be`，`--no-ff`），origin/master 同步 |
| 例外依据 | **FL-11** `reports-charts.spec.ts:56` turnover：L3 主套件 435/436、隔离 `--repeat-each=5` 10/10 未复现；用户批准 FL-11 例外合并，**例外 ≠ FL-11 关闭** |
| L3（代码 `df3f7fbb`） | 单测 **926/926**；E2E 主 **435 passed + 1 failed（FL-11）**、目录 **20/20**；数字与合并前一致，未改写 |
| 050 预览应用 | `maozhi_preview_ee33f6c8441a55c0` 已应用 050：`stock`=VIEW，**127 行 = `stock_aggregate` 126 + `stock_legacy` 1（P001）**；视图 4637 包 / 1393.1562 吨；journal 846、bucket 0 不变；P001 为软删 0/0、`product_id` NULL、`legacy_reason`/`migrated_at` 有值，无占位商品 |
| 边界 | `maozhi_dev_sample`/`maozhi_dev` 仍 049；本次收尾仅 docs/.dsh，不重跑测试、不改产品代码 |
| 下一批 | **P3-2**（`StockBalance` 双层读模型 + 库存页两层；删除 `stock` 视图、`stock_legacy` 保留为只读历史表） |

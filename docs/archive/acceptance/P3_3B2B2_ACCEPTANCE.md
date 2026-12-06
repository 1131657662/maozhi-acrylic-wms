# P3-3b2b-2 报表并入实桶 + 全部层合并视图 + 只读 StockBalance 验收记录

> 批次：P3-3b2b-2（P3-3b2b 的第二段）。功能分支 `codex/p3-3b2b2-reports-layers`（起点 `master@ad9702a`）。
> **代码/L3 最终 `ab12de1`（t6 修 t4 F1–F6；t7 复审 pass）；L3 运行 HEAD `fd80c5a`（仅文档差异）**。**已按用户批准以 `--no-ff` 合并 master：merge `510a358`（parents `ad9702a` + `76dfb6d`），origin/master 同步 `510a358`**；合并后收尾在 `codex/p3-3b2b2-closeout`（**仅 docs/.dsh，不再合并**）。
> 规格：[P3_3B2B2_SPEC.md](../../P3_3B2B2_SPEC.md)；台账：`DECISION_LOG`「P3-3b2b-2」P3B2B2-1…19；计划：`IMPLEMENTATION_PLAN` P3-3b2b-2；上一批：[P3_3B2B1_ACCEPTANCE.md](../.././archive/acceptance/P3_3B2B1_ACCEPTANCE.md)。

## 1. 结论

| 项 | 结论 |
|---|---|
| 交付状态 | **P3-3b2b-2 完成并已合并 master（merge `510a358`，origin 同步）**：t1 规格/读口径 → t2 读路径实现 → t3 Web 全层视图 → t4 needs_revision（F1–F6）→ t6 修复 → t7 复审 **pass**（仅 T7-F1 low 文档项）→ t5 收口（T7-F1 修正、L3、验收/台账/计划/.dsh）→ t8 合并后收尾。 |
| 迁移 | **无迁移**；下一个迁移号仍为 **048（P2-6）**。未修改 044/045/046/047。 |
| 预览库 | 预览克隆 `maozhi_preview_ee33f6c8441a55c0` 仍为 **047 applied**；只读核对指纹不变：`stock` **127 行（live 126）**、**4637 包**、**1393.1562 吨**，`stock_journal` **846 行**，`stock_buckets` **0 行/0 件**。本批未写样本库/预览库。 |
| L3（代码 `ab12de1`） | 完整单测 **883/883 pass**（2271977.2 ms / 37m51.9s，fail 0，exit 0）；完整 E2E **主套件 419/419 + 目录套件 20/20**（2858.8s / 47m38.8s + 294.1s / 4m54.1s），两套件 exit 0、skipped 0、flaky 0；总退出码 0。**同 SHA 同条件只跑一次常规 L3**。 |
| 构建/L0 | `npm run build` exit 0；`npm run check:preflight` exit 0（类型、文案 0 违规、token 新增 0、裸 DOM title 0）。 |
| 生成物 | `npm run openapi` 已重生成 `docs/api/openapi.json`（新增 `layer`、`bucket`/`total`/`layers`、明细层/桶键字段），提交 `9b1d0a7`；`ENDPOINTS.md` 无内容变化。 |
| 复审 | t7 **verdict=pass**：F1 锚点两负例/正例、F2 历史库龄、F3 逐链隔离、F4 导出表头、F5/F6 收敛与登记独立复验；仅 T7-F1（low，文档）留本批修正。 |
| 合并状态 | **已按用户批准以 `--no-ff` 合并 master：merge `510a358`（parents `ad9702a` + `76dfb6d`），origin/master 同步 `510a358`；合并后收尾 `codex/p3-3b2b2-closeout` 仅 docs/.dsh，不再合并** |
| 下一批 | **P3-3b2b-3** 旧聚合切换工具（保留/可重建/实盘/影子/接管）；**P3-3b2c** 入库件重单撤销/更正（仍 409 延期）；P2-6 顺延 **048**；**FL-13/FL-14 保持 OPEN**。 |

## 2. 范围与交付物

| 交付物 | 内容 |
|---|---|
| 只读读模型 | `apps/api/src/features/stock/balance.ts`：`layerDelta`/`journalLayerSums`（层换算唯一公式）、`cellBalanceSource`（全部层合并列表/导出数据源，含 `sourceRow`）、`bucketKeyBalances`、`pendingByLayer`；as-of/040/工作台复用同一换算。 |
| 报表并入实桶 | 报表投影按层链重放（`Cell.chains` + `mergeChains`），月度/明细/周转/库龄/重述/图表/导出 = 聚合 + 实桶；明细新增 `inventoryLayer`/`inventoryLayerLabel`/`batchNo`/`grade`/`pieceWeightGrams`；锚点新增桶链 vs `stock_buckets.pieces` 并写回合并行。 |
| 工作台/看板 | 今日入库/出库、环比、14 日趋势并入实桶；看板 `analysis` 与报表共用投影/派生引擎同口径；删除「仅聚合层」提示，改为 basis 文案。 |
| 库存页全部层 | 默认 `layer=all` 合并行（含桶-only 仓品），聚合层/件重桶层/合计三层数量与分层待发/可发；`layer=aggregate` 保留单层；展开分层明细、调整/查看桶操作按层可用性显示；1440/1280 无整页横向溢出。 |
| 导出 | 库存 `layer=all` 数量列名标「合计」（`库存包数（合计）`等），`layer=aggregate` 保持原列名；job/writer/Web 面板同源；keyset 仍按合并关系分批。 |
| 测试/资产 | 新增 `report-buckets.test.ts`（A+B、锚点两负例、历史入库库龄、逐链隔离、aggregate 待发）、`stock-layers.spec.ts`（3 例）、导出表头断言；`.local` 截图与 L3 证据；本记录与 `.dsh`。 |
| 文档 | `P3_3B2B2_SPEC`（§3/§4/§6/§7/§15）、`REPORT_SPEC` §12、`WORKBENCH_SPEC` §12、`STOCK_PAGE_SPEC`、`DECISION_LOG` P3B2B2-1…19、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`docs/README`、`.dsh`。 |

**不做/延期**：旧聚合切换工具（保留/可重建/实盘/影子/接管）；`StockBalance` 写服务与 `cellBalances`/独立 `available`/看板 CTE/旧 `/stock` 跨路径统一查询（延期 P3-2）；盘点/调整/确认/撤销/更正写入；入库件重单撤销/更正（409 保持）；桶层盲盘/发现行/导出；P3-1/P5-1 分层报表；PDA/小程序；P2-6 导入；历史单据迁移。

## 3. 关键边界与登记

1. **一层只算一次**：一行只属一层；桶行聚合 delta 与聚合前后值恒 0；合计 = 聚合 + 实桶（1 件 = 1 包；件×具体克重折吨），影子桶不计、不写流水。
2. **逐层账本**：聚合链与每个完整桶键链各自重放/校验；桶链期初可证 0，聚合链沿用 T0/导入锚点与缺值不空 0；不得把两层 before/after 拼成一条链。
3. **锚点写回合并行**：T4-F1 修复后锚点失败同时标记层链与 `cell.periods`；聚合/桶两类负例均不可验证。
4. **库龄逐链隔离**：T4-F3 后链级 FIFO 不以合并行 `checkState` 为门槛；断链聚合余额进无法归龄，干净桶链仍入档；库存页历史入库行传 `sourceRow`（T4-F2）。
5. **库存页视图**：`layer=all` 默认、`aggregate` 单层、`bucket` 桶明细；聚合层视图待发/可发只计 `package_tonne` 行（T4-F6 有意修正，混合层看 `all`）。
6. **t3 遗留边界（保留）**：合并行「调整库存」对「聚合层为 0 且有实桶」的行隐藏（API 未暴露 live 聚合行标记；零聚合 live 行可在聚合层视图调整）。导出列名边界已由 T4-F4 修复，不再保留。
7. **F5 延期**：`cellBalances(db,filter,at)`、独立 `available()`、看板 CTE 与旧 `/stock` 的统一查询登记 P3-2；本批只读读模型不宣称全路径已完成。
8. **只读**：本批不写库存/流水/审计；预览与样本库仅只读核对；无迁移。

## 4. 审查链

| 轮次 | 结论 | 提交 | 要点 |
|---|---|---|---|
| t1 | 完成 | `e8a801e` | 规格/读口径 + 文档/台账/计划 |
| t2 | 完成 | `66edc47`、`b31469d`、`52992c3` | StockBalance 读侧、报表/工作台/看板并入、库存列表合并行、删提示；空桶/旧库守卫修正 |
| t3 | 完成 | `52d32e9` | Web 三视图、分层明细、报表口径文案、新 E2E |
| t4 | **needs_revision** | — | F1 锚点未写回合并行（high）、F2 历史库龄 sourceRow（high）、F3 库龄未逐链隔离、F4 导出列名、F5/F6 收敛或登记 |
| t6 | 完成 | `ab12de1`、`60f028e` | F1–F4 修复、F5/F6 收敛/登记、定向 223/223、相关 E2E 45/45 |
| t7 | **verdict=pass** | — | 独立探针复验全部验收项；仅 T7-F1（low，文档）留 t5 |
| t5 | 本记录 | `fd80c5a`、`9b1d0a7` + 收口 docs | T7-F1 修正、L3、验收/计划/台账/.dsh；**不合并 master** |

## 5. L3 验证

### 5.1 命令与结果

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **883/883 pass，fail 0**（2271977.2 ms / 37m51.9s，exit 0） |
| 完整 E2E `npm run test:e2e` | **主套件 419/419 passed**（2858.8s / 47m38.8s）；**目录套件 20/20 passed**（294.1s / 4m54.1s）；两套件 exit 0、skipped 0、flaky 0；总 exit 0 |
| 构建 `npm run build` | exit 0 |
| L0 `npm run check:preflight` | exit 0 |
| OpenAPI `npm run openapi` | 重生成并提交 `9b1d0a7`；无契约漂移 |
| 只读样例 | 预览库指纹 127/4637/1393.1562（live 126）、journal 846、bucket 0；示例库库龄合计 = 在库全成立，纯历史收发行 31/48 已归龄 |

证据（不进 Git）：`.local/evidence/p3-3b2b2-l3/{unit.log,e2e.log,summary.json,main.log,catalog.log,main-report.json,catalog-report.json}`。

### 5.2 E2E 口径与 flake

- 主套件与目录套件**分别执行、分别记录、分别判定**；本 SHA 一次常规 L3 全绿（flaky 0），未重跑刷绿。
- 既有 **FL-13**（`corrections.spec.ts:192` 日期面板动画）在本轮 L3 未复现，但按关闭标准**保持 OPEN**（L3 通过 ≠ FL 关闭）；本批 L1 曾复现 1/416（单跑 1/1、repeat5 4/5），已在 `E2E_FLAKE_LEDGER` 记录。**FL-14 保持 OPEN**；FL-15/FL-16 已关闭。
- 未新增 FL 条目；无测试放宽、无 retries、无 fixme。

## 6. 证据边界与后续

- 本记录证明：代码完成、构建/L0 通过、L3 完整单测与两套件 E2E 通过、预览/示例库只读核对；**不证明**生产验收、实体设备验收或「件重库存全部可用」——切换工具、入库件重撤销/更正、桶层盲盘/发现行/导出、P3-1/P5-1 分层报表仍未完成。
- 合并已完成（`510a358`，origin 同步）；合并后收尾只允许 docs/.dsh，不得再改产品代码或再次合并。
- 下一批：**P3-3b2b-3** 切换工具；**P3-3b2c** 入库件重撤销/更正；P2-6 顺延 **048**。

## 7. 合并后收尾（t8，2026-12-04）

| 项 | 记录 |
|---|---|
| 合并 | **`510a358`（`merge: P3-3b2b-2 reports with buckets and all-layer view`）**；parents **`ad9702a`（master）+ `76dfb6d`（功能分支收口）**；`--no-ff`；`origin/master` 已同步 `510a358`。 |
| 合并前状态 | 功能分支 `codex/p3-3b2b2-reports-layers` 工作区干净；L3 代码 `ab12de1`（运行 HEAD `fd80c5a`，仅文档差异）；完整单测 **883/883**、E2E **主 419/419 + 目录 20/20**（exit 0/flaky 0）。 |
| 合并后状态 | master `510a358`；收尾分支 `codex/p3-3b2b2-closeout` 仅 docs/.dsh；**未再改产品代码、未再次合并**。 |
| 迁移 | 无；下一个迁移号仍 **048（P2-6）**。 |
| 预览库 | `maozhi_preview_ee33f6c8441a55c0` 仍 **047 applied**（045/046/047 已应用）；只读指纹不变：`stock` **127 行（live 126）**、**4637 包**、**1393.1562 吨**，`stock_journal` **846 行**，`stock_buckets` **0 行/0 件**；合并/收尾均未写样本库或预览库。 |
| flaky | **FL-13 OPEN**（本批 L1 复现 1/416，L3 未复现但未达关闭标准）；**FL-14 OPEN**；**FL-15/16 已关闭**；未新增 FL。 |
| 后续 | **P3-3b2b-3** 旧聚合切换工具（保留/可重建/实盘/影子/接管）；**P3-3b2c** 入库件重单撤销/更正（仍 409）；P2-6 续 **048**；分层周转/分层列归 P3-2/P5-1；F5 延期项（`cellBalances`/独立 `available`/旧 `/stock` 跨路径统一）归 P3-2。 |

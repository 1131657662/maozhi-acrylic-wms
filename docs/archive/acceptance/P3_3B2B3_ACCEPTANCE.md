# P3-3b2b-3 聚合库存切桶（影子/提升/接管）验收记录

> 批次：P3-3b2b-3（P3-3b 切换工具段）。功能分支 `codex/p3-3b2b3-bucket-switch`（起点 `master@4719a19e`）。
> **代码/L3 最终 `ea2822c1`（t6 修 t4 F1–F6；t7 复审 pass）；t5 收尾仅 docs/.dsh（不改产品代码）**。**已按用户批准以 `--no-ff` 合并 master：merge `b0bd793`（parents `4719a19e` + `b7216d5`），origin/master 同步 `b0bd793`**；合并后收尾在 `codex/p3-3b2b3-closeout`（**仅 docs/.dsh，不再合并**）。
> 规格：[P3_3B2B3_SPEC.md](../../P3_3B2B3_SPEC.md)；台账：`DECISION_LOG`「P3-3b2b-3」P3B2B3-1…11；计划：`IMPLEMENTATION_PLAN` P3-3b2b-3；上一批：[P3_3B2B2_ACCEPTANCE.md](../acceptance/./P3_3B2B2_ACCEPTANCE.md)。

## 1. 结论

| 项 | 结论 |
|---|---|
| 交付状态 | **P3-3b2b-3 完成并已合并 master（merge `b0bd793`，origin 同步）**：t1 规格/迁移判断 → t2 切换 API → t3 Web 维护页页签/E2E → t4 独立验证 **needs_revision**（F1–F6）→ t6 修复 → t7 复审 **pass**（仅非阻断低风险观察）→ t5 收口（L3、验收/计划/台账/.dsh）→ t8 合并后收尾。 |
| 迁移 | **无迁移**；下一个迁移号仍为 **048（P2-6）**。未修改 044/045/046/047，未应用任何库。 |
| 预览库 | 预览克隆 `maozhi_preview_ee33f6c8441a55c0` 仍 **047 applied**；只读核对：`stock` **126 live 行**、**4637 包**、**1393.1562 吨**，`stock_journal` **846 行**，`stock_buckets` **0 行/0 件**，`stock_bucket_switch_runs` **0 行**、`stock.bucket_switch` 操作 **0 行**。本批未写预览库/样本库。 |
| L3（代码 `ea2822c1`） | 完整单测 **892/892 pass**（2297105.6 ms / 38m17.1s，fail 0，exit 0）；完整 E2E **主套件 423/423 + 目录套件 20/20**（2955.3s / 49m15.3s + 314.3s / 5m14.3s），两套件 exit 0、skipped 0、flaky 0；总退出码 0。**同 SHA 同条件只跑一次常规 L3**。 |
| 构建/L0 | `npm run build` exit 0；`npm run check:preflight` exit 0（类型、文案 0 违规、token 新增 0、裸 DOM title 0）。 |
| 生成物 | `npm run openapi` 无 diff（契约字段未变；9 条 bucket-switch 端点已在 t2 提交 `fefeafa7` 生成）。 |
| 复审 | t7 **verdict=pass**：F1–F6 逐项独立复验通过；仅列非阻断低风险观察（见 §3.6）。 |
| 合并状态 | **已按用户批准以 `--no-ff` 合并 master：merge `b0bd793`（parents `4719a19e` + `b7216d5`），origin/master 同步 `b0bd793`；合并后收尾 `codex/p3-3b2b3-closeout` 仅 docs/.dsh，不再合并** |
| 下一批 | **P3-3b2c** 入库件重单撤销/更正（仍 409 `BUCKET_LAYER_UNSUPPORTED`）；P2-6 商品/批次导入 **048**；分层周转/分层列归 P3-2/P5-1；**FL-13/FL-14 保持 OPEN**。 |

## 2. 范围与交付物

| 交付物 | 内容 |
|---|---|
| 契约 | `packages/contracts/src/stock-bucket-switch.ts`：cell/预检/run/候选/状态/错误文案、`bucketSwitchStatusLabels`/`bucketSwitchSourceLabels`；4 类审计动作（`stock.bucket_switch.create/promote/abort/supersede`）。 |
| API | `apps/api/src/features/stock/bucket-switch/*`：GET cells（live del=0、keyset、canRebuild 粗判+原因、shadow run、盘点状态）；POST preview（只读）；POST runs（影子，不写流水/不改聚合、幂等、同键复用）；GET runs/list+detail（影子行与审计事件）；POST reconcile（只读）；promote（同一 `stock.bucket_switch` 成对流水、聚合 cell 置 0、影子转正/并入并保留 0 件、失败零库存写入并置 aborted）；abort；retry（接管链）。全部 web + admin，写接口 `Idempotency-Key`。 |
| 写入守卫 | `assertNoShadowSwitch` 挂 `postInboundLines`/`prepareInventory`/聚合盘点回写/盘盈发现行；聚合层盘点建单在影子期 409；件重桶写入与日期更正不拦；旧库无 045 时接口 409、守卫 no-op。 |
| Web | 系统维护页「库存切换」页签（不新增路由/侧栏，整页 admin-only）：可切 cell 表、运行表、发起抽屉（来源/实盘候选/预检/原因）、提升/中止二次确认、只读对账、运行详情（影子行/审计事件/接管链）、接管抽屉；状态/来源/动作全中文；提升后失效相关查询键。 |
| 测试/资产 | `apps/api/tests/bucket-switch.test.ts`、`bucket-switch-candidates.test.ts`（9 例：影子→提升守恒/幂等/审计、水位 backstop 自动中止、守卫与桶层合并、abort/接管、接管链两次换键、del=1、可重建、差额/重复/旧值/混合拒绝、旧库 fail closed）；`tests/e2e/bucket-switch.spec.ts`（4 例：列表/空错态/预检、提升守恒、中止/接管、权限；1440/1280 截图 `.local/evidence/` 不进 Git）；`impact-map` 已登记。 |
| 文档 | 本记录、`P3_3B2B3_SPEC`、`DECISION_LOG` P3B2B3-1…11、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`docs/README`、`E2E_FLAKE_LEDGER`、`.dsh`。 |

**不做/延期**：§5.1 保留聚合的代码（默认即不操作）；实盘差异自动入账（先用既有聚合层盘点对齐）；按比例/平均值/平均件重拆分；桶→聚合回切；入库件重单撤销/更正（409 保持）；盘点/报表/工作台/库存列表口径与展示改动（只加守卫）；`StockBalance` 写服务与分层周转/分层列（P3-2/P5-1）；`stock`→`stock_aggregate`（P3-1）；PDA/小程序；P2-6；历史单据迁移；新增迁移。

## 3. 关键边界与登记

1. **只处理 live cell**：`stock.source_del_flag=0`；del=1 历史快照不参与 expected/水位/置 0；旧库无 045 时切换接口 409 `BUCKET_SWITCH_UNSUPPORTED`。
2. **总量守恒**：提升写同一 `stock.bucket_switch` 操作的成对流水（aggregate `-expected` + bucket `+pieces×grams`，净额 0）；只把 del=0 cell 置 0；同键无实桶转正、已有实桶并入并把影子行 `pieces=0` 保留；失败零库存写入并置 `aborted`（409 `BUCKET_SWITCH_STALE`）。
3. **影子不计/零删除**：`is_shadow=1` 不进入任何库存口径/报表/可用量/导出，且不写流水；run 与影子行任何状态都不删除，状态/归属变更留审计。
4. **实盘差异口径（队长已确认 A）**：切换事务内只接受零差额；差异先由既有聚合层盘点把 cell 调到实盘合计，切换只做对账，不伪造单据。
5. **可重建口径（队长已确认 B）**：仅纯聚合 cell（无实桶/桶层流水，全部 aggregate 流水可追溯到件重入库且 Σ=stock）；混合 cell 只走逐桶实盘，避免无法唯一还原时造假桶。
6. **t7 非阻断低风险观察（登记，后续可清理）**：操作记录 summary 对新增字段（`shadowKeys` 数组、`status='none'` 等）显示「未识别/未记录」，原始审计 JSON 完整；审计对象类型仍沿用 kind=`stock` 显示「库存调整」；不影响 L3 与审计原始证据。
7. **只改切换**：日常入库/出库/撤销/更正/调整/盘点的数量计算与错误码不变；无迁移；端侧不参与、Web 是唯一确认点。

## 4. 审查链

| 轮次 | 结论 | 提交 | 要点 |
|---|---|---|---|
| t1 | 完成 | `ceee76c` | 本批理解+短规格；迁移判断=无迁移（048 仍 P2-6）；台账/计划/README 同步 |
| t2 | 完成 | `fefeafa7` | 契约/API/守卫/审计动作/OpenAPI；新增单测 8/8、定向 48/48、补充 46/46 |
| t3 | 完成 | `8c35ea81` | 维护页「库存切换」页签、发起/提升/中止/接管/对账/详情；E2E 4/4、L1 17/17 |
| t4 | **needs_revision** | — | F1 型号取错列（high）、F2 接管无法复用历史 0 件行（high）、F3 审计证据不完整（medium）、F4–F6（low） |
| t6 | 完成 | `ea2822c1` | F1–F6 修复；切换单测 9/9、定向 48/48、E2E 4/4、preflight/build exit 0、openapi 无 diff |
| t7 | **verdict=pass** | — | F1–F6 独立复验通过；仅非阻断低风险观察（§3.6） |
| t5 | 本记录 | L3 `ea2822c1` + 收口 docs | L3 完整单测/E2E、验收/计划/台账/.dsh；**不合并 master** |

## 5. L3 验证

### 5.1 命令与结果

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **892/892 pass，fail 0**（2297105.6 ms / 38m17.1s，exit 0） |
| 完整 E2E `npm run test:e2e` | **主套件 423/423 passed**（2955.3s / 49m15.3s）；**目录套件 20/20 passed**（314.3s / 5m14.3s）；两套件 exit 0、skipped 0、flaky 0；总 exit 0 |
| 构建 `npm run build` | exit 0 |
| L0 `npm run check:preflight` | exit 0 |
| OpenAPI `npm run openapi` | 无 diff |
| 只读样例 | 预览库 126 live 行/4637 包/1393.1562 吨、journal 846、bucket 0、switch runs 0、switch 操作 0；047 applied |

证据（不进 Git）：`.local/evidence/p3-3b2b3-l3-r1/`（`unit.log`、`unit-exit.txt`、`e2e.log`、`e2e-exit.txt`、`summary.json`、`main.log`、`catalog.log`、`main-report.json`、`catalog.json`、`e2e-api.log`、`preview-runs.ts`）。

### 5.2 E2E 口径与 flake

- 主套件与目录套件**分别执行、分别记录、分别判定**（`scripts/e2e-suites.ts` 串行、失败不短路）；本 SHA 一次常规 L3。
- 未新增 FL；**FL-13/FL-14 保持 OPEN**（L3 未复现 ≠ 关闭）；FL-15/16 已关闭。无 retries/fixme/断言放宽。

## 6. 证据边界与后续

- 本记录证明：代码完成、构建/L0 通过、L3 完整单测与两套件 E2E 通过、预览库只读核对；**不证明**生产验收或实体设备验收，**不得写成「件重库存全部可用」**——切换工具只完成受控切桶路径，入库件重单撤销/更正、桶层盲盘/发现行/导出、P3-1/P2-6/P5-1 仍未完成。
- 合并已完成（`b0bd793`，origin 同步）；合并后收尾只允许 docs/.dsh，不得再改产品代码或再次合并。
- 后续：**P3-3b2c** 入库件重单撤销/更正（409 保持）；P2-6 **048**；分层周转/分层列 P3-2/P5-1；t7 低风险审计展示项可随审计批清理。

## 7. 合并后收尾（t8，2026-12-04）

| 项 | 记录 |
|---|---|
| 合并 | **`b0bd793`（`merge: P3-3b2b-3 aggregate-to-bucket switch tool`）**；parents **`4719a19e`（master）+ `b7216d5`（功能分支收口）**；`--no-ff`；`origin/master` 已同步 `b0bd793`。 |
| 合并前状态 | 功能分支 `codex/p3-3b2b3-bucket-switch` 工作区干净；L3 代码 `ea2822c1`；完整单测 **892/892**、E2E **主 423/423 + 目录 20/20**（exit 0/flaky 0）。 |
| 合并后状态 | master `b0bd793`；收尾分支 `codex/p3-3b2b3-closeout` 仅 docs/.dsh；**未再改产品代码、未再次合并**。 |
| 迁移 | 无；下一个迁移号仍 **048（P2-6）**。 |
| 预览库 | `maozhi_preview_ee33f6c8441a55c0` 仍 **047 applied**（045/046/047 已应用）；只读指纹不变：`stock` **126 live 行**、**4637 包**、**1393.1562 吨**，`stock_journal` **846 行**，`stock_buckets` **0 行/0 件**，`stock_bucket_switch_runs` **0 行**、`stock.bucket_switch` 操作 **0 行**；合并/收尾均未写样本库或预览库。 |
| flaky | **FL-13/FL-14 保持 OPEN**；**FL-15/FL-16 已关闭**；未新增 FL（L3 通过 ≠ FL 关闭）。 |
| 后续 | **P3-3b2c** 入库件重单撤销/更正（仍 409 `BUCKET_LAYER_UNSUPPORTED`）；P2-6 续 **048**；分层周转/分层列归 P3-2/P5-1；t7 低风险审计展示项可随审计批清理。 |

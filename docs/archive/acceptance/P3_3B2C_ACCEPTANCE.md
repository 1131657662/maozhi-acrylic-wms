# P3-3b2c 入库件重单撤销/更正验收记录

> 批次：P3-3b2c（P3-3b 收尾段）。功能分支 `codex/p3-3b2c-inbound-bucket-reversal`（起点 `master@29e1346c`）。
> **代码/L3 最终 `3ffa048c`（t3 Web 提交；t4 独立验证与评审 pass）；t5 收尾仅 docs/.dsh（`34821131`，不改产品代码）**。
> **已按用户批准以 FL-11 例外以 `--no-ff` 合并 master：merge `7bba0e1b`（parents `29e1346c` + `34821131`），origin/master 同步 `7bba0e1b`**；合并后收尾在 `codex/p3-3b2c-closeout`（**仅 docs/.dsh，不再合并**）。
> 规格：[P3_3B2C_SPEC.md](../../P3_3B2C_SPEC.md)；台账：`DECISION_LOG`「P3-3b2c」P3B2C-1…8；计划：`IMPLEMENTATION_PLAN` P3-3b2c；上一批：[P3_3B2B3_ACCEPTANCE.md](P3_3B2B3_ACCEPTANCE.md)。

## 1. 结论

| 项 | 结论 |
|---|---|
| 交付状态 | **P3-3b2c 完成并已按用户批准以 FL-11 例外合并 master（merge `7bba0e1b`，origin 同步）**：t1 规格/迁移判断 → t2 入库撤销/更正 API → t3 Web 更正/撤销/详情与 E2E → t4 独立验证与评审 **pass**（无阻断项，2 条非阻断观察）→ t5 收口（L3、验收/计划/台账/.dsh）→ t6 合并后收尾。 |
| 迁移 | **无迁移**；下一个迁移号仍为 **048（P2-6）**。未修改 044–047，也未应用任何库。 |
| 预览库 | 预览克隆 `maozhi_preview_ee33f6c8441a55c0` 仍 **047 applied**；只读核对：`stock` **126 live 行 / 127 行**、**4637 包**、**1393.1562 吨**，`stock_journal` **846 行**，`stock_buckets` **0 行/0 件**，`stock_bucket_switch_runs` **0 行**、`stock.bucket_switch` 操作 **0 行**。本批未写预览库/样本库。 |
| L3（代码 `3ffa048c`） | **单测 901/901**、**E2E 主套件 425/426 + 目录套件 20/20**（即「L3 901/425+20」）：完整单测 **901/901 pass**（2455330.9 ms / 40m55.3s，fail 0，exit 0）；完整 E2E **主套件 425/426 passed**（3094.3s / 51m34.3s；唯一失败 `reports-charts.spec.ts:56:3` turnover「shortening the default date preset」= **既有 FL-11**，本批未改报表/图表，隔离 `--repeat-each=5` **10/10 通过**）、**目录套件 20/20 passed**（318.0s / 5m18.0s）；主套件 exit=1、目录套件 exit=0、总 exit=1。**按纪律同 SHA 只跑一次常规 L3、失败不重跑全量；L3 未全绿、不宣称通过，用户批准以 FL-11 例外合并（例外 ≠ FL-11 关闭）**。 |
| 构建/L0 | `npm run build` exit 0；`npm run check:preflight` exit 0（类型、文案新增 0、token 新增 0、裸 DOM title 0）。 |
| 生成物 | `npm run openapi` exit 0；仅在 t2 更新更正端点摘要（`docs/api/{openapi.json,ENDPOINTS.md}`），t4 复核无漂移。无新端点/契约字段变更（`packages/contracts` 未改）。 |
| 复审 | t4 **verdict=pass**：独立跑新增 API 单测 9/9、定向回归 55/55、独立探针 2/2、新 E2E 3/3，并复验 `check:preflight`/`build`/`openapi`/`git diff --check`；仅 2 条非阻断观察（见 §3.6）。 |
| 合并状态 | **已按用户批准以 FL-11 例外以 `--no-ff` 合并 master：merge `7bba0e1b`（parents `29e1346c` + `34821131`），origin/master 同步 `7bba0e1b`**；合并后收尾 `codex/p3-3b2c-closeout` 仅 docs/.dsh，不再合并。 |
| 下一批 | P2-6 商品/批次导入 **048**；分层周转/分层列归 P3-2/P5-1；**FL-11/FL-13/FL-14 保持 OPEN**（FL-11 已接受例外，但未关闭）；FL-15/16 已关闭。 |

## 2. 范围与交付物

| 交付物 | 内容 |
|---|---|
| 规格 | `docs/P3_3B2C_SPEC.md`：撤销按层分流、更正按原确认桶键绝对件数、证据/幂等/日期守卫、读模型/Web 复用、测试与实现清单；迁移判断=无迁移。 |
| API 撤销 | `document-lifecycle/proof.ts` 按 `inbound_lines.measure_mode` 分流；新增 `inbound-bucket-proof.ts`（确认操作唯一、原确认桶行 Σ件数/Σ折吨=原行值、完整桶键区间无其他动作/无更晚同键流水、链连续、当前 `stock_buckets.pieces`=最后 after、按有效净额回原桶键；净额零键跳过）；`inbound-proof.ts` 聚合分支限定 `inventory_layer='aggregate'`；`execute.ts` 删除入库桶 409 守卫并按层补偿（桶行 `inbound_receipt_id=本单`、`correction_id=NULL`、聚合列 0），混合单同一事务两层分别写、失败整笔回滚。 |
| API 更正 | `corrections/attribution.ts` 支持入库件重行按**原确认桶键绝对件数**（未列出=0；禁止换桶/加桶/重复键；`packages`/`weightGrams` 必须等于逐桶合计；换具体件重/换桶 422 `CORRECTION_BUCKET_INVALID` 文案要求撤销重录）；新增 `inbound-bucket-state.ts` 按 `source_line_id` 还原原确认/有效桶键；`create.ts` 写 `document_correction_lines` 行级证据 + `stock_buckets`/桶流水（`correction_id`、`source_line_id`、`inbound_receipt_id=NULL`、聚合列 0，不写 046）；`evidence/read/summary` 按层拆分，入库逐桶证据由桶流水派生（出库仍 046）；新增 `inventory/bucket-posting.ts` 的 `postInboundBucketDeltas` 共用写入口（`FOR UPDATE`、负库存/缺桶/溢出 409、空桶保留）。 |
| Web | 复用现有更正抽屉/撤销抽屉/详情摘要，不新增路由/侧栏/权限点：件重行按原桶键展示具体件重/原单件数/当前有效件数/更正后件数并按绝对件数提交与二次确认；撤销预览按层展示桶行当前/反向/补偿后件数与折吨，混合单两层同列；详情更正记录/有效数量面板显示件重桶有效件数与逐桶差额。仍仅 admin 可撤销/更正，operator 不渲染入口、API 403 兜底。 |
| 测试/资产 | `apps/api/tests/inbound-bucket-lifecycle.test.ts`（9 例）；`tests/e2e/inbound-bucket-lifecycle-ui.spec.ts`（3 例，1440/1280 截图 `.local/evidence/` 不进 Git）；`impact-map` 已登记 inbound/corrections/document-lifecycle/inventory → 新 spec。 |
| 文档 | 本记录、`P3_3B2C_SPEC`、`DECISION_LOG` P3B2C-1…8、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`P3_3B_SPEC` 状态/§8/§10、`docs/README`、`E2E_FLAKE_LEDGER`、`.dsh`（inbound/inventory/overview）。 |

**不做/延期**：出库扣桶/撤销/更正路径改动；盘点和切换；端侧；报表/工作台/库存页读口径；换具体件重/换桶（只能撤销重录）；`stock`→`stock_aggregate`（P3-1）；`StockBalance` 写服务与分层周转/列（P3-2/P5-1）；P2-6；历史单据迁移；新增迁移。

## 3. 关键边界与登记

1. **无迁移**：撤销/更正所需完整桶键、`pieces_delta/before/after`、`correction_id`/`source_line_id`/`effective_date`、`document_correction_lines` 行级证据与关闭/操作/审计/幂等结构在 044–047 后已具备；046 仅出库（多发货批次归属）。048 仍归 P2-6。
2. **一行一层与聚合零变化**：`piece_weight` 行只动桶层（`stock_buckets` + bucket 流水，聚合列恒 0），`package_tonne` 行只动聚合层；纯桶单撤销/更正后 `stock` 聚合行不变；混合单两层同事务分别写、禁止跨层冲抵。
3. **只回原桶键**：撤销按有效净额（原确认 + 前序更正）反向回原桶；更正只允许原确认桶键的绝对件数（未列出=0），禁止换桶/加桶/改具体件重；要换桶只能撤销重录（`DOMAIN_RULES` §3.1、`MULTI_OWNER_SPEC` §5.7）。
4. **证据/状态/守卫**：证据不足 → `ORIGINAL_EVIDENCE_MISSING`；同桶键后续库存动作/更晚同键流水 → `DOWNSTREAM_DEPENDENCY`；当前桶件数与最后 after 不一致 → `STOCK_EVIDENCE_MISMATCH`；负库存/缺桶 409；换桶/重复/数量不符/无变化 422；失败零写入。审计 `operation_log` before/after 含逐桶证据，幂等重放不重复，状态/关闭证据/归属日/关账/盘点锁仓沿用。
5. **净额零与桶保留**：净额为零的桶键不写反向行；全单净额为零仍允许撤销（只写关闭证据）；空桶保留行不删除；逐桶 `SUM(pieces_delta)=stock_buckets.pieces`。
6. **t4 非阻断观察（登记，不影响 L3/合入）**：① 多行共享同一完整桶键时，撤销桶行的 `source_line_id` 取该键最后一条流水所属行（按桶键汇总净额是规格允许口径，当前无消费者依赖行级归属）；② 规格 §9「日期更正同时移动桶行」未加桶专用断言，通用 `syncDocumentEffectiveDate` 按 operation/`correction_id` 覆盖桶行，属测试覆盖缺口而非缺陷（建议后续补断言）。
7. **只做入库件重撤销/更正**：出库扣桶/撤销/更正（046）、盘点、切换、端侧与报表读口径不动；端侧不参与，Web 是唯一确认点。

## 4. 审查链

| 轮次 | 结论 | 提交 | 要点 |
|---|---|---|---|
| t1 | 完成 | `5933c0d` | 本批理解+短规格；迁移判断=无迁移（048 仍 P2-6）；台账/计划/README 同步 |
| t2 | 完成 | `88e93117` | 撤销 proof/execute 按层；更正按原桶键绝对件数；桶写入/证据/读模型；新增 API 单测 9/9、定向回归 55/55；preflight/build/openapi exit 0 |
| t3 | 完成 | `3ffa048c` | Web 更正/撤销/详情复用；新 E2E 3/3、L1 12/12、相关回归 15/15；1440/1280 截图；impact-map/.dsh 更新 |
| t4 | **verdict=pass** | — | 独立复跑 API 9/9、定向 55/55、探针 2/2、E2E 3/3；核对聚合零变化/桶键对账/零写入/幂等/审计；无阻断项，2 条非阻断观察 |
| t5 | 本记录 | L3 `3ffa048c` + 收口 docs `34821131` | 完整单测 901/901；E2E 主 425/426（FL-11 既有开放）+ 目录 20/20；L3 未全绿；验收/计划/台账/.dsh；当时未合并 master |
| t6 | 本记录 §7 | merge `7bba0e1b` + 收尾 docs | 合并后收尾（仅 docs/.dsh）：merge/parents/origin、L3 901/425+20、FL-11 例外、预览指纹、FL/P2-6；**不写代码、不合并 master** |

## 5. L3 验证

### 5.1 命令与结果

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **901/901 pass**，fail 0（2455330.9 ms / 40m55.3s，exit 0） |
| 完整 E2E `npm run test:e2e` | **主套件 425/426 passed**（3094.3s / 51m34.3s，exit 1；唯一失败 `reports-charts.spec.ts:56:3`，FL-11 既有环境/测试时序）、**目录套件 20/20 passed**（318.0s / 5m18.0s，exit 0）；总退出码 1。**L3 未全绿** |
| 构建 `npm run build` | exit 0 |
| L0 `npm run check:preflight` | exit 0 |
| OpenAPI `npm run openapi` | exit 0；仅 t2 摘要变更，t4 复核无漂移 |
| 只读预览库 | 047 applied；`stock` 126 live/127 行、4637 包、1393.1562 吨；journal 846；bucket 0；switch runs 0、switch 操作 0（见 `.local/evidence/p3-3b2c-l3-r1/preview-check.json`） |

证据（不进 Git）：`.local/evidence/p3-3b2c-l3-r1/`（`unit.log`、`unit-exit.txt`、`e2e.log`、`e2e-exit.txt`、`summary.json`、`main.log`、`catalog.log`、`main-report.json`、`catalog.json`、`e2e-api.log`、`preview-check.{ts,json}`、`started-at.txt`、`sha.txt`、`worktree.txt`）。

### 5.2 E2E 口径与 flake

- 主套件与目录套件由 `scripts/e2e-suites.ts` 串行执行、分别记录、分别判定（失败不短路）；本 SHA 一次常规 L3，**失败不重跑刷绿**。
- 根因分类：主套件唯一失败为 **FL-11（既有 OPEN）**——turnover 用例抓到的仍是页面初始默认区间请求（`fromDay` 期望 `2026-04-01` 实得 `2025-11-01`），与 P3-3b2c 改动（入库撤销/更正、Web 抽屉与 `inbound-bucket-lifecycle-ui`）无交集；本批未改 `reports-charts.spec.ts`、报表/图表代码或 helper。隔离证据：`npx playwright test tests/e2e/reports-charts.spec.ts:56 --repeat-each=5` **10/10 通过**（1.1m，日志 `fl-11-repeat5.log`）；按 §1.1 **一次全量复现/一次隔离未复现均不关闭 FL-11**，保持 OPEN。
- 未新增其他 FL；FL-13/FL-14 保持 OPEN；FL-15/16 已关闭。**L3 未通过 ≠ FL-11 关闭**：用户已批准以 **FL-11 例外**合并（2026-12-04，merge `7bba0e1b`），但 FL-11 仍保持 **OPEN**，不得写成「FL-11 已解决/已关闭」；后续如再遇仍按 §1.1 与「三个结论分离」处理。

## 6. 证据边界与后续

- 本记录证明：代码完成、构建/L0 通过、完整单测全绿、目录 E2E 全绿、预览库只读核对；**L3 主套件非全绿（FL-11）**，因此**不证明 L3 全绿**，也**不证明**生产验收或实体设备验收；**不得写成「件重库存全部可用」**——P3-1/P3-2/P2-6/P5-1 仍未完成（库存聚合重构、双层写服务/分层报表、导入、分层周转等）。
- **已按用户批准以 FL-11 例外合并 master `7bba0e1b`（origin 同步）**；合并后收尾只允许 docs/.dsh，不得再改产品代码或再次合并。
- 后续：P2-6 **048**；分层周转/分层列 P3-2/P5-1；t4 两条非阻断观察（桶撤销行级归属、日期更正桶行断言）可在后续批次补断言/登记。

## 7. 合并后收尾（t6，2026-12-04）

| 项 | 记录 |
|---|---|
| 合并 | **`7bba0e1b`（`merge: P3-3b2c inbound bucket reversal and correction`）**；parents **`29e1346c`（master）+ `34821131`（功能分支 t5 收口 docs）**；`--no-ff`；`origin/master` 已同步 `7bba0e1b`。 |
| 合并前状态 | 功能分支 `codex/p3-3b2c-inbound-bucket-reversal` 工作区干净；L3 代码 `3ffa048c`；完整单测 **901/901**；E2E **主 425/426（FL-11 例外）+ 目录 20/20**；总 exit 1。 |
| 合并后状态 | master `7bba0e1b`；收尾分支 `codex/p3-3b2c-closeout` 仅 docs/.dsh；**未再改产品代码、未再次合并**。 |
| FL-11 例外 | 用户批准以既有 FL-11（`reports-charts.spec.ts:56:3` turnover 环境/测试时序，隔离 repeat5 10/10 未复现）为**合并例外**；**FL-11 保持 OPEN**，不等于修复/关闭；FL-13/FL-14 保持 OPEN，FL-15/16 已关闭。 |
| 迁移 | **无迁移**；下一个迁移号仍为 **048（P2-6）**。未修改 044–047。 |
| 预览库/指纹 | 预览克隆 `maozhi_preview_ee33f6c8441a55c0` 仍 **047 applied**（043–047）；只读核对：`stock` **126 live 行 / 127 行**、**4637 包**、**1393.1562 吨**，`stock_journal` **846 行**，`stock_buckets` **0 行/0 件**，`stock_bucket_switch_runs` **0 行**、`stock.bucket_switch` 操作 **0 行**；合并/收尾未写预览库或样本库。 |
| 后续 | **P3-3b 最后一段已完成**（出库扣桶、桶级盘点/调整、报表/工作台并入、全部层视图、切换工具、入库件重撤销/更正）；P2-6 **048**；分层周转/分层列与 `StockBalance` 写服务归 P3-2/P5-1；FL-11/13/14 保持 OPEN。 |

# P3-3b2a 出库扣桶 验收记录

> 批次：P3-3b2a（P3-3b2 前半段）。功能分支 `codex/p3-3b2a-outbound-bucket`（起点 `master@ba4e510`）。
> **已按用户批准以 `--no-ff` 合并 master：merge `b167f12`（parents `ba4e510` + `19a4ad7`），origin/master 同步 `b167f12`**；代码/L3 最终 **`ac1a242`**（`45ac577` 收口补 O1/O2 + `ac1a242` 测试隔离修正），L3 只在该 SHA 跑一次；t5 收口 docs 为 `19a4ad7`（已随合并进入 master）。合并后收尾在 `codex/p3-3b2a-closeout`（**仅 docs/.dsh，不再合并**）。
> 规格：[P3_3B2A_SPEC.md](../../P3_3B2A_SPEC.md)（§1–§12）；台账：`DECISION_LOG`「P3-3b2a」P3B2A-1…11；计划：`IMPLEMENTATION_PLAN` P3-3b2a/P3-3b2b；上一批：[P3_3B1_ACCEPTANCE.md](P3_3B1_ACCEPTANCE.md)。

## 1. 结论

| 项 | 结论 |
|---|---|
| 交付状态 | **P3-3b2a 完成并已合并 master（merge `b167f12`，origin 同步）**：t1 规格/046 → t2 API → t3 Web → t4 needs_revision → t6 修 F1–F6 → **t7 复审 pass** → t5 收口补 O1/O2 + L3 → 用户批准合并。 |
| 迁移 | **046 `046_bucket_correction` 已注册**；预览克隆 `maozhi_preview_ee33f6c8441a55c0` 已应用（`schema_migrations` 046 applied；046 表 0 行）。 |
| 库存行为 | 预览指纹未变：`stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` **846 行**、`stock_buckets` **0**、switch runs **0**；未向 `maozhi_dev_sample` 写入。 |
| L3（最终 SHA `ac1a242`） | 完整单测 **866/866 pass**（37m52.9s）；完整 E2E **主套件 413/413 + 目录套件 20/20**（49.4m + 5.4m），exit 0、flaky 0；见 §5。 |
| L3 首轮（`45ac577`） | 单测 **866/866**；主套件 **412 passed + 1 failed**（`stock-buckets` 空态受新增桶 E2E 数据污染，测试/共享状态），目录 20/20；已冻结证据并按纪律在新 SHA 重跑，见 §5.2。 |
| 复审 | t7 **verdict=pass**；O1/O2 在 t5 收口修复（OpenAPI 登记、046 旧库证据守卫）。 |
| 合并状态 | **已按用户批准以 `--no-ff` 合并 master：merge `b167f12`（parents `ba4e510` + `19a4ad7`），origin/master 同步；合并后收尾 `codex/p3-3b2a-closeout` 仅 docs/.dsh，不再合并** |
| 下一批 | P3-3b2b（桶级盘点/差异回写、报表/工作台并入实桶、切换工具、`StockBalance`/全部层视图）；P2-6 顺延 **047**。 |

## 2. 范围与交付物

| 交付物 | 内容 |
|---|---|
| `apps/api/migrations/046_bucket_correction.{up,down}.sql` | `document_correction_bucket_lines`（完整桶键 + `pieces_before/after/delta` + `shipment_line_id`）；`outbound_shipment_lines UNIQUE(id,order_line_id)` 复合外键父索引；up preflight、down 数据守卫、注册 `migrate.ts` |
| 出库确认 | `POST /outbound/:id/shipments` 接受 `lines[].buckets`（批次/等级必须与行一致、重复桶/跨桶/数量不符 422）；事务内 `stock_buckets ... FOR UPDATE` 扣桶 + bucket 流水（完整桶键、`pieces_before/after`、聚合列 0、`order_id/source_line_id/effective_date`）；聚合行仍走原 `stock` 路径；混合单分层 |
| 发货记录/差异 | `/outbound/:id/shipments` 行返回 `measureMode`、`effectivePieces` 与桶明细（由同事务流水派生；更正按 046 `shipment_line_id` 归属）；计划/实发/有效/差异口径不变 |
| 按桶可用量 | `GET /outbound/:id/bucket-options`：只读实桶（`is_shadow=0`、`pieces>0`），按行商品/批次/等级过滤，每桶稳定 `id`；不写表不锁库存；确认时加锁复核 |
| 撤销/更正 | 分层撤销证明（桶按完整桶键 NULL 安全、区间/后续动作/当前件数校验），反向写正数回原桶键；更正按原桶键绝对件数，行级证据 `document_correction_lines` + 046 桶级证据；更正桶流水 `order_id=NULL`；净额为零撤销只写关闭证据 |
| Web | 确认抽屉逐桶选件数/差异汇总；发货记录「件重桶」摘要与展开；撤销预览分层/完整桶键（批号/等级/件重）；更正抽屉按原桶键填绝对件数；不足/并发 409 保留输入 |
| 测试/生成物 | `outbound-buckets` API 15 例、046 迁移测试、定向回归；`outbound-bucket-ui` E2E 4 例；OpenAPI `docs/api`；本记录与 `.dsh` |

**不做/不在本批**：桶级盘点/差异回写、报表/工作台并入实桶与分层视图、旧聚合切换工具、`StockBalance` 双层服务、「全部层」合并视图、库存调整桶层写回、PDA/小程序接入、P2-6 导入、历史单据迁移、入库件重单撤销/更正（仍 409 `BUCKET_LAYER_UNSUPPORTED`，需另排批次）。

## 3. 关键边界

1. **一行一层**：`piece_weight` 行只扣桶层、只写 bucket 流水；`package_tonne` 行只走聚合层；桶行 `packages_delta/tonnes_delta` 与 before/after 全 0，不得把件数并入聚合包数。
2. **桶键**：仓库 + 货主 + `product_id` + 可选批次 + 可选等级 + 具体克重（100g 整数）；无批号=无等级；影子桶不计、不扣、不写流水。
3. **回原桶键**：撤销/更正不得换桶/新建桶；更正按原桶键绝对件数（可减可增，受桶可用量限制），046 仅存发生变化的桶（`delta≠0`）。
4. **F1–F6 修复口径**：未变化件重行零差额并过滤，整笔全无变化才 422；046 归属 `(correction_id,outbound_line_id)`；撤销预览返回 `batchId/batchNo/grade`；046 未就绪旧库聚合可用、桶更正 409；候选桶 `id`；零桶撤销 `lines=[]` 不 500。
5. **状态码**：跨桶/换桶/数量不符/参数 422；桶件数不足/缺桶行/并发变化 409（与既有 `INSUFFICIENT_STOCK` 一致），均零写入。
6. **不改聚合扣减**：`stock` 与聚合流水口径未变；出库可用量仍按桶候选 + 确认加锁；报表/工作台仍「仅聚合层」提示（P3-3b2b 并入桶后删除）。
7. **046 只服务桶更正证据**：未应用 046 的旧库不执行桶更正；聚合更正/详情/发货记录保持可用。

## 4. 审查链

| 轮次 | 结论 | 提交 | 要点 |
|---|---|---|---|
| t1 | 完成 | `e56e679` | 短规格 + 046 DDL/注册/守卫 + 迁移测试；P3-3b2 拆 a/b、P2-6 顺延 047 |
| t2 | 完成 | `3b24b63` | 确认按桶扣减/流水、发货桶明细、可用量、撤销/更正回原桶键、046 证据 |
| t3 | 完成 | `7023ad0` | Web 逐桶实发/发货记录/撤销预览/更正抽屉；`outbound-bucket-ui` E2E 4/4 |
| t4 | **needs_revision**（F1–F6） | — | 零差额、多行证据归属、批号、046 旧库、候选 id、零桶撤销 |
| t6 | 完成 | `97f5d68` | F1–F6 修复 + `effectivePieces`；14/14 API、8/8 独立脚本、E2E 4/4 |
| t7 | **verdict=pass** | — | F1–F6 独立复现通过；定向 API 72/72、E2E 13/13；提 O1/O2 非阻断观察 |
| t5 收口 | 本记录 | `45ac577`（O1/O2）+ `ac1a242`（测试隔离）+ docs | O1 OpenAPI 登记、O2 046 旧库证据 409；L3 R1/R2、预览核对、验收/计划/台账/.dsh；**不合并 master** |
| t8 合并后收尾 | 本记录 | `b167f12` + closeout docs | 用户批准后 merge `b167f12`；origin/master 同步；合并后只改 docs/.dsh，记录 L3/046 预览/指纹/FL-14/15/P2-6/P3-3b2b 边界 |

## 5. L3 验证（最终轮，SHA `ac1a242`）

### 5.1 命令与结果

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **866/866 pass，fail 0**（`ac1a242`，2272893.4 ms / 37m52.9s，exit 0） |
| 完整 E2E `npm run test:e2e` | **主套件 413/413 passed（2961.7s / 49.4m）**；**目录套件 20/20 passed（323.3s / 5.4m）**；两套件 exit 0、skipped 0、flaky 0；总退出码 0 |
| L0 `npm run check:preflight` | 通过（typecheck + 文案 + token + hover tooltip） |
| 构建 `npm run build` | 通过 |
| 证据 | `.local/evidence/p3-3b2a-l3-r2/`（unit.log、e2e.log、main.log、catalog.log、summary.json、main-report.json、catalog.json、e2e-api.log） |

### 5.2 L3 首轮（`45ac577`）失败与修复

- R1：完整单测 **866/866**；E2E 主套件 **412 passed + 1 failed**（`stock-buckets.spec.ts:52`「库存页件重桶层」空态断言），目录套件 **20/20**；总退出码 1。
- 根因分类：**测试/共享状态**——新增 `outbound-bucket-ui` E2E 在同一临时库留下 306.0kg 实桶；`stock-buckets` 用例此时只按「具体件重 306」筛选、未带本用例商品/仓库范围，把「本商品无该件重」误判成全局空态。
- 修复：**只改测试隔离**（`tests/e2e/stock-buckets.spec.ts` 查询前显式填本用例商品名与仓库名；不删除/放宽任何断言），提交 `ac1a242`。定向 `outbound-bucket-ui + stock-buckets` **6/6** 通过；随后在新 SHA `ac1a242` 重做完整 L3，结果见 §5.1。R1 失败轮不追记为通过；证据冻结在 `.local/evidence/p3-3b2a-l3-r1/`。
- FL-14（L1 `master-b6a:10` antd 下拉时序）保持 **OPEN**；L3 未复现，但**一次全量未复现不关闭**。R1 的 `stock-buckets` 失败不是 FL-14，已按测试/共享状态单独登记。

## 6. 迁移与预览

| 项 | 结果 |
|---|---|
| 046 迁移测试 | `bucket-correction-migration.test.ts`：up/down/再 up、PK/FK/CHECK 负例、down 数据守卫、库存/流水指纹不变（1/1） |
| 预览库 | `maozhi_preview_ee33f6c8441a55c0`：046 **applied**；`document_correction_bucket_lines` 0 行 |
| 预览指纹 | `stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` **846 行**、`stock_buckets` **0**、switch runs **0**（应用 046 前后完全一致） |
| 预览服务 | 收口时 5174/4311 未监听（本机预览服务未运行）；本记录只认证数据库迁移/指纹，不声称在线预览验收 |
| 样本库 | 未写 `maozhi_dev_sample`；未向预览造桶/流水 |

## 7. 已知边界与延期

| 项 | 状态 |
|---|---|
| 入库件重单撤销/更正 | 仍 **409 `BUCKET_LAYER_UNSUPPORTED`**；需另排批次（不属于 P3-3b2b 盘点/报表/切换/全层范围） |
| 桶级盘点/差异回写、库存调整桶层 | **P3-3b2b**（当前盘点对含实桶 cell 422 拒绝） |
| 报表/工作台并入实桶、删除「仅聚合层」提示 | **P3-3b2b**；当前保持可见提示，不宣称为总库存 |
| 切换工具、`StockBalance`、全部层视图 | **P3-3b2b/P3-2** |
| FL-14 | **OPEN**（L1 `master-b6a:10`；隔离 repeat5 5/5 未复现，按纪律不关闭） |
| FL-15 | **已关闭（2026-12-03，测试修复 `ac1a242` + 新 SHA L3 R2 通过）**：`stock-buckets:52` 空态受新增桶 E2E 数据污染，属测试/共享状态；查询前限定本用例商品/仓库，不删除/放宽断言 |
| 046 未就绪旧库的历史件重更正 | 桶证据路径已 fail closed 409（O2）；聚合路径可用；不声称旧库桶更正可用 |

## 8. 证据索引

- 规格/台账：`docs/P3_3B2A_SPEC.md`；`docs/DECISION_LOG.md` P3B2A-1…9；`docs/P3_3B_SPEC.md` §4/§8。
- API 测试：`apps/api/tests/outbound-buckets.test.ts`（15 例）、`bucket-correction-migration.test.ts`、`openapi-schemas.test.ts`；定向回归 63/63（t6）/72/72（t7）。
- E2E：`tests/e2e/outbound-bucket-ui.spec.ts`（4 例）、`tests/e2e/stock-buckets.spec.ts`（隔离修正）；截图 `.local/evidence/p3-3b2a-bucket-*.png`（1440/1280，不进 Git）。
- L3：`.local/evidence/p3-3b2a-l3-r1/`（失败轮）、`.local/evidence/p3-3b2a-l3-r2/`（最终轮）。
- 预览：`.local/mysql/fixed-preview.json` 指向的本地克隆；046 应用与指纹见 §6。

## 9. 合并后收尾（2026-12-03）

| 项 | 结果 |
|---|---|
| 合并 | 用户批准后以 **`--no-ff`** 合并 master：**merge `b167f12`**（parents `ba4e510` + `19a4ad7`），**origin/master 同步 `b167f12`** |
| 代码/L3 | 代码/L3 最终仍是 **`ac1a242`**；L3 数字不变：单测 **866/866**、E2E **主 413/413 + 目录 20/20**（exit 0/flaky 0） |
| 合并后分支 | `codex/p3-3b2a-closeout`（自 `b167f12`，**仅 docs/.dsh**，不改代码、不再合并） |
| 046/预览 | 046 已应用预览克隆；指纹 `stock` 127/4637/1393.1562、`stock_journal` 846、`stock_buckets` 0、switch runs 0 不变；046 表 0 行；未写 `maozhi_dev_sample` |
| FL | **FL-14 保持 OPEN**（L1 时序，隔离 5/5 未复现不关闭）；**FL-15 已关闭**（测试修复 `ac1a242` + R2 L3） |
| 迁移号/下一批 | **P2-6 顺延 047**；P3-3b2b 边界保留（桶级盘点/差异回写、报表/工作台并入实桶并删除「仅聚合层」提示、切换工具、`StockBalance`/全部层视图、库存调整桶层适配） |
| 未做 | 入库件重单撤销/更正仍 409 延期；本收尾不写代码、不合并 master |

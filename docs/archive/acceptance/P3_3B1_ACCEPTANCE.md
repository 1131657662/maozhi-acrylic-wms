# P3-3b1 入库建桶 + Web 看桶 验收记录

> 批次：P3-3b1。功能分支 `codex/p3-3b1-inbound-bucket`（起点 `master@ede5192`）；**已按用户批准以 `--no-ff` 合并 master：merge `ab364b4`（parents `ede5192` + `1df3ed0`），origin/master 同步 `ab364b4`**；合并后收尾在 `codex/p3-3b1-closeout`（仅 docs/.dsh，不再合并）。代码/测试最终提交 `2f5ed73`，L3 单测在 `19bf16d`（之后仅 E2E helper 改动），收口文档 `1df3ed0`。
> 规格：[P3_3B_SPEC.md](../../P3_3B_SPEC.md)（§4/§8/§9/§10）；台账：`DECISION_LOG`「P3-3b1」P3B1-1/P3B1-2/P3B1-3；计划：`IMPLEMENTATION_PLAN` P3-3b1/P3-3b2；上一批：[P3_3B0_ACCEPTANCE.md](../acceptance/./P3_3B0_ACCEPTANCE.md)。

## 1. 结论

| 项 | 结论 |
|---|---|
| 交付状态 | **P3-3b1 完成并已合并 master（merge `ab364b4`）**；044 已注册并应用、045 已建桶层结构；t1–t3 + t6/t8/t10 修复全部落地；t11 复审 **pass** |
| 迁移状态 | 预览克隆 `maozhi_preview_ee33f6c8441a55c0`：`044_bucket_base`/`045_bucket_switch` 均 **applied** |
| 库存行为 | 聚合库存指纹未变：`stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` **846 行**；预览实桶 **0**、switch run **0**（没有向样本库造桶数据） |
| L3 | 完整单测 **849/849 pass**；完整 E2E **主套件 409/409 + 目录套件 20/20**，两套件 exit 0、flaky 0；见 §5 |
| 合并状态 | **已按用户批准以 `--no-ff` 合并 master：merge `ab364b4`（parents `ede5192` + `1df3ed0`），origin/master 同步；收尾 `codex/p3-3b1-closeout` 仅 docs/.dsh，不再合并** |
| 下一批 | P3-3b2（出库扣桶/撤销更正/桶级盘点/报表并入桶）；P2-6 顺延 **046** |

## 2. 范围与交付物

| 交付物 | 内容 |
|---|---|
| `apps/api/migrations/044…`、`045…`、`db/migrate.ts` | 044 注册/应用、六项 preflight；045 层列/pieces/桶键、两条复合 FK、索引/CHECK、`stock_bucket_switch_runs`、`switch_run_id`、`stock.bucket_switch`、down 守卫与 down→up 重放 |
| 入库建桶 | `inbound/confirm.ts` 按 `measure_mode` 分层；`inventory/bucket-posting.ts` 按仓+货主+商品 UUID+可选批次/等级+具体克重建桶、同克重合并、`FOR UPDATE` 前后件数、只写实桶；桶行聚合 `packages_delta/tonnes_delta/before/after=0`，`pieces_delta/pieces_before/after/piece_weight_grams` 完整 |
| 读路径 | `GET /stock/buckets`（实桶/汇总/筛选/分页/型号）；`/web/lists/stock` 增加 `bucketSubtotal`；as-of、040 关账快照、`/stock/by-source`、旧 `/stock`、备份基线、停用守卫、商品资格/未归属诊断均纳入实桶；movements/peek/最近变动返回层与件数/克重；报表 drilldown 带 `warehouseCodes/productCode` |
| Web 看桶 | 库存页「聚合层 / 件重桶层（实桶）/ 两层合计」分列；`?layer=bucket` 页内切换；桶列表只读展示商品/型号/批号/等级/具体件重/件数/吨；空/错/无桶状态；报表页与工作台显示「仅聚合层」提示 |
| 测试/文档 | `inbound-buckets`、`stock-movements`、`stock-pending-read`、迁移/旧结构回归、E2E stock-buckets/workbench/report-derived 等；`P3_3B_SPEC`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`.dsh` 同步 |

**不做/不在本批**：出库扣桶与按桶实发、撤销/更正/库存调整的桶级写回、桶级盘点、报表余额/周转/库龄并入桶与分层视图、旧聚合切换工具、`StockBalance` 双层服务、「全部层」合并行、PDA/小程序接入、P2-6 导入。

## 3. 关键边界（验收口径）

1. **一行一层**：`piece_weight` 行只写 `stock_buckets` + bucket journal；聚合层 `stock` 不变。桶行聚合 delta/before/after = 0，防止重复计数。
2. **桶键 NULL 归一**：仓库+货主+`product_id`+可选 `batch_id`+可选 `grade`+整数克；`batch_key`/`grade_key` 生成列归一 NULL；无批号=无等级；影子桶（`is_shadow=1`）不写流水、不计任何可发量/合计。
3. **读路径分层**：已适配读路径 = 聚合 + 实桶（A+B）；库存页分列 A / B / 合计。报表页与工作台今日/趋势当前 **仅聚合层**，必须在页面显示可见「仅聚合层」提示（P3B1-1），并入桶延 P3-3b2，不得把其合计当总库存。
4. **安全守卫**：含实桶盘点建单/继续/预览/回写 422 `STOCKTAKE_BUCKET_LAYER_UNSUPPORTED`；含桶入库单撤销/更正 409 `BUCKET_LAYER_UNSUPPORTED`（归 P3-3b2）；出库扣减 SQL 未改。
5. **延期项**：`stockOwnerForCell` 库存调整货主候选、桶级盘点、报表/工作台并入桶、旧聚合切换工具均延 P3-3b2/P3-2，已登记 P3B1-1/P3B1-3，不谎报已适配。

## 4. 审查链

| 轮次 | 结论 | 提交 | 要点 |
|---|---|---|---|
| t1 | 完成 | `4f4be41` | 044 注册/应用、045 结构、行写入 `owner_code/product_id`、seed/fixtures |
| t2 | 完成 | `992d297` | 入库按件重建桶、桶层流水、`GET /stock/buckets`、读路径 A+B |
| t3 | 完成 | `1d8129e` | Web 库存页分层小计、`?layer=bucket` 只读桶列表、E2E |
| t4 复审 | **needs_revision** F1–F5 | — | 报表静默聚合、movements/peek 0/0、最近变动无层、drilldown 丢筛选、F5 未覆盖/未延期 |
| t6 修复 | 完成 | `75af45e` | 报表可见提示、层字段/展示、drilldown 桶筛选、F5 覆盖与延期、旧结构守卫 |
| t7 复审 | **needs_revision** F6–F8 | — | 043 旧库 movements/peek 引用 045 列；工作台无提示；§4.4/§9 与台账冲突 |
| t8 修复 | 完成 | `11a7458` | `movementFieldsFor(layered)` + 043 回归；工作台「仅聚合层」；§4.4/§8/§9 对齐 |
| t9 复审 | **needs_revision** F8 | — | §4.6 总量行仍把报表列入 A+B 当前要求 |
| t10 修复 | 完成 | `50ae535` | §4.6/§4.3 改为「已适配 A+B；报表/工作台仅聚合层并标注，并入桶延 P3-3b2」 |
| t11 复审 | **verdict=pass** | — | docs-only 修正通过，台账/规格一致 |
| t5 收口 | 本记录 | `19bf16d` + `2f5ed73` + docs `1df3ed0` | L3 测试/共享状态修复、验收/计划/台账/.dsh、预览核对；合并前不合并 |
| t12 合并后收尾 | 本记录 | `ab364b4` + closeout docs | 用户批准合并 ab364b4；origin/master 同步；合并后只改 docs/.dsh，记录 L3/预览/FL-13/P2-6/P3-3b2 边界 |

## 5. L3 验证（最终轮）

### 5.1 命令与结果

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **849/849 pass，fail 0**（`19bf16d`，2093.7s） |
| 完整 E2E `npm run test:e2e` | **主套件 409/409 passed（2769.5s / 46.2 min）**；**目录套件 20/20 passed（293.6s / 4.9 min）**；两套件 exit 0、flaky 0（`2f5ed73`） |
| L0 `npm run check:preflight` | 通过（typecheck + 文案 + token + hover tooltip） |
| 构建 `npm run build` | 通过 |
| 证据 | `.local/evidence/p3-3b1-l3-r3/`（main/catalog 日志、summary、report）；失败轮证据 `.local/evidence/p3-3b1-l3-r1/` |

### 5.2 首轮失败与修复（同 SHA 只跑一次，修复后新 SHA）

- **R1（`50ae535`）**：主套件 403 passed + 6 failed，目录 20/20。失败：document-lifecycle 日期选择、inventory-posting/stocktake SQL 对账、stock-adjustment 最近变动包数断言、stock-source 两处小计、stocktake 建单。根因分类：**测试/共享状态**——新 stock-buckets E2E 在 DEMO-WH 造桶触发盘点守卫且被来源合计计入；来源 A+B 与库存页聚合小计直接比较；最近变动 UI 已改为「2 包」但断言仍为「2」；对账 SQL 把 bucket journal 行当聚合缺格。
- **修复 `19bf16d`（test/scripts）**：两个对账 SQL 仅对 `inventory_layer='aggregate'` 对账；stock-adjustment 断言改「2 包」；stock-source 改用 `stock-total-*` 比较 A+B 并用聚合行总数校验分页；stock-buckets 改用独立仓库且 drilldown 用实际 `warehouseCodes`。定向 19/19 通过。
- **R2（`19bf16d`）**：主套件 408 passed + 1 failed，目录 20/20；仅 document-lifecycle 日期面板跨月点击偶发。按测试问题修复 `2f5ed73`：`revealDate` 先切到目标年月，只点 `.ant-picker-cell-in-view`；隔离 `--repeat-each=3` 18/18 通过。
- **R3（`2f5ed73`）**：主 409/409 + 目录 20/20，L3 通过。**未用 retries 刷绿**；R1/R2 失败轮不追记为通过。FL-09/FL-13 历史状态不因本批 L3 通过而关闭。

## 6. 迁移与预览

| 项 | 结果 |
|---|---|
| 044/045 | 预览 `schema_migrations` 均 `applied`；045 down 守卫由单测/迁移测试覆盖 |
| 库存指纹 | `stock` 127 / 4637 / 1393.1562；`stock_journal` 846；`stock_buckets` 0；`stock_bucket_switch_runs` 0 |
| 预览服务 | **合并 `ab364b4` 后仍在原端口 Web 5174 / API 4311，HEAD `ab364b4`、`dirty=false`**；健康检查 200；合并后收尾仅 docs/.dsh，不改代码/构建 |
| 样本库 | 未写 `maozhi_dev_sample`；未向预览造桶/流水 |

## 7. 交接给 P3-3b2

1. 出库确认按桶选具体桶扣减、按层写流水/审计；撤销/更正/库存调整的桶级反向与更正。
2. 桶级盘点/差异回写；`stockOwnerForCell` 分层候选与桶级调整。
3. 报表余额/周转/库龄/明细并入实桶并删除「仅聚合层」提示；工作台今日/趋势并入桶；分层视图/「全部层」合并行（与 P3-2 协调）。
4. 旧聚合切换工具（保留/可重建/实盘/影子、live cell/水位/成对流水/接管）。
5. 保持 044 桶键/`is_shadow` 语义、桶行聚合 delta=0、影子不计；不得回改本批已验收的层契约。

## 8. 证据索引

- 规格/台账：`docs/P3_3B_SPEC.md` §4.4/§4.6/§8/§9；`docs/DECISION_LOG.md` P3B1-1…5。
- 验收：本文件；上一批 `docs/archive/acceptance/P3_3B0_ACCEPTANCE.md`。
- 测试：`apps/api/tests/inbound-buckets.test.ts`、`stock-movements.test.ts`、`stock-pending-read.test.ts`、`inventory-reconciliation.test.ts`、`stocktake-post.test.ts`、`catalog-migration.test.ts`、`master-migration.test.ts`；`tests/e2e/stock-buckets.spec.ts`、`report-derived.spec.ts`、`workbench.spec.ts`、`stock-source.spec.ts`、`stock-adjustment.spec.ts`、`document-lifecycle.spec.ts`。
- 日志：`.local/p33b1-l3-test.log`、`.local/p33b1-l3-r2-test.log`、`.local/p33b1-l3-r3-e2e.log`；证据目录见 §5.1。

# P3-3b2b-1 桶级盘点与桶级调整 验收记录

> 批次：P3-3b2b-1（P3-3b2b 前半段）。功能分支 `codex/p3-3b2b1-bucket-stocktake`（起点 `master@6c16f8e`）。
> **代码/L3 最终 `36e6c28`（t10 修 T9-F1/F2；t11 复审 pass）**。**已按用户批准以 `--no-ff` 合并 master：merge `1f9e578`（parents `6c16f8e` + `af93034`），origin/master 同步 `1f9e578`**；合并后收尾在 `codex/p3-3b2b1-closeout`（**仅 docs/.dsh，不再合并**）。
> 规格：[P3_3B2B1_SPEC.md](../../P3_3B2B1_SPEC.md)；台账：`DECISION_LOG`「P3-3b2b-1」P3B2B1-1…13；计划：`IMPLEMENTATION_PLAN` P3-3b2b-1；上一批：[P3_3B2A_ACCEPTANCE.md](P3_3B2A_ACCEPTANCE.md)。

## 1. 结论

| 项 | 结论 |
|---|---|
| 交付状态 | **P3-3b2b-1 完成并已合并 master（merge `1f9e578`，origin 同步）**：t1 规格/047 → t2 桶层盘点/调整 API → t3 Web → t4 needs_revision → t6 修 F1–F3 → t7 needs_revision（query7/flaky）→ t8 修 query7 → t9 needs_revision（query7 仓库/批号 flaky）→ t10 修 F1/F2 → **t11 复审 pass** → t5 收口 → 用户批准合并。 |
| 迁移 | **047 `047_bucket_stocktake` 已注册**（`migrate.ts` + up preflight + down 守卫）；047 迁移测试 1/1，全部迁移测试 81/81（t1）。 |
| 预览库 | 预览克隆 `maozhi_preview_ee33f6c8441a55c0` 已应用 **047**（t5，`schema_migrations` applied；`stocktake_bucket_snapshots`/`stocktake_bucket_readings` 存在；历史 3 张盘点单 `inventory_layer='aggregate'`）。 |
| 库存行为 | 047 应用前后指纹不变：`stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` **846 行**、`stock_buckets` **0**、桶件数 **0**；未向 `maozhi_dev_sample` 写入。 |
| L3（最终 SHA `36e6c28`） | 完整单测 **873/873 pass**（2251977.7 ms / 37m31.9s，fail 0）；完整 E2E **主套件 416/416 + 目录套件 20/20**（2844427 ms / 47m24.4s + 296500 ms / 4m56.5s），两套件 exit 0、skipped 0、flaky 0；总 exit 0。**同 SHA 同条件只跑一次常规 L3**。 |
| 构建/L0 | `npm run build` exit 0；`npm run check:preflight` exit 0。 |
| 复审 | t11 **verdict=pass**：T9-F1 断言/FL-16、T9-F2 query7 仓库作用域均有效；独立复跑 3-spec×3 10/10、stocktake-post+桶盘点+047 迁移 11/11。 |
| 合并状态 | **已按用户批准以 `--no-ff` 合并 master：merge `1f9e578`（parents `6c16f8e` + `af93034`），origin/master 同步 `1f9e578`；合并后收尾 `codex/p3-3b2b1-closeout` 仅 docs/.dsh，不再合并** |
| 下一批 | **P3-3b2b-2** 报表/工作台并入实桶并删除「仅聚合层」提示；**P3-3b2b-3** 切换工具、`StockBalance`/全部层视图；**P3-3b2c** 入库件重撤销/更正（仍 409 延期）；P2-6 顺延 **048**。 |

## 2. 范围与交付物

| 交付物 | 内容 |
|---|---|
| `047_bucket_stocktake.{up,down}.sql` | `stocktakes.inventory_layer`（aggregate/bucket，默认 aggregate 回填）；`stocktake_bucket_snapshots`（完整桶键、NULL 归一键、不可变触发器）；`stocktake_bucket_readings`（`pieces NULL=未盘`、行 revision、复合 FK）；up 半迁移 preflight、down 数据/表头守卫 |
| 桶层盘点 API | `POST /stocktakes` 增 `inventoryLayer`（默认 aggregate，旧幂等指纹不变）；桶层按完整桶键快照、同仓锁仓；无实桶/盲盘 422；聚合层盘点不再因存在实桶整体拒绝，按层独立 |
| 逐桶计数 | `PUT /stocktakes/{id}/bucket-lines`：完整桶键 + 件数 + 行 revision；缺桶/跨层 422、版本 409；聚合层仍用 `PUT /stocktakes/{id}/lines/{product}` |
| 明细/预览/回写/作废 | 列表/详情/明细返回 `inventoryLayer` 与桶行 `bucket{owner,batch,grade,pieceWeightGrams}`；预览按层校验未录/漂移/快照外正桶，token 绑定读数/清单/水位；回写只改 `stock_buckets.pieces` + bucket 流水（完整桶键、聚合列/前后值全 0），失败整笔回滚；作废零写入释放窗口 |
| 桶级调整 | `POST /stock/bucket-adjustments`（admin）：只调已有实桶件数/原因，`ownerCode` 仅定位，`expectedPieces` 乐观校验；不跨货主、不新建桶键、不写聚合 |
| Web | 盘点新建「盘点层」（桶层固定明盘）；列表层标签/筛选；详情按桶键展示商品/型号/批号/等级/具体件重/系统件数/实盘/差异/折吨；逐桶件数录入；预览/回写/作废；桶层导出/发现行/盲盘隐藏或 422；库存页桶层行「调整件数」抽屉（`STALE_BUCKET` 保留输入并刷新） |
| 测试/生成物 | `stocktake-buckets` API 6 例、047 迁移测试、`outbound-bucket-ui` 断言/FL-16、`stocktake-buckets` E2E 3 例；验收 SQL `scripts/sql/verify-stocktake.sql` 分层 + 桶层不变量；OpenAPI `docs/api`；本记录与 `.dsh` |

**不做/不在本批**：报表/工作台并入实桶与分层视图、旧聚合切换工具（保留/可重建/实盘/影子/接管）、`StockBalance`/「全部层」合并视图、桶层盲盘/发现行/导出、「只看差异/只看未盘」过滤（聚合页同样未实现，P3B2B1-9 延期）、入库件重单撤销/更正、PDA/小程序接入、P2-6 导入、历史单据迁移。

## 3. 关键边界

1. **一单只盘一层**：`inventory_layer='aggregate'` 只盘聚合层、`'bucket'` 只按完整桶键盘件数；聚合/桶层互不覆盖，混合仓要盘全必须两层各建一张单并分别回写，**不得把未盘层当 0**。
2. **只动桶层**：桶层回写/调整只更新 `stock_buckets.pieces` 并写 `inventory_layer='bucket'` 流水；`packages_delta/tonnes_delta` 与聚合 before/after 全 0；不写 `stock`、不写 `stock.bucket_switch`、不转聚合。
3. **桶键**：仓库 + 货主 + 商品 UUID + 可选批次 + 可选等级 + 具体克重（100g 整数）；无批号=无等级；影子桶不计、不盘、不调。
4. **货主口径**：`ownerCode` 是桶键必需定位项，不是可修改字段；本批不支持改货主/跨货主转移（货权转移另排批次）。
5. **回写/调整完整性**：桶层差异逐键 `SUM(pieces_delta)` 与 `pieces` 前后值一致；失败整笔回滚；重复回写只生效一次；调整 `after>=0`，`expectedPieces` 过期 409。
6. **锁仓**：沿用 `stocktake_windows` 同仓唯一窗口；盘点期间该仓入库/出库确认、库存调整、撤销/更正 409；其他仓正常。
7. **显式延期**：桶层盲盘 422、发现行 422、导出 422；桶层只盘快照内已有实桶；报表/工作台仍「仅聚合层」。
8. **验收 SQL 分层**：聚合 query3 限 `inventory_layer='aggregate'`；桶层差异/前后值/流水约束/当前余额/分层不变量；query7 只校验**已完成桶层盘点且同仓**的桶键（跨 spec 顺序风险见 §7）。

## 4. 审查链

| 轮次 | 结论 | 提交 | 要点 |
|---|---|---|---|
| t1 | 完成 | `44b1d24` | 短规格 + 047 DDL/注册/守卫 + 迁移测试 |
| t2 | 完成 | `49a85ed` | 桶层建单/计数/预览/回写/作废、桶调整 API、层校验、422/409 零写入 |
| t3 | 完成 | `c7a5374` | Web 桶层盘点/调整、列表层标签/筛选、导出禁用、E2E |
| t4 | **needs_revision** | — | F1 旧验收 SQL query3 未分层；F2 过滤规格未实现；F3 PATCH 表述 |
| t6 | 完成 | `cd7104e` | F1 分层 query3 + 桶层不变量；F2 过滤延期；F3 文档修正 |
| t7 | **needs_revision** | — | 新 query7 全局桶余额被 outbound-bucket-ui 直接改件数触发；F1 批号 flaky 须登记 |
| t8 | 完成 | `899199f` | query7 限定已完成桶层盘点桶键；跨 spec 风险登记；STOCKTAKE_SPEC 过滤延期 |
| t9 | **needs_revision** | — | query7 缺仓库匹配；批号 flaky 未登记 FL |
| t10 | 完成 | `36e6c28` | query7 补同仓；outbound-bucket-ui 断言语义化；FL-16 登记 |
| t11 | **verdict=pass** | — | 独立复跑 3-spec×3 10/10、stocktake-post+桶盘点+047 迁移 11/11；无产品代码改动 |
| t5 | 本记录 | 收口 docs（`af93034`） | L3、预览 047、验收/计划/台账/.dsh；**当时不合并 master** |
| t12 合并后收尾 | 本记录 | merge `1f9e578` + closeout docs | 用户批准后 `--no-ff` 合并 `1f9e578`（`6c16f8e` + `af93034`），origin 同步；合并后只改 docs/.dsh，记录 L3/047 预览/指纹/FL/P2-6/后续边界 |

## 5. L3 验证（最终 SHA `36e6c28`）

### 5.1 命令与结果

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **873/873 pass，fail 0**（2251977.7 ms / 37m31.9s，exit 0） |
| 完整 E2E `npm run test:e2e` | **主套件 416/416 passed**（2844427 ms / 47m24.4s）；**目录套件 20/20 passed**（296500 ms / 4m56.5s）；两套件 exit 0、skipped 0、flaky 0；总 exit 0 |
| L0 `npm run check:preflight` | exit 0 |
| 构建 `npm run build` | exit 0 |
| 证据 | `.local/evidence/p3-3b2b1/l3-test.log`、`l3-test.exit`、`l3-e2e.log`、`l3-e2e.exit`、`e2e-summary.json`、`e2e-main.log`、`e2e-catalog.log`；完整套件报告 `.local/e2e-artifacts/suites/{main,catalog}.log`、`summary.json`（本地，不进 Git） |

### 5.2 L3 口径

- **一次常规 L3**：同 SHA `36e6c28`、同命令/参数（`retries=0`、workers=1、独立临时库）只运行一次；主套件与目录套件分别记录、分别判定。
- **flaky 0**：本 L3 无失败、无重试、无 flaky。FL-16 已在 t10 以测试断言修复并 repeat5 5/5；本 L3 未复发。
- **未合并**：L3 通过不构成合并授权；合并/推送需用户明确批准。

## 6. 047 预览应用与指纹

| 项 | 结果 |
|---|---|
| 迁移前 | `046_bucket_correction applied`；`stock` 127 行 / 4637 包 / 1393.1562 吨；`stock_journal` 846；`stock_buckets` 0；`stocktake_bucket_*` 表 0 |
| 迁移 | `migrateUp` 应用 `047_bucket_stocktake applied`；`stocktakes.inventory_layer` 存在；桶快照/读数两表存在；历史盘点 3 张全部 `aggregate` |
| 迁移后 | 指纹与迁移前完全相同（127/4637/1393.1562、journal 846、bucket 0/pieces 0） |
| 未写样本库 | 未连接/未写 `maozhi_dev_sample`；预览为本地克隆；非生产验收 |

证据：`.local/evidence/p3-3b2b1/preview-047.log`；脚本 `.local/preview-047-migrate-admin.ts`（本地，不进 Git）。

## 7. 测试资产与 flaky

1. **F1 旧验收 SQL 缺口（t6）**：`verify-stocktake.sql` 聚合 query3 未分层，桶层差异流水无聚合快照/发现行，被误计 mismatch；t6 加 `inventory_layer='aggregate'` 并补桶层不变量。复现：单跑 `stocktake.spec` 3/3；与 `stocktake-buckets` 同序 5 passed/1 failed；修复后同序 6/6。
2. **T7-F1 query7 作用域（t8/t10）**：query7 原为全局桶余额；`outbound-bucket-ui` 直接改桶件数（无流水）导致跨 spec 失败；t8 限定到已完成桶层盘点桶键，t10 补同仓匹配。跨仓探针：base=0 → 他仓裸改=0 → 还原=0 → 本仓裸改=1。
3. **FL-16 批号 flaky（t10）**：`outbound-bucket-ui` 随机批号 `C-${hex8}` 可含 `306`（约 1/680），原 `not.toContainText('306')` 误报；改为件重行文本 `306 kg`/`305.5 kg`，不删断言/不放宽覆盖。单用例 repeat5 5/5；3-spec 同序 10/10×3；已登记并关闭 FL-16。
4. **跨 spec 风险**：测试可直接改 `stock_buckets.pieces` 而不写流水；verify SQL 不得把全局桶余额当跨 spec 断言；新增直接改桶的 spec 必须重跑 outbound-bucket-ui + stocktake-buckets + stocktake.spec 组合。
5. **未关闭 flaky**：FL-13（corrections 日期面板）、FL-14（master-b6a 下拉时序）保持原状态；本 L3 未复现不等于关闭，另由台账跟踪。

## 8. 交接与下一步

- 本批**已合并 master `1f9e578`，origin/master 同步**；合并后收尾 `codex/p3-3b2b1-closeout` 仅 docs/.dsh，不再合并。
- 下一段 **P3-3b2b-2**：报表/工作台并入实桶并删除「仅聚合层」提示；**P3-3b2b-3**：旧聚合切换工具、`StockBalance`/全部层视图；`P3_3B_SPEC` §5.3 切换实盘仍未实现。
- **P3-3b2c**：入库件重单撤销/更正仍 409 `BUCKET_LAYER_UNSUPPORTED`，另排批次；「只看差异/只看未盘」过滤延期（P3B2B1-9）。
- P2-6 顺延 **048**（044 P3-3b0、045 P3-3b1、046 P3-3b2a、047 P3-3b2b-1）。

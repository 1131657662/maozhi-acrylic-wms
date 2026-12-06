# P3-0e 验收记录：异常包台账 / 粗位置与包装特征 / 循环盘点（049）

> 分支 `codex/p3-0e-exceptions-cycle-count`，起点 `master@972eb0a5`（P2-6 合并后收尾）。**本批不合并 master**；合并需用户明确批准。验收口径以 `docs/P3_0E_SPEC.md`、`DECISION_LOG` P3E-1…15 为准。

## 1. 交付范围与提交链

| 阶段 | 提交 | 内容 |
|---|---|---|
| t1 规格 + 049 判断 | `b6418333` | `P3_0E_SPEC.md`、DECISION_LOG P3E-1…13、计划/台账/README/域规则同步 |
| t2 API + 049 | `88feeacf` | 049（7 表 + 粗位置列/索引）、异常包/粗位置/循环盘点 API、聚合+件重桶双层、守卫/审计/幂等/契约/OpenAPI/单测 |
| t3 Web | `1e6cac54` | `/exceptions`、`/cycle-counts`、库存页两列/抽屉、侧栏 15→17、E2E/截图、audit projection 修复 |
| t4 独立评审 | — | verdict=needs_revision（F1–F7） |
| t6 修复 F1–F7 | `b188de7f` | 旧库读 409、影子 backstop、审计字段/target_id、预览阻断、预检删规格、单号/错误码、异常包合计 |
| t5 小修 t7 观察 | `1b677763` | 异常包合计文案「不含已作废」、审计 updatedAt 中文格式、bucket target_id 保留完整摘要、P3E 行序 |
| t5 迁移链对齐 | `2c1efe13` | 049 成为最新迁移后，10 个旧迁移 down 链/列快照测试补 049 一步（最终代码/L3 SHA） |
| t5 E2E 选择器修复 | `f49464a3` | L3 首轮主套件 1 条测试选择器失败（单号 strict mode 命中页头+对象链接），限定 `pro-page-header`/`.first()`；隔离 2/2 后重做 L3 |
| t5 收口 | 本文档所在 docs 提交 | `P3_0E_ACCEPTANCE.md`、计划/台账/PRODUCT_MASTER/README/`.dsh` |

**范围**：异常包台账（只记包数/原因/日期/货主/仓/商品/批次/等级/备注；不扫码/不绑包/不拦出库/不写库存流水；admin 作废留痕）；粗位置/包装特征（`stock`/`stock_buckets` 选填信息字段，不进库存键、不建库位档案、入库单不加字段）；循环盘点（周/月/季 + 区域/指定商品/随机比例，**聚合层或件重桶层一张单只盘一层**，只暂停抽中库存格/桶键、不锁全仓、不写 `stocktake_windows`，差异只写差异行，桶层聚合零变化，与全仓盘点同仓互斥）；两个 Web 入口。

**明确不做**：循环盘点盲盘/发现行/导出/只看差异/工作台待办/建单前只读预检；异常包导出/附件/关联单据/重量/条码绑定；入库行粗位置；库存页按区域筛选；库位档案/移库/容量；多租户/RBAC；P3-1/P3-2/P5-1；历史单据迁移。

## 2. 迁移 049 与回退

- 049 = 7 张新表（`exception_packages`、`cycle_counts`（`inventory_layer`）、`cycle_count_snapshots`/`cycle_count_readings`、`cycle_count_bucket_snapshots`/`cycle_count_bucket_readings`、`cycle_count_cells`（层 + 完整桶键））+ `stock`/`stock_buckets` 的 `rough_area`/`packaging_trait`/`rough_location_updated_at` 与区域索引；**不新增 operation_type**（回写复用 `stocktake.post`），不改 044–048/`stocktake_*`/`stocktake_windows`。
- `migrate.ts` 注册 + `guardedTables`（7 表）+ `guardP3_0EDown`；`schema-support.p3_0eReady`。旧库（未应用 049）异常包/粗位置/循环盘点读写接口 409 `SCHEMA_NOT_MIGRATED`，聚合/桶写入守卫 no-op，日常路径不 500。
- 迁移演练（`apps/api/tests/p3-0e-migration.test.ts`）：048 库 up→结构/触发器/CHECK 负例→down 守卫（新表非空/粗位置有值拒绝）→清理后 down/再 up，库存/流水/桶指纹不变；两张快照表 UPDATE/DELETE 被触发器拒绝。
- **049 未应用预览库/开发样本库**；预览与样本库库存指纹保持上一批状态不变（本批未连库写入）。

## 3. 功能验收（自动化证据）

| 项 | 证据 | 结果 |
|---|---|---|
| 异常包纯台账 | `exception-packages.test.ts`：登记/作废前后 stock/journal/bucket/operations 指纹不变；5 类校验；作废留痕/重复作废 409；operator 登记 200、作废 403、admin 200；作废后合计只计有效行 | 通过 |
| 粗位置/包装特征 | `stock-rough-location.test.ts`：聚合+实桶各自维护/清空/部分 PATCH；数量/流水/操作不变；长度/控制字符/不存在 404/422；审计 before/after 与 bucket target_id；旧库 409 | 通过 |
| 循环盘点（聚合层） | `cycle-count.test.ts`：区域抽盘、不写 `stocktake_windows`、同仓第二张/全仓盘点互斥、被锁商品入库 409 而同仓其他商品 200、差异只写差异行、零账面盘盈、作废、漂移 409、F1 旧库 409、F2 影子 backstop、F4 商品失效/关账阻断 | 通过 |
| 循环盘点（件重桶层） | `cycle-count-buckets.test.ts`：完整桶键快照/cell、抽中桶调整 409 而同商品另一桶键 200、层错配 422、逐桶录入/回写只改 `stock_buckets.pieces`+桶流水（聚合列 0）、`stock` 不变、区域桶抽盘、漂移 409 | 通过 |
| 049 迁移 | `p3-0e-migration.test.ts`（见 §2） | 通过 |
| Web/E2E | `tests/e2e/{exception-packages,cycle-count}.spec.ts`、`stock-rough-location` 相关 spec、`sidebar-ia.spec.ts`；t3 记录 11/11 + 回归 10/10；t6/t7 复核受影响 4–5/5；截图 8 张在 `.local/evidence/p3-0e-*` | 通过 |
| 契约/OpenAPI/审计 | 契约新增/导出、审计 9 类动作、`webStockRowSchema`/`stockBucketRowSchema` 可选粗位置字段；`npm run openapi` 无 drift | 通过 |

## 4. L3（最终代码 SHA `f49464a3`）

> 同 SHA 同条件只跑一次常规 L3；完整 `npm run test` 与完整 `npm run test:e2e`（主套件 + 目录套件分别执行、分别记录）。

| 门 | 命令 | 结果 |
|---|---|---|
| 完整单测 | `npm run test` | **921/921 pass**（44m54s，exit 0，flaky 0） |
| 主套件 E2E | `npm run test:e2e`（主） | **435/436**（51m20.5s，唯一失败 FL-09 `list-ux-a-resize:50` outbound 长任务 52 ms，既有环境 flaky、L-6 例外；`retries=0`） |
| 目录套件 E2E | `npm run test:e2e`（目录） | **20/20 pass**（5m14.6s，exit 0，flaky 0） |
| 静态预检 | `npm run check:preflight` | exit 0（文案新增 0、token 新增 0、裸 title 0） |
| 构建 | `npm run build` | exit 0（严格类型检查 + Web 构建） |

**L3 首轮（代码 `2c1efe13`，证据 `.local/evidence/p3-0e-l3/`）**：完整单测 **921/921**（41m47s，exit 0）；E2E 主套件 **435/436**（唯一失败 `cycle-count.spec.ts:77`：详情页单号在页头与审计对象链接同时出现，`getByText` strict mode 命中 2 个元素；隔离首轮即复现同断言，属**测试选择器**问题，非产品缺陷）、目录套件 **20/20**（5.4m）。该轮因测试选择器失败**不宣称 L3 通过**；按纪律冻结证据、修复落新 SHA `f49464a3`（选择器限定 `pro-page-header`/`.first()`，隔离 2/2 通过），随后在新 SHA 重做常规 L3（r2）。

**L3 复跑（代码 `f49464a3`，证据 `.local/evidence/p3-0e-l3-r2/`）**：完整单测 **921/921**（44m54s）；主套件 **435/436**（51m20.5s，3080.5s），唯一失败为 **FL-09**（`list-ux-a-resize.spec.ts:50` outbound 拖拽长任务 **52 ms** > 50 ms；既有环境 flaky，用户 2026-11-30 已接受为例外 L-6；本批未改该 spec/拖拽路径）；目录套件 **20/20**（5m14.6s，314.6s）。FL-09 隔离 `list-ux-a-resize.spec.ts --repeat-each=5` **9/10**（1 次 outbound 53 ms 复现，进一步归因为环境性能阈值），不关闭。**按纪律：L3 主套件非全绿，不宣称 L3 全绿、不重跑同 SHA 全量；L-6 例外只覆盖 FL-09；L3 未通过 ≠ FL-09 关闭 ≠ 可合并。**

证据：`.local/evidence/p3-0e-l3/`、`.local/evidence/p3-0e-l3-r2/`（均不进 Git）。**L3 通过 ≠ flaky 已关闭 ≠ 可合并**；合并需用户明确批准。

> L3 前首轮全量单测暴露 036/037/038/039/042/044/045/046/047/048 十组迁移 down 链失败：这些测试按「048 为最新迁移」写死回退次数，049 成为最新后少一步。已在 `2c1efe13` 为各链补 049 回退并修正 039 的 stock 列快照（不再含 049 新增粗位置列）；定向迁移 27/27 通过后，`2c1efe13` 完整单测 921/921。该失败归因为**测试随迁移号未对齐**（产品/测试分类中的「测试」），非产品缺陷；修复后同 SHA 只跑一次常规 L3。

## 5. t4 findings 与 t7 复审

- t4（独立评审）verdict=needs_revision，F1–F7 见 DECISION_LOG P3E-15。
- t6 `b188de7f` 修 F1–F7：旧库四读接口 409；聚合回写影子 backstop；粗位置/建单审计字段与 target_id；预览商品失效/关账阻断；删 §10.3 预检并登记；单号 10 位/错误码；异常包合计只含有效。t6 定向 API 9/9、受影响 E2E 4/4。
- t7 复审 **pass**（无阻断项）；非阻断观察 4 条已在 t5 处理：①P3E-15 行序；②异常包合计文案补「不含已作废」；③审计 updatedAt 中文格式；④bucket target_id 超长时优先保留完整摘要、压缩基串（现网编码下不触发）。

## 6. 边界与遗留

- 合并前状态：分支未合并 master、049 未应用预览/开发样本库（合并后状态见 §7）；不代表实体设备或生产验收。
- 既有 flaky：**FL-09/FL-11/FL-13/FL-14 保持 OPEN**（与本批无新增关系；本轮 L3 命中 FL-09，按 L-6 例外与台账记录，未用重试/重跑刷绿，未关闭）。
- 延期（规格 §2.2）：建单前只读预检、循环盘点盲盘/发现行/导出/只看差异/工作台待办、异常包导出/附件/关联单据/重量/条码绑定、入库行粗位置、库存页按区域筛选、库位档案/移库/容量。

## 7. 合并与预览（2026-12-04）

- **合并**：按用户批准的 **FL-09 例外** 以 `--no-ff` 合并 master，merge **`26503937`**（parents `972eb0a5` + `5f92beeb`；分支 `codex/p3-0e-exceptions-cycle-count`）。代码/测试 SHA 仍为 L3 的 **`f49464a3`**（合并提交本身不含产品代码改动；`5f92beeb` 为 t5 验收/台账/.dsh 文档）。
- **L3 证据**（`f49464a3`）：完整单测 **921/921**；主套件 **435/436**（唯一失败 FL-09 `list-ux-a-resize:50` outbound 长任务 52 ms；既有环境 flaky、L-6 例外；隔离 repeat5 9/10）；目录套件 **20/20**。**L3 主套件非全绿，未宣称 L3 全绿；FL-09 例外 ≠ 关闭。**
- **049 已应用预览**：预览库 `maozhi_preview_ee33f6c8441a55c0`，`schema_migrations.049_p3_0e_exception_cycle_count` state=`applied`（checksum `71b222d875a350e9eaff023cffc8e082266e48c53afeefdf7e59ca5476dd7fcf`）；`exception_packages`/`cycle_counts`/`cycle_count_cells`/`cycle_count_bucket_snapshots` 等 7 表存在。
- **预览指纹不变**：`stock` **127 行 / 4637 包 / 1393.1562 吨**；`stock_journal` **846 行**；`stock_buckets` **0**、`stock_bucket_switch_runs` **0**；`exception_packages` **0**、`cycle_counts` **0**。未写 `maozhi_dev_sample`，未做生产连接或实体设备验收。
- **FL 状态**：FL-09 **保持 OPEN**（例外不关闭；本轮命中主套件 1 次，隔离 9/10）；FL-11/FL-13/FL-14 保持 OPEN；FL-15/16 已关闭。**L3 通过 ≠ FL 关闭 ≠ 可合并；本次合并是用户批准的 FL-09 例外。**
- **下一批**：P3-1 / P3-2（P2-6 已完成；049 之后下一可用迁移号按批次表另定）。本批收尾只在 `codex/p3-0e-closeout` 改 docs/.dsh，不写产品代码。
- **收尾验证**：worktree 内 `npm run check:preflight` exit 0；build 因临时 worktree 无 `node_modules`/生成的 `.umi`，按**同一代码 SHA** 在主工作区执行 `npm run build` exit 0（本收尾仅 docs/.dsh，不写产品代码）。

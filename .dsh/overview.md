# 项目总览：maozhi-acrylic-wms

> 代码事实摘要。最后核对：2026-12-05（**P3-2 已完成并合并 master `1704078a`（parents `037a3ddd` + `ce1460c1`；代码/L3 `32bc152a`）；051 已应用预览、`stock` 视图删除；`StockBalance` 完整读模型、`stock_legacy` 只读归档；单测 936/936、E2E 主 436/436 + 目录 20/20；aggregate 126 行/4637 包/1393.1562 吨、legacy 1、journal 846、bucket 0；P3 完成、下一批 P5-0**。历史：**P3-1 已按用户批准的 FL-11 例外合并 master `1041addc`**；代码/L3 `df3f7fbb`；单测 926/926、E2E 主 435/436（FL-11 OPEN）+ 目录 20/20；050 已应用预览、`stock`=VIEW 127 行 = `stock_aggregate` 126 + `stock_legacy` 1/P001。更早：P3-3b2c 入库件重单撤销/更正已完成并已按用户批准以 FL-11 例外合并 master（merge `7bba0e1b`，parents `29e1346c` + `34821131`，origin 同步；代码/L3 `3ffa048c`；L3 单测 901/901、E2E 主 425/426（FL-11 例外）+ 目录 20/20；FL-11 保持 OPEN）；P3-3b2b-3 合并后收尾，merge `b0bd793`；P3-3b2b-2 合并后收尾，merge `510a358`；P3-3b1 合并 `ab364b4`），**P4-1 出库作业清单 + 三端共用 API（043）已按用户批准以 `--no-ff` 合并 master：merge `ee6480f`（parents `c08029a` + `d8336b1`）；代码 HEAD `d8336b1`；origin/master 同步 `ee6480f`；合并后收尾 `codex/p4-1-closeout`（仅 docs/.dsh）**。分支 `codex/p4-1-work-list`：`63dc7ad`（043/契约/API/测试）→ `9d414db`（impact-map）→ `21207d8`（docs）→ `28e925c`（t2 Web 作业清单区块/E2E）→ `a5fa76f`（t4 修 t3 F1–F3）→ 收口 docs `0cd9964`/`274a460`/`d8336b1`；t3 独立验证与评审 **pass**；**L3 `274a460`：单测 842/842、E2E 主 406/407（唯一失败 FL-09 环境例外、保持 OPEN）、目录 20/20**，见 `docs/P4_1_ACCEPTANCE.md`；**预览 `maozhi_preview_ee33f6c8441a55c0` 043 已应用，库存指纹 127 行/4637 包/1393.1562 吨未变**；P2-6 顺延至 044 之后下一可用号（044 归 P3-3b0；P3-3b1 预计先占 045），顺序 P4-2 → P3-3b，**FL-13 保持 OPEN**。历史：**P3-3a 单据行批次/等级/计量模式/具体件重（042）已按用户授权以 `--no-ff` 合并 master：merge `3ace2b1`（parents `2346e2d` + `2187fd0`）；P4-1 Web 作业清单规格 docs merge `679b014`（parents `3ace2b1` + `fb2a809`），origin/master 同步 `679b014`；合并后收尾 `codex/p3-3a-closeout`（仅 docs/.dsh）。** 分支 `codex/p3-3a-line-batch-grade`：t1 `d51842d` 042/契约/API → t2 `985104b` Web → t5 `42addb8` E2E/映射/等级候选/截图 → t4 `591b553` 等级依附批次修正 → t9 `8c8a049` 修 T7-1/2/3；t7/t10 复审 pass；**L3 `c9ce9fb`：单测 838/838、E2E 主 402/402、目录 20/20，exit 0/flaky 0**，见 `docs/P3_3A_ACCEPTANCE.md`；042 按 B 收口：服务端批次归属校验 + 验收 SQL 四类异常 0，A 的 `product_id`/复合 FK 归 P3-3b 前置；**预览 `maozhi_preview_ee33f6c8441a55c0` 042 已应用，库存指纹 127 行/4637 包/1393.1562 吨未变**；P2-6 顺延 043；顺序 P4-1 → P4-2 → P3-3b；**FL-13 保持 OPEN**。**产品状态：首版业务需求定稿，专项规格分批收口。**历史：**基础多用户 041：已按用户授权以 `--no-ff` 合并 master：merge `e8061a8`（parents `88451d9` + `d7c6b3b`），代码 HEAD `d7c6b3b`，origin/master 同步 `e8061a8`；合并后收尾在 `codex/multi-user-closeout`（仅 docs/.dsh）；t1 `066bc31` 角色/账号管理 API/登录角色 → t2 `79da52f` 路由级角色守卫 → t3 `d9c9a2a` Web 账号页签与入口隐藏 → t4 评审 pass → t5 收口；L3 R14 主 399/目录 20，FL-13 保持 OPEN；验收 `docs/MULTI_USER_ACCEPTANCE.md`**。历史：**P3-0d 月度硬关账/重述已按授权合并 master**：merge `4bf50e0`（parents `c1d5a6e` + `c8cf3f8`），代码 HEAD `c8cf3f8`（产品代码 `5873c2a`），origin/master 同步 `4bf50e0`；040 会计期间与关账快照、关账/重开 API、写入与建单守卫、Web 维护页「会计期间」页签；t4 评审 pass；合并后收尾在 `codex/p3-0d-closeout`（仅 docs/.dsh）。历史：**P3-0c 撤销/更正业务日期已按授权合并 master**：merge `b1e95db`（parents `359519a` + `3b657db`）、代码 HEAD `3b657db`、origin/master 同步 `b1e95db`；撤销/更正可选业务日期、缺省该单全部流水最晚日、F1 统一、日期更正同步更正流水、Web 抽屉与 as-of 刷新；合并后收尾在 `codex/p3-0c-closeout`（仅 docs/.dsh）。历史：**P3-0a/b 库存真实性已按授权合并 master**：merge `8eee934`（parents `d76cc12` + `614b2b2`）、代码 HEAD `614b2b2`、origin/master 同步 `8eee934`；039 `stock_journal.effective_date` + 截止库存查询/导出 + Web 截止日抽屉；合并后收尾在 `codex/p3-0-closeout`（仅 docs/.dsh）。历史：**多货主 P2-4 自定义字段值批已合并**：merge `891cf36`（parents `04a3f72` + `793e936`）、代码 HEAD `76ea66a`、收尾 `793e936`、origin/master 同步；**P2-5 自定义字段索引与搜索已合并**：merge `d9a031f`（parents `bf8d016` + `7add1f0`）、代码 HEAD `6e2d679`、收尾 `7add1f0`、origin/master 同步 `d9a031f`（分支 `codex/multi-owner-p2-5`）；合并后收尾在 `codex/p2-5-closeout`（仅 docs/.dsh）；**测试预检 L0/L1/L2/L3 已合并**：merge `effd89b`（parents `2ad1eb2` + `a0974ca`）、代码 HEAD `a0974ca`、origin/master 同步；P2-3 收尾 `2ad1eb2`；**P2-3 自定义字段批已合并**：merge `e9b1152`，代码 HEAD `d651b5f`、收尾 `1df00e2`、origin/master 同步；**Web 加载态批已合并**：merge `89cb29e`，代码 HEAD `5c6fff4`、收口 `3d35c62`；**E2E P0 收尾已合并**：merge `62faf3a`、P0 止血 merge `5c9c638`、代码 HEAD `e939734`、收尾 `1f35f89` + `fc61345`；多货主 P1-1、P1-2、P1-3、P2-1、P2-2 已合并；P2-3 代码 HEAD `d651b5f`、收尾 `1df00e2`、merge `e9b1152`）。测试预检合并后收尾在 `codex/test-preflight-closeout`（仅 docs/.dsh）；P2-4 合并后收尾在 `codex/p2-4-closeout`（仅 docs/.dsh）。
> **P2-6 商品/批次 Excel 导入（2026-12-04，已合并 master `c905df6e`）**：按用户批准的 FL-13 例外以 `--no-ff` 合并（parents `1345725d` + `24e72236`，origin/master 同步 `c905df6e`）；代码/L3 `da0d3c77`；L3 单测 **912/912**、E2E **主 430/431（FL-13 保持 OPEN）+ 目录 20/20**；048 已应用预览、库存指纹 127 行/4637 包/1393.1562 吨不变；合并后收尾 `codex/p2-6-closeout` 仅 docs/.dsh；P2 收尾完成，下一批 P3-0e/P3-1/P3-2。

> **P3-1 聚合库存表改名与 `product_id` 键（2026-12-05，已按 FL-11 例外合并 master `1041addc`，parents `16c9654d` + `bc14a9be`；origin/master 同步）**：050 把 `stock` 改名 `stock_aggregate`、`product_id` 回填进主键并保留 `product_code` 别名；软删 0/0 无法解析历史行移入 `stock_legacy`（不建占位商品），`stock` 兼容视图 = `stock_aggregate UNION ALL stock_legacy`（TEMPTABLE）。F2 先行、写路径改基表、备份/恢复兼容。L3 代码 `df3f7fbb`：单测 **926/926**、E2E 主 **435/436**（唯一失败为既有 FL-11 `reports-charts:56`，隔离 repeat5 10/10 未复现、保持 OPEN）+ 目录 **20/20**；**L3 未全绿**，按 FL-11 例外合并（例外 ≠ 关闭）。**050 已应用预览** `maozhi_preview_ee33f6c8441a55c0`：`stock`=VIEW，**127 行 = aggregate 126 + legacy 1（P001）**，4637 包/1393.1562 吨、journal 846、bucket 0 不变；dev_sample/dev 仍 049。验收 `docs/P3_1_ACCEPTANCE.md`；合并后收尾 `codex/p3-1-closeout` 仅 docs/.dsh；**下一批 P3-2**。

> **P3-0e 异常包/粗位置/循环盘点（2026-12-04，分支 `codex/p3-0e-exceptions-cycle-count`，起点 `master@972eb0a5`；**已按 FL-09 例外合并 master `26503937`**）**：049（7 表 + `stock`/`stock_buckets` 粗位置列/索引）已注册并**应用预览**（指纹 127/4637/1393.1562 不变），未写开发样本库。异常包=纯台账（`exception_packages`，不写库存/流水、不拦出库、admin 作废留痕，列表合计只计未作废）；粗位置/包装特征=库存行（聚合+实桶）信息字段（独立 PATCH，不建库位档案、不进库存键）；循环盘点=`cycle_counts` + 聚合/桶层两套快照读数 + `cycle_count_cells`（层+完整桶键），一张单只盘一层、不锁全仓、不写 `stocktake_windows`、与全仓盘点同仓互斥，差异只写差异行（桶层只改 `stock_buckets.pieces`+桶流水，聚合零变化）。提交链：t1 `b6418333`（规格+049 判断）→ t2 `88feeacf`（API）→ t3 `1e6cac54`（Web/E2E）→ t4 needs_revision → t6 `b188de7f`（F1–F7）→ t5 `1b677763`/`2c1efe13`（t7 观察+迁移 down 链对齐）。t7 复审 **pass**；L3 代码 `f49464a3` 单测 **921/921**、主 E2E **435/436**（唯一失败 FL-09 outbound 长任务 52ms，既有环境 flaky、L-6 例外；隔离 repeat5 9/10）、目录 **20/20**，按纪律未宣称 L3 全绿；验收 `docs/P3_0E_ACCEPTANCE.md`；**已按 FL-09 例外合并 master `26503937`（parents `972eb0a5`+`5f92beeb`），049 已应用预览、指纹不变；下一批 P3-1/P3-2**。

> **P3-3b1 件重桶入库（已合并 master，2026-12-03）**：功能分支 `codex/p3-3b1-inbound-bucket`（起点 `master@ede5192`）。t1 注册/应用 044 并新增 045（层列/桶键/FK/索引/CHECK、switch runs、`switch_run_id`、`stock.bucket_switch`、down 守卫），行写入补 `owner_code/product_id`。**t2 入库确认已按件重行写 `stock_buckets`**：同仓+货主+商品 UUID+可选批次+可选等级+具体克重归组、同克重合并、只写实桶；桶层流水聚合 delta=0，一行只算一层。新增 `GET /stock/buckets`、`/web/lists/stock` 的 `bucketSubtotal`、流水 API 层字段；截止库存/040 关账快照/来源库存与旧 `/stock` 合计/备份基线/停用守卫均含实桶，含桶盘点与撤销/更正显式拒绝。**t3 Web 看桶已完成**：库存页按「聚合层 / 件重桶层（实桶）/ 两层合计」分层小计，页内 Segmented 切 `?layer=bucket` 只读展示实桶（商品/型号/批号/等级/具体件重/件数/吨），不新增路由/侧栏，不提供出库扣桶；空/错误/无桶状态与 1440/1280 已 E2E 覆盖。**t6 修复 t4 F1–F5**：报表四页显示可见「仅含聚合层」提示（P3-3b2 并入桶后删除）；`/stock/movements`、`/stock/peek` 与最近变动返回层/件数/克重并在 UI 标「件重桶」；报表 drilldown 的 `warehouseCodes/productCode` 传入桶查询与小计；商品资格/未归属诊断/桶查询纳入实桶，库存调整货主候选与桶级盘点延期 P3-3b2（P3B1-3）。t8 修复旧 043 库 movements/peek 的 045 层列守卫（043 回归测试）、工作台今日/14 日趋势可见「仅聚合层」提示，并把 P3_3B_SPEC §4.4/§8/§9 与 P3B1-1/3 延期口径对齐。**t5 收口（2026-12-03）**：代码/测试最终 `2f5ed73`；已按用户批准以 `--no-ff` 合并 master（merge `ab364b4`，parents `ede5192` + `1df3ed0`，origin/master 同步），合并后收尾 `codex/p3-3b1-closeout` 仅 docs/.dsh；t11 复审 pass；完整单测 **849/849**、完整 E2E **主 409/409 + 目录 20/20**（exit 0/flaky 0）；验收 `docs/P3_3B1_ACCEPTANCE.md`；L3 首轮失败为测试/共享状态，修复提交 `19bf16d`/`2f5ed73`，证据 `.local/evidence/p3-3b1-l3-r1/`、`-r3/`；**FL-13 保持 OPEN**，P2-6 顺延 **046**。**出库扣桶、桶级盘点、报表并入桶/分层、切换工具与「全部层」合并视图仍待 P3-3b2/P3-2，不得写成「件重库存可用」**。历史：**P3-3b0 规格 + 044 DDL 已合并 master `f3523b1`（t8 复审 pass，验收 `docs/P3_3B0_ACCEPTANCE.md`）**。

> **P3-3b2a 出库扣桶（已完成并合并 master，2026-12-03）**：分支 `codex/p3-3b2a-outbound-bucket`（起点 `master@ba4e510`），代码/L3 最终 `ac1a242`；已按用户批准以 `--no-ff` 合并 master **merge `b167f12`**（parents `ba4e510` + `19a4ad7`），origin/master 同步；合并后收尾 `codex/p3-3b2a-closeout` 仅 docs/.dsh。046 `document_correction_bucket_lines` 已注册并应用预览；出库确认按件重行选具体桶、事务扣 `stock_buckets` + bucket 流水（聚合列 0），发货记录按 `operation_id/source_line_id`（更正按 `(correction_id,outbound_line_id)`）派生桶明细；`GET /outbound/:id/bucket-options` 只读实桶候选（每桶稳定 id）；出库撤销/更正回原桶键，行级证据 `document_correction_lines` + 046 桶级证据；t4 F1–F6 已修（零差额、多行归属、batchNo、046 旧库 409、候选 id、零桶撤销），t7 pass，t5 补 O1/O2 + L3。**L3 单测 866/866、E2E 主 413/413 + 目录 20/20（exit 0/flaky 0）**；预览指纹 127/4637/1393.1562、journal 846、bucket 0 不变；**已合并 master `b167f12`，origin 同步；FL-14 保持 OPEN、FL-15 已关闭；P2-6 顺延 047**；入库桶撤销/更正、报表并入、切换、全部层视图仍待后续。

> **P3-3b2b1 桶级盘点与桶级调整（已完成并已按用户批准合并 master `1f9e578`，parents `6c16f8e` + `af93034`，origin 同步；代码/L3 `36e6c28`；t11 复审 pass；L3 单测 873/873、E2E 主 416/416 + 目录 20/20；047 已应用预览、指纹不变）**：047 盘点头 `inventory_layer` + 桶层快照/读数；API 支持桶层建单（完整桶键、无桶/盲盘 422）、`PUT /stocktakes/:id/bucket-lines` 逐桶录件数、差异预览/回写/作废只改 `stock_buckets` 与桶层流水（聚合零变化）、`POST /stock/bucket-adjustments`（管理员）只调已有实桶件数；Web 盘点页可按桶键录入/差异/回写/作废、列表层标签与筛选、导出禁用，库存页桶层行可「调整件数」（`STALE_BUCKET` 保留输入并刷新）。**「只看差异/只看未盘」过滤未实现（聚合盘点页/API 同样未实现），登记延期**。**不做（后续 b2b-2/b2b-3/b2c）**：报表/工作台并入桶（b2b-2）、全层视图/切换/`StockBalance`（b2b-3）、桶层盲盘/发现行/导出、入库件重撤销/更正（b2c）。验收 SQL `scripts/sql/verify-stocktake.sql` 已按层作用域并补桶层不变量；桶当前余额 query7 只校验已完成桶层盘点涉及的桶键且要求同仓（另一仓同桶键不误报；测试可直接改桶件数，跨 spec 顺序风险，详见 `.dsh/features/inventory.md`）。详细边界见 `.dsh/features/inventory.md`。
> **P3-3b2b-2 报表并入实桶 + 全部层合并视图 + 只读 StockBalance（已完成并已按用户批准合并 master `510a358`，parents `ad9702a` + `76dfb6d`，origin 同步；2026-12-04）**：分支 `codex/p3-3b2b2-reports-layers`（起点 `master@ad9702a`）。报表/工作台/看板按层链重放后合计（聚合 + 实桶、影子不计；锚点写回合并行、库龄逐链隔离）；库存页默认 `layer=all` 全部层合并视图（含桶-only 仓品），保留聚合层/件重桶层视图，删除「仅聚合层」提示；库存 `layer=all` 导出列名标「合计」；只读 `StockBalance` 统一层换算（`layerDelta`/`journalLayerSums`/`cellBalanceSource`/`pendingByLayer`），`cellBalances`/独立 `available` 延期 P3-2。无迁移（P2-6 仍 **048**）；L3 代码 `ab12de1`（运行 HEAD `fd80c5a`）完整单测 **883/883**、E2E **主 419/419 + 目录 20/20**（exit 0/flaky 0）；验收 `docs/P3_3B2B2_ACCEPTANCE.md`；**已合并 master `510a358`，origin 同步；合并后收尾 `codex/p3-3b2b2-closeout` 仅 docs/.dsh**；下一段 b2b-3 切换工具、b2c 入库件重撤销。

> **P3-3b2b-3 聚合库存切桶（已完成并已按用户批准合并 master `b0bd793`，parents `4719a19e` + `b7216d5`，origin 同步；2026-12-04）**：分支 `codex/p3-3b2b3-bucket-switch`（起点 `master@4719a19e`），代码/L3 `ea2822c1`；合并后收尾 `codex/p3-3b2b3-closeout` 仅 docs/.dsh；规格 `docs/P3_3B2B3_SPEC.md`、验收 `docs/P3_3B2B3_ACCEPTANCE.md`。维护页「库存切换」页签（admin，不新增路由/侧栏）：live 聚合 cell（del=0）按可重建（仅纯聚合 cell）或逐桶实盘候选建影子 run（`is_shadow=1`，不写流水、不改聚合），提升写同一 `stock.bucket_switch` 成对流水、聚合 cell 置 0、影子转正/并入并把影子行保留 0 件，abort/`superseded` 接管链零删除；影子期聚合层写入 409 守卫（件重桶写入/日期更正不拦）；审计含 cell/expected/水位/影子键件数。无迁移（P2-6 仍 **048**）；L3 单测 **892/892**、E2E **主 423/423 + 目录 20/20**（exit 0/flaky 0）。


> **P5-0 实账一致性（2026-12-05，分支 `codex/p5-0-ledger-consistency`，起点 `master@23b9b61a`；最终代码 `8e5903c5`，L3 测试修复 `72dd0233`；**已按 FL-13 例外合并 master `c76e15f0` 并 push，052 已应用预览**）**：052 增 `outbound_shipment_lines.line_disposition/not_shipped_reason`（历史行=shipped；down 有未装证据拒绝）与 `stocktake_discovery_lines.owner_code`（商品货主回填、过账归实际货主）；确认四态（shipped/not_shipped/weight_pending/unrecorded），空白不补零、未装行 0/0 保留本趟记录、整车确认只接受 shipped/not_shipped、0 变化不写流水；扫码/作业项按 `lineId` 归行，错商品/错行/未进计划/跨货主/重复包分别 422；工作台 `quickStatus=pending`/`history=live`/`stale=true` 与列表同口径；A6 同合计逐桶更正只写 046 证据。**L3 `72dd0233`：完整单测 950/950；E2E 主 441/442（唯一失败 FL-13 既有 OPEN，目录 20/20），主/目录分别记录，L3 未全绿、不宣称通过**；L0 build/preflight 0。**例外 ≠ FL-13 关闭（仍 OPEN）**；A5.5/A5.7 归 P5-1；PDA/小程序冻结；P5-0-D1 OPEN；预览指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0；未写生产/样本库。验收 `docs/P5_0_ACCEPTANCE.md`；下一批 **P5-1**。

## 1. 一句话定位

**茂智云仓 · 腈纶仓储管理系统**（简称「茂智腈纶仓」，英文 **Maozhi Acrylic Fiber WMS**）是四端全新实现的腈纶仓储管理系统，用本地 MySQL 8 合成样本跑通「入库 → 扫码 → Web 人工确认出库 → 库存/流水/报表」闭环，并配套盘点、主数据、条码目录、操作日志、备份恢复与只读查询端。它**不是生产版**，也不承接旧系统历史单据。

名称与「腈纶」用词约束见 `AGENTS.md:3`（中文不得误写为亚克力）。

## 2. 仓库里有什么

| 目录 | 角色 | 技术栈 |
|---|---|---|
| `apps/api` | 唯一后端，所有写入与查询 | Express 5、TypeScript、Zod 4、mysql2 原生参数化 SQL、pino、ExcelJS |
| `apps/web` | Web 工作台（业务操作主入口） | Umi Max 4.7.3、React 19.3.1、antd 6.7.0、ProComponents 3.1.15-9、TanStack Query 5、ECharts 6 |
| `apps/miniapp` | 微信小程序，当前只读查询；目标端侧作业见 `docs/DEVICE_ENDPOINT_SPEC.md` | 原生小程序 + Vant Weapp 1.11.7，当前 3 个页面（登录、出库列表、详情） |
| `apps/pda` | Android PDA，当前扫码记录/离线补传；目标端侧作业见 `docs/DEVICE_ENDPOINT_SPEC.md` | Kotlin、Room 2.7.1、WorkManager、OkHttp；`compileSdk 36`、`minSdk 28`、包名 `cn.maozhi.wms.pda`（debug 后缀 `.debug`） |
| `packages/contracts` | 请求/响应契约、文案、常量、状态映射 | Zod schema + TS 常量，前后端与 PDA/小程序共享 |
| `scripts` | 初始化、迁移/备份、性能与迁移验证、E2E 测试服务、L0/L1 测试预检脚本 | tsx 脚本 + Node |
| `tests/e2e` | Playwright 浏览器验收 | 两套配置：主套件与目录套件 |
| `docs` | 规格、决策台账、验收记录 | Markdown；`docs/api` 为生成的 OpenAPI 与接口清单 |

工作区只登记三个：`apps/api`、`apps/web`、`packages/contracts`（`package.json:6-10`）；`apps/miniapp` 与 `apps/pda` 有独立依赖体系，不是 npm workspace。

## 3. 边界：这个仓库做什么、不做什么

### 3.1 做

- 入库：每行二选一计量——按包/吨（包数 + 本行总吨数）或按件重（逐件录人工单件重量，件数与总重自动统计，100 克精度），不扫码；登记后需 Web 明确「确认」才入账。P3-3a 起明细行可带可选批次、等级（依附批次：无批号=无等级）与计量模式（不参与库存聚合），Web 登记/模板/详情已支持（已合并 master：merge `3ace2b1`；docs merge `679b014`）。
- 出库：Web 建计划 → PDA 扫码记录 / Web 清点（只计数，不扣库存）→ Web 按**人工实发**确认 → 同一事务扣库存、写流水与审计；支持分批、短关、完成。P3-3a 起计划行可带可选批次、等级（依附批次：无批号=无等级）与计量模式（不参与扣减）；部分发货后的计划编辑不接受这些字段。**P4-1（已合并 master `ee6480f`）**：出库详情新增「本次作业清单」，三端共用 043 作业会话/作业项/作业事件与 7 条 API；作业项可按条码或具体件重+件数登记、任意撤回、换包、整单保存（版本冲突 409、失败整回滚）、重开核对并保留撤回/替换痕迹；重传原扫码 UUID 不复活；清单写入零库存/流水，发货后只读。PDA/小程序页面与接入属 P4-2。
- 库存：库存格、流水、来源反查、手工调整、库龄；库存只能由 Web 确认链路或盘点回写改变。**P3-0a/b（已合并 master：merge `8eee934`）**：039 给 `stock_journal` 加业务日期 `effective_date`（含 `effective_date_source` 推算标记）并回填，所有库存写入路径同步归属日、日期更正只移动派生归属日（不改数量）；新增只读 `GET /stock/as-of` 与 XLSX/CSV 导出（截止日含 23:59:59.999、负数标记、待确认入/出库清单）和库存页「截止日查询」抽屉；默认库存/报表口径不变。**P3-0c（已合并 master：merge `b1e95db`，代码 HEAD `3b657db`）**：撤销（单笔/批量）与数量更正可带可选记账业务日，缺省=该单全部库存流水（确认 + 数量更正）的最晚业务日（绝不用今天），显式日期须为合法日历日且不晚于上海今天；只改本次反向/差额流水的 `effective_date`，审计记 before/after 日期与来源；F1 统一（出库确认=最新日期更正 > 发货批次日 > 单据日），日期更正同步移动该单数量更正流水；无 schema 变更、039 未改。**P3-0d（已按授权合并 master：merge `4bf50e0`，代码 HEAD `c8cf3f8`（产品代码 `5873c2a`），origin/master 同步）**：040 建会计期间（YYYY-MM/open-closed/version）与会计期间关账快照（头+按仓/货主/商品包吨行）；关账前按有效业务日拦截该月 pending 入/出库，成功后冻结「期间末日截止库存」快照并写审计；重开需原因+二次确认、保留历史版本，再关账 version+1 作为重述证据；所有新增/移动 `effective_date` 的入口与入库/出库建单在关账月 409 `PERIOD_CLOSED` 且零写入（期间行锁 + 全局写锁）；Web 在系统维护页新增「会计期间」页签（不新增侧栏/路由）。
- 盘点：固定快照、锁仓、明盘/盲盘、差异预览与回写、作废。
- 主数据：商品/分类/仓库/客户/货主/车辆/往来联系人，系统编码、停用引用守卫、单据快照；货主自 032 起由原供应商档案改名，默认货主唯一且界面不展示编码。**P2-1（已合并 master：merge `03c09e6`）**：商品身份改为内部 UUID（`master_products.id`，`code` 降为内部别名），SKU 唯一 = 货主 + 品名 + 规格，外部编码为货主内可空可改别名，商品页签支持筛选/抽屉/导入/停用，内部 UUID 编码不在界面与导出展示。**P2-2（已合并 master：merge `ed698d5`，代码 HEAD `917271e`、收口 `bd5d4c3`）**：035 建 `product_batches`（货主+商品+批号唯一、生产日期/产地/状态/备注、复合外键保证货主=商品货主），商品页签内新增「商品/批次」子视图（`view=batches&productId`）、批次建档/编辑/停用；等级只作建议占位，单据行批次/等级/件重仍属 P3-3。**P2-3（已合并 master：merge `e9b1152`，代码 HEAD `d651b5f`、收尾 `1df00e2`）**：036 建 `custom_field_defs`（7 类对象、字段键同对象唯一、数字单位/小数位、下拉选项、必填/可搜索/可导出/排序/启停），字段定义 API `/master/custom-fields`、字段清单 CSV 导出（含公式注入防护）与基础资料第 7 页签「字段配置」；审计 target_kind/投影与 before≠after 去重已修；字段值/动态表单/索引回填归 P2-4/P2-5。**P2-4（已合并 master：merge `891cf36`，代码 HEAD `76ea66a`、收尾 `793e936`）**：037 为 7 类对象表加 `custom_fields JSON NULL`，入库/出库/商品/批次/货主的建改都先按字段定义校验（必填、数字小数位、日期、下拉、布尔、未知/停用 key 422），Web 端在入库/出库主表与明细行、商品/批次/货主抽屉渲染动态字段，详情页按 `sort_order` 展示、停用字段历史值只读；Web 入库列表不返回字段值（列表不展示，P2-5 才做导出列），详情与 API 列表仍返回；索引/搜索/导出值归 P2-5；验收见 `docs/P2_4_ACCEPTANCE.md`。**P2-5（已合并 master：merge `d9a031f`，代码 HEAD `6e2d679`、收尾 `7add1f0`）**：038 建 `custom_field_index`（只存 active+searchable 字段值：`value_text`/`value_number`/`value_date`/`value_bool` 四选一）与 `custom_field_index_jobs`（一字段一行回填任务，进度/状态/中文失败原因/重试）；启用可搜索自动排队回填，7 类对象写入同事务同步索引；入/出库、商品、批次、货主列表按 `cf.<fieldKey>=值` 筛选（未知/停用/未回填 422，与既有筛选同 WHERE）；导出请求用 `custom:<fieldKey>` 追加可导出字段列（中文标签、数字「值+单位」、不含内部 key/UUID）；验收见 `docs/P2_5_ACCEPTANCE.md`。
- 条码目录：整版快照上传、版本化、候选放弃、PDA 离线同步与交接。
- 报表与工作台：出入库明细、月度汇总、周转率、库龄、数据看板、统一导出。
- 运维：操作日志（含失败尝试与脱敏原始数据）、单据编号、业务日期与日期更正、消息中心、备份/恢复演练/健康检查。**基础多用户（041，已按授权合并 master：merge `e8061a8`）**：管理员/仓管员双角色，系统维护页新增「账号」页签（不新增侧栏/路由，整页仅管理员），仓管员不渲染撤销/更正/基础资料写/关账/账号等入口（API 仍以 403 兜底）。
- 端能力：Web 全功能；PDA 当前扫码与离线补传；小程序当前只读查询。**目标口径（2026-12-01 生效，代码未实现）**见 `docs/DEVICE_ENDPOINT_SPEC.md`：PDA 与小程序功能对等，都能查库存、看入/出库单、扫码或选件重桶、回传 Web；PDA 为 M71 小屏/实体扫码/可离线，小程序为手机/相机/在线/大屏；两端不确认/不扣库存，没有扫码纸单。

### 3.2 不做（明确范围外）

来自 `docs/README.md` §4.1 与 `AGENTS.md`：

| 不做 | 原因 |
|---|---|
| 往来对账、应收应付 | 只做仓储账 |
| 库存预警（上下限） | 无业务场景；字段虽存在于主数据，未作为功能实现 |
| 多仓调拨、借出、客户退货 RMA | 单仓作业，后置 |
| 复杂 RBAC、多租户、组织权限、多级审批 | 041 起只有 admin/operator 双角色与账号管理（`docs/MULTI_USER_SPEC.md`） |
| 暗色模式、无限滚动、行内编辑单据、AI 自动填单 | 无价值或与确认链路冲突 |
| 序列号、件级追溯、标签打印、库存金额/成本 | 批次/等级已纳入首版（P3-3a）；序列号、件级追溯、标签打印与成本仍未做 |
| 历史单据迁移、未完成单据承接 | 上线切换策略明确禁止 |
| 打印（入库单/出库单/套打） | `docs/PRINT_SPEC.md` 已定义，代码未实现（计划 B9） |

## 4. 必须守住的不变量（红线）

1. **扫码不参与库存**：库存只认 Web 人工填写的实发；PDA/小程序「结束扫码」或「提交选择」不等于出库。
2. **入库不扫码**：入库只录包数和总吨数，不用统一件重推算总重量。
3. **端侧功能对等**：PDA 与小程序都能扫码/选件重桶；没有扫码纸单；PDA 必须离线可用，小程序在线；两端都不确认/不扣库存（目标口径，见 `docs/DEVICE_ENDPOINT_SPEC.md`）。
3. **扫码记录不可变**：每条记录 UUID 与正文不可变；重试保留原 UUID/正文；离线与冲突记录不静默丢弃。
4. **基础多用户**：保留身份验证、操作日志、数据校验、备份恢复；041 起区分 admin/operator 双角色（管理员可建/停用/重置仓管员账号；仓管员可建单/扫码/清点/确认/盘点，不能撤销/更正/改主数据/关账/账号管理），不建多租户/复杂 RBAC/多级审批；货主仍是业务维度，不是隔离主体。
5. **只连本地合成库**：不配置生产连接、不执行生产写入、不修改 warehouse 系统。
6. **`frozen` 仅兼容历史**，不得新增写入（`AGENTS.md:44`）。
7. **不迁移历史单据、不承接未完成单据**（`AGENTS.md:42`）。

这 7 条在功能文件中会各自落到具体代码位置。

## 5. 运行形态与端口

| 形态 | 地址 / 命令 | 依据 |
|---|---|---|
| API（开发） | `http://127.0.0.1:4311`，`GET /api/v1/health` | `apps/api/src/server.ts:74` |
| Web（开发） | `http://127.0.0.1:5174`，`npm run dev` | `apps/web/package.json` 的 `dev`；README |
| Web 生产构建预览 | `max preview --port 4173` | `apps/web/package.json` |
| PDA 默认端点 | `http://127.0.0.1:4310`（允许 `10.0.2.2:4310`、`localhost:4310`） | `apps/pda/.../SessionStore.kt:21`、`ApiClient.kt:23` |
| 小程序 API | `http://127.0.0.1:4310/api/v1` | `apps/miniapp/config.js` |
| E2E 主套件 | API 4313 + Web 5176 | `AGENTS.md:71`、`playwright.config.ts` |
| E2E 目录套件 | API 4312 + Web 5175（每例独立库） | `AGENTS.md:71` |
| 数据库 | `127.0.0.1:3307`，库名必须匹配 `maozhi_(dev\|dev_sample\|test_*\|restore_*)` | `apps/api/src/db/config.ts:4-8` |

注意：PDA/小程序代码里写的是 4310，而 API 服务监听 4311；设备联调通过 `adb reverse` 把设备端口映射到测试 API（`scripts/pda/README.md:16`）。本库只记录该事实，不推断现场部署方式。

## 6. 数据与样本

- 本地 MySQL 8，单库单实例；连接信息从被 Git 忽略的 `.local/mysql/dev.json` 读取（`apps/api/src/db/config.ts:9-13`）。
- 生产被显式禁止：`NODE_ENV=production` 时直接抛错（`db/config.ts:10`）。
- 样本由 `sku.txt` 的 9018 条包级条码与 ERP `wms` 只读副本生成（README:39）；`npm run setup:sample` 只允许空库。
- 种子/夹具：`apps/api/src/db/seed*.ts`、`scripts/setup-sample.ts`、`scripts/setup-demo.ts`。
- 启动即校验库身份：`app_meta.identity = 'maozhi-local-mysql8-v1'`，且必须是 MySQL 8（`server.ts:24-33`）。

## 7. 成熟度声明（不要混为一谈）

仓库文档反复强调：**代码完成 ≠ 构建通过 ≠ 模拟器验证 ≠ 实体设备验收 ≠ 生产验收**（`AGENTS.md:12`）。

- 已具备：可运行的本地闭环、自动化测试与 Playwright 套件、API 契约生成、迁移体系。
- 测试预检：L0 `check:preflight`（typecheck + 文案/token/裸 title，不启浏览器）与 L1 `test:e2e:impact`（impact-map 选受影响 spec、无映射 fail closed）已于 2026-11-30 随 merge `effd89b` 合并 master（代码 HEAD `a0974ca`，origin/master 同步）；impact-map 119 spec/103 前缀，变更集含删除与未跟踪文件，`scripts/` 不再整体 skip；L2/L3 口径见 `AGENTS.md`「验证与证据」与 `docs/DECISION_LOG.md`，完整 L3（完整 test + 完整 E2E 各一次）未在该批执行。**2026-12-01 起 L3 另有「测试治理与 L3 失败诊断」纪律（同 SHA 同条件一次常规 L3、失败冻结证据并保留上下文缩小复现、根因分类、修复后新 SHA 再做 L3、禁止同 SHA 反复全量碰绿、主/目录套件独立记录与判定、FL 关闭标准、测试代码修改须单独说明、三个结论分离、合并需用户明确批准）**，口径在 `AGENTS.md`「L3 失败诊断与重跑纪律」与 `docs/DECISION_LOG.md` 同名条，台账 `docs/E2E_FLAKE_LEDGER.md` §1.1。
- P3-0a/b（**已合并 master：merge `8eee934`，代码 HEAD `614b2b2`，origin/master 同步；合并后收尾在 `codex/p3-0-closeout`**）：039 派生归属日、截止库存 API/导出、Web 截止日抽屉；t4 评审 **verdict=pass**；L3 完整 `npm run test` **791/791**、完整 E2E（R10）**主 391 + 目录 20 全绿、exit 0、无 retry**（前两次各 390+1 failed 见台账 FL-10/FL-11；**FL-11 仍 OPEN，L3 通过 ≠ FL-11 解决**），证据见 `docs/P3_0_ACCEPTANCE.md` §4。未写样本库；预览库 039 迁移留合并后处理。
- P3-0c（**已合并 master：merge `b1e95db`，代码 HEAD `3b657db`，origin/master 同步；合并后收尾在 `codex/p3-0c-closeout`**）：撤销/更正业务日期（缺省该单全部流水最晚日、可选非未来日、审计 before/after+来源）、F1 统一、日期更正同步更正流水、Web 三抽屉与 as-of 刷新；t3 评审 **verdict=pass**（F-A/B/C 已在 `a7f08ff` 修复）；L3 完整 test **800/800 pass（29m34s）**、完整 E2E **主 393 + 目录 20 全绿、exit 0、无 retry/flaky**（FL-11 未复现仍 OPEN）；无 schema 变更、039 未改；已知边界：039 down/up 对撤销/更正仍按操作日回填（派生列）。
- P3-0d（**已按授权合并 master：merge `4bf50e0`（parents `c1d5a6e` + `c8cf3f8`），代码 HEAD `c8cf3f8`（产品代码 `5873c2a`），origin/master 同步；合并后收尾 `codex/p3-0d-closeout`**）：040 会计期间/关账快照、关账（有效业务日 pending 422 数量/单号）、重开（原因+二次确认、保留版本）、9 类写入入口与建单/改日期守卫 409 `PERIOD_CLOSED`（期间行锁+全局写锁，并发安全）、Web 维护页「会计期间」页签；L3（`5873c2a`）完整 test **816/816**、完整 E2E **主 397（44.9m）+ 目录 20（4.5m）**、flaky 0、exit 0；验收 `docs/P3_0D_ACCEPTANCE.md`；findings AF-P3-0D-2/3/4 仍计划内（文案/Web 批）；预览克隆已应用 040、开发样本库仍停 031（见验收 §4）。
- 未具备：打印、真实模板联调、切换演练、实体 PDA/微信真机验证、生产部署。
- 已知未达标项：周转率冷启动性能（README / `docs/README.md` §4），以及 `docs/FULLSTACK_AUDIT.md` 中记录的 P1/P2 问题（部分未修复）。

## 8. 与 docs/ 的关系

`.dsh` 是**代码导航**；`docs/` 是**权威规格与证据**。

- 业务规则：`docs/DOMAIN_RULES.md`。
- 决策是否生效：`docs/DECISION_LOG.md`。
- 批次范围与状态：`docs/IMPLEMENTATION_PLAN.md`、`docs/ACCEPTANCE.md`。
- 接口清单：`docs/api/ENDPOINTS.md`、`docs/api/openapi.json`（由 `npm run openapi` 生成）。

本仓库没有 `.codex/` 目录；所谓「Codex 痕迹」实际是 `AGENTS.md`、大量 `codex/*` 分支、`docs/FULLSTACK_AUDIT.md`/`PARITY_MATRIX.md` 等由前序 agent 产出的文档，以及被 `.gitignore` 忽略的本地 `.agents/` 审查技能。

## 9. 待确认

- 仓库没有 `pnpm-workspace.yaml`，实际使用 npm workspaces；若后续迁移 pnpm，本节的命令需同步更新。
- `docs/README.md` 的批次状态表停留在较早日期的快照；`master` 最新为 **P3-3a（042）合并 `3ace2b1` + Web 作业清单规格 docs merge `679b014`**（origin/master 同步 `679b014`）；P3-3a 已合并、合并后收尾在 `codex/p3-3a-closeout`（仅 docs/.dsh）；以 git 历史与 `docs/IMPLEMENTATION_PLAN.md` 最新记录为准。

## 10. 知识库索引与维护

| 文件 | 内容 |
|---|---|
| `overview.md` | 本文件：是什么、边界、运行形态、红线、成熟度 |
| `architecture.md` | 本仓库结构：workspaces、API 分层与请求链路、Web/PDA/小程序、迁移、脚本与测试 |
| `features/README.md` | 功能点索引（只列本仓业务能力） |
| `features/inbound.md` | 入库登记/确认/撤销/更正 |
| `features/outbound.md` | 出库计划、扫码记录、清点、分批发货、短关、完成 |
| `features/work-list.md` | P4-1 出库作业清单：作业会话/作业项/事件、7 条三端共用 API、撤回/换包/整单保存、零库存与重传不复活、Web 详情区块 |
| `features/inventory.md` | 库存格/流水/来源/调整/库龄、盘点、按业务日期截止库存（P3-0a/b）、撤销/更正业务日期（P3-0c） |
| `features/master-data.md` | 基础资料、编码、快照、条码目录、PDA 交接 |
| `features/reporting.md` | 工作台、看板、四类报表、列表与导出 |
| `features/system.md` | 认证、操作日志、单据编号、业务日期、消息、系统维护、会计期间（月度关账/重开，P3-0d）、账号页签与角色可见性（041 t3） |

**权威顺序（冲突时从上到下）**：`AGENTS.md` → `docs/DOMAIN_RULES.md` → `docs/UX_STANDARDS.md` / `WEB_UX_SPEC.md` / `VISUAL_SPEC.md` → 各页面规格与专项规格 → 本知识库 → 源码。本知识库只帮助定位；与源码冲突时以源码为准，并回来修正。

**维护约定**：修改前先重读目标文件，只增量补充事实；新增结论必须能落到相对路径（可带行号），推断标「待确认」。功能或结构变化时同步更新对应文件与索引，不搬运批次验收记录。本目录随仓库入库（`.gitignore` 未忽略），多个 agent 共用。

**未覆盖**：`docs/references/**`（只读参考资产，未引用）；打印实现（计划 B9）；实体设备、微信真机与生产验收。

## 14. P5-1 趟次、改货与余量（2026-12-06）

- P5-1 已交付 053、趟次/多趟/空车换车、计划变更（取消余量/新增规格/加量减量）、逐行结束待发、006 待归行/正式加行、批量趟次摘要；Web+API，PDA/小程序冻结。
- 核心边界：计划/结束行/待归行/作业不写库存，库存只由 Web 确认单事务写入；已确认趟次不可重开；旧库 P5-1 接口 409。L3（产品 `8d720c17` / 测试 `bf8f9d1`）：单测 978/978、E2E 主 449/449 + 目录 20/20、flaky 0；**已合并 master `335a2178`（--no-ff）并 push；053 已应用预览（trips=8，库存指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0）；生产/实体设备未验收；下一批 P5-2**。
- 代码入口见 `.dsh/features/outbound.md` §8、`work-list.md` §7；规格 `docs/P5_1_SPEC.md`、设计 `docs/P5_1_DESIGN.md`、验收 `docs/P5_1_ACCEPTANCE.md`。

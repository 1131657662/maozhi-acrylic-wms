# P6-4+P6-5 验收与 P6 组级收口（循环盘点详情/读数 + 仓库/商品库存详情）

> 批次：P6-4+P6-5 **合并发布单元**（[P3_0E_SPEC.md](P3_0E_SPEC.md) §17；[STOCK_MODULE_REDESIGN_PROPOSAL.md](STOCK_MODULE_REDESIGN_PROPOSAL.md) §18；决策 `DECISION_LOG` P64-*/P65-*/P6G-*）。
> 分支 `codex/p6-4-5-stock-details`（worktree `.local/p6-4-5-work`），起点 `master@e1fa431c`（P6-1/P6-2/P6-3 已合并；预览 P6-3 head `3f37beee`；057 已应用本地预览）。
> 依赖：T1 requirements（pass，`5e6aa340`）；T2 后端/契约（`f705199d`）；T3 P6-4 Web（`159df982`）；T4 P6-5 Web（`e28891e6`）；T5 独立验证（L2 pass）；T6 后端/契约评审（pass，reviewed `f705199d`）；T7 P6-4 Web 评审（pass）；T9 复审修复（`f0b58f7e`）；T10 Web 复审（pass，reviewed `f0b58f7e`）；T8 组级 L3/收口（本文件）。
> 边界：区分 **代码完成 / 构建通过 / 定向验证（L2）/ 组级 L3 硬门禁 / 生产与实体设备验收**。本批只本地合成数据，生产、PDA/微信实体设备均未验收。

**当前状态：P6-4/P6-5 实现、子批定向验证（L2）与两轮评审均完成；最终子批 HEAD `f0b58f7e`，closeout 文档提交 `0d689095`。组级 L3 **R1 @ `d8c9890d` 未通过**（单测 1018/1018 通过；E2E 主 486/488、目录 20/20，2 条失败均为测试定位/数据假设，产品零改动），已冻结证据、隔离（3/3 确定性 / 3/3 隔离通过）并修复为测试提交 **`73f5946a`**（`check:preflight` 0、定向 13/13）；随后以 `master@e1fa431c` 重建候选 `codex/p6-4-5-candidate-r2` 并在新候选 SHA 上重做**完整**组级 L3。R2 通过后候选冻结、不再追加任何提交（含 docs）；R2 执行数字落 `.local/p6-4-5-test-ledger.md` §3 与 `.local/evidence/p6-l3-r2/`（P6G-3）。未合并、未 push；合并需用户明确批准。**

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p6-4-5-stock-details` / `.local/p6-4-5-work`（主工作区未改） |
| 起点 | `master@e1fa431c`（P6-1 `86846e87`、P6-2 `cbc52248`/`6ade3a90`、P6-3 `7c16e0f9`/`e1fa431c` 均已合并） |
| 最终子批 HEAD | **`f0b58f7e`**（父 `159df982`；docs 收口提交在本文件所在提交之后、候选合并之前） |
| P6 合并候选 | 由 `master@e1fa431c` 建分支 `--no-ff` 合并 `codex/p6-4-5-stock-details`；候选 SHA 含 P6-1～P6-5 全部代码 + 本 closeout 文档，SHA 见任务报告与候选分支 tip |
| 迁移 | **无**（`apps/api/migrations` 最新仍 057；下一号 058 不动） |
| 页面计数 | **36 path / 14 hideInMenu / 20 侧栏 / 5 报表分析**（`routes.ts` 实测 36/14；`sidebar-ia.spec.ts` 断言可见 20；报表分析 = `/reports/details`、`monthly`、`turnover`、`aging` + `/statements` = 5） |
| 合并 / 推送 | **未合并、未 push**；合并与预览重建需用户另行明确批准 |
| 验收结论 | 子批验收条目全部成立；组级 L3 结论见 §3 与 `.local/p6-4-5-test-ledger.md` |

### 1.1 提交链（`e1fa431c..73f5946a`）

| 提交 | 内容 |
|---|---|
| `5e6aa340` | T1 规格/设计/台账（仅 docs：`P3_0E_SPEC` §17、`CYCLE_COUNT_EXCEPTION_REDESIGN` §12/§13、`STOCK_MODULE_REDESIGN_PROPOSAL` §18、`PAGE_INVENTORY`、`WEB_UX_SPEC` §14.9/14.10、`DECISION_LOG` P64/P65/P6G、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`AGENTS`、`TEAM_TEST_GOVERNANCE` §15） |
| `f705199d` | T2 后端/契约：P6-4 只读 `GET /cycle-counts/:id/lines/by-key`（聚合 2 键 / 桶 5 键，含真实 `batchId`+等级）；P6-5 只读 `GET /web/stock/warehouses/:code`、`/web/stock/products/:code`；契约 + OpenAPI + 定向测试 |
| `e28891e6` | T4 P6-5 Web：两条隐藏路由、仓库/商品详情、入口互链/返回来源、导出当前页、计数断言同步 |
| `159df982` | T3 P6-4 Web：详情/读数重做、4 KPI、三态信息条、明细状态、1280 状态/操作可见、唯一主操作、读数按完整行身份刷新、E2E 同步 |
| `f0b58f7e` | T9 修复轮：F1 返回来源白名单（`stock-return.ts` + `stock-detail-back.tsx`，保留 query/hash，无 state 才回 `/stock/query`）；同批 low：导出改「导出当前页」+库龄列、仓库分页改用 `/web/lists/stock` 服务端 total、库龄「— + Tooltip 原因」、标题 16px 图标、商品流水仅显式 `warehouse` 带 `warehouseCode` |
| `0d689095` | T8 收口 docs：本文件 + `PAGE_INVENTORY`/`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P5_HANDOVER_REGISTER`/`E2E_FLAKE_LEDGER`/`STOCK_MODULE_REDESIGN_PROPOSAL` §18.5.2·§18.8 回写 |
| `73f5946a` | L3 R1 修复（仅 `tests/e2e/`）：详情页头单号断言去歧义；仓库条在「更多仓库」下拉时按同一筛选路径选择（产品零改动） |
| L3 R1 候选 `d8c9890d` | `merge: P6-4/P6-5 release unit（--no-ff）`，父 = `master@e1fa431c` + `0d689095`；**该候选 L3 未通过，已冻结不再使用** |
| L3 R2 候选（`codex/p6-4-5-candidate-r2`） | `merge: P6-4/P6-5 release unit（--no-ff, r2）`，父 = `master@e1fa431c` + `73f5946a`；R2 在此 SHA 上执行 |

### 1.2 交付内容

**P6-4 `/cycle-counts/:id` 详情/读数（重做已有隐藏路由，不新增路由）**

- 页头：返回箭头 + 面包屑来源、单号、状态/层/周期 Tag，描述不含编码/UUID；无右上「返回列表」。
- **4 KPI**：实盘进度、差异行数、差异合计（带符号、吨 4 位）、锁定格数；聚合层「行」、桶层「桶」。
- **三态信息条**：进行中/已完成/已作废各只一条；终态显示完成时间/回写原因；存在下次到期才显示。
- 紧凑概览 2–3 列（不做 12 项大表格）。
- 明细状态严格按 `actual`/`snapshot`：未盘/已盘/有差异；**零账面为附加标签**；零账面实盘 > 0 = 「有差异（盘盈）」；「零账面」不是状态。
- 聚合层 **9 列**、桶层 **11 列**；状态/操作 **1280 可见**；操作仅在册/可录入，终态 `—`；不整行染色。
- 底部固定操作条：左侧进度/锁格说明，右侧 `更多→作废` + 唯一 primary「核对差异并回写」；危险操作不与 primary 并排；终态无操作条。
- 回写先预览（差异汇总/阻断项/进度/原因），阻断项禁用提交，409 保留输入并提示刷新；成功后只读态；只写差异、零差异不写流水、桶层聚合零变化；作废只释放 cell。
- **读数抽屉按完整行身份刷新**：新增只读 `GET /cycle-counts/:id/lines/by-key`（聚合 2 键 / 桶 5 键），行多/同名商品不依赖关键词分页；409 保留未提交输入并刷新已保存值/revision；保存只改读数不改库存。
- 404/旧库 409/空/错/加载分区；admin/operator 同权；无新权限点。

**P6-5 两条隐藏路由（不新增侧栏）**

- `/stock/warehouses/:code`：返回/停用标签/描述/导出当前页/刷新；**4 KPI 来自全仓汇总（非当前页累加）**；7 列商品表（商品/货主/库存/待发/可发/库龄/操作，商品名+规格两行，默认吨降序）；当前页合计与全仓 KPI 区分；库龄五档 + 不可归龄「— + Tooltip 原因」；最近 ≤6 变动链到流水；admin 行「更多→调整库存/更新粗位置」打开现有抽屉，operator 无入口；分页走服务端 total（>40 行回归）；404/空/错/加载。
- `/stock/products/:code`：**4 KPI**（总库存/待发/可发/库龄，可发负数标「计划缺口」）；仓库分布 7 列；**件重桶明细仅实桶**（`is_shadow=0`，不显示 `batchId`/UUID，`truncated` 明示）；**待发明细只计 `open` + `partially_shipped`**，`shipped` 为有效已发（不是扫码数），无接口显示不可用原因不显示 0，`truncated` 明示；最近 ≤6 流水；admin 行「更多→调整库存/调整件数」。
- 入口互链与返回来源：概览仓库卡、查询仓库条/商品行、两详情互链、流水返回；`stock-return.ts` 多来源白名单（`/stock`、`/stock/query`、`/stock/warehouses/...`、`/stock/products/...`）保留 query/hash，无 state/非法来源才回 `/stock/query`。
- 新增只读 API `GET /api/v1/web/stock/warehouses/:code`、`GET /api/v1/web/stock/products/:code`：同一只读快照 `asOf`/`watermark`，服务端分页/排序/当前页合计/分层合计；复用 `cellBalance`/`cellBalances`/待发/库龄/最近流水读模型；404 `WAREHOUSE_NOT_FOUND`/`PRODUCT_NOT_FOUND`；`readSnapshot = START TRANSACTION READ ONLY`；`requireChannel web`。商品详情新增 `pageSubtotal`（仓库分布当前页合计）为兼容性增量字段，已回写 `STOCK_MODULE_REDESIGN_PROPOSAL` §18.5.2（T6-F1）。

## 2. 验收结果

> 证据来源：T5 独立验证（定向 API 27/27、定向 E2E 28/28 `retries=0`、独立 admin/operator 探针 1/1、1440/1280 截图、路由计数 36/14/20/5）、T6 后端/契约评审（typecheck + 定向 API 28/28、OpenAPI 内存生成比对）、T7/T10 Web 评审（preflight exit 0、`stock-details.spec.ts` 8/8 独立复跑）、T3/T4 定向 E2E 与截图。均属 **L2 范围 + 子批评审**，不构成组级 L3。

### 2.1 P6-4（P64-A1…A14）

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| P64-A1 | 详情可达；路由/侧栏无新增；P6-4 单独 34/12/20/5，合并单元最终 36/14/20/5 | **通过** | P6-4 提交未改 `routes.ts`；单元合计 `routes.ts` 36 path/14 hide、`sidebar-ia` 20 可见、报表 5 |
| P64-A2 | 返回箭头/面包屑来源正确；单号+状态/层/周期 Tag；无右上返回；描述不含编码/UUID | **通过** | E2E `cycle-count-detail.spec.ts` 页头/面包屑/无「返回列表」；DOM 无 UUID 文本 |
| P64-A3 | 4 KPI 数字/单位正确；行/桶；差异带符号、吨 4 位 | **通过** | E2E KPI 4 卡与单位断言；聚合/桶两态 |
| P64-A4 | 三态信息条只有一条；终态完成时间/回写原因；下次到期条件显示 | **通过** | E2E 三态互斥与终态文案 |
| P64-A5 | 概览 2–3 列紧凑；不出现 12 项大表格 | **通过** | E2E 概览列数与无大表 |
| P64-A6 | 未盘/已盘/有差异严格按 actual/snapshot；零账面附加标签；零账面实盘>0=盘盈；零账面不作状态 | **通过** | E2E 明细状态与零账面标签断言 |
| P64-A7 | 聚合 9 列/桶 11 列；1280 状态/操作可见；操作仅进行中；不整行染色 | **通过** | E2E 列头与 1280 `scrollWidth<=clientWidth`；无 `rowClassName` |
| P64-A8 | 底部操作条左进度右更多+primary；危险不并排；终态无操作条 | **通过** | E2E 操作条结构与终态断言；operator 可见 |
| P64-A9 | 回写先预览、阻断禁用、409 保留输入、成功只读、不静默回写 | **通过** | E2E 预览/阻断/409；定向 API 幂等/409 |
| P64-A10 | 读数抽屉系统/已保存/实盘；聚合吨折算 100g；桶键只读；空=未盘；保存不改库存 | **通过** | E2E 抽屉字段与保存后库存指纹不变 |
| P64-A11 | 刷新走 by-key：聚合 2 键/桶 5 键；不依赖关键词分页；revision/已保存值更新且未提交输入保留 | **通过** | 定向 API by-key 3/3（2 键/5 键/404/422/层不匹配）；E2E 刷新后输入保留 |
| P64-A12 | 404/旧库 409/空/错/加载；页头与返回可用；admin/operator 同权；无新权限点 | **通过** | 定向 API 404/422；E2E 空/错/加载；两角色探针 |
| P64-A13 | 读操作零写入；回写只写差异、零差异不写流水、桶层聚合零变化；作废只释放 cell；无迁移 | **通过** | E2E 库存/流水/审计指纹不变；`git diff e1fa431c..f0b58f7e -- apps/api/migrations` 为空 |
| P64-A14 | 1440/1280 截图与定向 E2E/API；旧 spec 同步；`impact-map` 覆盖；无新 UI 库/字体 | **通过（含 2 条 low 残留）** | `.local/evidence/p6-4-cycle-detail-{1440,1280}.png`；`cycle-count.spec.ts` 同步；`impact-map` 已有 `features/cycle-count/`；依赖未变 |

### 2.2 P6-5（P65-A1…A14）

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| P65-A1 | 两隐藏路由可直达且 `hideInMenu`；侧栏 20 不变；最终 36/14/20/5；无新权限点 | **通过** | `routes.ts` 36/14 实测；`sidebar-ia` 20；E2E 直达 |
| P65-A2 | 概览/查询/详情/流水来源落到正确详情并保留条件；无来源回查询；面包屑正确 | **通过** | `stock-details.spec.ts` 8/8（T10 独立复跑）；T9 四种返回来源 |
| P65-A3 | 仓库页头/描述/启用标签/导出/刷新；KPI 来自全仓汇总；无 primary | **通过** | E2E 页头与 KPI 全仓汇总；无 primary |
| P65-A4 | 7 列完整；商品名+规格两行；默认吨降序；分页/搜索/货主/排序写 URL；当前页合计与全仓区分 | **通过（含 low：一例商品两行/190）** | E2E 列头/排序/URL/合计；>40 行服务端 total 回归 |
| P65-A5 | 库龄五档 + 不可归龄、条/吨/百分比；不可验证「— + 原因」；最近 ≤6 且链流水 | **通过（含 low：档名按吨数）** | E2E 五档与 Tooltip 原因；最近变动 ≤6 |
| P65-A6 | 商品 4 KPI；可发负数「计划缺口」；库龄 >90 天占比与不可归龄吨 | **通过** | E2E KPI/缺口/占比 |
| P65-A7 | 仓库分布 7 列；行/仓库名进仓库详情并带 `product`；当前页合计 | **通过** | E2E 列头/链接参数/合计 |
| P65-A8 | 件重桶仅实桶；批号/等级/件重/件数/吨；无桶一句说明；不显示 `batchId`/UUID；`truncated` 明示 | **通过** | E2E 实桶过滤与无 `batchId` 文本；200 截断提示 |
| P65-A9 | 待发列单号/客户/状态/计划/有效已发/待发；只计 open/partially_shipped；不把扫码当实发；`truncated` 明示 | **通过** | 定向 API 待发口径；E2E 列与截断 |
| P65-A10 | 最近流水 ≤6；空态「该商品暂无流水」；链接带 `warehouseCode`/`productCode` | **通过** | E2E 空态与链接参数 |
| P65-A11 | admin 行「更多→调整库存/更新粗位置/调整件数」开现有抽屉；operator 无入口；无新写链/权限 | **通过** | 两角色 E2E/探针；写接口 diff 为空 |
| P65-A12 | 404 结果态 + 返回；无库存空态；失败保留页头 + 重试；加载分区；旧库不 500 | **通过** | 定向 API 404 `WAREHOUSE_NOT_FOUND`/`PRODUCT_NOT_FOUND`；E2E 空/错/加载 |
| P65-A13 | 读操作零写入；`stock_aggregate`/`stock_buckets`/`stock_journal`/审计指纹不变；无迁移 | **通过** | E2E 前后指纹；迁移无 diff |
| P65-A14 | 1440/1280 截图 + 定向 E2E/API；无横滚；计数/`sidebar-ia` 同步 36/14/20/5；`impact-map` 覆盖；无新 UI 库/字体 | **通过** | `.local/evidence/p6-4-5-t5/` 与 T10 复跑；`impact-map` 新增 `stock-details`/`routes.ts` 映射；依赖未变 |

## 3. 组级 L3（P6G）

> **一次常规组级 L3**：同一候选 SHA、同一条件（`retries=0`、`workers=1`、独立临时库、主套件 4313/5176、目录套件 4312/5175）只跑一次；主套件与目录套件**分别执行、分别记录、分别判定**，任一失败即组级 L3 未通过。R1 未通过后按 P6G-5 修复落新 SHA 并重建候选，在新候选上重做**完整**组级 L3；同 SHA 不原样重跑、`repeat5` 不覆盖首次失败。

### 3.1 组级 L3 R1 @ `d8c9890d`（未通过；已修复测试，见 §3.2）

| 项 | 结果 |
|---|---|
| 完整 `npm run test` | **PASS**：tests 1018 / pass 1018 / fail 0 / skipped 0 / exit 0（duration 3,368,392 ms ≈ 56.1 分钟） |
| 完整 E2E 主套件（4313/5176；`retries=0`、workers=1） | **486 passed + 2 failed / 488（skipped 0、flaky 0、exit 1，约 58.7 分钟）** |
| 完整 E2E 目录套件（4312/5175；`retries=0`） | **20 passed / 20（failed 0、flaky 0、exit 0，约 5.8 分钟）** |
| 套件汇总 | `summary.json`：`ok=false`、`exitCode=1`（主套件失败不短路，目录套件已执行） |
| 失败 1 | `tests/e2e/cycle-counts-schedule.spec.ts:426`：创建后断言页头单号可见，P6-4 详情页头同时渲染面包屑与标题两份单号，`getByText(..., { exact: true })` strict mode 命中 2 个元素 → 测试定位歧义（非产品缺陷）。隔离 `--repeat-each=3` **3/3 失败**（确定性）。 |
| 失败 2 | `tests/e2e/stock-three-pages.spec.ts:346`：全量数据下仓库条内联仅前 5 项（`INLINE_LIMIT=5`，按仓库编码序），`合成仓库` 落入「更多仓库（25）」下拉，用例仍按内联 facet 定位 → 30s 超时。隔离 `--repeat-each=3` **3/3 通过** → 全量数据集/测试假设问题（非产品缺陷）。 |
| 归类 | 均为 **测试（定位/数据假设）**，无产品回归证据；未用 retries 刷绿、未放宽断言、未删除断言。 |
| 证据 | 冻结 `.local/evidence/p6-l3/`（`main-report.json`、`summary.json`、`main.log`、`catalog.log`、两条失败截图/error-context/trace）；隔离日志 `isolate-repeat3.log`、修复验证 `verify-fix-full.log`。 |

### 3.2 L3 修复与 R2 计划（新 SHA）

- 修复提交 **`73f5946a`**（仅 `tests/e2e/`，产品零改动）：① 详情页头断言取首个可见元素（仍断言单号可见，未放宽）；② 仓库条选择先试内联 facet，缺失时打开「更多仓库」下拉选择同一仓库（两条路径都走仓库条筛选，未改产品行为）。
- 修复后定向验证：`cycle-counts-schedule.spec.ts` + `stock-three-pages.spec.ts` **13/13 passed**（隔离临时库，`retries=0`）；`check:preflight` exit 0。
- **R2**：用 `master@e1fa431c` 重建候选分支 `codex/p6-4-5-candidate-r2`，`--no-ff` 合并 `codex/p6-4-5-stock-details`（tip 含 docs + 测试修复），在新候选 SHA 上重做**完整**组级 L3（完整 test + 完整 E2E 主/目录分别，`retries=0`）。按 P6G-3，R2 通过后候选冻结、不再追加提交；R2 执行数字落 `.local/p6-4-5-test-ledger.md` §3 与 `.local/evidence/p6-l3-r2/`（不进 Git）。

## 4. 已知观察 / 残留（不阻断）

| ID | 内容 | 处理 |
|---|---|---|
| R1 | **P6-4 一例商品两行/190**（T10 low）：特定数据下商品名换行 190px，非截断/遮挡 | low 残留；如需收口随下次 UI 批处理 |
| R2 | **导出仍为「当前页 CSV」**（两详情）：XLSX/全量导出未做 | 已登记 T8 后续；本批不做 |
| R3 | 仓库库龄列档名按吨数展示（非百分比） | low；与 §18 文案一致，不改 |
| R4 | 查询页行双击进详情延期；整行 `onDoubleClick` 需改共享 `BusinessList`（T9 residual） | 不在 P6-4/P6-5 范围；登记后续 |
| R5 | 未使用 `exportHint`/`exportDone` 文案键 | low 死代码；下次文案清理处理 |
| R6 | P6-4 操作记录内联既有审计摘要出现「未识别/未记录%」；P6-5 最近变动对部分历史操作显示「未识别/—」 | **既有审计/流水投影文案**，本批未改；非 P6 引入 |
| R7 | `STOCK_MODULE_REDESIGN_PROPOSAL` §18.8 原写两个 spec 文件名，实际实现为单个 `tests/e2e/stock-details.spec.ts` | 已按实际回写 §18.8（文档一致性） |
| R8 | `impact-map` 的 `packages/contracts` → `all` 使子批 L1 解析≈全量 | 已知；不作为子批验证依据；组级 L3 全量覆盖 |
| R9 | T6 findings：F2 详情无 total 的 UI 近似、F3 `pendingOutbound` 同行多行 id 重复风险、F4 OpenAPI 生成器 required 标记限制 | 均 low、已评审接受；F1 已回写 §18.5.2 |
| R10 | 首跑失败均为测试写法/未预热应用（T3 r1–r3、T5 探针 r1），非产品缺陷 | 已按 flaky 台账登记（`E2E_FLAKE_LEDGER` P6-4/5 段、`.local` 台账） |

**不变量复核**：无迁移（仍 057，下一号 058 不动）；无库存写链/锁语义/权限扩展/新审计动作；无新 UI 库/字体；读接口零写入；库存键/桶键/流水结构/报表默认口径未改。

## 5. 三个结论（分离）

1. **组级 L3 是否通过**：**R1 @ `d8c9890d` 未通过**（单测 1018/1018 通过；E2E 主 486/488、目录 20/20，2 条测试侧失败）。已修复为 `73f5946a` 并在新候选（r2）上重做完整 L3；R2 结果见 `.local/p6-4-5-test-ledger.md` §3 与 `.local/evidence/p6-l3-r2/`（不追记进 Git，P6G-3）。**子批 L2 通过 ≠ 组级 L3 通过；R1 失败 ≠ 产品回归。**
2. **失败/flaky 是否可归因、是否关闭**：R1 两条失败均归 **测试（定位/数据假设）**：详情页头单号两份致 strict mode（隔离 3/3 失败）、仓库条内联 5 项上限使合成仓库落入「更多仓库」（隔离 3/3 通过）；已改测试定位、未放宽/未删断言、未用 retries。子批首跑为测试写法/探针 locator 失败。**FL-05/09/11/13/14/19/20 保持 OPEN**，本批不关闭任何 FL。
3. **是否可合并**：**未合并、未 push**。组级 L3 通过只是硬门禁之一；合并仍需用户明确批准 + 本验收记录 + 证据边界（本地合成数据；生产/实体设备未验收）。合并后按流程更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`。

## 6. 证据清单

- 子批验证：`.local/p6-4-5-t5-verification.md`、`.local/evidence/p6-4-5-t5/`；T6 评审记录（`.local/p6-4-5-work`，评审时 diff 为空）；T10 独立复跑 `stock-details.spec.ts` 8/8。
- P6-4：`.local/evidence/p6-4-cycle-detail-1440.png`、`p6-4-cycle-detail-1280.png`、`p6-4-web-r1..r3`（测试写法首跑失败）。
- P6-5：`.local/evidence/p6-4-5-t5/` 截图与日志；T4/T9 定向 E2E。
- 组级 L3 R1（未通过，已冻结）：`.local/evidence/p6-l3/`（`summary.json`/`main-report.json`/`main.log`/`catalog.log`/两条失败截图+error-context+trace、`isolate-repeat3.log`、`verify-fix-full.log`）。
- 组级 L3 R2（新候选）：`.local/evidence/p6-l3-r2/`、`.local/p6-4-5-test-ledger.md` §3。
- 台账：`E2E_FLAKE_LEDGER.md`「P6-4/P6-5 段」、`DECISION_LOG` P64/P65/P6G/P6-4-5 收口行。

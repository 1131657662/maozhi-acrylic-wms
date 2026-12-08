# P6-1 验收：库存三页（概览 / 查询 / 截止）

> 批次：P6-1（[STOCK_PAGE_SPEC.md](STOCK_PAGE_SPEC.md) §0；`DECISION_LOG` P61-1…15）；分支 `codex/p6-1-stock-three-pages`（worktree `.local/p6-1-work`，起点 `master@0f24d78f`，T1 docs `3112ee27`）。
> 依据：T1 requirements（pass）、T2 后端/契约（`424ca099` + T8 `4080af6d`）、T3 Web（`eaded9a9`）、T9 Web 修复（`df7eafae`）、T13 导出列兼容（`12277789`）、T11 Web 修复（`dfb139fe`）；T4/T10 独立验证、T5/T6 评审与 T13/T11 修复、T14/T12 复审（均 pass）；T15 测试断言修复（`99eee3a1`）；T17 测试侧修复（`d8984ce2`）；T7 L3 R1 / T16 L3 R2 / T18 L3 R3（用户批准）。
> 边界：区分**代码完成 / 构建通过 / L2 定向验证 / L3 硬门禁 / 预览库只读核对 / 生产与实体设备验收**。
> **当前状态：实现与评审完成；L3 R1 @ `dfb139fe` 单测 1010/1009/1 failed（过期断言）；T15 `99eee3a1` 修复后 R2：单测 1010/1010、目录 20/20、主套件 470/474（4 failed 均测试侧）；T17 `d8984ce2` 修复 4 个测试侧问题后 R3（用户批准第 3 次）：单测 **1010/1010 pass**、目录 **20/20 pass**、主套件 **472 passed + 2 failed / 474（flaky 0）**，2 条为既有 FL-05 复发 + 新 FL-19（隔离均 5/5 未复现）→ **L3 未通过、不可合并**。本批 3 次自动 L3 已用尽，失败不再自动第 4 次；如继续须用户先决定 FL-05/FL-19 例外或新修 + 批准第 4 次 L3。055/056 已应用本地预览；P6-1 无迁移；未合并、未 push。**

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p6-1-stock-three-pages` / `.local/p6-1-work` |
| 起点 | `master@0f24d78f`（P5-3 已合并、055/056 已应用本地预览） |
| 最终稳定 SHA | **`d8984ce2`**（产品/契约/Web 字节 `dfb139fe` + T15/T17 测试修复 + T7/T16 docs；含 T13 `12277789`、T9 `df7eafae`、T3 `eaded9a9`、T8 `4080af6d`、T2 `424ca099`、T1 `3112ee27`）；工作区干净 |
| L3 SHA | **R1 `dfb139fe`（未通过：完整单测 1010/1009/1 failed；完整 E2E 未运行）；R2 `99eee3a1`（未通过：单测 1010/1010、目录 20/20、主套件 470/474，4 failed 均测试侧）；R3 `d8984ce2`（用户批准第 3 次；未通过：单测 1010/1010、目录 20/20、主套件 472/474，2 failed = FL-05 复发 + FL-19 新增）** |
| 迁移 | **无**（P6-1 不新增表/迁移；055/056 属 P5-3，已应用预览） |
| 页面计数 | `routes.ts` **34 path / 12 hideInMenu / 20 侧栏 / 报表分析 5 项**；无仓库/商品详情路由（留 P6-5） |
| 合并 / 推送 | **未合并、未 push** |
| 预览 | 5174/4311 健康；预览库 `maozhi_preview_ee33f6c8441a55c0` schema **56 条、末条 056**（055/056 已应用）；预览服务仍 P5-3 树（`X-Preview-Head=dd1ad146`），未重建 P6-1 Web/API |

### 1.1 提交链（`0f24d78f..d8984ce2`）

| 提交 | 内容 |
|---|---|
| `3112ee27` | T1 规格/设计/台账（仅 docs） |
| `424ca099` | T2 后端：`GET /web/stock/overview`、`/web/lists/stock` 扩展、`/stock/as-of` 分页/汇总扩展 + 契约/OpenAPI |
| `4080af6d` | T8 修复：overview eligible 聚合一致性（`stock/balance.ts`） |
| `eaded9a9` | T3 Web：三独立路由/侧栏/旧链接 replace/查询承接/as-of 独立页 |
| `df7eafae` | T9 Web 修复：>6 仓无页面横滚、查询去 20 条流水、主数据筛选、导出 13 列等 |
| `12277789` | T13 修复：stock 导出列 identity 兼容旧 productName-first 与新 warehouseName-first |
| `dfb139fe` | T11 Web 修复：侧栏高亮、URL/筛选同步、空态、查询 primary、负数标签 |
| `c23c9d3e` | T7 收口 docs：L3 R1 失败记录 + P6_1_ACCEPTANCE 初版（仅 docs） |
| `99eee3a1` | T15 测试修复：`report-interactions.test.ts:108` 库龄下钻断言改 `/^\/stock\/query\?/`（仅 1 个测试） |
| `121504d7` | T16 收口 docs：L3 R2 失败记录（仅 docs） |
| `d8984ce2` | T17 测试侧修复（仅 `tests/e2e/` 4 文件）：p5-2 路由计数 34/侧栏 20、stock-layers/web-list-states 新空态、stock-three-pages afterAll 清理 P6-1 fixture |

### 1.2 交付内容

- **三独立页**：`/stock` 概览（4 KPI、每仓卡+Top2、最近 6 变动、负库存/计划缺口/待确认提示，单 overview 同快照）；`/stock/query` 查询（完整承接老列表筛选/排序/分页/导出/调整/Peek/列设置/保存视图，新增三快捷条件、生效 chips、仓库条、全筛选汇总、当前页合计、层视图「合计」、规格列）；`/stock/as-of` 截止（独立 URL、日期快捷与未来 422、4 KPI、仓库汇总、三 Tabs、服务端分页排序、导出全部筛选行+合计、待确认不计合计、负数标签）。
- **旧链接/下钻**：`/stock?...` 以 `replace` 到 `/stock/query?...`，条件不丢；报表库龄下钻改 `/stock/query?...`；流水返回接受概览/查询来源。
- **契约**：新增 `GET /api/v1/web/stock/overview`；`/web/lists/stock` 只增 `productModel/lastMovementAt/summary/warehouseFacets`；`/stock/as-of` 增 `page/pageSize/sortBy/direction/productModel/productCount/warehouseTotals`；OpenAPI 已生成。
- **不变量**：无迁移；不改库存键/桶键/`stock_journal`/`StockBalance`/报表默认口径/权限；所有读接口零写入（四表指纹用例）。

## 2. 验收结果（P61-A1…A9）

> 证据来源：T4 L2（`eaded9a9`，首轮发现 F1–F8）、T10 L2 复验（`df7eafae`）、T12 复审（`dfb139fe`）、T14（导出兼容性，`12277789`）。以下均为 **L2 定向验证**，不替代 L3。

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| A1 | 三页/侧栏/计数 | **通过** | 三路由可直达；侧栏库存组 6 项顺序正确；`routes.ts` 34 path / 12 hideInMenu / 20 侧栏 / 报表 5；`/stock/journal` 仍隐藏、无详情路由（T10 §3/T12 §4） |
| A2 | 旧链接/下钻/返回 | **通过** | `/stock?...` replace 到 `/stock/query?...` 且 `warehouse/owner/layer/page` 等条件保留；返回不回到旧链接；库龄下钻 `/stock/query?...productCode/warehouseCodes/cutoffDay/drilldown`；流水返回来源正确（T10 `stock-three-pages` 8/8、reports 回归） |
| A3 | 概览 | **通过** | 4 KPI、每仓卡（含停用/空仓）、Top2、最近 6 变动、三类提示；单 overview 响应同快照；无 20 条流水/截止抽屉；骨架/错误重试；1440/1280 无页面横滚（T10 §2 补充、截图 `.local/evidence/p6-1-t10/`） |
| A4 | 同快照 | **通过** | overview `totals` 与 `/stock/query` 全筛选 `summary` 的 onHand/pending/available/productCount 完全一致；aging 五档+`unagingGrams` = onHand；T8 修复后无资格商品 33 包/10.074t 被排除（`stock-p6-1.test.ts` 6/6） |
| A5 | 查询承接 | **通过** | 三快捷条件 + chips + 仓库条 + 全筛选汇总 + 当前页合计；筛选/排序/分页/导出/调整/Peek/列设置/保存视图可用；层视图 all/aggregate/bucket 列头「合计」；1280 表内滚动、页面不横滚（T10 回归 40/40、T12 探针与 E2E） |
| A6 | 截止页 | **通过** | 独立 URL/刷新/分享；日期/快捷/未来禁用+服务端 422；4 KPI/仓库汇总/三 Tabs/分页/导出；待确认不计合计；出库列头「当前待发」；负数标签+错误色+非整行红底；1440/1280 筛选两行不溢出（T10/T12；`stock-as-of` 5/5） |
| A7 | 零副作用 | **通过** | 读操作前后库存/桶/流水/审计四表指纹不变（`stock-balance`/四表指纹用例）；无迁移、无新权限点/写链/口径改动 |
| A8 | 不做项 | **通过** | 无 P6-2/3/4、无仓库/商品详情、无库存流水结构/写链/口径/权限改动、无新 UI 库/字体、无历史数据迁移；T13 仅动 `web-exports/generate.ts` + 2 个 API 测试 |
| A9 | 视觉/证据 | **通过（L2 范围）** | 1440/1280 截图：概览/查询/截止、>6 仓、as-of；空/错/加载/停用仓/权限；证据 `.local/evidence/p6-1-t4/`、`p6-1-t10/`、`.local/p6-1-t12-*` |

## 3. L3 证据（合并硬门禁）

> 纪律：同一 SHA、同一条件（`retries=0`、workers=1、同临时库口径）只跑一次常规 L3；主/目录套件分别执行、分别记录、分别判定；任一套件失败即 L3 未通过。

### 3.1 L3 R1 @ `dfb139fe`（未通过）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **未通过：tests 1010 / pass 1009 / fail 1 / skipped 0，duration 3,311,138.87 ms（约 55.2 分钟），exit 1** |
| 唯一失败 | `apps/api/tests/report-interactions.test.ts:72`「B7a-3 six drilldowns…」，断言 `:108` 期望 `/^\/stock\?/`，实得 `/stock/query?...` |
| 根因（归类：**测试**） | P6-1（P61-2）按规格把报表库龄下钻改为 `/stock/query?...`；`report-interactions.test.ts` 断言未同步，属测试维护缺口，非产品回归 |
| 完整 E2E 主套件（4313/5176） | **未运行**（单测门禁确定性失败，按纪律不在同 SHA 追加/重跑） |
| 完整 E2E 目录套件（4312/5175） | **未运行**（同上，不判定通过） |
| 处置 | T7 不改 `tests/`（Out of scope）；须由新任务更新该断言（改为 `/^\/stock\/query\?/`，其余断言不变），落**新 SHA** 后重做**第 2 次常规 L3**（完整 test + 完整 E2E 主/目录分别、`retries=0`）；不得同 SHA 重跑 |
| 证据 | `.local/t7-full-test.log`；冻结 `.local/evidence/p6-1-t7-l3-r1/{unit-test.log,summary.txt}`；台账 `.local/p6-1-test-ledger.md` §2 |

### 3.2 L3 R2 @ `99eee3a1`（第 2 次常规 L3，未通过）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **通过：tests 1010 / pass 1010 / fail 0 / skipped 0，duration 3,250,852.85 ms（约 54.2 分钟），exit 0**（T15 已修复 R1 的过期断言） |
| 完整 E2E 主套件（4313/5176，`retries=0`，workers=1） | **470 passed + 4 failed / 474，flaky 0，skipped 0，duration 3,349,353 ms（约 55.8 分钟），exit 1** |
| 完整 E2E 目录套件（4312/5175，`retries=0`，workers=1） | **20/20 passed，flaky 0，skipped 0，duration 341,526 ms（约 5.7 分钟），exit 0** |
| 套件汇总 | `summary.json`：`ok=false`、`exitCode=1`（主套件 4 failed；目录通过） |
| 失败 1（测试/过期断言） | `tests/e2e/p5-2-owner-statements.spec.ts:153`：`path:` 计数期望 **32**、实得 **34**——P6-1 按 P61-1 新增 `/stock/query`、`/stock/as-of`，该 spec 未同步 P6-1 后 34 条 |
| 失败 2（测试/过期断言） | `tests/e2e/stock-layers.spec.ts:197`：`/stock?product=nonexistent...` 经 P61-2 replace 到 `/stock/query` 后按 P6-1 §0.3 显示「没有符合条件的库存」，spec 仍找旧通用空态「没有符合条件的记录，可调整筛选条件或重置后重试」 |
| 失败 3（测试/共享状态） | `tests/e2e/web-exports.spec.ts:83`：两页 rows 期望 **240**、实得 **246**；多出的行来自 `stock-three-pages.spec.ts` 的 `beforeAll` 持久插入共享 E2E 库的 `P61-WH-A…F` 等 P6-1 fixture 行。隔离复跑 `web-exports.spec.ts --grep "B1b2 stock"`（全新临时库）**1/1 passed（37.1s，exit 0）** |
| 失败 4（测试/过期断言） | `tests/e2e/web-list-states.spec.ts:97`：已指向 `/stock/query`，但 stock 空态仍断言旧通用文案，P6-1 后为「没有符合条件的库存」 |
| 定性 | 4 条均为**测试侧**（3 条过期断言 + 1 条共享状态），未发现 P6-1 产品回归；主套件非全绿 → **L3 R2 未通过** |
| 纪律 | 同 SHA 不重跑、未使用 retries；本批已用满 2 次常规 L3，第 3 次须队长/用户批准；修复须落**新 SHA**（`tests/e2e/`）后再做 L3 |
| 证据 | `.local/t16-full-test.log`、`.local/t16-full-e2e.log`、`.local/e2e-artifacts/suites/`；冻结 `.local/evidence/p6-1-t16-l3-r2/`（含 4 条失败截图/error-context/trace、`isolate-web-exports.log`、`summary.txt`）；台账 `.local/p6-1-test-ledger.md` §2.1 |

### 3.3 L3 R3 @ `d8984ce2`（用户批准的第 3 次常规 L3，未通过）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **通过：tests 1010 / pass 1010 / fail 0 / skipped 0，duration 3,274,177.30 ms（约 54.6 分钟），exit 0** |
| 完整 E2E 主套件（4313/5176，`retries=0`，workers=1） | **472 passed + 2 failed / 474，flaky 0，skipped 0，duration 3,362,456 ms（约 56.0 分钟），exit 1** |
| 完整 E2E 目录套件（4312/5175，`retries=0`，workers=1） | **20/20 passed，flaky 0，skipped 0，duration 344,438 ms（约 5.7 分钟），exit 0** |
| 套件汇总 | `summary.json`：`ok=false`、`exitCode=1`（主套件 2 failed；目录通过） |
| T17 修复复核 | R2 的 4 条测试侧问题均未再出现：p5-2 路由 34/侧栏 20、stock-layers/web-list-states 新空态、stock-three-pages afterAll 清理 fixture 后 web-exports 240 行在完整顺序通过 |
| 失败 1（既有 FL-05 复发） | `tests/e2e/inbound-list-toolbar.spec.ts:47`：`:54` `toBeFocused()` 期望「视图」trigger 聚焦、实得 inactive（Escape 后焦点未回位）。隔离 `--grep "视图首次保存" --repeat-each=5` **5/5 passed（1.6m）**，未复现 |
| 失败 2（新增 FL-19） | `tests/e2e/stock-as-of.spec.ts:76`：`search()` 的 `:71` `waitForResponse` 在 30s 超时，第二次查询未等到 as-of 响应；同页其余用例通过。隔离 `--grep "截止库存独立 URL" --repeat-each=5` **5/5 passed（50.5s）**，未复现；归类环境/测试时序（长套件负载） |
| 附注 | 整 spec `stock-as-of --repeat-each=5` 为 21 passed / 4 failed，4 条均在「服务端分页/排序」用例，属 repeat 复用同库重复播种的非幂等假失败，不是 L3 失败用例的复现 |
| 定性 | 2 条均为**可归因 flaky（环境/测试时序）**，隔离 5/5 未复现；无产品回归证据。主套件非全绿 → **L3 R3 未通过** |
| 纪律 | 同 SHA 不重跑、未使用 retries；**本批 3 次自动 L3 已用尽，失败不再自动第 4 次**；如继续，须用户先决定 FL-05/FL-19 例外或新修/新 SHA + 用户批准第 4 次 L3 |
| 证据 | `.local/t18-full-test.log`、`.local/t18-full-e2e.log`、`.local/e2e-artifacts/suites/`；冻结 `.local/evidence/p6-1-t18-l3-r3/`（含 2 条失败截图/error-context/trace、3 份隔离日志、`summary.txt`）；台账 `.local/p6-1-test-ledger.md` §2.2 |

### 3.4 L0 / 构建（成员记录，T7/T16/T18 未重跑）

| 项 | 结果 |
|---|---|
| `npm run typecheck` / `npm run build` / `npm run check:preflight` | T2/T8/T9/T11/T13/T15/T12 分别记录 exit 0（T7/T16 未重跑；L3 以完整单测 + 完整 E2E 为准） |
| `npm run openapi` | T2 生成；T14 复核零 diff |

## 4. 预览核对（只读，2026-12-08 T7/T16/T18）

- `GET http://127.0.0.1:4311/api/v1/health` → **200**（mode=local-development，database=mysql8）；`GET http://127.0.0.1:5174/stock` → **200**。
- 预览服务头：`X-Preview-Branch=codex/p5-3-owner-capability-catalog`、`X-Preview-Head=dd1ad146`、`X-Preview-Dirty=false`——**预览仍为 P5-3 树，未重建 P6-1 Web/API**；P6-1 页面未在预览验收。
- 预览库 `maozhi_preview_ee33f6c8441a55c0`：`schema_migrations` **56 条**，末条 **`056_p53_catalog_owner_scope`**（055/056 已应用）。
- 库存指纹（只读）：`stock_aggregate` **126 行 / 4637 包 / 1393.1562 吨**，`stock_journal` **846**，`stock_buckets` **0**（未写业务数据）。
- 结论：**055/056 已应用预览属实；P6-1 无迁移**；本次只读，未建表/未迁移/未写样本库；生产未应用。

## 5. 已知观察 / 残留（不阻断，但需登记）

| ID | 内容 | 处理 |
|---|---|---|
| O1 | **stock 导出列顺序/老视图偏好**（P61-7/§0.3）：T9 把仓库名称列放到首列后，T13 在 `web-exports/generate.ts` 改为接受旧 productName-first 与新 warehouseName-first 两种列序；未知列/重复列/空列仍 422，未放宽为任意列；旧保存视图（kind=stock）可恢复 | 已在 `DECISION_LOG` P61-13 与本节登记；T13 提交 `12277789` 以 `git show` 为准 |
| O2 | **F4（low）as-of 三次聚合**：as-of 读路径为 totals/warehouseTotals/rows 分别聚合，属后续性能优化观察，不影响口径/正确性 | 留后续性能批，不阻断 P6-1 |
| O3 | **as-of 待确认单号链接（low residual）**：契约未返回 `documentId`，页面保留单号文本、不做链接，T11 已说明降级 | 若长期保留，需后续契约批补 `documentId` 或在规格登记 |
| O4 | **查询空态双 primary（low）**：空结果时「查 询」与「查看全部库存」同为 primary | 后续 UI 微调，不阻断 |
| O5 | **T13 自动 inScope 漏列**：完成门禁自动只识别 `web-export-integrity.test.ts`，实际另含 `web-exports/generate.ts`、`stock-pending-export.test.ts`，均在提交 `12277789` | 以 `git show 12277789` 为准，已在台账记录 |
| O6 | **L3 R2 的 4 条 E2E 失败均为测试侧**：① `p5-2-owner-statements.spec.ts:153` 路由计数 32 未随 P6-1 的 34 更新；② `stock-layers.spec.ts:197` 与 ④ `web-list-states.spec.ts:97` 仍断言旧通用空态文案（P6-1 已改「没有符合条件的库存」）；③ `web-exports.spec.ts:83` 期望 240 行被 `stock-three-pages` 的 P6-1 fixture 行（246 行）污染，隔离复跑 1/1 通过 | **已修复**：T17 `d8984ce2`（仅 tests/e2e）更新 3 条断言 + stock-three-pages afterAll 清理；R3 中 4 条均未复现 |
| O7 | **FL-05 复发（既有开放）**：`inbound-list-toolbar.spec.ts:54` 视图菜单 Escape 后「视图」trigger `toBeFocused()` 失败 | R3 复发 1 次；隔离 5/5 未复现；FL-05 保持 OPEN，不关闭；如按例外合并须用户明确批准 |
| O8 | **FL-19（新增）**：`stock-as-of.spec.ts:71` `waitForResponse` 在长套件负载下 30s 超时（第二次查询） | R3 主套件 1 次；隔离该用例 repeat5 **5/5** 未复现；归类环境/测试时序，登记 OPEN，不关闭 |

## 6. 三个结论（分离）

1. **L3 是否通过**：**否（R3 仍未通过）**。`d8984ce2` 完整单测 **1010/1010 pass（exit 0）**；完整 E2E 目录套件 **20/20 pass（exit 0）**；主套件 **472 passed + 2 failed / 474（flaky 0，exit 1）**。任一主套件失败即 L3 未通过；本批 3 次自动 L3 已用尽，失败不再自动第 4 次。
2. **失败/flaky 是否可归因、是否关闭**：R3 的 2 条失败**均可归因**，为**环境/测试时序 flaky**：FL-05 复发（既有 OPEN）+ FL-19 新增（stock-as-of waitForResponse 超时）；隔离均 **5/5 未复现**，按关闭标准**不关闭**；`flaky=0`（无 retry 通过项）。R2 的 4 条测试侧问题已由 T17 修复并在 R3 未复现；T14 web-exports 并发首跑仍按环境项登记、不关闭。既有 FL-09/11/13/14 保持 OPEN。
3. **是否可合并**：**否（自动结论）**。L3 未通过；且合并/推送须用户明确批准。**如用户批准 FL-05/FL-19 例外**，仍须用户另行明确批准合并；本任务不合并/不 push。

## 7. 下一步

1. **用户决策（二选一）**：① 按 FL-05 + FL-19 例外接受 R3（须用户明确批准；例外 ≠ FL 关闭），再另行批准合并/push；② 或新修 `tests/e2e/`（如等待条件/焦点恢复）落新 SHA，并由用户批准**第 4 次** L3（完整 test + 完整 E2E 主/目录分别、`retries=0`）；本批不再自动发起第 4 次。
2. 任何测试修复须保持断言不删/不放宽/不加 sleep/retries，并单独评审与登记。
3. L3 通过或例外获批后由队长/用户汇总证据；**合并与 push 须用户明确批准**。055/056 预览应用已完成，P6-1 无迁移。

## 8. 证据清单

- L3 R1：`.local/t7-full-test.log`（1,962,774 bytes）；`.local/evidence/p6-1-t7-l3-r1/{unit-test.log,summary.txt}`；`.local/p6-1-test-ledger.md` §2。
- L3 R2：`.local/t16-full-test.log`、`.local/t16-full-e2e.log`、`.local/e2e-artifacts/suites/{main.log,catalog.log,catalog.json,summary.json}`、`.local/e2e-artifacts/report.json`、`.local/e2e-artifacts/e2e-api.log`；冻结 `.local/evidence/p6-1-t16-l3-r2/`（含 4 条失败截图/error-context/trace、`isolate-web-exports.log`、`summary.txt`）；`.local/p6-1-test-ledger.md` §2.1。
- L3 R3：`.local/t18-full-test.log`、`.local/t18-full-e2e.log`、`.local/e2e-artifacts/suites/{main.log,catalog.log,catalog.json,summary.json}`、`.local/e2e-artifacts/report.json`、`.local/e2e-artifacts/e2e-api.log`；冻结 `.local/evidence/p6-1-t18-l3-r3/`（2 条失败截图/error-context/trace、`isolate-stock-as-of-single-repeat5.log`、`isolate-inbound-toolbar-repeat5.log`、`isolate-stock-as-of-repeat5.log`、`summary.txt`）；`.local/p6-1-test-ledger.md` §2.2。
- L2：`.local/p6-1-t4-verification.md`、`.local/p6-1-t10-verification.md`、`.local/p6-1-t12-web-review.md`；日志 `.local/p6-1-t4-*`、`p6-1-t10-*`、`p6-1-t12-*`；截图 `.local/evidence/p6-1-t4/`、`p6-1-t10/`、`p6-1-stock-as-of-1440/1280.png`。
- 预览：T7/T16/T18 只读核对记录（health 200、`/stock` 200、`X-Preview-Head=dd1ad146`、schema 56/末条 056、指纹 126/4637/1393.1562、journal 846、bucket 0）。

## 5. FL-05/FL-19 例外与合并（2026-12-08）

- 用户明确批准按 **FL-05（既有复发）/ FL-19（新增）环境/测试时序 flaky 例外**接受 L3 R3，并批准合并 P6-1。
- 原始结果保留：单测 **1010/1010**；E2E 主 **472/474**（2 failed，flaky 0）；目录 **20/20**。L3 仍记“未通过”，不伪写绿。
- 已合并 master **`86846e87`**（`--no-ff`，parents `0f24d78f` + `c8c1a109`）并 push；**FL-05/FL-19 保持 OPEN，例外 ≠ 关闭**。
- 本批 3 次常规 L3 已用尽，不再自动第 4 次；例外不再延伸其他批次。
- 055/056 已应用本地预览（schema 56/末条 056）；预览服务仍 P5-3 树 `dd1ad146`，P6-1 未重建预览；P6-1 无迁移；生产/实体设备未验收。
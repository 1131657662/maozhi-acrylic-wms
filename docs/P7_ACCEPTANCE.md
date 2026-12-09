# P7 验收与组级收口（工作台 `/` + 数据看板 `/dashboard`）

> 批次：**P7-1+P7-2 合并发布单元**（[OVERVIEW_PAGES_REDESIGN.md](OVERVIEW_PAGES_REDESIGN.md) §9；[WORKBENCH_SPEC.md](WORKBENCH_SPEC.md)「P7 总览两页最终态」；决策 `DECISION_LOG` P7G-*/P71-*/P72-*）。
> 分支 `codex/p7-overview-pages`（worktree `.local/p7-work`），起点 `master@ab5fa4b3`（P6-4/P6-5 合并发布单元已合并，P6 完成；预览按队长 2026-12-09 口径为 P6，未重验预览代码版本）。
> 依赖：T1 requirements（pass，`8e50c7e2`）；T2 P7-1 Web（`398253bb`）；T3 P7-2 Web（`667d27b7`）；T4 子批独立验证 L2（pass，SHA `667d27b7`）；T5 Web/UX/IA 评审（pass，reviewed `t2`/`t3`，SHA `667d27b7`）；T6 候选 R1/组级 L3（未通过，`ab8b5e25`）；T7 修复工作台 1440 车号密度（`a0b334b7`）；T8 候选 R2/组级 L3/收口（本文件）。
> 边界：区分 **代码完成 / 构建通过 / 定向验证（L2）/ 组级 L3 硬门禁 / 生产与实体设备验收**。本批只本地合成数据；生产、PDA/微信实体设备均未验收。

**当前状态：P7-1/P7-2 实现、子批定向验证（L2）与独立评审均完成；T7 修复 `a0b334b7`（父 `ab8b5e25`）为 P7 分支当前 tip，含 P6 累计、P7-1/P7-2 代码/测试与 T7 车号密度修复。P7 组级 L3 R1 @ `ab8b5e25` **未通过**（单测 1018/1018；E2E 主 498/499、目录 20/20；唯一失败 `workbench-density.spec.ts` 1440 `pageHeight=2012>2000`，因 6 条车号 chip 换行 +67px）；已冻结证据、隔离并归类产品展示密度/测试夹具覆盖，T7 以单行 chip + 固定 6 车号夹具修复（先复现 2012/chipRows=2，修复后 1945/chipRows=1，≤2000 断言保留）。T8 将 closeout docs（本文件及 `DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P5_HANDOVER_REGISTER`/`PAGE_INVENTORY`/`E2E_FLAKE_LEDGER` 回写）提交到 P7 分支后，由 `master@ab5fa4b3` **重建**候选分支 `codex/p7-overview-pages-candidate` 并 `--no-ff` 合并（候选 R2 SHA 见任务报告与候选分支 tip），在该 SHA 上做第 2 次也是本批最后一次完整组级 L3（`retries=0`、`workers=1`、独立临时库，主/目录分别执行、分别记录、分别判定）。按 P7G-4，R2 执行数字、失败冻结与证据只落 `.local/p7-test-ledger.md` §L3 与 `.local/evidence/p7-l3/`（不进 Git）；R2 通过后候选冻结、不再追加任何提交（含 docs）。未合并、未 push；合并与预览重建需用户明确批准。**

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p7-overview-pages` / `.local/p7-work`（主工作区未改） |
| 起点 | `master@ab5fa4b3`（P6-4/P6-5 合并发布单元已合并，P6 已完成） |
| 最终子批 HEAD | **`a0b334b7`**（T7 修复，父 `ab8b5e25`；含 P7-1 `398253bb` + P7-2 `667d27b7` + requirements docs `8e50c7e2` + T6 docs `8061f932` + R1 候选 `ab8b5e25`） |
| P7 合并候选 | 由 `master@ab5fa4b3` **重建** `codex/p7-overview-pages-candidate`，`--no-ff` 合并 `codex/p7-overview-pages`（tip 含 P7-1/P7-2 代码、T7 修复、4 个 P7 E2E 与 closeout docs）；候选 R2 SHA 含 P6 累计 + P7 + T7 + docs，SHA 见任务报告与候选分支 tip |
| 迁移 | **无**（`apps/api/migrations` 最新仍 057；下一号 058 不动） |
| 页面计数 | **36 path / 14 hideInMenu / 20 侧栏 / 5 报表分析**（P7 前后零 diff） |
| 合并 / 推送 | **未合并、未 push**；合并与预览重建需用户另行明确批准 |
| 验收结论 | P7-1/P7-2 子批验收条目成立；R1 失败已由 T7 修复；组级 L3 R2 结论按 P7G-4 落 `.local` 台账与证据，三个结论见 §5 |

### 1.1 提交链

| 提交 | 内容 |
|---|---|
| `8e50c7e2` | T1 requirements：`OVERVIEW_PAGES_REDESIGN` §9、`WORKBENCH_SPEC`「P7 总览两页最终态」、`WEB_UX_SPEC` §14.11/§14.12、`PAGE_INVENTORY`、`PRODUCT_MASTER`、`IMPLEMENTATION_PLAN`、`DECISION_LOG` P7G/P71/P72、`OVERVIEW_UI_OPTIMIZATION_PLAN` §8、`OVERVIEW_PAGES_TEAM_ALIGNMENT` §6（9 份 docs） |
| `398253bb` | T2 P7-1 Web：工作台最终态 + `workbench.spec.ts`/`workbench-density.spec.ts` 同步（18 files，+1062/−112） |
| `667d27b7` | T3 P7-2 Web：看板最终态 + `analysis-dashboard.spec.ts`/`analysis-dashboard-fixtures.ts`（21 paths） |
| `8061f932` | T6 closeout docs（本文件 + `DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P5_HANDOVER_REGISTER`/`PAGE_INVENTORY`/`E2E_FLAKE_LEDGER`/`AGENTS`/`TEAM_TEST_GOVERNANCE` 回写） |
| `ab8b5e25` | T6 候选 R1：`merge: P7 overview pages release unit（--no-ff）`，父 = `master@ab5fa4b3` + `8061f932`；**L3 R1 未通过，已冻结不再使用** |
| `a0b334b7` | T7 修复（2 files +50/−4）：`.wb-vehicles` 单行 flex、`.wb-vehicle-chips` nowrap + 自身横向滚动、`查看全部` 固定同排；`workbench-density.spec.ts` 固定 10 条车号响应（前 6 chip，含长车号/多状态）与 total=95，新增 6 chip/单行/弹层断言，保留 ≤2000 |
| T8 closeout docs 提交 | 本文件 R1/T7/R2 回写 + `DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P5_HANDOVER_REGISTER`/`PAGE_INVENTORY`/`E2E_FLAKE_LEDGER` 更新 |
| 候选 R2 合并提交 | `merge: P7 release unit r2（--no-ff）`，父 = `master@ab5fa4b3` + P7 分支 tip（含代码、T7 修复、测试与 closeout docs）；R2 SHA 见任务报告与候选分支 tip |

### 1.2 交付内容

**P7-1 `/` 工作台最终态（只重做展示层，不新增路由/写操作）**

- 「今天先处理」摘要条：数据行与 KPI 之间，固定顺序 已扫码超时→待确认入库→待发货→进行中盘点；名称+数量+直达链接；未知「—」+ tooltip；全 0 显示「今天没有待处理事项」；纯导航。
- 4 KPI：吨主数/包副行；**迷你线只给今日入库/今日出库**（14 点取自同一响应 `trend14d`，缺值断线、未知不补 0、全零空态）；待确认/盘点无假趋势，显示「无历史数据，不计算环比」并把原因放入 `ⓘ`。
- 待我处理 2×2：每组 ≤3 条 + 「查看全部 N」（N=该组 `count.value`）；组标题各带筛选（超时/待确认入库/待发货/盘点）；去掉整卡「查看出库」；空组给动作；超时组「已显示 3 条，共 N 条」。
- 14 天趋势：高约 220；Y 轴吨刻度 4 档；X 轴 1440 7 刻度、1280 5 刻度；悬停含包数/吨数/净额；汇总行 + 每日明细折叠；全零不画假线。
- 最近操作 5 + 查看全部；车号 6 chip + 查看全部弹层（只列响应内 ≤10 条并注明上限与完整清单入口）；快捷入口 4 项。
- 专用空态（车号/最近操作/快捷入口/待办空组）；六区块骨架 + 区块级重试（整包 failed 才出顶部提示）；数据行一行 + `ⓘ` 技术口径；零「供应商」。
- 1440 页高实测 1945px（≤2,000）；1280/1440 无页面横滚；仍单 `GET /api/v1/web/dashboard` 请求。

**P7-2 `/dashboard` 数据看板最终态（只读重排，不新增接口）**

- 本期 4 KPI（入库/出库/净入库（带符号）/截止库存+超 90 天）由 `comparison.current/previous` 与 `aging` 前端派生；一句结论仅在可验证时生成，否则「本期数据不完整，暂不生成结论」；未知「—」+ 原因。
- 筛选 1440 单行/1280 两行；`basis` 文案「统计方式 / 按入账日期 / 按重述后」；URL 可恢复、刷新不改 URL/筛选；页头刷新只刷当前查询。
- 两列重排：KPI → 12 个月趋势（2/3）+ 等长窗口对比（1/3）→ Top 全宽 → 库龄 + 周转 → 作业节奏 → 单据时效；每块一行元数据（期间/单位/统计方式/数据状态），原因进 tooltip/异常展开，全页说明行 ≤8 行。
- Top 前 5（1440 三列/1280 两列，每列横向条+数值+「查看全部」到同条件报表；服务端仍 ≤10 条）；库龄/周转可验证画图，不可验证 120px 紧凑说明 + 报表入口，不画空坐标轴、不补 0。
- 作业节奏默认「按星期负载」7 柱（最忙/最静/日均 + 已核验 X/84 日），完整 183 日热力折叠且保留 0/未知/正值档与下钻；单据时效 4 指标 + 最长滞留 + 排除项折叠。
- 1440 实测 scrollHeight 2246px（≤2,400）；1280 2396px 且无页面横滚；仍只发一个 `GET /api/v1/web/analysis` 请求；快照 `asOf/watermark` 一致。

## 2. 验收结果

> 证据来源：T4 子批独立验证 L2（`check:preflight`/build exit 0、定向 E2E **35/35** `retries=0`、定向 API **7/7**、1440/1280 截图与 layout/metrics、路由计数 36/14/20/5）、T5 Web/UX/IA 评审（独立复跑 `analysis-dashboard.spec.ts` **6/6**、重生成 metrics 2246/2396、preflight exit 0、复核 T2/T3 证据）、T2/T3 定向 E2E 与截图。均属 **L2 范围 + 子批评审**，不构成组级 L3。

### 2.1 P7-1（P71-A1…A12）

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| P71-A1 | 4 KPI 1440/1280 同排等宽；吨主数/包副行；迷你线只在今日收发；待确认/盘点无假趋势且有「无环比」说明；仍单请求 | **通过** | T4 layout/metrics：4 KPI 等高、1440/1280 同排；T2 断言 + 工作台单请求 |
| P71-A2 | 摘要条四步顺序、数量与组 `count` 一致、链接条件一致；全 0 文案 | **通过** | `workbench.spec.ts` 摘要条顺序/计数/链接；全零分支 |
| P71-A3 | 待办 2×2、每组 ≤3 条 + 查看全部 N；无整卡「查看出库」；空组动作；超时组「已显示 X 条，共 N 条」 | **通过** | `workbench.spec.ts` 待办组断言；前端裁剪不改契约 |
| P71-A4 | 14 天趋势 Y 轴吨刻度 4 档与 X 轴 1440 7/1280 5 刻度；悬停含包/吨/净额；汇总行 + 每日明细；全零不画假线 | **通过** | `workbench-density.spec.ts` 坐标刻度；悬停截图 `.local/evidence/p7-1/trend-hover.png` |
| P71-A5 | 最近操作 5 + 查看全部；车号 6 + 查看全部上限说明；快捷入口 4 | **通过（T7 后 6 chip 固定单行、弹层能力不变）** | `workbench.spec.ts` 最近/车号/快捷断言；`workbench-density.spec.ts` 6 chip/查看全部 95/弹层 11 条/`chipRows=1` |
| P71-A6 | 车号/最近操作/快捷入口/待办空组专用文案与动作（不复用「暂无数据」） | **通过** | 专用空态断言；T5 复核 |
| P71-A7 | 六区块骨架 + 区块级重试；整包失败顶部提示；未知不显示 0 | **通过** | 骨架/重试断言；`retry.tsx`/`skeleton.tsx` |
| P71-A8 | 数据行一行 + `ⓘ` 技术口径；零「供应商」；规格同步「货主 Top」 | **通过（含文案调整：W9「无历史快照」改「无历史数据，不计算环比」，原因保留在 `ⓘ`）** | `check:copy` 0 命中；`workbench.spec.ts` `ⓘ` 断言 |
| P71-A9 | 1440/1280 无页面横滚；1440 页高 ≤2,000px；首屏见 4 KPI + 摘要条 + 待办 + 趋势开头 | **通过（T7 修复后；R1 曾在全量 6 车号数据下 2012 失败）** | T7 复测：1440 页高 1945px、`chipRows=1`；1280/1440/2560/1024 overflow=0；截图 `.local/evidence/p7-1/` |
| P71-A10 | 待办数/车号数/最近操作与同条件列表去重数一致；点组标题落已筛选列表且返回可用 | **通过** | T5 复核计数与链接条件；`listReturn` 返回 |
| P71-A11 | admin/operator 两角色页面一致（只读）；无新权限点/新写操作 | **通过** | T4 双角色探针；权限文件零 diff |
| P71-A12 | `routes.ts`/`sidebar-menu`/`packages/contracts`/`apps/api` 相对 `ab5fa4b3` 零 diff；1440/1280 截图存 `.local/evidence/` | **通过** | T4/T5 `git diff` 零 diff；截图与 layout JSON |

### 2.2 P7-2（P72-A1…A14）

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| P72-A1 | 本期 4 KPI 与期间/对比/库龄同快照一致；净入库带符号；未知「—」+ 原因；结论不猜测 | **通过** | `analysis-dashboard.spec.ts` KPI/结论断言；单 `analysis` 请求 |
| P72-A2 | 过滤区 1440 单行/1280 两行；`basis` 文案正确；URL 可恢复、刷新不改 URL、返回恢复期间与 basis | **通过** | E2E 过滤/URL/刷新断言 |
| P72-A3 | 每块一行元数据；异常原因进 tooltip；全页说明行 ≤8 行 | **通过** | E2E 元数据断言；T5 复核说明行 |
| P72-A4 | 12 个月趋势 + 期间对比并排（2/3 + 1/3）且分别标「12 个月合计」「等长窗口」；下钻条件正确 | **通过** | E2E 布局/文案/下钻断言 |
| P72-A5 | Top 1440 三列/1280 两列；每列前 5 + 数值；查看全部到对应报表；服务端仍 ≤10 条 | **通过** | E2E 列数/前 5/查看全部；T5 复核 |
| P72-A6 | 库龄/周转可验证画图；不可验证 120px 紧凑 + 报表入口，无空坐标轴、不补 0 | **通过（含 low 残留 R1：等高网格把周转紧凑卡拉伸至约 310px@1440）** | 120px 紧凑内容/原因/报表入口正确；页高 2246≤2400、无横滚；T5 判 low residual |
| P72-A7 | 默认按星期 7 柱 + 最忙/最静 + 已核验日说明；183 日热力可展开且 0/未知/正值档、悬停、下钻保留 | **通过** | E2E 周负载/折叠热力；`dashboard-1440-heatmap.png` |
| P72-A8 | 单据时效 4 指标 + 最长滞留 + 排除项折叠；卡高 ≤160px | **通过** | E2E 时效断言；T5 实测内容区约 159px |
| P72-A9 | 页头刷新只刷当前查询、保留缓存与筛选；页面只读无写操作 | **通过** | E2E 刷新断言；无写接口 diff |
| P72-A10 | 1440 scrollHeight ≤2,400px；1280 无页面横滚；首屏见 4 KPI + 趋势/对比开头 | **通过** | 独立重生成 metrics：1440 2246、1280 2396 且无横滚 |
| P72-A11 | 仍只有一个 `analysis` 请求；快照 `asOf/watermark` 一致；无新增 API/契约/迁移 | **通过** | 请求断言；`apps/api`/`packages/contracts` 零 diff |
| P72-A12 | 空/错/加载：可验证零值→0；不可验证→原因；失败区块重试；骨架不跳动 | **通过** | E2E 空/错/加载；T5 复核 |
| P72-A13 | admin/operator 同权只读；无新权限点；`check:copy` 无「口径/视图」开发词与「供应商」 | **通过（代码 0 命中；`allowlist` 仍有 1 条 stale「口径」告警，见 R3）** | `check:preflight` exit 0；T5 观察 |
| P72-A14 | 同步 `analysis-dashboard.spec.ts`（7 区块计数、Top 文案、`basis` 文案、KPI/周负载/折叠热力）与 `impact-map`；1440/1280 截图存 `.local/evidence/` | **通过** | 测试随 `667d27b7` 提交；截图 `.local/evidence/p7-2/` |

### 2.3 跨页/组级（P7X-A1…A6）

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| P7X-A1 | `routes.ts` 36 path / 14 hideInMenu、侧栏 20 项、报表 5 项，P7 前后零 diff；`sidebar-ia.spec.ts` 通过 | **通过** | T4/T5 实测 36/14/20/5；`sidebar-ia` 在 T4 定向 35/35 内 |
| P7X-A2 | 无新 API/契约字段/迁移/路由/侧栏/权限点/审计动作 | **通过** | T4/T5 `git diff ab5fa4b3..667d27b7` 仅 workbench/analysis/4 E2E/docs；迁移仍 057 |
| P7X-A3 | 两页均无页面横滚（1440/1280），截图与实测数字入验收记录 | **通过** | 工作台 T7 后 1440 1945、四档 overflow=0；看板 2246/2396 且无横滚 |
| P7X-A4 | 子批只做冒烟 + 定向验证；组末在 P7 候选 SHA 上跑一次完整组级 L3（主/目录分别记录），closeout 文档已在候选内、L3 后无追加提交 | **通过（R1 候选 `ab8b5e25`；R2 候选由 docs 之后重建，SHA 见任务报告；执行数字与证据按 P7G-4 只落 `.local/p7-test-ledger.md` 与 `.local/evidence/p7-l3/`，本文件不追记）** | 候选由 `master@ab5fa4b3` `--no-ff` 合并 P7 分支；子批仅 L2 |
| P7X-A5 | 失败按 P7G-5/6/7 冻结、分类、隔离并新 SHA 重做；repeat5 未用于宣称通过；FL 台账同步 | **通过（R1 失败已冻结/分类/隔离；T7 修复 `a0b334b7` 后 R2 重做完整 L3；repeat5 未用于宣称通过）** | `E2E_FLAKE_LEDGER` P7 段；`.local/p7-test-ledger.md` §L3 |
| P7X-A6 | 验收记录区分「代码完成 / 构建通过 / 浏览器验证 / 生产与实体设备未验收」，不混写 | **通过** | 本文件边界声明与 §5 |

## 3. 组级 L3（P7G）

> **一次常规组级 L3**：同一候选 SHA、同一条件（`retries=0`、`workers=1`、独立临时库、主套件 4313/5176、目录套件 4312/5175）只跑一次；主套件与目录套件**分别执行、分别记录、分别判定**，任一失败即组级 L3 未通过。失败按 P7G-5/6/7 冻结、分类、隔离，修复落新 SHA 后**重做完整组级 L3**；同 SHA 不原样重跑、`repeat5` 不覆盖首次失败。**本批最多 2 次常规 L3；R1 已用 1 次，R2 为第 2 次，失败即停止、不再自动第 3 次。**

### 3.1 组级 L3 R1 @ `ab8b5e25`（未通过，已由 T7 修复）

| 项 | 结果 |
|---|---|
| 候选 | `codex/p7-overview-pages-candidate` = `master@ab5fa4b3` + `--no-ff` merge `codex/p7-overview-pages`（T6 docs `8061f932`） |
| 完整 `npm run test` | **1018/1018 pass / fail 0 / skipped 0，exit 0**（约 55.8 分钟） |
| E2E 主套件（`retries=0`、workers=1） | **498 passed + 1 failed / 499（flaky 0、skipped 0、exit 1，约 60.1 分钟）** |
| E2E 目录套件 | **20/20 pass，exit 0**（约 6.1 分钟） |
| 失败 | `workbench-density.spec.ts:55:3`：`pageHeight ≤2000` 实测 **2012**；全量数据下车号区 6 条（95 单），`wb-vehicle-chips` `flex-wrap: wrap` + chip nowrap 换行，较孤立库 1945 增高 67px |
| 隔离 | 同 SHA 孤立库 `--grep 1440 --repeat-each=5` **5/5 passed（1945）**；4 个造车号 spec 同库 **16/16 passed（未复现，车号不足 6）** |
| 归类 | **产品（展示密度）为主**：P71-A9 在最大 6 车号数据下未满足；**测试（夹具覆盖）为辅**：density 未固定车号数据。非环境/随机 flake；`repeat5` 不覆盖首次失败 |
| 证据 | `.local/evidence/p7-l3/`（`unit-test.log`/`e2e.log`/`main.log`/`catalog.log`/`summary.json`/`main-report.json`、失败截图/error-context/trace、隔离日志）与 `.local/p7-test-ledger.md` §L3 R1 |

### 3.2 T7 修复 @ `a0b334b7`

- **产品**：`.wb-vehicles` 改为单行 flex，`.wb-vehicle-chips` `flex-wrap: nowrap` + `flex: 1` + 自身横向滚动（隐藏滚动条、页面不横滚），「查看全部」按钮固定同排右侧；仍渲染 6 chip，弹层与上限说明不变。
- **测试**：`workbench-density.spec.ts` `sample()` 固定 10 条车号响应（前 6 chip，含长车号/多状态）与 `total=95`；先复现 2012/`chipRows=2`，修复后 1945/`chipRows=1`；保留 ≤2000 断言并新增 6 chip、查看全部 95、弹层 11 条与单行断言（未放宽阈值）。
- **验证**：typecheck/build/preflight exit 0；density spec **6 passed**（45.2s）；1440 1945≤2000、`chipRows=1`、overflow=0；1280/2560/1024 overflow=0；截图 `.local/evidence/p7-1/`。未跑完整 L3（留 T8）。

### 3.3 R2 执行口径（写入候选、冻结前确定）

| 项 | 内容 |
|---|---|
| 候选 | 由 `master@ab5fa4b3` 重建 `codex/p7-overview-pages-candidate`，`--no-ff` merge `codex/p7-overview-pages`（tip 含 P7-1/P7-2 代码、T7 `a0b334b7`、4 个 P7 E2E 与 T8 closeout docs） |
| 前置 | 工作区干净（仅 `.local/` 证据）；4313/5176/4312/5175 无残留进程、`maozhi_test_*` 临时库已清理 |
| 命令 | `npm run test`；`npm run test:e2e`（主→目录，失败不短路；`retries=0`、`workers=1`） |
| 记录 | 候选 SHA、命令、主/目录各自 passed/failed/flaky、用时、失败用例与断言、归类、证据路径 |
| 落点 | `.local/p7-test-ledger.md` §L3 与 `.local/evidence/p7-l3/`（`summary.json`、`main-report.json`、`main.log`、`catalog.log`、失败截图/error-context/trace），按 P7G-4 不追记进 Git |
| 通过后 | 候选冻结；不再追加任何提交（含 docs）；不 merge/push；合并与预览需用户明确批准 |

### 3.4 R2 本轮执行结果

按 P7G-4，组级 L3 的执行数字、失败证据、隔离复现与归类结论只登记在 `.local/p7-test-ledger.md` 的 L3 段与 `.local/evidence/p7-l3/`（不进 Git）。**本文件在候选 SHA 内完成，L3 通过后不再修改；三个结论中的「L3 是否通过」以该本地台账与任务报告为准，「FL 是否关闭」以 `E2E_FLAKE_LEDGER` 为准，「是否可合并」以用户批准为准（§5）。**

## 4. 已知观察 / 残留（不阻断）

| ID | 内容 | 处理 |
|---|---|---|
| R1 | **P7-2 库存周转紧凑卡被等高网格拉伸**（T5 low）：混合验证态下 `.an-row-1-1` 默认 stretch 使不可验证的周转卡与库龄卡同高（约 310px@1440），超出 P72-5「卡高 ≤160px」字面目标；120px 紧凑内容、查看原因/报表、无空坐标轴、不补 0 均正确，页高 2246≤2400 且无横滚 | **low residual，不扩修**（队长 2026-12-09 口径）；如后续要求字面合规，建议 `.an-row-1-1 { align-items: start; }` 或 `.an-section--compact { align-self: start; }` 并重生成证据 |
| R2 | **KPI 副行重复「上期」**（T5 low）：上期为零/不可验证时显示「较上期 上期为零，无法计算」，1440/1280 均可见 | **low residual，不扩修**；后续可将 changeText 未知分支改为「为零，无法计算」/「不可验证，无法计算」并补副行文案断言 |
| R3 | `check:copy` 报 `dashboard-copy`「口径」待清理白名单 1 条（代码已零「口径」，仅 `scripts/copy/allowlist.json` stale；exit 0） | 告警级，非本批引入；文案清理批处理 |
| R4 | P7-1 W9 规格原文「无历史快照」含禁用词「快照」，实现按文案门禁改为「无历史数据，不计算环比」，原因保留在 `ⓘ` | 已按 `UX_STANDARDS` 文案门禁处理；验收按实现口径记录 |
| R5 | T3 合同 verify 声明的 `tests/e2e/analysis.spec.ts`、`dashboard.spec.ts` 不存在，实际 spec 为 `analysis-dashboard.spec.ts`（fixture 同步） | 测试路径以提交与命令为准；`impact-map` 已覆盖 `features/analysis` |
| R6 | T2/T3 只做子批冒烟 + 定向验证，未跑完整 test/E2E | 符合 P7G-2；组级 L3 覆盖全量 |
| R7 | 预览仍为 P6 树（按队长 2026-12-09 口径），未核对预览版本；P7 无迁移 | 预览重建需用户明确批准；生产与实体设备未验收 |
| R8 | **组级 L3 R1 @ `ab8b5e25` 失败**：工作台 1440 在全量 6 车号数据下 2012>2000；隔离 repeat5 5/5（1945），归产品展示密度 + 测试夹具覆盖 | **已由 T7 `a0b334b7` 修复**（单行 chip + 固定 6 车号夹具），T8 在 R2 候选重做完整 L3；不计为未关闭 flaky |

**不变量复核**：无迁移（仍 057，下一号 058 不动）；无 API/契约字段/路由/侧栏/权限点/审计动作；工作台不改库存/单据/审计写链；看板只读、不改统计口径、不新增接口；无新 UI 库/字体；两页仍各只发一个读请求。

## 5. 三个结论（分离）

1. **组级 L3 是否通过**：**R1 @ `ab8b5e25` 未通过**（单测 1018/1018；E2E 主 498/499、目录 20/20；唯一失败 1440 页高 2012>2000），已由 T7 `a0b334b7` 修复。**R2** 在重建候选 SHA 上按 P7G-3 执行第 2 次完整 L3；R2 的 SHA、命令与主/目录各自数字见 `.local/p7-test-ledger.md` §L3 R2 与 `.local/evidence/p7-l3/`（P7G-4）。**子批 L2 通过 ≠ 组级 L3 通过；R1 失败 ≠ 产品整体回归。**
2. **失败/flaky 是否可归因、是否关闭**：R1 唯一失败已按 P7G-5 冻结/分类/隔离，归 **产品展示密度（主）+ 测试夹具覆盖（辅）**，T7 已修产品布局并固定 6 车号夹具；`repeat5` 通过未用于宣称 R1 通过，R1 失败记录保留。子批无新增 FL。FL-05/09/11/13/14/19/20 等既有项状态按 `E2E_FLAKE_LEDGER` 保持，本批不关闭任何 FL。
3. **是否可合并**：**未合并、未 push**。组级 L3 通过只是硬门禁之一；合并仍需用户明确批准 + 本验收记录 + 证据边界（本地合成数据；生产/实体设备未验收）。合并后按流程更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`。

## 6. 证据清单

- 子批 L2（T4）：`.local/evidence/p7-verify/L2_VERIFICATION.md`、`.local/e2e-artifacts/report.json`、`p7-1/`（截图与 layout/metrics）、`p7-2/`（截图与 metrics）、`sidebar-ia/`；台账 `.local/test-ledger.md`。
- P7-1 实现（T2）：`.local/evidence/p7-1/` 1440/1280/1024/2560 截图与 layout JSON、trend-hover；`workbench.spec.ts`/`workbench-density.spec.ts`。
- P7-2 实现（T3）：`.local/evidence/p7-2/` 1440/1280/heatmap 截图与 `metrics.json`；`analysis-dashboard.spec.ts`/`analysis-dashboard-fixtures.ts`。
- 评审（T5）：只读评审记录；独立复跑 `analysis-dashboard.spec.ts` 6/6、重生成 metrics。
- 组级 L3 R1（T6，未通过/已冻结）：`.local/evidence/p7-l3/`（`unit-test.log`/`e2e.log`/`main.log`/`catalog.log`/`summary.json`/`main-report.json`、失败截图/error-context/trace、隔离日志）与 `.local/p7-test-ledger.md` §L3 R1。
- T7 修复（`a0b334b7`）：`.local/evidence/p7-1/` 截图与 layout JSON（1440 1945、chipRows=1、四档 overflow=0）；density spec 6/6。
- 组级 L3 R2（T8）：`.local/evidence/p7-l3/` 与 `.local/p7-test-ledger.md` §L3 R2（按 P7G-4 不进 Git）。
- 台账：`E2E_FLAKE_LEDGER.md` P7 段、`DECISION_LOG` P7 收口行、`PAGE_INVENTORY` 行 01/02、`IMPLEMENTATION_PLAN`「P7-1 + P7-2」、`P5_HANDOVER_REGISTER` §13。

# P8 验收与组级收口（入库 `/inbound` + 出库 `/outbound`）

> 批次：**P8-L 列表与预览 + P8-F 表单与基础资料 + P8-D 详情与确认 合并发布单元**（`INBOUND_OUTBOUND_LIST_REDESIGN` §14；`INBOUND_OUTBOUND_TEAM_ALIGNMENT` §6；`INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN` §6；`PAGE_REDESIGN_SPEC`「入出库列表/表单/详情 P8 最终态」；`WEB_UX_SPEC` §14.13；决策 `DECISION_LOG` P8L-*/P8F-*/P8D-*/P8A-*/P8G-*/P8C-*）。
> 分支 `codex/p8-inbound-outbound`（worktree `.local/p8-work`），起点 `master@d01b3505`（`merge: P7 release unit r2`，P6/P7 已合并、P7 已完成；预览按队长 2026-12-09 口径为 P7，P8 无迁移、未重建预览）。
> 依赖：T1 requirements（`e565fc16`）；T2 后端 API（`0b614514`，修复 `093d941c`）；T3 P8-L Web（`eac4ad6c`，修复 `f3f340d8`/`099e945f`/`e9a366a9`）；P8-F Web（`ec43040b`）；P8-D Web（`eb011ac1`/`9532557c`/`bb6bd359`，修复 `01454156`/`0e297c79`）；T10 设计理念审计（`.local/p8-visual-audit.md`，PASS）；T14 视觉复审计（PASS）；T18 独立验证 L2（pass，161/161）；T19/T21 修复；T20/T22 复核（pass）；T9 候选/组级 L3/收口（本文件）。
> 边界：区分 **代码完成 / 构建通过 / 定向验证（L2）/ 组级 L3 硬门禁 / 生产与实体设备验收**。本批只本地合成数据；生产、PDA/微信实体设备均未验收。

**当前状态：P8-L/F/D 实现、子批定向验证（L2）、独立评审与设计理念审计均完成；最终子批 HEAD `099e945f`（父 `093d941c`），含 P6+P7 累计、P8 全部代码/测试与治理文档。T9 closeout docs 入 P8 分支后，由 `master@d01b3505` 重建候选并 `--no-ff` 合并，依次完成 R1（`24ed91e4`：单测通过；E2E 主 17 条失败、目录 20/20）、R2（`9755fe51`：单测通过；E2E 主 1 条失败、目录 20/20）、R3（`2ad4cf44`：单测 1023/1024，E2E 未执行），三次均未通过；失败均为测试漂移/共享状态/环境 flake，无新增产品缺陷。R3 唯一失败为 API 单测 `p5-2-trip-date-correction`：月单生成使用 MySQL 全局命名锁 `p52:statement:*`，全量并行时与 `p5-2-statements` 同月 2026-11 冲突返回 `STATEMENT_BUSY` 409；T23 已改为写入唯一 document/statement/line 快照夹具、不占锁，原深比较断言保留，提交 `a157457c`（P8 分支 cherry-pick 为 `e309be31`）。用户批准 B：以新 SHA 重建候选并执行**第 4 次完整组级 L3**（P8G 预算例外，已登记批准原因；`retries=0`、`workers=1`、独立临时库，主/目录分别执行/记录/判定）。按 P8G-4，L3 数字/失败冻结/证据只落 `.local/p8-test-ledger.md` §L3 与 `.local/evidence/p8-l3-r4/`（不进 Git）；通过后候选冻结、不再追加任何提交（含 docs）。未合并、未 push；合并与预览重建需用户明确批准。**

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p8-inbound-outbound` / `.local/p8-work`（主工作区未改） |
| 起点 | `master@d01b3505`（P7 release unit r2 已合并，P6/P7 已完成） |
| 最终子批 HEAD | **`099e945f`**（含 P8-L `eac4ad6c` + P8-F `ec43040b` + P8-D `eb011ac1` + 各修复 + T11/T14 治理与审计 + docs） |
| P8 合并候选 | 由 `master@d01b3505` **重建** `codex/p8-inbound-outbound-candidate`，`--no-ff` 合并 `codex/p8-inbound-outbound`（tip 含 P8 全部代码、测试与 closeout docs）；候选 SHA 含 **P6+P7+P8** 累计，SHA 见任务报告与候选分支 tip |
| 迁移 | **无**（`apps/api/migrations` 最新仍 **057**；下一号 058 不动） |
| 页面计数 | **36 path / 14 hideInMenu / 20 侧栏 / 5 报表分析**（P8 前后零 diff） |
| 合并 / 推送 | **未合并、未 push**；合并与预览重建需用户另行明确批准 |
| 验收结论 | P8-L/F/D 子批验收条目成立；设计理念审计 PASS；T20/T22 复核关闭 T7/T8 findings；组级 L3 结论按 P8G-4 落 `.local` 台账与证据，三个结论见 §5 |

### 1.1 提交链

| 提交 | 内容 |
|---|---|
| `e565fc16` | T1 requirements：P8 设计落成可执行口径（列表/表单/详情、API `summary`/`statusCounts`/`batch-preview`、36/14/20/5、无迁移/新路由/写链）+ P8G 组级规则 + 计数/验收条款 |
| `0b614514` | T2 后端/契约：列表 `summary`/`statusCounts`、聚合失败降级、只读 `POST /web/lifecycle/batch-preview`、契约与 OpenAPI/ENDPOINTS |
| `eac4ad6c` | T3 P8-L Web：入出库列表默认列序/左固定、日期快捷、状态 tabs+count、全量 summary、批量栏替换结果条、双击/Space 预览、返回恢复、列设置/导出 |
| `ec43040b` | P8-F Web：入库登记、新建/编辑出库 1440/1280、分组/行号/吸底合计/唯一主操作、下拉/批次/件重/640px 抽屉/联系档案/50 行 |
| `eb011ac1` | P8-D Web：入库详情唯一吸底确认；出库详情唯一吸底开始/确认本次发货、840px 逐行发货确认、短关/更正/撤销进更多、1280 单栏 |
| `9532557c` / `bb6bd359` | P8-D 样式收口：详情布局样式收敛到组件作用域，恢复页面 CSS 并保留内联布局 |
| `23f64b4b` | T11 设计理念审计规则写入项目治理（`AGENTS`/`TEAM_TEST_GOVERNANCE` §18/`DECISION_LOG` DA/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`） |
| `01454156` | T12 修复 P8 B1：出库详情首屏重排为 摘要→商品明细/录入→本次发货→发货记录→趟次折叠；危险动作分层 |
| `f3f340d8` | T13 修复 P8 H1–H5：出库选中行统一 8% 浅底+2px 内条、结果/批量条 52px 不截断、入库页头一句话+ⓘ、条件 chips+清空、批量撤销 840px 逐单表 |
| `33f1000b` | T15 测试侧：A7 货主切换确认同步；B7d 双击改用显式 clickCount 事件（负载下 5/5，断言未放宽） |
| `0e297c79` | T12 修复：出库读态明细列宽 100→140 / 980→1100，消除 1280/1440 表头与数值重叠 |
| `e9a366a9` | T17 测试侧：入库日期快捷 presets 读取前等待 4 项渲染（旧写法 9/20 空集，修复后 repeat5 5/5、repeat20 20/20） |
| `093d941c` | T19 复核修复：batch-preview OpenAPI 去掉多余幂等头；出库 summary LEFT JOIN 零明细单计数；吨→克 BigInt 精确换算；聚合失败 logger.error（traceId/route/kind） |
| `099e945f` | T21 复核修复：状态 tab 下「全部」计数可信、入库页脚仅一行、自定义日期 Enter/失焦提交、出库 null/空状态 warning、规格对齐 |
| T9 closeout docs 提交 | 本文件 R1 口径/验收/残留/证据 + `DECISION_LOG` P8C、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`P5_HANDOVER_REGISTER`、`PAGE_INVENTORY`、`E2E_FLAKE_LEDGER` 回写、`AGENTS`/`TEAM_TEST_GOVERNANCE` P8 段 |
| 候选 R1 合并提交 | `merge: P8 release unit（--no-ff）`，父 = `master@d01b3505` + P8 分支 tip（含代码、测试与 closeout docs）→ `24ed91e4`；**L3 R1 未通过，已冻结** |
| `358f772d` | T9 L3 R1 后的测试对齐（仅 `tests/e2e/`，10 files +46/−28）：P8 摘要 4 项、表单分组标题、状态 tabs、发货明细宽度 1100/140、入库页脚、列表 mock 的 summary/statusCounts、切换货主确认、车号 match=exact 提示查询、`pageSize` 超 200 分页、菜单关闭后焦点断言；断言未放宽 |
| 候选 R2 合并提交 | 由 `master@d01b3505` 重建 `codex/p8-inbound-outbound-candidate-r2`，`--no-ff` 合并 P8 分支（含 `358f772d` 与 docs）；R2 SHA 见任务报告与候选分支 tip |
| `a550701c` | T9 L3 R2 后的测试夹具修正（仅 `tests/e2e/p5-2-owner-statements.spec.ts` +2）：打开货主选择器后键入夹具名称，用组件自带搜索定位（避免全量累计 owner 超出首屏/虚拟列表底部未渲染）；断言未放宽 |
| 候选 R3 合并提交 | 由 `master@d01b3505` 重建 `codex/p8-inbound-outbound-candidate-r3`，`--no-ff` 合并 P8 分支（含 `a550701c` 与 docs）；R3 SHA 见任务报告与候选分支 tip |
| `a157457c` → `e309be31` | T23 修复 R3 单测共享状态：`p5-2-trip-date-correction` 改为写入唯一 document/statement/line 快照夹具，不再调用月单生成接口、不占全局命名锁；原 statementBefore/After 深比较断言保留；P8 分支 cherry-pick 为 `e309be31` |
| 候选 R4 合并提交 | 由 `master@d01b3505` 重建 `codex/p8-inbound-outbound-candidate-r4`，`--no-ff` 合并 P8 分支（含 `e309be31` 与 docs）；R4 SHA 见任务报告与候选分支 tip |

### 1.2 交付内容

**P8-L `/inbound`、`/outbound` 列表与快速预览（只重做既有页面，不新增路由/写链）**

- 保留细列与左右冻结；默认列序 **勾选 → 序号（48px）→ 单号** 三者连续左固定，登记/建单时间前置、车号/车牌默认可见、状态/操作右固定；列显隐/拖宽/重排/排序/服务端偏好/导出保留。
- 日期列全程 `YYYY-MM-DD HH:mm`；`RangePicker` + 今天/昨天/本周/本月 presets（点击即查）；自定义范围与单端日期经 Enter/失焦/查询提交。
- 状态 tabs + `statusCounts`（入库 5 tab、出库 7 tab；未识别/空状态为独立 warning 入口 `statusMissing=1`，不并入 tab，也不并入 `unknownStatusCount`）。
- 结果条显示全量 `summary`（加载/失败显示 `—`）；入库页脚只保留「本页合计」一行（`tfoot tr=1`）；1280 用包数紧凑口径，页面零横滚、表内横滚。
- 选中时批量栏**原地替换**结果条（52px、零位移、8% 主色浅底 + 首格 2px 内条）；批量导出沿用既有 ExportPanel；批量撤销改为一次只读 `batch-preview`，840px 弹窗逐单表（单号/状态/数量/原业务日/撤销资格）；清空恢复结果条。
- 双击/`Space` 打开 720px 只读快速预览（仅 GET、footer 只导航并带 `listReturn`、Esc 回原行）；Enter/单号进详情；返回恢复筛选/页码/滚动/选中；列表零库存写入、无确认/发货入口。

**P8-F 入库登记、新建/编辑出库表单与基础资料交互**

- 1440 三列 / 1280 两列；分组、行号、吸底合计 + 唯一主操作；草稿恢复/提交锁/未保存离开保护/行内错误。
- 商品按 owner 过滤、未选货主禁用；切货主/商品/计量模式先确认且取消不丢输入；批次空态新建并自动选中；件重弹窗 100g 精度；640px 新建抽屉保存后自动选中/回焦；联系档案单抽屉；删除/复制行；最多 50 行。

**P8-D 入库/出库详情与发货确认**

- 入库详情唯一吸底「核对并确认入库」、无空卡/重复确认；摘要一行六项。
- 出库详情唯一吸底「开始本次发货」→「确认本次发货」，「完成发货」仅待发=0；短关/数量更正/撤销-作废进「更多」并各自二次确认；首屏为 摘要→商品明细/录入→本次发货→发货记录→趟次折叠；1280/1440 单栏零横滚。
- 发货确认 840px 逐行（待发/本次实发/差异/溢发原因/本趟未装行）、footer 固定、不可遮罩关闭、提交锁、同键重试、409 保留输入；确认/发货仍是唯一库存写入点。

**API / 契约（只增列表聚合与只读预览，不改写入语义）**

- 入库/出库列表 `summary`：当前查询全量（入库 documents/packages/weightGrams；出库 documents/planned/actual/remaining），与 items 同一只读事务/快照；出库待发对短关/撤销/作废置 0；`documents` 与列表 total 同口径（零 live 明细单也计入）。
- `statusCounts`：其他条件不变、排除 status/quickStatus/statusMissing facet，按原始 status GROUP BY；出库 `unknownStatusCount=status IS NULL`。
- 聚合失败降级：`summary:null`/`statusCounts:null` + ≤120 字中文 `summaryReason`，行照常返回；`logger.error` 记录 event/traceId/route/kind。
- 只读 `POST /web/lifecycle/batch-preview`（web+admin，1–50 去重；路由注册在 web-lists，复用 document-lifecycle 只读预览判定）：一次返回逐单 `allowed/token/packages/weightGrams/originalEffectiveDates/blockers`；单号不存在项级 `allowed=false` + 中文原因，不整体 404；token 与单查 lifecycle 一致；`batch-reverse` 逐单事务/幂等/部分成功语义未改。
- 契约：`webInboundSummarySchema`/`webOutboundSummarySchema`/`webStatusCountsSchema`、列表 summary/statusCounts/unknownStatusCount/summaryReason、`batchPreviewCommandSchema`/`batchPreviewResponseSchema`；OpenAPI/ENDPOINTS 已重生成。

**边界与不变量**

- 无迁移（057 不动、058 未建）；无页面路由（含隐藏）/侧栏/权限点新增；`routes.ts`/`sidebar-menu` 相对 `d01b3505` 零 diff；无库存写链/确认口径/审计动作变化；读接口零写入；无新 UI 库/字体。

## 2. 验收结果

> 证据来源：T3/P8-F/P8-D 定向 E2E 与截图、T18 子批独立验证 L2（`check:preflight`/build exit 0；P8 API 5/5；合同 E2E 8/8；定向 44 spec **161/161** `retries=0`；边界 36/14/20/5）、T20/T22 独立复核（pass）、T14 设计理念审计（PASS）。均属 **L2 范围 + 子批评审/审计**，不构成组级 L3。

### 2.1 P8-L 列表与预览

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| P8L-A1 | 细列不合并；默认 勾选→序号(48px)→单号 连续左固定；时间列完整年份；列显隐/拖宽/重排/排序/偏好/导出保留 | **通过** | `inbound-list`/`outbound-list`/列设置 E2E；T18 定向 161/161 |
| P8L-A2 | 日期 presets 点击即查；自定义/单端 Enter/失焦提交；状态 tabs+count；未识别独立 warning 且不混入 tab/unknown | **通过（V4 竞态为测试侧修复 `e9a366a9`）** | 列表 E2E + V4 repeat5 5/5、repeat20 20/20 |
| P8L-A3 | 结果条全量 summary（失败 `—`）；状态 tab 下「全部」计数可信；入库页脚仅一行 | **通过（T21 `099e945f`）** | P8 API 5/5；tab 改关键词回归；`tfoot tr=1` |
| P8L-A4 | 选中批量栏原地替换结果条 52px、零位移、8% 浅底 + 2px 内条；批量导出沿用 ExportPanel；批量撤销一次 batch-preview + 840px 逐单表；清空恢复 | **通过（T13 `f3f340d8`）** | `inbound-list`/`outbound-list` 选中/批量断言；canvas 验色 |
| P8L-A5 | 双击/Space 720px 只读预览（仅 GET、footer 带 listReturn、Esc 回原行）；Enter/单号详情；返回恢复筛选/页码/滚动/选中 | **通过（B7d 测试侧修复 `33f1000b`）** | 预览 spec；T18 定向轮；B7d 安静/负载 5/5 |
| P8L-A6 | 1280 页面零横滚、表内横滚；空/错/加载保留 tabs；列表零库存写入、无确认/发货入口 | **通过** | 1280 截图与 overflow 断言；只读 API 探针 |
| P8L-A7 | `summary`/`statusCounts` 为当前查询全量、facet 排除正确、聚合失败行照常 + 中文 reason、logger 记录 | **通过（T19 `093d941c`）** | `p8-list-facets` 3/3；降级 mock logger 断言 |
| P8L-A8 | 无页面路由/侧栏/权限新增；计数 36/14/20/5；无迁移；`routes.ts` 零 diff | **通过** | T18 边界复核；迁移 057 |

### 2.2 P8-F 表单

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| P8F-A1 | 入库登记/新建/编辑出库 1440 三列、1280 两列；分组/行号/吸底合计/唯一主操作；双宽截图 | **通过** | 表单 E2E 与 1440/1280 截图 |
| P8F-A2 | 草稿恢复、提交锁、未保存离开、行内错误、失败保留输入 | **通过** | 表单 E2E |
| P8F-A3 | 商品按 owner 过滤、未选货主禁用；切货主/商品/计量模式确认，取消不丢输入 | **通过（A7 同步确认流程 `33f1000b`）** | `p5-0-ledger-ui` A7 + 表单 spec |
| P8F-A4 | 批次空态新建并自动选中；件重 100g；640px 新建抽屉保存后自动选中/回焦；联系档案单抽屉；删除/复制行；最多 50 行 | **通过** | 表单/下拉 E2E；件重弹窗断言 |

### 2.3 P8-D 详情与发货确认

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| P8D-A1 | 入库详情唯一吸底「核对并确认入库」、无空卡/重复确认、摘要六项 | **通过** | 入库详情 E2E |
| P8D-A2 | 出库详情首屏顺序与唯一吸底；短关/数量更正/撤销进更多并二次确认 | **通过（B1 `01454156`）** | 出库详情 E2E；T14 复核 |
| P8D-A3 | 840px 逐行发货确认、四合计、差异/溢发原因、提交锁/同键重试/409 保留输入；确认仍是唯一库存写入点 | **通过** | `outbound-shipping-confirm`/`shipment-ui`；T18 |
| P8D-A4 | 两页 1440/1280、1280 单栏且无页面横滚；读态明细列宽不重叠 | **通过（`0e297c79`）** | 1440/1280 截图；E2E 无横滚 |

### 2.4 跨页/组级

| # | 验收点 | 结果 | 证据摘要 |
|---|---|---|---|
| P8X-A1 | 计数 **36 path / 14 hideInMenu / 20 侧栏 / 5 报表**，P8 前后零 diff | **通过** | T18 实测；T20/T22 复核 |
| P8X-A2 | 无迁移（057）、无页面路由/侧栏/权限点/写链/确认口径变化；API 只增列表聚合与只读 batch-preview | **通过** | `apps/web/config`/`sidebar-menu`/`auth`/`migrations` 相对 `d01b3505` 无 diff |
| P8X-A3 | 设计理念审计：12 张参考图逐图 aligned/acceptable deviation，无 blocker/high/principle gap；B1/B2/H1–H5 关闭 | **通过（T14 PASS）** | `.local/p8-visual-audit.md`；`.local/evidence/p8-visual/` 12 张 |
| P8X-A4 | 独立验证 L2 通过：preflight/build exit 0；P8 API 5/5；合同 E2E 8/8；定向 44 spec **161/161** | **通过（T18）** | `.local/p8-l2-verification-r3.md` |
| P8X-A5 | 两轮独立复核关闭 T7/T8 findings：batch-preview OpenAPI、零明细单 documents、BigInt 吨→克、logger；全部 tab 计数、页脚、日期提交、null 状态 warning、规格对齐 | **通过（T20/T22 pass）** | T19 `093d941c`、T21 `099e945f`；`.local/p8-t22-web-review-r2.md` |
| P8X-A6 | 子批只做冒烟 + 定向验证；组末在 P8 候选 SHA 上跑一次完整组级 L3（主/目录分别记录），closeout 文档已在候选内、L3 后无追加提交 | **执行中（T9）** | 候选由 `master@d01b3505` `--no-ff` 合并 P8 分支；子批未跑完整 test/E2E |

## 3. 组级 L3（P8G）

> **一次常规组级 L3**：同一候选 SHA、同一条件（`retries=0`、`workers=1`、独立临时库、主套件 4313/5176、目录套件 4312/5175）只跑一次；主套件与目录套件**分别执行、分别记录、分别判定**，任一失败即组级 L3 未通过。失败按 P8G-6/7/8 冻结、分类、隔离，修复落新 SHA 后**重做完整组级 L3**；同 SHA 不原样重跑、`repeat5` 不覆盖首次失败。

### 3.1 候选与执行口径

| 项 | 内容 |
|---|---|
| 候选 | 由 `master@d01b3505` 重建 `codex/p8-inbound-outbound-candidate`，`--no-ff` merge `codex/p8-inbound-outbound`（tip 含 P8 全部代码/测试与 T9 closeout docs） |
| 候选必含 | **P6+P7+P8 累计代码**、迁移 057（不再新增）、页面计数 36/14/20/5、三卡最新 head、全部 closeout docs |
| 前置 | 工作区干净（仅 `.local/` 证据）；4313/5176/4312/5175 无残留进程、`maozhi_test_*` 临时库已清理 |
| 命令 | `npm run test`；`npm run test:e2e`（主→目录，失败不短路；`retries=0`、`workers=1`） |
| 记录 | 候选 SHA、命令、主/目录各自 passed/failed/flaky、用时、失败用例与断言、归类、证据路径 |
| 落点 | `.local/p8-test-ledger.md` §L3 与 `.local/evidence/p8-l3/`（`summary.json`、`main-report.json`、`main.log`、`catalog.log`、失败截图/error-context/trace），按 P8G-4 不追记进 Git |
| 通过后 | 候选冻结；不再追加任何提交（含 docs）；不 merge/push；合并与预览需用户明确批准 |
| 失败处理 | 冻结证据 → 分类 产品/测试/环境/共享状态（归不进写「不可归因」，不可合并）→ 缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；修复落新提交后在新 SHA 重做**完整** L3；同 SHA 不反复全量 |

### 3.2 本轮执行结果

- **R1 @ `24ed91e4`：未通过。** 完整单测通过；E2E 主套件有 17 条失败、目录套件 20/20；失败已冻结 `.local/evidence/p8-l3/`。隔离与归类：15 条为**测试漂移**（P8 已按规格改变摘要项数、分组标题、状态 tabs、发货明细列宽、列表页脚与 mock 响应字段、切货主二次确认、车号即时 match=exact 提示、列表量超 200 等，旧 spec 未同步），2 条为既有 **FL-05**（inbound-list-toolbar 焦点）与 **FL-09**（list-ux-a-resize 长任务 51–60ms）；无新增产品缺陷。测试对齐落 `358f772d`（仅 `tests/e2e/`，断言未删/未放宽）。
- **R2**：候选由 `master@d01b3505` 重建并 `--no-ff` 合并 P8 分支 tip（含 `358f772d`），按 P8G-4 重做**完整** test + 完整 E2E（主/目录分别，`retries=0`、`workers=1`）。R2 数字、失败冻结与证据只落 `.local/p8-test-ledger.md` §L3 与 `.local/evidence/p8-l3/`（不进 Git）。
- **R2 @ `9755fe51`：未通过。** 完整单测通过；E2E 主套件 1 条失败、目录 20/20。唯一失败 `p5-2-owner-statements:445`（停用货主显式筛选）：全量累计 owner 超过 owner 目录 `pageSize=200`，新建夹具不在虚拟列表可见候选；属测试数据量/共享状态，非 P8 产品回归。测试夹具改用选择器自带搜索定位（`a550701c`），重建候选 R3 做第 3 次完整 L3（T9 合同失败处理；已向队长报备）。
- **R3 @ `2ad4cf44`：未通过。** 单测 1023/1024；唯一失败 `apps/api/tests/p5-2-trip-date-correction.test.ts:126`（期望 200 得 409 Conflict）；该文件单独运行 3/3 通过。根因：月单生成使用 MySQL 全局命名锁 `p52:statement:*`（跨测试库共享），全量并行时 `p5-2-statements` 同月 2026-11 持锁 → `STATEMENT_BUSY`。T23 改为唯一快照夹具（`a157457c`）、不占锁，原深比较断言保留；单测已失败故 E2E 未执行，L3 未通过。
- **R4（用户批准 B）：** 由 `master@d01b3505` 重建候选并 `--no-ff` 合并 P8 分支（含 `e309be31` 与 docs），执行第 4 次完整 L3。**批准原因**：R3 唯一失败为跨测试库全局锁冲突、已用测试夹具隔离修复（非产品改动），用户明确批准本次 L3；R4 失败不再自动第 5 次。R4 数字/证据只落 `.local/p8-test-ledger.md` §L3 与 `.local/evidence/p8-l3-r4/`。

**本文件在候选 SHA 内完成，R4 通过后不再修改；三个结论中的「R4 是否通过」以该本地台账与任务报告为准，「FL 是否关闭」以 `E2E_FLAKE_LEDGER` 为准，「是否可合并」以用户批准为准（§5）。**

## 4. 已知观察 / 残留（不阻断）

| ID | 内容 | 处理 |
|---|---|---|
| R1 | **1280 列表部分数量列需表内横滚**（T14 acceptable deviation）：页面零横滚、表内横滚，首屏关键列可见 | 记录为 acceptable deviation；不在本批做列宽/列合并返工 |
| R2 | **件重弹窗标题缺行/商品上下文**（T14 acceptable deviation）：标题只有动作，依赖表内行上下文 | 后续 UI 清理批补充上下文；不影响录入与校验 |
| R3 | **快速预览缺状态标签/最近 3 条操作**（T14 acceptable deviation）：预览只读关键字段，完整信息走详情 | 已在 `PAGE_REDESIGN_SPEC` 标注后续 UI 清理（P8W-6） |
| R4 | **创建抽屉缺「保存后自动选用」副标题**（T14 acceptable deviation）：程序行为已自动选中/回焦 | 文案增强留后续；不阻断 |
| R5 | **入库详情单栏、表单两层明细行、出库两行数量行高约 56**（T14 acceptable deviation）：1280 可读、无横滚 | 记录，不扩修 |
| R6 | **`WEB_FINAL §4.2` 1280 单列与 P8 两列表单文档冲突**（T14 observation）：实现按 P8 合同两列 | 文档口径以 P8 合同/`PAGE_REDESIGN_SPEC` 为准；后续全页面验收统一 |
| R7 | **状态筛选下补取「全部」total 的 facet 请求独立失败**时 UI 回退 `statusCounts` 求和（不含 null 状态）（T22 low observation） | 与主查询同端点，概率低；后续可硬化失败显示 `—`，不构成 blocker/high/medium |
| R8 | **`outbound-object.spec` 几何断言仍以旧 trip-section 为锚**，趟次下移后 foot/actions 变负值（T12 建议） | 仍 pass 但意义减弱；建议后续测试维护批改为以明细区为锚 |
| R9 | **B7d 双击负载 flaky**（T15）：产品双击窗口 ≤500ms，CPU 负载下 Playwright 两次 click 往返超窗，识别为两次单击；测试侧改显式 clickCount 事件后安静/负载各 5/5 | 归类环境/测试输入；正式台账已登记 B7d 行，组级 L3 若复现则重开 |
| R10 | **V4 日期快捷 presets 读取竞态**（T17）：旧写法点击后立即读取 9/20 空集；等待 4 项渲染后 repeat5 5/5、repeat20 20/20 | 测试侧已消除；正式台账已登记 V4 行 |
| R11 | **FL-09 `list-ux-a-resize` 长任务 51–58ms**：既有环境/性能项 | 保持 OPEN，不因本批关闭/改阈值；组级 L3 如复现按既有台账处理 |
| R12 | 预览仍为 P7 树（按队长 2026-12-09 口径）；P8 无迁移，未重建预览 | 预览重建需用户明确批准；生产与实体设备未验收 |
| R13 | P8 子批未跑完整 test/E2E | 符合 P8G-2；组级 L3 覆盖全量 |
| R14 | **组级 L3 R1 的 17 条失败均为测试漂移或既有 FL**：P8 规格变更后旧全量 spec 未同步（摘要项数、表单分组、状态 tabs、发货明细列宽、列表页脚、mock 字段、切货主确认、车号即时提示、列表量>200），无产品缺陷；FL-05/FL-09 保持 OPEN | 测试对齐 `358f772d`；R2 完整 L3 复核；FL 台账见 `E2E_FLAKE_LEDGER` P8 段 |
| R15 | **组级 L3 R2 唯一失败为 p5-2 停用货主筛选**：全量累计 owner 超出 owner 目录首屏/虚拟列表，新建夹具未渲染；属测试数据量/共享状态，非 P8 产品回归；owner 目录首屏上限为既有实现 | 测试夹具改用选择器搜索 `a550701c`；R3 完整 L3 复核 |
| R16 | **组级 L3 R3 唯一失败为 API 单测 p5-2-trip-date-correction**：月单生成 MySQL 全局命名锁与并行 `p5-2-statements` 同月冲突返回 409；单独 3/3 通过，非 P8 产品回归 | T23 快照夹具 `a157457c`/`e309be31`；R4 完整 L3 复核（用户批准第 4 次） |

**不变量复核**：无迁移（仍 057）；无页面路由（含隐藏）/侧栏/权限点/审计动作；列表/预览零库存写入，确认/发货仍唯一写入点；无新 UI 库/字体；`routes.ts`/`sidebar-menu` 零 diff。

## 5. 三个结论（分离）

1. **组级 L3 是否通过**：R1 @ `24ed91e4` **未通过**（测试漂移 + FL-05/FL-09，修复 `358f772d`）；R2 @ `9755fe51` **未通过**（p5-2 owner 目录首屏/共享状态，修复 `a550701c`）；R3 @ `2ad4cf44` **未通过**（单测 1023/1024，p5-2 全局锁 409，E2E 未执行，T23 修复 `a157457c`/`e309be31`）；R4 经用户批准执行第 4 次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别）。**R4 结果见 `.local/p8-test-ledger.md` §L3 与 `.local/evidence/p8-l3-r4/`，以及任务报告。子批 L2 通过 ≠ 组级 L3 通过。**
2. **失败/flaky 是否可归因、是否关闭**：本批子批无新增未归因失败；B7d（环境/测试输入）与 V4（测试异步读取竞态）均在测试侧修复并登记 `E2E_FLAKE_LEDGER` P8 段；FL-09 保持 OPEN。组级 L3 若有失败，按 P8G-6 冻结/分类/隔离并登记；`repeat5` 通过不覆盖首次失败。**L3 通过 ≠ FL 关闭。**
3. **是否可合并**：**未合并、未 push**。组级 L3 通过只是硬门禁之一；合并仍需用户明确批准 + 本验收记录 + 证据边界（本地合成数据；生产/实体设备未验收）。合并后按流程更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS` 与预览。

## 6. 证据清单

- 子批实现证据：P8-L `eac4ad6c`/`f3f340d8`、P8-F `ec43040b`、P8-D `eb011ac1`/`01454156`/`0e297c79`；列表/表单/详情/发货确认 E2E 与 1440/1280 截图（`.local/evidence/p8-list/`、`.local/evidence/inbound-outbound-redesign/`）。
- 设计理念审计（T10/T14）：`.local/p8-visual-audit.md`；`.local/evidence/p8-visual/` 12 张（列设置、快速预览、下拉、创建抽屉、件重弹窗各 1440/1280）；批量撤销用 `.local/evidence/p8-list/inbound-batch-modal-{1440,1280}.png`。
- 独立验证 L2（T18）：`.local/p8-l2-verification-r3.md`；`.local/evidence/p8-l2-verify-r3/`（preflight/build/API/合同/44-spec 定向轮/V4 repeat5 + `visual/` 21 张）。
- 复核（T20/T22）：T20 复核 `093d941c` verdict=pass；T22 复核 `099e945f` verdict=pass，报告 `.local/p8-t22-web-review-r2.md`。
- Flaky：`.local/p8-fl-ledger.md`（B7d）；`docs/E2E_FLAKE_LEDGER.md` P8 段（B7d/V4 行）。
- 组级 L3（T9）：`.local/p8-test-ledger.md` §L3 与 `.local/evidence/p8-l3/`（按 P8G-4 不进 Git）。
- 台账/指针：`DECISION_LOG` P8C 收口行、`PAGE_INVENTORY` P8 行、`IMPLEMENTATION_PLAN`「P8 入库/出库页面 v3」、`PRODUCT_MASTER` §7、`P5_HANDOVER_REGISTER` §14。

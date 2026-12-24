# 浮层审查整改批（OVR）最终验收记录

- **日期/角色**：2026-12-24，O7 docs-only 收口（overlay-requirements，t28）。**只追加/只登记，不改代码/测试/迁移/配置。**
- **分支/代码 HEAD**：`codex/kubai-scrollbars` @ `d1c5a3893203336a836bf72ba29645a9eb339537`（父 `ea64e589`）；`master`/`origin/master` 仍 `0d981c2e`（R2 本地合并；未 merge/push）。
- **最终候选**：**本 O7 docs-only 提交** = 滚动条批（t1 `7cf0be43` + t11 `2e65da13`）+ 浮层批全部代码（`d1c5a389`）+ O0 docs（`65662639`）+ 本节/O7 收尾 docs；**实际最终候选 SHA 由回传与 `.local/overlay-rectification/OVR-FINAL-CLOSE-OUT.md` 登记**。代码 HEAD 保持 `d1c5a389`。
- **结论边界**：核心与后段实现、独立验证/复验、独立评审/设计审计均完成且 PASS；**最终 L3 尚未执行**，本文件**不宣称完整 L3 通过、不宣称 FL 关闭、不宣称可合并**。本批无 merge/push/预览/服务器授权；外部未跟踪 `docs/BILLING_REDESIGN_DELIVERY_PLAN.md` 全程未触碰。
- **规范依据**：`docs/DECISION_LOG.md` OVR-0…OVR-12 + OVR-FINAL-1…8 + KSR-1…4；`docs/WEB_UX_SPEC.md` OVR 交互补充/最终实现口径；`docs/UI_CONSISTENCY_ACCEPTANCE.md` OVR 增量矩阵/最终验收；`docs/IMPLEMENTATION_PLAN.md` 本批节；`.local/overlay-rectification/{AUDIT-SOURCE.md,OVERLAY-SCOPE.md,T2-REPAIR-CRITERIA.md}`。

## 1. 最终纳入清单（O7 冻结，首次最终 L3 前）

- **核心必做（全部完成）**：P0-1…P0-9、A1–A5、A18。
- **同批后段（全部完成，未裁剪）**：A7、A11、A13、A15、A16、A19–A28。其中 **A28 已随 O2 核心的 P0-9 视图菜单收敛实现**（O2 `24030594`），其余后段见 §3。
- **保持不改（实跑 diff 为空）**：A6 `outbound/draft-conflict.tsx`、A8 `stock/customer-image.tsx`、A9 `stock/workspace.tsx`（保持项对应部分）、A10 `stock/bucket-switch/run-detail-modal.tsx`、A12 `accounting-periods/close-period-modal.tsx`、A14 `analysis/weekday-section.tsx`、A29 `work-list/items-table.tsx`；默认保持：短表单 Drawer（`accounts/create-account-drawer.tsx` 仍 Drawer；`print-config/alias-drawer.tsx`、`stock/rough-location/drawer.tsx`、`date-corrections/drawer.tsx`、`stocktake/discovery-drawer.tsx` 等）、可逆单行 Popconfirm、只读核对 Modal、`print/job-progress`、`statements/print.tsx:17`、`CompactViews` Popover、报表“统计方式” Popover、`DocumentLifecycle` 抽屉、`statements/coverage`、`analysis` 常规只读弹窗、`apps/miniapp`/`apps/pda` 原生弹窗；`cycle-count/advanced-filters.tsx` 仍纯筛选零改。
- **归属已执行**：A19→O1、A21→O3（仅 `scan-workbench/footer.tsx`；O4 scan-workbench 其余 11 文件不含 footer）、A24→O4；A20→O3、A22/A23/A25/A26/A27→O4、A28→O2、A11→O1、A13/A15/A16→O4、A7→O3；P0-6 按域（billing→O1 / outbound·stock·cycle→O3 / statements·accounting-periods·accounts→O4）；P0-8→O1；P0-9 print trigger→O1、view→O2；P0-7 共享包装 O2 建，O1/O3/O4 复用并依赖。冻结时间：2026-12-24（O7，Asia/Shanghai）；冻结后不增删。

## 2. 提交链（`0d981c2e` 起）

| 序 | SHA | 角色/内容 |
|---|---|---|
| 0 | `0d981c2e` | `master`/origin（R2 本地合并；本批未动） |
| 1 | `7cf0be43` | 滚动条 t1：共享 `ScrollbarOverlayController` + `scrollbar.css` KSR-1…3 |
| 2 | `2e65da13` | 滚动条 t11 修复：V-01 forced-colors 首屏固定列表头/表体 15px 对齐 + V-02 清让只补 padding<16（5 文件） |
| 3 | `65662639` | O0 docs-only：OVR-0…12 + WEB_UX_SPEC/验收矩阵/实现计划 + 滚动条 KSR-4 收口补记（4 docs） |
| 4 | `24030594` | O2：P0-2/P0-9 视图/A28 + `HintTooltip` 共享包装（11 文件） |
| 5 | `42a0708f` | O1：P0-1、P0-4、P0-6 billing、P0-7 域内、P0-8、P0-9 print trigger（25 文件） |
| 6 | `4bee7f0f` | O4：P0-6 statements/accounting-periods/accounts + P0-7 域内（21 文件） |
| 7 | `76525c48` | O3：P0-3/P0-5/P0-6 outbound/stock/cycle + A1–A5 + A18 + P0-7 域内（41 文件） |
| 8 | `d06f284f` | t13：隐藏态 hit-zone 拦截弹层修复（4 文件；t14 独立复验 PASS） |
| 9 | `c201dc74` | t9 O-Tests 核心同步（18 文件测试/映射，产品零 diff） |
| 10 | `86e6d597` | O1b 后段：A19 billing 三处行内 Popconfirm + A11 `InvoiceCorrectDrawer` 720 Drawer（7 文件） |
| 11 | `ada854f2` | O3b 后段：A7 880 Drawer + A20 Popconfirm + A21 footer.tsx Popconfirm（5 文件） |
| 12 | `1a0d3caf` | t17 修复：F-01/F-02 HintTooltip 模型（4 文件） |
| 13 | `24748e7b` | O4b 后段：A13/A15/A16 Drawer + A22–A27 Popconfirm（11 文件） |
| 14 | `1f0d86ee` | t21 O-Tests-P 后段同步（12 文件测试/映射，产品零 diff） |
| 15 | `ea64e589` | t24 修复 F-O5B-01：A19 三处回焦 + overlay-o1b 测试/spec（5 文件） |
| 16 | `d1c5a389` | t26 修复 F-O5B-02：overlay-o1b.spec 补 impact-map + 合法 mock envelope/refetch 断言（2 文件） |
| 17 | **本 O7 docs-only 提交** | 最终收口 docs：本节、DECISION_LOG、IMPLEMENTATION_PLAN、UI_CONSISTENCY_ACCEPTANCE、WEB_UX_SPEC、BILLING_SPEC、BILLING_ACCEPTANCE、PAGE_INVENTORY |

- 代码候选中滚动条批收口 `2e65da13`（t2 FAIL→t10 gate→t11→t12 PASS→t3 PASS）；OVR 自 `65662639` 起至 `d1c5a389`：`2e65da13..d1c5a389` 共 **146 文件 +7071/−1241**（含 O0 docs 4；实现+测试 `65662639..d1c5a389` 142 文件 +6891/−1240）；滚动条+浮层累计 `0d981c2e..d1c5a389` **156 文件 +9906/−1515**（O7 docs 追加前）。后段 `c201dc74..d1c5a389` 40 文件 +2619/−382。无越界/夹带（逐提交写域见 `review-post.md` §1、`review-core.md` §1、`verify-core.md` §1）。

## 3. 验证/评审结果台账（全部为定向/L0/build/独立验证，不等于完整 L3）

| 轮次 | 对象/HEAD | 执行者 | 结果与关键数字 | 证据 |
|---|---|---|---|---|
| 滚动条 t2 | `7cf0be43` | scrollbar-verify | **FAIL**：V-01 medium forced-colors 首屏 fixed-end 表头/表体 15px 错位；V-02 low drawer 清让覆盖 24px；其余功能/回归通过 | `.local/scrollbar-overlay/verify.md` |
| 滚动条 t10 | — | overlay-requirements | requirements gate **PASS**（修复口径） | `.local/overlay-rectification/T2-REPAIR-CRITERIA.md` |
| 滚动条 t11 | `2e65da13` | scrollbar-web | 修复 V-01/V-02：preflight/build exit0、Web 单测 21/21、headed scrollbar-overlay 11/11、b6b+list-status 8/8 | `.local/overlay-rectification/t11/` |
| 滚动条 t12 | `2e65da13` | scrollbar-verify | **PASS**：V-01/V-02 关闭；forced-colors 首屏 1440/1280 probe/native=15、scrollbarCells=1、dx=0、overlay display:none；正常模式 1184/1168、scrollWidth2196、表高440/308、padding0、dx0；/audit drawer 四边24/内容宽672/hits=[]；单测21/21、headed11/11、b6b+list-status8/8、独立 r2 6/6、隔离 p24 1/1 | `.local/scrollbar-overlay/verify-r2.md`、`.local/evidence/scrollbar-overlay/r2/` |
| 滚动条 t3 | `2e65da13` | scrollbar-reviewer | **PASS**：设计 aligned、无 principle gap、无 needs_revision；V-01/V-02 CLOSED；preflight exit0、Web 单测21/21 | `.local/scrollbar-overlay/review.md` |
| O2/O1/O4/O3 | `24030594`/`42a0708f`/`4bee7f0f`/`76525c48` | 实现方 | 各自 preflight/build/单测/定向 E2E 通过；交付报告在 `.local/overlay-rectification/o1–o4/` | `.local/overlay-rectification/o{1,2,3,4}/report.md` |
| t13/t14 | `d06f284f` | scrollbar-web / scrollbar-verify | t9 首轮真实失败暴露 **hit-zone 产品缺陷**（默认 headless/When scrolling 隐藏态 `.ant-table-body` 横向 hit zone 拦截视图菜单「删除」Popconfirm）；t13 修复隐藏态 pointer-events none + 近边检测跳过交互/弹层 + `overlapsFloatingLayer` 让位；t14 独立复验 **PASS**（headless 7/7、headed 26/26、scrollbar 单测 12/12、b6b/list-status 等通过） | `.local/overlay-rectification/t13/report.md`、`.local/scrollbar-overlay/verify-hitbox.md` |
| t9 O-Tests 核心 | `c201dc74` | overlay-tests | 18 文件（billing/reports-p20 单测 + 15 既有 E2E + impact-map），产品零 diff；新增行 0 处 sleep/force/retry/fixme/skip/only；旧断言等价/更强替换；O5 独立复跑 111/111 | `.local/overlay-rectification/tests/OLD-NEW-SYNC.md`、`o5/t9-test-diff.patch` |
| **O5 t15 核心** | `c201dc74` | scrollbar-verify | **PASS**：核心 P0-1…P0-9/A1–A5/A18 逐项 PASS、无未关闭 blocker/high/medium；preflight exit0、build exit0；相关 Web 单测 **101/101**、相关既有 **128/128**、reports-p20 诊断 stub **12/12**（plain exit1 既有 umi Link 环境）、headed 独立场景 2/2、E2E **111/111**（14 headed overlay + 48 + 26 + 18 + 3 + 2）；headed/浏览器独立验证见 §4 | `.local/overlay-rectification/verify-core.md`、`o5/`、`.local/evidence/overlay-rectification/o5/` |
| **O6 t16 核心** | `c201dc74` | scrollbar-reviewer | **PASS**：VERDICT pass、无 blocker/high/medium；设计 aligned、无 principle gap；t9 测试同步公平；O5 证据真实；独立重跑 Web 单测 70/70、preflight exit0；记录 **F-01/F-02 low** | `.local/overlay-rectification/review-core.md`、`.local/evidence/overlay-rectification/o6/` |
| t17 F-fix | `1a0d3caf` | overlay-web-a | 修 F-01/F-02：HintTooltip 模型识别自定义组件/Tag、递归可读文本/aria-label；4 文件；O5b `overlay-o2` 6/6（含 Tag 键盘 focus/hasTouch/aria-describedby/Esc）、模型单测通过 | `.local/overlay-rectification/o2-fix/report.md` |
| O1b/O3b/O4b | `86e6d597`/`ada854f2`/`24748e7b` | scrollbar-web / overlay-web-b / overlay-web-c | 后段实现（A7/A11/A13/A15/A16/A19–A27；A28 已在 O2）；各自 preflight/build/单测/定向 E2E；O3b 报告 headed overlay-o3b 4/4、单测 68/68；O4b 单测 9/9、相关 93/93、headed 5/5 | `.local/overlay-rectification/{o1b,o3b,o4b}/report.md` |
| t21 O-Tests-P | `1f0d86ee` | overlay-tests | 12 文件 +92/−40 仅白名单旧共享测试 + impact-map，产品零 diff；保留/加强断言，无 sleep/force/retry/放宽；记录旧→新清单 | `.local/overlay-rectification/tests-p/OLD-NEW-SYNC.md`、`o5b/t21-test-diff.patch` |
| O5b t22 后段初验 | `1f0d86ee` | scrollbar-verify | **FAIL（1 medium F-O5B-01）**：A19 三处行内启停 Popconfirm 点击「取消」后焦点 BODY、未回焦（Esc 正常）；其余 A7/A11/A13/A15/A16/A19–A28、F-01/F-02、t21、核心新 SHA 回归通过。数字：preflight/build exit0；相关单测 **132/132**；E2E **62/62**（headed overlay 24 + 旧共享定向 27 + billing headed 8 + 独立 headed 3）；billing 8/8；独立 3/3（A11 全链、A19 焦点缺陷记录、A21 500 失败重试）。A21 失败 UX（关闭 Popconfirm+页内保守提示+记录保留+同幂等键重试成功）经独立接受。 | `.local/overlay-rectification/verify-post.md`、`o5b/`、`.local/evidence/overlay-rectification/o5b/` |
| t24 修复 F-O5B-01 | `ea64e589` | scrollbar-web | 5 文件：settings 三处 `toggleTrigger` ref + rAF isConnected 回焦覆盖取消/Esc/点外/确认；overlay-o1b.test + 新 spec；preflight/build exit0；overlay-o1b+overlay-o1 单测 8/8；headed overlay-o1b 1/1（39.7s）；overlay-o1b.spec 新增未登记 impact-map → F-O5B-02 | `.local/overlay-rectification/t24/report.md`、`t24/` |
| t25 复验 | `ea64e589` | scrollbar-verify | **FAIL（新 medium F-O5B-02）**：F-O5B-01 **CLOSED**（三段 cancel/esc/outside/confirmFocus 全 true、0/1 PUT `{revision:1,enabled:false}` 合法 envelope 成功路径+refetch）；但 `overlay-o1b.spec.ts` 未登记 impact-map，`map.test` 13/14、单测 **92/93**（排除 map **79/79**）；headed 9/9、独立 repeat2 2/2；F-O5B-01 首轮即时 poll 焦点时序观察后 3/3 通过（观察） | `.local/overlay-rectification/verify-fix.md` §1–4、`t25/`、`.local/evidence/overlay-rectification/t25/` |
| t26 修复 F-O5B-02 | `d1c5a389` | scrollbar-web | 仅 2 文件：impact-map billing 既有条目显式追加 `overlay-o1b.spec.ts`（保留 `billing.spec.ts`，非 all）；spec PUT mock 改完整合法 envelope + `settingsGets`/refetch 断言；map.test 14/14；overlay-o1b.test+map 16/16；preflight/build exit0；headed overlay-o1b 1/1（43.3s） | `.local/overlay-rectification/t26/report.md`、`t26/` |
| **t27 复验** | `d1c5a389` | scrollbar-verify | **PASS**：F-O5B-02 CLOSED、F-O5B-01 维持 CLOSED、无未关闭 blocker/high/medium；preflight exit0（Web996/新增token0/裸title0）、build exit0；相关单测 **93/93**（map **14/14**、overlay-o1b 2/2）；impact 选择脚本 exit0（billing entryOk=true/isAll=false；settings 三源与 spec 自身 picked=true 命中 `[billing.spec.ts, overlay-o1b.spec.ts]`、unmapped=[]）；CLI `test:e2e:impact --dry-run` exit0；headed **9/9**（overlay-o1b 1/1 + billing 8/8，2.0m） | `.local/overlay-rectification/verify-fix.md` §5、`t27/`、`.local/evidence/overlay-rectification/t27/` |
| **O6b t23 终审** | `d1c5a389` | scrollbar-reviewer | **PASS**：后段 A7/A11/A13/A15/A16/A19–A28 + F-01/F-02 合规；F-O5B-01/F-O5B-02 均 CLOSED；无未关闭 blocker/high/medium、无新需修复 findings、无 needs_revision/reject；设计 aligned、无 principle gap；t21/t26 同步公平；O5b/t25/t27 证据真实；独立重跑相关 Web 单测 11 文件 **100/100**（含 map 14/14）、preflight exit0（Web996/新增token0/裸title0）、只读 focus probe **1/1**（A16 关闭回焦「查看任务结果」）、`git diff --check` exit0；后段 40 文件 +2619/−382；敏感路径零 diff、保持清单 diff 空 | `.local/overlay-rectification/review-post.md`、`.local/evidence/overlay-rectification/o6b/` |

> 台账说明：以上每轮均为各自合同范围（`workers=1`、`retries=0`）的 L0/build/定向单测/定向 E2E/独立验证，**不是完整 `npm run test` + 完整 `npm run test:e2e` 的 L3**。t22 FAIL、t25 FAIL 原始记录保留，不写成通过；通过只用于相应关闭的 finding/合同 PASS。

## 4. 逐项验收结论与证据指针

### 4.1 核心（O5 t15 PASS 逐项；O6 t16 PASS 复核；F-01/F-02 后 t17 及新 SHA 回归）

| 项 | 验收结果 | 证据摘要/指针 |
|---|---|---|
| P0-1 / P0-9 打印 | PASS | `PrintTrigger` 仅点击/键盘，配置入口移出 Tooltip（无模板/禁用/可见可点），三处触发共享；`print-b9`/`inbound-detail-c` 独立复跑、`overlay-o1` 6/6。见 `verify-core.md` §3、`o5/`。 |
| P0-2 / P0-9 视图 / A28 | PASS | `view-rules.ts`/`view-overwrite.ts` 三菜单共用；当前原地更新/他人点名覆盖确认/取消不写且保留输入/重命名拒重名/删除 Popconfirm；独立 headed 场景 localStorage 数据保真；`overlay-o2` 5/5（t17 后 6/6）、`inbound-list-toolbar`/`list-default-view` 通过。见 `verify-core.md` §3、`o5/independent-core.json`。 |
| P0-3 | PASS | 件重清空 Popconfirm 取消保留/确认清空；assigned 撤回 Popconfirm 对齐；异常包切换有从属字段时 modal.confirm 点名清空、取消还原；`overlay-o3` 6/6、`p5-1-trips-plan` 7/7。见 `verify-core.md` §3。 |
| P0-4 | PASS | template-drawer 保存并启用 Popconfirm「确认发布？/发布」；确认前 0 POST、确认后 1 新建+1 publish；`print-b9` 独立通过。见 `verify-core.md` §3。 |
| P0-5 | PASS | cycle-count/异常包 `draft.leave` 回调内关闭；继续编辑保持打开/草稿不丢；`overlay-o3`/`cycle-count`/`exceptions-ledger` 通过。见 `verify-core.md` §3。 |
| P0-6 | PASS | 14 文件逐域脏关闭：billing `useBillingDirtyClose`/modal.confirm；plan-change/bucket-switch/query-attributes 纯函数脏判定；statements/periods/accounts 纯函数 form-dirty（空/回原值直关、有输入才确认、密码不落盘）；纯筛选 advanced-filters 不确认；E2E 独立覆盖 dirty/继续编辑/放弃。见 `verify-core.md` §3 表。 |
| P0-7 | PASS | 唯一 `HintTooltip`/`hint-tooltip-model`（O2 建，O1/O3/O4 复用，44 文件引用、无第二套）；focus+aria/触屏/Esc；F-01/F-02 后模型更强（Tag 等自定义组件自动外包、递归标签）。见 `verify-core.md` §3、`verify-post.md` §3、`o2-fix/report.md`。 |
| P0-8 | PASS | 全量静态 `Modal.confirm(…` 调用 0（仅注释）；billing 改用 App.useApp().modal/useLockedConfirm；E2E dirty 通过。见 `verify-core.md` §3、`review-post.md` §1。 |
| P0-9 打印触发 | PASS | `features/print/print-trigger.tsx` PrintTrigger 三处复用；只点击/键盘、hover/focus 不自开、disabled aria-disabled 点击不执行。见 `verify-core.md` §3。 |
| A1–A4 | PASS | A1 520/A2 480/A3 500/A4 500 Dialog，无 Drawer；原因/摘要/校验/提交锁/Esc/取消零写；`overlay-o3`、stocktake 8/5/4/1、cycle-count 3/3、cycle-counts-schedule 3/3、exceptions-ledger 2/2 通过。见 `verify-core.md` §3。 |
| A5 | PASS | 确认入库 Modal 520 完整影响说明/返回核对；确认前零写、取消/Esc 回焦、确认只 POST 一次；失败页内 RequestError 保留重试同键；`web-ux-b-submit` 5/5、`inbound-detail-c` 2/2、overlay-o3 通过。点击确认即收起为既有/接受 UX。见 `verify-core.md` §3。 |
| A18 | PASS | 统计方式 Popover→antd 只读 Tooltip（原文/顺序保留、focus/hover/blur/Esc）；stock-three-pages 定向 3/3（O5）及后段回归。见 `verify-core.md` §3。 |

### 4.2 后段（O5b→t24→t25→t26→t27；O6b t23 PASS）

| 项 | 验收结果 | 证据摘要/指针 |
|---|---|---|
| A19 | PASS（F-O5B-01 关闭） | 三处 settings 行内 Popconfirm + 动作词/说明/只读 HintTooltip/loading/权限/写链；t24 `toggleTrigger` ref+rAF isConnected 回焦取消/Esc/点外/确认；t25 独立三段 cancel/esc/outside/confirmFocus true、0/1 PUT `{revision:1,enabled:false}`（实际 `enabled:false`）合法 envelope+refetch；t27 headed 9/9。见 `verify-post.md` §3、`verify-fix.md` §3/§5、`review-post.md` §2。 |
| A11 | PASS | `InvoiceCorrectDrawer` 720 Drawer、body overflowY auto、无 Modal；候选费用/金额对比 100→110/原因必填/二次确认/幂等/冲突/脏关闭保留；O5b 独立真实组件场景全链、billing 8/8、overlay-o1b 1/1；O7 计费规格 §13/验收 §15 追加同步。见 `verify-post.md` §3、`review-post.md` §2。 |
| A7 | PASS | StockDisplaySettings 880 Drawer；配置/实时预览/货主覆盖/恢复默认/保存/应用保留；P0-6 脏关闭；`closeAndReturnFocus` 双 rAF+afterOpenChange+openRef；Esc/放弃后回焦 `stock-display-open`；overlay-o3b 4/4（1440/1280）。见 `verify-post.md` §3。 |
| A20 | PASS | 清空已选锚定 Popconfirm；Esc/取消不写不丢选择并回焦；确认清空 0 后端写；overlay-o3b、stock-three-pages/web-lists 定向通过。见 `verify-post.md` §3。 |
| A21 | PASS（失败 UX 接受） | `scan-workbench/footer.tsx` 撤回计数 Popconfirm（条码/说明/确认撤销，写链/幂等/审计不变）；O5b 独立 500：首败关闭 Popconfirm+页内保守提示+记录/计数保留+同密钥重试成功；overlay-o3b/scan-workbench 通过。见 `verify-post.md` §3/§6。 |
| A13 | PASS | restore-detail 90% Drawer（1440 宽1296），Steps/分页核验表/阶段日志保留；Esc 回焦「查看报告」；overlay-o4b、maintenance-restore 定向通过。见 `verify-post.md` §3。 |
| A15 | PASS | import-section RuleCreate 860 Drawer，字段/校验/提交/失败/关闭重置/回焦保留；1440/1280；overlay-o4b 通过；规则启用既有 Modal 未改。见 `verify-post.md` §3。 |
| A16 | PASS（1280 残余） | upload-tasks 820 Drawer，错误 message/明细表/空态/截断/返回关闭；1440 通过；O6b focus probe 1/1 回焦「查看任务结果」；1280 未单独目检/E2E（残余）。见 `verify-post.md` §3/§6、`review-post.md` §5/§6。 |
| A22/A23 | PASS | vehicle/dictionary 单行启停→行内受控锚定 Popconfirm（动作词/危险态/取消 0 写/回焦/确认 1 PATCH/原写链）；overlay-o4b、configuration-p23/master-p11 定向通过；编辑抽屉内确认未改。见 `verify-post.md` §3。 |
| A24 | PASS | identity/sessions 单本人会话撤销 Popconfirm（标题/描述/当前会话提示保留，取消保留行、确认 DELETE）；identity 3/3、overlay-o4b 通过。见 `verify-post.md` §3。 |
| A25/A26/A27 | PASS（A27 完整流残余） | handoff-clients/candidate-rebuild/DuplicateRebuild 改锚定 Popconfirm（动作词、取消不写、确认原命令、失败保留/回焦）；A25/A26 headed 通过、A27 单测 9/9+同模式 A26+目录套件佐证；A27 完整上传→重复→重建数据流未直接 E2E（残余）。见 `verify-post.md` §3/§6、`review-post.md` §5。 |
| A28 | PASS（随 O2 核心） | 三处视图菜单单条本机保存视图删除 Popconfirm「删除」、重命名仍 Dialog；默认回落保留；见 §4.1 P0-2/P0-9。 |

### 4.3 Findings/缺陷关闭

| ID | 严重度 | 问题 | 修复/关闭 |
|---|---|---|---|
| V-01 | medium | forced-colors 首屏宽表 fixed-end 列 th/td 右移 15px（antd 首帧测得 scrollbar 0） | t11 `2e65da13` 无条件媒体查询首屏恢复表体 native；t12 PASS、t3 PASS；**CLOSED**（KSR-4） |
| V-02 | low | 清让 padding-right 16 覆盖 /audit 抽屉原 24px、内容宽 +8 | t11 `2e65da13` `clearanceFor` 仅补 <16；t12/t3 关闭；**CLOSED** |
| hit-zone | 产品缺陷（t9 真实失败，非测试问题） | When scrolling 隐藏态横向 overlay bar 拦截表格底部视图菜单「删除」Popconfirm | t13 `d06f284f`：hidden pointer-events none + 近边仅普通内容 reveal（跳过交互/弹层）+ overlapsFloatingLayer 让位；t14 PASS；**CLOSED** |
| F-01 | low | Tag 等自定义组件 Tooltip 未包可聚焦外层、只能 hover | t17 `1a0d3caf` 修 `hint-tooltip-model`/HintTooltip；O5b Tag 真实键盘/touch/aria/Esc、O6b PASS；**CLOSED** |
| F-02 | low | 自动外包 span 无 aria-label | t17 `1a0d3caf` 递归可读文本/标签提取；O5b/O6b 复核；**CLOSED** |
| F-O5B-01 | medium | A19 三处 Popconfirm 点击取消后焦点 BODY 未回焦 | t24 `ea64e589` toggleTrigger ref+rAF isConnected 回焦；t25 三段独立 headed 全 true、t27 headed 通过；**CLOSED** |
| F-O5B-02 | medium | `overlay-o1b.spec.ts` 缺 impact-map，map.test 13/14 失败、L1 fail-closed | t26 `d1c5a389` 显式映射 + 合法 envelope/refetch；t27 PASS 93/93、map 14/14、impact 选择/dry-run exit0、headed 9/9；**CLOSED** |

- **无未关闭 blocker/high/medium**；O6 的 F-01/F-02 low 已关闭；无未关闭需修复 finding。**FL-09/FL-20 保持 OPEN**，未关闭、未继承例外。

## 5. 不变量/计数/范围核对

- **测量范围**：OVR `2e65da13..d1c5a389` 146 文件 +7071/−1241（含 O0 docs 4；实现+测试 `65662639..d1c5a389` 142 文件 +6891/−1240）；滚动条+浮层 `0d981c2e..d1c5a389` 156 文件 +9906/−1515（O7 docs 前）。
- **敏感路径零 diff（OVR 后段 `c201dc74..d1c5a389` 实测；核心 O5 审计 `0d981c2e..c201dc74` 中除前序滚动条 `app.tsx`/`scrollbar.css` 与 O0 docs 外无越界）**：`apps/api`、`packages/contracts`、`apps/api/migrations`、`apps/pda`、`apps/miniapp`、`package.json`/lockfile、`apps/web/config`、`routes.ts`、`access.ts`、`theme/`、`styles/`、`scripts/`、`docs/` 后段均空；无新 UI 库/依赖/字体/token/颜色/圆角/动画/视觉体系；无 §5–§7；静态 `Modal.confirm` 清零（仅注释）；Drawer-only 4 文件（query-attributes/restore-detail/upload-tasks/invoice-correct-modal）Modal 残留 0。
- **迁移**：最新 **068**，134 SQL 文件 / 67 组（无新增 069）；`apps/api` 零 diff。
- **计数**：路由/侧栏/权限/角色零增删；实测保持 **45 path / 15 hideInMenu / 侧栏 28（2/2/6/4/7/4/3）/ 报表分析 7**。
- **保持清单**：A6/A8–A10/A12/A14/A29 与默认项 diff 为空（`review-post.md` §1 逐文件）；`cycle-count/advanced-filters.tsx` 零改；`scan-workbench/footer.tsx` 仅 A21。
- **未触碰**：外部未跟踪 `docs/BILLING_REDESIGN_DELIVERY_PLAN.md` 全程保持 `??` 未触碰；未 merge/push/预览/服务器/写业务库。

## 6. 残余与边界（不阻断 PASS；不在 O7 修代码）

1. **最终 L3 未执行**：本批只有 O0/build/定向单测/定向 E2E/独立验证/评审；完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`workers=1`、`retries=0`、独立临时库）留待 verifier 在**最终候选 SHA** 执行，最多 2 次（见 §7）。不把 O5/O6/O5b/t27/O6b 数字写成完整 L3。
2. **A16 1280×800 未单独目检/E2E**：仅 1440 实测；820 固定宽+`maxWidth:100vw`+表内横滚，风险低；记录。
3. **A27 完整上传→重复→重建数据流未直接 E2E**：由 overlay-o4b 单测 9/9 + 同模式 A26 headed + O-Tests 目录套件（catalog-abandon 2/2、catalog-versioning 2/2、stale 1/1）佐证；完整 L3 再覆盖。
4. **A21 失败 UX**：仅 O5b 独立 500 场景；失败时 Popconfirm 关闭、页内保守“操作结果暂时无法确认”、记录/计数保留、同 Idempotency-Key 重试成功；O5b/O6b 接受为现有命令模型，不要求失败保留弹层。
5. **stock-three-pages 仅定向**：O5 3/3（A18）、O5b/t21 定向 4 例等，未把它写成整文件 36 例全跑；O-Tests/main suite 留完整 L3。
6. **reports-p20.test.ts plain tsx 既有环境问题**：`@umijs/max` Link 运行时 `does not provide an export named 'Link'` → plain exit1；仅在既有 umi 诊断 stub 下 12/12（O5 记录、O6 复核）；不是本批产品缺陷，不写全绿，未改测试运行器/产品。
7. **滚动条批残余沿用**：OS When scrolling 未真实切换（QA 探针 `window.__WMS_SCROLLBAR_PROBE_MODE__` 模拟）、Firefox、2560×1440、真实系统 125%、真实触屏未实跑、稀有容器 DOM harness；hover-tooltip/sidebar-ia/period-close/workbench-density 未在 `2e65da13` 逐个重跑（t2 在 `7cf0be43` 通过、t11 改动范围不含其断言场景、t12/t14 回归抽样通过）。
8. **核心覆盖边界**：A3/A4 无实现方新 headed Esc 专项（由 antd Modal 标准属性+overlay-o3 单测+既有共享 E2E 作废主链覆盖）；异常包切换货主/商品确认无浏览器专项（单测静态+代码核对+共享回归）；`overlay-o4.spec` 3 处 `waitForTimeout(1000)` 等 rc-trigger 下拉 Esc 栈退场；实现方单测多为静态断言，行为强度由 headed/O5 承担。
9. **后段覆盖/低风险观察**：`overlay-o4b.spec` 7 处 `waitForTimeout(400)` 仅紧邻截图 settle；Drawer 焦点陷阱内部顺序沿用 antd 默认；A11 关闭回焦未单独断言（rc-drawer 默认，同类 A16 探针通过）；A25 busy 由文字改 loading spinner + 原标签；A23 去 `autoFocusButton:'cancel'` 后 Popconfirm 默认焦点留触发器；A11 Drawer 遮罩可关但脏仍确认（符合 OVR-5）；rc-trigger 短时 Esc 栈既有行为；A5 点击确认即收起、失败页内 RequestError（无重复提交/重试同键）。
10. **滚动条低风险提示（不阻断）**：`scrollbar.css:1` 注释写 KSB-1 应为 KSR-1；chips 4px 激活条可覆最后一个 chip 最右 4px；`motionUntil`/MutationObserver 全文档触发未做性能基准；记录由后续收口/后续批处理，O7 未改代码。
11. **其他**：`docs/BILLING_REDESIGN_DELIVERY_PLAN.md` 未触碰；本批未跑完整 L3；未 merge/push/预览/服务器；FL-09/FL-20 保持 OPEN；B9-0 生产/真实模板/实体套打/生产账号等既有残余不因本批改变。

## 7. 最终候选与最终 L3 待跑说明

- **最终候选** = 包含滚动条批 + 浮层批全部代码 + O0/O7 全部收尾 docs 的单一 commit：**本 O7 docs-only 提交**（父 `d1c5a389`；实际 SHA 见回传与 `.local/overlay-rectification/OVR-FINAL-CLOSE-OUT.md`）。**最终 L3 尚未执行**。
- **规则（用户 2026-12-23 确认；OVR-11）**：由 verifier 对**该最终候选 SHA** 执行完整 `npm run test` 与完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、串行、清端口/临时库/缓存）；**最多 2 次**；第一次失败也完整跑完并冻结全部原始证据到 `.local/evidence/overlay-rectification/`，按产品/测试/环境/共享状态分类、缩小复现、修复落新 SHA；第二次只在**新 SHA** 完整重跑；两次均未通过即停止并向用户报告，不自动第三次。**通过后不再追加任何提交（含 docs）**。
- **三个结论分离**：L3 通过 ≠ FL 关闭 ≠ 可合并；合并/push/预览需用户另行明确批准；若 L3 失败需修复，须新 SHA 并在新 SHA 重做完整 L3（本 O7 之后不得在最终候选上再追 docs）。
- **证据不进 Git**：最终 L3 的数字/日志/截图由 verifier 落 `.local/` 并另报；本文件只登记截止 O7 的结构化验证事实，不预写 L3 结果。

## 8. 证据/报告索引

- 规范/范围：`docs/DECISION_LOG.md`（KSR-1…4、OVR-0…12、OVR-FINAL-1…8）、`docs/IMPLEMENTATION_PLAN.md`、`docs/UI_CONSISTENCY_ACCEPTANCE.md`（O0 矩阵 + O7 最终验收）、`docs/WEB_UX_SPEC.md`（O0 规范 + O7 最终实现口径）、`docs/BILLING_SPEC.md` §13、`docs/BILLING_ACCEPTANCE.md` §15、`docs/PAGE_INVENTORY.md` OVR 追加；`.local/overlay-rectification/{AUDIT-SOURCE.md,OVERLAY-SCOPE.md,T2-REPAIR-CRITERIA.md,OVR-FINAL-CLOSE-OUT.md}`。
- 独立报告：`.local/overlay-rectification/{verify-core.md,review-core.md,verify-post.md,verify-fix.md,review-post.md}`；滚动条 `.local/scrollbar-overlay/{verify.md,verify-r2.md,verify-hitbox.md,review.md}`。
- 实现/同步/修复报告：`.local/overlay-rectification/{o1,o2,o3,o4,o1b,o3b,o4b,o2-fix,t13,t24,t26}/report.md`、`tests/OLD-NEW-SYNC.md`、`tests-p/OLD-NEW-SYNC.md`。
- 日志/量测/截图：`.local/overlay-rectification/{o1,o2,o3,o4,o5,o1b,o3b,o4b,o5b,t13,tests,tests-p,t24,t25,t26,t27}/`、`.local/evidence/overlay-rectification/{o4,o4b,o5,o5b,o6,o6b,t25,t27}/`、`.local/evidence/scrollbar-overlay/`（均不进 Git）。

## 9. 最终 L3 R1（第一次完整门禁）结果、修复与重验（2026-12-24，O8；只追加；不改 §1–§8 历史）

> O7 §7 记录的是当时“最终 L3 未执行”；t29 随后对 O7 候选 `e3c60bf7` 执行了第一次完整最终 L3 并 **FAIL**。本节追加实际结果与修复重验；§1–§8 的代码/提交链/验收结论（核心/后段 PASS）仍有效，**但“最终候选”已由 O8 docs-only 提交取代**（父 `03da66d1`；实际 SHA 见回传与 `.local/overlay-rectification/OVR-FINAL-CLOSE-OUT.md`）。**不宣称最终 L3 通过**；第二次（最后一次）完整 L3 待执行；FL-09/FL-20 保持 OPEN。未 merge/push/预览/服务器。

### 9.1 完整 L3 R1（t29 @ `e3c60bf7`）— FAIL

- 时间：2026-12-24 05:24–08:45（Asia/Shanghai；完整运行 finished 08:45:25）；候选 `e3c60bf7e86869667747df6e08ad121e80e9bc1e`（父 `d1c5a389`；O7 docs-only；master/origin `0d981c2e`）。
- `npm run test`：**PASS 1344/1344**（exit0；0 fail/skip/cancelled/todo；≈86.1m）。
- `npm run test:e2e`：**exit1**；主套件 **812 passed / 9 failed / 0 skipped / 0 flaky**（821；1h40m56s）；目录套件 **38 passed / 1 failed / 0 skipped / 0 flaky**（39；13m30s）；主未短路目录、两套完整执行；合计 **850 passed / 10 failed**；**未命中 FL-09/FL-20**。主 FAIL + 目录 FAIL → 整体 FAIL；同 SHA 不重跑；不自动第二次；unit 全绿不抵销 E2E 失败。
- 失败先冻结证据：`.local/evidence/final-l3/r1/{unit.log,unit.exit,e2e-console.log,e2e.exit,e2e-artifacts/,catalog-test-results/,failures.json,failures-summary.txt,isolation/}`（原 `.local/e2e-artifacts` 复制冻结含 main/catalog 报告、失败截图/error-context/trace/API 日志）；报告 `.local/overlay-rectification/final-l3-r1.md`。隔离复现仅作分类参考、不是第二次 L3；验证者未改产品/测试/docs/配置、未关/新增 FL。
- 10 条失败：**R1-01** `master-dropdown.spec.ts:25` 1280（footer 按钮仍可聚焦、弹层未收；隔离整 spec 2/2 pass）、**R1-02** `master-import.spec.ts:85` P2-6（dialog=0 实得 1；隔离 1/1 fail）、**R1-03** `master-p11.spec.ts:271` 旧库 058（wrapper aria-label 期望禁用原因实得导入客户；隔离 1/1 fail）、**R1-04..R1-07** `scrollbar-overlay.spec.ts:172/528/724/789`（headless probeWidth=0 → When-scrolling 静息 hidden/native gain0，旧 Always 断言不成立；隔离 4 failed/7 passed）、**R1-08** `sidebar-ia.spec.ts:274`（probe=0 静息 visible 实得 true；隔离 1/1 fail）、**R1-09** `stock-three-pages.spec.ts:706` P19 客户图（390×844 有效字号 9.8<10；隔离 1/1 fail；产品回归）、**R1-10** `catalog-handoff.spec.ts:23`（待确认 58 条 Alert 仍可见；隔离单 spec 1/1 pass 1.8m；整负载 bind POST 5219ms vs 5s）。

### 9.2 修复与重验（t30 `1e53b651` → t31 `03da66d1` → O9 t32 PASS）

| 项 | 修复提交/文件 | 结果 |
|---|---|---|
| R1-09（产品回归） | t30 `1e53b651`（父 e3c60bf7；2 文件 +86/−8）：`apps/web/src/features/stock/customer-image.tsx` 画布容器去掉 `padding: spacing[8]`（仅此产品改动；不改自然宽480/Modal宽/全局lane/overlay/token/阈值、非页面特判；保留背景与 `overflowX:'auto'`） | 390×844 画布显示宽 **294→310**、有效字号 `16×310/480≈10.33px`（恢复≥10）；1440/1280 自然宽 480 不变；t32 独立 headless P19 客户图通过（含 390）；**CLOSED**（1280 代码核对未单测，低残余） |
| R1-04..R1-07（headless 测试假设） | t30 `1e53b651` `tests/e2e/scrollbar-overlay.spec.ts` +89：新增 `probeScrollbarWidth`，probe=0：root/table bars mode=scroll/静息 hidden/native gain0；modal/drawer 真实 scrollTop 后 poll visible；textarea gain0/withNative=hidden/pointer none/选区；coverage 静息 hidden→scrollTop=40 后 visible/几何/padding/aria；probe>0 保留 Always 全几何断言；无 skip/删/放宽/sleep/force/改配置 | t30 自证 headless 11/11、headed 11/11（2.9m，probe15）；t32 独立 headless 全 spec 11/11 passed（含 R1-04..07）；**CLOSED**（Always headed 由 t30 自测，t32 未独立 headed） |
| R1-03（HintTooltip 口径） | t31 `03da66d1`（父 1e53b651；5 specs +85/−5，纯测试）：`master-p11.spec.ts` 改更强断言：按钮 disabled；wrapper data-hint-focusable/tabindex0/aria-label=导入客户/无 role=button；focus 后 role=tooltip 含禁用原因且 aria-describedby 指向 tooltip id；click/Enter 不导入；Esc 关提示回 wrapper 焦点 | t32 独立旧库 058 passed（3.7s）；**CLOSED**（无需产品/wrapperLabel 改动） |
| R1-08（sidebar 淡出等待） | t31 `03da66d1` `sidebar-ia.spec.ts`：按 probeWidth 以 `expect.poll` 等 `data-visible` 与 computed opacity 收敛后取原静置快照；mode/颜色/尺寸/轨道/无溢出/遮挡/错位原断言保留；无 sleep | t32 独立 sidebar-ia 1440/1280 passed（10.1s）；**CLOSED** |
| R1-02（嵌套 Drawer Esc） | t31 `03da66d1` `master-import.spec.ts`：根因确认**预期 HintTooltip 焦点行为（非产品缺陷）**：O4 批次抽屉「导入批次」按钮共享 HintTooltip（hover+focus）；关闭 ImportDrawer 后焦点回按钮自动开 hint；首 Esc 只关 Tooltip（下层 BatchDrawer 仍在），次 Esc 才关 BatchDrawer；同步断言 dialog=1/BatchDrawer/trigger focused/hint 可见→首 Esc 仅 hint hidden→次 Esc dialog=0→后续原断言 | t32 独立 P2-6 passed（7.6s），根因与源码/DOM 一致；**CLOSED**（无产品改动） |
| R1-01（master-dropdown 1280） | t31 `03da66d1` `master-dropdown.spec.ts`：Escape 后加 `await expect(popup).toBeHidden()` 再执行原 footer 不可聚焦断言（整套件负载下 Escape 后 inert 状态提交晚于同步求值→测试等待缺口；无阈值/sleep） | t32 独立 master-dropdown 1440&1280 passed（7.7s/9.5s）；**本次定向通过/等待有效，不关闭、不称 L3**；E2E_FLAKE_LEDGER 新观察 **FL-26（OPEN/待 repeat5）** |
| R1-10（catalog-handoff 时序） | t31 `03da66d1` `catalog-handoff.spec.ts`：注册 `waitForResponse` 等 POST `/api/v1/catalog/handoffs/:id/bind` 200 与后续详情 GET 刷新后再原 Alert/Dialog/60/60/门禁 allowed 断言（整负载 POST 5219ms vs not-visible 5s；隔离 bind 2447ms 通过；无阈值/retry/sleep） | t32 独立目录套件 catalog-handoff 1/1 passed（42.1s；manifest=60 received_before=2 unresolved=58 batch_action=1 received_after=60 gate=allowed）；**本次定向通过/等待有效，不关闭、不称 L3**；E2E_FLAKE_LEDGER 新观察 **FL-27（OPEN/待 repeat5）** |

- **O9 t32 独立定向复验 PASS（非完整 L3）**：对象 `03da66d1074a691c841e6a69d5a2e7058cb015bd`；等 P13 并发 unit 结束（10:08:40）后串行，清端口/临时库；preflight exit0（Web996/新增token0/裸title0）、build exit0、`scrollbar-overlay.test+map.test` 26/26；独立 headless 主定向 **17/17**（2.2m；master-dropdown 1440&1280、master-import P2-6、master-p11 旧库058、scrollbar-overlay 11、sidebar-ia 1440/1280、stock P19 含 390≥10；main-report expected17/unexpected0/skipped0/flaky0）；目录 `catalog-handoff` **1/1**（42.1s）；合计 **18/18** exit0；四端口空闲、`maozhi_test_*` 0（仅 restore_* 保留）；未改产品/测试/docs/配置。报告 `.local/overlay-rectification/verify-r1-fixes.md`；证据 `.local/overlay-rectification/r1-verify/{patches/t30.patch,patches/t31.patch,playwright.*.config.ts}`、`.local/evidence/overlay-rectification/r1-verify/`。
- **状态**：R1-02/R1-03/R1-04/R1-05/R1-06/R1-07/R1-08/R1-09 **CLOSED**；R1-01/R1-10 = **FL-26/FL-27 新观察 OPEN/待复现（未 repeat5，不关闭，不称 L3）**；FL-09/FL-20 保持 OPEN，未关闭/未继承例外；R1 10 失败均未命中 FL-09/20；其余既有 FL 不改。详见 `docs/E2E_FLAKE_LEDGER.md` OVR-R1 段、`DECISION_LOG` OVR-R1-1…6。

### 9.3 范围/不变量与 O8 新最终候选

- R1 修复范围 `e3c60bf7..03da66d1` **7 文件 +171/−13**（1 产品 + 6 测试 specs）；无 `apps/api`/`packages/contracts`/`apps/api/migrations`/`apps/miniapp`/`apps/pda`/`package.json`/lockfile/`apps/web/config`/`routes.ts`/`access.ts`/`theme`/`styles`/`scripts`/`docs`；无新依赖/库/字体/token/视觉体系；无 §5–§7；迁移仍 **068（134 SQL/67 组）**；计数保持 **45 path / 15 hideInMenu / 侧栏 28（2/2/6/4/7/4/3）/ 报表 7**；外部未跟踪 `docs/BILLING_REDESIGN_DELIVERY_PLAN.md` 未触碰。
- **新最终候选（O8，2026-12-24）**：本 O8 docs-only 提交（父 `03da66d1`；含滚动条批 + 浮层批全部代码 + O0/O7/O8 全部 docs；实际 SHA 见回传与 `.local/overlay-rectification/OVR-FINAL-CLOSE-OUT.md`、`OVERLAY-SCOPE.md` §11.2、`final-candidate.txt`）。旧 `e3c60bf7` 的 R1 FAIL 原样保留、不重跑旧 SHA；**仍不宣称最终 L3 通过**。
- **第二次（最后一次）完整 L3 待跑**：只对新最终候选 SHA 由 verifier 执行完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`workers=1`、`retries=0`、独立临时库、串行、清端口/临时库/缓存）；预算已用 1/2，**剩 1 次**；第二次仍失败即停止向用户报告，不自动第三次；通过后不再追加任何提交（含 docs）；**L3 通过 ≠ FL 关闭 ≠ 可合并**；merge/push/预览需用户明确批准。
- **残余**：R1-01/R1-10（FL-26/27）未关闭、未 repeat5；R1-09 1280 未单独 E2E（低残余）；R1-04..07 Always headed 非 t32 独立（t30 headed 11/11）；t29 R1 失败证据保留不覆盖；O7 既有残余沿用（A16 1280 未目检、A27 完整流未直接 E2E、A21 失败 UX 接受、stock-three 定向、reports-p20 plain 既有环境、真实 OS When scrolling QA 模拟/Firefox/2560/125%/真实触屏/稀有容器 harness、A3/A4 Esc 边界、o4b 400ms 截图 settle、滚动条低风险等）。
- **证据索引**：`.local/overlay-rectification/{final-l3-r1.md,verify-r1-fixes.md,t30/,t31/,r1-verify/,final-l3/r1/}`、`.local/evidence/final-l3/r1/`、`.local/evidence/overlay-rectification/r1-verify/`（均不进 Git）；`docs/DECISION_LOG.md` OVR-R1-1…6；`docs/E2E_FLAKE_LEDGER.md` OVR-R1 段；`docs/UI_CONSISTENCY_ACCEPTANCE.md` OVR-R1 节。

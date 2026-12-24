# UI 一致性（UI-CONSISTENCY）· 验收方案与记录

## R2 范围注记（2026-12-22，W0 docs-only；不改写本批历史结论）

> 本节只说明验收范围边界，登记于 `DECISION_LOG` R2-02/R2-04/R2-12；本文件全部既有 1440×960/1280×800 视觉/滚动条/Tooltip/键盘结论与证据保留为历史，不删除、不重判为失败，也不被 R2 当作 U-10 主场景验收。

- **原范围**：UI-CONSISTENCY（含 UIC-3）解决统一滚动条、Tooltip 真实截断规则、纯图标提示、单号/柜号拆分搜索等；视觉验收在 **1440×960 / 1280×800** 内容视口，用户 2026-12-19 的“界面视觉通过”仅指该范围界面视觉（原文见本文件顶部状态与用户视觉验收段）。
- **R2 新增范围**：U-10 桌面布局（V01–V03）、全站可用高度/动态重算/短列表、F19 勾选/批量切换无位移、F23 窄屏关键数量/重量/状态/结果/操作可读，以及全屏主环境 **Win11 + Chrome、1920×1080/2560×1440 物理屏、真实系统缩放 100%/125%**（未实测必须写未实测）。R2 以 `DESKTOP_LAYOUT_SPEC.md`、`VISUAL_SPEC` R2 生效补充、`WEB_UX_SPEC` R2 生效补充、`R2_ACCEPTANCE.md` 为准。
- **兼容 vs 主场景**：本文件的 1440×960/1280×800 结论只作 R2 **兼容检查**，不能替代 1920×1080/2560×1440 × 真实缩放验收；R2 主场景量测以实际内容区/DPR/最大化等字段记录（W0 时点 verifier 只读实测 1920×1080@100% 真实最大化内容区 1920×945 CSS px；2560×1440 与真实 125% 当前未实测）。旧 1440/1280 截图不删除；R2 新证据只落 `.local/evidence/review-rectification/r2/desktop-layout/`（不进 Git）。
- **F19/F23 旧 accepted deviation**：本文件/`AUDIT_FINDINGS` 中与 F19（操作记录首次勾选位移等 AF-P22-6）、F23（窄屏固定列遮挡关键数字等）相关的旧 accepted deviation/residual 自 R2 起由 R2 结果取代；历史行保留并注明被 R2 取代，不预写已关闭/通过，按 W1A/W1B/verifier 新证据回填。
- **不回退**：R2 布局改动不得回退本文件已通过的滚动条（S）、Tooltip（T）、键盘/可访问性（K）、无页面级横向滚动、UIC-3 拆分搜索等；R2 新增/修改文案影响布局时补兼容+主场景证据并按 `R2_COPY_GOVERNANCE` 审计。本注记不改变本文件 §3–§12 既有验证命令/证据，只界定 R2 新验收范围与目录；R2 完整 L3/合并/推送/预览/迁移/发布另需用户批准。

> **状态（2026-12-19 收口；t5 原 UI 收口，t15 UIC-3 增补收口，均 docs-only）**：用户 2026-12-19 已确认推荐方案与实施顺序（**UI 一致性 → 打印 B9 → 计费**）并授权组建团队开工。**原 UI 部分**：requirements t1 `c2cf894e`；实现 `92a8315a` + 修复 `c43ab544` + 评审修复 `9f1b721d` + 测试时序 `fb77cf94`；独立验证/设计审计 t3 @`92a8315a` 未通过（G-01/G-02）→ t7 @`c43ab544` L2 通过/aligned（历史）→ t10 @`fb77cf94` 定向复验通过/aligned；独立评审 t4 @`c43ab544` needs_revision → t9 @`fb77cf94` pass；收口 t5 `2216fa01`。**UIC-3 同批增补（单号/柜号拆分搜索）**：requirements t11 `80d9db3d`；测试漂移修复 `c42e1ca2`（`stock-details.spec.ts` 13/13，非 L3）；实现 t12 `22c55bc3`（28 文件 +477/-82）；独立验证/视觉 t13 @`22c55bc3` **L2/视觉通过**（不沿用 t10 @`fb77cf94`）；独立评审 t14 @`22c55bc3` **pass**（无 blocker/high/medium；4 条 low 观察不阻断）；收口 t15（本提交，仅 docs）。**用户视觉验收（2026-12-19）：通过（仅界面视觉）。用户 2026-12-19 指示：不再各组单独 L3，四组 L2 完成后在最终候选统一执行 L3（另需用户批准；四组名单以用户确认/统一 L3 清单为准）。当前 L3 仍未执行、未合并/推送、未重建预览、未授权整体/生产验收；L2/设计审计/评审 pass ≠ L3 ≠ 合并/推送授权 ≠ 整体验收通过。**
> 批次：**UI-CONSISTENCY 发布单元**——统一滚动条、Tooltip 展示规则与已列出的少数展示缺口；**不含打印 B9、计费、PDA/小程序、业务写链或页面结构改版**。
> 基线：`master` HEAD `4873d5b3`；方案确认提交 `64d27f45`；分支 `codex/ui-consistency`；**当前实现/测试 HEAD `22c55bc3`**（父 `80d9db3d`；基线 `c42e1ca2`；t15 收口提交仅追加 docs，产品/测试字节不变）；原 UI 收口字节 `fb77cf94` 为历史；迁移保持 **062（124 文件 / 62 组）**；计数保持 **40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3） / 7 报表**；角色仅 `admin`/`operator`。
> 依据：[UI_CONSISTENCY_PROPOSAL.md](UI_CONSISTENCY_PROPOSAL.md)；`DECISION_LOG` 2026-12-19 UIC-1/UIC-2/UIC-3/SEQ-1 与本轮统一 L3/性能例外记录；[VISUAL_SPEC.md](VISUAL_SPEC.md) §6「悬浮提示」「滚动条」；[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §1.1/§6.1/§9.2/§14.15/§14.19/§14.20；[LIST_DEFAULT_VIEW_SPEC.md](LIST_DEFAULT_VIEW_SPEC.md) §5.2/§5.3/§13；[PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md)「列表默认视图（P10）」（历史文件；与 `WEB_UX_SPEC` §14.20 冲突处以 §14.20 为准）；[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)「UI 一致性」。
> 证据边界：本文件只登记验收口径、矩阵与结论指针。截图、量测、命令退出码/数字、失败记录与测试台账落 `.local/evidence/ui-scroll-tooltip/`、`.local/evidence/ui-consistency-split-search/`（含 `verify/`）、`.local/ui-consistency-visual-audit-r2.md`、`-r3.md`、`.local/ui-consistency-split-search-verify.md`、`.local/ui-consistency-review.md`、`-r2.md`、`.local/ui-consistency-review-uic3.md`、`.local/ui-consistency-test-ledger.md`（不进 Git）；仓库只登记结论与指针。**本批不执行 L3、不合并、不推送、不重建预览、不应用迁移；按用户 2026-12-19 指示，L3 待四组 L2 完成后在最终候选统一执行并另行批准。**

> **用户视觉验收（2026-12-19）**：用户查看 UI 证据后确认“界面视觉看看还行 同意通过”。仅界面视觉验收；未授权 L3、合并/推送、整体验收或生产验收。正式 L3/合并仍需用户明确批准。

> **2026-12-19 用户增补（视觉验收后；同一 UI-CONSISTENCY 批次，不单独开批；`DECISION_LOG` UIC-3）**：用户要求把入/出库顶部合并搜索拆成独立「入库单号 / 出库单号」与「柜号」，并明确「把这个加入到这一组，后续一起跑 L3，不用单独开一批」。**requirements 已回写（t11 `80d9db3d`，docs-only）；实现完成（t12 `22c55bc3`，28 文件 +477/-82）；独立验证/视觉 t13 @`22c55bc3` L2/视觉通过；独立评审 t14 @`22c55bc3` pass（无 blocker/high/medium；4 条 low 观察不阻断）；收口 t15（本提交，仅 docs）。** 按用户 2026-12-19 指示，L3 不单独开批，待四组 L2 完成后在最终候选统一执行（另行用户批准）；当前 **L3 未执行**、未合并/推送。本增补仅允许实现阶段触碰 `apps/api` 与 `packages/contracts` 的查询参数/契约/OpenAPI 描述与相关测试（无迁移、无新路由/侧栏/权限点/角色、无业务写链/库存/导出格式变化）。`tests/e2e/stock-details.spec.ts:669/:741` 测试漂移已由 `c42e1ca2` 修复（t14 单 spec 复跑 13/13、`retries=0`、`workers=1`），**非 L3、不是完整 E2E、不关闭任何 FL**；历史 t3/t7 冻结记录保留，详见 §11-1。

## 1. 范围、不做项与不变量

- **范围**：① 共享 6px/token 细滚动条（侧栏真实滚动容器、页面主体、表格内部、Modal/Drawer 内容区、有独立滚动的浮层与已知页内滚动容器；保留刻意隐藏例外）；② Tooltip 规则（纯文本仅真实截断才提示；修正 `DefaultViewBar` 名称/提示条的始终提示与旧 `title` 口径；补齐纯图标按钮提示；保留状态、业务说明、禁用原因提示；核对自定义/保留纯文本列）；③ 本批 requirements 规范回写、实现、独立验证/视觉审计、独立评审、收口；④ **UIC-3 用户增补（同批）**：入/出库单号与柜号拆分搜索（字段/API 查询参数/URL/视图/测试/双宽布局），见 §2.7 D 矩阵。
- **不做项**：打印 B9（`/print-config`、`PRINT_SPEC`、打印面板/别名/任务）与计费任何产品代码、迁移、文档改动；表格列重排/列宽算法调整/业务改造；整页重做；新增全局搜索/菜单/权限/角色/路由；PDA/小程序；改刻意隐藏滚动条区域；改 `OverflowText` 既有可聚焦策略；完整 `npm run test`/完整 `npm run test:e2e`；L3、合并、推送、预览重建、应用迁移。**UIC-3 增补仍不做**：迁移、路由/侧栏/权限/角色、业务写链/库存/导出格式/报表口径、打印/计费/PDA/小程序；只允许查询参数/契约/OpenAPI 与顶部搜索字段/测试。
- **不变量**：见 §2.5 I 矩阵（计数 40/15/23/7、迁移 062、原 UI 部分无 API/契约/迁移/路由/权限/写链/依赖变化、只改 UI 一致性直接相关文件）；**UIC-3 例外**仅限 `documentNo` 查询参数/契约/OpenAPI 与入/出库顶部搜索字段（见 §2.7 D-03/D-15），其余不变量保持。

## 2. 验收矩阵（按实际证据回填）

> 回填口径：`已验证` 表示有独立验证/视觉审计证据；`已验证（含残余）` 表示主判据通过、非阻断残余登记在 §11；`抽测通过` 表示按抽样场景核对通过且未逐一重测；`已实现（静态核对）` 表示代码/静态断言通过但当前应用无运行时页面实例；`[ ]` 表示未覆盖并须在 §11 说明。本轮无未关闭的 blocker/high/medium 评审 finding。

### 2.1 S — 滚动条

| ID | 验收项 | 判据/方法 | 状态与证据 |
|---|---|---|---|
| S-01 | 单一共享入口与 token | 6px/token 细滚动条集中在共享样式入口（容器选择器或共享 class）；禁止 `*` 全站覆盖；无新增颜色/圆角裸值（`npm run check:design-tokens` 新增 0）；不改全局主题 token；不引入新 UI 库/字体/依赖 | **已验证**（t10 @`fb77cf94`）。`apps/web/src/styles/scrollbar.css`（由 `styles.css` 引入）为唯一入口，`--wms-scrollbar-size: 6px` / `--wms-scrollbar-thumb: var(--wms-color-border)` / hover `--wms-color-text-secondary` / 透明轨道；无 `*`；`check:design-tokens` 900 文件/现有 18/新增 0/待清理 0；`ui-consistency.test.ts` 2/2 静态断言；`package.json`/lockfile 零 diff。 |
| S-02 | 侧栏保持 | 展开/折叠侧栏保持细滚动条、底部折叠固定与「滚动查看」提示（仅溢出且未滚到底；`aria-hidden`、不抢焦点、不位移折叠按钮）；不叠加第二套样式/第二滚动条；`overscroll-behavior: contain` 仅侧栏滚动容器；默认态 1440/1280 无需滚动、六组全展开时菜单内部滚动 | **已验证**（t10 @`fb77cf94`）。侧栏真实滚动容器（`html .ant-pro-sider .ant-layout-sider-children > div:has(> .ant-pro-sider-menu)`）由共享入口直接应用同一套 6px/token 规则；六组全展开 headed 实测 1440 `sh=970/ch=860`、1280 `sh=970/ch=700`，`vbar=6`、thumb `rgb(216,224,229)`、track `rgba(0,0,0,0)`；默认只展开当前组时 1440/1280 无溢出、无滚动提示（t3 实测）；折叠 64、折叠控制固定、提示 `aria-hidden=true`/`pointer-events:none`/滚到底消失、`overscroll-behavior: contain` 保持；无第二滚动条。 |
| S-03 | 页面主体 | 页面纵向滚动使用同一套 6px/token 规则；不改变 `overflow`/容器宽高；1280×800 与 1440×960 均无整页横向滚动 | **已验证**（t7/t10）。`html` 6px；1440 `doc.sw=cw=1434`、1280 `doc.sw=cw=1274`、`pageVBar=6`；未改 `overflow`/宽高；无整页横滚。 |
| S-04 | 表格内部 | 横向、纵向表格滚动区统一；表头吸顶/固定列/操作列行为不变；1280/1440 有横向溢出时滚动条可见且可操作；长表横向滚动可发现（不能只在底部不可达） | **已验证（含残余）**（t7/t10）。`.ant-table-body`（/inbound）：1440 `sw=2216 cw=1172`、1280 `cw=1012`，均 `vbar=6 hbar=6`；`scrollbar-color=auto`、thumb/track token、radius 8px；`scrollLeft=scrollWidth` 后固定列/操作列保持；`inbound-list` 8/8、`outbound-list` 4/4。残余：1280 横滚条位于 480px 表体底部（既有布局，首屏需约 90px 页面下滚可见，可达可操作，本批未改布局）→ §11-4。 |
| S-05 | Modal 内容区 | 关账弹窗等 Modal body 纵向滚动使用同一规则；不作用于遮罩/外层 wrap；标题与吸底操作区固定；内容与底部按钮均在视口内可达；滚动条可见 | **已验证**（t7/t10）。关账阻断 `.ant-modal-body`：1440 `sh=1156/ch=720`、1280 `ch=560`，`vbar=6`；wrap `vbar=0`、`scrollbarColor=auto`；footer bottom 878（1440）/718（1280）在视口内，滚到底后仍可达；`确认关账` disabled 且有可读原因；弹窗内 `.ant-table-content` 3 张横向溢出表 `hbar=6`；`period-close` 5/5。 |
| S-06 | Drawer 内容区 | 新建/编辑/读数/调整等 Drawer 内容滚动使用同一规则；不作用于外层 wrap；标题/吸底操作固定；宽高与既有行为不变 | **已验证**（t7）。审计详情 `.ant-drawer-body`：1440 `sh=1411/ch=903`、1280 `ch=743`，`vbar=6`；伪元素 6px/6px、track `rgba(0,0,0,0)`、radius 8px；wrapper 宽 720；标题 y=0 滚动前后不变；基础 thumb `rgb(216,224,229)`（探针复核）。 |
| S-07 | 下拉/Popover/选择器 | 有独立滚动时沿用同一视觉；无滚动浮层不加样式；不改变浮层定位/宽度/自动翻转；不覆盖第三方浮层布局 | **已实现（静态核对）；运行时无页面实例**。共享入口含 `.ant-select-dropdown .rc-virtual-list-holder`、`html .ant-picker-dropdown .ant-picker-time-panel-column`、`.ant-dropdown-menu`；Chromium 复位块含 picker 选择器（(0,2,1) 压过 antd `:where(...)` (0,2,0)），Firefox 降级块同步；`ui-consistency.test.ts` 断言。当前应用无 TimePicker/`showTime`、选择器数据量无滚动，无运行时页面证据 → §11-7。 |
| S-08 | 刻意隐藏例外 | 工作台车辆 chips（`.wb-vehicle-chips`）横向滚动条保持隐藏（`scrollbar-width: none` + webkit `display: none`），未被全局规则重新显示；其他已明确隐藏滚动条的装饰区域清点并登记保留 | **已验证**（t7/t10）。chips：1440 `sw=1479/cw=285`、1280 `sw=1413/cw=231`，`scrollbar-width:none`、`::-webkit-scrollbar display:none`、`hbar=0`；按 `scrollbar-width: none` / `::-webkit-scrollbar { display: none }` 扫描 `apps/web/src/**/*.css` 仅命中 `features/workbench/layout.css` 的 `.wb-vehicle-chips`，未发现其他显式隐藏滚动条样式。 |
| S-09 | 可见性与浏览器 | 滑块静置可见（不隐藏可滚动区域滑块）、hover 变深、轨道透明；Chromium 系 `::-webkit-scrollbar` 6px；Firefox `scrollbar-width: thin`/`scrollbar-color` 观察（可选，记录即可） | **已验证（Chromium）；Firefox 未实跑**。Chromium：滑块静置 `rgb(216,224,229)`（`--wms-color-border`）、hover 规则 `rgb(82,97,109)`（`--wms-color-text-secondary`）、track `rgba(0,0,0,0)`、radius 8px；Firefox 走 `@supports not selector(::-webkit-scrollbar)` 的 `scrollbar-width: thin` + token `scrollbar-color`，静态核对，未实跑 → §11-3。 |
| S-10 | 布局与滚动语义不变量 | 不新增第二滚动条；不把可滚动改不可滚动；不全局 `overscroll-behavior`；overlay→占位（如发生）按 1280/1440 实测无遮挡/无布局破坏；`scrollbar-gutter` 如使用仅局部并记录 | **已验证**（t7/t10）。无第二滚动条；无全局 `overscroll-behavior`；headed Windows 非 overlay 实测 15px→6px 后表格 `cw 1163→1172`、`ch 465→474`，页面无横滚、无遮挡/布局破坏；未使用 `scrollbar-gutter`；Tooltip 前后列表几何不变。 |

### 2.2 T — Tooltip

| ID | 验收项 | 判据/方法 | 状态与证据 |
|---|---|---|---|
| T-01 | 共享表格纯文本列 | 仅 `scrollWidth > clientWidth` 时 antd Tooltip 展示全文；未截断不弹；`ellipsis: { showTitle: false }`；`OverflowText` 缓存、hover/focus、ResizeObserver、列宽恢复复核保持；单号链接保留焦点与导航 | **已验证**（t7/t10）。`OverflowText.tsx` 仅新增 testId/style/className 透传，测量/缓存/ResizeObserver/hover/focus/Esc 策略不变；实测截断 `714/204` vs 未截断 `204/204`：截断 hover/focus 显示全文（唯一 1 个 Tooltip）、Esc/移出关闭；拉宽至 `714/714` 后不弹；link 模式保留；无原生 title；`ui-consistency.test.ts` 2/2。 |
| T-02 | 自定义/保留纯文本列 | 逐列核对自定义 render/保留列的纯文本截断（含入/出库、库存、报表等）；仅对纯文本截断复用 `OverflowText` 或等价测量式；不改列定义、列宽、排序、固定列或业务渲染；不把状态/业务说明列误改为纯文本截断提示 | **已验证**（t7 代码核对 + 单测）。`inbound/list-columns.tsx`（createdAt）、`outbound/list-columns.tsx`（createdAt、matchedSummary）、`reports/columns.tsx`（盘点差异 countDate/countKindLabel；库存流水 createdAt）已补 `OverflowText`；`displayColumn` 自动包 `OverflowText`；preserved 纯文本列已补；报表自定义 render 均为 `OverflowText` 或 `stacked()`（`ellipsis:false` 完整换行）；状态/业务说明组件未替换；列宽/排序/固定列/业务渲染未改；Web 单测 175/175。 |
| T-03 | 默认视图名称 | `DefaultViewBar` 名称改为测量式，仅真实截断才 Tooltip；未截断不弹；不使用原生 `title`；`×` 按钮保留 Tooltip 且与 `aria-label` 一致；条高/布局/清除与「查看全部」行为不变；`data-testid="default-view-name"` 保留 | **已验证**（t8/t9/t10）。名称：真实流程保存 `W01 常用` 并设默认，未截断 `63/63` 不弹、强制 32px 截断弹 `W01 常用`、无 title、条高 32px；报表 `report-view-current`/`report-view-default`：`当前：全部` `60/60`、`默认：报表常用` `84/84` 未截断不弹，强制 40px 截断 hover/focus 显示全文、Esc 关闭、恢复后不弹、无 title；× Tooltip=`清除默认视图筛选`=aria-label，hover/focus 显示、blur/Esc 关闭；`data-testid` 保留；Tooltip 前后列表几何不变（1440 `{x:232,y:371,w:1178,h:656}`、1280 `{x:232,y:411,w:1018,h:656}`）；`list-default-view` 16/16。 |
| T-04 | 默认视图提示条 | `DefaultViewNotice` 仅真实截断才 Tooltip（不再始终提示）；常显 `role="status"`、文案与布局不变；无布局位移；`data-testid="default-view-notice"` 保留 | **已验证**（t8/t9/t10）。提示条名称改 `OverflowText` 测量式；未截断不弹、截断显示全文；`role="status"`、文案/布局、`data-testid` 保留；t8 `list-default-view`+`hover-tooltip` 22/22、t10 `list-default-view` 16/16；第 1 轮（历史）截图 `1440/default-view-notice-truncated-tooltip.png` / `default-view-notice-untruncated.png`。 |
| T-05 | 纯图标按钮 | 已知缺口补齐：库存概览刷新、商品详情刷新、仓库详情刷新、仓库详情商品搜索按钮；Tooltip 文案 = 可访问名称；hover/focus 显示、Tab 可达；同类纯图标按钮逐项核对（列设置/刷新/返回/清除/更多等）不得只有 `aria-label` | **已验证（含既有残余）**（t7/t10）。库存概览刷新（t7）；仓库详情刷新、仓库详情商品搜索、商品详情刷新（t10 运行时：aria/hover/focus 文案=`刷新`/`搜索`/`刷新`，Esc 关闭、title=null）；更多操作/保存视图（t7）；owner-capability 上移/下移改 `HintIconButton`（t10）；全仓扫描仅剩既有 `features/outbound/plan-fields.tsx:322` hover-only Tooltip 图标按钮（非本批 diff）→ §11-2。 |
| T-06 | 禁用控件 | 保持控件禁用；由可聚焦外层 Tooltip + `aria-disabled`/可读文案说明原因；不依赖截断；不因完整标签已显示而删除；不得改成原生 `disabled` 导致无法聚焦说明 | **已验证**（t7/t10）。owner-capability 首行上移 `disabled=true`、末行下移 `disabled=true`，外层 `SPAN tabindex=0`、`aria-label="品名 · 上移"` / `"备注 · 下移"`，hover/focus Tooltip=aria-label、Esc 关闭、无 title；关账阻断 `确认关账` disabled 且弹窗含可读原因；禁用控件不可点击、外层可聚焦。 |
| T-07 | 状态/计量/业务说明 | 解释「是什么/为什么」的短提示按场景保留（如入库原始状态、入账状态、缺货说明、库龄原因等）；不得只重复完整标签；逐条核对，仅删除纯重复全文提示，不按关键词批量删除 | **抽测通过**（t7/t10）。`待入库确认` → `入库单已登记，等待核对并确认入库。`；`未识别` → `原始状态未记录或无法识别，请核对原始单据。`；均无原生 title、解释性文案保留；关账阻断原因保留；未按关键词批量删除；本批未触及的其余既有提示组件未逐一重测 → §11-9。 |
| T-08 | 多选省略「+N」 | 「+N」仅显示溢出数量，Tooltip 给出被省略名称；筛选/选择逻辑不变 | **已实现（静态/代码核对）；未单列运行时**。本批未改动多选省略组件；代码核对保留「+N」计数 + Tooltip 省略名称与筛选/选择逻辑；未在验证中单列该场景 → §11-9。 |
| T-09 | 链接/单号 | 截断时提示全文同时保留焦点与点击导航；`OverflowText` link 模式；键盘 Enter/点击可用 | **已验证**（t7）。链接模式保留；截断文本 hover/focus 显示全文、focus 与点击导航保留；无双重 Tooltip；本批未改单号链接实现。 |
| T-10 | 原生 `title` | `npm run check:hover-tooltip` 通过且裸 DOM `title` 为 0；应用 TSX 无新增原生 `title`；唯一例外 `iframe` 的 `title` | **已验证**（t7/t9/t10）。`check:hover-tooltip` exit 0（TSX 508；裸 DOM title 0）；范围内元素（表格单元格、默认视图名称/提示条、图标按钮、默认视图条）无 title；实际 DOM 仍有第三方既有 title（ProForm 字段标签、antd Pagination/Select/Segmented），非本批新增 → §11-2。 |
| T-11 | 键盘与关闭 | hover 与键盘 focus 均触发；`Esc` 关闭；移出/blur 关闭；不拦截原有焦点/点击；`OverflowText` 可聚焦策略不变（不批量新增/取消 Tab 停靠点） | **已验证**（t7/t10）。图标按钮/截断文本 hover 与 focus 均显示 Tooltip；Esc 关闭（0.5s 内消失）；blur/移出关闭；不拦截原有点击（更多操作/保存视图/× 仍打开菜单/Popover/清除）；Esc 不误关弹窗/下拉；`OverflowText` 可聚焦策略未改。 |
| T-12 | 无重复/无遗漏 | 完整显示内容不再弹纯重复全文；不出现原生 `title` + antd Tooltip 双重提示；已声明场景逐一在 DOM/截图验证无遗漏；`Tooltip` 不遮挡操作按钮导致点击失败 | **已验证（含既有残余）**。完整显示不弹纯重复全文；范围内无原生 title + antd Tooltip 双重提示；Tooltip 打开时按钮点击仍可用；报表工具条/默认视图/owner-capability 修复项已核对；未改的既有第三方 title 与既有 outbound/plan-fields 提示 → §11-2。 |

### 2.3 K — 键盘与可访问性实测

| ID | 验收项 | 判据/方法 | 状态与证据 |
|---|---|---|---|
| K-01 | Tab 可达 | Tab 可到达库存概览刷新、仓库/商品详情刷新与搜索、列设置、清除等纯图标按钮（按页面）；焦点可见 | **已验证**（t7/t10）。t7：库存概览刷新、更多操作、保存视图 hover/focus 与 Esc；t10 运行时复核：仓库详情刷新、仓库详情商品搜索、商品详情刷新、owner-capability 上移/下移（禁用外层）focus 均可达并显示 Tooltip。 |
| K-02 | Tooltip focus 与 Esc | 键盘 focus 图标按钮/截断文本触发 Tooltip；`Esc` 关闭；鼠标移出与 blur 后关闭；不抢焦点 | **已验证**（t7/t10）。focus 触发、Esc 关闭、blur/移出关闭；× 按钮 hover/focus 显示、blur/Esc 归零；不抢焦点。 |
| K-03 | 截断文本可读 | 截断文本 focus 可读全文；未截断文本 focus/hover 不弹；列宽恢复后不再弹 | **已验证**（t7/t10）。截断文本 focus 显示全文；未截断 focus/hover 不弹；强制 32px/40px 截断后恢复完整宽度不再弹（OverflowText 测量式）；ResizeObserver 策略未改。 |
| K-04 | 禁用/危险/状态 | 禁用原因可由可聚焦外层读到；危险动作与状态说明不只靠颜色或 hover；可访问名称/aria 与中文文案一致 | **已验证**（t7/t10）。owner-capability 禁用上移/下移外层可聚焦并读到 aria/Tooltip；关账阻断原因可读；图标按钮 aria-label 与 Tooltip 文案一致；状态说明有可读文案。 |
| K-05 | 不回归可聚焦策略 | 与基线相比，`OverflowText` 的 Tab 停靠策略不变（不新增大量停靠点、不取消既有）；不新增专门键盘 E2E，键盘结果由定向 E2E + 人工 probe 记录 | **已验证**。`OverflowText.tsx` diff 仅 testId/style/className 透传；未改可聚焦策略；未新增专门键盘 E2E；键盘结果由 t7/t10 定向 E2E + probe 记录。 |

### 2.4 V — 视觉与证据

| ID | 验收项 | 判据/方法 | 状态与证据 |
|---|---|---|---|
| V-01 | 1440×960 场景 | 截图覆盖：侧栏（展开 208/折叠 64 至少各一）、入库/出库长表（横向可滚、固定列/操作列）、库存概览（刷新按钮）、含内滚的关账弹窗、Drawer（含内滚）、工作台车辆 chips 例外、默认视图条（截断与未截断）、纯图标按钮 Tooltip 态；细滚动条一致、页面无整页横滚、固定列/操作列不遮挡 | **已验证（主体场景）；出库长表无独立截图**。round2 1440 19 张 + round3 1440 12 张（见 §10）：侧栏展开/折叠、入库长表（含 scrolled-right/down）、库存概览刷新、关账弹窗 top/bottom、审计 Drawer top/bottom、车辆 chips、默认视图截断/未截断/清除 Tooltip、仓库/商品详情刷新与搜索 Tooltip、owner-capability 禁用 Tooltip、报表工具条均已覆盖；细滚动条一致、无整页横滚、固定列不遮挡。出库长表未单独截图（`outbound-list` 4/4 通过、同一共享入口规则）→ §11-8。 |
| V-02 | 1280×800 场景 | 同 V-01 场景在 1280×800 复拍；表格只表内横滚、页面无横滚；菜单内部滚动/底部折叠固定；弹窗 920 宽可用、Drawer 正常 | **已验证（主体场景）；同 V-01 说明**。round2 1280 16 张 + round3 1280 3 张（inbound、侧栏六组展开 top/bottom、折叠、关账弹窗、审计 Drawer、chips、默认视图、报表工具条等）；`doc.sw=cw=1274`；弹窗/抽屉/侧栏可用；出库长表未单独截图（同 §11-8）。 |
| V-03 | 关键态 | 另存：Tooltip 出现/未出现、滚动条静置/hover、弹窗 body 内滚、Drawer 内滚、车辆 chips 隐藏滚动条、默认视图名称截断/未截断；截图附 URL/视口/滚动状态 | **已验证（除 hover 像素级）**。Tooltip 出现/未出现（截断/未截断/强制截断/恢复）、滚动条静置、弹窗/ Drawer 内滚、chips 隐藏、默认视图截断/未截断均另存；记录环境/URL/视口/量测于 README 与 measurements.json。滚动条 hover 变深仅规则/token 核对（`rgb(216,224,229)` → `rgb(82,97,109)` 规则），未做像素级 hover 对比 → §11-5。 |
| V-04 | 环境 | 记录浏览器/版本、OS、DPR、滚动状态、页面 URL；至少覆盖 Chromium（overlay 或非 overlay 需注明）与 Windows 非 overlay 实际浏览器；Firefox `scrollbar-width` 观察可选；**不用 headless 代替 Windows 实机结论** | **已验证**。Windows 11 Pro 10.0.26300；Google Chrome 158.0.8127.108（Playwright `channel=chrome`，**headed，Windows 非 overlay**，DPR=1）；Node v24.14.1；Playwright 1.65.0；隔离 API `127.0.0.1:4316`（一次性临时库 `maozhi_test_8e7e451a96d5366ca7de9c00`，验证后已 drop）/Web `127.0.0.1:5176`（UMI_ENV=test）；未写开发样本/预览/生产库；Firefox 未实跑（可选）→ §11-3。 |
| V-05 | 量测 | 记录 `scrollWidth`/`clientWidth`（截断判定）、滚动容器 `scrollHeight`/`clientHeight`、页面 `document.documentElement.scrollWidth <= clientWidth`（1440/1280）；关键容器几何前后对比（高度/位置不变或差异有说明） | **已验证**。截断 `714/204` vs `204/204`；表格 `sw=2216/cw=1172`、`cw=1012`；侧栏 `sh=970/ch=860`、`sh=970/ch=700`；Modal `sh=1156/ch=720`、`ch=560`；Drawer `sh=1411/ch=903`、`ch=743`；页面 `sw=cw` 1434/1274；Tooltip 前后列表几何不变；滚动条 15→6 后表格 `cw 1163→1172`、`ch 465→474` 有说明；数据在 round2/round3 `measurements.json`。 |
| V-06 | 证据归档 | 截图/量测/日志落 `.local/evidence/ui-scroll-tooltip/`（不进 Git），按 `1440/`、`1280/`、`logs/` 分目录；`README.md` 记录 SHA、环境、命令、结果与文件名对应；仓库只登记结论与指针 | **已验证**。round1（历史）、round2（19+16 张）、round3（12+3 张）及 `README.md`、`measurements.json`、`logs/`、`failure-stock-details/` 均在 `.local/evidence/ui-scroll-tooltip/`（不进 Git）；仓库仅本文件与计划/规格登记结论与指针。 |

### 2.5 I — 范围与不变量

| ID | 验收项 | 判据/方法 | 状态与证据 |
|---|---|---|---|
| I-01 | 计数/迁移/routes | 保持 40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表；迁移保持 062（124 文件/62 组）；`routes.ts`、侧栏菜单数据无 diff；无新迁移 | **已验证**。`apps/web/config/routes.ts` 实测 `path:` 40、`hideInMenu` 15；侧栏 23（2/2/6/7/3/3）与报表 7 未改（路由/侧栏菜单数据零 diff，见 I-03）；`apps/api/migrations` 124 文件、最新 `062_p24_barcode_catalog.{up,down}.sql`；无新迁移。 |
| I-02 | 后端/契约/权限/写链 | `apps/api`、`packages/contracts`、`docs/api` 零 diff；无 API/OpenAPI/权限/角色/写链/查询/导出/库存与单据口径变化；不改审计、条码目录、盘点、关账、备份恢复 | **已验证**。`git diff 64d27f45..fb77cf94 -- apps/api packages/contracts docs/api` 为空；无 API/OpenAPI/权限/角色/写链/查询/导出/库存与单据口径变化；未改审计/条码目录/盘点/关账/备份恢复。 |
| I-03 | 路由/侧栏/URL | 不新增/删除路由（含隐藏）、侧栏项/分组/权限点；不改 URL/筛选键/默认视图 key/`WEB_LIST_VIEW_SCHEMA_VERSION`/本地存储结构 | **已验证**。`apps/web/config/routes.ts`、`apps/web/src/components/sidebar-menu/` 零 diff；无 URL/筛选键/默认视图 key/`WEB_LIST_VIEW_SCHEMA_VERSION`/本地存储结构变化；`list-default-view` 既有行为 16/16 通过。 |
| I-04 | UI 库/字体/主题 | 不新增 UI 库/字体/依赖；只用 antd 6.7 + ProComponents + 既有 token/CSS 变量；不改全局主题/布局断点/字号体系 | **已验证**。`package.json`/lockfile 零 diff；无新 UI 库/字体/依赖；滚动条只用 `--wms-*` 既有 token/CSS 变量；未改全局 antd 主题/断点/字号。 |
| I-05 | 业务与端侧边界 | 打印 B9（`/print-config`、打印面板/别名/任务/`PRINT_SPEC`）与计费零改动；PDA/小程序零改动；不改表单校验、库存确认、状态机、业务写链与文案映射 | **已验证**。`apps/pda`、`apps/miniapp`、`docs/PRINT_SPEC.md`、`docs/PRINT_DESIGN_PROPOSAL.md` 零 diff；无 B9 `/print-config`/打印面板/别名/任务/计费改动；未改表单校验/库存确认/状态机/写链/文案映射。 |
| I-06 | 文件边界 | 最终 diff 仅含 UI 一致性直接相关文件（共享滚动条样式、`OverflowText`、`DefaultViewBar`、纯图标按钮、必要的纯文本列）与本批 docs；逐文件说明；无越界改动 | **已验证**。`64d27f45..fb77cf94` 共 34 文件：21 个 `apps/web/src`（样式入口 2 + Tooltip/列/按钮/容器 19）、6 个测试（1 Web 单测 + 5 E2E spec）、7 个 docs（requirements）；本收口提交仅 docs（`UI_CONSISTENCY_ACCEPTANCE`、`IMPLEMENTATION_PLAN`、`VISUAL_SPEC`、`WEB_UX_SPEC`、`PRODUCT_MASTER`、`UI_CONSISTENCY_PROPOSAL`）；逐文件见 §7；无越界。 |

> **UIC-3 增补例外（2026-12-19 用户增补，同批）**：§2.5 I 矩阵为原 UI 一致性部分（`64d27f45..fb77cf94`）的收口结论；UIC-3 仅允许 `apps/api`/`packages/contracts` 的查询参数/契约/OpenAPI 与相关测试（见 §2.7 D-03/D-15 与 §5），无迁移/路由/权限/写链/业务口径变化；其余 I 项对 UIC-3 继续生效。历史结论不绑定 UIC-3 未来实现字节。

### 2.6 G — 方案差异追踪（UI_CONSISTENCY_PROPOSAL §4）

| 差异 | 方案处理 | 对应验收 | 结果 |
|---|---|---|---|
| G-1 页面/表格/弹窗/Drawer 无统一滚动条，仅侧栏有 | 共享样式入口统一 6px/token | S-01…S-07 | 已处理（侧栏真实滚动容器已由共享入口覆盖；S-07 无运行时实例见 §11-7） |
| G-2 关账弹窗 body 滚动无持久可见提示，Windows 非 overlay 未测 | 按 §2.4 重测并纳入本批 | S-05、V-01…V-04、K-02 | 已处理（headed 非 overlay 实测 vbar=6、footer 可达；1280 表体横滚条位置为既有残余 §11-4） |
| G-3 `DefaultViewBar` 始终提示；`WEB_UX_SPEC` §14.15 旧 `title` | 测量式 + 规范回写 | T-03、T-04、T-10 | 已处理（t8/t9/t10 验证） |
| G-4 库存概览刷新、搜索按钮等仅 `aria-label` | 补齐 Tooltip 且可访问名一致 | T-05、K-01 | 已处理（t10 运行时复核；既有 outbound/plan-fields 见 §11-2） |
| G-5 自定义/保留列可能绕过 `OverflowText` | 逐列核对纯文本截断 | T-02 | 已处理（列清单见 T-02） |
| G-6 工作台车辆 chips 刻意隐藏滚动条 | 列入例外并保留 | S-08、V-03 | 已处理（t7/t10 实测 hbar=0） |

### 2.7 D — 入/出库单号与柜号拆分搜索（UIC-3，2026-12-19 用户增补；同批；已实现/已验证 t13 @`22c55bc3`、评审 t14 pass）

> 来源：用户 2026-12-19 视觉验收后增补（`DECISION_LOG` UIC-3）——同一 UI-CONSISTENCY 批次内增补，不单独开批；后续与本批实现一起复验并进入本批最终候选 L3（按用户后续指示：四组 L2 完成后统一 L3）。回填口径：`已验证` 表示有独立验证/视觉证据（t13 @`22c55bc3`）；`抽测`/`静态` 按实际说明；`[ ]` 未覆盖须在 §11 说明。规范：[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §6.1/§14.19/§14.20/§11-42、[VISUAL_SPEC.md](VISUAL_SPEC.md) §9/§12-13、[LIST_DEFAULT_VIEW_SPEC.md](LIST_DEFAULT_VIEW_SPEC.md) §13、[UI_CONSISTENCY_PROPOSAL.md](UI_CONSISTENCY_PROPOSAL.md) §7。

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| D-01 | 顶部字段/标签/顺序/取消合并框 | 入库顶部为「登记时间、入库单号、柜号、货主、车号」；出库顶部为「建单时间、出库单号、柜号、客户、货主」；无「单号 / 柜号」「关键字」合并框与「支持部分单号或柜号」提示；车号仍只在入库顶部/出库高级筛选；标签为业务中文、不裁切；旧合并输入无隐藏字段参与新查询 | **已验证**（t13 @`22c55bc3`，headed 1440/1280，43/43）。入库 labels `["登记时间","入库单号","柜号","货主","车号"]`、出库 `["建单时间","出库单号","柜号","客户","货主"]`；单号唯一 `searchbox`（`搜索入库单号`/`搜索出库单号`），柜号 `textbox`（`搜索柜号`）；旧合并框/「关键字」/「支持部分单号或柜号」消失；无原生 `title`；`document-toolbar.tsx` initial/submit 删 `keyword`（t14 源码核对）。 |
| D-02 | 高级筛选抽屉去重 | 入/出库高级筛选抽屉均不再渲染 `containerNo`（柜号）字段；`documentNo` 也不进抽屉；`containerNo` 仅顶部一个入口，同一 form name 不两处渲染/同步；抽屉其余字段、宽度 480、关闭回焦、「筛选 N」徽标与 chips 计数规则不变 | **已验证**（t13 @`22c55bc3`）。两页抽屉 `drawer.getByLabel('柜号',{exact:true})` 与 `input[aria-label="搜索柜号"]` 计数 0；入库抽屉 labels 8 项（单据类型/原始状态/入账状态/仓库/商品编码/匹配方式/随货单号/登记人）、出库 7 项，均无「柜号」；Esc 关闭后焦点回「筛选」按钮（`focusReturned=true`）；`documentNo` 未进抽屉；抽屉宽度 480 未改。 |
| D-03 | API 契约：`documentNo`/`containerNo`/`keyword` | `webInboundQuerySchema`/`webOutboundQuerySchema` 增 `documentNo`（trim、max 200、默认 `''`、可选）；入库只匹配 `receipt_no` 包含、出库只匹配 `order_no` 包含；`containerNo` 复用既有口径（入库表头柜号；出库计划柜号或任意趟次柜号含已取消、`p61Ready=false` 只匹配计划）；`keyword` 原合并口径保留；`documentNo`+`containerNo`+其它条件全部 AND；未知参数仍 422；空/纯空白忽略 | **已验证**（t13 API 定向 12/12；t14 源码核对）。`documentNo: text`（`trim/max 200/default ''`，strictObject 保留）；入库 `textFilter(['r.receipt_no'], documentNo)`、出库 `textFilter(['o.order_no'], documentNo)`；`containerNo` 原口径未改；`keyword` 合并口径保留；全部 AND；空/纯空白忽略、trim、>200/未知 422。 |
| D-04 | 去重/旧库/读模型一致 | 出库多趟/取消趟命中同一单只出现 1 次，`total`/`summary`/`statusCounts`/分页不重复；`EXISTS` 不 JOIN；`matchedTotals` 仍仅在商品反查组合返回；`p61Ready=false` 旧库只拼计划柜号不报错；`documentNo` 不影响行内容/趟次/摘要；导出复用同一 predicate/参数 | **已验证**（t13 API 12/12；t14 源码核对）。出库多趟 3 趟/取消趟去重、summary/statusCounts 一致、`matchedTotals` 仅商品反查；`p61Ready=false` 谓词不含 `outbound_trips`；`web-exports/read.ts` 复用同一 schema + `listWebInbound/listWebOutbound`，`list-export.tsx` 传 `state.params` 全量，导出继承 `documentNo`；`documentNo` 不改行内容/趟次/摘要。 |
| D-05 | 旧 `keyword` 兼容与 UI 不生成 | 旧 URL `?keyword=...`、旧保存视图、旧默认视图仍被接受/查询（合并口径），显示旧条件 chip `单号 / 柜号：{值}`（两页统一、可移除）；新查询/筛选提交不生成 `keyword`（`filterValues` 不回填无输入框的 keyword、提交不携带）；旧 URL 不 422；旧视图不自动改写；旧 keyword 条件下保存视图可按当前条件捕获（仍被 `KIND_KEYS` 接受） | **已验证**（t13/t14）。`/inbound?keyword=<柜号>` 命中（合并口径）、chip `单号 / 柜号：<柜号>`、单号/柜号输入均 `''`；再点查询后 URL 不含 `keyword`（`web-lists`）；`KIND_KEYS.inbound/outbound` 保留 `keyword`（`view-entry.ts`）；旧 keyword URL→保存/默认视图 `list-default-view` 17/17；新查询不生成 keyword；旧 URL 不 422。 |
| D-06 | URL/回填/单次请求 | 提交写入 `documentNo`/`containerNo`（trim 后非空；空值不写），`page=1`、保留 `pageSize`/排序；刷新/返回/详情返回/打开抽屉/应用视图后输入与 chips 回填；`filterValues` 含 `documentNo`/`containerNo`，`conditions` 含 `documentNo`/`containerNo`；每次查询只发一次请求，无先查全部再过滤 | **已验证**（t13 @`22c55bc3`）。单号输入柜号值 Enter → URL `documentNo=<柜号>&page=1&pageSize=20`（无 `keyword`）；柜号 → `containerNo`；输入与 chips 回填；`filterValues` 增 `documentNo`、`conditions` 含 `documentNo`/`containerNo`；默认视图首请求一次带齐（无先查全部再过滤）；刷新/返回/抽屉/视图回填由 E2E 与源码覆盖。 |
| D-07 | 重置 | 顶部「重置」清 `documentNo`、`containerNo`、旧 `keyword` 与其它条件；单号/柜号输入清空、chips 清零、URL 回默认；不整页刷新；`pageSize`/排序沿用既有重置规则；重置后无残留旧值 | **已验证**（t13 @`22c55bc3`）。点击重置后两输入为空、chips 0、URL 无 `documentNo`/`containerNo`/`keyword`；`reset` 走 `state.reset()` 清业务参数；`web-lists` E2E 覆盖；不整页刷新。 |
| D-08 | 保存/默认视图与兼容 | `KIND_KEYS.inbound/outbound` 增 `documentNo`，保留 `keyword`/`containerNo`；含 `documentNo`/`containerNo` 的保存/默认视图可用且默认视图进入首查询即生效（一次请求、不改写 URL）、回填输入/chips；旧视图不含 `documentNo` 仍有效；key/结构/`WEB_LIST_VIEW_SCHEMA_VERSION` 不变；`×`/「查看全部」清除含新字段在内的业务筛选 | **已验证**（t13/t14）。保存 `documentNo+containerNo` 并设默认 → 进入 `/inbound` 首请求 `documentNo=…&containerNo=…`（无 keyword）、URL 保持空、输入与 chips 回填；顶部条 `×` 后默认条消失、输入空、chips 0、URL 无新字段；`KIND_KEYS` 增 `documentNo` 并保留 `keyword`/`containerNo`；key/结构/`WEB_LIST_VIEW_SCHEMA_VERSION` 未变；旧视图不含 `documentNo` 仍有效；`list-default-view` 17/17。 |
| D-09 | 可访问名称/键盘 | 可访问名称：`搜索入库单号`、`搜索出库单号`、`搜索柜号`；单号 `searchbox` + 搜索图标、柜号 `textbox`（不新增第二个 searchbox）；标签/aria 一致；Tab 顺序合理可达；单号/柜号 Enter 触发查询；抽屉关闭回焦、chips 键盘移除保持；不新增原生 `title` | **已验证**（t13/t14）。两页单号唯一 `searchbox`（`搜索入库单号`/`搜索出库单号`），柜号 `textbox`（`搜索柜号`）；aria/占位（`支持部分入库单号`/`支持部分出库单号`/`支持部分柜号`）一致；单号/柜号输入 Enter 触发查询（URL 更新）；抽屉 Esc 关闭回焦「筛选」；`check:hover-tooltip` exit 0（TSX 508/裸 title 0）；无新增原生 title。 |
| D-10 | 1440×960 顶部布局 | 5 个快捷条件与 4 个操作按钮全部可见/可操作；允许单行或优雅换行；标签完整不裁切、输入可见宽度 ≥120px、控件无重叠；不挤压状态 tabs/结果区；页面 `documentElement.scrollWidth <= innerWidth`、工具栏内部无横向滚动 | **已验证**（t13 @`22c55bc3`，headed 1440×960）。两页一致：5 控件宽 `280/176/128/140/124`（min 124≥120）、4 按钮、单行（工具栏高 71px）、无重叠、标签完整；`docOverflow=0`、工具栏 `scrollWidth-clientWidth=0`。 |
| D-11 | 1280×800 顶部布局 | 同 D-10；允许字段行与操作行分行；无整页横向滚动、无工具栏横向滚动；字段/按钮不裁切、不重叠、可操作 | **已验证**（t13 @`22c55bc3`，headed 1280×800）。同控件宽 `280/176/128/140/124`；操作按钮换行（y=212、总高 111px）；字段行无重叠；`docOverflow=0`、工具栏 `scrollWidth-clientWidth=0`；控件/按钮可操作。 |
| D-12 | 结果/汇总/导出/分页一致 | 入库/出库分别验证：单号字段输入柜号值不命中；柜号字段输入单号值不命中；柜号独立命中（含出库计划/任意趟/取消趟）；单号+柜号同时 AND；结果行、`total`、`summary`、`statusCounts`、分页与导出集合一致；不写库存/流水/审计（读操作零变化） | **已验证**（t13/t14）。入库：单号输入柜号 → 0 行空态；单号输入单号 → 1 行；柜号输入单号（与单号 AND）→ 0 行；柜号输入柜号 → 1 行；出库由 `web-lists` 9/9、`p21-container-w2` 11/11、API 12/12 覆盖（计划/任意趟/取消趟、互不命中、AND）；summary/statusCounts/分页/导出同 predicate（API 断言 + 源码核对）；读操作零写入（无写链改动）。 |
| D-13 | API 单测 | `apps/api/tests/p21-list-search.test.ts` 扩展（或本批定向文件）覆盖：入库/出库 `documentNo` 只匹配单号不命中柜号；`containerNo` 独立；`documentNo+containerNo` AND；`keyword` 兼容；空/trim/max 200/未知 422；出库多趟/取消趟去重与旧库分支；既有 keyword/containerNo 断言保留并通过 | **已验证**（t13 独立 12/12：`p21-list-search` + `web-lists` + `document-list-filters`；t14 复跑 `p21-list-search` 2/2）。覆盖 `documentNo` 只命中 receipt_no/order_no（不命中柜号/计划/趟次）、`containerNo` 独立、AND、`keyword` 兼容、空/trim/max 200/未知 422、出库多趟/取消趟去重、`p61Ready=false` 谓词、schema 默认/trim/max/strict；既有断言保留。 |
| D-14 | E2E 更新与新增断言 | 更新受旧合并框/旧标签/旧 chips/抽屉柜号影响的 spec 并新增拆分搜索断言：`web-lists.spec.ts`、`web-list-preferences.spec.ts`、`p21-container-w2.spec.ts`、`inbound-list.spec.ts`、`inbound-list-b.spec.ts`、`inbound-list-toolbar.spec.ts`、`document-list-filters.spec.ts`、`owner-filter.spec.ts`、`outbound.spec.ts`、`list-default-view.spec.ts`；新增断言覆盖：单号不命中柜号、柜号独立、AND、旧 keyword URL 兼容、chips、重置、抽屉无重复柜号、双宽无整页横滚；不删/不放宽既有业务断言 | **已验证**（t13 E-12 74/74，`retries=0`、`workers=1`，10.8m）。10 spec：web-lists 9、web-list-preferences 3、p21-container-w2 11、inbound-list 8、inbound-list-b 5、inbound-list-toolbar 3、document-list-filters 3、owner-filter 11、outbound 4、list-default-view 17；额外 3 spec（inbound-list-chips 3、outbound-list-b 4、date-corrections 4）11/11。测试 diff 审计（t13 §5/t14 §4）：新增 `expect(` 92 行、移除 3 行均为等强/更强替换；无 `waitForTimeout`/`sleep`/`retries`/`fixme`/`.skip`/`.only`/`force`；仅 2 处新增 `test.setTimeout(120000)`；`owner-filter` 顶部由 `getByLabel('柜号')` 改 `getByRole('textbox',{name:'搜索柜号'})`（等强更准），抽屉保留 `getByLabel('柜号',{exact:true})` 计数 0；不删/不放宽业务断言。 |
| D-15 | 契约/OpenAPI/边界 | `packages/contracts` 查询 schema、`apps/api` 谓词与 `openapi.ts` 描述更新；`npm run openapi` 生成物（`docs/api/openapi.json`/`ENDPOINTS.md`）仅预期参数/描述变化；无迁移（仍 062/124 文件/62 组）、无新路由/侧栏/权限/角色/写链/库存/导出格式/业务口径；计数保持 40/15/23/7；只改允许文件 | **已验证**（t13/t14）。t12 diff 28 文件 +477/-82：`apps/api/src` 仅 `web-lists/{inbound,outbound,openapi}.ts`；`packages/contracts/src/web-list-query.ts`；`docs/api` 仅 2 个 `documentNo` 参数 + 2 段 summary（+20/-4），`npm run openapi` 后零 diff；无迁移（62 up/62 down、124 文件、最新 062）、无路由/侧栏/权限/角色/写链/依赖变化；`routes.ts`/侧栏数据零 diff，计数保持 40/15/23/7；全部改动在 UIC-3 允许边界（`DECISION_LOG` UIC-3）。 |
| D-16 | 证据与残余 | 1440×960/1280×800 截图（入库/出库顶部、抽屉、chips/旧 keyword、拆分搜索/AND）与量测落 `.local/evidence/ui-consistency-split-search/`（不进 Git）；`README.md` 记录 SHA/浏览器/DPR/命令/退出码/结果；失败/既有 flaky 按纪律登记；`stock-details` 漂移已由 `c42e1ca2` 修复（13/13、`retries=0`、`workers=1`），非 L3、不作为本次或全量通过依据 | **已验证**（t13/t14）。t12 证据：`.local/evidence/ui-consistency-split-search/`（1440/1280 各 10 张、`measurements.json`、`README.md`；headless Chromium 证据）；t13 独立证据：`verify/`（headed Chrome 158 非 overlay，1440/1280 各 8 张、`measurements.json`、`logs/`、`README.md`，探针 43/43）；`stock-details:669/:741` 已由 `c42e1ca2` 修复（t14 单 spec 复跑 13/13，1.7m，`retries=0`、`workers=1`）；FL-05 首跑复发已登记 `docs/E2E_FLAKE_LEDGER.md`（OPEN、未关闭）；残余见 §11。 |

**D-14 更新要点（按现有实现定位，实施以 diff 为准；不删/不放宽业务断言）**：

- `web-lists.spec.ts`：入/出库搜索框改为 `搜索入库单号`/`搜索出库单号`（`searchbox`）；更新 `pages` 配置；新增拆分搜索断言（单号输入柜号值不命中、柜号输入单号值不命中、柜号独立命中、单号+柜号 AND）。
- `web-list-preferences.spec.ts`：`搜索出库单或柜号` → `搜索出库单号`（按出库单号检索）。
- `p21-container-w2.spec.ts`：出库/入库的柜号检索改用顶部 `搜索柜号`（URL 断言 `containerNo`，chip 断言 `柜号：…`）；高级筛选段改为断言抽屉无「柜号」并验证顶部入口；旧 `keyword` 可保留为直接 URL 的兼容回归。
- `inbound-list.spec.ts`：通过搜索框检索后的 URL 断言由 `keyword=` 改为 `documentNo=`；其余直接 `?keyword=` 导航保留为旧 URL 兼容回归。
- `inbound-list-b.spec.ts`：顶部标签列表改为 `登记时间、入库单号、柜号、货主、车号`；抽屉标签列表移除 `柜号`；需要搜索框回填/回显的初始 URL 改用 `documentNo`（旧 keyword 仅保留 chip/URL 兼容断言）。
- `inbound-list-toolbar.spec.ts`：保存视图参数与搜索框回显使用 `documentNo`（不再期望无输入框的 `keyword` 回填到搜索框）；布局断言改为新口径（全部字段/按钮可见、无重叠、无整页横滚），不得删无横滚/可操作断言。
- `document-list-filters.spec.ts`：通用 `searchbox`（单号字段仍为唯一 searchbox）与条件计数/保存视图回归；如 `matchObject` 需要可补 `documentNo`。
- `owner-filter.spec.ts`：出库顶部标签列表改为 `建单时间、出库单号、柜号、客户、货主`；车号仍只出现在高级筛选；可补抽屉无「柜号」断言。
- `outbound.spec.ts`：按出库单号检索的请求断言由 `keyword` 改为 `documentNo`；搜索框名称可按新 aria 更新（`搜索出库单号`）。
- `list-default-view.spec.ts`：保留旧 `keyword` 保存/默认视图兼容回归；新增（或在本 spec 扩展）含 `documentNo`/`containerNo` 的保存/默认视图首请求、回填与重置断言。
- 不新增/改名 spec；若必须新增，先同步 `tests/e2e/impact-map.json` 并按定向清单执行，禁止展开全量。

## 3. 验证命令与层级

> 所有命令由实现/验证成员在各自任务中执行，记录 SHA、执行人、命令、范围、结果/退出码、用时、证据到 `.local/ui-consistency-test-ledger.md`。验证手段必须与改动类型匹配；不把「为了留证据」扩大改动面。实际执行结果见 §8。

| ID | 层级/用途 | 命令 | 通过判据 |
|---|---|---|---|
| E-01 | L0 静态预检 | `npm run check:preflight` | exit 0（typecheck + `check:copy` + `check:design-tokens` + `check:hover-tooltip`）；新增违规/裸 title 0 |
| E-02 | L0 裸 title | `npm run check:hover-tooltip` | exit 0；TSX 裸 DOM title 为 0（唯一 iframe 语义例外） |
| E-03 | L0 token | `npm run check:design-tokens` | exit 0；新增颜色/圆角/内边距违规 0；不新增 allowlist 条目（既有 B0 不动） |
| E-04 | 构建 | `npm run build` | exit 0（严格类型 + Web 构建） |
| E-05 | 定向 Web 单测 | 新增/修改时 `npx tsx --test apps/web/tests/<file>.test.ts`；回归 `npx tsx --test apps/web/tests/list-column-autoadd.test.ts apps/web/tests/p21-web-lists.test.ts apps/web/tests/business-list-p21-helpers.test.ts`；如触及扫描器 `node --test scripts/check-hover-tooltip.test.mjs`；可选补充 `npx tsx --test apps/web/tests/*.test.ts` | 全部通过、exit 0；不修改 `npm run test` 脚本构成；不新建测试框架 |
| E-06 | L1 映射检查（只读） | `npm run test:e2e:impact -- --base=origin/master --dry-run` | 列出变更映射；因 `apps/web/src/styles/` 与 `apps/web/src/components/`（含 `OverflowText.tsx`）映射 `all`，**只做 dry-run，不执行全量展开**；记录展开结果与改用定向清单的理由 |
| E-07 | L1 定向 E2E（主套件） | `npx playwright test tests/e2e/hover-tooltip.spec.ts tests/e2e/list-default-view.spec.ts tests/e2e/shell-p12.spec.ts tests/e2e/sidebar-ia.spec.ts tests/e2e/period-close.spec.ts tests/e2e/stock-three-pages.spec.ts tests/e2e/stock-details.spec.ts tests/e2e/workbench-density.spec.ts tests/e2e/inbound-list.spec.ts tests/e2e/outbound-list.spec.ts` | 全部通过、exit 0（`retries=0`、`workers=1`，主套件独立临时库；记录每 spec 数字）；不得以「全量 E2E」替换 |
| E-08 | 视觉证据 | 真实浏览器 + `.local/evidence/ui-scroll-tooltip/` 脚本/人工 probe（1440×960、1280×800） | V-01…V-06 齐备；记录环境/量测/URL；截图不进 Git |
| E-09 | 失败处置 | 记录日志/截图/JSON 到 `.local/evidence/ui-scroll-tooltip/`；`E2E_FLAKE_LEDGER` 仅在触发既有/新增 flaky 时登记 | 失败不得用重试/放宽断言/sleep/fixme 掩盖；不得为碰绿重复同 SHA 全量；不关闭既有 FL |
| E-10 | UIC-3 API 定向单测 | `npx tsx --test apps/api/tests/p21-list-search.test.ts`（扩展后；如另拆定向文件则列明）；旧行为回归 `npx tsx --test apps/api/tests/web-lists.test.ts` | 全部通过、exit 0；覆盖单号不命中柜号、柜号独立、AND、`keyword` 兼容、空/trim/max 200/未知 422、出库多趟/取消趟去重与旧库分支；**不跑 `npm run test`** |
| E-11 | UIC-3 OpenAPI 生成与核对 | `npm run openapi`；`git diff -- docs/api` 人工核对 | 生成物仅预期 `documentNo` 参数/描述变化；无 API 路由/响应结构/权限变化；生成物随实现提交 |
| E-12 | UIC-3 定向 E2E（主套件） | `npx playwright test tests/e2e/web-lists.spec.ts tests/e2e/web-list-preferences.spec.ts tests/e2e/p21-container-w2.spec.ts tests/e2e/inbound-list.spec.ts tests/e2e/inbound-list-b.spec.ts tests/e2e/inbound-list-toolbar.spec.ts tests/e2e/document-list-filters.spec.ts tests/e2e/owner-filter.spec.ts tests/e2e/outbound.spec.ts tests/e2e/list-default-view.spec.ts` | 全部通过、exit 0（`retries=0`、`workers=1`，主套件独立临时库；记录每 spec 数字）；含拆分搜索/AND/旧 keyword/chips/重置/抽屉无重复/双宽无横滚断言；不得以「全量 E2E」替换；历史 E-07 证据不绑定新 SHA |
| E-13 | UIC-3 视觉证据 | 真实浏览器 + `.local/evidence/ui-consistency-split-search/`（1440×960、1280×800） | 入库/出库顶部工具栏、标签/输入不重叠、抽屉无柜号字段、chips（入库单号/出库单号/柜号/旧 keyword）、拆分搜索与 AND、旧 keyword URL 场景；记录 URL/视口/量测；截图不进 Git |

**禁止项（硬约束）**：

- 不跑完整 `npm run test`；不跑完整 `npm run test:e2e`；不直接执行会把 `apps/web/src/styles/`/`components/` 展开为 `all` 的 `test:e2e:impact` 运行（`--dry-run` 除外）。
- 不执行 L3、不预写 L2/L3 通过；不合并/不推送/不重建预览/不应用迁移。
- 原 UI 一致性部分不改 `apps/api`、`packages/contracts`、迁移、路由、权限、写链、打印 B9 与计费文档/代码、PDA/小程序、设计 token 全局主题；**UIC-3 增补例外仅允许 `apps/api`/`packages/contracts` 的查询参数/契约/OpenAPI 描述与相关测试（E-10/E-11/E-12），仍禁止迁移/路由/权限/写链/打印/计费/PDA/小程序/业务口径**。
- 不新增 UI 库/字体/依赖；不新增/放宽测试断言、不加 retries/sleep/fixme；不写开发样本库/预览库/生产库；不把截图/日志写进 Git。
- 发现必须扩大范围（如需改列宽/布局/业务/接口）时停下报告，不自行扩围。

## 4. 证据与检查要求

### 4.1 视口与场景（1440×960 / 1280×800 各一轮）

| 场景 | 检查点 |
|---|---|
| 侧栏（展开 208；如可行再拍折叠 64） | 1280 菜单内部滚动条为 6px/token；底部折叠控制固定、不与最后一项重叠；「滚动查看」提示仅未到底时出现；默认态 1440 无需滚动（六组全展开时内部滚动，实测 vbar=6）；折叠 64 保持；无第二滚动条 |
| 入库/出库长表 | 表内横向/纵向滚动条为 6px/token；1280 仅表内横滚、页面无横滚；左固定（勾选/序号/单号）与右固定（状态/操作）不遮挡；可操作横向滚动；纯文本单元格截断才 Tooltip |
| 库存概览 | 刷新图标按钮 hover/focus 显示 Tooltip，`aria-label` 一致；页面无整页横滚；滚动条样式一致 |
| 关账弹窗（含内滚） | `.ant-modal-body` 内滚使用细滚动条；`wrap`/遮罩不出现样式；标题与 footer 操作固定；body 滚到底时底部按钮在视口内可达；页面无横滚 |
| Drawer（含内滚，如新建/编辑/读数/调整） | Drawer body 内滚使用细滚动条；标题/吸底操作固定；宽度/布局不变；不作用于 wrap |
| 工作台车辆 chips | 横向可滚但滚动条保持隐藏（对比全局规则未被覆盖）；其余页面滚动条统一 |
| 默认视图条 | 名称未截断：无 Tooltip；名称截断：hover/focus 有 Tooltip 全名；提示条仅在截断时提示；`×` Tooltip 与 `aria-label` 一致；条高 32px、无布局位移 |
| 纯文本列（自定义渲染/保留列） | 逐列核对纯文本：截断才提示，未截断不弹；状态/业务说明列不被误改为纯文本截断提示 |
| 链接/单号 | 截断时 Tooltip 全文，focus 与点击导航保留；无双重 Tooltip |
| 入库/出库顶部工具栏（UIC-3） | 入库 5 项「登记时间、入库单号、柜号、货主、车号」、出库 5 项「建单时间、出库单号、柜号、客户、货主」标签与输入完整可见/可操作、不重叠、标签不裁切；输入可见宽度 ≥120px；允许单行或优雅换行；无「单号 / 柜号」「关键字」合并框；页面与工具栏均无横向滚动；截图 1440×960/1280×800 |
| 高级筛选抽屉（UIC-3） | 抽屉不再出现「柜号」字段（`containerNo` 仅顶部一个入口）；`documentNo` 不在抽屉；其余分组/字段/宽度/关闭回焦/「筛选 N」徽标与 chips 一致 |
| 拆分搜索/AND（UIC-3） | 入库/出库分别验证：单号输入柜号值不命中；柜号输入单号值不命中；柜号独立命中（出库含计划/任意趟/取消趟）；单号+柜号同时使用 AND；URL 参数为 `documentNo`/`containerNo`；chips 为入库单号/出库单号/柜号 |
| 旧 `keyword` 兼容（UIC-3） | 旧 URL `?keyword=...` 正常查询并显示旧 chip「单号 / 柜号：{值}」；移除/重置/新查询清除；新查询 URL 不含 `keyword`；旧保存/默认视图含 keyword 仍有效 |

### 4.2 键盘与 Tooltip 检查步骤

1. `Tab` 遍历页面：库存概览刷新、仓库/商品详情刷新与搜索、列设置、清除等纯图标按钮可达且焦点可见。
2. 键盘 focus 图标按钮：Tooltip 文案等于可访问名称；`Esc` 关闭；失焦关闭。
3. 鼠标悬停截断文本：出现全名 Tooltip；移到未截断文本：不弹。
4. focus 截断文本：可读全文；拉宽列/Resize 后不再截断时 Tooltip 关闭（ResizeObserver）。
5. 禁用控件：外层可聚焦并读到原因；禁用控件本身不可点击；原因不因标签完整显示而消失。
6. 状态/业务说明：Tooltip 解释含义而非重复完整标签；不依赖截断。
7. 页面 DOM 不出现原生 `title` 作为提示（`check:hover-tooltip` + 实际 DOM 核验）；不出现双重 Tooltip。
8. 打开弹窗/Drawer 后 `Tab` 顺序与焦点没有被滚动条样式或 Tooltip 改变；`Esc` 关闭 Tooltip 时不误关弹窗（按组件既有 Esc 语义）。
9. **UIC-3**：`Tab` 顺序为日期 → 单号 → 柜号 → 货主/客户 → 车号（如有）→ 筛选/视图/重置/查询；单号/柜号输入 `Enter` 触发一次查询；可访问名称为 `搜索入库单号`/`搜索出库单号`/`搜索柜号`；抽屉内无「柜号」字段且关闭回焦正常；chips 可键盘移除；旧 `keyword` URL 的 chip 可移除/重置清除。

### 4.3 无页面横向滚动检查

- 对 §4.1 所列页面/状态，在 1440×960 与 1280×800 分别执行：`document.documentElement.scrollWidth <= document.documentElement.clientWidth`；记录两值。
- 表格内部横向滚动允许；页面级横向滚动必须为 0；侧栏与内容区合并后不得溢出；打开 Modal/Drawer 后页面级仍无横滚。
- `tests/e2e/period-close.spec.ts` 等既有断言只作辅助，不能替代 1440/1280 视觉与量测证据。
- 1280 下表格横向滚动必须可发现、可操作（不能只依赖长表底部不可达的滚动条）；若确为既有问题，登记 residual 并说明，不得以「有滚动条」结案。
- **UIC-3**：入库/出库 `/inbound`、`/outbound` 在 1440×960 与 1280×800 下同样检查 `documentElement.scrollWidth <= clientWidth`，并额外确认 `.document-query-toolbar`/`[data-testid="list-filters"]` 内部 `scrollWidth <= clientWidth`（工具栏无横向滚动）；允许换行增加高度，不允许横向溢出或控件重叠；抽屉打开时页面级仍无横滚。

### 4.4 环境

- 至少覆盖 Chromium（注明 overlay 或非 overlay）与 **Windows 非 overlay 实际浏览器**；Firefox `scrollbar-width` 观察可选；**不用 headless 代替 Windows 实机结论**。
- 记录浏览器/版本、OS、DPR、滚动状态（静置/hover/滚动中）、页面 URL、视口、登录身份（`admin`/`operator` 如需）。
- 不写开发样本库、常驻预览库或生产库；需要数据时只用隔离临时库/只读样本。

### 4.5 证据归档

```
.local/evidence/ui-scroll-tooltip/
  README.md                 # 各轮 SHA、执行人、环境、命令与退出码、结果、截图映射、已知偏差
  logs/                     # 第 1 轮（历史）
  1440/ · 1280/             # 第 1 轮（历史，G-01/G-02 未关闭时）
  measurements.json
  round2/                   # t7 @c43ab544：README.md、logs/、1440/ 19 张、1280/ 16 张、measurements.json、failure-stock-details/
  round3/                   # t10 @fb77cf94：README.md、logs/、1440/ 12 张、1280/ 3 张、measurements.json
```

- 证据只落 `.local/`（不进 Git）；仓库内只登记结论与指针。
- 测试台账 `.local/ui-consistency-test-ledger.md`：每轮记录 SHA、执行人、层级、命令、范围、结果/数字、用时、证据路径、是否 L3（本批均为否）。
- 失败证据按既有纪律冻结（trace/error-context/截图/JSON/API 日志）；触发 flaky 登记 `E2E_FLAKE_LEDGER`；不关闭既有 FL。

## 5. 实现边界与定向文件（实施以 diff 为准）

**实际实现与修复文件（最终 diff，详见 §7）**：

- 共享滚动条：`apps/web/src/styles/scrollbar.css`（唯一入口）与 `apps/web/src/styles.css`（引入）；含侧栏真实滚动容器、表格、Modal/Drawer body、下拉/选择器/时间面板、`.ant-dropdown-menu` 与已知页内滚动容器（`.receipt-table-scroll`、`.p51-table-scroll`、`.statement-table-scroll`、`.period-list-body`、`.piece-weight-groups`、`.outbound-trip-list`、`.an-calendar-wrap`、`.stock-warehouse-facets`、`[data-testid='stock-selection-bar-wrap']`、`.custom-field-options`、`.wms-empty-state`、`[data-testid='stock-customer-image-canvas']`）；Chromium 复位块（表格 + picker）+ Firefox 降级块；无 `*`。
- Tooltip：`apps/web/src/components/OverflowText.tsx`（仅 testId/style/className 透传）；`apps/web/src/components/BusinessList/default-view-bar.tsx`（名称与提示条改测量式；× Tooltip `trigger=['hover','focus']`；保留 testid/role=status/32px）；`apps/web/src/features/reports/report-view-menu.tsx`（当前/默认名称改 `OverflowText`，移除始终 Tooltip）。
- 纯图标按钮/禁用：`features/stock/{overview-page,product-detail-page,warehouse-detail-page}.tsx`（刷新→`HintIconButton`）；`features/stock/warehouse-detail-filters.tsx`（搜索按钮受控 Tooltip）；`features/stock/list-columns.tsx`（更多操作）、`features/stock/workspace.tsx`（保存视图）；`features/master-data/owner-capability/sections.tsx`（上移/下移→`HintIconButton`）；`features/document-lines/piece-weights-field.tsx`、`features/master-data/custom-fields/custom-field-editor.tsx`、`features/master-data/select-footer.tsx`、`features/stock/bucket-switch/candidate-editor.tsx`。
- 纯文本列：`features/inbound/list-columns.tsx`、`features/outbound/list-columns.tsx`、`features/reports/columns.tsx`。
- 页内滚动容器稳定类/testid：`features/stock/query-warehouse-bar.tsx`、`components/ui/EmptyState.tsx`、`features/master-data/custom-fields/custom-field-editor.tsx`、`features/stock/workspace.tsx`、`features/stock/customer-image.tsx`（后两者以既有 testid 纳入）。
- 测试：`apps/web/tests/ui-consistency.test.ts`（新增）；`tests/e2e/{hover-tooltip,list-default-view,period-close,sidebar-ia,workbench-density}.spec.ts`。
- docs：requirements（`c2cf894e`）改 `VISUAL_SPEC`、`WEB_UX_SPEC`、`LIST_DEFAULT_VIEW_SPEC`、`PAGE_REDESIGN_SPEC`、`UI_CONSISTENCY_ACCEPTANCE`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`；收口（本提交）改 `UI_CONSISTENCY_ACCEPTANCE`、`IMPLEMENTATION_PLAN`、`VISUAL_SPEC`、`WEB_UX_SPEC`、`PRODUCT_MASTER`、`UI_CONSISTENCY_PROPOSAL`。不改打印/计费文档。

**原 UI 部分明确不改（UIC-3 例外见下）**：`apps/api/**`、`packages/contracts/**`、`apps/api/migrations/**`、`docs/api/**`、`apps/web/config/routes.ts`、侧栏菜单数据、`apps/pda/**`、`apps/miniapp/**`、`apps/web/package.json`、`PRINT_SPEC.md`、`PRINT_DESIGN_PROPOSAL.md`、计费提案与任何 B9/计费产品代码；不改布局、列宽算法、查询/导出、权限、写链与业务口径。

**UIC-3 用户增补（同一批次，不单独开批；requirements t11 `80d9db3d`、实现 t12 `22c55bc3` 已完成；独立验证 t13 通过、评审 t14 pass）**：

- **规范/验收 docs（t11 本提交）**：`UI_CONSISTENCY_PROPOSAL` §7、`WEB_UX_SPEC` §6.1/§14.19/§14.20/§11-42/修订记录、`VISUAL_SPEC` §9/§12-13、`LIST_DEFAULT_VIEW_SPEC` §13、`UI_CONSISTENCY_ACCEPTANCE`（本文件 §2.7/§3/§4/§5/§6/§11/§12）、`DECISION_LOG` UIC-3、`IMPLEMENTATION_PLAN` UI-CONSISTENCY、`PRODUCT_MASTER`；不改 `P21_SPEC`/`PAGE_REDESIGN_SPEC` 等历史规格文件（冲突处以 `WEB_UX_SPEC` §14.20 为准）。
- **允许的实现文件（预计，以 diff 为准）**：
  - 契约/API：`packages/contracts/src/web-list-query.ts`（入/出库查询 schema 增 `documentNo`）；`apps/api/src/features/web-lists/inbound.ts`（`documentNo` 只匹配 `r.receipt_no`）、`outbound.ts`（只匹配 `o.order_no`）、`openapi.ts`（描述）；`docs/api/openapi.json`/`ENDPOINTS.md`（`npm run openapi` 生成）；API 测试 `apps/api/tests/p21-list-search.test.ts`（扩展；如另拆定向文件须列明）。
  - Web：`apps/web/src/features/inbound/list-filters.tsx`、`list-copy.ts`；`apps/web/src/features/outbound/list-filters.tsx`、`list-copy.ts`；`apps/web/src/components/BusinessList/{filters.tsx,document-conditions.tsx,filter-text.ts,view-entry.ts,document-toolbar.css}`（回填/chips/视图键/顶部布局）；`apps/web/src/features/web-lists/keys.ts` 如需类型调整；仅当保存/视图参数处理需要时才触及 `document-view-menu.tsx`/`list-view-toolbar.tsx`（`viewParams` 通用时应无需）。
  - 测试：`tests/e2e/{web-lists,web-list-preferences,p21-container-w2,inbound-list,inbound-list-b,inbound-list-toolbar,document-list-filters,owner-filter,outbound,list-default-view}.spec.ts`（更新并新增断言）；`apps/web/tests/ui-consistency.test.ts`/`list-column-autoadd.test.ts` 等如涉及；不新增/改名 spec（如新增须先同步 `tests/e2e/impact-map.json`）。
  - **实际 diff（`80d9db3d..22c55bc3`，28 文件 +477/-82，均在允许边界）**：`apps/api/src/features/web-lists/{inbound,outbound,openapi}.ts`（3）；`apps/api/tests/p21-list-search.test.ts`；`packages/contracts/src/web-list-query.ts`；`docs/api/{openapi.json,ENDPOINTS.md}`；`apps/web/src` 10 个（`components/BusinessList/{document-conditions.tsx,document-toolbar.css,document-toolbar.tsx,filter-text.ts,filters.tsx,view-entry.ts}`、`features/inbound/{list-copy.ts,list-filters.tsx}`、`features/outbound/{list-copy.ts,list-filters.tsx}`）；`apps/web/tests/business-list-p21-helpers.test.ts`；10 个 E2E spec；无迁移/路由/侧栏/权限/角色/写链/依赖/打印/计费/PDA/小程序改动（t13/t14 核对）。
- **UIC-3 仍禁止**：迁移（保持 062/124 文件/62 组）、新路由/侧栏/权限点/角色、业务写链/库存/导出格式/报表明细/既有业务口径、打印/计费/PDA/小程序、UI 库/字体/依赖、全局主题；原 UI 范围的文件边界（除上列查询参数/契约/OpenAPI 与筛选链外）不变。
- **实现顺序（UIC-3，已完成至收口）**：requirements（t11 `80d9db3d`）→ 实现（t12 `22c55bc3`）→ 独立验证/视觉审计（t13 @`22c55bc3` L2/视觉通过）→ 独立评审（t14 @`22c55bc3` pass）→ 收口（t15 本提交）。按用户 2026-12-19 后续指示，L3 不再各组单独执行，待四组 L2 完成后在最终候选统一执行并另行批准；`stock-details` 漂移已由 `c42e1ca2` 修复（t14 单 spec 13/13、`retries=0`、`workers=1`），非 L3，记录见 §11-1。

**实现顺序**：requirements（t1，完成）→ 实现（t2 `92a8315a`，完成）→ 独立验证/视觉审计（t3 未通过 G-01/G-02 → t6 修复 `c43ab544` → t7 通过（历史）→ t8 修复 F-01…F-05 `9f1b721d`/`fb77cf94` → t10 对 `fb77cf94` 定向复验通过）→ 独立评审（t4 needs_revision → t9 pass）→ 收口（t5，本提交）。实现者未给自己签视觉/评审通过；发现超范围即停下报告。

## 6. 门禁状态回填区

| 阶段 | 责任 | 状态 | 证据/结论指针 |
|---|---|---|---|
| requirements（规范回写与本验收） | UI-SPEC | **已完成（2026-12-19，docs-only；t1 `c2cf894e`）** | 本文件、`VISUAL_SPEC` §6/§12、`WEB_UX_SPEC` §1.1/§9.2/§11/§14.15/修订记录、`LIST_DEFAULT_VIEW_SPEC` §5.2/§5.3、`PAGE_REDESIGN_SPEC` 列表默认视图、`DECISION_LOG` UIC-2、`IMPLEMENTATION_PLAN` UI 一致性 |
| 实现 | UI-DEV | **已完成（t2 `92a8315a`；修复 t6 `c43ab544`、t8 `9f1b721d` + 测试时序 `fb77cf94`）** | 见 §5/§7；分支 `codex/ui-consistency`；工作区干净；未合并/未推送 |
| 独立验证与视觉审计（第 1 轮） | UI-VERIFY（非实现者） | **未通过（t3 @`92a8315a`；历史）** | `.local/ui-consistency-visual-audit.md`：G-01 表格 15px / 轨道非透明、G-02 侧栏 15px 默认滚动条（principle gap）；已由 `c43ab544` 修复 |
| 独立验证与视觉审计（第 2 轮） | UI-VERIFY（非实现者） | **L2 通过 + aligned（t7 @`c43ab544`；历史，仅覆盖旧字节）** | `.local/ui-consistency-visual-audit-r2.md`、`.local/evidence/ui-scroll-tooltip/round2/`；G-01/G-02 关闭 |
| 独立验证与视觉审计（第 3 轮，收口门禁） | UI-VERIFY（非实现者） | **定向复验通过 + aligned（t10 @`fb77cf94`，绑定当前产品/测试字节）** | `.local/ui-consistency-visual-audit-r3.md`、`.local/evidence/ui-scroll-tooltip/round3/`；无 principle gap、无新失败；L2 结论，**不等于 L3** |
| 独立评审（第 1 轮） | UI-REVIEW | **needs_revision（t4 @`c43ab544`；历史）** | `.local/ui-consistency-review.md`：F-01/F-02 medium、F-03/F-04/F-05 low；由 t8 修复 `9f1b721d` 关闭 |
| 独立评审（第 2 轮） | UI-REVIEW（非实现者） | **pass（t9 @`fb77cf94`）** | `.local/ui-consistency-review-r2.md`：F-01…F-05 全部关闭，无新增 blocker/high/medium；仅评审结论，非 L3/验收 |
| 收口 | UI-CLOSEOUT | **已完成（t5，本提交，docs-only）** | 本文件 §2/§6–§11、`IMPLEMENTATION_PLAN`、`VISUAL_SPEC` §6、`WEB_UX_SPEC` §1.1/§9.2、`PRODUCT_MASTER`、`UI_CONSISTENCY_PROPOSAL`；残余见 §11 |
| 用户视觉验收 | 用户 | **通过（2026-12-19）** | 仅界面视觉；用户确认“界面视觉看看还行 同意通过”；不代表 L3、合并/推送、整体验收或生产验收 |
| `stock-details` 测试漂移修复 | UI-DEV（测试侧） | **已修复（2026-12-19，`c42e1ca2`；测试侧）** | `tests/e2e/stock-details.spec.ts:669/:741` 漂移；仅改该 spec 断言（范围标题精确等于 API 名称文案，保留不追加内部编码检查）；修复后 **13/13 通过（`retries=0`、`workers=1`）**；非 L3、非完整 E2E、不关闭 FL；详见 §11-1 |
| UIC-3 requirements（用户增补，同批） | UI-SPEC | **已完成（2026-12-19，docs-only；t11，本提交）** | 本文件 §2.7/§3/§4/§5/§6/§11/§12、`WEB_UX_SPEC` §6.1/§14.19/§14.20/§11-42、`VISUAL_SPEC` §9/§12-13、`LIST_DEFAULT_VIEW_SPEC` §13、`UI_CONSISTENCY_PROPOSAL` §7、`DECISION_LOG` UIC-3、`IMPLEMENTATION_PLAN` UI-CONSISTENCY、`PRODUCT_MASTER` |
| UIC-3 实现 | UI-DEV | **已完成（t12 `22c55bc3`，父 `80d9db3d`；28 文件 +477/-82）** | 见 §5/§7；工作区干净；未合并/未推送；未跑完整 test/E2E/L3 |
| UIC-3 独立验证与视觉审计 | UI-VERIFY（非实现者） | **L2/视觉通过（t13 @`22c55bc3`；不沿用 t10 @`fb77cf94`）** | `.local/ui-consistency-split-search-verify.md`、`.local/evidence/ui-consistency-split-search/verify/`；preflight/typecheck/build exit 0、Web 175/175、API 12/12、E-12 74/74、额外 3 spec 11/11、openapi 零 diff、headed 探针 43/43；无新发现；L2 结论，**不等于 L3** |
| UIC-3 独立评审 | UI-REVIEW（非实现者） | **pass（t14 @`22c55bc3`）** | `.local/ui-consistency-review-uic3.md`：无 blocker/high/medium；4 条 low 观察（不阻断，见 §11）；评审复跑 p21-list-search 2/2、helpers+ui-consistency 5/5、stock-details 13/13、hover-tooltip exit 0；仅评审结论，非 L3/验收 |
| UIC-3 收口 | UI-CLOSEOUT | **已完成（t15，本提交，docs-only）** | 本文件 §2.7/§6–§11、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`DECISION_LOG`（统一 L3/性能例外）、`E2E_FLAKE_LEDGER`（FL-05 复发登记，不关闭）、`TEAM_TEST_GOVERNANCE`（本轮临时例外注记）；残余见 §11 |
| L3 / 合并 / 推送 / 生产验收 | — | **未执行 / 未授权 / 未进行** | 需用户明确批准；本批未跑完整 `npm run test`/完整 `npm run test:e2e`；未 merge/push/重建预览/应用迁移；**用户 2026-12-19 指示：不再各组单独 L3，四组 L2 完成后在最终候选统一执行 L3（四组名单以用户确认/统一 L3 清单为准；另行用户批准）；当前 UI 组 L2 已完成（`22c55bc3`），其余组 L2 未完成（不虚构）** |

**收口结论（t5 / t15）**：原 UI 部分 S/T/K/V/I 矩阵按 t7/t9/t10 证据回填（最终字节 `fb77cf94`，历史）；UIC-3 增补 D-01…D-16 按 t13 @`22c55bc3` 独立 L2/视觉验证与 t14 pass 回填；当前实现/测试字节 `22c55bc3` 有独立验证（t13）与独立评审（t14）绑定；无未关闭 blocker/high/medium；§11 为不阻断残余/未覆盖项。**本结论仅代表本批 L2 证据与收口文档完成，不构成 L3、不构成合并/推送授权、不构成整体验收或生产验收通过；用户 2026-12-19 的视觉验收仅针对界面视觉，另记于文首；L3 待四组 L2 完成后统一执行并另行批准。**

**UIC-3 增补说明（t15 收口，docs-only）**：`stock-details` 测试漂移已由 `c42e1ca2` 修复（t14 单 spec 复跑 13/13、`retries=0`、`workers=1`、1.7m），不再列为未修复残余，但该结果不是 L3、不关闭任何 FL、不替代最终候选完整 L3。UIC-3（入/出库单号与柜号拆分搜索）已实现（`22c55bc3`）、独立验证（t13）与评审（t14）通过；历史 t9/t10/t5 结论仅绑定当时字节（`fb77cf94`），不绑定 `22c55bc3`；最终候选需在包含本批全部实现/测试 + UIC-3 + closeout docs 的 SHA 上执行一次完整 L3（按用户指示：四组 L2 完成后统一执行，另行用户批准），**L3 未执行**。FL-05 在 t12 首跑复发、t13 未复现，仍 OPEN（`docs/E2E_FLAKE_LEDGER.md`）。

## 7. 实现、提交与文件范围

- **分支**：`codex/ui-consistency`（基线 `master` HEAD `4873d5b3`；方案确认提交 `64d27f45`）。
- **原 UI 提交序列（`git log 64d27f45..fb77cf94`，历史收口字节）**：
  - `c2cf894e` docs(ui-consistency)：requirements——生效规范与验收合同（t1）；
  - `92a8315a` feat(web)：共享细滚动条 + 测量式 Tooltip 实现（t2，23 文件）；
  - `c43ab544` fix(web)：表格/侧栏 6px/token 修复（t6：G-01/G-02）；
  - `9f1b721d` fix(web)：评审修复 F-01…F-05（t8）；
  - `fb77cf94` test(e2e)：sidebar-ia P22 测试时序修正（t8；实现/测试 HEAD）。
- t5 收口提交：`2216fa01`（docs-only；产品/测试字节与 `fb77cf94` 相同）。
- `c42e1ca2` test(e2e)：修复 `stock-details.spec.ts:669/:741` 测试漂移（仅该 spec；13/13、`retries=0`、`workers=1`；非 L3；t11 基线 HEAD）。
- `80d9db3d` docs(ui-consistency)：UIC-3 requirements（t11，docs-only；基线 `c42e1ca2`）。
- `22c55bc3` feat(web,api)：入/出库单号与柜号拆分搜索（t12；实现/测试 HEAD，父 `80d9db3d`；28 文件 +477/-82）。
- t15 收口提交：本提交（仅 docs；产品/测试字节与 `22c55bc3` 相同；范围见下）。
- **UIC-3 实现 diff（`80d9db3d..22c55bc3`，28 文件 / +477 / −82）**：3 个 `apps/api/src` + 1 API 测试 + 1 契约 + 2 `docs/api` 生成物 + 10 个 `apps/web/src` + 1 Web 单测 + 10 个 E2E spec；无迁移/路由/侧栏/权限/写链/依赖/打印/计费/PDA/小程序。详见 §5 与 `git diff`。
- **原 UI 实现 diff（`64d27f45..fb77cf94`，34 文件 / +1089 / −130；历史收口字节）**：21 个 `apps/web/src`、6 个测试、7 个 requirements docs；无 API/契约/迁移/路由/权限/打印/计费/PDA/小程序/依赖改动。逐类清单见 §5；`git diff` 为权威。
- **t15 收口提交范围**：仅 `docs/UI_CONSISTENCY_ACCEPTANCE.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/DECISION_LOG.md`、`docs/E2E_FLAKE_LEDGER.md`、`docs/TEAM_TEST_GOVERNANCE.md`（t5 收口提交曾改的 `VISUAL_SPEC`/`WEB_UX_SPEC`/`UI_CONSISTENCY_PROPOSAL` 不在 t15 范围）。
- **状态**：收口前工作区干净（HEAD `22c55bc3`）；未合并/未推送/未重建预览/未应用迁移；L3 未执行（按用户指示待四组 L2 完成后统一执行）。

## 8. 验证命令、退出码与原始数字

### 8.1 收口门禁：t10 独立定向复验（@`fb77cf94`，headed Windows Chrome）

| 层级/用途 | 命令 | 退出码 | 原始结果 | 证据 |
|---|---|---|---|---|
| L0 | `npm run check:preflight` | 0 | typecheck + copy + design-tokens（900 文件/现有 18/新增 0/待清理 0）+ hover-tooltip（TSX 508/裸 DOM title 0） | `round3/logs/preflight.log` |
| L0 | `npm run check:hover-tooltip` | 0 | TSX 508；裸 DOM title 0 | `round3/logs/hover-tooltip.log` |
| 类型 | `npm run typecheck` | 0 | api/web/scripts 通过 | `round3/logs/typecheck.log` |
| 构建 | `npm run build` | 0 | 严格 typecheck + Web 构建成功（65.3s） | `round3/logs/build.log` |
| Web 单测 | `npx tsx --test apps/web/tests/*.test.ts` | 0 | 175 tests / 175 pass / 0 fail（7.9s） | `round3/logs/unit-web.log` |
| 定向 E2E | `npx playwright test tests/e2e/list-default-view.spec.ts tests/e2e/hover-tooltip.spec.ts tests/e2e/sidebar-ia.spec.ts` | 0 | **30 passed / 0 failed**（`retries=0`、`workers=1`；4.0m）；hover-tooltip 6/6、list-default-view 16/16、sidebar-ia 8/8 | `round3/logs/e2e-targeted.log`、`round3/logs/e2e-targeted-report.json` |
| 运行时探针 | `npx tsx .local/ui-consistency-round3-probe.mts`（headed Chrome，1440/1280） | 0 | **31 checks / 31 pass / 0 fail / 0 error**（F-01/F-02/F-04/T-05/K-01/G-01/G-02/chips） | `round3/logs/probe.log`、`round3/measurements.json` |
| 截图补充 | `.local/probe-r3-shots.mts` | 0 | 4 张 Tooltip 可见态截图 | `round3/logs/probe-shots.log`、`round3/1440/*-tooltip-visible.png` |

- **未执行**：完整 `npm run test`、完整 `npm run test:e2e`、L3、重试/放宽断言/sleep/fixme、merge/push、迁移；**未重跑 `stock-details.spec.ts`**（既有失败保留 t3/t7 冻结分类，本轮无新增失败需冻结）。验证后 `git status` 干净（HEAD `fb77cf94`）。**该历史轮次未重跑；后续 `c42e1ca2` 已修复该测试漂移，单 spec 13/13 通过（`retries=0`、`workers=1`），见 §11-1/§12；不构成 L3。**
- 探针首轮 6 条失败均为脚本假阳性（重复点击收起侧栏组、保存默认视图后名称期望、selection-bar 选择器/未溢出、客户图未溢出、搜索按钮 `.ant-input-search-button` 未命中），修正后 31/31；非产品缺陷。

### 8.2 评审复核（t9 @`fb77cf94`，只读/定向，不替代独立验证）

| 用途 | 命令 | 结果 |
|---|---|---|
| 裸 title 静态检查 | `npm run check:hover-tooltip` | exit 0；TSX 508；裸 DOM title 0 |
| 新增静态单测 | `npx tsx --test apps/web/tests/ui-consistency.test.ts` | 2 tests / 2 pass，exit 0 |
| Web 单测 | `npx tsx --test apps/web/tests/*.test.ts` | 175 pass / 0 fail，exit 0（7.0s） |
| 关键 E2E 复跑 | `npx playwright test tests/e2e/list-default-view.spec.ts -g "P10 设为默认\|P10 报表壳工具条"` | 2 passed（41.2s，exit 0）；临时库已 drop；日志 `.local/ui-consistency-review-round2-focused.log` |
| 空白/冲突 | `git diff --check c43ab544..fb77cf94` | exit 0 |
| 测试新增行扫描 | diff 扫描 `waitForTimeout\|sleep(\|retries\|fixme\|.skip\|.only\|force` | 无新增；3 条被替换旧断言为等强/更强 |
| 图标按钮/Tooltip 扫描 | `.local` 只读脚本 | 仅剩既有 `features/outbound/plan-fields.tsx:322`（非本批）；`default-view-bar`、`sections` 已消除 |

### 8.3 历史轮次（仅作历史，不作为当前字节的验证门禁）

| 轮次/对象 | 命令/用途 | 原始结果 |
|---|---|---|
| t3 @`92a8315a` | `check:preflight`、`build`、Web 单测 175/175、10 spec 定向 E2E | E2E **106 passed / 1 failed**（既有 `stock-details.spec.ts:669/:741`，12.0m，exit 1）；设计审计 **principle gap**（G-01 表格 15px/轨道非透明、G-02 侧栏 15px）→ 不放行 |
| t6 @`c43ab544`（修复 G-01/G-02） | `check:preflight`、`check:hover-tooltip`、`typecheck`、`build`、Web 单测 175/175、headed 三 spec 19/19、指标 2/2 | 均 exit 0；headed 实测表格/弹窗表格/侧栏真实滚动容器 vbar/hbar=6、thumb `rgb(216,224,229)`、track `rgba(0,0,0,0)`；日志 `.local/ui-consistency-repair-e2e-headed*.log` |
| t7 @`c43ab544` | `check:preflight`、`check:hover-tooltip`、`typecheck`、`build`（63.7s）、Web 单测 175/175、合同 10 spec 定向 E2E、视觉/量测 | 10 spec **107 passed / 1 failed**（共 108；`stock-details` 既有；exit 1，11.6m）；per-spec：hover-tooltip 6/6、inbound-list 8/8、list-default-view 16/16、outbound-list 4/4、period-close 5/5、shell-p12 6/6、sidebar-ia 8/8、stock-three-pages 36/36、workbench-density 6/6、stock-details 12/13；视觉检查 55/52 pass/3 脚本假阳性（补充探针证实并纠正为 55/55 满足）；设计审计 **aligned**（G-01/G-02 关闭）；`.local/ui-consistency-visual-audit-r2.md`、`round2/` |
| t8 @`9f1b721d`/`fb77cf94`（实现者自测） | `check:preflight`、`check:hover-tooltip`、`typecheck`、`build`、Web 单测 175/175、`list-default-view`+`hover-tooltip` 22/22、其余 9 spec、`sidebar-ia` P22 修后复跑 | `list-default-view`+`hover-tooltip` 22/22；其余 9 spec **99 passed / 2 failed**（既有 stock-details + sidebar-ia P22 时序）；修正 `fb77cf94` 后 `sidebar-ia` 8/8、P22 `--repeat-each=3` 3/3；改后 `preflight`/`hover-tooltip`/`typecheck` exit 0；旧写法 3/3 稳定失败→修正 3/3 通过，无断言删除/放宽；日志 `.local/ui-consistency-t8-*.log` |
| t4 @`c43ab544`（评审第 1 轮） | 独立只读评审 | **needs_revision**：F-01/F-02 medium、F-03/F-04/F-05 low；`.local/ui-consistency-review.md` |

### 8.4 未运行

- 完整 `npm run test`、完整 `npm run test:e2e`、L3、完整套件任意一次；未合并/推送/重建预览/应用迁移；未跑 Firefox。**按用户 2026-12-19 指示：不再各组单独 L3，四组 L2 完成后在最终候选统一执行一次 L3（另行用户批准；四组名单以用户确认/统一 L3 清单为准）；当前 L3 未执行。**

### 8.5 UIC-3 收口门禁：t13 独立 L2 验证（@`22c55bc3`，headed Windows Chrome）与 t14 评审复核

| 层级/用途 | 命令 | 退出码 | 原始结果 | 证据 |
|---|---|---|---|---|
| L0 | `npm run check:preflight` | 0 | typecheck + copy + design-tokens（900 文件/现有 18/新增 0/待清理 0）+ hover-tooltip（TSX 508/裸 DOM title 0） | `verify/logs/preflight.log` |
| 类型 | `npm run typecheck` | 0 | api/web/scripts 通过 | `verify/logs/typecheck.log` |
| 构建 | `npm run build` | 0 | 成功 | `verify/logs/build.log` |
| Web 单测 | `npx tsx --test apps/web/tests/*.test.ts` | 0 | 175 tests / 175 pass / 0 fail | `verify/logs/unit-web.log` |
| API 定向（E-10） | `npx tsx --test apps/api/tests/p21-list-search.test.ts apps/api/tests/web-lists.test.ts apps/api/tests/document-list-filters.test.ts` | 0 | **12 tests / 12 pass / 0 fail**（113.4s） | `verify/logs/api-directed.log` |
| E-12 定向 E2E（10 spec） | `npx playwright test tests/e2e/web-lists.spec.ts tests/e2e/web-list-preferences.spec.ts tests/e2e/p21-container-w2.spec.ts tests/e2e/inbound-list.spec.ts tests/e2e/inbound-list-b.spec.ts tests/e2e/inbound-list-toolbar.spec.ts tests/e2e/document-list-filters.spec.ts tests/e2e/owner-filter.spec.ts tests/e2e/outbound.spec.ts tests/e2e/list-default-view.spec.ts --workers=1 --retries=0` | 0 | **74 passed / 0 failed**（10.8m，首跑即全过）；每 spec：web-lists 9、web-list-preferences 3、p21-container-w2 11、inbound-list 8、inbound-list-b 5、inbound-list-toolbar 3、document-list-filters 3、owner-filter 11、outbound 4、list-default-view 17 | `verify/logs/e2e-e12.log`、`e2e-e12-report.json` |
| 额外 inScope（3 spec） | `npx playwright test tests/e2e/inbound-list-chips.spec.ts tests/e2e/outbound-list-b.spec.ts tests/e2e/date-corrections.spec.ts --workers=1 --retries=0` | 0 | **11 passed / 0 failed**（1.7m）；inbound-list-chips 3、outbound-list-b 4、date-corrections 4 | `verify/logs/e2e-extra3.log`、`e2e-extra3-report.json` |
| E-11 生成物同步 | `npm run openapi` + `git diff -- docs/api` | 0 | **docs/api 零 diff（生成物已同步）**；未留下修改 | `verify/logs/openapi-generate.log` |
| E-13 视觉/行为探针 | `.local/ui-consistency-split-verify.mts`（headed Chrome 158 非 overlay；1440×960 / 1280×800） | 0 | **43 checks / 43 pass / 0 fail / 0 error** | `verify/logs/probe.log`、`verify/measurements.json`、`verify/1440/`、`verify/1280/` |

- **t14 评审只读复核**：`check:hover-tooltip` exit 0（TSX 508/裸 title 0）；`p21-list-search` 2/2；`business-list-p21-helpers` + `ui-consistency` 5/5；`stock-details.spec.ts` **13/13**（1.7m，`--workers=1 --retries=0`，临时库已 drop；日志 `.local/ui-consistency-review-t14-stock-details.log`）；`git diff --check 80d9db3d..22c55bc3` exit 0；工作区干净（HEAD `22c55bc3`）。
- **t12 实现者自测（仅历史/辅助，不作为独立验证）**：`check:preflight`/`typecheck`/`build` exit 0；Web 175/175；API `p21-list-search` 2/2 + 回归 10/10；E-12 首跑 **72 passed / 2 failed**（`owner-filter` 选择器问题 + 既有 FL-05；修正后复跑 14/14、终跑 **74/74**）；额外 3 spec 11/11；`npm run openapi` 生成物仅 2 处 `documentNo` 参数与 2 段 summary；20 张 headless 截图 + measurements。日志 `.local/ui-consistency-t12-*.log`；证据 `.local/evidence/ui-consistency-split-search/`。
- **FL-05（既有 OPEN）**：t12 首跑复发 1 次（`inbound-list-toolbar` Escape 关闭视图菜单后焦点未回「视图」）；隔离单用例 **1/1 pass**（36.6s）；t12 终跑 74/74；t13 独立 E-12 首跑 **74/74 未复现**（`inbound-list-toolbar` 3/3）。**未关闭、未改 spec、未重试**；已登记 `docs/E2E_FLAKE_LEDGER.md`（UI-CONSISTENCY 段与 FL-05 行）。
- **未执行**：完整 `npm run test`、完整 `npm run test:e2e`、L3、重试/放宽断言/sleep/fixme、merge/push、迁移；验证后 `git status` 干净（HEAD `22c55bc3`）。

## 9. 独立设计审计与独立评审结论

- **独立设计审计（收口门禁，t10 @`fb77cf94`）**：**aligned，无 principle gap，无新失败**。F-01（报表工具条当前/默认名称测量式）、F-02（× Tooltip focus/Esc、owner-capability 禁用可达）、F-04（5 个内联滚动容器）、T-05/K-01（仓库详情刷新、仓库详情商品搜索、商品详情刷新）均运行时核对通过；原 G-01/G-02/chips 例外无回归。报告 `.local/ui-consistency-visual-audit-r3.md`；证据 `.local/evidence/ui-scroll-tooltip/round3/`。
- **独立评审（t9 @`fb77cf94`）**：**Verdict = pass**。上一轮 F-01（medium）、F-02（medium）、F-03/F-04/F-05（low）全部关闭；无新增 blocker/high/medium。报告 `.local/ui-consistency-review-r2.md`。
- **历史轮次**：t3 @`92a8315a` 设计审计 principle gap（G-01/G-02）；t7 @`c43ab544` L2 通过/aligned；t4 @`c43ab544` 评审 needs_revision。t7 结论仅绑定 `c43ab544`，已由 t10 对当前字节 `fb77cf94` 的定向复验取代为收口门禁；t9 的评审复跑未被当作独立验证。
- **边界**：以上均为 L2/设计审计/评审结论，**不等于 L3、不等于合并/推送授权、不等于用户验收或生产验收**。评审建议的"侧栏真实滚动容器由共享入口直接应用同一套规则"已写入 `VISUAL_SPEC` §6 与 `WEB_UX_SPEC` §1.1/§9.2；"VISUAL_SPEC 侧栏行补说明"已完成。
- **UIC-3 独立验证/视觉（t13 @`22c55bc3`）**：**L2/视觉通过，无新发现（blocking 0 / medium 0 / low 0 产品缺陷）**。API 语义、Web 字段/交互/兼容/默认视图、测试变更有效性与 1440×960/1280×800 布局均独立复核；报告 `.local/ui-consistency-split-search-verify.md`，证据 `.local/evidence/ui-consistency-split-search/verify/`。
- **UIC-3 独立评审（t14 @`22c55bc3`）**：**Verdict = pass**；无 blocker/high/medium；4 条 low 观察不阻断（见 §11-12…§11-16）。报告 `.local/ui-consistency-review-uic3.md`。t14 不沿用 t4/t9 对 `c43ab544`/`fb77cf94` 的旧 verdict；t13 不沿用 t10 @`fb77cf94`。t12 自测与 t9 评审复跑均未被当作独立验证。
- **UIC-3 边界**：以上为 L2/视觉/评审结论，**不等于 L3、不等于合并/推送授权、不等于验收通过**；L3 待四组 L2 完成后统一执行并另行批准；FL-05 保持 OPEN。

## 10. 1440×960 / 1280×800 截图与证据索引

> 全部位于 `.local/evidence/ui-scroll-tooltip/`（不进 Git）；各轮 `README.md` 记录 SHA、环境、命令、结果与文件名对应。

| 轮次 | 目录 | 1440×960 | 1280×800 | 用途 |
|---|---|---|---|---|
| 第 1 轮（历史） | `1440/`、`1280/`、`logs/`、`measurements*.json`、`failure-stock-details/` | 既有截图（G-01/G-02 未关闭时） | 既有截图 | 仅历史对照，不作为收口证据 |
| 第 2 轮（t7 @`c43ab544`，历史） | `round2/` | **19 张**：`inbound-list-1440`、`inbound-list-1440-table-scrolled-right/down`、`inbound-table-body-1440`、`inbound-table-scrollbar-corner-1440`、`sidebar-1440-all-groups-top/bottom`、`sidebar-collapsed`、`period-close-blocked-top/bottom`、`audit-drawer-top/bottom`、`workbench-chips-hidden-scrollbar`、`default-view-{untruncated,truncated-tooltip,clear-tooltip}`、`stock-overview`、`stock-overview-refresh-tooltip`、`inbound-tooltip-truncated-1440` | **16 张**：`inbound-list-1280`、`inbound-list-1280-table-scrolled-right/down`、`inbound-table-body-1280`、`inbound-table-scrollbar-corner-1280`、`sidebar-1280-all-groups-top/bottom`、`sidebar-collapsed`、`period-close-blocked-top/bottom`、`audit-drawer-top/bottom`、`workbench-chips-hidden-scrollbar`、`default-view-{untruncated,truncated-tooltip,clear-tooltip}` | 滚动条/Tooltip 主体场景 + `measurements.json`、`logs/`、`failure-stock-details/` |
| 第 3 轮（t10 @`fb77cf94`，收口门禁） | `round3/` | **12 张**：`inbound-default-view-sidebar`、`report-view-f01`、`owner-capability-disabled-tooltip`、`owner-capability-disabled-move-tooltip-visible`、`stock-customer-image`、`warehouse-detail-refresh`、`warehouse-refresh-tooltip-visible`、`warehouse-detail-search-tooltip`、`warehouse-search-tooltip-visible`、`product-detail-refresh`、`product-refresh-tooltip-visible`、`workbench-chips-hidden-scrollbar` | **3 张**：`inbound-default-view-sidebar`、`report-view-f01`、`workbench-chips-hidden-scrollbar` | F-01/F-02/F-04/T-05/K-01 运行时复核 + `measurements.json`、`logs/` |

- 关键量测（round2/round3 `measurements.json`）：见 §8.1 与 §3 各矩阵行；README 见 `round2/README.md`、`round3/README.md`。
- 失败证据：`round2/failure-stock-details/artifacts/`（trace/error-context/截图）、`round1/failure-stock-details/artifacts/`（历史）；未重试、未修改测试、未关闭任何 FL。**该 `stock-details` 漂移后续由 `c42e1ca2` 修复（13/13、`retries=0`、`workers=1`），证据保留为历史；非 L3。**
- **UIC-3 增补（t12 实现证据，headless Chromium）**：`.local/evidence/ui-consistency-split-search/` — 1440×960 / 1280×800 各 10 张（`inbound-toolbar`、`inbound-split-and`、`inbound-split-doc-miss`、`inbound-old-keyword`、`inbound-drawer`、`outbound-toolbar`、`outbound-split-and`、`outbound-split-doc-miss`、`outbound-old-keyword`、`outbound-drawer`）、`measurements.json`、`README.md`（环境：Chromium 158 headless，overlay；DPR 1；不替代 headed 非 overlay 实测）。
- **UIC-3 增补（t13 独立验证证据，headed Windows Chrome 非 overlay）**：`.local/evidence/ui-consistency-split-search/verify/` — 1440/ 8 张、1280/ 8 张（`inbound-toolbar`、`inbound-drawer`、`inbound-old-keyword`、`inbound-doc-miss`、`inbound-split-and`、`inbound-split-query-filled`、`outbound-toolbar`、`outbound-drawer`）、`measurements.json`、`logs/`（preflight/typecheck/build/unit-web/api-directed/e2e-e12/e2e-extra3/openapi-generate/probe/visual）、`README.md`。

## 11. 残余与未覆盖项（不阻断；不写成已解决）

1. **`tests/e2e/stock-details.spec.ts:669/:741` 测试/夹具漂移 — 已修复（2026-12-19，`c42e1ca2`，测试侧；不再列为未修复残余）**：`scripts/report-fixtures.ts` 的仓库名 `报表合成仓 ${code}` 含编码（引入 `573317a8`）与旧断言 `not.toContainText(scopedWarehouseCode)`（引入 `4fec31ac`）冲突，早于本批；t3/t7 冻结分类、t10 未重跑的历史记录保留。`c42e1ca2` 仅改 `tests/e2e/stock-details.spec.ts`（断言范围标题精确等于 API 名称文案 `当前只看：仓库：… · 货主 1 个（KPI 与列表均按此范围统计）`，保留“不追加内部编码”的检查；不删断言、不放宽），修复后该 spec **13/13 通过（`retries=0`、`workers=1`）**。**这是测试侧定向修复结果，不是 L3、不是完整 E2E、不代表其它 spec 或全量通过，不关闭任何 FL；最终候选仍需一次完整 L3。**
2. **第三方/既有提示残留**：ProForm 字段标签、antd Pagination/Select/Segmented 生成的既有原生 `title`；`features/outbound/plan-fields.tsx:295` 组件 `title` 与 `:322` hover-only Tooltip 图标按钮为既有、非本批 diff；`identity/account-menu.tsx:108` 账号名称始终提示为既有；均未在本批改动，建议后续一致性清理。
3. **Firefox 未实跑**：`@supports not selector(::-webkit-scrollbar)` 降级块（含 picker 与 5 个内联容器）仅静态核对；可选项，未作为通过依据。
4. **1280 表格横滚条位于表体底部**：480px 表体底部、首屏需约 90px 页面下滚可见（既有布局可发现性残余）；可达可操作，本批未改表体高度/位置，不宣称已优化。
5. **滚动条 hover 变深未做像素级对比**：验证基础/悬停两条 CSS 规则与 token 值（`rgb(216,224,229)` / `rgb(82,97,109)`）；未截图对比。
6. **`.custom-field-options` 无种子自定义字段可打开真实编辑器**：以已连接 DOM harness（真实类名/`max-height:30px`/`overflow-y:auto`）+ 源码核对实测 `vbar=6`；如后续有含多选项的自定义字段，可补真实抽屉截图。`.stock-warehouse-facets`、`stock-selection-bar-wrap`、`stock-customer-image-canvas` 现有数据不自然溢出，以真实容器 DOM 强制溢出（测后移除，未改产品代码/数据）测 6px；正常数据下不出现滚动条。
7. **picker 复位块无运行时页面实例**：当前应用无 TimePicker/`showTime`，选择器数据量无滚动；F-03 以 antd 实际生成规则的选择器特异性 + 静态断言核对（t9 接受）；如未来启用 TimePicker 或出现有滚动的选择器/浮层，需补运行时验证。
8. **截图未单独覆盖的场景**：出库长表未单独截图（`outbound-list` 4/4 通过，规则同一共享入口）；V-03 滚动条 hover 态未截图（见第 5 条）；Firefox 未截图（见第 3 条）。
9. **未逐一重测的既有提示**：T-07 仅抽测入库原始状态 2 种与关账阻断禁用原因；T-08「+N」未单列运行时（本批未改相关组件，代码核对保留）；其余既有状态/禁用/业务说明提示组件本批未触及、未逐一重测。
10. **测试时序修正（`fb77cf94`，sidebar-ia P22）**：旧写法在展开动画中滚到底导致 3/3 稳定失败，修正为等待 `scrollHeight` 稳定（`expect.poll`）后 3/3 通过；断言全部保留、无 sleep/retry/放宽，t8 ledger 与 t9 评审接受。已按团队规则说明（旧写法稳定失败、改动前后复现、调用方仅 sidebar-ia、未降覆盖）。
11. **历史门禁绑定**：t7 的验证结论仅绑定 `c43ab544`，不得作为 `fb77cf94` 的验证证据；原 UI 历史收口字节的验证门禁为 t10 @`fb77cf94`。t13/t14 仅绑定当前字节 `22c55bc3`，不沿用 t10；`stock-details` 的旧失败已由 `c42e1ca2` 修复并单 spec 13/13 通过（非 L3），本批最终候选（含 UIC-3 增补）上的完整 L3 仍未执行，按用户指示待四组 L2 完成后统一执行并另行批准。
12. **FL-05 仍 OPEN（t12 首跑复发，未关闭）**：`inbound-list-toolbar` 视图菜单 Escape 后焦点偶发未回「视图」；t12 首跑复发 1 次、隔离单用例 1/1、t12 终跑 74/74、t13 独立首跑 74/74 未复现（`inbound-list-toolbar` 3/3）；未改 spec、未重试、未改阈值/断言；已登记 `docs/E2E_FLAKE_LEDGER.md`（不关闭、不写全绿；未复现 ≠ 关闭）。
13. **`list-default-view` 新用例的共享种子残留（t14 low 观察）**：`tests/e2e/list-default-view.spec.ts:683` 新用例 `UPDATE inbound_receipts SET container_no=? WHERE receipt_no='WL-RK-000001'` 后未恢复该共享种子行；t14 核对当前无其他 spec 依赖该行柜号（`p21-container-w2` 取 `WL-RK-000239`；其他 spec 用自带 marker），不阻断本轮/当前证据；建议后续在 `finally` 恢复原值或插入独立 receipt 行。**本批未修复**（测试代码不在 t15 范围）。
14. **历史规格未改**：`P21_SPEC`/`PAGE_REDESIGN_SPEC` 等历史文件按 t11 决定未改，冲突处以 `WEB_UX_SPEC` §14.20 为准（t14 接受）；closeout 保留该指针。
15. **`documentNo` 在 `/web/exports` OpenAPI 未单列（t14 low 观察）**：导出端点文档为通用描述，既有参数亦未逐项列出；列表端点已更新 2 处 `documentNo` 参数与 2 段 summary；导出实际复用同一 schema/predicate（t14 源码核对）。不阻断；如后续要求逐参数文档可另补。
16. **UIC-3 其他残余（沿用 t13/t14，不阻断）**：旧保存/默认视图含 `keyword` 无单独“预置旧视图”E2E（由 `KIND_KEYS` 源码核对 + `list-default-view` keyword URL 17/17 + `web-lists`/`p21-container-w2` 旧 keyword URL 覆盖）；出库拆分语义由独立 E2E/API 覆盖（t13 探针只覆盖出库顶部/抽屉/布局）；6px 滚动条/Tooltip 共享代码本轮未改，完整 headed 证据沿用 round2/round3，仅抽检表格 6px 无回归；Firefox 未实跑；t12 的 20 张截图为 headless/overlay，t13 已补 headed 非 overlay 证据；**四组名单以用户确认/统一 L3 清单为准，本文件不虚构组名**。

## 12. 修订记录

- 2026-12-19（用户视觉验收）：用户查看 UI 证据后确认“界面视觉看看还行 同意通过”。仅界面视觉验收；未授权 L3、合并/推送、整体验收或生产验收；L3/合并/推送仍需用户明确批准。
- 2026-12-19：创建本文件（UI-CONSISTENCY requirements 门禁，docs-only）。建立 S/T/K/V/I/G 验收矩阵、L0/构建/定向单测/定向 E2E/视觉证据命令、1440×960 与 1280×800 证据要求、键盘/Tooltip 检查、无页面横滚检查、禁止项与门禁回填区。未改产品代码/测试/迁移、未跑测试/构建/E2E、未合并/未推送。
- 2026-12-19（t5 收口，docs-only）：按 t2/t6/t8 实现、t3（未通过）/t7（历史通过）/t10（`fb77cf94` 定向复验通过，L2 + aligned）、t4（needs_revision）/t9（`fb77cf94` pass）证据回填 §2 S/T/K/V/I/G 矩阵、§6 门禁状态、§7 提交与文件范围、§8 命令/退出码/原始数字、§9 设计审计与评审结论、§10 1440/1280 截图索引、§11 残余/未覆盖项；同步 `VISUAL_SPEC` §6 与 `WEB_UX_SPEC` §1.1/§9.2 侧栏表述为"侧栏真实滚动容器由共享入口直接应用同一套 6px/token 规则"，更新 `IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`UI_CONSISTENCY_PROPOSAL` 状态与指针。**未执行 L3、未合并/推送/重建预览/应用迁移、未用户验收/生产验收；未改产品代码/测试/迁移/契约/路由/权限/打印与计费。**
- 2026-12-19（t11，UIC-3 用户增补 requirements，docs-only）：新增 §2.7 D-01…D-16 接纳矩阵与 E-10…E-13 定向验证/证据命令；§1/§3/§4/§5/§6 增补 UIC-3 范围/边界例外（允许仅 `apps/api`/`packages/contracts` 查询参数/契约/OpenAPI 与相关测试；无迁移/路由/权限/写链）；§6 增补 `stock-details` 测试漂移已由 `c42e1ca2` 修复（13/13、`retries=0`、`workers=1`，非 L3）；§7/§8.1/§10/§11 据实更新该状态（不再列为未修复残余）并明确历史门禁仅绑定 `fb77cf94`、L3 仍待最终候选执行；同步 `UI_CONSISTENCY_PROPOSAL` §7、`WEB_UX_SPEC` §6.1/§14.19/§14.20/§11-42、`VISUAL_SPEC` §9/§12-13、`LIST_DEFAULT_VIEW_SPEC` §13、`DECISION_LOG` UIC-3、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`。**未改产品代码/测试/迁移，未跑测试/构建/E2E，未执行 L3、未合并/推送。**
- 2026-12-19（t13 UIC-3 独立 L2 验证 / t14 独立评审）：t13 在 `22c55bc3` 独立执行 `check:preflight`/`typecheck`/`build` exit 0、Web 175/175、API 定向 12/12、E-12 10 spec 74/74、额外 3 spec 11/11、`npm run openapi` 零 diff、headed 探针 43/43；t14 评审 **pass**（无 blocker/high/medium，4 条 low 观察不阻断；复跑 `stock-details.spec.ts` 13/13 确认 `c42e1ca2` 修复）。证据 `.local/ui-consistency-split-search-verify.md`、`.local/ui-consistency-review-uic3.md`、`.local/evidence/ui-consistency-split-search/verify/`。未执行 L3/完整 test/E2E、未合并/推送。
- 2026-12-19（t15 UIC-3 收口，docs-only）：按 t12 `22c55bc3`、t13 独立 L2/视觉通过、t14 pass 回填 §2.7 D-01…D-16、§6 门禁、§7 提交/文件范围、§8.5 命令/退出码/原始数字、§9 审计与评审结论、§10 UIC-3 证据索引、§11 残余（FL-05 OPEN、list-default-view 种子残留、/web/exports OpenAPI、历史规格指针等）；记录用户 2026-12-19「不再各组单独 L3、四组 L2 后统一 L3」与性能例外口径于 `DECISION_LOG`，同步 `E2E_FLAKE_LEDGER`（FL-05 t12 复发登记，不关闭）、`TEAM_TEST_GOVERNANCE` 本轮临时例外注记、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`。**未改产品/测试/迁移/契约/路由/权限/打印与计费；未跑测试/构建/E2E（沿用 t13/t14 证据并注明对象）；未执行 L3、未合并/推送/重建预览/应用迁移；四组名单以用户确认/统一 L3 清单为准，不虚构；当前 L3 未执行。**

## R2 最终收口注记（2026-12-22，t28 docs-only；不改写本文件历史 UI 结论）

- 绑定 R2 代码候选 `0bcdf8ce2dc0fbac2de167caff0352763d352f2d`；t28 docs-only 提交紧随其后。R2 范围（U-10/V01–V03、F19、F23、F13–F15、R05、F20–F22、W3 文案）已实现并完成独立验证/评审；**本文件既有 1440×960/1280×800 视觉/滚动条/Tooltip/键盘结论保持历史，不删除、不重判为失败**；R2 最终结果以 `R2_ACCEPTANCE` §10 为准。
- 最终真实 headed 主环境 Win11+Chrome 1920×1080@100%→内容区 **1920×945/DPR1**，兼容 headed 1440×960/1280×800；2560×1271/1305 仅 headless 参考，**2560×1440 原生与真实系统 125% 未实测**。
- R2 最终设计/布局结论（t27/t32）：F01/F02/F03 与 G-01/G-02 已由 t29 `601540f7` 修复、t30 复评 pass、t32 独立 headed/官方 E2E 再确认、t27 最终复评确认；库龄列 168px/“不可归龄 X 吨”7/7 完整、stock-query/report 整行取整、轻量预览 1280 默认 1168 下 longTasks=[]；无未关闭 blocker/high/medium。F04（reports-details 满数据截图/长文本/筛选折行独立 headed 证据缺口）与 F05（F22 未知结果 ref 内存/弹窗锁闭）保持 **open low**；R2-T27-L01 双标点、L02 只读模板 JSON 旧词（O-9 边界）保持 open low；R2-T27-L03 台账/文案口径已由 t28 回填。FL-09/FL-20 保持 OPEN；完整 L3/merge/push/预览/迁移未执行。
- 证据：`.local/review-rectification/r2-final-review.md`、`r2-stage-review-r2.md`、`r2-w3-reverify.md`、`.local/evidence/review-rectification/r2/`（t29 12 张 headed 截图、w3-verify/reverify、t31 日志）。
### R2 L3-R1 后的状态注记（2026-12-22，t38 docs-only；产品/界面未变）

- R2 完整 L3 第一次（`4c23599f`/代码 `0bcdf8ce`）未通过，根因全部为测试侧（API 27 旧断言、main 1 处非法正则、catalog 7 旧断言）；t34/t35/t39/t40 仅改测试，`4c23599f..d4c90c30` 56 files 均为 tests，无产品/界面/布局/契约改动；相对已审代码候选 `0bcdf8ce` 非测试/docs 改动=0。新代码候选 `d4c90c30`；t38 docs-only 提交基于该 HEAD。
- 因此本文件 §9 的布局/U-10/F01–F03/F04/F05 结论与边界、`WEB_UX_SPEC` 的 F03 轻量预览交互、t27/t32 设计审计结论保持有效、无需重审界面；F04/F05、R2-T27-L01/L02 等 open low/边界不变；FL-09/FL-20 OPEN。
- t41 复验 PASS（带 E-T41-01 环境观察：bucket-switch 冷启动 dev 代理未就绪 4 fail，暖机后同 SHA 4/4 pass，非 Playwright retry；7 specs 64 唯一 tests 有通过记录但非单次全绿）；t37 独立评审 PASS（无未关闭 blocker/high/medium）；完整 L3 第二次未执行/未通过，须用户另行明确批准；未 merge/push/预览/迁移/发布。详见 `R2_ACCEPTANCE` §11、`DECISION_LOG` R2-18…R2-20、`E2E_FLAKE_LEDGER` R2 L3-R1 段。
### R2 L3-R2 修复后的 UI/布局状态注记（2026-12-23，t48 docs-only）

- **P02 产品布局修复（t44 `314823cd`；dashboard 1280 横向溢出）**：`apps/web/src/features/analysis/dashboard.css` +7，仅新增 `@media (max-width:1366px) { .an-filters { grid-template-columns: repeat(2,minmax(0,1fr)); } }`，1280 dashboard 筛选区改为 2×2 自适应换行，四个筛选与“统计方式”两按钮完整显示、`documentElement.scrollWidth-innerWidth≤1`；1440 保持原四列单行；不缩字号/不隐藏控件/不改查询/权限/路由/文案/token；页面高度 1112→1176 仅多一行（合理）。owner-filter **11/11 pass**（五路径×1440/1280 共10组实际 overflow≤1，t46/t47 复核与截图目视）；这是本次唯一产品 CSS 改动；不改变 U-10/V01–V03 等既有桌面规格与 F19 选择条产品结论。
- **P01 测试时序（t43 `5c2d40c5`；不写产品修复）**：b6b inbound1280 勾选后 y392→407 的 15px 是列设置 Popover/Tooltip 退场期间 scrollY 23→4、文档高变化导致的 viewport 相对坐标漂移；toolbar/container/body 文档坐标 top=415/462 不变，x/w/h 不变；built-dist 探针无位移/无折行。修复仅局域 b6b spec 等待 overlay 隐藏/scrollY0/两帧 rAF 稳定并加文档坐标防御断言；b6b 4/4 pass、F19 相关 8/8、F02 5/5；**产品 F19/F02 未改、不写产品已修**。low R2-T47-O1：`column-helpers.ts` 未改，同类 overlay 时序第三次 L3 继续观察。
- E-T41-01 本次 L3 已预热 Umi dev/API 后 bucket-switch 全通过、未复现（历史保留）；E-T46-01 为 b6b 列表夹具冷启动环境观察（同 SHA b6b 隔离复跑 4/4 pass，非 Playwright retry），不关 FL、不写单次全绿；FL-09/FL-20 OPEN。t46 PASS（带 E-T46-01）、t47 PASS（绑定 `638159e1`；无未关闭 blocker/high/medium）；新代码候选 `638159e1`；**第三次完整 L3 未执行/未通过**，须用户另行明确批准并登记预算原因（t33/t42 已用2次常规 L3）；未 merge/push/预览/迁移/发布。残余 F04/F05/L01/L02/2560×1440原生/真实125%/满数据打印计费/count-variance/B9-0/U-09/实体套打继续保留。详见 `R2_ACCEPTANCE` §12、`DECISION_LOG` R2-21…R2-24、`E2E_FLAKE_LEDGER` R2 L3-R2 段。
### R2 L3-R3 后的 UI/布局状态注记（2026-12-23，t53 docs-only；无产品新修复）

- **无产品/CSS/UI 变化**：t50 `f1ad144e` 仅 `tests/e2e/analysis-dashboard.spec.ts` +15/−2，更新 P14 测试以匹配 t44/P02 已批准的 1280 dashboard 2×2 布局（≤1366 `.an-filters` 2×2，1440 保持四列单行；P02 已在 R2 L3-R2 记录、t46 owner-filter 11/11 验证）；不写产品新修复，F19/F02 等产品状态不变。
- **P14 测试同步**：1440 `.an-field` 四字段同一行（rounded top 分组 `[4]`，top distinct=1）；1280 明确两行、每行2（`[2, 2]`，top distinct=2/2×2）；其余 `.an-kpi`4/`.an-top-col`3/`.an-row-2-1 .an-section`2 仍 top distinct=1；原四字段/四KPI/三排行/两结论/对账、无横溢、1440 页高、图表 ready、卡片高度108/圆角8/字号28、URL/请求、390 移动、双宽/390 截图/metrics 全保留；无产品/CSS/其他测试改动、无删/放宽/retry/sleep/force/改阈值。t50 preflight exit0、定向16/16 pass 1.5m、--list 783/165；t51 复验 PASS（16/16 pass 1.6m，无环境复现）；t52 评审 PASS（无未关闭 blocker/high/medium）；F-L3R3-01 关闭（测试侧）。
- t49 完整 L3 第三次（候选 `1a831b06`/代码 `638159e1`）原始结果保留：unit 1344/1344、catalog 39/39、main 782/783/1 fail（唯一 P14 旧布局期望）——整体 FAIL 不改写；E-T41-01/E-T46-01 本次预热后未复现（历史保留，不关 FL）；low R2-T47-O1 保留观察；FL-09/FL-20 OPEN。新代码候选 `f1ad144e`；第四次完整 L3 未执行/未通过，须用户另行明确批准并登记预算原因（本批已用3次，不自动第四次）；未 merge/push/预览/迁移/发布。残余 F04/F05/L01/L02/2560×1440原生/真实125%/满数据打印计费/count-variance/B9-0/U-09/实体套打/t39 26 main specs 保留。详见 `R2_ACCEPTANCE` §13、`DECISION_LOG` R2-25…R2-27、`E2E_FLAKE_LEDGER` R2 L3-R3 段。

## kubai-scrollbars 方案 A 增量验收（2026-12-23，只追加；既有 §2–§13 历史保留）

> 用户 2026-12-23 确认选择 **A**：全站统一 overlay 滚动条 **§1+§2+§3**、宽表/日历等横向条 **§4 sticky**、`.wb-vehicle-chips` 交互薄条；**不做 §5/§6/§7**。本节登记新滚动条验收，不删除、不重判上文历史 6px 原生条结论；冲突处以本节及 `DECISION_LOG` KSR-1…KSR-3 为准。既有 Tooltip/键盘/侧栏 IA/R2 布局结论继续生效。

### 范围与实现

- 共享能力：`apps/web/src/components/scrollbar-overlay/`（`geometry.ts` 纯几何/时序、`probe.ts` 系统探针、`selectors.ts` 明确选择器/清让分类、`engine.ts` 单一全站控制器、`index.tsx` React 挂载）与 `apps/web/src/styles/scrollbar.css` 唯一样式入口；`app.tsx` rootContainer 挂载 `<ScrollbarOverlay />` 一次。原生滚动、溢出、wheel/keyboard/touch/scroll anchoring/find-in-page 保留；无假滚动/虚拟化/新依赖/字体；无 `*` 覆盖。
- 已接入：html 文档页面、展开侧栏真实滚动容器、折叠侧栏 Popup `.ant-menu-submenu-popup .ant-menu`、`.ant-table-body`/`.ant-table-content`、`.receipt-table-scroll`/`.p51-table-scroll`/`.statement-table-scroll`/`.period-list-body`/`.piece-weight-groups`/`.outbound-trip-list`、`.ant-modal-body`/`.ant-drawer-body`/`.ant-modal-wrap`、`.ant-select-dropdown .rc-virtual-list-holder`/`.custom-field-options`/`.ant-dropdown-menu`/`.ant-picker-dropdown .ant-picker-time-panel-column`、`.ant-pro-table-column-setting-list .ant-tree-list-holder`、`.wms-print-template-list`、`.an-calendar-wrap`、`.stock-warehouse-facets`/`[data-testid='stock-selection-bar-wrap']`/`.wms-empty-state`/`[data-testid='stock-customer-image-canvas']`、多行 `textarea`、`.wb-vehicle-chips`。
- 清让：仅滚动区实际溢出且条激活时，内容类右 padding 16px（`--wms-space-16`），菜单/弹层类（dropdown/select/picker/popover/submenu popup）10px lane（`--wms-scrollbar-menu-lane`）；`.ant-table-body`/`.ant-table-content` 例外：不追加容器 padding，保持 R2 固定列/表头对齐与 b6b/F19 的精确定量 scrollWidth（已由 b6b/list-status 回归验证，现有单元格 padding 清让操作区）；非溢出侧栏不缩内容、不改变 R2 折叠/展开宽度；Modal/Drawer body 归内容类 16px，`.ant-modal-wrap` 不补 padding。条自身全局 `pointer-events:none`，仅 hit zone/thumb 接收指针；textarea 全禁用指针以保选字。

### 验证结果（本批，L0/L2 定向；不构成完整 L3）

- `npm run check:preflight`：**exit0**；文案禁用词 0、design-token 新增 0（Web 文件 987，现有 18/待清理 0）、裸 DOM title 0。
- `npm run build`：**exit0**（typecheck + Webpack Umi v4.7.3 compiled successfully）。
- Web 单测（`npx tsx --test apps/web/tests/scrollbar-overlay.test.ts apps/web/tests/ui-consistency.test.ts apps/web/tests/print-b9.test.ts`）：**20/20 pass**（0 fail/0 skipped）。覆盖几何 cap40/min32、长度缓动 14/s、拖动比例、轨道 90%/260ms、Always/When scrolling 800ms+200ms/30% ink、probe offset 判定与 resize/focus、sticky 2px 锚点、forced-colors/reduced-motion 静态规则、选择器清单、更新后的 UI-CONSISTENCY S/print-b9 静态断言。
- 新增 headed 真实浏览器 E2E `tests/e2e/scrollbar-overlay.spec.ts`（Playwright Chromium，1440×960/1280×800，另 1280×520 sticky；`--workers=1 --retries=0`）：**11 用例全部通过**（最终代码同轮 2–11 通过；首例仅修正测试自身的临时原生条测量样式后复跑通过，非产品改动）。覆盖 page/sidebar expanded + collapsed popup/column settings/inbound table 实页、Modal（关账阻断，body 1138/720 与 1280 下 560）、Audit Drawer（4283/903）、sticky 宽表 1280×520、chips（mock 10 车号）、textarea DOM fixture、19 个剩余选择器 DOM harness、reduced-motion、forced-colors、When scrolling 模拟。
- 受影响既有定向 E2E 按新设计真实结果更新（未删业务/可访问性语义、未放宽阈值；仅旧 6px 原生条断言改为 overlay 原生隐藏/4px/cap/aria/清让/sticky 可接受状态，并增加动画/激活等待）：`hover-tooltip.spec.ts` **6/6 pass**、`sidebar-ia.spec.ts` **8/8 pass**、`period-close.spec.ts` **5/5 pass**（最终测试文件复跑；本机 warm 时）。未运行完整 `npm run test` / 完整 `npm run test:e2e` / L3。
- **R2 不变量回归**：`workbench-density.spec.ts` **6/6 pass**（chips 单行/隐藏原生条/查看全部/四档密度未回归）；`b6b-resizable-columns.spec.ts` **4/4 pass**、`list-status-layout.spec.ts` **4/4 pass**（最终 8/8）。初次跑 b6b/list-status 发现给 `.ant-table-body` 加 16px 清让 padding 会令 scrollWidth +16 且固定 status 列 alignment 偏差 15px（antd 挂载时按原生滚动条宽度插入 header scrollbar 占位列）；已改为表体不追加容器 padding，并在 `scrollbar.css` 首屏对 `.ant-table-body/.ant-table-content` 隐藏原生条使 antd `getTargetScrollBarSize` 测得 0，从而表头/表体同宽、固定列对齐而 overlay 仍零占位。最终重跑 8/8；未改/弱化 b6b 或 list-status 断言。

### 量测摘要（headed, DPR1, 实际日志 `.local/scrollbar-overlay/e2e-measurements.json`）

- 系统探针 Always：隐藏 probe `offsetWidth-clientWidth=15`；overlay bar `data-mode=always` 静止可见，ink alpha 0.4、thumb 宽 4、track alpha 0；悬停 8px/0.5、track 0.06；拖动 8px/0.6；轨道右/下内缩 3px；bar 宽/高 16 命中区。
- 表格原生隐藏增益：/inbound `.ant-table-body` 1440 从 native `clientWidth=1169` → hidden **1184**（+15），1280 `1153→1168`（+15）；`scrollbarWidth=none`、`offsetWidth-clientWidth=0`（vbar/hbar=0），表体 `paddingRight=0px`（例外见下）、`scrollWidth=2196`（保持列宽求和/固定列对齐）。页面文档 `scrollWidth-innerWidth=0`（1440/1280）；表格高度保持 440（1440，10 整行）/308（1280，7 整行）。
- thumb cap：page 1440/960 高 381.59/954 usable（≈40%）；页面 1280 高 327.95/…；inbound 表格竖 thumb 83.39/track 434（<40%）、横 471.19/track 1178；侧栏全展开高 341.59/track 854；小于 cap 的短内容仍 ≥32px（floor；tiny track 服从 cap）。
- sticky：1280×520、页面滚 100 后 `.ant-table-body` 底 630>viewport，横条 pinned 视觉轨道底=518（视口底−2），stuck 时 thumb `rgb(216,224,229)` 实色 + surface ring，悬停恢复 alpha 0.5/无 ring；滚到页面底部后条回表底不 stuck。Modal/Drawer 内横向条锚定到最近纵向滚动区（Modal body），不在视口底部压 footer。
- 菜单 lane：折叠侧栏 Popup `paddingRight=10px`、bar 宽 16/thumb 4；列设置 tree `paddingRight=10px`、track 高 274、thumb 109.6（cap）；展开侧栏实际溢出时才 `paddingRight=16px`，默认 1440 不溢出时 `paddingRight=0px` 保持原宽。
- 遮挡/层级：Modal/Drawer 打开时背景页面/侧栏条不显示、不拦截点击（reopen 复选框可点、关账表内横条可见）；动画期间控制器以 `elementsFromPoint` 防错位条截获内容；During 800ms When scrolling 静止淡出至 opacity 0，悬浮 hit zone 可再显；reduced-motion transition-duration 0s、40ms 内分页直接跳至 1044/1168；forced-colors 下 native `scrollbarWidth=auto`、nativeWidth=15、overlay root `display:none`。

### 边界与残余

- **不做**：§5 搜索标记、§6 章节刻度、§7 分组气泡；无搜索 hover 卡片/landmark/泡泡。
- **验证边界**：未跑完整单测/完整 E2E/L3，未 merge/push/预览重建/服务器写；真实系统设置 Only Always（探针 15）实测，When scrolling 以确定性 QA 开关 + 前端真实行为模拟；未实跑 Firefox、2560×1440 原生/125% 缩放、真实触屏设备；pick-time/打印模板列表/日历/部分 inline 容器用真实浏览器 DOM harness（真实选择器/样式/共享控制器）而非逐页自然数据打开；textarea 用真实页面插入的真实 `textarea` fixture 验证 pointer-events/选字（不修改产品数据）。
- 表体例外说明：`.ant-table-body`/`.ant-table-content` 的 `paddingRight` 保持 `0px`（不清让也不改现有单元格布局）；其 overlay bar 仍同为 16px hit zone/4px token 细条，横向条仍按 §4 sticky。Modal/Drawer body 与侧栏等非表体容器在实际溢出时分别保持 16px/10px 清让/菜单 lane。
- 新增/更新测试：`apps/web/tests/scrollbar-overlay.test.ts`（新）、`apps/web/tests/ui-consistency.test.ts`（S 首测改为方案 A 静态断言，T 保留）、`apps/web/tests/print-b9.test.ts`（滚动条断言改为方案 A，几何/业务保持）、`tests/e2e/scrollbar-overlay.spec.ts`（新 11 用例）、`tests/e2e/hover-tooltip.spec.ts`、`tests/e2e/sidebar-ia.spec.ts`、`tests/e2e/period-close.spec.ts`。逐文件提交与证据见 `DECISION_LOG` KSR-3 与 `.local/scrollbar-overlay/`（不进 Git）。

### kubai-scrollbars 收口补记（2026-12-23，t11/t12/t3；只追加，不改上文 t1 时数字）

- t2 首轮独立验证 **FAIL**（`verify.md`）：V-01 **medium** forced-colors active 首屏 `/inbound` 宽表右侧固定列 `.ant-table-cell-fix-end` 表头相对表体右移 15px（原始状态/入账状态/操作 x/right dx=+15；antd 首帧测得 scrollbar 0、`scrollbarCells=0`，挂载后才恢复 native 15）；V-02 **low** 清让 `padding-right:16px !important` 覆盖 `/audit` 抽屉原 24px（内容宽 672→680、右缘 1416→1424、左右不对称）。常规 Always 功能与 R2 定向回归均通过，仍按“无未关闭 medium 才 PASS”判 FAIL。
- t10 requirements gate **PASS**：修复口径落 `.local/overlay-rectification/T2-REPAIR-CRITERIA.md`（V-01 native15/scrollbarCells>0/fixed-end th/td dx≈0（原始/入账/操作）/overlay display:none/正常模式不回归；V-02 仅补原 padding<16、`/audit` 抽屉 24/24、内容宽 672、右缘 1416、hit zone 不遮内容）。
- t11 修复提交 **`2e65da13`**（父 `7cf0be43`，仅 5 文件：`apps/web/src/components/scrollbar-overlay/{engine,geometry}.ts`、`apps/web/src/styles/scrollbar.css`、`apps/web/tests/scrollbar-overlay.test.ts`、`tests/e2e/scrollbar-overlay.spec.ts`）：`@media (forced-colors: active)` 无条件对 `.ant-table-body,.ant-table-content` 首屏恢复原生条；清让 `clearanceFor` 仅当原 padding<16（菜单<10）才补 lane，不再覆盖 ≥16。
- t12 独立复验 **PASS**（`verify-r2.md`）：**V-01、V-02 均关闭**，无新增 blocker/high/medium。V-01 headed forced-colors 首屏 1440×960/1280×800：probe=15/native=15、`scrollbarCells=1`、thead 17 含 15px TH 占位、原始状态/入账状态/操作 fixed-end header/body dx=dRight=dw=0（1440 x 996/1116/1236；1280 x 836/956/1076）、overlay `display:none`、html clientWidth 1425/1440 与 1265/1280；正常模式 clientWidth 1184/1168（+15）、`scrollWidth 2196`、表高 440/308、padding 0、cells 0、16 列 dx0 不回归。V-02 `/audit` 溢出抽屉 padding 四边 24/24、clientWidth 720、内容宽 672/右缘 1416、clear 未设置、hits=[]、overlay visible（scrollHeight 4283/clientHeight 903）；Modal 0→16、menu 10、table 0 保持。
- t3 独立评审/设计审计 **PASS**（`review.md`；对象 `codex/kubai-scrollbars @ 2e65da13`）：§1–§4 sticky/§8 forced-colors/reduced-motion/touch/aria/键盘原生/token 符合；无 §5–§7、无新依赖/后端/迁移；设计 aligned、无 principle gap；旧测试断言等价或更强、未删未放宽；低风险提示不阻断（`scrollbar.css:1` 注释 KSB-1 应为 KSR-1、chips 激活条可覆盖最后一个 chip 最右 4px、motionUntil/MutationObserver 全文档触发未做性能基准）。
- 收口验证数字（不构成完整 L3）：t11 preflight exit0、build exit0、Web 单测 **21/21**、headed `scrollbar-overlay.spec` **11/11**、`b6b-resizable-columns`+`list-status-layout` **8/8**；t12 独立复验 preflight exit0、build exit0、Web 单测 21/21、independent r2 headed **6/6**、headed project specs **19/19**（scrollbar-overlay 11 + b6b 4 + list-status 4）、隔离 `p24-stock-search` **1/1**；t3 独立重跑 preflight exit0、Web 单测 21/21。**上文 t1 阶段 20/20 保留为历史；最新为 21/21。**
- **滚动条批收口 HEAD `2e65da13`；不单独跑最终 L3**，与浮层批同一最终候选 SHA 后最多 2 次最终 L3（`DECISION_LOG` OVR-11）。残余：未跑完整 test/E2E/L3；OS When scrolling 未真实切换（QA 探针模拟）；Firefox/2560×1440/真实 125%/真实触屏/稀有容器 DOM harness 沿用；`hover-tooltip`/`sidebar-ia`/`period-close`/`workbench-density` 未在 `2e65da13` 逐个重跑。未 merge/push/预览/服务器写。详见 `DECISION_LOG` KSR-4 与 `.local/scrollbar-overlay/{verify.md,verify-r2.md,review.md}`。


## 浮层审查整改批（OVR）增量验收矩阵（2026-12-23，O0；只追加；既有 §2–§13 与 KSR 节保留）

> 依据用户 2026-12-23 确认的 `kubai-overlays` 审查整改范围与 `DECISION_LOG` OVR-0…OVR-12；权威审计原文落盘 `.local/overlay-rectification/AUDIT-SOURCE.md`，逐项写域/依赖/冻结记录见 `.local/overlay-rectification/OVERLAY-SCOPE.md`。**状态：截至 O0 提交时仅为规格与验收判据登记；核心/后段实现、O-Tests、独立验证（O5）、独立评审/设计审计（O6）、最终候选与最终 L3 均未完成/未执行，本批未验收。** 后续只可追加证据与结论，不改写本节历史行。

### 通用验收口径

- **范围**：核心 P0-1…P0-9、A1–A5、A18 必做；后段 A19–A28、A7/A11/A13/A15/A16 在核心通过独立验证后启动，首次最终 L3 前冻结清单；A6/A8–A10/A12/A14/A29 与默认保持项不改。
- **不改**：token/颜色/间距/圆角/字体/动画/视觉体系、后端/API/契约/迁移/权限/路由/侧栏/业务写链；`apps/miniapp`/`apps/pda` 零改动；不新增 UI 库/浮层库/依赖/字体；不触碰未跟踪 `docs/BILLING_REDESIGN_DELIVERY_PLAN.md`。不改既有断言的强度、阈值、retries/sleep/fixme（旧共享测试只由 O-Tests 按新交互同步并保留语义）。
- **实现域验证**：`npm run check:preflight`、`npm run build`、本域/相关 Web 单测、受影响定向 E2E（`--workers=1 --retries=0`；不跑完整 test/E2E/L3）；日志/量测/证据 `.local/overlay-rectification/<domain>/`；1440×960 截图及关键浮层代表性 1280×800 存 `.local/evidence/overlay-rectification/`（不进 Git）；回传 SHA/改文件/旧→新交互/需同步旧测试清单/风险。
- **独立门禁**：O5 独立验证须以真实浏览器逐项实测/核验矩阵（含键盘 Tab/focus/Esc、触屏可达、脏关闭取消不丢输入、重名取消不写、无模板/禁用入口可达、Popconfirm/Dialog 语义），无未关闭 blocker/high/medium 才 PASS；O6 独立评审 + 设计/可访问性审计回 verdict；O7 只 docs 收口，closeout docs 先入最终候选 SHA；最终 L3 规则见 OVR-11（同一最终候选 SHA、最多 2 次、失败完整冻结后新 SHA 重跑、两次未过停止报告）。**L3 通过 ≠ FL 关闭 ≠ 可合并**；FL-09/FL-20 保持 OPEN。
- **阶段归属**：O2=`overlay-web-a`；O1=`scrollbar-web`；O3=`overlay-web-b`；O4=`overlay-web-c`；O-Tests=`overlay-tests`（t9）；O5=`scrollbar-verify`；O6=`scrollbar-reviewer`；O7 收口由 captain 另建。O1/O3/O4 核心均依赖 O2 产出的共享 Tooltip 可聚焦包装。

### 核心必做（P0-1…P0-9、A1–A5、A18）

| 编号 | 归属/阶段 | 位置（实现基线） | 验收判据（独立验证须实测/核验） | 定向证据（建议） |
|---|---|---|---|---|
| P0-1 | O1 / 核心 | `print/print-panel.tsx:705,728`；`billing/billing-print-panel.tsx:218,327` | 打印 Tooltip 内无 `<Link>`/任何可点击或可聚焦交互节点；配置入口在可交互 Popover 内为真实按钮/链接或已移出 Tooltip；含 Select/Input 的打印面板仅点击/键盘打开，hover/focus 不自动弹出；**无模板或禁用时「前往打印配置」入口仍可打开并跳转**；原模板执行/选项/按钮可用性与打印输出不变。 | O1 单测（渲染/静态 trigger、无交互子节点、入口可达）+ overlay-o1 E2E（hover 不出、click/Enter 出、无模板/禁用进配置）；1440 截图。 |
| P0-2 | O2 / 核心 | `components/BusinessList/list-view-toolbar.tsx:95`（及同名规则） | 行内保存同名**不再静默覆盖**：名称 `trim` 为空/「全部」拒绝；名称==当前视图→直接更新；命中另一已有视图→点名覆盖确认（按钮「覆盖」），取消不写、目标数据不变、输入保留；三菜单共用 O2 同一 helper（见 OVR-3）。**不得**为了通过而删掉更新当前视图/保存默认视图既有能力。 | overlay-o2 单测（规则 helper：空/全部/当前/他人/取消/确认/trim）+ E2E 实际点击三入口；旧 inbound-list-toolbar/list-default-view/reports-p20 由 O-Tests 同步。 |
| P0-3 | O3 / 核心 | `document-lines/piece-weights-field.tsx:102`；`outbound/p5-1/pending-items-panel.tsx:127`（对齐 `:160`）；`exception-packages/create-drawer.tsx:152,174` | 「清空全部件重」补确认或 Undo（取消/Undo 后件重原样保留；确认后才清空）；`assigned` 撤回与同文件 `:160` 的确认模式一致（确认按钮点名动作；取消无状态变化）；创建异常包切换货主/商品会清空已填字段前须确认，取消保留原货主/商品与已填字段，确认后按原逻辑清空。无输入时不过度弹确认。 | overlay-o3 单测 + E2E（取消保数据/确认执行）；1440 证据。 |
| P0-4 | O1 / 核心 | `print-config/template-drawer.tsx:140`（对照 `templates-tab.tsx:183`） | 抽屉「保存并启用」与列表页发布确认/说明一致：点击先出现相同发布确认/说明，取消不保存不启用、模板保持原状态；确认后才保存并启用；按钮命名动作、不改变文案风格与列表路径既有行为。 | overlay-o1 单测 + E2E（确认/取消两分支）；1440。 |
| P0-5 | O3 / 核心 | `cycle-count/create-drawer.tsx:145` | 关闭顺序/状态修正：脏关闭选「继续编辑」后抽屉保持打开或恢复打开，所有已填草稿不丢；选放弃才关闭；成功提交正常关闭；不重复弹草稿恢复/提交锁不变。 | overlay-o3 单测（状态顺序）+ E2E 继续编辑/放弃/提交。 |
| P0-6（O1） | O1 / 核心 | `billing/container-drawer.tsx:95`；`billing/fee-dialogs.tsx:242,395`；`billing/invoice-correct-modal.tsx:118` | 按 OVR-5：container（多字段配置）与 invoice-correct（候选费用表+金额对比+原因长表单）须草稿恢复或等价脏关闭确认，不能无声丢输入；fee-dialogs price/transfer（短表单）仅在已有用户输入时关闭前确认，取消留在表单且输入保留，空表单直接关；提交中关闭/遮罩遵守既有锁定。 | overlay-o1 单测（dirty 判定/取消保留/草稿恢复）+ E2E（Esc/取消/确认/提交中）；1440。 |
| P0-6（O3） | O3 / 核心 | `outbound/p5-1/plan-change-drawer.tsx:84`；`outbound/p5-1/trip-date-correction.tsx:81`；`stock/bucket-switch/create-drawer.tsx:105`；`stock/bucket-switch/retry-drawer.tsx:73`；`stock/query-attributes.tsx:1166`；`cycle-count/advanced-filters.tsx:46` | 按 OVR-5：plan-change/bucket-switch create+retry/query-attributes 方案设置（多字段/多行/配置）须草稿或等价脏关闭确认，不能无声丢输入；trip-date-correction（日期+原因+勾选短表单）仅在有输入时关闭前确认；`cycle-count/advanced-filters` 属**纯筛选**，不弹确认、不存草稿，关闭丢弃未应用筛选编辑可接受；提交中锁定与业务提交不变。 | overlay-o3 单测/E2E（dirty 关闭取消保留、继续编辑、纯筛选不弹确认）；1440。 |
| P0-6（O4） | O4 / 核心 | `statements/correction-modal.tsx:46`；`statements/generate-modal.tsx:66`；`accounting-periods/reopen-period-modal.tsx:35`；`accounts/create-account-drawer.tsx:64`；`accounts/reset-password-modal.tsx:37` | 按 OVR-5：statements correction/generate 与 create-account（短/中表单）有用户输入时关闭前确认，取消留在表单且输入保留，空表单直接关；reopen-period（原因+勾选短确认）有输入时确认、取消保留；reset-password（短密码表单）有输入才确认，**密码不写草稿/本地存储**；新建账号抽屉仍为 Drawer（默认保持）；提交中锁定不变。 | overlay-o4 单测/E2E（已输入/空表单/取消/确认/提交中；密码不落盘）；1440。 |
| P0-7（共享） | O2 / 核心（O1/O3/O4 依赖） | `apps/web/src/components/`（升级 `HintIconButton` + 新增通用可聚焦 Tooltip 包装） | 唯一共享包装存在并导出；disabled Button/无 tabIndex 的 span 外层可 Tab 聚焦、focus 可见 Tooltip、可访问名称/描述（`aria-label` 与 `aria-describedby` 或等效关联）、Esc 可关、触屏点按/聚焦可达；非交互外层不冒充可激活 `role=button`；纯文本 Tooltip 不机械改；不改颜色/字体/动画/token/布局、不新增库；O1/O3/O4 均复用且无重复 wrapper；交付回传写明导出名/API。 | overlay-o2 单测（render/focus/aria/trigger）+ E2E（键盘 Tab/focus/Esc、disabled、触摸模拟）；组件 API 说明。 |
| P0-7（O1 域） | O1 / 核心 | `print-config/page.tsx:60`；`print/report-export.tsx:326`；`print/print-panel.tsx:706`；及 print/billing/print-config 域内同类点位 | 复用 O2 共享包装（不复制）；点名 disabled Button/无 tabIndex span 可键盘聚焦、aria 关联、hover+focus；域内排查 Tooltip 未带 focus/不可达（仅按 OVR-6 规则补，不机械重写纯文本）；不损坏布局/触发/打印流程。 | overlay-o1 单测 + E2E（Tab 到达并显提示、Esc、disabled）；域内排查清单（改/不改及原因）。 |
| P0-7（O3 域） | O3 / 核心 | `outbound/p5-1/line-balance-table.tsx:111`；`outbound/plan-fields.tsx:322`；及 outbound/stock/stocktake/cycle-count/exception-packages/document-lines/inbound 域内点位 | 同上；复用 O2 共享包装；点名两处 disabled/无 tabIndex span 可达；域内按规则排查 hover+focus/可聚焦外层；不破坏密集表格/行高/布局与业务操作。 | overlay-o3 单测 + E2E（Tab/focus/Esc）+ 域内清单；1440。 |
| P0-7（O4 域） | O4 / 核心 | `catalog/groups-section.tsx:447,511`；及 statements/accounting-periods/accounts/catalog/maintenance/identity/scan-workbench（**除 footer.tsx**，见 A21）/master-data 域内点位 | 同上；复用 O2 共享包装；点名两处可达；域内按规则排查；**O4 不得改 `scan-workbench/footer.tsx`**（A21 归 O3 后段）；不机械改纯文本、不破坏布局。 | overlay-o4 单测 + E2E（Tab/focus/Esc）+ 域内清单；1440。 |
| P0-8 | O1 / 核心 | `billing/use-billing-dirty-close.ts:19`；`billing/fee-form-drawer.tsx:195` | 两处静态 `Modal.confirm` 改用 `App.useApp().modal` 或 `useLockedConfirm`（同主题/上下文）；锁定与脏关闭行为保持（取消保留输入、确认才关闭/放弃）；O1 写域不再有静态 `Modal.confirm`；无新库。 | overlay-o1 单测/静态扫描 + E2E（主题/上下文、取消/确认、提交中）；1440。 |
| P0-9（视图） | O2 / 核心 | `components/BusinessList/list-view-toolbar.tsx`；`document-view-menu.tsx`；`features/reports/report-view-menu.tsx` | 三处保存/重命名/删除/重名规则收敛为 O2 共享 helper（report-view-menu 补全重名校验）；行为矩阵按 OVR-3 全一致；默认指向/key/schema 不变；A28 三处单条本机保存视图删除统一 Popconfirm（按钮「删除」）、重命名仍 Dialog。 | overlay-o2 单测（三菜单共用规则、无漂移）+ E2E；报告旧测试同步清单给 OT。 |
| P0-9（打印触发） | O1 / 核心 | `print/print-panel.tsx:747`；`billing/billing-print-panel.tsx:237` | 两套打印触发收敛为同一规则/共享 helper（位于 O1 写域）；点击/键盘打开条件、禁用/无模板提示、hover/focus 不误开等一致；不改打印契约/输出/模板执行/权限。 | overlay-o1 单测（共享 helper/两处同行为）+ E2E。 |
| A1 | O3 / 核心 | `stocktake/create-confirm.tsx:28` | Drawer → Dialog（Modal）：新建盘点会暂停整仓的短确认；确认/取消语义与文案保持、确认按钮点名动作；不再渲染 Drawer，Esc/取消不提交、焦点行为正确；不重画视觉。 | overlay-o3 单测（DOM/role）+ E2E 确认/取消；1440。 |
| A2 | O3 / 核心 | `stocktake/void-drawer.tsx:28` | Drawer → Dialog：作废盘点/释放整仓暂停的短摘要+单原因字段；原字段/校验/原因保留、确认按钮点名「作废」；Esc/取消不提交且不丢原因；不再渲染 Drawer。 | overlay-o3 单测 + E2E；1440。 |
| A3 | O3 / 核心 | `cycle-count/void-drawer.tsx:31` | Drawer → Dialog：作废循环盘点短确认；内容/原因校验/文案保持；确认点名动作、Esc/取消不提交；焦点正确。 | overlay-o3 单测 + E2E；1440。 |
| A4 | O3 / 核心 | `exception-packages/void-drawer.tsx:31` | Drawer → Dialog：单记录终态作废+原因字段；内容/校验/文案保持，确认点名「作废」；Esc/取消不提交；焦点正确。 | overlay-o3 单测 + E2E；1440。 |
| A5 | O3 / 核心 | `inbound/confirm.tsx:12` | Popconfirm → Dialog：确认入库增库存/写审计且几乎不可逆的大影响确认；完整影响说明保留，确认按钮点名动作（如「确认入库」），确认前零写入、取消/Esc 不提交，焦点回退正确；确认后的写链/幂等/结果反馈不变。 | overlay-o3 单测 + E2E（确认前不请求/取消不写/确认一次）；1440。 |
| A18 | O3 / 核心 | `stock/workspace.tsx:1658` | 只读 hover/focus Popover → Tooltip：纯文本统计口径内容原样保留，无任何操作节点；hover+focus 可见、Esc 可关、可访问；不改变布局/触发。 | overlay-o3 单测 + E2E（hover/focus 文本一致、无交互）；1440。 |

### 同批后段（核心通过并复验后启动；纳入清单在首次最终 L3 前冻结）

| 编号 | 归属/阶段 | 位置（实现基线） | 验收判据 | 定向证据（建议） |
|---|---|---|---|---|
| A19 | **O1** / 后段 | `billing/settings-prices.tsx:332`；`billing/settings-surcharges.tsx:363`；`billing/settings-warehouse.tsx:534` | 单行可逆启停的 `modal.confirm` → **行内 Popconfirm**（保留轻确认，不改为无确认）；确认按钮点名启用/停用；取消不发请求、行状态不变；行身份/失败回滚/加载锁保持。 | overlay-o1 单测 + E2E 取消/确认。 |
| A20 | O3 / 后段 | `stock/workspace.tsx:802` | 清空已选 `modal.confirm` → Popconfirm；确认按钮点名动作；确认只清选择、取消保留已选；其余查询/行数据不变。 | overlay-o3 单测 + E2E。 |
| A21 | **O3** / 后段（写域仅 `scan-workbench/footer.tsx`，核心通过后另派） | `scan-workbench/footer.tsx:40` | 撤回最近一条计数记录 `modal.confirm` → Popconfirm；确认按钮点名「撤回」；取消不发请求、记录保留；成功/失败提示与幂等不变。**O4 不修改 footer.tsx**（O4 scan-workbench P0-7 仅其余 11 文件）。 | overlay-o3 单测 + E2E；写域 diff 核验仅 footer.tsx。 |
| A22 | O4 / 后段 | `master-data/vehicle-table.tsx:74` | 单车牌启停 `useLockedConfirm` → Popconfirm；保留锁定/防重复与确认按钮动作词；取消不请求、状态不变。 | overlay-o4 单测 + E2E。 |
| A23 | O4 / 后段 | `master-data/dictionaries/dictionary-panel.tsx:77` | 单行字典启停 `useLockedConfirm` → Popconfirm；同上。 | overlay-o4 单测 + E2E。 |
| A24 | **O4** / 后段 | `identity/sessions.tsx:14` | 单个本人会话撤销 `modal.confirm` → Popconfirm；确认按钮点名动作；取消不撤销；不扩大到批量/他人会话语义。 | overlay-o4 单测 + E2E。 |
| A25 | O4 / 后段 | `catalog/handoff-clients.tsx:43` | 单条旧客户端归属 `modal.confirm` → Popconfirm；确认按钮点名动作；取消不变；业务结果不变。 | overlay-o4 单测 + E2E。 |
| A26 | O4 / 后段 | `catalog/candidate-rebuild.tsx:20` | 单版本重建（旧版本/当前目录保留）`modal.confirm` → Popconfirm；取消不重建、旧版本/当前目录不动；确认按钮点名动作。 | overlay-o4 单测 + E2E。 |
| A27 | O4 / 后段 | `catalog/import-section.tsx:683` | 重复内容版本重建 `modal.confirm` → Popconfirm；取消不重建；确认按钮点名动作；与同文件 A15 顺序协同，不改业务规则。 | overlay-o4 单测 + E2E。 |
| A28 | O2 / 后段清单项，按 t5 合同随 P0-9 视图收敛一并实现 | `components/BusinessList/list-view-toolbar.tsx:151`（删除分支）及另两处视图菜单 | 三处单条本机保存视图删除 Modal → Popconfirm（按钮「删除」）、取消不删；重命名仍 Dialog；默认回落逻辑不变（详见 P0-9 视图）；旧测试由 OT 同步。 | overlay-o2 单测 + E2E。 |
| A7 | O3 / 后段 | `stock/query-attributes.tsx:1166` | 880 宽显示方案设置（多段配置+实时预览）Modal → Drawer；保留配置项/实时预览/校验/保存行为，不重画视觉、不丢输入（P0-6 保护保留）；Esc/关闭焦点正确。 | overlay-o3 单测 + E2E；1440/1280 代表截图。 |
| A11 | O1 / 后段 | `billing/invoice-correct-modal.tsx:118` | 720 宽候选费用勾选表+金额对比+原因 Modal → Drawer；保留校验/确认/版本冲突处理与 P0-6 脏保护；**同步现行计费规格/E2E**（billing 相关旧断言由 OT 同步）；不改写链。 | overlay-o1 单测 + E2E；1440/1280 代表截图。 |
| A13 | O4 / 后段 | `maintenance/restore-detail.tsx:13` | 90% 宽分页核验表+阶段日志 Modal → Drawer；保留分页/核验/日志信息与只读语义；关闭/焦点正确；不改恢复写链。 | overlay-o4 单测 + E2E；1440/1280。 |
| A15 | O4 / 后段 | `catalog/import-section.tsx:165` | 860 宽导入规则长表单 Modal → Drawer；保留全部字段/校验/提交与导入规则行为；不重画视觉；不改业务。 | overlay-o4 单测 + E2E。 |
| A16 | O4 / 后段 | `catalog/upload-tasks.tsx:39` | 820 宽解析错误明细表 Modal → Drawer；保留表/detail 分页/滚动/筛选与只读语义；不改上传/解析写链。 | overlay-o4 单测 + E2E；1440/1280。 |

### 保持不改（范围检查确认零改动；不列入验收通过计数）

- **A6** `outbound/draft-conflict.tsx:65`、**A8** `stock/customer-image.tsx:559`、**A9** `stock/workspace.tsx:1718`、**A10** `stock/bucket-switch/run-detail-modal.tsx:14`、**A12** `accounting-periods/close-period-modal.tsx:37`、**A14** `analysis/weekday-section.tsx:43`、**A29** `work-list/items-table.tsx:70`。
- 默认保持：少量字段短表单 Drawer（如 `accounts/create-account-drawer.tsx:64` 仍 Drawer）、可逆单行 Popconfirm、只读核对 Modal、`print/job-progress`、`statements/print.tsx:17`（打印 CSS 依赖 `.ant-modal`）、`CompactViews` Popover、报表“统计方式” Popover、`DocumentLifecycle` 抽屉、`statements/coverage` Modal、`analysis` 常规只读弹窗、`apps/miniapp`/`apps/pda` 原生弹窗、其余未列入的纯文本 Tooltip/筛选/只读详情。
- 注：上列 `scan-workbench/footer.tsx` 归 O3 的 **A21 后段**，不属于 O4 的 P0-7 范围；`stock/query-attributes.tsx` 的 P0-6 由 O3 核心先做脏保护，A7 后段再换容器；`billing/invoice-correct-modal.tsx` 的 P0-6 由 O1 核心先做脏保护，A11 后段再换容器；`catalog/import-section.tsx` 的 A15/A27 同属 O4，先后顺序由 O4 回传列明。

### 最终门禁（不在 O0 判定）

- O5 独立验证 PASS（无未关闭 blocker/high/medium）且 O6 评审/设计审计 PASS 后，才可进入最终候选；后段纳入清单在**首次最终 L3 前冻结**（`.local/overlay-rectification/OVERLAY-SCOPE.md` 冻结记录）。
- 最终 L3：同一最终候选 SHA 上完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、串行）；**最多 2 次**；第一次失败也完整跑完并冻结全部原始证据，分类/缩小复现/修复落新 SHA，第二次只在新 SHA 完整重跑；两次均未通过即停止并向用户报告，不自动第三次。数字/证据落 `.local/`；**L3 通过 ≠ FL 关闭 ≠ 可合并**；合并/push/预览需用户明确批准。

## 浮层审查整改批（OVR）最终验收结果与证据指针（2026-12-24，O7；只追加；O0 规格矩阵保留不改）

> 状态回填：核心 **PASS**（O5 独立验证 t15 @ `c201dc74` / O6 独立评审 t16 @ `c201dc74`）；后段 **PASS**（O5b t22 初验 FAIL F-O5B-01 → t24 `ea64e589` → t25 FAIL F-O5B-02 → t26 `d1c5a389` → **t27 PASS**；O6b t23 PASS @ `d1c5a389`）；F-01/F-02（low）由 t17 `1a0d3caf` 关闭；F-O5B-01/F-O5B-02 均 CLOSED；t13 hit-zone 缺陷由 t14 独立复验 PASS 关闭；滚动条 V-01/V-02 由 t12 PASS/t3 评审 PASS 关闭（KSR-4）。**最终 L3 未执行、未合并/未 push/未重建预览**。最终候选 = 本 O7 docs-only 提交（含全部代码 `d1c5a389` + 全部收尾 docs；SHA 见回传与 `.local/overlay-rectification/OVR-FINAL-CLOSE-OUT.md`）。详细报告/数字/证据见 `docs/OVERLAY_RECTIFICATION_ACCEPTANCE.md`，此处登记逐项结论与指针；O0 的判据行保持原样，存在冲突时以本最终验收节为准（只反映实际落地状态）。

### 核心逐项结果（P0-1…P0-9、A1–A5、A18）— O5/O6 PASS

| 项 | 结论 | 实际验收证据指针（摘要） |
|---|---|---|
| P0-1 打印 Tooltip/入口 | PASS | 共享 `PrintTrigger` 仅点击/键盘；配置入口移出 Tooltip 为独立链接；无模板/禁用可进配置；`print-b9`、`inbound-detail-c` 独立复跑；`overlay-o1` 6/6。见 `verify-core.md` §3、`o5/`。 |
| P0-2 同名保存视图 | PASS | `view-rules.ts`/`view-overwrite.ts`：当前视图原地更新、他人视图点名覆盖确认（「覆盖」）、取消不写且输入保留；独立 headed 场景验证 localStorage 仍原值；`overlay-o2` 5/5。见 `verify-core.md` §3、`o5/independent-core.json`。 |
| P0-3 清空件重/撤回/异常包切换 | PASS | 件重 Popconfirm 取消保留/确认清空；assigned 撤回与 `:160` 同一 Popconfirm；异常包切换有从属字段时 modal.confirm 点名清空、取消还原；`overlay-o3` 6/6、`p5-1-trips-plan` 7/7。见 `verify-core.md` §3。 |
| P0-4 模板保存并启用发布确认 | PASS | `template-drawer` 用 Popconfirm「确认发布？」/「发布」，确认前 POST 0、确认后 1 新建+1 publish；`print-b9` 独立复跑。见 `verify-core.md` §3。 |
| P0-5 继续编辑恢复抽屉 | PASS | cycle-count/异常包新建 `draft.leave` 回调内才关闭；继续编辑保持打开/草稿不丢；`overlay-o3`、`cycle-count`、`exceptions-ledger` 通过。见 `verify-core.md` §3。 |
| P0-6 关闭防丢输入 | PASS | 14 文件逐域：billing 用 `useBillingDirtyClose`/modal.confirm；plan-change/bucket-switch/query-attributes 纯函数脏判定；statements/periods/accounts 纯函数 form-dirty，有输入才确认，空/回原值直关，密码不写 storage；纯筛选 advanced-filters 不确认；`overlay-o3`/`overlay-o4`/billing 等通过。见 `verify-core.md` §3 表。 |
| P0-7 Tooltip 可访问共享包装 | PASS | 唯一 `components/HintTooltip.tsx` + `hint-tooltip-model.ts`，`HintIconButton` 委托；默认 hover+focus、disabled/无 tabIndex 外包 `tabIndex=0`/aria-label/data-hint-focusable、无 role=button、aria-describedby、Esc、hasTouch；44 文件复用无第二套；F-01/F-02 后模型覆盖自定义组件/递归标签。`overlay-o2` 6/6（含 Tag 键盘/touch）、`ui-consistency`、O5b 24/24 回归。见 `verify-core.md` §3、`verify-post.md` §3、`o2-fix/report.md`。 |
| P0-8 静态 Modal.confirm 清零 | PASS | 大小写敏感全量扫描 0 调用（仅 view-overwrite 注释说明）；billing `App.useApp().modal`/`useLockedConfirm` 上下文实例；billing E2E dirty 通过。见 `verify-core.md` §3、`review-post.md` §1。 |
| P0-9 视图/打印触发收敛 | PASS | 三视图菜单共用 view-rules/view-overwrite（P0-9 视图）；三处打印/导出触发共用 `features/print/print-trigger.tsx` PrintTrigger；report-export Popover 用 span 锚点 trigger=[]（P0-9 print）。见 `verify-core.md` §3、`overlay-o1/o2`。 |
| A1 stocktake 新建确认 | PASS | Drawer→Dialog Modal width 520，无 Drawer；取消/Esc 零建单、确认只 POST 一次；`overlay-o3`、`stocktake*` 通过。见 `verify-core.md` §3。 |
| A2 stocktake 作废 | PASS | Drawer→Dialog Modal width 480；摘要/单原因/校验/提交锁保留，Esc/取消不提交回焦；`stocktake` 8/8 等。见 `verify-core.md` §3。 |
| A3 cycle-count 作废 | PASS | Drawer→Dialog Modal width 500；内容/原因/计数保持/409 保留，Esc/取消不提交（共享 E2E）。见 `verify-core.md` §3、`review-core.md` §9（A3/A4 新 headed 专项边界）。 |
| A4 exception-packages 作废 | PASS | Drawer→Dialog Modal width 500；终态作废/原因/权限/零库存；`exceptions-ledger` 2/2。见 `verify-core.md` §3、`review-core.md` §9。 |
| A5 确认入库 | PASS | Popconfirm→Dialog Modal width 520，完整影响说明/「返回核对」；确认前零写、取消/Esc 回焦、确认只 POST 一次；失败页内 RequestError 保留可重试同键（`web-ux-b-submit` 5/5）；点击确认即收起为既有/已接受 UX。见 `verify-core.md` §3、`review-core.md` §9。 |
| A18 统计方式只读 Tooltip | PASS | Popover→antd `Tooltip`（只读文本无操作），focus/hover 可显、blur/Esc 关；`stock-three-pages` 定向 3/3（O5）+ 后段回归通过。见 `verify-core.md` §3。 |

### 后段逐项结果（A7/A11/A13/A15/A16/A19–A28）— O5b → t24 → t25 → t26 → t27 PASS；O6b PASS

| 项 | 结论 | 实际验收证据指针（摘要） |
|---|---|---|
| A19 billing 三处单行启停→行内 Popconfirm | PASS（F-O5B-01 关闭） | 三处 settings 行内 Popconfirm（动作词停用/启用、原说明/loading/只读 HintTooltip/权限/写链）；t24 加 toggleTrigger ref + rAF isConnected 回焦覆盖取消/Esc/点外/确认；t25 独立三段 cancel/esc/outside/confirmFocus 全 true、0/1 PUT `{revision:1,enabled:false}`；t27 headed 9/9 再通过。见 `verify-post.md` §3、`verify-fix.md` §3/§5、`review-post.md` §2。 |
| A11 费用单更正 Modal→720 Drawer | PASS | `InvoiceCorrectDrawer` 720px、body overflow-y auto、无 Modal 容器；保留候选费用/勾选/金额对比/原因必填/二次确认/幂等/冲突/脏关闭；O5b 独立真实组件 headed 场景（100→110、空原因拦截、Esc 保持/继续填写保留、取消放弃 0 POST、再次确认取消 0 POST、确认 1 POST 带 Idempotency-Key）；billing headed 8/8、overlay-o1b 1/1。见 `verify-post.md` §3、`review-post.md` §2。计费规格/验收已 append-only 同步。 |
| A7 StockDisplaySettings Modal→880 Drawer | PASS | 880px Drawer，多段配置/实时预览/货主覆盖/恢复默认/保存/应用保留；P0-6 脏关闭；`closeAndReturnFocus` 双 rAF + afterOpenChange + openRef，Esc/放弃后回焦 `stock-display-open`；`overlay-o3b` headed 4/4（1440/1280）、O5b 通过。见 `verify-post.md` §3、`review-post.md` §2。 |
| A20 清空已选→Popconfirm | PASS | 锚定 Popconfirm（清空已选？/不影响的说明/危险「清空已选」）；Esc/取消不写不丢选择并回焦；确认清空 0 后端写；`overlay-o3b`、`stock-three-pages`/`web-lists` 定向通过。见 `verify-post.md` §3。 |
| A21 撤回最近计数→Popconfirm | PASS | 仅 `scan-workbench/footer.tsx`；title「撤销这条清点记录」+条码+说明、确认「确认撤销」；写链/幂等键/审计不变；O5b 独立 500 场景：首失败关闭 Popconfirm+页内保守“操作结果暂时无法确认”+记录保留、可再用同 Idempotency-Key 重试成功（UX 接受）；overlay-o3b/scan-workbench 通过。见 `verify-post.md` §3/§6、`review-post.md` §2。 |
| A13 恢复报告 Modal→90% Drawer | PASS | 90% Drawer（1440 实测 1296），Steps/核验表分页/阶段日志保留；Esc/关闭回焦「查看报告」；`overlay-o4b` 5/5、maintenance-restore 定向通过。见 `verify-post.md` §3。 |
| A15 导入规则长表单 Modal→860 Drawer | PASS | 860 Drawer，字段/校验/提交/失败/关闭重置保留，回焦「新建规则」；1440/1280 证据；`overlay-o4b` 通过；同文件规则启用 Modal 保持未改。见 `verify-post.md` §3、`review-post.md` §2/§5。 |
| A16 解析错误明细 Modal→820 Drawer | PASS（1280 残余） | 820 Drawer，错误 message/明细表/空态/截断/返回关闭保留；1440 headed 通过；O6b 只读 focus probe 1/1 验证关闭回焦「查看任务结果」；**1280×800 未单独目检/E2E（记录残余）**。见 `verify-post.md` §3/§6、`review-post.md` §5/§6。 |
| A22 vehicle 单车牌启停→行内 Popconfirm | PASS | 行内「更多」受控锚定 Popconfirm；停用/启用动作词、危险态、取消 0 写/回焦、确认 1 次 PATCH；写链保留；`overlay-o4b`、`configuration-p23`/`master-p11` 定向通过。见 `verify-post.md` §3、`review-post.md` §2。 |
| A23 dictionary 单行字典启停→行内 Popconfirm | PASS | 同上（标题/描述/动作词/回焦）；取消 0 PATCH、确认原写链；O5b 定向通过；编辑抽屉内确认保持未改。见 `verify-post.md` §3。 |
| A24 本人单会话撤销→Popconfirm | PASS | 仅单个本人会话；行内 Popconfirm 危险按钮、标题/描述保留，当前会话提示/跳转保留；取消保留行、确认 DELETE；`identity.spec` 3/3、overlay-o4b 通过。见 `verify-post.md` §3。 |
| A25 旧客户端归属→Popconfirm | PASS | 锚定 Popconfirm、动作词「确认归属并记录审计」等、取消 0 写、确认原 POST/失败保留/回焦；A25 busy 仅文字改 spinner 为低风险观察；`overlay-o4b` 通过。见 `verify-post.md` §3、`review-post.md` §3。 |
| A26 candidate-rebuild 候选重建→Popconfirm | PASS | 锚定 Popconfirm（确认重建候选）；取消不重建、旧版/当前目录保留、确认走原命令；catalog-p24-flow stale 定向通过；overlay-o4b 通过。见 `verify-post.md` §3。 |
| A27 DuplicateRebuild 重复内容版本重建→Popconfirm | PASS（完整流残余） | `import-section` DuplicateRebuild 改 Popconfirm（确认重建版本/不重建，失败 message.error 可重试、回焦）；overlay-o4b 单测 9/9 + A26 同模式 E2E + 目录套件佐证；**完整上传→重复→重建数据流未直接 E2E（记录残余）**。见 `verify-post.md` §3/§6、`review-post.md` §5。 |
| A28 单条本机保存视图删除→Popconfirm | PASS（随 O2 核心） | 三处视图菜单统一 Popconfirm（按钮「删除」）、重命名仍 Dialog；默认回落保留；`overlay-o2` 5/5（后 6/6）与 `inbound-list-toolbar`/`list-default-view` 独立复跑通过。见 `verify-core.md` §3、`review-post.md` §2。 |

### 保持不改（范围检查）

- A6/A8–A10/A12/A14/A29 及默认保持项（短表单 Drawer、可逆单行 Popconfirm、只读核对 Modal、`print/job-progress`、`statements/print.tsx:17`、`CompactViews` Popover、报表统计方式 Popover、`DocumentLifecycle` 抽屉、`statements/coverage`、`analysis` 常规只读弹窗、miniapp/pda 原生弹窗等）**零改动**；`review-post.md` §1 实跑保持文件 diff 为空；`cycle-count/advanced-filters.tsx` 仍零改；`scan-workbench/footer.tsx` 仅 A21 允许。无 §5–§7 实现。

### 缺陷/Findings 关闭与残余

- **已关闭**：滚动条 V-01 medium/V-02 low（t11 `2e65da13`，t12/t3）；hit-zone 隐藏态拦截弹层（t13 `d06f284f`，t14 PASS）；F-01 low/F-02 low（t17 `1a0d3caf`，O5b/O6b）；F-O5B-01 medium（t24 `ea64e589`，t25 CLOSED/t27 维持）；F-O5B-02 medium（t26 `d1c5a389`，t27 CLOSED）。**无未关闭 blocker/high/medium**；FL-09/FL-20 保持 OPEN、未关闭/未继承例外。
- **最终验证数字（非完整 L3）**：O5 核心 101/101 + 128/128 + reports-p20 stub 12/12 + E2E 111/111；O5b 初验 132/132 单测 + 62/62 E2E（但 F-O5B-01 FAIL）；t25 排除 map 79/79、map.test 13/14 失败；t27 93/93（含 map 14/14）+ headed 9/9 + impact 选择/dry-run exit0；O6b 独立重跑 100/100 + preflight exit0 + focus probe 1/1。**不把上述写成完整 `npm run test`/完整 E2E/L3 通过。**
- **残余/边界**：**最终 L3 未执行**（待 verifier 对本 O7 docs-only 最终候选 SHA 执行，规则最多 2 次）；A16 1280×800 未单独目检/E2E；A27 完整上传→重复→重建未直接 E2E；A21 失败 UX 仅 O5b 独立 500 场景（已接受：关闭 Popconfirm+页内保守提示+同幂等键重试成功）；`stock-three-pages` 仅定向（O5 3 例、O5b/t21 4 例等）；`reports-p20.test.ts` plain tsx 既有 umi `Link` 环境 exit1（stub 12/12，不写全绿）；真实 OS When scrolling 未真实切换（QA 探针模拟）、Firefox/2560×1440/真实 125%/真实触屏未实跑、稀有容器 DOM harness；A3/A4 无实现方新 headed Esc 专项、异常包切换确认无浏览器专项；Drawer 焦点陷阱内部顺序沿用 antd 默认、A11 关闭回焦未单独断言、rc-trigger 短时 Esc 栈既有行为；A5 点击确认即收起、失败页内 RequestError；`overlay-o4b.spec` 7 处 `waitForTimeout(400)` 仅截图 settle；low 观察 A25 busy spinner/A23 默认焦点/A11 Drawer 遮罩关可触发脏确认；滚动条低风险提示（注释 KSB-1 应为 KSR-1、chips 4px 激活条可覆末 chip 最右 4px、motionUntil/MutationObserver 无性能基准）。证据均落 `.local/`（不进 Git）。

### 最终候选与最终 L3

- 最终候选 = 本 O7 docs-only 提交（含滚动条批 + 浮层批全部代码与全部收尾 docs；代码 HEAD `d1c5a389`，O0 docs `65662639`）。最终候选 SHA 由回传与 `.local/overlay-rectification/OVR-FINAL-CLOSE-OUT.md` 登记。
- 最终 L3：同一最终候选 SHA 上完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`workers=1`、`retries=0`、独立临时库、串行、清端口/临时库/缓存）；**最多 2 次**；第一次失败也完整跑完并冻结全部原始证据，分类/缩小复现/修复落新 SHA，第二次只在新 SHA 完整重跑；两次未过停止报告用户，不自动第三次；通过后不再追加提交（含 docs）；**L3 通过 ≠ FL 关闭 ≠ 可合并**；合并/push/预览需用户明确批准。
- 报告指针：`.local/overlay-rectification/{verify-core.md,review-core.md,verify-post.md,verify-fix.md,review-post.md}`、`docs/OVERLAY_RECTIFICATION_ACCEPTANCE.md`；原始日志/量测/截图 `.local/overlay-rectification/{o1,o2,o3,o4,o5,o1b,o3b,o4b,o5b,t13,tests,tests-p,t24,t25,t26,t27}/`、`.local/evidence/overlay-rectification/`、`.local/scrollbar-overlay/{verify.md,verify-r2.md,verify-hitbox.md,review.md}`。

## 浮层审查整改批（OVR）最终 L3 R1 结果、修复与重验（2026-12-24，O8；只追加；不改历史结论）

> 状态：O7 候选 `e3c60bf7` 第一次完整最终 L3（t29 / R1）**FAIL**，不写 L3 通过；t30 `1e53b651` 修 R1-09 + R1-04..07；t31 `03da66d1` 修 R1-03/R1-08/R1-02/同步 R1-01/R1-10；O9 t32 独立定向复验 **PASS（18/18，非完整 L3）**；O8 docs-only 提交为新最终候选（父 `03da66d1`；SHA 见回传/`.local/overlay-rectification/OVR-FINAL-CLOSE-OUT.md`）。**第二次（最后一次）完整最终 L3 未执行**；FL-09/FL-20 保持 OPEN、未关闭/未继承例外；未 merge/push/预览/服务器。历史 O7 验收节保留其当时状态，本节补 R1 实际结果。

### R1 完整运行数字（t29 @ `e3c60bf7`，2026-12-24 05:24–08:45）

- `npm run test`：**PASS 1344/1344**（exit0；无 fail/skip/cancelled/todo；≈86.1m）。
- `npm run test:e2e`：**exit1**；主套件 **812 passed / 9 failed / 0 skipped / 0 flaky**（821；1h40m56s）；目录套件 **38 passed / 1 failed / 0 skipped / 0 flaky**（39；13m30s）；主未短路目录、两套完整执行；合计 **850 passed / 10 failed**；**无 FL-09/FL-20 命中**。整体 FAIL，不以 unit 全绿抵销 E2E 失败；同 SHA 不重跑；不自动第二次。
- 失败证据先冻结：`.local/evidence/final-l3/r1/{unit.log,unit.exit,e2e-console.log,e2e.exit,e2e-artifacts/,catalog-test-results/,failures.json,failures-summary.txt,isolation/}`；报告 `.local/overlay-rectification/final-l3-r1.md`。隔离复现仅作分类参考，不计 L3。

### R1-01…R1-10 结果矩阵

| R1 | 首跑（@e3c60bf7，workers=1/retries=0） | 隔离复现/根因 | 修复/独立定向验证（t30 `1e53b651`、t31 `03da66d1`、t32 O9） | 状态（O8 时点） |
|---|---|---|---|---|
| R1-01 | main `master-dropdown.spec.ts:25:3` 1280「主数据面板宽度、单页、多页、空态与复制 1280」footer 按钮不可聚焦断言 fail（弹层仍展开；1440 通过） | 整 spec 隔离 2/2 passed（1.7m）；环境/共享状态时序：整套件负载下 Escape 后 `inert` 状态提交晚于同步求值→测试等待缺口；非确定性 | t31 Escape 后加 `await expect(popup).toBeHidden()` 再原 footer 断言（无阈值/sleep）；t32 独立 headless master-dropdown 1440&1280 均 passed（7.7s/9.5s） | **OPEN/待复现（FL-26 观察，未关闭；不称 L3）**；未 repeat5 |
| R1-02 | main `master-import.spec.ts:85:1` P2-6 dialog=0 实得 1（5s；剩批次「正在核对」） | 隔离 1/1 failed（同断言）；后确认根因是**预期 HintTooltip 焦点行为**（O4 「导入批次」按钮 hover+focus；关闭 ImportDrawer 焦点回按钮自动显示 hint，首 Esc 只关 hint、次 Esc 才关下层 BatchDrawer），非产品缺陷 | t31 按真实两段 Esc 层级同步断言+保留后续原断言；t32 独立 P2-6 passed（7.6s），根因与源码/DOM 一致 | **CLOSED（测试同步/根因确认；无产品改动）** |
| R1-03 | main `master-p11.spec.ts:271` 旧库 058 导入禁用 wrapper 期望 aria-label=禁用原因、实得「导入客户」 | 隔离 1/1 failed；O2 共享 HintTooltip 语义变化：wrapper 可读名=可见名（导入客户），禁用原因由 focus Tooltip/aria-describedby 承载；旧断言漂移 | t31 更强断言：按钮 disabled、wrapper data-hint-focusable/tabindex0/aria-label 导入客户/无 role=button、focus 后 role=tooltip 含禁用原因且 aria-describedby 指向、click/Enter 不导入、Esc 关提示回 wrapper 焦点；t32 旧库 058 passed（3.7s） | **CLOSED** |
| R1-04 | main `scrollbar-overlay.spec.ts:172` 页+表几何期望 Always 竖条 visible=true，headless probeWidth=0→mode=scroll 静息 hidden | 隔离 4 failed/7 passed（同 4 条）；环境/测试假设：默认 headless When-scrolling 正常，spec 无 probeWidth 分支；产品行为正常 | t30 加 probeScrollbarWidth 分支：Always 原断言保留；headless 断言 mode=scroll/静息 hidden/native gain0/宽高对齐等；t32 headless 全 spec 11/11 passed（含该用例） | **CLOSED（headless 分支实测；Always headed 由 t30 自测 11/11，t32 未独立 headed）** |
| R1-05 | main `scrollbar-overlay.spec.ts:528` modal/audit drawer 竖条 visible expected true→false | 同 R1-04（headless When-scrolling 静息 hidden） | t30 headless 先断静息 hidden，再真实 scrollTop 后 poll visible 并保留 padding16/标题底栏固定等断言；t32 passed（6.9s） | **CLOSED** |
| R1-06 | main `scrollbar-overlay.spec.ts:724` textarea native.gain expected >0→0 | 同 R1-04（headless probe=0 原生条本身 0 宽，无 gain） | t30 headless 断 gain=0/withNative=hidden 并保留 pointer-events none/选区/几何断言；t32 passed（4.2s） | **CLOSED** |
| R1-07 | main `scrollbar-overlay.spec.ts:789` coverage 首 fixture 期望 Always visible=true→false | 同 R1-04（headless 静息 hidden） | t30 每 fixture 先断静息 hidden，再 scrollTop=40 后 poll visible 并执行原 padding/aria/几何断言；t32 passed（6.8s） | **CLOSED** |
| R1-08 | main `sidebar-ia.spec.ts:274` 1440/1280 无溢出用例 probe=0 分支期待静息 visible=false 实得 true | 隔离 1/1 failed；headless When-scrolling 淡出 800ms+200ms 未等（原 mouse.move(0,0) 后立即量） | t31 按 probeWidth 用 `expect.poll` 等 data-visible+opacity 收敛后再取原静置快照；原 mode/颜色/尺寸/轨道/无溢出/遮挡/错位断言全保留；t32 sidebar-ia 1440/1280 passed（10.1s） | **CLOSED** |
| R1-09 | main `stock-three-pages.spec.ts:706` P19 客户图 390×844 `(px*displayedWidth)/480>=10` 实得 **9.8** | 隔离 1/1 failed（同 9.8）；**产品回归**：overlay 对可滚 Modal body 清让 16px 使 390 画布宽 326−16−16=294→9.8；不放宽阈值 | t30 产品修 `stock/customer-image.tsx` 画布容器去 8px 全侧 padding（不动自然宽480/模态宽/全局lane/token/其他产品）→390 画布宽 **310**、有效字号约 **10.33px**；1440/1280 自然宽 480 不变；t32 P19 通过（6.3s，含 390） | **CLOSED**（390/1440 实测；1280 代码核对自然宽 480 未单测——低残余） |
| R1-10 | catalog `catalog-handoff.spec.ts:23:1` 待确认 58 条 Alert 仍 visible（5s）；日志 bind POST **5219ms** | 单 spec 隔离 1/1 passed（1.8m；bind 2447ms；60/60 gate=allowed）；共享状态/负载时序（整套件前序累积+POST 跨 5s 断言窗口）；非确定性、非产品写链缺陷证据 | t31 等 `POST …/bind` 200 与后续详情 GET 刷新后再执行原 Alert/Dialog/60/60/门禁 allowed 断言（无阈值/retry/sleep）；t32 catalog-handoff 1/1 passed（42.1s） | **OPEN/待复现（FL-27 观察，未关闭；不称 L3）**；未 repeat5 |

### 修复/重验结论与残余

- **t30 `1e53b651`**（父 e3c60bf7；2 文件 +86/−8）：唯一产品改动为 R1-09 的 `stock/customer-image.tsx` 去掉画布容器 8px 内边距（390 显示宽 294→310，约 10.33px；1440/1280 自然宽 480 不变）；其余为 R1-04..07 headless 真实分支测试适配（probeWidth 实测、真实 scrollTop 后 poll、Always 断言保留、无 skip/放宽/sleep/force/配置改动）。自证：preflight/build exit0、scrollbar-overlay 单测 12/12、headless scrollbar-overlay 11/11（2.8m）、headless stock P19 1/1（1.6m）、headed scrollbar-overlay 11/11（2.9m probe15）。
- **t31 `03da66d1`**（父 1e53b651；5 specs +85/−5，纯测试）：R1-03/R1-08/R1-02/R1-01/R1-10 同步，无产品/配置/其他测试/docs；t32 审计 patch forbidden scan 0、`git diff --check` exit0。
- **O9 t32 独立定向复验 PASS @ `03da66d1`（非完整 L3）**：等 P13 并发 unit 结束（10:08:40）后串行；preflight exit0（Web996/新增token0/裸title0）、build exit0；`scrollbar-overlay.test+map.test` 26/26；独立 headless 主套件定向 **17/17**（2.2m；master-dropdown 1440&1280、master-import P2-6、master-p11 旧库 058、scrollbar-overlay 11、sidebar-ia 1440/1280、stock P19 含 390≥10；main-report expected17/unexpected0/skipped0/flaky0）；目录套件 `catalog-handoff` **1/1**（42.1s；60/60 gate allowed）；合计 **18/18** exit0；四端口空闲、`maozhi_test_*` 0（仅 restore_* 保留）。报告 `.local/overlay-rectification/verify-r1-fixes.md`；证据 `.local/overlay-rectification/r1-verify/`、`.local/evidence/overlay-rectification/r1-verify/`。
- **FL 状态**：R1-01/R1-10 已登记 `docs/E2E_FLAKE_LEDGER.md` OVR-R1 段为 **FL-26（master-dropdown 1280）**、**FL-27（catalog-handoff）** 观察：首跑失败/隔离通过/t31 条件或响应等待/定向通过；**未做 repeat5 → OPEN/待复现**，未关闭、不称 L3，须第二次完整最终 L3 再验证。FL-09/FL-20 保持 OPEN；未关闭/未继承例外；R1 10 条失败均未命中 FL-09/20；其余既有 FL 不改。
- **范围/不变量**：`e3c60bf7..03da66d1` **7 文件 +171/−13**（1 产品 + 6 测试 specs）；无 `apps/api`/`packages/contracts`/`apps/api/migrations`/`apps/miniapp`/`apps/pda`/`package.json`/lockfile/`apps/web/config`/`routes.ts`/`access.ts`/`theme`/`styles`/`scripts`/`docs`；无新依赖/库/字体/token/视觉体系；无 §5–§7；迁移仍 068（134 SQL/67 组）；计数保持 45/15/28（2/2/6/4/7/4/3）/7；外部未跟踪 `docs/BILLING_REDESIGN_DELIVERY_PLAN.md` 未触碰。
- **新最终候选/第二次完整 L3**：O8 docs-only 提交 = 新最终候选（父 `03da66d1`；含全部代码+全部 docs；SHA 见回传/`.local/.../OVR-FINAL-CLOSE-OUT.md`）；旧 `e3c60bf7` R1 FAIL 保留、不重跑。预算已用 **1/2**；第二次（最后一次）完整 L3 只对新最终候选 SHA 执行完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行/记录/判定；workers=1/retries=0/独立临时库/串行）；第二次仍失败即停止向用户报告，不自动第三次；通过后不再追加任何提交（含 docs）；**L3 通过 ≠ FL 关闭 ≠ 可合并**；merge/push/预览需用户明确批准。
- **残余**：R1-01/R1-10（FL-26/27）未关闭、未 repeat5；R1-09 1280 未单独 E2E（低残余）；R1-04..07 Always headed 非 t32 独立（t30 headed 11/11）；t29 R1 失败证据保留；O7 既有残余沿用（A16 1280 未目检、A27 完整流未直接 E2E、A21 失败 UX 接受、stock-three 定向、reports-p20 plain 既有环境、真实 OS When scrolling QA 模拟/Firefox/2560/125%/真实触屏/稀有容器 harness、A3/A4 Esc 边界、o4b 400ms 截图 settle、滚动条低风险等）。证据 `.local/evidence/final-l3/r1/`、`.local/overlay-rectification/{final-l3-r1.md,verify-r1-fixes.md,t30/,t31/,r1-verify/}`、`.local/evidence/overlay-rectification/r1-verify/`。

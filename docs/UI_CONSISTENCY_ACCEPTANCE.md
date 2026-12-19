# UI 一致性（UI-CONSISTENCY）· 验收方案与记录

> **状态（2026-12-19 requirements 门禁；docs-only）**：用户 2026-12-19 已确认推荐方案与实施顺序（**UI 一致性 → 打印 B9 → 计费**）并授权组建团队开工；**requirements 已完成（T1：本文件与生效规范回写，docs-only）；实现未开始；独立验证/视觉审计未开始；独立评审未开始；收口未开始**；未跑测试/构建/E2E；未合并/推送。后续状态只按实际证据回填，**本文件不预写任何通过结论**。
> 批次：**UI-CONSISTENCY 发布单元**——统一滚动条、Tooltip 展示规则与已列出的少数展示缺口；**不含打印 B9、计费、PDA/小程序、业务写链或页面结构改版**。
> 基线：`master` HEAD `4873d5b3`；方案确认提交 `64d27f45`；分支 `codex/ui-consistency`；迁移保持 **062（124 文件 / 62 组）**；计数保持 **40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3） / 7 报表**；角色仅 `admin`/`operator`。
> 依据：[UI_CONSISTENCY_PROPOSAL.md](UI_CONSISTENCY_PROPOSAL.md)；`DECISION_LOG` 2026-12-19 UIC-1/UIC-2/SEQ-1；[VISUAL_SPEC.md](VISUAL_SPEC.md) §6「悬浮提示」「滚动条」；[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §1.1/§9.2/§14.15；[LIST_DEFAULT_VIEW_SPEC.md](LIST_DEFAULT_VIEW_SPEC.md) §5.2/§5.3；[PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md)「列表默认视图（P10）」；[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)「UI 一致性」。
> 证据边界：本文件只登记验收口径、矩阵与结论指针。截图、量测、命令退出码/数字、失败记录与测试台账落 `.local/evidence/ui-scroll-tooltip/`、`.local/ui-consistency-test-ledger.md`（不进 Git）；仓库只登记结论与指针。**本批不执行 L3、不合并、不推送、不重建预览。**

## 1. 范围、不做项与不变量

- **范围**：① 共享 6px/token 细滚动条（侧栏既有规则、页面主体、表格内部、Modal/Drawer 内容区、有独立滚动的浮层；保留刻意隐藏例外）；② Tooltip 规则（纯文本仅真实截断才提示；修正 `DefaultViewBar` 名称/提示条的始终提示与旧 `title` 口径；补齐纯图标按钮提示；保留状态、业务说明、禁用原因提示；核对自定义/保留纯文本列）；③ 本批 requirements 规范回写、实现、独立验证/视觉审计、独立评审、收口。
- **不做项**：打印 B9（`/print-config`、`PRINT_SPEC`、打印面板/别名/任务）与计费任何产品代码、迁移、文档改动；表格列重排/列宽算法调整/业务改造；整页重做；新增全局搜索/菜单/权限/角色/路由；PDA/小程序；改刻意隐藏滚动条区域；改 `OverflowText` 既有可聚焦策略；完整 `npm run test`/完整 `npm run test:e2e`；L3、合并、推送、预览重建、应用迁移。
- **不变量**：见 §2.5 I 矩阵（计数 40/15/23/7、迁移 062、无 API/契约/迁移/路由/权限/写链/依赖变化、只改 UI 一致性直接相关文件）。

## 2. 验收矩阵（初始全部未勾选；逐项回填）

> 回填口径：实现完成填「已实现」；独立验证/视觉审计按证据填 `[x]` 或 `[ ]` + 原因；`[ ]` 未勾选不得进入评审/收口。每个 `[x]` 必须能指向 `.local/evidence/ui-scroll-tooltip/` 或 `.local/ui-consistency-test-ledger.md` 的具体证据。状态列初始为 `[ ] 待实现 · 待验证`。

### 2.1 S — 滚动条

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| S-01 | 单一共享入口与 token | 6px/token 细滚动条集中在共享样式入口（容器选择器或共享 class）；禁止 `*` 全站覆盖；无新增颜色/圆角裸值（`npm run check:design-tokens` 新增 0）；不改全局主题 token；不引入新 UI 库/字体/依赖 | [ ] 待实现 · 待验证 |
| S-02 | 侧栏保持 | 展开/折叠侧栏保持 ProComponents 细滚动条、底部折叠固定与「滚动查看」提示（仅溢出且未滚到底；`aria-hidden`、不抢焦点、不位移折叠按钮）；不叠加第二套样式/第二滚动条；`overscroll-behavior: contain` 仅侧栏滚动容器；1440 无需滚动、1280 菜单内部滚动 | [ ] 待实现 · 待验证 |
| S-03 | 页面主体 | 页面纵向滚动使用同一套 6px/token 规则；不改变 `overflow`/容器宽高；1280×800 与 1440×960 均无整页横向滚动 | [ ] 待实现 · 待验证 |
| S-04 | 表格内部 | 横向、纵向表格滚动区统一；表头吸顶/固定列/操作列行为不变；1280/1440 有横向溢出时滚动条可见且可操作；长表横向滚动可发现（不能只在底部不可达） | [ ] 待实现 · 待验证 |
| S-05 | Modal 内容区 | 关账弹窗等 Modal body 纵向滚动使用同一规则；不作用于遮罩/外层 wrap；标题与吸底操作区固定；内容与底部按钮均在视口内可达；滚动条可见（P22 残余重测） | [ ] 待实现 · 待验证 |
| S-06 | Drawer 内容区 | 新建/编辑/读数/调整等 Drawer 内容滚动使用同一规则；不作用于外层 wrap；标题/吸底操作固定；宽高与既有行为不变 | [ ] 待实现 · 待验证 |
| S-07 | 下拉/Popover/选择器 | 有独立滚动时沿用同一视觉；无滚动浮层不加样式；不改变浮层定位/宽度/自动翻转；不覆盖第三方浮层布局 | [ ] 待实现 · 待验证 |
| S-08 | 刻意隐藏例外 | 工作台车辆 chips（`.wb-vehicle-chips`）横向滚动条保持隐藏（`scrollbar-width: none` + webkit `display: none`），未被全局规则重新显示；其他已明确隐藏滚动条的装饰区域清点并登记保留 | [ ] 待实现 · 待验证 |
| S-09 | 可见性与浏览器 | 滑块静置可见（不隐藏可滚动区域滑块）、hover 变深、轨道透明；Chromium 系 `::-webkit-scrollbar` 6px；Firefox `scrollbar-width: thin`/`scrollbar-color` 观察（可选，记录即可） | [ ] 待实现 · 待验证 |
| S-10 | 布局与滚动语义不变量 | 不新增第二滚动条；不把可滚动改不可滚动；不全局 `overscroll-behavior`；overlay→占位（如发生）按 1280/1440 实测无遮挡/无布局破坏；`scrollbar-gutter` 如使用仅局部并记录 | [ ] 待实现 · 待验证 |

### 2.2 T — Tooltip

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| T-01 | 共享表格纯文本列 | 仅 `scrollWidth > clientWidth` 时 antd Tooltip 展示全文；未截断不弹；`ellipsis: { showTitle: false }`；`OverflowText` 缓存、hover/focus、ResizeObserver、列宽恢复复核保持；单号链接保留焦点与导航 | [ ] 待实现 · 待验证 |
| T-02 | 自定义/保留纯文本列 | 逐列核对自定义 render/保留列的纯文本截断（含入/出库、库存、报表等）；仅对纯文本截断复用 `OverflowText` 或等价测量式；不改列定义、列宽、排序、固定列或业务渲染；不把状态/业务说明列误改为纯文本截断提示 | [ ] 待实现 · 待验证 |
| T-03 | 默认视图名称 | `DefaultViewBar` 名称改为测量式，仅真实截断才 Tooltip；未截断不弹；不使用原生 `title`；`×` 按钮保留 Tooltip 且与 `aria-label` 一致；条高/布局/清除与「查看全部」行为不变；`data-testid="default-view-name"` 保留 | [ ] 待实现 · 待验证 |
| T-04 | 默认视图提示条 | `DefaultViewNotice` 仅真实截断才 Tooltip（不再始终提示）；常显 `role="status"`、文案与布局不变；无布局位移；`data-testid="default-view-notice"` 保留 | [ ] 待实现 · 待验证 |
| T-05 | 纯图标按钮 | 已知缺口补齐：库存概览刷新、商品详情刷新、仓库详情刷新、仓库详情商品搜索按钮；Tooltip 文案 = 可访问名称；hover/focus 显示、Tab 可达；同类纯图标按钮逐项核对（列设置/刷新/返回/清除/更多等）不得只有 `aria-label` | [ ] 待实现 · 待验证 |
| T-06 | 禁用控件 | 保持控件禁用；由可聚焦外层 Tooltip + `aria-disabled`/可读文案说明原因；不依赖截断；不因完整标签已显示而删除；不得改成原生 `disabled` 导致无法聚焦说明 | [ ] 待实现 · 待验证 |
| T-07 | 状态/计量/业务说明 | 解释「是什么/为什么」的短提示按场景保留（如入库原始状态、入账状态、缺货说明、库龄原因等）；不得只重复完整标签；逐条核对，仅删除纯重复全文提示，不按关键词批量删除 | [ ] 待实现 · 待验证 |
| T-08 | 多选省略「+N」 | 「+N」仅显示溢出数量，Tooltip 给出被省略名称；筛选/选择逻辑不变 | [ ] 待实现 · 待验证 |
| T-09 | 链接/单号 | 截断时提示全文同时保留焦点与点击导航；`OverflowText` link 模式；键盘 Enter/点击可用 | [ ] 待实现 · 待验证 |
| T-10 | 原生 `title` | `npm run check:hover-tooltip` 通过且裸 DOM `title` 为 0；应用 TSX 无新增原生 `title`；唯一例外 `iframe` 的 `title` | [ ] 待实现 · 待验证 |
| T-11 | 键盘与关闭 | hover 与键盘 focus 均触发；`Esc` 关闭；移出/blur 关闭；不拦截原有焦点/点击；`OverflowText` 可聚焦策略不变（不批量新增/取消 Tab 停靠点） | [ ] 待实现 · 待验证 |
| T-12 | 无重复/无遗漏 | 完整显示内容不再弹纯重复全文；不出现原生 `title` + antd Tooltip 双重提示；已声明场景逐一在 DOM/截图验证无遗漏；`Tooltip` 不遮挡操作按钮导致点击失败 | [ ] 待实现 · 待验证 |

### 2.3 K — 键盘与可访问性实测

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| K-01 | Tab 可达 | Tab 可到达库存概览刷新、仓库/商品详情刷新与搜索、列设置、清除等纯图标按钮（按页面）；焦点可见 | [ ] 待实现 · 待验证 |
| K-02 | Tooltip focus 与 Esc | 键盘 focus 图标按钮/截断文本触发 Tooltip；`Esc` 关闭；鼠标移出与 blur 后关闭；不抢焦点 | [ ] 待实现 · 待验证 |
| K-03 | 截断文本可读 | 截断文本 focus 可读全文；未截断文本 focus/hover 不弹；列宽恢复后不再弹 | [ ] 待实现 · 待验证 |
| K-04 | 禁用/危险/状态 | 禁用原因可由可聚焦外层读到；危险动作与状态说明不只靠颜色或 hover；可访问名称/aria 与中文文案一致 | [ ] 待实现 · 待验证 |
| K-05 | 不回归可聚焦策略 | 与基线相比，`OverflowText` 的 Tab 停靠策略不变（不新增大量停靠点、不取消既有）；不新增专门键盘 E2E，键盘结果由定向 E2E + 人工 probe 记录 | [ ] 待实现 · 待验证 |

### 2.4 V — 视觉与证据

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| V-01 | 1440×960 场景 | 截图覆盖：侧栏（展开 208/折叠 64 至少各一）、入库/出库长表（横向可滚、固定列/操作列）、库存概览（刷新按钮）、含内滚的关账弹窗、Drawer（含内滚）、工作台车辆 chips 例外、默认视图条（截断与未截断）、纯图标按钮 Tooltip 态；细滚动条一致、页面无整页横滚、固定列/操作列不遮挡 | [ ] 待实现 · 待验证 |
| V-02 | 1280×800 场景 | 同 V-01 场景在 1280×800 复拍；表格只表内横滚、页面无横滚；菜单内部滚动/底部折叠固定；弹窗 920 宽可用、Drawer 正常 | [ ] 待实现 · 待验证 |
| V-03 | 关键态 | 另存：Tooltip 出现/未出现、滚动条静置/hover、弹窗 body 内滚、Drawer 内滚、车辆 chips 隐藏滚动条、默认视图名称截断/未截断；截图附 URL/视口/滚动状态 | [ ] 待实现 · 待验证 |
| V-04 | 环境 | 记录浏览器/版本、OS、DPR、滚动状态、页面 URL；至少覆盖 Chromium（overlay 或非 overlay 需注明）与 Windows 非 overlay 实际浏览器；Firefox `scrollbar-width` 观察可选；**不用 headless 代替 Windows 实机结论** | [ ] 待实现 · 待验证 |
| V-05 | 量测 | 记录 `scrollWidth`/`clientWidth`（截断判定）、滚动容器 `scrollHeight`/`clientHeight`、页面 `document.documentElement.scrollWidth <= clientWidth`（1440/1280）；关键容器几何前后对比（高度/位置不变或差异有说明） | [ ] 待实现 · 待验证 |
| V-06 | 证据归档 | 截图/量测/日志落 `.local/evidence/ui-scroll-tooltip/`（不进 Git），按 `1440/`、`1280/`、`logs/` 分目录；`README.md` 记录 SHA、环境、命令、结果与文件名对应；仓库只登记结论与指针 | [ ] 待实现 · 待验证 |

### 2.5 I — 范围与不变量

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| I-01 | 计数/迁移/routes | 保持 40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表；迁移保持 062（124 文件/62 组）；`routes.ts`、侧栏菜单数据无 diff；无新迁移 | [ ] 待实现 · 待验证 |
| I-02 | 后端/契约/权限/写链 | `apps/api`、`packages/contracts`、`docs/api` 零 diff；无 API/OpenAPI/权限/角色/写链/查询/导出/库存与单据口径变化；不改审计、条码目录、盘点、关账、备份恢复 | [ ] 待实现 · 待验证 |
| I-03 | 路由/侧栏/URL | 不新增/删除路由（含隐藏）、侧栏项/分组/权限点；不改 URL/筛选键/默认视图 key/`WEB_LIST_VIEW_SCHEMA_VERSION`/本地存储结构 | [ ] 待实现 · 待验证 |
| I-04 | UI 库/字体/主题 | 不新增 UI 库/字体/依赖；只用 antd 6.7 + ProComponents + 既有 token/CSS 变量；不改全局主题/布局断点/字号体系 | [ ] 待实现 · 待验证 |
| I-05 | 业务与端侧边界 | 打印 B9（`/print-config`、打印面板/别名/任务/`PRINT_SPEC`）与计费零改动；PDA/小程序零改动；不改表单校验、库存确认、状态机、业务写链与文案映射 | [ ] 待实现 · 待验证 |
| I-06 | 文件边界 | 最终 diff 仅含 UI 一致性直接相关文件（共享滚动条样式、`OverflowText`、`DefaultViewBar`、纯图标按钮、必要的纯文本列）与本批 docs；逐文件说明；无越界改动 | [ ] 待实现 · 待验证 |

### 2.6 G — 方案差异追踪（UI_CONSISTENCY_PROPOSAL §4）

| 差异 | 方案处理 | 对应验收 |
|---|---|---|
| G-1 页面/表格/弹窗/Drawer 无统一滚动条，仅侧栏有 | 共享样式入口统一 6px/token | S-01…S-07 |
| G-2 关账弹窗 body 滚动无持久可见提示，Windows 非 overlay 未测 | 按 §2.4 重测并纳入本批 | S-05、V-01…V-04、K-02 |
| G-3 `DefaultViewBar` 始终提示；`WEB_UX_SPEC` §14.15 旧 `title` | 测量式 + 规范回写 | T-03、T-04、T-10 |
| G-4 库存概览刷新、搜索按钮等仅 `aria-label` | 补齐 Tooltip 且可访问名一致 | T-05、K-01 |
| G-5 自定义/保留列可能绕过 `OverflowText` | 逐列核对纯文本截断 | T-02 |
| G-6 工作台车辆 chips 刻意隐藏滚动条 | 列入例外并保留 | S-08、V-03 |

## 3. 验证命令与层级

> 所有命令由实现/验证成员在各自任务中执行，记录 SHA、执行人、命令、范围、结果/退出码、用时、证据到 `.local/ui-consistency-test-ledger.md`。验证手段必须与改动类型匹配；不把「为了留证据」扩大改动面。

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

**禁止项（硬约束）**：

- 不跑完整 `npm run test`；不跑完整 `npm run test:e2e`；不直接执行会把 `apps/web/src/styles/`/`components/` 展开为 `all` 的 `test:e2e:impact` 运行（`--dry-run` 除外）。
- 不执行 L3、不预写 L2/L3 通过；不合并/不推送/不重建预览/不应用迁移。
- 不改 `apps/api`、`packages/contracts`、迁移、路由、权限、写链、打印 B9 与计费文档/代码、PDA/小程序、设计 token 全局主题。
- 不新增 UI 库/字体/依赖；不新增/放宽测试断言、不加 retries/sleep/fixme；不写开发样本库/预览库/生产库；不把截图/日志写进 Git。
- 发现必须扩大范围（如需改列宽/布局/业务/接口）时停下报告，不自行扩围。

## 4. 证据与检查要求

### 4.1 视口与场景（1440×960 / 1280×800 各一轮）

| 场景 | 检查点 |
|---|---|
| 侧栏（展开 208；如可行再拍折叠 64） | 1280 菜单内部滚动条为 6px/token；底部折叠控制固定、不与最后一项重叠；「滚动查看」提示仅未到底时出现；1440 无需滚动；折叠 64 保持；无第二滚动条 |
| 入库/出库长表 | 表内横向/纵向滚动条为 6px/token；1280 仅表内横滚、页面无横滚；左固定（勾选/序号/单号）与右固定（状态/操作）不遮挡；可操作横向滚动；纯文本单元格截断才 Tooltip |
| 库存概览 | 刷新图标按钮 hover/focus 显示 Tooltip，`aria-label` 一致；页面无整页横滚；滚动条样式一致 |
| 关账弹窗（含内滚） | `.ant-modal-body` 内滚使用细滚动条；`wrap`/遮罩不出现样式；标题与 footer 操作固定；body 滚到底时底部按钮在视口内可达；页面无横滚 |
| Drawer（含内滚，如新建/编辑/读数/调整） | Drawer body 内滚使用细滚动条；标题/吸底操作固定；宽度/布局不变；不作用于 wrap |
| 工作台车辆 chips | 横向可滚但滚动条保持隐藏（对比全局规则未被覆盖）；其余页面滚动条统一 |
| 默认视图条 | 名称未截断：无 Tooltip；名称截断：hover/focus 有 Tooltip 全名；提示条仅在截断时提示；`×` Tooltip 与 `aria-label` 一致；条高 32px、无布局位移 |
| 纯文本列（自定义渲染/保留列） | 逐列核对纯文本：截断才提示，未截断不弹；状态/业务说明列不被误改为纯文本截断提示 |
| 链接/单号 | 截断时 Tooltip 全文，focus 与点击导航保留；无双重 Tooltip |

### 4.2 键盘与 Tooltip 检查步骤

1. `Tab` 遍历页面：库存概览刷新、仓库/商品详情刷新与搜索、列设置、清除等纯图标按钮可达且焦点可见。
2. 键盘 focus 图标按钮：Tooltip 文案等于可访问名称；`Esc` 关闭；失焦关闭。
3. 鼠标悬停截断文本：出现全名 Tooltip；移到未截断文本：不弹。
4. focus 截断文本：可读全文；拉宽列/Resize 后不再截断时 Tooltip 关闭（ResizeObserver）。
5. 禁用控件：外层可聚焦并读到原因；禁用控件本身不可点击；原因不因标签完整显示而消失。
6. 状态/业务说明：Tooltip 解释含义而非重复完整标签；不依赖截断。
7. 页面 DOM 不出现原生 `title` 作为提示（`check:hover-tooltip` + 实际 DOM 核验）；不出现双重 Tooltip。
8. 打开弹窗/Drawer 后 `Tab` 顺序与焦点没有被滚动条样式或 Tooltip 改变；`Esc` 关闭 Tooltip 时不误关弹窗（按组件既有 Esc 语义）。

### 4.3 无页面横向滚动检查

- 对 §4.1 所列页面/状态，在 1440×960 与 1280×800 分别执行：`document.documentElement.scrollWidth <= document.documentElement.clientWidth`；记录两值。
- 表格内部横向滚动允许；页面级横向滚动必须为 0；侧栏与内容区合并后不得溢出；打开 Modal/Drawer 后页面级仍无横滚。
- `tests/e2e/period-close.spec.ts` 等既有断言只作辅助，不能替代 1440/1280 视觉与量测证据。
- 1280 下表格横向滚动必须可发现、可操作（不能只依赖长表底部不可达的滚动条）；若确为既有问题，登记 residual 并说明，不得以「有滚动条」结案。

### 4.4 环境

- 至少覆盖 Chromium（注明 overlay 或非 overlay）与 **Windows 非 overlay 实际浏览器**；Firefox `scrollbar-width` 观察可选；**不用 headless 代替 Windows 实机结论**。
- 记录浏览器/版本、OS、DPR、滚动状态（静置/hover/滚动中）、页面 URL、视口、登录身份（`admin`/`operator` 如需）。
- 不写开发样本库、常驻预览库或生产库；需要数据时只用隔离临时库/只读样本。

### 4.5 证据归档

```
.local/evidence/ui-scroll-tooltip/
  README.md                 # SHA、执行人、环境、命令与退出码、结果、截图映射、已知偏差
  logs/                     # preflight.log / build.log / unit-web.log / e2e-targeted.log / impact-dry-run.log（含 EXIT_CODE）
  measurements.json         # 截断/滚动/页面宽度量测与 URL、视口
  1440/                     # 1440×960 截图（关键态另存）
  1280/                     # 1280×800 截图
```

- 证据只落 `.local/`（不进 Git）；仓库内只登记结论与指针。
- 测试台账 `.local/ui-consistency-test-ledger.md`：每轮记录 SHA、执行人、层级、命令、范围、结果/数字、用时、证据路径、是否 L3（本批均为否）。
- 失败证据按既有纪律冻结（trace/error-context/截图/JSON/API 日志）；触发 flaky 登记 `E2E_FLAKE_LEDGER`；不关闭既有 FL。

## 5. 实现边界与定向文件（预计；实施以 diff 为准）

**定向实现文件**：

- 共享滚动条入口：新建 `apps/web/src/styles/scrollbar.css` 并由 `apps/web/src/styles.css` 引入（或等价单一入口）；按容器选择器/共享 class 应用；共享 6px 常量/变量集中在入口内；不改 `features/workbench/layout.css` 与 `components/sidebar-menu/style.css` 的既有例外/侧栏规则（只作回归边界）。
- Tooltip：`apps/web/src/components/OverflowText.tsx`（仅必要修正；保留缓存、hover/focus、ResizeObserver、Esc、link 模式、既有可聚焦策略）；`apps/web/src/components/BusinessList/default-view-bar.tsx`（名称与提示条改测量式；保留 `data-testid`、32px 条高、清除/查看全部、`role="status"`）。
- 纯图标按钮：`apps/web/src/features/stock/overview-page.tsx`（刷新）、`product-detail-page.tsx`（刷新）、`warehouse-detail-page.tsx`（刷新）、`warehouse-detail-filters.tsx`（搜索）；其余 `aria-label`-only 图标按钮逐项核对；可复用 `apps/web/src/components/HintIconButton.tsx` 或既有 Tooltip 封装；`components/BusinessList/accessible-toolbar.tsx` 等既有封装保持可访问名与提示一致。
- 自定义/保留纯文本列：`apps/web/src/components/BusinessList/use-list-columns.tsx`、`features/inbound/list-columns.tsx`、`features/outbound/list-columns.tsx`、`features/stock/list-columns.tsx`、`features/reports/columns.tsx` 等；仅补纯文本截断提示；不把状态/业务说明列误改；不改列定义/宽度/排序/固定列。
- 测试（按需、定向，不新增/改名 spec）：`tests/e2e/hover-tooltip.spec.ts`、`list-default-view.spec.ts`、`shell-p12.spec.ts`、`sidebar-ia.spec.ts`、`period-close.spec.ts`、`stock-three-pages.spec.ts`、`stock-details.spec.ts`、`workbench-density.spec.ts`、`inbound-list.spec.ts`、`outbound-list.spec.ts`；`apps/web/tests/` 定向单测（如新增，不并入 `npm run test`）。若新增/改名 spec 须先同步 `tests/e2e/impact-map.json`（本批不要求）。
- docs：`VISUAL_SPEC.md`、`WEB_UX_SPEC.md`、`LIST_DEFAULT_VIEW_SPEC.md`、`PAGE_REDESIGN_SPEC.md`（仅默认视图顶部条旧 `title` 口径）、`UI_CONSISTENCY_ACCEPTANCE.md`、`DECISION_LOG.md`（UIC-2）、`IMPLEMENTATION_PLAN.md`；不改打印/计费文档。

**明确不改**：`apps/api/**`、`packages/contracts/**`、`apps/api/migrations/**`、`docs/api/**`、`apps/web/config/routes.ts`、侧栏菜单数据、`apps/pda/**`、`apps/miniapp/**`、`apps/web/package.json`、`PRINT_SPEC.md`、`PRINT_DESIGN_PROPOSAL.md`、计费提案与任何 B9/计费产品代码；不改布局、列宽算法、查询/导出、权限、写链与业务口径。

**实现顺序**：requirements（本任务，完成）→ 实现（UI-DEV）→ 独立验证/视觉审计（UI-VERIFY）→ 独立评审（UI-REVIEW，verdict=pass）→ 收口（UI-CLOSEOUT）。实现者不得给自己签视觉/评审通过；发现超范围立即停下报告。

## 6. 门禁状态回填区

| 阶段 | 责任 | 状态 | 证据/结论指针 |
|---|---|---|---|
| requirements（规范回写与本验收） | UI-SPEC | **已完成（2026-12-19，docs-only；T1）** | 本文件、`VISUAL_SPEC` §6/§12、`WEB_UX_SPEC` §1.1/§9.2/§11/§14.15/修订记录、`LIST_DEFAULT_VIEW_SPEC` §5.2/§5.3、`PAGE_REDESIGN_SPEC` 列表默认视图、`DECISION_LOG` UIC-2、`IMPLEMENTATION_PLAN` UI 一致性 |
| 实现 | UI-DEV | 未开始 | — |
| 独立验证与视觉审计 | UI-VERIFY（非实现者） | 未开始 | — |
| 独立评审 | UI-REVIEW | 未开始（须 verdict=pass） | — |
| 收口 | UI-CLOSEOUT | 未开始 | — |

## 7. 修订记录

- 2026-12-19：创建本文件（UI-CONSISTENCY requirements 门禁，docs-only）。建立 S/T/K/V/I/G 验收矩阵、L0/构建/定向单测/定向 E2E/视觉证据命令、1440×960 与 1280×800 证据要求、键盘/Tooltip 检查、无页面横滚检查、禁止项与门禁回填区。未改产品代码/测试/迁移、未跑测试/构建/E2E、未合并/未推送。

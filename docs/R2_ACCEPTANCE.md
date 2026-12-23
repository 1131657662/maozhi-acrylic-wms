# R2 全站布局、列表体验与业务文案验收记录（R2_ACCEPTANCE）

> 状态：**最新状态见 §13（2026-12-23，t53 docs-only；R2 完整 L3 第三次未通过：单测 1344/1344、catalog 39/39、main 782/783/1 fail；唯一 F-L3R3-01 为测试旧布局期望，t50 `f1ad144e` 仅改 analysis-dashboard P14 后 t51 PASS/t52 PASS；新代码候选 `f1ad144e`；第四次完整 L3 未执行/未通过，本批已用3次，须用户另行明确批准并登记预算原因）。** §12 为 t48 L3-R2 收口历史；§11 为 t38 L3-R1 收口历史；§10 为 t28 首次收口历史；§1–§9 为 W0/W3 中间历史记录，均保留不改写。
>
> W0 状态：**R2-W0 规格/决策/验收门禁完成（2026-12-22，docs-only）。** 用户 2026-12-22 已确认 R2《本批理解》（`.local/review-rectification/25-R2-BATCH-UNDERSTANDING.md`），R2 分支 `codex/review-rectification-r2` / worktree `.local/r2-review-rectification-work` 从 master **`6c74d988`**（R1 本地合并）创建。**W0 只写 docs 与 `.local` 证据，未改产品/正式测试/迁移，未跑完整 test/E2E/L3，未 merge/push/预览/业务库迁移/发布；W1A/W1B/W2/W3 及后续验证/评审/收口均未开始，本记录不关闭任何发现、不写实现通过。**
>
> 决策依据：`DECISION_LOG` R2-01…R2-13；布局：`DESKTOP_LAYOUT_SPEC.md`；文案：`R2_COPY_GOVERNANCE.md`；相关规格 R2 生效补充：`VISUAL_SPEC`、`WEB_UX_SPEC`、`UX_STANDARDS`、`REPORTS_PAGE_SPEC`、`LIST_DEFAULT_VIEW_SPEC`、`UI_CONSISTENCY_ACCEPTANCE`（范围注记）。R1 验收见 `R1_ACCEPTANCE.md`（不重开、不改写；R1 已关闭修复不回退）。

## 1. 基线只读复核（W0 已完成，证据 `.local/evidence/review-rectification/r2/w0/`、`.local/review-rectification/r2-w0/`）

| 项 | 复核结果 |
|---|---|
| HEAD / 分支 / 工作区 | `6c74d98842864de62ea9c999ac13113756898cbd`；`codex/review-rectification-r2`；干净（`git status --porcelain` 空）；`git log -3`：`6c74d988`→`521cbf10`→`ff8ccee0` |
| 迁移 | 134 个 SQL 文件（67 组）；最高 **068**（`068_correction_net_zero.{up,down}.sql`）；**无 065**（保留 P13-WX）；下一可用 **069** |
| 路由/侧栏/报表计数（实测） | `apps/web/config/routes.ts` **45 path / 15 hideInMenu**（含 `/user/login` 与 `/*` 404）；`features/shell/sidebar-groups.tsx` 侧栏 **28** 项（7 组 2/2/6/4/7/4/3）；报表分析 **7** 项（6 报表 + `/statements`） |
| 文案基线扫描 | `npm run check:copy`：Web TS/TSX 933；禁用词命中 0；业务豁免 25；存量豁免 10；待清理白名单 1（`analysis/dashboard-copy.ts [口径]`）；只扫 Web，不代表全栈 |
| R2 问题现状 | 静态复核确认 V01–V03/U-10、F13–F15、F19–F24、F28–F30、R05 根因/风险仍在源码（明细见 `.local/evidence/review-rectification/r2/w0/static-recheck.md`）；W0 只读静态，不等于运行复现；W1/W2/W3 先复现/定向验证再修复 |
| 迁移判断 | **预计 R2 无需新增迁移（0 个）**。最高仍 068，065 保留 P13-WX，下一可用 069 仅当证据表明 F20/文案导出确需 schema 时由队长/用户批准后使用；不得自行新增迁移/改 066–068/旧迁移。F20 拟用基线契约 **v3（JSON 契约，无 DB 迁移）**，不新增 069 |

- 只读证据：`baseline-recheck.txt`、`static-recheck.md`、`check-copy-normal.log`；W0 报告 `.local/review-rectification/r2-w0/DELIVERY.md`。
- 本基线核验仅只读命令/源码核对/Web `check:copy`；未启动浏览器/服务/数据库，未跑单测/build/定向 E2E/完整 L3。R1 关键不变量（`DECISION_LOG` R1-01…R1-33）：50 行/单行 10,000 桶/件、`bucketGroups` 完整实际库存身份、192MiB/并发闸门、F25/F26 安全错误合同、结单守卫 ER-03/R1-25、F66-1 列设置动效等待、065/P13-WX 不碰、不自动改历史——全部保持，不因 R2 回退。

## 2. R2 范围、波次与交付边界

| 波次 | 范围 | 主要落点/验收 |
|---|---|---|
| W0（本次） | 规格/决策/验收、U-10 布局规范、全站文案治理/术语/allowlist/台账、只读重核、迁移判断、docs-only 提交 | `docs/` + `.local` 证据；`git diff --check`；不改产品/测试/迁移 |
| W1A | U-10 桌面布局 V01–V03、`BusinessList` 可用高度/动态重算/短列表、全站布局复核、F19/F23 布局协同（F19 表格公共层结构、F23 列宽/关键数字可读） | `DESKTOP_LAYOUT_SPEC` §3–§6；`table.tsx/style.css` 由 W1A 独占；非实现者设计审计 |
| W1B | F13/F14/F15/R05；列表状态/保存/默认视图参数；F19 全部列表交互回归、F23 可读性交互复核（不改 `table.tsx/style.css`，需要时书面交 W1A） | `WEB_UX_SPEC`/`LIST_DEFAULT_VIEW_SPEC` R2 补充；10 页保存→默认→重进→首请求；R05 先复现 |
| W2 | F20（恢复基线/报告，契约 v3 无迁移）、F21（现有 API 已具备，修 Web 逐户结果）、F22（批量撤销空白拦截/明确拒绝后可改/未知保留原键正文） | `R2-06`；后端/契约/Web 协同；不执行真实恢复、不扩不必要接口 |
| W3 | 全站业务文案 F24/F28/F29/F30；377 条逐条复核、B9 17 条重核、377 之外全栈新候选；术语/状态/导出/模板/打印/计费/导入/通知/操作记录 | `R2_COPY_GOVERNANCE`；`check:copy --strict` + 全栈扩展扫描；旧词用户可见命中 0；布局受影响页补证据 |
| 验证/收口 | verifier 独立验证（L0 + build + 定向 API/Web 单测 + L1 受影响 E2E + 桌面量测 + 回放/回读）；reviewer 独立评审（非实现者）+ 设计/文案审计；requirements 最终收口；最终候选含全部 docs | 子批只 L0/L1/L2；完整 L3/merge/push/预览/业务库迁移/发布均需用户另行批准；**不继承 R1 的 L3/FL 例外** |

- **不做**：R1 返工（发现回归另立修复）、FL-09/FL-20 性能专项（未纳入 R2 默认范围，如需要另行批准）、R3/新功能、外部复审（用户已说明无外部复审）、完整 L3（子批禁止）、merge/push/预览重建/业务库迁移/发布（均需后续单独批准）、P13-WX/065 修改。
- **不变量**：不改业务口径/库存/流水/确认/更正/结单/月单/打印/计费/恢复写链；不执行真实恢复；不迁移历史/不自动改历史；不改权限/角色/路由/侧栏/隐藏路由/报表数量；不引入 UI 库/字体/依赖；不改数据库字段/枚举/内部标识（仅可改用户可见文案映射）；不降低 50 行/10,000 桶能力、192MiB/闸门/错误安全合同；不降字号、不隐藏必要信息/列/功能、不假填、不加无依据图表；不碰 P13-WX/预览/样本/生产库；不把 0 差异当已清零；不把 U-09/50×10k 成功入账/真机/小程序/PDA/P13 065 集成等未实测项写成通过。计数保持 **45 / 15 / 28 / 7**，迁移保持 134/068（预计 0 新增）。

## 3. 逐项验收矩阵（W0 状态=规格生效/待实现验证）

| 项 | 验收口径（摘要） | 主要证据/判定 | W0 状态 |
|---|---|---|---|
| U-10 / V01–V03 | 见 `DESKTOP_LAYOUT_SPEC` §2–§6；主环境 Win11+Chrome 1920×1080/2560×1440 × 真实 100%/125%（未实测写明）；1920×945 实测、1920×911 参考、1440×960/1280×800 兼容；动态重算/整行取整/短列表不假填/全站任务化 | 同数据同视口前后截图+量测；非实现者设计审计；V01/V02 基线不再复现；V03 不误修 | 规格生效/待 W1A 实现验证；2560 与真实 125% 未实测 |
| F19 | 所有列表首次勾选/取消/切换批量操作 0→1→0 首行 y 不变；保留状态播报/键盘焦点/批量栏；1440/1280 + 1920×945/实测主场景；旧 AF-P22-6 按新结果更正 | W1A 表格公共层；W1B 各列表交互/回归；量测证据；旧 accepted deviation 由 R2-04 取代（历史保留） | 规格生效/待验证 |
| F23 | 1280/1440 及主场景关键数量/重量/状态/结果/操作完整可读；表内横滚允许但关键数字不被固定列遮挡一半；不降字号/不隐藏；长值、默认列、用户列设置、键盘；全站同类排查；旧 accepted deviation 更新 | W1A/W1B 协同；截图+量测+设计审计；旧行保留并标被 R2 取代 | 规格生效/待验证 |
| F13 | 从“已扫码超时/待确认入库”进入后追加单号搜索，请求保留 `stale=true`/`history=live`；同前缀超时/未超时对照列表、URL、导出；仅移除标签/重置才清除 | W1B 先复现；列表/URL/导出断言 | 根因静态仍在/待 W1B 复现整改 |
| F14 | 10 个接入列表（含 6 报表）保存→默认→重进→首请求核对；补齐 `activity/trendMonths/sortDirection/quick/category/warehouseCodes/stale` 等白名单（或共用参数定义）；旧视图兼容；自定义筛选与 URL 优先 | `LIST_DEFAULT_VIEW_SPEC` R2 补充；W1B 定向 | 根因静态仍在/待 W1B 复现整改 |
| F15 | “查看全部”、关闭、菜单全部、重置保留有效 `pageSize`（100 不回退 50）并回第 1 页；报表固定快照不误变 | `LIST_DEFAULT_VIEW_SPEC` R2 补充；W1B 定向 | 根因静态仍在/待 W1B 复现整改 |
| R05 | 商品反查后导出选“命中行”，清除后台商品筛选后不残留命中行；与当前有效筛选一致；取消筛选/清空已选/切格式；不成立保留证据/风险说明 | W1B 先复现（浏览器）；`web-exports/panel.tsx`；若成立修 schema 与有效查询联动 | 风险静态仍在/待 W1B 先复现判定 |
| F20 | 同仓/商品/删除标志不同货主行不碰撞；逐格按仓库+货主+商品+删除标志比较；报告独列实桶件数/重量；旧基线标“未核验”、整表指纹兜底；不执行真实恢复；组件/迁移保留 | 契约 v3（JSON，无迁移）；v1/v2 兼容；后端/前端报告；定向 API/Web 单测；不跑真实恢复 | 根因静态确认/待 W2 |
| F21 | 核实现有 API 已返回逐货主失败/跳过原因（`statements/generate.ts` 已具备）；前端展示 0 家、1 家成功、1 家失败/跳过、混合结果与逐户原因；不再把单条结果当成功可跳转；不做不必要接口扩展 | Web `generate-modal.tsx` 改动；定向单测/E2E；API 只读核实 | 根因确认/待 W2 |
| F22 | 空白/空格原因前端先拦截；明确拒绝后可修改原因/日期（不锁死）；结果未知保留原键/正文；与 U-04 一致；覆盖空格/有效值/响应丢失/无权限/未知结果 | W2 Web `batch-actions.tsx`/hook；保留 R1 稳定码/未知合同；定向单测 | 根因确认/待 W2 |
| F24 | 系统维护页说明不出现 tab/URL 等开发词；配置/列表同类检查 | W3；`maintenance/copy.ts` 等 | 根因确认/待 W3 |
| F28 | 用户可见“件重桶/聚合层/全部层/桶键/实桶”等按术语表/场景改写；保留两类计量/分项小计/1 件=1 包/确认边界；扫码/选择件重/确认出库清晰区分；内部字段/枚举/程序标识不改名；旧 UX 条款更新；全栈重扫人工审查；用户可见禁用旧词命中 0（allowlist 仅合法登记） | `R2_COPY_GOVERNANCE` §3/§5/§6/§7；377 条逐条；Web/契约/后端/导出/模板/打印/计费/CSV/Excel；旧词断言更新 | 根因确认/待 W3 |
| F29 | 出库详情/列表/通知/扫码结束消息统一“计划不扣库存；可采用/调整本趟装车明细或手填；网页确认后按实发扣减”；扫码/选重旁明确只登记装车；共享文案/规格同步 | `object-copy.ts`、`message-copy.ts`、`work-list/copy.ts`、规格/测试 | 根因确认/待 W3 |
| F30 | 导入模板不含 P3-3/落库等内部词；报表不含流水水位/原始时间串/“报表口径”等；恢复提示不暴露 DB 设置名；旧功能提示无迁移编号；报表保留可读数据截止/统计依据/筛选范围；`REPORTS_PAGE_SPEC` 等冲突规格修订 | `R2_COPY_GOVERNANCE` §3.3/§5 O-5/O-6/O-8/O-9；`template.ts`、导出 sheet/header、`restore-copy.ts`、contracts `notMigrated`、B9/计费 | 根因确认/待 W3 |
| 文案治理台账 | 377 条逐条复核（采纳/合并/改写/不适用说明）；B9 17 条重核；377 之外全栈新候选；allowlist 治理；全栈扫描/人工复核流程可执行 | `.local/evidence/review-rectification/r2/copy/review-377.csv`（377）、`b9-17.csv`（17）、`new-candidates.csv`；`R2_COPY_GOVERNANCE` | W0 已建台账/初值；处置未做（W3） |

## 4. U-10 验收环境与边界（详见 `DESKTOP_LAYOUT_SPEC` §2）

- **主环境**：Win11 + Chrome；物理 1920×1080 与 2560×1440；真实系统缩放 100%/125%；浏览器缩放主场景 100%；headed 实机优先；记录实际内容区/DPR/最大化/版本等字段。
- **W0 时点 verifier 只读实测（转达）**：Win11 Pro、Chrome 159.0.8154.108、显示器 1920×1080@59Hz、系统缩放 100%（DPI 96）、headed 真实最大化内容区 **1920×945 CSS px**、DPR 1、Chrome 缩放 100%、总占高 135px。
- **未实测边界**：2560×1440 当前未启用；真实系统 125% 无法在不改用户系统设置下实测（需用户明确授权切换）；二者必须写“未实测”，仅 headed 2560/缩放视口参考不得冒充主场景。1920×911、1536×695 仅参考视口；1440×960/1280×800 为兼容检查。
- 验收不得写“U-10 全部完成”；实测组合/参考视口/兼容/未实测分别列出；是否由用户/真实设备补测另按交付边界。

## 5. 文案治理验收（详见 `R2_COPY_GOVERNANCE` §6–§10）

- 全栈重扫 + 人工复核覆盖 Web/共享契约/后端可见文本/导出/模板/打印/计费/导入/通知/操作记录/模板 JSON/文件名；377 条全部有处置与理由、B9 17 条重核、新候选不限；未决=0。
- `npm run check:copy -- --strict` 通过（legacy 清零或经批准逐条说明，stale 处理）；全栈扩展扫描用户可见旧词命中 0；allowlist 只保留合法 business；不改内部字段/枚举/程序标识/业务含义；错误三分沿用 R1-18。
- 布局受影响页面：1440×960/1280×800 兼容 + U-10 主场景可见证据（未实测写明），非实现者设计/文案审计；纯文案/样式批按规则不强制每页截图，但影响布局时必须补。
- 证据目录 `.local/evidence/review-rectification/r2/copy/`（scan-before/after、review-377.csv、b9-17.csv、new-candidates.csv、allowlist-diff.md、test-logs、screenshots、readback、notifications）；仓库只登记结论与指针。

## 6. 验证与门禁（子批不跑完整套件）

- **W0 验证**：`git -C .local/r2-review-rectification-work diff --check`；docs-only commit 基于 `6c74d988`；`git show --stat` 仅 `docs/`（`.local` 不入 Git）；不跑 test/E2E。
- **子批**：`npm run check:preflight`（L0）+ `npm run build` + 定向 API/Web 单测 + L1 受影响 E2E/量测；**L1 基准用 `--base=6c74d988`**（不用 `origin/master 35fb6f29`）；`BusinessList`/`apps/web/src/**`/contracts 可能触发 impact-map `all`，子批按合同列定向 spec 集并记录；禁止完整 `npm run test`/`npm run test:e2e`。
- **独立验证**：verifier 定向/受影响 E2E、桌面量测（同数据/同实际视口前后）、文案扫描/回读；不改产品代码；证据 `.local/evidence/review-rectification/r2/`，台账 `.local/review-rectification/r2-test-ledger.md`。
- **设计/文案审计**：非实现者 reviewer；principle gap 0；acceptable deviation 有理由/影响；报告 `.local/...`，仓库只登记结论/指针。
- **独立评审**：pass；无未关闭 blocker/high/medium；评审不得由实现者自签。
- **最终**：收口 docs 必须在最终候选 SHA 内；完整 L3 需用户另行批准（默认每批最多 2 次，不继承 R1 例外/FL 例外）；L3 通过 ≠ FL 关闭 ≠ 可合并；merge/push/预览重建/业务库迁移/发布均另行批准。

## 7. 状态与未决/遗留不确定项

- **已关闭**：无（W0 不关闭任何发现；R1 已关闭项保持）。
- **W0 遗留不确定项**：
  1. 2560×1440 物理屏与真实 125% 系统缩放未实测；后续是否授权切换/真实设备补测待定。
  2. 1920×945 本机实测内容区 vs 1920×911 参考视口，两者结果都要记录，不得互相替代。
  3. 打印/计费合并后真实数据状态需 W1A 复核确认；数据不足只写“无足够数据可评价”。
  4. `BusinessList` 之外固定高度（job-view、restore-report、rows-table、legacy-mapping-drawer、batch-actions 等）需 W1A 全仓分类；弹窗/抽屉/导入/导出任务等局部高度不机械替换。
  5. R05 是否可在浏览器复现由 W1B 先复现再判定；不成立保留证据/风险说明，不直接关闭。
  6. W0 未运行任何定向/完整测试；相关运行数字待后续 verifier 落盘。
  7. 文案 377 条与 B9 17 条 W0 仅建表，不预填处置结论；W3 逐条完成。

## 8. 修订记录

- 2026-12-22 R2-W0（docs-only，分支 `codex/review-rectification-r2`，基线 `master 6c74d988`）：用户已确认《本批理解》；新建 `R2_ACCEPTANCE`、`DESKTOP_LAYOUT_SPEC`、`R2_COPY_GOVERNANCE`；回写 `VISUAL_SPEC`/`WEB_UX_SPEC`/`UX_STANDARDS`/`REPORTS_PAGE_SPEC`/`LIST_DEFAULT_VIEW_SPEC`/`UI_CONSISTENCY_ACCEPTANCE` 范围注记/`PRODUCT_MASTER`/`IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`/`DECISION_LOG`（R2-01…R2-13）；建立只读证据与 377+B9 17 台账（`.local`）。未改产品/正式测试/迁移；未跑完整 L3/E2E；未合并/推送/预览/业务库迁移/发布。历史行保留，凡被取代在对应 R2 生效补充与 `DECISION_LOG` 注明。

## 9. W3 文案实现/工具收口状态（2026-12-22，requirements t15；待独立验证/评审）

> 本节只登记 W3 文案实现与工具收口事实；**独立 verifier、文案/设计审计、最终评审与完整 L3 尚未进行**，不写成验收通过。W0 基线/范围文字保留为历史。

- **产品实现**：W3 各 lane 已落盘（t9 `b2c4dd22`、t13 `1ab8eb71`、t12 `28262a00`、t11 `e19b0583`+`b0a9c8ae`、t14 `34a0c7c5`、t10 `ae43955e`、t16 `f1c44c8b`、t17 `2436daad`、t19 `94ca581f`、t18 `30678bc7`、t20 `ab017570`、t21 `ec83e3c3`、t22 `7fa653fc`、t24 `34707364`、t25 `5f190e79`、t23 `4f8d2d08`）；t15 提交位于其后，最终 SHA 由回传登记。
- **文案门禁（t15 自检，最终 HEAD `4f8d2d08` + t15 工作树）**：`check:copy -- --strict` exit0（Web 940；禁用词 0；业务豁免 25；存量豁免 0；待清理白名单 0）；`check:copy:full` exit0（Web 940 + 契约 100 + API 626 = 1666 文件；禁用词 0；业务 25；存量 0；待清理 0；排除 53 = 44 OpenAPI 开发者文档 + 8 纯内部 db 迁移/启动/回退/样本文件 + 1 内部迁移回退守卫（`billing-migration.ts`，HTTP `requireBilling` 仅委托 contracts），`product-eligibility.ts` 不排除；t31 修正分类、t32/t27 复核）。allowlist 仅保留 3 条合法 business phrase（字段配置/自定义字段/数据与字段说明）+ 2 条 business file（2 个 custom-fields copy.ts 的“字段”）；`待接入积木报表` 已随 t19 删除未用属性并移除 phrase；6 条 legacy 与 stale 2 清零；无新增技术豁免。详见 `R2_COPY_GOVERNANCE.md` §13 与 `.local/evidence/review-rectification/r2/copy/allowlist-diff.md`。
- **旧断言/回读**：旧文案断言仅在 `apps/web/tests/`、`apps/api/tests/`、`tests/e2e/` 同步；保留 code/status/data/outcome/零写入/数字/合计/确认边界，不删/不放宽/不 retry/sleep；未改业务逻辑/契约/迁移/权限。定向 API/Web 单测与导出/打印/模板/CSV/Excel 回读结果见 `.local/evidence/review-rectification/r2/copy/`（`w3-tooling-*-final*.log`、`readback-summary.md`）；`check:preflight`、`build` exit0。E2E 定向修改已静态同步，实际受影响 E2E/L1 由独立 verifier 复核；未跑完整 L3/E2E/merge/push/预览/业务库迁移。
- **台账**：`review-377.csv` 377 行全部有处置/理由；采纳 311、改写 32、合并 8、不适用（R1 已整改）26；状态 351 已验证-已审计（t32 独立验证/t27 独立评审 PASS；带 low 残余与未实测边界）+ 26 不适用/待回归，未决 0。`new-candidates.csv` 28 条已验证-已审计（R2-N-013 处置已回填为改写），未决 0。`b9-17.csv` 17 条已验证-已审计。详见 `.local/evidence/review-rectification/r2/copy/README.md`、`review-377.csv`、`new-candidates.csv` 与各 lane REPORT。
- **尚未关闭/后续门禁**：独立 verifier（L0 + build + 定向 API/Web + 受影响 E2E/L1 + 回读/版面量测）、非实现者文案/设计审计、最终评审、完整 L3（需用户批准）与合并/push/预览/业务库迁移均未执行；2560×1440、真实 125%、headed 原生与长表头/说明版面量测仍按 W0 边界；不得把本节自检写成 W3 验收通过或可合并。

## 10. R2 最终收口（2026-12-22，t28 docs-only；基于代码候选 `0bcdf8ce`）

> 状态：**R2 实现、W1A/W1B/W2/W3 定向验证、非实现者设计/文案审计、最终集成复评与独立评审均已完成（带 low 残余与未实测边界）**。本节覆盖 §3 的 W0 待验证状态与 §9 的 t15 中间状态；历史章节保留为审计轨迹。**R2 完整 L3 未执行（需用户另行明确批准）；未 merge/push/预览/业务库迁移/发布，不写整体生产验收或可合并。**
>
> 绑定：代码候选（含 t29/t31 最终代码与测试）`0bcdf8ce2dc0fbac2de167caff0352763d352f2d`；t28 docs-only 提交紧随其后，最终含 docs HEAD 由提交回传/台账登记。分支 `codex/review-rectification-r2`；工作区干净；`git diff --check` exit0。依据：`DECISION_LOG` R2-01…R2-17（含 2026-12-22 用户确认《本批理解》与 F03 方案 A 决定）、`R2_COPY_GOVERNANCE` §14、`DESKTOP_LAYOUT_SPEC` §9、`WEB_UX_SPEC` 修订记录、`r2-stage-review-r2.md`（t30）、`r2-stage-verify.md`（t7）、`r2-w3-verify.md`/`r2-w3-reverify.md`（t26/t32）、`r2-w3-review.md`/`r2-copy-audit.md`/`r2-final-review.md`（t27）、`.local/evidence/review-rectification/r2/`。

### 10.1 逐项最终状态

| 项 | 最终状态 | 证据与边界 |
|---|---|---|
| W0 规格/决策/验收/文案治理 | **完成**（f80570f6 + 5b02032e；docs-only） | R2-01…R2-13；377+B9 17+新候选台账；“无外部复审”的用户授权已记录。 |
| W1A / t2 U-10 V01–V03 + F19/F23 协同 | **实现并验证通过（边界内）**；f01/f02/f03 后续修复见下 | 31576393 动态可用高度/整行取整/短列表不假填；t7：108/108 定向单测/API、headed 1920×945@100% + 兼容 1440×960/1280×800；V01/V02 原缺陷不再复现，V03 短表自然收拢；旧 480 固定高度由 R2-03 取代（历史保留）。 |
| t6 窄屏默认折叠（W1A-narrow） | **完成**（28425091） | ≤1280 默认 64px rail（不写用户偏好），显式偏好优先/跨断点保持；t6 F23 交互验证通过；t29/t32 最终默认 1168 下 resize 2/2 + lifecycle 2/2，longTasks=[]。 |
| t29 F01/F02/F03（t8 阶段评审发现） | **F01/F02/F03 已关闭**（601540f7；t30 pass、t32 独立复核、t27 最终复评） | F01 库龄列 168px/“不可归龄 X 吨”三档 7/7 完整可读；F02 整行取整/无残行（stock-query 7/7、summary/turnover 9/9/5、aging 7/8/4，partial=false）；F03 用户 2026-12-22 选择方案 A 轻量预览：拖动中仅参考线/表头目标宽度预览，pointerup 一次提交，取消/失捕捉清理，键盘直接提交；最终 DOM/宽度/固定列/保存/偏好/50ms 阈值不变；官方 1280 默认态不显式展开而 2/2 pass。 |
| W1B / t3 F13/F14/F15/R05 | **完成并独立验证通过**（f3d7d5ac；t7） | F13 追加单号搜索保留来源条件；F14 参数定义统一/10 接入列表单测+六类浏览器复现；F15 保留有效 pageSize 回第1页；R05 修复前 matched_lines→422、修复后 document_summary→202；F23 审计结果列 1440/1280 完整可见（t7）。 |
| F19 无位移/焦点/批量栏 | **通过（范围/环境内）** | t7 headed 各列表 0→1→0 首行 y 稳定 24/24、焦点/状态播报/批量栏保持；旧 AF-P22-6 由 R2-04 取代；证据见 t7/t26 与 W1A 报告。 |
| F23 可读性/窄屏关键列 | **通过（范围/环境内）**；不宣称 2560/125% | W1A/W1B + t6 + t29：1920×945、1440×960、1280×800 三档关键列可读；≤1280 默认折叠/显式展开兼容；表内横滚允许、不降字号/不隐藏列；全站抽查报表容量满足。 |
| W2 / t4 F20/F21/F22 | **实现并独立验证通过（带 F22 low 残余）**（d4365610；t7） | F20 基线 v3 纯 JSON、无迁移（仍 134 文件/67 组/最高 068）；v1/v2 保留解析并标未核验+整表指纹兜底；F21 单家/混合/0 家逐户结果、仅成功可跳转；F22 明确拒绝可改重试、未知保留原键/正文；**F22 未知结果原键/正文仅组件内存 ref、刷新/外部导航丢失（F05 open low）**。 |
| W3 文案 F24/F28/F29/F30 + 工具/扫描 | **实现、独立验证与独立评审通过（带 low 残余/边界）**；代码链 b2c4dd22…b33f4740 + t31 0bcdf8ce | t9–t25 全链 + t15 b33f4740；377 行处置采纳311/改写32/合并8/不适用26（未决0）；B9 17（采纳/改写 13/4）；新候选 28（改写27+边界保留1，R2-N-013 处置已回填改写）；strict exit0（Web 940；禁用0/业务25/存量0/待清理0）；full exit0（Web940+契约100+API626=1666 文件；0/25/0/0；排除 **53=44 OpenAPI + 8 纯内部 + 1 billing-migration 内部迁移回退守卫**），allowlist 仅 3 business phrase+2 business file、无 legacy/stale/技术豁免、`待接入积木报表` 已删。t26 首轮 F-W3-01/02/03 → t31 修复 → t32 代表组 38/38、copy 23/23、t27 最终复评 PASS。 |
| U-10 主环境/兼容/参考边界 | **主环境真实 headed 1920×1080@100%（内容区1920×945/DPR1）与兼容 headed 1440×960/1280×800 已实测** | 2560×1271/1305/1920×911/1536×695 等为 headless 参考视口，不冒充主场景；**2560×1440 原生与真实系统 125% 未实测**，不改用户系统缩放/不以 DPR/CSS zoom 模拟；不写“U-10 全部完成”。 |

### 10.2 最终残余/未实测（不得写成通过）

- **R2-T27-L01（open low）**：库存库龄报表 empty 提示“也不补 0。；仅…”双标点；语义不影响，留待后续文案小修。
- **R2-T27-L02（open low，O-9 边界）**：`docs/references/print-templates/` 16 个只读参考 JSON 仍有旧技术词（`快照`24 次、`数据合同`29 次等；t14 45 行含 README/manifest）；非运行时加载、O-9 不改资产/指纹，full 仅扫 TS/TSX，不宣称模板 JSON 清零；未来对外使用需另批 B9 资产更新/重发布。
- **F04（open low）**：reports-details 满数据截图/长文本/筛选折行独立 headed 证据仍缺（t26/t32 为加载骨架），未补拍；不写满数据详情视觉通过。
- **F05（open low）**：F22 未知结果请求身份/正文仅内存 ref，刷新/外部导航/弹窗锁闭会丢；未修，保持风险记录。
- **R2-T27-L03（收口动作）**：t15 旧排除口径/台账中间状态已由 t28 回填：排除分类为 44+8+1；review-377 351 行、b9-17 17 行、new-candidates 28 行状态均为已验证-已审计（带 low 边界）；历史行保留。
- **环境/验证边界**：原生 2560×1440、真实 125% 未实测；满数据打印/计费、count-variance 满数据、reports-details 满数据截图未验；B9-0/U-09/实体套打未验；隔离快照 UMI 冷编译 E2E 首跑失败不作最终结论（t32 在最终快照隔离验证通过）；FL-09/FL-20 保持 **OPEN**（R1 既有，未关闭/不放宽/不继承 R2 例外）；完整 **npm run test / npm run test:e2e / L3 未执行**，merge/push/预览/业务库迁移/发布未执行。
## 11. R2 完整 L3 第一次结果与测试修复收口（2026-12-22，t38 docs-only；新代码候选 `d4c90c30`）

> 状态：**R2 完整 L3 第一次（t33）未通过（FAIL）**——`npm run test` 27 fail 全为 API 测试旧文案断言；E2E 主套件因测试正则语法错误 0 tests；目录套件 7 fail 为目录测试旧文案断言。**全部归因测试侧，无产品回归证据；未重试、未改阈值、未享任何 FL 例外。** 随后测试-only 修复链 t34/t35/t39/t40 与独立复验 t36/t41、独立评审 t37 完成；**新代码候选 `d4c90c30d0971e8c854f73eb45434de10291cf31`**（仅含测试修复在已审 `0bcdf8ce` W3 + `4c23599f` docs 之上；无产品/契约/迁移/脚本/docs 变化），t38 docs-only 提交紧随其后，最终含 docs HEAD 由回传/台账登记。**第二次完整 R2 L3 未执行、未通过；必须待用户明确批准后另行执行；未 merge/push/预览/迁移/发布。** 完整首轮原始证据保留在 `.local/evidence/review-rectification/r2/l3/`，不因后续修复改记为通过。

### 11.1 完整 L3 第一次（t33，候选 `4c23599f` / 代码 `0bcdf8ce`）

| 套件 | 结果 | 根因/影响 |
|---|---|---|
| 完整 `npm run test` | **1344 tests / 1317 pass / 27 fail / 0 cancelled / 0 skipped / 0 todo；exit1**；duration 6,519,988.26ms | 27 fail 全在 `apps/api/tests`（机器明细实际 20 文件；任务文本“17 文件”为笔误）：旧 W3 文案断言（`重量（千克）`→`单件重量（千克）`、CSV 旧表头→`原文件行号/原文件中这一行的内容/原因`、旧错误/迁移/盘点/导入/续写文案等）；全部为确定性字符串/正则差异，无连接/超时/数值/合同码失败 → **测试侧**。 |
| E2E 主套件 | **exit1；passed 0 / failed 0；0 tests 执行**（55.7s） | `tests/e2e/stock-three-pages.spec.ts:1985` 非法正则字面量（缺开头 `/`，t15 文案同步引入）导致 Playwright 加载失败（SyntaxError）→ **测试代码语法错误 blocker（L3-R1-01）**，不是产品/环境。 |
| E2E 目录套件 | **39 tests / 32 pass / 7 fail；exit1**（874.3s，单 worker、无 retry） | 7 fail 全为测试旧断言/定位（catalog-exports 3、catalog-p23 1、catalog-p24-flow 1、catalog-ui-states 2）：CSV/XLSX 表头、截断提示、查码说明、无货主占位 → **测试侧（L3-R1-03）**。 |

- 未重试、未改 50ms/其它阈值、未删/放宽断言、未继承/批准任何 FL 例外；**FL-09/FL-20 保持 OPEN**；`F66-1` 历史记录保留（不重开/不新增 FL）；未 merge/push/预览/业务库迁移/发布；不写 L3 通过。
- 原始失败明细：`.local/evidence/review-rectification/r2/l3/npm-test-failure-summary.json`、`npm-test.log`、`npm-run-test-e2e.log`、`e2e-artifacts/suites/*`、`catalog-test-results/`；t33 报告 `.local/review-rectification/r2-l3-r1-report.md`。

### 11.2 测试-only 修复与独立复验/评审

| 任务 | 提交/结论 | 范围与结果 |
|---|---|---|
| t34 API 旧断言修复 | `d49b50810c9cbde57db15de5310bef503f93c9ad`（父 `28ac24b5`） | 20 个 `apps/api/tests` 文件 +56/−31，约 28 处替换覆盖 27 fail；保留 code/status/data/outcome/数字/合计/行列/权限/幂等/零写入/语义/强度。定向 20 文件 **95/95 pass，exit0**（t36 独立同结果 585.6s；首轮 95/93/2 中间失败保留在 t34 日志）。无产品/迁移/契约/E2E/scripts/docs 改动。 |
| t35 E2E 语法/catalog 修复 | `28ac24b51fb950bd010025fbb037d00216ecdc09`（父 `4c23599f`） | 5 个 `tests/e2e` 文件（stock-three-pages 合法正则 + 4 catalog specs 7 处旧断言）；保留导出数据/行数/列/权限/错误/定位。t36 独立 catalog 4 specs **26/26 pass，exit0（10.0m，无 skip/flaky）**；主 `--list` 783/165 exit0。 |
| t36 独立复验（第一轮） | **FAIL（历史，保留）** | API 95/95、catalog 26/26、p5-3/configuration 20/20、sample 13/13 等通过；但独立运行 `shipment-ui.spec.ts` 发现 **F-L3R1-04 high/测试**：`:61` 仍断言 `出库状态：已终结`，当前产品 short_closed=`已短关`（确定性旧文案，非产品/环境）。 |
| t39 main E2E 残留静态修复 | `9a534f577abcb5b6d9d32e295c524c78c2bdc739`（父 `d49b5081`） | 仅 26 个 `tests/e2e` 文件 +105/−101：p5-3/config 及其它 main 旧文案/旧无障碍名（静态+上下文核查；p5-3 7/7、config 13/13；--list 783/165；首轮 timeout/3 组误判已回退保留真实产品句）。 |
| t40 F-L3R1-04 与残留修复 | `d4c90c30d0971e8c854f73eb45434de10291cf31`（父 `9a534f57`；**最终代码候选**） | 仅 7 个 `tests/e2e` 文件 +15/−13：`shipment-ui:61`→`出库状态：已短关`（F-L3R1-04 关闭）；`bucket-switch:202` 提升→转换；`reports-ledger:187` 库存层→库存计量方式；`stock-buckets:107/232`、`stock-layers:106/141`、`stock-three-pages:432` radiogroup→库存计量方式视图；`stock-layers:118` 合计→全部库存；`stocktake:252` 进行中→盘点中；stocktake B3a 在 1280 窄屏截图后恢复 1440 viewport（t6 折叠侧栏测试兼容；保留全部业务断言/截图，经队长批准）。t40 首轮 7 specs 62 passed/2 failed（均测试漂移）→修后 stock-layers 3/3、stocktake 8/8；其余 5 specs 首轮通过。 |
| t41 独立复验（第二轮） | **PASS（带环境观察 E-T41-01/边界）** | 最终 HEAD `d4c90c30`：main `--list` **783 tests/165 files exit0**；t40 7 specs 首跑 **60 passed/4 failed（exit1，8.1m，64 tests）**——4 fail 全为 `bucket-switch.spec.ts` 冷启动最早 `seedCell` 的 POST `/api/v1/master/products` 收到 Umi dev HTML `<!DOCTYPE`（页面/断言前 dev 代理未就绪环境竞态，原始日志/截图/trace 保留）；同 SHA 无代码/测试改动、暖机探针返回 JSON 422 后定向复跑 bucket-switch **4/4 pass，exit0（48.4s，非 Playwright retry）**。其余 6 spec 首跑全过（shipment-ui 6/6、reports-ledger 5/5、stock-buckets 2/2、stock-layers 3/3、stock-three-pages 36/36、stocktake 8/8）；**7 specs 64 唯一测试均在 d4 有实际通过记录，不是单次 64/64 全绿**。F-L3R1-04 关闭；E-T41-01 仅环境观察，不关 FL、不写成产品已修。 |
| t37 独立评审 | **PASS（带 E-T41-01 与未全量复跑边界；无未关闭 blocker/high/medium）** | 最终绑定 `d4c90c30`；`4c23599f..d4c90c30` 共 56 files（20 `apps/api/tests` + 36 `tests/e2e`，+186/−153），无产品/契约/迁移/脚本/docs/package 改动；相对已审 W3 代码候选 `0bcdf8ce` 非测试/docs 改动 0；无删 test/it/describe，无 skip/only/fixme/soft/retries/sleep/force/放宽阈值；断言 added=removed=76，旧→新均保留数字/合计/行列/code/status/data/outcome/权限/幂等/零写入/防连点/短关证据。L3-R1-01/02/03 与 F-L3R1-04 全部关闭；E-T41-01 环境观察保留。 |

### 11.3 新候选、残余与第二次 L3 申请边界

- **代码候选**：`d4c90c30d0971e8c854f73eb45434de10291cf31`（父 `9a534f57`；含测试修复的最终代码/测试）。t38 docs-only 提交基于该 HEAD，最终含 docs HEAD 由回传/台账登记。
- **残余/边界（不因测试修复关闭/改变）**：R2-T27-L01 库龄报表“也不补 0。；”双标点（open low）；R2-T27-L02 只读 `docs/references/print-templates/` 16 JSON 旧词（O-9，非运行时；full 只扫 TS/TSX，不称模板 JSON 清零）；F04 reports-details 满数据截图/长文本/筛选折行证据缺口（open low）；F05 F22 未知结果 ref 仅内存/弹窗锁闭（open low）；L03 已由 t28 回填；2560×1440 原生/真实系统 125%、满数据打印/计费、count-variance 满数据、B9-0/U-09/实体套打未实测；**FL-09/FL-20 保持 OPEN**；完整 L3 第二次未执行、未通过；未 merge/push/预览/业务库迁移/发布。
- **第二次完整 R2 L3**：须用户明确批准后，由 verifier 在**最终含 docs HEAD**（t38 docs 提交后的 SHA）执行完整 `npm run test` + 完整 `npm run test:e2e` 主/目录套件（`retries=0`、`workers=1`、独立临时库、主/目录分别判定）；执行前确保 Umi dev 代理就绪/按 E-T41-01 预热，不把环境竞态写成产品已修/FL 关闭；不得用本次定向 7 specs/26 catalog 结果替代完整 L3。未批准前不重跑同 SHA、不开始第二次 L3。
- 证据：`.local/review-rectification/r2-l3-r1-report.md`、`r2-l3-r1-fix-verify-r2.md`（t41）、`r2-l3-r1-fix-review.md`（t37）、`.local/evidence/review-rectification/r2/{l3,l3-fix-api,l3-fix-e2e,l3-preflight-e2e,l3-fix2,l3-fix-verify}/`；`.local/review-rectification/r2-l3-r1-ledger.md`。
## 12. R2 完整 L3 第二次（L3-R2）结果与修复收口（2026-12-23，t48 docs-only；新代码候选 `638159e1`）

> 状态：**R2 完整 L3 第二次（t42，候选 `544363a0` / 代码 `d4c90c30`）未通过（FAIL）**——单测 **1344/1344 pass**、目录 **39/39 pass** 均全绿，但 main **783 tests / 769 pass / 14 fail（exit1，96.8m）**；14 fail 经修复复验后归为 **1 条 P01 测试时序**（t42 初始按产品记录，t43 诊断后经队长同意重分类为测试时序，非产品）+ **1 条 P02 产品布局**（dashboard 1280 横向溢出 8px）+ **12 条测试旧文案/选择器/t6 兼容**。**P01/P02 与 12 条测试均已修复并由 t46 独立复验 PASS（带环境观察 E-T46-01）、t47 独立评审 PASS（无未关闭 blocker/high/medium）；新代码候选 `638159e145e55513bc10062870bf6b6265cd0a6e`。** 第二次完整 L3 的原始 FAIL 结果不因后续修复改记通过；**第三次完整 R2 L3 未执行、未通过**，须用户另行明确批准并登记预算原因（每批默认最多 2 次常规完整 L3，t33/t42 已用 2 次）后由 verifier 在最终含 docs HEAD 执行；未 merge/push/预览/迁移/发布。
>
> 授权：用户 2026-12-22 明确同意 **仅 R2 完整 L3 第二次**（记录 `.local/review-rectification/R2-L3-R2-AUTHORIZATION-2026-12-22.md`）；不包含第三次、合并、推送、预览重建、业务库迁移或发布。本轮未重试、未改阈值、未删/放宽断言、未享/不继承任何 FL 或性能例外；**FL-09/FL-20 保持 OPEN**；E-T41-01/E-T46-01 为环境观察，不关闭 FL、不写成产品已修。

### 12.1 完整 L3 第二次（t42 @`544363a0`；代码 `d4c90c30`）原始结果

| 套件 | 结果（各只完整运行一次，未重试） | 判定/证据 |
|---|---|---|
| 完整 `npm run test` | **1344 tests / 1344 pass / 0 fail / 0 skipped / 0 cancelled / 0 todo；exit0**；wrapper 5,450,102.7ms（约 90m50s） | 全绿（API/小程序/脚本/设计 token/copy/impact-map 等）；较第一次 1317/1344 体现 t34/t35/t39/t40 修复生效。 |
| 完整 E2E **main** | **783 tests / 769 passed / 14 failed / 0 skipped / 0 flaky；exit1**；5,808.0s（96.8m） | 硬门禁未过；14 fail 全首跑原始失败，无环境/共享状态主因（#6 的 30s timeout 来自旧按钮名定位，不是资源/性能）；原始 logs/trace/error-context 冻结 `.local/evidence/review-rectification/r2/l3-r2/`。 |
| 完整 E2E **catalog** | **39 tests / 39 passed / 0 failed / 0 skipped / 0 flaky；exit0**；844.1s（14.1m） | 目录独立预热后全绿，未因主套件失败跳过；与 main 分别记录、分别判定。 |

- 授权与条件：t42 在 `544363a0`（含 t38 docs）上完整执行单测与 E2E 各一次；E-T41-01 经验：先预热 Umi dev/API 代理（4313/5176、4312/5175）并清缓存，正式全量中 `bucket-switch` 全部通过、**E-T41-01 本次未复现**（t41 历史观察保留，不等于 FL 关闭）。
- 原始证据：`.local/review-rectification/r2-l3-r2-report.md`、`r2-l3-r2-ledger.md`、`.local/evidence/review-rectification/r2/l3-r2/`（`npm-test.log`、`npm-test-summary.json`、`npm-run-test-e2e.log`、`npm-e2e-meta.json`、`e2e-failure-summary.json`、`e2e-artifacts/suites/{main,summary,catalog}.*`、`e2e-artifacts/main/*`、`warmup-*` 等）。

### 12.2 14 条 main 失败逐项最终分类与关闭（t42 初始明细 → t46/t47 最终）

| # | t42 失败（文件:行，测试声明行） | 根因/修复 | 最终状态（t46 实际/t47 复核） |
|---|---|---|---|
| P01 | `b6b-resizable-columns.spec.ts:21` inbound1280 勾选后 rect.y 392→407（+15px） | t42 初始记产品；t43 `5c2d40c5` 诊断：为列设置 Popover/Tooltip 退场未完成致文档高 983→968、scrollY 23→4 的 viewport 漂移；toolbar/container/body **文档坐标 top=415/462 前后一致**、x/w/h 不变；built-dist 探针无位移/无折行 → **测试时序（非产品）**。仅 b6b spec +61/−3：`waitForColumnChromeSettled` 等 overlay 隐藏 + scrollY0 + 两帧 rAF 文档稳定 + scrollY/文档坐标/overlay 防御断言；保留原 selected.rect==unselected.rect 与全部列宽/对齐/50行/保存/导出/批量断言；displacementPx 改实测。**不写产品已修**。 | **关闭**：t43 b6b 全 4 例 **4/4 pass，exit0，1.9m**；四例 displacementPx=0、unselected/selected rect 相同、scrollY0、15列宽一致；F19 `list-ux-a-selection` 4/4、`list-status-layout` 4/4；F02 `r2-t29-table-height` 5/5 pass；t47 复核。 |
| P02 | `owner-filter.spec.ts:288` dashboard 1280 `scrollWidth-innerWidth=8px`、右侧统计按钮被裁 | **产品布局**：`.an-filters` 固定四列，W3 统计方式 Segmented 固有宽约250px 放不进 1280 第四列（约220px），溢出到约1288。t44 `314823cd` 仅 `apps/web/src/features/analysis/dashboard.css` +7：`@media (max-width:1366px) { .an-filters { grid-template-columns: repeat(2,minmax(0,1fr)); } }`，1440 保持四列；不缩字号/不隐藏/不改权限路由文案/不新增 token。 | **关闭**：t46 owner-filter **11/11 pass**（五路径×1440/1280 共10组实际 overflow≤1；1280 2×2 筛选、两统计按钮完整单行、无裁切；页面高度 +64px 仅多一行；截图目视核对）；t47 复核并亲自看 1440/1280 截图。 |
| 1 | `accounts.spec.ts:102` | 测试：`screenshotWidths` 后 viewport 停 1280，t6 ≤1280 默认折叠侧栏致 aside 子链接不可见；t45 仅测试恢复 1440 viewport 再走原导航（保留 1440/1280 截图/权限/隐藏断言）。 | **关闭**：accounts 3/3 pass |
| 2 | `master-p11.spec.ts:271` | 测试：旧 `/058/` → 当前业务句 `业务字典暂不可用，请联系系统维护人员完成升级后再试`；保留旧库 058 mock、导入商品可用、导入客户 disabled。 | **关闭**：master-p11 9/9 pass |
| 3 | `outbound-bucket-ui.spec.ts:661` | 测试：`共 10000 个实际库存桶`→`共 10000 条件重库存明细`；保留 10000 桶分页全量/跨页输入/提交不截断。 | **关闭**：outbound-bucket-ui 8/8 pass |
| 4 | `outbound-bucket-ui.spec.ts:775` | 测试：`共 10000 个原桶`→`共 10000 条件重明细`；保留分页/跨页更正/绝对件数不截断/差额。 | 同上 |
| 5 | `outbound-manual.spec.ts:10` | 测试：按钮 `按扫码预填`→`带入本趟扫码记录`；保留预填2包/0.6000吨、改实发1包/0.2000吨、确认/库存/扫码清单导出2/600/0.6/双宽。 | **关闭**：outbound-manual 1/1 pass |
| 6 | `p5-2-owner-statements.spec.ts:626` | 测试：`按趟更正`→当前多趟说明 `本单分多趟发货。请在趟次记录中选择已确认的那一趟，再更正业务日期。`；保留 API 422 code/message/零写入、逐趟隔离/409/重印。 | **关闭**：p5-2 7/7 pass |
| 7/8 | `reports-basis.spec.ts:143`；`reports-charts.spec.ts:17`×2 | 测试：N-004 不展示数值水位 `journalMaxId`；改为 `not.toContain(number)` + `not.toContain('流水水位')`；保留数据截至/日期更正/UUID禁止/报表数值/basis。 | **关闭**：reports-basis 13/13、reports-charts 8/8 pass |
| 9 | `shipment-layout.spec.ts:6` | 测试：tooltip strict 命中2个（原始状态+长商品）；循环前 heading hover 清理至 count0，目标用 `getByRole('tooltip',{name:content,exact:true})` 再原 toHaveText(content)；保留列宽/两行省略/完整提示/双宽无溢出。 | **关闭**：shipment-layout 1/1 pass |
| 10 | `stock-pending.spec.ts:36` | 测试：tooltip strict 命中2个（待发超过在库+库龄）；用 `getByRole('tooltip',{name:'待发超过在库',exact:true})`（hover/focus 两条路径）；保留颜色/负号/数据/无溢界/请求数。 | **关闭**：stock-pending 3/3 pass |
| 11 | `workbench-kpi-layout.spec.ts:39` | 测试：t6 ≤1280 默认侧栏64（旧期望初始208）；t45 1280 初始断言64，UI toggle 显式展开208后做原四卡布局断言（独立 context、不直接写存储）；1440 保持208→64→208；全部布局断言保留。 | **关闭**：workbench-kpi-layout 2/2 pass |

### 12.3 修复提交/验证/评审（t43→t44→t45；t46/t47）

| 任务 | 提交 | 写域/范围 | 验证/结论 |
|---|---|---|---|
| t43 P01 | `5c2d40c5`（父 `544363a0`） | 仅 `tests/e2e/b6b-resizable-columns.spec.ts` +61/−3；无产品改动 | 官方 b6b 4/4 pass（1.9m）；F19 list-ux-a-selection 4/4 + list-status-layout 4/4；F02 5/5；t46 重跑 b6b 4/4、t47 PASS；P01 关闭（测试时序）。 |
| t44 P02 | `314823cd`（父 `5c2d40c5`） | 仅 `apps/web/src/features/analysis/dashboard.css` +7；无 tests/其他产品 | preflight/build exit0；owner-filter 11/11 pass（1.8m）；t46 11/11、t47 PASS；P02 关闭（产品）。 |
| t45 12 测试 | `638159e1`（父 `314823cd`；**新代码候选**） | 仅 10 个 `tests/e2e` 文件 +32/−15；无产品/API tests/scripts/docs/迁移 | t46 10 specs 全量 **55 passed / 0 failed / 0 skipped / 0 flaky，exit0，6.2m**；main `--list` 783/165 exit0；t47 PASS。 |
| t46 独立复验 | 最终 HEAD `638159e1` | 范围/强度/实际运行复核 | **PASS（带 E-T46-01 环境观察）**：P01/P02 + t45 12 测试全关闭；t42 main 14 fail 全部关闭；t42 单测 1344/1344、catalog 39/39 因 t43–t45 无 API/contracts/catalog 改动继续适用；无未关闭 blocker/high/medium。 |
| t47 独立评审 | 绑定 `638159e1` | 三提交范围/断言强度/无产品回归/环境观察 | **PASS（带 E-T46-01 与低风险边界；无未关闭 blocker/high/medium）**：`544363a0..638159e1` 12 files +100/−18；无 API/contracts/迁移/scripts/docs/package/权限/路由/写链/新库；无删 test/无 retry/sleep/fixme/force/放宽阈值；P01 非产品、P02 产品、t45 测试；E-T46-01 保留。 |

- **修复范围合计**：`544363a0..638159e1` = **12 files +100/−18**（t43 1 test、t44 1 CSS、t45 10 tests）；相对 t38 文档 HEAD 不改变 W3 产品行为（仅 dashboard.css 窄桌面筛选 2×2 产品修复）；无其他产品/契约/迁移改动。新代码候选 `638159e145e55513bc10062870bf6b6265cd0a6e`；t48 docs-only 提交基于该 HEAD，最终含 docs HEAD 由回传/台账登记。
- **t46 环境观察 E-T46-01**：产品/F19 四 spec 组合首跑（b6b + owner-filter + list-status-layout + list-ux-a-selection）20 passed/3 failed（23 tests，3.3m，exit1）；3 fail 全为 b6b 前三条在 `toHaveCount(50)` 读到0行（b6b beforeAll `seedListEvidence` 240 行夹具冷启动数据就绪时序，失败位于 t43 helper 之前第63行），第4条 b6b + owner-filter11 + list-status4 + list-ux4 全过；同 SHA 无代码/测试改动，b6b 单独隔离复跑 **4/4 pass exit0，1.9m**。保留为隔离快照冷启动/夹具观察项，**不关 FL、不写单次全绿、不继承例外**；第三次完整 L3 前建议预热列表夹具/代理及 Umi dev（E-T41-01 本次已预热未复现，历史保留）。
- **残余/边界（不因本次修复关闭/改变）**：F04 reports-details 满数据截图/长文本/筛选折行证据缺口（open low）；F05 F22 未知结果 ref 仅内存/弹窗锁闭（open low）；R2-T27-L01 库龄报表双标点；R2-T27-L02 只读 `print-templates` 16 JSON 旧词（O-9；full 只扫 TS/TSX，不称模板 JSON 清零）；L03 已由 t28 回填；2560×1440 原生/真实系统 125%、满数据打印/计费、count-variance 满数据、B9-0/U-09/实体套打未实测；t39 26 main specs 未全量动态重跑（仅静态+抽样+p5-3/configuration全量）；**FL-09/FL-20 OPEN**。
- **第三次完整 L3 申请边界**：**未执行、未通过**。每批默认最多 2 次常规完整 L3，t33/t42 已用 2 次；第三次须**用户另行明确批准并登记预算原因**，由 verifier 在**最终含 docs HEAD**（t48 docs 提交后 SHA）执行完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、retries=0、workers=1、独立临时库；先清端口/临时库，预热 Umi dev/API 与列表夹具、避免 E-T41-01/E-T46-01），不得以定向 55/55、b6b 4/4、owner-filter 11/11 替代完整 L3；未批准前不重跑同 SHA、不开始第三次；不授权/不执行 merge/push/预览/业务库迁移/发布。
- 证据：`.local/review-rectification/{r2-l3-r2-report.md,r2-l3-r2-ledger.md,r2-l3-r2-fix-verify.md,r2-l3-r2-fix-review.md}`；`.local/evidence/review-rectification/r2/{l3-r2,l3-r2-fix-product-a,l3-r2-fix-product-b,l3-r2-fix-tests,l3-r2-fix-verify}/`；`.local/review-rectification/r2-final-*` 与 `.local/evidence/review-rectification/r2/README.md`。
## 13. R2 完整 L3 第三次（L3-R3）结果与 P14 测试修复收口（2026-12-23，t53 docs-only；新代码候选 `f1ad144e`）

> 状态：**R2 完整 L3 第三次（t49，候选 `1a831b06` / 代码 `638159e1`）未通过（FAIL）**——单测 **1344/1344 pass exit0**、目录 **39/39 pass exit0** 全绿，但 main **783 tests / 782 pass / 1 fail（exit1，93.6m）**；唯一失败 **F-L3R3-01 medium（测试）**：`tests/e2e/analysis-dashboard.spec.ts:215` P14 在 1280 下 `.an-field` top distinct 期望 1 实得 2。根因：t44/P02 已按批准在 ≤1366 将 dashboard `.an-filters` 改为 2×2，旧 P14 仍要求 1280 四字段一行，未随布局更新；P02 本身 t46 owner-filter 11/11 已验证，**无新产品/环境回归**；t49 unit/catalog 全绿不抵销 main 1 failed。随后 t50 仅测试修复（`f1ad144e`）、t51 独立验证 PASS、t52 独立评审 PASS，**F-L3R3-01 关闭（测试侧）**；新代码候选 **`f1ad144ed5fd10cedd9269fbffb21565ddb5bc48`**；t53 docs-only 提交基于该 HEAD，最终含 docs HEAD 由回传/台账登记。**第四次完整 R2 L3 未执行、未通过**，本批已用 3 次完整 L3（t33/t42/t49 均未通过）；第四次须**用户另行明确批准并登记预算原因**后由 verifier 在最终含 docs HEAD 执行；未 merge/push/预览/业务库迁移/发布。
>
> 授权：用户 2026-12-23 明确“**同意在 1a831b06 上执行 R2 完整 L3 第三次**”，为预算例外批准（每批默认最多2次常规 L3；本批已用 t33/t42 两次且均未通过；前两次失败均已定位修复于新 SHA，当前无未关闭 blocker/high/medium）。记录 `.local/review-rectification/R2-L3-R3-AUTHORIZATION-2026-12-23.md`；仅授权第三次，不授权第四次/合并/推送/预览重建/业务库迁移/发布；第三次已执行未通过，**不自动第四次**。本轮未重试、未改阈值/删放宽断言、未采用/继承任何性能或 FL 例外；**FL-09/FL-20 保持 OPEN**；前序 E-T41-01/E-T46-01 为环境观察，本次预热后未复现（历史保留，不关 FL）。

### 13.1 完整 L3 第三次（t49 @候选 `1a831b06` / 代码 `638159e1`）原始结果

| 套件 | 结果（各完整运行一次，未重试） | 判定/证据 |
|---|---|---|
| 完整 `npm run test` | **1344 tests / 1344 pass / 0 fail / 0 skipped / 0 cancelled / 0 todo；exit0**；wrapper 5,256,658.1ms（约87m37s） | 全绿（API/小程序/脚本/设计 token/copy/impact-map）；不抵销 main 1 fail。 |
| 完整 E2E **main** | **783 tests / 782 passed / 1 failed / 0 skipped / 0 flaky；exit1**；5,614.9s（93.6m） | 唯一失败 `analysis-dashboard.spec.ts:215` P14；除该条外 782 tests 全部通过（含 t42 曾失败的 10 spec、b6b 4/4、owner-filter 等）；无 skipped/flaky/重试。 |
| 完整 E2E **catalog** | **39 tests / 39 passed / 0 failed / 0 skipped / 0 flaky；exit0**；798.6s（13.3m） | 独立环境预热后全绿，目录未因主失败短路；主/目录分别记录、分别判定。 |

- wrapper `npm run test:e2e` exit1；起止 `2026-12-23T08:33:52+08:00`→`10:20:46+08:00`，duration 6,414,234.0ms（约1h46m54s）；总体 **L3-R3 未通过**。
- **E-T41-01/E-T46-01 更新**：t49 开工清缓存/临时库并预热 Umi dev/API（4313/5176、4312/5175）与列表夹具；正式 main 中 `bucket-switch`/b6b 全部通过，**E-T41-01、E-T46-01 本次均未复现**（t41/t46 历史失败证据保留；不关 FL、不写单次全绿/产品已修）。
- 原始证据：`.local/review-rectification/r2-l3-r3-report.md`、`r2-l3-r3-ledger.md`、`.local/evidence/review-rectification/r2/l3-r3/`（`npm-test.log`、`npm-test-summary.json`、`npm-run-test-e2e.log`、`npm-e2e-meta.json`、`e2e-artifacts/suites/*`、`e2e-artifacts/main/*` 等）。

### 13.2 唯一失败 F-L3R3-01 与 t50/t51/t52

- **F-L3R3-01 medium（测试，已关闭）**：`analysis-dashboard.spec.ts:215` P14 旧断言在 desktop 循环中要求 `.an-field` 四项与 KPI/排行等全部 top distinct=1；1280 经已批准 P02 布局（t44 `dashboard.css` `@media(max-width:1366px) .an-filters 2×2`）后 `.an-field` 实际两行（distinct=2），旧期望失败。**不是新产品/环境回归**：t46 owner-filter 11/11 已验证 P02；t49 唯一失败只是旧 P14 未同步。产品/CSS 在 t49→t50 未修改。
- **t50 修复**：`f1ad144ed5fd10cedd9269fbffb21565ddb5bc48`（父 `1a831b06`；仅 `tests/e2e/analysis-dashboard.spec.ts` 1 file +15/−2）。
  - 标题更新为 `P14 ordinary filters wrap 2×2 at 1280 while rankings stay on one row at both desktop widths with no page overflow`。
  - 保留 `.an-field` `toHaveCount(4)`；新增 `expect.poll` 对 rounded top 分组计数 `.toEqual(width === 1440 ? [4] : [2, 2])`：**1440 四字段同一行（唯一 top/4字段）；1280 明确两行、每行2（distinct2）**；3+1/三行不通过。
  - 其余 `.an-kpi`4、`.an-top-col`3、`.an-row-2-1 .an-section`2 保留 top distinct=1；原四字段/四 KPI/三排行/两结论/对账、每宽 `scrollWidth<=innerWidth`、1440 页面高≤2400、图表 ready、卡片高度108/圆角8/字号28、URL/请求、390 移动、双宽/390 截图与 metrics 全保留；无删/放宽/retry/sleep/force/改阈值，无产品/CSS/其他测试/scripts/docs/迁移改动。
  - t50 验证：`npm run check:preflight` exit0；定向 `analysis-dashboard.spec.ts --workers=1 --retries=0` **16 passed/0 failed/0 skipped/0 flaky，exit0，1.5m**（首跑全过、无环境复跑）；`--list` exit0 **783 tests/165 files**；证据 `.local/evidence/review-rectification/r2/l3-r3-fix-dashboard/`。
- **t51 独立验证 PASS（无未关闭 blocker/high/medium）**：在 `f1ad144e` 隔离快照（仅覆盖同 SHA 测试文件，SHA256 与 worktree 一致）沿用 t49 预热环境，定向 spec **16 passed/0 failed/0 skipped/0 flaky，exit0，96.0s（1.6m）**，P14 第5例 3.9s 通过；`--list` 783/165 exit0；无 E-T41/E-T46 复现；F-L3R3-01 关闭（测试侧）。报告 `.local/review-rectification/r2-l3-r3-fix-verify.md`；证据 `.local/evidence/review-rectification/r2/l3-r3-fix-verify/`。
- **t52 独立评审 PASS（无未关闭 blocker/high/medium；无 needs_revision findings）**：最终绑定 `f1ad144e`；范围仅 1 file +15/−2；唯一 `-test` 为同一 P14 标题重写（非删用例），无删断言/无 skip/only/fixme/soft/retry/sleep/force/阈值放宽；核实 t51 meta sha=f1ad144e、exitCode0、duration 96,026.1ms、16 passed、P14 通过；dashboard.css 1366 `.an-filters 2×2` 仍在最终 HEAD，与批准 P02 及 t46 owner-filter 11/11 一致，不写产品已修。报告 `.local/review-rectification/r2-l3-r3-fix-review.md`。
- t49 原始结果保留并适用：unit 1344/1344、catalog 39/39、main 782 passed/1 failed（唯一 F-L3R3-01）不改写为通过；其余 782 main 结果因 t50 仅改该 spec 测试而保留；唯一失败已关闭。

### 13.3 新候选、残余与第四次 L3 申请边界

- **新代码候选**：`f1ad144ed5fd10cedd9269fbffb21565ddb5bc48`（父 `1a831b06`；仅 analysis-dashboard P14 测试 +15/−2）；t53 docs-only 提交基于该 HEAD，最终含 docs HEAD 由回传/台账登记。
- **残余/边界（不因本次修复关闭/改变）**：F04 reports-details 满数据截图/长文本/筛选折行证据缺口（open low）；F05 F22 未知结果 ref 仅内存/弹窗锁闭（open low）；R2-T27-L01 库龄报表双标点；R2-T27-L02 只读 print-templates 16 JSON 旧词（O-9；full只扫TS/TSX，不称模板JSON清零）；L03 已由 t28 回填；2560×1440原生/真实系统125%、满数据打印/计费、count-variance满数据、B9-0/U-09/实体套打未实测；t39 26 main specs 未全量动态重跑（仅静态+抽样+p5-3/configuration全量）；low R2-T47-O1（overlay退场等待仅局域 b6b、column-helpers 未改）保留观察；E-T41-01/E-T46-01 前序环境观察历史保留（本次 t49/t51 预热后未复现）；**FL-09/FL-20 OPEN**。
- **第四次完整 R2 L3 申请边界**：**未执行、未通过**。本批已用 3 次完整 L3（t33/t42/t49 均未通过，第三次为用户 2026-12-23 批准的预算例外）；第四次须**用户另行明确批准并登记预算原因**后，由 verifier 在**最终含 docs HEAD**（t53 docs 提交后 SHA）执行完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、retries=0、workers=1、独立临时库；先清端口/缓存/临时库，预热 Umi dev/API 与列表夹具以防 E-T41-01/E-T46-01）；不得以 t50 16/16、t51 16/16、t52 PASS、main `--list` 替代完整 L3；未批准前不开始第四次/不重跑同 SHA；不授权/不执行 merge/push/预览/业务库迁移/发布。
- 证据：`.local/review-rectification/{r2-l3-r3-report.md,r2-l3-r3-ledger.md,r2-l3-r3-fix-verify.md,r2-l3-r3-fix-review.md}`、`R2-L3-R3-AUTHORIZATION-2026-12-23.md`；`.local/evidence/review-rectification/r2/{l3-r3,l3-r3-fix-dashboard,l3-r3-fix-verify}/`；`.local/review-rectification/r2-final-*` 与 `.local/evidence/review-rectification/r2/README.md`。
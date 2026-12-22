# R2 全站布局、列表体验与业务文案验收记录（R2_ACCEPTANCE）

> 状态：**R2-W0 规格/决策/验收门禁完成（2026-12-22，docs-only）。** 用户 2026-12-22 已确认 R2《本批理解》（`.local/review-rectification/25-R2-BATCH-UNDERSTANDING.md`），R2 分支 `codex/review-rectification-r2` / worktree `.local/r2-review-rectification-work` 从 master **`6c74d988`**（R1 本地合并）创建。**W0 只写 docs 与 `.local` 证据，未改产品/正式测试/迁移，未跑完整 test/E2E/L3，未 merge/push/预览/业务库迁移/发布；W1A/W1B/W2/W3 及后续验证/评审/收口均未开始，本记录不关闭任何发现、不写实现通过。**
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
- **文案门禁（t15 自检，最终 HEAD `4f8d2d08` + t15 工作树）**：`check:copy -- --strict` exit0（Web 940；禁用词 0；业务豁免 25；存量豁免 0；待清理白名单 0）；`check:copy:full` exit0（Web 940 + 契约 100 + API 626 = 1666 文件；禁用词 0；业务 25；存量 0；待清理 0；排除 53 = 44 OpenAPI 开发者文档 + 9 纯内部 db 迁移/启动/回退/样本文件，`product-eligibility.ts` 不排除）。allowlist 仅保留 3 条合法 business phrase（字段配置/自定义字段/数据与字段说明）+ 2 条 business file（2 个 custom-fields copy.ts 的“字段”）；`待接入积木报表` 已随 t19 删除未用属性并移除 phrase；6 条 legacy 与 stale 2 清零；无新增技术豁免。详见 `R2_COPY_GOVERNANCE.md` §13 与 `.local/evidence/review-rectification/r2/copy/allowlist-diff.md`。
- **旧断言/回读**：旧文案断言仅在 `apps/web/tests/`、`apps/api/tests/`、`tests/e2e/` 同步；保留 code/status/data/outcome/零写入/数字/合计/确认边界，不删/不放宽/不 retry/sleep；未改业务逻辑/契约/迁移/权限。定向 API/Web 单测与导出/打印/模板/CSV/Excel 回读结果见 `.local/evidence/review-rectification/r2/copy/`（`w3-tooling-*-final*.log`、`readback-summary.md`）；`check:preflight`、`build` exit0。E2E 定向修改已静态同步，实际受影响 E2E/L1 由独立 verifier 复核；未跑完整 L3/E2E/merge/push/预览/业务库迁移。
- **台账**：`review-377.csv` 377 行全部有处置/理由；采纳 311、改写 32、合并 8、不适用（R1 已整改）26；状态 351 已实现-待验证/待回填 + 26 不适用/待回归，未决 0。`new-candidates.csv` 28 条已实现-待验证/待回填，未决 0。`b9-17.csv` 17 条由 t14 实施并保留证据。详见 `.local/evidence/review-rectification/r2/copy/README.md`、`review-377.csv`、`new-candidates.csv` 与各 lane REPORT。
- **尚未关闭/后续门禁**：独立 verifier（L0 + build + 定向 API/Web + 受影响 E2E/L1 + 回读/版面量测）、非实现者文案/设计审计、最终评审、完整 L3（需用户批准）与合并/push/预览/业务库迁移均未执行；2560×1440、真实 125%、headed 原生与长表头/说明版面量测仍按 W0 边界；不得把本节自检写成 W3 验收通过或可合并。

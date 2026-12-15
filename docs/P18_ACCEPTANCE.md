# P18 报表分析组改版（REPORTS-v2）· 验收记录

> **结论（2026-12-15 最终）：实现、L2 独立验证、L3 组级门禁与独立评审完成；L2 PASS（产品面），独立评审 PASS，设计理念审计 aligned、principle gap 0；L3 R2 通过（`03f910fe`：完整单测 1101/1101、完整 E2E 主 656/656、目录 22/22，无失败/flaky/重试，未使用 FL-09/FL-20 例外）。用户批准后已 `--no-ff` 合并 master `2a73e1b2` 并 push `origin/master`（merge tree 与 `03f910fe` 相同）；生产/设备验收未做。residual 与 acceptable deviation 见 §9，不写成达标；FL-09/FL-20 仍 OPEN（R2 未复现不关闭）；L3 通过 ≠ FL 关闭 ≠ 合并授权。**
>
> 基线：`master d0626ed2`（P17 已合并）｜分支：`codex/p18-reports`（R1 `fb7ed649` → 测试修复 `03f910fe`）｜合并：**`master 2a73e1b2`**（`--no-ff`，已 push `origin/master`；merge tree = `03f910fe`）｜工作树：`.local/p18-work`｜迁移：**118 文件 / 最新 059 / 不建 060**｜计数：**40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**。
>
> 依据：页面唯一口径 [REPORTS_PAGE_SPEC.md](REPORTS_PAGE_SPEC.md) §0.11；施工合同 [P18_SPEC.md](P18_SPEC.md)；对账单覆盖 [P5_2_SPEC.md](P5_2_SPEC.md) §11.4；决策 [DECISION_LOG.md](DECISION_LOG.md) P18-1…P18-17；批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P18。验证记录 `.local/p18-l2-ledger.md`、L3 台账 `.local/p18-l3-ledger.md`（R1）/`.local/p18-l3b-ledger.md`（R2）、独立评审与设计审计 `.local/p18-review.md`、证据 `.local/evidence/p18-l2/`、`.local/evidence/p18-l3/`、`.local/evidence/p18-l3b/`、`.local/evidence/p18-visual/`（均不进 Git）。

---

## 1. 结论摘要

| 面 | 结论 |
|---|---|
| 功能完成度 | 报表分析组 7 入口（6 张报表 + `/statements` 列表/详情）按 REPORTS-v2 完成：分型壳与首屏标准、明细默认本月与快捷期间、汇总上一完整月/有变动筛选/服务端排序/趋势对齐/规格/单导出、周转三类分类与默认排序、库龄两段构成与三快捷入口、盘点差异默认只看差异与 1280 列宽修复、对账单只读覆盖统计/9 列/四态/详情动作层级 |
| 验证（L2） | `check:preflight` exit 0；`build` exit 0；定向 API/单测 **87/87 pass（29 文件）**；定向 E2E **15 spec / 100 tests** 首跑 99 passed + 1 failed（测试侧 drift），task-12 仅改测试后复跑 `report-interactions.spec.ts` **3/3 pass**；真实浏览器 1440×960/1280×800 capture **78/78 pass**（L2 详细见 §4–§7） |
| 验证（L3） | **R1 `fb7ed649` 未通过**：单测 1101/1101；主 649/656（7 失败）、目录 20/22（2 失败）；无已证实 P18 产品缺陷。**测试修复 `03f910fe`**（仅 4 个 `tests/e2e/` 文件）。**R2 `03f910fe` 通过**：单测 **1101/1101**（exit 0，60m50s）、E2E 主 **656/656** + 目录 **22/22**（exit 0，80m30s），`retries=0`、`workers=1`、独立临时库，**无失败/无 flaky/无重试，未使用 FL-09/FL-20 例外** |
| 独立评审 | **PASS**；高/中优先级 F-01～F-09 均修复并经定向 E2E/独立浏览器复验；无残余 blocker/high；无产品回归 |
| 设计理念审计 | 7 入口逐页 **aligned**（另有已登记 acceptable deviation / 残留风险，见 §9）；**principle gap 0** |
| 不变量 | **40/15/23/7**；迁移 **118/059**、无 060；`routes.ts`/侧栏/权限/迁移零 diff；无新路由/侧栏/权限点/角色/写接口/写链改动；无新 UI 库/字体/图表库；读接口零写入 |
| 合并/发布 | 用户明确批准后已 `--no-ff` 合并 `codex/p18-reports@03f910fe` 到 `master`，merge **`2a73e1b2`**（`2a73e1b24c38b141099aa498908a336710ea870f`），已 push `origin/master`（`d0626ed2`→`2a73e1b2`）；merge tree 与 `03f910fe` 相同。主预览由 lead 在 docs 收口后按 master 重建（代码树 `2a73e1b2` = `03f910fe`；API 4311 / Web 5174，以 lead 最终确认为准，不记 PID/head）。**生产/设备验收未做；FL-09/FL-20 保持 OPEN** |

## 2. 基线、工作树与状态分层

- 基线 `master d0626ed2`（P17 库存组全量改版已合并；`master 828b33d4` + closeout docs）；分支 `codex/p18-reports`（R1 `fb7ed649` → 测试修复 `03f910fe`）。L2 验证时实现改动在工作区未提交（HEAD `d0626ed2`），阶段 B 用独立分支预览 4315/5177 + 样本克隆库；L3 R1/R2 分别在干净工作区的 `fb7ed649`/`03f910fe` 上执行（工作区运行前后 CLEAN）。最终合并 `master 2a73e1b2`（`--no-ff`，已 push），merge tree = `03f910fe`。
- 状态分层：**代码完成**／**构建通过**（`build` exit 0）／**L2 独立验证 PASS**（preflight + build + 定向 API + 定向 E2E + 真实浏览器量测）／**L3 组级门禁 R2 通过**（`03f910fe`：单测 1101/1101、主 656/656、目录 22/22）／**独立评审 PASS + 设计审计 aligned / principle gap 0**／**已合并 master `2a73e1b2` 并 push**／**主预览按 master 由 lead 重建（以 lead 最终确认为准）**／**生产与设备验收未做**。各项不得互相替代。
- 预览：L2 期间主预览 5174/4311 未动；阶段 B 使用独立分支预览 4315/5177（只读克隆临时库，验证后停止并删除克隆库）。L3 期间 4311/5174 主预览为旧 PID 24176，未被触碰。合并后主预览由 lead 在 docs 收口后按 master `2a73e1b2`（代码树 `03f910fe`）重建（API 4311 / Web 5174）；是否已完成及实际 PID/head 以 lead 最终确认为准，本记录不写不存在的 PID/head。

## 3. 范围、改动与不变量

- **7 入口**：`/reports/details`、`/reports/stock-summary`、`/reports/stock-ledger`、`/reports/aging`、`/reports/turnover`、`/reports/count-variance`、`/statements`（独立第 7 入口）+ 隐藏详情 `/statements/:id`；`/reports/monthly` 隐藏重定向保留；`/stock/journal` 不恢复。**不新增/不删除路由（含隐藏）、侧栏、权限点或角色。**
- **改动面**：Web 报表六页 + 对账单列表/详情与公共报表壳/列/图/文案；API 报表读模型（汇总/周转/库龄/盘点差异/流水）、对账单只读覆盖与导出规格；`packages/contracts` 报表/对账契约增量与 OpenAPI；测试与 `impact-map` 同步。`routes.ts`、侧栏、权限/鉴权、`apps/api/migrations` 零 diff。
- **不变量核对（评审独立核对 PASS）**：
  - 页面计数 `routes.ts` 实测 path 40、hideInMenu 15、`/reports/*` 7；侧栏 23 不变；`routes.ts`/侧栏/壳零 diff。
  - 迁移 118 文件、最新 059、无 060；迁移目录零 diff。
  - 仅新增只读 `GET /api/v1/statements/coverage`（`web` 通道，admin/operator 同权）；无新写接口；`statements/generate.ts` 仅把 `ownersWithData` 抽到 `coverage.ts` 复用（生成批量上限 `STATEMENT_BATCH_LIMIT` 语义等价）；快照/打印/更正/库存/审计写链未变；报表读模型只读。
  - 依赖与 UI：`package.json`/lock/workspace package 零 diff；Web diff 无新第三方 import；无字体引入；新样式用现有 token。
  - 保存视图/默认视图/列设置/拖宽/导出/URL：`useListState`/view store/`WEB_LIST_VIEW_SCHEMA_VERSION`/key 未改；P10 默认视图与显式 URL 优先级保留；导出仍走 `viewToken` 三范围（`reports.spec` 导出三范围对比通过）。
  - 对账单覆盖不被批量上限截断：`readStatementCoverage` 调用 `ownersWithData(db, period)` 不传 limit；生成入口 `batchOwnersWithData` 保留 100 上限。

## 4. 验证数字（L2；不含 L3）

### 4.1 静态预检与构建

| 项 | 结果 | 证据（`.local/evidence/p18-l2/`） |
|---|---|---|
| `npm run check:preflight`（最终） | **exit 0**；typecheck 通过；文案扫描 **802 文件**/禁用词 **0**；token **838 文件**/现有 18/新增 **0**；hover-tooltip **487 TSX**/裸 DOM title **0** | `preflight-final.log` |
| `npm run build`（最终） | **exit 0**（严格类型检查 + Umi Web 构建，dist 更新） | `build-final.log` |

### 4.2 定向 API/单测

- **87 tests / 87 pass / 0 fail，exit 0**（29 文件，含 P18 新增 4 文件：`p18-report-summary.test.ts`、`p18-report-derived.test.ts`、`p18-statements-coverage.test.ts`、`p18-report-export.test.ts`，以及 P9 报表、P5-2 对账、导出/交互/图表、`reports`、`stock-aging`、`analysis-derived`、`web-lists`、`web-exports`、`b6b-export`、`openapi-schemas` 回归）；证据 `api-tests-final.log`。
- 阶段 A 的 24 文件 72/72 为过程记录；最终以 29 文件 87/87 为准。
- P18 导出：报表/库存流水 `productName` 携带规格（`名称（规格）`），无规格仅名称、不输出 null/undefined；报表 XLSX 与流水 XLSX/CSV 商品名称列与屏幕一致；`p18-report-export.test.ts` 与 `reports.spec.ts` B3b 导出对比通过。

### 4.3 定向 E2E

- 范围：因 `tests/e2e/`、`packages/contracts/`（impact-map 映射 `all`）与 `apps/web/src/components/`（组件映射 `all`）触发 `all`，按合同改用 **15 个定向 spec / 100 tests**（含 lead 指定 `reports.spec.ts` 导出对比）：`reports.spec.ts`、`reports-details.spec.ts`、`reports-summary.spec.ts`、`reports-ledger.spec.ts`、`reports-aging.spec.ts`、`reports-turnover.spec.ts`、`reports-variance.spec.ts`、`reports-charts.spec.ts`、`reports-basis.spec.ts`、`reports-closeout.spec.ts`、`report-derived.spec.ts`、`report-interactions.spec.ts`、`reports-interactions-acceptance.spec.ts`、`p5-2-owner-statements.spec.ts`、`list-default-view.spec.ts`。
- **首跑：99 passed / 1 failed / 0 flaky**（`retries=0`、`workers=1`、独立临时库；10.5m）。唯一失败 `report-interactions.spec.ts:89`（旧断言期待 `band=unagedGrams`，实际 `quick=unaged`）——归类 **测试侧 drift（旧断言未随 P18 quick 口径更新），产品行为符合 P18 §0.11.5**；失败证据冻结保留：`e2e-phaseB-fail/`（`report.json`、trace、error-context、截图、API 日志）。
- task-12 仅改 `tests/e2e/report-interactions.spec.ts`（断言改 `quick=unaged`，保留旧 `band=unagedGrams` 深链接兼容覆盖；未删断言、未放宽阈值、未加 retries）；修复后独立复跑该 spec **3/3 passed（51.0s）**，证据 `e2e-report-interactions-rerun.log`/`.json`。产品代码在修复前后未变。
- 未跑 `npm run test:e2e:impact`（映射 `all`，按合同改用定向 spec 集）；完整 E2E 属 L3（R1/R2 结果见 §10）。

### 4.4 真实浏览器量测（1440×960 / 1280×800）

- 新构建 + 独立预览 4315/5177 + 样本克隆库，管理员 `owner` 登录；**78/78 断言通过**（`capture-final.log`、`metrics.json`、`screens/` 24 张截图）。
- 阶段 A 72/73（唯一失败 `aging.1280.visible>=4`，firstTop 641 仅 3 行）已由 task-7 修复并复测 PASS；阶段 B capture 首跑 76/78 为验证脚本仍断言已删除的旧 `report-accuracy` 块（脚本过期，非产品），更新脚本后 78/78。最终状态以 78/78 为准。

## 5. 真实浏览器首屏与交互验证

### 5.1 首屏容量（1440×960 / 1280×800）

| 页面/状态 | 首行 y（1440 / 1280） | 完整可见行（1440 / 1280） | 行数 | 验收线 | 判定 |
|---|---|---|---|---|---|
| 明细（上月 2026-11，total 40） | 528 / 528 | **10 / 6** | 40 行 | ≥9 / ≥6 | PASS |
| 流水（默认近 12 月，total 822） | 528 / 528 | **10 / 6** | 50 行/页 | ≥9 / ≥6 | PASS |
| 汇总（默认上一完整月 2026-11，total 126） | 559 / 581 | **9 / 5** | 50 行/页 | ≥7 / ≥4 | PASS |
| 库龄（默认两段构成态，total 126） | 619 / 619 | **8 / 4** | 50 行/页 | ≥7 / ≥4 | PASS（A 的 641/3 已修复） |
| 周转（默认近 6 月，total 126） | 573 / 601 | **9 / 4** | 50 行/页 | ≥7 / ≥4 | PASS |
| 盘点差异（2026-11 样本：全部 2 行，默认 diff 1 行） | 591 / 613 | 1 / 1 | 1 行 | 样本不足，只验默认 diff、不截断/不横滚 | 通过（**不宣称 ≥7/≥4 容量达标**，见 §9） |
| 对账单 2026-11（3 行：1 有行 + 2 零行） | — | 9 列 1440/1280 均在视口；页面/表内溢出 0 | — | 9 列可读 | PASS |

- 所有页面 1440/1280：`pageOverflow=0`；无横向滚动表容器（`.tableOverflow=[]`）；库龄 1280 复测 firstTop 619、可见 4 行。
- 库龄五档完整态用紧凑六段横向构成条（不占 320px 图表），1440/1280 均达标；零库存 `closingGrams===0` 走紧凑态，不画空坐标轴/0% 条（E2E 已覆盖）。

### 5.2 交互与功能核对（最终构建，全部 PASS）

- **明细**：默认请求 `2026-12-01..2026-12-14`、URL 不写期间、空态文案可见、不自动切期间、「查看上月」1 个；点击后写 `fromDay=2026-11-01&toDay=2026-11-30`、total=40；快捷今天/昨天/本月/上月/近 30 天 + 自定义。
- **汇总**：默认 `2026-11-01..2026-11-30`；请求 `activity=all&sortBy=activity&direction=desc&trendMonths=12`；`movementCounts {total:126, moved:23, unmoved:103}`，chips 全部 126 / 本期有变动 23 / 无变动 103；趋势默认折叠，展开 12 个月 `2025-12..2026-11`，标题「近 12 个月收发趋势」、区间「2025-12 至 2026-11 · 与表格本期 2026-11 对齐」；**趋势合计可见**「趋势期间合计：入库 3839.7270 吨 · 出库 3825.2691 吨 · 净入库 14.4579 吨」（`report-trend-totals`）；点击有变动 chip → `activity=moved`、total=23、计数保持全量；`groupBy=owner` 货主列仅 1 列（表头/单元格各 1）。单月隐藏期间列；其他库存变动列默认可见；关键指标按期初/入库/出库/调整/期末，无净额并列/重复。
- **趋势非月末语义（独立只读 API 核对）**：`fromDay=2026-12-01&toDay=2026-12-14&trendMonths=12` → 12 点 `2026-01..2026-12`，`chart.range {fromDay:2026-01-01, toDay:2026-12-14}`，表格 `report {fromDay:2026-12-01, toDay:2026-12-14}`，无未来月份（与 P18-15 裁决一致；非月末回归单测 `p18-report-summary.test.ts` 通过）。
- **周转**：`categories {noOutbound:16, calculable:61, empty:49, emptyNotApplicable:6, emptyUnverifiable:43}`，total=126；chips 全部 126 / 无出库 16 / 可计算 61 / 次数为空 49；默认 `risk` 顺序前 16 行无出库（平均库存降序 128.1825→0.9565），其后可计算（天数降序 12772.8→…）；整体次数/天数 `null+原因`；状态/说明/原因列可见；趋势默认折叠。
- **库龄**：`quickCounts {all:126, over90:32, unaged:31}`，三快捷文案与计数可见；整体超 90 天 KPI `—`（API null）；两段构成「已归龄 755.0679 吨（54.2%，分档不可汇总）/ 不可归龄 638.0883 吨（45.8%）」，两段构成态不画假五档；**`quick` 与 `band` 互斥**（切换/提交/直接 URL 均不叠加，`quickCounts` 回到全量；E2E 互斥用例通过）。
- **盘点差异**：默认 `scope=diff`、`direction=all`；样本 `totalLines=2, differenceLines=1, accuracy=0.5`；默认 diff 1 行，切 `scope=all` 后 2 行；准确率/分母在 KPI 副标题、verdict、note 可见（「2 行中 1 行 · 准确率 50.00%」「分母为当前筛选范围全部盘点行」），页面中部旧重复「盘点准确率」块已删除（`report-accuracy` 0）；1280 单元格溢出 countDate/documentNo/differencePackages/checkState 均 0；1280 firstTop=613、可见 1 行（较阶段 A 703/0 改善）。
- **对账单**：9 列表头（月单号/货主/业务月/版本状态/入库合计/出库合计/生成时间人/明细行/操作）在 1440/1280 全部可见、无溢出；0 行标识「0 行 / 无收发」可见；覆盖条四指标、名单、生成预览有/无数据货主；详情重印唯一 primary、多版本版本链当前项 default +「当前」Tag（非 primary）、更正版进「更多」+二次确认、单版本折叠、参考库存「仅供参考」从属；operator 只读（无生成入口/无「更多」/无「生成更正版」；直接 POST `/api/v1/statements/generate` → 403，中文提示）；覆盖失败显示告警不把 0 当真值。

## 6. 关键数据口径与正式覆盖样本（含旧样例纠正）

- **汇总**：样本 2026-11（上一完整月）total 126；`movementCounts {total:126, moved:23, unmoved:103}`；趋势窗口 `2025-12..2026-11` 与本期对齐，趋势合计可见；非月末示例见 §5.2。
- **周转**：样本近 6 个月 126 行 = 可计算 **61** + 无出库 **16** + 次数为空 **49**（其中不适用 6、不可验证 43）；与只读样本 JSON 复核一致。
- **库龄**：样本 126 行；`quickCounts {all:126, over90:32, unaged:31}`；两段构成 `已归龄 755.0679 吨（54.2%）/ 不可归龄 638.0883 吨（45.8%）`；整体超 90 天占比 `null + 原因`。
- **对账单覆盖（正式 `GET /api/v1/statements/coverage`，按 `ownersWithData` 已确认业务日期/更正/有效状态/启用货主规则实测）**：

| 业务月 | 本月有收发货主（ownersWithData） | 已生成（generated） | 待生成（pending） | 零行月单（zeroLine） | 界面状态（样本） |
|---|---:|---:|---:|---:|---|
| 2026-12 | 0 | 0 | 0 | 0 | `no-data`「本月暂无已确认收发」 |
| 2026-11 | 1 | 3 | 0 | 2 | `all-generated` + 2 份零行（1 份有行 + 2 份零行，共 3 行） |
| 2026-10 | 0 | 1 | 0 | 1 | `no-data` + 1 份零行 |
| 2026-09 | 0 | 0 | 0 | 0 | `no-data` |

  - **旧样例纠正**：此前评审稿 B（`.local/evidence/reports-review/2026-12-14/REPORT.md`）按明细/流水样本**推算**并曾写 2026-10「有收发 1/已生成 1/待生成 1/零行 1」、2026-09「有收发 1/已生成 0/待生成 1/零行 0」（即 1/1/1/1、1/0/1/0）——**不是正式口径，已纠正为正式 `ownersWithData` 结果：2026-10 = 0/1/0/1、2026-09 = 0/0/0/0**；`inbound_receipts`/`outbound_trips` 仅 2026-11 有已确认数据（旧导入/未确认行按规则排除）。文档与报告引用旧样例处须以本表为准或加注「已纠正」。
  - 样本库中「有收发未生成」态不可见（2026-11 已生成），由 `p5-2-owner-statements.spec.ts` 夹具（构造 2026-10/11 有收发未生成→生成）与 `p18-statements-coverage.test.ts`（2026-08..11 四态并存）覆盖通过。

## 7. 权限、不变量与导出/规格核对

- **operator 只读**：覆盖条只读可见；无「生成月单」/生成入口；详情无「更多」/「生成更正版」；「重印」enabled 且为唯一 primary；直接 POST 生成 → **403**。admin/operator 对 `/reports/*` 与覆盖接口同权只读；生成/更正仍 admin。
- **对账单**：9 列 1440/1280 可读、无溢出；0 行标识；覆盖四指标/名单/四态；生成预览有/无数据货主；详情重印唯一 primary、版本链当前项非 primary；版本/快照/打印/更正/写链语义不变。
- **导出与规格**：报表/流水导出 `productName` 在规格非空时导出 `名称（规格）`，空规格仅名称、不输出 null/undefined；屏幕商品列名称+规格两行；屏幕/导出对比差异 0。

## 8. 独立评审与设计理念审计

- **独立评审**：`PASS`（非「可合并」结论）。高/中优先级 F-01～F-09 均已修复并经实现/定向 E2E/最终独立浏览器复验；无残余 blocker/high；变量、API 增量、样本口径、对账单覆盖/权限/写链、设计矩阵均通过。
  - 已关闭项摘要：F-01 库龄五档首屏（紧凑六段构成条，1440 8/1280 4）；F-02 `groupBy=owner` 单列；F-03 零库存紧凑态；F-04 库龄真实 1280 3 行（移除重复 reasons 行，firstTop 619/4 行）；F-05 删除重复「盘点准确率」块；F-06 `quick`/`band` 互斥；F-07 多版本版本链当前项非 primary；F-08 导出 `productName` 带规格；F-09 趋势合计可见。
- **设计理念审计**（非实现者，`TEAM_TEST_GOVERNANCE` §18）：7 入口逐页 **aligned**（明细、汇总、流水、库龄、周转、盘点差异、对账单列表/详情）；**principle gap 0**；另有已登记 acceptable deviation / 残留风险（§9）。审计报告 `.local/p18-review.md` §4/§6、证据 `.local/evidence/p18-l2/screens/`、`.local/evidence/p18-visual/`。
- 审计通过 ≠ L3 通过 ≠ 可合并；本记录不构成合并授权。

## 9. 残留风险、acceptable deviation 与待补验收（均不写成达标）

| 编号 | 类型 | 内容 | 影响/处置 |
|---|---|---|---|
| P18-15 / A-01 | **acceptable deviation** | P10 保存视图整行工具条保留（未收进「视图 ▾」）；首屏行数已达标 | 保留 P10 保存/重命名/设默认/删除与默认视图行为、key/schema 及既有测试；多占一行视图条，但首屏行数经 1440/1280 实测达标，不阻断。理由与影响见 `P18_SPEC` §10、`DECISION_LOG` P18-15 |
| A-02 | acceptable deviation | 汇总趋势面板位于结果之后（规格「结果→可展开趋势」取取舍；B 图位置略有不同） | 展开后需滚动查看图表；不抢首屏，不阻断 |
| A-03 | acceptable deviation | 周转沿用 P9 整体 4 KPI 卡（B 的分类卡以 verdict/chips 表达） | 分类计数/原因/chips 信息完整、无重复净额，不阻断 |
| A-04 | acceptable deviation | 对账单列表未加 B 的视图/列设置/导出工具图标，沿用 P5-2 既有列表壳 | 不改 P5-2 列表能力，不阻断 |
| R-01 | **待补验收（不宣称完成）** | **盘点差异 ≥7 行容量待补复验**：样本仅 1/2 行（默认 diff 1 行），1440 firstTop 591 / 1280 **613**、行高约 **97**、当前可见 1 行；即使样本 ≥7，当前 preamble/行高下也难达 1440≥7 / 1280≥4 | 按 P18-15/§0.11.7 记待补验收；仅验证默认只看差异、不截断、不横滚、准确率分母可见与 1280 列宽/固定列溢出修复；后续需压 preamble/列宽/行高并在 ≥7 行样本上复验，**不把该页写成容量达标** |
| R-02 | 设计取舍/残留风险 | 库龄为通过 1280 首屏，移除构成区 `chart.reasons` 明细行；KPI「查看原因」Tooltip、表格完整性列、底部对账原因/隐藏 `reasons` 列仍在，但 FIFO 层等个别细分原因不再首屏一行直出 | 若严格按 §0.11.1「材料性未知原因页内一行可见」，后续可在不增高前提下放 popover/紧凑链接或正式登记为设计取舍；不阻断当前 PASS |
| R-03 | low residual | `report-fields.ts` 的 `productModel` 标签为「型号」，页面显示「规格/规格未记录」；导出启用隐藏列会显示「型号」 | 低；建议后续统一为「规格」或在文档说明；不影响本批主流程 |
| R-04 | low residual | `apps/api/src/features/analysis/derived.ts` 复用 `derivedRows` 时 `productModel` 为空串（占位，非报表七页） | 不影响本批报表；后续分析页展示规格需服务端回填 |
| R-05 | low residual | 少量文案未集中：`report-kpis.tsx`、`pages.tsx`、`derived-pages.tsx` 仍有内联中文（如「本期含调整…」「查看对账与原因」），未全部集中到 `report-page-copy.ts`/`report-kpi-copy.ts` | 不影响功能，建议后续小清理 |
| R-06 | 证据边界 | 对账单详情 1280 截图为长页（1280×968），详情页不参与首屏行数验收；列表 1280×800 与 operator 截图已覆盖 | 不作为容量缺口 |

> **以上 residual / acceptable deviation / 待补验收均不构成达标或完成声明**；其中 A-01 为已裁决 acceptable deviation（P18-15），R-01 为待补验收，其余为 low residual/设计取舍。**合并后仍保留、不因 L3 通过或已合并而关闭或改记为达标**；A-01 已由裁决接受，R-01 待样本 ≥7 行后复验。

## 10. L3、合并与发布状态

### 10.1 L3 R1 @ `fb7ed649`（未通过；7 主 + 2 目录失败，无已证实 P18 产品缺陷）

- 完整单测 **1101/1101 pass**（exit 0，71m02s）；完整 E2E 主套件 **649 passed / 7 failed / 0 flaky（共 656，exit 1，86m53s）**、目录套件 **20 passed / 2 failed（共 22，exit 1，8m37s）**，总 exit 1（95m31s）；`retries=0`、`workers=1`、独立临时库，主/目录分别执行、分别判定。
- 失败 = FL-20 ×2（`b6i4-resize-performance.spec.ts:27` inbound/outbound longtask）、FL-09 ×2（`list-ux-a-resize.spec.ts:50` inbound 61ms / outbound 88ms）、B7d ×1（`list-ux-a-selection.spec.ts:146` 双击选中竞态）、`inbound-list-chips.spec.ts:51` ×1（5s 结果条断言等待过紧）、`reports-ledger.spec.ts:124` ×1（antd Select 选项点击竞态）、目录 `catalogDb` teardown ×2（`catalog-abandon.spec.ts:40`、`catalog-handoff.spec.ts:22`，用例体通过）。**无已证实 P18 产品缺陷。**
- 隔离（同 SHA、同机、同数据集口径；仅诊断）：`b6i4-resize-performance` inbound **0/5**、outbound **2/5** 通过；`list-ux-a-resize` inbound **1/5**、outbound **2/5** 通过；B7d **2/5** 通过；`inbound-list-chips` **3/3** 通过；`reports-ledger` P9-2 **2/3** 通过；`catalog-abandon` teardown 超时复现 **1/2**（1 通过 1 失败）、`catalog-handoff` **2/2** 通过（隔离合计 5 passed / 1 failed / 6 例）。失败附件已冻结在 `.local/evidence/p18-l3/`（`e2e-artifacts/report.json`、trace/error-context/截图、API 日志等）。
- 失败分类：测试/环境为主，无产品回归定论；R1 未通过、当时不可合并；同 SHA 未重跑完整 L3、未用 retries 碰绿；台账见 `.local/p18-l3-ledger.md`。

### 10.2 测试修复 `03f910fe`（仅测试，产品零改动）

- 用新 SHA 重做完整 L3；`03f910fe`（`test(p18): stabilize e2e selector/wait races and catalog teardown`，父 `fb7ed649`）**仅改 4 个 `tests/e2e/` 文件（+74/−27）**：`reports-ledger.spec.ts`（P9-2 选择器/上下文）、`inbound-list-chips.spec.ts`（结果条等待）、`list-ux-a-selection.spec.ts`（B7d 双击交互）、`catalog-helpers.ts`（`catalogDb` teardown 关闭连接/预算）；产品/API/docs 零改动；未删断言、未放宽阈值、未加 retries。R1 的 4 类修复项在 R2 全部通过。

### 10.3 L3 R2 @ `03f910fe`（通过）

| 项 | 命令 | 结果 | exit | 用时 | 证据（`.local/evidence/p18-l3b/`） |
|---|---|---|---:|---:|---|
| 完整单测 | `npm run test` | **tests 1101 / pass 1101 / fail 0 / skipped 0 / todo 0** | 0 | 60m50s | `unit-test.log`、`.start/.end/.exit/.sha` |
| 完整 E2E 主套件 | `npm run test:e2e` | **passed 656 / failed 0 / skipped 0 / flaky 0（共 656）** | 0 | 74m10s | `e2e-artifacts/report.json`、`suites/main.log` |
| 完整 E2E 目录套件 | 同上（主/目录分别记录） | **passed 22 / failed 0 / skipped 0 / flaky 0（共 22）** | 0 | 6m19s | `e2e-artifacts/suites/catalog.json`、`catalog.log` |
| 总入口 | `npm run test:e2e` | 通过（主 656/656 + 目录 22/22） | 0 | 80m30s | `e2e-full.log`、`suites/summary.json` |

- `retries=0`、`workers=1`、独立临时库；运行前后工作区 CLEAN；无其他测试并发；同 SHA 同条件仅一次常规 L3、未重跑。**无失败、无 flaky、无重试；未使用 FL-09/FL-20 例外（本轮无失败）**；R1 的 b6i4/list-ux-a 用例本轮也通过（`ok 50/51`、`ok 212/213`），且未改这些 spec/产品路径。台账见 `.local/p18-l3b-ledger.md`。

### 10.4 合并、推送与预览

- 用户明确批准后，已以 `--no-ff` 合并 `codex/p18-reports@03f910fe` 到 `master`：基线 `d0626ed2` → merge **`2a73e1b2`**（完整 SHA `2a73e1b24c38b141099aa498908a336710ea870f`），merge tree 与 `03f910fe` 相同；已 push `origin/master`（`d0626ed2`→`2a73e1b2`）。
- 预览：主预览由 lead 在 docs 收口后按 master 重建（代码树 `2a73e1b2` = `03f910fe`；API 4311 / Web 5174）；是否已完成及实际 PID/head 以 lead 最终确认为准，本记录不写不存在的 PID/head。
- **不变量**：40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7；迁移 118 文件/最新 059（P19 的 060 不在 P18）；无新路由/侧栏/权限/写入口/写链/UI 库/字体。

### 10.5 三个结论分离

- **L3 是否通过**：R2 `03f910fe` **通过**（完整单测 1101/1101、完整 E2E 主 656/656 + 目录 22/22，exit 0，无失败/flaky）。R1 `fb7ed649` **未通过**（历史记录保留）。
- **失败/flaky 是否可归因/关闭**：R1 失败分类为测试/环境（FL-20×2、FL-09×2、B7d、inbound-list-chips、reports-ledger、catalog teardown×2），无已证实 P18 产品缺陷；测试修复 `03f910fe`。R2 无失败；**FL-09/FL-20 保持 OPEN，不因 R2 通过关闭**；B7d/新候选/catalog 族不因一次通过关闭（按 `E2E_FLAKE_LEDGER` P18 条目登记/观察）。R1 的隔离数字与证据保留。
- **是否可合并**：用户已明确批准，已合并 master `2a73e1b2` 并 push；**L3 通过 ≠ FL 关闭 ≠ 合并授权**，合并授权来自用户明确批准，不来自 R2 全绿。生产/设备/现场验收未做；PDA/小程序未涉及；无迁移（118/059 不变）。

## 11. 证据索引（`.local`，不进 Git）

- 验证记录：`.local/p18-l2-ledger.md`（阶段 A/B 数字、命令、失败分类）；L3 台账 `.local/p18-l3-ledger.md`（R1 失败与隔离复现）、`.local/p18-l3b-ledger.md`（R2 通过原始数字）；评审与设计审计：`.local/p18-review.md`。
- 证据根：`.local/evidence/p18-l2/`：`preflight-final.log`、`build-final.log`、`api-tests-final.log`、`e2e-targeted-final.log`、`e2e-phaseB-fail/`（首跑失败冻结：`report.json`、trace、error-context、截图、API 日志）、`e2e-report-interactions-rerun.log`/`.json`、`capture-final.log`、`capture-final-run1.log`、`metrics.json`、`screens/`（最终 24 张 1440/1280 截图）、`screens-phase1/`（A 阶段）、`preview-final.log`。
- 设计审计与截图：`.local/p18-review.md` §4/§6、`.local/evidence/p18-l2/screens/*`、`.local/evidence/p18-visual/*`、`.local/evidence/p5-2-statements-*.png`；参考图 `.local/evidence/reports-review/2026-12-14/*/B-*.png`。
- 只读样本复核：`turnover-full.json`（126 行：16/61/49，不适用 6/不可验证 43）、`aging-full.json`（126 行：over90 32/unaged 31）；仅作口径核对，不是生产数据承诺。
- L3 证据：`.local/evidence/p18-l3/`（R1 完整单测/E2E 日志、失败冻结 `e2e-artifacts/` 与 `catalog-test-results/`、隔离 `isolate-*.log/json`）；`.local/evidence/p18-l3b/`（R2 `unit-test.log`、`e2e-full.log`、`e2e-artifacts/report.json`/`suites/summary.json`、`catalog.json`、`precheck.txt`）。

## 12. 变更记录

- 2026-12-14：P18 验收记录建立（实现/验证/评审完成；L2 PASS、评审 PASS、设计审计 aligned/principle gap 0；L3 未跑、未合并/未 push）；登记 residual/acceptable deviation 与正式覆盖样本纠正（2026-10 = 0/1/0/1、2026-09 = 0/0/0/0；旧原型推算 2026-10 1/1/1/1、2026-09 1/0/1/0 已作废）。**仅 docs 收口，不改产品/测试/契约/OpenAPI。**
- 2026-12-15：补记 L3 R1（`fb7ed649` 未通过：主 649/656、目录 20/22；无已证实 P18 产品缺陷）、测试修复 `03f910fe`（仅 4 个 `tests/e2e/`）、L3 R2（`03f910fe` 通过：单测 1101/1101、主 656/656、目录 22/22；无失败/flaky；未用 FL-09/FL-20 例外）、用户批准后合并 `master 2a73e1b2` 并 push `origin/master`（merge tree=`03f910fe`）；预览按 master 由 lead 重建（以 lead 最终确认为准）；FL-09/FL-20 保持 OPEN，residual/acceptable 不写成达标。**仅 docs 收口，不改产品/测试/契约/OpenAPI。**

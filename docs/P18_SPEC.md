# 报表分析组改版施工合同（P18_SPEC）

> 状态：**2026-12-14 requirements 定稿（用户审查修订版 B）；实现、L2 独立验证、L3 组级门禁与独立评审完成（L2 PASS、评审 PASS、设计审计 aligned/principle gap 0；L3 R2 通过、merge `2a73e1b2` 已 push）；生产/设备验收未做。** 本文件是 P18「报表分析组改版（REPORTS-v2）」的批次施工合同，只定义批次边界、API 增量、子批、验收矩阵与证据边界；**页面唯一口径在 [REPORTS_PAGE_SPEC.md](REPORTS_PAGE_SPEC.md) §0.11，对账单覆盖接口与列表呈现补充在 [P5_2_SPEC.md](P5_2_SPEC.md) §11.4，本文件不重复定义页面默认值/文案**，避免双源。决策见 [DECISION_LOG.md](DECISION_LOG.md) P18-1…P18-17；批次见 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P18；验收记录见 [P18_ACCEPTANCE.md](P18_ACCEPTANCE.md)。
>
> 验收状态（2026-12-15 最终）：实现、L2 验证与独立评审完成；preflight/build exit 0、定向 API 87/87、定向 E2E 15 spec/100 tests（首跑 99+1 测试侧 drift 修复后 3/3）、真实 1440/1280 capture 78/78；评审 **PASS**、设计审计 **aligned / principle gap 0**；**L3 R1 `fb7ed649` 未通过 → 测试修复 `03f910fe` → R2 `03f910fe` 通过（单测 1101/1101、主 656/656、目录 22/22；无失败/flaky；未使用 FL-09/FL-20 例外）；用户批准后已 `--no-ff` 合并 master `2a73e1b2` 并 push `origin/master`（merge tree=`03f910fe`）；主预览由 lead 在 docs 收口后按 master 重建（代码树 `2a73e1b2`=`03f910fe`，以 lead 最终确认为准）；FL-09/FL-20 保持 OPEN**；residual/acceptable deviation 与待补验收见 §10 与 `P18_ACCEPTANCE` §9，不写成达标。
>
> 基线：**`master d0626ed2`**（P17 已合并）；工作区 `.local/p18-work`、分支 `codex/p18-reports`；迁移 **118 文件/最新 059**，本批**不建 060**；页面计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**。
>
> 审查依据与证据：`.local/evidence/reports-review/2026-12-14/REPORT.md`（「第二版修订」「0.1 审查意见核对」「§6 规格、契约与实现影响」「§7 开发者修复 Checklist」）、同目录对照图与指标 JSON、`prototype/` 与 `A.css`（均不进 Git）。**B 原型是静态参考稿，不是像素验收；报告中的数字来自 2026-12-14 本机只读样本，不是生产数据。** 状态口径：代码完成、构建通过、浏览器验证、生产验收分开记录；「定稿」只表示施工口径。**实现/L2/评审/L3/合并证据见 `P18_ACCEPTANCE.md`、`.local/p18-l2-ledger.md`、`.local/p18-l3-ledger.md`、`.local/p18-l3b-ledger.md`、`.local/p18-review.md` 与下方 §10。**
>
> T1 边界：本批规格任务**只改 docs/**（`REPORTS_PAGE_SPEC.md`、`P5_2_SPEC.md`、`DECISION_LOG.md`、`IMPLEMENTATION_PLAN.md`、`P18_SPEC.md`（新）、`PAGE_INVENTORY.md`、`P9_ACCEPTANCE.md` 注），未写产品代码/测试/迁移，未应用数据库，未合并/未 push。

## 1. 范围、路由、不变量与不做项

### 1.1 一句话

在不改变路由、侧栏、权限、迁移、库存与对账写链、报表只读口径的前提下，把报表分析组 7 入口按 2026-12-14 用户审查修订版 B 改版：按任务分型的统一壳与首屏标准、明细默认本月与快捷期间、汇总上一完整月/指标/有变动筛选与服务端排序/趋势折叠并与本期对齐 12 个月、周转三类分类与默认排序、库龄两段构成与三快捷入口、盘点差异默认只看差异并修复 1280 列宽、对账单只读覆盖统计与 9 列列表/详情动作层级；所有筛选/排序/统计由服务端全量执行，商品规格由服务端补。

### 1.2 7 个路由（不新增、不删除、不改可见性）

| # | 路由 | 入口 | 类型 | 分型 |
|---:|---|---|---|---|
| 1 | `/reports/details` | 侧栏·报表分析 | 报表 | 溯源（筛选→紧凑合计→表格） |
| 2 | `/reports/stock-summary` | 侧栏·报表分析 | 报表 | 分析（筛选→关键指标→结果→可展开趋势） |
| 3 | `/reports/stock-ledger` | 侧栏·报表分析 | 报表 | 溯源（筛选→紧凑合计→表格） |
| 4 | `/reports/aging` | 侧栏·报表分析 | 报表 | 诊断（筛选→异常/构成→表格） |
| 5 | `/reports/turnover` | 侧栏·报表分析 | 报表 | 分析（筛选→关键指标→结果→可展开趋势） |
| 6 | `/reports/count-variance` | 侧栏·报表分析 | 报表 | 诊断（筛选→异常/构成→表格） |
| 7 | `/statements` | 侧栏·报表分析（第 7 项，独立对账文档） | 列表 | 对账（业务月→覆盖/生成情况→文档列表） |
| 7-详情 | `/statements/:id` | 隐藏详情 | 详情 | 对账详情（重印唯一 primary） |

- 侧栏报表分析组顺序不变：出入库明细、收发存汇总、库存流水、库存库龄、周转率、盘点差异、货主对账单；对账单始终第 7 项，`/statements/:id` 保持隐藏。
- `/reports/monthly` 继续只做隐藏重定向到 `/reports/stock-summary`（保留 search/hash，不渲染第二张页、不写库、不请求报表接口）；`/stock/journal` 已退役，不恢复。
- 面包屑统一 `工作台 / 报表分析 / 当前报表`（对账单沿用现有归属）；页面内零报表 tabs、无报表中心/收藏页/批次页。

### 1.3 必须守住的不变量

1. **计数与迁移**：40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7；迁移 118 文件、最新 059；本批不建 060、不改迁移文件；`apps/web/config/routes.ts`、侧栏与权限点零 diff。若实现确需迁移或新增路由，立即停下报告。
2. **权限**：仍只有 admin / operator 两角色；不新增权限点、角色、组织或审批；`/reports/*` 不区分角色、admin/operator 同权只读；`/statements` 生成/更正仍仅 admin，重印/查看 admin/operator 允许；operator 页面不显示生成/更正入口。所有读接口登录态 `requireChannel('web')`。
3. **写链与只读**：报表不参与库存计算；不新增写接口；不改库存键/桶键/`stock_aggregate`/`stock_buckets`/`stock_journal`/`StockBalance`/库存写链/确认口径/对账写链/审计口径；`/statements` 生成/更正/打印/版本/快照语义不变；读接口零写入。
4. **业务身份与文案**：货主 = 来货方，客户 = 收货方；界面零「供应商」；不展示货主编码、UUID、内部 ID、`batchId`、snapshot hash、库值；`ownerCode` 只作接口/链接参数，界面显示名称；链接只带 path+query，不带 `viewToken`、行 token、UUID 或内部 ID。
5. **数量/时间口径**：包/吨独立累计，整数克聚合、展示折吨，吨沿用现有四位/两位显示规则，包为整数；日期 `YYYY-MM-DD HH:mm`（完整年份）；原有 `basis=posted|restated`、`asOf`/水位/日期更正、期初/期末未知 `null + 原因`、不补 0、不画假图不变；周转完整日规则不变。
6. **同快照与导出**：`summary`/`chart`/`items`/`totals` 同一快照、`asOf` 与 watermark；导出复用 `viewToken`、三范围（全部筛选/当前页/选中）、列名与屏幕一致；不改 `viewToken`、导出 kind、列偏好 key、保存视图结构、`WEB_LIST_VIEW_SCHEMA_VERSION`、默认视图 key。
7. **默认值与视图**：优先级沿用 P10-3「URL 显式业务筛选 > 默认视图 > 内置全部」；默认应用不写 URL；`/statements` 不新增保存视图/默认视图入口（P10-2）。
8. **不新增依赖**：不引入新 UI 库、字体、图表库、服务端出图依赖；图表复用现有 ECharts 封装与 `chartPalette`；颜色/间距只用 theme token；不硬编码货主/仓库/商品/演示名称。
9. **旧能力不丢**：旧 URL/参数、`/reports/monthly` 重定向、旧 `/statements` 路径/详情、`kind` 与导出、列设置/拖宽/显隐/持久化、保存视图、相关分析与下钻、键盘可达、错误恢复、旧测试与旧断言不删除；旧断言因规格变化失效时先留证据再同步。

### 1.4 明确不做项

- 不做新报表、报表中心、收藏页、批次追溯页、页内报表 tabs、新保存视图体系；不做图表导出图片、定时推送、透视表（沿用 `REPORTS_PAGE_SPEC` §14）。
- 不做历史单据迁移、旧 ERP 未完成单据承接；不做新迁移/新表/060；不做库存/单据/对账写链与确认口径调整。
- 不做多货主之外的新租户/组织权限/复杂 RBAC/审批/角色切换；不做 B9 打印配置/积木模板；不做 PDA/小程序端侧；不做非报表分析组页面改版。
- 不把 B 原型、A.css 实验、审查报告截图当像素验收或生产验收；不向样本库/生产库造数或写入；不复制原型源码/模拟角色/内存读数/演示名称。
- 不预写 `P18_ACCEPTANCE.md` 完成结论；不把 L2 通过、截图或代码完成写成生产验收；不自动 merge/push。

### 1.5 旧能力与旧断言保留策略

| 旧能力/旧断言 | P18 处理 |
|---|---|
| 旧 URL 参数（`fromDay/toDay`、`groupBy`、`basis`、`scope`、`band`、`category` 新、分页/排序等） | 保留并兼容；新增参数有默认值；旧链接进入行为不丢 |
| 旧导出三范围与 `viewToken` 快照 | 不变；汇总仅移除结果条重复导出按钮，保留页头导出一个入口 |
| 保存视图/列设置/列偏好/默认视图（P10） | 不变；key/schema/优先级不改；`/statements` 不新增入口 |
| 旧测试与旧断言 | 因规格变化必须调整的（默认期间、表列、排序、空态文案、首屏行数、列宽等）先证明旧写法失效并留证据，再同步；不得删断言/放宽阈值/加 retries/fixme；新增能力补新断言 |
| `impact-map` | 新增/改名 spec 或目录前同步 `tests/e2e/impact-map.json`（无映射 fail closed）；`packages/contracts/` 若展开 `all`，子批按合同列出的定向 spec 集执行并记录 |

## 2. 口径来源与优先级（避免双源）

1. **页面默认值、分型、首屏标准、筛选/排序/趋势/快捷入口与对账单列表/详情**：唯一来源 `REPORTS_PAGE_SPEC` §0.11。
2. **对账单覆盖统计接口与列表呈现**：`P5_2_SPEC` §11.4（只读；不改生成/更正/权限/写链）。
3. **本文件**：批次边界、不变量、API 增量契约、子批、验收矩阵、证据边界；不重复页面字段级定义。
4. **台账**：`DECISION_LOG` P18-1…P18-14（取代关系见 P18-14）。

**审查报告与正式口径的已知差异（以本批定稿为准，报告旧提案不作验收依据）**：

| 报告位置（2026-12-14） | 报告中的旧/提案表述 | P18 正式口径 |
|---|---|---|
| §0.3/§6.1 明细、§7.1 C3、§8.4 假设 | 明细默认「上月」或近 30 天 | **默认本月**（今天/昨天/本月/上月/近 30 天快捷；空态一键上月；不自动切期间）——`REPORTS_PAGE_SPEC` §0.11.2、P18-3 |
| §7.1 C10 | 仍引用旧「可判断行数」口径与旧数字 | 作废；按三类 **可计算 61 / 无出库 16 / 次数为空 49**（不适用 6、不可验证 43）——§0.11.6、P18-5 |
| §6.1 盘点差异、§7.1 S6 | 默认 `scope=diff` 还是全部行待产品确认 | **默认保持 `scope=diff`**（P9R-5 继续生效）——§0.11.7、P18-7 |
| §6.2 B、§7.1 C9 | 库龄新增 `verifiedAgedGrams`/`verifiedBucketGrams` 等 API 字段 | **第一阶段不新增必需 API**，用现有 `closingGrams`/`unagedGrams` 计算两段构成；可选增量非必需——§0.11.5、P18-6 |
| §0.1/§4 F2 首版旧稿 | 趋势月份与标题错位（旧样本） | 趋势默认折叠，展开显示与本期对齐的连续 12 个自然月（默认上一完整月/本期 2026-11 → **2025-12..2026-11** 为完整月；非月末 `toDay` 时末月截至 `toDay`、不推未来），标题/数据不得错位——§0.11.3、P18-4、P18-15 |
| §6.1 汇总 | 「仅看有变动」提案 | 确认 **全部 / 本期有变动 / 无变动** 三筛选 + 服务端计数 + 默认有变动优先服务端排序；默认仍展示全部行——§0.11.3、P18-4 |
| §7.1 C12 | 对账单表宽 1680→内容宽，列可合并 | 确认 **9 列**（月单号/货主/业务月/版本状态/入库合计/出库合计/生成时间人/明细行/操作）、0 行标识、覆盖条与四态——§0.11.8、P18-8 |

## 3. 子批与施工顺序

> 子批只做 `check:preflight` + `build` + 定向 API/单测 + 受影响 E2E（L1 或合同定向 spec 集）+ 独立验证/评审；禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`。每子批评审通过后再进入下一子批；成员不自行提交。

1. **P18-A 公共契约与 API 增量**：`productModel` 补入汇总/周转/库龄/盘点差异行；汇总 `trendMonths`（`chart.range`）/`activity`/`summary.movementCounts`/`sortBy=activity` 与数值列服务端排序/趋势对齐；周转 `category`/`sortBy=risk` 等服务端排序/`summary.categories` 与子计数/原因；库龄 `quick` 与 `summary.quickCounts`（沿用 `band` 与全量服务端）；`GET /api/v1/statements/coverage` 只读覆盖统计（`statementCoverageSchema`）；契约/OpenAPI/ENDPOINTS 同步；定向 API 单测（同快照、分页无关、边界、权限、只读指纹）。
2. **P18-B 六张报表 Web 改版**：按 §0.11 的分型壳、默认值、紧凑合计条、关键指标、异常/构成、可展开趋势、快捷入口、列宽/截断修复、空/错/加载/未知态；明细、流水、汇总、周转、库龄、盘点差异逐页；同步旧报表 spec 并补新断言与 `impact-map`。
3. **P18-C 对账单 Web 改版**：覆盖条四指标与名单、四态、9 列与 0 行标识、生成弹窗有/无数据货主预览、详情动作层级（重印唯一 primary/更正版更多+二次确认/单版版本链折叠/参考库存从属）；不改写链/权限/快照/打印；同步 `p5-2-owner-statements` 等。
4. **P18-D 独立验证、设计审计与收口**：L1/L2、1440/1280 截图量测（`.local/evidence/`）、operator 视角只读核对、设计理念审计（非实现者；aligned/acceptable deviation/principle gap）、`P18_ACCEPTANCE.md`（后补）、组级 L3 与候选冻结按既有治理规则执行。

## 4. API 增量契约（只读）

### 4.1 通用约束

- 所有报表与对账单接口保持登录态 `requireChannel('web')`，admin/operator 同权只读；新增覆盖接口不写库、不拿生成锁、不触发幂等；不新增任何写接口；不新增表/迁移（118/最新 059，不建 060）。
- 所有**筛选、排序、统计、分类/快捷计数**在服务端基于**全量筛选结果**计算，分页与 `pageSize` 不改变计数/排序/聚合；新旧参数都写 URL 可恢复。
- `summary`/`chart`/`items`/`totals` 同一快照、同一 `asOf`/watermark；导出复用 `viewToken`；未知保持 `null + reason`，不补 0。
- 新增字段/参数为**增量**，不得改名或删除既有字段（`fromDay`/`toDay`/`items`/`totals`/`facets`/`report`/`view`/`viewToken`/`rowTokens`/`meta`/`summary`/`chart`/`related` 等保持）；旧调用方不传新参数时行为合理默认。
- 契约/OpenAPI/ENDPOINTS 同步；`packages/contracts` 改动按既有流程生成与回归；不得只改页面不改契约。

### 4.2 收发存汇总 `GET /api/v1/web/reports/stock-summary`

**请求增量**：
- `trendMonths`：可选整数 1..24，只扩展**图表趋势窗口**；**Web 页面默认请求 `trendMonths=12`**（省略时保持旧行为：图表覆盖表格期间，不改变旧调用方）；趋势末月 = 表格期间 `toDay` 所在月份，窗口终点 `chart.range.toDay = 表格 toDay`——**`toDay` 非月末时末月截至 `toDay`，不推到月末、不推未来、不画假数据**（默认上一完整月时 `toDay` 为月末，末月完整，如 2026-11 → 2025-12..2026-11）；`chart.range.fromDay` = 末月往前 `trendMonths-1` 个自然月的 1 日，共 `trendMonths` 个自然月点（末月可部分）；服务端用 `chart.range {fromDay,toDay}` 标注趋势区间；`items`/`summary`/`totals` 仍按 `fromDay/toDay`。
- `activity=all|moved|unmoved`（默认 `all`）：按行区间内入库/出库/调整/其他库存变动任一绝对量是否 > 0 筛选 `items`；`summary.movementCounts` 独立于该参数与分页；`items` 的 `total` 按筛选后行数。
- `sortBy`：保留既有值并新增 `activity`、`closingGrams`、`inboundGrams`、`outboundGrams`、`adjustmentGrams`；**页面内置默认 `sortBy=activity`**（`direction=desc` 时有变动行在前、变动量大的在前，其后稳定排序；服务端全量排序，不要求前端排当前页），URL/默认视图的显式排序参数优先；服务端省略 `sortBy` 保留既有 `period` 兼容，显式旧排序键仍按旧键排序；数值列未知 `null` 恒排已知值之后。
- 保留 `groupBy=product|warehouse|owner`、`fromDay/toDay`、货主/仓库/商品/basis/asOf/分页等既有参数。

**响应增量**：
- `chart.range: { fromDay, toDay }`（传入 `trendMonths` 时；趋势窗口与表格期间分离，同一响应内标注；`toDay` 恒等于表格 `toDay`，非月末不推到月末）与 `chart.points[]`：`trendMonths` 个自然月点（以本期月份为末月，末月截至 `toDay`、可部分；默认上一完整月时为 12 个完整月），月份标签与数据一致；`chart.totals` 为趋势期间合计并单独标注，不与本期 KPI 混用。
- `summary.kpis[]`：保持**本期**口径；页面关键指标按 `REPORTS_PAGE_SPEC` §0.11.3 展示期初/入库/出库/调整/期末，不并列「净出库/净入库」两个互为符号的净额；服务端可保留既有 `summary.kpis` 字段兼容，若调整 KPI 项须同步契约/OpenAPI 并保留兼容；表格按 7 项列（含其他库存变动/差额），不含净额列。
- 期初/入库/出库/调整/其他库存变动/期末/差额均取同快照的 `totals`/`report.reconciliation`（或 `summary.kpis` 中同名项），前端不得自行补算或补 0；未知保持 `null + 原因`。
- `summary.movementCounts: { total, moved, unmoved }`：同一基础过滤（本期 + 维度/货主/basis 等，未应用 `activity`）的全量计数，供「全部/本期有变动/无变动」筛选显示；不随分页、不随 `activity` 变化。`summary.kpis`/`totals`/对账保持同一基础过滤的本期口径（不因 `activity` 过滤缩水）；`activity` 只影响 `items`。
- 行 `productModel: string`（规格；缺失为空串，界面显示安全中文占位）；`items`/`totals` 按表格本期；`report`/对账/差额口径不变。
- 单月本期时期间列可由前端隐藏；跨月/多期间范围保留期间列（行以期间区分）；期间与趋势不混用。

**不改**：`groupBy` 分组口径、对账平衡口径、`viewToken`/导出三范围与导出内容（导出按表格本期）、旧 `/reports/monthly` 重定向与旧参数。

### 4.3 周转率 `GET /api/v1/web/reports/turnover`

**请求增量**：
- `category=all|noOutbound|calculable|empty`（默认 `all`）：
  - `calculable` 可计算 = `turns != null` 且 `turnoverDays != null`；
  - `noOutbound` 无出库 = `netOutboundGrams = 0` 且 `averageInventory > 0`（`turns` 有值、`turnoverDays` 为空，天数无法估计）；
  - `empty` 次数为空 = 其余 `turns` 为空的行情；再按 `checkState` 分「不适用（可验证）」与「不可验证（原因）」。
- 默认排序：**页面内置默认 `sortBy=risk&direction=desc`**——无出库（按平均库存降序）→ 可计算（按周转天数降序）→ 次数为空（`direction=asc` 反向），URL/默认视图显式排序参数优先；服务端全量排序；另支持 `sortBy=turnoverDays|averageInventory|netOutboundGrams`（未知值恒排已知值之后）与旧排序键 `warehouseCode`/`productCode` 兼容（服务端省略 `sortBy` 保留既有 `warehouseCode` 默认）。
- 保留 `fromDay/toDay`、货主/仓库/商品/分页等既有参数；默认近 6 个月由页面默认（服务端不硬编码默认日期，缺省仍按既有合同校验）。

**响应增量**：
- 行分类可由现有行字段按上述定义判定，界面可显示分类/原因；现有 `reasons`/`checkState`/`formula`/`turns`/`turnoverDays`/`averageInventory` 保持，`turns`/`turnoverDays` 未知仍 null+原因（若实现新增 `row.category` 等字段须为增量并同步契约）。
- `summary.categories: { noOutbound, calculable, empty, emptyNotApplicable, emptyUnverifiable }`：同一基础过滤（未应用 `category`）的全量计数，不受 `category` 与分页影响；`noOutbound + calculable + empty = 总行数`，`empty = emptyNotApplicable + emptyUnverifiable`；供筛选与 KPI 展示。
- 既有 `totals`/`chart`（≥2 完整月趋势，不足紧凑态）与完整日口径不变；整体次数/天数未知仍 `null + 原因`。

**不改**：净出库/平均库存/周转次数/天数公式与完整日规则、`totals` 重算方式、图表空态、下钻/相关分析条件。

### 4.4 库存库龄 `GET /api/v1/web/reports/aging`

**请求**：沿用现有 `fromDay/toDay/cutoffDay`、`band=all|over90|unagedGrams` 等；新增 **`quick=all|over90|unaged`**（默认 `all`；写 URL）。服务端顺序固定：**先应用 `band`/维度/owner 等基础过滤，再应用 `quick`，最后返回行**；`summary.quickCounts` 是同一基础过滤、**未应用 `quick`**、跨分页的全量计数（**受 `band` 影响、不受 `quick` 影响**）。

**Web 约束**：不要同时用 `band` 与 `quick` 表达同一筛选；三快捷（`quick`）与更多筛选中的 `band` **互斥/不叠加**——设置其一时清空另一项（或在另一项非 `all` 时禁用并提示），避免两者叠加成交集。如实现已避免叠加，需在实现/验证记录中注明。

**响应增量**：
- 行 `productModel: string`（规格）。
- `summary.quickCounts: { all, over90, unaged }`——同一基础过滤（含 `band`/维度/owner，未应用 `quick`）的全量行中：全部行数、行内已知分档（91–180、181–365、>365 任一）> 0 的行数、`unagedGrams > 0` 的行数；跨分页、受 `band` 影响、不受 `quick` 影响。核对样本：全部 126 / 存在超 90 天 32 / 存在不可归龄 31。
- 两段构成由现有 `chart.closingGrams` 与 `chart.unagedGrams` 计算：已归龄 = `closingGrams − unagedGrams`、不可归龄 = `unagedGrams`；**不新增必需 API**。`chart.over90Percent` 仍为 `null + 原因`（现有样本）。
- 可选增量（非必需；如实现添加须同步契约/OpenAPI）：`chart.verifiedAgedGrams`、`verifiedRowCount`、`bucketTotalsComplete` 等——仅在五档分项完整时恢复五档+不可归龄；不得把已归龄总量冒充五档分布，不得补 0 填缺档。

**不改**：FIFO/五档定义、不可归龄独立、截止日与历史日只读规则、五档+不可归龄=截止库存、行下钻历史日限制。

### 4.5 盘点差异 `GET /api/v1/web/reports/count-variance`

**请求**：不变（`fromDay/toDay`、货主/仓库/商品、`scope=diff|all` 默认 `diff`、`direction`、分页、排序）；保持服务端全量聚合。

**响应增量**：行 `productModel: string`；其余 `summary.accuracy`/`totals`/`facets`/`items`/`viewToken` 与 P9 一致；不返回 `report` 收发存对账（统一信封唯一例外，P9R-11 继续）。

**不改**：差异行定义（包或吨任一不同）、方向优先级、准确率分子分母（筛选范围内全部盘点行，含未盘）、默认 `scope=diff`、行跳盘点详情、零写操作。

### 4.6 对账单覆盖 `GET /api/v1/statements/coverage?period=YYYY-MM`

详见 `P5_2_SPEC` §11.4（本文件只列契约要点）：
- 只读、登录态、admin/operator 同权；路由注册须保证 `coverage` 不被 `/statements/:id` 吞掉；非法 `period` 沿用 422 中文错误；不写库、不拿生成锁、不触发幂等；**不受 `STATEMENT_BATCH_LIMIT`（100）约束，不因超过上限 422 或截断**。
- 复用 `ownersWithData` 的只读业务规则：趟级最新 `after_date` 优先否则 `business_date`、已确认有效状态、排除作废/删除、启用货主；**不得从没有月单推断没有收发**。
- 响应字段（`statementCoverageSchema`）：`period`、`totalOwners`（启用且未删除货主数）、`ownersWithData {count,owners:[{code,name}]}`、`generated {count,owners}`（本月已有任意版本月单的货主，含停用货主历史月单）、`pending {count,owners}`（有收发但本月没有任何月单的货主）、`zeroLine {count,owners}`（最新版本 `lineCount=0` 的货主，不等于有收发）。`owners` 元素为 `{code,name}`；界面只显示 `name`，不展示货主编码。四项指标均按**货主数**统计（单位一致，空态/名单按 `count` 与 `owners` 展示）。
- 生成弹窗有/无数据货主预览由该覆盖读模型（`ownersWithData`/`pending`/`generated`/`zeroLine`）与既有启用货主目录组合得出，不新增写接口、不改生成批量语义（生成仍用 `batchOwnersWithData` 的 100 上限与既有 skipped/错误行为）。

### 4.7 商品规格 `productModel`

- 明细行已有 `productModel`；汇总、周转、库龄、盘点差异行**由服务端补** `productModel`（规格字符串；缺失为空串或安全占位，界面显示如「未记录」，不显示内部编码）。
- 同页同名商品必须能靠规格区分；导出列包含规格并与屏幕一致；不改变商品主数据/快照口径。

### 4.8 边界与错误

- 新参数非法值按现有 zod 校验 422（中文提示），不得静默降级；旧参数组合不回归。
- 权限拒绝 403、版本/快照过期 409、未知资源 404 等沿用现有语义；读接口失败保留筛选并给重试。
- 契约变更不得破坏旧调用方；`meta.filters` 仍返回可回填 URL 的生效筛选（不含 token/UUID）。
- **不新增**：写接口、表/迁移、权限点、路由/侧栏、后台任务、导出格式变更。

## 5. 验收矩阵（实现/独立验证/评审按此展开）

| 编号 | 场景/口径 | 通过标准（证据） | 主要落点 |
|---|---|---|---|
| P18-A1 | 计数、迁移与不变量 | 实测 40 path/15 hideInMenu/侧栏 23（2/2/6/7/3/3）/报表 7；迁移 118/最新 059、无 060；`routes.ts`/侧栏/权限/迁移零 diff；无新依赖/UI 库/字体；读接口零写入（库存/流水/审计指纹前后不变） | `P18_SPEC` §1.3；`PAGE_INVENTORY` P18 注；API/E2E |
| P18-A2 | 明细默认与快捷 | 默认本月；今天/昨天/本月/上月/近 30 天可用；当月空样本不自动切上月；空态一键查看上月（显式改条件/写 URL）；URL 条件/默认视图优先（P10-3）；默认应用不写 URL | `REPORTS_PAGE_SPEC` §0.11.2；E2E + 截图 |
| P18-A3 | 流水紧凑合计与可达 | 筛选→紧凑合计条（约 70px）→表格；首屏行数达标；抽屉只读显示前后值/来源/依据；键盘打开/关闭回焦点；筛选/分页/层/导出不回归 | §0.11.4；E2E + 1440/1280 |
| P18-A4 | 汇总默认与指标 | 默认上一完整月；关键指标按期初/入库/出库/调整/期末；表列期初/入库/出库/调整/其他库存变动/期末/差额齐全；不并列净出库/净入库；其他库存变动存在时可见且不并入调整；单月本期不显示期间列（跨月保留）；导出仅页头一处 | §0.11.3；E2E + 截图 |
| P18-A5 | 汇总筛选、计数与服务端排序 | `activity=all\|moved\|unmoved` 三筛选；`summary.movementCounts {total,moved,unmoved}` 服务端全量、不随分页与 `activity` 变化；页面默认 `sortBy=activity` 服务端全量排序（有变动优先，翻页后仍成立，非仅当前页）；分组切换只重置分页 | §0.11.3/§4.2；API 单测 + E2E |
| P18-A6 | 汇总趋势 | 默认折叠；展开 12 个自然月与本期对齐（默认上一完整月/本期 2026-11 → 2025-12..2026-11 为完整月；切期同步）；`chart.range.toDay = 表格 toDay`；标题/坐标/数据月份一致、无错位；趋势合计单独标注；与本期表同快照/asOf/watermark | §0.11.3/§4.2；API 单测 + 截图 |
| P18-A7 | 周转分类与排序 | `category=all\|noOutbound\|calculable\|empty` 三类互斥且 `noOutbound+calculable+empty`=总行数（样本 61/16/49，`empty=emptyNotApplicable 6 + emptyUnverifiable 43`）；默认 `sortBy=risk&direction=desc`：无出库（平均库存降序）→ 可计算（天数降序）→ 次数为空；`summary.categories` 服务端全量；原因可见；完整日规则不变 | §0.11.6/§4.3；API 单测 + E2E |
| P18-A8 | 库龄两段构成与快捷入口 | 已归龄=`closingGrams−unagedGrams`、不可归龄=`unagedGrams`，不画五档空分布；五档完整时恢复五档+不可归龄；整体超 90 天 `null+原因`；`quick=all\|over90\|unaged` 与 `summary.quickCounts {all,over90,unaged}`（样本 32/31）服务端全量；**顺序：先 `band`/维度/owner 基础过滤 → 再 `quick`；`quickCounts` 未应用 `quick`、跨分页、受 `band` 影响、不受 `quick` 影响**；Web 三快捷与更多筛选 `band` 互斥/不叠加（如实现已避免需注明）；短表头；商品规格；**不新增必需 API** | §0.11.5/§4.4；API 单测 + E2E + 截图 |
| P18-A9 | 盘点差异修复与样本条件 | 默认 `scope=diff`；准确率条与分母可见；1280 列宽/固定列无溢出、无 `…` 截断（日期/单号完整）；商品规格；**≥7 行样本后复验 ≥7/≥4 行**，当前 1/2 行样本记为**待补验收**（不宣称达标/完成） | §0.11.7；E2E + 1280 截图 |
| P18-A10 | 首屏与 1280/1440 | 明细/流水 ≥9/≥6 行；汇总/库龄/周转 ≥7/≥4 行；差异按 A9 条件；结论/异常首屏可见；1440/1280 页面无横滚、关键结论列默认可读；截图量测存 `.local/evidence/` | §0.11.1/§0.11.10；真实构建截图 + 量测 |
| P18-A11 | 对账单覆盖统计与业务规则 | 覆盖接口只读、admin/operator 同权、无批量上限、不写库；响应 `totalOwners` 与 `ownersWithData/generated/pending/zeroLine` 四组 `{count,owners:{code,name}}`；复用 `ownersWithData` 日期更正/有效状态/启用货主规则；不从无月单推断无收发；名单可开、界面不显示货主编码 | `P5_2_SPEC` §11.4；API 单测 + 权限/E2E |
| P18-A12 | 对账单列表/详情与四态 | 四态（本月暂无已确认收发/有收发未生成/已生成/已生成 0 行）可并存且分别表达；空态不引导生成空月单；9 列 1440/1280 可读、合计两行「包/吨」、0 行标识；生成弹窗有/无数据预览；详情重印唯一 primary、更正版更多+二次确认、单版版本链折叠、参考库存次要；operator 只读无生成/更正；版本/快照/打印/写链不变 | §0.11.8/§0.11.10；E2E + 1440/1280 + operator 核对 |
| P18-A13 | 商品规格由服务端补 | 汇总/周转/库龄/盘点差异行含 `productModel`；界面与导出显示名称+规格、同名可辨；缺失安全中文占位；明细已有不重复造 | §4.7；API 单测 + 页面断言 |
| P18-A14 | API 增量与 OpenAPI | 增量字段/参数/排序/计数/覆盖字段与契约一致并同步 OpenAPI/ENDPOINTS；同快照 `asOf`/watermark；`viewToken` 导出与旧参数兼容；非法参数 422；无新写接口/迁移/权限点；读操作零写入 | §4；API 单测 + 契约/OpenAPI 检查 |
| P18-A15 | 测试纪律、旧断言与设计审计 | 旧断言变更先留证据；不删断言/不放宽/不加 retries/fixme；`impact-map` 同步、无映射 fail closed；1440/1280 截图 `.local/evidence/`；非实现者设计理念审计（aligned/acceptable deviation/principle gap），principle gap 阻断 L3；未预写完成结论 | §1.5/§6/§7；测试/审计记录 |
| P18-A16 | 趋势非月末语义回归 | 非月末 `toDay`（如 2026-12-14）：`chart.range.toDay = 表格 toDay`、`chart.range.toDay` 不晚于上海今天、`chart.points.length = trendMonths`、末月点月份 = `toDay` 所在月且末月截至 `toDay`（末月可部分，不推到月末/不补未来点）；表格/汇总仍按本期；API 非月末单测（`p18-report-summary.test.ts` 已补）+ 页面/截图回归 | §4.2/§5 A6；API 单测 + 页面回归 |

## 6. 测试同步、旧断言与验证分层

- **受影响 spec 至少包括**（以 `impact-map` 展开为准）：`reports.spec.ts`、`reports-details.spec.ts`、`reports-summary.spec.ts`、`reports-ledger.spec.ts`、`reports-aging.spec.ts`、`reports-turnover.spec.ts`、`reports-variance.spec.ts`、`reports-charts.spec.ts`、`reports-basis.spec.ts`、`reports-closeout.spec.ts`、`report-derived.spec.ts`、`report-interactions.spec.ts`、`reports-interactions-acceptance.spec.ts`、`p5-2-owner-statements.spec.ts`，以及壳/默认视图相关（如 `list-default-view.spec.ts`、`sidebar-ia` 等）按 `impact-map` 选择；新增断言覆盖本文件 §5。
- **测试修改纪律**：先证明旧写法/旧断言因规格变化而失效（提交前复现数据），再说明改动前后与是否降低覆盖；测试改动与产品改动同等评审/登记；禁止删断言、加固定 sleep、加 retries、fixme 或放宽阈值来掩盖；单元格/日期/单号完整性、计数、排序、服务端全量必须由可重复断言验证，不能用一次性截图替代。
- **分层**：L0 `check:preflight` + `build` + 定向 API/单测 + L1 受影响 E2E（`--base=origin/master`）；子批禁止完整 `npm run test`/完整 `npm run test:e2e`；组末 L3 在含累计代码与 closeout docs 的候选 SHA 上按既有治理规则执行（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；L3 后不追加提交（含 docs）；失败冻结/分类/隔离、新 SHA 再完整 L3；数字/证据只落 `.local/`。**本批不预写 L3 结论。**
- **设计理念审计**：组级 L3 前由非实现者审计报表分析组 7 入口（分型/信息层级/密度/操作主次/组件语言/1440/1280/空错加载未知态），按 aligned / acceptable deviation / principle gap 判定；principle gap 必须修复，acceptable deviation 记录理由与影响；报告 `.local/p18-visual-audit.md`、证据 `.local/evidence/p18-visual/`（不进 Git）；禁止为对齐参考图引入新 UI 库/字体或像素返工。

## 7. 证据边界

1. **设计参考 vs 验收**：审查报告、B 原型、A.css、对照图是 2026-12-14 的设计评审证据，**不是像素稿、不是生产验收**；正式验收以真实构建后的页面、1440×960/1280×800 截图/量测与测试为准。
2. **截图**：实现截图与量测只存 `.local/evidence/`（不进 Git）；1440/1280 必须覆盖关键态（默认空态/有数据、筛选、折叠/展开趋势、错误、不可验证、0 行、覆盖状态、详情）；`P18_ACCEPTANCE` 只登记结论与指针。
3. **数据**：本地合成样本；样本数字仅作口径核对（周转 61/16/49、库龄 32/31、盘点差异 1/2 行）；不向样本库/生产库造数；盘点差异容量验收须 ≥7 行样本后复验并注明「验收后补」，当前 1/2 行样本记为**待补验收**，不得以当前样本宣称达标。
4. **角色/写动作**：覆盖 admin 与 operator 视角（operator 无生成/更正）；生成/更正/打印写动作的验证沿既有测试/隔离夹具，不在验收时对样本库做生产写入；打印/生成结果不由本规格宣称已实测。
5. **状态分离**：代码完成、构建通过、浏览器/模拟器验证、设计审计、组级 L3、生产/设备验收分开记录；无移动端/设备端验收（报表只在 Web 侧栏）。
6. **记录边界**：`P18_ACCEPTANCE.md` 已记录实现/L2/评审/residual；L3 R1/R2、测试修复、合并/推送与预览见下方第 8 条及 `P18_ACCEPTANCE` §10（L3 R2 通过、merge `2a73e1b2` 已 push；FL-09/FL-20 保持 OPEN；residual 不写成达标）。

## 8. 证据与文档指针

- 页面唯一口径：`REPORTS_PAGE_SPEC.md` §0.11；旧例外取代：`P9R-13`、`P9_ACCEPTANCE` §5 P18 注。
- 对账单覆盖接口/列表：`P5_2_SPEC.md` §11.4；`P5_2_SPEC.md` §11.1/§11.2 已标 P18 更新。
- 台账：`DECISION_LOG.md` P18-1…P18-17（P18-15 为 2026-12-14 评审勘误与裁决；P18-16 为验收记录；P18-17 为 L3 R1/R2、合并/推送与预览）；验收记录：[P18_ACCEPTANCE.md](P18_ACCEPTANCE.md)。
- 批次：`IMPLEMENTATION_PLAN.md` P18。
- 页面清单：`PAGE_INVENTORY.md` P18 注（计数不变）。
- 审查报告与对照图：`.local/evidence/reports-review/2026-12-14/`（`REPORT.md`、`comparison-*.png`、`B-metrics-revised.json` 等，不进 Git）；证据边界见 §7。

## 9. 冲突与待裁决点（T1 汇报）

- **无阻断性冲突**。审查报告正文/checklist 与用户 2026-12-14 修订版（task-1 口径）存在若干旧提案差异，已按「用户修订版 > 报告旧提案」在 §2 表逐条定稿（明细默认本月、周转 61/16/49、差异默认 `scope=diff`、库龄不新增必需 API、趋势对齐 2026-11 末月 12 个月、汇总三筛选+服务端排序、对账单 9 列）。
- 报告 §7.1 C3/C5/C10/S6 等 checklist 条目含旧口径/旧数字，**不得**直接作为实现或验收依据；实现/评审按 `REPORTS_PAGE_SPEC` §0.11 与本文 §5 执行。
- 若实现中发现必须扩大到迁移/新路由/新权限/新写接口/新 UI 库，或 `productModel`/覆盖字段无法在不改写链的前提下成立，**停下报告队长**，不自行扩范围。

## 10. 评审勘误、可接受偏差与待补验收（2026-12-14）

> 本段记录 2026-12-14 评审/API 发现后的文档勘误与已裁决事项；不改变 P18 范围、不新增功能、不写完成/验收结论。对应 `DECISION_LOG` P18-15。

1. **趋势非月末语义（勘误，已统一）**：默认上一完整月时 `toDay` 为月末，末月完整（本期 2026-11 → 2025-12..2026-11）；自定义/近 30 天等 `toDay` 非月末时，末月截至 `toDay`，`chart.range.toDay = 表格 toDay`，**不推到月末、不推未来日期、不画假数据**；仍为 `trendMonths` 个自然月点（末月可部分）。同步 `REPORTS_PAGE_SPEC` §0.11.3/§0.11.9/§0.11.10、`P18_SPEC` §4.2、§5 A6/A16；API 侧已补非月末回归单测（`p18-report-summary.test.ts`），实现/验收按此核对。
2. **库龄 `quickCounts` 顺序（勘误，已统一）**：服务端先应用 `band`/维度/owner 等基础过滤，再应用 `quick`，最后返回行；`summary.quickCounts` 是同一基础过滤（含 `band`，未应用 `quick`）跨分页的全量计数——**受 `band` 影响、不受 `quick` 影响**。Web 三快捷（`quick`）与更多筛选 `band` 互斥/不叠加，设置其一时清空另一项（或禁用并提示）；如实现已避免叠加，需在实现/验证记录注明。同步 `REPORTS_PAGE_SPEC` §0.11.5/§0.11.9/§0.11.10、`P18_SPEC` §4.4、§5 A8。
3. **可接受偏差（acceptable deviation）**：P10 保存视图整行工具条**保留**（未收进「视图 ▾」）；首屏行数已达标，按 **acceptable deviation** 记录，不阻断；理由：保留 P10 保存视图/默认视图/列设置既有交互与测试覆盖、避免同批改动列表工具栏结构；影响：首屏多占一行视图工具条，但首屏行数已达标、无阻断。视图/默认视图行为与 key/schema 不变。见 `REPORTS_PAGE_SPEC` §0.11.1。
4. **待补验收（不宣称完成）**：盘点差异本地样本仅 1/2 行（默认只看差异 1 行），**≥7 行样本的 1440/1280 首屏容量复验为待补验收**；当前仅验证不截断、不横滚、默认只看差异与 1280 列宽/固定列溢出修复，不把该页写成容量达标。验收记录须注明样本条件与「验收后补」。见 `REPORTS_PAGE_SPEC` §0.11.7/§0.11.10、§7.3。
5. **验收收口（2026-12-14，仅文档；L3/合并见第 8 条）**：实现、独立验证（L2）与独立评审完成——`check:preflight`/`build` exit 0；定向 API/单测 **87/87**（29 文件）；定向 E2E **15 spec/100 tests** 首跑 99 passed + 1 failed（`report-interactions.spec.ts` 旧 `band=unagedGrams` 断言，测试侧 drift；task-12 仅改测试后该 spec 3/3）；真实 1440×960/1280×800 capture **78/78**；首屏 明细 10/6、流水 10/6、汇总 9/5、库龄 8/4（firstTop 619）、周转 9/4；盘点差异样本 1/2 行（firstTop 1440 591/1280 613、可见 1、不宣称 ≥7/≥4）。独立评审 **PASS**、设计审计 **aligned / principle gap 0**。详见 [P18_ACCEPTANCE.md](P18_ACCEPTANCE.md)、`DECISION_LOG` P18-16/P18-17、`.local/p18-l2-ledger.md`、`.local/p18-review.md`。
6. **对账单覆盖正式实测与旧样例纠正（2026-12-14）**：正式 `GET /api/v1/statements/coverage`（`ownersWithData` 规则）实测 **2026-12 0/0/0/0、2026-11 1/3/0/2、2026-10 0/1/0/1（1 份零行）、2026-09 0/0/0/0**（四项依次为 本月有收发货主/已生成/待生成/零行月单）。**此前评审原型 B 按明细/流水样本推算的 2026-10「1/1/1/1」、2026-09「1/0/1/0」不是正式口径，已作废并纠正，不得再引用。**「有收发未生成」由 `p5-2-owner-statements.spec.ts` 夹具与 `p18-statements-coverage.test.ts` 覆盖。见 `P18_ACCEPTANCE` §6、`P5_2_SPEC` §11.4 实测注。
7. **残留风险与 low 项（不写成达标）**：库龄 `chart.reasons` 明细行移除（KPI「查看原因」/底部对账原因仍在）；`productModel` 字段标签「型号」与页面「规格」不一致（low）；`analysis/derived` 复用 `derivedRows` 时 `productModel` 为空（low，非报表页）；少量文案未集中到 copy 文件（low）；对账单列表未加 B 的视图/列设置/导出工具图标（acceptable deviation）；汇总趋势面板在结果之后、周转沿用 P9 四 KPI 卡（acceptable deviation）。完整清单与影响见 `P18_ACCEPTANCE` §9。
8. **L3、测试修复与合并（2026-12-15 最终）**：R1 `fb7ed649` 未通过——单测 1101/1101；主 649/656（7 失败：FL-20×2、FL-09×2、B7d 时序、`inbound-list-chips` 5s 断言、`reports-ledger` 选择器竞态）、目录 20/22（`catalogDb` teardown×2）；无已证实 P18 产品缺陷；隔离数字（b6i4 inbound 0/5、outbound 2/5；list-ux-a inbound 1/5、outbound 2/5；B7d 2/5；M3 3/3；M7 2/3；catalog abandon teardown 超时 1/2、handoff 2/2 通过）见 `.local/p18-l3-ledger.md` 与 `E2E_FLAKE_LEDGER` P18 段。测试修复 `03f910fe` 仅改 4 个 `tests/e2e/` 文件（+74/−27）。R2 `03f910fe` 通过：单测 1101/1101（exit 0，60m50s）、E2E 主 656/656 + 目录 22/22（exit 0，80m30s），`retries=0`/`workers=1`/独立临时库，无失败/无 flaky/无重试，**未使用 FL-09/FL-20 例外**；R1 的 4 类修复项全部通过。**FL-09/FL-20 保持 OPEN（不因 R2 通过关闭）；B7d/新候选/catalog 族按规则登记、不因一次通过关闭。** 用户明确批准后已 `--no-ff` 合并 `codex/p18-reports@03f910fe` 到 master **`2a73e1b2`**（完整 SHA `2a73e1b24c38b141099aa498908a336710ea870f`；tree=`03f910fe`）并 push `origin/master`（`d0626ed2`→`2a73e1b2`）；主预览由 lead 在 docs 收口后按 master 重建（代码树 `2a73e1b2`=`03f910fe`；API 4311 / Web 5174；以 lead 最终确认为准，不写不存在的 PID/head）。**L3 通过 ≠ FL 关闭 ≠ 合并授权**；生产/设备验收未做。详见 `P18_ACCEPTANCE` §10、`DECISION_LOG` P18-17、`.local/p18-l3-ledger.md`、`.local/p18-l3b-ledger.md`、`.local/evidence/p18-l3/`、`.local/evidence/p18-l3b/`。

## 11. P20 修订与补充（2026-12-15 Wave 0；docs-only；未实施/未验收）

> 本节登记 P18/P19 合并后二次只读审查（`.local/evidence/p18-p19-audit-73dd6d86/PHASE1_REPORT.md`）对报表 R 项与同类问题的 P20 整改口径（r4 修订：用户 2026-12-16 回写 V08 方案 A、S02/S07/N10、旧参范围、密度；r3 纠正 R05 口径为明细保留撤销、流水不新增撤销；r2 已修订 T7/T8/T9 findings；N13 已冻结；T7/T8/T9 已对 Wave 0 r3 复评 pass）；**不改变本文件 P18 历史结论、验收数字、残留或合并记录，不修改 `P18_ACCEPTANCE.md`；P20 未实施/未验收**。施工合同 [P20_SPEC.md](P20_SPEC.md)、验收方案 [P20_ACCEPTANCE.md](P20_ACCEPTANCE.md)、页面口径 [REPORTS_PAGE_SPEC.md](REPORTS_PAGE_SPEC.md) §0.12、决策 `DECISION_LOG` P20-2/P20-3/P20-5/P20-10/P20-20/P20-21/P20-23。

1. **R01（Web T5）**：点击月份下钻直接进入该月，不与表格本期求交；默认 12 个自然月逐月验证；跨年/非月初/月末边界补单测，目标 schema 不 422。
2. **R02（Web T5）**：方向 KPI/行链设置一个方向时清掉另一互斥参数（`movement`/`movements`），表单与更多筛选回显生效值；先选方向再点 KPI 结果校验。
3. **R03/R04/N04（后端/契约 T4）**：相关分析按目标 schema 白名单产出参数；aging→details 去掉 `cutoffDay`；汇总不支持的 `movement/movements/types` 从 UI/相关分析出口移除；周转、流水→明细/汇总参数收敛；所有 related 输出可被目标 schema 解析的契约测试；无法映射的条件显式提示/禁用跳转；统一 KPI/范围说明；**保留 `correction` 更正类型并补筛选/相关链接/筛选回显/返回行正向回归（T7 F-01）**；**R05 链接规则**：明细 `types` 仅含 `reversal` 时隐藏/禁用明细→流水链接并说明「库存流水暂不支持按撤销筛选」；含其他类型时去 reversal 保留其他类型并提示范围变化；旧流水 URL `types=reversal` 不发送/提示/规范化；**S02 缺口联动**：内部核对可展示净额但须明确缺口，客户“可发”图任一缺口必须拦截，不以净额/仅提示替代。
4. **R05（新口径，Wave 0 已核实并冻结，P20-3；r3 纠正）**：**明细保留「撤销(reversal)」类型筛选、自身查询与 `types=reversal` 旧 URL**（明细自身可准确表达撤销，不得删除明细能力）；**库存流水不新增撤销筛选**——只读代码/样本核实：新建交易 `operation_type` 有 `inbound.reverse`/`outbound.reverse`，但流水 `family` 将撤销并入入库/出库；历史行（`source_id`/`source_business_type`，`operation_id`/`operation_type` 为空）仅有 inbound/import/outbound/check 等业务类型、无撤销标记 → 不能准确表达全部撤销。**明细→库存流水**：`types` 仅含 `reversal` 时隐藏/禁用链接并说明「库存流水暂不支持按撤销筛选」；含其他类型时去掉 `reversal` 保留其他类型并提示范围变化；**旧流水 URL `types=reversal` 一律不发送、提示并规范化、不产生 422**；不新增流水 `reversal` 值域、不改 `family`/KPI/对账口径；**保留 `correction` 类型筛选/相关链接/筛选回显/返回行正向回归（明细自身 reversal 与 correction 查询均正向回归）**。
5. **R06**：删除收发存汇总无服务端支持的方向/类型筛选（`movement`/`movements`/`types` 非默认条件；不涉及排序 `direction=asc|desc`），清理空候选/原始库值与相关分析/下钻链接；旧 URL 明确中文提示「收发存汇总不支持按方向/类型筛选，已忽略该条件」、不生效/不回显/不发送并规范化 URL；**旧 API 兼容接收但不使用仅限汇总并注明；明细原有 `movement`/`movements`/`types` 筛选继续有效、旧流水 URL 按 R05；不得泛化到明细/流水**；刷新/分享/返回不误导。
6. **R07**：周转趋势按 no-data / insufficient-points / unverifiable（数据不足）分流并展示具体原因；同步 `ReportTurnoverTrend`；更新旧「期间不足 2 个完整月」错误断言并留证据。
7. **R08**：入库/出库 KPI 显示单/包/吨，主值带「吨」，`null` 不补 0；补单位/单数断言。
8. **R09**：库龄首屏增加紧凑「查看原因/部分不可验证」入口、关键原因一行可见并保留完整原因列表；compact 态显示具体原因（对应 P18 验收 R-02 整改，不改写 P18 记录）。
9. **R10**：页面/占位/字段标签/列设置/导出/测试统一「规格」；`report-fields.ts` 的 `productModel` 标签由「型号」改为「规格」；商品名称与规格不得同页/同导出重复展示（实现固定一种一致方式）；旧字段/旧列设置/旧导出键兼容保留。
10. **N11–N16/V 项**：盘点差异分离表头排序（`sortBy`+`sortDirection`）与差异方向（`direction=all|surplus|shortage`），`varianceParams` 不得覆盖/清掉合法方向；单位/精度/对齐与 V09 一致；**N13 按 P20-20 冻结：支持 `asOf` 的目标保留并加入白名单、以 schema 契约测试校验；不支持 `asOf` 的固定快照下钻/跳转入口（如库存查询、入库/出库详情）隐藏或禁用并明确说明，不得静默回当前快照，须用户显式清除 `asOf` 后操作；清除后恢复普通链接；旧 URL 不回归**；category/facet count/错误文案按 `REPORTS_PAGE_SPEC` §0.12 统一；V02 汇总 1280 工具栏/表头重叠修复；**V08 方案 A 已实施（Wave 3 t57 `98198395`）/T9 t97 审计通过（P20-34）：仅六张报表视图工具条；保留全部 P10 功能、当前视图及默认视图可见状态、键盘、默认视图优先级、key/schema；不扩展到其他列表、`/statements` 不新增入口；R-V08-01 low 证据时效；P18-15/A-01 历史验收不改写，仅六张报表现有偏差由 P20 取代**；V09/V13 按 P20 包吨与可读性口径；V10/V12/V13 组件状态、必测状态与可访问性（与 N17 联动，按 `P20_ACCEPTANCE` §4）。
11. **证据/行数/字号/门禁**：**首屏行数硬门槛沿用 §0.11.1 并在整改后用隔离同数据复测（明细/流水 ≥9/≥6、汇总/库龄/周转 ≥7/≥4、差异 ≥7/≥4 且须 ≥7 行合成样本；其余报表页无行数门槛；不得缩小字号；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言）**；19 页必测状态/抽屉/弹窗/保存视图/危险确认/可访问性证据槽、五类标记阻断语义与 findings 严重度映射、T9 报告模板按 `P20_ACCEPTANCE` §4；仍 40/15/23/7、迁移 120/最新 060、不新增路由/侧栏/权限/角色/UI 库/写接口；报表只读、不改库存与对账写链；**旧能力/旧 URL/旧断言保留；旧参兼容仅 R06 汇总：明细原有筛选继续有效、旧流水 URL 按 R05；仅汇总页 R06 对旧方向/类型提示并移除，不得泛化**；P20 子批只做 L0/L2 定向、组末一次完整 L3；**P20 组级 L3 与 P19 FL-09 例外不自动延续**；候选内 closeout docs 标 L3 未执行，L3 结果只落 `.local`+用户报告、L3 后默认不追加提交；合并/推送/预览需用户明确批准；本文件 P18 历史状态与 P18_ACCEPTANCE 不改写。

**P20 状态（2026-12-16 Wave 0，r4）**：仅规格/台账/验收方案（r2 已按 T7/T8/T9 findings 修订；r3 已纠正 R05 并回填 L0/build；r4 已按用户 2026-12-16 回写 V08 A、S02/S07/N10、旧参、密度与复评状态）；**T7/T8/T9 已对 Wave 0 r3 完成复评 pass（`.local/evidence/p20-wave0/review-T7.md`、`review-T8.md`、`review-T9.md`，由审阅人写入）；r4 为用户回写，不写成实现/视觉/L3 通过**；**P20 未实施、未视觉复评、未 L3、未验收**；**Wave 0 纯文档批 L0/build 已由队长补跑成功（`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`），L1/L2/L3 未运行**；本段不写功能/视觉/L3 通过结论；后续实现/验收按 `P20_SPEC` Wave 1–5 与 `P20_ACCEPTANCE` 记录。

# 报表分析优化清单（P9 · REPORTS-v1）

> 状态：2026-12-06 登记；**2026-12-10 P9 requirements 门禁通过，进入实现**（工作区 `.local/p9-work` / 分支 `codex/p9-reports`，基线 `master 60a55bc2`）。requirements 只改文档，未写产品代码/测试/迁移，未合并/未 push。
> 顺序：P5 功能 → P6 库存组 → P7 总览 → P8 入库/出库 → **P9 报表分析** → Web 全页面验收。
> 范围：报表分析分组最终 6 张报表；不新增报表中心、收藏页、批次页。
> **与 P5-2 的关系（2026-12-06）**：`/statements` 货主对账单是报表分析组内**独立第 7 入口/对账文档**，不属本计划的 6 张报表；P9 实施不得删除、并入、改名、迁移或隐藏该入口。P5-2 后报表分析组 5 项；P9 后 6 张报表 + 对账单 = **7 项**。见 `P5_2_SPEC.md` §9 与 `DECISION_LOG` P52-6/P52-12。

## 1. 最终 6 张与路由

| # | 报表 | 路由 | 说明 |
|---|---|---|---|
| 1 | 出入库明细 | `/reports/details` | 保留 |
| 2 | 收发存汇总 | `/reports/stock-summary` | 新增；旧 `/reports/monthly` 重定向，筛选参数保留 |
| 3 | 库存流水 | `/reports/stock-ledger` | 新增；复用 `/stock/journal` 读模型；侧栏只出现一次 |
| 4 | 库存库龄 | `/reports/aging` | 保留 |
| 5 | 周转率 | `/reports/turnover` | 保留但压缩 |
| 6 | 盘点差异 | `/reports/count-variance` | 新增 |

## 2. 导航硬约束

1. 左侧栏是唯一同级导航，页面内不加报表 tabs。
2. 不做报表中心、收藏页、批次追溯页。
3. 跨报表只用“相关分析”链接/下钻，携带当前条件。
4. 报表收藏星移除，不做收藏入口。
5. `/statements` 保持独立入口与独立详情；不因 P9 的 6 报表改造被并入、删除或改成页内 tab。

## 3. 批次边界

1. 批次是商品规格/等级下的字段，不是独立查询对象。
2. 不做批次页、不做批次导航、不做批次主查询。
3. 批次只保留为可选列/行详情。

## 4. 页面统一规则

1. 统一壳：面包屑 → 页头 → 范围条 → 筛选 → KPI → 表格 → 对账/准确率 → 相关分析。
2. 首屏必须有结论 + 至少 4–5 行；筛选最多两行，高级条件进“更多筛选”。
3. 表格保留列设置/拖宽/显隐/持久化；默认只放决策必需列。
4. 1440/1280 页面不横滚；表格内部横滚或减少默认列。
5. 日期统一 `YYYY-MM-DD HH:mm`，筛选范围完整年份，跨年可区分。
6. 对账通过折叠，异常展开；空/不可验证不补零、不画假图。

## 5. 六页要点

### P9-1 出入库明细 + 收发存汇总

**出入库明细**

- 4 KPI；时间/方向/原单号/类型/仓库·货主/商品/包/吨/完整性。
- 原单号可点。

**收发存汇总**

- KPI：入库/出库/净入库/期末/差额。
- 表：期初/入库/出库/调整/其他/期末/差额。
- 支持 `groupBy=product/warehouse/owner`。

### P9-2 库存流水 + 库存库龄

**库存流水**

- 业务类型+方向、来源单号、仓库/层、商品、变动/变动后、完整性。
- 行抽屉看前后值与依据。
- 复用 `/web/stock/journal`。

**库存库龄**

- KPI：截止库存/超90天/不可归龄/覆盖率。
- 横向堆叠条；全部不可归龄用紧凑状态。

### P9-3 周转率 + 盘点差异

**周转率**

- KPI：次数/天数/净出库/平均库存。
- ≥2 个完整月才画趋势；单月给紧凑状态。

**盘点差异**

- 默认只看有差异。
- 准确率 = 1 − 有差异行 / 盘点总行。
- 行跳盘点详情，不在此页调整。

## 6. 不做

- 库存余额不重复造报表页，只链现有库存概览/查询/截止库存。
- 货主对账单由 P5-2 规格确定为**独立第 7 入口/对账文档**（不在本计划 6 张报表内；待实现）；P9 不删除/不并入。计费、单价、费用与 3PL 结算仍后置。
- 库存估值、ABC、效期、作业效率不做。

## 7. API/数据

- 保持 `GET /api/v1/web/reports/:kind`。
- kinds：`report-details`、`report-stock-summary`、`report-aging`、`report-turnover`、`report-count-variance`；`report-monthly` 从契约移除（页面只做前端重定向；导出任务为进程内存，不做旧 kind 别名）。
- 库存流水复用 `/web/stock/journal`。
- 统一返回：在现有 `report / view / totals / facets / page / pageSize / total / viewToken / rowTokens` 基础上增量提供 `meta / summary / chart / items / totals / facets / page / pageSize / viewToken / related`；`summary/chart/items` 同一快照、同一 asOf/watermark。
- 导出复用该 `viewToken`；导出任务为进程内存，部署重启即失效，不保留旧 kind 别名。
- 收发存支持 `groupBy=product|warehouse|owner`；盘点差异 `summary.accuracy`；库龄/周转给 `chart.emptyReason`（no-data/unverifiable/insufficient-points）。
- 库存流水扩展 `/web/stock/journal`：fromDay/toDay/owner/warehouse/product/layer/types/source/page/pageSize/sortBy/asOf，返回报表级信封（items/total/page/pageSize/totals/summary/watermarks/asOf/facets/emptyReason/related）；导出 kind `stock-journal`。
- 不新增表/迁移；不改库存/对账写链；不新增权限点，admin/operator 同权只读；`/statements` 接口与权限不动。

## 8. 图片（只记录路径，不进 Git）

目录：`.local/evidence/reports-redesign/`

- `reports-details-1440.png` / `reports-details-1280.png`
- `reports-summary-1440.png` / `reports-summary-1280.png`
- `reports-ledger-1440.png` / `reports-ledger-1280.png`
- `reports-ledger-drawer-1440.png` / `reports-ledger-drawer-1280.png`
- `reports-aging-1440.png` / `reports-aging-1280.png`
- `reports-aging-empty-1440.png`
- `reports-turnover-1440.png` / `reports-turnover-1280.png`
- `reports-turnover-short-1440.png`
- `reports-variance-1440.png` / `reports-variance-1280.png`

设计稿只作布局参考；实现后另截 1440/1280，不拿设计稿当验收。

## 9. 施工顺序

1. **P9-1** 出入库明细 + 收发存汇总
2. **P9-2** 库存流水 + 库存库龄
3. **P9-3** 周转率 + 盘点差异

每批独立 1440/1280 截图与验收；不把 6 页绑成一个大提交。

## 10. 写回规格

- `REPORTS_PAGE_SPEC`：四页改六页，删“月度汇总”页，新增收发存/流水/盘点差异。
- `WEB_UX_SPEC`：无报表 tabs、报表壳、日期、列设置、空态、相关分析。
- `PAGE_REDESIGN_SPEC` / 页面矩阵：路由与状态改为 6 张。
- `DECISION_LOG`：REPORTS-v1 行；旧报表 tabs/批次页方案标不生效，保留历史。
- `ACCEPTANCE`：补 6 页 1440/1280、空态、跨年、导出、相关链接、列设置。
- **P5-2 增量**：`/statements` 与隐藏 `/statements/:id` 不在 6 张报表内；P9 的页面地图/路由表必须保留该入口（P5-2 后报表分析 5 项；P6-1/P6-5 后实测侧栏 20；P9 后侧栏 22、报表分析 7）。

## 11. P9 requirements 门禁（2026-12-10）

### 11.1 实测重核与计数

- 基线 `master 60a55bc2` 实测 `apps/web/config/routes.ts` **36 path / 14 hideInMenu**；侧栏六组 **2/2/6/5/3/2 = 20**；报表分析 **5**（明细、月度汇总、周转率、库龄、对账单）。
- P9 目标 **38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7**。固定增量：
  - `/reports/stock-summary` 新增（+1 path，+1 侧栏，占原月度位）；
  - `/reports/monthly` 改为**隐藏重定向**到 stock-summary（hide +1，侧栏 −1，path 不变），保留 search/hash；
  - `/reports/stock-ledger` 新增（+1 path，+1 侧栏），承载原 `/stock/journal` 页面能力；
  - `/stock/journal` **退役隐藏路由/页面**（−1 path，−1 hide），内部入口全部改指 stock-ledger，不保留第二个入口；
  - `/reports/count-variance` 新增（+1 path，+1 侧栏）；
  - details / aging / turnover 保留；`/statements` + `/statements/:id` 独立保留，不改路径/入口/详情/权限。
- 净：path +2 → 38；hide 0 → 14；侧栏 +2 → 22；报表组 5→7。侧栏报表组顺序固定：明细、收发存、流水、库龄、周转、盘点差异、货主对账单。

### 11.2 六页与 API 口径

- 页面细节、默认列、KPI、空/不可验证态、准确率、导出与验收统一见 `REPORTS_PAGE_SPEC` §0（P9 六页定稿）；本节只登记页面组合，不重复字段级规格。
- 6 张报表 + 对账单入口；无页内 tabs、无报表中心/收藏页/批次页；报表收藏星移除；批次只做可选列/行详情。
- API kinds、`groupBy`、`accuracy`、`emptyReason`、`viewToken`、同快照/asOf、流水复用 `/web/stock/journal` 见 §7 与 `REPORTS_PAGE_SPEC` §0.9。
- 无迁移；不改库存键/桶键/`stock_journal`/`StockBalance`/对账写链；不新增权限点；所有读接口登录态、admin/operator 同权只读。

### 11.3 P7 设计理念补审（组级 L3 前置）

- 已由 spec（非实现者）在 P9 T1 对照参考图与实现截图完成 P7-1 工作台、P7-2 数据看板补审，报告 `.local/p9-visual-audit.md`。
- 结论：两页 **aligned**（工作流、信息层级、密度、主次操作、组件语言一致），**无 principle gap**；2 条 acceptable deviation（工作台全未知趋势仍画坐标轴+原因；看板周转不可验证紧凑卡被 1:1 网格拉伸）记后续 UI 清理，不回滚 P7。
- 该补审不替代 P9 六页设计理念审计；P9 六页审计在组级 L3 前由 T8 reviewer-web 执行。

### 11.4 P9 组级 L3 与候选冻结（组级规则）

1. **子批只做冒烟 + 定向验证**：T3/T4/T5（P9-1/2/3 Web）与 T2（API）只跑 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审；**禁止**在子批跑完整 `npm run test` / 完整 `npm run test:e2e`，不得把子批 L2 当组级 L3。
2. **组末一次完整 L3**：T6/T7/T8 全部通过后，由 T9 在**含 P6+P7+P8+P9 累计代码 + closeout docs** 的 P9 合并候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清理 4313/5176/4312/5175 与 `maozhi_test_*`）。
3. **closeout docs 入候选、L3 后冻结**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、页面计数/决策回写等必须随候选 SHA 提交；**L3 通过后不得追加任何提交（含 docs）**；若必须改，落新 SHA 并重做完整组级 L3。
4. **失败精准重跑/新 SHA**：失败立即冻结 trace/截图/JSON/API 日志，分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5`；repeat5 通过不覆盖首次失败；修复落新提交后在新 SHA 重做**完整**组级 L3，不得只重跑失败用例或同 SHA 反复全量碰绿。
5. **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）互不替代；**L3 通过 ≠ FL 关闭 ≠ 可合并**。
6. **不私自合并/push**：合并与推送需用户明确批准；预览更新同需批准。候选冻结后不追加提交。

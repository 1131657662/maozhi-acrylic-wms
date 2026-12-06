# 报表分析优化清单（P9 · REPORTS-v1）

> 状态：2026-12-06 登记；**只登记，不改代码、不写迁移、不改测试**。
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
- kinds：`report-details`、`report-stock-summary`、`report-aging`、`report-turnover`、`report-count-variance`。
- 库存流水复用 `/web/stock/journal`。
- 统一返回：`meta / summary / chart / items / totals / facets / page / pageSize / viewToken / related`。
- `summary/chart/items` 同一快照、同一 asOf；导出复用 `viewToken`。
- 收发存支持 `groupBy`；盘点差异 `summary` 增加 `accuracy`；库龄/周转给 `emptyReason`。
- 不新增表/迁移；不改库存/对账写链。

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
- **P5-2 增量**：`/statements` 与隐藏 `/statements/:id` 不在 6 张报表内；P9 的页面地图/路由表必须保留该入口（P5-2 后侧栏 18 项、报表分析 5 项；P9 后 7 项）。

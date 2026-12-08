# 库存模块视觉参考清单

> 登记日期：2026-12-05；P6-1 实施对照更新：2026-12-07。用途：库存模块后续优化、改版、验收对照的视觉参考。
> 这些是**设计稿/现状截图**，不是产品实现，也不代表已验收。按项目规则，截图只存 `.local/evidence/`，**不进 Git**。P6-1 只做概览/查询/截止三页；仓库库存、商品库存设计稿留 P6-5，不因有图就纳入 P6-1。

## 1. 库存三页设计稿（静态稿）

目录：`.local/evidence/stock-redesign/`

| 页面 | 1440 | 1280 | 用途 |
|---|---|---|---|
| 库存概览 `/stock` | `overview-1440.png` | `overview-1280.png` | 4 KPI + 每仓卡片 + 最近 6 条变动 + 库存提示 |
| 库存查询 `/stock/query` | `query-1440.png` | `query-1280.png` | 三快捷条件 + 仓库切换条 + 仓库×商品明细表 |
| 截止库存 `/stock/as-of` | `asof-1440.png` | `asof-1280.png` | 截止日/快捷日期 + KPI + 仓库汇总 + 结果/待确认 Tabs |
| 仓库库存（P6-5 后置） | `warehouse-1440.png` | `warehouse-1280.png` | 单仓详情参考；P6-1 不实施、不建路由 |
| 商品库存（P6-5 后置） | `product-1440.png` | `product-1280.png` | 单商品详情参考；P6-1 不实施、不建路由 |

设计稿索引与说明见 [STOCK_MODULE_REDESIGN_PROPOSAL.md](STOCK_MODULE_REDESIGN_PROPOSAL.md) §12；逐页施工卡见 [STOCK_MODULE_TEAM_ALIGNMENT.md](STOCK_MODULE_TEAM_ALIGNMENT.md)。

## 2. 现有实现截图（改版前现状）

目录：`.local/evidence/`

| 文件 | 内容 | 用途 |
|---|---|---|
| `p3-3b2b2-stock-all-layers-1440.png` / `-1280.png` | 现有 `/stock` 全部层合并视图 | 证明“筛选卡占首屏、明细表过长、仓库列在末端、1280 横滚”等改造前问题 |
| `p3-3b2b2-stock-all-layers-empty-1440.png` / `-1280.png` | 现有库存空态 | 对照空态与总览差异 |
| `p3-0b-stock-as-of-1440.png` / `-1280.png` | 现有截止库存抽屉（1080px 遮罩） | 证明抽屉应独立成页：不能分享 URL、刷新丢失、内容内滚 |

现有流水页截图、调整抽屉截图可按批次另存；本清单只收库存结构相关。

## 3. 使用规则

1. 设计稿用于判断布局、信息层次、1440/1280 版面，**不能当实现完成或验收通过**。P6-1 验收对照以 `STOCK_PAGE_SPEC` §0 为准：概览/查询/截止必须有 1440/1280 实现截图 + 空/错/加载证据；设计稿不能替代。
2. 新实现完成后另存实现截图，不覆盖、不混用设计稿。
3. 仓库/商品详情页设计稿存在，但**后置 P6-5**；不因有图就把它们塞进 P6-1。P6-1 仓库卡/仓库条先指向 `/stock/query?warehouseCodes=...`。
4. 库存概念参考优先级：
   - 页面结构：`STOCK_PAGE_SPEC.md` §0 三页定稿；
   - 深度设计：`STOCK_MODULE_REDESIGN_PROPOSAL.md`；
   - 施工/验收：`STOCK_MODULE_TEAM_ALIGNMENT.md`；
   - 本清单只负责视觉文件索引。
5. 截图不进 Git；如需长期随仓库交付，另走图片资产/设计源文件流程，不把 `.local` 路径当可检出资产。

## 4. 后续改版检查点

- `/stock` 首屏是否先回答“总共多少、每仓多少、主要是什么、哪里异常”；
- `/stock/query` 是否承接老列表/筛选/导出/调整，仓库列是否第一列；
- `/stock/as-of` 是否独立 URL、可刷新/分享、结果与待确认分 Tab；
- 旧 `/stock?...` 是否重定向 `/stock/query?...`；
- `/stock` 是否已移除截止抽屉；
- 详情页和流水页是否仍保持原边界。

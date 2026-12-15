# P9 报表分析组验收记录（REPORTS-v1）

> 验收日期：2026-12-10。批次：**P9 报表分析组合并发布单元**（P9-1 明细+收发存、P9-2 流水+库龄、P9-3 周转+盘点差异，累计 + `/statements` 独立保留）。
> 基线：`master 60a55bc2`（P8 已完成）。子批工作区 `.local/p9-work` / 分支 `codex/p9-reports`，最终子批 HEAD `5c20918c`。
> 候选分支 `codex/p9-candidate`：`master 60a55bc2` → `--no-ff` 合并 `codex/p9-reports@5c20918c`（合并提交 `acaf7d96`）→ 本 closeout docs 提交；**最终候选 SHA 以该分支 HEAD 为准，冻结后不再追加提交（含 docs）**。
> 证据边界：本记录只登记口径、结论与指针。组级 L3 执行数字、失败冻结与证据只落 `.local/p9-test-ledger.md` 与 `.local/evidence/p9-l3/`（不进 Git）；设计审计报告与截图只落 `.local/p9-visual-audit.md` 与 `.local/evidence/p9-visual/`（不进 Git）。

## 1. 范围与不变量

- 六张报表：出入库明细 `/reports/details`、收发存汇总 `/reports/stock-summary`、库存流水 `/reports/stock-ledger`、库存库龄 `/reports/aging`、周转率 `/reports/turnover`、盘点差异 `/reports/count-variance`。
- `/statements` + `/statements/:id` **独立保留**：路径、入口、详情、权限均未改，不并入六报表、不加页内 tabs；`/statements` 仍是报表分析组第 7 项。
- `/reports/monthly` 改为隐藏重定向到 `/reports/stock-summary`（保留 search/hash，不请求旧 kind）；隐藏 `/stock/journal` 页面路由退役，流水由 `/reports/stock-ledger` 承载。
- **无迁移**：`apps/api/migrations` 114 个文件，与 `master 60a55bc2` 零 diff；最新迁移仍 057，未应用任何新迁移。
- **无库存/对账写链变化、无权限点扩展**：报表与流水均为登录态只读，admin/operator 同权；`/statements` API/权限未动；无新 UI/图表库/字体。

## 2. 实测计数（T9 复核，非推算）

| 项 | 基线 `master 60a55bc2` | P9 候选实测 |
|---|---|---|
| `routes.ts` path | 36 | **38** |
| `hideInMenu` | 14 | **14** |
| 侧栏可见项 | 20（2/2/6/5/3/2） | **22（2/2/6/7/3/2）** |
| 报表分析入口 | 5 | **7**（6 报表 + 对账单） |

复核方法：`apps/web/config/routes.ts` 的 `path`/`hideInMenu` 计数 + `apps/web/src/components/sidebar-menu/index.tsx` 的 `SIDEBAR_GROUPS` 计数；与 `REPORTS_PAGE_SPEC` §0.1、`PAGE_INVENTORY` P9 注、`DECISION_LOG` P9R-1 一致。`/statements` 与 `/statements/:id` 均未改路径/入口。

## 3. 交付摘要

- **统一报表壳**：面包屑（工作台/报表分析/当前）→ 页头 → 范围条（口径 + 水位）并入筛选卡 → 筛选（固定两列、最多两行，更多筛选进抽屉）→ KPI → 图表/表 → 对账 → 相关分析；移除收藏星；1440/1280 页面无横滚。
- **明细**：4 KPI（入库/出库含单·包·吨副标题、净入库、对账差额；未知「—」+原因、非零差额错误色）、默认关键列、原单号有来源可点/无来源「未关联原单」、列设置/拖宽/显隐/持久化、对账默认折叠（可验证且差额 0）与异常自动展开。
- **收发存**：5 KPI + 期间收发趋势（与 KPI/表格同 `viewToken` 快照）、期初/入库/出库/调整/其他/期末/差额/完整性、`groupBy=product|warehouse|owner` 写 URL、旧 monthly 参数兼容、导出 kind `report-stock-summary`。
- **流水**：4 KPI、12 列、行抽屉（变动前/本次/变动后/来源单/操作类型/依据/完整性）、层/类型/来源单筛选写 URL、`stock-journal` 导出；复用 `/web/stock/journal` 扩展读模型（筛选/分页/排序/asOf/报表信封）。
- **库龄**：4 KPI（截止库存、超 90 天占比、不可归龄、覆盖率）+ 五档横向堆叠（不可归龄独立段）；全不可归龄/零库存/不可验证走紧凑态，不画空图、不补 0。
- **周转**：4 KPI（未知「—」+原因）、≥2 完整月才画趋势、单月/不足紧凑态；表格固定仓库/商品/净出库/平均库存/次数/天数/状态/完整性。
- **盘点差异**：默认只看有差异、`direction` 盘盈/盘亏、差异包/吨（分项）、有差异行带准确率（`1 − 差异行/总行`，分母含未盘）、未确认盘点单数；行跳对应盘点详情，本页零写操作；`scope=all` 可看分母。
- **API/契约**：`GET /web/reports/:kind` 五 kind（`report-details`/`report-stock-summary`/`report-aging`/`report-turnover`/`report-count-variance`），统一 `meta/summary/chart/items/totals/facets/page/pageSize/viewToken/rowTokens/related`，`summary/chart/items` 同 projection/快照/asOf；`report-monthly` 已从契约与路由移除；OpenAPI 已重生成。

## 4. 验证与评审（子批，非组级 L3）

| 轮次 | 对象 | 结论 |
|---|---|---|
| T2 | 后端/契约/OpenAPI（`40ea6a14`） | 定向 API 11/11；回归 10/10+15/15+25/25+26/26+19/19；preflight/build/typecheck 0 |
| T3 | P9-1 明细+收发存（`df21b237`） | 新 spec 7/7；reports 29/29；IA/路由/货主 46/46；新+closeout+acceptance 18/18；preflight/build 0 |
| T4 | P9-2 流水+库龄（`d3d7abdb`） | 新 spec 7/7；reports 49/49；IA/库存/货主/导出 52/52；类型/构建/预检 0 |
| T5 | P9-3 周转+盘点差异（`f72282fd`） | 新 spec 5/5；report 系 52/52；IA/路由/货主/报表 45/45；类型/构建/预检 0 |
| T6/T12 | 子批 L2 + F1 修复复核 | preflight/build 0；定向 E2E 88/88；P9 API 7/7；F1 依据链接关闭；计数 38/14/22/7 |
| T7/T16 | 后端/契约评审 | F1 差异行/方向、F2 journal asOf、F3 信封、F4 单数日期截断全部关闭；P9 9/9 + 报表核心 20/20；仅 2 条 low（P9R-10/11 已登记） |
| T8/T14/T18 | Web 评审 + 六页设计审计 | F-01…F-08、N-01…N-04 全部关闭；最终 **PASS**，无 blocker/high/medium，principle gap 0；N-05/N-06 为 low residual |

子批只做冒烟 + 定向验证；完整 `npm run test` / 完整 `npm run test:e2e` 只在 T9 组级候选 SHA 上执行一次。

## 5. 设计理念审计

- **P7 已合并页补审（T1，非实现者）**：工作台 `/` + 数据看板 `/dashboard` **aligned**，**无 principle gap**；2 条 acceptable deviation（工作台全未知趋势仍画坐标轴 + 原因；看板周转不可验证紧凑卡被 1:1 网格拉伸）转后续 UI 清理，**不回滚 P7 合并**。报告 `.local/p9-visual-audit.md`。
- **P9 六页（T8 首审、T14/T18 复评）**：统一壳/面包屑/范围条并入筛选卡/筛选 ≤2 行/更多筛选抽屉/KPI 与未知态/列设置拖宽持久化/相关分析/空错加载未知（不补 0）/1440+1280 无页面横滚/对账折叠与异常展开/流水抽屉时间同源与双击提示/盘点差异默认差异与准确率分母/`/statements` 独立/计数 38-14-22-7 均 aligned；**principle gap 0**；证据 `.local/evidence/p9-visual/`（14 张，含流水抽屉 1440/1280）。
- **acceptable deviation / residual**：
  - **N-05（low，residual）**：summary/aging 等图表页 1440×960 首屏表格 <4 行；范围条已并入筛选卡、口径条已压缩为单行，按“首屏 4–5 行按可滚动页面口径、图表页例外”记 acceptable deviation，不作像素级返工。`REPORTS_PAGE_SPEC` §0.2/§0.5 的文字收口（含流水“行点击/双击”表述）留待后续纯文档批，不阻断。
  - **N-06（low）**：`/reports/count-variance` 1280 下四列固定右侧（差异/原因/状态/完整性，约 280px）使表格总宽约 1060px 超出容器约 96px，「实盘（包）」需表格内横滚才可见；1440 全部可见。§0.2 允许表格内横滚，记 acceptable deviation，建议后续只固定差异+完整性或收窄列宽。
  - T16 low F6：`asOf` 恰等于流水时刻时 details 包含、journal 排除，规格未定义开闭；建议后续统一 `<=` 并补边界用例，不阻断。
  - **P18 更新（2026-12-14 requirements，修订版 B）**：N-05（图表页首屏 <4 行例外）与 N-06（count-variance 1280 固定列溢出 acceptable deviation）**已废弃（被 P18-2/P18-7 取代）**——P18 恢复按任务分型的首屏行数标准（明细/流水 ≥9/≥6、汇总/库龄/周转 ≥7/≥4、盘点差异样本≥7 行后 ≥7/≥4），并要求修复 count-variance 1280 列宽/固定列溢出与截断；历史记录保留，不再作为后续批次可接受的例外。见 `REPORTS_PAGE_SPEC` §0.11、`DECISION_LOG` P18-2/P18-7/P18-14。

## 6. 组级 L3 与三个结论

1. **L3 执行与判定**：P9 组级 L3 在候选 SHA 上按 P9R-8/P9R-14 执行；数字、冻结与证据只落 `.local/p9-test-ledger.md` 与 `.local/evidence/p9-l3*/`，本记录不预写当次结论。已发生轮次：
   - **R1（`5fafba67`）未通过**：完整单测 1033/1034，唯一失败 `scripts/e2e-impact/map.test.ts`（`reports-turnover/variance` 未被 impact-map 引用，测试侧）；E2E 未执行。T19 `7d3eaa06` 补齐 impact-map（+4 行）。
   - **R2（`7d3eaa06`）未通过**：完整单测 **1034/1034 通过**；完整 E2E 主套件 **546/558（12 failed，0 flaky）**、目录 **19/20（1 failed，0 flaky）**。分类：7 条确定性测试 drift（P9 双行类型+方向、库存层隐藏、仓库+货主双行 screen↔XLSX、对账 details 嵌套 summary、报表新文案；旧 spec/helper 未同步）、3 条既有 FL/共享状态（FL-13 同族、FL-11、variance 共享库累计盘点单）、2 条 FL-09 同族 longtask、1 条 catalog teardown 超时；**未建立新产品缺陷**。T21 `95d3c80e` 修 7 条 drift + variance 唯一 warehouse 隔离。
   - **R3（本候选，用户批准 A）**：按 P9R-14 在含 P6+P7+P8+P9+T21+docs 的新候选 SHA 上执行**一次**完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库）；执行数字/失败冻结/证据只落 `.local`，待执行后回填台账。
2. **失败/flaky 与既有例外**：本批不新增/不关闭任何 FL；FL-09（longtask 阈值）、FL-11（turnover preset 竞态）、FL-13 同族（日期面板时序）与 catalog teardown 为既有/环境例外。按用户批准 A：R3 若**仅剩**这些既有例外，记原始数字（**不写成全绿**）、不关闭 FL、候选可冻结交付；若出现**新增产品/确定性缺陷**，停止并报告，不再自动第 4 次。
3. **是否可合并**：**未授权**。候选冻结、**未合并 master、未 push**；预览未重建（仍为 P8/P7 树）；合并与预览需用户明确批准。**L3 通过 ≠ FL 关闭 ≠ 可合并；既有例外接受 ≠ FL 关闭。**

## 7. 未做 / 边界

- 未改 `apps/`、`packages/`、`tests/`、`apps/api/migrations/`（本 T9 收口只改 docs 与 `.local`）；未动库存键/桶键/`stock_journal`/`StockBalance`/对账写链；未新增权限点。
- 未迁移/合并/推送；未重建预览；未做生产或实体设备验收。
- 未做像素级返工；未引入新 UI/图表库/字体。

## 8. 证据指针

- 规格与决策：`REPORTS_PAGE_SPEC` §0、`REPORTS_UI_OPTIMIZATION_PLAN` §11、`DECISION_LOG` P9R-1…P9R-14。
- 子批记录：`.local/p9-captain-ledger.md`、`.local/p9-t6-test-ledger.md`、`.local/p9-t12-test-ledger.md`、`.local/p9-t14-test-ledger.md`、`.local/p9-t18-test-ledger.md`。
- 设计审计：`.local/p9-visual-audit.md`、`.local/evidence/p9-visual/`（不进 Git）。
- 组级 L3：`.local/p9-test-ledger.md`、`.local/evidence/p9-l3/`、`.local/evidence/p9-l3-r2/`、`.local/evidence/p9-l3-r3/`（不进 Git）。

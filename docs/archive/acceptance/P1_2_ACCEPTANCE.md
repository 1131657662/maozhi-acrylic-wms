# P1-2 货主过滤实现验收记录（P1_2_ACCEPTANCE）

> 状态：**实现、独立验证（t2）、评审（t3/t6/t7）与收口（t4）均已完成；已合并 master（merge `f860510`，origin/master 同步 `f860510`）**。
> 实现分支 `codex/multi-owner-p1-2`；起点 `master@d4906e9`（`merge: multi owner P1-1 closeout`）；已按用户授权以 `--no-ff` 合并 master（merge `f860510`，代码 HEAD `5226d0d`）。
> 实现提交：`5f5b9d1`（契约/API）、`160afda`（Web）、`a0837c7`（E2E）、`962c643`（出库详情货主）、`18c6d61`（F1/F2/F3/F5/F7 修复）、`5226d0d`（t4 验收收口 + app-header test-only）；合并后文档收尾在 `codex/multi-owner-p1-2-closeout`（仅 docs/.dsh）。
> 规格：[P1_2_OWNER_FILTER_SPEC.md](../../P1_2_OWNER_FILTER_SPEC.md)、[WEB_UX_SPEC.md](../../WEB_UX_SPEC.md) §6/§14、[P1_1_OWNER_BASE_SPEC.md](../../P1_1_OWNER_BASE_SPEC.md)、[DECISION_LOG.md](../../DECISION_LOG.md)「六项界面/目录决定」（Q1/Q2/Q5/Q6/Q11）；口径以 `AGENTS.md` → `DOMAIN_RULES.md` → `MULTI_OWNER_SPEC.md` 为准。

## 1. 本批理解（开工前结论）

- **做**：P1 页面的货主过滤与显示（契约/API + Web 筛选/URL/空态 + E2E）。契约 `web-list-query` 等只增 `owner`（多值逗号、可含停用编码、未知 422、空=全部启用），不启用 `includeInactiveOwners`；列表、库存流水、四类报表、看板与 analysis/duration 读模型按 owner 过滤；G0 候选接口只返回默认货主给新单；Web 14 个 P1 页面按 Q1（出库顶部四项、车号进高级）、Q5（报表/看板独立货主栏）、Q2（不记忆）、Q6（停用 URL/候选开关）、Q11（同名显示）落地；受影响 E2E 与 1440/1280 截图。
- **不做**：P1-3（G1 盘点歧义守卫、033 收紧 `outbound_orders.owner_code NOT NULL`、放开 G0 默认货主限制）、P2 字段配置/批次/等级、P3 双层库存与库存按层列、P4 拣货/条码按货主、P5 报表/盘点按货主重构；小程序/PDA/打印；老 ERP 历史单据迁移；开发样本库写入；合并 master。
- **映射说明**：派发合同把界面货主过滤命名为 P1-2；`MULTI_OWNER_SPEC` §15.1 把它拆在 P1-3/P1-4。本批按合同交付「P1_2_OWNER_FILTER_SPEC 的查询与显示部分」，不改变计划表阶段编号（见 §8）。

## 2. 交付清单

| 类别 | 文件 | 说明 |
|---|---|---|
| 契约 | `packages/contracts/src/owner-filter.ts`（新增）、`web-list-query.ts`、`report-query.ts`、`analysis.ts`、`stock-movements.ts`、`web-list.ts`、`reports.ts`、`stock-journal.ts`、`master-data.ts`、`list-display.ts`、`report-fields.ts`、`index.ts` | `owner` 多值参数（逗号/重复参数、去重、≤100）；`ownerName` 行字段（列表/流水/报表明细）；`quickStatus`（出库顶部状态标签）；`selectableForNewDocuments`（G0 候选）；列表/导出字段补货主 |
| API 共用 | `apps/api/src/features/master-data/owner-filter.ts`（新增） | `resolveOwnerScope`（编码必须存在，未知 422 `OWNER_NOT_FOUND`「未识别的货主筛选」）、`ownerScopeFilter`（显式编码不附加 active；缺省 `IN (SELECT code FROM master_owners WHERE active=1)`）、`ownerScopeCte`（analysis/duration 的 owner 作用域 CTE） |
| 列表读模型 | `features/web-lists/{inbound,outbound,stock}.ts` | 三类列表 owner 过滤；出库 `quickStatus`；库存行 `ownerName`；计数/小计/导出沿用同一 predicate |
| 库存流水 | `features/stock/{movements,movement-row,journal-row}.ts` | `/stock/movements` 可选 owner（库存页/抽屉下钻继承）；流水行返回 `ownerName` 并显示 |
| 报表 | `features/reports/{sql,normalize,read,derived-read,projection,analysis-ledger}.ts` | `dimensionFilter` owner 条件；明细行 `ownerName`；明细/月度/周转/库龄均接受 owner；`reportReader`/`derivedReportReader` 校验未知编码（含导出路径）；analysis 快照也按 owner 作用域 |
| 看板/analysis | `features/analysis/{movement-query,duration-query,duration,read,derived,cache}.ts` | 移动、时长、衍生指标与缓存键均按 owner；未知编码 422 |
| G0 候选 | `features/master-data/search-query.ts` | `selectableForNewDocuments=true` 时货主候选只返回 `is_default=1` |
| Web 共用 | `apps/web/src/components/owner-filter/{owner-select,owner-field,owner-state}.tsx`、`owner-filter.css` | 货主多选（默认启用、显示停用开关只影响候选、已停用灰标签、同名名称+默认联系人+地址、候选/加载失败重试）；未知编码识别与清除；空态「该货主暂无入库单/出库单/库存」+「查看全部货主」 |
| Web 页面 | `BusinessList/*`、`features/{inbound,outbound,stock,reports,analysis,master-data}/*` | 入库快捷四项（登记时间/单号/货主/车号）；出库 Q1 顶部（建单时间/状态标签/关键字/客户/货主，车号进高级筛选）；库存三项（货主/商品/仓库）+ 货主列；库存流水继承 + 货主列；报表四页/看板独立货主栏（Q5）；URL 显式 owner、无 owner=全部、不写本地记忆（Q2）；停用 URL 可查（Q6）；报表查询/重置保留货主；报表/看板下钻保留 owner；出库详情显示货主；货主页签联系人/电话/地址列（Q11） |
| 生成契约 | `docs/api/openapi.json` | `npm run openapi` 重新生成；owner 参数 9 处（inbound/outbound/stock/movements/4 报表/analysis），无 audit、无 `includeInactiveOwners` |
| E2E | `tests/e2e/owner-filter.spec.ts`、`owner-filter-helpers.ts`（新增）+ 受影响 spec/fixture | 新 spec 覆盖默认/选择/URL/清除/不记忆/未知编码/停用 URL/空态/Q1/Q5/Q11/库存货主列/报表四页 owner 保留；受影响 spec 的定位与夹具按「货主」适配 |
| 测试 | `apps/api/tests/owner-filter.test.ts`（新增）+ `{analysis-cache,master-snapshots,owner-base,report-restated}.test.ts`、`posted-report-baseline.json`、`db/seed-test.ts` | owner 过滤 API 断言；种子默认货主名称改「合成货主」；报表 posted 基线补 `ownerName` 并同步 `partner` |

## 3. 契约与 API 口径（实际实现）

1. **默认与停用**：请求不带 `owner`（或空值）→ 只查启用货主；显式 `owner` 编码不附加 active 条件，历史停用货主照常查询；未知编码 422 `OWNER_NOT_FOUND`，文案「未识别的货主筛选」，前端不清空条件、不自动退回全量。
2. **多值**：支持 `?owner=S1,S2` 与重复参数，去重后 ≤100；与其他条件 AND；一次多选计 1 个筛选条件。
3. **只读**：owner 过滤仅进入读模型（`apps/api/src` 改动均在读侧），未改库存写链、确认链路、单据状态或数量口径；本批 `apps/api` 无写链/迁移改动。
4. **G0 候选**：`GET /master/owners?status=active&selectableForNewDocuments=true` 只返回默认货主；入库新单货主下拉同步使用该过滤；服务端 422 `OWNER_NOT_SELECTABLE_UNTIL_P1_3` 仍由 P1-1 守卫负责，P1-3 放开前不得依赖前端置灰。
5. **analysis**：移动事件、时长统计、衍生（库龄/周转/热力）均使用 owner 作用域；缓存键含 owner；未知编码 422。
6. **audit 未加 owner 过滤**：按 `P1_2_OWNER_FILTER_SPEC` §2 第 13 行与 Q3（P1 不加，按单号/时间溯源）；派发文案中的「audit 读模型」与详细规格冲突时以规格为准，见 §7/§8。

## 4. 14 个 P1 页面落地对照

| # | 页面 | 本批结果 |
|---:|---|---|
| 1 | 入库记录 `/inbound` | 快捷四项：登记时间、入库单号、货主（多选）、车号；条件计数/移除/视图/导出随 owner；空态与未知编码动作 |
| 2 | 出库列表 `/outbound` | 顶部：建单时间、状态标签、关键字、客户、货主；车号只在高级筛选；状态标签不计条件数；1440/1280 单行 |
| 3 | 库存概览 `/stock` | 货主/商品/仓库三项；货主列（名称，不显示编码）；合计、小计、导出同一 owner 条件 |
| 4 | 库存流水 `/stock/journal` | 从库存页/抽屉继承 owner；流水行显示货主；未知编码专用提示+清除；直达无 owner 显示「全部货主」 |
| 5–8 | 报表详情/月度/周转/库龄 | 顶部独立货主栏（在口径栏与快捷条件之上，默认全部，不计快捷条件数）；查询/重置保留 owner；明细加货主列；下钻与导出带 owner |
| 9 | 数据看板 `/dashboard` | 顶部独立货主栏（与口径栏并列）；指标与下钻带 owner；未知编码专用错误条+清除 |
| 10 | 工作台 `/` | P1 不加货主选择器（Q4，按 P5-1） |
| 11 | 基础资料 `?tab=owners` | 货主页签显示联系人/电话与地址列、无编码/复制按钮；同名靠联系人与地址区分；候选统一显示名称+联系人+地址 |
| 12 | 入库/出库详情 | 摘要显示货主；出库详情关键信息新增「货主」；历史缺失显示「历史未记录」 |
| 13 | 操作记录 `/audit` | P1 不加货主过滤（Q3）；页面/接口未改 |
| 14 | 消息中心 `/messages` | 不改（与货主维度无关） |

## 5. 验证与证据

| 项目 | 命令 | 结果 |
|---|---|---|
| 类型/构建 | `npm run build` | **exit 0**（严格 typecheck + Umi 生产构建） |
| 项目测试 | `npm run test` | **709/709 pass，exit 0**（API + 小程序 + design-tokens + hover-tooltip；临时库 `maozhi_test_*`） |
| 新增 API 单测 | `npx tsx --test apps/api/tests/owner-filter.test.ts` | 1/1：未知 owner 422、默认排除停用、显式停用可查、G0 候选 |
| 完整 E2E（主套件） | `npx playwright test` | 两轮均 **369/371 pass**；失败项单独重跑全过（见 §5.1） |
| 目录套件 | `npx playwright test -c playwright.catalog.config.ts` | **20/20 pass**（4.5 分钟） |
| owner-filter 专项 | `npx playwright test tests/e2e/owner-filter.spec.ts` | **10/10 pass**（t6 复核同结果），含双宽截图与报表四页 owner 保留 |
| 受影响 E2E | reports/analysis/stock/web-list-preferences + owner-filter | t5 **64/64**；t6 独立复跑 **84/84**（8.8 分钟） |
| 契约生成 | `npm run openapi` | 已重新生成；owner 查询参数 9 处，无 audit、无 `includeInactiveOwners` |
| 空白/冲突 | `git diff --check` | exit 0 |
| 截图 | — | `.local/evidence/owner-filter/{inbound,outbound,stock,reports,dashboard}-{1440,1280}.png`（10 张，未入 Git；t6 13:52 重生成） |

### 5.1 完整 E2E（t4，2026-11-28）

- **主套件首轮**（`.local/t4-e2e.log`）：`npx playwright test` → **369/371 pass（41.2 分钟）**。
  - 失败 1 `app-header.spec.ts:66`「滚动吸顶」：`window.scrollY=0`。t4 探针确认列表数据返回前页面高度等于视口（960），测试在加载骨架期执行 `scrollTo`，随后行数据到达但滚动已失效；master 基线同 spec `--repeat-each=2` **14/14 pass**，属本分支新增货主候选请求改变首屏时序后的**测试竞态**。t4 在 spec 中改为等待首行数据后再滚动（**test-only**），`--repeat-each=3` **3/3 pass**。
  - 失败 2 `scan-paste-retry.spec.ts:5`「200 条粘贴」：目标按钮 5s 内未出现；单独重跑 `--repeat-each=2`（与 app-header 同批）合计 **14/14 pass**，判为并发负载抖动。
- **主套件复跑**（`.local/t4-e2e-rerun2.log`，app-header 修复后）：`npx playwright test` → **369/371 pass（40.4 分钟）**。
  - 失败 `b6b-resizable-columns.spec.ts` inbound 1440（拖拽指示器 5s 未出现）与 `list-ux-a-resize.spec.ts` outbound（长任务 52ms，超过 >50ms 断言）；两者单独 `--repeat-each=2` **12/12 pass**（长任务空 / 50ms），判为负载抖动。
- **目录套件**：`npx playwright test -c playwright.catalog.config.ts` → **20/20 pass（4.5 分钟）**。
- **结论**：两轮主套件均为 369/371；所有失败项均已隔离重跑通过，**无 owner-filter/货主断言失败**。未获得单轮 371/371；按 `AGENTS.md` 如实记录，不以“单独重跑”替代完整套件通过。app-header 为 test-only 竞态修复（t4 提交），产品代码未改；`scan-paste`、`b6b-resizable-columns`、`list-ux-a-resize` 均与本批货主过滤无关。

### 5.2 证据边界

- **代码完成**：是（分支提交见文首）。
- **构建通过**：是（`npm run build` exit 0）。
- **浏览器验证**：是（完整主套件/目录套件与 owner-filter 专项，见 §5.1；截图仅存 `.local/evidence/`，不入 Git）。
- **实体设备/小程序真机**：未做，不属本批。
- **生产验收**：未做；本系统仅本地合成数据，不使用生产连接。

## 6. 评审、修复与关闭记录

| 阶段 | 结论 | 说明 |
|---|---|---|
| t2 独立验证 | 核心通过，提 F1–F5 | F1 看板未知编码通用错误；F2 流水无清除动作；F3 库存缺货主列；F4 `inactiveEmpty` 未用；F5 spec 覆盖表述高于实际 |
| t3 评审 | `needs_revision`，新增 **F7（high）** | 报表四页点「查询/重置」清空 owner，列表/合计/导出/下钻回退全部货主 |
| t5 修复 | 完成并提交 `18c6d61` | F1/F2/F3/F5/F7 关闭；F6（sourceDiagnostics owner 作用域）登记 P5；F4 未在本任务范围 |
| t6 复核 | `verdict=pass` | F1/F2/F3/F5/F7 逐项通过；仅 apps/web + tests/e2e，API/契约/迁移零 diff；复核基准 `18c6d61` |
| t7 最终复核 | `verdict=pass` | 复核 `5226d0d` 当前字节；产品代码与 `18c6d61` 一致，`18c6d61..5226d0d` 仅 docs/.dsh 与 app-header test-only；可进入合并 |

- **F1**：看板未知 owner 显示「未识别的货主筛选」+「清除货主筛选」，清除后恢复看板。
- **F2**：库存流水未知 owner 专用提示 + 清除，保留仓库/商品/分页。
- **F3**：库存概览新增「货主」列（名称），1440/1280 无整页横滚。
- **F5**：owner-filter.spec 覆盖停用 URL（已停用标签/空态/查看全部货主）与未知空态/专用清除。
- **F7**：报表查询/重置保留 owner（四页 4/4）；请求 URL、月度下钻 href、导出 POST `query.owner` 均带 owner。
- **F4（仍开放）**：`ownerFilterCopy.inactiveEmpty` 已定义未使用；停用且无历史仍显示页面通用空态。转 P1-3 文案/空态批或 P5。
- **F6（仍开放）**：`reports/diagnostics.ts` 的 `sourceDiagnostics` 只按 warehouse/product 统计对账元数据，未按 owner 作用域；G0 阶段不可见，P1-3 后失真。按队长决定登记 P5（P5-1/P5-3 报表按货主重构时补）。

## 7. 未做与后续

- **P1-3**：G1 盘点歧义守卫（按商品判定）、放开 G0 默认货主限制、迁移 **033** 收紧 `outbound_orders.owner_code NOT NULL`、删除过渡默认货主回退；货主页签剩余列（默认客户/计量模式/拣货方式）与全站纸单/导出文案收口。
- **P3/P5**：库存双层/按层列、报表月度/周转/库龄按货主分组与加列、盘点按货主（P5-2）、看板按货主拆分深改（P5-1）；`sourceDiagnostics` owner 作用域（F6）。
- **库存行身份**：`stock` 列表当前以 `(warehouse, product)` 作为前端行键/待发与库龄投影键；P1-2 的 G0 保证同仓同品至多一个货主，故多货主同名行显示依赖 G0。P3 引入双层库存与 owner 维度行键时一并重构。
- **audit**：P1 不加货主过滤（Q3）；如后续需要按 owner 溯源，需另立批并补读模型。
- **F4**：停用且无历史货主的专属空态文案未启用。
- **开发样本库**：`maozhi_dev_sample` 未应用本批（本批无迁移、未写入）；常驻预览 4311/5174 仍为旧构建快照（fixed-preview 启动时复制 dist），未重启；合并后如需预览请用户确认后切到 `master@f860510` 重新构建。
- **完整 E2E 之外的设备/生产**：实体 PDA、微信真机与生产验收未做，不以本记录替代。

## 8. 批次映射与合并状态

- 本批按派发合同命名为 **P1-2**，交付 `P1_2_OWNER_FILTER_SPEC` §2 的页面过滤与 §12 的契约消费；计划表 `IMPLEMENTATION_PLAN` 中的 P1-3/P1-4 阶段编号与剩余项不变（P1-3 未做、P1-4 的盘点/按层部分未做）。
- **已合并 master**：merge `f860510`（代码 HEAD `5226d0d` + 验收文档/测试），`origin/master` 同步 `f860510`；合并与推送按用户授权执行，本记录不表示生产验收。
- 合并后文档/知识库收尾在分支 `codex/multi-owner-p1-2-closeout`（只改 `docs/`、`.dsh/`），不写产品代码、不再次合并 master。
- 本记录与 `P1_1_ACCEPTANCE.md` 分开：P1-1 记录迁移 032 与货主底座；本批不新增迁移，最高仍 032。

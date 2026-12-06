# P3-0a/b 库存真实性实现验收记录（P3_0_ACCEPTANCE）

> 状态：**已按用户授权以 `--no-ff` 合并 master：merge `8eee934`（parents `d76cc12` + `614b2b2`），代码 HEAD `614b2b2`，origin/master 同步 `8eee934`**；合并后收尾在 `codex/p3-0-closeout`（仅 docs/.dsh）。分支原 `codex/inventory-asof`（起点 `master@d76cc12`）；代码提交 `ccc7f61`（039 + 归属日写入/回填）→ `722c249`（截止库存 API/导出/待确认）→ `7e54b49`（Web 截止日查询抽屉）→ 收尾 `a5071e3` + `614b2b2`（L3 R10）；t4 独立验证与评审 **verdict=pass**；t5 收口（本记录/台账/`.dsh`/L3）。
> 规格：本批为 P3-0 第一阶段，设计基线见 `.local/inventory-asof-design.md`（用户 2026-11-30 确认方向与排期）；实现口径登记在 [DECISION_LOG.md](../../DECISION_LOG.md)「P3-0a/b 库存真实性」；`REPORT_SPEC` §11.3、`DOMAIN_RULES` §2/§2.3 与 `STOCK_PAGE_SPEC` 追加口径。
> 口径优先级：`AGENTS.md` → `DOMAIN_RULES.md` → `REPORT_SPEC` / `STOCK_PAGE_SPEC` → 本记录。

## 1. 本批理解（开工前结论）

- **只做「流水业务日期 + 截止库存 + 待确认清单」**：039 给 `stock_journal` 加 `effective_date`（业务日期，含当天 23:59:59.999）与 `effective_date_source`（业务日期/操作日/推算标记）并回填；所有库存写入路径在写流水时同步归属日；日期更正只移动对应确认流水归属日，不改数量、单据头与流水条数；新增只读 `GET /stock/as-of` 与 XLSX/CSV 导出，按业务日期汇总已入账流水、标记负数、附待确认入/出库清单。
- **必须守住**：库存数量、`stock` 当前值、单据头、审计事实一律不变（039 只加派生列）；扫码不参与库存；截止口径按业务日期，不按确认/入账时间；负数不隐藏；待确认不计入汇总；界面/导出不出现内部编码或 UUID；与现有库存列表/报表默认口径隔离；不写样本库 `maozhi_dev_sample`；实现批不合并 master。
- **明确不做**：P3-0c 撤销/更正「记到哪天」与日期更正统一策略（含 F1 边界）；P3-0d 月度关账/快照/重述；P3-0e 异常包台账、粗位置/包装特征、循环盘点；P2-6 商品/批次导入；B9 打印；任何多用户/权限改造。

## 2. 交付清单

| # | 内容 | 主要文件 |
| ---: | --- | --- |
| 1 | **迁移 039**：`stock_journal` 加 `effective_date DATE NOT NULL`、`effective_date_source VARCHAR(16) NOT NULL`（CHECK `business_date/operation/created_at`，无默认值）与索引 `journal_effective_cell(effective_date,warehouse_code,owner_code,product_code)`；回填入库确认=入库单有效业务日期（有日期更正取最新）、出库确认=发货批次 `business_date`（同单日期更正优先，无批次回退出库单）、撤销/调整/盘点/`stock.correct`=操作上海日、历史来源=`source_row_json.create_time` 优先否则 `created_at` 上海日并标记 `created_at`；派生列允许 down、再 up 同口径回填（含更正链） | `apps/api/migrations/039_stock_journal_effective_date.{up,down}.sql`、`apps/api/src/db/migrate.ts` |
| 2 | **写入路径**：`inventory/effective-date.ts` 统一求归属日（确认类=单据/批次日期，其余=操作日；确认类缺业务日期回退 `created_at` 并标记）；`posting.ts`、`stocktake-posting.ts`、`discovery-posting.ts` 写 `effective_date(_source)`；`date-corrections/create.ts` 只把该单据 confirm 流水移到最新有效业务日期（审计 after 增 `journalEffectiveDate/journalRows`）；`seed-history.ts` 历史样本按 `create_time` 上海日标记推算 | `apps/api/src/features/inventory/{effective-date,posting,stocktake-posting,discovery-posting}.ts`、`features/date-corrections/create.ts`、`apps/api/src/db/seed-history.ts` |
| 3 | **契约**：`stock-as-of.ts`（查询/导出参数、行/待确认/响应 schema、`STOCK_AS_OF_DATE_CUTOFF='T23:59:59.999+08:00'`、待确认上限 200、中文导出表头与文案） | `packages/contracts/src/stock-as-of.ts`、`packages/contracts/src/index.ts` |
| 4 | **截止库存 API**：`GET /api/v1/stock/as-of`（Web 渠道）只读 `stock_journal.effective_date<=date`（含当天）、`source_del_flag=0`、商品 `inventory_eligible=1`，按仓/货主/商品 SUM 包数与整数克，不读 `stock`；净额为零的格不返回；`rows[].negative` + `negativeRows`；待确认入库（`posting_state=pending`）/出库（`open/partially_shipped`）按有效业务日期过滤、出库待发量复用 `outbound-actual` 口径、每类≤200 且给 `total/truncated`、行给 `businessDate/effectiveBusinessDate`；筛选 `warehouse/product` 编码或名称包含、`owner` 显式货主码（未知 422）；未来日期 422 `STOCK_AS_OF_FUTURE`、非法日历日 422 | `apps/api/src/features/stock/{as-of,as-of-controller,as-of-router,as-of-openapi}.ts`、`apps/api/src/routes.ts`、`apps/api/src/openapi.ts` |
| 5 | **导出**：`GET /api/v1/stock/as-of/export?format=xlsx|csv`（缺省 xlsx）直接附件下载；中文表头 仓库/货主/商品/包数/吨数/截止日/数据提示，只写名称与业务数量（不含仓库/货主/商品编码、Key、UUID），负数行标「负库存，需核对」，附合计行；超 `WEB_EXPORT_MAX_ROWS` 422 | `apps/api/src/features/stock/as-of-export.ts`、`apps/api/src/features/web-exports/csv-writer.ts` |
| 6 | **Web**：库存概览页头「截止日查询」只读抽屉（不新增路由/侧栏）；默认截止今天并自动查询；快捷截止日今天/上月末/本月末（本月末未来时禁用并提示，日期选择器禁未来）；仓库/货主/商品筛选仅点「查询」提交；汇总表（仅名称与包/吨）+ 合计行 + `negativeRows>0` 警示与行内标记；待确认入/出库两张表（单号/有效日期/仓库/货主/包吨、出库待发量、`truncated` 提示、注明不计入汇总）；XLSX/CSV 导出直链与抽屉内中文失败原因；1440/1280 无整页横滚 | `apps/web/src/features/stock/as-of-*.tsx`、`use-as-of*.ts`、`as-of-*.ts`、`features/stock/workspace.tsx`、`tests/e2e/stock-as-of.spec.ts`、`tests/e2e/impact-map.json` |
| 7 | **测试与生成物**：API 新增 `inventory-effective-date(.test/-migration.test)`、`stock-as-of.test`；E2E 新增 `stock-as-of.spec.ts`（4 例，1440/1280 截图）；`npm run openapi` 重生成 `docs/api`；`docs/.dsh` 同步 | `apps/api/tests/{inventory-effective-date,inventory-effective-date-migration,stock-as-of}.test.ts`、`tests/e2e/{stock-as-of.spec.ts,stock-as-of-fixtures.ts}`、`docs/api/*`、`.dsh/*` |

## 3. 039 与截止口径（本批定稿）

- **归属日语义**：`effective_date` 是库存变化归属的上海自然日；确认/入账时间不参与归期。「11/30 入库、12/1 确认」仍算 11/30；截止 11/30 含当天 23:59:59.999（`DATE` 比较天然含当天），截止 11/29 不含。
- **写入规则**：入库确认=入库单有效业务日期（有日期更正取最新更正后日期）；出库确认=本次发货批次 `business_date`（部分发货可跨天；同单存在日期更正时取最新更正日期，无批次回退单据日期）；撤销/调整/盘点/数量更正=操作上海日；确认类缺业务日期（历史/无法判定）与历史流水回退 `created_at` 上海日并标 `effective_date_source='created_at'`；历史来源行优先旧系统 `source_row_json.create_time`。
- **日期更正**：只移动该单据 `confirm` 流水的 `effective_date`，**不改数量、不改单据头/发货记录、不新增或删除流水**（旧「日期更正不写库存流水」仍成立；新派生列例外）；撤销/更正/调整/盘点流水保留各自操作日。`REPORT_SPEC` §11.3 已登记。
- **截止库存**：只读已入账流水，不读 `stock` 当前值；`source_del_flag=0`、`inventory_eligible=1`、`effective_date<=date`；按仓/货主/商品 SUM 包/吨（整数克），净额为零的格不返回；负库存不隐藏并标记。
- **待确认**：入库 `posting_state='pending' AND status='pending'`；出库 `open/partially_shipped`；按有效业务日期（未入账单无日期更正，等于 `business_date`）`<=` 截止日；出库「待发量」是**当前**实发/更正口径下的未发量，不是截止日时点余额（低优先边界，`AUDIT_FINDINGS` AF-P3-0-3）；每类最多 200 条并给总数/截断标记，数量不计入上方汇总。
- **隔离**：新增端点与抽屉不改变现有库存列表、库龄、待发/可发与四类报表的默认口径；`stock` 表与当前库存数值零变化。
- **已知边界（F1，归 P3-0c）**：「出库日期更正后继续发货」的**运行时**新批次流水取发货批次日期，而 039 回填/down-up 再迁移对同单所有 `outbound.confirm` 流水取「最新日期更正优先」；实测同时段 `live=[2026-11-10,2026-11-10,2026-11-25]`、回填后 `=[2026-11-10,2026-11-10,2026-11-10]`。仅影响派生归属日，不影响包/吨、`stock`、单据与审计；本批不扩代码、不改 039 回填条件，由 P3-0c 统一定「记到哪天」时一并处理（`AUDIT_FINDINGS` AF-P3-0-1）。**2026-12-01 已由 P3-0c 关闭（`a7f08ff`）：运行时改为最新日期更正优先，039 未改；见 [P3_0C_ACCEPTANCE.md](../.././archive/acceptance/P3_0C_ACCEPTANCE.md) §3。**

## 4. 验证证据

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查/构建 | `npm run build` | **exit 0**（严格 typecheck + Umi 生产构建；t2/t3/t4 各跑一次） |
| L0 静态预检 | `npm run check:preflight` | **exit 0**（文案扫描 0 命中、设计 token 新增 0、裸 DOM title 0；t3/t4） |
| 契约文档 | `npm run openapi` | 已重生成且与实现同步（t4 复核 `git status --no-diff`）；新增 `/stock/as-of`、`/stock/as-of/export` |
| 039 迁移与回填 | `npx tsx --test apps/api/tests/inventory-effective-date-migration.test.ts` | **2/2 pass**：空库 up/down/再迁移（两列 NOT NULL、source 无默认、索引四列）；12 行回填场景（确认/出库/无批次/撤销/调整/盘点/更正/日期更正链/历史 JSON/created_at 跨日）；down 后 up 回放一致、`stock` 与流水合计不变 |
| 归属日写入 | `npx tsx --test apps/api/tests/inventory-effective-date.test.ts` | **3/3 pass**：跨月入库/出库确认、撤销不回改原确认日、调整/盘点=操作日、`stock` 前后一致 |
| 截止库存 API/导出 | `npx tsx --test apps/api/tests/stock-as-of.test.ts` | **4/4 pass**：截止/负数/待确认/筛选、未来与非法日期 422、撤销/调整/盘点归期、XLSX+CSV 中文表头/合计/负数提示/不含内部标识、HTTP 401/422/附件 |
| 日期更正同步 | `apps/api/tests/date-correction.test.ts` | **4/4 pass**（两方向）：除 `effective_date(_source)` 外全列、`stock`、流水条数、报表与单据头不变 |
| 迁移演练（t4 独立） | `.local/t4-verify/verify.mts`、`outbound-correction.mts` | **11/11 PASS**：结构/索引、23:59:59 晚确认、撤销、日期更正、待确认、调整/盘点、逐业务日「流水前缀和=截止库存」、负数、导出、零写入、down/up 再迁移；F1 口径分歧已复现（仅派生归属日） |
| API 定向回归 | 全量 `npm run test` 含 039/截止/日期更正/自定义字段迁移序号等 | 见下 L3 行 |
| 新增 E2E | `npx playwright test tests/e2e/stock-as-of.spec.ts` | **4/4 pass**（t4 在最终代码复跑；1440/1280 断言无整页横滚，截图 `.local/evidence/p3-0b-stock-as-of-{1440,1280}.png`） |
| 相关 E2E（t3/t4） | 12 个 spec | **34/34 pass**（stock-as-of / stock-movements / stock-pending / stock-source / stock-adjustment / inventory-posting / numbering / report-derived / date-corrections / multiple-shipments / shipment-corrections / web-exports） |
| **完整 `npm run test`（L3，t5）** | `npm run test` | **791/791 pass，exit 0（29m02s，1742375 ms）**；含 API（039/归属日/截止库存/日期更正/自定义字段迁移序号等）+ 小程序 + 设计 token / 文案 / impact-map 单测；日志 `.local/evidence/p3-0-l3-test.log` |
| **完整 `npm run test:e2e`（L3，t5）** | `npm run test:e2e` | **R10 全绿：主套件 391 passed（45.7m）+ 目录套件 20 passed（4.8m），exit 0，无失败/无 retry/flaky=0**；日志 `.local/evidence/p3-0-l3-e2e-3.log`。前两次同命令均 **390 passed + 1 failed**（未用 retries）：第一次 `stock-as-of.spec.ts:116`（FL-10 owner 选择 helper 时序，已修并 repeat5 20/20）；第二次既有 `reports-charts.spec.ts:56` turnover（FL-11，非本批 039/截止库存路径，按队长不修；R10 未复现）；台账 FL-10/FL-11 |

- 证据：`.local/evidence/p3-0a-*`、`.local/evidence/p3-0b-*`、`.local/evidence/p3-0-l3-test.log`、`.local/e2e-artifacts/`（均不进 Git）；`.local/t4-verify/` 为 t4 一次性验证脚本（gitignore）。
- **未写开发样本库** `maozhi_dev_sample`；迁移、回填、E2E 全部使用独立临时库。

## 5. 证据边界

- **代码完成**：是（合并前分支 `codex/inventory-asof`，代码 HEAD `614b2b2`；合并后 master `8eee934`，合并后收尾仅 docs/.dsh）。
- **构建通过**：是（`npm run build` / `check:preflight` exit 0）。
- **本地库演练**：是（039 up/down/再迁移、回填与日期更正链、截止查询/导出均在独立临时库执行）。
- **浏览器验收**：是（本地临时库 + Playwright；1440/1280 截图与无整页横滚断言）；**不等于**实体设备/生产验收。
- **完整 `npm run test` / 完整 `npm run test:e2e`**：见 §4（t5 各跑一次）；t4 与 t3 的定向证据不能替代 L3。最终代码（a5071e3，仅 docs/.dsh + `tests/e2e/owner-filter-helpers.ts`）上 L3 完整 test **791/791**、完整 E2E **主 391 + 目录 20，exit 0、无 retry**。
- **完整 E2E 失败历史（如实登记）**：R9 两次全量均 **390 passed + 1 failed**（无 retries）：第一次 `stock-as-of.spec.ts:101`（FL-10：owner 选择 helper 在动画期间点 option 偶发不落选），隔离/压测复现（单跑 20/20、并发 19/20、旧点选法 4/30），修 `chooseOwner` 为「输入名称+Enter+等待已选标签」后调用方 5 spec 26/26、`stock-as-of` repeat5 **20/20**；第二次失败为既有 `reports-charts.spec.ts:56` turnover（FL-11：抓到页面初始默认区间请求，非本批报表/039 路径），按队长要求未扩面、未改该 spec，**R10 全量复跑未复现**并以 **391+20 全绿**通过。首两次失败未用 retries 刷绿，均在 `E2E_FLAKE_LEDGER` 留证（FL-10 已关闭、**FL-11 仍 OPEN**）。
- **L3 通过 ≠ FL-11 解决**：R10 只是本次全量未复现既有 `reports-charts` turnover 时序 flake；该 spec 未修复、未纳入本批改动，后续 L3/回归仍可能复现，按开放项跟踪（见 `E2E_FLAKE_LEDGER` FL-11）。
- **已合并 master**：2026-12-01 已按用户授权以 `--no-ff` 合并：merge `8eee934`（parents `d76cc12` + `614b2b2`），代码 HEAD `614b2b2`，origin/master 同步 `8eee934`；合并后收尾在 `codex/p3-0-closeout`（仅 docs/.dsh）。预览库/样本库迁移不在本批自动执行（F3，合并后处理）。

## 6. 未做与后续

- **未做（范围外）**：P3-0c 撤销/更正记到哪天、日期更正统一模式（含 F1 边界）；P3-0d 月度关账/快照/重述；P3-0e 异常包台账、粗位置/包装特征、循环盘点；P2-6 导入；B9 打印；多用户/权限；不写样本库；不合并 master。
- **后续（t4 非阻塞，见 §7 与 `AUDIT_FINDINGS`）**：F1 归 P3-0c；F4 待确认双日期字段属预防字段（未入账单不可更正，当前无真实场景）；F5 待发量为当前值非截止日余额；F6 商品筛选命中多商品单据时按单据合计展示；F7 导出 422/待确认 truncated 分支无夹具测试（100k 行不可达）；F8 Web 导出 `revokeObjectURL` 时机；F9 历史行名称/资格取当前主数据（历史审计局限）。
- **F3（运维）**：常驻预览库 `maozhi_preview_ee33f6c8441a55c0` 仅到 038，`.local/fixed-preview.mts` 启动断言全部迁移已应用；用当前 HEAD 重启预览前须先应用 039（需用户确认），合并后处理。

## 7. t4 发现与处理（verdict=pass，无阻断）

| # | 级别 | 观察 | 处理 |
| --- | --- | --- | --- |
| F1 | medium（边界） | 出库日期更正后继续发货：运行时新批次流水取批次日期，039 回填/down-up 取「最新日期更正优先」，同单归属日不一致（仅派生列，不影响数量/库存/单据/审计） | **不扩代码、不改 039 回填条件**：记入本记录 §3、`AUDIT_FINDINGS` AF-P3-0-1、`DECISION_LOG` 与 `REPORT_SPEC` §11.3，归 **P3-0c** 统一定「记到哪天」 |
| F2 | medium（文档） | `DECISION_LOG`/`REPORT_SPEC` §11/`STOCK_PAGE_SPEC`/`PRODUCT_MASTER`/`IMPLEMENTATION_PLAN`/验收/`.dsh` 未同步 | **本记录 + 上述文档一次性补齐**（t5） |
| F3 | medium（运维） | 预览库仅到 038、`.local/fixed-preview.mts` 启动断言失败；`maozhi_dev_sample` 为旧 schema，不是预览库 | **合并后处理**：由队长/用户确认后对预览库应用 039 并重建重启 5174/4311；本批不执行 |
| F4 | low | 待确认行 `effectiveBusinessDate` 对未入账单恒等于 `businessDate`（日期更正只允许已入账），双日期字段属预防/防伪 | 记 `AUDIT_FINDINGS` AF-P3-0-2；P3-0c 支持未入账业务日期修改时补真实用例 |
| F5 | low | 待确认出库「待发量」是当前未发量，不是截止日余额 | 记 AF-P3-0-3；界面已有「不计入上方汇总」提示，规格 §3 注明 |
| F6 | low | 商品筛选命中多商品单据时，待确认行包/吨为整单合计 | 记 AF-P3-0-4；表头/提示按单据合计（规格 §3） |
| F7 | low | 导出超 `WEB_EXPORT_MAX_ROWS` 422 与待确认 `truncated`（>200）分支无夹具测试 | 记 AF-P3-0-5；100k 行实际不可达，规格记为不可达防线，不伪造"已验证" |
| F8 | low | Web 导出 `link.click()` 后立即 `URL.revokeObjectURL` | 记 AF-P3-0-6；Chromium E2E 正常，可选加固 |
| F9 | low | 截止行名称/资格取当前主数据（商品改名/停用会影响历史显示） | 记 AF-P3-0-7；规格 §3 记录该边界 |
| F10 | low（E2E 测试） | L3 主套件首跑 `stock-as-of.spec.ts:101` 失败：`chooseOwner` 在下拉打开动画期间点 option 偶发不落选（URL 缺 owner），非产品逻辑缺陷 | **测试修复（本批范围）**：`chooseOwner` 改为输入名称+Enter 并等待已选标签；调用方 5 spec 26/26、`stock-as-of` repeat5 20/20；登记 `E2E_FLAKE_LEDGER` FL-10 并关闭 |
| F11 | low（E2E，非本批） | R9 第二次全量 `reports-charts.spec.ts:56` turnover 失败：抓到的 `fromDay=2025-11-01` 是页面初始默认区间请求，而非缩短后的 `2026-04-01`（既有 spec 等待/交互时序，未改报表与图表代码） | **按队长不扩面、本批不修**：登记 FL-11（开放跟踪）；不提交 `report-chart-helpers.ts`/`reports-charts.spec.ts` 改动；R10 全量 E2E **未复现**（391+20 全绿），合并前如再遇按既有 flake 由队长/用户判定 |

## 8. 修订记录

- 2026-12-01：新建本记录（P3-0a/b 收口）。分支 `codex/inventory-asof`（起点 `master@d76cc12`），实现链 `ccc7f61` → `722c249` → `7e54b49`；t4 独立验证与评审 **verdict=pass**（无阻断，F1/F2/F3 medium、F4–F9 low）；t5 收口（本记录/`PRODUCT_MASTER`/`IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`/`DECISION_LOG`/`REPORT_SPEC` §11.3/`DOMAIN_RULES`/`STOCK_PAGE_SPEC`/`.dsh`/L3）。L3：完整 test **791/791**；完整 E2E 前两次均 390+1 failed（FL-10 已修/关闭，FL-11 既有 spec 非本批、R10 未复现），第三次（R10）**主套件 391 + 目录套件 20 全绿、exit 0、无 retry**。**未合并 master**；不写样本库；预览库迁移留合并后处理。
- 2026-12-01：**合并后收尾**（`codex/p3-0-closeout`，仅 docs/.dsh）。已按用户授权以 `--no-ff` 合并 master：merge `8eee934`（parents `d76cc12` + `614b2b2`），代码 HEAD `614b2b2`，origin/master 同步 `8eee934`；本记录/`IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`/`DECISION_LOG`/`PRODUCT_MASTER`/`.dsh` 状态改为「已合并」并写入 merge/HEAD/同步事实。保留 R9 两次 390/1、R10 391+20、FL-10 已关闭、**FL-11 仍 OPEN**；明确 **L3 通过 ≠ FL-11 解决**。合并后仅文档改动，未再跑完整 test/E2E（沿用合并前 `614b2b2` 的 L3 证据）；不写代码、不合并 master、不写样本库。

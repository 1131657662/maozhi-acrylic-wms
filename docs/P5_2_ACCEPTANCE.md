# P5-2 验收：跨月余量与货主对账单

> 批次：P5-2（[P5 交接登记](P5_HANDOVER_REGISTER.md) §2 顺序 5）；分支 `codex/p5-2-owner-statements`（起点 `master@1f923f4d`），worktree `.local/p5-2-work`。
> 依据：[P5_2_SPEC.md](P5_2_SPEC.md)、[P5_2_DESIGN.md](P5_2_DESIGN.md)、`DECISION_LOG` P52-1…15、[P5_1_ACCEPTANCE.md](P5_1_ACCEPTANCE.md)（模板）、T5 独立验证、T6/T7 独立评审、T21/T23 复审与 T8 L3 收口。
> 边界：区分**代码完成 / 构建通过 / L3 单测 / L3 E2E / 预览库只读核对 / 生产与实体设备验收**；本文件只覆盖前 5 项与本地合成库。**已合并 master `47a837a7`（2026-12-07，--no-ff）并 push；docs 治理合并 `6d06ac6c`；054 已获用户批准应用预览（2026-12-07）；生产与实体设备未验收。**

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p5-2-owner-statements` / `.local/p5-2-work`（主工作区仍为他批 WIP，未切换/未 stash/未覆盖） |
| 起点 | `master@1f923f4d` |
| 产品代码 SHA | **`bfd5e1b2`**（T20 修复 T6 findings；父 `78961e4b` 为 T22 Web 修复；R2/R3 均未改产品代码） |
| L3 SHA | **R1 `bfd5e1b2`（未通过，FL-17）；R2 `aa3bdf23`（T25 仅测试夹具修复，未通过，FL-18）；R3 `c53d3057`（T27 仅测试夹具修复，产品仍 `bfd5e1b2`；通过）**。完整 `npm run test` / `npm run test:e2e` 各一次/轮，见 §3 |
| 收口 docs SHA | `69ae3b79`（T24 补登 T21-BE-2）+ T8 docs `fb81501d`/`de451ff5`/`eae0b782`/`8195b29a`/`94815dcc` + 本次 closeout docs（仅 docs；不改变产品 SHA） |
| 迁移 | **054**（`054_p52_owner_statements`）：5 张表 `monthly_statement_documents` / `monthly_statements`（版本）/ `monthly_statement_lines` / `monthly_statement_changes` / `outbound_trip_date_corrections`；不改库存键/桶键/`stock_journal` 结构/既有报表默认口径/`StockBalance`；down 有数据拒绝；旧库 409 `SCHEMA_NOT_MIGRATED` |
| 预览 054 | **已应用（2026-12-07，用户批准）**：`schema_migrations` 54 条、`054_p52_owner_statements=applied`、5 张 054 表存在；登录后 `GET /api/v1/statements` **200**；库存指纹 126/4637/1393.1562 前后一致，未写业务数据 |
| 合并 / 推送 | **已合并 master `47a837a7`（2026-12-07，--no-ff）并 push；docs 治理合并 `6d06ac6c`**；合并经用户明确批准（§5 结论③） |

### 1.1 提交链（`1f923f4d..HEAD`）

| 提交 | 内容 |
|---|---|
| `8c0c78e4` | t1 规格/设计/5 项口径 + requirements 门禁（仅 docs） |
| `f856b47b` / `11ff7451` | T9/T10 团队测试预算与防重跑治理（仅 docs） |
| `49eb7fa8` | t2 054 五表 + 月单取数/生成/版本/快照重印 API/契约/审计/OpenAPI |
| `d7da196a` | t3 趟级业务日期更正（单趟隔离、多趟整单 422、关账 409/重开）+ 硬关账 `unposted`/`carryover` 分类 |
| `396ae17a` | t4 Web：`/statements` 唯一侧栏入口（详情隐藏）、列表/详情/版本链/原版快照重印、趟次更正抽屉、会计期间分类 UI |
| `66953a86` | T19 路由/侧栏计数文档修正（32/12/18/5） |
| `78961e4b` | T22 修复 T7 Web findings（打印态/rowKey/文案/表头） |
| `bfd5e1b2` | T20 修复 T6 findings（旧库 mirror、并发生成 409、OpenAPI、skipped、盘点守卫、同日 422） |
| `69ae3b79` | T24 补登 T21-BE-2 文档（同日 422/盘点守卫/批量 skipped；仅 docs） |
| `aa3bdf23` | T25 修复 FL-17 测试隔离（仅 `tests/e2e/p5-2-owner-statements.spec.ts` +12/−1：专用 `periodBack(24)` + `backdateConfirmed`；未改产品/API/关账口径） |
| `c53d3057` | T27 修复 FL-18 夹具月份（仅同 spec +4/−3：`periodBack(24)` → `periodBack(14)=2025-10`，晚于 period-close 的 16–20 月快照；未改产品/API/关账口径） |
| `47a837a7` | 用户批准后 P5-2 `--no-ff` 合并 master（parents `1f923f4d` + `94815dcc`）并 push |
| `6d06ac6c` | docs governance 归档合并（125 归档/0 候选/删除 0） |

### 1.2 交付内容

- **API**：`GET /statements`（月单列表）、`GET /statements/:id`（详情/版本链/快照）、`POST /statements/generate`（原版/更正版，admin）、`POST /statements/:id/print`（快照重印审计）、`GET|POST /outbound/:id/trips/:tripId/date-corrections`（趟级更正）；整单日期更正路径在 ≥2 趟时 422 `TRIP_LEVEL_DATE_CORRECTION_REQUIRED`，单趟兼容；会计期间关账响应拆 `pending.unposted`（阻断）与 `pending.carryover`（只提示）。
- **Web**：报表分析组新增 `/statements` 一个侧栏入口（报表分析由 4 项→5 项），`/statements/:id` 隐藏；列表/详情/版本链/原版快照重印/更正版差额；出库详情「更正本趟业务日期」抽屉；会计期间 `unposted`/`carryover` 分类；admin 可写、operator 只读（403 中文提示）；无报表中心、无页内 tabs。
- **计数**：`routes.ts` 32 条 path / 12 条 `hideInMenu`；侧栏 18 项；报表分析 5 项（T19 与 T4/T7 只读核对一致）。
- **数据合同**：业务月 = 有效业务日所在上海自然月；跨月余量留原单；v1 原版不可变、vN 更正版完整重算 + 差额；原版重印按落库快照、不联当前主数据；停用货主历史月单可查、新生成/更正 422 `OWNER_INACTIVE`；月单生成/重印/更正不写库存/流水。

## 2. 验收结果（A1–A9 + A10 入库辅助）

> 来源：T5 独立验证（L2，产品代码 `396ae17a`，验证 HEAD `66953a86`；`.local/evidence/p5-2-t5-*.log`、`.local/p5-2-test-ledger.md` T5 段）；T20 修复后由 T21 复审与 T8 L3 覆盖回归。

| # | 验收点 | 结果 | 证据 |
|---|---|---|---|
| A1 | 11 月通知 100 包、已确认实发 96 包、余 4 包 12 月提 | **通过** | 11 月 v1=96 包/28.8000 吨；4 包不出现在 11 月且原单保留余量；取消 4 包后 `outbound_line_closures.cancelled_packages=4`；重复生成 `unchanged`；`unposted=0`、`carryover=0` |
| A2 | 同货主同月出库多趟/多客户/多商品批次 | **通过** | 逐趟逐行列示，合计只含已确认实发；H大 12 月 4 包/1.2000 吨、第 2 趟、业务日 2026-12-05，流水归属日同步 12-05 |
| A3 | 生成 v1 后更正一趟业务日期（11 月→12 月） | **通过** | 11 月保持 96（`unchanged`）；12 月 v1=4 包/1.2000 吨；版本链与原版不变 |
| A4 | 单趟出库单更正业务日期 | **通过** | 只改该趟日期与该趟确认流水 `effective_date`；其他趟/车号/数量/客户不变；v1=70（40+30 两趟）保持 70 |
| A5 | 多趟出库单调用整单日期更正 | **通过** | 422 `TRIP_LEVEL_DATE_CORRECTION_REQUIRED`、零写入；指纹零变化；单趟兼容路径保留 |
| A6 | 原版重印 | **通过** | 重印仍「合成货主 / 腈纶原料 · 合成样本」；后续停止/改名/更正不影响 v1 快照 |
| A7 | 停用货主查询历史月单 | **通过** | 列表（显式筛选）/详情/版本链/重印 200；生成/更正 422 `OWNER_INACTIVE`；重新启用可继续 |
| A8 | 关账月存在待确认入库/活动趟/待归行/未关闭会话 | **通过** | 2026-10 四类 `unposted` 合计 6 项 → 关账 422 `ACCOUNTING_PERIOD_HAS_PENDING`、零写入；补齐后放行 |
| A9 | 关账月只有 `open`/`partially_shipped` 余量待提 | **通过** | 2026-11 仅 `carryover`（1 单/4 包）→ 关账 200、快照 v1；期间详情显示 `carryover` 提示；operator 生成/趟级更正 403、读取 200 |
| A10 | 入库辅助：同货主同月一笔已确认入库 | **通过** | 入库事实 10 + 更正 -1 = 9、未归属 1；待确认入库不计入；与出库合计并列不抵销 |

补充覆盖：幂等/版本冲突/空月/无有效业务日 `unattributed`、旧库 409、并发生成一 200 一 409 `STATEMENT_BUSY`、批量停用/无数据货主 `skipped`、同日更正值 422 `TRIP_DATE_UNCHANGED`、盘点暂停仓库 409 `WAREHOUSE_STOCKTAKE_PAUSED`；生成/重印/趟级更正/关账前后库存/桶/流水/发货/单据指纹零变化（趟级更正仅 `stock_journal.effective_date` 变化）。FL-17/FL-18 均为 E2E 测试数据/共享状态问题（§3），不改变本批 A1–A10 验收结论与产品口径。

## 3. L3 证据

> 纪律：同一 SHA、同一条件（`retries=0`、默认 worker 与临时库口径）只跑一次；主套件与目录套件分别执行、分别记录、分别判定。本批共 **3 次常规 L3**（第 3 次经队长批准，为本批最后一次常规 L3）：
> - **R1 @ `bfd5e1b2`**：完整单测 993/993；主套件 455/456（FL-17 `p5-2-owner-statements.spec.ts:350`）；目录 20/20。
> - **R2 @ `aa3bdf23`**（T25 仅测试修复，产品仍 `bfd5e1b2`）：完整单测 993/993；主套件 455/456（FL-18 `period-close.spec.ts:161`）；目录 20/20。FL-17 用例在 R2 已通过。
> - **R3 @ `c53d3057`**（T27 仅测试修复，产品仍 `bfd5e1b2`）：完整单测 993/993；主套件 **456/456 全绿**；目录 **20/20**；汇总 `ok=true`、exit 0。
> 三轮均在 L3 开始前干净树（T5 两个未跟踪 independent 测试临时移出、未提交）执行；运行期间仅有他人 docs-only 提交，产品/测试字节未变（R2 测试字节由 `aa3bdf23`、R3 由 `c53d3057` 固定）。

### 3.1 完整单测

| 项 | 结果 |
|---|---|
| 命令 / SHA | `npm run test` / R1 `bfd5e1b2`；R2 `aa3bdf23`；R3 `c53d3057` |
| 结果 | R1 **993/993 pass，fail=0，exit 0；3,150,009 ms**；R2 **993/993 pass，fail=0，exit 0；3,118,851 ms**；R3 **993/993 pass，fail=0，exit 0；3,138,081 ms（约 52 分）** |
| 日志 | `.local/evidence/p5-2-t8-l3-test-bfd5e1b2.log`、`p5-2-t8-l3r2-test-aa3bdf23.log`、`p5-2-t8-l3r3-test-c53d3057.log`、`p5-2-t8-l3r3-test-summary.txt` |

### 3.2 完整 E2E

| 套件 | 结果 | 证据 |
|---|---|---|
| 主套件（API 4313 / Web 5176） | R1 **455/456，flaky=0，exit 1；55.3 min（3,318,726 ms）**；R2 **455/456，flaky=0，exit 1；53.6 min（3,215,755 ms）**；**R3 456/456 passed，failed=0，flaky=0，exit 0；53.6 min（3,214,651 ms）** | `.local/e2e-artifacts/suites/main.log`；冻结 `.local/evidence/p5-2-t8-l3-e2e-r1/`（R1）、`.local/evidence/p5-2-t8-l3r2-e2e/`（R2）、`.local/evidence/p5-2-t8-l3r3-e2e/`（R3） |
| 目录套件（API 4312 / Web 5175） | R1 **20/20，5.8 min（348,870 ms）**；R2 **20/20，5.6 min（334,618 ms）**；**R3 20/20 passed，failed=0，flaky=0，exit 0；5.5 min（331,479 ms）** | `.local/e2e-artifacts/suites/catalog.log`、`catalog.json`；冻结同目录 |
| 汇总 | R1/R2 `ok=false`、exit 1；**R3 `ok=true`、exit 0（主/目录均通过，分别判定）** | `.local/e2e-artifacts/suites/summary.json`；R3 冻结副本 `.local/evidence/p5-2-t8-l3r3-e2e/summary.json` |

**L3 R1 失败项（FL-17，已在 R2 修复并验证）**：`p5-2-owner-statements.spec.ts:350`（断言 `:405`）关闭 `periodBack(3)=2026-09` 时实得 422 `ACCOUNTING_PERIOD_HAS_PENDING`，因 `business-date.spec` 在共享库留下 2026-09 待确认入库 `RK-20260905-001`；关账守卫正确，归测试/共享状态。T25 `aa3bdf23` 改用专用 `periodBack(24)=2024-12` + `backdateConfirmed`，目标 spec **6/6**、失败用例 `--repeat-each=5` **5/5**；R2 主套件该用例通过。台账 FL-17（按队长要求随批次 L3 未转绿保持 OPEN）。

**L3 R2 失败项（FL-18，已在 R3 修复并验证）**：`period-close.spec.ts:161`（断言 `:181`）关闭 `monthsBack(19)=2025-05` 后断言关账记录含「合成仓库 2 包 / 0.6050 吨」，实得 v1 快照 **「合成仓库 -28 包 / -8.3950 吨」**。根因：关账快照按 `effective_date <= 期末` 累积全部库存流水，P5-2 夹具改到 2024-12 后其已确认出库流水（净 -30 包）落在 2025-05 期末之前，被计入 period-close 的全局仓库合计；period-close 断言假设合计只含自身 seed 的 2 包。**快照口径按设计正确，非产品缺陷**；归 **测试/共享状态**。确定性复现：`p5-2-owner-statements.spec.ts` → `period-close.spec.ts` 顺序单跑 **10 passed / 1 failed**（同一 -28 值），`period-close.spec.ts` 单独 **5/5 pass**。T27 `c53d3057` 将 P5-2 专用月份改为 `periodBack(14)=2025-10`（晚于 period-close 的 16–20 月快照），p5-2 6/6、period-close 5/5、顺序 **11/11 × 2 = 22/22**；R3 主套件 period-close 用例通过。台账见 `E2E_FLAKE_LEDGER` FL-18 / R28/R29。

**L3 R3 结果（通过）**：`c53d3057` 上主套件 **456/456 passed、failed=0、flaky=0、exit 0**（53.6 min），目录套件 **20/20 passed、exit 0**（5.5 min），汇总 `ok=true`、exit 0；完整单测 **993/993**。同 SHA 同条件仅此一次，未用重试；L3 期间无产品/测试字节变化（产品仍 `bfd5e1b2`，测试由 `c53d3057` 固定）。

### 3.3 L0 / 构建 / 契约

| 项 | 结果 |
|---|---|
| `npm run check:preflight` | R3 SHA `c53d3057` **exit 0**（禁用词 0、新增 token 0、裸 DOM title 0）；日志 `.local/evidence/p5-2-t8-l3r3-preflight-c53d3057.log`（R2 日志亦保留） |
| `npm run build` | R3 SHA `c53d3057` **exit 0**（typecheck + Web 生产构建；仅 caniuse-lite 过期提示）；日志 `.local/evidence/p5-2-t8-l3r3-build-c53d3057.log` |
| `npm run openapi` | T20 已重生成并提交 `docs/api/openapi.json`/`ENDPOINTS.md`，T21 用纯函数逐字比对一致 |

### 3.4 预览核对（054 已应用）

- 5174 Web / 4311 API 已在产品树 `94815dcc` 上重新构建并原端口重启（脚本 `.local/fixed-preview-054.mts`，只读核对；未改业务数据）；预览 headers `X-Preview-Branch=codex/p5-2-owner-statements`、`X-Preview-Head=94815dcc`、`X-Preview-Dirty=false`。
- **054 已应用**：`schema_migrations` 54 条、`054_p52_owner_statements=applied`、5 张 054 表存在；登录后 `GET /api/v1/statements` **200**（不再是 409）；`/api/v1/health` 200、`/statements` 页面 200。
- 预览库 `maozhi_preview_ee33f6c8441a55c0` 业务指纹 **stock_aggregate 126 行/4637 包/1393.1562 吨、stock_legacy 1、stock_buckets 0、stock_journal 846、outbound_shipments 8、inbound_receipts 121、outbound_orders 422、accounting_periods 0、outbound_trips 8**；054 应用前后一致，未写样本/生产库、未改业务数据。
- 证据：`.local/evidence/p5-2-preview-054.log`、`.local/p5-2-t8-preview-check.json`、`.local/p5-2-t8-preview-db-before/after.json`。

## 4. 低风险残留（不阻断）

| ID | 内容 | 处理 |
|---|---|---|
| T21-BE-1 | `generate.ts` 在 `GET_LOCK` 前执行 `loadStatementOwner`（一致性读先建 read view），与锁后 `FOR UPDATE` 混用；极窄窗口可能 404/500 而非 409 | 零写入、无脏数据；不阻断；可在后续批次把该读移到锁后 |
| T21-BE-3 | 趟级更正新增的盘点守卫调用点无独立回归用例 | 低风险测试覆盖缺口；盘点守卫与既有整单更正一致 |
| W-2-T | `pending-documents` 同单 2 条待归行 rowKey 多行回归用例缺失 | 组合 rowKey 已修；补例建议留后续 |
| A4 长单分页 | 打印媒体在 1440 截图核对，A4 长单分页未演练 | 正式样张归 B9 打印模板 |
| T21-BE-2 | 同日 422/盘点守卫/批量 skipped 未落规格与台账 | **已由 T24 `69ae3b79` 补登** `P5_2_SPEC` §11.1/§11.2、`P5_2_DESIGN` §6.2/§8、`DECISION_LOG` P52-15 |
| FL-17 | P5-2 用例关账月被 `business-date.spec` 2026-09 待确认入库占用（R1 主套件唯一失败） | **已关闭**：修复 `aa3bdf23`（专用月份 + `backdateConfirmed`），spec 6/6、repeat5 5/5，R2/R3 该用例通过；R3 全绿 + 证据齐备，符合关闭标准 |
| FL-18 | `period-close` 断言关账快照「合成仓库」全局合计只含自身 2 包；P5-2 的 2024-12 流水在 2025-05 期末之前被累积，合计 -28 包（R2 主套件唯一失败） | **已关闭**：修复 `c53d3057`（`periodBack(14)=2025-10`），p5-2 6/6、period-close 5/5、顺序 22/22，R3 全绿；证据齐备 |
| periodBack(14) 偏移 | T27 用相对偏移 14 个月作 P5-2 专用月份；未来若新增 14 月偏移或 2025-10 固定夹具可能再次重叠 | 当前全 E2E 唯一占用；后续新增 spec 前须重核并登记 |
| period-close 全局合计 | period-close 断言仍为仓库全局合计；若未来其他 spec 在 2025-04..2025-08 写入库存流水，仍可能污染该断言 | 本次仅修复已知 P5-2 污染源；后续新增历史月份夹具时须避开其 16–20 月窗口或改为限定本 spec 商品 |

## 5. 三个结论（分离）

1. **L3 是否通过**：**通过（R3 @ `c53d3057`）**。完整单测 **993/993**；E2E 主套件 **456/456 passed、failed=0、flaky=0、exit 0**，目录 **20/20、exit 0**，汇总 `ok=true`；`retries=0`，未用重试刷绿、未重跑同 SHA 全量。R1/R2 的失败历史见 §3。
2. **失败 / flaky 是否可归因、是否关闭**：FL-17 已归因测试/共享状态，修复 `aa3bdf23`（spec 6/6、repeat5 5/5，R2/R3 用例通过），**已关闭**；FL-18 已归因测试/共享状态，修复 `c53d3057`（p5-2 6/6、period-close 5/5、顺序 22/22），**已关闭**。关闭依据为 R3 全绿 + 各自隔离/repeat5/顺序证据；FL-09/11/13/14 未复现但按台账保持 OPEN。
3. **是否可合并**：**已合并 master `47a837a7`（--no-ff）并 push；docs 治理合并 `6d06ac6c`；054 已应用预览**（用户明确批准）。L3 通过 ≠ 既有 flaky 已全部关闭 ≠ 生产验收；生产/实体设备未验收。

## 6. 边界与后续

- **明确不做（本批）**：计费/单价/费用、B9 积木正式模板/自动发送、按趟重开/改车号/改数量、PDA/微信小程序、历史单据迁移、多租户/RBAC/审批、报表中心/页内 tabs、库存键/桶键/`stock_journal`/既有报表默认口径/`StockBalance` 改动、跨月余量预占或结转调整表。
- **生产/实体设备未验收**：本文件只覆盖本地合成库与 L3 自动化证据，不等于生产验收，不得写成已上线。
- PDA / 微信小程序冻结、B9 积木冻结；本批未改端侧页面/队列/协议。P5-3 待启动。
- 不改库存键/桶键/`stock_journal`/既有报表默认口径/`StockBalance`；月单只读事实，不写库存流水。
- 054 已应用预览（2026-12-07，用户批准），**未应用生产**；生产应用前需另行批准并按迁移演练记录。
- 下一批：**P5-3**（货主能力档案与独立条码目录，P5-2 已合并，待启动）；其后 P9 报表分析等按批次表。

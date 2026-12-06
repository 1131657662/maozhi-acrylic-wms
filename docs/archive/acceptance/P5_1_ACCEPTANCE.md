# P5-1 验收：趟次、改货与余量

> 批次：P5-1（[P5 交接登记](../../P5_HANDOVER_REGISTER.md) 顺序 4）；分支 `codex/p5-1-trips-plan-changes`（起点 `master@1db3ffb2`）；**已合并 master `335a2178`（--no-ff）并 push，053 已应用预览**；生产/实体设备未验收。
> 依据：[P5_1_SPEC.md](../../P5_1_SPEC.md)、[P5_1_DESIGN.md](../design/P5_1_DESIGN.md)、`DECISION_LOG` P51-1…P51-15、[P5_0_ACCEPTANCE.md](../acceptance/./P5_0_ACCEPTANCE.md)。
> 边界：区分**代码完成 / 单测 L3 / E2E L3 / 预览应用 / 生产验收**；本文件只覆盖前 3 项与本地合成库验证。

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p5-1-trips-plan-changes` / `.local/p5-1-work` |
| 起点 | `master@1db3ffb2` |
| 代码 SHA（产品） | `8d720c17`（t14 文档收口；代码 `773dab5`） |
| L3 SHA | **`bf8f9d1`（产品代码同 `8d720c17` + 仅 E2E/旧测试期望修复）** |
| 迁移 | 仅 **053**：7 张表 + 发货/会话/扫码事实/计划行关联列；本批无 054/055 |
| 合并 | **master `335a2178`**（parents `1db3ffb2` + `72edf44`，`merge: P5-1 trips, plan changes and line remainder`；origin/master 同步） |
| 预览 053 | **已应用预览** `maozhi_preview_ee33f6c8441a55c0`：7 张 P5-1 表、`outbound_trips=8`；库存指纹 **126 行/4637 包/1393.1562 吨**、legacy 1、journal 846、bucket 0，与合并前一致 |
| 实现范围 | 多趟/换车/同车多收货方、计划取消/新增规格/加量减量、逐行结束待发、006 待归行/正式加行、趟次 chip 批量摘要；Web+API，PDA/小程序冻结 |
| 明确不做 | 月单/跨月/按趟更正（P5-2）、独立条码目录（P5-3）、库存键/桶键/流水/报表口径、在途/预占、历史单据迁移、多租户/RBAC/审批、新侧栏/路由、生产/样本库写入 |

预览指纹为只读核对（`fixed-preview.json`）：`schema_migrations` 已应用 `053_p51_trips_plan_changes`；7 张 P5-1 表存在；`outbound_trips=8`；`stock_aggregate=126/4637/1393.1562`、`stock_legacy=1`、`stock_journal=846`、`stock_buckets=0`。未写入生产/样本库。

### 1.1 提交链

| 提交 | 内容 |
|---|---|
| `41f3aaa` | t1 规格/设计/决策与交接（仅 docs） |
| `fbab12f` / `2e644f5` / `6521e69` | t2 053、趟次/确认/发货读模型、作业会话/扫码关联与测试 |
| `3eadf91` / `83077b2` | t3 计划变更、结束行、006 待归行与 OpenAPI |
| `f56b54e` | t4 Web 趟次/改计划/待归行/确认 |
| `942f635` / `bef34f2` | t7 修 t5 1–6 API findings |
| `0cfdf33f` | t8 Web 有效已发/趟次提示/换车历史 |
| `c1e3968` / `53bf886` | t13 批量趟次摘要 API |
| `7d4547e` / `caef80e` | t10 named lock 深度/工作台计数/clientKey |
| `773dab5` / `8d720c1` | t14 跨单 clientKey/活动趟计数/F4-lite |
| `59898294` | t11/t8 Web 列表 chip、工作台 O10 与文案收口 |
| `3933fbc` | t6 L3 R1 旧 `scan.test` 跨单期望修复（仅测试；产品代码同 `8d720c17`） |
| `57c4486` | t6 验收 R1 记录（仅 docs） |
| `68c5bc3` | t6 E2E R2 测试隔离修复（条码 claim/趟次变更断言/首屏滚动） |
| `bf8f9d1` | t6 E2E R3 日期控件提交修复（仅测试） |
| `72edf44` | t6 收口验收/台账/.dsh（仅 docs/.dsh） |
| **`335a2178`** | **--no-ff 合并 master（parents `1db3ffb2` + `72edf44`）** |
| closeout | `codex/p5-1-closeout`：合并后 docs/.dsh 收尾（本文件 053 应用/预览指纹） |

## 2. 验收结果

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| P51-A1 | 一张四行通知分两趟提货 | **通过** | `p5-1-trips` 两趟独立 trip_id；P5-1 E2E A1/A2/A3 两趟车号/数量/历史 |
| P51-A2 | 空车离场后换新车号 | **通过** | 原趟 `cancelled` + 新趟 `loading` 新号；`p5-1-trips`/`p5-1-fix`/E2E；库存/流水零变化 |
| P51-A3 | 第 1 趟确认后换车发第 2 趟 | **通过** | 已确认趟次不变；两趟各自车号/日期/数量；E2E A1/A2/A3 |
| P51-A4 | 同车送两个收货方 | **通过** | 两单独立 trip/确认；同货主同包跨单单胜一 409；`p5-1-trips`/`p5-1-fix3` |
| P51-A5 | 仓管员取消 A、C 两行余量 | **通过** | `p5-1-plan` 结束两行、B/D 可继续；库存/流水零变化；E2E A5/A7 |
| P51-A6 | 仓管员结束最后一行剩余 | **通过** | operator 409 `SHORT_CLOSE_ADMIN_REQUIRED`；admin 短关逐行证据；E2E A5/A6 |
| P51-A7 | 保留款加量/减量 | **通过** | 待发按新计划重算；已确认趟次不变；低于已发/已装 422；`p5-1-plan`/`p5-1-fix` |
| P51-A8 | 新增 006 正式行并归入待归行后确认 | **通过** | 只扣 006；003 不变；待归行保留来源；`p5-1-plan`/E2E A8/A9 |
| P51-A9 | 006 未进正式计划直接确认 | **通过** | 422 `PENDING_ITEMS_UNASSIGNED`/`LINE_NOT_IN_PLAN`，零写入；`p5-1-plan`/E2E |
| P51-A10 | 已装 10 包 2.8 吨、计划 4 包 3 吨 | **通过** | 多包/少吨分别显示，可按实际确认或继续加装；P5-0 四态 + P5-1 读模型 |
| P51-A11 | 某行已装实重未知、其余齐全 | **通过** | 整趟 `weight_pending` 保存成功、确认 422、补齐后一次确认；`p5-1-trips` |
| P51-A12 | 第一趟旧记录迟到/另投 | **通过** | 迟到事实归原单原趟，不增加第二趟/另一单；`p5-1-trips` |
| P51-A13 | 已撤回项按原 UUID/正文重传 | **通过** | 仍撤回、不恢复、不重复计数；P4-1/P5-0 回归 + P5-1 复用 |
| P51-A14 | 两台设备同包并发登记 | **通过** | work item/scan/pending 并发均一胜一 409，active=1；`p5-1-fix`/`p5-1-fix2`/`p5-1-fix3`，重复 3 次 |
| P51-A15 | 仓管员/管理员越权调用 | **通过** | operator 整单短关/撤销/更正 403，结束最后一行 409；`account-role-matrix`/`p5-1-plan` |
| P51-A16 | 未应用 053 的旧库 | **通过** | 新接口 409 `SCHEMA_NOT_MIGRATED`；旧扫码/含条码作业项/确认/短关/更正不 500；`p5-1-migration`/`p5-1-fix` |
| P51-A17 | 计划变更/结束行/待归行的库存副作用 | **通过** | 聚合/桶/流水/库存指纹零变化；仅 Web 确认写库存；`p5-1-plan`/`p5-1-trips`/E2E 零副作用断言 |
| P51-A18 | 并发改计划/开趟 | **通过** | 同一 revision 只一个成功；幂等重试返回首次；单活动趟唯一键；`p5-1-migration`/`p5-1-trips` |

## 3. L3 证据

> 待完整 `npm run test` 与 `npm run test:e2e` 完成后填写；主套件与目录套件分别记录、分别判定。

### 3.1 完整单测

| 项 | 结果 |
|---|---|
| 命令 / SHA | `npm run test` / `3933fbc`（产品代码 `8d720c17`；后续 `68c5bc3`/`bf8f9d1` 仅改 E2E 测试） |
| 结果 | **978/978 pass，exit 0；用时 3,119,076 ms（约 52 分钟）** |
| 日志 | `.local/evidence/p5-1-t6/npm-test-r2.log` |

### 3.2 完整 E2E

| 套件 | 结果 | 日志 |
|---|---|---|
| 主套件（4313/5176） | **449/449 pass，failed=0，flaky=0，exit 0；3267.4s** | `.local/evidence/p5-1-t6/e2e-main-r4.log` / `e2e-report-r4.json` |
| 目录套件（4312/5175） | **20/20 pass，failed=0，flaky=0，exit 0；327.7s** | `.local/evidence/p5-1-t6/e2e-catalog-r4.log` / `e2e-catalog-r4.json` |

### 3.3 L0 / 构建

| 项 | 结果 |
|---|---|
| `npm run check:preflight` | **exit 0**（typecheck + 文案 0 新增禁用词 + token 新增 0 + 裸 title 0） |
| `npm run build` | **exit 0**（API/Web 严格类型 + Web 构建） |
| `npm run openapi` | **exit 0，无 diff** |

### 3.4 首轮 L3 失败与修复（R1）

- R1 完整单测（SHA `1c2e7ff2`，产品代码 `8d720c17`）**977/978 pass**；唯一失败 `apps/api/tests/scan.test.ts::B4g 同单条码重复拒绝，跨计划各自保留记录`。根因是**旧 P5-0 测试期望**：同货主同条码跨单在 P5-1 改为 `PACKAGE_ALREADY_COUNTED` 409（P51-A4/O8），测试仍期待 `DEMO-002` 跨单成功并保留 2 条事实。
- 分类：**测试/旧期望**，非产品缺陷；修复提交 `3933fbc` 仅改该测试期望为跨单 409 且事实数 1，产品代码未改。日志 `.local/evidence/p5-1-t6/npm-test-r1.log`。
- E2E 首次尝试与完整单测并发运行，B6i-4 resize 性能用例在 12 核机器上超时；该轮因**并发负载污染**中止，不计入 L3；已保留 `.local/evidence/p5-1-t6/e2e-main-contaminated.log`，完整 E2E 在单测结束后单独重跑。

### 3.5 E2E R2 失败与测试隔离修复

- R2（`3933fbc`，单测结束后单独运行）：主套件 **443 passed / 6 failed / 0 flaky**，目录套件 **20/20**；日志 `.local/evidence/p5-1-t6/e2e-main-r2.log`、`e2e-report-r2.json`。
- 6 个失败均为**测试夹具/旧首屏假设**，不是 P5-1 产品写链缺陷：
  1. `p5-1-trips-plan` 计划变更断言查询未按 `order_id` 过滤，读到其他 spec 的 decrease 行；补 `outbound_plan_change_lines -> outbound_plan_changes` 归属过滤。
  2. `outbound-work-list` 两条用例复用 `DEMO-032-31` 等固定条码；P5-1 跨单同包守卫按设计返回 409。测试文件增加 beforeAll/afterEach 清理 active 作业项/待归行/扫码事实，避免临时 claim 污染后续 spec。
  3. `outbound.spec` 的 DEMO-001 扫码被前置 work-list 临时 claim 占用；由同一清理修复。
  4. `outbound-detail-c` 依赖“实际明细首行在第一屏”，P5-1 新增趟次/行余量区后不再成立；测试先 `scrollIntoViewIfNeeded` 再核对首行与确认条，布局本身有 t4/t15 1440/1280 截图。
  5. `reports-charts` 日期区间用例在隔离单跑与受影响 spec 合跑均通过，R2 失败按共享状态/时序残留处理；R3 全量复跑确认。
- 修复提交 `68c5bc3`（仅测试）；修复后受影响 5 个 spec 合跑 **29/29 passed**。E2E R3 在单测结束、无并发负载条件下单独重跑。

### 3.6 E2E R3 剩余 1 个日期控件竞态

- R3（`68c5bc3`）：主套件 **448 passed / 1 failed / 0 flaky**，目录套件 **20/20**；唯一失败 `reports-charts.spec.ts:56` turnover 缩短日期。
- 证据截图显示开始日期仍为默认 `2025-11-01`、结束日期已改为 `2026-04-06`，即 AntD RangePicker 第一次 fill 未提交；隔离/受影响合跑均通过。
- 分类：**测试时序/共享状态**，非 P5-1 产品代码。修复 `bf8f9d1`：`setReportRange` 两次 fill 后 `Escape` 提交并断言开始/结束输入值，再点击查询；`--repeat-each=3` **6/6 passed**。
- 日志 `.local/evidence/p5-1-t6/e2e-main-r3.log` / `e2e-report-r3.json`。
- **R4 全量重跑通过**：主套件 449/449、目录 20/20、failed=0、flaky=0、exit 0；证据 `.local/evidence/p5-1-t6/e2e-main-r4.log`、`e2e-report-r4.json`、`e2e-summary-r4.json`、`e2e-api-r4.log`。

## 4. 低风险残留

| ID | 内容 | 处理 |
|---|---|---|
| P5-1-R1 | 工作台 stale 组：`remaining=0`、无 activeTrip、`scan_closed_at` 旧时，`stale.count=0` 但 Web 可见 stale item（`useOutboundO10` 只过滤 outbound） | 非 activeTrip 验收范围；L3 前不阻断；后续 Web 收口 |
| P5-1-R2 | 工作台 top-N 之外 active zero 单 count 有、items 无 | 已声明 top-N 边界；API count 按全量 |
| P5-1-R3 | `assertTripOpen` 前移后 legacy/closed 错误码优先级变化 | 低；均为非 2xx 且零写入 |

## 5. 边界与后续

- **已合并 master `335a2178` 并 push；053 已应用预览**；生产/实体设备仍未验收，不得写成已验收。
- PDA/小程序冻结：未改页面/队列/协议；只保证旧报文兼容。
- P5-2（月单/跨月/按趟更正/重印）与 P5-3（货主能力/独立条码目录）不在本批。
- **一致性更正（2026-12-06）**：本文件 §1/§1.1 已记录 **053 已应用本地预览库** `maozhi_preview_ee33f6c8441a55c0`（只读核对 7 张表、`outbound_trips=8`、库存指纹 126/4637/1393.1562 等），与本条原「预览库应用均未做」矛盾；以 §1/§1.1 的预览应用事实为准，本条改为：**生产/实体设备未验收；预览库已应用 053 仅是本地合成库核对，不等于生产验收、不等于可合并授权**。

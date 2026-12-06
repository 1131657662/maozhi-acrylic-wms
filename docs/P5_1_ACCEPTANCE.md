# P5-1 验收：趟次、改货与余量

> 批次：P5-1（[P5 交接登记](P5_HANDOVER_REGISTER.md) 顺序 4）；分支 `codex/p5-1-trips-plan-changes`（起点 `master@1db3ffb2`）；本批**不合并 master、不应用预览/样本库**。
> 依据：[P5_1_SPEC.md](P5_1_SPEC.md)、[P5_1_DESIGN.md](P5_1_DESIGN.md)、`DECISION_LOG` P51-1…P51-15、[P5_0_ACCEPTANCE.md](P5_0_ACCEPTANCE.md)。
> 边界：区分**代码完成 / 单测 L3 / E2E L3 / 预览应用 / 生产验收**；本文件只覆盖前 3 项与本地合成库验证。

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支 / worktree | `codex/p5-1-trips-plan-changes` / `.local/p5-1-work` |
| 起点 | `master@1db3ffb2` |
| 代码 SHA（产品） | `8d720c17`（t14 文档收口；代码 `773dab5`） |
| L3 SHA | **`3933fbc`（产品代码同 `8d720c17` + 旧测试期望修复）** |
| 迁移 | 仅 **053**：7 张表 + 发货/会话/扫码事实/计划行关联列；本批无 054/055 |
| 合并 / 预览 | **未合并 master、未 push；053 未应用预览/样本库** |
| 实现范围 | 多趟/换车/同车多收货方、计划取消/新增规格/加量减量、逐行结束待发、006 待归行/正式加行、趟次 chip 批量摘要；Web+API，PDA/小程序冻结 |
| 明确不做 | 月单/跨月/按趟更正（P5-2）、独立条码目录（P5-3）、库存键/桶键/流水/报表口径、在途/预占、历史单据迁移、多租户/RBAC/审批、新侧栏/路由、生产/样本库写入 |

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
| 命令 / SHA | `npm run test` / `3933fbc` |
| 结果 | **待 R2 完成后填写** |
| 日志 | `.local/evidence/p5-1-t6/npm-test-r2.log` |

### 3.2 完整 E2E

| 套件 | 结果 | 日志 |
|---|---|---|
| 主套件（4313/5176） | **待填** | `.local/e2e-artifacts/suites/main.log` |
| 目录套件（4312/5175） | **待填** | `.local/e2e-artifacts/suites/catalog.log` |

### 3.3 L0 / 构建

| 项 | 结果 |
|---|---|
| `npm run check:preflight` | **待填** |
| `npm run build` | **待填** |

### 3.4 首轮 L3 失败与修复（R1）

- R1 完整单测（SHA `1c2e7ff2`，产品代码 `8d720c17`）**977/978 pass**；唯一失败 `apps/api/tests/scan.test.ts::B4g 同单条码重复拒绝，跨计划各自保留记录`。根因是**旧 P5-0 测试期望**：同货主同条码跨单在 P5-1 改为 `PACKAGE_ALREADY_COUNTED` 409（P51-A4/O8），测试仍期待 `DEMO-002` 跨单成功并保留 2 条事实。
- 分类：**测试/旧期望**，非产品缺陷；修复提交 `3933fbc` 仅改该测试期望为跨单 409 且事实数 1，产品代码未改。日志 `.local/evidence/p5-1-t6/npm-test-r1.log`。
- E2E 首次尝试与完整单测并发运行，B6i-4 resize 性能用例在 12 核机器上超时；该轮因**并发负载污染**中止，不计入 L3；已保留 `.local/evidence/p5-1-t6/e2e-main-contaminated.log`，完整 E2E 在单测结束后单独重跑。

## 4. 低风险残留

| ID | 内容 | 处理 |
|---|---|---|
| P5-1-R1 | 工作台 stale 组：`remaining=0`、无 activeTrip、`scan_closed_at` 旧时，`stale.count=0` 但 Web 可见 stale item（`useOutboundO10` 只过滤 outbound） | 非 activeTrip 验收范围；L3 前不阻断；后续 Web 收口 |
| P5-1-R2 | 工作台 top-N 之外 active zero 单 count 有、items 无 | 已声明 top-N 边界；API count 按全量 |
| P5-1-R3 | `assertTripOpen` 前移后 legacy/closed 错误码优先级变化 | 低；均为非 2xx 且零写入 |

## 5. 边界与后续

- **不合并 master、不 push、不应用预览/样本库**；053 只在隔离测试库演练。
- PDA/小程序冻结：未改页面/队列/协议；只保证旧报文兼容。
- P5-2（月单/跨月/按趟更正/重印）与 P5-3（货主能力/独立条码目录）不在本批。
- 生产/实体设备、预览库应用均未做，不得写成已验收。

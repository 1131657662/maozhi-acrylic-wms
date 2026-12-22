# P3-0d 月度硬关账/重述 — 规格（040 迁移 + 会计期间 API + 关账后写入守卫 + Web 页签）

> 状态：已实现并**按用户授权合并 master**（t1 API/迁移、t2 写入守卫、t3 Web 页签、t6 建单守卫；t4 独立评审 **pass**；验收见 [P3_0D_ACCEPTANCE.md](./archive/acceptance/P3_0D_ACCEPTANCE.md)）。merge `4bf50e0`（parents `c1d5a6e` + `c8cf3f8`），代码 HEAD `c8cf3f8`（产品代码 `5873c2a`），origin/master 同步；合并后收尾在 `codex/p3-0d-closeout`（仅 docs/.dsh）。
> 相关：`DECISION_LOG`「P3-0d 月度硬关账/重述」、`IMPLEMENTATION_PLAN` 批次表、`REPORT_SPEC` §11.3（截止库存）、`DOMAIN_RULES` §2.2。
> **P5-2 修订（2026-12-06，规格口径；实现待 t2/t3）**：待确认分类从「入库 pending + 出库 open/partially_shipped 整单剩余」改为 **`unposted`（阻断） + `carryover`（只提示）**，见 §3/§4/§8 与 `DECISION_LOG` P52-5。关账快照、写入守卫、重开语义不变。

## 1. 范围与本批理解

- 做：迁移 **040**（`accounting_periods` + 关账快照头/行）；关账/重开 API；期间列表/当前月/详情/快照摘要；契约、OpenAPI 与定向 API 测试（t1）。所有新增/移动 `stock_journal.effective_date` 的入口在关账月 409 `PERIOD_CLOSED`（t2，见 §5）；入库/出库建单与改业务日期同样拦（t6，见 §5）。Web 在系统维护页新增「会计期间」页签（t3，见 §8）。
- 不做：P2-6 导入、P3-0e 异常包/循环盘点；RBAC/多用户（当前单用户）；不改 `stock`/`stock_journal`/入出库单据的字段与数量语义；不写样本库；不新增侧栏/路由（Web 只加页签）。
- 起点：`master@c1d5a6e`，分支 `codex/inventory-period-close`。

## 2. 数据模型（040_accounting_periods）

| 表 | 关键列 | 说明 |
|---|---|---|
| `accounting_periods` | `period CHAR(7)` PK、`status`、`closed_at/by`、`reopened_at/by`、`reopen_reason`、`version`、`created_at/updated_at` | 一个 `YYYY-MM` 一行；`status ∈ {open,closed}`；`version` = 成功关账次数 = 最新快照版本，重开不回退 |
| `accounting_period_snapshots` | `id` PK、`period` FK、`snapshot_version`、`snapshot_at`、`closed_at/by`、`line_count`、`total_packages`、`total_weight_tonnes` | 每次成功关账一行，`UNIQUE(period,snapshot_version)`；只增不改 |
| `accounting_period_snapshot_lines` | `snapshot_id` FK、`warehouse_code`、`owner_code`、`product_code`、`packages`、`weight_tonnes` | 关账时按仓/货主/商品冻结的包吨；零余额行不落行；允许负数（与截止库存口径一致）；不设基础资料外键，历史快照不被主数据变更影响 |

约束：`period` 必须匹配 `YYYY-MM`；关账态必须同时有 `closed_at`、`closed_by` 与 `version>=1`；`reopen_reason` 非空串；`snapshot_version>0`。
回退：`migrate.ts` 把三张表列为 `guardedTables`，**有数据先拒绝**（关账/重开是审计证据，不静默丢弃）。

## 3. 判定口径

- **有效业务日**：与 P3-0b 截止库存、P3-0c 日期更正一致 —— 最新 `document_date_corrections.after_date` > 单据 `business_date`。没有有效业务日的历史/种子行无法归月，不参与 `unposted`/`carryover` 判定（与截止库存待确认清单同口径）。**【R1 生效注记（R1-05/R1-06）：本条旧定义仅适用于历史整单日期更正及未涉及趟级事实的关账/截止库存归月；自 R1 起，出库确认、趟/发货/打印新内容、报表/看板/重述/分析、月单/计费查询等涉及趟级事实的有效业务日必须按 F02 同源趟级口径：最新趟级更正 > 仅 `outbound_trips.closed_at <= dc.created_at` 的当时已确认趟的历史整单兼容 > `outbound_trips.business_date` > 本次发货/订单回退；整单更正不再作为趟级事实首选。F03 关账库存查询按 R1-07（全部层用快照、单层自动按流水重算并标注、单层显式关账 422+切换入口、不新增分层快照）。旧定义保留为历史，不自动改历史数据/R1-05 的只读差异清单仍适用。】**
- **`unposted`（本月已发生待入账，阻断关账）**（关账前统计该月有效业务日）：
  - 待确认入库：`inbound_receipts.source_del_flag=0` 且 `posting_state='pending'` 且 `status='pending'`；
  - 活动趟/趟次草稿：`outbound_trips.status IN ('loading','weight_pending')`，归月日 = `COALESCE(trip.business_date, 开趟上海日期)`；
  - 待归行：`outbound_pending_items.status='pending'`，归月日取所属趟的上述日期；
  - 未关闭作业会话：`outbound_work_sessions.status='open'`，归月日 = 会话创建上海日期；
  - 四类都必须落在 `期间首日…期间末日`；任一类 >0 即阻断，分项计数/列单号，不合并成「待确认出库」一个数字。
- **`carryover`（余量待提，只提示、不阻断）**：`outbound_orders.source_del_flag=0` 且 `status IN ('open','partially_shipped')`、剩余待发 >0，且该单**未被任一 `unposted` 类别命中**（按单去重）；只进关账提示与审计摘要，不进入 422 条件，不改快照。
- **关账快照**：同事务内按 `stock_journal.effective_date <= 期间末日` 聚合 `(warehouse_code,owner_code,product_code)` 的包/吨净额，只算可入账商品、零余额行不落行、负数保留。等价于「截止期间末日的截止库存」，**不是**当前 `stock` 值；因此补录次月流水不会改变旧版本快照。
- **当前月**：上海自然月（`Asia/Shanghai`）。允许关当前月（只要 `unposted.total=0`，`carryover` 不影响）；禁止关未来月（422）。合法月范围 2000-01…2100-12。

## 4. API（均 Web 同源 Cookie 会话；`requireChannel('web')`）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/accounting-periods?limit=24` | `current` + `items[]`：当前月往前的月份 ∪ 已落库期间，倒序；每项含状态、关账版本、**`unpostedCount`（阻断）与 `carryoverCount`（提示）** |
| GET | `/api/v1/accounting-periods/current` | 上海当前月详情 |
| GET | `/api/v1/accounting-periods/{period}` | 单月详情：状态、`pending.unposted`（四类单号/包吨/会话）与 `pending.carryover`（单数/包吨/摘要）、`snapshots[]` 快照摘要（版本、时间、操作人、行数、合计、按仓汇总） |
| POST | `/api/v1/accounting-periods/{period}/close` | 关账；成功返回详情（含新快照）。需 `Idempotency-Key` |
| POST | `/api/v1/accounting-periods/{period}/reopen` | 重开；body `{reason(2–500字), confirm:true}`。需 `Idempotency-Key` |

错误约定（统一信封）：

| code | 状态 | 场景 / data |
|---|---|---|
| `ACCOUNTING_PERIOD_INVALID` | 422 | 月份非法（含 2026-13、2026-1、超出 2000–2100） |
| `ACCOUNTING_PERIOD_FUTURE` | 422 | 关账晚于上海当前月 |
| `ACCOUNTING_PERIOD_HAS_PENDING` | 422 | `data.pending.unposted` 含 `inbound/outboundTrips/pendingItems/openSessions` 各自的 `items[]`（单号/趟次/包吨/日期）、`total`、`truncated`（每类最多 50 条）；`data.pending.carryover` 同时返回但**不参与 422 条件** |
| `ACCOUNTING_PERIOD_ALREADY_CLOSED` | 409 | 重复关账（换新幂等键）。同键同正文重放返回原结果，不新增快照 |
| `ACCOUNTING_PERIOD_NOT_CLOSED` | 409 | 对开启期间重开（换新幂等键）。同键同正文重放返回原结果 |
| `VALIDATION_ERROR` | 422 | 重开缺原因 / `confirm` 不是 `true` |
| `PERIOD_CLOSED` | 409 | 关账后任何新增/移动该月库存流水的写入入口（t2，见 §5）；`data.period` 给出期间 |

并发与审计：关账/重开在同一事务内先 `lockInventoryWriter`（与库存写者同锁），再校验状态、写快照/状态与 `operation_log`（`accounting-period.close` / `accounting-period.reopen`，`target_kind=accounting-period`、`target_no=YYYY-MM`）。重开清空 `closed_at/by`，保留 `version` 与全部历史快照；再次关账 `version+1` 生成新版本作为重述证据。

#### 4.1 `pending` 响应形状（P5-2 修订）

```ts
type AccountingPeriodPending = {
  unposted: {
    inbound: { count: number; items: PendingInbound[]; truncated: boolean };
    outboundTrips: { count: number; items: PendingTrip[]; truncated: boolean };
    pendingItems: { count: number; items: PendingItem[]; truncated: boolean };
    openSessions: { count: number; items: OpenSession[]; truncated: boolean };
    total: number; // 四类之和；不按单去重
  };
  carryover: { count: number; packages: number; weightGrams: number; items: CarryoverOrder[]; truncated: boolean };
};
```

- `unposted.total > 0` 才 422；`carryover` 无论多少都不阻断。
- 契约、OpenAPI、Web 与测试同批更新；当前只有 Web 消费，不保留旧字段别名。若实现期发现外部消费者，先回写本规格与台账再定兼容层。

## 5. 关账后写入守卫（t2 + t6 已实现）

所有会新增或移动 `stock_journal.effective_date` 的入口，以及入库/出库**建单与改业务日期**入口，在同一事务内先对**目标期间行** `SELECT ... FOR UPDATE`（多期间按升序），再校验 `closed`；已关账一律 **409 `PERIOD_CLOSED`**（`data.period`），零写入（库存/流水/单据/审计业务表均回滚，仅失败尝试表保留）。

| 入口 | 守卫位置 | 说明 |
|---|---|---|
| 入库确认 | `inventory/posting.ts` `postInboundLines` | 覆盖按入账日的归属日 + 行级显式日 |
| 出库确认/发货 | `inventory/posting.ts` `postPreparedInventory`（`postInventory`） | 同左 |
| 撤销（单笔/批量） | 同上（反向流水写入处） | 默认归属日 = 原流水最晚日，落在关账月即 409；**显式日期写进关账月同样 409** |
| 数量更正 | 同上（差额流水写入处） | 同上；显式日期写入开账月允许，只新增差额流水 |
| 日期更正（P3-0c） | `date-corrections/create.ts` + `documentSyncDates` | 同时检查**移出**的旧期间与**移入**的新期间；期间内改到另一天也视为移动旧流水；无变化不拦 |
| **趟级日期更正（P5-2）** | `trips/date-corrections` + 该趟确认流水 | 只移动该趟 `stock_journal.effective_date`；同样检查移出/移入期间，任一关账 409；多趟整单更正 422 不进入本守卫 |
| 库存调整 | 同上（`stock.adjust` 写流水） | 操作日 = 上海今天 |
| 盘点回写（差异 + 盘盈发现） | `inventory/stocktake-posting.ts`、`discovery-posting.ts` | 操作日 = 上海今天 |
| 未入账单据改业务日期（F1 前置） | `business-date/change.ts` | 显式用户日期不得落到关账月（此时尚未产生流水，但会形成关账月工作面） |
| **入库/出库建单（t6）** | `inbound/create.ts`、`outbound/plans.ts` | 解析后的业务日期（显式或默认今天）落在关账月 → 409；在占号/任何 INSERT 之前，**不占号、不落单据**；开放月/默认行为不变 |
| 关账/重开本身 | `accounting-periods/commands.ts`（t1） | 锁同一期间行 + 全局库存写锁，先关账的写入被 409，先写入的计入关账快照 |

并发语义：关账与写入共用 `lockInventoryWriter` 全局锁 + 期间行 `FOR UPDATE`。写入先提交 → 关账统计 pending/快照时能看到它；关账先提交 → 写入看到 `closed` 并 409。因此**关账快照不会漏掉已提交流水，也不会事后被移动**。仅「先查 status 再写」的实现被禁止（存在查完到写之间的窗口）。

## 6. 明确不做与已知边界

- 不做级联重算更晚已关账期间的快照；重开旧月份后，更晚期间的历史快照仍按其原关账时点保留（重述以新版本表达，不做自动重排）。
- 无有效业务日的 `unposted` 单据不参与关账拦截（同 P3-0b 口径）；`carryover` 无有效业务日时也不归月、不提示（不猜测）。
- **`carryover` 不阻断（P5-2）**：`open`/`partially_shipped` 的剩余计划量只作「余量待提」提示，关账按钮保持可用；关账审计 `after_json` 记录 carryover 摘要（单数/包吨），快照/版本口径不变。
- **建单/改日期也拦（t6）**：关账月不能创建待确认入库/出库单，也不能把未入账单据的业务日期改到关账月（409 `PERIOD_CLOSED`，零写入，不占号）；开放月与默认日期行为不变，重开后恢复。确认/发货守卫（t2）保留为防御纵深：t6 后 API 已建不出关账月 pending 单，只有升级前存量数据或直接改库才可能到达。
- 关账快照/关账记录列表的 UI 入口只覆盖最近 24 个月窗口（`GET /accounting-periods?limit=24`）；更早月份的详情 API 仍可访问，UI 入口待 Web 批补（AF-P3-0D-3）。
- 关账月的建单表单未在 Web 端预先禁用，保存时由 API 返回 `PERIOD_CLOSED` 中文原因（AF-P3-0D-4）。
- 不做关账通知、导出、打印、审批流。

## 7. 验证

t1（L2）：

- `npx tsx --test apps/api/tests/accounting-period.test.ts`：3/3（pending 422 数量+单号与零写入、关账/快照 v1、同键重放、重复关 409、列表/当前月、非法月/未来月/未登录 401/PDA 403、空月份零行快照、重开三连 422、重开保留版本与快照、库存/流水不变、次月流水不入旧快照、补单再关 v2/v3 重述、审计 5 条）。**P5-2 起**：关账用例改为 `unposted` 四类分别 422；新增「只有 carryover 时关账 200 + 提示摘要」。
- `npx tsx --test apps/api/tests/accounting-period-migration.test.ts`：040 up/down/up、CHECK 约束、快照版本唯一、孤儿快照行拒绝、有数据拒绝回退。
- 另跑 `npm run build` 与既有审计/截止库存定向测试；完整 test/E2E 与截图归 t4/t5（L3）。

t2（L2）：

- `npx tsx --test apps/api/tests/accounting-period-guard.test.ts`：9/9（确认/发货 409 + 库存指纹不变、撤销默认/显式关账月 409 与显式开账月允许、数量更正同上、日期更正移出/月内/移入 409 零写入 + 重开移动 + 再关快照为空、调整/盘点 409 + 重开允许、未入账改业务日期 409、三组并发：关账 vs 确认/撤销/日期更正）。
- **P5-2 新增定向**：`accounting-period-unposted.test.ts`（活动趟/待补重量、待归行、未关闭作业会话、待确认入库四类分别阻断且零写入；四类同时存在时分类正确；关会话/归行/补齐后关账成功；`carryover` 不阻断、按单去重、`unposted` 优先）；`p5-2-migration.test.ts`（054 up/down/再 up、CHECK、唯一键、down 有数据拒绝、旧库 409）。

t3（L2）：

- `npm run build`（严格类型检查 + Web 构建）与 `npm run check:preflight`（文案/token/悬停提示）均通过。
- `npx playwright test tests/e2e/period-close.spec.ts`：**4/4 passed**（列表与详情空态 + 1440/1280 无横滚；待确认出库拦截关账且不发请求、零写入；关账 v1 → 关账记录 → 重开必填原因与勾选 → 再关账 v2 且保留 v1；关账 409 显示中文冲突原因）。首轮 3/4，失败点是新 spec 对 antd 两字按钮自动插入空格的定位错误（`取 消`），修正 spec 后 4/4，产品代码未因此改动。
- 受影响三 spec 连跑：`npx playwright test tests/e2e/maintenance-restore.spec.ts tests/e2e/maintenance.spec.ts tests/e2e/period-close.spec.ts` **13/13 passed**（Clean 端口下两次一致）。清理 4313/5176 残留 E2E 进程前的两次运行各失败 2 例，按环境项登记 `E2E_FLAKE_LEDGER` FL-12。
- 截图：`.local/evidence/p3-0d-period-close-{1440,1280}.png`（不进 Git）；通过日志 `.local/evidence/p3-0d/e2e-impact.log`。

t6（L2）：

- `npx tsx --test apps/api/tests/accounting-period-create-guard.test.ts`：3/3（入库/出库创建显式关账月 409 + 库存指纹/编号计数不变；默认日期与显式开账月 200；当前月关账后默认创建 409、重开后恢复；入库/出库改业务日期到关账月 409）。
- `accounting-period-guard.test.ts` 9/9：关账月确认/发货场景改用直写模拟 040 前存量数据（API 建单已被 t6 拦住，确认/发货守卫为防御纵深），断言未变。
- L1：`npm run test:e2e:impact -- --paths=apps/api/src/features/inbound/create.ts,apps/api/src/features/outbound/plans.ts` → 26 spec / **79 passed**（8.0m，exit 0）。

## 8. Web（t3 实现口径）

入口：**系统维护页新增「会计期间」页签**（`/maintenance` → 会计期间），不新增侧栏与路由，不改备份/健康页签的默认行为（默认仍为「备份」）。代码在 `apps/web/src/features/accounting-periods/`，挂载点 `features/maintenance/page.tsx`。

| 区域 | 内容 |
|---|---|
| 页签说明 | 关账后该月不能再新增、撤销或更正库存流水；重开需填写原因并二次确认 |
| 月份列表 | `GET /accounting-periods?limit=24`：月份（当前月标「本月」）、状态（开启/已关账）、**待入账数量（`unpostedCount`）与余量待提单数（`carryoverCount`）分列**、关账版本（从未关账显示「—」）、关账时间、操作 |
| 行操作 | 查看（选中并展开期间详情）、关账（开启状态）、重开（已关账） |
| 期间详情 | 状态、关账/重开时间与操作人、重开原因、关账版本；`unposted` 四类分区（待确认入库/活动趟或待补重量/待归行/未关闭作业会话，各含单号、趟次、有效业务日、仓库、货主、包吨、会话次数，含「共 N 条」与截断提示）与空态；`carryover` 提示区（余量待提单数/包吨/单号，明确「不阻断关账」）；关账记录（版本、关账时间、关账人、商品行数、合计包数/吨数、按仓库汇总）与空态 |
| 关账确认 | 弹窗二次确认，说明关账影响并给出本次生成的版本；仅当 `unposted.total>0` 时拦截说明 + 分类单号表，确认按钮禁用且**不发请求**（服务端 422 兜底仍显示中文原因）；只有 `carryover` 时确认按钮可用，并显示「余量留原单，下月实际提走再计」提示 |
| 重开确认 | 弹窗必填原因（2–500 字）+ 勾选「我已确认重开该期间」；未满足时确认禁用；成功后状态回到开启并保留关账记录 |

口径与约束：

- 界面只显示业务中文：状态用 `accountingPeriodStatusLabels`（开启/已关账），不使用「快照」等 `UX_STANDARDS` §11.6 禁用词，关账产物在界面称「关账记录」「关账版本」；不展示内部 ID、月份以外的编码。
- 关账/重开均带 `Idempotency-Key`：同一期间同一动作在会话内复用同一个键，成功后清除；提交期间按钮锁定（同步 ref 加锁 + 确认按钮 loading），双击确认只发一次请求。
- 失败处理：关账 409 显示「该期间已关账，无需重复关账」；重开 409 显示「该期间处于开启状态，没有可重开的关账记录」；422 显示服务端中文原因（待确认单据 / 原因不合规）；其余按统一错误组件显示并提供重试。
- 成功或失败后失效期间列表与详情查询；选中期间保持，关闭月份后仍能看到新版本关账记录。
- 建单页（入库/出库）未预先感知关账月：关账月仍可打开新建表单，保存时由 API 返回 `PERIOD_CLOSED` 中文原因（AF-P3-0D-4，待 UI 批优化）。
- 布局：1440/1280 无整页横向滚动；表格列宽固定、按仓库汇总允许换行；时间按上海时间显示。

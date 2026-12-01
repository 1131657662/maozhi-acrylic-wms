# P3-0d 月度硬关账/重述 — 规格（040 迁移 + 会计期间 API + 关账后写入守卫）

> 状态：实现口径（t1 API/迁移、t2 写入守卫已完成）。Web 归 t3，独立验证/验收/L3 归 t4/t5；本文件定 API、数据模型、判定口径与守卫，不改库存/流水/单据的业务含义。
> 相关：`DECISION_LOG`「P3-0d 月度硬关账/重述」、`IMPLEMENTATION_PLAN` 批次表、`REPORT_SPEC` §11.3（截止库存）、`DOMAIN_RULES` §2.2。

## 1. 范围与本批理解

- 做：迁移 **040**（`accounting_periods` + 关账快照头/行）；关账/重开 API；期间列表/当前月/详情/快照摘要；契约、OpenAPI 与定向 API 测试（t1）。所有新增/移动 `stock_journal.effective_date` 的入口在关账月 409 `PERIOD_CLOSED`（t2，见 §5）。
- 不做：Web 页面（t3）；P2-6 导入、P3-0e 异常包/循环盘点；RBAC/多用户（当前单用户）；不改 `stock`/`stock_journal`/入出库单据的字段与数量语义；不写样本库。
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

- **有效业务日**：与 P3-0b 截止库存、P3-0c 日期更正一致 —— 最新 `document_date_corrections.after_date` > 单据 `business_date`。没有有效业务日的历史/种子行无法归月，不参与 pending 判定（与截止库存待确认清单同口径）。
- **pending 入/出库**（关账前统计该月有效业务日）：
  - 入库：`inbound_receipts.source_del_flag=0` 且 `posting_state='pending'` 且 `status='pending'`；
  - 出库：`outbound_orders.source_del_flag=0` 且 `status IN ('open','partially_shipped')`；
  - 两类都必须 `有效业务日 BETWEEN 期间首日 AND 期间末日`；出库数量取**剩余待发**包吨。
- **关账快照**：同事务内按 `stock_journal.effective_date <= 期间末日` 聚合 `(warehouse_code,owner_code,product_code)` 的包/吨净额，只算可入账商品、零余额行不落行、负数保留。等价于「截止期间末日的截止库存」，**不是**当前 `stock` 值；因此补录次月流水不会改变旧版本快照。
- **当前月**：上海自然月（`Asia/Shanghai`）。允许关当前月（只要无 pending）；禁止关未来月（422）。合法月范围 2000-01…2100-12。

## 4. API（均 Web 同源 Cookie 会话；`requireChannel('web')`）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/accounting-periods?limit=24` | `current` + `items[]`：当前月往前的月份 ∪ 已落库期间，倒序；每项含状态、关账版本、待确认入/出库**数量** |
| GET | `/api/v1/accounting-periods/current` | 上海当前月详情 |
| GET | `/api/v1/accounting-periods/{period}` | 单月详情：状态、待确认**单号/包吨**、`snapshots[]` 快照摘要（版本、时间、操作人、行数、合计、按仓汇总） |
| POST | `/api/v1/accounting-periods/{period}/close` | 关账；成功返回详情（含新快照）。需 `Idempotency-Key` |
| POST | `/api/v1/accounting-periods/{period}/reopen` | 重开；body `{reason(2–500字), confirm:true}`。需 `Idempotency-Key` |

错误约定（统一信封）：

| code | 状态 | 场景 / data |
|---|---|---|
| `ACCOUNTING_PERIOD_INVALID` | 422 | 月份非法（含 2026-13、2026-1、超出 2000–2100） |
| `ACCOUNTING_PERIOD_FUTURE` | 422 | 关账晚于上海当前月 |
| `ACCOUNTING_PERIOD_HAS_PENDING` | 422 | `data.pending` 含 `inbound/outbound.items[].documentNo`、包吨、`total`、`truncated`（每类最多 50 条单号） |
| `ACCOUNTING_PERIOD_ALREADY_CLOSED` | 409 | 重复关账（换新幂等键）。同键同正文重放返回原结果，不新增快照 |
| `ACCOUNTING_PERIOD_NOT_CLOSED` | 409 | 对开启期间重开（换新幂等键）。同键同正文重放返回原结果 |
| `VALIDATION_ERROR` | 422 | 重开缺原因 / `confirm` 不是 `true` |
| `PERIOD_CLOSED` | 409 | 关账后任何新增/移动该月库存流水的写入入口（t2，见 §5）；`data.period` 给出期间 |

并发与审计：关账/重开在同一事务内先 `lockInventoryWriter`（与库存写者同锁），再校验状态、写快照/状态与 `operation_log`（`accounting-period.close` / `accounting-period.reopen`，`target_kind=accounting-period`、`target_no=YYYY-MM`）。重开清空 `closed_at/by`，保留 `version` 与全部历史快照；再次关账 `version+1` 生成新版本作为重述证据。

## 5. 关账后写入守卫（t2 已实现）

所有会新增或移动 `stock_journal.effective_date` 的入口，在同一事务内先对**目标期间行** `SELECT ... FOR UPDATE`（多期间按升序），再校验 `closed`；已关账一律 **409 `PERIOD_CLOSED`**（`data.period`），零写入（库存/流水/单据/审计业务表均回滚，仅失败尝试表保留）。

| 入口 | 守卫位置 | 说明 |
|---|---|---|
| 入库确认 | `inventory/posting.ts` `postInboundLines` | 覆盖按入账日的归属日 + 行级显式日 |
| 出库确认/发货 | `inventory/posting.ts` `postPreparedInventory`（`postInventory`） | 同左 |
| 撤销（单笔/批量） | 同上（反向流水写入处） | 默认归属日 = 原流水最晚日，落在关账月即 409；**显式日期写进关账月同样 409** |
| 数量更正 | 同上（差额流水写入处） | 同上；显式日期写入开账月允许，只新增差额流水 |
| 日期更正（P3-0c） | `date-corrections/create.ts` + `documentSyncDates` | 同时检查**移出**的旧期间与**移入**的新期间；期间内改到另一天也视为移动旧流水；无变化不拦 |
| 库存调整 | 同上（`stock.adjust` 写流水） | 操作日 = 上海今天 |
| 盘点回写（差异 + 盘盈发现） | `inventory/stocktake-posting.ts`、`discovery-posting.ts` | 操作日 = 上海今天 |
| 未入账单据改业务日期（F1 前置） | `business-date/change.ts` | 显式用户日期不得落到关账月（此时尚未产生流水，但会形成关账月工作面） |
| 关账/重开本身 | `accounting-periods/commands.ts`（t1） | 锁同一期间行 + 全局库存写锁，先关账的写入被 409，先写入的计入关账快照 |

并发语义：关账与写入共用 `lockInventoryWriter` 全局锁 + 期间行 `FOR UPDATE`。写入先提交 → 关账统计 pending/快照时能看到它；关账先提交 → 写入看到 `closed` 并 409。因此**关账快照不会漏掉已提交流水，也不会事后被移动**。仅「先查 status 再写」的实现被禁止（存在查完到写之间的窗口）。

## 6. 明确不做与已知边界

- 不做级联重算更晚已关账期间的快照；重开旧月份后，更晚期间的历史快照仍按其原关账时点保留（重述以新版本表达，不做自动重排）。
- 无有效业务日的 pending 单据不参与关账拦截（同 P3-0b 口径）。
- **建单不写流水**：允许在关账月创建待确认入库/出库单（`business_date` 落在该月），确认/发货时由守卫 409；管理员的处理方式是重开后补单或改期。未做「建单即拒绝」以保持「关账管的是入账，不是单据草稿」。
- 不做关账通知、导出、打印、审批流。

## 7. 验证

t1（L2）：

- `npx tsx --test apps/api/tests/accounting-period.test.ts`：3/3（pending 422 数量+单号与零写入、关账/快照 v1、同键重放、重复关 409、列表/当前月、非法月/未来月/未登录 401/PDA 403、空月份零行快照、重开三连 422、重开保留版本与快照、库存/流水不变、次月流水不入旧快照、补单再关 v2/v3 重述、审计 5 条）。
- `npx tsx --test apps/api/tests/accounting-period-migration.test.ts`：040 up/down/up、CHECK 约束、快照版本唯一、孤儿快照行拒绝、有数据拒绝回退。
- 另跑 `npm run build` 与既有审计/截止库存定向测试；完整 test/E2E 与截图归 t4/t5（L3）。

t2（L2）：

- `npx tsx --test apps/api/tests/accounting-period-guard.test.ts`：9/9（确认/发货 409 + 库存指纹不变、撤销默认/显式关账月 409 与显式开账月允许、数量更正同上、日期更正移出/月内/移入 409 零写入 + 重开移动 + 再关快照为空、调整/盘点 409 + 重开允许、未入账改业务日期 409、三组并发：关账 vs 确认/撤销/日期更正）。


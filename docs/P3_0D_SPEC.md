# P3-0d 月度硬关账/重述 — 规格（t1：040 迁移 + 会计期间 API）

> 状态：实现口径（t1）。写入拦截归 t2，Web 归 t3，独立验证/验收/L3 归 t4/t5；本文件只定 API、数据模型与判定口径，不改库存/流水/单据。
> 相关：`DECISION_LOG`「P3-0d 月度硬关账/重述」、`IMPLEMENTATION_PLAN` 批次表、`REPORT_SPEC` §11.3（截止库存）、`DOMAIN_RULES` §2.2。

## 1. 范围与本批理解

- 做：迁移 **040**（`accounting_periods` + 关账快照头/行）；关账/重开 API；期间列表/当前月/详情/快照摘要；契约、OpenAPI 与定向 API 测试。
- 不做：写入拦截（关账后禁止新增/撤销/更正记入该月 → t2）；Web 页面（t3）；P2-6 导入、P3-0e 异常包/循环盘点；RBAC/多用户（当前单用户）；不改 `stock`/`stock_journal`/入出库单据；不写样本库。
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

并发与审计：关账/重开在同一事务内先 `lockInventoryWriter`（与库存写者同锁），再校验状态、写快照/状态与 `operation_log`（`accounting-period.close` / `accounting-period.reopen`，`target_kind=accounting-period`、`target_no=YYYY-MM`）。重开清空 `closed_at/by`，保留 `version` 与全部历史快照；再次关账 `version+1` 生成新版本作为重述证据。

## 5. 明确不做与已知边界

- 不做关账后的写入拦截（t2 负责所有写入/移动入口 409 `PERIOD_CLOSED`）；本批只提供状态与快照。
- 不级联重算更晚已关账期间的快照；重开旧月份后，更晚期间的历史快照仍按其原关账时点保留（重述以新版本表达，不做自动重排）。
- 无有效业务日的 pending 单据不参与拦截（同 P3-0b 口径）；关账前如需兜底，由 t2/运维按单据核对。
- 不做关账通知、导出、打印、审批流。

## 6. 验证（L2，t1）

- `npx tsx --test apps/api/tests/accounting-period.test.ts`：3/3（pending 422 数量+单号与零写入、关账/快照 v1、同键重放、重复关 409、列表/当前月、非法月/未来月/未登录 401/PDA 403、空月份零行快照、重开三连 422、重开保留版本与快照、库存/流水不变、次月流水不入旧快照、补单再关 v2/v3 重述、审计 5 条）。
- `npx tsx --test apps/api/tests/accounting-period-migration.test.ts`：040 up/down/up、CHECK 约束、快照版本唯一、孤儿快照行拒绝、有数据拒绝回退。
- 另跑 `npm run build` 与既有审计/截止库存定向测试；完整 test/E2E 与截图归 t4/t5（L3）。

# 功能：出库作业清单（P4-1，三端共用）

> 代码事实摘要。最后核对：2026-12-02，迁移 **043**；分支 `codex/p4-1-work-list`（起点 `master@c08029a`）`63dc7ad`（t1）→ `28e925c`（t2 Web）→ `a5fa76f`（t4 修 F1–F3）→ 收口 docs `0cd9964`/`274a460`/`d8336b1`；**已按用户批准以 `--no-ff` 合并 master：merge `ee6480f`（parents `c08029a` + `d8336b1`），代码 HEAD `d8336b1`，origin/master 同步；合并后收尾 `codex/p4-1-closeout`（仅 docs/.dsh）**。
> 权威规格：`docs/WEB_UX_SPEC.md` §7.1「首版 P4-1 作业清单」、`docs/DEVICE_ENDPOINT_SPEC.md` §5.1、`docs/DECISION_LOG.md` P4A-1…10；验收 `docs/P4_1_ACCEPTANCE.md`。

## 1. 职责

服务端持久化「本次准备发货」的作业结果：作业会话（出库单 + 作业次）+ 作业项 + 变更事件。Web 在出库详情按商品行登记条码或具体件重、移除任意项、换包、整单保存、重开核对并查看撤回/替换痕迹；PDA/小程序（P4-2）共用同一 API 与清单。

**边界**：作业清单不确认、不扣库存，不写 `stock`/`stock_journal`/`outbound_shipments`，不改 `outbound_orders.revision`；库存只由 Web 人工实发确认（P4-4）改变。发货后（非 `open`、历史来源或已有发货记录）清单只读。

### 1.1 P5-0 归行（2026-12-05）

- 扫码记录/批量 API 增加可选 `lineId`，按原出库明细行绑定；`productCode` 不在本单计划 → 422 `LINE_NOT_IN_PLAN`，行商品不一致 → `LINE_PRODUCT_MISMATCH`，跨货主 → `OWNER_MISMATCH`。
- 作业项 `scanFactId` 分支按 fact 的目录版本映射校验商品/货主；活动条码跨行/跨作业次统一 422 `PACKAGE_ALREADY_COUNTED`（同 `clientKey`/`scanFactId` 重放仍幂等），不再静默改行。
- 清单行契约补 `contractNo/memo` 供同品多行区分；清单仍不写库存/流水。

## 2. 入口

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP（三端） | `GET /api/v1/outbound/:id/work-list` | 当前（或 `?sessionId=` 指定）作业次清单；无会话返回 `session:null` + 单据行 |
| HTTP（三端） | `GET /api/v1/outbound/:id/work-sessions/:sessionId` | 指定作业次快照（重开核对） |
| HTTP（三端） | `POST /api/v1/outbound/:id/work-sessions` | 新建/继续作业次；默认复用当前 open 作业次，`{newAttempt:true}` 关闭当前次并开下一作业次 |
| HTTP（三端） | `POST /api/v1/outbound/:id/work-sessions/:sessionId/items` | 加一个作业项（`Idempotency-Key` 必填） |
| HTTP（三端） | `DELETE .../items/:itemId?reason=` | 撤回作业项，保留原项/操作人/时间/原因 |
| HTTP（三端） | `POST .../items/:itemId/replace` | 换包：同事务原项 `replaced` + 新项 `active` |
| HTTP（三端） | `POST .../save` | 整单保存：带 `version`，多个 add/remove/replace 同事务；409 零写入 |
| Web 页面 | 出库详情内「本次作业清单」区块（不新增路由/侧栏） | `apps/web/src/features/work-list/{panel,lines-table,items-table,history-table,entry-dialog}.tsx` |
| Web 状态 | TanStack Query + 暂存 | `use-work-list.ts`、`use-save-work-list.ts`、`staging.ts` |

写权限：Web 会话需同源（`Origin` + 无 `Authorization`），PDA/小程序用 Bearer；`source` 由登录渠道落库，端侧不伪造。业务角色不额外限制（仓管员可作业）。

## 3. 执行流程

### 3.1 作业次（`features/work-list/commands.ts` `createWorkSession`）

1. 事务 + `lockPlan`（出库单行锁），幂等重放 `work-list.session`。
2. 守卫：出库单存在、`status='open'`、`source_id IS NULL`、无 `outbound_shipments`；否则 409 `PLAN_CLOSED`。
3. 取最新作业次：open 且非 `newAttempt` → 直接复用（重开页面不丢清单）；否则关闭当前 open（事件 `session.closed`）并以 `attempt_no+1` 新建（事件 `session.created` + 审计 `work-list.create`）。
4. 返回整份清单快照；`version` 从 0 开始。

### 3.2 加项（`applyAdd`）

1. 重传识别：按**同一出库单**匹配 `client_key` 或 `scan_fact_id`；同作业次有效 → `duplicate`，已撤回/替换 → `not_active`，其他作业次有效 → 422 `DUPLICATE_BARCODE`（跨次不得重复登记同一实物）。均不新增行。
2. 行必须属于本单（422 `LINE_NOT_IN_ORDER`）；单会话有效项上限 5000。
3. 重量解析：有 `scanFactId` 且服务端已有该事实 → 取事实条码/重量/目录版本（事实已撤销则 `not_active`，不建有效项）；否则有包装条码 → 走已发布目录 `barcodeEntry`（未知 422、商品不符 422）；无条码 → 必须 `unitWeightGrams`（100 克整数倍）+ `pieceCount`。
4. 快照写入：行号 `line_position`（1 起）、货主/名称、商品/型号、批次/批号/等级（取行快照）；`source`=会话渠道、`entry_method`、`sync_status='uploaded'`。
5. 同单据同条码只允许一条有效项（422 `DUPLICATE_BARCODE`，含行号）；写 `item.added` 事件 + 审计 `work-list.add`（barcode/productName/packages/weightGrams）。
6. 会话 `version+1`。

### 3.3 撤回 / 换包（`applyRemove`、`applyReplace`）

- 撤回：仅 `active` 可撤（已撤回重复撤 → `duplicate`，已替换 → 409 `ITEM_NOT_ACTIVE`）；写 `status='revoked'`、`revoke_reason`、`ended_by/ended_at`；事件 `item.revoked` + 审计 `work-list.remove`；`version+1`。
- 换包：原项必须 `active`；新项与原项扫码 UUID 或条码相同 → 422 `WORK_ITEM_UNCHANGED`；同事务先加新项（`replaces_item_id=原项`），再把原项置 `replaced` + `replaced_by_item_id` + `ended_*`；事件 `item.replaced` + 审计 `work-list.replace`（含 reason/productName）。
- 两者都调用 `revokeFact`：若 `scan_fact_id` 命中真实 `scan_facts` 行，写 `revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP(3))`、`revoked_by=COALESCE(revoked_by,?)`（保留首次撤回人，复用既有撤回事实，不另建撤销表）。

### 3.4 整单保存（`saveWorkList`）

1. 事务 + `lockPlan` + `SELECT ... FOR UPDATE` 作业会话；幂等重放 `work-list.save`。
2. 会话 `version` 与请求不一致 → 409 `WORK_LIST_CONFLICT`（`data.version` 为当前版本），零写入。
3. 按顺序执行 add/remove/replace；任一失败整次回滚（版本、项、事件均不变）。全部成功且至少一项 applied → `version+1`、事件 `list.saved`、审计 `work-list.save`。
4. 返回整份清单快照（items 含已撤回/替换项，events 为变更历史，summary 只统计 active）。

### 3.5 读取（`readWorkList`，`store.ts`）

- 一致读：GET 路由用 `db.readSnapshot`（REPEATABLE READ READ ONLY）。
- `order` = 单号/状态/货主/仓库/客户；`lines` = 行号/商品/型号/批次/等级/计量/计划量；`items` = 全部作业项；`events` = 变更历史；`summary` = 有效项数/件数/克重。
- 会话按 `attempt_no` 取最新；`?sessionId=` 指定旧作业次。

## 4. 数据流与表（迁移 043）

| 表 | 用途 | 关键点 |
|---|---|---|
| `outbound_work_sessions` | 作业会话/作业次 | `UNIQUE(order_id,attempt_no)`、`version`（清单版本）、`status` open/closed、`created_by/at`、`updated_at`、`closed_by/at` |
| `outbound_work_items` | 作业项 | 快照：`line_id`/`line_no`、`owner_code`/`owner_name`、`product_code/name/model`、`batch_id/batch_no/grade`；登记：`barcode`（原文）或 `unit_weight_grams`+`piece_count`；追溯：`source`/`entry_method`/`sync_status`/`scan_fact_id`/`client_key`/`recorded_by/at`；状态：`active/revoked/replaced`、`replaces_item_id`/`replaced_by_item_id`、`revoke_reason`、`ended_by/at`。`UNIQUE(session_id,client_key)`、`UNIQUE(session_id,scan_fact_id)` |
| `outbound_work_events` | 变更历史 | `session.created/session.closed/item.added/item.revoked/item.replaced/list.saved`、actor、channel、detail JSON |
| `scan_facts`（既有） | 原始扫码事实 | 作业项可关联；撤回/替换复用其 `revoked_at/revoked_by`，不修改正文/`payload_hash` |

库层 CHECK：100 克整数倍、条码⇒件数=1、`status`/`sync_status`/`source`/`entry_method`/`weight_source` 枚举、`grade` 需批次、`scan_fact_id` 需条码。down 有数据拒绝回退，按 events→items→sessions 逆序删除。

## 5. 依赖

- 上游：出库单/明细行（`outbound_orders`/`outbound_lines`，P3-3a 字段提供批次/等级）、已发布条码目录（`catalog_head/versions/entries`）、`master_owners`、`scan_facts`。
- 横切：`lockPlan`、`idempotent_commands`、`operation_log`（动作 `work-list.*`）、渠道/同源中间件。
- 契约：`packages/contracts/src/work-list.ts`；审计注册表 `audit-registry.ts`。
- 下游：P4-2 端侧接入同一 API；P4-3/P4-4 实发面板与确认链路（本批未改）。

## 6. 关键不变量与易错点

1. **零库存**：任何清单写入不改 `stock`/`stock_journal`/`outbound_shipments`/`outbound_orders.revision`；只有 Web 人工确认发货才扣库存。
2. **重传不复活**：同 `client_key` 或同扫码 UUID 重传返回既有状态；已撤回/替换项保持失效，不新增有效行；同单据同条码仅一条有效项（跨作业次也算）。
3. **撤回/替换可查**：不物理删除；保留原项、操作人、时间、原因与替换关系；链接 `scan_facts` 时写回撤回人/时间（`COALESCE` 保留首次）。
4. **版本冲突**：整单保存必须带 `session.version`；409 时 Web 保留暂存并提示刷新，服务端零写入。
5. **有/无条码二选一**：条码项件数=1、重量取目录/事实；无条码必须现场具体净重（0.1 kg）+件数。
6. **发货后只读**：非 `open`、历史来源、已有发货记录 → 读 200、写 409 `PLAN_CLOSED`。
7. **行号**：`outbound_lines.line_position`（1 起，历史 0 归 1），作业项 `line_no` 快照不随之后编辑漂移。

## 7. 已知缺口 / 待确认

- **P4-2 待定（F4）**：Web 只用 `newAttempt=false`；端侧开下一作业次后，上一作业次**有效项**在 Web 无入口，且跨作业次条码唯一不能重加。P4-2 需定义「历史作业次查看/汇总」与「跨作业次唯一/迁移」，不在 P4-1 扩。
- P4-2 需接 PDA 离线队列：本地保存/待上传/已上传状态（`sync_status` 已预留 `local/pending/uploaded`，服务端写入固定 `uploaded`）。
- 件重余额/桶与按桶实发属 P3-3b/P4-3；出库确认口径属 P4-4。
- **已按用户批准合并 master（merge `ee6480f`；代码 `d8336b1`；origin/master 同步）**；预览库 **043 已应用**、库存指纹 127 行/4637 包/1393.1562 吨未变；开发样本库未写；FL-13 保持 OPEN。
- **L3（`274a460`，一次）**：完整单测 842/842；E2E 主套件 406/407（唯一失败 FL-09 `list-ux-a-resize` 拖拽长任务 52ms，既有环境 flaky，`DECISION_LOG` L-6 例外；隔离 repeat5 10/10 未复现）、目录 20/20。**主套件首跑非全绿，不宣称 L3 全绿、不重跑刷绿；FL-09 保持 OPEN**；证据 `.local/evidence/p4-1/`。

## 7. P5-1 趟次绑定与行结束（2026-12-06）

- `outbound_work_sessions.trip_id` 绑定当前活动趟；首趟确认后可在原单开下一趟继续写，上一趟 active 项不再计入当前趟。
- `loadedByLine` 只算当前趟的 active 作业项、已归行待归行（当前趟）与 `outbound_trip_lines` 草稿（逐行取较大值）；上一趟 assigned 待归行不阻塞下一趟结束行。
- 已结束行拒绝新扫码/作业项；结束行与短关不写库存/流水；作业项/待归行同货主同包跨单共享 advisory lock + 锁定读，一胜一 409。
- P5-1 仍不改变三端共用的“只写作业结果、不确认/不扣库存”边界。
# P5-1 趟次、改货与余量：本批理解 + 053 迁移设计

> 批次：P5-1（[P5 交接登记](../../P5_HANDOVER_REGISTER.md) 顺序 4），规格 [P5_1_SPEC.md](../../P5_1_SPEC.md)。
> 基线：`master@1db3ffb2`（P9 报表登记 merge；P5-0 已合并 `c76e15f0` 并应用 052）。`apps/api/migrations` 最新为 `052_p50_ledger_disposition`，**下一号 053 未被占用**。
> **迁移判断：本批需要 053**（趟次、趟次行草稿、待归行、计划变更、行结束、发货/会话/扫码关联列）。**t1 只交本批理解与设计**：不创建 `053_*.sql`、不改 `migrate.ts`/业务代码/测试/Web、不应用任何数据库、不合并 master；053 与 API 由 t2/t3 实现，Web 由 t4 实现，L3/收口由 t6 执行。
> 冻结边界：PDA/微信小程序页面与队列、P5-2 月单/跨月、P5-3 独立条码目录、库存键/桶键/报表口径均不在本批。
> 工作区：本设计在 `.local/p5-1-work`（分支 `codex/p5-1-trips-plan-changes`，起点 `master@1db3ffb2`）交付；主检出仍有其他批次的未提交 docs，不在主检出切分支。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 只读核对 | ① `git log`/分支：`master@1db3ffb2`；P5-0 合并提交 `c76e15f0`、052 已应用预览；当前设计分支从 `master@1db3ffb2` 新建。② `apps/api/migrations` 最新 `052`，**053 可用**。③ `IMPLEMENTATION_PLAN`：P5-0 已完成并合并，P5-1「待 P5-0」；本批尚无实现行。④ 本批相关生效决定：`P50-1…P50-10`（四态实发、006/加行留 P5-1）、2026-12-05 审定稿三项业务规则（逐行结束待发、整趟待补重量、已发月单更正）、2026-12-05「发货通知临时改规格或数量」、`DOMAIN_RULES` §5.1（计划可改含增删行、已发下限、待发归零需显式完成）、`MULTI_USER_SPEC` §2（仓管员建单/改计划/确认，整单短关/撤销/更正 admin）、`DEVICE_ENDPOINT_SPEC` §5.1（同车多收货方、空车换车、临时换规格、待补重量）。⑤ 本批规格：[P5_1_SPEC.md](../../P5_1_SPEC.md)、[MULTI_OWNER_WORKFLOW_PROPOSAL.md](../../MULTI_OWNER_WORKFLOW_PROPOSAL.md) §1/§2/§4/§5、[OUTBOUND_FACT_SPEC.md](../../OUTBOUND_FACT_SPEC.md)、[HANDHELD_CHANGE_VERIFICATION.md](../../HANDHELD_CHANGE_VERIFICATION.md) §3/§5。 |
| 范围 | ① **趟次对象**：一张通知多趟、独立车号/业务日期/数量，一趟确认一条发货记录；② **多趟/换车**：空车换车留旧车号、已发后换车各趟保留；③ **同车多收货方**：两单独立趟次、同货主同包跨单冲突核对；④ **计划变更**：取消行余量、新增规格行（006）、保留行加量/减量，保留原行与已确认趟次；⑤ **结束行待发**：仓管员逐行结束、不改实发/库存，最后一行归管理员短关；⑥ **006 待归行**：临时换规格暂存、正式加行后归行、未归行不得确认；⑦ **整趟待补重量**：服务端保存当前趟草稿，补齐后一次确认；⑧ **053 迁移**：新表/关联列、历史发货回填趟次、旧库 fail closed、up/down 守卫。 |
| 涉及文件（设计） | 迁移：`apps/api/migrations/053_p51_trips_plan_changes.{up,down}.sql`；迁移注册/守卫：`apps/api/src/db/{migrate,p51-migration,schema-support}.ts`。趟次：`features/trips/{service,read,controller,router,policy,openapi}.ts`；发货/确认：`features/shipments/{create,read,complete,short-close,policy,plan,plan-lines}.ts`；计划变更：`features/outbound/{plans,plan-controller,edit-policy,repository,read-models,rows}.ts`；行结束/待归行：`features/outbound/{line-closures,pending-items,plan-changes}.ts`；作业/扫码：`features/work-list/{commands,store,router}.ts`、`features/scan/{service,context}.ts`、`features/scan-workbench/{record,catalog,queries}.ts`；读模型：`features/web-lists/{outbound,query}.ts`、`features/workbench/{pending-query,pending}.ts`、`features/shipments/{read,display}.ts`。契约：`packages/contracts/src/{outbound-trips,outbound-plan-changes,outbound-pending-items,outbound-shipments,outbound-plan,work-list,scan-workbench,audit-registry,index}.ts`。Web：`apps/web/src/features/outbound/{detail,object-sections,shipment-records,plan-fields,use-shipments,use-update-plan,...}.tsx`。 |
| 必须守住的不变量 | ① 扫码/作业/待归行/计划变更/结束行只形成业务记录，**不写库存、不写流水、不写发货数量**；库存只由 Web 确认在**同一事务**写扣减、流水、发货记录与审计。② 已确认趟次的实发、车号、日期、逐行/逐桶来源不可被后续改计划或换车覆盖；更正/撤销仍走既有链路。③ 一趟确认只生成一条 `outbound_shipments`（`trip_id` 唯一），确认后趟次不可再登记；迟到记录只作核对。④ 原计划行、合同号、货主/客户/仓库不因计划变更被删除或改写；新增规格只能建新行，既有行不得换商品。⑤ 结束行待发不改计划原值、不改实发、不写库存；最后一行剩余等同整单短关，仓管员禁止。⑥ 同一货主同一实物包只能有一个有效归属；跨单/跨趟/两设备不得双计。⑦ 053 不改库存键、桶键、`stock_journal` 结构/口径、报表口径与 `StockBalance`；⑧ 端侧不确认、不扣库存；PDA/小程序页面零改动，旧报文不破坏。 |
| 明确不做 | P5-2：月单、跨月余量、货主对账、按趟更正/改期/重印；P5-3：货主能力档案、独立条码目录、第三家货主配置；PDA/微信小程序页面/队列/离线换人实现；B9 积木报表与打印模板；库存键/桶键/`stock_journal`/报表/`StockBalance`；在途库存/预占/锁定；已确认趟次重开或单趟更正；历史单据迁移；多租户/RBAC/审批；新增侧栏与新页面路由；`maozhi_dev_sample`/预览/生产库写入；合并/推送 master。 |
| 验证 | L0 `npm run check:preflight`；053 up/down/再 up 隔离库演练（回填趟次、唯一约束、生成列、守卫、旧库回退）；定向 API 单测（多趟/换车、同车多单、计划变更、结束行、006 待归行/归行、待补重量、迟到/重传/并发、权限、旧库 409）；L1 受影响 E2E（出库详情/列表、发货确认、清点工作台、作业清单、工作台）；t4 Web E2E + 1440/1280 截图；L2 `npm run build`；L3 由 t6 按纪律各一次完整 test/E2E。 |
| 任务拆分（预计提交） | t2：053 + 趟次/确认/发货读模型/作业会话与扫码关联 + API 单测（1 迁移提交 + 1–2 API 提交）；t3：计划变更/结束行/待归行/归行/跨单冲突/工作台与列表余量 + API 单测（1–2 提交）；t4：Web 趟次面板/改计划抽屉/结束行/待归行/确认守卫 + E2E/impact-map + 截图（1–2 提交）；t5：独立验证与评审；t6：L3/验收/台账/.dsh 收口。分支必须从 `1db3ffb2` 新建，不回补。 |

### 1.1 规格与当前实现的关键落差

`P5_1_SPEC` 把「一趟」定为可独立保存、独立确认、不可被后续计划变更覆盖的业务对象，但当前 `outbound_shipments` 只在确认时插入，确认前没有趟次；`seq` 只是确认次数。`DOMAIN_RULES` §5.1 已允许 `partially_shipped` 改计划并含明细行增删，但 `PATCH /outbound/:id` 只允许 `open`，`PATCH /outbound/:id/plan` 只能改已有行的数量，新增/删除行仍被 409 `PLAN_LINES_IMMUTABLE`。逐行结束待发当前只有管理员整单短关。006 未进计划只有 422 拒绝，没有持久化待归行。这些是本批要补齐的模型缺口。

## 2. 现状（只读核对）

### 2.1 趟次与发货记录

- `outbound_shipments`（016）字段为 `order_id/seq/vehicle_no/shipped_at/business_date/operator/operation_id`，一次确认写一条，`seq` 按单递增；**没有确认前的趟次对象，也没有 `trip_id`**。
- 确认入口 `POST /outbound/:id/confirm` 与 `/shipments` 共用 `features/shipments/create.ts#confirmShipment`：`lockInventoryWriter → lockPlan → replayCommand('confirm') → checkRevision → assertShipmentOrder → resolveActualLines → ensureShipmentDispositionSupported → validateOverages → validateBucketActuals → postShipment`。`postShipment` 内 `createShipment` 写发货头/行，`settleStatus` 按剩余决定 `confirmed/partially_shipped`。
- 车号：唯一存 `outbound_orders.vehicle_no`；`captureVehicle` 只更新单头并写 `vehicle_document_uses`（按单据），没有按趟的车号历史。确认时 `shipment.vehicle_no` 取单头或请求覆盖，确认后不可改。
- `outbound_work_sessions`（043）按「出库单 + attempt_no」唯一，没有趟次关联；`writableWorkOrder` 只允许 `open` 且无任何发货记录。因此确认过第一趟后，当前作业清单/扫码工作台不能再写，第二趟无法从原单继续登记（P5-1 的核心缺口）。
- `scan/service.ts#recordFact` 对已有发货记录的单据仍接受迟到事实（`partially_shipped/confirmed/short_closed`），但事实没有 `trip_id`，无法区分「第一趟迟到」与「第二趟」。

### 2.2 计划编辑

- `PATCH /outbound/:id`（`features/outbound/plans.ts#editOutboundPlan`）要求 `status='open'` 且无 `source_id`；`edit-policy.ts#assertEditableHeader` 明确「只能改车号/备注」，明细只允许合同号/备注/批次/等级/自定义字段，商品与数量不可改。
- `PATCH /outbound/:id/plan`（`features/shipments/plan.ts#editShipmentPlan`）允许 `open/partially_shipped`，但 `plan-lines.ts#updatePlanLines` 只接受既有行 ID，要求计划数量不小于有效已发；**增行/删行仍 409 `PLAN_LINES_IMMUTABLE`**，也没有 before/after 明细台账。
- 现有 Web 编辑页无法一次提交「取消两行 + 加量 + 新增 006」；`HANDHELD_CHANGE_VERIFICATION` §1 已复现「只改已有行成功、同时传新行整请求被拒」。

### 2.3 结束行余量 / 短关

- 只有整单短关 `POST /outbound/:id/short-close`（admin-only，`features/shipments/short-close.ts`）：要求 `partially_shipped`，写 `short_closed_at/short_close_reason/short_closed_packages/short_closed_grams`，状态 `short_closed`；没有逐行取消证据。
- `remainingLines`（`features/shipments/policy.ts`）只按「计划 − 有效实发」计算，没有「已结束待发」扣减；`complete` 要求全行剩余为 0；`settleStatus` 以剩余归零自动 `confirmed`。
- 工作台「待发货」按状态 `open/frozen/partially_shipped` 统计，不按实际剩余；一旦逐行结束余量，若不改口径会把已无待发的单长期算作待办。

### 2.4 006 待归行

- `scan_fact_context.outbound_line_id`（006）为 `NOT NULL`；`scan-workbench/record.ts#writeLine` 与 `catalog.ts#selectedLine` 要求先有正式计划行；P5-0 对未进计划返回 422 `LINE_NOT_IN_PLAN` 并零写入。
- 没有「待对应计划行」表；P5-0 的 O1 已明确持久化待归行、正式加行、归行后确认归 P5-1（`P50-9`）。
- 作业清单 `outbound_work_items` 的 `line_id NOT NULL`，同包活动项按「订单 + 条码」查重（应用层），跨单不查重；`scan_facts` 唯一键是 `(plan_id,barcode)`，同样只在本单内查重。

### 2.5 同车多收货方

- 两张单各自有 `customer_code/name`、`vehicle_no`，但没有任何「同车」实体；同一包在甲单登记后，乙单用新 UUID 仍能再登记（`HANDHELD_CHANGE_VERIFICATION` 已复现）。
- 跨单查重所需的 `owner_code + barcode` 目前没有索引友好的查询路径（`scan_facts` 无 owner，`outbound_work_items` 有 `owner_code` 但无 `(owner_code,barcode,status)` 索引）。

### 2.6 待补重量

- P5-0 只做 Web 表单草稿与确认 422（O7），服务端不保存「整趟待补重量」；刷新/换设备/换人后已记明细只能从作业清单读，且作业清单在首趟确认后不可写。

### 2.7 数据表现状

| 表 | 现状 | 与本批关系 |
|---|---|---|
| `outbound_orders` | 单头含 `vehicle_no/vehicle_id/business_date/status/scan_closed_at/revision` | 不改状态枚举；当前车号表示下一趟默认 |
| `outbound_lines` | 计划行含 `line_position/contract_no/batch/grade/measure_mode`，无 origin/变更来源 | 053 加 `origin/added_change_id`；新增行不删原行 |
| `outbound_shipments` | 一次确认一行，`seq` 即趟序，无 `trip_id` | 053 回填并加 `trip_id`（唯一、非空） |
| `outbound_shipment_lines` | P5-0 四态 `line_disposition/not_shipped_reason` | 不改；确认仍按四态 |
| `outbound_work_sessions/items` | 按单 attempt_no，item 绑定正式行，活动项按单+条码唯一 | 053 会话加 `trip_id`；跨单按货主+条码查重 |
| `scan_facts/scan_fact_context` | 事实按 `(plan_id,barcode)` 唯一，上下文行非空 | 053 事实加 `trip_id`；待归行另表，不放松行非空 |
| `stock_aggregate/stock_buckets/stock_journal` | P3-2/P5-0 后完整读写底座 | **零结构/零口径改动** |

### 2.8 现状缺陷清单

| ID | 缺陷 | 证据 | 影响验收 |
|---|---|---|---|
| T1 | 确认前没有趟次，无法独立保存/确认/换车 | 016 只在确认时写 shipment | P51-A1/A2/A11 |
| T2 | 首趟确认后作业清单/扫码工作台不可写，第二趟无法从原单继续 | `writableWorkOrder`/`writableOrder` 要求 `open` 且无 shipment | P51-A1/A3/A13 |
| T3 | 迟到事实无 trip，不能区分原趟/下一趟 | `scan/service.ts` 接受迟到但无 trip_id | P51-A12 |
| T4 | 计划变更不能增行/删行，无 before/after 台账 | `updatePlanLines`/`assertEditableHeader` | P51-A5/A7/A8 |
| T5 | 只有整单短关，仓管员不能逐行结束；无逐行取消证据 | `short-close.ts` admin-only | P51-A5/A6/F |
| T6 | 剩余不扣「结束待发」，完成/工作台口径会把已结束行算待发 | `remainingLines`/`pending-query.ts` | P51-A5/A17 |
| T7 | 006 无持久化待归行，不能先记后归 | `scan_fact_context` 行非空；P50-9 | P51-A8/A9 |
| T8 | 同货主同一包可被同车两单各记一次 | 活动项/事实只按单查重 | P51-A4/A14 |
| T9 | 待补重量无服务端草稿，换设备/换人丢失 | P5-0 O7 | P51-A11 |
| T10 | 车号历史只在单头/`vehicle_document_uses`，没有逐趟换车记录 | `captureVehicle` | P51-A2/A3 |

## 3. 趟次模型

### 3.1 身份与边界

- 趟次实体 `outbound_trips`，业务键 `(order_id, trip_no)`，内部 UUID；显示「单号 · 第 N 趟」。
- 一趟只属于一张出库单；同一车辆送两个收货方 = 两张单、两条独立趟次，可共享 `vehicle_no` 与业务日期，但库存、作业、确认完全独立。
- 同一张单同一时刻最多一条 `loading/weight_pending` 趟次，由库级唯一约束（生成列 + 唯一键）兜底；`confirmed/cancelled` 为终态。
- 确认前趟次只承载作业结果、待补重量和待归行；确认后才生成唯一一条 `outbound_shipments`（`trip_id` 唯一非空）。

### 3.2 状态机

| 当前 | 动作 | 下一状态 | 规则 |
|---|---|---|---|
| — | 开始本趟 / 首次登记（自动） | `loading` | 车号默认取单头当前车号；趟号 = max+1；同一单并发只成功一条 |
| `loading` | 保存实发草稿，存在待补行 | `weight_pending` | 至少一行 `weight_pending`；不写发货记录 |
| `weight_pending` | 补齐继续编辑 | `loading` | 允许再次保存；仍不写发货记录 |
| `loading/weight_pending` | 确认本趟 | `confirmed` | 必须所有行 `shipped/not_shipped`，生成发货记录并写库存；确认后不可再登记 |
| `loading/weight_pending` | 空车取消 | `cancelled` | 只允许无任何活动装车项/待归行；原因必填；不写库存 |
| `confirmed` | 更正/撤销 | 保持 `confirmed`，由既有发货更正/整单撤销处理 | 本批不新增趟次重开 |

### 3.3 确认与发货记录

- `POST /outbound/:id/{confirm,shipments}` 增加可选 `tripId`：不传时若存在活动趟次则确认该趟，否则按旧行为创建一条隐式趟次再确认（兼容旧 Web/旧端调用）。
- 确认事务顺序：`lockInventoryWriter → lockPlan → replay → 校验修订 → 解析/归一四态 → 锁定趟次 → 校验趟次状态 → 校验待归行已处理 → overage/桶校验 → 写 shipment(trip_id) → 写库存/流水 → 趟次 confirmed → settleStatus → 审计`。
- 确认成功后 `outbound_shipments.trip_id` 唯一；重复确认同一趟返回幂等结果或 409 `TRIP_ALREADY_CONFIRMED`，不重复扣库存。
- `settleStatus` 在「计划 − 有效实发 − 已结束待发」归零时仍可自动 `confirmed`；存在行结束证据时详情单列，不新造订单状态（见 O3）。

### 3.4 多趟与换车

- 下一趟由 `POST /outbound/:id/trips` 显式开始，或在确认后首次登记时自动开始；车号可传新值，默认沿用单头当前车号。
- 空车换车 `POST /outbound/:id/trips/:tripId/vehicle`：仅 `loading/weight_pending`、无活动装车项/待归行；原趟置 `cancelled`（保留旧车号），新建下一趟 `loading` 使用新车号；更新单头当前车号，写 `outbound_trip_vehicle_changes` 旧→新记录；原因可选；审计；`GET /outbound/:id/trips/vehicle-changes` 可读历史。
- 已确认趟次禁止换车；要换车只能下一趟。已装货的当前趟禁止换车（先撤回/替换或确认）。
- 同车多收货方不建共享趟次；列表/详情只按车号+业务日做识别展示。

### 3.5 迟到、撤回与并发

- `scan_facts` 增加 `trip_id`；新事实写入时解析活动趟次（无则自动开趟）；订单已确认且无活动趟次时，`tripId` 缺失按「最近一条已确认趟次」归入并标记迟到证据；存在多条且无法判定时要求显式 `tripId`（422 `TRIP_REQUIRED`）。
- 迟到事实只追加证据：不更新有效装车项、不改变已确认实发、不写库存；同一 UUID+正文重放只一次。
- 已撤回项重传仍为已撤回；不因重传恢复。
- 两台设备同包并发：先锁单据/趟次，再按「同货主 + 条码 + 活动状态」查重；只写一条有效项，冲突返回 409/422 带原单/原趟/原行；两次原始来源保留。

## 4. 计划变更、行余量与待归行模型

### 4.1 计划变更

- 新增 `POST /outbound/:id/plan-changes`，一条命令可含多条操作（add_line / increase_line / decrease_line），同一事务写 `outbound_plan_changes` + `outbound_plan_change_lines` + 更新/插入 `outbound_lines` + 审计 + revision+1；幂等键重放返回首次结果。
- 既有 `PATCH /outbound/:id/plan` 保留为兼容入口，只允许对已有行做数量/合同/备注修改，内部复用同一计划变更服务并写变更台账；新增行/取消行只能走新接口；Web 一律使用新接口。
- 允许 `open/partially_shipped`、非历史来源；确认过趟次仍可改，但只影响剩余。
- `add_line`：新商品行 `origin='added'`、`added_change_id`、行序 max+1；商品必须属于本单货主且可计库存；计划量 >0；同商品可多行（不同合同/用途），不合并。
- `increase/decrease`：改后计划包数/吨数分别 ≥ 有效已发；减量还须 ≥ 当前活动趟次在该行的有效装车数量，否则 422 `PLAN_BELOW_LOADED`；不得改商品/客户/仓库。
- 已结束待发的行不可再加量/减量或归入待归行（409 `LINE_ALREADY_CLOSED`）；需要追加只能另开新单/新行。
- 变更前后值、原因、操作人、时间、基础修订号落 `outbound_plan_change_lines`；原计划行与合同保留。
- 计划变更不写库存/流水/发货记录，不自动结单；`complete` 仍要求剩余 0。

### 4.2 结束行待发

- 新增 `POST /outbound/:id/lines/:lineId/end-pending`，operator 可用；body `{ revision, digest, reason }`；服务端计算该行当前剩余（计划 − 有效实发 − 已有结束量），写 `outbound_line_closures`（取消包/克、原因、人、时间），必要时写一条 `end_pending` 计划变更明细。
- 不改 `outbound_lines.planned_*`、不改已确认发货行、不写库存/流水；该行后续拒绝新装车登记。
- **最后一行规则**：若该行结束后整单剩余为 0，说明等价整单收尾，仓管员调用返回 409 `SHORT_CLOSE_ADMIN_REQUIRED`，零写入；管理员走既有短关。短关时为每个仍有剩余的行写 `outbound_line_closures`（`plan_change_id` 可空），再写 `short_closed`。
- 当前趟该行有效装车数量 > 结束后剩余 → 409 `LINE_HAS_ACTIVE_ITEMS`（先撤回/替换或确认本趟）。
- 结束行不提供重开（O9）；误操作走管理员短关/后续批次，不在本批新增反向入口。

### 4.3 剩余与状态读模型

- `remaining(line) = max(planned - effectiveActual - cancelled, 0)`，包数与克数分别计算；`cancelled` 取 `outbound_line_closures`。
- 详情/发货列表/工作台/导出统一使用该口径；`complete` 以新剩余判断；`short-close` 记录金额为结束前剩余。
- 工作台「待发货」改为「状态 open/partially_shipped 且剩余 >0，或存在活动趟次」；API `count` 按全量候选剩余计算，不依赖 top5 返回项；仅有结束行、无剩余的旧状态单不再计入待办（O10）。
- 订单 `confirmed` 仍表示「无待发」；存在行结束时详情返回 `lineClosures`，不把取消量计为实发或出库量。

### 4.4 待归行（006）

- 新增 `outbound_pending_items`：按「单 + 趟」记录未进正式计划的实物；字段含货主、商品、品名/型号快照、计量、批次/等级、条码、单件重、件数、重量、来源、录入方式、`client_key`、`scan_fact_id`、状态 `pending/assigned/revoked`、归入行/人/时间、替换链。
- 登记入口 `POST /outbound/:id/trips/:tripId/pending-items`：必须显式指定目标商品；校验本单货主、商品启用/可计库存、条码目录映射与目标一致；商品已在正式计划 → 422 `PENDING_ITEM_PRODUCT_IN_PLAN`（应走正式行）；不写 `scan_facts`/工作项/库存，只写待归行。
- 同一 `client_key`/原 UUID 重放幂等；同货主同条码已有活动待归行/工作项 → 409 `PACKAGE_ALREADY_COUNTED`（带原单/趟/行）；不同货主互不影响。
- 归行 `POST /outbound/:id/trips/:tripId/pending-items/:itemId/assign` `{ lineId }`：行必须属于本单、商品/货主一致、未结束；写 `assigned_line_id/by/at`，保留原来源；改归属需先撤回（`revoke`）再新建替换项，保留替换链与历史。
- 确认本趟时：该趟所有待归行必须 `assigned` 或 `revoked`；存在 `pending` → 422 `PENDING_ITEMS_UNASSIGNED`，零写入；目标行不存在/未加行 → 422 `LINE_NOT_IN_PLAN`。已归行待归行只作为该行「本趟已记」来源，实发仍由 Web 确认数字决定。
- 006 正式加行流程：待归行 → 计划变更 `add_line(006)` → 逐项归行 → 确认；003 行实发/计划不变。

## 5. 053 迁移设计

### 5.1 判断

- 052 已被 P5-0 占用并合并；053 未被占用，本批需要 053。
- 053 只建表、加列、回填与索引，不改库存三表、不改库存流水/报表读口径。预计新表 7 张，改表 5 张（发货、作业会话、扫码事实、作业项仅加索引、计划行）。

### 5.2 DDL（`053_p51_trips_plan_changes.up.sql`）

按以下顺序执行（先建父表，再回填，再加非空/外键）：

```sql
SET SESSION lock_wait_timeout=5;

-- A 趟次
CREATE TABLE outbound_trips (
  id CHAR(36) PRIMARY KEY,
  order_id VARCHAR(80) NOT NULL,
  trip_no INT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'loading',
  vehicle_no VARCHAR(100) NOT NULL,
  vehicle_id CHAR(36) NULL,
  business_date DATE NULL,
  opened_by VARCHAR(80) NOT NULL,
  opened_at DATETIME(3) NOT NULL,
  closed_by VARCHAR(80) NULL,
  closed_at DATETIME(3) NULL,
  cancel_reason VARCHAR(500) NULL,
  memo VARCHAR(500) NULL,
  active_order_id VARCHAR(80) GENERATED ALWAYS AS
    (CASE WHEN status IN ('loading','weight_pending') THEN order_id ELSE NULL END) STORED,
  UNIQUE KEY trip_order_no(order_id,trip_no),
  UNIQUE KEY trip_one_active(active_order_id),
  KEY trip_order_status(order_id,status),
  KEY trip_vehicle_date(vehicle_no,business_date),
  CONSTRAINT trip_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT trip_vehicle_fk FOREIGN KEY(vehicle_id) REFERENCES master_vehicles(id) ON DELETE RESTRICT,
  CONSTRAINT trip_opened_fk FOREIGN KEY(opened_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT trip_closed_fk FOREIGN KEY(closed_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT trip_status_chk CHECK(status IN ('loading','weight_pending','confirmed','cancelled')),
  CONSTRAINT trip_cancel_chk CHECK(status<>'cancelled' OR cancel_reason IS NOT NULL),
  CONSTRAINT trip_closed_chk CHECK(status<>'confirmed' OR (closed_at IS NOT NULL AND business_date IS NOT NULL))
) ENGINE=InnoDB;

-- B 当前趟逐行草稿（待补重量的服务端保存）
CREATE TABLE outbound_trip_lines (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  trip_id CHAR(36) NOT NULL,
  order_id VARCHAR(80) NOT NULL,
  line_id VARCHAR(80) NOT NULL,
  disposition VARCHAR(16) NOT NULL DEFAULT 'unrecorded',
  packages INT NULL,
  weight_grams BIGINT NULL,
  not_shipped_reason VARCHAR(500) NULL,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY trip_line_once(trip_id,line_id),
  KEY trip_line_order(order_id,line_id),
  CONSTRAINT trip_line_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT,
  CONSTRAINT trip_line_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT trip_line_line_fk FOREIGN KEY(line_id) REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT trip_line_user_fk FOREIGN KEY(updated_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT trip_line_disposition_chk CHECK(disposition IN ('unrecorded','weight_pending','shipped','not_shipped')),
  CONSTRAINT trip_line_shipped_chk CHECK(disposition<>'shipped' OR (packages IS NOT NULL AND weight_grams IS NOT NULL)),
  CONSTRAINT trip_line_not_shipped_chk CHECK(disposition<>'not_shipped' OR
    ((packages IS NULL OR packages=0) AND (weight_grams IS NULL OR weight_grams=0))),
  CONSTRAINT trip_line_pending_chk CHECK(disposition<>'weight_pending' OR (packages IS NOT NULL OR weight_grams IS NOT NULL)),
  CONSTRAINT trip_line_qty_chk CHECK((packages IS NULL OR packages>=0)
    AND (weight_grams IS NULL OR (weight_grams>=0 AND MOD(weight_grams,100)=0)))
) ENGINE=InnoDB;

-- C 006 待归行
CREATE TABLE outbound_pending_items (
  id CHAR(36) PRIMARY KEY,
  order_id VARCHAR(80) NOT NULL,
  trip_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_name_snapshot VARCHAR(200) NOT NULL,
  product_model_snapshot VARCHAR(200) NULL,
  measure_mode VARCHAR(16) NOT NULL,
  batch_id CHAR(36) NULL,
  batch_no VARCHAR(64) NULL,
  grade VARCHAR(32) NULL,
  barcode VARCHAR(80) NULL,
  unit_weight_grams INT UNSIGNED NOT NULL,
  pieces INT UNSIGNED NOT NULL DEFAULT 1,
  weight_grams BIGINT UNSIGNED NOT NULL,
  client_key VARCHAR(80) NULL,
  scan_fact_id CHAR(36) NULL,
  source VARCHAR(10) NOT NULL,
  entry_method VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  assigned_line_id VARCHAR(80) NULL,
  assigned_by VARCHAR(80) NULL,
  assigned_at DATETIME(3) NULL,
  replaces_item_id CHAR(36) NULL,
  replaced_by_item_id CHAR(36) NULL,
  revoked_by VARCHAR(80) NULL,
  revoked_at DATETIME(3) NULL,
  revoke_reason VARCHAR(200) NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY pending_client(trip_id,client_key),
  UNIQUE KEY pending_fact(trip_id,scan_fact_id),
  KEY pending_order_status(order_id,status),
  KEY pending_trip_status(trip_id,status),
  KEY pending_owner_barcode(owner_code,barcode,status),
  KEY pending_line(assigned_line_id),
  CONSTRAINT pending_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT pending_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT,
  CONSTRAINT pending_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT pending_product_fk FOREIGN KEY(product_code) REFERENCES master_products(code) ON DELETE RESTRICT,
  CONSTRAINT pending_line_fk FOREIGN KEY(assigned_line_id) REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT pending_measure_chk CHECK(measure_mode IN ('package_tonne','piece_weight')),
  CONSTRAINT pending_status_chk CHECK(status IN ('pending','assigned','revoked')),
  CONSTRAINT pending_source_chk CHECK(source IN ('web','pda','miniapp')),
  CONSTRAINT pending_entry_chk CHECK(entry_method IN ('scan','manual','select')),
  CONSTRAINT pending_weight_chk CHECK(unit_weight_grams>0 AND MOD(unit_weight_grams,100)=0
    AND pieces>0 AND weight_grams>0 AND MOD(weight_grams,100)=0),
  CONSTRAINT pending_assign_chk CHECK(status<>'assigned' OR
    (assigned_line_id IS NOT NULL AND assigned_by IS NOT NULL AND assigned_at IS NOT NULL))
) ENGINE=InnoDB;

-- D 计划变更头/行
CREATE TABLE outbound_plan_changes (
  id CHAR(36) PRIMARY KEY,
  order_id VARCHAR(80) NOT NULL,
  change_no INT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  base_revision INT UNSIGNED NOT NULL,
  actor VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY change_order_no(order_id,change_no),
  KEY change_order_created(order_id,created_at),
  CONSTRAINT change_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT change_actor_fk FOREIGN KEY(actor) REFERENCES owner(username) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE outbound_plan_change_lines (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  change_id CHAR(36) NOT NULL,
  operation VARCHAR(24) NOT NULL,
  line_id VARCHAR(80) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  before_packages INT UNSIGNED NULL,
  before_weight_grams BIGINT UNSIGNED NULL,
  after_packages INT UNSIGNED NULL,
  after_weight_grams BIGINT UNSIGNED NULL,
  cancelled_packages INT UNSIGNED NULL,
  cancelled_weight_grams BIGINT UNSIGNED NULL,
  line_reason VARCHAR(500) NULL,
  UNIQUE KEY change_line_once(change_id,line_id),
  KEY change_line_order(line_id),
  CONSTRAINT change_line_change_fk FOREIGN KEY(change_id) REFERENCES outbound_plan_changes(id) ON DELETE RESTRICT,
  CONSTRAINT change_line_line_fk FOREIGN KEY(line_id) REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT change_line_op_chk CHECK(operation IN ('add_line','increase_line','decrease_line','end_pending')),
  CONSTRAINT change_line_qty_chk CHECK(
    (operation IN ('add_line','increase_line','decrease_line')
      AND after_packages IS NOT NULL AND after_weight_grams IS NOT NULL)
    OR (operation='end_pending' AND cancelled_packages IS NOT NULL AND cancelled_weight_grams IS NOT NULL))
) ENGINE=InnoDB;

-- E 行结束待发
CREATE TABLE outbound_line_closures (
  id CHAR(36) PRIMARY KEY,
  order_id VARCHAR(80) NOT NULL,
  line_id VARCHAR(80) NOT NULL,
  plan_change_id CHAR(36) NULL,
  cancelled_packages INT UNSIGNED NOT NULL,
  cancelled_weight_grams BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  closed_by VARCHAR(80) NOT NULL,
  closed_at DATETIME(3) NOT NULL,
  UNIQUE KEY closure_line_once(line_id),
  KEY closure_order(order_id),
  CONSTRAINT closure_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT closure_line_fk FOREIGN KEY(line_id) REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT closure_change_fk FOREIGN KEY(plan_change_id) REFERENCES outbound_plan_changes(id) ON DELETE RESTRICT,
  CONSTRAINT closure_user_fk FOREIGN KEY(closed_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT closure_qty_chk CHECK(cancelled_packages>0 OR cancelled_weight_grams>0)
) ENGINE=InnoDB;

-- F 换车记录
CREATE TABLE outbound_trip_vehicle_changes (
  id CHAR(36) PRIMARY KEY,
  trip_id CHAR(36) NOT NULL,
  order_id VARCHAR(80) NOT NULL,
  old_vehicle_no VARCHAR(100) NOT NULL,
  new_vehicle_no VARCHAR(100) NOT NULL,
  old_vehicle_id CHAR(36) NULL,
  new_vehicle_id CHAR(36) NULL,
  reason VARCHAR(500) NULL,
  changed_by VARCHAR(80) NOT NULL,
  changed_at DATETIME(3) NOT NULL,
  KEY vehicle_change_trip(trip_id,changed_at),
  CONSTRAINT vehicle_change_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT,
  CONSTRAINT vehicle_change_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT vehicle_change_user_fk FOREIGN KEY(changed_by) REFERENCES owner(username) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- G 发货记录回填趟次（一趟一条）
ALTER TABLE outbound_shipments ADD COLUMN trip_id CHAR(36) NULL AFTER order_id;
INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,business_date,opened_by,opened_at,closed_by,closed_at)
SELECT UUID(),s.order_id,s.seq,'confirmed',s.vehicle_no,s.business_date,s.operator,s.shipped_at,s.operator,s.shipped_at
FROM outbound_shipments s;
UPDATE outbound_shipments s JOIN outbound_trips t
  ON t.order_id=s.order_id AND t.trip_no=s.seq AND t.status='confirmed'
SET s.trip_id=t.id;
ALTER TABLE outbound_shipments
  MODIFY COLUMN trip_id CHAR(36) NOT NULL,
  ADD UNIQUE KEY shipment_trip_once(trip_id),
  ADD CONSTRAINT shipment_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT;

-- H 作业会话/扫码事实关联（历史保持 NULL，新数据由 API 写入）
ALTER TABLE outbound_work_sessions ADD COLUMN trip_id CHAR(36) NULL AFTER order_id,
  ADD KEY work_session_trip(trip_id),
  ADD CONSTRAINT work_session_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT;
ALTER TABLE scan_facts ADD COLUMN trip_id CHAR(36) NULL AFTER plan_id,
  ADD KEY fact_trip(plan_id,trip_id),
  ADD CONSTRAINT fact_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT;
ALTER TABLE outbound_work_items ADD KEY work_item_owner_barcode(barcode,owner_code,status);
ALTER TABLE outbound_lines
  ADD COLUMN origin VARCHAR(16) NOT NULL DEFAULT 'plan' AFTER line_position,
  ADD COLUMN added_change_id CHAR(36) NULL AFTER origin,
  ADD CONSTRAINT outbound_line_origin_chk CHECK(origin IN ('plan','added')),
  ADD CONSTRAINT outbound_line_added_fk FOREIGN KEY(added_change_id) REFERENCES outbound_plan_changes(id) ON DELETE RESTRICT,
  ADD CONSTRAINT outbound_line_added_chk CHECK(origin='added' OR added_change_id IS NULL);
```

注：`outbound_plan_changes → outbound_plan_change_lines → outbound_lines → outbound_plan_changes` 形成外键引用环，实现按「变更头 → 新计划行 → 变更明细 → 行结束」顺序写入；down 先删 `outbound_lines.added_change_id` 外键再删变更表。`outbound_pending_items.weight_grams` 不强制等于「单件重×件数」，按包/吨与按件重两种来源分别由服务校验。

### 5.3 回填规则

- **发货 → 趟次**：每条 `outbound_shipments` 生成一条 `confirmed` 趟次，`trip_no=seq`，车号/业务日期/经办人/时间取发货记录；回填后 `trip_id` 非空、唯一。
- **会话/扫码事实**：历史数据 `trip_id` 保持 `NULL`，界面标「历史未关联趟次」；新写入必须解析/创建趟次。若迁移时存在 `open` 会话，下一次写入由服务在事务内绑定当前活动趟或新建趟，不在 SQL 中猜趟号。
- **计划行**：历史行 `origin='plan'`、`added_change_id=NULL`；不重建历史计划变更。
- **行结束**：不根据历史 `short_closed_*` 自动生成逐行结束证据（历史短关保留原字段），只在新的短关/结束行时写 `outbound_line_closures`。

### 5.4 注册、preflight 与 down 守卫

- `migrate.ts` 注册 `{ id: '053_p51_trips_plan_changes', guardedTables: [] }`；up 前调用 `preflightP5_1Up`，down 前调用 `guardP5_1Down`（`db/p51-migration.ts`）。
- **up preflight**：任一 053 新表/列已存在 → 拒绝；存在重复 `(order_id,seq)` 发货（理论上唯一键已保证）→ 拒绝；`outbound_shipments` 引用的货主/车辆/经办人必须可解析；`outbound_work_items` 已存在同名索引 → 拒绝。
- **down 守卫**（任一存在即拒绝，零删除）：`outbound_trips` 中存在非 `confirmed` 趟次或换车记录；`outbound_pending_items`/`outbound_plan_changes`/`outbound_plan_change_lines`/`outbound_line_closures` 任一非空；`outbound_lines.origin='added'` 或 `added_change_id` 非空。confirmed 趟次的 `outbound_trip_lines` 是发货行派生草稿、`scan_facts`/`outbound_work_sessions` 的 `trip_id` 是关联列，回退只丢失派生关联，事实/会话正文仍保留，不单独阻断。
- **down 顺序**：删索引/外键/列（`outbound_lines` origin/added_change_id → work_items 索引 → scan_facts.trip_id → sessions.trip_id → shipments.trip_id/唯一键 → 删 7 张新表），不删发货记录/计划行。回退后旧流程必须可继续工作。
- 迁移测试：空库 up/down/再 up；回填两条发货对应两条趟次且 `trip_id` 唯一；`trip_one_active` 唯一键并发插入两活动趟只成功一条；待归行/计划变更/结束行证据存在时 down 拒绝；旧库（未 053）新接口 409 且旧确认不 500。

### 5.5 旧库与 schema-support

- `schema-support.ts` 增 `p51Ready(db)`（053 表/列存在且缓存 `readCacheClock.version`）。
- 未应用 053：`/outbound/:id/trips`、plan-changes、end-pending、pending-items 返回 409 `SCHEMA_NOT_MIGRATED`；既有开单、扫码、确认、短关、更正、报表保持原行为，**不要求先迁移才能日常发货**。
- 内部函数 `p51Ready` 为 false 时，`confirm` 不写 `trip_id`、`remainingLines` 不查结束表、`work-list` 不要求趟次；所有新逻辑以「列存在」为开关。

## 6. 接口、契约与错误码

### 6.1 趟次

| 方法 | 路径 | 请求/响应 | 权限 | 说明 |
|---|---|---|---|---|
| GET | `/outbound/:id/trips` | `{ items:[trip], current:trip\|null, nextTripNo }` | 登录 Web | 当前趟 + 历史趟（含已确认/取消）、各趟包/吨与待归行计数 |
| GET | `/outbound/trip-summaries?ids=...` | `{ items:[{orderId,found,tripStatus,tripNo,currentTrip,lastTrip,nextTripNo,tripCount}] }` | 登录 Web | 列表 chip 批量只读摘要；最多 100 个；未知 id 返回 `found:false`，不写链 |
| POST | `/outbound/:id/trips` | `{ revision,digest, vehicleNo? }` → `trip` | operator/admin | 开始下一趟；已有活动趟 → 409 `TRIP_ALREADY_OPEN` 返回现有 |
| PATCH | `/outbound/:id/trips/:tripId` | `{ revision,digest, lines:[{lineId,disposition,actualPackages?,actualWeightGrams?,notShippedReason?}] , status? }` | operator/admin | 保存当前趟草稿；存在待补行可置 `weight_pending`；不改库存 |
| POST | `/outbound/:id/trips/:tripId/cancel` | `{ revision,digest,reason }` | operator/admin | 空车取消；有活动项/待归行 → 409 |
| POST | `/outbound/:id/trips/:tripId/vehicle` | `{ revision,digest,vehicleNo,reason? }` | operator/admin | 空车换车：原趟 cancelled，新建下一趟新车号，写换车历史并更新单头车号 |
| GET | `/outbound/:id/trips/vehicle-changes` | `{ items:[{oldTripNo,oldVehicleNo,newVehicleNo,reason,changedBy,changedAt}] }` | 登录 Web | 空车换车历史；只读 |

### 6.2 确认/完成/短关

- `POST /outbound/:id/confirm`、`/outbound/:id/shipments`：在 P5-0 四态请求上增加可选 `tripId`；响应 detail 增加 `tripId/tripNo`。确认后 `shipment.trip_id=trip.id`、趟次 `confirmed`。
- `POST /outbound/:id/complete`：剩余口径改为扣除行结束；仍要求剩余 0、状态 `partially_shipped`；不新增权限。
- `POST /outbound/:id/short-close`（admin）：存在活动趟次 → 409 `TRIP_ALREADY_OPEN`；否则为每行剩余写 `outbound_line_closures`，再写短关字段/状态。
- `GET /outbound/:id/shipments`：每条 item 增加 `tripId/tripNo/tripStatus`；`nextSeq` 改为下一趟号；`remaining*` 扣除行结束；新增 `lineClosures` 与 `pendingItemCount`。

### 6.3 计划变更与结束行

| 方法 | 路径 | 请求 | 权限 |
|---|---|---|---|
| POST | `/outbound/:id/plan-changes` | `{ revision,digest,reason, changes:[{kind:'add_line',productCode,plannedPackages,plannedWeightGrams,contractNo?,memo?,batchId?,grade?,measureMode?} \| {kind:'increase_line'\|'decrease_line',lineId,plannedPackages,plannedWeightGrams} \| {kind:'end_pending',lineId}] }` → `{ changeId, changeNo, order }`；一次保存可同时结束某行余量并给保留行加量 | operator/admin |
| POST | `/outbound/:id/lines/:lineId/end-pending` | `{ revision,digest,reason }` → `{ closureId, cancelledPackages, cancelledWeightGrams, order }` | operator/admin；最后一行 409 |

兼容：`PATCH /outbound/:id/plan` 继续接受既有 `{ revision, digest, plan:{ lines:[既有行] } }`，只做单行数量/合同/备注修改并写 P5-1 变更台账；请求含新增行/未知行 ID → 422 `PLAN_LINES_INVALID`，提示改用计划变更接口。

### 6.4 待归行

| 方法 | 路径 | 请求 | 权限 |
|---|---|---|---|
| GET | `/outbound/:id/trips/:tripId/pending-items` | — → `items[]` + 按商品小计 | 登录 Web |
| POST | `/outbound/:id/trips/:tripId/pending-items` | `{ productCode,barcode?,unitWeightGrams?,pieces?,batchNo?,grade?,source? }` + `Idempotency-Key` | operator/admin |
| POST | `/outbound/:id/trips/:tripId/pending-items/:itemId/assign` | `{ lineId }` | operator/admin |
| POST | `/outbound/:id/trips/:tripId/pending-items/:itemId/revoke` | `{ reason }` | operator/admin |

### 6.5 扫码/作业清单兼容

- `POST /outbound/:id/scan-records`、`/batch`、`POST /outbound/:id/work-sessions/:sid/items`：请求增加可选 `tripId`；响应增加 `tripId/tripNo`。缺省时解析活动趟；无活动趟且订单已确认时归最近确认趟并标记迟到证据；无法判定返回 422 `TRIP_REQUIRED`。
- `POST /outbound/:id/work-sessions`：创建会话时绑定活动趟；无活动趟则自动开趟；响应带 `tripId`。
- 作业清单可写守卫由「`open` 且无发货记录」改为「存在活动趟且订单为 `open/partially_shipped`」；已完成/短关/撤销的旧趟仍只读。
- `GET /outbound/:id/work-sessions`、`/work-list` 增加 `tripId/tripNo` 过滤与返回；历史 `NULL` 显示「历史未关联趟次」。

### 6.6 错误码

| code | HTTP | 场景 |
|---|---|---|
| `SCHEMA_NOT_MIGRATED` | 409 | 旧库未应用 053 调用新接口 |
| `TRIP_ALREADY_OPEN` / `TRIP_NOT_FOUND` / `TRIP_NOT_OPEN` / `TRIP_CLOSED` | 409/404 | 活动趟唯一、趟次不存在/已确认/已取消 |
| `TRIP_REQUIRED` | 422 | 迟到记录无法判定归属趟次 |
| `TRIP_ALREADY_CONFIRMED` | 409 | 重复确认同一趟 |
| `TRIP_HAS_ACTIVE_ITEMS` | 409 | 空车换车/取消时仍有有效装车项或待归行 |
| `PLAN_NOT_EDITABLE` / `PLAN_CLOSED` | 409/422 | 终态/历史单改计划 |
| `PLAN_CHANGE_EMPTY` | 422 | 无任何变更项 |
| `PLAN_BELOW_SHIPPED` / `PLAN_BELOW_LOADED` | 422 | 改后计划小于有效已发/当前趟已装 |
| `LINE_ALREADY_CLOSED` | 409 | 对已结束行再改/再装 |
| `PACKAGE_CLAIM_BUSY` | 409 | 同货主同包登记锁等待超时；稍后重试 |
| `LINE_HAS_ACTIVE_ITEMS` | 409 | 结束量小于当前趟已装有效数量 |
| `SHORT_CLOSE_ADMIN_REQUIRED` | 409 | 仓管员结束最后一行剩余 |
| `PENDING_ITEM_PRODUCT_IN_PLAN` | 422 | 待归行商品已在正式计划，应走正式行 |
| `PENDING_ITEM_PIECES_INVALID` | 422 | 有条码待归行件数不为 1 |
| `PENDING_ITEM_WEIGHT_REQUIRED` / `PENDING_ITEM_WEIGHT_INVALID` | 422 | 无条码未填单件重 / 单件重非 100 克整数倍 |
| `PENDING_ITEMS_UNASSIGNED` | 422 | 确认时仍有未归行/未撤待归行 |
| `PENDING_ITEMS_NOT_SHIPPED` | 422 | 待归行已归入本趟标记未装的行 |
| `PENDING_ITEM_LINE_MISMATCH` | 422 | 归入行商品/货主不符或行已结束 |
| `PLAN_CHANGE_DUPLICATE_LINE` | 422 | 同一行在一次变更中出现多次 |
| `PACKAGE_ALREADY_COUNTED`（扩展字段） | 409/422 | 同货主同包已在其他单/趟有效；返回原单/趟/行 |
| `LINE_NOT_IN_PLAN` / `LINE_PRODUCT_MISMATCH` / `OWNER_MISMATCH` | 422 | 沿用 P5-0 |

### 6.7 契约文件

- 新增 `packages/contracts/src/{outbound-trips,outbound-plan-changes,outbound-pending-items}.ts`；扩展 `outbound-shipments.ts`（`tripId/tripNo/tripStatus/lineClosures/pendingItemCount`）、`outbound-plan.ts`（变更请求/响应）、`work-list.ts`、`scan-workbench.ts`、`audit-registry.ts`（新动作中文名/危险标记/字段）。
- 文案集中新 `features/outbound/p5-1-copy.ts`（趟次、换车、结束待发、待归行、改计划的中文提示），不在页面散落；界面只显示中文，不显示库值/UUID/内部 ID。
- `apps/api/src/openapi.ts` 与 `npm run openapi` 同步。

## 7. Web 行为（t4）

- **出库详情**：页头下新增「趟次」区（不新增侧栏/路由）：
  - 当前趟卡片：车号（空车可改）、状态（装车中/待补重量）、开始时间、本趟已记包/吨、待归行计数；「开始下一趟」「空车换车」「取消本趟」按条件出现。
  - 历史趟表格：趟号、车号、业务日期、确认时间、包/吨、状态、发货记录链接；只读；确认趟不可编辑。
  - 原单明细表：计划、本趟已记、有效已发、剩余；行操作「结束本行待发」「查看来源」「归入待归行」。
- **改计划抽屉**（详情内，非新路由）：一次展示取消/加量/减量/新增规格；原值与新值并排；原因必填；保存前校验「不小于已发/已装」；成功后刷新趟次、剩余与工作台。
- **待归行面板**：按商品分组，显示条码/件重/包数/来源/状态；正式 006 行出现后逐项「归入本行」；未归行时确认按钮禁用并给出中文原因。
- **结束行待发**：行内操作 + 改计划抽屉两个入口共用同一接口；二次确认显示取消量、原因；最后一行时提示「整单收尾需管理员短关」并禁用仓管员提交。
- **确认弹窗**：显示「本单 · 第 N 趟」；待补重量/未归行/未装行按 P5-0 口径分列；确认后跳转发货记录。
- **列表/工作台**：出库列表状态 chip 增加「待补重量/空车取消」趟次提示（不新增状态枚举）；待发货按新剩余口径；点击定位原单/原趟。
- 视觉：沿用现有 antd/ProComponents 与 token；1440/1280 无横向滚动；只给 1440+1280 截图；不新增 UI 库/字体。

## 8. 验收映射

| 验收 | 实现点 | 验证 |
|---|---|---|
| P51-A1 多趟 | 3.1–3.3、`GET/POST /trips`、confirm `tripId` | API：两趟确认，shipment 两条、trip_id 唯一；Web E2E |
| P51-A2 空车换车 | 3.4、vehicle-change、换车表 | 空趟换车后待发不变、库存/流水零变化、旧车号留痕 |
| P51-A3 已发后换车 | 3.3/3.4 | 两趟各自车号/日期/数量 |
| P51-A4 同车两单 | 3.1、4.4、6.6 跨单查重 | 两单独立确认；同包乙单 409 |
| P51-A5 逐行结束 | 4.2、6.3 | 取消 A/C，B/D 待发；库存/流水零变化 |
| P51-A6 最后一行 | 4.2 最后一行规则、短关逐行证据 | operator 409；admin 短关成功且逐行证据 |
| P51-A7 加量/减量 | 4.1、6.3 | 低于已发/已装 422；已确认趟次不变 |
| P51-A8 006 加行归行 | 4.4、6.4 | 只扣 006；003 不变；待归行保留 |
| P51-A9 未归行确认 | 4.4、6.2 | 422 `PENDING_ITEMS_UNASSIGNED`，零写入 |
| P51-A10 包超吨少 | 既有 P5-0 四态 + 本条不改 | 按 10 包/2.8 吨确认，不强制补包 |
| P51-A11 待补重量 | 3.2、5.2 B、6.1 PATCH | 保存/刷新保留；确认 422；补齐一次确认 |
| P51-A12 迟到 | 3.5、6.5 | 归原趟证据；不增加下一趟；重试一次 |
| P51-A13 撤回重传 | 3.5 | 仍已撤回，不恢复 |
| P51-A14 并发同包 | 3.5、6.6 | 一条有效；两来源保留 |
| P51-A15 权限 | 4.2、6.3、6.6 | operator 403/409 零写入；失败尝试审计 |
| P51-A16 旧库 | 5.5 | 新接口 409；旧确认不 500 |
| P51-A17 库存零副作用 | 3/4 全链 | 指纹：aggregate/bucket/journal 零变化 |
| P51-A18 并发改计划/开趟 | 4.1、3.2、唯一键 | 同修订一成功；幂等重放；一活动趟 |

## 9. 边界与不做

- 不改 `stock_aggregate`/`stock_buckets`/`stock_journal` 结构、键、桶键、流水口径；不改报表/看板/库存页/盘点 `StockBalance`；不做在途库存、预占、锁定。
- 不迁移历史单据、不承接未完成单据；不写 `maozhi_dev_sample`/预览/生产库；不合并/推送 master（需用户明确批准）。
- 不做 P5-2 月单/跨月/按趟更正；不做 P5-3 货主能力/独立目录；不做 PDA/小程序页面与队列；不做 B9/打印；不做多租户/RBAC/审批。
- 不新造订单状态；行结束不改变订单枚举，详情以 `lineClosures` + 新剩余表达；`confirmed/short_closed` 既有语义保留。
- 不删除原计划行、不把取消量计为实发、不把待归行/扫码计入库存。

## 10. 任务拆分与写入范围

| 任务 | 写入范围 | 交付 |
|---|---|---|
| t2（backend） | `apps/api/migrations/053_*`、`apps/api/src/db/{migrate,p51-migration,schema-support}.ts`、`apps/api/src/features/trips/**`、`features/shipments/{create,read,complete,short-close,policy,openapi}.ts`、`features/outbound/{repository,read-models,rows}.ts`、`features/work-list/{commands,store}.ts`、`features/scan/{service,context}.ts`、`packages/contracts/src/{outbound-trips,outbound-shipments,index}.ts`、`apps/api/tests/{p5-1-trip*,p5-1-migration*}.ts` | 053 + 趟次/确认/发货读模型 + 会话/事实关联 + API 单测；旧库回退 |
| t3（backend） | `features/outbound/{plans,plan-controller,edit-policy,plan-changes,line-closures,pending-items}.ts`、`features/shipments/{plan,plan-lines}.ts`、`features/scan-workbench/{record,catalog,queries}.ts`、`features/web-lists/{outbound,query}.ts`、`features/workbench/{pending-query,pending}.ts`、`packages/contracts/src/{outbound-plan-changes,outbound-pending-items,outbound-plan,work-list,scan-workbench,audit-registry,index}.ts`、`apps/api/tests/{p5-1-plan*,p5-1-pending*,p5-1-cross-order*}.ts` | 计划变更/结束行/待归行/归行/跨单查重/剩余与工作台 + API 单测 |
| t4（web） | `apps/web/src/features/outbound/**`、`apps/web/src/features/work-list/**`（仅趟次展示）、`tests/e2e/**`、`tests/e2e/impact-map.json` | 趟次面板/改计划抽屉/结束行/待归行/确认守卫 + E2E + 1440/1280 截图 |
| t5（reviewer） | 只读 + 验收/评审记录 | 独立验证与评审，不得自评通过 |
| t6（backend） | `docs/P5_1_ACCEPTANCE.md`、`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`.dsh`、L3 证据 | L3/验收/台账收口；不合并 master |

t2/t3 的 contracts `index.ts` 与 `audit-registry.ts` 有交集，按任务串行，不并行改同一文件；t3 在 t2 的 053 与趟次读模型稳定后开工。

## 11. 待确认（O1–O10）

| ID | 问题 | 本文默认 | 需要谁定 |
|---|---|---|---|
| O1 | 趟次按「单」还是按「车次」建？同一车两单是否要共享一趟？ | 按单建（一张通知一张单），同车只共享车号，不共享趟次/库存/确认 | 队长/用户 |
| O2 | 仓管员结束最后一行剩余是否必须转管理员短关？ | 是；operator 409 `SHORT_CLOSE_ADMIN_REQUIRED`，admin 短关写逐行证据 | 队长/用户 |
| O3 | 有行结束证据但其他行发完时，订单是否自动/显式 `confirmed`？ | 剩余归零时按既有 `settleStatus`/`complete` 转 `confirmed`，详情单列 `lineClosures`，不新造订单状态 | 评审 |
| O4 | 减量低于当前趟已装数量是否允许（留到确认时按溢发处理）？ | 禁止，422 `PLAN_BELOW_LOADED`，要求先撤回/替换或确认 | 评审 |
| O5 | 待归行归入正式行是否生成工作项？ | 不生成；归行只做来源关联，实发仍由 Web 确认数字决定；作业项只用于正式行的扫码/选重 | 队长/t3 |
| O6 | 已装货的当前趟是否允许换车？ | 只允许空车换车；有活动装车项/待归行 409 | 用户/评审 |
| O7 | 历史会话/扫码事实如何关联趟次？ | 历史 `trip_id` 保持 NULL；新数据必填/解析；旧库旧接口不受影响 | 评审 |
| O8 | 跨单查重范围是否含已确认发货事实？ | 同货主 + 条码：活动作业项/待归行 + 已确认发货/扫码事实都算「原归属」；跨货主独立 | 队长/t3 |
| O9 | 结束行待发是否允许撤销/重开？ | P5-1 不做；误操作走管理员短关/后续批次；不新增反向接口 | 用户 |
| O10 | 工作台「待发货」是否改为剩余 >0？ | 是；剩余 0 且无活动趟的单不再计入待办，避免逐行结束后长期挂待办 | 评审 |

## 12. 建议登记 `DECISION_LOG` 的条目（P51-1…P51-15）

| ID | 决定 | 规格/实现 |
|---|---|---|
| P51-1 | 趟次是出库单内的独立实体（`order_id+trip_no`）；同车多收货方建两单、各自趟次，不共享库存/作业/确认 | `P5_1_SPEC` §2；§3.1 |
| P51-2 | 同一单最多一个活动趟；`loading/weight_pending → confirmed/cancelled`；确认后一趟一条发货记录且不可重开 | §3.2/§3.3；053 A/G |
| P51-3 | 空车换车 = 原趟 `cancelled`（保留旧车号）+ 新趟 `loading` 使用新车号；写换车记录并可由历史接口读取；已发后换车由下一趟承接，各趟保留车号/日期/数量 | §3.3/§3.4；053 F |
| P51-4 | 计划变更支持 add/increase/decrease，一次保存全成或全不成；原行/合同保留，已确认趟次不变；计划不得低于已发/已装 | §4.1；053 D/H |
| P51-5 | 结束行待发：operator 可逐行结束，记录取消量/原因/人/时间，不写库存/流水；最后一行转 admin 短关 | §5；053 E |
| P51-6 | 剩余 = max(计划 − 有效已发 − 已结束待发, 0)，包/克分别；工作台/完成/列表统一该口径 | §4.3；O3/O10 |
| P51-7 | 006 临时换规格先落「待归行」（按单/趟/货主/商品），正式加行后归行；未归行/未加行不得确认 | §4.4；053 C |
| P51-8 | 待归行/工作项/扫码事实必须绑定原单原趟原行；同一货主同包跨单/跨趟只一个有效归属；迟到只作证据 | §3.5/§4.4；O8 |
| P51-9 | 服务端保存「整趟待补重量」草稿（逐行四态），补齐后一次确认；草稿零库存 | §6；053 B |
| P51-10 | 确认接口增加可选 `tripId`，旧调用自动解析/创建隐式趟次，保持旧 Web/端兼容 | §6.2；O7 |
| P51-11 | 053 回填历史发货为 confirmed 趟次；历史会话/事实 trip_id 留空；down 有 P5-1 证据拒绝；旧库 fail closed | §5；O7 |
| P51-12 | 权限：operator 可开趟/改计划/结束非最后行/待归行/确认；admin-only 整单短关、撤销、更正、结束最后一行 | §8；`MULTI_USER_SPEC` |
| P51-13 | 本批不改库存键/桶键/`stock_journal`/报表/`StockBalance`；不设预占/在途库存；PDA/小程序冻结 | §9；`AGENTS.md` 红线 |
| P51-14 | 验收覆盖多趟/换车/同车两单/取消两款/加量/006/待补重量/迟到/重传/并发/权限/旧库/库存指纹 | §10；`P5_1_SPEC` §10 |
| P51-15 | 月单/跨月/按趟更正/重印归 P5-2；独立条码目录归 P5-3；本批不提前实现 | §9；`P5_HANDOVER_REGISTER` |

## 修订记录

- 2026-12-06 t1：创建本批理解、趟次/改货/余量模型与 053 设计；只读核对，不创建迁移、不改代码/测试/Web、不应用数据库、不合并 master。
- 2026-12-06 t2：实现 053（7 表 + 发货/会话/扫码事实/计划行关联列、历史发货回填、up/down 守卫、旧库 fail closed）与 trips API（开趟/草稿/换车/取消/读取）；确认绑定 `trip_id` 并固化本趟逐行四态；作业会话/扫码事实按趟关联、首趟确认后第二趟可写、同货主跨单同包 409、迟到事实归最近确认趟；新增 `p5-1-migration`/`p5-1-trips` 单测，调整迁移链测试的 053 down 计数与 P5-0 旧预期；不改库存写链、Web 页面、PDA/小程序。
- 2026-12-06 t2 验证：`tsc --noEmit -p apps/api` exit 0；`p5-1` 单测 6/6；迁移链/扫描/作业清单/出库/发货定向回归 39/39；P5-0 四态、多批发货、工作台、迁移 up/down 均通过。完整 API/E2E 与 Web 构建不在 t2 门禁，由 t4/t6 执行。
- 2026-12-06 t3：实现 `POST /outbound/:id/plan-changes`（加量/减量/新增规格行，原行与已确认趟次保留，低于已发 422 `PLAN_BELOW_SHIPPED`、低于当前趟已装 422 `PLAN_BELOW_LOADED`）、`POST /outbound/:id/lines/:lineId/end-pending`（仓管员可结束非最后一行，最后一行 409 `SHORT_CLOSE_ADMIN_REQUIRED`，活动装车 409 `LINE_HAS_ACTIVE_ITEMS`，零库存/流水）、006 待归行 GET/POST/assign/revoke 与确认守卫（`PENDING_ITEMS_UNASSIGNED`/`PENDING_ITEMS_NOT_SHIPPED`）；`getOrder`/发货列表/出库列表返回扣减结束量的剩余与 `cancelled/pendingClosed/origin`；短关为每个剩余行写逐行结束证据；兼容 `PATCH /outbound/:id/plan` 数量变更写同一变更台账；新增 `p5-1-plan` 单测。
- 2026-12-06 t3 验证：`tsc --noEmit -p apps/api` exit 0；`p5-1` 11/11（migration 2 + trips 4 + plan 5）；出库/发货/更正/扫描/作业清单/工作台/列表定向回归 51/51；未应用预览/样本库、未合并 master。
- 2026-12-06 t7（提交 `942f635`，按 t5 1-6 修复）：旧库条码归属守卫先判 `p51Ready` 且不 JOIN 新表；`PATCH /outbound/:id/plan` 复用计划变更守卫（已结束 409、低于已装/已发 422）；同货主同包跨单并发使用 MySQL advisory lock + 锁定读；`loadedByLine` 只算当前活动趟；已结束行确认实发 409；空车换车改为原趟 `cancelled`+下一趟新车号+`GET /outbound/:id/trips/vehicle-changes`；`clientKey` 在正式加行后重放仍幂等。新增 `p5-1-fix` 回归。
- 2026-12-06 t7 验证：`npm run typecheck`/`npm run build` exit 0；`p5-1` 18/18（fix 7 + migration 2 + trips 4 + plan 5）；定向回归 49/49；跨单并发 3 次 200/409；未改 Web、未应用预览/样本库、未合并 master。
- 2026-12-06 t10（提交 `7d4547e`，t9 F1/F2/F6/F7）：`Database.transaction` 按事务深度持有 named lock，仅最外层提交/回滚后释放（嵌套 `getOrder` 不提前释放）；工作台 pending/stale 计数改为全量剩余>0，不按 top5；`clientKey` 在趟次确认后重放仍返回原待归行；`loadedByLine` 纳入当前趟 `outbound_trip_lines` 草稿（与作业项/已归行取逐行较大值），上一趟不阻塞。新增 `p5-1-fix2` 并发回归。
- 2026-12-06 t10 验证：`npm run typecheck`/`npm run build` exit 0；`p5-1-fix2` 5/5；scan/pending 并发 3 次 200/409；工作台 7 个零剩余单不计数、正剩余 +1（HTTP API count）；未改 Web、未合并 master。
- 2026-12-06 t13（提交 `c1e3968`）：新增 `GET /outbound/trip-summaries?ids=` 只读批量趟次摘要，一次返回 found/tripStatus/tripNo/currentTrip/lastTrip/nextTripNo/tripCount，消除列表 chip 的 N+1；最多 100 个 id，空/超限 422，未知 id `found:false`，旧库 409；无写链/无迁移/不改 Web。
- 2026-12-06 t13 验证：`npm run typecheck` exit 0；`p5-1-trip-summary` 3/3；与 P5-1 fix/fix2/trips 合跑 19/19；旧库 409、空/超限 422、未知 found:false、匿名 401、PDA 403；未改 Web、无迁移/写链。
- 2026-12-06 t14（提交 `773dab5`，t12 F6/F2/F4-lite）：`addPendingItem` 的 clientKey 查询加 `order_id` 约束并先校验 trip 归属；工作台 pending/stale 候选纳入当前活动趟（即使剩余=0），`outboundActuals` 按 200 分片；F4-lite 待归行“本趟尚未建立”文案进 `copy.ts`；补充跨单 clientKey 负向/活动趟计数回归。
- 2026-12-06 t14 验证：`npm run typecheck`/`npm run build` exit 0；`p5-1-fix3` 2/2；fix3+workbench+fix2 11/11；跨单 404、活动趟计数、F4-lite copy、200 分片均通过；未合并 master。
- 2026-12-06 t10 验证：`npm run typecheck`/`npm run build` exit 0；`p5-1-fix2` 5/5；scan/pending 并发 3 次 200/409；工作台 7 个零剩余单不计数、正剩余 +1（HTTP API count）；未改 Web、未合并 master。

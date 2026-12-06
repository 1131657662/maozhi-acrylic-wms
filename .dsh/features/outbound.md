# 功能：出库

> 代码事实摘要。最后核对：2026-12-03（**P3-3b2a 出库扣桶完成并已按用户批准合并 master（merge `b167f12`，origin 同步；代码/L3 `ac1a242`；合并后收尾 `codex/p3-3b2a-closeout` 仅 docs/.dsh）**：分支 `codex/p3-3b2a-outbound-bucket`（起点 `master@ba4e510`），代码/L3 `ac1a242`；按件重行选具体桶实发/扣减/桶流水/发货桶明细/可用量/撤销与更正回原桶键 + 046 桶更正证据；t4 F1–F6、O1/O2 已修，t7 pass，L3 单测 866/866、E2E 主 413/413 + 目录 20/20；验收 `docs/P3_3B2A_ACCEPTANCE.md`。此前 P4-1 作业清单已合并 master `ee6480f`（043，详见 [work-list.md](work-list.md)）；P3-3a 已合并 master `3ace2b1`，等级依附批次）。
> 权威规格：`docs/DOMAIN_RULES.md`、`docs/OUTBOUND_FACT_SPEC.md`、`docs/B5C_SPEC.md`、`docs/P3_3A_SPEC.md`、`docs/PDA_SCAN_SPEC.md`、`docs/DEVICE_ENDPOINT_SPEC.md`（端侧目标口径，2026-12-01 生效）。

## 1. 职责

Web 建出库计划 → 端侧作业（PDA 扫码/小程序只读查询为当前；目标为 PDA 与小程序都能扫码或选件重桶，见 `DEVICE_ENDPOINT_SPEC.md`）→ Web 按**人工填写的本次实发**确认发货 → 同一事务扣库存、写流水与审计。支持分批、短关、完成、重新扫码；端侧扫码/选桶永不参与库存计算。P3-3a 起计划行可带可选批次、等级（依附批次：无批号=无等级）与计量模式（按包/吨或按件重）。**P3-3b2a 起**：按包/吨行只扣聚合层；按件重行由 Web 按具体桶选件数，服务端按桶扣减 `stock_buckets` 并写桶层流水（聚合 delta=0），发货明细带桶明细；撤销/更正只回原桶键。

### 1.1 P5-0 实发四态与归行（2026-12-05）

- 确认请求每行可带 `lineDisposition`（`shipped/not_shipped/weight_pending/unrecorded`）；省略时两个显式数字=shipped、任一空白/缺行=unrecorded；服务端绝不补 0。
- `shipped` 两值必填；`not_shipped` 只写 0/0 + `not_shipped_reason`，保留本趟发货行但不扣库存；`weight_pending`/`unrecorded` 整车确认 422 `TRIP_NOT_READY`/`ACTUAL_QUANTITY_INCOMPLETE`，零写入。`POST /outbound/:id/confirm` 与 `/shipments` 同处理器。
- 单边空白 422 `ACTUAL_QUANTITY_INCOMPLETE`；未进计划行 422 `LINE_NOT_IN_PLAN`；0 变化不写 `stock_journal`/零库存行；确认审计 `after.lineDispositions`。
- `scan-records`/`batch` 可带 `lineId`；错商品/错行 `LINE_PRODUCT_MISMATCH`、未进计划 `LINE_NOT_IN_PLAN`、跨货主 `OWNER_MISMATCH`、同包跨行/跨作业次 `PACKAGE_ALREADY_COUNTED`；同 `clientKey`/`scanFactId` 重放幂等。
- 发货读模型每行带 `lineDisposition/notShippedReason`；`not_shipped` 不可作更正目标。A5.5/A5.7（006 待归行/计划加行/归行后确认）归 P5-1。

## 2. 入口

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `POST /api/v1/outbound` | 新建计划（`createOutboundPlanSchema`，`Idempotency-Key`） |
| HTTP | `PATCH /api/v1/outbound/:id` | 编辑计划表头/行备注（`editOutboundPlanSchema`） |
| HTTP | `GET /api/v1/outbound`、`GET /api/v1/outbound/:id` | 列表/详情；PDA 渠道返回 `pdaScanProjection` 并写曝光表 |
| HTTP（PDA） | `POST /api/v1/scan/plans/:id/facts` | 上报扫码事实（`pda` 渠道） |
| HTTP（PDA） | `POST /api/v1/scan/plans/:id/submit` | 结束扫码（冻结扫码状态，不是出库） |
| HTTP | `POST /api/v1/outbound/:id/scan-reopen` | 重新开启扫码 |
| HTTP | `GET /api/v1/outbound/:id/scan-candidates` | Web 清点片段搜索候选（≥4 字、每页 20 条） |
| HTTP | `POST /api/v1/outbound/:id/scan-candidates/check` | 批量候选校验（每批 ≤100，逐条 `{barcode,acceptable,reasonCode,reason}`，只读） |
| HTTP | `GET /api/v1/outbound/:id/scan-summary` | 清点计划/已录/差额与按商品汇总 |
| HTTP | `POST /api/v1/outbound/:id/scan-records`、`.../batch`、`DELETE .../:recordId` | 清点记录增/批量/撤销 |
| HTTP | `GET /api/v1/outbound/:id/prefill` | 按扫码汇总预填实发 |
| HTTP | `GET/POST /api/v1/outbound/:id/shipments` | 发货记录 / 本次发货确认 |
| HTTP | `GET /api/v1/outbound/:id/bucket-options` | P3-3b2a 按桶实发候选：只读实桶（`is_shadow=0`、`pieces>0`），按单据仓库/货主与件重行商品/批次/等级过滤；每桶带稳定 `id`；包/吨行返回空数组；不写表不锁库存 |
| HTTP | `POST /api/v1/outbound/:id/confirm` | 与 `POST /shipments` 同处理器（兼容旧入口） |
| HTTP | `POST /api/v1/outbound/:id/complete`、`short-close` | 完成 / 短关 |
| HTTP | `PATCH /api/v1/outbound/:id/plan` | 部分发货后修改计划行 |
| HTTP | `GET /api/v1/outbound/:id/scan-records.xlsx` | 本单扫码清单导出 |
| HTTP（三端） | `GET /api/v1/outbound/:id/work-list`、`POST /work-sessions`、`POST/DELETE .../items`、`POST .../replace`、`POST .../save` | P4-1 作业清单（零库存、版本冲突 409、撤回/换包痕迹；已合并 `ee6480f`），详见 [work-list.md](work-list.md) |
| HTTP | `POST /api/v1/outbound/:id/reverse`、`void` | 撤销（已入账）/ 作废（未入账） |
| HTTP | `POST /api/v1/outbound/:id/corrections` | 数量更正 |
| HTTP | `PATCH /api/v1/outbound/:id/business-date`、`POST .../date-corrections` | 业务日期 / 日期更正 |
| Web 页面 | `apps/web/src/pages/outbound/{list,detail,edit}.tsx` | 列表、详情、编辑器 |
| Web 交互 | `apps/web/src/features/outbound/*`、`/shipments/*`、`/scan-workbench/*` | 计划、发货、清点；自定义字段表单/详情复用 `apps/web/src/features/custom-fields/*` |

## 3. 执行流程

### 3.1 新建计划（`outbound/plans.ts:24-69`）

1. 事务 + 全局创建锁（`app_meta.identity FOR UPDATE`）。
2. 幂等重放（`outbound.create`）。
3. 业务日期校验；**货主（必填 `ownerCode`，写入请求货主与名称快照，不再用默认货主）**、客户/仓库/商品必须启用，商品必须有库存资格。
4. 生成单号 `CK-YYYYMMDD-NNN`（容量 999）；写 `outbound_orders` 与 `outbound_lines`（`line_position` 从 1 开始）；主表与行上的 `customFields` 先按定义校验（`custom-fields/values.ts`），无值写 NULL（P2-4，037）。
4a. 行计量/批次（P3-3a，`document-lines/measure.ts`）：`measureMode` 缺省 `package_tonne`；批次可选，有 `batchId` 时必须属于本单货主与该行商品且启用（`LINE_BATCH_*` 422），批号写 `batch_no_snapshot`；**等级依附批次：无批号不能填等级（422 `LINE_GRADE_REQUIRES_BATCH`），有批号时等级 ≤32 字自由文本**；库层 CHECK `batch_id IS NOT NULL OR grade IS NULL`。出库计划行**不存件重明细**（实发件重归 P3-3b/P4），只校计量模式与批次组合。
5. 快照：货主名、客户名、仓库名、联系人/地址、商品名/型号/包装；车辆按需建档。
6. 审计 + 幂等结果。

Web（P2-4）：计划表单在「单据信息」后渲染主表动态字段、明细行内渲染行字段（只有启用定义时占列，表格列结构不变）；编辑计划回填主表与行字段，保存时按定义校验；详情在主表后「自定义字段」小节、明细表下方「明细自定义字段」（仅列有值行、停用历史值只读）；字段编辑不影响发货/扫码/库存。

### 3.2 编辑计划（`plans.ts:70-108`）

- 仅 `open` 且非历史来源（`source_id IS NULL`）可编辑；单号不可改；客户/仓库/货主不可改（P1-3：请求回带不同 `ownerCode` → 422 `OWNER_NOT_EDITABLE`）；明细只能改 `contract_no`/`memo`、批次/等级/计量模式（P3-3a），商品与计划数量不可改（`edit-policy.ts`）。未提交的计量字段保持原值；只有切换/新选批次时才重新校验批次归属与启用状态（批次停用后仍可改备注）。
- 自定义字段（P2-4）：未提交 `customFields` 保持原值；提交时启用字段整体替换、停用字段历史值保留（`custom-fields/values.ts`）；字段编辑不触碰发货/库存/扫码事实。Web 计划表单在「单据信息」后渲染出库主表字段、明细行内的出库明细字段（`features/custom-fields/fields.tsx`），编辑态用 `lineExtras[i].customFields` 回填；详情页按定义 `sort_order` 展示（`values.tsx`），停用字段只在有历史值时只读展示。
- Web（P3-3a）：新建与编辑计划的明细主行保持原列，批次/等级/计量模式放在每行下方的 `receipt-line-measure` 第二行；批次候选按「货主 + 行商品」查询且不展示 UUID；**等级先批号后等级：未选批次时等级禁用，切换/清空批次时清空等级；编辑页 hydrate 回显 batch+grade 不清空，清空批次保存写 `grade:null`（8c8a049 验证）**；详情页在实发明细商品单元格下方按计划行展示「批次 … · 等级 … · 按件重」。
- 使用 `revision + digest` 乐观锁（`checkRevision`）；成功后 `revision+1`。

### 3.3 扫码事实（`scan/service.ts:42-98`）

1. `lockPlan` 锁出库单。
2. 以 `hash({planId, fact})` 判定幂等：同 UUID 同正文返回当前单据；同 UUID 不同正文 409；上下文哈希不同也 409。
3. 允许状态：`open` 且未结束扫码；或已有发货记录的单据（`partially_shipped`/`confirmed`/`short_closed`）接受迟到记录，但**不产生库存变化**。
4. 解析作业上下文（原单 ERP 行/目录版本），校验条码与计划行归属。
5. 写 `scan_facts`（barcode、重量、目录版本、重量来源、设备、扫描时间、payload hash、source、attribution），写 `scan_fact_context`。
6. `revision+1` + 审计。

### 3.4 结束扫码 / 重新扫码

- 结束（`scan/freeze.ts`）：要求 `status='open'` 且未结束；置 `scan_closed_at`，`revision+1`。**不扣库存、不改变出库状态**。
- 重新扫码（`scan/reopen.ts`）：要求 `status='open'`、无发货记录、已结束扫码；清空 `scan_closed_at`。

### 3.5 Web 清点（`scan-workbench/*`）

- 可写条件（`record.ts:13-21`）：`status='open'`、非历史来源、无发货记录；追加记录还要求未结束扫码。
- 单条/批量记录复用 `scan/recordFact`：`deviceId='web-counting'`、`weightSource='catalog'`、来源 `scanner|search|paste|manual`、归属 `catalog|manual`。
- 同单据同条码只能有一条未撤销记录；撤销保留原始证据（`revoked_at`）。
- 批量接口逐条独立提交，允许部分成功。
- 粘贴候选校验（`check.ts`）：只读端点，单读快照后按目录与本单已录各一次 `IN` 查询，逐条给 `available|already_recorded|duplicate_in_request|not_in_order|bad_format` 与中文原因，判定顺序「请求内重复 → 格式 → 目录/本单商品 → 本单已录 → 可计入」；每批 ≤100、走默认 10 KiB，不写 `scan_facts`/`operation_log`/`stock`。Web 每批顺序发送，失败只重试该批。

### 3.6 预填（`outbound/controller.ts:43-58`）

- 返回 `revision`、`digest` 和每行的 `scanPackages`/`scanWeightGrams`；仅预填，不扣库存。
- 分配逻辑在 `scan-allocation.ts`：按商品汇总，再按计划行顺序分配包数，重量按包数比例四舍五入到精度。

### 3.7 本次发货确认（`shipments/create.ts:28-67`）

1. 事务内 `lockInventoryWriter` + `lockPlan`。
2. 幂等重放（`confirm` 作用域，`/shipments` 与 `/confirm` 共用键）。
3. `checkRevision` 校验版本。
4. `assertShipmentOrder`：非历史来源；状态 `open`/`partially_shipped`。
5. `validateActuals`：必须覆盖本单**每一行**、不可重复/串单；**全单全零拒绝**（`ACTUAL_EMPTY`）。
6. `validateOverages`：某行实发超过待发时必须填溢发原因（422，返回具体行）。
7. 写 `outbound_shipments`（`seq` 递增、车辆、`business_date` 默认上海日）+ `outbound_shipment_lines`。
8. 库存写入（同事务）：按包/吨行 `postInventory` 按商品汇总**负数** delta 扣 `stock` 并写聚合流水；**件重行**先按行批次/等级校验所选桶，`stock_buckets ... FOR UPDATE` 复核件数后扣桶，写 `stock_journal.inventory_layer='bucket'` 桶行（完整桶键、`pieces_delta` 负数、聚合列全 0、`order_id`/`source_line_id`/归属日）；件重行不写 `stock`、不并入聚合包数。P3-0a 起出库确认流水的 `effective_date` 取**本次发货批次** `business_date`（同单日期更正优先，无批次回退单据日期），撤销/更正取操作上海日。
9. `settleStatus`：待发为 0 → `confirmed`；否则 `partially_shipped`；同时 `COALESCE` 写入 `scan_closed_at`。
10. 审计 + 幂等结果。

### 3.8 短关 / 完成（`shipments/short-close.ts`、`complete.ts`）

- 短关：仅 `partially_shipped` 可短关；必须填原因；记录剩余包数/重量与 `short_close_reason`；**不额外扣库存**。
- 完成：所有行待发为零才可完成；`partially_shipped → confirmed`；已是 `confirmed` 时幂等返回。
- 待发计算在 `shipments/policy.ts:14-37`：计划量减去有效实发（有更正时用更正后的 effective）。

### 3.9 部分发货后改计划（`shipments/plan.ts`）

- 允许状态：`open`、`partially_shipped`；非历史来源；版本校验。
- 可改表头车辆/备注/单据类型/柜号与计划行（`updatePlanLines`）；已发记录不变。

### 3.10 撤销 / 作废 / 更正 / 日期

- 撤销：仅已入账；按原流水补偿（正数回补库存），不改原流水；写 `document_closures`。P3-3b2a 起按层校验/回补：聚合行只取 `inventory_layer='aggregate'`；件重行按完整桶键（NULL 安全）取原确认 + 前序更正桶流水，校验区间无其他动作、当前 `stock_buckets.pieces` = 最后一笔 after，写正数桶行回原桶键；混合单两层同时反向。
- 作废：仅未入账；不改库存。
- 数量更正：`document_corrections` + delta 入账，并重算有效实发（`settle-corrected-outbound`）。P3-3b2a 起件重行按原桶键的绝对件数更正（可减可增、不换桶/不加新桶键）：行级证据写 `document_correction_lines`（件数/折吨汇总），桶级变化写 046 `document_correction_bucket_lines` + 桶流水（`correction_id` 归属、`order_id=NULL`）；桶件数不足 409、换桶 422，失败整笔回滚。含桶入库单撤销/更正仍 409 延期。
- 业务日期：未入账/未发货前可直接改；已入账走后端日期更正（不产生数量差额）。

## 4. 数据流与表

| 表 | 用途 | 关键点 |
|---|---|---|
| `outbound_orders` | 计划表头 | `status`、`revision`、`source_id`、`scan_closed_at`、`short_close_*`、客户/仓库快照、`owner_code`（033 起 NOT NULL）/`owner_name_snapshot`（Web 列表 `owner` 过滤与货主显示；P1-3 起新单必须显式传 `ownerCode`）、`custom_fields`（P2-4 自定义字段值 JSON） |
| `outbound_lines` | 计划明细 | 计划包数/重量、`scan_packages`/`scan_weight_grams`、合同号/备注、`custom_fields`（P2-4 自定义字段值 JSON）；P3-3a 起 `batch_id`/`batch_no_snapshot`/`grade`（可空，**等级依附批次：无批号=无等级**）、`measure_mode`（默认 `package_tonne`），不存件重明细 |
| `scan_facts` | 扫码记录 | UUID 主键、条码、重量、目录版本、设备、payload hash；不可变 |
| `scan_fact_context` | 事实上下文 | 作业行归属、目录规格、context hash |
| `outbound_shipments` / `outbound_shipment_lines` | 分批发货 | `seq`、车辆、业务日、操作人、每行实发与溢发原因 |
| `outbound_plan_exposures` | PDA 曝光 | 计划下发即记录，防止丢响应后误判 |
| `stock` / `stock_journal` | 库存与流水 | 聚合层仅 `inventory/posting.ts` 写入；P3-3b2a 桶层由 `inventory/outbound-bucket-posting.ts` 写 `stock_buckets` + bucket 行（聚合列全 0，`order_id`/`source_line_id`，更正行为 `order_id=NULL`）。流水 P3-0a 起含业务日期 `effective_date` 与 `effective_date_source`（出库确认=批次业务日） |
| `document_correction_bucket_lines` | 046 桶层更正证据 | 完整桶键 + `pieces_before/after/delta` + `shipment_line_id`；与 `document_correction_lines` 行级证据按 `correction_id + outbound_line_id` 对应 |
| `inventory_operations` | 操作台账 | `outbound.confirm`、`outbound.reverse`、`stock.correct` |
| `document_corrections` / `document_closures` | 更正/撤销记录 | 引用原单，保留历史链 |
| `idempotent_commands` | 幂等 | `outbound.create`、`outbound.edit`、`confirm`、`freeze` 等 |

状态机（代码事实）：

```text
open --(发货, 未发完)--> partially_shipped --(发完/complete)--> confirmed
open --(发货且发完)--> confirmed
open/partially_shipped --(短关)--> short_closed
open --(作废)--> voided
confirmed --(撤销)--> cancelled
frozen：仅历史兼容，不得新增写入
scan_closed_at 独立于 status，只表示「结束扫码」
```

## 5. 依赖

- 上游：主数据、业务日期、单据编号、条码目录/事实上下文、库存资格。
- 下游：`inventory/posting.ts` 扣减；`document-lifecycle` / `corrections` / `date-corrections`；`stocktake/window.ts` 锁仓阻断；`audit`。
- 契约：`outbound-plan.ts`、`outbound-actual.ts`、`outbound-shipments.ts`、`scan-context.ts`、`scan-workbench.ts`、`inventory-posting.ts`、`document-lifecycle.ts`、`corrections.ts`。

## 6. 关键不变量与易错点

1. **扫码不扣库存**：`scan_facts` 只有计数与凭证意义；库存变化只发生在发货确认/撤销/更正/盘点。
2. **实发以人工填写为准**：不由扫码自动折算；`prefill` 只是建议值。
3. 每次发货都要锁计划 + 校验 `revision/digest`，防止并发写旧版本。
4. 全单全零发货拒绝；超过待发必须写溢发原因。
5. 短关不扣库存、不改已发记录；短关后不能再发货。
6. 已入账不能作废；只能撤销并留补偿流水。
7. 单号、客户、仓库、计划商品与数量在创建后不可改（部分发货后只能改计划行与表头有限字段）。
8. 历史单（`source_id` 非空）只读：不能再次扣库存、不能作为扫码/清点对象。
9. 批次/等级/计量模式（P3-3a）：批次可选，**等级依附批次（层级 = 商品/型号 → 批号 → 等级；无批号=无等级；有批号时等级可空=未分级）**；**不参与库存扣减、实发与待发计算**；有批次时必须属于单据货主 + 该行商品且启用；批号只由服务端回填快照。部分发货后编辑走 `PATCH /outbound/:id/plan`（只接受表头有限字段与计划包吨/合同/备注），Web 在 `partially_shipped` 时禁用批次/等级/计量控件并保留原值，避免提交 422。
10. P3-3b2a：件重行确认必须带 `buckets`，`actualPackages=Σpieces`、`actualWeightGrams=Σpieces×grams`；桶键必须与行批次/等级一致，重复桶/跨行/影子桶/缺桶均拒绝；包/吨行传桶 → 422，件重行不传桶 → 422。桶行 `packages_delta/tonnes_delta` 恒 0，不能把件数并入聚合层。
11. 撤销/更正只能回原桶键：不能换件重/批次/等级、不能新建桶；更正行级 `before/after` 是整条发货明细的件数/折吨，046 只记发生变化的桶（`delta≠0`）。
12. 桶可用量候选只是建议，确认时的 `FOR UPDATE` 复核是唯一权威；候选过期返回 409 并保留输入。
13. 更正提交全部行时，未变化的件重行返回零差额并过滤，整笔全无变化才 422；046 与桶流水按 `(correction_id,outbound_line_id)` 归属，多行同次更正不得串行。净额为零的撤销 `lines=[]` 仍可执行（只写关闭证据，不写库存流水）。
14. 046 未就绪的旧库：聚合更正/详情/发货记录可用；桶更正 409 `BUCKET_LAYER_UNSUPPORTED`，不得 500。

## 7. 已知缺口 / 待确认

- 打印（出库单/套打）未实现（B9）。
- P3-3b2a 只做出库桶：入库件重单撤销/更正仍 409；桶级盘点/报表并入/切换/全层视图归 P3-3b2b/P3-2；Web 按桶实发 UI 归 t3。
- `docs/FULLSTACK_AUDIT.md` 记录的 F11「Web 清点粘贴候选逐条串行校验」已在本分支改为批量校验（`POST /outbound/:id/scan-candidates/check`，每批 ≤100），分支 `codex/f11-paste-batch` 尚未合并；F11/F12 台账状态见 `docs/AUDIT_FINDINGS.md`。
- 「部分发货后可修改计划行」的字段范围由 `shipmentPlanSchema`（严格对象）与 `updatePlanLines` 决定：不接受 P3-3a 的批次/等级/计量字段；需要改这些字段时只能在 `open` 状态走 `PATCH /outbound/:id`。
- 扫码记录的 `payload_hash` 只覆盖 `{planId, fact}`；若上下文（作业行归属）变化，另由 `context_hash` 拦截。
## 8. P5-1 趟次、改货与余量（2026-12-06）

- 迁移 053 新增 `outbound_trips`/`outbound_trip_lines`/`outbound_pending_items`/`outbound_plan_changes`/`outbound_plan_change_lines`/`outbound_line_closures`/`outbound_trip_vehicle_changes`，并给 `outbound_shipments.trip_id`、作业会话/扫码事实/计划行加关联列；旧库未迁移时 P5-1 新接口 409 `SCHEMA_NOT_MIGRATED`，既有发货/扫码/确认/短关/更正不中断。
- 趟次：`POST/GET /outbound/:id/trips`、`GET/PATCH /outbound/:id/trips/:tripId`、`cancel`、`vehicle`；确认时绑定 `trip_id` 并固化本趟四态，一趟确认一条发货记录。空车换车=原趟 cancelled（旧车号留痕）+ 新趟 loading 新车号，`GET /outbound/:id/trips/vehicle-changes` 读历史。
- 计划变更：`POST /outbound/:id/plan-changes` 一次保存 add_line/increase/decrease/end_pending；保留原行/合同/已确认趟次；低于有效已发 `PLAN_BELOW_SHIPPED`、低于当前趟已装/草稿 `PLAN_BELOW_LOADED`；变更写头/行台账；兼容 `PATCH /outbound/:id/plan` 同步台账。
- 结束行待发：`POST /outbound/:id/lines/:lineId/end-pending` 记录取消包/吨/原因/人/时间，不写库存/流水；最后一行 409 `SHORT_CLOSE_ADMIN_REQUIRED`；活动装车/待归行 409 `LINE_HAS_ACTIVE_ITEMS`；短关为剩余行写逐行结束证据。
- 006 待归行：`GET/POST /outbound/:id/trips/:tripId/pending-items` + assign/revoke；未归行/归入未装行确认 422；正式加行后归行，确认只扣 006 实际量；clientKey 重放同 ID，跨单 tripId+ck 404。
- 读模型：详情/发货/出库列表剩余 = max(计划 − 有效已发 − 已结束待发, 0)；`GET /outbound/trip-summaries?ids=` 批量 chip 摘要（最多 100，未知 found:false）；工作台 pending/stale 全量剩余>0 或存在 activeTrip，API count 与 Web 可见规则一致。
- 不变量：只读/作业/计划/待归行/结束行均不写 `stock`/`stock_buckets`/`stock_journal`/发货；库存只由 Web 确认在单事务写入；PDA/小程序冻结，仅保持旧报文兼容。
- 状态：产品 `8d720c17` / L3 `bf8f9d1`，已合并 master `335a2178`（--no-ff，origin 同步）；053 已应用预览 `maozhi_preview_ee33f6c8441a55c0`（trips=8，库存指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0）；L3 单测 978/978、E2E 主 449/449 + 目录 20/20、flaky 0；下一批 P5-2。

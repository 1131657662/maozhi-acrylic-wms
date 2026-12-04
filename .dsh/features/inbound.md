# 功能：入库

> 代码事实摘要。最后核对：2026-12-02（P3-3a 已合并 master：merge `3ace2b1`；等级依附批次；t7/t10 复审 pass、t9 `8c8a049`；docs merge `679b014`；Web t2 `985104b`、修复 t5 `42addb8`、t4 `d74196c`/`d0345cf`/`b20f029`/`591b553`），此前 `747e36d`，分支 `codex/p3-3a-line-batch-grade`。
> 权威规格：`docs/DOMAIN_RULES.md`、`docs/INBOUND_*`、`docs/P3_3A_SPEC.md`、`docs/UX_STANDARDS.md`。

## 1. 职责

Web 端登记入库单（仓库、货主、业务日期、车辆、多行商品），**每行二选一计量**：按包/吨（录包数 + 本行总吨数）或按件重（逐件录人工单件重量，件数与总重量自动统计，100 克精度）；**不扫码、不用统一件重推算总重量**。P3-3a 起每行还可带可选批次、等级（层级 = 商品/型号 → 批号 → 等级，**等级依附批次：无批号=无等级**）与计量模式。**P3-3b1 起一行一层**：`package_tonne` 行只写 `stock` 聚合层；`piece_weight` 行确认时只写 `stock_buckets` 件重桶层与桶层流水，聚合 delta 恒 0，不重复计入。登记后处于「待确认」，必须由 Web 明确确认才在事务内写库存、流水与审计。货主字段为 `ownerCode`；`supplierCode` 仅作一个兼容阶段的旧请求别名读入并映射到货主，不双写。

## 2. 入口

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `POST /api/v1/inbound` | 登记入库，body 由 `createInboundSchema` 校验，`Idempotency-Key` 必填 UUID |
| HTTP | `POST /api/v1/inbound/:id/confirm` | 明确确认入账 |
| HTTP | `GET /api/v1/inbound`、`GET /api/v1/inbound/:id` | 列表/详情（`inboundListQuerySchema`、`inboundReceiptSchema`） |
| HTTP | `POST /api/v1/inbound/:id/reverse`、`POST /api/v1/inbound/:id/void` | 撤销（已入账）/ 作废（未入账），见 `document-lifecycle` |
| HTTP | `POST /api/v1/inbound/:id/corrections` | 已入账数量更正，见 `corrections` |
| HTTP | `PATCH /api/v1/inbound/:id/business-date` | 未入账前直接改业务日期 |
| Web 页面 | `apps/web/src/pages/inbound/{index,new,detail}.tsx` | 列表、登记、详情 |
| Web 交互 | `apps/web/src/features/inbound/*` | 表单、明细行、详情操作；自定义字段表单/详情复用 `apps/web/src/features/custom-fields/*` |

渠道：全部写操作要求 `web` 渠道（`routes.ts:75-78`）。

## 3. 执行流程

### 3.1 登记（`create.ts:17-68`）

1. 开启事务，先对 `app_meta.identity` 行 `FOR UPDATE`（全局创建锁）。
2. `replayCommand('inbound.create', key, payload)`：同键同正文直接返回首次结果；同键不同正文 409。
3. `validateBusinessDate` 校验业务日期。
4. `activeMaster` 校验货主、仓库、每个商品存在且启用；P1-3 起 G0 已放开，任何启用货主都可建单（停用货主 409 `MASTER_DATA_INACTIVE`），不再写默认货主。
5. 生成 `id`（UUID）与单号：`allocateNumber(tx,'inbound', payload.receiptNo, 上海日)`；`RK-YYYYMMDD-NNN`，容量 999。
6. 解析车辆（`resolveDocumentVehicle`），必要时建档并记 `inbound_vehicle_uses`。
7. 写 `inbound_receipts`（状态 `pending`/`pending`）与 `inbound_lines`（行 ID `${receiptId}-NN`）；主表与行上的 `customFields` 先按 `custom_field_defs` 校验（`custom-fields/values.ts`，必填/数字小数位/选项/日期/布尔、未知或停用 key 422 中文），无值写 NULL（P2-4，037）。
7a. 行计量/批次（P3-3a，`document-lines/measure.ts`）：`measureMode` 缺省 `package_tonne`；按包/吨行不得带件重明细；按件重行必须带 `pieceWeightsGrams`（逐件整数克、100 的整数倍、单件 ≤2000 kg、单行 ≤10000 件），且件数=包数、Σ件重=总重量。批次可选：有 `batchId` 时必须属于本单货主与该行商品且启用（`LINE_BATCH_*` 422），批号写 `batch_no_snapshot`；**等级依附批次：无批号不能填等级（422 `LINE_GRADE_REQUIRES_BATCH`），有批号时等级为 ≤32 字自由文本（空=未分级，不做白名单）**；库层 CHECK `batch_id IS NOT NULL OR grade IS NULL` 兜底。
8. 行级 `requireInventoryProduct`：商品必须有库存资格（`inventory_eligible=1`）且启用。
9. `captureInboundSnapshots`：写入货主名（`owner_name_snapshot`）、仓库名、联系人、商品名/型号/包装类型快照。
10. 读回详情 → 写 `operation_log`（含业务日期确认信息）→ 保存幂等结果。

Web（P2-4）：表单「单据信息」后渲染主表动态字段，明细行内渲染行字段（只有启用定义时才占单元格，无定义/全停用整块不渲染，表格列结构不变）；详情在主表后「自定义字段」小节、明细表下方「明细自定义字段」（仅列有值行，空值「—」，数字带单位/小数位，停用历史值标「已停用」只读）。Web 入库列表行不返回 `customFields`（列表不展示字段值，`rowTokens` 与选中导出同形），详情与 `/api/v1/inbound` 列表仍返回。

Web（P3-3a）：登记明细的主行保持原有 6 列（序号/商品/包数/总重量/行备注/操作），批次、等级、计量模式（按件重时还有件重明细）放在每行下方的 `receipt-line-measure` 第二行，避免 1440/1280 整页横向滚动。批次候选按「货主 + 行商品」查询 `/master/batches`（只提供启用批次，当前已选批次即使停用也回显批号、不展示 UUID）；**等级先批号后等级：未选批次时等级禁用，切换/清空批次时清空等级；模板复制/编辑回填的 hydrate 不清空等级（8c8a049 验证）**，候选为 `batchGradeSuggestions` 常量 + 自由输入；切到按件重后件数与总重量由件重明细自动写入且主行输入禁用，弹窗按完全相等的单件重量归组累计、可增删组。详情行的商品单元格下方展示「批次 … · 等级 … · 按件重」与件重摘要；模板复制带入批次/等级/计量/件重（复制行同样保留），新单仍由服务端重新校验批次归属与启用。

### 3.2 确认（`confirm.ts:10-43`）

1. 事务内先 `lockInventoryWriter`（`app_meta.identity FOR UPDATE`）。
2. `replayCommand('inbound.confirm', key, {id})`。
3. `SELECT ... FOR UPDATE` 锁单据；`source_id !== null` 或 `posting_state='legacy'` 一律拒绝（历史单只读）。
4. 要求 `posting_state='pending'` 且 `status='pending'`，否则 `ALREADY_CONFIRMED`。
5. `createOperation('inbound.confirm', ...)` 写 `inventory_operations`。
6. 计算一次归属日 `effectiveDateFor`（入库确认取单据有效业务日期），按行分两层：
   - `package_tonne` 行走 `postInboundLines`：校验仓库/商品/余额/非负/精度，更新 `stock` 并写 `inventory_layer='aggregate'` 流水；
   - `piece_weight` 行走 `postInboundBuckets`（`inventory/bucket-posting.ts`）：按「仓+货主+商品 UUID+可选批次+可选等级+具体克重」分组，同克重合并件数，`SELECT ... FOR UPDATE` 取桶前件数后 upsert `stock_buckets`（只写 `is_shadow=0` 实桶），并逐桶写 `inventory_layer='bucket'` 流水（`pieces_delta/before/after`、克重、聚合 delta 与 before/after 全 0）。
   两层共用同一 `inventory_operations` 事务；仓库盘点窗口、商品库存资格、会计期间守卫在两层都执行。
7. 更新单据 `status='confirmed'`、`posting_state='confirmed'`、记录 `confirmation_operation_id`。
8. 写审计、保存幂等结果。

### 3.3 撤销 / 作废（`document-lifecycle/execute.ts`）

- 作废（`void`）：仅未入账；不改库存，只置终态并写 `document_closures`。
- 撤销（`reverse`）：已入账；按原流水逐行生成**补偿流水**（负数 delta），不改原流水/原单号；写 `document_corrections.offset_operation_id` 关联。
- **P3-3b2c 件重桶撤销/更正（已完成并已按用户批准以 FL-11 例外合并 master `7bba0e1b`，origin 同步；代码/L3 `3ffa048c`；L3 单测 901/901、E2E 主 425/426（FL-11 例外，保持 OPEN）+ 目录 20/20）**：含 `piece_weight` 行的入库单按**完整原桶键**反向补偿（`inventory_layer='bucket'`、只回原桶、不写聚合层、不改原桶件重）；净额为零的桶键跳过，全单净额为零仍允许撤销但不写库存流水；聚合/桶混合单在同一事务内两层分别反向。确认操作/原确认桶行/前序更正证据不足、同桶键后续仍有库存动作或当前桶件数与最后流水不一致时保持阻断（`ORIGINAL_EVIDENCE_MISSING`/`DOWNSTREAM_DEPENDENCY`/`STOCK_EVIDENCE_MISMATCH`）；`BUCKET_LAYER_UNSUPPORTED` 对入库不再返回。
- 执行前 `lifecyclePreview` 校验允许性、token（防陈旧预览）；事务内先锁库存写入者与单据。

### 3.4 数量更正（`corrections/create.ts`）

- 生成 `document_corrections`（单号 `GZ-...`）+ `document_correction_lines`，记录 before/after/delta。
- 按包/吨行沿用 `postInboundLines` 按差额入账聚合层；按件重行按**原确认桶键**填写更正后绝对件数（未列出的原桶键按 0，禁止换桶/加桶/改具体件重，只能撤销重录），服务端按「原确认 + 前序更正」算有效件数并只写差额到 `stock_buckets` + 桶层流水（`correction_id`、`source_line_id`、`inbound_receipt_id=NULL`、聚合列 0）；行级证据继续写 `document_correction_lines` 的包/吨汇总，不写 046（046 只属于出库）。
- Web：入库详情/列表「数量更正」抽屉对件重行展示原桶键、原单件数、当前有效件数与更正后件数（1 件 = 1 包，折吨随件数变化）；撤销抽屉按层展示聚合/桶的当前、反向与补偿后数量；不新增路由/侧栏/权限点。
- 不覆盖原值；单据 `correction_revision+1`。
- 同一订单行在一张更正单中不能重复（422 `CORRECTION_ORDER_LINE_DUPLICATE`）。

## 4. 数据流与表

| 表 | 用途 | 关键点 |
|---|---|---|
| `inbound_receipts` | 表头 | `receipt_no` 唯一；`status`、`posting_state`、`source_id`（历史来源）、`confirmation_operation_id`、快照字段、`custom_fields`（P2-4 自定义字段值 JSON，空为 NULL） |
| `inbound_lines` | 明细 | 行 ID `${receiptId}-NN`；`packages`、`weight_tonnes`、商品快照、行备注、`custom_fields`（P2-4）；P3-3a 起 `batch_id`/`batch_no_snapshot`/`grade`（可空，**等级依附批次：无批号=无等级**）、`measure_mode`（`package_tonne`/`piece_weight`，默认前者）、`piece_weights_json`（仅按件重行，整数克数组） |
| `inbound_vehicle_uses` / `master_vehicles` | 车辆使用记录 | 首次使用建档并累计 `use_count` |
| `stock` | 库存格 | 主键逻辑为 `(warehouse_code, product_code)` + 软删标识；由 `inventory/posting.ts` 写入 |
| `stock_journal` | 流水 | 每次变化一行，含 before/after、operation、来源单据与行；P3-0a 起含 `effective_date`/`effective_date_source`；P3-3b1 起含 `inventory_layer`（aggregate/bucket）、桶键（`product_id`/`batch_id`/`grade`/`piece_weight_grams`）与 `pieces_*`；桶行聚合 delta 恒 0 |
| `stock_buckets` | 件重桶 | 键 = 仓+货主+商品 UUID+可选批次+可选等级+具体克重（生成列把 NULL 归一）；`pieces`、`is_shadow`、`switch_run_id`；只由入库确认/撤销、入库件重更正、切换工具、实盘写，影子桶不计入任何库存口径 |
| `inventory_operations` | 操作台账 | 类型 `inbound.confirm`、`inbound.reverse`、`stock.correct` 等 |
| `operation_log` | 审计 | before/after 投影 |
| `idempotent_commands` | 幂等 | `inbound.create`、`inbound.confirm` 等作用域 |
| `document_closures` | 撤销/作废记录 | 原操作、补偿操作、原因、操作人 |
| `document_corrections` | 更正记录 | 引用原单，保留历史链 |

状态机（代码事实）：

```text
pending(--confirm--> confirmed
pending(--void--> voided
confirmed(--reverse--> cancelled（posting_state=reversed）
legacy 只读：source_id 非空 / posting_state='legacy'
```

## 5. 依赖

- 上游：主数据（`master-data/catalogs.ts`、`vehicles.ts`）、业务日期策略、单据编号、商品库存资格。
- 下游：`inventory/posting.ts` 写库存与流水；`document-lifecycle` 撤销；`corrections` 更正；`audit` 写日志；`stocktake/window.ts` 在库存写入时阻断盘点中的仓库。
- 契约：`packages/contracts/src/inbound.ts`、`document-types.ts`、`snapshots.ts`。

## 6. 关键不变量与易错点

1. 登记**不写库存**；只有 `confirm` 才入账。
1a. **一行一层**：`package_tonne` 行只写聚合层，`piece_weight` 行只写桶层；两层都不得重复计入同一行。撤销/更正只回**原桶键**（不得换桶/加桶），净额为零不写库存行，纯桶单的撤销/更正不得改 `stock` 聚合层。
2. 入库**不扫码**；不要从条码目录或统一件重推算重量。按件重模式只认逐件录入的单件重量（件数与总重量由它统计），不做区间/档位，也不用统一件重反推。
3. 历史单（`source_id` 非空或 `posting_state='legacy'`）不能再次确认。
4. 确认必须在同一事务内完成：操作、库存、流水、状态、审计、幂等结果，缺一不可。
5. 撤销用补偿流水，**不改原流水、不复用原单号**；作废只允许未入账。
6. 盘点进行中的仓库禁止入库确认（`assertWarehouseOpen`）。
7. 行 ID 是 `${receiptId}-NN` 的字符串，不是 UUID；下游按 `source_line_id` 引用。
8. 自定义字段（P2-4）：登记表单在「单据信息」后、明细前渲染入库主表字段，明细行内渲染入库明细字段（没有启用定义时整块与行内单元格都不渲染）；只把启用定义放进新表单，必填前端先拦、服务端再校验；值不参与库存、确认、状态与数量计算。详情页按 `sort_order` 展示，停用字段只在有历史值时以「已停用」只读展示（`features/custom-fields/*`）。
9. 批次/等级/计量模式（P3-3a）：批次可选（空=未分批），**等级依附批次（层级 = 商品/型号 → 批号 → 等级；无批号=无等级；有批号时等级可空=未分级）**；有批次时必须属于单据货主 + 该行商品且启用；批号只由服务端回填快照，客户端不得直写 `batchNo`；件重必须是 100 克的整数倍且允许无批次。**这些维度都不进库存键**：确认入库仍只写 `stock`/`stock_journal` 的包数与吨数，不改库存聚合口径。

## 7. 已知缺口 / 待确认

- `docs/FULLSTACK_AUDIT.md` F04 记录：合法多行入库请求可能超过全局 10KB JSON 限额；代码中 `/api/v1/inbound` 已被标记为 `bulkJson` 路由（`app.ts:37-40`），但该审计结论是否已随后续修复失效，需按最新测试确认。
- 打印入库单未实现（计划 B9，`docs/PRINT_SPEC.md`）。
- 入库单的「退货入库」等单据类型已落库（`inboundBillType`），但对应业务分支未在本文件范围内核实。

# P5-0 实账一致性：本批理解 + 052 迁移设计

> 批次：P5-0（[P5 交接登记](../../P5_HANDOVER_REGISTER.md) 顺序 3），规格 [P5_0_SPEC.md](../../P5_0_SPEC.md)。
> 基线：`master@23b9b61a`（P3-2 closeout merge）；`apps/api/migrations` 最新为 `051_stock_view_drop`，**下一号 052 未被占用**。
> **迁移判断：本批需要 052**（发货行实发状态 + 盘盈发现行实际货主）。**t1 只交本批理解与设计**：不创建 `052_*.sql`、不改 `migrate.ts`/业务代码/测试/Web、不应用任何库、不合并 master；052 与 API 由 t2/t3 实现，Web 由 t4 实现，L3/收口由 t6 执行。
> 冻结边界：PDA/微信小程序页面、P5-1 趟次/变更计划/行余量、P5-2 月单、P5-3 独立条码目录均不在本批。
> 状态（2026-12-05 t1）：工作区当前 HEAD 为 `ce1460c1`（`codex/p3-2-stock-balance`），另有 8 个未提交 docs 改动与若干未跟踪预览文件（微信设计稿，非本批）；`master@23b9b61a` 已含 P3-2。**在该工作区直接 `checkout -b` 到 master 会与未提交的 `docs/DECISION_LOG.md` 冲突**，见 §9 O4；本文件作为新文件写入工作区，不改任何未提交文件。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 只读核对 | ① `git log`/分支：`master@23b9b61a`（merge: P3-2 closeout），当前检出分支 `codex/p3-2-stock-balance`，HEAD `ce1460c1`；② `apps/api/migrations` 最新 `051_stock_view_drop`（P3-2 已合并），**052 可用**；③ `IMPLEMENTATION_PLAN` 中 P3-2 已完成、P5-0「待 P3-2 合并」；P5-0 尚无实现行；④ `DECISION_LOG` 本批相关生效决定：EP-1/EP-2/EP-3/EP-5（端侧只交作业结果、Web 唯一确认、扫码不参与库存）、P3-0a/b（入账日与截止库存）、P3-3b2a（按桶实发/撤销/更正）、P4-1（作业清单 043）、2026-12-05 的「现场装车明细由 Web 采用并确认」「同车混合装货」「合同号可空」「逐行收尾/整趟待补重量」「装车差额由经办人决定」；⑤ 本批规格：`P5_0_SPEC.md`、`OUTBOUND_FACT_SPEC.md`、`P5_HANDOVER_REGISTER.md` §3、`DEVICE_ENDPOINT_SPEC.md` §5.1、`MULTI_OWNER_SPEC` §18 红线。 |
| 范围 | ① **四态实发**：`shipped / not_shipped / weight_pending / unrecorded` 在 API、Web、审计、发货记录中可区分，空白不补 0；② **确认守卫**：整车确认只接受 shipped/not_shipped，任何 weight_pending/unrecorded 整笔 422 零写入；③ **同品多行归行**：扫码/作业项必须绑定原计划行，错行/跨货主/重复包有 API 负向用例；④ **003→006 错规格**：服务端拒绝错行、错规格、未进正式计划；⑤ **一致性**：逐桶更正、商品下拉按货主、盘盈归实际货主、工作台分项计数与跳转一致；⑥ 052 迁移与回退守卫。 |
| 涉及文件（设计） | 迁移：`apps/api/migrations/052_*.{up,down}.sql`、`apps/api/src/db/{migrate,p50-migration,schema-support}.ts`；确认/发货：`apps/api/src/features/shipments/{create,policy,read,controller}.ts`、`features/outbound/{shipments,bucket-actuals,repository,original-actual}.ts`、`features/corrections/{shipment-basis,effective,shipment-evidence}.ts`、`features/document-lifecycle/{shipment-proof,outbound-bucket-proof}.ts`；扫描/作业：`features/scan-workbench/{record,batch,catalog,queries}.ts`、`features/work-list/{commands,store}.ts`；盘盈：`features/stocktake/{owner-guard,discovery-validation,discovery-read,discovery-command}.ts`、`features/inventory/discovery-posting.ts`；工作台/列表：`features/workbench/{pending-query,pending}.ts`、`features/web-lists/{inbound,outbound,query}.ts`；契约：`packages/contracts/src/{outbound-actual,outbound-shipments,scan-workbench,work-list,web-list-query,workbench,index}.ts`；Web：`apps/web/src/features/outbound/{shipment-entry,actual-lines,actual-form,actual-confirm-content,shipment-difference,shipment-records,plan-fields,confirm}.tsx`、`apps/web/src/features/{scan-workbench,work-list}/**`、`apps/web/src/features/inbound/editor-lines.tsx`、`apps/web/src/features/workbench/{display,todos,kpis}.tsx`、`apps/web/src/features/master-data/select.tsx` 使用方。 |
| 必须守住的不变量 | ① 扫码/作业清单只形成作业结果，不写库存；库存只由 Web 确认在**同一事务**写扣减、流水、发货记录与审计；② 未装行与空白行零库存、零流水、零发货数量；③ `not_shipped` 必须保留本趟记录（发货行 0/0 + 原因 + 审计），不得删除行或改写计划；④ 同一条码/同一包在同一出库单内只能有一个有效归行，不静默改行、不按商品平摊；⑤ 历史 0/0 实发保持原值，不被重新解释为空白；⑥ 052 不改变库存键、桶键、报表/工作台读口径、`StockBalance` 与库存指纹；⑦ 端侧不确认、不扣库存；PDA/小程序页面零改动。 |
| 明确不做 | P5-1：趟次对象、正式变更计划加行/取消行、行余量结束、服务端「整趟待补重量」草稿、006 持久化「待对应计划行」与归行端点（见 §9 O1）；P5-2：月单/跨月；P5-3：按货主独立条码目录、货主能力档案；PDA/小程序页面与队列；B9 积木报表；库存键/桶键/报表口径/`stock_journal` 结构；历史单据迁移；P5-0-D1 小程序查车（保持 OPEN）；`maozhi_dev_sample`/预览/生产库写入；合并/推送 master。 |
| 验证 | L0 `npm run check:preflight`；052 up/down/再 up 隔离库演练（结构、回填、约束、触发器、回退守卫、库存指纹）；定向 API 单测（四态确认、未装行、待补重量 422、幂等、归行/错规格/重复包、盘盈货主、工作台计数、逐桶更正）；L1 受影响 E2E（出库确认/列表、清点工作台、作业清单、库存、盘点、工作台、入库/出库开单）；t4 Web E2E + 1440/1280 截图（新增状态控件与列表入口）；L2 `npm run build`；L3 由 t6 按纪律各一次完整 test/E2E。 |
| 任务拆分（预计提交） | t2：052 + 四态契约/确认/发货读写/证据 + API 单测（1 迁移提交 + 1–2 API 提交）；t3：归行/003-006/重复包/盘盈货主/工作台查询 + API 单测（1–2 提交）；t4：Web 四态、归行入口、商品下拉、工作台跳转 + E2E/impact-map + 截图（1–2 提交）；t5：独立验证与评审；t6：L3/验收/台账/.dsh 收口。分支必须从 `master@23b9b61a` 新建，不回补。 |

### 1.1 规格与当前实现的关键落差

`P5_0_SPEC` 已把“空白不是 0”定为 P5-0 口径，但现有确认链路仍按“每行都必须有两个数字，空白在 Web 提交前转 0”实现；`OUTBOUND_FACT_SPEC` §5 的旧“空白按 0 提交”注记已被 P5-0 取代，规格内部以 P5-0 为准。`P5_0_SPEC` §8 把“正式变更计划”留给 P5-1，但 §5 的 P50-A5.5/A5.7 期待 006 的“待归行/归行后确认”，两者存在范围张力，本文按“P5-0 只做服务端拒绝与零写入”落设计，并把持久化待归行列为 O1 待队长确认。

## 2. 现状（只读核对）

### 2.1 确认链路

`POST /outbound/:id/confirm` 与 `POST /outbound/:id/shipments` 共用 `features/shipments/create.ts#confirmShipment`：

1. `lockInventoryWriter` → `lockPlan` → `replayCommand('confirm', key, payload)`；payload 目前是 `[id,{revision,digest},lines,(vehicleNo/businessDate/backdate)]`。
2. `assertShipmentOrder`：`source_id` 必须为空、状态只能是 `open/partially_shipped`；`checkRevision` 比对 revision/digest。
3. `validateActuals`（`features/outbound/shipments.ts`）：请求行集合必须**恰好等于**计划行集合（缺行/重复/他单行 → `ACTUAL_LINES_INVALID`）；全单 0/0 → `ACTUAL_EMPTY`。
4. `validateOverages`：超过待发且未填 `overageReason` → `OVERAGE_REASON_REQUIRED`。
5. `validateBucketActuals`：件重行必须选桶且合计等于行实发；包/吨行禁止带桶；当前把 `0/0` 视作“本行未发”并允许无桶。
6. `postShipment`：`createOperation('outbound.confirm')` → `createShipment` 为**每一行**插一条 `outbound_shipment_lines(packages,weight_grams)` → `shipmentStockChanges` 汇总**每个商品**（含 0 变化）→ `postInventory` → `postOutboundBuckets` → `settleStatus`（剩余全 0 则 `confirmed`，否则 `partially_shipped`）→ 审计。
7. `read.ts#shipmentList` 按 `outbound_shipments`/`outbound_shipment_lines` 组装发货记录；`outbound/lines.actual_*` 是发货行 + 更正的 SQL 汇总读模型（`web-lists/outbound-actual.ts`、`outbound/original-actual.ts`），**不是独立列**。

### 2.2 Web 实发表单的“空白转零”

`apps/web/src/features/outbound/shipment-entry.tsx` 当前：

- `actualPackages: values?.[index]?.actualPackages ?? 0`；
- `actualWeightGrams: tonnesDeltaToGrams(values?.[index]?.actualWeightTonnes ?? 0)`；
- `active = lines.filter((line) => line.actualPackages || line.actualWeightGrams)`；
- 只有 `active.length` 才打开确认弹窗，请求固定带 `lines` 全量且数字非空。

`actual-lines.tsx` 的 `InputNumber` 允许清空但提交时被转 0；`actual-confirm-content.tsx` 直接对 `actualPackages/actualWeightGrams` 求和。这正是 P50-A1/A2 的根因：包数 1、吨位留空会变成 `1 包 / 0 吨`，而不是 422。

### 2.3 归行、错规格与同包双计

- `scan-workbench/record.ts#addScanRecord` 只接收 `{barcode,productCode,source}`，`catalog.ts#selectedLine` 按商品取**第一行**，没有 `lineId`；同品多行时扫码事实只能落到首行，无法证明“归属乙行”。
- `catalog.ts#barcodeEntry` 只校验目录映射商品是否等于 `productCode`，不校验订单行货主/商品，也不区分“商品不在本单计划”与“绑定错行”；错误码统一 `PRODUCT_MISMATCH`。
- `scan_facts` 唯一键是 `(plan_id,barcode)`（018），同一单同一条码第二次提交返回 `DUPLICATE_BARCODE`；`scan_fact_context.outbound_line_id` 为 `NOT NULL`，没有未绑定行/待归行的持久化位置。
- `work-list/commands.ts#applyAdd` 已要求 `lineId` 且校验行属于本单；但 `resolveWeight` 在 `scanFactId` 分支只校验 fact 属于本单、barcode 一致，**不校验 fact 条码映射商品与目标行商品一致**；条码分支用 `barcodeEntry(..., line.productCode)`，错商品会抛 `PRODUCT_MISMATCH`。
- 同一单活动条码重复（跨行/跨作业次）当前返回 `DUPLICATE_BARCODE`（`applyAdd` 的 order-wide `outbound_work_items WHERE order_id=? AND barcode=? AND status='active'`），不是规格要求的 `PACKAGE_ALREADY_COUNTED`；同 `clientKey`/`scanFactId` 重放返回 `outcome:'duplicate'`（幂等，符合 P50-A5.8）。
- 结论：已有“行”概念（043/作业清单），缺“错行/错规格/重复包”的稳定错误码与“扫码事实必须绑定行”的强制校验；没有 006 未进计划的持久化待归行。

### 2.4 盘盈、工作台、商品下拉

- 盘盈：`stocktake_discovery_lines`（025）只有 `warehouse_code/product_code/packages/weight_grams/reason`，**没有货主列**；`inventory/discovery-posting.ts` 用 `stocktake/owner-guard.ts#resolvedOwnerSql` 取“有库存的唯一货主，否则默认货主”，空库存格会回退默认货主。商品本身已有 `master_products.owner_code`（034），但盘盈不使用它 → P50-A8 根因。
- 工作台：`features/workbench/pending-query.ts` 计数口径是 `source_del_flag=0 AND source_id IS NULL`，出库 `status IN ('open','frozen','partially_shipped')`；Web `features/workbench/display.ts` 的入口是 `/outbound?status=open`，`todos.tsx` 的出库组是 `/outbound`（全部）、超时组也是 `/outbound`。出库列表 `status` 只能单值（`features/web-lists/query.ts#statusFilter`），且列表默认包含历史来源单。因此：计数包含部分发货、链接只显示计划中/全部 → 分项计数与列表总数不一致（P50-A9）。
- 商品下拉：`MasterSelect` 已支持 `owner?: string[]`，`useMasterOptions` 对 `catalog==='products'` 会把 owner 传给列表 API，`master-data/search-query.ts` 也按 owner 过滤；服务端 `activeProduct(code, expectedOwnerCode)` 对跨货主商品返回 `LINE_PRODUCT_OWNER_MISMATCH`。但出库 `plan-fields.tsx` 的 `MasterSelect catalog="products"` 没有传 `owner`，入库 `editor-lines.tsx` 也没有，因此下拉仍跨货主（P50-A7 根因，纯 Web 过滤缺口）。

### 2.5 数据表现状

| 表 | 现状 | 与本批关系 |
|---|---|---|
| `outbound_shipment_lines`（016） | `shipment_id/order_line_id/packages/weight_grams/overage_reason`；`UNIQUE(shipment_id,order_line_id)`；无状态/未装原因列 | 052 加 `line_disposition`、`not_shipped_reason` |
| `outbound_shipments` | 每确认一次一行，`seq` 即本趟；`scan_closed_at` 在确认时补 | 不改 |
| `outbound_lines` | `scan_packages/scan_weight_grams` 快照、`actual_*` 读模型 | 不改 |
| `outbound_work_sessions/items/events`（043） | 作业项按行绑定；活动项按订单+条码唯一（应用层）；无行级四态 | 归行校验在此层加强；四态草稿不落库 |
| `scan_facts/scan_fact_context`（006/018） | 事实按 `(plan_id,barcode)` 唯一；上下文行 `NOT NULL` | 不加未绑定行；006 待归行见 O1 |
| `stocktake_discovery_lines`（025） | 无 `owner_code`；有 insert/update/delete 触发器 | 052 加 `owner_code` 并扩 update 触发器不可改写 |
| `stock_aggregate`/`stock_buckets`/`stock_journal` | P3-2 后完整 `StockBalance` 读模型 | **零结构/零口径改动** |

### 2.6 现状缺陷清单

| ID | 缺陷 | 证据 | 影响验收 |
|---|---|---|---|
| S1 | Web 空白转 0 | `shipment-entry.tsx` 的 `?? 0`；`actual-confirm-content.tsx` 求和 | P50-A1/A2/A4 |
| S2 | 契约不允许 `null`，缺行=422 `ACTUAL_LINES_INVALID` | `packages/contracts/src/outbound-actual.ts` 的 `nonnegative()` 非空；`validateActuals` 要求全行 | P50-A1/A2/A4 |
| S3 | 没有四态字段/状态，确认只认数字 | `actualQuantitySchema` 无 `lineDisposition`；`outbound_shipment_lines` 无状态列 | P50-A3/A4/A5 |
| S4 | 0/0 行仍写 0 变化聚合/流水，0/0 商品可能被创建零库存行并触发该库存格的循环盘点暂停 | `createShipment` 每行插入；`shipmentStockChanges` 不过滤 0；`postInventory` 逐条写 | P50-A3 |
| S5 | 未装行不能保留本趟记录 | 发货行只能表达 0/0，无法区分“明确未装”与“0 包 0 吨实发” | P50-A3/A5 |
| S6 | 扫码不能绑定具体行；同品多行落到首行 | `record.ts` 无 `lineId`；`selectedLine` 取首行 | P50-A5.1/A5.4 |
| S7 | 作业项 `scanFactId` 分支不校验 fact 商品与行商品 | `work-list/commands.ts#resolveWeight` | P50-A5.2 |
| S8 | 重复包错误码是 `DUPLICATE_BARCODE`，不是 `PACKAGE_ALREADY_COUNTED` | `applyAdd`/`record.ts` | P50-A5.4 |
| S9 | 006 未进计划没有 `LINE_NOT_IN_PLAN`，也没有稳定“待归行” | `selectedLine` 只抛 `PRODUCT_MISMATCH`；`scan_fact_context` 行 `NOT NULL` | P50-A5.5/5.6/5.7（部分待定） |
| S10 | 盘盈空库存格回退默认货主 | `resolvedOwnerSql` 的 `defaultOwnerSql()` 兜底 | P50-A8 |
| S11 | 工作台计数包含部分发货/排除历史，链接只到 `status=open` 或全部 | `pending-query.ts` vs `display.ts`/`todos.tsx`/`statusFilter` | P50-A9 |
| S12 | 出库/入库商品下拉未按当前货主过滤 | `plan-fields.tsx`/`editor-lines.tsx` 未传 `owner`；`MasterSelect`/API 已支持 | P50-A7 |

## 3. 四态实发模型

### 3.1 状态

| 状态 | 含义 | 允许确认 | 发货行 | 库存/流水 | 本趟记录 |
|---|---|---|---|---|---|
| `shipped` | 本趟实发包数、实发重量都已明确 | 是 | 写 `packages/weight_grams`，`line_disposition='shipped'` | 按实发扣聚合/桶层 | 正常发货记录 |
| `not_shipped` | 本趟明确未装该行 | 是（本行不参与） | 写 `0/0`，`line_disposition='not_shipped'`，可带原因 | 零变化、零流水 | 保留本趟 0/0 行 + 原因 |
| `weight_pending` | 已装，但包数或重量尚未补齐 | 否 | 不写 | 零变化 | Web 表单草稿 + 作业清单；服务端草稿归 P5-1 |
| `unrecorded` | 尚无装车记录，也未声明未装 | 否 | 不写 | 零变化 | 仅 Web 当前表单/草稿 |

规则：

1. 前端输入框空白必须保持 `null`，不得在提交前转 `0`；`0` 只表示经办人明确输入 0。
2. 服务端不得把 `null`/缺字段按 0 处理；也不得用计划量/均重补实发。
3. `not_shipped` 不得带非零实发；`shipped` 必须两个数字都非空；`weight_pending`/`unrecorded` 不得进入写库路径。
4. 整车确认要求所有计划行要么 `shipped` 要么 `not_shipped`；任一 `weight_pending`/`unrecorded` → 422，整笔零写入。
5. 已确认的 `not_shipped` 不是 0 发货；后续要发只能下一趟或更正/撤销（现有链路）。
6. 历史 `0/0` 发货行一律按 `shipped` 解释（迁移默认值），不重新解释为空白；只有新建/重开确认应用四态。

### 3.2 请求状态归一（t2 实现口径）

对每个请求行（`lineDisposition` 可省略，兼容旧请求）：

| 输入 | 归一结果 | 处理 |
|---|---|---|
| `lineDisposition='shipped'`，两数字均非空 | shipped | 校验通过后写发货行/扣减 |
| `lineDisposition='shipped'`，任一为空 | shipped + 不完整 | 422 `ACTUAL_QUANTITY_INCOMPLETE` |
| 省略状态，两数字均非空（含显式 0/0） | shipped（旧契约显式值） | 走 shipped；显式 0/0 是“本趟不发”的旧表达 |
| 省略状态，一空一有值 | 不完整 | 422 `ACTUAL_QUANTITY_INCOMPLETE`（P50-A1/A2） |
| 省略状态，两空/缺行 | unrecorded | 422 `TRIP_NOT_READY`，返回行号 |
| `lineDisposition='not_shipped'`，无正值/0 | not_shipped | 归一为 0/0，写状态行 |
| `lineDisposition='not_shipped'`，任一正值 | 非法 | 422 `ACTUAL_QUANTITY_INVALID` |
| `lineDisposition='weight_pending'`，两空 | weight_pending | 422 `TRIP_NOT_READY` |
| `lineDisposition='weight_pending'`，一空一有值 | weight_pending + 不完整 | 422 `ACTUAL_QUANTITY_INCOMPLETE`（P50-A4 只要求 422） |
| `lineDisposition='weight_pending'/'unrecorded'`，两数字均非空 | 状态矛盾 | 422 `TRIP_NOT_READY`（状态是权威，不自动改 shipped） |
| 缺行（请求未带该 lineId） | unrecorded | 422 `TRIP_NOT_READY` |
| 重复 lineId | 非法 | 422 `ACTUAL_LINES_INVALID` |
| 请求 lineId 不在本单计划 | 非法 | 422 `LINE_NOT_IN_PLAN`（006 未进正式计划） |

说明（**待确认 O2**）：规格字面是“未带状态的行视为 unrecorded”。为兼容现有大量 API 测试/旧 Web 调用，本文建议“省略状态 + 两个显式数字 = shipped”，只在空白/缺行时按 unrecorded 拒绝。这既满足“空白不补 0”，也不把旧客户端的显式 0 误判为空白。若队长/评审要求字面 unrecorded，t2 统一给全部确认测试补 `lineDisposition`，并同步 Web。

### 3.3 服务端校验顺序（确定错误码稳定）

1. 行集合：重复/非法 → `ACTUAL_LINES_INVALID`；未知 lineId → `LINE_NOT_IN_PLAN`。
2. 逐行状态归一（§3.2），收集不完整/待定/非法行。
3. `ACTUAL_QUANTITY_INCOMPLETE`（一个数字为空）优先于 `TRIP_NOT_READY`，保证 P50-A1/A2 的字段级定位。
4. `TRIP_NOT_READY`（weight_pending/unrecorded/缺行）：返回 `lines[{lineNo,lineId,productName,disposition,reason}]` 与 `fields[{path:['lines',i,'lineDisposition'],message}]`，**未发生任何写入**。
5. `ACTUAL_QUANTITY_INVALID`（not_shipped 带正值、shipped 带 `notShippedReason`、not_shipped 带 `buckets` 等）。
6. 溢发原因（仅 shipped 行）→ `OVERAGE_REASON_REQUIRED`。
7. 件重桶（仅 shipped 行）→ 现有 `BUCKET_REQUIRED/BUCKET_QUANTITY_MISMATCH/BUCKET_SCOPE_MISMATCH/BUCKET_KEY_INVALID/BUCKET_NOT_ALLOWED`。
8. 全单无任何正值（全 not_shipped/显式 0）→ `ACTUAL_EMPTY`。
9. 进入事务写库。

所有校验必须在 `createShipment`/库存写入之前完成；`AppError` 抛出由事务回滚，保证“报错零写入”。

### 3.4 写库与读模型

- `createShipment` 为每一行插入发货行：`shipped` 用实际值，`not_shipped` 用 `0/0 + reason`；`weight_pending/unrecorded` 永远到不了这里。
- `shipmentStockChanges`：跳过 `line_disposition!='shipped'` 的行；**同时过滤 `packagesDelta===0 && weightDeltaGrams===0`**，避免 0 变化聚合行/流水和零库存行（S4）。
- `bucketChangesFor`：只处理 shipped 且带桶的件重行；not_shipped 不产生桶变化。
- `assertAggregateCellsOpen`/`assertBucketCellsOpen` 只看到 shipped 行的库存格，因此 B 行被循环盘点暂停时，A 行 + B 行 not_shipped 的整车仍可确认（P50-A3）；全仓盘点 `assertWarehouseOpen` 仍按整仓拦截，不变。
- `settleStatus` 不变：按实际已发（not_shipped 计 0）判断 `confirmed`/`partially_shipped`；全 not_shipped 已被 `ACTUAL_EMPTY` 拒绝。
- 审计 `outbound.confirm` 的 `after` 增加 `lineDispositions:[{lineId,lineNo,disposition,packages,weightGrams,reason}]`，满足“审计中可区分四态”；`before/after` 不得写 UUID 到业务列表（审计原始数据折叠区例外）。
- 确认成功后的重复确认仍由 `replayCommand` 返回首次 `Detail`，`not_shipped` 不改变幂等语义；payload 增加状态字段后，旧幂等键与新正文不同会被 `IDEMPOTENCY_CONFLICT` 拒绝，属预期。
- `scan_packages/scan_weight_grams` 快照继续只写首次确认（`COALESCE`），not_shipped 行也保留扫码快照供追溯；`OUTBOUND_FACT_SPEC` §10 的读模型不变。

### 3.5 发货记录、更正与证据的适配

- `shipments/read.ts#shipmentList` 每条发货行的响应增加 `lineDisposition`、`notShippedReason`；`shipmentSchema.lines` 同步。0/0 行不参与合计（现有 reduce 天然成立），但详情要显示“本趟未装”。
- `corrections/shipment-basis.ts` 增加 `disposition` 并保留全部发货行（`shipmentList` 依赖它取每行 effective/original）；`corrections/effective.ts` 对 `disposition!='shipped'` 的更正目标抛 `CORRECTION_EVIDENCE_INVALID`（或新增 422 `SHIPMENT_LINE_NOT_SHIPPED`），Web 更正抽屉不展示 not_shipped 行。
- `corrections/shipment-evidence.ts#shipmentMatches` 的聚合期望必须排除 not_shipped 行（否则 0/0 商品组多出无流水的期望组，整单证据判失败）；`originalShipmentEvidence` 的件重行 0/0 分支已跳过桶流水，保持。
- `document-lifecycle/outbound-bucket-proof.ts` 的 0/0 件重行已跳过桶流水；包/吨证据经 `shipmentMatches` 修复后覆盖。
- `outbound/original-actual.ts`、`web-lists/outbound-actual.ts`、`outbound-lines` 的 `actual_*` 汇总天然不受 0/0 影响。
- `verify-owner-base.sql` 的 `SUM(packages)` 不受 0/0 影响；库存指纹应为 0 变化。

## 4. 052 迁移设计

### 4.1 判断

- 需要 052，归 P5-0；编号紧接 051（P3-2 已合并），不预占、不跳号。
- 052 只加 **发货行状态** 与 **盘盈发现行实际货主**；不新建表、不改库存/桶/流水/报表结构、不新增 operation_type。
- 052 的 down 有数据守卫；up 前有 preflight；应用后库存指纹必须与 051 一致。

### 4.2 A：`outbound_shipment_lines` 四态持久化

```sql
ALTER TABLE outbound_shipment_lines
  ADD COLUMN line_disposition VARCHAR(16) NOT NULL DEFAULT 'shipped' AFTER order_line_id,
  ADD COLUMN not_shipped_reason VARCHAR(500) NULL AFTER overage_reason,
  ADD CONSTRAINT shipment_line_disposition_chk
    CHECK (line_disposition IN ('shipped','not_shipped')),
  ADD CONSTRAINT shipment_line_not_shipped_chk
    CHECK (line_disposition='shipped' OR (packages=0 AND weight_grams=0)),
  ADD CONSTRAINT shipment_line_not_shipped_reason_chk
    CHECK (not_shipped_reason IS NULL OR line_disposition='not_shipped');
```

- 回填：`DEFAULT 'shipped'` 对现有行生效；历史 0/0 保持 `shipped`（§3.1 规则 6）。不需要额外 UPDATE。
- `not_shipped` 只允许 0/0；`shipped` 允许 0/0（旧显式 0）或正值。
- 不加新索引：现有 `shipment_line_order(order_line_id,shipment_id)` 与按 shipment 读取足够；本表按趟 1–50 行。
- down（顺序）：先 `guardP5_0Down`，再 `DROP CHECK`×3、`DROP COLUMN not_shipped_reason`、`DROP COLUMN line_disposition`。
- down 守卫：存在 `line_disposition='not_shipped' OR not_shipped_reason IS NOT NULL` → 拒绝回退（本趟未装证据会丢失）。

### 4.3 B：`stocktake_discovery_lines` 实际货主

```sql
ALTER TABLE stocktake_discovery_lines ADD COLUMN owner_code VARCHAR(80) NULL AFTER warehouse_code;
-- preflight：商品必须能解析货主；否则整个 052 中止，零结构
UPDATE stocktake_discovery_lines d JOIN master_products p ON p.code=d.product_code
  SET d.owner_code=p.owner_code;
ALTER TABLE stocktake_discovery_lines
  MODIFY COLUMN owner_code VARCHAR(80) NOT NULL,
  ADD CONSTRAINT stocktake_discovery_owner_fk
    FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT;
```

- 货主来源：创建盘盈行时取 `master_products.owner_code`（商品属于哪个货主，盘盈就归哪个货主），不再依赖 `resolvedOwnerSql` 的默认货主兜底；写入时校验商品启用/有库存资格（现有 `validateDiscoveryProduct`）且货主启用。
- 触发器：025 的 `stocktake_discovery_update` 必须重建，把 `owner_code` 加入不可改写字段（`NEW.owner_code<>OLD.owner_code` → SIGNAL），与现有 `id/stocktake_id/warehouse_code/product_code/actor/created_at/version` 同等保护；insert/delete 触发器不变。
- 读模型：`discoverySchema` 增加 `ownerCode/ownerName`；`discovery-read.ts` join `master_owners` 显示名称（不展示编码）；Web 盘盈抽屉显示“实际货主”只读。
- 过账：`inventory/discovery-posting.ts` 的 `lockDiscoveries`、`changed`、分页写批次改用 `d.owner_code`（并校验货主存在/启用），不再对盘盈行调用 `resolvedOwnerSql`；`resolvedOwnerSql` 仍用于库存快照/盘点创建等**有库存行**的场景，不改其既有口径。
- `assertStocktakeOwnerUnique`（G1）保留：盘盈行仍不得跨货主歧义；已有库存的商品不能作为盘盈行（现有 `DISCOVERY_STOCK_EXISTS`）。
- down：存在任意 `stocktake_discovery_lines` 行 → 拒绝（丢货主证据）；否则先恢复 025 原 update 触发器，再 `DROP FOREIGN KEY`、`DROP COLUMN owner_code`。

### 4.4 注册、preflight 与 down 守卫

- `apps/api/src/db/migrate.ts` 增加 `{ id: '052_p50_ledger_disposition', guardedTables: [] }`；`guardedTables` 不用（两张表都可能已有合法数据），改由 `guardP5_0Down` 做精确证据判断。
- 新增 `apps/api/src/db/p50-migration.ts`：
  - `preflightP5_0Up(connection)`：校验 052 列不存在/未半应用；校验所有 `stocktake_discovery_lines` 的 `product_code` 都能在 `master_products` 解析且 `owner_code` 非空（否则 throw「拒绝迁移 052：盘盈发现行商品无法解析货主」）；校验 `outbound_shipment_lines` 现无 `line_disposition`（幂等/半应用保护）。
  - `guardP5_0Down(connection)`：§4.2/§4.3 两项证据任一存在 → throw；错误文案包含表名与原因。
- `schema-support.ts` 增加 `shipmentDispositionReady(db)`（`SHOW COLUMNS FROM outbound_shipment_lines LIKE 'line_disposition'`，仅缓存 true）与 `discoveryOwnerReady(db)`（`SHOW COLUMNS FROM stocktake_discovery_lines LIKE 'owner_code'`）。
- 旧库（未应用 052）行为：
  - 确认：纯 `shipped` 请求照旧工作（插入列清单按 ready 分支，不写 disposition）；带 `not_shipped` → 409 `SCHEMA_NOT_MIGRATED`（中文提示先应用 052），零写入。
  - 发货读模型：`lineDisposition` 缺省 `'shipped'`，`notShippedReason` 为 null。
  - 证据/更正：`shipmentBasis` 的 disposition 用 `'shipped'` 字面量；`shipmentMatches` 不做过滤（旧库没有 not_shipped）。
  - 盘盈：`owner_code` 缺列时回退 `master_products.owner_code`（读/过账均可用），不 409；新库用持久化列。这样旧库测试仍可跑，且 P50-A8 在 052 后由列证明。

### 4.5 迁移测试与回退链影响

- 新增 `apps/api/tests/p5-0-migration.test.ts`（隔离库）：
  1. up 后列/类型/默认值/CHK 存在；既有发货行全部 `shipped`；库存/流水/单据指纹不变（至少 `outbound_shipment_lines` 行数与值、`stock_aggregate` 包吨、`stock_journal` 行数）。
  2. `not_shipped` 仅允许 0/0；`not_shipped_reason` 只能挂在 not_shipped；shipped 带原因被拒绝。
  3. 盘盈行 owner 回填 = 商品 owner；无法解析商品 → preflight 拒绝且零 DDL；update 触发器拒绝改 owner。
  4. down：有 not_shipped/原因 → 拒绝；有盘盈行 → 拒绝；空表 → down/再 up 结构与约束还原、指纹不变。
  5. 旧库（migrate 到 051）确认 shipped 成功/not_shipped 409、盘盈回退商品货主。
- 回退链：051 之后新增 052，所有“从全量 schema 连续 `migrateDown` 到某目标”的测试序列各多一步（grep 现有 11 个含 `051 删除 stock 兼容视图` 的序列文件 + 其他到 051 的序列），在序列前加 `await migrateDown(...); // 052 ...` 并更新注释；不得改断言覆盖。
- 迁移注册后 `npm run openapi` 不需要变更（052 不改响应形状以外的 API 契约；确认契约变化在 t2 单独跑）。

## 5. 接口、契约与错误码

### 5.1 确认接口（`POST /outbound/:id/confirm`，别名 `POST /outbound/:id/shipments`）

请求（`shipmentInputSchema = confirmOutboundSchema.extend({vehicleNo,businessDate,backdateConfirmed})`）：

```json
{
  "revision": 12,
  "digest": "…64hex…",
  "vehicleNo": "沪A12345",
  "lines": [
    { "lineId": "L1", "lineDisposition": "shipped", "actualPackages": 16, "actualWeightGrams": 5123000, "overageReason": null },
    { "lineId": "L2", "lineDisposition": "not_shipped", "actualPackages": null, "actualWeightGrams": null, "notShippedReason": "上游取消本趟" },
    { "lineId": "L3", "lineDisposition": "weight_pending", "actualPackages": 10, "actualWeightGrams": null }
  ]
}
```

- `actualPackages`/`actualWeightGrams` 改为 `nullable`（缺省 null），`notShippedReason` 新增；`lineDisposition` 可选（见 §3.2/O2）。
- `actualWeightGrams` 仍为 100g 整数倍；`actualPackages` 非负整数；上限沿用 `OUTBOUND_ACTUAL_MAX_*`。
- 同一请求重试只生效一次；成功后重复确认返回首次 `Detail`。
- 响应仍为 `detailSchema`；发货记录读模型（`GET /outbound/:id/shipments`）增加每行 disposition；`GET` 的合计字段口径不变。

### 5.2 错误码（新增/调整）

| 错误码 | 状态 | 触发 | data |
|---|---|---|---|
| `ACTUAL_QUANTITY_INCOMPLETE` | 422 | shipped/weight_pending 只有一个数字；显式 shipped 缺任一 | `lines[{lineNo,lineId}], fields[{path:['lines',i,'actualPackages'\|'actualWeightGrams'],message}]` |
| `ACTUAL_QUANTITY_INVALID` | 422 | not_shipped 带正值/带桶/带过量原因；状态矛盾 | `lines[...]` |
| `TRIP_NOT_READY` | 422 | 存在 weight_pending/unrecorded/缺行 | `lines[{lineNo,lineId,productName,disposition,reason}], fields[...]` |
| `LINE_NOT_IN_PLAN` | 422 | 确认行/扫码商品/作业行不在本单计划（006 未进正式计划） | `productCode, productName?, barcode?, lineId?` |
| `LINE_PRODUCT_MISMATCH` | 422 | 扫码/作业项绑定的行商品 ≠ 条码目录映射商品或请求商品 | `barcode, barcodeProduct:{code,name}, lineNo, lineProduct:{code,name}` |
| `PACKAGE_ALREADY_COUNTED` | 422 | 同单同一活动条码已绑定另一行/另一作业次 | `barcode, originalLineNo, originalSessionId?` |
| `OWNER_MISMATCH` | 422 | 条码映射商品货主 ≠ 单据货主（跨货主扫码） | `barcodeOwner, orderOwner` |
| `ACTUAL_EMPTY` | 422 | 全单无任何正值（全 not_shipped/显式 0） | 现有 |
| `ACTUAL_LINES_INVALID` | 422 | 重复 lineId / 非法行集合 | 现有 |
| `OVERAGE_REASON_REQUIRED` | 422 | shipped 超待发未填原因 | 现有 |
| `SCHEMA_NOT_MIGRATED` | 409 | 旧库收到 not_shipped | 现有模式 |

保留现有 `PLAN_CLOSED/LEGACY_ORDER/PERIOD_CLOSED/WAREHOUSE_STOCKTAKE_PAUSED/CYCLE_COUNT_CELL_PAUSED/INSUFFICIENT_STOCK/INSUFFICIENT_BUCKET_STOCK/IDEMPOTENCY_CONFLICT` 等，不改变触发条件。

### 5.3 扫码记录（`POST /outbound/:id/scan-records`、`/batch`）

- 请求增加可选 `lineId`（单条与批量每条）；缺省时按 `productCode` 取首行（旧行为）。
- 校验顺序：
  1. 单据可写（现有 `writableOrder`）与幂等（`replayCommand`）。
  2. 若带 `lineId`：行不在本单 → `LINE_NOT_IN_PLAN`；`line.productCode !== productCode` → `LINE_PRODUCT_MISMATCH`。
  3. 若不带 `lineId`：`productCode` 不在本单计划 → `LINE_NOT_IN_PLAN`（006 未进计划）；否则取首行。
  4. 条码目录精确命中（`UNKNOWN_BARCODE` 保留）；先判映射商品货主 ≠ 单据货主 → `OWNER_MISMATCH`；再判映射商品 ≠ 目标行商品 → `LINE_PRODUCT_MISMATCH`。
  5. 同单同条码已存在：同一行 → 现有 `DUPLICATE_BARCODE`（已录入/已撤销）；不同行且活动 → `PACKAGE_ALREADY_COUNTED`，不写新事实、不改原行。
- 批量逐条返回，`scanRecordResultSchema` 增加可选 `errorCode`，Web 用 `errorCode` 映射中文提示；部分成功语义不变。
- 仍不写库存；事实/上下文正文不可变；重试幂等。

### 5.4 作业清单（`POST /outbound/:id/work-sessions/:sid/items` 及 replace/save）

- `lineId` 已必填；新增：
  - `scanFactId` 分支：按 fact 的 `catalog_version+barcode` 查 `catalog_entries.legacy_product_code`，映射商品与目标行不同 → `LINE_PRODUCT_MISMATCH`；映射商品货主与单据货主不同 → `OWNER_MISMATCH`；无映射（manual）允许，保持人工归属。
  - 条码分支：错误码从 `PRODUCT_MISMATCH` 调整为 `LINE_PRODUCT_MISMATCH`（行已明确），并补货主校验。
  - 同一活动条码跨行/跨作业次 → `PACKAGE_ALREADY_COUNTED`（替换 `DUPLICATE_BARCODE` 的业务错误码，文案保留原行号）；同 `clientKey/scanFactId` 重放仍返回 `outcome:'duplicate'`，不新增有效项。
  - 撤回/替换仍保留原项、UUID、撤回人/时间；`replace` 换到另一行时先撞 `PACKAGE_ALREADY_COUNTED`，不静默改行（P50-A5.4）。
- `workListLineSchema` 增加 `contractNo/memo`（来自 `outbound_lines`），用于同品多行在 Web 上区分；`store.ts#loadLines/toWorkListLine` 同步。无迁移。
- 作业清单仍零库存/零流水；发货后只读。

### 5.5 列表与工作台查询

- `webOutboundQuerySchema.quickStatus` 增加 `'pending'`：服务端展开为 `o.status IN ('open','partially_shipped','frozen') AND o.source_id IS NULL`；用于“待发货”入口，保证计数与列表总数一致。
- `webInboundQuerySchema` 增加 `history: 'live'|'all'`（默认 all）：`live` → `r.source_id IS NULL`；工作台待确认入库链接带 `history=live`。
- `webOutboundQuerySchema` 增加 `stale: literal('true')`（可选）：`o.scan_closed_at IS NOT NULL AND o.scan_closed_at <= UTC_TIMESTAMP - INTERVAL ? DAY`，阈值复用 `WORKBENCH.staleDays`；`quickStatus=pending` + `stale=true` 精确对应工作台超时组。
- 工作台 Web 入口（`display.ts#paths`/`todos.tsx`）：
  - 待确认入库 → `/inbound?postingState=pending&history=live`
  - 待发货（KPI 出库/待办出库组）→ `/outbound?quickStatus=pending`
  - 已扫码超时 → `/outbound?quickStatus=pending&stale=true`
  - 出库状态 chips 增加“待发货”（value `pending`），用户切其他 chip 时 `pending` 被替换；`stale` 为附加条件，切换 chip 时 t4 需从 URL 清除 `stale`，避免隐藏条件残留。
- 工作台计数查询 `pending-query.ts` 不变口径（`source_id IS NULL` + 状态集合 + 扫码超时）；列表新参数与之一一对应。
- `待确认` KPI 总数仍 = 待确认入库 + 未完成出库；分项链接各自一致；“今日收发”口径不变。

### 5.6 盘盈契约

- `discoverySchema` 增加 `ownerCode`（string）与 `ownerName`（string|null）；`POST/PATCH/DELETE /stocktakes/:id/discoveries` 请求不变（货主由商品派生，不让用户选错）；响应返回实际货主。
- `discoveryState`/`preview`/`post` 用 `d.owner_code`；盘盈过账后 `stock_aggregate.owner_code` 必须等于该值（P50-A8 验收）。
- 旧库（052 前）读/过账用商品 owner 兜底，行为与迁移后一致（新库多一层持久化证据）。

### 5.7 Web 行为（t4）

1. **实发表单**：每行状态选择“实发 / 本趟未装 / 待补重量”，未选择=尚无记录；输入框空白保持 null，占位符改为“—”而不是 0；not_shipped 禁用数量输入并可填原因；shipped 两值必填；weight_pending 允许一个值并提示“不能整车确认，可暂存补齐”；确认弹窗只汇总 shipped 行，列出 not_shipped 行与差异；422 `TRIP_NOT_READY/ACTUAL_QUANTITY_INCOMPLETE` 在弹窗内按行显示且保留表单（暂存）。
2. **发货记录**：每趟明细显示“本趟未装”标签与原因，0/0 行不参与合计但保留在记录里；已确认后只读。
3. **归行**：清点工作台增加目标行选择（行号 + 商品 + 合同号/备注 + 待发量），扫码/粘贴/作业项都带 `lineId`；同品多行默认不自动选首行；错行/重复包 422 原样展示，原记录保留。作业清单面板复用其按行加入/替换入口。
4. **商品下拉**：出库/入库新单的 `MasterSelect catalog="products"` 传 `owner={[ownerCode]}`，未选货主时禁用并提示“请先选择货主”；切换货主时清空商品/批次/等级并提示重选；服务端 `LINE_PRODUCT_OWNER_MISMATCH` 作为兜底。
5. **工作台跳转**：按 §5.5 更新 `paths`/KPI/待办组链接；`DocumentConditions` 能显示附加条件（至少不隐藏 `stale` 的含义）；E2E 断言“点出库只见对应单、总数与计数一致”。
6. **盘点盘盈**：盘盈抽屉显示实际货主（只读，来自商品），列表/导出带实际货主；不新增货主选择。
7. **文案**：只显示业务中文；状态/原因/错误提示走文案表；不展示 UUID/内部编码；新增标签“本趟未装/待补重量/尚无记录”。
8. **组件**：沿用 antd/ProComponents；状态选择优先用现有 Select/Segmented（无需新库）；颜色只用 token。

## 6. 验收映射

| 验收 | 场景 | 归属 | 证据/判定 |
|---|---|---|---|
| P50-A1 | 余额 1 包/301kg，只填 1 包、吨位留空 | t2 API + t4 Web | 422 `ACTUAL_QUANTITY_INCOMPLETE`；不出现 0 包/301kg；库存/流水/发货行零变化；Web 行级错误定位 |
| P50-A2 | 只填吨位、包数留空 | t2 + t4 | 422；不按均重补包数；零写入 |
| P50-A3 | not_shipped 行 + shipped 行 | t2 API + t4 | 只扣 shipped 行；not_shipped 零流水/零库存但保留 0/0 发货行；构造 B 行循环盘点 cell 暂停，A+B(not_shipped) 确认成功（不挡 A）；同商品零变化不写流水 |
| P50-A4 | 一行 weight_pending，其他行齐全 | t2 API + t4 | 确认 422 `ACTUAL_QUANTITY_INCOMPLETE`/`TRIP_NOT_READY`；Web 保留表单草稿并可补齐后一次确认；服务端零写入 |
| P50-A5.1 | `scan-records` productCode=006 绑定 003 行 | t3 | 422 `LINE_PRODUCT_MISMATCH`；不写事实/作业项；库存零变化 |
| P50-A5.2 | 006 原始扫码记录挂到 003 行（作业项） | t3 | 422 `LINE_PRODUCT_MISMATCH`；原记录保留、清单不变 |
| P50-A5.3 | 货主 A 的完整码在货主 B 单据扫码 | t3 | 422 `PRODUCT_MISMATCH`/`OWNER_MISMATCH`/未找到；不跨货主命中 |
| P50-A5.4 | 同单同品两行，条码先乙后甲 | t3 + t4 | 422 `PACKAGE_ALREADY_COUNTED`；原行保留；甲乙小计都不变 |
| P50-A5.5 | 明确 006、按本货主目录扫，尚未进计划 | **O1 待定** | 若按本文默认：拒绝并提示先改计划（不持久化待归行）；若纳入 P5-0，需新增待归行存储/读取/归行端点，见 O1 |
| P50-A5.6 | 006 未进正式计划直接确认 | t3 | 422 `LINE_NOT_IN_PLAN`；零写入；提示先改计划/归行 |
| P50-A5.7 | 正式计划已加 006 行后归行并确认 | **P5-1**（计划加行） | P5-0 用测试夹具插入 006 计划行验证“绑定 006 行只扣 006”，Web 加行留 P5-1 |
| P50-A5.8 | 同一包重试/离线补传两次 | t3 | 幂等；有效数量只计一次；不新增有效作业项；原记录保留 |
| P50-A6 | 299/300/301 各 1 包更正为 300×3 | t3（API 证据） | 逐桶更正：299 −1、300 +2、301 −1，净 0；不得因合计相同跳过；桶流水/046 证据逐桶可对 |
| P50-A7 | 商品下拉只出现当前货主商品 | t4（Web）+ t3/t4 API 回归 | 出库/入库新单按货主过滤；同名不跨货主；直接调用 API 跨货主商品仍 422 `LINE_PRODUCT_OWNER_MISMATCH` |
| P50-A8 | 非默认货主盘盈 | t3 | 盘盈行 `owner_code` = 商品货主；过账后 `stock_aggregate` 归实际货主，不回退默认货主；读模型/导出显示实际货主 |
| P50-A9 | 工作台待确认/待继续发货计数与跳转 | t3 API + t4 Web | `quickStatus=pending` 总数 = 列表 total；入库 `postingState=pending&history=live` 同；超时组 `stale=true` 同；点出库只见对应单 |
| P50-A10 | 已发最后一包仍余重量 | t2 API + t4 | 保留实发与原账，status 仍 `partially_shipped`，剩余重量显示尾差；不自动抹平/补包 |
| P5-0-D1 | 小程序查车旧响应覆盖 | 延期 OPEN | 不在本批修；验收报告单列，不计入通过 |

出口（`P5_0_SPEC` §10）对应：四态可见（§3–§5）、空白不补 0（A1/A2）、未装不挡行（A3）、归行/重复包/错规格负向（A5.1–5.4/5.6/5.8）、逐桶/商品/货主/工作台（A6–A9）、D1 单列、P3-2 底座不变（§4 指纹）。

补充：P50-A3 的“该行盘点暂停不挡另一行”按**循环盘点 cell 暂停**验收（`CYCLE_COUNT_CELL_PAUSED` 只匹配 shipped 行的库存格）；全仓盘点 `WAREHOUSE_STOCKTAKE_PAUSED` 仍按设计暂停整仓写入，不在本批改变（如需“全仓盘点期间允许未暂停行发货”，属盘点口径变更，留 P5-1/盘点专项）。

## 7. 留到下一批与范围边界

### 7.1 下一批

| 去向 | 内容 | 原因 |
|---|---|---|
| P5-1 | 趟次对象；服务端“整趟待补重量”草稿；正式变更计划（加 006 行/取消行/结束行待发）；持久化“006 待对应计划行”与归行端点；行余量/跨月余量 | 需要“趟次 + 计划变更”模型，P5-0 只在现有发货记录上落四态，不新建趟次 |
| P5-2 | 月单/对账/跨月取数 | 依赖 P5-1 趟次与行余量 |
| P5-3 | 按货主独立条码目录（跨货主同码并存、目录按货主解析）、货主能力档案、第三家货主验收 | 当前条码目录是全局版本，P50-A5.3 先用“商品货主”守卫；独立目录是结构变更 |
| P5-0-D1 | 小程序查车 A01→B02 旧响应覆盖 | 页面层缺陷，小程序冻结；API 只保证查询条件明确、响应不被服务端跨请求去重 |

### 7.2 端侧冻结

- 不改 `apps/pda/**`、`apps/miniapp/**` 任何页面/队列/协议实现；不新增端侧页面；PDA/小程序不确认、不扣库存。
- API 兼容：`scan-records` 增加可选 `lineId`、作业项错误码调整不改变既有必填/幂等；确认接口新增字段对旧端无影响（端侧不调用确认）。实体设备验收另记，不以 API/E2E 代替。

### 7.3 明确不碰

- 不改 `stock_aggregate`/`stock_buckets`/`stock_journal` 结构、键、桶键、流水口径；不改报表/看板/库存页/盘点 `StockBalance`；不改 `P3-2` 读模型。
- 不迁移历史单据、不承接未完成单据；不写 `maozhi_dev_sample`/预览/生产库；不合并/推送 master（需用户明确批准）。
- 不引入新 UI 库/字体；不扩大到 P5-1/P5-2/P5-3、B9、多租户/RBAC。

## 8. 任务拆分与写入范围

| 任务 | 写入范围 | 交付 |
|---|---|---|
| t2（backend） | `apps/api/migrations/052_*`、`apps/api/src/db/{migrate,schema-support,p50-migration}.ts`、`apps/api/src/features/{shipments,outbound,corrections,document-lifecycle,inventory}/**`（仅 P5-0 相关）、`packages/contracts/src/{outbound-actual,outbound-shipments,index}.ts`、`apps/api/tests/{p5-0*,shipment*,multi-shipment*,outbound-actual*,outbound-shipment-integrity*}.ts` | 052 + 四态确认/读写/证据 + API 单测；052 up/down/再 up、库存指纹、旧库回退 |
| t3（backend） | `apps/api/src/features/{scan-workbench,work-list,stocktake,inventory/discovery-posting,workbench,web-lists}/**`、`packages/contracts/src/{scan-workbench,work-list,web-list-query,index}.ts`、相关 `apps/api/tests` | 归行/错误码/重复包/盘盈货主/工作台查询 + API 单测；P50-A5.1–5.4/5.6/5.8、A6–A9 |
| t4（web） | `apps/web/src/features/{outbound,scan-workbench,work-list,inbound,workbench,stocktake}/**`、`apps/web/src/components/BusinessList/**`（仅状态 chip/条件）、`tests/e2e/**`、`tests/e2e/impact-map.json` | 四态表单/发货记录/归行入口/商品下拉/工作台跳转 + E2E + 1440/1280 截图 |
| t5（reviewer） | 只读 + 验收/评审记录 | 独立验证与评审；不得自评通过 |
| t6（backend） | 验收文档、`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`.dsh`、L3 证据 | L3/验收/台账收口 |

依赖：t2 → t3 → t4 → t5 → t6。t2/t3 写 scope 有少量重叠（`scan-workbench` 与 `shipments` 无重叠；`contracts/index.ts` 两人都会改），以任务先后来串行，不并行改同一文件。

## 9. 待确认（O1–O6）

| ID | 问题 | 本文默认 | 需要谁定 |
|---|---|---|---|
| O1 | `P5_0_SPEC` §5 A5.5/A5.7 的“006 待对应计划行/归行后确认”是否纳入 P5-0？持久化待归行需要 `scan_fact_context` 行可空/待归行表 + 归行端点，且 A5.7 还需要计划加行（P5-1） | 按 §8“正式变更计划归 P5-1”，P5-0 只做**拒绝 + 零写入 + 提示先改计划**；A5.5/A5.7 记入 P5-1，验收报告注明 | 队长/用户 |
| O2 | 省略 `lineDisposition` 的旧请求如何解释 | 两个显式数字 = shipped（含 0/0）；空白/缺行 = unrecorded/422 | 队长/评审 |
| O3 | `not_shipped` 用发货行 0/0 记录还是只记在审计/作业清单 | 用发货行 0/0 + 原因 + 审计（“保留本趟记录”可导出/追溯） | 评审（t2 前可改） |
| O4 | 工作区当前不在 `master@23b9b61a`：`codex/p3-2-stock-balance@ce1460c1`，且有 8 个未提交 docs（含 `DECISION_LOG.md`）与未跟踪预览文件；直接切分支会冲突 | 本文件先作为未跟踪新文件交付；请队长先决定这 8 个 docs 的提交归属，再在干净工作区从 `23b9b61a` 建 `codex/p5-0-ledger-consistency`；t2 首个提交纳入本文件 | 队长 |
| O5 | `PACKAGE_ALREADY_COUNTED` 替换作业清单现有 `DUPLICATE_BARCODE` 是否影响既有 API 契约/测试 | 跨行/跨作业次用新码，同单同行扫码事实仍用 `DUPLICATE_BARCODE`；t3 同步改 1 条单测与文案 | 评审 |
| O6 | 052 与 `DECISION_LOG` 登记 | 本文件 §10 给出 P50-1…P50-12 建议；因 O4，t1 不改 `DECISION_LOG.md`，由 t2 或收口在批分支登记 | 队长 |
| O7 | P50-A4 的“整趟暂存成功”是否要求服务端持久化 weight_pending 草稿 | 本文按“Web 表单草稿 + 作业清单已保存 + 确认 422 后表单不丢”验收；服务端趟次草稿归 P5-1。若要求跨设备/跨会话可恢复，需要新增草稿表/接口，属扩大范围，须队长确认 | 队长/用户 |

## 10. 建议登记 `DECISION_LOG` 的条目（P50-1…P50-12，待批分支落地）

| ID | 决定 | 规格/实现 |
|---|---|---|
| P50-1 | 实发四态 `shipped/not_shipped/weight_pending/unrecorded`；空白保持 null，服务端不补 0；只有 shipped 写库存、流水与发货记录 | `P5_0_SPEC` §2/§3；§3 |
| P50-2 | 整车确认必须全行 shipped/not_shipped；weight_pending/unrecorded → 422 零写入；not_shipped 保留 0/0 本趟记录与原因 | §2/§3.4 |
| P50-3 | 052 在 `outbound_shipment_lines` 增 `line_disposition`/`not_shipped_reason` + CHECK；历史行默认 shipped；down 有未装证据拒绝 | §4.2 |
| P50-4 | 052 在 `stocktake_discovery_lines` 增 `owner_code`（商品货主回填、非空、FK、update 触发器不可改）；盘盈过账归实际货主，不再回退默认货主 | §4.3 |
| P50-5 | 确认接口契约：`actualPackages/actualWeightGrams` 可空、`lineDisposition` 可选、新增 `notShippedReason`；错误码 `ACTUAL_QUANTITY_INCOMPLETE/ACTUAL_QUANTITY_INVALID/TRIP_NOT_READY/LINE_NOT_IN_PLAN` | §5.1/5.2 |
| P50-6 | 扫码/作业项必须绑定原计划行；错商品/错行 → `LINE_PRODUCT_MISMATCH`，未进计划 → `LINE_NOT_IN_PLAN`，跨货主 → `OWNER_MISMATCH`，重复包 → `PACKAGE_ALREADY_COUNTED`；不按商品平摊 | §5.3/5.4 |
| P50-7 | 确认写路径跳过 not_shipped 与 0 变化：不写 0 流水、不建零库存行、不触发未装行的循环盘点 cell 暂停 | §3.4 |
| P50-8 | 发货证据/更正适配：not_shipped 行不参与发货证据期望、不可作为更正目标；读模型增加 disposition | §3.5 |
| P50-9 | 工作台“待发货”= `open/partially_shipped/frozen` 且非历史来源；列表 `quickStatus=pending` 与之同口径；入库待确认链接带 `history=live`；超时组 `stale=true` | §5.5 |
| P50-10 | 商品下拉按当前货主过滤（出库/入库新单），未选货主禁用；服务端仍以 `LINE_PRODUCT_OWNER_MISMATCH` 兜底 | §5.7 |
| P50-11 | 006 待归行/计划加行/归行后确认归 P5-1；P5-0 只保证拒绝与零写入（若 O1 改判，另立条目） | §7.1/O1 |
| P50-12 | 本批不改库存键/桶键/报表口径/`StockBalance`；P5-0-D1 单列 OPEN；PDA/小程序冻结 | §7.2/§7.3 |

## 修订记录

- 2026-12-05 t1：创建本批理解与 052 设计；只读核对，不创建迁移、不改代码、不应用库、不合并 master。
- 2026-12-05 t2：按队长口径 O1/O2/O7 落实现：052 已创建/注册（发货行 disposition + 盘盈 owner_code）；确认链路空白不补零、四态归一、整车守卫、证据/更正适配；新增 `p5-0-actual-state` / `p5-0-migration` 单测，迁移链与受影响 API 回归通过；t3 的扫码归行/盘盈读模型与 t4 Web 未做。
- 2026-12-05 t3：扫码记录/作业项按原行归行（`lineId`、`LINE_PRODUCT_MISMATCH`/`LINE_NOT_IN_PLAN`/`OWNER_MISMATCH`/`PACKAGE_ALREADY_COUNTED`）；盘盈读模型与实际货主过账；工作台 `quickStatus=pending`/`history=live`/`stale=true` 服务端口径；A6 逐桶更正不再因行合计相同跳过（只写 046 桶证据并合成只读明细）；新增 `p5-0-attribution-consistency` / `p5-0-bucket-correction` 单测；t4 Web 四态 UI/归行入口/下拉过滤仍待做。
- 2026-12-05 t4：Web 四态实发录入/确认提示（空白保持 null、未装行 0/0 + 原因、待补重量禁止整车确认、422 行级提示并在弹窗保留表单）、发货记录本趟未装展示；清点工作台目标行选择（同品多行不默认首行）并按 `lineId` 写扫码/粘贴/候选，`errorCode` 中文提示；出库/入库商品下拉按货主过滤、未选货主禁用、切换货主清空；工作台待确认/待发货/超时链接与列表 `quickStatus=pending`/`history=live`/`stale=true` 同口径；盘盈行/抽屉显示实际货主；新增 `p5-0-ledger-ui` E2E 与 1440/1280 截图；未改库存键/报表口径，未合并 master。
- 2026-12-05 t6/合并：L3 `72dd0233` 单测 950/950、E2E 主 441/442（FL-13 既有 OPEN）+ 目录 20/20；用户批准按 FL-13 例外合并 master `c76e15f0`（parents `23b9b61a` + `5452f68b`），052 已应用预览（指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0）；例外 ≠ FL-13 关闭；A5.5/A5.7 归 P5-1，下一批 P5-1。

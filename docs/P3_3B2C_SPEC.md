# P3-3b2c 入库件重单撤销/更正：本批理解 + 短规格（无迁移）

## R1 生效补充（2026-12-20；F07 净零更正/068、F08、F17 完整实际桶身份）

> 本节由 R1-W0 写入；**订正 §6.2 第 3 条“任何键件数变化都会改变行级件数或折吨、必满足非零 CHECK”的错误假设**，并以 R1-10/R1-11/R1-15 为准；旧文保留为历史。原批“无迁移”只指 P3-3b2c 历史批次，R1 的 F07 由 **068** 承接。

- **F07 净零逐桶更正（T-01，迁移 068）**：行级 before/after/delta = Σ桶；逐桶可相互抵消致行级包/吨差为 0（如 299/300/301kg 各 2 件→1/4/1 件，前后均 6 件/1.8000 吨）。此类更正仍必须在 `document_correction_lines` 写入行级汇总（delta 可为 0，且存在逐桶非零变化），并写 `document_correction_bucket_lines`（出库 046）与桶差额流水、审计；不得以 500/跳过行级汇总处理。**入库与出库净零统一写行级汇总证据**；`bucketOnlyLines` 仅兼容历史出库无行记录。真正无变化 → 422 `CORRECTION_NO_CHANGE`。服务层校验“包 delta≠0 OR 吨 delta≠0 OR 逐桶 delta 非零且 Σ桶 delta=行 delta”，并保留完整链/撤销/后续更正证据校验。
- **迁移 068**：仅放宽 `correction_line_nonzero`（及服务层配套校验），字段/PK/046/桶表不变；down 在存在零差额更正行时拒绝回退；不自动改历史。068 为 R1 唯一 F07 迁移（065 保留 P13-WX，不占用）。
- **F17 完整实际身份更正载荷**：件重行提交 `bucketGroups: [{batchId, grade, amounts:[[pieceWeightGrams, absolutePieces],…]}]`（或旧 `buckets`≤200 仅兼容/重放，同一行二选一）；每行 ≤10,000 实际桶（扁平总数）；`pieces` 为更正后**绝对件数**（允许 0）。可更正键 = 该行原确认形成的实际桶键（入库按原确认写入的桶/原行批号等级；出库按所选发货批次原桶）；完整身份必须逐项命中，不存在/换桶/加桶/改批级件重 → 422 `CORRECTION_BUCKET_INVALID`（或既有稳定码）零写入；重复键 422；**未列出的原确认桶键仍按 0 件**（不改为“未列出=不变”），不引入 changed-only 语义；行级 `packages/weightGrams` 必须等于提交桶汇总；delta=0 键不写桶流水/046；净零行按上条保留证据。
- **F08 提交/校验顺序**：前端只提交真实变化行（含仅逐桶变化）；后端先完整校验原行/商品归属/发货明细归属/桶键完整身份/逐件重量/数量合计，再过滤零变化行；零变化行不产生记录，全部零变化 422；未发未变行不得阻塞已发行更正。**ER-03（R1-25）**：更正自动结单前的结单守卫按实际处理状态判定待归行/已归行：已归入有效正式行且所属趟 confirmed 并有同趟 shipped 正实发依据的历史 assigned 不阻断（≥60 条合法历史在 SQL 过滤后再 LIMIT，不得吞真实 blocker）；pending/活动趟 assigned/异常结束趟仍 409 `OUTBOUND_SETTLE_BLOCKED` 整笔回滚；不删历史/不强制撤回/不重开趟/不改实发库存规则。
- **L3-R2 D3 回归澄清（R1-28，t58 `f1797b40`）**：第一次完整 L3 的 U3 旧断言按 R1-03/R1-15 D3 契约修正——wildcard 计划下不存在桶为 **409 `BUCKET_ROW_MISSING`**（不是 422），非法实际身份（无批号有等级 `batchId:null,grade:'优等品'`）仍 **422 `BUCKET_SCOPE_MISMATCH`** + 零写入；未放宽校验/未改错误码/未改产品。R1-28 的读模型性能优化（t58）不改变 F07/F08 更正/净零/审计/实发规则，无迁移/合同变更；t62 合同 25/25、t63 pass；第二次完整 L3 待执行。
- **Web**：更正桶表格/表单键使用完整实际桶键（不得只用件重）；显示实际批号（`batchNo`，无批“未分批”、缺批号“批号缺失”）、等级、件重、原/有效/更正后/差额；10,000 桶/行分页或虚拟显示全部、可定位/可填 0、不截断不丢输入；提交全量绝对件数。
- **请求上限/预检/文案**：两类更正端点 192MiB；Web 预检实际 UTF-8 字节，超限不发请求、保留输入/草稿、不消耗 key；见 `REQUEST_LIMITS_SPEC` §2/§5。
- **状态**：R1 已实现（`5d08f687`/068、`52eea023`+`7688bea2`；F08 Web `8af13089`）、t16/t17/t19 独立验证通过、t20/t22/t23/t35 评审 pass；R38-L1 混合 lineage 边界与低残余见 [R1_ACCEPTANCE.md](R1_ACCEPTANCE.md)。

> 批次：P3-3b2c（P3-3b 收尾段），分支 `codex/p3-3b2c-inbound-bucket-reversal`，起点 `master@29e1346c`（P3-3b2b-3 合并后收尾；工作区干净）。
> **迁移判断：本批无迁移**，下一个迁移号仍为 **048（P2-6 商品/批次导入）**；不新增 049。
> **状态（2026-12-04）**：P3-3b2c 已完成并已按用户批准以 FL-11 例外合并 master `7bba0e1b`（parents `29e1346c` + `34821131`，origin/master 同步；代码/L3 `3ffa048c`；规格 `P3_3B2C_SPEC.md` + 验收 `archive/acceptance/P3_3B2C_ACCEPTANCE.md`）；合并后收尾 `codex/p3-3b2c-closeout` 仅 docs/.dsh。**L3 未全绿**：单测 901/901、E2E 主 425/426（唯一失败为既有 FL-11 `reports-charts:56` turnover，隔离 repeat5 10/10 未复现、保持 OPEN）+ 目录 20/20（即 901/425+20）。
> 本批**只做**：已确认入库存 `piece_weight` 行/单的整单撤销与数量更正——撤销按原桶键回补、更正按原桶键改件数、聚合层零变化；审计/证据/幂等/状态沿用现有链路。**不做**出库路径改动、盘点、切换、端侧、报表/工作台/库存页读口径改动、`stock`→`stock_aggregate`、P2-6。
> 口径以本文件为准；`P3_3B_SPEC` §3/§4.3/§4.6/§6.3、`MULTI_OWNER_SPEC` §5.7/§8.5、`DOMAIN_RULES` §3.1 的桶键、一层只算一次、更正边界**不回改**。验收记录在 `archive/acceptance/P3_3B2C_ACCEPTANCE.md`（收口批产出）。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 只读核对 | 起点 `master@29e1346c`（`merge: P3-3b2b-3 closeout`），工作区干净；`apps/api/migrations` 最新为 `047_bucket_stocktake`，下一号 **048**；`IMPLEMENTATION_PLAN` 批次表与 `DECISION_LOG` 中 P3-3b2c 的「仍 409 延期」为当前待办；046 只服务**出库**桶更正证据（含 `outbound_line_id`/`shipment_line_id`），入库无对应表。 |
| 范围 | ① **撤销（`inbound.reverse`）**：已确认入库存单若有 `piece_weight` 行，预览/执行按层拆分——聚合行沿用现有反向，桶行按**完整原桶键**（原确认 + 前序更正）反向回补，混合单一次事务两层同反；净额为零的桶键不写反向行。② **更正（`stock.correct`）**：按原桶键填**更正后绝对件数**，服务端按「原确认 + 前序更正」算有效件数并只写差额；桶层写 `stock_buckets.pieces` 与桶层流水（聚合列 0），`document_correction_lines` 继续写行级包/吨汇总；更正链/证据/读模型按层拆分。③ **读模型**：入库更正记录的 `measureMode` 与逐桶 `before/after/delta`；更正摘要每行 `buckets`（原单/有效）供更正抽屉与撤销预览。④ **移除** P3-3b1/b2a 对入库桶撤销/更正的显式 409 拒绝；证据不足/下游依赖仍 fail closed。⑤ **Web**：复用现有更正抽屉与撤销抽屉（件重行按原桶键填件数），**不新增路由/侧栏/权限点**。 |
| 涉及文件 | 本规格；`P3_3B_SPEC` 顶部状态 + §8 + §10；`IMPLEMENTATION_PLAN`；`DECISION_LOG`；`docs/README.md`。实现文件清单见 §11。 |
| 必须守住的不变量 | ① **一行一层**：`piece_weight` 行只动桶层，`package_tonne` 行只动聚合层；纯桶单的撤销/更正**不得改 `stock` 聚合层**，混合单聚合行只走聚合路径。② 桶行聚合列 `packages_delta/tonnes_delta` 与 `packages_*/tonnes_*` 全 0；桶行必须带 `product_id/batch_id/grade/piece_weight_grams` 完整桶键与 `product_code` 历史别名。③ 桶键件重是**完全相等的具体单件重量**（整数克、100g 精度）；无批号=无等级；NULL 桶键用 NULL 安全等值（`<=>`/`COALESCE`）。④ **只回原桶键**：撤销/更正不得换桶、加桶、删桶；305.5kg 的反向不得写到 306.0kg。⑤ 更正只改**同一原桶键的件数**（折吨 = 件数 × 具体件重随之变化），不得改具体件重/批次/等级/商品/货主/计量模式；要换具体件重或桶身份只能撤销重录。⑥ 撤销按**有效数量**（原确认 + 前序更正）反向；更正按有效件数算差额；撤销后更正链标记 offset，终态不再更正。⑦ 逐桶键 `SUM(stock_journal.pieces_delta) = stock_buckets.pieces`（实桶 `is_shadow=0`），任何写入后件数 ≥0。⑧ 审计（`operation_log`）、幂等（`idempotent_commands`）、状态（`cancelled`/`reversed`）、归属日/关账/盘点锁仓/整笔回滚沿用现有；失败不得留下部分库存写入。⑨ 出库撤销/更正与 046 语义、044–047 结构、盘点/切换/报表/工作台/库存页读口径不动；端侧不参与，Web 是唯一确认点。 |
| 明确不做 | 出库扣桶/撤销/更正路径改动；046/044/045/047 结构或语义；桶级盘点/桶级调整；旧聚合切换/影子/接管；报表/工作台/库存页/导出读口径；换桶、改具体件重/批次/等级；入库单行编辑；撤销后重开/重确认；历史导入单；端侧页面/接口；P2-6 导入；历史单据迁移；新增迁移。 |
| 验证 | L0 `check:preflight`；定向 API 单测（撤销预览/执行、按原桶键、混合单、净额零、下游依赖/证据缺失/负库存、更正按桶、连续更正链、归属日/关账、审计、幂等、旧库回退）；受影响 E2E（入库详情/列表更正抽屉、撤销抽屉、件重桶行，1440/1280 截图存 `.local/evidence/`）；L2 `npm run build` + 受影响 E2E；L3 由收口批执行（完整 `npm run test` 与完整 `npm run test:e2e` 各一次，主/目录分别记录）。 |

## 2. 范围与边界

### 2.1 本批做

1. **撤销按层**（§5）：`proof.ts` 按 `inbound_lines.measure_mode` 分流；桶层新增证据校验与反向行；执行时聚合/桶分别写，关闭证据一次。
2. **更正按原桶键**（§6）：`correctionInputSchema.lines[].buckets` 对入库件重行生效；服务端算差额、写桶层、写行级证据；读模型/摘要/证据链按层拆分。
3. **移除入库桶 409 延期**：`document-lifecycle/execute.ts`、`corrections/create.ts`、`corrections/attribution.ts` 的 `BUCKET_LAYER_UNSUPPORTED` 入库分支删除，改由证据/下游依赖阻断。
4. **Web 入口复用**：入库列表/详情「数量更正」与「撤销」入口对含桶单可用；件重行按原桶键填件数，展示差额/有效数量。
5. **文档与验收**：本规格、台账、批次表、README；实现层 API/E2E 测试。

### 2.2 本批不做（含明确延期）

| 项 | 处理 | 去向 |
|---|---|---|
| 出库扣桶、出库撤销/更正、046 | 不改；出库桶更正仍按 046 证据与发货批次归属 | 已完成批次（P3-3b2a） |
| 桶级盘点/桶级调整 | 不改；盘点锁仓守卫沿用 | 已完成批次（P3-3b2b-1） |
| 旧聚合切换/影子/接管 | 不改；切换期聚合层守卫沿用（桶层不拦） | 已完成批次（P3-3b2b-3） |
| 报表/工作台/库存页/导出读口径 | 不改；纯桶单撤销/更正后自动按既有层口径反映 | b2b-2 已完成；分层周转/列归 P3-2/P5-1 |
| 换桶/改具体件重/批次/等级 | **不做**；只能撤销重录 | `DOMAIN_RULES` §3.1、`MULTI_OWNER_SPEC` §5.7 |
| 入库单行编辑、撤销后重开、历史单撤销/更正 | 保持现有拒绝 | 现有口径 |
| 端侧（PDA/小程序） | 不改；不写桶、不确认库存 | `DEVICE_ENDPOINT_SPEC` |
| 迁移 | **不新增、不修改**；048 仍 P2-6 | — |

## 3. 迁移判断（无迁移）

撤销/更正所需的全部字段与证据入口在 044/045/046/047 之后已经存在，本批**不需要迁移**。逐项核对：

| 需求 | 现有结构 | 结论 |
|---|---|---|
| 桶键与前后件数 | 045 `stock_journal`：`inventory_layer`、`product_id/batch_id/grade/piece_weight_grams`、`pieces_delta/pieces_before/pieces_after`（`correction_id` 由 011、`source_line_id` 由 031、`effective_date/_source` 由 039）；044 `stock_buckets.pieces` 与完整桶键主键（NULL 归一） | 够用 |
| 更正头/行级证据 | 011 `document_corrections` + `document_correction_lines`（`inbound_line_id`、包/吨 before/after/delta、`correction_id`+`original_line_id` 主键、非零差额 CHECK）；016 补 `original_line_id` 与 PK | 够用 |
| 更正链/撤销 offset | `document_corrections.previous_correction_id/revision/offset_operation_id`；`document_closures`；`inbound_receipts.correction_revision/status/posting_state` | 够用 |
| 操作与审计 | `inventory_operations`（`inbound.confirm`/`inbound.reverse`/`stock.correct` 已在枚举内）；`operation_log` before/after；`operation_attempts` | 够用 |
| 幂等 | `idempotent_commands`（`replayCommand`/`saveCommand`，scope `inbound.reverse`/`correction.create`） | 够用 |
| 查询索引 | 045 `journal_bucket_key(inventory_layer,warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,id)` 供逐桶链校验；`correction_id` 外键索引供更正/日期更正；`inbound_lines(receipt_id)` 索引 | 够用 |
| 归属日/关账/盘点锁仓 | 039/040 生效；`documentJournalDates`/`resolveCorrectionEffectiveDate` 已按 `correction_id`/`source_line_id` 含桶流水；`assertWarehouseOpen`/`assertPeriodsOpen` 由写入函数复用 | 够用 |

- **为什么不用 048 建"入库桶更正证据表"**：046 是**出库**桶更正证据，核心在 `outbound_line_id` + `shipment_line_id` 复合外键——出库一行可多次发货，更正必须归属到具体发货批次，流水本身给不出该归属。入库明细行在单据内唯一，不存在多发货批次归属问题；逐桶 `before/after/delta` 由**同事务、不可变**的桶流水承载（`correction_id + source_line_id + 完整桶键`），`document_correction_lines` 保留行级汇总，读模型按 `(correction_id, inbound_line_id)` 合并即可。再建一张并行证据表会形成第二套可漂移来源，与 P3-3b2a §5「发货桶明细由同事务流水派生、不另建第二套来源」的原则相悖。
- **结论**：本批无迁移，`048` 仍归 P2-6。实现中若发现必须新增表/列/索引（例如证据必须脱离流水独立留存、或逐键链校验性能不达标），**停下报告**，届时取 048、P2-6 顺延 049；不得自行扩迁移或改 044–047。
- 旧库（未应用 045/046）不存在件重桶入库单：读路径用 `schema-support` 守卫跳过桶 SQL（不 500），入库撤销/更正路径不会被触发；046 未就绪只影响出库桶更正（维持 b2a 的 409 fail closed），不影响本批。

## 4. 术语与层契约（不回改）

- **桶键**：`warehouse_code + owner_code + product_id + batch_id(NULL=未分批) + grade(NULL=未分级) + piece_weight_grams`；`batch_key/grade_key` 为 044 生成列，只写 `batch_id/grade`。
- **桶行**：`inventory_layer='bucket'`，`product_id` 非空、`batch_id/grade` 按桶键可空、`pieces_delta/piece_weight_grams/pieces_before/pieces_after` 非空且 `pieces_after-pieces_before=pieces_delta`；聚合列全 0；`product_code` 写商品当前 `code`（历史别名，NOT NULL）。
- **聚合行**：`inventory_layer='aggregate'`，桶键列与 `pieces_*` 全 NULL，聚合 delta/before/after 语义不变。
- **一层只算一次**：总包数 = `Σ aggregate.packages_delta + Σ bucket.pieces_delta`；总吨 = `Σ aggregate.tonnes_delta + Σ bucket(pieces_delta × piece_weight_grams)/1e6`；桶层不写聚合行，聚合消费者结果只随聚合层变化。

## 5. 撤销（`inbound.reverse`，按层）

### 5.1 适用范围与证据来源

- 仅 `posting_state='confirmed'` 且 `status='confirmed'` 的入库存单（`source_id IS NULL`）；历史/作废/已撤销/终态沿用现有 `DOCUMENT_CLOSED`/`LEGACY_READ_ONLY` 阻断。
- 桶行来源：`inbound_lines WHERE receipt_id=? AND source_del_flag=0 AND measure_mode='piece_weight'`。
  - **原确认桶行**：`operation_id = inbound_receipts.confirmation_operation_id`、`correction_id IS NULL`、`source_line_id = inbound_line_id`。
  - **前序更正桶行**：本单 `document_corrections` 的 `operation_id` 写出的 bucket 行（`correction_id = 记录 id`、`operation_id = 记录 operationId`、`source_line_id = inbound_line_id`）。
- 聚合行来源不变：本单 `inbound.confirm`/`stock.correct` 的 aggregate 行（`source_line_id` 对应聚合明细行）。

### 5.2 预览（`proof.ts` 分流）

`reversalProof` 对入库按模式分流（直接查 `inbound_lines.measure_mode`；`readDocument.lines` 只带数量，不含模式）：

1. 读取本单行模式：`hasBucket`/`hasAggregate`。纯聚合单走现有 `inboundReversalProof`；纯桶单只走桶证据；混合单两侧都校验，合并 `lines` 与 `blockers`，`originalOperationId = confirmation_operation_id`（单确认、唯一）。
2. **聚合分支（现有口径 + 按层过滤）**：`inboundReversalProof` 的 journal 查询与 `cellChain` 只取 `inventory_layer='aggregate'`；`assertOriginalEvidence`/`assertPriorCorrectionEvidence` 的入库分支只校验聚合明细行（`measureMode !== 'piece_weight'`），不得把桶行/桶明细当聚合证据。否则桶行（聚合 delta=0）会让计数/连续校验误判。
3. **桶分支（新增 `inbound-bucket-proof.ts`，参照 `outbound-bucket-proof.ts`）**：
   - 确认操作唯一：`inventory_operations(operation_type='inbound.confirm', target_id=doc)` 恰一条且等于 `confirmation_operation_id`；否则 `ORIGINAL_EVIDENCE_MISSING`。
   - 每条桶流水必须属于本单件重行（`source_line_id` ∈ 该单件重行集合）、仓库一致、操作是确认或本单更正（更正行 `correction_id` 与 `operation.operationId` 对应，非本单更正一律证据不完整）。
    - **原行数量一致**：每件重行 `Σ 原确认桶行 pieces = inbound_lines.packages`、`Σ 原确认桶行 pieces × grams = inbound_lines.weight_tonnes`（克），否则 `ORIGINAL_EVIDENCE_MISSING`。**同单同商品多行可能共享同一完整桶键，证据/更正必须按 `source_line_id` 归属到行，不得按桶键跨行合并行级证据**（反向按桶键汇总净额是允许的，但行级校验与更正链仍逐行）。
   - 按**完整桶键**（NULL 安全）分组；对每组：
     - 区间内（`id ≥ first AND id ≤ last`、同完整桶键、`inventory_layer='bucket'`、`source_del_flag=0`）行数必须等于本单该键行数，否则存在其他库存动作 → `DOWNSTREAM_DEPENDENCY`；
     - 最后一条之后同键仍有桶流水（盘点/调整/切换/其它更正）→ `DOWNSTREAM_DEPENDENCY`；
     - `pieces_before/after ≥ 0` 且 `after-before=delta`、相邻行 `before = 上一行 after`；当前 `stock_buckets.pieces`（`is_shadow=0`）必须等于最后一条 `pieces_after`，桶行缺失 → `STOCK_EVIDENCE_MISMATCH`。
   - 净额 `net = Σ pieces_delta`（确认 + 前序更正）；`net≠0` 才生成反向行：`layer='bucket'`、`piecesDelta = -net`、`piecesBefore = 当前件数`、`piecesAfter = 当前 + 反向`（≥0）、`productId/batchId/batchNo/grade/pieceWeightGrams` 取完整桶键、聚合 delta/前后值全 0。
   - `net=0` 的桶键不生成反向行；全单净额为零时 `lines=[]` 仍允许撤销（只写撤销操作与关闭证据，**不写库存流水**，不得 500）。
4. **预览契约不回改**：复用 `compensationLineSchema` 已有的 `layer/productId/batchId/batchNo/grade/pieceWeightGrams/pieces*`（P3-3b2a 已扩展），不新增字段/接口；Web 撤销抽屉已按层展示，无需新页面。

### 5.3 执行（`execute.ts`）

1. 删除入库桶的 `BUCKET_LAYER_UNSUPPORTED` 409 守卫（P3-3b1 的临时期）。证据不足/下游依赖仍由预览与执行前校验阻断。
2. `compensate()` 按 `before.lines` 的 `layer` 拆分：
   - 聚合行 → 现有 `postInboundLines`（含影子期守卫、关账、盘点锁仓），语义不变；
   - 桶行 → 新的桶层 delta 写入口（与 §6.3 共用）：按完整桶键排序 `FOR UPDATE` `stock_buckets`，校验 `after=before+delta ≥0`、行存在（`BUCKET_ROW_MISSING`）与溢出上限；写桶流水时 `operation_id=inbound.reverse` 操作、`inbound_receipt_id=本单 id`（与聚合反向行一致，属于本单）、`correction_id=NULL`、`source_line_id=原行 id`、`effective_date/effective_date_source=本次撤销归属日`、聚合列全 0；聚合层 `stock` 不 upsert。
   - 净额为零（`before.lines` 没有桶行/聚合行）→ 只创建撤销操作并返回，不写库存（沿用 b2a F6 的零净额语义）。
3. `closeDocument` 不变：`document_closures` 写一条；`inbound_receipts` → `status='cancelled'`、`posting_state='reversed'`；本单全部 `document_corrections.offset_operation_id` 指向补偿操作（更正链抵消）；审计 before/after、幂等 `inbound.reverse`、批量撤销、归属日（缺省该单全部流水最晚业务日）、关账 409、盘点锁仓、失败整笔回滚均沿用现有。
4. 混合单：同一补偿操作下两层分别写；任一行失败整笔回滚（含关闭证据/offset/幂等结果/审计）。

### 5.4 阻断与错误码（中文直出）

| 码 | 场景 |
|---|---|
| `ORIGINAL_EVIDENCE_MISSING` | 缺确认操作、缺原确认桶行、件重行原值/桶行不一致、前序更正证据不完整 |
| `DOWNSTREAM_DEPENDENCY` | 同桶键在本次单据区间内夹有其他库存动作，或最后一条之后仍有同键流水 |
| `STOCK_EVIDENCE_MISMATCH` | 桶前后值不连续、当前 `stock_buckets.pieces` 与最后 after 不一致、桶行缺失 |
| `INSUFFICIENT_BUCKET_STOCK` | 反向/更正后桶件数为负（含并发变化；输入保留，要求刷新核对） |
| `BUCKET_ROW_MISSING` | 原桶键实桶行不存在（数据异常/已切换），无法安全写入 |
| `STALE_LIFECYCLE` | 预览 token 过期（现有） |
| `PERIOD_CLOSED` / 盘点锁仓 409 | 沿用现有守卫 |

不新增错误码；`BUCKET_LAYER_UNSUPPORTED` 对入库不再返回（出库 046 旧库路径仍按 b2a 使用）。

## 6. 更正（`stock.correct`，按原桶键）

### 6.1 请求契约（沿用 `correctionInputSchema`，不新增字段）

- `lines[]` 每项：`originalLineId`（入库行 id）、`packages`、`weightGrams`，件重行另带 `buckets`（严格对象数组，≤200）。入库明细行**禁止** `shipmentLineId`（现有校验）。
- 件重行 `buckets` 语义与出库 b2a 相同但归属不同：每项 `{batchId, grade, pieceWeightGrams, pieces}`，`pieces` 是**更正后该原桶键的绝对件数**（`≥0`）；未列出的原桶键视为 0。
- 约束：
  - 只允许该行**原确认桶键**的子集；出现原确认没有的桶键（换桶/加桶）→ 422 `CORRECTION_BUCKET_INVALID`；同一桶键重复 → 422；
  - `batchId/grade` 必须等于原桶键（无批号=无等级；`grade` 禁止空串）；
  - `packages` 必须等于 `Σ pieces`，`weightGrams` 必须等于 `Σ pieces × pieceWeightGrams`（服务端校验，不信任客户端汇总）；不一致 422 `BUCKET_QUANTITY_MISMATCH`；
  - 包/吨行传 `buckets` → 422 `BUCKET_NOT_ALLOWED`；件重行不传 `buckets` → 422 `BUCKET_REQUIRED`；
  - **不支持**通过更正改具体件重/批次/等级/商品/货主/计量模式：这些只能撤销重录（`DOMAIN_RULES` §3.1、`MULTI_OWNER_SPEC` §5.7）。"更正件数/件重"在本批 = 改同一原桶键的件数，折吨随件数变化。
- `previousCorrectionId`/`expectedCorrectionRevision`/`reason`/可选 `effectiveBusinessDate` 沿用现有。

### 6.2 计算与校验

1. 前置校验沿用 `prepareCorrection`：原单存在且 `source_id IS NULL`、`confirmed` 且未撤销、`corrections.allowed`、revision/previous id 匹配、原确认证据完整、前序更正证据完整、货主/仓库解析、盘点锁仓/关账/归属日。
2. **原桶键集合** = 该行（`source_line_id = 本行 id`）原确认桶行按完整桶键分组；**before(键)** = 该行原确认 + 该行前序更正该键 `pieces` 累加；**after(键)** = 请求 `pieces`；`delta = after - before`，只保留 `delta≠0` 的键。**不得把同单同商品其他行共享同一桶键的件数并入本行 before/after**。
3. 行级 `before/after/delta` = Σ键（1 件 = 1 包；折吨 = Σ pieces × grams）。同一入库行只有单一批次/等级，桶键之间只差具体件重；任何键件数变化都会改变行级件数或折吨，行级差额非零，故仍满足 `document_correction_lines` 的非零 CHECK。**【已废弃：本句“任何键件数变化都会改变行级件数或折吨、必满足非零 CHECK”被 R1-10/迁移 068 取代——逐桶可相互抵消致行级包/吨差为 0（如 299/300/301kg 各 2→1/4/1），净零行仍必须写行级汇总与桶证据；真正无变化才 422 `CORRECTION_NO_CHANGE`。R1-10 为生效口径，旧文保留为历史。】**
4. 再校验：每个待写键存在实桶行（`pieces` 可为 0，行保留）→ 否则 409 `BUCKET_ROW_MISSING`；`after ≥ 0`；`after ≤ 2_147_483_647`；请求桶键不得跨行/跨商品；整笔所有行均无变化 → 422 `CORRECTION_NO_CHANGE`。
5. 服务端不使用客户端 `before`；`after` 只取绝对件数，避免差额伪造。

### 6.3 落库（同一事务）

1. `document_corrections` 头（`stock.correct` 操作、reason、revision、归属日）+ `document_correction_lines` 行级证据：包=件数、吨=`gramsToDecimal(Σpieces×grams)`，字段/CHECK/PK 不变；**不写 046 表**（046 只属于出库）。
2. 桶层：对每个 `delta≠0` 的键
   - `UPDATE stock_buckets SET pieces=?,updated_at=... WHERE 完整桶键 AND is_shadow=0`（空桶保留行，不删除；按完整桶键排序加锁，避免并发死锁）；
   - 写 `stock_journal` bucket 行：`operation_id=更正操作`、`inbound_receipt_id=NULL`、`order_id=NULL`（与既有 `stock.correct` 聚合行一致，只靠 `correction_id` 归属；日期更正按 `correction_id` 子查询会同时移动）、`correction_id=更正单 id`、`source_line_id=入库行 id`、完整桶键、`pieces_delta/pieces_before/pieces_after`、`pieces_after-pieces_before=delta`、聚合列全 0、`effective_date/_source=本次更正归属日`、`product_code` 历史别名。
3. 聚合行（若混合单）：沿用 `postInboundLines`，只写聚合行；桶层不写 `stock`，聚合层不写 `pieces_*`。
4. 顺序与守卫：`lockInventoryWriter` → 文档 `FOR UPDATE` → 幂等重放 → 前置校验/归属日 → 头/行证据 → 桶/聚合写入 → `correction_revision+1` → 审计 → 保存幂等结果。任一步失败整笔回滚。影子切换期：聚合层写入沿用 409 守卫；桶层不拦（b2b3 口径），混合单因聚合层被拦整笔回滚。
5. 状态：入库存单保持 `confirmed`；`correction_revision` 递增；更正链 `revision/previous_correction_id` 连续；撤销后 `offset_operation_id` 标记，终态不能再更正。

### 6.4 读模型与摘要

- `corrections/read.ts`：`measureMode` 改为按 `inbound_lines`/`outbound_lines` 分别 LEFT JOIN 后 `COALESCE`（出库保持不变）；入库件重行的 `buckets` 由 `stock_journal` bucket 行按 `(correction_id, source_line_id)` 派生（只含 `delta≠0` 的键，按克重排序，`before/after/delta = pieces×grams`；入库更正加件即正差额，与流水 `pieces_delta` 同号）；出库仍读 046（不回改，046 的 `pieces_delta` 是回补方向、与行级差额反号）。
- `corrections/summary.ts`：入库件重行也返回 `buckets`（原单/有效，按原桶键合并），供 Web 更正抽屉初始值、差额展示与撤销预览；`effective` 仍按 `document_correction_lines` 行级值；`allowed/offset/latest` 语义不变。
- 更正记录详情/时间线与审计沿用；不展示 UUID/货主编码；1 件 = 1 包沿用现有显示。

### 6.5 证据与更正链（`corrections/evidence.ts`）

- `assertOriginalEvidence` 入库分支：按行模式拆分——聚合行只对 aggregate 行校验（现有口径）；件重行按 §5.2 第 3 条校验原确认桶行（行、仓、product、件数/折吨一致），缺行/不一致 → `ORIGINAL_EVIDENCE_MISSING`。
- `assertPriorCorrectionEvidence` 入库分支：聚合行沿用现有 aggregate 行校验（只统计聚合行）；件重行按 `(correction_id, source_line_id)` 校验桶行：操作/更正归属一致、完整桶键、`pieces_after-pieces_before=pieces_delta`、`Σ pieces_delta = document_correction_lines.delta.packages`、`Σ pieces_delta×grams = 行级吨差`；缺行/不一致 → `CORRECTION_EVIDENCE_INVALID`（不查缺失表、不 500）。
- 更正链/offset/撤销证据沿用 P3-0c/现有；一层一链，禁止把桶行当聚合证据或反向。

### 6.6 归属日/关账/审计/幂等/状态

- 归属日：`resolveCorrectionEffectiveDate` 缺省取被更正原行确认流水业务日（含桶流水，现有 `correctionLineEffectiveDates` 已按 `source_line_id` 查，无需改）；桶行与聚合行同一天；显式日期校验/未来拒绝/关账 409 沿用。
- 审计：`stock.correct` before（`prepared.summary`，含逐桶原单/有效）与 after（`readCorrection`，含逐桶差值），不新增审计动作/对象类型；审计详情折叠区仍只在登录态展示脱敏原值。
- 幂等：`correction.create` 重放返回原结果，不重复加/扣桶；同一 key 不同正文按现有规则拒绝。
- 状态：入库存单状态不变；撤销改为 `cancelled`/`reversed`；更正链 offset 后不可再更正。

## 7. Web（复用，不新增路由/侧栏/权限点）

- **更正抽屉**（入库详情底部与列表「数量更正」）：件重行沿用现有 `CorrectionLineFields` 的桶表格——具体件重、原单件数、当前有效件数、更正后件数；初始值取 `summary.lines[].buckets`；提交 `buckets` 绝对件数 + 行合计包/折吨。聚合行保持包/吨输入。差额与确认文案按件（1 件 = 1 包）/吨展示；二次确认不变。
- **撤销抽屉**：复用 `CompensationPreview` 按层展示（聚合行当前/反向/补偿后包吨；桶行具体件重/批号/等级/当前/反向/补偿后件数与折吨）；混合单两层同时列出；阻断原因中文直出。文案说明「按原桶键反向、不写聚合层、不改原桶件重」。
- **详情**：更正记录与当前有效数量面板显示件重行桶明细（复用现有摘要/时间线，不新造页面）；列表「已撤销/有数量更正」状态文案不变。
- **权限**：撤销/更正仍仅 admin（041 矩阵）；operator 不渲染入口，API 403 兜底。无新增菜单/路由。

## 8. 兼容与失败边界

- 未应用 045 的旧库：不存在件重桶入库单；读路径用 `stockJournalLayersReady` 守卫跳过桶 SQL，不 500；撤销/更正只在有桶行时才走桶分支。
- 046 未就绪：只影响出库桶更正（b2a 的 409 fail closed），入库路径不读 046。
- 044/045/046/047 结构与语义不回改；不新增迁移；048 仍 P2-6。
- 任何证据不足/下游依赖/负库存都保持阻断并零写入，不得「只冲一层」或用聚合行冲桶。

## 9. 测试与验收

- **迁移**：无新增迁移；既有「最新迁移编号/回退次数」测试不变（仍到 047）。
- **API 单测**（新增 `apps/api/tests/inbound-bucket-lifecycle.test.ts` + 既有用例扩展）：
  1. 撤销：纯桶单（无批次/有批次/多桶）预览按完整原桶键、执行正向回补、`stock` 与 aggregate 流水不变、桶逐键 `SUM=pieces`、状态 `cancelled`/`reversed`、closure/offset、审计 before/after；305.5kg 不写 306.0kg；含前序更正的净额按有效数量反向；净额为零撤销 200 且无库存流水；混合单两层同时反向；批量撤销个体失败不影响其他。
  2. 阻断：同键后续盘点/调整/出库 → `DOWNSTREAM_DEPENDENCY`；当前件数与最后 after 不一致/桶行缺失 → `STOCK_EVIDENCE_MISMATCH`；缺确认操作/原确认桶行/前序更正证据 → `ORIGINAL_EVIDENCE_MISSING`；token 过期/关账/盘点锁仓沿用。
  3. 更正：按原桶键绝对件数（减/增/置 0、未列出按 0）；换桶/加桶/重复键 422；行合计与桶合计不一致 422；整笔无变化 422；桶件数为负 409；缺桶行 409；`document_correction_lines` 行级与桶流水一致；连续更正链；撤销后再更正拒绝；日期更正同时移动桶行；审计 before/after 含逐桶证据；幂等重放不重复。
  4. 混合单更正：聚合行只写聚合、桶行只写桶；纯桶单聚合层零变化；as-of/040 快照/库存列表/报表按既有层口径只随对应层变化。
  5. 旧库回退：045 未应用时入库桶路径不可达且不 500；046 未就绪不影响入库。
- **E2E**：入库件重单确认 → 更正抽屉（按原桶键填件数、差额/确认文案）→ 详情有效数量/更正记录；撤销抽屉按层预览 → 执行 → 状态/只读；混合单；错误态（下游依赖/件数不足）；operator 不显示入口；1440/1280 截图存 `.local/evidence/`（不进 Git）。同步 `tests/e2e/impact-map.json`（`apps/api/src/features/{corrections,document-lifecycle,inventory,inbound}/`、`apps/web/src/features/{corrections,document-lifecycle,inbound}/`、`packages/contracts/` → 受影响/新增 spec）。
- **回归**：出库扣桶/046/桶级盘点/切换/报表/工作台口径不变；L0 `check:preflight`；L2 `npm run build` + 受影响 E2E；L3 由收口批执行（完整 `npm run test` 与完整 `npm run test:e2e` 各一次，主套件与目录套件分别记录、分别判定）。
- **证据边界**：代码完成 ≠ 构建通过 ≠ 浏览器验证 ≠ 实体设备/生产验收；不得写成「件重库存全部可用」（P3-1/P3-2/P5-1、P2-6 仍未完成）。

## 10. 风险与取舍

1. **为什么无 048**：见 §3。入库行唯一、无发货批次归属问题；不可变桶流水 + 行级证据已完整，另建证据表会引入第二套可漂移来源。若评审要求单据侧独立证据，再按 §3 停批报告取 048。
2. **为什么不能改具体件重/换桶**：`DOMAIN_RULES` §3.1「件重桶行只改同一桶的件数」与 `MULTI_OWNER_SPEC` §5.7 已生效；换桶等于新增/删除桶键，无法与「只回原桶键」对账，只能撤销重录。
3. **与盘点/调整/出库冲突**：同桶键后续动作使自动撤销不可安全归因，`DOWNSTREAM_DEPENDENCY` 阻断；更正按当前桶件数约束，冲突返回 409 并保留输入，先核对台账。数量更正只改单据有效数量，不覆盖实物盘点事实。
4. **混合单**：两层分别写、禁止跨层冲抵；测试必须覆盖纯桶/纯聚合/混合三类。
5. **旧库与 046**：不把出库 046 依赖带到入库；无 045 不触发桶路径，不 500。
6. **无新权限点**：撤销/更正仍 admin；operator 只读。

## 11. 涉及文件（实现清单）

| 层 | 文件 |
|---|---|
| 契约 | `packages/contracts/src/corrections.ts`（复用 `buckets`；如读模型字段需补充仅限既有结构）、`document-lifecycle.ts`（复用层字段，不新增） |
| 撤销 | `features/document-lifecycle/{proof,preview,execute}.ts`、`inbound-proof.ts`（按层过滤）、新增 `inbound-bucket-proof.ts` |
| 更正 | `features/corrections/{attribution,prepare,create,read,summary,evidence,effective}.ts`、新增/扩展入库桶状态读取（`bucket-state.ts` 或 `inbound-bucket-state.ts`） |
| 库存写入 | `features/inventory/{bucket-posting,posting}.ts`：新增按完整桶键的 delta 写入口（撤销/更正共用）；确认路径不变；`stock` 聚合语义不变 |
| 读路径 | `features/inbound/repository.ts`（更正摘要经 `corrections/summary`，不另造来源）；`db/schema-support.ts`（复用 `stockJournalLayersReady`） |
| Web | `apps/web/src/features/{corrections, document-lifecycle, inbound}/*`（复用抽屉/预览/摘要；按需文案与件重行展示；不新增路由/侧栏/权限点） |
| 测试 | `apps/api/tests/inbound-bucket-lifecycle.test.ts`（新）+ 既有 `inbound-buckets/outbound-buckets/correction*/document-lifecycle*/lifecycle-*` 定向回归；`tests/e2e/*` + `impact-map.json` |
| 文档/生成物 | 本规格、`P3_3B_SPEC`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`docs/README.md`；API 变更如涉及 OpenAPI 才重生成 `docs/api/*`（预计无新端点） |

接口（复用，不新增）：
- `GET /api/v1/inbound/:id/lifecycle`、`POST /api/v1/inbound/:id/reverse`、`POST /api/v1/web/lifecycle/batch-reverse`（请求/响应沿用，预览行按层）；
- `GET/POST /api/v1/:kind/:id/corrections`、`GET /api/v1/corrections/:id`（入库件重行 `buckets` 生效）；
- 权限/渠道：Web 同源 + admin 守卫不变。

## 12. 交接

- t1 只交付本规格 + `P3_3B_SPEC` 状态/§8/§10、`IMPLEMENTATION_PLAN`、`DECISION_LOG`、`docs/README`；**不写业务代码、不加迁移、不改 Web**。
- t2 按 §5/§6/§11 实现 API 与单测；t3 按 §7 落地 Web 与 E2E；t4 独立验证/评审（必须覆盖混合单、回原桶键、净额零、下游依赖、更正链、聚合零变化）；t5 收口 L3/验收记录。
- 分支起点 `master@29e1346c`；**不合并 master，合并/推送需用户明确批准**；未合并前不得写「已合并」。

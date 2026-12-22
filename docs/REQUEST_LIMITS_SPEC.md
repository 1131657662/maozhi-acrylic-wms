# 请求体上限与件重桶提交契约（R1-W0，生效）

> 适用范围：R1（正确性与业务闭环，分支 `codex/review-rectification-r1`，基线 `master@35fb6f29`）。本规格由 R1-W0 依据用户 2026-12-19 的 U-03 与 2026-12-20 的补充要求制定，覆盖 F16（表单/契约允许的单据被请求体上限拒绝）与 F17（件重桶全生命周期、完整实际库存身份）。与旧技术底稿 `13-R1-P1-LISTS-CONTRACTS-RISKS.md` §3–§4 冲突处，以本规格与 `DECISION_LOG` R1-14/R1-15 为准；底稿保留为历史。**本规格不改变任何业务数量上限，不新增迁移，不改变确认/更正的事务、权限、幂等与库存口径。**

## 1. 结论摘要

1. **8MB 只是暂定，实测不成立**：原底稿的 `bucketSelections`/`bucketCounts` 只传 `[件重克, 件数]`，由服务端从计划行派生批号/等级。该方案在 R1 被**废弃**：它丢失实际库存的批号/等级身份，同件重不同批号/等级会碰撞，而且把计划行限制误当实际库存归属，不符合 P13-WX D3。
2. **F17 采用分组完整身份载荷 `bucketGroups`**：每行显式提交 `{ batchId, grade, amounts: [[pieceWeightGrams, pieces], …] }` 列表；`batchId/grade/pieceWeightGrams` 共同构成完整实际库存身份，**不由计划行推导**。确认与更正均使用该形状（计量语义不同：确认是本次实发正件数；更正是对原确认桶键的绝对件数、未列出=0）。
3. **真实合法请求体远超 8MB（以契约字段保守上界证明）**：按现行契约字段上限（50 行、单行 10,000 个实际桶、批号 UUID、等级 ≤32 字符、件重 ≤2,000,000 克、件数 ≤2,147,483,647）构造的**契约字段保守上界**为确认 **143,755,751 B（约 137.1 MiB；backend-c 剔除 shipped 行非法 `notShippedReason` 后 143,663,495 B）**、更正 **143,594,501 B（backend-c 同口径 143,513,512 B）**；这些构造可能含不满足业务合计的字段组合，只作为字节上限证明（**192 MiB = 201,326,592 B > 143.6MB，留约 55MiB 余量**）。backend-c 独立复核另给出**满足行合计约束的一个合法构造（未证明为最大）**：确认 **141,163,345 B（134.62 MiB）**、更正 **140,013,462 B（133.53 MiB）**；等级为 32 个中文字符时约 **91.3 MiB**；共享同一批号/等级的常见分组形状在该合法构造下约 **8,176,645 B（7.798 MiB，仍距 8MiB 仅约 212KB，且不能覆盖独立身份形状）**。因此 `bucketCommand` 上限定为 **192 MiB（201,326,592 B）**。
4. **入出库计划与入库创建仍可控制在 8MiB 内，但前提是补齐自定义字段的输入上界**：新增请求侧 `customFields` 每对象（表头或任一行）**JSON 序列化 UTF-8 字节 ≤64 KiB、键数 ≤200**；此时出库计划保守构造 3,543,016 B，入库保守构造 7,518,830 B。出库计划创建/编辑（`POST /outbound`、`PATCH /outbound/{id}`、`PATCH /outbound/{id}/plan`，可含备注/`customFields`）与计划变更（**`POST /outbound/{id}/plan-changes`**，≤50 条变更含 `reason`≤500 与 `add_line` 的 `memo`≤500/`contractNo`≤80，**无 `customFields`**）上限从旧 256KiB/10KiB 提升为 **8 MiB**（plan-changes 50 条 `add_line` 控制字符最坏构造 200,416B、中文 94,923B、ASCII 44,923B，均 > normal 10KiB、<<8MiB）；入库创建维持 **8 MiB**。work-list 写路径为 P13-WX D3 合并兼容预留 **1 MiB**（合法 200 条 `replace` 全控制字符最坏构造 519,393B、verifier 同口径 454,837B，1MiB 足够覆盖）。原 256KiB/10KB 与“分批提交”口径被取代。
5. **不采用分段传输、不新增暂存表、不降业务能力**：一次请求、一次确认/一次入账、失败完整回滚的现有事务语义不变。若评审要求把 `bucketCommand` 压回 ≤8MB，则必须另行批准分段/暂存设计并保持整单一次确认、一次入账、失败完整回滚；R1 不得自行降上限。
6. **D3 兼容**：计划行明确指定批号/等级时该维度精确限制；未指定时该维度通配，允许选择符合其余条件的实际库存（不是只选未分批/未分级）。R1 在共享 API/Web/契约中的确认、更正、候选与选择器必须按此实现，服务端始终以实际库存桶键校验；不要求 P13-WX/小程序回退 D3，不修改 P13-WX 的 065。
7. **ER-02 大请求保护（R1-23，外部复审整改）**：`bucketCommand` 四路由（`POST /outbound/{id}/confirm`、`POST /outbound/{id}/shipments`、`POST /inbound/{id}/corrections`、`POST /outbound/{id}/corrections`）**延迟到认证/渠道/角色校验之后再解析 JSON**：全局 JSON 中间件对 `shouldDeferJsonParsing(method,path)` 跳过；`requireAuth` 先拒绝匿名/无效会话（401 `UNAUTHORIZED`，不读取/解析大 body），随后解析前校验 Web 渠道（403 `CLIENT_NOT_ALLOWED`）、同源 Origin 且无 Authorization（403 `ORIGIN_NOT_ALLOWED`）、数量更正管理员角色（403 `ROLE_NOT_ALLOWED`）；通过后进入每 app 实例的 `LargeBodyGate` 并发闸门再进入 192MiB `express.json`。**192MiB 上限、50 行/单行 10,000 实际桶能力与契约字段保守上界证明不变**。其他路由解析位置与上限保持现状（见下）；这是唯一 bucketCommand 路由的认证后解析，不宣称全站先认证后解析（R45-L2 边界）。

## 2. 请求上限分类与端点表（单一事实源）

`packages/contracts/src/request-limits.ts` 为唯一常量与路径判定来源（Web/API 共用，不允许各自复制数值）。

```ts
export const JSON_BODY_BYTES = {
  normal: 10 * 1024,
  plan: 8 * 1024 * 1024,
  inboundCreate: 8 * 1024 * 1024,
  bucketCommand: 192 * 1024 * 1024,
  workList: 1 * 1024 * 1024,
  bulk: 256 * 1024,
  exports: 6 * 1024 * 1024,
  stockPeek: 256 * 1024,
} as const;
```

`jsonBodyLimitClass(method, path)` / `jsonBodyLimitBytes(method, path)` 按“去掉 `/api/v1` 前缀后的路径”显式白名单，方法不匹配或未列路径一律 `normal`：

| 方法与路径（`/api/v1` 之后） | class | 字节上限 | 说明 |
|---|---|---:|---|
| `POST /inbound` | `inboundCreate` | 8,388,608 | 50 行 × 10,000 件件重 + 备注 + 自定义字段 |
| `POST /outbound`、`PATCH /outbound/{id}`、`PATCH /outbound/{id}/plan` | `plan` | 8,388,608 | 50 行计划创建/编辑（含备注/合同号/`customFields`）；旧 256KiB 不足 |
| **`POST /outbound/{id}/plan-changes`** | `plan` | 8,388,608 | ≤50 条计划变更（`reason`≤500；`add_line` 的 `memo`≤500/`contractNo`≤80；**无 `customFields`**）；旧 normal 10KiB 会拒绝合法请求 |
| `POST /outbound/{id}/confirm`、`POST /outbound/{id}/shipments` | `bucketCommand` | 201,326,592 | 确认实发（D3 完整身份桶） |
| `POST /inbound/{id}/corrections`、`POST /outbound/{id}/corrections` | `bucketCommand` | 201,326,592 | 更正（完整身份桶绝对件数） |
| `POST /outbound/{id}/work-sessions`、`…/items`、`…/items/{itemId}/replace`、`…/save` | `workList` | 1,048,576 | P13-WX D3 作业项/整单保存合并兼容预留；200 条合法 `replace`（含完整实际桶+原因/备注）控制字符最坏 519,393B（verifier 同口径 454,837B）；R1 基线尚无 P13 work-list D3 字段，上限按 P13 实际契约上界取值 |
| `POST /outbound/{id}/scan-records/batch`；`POST /{master,master-data}/options/legacy/{preview,apply}` 四条 | `bulk` | 262,144 | 保留 P23-24 / 既有 256KB 口径 |
| `POST /web/exports` | `exports` | 6,291,456 | 保留原值 |
| `POST /stock/peek` | `stockPeek` | 262,144 | 保留 `STOCK_PEEK_BODY_LIMIT_BYTES` 原值 |
| 其他任何路径（含未知路由、`/outbound/{id}/complete`、`/short-close`、`/confirm` 以外的写路由） | `normal` | 10,240 | **未知路由绝不自动放大** |

- `app.ts` 不再用零散 `app.post([...])` 设 `res.locals.bulkJson` 作为上限来源；统一调用 `jsonBodyLimitBytes(req.method, req.path)`。非 JSON/文件上传（目录原始字节上传、模板 `File`/`FormData`）不经过该 JSON 上限，保持各自既有文件上限。
- `payloadTooLargeMessage(limitClass, actualBytes?, limitBytes?)` 与 `PAYLOAD_TOO_LARGE_MESSAGE` 同源导出；新文案见 §5。
- 真实 HTTP 边界与纯 helper 断言都必须覆盖：每个 class 的边界、未知路由保持 10KiB、超额拒绝前后数据库/库存/流水/幂等零写入。
- **plan-changes**：`POST /api/v1/outbound/{id}/plan-changes`（`change-router.ts`）必须归 `plan` 8MiB；不存在的“create-plan”路由名不得写入规格/实现映射。**workList 1MiB 为合并兼容预留**：R1 基线 work-list schema 尚无 P13 的 D3 `bucket`/guard 字段，R1 不改 P13-WX；实现 `jsonBodyLimitBytes` 时就按 1MiB 配置，P13 合并后必须用其真实 `workListSaveInputSchema`（200 条 replace/add/remove）验证不 413。
- **ER-02 解析顺序与并发闸门（`BUCKET_COMMAND_GUARD` 单一常量来源）**：
  - 仅 `jsonBodyLimitClass==='bucketCommand'` 的 4 条 POST 路由延迟解析（`shouldDeferJsonParsing`）；`app.ts` 全局 JSON 解析跳过它们，`businessRouter` 先 `requireAuth`，再在解析前完成 Web 渠道/同源/管理员更正校验，然后进入 `createBucketCommandBodyMiddleware`（`body-limits.ts`）。匿名、错源、非 Web、非管理员更正在解析前被拒，不进入大 JSON 读取/解析。
  - `LargeBodyGate`（每 `createApp` 实例，`app.locals.largeBodyGate` 可读统计）：仅声明 `Content-Length > 64KiB`（`largeBodyThresholdBytes=65536`）或 `Transfer-Encoding`（chunked）/缺失或非法长度（潜在大请求）的 `bucketCommand` 进入；**`maxConcurrentLarge=1`**（槽位从解析开始持有到响应 `finish/close`，覆盖解析后业务持有阶段）、**`maxQueuedLarge=1`**、**`queueTimeoutMs=10000`**、满或排队超时返回 **429 `RATE_LIMITED` + `Retry-After: 2`**（`LARGE_BODY_BUSY_MESSAGE`：“当前正在处理其他大体积提交，本次提交未执行，请稍后重试。”；解析/业务写入前拒绝，属明确未执行）；≤64KiB 的小 `bucketCommand` 不排队，正常确认并发不受影响；排队连接断开取消计数。
  - **R43-F1/R47 早拒排空**：解析前拒绝（401/403/429/413）时，对声明未读完的请求体做**有界流式丢弃**（仅 `data` 监听重置空闲计时并 `req.resume()`，不缓冲、不拼接、不解析 JSON；读到 `end/error/aborted` 或空闲 `rejectionBodyIdleMs=250ms` 或总排空上限 `rejectionBodyMaxDrainMs=5000ms` 后发送既有错误信封；已读完/无 body 即时响应；settled 幂等、监听清理）。目的是让客户端可靠收到稳定 401/403/429/413，避免完整大 body 发送中被 `ECONNRESET`；慢速持续上传超过 5s 上限仍可能断开（从不解析/缓冲）。

## 3. 输入自定义字段的定界（闭合 size proof）

现行 `customFieldsInputSchema` 是无键数/长度上界的 `z.record`，服务层只按当前启用的字段定义校验（未知键拒绝、文本 ≤500 字符）。为使任何端点上限都是有限、可证明的上界，R1 在**请求契约**上增加输入上界（只约束新请求，不改已存数据、不回填、不截断历史值）：

```ts
export const CUSTOM_FIELDS_INPUT_LIMITS = {
  maxKeys: 200,
  maxSerializedBytes: 64 * 1024, // JSON.stringify(customFields) 的 UTF-8 字节数
  keyPattern: /^[a-z][a-z0-9_]{1,39}$/, // 与字段定义键 CUSTOM_FIELD_KEY_PATTERN 一致
  maxTextLength: 500, // 与 CUSTOM_FIELD_VALUE_TEXT_MAX 一致
} as const;
```

- 每个对象（单据表头、每条明细行）的 `customFields` 值单独满足：键数 ≤200；序列化 UTF-8 字节 ≤65,536；键匹配既有定义键格式；字符串值 ≤500 个 UTF-16 码元；数字为有限值；布尔为标准布尔。服务端仍按启用的字段定义做必填/停用/类型/选项校验，未知键仍拒绝。
- 超限为明确未提交的 422/413 业务错误（中文提示，不带技术词），零写入；不得静默截断或丢弃字段。
- 证明：单对象上界 65,536 B；51 个对象（表头 + 50 行）最多 3,342,336 B。

## 4. F17 完整实际库存身份与 `bucketGroups`

### 4.1 身份定义（不得省略、不得由计划行推导）

实际库存桶身份 = 仓库 + 货主 + 商品 UUID + **实际 `batchId`（可空）** + **实际 `grade`（可空）** + **具体单件重量 `pieceWeightGrams`（整数克）**（`stock_buckets` 实桶 `is_shadow=0`）。同一订单行内仓库/货主/商品由行/单头固定，因此请求中每个桶必须带齐 `(batchId, grade, pieceWeightGrams)` 三项及数量。

- 批号与等级是**实际库存桶自己的归属**；出库计划行的批号/等级只是限制条件，不得复制到实际桶或用来替代实际身份。
- 实际桶数据不变量：`batchId=null` 时 `grade` 必须为 `null`（无批号=无等级）。即使 P13-WX 的 065 允许出库**计划行**仅指定等级，实际库存桶仍不允许“无批号有等级”。
- 批号以 UUID 传输只作内部键；界面显示批号文本（`batchNo`，来自批次表），不显示 UUID。批号缺失的旧桶显示“批号缺失/未分批”，不伪造。

### 4.2 规范载荷（确认与更正共用形状）

```ts
export const PIECE_WEIGHT_BUCKETS_MAX_PER_LINE = 10_000; // 与 LINE_MEASURE_LIMITS.pieceWeightsMax 对齐
export const bucketAmountSchema = z.tuple([
  pieceWeightGramsSchema, // 100 克整数倍，>0，≤2,000,000
  z.number().int().nonnegative().max(2_147_483_647),
]);
export const bucketGroupSchema = z.strictObject({
  batchId: z.uuid().nullable(), // 实际桶批号；null=未分批
  grade: lineGradeSchema.nullable(), // 实际桶等级；null=未分级
  amounts: z.array(bucketAmountSchema).min(1).max(10_000), // [具体件重克, 件数]
});
```

- **出库确认** `confirmOutboundSchema`（及 `shipmentInputSchema` 继承）每行新增可选 `bucketGroups: z.array(bucketGroupSchema).min(1).max(10_000)`；共享基础 `bucketAmountSchema` 的件数 schema 为 `nonnegative`（更正允许 0），**确认侧必须额外拒绝 0 件条目**（每桶 `pieces` 必须为正整数，本次实发）。
- **数量更正** `correctionInputSchema.lines[]` 每行新增可选 `bucketGroups: z.array(bucketGroupSchema).min(1).max(10_000)`；`pieces` 是该原桶键的**更正后绝对件数**，允许 0。
- **整行不变量（契约/共享 refine + 服务端双重校验，不能只靠单条 amounts schema）**：组数 ≤10,000，且所有组 `amounts` 扁平后总桶数 ≤10,000（10,001 拒绝）；确认侧所有条目件数 >0；同一行内 `(batchId, grade, pieceWeightGrams)` 必须唯一（重复 → 422 `BUCKET_KEY_INVALID`）；同一 `(batchId, grade)` 不得拆成多个 `bucketGroups` 组（跨 amount 约束 → 422；按扁平完整键做唯一性兜底，防止重复身份/合计数绕过）；`grade` 去首尾空白后空串按 `null`；`batchId=null` 且非空 `grade` → 422（`BUCKET_GRADE_REQUIRES_BATCH`/`BUCKET_SCOPE_MISMATCH`，沿用现有稳定码并纳入错误映射）。
- **旧兼容** `buckets: [{batchId, grade, pieceWeightGrams, pieces}]` 保留，每行最多 **200**（`OUTBOUND_MAX_BUCKETS_PER_LINE=200`），仅供旧请求/旧客户端/幂等重放兼容；**不是业务能力上限**。同一行 `buckets` 与 `bucketGroups` 同时出现 → 422；件重行有实发/更正数量时两者都无 → 422（确认 `BUCKET_REQUIRED`；更正沿用原字段校验）；`not_shipped`/零实发行、按包/吨行带任一 → 422（`BUCKET_QUANTITY_MISMATCH`/`BUCKET_NOT_ALLOWED`）。按 `buckets` 语义：确认 `pieces>0`；更正允许 `pieces≥0` 全量绝对件数，未列出的原桶键按 0（**不改为“未列出=不变”**）。
- **Web 只发 `bucketGroups`**，不再把旧对象数组作为产品路径；旧对象 200 只作兼容测试/重放。`bucketSelections`/`bucketCounts`（仅传 `[克,件数]`、由计划行派生批号/等级）为**已废弃底稿方案，不实现**。
- 请求形态改变只影响运输编码；幂等键/正文指纹仍由服务端对规范化后的请求计算，旧对象重放仍返回原结果；不引入新表/列/迁移。

### 4.3 服务端校验（唯一权威在 Web 确认/更正事务）

**出库确认（`POST /outbound/{id}/confirm` 与 `/shipments` 同一命令）**

1. 契约解析与 §4.2 结构校验（键唯一、二选一、数量非负/正、合计上限）。
2. 服务端读取行元数据：仓库/货主/商品 UUID、计量模式、计划限制 `(planBatchId, planGrade)`；**实际桶身份只能来自请求的 `bucketGroups` 并经数据库匹配校验**，不得用 `planBatchId/planGrade` 回填实际桶。
3. D3 限制校验：`planBatchId` 非空时要求实际 `batchId === planBatchId`；`planGrade` 非空时要求实际 `grade === planGrade`；计划维度为空表示不限（可为任意实际批号/等级，包括未分批/未分级）；实际桶自身仍满足“无批号=无等级”。
4. 同一事务内对每个实际桶键按“单据仓库 + 货主 + 行商品 UUID + 实际 batchId + 实际 grade + 件重、`is_shadow=0`”加锁重验：桶必须存在且可用件数足额（不足 409 `INSUFFICIENT_BUCKET_STOCK`；候选过期/键不存在同类 409，输入保留）；校验 `Σ pieces = actualPackages`、`Σ pieces×grams = actualWeightGrams`；行级 `planned` 不参与实际桶身份推导。
5. 扣减只按通过校验的完整实际桶键写桶流水并回原桶；包/吨聚合层与既有行级口径不变；任一行/任一桶失败整笔回滚（零写入）。`lineDisposition='not_shipped'`/未发行不得带桶。

**更正（`POST /{inbound|outbound}/{id}/corrections`）**

1. 契约解析同上。件重行必须提交 `bucketGroups` 或旧 `buckets`（二选一）；按包/吨行禁止；理由等现有约束不变。
2. 可更正桶键集合 = 该行**原确认形成的实际桶键**（出库按所选发货批次/发货行的原桶状态；入库按原确认写入的实际桶，其批号/等级来自原入库行/确认时写入的桶，而非当前主档或计划行）。`bucketGroups` 的完整身份必须逐项命中该集合；不存在、换桶、加桶、改件重/批号/等级 → 422 `CORRECTION_BUCKET_INVALID`（或既有稳定码），零写入。
3. 绝对件数语义：命中的原桶键按提交件数作为 after；**未列出的原确认桶键按 0 件**；前后差额生成桶流水与 046 桶证据（`delta=0` 键不写流水/046），行级 `packages/weightGrams` 必须等于提交桶件数汇总；逐桶可相互抵消为净零行，按 F07（R1-10）保留行级汇总证据与完整追溯链。
4. 后续更正/连续链以当前有效桶状态为 before；撤销仍由服务端按有效桶/原桶键反向，不依赖客户端桶列表。关账/日期/权限/幂等/审计守卫全部保留。

**候选与读模型**

- `GET /outbound/{id}/bucket-options`：按单据仓库/货主/商品返回 `is_shadow=0 AND pieces>0` 的全部实桶；D3 过滤（明确维度精确、未指定通配）；每个候选桶返回**自己的** `batchId/batchNo/grade/pieceWeightGrams/pieces/weightGrams` 与稳定 `id`（含行 + 实际完整桶键，跨批同重不碰撞）；行级 `batchId/batchNo/grade` 仍表示计划限制，不得当作候选桶身份。返回全部候选，不截断。
- 更正摘要/记录/发货记录返回实际桶身份与业务批号 `batchNo`；不得回显 UUID 给用户。
- R1 在 master 基线独立实现上述 D3 共享口径（确认、更正、候选、Web 选择器），与 P13-WX 的 `P13WX-3/10/11/12` 同义；后续合并只做语义等价整合，不回退任一方。

### 4.4 Web 交互与性能（不降能力）

- 出库确认选择器 `bucket-picker`：每个候选桶一行/一格，显示实际批号、等级、具体单件重量、可用件数；表单键与合计使用稳定完整桶键（`bucket.id` 或等价完整键），不得只用 `pieceWeightGrams`。提交取每个候选桶自己的 `batchId/grade/pieceWeightGrams` 组成 `bucketGroups`。
- 更正页桶表格：行键与输入键使用完整实际桶键（如 `JSON.stringify([batchId, grade, pieceWeightGrams])`），不得只用件重；显示实际批号（无批“未分批”、缺批号“批号缺失”）、等级（无级“未分级”）；所有原桶可定位、可填 0、可置零。大桶数（至 10,000 桶/行）使用分页或虚拟表格，显示总桶数并可定位全部桶，不截断数据、不丢输入、不冻结页面；提交仍为全量绝对件数（含 0/未列出=0 语义）。不新增路由/权限点/UI 库。
- 既有页面布局、密度、操作次序与反馈方式不得因本项回退（R2 全站布局另行治理）。

## 5. 413、Web 预检与错误/文案

- **Web 预检**：`apps/web/src/api/client.ts` 的 `request()` 在 `fetch` 前，对“字符串 body + JSON Content-Type”用 `TextEncoder` 按实际 UTF-8 字节数比较 `jsonBodyLimitBytes(method, '/api/v1'+path)`；File/FormData/二进制上传跳过。超限不调用 `fetch`、不进入 `onSuccess`、不清草稿/表单、不生成或消耗新的提交幂等键（`useSubmissionKey` 在请求层之前不换 key）；输入与焦点保留，用户可删减后重提。直接调用 `request` 的打印/计费/导入等 JSON 写请求同样受保护。
- **服务端 413**：`code='PAYLOAD_TOO_LARGE'`（目录文件保留 `CATALOG_FILE_TOO_LARGE`）；HTTP 413；`message` 使用统一业务文案。旧文案“提交内容过大，请分批提交”**已废弃**（本方案无分批流程，禁止误导）。R1 新文案（F25/F26 统一呈现同源使用）：

  > **本次提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。**

  预检与服务端同一句；如能可靠拿到实际/上限数字可另作辅助说明，拿不到不猜、不显示技术字段。413 与预检属于“明确未提交”，不得显示为“结果未知/可能已保存”。
- Web 客户端 `ApiError` 必须保留服务端顶层 `code`（`body.code`）；413/预检映射到同一稳定业务码与呈现。F25/F26 的三分结果、稳定码、未知结果引导与文案白名单在 R1-18 统一定义，本规格的 413/预检文案是其中一部分。
- 413 发生在路由/事务之前：不写业务表、不写库存/流水、不产生幂等记录或审计失败尝试；验收断言拒绝前后计数/指纹一致。
- **ER-02 认证/限流错误**：匿名/无效会话 401 `UNAUTHORIZED`；非 Web 403 `CLIENT_NOT_ALLOWED`；错源/带 Authorization 403 `ORIGIN_NOT_ALLOWED`；非管理员更正 403 `ROLE_NOT_ALLOWED`；闸门繁忙/排队超时 429 `RATE_LIMITED` + `Retry-After: 2`（文案见 §2，明确未执行、可稍后重试，不是结果未知）；合法授权后超 192MiB 仍 413 `PAYLOAD_TOO_LARGE`（新文案同 §5）；这些拒绝均发生在解析/业务写入前（401/403/429 在解析前；413 在解析上限时），无业务写入/幂等记录/审计失败尝试。Web `ApiError` 保留服务端顶层 `code`；429 走 F25/F26 稳定码映射与“明确未提交”分类。

## 6. 请求体 size proof（保守上界 + 合法构造实测，可复算）

测量脚本：`.local/review-rectification/r1-w0/size-proof.mjs`（只读本地构造，`JSON.stringify` 后 `Buffer.byteLength(...,'utf8')`；其中确认 `notShippedReason`、入库合计等越界字段组合是**保守上界，可能不满足业务合计校验、不是可提交请求**）；t26 修订另见 `.local/review-rectification/r1-w0/w0-fix-size.mjs` / `w0-fix-size-output.txt` 与 verifier 独立脚本 `.local/review-rectification/w0-verify/w0-size-independent.mjs`，`master@35fb6f29` + W0 拟定契约上限，2026-12-20 实测：

| 载荷（契约字段保守上界或满足合计的一个合法构造） | 实测字节 | 约 | 上限 | 结论 |
|---|---:|---:|---:|---|
| 出库计划 50 行：行备注 500 控制字符（转义 6B/码元）、合同号 80 控制字符、每对象 `customFields` 64KiB | 3,543,016 | 3.38 MiB | plan 8 MiB | 通过，余量 4.8 MiB |
| 入库创建 50 行 × 10,000 件（件重 2,000,000）× 7 位 + 行备注最坏转义 + 51×64KiB `customFields` | 7,518,830 | 7.17 MiB | inboundCreate 8 MiB | 通过，余量约 0.85 MiB |
| 确认 1 行 × 10,000 桶：每桶独立 UUID + 等级 32 控制字符 + 件重 7 位 + 件数 10 位 | 2,876,586 | 2.74 MiB | — | 单行 |
| 确认 50 行 × 10,000 桶，独立批号/等级，等级 32 控制字符（**契约字段保守上界**；backend-c 剔除 shipped 非法字段后 143,663,495） | 143,755,751 | 137.10 MiB | bucketCommand 192 MiB | 通过，余量约 55 MiB |
| 确认 50 行 × 10,000 桶，独立批号/等级，**满足行合计约束的一个合法构造（未证明为最大）**（backend-c 独立复核） | 141,163,345 | 134.62 MiB | bucketCommand 192 MiB | 通过（192MiB 由保守上界 143,755,751B 证明） |
| 确认 50 行 × 10,000 桶，独立批号/等级，等级 32 中文字符（现实最坏） | 95,755,751 | 91.32 MiB | bucketCommand 192 MiB | 通过 |
| 确认 50 行 × 10,000 桶，同一批号/等级分组、32 中文字符、**合法行合计**（backend-c 独立复核） | 8,176,645 | 7.798 MiB | bucketCommand 192 MiB | 距 8MiB 仅约 212KB；**不能覆盖独立批号/等级形状** |
| 更正 50 行 × 10,000 桶，独立批号/等级，等级 32 控制字符（保守上界；合法构造 140,013,462） | 143,594,501 | 136.94 MiB | bucketCommand 192 MiB | 通过 |
| 旧对象 `buckets` 50 行 × 200（UUID + 32 控制字符等级 + 10 位件数） | 3,322,493 | 3.17 MiB | bucketCommand 192 MiB | 保留兼容 |
| `POST /outbound/{id}/plan-changes` 50 条 `add_line`：原因 500 控制字符 + `memo` 500 控制字符 + `contractNo` 80 控制字符（本稿构造） | 200,416 | 195.7 KiB | plan 8 MiB | 通过；verifier 独立构造中文 94,923B / ASCII 44,923B / 控制 189,923B，旧 normal 10KiB 均 413 |
| P13-WX work-list 整单保存 200 条合法 `replace`：选择桶（实际 `batchId`+`grade`+件重）、`unitWeightGrams=pieceWeightGrams`、无 barcode、`reason` 200 控制字符、`clientKey` 80 控制字符、`grade` 32 控制字符（本稿构造） | 519,393 | 507.2 KiB | workList 1 MiB（1,048,576B） | 通过；verifier 同口径 454,837B（444.2 KiB）也 > 旧 256KiB；旧 W0 的 170,230B 构造不合法已废弃 |

推导要点：

- JSON 字符串最坏转义为 6 字节/UTF-16 码元（如 `\u0001`）；UUID 固定 36 ASCII；等级 `max(32)` 最坏 192 字节；件重 ≤2,000,000（7 位）；件数 ≤2,147,483,647（10 位）；`bucketGroups` 每桶独立分组时对象/键名/引号/逗号开销 32 字节量级，故每桶约 287 字节，10,000 桶/行 ≈2.87MB，50 行 ≈143.8MB。
- 自定义字段：每对象 65,536B × 51 = 3,342,336B；入库主体 50×10,000×8B（`2000000,`）=4,000,000B + 结构/备注 ≈0.18MB；合计 7.52MB。出库计划主体仅备注/字段，合计 3.54MB。
- 旧底稿的 5.45MB/50×10,000 基于仅 `[克,件数]` 且假设较短件数/空批号等级，既不是完整身份也不是可证明上界；已废弃。初版 W0 脚本曾把共享分组每桶件数取 10 位构造出 10.27MiB，该构造违反行合计约束，已纠正为满足合计的一个合法构造 8,176,645B（7.798MiB，未证明为最大）；独立身份形状的契约字段保守上界 143.75MB 与 192MiB 结论不变。复算脚本 `.local/review-rectification/r1-w0/backend-c-size-crosscheck.mjs` 与报告 `backend-c-f16-f17-size-review.md` 一并留档。
- **plan-changes 上界**：契约 `planChangeInputSchema` 为 `reason`（≤500）+ `changes`≤50；每条 `add_line` 含 `productCode`≤64、`plannedPackages`≤1,000,000、`plannedWeightGrams`≤1,000,000,000、`contractNo`≤80、`memo`≤500、可空 `batchId`/`grade`≤32。控制字符最坏构造 200,416B（50 条）远小于 plan 8MiB；无需放 customFields（契约无该字段）。`POST /outbound/{id}/plan-changes` 必须与计划写同归 `plan`，否则 normal 10,240B 会拒绝上表全部合法构造。
- **work-list 上界（按 P13-WX 实际 schema）**：`workListSaveInputSchema` 最多 200 操作；`replace={itemId,reason≤200,item}`；`item` 在 `entryMethod='select'` 时必填 `bucket{batchId,grade,pieceWeightGrams}`、无 barcode、`unitWeightGrams=bucket.pieceWeightGrams`、`clientKey`≤80、`lineId`≤64；`expectedTripId`/`expectedTripVehicleNo`（≤80）在 save 顶层（成对 guard），不在 item。最坏 200 条 replace 全控制字符构造 519,393B（verifier 同口径 454,837B），均 >256KiB、<1MiB；故 `workList=1MiB`。R1 基线尚无这些字段，这是合并兼容预留，不改 P13 契约/工作区。
- **解析性能与并发内存（backend-c/t43 实测；ER-02 后受认证+闸门保护）**：约 141MB 的契约字段保守上界 JSON 实测解析约 561ms、stringify 约 322ms、RSS 约 342MB、heap 约 276MB。**ER-02 后仅 bucketCommand 的解析移到认证/渠道/管理员校验之后并受 `LargeBodyGate` 并发限制**：匿名声明 150MiB 前缀 401 `UNAUTHORIZED`（268–274ms，gate `parsedLarge=0/parsedSmall=0/peakActive=0`，RSSΔ≈240KB）；匿名完整 9MiB body（supertest `.send` 与 raw http）稳定 401、无 ECONNRESET、gate 全 0、RSS 不增长；授权真实单行 10,000 桶 confirm 109,231B HTTP 200（9,661ms，10,000 桶流水/清零，`peakActive=1/parsedLarge=1`）；授权 **50 行×10,000 桶代表性载荷 45,953,900B（约 43.8MiB）** 过认证+闸门+192MiB 解析+完整契约/D3 校验后因缺桶返回业务 409 `BUCKET_ROW_MISSING`（非 413/429/401，约 2.30s，峰值 RSS≈777MiB/heap≈590MiB）；3×919KB 授权并发大请求返回 `[409,409,429]`（429 `RATE_LIMITED` + `Retry-After: 2`，约 102ms；`peakActive=1/peakQueued=1/parsedLarge=2/rejectedBusy=1/maxWait=635ms`，RSSΔ≈56.4MB）。R1 只对 4 条 `bucketCommand` 路由级放大（两确认别名、两类更正），`plan` 8MiB 仅 4 条计划写路由，`workList` 1MiB 仅 work-list 写路由，`inboundCreate` 8MiB、`bulk`/`stockPeek` 256KiB、`exports` 6MiB、未列/未知 normal 10KiB；不全局放大、不通过降上限解决。
- **ER-02 实测边界**：完整 143.7MB 契约字段保守上界未在测试内全量发送；50×10,000 桶只验证了 45,953,900B 代表性上限形状至业务校验（缺桶 409），**完整 50×10,000 真实库存成功入账/压测与并发内存仍未实测**（R22-L2 类边界）；192MiB 端点上限/解析路径未改变。其他较大上限路由（plan/inboundCreate 8MiB、exports 6MiB 等）仍按既有位置在认证前解析（R45-L2 低残余）；大请求闸门是单 Node 进程内存级（每实例 1 活跃+1 排队，多实例各自限制，慢连接/排队占用连接至多 10s，R45-L1）。若后续要把其他路由改认证后解析需另立任务评估（可能影响 multipart/导出）；压测若仍不可接受，按 U-03 第 7 条停下报告并评估分段/暂存方案（须整单一次确认、一次入账、失败完整回滚）。
- 若提高自定义字段单对象上界、或要求旧对象形状也支持 10,000、或未来 065 合并后新增桶维度，必须重做本表并更新上限；任何合法载荷超过上限时停下报告（U-03 第 7 条），不得静默降能力。

## 7. 全生命周期验收矩阵

1. **入库**：199/200/201/10,000 种不同件重（含重复重量）建单/确认成功；50 行 × 10,000 件请求体在上限内可提交；桶层/流水/摘要完整；入库更正/撤销/查询沿用既有链路。
2. **出库 D3 选择/提交/确认（按 R1 独立层 / 065 合并后集成层分层验收）**：
   - **R1 独立层（R1 测试库无 065、042 出库 CHECK 仍在）**：(a) 计划行无批号无等级（两维都通配）可跨批号、跨等级选择/提交/确认/更正/撤销并只动各自实际桶，同件重不同批号或等级互不串桶；(b) 计划行指定批号、等级留空（批号精确、等级通配）在同批多等级下只选该批各等级、不得串到其他批号；(c) 计划行指定批号+等级（两维精确）只允许该批该级；(d) **“仅指定等级”（`planBatchId=null && planGrade!=null`）规则用纯函数/注入 line meta 的单元测试覆盖**：服务端确认校验、`bucket-options` 过滤、Web 选择器/合计/提交规则均须做到等级精确、批号不限（任意实际批号/未分批均可），且实际库存桶仍拒绝“无批号有等级”。R1 独立测试库**不得**通过改 042/删 CHECK/伪造绕过创建真实仅等级计划行；真实仅等级计划行属于 065 提供的能力。
   - **065 合并后集成层（必过回归，R1 不写成已通过）**：P13-WX 065 合入并注册后，用真实 API/E2E 创建“仅指定等级”出库计划行（含无批号有等级），覆盖计划→跨批实际库存候选→选择→确认→更正→撤销→查询全生命周期与同重不同批/等级独立；由 P13-WX/合并验证责任方执行并留证。若队长另行要求 R1 独立端到端验证，只能在一次性临时测试库按既有 065 up/down SQL 作合规夹具（不注册进 R1 `migrate.ts`、不改 P13 文件），需队长明确批准；默认不做，不得绕过 042 CHECK。
3. **更正/撤销**：对上述实际桶做更正、置零、连续更正、撤销、再更正；同件重不同批/级只改目标桶；未列出原桶=0 语义保持；净零逐桶更正按 R1-10 保存行级汇总与完整证据链；撤销由服务端按原/有效桶反向，不依赖客户端桶列表。
4. **容量**：确认与更正 `bucketGroups` 199/200/201/10,000/10,001（前五档中前四通过、10,001 拒绝）；旧 `buckets` 200 通过、201 拒绝并明确为旧形状限制；同一行同时传两种形状 422；重复/不存在/换桶/加桶/改批级/合计不符 422 且零写入；50 行 × 10,000 桶（功能上至少单行 10,000 + 多行/字节构造，按测试预算记录边界）一次请求一次入账、失败完整回滚。
5. **请求边界**：各 class 上限/临界/超限 HTTP 与 Web 预检（UTF-8 中文/控制字符/自定义字段/长备注）；超限不发请求、保留草稿与 key、无写入；normal 路由仍 10KiB；`POST /outbound/{id}/plan-changes` 合法 50 条带长备注/合同号/原因成功（不 413）、超 8MiB 413 零写入；work-list 合并后 200 条合法 `replace`/`add`（含 D3 完整桶与原因）成功不 413、超 1MiB 413 零写入；R1 实现 `jsonBodyLimitBytes` 单测覆盖该四类 plan 路径与四条 work-list 写路径。**ER-02 请求边界/资源验收**：匿名/无效会话对 bucketCommand 大请求返回 401 且不解析（声明 150MiB 前缀与完整 9MiB body 均稳定 401，无 ECONNRESET、gate 解析计数 0、RSS 无大增长）；错源/非 Web/非管理员更正分别 403 且不解析；已认证合法 10,000 桶确认成功；已认证 50×10,000 代表性大载荷进入解析/业务校验（非 413/429/401）；并发大请求受闸门限制（最多 1 活跃+1 排队，其余 429 `RATE_LIMITED` + Retry-After 2 且未执行）；小请求/其他路由上限与认证语义无回退。完整 50×10,000 真实成功与 143.7MB 全量发送未实测，不写成通过。
6. **UI**：10,000 桶表格分页/虚拟可定位全部、不丢输入、不截断；批号/等级/件重显示正确，不显示 UUID；1440/1280 既有布局不回退。
7. **兼容回归**：P13-WX D3 规则/字段（`workListItemInputSchema.bucket`、`bucket-options` 实际桶、更正 `batchNo`）语义一致；workList=1MiB 按 P13 实际 schema 的合并兼容预留，P13 合并后以 200 条合法 replace 回归；仅等级真实计划行 API/E2E 按上条 065 合并后集成回归；B9 打印/计费/月单只读回归不受写链影响；旧对象桶幂等重放通过。
8. **证据与边界**：只跑定向 API/Web/受影响 E2E/迁移演练（本项无迁移）；不跑完整 `npm test`/E2E/L3；规格/契约/OpenAPI 同步；`git diff --check` 通过。

## 8. 明确不做 / 风险

- 不做分段上传、不做暂存表/草稿服务端持久化、不新增路由/权限点、不改确认/更正事务边界、不改业务上限（50 行/单行 10,000 件/每行 10,000 实际桶）、不降低 D3、不修改 P13-WX 分支/工作区/065。
- 192MiB 的 `bucketCommand` 只在四个业务写路由生效；其余按 §2 各自分类（`plan` 8MiB、`inboundCreate` 8MiB、`workList` 1MiB、`bulk`/`stockPeek` 256KiB、`exports` 6MiB、未列/未知路由 `normal` 10KiB），不全局放大。**ER-02 后该 4 条路由的 JSON 解析延后到认证/Web 渠道/同源/更正管理员校验通过之后，并受每实例 `LargeBodyGate`（1 活跃+1 排队+超时 10s）保护；解析前拒绝有界排空未读 body（空闲 250ms/上限 5000ms）以稳定返回 401/403/429/413；其他路由仍按既有解析位置与上限，不宣称全站先认证后解析。** 超大请求的内存/CPU 成本与单进程闸门/排队连接占用仍是保留业务能力的边界；R1 不通过降上限规避。多实例部署需在部署层评估限流（不以部署假设替代已实现闸门）；若后续要求压回 ≤8MB 或扩大认证后解析范围，应与用户确认分段/暂存方案（仍须整单一次确认、一次入账、失败完整回滚）。压测若显示无法接受，按 U-03 第 7 条停下报告，不自行改上限。
- 大桶数响应（bucket-options/更正摘要）本就不受请求体上限约束，但 Web 必须分页/虚拟化处理，避免 10,000 行 DOM 导致页面冻结。
- 旧对象形状上限 200 不作为业务能力验收；产品能力一律以 `bucketGroups` 10,000 验收。
- **L3-R2 回归澄清（R1-28，第一次完整 L3 后的 U3/D3 测试口径；无上限/D3 规则变更）**：D3 规则与请求上限不变（`bucketCommand` 仍 192MiB；50 行/单行 10,000 桶）；U3 旧测试期望“wildcard 计划下随机批号返 422”与 R1-03/R1-15 D3“未指定维度通配”契约冲突，已修正为非法实际身份 `batchId:null,grade:'优等品'` 仍 **422 `BUCKET_SCOPE_MISMATCH`**、wildcard 下不存在桶仍 **409 `BUCKET_ROW_MISSING`** + 零写入（t58 `f1797b40`）；未放宽校验/未改错误码/未降能力；t62 合同 25/25、t63 pass。第一次完整 L3 的共享 DB 慢读主因是 `originalActualSql`/`agingStock` 产品读模型缺陷（t58 语义等价修复）、非请求上限；E2E 清理/t61 Web 呈现修复不涉及本规格上限。第二次完整 L3 待执行（R1-29 仅本次 FL-09/FL-20 性能例外，不写成通过）。

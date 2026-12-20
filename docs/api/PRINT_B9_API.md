# 打印 B9 后端 API 与集成合同（B9-1 / B9-4）

> 状态（B9-1 实现，非验收通过）：本文件说明已实现的 `/api/v1/print/*` 接口字段与 B9-0 约束，供 B9-3 Web 与 B9-5 联调使用。
> **B9-0 尚未通过**（见 `.local/b9-0-verification.md`）：本实现不宣称真实 Jimu/PDF/XLSX 联调通过。定向测试使用注入的 Fake Jimu 客户端覆盖请求构造、错误分类、部分失败、重试、取消、过期与越权；真实联调证据仍待 B9-5。
> 统一响应 `{ code, message, data, traceId }`；下载/同步打印返回二进制文件（见下）。所有 `/print/*` 接口要求 Web 登录态（`requireChannel('web')`），写操作沿用 admin/operator 既有角色，不新增权限点或角色。

## 1. 13 入口注册表（代码常量，页面只显示中文）

| # | key（仅代码/契约使用） | 中文入口 | 动作 | 输出 | 目标 | 同步/异步 |
|---|---|---|---|---|---|---|
| 1 | `inbound.list.print` | 入库记录 | 打印 | PDF | 入库单 1–50 张（同货主） | 1–2 张同步，≥3 异步 |
| 2 | `inbound.detail.print` | 入库详情 | 打印 | PDF | 当前入库单（单张） | 同步 |
| 3 | `outbound.list.print` | 出库列表 | 打印 | PDF | 纸单出库单 1–50 张（同货主） | 1–2 张同步，≥3 异步 |
| 4 | `outbound.detail.print` | 出库详情 | 打印 | PDF | 当前纸单出库单（单张） | 同步 |
| 5 | `outbound.trip.delivery-note.print` | 本次送货单 | 打印 | PDF | 指定已确认趟次（一次一趟，必须 `tripId`） | 同步 |
| 6 | `outbound.task.print` | 拣货任务 | 打印 | PDF | 纸单拣货任务（同货主，1–50） | 1–2 张同步，≥3 异步 |
| 7 | `reports.details.template-export` | 出入库明细 | 导出模板 | XLSX | 当前筛选/选中快照 | 一律异步 |
| 8 | `reports.stock-summary.template-export` | 收发存汇总 | 导出模板 | XLSX | 同上 | 一律异步 |
| 9 | `reports.stock-ledger.template-export` | 库存流水 | 导出模板 | XLSX | 同上 | 一律异步 |
| 10 | `reports.aging.template-export` | 库存库龄 | 导出模板 | XLSX | 同上 | 一律异步 |
| 11 | `reports.turnover.template-export` | 周转率 | 导出模板 | XLSX | 同上 | 一律异步 |
| 12 | `reports.count-variance.template-export` | 盘点差异 | 导出模板 | XLSX | 同上 | 一律异步 |
| 13 | `statements.detail.reprint` | 货主月单 | 重印 | PDF | 指定月单版本快照 | 一律异步 |

预留 `billing.statement.print` / `jobType=billing_statement` 仅在契约/任务枚举中保留；B9 不注册界面入口、不返回模板可配置项，提交 `jobType=billing_statement` 返回 422 `PRINT_BILLING_NOT_AVAILABLE`。

`GET /print/buttons` 返回 `{ items: [{ key, label, actionLabel, purpose, targetType, groupKey, formats, maxDocuments, reportKind, alwaysAsync, available, templateCount }] }`。`key` 供前端提交使用，界面只显示 `label`/`purpose` 等中文；`available=false` 表示尚未配置已启用已发布模板。

## 2. 设置与连接检查（仅 admin）

- `GET /print/settings` → `{ workbenchUrl, timeoutSeconds, defaultCopies, fallbackEnabled, credentials: { exportBaseUrlConfigured, apiTokenConfigured, readerConfigured }, lastCheck, updatedAt, updatedBy }`。**不返回**内网导出地址、Token、只读账号或连接串。
- `PUT /print/settings`：仅接受 `workbenchUrl`（HTTPS，禁止用户名/密码/query/hash）、`timeoutSeconds`（5–120）、`defaultCopies`（1–50）、`fallbackEnabled`；严格对象，未知字段（如 `jimuToken`、`apiUrl`、`readerDsn`）422。保存写脱敏审计 `print.settings.update`。
- `POST /print/settings/test` → `{ checkedAt, checks }`，四类固定顺序：`jimu`（WMS→积木，部署预置健康报表极小导出 + MIME + PDF 签名）、`reader`（积木→只读数据源；WMS 仅核对 `WMS_PRINT_READ_DSN` 是否配置，真实只读权限/快照隔离由积木侧验证）、`workbench`（管理员浏览器→工作台；核对 HTTPS 地址已配置，实际登录由管理员浏览器确认）、`catalog`（中文字段目录）。每项 `{ category, label, status: 'ok'|'failed', message, checkedAt }`。不创建正式打印任务；写审计 `print.settings.test`。

## 3. 模板检查/发布版本（仅 admin 写）

模板绑定字段：`name`（模板菜单项名称）、`buttonKey`（13 入口之一，来自注册表）、`ownerCode`（显式货主或 `null` 通用）、`reportId`（目标积木实例**数值** ID）、`outputFormat`（`pdf`/`xlsx`/`both`；报表入口仅接受 `xlsx`/`both`，单据与月单仅 `pdf`/`both`）、`paper`。

- `reportId` 是十进制字符串（真实 Jimu 19 位雪花 ID 超出 JS 安全整数；输入可传数字或纯数字字符串，输出/落库均为字符串）。传来源 code、旧 ID 或非数字返回中文 422/检查失败。
- `GET /print/templates?buttonKey=&ownerCode=&scope=business|manage`：`business`（默认，登录用户）只返回已启用且已发布模板；**未传 `ownerCode` 时只返回通用模板（`owner_code IS NULL`）**，传 `ownerCode` 时返回 `owner_code IS NULL OR owner_code=?`（不枚举其他货主专用模板名称）；`manage` 仅 admin，返回全部（含停用）。模板返回 `{ id, name, buttonKey, buttonLabel, purpose, ownerCode, ownerName, ownerScope: 'owner'|'common', reportId, outputFormat, paper, enabled, published, publishedVersion, publishedAt, capabilities: { showOwnerName, showConsigneeName }, updatedAt }`。
- `POST /print/templates/validate`：入参 `{ buttonKey, ownerCode, reportId, outputFormat, paper }`，返回 `{ passed, checks: [{ key: 'report'|'fields'|'format'|'paper'|'image'|'owner', label, passed, message }], fingerprint, dataContract: 'b9-1', imageDependencyHash }`。**预览不写模板、不建任务**。检查失败以中文列出原因（字段缺口列出缺少的中文名）。**B9-5 元数据适配**：真实 Jimu 2.3.0 不返回独立字段/图片元数据时，从 `jsonStr` 设计的 `#{数据集.字段}` 引用提取字段、从 `imgList` 生成图片依赖引用指纹；存在报表但字段元数据/引用均不可得时，`fields` 检查不直接阻断，消息明确按 WMS 数据合同版本 + 模板适配清单核对、发布后以真实导出验证。全角括号字段以安全 `fieldName`（如 `实收重量千克`）被引用、`fieldText` 保留合同中文名，WMS 用 `jimuFieldAlias` 映射还原后核对。
- `POST /print/templates`：保存为**停用**模板，写审计；`GET /print/templates/:id` 未提供独立路径，使用列表返回。
- `PUT /print/templates/:id`：未发布模板可改绑定字段；**已发布模板绑定字段（入口/货主/报表 ID/格式/纸张）不可原地修改** → 409 `PRINT_TEMPLATE_PUBLISHED_READONLY`；仅可改 `name` 与 `enabled`。未发布模板 `enabled=true` → 422 `PRINT_TEMPLATE_NOT_PUBLISHED`。
- `POST /print/templates/:id/publish`：重新执行检查；不通过 422（返回检查结果），通过后冻结 `reportId`、`data_contract`、`outputFormat`、`paper`、`definition_fingerprint`、`image_dependency_hash`、`capabilities` 为 `print_template_versions` 新版本并启用。返回 `{ template, version, fingerprint }`。已发布模板再次发布 → 409。
- **目标模板内容变化检测**：每次任务创建前重新检查目标报表并比对版本指纹；不符/检查失败 → 409 `PRINT_TEMPLATE_FINGERPRINT`，停止新任务并给中文提示。旧任务重试/补打继续使用原 `template_version_id` 与旧 `reportId`。
- 新版本流程：管理员在积木侧复制/新建报表得到**新的 reportId**，在 WMS 新建模板绑定新 reportId 后发布；WMS 不调用 Jimu `saveDb`（避免 B9-0 F-01 重复数据集问题），不自行伪造 Jimu `code`（F-10/F-11）；新 reportId 必须由管理员确认后填写。

`capabilities`：入库入口默认 `{ showOwnerName: true, showConsigneeName: false }`；出库/趟次/拣货默认两者 `true`；报表/月单两者 `false`。任务 options 请求模板未声明的显示开关 → 422 `PRINT_OPTIONS_NOT_SUPPORTED`。

`GET /print/catalog` 返回 `{ contractVersion: 'b9-1', groups: [{ name, datasets: [{ name, description, fields: [{ name, type, unit, precision, description, example }] }] }] }`，供「数据与字段说明」抽屉；不包含内部数据集代号、snapshot key、UUID、货主编码。

## 4. 打印任务

### 4.1 `POST /print/jobs`

必须携带 `Idempotency-Key`（UUID；缺失/格式错 422 `PRINT_IDEMPOTENCY_REQUIRED`）。幂等键按 `operator + 幂等键` 唯一；同键同正文重放返回原任务结果（同步任务返回同一文件；未完成/失败返回 202 job 或原错误），同键不同正文 409 `IDEMPOTENCY_CONFLICT`。请求体按 `jobType` 严格区分：

```jsonc
// 1) document_print
{
  "jobType": "document_print",
  "buttonKey": "inbound.list.print",       // 必须与模板绑定的入口一致
  "templateId": "<uuid>",                   // print_templates.id（当前发布版本自动冻结）
  "documentIds": ["<入库单/出库单 id>"],      // 去重校验；同货主；上限 50（详情入口 1）
  "tripId": "<uuid|null>",                 // outbound.trip.delivery-note.print 必填且为该单已确认趟次
  "format": "pdf",                         // document_print 仅 pdf
  "options": { "showOwnerName": true, "showConsigneeName": true, "copies": 1 }
}
// 2) report_template_export
{
  "jobType": "report_template_export",
  "buttonKey": "reports.details.template-export",
  "templateId": "<uuid>",
  "format": "xlsx",
  "scope": "all" | "page" | "selected",
  "query": { "scope": "inventory", "fromDay": "2026-12-01", "toDay": "2026-12-19", "owner": "A,B" },
  "viewToken": "<64位十六进制，来自对应报表接口响应>",
  "selected": [{ "id": "<报表行 id>", "token": "<rowTokens[id]>" }]   // scope=selected 时必填
}
// 3) statement_reprint
{
  "jobType": "statement_reprint",
  "buttonKey": "statements.detail.reprint",
  "templateId": "<uuid>",
  "statementId": "<月单版本 id，即 monthly_statements.id / 现有 /statements/:id>",
  "statementVersion": 1,                   // 可选；提供时必须与版本一致，否则 422
  "format": "pdf",
  "reason": "客户要求重印原版",              // 必填
  "note": "可选备注"
}
```

**校验（服务端二次校验）**：

- 单据：入口与模板匹配、模板启用且已发布、目标指纹一致；同货主（跨货主 422 `PRINT_MIXED_OWNER`）；单据存在；入库仅 `posting_state=confirmed`；出库列表/详情仅 `confirmed/partially_shipped/short_closed`，拣货任务仅 `open/partially_shipped`（`frozen` 不允许）；`outbound.trip.delivery-note.print` 必须带明确趟次、且趟次 `status=confirmed` 且属于该单；出库列表/详情/任务不使用计划量冒充实发（计划量与已确认实发分列）；**R-02 已记录产品决定（`DECISION_LOG` B9R-7）：不新增手持终端标记/来源字段**，仅纸单/拣货任务约束沿用既有出库状态与入口权限，不虚构来源标记；若未来端侧订单需独立区分另立数据模型决定并迁移。
- 报表：`query` 按对应报表参数 schema 严格解析（不接受任意 SQL/URL）；`viewToken` 与当前视图/快照校验，变化返回 409 `PRINT_VIEW_CHANGED`；`selected` 的 id/token 必须匹配（409 `PRINT_REPORT_SELECTION`）；范围行数上限 100,000（超限 422 `PRINT_REPORT_TOO_LARGE`，不截断）；空范围 422 `PRINT_REPORT_EMPTY`。`owner` 支持多货主（逗号分隔）；`owner_scope_snapshot` 保存 `{ mode: 'single'|'multi'|'all', owners: [{ code, name }], ownerCodes }`，不会用单值 `owner_code` 过滤报表。**别名按每行所属货主解析并冻结进报表模板导出数据**：收发存汇总/库存流水/盘点差异用行内 `ownerCode`；出入库明细行无 `ownerCode`，以行 `id` 关联 `stock_journal.owner_code`（单货主筛选时回退到该货主）；库龄/周转率按仓库+商品聚合且行内无货主，仅当筛选恰为单一货主时套用该货主别名，多货主/全部时不猜测（避免把某货主叫法套到混合行）；当前六报表无客户列，故不涉及客户别名。
- 月单：只读指定版本落库快照（`monthly_statements`/`lines`/`changes`），不联当前主数据、不重算、不套用当前别名；请求原因必填；写入 `statement.print` 审计（`after.period/version/reason`）；停用货主历史版本仍可重印。
- 预留 `billing_statement` 422。

**响应**：

- 1–2 张单据 PDF（含补打同类任务）：先落父任务/子项/快照/审计，再同步执行并返回 **200 文件**：
  - `Content-Type: application/pdf`，`Content-Disposition: attachment; filename*=UTF-8''...`
  - 响应头 `X-Print-Job-Id`（UUID）、`X-Print-Job-No`（`PR-YYYYMMDDHHMMSS-XXXXXX`）。
  - 至少 1 项成功时返回文件（多张合并为单个 PDF；部分失败仍返回已成功项并在任务详情列出失败项）；全部失败返回 502 `PRINT_JOB_FAILED`，`data: { jobId, jobNo }`（任务已落库，可在打印记录中重试）。
- 3 张及以上单据、报表模板导出、月单重印：**202** `{ code:'OK', data: { jobId, jobNo, status:'waiting', statusLabel, async:true } }`；前端轮询 `GET /print/jobs/:id`（建议 800ms）直到 `succeeded/partial/failed/cancelled`。

### 4.2 任务查询与下载

- `GET /print/jobs/:id` → `{ id, jobNo, jobType, jobTypeLabel, buttonKey, buttonLabel, status, statusLabel, format, templateId, templateName, templateVersion, options, ownerNames, parentJobId, reprintNo, reprintReason, reprintReasonLabel, reprintNote, operator, operatorName, createdAt, finishedAt, errorMessage, file: { state:'none'|'ready'|'expired'|'missing', name, bytes, expiresAt, mediaType }, totalItems, succeededItems, failedItems, cancelledItems, items: [{ id, itemNo, itemType, targetLabel, status, statusLabel, errorMessage, file, attemptCount }] }`。
  - **不返回** `snapshot_key`、内部单据 id、reportId（任务详情不需要）或积木地址/Token。
  - 角色：admin 可查看全部；operator 仅能查看/下载本人创建的任务（403 `PRINT_JOB_FORBIDDEN`）。
- `GET /print/jobs/:id/file`：仅当任务为 `succeeded/partial/cancelled` 且 `file.state='ready'` 时返回文件原件（PDF `application/pdf`、XLSX `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`）；`cancel_requested` 或执行中 409 `PRINT_FILE_NOT_READY`；文件过期（24h）返回 410 `PRINT_FILE_EXPIRED`（中文「文件已过期，记录仍保留，可按原因发起补打」），同时把文件状态置 `expired` 并删除临时文件，任务/子项/尝试记录保留；文件缺失/校验失败 409 `PRINT_FILE_MISSING`。
- `GET /print/jobs?view=tasks|documents&page=&pageSize=&jobType=&status=&format=&ownerCode=&keyword=` →
  - `view=tasks`（默认）：`items: PrintJobSummary[]`（不含 items 列表，含计数与文件摘要）；
  - `view=documents`：按 `(item_type, target_label)` 聚合最新一条任务，返回 `documentItems: [{ targetType, targetLabel, latestJobId, latestJobNo, jobType, jobTypeLabel, buttonLabel, templateName, ownerNames, format, status, statusLabel, reprintNo, reprintReasonLabel, createdAt, operatorName, file }]`；**`total` 为聚合后的单据/目标总数，`page`/`pageSize` 作用于聚合结果，`documentItems` 仅当前页；`items` 固定为空数组**。
  - `view=tasks`：**`total` 为任务总数，`items` 为当前页任务摘要；`documentItems` 固定为空数组**。
  - operator 仅本人任务；admin 全部。
- `POST /print/jobs/:id/retry`：仅 `failed`/`partial` 任务且有失败子项；复用原 `jobId`、原快照、原模板版本，只把失败子项重置为 `waiting`、写新的 `print_job_attempts`（`retry_no` 递增），成功项不重跑、不重复调用积木；不计补打。**202** `{ jobId, jobNo, status:'waiting', ... }`。可选 `Idempotency-Key`（同键同 jobId 重放返回首次受理结果）。没有失败项/状态不符 → 409 `PRINT_JOB_NOT_RETRYABLE`。
- `POST /print/jobs/:id/cancel`：`waiting/running` → `cancel_requested`；当前积木请求完成后停止后续子项，未开始子项置 `cancelled`，已生成项保留并合并可下载，最终状态 `cancelled`。已结束任务 409 `PRINT_JOB_NOT_CANCELLABLE`。返回任务详情。可选 `Idempotency-Key`。
- `POST /print/jobs/:id/reprints`：必须带 `Idempotency-Key`；请求体 `{ reason: 'lost'|'damaged'|'customer_request'|'other', note? }`（`other` 必须带备注）。仅 `succeeded/partial` 原任务可补打（失败任务用重试）；创建**新任务**：`parent_job_id` 指向原任务、`reprint_no` 递增、`reprint_reason/note` 记录；复用原业务快照、`display_snapshot`、`options_snapshot` 与原模板版本（月单从版本快照重建，不重算）；公共打印信息写 `补打标记=是`、`补打次数=N`、`补打原因`、`水印文案=补打 · 第 N 次 · 原因`。新任务按原任务类型同规则返回：单据 1–2 张同步 200 文件，其余 202 `{ jobId, ... }`。原任务不被改写。幂等重放返回同一补打任务。**临时快照 key 超过 24h 或已被清理后仍可补打**：补打从任务的持久业务快照副本（WMS 内部保留，不随 24h 清理）复制到新任务的新临时 key，不退回当前业务数据。

### 4.3 状态 / 错误

- 任务状态：`waiting`（等待中）、`running`（生成中）、`partial`（部分失败）、`succeeded`（已完成）、`failed`（失败）、`cancel_requested`（正在取消）、`cancelled`（已取消）。
- 子项状态：`waiting`（等待）、`running`（生成中）、`succeeded`（已生成）、`failed`（失败）、`cancelled`（已取消）。
- 错误分类仅内部记录在 `print_job_attempts.error_category`：`product`（模板/范围/签名等）、`environment`（配置缺失、超时、网络、Jimu 5xx）、`security`（Jimu 认证拒绝）。
- 常见错误码：422 `PRINT_TRIP_REQUIRED`/`PRINT_TRIP_MISMATCH`/`PRINT_TRIP_NOT_CONFIRMED`/`PRINT_TRIP_SINGLE`/`PRINT_DETAIL_SINGLE`/`PRINT_DOCUMENT_NOT_PRINTABLE`/`PRINT_MIXED_OWNER`/`PRINT_OPTIONS_NOT_SUPPORTED`/`PRINT_TEMPLATE_NOT_PUBLISHED`/`PRINT_TEMPLATE_MISMATCH`/`PRINT_STATEMENT_VERSION`/`PRINT_REPORT_EMPTY`/`PRINT_REPORT_TOO_LARGE`；409 `PRINT_TEMPLATE_FINGERPRINT`/`PRINT_TEMPLATE_PUBLISHED_READONLY`/`PRINT_VIEW_CHANGED`/`PRINT_REPORT_SELECTION`/`PRINT_JOB_NOT_CANCELLABLE`/`PRINT_JOB_NOT_RETRYABLE`/`PRINT_JOB_NOT_REPRINTABLE`/`PRINT_FILE_MISSING`/`PRINT_FILE_NOT_READY`/`IDEMPOTENCY_CONFLICT`；410 `PRINT_FILE_EXPIRED`；502 `PRINT_JOB_FAILED`/`JIMU_UNAVAILABLE`/`JIMU_AUTH_FAILED`/`JIMU_TIMEOUT`。
- 界面只显示 `message` 中文与可选追踪号；内部错误码仅日志/追踪。**任何响应/日志/错误不包含** Token、内网导出地址、只读账号、DB 用户名/表名、SQL 或 Jimu 原始响应。

## 5. 打印别名

- `GET /print/aliases?ownerCode=&objectType=` → `{ items: [{ ownerCode, ownerName, objectType, objectTypeLabel, objectCode, objectName, alias, enabled, updatedAt }] }`（`objectCode` 仅数据层/接口使用，界面不展示；`objectName` 为内部对象名称）。
- `POST /print/aliases` / `PUT /print/aliases`（admin）：`{ ownerCode, objectType: 'warehouse'|'customer'|'product', objectCode, alias, enabled? }`。唯一键 `(ownerCode, objectType, objectCode)`；重复新增 409 `PRINT_ALIAS_DUPLICATE`；编辑不存在 404 `PRINT_ALIAS_NOT_FOUND`；审计 `print.alias.save`。`objectCode`：仓库/客户编码；商品为 `master_products.id`（UUID）或其 `code` 均可（服务端归一为商品 id）。
- `POST /print/aliases/import/preview`（admin）：`{ ownerCode, objectType, rows: [{ objectCode?, objectName?, alias, enabled? }] }`（1–1000 行；对象标识与名称至少一项；名称歧义须填标识）。返回 `{ previewToken, fingerprint, valid, expiresAt, rows: [{ rowNo, objectCode, objectName, alias, enabled, action:'create'|'update'|'noop'|'error', issues }], issues }`。**预览不写生效别名**，只写临时预览表（15 分钟有效）。
- `POST /print/aliases/import/commit`（admin）：`{ previewToken, fingerprint }`（**二者均必填**；缺省/格式错指纹 → 422 `PRINT_ALIAS_FINGERPRINT_REQUIRED` 中文）；事务内复核对象仍存在、预览未过期/未使用、指纹一致（不符 → 409 `PRINT_ALIAS_PREVIEW_EXPIRED`）；整批原子 upsert 并审计 `print.alias.import`；返回 `{ applied, created, updated, unchanged }`。无效/已用/过期 → 409 `PRINT_ALIAS_PREVIEW_EXPIRED`；校验失败整版不生效 422 `PRINT_ALIAS_IMPORT_INVALID`。
- `GET /print/aliases/template`：XLSX 模板（列：对象标识、对象名称、对外叫法、是否启用 + 填写说明）。
- 别名只影响打印与模板导出快照；页面/库存/报表/明细导出不变。历史任务用 `display_snapshot`，改别名不回写。

## 6. Jimu 客户端与 B9-0 约束

实现位置：`apps/api/src/features/print/jimu.ts`。只读取部署环境 `JIMU_EXPORT_BASE_URL`、`JIMU_API_TOKEN`、`JIMU_HEALTH_REPORT_ID`、`WMS_PRINT_READ_DSN`（仅用于「已配置」布尔判断）；浏览器不录入、不回显、不落库。

- **请求构造（B9-0 F-12）**：逐项调用 `GET /jmreport/exportReport?exportParams=<JSON 数组>`；数组元素 `{ reportId（字符串）, exportType: 'pdf'|'excel', fileName, sheetId:'', queryParam: { snapshot_key } }`；由 `URLSearchParams` 单层编码（禁止双重编码）；Token 仅放 `X-Access-Token` 请求头，不入 URL/日志；不使用 Jimu 多报表 ZIP（F-05：全有或全无）。
- **元信息（B9-0 E8/R-01）**：`GET /jmreport/get/{reportId}` 确认目标报表存在并读取 `jsonStr`/`printConfig`；真实 Jimu 2.3.0 不返回独立中文字段列表/图片 hash 时，从设计 `#{数据集.字段}` 引用提取字段、从 `imgList` 引用与几何生成图片依赖引用指纹；`fields` 来源元数据/设计引用兼容；元数据与引用均缺失时不再直接阻断发布/新任务，按 WMS 数据合同版本 + 模板适配清单核对，发布后以真实导出验证（消息明确）。图片底图字节 hash 由模板适配清单登记，`image_dependency_hash` 为设计图片引用指纹。
- **响应校验（F-04/F-06/E6）**：状态码非 2xx 分类映射；MIME 与文件签名+非空双校验（PDF 允许 `application/pdf`、`application/vnd.ms-pdf`、`application/octet-stream`；XLSX 允许 OOXML/`application/vnd.ms-excel`/`application/octet-stream`；**空/缺失 Content-Type、HTML/JSON/空体/错类型一律失败**，真实 Jimu 2.3.0 已返回明确 PDF/XLSX MIME）；通过后 WMS 统一以 `application/pdf` 或 XLSX MIME 输出。Jimu 原始错误/SQL/DB 用户名/表名/地址绝不透传。
- **快照 key 与持久业务副本（F-03/E4、V-01/V-02/V-03）**：`snapshot_key` 固定 **32 位小写十六进制**（`^[a-f0-9]{32}$`），由 WMS `randomBytes(16)` 生成；读取/构造 Jimu 请求前做白名单校验；快照绑定 `job_id`/`item_id`/所属货主范围/有效期；`readSnapshot` 校验任务、子项、货主、允许数据集与过期（无效/过期 404 中文；跨任务/跨子项/跨货主/跨数据集 403；**到期时间按 UTC 显式解析**，24h 精确边界：+23:59 通过、+24:00 过期）。每个子项同时写一份**持久业务快照副本**（独立 32-hex 内部 key，存 `print_job_snapshots`、到期 9999-12-31；只存 `target_ref_json` 内部引用，永不下发 Jimu/浏览器），供超过 24h 的补打/历史重印复制；24h 清理只删除过期临时 key 行与文件，任务历史、尝试记录、持久业务副本永久保留；不以当前数据替代过期快照。**清理（V-02）**：打印服务启动即注册统一维护任务（`startPrintMaintenance`，默认 10 分钟，可用服务器环境 `PRINT_MAINTENANCE_INTERVAL_MS` 调整），立即并周期性清理过期临时快照、过期临时文件并置 `file_state='expired'`，不依赖用户访问；创建任务时也会顺带执行一次。**残余风险**：Jimu 2.3.0 SQL 数据集对 `${snapshot_key}` 是转义字符串替换而非 prepared binding（E4 已记录）；因此 WMS 侧必须保持 32-hex 白名单 + 只读数据源最小权限 + 不开放任意 SQL 数据集直连业务库。是否改用 Jimu API 数据集仍待 B9-5/用户决定。
- **数据集保存**：WMS 不调用 Jimu `saveDb`/`saveReport`，避免 B9-0 F-01（重复 saveDb 生成多行数据集导致导出 500）；模板设计与复制由管理员在隔离/目标实例完成，WMS 只登记并校验 `reportId` 与指纹。
- **版本/新 reportId（F-11）**：如使用 Jimu `reportCopy`，需从列表查询确认新 reportId 后再在 WMS 新建模板发布；WMS 不伪造 code/ID。

## 7. 其他边界

- 临时文件目录：默认 `.local/print-files/<数据库名>`（测试可注入隔离目录）；文件名仅由服务端 UUID 与格式生成，不接受用户路径；下载再次校验 hash/签名/大小/过期与 UTC 解析的过期时间。24h 后由维护任务（或创建任务时）删除临时文件并置 `expired`，保留任务历史；过期后补打/重印读取持久业务快照副本。
- 首期不实现计费/简易打印降级任务（`fallbackEnabled` 仅保存设置）；不新增第二种打印入口；报表与单据模板入口严格分离。
- 测试与证据：`npx tsx --test apps/api/tests/print-b9.test.ts apps/api/tests/print-migration.test.ts apps/api/tests/print-b9-templates.test.ts`（Fake Jimu + 模板资产检查，覆盖 B9-0 失败模式与 B9-5 视图/元数据适配）；本地真实 Jimu 验证证据见 `.local/evidence/b9-5/`（不进 Git），**生产部署、HTTPS/登录/真实账号、实体套打验收仍未完成，B9-0 不写通过**。

## 8. B9-5 受限只读数据源与模板资产（本地前置）

- **只读数据源**：`scripts/print/read-models.sql` 在 `print_job_snapshots` 上建 16 个 `v_print_*` 视图（只读 24h 临时快照、中文字段投影、隐藏 9999 持久业务副本、SQL SECURITY DEFINER、不读业务/用户/权限表）；`scripts/print/provision-readonly.ts` 应用视图、创建/更新只读账号、仅授予 16 个视图 `SELECT`、并自检拒绝 `print_job_snapshots`/`owner`/`inbound_receipts`。详见 `docs/api/PRINT_B9_READONLY_VIEWS.md`。
- **模板资产**：`docs/references/print-templates/`（来源只读适配版、宁波合成样张、底图、manifest、README）；数据集 SQL 只查 `v_print_*` 视图并使用 `snapshot_key` 参数；模板字段使用安全 `fieldName` + 合同 `fieldText`；来源/输出/底图 SHA-256 在 manifest 记录。套打预印底图物理定位/纸张测量未完成，不得作为生产套打定位验收。
- **本地验证**：隔离库 `maozhi_test_b95…` + loopback Jimu 2.3.0 配置 C 上，只读账号 `testConnection` 成功、允许视图查询成功、基础/业务/账号表被拒；有效 key 60 行，过期/无效/注入 key 0 行；WMS 真实 Jimu 校验/发布入库（26 字段）、送货单/套打（31 字段+图片引用指纹）并完成真实入库打印任务。**E1/E2 生产部署/HTTPS/登录/部署密钥/真实账号仍 pending；B9-0 仍未通过。**
- **R2 模板补齐（2026-12-19，用户决定）**：`docs/references/print-templates/` 新增 `outbound-order.adapted.json`（`outbound.detail.print`/`outbound.list.print`/`outbound.task.print` 同出库单数据合同复用）、`statement.adapted.json`（`statements.detail.reprint`，只读指定版本快照）、六份报表 XLSX 模板 `reports.*.xlsx.json`（对应 `reports.*.template-export`，每任务单份 XLSX，读取 `WMS_PRINT_REPORT` 冻结列/行/范围）；13 入口均有模板资产或明确复用。`manifest.contractSources`/`source.fieldsHash`/`outputs` 记录合同来源及输出 hash；三份桌面来源 JSON 未改。`jimuFieldAlias` 适配真实 Jimu 2.3.0：移除 ASCII 字母/Σ/符号，数字开头字段加 `f_` 前缀（如 `f_030天吨`），`fieldText` 仍为合同中文名；WMS 字段检查按同映射还原。本地隔离真实 Jimu 验证：六报表 XLSX 均 200/OOXML MIME/PK 头/5 行数据/列头齐全；出库单/月单 PDF 均 200/%PDF-/1 页；WMS 真实 Jimu 检查/发布 10 次覆盖 13 入口（字段 26/40/12/14/16/12/11/14 齐全）。证据 `.local/evidence/b9-5-r2/`、报告 `.local/b9-5-r2.md`。**T9-03 生产/E1/E2/E9/真实生产模板录入、T9-04 实体套打定位、T9-05/T9-06 低残余未关闭；B9-0 仍未通过。**

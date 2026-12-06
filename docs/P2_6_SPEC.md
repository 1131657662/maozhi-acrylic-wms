# P2-6 商品/批次 Excel 导入：本批理解 + 短规格（048）

> 批次：P2-6（P2 收尾批），分支 `codex/p2-6-master-import`，起点 `master@1345725d`（P3-3b2c 合并后收尾；工作区干净）。
> **迁移判断：需要 048**——两步式导入需要持久化「预览任务 + 逐行暂存」，否则无法在确认时安全重放、幂等与留证；048 只建导入元数据表，不写单据/库存，也不改商品/批次既有结构。下一个迁移号随之变成 **049**。
> **状态（2026-12-04）**：**P2-6 已按用户批准的 FL-13 例外以 `--no-ff` 合并 master（merge `c905df6e`，parents `1345725d` + `24e72236`；origin/master 同步 `c905df6e`）**；合并后收尾 `codex/p2-6-closeout` 仅 docs/.dsh。代码/L3 `da0d3c77`（L3 运行 HEAD `e39b553a`，仅其上的 t7 nit 文档修正）；t4 独立评审 needs_revision → t6 修复 F1–F5 → t7 复审 **pass**；t5 收口与合并结论见 [P2_6_ACCEPTANCE.md](./archive/acceptance/P2_6_ACCEPTANCE.md)。未写样本库；048 已应用预览库，库存指纹 127/4637/1393.1562 不变。**FL-13 例外不关闭 FL-13**（FL-11/13/14 保持 OPEN）。
> 业务口径以 `P2_SPEC` §3.2/§3.3/§4、`MASTER_DATA_SPEC` §14.3/§14.6、`MULTI_OWNER_SPEC` §4.2/§4.4（Q11）为准，与旧表述冲突处按本文件「§12 口径变更」执行；旧行不删。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 只读核对 | 分支起点 `master@1345725d`；`apps/api/migrations` 最新 `047_bucket_stocktake`，下一号 **048**；`IMPLEMENTATION_PLAN` P2-6 = 商品/批次 Excel 导入、自动创建预览、P2 验收，048；`DECISION_LOG` 中 P2-1 已登记 `POST /master/products/import`（一次性逐行提交，无预览确认），P2-5「不做」把导入与自定义字段导入模板留给 P2-6，`AF-P2-4-2` 把「必填自定义字段导致导入逐行 422」留给本批。 |
| 范围 | ①**模板**：商品/批次两张 xlsx 模板（核心列 + 启用自定义字段列）；②**预览**：解析、表头校验、逐行校验、文件内重复判定，落 048 的 job/rows，**不创建商品/批次**；③**确认**：同一事务落库预览通过行（商品/批次 + 自定义字段值 + 索引），错误行只报告不落库；④**错误行报告**：逐行中文原因与提示，Web 可导出错误行 CSV；⑤**权限/审计/幂等**：admin-only、job 级导入审计 + 逐行档案审计、重复确认幂等；⑥**Web**：商品页签「导入商品」与批次子视图「导入批次」，不新增路由/侧栏/权限点。 |
| 涉及文件 | 本规格；`apps/api/migrations/048_master_import_jobs.{up,down}.sql`、`apps/api/src/db/{migrate,master-import-migration}.ts`、`scripts/sql/verify-master-import.sql`、`apps/api/tests/master-import-migration.test.ts`；`P2_SPEC`、`MASTER_DATA_SPEC`、`IMPLEMENTATION_PLAN`、`DECISION_LOG`、`docs/README.md`。实现文件清单见 §15。 |
| 必须守住的不变量 | ①**只建主数据**：不建入库/出库单、不写 `stock`/`stock_aggregate`/`stock_buckets`/`stock_journal`、不改计量模式与单据状态；导入前后库存/流水/单据指纹差 0。②**先预览后确认**：任何新建商品/批次都必须经预览，确认才落库；预览零业务写入。③**只新增不更新**：导入不覆盖既有商品/批次；重复 SKU/批号是错误行，改档案走手工编辑。④**身份不变**：商品 = 货主 + 品名 + 规格；批次 = 货主 + 商品 + 批号；不按 `external_code`/批号跨货主匹配。⑤**货主显式**：按货主名称解析，不存在/重名/停用都是错误行；不自动创建货主、不回退默认货主。⑥**自定义字段按现有定义校验**：必填/类型/小数位/日期/下拉/布尔/停用 key 沿用 P2-4 口径，写入与索引同事务，字段不参与库存。⑦**界面中文、零「供应商」**：模板/结果/错误不出现货主编码、UUID、内部字段键。⑧**确认原子**：预览通过行在同一事务提交，任一失败整笔回滚、不部分落库；错误行不阻塞其他正确行。 |
| 明确不做 | 不建单据、不写库存/流水、不做期初/库存导入、不做条码目录导入（P4-6）、不做货主/客户/仓库/车辆导入、不做商品/批次更新或合并、不做等级落库（P3-3 单据行承载）、不做打印/导出勾选、不做行级对象、不做多租户/RBAC/审批、不新增路由/侧栏/权限点、不写样本库 `maozhi_dev_sample`、不自动合并 master。 |
| 验证 | 本批（t1）：048 up/down/再 up 与 down 守卫、约束/级联、库存指纹不变（`master-import-migration.test.ts`）；L0 `check:preflight` 与 `npm run build` 由实现批统一跑。实现批：定向 API 单测（模板/预览/确认/幂等/错误行/权限/批次自动建商品）、受影响 E2E（商品+批次导入抽屉、错误行导出、1440/1280 截图存 `.local/evidence/`）、L2 build + 受影响 E2E；L3 由 t5 收口一次（完整 `npm run test` + 完整 `npm run test:e2e`，主/目录分别记录）。 |

## 2. 范围与边界

### 2.1 本批做

| # | 能力 | 说明 |
|---|---|---|
| 1 | 048 迁移 | `master_import_jobs` + `master_import_rows`（§3）；只建结构，不发数据。 |
| 2 | 模板下载 | `GET /master/import/:kind/template`：商品/批次 xlsx（核心列 + 启用自定义字段列 + 说明工作表）。 |
| 3 | 预览 | `POST /master/import/:kind/preview`：解析、表头/文件级校验、逐行校验、文件内重复判定，落 job/rows；返回逐行结论与统计；**零商品/批次写入**。 |
| 4 | 确认 | `POST /master/import/:kind/:jobId/confirm`：单事务重放预览通过行；重复确认幂等；过期/跨类型/冲突 fail closed。 |
| 5 | 错误行报告 | 预览/确认响应逐行中文原因（可选提示），Web 表格展示 + 导出错误行 CSV（前端生成，不新增 API）。 |
| 6 | 权限/审计 | 三个端点 admin-only；确认写 job 级 `master.import` 审计 + 逐行 `master.create`/`product-batch.create` 审计（复用现有服务）。 |
| 7 | Web | 商品页签与批次子视图各一个「导入」次级入口，复用/替换现有商品导入抽屉；不新增路由/侧栏。 |
| 8 | 文档与验收 | 本规格、`P2_SPEC` 验收补 P2-6 项、`MASTER_DATA_SPEC` §14.3 口径修订、台账、批次表；t5 出 P2-6 验收记录（P2 收尾验收）。 |

### 2.2 本批不做（含明确延期）

| 项 | 处理 | 去向 |
|---|---|---|
| 期初库存/单据导入 | 不做；导入只建商品/批次主数据 | `CUTOVER_PLAN`（另立批次） |
| 条码目录导入（含自动建商品/批次） | 不做；P4-6 按货主整版快照 | `MULTI_OWNER_SPEC` §7.3/§15.4 |
| 等级写入批次主数据 | **不做**：`product_batches` 无等级列，等级属单据行/桶层 | P3-3/P3-2 |
| 导入更新既有档案 | 不做；重复即错误行，改档案走手工编辑 | 本规格 §7 |
| 商品/批次合并、重复清单处理 | 不做；P2-1 存量重复清单已有结论流程 | `MULTI_OWNER_SPEC` Q16 |
| 打印/导出勾选、字段值导出 | 不做 | B9/P2-5 已完成部分 |
| 货主/客户/仓库/车辆/联系人导入 | 不做 | 后续按需立批 |
| 端侧（PDA/小程序） | 不做；导入只在 Web | `DEVICE_ENDPOINT_SPEC` |

## 3. 迁移 048：预览任务与逐行暂存

### 3.1 为什么必须有 048

预览与确认是两次独立请求，服务端必须记住「这次预览解析出了哪些行、哪些行可通过、归一化后的值是什么」，否则确认只能要求用户重复上传并重新解析：既无法保证「确认的就是预览过的内容」，也无法做重复确认幂等、过期控制与导入留证（文件名/哈希/行数/结论）。所需状态不属于商品/批次档案，也不属于单据/库存，因此单独建两张**导入元数据表**，不扩商品/批次结构、不改库存键。

### 3.2 `master_import_jobs`（一次预览一行）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | CHAR(36) PK | 预览任务 id（确认与幂等键） |
| `kind` | VARCHAR(16) | `products` / `batches`，CHECK；确认时必须与路由一致 |
| `file_name` | VARCHAR(255) | 用户上传文件名（不含路径） |
| `file_hash` | CHAR(64) | 上传字节 SHA-256（留证与排查，不存原始文件） |
| `status` | VARCHAR(16) | `previewed` / `confirmed`，CHECK；确认后不再回退 |
| `total_rows` / `valid_rows` / `error_rows` | INT UNSIGNED | 行数统计；CHECK `valid+error=total` |
| `actor` | VARCHAR(80) FK `owner(username)` | 预览/确认操作人（从会话取） |
| `created_at` / `expires_at` | DATETIME(3) | 预览时间与过期时间（常量 24 小时） |
| `confirmed_at` / `result_json` | DATETIME(3) / LONGTEXT | 确认时间与确认结果（JSON，重复确认原样返回）；CHECK：预览态两者为空、确认态两者非空 |

### 3.3 `master_import_rows`（逐行暂存）

| 列 | 类型 | 说明 |
|---|---|---|
| `job_id` / `row_no` | CHAR(36) / INT UNSIGNED，PK | 任务 + 源文件行号（表头第 1 行，数据从第 2 行） |
| `action` | VARCHAR(16) | 预览结论：`create`（可落库）/ `error`（错误行），CHECK |
| `product_action` | VARCHAR(16) NULL | 仅批次导入有效行：商品 `create`（将新建）/ `reuse`（复用），CHECK |
| `message` / `warning` | VARCHAR(500) NULL | 预览错误原因 / 非阻断提示（如生产日期晚于今天）；`action='error'` 必须有 `message` |
| `payload_json` | JSON | 归一化单元格 + 已解析的自定义字段值（按字段键），确认时据此重放，不信任前端 |
| `outcome` / `outcome_message` | VARCHAR(16) / VARCHAR(500) NULL | 确认结论：`created` / `error`（仅错误行），确认前为空；`outcome='error'` 必须有原因 |

约束与行为：行随任务 `ON DELETE CASCADE`；确认只更新本任务行与任务状态；**不建到商品/批次的外键**（预览时商品可能尚不存在，确认时按业务身份重新解析）。

### 3.4 回退与验收

- up：`SET SESSION lock_wait_timeout=5` 后建两表；不改任何既有表。
- down：**已确认导入存在时拒绝回退**（`guardMasterImportDown`，导入证据不得随迁移删除）；只有预览中/已过期的未确认任务可随 down 丢弃（暂存数据）。`guardedTables` 不登记两表，避免「仅预览也拒绝」。
- 验收 SQL：`scripts/sql/verify-master-import.sql`（任务/行计数一致、确认完整性、JSON 合法、错误行有原因、孤儿行、库存/单据指纹）；迁移单测 `apps/api/tests/master-import-migration.test.ts` 覆盖 up/down/再 up、约束、级联与守卫，并断言库存/流水指纹不变。
- 旧库（未应用 048）：导入三个端点返回 409 `MASTER_IMPORT_NOT_READY`（中文「导入功能尚未初始化」），不 500、不做隐式迁移。

## 4. 模板与列

### 4.1 商品导入模板（`kind=products`）

| 列（表头） | 必填 | 规则 |
|---|---|---|
| 货主 | 是 | 按名称匹配启用货主；空/不存在/重名/停用 → 错误行 |
| 品名 | 是 | ≤200 字符；空 → 错误行 |
| 规格 | 是 | ≤200 字符；空 → 错误行；兼容别名「型号」 |
| 外部编码 | 否 | ≤80；空串归一 NULL；同货主非空重复（库内或文件内先出现）→ 错误行并给出占用商品 |
| 商品分类 | 否 | 按名称匹配启用分类；不存在/停用 → 错误行；兼容旧别名「分类」 |
| 包装类型 / 包装颜色 / 扎带颜色 | 否 | ≤100；兼容旧别名「扣带颜色」 |
| 单位 | 否 | ≤16，只影响展示；空不填 |
| 备注 | 否 | ≤500 |
| `自定义字段：<标签>` | 按定义 | 仅列出 `active` 的商品自定义字段，按 `sort_order,label` 排序；必填字段空 → 错误行；类型/小数位/日期/下拉/布尔按 P2-4 定义校验 |

兼容别名沿用 P2-1：`货主名称→货主`、`型号→规格`、`名称/商品名称→品名`、`分类→商品分类`、`扣带颜色→扎带颜色`。

### 4.2 批次导入模板（`kind=batches`）

| 列（表头） | 必填 | 规则 |
|---|---|---|
| 货主 | 是 | 同商品模板 |
| 品名 | 是 | 用于按「货主 + 品名 + 规格」解析商品 |
| 规格 | 是 | 同上；兼容「型号」 |
| 批号 | 是 | ≤64；同货主同商品重复（库内或文件内）→ 错误行 |
| 生产日期 | 否 | `YYYY-MM-DD` 或 Excel 日期单元格；非法 → 错误行；**晚于今天只提示不阻断** |
| 产地 | 否 | ≤200 |
| 备注 | 否 | ≤500 |
| `自定义字段：<标签>` | 按定义 | 仅批次对象 `active` 字段，规则同商品 |

### 4.3 自定义字段列与冲突处理

- 表头固定为 `自定义字段：<中文标签>`（全角冒号），只出现 `active` 字段；不接受字段键。
- 同一对象存在重复标签时，模板生成与导入表头都 422 `MASTER_IMPORT_TEMPLATE_FIELDS_CONFLICT`（中文列出重复标签），要求先在「字段配置」改标签；**不静默合并、不按出现顺序猜**。
- 未知 `自定义字段：` 标签、重复列、空表头 → 422 `MASTER_IMPORT_HEADER`，消息列出可用列。
- 自定义字段值写入走现有 `resolveCustomFieldValues` + `syncCustomFieldIndex`（同事务）；停用字段不出现在模板，其历史值保持只读。

### 4.4 模板文件

- 格式 `.xlsx`，第一个工作表只有表头（空模板不产生数据行，避免误导入）；第二个工作表「填表说明」写必填列、格式、示例行、自定义字段说明与「导入只新增、不更新」规则（说明表不参与解析）。
- 模板与结果不出现 UUID、货主编码、内部字段键；文件名固定「商品导入模板.xlsx」「批次导入模板.xlsx」。

## 5. 文件级校验（整文件 422，不落 job）

| 场景 | 错误码（中文直出） |
|---|---|
| 扩展名不是 `.xlsx`/`.csv`、无法解析、空文件、超过 2 MB | `MASTER_IMPORT_FILE_INVALID` |
| 超过 2000 数据行 | `MASTER_IMPORT_TOO_MANY_ROWS` |
| 表头缺失、必需列（货主/品名/规格；批次另加批号）缺失、重复列、未知列 | `MASTER_IMPORT_HEADER`（列出可用列） |
| 自定义字段标签重复 | `MASTER_IMPORT_TEMPLATE_FIELDS_CONFLICT` |
| 没有非空数据行 | `MASTER_IMPORT_EMPTY` |
| 路由 `kind` 非法 | `MASTER_IMPORT_KIND_INVALID` |
| 048 未应用 | `MASTER_IMPORT_NOT_READY`（409） |

批次导入出现「等级」列按未知列 422，并单独说明：等级属单据行信息（P3-3 起录入），批次主数据不保存等级。

## 6. 逐行校验（预览结论）

### 6.1 商品行

1. 货主：空 / 超长（>200）/ 不存在 / 名称不唯一 / 已停用；
2. 品名、规格为空或超长；
3. 外部编码超长；同货主非空重复（库内已有、本文件前一行已占用，或**已软删/历史档案**已占用；提示更换编码或联系管理员）；
4. 同货主同品名同规格重复（库内已有、本文件前一行已占用，或**已软删/历史档案**已占用；提示调整品名/规格或联系管理员）；
5. 商品分类不存在/已停用、长度超限、单位/包装/备注超长；
6. 自定义字段：必填缺失、未知/停用键、类型/小数位/日期/下拉选项/布尔不合法、文本超 500。

### 6.2 批次行

1. 货主：同商品行；
2. 品名/规格为空或超长（用于识别商品）；
3. 商品存在但已停用 → 错误行「商品已停用，不能新建批次」；
4. 商品不存在：若该货主下已有同品名同规格的**已软删/历史档案**（034 唯一键口径含软删）→ 错误行「商品不存在，但该货主下有同品名同规格的历史档案（含已删除），请先在商品页签处理或调整品名/规格」；若商品对象存在**必填**自定义字段 → 错误行「商品不存在，请先在商品页签建档或导入商品」；否则标 `product_action=create`（确认时自动新建商品）；
5. 同货主同商品批号为空/超长/重复（库内、或本文件前一行已占用）；
6. 生产日期格式非法；产地/备注超长；
7. 批次自定义字段：规则同商品行。

### 6.3 文件内重复与顺序

预览按行号顺序模拟落库结果：同一文件内重复 SKU、重复批号、重复外部编码只允许第一条通过，后续行判错误并写明「与第 N 行重复」；批次导入中后出现的同一新商品行复用前面「将新建」的商品（`product_action=reuse`）。不因文件内重复而整文件失败。**行号 = 源文件物理行号**（xlsx 用工作表行号；csv 空行/多行单元格不使后续行号偏移）。

行级长度错误（货主/品名/规格 >200、批号 >64 等）只把该行判为错误行，响应中的展示值按契约上限截断；**不得因单行超长让整份文件预览/确认返回 422**。

## 7. 预览（不落业务数据）

- `POST /api/v1/master/import/:kind/preview?fileName=<文件名>`，`Content-Type: application/octet-stream`、`raw` 限制 2 MB，admin-only。
- 事务内：清理该操作人同 `kind` 的过期未确认任务（级联删行）→ 写 `master_import_jobs(status='previewed', expires_at=now+24h)` → 写全部行（含错误行）→ 返回预览结果。**不调用** `createMasterItem`/`createBatch`，不写商品/批次/审计。
- 响应（契约 `masterImportPreviewSchema`）：

```
{ jobId, kind, fileName, fileHash, expiresAt,
  total, valid, errors, productsToCreate, productsToReuse, batchesToCreate,
  rows: [{ row, status: 'ready'|'error', message?, warning?,
           owner, name, model, batchNo?, productAction?: 'create'|'reuse' }] }
```

- 预览结果必须与确认结果使用同一套行号与归一化值；刷新页面后未确认的预览不自动恢复（重新上传即可），过期 24 小时。

## 8. 确认落库

- `POST /api/v1/master/import/:kind/:jobId/confirm`，空 JSON 对象；admin-only；不需要 `Idempotency-Key`（幂等由任务状态保证）。
- 单事务步骤：
  1. `SELECT ... FOR UPDATE` 任务行：不存在 404 `MASTER_IMPORT_JOB_NOT_FOUND`；`kind` 与路由不一致 409 `MASTER_IMPORT_KIND_MISMATCH`；已 `confirmed` → **原样返回 `result_json`（200，不重复落库）**；已过期且未确认 409 `MASTER_IMPORT_PREVIEW_EXPIRED`。
  2. 按行号顺序重放 `action='create'` 的行：用 `payload_json` 重新解析货主/分类/商品/批号，不信任前端；创建走 `createMasterItem(db,'products',…)` 与 `createBatch(db,…)`（嵌套事务在现有 `Database.transaction` 下为直通，共用外层事务），自定义字段值与索引同事务。
  3. 任一预览通过行在确认时不再成立（他人已建同 SKU/批号、货主/商品被停用、分类被停用等）→ 抛 409 `MASTER_IMPORT_CONFLICT`，消息列出行号与原因，**整笔回滚**（任务仍 `previewed`、行 `outcome` 仍为空），用户重新预览。
  4. 更新行 `outcome`（`created` / `error`）、任务 `status='confirmed'`/`confirmed_at`/`result_json`，写 job 级审计 `master.import`。
- 确认响应（契约 `masterImportConfirmSchema`）：

```
{ jobId, kind, status: 'confirmed', fileName, fileHash, confirmedAt,
  total, created, reused, failed,
  productsCreated, productsReused, batchesCreated,
  rows: [{ row, status: 'created'|'error', message?, warning?,
           owner, name, model, batchNo?, productAction? }] }
```

  `created` = 本次落库行数；`reused` = 批次导入中复用既有商品的行数；`failed` = 预览错误行数（不落库）。商品导入 `reused=productsReused=batchesCreated=0`。
- 权限/并发：确认同一任务并发时后到者等待行锁，看到 `confirmed` 后返回同一结果；不同任务并发按各自事务与唯一约束处理，冲突走 §8.3。
- 审计：job 级 `master.import`（`targetId = products:<jobId>|batches:<jobId>`；after 含 `fileName/fileHash/total/created/reused/failed/productsCreated/batchesCreated`），逐行创建仍写 `master.create`/`product-batch.create`。预览不写审计。
- 失败边界：任何一步失败整笔回滚，不留半批商品/批次、不留部分审计；不吞掉数据库唯一键错误，统一转 `MASTER_IMPORT_CONFLICT` 中文原因。

## 9. 错误行报告与 Web（不新增路由/侧栏）

- **入口**：商品页签工具栏「导入商品」（替换现有一次性导入抽屉）；批次子视图工具栏「导入批次」。均复用现有 ProTable 工具条与抽屉，不新增页面、路由、侧栏项。
- **抽屉三步**：①选择文件（含「下载模板」链接，直连模板接口并下载）；②预览：统计（总行数/可导入/错误）+ 结果表（行号、结论、货主、品名、规格、批号、原因/提示）+「导出错误行 CSV」；③确认：二次确认「将新建 N 个商品/M 个批次，是否继续？」，确认后显示落库结果与错误行，可关闭并刷新列表（商品/批次列表失效重取）。
- **错误行 CSV**：前端按预览/确认响应生成（UTF-8 BOM），列「行号/货主/品名/规格/批号/原因」；不新增导出 API、不含 UUID/内部键。
- **状态与失败**：上传中、预览中、确认中禁用重复提交；预览/确认失败在**抽屉内 Alert** 中直出服务端中文原文（含文件级可用列/行号/冲突行号）并提供「重新预览」入口——统一错误映射会把这类具体原因降级成通用提示，故本页不用 `RequestError` 文案；请求失败仍照常上报全局错误通知。过期/冲突提示「请重新上传并预览」；空结果与无错误行分别给明确文案；1440/1280 抽屉无整页横向滚动（版本批出截图存 `.local/evidence/`）。

## 10. 权限、审计与不变量核对

| 项 | 口径 |
|---|---|
| 权限 | 模板/预览/确认 **admin-only**（`requireRole('admin')`，沿用 MU-12「主数据写与商品导入」矩阵）；operator 403 `ROLE_NOT_ALLOWED`，Web 用 `AdminOnly` 隐藏入口；不新增权限点 |
| 渠道 | 沿用主数据路由的 Web 同源 `requireChannel('web', origins)` |
| 审计 | 确认写 1 条 job 级 `master.import` + 每行 1 条 `master.create`/`product-batch.create`；`audit-registry` 增 `master.import` 中文标签，旧动作不改 |
| 幂等 | 任务状态幂等；确认无 `Idempotency-Key`；同一任务重复确认返回首次结果；失败可原任务重试（仍是 `previewed`） |
| 库存 | 导入链路不 import 任何库存/单据写入模块；验收用库存/流水/单据指纹前后相等证明 |
| 界面 | 零「供应商」、不展示货主编码/UUID/字段键；状态/结论中文映射；不硬编码阈值（2 MB/2000 行/24 小时集中常量） |

## 11. 契约与错误码

- 新增 `packages/contracts/src/master-import.ts`：`masterImportKindSchema`（`products|batches`）、`masterImportPreviewSchema`、`masterImportConfirmSchema`、行子 schema；由 `packages/contracts/src/index.ts` 导出。
- `ProductImportResult`/`productImportRowSchema` 等 P2-1 一次性导入契约随端点删除；引用方（Web 抽屉、单测、角色矩阵测试）同步改用新契约。
- 错误码：`MASTER_IMPORT_FILE_INVALID`、`MASTER_IMPORT_TOO_MANY_ROWS`、`MASTER_IMPORT_HEADER`、`MASTER_IMPORT_TEMPLATE_FIELDS_CONFLICT`、`MASTER_IMPORT_EMPTY`、`MASTER_IMPORT_KIND_INVALID`、`MASTER_IMPORT_NOT_READY`、`MASTER_IMPORT_JOB_NOT_FOUND`、`MASTER_IMPORT_KIND_MISMATCH`、`MASTER_IMPORT_PREVIEW_EXPIRED`、`MASTER_IMPORT_CONFLICT`；消息一律中文直出。另有两个**防御性内部码**：`MASTER_IMPORT_JOB_INVALID`（任务/结果 JSON 不完整，409，提示重新预览）与 `MASTER_IMPORT_ROW_INVALID`（确认时行数据自检失败，内部转为 `MASTER_IMPORT_CONFLICT` 并带行号）；二者不用于常规行校验。
- 端点（均挂 `/api/v1/master/import`，注册在 `/:catalog` 之前）：
  - `GET /:kind/template`（xlsx 附件）
  - `POST /:kind/preview?fileName=…`（raw 上传）
  - `POST /:kind/:jobId/confirm`（空 JSON）

## 12. 口径变更（与旧表述冲突处，按本条执行）

| # | 旧表述 | 新口径 | 理由/落点 |
|---|---|---|---|
| P2-6-D1 | P2-1 `POST /master/products/import` 一次性逐行提交（无预览） | **同批删除**，由「模板 → 预览 → 确认」取代；Web 与测试同步 | Q11「必须先预览确认」；保留一次性端点会形成绕过预览的旁路 |
| P2-6-D2 | `MASTER_DATA_SPEC` §14.3 ④ 批次导入报「商品不存在」「等级超长」 | 批次导入按「货主+品名+规格」解析商品：不存在则**预览后自动新建商品**（Q11，预览确认）；商品停用或存在必填商品自定义字段时才是错误行。**批次模板不含等级列**（P2 无等级存储），出现等级列按未知列 422 并说明 | 与 `MULTI_OWNER_SPEC` §4.4/Q11 对齐；避免「接受等级但不落库」的静默丢值 |
| P2-6-D3 | `P2_SPEC` §3.2「导入沿用逐行报错…正确行可提交」 | 保留「错误行不阻塞正确行」，但改为**先预览再确认**、确认原子落库；错误行不落库 | 可预览+可重复确认的一致性 |
| P2-6-D4 | P2-5 验收「不做（含自定义字段列的导入模板/提示）」 | 本批补齐：模板含 `active` 自定义字段列、必填校验与提示；`AF-P2-4-2` 随之关闭（导入不再因无字段列整批 422） | 用户已确认 P2-6 范围 |
| P2-6-D5 | 无 | 导入**只新增不更新**；同 SKU/批号重复是错误行 | 避免 Excel 覆盖既有档案与历史快照 |
| P2-6-D6 | 无 | 预览 24 小时过期、任务级幂等、确认原子；旧库 048 未应用 fail closed | 导入一致性与可留证 |

## 13. 测试与验收

### 13.1 t1（本任务）

- 048 up/down/再 up：两表列/主键/外键/CHECK；确认态完整性；行级错误约束；级联删除；未知 actor 拒绝；仅预览/过期预览可回退、已确认拒绝；库存/流水指纹不变。
- `check:preflight` 与 `npm run build`（若本任务只改文档 + 迁移 + 迁移测试，至少跑迁移测试与 typecheck；build 由实现批统一执行）。

### 13.2 实现批（t2/t3/t4）

1. **模板**：商品/批次模板可下载、表头稳定、含启用自定义字段列与说明表；标签重复 422；不含 UUID/货主编码。
2. **预览**：文件级 422（表头/未知列/重复列/超限/空文件）；逐行规则全覆盖（§6），含超长品名/规格/货主只判本行错误（不整文件 422）、软删/历史档案重复可操作提示、CSV 空行物理行号；文件内重复判定；预览后商品/批次数与库存指纹不变；响应统计与行结论正确。
3. **确认**：只落预览通过行；错误行不落库；自动新建商品（批次导入）与复用；必填商品自定义字段阻止自动建商品；重复批号/SKU 库内冲突判错误行；确认后商品/批次、自定义字段值、索引、审计正确。
4. **幂等/冲突**：重复确认原样返回、不重复落库；**并发两次确认同一任务自动化用例断言不双写**（两次 200、同一 `created`、商品/批次只落一次、`master.import` 审计 1 条）；预览后数据被他人改变 → 409 整笔回滚、任务仍可重新预览；过期/跨 kind/404。
5. **权限**：operator 三个端点 403；Web 不渲染入口。
6. **库存零变化**：成功/失败/重放三种路径前后 `stock`/`stock_journal`/单据计数与包吨指纹相等。
7. **Web**：商品/批次两个入口、模板下载、预览表、错误行 CSV、确认二次确认与结果、刷新列表、失败/空态；1440/1280 截图（`.local/evidence/`）。
8. **回归**：P2-1 商品导入旧用例改写后仍覆盖 SKU/外部编码/分类/别名/未识别列；既有商品/批次 CRUD、自定义字段、字段索引回归不降覆盖。

### 13.3 L0/L2/L3

- L0：`npm run check:preflight`（typecheck + 文案 + token + hover tooltip）。
- L2：`npm run build` + 定向 API 单测 + `npm run test:e2e:impact -- --base=origin/master`；`impact-map.json` 补新 spec/新目录映射（`apps/api/src/features/master-data/import/`、`apps/web/src/features/master-data/`、`packages/contracts/`）。
- L3：t5 收口按 `AGENTS.md`「测试预检 L0/L1/L2/L3」与「L3 失败诊断与重跑纪律」各一次，主/目录分别记录、分别判定；失败冻结证据并登记 `E2E_FLAKE_LEDGER`，不得重跑刷绿。
- 证据边界：代码完成 ≠ 构建通过 ≠ 浏览器验证 ≠ 迁移演练 ≠ 生产验收；不得把本批写成「库存/期初导入可用」。

## 14. 风险与取舍

1. **为什么不用「确认时重新上传文件」省掉 048**：无法保证「确认的就是预览过的内容」，文件可在两次请求间被替换；且重复确认、过期、留证都要额外状态。048 只增两张元数据表，风险低于把一致性压到客户端。
2. **为什么预览存归一化行而不存原始文件**：减少敏感数据与体积；`file_hash` 足以证明来源；确认只依赖服务端暂存值。
3. **为什么确认原子**：避免「半批落库」导致用户无法判断哪些已建；错误行在预览阶段已确定并明确回报，符合「错误行不阻塞正确行」的既有语义。
4. **为什么批次导入允许自动建商品**：Q11 已确认；限制在「预览确认 + 商品无必填自定义字段 + 只建货主/品名/规格」最小字段，其余字段仍需商品页签维护，避免用批次行偷偷造不完整商品。
5. **为什么等级不进模板**：`product_batches` 无等级列，等级属单据行/桶层（P3-3/P3-2）；接受但不落库等于静默丢数据，故 fail closed 并说明。
6. **旧端点删除的影响**：仅本仓库 Web/测试使用，无外部消费者；同批改写测试与角色矩阵，保留旧实现反而留下绕过预览的入口。

## 15. 涉及文件（实现清单）

| 层 | 文件 |
|---|---|
| 迁移/守卫 | `apps/api/migrations/048_master_import_jobs.{up,down}.sql`、`apps/api/src/db/migrate.ts`、`apps/api/src/db/master-import-migration.ts`、`scripts/sql/verify-master-import.sql` |
| 契约 | `packages/contracts/src/master-import.ts`、`packages/contracts/src/index.ts`（删除 `master-data.ts` 中的一次性导入契约） |
| API | `apps/api/src/features/master-data/import/{parse,template,preview,confirm,readiness,router}.ts`（或等价拆分）、`features/master-data/router.ts`；复用 `service.ts#createMasterItem`、`features/batches/service.ts#createBatch`、`features/custom-fields/{values,index-store}.ts` |
| 审计 | `packages/contracts/src/audit-registry.ts`（`master.import`）、`apps/api/src/features/audit/*`（如投影需补） |
| Web | `apps/web/src/features/master-data/{product-table.tsx,batches/batch-table.tsx}`、`features/master-data/import/*`（抽屉/预览表/错误行 CSV/hook/copy）、删除或替换 `product-import-drawer.tsx`/`use-import-products.ts` |
| 测试 | `apps/api/tests/master-import-migration.test.ts`（t1）、新增 `master-import.test.ts`、改写 `product-sku-identity.test.ts` 导入用例与 `account-role-matrix.test.ts` 路由矩阵；`tests/e2e/master-import*.spec.ts` + `tests/e2e/impact-map.json` |
| 生成物/文档 | 本规格、`P2_SPEC`、`MASTER_DATA_SPEC`、`IMPLEMENTATION_PLAN`、`DECISION_LOG`、`docs/README.md`、`docs/api/openapi.json`（`npm run openapi`） |

## 16. 交接

- **t1（本任务）**：只交付本规格 + `P2_SPEC`/`MASTER_DATA_SPEC` 口径与验收补充 + `IMPLEMENTATION_PLAN`/`DECISION_LOG`/`README` + **048 迁移/守卫/验收 SQL/迁移单测**；不写 API/Web 业务代码，不改商品/批次既有结构。
- **t2**：按 §4–§8、§11、§15 实现模板/预览/确认 API、契约、审计与单测；删除旧一次性端点并改写受影响测试；跑定向 `npm run test`、`check:preflight`、`npm run build`、`npm run openapi`。
- **t3**：按 §9 落地 Web 两处导入入口与错误行 CSV；E2E + `impact-map.json` + 1440/1280 截图（`.local/evidence/`）。
- **t4**：独立验证/评审，必须覆盖文件级/行级错误、文件内重复、自动建商品与必填字段阻断、确认原子与重复确认、并发冲突、operator 403、库存指纹零变化；评审 `verdict=pass` 才可收口。
- **t5**：收口 L3（完整 test + 完整 E2E 各一次，主/目录分别记录）、写 `archive/acceptance/P2_6_ACCEPTANCE.md`（含 P2 收尾验收）、台账/`.dsh` 更新；合并/推送需用户明确批准，未合并不写「已合并」。

修订记录：2026-12-04 首版（P2-6 开工，048 迁移判断=有迁移；两步式预览/确认、模板列、逐行校验、错误行报告、幂等/权限/审计、Web 不新增路由；记录 D1–D6 口径变更）。

修订记录：2026-12-04 t6 修复 t4 F1–F5：超长品名/规格/货主只判本行错误（展示值截断，不整文件 422）；软删/历史档案重复与 034 唯一键口径统一并在预览阶段给可操作原因（消除 ready→409 循环）；CSV 行号改源文件物理行号；§9 失败提示改抽屉内 Alert；§11 补登 `MASTER_IMPORT_JOB_INVALID`/`MASTER_IMPORT_ROW_INVALID`；§13.2 补超长/软删/并发确认验收。

修订记录：2026-12-04 t5 收口：L3 代码 `da0d3c77`/运行 HEAD `e39b553a`——完整单测 912/912、E2E 主 430/431（既有 FL-13 OPEN，隔离 5/5 未复现）+ 目录 20/20；L3 主套件非全绿、不宣称通过；048 已应用预览、库存指纹 127/4637/1393.1562 不变；AF-P2-4-2 随导入模板含自定义字段列关闭；未合并 master。

修订记录：2026-12-04 t8 合并后收尾：P2-6 已按用户批准的 FL-13 例外以 `--no-ff` 合并 master `c905df6e`（parents `1345725d` + `24e72236`，origin/master 同步）；代码/L3 `da0d3c77`、单测 912/912、E2E 主 430/431（FL-13）+ 目录 20/20 与预览 048/指纹不变；FL-11/13/14 保持 OPEN；下一批 P3-0e/P3-1/P3-2；本修订只改 docs/.dsh。

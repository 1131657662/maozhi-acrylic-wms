# 功能：主数据、条码目录与 PDA 交接

> 代码事实摘要。最后核对：2026-12-04，P2-6 商品/批次导入 048 **已按用户批准的 FL-13 例外合并 master**（merge `c905df6e`，origin 同步；代码/L3 `da0d3c77`；L3 单测 912/912、E2E 主 430/431（FL-13 OPEN）+ 目录 20/20；048 已应用预览）。历史：P2-5 自定义字段索引/回填/筛选/导出列**已合并**（merge `d9a031f`，代码 HEAD `6e2d679`、收尾 `7add1f0`）；P2-4 自定义字段值**已合并**（merge `891cf36`，代码 HEAD `76ea66a`、收尾 `793e936`）；P2-3 036 自定义字段定义已合并（merge `e9b1152`，代码 HEAD `d651b5f`、收尾 `1df00e2`）；P2-1 034 商品/SKU 身份已合并（代码 HEAD `e0f6a5a`、收口 `71fe969`）；P2-2 批次主数据（035）已合并（merge `ed698d5`，代码 HEAD `917271e`、收口 `bd5d4c3`）。
> 权威规格：`docs/MASTER_DATA_SPEC.md`、`docs/P2_SPEC.md`、`docs/CATALOG_PAGE_SPEC.md`、`docs/NUMBERING_SPEC.md`、`docs/PDA_SCAN_SPEC.md`。

## 1. 职责

维护仓储业务依赖的基础资料（商品、分类、仓库、客户、货主、车辆、往来联系人），提供系统编码、停用守卫和单据快照；同时维护**条码目录**（PDA 扫码实重来源，整版快照、版本化）与 PDA 离线队列交接。条码目录只服务扫码，不参与库存、单据或报表。货主自 032 起由原「供应商」档案原位改名而来（`master_owners`），是单用户内的货物/货权维度，不是登录或数据隔离主体。

## 2. 入口

### 2.1 基础资料

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `GET /api/v1/master/:catalog`（别名 `/master-data`） | 分页搜索；`q` 优先、`keyword` 兼容；`scope=inventory` 仅库存资格商品 |
| HTTP | `GET /api/v1/master/:catalog/:code` | 按编码读取（含停用）；商品同时接受内部 UUID（`id`） |
| HTTP | `POST /api/v1/master/:catalog` | 新建；客户/货主/仓库禁止传编码，由系统生成；**商品按「货主 + 品名 + 规格」建 SKU，`code` 是内部别名可省略**（034）；分类手工编码 |
| HTTP | `GET/POST /api/v1/master/import/*` | 商品/批次导入（048，P2-6）：`GET /:kind/template`（xlsx 模板）、`POST /:kind/preview?fileName=`（整表上传 `application/octet-stream`，只写导入任务）、`POST /:kind/:jobId/confirm`（单事务落预览通过行）；P2-1 一次性 `POST /master/products/import` 已删除 |
| HTTP | `GET/POST /api/v1/master/batches`、`GET/PATCH /api/v1/master/batches/:id` | 批次主数据（035，P2-2）：列表筛选（owner/商品品名或规格/批号/生产日期区间/status）、建档、编辑、启停；无物理删除；货主与商品不可改；不写单据行 |
| HTTP | `GET/POST /api/v1/master/custom-fields`、`GET/PATCH /api/v1/master/custom-fields/:id`、`GET /api/v1/master/custom-fields/export` | 自定义字段定义（036，P2-3）：7 类对象、字段键同对象唯一、数字单位/小数位、下拉选项、必填/可搜索/可导出/排序/启停；无 DELETE；字段键/类型/对象创建后不可改；导出 CSV 与列表筛选一致、中文表头/标签、不含 UUID/字段键、文本列公式注入加 `'` |
| HTTP | `GET /api/v1/master/custom-fields/index-status`、`POST /api/v1/master/custom-fields/{id}/backfill` | 可搜索字段与索引回填状态（038，P2-5）：`indexState`+`total/processed/error`；手动重试（正在回填 409、不可搜索 422） |
| HTTP | `PATCH /api/v1/master/:catalog/:code` | 更新/启停；停用检查四类进行中引用 |
| HTTP | `/api/v1/master/contacts`（GET/POST/PATCH/DELETE、`PUT /:id/default`） | 收送货联系人档案与默认 |
| HTTP | `/api/v1/master/vehicles`（GET/POST/PATCH、`GET /:id`） | 车辆档案（归一化车牌唯一） |
| Web 页面 | `apps/web/src/pages/master-data/index.tsx` | 七页签共用一路由（第 7 为「字段配置」，`?tab=` 记状态） |
| Web 交互 | `apps/web/src/features/master-data/*` | 表格、表单、搜索、快照提示；`import/*` 为商品/批次导入抽屉（模板 → 预览 → 确认） |

`catalog` 取值：`products`、`categories`、`warehouses`、`customers`、`owners`；`suppliers` 仅作一个兼容阶段的已废弃别名，写入与 `owners` 同表（`contracts/master-data.ts`）。

### 2.2 条码目录

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `GET /api/v1/catalog` | 目录概览（发布开关状态） |
| HTTP | `GET /api/v1/catalog/versions`、`/versions/:id`、`/versions/:id/diff` | 版本历史、单版、差异 |
| HTTP | `POST /api/v1/catalog/uploads` | 上传 txt 全量快照（`application/octet-stream`，≤5 MiB，`gb18030`/`utf-8`） |
| HTTP | `GET /api/v1/catalog/uploads/:id` | 上传结果与差异统计 |
| HTTP | `POST /api/v1/catalog/versions/:id/publish` | 发布候选版本 |
| HTTP | `POST /api/v1/catalog/versions/:id/abandon`、`/rebuild` | 放弃候选 / 同内容重建 |
| HTTP | `GET /api/v1/catalog/search`、`lookup`、`barcode-trace`、`spec-summary`、`export` | 查询、反查、轨迹、规格汇总、导出 |
| HTTP | `GET /api/v1/scan/catalog/manifest`、`/scan/catalog/versions/:id/entries` | PDA 清单与分页条目（小程序拒绝） |
| HTTP | `GET /api/v1/scan/plans/:id/fact-contexts` | 事实上下文增量 |
| Web 页面 | `apps/web/src/pages/catalog/index.tsx` | 目录管理；经 `AuthGate` 登录门禁，匿名直达带目的地址跳转登录 |
| Web 交互 | `apps/web/src/features/catalog/*` | 上传、差异、版本、查询 |

### 2.3 PDA 交接

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP（PDA） | `POST /api/v1/scan/handoffs`、`.../:id/records`、`GET .../:id` | 发起交接、登记记录、读详情 |
| HTTP（Web） | `GET /api/v1/catalog/handoffs`、`.../:id`、`POST .../:id/bind`、`clients`、`confirm` | 查看、绑定原单行、关联客户端、确认收妥 |
| PDA 代码 | `apps/pda/.../sync/HandoffRepository.kt` | 设备侧交接 |

## 3. 执行流程

### 3.1 主数据新建与编码

- 生成类（客户/货主/仓库）：事务内 `INSERT IGNORE master_code_counters(prefix,0)` → `SELECT ... FOR UPDATE` → 自增 → 按规则拼码 → 尝试插入，遇到已存在则继续下一个序号；用尽抛 `MASTER_CODE_EXHAUSTED`（`code-allocation.ts:11-31`）。
- 规则（`contracts/numbering-policy.ts`）：客户 `C` + 5 位（容量 99,999）；货主 `S` + 4 位（9,999）；仓库 `W` + 2 位（99）。
- 分类：编码必填，正则 `^[a-zA-Z0-9_-]+$`，≤64 字符。
- 商品（034 起）：**不再手工编码**——内部身份是 UUID，`code` 只是内部兼容别名（新商品 `code = id`）；新建要求 `ownerCode` + `name` + `model`（规格），`externalCode` 可空可改。
- 幂等：可选 `Idempotency-Key`，同键同内容返回首次结果。

### 3.1b 商品/SKU 身份（迁移 034）

- **身份**：`master_products.id CHAR(36)`（`DEFAULT (UUID())`，存量 `UUID()` 回填）为内部 UUID 身份；`code` 保留为内部兼容别名，历史外键/URL/报表继续可用。**界面、导出、打印与移动端不展示内部 UUID 编码**（`@wms/contracts/product-code` 的 `isInternalProductCode`/`productLabel`/`displayProductCode`；列表与导出经 `listCellText` 掩码，历史人工编码照旧显示）。
- **唯一键**：`UNIQUE(owner_code,name,model)`（SKU 身份，空规格不参与比较）、`UNIQUE(owner_code,external_code)`（外部编码非空时货主内唯一，空串归一 NULL）、`UNIQUE(id)`；`product_owner_fk → master_owners(code)`；列表索引 `(owner_code,active,source_del_flag,name)`。
- **不可改**：货主与 UUID 身份不可改（422 `PRODUCT_OWNER_IMMUTABLE`/`PRODUCT_ID_IMMUTABLE`）；同货主同名同规格 422 `PRODUCT_SKU_EXISTS`，外部编码被占 422 `PRODUCT_EXTERNAL_CODE_EXISTS`（`data` 带占用商品），显式清空规格 422 `PRODUCT_MODEL_REQUIRED`。
- **存量与回退**：存量商品全部归默认货主并回填 UUID；「同货主同名同规格」不自动合并——preflight 先把分组写入 `product_sku_duplicate_report`（带主键）再拒绝迁移，用户处理后重跑；down 在已有外部编码或挂非默认货主时拒绝（`unit` 仅展示，回退丢弃）。守卫在 `db/product-identity-migration.ts`。
- **查询/排序**：列表支持 owner（默认只看启用货主，显式可含停用）/UUID/外部编码/分类/包装/单位/状态筛选，排序 `created_at DESC,code`（UUID 不参与主序，新建商品在第一页，同毫秒用 code 兜底保证分页稳定）；详情接口同时接受 code 别名与 UUID。检索文本纳入 `external_code`。

### 3.1c 批次主数据（迁移 035，P2-2）

- **表**：`product_batches(id CHAR(36) PK DEFAULT (UUID()), owner_code, product_id, batch_no, production_date, origin_place, active, memo, created_at, updated_at)`；身份 `UNIQUE(owner_code,product_id,batch_no)`，索引 `(product_id,active,batch_no)`、`(owner_code,active,batch_no)`、`production_date`。**没有 `grade` 列**（等级落单据行/桶层，属 P3-3/P3-2）。
- **货主=商品货主**：035 给 `master_products` 增 `UNIQUE(owner_code,id)`，`product_batches` 用复合外键 `(owner_code,product_id) → master_products(owner_code,id)`，另有 `batch_owner_fk → master_owners(code)`，均 `ON DELETE RESTRICT`。服务端先校验并返回中文 422 `BATCH_OWNER_MISMATCH`；商品停用 422 `BATCH_PRODUCT_INACTIVE`，不存在 404 `BATCH_PRODUCT_NOT_FOUND`。
- **服务**（`features/batches/{read,service,router}.ts`）：建档校验货主启用、商品存在且启用、批号同货主同商品唯一（422 `BATCH_EXISTS`，唯一键兜底并发）；编辑只改批号/生产日期/产地/备注/启停，货主与商品不可改（422 `BATCH_OWNER_IMMUTABLE`/`BATCH_PRODUCT_IMMUTABLE`）；支持可选 `Idempotency-Key`（重放返回原批次）；`active=false` 只停用，列表 `status=active` 不再返回，历史仍可读；没有 DELETE 路由。
- **不写单据行**：入库行/出库行没有 `batch_id`（P3-3 才落库），批次接口不触碰 `inbound_lines`/`outbound_lines`/`stock`/`stock_journal`。
- **Web**：`/master-data` 商品页签内 `Segmented`（`商品`/`批次`）子视图（`features/master-data/products-view.tsx`），query 记 `view=batches&productId=…`；商品行「批次」入口带该商品过滤。批次列表/筛选/抽屉/停用在 `features/master-data/batches/*`。**等级列只作建议占位「—」**（tooltip 说明随单据行维护；抽屉底部仅列建议值常量 `batchGradeSuggestions`），不新增路由与侧栏，也不预选默认货主。
- **迁移回退**：`migrate.ts` 把 `product_batches` 列入 `guardedTables`——有批次数据时 `down` 拒绝；空表 `down` 先删子表再删 `master_products.product_owner_identity_uq`。验收 SQL `scripts/sql/verify-product-batches.sql`。

### 3.1d 自定义字段定义（迁移 036，P2-3）

- **表**：`custom_field_defs(id CHAR(36) PK DEFAULT (UUID()), object_type, field_key, label, data_type, unit, decimal_places, required, searchable, exportable, options_json, sort_order, active, description, created_at, updated_at)`；身份 `UNIQUE(object_type,field_key)`，列表索引 `(object_type,active,sort_order)`。7 类固定对象：`inbound_header`/`inbound_line`/`outbound_header`/`outbound_line`/`product`/`batch`/`owner`；5 类数据类型：`text`/`number`/`date`/`select`/`boolean`。
- **CHECK**（7 项）：对象枚举、字段键正则 `^[a-z][a-z0-9_]{1,39}$`、数据类型枚举、数字 `decimal_places` 必须非空且 0–6、非数字单位/小数位为空、下拉 `options_json` 为非空数组且非下拉为空、四个布尔 0/1。字段定义是全局一套，不按货主拆分。
- **服务**（`features/custom-fields/{read,service,router,export}.ts`）：列表筛选 `objectType`/`dataType`/`status`/`keyword`（标签或字段键），默认按对象类型固定序 + `sort_order` + `label` + `id`；建档校验同对象字段键唯一（422 `CUSTOM_FIELD_EXISTS`），数字默认小数位 0，下拉至少 1 项且拒绝空项/重复项；编辑只改标签/单位/小数位/必填/可搜索/可导出/选项/排序/启停，对象类型/字段键/数据类型创建后不可改（422 `CUSTOM_FIELD_OBJECT_IMMUTABLE`/`CUSTOM_FIELD_KEY_IMMUTABLE`/`CUSTOM_FIELD_TYPE_IMMUTABLE`）；非数字带单位/小数位 422 `CUSTOM_FIELD_NUMBER_META_ONLY`；无 DELETE，`active=false` 只停用，历史定义仍可读。审计动作 `custom-field.create`/`custom-field.update`，`target_kind='custom-field'`，投影含对象类型/字段键/数据类型/下拉/说明。`/export` 返回 UTF-8 BOM CSV（12 列中文表头，不含 UUID/字段键，空值「—」，文本列 `= + - @` 前缀加 `'` 防公式注入，数字列不处理）。
- **契约**：`packages/contracts/src/custom-fields.ts` 回 `options: string[]`（内部 `options_json` 不出接口），非下拉为 `[]`；对象/类型中文标签常量 `customFieldObjectTypeLabels`/`customFieldDataTypeLabels`。
- **不写字段值/索引**：036 本批不建 `custom_field_index`、不给对象表加 `custom_fields`、不做动态表单与可搜索回填；`searchable` 只保存标记（该批只登记标记，P2-5/038 已实现索引/回填/筛选，见 §3.1f）；`exportable` 是字段值导出勾选标记（P2-5 已实现导出列）；定义的**字段清单**导出已在本批实现（CSV）。
- **Web**：基础资料第 7 页签 `/master-data?tab=custom-fields`（`features/master-data/custom-fields/*`），列表 13 列、筛选 4 项、唯一主操作「新增字段」、工具栏「导出字段清单」（按当前筛选下载 CSV）、抽屉（身份只读、数字才显示单位/小数位、下拉才有选项）、行内启停与二次确认、空态；不新增侧栏/路由。页签 query：非默认页签写 `?tab=`，默认商品不写；离开商品页签清 `view/productId`。
- **迁移回退**：`migrate.ts` 把 `custom_field_defs` 列入 `guardedTables`——有定义时 `down` 拒绝；空表只删本表。验收 SQL `scripts/sql/verify-custom-field-defs.sql`。

### 3.1e 自定义字段值（迁移 037，P2-4；已合并 master：merge `891cf36`，代码 HEAD `76ea66a`、收尾 `793e936`）

- **表**：7 类对象表加 `custom_fields JSON NULL`（`inbound_receipts`/`inbound_lines`/`outbound_orders`/`outbound_lines`/`master_products`/`product_batches`/`master_owners`），无值存 NULL、读取回 `{}`；不建索引表、不回填、不改库存/流水/单据状态。
- **契约**（`packages/contracts/src/custom-fields.ts`）：`CustomFieldsValue` = `{fieldKey: 文本|数字|日期|下拉|布尔值}`；`validateCustomFieldValues(definitions, input, previous)` 是前后端共用的按定义校验（必填、数字小数位、下拉选项、日期合法性、布尔、未知 key/停用 key 拒绝），并保留 `previous` 中停用字段的历史值。
- **服务**（`features/custom-fields/values.ts`）：`readCustomFieldValueDefinitions` 读全部定义（含停用）；`resolveCustomFieldValues` 非法时抛 422 `CUSTOM_FIELD_VALUE_INVALID`（中文原因，`data.issues` 带字段键）；`storedCustomFields`/`customFieldsJson` 负责 JSON 列读写。
- **写入入口**：入库建单（主表+明细行）、出库建计划/编辑（主表+明细行）、商品建/改、批次建/改、货主建/改都先按定义校验再落库；更新时未提交 `customFields` 不改列，提交时启用字段整体替换、停用字段历史值保留。入库没有编辑接口，确认流程不碰字段值。
- **读取**：`inboundReceiptSchema`、`detailSchema`/`lineSchema`、`masterItemSchema`（商品/货主）、`batchItemSchema` 均返回 `customFields`（空为 `{}`）；`GET /api/v1/inbound` 列表也返回。**Web 入库列表行刻意不返回**（`webInboundRowSchema` `.omit({lines,corrections,customFields})`，保证列表 `rowTokens` 与选中导出重算同形；列表不展示字段值，P2-5 才做导出列）；详情/API 列表仍返回值，不视为丢值。
- **Web**（`apps/web/src/features/custom-fields/*`）：`CustomFieldFormSection`（单据表单主表区，基本信息后、明细前）、`CustomFieldLineFields`（明细行内字段区，只有启用定义时才渲染整行单元格）、`CustomFieldForm`（抽屉与行内共用：文本/数字带单位与小数位/日期/下拉/布尔，必填带星号与中文错误）、`CustomFieldReadonlySection`/`CustomFieldLineValues`（详情按 `sort_order`，空值「—」，停用字段有历史值时标注「已停用」只读）、`CustomFieldHistory`（商品/批次/货主抽屉编辑态的停用历史值）。定义查询按对象类型 + 启停状态分键；新表单只取启用定义，停用定义不进表单。
- **不做（仅限本批 037）**：037 本身不建索引、不做可搜索筛选/回填/字段值导出；这些在 P2-5（038，见 §3.1f）。

### 3.1f 自定义字段索引、回填与按值筛选（迁移 038，P2-5；已合并 master：merge `d9a031f`，代码 HEAD `6e2d679`、收尾 `7add1f0`）

- **表**：`custom_field_index(object_type,object_id,field_key,value_text,value_number,value_date,value_bool,updated_at)`，主键 `(object_type,object_id,field_key)`，四类 `(object_type,field_key,value_*)` 查询索引，CHECK 保证一行只有一个值列；`object_id` = 对象表身份列（商品/批次/入出库行用 `id`，货主用 `code`）。`custom_field_index_jobs(id,object_type,field_key,status,total,processed,attempts,error,requested_by,created_at,started_at,finished_at,updated_at)`，`UNIQUE(object_type,field_key)` 一字段一行。两表都是派生数据，不参与库存/流水/单据状态；`migrate.ts` 的 `guardedTables` 守卫 down，空表可回退并再迁移。验收 SQL `scripts/sql/verify-custom-field-index.sql`。
- **只索引 searchable**：索引写入只来自 `features/custom-fields/index-store.ts` 的 `searchableDefinitions`（`WHERE active=1 AND searchable=1`）与 `backfill.ts` worker，没有其它 `custom_field_index` 写路径；入库主表/明细、出库主表/明细、商品/货主（`master-data/service.ts` 的 `saveCustomFields`）、批次建改都在业务事务内 `syncCustomFieldIndex`（先删该对象旧行再按当前可搜索字段写）。
- **回填**：创建/编辑把可搜索状态从无变有（含停用后重新启用）时 `enqueueCustomFieldBackfill` 排队并 `kickCustomFieldBackfill`；worker 一次一个任务，按对象表主键 keyset 分块（500 行/事务、`FOR UPDATE`）扫描 `custom_fields` 写索引，`total/processed` 只在任务行更新；失败写中文 `error` 并可重试；进程重启由 `server.ts` 的 `recoverInterruptedCustomFieldBackfills` 把 running 放回 queued（038 未应用的库跳过）。停用/取消可搜索时 `clearCustomFieldBackfill` 删该字段索引行与任务行；改名等无关编辑不动索引。
- **API**：`GET /master/custom-fields/index-status?objectType=…` 返回可搜索字段+`indexState`（pending/queued/running/succeeded/failed）+`total/processed/error`；`POST /master/custom-fields/{id}/backfill` 手动重试（正在回填 409，字段不可搜索 422）。
- **筛选**：入/出库（`/web/lists/inbound|outbound`）、商品/货主（`/master/products|owners`）、批次（`/master/batches`）接受 `cf.<fieldKey>=值`（重复键取或）；`features/custom-fields/filter.ts` 校验字段存在/启用/可搜索/回填成功，未知→422 `CUSTOM_FIELD_FILTER_UNKNOWN`、停用或不可搜索→`CUSTOM_FIELD_NOT_SEARCHABLE`、未回填/失败→`CUSTOM_FIELD_NOT_INDEXED`（带进度）、取值非法→`CUSTOM_FIELD_FILTER_INVALID`；匹配语义文本=包含，下拉/数字/日期/布尔=精确（布尔接受 true/false/1/0/是/否）；生成 `EXISTS` 子查询并参数绑定，与既有筛选同一 WHERE。行级对象（inbound_line/outbound_line）没有独立列表入口，不参与列表筛选。
- **导出列**：导出请求 `columns` 用 `custom:<fieldKey>`（`features/custom-fields/export-columns.ts`），只接受 active+exportable；列标题取中文 `label`，值直接读对象表 `custom_fields`，数字按「值+单位」与 `decimal_places`、日期/布尔/下拉中文化，空值「—」；只支持 inbound/outbound 的 `document_summary`，命中行/其它列表带该列 422 `EXPORT_COLUMNS`；导出表头/预览/CSV/XLSX 不出现字段键或 UUID。
- **Web**：入/出库高级筛选抽屉「自定义字段」分组（回填中/排队中置灰并显示进度、失败可就地重试）、商品/批次/货主页签工具条「自定义字段 n」抽屉、入/出库导出抽屉「自定义字段（可导出）」勾选区；参数只走 `cf.*`，不新增路由/侧栏（`apps/web/src/features/custom-fields/{filters.tsx,copy.ts,queries.ts}`、`apps/web/src/components/BusinessList/*`、`features/{inbound,outbound}/list-filters.tsx`、`features/master-data/{catalog-table,product-table,batches/batch-table}.tsx`、`features/web-exports/{panel,scope}.tsx`）。

### 3.1g 商品/批次导入：模板 → 预览 → 确认（迁移 048，P2-6）

- **端点**（`/api/v1/master/import`，注册在 `/:catalog` 之前，admin-only + Web 同源）：`GET /:kind/template`（xlsx：核心列 + `自定义字段：<标签>` active 列 + 第二张「填表说明」，文件名固定「商品导入模板.xlsx」「批次导入模板.xlsx」）、`POST /:kind/preview?fileName=`（`application/octet-stream`，≤2 MB / ≤2000 行；解析 + 表头/文件级/逐行检查，写 `master_import_jobs`+`master_import_rows`，**零商品/批次/审计/库存写入**）、`POST /:kind/:jobId/confirm`（单事务按行号重放预览 `action=create` 行，走 `createMasterItem`/`createBatch`；预览通过行失效 → 409 `MASTER_IMPORT_CONFLICT` 整笔回滚、任务仍可重新预览；重复确认原样返回首次 `result_json`）。
- **业务身份**：货主按名称解析（空/超长/不存在/名称不唯一/停用 = 错误行）；商品 = 货主+品名+规格；批次 = 货主+商品+批号。只新增不更新：库内或文件内重复 SKU/外部编码/批号都判错误行（文件内重复写明「与第 N 行重复」）；库内重复判定含**软删/历史档案**（与 034 唯一键同口径，给可操作原因，避免预览 ready→确认 409 循环）。批次行商品不存在时，若存在同品名同规格的历史档案、或商品对象有必填自定义字段 → 错误行；否则预览标 `productAction=create`，确认时自动建最小商品（Q11）。
- **行级与行号**：超长货主/品名/规格等只把本行判错误（展示值截断到契约上限），不整文件 422；行号 = 源文件物理行号（xlsx 工作表行号；CSV 空行/多行单元格不使后续行号偏移）。
- **文件级拒绝**：扩展名/无法解析/空文件/超 2 MB → `MASTER_IMPORT_FILE_INVALID`；超 2000 行 → `MASTER_IMPORT_TOO_MANY_ROWS`；表头缺失/未知列/重复列/空表头/超出表头范围的列 → `MASTER_IMPORT_HEADER`；批次「等级」列单独说明（等级属单据行，P3-3）；自定义字段标签重复 → `MASTER_IMPORT_TEMPLATE_FIELDS_CONFLICT`；无数据行 → `MASTER_IMPORT_EMPTY`。
- **Web**（不新增路由/侧栏）：商品页签工具条「导入商品」、批次子视图工具条「导入批次」共用 `features/master-data/import/*` 抽屉：下载模板 → 上传 .xlsx/.csv → 预览（统计 + 逐行结论 + 错误行 CSV，前端生成、列「行号/货主/品名/规格/批号/原因」）→ 二次确认（`useLockedConfirm`）→ 结果表并失效商品/批次查询；抽屉底部操作条，失败在抽屉内显示服务端中文原因（`import/error-message.ts` 按路由白名单读 `ApiError.serverMessage` 再经 `businessErrorText` 清洗）；仓管员不渲染任一入口。
- **阈值/幂等**：预览 24 小时过期、任务状态幂等、旧库（048 未应用）409 `MASTER_IMPORT_NOT_READY`；P2-1 一次性 `POST /master/products/import` 与 `ProductImportResult` 契约已随本批删除（P2-6-D1）。
- **测试**：`apps/api/tests/master-import.test.ts`（含超长字段只判本行、软删历史档案重复、CSV 空行物理行号、并发两次确认不双写）、`master-import-migration.test.ts`；E2E `tests/e2e/master-import.spec.ts`（商品/批次入口、模板下载、错误行 CSV、确认冲突重预览、operator 不渲染入口、1440/1280 截图）。

### 3.1a 货主底座（迁移 032）

- `master_suppliers` 改名为 `master_owners`：主键仍为 `code`（`S` + 4 位，内部标识、界面不展示），新增 `is_default`（生成列 + 唯一键保证至多一条）、`default_customer_code`、`preferred_measure_mode`、`preferred_pick_mode`。
- 032 建一条默认货主（`S` 计数器 +1），把存量入库/出库/库存/流水 `owner_code` 回填为默认货主；入库原编码留在 `legacy_supplier_code`，名称快照改列 `owner_name_snapshot`。
- 联系人：`party_type` 行值 `supplier`→`owner`，物理列 `supplier_code`→`owner_ref_code`，生成列 `owner_code=COALESCE(customer_code,owner_ref_code)` 重建。
- 过渡 G0（`master-data/owners.ts`）：P1-1/P1-2 新建入库/出库只接受默认货主（422 `OWNER_NOT_SELECTABLE_UNTIL_P1_3`）；**P1-3 已先上线 G1 守卫并放开 G0**，任何启用货主都可建单，`assertSelectableOwner` 与默认货主回退已删除；`selectableForNewDocuments` 仍保留但只过滤 `active=1`。出库新单必填 `ownerCode` 且保存后不可改；库存调整优先用请求 `ownerCode`，未传时仅接受该库存格唯一货主：多货主 → 422 `STOCK_ADJUST_OWNER_AMBIGUOUS`，无任何库存行 → 422 `STOCK_ADJUST_OWNER_REQUIRED`（不回退默认货主）。
- 货主页签（P1-3）：除名称/联系人电话/地址/状态外，显示默认客户（名称，缺失「—」）、计量方式（按包/吨、按件重）、拣货方式（扫码、手工）；编码仍不展示；无编辑入口（偏好字段只读展示）。
- 货主停用：默认货主不可停用（422 `DEFAULT_OWNER_REQUIRED`）；其他货主仍有库存时拒绝停用——**按该货主的 `stock.owner_code` 判断，不按全货主合计**；仓库停用仍按全仓全货主合计（`WAREHOUSE_HAS_STOCK`）。

### 3.2 停用守卫与引用

- 停用前检查四类进行中引用（入库/出库/盘点等）；存在引用返回 422，`data.references` 带单号（`master-data/references.ts`）。
- 停用不隐藏已有库存余额（`docs/MASTER_DATA_SPEC.md` 约定）。

### 3.3 单据快照

- 入库：`owner_name_snapshot`、`warehouse_name_snapshot`、联系人/电话/地址、商品名/型号/包装类型；`snapshot_origin='created'`、`snapshot_captured_at`。
- 出库：客户名、仓库名、联系人、商品、车辆使用；部分字段在建单时捕获。
- 缺失快照统一显示「历史未记录」（`contracts/snapshots.ts`）。

### 3.4 条码目录上传与发布

1. `uploadCatalog`：按编码解析 txt → 字节 SHA + 内容 SHA（`catalog/hash.ts`）。
2. 若内容与已有非 staging 版本一致且未指定重建 → 返回「与第 N 版内容一致」，默认不建版。
3. 否则以当前 head 为基线生成候选：计算 diff（新增/消失/重量变更）→ 写 `catalog_versions(status='validated')` 与 `catalog_entries` → 审计。
4. 发布：全局锁 + 幂等；校验候选状态、`baseRevision`、`contentSha256`、条数、门禁（`CATALOG_PUBLISH_ENABLED`）→ 新版 `status='published'`，`catalog_head.active_version_id` 指向新版、`revision+1`；旧版本保留但不再是 head。
5. 候选放弃/重建：`abandon`/`rebuild`，保留历史证据。

### 3.5 PDA 同步与交接

- 清单：`manifest` 给当前版本与校验信息；`entries` 分页（`afterBarcode` + limit ≤1000）。
- 设备下载后按条数/唯一条码/SHA 校验，Room 事务整体切换；断网保留旧版继续扫。
- 交接：设备发起 `handoff`（绑定 `X-Device-Id`，记录 previous session hashes）→ 上传原 UUID/正文/版本上下文 → Web 绑定原单 ERP 行 → 关联客户端 → 确认收妥；计数不清零，旧请求再次出现会重新阻断。

## 4. 数据流与表

| 表 | 用途 | 关键点 |
|---|---|---|
| `master_products` | 商品 | `id`（UUID 身份）/`owner_code`/`external_code`/`unit`（034）；`inventory_eligible` 决定能否入库存；`source_del_flag` 软删；快照字段 |
| `master_import_jobs` / `master_import_rows` | 导入预览任务与逐行暂存（048，P2-6） | 任务：`kind`/`file_name`/`file_hash`/`status=previewed|confirmed`/行数/`actor` FK/`expires_at`/`result_json`；行：`row_no`/`action=create|error`/`product_action=create|reuse`/`message`/`warning`/`payload_json`（归一化值，确认据此重放）/`outcome`（created/error）；行随任务 CASCADE；不建商品/批次外键；down 在已确认导入存在时拒绝（`guardMasterImportDown`） |
| `product_sku_duplicate_report` | 034 存量重复清单 | 迁移前把「同货主同名同规格」分组写入（带主键，供备份 baseline）；迁移成功时为空 |
| `product_batches` | 批次主数据（035，P2-2） | 身份 `UNIQUE(owner_code,product_id,batch_no)`；复合外键 `(owner_code,product_id)→master_products(owner_code,id)` 保证货主=商品货主；无 `grade` 列（等级属单据行，P3-3a（042）已合并 master，**等级依附批次：无批号=无等级**；桶层属 P3-3b） |
| `custom_field_defs` | 自定义字段定义（036，P2-3） | 7 类对象 + 5 类数据类型；`UNIQUE(object_type,field_key)`；`unit`/`decimal_places` 仅数字；下拉 `options_json` 非空数组；停用不删除；不含字段值/索引 |
| 7 类对象表的 `custom_fields` 列 | 自定义字段值（037，P2-4） | JSON 对象 `{fieldKey: value}`，默认 NULL、读回 `{}`；业务写入同事务同步 038 索引，不参与库存 |
| `custom_field_index` | 可搜索字段值索引（038，P2-5） | 主键 `(object_type,object_id,field_key)`；`value_text/number/date/bool` 四选一（CHECK）；只存 `active+searchable` 字段；派生数据，down 由 `guardedTables` 守卫 |
| `custom_field_index_jobs` | 索引回填任务（038，P2-5） | 一字段一行（`UNIQUE(object_type,field_key)`）；`queued/running/succeeded/failed`、`total/processed/attempts/error`；重试复用同一行 |
| `master_product_categories` | 商品分类 | 编码手工 |
| `master_warehouses` / `master_customers` / `master_owners` | 仓库/客户/货主 | 系统编码、`legacy_code`、启停；货主另有 `is_default` 与默认属性 |
| `master_vehicles` | 车辆 | 归一化车牌唯一、`use_count` |
| `party_contacts` / `party_contact_defaults` | 往来联系人 | 每个归属唯一默认 |
| `master_code_counters` | 编码计数器 | 前缀 + 当前序号；不回收 |
| `catalog_versions` / `catalog_entries` / `catalog_head` | 目录版本 | 整版快照；`status`（staging/validated/abandoned…）；内容 SHA |
| `catalog_client_activity` | 客户端活动水位 | 交接确认依据 |
| `pda_handoffs` / `pda_handoff_records` / `pda_handoff_clients` | 交接 | 设备绑定、原记录、客户端关联 |
| `scan_catalog_v1_archive` | 旧 v1 目录 | 只读兼容 |

## 5. 依赖

- 上游：无（基础资料是最底层）；搜索文本由迁移 022 与 `search-text-*.ts` 维护（商品/客户/货主支持拼音）。
- 下游：入库/出库/盘点读取主数据与快照；PDA 扫码读取目录与事实上下文；报表按主数据口径聚合。
- 契约：`master-data.ts`、`party-contacts.ts`、`vehicles.ts`、`catalog*.ts`、`handoff.ts`、`scan-context.ts`。

## 6. 关键不变量与易错点

1. 条码目录**不是库存**：`sku-spec` 只属于目录用途；不能据此建立 ERP 商品映射或库存。
2. 商品必须 `inventory_eligible=1` 且启用才能进入库存/单据；无资格商品只出现在目录诊断中。
3. 系统编码不回收、不复用；容量用尽明确报错，不静默换规则。
4. 目录版本不可变；发布只能向前，不能倒退发布或重复发布。
5. 历史单据保留当时快照；主数据改名/停用不改历史显示。
6. 交接不做「猜测式」补全：缺归属的事实必须人工确认，不能静默丢弃。
7. 商品 SKU 身份 = 货主 + 品名 + 规格；同货主内唯一、外部编码非空时货主内唯一；货主与 UUID 身份不可改（034）。
8. 内部 UUID 编码不上屏、不进导出/打印；历史人工编码只作辅助信息（`product-code.ts`，小程序与 PDA 各有一份同规则副本）。
9. 批次身份 = 货主 + 商品 + 批号；货主必须等于商品货主（服务端 422 + 035 复合外键兜底）；批次只停用不删除，停用后 `status=active` 不再返回、历史仍可读；等级不存批次表，**P3-3a（042，已合并 master：merge `3ace2b1`）起等级写在单据行：层级 = 商品/型号 → 批号 → 等级，等级依附批次（无批号=无等级；有等级必须有 `batch_id`）**。
10. 自定义字段定义是全局一套，不按货主拆分；`(object_type,field_key)` 唯一且字段键/数据类型/对象创建后不可改；`unit`/`decimal_places` 只影响显示与导出/打印格式，不参与库存/数量/校验；停用不删除，历史定义仍可读（036/P2-3）。
11. 自定义字段值只校验并写入对象表的 `custom_fields` JSON 列；未知/停用字段键拒绝新提交，停用字段的旧值在更新时原样保留；字段值不参与库存、流水、状态与数量计算（037/P2-4）。
12. 自定义字段索引只服务「按值筛选」：`custom_field_index` 只存 `active+searchable` 字段值、无库存语义；筛选只接受已回填成功的字段（未回填/失败 422 带进度），文本=包含、下拉/数字/日期/布尔=精确；导出列只取 `exportable` 字段且标题为中文标签，不含内部字段键/UUID（038/P2-5）。
13. 导入只新增商品/批次主数据：预览只写导入任务表、零业务写入；确认只落预览通过行，任一通过行失效整笔拒绝；不建单据、不写 `stock`/`stock_journal`/`stock_buckets`，不合格的行只报告不落库（048/P2-6）。

## 7. 已知缺口 / 待确认

- `CATALOG_PUBLISH_ENABLED` 默认关闭（`app.ts:33`），本地默认不能发布目录。
- 条码目录的查询/轨迹/候选放弃/差异导出增强仍属 UI-6 后续批次（`docs/README.md` 状态表）。
- 打印条码/单据未实现。
- 车辆与联系人的字段全集以 `contracts/vehicles.ts`、`party-contacts.ts` 为准，本文件未逐字段列出。
- `master_products.model` 列仍可空（002 首次导入的历史行没有规格，空值不参与唯一键）；新商品由 API/界面强制必填，收紧该列需另立迁移（`AUDIT_FINDINGS` AF-P2-1-13）。
- 商品编码展示规则有 3 份同构实现（`@wms/contracts` TS、`apps/miniapp/utils/product-code.js`、`apps/pda/.../ui/ProductLabel.kt`），改动任一处需同步三处（AF-P2-1-11）。
- 报表/库存筛选中以「商品编码」为条件的输入框仍按用户输入回显（用户无法输入 UUID，风险低），彻底隐藏归 P2-6（AF-P2-1-12）。
- 自定义字段已完成**定义、字段清单导出、字段值落库与按定义校验**（036/P2-3、037/P2-4，已合并 master：merge `891cf36`）、以及**索引/回填/按值筛选/字段值导出列**（038/P2-5，已合并 master：merge `d9a031f`，代码 HEAD `6e2d679`、收尾 `7add1f0`）；行级对象（入库明细/出库明细）没有独立列表入口，不提供列表筛选（P2 不新增行级列表）。CSV 文本列已做公式注入前缀保护；审计 before≠after 去重仅限 custom-field。

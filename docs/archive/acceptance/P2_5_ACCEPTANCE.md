# P2-5 实现验收记录（P2_5_ACCEPTANCE）

> 状态：**已按用户授权以 `--no-ff` 合并 master：merge `d9a031f`（parents `bf8d016` + `7add1f0`），代码 HEAD `6e2d679`、收尾 `7add1f0`，origin/master 同步 `d9a031f`**；合并后收尾在 `codex/p2-5-closeout`（仅 docs/.dsh）。分支原 `codex/multi-owner-p2-5`（起点 `master@bf8d016`）；实现链：`b2a490b`（038 + 回填 + 筛选/导出 API）→ `f299942`（Web 筛选抽屉与导出列）→ `6e2d679`（文案白名单修复）→ 收尾 `7add1f0`（本记录与台账/`.dsh`）。t3 独立验证通过、t4 评审 **verdict=pass**、t6/t7 修复与复核 **pass**、t5 收口、t8 合并后收尾。合并说明覆盖 **038**（`custom_field_index`/`custom_field_index_jobs` + 回填 + `cf.<fieldKey>` 筛选 + `custom:<fieldKey>` 导出列）、**t6 文案扫描白名单修复**（`web-ux-b-copy` 按 `scripts/copy/allowlist.json` 剔除已批准业务短语）与**三条非阻塞 AF**（AF-P2-5-1 `index-status` inactive 字段、AF-P2-5-2 停用与运行中回填窄竞态、AF-P2-5-3 数字上限 vs `DECIMAL(20,6)`）。
> 规格：[P2_SPEC.md](../../P2_SPEC.md) §2.1 D/§3.4/§4.2 C-D/§4.3、[MASTER_DATA_SPEC.md](../../MASTER_DATA_SPEC.md) §14.4/§14.5、[MULTI_OWNER_SPEC.md](../../MULTI_OWNER_SPEC.md) §12.3/§12.4/§20.4；实现口径登记在 [DECISION_LOG.md](../../DECISION_LOG.md)「多货主 P2-5 实现批」。
> 口径优先级：`AGENTS.md` → `DOMAIN_RULES.md` → `MULTI_OWNER_SPEC.md` → `P2_SPEC.md` / `MASTER_DATA_SPEC.md` → 本记录。

## 1. 本批理解（开工前结论）

- **只做「按字段值搜索 + 导出列」**：038 建 `custom_field_index`（只索引 `active+searchable` 字段的值）与 `custom_field_index_jobs`（一字段一行的回填任务）；启用可搜索时排队回填历史值，回填完成前该字段不参与筛选；入/出库、商品、批次、货主列表按 `cf.<fieldKey>=值` 筛选；导出请求用 `custom:<fieldKey>` 追加 `exportable` 字段列（中文标签、不含内部 key/UUID）。
- **必须守住**：索引是派生数据，不参与库存键/数量/金额/负库存/盘点差异/对账等式；库存与流水在迁移与业务用例前后差 0；字段定义（036）与字段值（037）语义不变；停用不删除定义、历史值可查；界面零「供应商」、货主编码不展示、导出/筛选提示不出现内部字段键或 UUID；不新增侧栏与路由；不写样本库 `maozhi_dev_sample`；实现批不自行合并 master。
- **明确不做**：P2-6 商品/批次 Excel 导入与自动创建预览；B9 打印/导出勾选；行级对象（入库明细/出库明细）独立列表与行级筛选；客户/仓库/车辆/联系人对象、按货主字段集、字段级权限/联动公式。

## 2. 交付清单

| # | 内容 | 主要文件 |
| ---: | --- | --- |
| 1 | **迁移 038**：`custom_field_index(object_type,object_id,field_key,value_text,value_number,value_date,value_bool,updated_at)`，主键 `(object_type,object_id,field_key)`，四类 `(object_type,field_key,value_*)` 查询索引，CHECK 保证「一行只有一个值列」+ 对象类型/字段键合法；`custom_field_index_jobs` 一字段一行（`UNIQUE(object_type,field_key)`，`status ∈ queued/running/succeeded/failed`，`total/processed/attempts/error/requested_by`，时间戳与进度 CHECK）；`migrate.ts` 登记 038 并把两表列入 `guardedTables`（有数据拒绝 down、空表可回退并再迁移） | `apps/api/migrations/038_custom_field_index.{up,down}.sql`、`apps/api/src/db/migrate.ts` |
| 2 | **验收 SQL**：索引/任务两表结构、主键/唯一键/索引、CHECK、值形状、只索引 searchable、回填完成度、库存/单据信息项；同时把 P2-3 的 `verify-custom-field-defs.sql` 中「无索引表」断言改为「038 后存在 1 张」 | `scripts/sql/verify-custom-field-index.sql`、`scripts/sql/verify-custom-field-defs.sql` |
| 3 | **契约**：`customFieldIndexStateSchema`/`customFieldSearchFieldSchema`/`customFieldIndexStatusQuerySchema`/`customFieldBackfillJobSchema`、7 类对象→对象表映射（`object_id` = 对象表身份列）、`CUSTOM_FIELD_FILTER_PREFIX='cf.'`、导出列前缀 `custom:` 与 `formatCustomFieldValue`（数字按小数位+单位、布尔中文化） | `packages/contracts/src/custom-field-index.ts`、`packages/contracts/src/index.ts` |
| 4 | **索引写入/回填**：`index-store.ts`（`searchableDefinitions` 只取 `active+searchable`；`syncCustomFieldIndex` 先删对象旧行再写当前可搜索字段；`deleteCustomFieldIndexForField`）；`backfill.ts`（排队/worker 分块 500 行事务 + `FOR UPDATE`、进度、中文失败原因、重试、重启恢复、手动重试服务）；7 类对象写入同事务同步：入库主表/明细、出库主表/明细、商品/货主（`saveCustomFields`）、批次建改 | `apps/api/src/features/custom-fields/{index-store,backfill}.ts`、`features/inbound/create.ts`、`features/outbound/plans.ts`、`features/master-data/service.ts`、`features/batches/service.ts`、`apps/api/src/server.ts` |
| 5 | **定义 API 接线**：创建/编辑可搜索状态「无→有」排队回填并 kick、「有→无」清索引与任务行；无关编辑（改名等）不重建索引；`GET /master/custom-fields/index-status`、`POST /master/custom-fields/{id}/backfill`（running 409、不可搜索 422，写审计 `custom-field.backfill.retry`） | `features/custom-fields/{service,read,router,openapi}.ts` |
| 6 | **列表筛选**：`custom-fields/filter.ts` 校验（未知 422 `CUSTOM_FIELD_FILTER_UNKNOWN`、停用/不可搜索 `CUSTOM_FIELD_NOT_SEARCHABLE`、未回填/失败 `CUSTOM_FIELD_NOT_INDEXED` 带进度、取值非法 `CUSTOM_FIELD_FILTER_INVALID`）并生成 `EXISTS` 子查询（文本包含、下拉/数字/日期/布尔精确、重复取或）；入/出库 controller 先摘 `cf.*` 再按原严格 schema 解析；商品/货主/批次列表同规则；与既有筛选同一 WHERE | `apps/api/src/features/custom-fields/filter.ts`、`features/web-lists/{controller,inbound,outbound,query}.ts`、`features/master-data/{read,search-query}.ts`、`features/batches/read.ts` |
| 7 | **导出列**：`export-columns.ts` 只接受 `active+exportable` 的 `custom:<fieldKey>`，列标题取中文 `label`，值读对象表 `custom_fields` 并格式化；`web-exports` 的 job/create/generate/service 接入（`requestedFields(request, extra)`、按页批量取值注入、`rowToken` 按列表原样行校验）；只支持 inbound/outbound `document_summary`，命中行/其它列表带该列 422 `EXPORT_COLUMNS` | `apps/api/src/features/custom-fields/export-columns.ts`、`features/web-exports/{job,generate,read,service}.ts` |
| 8 | **Web**：入/出库高级筛选抽屉「自定义字段」分组（只列 active；回填中/排队中置灰并显示「回填中 x/y」；失败/待回填就地重试并轮询 `index-status`；已用条件标签用中文标签与中文布尔值，可单删；刷新/重开保留 `cf.*`）；商品/批次/货主页签工具条「自定义字段 n」抽屉；入/出库导出抽屉「自定义字段（可导出）」勾选区（追加 `custom:<fieldKey>`，界面/预览/表头无内部键） | `apps/web/src/features/custom-fields/{filters.tsx,copy.ts,queries.ts}`、`apps/web/src/components/BusinessList/{advanced-filters,document-conditions,document-toolbar,filters}.tsx`、`apps/web/src/features/{inbound,outbound}/list-filters.tsx`、`features/master-data/{catalog-table,product-table,batches/batch-table}.tsx`、`features/web-exports/{panel,scope}.tsx`、`tests/e2e/custom-field-search.spec.ts` |
| 9 | **测试与生成物**：API 新增 5 例（迁移/down/再迁移、入库回填+筛选+写入同步、守卫与重试、商品/批次/货主/出库类型覆盖、导出列）；E2E 新增 3 例（入/出库筛选+回填置灰+失败重试、商品/批次/货主筛选、导出中文表头与「12.3 kg」）；`impact-map.json` 同步新增 spec；`npm run openapi` 重生成 | `apps/api/tests/custom-field-index.test.ts`、`tests/e2e/custom-field-search.spec.ts`、`tests/e2e/impact-map.json`、`docs/api/*` |

## 3. 038 与接口口径（本批定稿）

- **表与键**：索引 `object_id` = 对象表身份列（入/出库主表与明细、商品、批次用 UUID `id`，货主用 `code`）；`field_key` 是定义的机器键（`^[a-z][a-z0-9_]{1,39}$`，同对象唯一、创建后不可改），索引行随对象值写/清，不随字段改名变化。
- **值列**：文本与下拉进 `value_text`（`VARCHAR(500)`）、数字进 `value_number DECIMAL(20,6)`、日期进 `value_date DATE`、布尔进 `value_bool TINYINT(1)`；一行恰好一个值列非空（库层 CHECK）；无值不建行（不是空字符串行）。
- **只索引 searchable**：所有索引写入都经 `searchableDefinitions`（`active=1 AND searchable=1`）或回填 worker；停用/取消可搜索即删该字段索引行与任务行；字段定义被停用不删除、历史值仍在 `custom_fields`。
- **回填**：启用可搜索自动排队（含停用后重新启用）；worker 一次只跑一个任务，按对象表主键 keyset 分块（500 行/事务、`FOR UPDATE` 锁扫描行）重建；`total` 是扫描前命中行数、`processed` 分块累加，完成时二者归一到实际扫描行数；失败写中文 `error` 并停在 `failed`，可 API 重试；进程重启把 `running` 放回 `queued`（038 未应用的库跳过，不隐式迁移）。
- **筛选**：`cf.<fieldKey>=值`，重复键取或；文本=包含（`LIKE %v%`，转义 `!%_`）、下拉=命中 `options`、数字=有限数字、日期=合法日历 `YYYY-MM-DD`、布尔=`true/false/1/0/是/否`；未回填/失败一律 422 并带进度或重试提示；查询全部参数绑定，不拼值 SQL；与既有 `keyword`/货主/仓库/状态/日期等条件同一 WHERE（`EXISTS (SELECT 1 FROM custom_field_index …)`）。
- **导出**：`columns` 追加 `custom:<fieldKey>`；只接受 `active+exportable`（否则 422 `EXPORT_COLUMNS`，含不存在的键与不可导出字段）；表头为中文 `label`，值按定义格式化（数字「值 单位」按 `decimal_places`、布尔「是/否」、日期原样、空值「—」）；`rowToken`/`viewToken` 仍按列表原样行计算，导出注入自定义值不参与选中校验；只对 `document_summary` 的 inbound/outbound 生效。
- **对象覆盖**：入库主表、出库主表、商品、批次、货主 5 个列表接入筛选；入库明细/出库明细只有单据详情内的行编辑，P2 不新增行级列表，故不提供行级筛选，也不提供行级导出（行级字段仍可存值、详情可读，属后续批）。
- **边界**：不建库存/流水/单据状态相关列或触发；不改入库确认、出库扫码/确认/发货、盘点、更正链路；38 号迁移只建两张派生表。

## 4. 验证证据

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查/构建 | `npm run build` | **exit 0**（严格 typecheck + Umi 生产构建；t1/t2 各跑一次） |
| L0 静态预检 | `npm run check:preflight` | **exit 0**（文案扫描 0 命中、设计 token 新增 0、裸 title 0） |
| 迁移与索引 API | `npx tsx --test apps/api/tests/custom-field-index.test.ts` | **5/5 pass**（038 结构/CHECK/down 守卫/再迁移、入库回填+按值筛选+与既有条件组合+写入同事务同步、未知/停用/未回填/失败 422 与重试恢复、商品数字/批次下拉/货主文本/出库日期与布尔、导出列中文表头与值格式、库存/流水/单据指纹零变化） |
| 迁移验收 SQL | `scripts/sql/verify-custom-field-index.sql`（独立临时库） | **11 条语句全部执行**；`invalid_*`/`duplicate_jobs`/`indexed_non_searchable` 全 **0**；库存 `6 包 / 1.8000 吨` 前后一致 |
| 历史值回填（t3 独立验证） | 7 类对象各建 1 个可搜索字段并回填 | **7/7 `succeeded` 且 `total=processed=1`**；未回填时筛选 422，重试后恢复 |
| API 定向回归 | `npx tsx --test …custom-fields/custom-field-values/web-lists/web-list-sort/b6b-export×3` | **24/24 pass**（036/037 迁移序号断言已按 038 更新；B6b 导出 all/page/selected 与合计零差异） |
| 写入路径回归 | `npx tsx --test …inbound/master-data/product-batches/outbound-list-quantities/master-guards` | **13/13 pass**（索引同步未影响入库/主数据/批次/出库列表） |
| 新增 E2E | `npx playwright test tests/e2e/custom-field-search.spec.ts` | **3/3 pass**（入/出库筛选与已用条件标签、回填中 3/10 置灰、失败重试恢复；商品/批次/货主筛选请求参数；导出中文表头、`12.3 kg`、无内部键、未勾选不追加）+ 截图 `.local/evidence/p2-5/`（1440/1280） |
| 受影响 E2E | `inbound-list-b`（1440/1280）、`outbound-list-b`、`document-list-filters` + 新增 spec | **15/15 pass**（t2 修「已停用但仍 searchable 的残留字段」后复跑；首跑 2 失败的归因见 §7.2） |
| 完整影响 E2E（t6/t7） | `npm run test:e2e:impact -- --base=master` | **exit 0**：主套件 **387 passed（44.7–44.8m）** + 目录套件 **20 passed（4.6–4.7m）**；`report.json` stats `expected=387/unexpected=0/flaky=0`、`retry>0=0`（t6 修复、t7 独立重跑） |
| **完整 `npm run test`（L3，t5）** | `npm run test` | **782/782 pass，exit 0（26m42s，1602693 ms）**；含 API（新增 `custom-field-index` 5 例）+ 小程序 + 设计 token / 文案 / impact-map 单测；日志 `.local/t5-full-test.log` |
| **完整 `npm run test:e2e`（L3，t5，主套件 + 目录套件）** | `npm run test:e2e` | **主套件 387 passed（43.4m）+ 目录套件 20 passed（4.5m），exit 0**；首跑全绿、无 retry；日志 `.local/evidence/p2-5/t5-full-e2e.log` |
| 契约文档 | `npm run openapi` | 已重生成（新增 `index-status`、`backfill` 两个操作；导出列走既有 `columns` 请求字段） |

- 截图：`.local/evidence/p2-5/*.png`（入/出库筛选抽屉与已用条件、回填中置灰、导出勾选与表头 1440/1280；不入 Git）。
- 日志/证据：`.local/evidence/p2-5/`（含 `t5-full-e2e.log`、截图、`custom-columns.xlsx`）、`.local/e2e-artifacts/`、`.local/t6-impact.log`、`.local/t7-impact.log`、`.local/t5-full-test.log`（不入 Git）。
- **未写开发样本库** `maozhi_dev_sample`；迁移、回填与 E2E 全部使用独立临时库。

## 5. 证据边界

- **代码完成**：是（已合并 master：merge `d9a031f`（parents `bf8d016` + `7add1f0`），代码 HEAD `6e2d679`、收尾 `7add1f0`；origin/master 同步 `d9a031f`）。
- **构建通过**：是（`npm run build` exit 0；`check:preflight` exit 0）。
- **本地库演练**：是（038 up/down/再迁移、有数据 down 拒绝、验收 SQL、回填进度与重试均在独立临时库执行）。
- **浏览器验收**：是（本地临时库 + Playwright；1440/1280 截图与无整页横滚断言）；**不等于**实体设备/生产验收。
- **完整 `npm run test` / 完整 `npm run test:e2e`**：均为 t5 收口门禁，各跑一次——完整 `npm run test` **782/782 pass（exit 0，26m42s）**；完整 `npm run test:e2e` **主套件 387 passed（43.4m）+ 目录套件 20 passed（4.5m），exit 0，首跑全绿无 retry**；t6/t7 另各自跑过完整影响 E2E（387 + 20），与本轮结果一致；本轮无新增 flaky，未用 retries 刷绿。
- **已合并 master**：按用户授权以 `--no-ff` 合并（merge `d9a031f`，parents `bf8d016` + `7add1f0`），代码 HEAD `6e2d679`、收尾 `7add1f0`，origin/master 同步 `d9a031f`；合并后收尾在 `codex/p2-5-closeout`（仅 docs/.dsh）。合并说明覆盖 038、t6 文案白名单修复与三条非阻塞 AF（见本记录 §7.2）。

## 6. 未做与后续

- **未做**：P2-6 商品/批次 Excel 导入与自动创建预览（含自定义字段列的导入模板/提示）；B9 打印与打印/导出勾选；行级对象独立列表与行级筛选；客户/仓库/车辆/联系人对象、按货主字段集、字段级权限/联动公式；不写样本库；本批不自行合并 master（合并由队长按用户授权执行，见 §5）。
- **后续项（t4 非阻塞，见 §7）**：`index-status` 的 `onlySearchable` 语义与 `active` 对齐、停用与运行中回填的窄竞态、数字校验上限 vs `value_number DECIMAL(20,6)` 列精度。
- **P2-6 边界**：商品/批次导入不处理自定义字段列；若启用「商品必填自定义字段」，导入行会逐行 422（正确校验），需在导入提示/模板中明确（AF-P2-4-2）。

## 7. t6/t7 修复与 t4 非阻塞项

### 7.1 t2 筛选抽屉「已停用但仍 searchable」残留字段（t2 修复，t6/t7 复核）

- **问题**：影响 E2E 首跑 `inbound-list-b` 2 条失败——`/master/custom-fields/index-status` 默认返回 `searchable=1` 的字段（含 `active=0`），Web 筛选抽屉据此渲染了已停用字段，精确标签断言被残留字段污染。
- **修复**：筛选抽屉只渲染 `active` 字段（后端仍对 inactive 字段筛选返回 422，接口语义见 §7.2-1）；复跑 `inbound-list-b`（1440/1280）+ `outbound-list-b` + `document-list-filters` + 新增 spec **15/15 pass**。
- **归属**：本批 UI 逻辑缺陷（非 flaky）；首跑失败未用 retries 刷绿，t6/t7 完整影响 E2E 均 `unexpected=0/flaky=0/retry=0`。

### 7.2 t4 评审非阻塞项（记录，不扩代码）

| # | 观察 | 处理 |
| --- | --- | --- |
| 1 | `GET /master/custom-fields/index-status?onlySearchable=true` 仍返回 `active=0` 但 `searchable=1` 的字段；Web 已按 `active` 过滤、筛选对 inactive 一律 422 | **登记后续小修**：把「可搜索」语义统一为 `active+searchable`（接口过滤或状态字段标注），不改筛选守卫；`AUDIT_FINDINGS` AF-P2-5-1 |
| 2 | 停用字段与正在运行的 backfill 窄竞态：worker 可能在 `clearCustomFieldBackfill` 之后写入该字段旧索引行（单用户、本地数据量小；筛选对 inactive 422，搜索/导出不可见） | **登记后续小修**：运行中禁停/禁改可搜索，或回填完成后按定义版本二次清理；`AUDIT_FINDINGS` AF-P2-5-2 |
| 3 | 数字校验用安全整数上限，而 `value_number` 是 `DECIMAL(20,6)`：极端大值可能库层越界（当前 Web 输入与本地数据量不触发） | **归 P2-4 校验/列精度后续**：统一数字上限与列精度（收窄校验或加宽列），不属 P2-5 搜索/索引语义；`AUDIT_FINDINGS` AF-P2-5-3 |

## 8. 修订记录

- 2026-12-01：新建本记录（P2-5 收口）。分支 `codex/multi-owner-p2-5`（起点 `master@bf8d016`）；实现链 `b2a490b` → `f299942` → `6e2d679`；t3 独立验证、t4 评审 **pass**、t6 修复 + t7 复核 **pass**；L3 完整 test **782/782 pass（26m42s）**、完整 E2E 主套件 **387 passed（43.4m）** + 目录套件 **20 passed（4.5m）**（首跑全绿、无 retry）；验收/台账/`.dsh` 已同步。未合并 master。
- 2026-12-01：合并后收尾（`codex/p2-5-closeout`，仅 docs/.dsh）。按用户授权已以 `--no-ff` 合并 master：merge `d9a031f`（parents `bf8d016` + `7add1f0`），代码 HEAD `6e2d679`、收尾 `7add1f0`，origin/master 同步 `d9a031f`；本记录状态、证据边界与 `.dsh` 时点同步；合并说明覆盖 038、t6 文案白名单修复与三条非阻塞 AF（AF-P2-5-1/2/3）。

# P3-3a 单据行批次/等级/计量模式/件重（短规格 + 本批理解）

## R1 生效补充（2026-12-20；F17/D3 兼容，不改既有计量规则）

> 本节由 R1-W0 写入；与下文冲突处以本节及 `DECISION_LOG` R1-03/R1-15 为准，旧文保留。

- **业务上限不降**：单据最多 50 行、按件重行单行最多 10,000 件、具体单件重量 100 克整数倍且 ≤2,000,000 克（2,000kg）全部保持；入库按件重逐件录重量、件数自动统计、不用统一件重推算、不扫码等既有规则不变。
- **等级依附批次**：入库保持“有等级必须有批次、无批号=无等级”（042 CHECK 不改）；出库**计划行**“仅指定等级（批次不限）”由 P13-WX 的 065 提供，R1 不创建/修改 065、不把该能力写入 R1 独立迁移；R1 的确认/更正实际桶校验仍要求实际库存桶“无批号=无等级”，同时对 `planBatchId=null && planGrade!=null` 前向兼容。实际库存归属不得由计划行批号/等级推导；D3 未指定维度通配、指定维度精确。
- **F17**：录入 10,000 件/行后，出库选择、确认、更正、撤销、查询全生命周期必须支持到 10,000 个实际桶/行（`bucketGroups` 完整实际库存身份，见 `REQUEST_LIMITS_SPEC` §4）；旧对象桶 200 仅为兼容，不作为能力上限。不得出现“能入库却无法更正/撤销/查询”。
- **D3 验收分层（仅指定等级）**：R1 独立层（无 065、042 CHECK 仍在）：真实 API/DB 覆盖无批无级（两维通配）跨批号/跨等级、及指定批号+等级留空（批号精确/等级通配）全生命周期；`planBatchId=null && planGrade!=null` 的确认校验/候选过滤/Web 选择器规则用纯函数或注入 line meta 单元测试覆盖（等级精确、批号不限，实际桶仍无批=无级），**不得改 042/删 CHECK/伪造绕过**。真实“仅指定等级”计划行的 API/E2E 全生命周期列为 065 合并后集成必过回归（P13-WX/合并验证责任方），R1 不写成已通过；如队长另批一次性临时库合规夹具（执行既有 065 up/down SQL，不注册 R1 migrate.ts、不改 P13 文件）才可做 R1 端到端。
- **状态**：R1 已实现（`52eea023`+`7688bea2`）、t17/t19 独立验证通过、t22/t23 评审 pass；真实仅等级计划行 065 合并后集成回归、50×10k 全量未压测边界见 [R1_ACCEPTANCE.md](R1_ACCEPTANCE.md)。

> 批次：P3-3a（P3-3 的第一段；P3-3b 才做件重桶库存层）。分支 `codex/p3-3a-line-batch-grade`，起点 `master@2346e2d`，迁移 **042**。
> 本文件是本批实现口径；业务总纲仍以 `MULTI_OWNER_SPEC` §5.1/§5.2/§9.3/§10.2、`DOMAIN_RULES` §1/§3 与 `DECISION_LOG`「P3-3a 单据行批次/等级/计量模式」为准。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 范围 | 042 给 `inbound_lines` / `outbound_lines` 加批次、等级、计量模式、件重字段与约束；契约与 API 接受并校验这些行字段；单据保存批次/等级/计量并返回；定向 API/迁移测试。Web 行编辑与详情展示归 t2（`apps/web` 不在本次写范围）。 |
| 涉及文件 | `apps/api/migrations/042_line_batch_grade.{up,down}.sql`、`apps/api/src/db/migrate.ts`、`packages/contracts/src/{line-measure,inbound,outbound-plan,index}.ts`、`apps/api/src/features/document-lines/measure.ts`、`features/inbound/{create,repository}.ts`、`features/outbound/{plans,rows}.ts`、`scripts/sql/verify-line-batch-grade.sql`、`apps/api/tests/line-batch-grade*.test.ts` 与 4 个「最新迁移」计数测试（仅补 1 次 down）。 |
| 必须守住的不变量 | ① 不改库存聚合/扣减口径：确认入库仍按行包数+吨数写 `stock` 与流水，`stock`/`stock_journal` 不动、不加批次列；② 批次必须属于**单据货主 + 该行商品**（服务端校验 + 验收 SQL 计数 0）；③ 100 克精度：件重整数克、必须是 100 的整数倍；④ 批次/等级/件重**不进库存键**（D2），聚合层仍不区分批次；⑤ 单据保存时的批号写快照，批次主数据改批号不回写历史单据；⑥ 建单（待确认）不产生任何库存/流水写入。 |
| 明确不做 | 件重桶库存层 `stock_buckets`/按桶扣减/库存页两层（P3-3b）；`stock`→`stock_aggregate` 与行 `product_id`（P3-1）；拆聚合层或改库存键（D2）；出库实发按桶/件重录入（P4）；端侧（PDA/小程序）；P2-6 商品/批次 Excel 导入；件级追溯/序列号/标签；**货主维度配置平台/必填维度配置/配置版本化/字段模板/货主分类/商品默认计量/离线版本冲突**（均后置，本批不引用不存在的配置）；Web 页面改动（t2）；不做等级主数据表与白名单校验（D10）；批次归属数据库硬化不在本批。 |
| 预计提交 | 2 笔：`docs(p3-3a)` 本理解+短规格+台账；`feat(p3-3a) 042 ...` 迁移/契约/API/测试（t2 另起 Web 提交）。 |
| 验证 | 042 up/再迁移/down 守卫；迁移前后库存与流水指纹；批次跨货主/跨商品/不存在/停用拒绝且零写入；`grade` 空=未分级与值；`package_tonne`/`piece_weight` 字段组合（件数=包数、合计=总重量、按包吨不得带件重）；出库计划行创建/编辑保留未提交字段；HTTP 详情返回；库层 CHECK/FK 兜底；`npm run build`。 |

## 2. 字段口径（042）

### 2.1 入库明细行 `inbound_lines`

| 列 | 类型 | 空值 | 说明 |
|---|---|---|---|
| `batch_id` | `CHAR(36)` | NULL | 批次 UUID（**可选维度**，空=未分批）；FK → `product_batches(id)` `ON DELETE RESTRICT`；按件重不强制批次 |
| `batch_no_snapshot` | `VARCHAR(64)` | NULL | 保存单据时的批号快照；批次改批号不回写 |
| `grade` | `VARCHAR(32)` | NULL | 等级；NULL=未分级（写入时空串归一为 NULL），**有等级必须有 `batch_id`（无批号=无等级，库层 CHECK）**，不做白名单 |
| `measure_mode` | `VARCHAR(20)` | NOT NULL DEFAULT `package_tonne` | 值域 `package_tonne`/`piece_weight`（CHECK） |
| `piece_weights_json` | `JSON` | NULL | 仅按件重行：整数克数组，元素 100 的整数倍；按包/吨行为 NULL |

### 2.2 出库明细行 `outbound_lines`

`batch_id`、`batch_no_snapshot`、`grade`、`measure_mode` 同上；**不存** `piece_weights_json`（出库实发件重来自发货桶行，属 P3-3b/P4）。

### 2.3 存量回填

- 全部存量行 `measure_mode='package_tonne'`（先加可空列 → `UPDATE ... WHERE measure_mode IS NULL` → `MODIFY ... NOT NULL DEFAULT`，回填可审计）；
- `batch_id`/`batch_no_snapshot`/`grade`/`piece_weights_json` 保持 NULL；库存、流水、单据数量与金额不变。

### 2.4 为什么不是复合外键

`product_batches` 的身份是 `(owner_code, product_id, batch_no)`，但单据行上只有 `product_code`，没有 `owner_code`/`product_id`。因此**042 行上无法表达**指向 `(owner, product)` 的复合外键；本批（B 收口）库层只做 `FK(batch_id)` 兜底「批次存在」，货主+商品一致性由服务端校验，并用 `scripts/sql/verify-line-batch-grade.sql` **第 10 组**把「批次不存在/行商品不能唯一定位/批次与行商品不符/批次与单头货主不符」四类异常在入库/出库两表分别计数固定为 0（含逐行清单）。**A（行 `product_id` + 复合 FK + 行商品/单头货主一致 + 有批次行 `product_id` 非空）不在 042，是 P3-3b 前置；A 的完成时点 = P3-3b 使用件重库存之前**（先补 A，再启用按件重库存/桶层）。批次归属的数据库硬化不在本批扩展（2026-12-02 架构冻结）。**2026-12-02 补充：A 已由 P3-3b0 的 044 写出（行 `owner_code`/`product_id` + 复合外键 + CHECK；044 已随 P3-3b0 合并 master `f3523b1`，staged、未注册、未应用，见 [P3_3B_SPEC.md](P3_3B_SPEC.md)），042 的字段语义不变。**

### 2.5 NULL 语义（042 冻结）

- 层级 = 商品/型号 → 批号 → 等级。`batch_id` 为 NULL = 未配置批次（未分批）；**`grade` 为 NULL = 未分级；`batch_id` 为 NULL 时 `grade` 必须为 NULL**（无批号=无等级；库层 CHECK `batch_id IS NOT NULL OR grade IS NULL`），不是缺失错误，不阻塞保存；不加 `batch_status`/`grade_status` 之类的状态列。
- 042 不引用尚不存在的「货主维度配置/字段模板/配置版本化」；只有货主把某维度显式配置为**必填**时才禁止 NULL，**目前没有任何必填维度配置**，因此本批不对可选维度报错（但等级依附批次是结构与规则约束，不是「必填配置」）。
- `measure_mode` 仍非 NULL（每行必须有一个计量口径，省略按 `package_tonne`）。

## 3. 校验口径

### 3.1 批次（可选维度）

- 批次是可空维度：`batch_id` 空 = 未分批，不阻塞保存（不同货主维度不同，有的没有批号）；
- 有批次时必须存在（否则 422 `LINE_BATCH_NOT_FOUND`）；
- 行商品必须能**唯一定位**到一条未删除商品（0/多条均 422 `LINE_PRODUCT_NOT_UNIQUE`，不猜、不跳过归属校验）；
- `product_batches.owner_code` 必须等于单据头货主（422 `LINE_BATCH_OWNER_MISMATCH`）；
- `product_batches.product_id` 必须等于该行商品 `master_products.id`（422 `LINE_BATCH_PRODUCT_MISMATCH`）；
- 新建单据/新选批次时批次必须启用（422 `LINE_BATCH_INACTIVE`）；编辑未改批次时不重新校验启用状态（批次停用后仍可改备注）；
- 批号只由服务端按 `batch_id` 回填快照，客户端不得直写 `batchNo`（防伪造）；
- 归属校验与写行在**同一事务**；四类异常（批次不存在/行商品不能唯一定位/批次与行商品不符/批次与单头货主不符）由 `scripts/sql/verify-line-batch-grade.sql` §10 在入库/出库两表分别计数并保留逐行清单，异常不得用「清 NULL」掩盖。

### 3.2 等级（依附批次）

- **层级 = 商品/型号 → 批号 → 等级**：等级挂在批号下，不是与批号并列的独立维度；**有等级必须有 `batch_id`，`batch_id` 为空时 `grade` 必须为空**（无批号=无等级，库层 CHECK 兜底）。
- 有批次时等级仍可空（未分级）；同一批次下可有多个等级。
- `grade` 自由文本 ≤32 字符，trim 后空串=未分级（NULL）；**不建等级主数据、不做白名单**（D10）；
- 「建议来源」= 契约常量 `batchGradeSuggestions`（优等品/一等品/合格品/等外/协议品），**P3-3a 仅这五个常量候选**；该货主历史使用值候选**后置**（不在本批），服务端不校验来源；
- Web 交互顺序 = 先选批号再选该批号下等级：未选批次时等级禁用；切换/清空批次时清空等级；
- 不因等级/质量阻止出库（D10）。

### 3.3 计量模式与件重（100 克）

- 按行选择；同一单可混用；契约 `measureMode` 省略时按 `package_tonne`（每行总要有计量口径，保留必填）。
- `package_tonne`：`packages` 包数 + `weightGrams` 总吨数照旧；不得提交件重明细（422 `LINE_MEASURE_INVALID`）。
- `piece_weight`：批次可选（未分批也可按件重，仅在有 `batchId` 时校验归属/启用；**无批次时不得填等级**）；入库行必须提交件重明细，且 `件数 = packages`、`Σ件重 = weightGrams`（否则 422 `LINE_MEASURE_INVALID`，`data.issues` 带全部原因）；
- **件重是具体单件重量，逐个列出，不做重量区间/档位**：有几种重量就列几种（如 305.5kg、306.0kg 各若干件），`pieceWeightsGrams` 是逐件的精确克数数组；选择顺序是「产品名称/规格 → 批号（如有） → 等级（如有） → 该组合下的具体件重」，有包装条码时扫码解析产品/批次/等级/件重，无条码时先按产品信息定位再选具体件重（交互归 t2，P3-3b 桶层也必须按**完全相等的单件重量**归组，不得按范围切桶或做档位）；
- 件重元素：正整数克、100 的整数倍、单件 ≤ 2,000 kg、单行 ≤ 10,000 件（契约层 422 `VALIDATION_ERROR`）；
- 出库计划行不存件重明细；实发件重/件数属 P3-3b/P4。

### 3.4 库存口径（本批不变）

确认入库仍把行 `packages`/`weight_tonnes` 写入聚合层 `stock` 与 `stock_journal`；`piece_weight` 行在 P3-3a 同样只入聚合层（桶层 P3-3b 才建）。`stock`/`stock_journal` 不新增批次/等级/层列，聚合差为 0。

## 4. API 契约

- 入库 `POST /inbound`：行新增可选 `measureMode`、`batchId`、`grade`、`pieceWeightsGrams`；响应行新增 `measureMode`、`batchId`、`batchNo`、`grade`、`pieceWeightsGrams`。**`grade` 非空必须同时有 `batchId`**，否则 422 `LINE_GRADE_REQUIRES_BATCH`；批次可空、件重可无批次。
- 出库 `POST /outbound`、`PATCH /outbound/:id`：行新增可选 `measureMode`、`batchId`、`grade`；详情行返回 `measureMode`/`batchId`/`batchNo`/`grade`。编辑未提交的计量字段保持原值；只有切换批次时才重新校验批次归属与启用状态。**清空批次时若仍保留等级 → 422 `LINE_GRADE_REQUIRES_BATCH`（整笔零写入）；须同时清空等级。**
- 编辑完整明细（无 `id`）格式**换商品**：422 `LINE_PRODUCT_NOT_EDITABLE`（文案固定「出库计划保存后不能更换明细商品」，不得提示删除后重加——删行本身是 409）；**删行/改计划数量**仍 409 `PLAN_LINES_IMMUTABLE`；`id` 格式严格对象不携带 `productCode`，传了按契约 422；两类失败均零写入（同事务）。
- 错误码（422，中文消息）：`LINE_BATCH_NOT_FOUND`、`LINE_BATCH_OWNER_MISMATCH`、`LINE_BATCH_PRODUCT_MISMATCH`、`LINE_BATCH_INACTIVE`、`LINE_GRADE_REQUIRES_BATCH`、`LINE_PRODUCT_NOT_UNIQUE`、`LINE_PRODUCT_NOT_EDITABLE`、`LINE_MEASURE_INVALID`（`data.issues` 数组）。软删/停用商品在 HTTP 建单路径会先被主数据校验拦为 **409 `MASTER_DATA_INACTIVE`**（零写入）；`LINE_PRODUCT_NOT_UNIQUE` 是函数/服务层批次校验的结果，两层不混写。
- 幂等：新字段进入幂等命令载荷与结果，重建同 key 返回同单据。

## 5. 迁移与回退

- `042_line_batch_grade`：up 加列/回填/CHECK/索引/FK；**等级依附批次 CHECK**：`inbound_line_grade_batch_chk`/`outbound_line_grade_batch_chk` = `batch_id IS NOT NULL OR grade IS NULL`；down 按 FK → 索引 → CHECK → 列回退（两个 CHECK 一并删除）；
- down 守卫（`migrate.ts`）：任一行 `batch_id`/`grade` 非空、`measure_mode<>'package_tonne'` 或入库行件重明细非空 → 拒绝回退并保留结构（业务证据不随迁移删除；**包含 grade**）；
- 验收 SQL：`scripts/sql/verify-line-batch-grade.sql`（结构/约束/回填/批次归属与等级依附/模式组合/件重值域与合计/库存流水对照/分布信息项）；§4 包含 `grade` 有值但 `batch_id` 为空的计数（两表分别 0）。
- **042 已合并 master（merge `3ace2b1`；docs merge `679b014`，origin/master 同步）**；预览克隆 `maozhi_preview_ee33f6c8441a55c0` **已应用 042**，库存指纹 127 行/4637 包/1393.1562 吨未变；开发样本库 `maozhi_dev_sample` 未应用（升级需单独立项）。

## 6. 测试

- `apps/api/tests/line-batch-grade.test.ts`：入库行落库与快照、幂等、**等级依附批次四组合（无批号无等级允许、无批号有等级 422、有批号无等级允许、有批号有等级允许）**、编辑清空批次需同时清空等级（否则 422 零写入）、跨货主/跨商品/不存在/停用拒绝零写入、件重口径 4 类拒绝、确认只写聚合层且无批次列、出库创建/编辑与再校验、HTTP 详情与 422。
- `apps/api/tests/line-batch-grade-migration.test.ts`：042 空库 up/down/up 结构一致、存量回填与指纹不变、down 守卫、库层 CHECK（含等级依附批次）与 FK 兜底。
- `tests/e2e/line-batch-grade.spec.ts`：未选批次时等级禁用、选择后可用、切换批次清空等级；入库按件重、出库新建/编辑与详情回显。
- 既有「最新迁移计数」测试（custom-fields/index/values、inventory-effective-date）与 `product-batches` 边界断言按 042 顺延/更新，只补一次 down、不放宽断言。

## 7. 不做（再次声明）

件重桶层与按桶扣减（P3-3b）、`stock_aggregate`（P3-1）、出库实发按桶（P4）、端侧、P2-6、等级主数据/质量状态机、件级追溯、Web 页面（t2）。**A（行 `product_id` + 复合 FK + 行商品/单头货主一致 + 有批次行 `product_id` 非空）不在 042，是 P3-3b 前置（P3A-12）**；042 按 B 收口（服务端归属校验 + 验收 SQL 四类异常 0 + 同事务写行）。**P3-3b 桶键按「型号 + 批号 + 等级 + 具体件重」，无批号即无等级（不存在无批次的等级桶）。**

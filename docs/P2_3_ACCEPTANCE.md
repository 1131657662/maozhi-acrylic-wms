# P2-3 实现验收记录（P2_3_ACCEPTANCE）

> 状态：**实现完成，待独立验证、评审与合并；未合并 master**。分支 `codex/multi-owner-p2-3`（起点 `master@8ca5356`）。
> 规格：[P2_SPEC.md](P2_SPEC.md) §3.4/§4.2 C/§5、[MASTER_DATA_SPEC.md](MASTER_DATA_SPEC.md) §14.4/§14.5、[MULTI_OWNER_SPEC.md](MULTI_OWNER_SPEC.md) §12/§20.4；实现口径登记在 [DECISION_LOG.md](DECISION_LOG.md)「多货主 P2-3 实现批」。
> 口径优先级：`AGENTS.md` → `DOMAIN_RULES.md` → `MULTI_OWNER_SPEC.md` → `P2_SPEC.md` / `MASTER_DATA_SPEC.md` → 本记录。

## 1. 本批理解（开工前结论）

- **只做字段定义底座**：036 建 `custom_field_defs`（7 类固定对象、`field_key`、标签、类型、单位、小数位、必填、可搜索、可导出、下拉选项、排序、启停、说明；`UNIQUE(object_type,field_key)`；CHECK；down 守卫）；契约与 `GET/POST /master/custom-fields`、`GET/PATCH /master/custom-fields/:id`；基础资料第 7 页签 `?tab=custom-fields`（列表/筛选/抽屉/启停）。
- **必须守住**：对象类型/字段键/数据类型创建后不可改（显式改值 422）；下拉至少 1 项；单位/小数位只在数字字段（数字小数位 0–6、默认 0）；同对象字段键唯一；停用不删除、历史定义仍可读；不写字段值、不建 `custom_field_index`、不做动态表单；不新增侧栏与路由；不写样本库；不合并 master。
- **明确不做**：P2-4 动态表单/`custom_fields` 落库、P2-5 `custom_field_index`/可搜索筛选/回填/字段值导出、客户/仓库/车辆/联系人对象、按货主字段集、字段清单导出与打印；P2-3 只占迁移 **036**（P2-4 037、P2-5 038）。

## 2. 交付清单

| # | 内容 | 主要文件 |
|---:|---|---|
| 1 | **迁移 036**：`custom_field_defs` 16 列；`UNIQUE(object_type,field_key)`；`custom_field_list(object_type,active,sort_order)`；7 项 CHECK（对象/字段键/数据类型/数字元数据/单位/下拉/布尔标志）；down；`guardedTables` 回退守卫 | `apps/api/migrations/036_custom_field_defs.{up,down}.sql`、`apps/api/src/db/migrate.ts` |
| 2 | **验收 SQL**：结构/唯一键/索引/CHECK、重复键与非法元数据 0、无索引表/无对象 `custom_fields` 列、库存与单据计数 | `scripts/sql/verify-custom-field-defs.sql` |
| 3 | **契约**：7 类对象与 5 类数据类型枚举、中文标签、`customFieldItemSchema`/`Page`/`ListQuery`/`create`/`update`、字段键正则与选项/排序常量；审计动作 `custom-field.create/update` 与对象名 | `packages/contracts/src/custom-fields.ts`、`packages/contracts/src/{index,audit-registry}.ts`、`apps/api/src/features/audit/changes.ts` |
| 4 | **API**：`GET/POST /master/custom-fields`、`GET/PATCH /master/custom-fields/:id`（列表筛选对象类型/数据类型/状态/标签或字段键；建档唯一 422；编辑身份只读 422；停用不删除；无 DELETE）；错误码 `CUSTOM_FIELD_EXISTS`/`CUSTOM_FIELD_OBJECT_IMMUTABLE`/`CUSTOM_FIELD_KEY_IMMUTABLE`/`CUSTOM_FIELD_TYPE_IMMUTABLE`/`CUSTOM_FIELD_NUMBER_META_ONLY`/`CUSTOM_FIELD_OPTIONS_REQUIRED`/`CUSTOM_FIELD_OPTIONS_ONLY_SELECT`/`CUSTOM_FIELD_OPTION_DUPLICATE`/`CUSTOM_FIELD_OPTION_REQUIRED`/`CUSTOM_FIELD_NOT_FOUND`；**不写对象表/值/索引** | `apps/api/src/features/custom-fields/{read,service,router,openapi}.ts`、`apps/api/src/features/master-data/{router,openapi}.ts` |
| 5 | **Web**：基础资料第 7 页签「字段配置」，`?tab=` 记录页签（默认商品不写参），`?tab=custom-fields` 直达；列表 13 列（对象类型/标签/字段键/数据类型/单位/小数位/必填/可搜索/可导出/排序/状态/更新时间/操作）；筛选（对象类型/数据类型/状态/关键字）；抽屉（身份三件套编辑只读、数字才显示单位/小数位、下拉才有选项且至少 1 项、启停、排序、说明）；停用二次确认；空态；不新增侧栏/路由 | `apps/web/src/features/master-data/page.tsx`、`apps/web/src/features/master-data/custom-fields/{copy,use-custom-fields,custom-field-table,custom-field-editor}.ts(x)`、`apps/web/src/features/master-data/copy.ts` |
| 6 | **契约文档**：`npm run openapi` 重新生成（`/master` 与 `/master-data` 两个前缀各 4 条） | `docs/api/openapi.json`、`docs/api/ENDPOINTS.md` |
| 7 | **测试**：API 4 例（036 up/down/再迁移与库存计数、7 类建档与语义校验、编辑只读/停用不删除、列表筛选与排序）；E2E 2 例（第 7 页签直达/建字段/重复键/编辑只读/停用与双宽、7 类对象各 1 个字段与无侧栏入口） | `apps/api/tests/custom-fields.test.ts`、`tests/e2e/custom-fields.spec.ts` |

## 3. 036 与接口口径（本批定稿）

- **表**：`id CHAR(36) PK DEFAULT (UUID())`、`object_type VARCHAR(32)`、`field_key VARCHAR(40)`、`label VARCHAR(20)`、`data_type VARCHAR(16)`、`unit VARCHAR(16) NULL`、`decimal_places TINYINT UNSIGNED NULL`、`required/searchable/exportable/active TINYINT(1)`、`options_json JSON NULL`、`sort_order INT`、`description VARCHAR(200) NULL`、`created_at/updated_at DATETIME(3)`。
- **身份**：`UNIQUE(object_type,field_key)`；字段键创建后仍占用（停用后不能以同键重建）；不同对象可同名。
- **CHECK**：7 类对象、字段键正则、5 类数据类型、数字小数位 0–6、非数字单位/小数位为空、下拉至少 1 项且非下拉无选项、四个布尔 0/1。
- **接口**：契约回 `options: string[]`（下拉选项），内部 `options_json` 不出接口；非下拉为 `[]`。字段键重复 422 文案为「该对象下已存在相同键名」，避免全站文案把「字段」替换为「填写内容」（`P2_SPEC` §3.4 同步）。
- **边界**：不建 `custom_field_index`、不给 7 类对象表加 `custom_fields`、不写任何单据/库存/流水；`searchable`/`exportable` 本批只保存标记，索引/筛选/导出与回填属 P2-5。
- **回退**：`custom_field_defs` 有定义时 `migrateDown` 拒绝（`guardedTables`）；空表 down 只删本表，035 及更早迁移仍可回退。
- **页签**：第 7 页签用 `?tab=`；切到其他页签时清掉 `view/productId`，避免返回商品页签落到旧批次过滤；默认商品页签不写 `tab`。

## 4. 验证证据（本批自测）

| 项目 | 命令 | 结果 |
|---|---|---|
| 类型检查/构建 | `npm run build` | **exit 0**（严格 typecheck + Umi 生产构建） |
| API/迁移测试 | `npx tsx --test apps/api/tests/custom-fields.test.ts` | **4/4 pass**（036 列/唯一键/7 CHECK/无索引表与值列/库存计数不变/有数据拒绝 down/空表 down+再 up；7 类建档；身份只读与停用不删除；筛选/排序/分页） |
| 批次回归（036 成为最新迁移） | `npx tsx --test apps/api/tests/product-batches.test.ts` | **5/5 pass**（只改测试顺序：先 `rewindTo('035_product_batches')` 再验 035 down，不改产品逻辑） |
| 迁移验收 SQL | `scripts/sql/verify-custom-field-defs.sql`（独立临时库，含 1 个数字字段与 1 个下拉字段） | 9 条语句全部执行；`field_columns=16`、唯一键 `object_type,field_key`、7 CHECK、完整性 8 项全 **0**、`custom_field_index_table=0`、`custom_fields_columns=0` |
| 自定义字段 E2E | `npx playwright test tests/e2e/custom-fields.spec.ts` | **2/2 pass**（`?tab=custom-fields` 直达、无侧栏项、建字段、重复键 422、编辑身份只读、停用/启用、筛选/空态、1440/1280 无整页横向滚动；7 类对象各 1 个字段、数字单位/小数位、页签 query 往返） |
| 受影响 E2E | `npx playwright test tests/e2e/custom-fields.spec.ts tests/e2e/product-batches.spec.ts tests/e2e/master-numbering.spec.ts tests/e2e/boundary.spec.ts tests/e2e/product-code-hidden.spec.ts tests/e2e/master-b6a.spec.ts tests/e2e/owner-filter.spec.ts tests/e2e/master-first-page.spec.ts tests/e2e/master-search.spec.ts tests/e2e/master-search-error.spec.ts tests/e2e/master-search-vehicle.spec.ts` | **37/37 pass（4.4m）**：新页签、基础资料六页签/分页/搜索、商品 UUID 隐藏、批次子视图、货主页签均未回归 |

- 截图：`.local/evidence/p2-3/custom-fields-1440.png`、`custom-fields-1280.png`（不入 Git）。
- 日志：`.local/evidence/p2-3/`（API/E2E/build/验收 SQL 日志，不入 Git）。
- **未写开发样本库** `maozhi_dev_sample`；迁移与 E2E 全部使用独立临时库。

## 5. 证据边界

- **代码完成**：是（分支 `codex/multi-owner-p2-3`，未合并 master）。
- **构建通过**：是（`npm run build` exit 0）。
- **本地库演练**：是（036 up/down/再迁移、旧迁移 down 守卫、验收 SQL 均在独立临时库执行）。
- **浏览器验收**：是（本地临时库 + Playwright；1440/1280 截图）；**不等于**实体设备/生产验收。
- **完整 `npm run test` / 完整 `npm run test:e2e`**：本批未跑（按测试分层留给合并前门禁；本批已跑定向 API 测试、构建与受影响 E2E）。

## 6. 未做与后续

- **未做**：P2-4 动态表单与 `custom_fields` 落库、P2-5 `custom_field_index`/可搜索筛选/回填/字段值导出、客户/仓库/车辆/联系人对象、按货主字段集、打印；不写样本库、不合并 master。
- **字段清单导出**：`P2_SPEC` §3.4 提到「导出字段清单」，但本批派发合同 Web 范围是「列表/筛选/抽屉/启停」；本批不新增导出 API，建议随 P2-5 的导出能力一起落地，避免在 P2-3 引入一次性导出通道。
- **可搜索回填**：本批只保存 `searchable` 标记并在抽屉中说明「索引与筛选在后续批次启用」，不写索引、不显示回填进度；C13 验收归 P2-5。

## 7. 修订记录

- 2026-11-30：新建本记录（P2-3 实现批自测收尾）。分支 `codex/multi-owner-p2-3`（起点 `master@8ca5356`）；未合并 master。

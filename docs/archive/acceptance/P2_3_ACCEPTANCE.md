# P2-3 实现验收记录（P2_3_ACCEPTANCE）

> 状态：**已按用户授权以 `--no-ff` 合并 master：merge `e9b1152`，代码 HEAD `d651b5f`、收尾 `1df00e2`，origin/master 同步 `e9b1152`**。t5 关闭 t2 F1–F5，t7 关闭 t3 T3-1/T3-4，t9 最终评审 pass；t4 收口完成。分支原 `codex/multi-owner-p2-3`（起点 `master@8ca5356`），合并后收尾在 `codex/p2-3-closeout`（仅 docs/.dsh）。
> 规格：[P2_SPEC.md](../../P2_SPEC.md) §3.4/§4.2 C/§5、[MASTER_DATA_SPEC.md](../../MASTER_DATA_SPEC.md) §14.4/§14.5、[MULTI_OWNER_SPEC.md](../../MULTI_OWNER_SPEC.md) §12/§20.4；实现口径登记在 [DECISION_LOG.md](../../DECISION_LOG.md)「多货主 P2-3 实现批」。
> 口径优先级：`AGENTS.md` → `DOMAIN_RULES.md` → `MULTI_OWNER_SPEC.md` → `P2_SPEC.md` / `MASTER_DATA_SPEC.md` → 本记录。

## 1. 本批理解（开工前结论）

- **只做字段定义底座**：036 建 `custom_field_defs`（7 类固定对象、`field_key`、标签、类型、单位、小数位、必填、可搜索、可导出、下拉选项、排序、启停、说明；`UNIQUE(object_type,field_key)`；CHECK；down 守卫）；契约与 `GET/POST /master/custom-fields`、`GET/PATCH /master/custom-fields/:id`；基础资料第 7 页签 `?tab=custom-fields`（列表/筛选/抽屉/启停）。
- **必须守住**：对象类型/字段键/数据类型创建后不可改（显式改值 422）；下拉至少 1 项；单位/小数位只在数字字段（数字小数位 0–6、默认 0）；同对象字段键唯一；停用不删除、历史定义仍可读；不写字段值、不建 `custom_field_index`、不做动态表单；不新增侧栏与路由；不写样本库；实现批不自行合并 master（最终按用户授权 merge `e9b1152`）。
- **明确不做**：P2-4 动态表单/`custom_fields` 落库、P2-5 `custom_field_index`/可搜索筛选/回填/字段值导出、客户/仓库/车辆/联系人对象、按货主字段集、打印；P2-3 只占迁移 **036**（P2-4 037、P2-5 038）。字段**定义清单**导出已在本批实现（t5/t7），不属不做项。

## 2. 交付清单

| # | 内容 | 主要文件 |
|---:|---|---|
| 1 | **迁移 036**：`custom_field_defs` 16 列；`UNIQUE(object_type,field_key)`；`custom_field_list(object_type,active,sort_order)`；7 项 CHECK（对象/字段键/数据类型/数字元数据/单位/下拉/布尔标志；**数字字段 `decimal_places` 必须非空 0–6，非数字必须 NULL**）；down；`guardedTables` 回退守卫 | `apps/api/migrations/036_custom_field_defs.{up,down}.sql`、`apps/api/src/db/migrate.ts` |
| 2 | **验收 SQL**：结构/唯一键/索引/CHECK、重复键与非法元数据 0、无索引表/无对象 `custom_fields` 列、库存与单据计数 | `scripts/sql/verify-custom-field-defs.sql` |
| 3 | **契约**：7 类对象与 5 类数据类型枚举、中文标签、`customFieldItemSchema`/`Page`/`ListQuery`/`create`/`update`、字段键正则与选项/排序常量；审计动作 `custom-field.create/update` 与对象名 | `packages/contracts/src/custom-fields.ts`、`packages/contracts/src/{index,audit-registry}.ts`、`apps/api/src/features/audit/changes.ts` |
| 4 | **API**：`GET/POST /master/custom-fields`、`GET/PATCH /master/custom-fields/:id`（列表筛选对象类型/数据类型/状态/标签或字段键；建档唯一 422；编辑身份只读 422；停用不删除；无 DELETE）；**`GET /master/custom-fields/export` 导出字段清单 CSV**（与列表筛选一致，中文表头/标签，不含 UUID/字段键）；错误码 `CUSTOM_FIELD_EXISTS`/`CUSTOM_FIELD_OBJECT_IMMUTABLE`/`CUSTOM_FIELD_KEY_IMMUTABLE`/`CUSTOM_FIELD_TYPE_IMMUTABLE`/`CUSTOM_FIELD_NUMBER_META_ONLY`/`CUSTOM_FIELD_OPTIONS_REQUIRED`/`CUSTOM_FIELD_OPTIONS_ONLY_SELECT`/`CUSTOM_FIELD_OPTION_DUPLICATE`/`CUSTOM_FIELD_OPTION_REQUIRED`/`CUSTOM_FIELD_NOT_FOUND`；**不写对象表/值/索引** | `apps/api/src/features/custom-fields/{read,service,router,openapi,export}.ts`、`apps/api/src/features/master-data/{router,openapi}.ts` |
| 5 | **Web**：基础资料第 7 页签「字段配置」，`?tab=` 记录页签（默认商品不写参），`?tab=custom-fields` 直达；列表 13 列（对象类型/标签/字段键/数据类型/单位/小数位/必填/可搜索/可导出/排序/状态/更新时间/操作）；筛选（对象类型/数据类型/状态/关键字）；**「导出字段清单」按钮按当前筛选下载 CSV**；抽屉（身份三件套编辑只读、数字才显示单位/小数位、下拉才有选项且至少 1 项、启停、排序、说明）；停用二次确认；空态；不新增侧栏/路由 | `apps/web/src/features/master-data/page.tsx`、`apps/web/src/features/master-data/custom-fields/{copy,use-custom-fields,use-custom-field-export,custom-field-table,custom-field-editor}.ts(x)`、`apps/web/src/features/master-data/copy.ts` |
| 6 | **契约文档**：`npm run openapi` 重新生成（`/master` 与 `/master-data` 两个前缀各 5 条，含 export） | `docs/api/openapi.json`、`docs/api/ENDPOINTS.md` |
| 7 | **测试**：API 5 例（036 up/down/再迁移与库存计数、7 类建档与语义校验、编辑只读/停用不删除、列表筛选与排序、导出字段清单）；E2E 2 例（第 7 页签直达/建字段/重复键/编辑只读/停用/导出下载与双宽、7 类对象各 1 个字段与无侧栏入口） | `apps/api/tests/custom-fields.test.ts`、`tests/e2e/custom-fields.spec.ts` |

## 3. 036 与接口口径（本批定稿）

- **表**：`id CHAR(36) PK DEFAULT (UUID())`、`object_type VARCHAR(32)`、`field_key VARCHAR(40)`、`label VARCHAR(20)`、`data_type VARCHAR(16)`、`unit VARCHAR(16) NULL`、`decimal_places TINYINT UNSIGNED NULL`、`required/searchable/exportable/active TINYINT(1)`、`options_json JSON NULL`、`sort_order INT`、`description VARCHAR(200) NULL`、`created_at/updated_at DATETIME(3)`。
- **身份**：`UNIQUE(object_type,field_key)`；字段键创建后仍占用（停用后不能以同键重建）；不同对象可同名。
- **CHECK**：7 类对象、字段键正则、5 类数据类型、数字小数位非空 0–6、非数字单位/小数位为空、下拉至少 1 项且非下拉无选项、四个布尔 0/1。
- **接口**：契约回 `options: string[]`（下拉选项），内部 `options_json` 不出接口；非下拉为 `[]`。字段键重复 422 文案为「该对象下已存在相同键名」，避免全站文案把「字段」替换为「填写内容」（`P2_SPEC` §3.4 同步）。
- **导出字段清单**：`GET /master/custom-fields/export?objectType&dataType&status&keyword` 返回 UTF-8 BOM 的 `text/csv`，表头 12 列（对象类型/字段标签/数据类型/单位/小数位/必填/可搜索/可导出/下拉选项/排序/状态/说明），只回中文标签与业务值，不含 UUID/`field_key`；空值「—」，含逗号/引号/换行的字段按 CSV 规则转义。Web 工具栏「导出字段清单」按当前筛选下载；不生成导出任务、不写审计。
- **边界**：不建 `custom_field_index`、不给 7 类对象表加 `custom_fields`、不写任何单据/库存/流水；`searchable` 本批只保存标记（索引/筛选/回填属 P2-5）；`exportable` 只作为后续字段值导出的勾选标记（字段值导出归 P2-5）；字段**定义清单**导出已在本批实现。
- **回退**：`custom_field_defs` 有定义时 `migrateDown` 拒绝（`guardedTables`）；空表 down 只删本表，035 及更早迁移仍可回退。
- **页签**：第 7 页签用 `?tab=`；切到其他页签时清掉 `view/productId`，避免返回商品页签落到旧批次过滤；默认商品页签不写 `tab`。

## 4. 验证证据（本批自测）

| 项目 | 命令 | 结果 |
|---|---|---|
| 类型检查/构建 | `npm run build` | **exit 0**（严格 typecheck + Umi 生产构建） |
| API/迁移测试 | `npx tsx --test apps/api/tests/custom-fields.test.ts` | **6/6 pass**（036 列/唯一键/7 CHECK/数字 NULL 拒绝/无索引表与值列/库存计数不变/有数据拒绝 down/空表 down+再 up；7 类建档；身份只读与停用不删除；筛选/排序/分页；导出 CSV 与筛选/转义；`= + - @` 公式注入前缀） |
| 批次回归（036 成为最新迁移） | `npx tsx --test apps/api/tests/product-batches.test.ts` | **5/5 pass**（只改测试顺序：先 `rewindTo('035_product_batches')` 再验 035 down，不改产品逻辑） |
| 迁移验收 SQL | `scripts/sql/verify-custom-field-defs.sql`（独立临时库，含 1 个数字字段与 1 个下拉字段） | 9 条语句全部执行；`field_columns=16`、唯一键 `object_type,field_key`、7 CHECK、完整性 8 项全 **0**、`custom_field_index_table=0`、`custom_fields_columns=0`；`invalid_number_meta` 已覆盖数字 `decimal_places IS NULL` |
| 自定义字段 E2E | `npx playwright test tests/e2e/custom-fields.spec.ts` | **2/2 pass**（`?tab=custom-fields` 直达、无侧栏项、建字段、重复键 422、编辑身份只读、停用/启用、筛选/空态、导出下载 CSV 无 UUID/字段键、`'=E2E`/`'@cmd` 公式前缀、1440/1280 无整页横向滚动；7 类对象各 1 个字段、数字单位/小数位、页签 query 往返） |
| 项目全量测试 | `npm run test` | **737/737 pass，exit 0（25m34s）**（API + 小程序 + 设计 token 检查；含 custom-fields 6 例与批次回归；t4 收口复跑） |
| 完整 E2E（t4 门禁） | `npm run test:e2e`（主套件 + 目录套件） | **主套件 381 passed（44.6m）+ 目录套件 20 passed（4.7m），exit 0**；含 `web-ux-b-copy` master 用例，日志 `.local/evidence/p2-3/full-e2e-t4-final.log` |
| 受影响 E2E | `npx playwright test tests/e2e/custom-fields.spec.ts tests/e2e/product-batches.spec.ts tests/e2e/master-numbering.spec.ts tests/e2e/boundary.spec.ts tests/e2e/product-code-hidden.spec.ts tests/e2e/master-b6a.spec.ts tests/e2e/owner-filter.spec.ts tests/e2e/master-first-page.spec.ts tests/e2e/master-search.spec.ts tests/e2e/master-search-error.spec.ts tests/e2e/master-search-vehicle.spec.ts` | **37/37 pass（4.4m）**：新页签、基础资料六页签/分页/搜索、商品 UUID 隐藏、批次子视图、货主页签均未回归 |

- 截图：`.local/evidence/p2-3/custom-fields-1440.png`、`custom-fields-1280.png`（不入 Git）。
- 日志：`.local/evidence/p2-3/`（API/E2E/build/验收 SQL 日志，不入 Git）。
- **未写开发样本库** `maozhi_dev_sample`；迁移与 E2E 全部使用独立临时库。

## 5. 证据边界

- **代码完成**：是（已合并 master：merge `e9b1152`，代码 HEAD `d651b5f`、收尾 `1df00e2`，origin/master 同步 `e9b1152`）。
- **构建通过**：是（`npm run build` exit 0）。
- **本地库演练**：是（036 up/down/再迁移、旧迁移 down 守卫、验收 SQL 均在独立临时库执行）。
- **浏览器验收**：是（本地临时库 + Playwright；1440/1280 截图）；**不等于**实体设备/生产验收。
- **完整 `npm run test` / 完整 `npm run test:e2e`**：**完整 `npm run test` 已跑，737/737 pass（exit 0，25m34s）**；**完整 `npm run test:e2e` 已跑，主套件 381 passed + 目录套件 20 passed，exit 0**（首次主套件 380 passed + 1 failed 为新增页签「字段配置」命中旧文案禁词，修正测试扫描后重跑全绿）；均为 t4 收口门禁。

## 6. 未做与后续

- **未做**：P2-4 动态表单与 `custom_fields` 落库、P2-5 `custom_field_index`/可搜索筛选/回填/字段值导出、客户/仓库/车辆/联系人对象、按货主字段集、打印；不写样本库；实现批不自行合并 master（最终按用户授权 merge `e9b1152`）。
- **可搜索回填**：本批只保存 `searchable` 标记并在抽屉中说明「索引与筛选在后续批次启用」，不写索引、不显示回填进度；C13 验收归 P2-5。
- **导出范围**：P2-3 只导出字段定义清单；字段值的勾选导出与打印仍归 P2-5/B9。

## 7. t5 修复（F1–F5）

| # | 问题 | 修复 | 证据 |
|---|---|---|---|
| F1 | 规格 §3.4 要求「导出字段清单」未实现（medium） | 新增 `GET /master/custom-fields/export`（CSV，随列表筛选，中文表头/标签，无 UUID/`field_key`）与 Web「导出字段清单」按钮；CSV 转义、空值「—」 | API 导出测试断言 12 列表头、筛选、转义、无 UUID/key；E2E 下载断言文件名与内容 |
| F2 | PATCH 审计 `target_kind` 落成 `master` | `auditRoute` 在通用 master 规则前增加 `/master|custom-fields/:id` → `kind: 'custom-field'`；audit 列表对象类型显示「自定义字段」 | 测试断言 create/update `target_kind='custom-field'`，并调用 `/web/lists/audit` 断言对象类型中文 |
| F3 | 审计投影缺 objectType/fieldKey/dataType/options/description；create 摘要出现「未记录→未记录」 | 审计投影在 API 层为 custom-field 动作补五项并映射中文/下拉拼接；`auditChanges` 过滤 before/after 渲染相同的变更 | 测试断言 create 投影含四字段、下拉 create 投影含 options、摘要含「优等品、一等品」且无「未记录→未记录」 |
| F4 | 036 CHECK 对数字字段 `decimal_places=NULL` 放行（MySQL CHECK 对 NULL 视为通过） | `custom_field_decimal_ck` 改为 `decimal_places IS NOT NULL AND BETWEEN 0 AND 6`；验收 SQL 的 `invalid_number_meta` 覆盖 NULL | 迁移测试直接插入数字 + NULL/7 均被 CHECK 拒绝；验收 SQL 执行通过 |
| F5 | 测试标题写「6 项 CHECK」 | 改为「7 项 CHECK」 | 标题已改，断言仍为 7 项；定向 API 5/5、`npm run build` exit 0、`npm run test` 736/736 pass |

## 8. t7 修复（T3-1/T3-4）

| # | 问题 | 修复 | 证据 |
|---|---|---|---|
| T3-1 | CSV 导出未做公式注入防护（阻塞，违反 `WEB_UX_SPEC` §443 与 `csv-writer` 规则） | `custom-fields/export.ts` 的 `csvCell` 对齐 `web-exports/csv-writer`：文本单元格以 `= + - @` 开头时加 `'` 前缀；标签/单位/下拉/说明等文本列全部防护，数字列（小数位/排序）不处理 | API 新增用例覆盖 label/unit/description/options 为 `=1+1`/`+cmd`/`-cmd`/`@cmd`，断言带 `'` 前缀且数字 `-5` 不变；E2E 下载断言 `'=E2E`/`'@cmd` |
| T3-4 | `auditChanges` 的 before≠after 渲染去重全站生效，改变其他动作审计行为 | 去重限定 `actionName.startsWith('custom-field.')`；其他动作恢复原行为 | `audit-query.test.ts` 增加回归：`stocktake.post` 两个不同原始值都渲染「未识别」时仍保留该变更 |

## 9. t4 收口（T3-2/T3-3）

- **T3-2 `.dsh` 过期**：已更新 `.dsh/features/master-data.md`（custom-fields HTTP/导出、7 项 CHECK 含数字 `decimal_places` 非空、导出 CSV/公式防护、审计 target_kind/投影、Web 导出按钮、缺口项）与 `.dsh/overview.md`（P2-3 收口状态/导出）；`.dsh/architecture.md` 的 036 最高迁移描述在 t1 已正确，无需改动。
- **T3-3 036 up.sql 范围例外登记**：t5 为 F4 只改了 `apps/api/migrations/036_custom_field_defs.up.sql` 的一行 CHECK（`decimal_places IS NOT NULL AND BETWEEN 0 AND 6`）；合并前 036 未应用到任何持久库，合并后随 merge `e9b1152` 进入 master；迁移 up/down/再 up 与验收 SQL 均在独立临时库演练通过（036 在 `migrate.ts` 有 checksum 校验，未出现「已变更或中断」），故接受该例外。已在 `AUDIT_FINDINGS` AF-P2-3-4 登记。
- **t4 门禁**：完整 `npm run test` 737/737 pass；完整 `npm run test:e2e` 首次主套件 380 passed + 1 failed（`web-ux-b-copy` 把新增已批准页签「字段配置」命中禁词「字段」），已把该用例扫描限定为剔除「字段配置」页签名（不放开其他开发词），定向 `web-ux-b-copy` 5/5；重跑完整主套件 **381 passed（44.6m）** + 目录套件 **20 passed（4.7m）**，exit 0。t4 收口时不自行合并 master；t10 已按用户授权完成 merge `e9b1152`。

## 10. 修订记录

- 2026-11-30：新建本记录（P2-3 实现批自测收尾）。分支 `codex/multi-owner-p2-3`（起点 `master@8ca5356`）；未合并 master。
- 2026-11-30：t5 修复批关闭 t2 的 F1–F5（导出字段清单、审计 target_kind/投影、036 数字小数位 CHECK、测试标题）；补 API 导出测试与 E2E 下载断言，更新验收 SQL/台账；仍未合并 master。`.dsh` 当轮不在允许路径，未更新（t4 收口补）。
- 2026-11-30：t7 修复批关闭 t3 的 T3-1/T3-4（CSV 公式注入前缀保护、审计 before≠after 去重限定 custom-field）；补 API/E2E 与审计回归，未合并 master。
- 2026-11-30：t9 最终评审 pass；t4 收口修复 `.dsh` 过期描述、验收记录「不做」项与 `.dsh` 声明，登记 036 up.sql 范围例外，并跑完整 test/E2E 门禁；未合并 master。
- 2026-11-30：t10 合并后收尾（`codex/p2-3-closeout`，仅 docs/.dsh）。按用户授权已以 `--no-ff` 合并 master：merge `e9b1152`（parents `8ca5356` + `1df00e2`），代码 HEAD `d651b5f`、收尾 `1df00e2`，origin/master 同步 `e9b1152`；本记录状态、证据边界与 `.dsh` 时点同步。

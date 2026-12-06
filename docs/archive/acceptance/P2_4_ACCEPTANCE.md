# P2-4 实现验收记录（P2_4_ACCEPTANCE）

> 状态：**已按用户授权以 `--no-ff` 合并 master：merge `891cf36`（parents `04a3f72` + `793e936`），代码 HEAD `76ea66a`、收尾 `793e936`，origin/master 同步 `891cf36`**；合并后收尾在 `codex/p2-4-closeout`（仅 docs/.dsh）。分支原 `codex/multi-owner-p2-4`（起点 `master@04a3f72`）；合并内容覆盖用户 docs-only `388ba23`（PRODUCT_MASTER/DECISION_LOG/README/AGENTS）、代码链 `dc622a8`（037 + 契约 + API + 测试）→ `5f8e51f`（Web 动态字段区）→ `969deec`（入库 Web 列表 rowToken 修复）→ `76ea66a`（回退超范围 `.dsh`）与收尾 `793e936`（本记录与台账）。t4 评审 **verdict=pass**，t7 复核 **pass**。
> 规格：[P2_SPEC.md](../../P2_SPEC.md) §3.5/§4.2 D/§4.3、[MASTER_DATA_SPEC.md](../../MASTER_DATA_SPEC.md) §14.4/§14.5、[MULTI_OWNER_SPEC.md](../../MULTI_OWNER_SPEC.md) §12/§20.4；实现口径登记在 [DECISION_LOG.md](../../DECISION_LOG.md)「多货主 P2-4 实现批」。
> 口径优先级：`AGENTS.md` → `DOMAIN_RULES.md` → `MULTI_OWNER_SPEC.md` → `P2_SPEC.md` / `MASTER_DATA_SPEC.md` → 本记录。

## 1. 本批理解（开工前结论）

- **只做字段值链路**：037 为 7 类对象表加 `custom_fields JSON NULL`；服务端按 `custom_field_defs` 的字段定义校验并落库（入库主表/明细、出库主表/明细、商品/批次/货主）；Web 在 7 类表单与详情渲染动态字段（必填、数字单位/小数位、停用历史只读）。
- **必须守住**：字段值不参与库存/流水/数量/状态；不改入库确认、出库扫码/确认/发货、盘点、更正链路；停用字段历史值保留且只读，新表单不提交；未知/停用字段键拒绝；不建 `custom_field_index`、不做可搜索筛选/回填/字段值导出（P2-5）；不新增侧栏与路由；不写样本库 `maozhi_dev_sample`；实现批不自行合并 master。
- **明确不做**：P2-5 索引/可搜索/回填/字段值导出、B9 打印勾选、客户/仓库/车辆/联系人对象、按货主字段集、字段级权限与联动公式。

## 2. 交付清单

| # | 内容 | 主要文件 |
|---:|---|---|
| 1 | **迁移 037**：7 类对象表加 `custom_fields JSON NULL`（`inbound_receipts`/`inbound_lines`/`outbound_orders`/`outbound_lines`/`master_products`/`product_batches`/`master_owners`），默认 NULL；down 删列，任一表有非空值时由 `migrate.ts` 守卫拒绝；`migrate.ts` 登记 037 | `apps/api/migrations/037_custom_fields_values.{up,down}.sql`、`apps/api/src/db/migrate.ts` |
| 2 | **验收 SQL**：7 列结构/可空、无索引表、值必须是 JSON 对象、各对象有值行数与库存/单据计数（只读） | `scripts/sql/verify-custom-fields-values.sql`（P2-3 的 `verify-custom-field-defs.sql` 同步移除已被 037 取代的「无 custom_fields 列」断言） |
| 3 | **契约**：`CustomFieldsValue`（`{fieldKey: 文本/数字/日期/下拉/布尔值}`）、`customFieldsInputSchema`/`customFieldsValueSchema`、共享 `validateCustomFieldValues(definitions, input, previous)`；`inboundReceiptSchema`/`lineSchema`/`orderSchema`/`masterItemSchema`/`batchItemSchema` 增加 `customFields` | `packages/contracts/src/{custom-fields,inbound,outbound-plan,index,master-data,batches}.ts` |
| 4 | **API 校验/存取**：`features/custom-fields/values.ts`（读定义、按定义校验、JSON 列读写）；入库建单（主表+明细）、出库建计划/编辑（主表+明细）、商品/批次/货主建改全部先校验后写 `custom_fields`；非法 422 `CUSTOM_FIELD_VALUE_INVALID`（中文原因、`data.issues` 带字段键） | `apps/api/src/features/custom-fields/values.ts`、`features/inbound/{create,repository}.ts`、`features/outbound/{plans,rows}.ts`、`features/master-data/{service,fields}.ts`、`features/batches/{service,read}.ts` |
| 5 | **Web 动态字段**：共用 `features/custom-fields/*`（表单区/明细行字段/只读小节/停用历史）；入库/出库表单主表与明细行、商品/批次/货主抽屉、出库编辑回填、入库模板复制；详情主表「自定义字段」+ 明细字段（仅列有值行）；无定义或全停用不渲染、表格列结构不变；提交统一清空值（`customFieldPayload`） | `apps/web/src/features/custom-fields/*`、`features/inbound/*`、`features/outbound/{editor,confirm,plan-fields}.tsx`、`features/master-data/{item-editor,product-editor,batches/batch-editor}.tsx` |
| 6 | **读模型与选中导出**：详情与 `/api/v1/inbound` 列表返回 `customFields`；Web 入库列表行**不返回**字段值，`webInboundRowSchema` 显式 `.omit({lines,corrections,customFields})`，保证列表 `rowTokens` 与导出重算同形（t6/t7） | `packages/contracts/src/web-list.ts`、`apps/api/src/features/inbound/repository.ts`、`apps/api/src/features/outbound/rows.ts` |
| 7 | **测试**：API 4 例（037 结构/down 守卫/重迁移、7 类字段可存可读、必填/数字/选项/日期/布尔/未知 key、停用历史值）；E2E 新增 3 例（入库主/明细、出库主/明细、商品/批次/货主抽屉，含 1440/1280 无整页横滚与停用历史只读），P2-3 `custom-fields.spec` 每个用例 afterEach 停用本轮字段定义，修复共享库必填污染 | `apps/api/tests/custom-field-values.test.ts`、`apps/api/tests/{custom-fields,product-batches}.test.ts`、`tests/e2e/custom-field-values.spec.ts`、`tests/e2e/custom-field-helpers.ts`、`tests/e2e/custom-fields.spec.ts`、`tests/e2e/impact-map.json` |
| 8 | **契约文档**：`npm run openapi` 重新生成（新增 `customFields` 输入/响应；Web 入库列表响应不含字段值） | `docs/api/openapi.json` |

## 3. 037 与接口口径（本批定稿）

- **表**：7 类对象表各加一列 `custom_fields JSON NULL`（无 `DEFAULT`，无值存 NULL）；不建索引、不建生成列、不改任何库存/流水/单据状态列；`migrate.ts` 登记 `037_custom_fields_values`，down 前检查 7 张表 `JSON_LENGTH(custom_fields)>0`，有值一律拒绝，空值时可安全回退且可再迁移。
- **存储形态**：`{fieldKey: value}`；文本 trim 后存字符串（上限 500 字符）、数字存 number（按 `decimal_places` 0–6 校验小数位，单位只显示不参与校验）、日期存 `YYYY-MM-DD` 且必须是合法日历日期、下拉存选项原文、布尔存 boolean；空对象写 NULL，读取空值统一回 `{}`。
- **校验**：新增与更新都按 `custom_field_defs` 当前定义校验；未知字段键拒绝（`提交了未定义的自定义字段`）；停用字段键拒绝新提交（`「标签」已停用，不能再提交`）；必填缺失 422；数字小数位/类型、日期、下拉选项、布尔类型非法均 422；错误统一 `CUSTOM_FIELD_VALUE_INVALID` + 中文原因，契约 `issues` 带 `fieldKey`。
- **更新语义**：省略 `customFields` 不改该列；提交 `customFields` 时视为**启用字段整体替换**（必填必须补齐、未提交的启用可选字段清空），停用字段的旧值原样保留（历史只读）。`null` 当前按「提交空对象」处理（见 §7-A 后续项）。
- **写入口**：入库建单（主表+明细）、出库建计划与编辑（主表+明细）、商品建/改、批次建/改、货主建/改；入库没有编辑接口，确认/撤销/作废/更正/扫码/发货/盘点均不写字段值。商品导入、批次/货主等既有批量/抽屉入口不额外扩列。
- **读模型**：`GET /api/v1/inbound/:id`、`GET /api/v1/inbound`、`GET /api/v1/outbound/:id`、`GET /api/v1/outbound`、`GET /master/products|owners|batches`、`GET /master/batches/:id` 返回 `customFields`（空为 `{}`）；Web 入库列表行按 t6 设计不返回值（列表不展示字段值，P2-5 才做导出列），避免列表 rowTokens 与选中导出重算的行形态不一致。
- **边界**：不建 `custom_field_index`、不做按值搜索/筛选、不回填历史值、不做字段值导出/打印勾选（P2-5/B9）；字段定义 036 未改；不按货主拆字段集。

## 4. 验证证据（本批自测）

| 项目 | 命令 | 结果 |
|---|---|---|
| 类型检查/构建 | `npm run build` | **exit 0**（严格 typecheck + Umi 生产构建；t1/t2/t6/t7 多轮复跑） |
| L0 静态预检 | `npm run check:preflight` | **exit 0**（文案扫描/设计 token/hover tooltip 无新增命中） |
| 迁移与字段值 API | `npx tsx --test apps/api/tests/custom-field-values.test.ts` | **4/4 pass**（037 结构/默认 NULL/down 守卫/重迁移；7 类各 1 字段且主表+明细各 1；必填/数字小数位/选项/日期/布尔/未知 key 422；停用历史值保留/拒改/再启用；库存+流水指纹零变化） |
| P2-3/P2-2 回归 | `npx tsx --test apps/api/tests/custom-fields.test.ts apps/api/tests/product-batches.test.ts` | **11/11 pass**（037 成为最新迁移的 down 顺序、批次列新增 `custom_fields`） |
| 定向回归 | `npx tsx --test apps/api/tests/inbound.test.ts apps/api/tests/inbound-per-line.test.ts apps/api/tests/plans.test.ts apps/api/tests/master-data.test.ts apps/api/tests/product-sku-identity.test.ts apps/api/tests/owner-p1-3.test.ts apps/api/tests/document-extra-fields*.test.ts apps/api/tests/web-lists.test.ts apps/api/tests/audit-query.test.ts apps/api/tests/boundary-migration.test.ts apps/api/tests/master-migration.test.ts apps/api/tests/lifecycle-migration.test.ts apps/api/tests/confirm.test.ts apps/api/tests/web-submit-idempotency.test.ts apps/api/tests/outbound-actual.test.ts` | 全部通过（t1 期间 27/27 + 19/19 + 8/8；t6/t7 另跑 rowToken/web-exports 定向） |
| 新增 E2E | `npx playwright test tests/e2e/custom-field-values.spec.ts` | **3/3 pass**（1440/1280 无整页横向滚动 + 截图 `.local/evidence/p2-4/`；入库/出库/商品+批次+货主动态字段与停用历史） |
| 受影响 E2E | `npx playwright test tests/e2e/custom-fields.spec.ts tests/e2e/custom-field-values.spec.ts tests/e2e/inbound-list-*.spec.ts tests/e2e/web-lists.spec.ts tests/e2e/web-list-states.spec.ts tests/e2e/web-list-preferences.spec.ts tests/e2e/list-ux-a-selection.spec.ts tests/e2e/b6b-selection-sort.spec.ts tests/e2e/document-list-filters.spec.ts tests/e2e/web-exports.spec.ts` | t2：37/37；t6/t7：38/38（含原 rowToken 回归 3 条）；列表类 32/32；均无 retry |
| **完整 `npm run test`（L3）** | `npm run test` | **777/777 pass，exit 0（27m12s，1632246 ms）**；含 API + 小程序 + 设计 token / 文案 / impact-map 单测；日志 `.local/evidence/p2-4/t5-full-test.log` |
| **完整 `npm run test:e2e`（L3）** | `npm run test:e2e`（主套件 + 目录套件） | **主套件 384 passed（43.2m）+ 目录套件 20 passed（4.4m），exit 0**；首跑全绿、无 retry；含新增 `custom-field-values` 3 例、`custom-fields` 2 例与 rowToken 回归 3 例；日志 `.local/evidence/p2-4/t5-full-e2e.log`，证据 `.local/e2e-artifacts/` |

- 截图：`.local/evidence/p2-4/*.png`（入库/出库表单与详情 1440/1280、商品/批次/货主抽屉、停用历史；不入 Git）。
- 日志/证据：`.local/evidence/p2-4/`（t1–t7 定向 API/E2E/build 与 rowToken 证据；不入 Git）。
- **未写开发样本库** `maozhi_dev_sample`；迁移、字段值写入与 E2E 全部使用独立临时库。

## 5. 证据边界

- **代码完成**：是（已合并 master：merge `891cf36`；代码 HEAD `76ea66a`、收尾 `793e936`；origin/master 同步 `891cf36`）。
- **构建通过**：是（`npm run build` exit 0；`check:preflight` exit 0）。
- **本地库演练**：是（037 up/down/再迁移、down 有值拒绝、验收 SQL 均在独立临时库执行）。
- **浏览器验收**：是（本地临时库 + Playwright；1440/1280 截图与无横滚断言）；**不等于**实体设备/生产验收，也不等于微信真机/PDA 设备验证。
- **完整 `npm run test` / 完整 `npm run test:e2e`**：**完整 `npm run test` 已跑，777/777 pass（exit 0，27m12s）**；**完整 `npm run test:e2e` 已跑，主套件 384 passed（43.2m）+ 目录套件 20 passed（4.4m），exit 0，首跑全绿无 retry**；均为 t5 收口门禁。t1–t7 期间定向失败（rowToken 3 条）已在 t6 修复、t7 复核，不列入首跑 flaky；本轮无新增 flaky。
- **已合并 master**：按用户授权以 `--no-ff` 合并：merge `891cf36`（parents `04a3f72` + `793e936`），代码 HEAD `76ea66a`、收尾 `793e936`，origin/master 同步；合并后收尾在 `codex/p2-4-closeout`（仅 docs/.dsh）。合并说明覆盖用户 docs-only `388ba23`（PRODUCT_MASTER/DECISION_LOG/README/AGENTS）、代码链 `dc622a8`→`5f8e51f`→`969deec`→`76ea66a` 与收尾 `793e936`。

## 6. 未做与后续

- **未做**：P2-5 `custom_field_index`、可搜索筛选、回填、字段值导出；B9 打印/导出勾选；客户/仓库/车辆/联系人对象；按货主字段集；字段级权限/联动公式；不写样本库；本批实现/收口不自行合并（合并由用户授权后由队长执行）。
- **后续项（t4 非阻塞建议，见 §7）**：`customFields: null` 语义统一、商品导入与必填字段的集成提示、Web 列表读模型口径的 `.dsh` 澄清（本批已补）。
- **P2-6/P2-5 边界**：商品/批次 Excel 导入不包含自定义字段列；若用户启用「商品必填字段」，导入行会逐行 422。该行为属正确校验，需在导入提示或 P2-5/P2-6 的导入模板中明确。

## 7. t6/t7 修复与 t4 非阻塞项

### 7.1 入库 Web 列表 rowToken（t6 修复、t7 复核 pass）

- **问题**：`webInboundRowSchema` 继承 `inboundReceiptSchema` 的 `customFields: {}` 默认值，而 `pageResult` 在 schema 解析前计算 `rowTokens`；选中导出对解析后行再算 hash，导致入库「选中记录」导出恒抛 `EXPORT_VIEW_CHANGED`（`b6b-selection-sort`、`document-list-filters`、`web-exports` 3 条 E2E 100% 失败）。
- **修复**：`webInboundRowSchema` 显式 `.omit({lines, corrections, customFields})`（`packages/contracts/src/web-list.ts`），列表行不返回字段值，`rowTokens` 与导出重算使用同一行形态；详情与 `/api/v1/inbound` 列表仍返回 `customFields`（未丢值）。`openapi` 重生成仅删除列表响应中的 `customFields`。
- **证据**：t7 独立复跑 3 条 E2E 11/11 无 retry（选中 2–3 行、逐字段 0 差异），API 定向 16/16，`web-exports` stale selected 仍抛 `EXPORT_VIEW_CHANGED`（校验未削弱）；t4 复跑受影响列表 E2E 32/32。

### 7.2 t4 评审非阻塞项（记录，不扩代码）

| # | 观察 | 处理 |
|---|---|---|
| A | `packages/contracts/src/custom-fields.ts` 注释写「null/省略表示不改（更新）」，但 master/batch/outbound 更新只把 `undefined` 当不改；`null` 实际按空对象处理（可选字段清空、必填 422）。Web 只发 `undefined`，当前无消费者命中 | **登记后续批**：统一为「`null` 视同 `undefined`」或把契约改成「`null`=清空」并补测试；本批不改产品代码。证据 `.local/evidence/p2-4/reviewer-t4-null-semantics.txt` |
| B | 启用「商品必填自定义字段」后，`POST /master/products/import` 不带字段值会逐行 422（导入模板无自定义字段列） | **登记 P2-5/P2-6 集成边界**：在导入提示或后续导入模板中明确；当前 7 类表单/详情不受影响，属正确必填校验 |
| C | `.dsh/features/master-data.md` 曾写「详情与列表同一读模型」，t6 后 Web 入库列表刻意不返回字段值 | **本批已改 `.dsh`**：明确「详情与 `/api/v1/inbound` 列表返回；Web 列表不返回、不参与选中校验」，并补充 Web 动态表单/详情行为 |

## 8. 修订记录

- 2026-11-30：新建本记录（P2-4 收口）。分支 `codex/multi-owner-p2-4`（起点 `master@04a3f72`）；实现链 `dc622a8` → `5f8e51f` → `969deec` → `76ea66a`（+ 用户 docs-only `388ba23`）；t4 评审 pass、t7 复核 pass。L3 完整 test **777/777**、完整 E2E 主套件 **384 passed** + 目录 **20 passed**（首跑全绿、无 retry）；验收/台账/`.dsh` 已同步。
- 2026-11-30：合并后收尾（`codex/p2-4-closeout`，仅 docs/.dsh）。按用户授权已以 `--no-ff` 合并 master：merge `891cf36`（parents `04a3f72` + `793e936`），代码 HEAD `76ea66a`、收尾 `793e936`，origin/master 同步 `891cf36`；本记录状态、证据边界与 `.dsh` 时点同步；合并说明覆盖用户 docs-only `388ba23`、代码链 `dc622a8`→`5f8e51f`→`969deec`→`76ea66a` 与收尾 `793e936`。

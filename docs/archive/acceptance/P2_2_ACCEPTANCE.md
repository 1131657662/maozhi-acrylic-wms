# P2-2 实现验收记录（P2_2_ACCEPTANCE）

> 状态：**已按用户授权以 `--no-ff` 合并 master（merge `ed698d5`，代码 HEAD `917271e`、收口提交 `bd5d4c3`，origin/master 同步 `ed698d5`）；实现 + 独立验证（t2 pass）+ 评审（t3 pass）+ 收口（t4）完成**。合并后收尾在 `codex/multi-owner-p2-2-closeout`（仅 docs/.dsh）。分支 `codex/multi-owner-p2-2`（起点 `master@eab83c4`）。
> 规格：[P2_SPEC.md](../../P2_SPEC.md) §3.3/§4.2 B/§5、[MASTER_DATA_SPEC.md](../../MASTER_DATA_SPEC.md) §14.3/§14.6、[MULTI_OWNER_SPEC.md](../../MULTI_OWNER_SPEC.md) §4.2；实现口径登记在 [DECISION_LOG.md](../../DECISION_LOG.md)「多货主 P2-2 实现批」。
> 口径优先级：`AGENTS.md` → `DOMAIN_RULES.md` → `MULTI_OWNER_SPEC.md` → `P2_SPEC.md` / `MASTER_DATA_SPEC.md` → 本记录。

## 1. 本批理解（开工前结论）

- **只做批次主数据**：035 建 `product_batches`（`id` UUID、货主、商品、批号、生产日期、产地、状态、备注；唯一 `(owner_code,product_id,batch_no)`；FK/索引/down/验收 SQL）；批次列表/建档/编辑/停用 API 与契约；商品页签内「商品/批次」子视图（`view=batches&productId=…`、列表/抽屉/空错禁用）；等级列只作建议占位。
- **必须守住**：货主必须等于商品货主（服务端 422 + 035 复合外键兜底）；批号同货主同商品唯一、不同货主同批号可建；停用不物理删除、历史可读、启用筛选不再返回；批次只能显式新建/导入（P2 无单据行，不存在静默建档路径）；P2 前后库存与单据数值零变化；界面零「供应商」、不展示货主编码与商品内部 UUID。
- **明确不做**：P2-3 自定义字段/字段配置；P3-3 单据行 `batch_id`/`grade`/件重与选批、新批号确认；P3–P5/B9；不新增路由与侧栏项（批次是商品页签内子视图）；不写样本库 `maozhi_dev_sample`；不合并 master。

## 2. 交付清单

| # | 内容 | 主要文件 |
|---:|---|---|
| 1 | **迁移 035**：`product_batches` 建表、`UNIQUE(owner_code,product_id,batch_no)`、`(product_id,active,batch_no)` / `(owner_code,active,batch_no)` / `production_date` 索引、`batch_owner_fk`、复合外键 `batch_product_owner_fk → master_products(owner_code,id)`（035 同时给 `master_products` 增 `UNIQUE(owner_code,id)`）、down、`guardedTables` 回退守卫 | `apps/api/migrations/035_product_batches.{up,down}.sql`、`apps/api/src/db/migrate.ts` |
| 2 | **验收 SQL**：结构/唯一键/索引/FK、重复批号 0、货主不一致 0、孤儿 0、`active` 非法 0、无 `grade`/单据行 `batch_id` 列、库存与单据计数（迁移前后逐项相等） | `scripts/sql/verify-product-batches.sql` |
| 3 | **契约**：`batchItemSchema`/`batchPageSchema`/`batchListQuerySchema`/`createBatchSchema`/`updateBatchSchema`、等级建议常量 `batchGradeSuggestions`（优等品/一等品/合格品/等外/协议品）、审计动作登记 | `packages/contracts/src/batches.ts`、`packages/contracts/src/{index,audit-registry}.ts`、`apps/api/src/features/audit/changes.ts` |
| 4 | **批次 API**：`GET/POST /master/batches`、`GET/PATCH /master/batches/:id`（列表筛选 owner/商品品名规格/批号/生产日期区间/status；建档校验货主=商品货主、商品启用、批号唯一；编辑货主/商品不可改；停用不删除；可选幂等键）；错误码 `BATCH_EXISTS`/`BATCH_OWNER_MISMATCH`/`BATCH_PRODUCT_INACTIVE`/`BATCH_PRODUCT_NOT_FOUND`/`BATCH_OWNER_IMMUTABLE`/`BATCH_PRODUCT_IMMUTABLE`/`BATCH_NOT_FOUND`；**不写单据行/库存/流水** | `apps/api/src/features/batches/{read,service,router,openapi}.ts`、`apps/api/src/features/master-data/{router,openapi}.ts` |
| 5 | **Web**：商品页签内「商品/批次」`Segmented` 子视图与 URL 保持（`view=batches&productId`）、商品行「批次」入口、批次列表（货主/商品·规格/批号/生产日期/产地/等级占位/状态/备注/更新时间/操作）、筛选（货主/品名规格/批号/生产日期区间/状态）、抽屉（货主→商品→批号/生产日期/产地/备注/状态；编辑态货主与商品只读；商品候选按货主过滤；不预选默认货主）、停用二次确认、空态「该货主下暂无批次」；`MasterSelect`/`useMasterOptions` 增加可选 `owner` 过滤参数（其他调用方行为不变） | `apps/web/src/features/master-data/products-view.tsx`、`apps/web/src/features/master-data/batches/{copy,use-batches,batch-table,batch-editor}.ts(x)`、`apps/web/src/features/master-data/{page,product-table,select,use-master-options,copy}.ts(x)` |
| 6 | **契约文档**：`npm run openapi` 重新生成 | `docs/api/openapi.json`、`docs/api/ENDPOINTS.md` |
| 7 | **测试**：API 5 例（迁移 up/down/再迁移、建档与唯一/货主一致、编辑与停用、列表筛选、幂等键）；E2E 2 例（子视图建档/重复批号/编辑/停用/双宽布局、商品行入口与 productId 过滤/刷新/清除） | `apps/api/tests/product-batches.test.ts`、`tests/e2e/product-batches.spec.ts` |

## 3. 035 口径（本批定稿）

- **身份**：批次 = 货主 + 商品 + 批号；`UNIQUE(owner_code,product_id,batch_no)`，不同货主同批号互不影响。
- **货主一致性**：服务端在建档时校验 `master_products.owner_code = owner_code` 且商品启用；035 用 `master_products(owner_code,id)` 唯一键 + 复合外键在库层兜底，任何写入路径都无法造出跨货主批次。
- **状态**：列名 `active`（`TINYINT(1)`，规格里的「状态」），1 启用 / 0 停用；停用只改状态、不删除、不影响历史读取，`status=active` 筛选不再返回。
- **等级**：`product_batches` 不建 `grade` 列；等级是批次属性但落单据行/桶层（P3-3/P3-2），P2 只导出建议值常量并在界面占位「—」。
- **回退**：`product_batches` 有数据时 `migrateDown` 拒绝（`guardedTables`）；空表 down 先删子表再删 `master_products.product_owner_identity_uq`，034 的 down 仍可执行。
- **不碰库存/单据**：迁移不改 `stock`/`stock_journal`/入出库行；批次 API 只写 `product_batches` 与审计。

## 4. 验证证据（本批自测）

| 项目 | 命令 | 结果 |
|---|---|---|
| 类型检查/构建 | `npm run build` | exit 0（严格 typecheck + Umi 生产构建；t4 收口复跑 exit 0） |
| 批次 API/迁移测试 | `npx tsx --test apps/api/tests/product-batches.test.ts` | **5/5 pass**（035 up/down/再迁移与库存计数不变、复合外键与唯一键、建档/重复 422/货主不一致 422、编辑/停用/无删除、筛选、幂等键；t4 复跑） |
| 旧迁移用例（035 顺延适配） | `npx tsx --test apps/api/tests/owner-base.test.ts apps/api/tests/owner-p1-3.test.ts apps/api/tests/product-sku-identity.test.ts apps/api/tests/inbound-per-line.test.ts` | **19/19 pass**（t4 复跑；对应 §4.2 的 4 个文件） |
| 项目全量测试 | `npm run test` | **731/731 pass，exit 0（26m30s）**（t4 合并前复跑；日志 `.local/evidence/p2-2/t4-full-test.log`，不入 Git） |
| 迁移验收 SQL | `scripts/sql/verify-product-batches.sql`（独立临时库演练） | 11 条语句全部执行通过；`batch_columns=8`，`batch_duplicate_groups`/`required_null`/`owner_orphan`/`product_orphan`/`owner_mismatch`/`active_invalid` 均 **0**，`grade_column_on_batch`/`batch_id_on_document_lines` 均 **0** |
| 批次 E2E | `npx playwright test tests/e2e/product-batches.spec.ts --repeat-each=2` | **4/4 pass**（2 例 × 2 次；含 1440/1280 无整页横向滚动与截图） |
| 受影响 E2E | `npx playwright test tests/e2e/product-code-hidden.spec.ts tests/e2e/boundary.spec.ts tests/e2e/master-first-page.spec.ts tests/e2e/master-search.spec.ts tests/e2e/master-search-error.spec.ts tests/e2e/master-search-vehicle.spec.ts tests/e2e/master-b6a.spec.ts` | **20/20 pass（7 个 spec，t4 复跑 2.1m）**（商品页签布局/筛选栏/商品抽屉/商品分页与搜索未回归） |
| 文案 | 全站「供应商」命中 0、批次接口/页面不展示货主编码与商品内部 UUID | 由 API 测试键集断言 + 页面列定义保证；批次页面截图见 `.local/evidence/p2-2/batches-{1440,1280}.png` |

### 4.1 全量测试（合并前门禁，t4）

- `npm run test`：**731 tests / 731 pass / 0 fail / 0 cancelled，exit 0（26m30s）**，在收口代码（`917271e` + 本次 docs 提交前的代码字节）上执行；日志 `.local/evidence/p2-2/t4-full-test.log`（不入 Git）。
- 实现阶段曾有一轮 731 例中仅 `inbound-per-line` 2 例因 035 成为最新迁移而失败；按 §4.2 用 `rewindTo` 适配后，实现自测轮与收口轮均全绿（历史日志 `.local/evidence/p2-2/full-test.log`、`full-test-final.log`）。

### 4.2 迁移编号顺延导致的旧迁移用例适配（只改测试，不改产品逻辑）

035 成为新的最新迁移后，旧用例里「`migrateUp` 到最新 → `migrateDown` 一次」的假设会先回退 035。按项目既有做法改用 `apps/api/tests/migration-boundary.ts` 的 `rewindTo(db, target)` 显式回退到目标迁移，再验证该迁移的 down 守卫：

| 文件 | 适配 |
|---|---|
| `apps/api/tests/owner-base.test.ts` | 034 guard 前 `rewindTo(db,'034_master_sku_identity')`（先退 035）；再 `rewindTo(db,'032_owner_base')` 替代两次 `migrateDown` |
| `apps/api/tests/owner-p1-3.test.ts` | 033 down 前 `rewindTo(db,'033_outbound_owner_required')`，并断言 034/035 已回退 |
| `apps/api/tests/product-sku-identity.test.ts` | 034 down guard 前 `rewindTo(db,'034_master_sku_identity')` |
| `apps/api/tests/inbound-per-line.test.ts` | 032 down guard 前 `rewindTo(db,'032_owner_base')` |

这 4 个文件只改测试断言顺序，不改任何产品代码、迁移 SQL 或业务口径。

### 4.3 独立验证与评审链

| 阶段 | 结论 | 关键证据 / 关闭项 |
|---|---|---|
| t2 独立验证（只读） | **pass** | 独立临时库：`product_batches` 10 列、唯一键列顺序、4 索引、2 FK（含复合 FK）正确；跨货主插入被 FK 拒绝、`active=2` 被 CHECK 拒绝、重复批号被唯一键拒绝；有数据拒绝 down、空表 down/再 up 可用；迁移+建档前后库存与单据计数逐项相等；11 条验收 SQL 全执行。API `product-batches.test.ts` 5/5（422/404/无 DELETE/停用/幂等/审计）；E2E `product-batches` 4/4（repeat-each=2）。非阻塞观察：验收记录计数与复跑不一致（T3-1） |
| t3 评审（只读） | **pass** | 复核范围/迁移/不变量：035 只建批次主数据（无单据行 `batch_id`/`grade`/件重、无 P2-3/P3 越界、无库存写路径）；无新路由/侧栏/依赖；库存零变化；旧迁移用例仅改回退顺序；口径与 DECISION_LOG/.dsh 一致。findings 仅 **T3-1（low，记录计数）** |
| t4 收口（本记录） | 完成 | 按 t2/t3 结论更正计数并登记 `AUDIT_FINDINGS`（AF-P2-2-1 关闭、AF-P2-2-2 非缺陷）；合并前完整 test/E2E 见 §4.1/§7；t5 合并后收尾补合并事实（merge `ed698d5`） |

## 5. 证据边界

- **代码完成**：是（已合并 master：merge `ed698d5`，代码 HEAD `917271e`、收口提交 `bd5d4c3`，origin/master 同步 `ed698d5`）。
- **构建通过**：是（`npm run build` exit 0）。
- **本地库演练**：是（035 up/down/再迁移在独立临时库执行，库存与单据计数前后相等；`scripts/sql/verify-product-batches.sql` 在含 1 条批次的独立临时库上整段执行，完整性/边界检查全 0）；**未写开发样本库** `maozhi_dev_sample`。
- **浏览器验收**：是（本地临时库 + E2E，1440/1280 截图在 `.local/evidence/p2-2/`，不入 Git）；**不等于**实体设备/生产验收。

## 6. 未做与后续

- **未做**：P2-3 自定义字段/字段配置；P3-3 单据行 `batch_id`/`grade`/件重与选批、新批号确认；P3–P5/B9；不新增路由与侧栏；不写样本库。
- **交接 P3-3**：件重行批号必填、新批号「将新建批次」确认、等级写入入库行/出库行、批次选择器只取启用批次，均在 P3-3 落地；P2-2 的批次表已提供 `active` 与身份唯一键供其引用。`P2_SPEC` §4.2-B 第 7 条里「等级可自由输入其他值」属单据行/桶层行为，P2 只以常量导出 5 个建议值（`batchGradeSuggestions`）并在列表/抽屉占位，不存等级、不校验白名单（D10）。
- **后续（登记建议）**：批次导入与 P2-6 的「导入逐行报错」同批做；若要把等级建议做成可维护主数据，须另立台账（`P2_SPEC` R3）。

## 7. 合并前门禁与收口检查（t4）

| 门禁 | 命令 | 结果 |
|---|---|---|
| 定向单测 | `npx tsx --test apps/api/tests/product-batches.test.ts`；4 个旧迁移用例文件 | 5/5、19/19 pass |
| 构建 | `npm run build` | exit 0 |
| 完整单测 | `npm run test` | **731/731 pass，exit 0（26m30s）**，§4.1 |
| 完整 E2E 主套件 | `npx playwright test`（API 4313 + Web 5176，独立临时库） | 见 §7.1 |
| 完整 E2E 目录套件 | `npx playwright test -c playwright.catalog.config.ts`（4312/5175） | 见 §7.1 |
| 分支/合并状态 | `git status`、`git log` | 已按用户授权以 `--no-ff` 合并 master（merge `ed698d5`）；合并前分支 `codex/multi-owner-p2-2` 收口提交 `bd5d4c3`；合并后收尾在 `codex/multi-owner-p2-2-closeout`（仅 docs/.dsh） |
| 空白检查 | `git diff --check` | exit 0 |

### 7.1 完整 E2E（合并前一次）

| 套件 | 命令 | 结果 | 证据 |
|---|---|---|---|
| 主套件（374 tests，API 4313 + Web 5176，独立临时库） | `npx playwright test` | **374 passed / 2 failed（41.7m）**；2 项均与本批无关，隔离复跑 **5/5 通过**（1.9m）→ 判定高负载抖动，详见 §7.2 | `.local/evidence/p2-2/t4-full-e2e-main.log`、`t4-e2e-rerun.log`（不入 Git） |
| 目录套件（20 tests，4312/5175） | `npx playwright test -c playwright.catalog.config.ts` | **20/20 passed（4.5m）** | `.local/evidence/p2-2/t4-full-e2e-catalog.log`（不入 Git） |

### 7.2 主套件 2 项失败定位与隔离复跑

| # | 失败项 | 定位 | 隔离复跑 |
|---:|---|---|---|
| 1 | `b6b-resizable-columns.spec.ts` 「outbound 1440 列宽独立/隐藏列/重排/刷新/重置」：拖拽时 `.ant-tree-drop-indicator` 5s 未出现 | 出库列表列设置拖拽指示器，时序抖动；本批未改出库列表/列设置/DnD | **通过（outbound 1440 21.6s）**，同 spec 4/4 |
| 2 | `scan-paste-retry.spec.ts` 「F11 二百条粘贴」：清点抽屉「仅计入有效 200 条」按钮 5s 未出现 | 扫码工作台粘贴分批弹窗时序抖动；本批未改扫码/粘贴链路 | **通过（7.3s）** |

> 结论：两项均位于本批未改动的出库列表与扫码工作台，隔离复跑通过；按 `AGENTS.md`「全量失败先隔离复跑，失败项与本批无关时记录抖动，不盲目重跑整轮」处理，不重复跑整轮主套件，不写成「单轮全绿」。

## 8. 合并事实与合并后收尾（t5）

- **合并**：2026-11-29 按用户授权以 `--no-ff` 将 `codex/multi-owner-p2-2` 合并 master，**merge `ed698d5`**；合并带入代码 HEAD `917271e` 与收口提交 `bd5d4c3`（实现 3 笔 + 收口 docs 1 笔）；**origin/master 同步 `ed698d5`**。
- **合并后收尾**：`codex/multi-owner-p2-2-closeout` 只改 docs/.dsh——更新 `IMPLEMENTATION_PLAN` P2-2 状态与 P2-3 前置、本记录/AUDIT_FINDINGS/DECISION_LOG 的合并事实、`.dsh` 时点（master `ed698d5`、P2-2 已合并）。**不含产品代码，不改迁移、契约或测试。**
- 合并前同一代码字节的完整证据（test 731/731、build exit 0、主 E2E 374 passed + 2 项无关抖动隔离 5/5、目录 E2E 20/20）继续有效；合并后未重跑完整 E2E（按 `AGENTS.md` 纯文档批不跑 E2E）。

## 9. 修订记录

- 2026-11-29：新建本记录（P2-2 实现批自测收尾）。分支 `codex/multi-owner-p2-2`（起点 `master@eab83c4`），提交 `81734d1`（API/035/契约）、`ac4eb9c`（Web 子视图 + E2E）、docs 收尾随本记录提交；未合并 master。
- 2026-11-29：t4 收口。补 t2 独立验证（pass）与 t3 评审（pass，T3-1 low）链；按实测更正「受影响 E2E」为 **20/20（7 spec）**、旧迁移适配为 **19/19**，关闭 `AUDIT_FINDINGS` AF-P2-2-1；新增合并前完整 test/E2E 门禁记录（§7），仍未合并 master。
- 2026-11-29：t5 合并后收尾（`codex/multi-owner-p2-2-closeout`，仅 docs/.dsh）。补合并事实：已按用户授权以 `--no-ff` 合并 master（merge `ed698d5`，代码 HEAD `917271e`、收口 `bd5d4c3`，origin/master 同步）；§5 证据边界与 §7 分支状态同步；AF-P2-2-1/2 结论不变。

# P1-3 实现验收记录（P1_3_ACCEPTANCE）

> 状态：**已按用户授权以 `--no-ff` 合并 master（merge `580ee89`，代码 HEAD `6c509d9` + 收口提交 `20c6433`），`origin/master` 同步 `580ee89`；合并后收尾在 `codex/multi-owner-p1-3-closeout`（仅 docs/.dsh，T8-1 已关闭）。评审记录：t6 复核 pass、t7 最终评审 pass、t8 最终复核 pass、t4 收口完成。**
> 规格：[P1_1_OWNER_BASE_SPEC.md](../../P1_1_OWNER_BASE_SPEC.md) §3.3/§3.6/§9.2.1/§9.3、[P1_2_OWNER_FILTER_SPEC.md](../../P1_2_OWNER_FILTER_SPEC.md) §2.1、[MULTI_OWNER_SPEC.md](../../MULTI_OWNER_SPEC.md) §15.7、[DECISION_LOG.md](../../DECISION_LOG.md)「多货主 P1-3 实现批」。
> 口径优先级：`AGENTS.md` → `DOMAIN_RULES.md` → `MULTI_OWNER_SPEC.md` → 本记录。

## 1. 本批理解（开工前结论，已按派发合同执行）

- **顺序固定**：① 先上线 G1 盘点歧义守卫；② 再放开 G0 默认货主限制；③ 同批迁移 033 收紧 `outbound_orders.owner_code NOT NULL`。未先放开后补守卫。
- **做**：G1（create/继续录入/preview/discovery-validation/post 按 owner 唯一定位 + 中文 422）；放开 G0（入库/出库新单接受全部启用货主、删除 `OWNER_NOT_SELECTABLE_UNTIL_P1_3` 与默认货主回退、候选返回全部启用货主、新单不预选默认货主）；迁移 033（回填 + NOT NULL + up/down + 拒绝条件 + 验收 SQL，owner 空值 0）；G4 停用守卫按该货主（仓库仍全货主合计）；货主页签默认客户/计量/拣货列、F4 停用且无历史空态、全站纸单/导出货主文案回归。
- **不做**：P2/P3/P4/P5；`stocktakes.owner_code` 与盘点按货主（P5-2，G1 同批移除）；G5；出库默认客户自动带出（`default_customer_code` 预填）；写样本库、合并 master、实体设备/生产验收。

## 2. 执行顺序与交付清单

| 顺序 | 内容 | 主要文件 |
|---:|---|---|
| ① G1 | 新增 `stocktake/owner-guard.ts`：按「仓 + 商品」判定货主歧义；`create`（本单范围）、`save-reading`（该行）、`preview`（快照+发现行，仅 `counting`）、`discovery-validation`（该商品）、`post`（经 preview + posting 复核）先校验；422 `STOCKTAKE_OWNER_AMBIGUOUS` 中文消息 + `data.products` 列商品/货主。盘点快照、账面差异核对、回写改为按商品解析唯一货主（有库存货主 > 唯一库存行货主 > 默认货主） | `apps/api/src/features/stocktake/owner-guard.ts`（新增）、`create.ts`、`save-reading.ts`、`preview.ts`、`discovery-validation.ts`、`post.ts`、`apps/api/src/features/inventory/stocktake-posting.ts`、`inventory/discovery-posting.ts` |
| ② G0 | 删除 `assertSelectableOwner`/`OWNER_NOT_SELECTABLE_UNTIL_P1_3` 与入库默认货主回退；出库新单契约必填 `ownerCode`、编辑不可改（`OWNER_NOT_EDITABLE`），API 写请求货主与名称快照；`selectableForNewDocuments` 只过滤启用货主；corrections/lifecycle 删除 `?? defaultOwner`；库存调整优先请求 `ownerCode`，未传且多货主 → 422 `STOCK_ADJUST_OWNER_AMBIGUOUS`、未传且无库存行 → 422 `STOCK_ADJUST_OWNER_REQUIRED`（t5 O1/O2，均不回退默认货主）；Web 入库去掉 G0 候选限制、出库新单选货主（不预选）、编辑页显示货主快照 | `apps/api/src/features/inbound/create.ts`、`outbound/plans.ts`、`master-data/owners.ts`、`master-data/search-query.ts`、`corrections/prepare.ts`、`document-lifecycle/execute.ts`、`stock/adjust.ts`；`packages/contracts/src/outbound-plan.ts`、`inventory-posting.ts`；`apps/web/src/features/{inbound/editor-fields,outbound/editor-information,outbound/editor-copy,master-data/party-fields,master-data/select,master-data/use-master-options,stock/adjustment-drawer}` |
| ③ 033 | `033_outbound_owner_required.up.sql` 先回填默认货主再 `NOT NULL`；down 只放宽可空；migrate.ts 注册 + up 前置守卫 `guardOutboundOwnerRequiredUp`（默认货主必须唯一存在）；验收 SQL 增加 owner 空值=0、列 NOT NULL | `apps/api/migrations/033_outbound_owner_required.{up,down}.sql`（新增）、`apps/api/src/db/migrate.ts`、`apps/api/src/db/owner-migration.ts`、`scripts/owner-base-checks.ts`、`scripts/verify-owner-base.ts`、`scripts/owner-base-rehearsal.ts` |
| ④ G4 | 核对停用守卫：库存与进行中入库/出库引用均按 `owner_code` 过滤；仓库停用仍按全仓全货主合计。P1-1 已按此实现，本批补正负向测试 | `master-data/references.ts`（无代码改动）、`apps/api/tests/owner-p1-3.test.ts` |
| ⑤ UI/文案 | 货主页签新增「默认客户/计量方式/拣货方式」列（不展示货主编码）；F4 启用 `ownerFilterCopy.inactiveEmpty`；全站代码「供应商」命中 0（P1-2 已达成，本批回归） | `master-data/{catalog-table,copy,fields}.tsx/ts`、`packages/contracts/src/master-data.ts`、`components/owner-filter/owner-state.tsx`、`features/{inbound,outbound,stock}/*`（空白态改用 `OwnerEmpty`） |
| 契约/文档 | `npm run openapi` 同步；DECISION_LOG/IMPLEMENTATION_PLAN/MULTI_OWNER_SPEC/P1_1 与 `.dsh` 同步 | `docs/api/openapi.json`、`docs/DECISION_LOG.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/MULTI_OWNER_SPEC.md`、`docs/P1_1_OWNER_BASE_SPEC.md`、`.dsh/*` |

## 3. G1 判定口径（本批定稿）

- 范围：创建盘点 = 本单范围商品（指定商品或整仓）；继续录入 = 该行商品；preview/post = 快照 ∪ 发现行商品；post 在写事务内先经 preview 守卫再逐行回写。
- 触发：同一「仓 + 商品」下 **有库存货主数 > 1**（`packages<>0 OR weight_tonnes<>0`）；或**多个货主库存行全为零**（无法唯一确定盘点货主，禁止猜）；返回 422 `STOCKTAKE_OWNER_AMBIGUOUS`，中文 `message` 与 `data.products`（最多 3 个商品/其货主）+ `total`/`truncated`。
- 回写：每个快照/发现行按解析出的唯一货主写 `stock` 与 `stock_journal`；同仓不同商品分属不同货主可正常盘点（正向用例）。
- 只读兼容：已完成/已作废盘点的 preview 不再执行歧义阻断，历史盘点仍可查看。

## 4. 验证证据

| 项目 | 命令 | 结果 |
|---|---|---|
| 类型检查/构建 | `npm run typecheck` / `npm run build` | exit 0（严格类型检查 + Umi 生产构建） |
| 项目测试 | `npm run test` | 见 §5（最终代码全量 **717/717 pass**，exit 0） |
| 新增 G1 测试 | `npx tsx --test apps/api/tests/stocktake-owner-guard.test.ts` | 4/4 pass（建单 422、继续录入/预览/回写 422 零写入、跨商品不同货主正向回写、发现行 422） |
| 新增 G0/033/G4/页签测试 | `npx tsx --test apps/api/tests/owner-p1-3.test.ts apps/api/tests/owner-base.test.ts apps/api/tests/owner-filter.test.ts` | 全部 pass（033 up/down+拒绝条件、G0 放开与出库必选/不可改、G4 按货主、页签字段） |
| 契约生成 | `npm run openapi` | 已重新生成 `docs/api/openapi.json`（出库新单 `ownerCode` 必填、调整 `ownerCode`、货主偏好字段）；`docs/api/ENDPOINTS.md` 内容无差异（仅行尾） |
| 迁移演练 | `npx tsx scripts/owner-base-rehearsal.ts` | **PASS**：up 后 `docNull=0`、`outboundOwnerNull=0`、`outboundOwnerNullable=0`、`nonDefaultStock=0`；032+033 down 成功，拒绝条件逐条验证（含「原货主编码留证」）；指纹迁移前后一致（单据/行/库存/联系人/包吨）|
| E2E（受影响范围） | `npx playwright test outbound / document-extra-fields / outbound-editor-c / outbound-editor-consistency / stocktake / stocktake-integrity / owner-filter / business-date` | 首轮 26 passed / 2 failed（均为本批空态改动导致：出库列表无 owner 时默认空态、停用货主空态文案）；修复后 `outbound + owner-filter` 复跑 **14/14 pass**；t4 全量 E2E 见 §5.7（主套件 **372/372**、目录套件 **20/20**） |
| 空白/冲突 | `git diff --check` | exit 0 |

### 4.1 033 验收 SQL（本地演练/克隆库）

```sql
-- 列已收紧（期望 0 行）
SELECT 1 FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='outbound_orders'
  AND column_name='owner_code' AND is_nullable='YES';
-- 空货主 0 行
SELECT COUNT(*) FROM outbound_orders WHERE owner_code IS NULL; -- 期望 0
-- 外键与索引保留（032 建立，033 不重建）
SELECT COUNT(*) FROM information_schema.table_constraints
WHERE table_schema=DATABASE() AND constraint_name='outbound_owner_fk'; -- 期望 1
```

## 5. 结果与证据

### 5.1 完整测试套件（`npm run test`，最终代码）

- 第一次最终代码全量：**716 tests / 715 pass / 1 fail**，唯一失败为 `apps/api/tests/stocktake-discovery-migration.test.ts`「B6e-2 025 非空在 DDL 前拒绝 down」：该测试在 **025 历史结构**（无 `stock.owner_code` / `master_owners`）上调用当前 `createStocktake`，而 G1 守卫按 032 后结构查询；属测试夹具跨结构调用，不是产品缺陷。按项目既有做法（`inbound-per-line` 已注明「032 down 不能承载迁移后新建入库单」）改为在 025 结构上直接造盘点/发现行，复跑该文件 **2/2 pass**。
- 修复后最终全量结果见 §5.4（本轮重跑）。

### 5.2 迁移演练（`npx tsx scripts/owner-base-rehearsal.ts`）

**PASS**，关键输出（`.local/p1-3-rehearsal.log`）：

- up：`oldTableAbsent=0`、`newOwnerColumns=5`、`defaultOwners=1`、`docNull=0`、`docNonDefault=0`、`nonDefaultStock=0`、`outboundOwnerNull=0`、`outboundOwnerNullable=0`；
- down：032+033 顺序回退成功，`stock` 主键回到 `(warehouse_code, product_code, source_del_flag)`、`customer_name` 恢复 NOT NULL、`master_owners`→`master_suppliers`；
- 拒绝条件逐条验证：迁移后新建货主、默认货主联系人、原货主编码留证；失败均在 DDL/迁移状态改变前抛出；
- 迁移前后计数指纹一致（入库 1/1、出库 3/3、库存 1 行 6 包 1.8 吨、联系人 1、流水 0）。

### 5.3 受影响的 E2E（主套件 4313/5176，独立临时库）

| 轮次 | 范围 | 结果 |
|---|---|---|
| 1 | `outbound`、`document-extra-fields`、`outbound-editor-c`、`outbound-editor-consistency`、`stocktake`、`stocktake-integrity`、`owner-filter`、`business-date` | **26 passed / 2 failed**：失败均为本批空态改动（出库列表在无 owner 条件时应保留表格默认空态；停用货主 URL 空态应显示「该货主已停用，历史无记录」），已修 `OwnerEmpty` 与 `LIST_EMPTY_TEXT` 并更新断言 |
| 2 | `outbound.spec.ts` + `owner-filter.spec.ts` | **14/14 pass**（`.local/p1-3-e2e-rerun2.log`） |
| 3 | `owner-filter.spec.ts`（新增「P1-3 货主页签」用例） | **11/11 pass**；货主页签 1440/1280 截图 `.local/evidence/p1-3/owner-tab-{1440,1280}.png`（未入 Git） |

- E2E 夹具：出库直连 API 的 `post()` 在未显式传 `ownerCode` 时补默认货主（P1-3 后新单必选），出库编辑器类用例改为先选货主再选客户；断言与页面定位其余不变。
- 新单「不预选默认货主」：`outbound.spec.ts` 断言新表单货主初始为空后才选择。

### 5.4 最终全量（2026-11-28，最终代码）

| 项目 | 命令 | 结果 |
|---|---|---|
| 完整测试 | `npm run test` | **717/717 pass，exit 0**（本批新增 8 条：G1 4 + 033/G4/调整货主口径/页签 4；其余为 P1-1/P1-2 既有用例适配；含 API、小程序与 design-tokens）|
| 构建 | `npm run build` | **exit 0**（严格 typecheck + Umi 生产构建）|
| 全量 E2E | `npx playwright test`（主套件）+ `npx playwright test -c playwright.catalog.config.ts`（目录套件） | 主套件 **372/372 pass（39.5m）**；目录套件 **20/20 pass（4.5m）**（首轮 3 项测试遗留已修，见 §5.7；`&&` 链首轮中止后分轮执行）|
| 空白/冲突 | `git diff --check` | **exit 0** |
| 契约 | `npm run openapi` | 已生成，无未审阅差异（出库新单 `ownerCode` 必填、调整 `ownerCode`、货主偏好字段）|

- 首次全量 715/716 的唯一失败已按 §5.1 处理并在后续轮转为通过；t5 修复 O1/O2 后最终全量为 **717/717**（本轮无跳过/取消用例）。

### 5.5 独立验证与评审记录

| 阶段 | 结论 | 关闭项 / 备注 |
|---|---|---|
| t2 独立验证 | 全部交付项通过；2 项非阻塞观察 | 提 **O1**（调整多货主 409 应为 422）、**O2**（调整无库存行回退默认货主）；033 克隆库 up/down、G1 HTTP、G4、F4 均通过 |
| t3 评审 | T3-1/T3-2/T3-3 并入 t5 | T3-1/T3-2 = O1/O2；T3-3 = `verify-owner-base.sql §7.9` 仍断言非默认货主库存为 0 |
| t5 修复 | 提交 `6c509d9`；定向与全量 717/717 | O1/O2 统一 422 + 新增用例；T3-3 改信息项；DECISION_LOG/P1_1/本记录同步 |
| t6 复核 | **pass**（不依赖 t5 自述） | 独立 HTTP 复核 O1/O2 状态码与中文、显式/隐式货主行为、T3-3 口径；全量 717/717、build 0 |
| t7 最终评审（round 2） | **pass，可进入 t4 收口** | T3-1/T3-2/T3-3 全部关闭；范围/不变量/回归复核通过；非阻塞 **T7-1**：`.dsh/features/inventory.md` 仍写「无行默认货主」 |
| t4 收口 | 本记录 | T7-1 已在 `.dsh/features/inventory.md` 修正；首轮全量 E2E 3 项测试遗留/布局问题已修（§5.7）；补 IMPLEMENTATION_PLAN/AUDIT_FINDINGS 收口 |
| t8 最终复核（合并门禁） | **pass，可进入合并** | 复核 `6c509d9..20c6433` 的 10 个文件范围、t4 证据与 HEAD 对应、T7-1 关闭；提非阻塞 **T8-1**：三处文档 HEAD 仍写 `6c509d9`，未含收口提交 `20c6433`/merge `580ee89` |
| t9 合并后收尾 | 本记录（`codex/multi-owner-p1-3-closeout`，仅 docs/.dsh） | 状态改「已合并 master（merge `580ee89`，origin/master 同步）」；三处 HEAD 引用统一为「代码 HEAD `6c509d9` / 收口提交 `20c6433` / merge `580ee89`」，**T8-1 关闭**；`.dsh/overview` 时点与 `features/inventory.md` 合并态同步 |

### 5.6 复核修复记录（t2 O1/O2、t3 T3-3、t7 T7-1，2026-11-28）

| 编号 | 问题（来源） | 修复与证据 |
|---|---|---|
| O1 | 库存调整「多货主未传 `ownerCode`」经 `ensure` 抛 409，与文档写的 422 不一致（t2） | `stockOwnerForCell` 改为显式 `AppError(..., 422)`；`owner-p1-3.test.ts` 新增用例断言 **status=422 + code=STOCK_ADJUST_OWNER_AMBIGUOUS** 且库存不变；DECISION_LOG/P1_1/本记录同步 |
| O2 | 库存调整「无任何库存行且未传 `ownerCode`」回退默认货主，与 P1-3 删除回退矛盾（t2） | 改为 **422 `STOCK_ADJUST_OWNER_REQUIRED`**（中文「库存调整必须指定货主」）；同用例断言 **status=422 + code**、无库存行写入；显式 `ownerCode` 仍按所选货主入账（同用例断言与另一货主库存互不影响）；`defaultOwner` 帮助函数随回退删除 |
| T3-3 | `scripts/sql/verify-owner-base.sql §7.9` 仍断言「非默认货主库存必须为 0」，G0 已放开（t3） | §7.9 改为历史/**信息项**（P1-3 起允许非默认货主数据，不再断言为 0），§7.5 的 `*_non_default` 计数同样标注信息项，与 `scripts/verify-owner-base.ts` 的 informational 口径一致 |
| T7-1 | `.dsh/features/inventory.md:53` 仍写「无行默认货主」（t6/t7，非阻塞，转收口） | t4 已改为「未传时只取该库存格唯一货主；多货主 → 422 `STOCK_ADJUST_OWNER_AMBIGUOUS`；无任何库存行 → 422 `STOCK_ADJUST_OWNER_REQUIRED`，均不回退默认货主」，并在 §3.2 补显式 `ownerCode` 与两种 422 |
| T8-1 | `P1_3_ACCEPTANCE.md`/`AUDIT_FINDINGS.md`/`IMPLEMENTATION_PLAN.md` 三处 HEAD 仍写 `6c509d9`，未含收口提交 `20c6433` 与 merge `580ee89`（t8，非阻塞，转合并后收尾） | t9 已统一为「代码 HEAD `6c509d9` / 收口提交 `20c6433` / merge `580ee89`」，并写明 origin/master 同步；写在 `codex/multi-owner-p1-3-closeout`（仅 docs/.dsh） |

- O1/O2/T3-3 修复只动 `apps/api/src`（owners/adjust）、`apps/api/tests/owner-p1-3.test.ts` 与 `scripts/sql/verify-owner-base.sql` + 文档；T7-1 只动 `.dsh`；T8-1 只动 docs/.dsh；未改 Web/契约/迁移，未再合并 master。
- 复核后全量结果见 §5.4：**717/717 pass（exit 0）**，新增 1 条调整货主用例（O1/O2 同一用例内断言 status+code）。

### 5.7 全量 E2E（t4 收口，主套件 + 目录套件）

| 套件 | 首次 t4 运行 | 修复后（最终） | 证据 |
|---|---|---|---|
| 主套件（API 4313 + Web 5176，独立临时库，372 tests） | **369 passed / 3 failed（38.8m）** | **372/372 pass（39.5m）** | `.local/t4-e2e-full.log`（首轮）、`.local/t4-e2e-main2.log`（最终） |
| 目录套件（4312/5175，每例独立库，20 tests） | 未执行（`&&` 链在首轮失败后中止） | **20/20 pass（4.5m）** | `.local/t4-e2e-catalog.log` |

首轮 3 项失败均为 P1-3 收口发现的**测试遗留/布局问题**（非产品逻辑缺陷），修复后全量转绿：

1. `master-numbering.spec` 仍断言 G0「新建非默认货主不可用于新单」——P1-3 已放开，改为断言新货主出现在候选、无编码复制按钮并可选中；同时把草稿丢弃改为等待弹窗后处理（owner 迭代会留下入库草稿）。
2. `owner-filter.spec` 新增货主页签用例在累积数据下出现 **19px 整页横向滚动**——移除 t1 给 owner 页签加的 `scroll x: max-content`（列多时由表格自适应换行，不再撑破页面），双宽仍 0 溢出并保留截图。
3. `web-ux-b-drafts.spec` 出库草稿未选货主，P1-3 后提交被必填校验拦下并停留在 `/outbound/new`——用例补「先选货主再选客户」，草稿续填/清槽断言不变。

> 说明：这三项是 E2E 夹具对 P1-3 新口径的适配与 owner 页签布局回归，均在 `tests/e2e` 与 `apps/web/src/features/master-data/catalog-table.tsx`（移除一个可选滚动属性），未改业务逻辑、契约或迁移。

### 5.8 证据边界

- **代码完成**：是（已合并 master：merge `580ee89`；收口提交 `20c6433`）。
- **构建通过**：是（`npm run build` exit 0）。
- **本地库演练**：是（迁移演练脚本 + 独立随机测试库）；**生产/实体设备/微信真机**：未做，不属本批。
- 截图只存 `.local/evidence/`，不入 Git；本记录不以「代码完成」替代生产验收。

## 6. 未做与后续

- **未做**：P2/P3/P4/P5；`stocktakes.owner_code` 与盘点按货主（P5-2 同批移除 G1）；G5；出库默认客户自动带出（`default_customer_code` 只展示不预填）；实体设备/小程序真机与生产验收；未写样本库 `maozhi_dev_sample`。P1-3 已合并 master（merge `580ee89`），合并后收尾仅 docs/.dsh（`codex/multi-owner-p1-3-closeout`）。
- **后续**：P1-4 按货主过滤剩余项（查询/显示部分 P1-2 已交付）；P1-5 回归与迁移验收（033 已应用、owner 空值 0、聚合差 0）；P5-2 盘点按货主并移除 G1。
- **证据边界**：代码完成与本地自动化验证不等于生产验收；本记录不使用「真实设备已验收」等表述。截图只存 `.local/evidence/`，不入 Git。

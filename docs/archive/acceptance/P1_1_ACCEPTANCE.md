# P1-1 货主底座实现验收记录（P1_1_ACCEPTANCE）

> 状态：**已合并（merge `f1e78ff`，origin/master 同步 `f1e78ff`）**。实现、独立验证（t2）、评审（t3）与收口（t4）均已完成；合并前代码 HEAD `747e36d` + 收口文档 `ea69c0a`。
> 分支 `codex/multi-owner-p1-1`；起点 `master@b516349`（`merge: multi owner P1 docs ready`）。
> 规格：[P1_1_OWNER_BASE_SPEC.md](../../P1_1_OWNER_BASE_SPEC.md)；口径以 `AGENTS.md` → `DOMAIN_RULES.md` → `MULTI_OWNER_SPEC.md` → P1_1 为准。

## 1. 本批理解（开工前结论）

- **做**：032 迁移 up/down（supplier→owner、默认货主、owner 回填、`legacy_code` 迁移标记、联系人重建、`customer_name` NULL、FK/索引、D1–D10）；`apps/api/src` 45 个 stock/stock_journal 读写文件的 owner 适配（A13/B28/C4）；契约 8 文件按 P1_2 §2.4 改「货主」（保留一个兼容阶段的旧字段/旧别名）；货主档案 API 与 Web「货主」页签（原位替换供应商、界面不展示编码、同名用联系人与地址区分）；G0 过渡限制（新单只接受默认货主，422）；迁移演练/验收 SQL、单测。
- **不做**：P1-2/P1-4 页面货主过滤与 Web 全站文案批（仅做契约改名所需的页面字段/标签同步）；P2 批次/等级/商品 UUID；P3 双层库存；P4 拣货/条码按货主；P5 盘点按货主；小程序/PDA 改动；老 ERP 历史单据迁移；开发样本库迁移或造数；合并 master。
- **范围说明**：派发合同把 P1_2 §2.4 的契约 8 文件与货主档案 API/UI 并入本批，但明确不做页面货主过滤。因此本批 = P1-1 + P1-2 的改名/档案部分（不是 P1-1 规格文档 §1.2 原来的「零 Web 改动」）。E2E 16 spec + 2 helper 已在 t5 适配（见 §6.3）；页面货主过滤仍归 P1-4。

## 2. 交付清单

| 类别 | 文件 | 说明 |
|---|---|---|
| 迁移 | `apps/api/migrations/032_owner_base.up.sql` / `.down.sql` | up 按 P1_1 §4.1 顺序；down 按 §5.2 D1–D10；up 额外补 `UPDATE inbound_receipts SET owner_code=默认货主`（P1_1 §6.1 要求，§4.3 漏写；否则历史入库仍是原供应商编码，§7.5 与 down 条件 3 不可能通过） |
| 迁移驱动 | `apps/api/src/db/migrate.ts`、`apps/api/src/db/owner-migration.ts` | 登记 `032_owner_base`；`guardOwnerBaseDown` 实现 §5.1 条件 1/2/3/4/5a/5b/5c 与中文原因；条件 6（后续迁移）由逆序回退天然满足 |
| 库存写链 | `features/inventory/posting.ts`、`stocktake-posting.ts`、`discovery-posting.ts`、`db/seed-history.ts`、`db/seed-test.ts` | `StockChange.ownerCode`；stock 主键含 owner 的 SELECT/INSERT/ON DUPLICATE；journal 写 `owner_code`；盘点按「该仓唯一 owner」写，歧义 422 `STOCKTAKE_OWNER_AMBIGUOUS` |
| 单据写链 | `inbound/create.ts`、`inbound/confirm.ts`、`outbound/plans.ts`、`shipments/create.ts`、`corrections/*`、`document-lifecycle/execute.ts`、`stock/adjust.ts` | 入库按 `ownerCode`（旧 `supplierCode` 读入映射）并执行 G0；出库服务端写默认货主与名称快照；更正/撤销/调整沿用原单或库存格 owner |
| 契约 8 文件 | `packages/contracts/src/{master-data,party-contacts,inbound,list-display,web-list-query,analysis,audit-registry,numbering-policy}.ts` | `owners` 主名 + `suppliers` 兼容别名；`inbound.ownerCode/ownerName`（旧 `supplierCode` 只读入）；列表字段/排序键 `ownerName`；`web-list-query` 增 `owner`（多值逗号；中文按名称兼容本地过滤）；`tops.owners`；审计对象 `master.owners`；`S` 编码规则不变 |
| 货主档案 API | `features/master-data/{catalogs,owners,fields,read,service,references,party-projection,contacts-read,contacts-write,search-*,openapi}.ts` | `master/owners` 可用、旧 `master/suppliers` 同表别名；默认货主不可停用（422 `DEFAULT_OWNER_REQUIRED`）；货主仍有库存不可停用（422 `OWNER_HAS_STOCK`）；联系人 `party_type=owner`，`supplier` 入参规范化；不暴露 `legacy_code` 写入 |
| Web 货主档案 | `apps/web/src/features/master-data/*`、`apps/web/src/features/inbound/*`、`analysis/*`、`BusinessList/*`、`workbench/activity.tsx` | 基础资料「供应商」页签原位改「货主」；货主列表/下拉/编辑不显示编码与复制按钮，同名以默认联系人/地址补充辨识；入库列表/详情/表单字段改 `owner*`；全站 Web 源码零「供应商」字样 |
| 生成契约 | `docs/api/openapi.json`、`docs/api/ENDPOINTS.md` | `npm run openapi` 重新生成 |
| 脚本/SQL | `scripts/owner-base-rehearsal.ts`、`scripts/owner-base-checks.ts`、`scripts/verify-owner-base.ts`、`scripts/sql/verify-owner-base.sql` | 克隆库 up/down 演练、§7 只读验收、可手动执行的验收 SQL |
| 单测 | `apps/api/tests/owner-base.test.ts` + 既有夹具适配 | 032 结构/回填/down 守卫；G0 负向与默认货主正向；owner 别名与联系人 |

## 3. 迁移 032 演练结果

命令：`npx tsx scripts/owner-base-rehearsal.ts`（临时库 `maozhi_test_*`，不写开发样本库）。

- `createTestDatabase('031_inbound_line_evidence')` → `seedDemo` + 1 张历史入库单 + 1 条送货档案 → `migrateUp`（032）→ `verifyOwnerBase` → 3 类拒绝用例 → `migrateDown`。
- up 验收（全部通过）：旧表不存在=0；新列=5；默认货主=1 且启用、名称非空；非默认迁移来源 `legacy_code` 空=0、`legacy_code<>code`=0；单据/库存/流水空 owner=0、非默认 owner=0；入库 `legacy_supplier_code` 空=0；联系人类型非法=0、孤儿=0、生成列不一致=0、默认项孤儿=0；非默认货主库存=0。
- down 拒绝用例（均中文原因且不改结构）：新建 `legacy_code` 空货主 → 条件 2；默认货主联系人 → 5a；清空 `legacy_supplier_code` → 条件 4。
- down 结构：`master_suppliers` 恢复、`master_owners` 不存在；`stock` 主键回 `(warehouse_code,product_code,source_del_flag)`；`outbound_orders.customer_name` 回 NOT NULL；联系人回 `supplier`。
- 数据指纹（入库/入库行/出库/出库行/库存/流水/联系人/包数/吨数/空客户数）迁移前后逐项相等。
- 已接受差异（§5.4 四项）：①`master_code_counters.S` +1（down 不回退）；②`customer_name` 迁移后 NULL 在 down 归一 `''`（本次存量无 NULL）；③FK/索引物理名与 031 自动名不同、行为一致；④迁移来源货主 `legacy_code` NULL→`code`（本次 1 行，down 不回退）。

## 4. G0 与货主档案验证

`apps/api/tests/owner-base.test.ts`：

- 非默认货主新建入库 → 422 `OWNER_NOT_SELECTABLE_UNTIL_P1_3`，中文原因「该货主暂不可用于新单，P1-3 起开放」；默认货主 → 200，`ownerCode` 回显默认货主。
- 旧 `supplierCode` 请求别名 → 同上映射默认货主，不双写。
- 新建出库计划 → 服务端写默认货主与名称快照，详情 `ownerCode/ownerName` 回显。
- `GET /master/owners` 与旧 `GET /master/suppliers` 返回同一批货主；新建货主 `S0002`；默认货主停用 422；`party_type=owner` 与旧 `supplier` 联系人入参都落 owner。
- 非默认货主库存行数 = 0（G0 断言）。

## 5. `apps/api/src` 45 文件核对表（P1_1 §2.3）

**A 类 13（032 合入即红，已改）**：`features/inventory/posting.ts`、`stocktake-posting.ts`、`discovery-posting.ts`、`db/seed-history.ts`、`db/seed-test.ts`、`features/reports/sql.ts`（`master_owners` 改名 + `owner_code` 字段）、`document-lifecycle/execute.ts`、`corrections/create.ts`、`corrections/prepare.ts`、`shipments/create.ts`、`stock/adjust.ts`、`stocktake/post.ts`、`inbound/confirm.ts`。
其中 `shipments/create.ts`、`stocktake/post.ts` 本身无需改 SQL：owner 经上游传递（`Detail.ownerCode` 由 `shipmentStockChanges` 带入 posting；盘点唯一 owner 在 `stocktake-posting`/`discovery-posting` 解析），功能等价。

**B 类 28（SQL 可执行 + owner 可解析；过滤/证据 owner 限定留 P1-3 G1/P1-4）**：`stocktake/create.ts`、`stocktake/discovery-validation.ts`、`stocktake/preview.ts`、`document-lifecycle/inbound-proof.ts`、`document-lifecycle/proof.ts`、`corrections/reversal.ts`、`corrections/evidence.ts`、`corrections/shipment-basis.ts`、`corrections/shipment-evidence.ts`、`corrections/summary.ts`、`document-lifecycle/preview.ts`、`document-lifecycle/shipment-proof.ts`、`outbound/original-actual.ts`、`stock/journal.ts`、`stock/movement-row.ts`、`stock/source-repository.ts`、`web-lists/stock.ts`、`outbound/read-models.ts`、`reports/anchors.ts`、`reports/analysis-ledger.ts`、`reports/diagnostics.ts`、`reports/projection.ts`、`reports/snapshot.ts`、`analysis/movement-query.ts`、`workbench/movement-query.ts`、`workbench/read.ts`、`notifications/source-alerts.ts`、`master-data/references.ts`。
B 类在 G0 单默认货主期间按 `(warehouse, product)` 读写不会撞行；盘点回写已加唯一 owner 解析与歧义 422；其余 owner 过滤按 P1_1 §2.3「最迟 P1-3 G1/P1-4」执行，未在本批伪装成已完成。

**C 类 4（核对不改，登记理由）**：`stock/window.ts`（按仓水位语义不变）、`stocktake/window.ts`（读 `stock_journal` 水位与盘点锁仓窗口，按仓语义不变；t5 补列）、`db/correction-migration.ts`（011 down 只用 `correction_id`）、`maintenance/baseline.ts`（P1-1 不改；032 后含 `owner_code` 的旧基线指纹不可比，P1-1 报告标注，027 基线重建时补 owner）。

**另改（不计入 45）**：`db/migrate.ts`（登记/守卫）、`db/owner-migration.ts`、`db/seed-masters.ts`（`master_owners`）、`db/search-text-migration.ts`（022 down 兼容新旧表名）、`features/master-data/*`、`features/inbound/*`、`features/outbound/plans|rows|shipments`、`features/web-lists/inbound.ts`、`features/analysis/*`、`features/audit/*`、`features/reports/normalize.ts`。

## 6. 验证与证据

| 项目 | 命令 | 结果 |
|---|---|---|
| 迁移演练 | `npx tsx scripts/owner-base-rehearsal.ts` | PASS（见 §3） |
| 单测（新增） | `npx tsx --test apps/api/tests/owner-base.test.ts` | 2/2 pass |
| 类型/构建 | `npm run typecheck`、`npm run build` | 均 exit 0（2026-11-28；构建产物 `apps/web/dist`） |
| 项目测试 | `npm run test` | **708/708 pass，exit 0**（API 632 + 小程序/design-tokens/hover-tooltip；2026-11-28） |
| 完整 E2E（t4） | `npx playwright test` | **360/361 pass**（39.7 分钟）；唯一失败 `boundary.spec.ts` B4a R1 为 strict-mode 同时匹配 2 个 `B4A-Web改后车号`（编辑表单/关键信息），t8 限定 `关键信息` region 后 `--repeat-each=3` 6/6，t9 独立复跑 6/6，合计 **12/12**；无货主/编码相关失败 |
| 契约生成 | `npm run openapi` | 已重新生成 `docs/api/*` |
| Web 截图 | — | 未做：本批不改版式，仅隐藏货主编码/改字段标签；未迁移开发样本库，无可用的已迁移预览库；按 `AGENTS.md` 不为截图改测试基础设施 |

### 6.1 完整测试

- `npx tsx --test apps/api/tests/*.test.ts`：**632 tests / 632 pass / 0 fail**，耗时约 24.6 分钟（临时库 `maozhi_test_*`，不写开发样本库）。
- 迁移相关重点：`owner-base.test.ts` 2/2；032 up/down 演练脚本 PASS；020/030/031 迁移回退测试在 032 后仍按各自目标迁移回退（测试按 030/031/020 结构直接造守卫数据，避免 032 down 承载迁移后新建入库单）。
- 既有夹具适配：restated/report-derived/e2e-list/e2e-source/stock-aging/stocktake-volume/handoff 等写入 `owner_code`；`master_suppliers` 引用改 `master_owners`（仍在 030/031/022 结构上验证的旧迁移测试除外）。
- `npm run test`：**708 tests / 708 pass / 0 fail，exit 0**（含 API 632、小程序、design-tokens、hover-tooltip；耗时约 24.2 分钟）。

### 6.2 LOW 修复（t5）

- **LOW1**：`db/owner-migration.ts` 的 down 拒绝文案改为「拒绝回退：入库单缺少原货主编码留证，无法恢复 supplier_code」，零「供应商」。
- **LOW2**：§5 A 类已注明 `shipments/create.ts`、`stocktake/post.ts` 本身无需改 SQL：owner 经上游 `Detail.ownerCode` / 盘点唯一 owner 在 posting 层传递，功能等价。
- **LOW3**：P1_1 §2.3 补列 `features/stocktake/window.ts`（C 类）并把计数修正为 45 = A13/B28/C4（39 直接 SQL + 6 写入口）。
- **LOW4**：`GET /master/owners`（列表与详情）不再返回 `legacyCode`；`suppliers` 兼容别名同样不返回。**契约豁免**：`masterItemSchema.legacyCode` 仍保留可选字段，因为客户/仓库仍需要显示其老 ERP 编码；该字段为跨目录共享的可选字段，owner 响应主动省略，不加界面列、不加导出。回归见 `owner-base.test.ts`（owner 列表/详情断言无 `legacyCode` 键）。

### 6.3 E2E 适配（t5）

- 按 `P1_2_OWNER_FILTER_SPEC.md` §8.1 的 16 spec + 2 helper/fixture 清单，把「供应商」定位改为「货主」、`supplier/supplierName/supplier_code` 改为 `owner/ownerName/owner_code`，并去掉货主编码可见断言；`master-numbering.spec` 改为 `owners` 路由 + 货主页签 + 无码无复制；`analysis-dashboard-fixtures` 排行键改 `owners`、夹具名改「合成货主」。
- `master-option-columns.spec`：货主候选按 3 列（名称/编码占位/联系人地址）且无复制按钮断言；商品分类 1280 原 30 s 默认超时改为单例 60 s 后通过（实测单例 4.4 s，属抽屉动画/首次渲染超时而非产品性能问题）；该 spec 12/12 通过。
- 032 后 E2E 直接 SQL 夹具补 `owner_code`（`inventory-helpers`、`stocktake-helpers`、`stock-movements`、`numbering`、`inbound-list-chips`、`document-list-filters`、`inbound-detail-c`），入库历史行同时补 `legacy_supplier_code`；API 请求仍保留旧 `supplierCode` 以覆盖兼容别名。
- 受影响 16 spec 最终 **58/58 pass**（`.local/e2e-affected-final.log`）。
- 完整主套件首轮（与 `npm run test` 并发）356/361；5 个失败全部在非本轮清单 spec（`app-header` 滚动、`list-ux-a-resize` 长任务阈值 ×2、`reports-charts` 日期预设 ×2），单独重跑 `app-header + list-ux-a-resize + reports-charts` **18/18 pass**，判定为并发负载抖动（长任务 78/99 ms、滚动/日期用例均恢复），登记为已重跑排除，不涉及货主断言。
- 未写开发样本库；E2E 使用 `scripts/e2e-api.ts` 随机临时库。
- 本批重跑：`npm run test` **708/708 pass、exit 0**；`npm run build` exit 0；`git diff --check` exit 0。
- 说明：`合成供应商` 仅保留为种子/夹具中的**货主名称数据**（不是界面标签或定位），t1 保留它是为了不改变 B5d-2 的已发布报表字段基线；页面、表格、选择器与筛选的定位词全部为「货主」，货主编码与 `legacyCode` 均不展示。若后续要求夹具数据也零「供应商」，需同时改 `seed-test.ts` 与 B5d-2 基线，属数据口径变更，不在本批静默执行。

### 6.4 t4 收口复跑（2026-11-28）

- `npm run test`：**708/708 pass，exit 0**（耗时约 25.95 分钟；日志 `.local/t4-test.log`）。
- `npm run build`：exit 0（`.local/t4-build.log`）。
- 完整 E2E：`npx playwright test` **360/361 pass**（39.7 分钟；`.local/t4-e2e.log`）。唯一失败 `boundary.spec.ts:11 B4a R1` 是 strict-mode 同时匹配 2 个 `B4A-Web改后车号`（编辑表单与关键信息区域）；t8 改为在 `关键信息` region 内断言，t8 `--repeat-each=3` **6/6**，t9 独立复跑 **6/6**，合计 **12/12**（`.local/t8-boundary-repeat3.log`、`.local/evidence/t9-boundary-repeat3-*.log`）；全部货主、编码与货主页签断言通过。
- t5 记录的另一组首轮抖动（356/361，app-header/list-ux-a-resize×2/reports-charts×2，单独 18/18）保留为历史记录；t4 完整串行复跑未复现这 5 项。
- 已按用户授权合并 master：merge `f1e78ff`（代码 `747e36d` + 收口文档 `ea69c0a`），origin/master 同步 `f1e78ff`；开发样本库仍 031。

## 7. 未做与后续

- **未应用开发样本库**：`maozhi_dev_sample` 仍为 031 结构；按用户要求「不写开发样本库」，本批只在临时克隆库演练。应用开发库需用户确认 + 备份 + 指纹。
- **未做页面货主过滤**（P1-4）、未做 P1-3 G1 盘点歧义发布门禁与 033 收紧（`outbound_orders.owner_code NOT NULL`、删除默认货主回退）。
- **E2E 已完成本批适配**：16 spec + 2 helper 见 §6.3，受影响 58/58 pass；完整主套件以 **t4 的 360/361** 为主证据（唯一抖动 boundary B4a R1，单独重跑通过）；t5 的 356/361 是并发负载下的历史记录，不作主证据。`npm run test` 不含 E2E，E2E 需单独执行。
- **B 类 28 的 owner 过滤/证据限定未做**：只保证单默认货主下正确，按 §2.3 最迟 P1-3 G1/P1-4。
- **027 备份基线**：032 后 `stock`/`stock_journal` 含 owner 列，旧基线指纹不可比；P1-1 未改 `maintenance/baseline.ts`，重建基线时补 owner。
- **实体设备/生产验收**：未做，也不在本批承诺。
- 迁移 `down` 后 `master_code_counters.S` +1 与 `legacy_code` 回填保留（已接受差异），不追求「指纹完全一致」。

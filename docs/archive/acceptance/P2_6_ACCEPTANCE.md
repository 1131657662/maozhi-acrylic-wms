# P2-6 商品/批次 Excel 导入验收记录（P2_6_ACCEPTANCE）

> 批次：P2-6（P2 收尾批），规格 [P2_6_SPEC.md](../../P2_6_SPEC.md)。功能分支 `codex/p2-6-master-import`（起点 `master@1345725d`），迁移 **048**。
> **代码/L3 SHA：`da0d3c77`**（t6 修复 t4 F1–F5）；**L3 运行 HEAD：`e39b553a`**（仅在其上修 t7 nit 的文档改动，产品代码与 `da0d3c77` 一致）；t5 收口只改 docs/.dsh。
> **状态：P2-6 已完成并按用户批准的 FL-13 例外以 `--no-ff` 合并 master（merge `c905df6e`，parents `1345725d` + `24e72236`；origin/master 同步 `c905df6e`；2026-12-04）；合并后收尾在 `codex/p2-6-closeout`（仅 docs/.dsh）。未写样本库 `maozhi_dev_sample`。**
> 评审链：t4 独立验证 **needs_revision**（2 medium + 3 low，均有复现）→ t6 修复 F1–F5 → t7 复审 **verdict=pass**。实现口径：`DECISION_LOG`「多货主 P2-6 实现批」P2-6-048/FLOW/TPL/VALID/CONFIRM/WEB/IMPORT-FIX。

## 1. 结论

| 项 | 结论 |
|---|---|
| 交付状态 | **已完成并合并 master（FL-13 例外）**：t1 规格/048 → t2 API → t3 Web → t4 needs_revision → t6 修复 → t7 pass → t5 收口 → 用户批准以 FL-13 例外合并 `c905df6e` → t8 合并后收尾（仅 docs/.dsh） |
| 迁移 | **048**（`master_import_jobs` + `master_import_rows`）：预览任务与逐行暂存，只承载导入元数据；已确认导入拒绝 down；不写单据/库存、不改商品/批次既有结构；下一个可用迁移号变为 **049** |
| 预览库 | `maozhi_preview_ee33f6c8441a55c0` **048 已应用**（2026-12-04 09:28:04 UTC）；只读指纹不变：`stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` **846 行**、`stock_buckets` **0 行**、导入两表 **0 行** |
| L3（代码 `da0d3c77`，运行 HEAD `e39b553a`） | **单测 912/912 pass（41m5.7s，exit 0）**；**E2E 主套件 430 passed + 1 failed（50m32.4s，exit 1；唯一失败为既有 FL-13 `corrections.spec.ts:192` 日期面板时序）**；**目录套件 20/20 passed（5m28.1s，exit 0）**。**L3 主套件非全绿，按纪律不宣称通过、失败轮不重跑同 SHA 全量**；隔离 `corrections.spec.ts:192 --repeat-each=5` **5/5** 未复现，FL-13 保持 OPEN |
| 构建 / L0 | `npm run build` exit 0；`npm run check:preflight` exit 0（新增 token 0、禁用词 0、裸 DOM title 0）；`npm run openapi` 无 diff |
| 生成物 | `docs/api/openapi.json` / `ENDPOINTS.md` 已含 `/master/import/{kind}/{template,preview,jobId/confirm}`，旧 `POST /master/products/import` 已移除 |
| 合并状态 | **已按用户批准的 FL-13 例外以 `--no-ff` 合并 master：merge `c905df6e`（parents `1345725d` + `24e72236`），origin/master 同步 `c905df6e`**；合并后收尾 `codex/p2-6-closeout` 仅 docs/.dsh。**L3 未通过 ≠ FL-13 关闭**，FL-11/13/14 保持 OPEN |
| 不做 / 延期 | 期初/库存/单据/条码目录/货主/客户/仓库/车辆导入、导入更新或合并、等级落库、打印/导出勾选、端侧页面、多租户/RBAC/审批 |

## 2. 交付物

| 层 | 内容 |
|---|---|
| 规格 | `docs/P2_6_SPEC.md`：模板列（商品 10 核心列；批次 货主/品名/规格/批号/生产日期/产地/备注；均含 active 自定义字段列）、文件级/逐行校验、预览暂存、确认落库、错误行报告、24h 过期、幂等、权限/审计、Web 两入口（不新增路由/侧栏） |
| 迁移 | `apps/api/migrations/048_master_import_jobs.{up,down}.sql`、`apps/api/src/db/{migrate,master-import-migration}.ts`、`scripts/sql/verify-master-import.sql`、`apps/api/tests/master-import-migration.test.ts` |
| 契约 | `packages/contracts/src/master-import.ts`（kind/preview/confirm schema）、`audit-registry.ts` 增 `master.import`；P2-1 一次性导入契约与端点同批删除 |
| API | `apps/api/src/features/master-data/import/*`：模板下载、解析（xlsx/csv）、逐行校验、预览（job/rows，零业务写入）、确认（单事务只落预览通过行，复用 `createMasterItem`/`createBatch`）、错误码、readiness、`master.import` 审计 |
| Web | `apps/web/src/features/master-data/import/*`：三步抽屉（模板+上传 → 预览统计/逐行结论/错误行 CSV → 二次确认 → 结果并刷新）；商品页签「导入商品」与批次子视图「导入批次」；admin-only；不新增路由/侧栏 |
| 测试 | `apps/api/tests/master-import.test.ts`（10 例，含超长/软删/CSV 物理行号/并发确认）、`master-import-migration.test.ts`（1 例）、P2-1/角色矩阵改写；`tests/e2e/master-import.spec.ts`（5 例）+ `impact-map.json` |
| 文档 | 本记录、`P2_6_SPEC`、`P2_SPEC` §3.2/§3.3/§4、`MASTER_DATA_SPEC` §14.2/§14.3/§14.6、`MULTI_USER_SPEC` 权限矩阵、`DECISION_LOG` P2-6 节、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`docs/README`、`E2E_FLAKE_LEDGER`、`.dsh/features/master-data.md` |

## 3. 关键口径与不变量

1. **只建主数据**：预览只写 `master_import_jobs`/`master_import_rows`；确认只写商品/批次/自定义字段值/索引/审计；**不建单据、不写 `stock`/`stock_journal`/`stock_buckets`、不改计量模式与单据状态**。测试在预览与确认前后断言 `stock` 行数/包/吨、`stock_journal` 行数、入出库单计数指纹相等。
2. **两步式**：模板 → 预览（不落业务数据）→ 确认；确认单事务只落预览 `action=create` 行，错误行只报告不落库；任一预览通过行失效整笔 409 `MASTER_IMPORT_CONFLICT` 回滚、任务仍可重新预览；重复确认返回首次 `result_json`；并发确认不双写（自动化用例）。
3. **只新增不更新**：库内/文件内重复 SKU、外部编码、批号均判错误行；同 SKU/外部编码/批号判定与 034 唯一键、`assertProductIdentityFree` 同口径（**含软删/历史档案**），预览阶段即给可操作中文原因，避免「预览 ready → 确认 409 → 重预览仍 ready」循环。
4. **批次自动建商品（Q11）**：按「货主+品名+规格」复用启用商品；不存在且无同规格历史档案、商品对象无必填自定义字段时，预览标 `productAction=create`、确认自动建最小商品；商品停用/有必填商品自定义字段/有历史档案 → 错误行。**批次模板不含等级列**（等级属单据行/桶层 P3-3/P3-2），出现按未知列 422 并说明。
5. **行级健壮性**：超长货主/品名/规格（>200）只判本行错误（展示值截断到契约上限），不因单行让整份文件 422，其余正确行仍可确认；CSV 行号 = 源文件物理行号（空行/多行单元格不偏移）；批次日期晚于今天只提示不阻断。
6. **权限/审计/幂等/过期**：模板/预览/确认仅管理员（operator 403、Web 不渲染入口）；确认写 job 级 `master.import` + 逐行 `master.create`/`product-batch.create`；预览 24h 过期；048 未应用时 409 `MASTER_IMPORT_NOT_READY`。
7. **错误行报告**：逐行中文原因/提示；Web 抽屉内 Alert 直出服务端原文并提供「重新预览」；错误行 CSV 由前端生成（UTF-8 BOM，列 行号/货主/品名/规格/批号/原因，不含 UUID/内部键）。

## 4. 迁移 048 验证

- `master-import-migration.test.ts`：两表列/主键/外键/CHECK、确认态完整性、行级错误约束、级联删除、未知 actor 拒绝；`up → down → 再 up` 结构一致；down 在已确认导入时拒绝、仅预览/过期预览可回退；库存/流水指纹不变（1/1 pass）。
- `scripts/sql/verify-master-import.sql` 在预览库执行：两表/PK/2 FK/11 CHECK 就位；任务与行计数一致、确认完整性、JSON 合法、错误行有原因、孤儿行等完整性检查全 0；库存/单据指纹 127 行/4637 包/1393.1562 吨、journal 846 行（证据 `preview-048.json`、`verify-master-import.json`）。
- 048 仅新增两表；已确认导入保留为证据，回退会拒绝；预览中任务属暂存数据。

## 5. 验证证据

### 5.1 L3（代码 `da0d3c77` / 运行 HEAD `e39b553a`）

| 项 | 结果 |
|---|---|
| 完整单测 `npm run test` | **912/912 pass**（fail 0，2465731.98 ms / 41m5.7s，exit 0） |
| 完整 E2E `npm run test:e2e` | 主套件 **430 passed + 1 failed**（3032.4s / 50m32.4s，exit 1）；目录套件 **20/20 passed**（328.1s / 5m28.1s，exit 0）；总 exit 1 |
| 唯一失败 | `tests/e2e/corrections.spec.ts:192` P3-0c 更正业务日期（既有 **FL-13**，OPEN）：`revealDate` 找不到 `title="2026-12-02"` 的日期单元格，属 antd 日期面板时序；与本批导入改动无交集 |
| 隔离复现 | `npx playwright test tests/e2e/corrections.spec.ts:192 --repeat-each=5 --workers=1` → **5/5 passed**（1.1m，未复现） |
| 纪律 | 同 SHA 同条件只跑一次常规 L3；失败轮冻结证据、不重跑全量；**L3 未通过 ≠ FL-13 关闭**；是否以 FL-13 例外合并由用户判定 |

证据（`.local/`，不进 Git）：`.local/evidence/p2-6-l3-r1/`（`p2-6-l3-test.log`、`p2-6-l3-e2e.log`、`main.log`、`catalog.log`、`summary.json`、`report.json`、`corrections-*` error-context/截图、`fl-13-repeat5.log`、`sha.txt`、`preview-048.json`、`verify-master-import.json`、`build.log`、`preflight.log`、`openapi.log`）。

### 5.2 定向 API / E2E / 回归（实现批）

| 项 | 结果 |
|---|---|
| `master-import.test.ts` | 10/10：模板（含自定义字段列/说明表/标签重复 422）、预览不落库、确认只落通过行、审计 1+2、重复确认幂等、批次复用/自动建商品/XLSX 日期/等级列 422、文件级 6 类 422、逐行校验、确认冲突/过期/类型/404、必填商品字段阻断、**F1 超长只判本行**、**F2 软删重复无循环**、**F3 CSV 物理行号**、**F5 并发确认不双写** |
| `master-import-migration.test.ts` | 1/1 |
| `product-sku-identity.test.ts` | 7/7（原 P2-1 导入用例改写为两步式，保留 SKU/外部编码/分类/别名/未识别列覆盖） |
| `account-role-matrix.test.ts` | 3/3（operator 对模板/预览/确认三端点 403、admin 不被 403） |
| `tests/e2e/master-import.spec.ts` | 5/5（商品全链路、批次自动建商品/复用/错误行、文件级 4 类含 2.5MB、确认冲突整笔回滚并重预览、operator 不渲染入口） |
| 受影响 E2E（t3） | accounts/product-batches/custom-fields/custom-field-values/custom-field-search/master-search/master-b6a/master-first-page/owner-filter/product-code-hidden **36/36** |
| 构建/L0/生成物 | `npm run build`、`npm run check:preflight` exit 0（新增 token 0/禁用词 0/裸 DOM title 0）；`npm run openapi` 无 diff |

### 5.3 预览库只读核对

`maozhi_preview_ee33f6c8441a55c0`：048 `applied`（2026-12-04 09:28:04 UTC）；`master_import_jobs`/`master_import_rows` 已建、0 行；`stock` 127 行/4637 包/1393.1562 吨、`stock_journal` 846 行、`stock_buckets` 0 行——本批未写预览库业务数据、未写样本库。

## 6. 已知边界与非阻塞项

- **L3 主套件非全绿**：唯一失败为既有 **FL-13**（OPEN）复发；隔离 repeat5 5/5 未复现；不据此关闭、不宣称 L3 通过。FL-11/FL-09/FL-14 本轮未复现但保持 OPEN；FL-15/16 已关闭；未新增 FL。
- **t4 findings 已关闭**：F1/F2/F3 代码与用例、F4 文档/台账/权限矩阵、F5 并发用例均已在 `da0d3c77` 修复；t7 复审 pass（仅 t7 nit「软件删」错字，t5 已修）。
- **AF-P2-4-2 关闭**：商品/批次导入模板已包含启用自定义字段列并做必填/类型校验，不再因「无字段列」整批 422；关闭登记见 `AUDIT_FINDINGS` AF-P2-4-2。
- **Web 失败提示偏差已入规格**：抽屉内 Alert 直出服务端原文（统一错误映射会把含 .xlsx/行号/可用列的原因降级为通用提示），请求失败仍上报全局错误通知。
- 预览与确认的「业务写入」边界、只新增不更新、批次自动建商品的最小字段范围见 §3；不把本批写成「库存/期初导入可用」。

## 7. 不做（本批明确排除）

期初/库存导入、单据导入、条码目录导入（P4-6）、货主/客户/仓库/车辆/联系人导入、导入更新/合并既有档案、等级落库（P3-3/P3-2）、打印/导出勾选、行级对象独立列表、多租户/RBAC/审批、端侧页面；不写样本库；不自行合并 master。

## 8. P2 收尾验收映射（`P2_SPEC` §4.2 E 组 19–26）

| 验收项 | 证据 |
|---|---|
| 19 模板可下载、含启用自定义字段列、不含 UUID/货主编码；标签重复 422 | `master-import.test.ts` 模板用例、`master-import.spec.ts` 模板下载 |
| 20 文件级错误整文件 422；逐行错误不阻塞正确行；文件内重复只允许首行；预览零业务写入 | `master-import.test.ts` 文件级/逐行用例、E2E 文件级用例、预览前后指纹断言 |
| 21 确认只落通过行、单事务、错误行不落库、批次复用/自动建商品 | `master-import.test.ts` 商品/批次确认用例、E2E 批次用例 |
| 22 重复确认幂等、并发不双写、冲突整笔回滚、过期/跨类型/404 | `master-import.test.ts` 幂等/冲突/F5 用例 |
| 23 模板/预览/确认仅管理员，仓管员 403 且 Web 不渲染入口 | `account-role-matrix.test.ts`、E2E 权限用例 |
| 24 批次模板无「等级」列（出现 422 说明）；生产日期晚于今天只提示 | `master-import.test.ts` 批次用例 |
| 25 只新增不更新；库内同 SKU/批号判错误行（含软删/历史档案） | `master-import.test.ts` F2 用例（商品+批次） |
| 26 Web 两个入口、模板/预览/错误行 CSV/确认/刷新；不新增路由/侧栏；1440/1280 无整页横向滚动 | `master-import.spec.ts` 5/5 + `.local/evidence/master-import-{products,batches}-{1440,1280}.png` |

## 9. 交接

- **合并已完成**：`c905df6e`（parents `1345725d` + `24e72236`），origin/master 同步；代码/L3 仍为 `da0d3c77`（运行 HEAD `e39b553a`），L3 数字不变（单测 912/912、E2E 主 430/431 FL-13 + 目录 20/20）。**FL-13 例外不关闭 FL-13**：FL-11/13/14 保持 OPEN，后续再遇仍按 `E2E_FLAKE_LEDGER` §1.1 处理。
- 合并后收尾只允许 docs/.dsh，不再改产品代码、不再合并 master；`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`DECISION_LOG`、`E2E_FLAKE_LEDGER` 与 `.dsh` 已回填合并状态。P2 阶段侧栏六组 15 项、27 条路由保持不变（本批未新增路由/侧栏）。
- 下一批：**P3-0e / P3-1 / P3-2**（按批次表顺序推进；P3-1 前置 F2 硬门禁、P3-2 依赖 P3-1 与 044 已合并）。P2-6 为 P2 收尾批，P2 商品/批次/字段/导入能力已全部合并 master。

修订记录：2026-12-04 首版（P2-6 收口：L3 `da0d3c77`/运行 HEAD `e39b553a`；单测 912/912、E2E 主 430/431（FL-13）+ 目录 20/20；048 已应用预览、指纹不变；未合并 master）。

修订记录：2026-12-04 t8 合并后收尾：P2-6 已按用户批准的 FL-13 例外以 `--no-ff` 合并 master `c905df6e`（parents `1345725d` + `24e72236`，origin/master 同步）；代码/L3 `da0d3c77` 与数字不变；FL-11/13/14 保持 OPEN；下一批 P3-0e/P3-1/P3-2；本修订只改 docs/.dsh。

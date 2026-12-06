# P2-1 实现验收记录（P2_1_ACCEPTANCE）

> 状态：**已按用户授权以 `--no-ff` 合并 master（merge `03c09e6`，代码 HEAD `e0f6a5a`），`origin/master` 同步 `03c09e6`；合并后收尾在 `codex/multi-owner-p2-1-closeout`（仅 docs/.dsh）**。分支 `codex/multi-owner-p2-1`（起点 `master@67bba7e`），收口提交 `71fe969`（其后仅 docs-only 引用修正与合并后收尾，无代码改动）。评审链：t2 独立验证（判 failed，提 T2-1 blocker + T2-2…T2-6）→ t5 修复 → t6 复核（判 failed，提 T6-1…T6-3）→ t7 修复 → t8 二次复核 pass → t3 评审 pass → t4 收口 → t9 最终复核 pass → t10 合并后收尾。
> 规格：[P2_SPEC.md](../../P2_SPEC.md) §2/§3.1/§3.2/§4.2/§4.3、[MASTER_DATA_SPEC.md](../../MASTER_DATA_SPEC.md) §14.2、[MULTI_OWNER_SPEC.md](../../MULTI_OWNER_SPEC.md) §4.1/§4.3/§14.3、[DECISION_LOG.md](../../DECISION_LOG.md)「多货主 P2-1 实现批（034 商品/SKU 身份）」。
> 口径优先级：`AGENTS.md` → `DOMAIN_RULES.md` → `MULTI_OWNER_SPEC.md` → `P2_SPEC.md` → 本记录。

## 1. 本批理解（开工前结论，已按派发合同执行）

- **顺序固定**：① 先修/参数化 F1（`scripts/verify-owner-base.ts`）作为 034 开工门禁；② 再做迁移 034（商品/SKU 身份）；③ 同批做商品 API/契约与 Web 商品页签；④ 评审修复与二次复核。
- **做**：F1 期望值表 + required/informational + 库名参数化；034（`master_products` 增 `id`/`owner_code`/`external_code`/`unit`、UUID 身份、存量回填默认货主、重复清单、up/down、守卫、验收 SQL）；商品 API/契约（按货主/UUID/外部编码/分类/包装颜色/单位/状态查询、同货主同名同规格 422、外部编码货主内唯一、货主与 ID 不可改、停用守卫、导入逐行报错、按 UUID 读取）；Web 商品页签（列表/筛选/抽屉/新建分类/导入/停用，不新增侧栏与路由，货主不预选默认，内部 UUID 不展示）；小程序与 PDA 只改商品编码显示（t7 经队长确认同批修）。
- **不做**：批次主数据（P2-2）、自定义字段/字段配置（P2-3）、单据行 `batch_id`/`grade`/件重与选批（P3-3）、P3–P5/B9；不新增路由与侧栏项；不写样本库 `maozhi_dev_sample`；不合并 master。

## 2. 交付清单（提交与范围）

| # | 提交 | 内容 | 主要文件 |
|---:|---|---|---|
| 1 | `03c86c5` | **F1**：`verify-owner-base.ts` 改期望值表（`defaultOwners=1`、`newOwnerColumns=5`、`outboundOwnerNullable=0` 等 required；`legacyNull`/`docNonDefault`/`nonDefaultStock`/`legacySupplierMissing` informational）+ `--config/--database/--admin` 参数化 + 输出 032/033 迁移状态；未迁移库 `NOT_MIGRATED`、连接问题 `ERROR` | `scripts/verify-owner-base.ts` |
| 2 | `70ddb66` | **034**：`master_products` 增 `id CHAR(36) DEFAULT (UUID())`/`owner_code`/`external_code`/`unit`；存量 UUID+默认货主回填；三唯一键（`id` / `owner_code+name+model` / `owner_code+external_code`）+ `product_owner_fk` + 列表索引；重复清单先写 `product_sku_duplicate_report`(带主键) 再拒绝、不自动合并；down 双守卫（外部编码/非默认货主）；seed 与夹具适配；analysis movement 查询限定 `history.id`（新 `id` 列歧义）；新增验收 SQL | `apps/api/migrations/034_master_sku_identity.{up,down}.sql`、`apps/api/src/db/product-identity-migration.ts`、`migrate.ts`、`seed*.ts`、`features/analysis/movement-query.ts`、`scripts/sql/verify-product-identity.sql` |
| 3 | `f70594c` | **API/契约**：商品 `id`/`ownerCode`/`ownerName`/`externalCode`/`unit`/`updatedAt`；列表筛选（owner/UUID/外部编码/分类/包装/单位/状态，默认只看启用货主）；`PRODUCT_SKU_EXISTS`/`PRODUCT_EXTERNAL_CODE_EXISTS`/`PRODUCT_OWNER_IMMUTABLE`/`PRODUCT_ID_IMMUTABLE`/`PRODUCT_MODEL_REQUIRED`；按 UUID 读取；`POST /master/products/import`（xlsx/csv 逐行中文报错）；检索文本纳入 `external_code`（+ 测试 `product-sku-identity` 7 例） | `packages/contracts/src/master-data.ts`、`apps/api/src/features/master-data/*`、`apps/api/tests/product-sku-identity.test.ts` |
| 4 | `7da107d` | **Web**：`ProductTable`/`ProductEditor`/`ProductImportDrawer`/`useImportProducts`/`lib/product-label`；商品页签唯一主操作「新增商品」+「导入」；抽屉货主必填且建档后不可改、品名/规格必填、+新建分类、单位；停用二次确认与引用单号；内部 UUID 编码在选择器与单据行不展示 | `apps/web/src/features/master-data/*`、`apps/web/src/lib/product-label.ts`、`apps/web/src/features/{inbound,outbound,stock,stocktake,corrections,catalog,document-lifecycle}/*` |
| 5 | `16d225b` | 重新生成 `docs/api/openapi.json` 与 `ENDPOINTS.md`（商品身份、筛选、导入契约） | `docs/api/*` |
| 6 | `dbb2ad2` | **t2 修复**：T2-1（UUID 不展示，收敛到 `@wms/contracts/product-code`）、T2-2（筛选栏换行，1440/1280 可用）、T2-3（导入表头统一「商品分类/扎带颜色」+ 未识别列 422）、T2-4（`externalCode/unit` 空串归一 NULL）、T2-5（`b6b/stock-diagnostic` 补 `owner_code`）、T2-6（商品列表 `created_at DESC,code`） | `packages/contracts/src/{product-code,list-display,stock-journal}.ts`、`apps/web/src/**`、`apps/api/src/features/{master-data,stock}/*`、`apps/api/tests/*`、`tests/e2e/*`、`scripts/b6b/stock-diagnostic.ts` |
| 7 | `a7f900f` | **t6 修复**：T6-1（`catalog-handoff` 断言改「隔离验证商品 · TEST-ERP · 61 包」）、T6-2（`b6i/capacity.ts` 四处 INSERT 补 `owner_code`、入/出库单改 `owner_code`）、T6-3（小程序/PDA 商品编码显示改「品名 · 历史编码」） | `tests/e2e/catalog-handoff.spec.ts`、`scripts/b6i/capacity.ts`、`apps/miniapp/{utils,pages,tests}`、`apps/pda/.../ui/{ProductLabel,ScanScreen}.kt` + `ProductLabelTest.kt` |

范围统计：`master..HEAD` **107 个文件**（迁移 2、api-src 16、api-tests 27、web 29、contracts 5、scripts 8、E2E 11、miniapp 4、pda 3、docs/api 2）。新增行命中 `product_batches`/`custom_field`/`batch_id`/`grade`/`piece_weight`/`stock_bucket`/`print_config` 均为 0；无新路由与侧栏项（唯一新增 API 路径为 `POST /master/products/import`）。

## 3. 迁移 034 口径（本批定稿）

- **身份**：`master_products.id CHAR(36)`（`DEFAULT (UUID())`，存量 `UUID()` 回填）是内部 UUID 身份；`code` 保留为内部兼容别名（新商品 `code = id`），历史外键/URL/报表继续可用。
- **SKU 身份**：`UNIQUE(owner_code,name,model)`；`model` 列继续可空（002 首次导入的历史行没有规格，空值不参与唯一键比较），新商品由 API/界面强制填写规格。
- **外部编码**：`external_code` 可空可改、非空时 `UNIQUE(owner_code,external_code)`；空字符串归一为 NULL（不占用唯一键）；改名/改码留审计（`master.update` 前后值），历史单据显示保存时快照。
- **存量重复**：不自动合并。preflight 先把「同货主同名同规格」分组写入 `product_sku_duplicate_report`（带主键，供备份基线使用）再拒绝迁移；用户逐条处理后重跑即可通过（实测 kept=2）。
- **down 守卫**：已有商品填写外部编码或挂非默认货主时拒绝回退；`unit` 只影响展示，回退丢弃并登记为已接受差异。
- **展示口径**：内部 UUID 编码在界面/导出/打印一律不展示（`@wms/contracts/product-code` 的 `isInternalProductCode`/`productLabel`/`displayProductCode`；小程序 CJS 与 PDA Kotlin 各有一份同规则实现），历史人工编码作为辅助信息保留。

## 4. 验证证据（本批）

| 项目 | 命令 | 结果 |
|---|---|---|
| 空白检查 | `git diff --check` / `git diff --cached --check` | exit 0（t5/t7/t8 与 t4 均通过） |
| 类型检查/构建 | `npm run build` | exit 0（严格 typecheck + Umi 生产构建；t4 在最终代码重跑） |
| 项目测试 | `npm run test` | **726/726 pass，exit 0**（t8 在 `a7f900f` 跑全量；t4 在最终代码复跑，见 §5.1） |
| 迁移 up/down | `npx tsx --test apps/api/tests/product-sku-identity.test.ts` | 4 例覆盖 034：up/down/up、回填与计数不变、重复清单拒绝→处理后通过、down 守卫 |
| 迁移验收 SQL | `scripts/sql/verify-product-identity.sql` | 迁移后 `id`/`owner_code` 空值 0、`id` 唯一=行数、SKU 与外部编码重复 0、报告空、FK/索引齐全 |
| F1 门禁 | `npx tsx scripts/verify-owner-base.ts [--admin --database=…]` | 031 dev_sample → `NOT_MIGRATED` exit 1；034 克隆 → `PASS` exit 0（含 032 后新建货主 `legacyNull=1` 仍 PASS） |
| 商品 API/契约 | `product-sku-identity`（7）、`master-guards`（4）、`master-b6a`/`master-inventory`（4） | 全通过：同货主同规格 422、跨货主可建、外部编码唯一且可改、货主/ID 不可改、停用四类引用 422 带单号、导入逐行报错（CSV+XLSX）、列表倒序 |
| 受影响 E2E | `npx playwright test product-code-hidden master-b6a stock-source stock-adjustment stock-movements …` | `product-code-hidden` 2/2（新建 UUID 商品→入库确认→`/stock` 与来源页正文无 UUID）、`master-b6a` 2/2、stock 三项 6/6 |
| 目录套件 | `npx playwright test -c playwright.catalog.config.ts` | **20/20 pass**（t7 首跑 4.7m；t8 在 HEAD 复跑 15.5m，均 exit 0） |
| PDA | `apps/pda/gradlew.bat -p apps/pda testDebugUnitTest` / `assembleDebug lintDebug` | BUILD SUCCESSFUL；`ProductLabelTest` 3/3、`FactBuilderTest` 3/3；扫码协议/库存链路未改 |
| 小程序 | `npx tsx --test apps/miniapp/tests/*.test.cjs` | 5/5（新增：明细显示品名与历史编码、内部 UUID 不出现在页面数据） |
| 容量脚本 | `npx tsx scripts/b6i/verify-capacity.ts` | 四类列表 `total=100001`、导出均 422 `EXPORT_TOO_LARGE`（`.local/evidence/b6i-1/capacity.json`） |
| 全量 E2E（合并门禁） | `npx playwright test` + `npx playwright test -c playwright.catalog.config.ts` | 主套件首轮 369 passed / 5 failed（42.4m）→ 5 项隔离复跑 10/10 通过（2.5m）；目录套件 20/20（4.6m），详见 §5.2/§5.5 |

### 4.1 034 验收 SQL（迁移后克隆库）

```sql
-- 期望：identity_columns=4、id/owner_code 均 NOT NULL
SELECT COUNT(*) FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='master_products'
  AND column_name IN ('id','owner_code','external_code','unit');
-- 期望：均为 0
SELECT (SELECT COUNT(*) FROM master_products WHERE id IS NULL) id_null,
       (SELECT COUNT(*) FROM master_products WHERE owner_code IS NULL) owner_null,
       (SELECT COUNT(*) FROM (SELECT id FROM master_products GROUP BY id HAVING COUNT(*)>1) d) id_dup,
       (SELECT COUNT(*) FROM master_products p LEFT JOIN master_owners o ON o.code=p.owner_code WHERE o.code IS NULL) orphan;
-- 期望：0（同货主同名同规格、非空外部编码重复）
SELECT COUNT(*) FROM (SELECT owner_code,name,model FROM master_products WHERE model IS NOT NULL
  GROUP BY owner_code,name,model HAVING COUNT(*)>1) d;
SELECT COUNT(*) FROM (SELECT owner_code,external_code FROM master_products WHERE external_code IS NOT NULL
  GROUP BY owner_code,external_code HAVING COUNT(*)>1) d;
-- 期望：0（迁移成功时）
SELECT COUNT(*) FROM product_sku_duplicate_report;
```

完整脚本：`scripts/sql/verify-product-identity.sql`。

## 5. 结果与证据

### 5.1 完整测试（`npm run test`，最终代码）

- t8 在代码 HEAD `a7f900f` 跑全量：**726 tests / 726 pass / 0 fail，exit 0（29m）**（含小程序新增用例与 `product-code-display`）。
- t4 收口在最终代码（含 `tests/e2e` 适配与 docs/`.dsh` 更新）复跑：**726/726 pass，exit 0（25.6m）**，与 t8 结果一致、无跳过/取消；`npm run build` exit 0。日志 `.local/evidence/t4-full-test.log`、`t4-build.log`。

### 5.2 全量 E2E（合并门禁，t4）

| 套件 | 命令 | 结果 | 证据 |
|---|---|---|---|
| 主套件（API 4313 + Web 5176，独立临时库，374 tests） | `npx playwright test` | **首轮 369 passed / 5 failed（42.4m）**；5 项均已定位并隔离复跑通过（见 §5.5），其中 2 项是本批 UI 口径的 E2E 适配、3 项为长任务/拖拽类性能断言在高负载下的抖动 | `.local/evidence/t4-full-e2e.log`（首轮）、`.local/evidence/t4-e2e-rerun.log`（隔离复跑） |
| 目录套件（4312/5175，每例独立库，20 tests） | `npx playwright test -c playwright.catalog.config.ts` | **20/20 pass（4.6m）**（t7 4.7m、t8 15.5m、t4 4.6m 三次全绿） | `.local/evidence/t4-e2e-catalog.log` |

> `npm run test:e2e` 用 `&&` 串联两套件：主套件首轮有失败，链在首轮中止后未进目录套件，因此按项目既有做法分轮执行（同 P1-2/P1-3 记录口径），不写成「单轮全绿」。

### 5.3 独立验证与评审记录

| 阶段 | 结论 | 关闭项 / 备注 |
|---|---|---|
| t2 独立验证 | **failed** | 提 **T2-1（blocker，UUID 在多处 UI/导出/aria 直接显示）** + T2-2（筛选栏挤压）、T2-3（导入表头不一致/静默丢列）、T2-4（`externalCode=''` 撞唯一键）、T2-5（b6i/b6b 夹具缺 `owner_code`）、T2-6（按 UUID 排序） |
| t5 修复 | 提交 `dbb2ad2` | 编码展示规则收敛到 `@wms/contracts/product-code` 并修完 T2-1 全部位置 + T2-2…T2-6；受影响 E2E 与 724 例全量通过 |
| t6 复核 | **failed** | 提 T6-1（catalog-handoff 断言顺序未随 `productLabel` 更新）、T6-2（`b6i/capacity.ts` 夹具缺 `owner_code`/旧列名）、T6-3（小程序/PDA 仍展示商品编码） |
| t7 修复 | 提交 `a7f900f` | T6-1 断言改「隔离验证商品 · TEST-ERP · 61 包」并跑目录套件 20/20；T6-2 四处 INSERT 补 `owner_code` 并实跑；T6-3 经队长确认同批修小程序/PDA 显示（不改功能） |
| t8 二次复核 | **pass** | T6-1/T6-2/T6-3 关闭，T2-1…T2-6 关闭；全量 726/726、build 0、目录套件 20/20（同一 HEAD） |
| t3 评审 | **pass** | 范围/迁移/不变量复核通过；仅 2 条低风险 finding：**T3-1**（`docs/api/openapi.json` 过期 → t4 重生成并提交，已关闭）、**T3-2**（商品编码规则三份同构实现 → 三端用例已覆盖，登记为后续一致性校验，不返工） |
| t4 收口 | 本记录 | 重新生成 `docs/api`（T3-1 关闭）、写本记录、更新 `IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`/`DECISION_LOG`/`.dsh`、跑合并前全量 test/build/E2E |

### 5.4 t4 收口实测（最终代码）

| 项目 | 命令 | 结果 |
|---|---|---|
| 契约生成 | `npm run openapi` | 已重新生成 `docs/api/openapi.json`（库存流水行新增 `productName`，+21 行）与 `ENDPOINTS.md`（无差异）；**T3-1 关闭** |
| 全量测试 | `npm run test` | **726 tests / 726 pass / 0 fail，exit 0（25.6m）** |
| 构建 | `npm run build` | **exit 0**（严格 typecheck + Umi 生产构建，Build index.html） |
| 空白检查 | `git diff --check` / `git diff --cached --check` | **exit 0** |
| 全量 E2E | `npx playwright test` + `npx playwright test -c playwright.catalog.config.ts` | 主套件首轮 369/374 → 失败 5 项隔离复跑 10/10（§5.5）；目录套件 **20/20** |

命令输出摘要以 `.local/evidence/` 下日志为准（不入 Git）：

- `t4-full-e2e.log`：`npm run test:e2e` 主套件首轮完整输出（369 passed / 5 failed）；
- `t4-e2e-rerun.log`：5 个失败 spec 的隔离复跑（10 passed / 0 failed，2.5m）；
- `t4-e2e-catalog.log`：目录套件（20 passed / 4.6m）；
- `t4-full-test.log`：`npm run test` 全量（726/726）；
- `t4-build.log`：`npm run build`（exit 0）；
- `t8-full-test.log` / `t8-e2e-catalog.log` / `t8-e2e-main.log` / `t8-build.log`：t8 二次复核证据（同一代码 HEAD，可与本记录互相印证）。

### 5.5 主套件失败项定位与隔离复跑（t4）

| # | 失败项 | 定位 | 处理与复跑结果 |
|---:|---|---|---|
| 1 | `inbound-line-details.spec.ts` 入库三个下拉内建档 | **本批 UI 口径适配**：商品抽屉从「编码/名称/型号」改为「货主/品名/规格」，用例仍填旧字段 | 更新为选货主 + 品名 + 规格，并断言第二行不出现 UUID；复跑 **通过（6.6s）** |
| 2 | `outbound-editor-consistency.spec.ts` 下拉建档回填当前字段与第二行商品 | 同上：`createFromDropdown` 对商品仍填「编码/名称」 | 商品分支改为货主/品名/规格，并从 `POST /master/products` 响应取新商品 `code`（UUID）再断言计划行；复跑 **通过（11.4s）** |
| 3 | `b6i4-resize-performance.spec.ts` outbound 连续十次拖拽松手/保存长任务与最终列宽 | 长任务/列宽**性能断言**，首轮 40.2s；本批未改出库列表与列宽逻辑 | 隔离复跑 **inbound 36.4s / outbound 38.4s 均通过** → 判定为高负载下的抖动（全量单 worker 跑 42m） |
| 4 | `list-ux-a-resize.spec.ts` 体验A outbound 固定列/宽屏拖拽/DOM预览/长任务 | 同上（拖拽/long task 断言） | 隔离复跑 **inbound 9.8s / outbound 10.2s 通过** → 抖动 |
| 5 | `scan-paste-retry.spec.ts` F11 二百条粘贴分批重试 | 粘贴批处理与幂等复用，7.5–9.5s 区间；本批未改扫码工作台提交链路（仅商品编码显示） | 隔离复跑 **通过（7.7s）** → 抖动 |

> 结论：#1/#2 是本批商品抽屉口径的**测试适配**（改 `tests/e2e`，未改产品逻辑）；#3–#5 是长任务/拖拽/批量类断言在单 worker 全量负载下的**抖动**，隔离复跑均通过，与本批改动无因果关系。按 `AGENTS.md`「全量失败先隔离复跑，失败项与本批无关时记录抖动，不盲目重跑整轮」处理，不重复跑整轮主套件。

### 5.6 证据边界

- **代码完成**：是（已合并 master：merge `03c09e6`，代码 HEAD `e0f6a5a`，origin/master 同步 `03c09e6`）。
- **构建通过**：是（`npm run build` exit 0）。
- **本地库演练**：是（迁移 up/down、克隆库验收 SQL、F1 参数化门禁、容量脚本）；**未写开发样本库**（`maozhi_dev_sample` 仍 031，569 商品、无 `master_owners`）。
- **设备/真机/生产**：未做。小程序只有单测、PDA 只有 JVM 单测 + `assembleDebug`/`lintDebug` 构建通过，**不构成真机或现场验收**。

## 6. 未做与后续

- **未做**：批次主数据（P2-2）、字段配置/自定义字段（P2-3）、单据行批次/等级/件重与选批（P3-3）、P3–P5/B9；不新增侧栏/路由；未写样本库。P2-1 本身已合并 master（merge `03c09e6`），合并后收尾仅 docs/.dsh（`codex/multi-owner-p2-1-closeout`）。
- **后续（登记在 `AUDIT_FINDINGS`）**：T3-2 商品编码规则三份同构实现（contracts TS / 小程序 CJS / PDA Kotlin）建议补跨端一致性校验；「报表/库存筛选输入框按用户输入回显编码」彻底隐藏归 P2-6；`model` 列可空是历史兼容（新商品强制必填），若后续要把该列收紧，需另立迁移与台账。
- **合并事实与合并后待办**：P2-1 已按用户授权以 `--no-ff` 合并 master（merge `03c09e6`，代码 HEAD `e0f6a5a`，origin/master 同步 `03c09e6`）。**合并后的完整 `npm run test` 与 `npm run test:e2e` 复跑不在本次收尾范围（t10 只改 docs/.dsh），本记录不新增合并后全量证据**；合并前同一代码字节（`e0f6a5a`）的 t4 证据（test 726/726、build 0、主套件首轮 369/374 + 失败项隔离复跑 10/10、目录套件 20/20）是当前最新全量记录，合并后复跑按测试分层另行执行并记录。

## 7. 修订记录

- 2026-11-29：新建本记录（t4 收口）。代码 HEAD `a7f900f`，分支 `codex/multi-owner-p2-1`（起点 `master@67bba7e`），当时未合并 master。
- 2026-11-29：合并后收尾（t10，`codex/multi-owner-p2-1-closeout`，仅 docs/.dsh）。状态改「已合并 master（merge `03c09e6`、代码 HEAD `e0f6a5a`、origin/master 同步）」，评审链补 t9 最终复核与 t10 收尾；§5.6 证据边界（代码完成状态）、§6 合并事实与合并后待办同步；**AF-P2-1-1…13 与 T3-1 已关闭的结论不变**。

# P3-3a 单据行批次/等级/计量模式/具体件重 — 验收记录

> 批次：P3-3a（P3-3 第一段；件重桶层 P3-3b 才做）。迁移 **042**。分支 `codex/p3-3a-line-batch-grade`（起点 `master@2346e2d`）。
> 状态：**已按用户授权以 `--no-ff` 合并 master**：merge `3ace2b1`（parents `2346e2d` + `2187fd0`）；P4-1 Web 作业清单规格随后并入 docs merge `679b014`（parents `3ace2b1` + `fb2a809`），**origin/master 同步 `679b014`**；合并后收尾在 `codex/p3-3a-closeout`（仅 docs/.dsh）。代码最终 SHA `8c8a049`（t9 修 T7-1/2/3）+ 收口 docs `c9ce9fb`；t7/t10 复审 **verdict=pass**；**L3 在 `c9ce9fb` 一次通过：完整单测 838/838、E2E 主 402/402、目录 20/20（分别记录，§4）**。
> 预览：预览克隆 `maozhi_preview_ee33f6c8441a55c0` **042 已应用**（`state='applied'`）；库存指纹不变：`stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` 846 行（见 §6）；开发样本库 `maozhi_dev_sample` 未写。
> 日期：2026-12-02。评审链：t3 **needs_revision**（F1–F4）→ t5 `42addb8` → t6 **pass** → 用户更正商品层级（商品/型号 → 批号 → 等级）→ t4 `591b553` 修正 → t7 **needs_revision**（T7-1…5）→ t9 `8c8a049` 修 T7-1/2/3 → t10 **pass** → t8 收口 → 合并 `3ace2b1`。
> 关联：规格 [P3_3A_SPEC.md](../../P3_3A_SPEC.md)、`DECISION_LOG`「P3-3a …」P3A-1…16（P3A-10 旧口径保留为已废弃历史）、`IMPLEMENTATION_PLAN` P3-3a/P3-3b、`AUDIT_FINDINGS` P3-3a 段。

## 1. 交付范围

| 项 | 内容 | 归属 |
|---|---|---|
| **042 迁移** | `inbound_lines` 加 `batch_id`(可空)/`batch_no_snapshot`/`grade`(可空)/`measure_mode`(NOT NULL DEFAULT `package_tonne` + CHECK)/`piece_weights_json`；`outbound_lines` 加前四列；存量回填 `package_tonne`、批次/等级/件重 NULL；down 有业务证据时拒绝；**等级依附批次 CHECK**（`batch_id IS NOT NULL OR grade IS NULL`，两表）；FK(batch_id)→`product_batches(id)` + 索引 | t1/t4 |
| **契约/API** | 入库 `POST /inbound`、出库 `POST /outbound`/`PATCH /outbound/:id` 行接受 `measureMode`/`batchId`/`grade`（入库另 `pieceWeightsGrams`）；详情返回 `measureMode`/`batchId`/`batchNo`(快照)/`grade`；**`grade` 非空必须有 `batchId`，否则 422 `LINE_GRADE_REQUIRES_BATCH`**；批次归属校验在写行同一事务；批号快照服务端回填 | t1/t4 |
| **Web** | 入库登记/模板复制、出库新建与编辑行：批次（货主+行商品过滤）、**先批号后等级（未选批次等级禁用；切换/清空批次清空等级）**、等级（五常量建议+自由输入）、计量模式切换、入库件重明细弹窗（具体件重逐项、同重合并组、件数/总重自动统计）；详情行展示「批次 · 等级 · 计量 + 件重摘要」；不新增路由/侧栏，1440/1280 无整页横滚 | t2/t4 |
| **测试/证据** | 042 迁移/行为测试 12 例、新 E2E 3 例、等级依附批次四组合与 UI 联动、master-b6a 定位器修复、impact-map 映射、截图 8 张 | t1/t4/t5 |
| **B 收口** | 批次归属四类异常验收（两表分别计数 0 + 逐行清单）、编辑零写入/同事务、A 归 P3-3b 前置 | t4 |

明确不做：件重桶层 `stock_buckets`/按桶扣减（P3-3b）；`stock`→`stock_aggregate`（P3-1）；**A（product_id + 复合 FK）**；出库实发按桶（P4）；端侧（PDA/小程序）；P2-6 商品/批次导入（顺延 **043**）；等级主数据/质量状态机/件级追溯/标签；配置版本化、字段模板、货主分类、商品默认计量、离线版本冲突；合并 master。

## 2. 提交链（分支 `codex/p3-3a-line-batch-grade`，起点 `master@2346e2d`）

| 提交 | 内容 |
|---|---|
| `0665725` | t1 文档：本批理解 + 042 短规格 + 台账 |
| `d51842d` | t1：042 迁移/契约/API/测试/OpenAPI；批次等级可选、无区间档位、库存口径不变 |
| `0bcf34e`、`7e9dcc8` | 通用维度/具体件重澄清；批次与等级改为可选维度（按件重不强制批次） |
| `985104b` | t2：Web 行批次/等级/计量/件重编辑与详情展示 + 新 E2E + impact-map |
| `42addb8` | t5：master-b6a 定位作用域、impact-map 补 document-lines、等级候选收窄为常量、NULL 语义 |
| `d74196c` | t4：B 收口补四类异常验收（`LINE_PRODUCT_NOT_UNIQUE`、编辑零写入测试、验收 SQL §10） |
| `d0345cf` | t4 修复：完整明细格式换商品 422 `LINE_PRODUCT_NOT_EDITABLE`（删行/改数量仍 409）；HTTP 换商品零写入回归；软删商品两层验收（HTTP 409 / 函数 422） |
| `b20f029` | t4 文案修复：换商品提示统一「出库计划保存后不能更换明细商品」（不再提示删除后重加，删行本身 409）；plans.test 增加文案精确断言 |
| `591b553` | t4 等级依附批次修正：042 两个 CHECK、`LINE_GRADE_REQUIRES_BATCH`、Web 先批号后等级/切换清空、API/E2E/迁移测试与文档收回「等级独立」 |
| `8c8a049` | t9 修 T7-1/2/3：hydrate 不清空 grade、清空写 null、出库编辑提交不回退旧 grade；E2E 补模板复制回显/复制行/提交 payload、编辑回显、切批保存 grade=null（3/3） |
| 本记录提交 | t8 收口 docs：验收终稿/L3 数字、`DECISION_LOG` P3A-10 历史行 + P3A-14/15、`PRODUCT_MASTER` 定稿状态与三处后续、`MASTER_DATA_SPEC` 字段作用域、`MULTI_OWNER_SPEC` §5.4 无批号桶、`.dsh` 状态（docs-only） |
| merge `3ace2b1` | 用户授权 `--no-ff` 合并 master（parents `2346e2d` + `2187fd0`） |
| merge `679b014` | P4-1 Web 作业清单规格 docs merge（parents `3ace2b1` + `fb2a809`）；origin/master 同步 `679b014`；合并后收尾 `codex/p3-3a-closeout` |

### 2.1 T7/T9/T10 复审与修复（2026-12-02）

| 项 | 结论 | 证据 |
|---|---|---|
| T7 复审 | **needs_revision**（T7-1…T7-5） | t7 报告（修复前 SHA `d81d4ad`/代码 `591b553`） |
| T7-1 hydrate 误清 grade | 已关闭（t9 `8c8a049`） | `measure-fields.tsx` 首次 `undefined→batch` 视为 hydrate 跳过清空；E2E 模板复制等级回显、复制行保留、提交 payload 两行 grade 非空 |
| T7-2 清空/未提交混淆 | 已关闭（t9 `8c8a049`） | 清空写 `null`；`outbound/editor.tsx` 行已提交时 `extra===undefined ? 旧值 : (extra.x ?? null)`；E2E 切批保存 payload `grade:null`、详情无等级 |
| T7-3 E2E 覆盖缺口 | 已关闭（t9 `8c8a049`） | E2E 3 例扩断言：模板复制回显+payload、编辑页回显 batch+grade、既有 grade 行切批后详情 grade 为空；未删旧断言、未加 retry |
| T7-4 文档表述 | 已关闭（t8） | 验收表补 T7-1/2/3 与复审链；`.dsh` 模板复制/切换清空表述经 `8c8a049` 行为验证为真（见 §4 门禁） |
| T7-5 `DECISION_LOG` 历史行 | 已关闭（t8） | P3A-10 旧口径原文保留为「已废弃：被 P3A-13 取代」，新口径以 P3A-13 为准 |
| T10 复审 | **pass** | t10 报告（SHA `8c8a049`，仅 2 Web + 1 E2E；未改 API/迁移/契约） |

## 3. 功能验收清单

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 042 up/down/再迁移结构一致；存量回填 `package_tonne`、批次/等级/件重 NULL；有业务证据拒绝 down；库层 CHECK/FK（含**等级依附批次 CHECK** `batch_id IS NOT NULL OR grade IS NULL`，两表） | 通过 | `line-batch-grade-migration.test.ts` 3/3（含 CHECK 存在、入库/出库「有等级无批次」插入被库层拒绝）；临时库 `migrateUp` 实跑验收 SQL §1–3 |
| 2 | 批次归属四类异常**各自为 0**（两表分别计数 + 逐行清单）：①批次不存在 ②行商品不能唯一定位 ③批次与行商品不符 ④批次与单头货主不符 | 通过 | `verify-line-batch-grade.sql` §10：干净库全 0；注入四类各 1 且逐行清单命中；清理后回 0（`.local/evidence/p3-3a/verify-b-{clean,injected,after-cleanup}.log`） |
| 3 | 异常不得用清 NULL 掩盖：批次归属四类只在 `batch_id IS NOT NULL` 行统计，NULL=未分批（合法）；**等级有值但无批次由 §4/CHECK 单独计数为 0** | 通过 | 同上 §10 注释与干净/注入/清理三组结果；`line-batch-grade.test.ts` 批次可无用例通过 |
| 4 | 写入路径复用同一校验：入库建单、出库建单/编辑均走 `resolveLineBatch`。**两层分别验收**：HTTP 建单用软删商品 + 原批次 → 入库/出库均 **409 `MASTER_DATA_INACTIVE`**（主数据校验先拦，零写入）；函数/服务层直接调用批次校验 → **422 `LINE_PRODUCT_NOT_UNIQUE`**（0/多条可定位记录都拒绝，不猜、不跳过归属校验） | 通过 | `measure.ts`；`line-batch-grade.test.ts`「HTTP 软删商品 + 原批次建单…409」与「B 收口…」第 5 步；仓库无其他单据行写入口，导入/脚本沿用同一组 SQL 复核 |
| 5 | 编辑场景：单头货主不可改（422 `OWNER_NOT_EDITABLE`）；**完整明细格式换商品 422 `LINE_PRODUCT_NOT_EDITABLE`**（文案固定「出库计划保存后不能更换明细商品」，不得提示删除后重加；零写入、原批次/库存/revision 不变）；**删行/改计划数量仍 409 `PLAN_LINES_IMMUTABLE`**（既有 `boundary-http` 用例复跑证明未误伤）；`id` 格式严格对象不携带 `productCode`（传了按契约 422）；保留旧 `batchId` 不重验归属；**清空批次但保留等级 → 422 `LINE_GRADE_REQUIRES_BATCH` 且零写入**；跨货主批次与备注同请求时**整笔回滚**（同事务） | 通过 | `plans.test.ts`「完整明细格式换商品 422…」HTTP 回归；`boundary-http.test.ts` 既有 409 用例；`line-batch-grade.test.ts`「B 收口…」与「等级依附批次…」编辑清空用例；均断言 revision、批次/批号/等级/模式/备注/库存未部分写入 |
| 5a | 编辑归属校验与写行同事务：失败请求整笔回滚（备注/批次/等级/计量/库存均不变） | 通过 | 同上用例的失败后 DB 断言；`editOutboundPlan` 在 `db.transaction` 内校验 + UPDATE |
| 6 | 批次可选：空=未分批；件重允许无批次；停用批次不能新选、历史/停用后仅改备注可用 | 通过 | `line-batch-grade.test.ts` 批次可无/停用/保留旧批次用例；E2E 第 1 例 |
| 6a | **等级依附批次（商品/型号 → 批号 → 等级）**：无批号无等级允许；无批号有等级 422 `LINE_GRADE_REQUIRES_BATCH`；有批号无等级允许；有批号有等级允许；库层 CHECK 兜底；Web 未选批次时等级禁用、选择后可用、切换/清空批次清空等级；**hydrate（模板复制/编辑回填）不得误清等级；清空写 null，提交不回退旧值** | 通过 | `line-batch-grade.test.ts`「等级依附批次…」四组合 + 编辑清空；`line-batch-grade-migration.test.ts` CHECK 拒绝；E2E 第 1/2/3 例：disabled/enabled、切换清空、模板复制回显+复制行+payload、编辑回显、切批 payload `grade:null`（8c8a049；T7-1/2/3 已闭） |
| 7 | 等级：≤32、trim、空串→NULL、自由输入、无白名单；候选仅 `batchGradeSuggestions` 五常量（历史值后置，见 P3A-5） | 通过 | 契约/API 测试；`measure-fields.tsx` 仅常量；DECISION_LOG P3A-5 与 SPEC §3.2 一致 |
| 8 | 计量模式/件重：按包吨不得带件重明细；按件重入库件数=包数、Σ件重=总重量；具体件重逐项、100g 整数倍、单件 ≤2,000kg、单行 ≤10,000 件；无区间/档位 | 通过 | `line-batch-grade.test.ts` 4 类 422 + 边界；E2E 305.5×2+306×1 → 3 件/0.9170t |
| 9 | 单据快照：批号快照保存时写入，批次改名不回写历史单据；等级/计量模式随行保存 | 通过 | t3 独立核对（改名后详情仍 `REVIEW-042`）；`line-batch-grade.test.ts` |
| 10 | 库存口径不变：确认入库仍只写聚合层 `stock`/`stock_journal`，两表无批次/等级/层列、无 `stock_buckets`；库存与流水指纹零变化 | 通过 | `line-batch-grade.test.ts` 确认聚合用例；验收 SQL §8；t3 独立 `stock 6/1.8000→9/2.7170`、流水 1 行 |
| 11 | Web 行编辑/详情与布局：入库第二行、出库新建/编辑、详情元信息；1440/1280 无整页横滚；不新增路由/侧栏 | 通过 | 新 E2E 3/3（均断言两档无横滚）；截图 8 张 + `capture-meta.txt`（`.local/evidence/p3-3a/`） |
| 12 | 受影响回归与映射：master-b6a 修复后稳定通过；impact-map 补 `document-lines`、master-b6a 纳入 inbound/document-lines；`--base=origin/master --dry-run` exit 0 | 通过 | master-b6a 隔离 1/1 + `--repeat-each=2` 2/2；impact 单测 18/18；dry-run exit 0（主 118 + 目录 7） |
| 13 | L0/构建：`npm run build`、`npm run check:preflight` | 通过 | build exit 0；preflight exit 0（设计 token 新增 0） |
| 14 | L3 合并门禁：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别） | 通过 | `c9ce9fb` 一次：单测 **838/838**；主 **402/402**；目录 **20/20**；均 exit 0、flaky 0、无重跑（§4） |

## 4. 验证与 L3 证据

**定向验证（最终代码）**

| 命令 | 结果 |
|---|---|
| `npx tsx --test apps/api/tests/line-batch-grade.test.ts apps/api/tests/line-batch-grade-migration.test.ts` | **12/12 pass** |
| `npx tsx --test apps/api/tests/plans.test.ts apps/api/tests/boundary-http.test.ts apps/api/tests/line-batch-grade.test.ts` | **15/15 pass**（含完整明细换商品 422、既有 409 未误伤、软删商品 HTTP 409） |
| `npx playwright test tests/e2e/line-batch-grade.spec.ts` | **3/3 pass**（8c8a049 复跑）：未选批次等级禁用/选择后可用/切换清空；模板复制等级回显+复制行保留+提交 payload grade 非空；出库编辑回显 batch+grade、切批保存 payload `grade:null` 且详情无等级 |
| `npx playwright test tests/e2e/boundary.spec.ts` | **2/2 pass**（id 格式行 payload 已含 `batchId`/`grade`/`measureMode`，旧期望同步；编辑提交映射改动未影响离线补传/原正文） |
| `npx playwright test tests/e2e/master-b6a.spec.ts --grep "新建商品立即回填"` | **1/1 pass**；`--repeat-each=2` **2/2**（修复前 1/1 稳定失败，证据 `.local/evidence/p3-3a/master-b6a-before-fix.log`） |
| `npx tsx --test scripts/e2e-impact/*.test.ts` | **18/18 pass** |
| `npm run test:e2e:impact -- --base=origin/master --dry-run` | **exit 0**（无未映射路径） |
| `npm run check:preflight` / `npm run build` | exit 0 / exit 0 |
| `npx tsc --noEmit -p apps/web` + t9 定向（API 15/15、E2E 5/5） | **pass**（t10 复审记录；仅 2 Web + 1 E2E） |

**B 批次归属验收（临时库，`.local/evidence/p3-3a/`）**：干净库四类异常入库/出库均 0；注入（批次不存在/行商品不能唯一定位/批次与行商品不符/批次与单头货主不符各 1）后计数各 1 且逐行清单命中对应行；清理后回 0。异常只在 `batch_id IS NOT NULL` 行统计，清 NULL 不算修复。**等级依附批次**：§4 的 `*_grade_without_batch` 两表分别 0；库层 CHECK 拒绝「有等级无批次」插入。修正后在临时库（迁移 042 + seed）实跑 `verify-line-batch-grade.sql` exit 0：§2 列出两个 `*_line_grade_batch_chk`，§4 含 `inbound/outbound_grade_without_batch` 两列且为 0（`.local/evidence/p3-3a/verify-grade-batch.log`）。

**L3（t8 在 `c9ce9fb` 执行一次；主/目录分别运行、分别判定；无 retry）**

| 项目 | 命令 | 结果 |
|---|---|---|
| 完整单测 | `npm run test` | **838/838 pass，exit 0**（2079.3s；`.local/t8-l3-test.log`） |
| 完整 E2E 主套件 | `npm run test:e2e`（主配置） | **402 passed / 0 failed / 0 flaky，exit 0**（2911.1s；`.local/t8-l3-e2e.log`、`.local/e2e-artifacts/suites/main.log`） |
| 完整 E2E 目录套件 | `npm run test:e2e`（目录配置） | **20 passed / 0 failed / 0 flaky，exit 0**（299.8s；`.local/e2e-artifacts/suites/catalog.log`） |

> L3 口径：同一 SHA `c9ce9fb`、同一命令/worker/库口径一次；主套件失败不短路目录套件（本次两套件均 exit 0）；无 flaky、无需重跑。L3 SHA 含代码 `8c8a049` 与收口 docs `c9ce9fb`；本记录回填提交仅 docs。

> 历史说明：t4 在等级层级修正前曾跑过一次完整 L3（SHA `99f6f7e`）：完整单测 838/838 pass；E2E 主套件 401 passed + 1 failed（`boundary.spec.ts` 旧行 payload 期望未含 P3-3a 字段）、目录 20/20。该轮已因等级模型修正作废，仅作过程记录，**不构成 L3 通过**。

## 5. 已知边界与后续

1. **A 是 P3-3b 前置，不在 042**：A = `product_id` 落行 + 复合外键（行商品/单头货主一致）+ 有批次行 `product_id` 非空；**A 的完成时点 = P3-3b 使用件重库存之前**（先补 A，再启用按件重库存/桶层）。042 保持 B（服务端校验 + FK 只保证批次存在 + 验收 SQL §10 四类异常 0）。
2. 件重桶层/按桶扣减/库存页两层属 P3-3b；`stock`→`stock_aggregate` 属 P3-1；出库实发按桶属 P4。
3. **层级固定为 商品/型号 → 批号 → 等级**：无批号=无等级；P3-3b 桶键按「型号 + 批号 + 等级 + 具体件重」（**批次/等级可选**）：**无批号件重可建桶，无批号=无等级，不存在无批次的等级桶**。
4. 等级历史值候选、货主级维度开关、配置版本化/字段模板/货主分类/商品默认计量/离线版本冲突均后置（P3A-5/P3A-10/P3A-11/P3A-13）。
5. **后续专项（P3-3a 收口登记，均不在 042；DECISION_LOG P3A-15）**：①货主字段贯通 Web/两端；②无批号件重桶/旧聚合切换；③两端同单晚到重复复核。
6. **已按用户授权合并 master（merge `3ace2b1`；docs merge `679b014`，origin/master 同步 `679b014`）**；未写开发样本库 `maozhi_dev_sample`；预览库已应用 042、库存指纹未变（§6）。
7. 代码完成、构建通过、本机 L3 通过分别记录；不等于实体设备或生产验收。**FL-13 保持 OPEN**（本批未修复、L3 通过 ≠ FL-13 解决）。
8. 顺序：**P4-1 Web 作业清单 → P4-2 PDA/小程序接入 → P3-3b 件重库存**；P2-6 顺延 **043**。

## 6. 合并与预览记录（2026-12-02）

- **代码合并**：`--no-ff` merge **`3ace2b1`**（parents `2346e2d` + `2187fd0`），分支 `codex/p3-3a-line-batch-grade` 收口；代码 `8c8a049`、收口 docs `c9ce9fb`/`2187fd0`。
- **规格合并**：P4-1 Web 作业清单规格以 docs merge **`679b014`**（parents `3ace2b1` + `fb2a809`）并入 master；**origin/master 同步 `679b014`**；P4-1 → P4-2 → P3-3b 顺序已固定在 `IMPLEMENTATION_PLAN` 与 `PRODUCT_MASTER`。
- **合并后收尾**：`codex/p3-3a-closeout`（仅 docs/.dsh，不再合并）。
- **预览库**：`maozhi_preview_ee33f6c8441a55c0`（`.local/mysql/fixed-preview.json`，只读核对）——`schema_migrations` 中 `041_owner_roles`、**`042_line_batch_grade` 均 `applied`**；库存指纹 **`stock` 127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` 846 行，未被本批改变。
- **FL-13 保持 OPEN**：041 遗留的 E2E flaky，与本批无修复关系；本记录不因 L3 全绿而关闭它。

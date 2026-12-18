# P11 资料与配置组验收记录（MASTER-CONFIG-v1）

> 验收日期：2026-12-11。批次：**P11 资料与配置合并发布单元**（P11-1 分组 + 基础资料 + `/configuration` 壳与 058；P11-2 业务配置；P11-3 条码目录）。
> 基线：`master 51fee3fa`（P10 已合并；origin/master 同步）。子批工作区 `.local/p11-work` / 分支 `codex/p11-master-config`，最终子批 HEAD **`a261d599`**（T11，父 `4647f177`，仅 `migration-chain.test.ts` 补 058 down）。
> 候选分支 `codex/p11-candidate-r2`：`master 51fee3fa` → `--no-ff` 合并 `codex/p11-master-config@a261d599`（合并提交 `0b2e41ce`）→ closeout docs 提交（本文件、`DECISION_LOG` P11-21/P11-22 等回写）；**R2 候选 SHA 以该分支 HEAD 为准，L3 启动后冻结、不再追加提交（含 docs）**。R1 候选 `codex/p11-candidate`（`ed308695`）保留为历史失败记录，不用于本轮 L3。
> 证据边界：本记录只登记口径、结论与指针。组级 L3 执行数字、失败冻结与证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3/`（R1）、`.local/evidence/p11-l3-r2/`（R2）（均不进 Git）；设计审计报告与截图只落 `.local/p11-visual-audit.md` 与 `.local/evidence/p11-visual/`（不进 Git）。

## 1. 范围与不变量

- **4 入口设计、本批 3 项落地**：侧栏保持六组「组 → 项」两级；「资料与配置」组本批固定 **3 项**——基础资料 `/master-data`、业务配置 `/configuration`、条码目录 `/catalog`。**打印配置（B9 `/print-config`）不在本批**：不新增该路由/侧栏项/API/表/占位页（全仓 `print-config` 命中 0）；B9 落地时侧栏 22→23、路由 39→40，须另批登记台账并重跑侧栏 IA。
- **基础资料 6 页签**：商品/分类/仓库/客户/货主/车辆（`?tab=`，默认商品）；第 7 页签「字段配置」迁出；去掉商品/批次页面级双层视图（商品行「批次」打开 720px 行内抽屉，旧 `view=batches&productId` 深链兼容为打开该商品批次抽屉）；页头跨资料搜索、页签启用计数、数据质量提示、6 类导入/导出、停用前引用摘要；1280 默认列与右固定操作列。
- **业务配置 3 页签**：`/configuration?tab=dictionaries|fields|numbering`（默认字典）；业务字典只做 4 类（计量单位/包装类型/包装颜色/扎带颜色），无删除、同类型名称唯一、被引用只能停用、使用次数只读；商品表单四字段改字典下拉并做**新值/变更值**校验（422 `MASTER_OPTION_INVALID`），历史未改自由文本豁免；存量自由文本映射（admin，预览零写、应用单事务、不自动合并）；字段配置沿用现有 `custom-fields`；编号规则 RK/CK/GZ 只读（无编辑/PUT）。
- **条码目录**：`/catalog` 查询优先（货主必选 → 版本摘要 → 扫码/条码查询 → 条码/规格搜索与规格分组）；「管理目录」为 `?manage=1` 960px 抽屉（上传/候选差异/发布/版本历史/设备交接/旧目录），不新增路由/权限点；候选期扫码仍用当前版本；扫码/查询不参与库存、不写库存事实。
- **旧 URL 重定向**：`/master-data?tab=custom-fields` → `/configuration?tab=fields`（白名单透传 `keyword/status/objectType/dataType/page/pageSize` + hash）；`/system/document-numbering` → `/configuration?tab=numbering`（保留 hash、丢弃未知 query）；`replace`、不 404、不保留第二可见入口。
- **唯一迁移 058**：`058_master_config.up/down.sql` = `master_options`（4 类 CHECK、`display_order`、`active`、`memo`、`UNIQUE(type,name)`）+ `master_import_jobs.kind` 扩 6 类 / `rows.action` 增 `skip` / `skipped_rows` 与计数 CHECK；`migrate.ts` 注册 + down 守卫；旧库（未应用 058）字典接口 409 `SCHEMA_NOT_MIGRATED`、商品表单降级自由文本、5 类新 kind 导入禁用；**P12 顺延 059**。
- **不变量**：新增读接口只读（summary/search/references/export）；新增写仅字典（admin）、存量映射（admin）、导入扩展（admin，复用 048 链）；**无新角色/权限点**；不改库存/单据/审计/条码发布/编号发号写链；不改 `master_products` 身份、库存键、批次身份；不引入新 UI 库/字体；不改主工作区；未合并/未 push。

## 2. 实测计数（在候选 SHA 上复核，非推算）

| 项 | 基线 `master 51fee3fa` | P11 候选实测 |
|---|---|---|
| `apps/web/config/routes.ts` path | 38（含 `/*`） | **39**（`+1` `/configuration`） |
| `hideInMenu` | 14 | **15**（`/system/document-numbering` 改隐藏重定向） |
| 侧栏可见项 | 22（2/2/6/7/3/2） | **22（2/2/6/7/3/2）** |
| 报表分析入口 | 7 | **7** |
| `apps/api/migrations` | 114 个文件（57 组，最新 057） | **116 个文件（58 组，最新 058）** |
| `/print-config` / B9 实现 | 无 | **无（0 命中）** |

复核方法：`node` 读取 `apps/web/config/routes.ts` 的 `path:`/`hideInMenu` 计数 + `sidebar-menu/index.tsx` 的 `SIDEBAR_GROUPS` 路径计数；`git ls-tree` 统计 `apps/api/migrations` 文件数并核对 058 为最新、无 059；全仓搜索 `print-config` 为 0。业务页 37 = 22 侧栏 + 2 页头 + 13 隐藏。
**修正**：`TEAM_TEST_GOVERNANCE` §21.4 原写「115 个文件」，实测为 **116**（基线 114 + 058 up/down 两个文件），本记录与 §21.4 已按 116 回写。

## 3. 交付摘要

- **P11-1/2 后端与迁移（T3，`863bb8da`）**：058 迁移 + readiness/守卫；`GET /master/options`、`POST/PUT/PATCH`（admin 写、operator 读）；summary/search/references/export（CSV BOM、中文表头、≤20,000 行、超出 422）；6 类导入（模板/预览/确认，重复跳过、错误清单 CSV）；存量映射 preview/apply；编号 3 类只读；契约与 OpenAPI 同步。
- **P11-1/2 Web（T2，`cdee09a4`）**：基础资料 6 页签、字段配置迁出、720px 批次抽屉、页签计数/跨资料搜索/质量条、6 类导入导出、停用引用摘要、1280 默认列；`/configuration` 3 页签与旧 URL 重定向；商品表单字典下拉；侧栏「资料与配置」3 项两层；无 B9。
- **P11-3 条码目录（T4，`95ef8348`）**：`/catalog` 查询优先 + `?manage=1` 960px 管理目录（上传/差异/发布/版本/历史/交接/旧目录）；权限不扩大、不新增路由；候选期扫码用当前版本。
- **修复轮（T9，`4647f177`）**：车辆导出 `:id` 路由遮蔽（F-01）、客户/货主导出 quality 谓词（F-02）、导出 cf 过滤（F-03）、旧库商品导入不被 058 误禁用（F-04）、同名档案汇总文案与客户跳转（F-05）、旧 URL 白名单透传与 hash（F-06）。

## 4. 验证与评审（子批，非组级 L3）

| 轮次 | 对象 | 结论 |
|---|---|---|
| T1 | 规格/设计/子批拆分（`5ab553ca`） | requirements 通过；39/15/22/7 预期、唯一 058、字典 API/校验/存量映射、B9 排除、组级 L3 规则入文档 |
| T3 | P11-1/2 后端（`863bb8da`） | `check:preflight`/`build` 0；定向单测（058 up/down/再 up、字典 CRUD、映射、summary/search/references/export、5 类导入）通过 |
| T2 | P11-1/2 Web（`cdee09a4`） | `check:preflight`/`build` 0；定向 E2E **63 passed**；impact-map 18/18 |
| T4 | P11-3 条码目录（`95ef8348`） | `check:preflight`/`build` 0；catalog **22/22** + p5-3 7/7 |
| T6 | P11 独立 L2（`95ef8348`） | **未通过**：F-01 high（车辆导出 422）、F-02/F-03 medium（quality/cf 导出 500/422）、F-04…F-06 low |
| T9 | 修复（`4647f177`） | F-01…F-06 关闭；定向 E2E 20 passed、API 9/9、preflight/build 0 |
| T10 | 独立 L2 复验（`4647f177`） | **pass**：F-01/F-02/F-03 独立探针 200 且内容正确；F-04/F-05/F-06 由新用例与双宽截图复核；主套件 14 spec **65/65**；API **10/10**；preflight/build/typecheck 0；无新增 blocker/high/medium |
| T7 | Web/UX 评审 + 设计理念审计（`4647f177`） | **pass**：4 入口 IA（本批 3 项 + B9 另排）、6 页签、字段配置迁出、无批次页/720px 抽屉、业务配置 3 页签、旧 URL 重定向白名单、条码查询优先 + 管理目录权限不扩大、B9 排除、无写链、计数 39/15/22/7、唯一 058；设计审计 **aligned**、principle gap 0 |
| T11 | R1 测试 drift 修复（`a261d599`） | 仅 `apps/api/tests/migration-chain.test.ts`：057 前插入 `migrateDown`（058），保留原 057/056/055/054 四次回退、全部断言与指纹核对，不删/不放宽；隔离 `migration-chain` **2/2**、受影响链测试 **8/8**、无产品/API/迁移改动 |

子批只做冒烟 + 定向验证；完整 `npm run test` / 完整 `npm run test:e2e` 只在含 **P6+P7+P8+P9+P10+P11 累计代码 + T11 + 全部 closeout docs** 的候选 SHA 上执行（主/目录分别、`retries=0`、`workers=1`）。**R2 为本批第 2 次、也是最后一次组级 L3**（不做第 3 次）。

## 5. 设计理念审计

- **执行者/时点**：非实现者（T7 reviewer-web）在组级 L3 前执行；18 个页面/状态矩阵，1440/1280；参考 `.local/evidence/master-config-redesign/`（非像素标准）。
- **结论**：**通过（aligned，principle gap 0）**，无 blocker/high/medium；2 条 acceptable deviation、4 条 low residual（不阻断 L3/合并）。
- **acceptable deviation**：
  - **D1**：1280 客户/货主「状态」被右固定操作列覆盖，需表内横滚（操作列 220/300）；页面零横滚、操作完整、无数据/流程错误。建议后续收敛行内动作或前移状态列。
  - **D2**：条码目录版本摘要沿用三指标（版本/条数/规格），未显示更新时间；时间可进版本历史查看，不影响查询/发布语义。
- **low residual（不阻断 L3/合并，后续清理）**：
  - **F-01（low）**：1280 客户/货主「状态」被右固定操作列覆盖（操作列 220/300，需表内横滚；页面零横滚、操作完整），建议收敛行内动作或前移状态列并补 1280 断言。
  - **F-02（low）**：条码目录版本摘要沿用版本/条数/规格三指标，缺「更新时间」；时间可在版本历史查看。
  - **F-03（low）**：两处裸 `fontSize` 12 未走 token。
  - **F-04（low）**：商品表卡片标题「品名」与列名「商品」措辞不一致。
  证据 `.local/p11-visual-audit.md`、`.local/p11-t7-web-review.md`、`.local/evidence/p11-visual/`。

## 6. 组级 L3 与候选冻结

### 6.1 R1（`ed308695`）：未通过（测试 drift + 环境）

- **候选组成**：`master 51fee3fa` → `--no-ff` 合并 `codex/p11-master-config@4647f177`（`b62ef185`）→ closeout docs `ed308695`；含 P6…P11 累计 + docs，工作区 clean；候选建成时实测 39/15/22/7、迁移 116/058、B9 零实现。
- **完整单测**：**1043 passed / 1 failed / 0 skipped，exit 1**（约 69.0 分钟）。唯一失败 `apps/api/tests/migration-chain.test.ts:34`：用例从 `fixture('053_p51_trips_plan_changes')` 起写死 4 次 `migrateDown`（057/056/055/054）；P11 新增 058 后 4 次实际回退 058/057/056/055，054 表 `monthly_statement_documents` 仍存在，第 55 行断言失败。P11 已同步 `custom-fields`/`p5-2`/`p5-3`/`p6-2` 等迁移链测试加入 058，漏改 `migration-chain.test.ts`。干净 worktree 隔离复跑仍同点失败 → **确定性测试 drift（非产品）**；058 自身 up/down/再 up 与三重守卫在 `master-config-migration.test.ts` 通过。
- **完整 E2E**：主套件 **325 passed / 257 failed / 0 flaky**（5841.5s，exit 1）、目录套件 **21 passed / 1 failed / 0 flaky**（410.5s，exit 1）。根因是 R1 候选 worktree 的 `node_modules` 为指向 `p11-work` 的 junction，Umi Max MFSU vendor chunk 解析错误，页面 ErrorBoundary `render is not a function`（`mf-dep____vendor.*.js`）；E2E API 9063 请求 8996×200、无 401。同 SHA 在 `.local/p11-work`（真实 node_modules）隔离：`accounts.spec` **2/2 passed**、`catalog-handoff.spec` **1/1 passed** → **环境归因（非产品/非测试/非共享状态）**，不登记 FL。
- **证据缺口（如实登记）**：全量 `report.json` 与失败截图/error-context 在随后隔离运行 `accounts.spec` 时被 Playwright outputDir 覆盖；已保留 `main-suite.log`、`catalog-suite.log`、`suite-summary.json`、`e2e-api.log` 与隔离日志/trace 解包。R2 已按要求**先复制失败附件再隔离**。
- **处置**：T11 `a261d599` 仅改 `apps/api/tests/migration-chain.test.ts`（补 058 down，不删/不放宽断言；隔离 2/2、受影响链 8/8），无产品/API/迁移改动。

### 6.2 R2 候选与执行口径（第 2 次、最后一次 L3）

- **候选组成**：`master 51fee3fa`（含 P6+P7+P8+P9+P10 累计）→ `--no-ff` 合并 `codex/p11-master-config@a261d599`（合并提交 `0b2e41ce`）→ closeout docs 提交（本文件、`DECISION_LOG` P11-21/P11-22、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P5_HANDOVER_REGISTER`/`PAGE_INVENTORY`/`E2E_FLAKE_LEDGER`/`AGENTS`/`TEAM_TEST_GOVERNANCE` 回写）。候选含 **P6…P11 累计代码 + T11 + 全部 closeout docs**。
- **真实 node_modules 执行**：R2 L3 在 `.local/p11-work`（真实 `node_modules`，无 junction）上 checkout 候选 SHA 执行；启动前清理 `apps/web/node_modules/.cache/mfsu*` 旧缓存与 4313/5176/4312/5175、`maozhi_test_*`，**不使用 junction/旧 MFSU cache**。
- **L3 一次**：在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库）。任一失败即未通过。
- **冻结**：L3 启动后不改候选 SHA；**L3 通过后不追加任何提交（含 docs）**。失败冻结/分类/隔离（先复制失败附件再隔离）、`repeat5` 不覆盖首次失败；R2 为本批最后 1 次 L3，**不再自动第 3 次**；同 SHA 同条件只允许一次常规 L3。
- **结果落点**：L3 执行数字、主/目录 passed/failed/flaky、失败用例与断言、分类结论**只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3-r2/`**（不进 Git）；本记录提交时 R2 L3 尚未执行，执行结果以台账为准。
- **三个结论分离**：① 组级 L3 是否通过（SHA/命令/数字，见 `.local` 台账）；② 失败/flaky 是否可归因、是否关闭（`E2E_FLAKE_LEDGER`）；③ 是否可合并（用户明确批准 + 本验收记录 + 证据边界）。**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**；本批不关闭任何既有 FL。

## 7. 下游与未做

- **未做**：B9 打印配置（独立另排）、任意自定义枚举/多级字典/按货主隔离字典、批次独立页面、报表中心/收藏、逐字段默认/静默记忆、库存估值/ABC/效期、P12 系统管理与账号身份、PDA/小程序、新 UI 库/字体。
- **未合并/未 push**；合并、预览重建均需用户明确批准。实体设备与生产验收未做。
- 交接与回写：`DECISION_LOG` P11-21/P11-22、`IMPLEMENTATION_PLAN`「P11 资料与配置」执行状态、`PRODUCT_MASTER` 当前事实、`P5_HANDOVER_REGISTER` §17、`PAGE_INVENTORY` P11 注/行 10/14/26/39、`AGENTS.md`「P11 组级 L3」执行现状、`TEAM_TEST_GOVERNANCE` §21.5。

## P23 注记（2026-12-17，T1 Wave 0 收口补充；只增不改历史）

- **P23 资料与配置组专项整改与视觉重构**（详见 P23_SPEC、P23_ACCEPTANCE、DECISION_LOG P23-1…P23-22）在本组 P11 已合并基础上做 18 项整改 + 视觉重构（基础资料六页签 A、批次抽屉 B、业务配置四块 B、条码目录查询与管理目录 B）。**P11 历史结论、数字、D1/D2/F-01…F-06 原文保留不改**；P23 结果只记在 P23 文档与本注记。
- **与 P11 历史残余的关系（不写“已关闭”，只记 P23 改进项）**：P11 F-02/D2（条码目录版本摘要缺更新时间）→ P23 第 16 项要求概览展示 current.publishedAt（后端/契约已提供，前端补展示；缺失“发布时间待核实”，不替代为创建时间），若实施并验收后按 P23 证据关闭，不在此提前关闭；P11 F-01（1280 客户/货主状态被固定操作列遮挡）→ P23 第 10 项（列宽/状态前移，1440/1280 同屏状态+电话+关键操作，T9 复评）；P11 其他 acceptable deviation/D 项保留，由 P23 设计审计按场景记 aligned/acceptable deviation/principle gap。
- **P23 不纳入（既有规格缺口/后续项，不写已解决）**：G-01 同规格偏离 >10% 标黄；G-02 全局交接登记时间；G-03 目录关闭查询 422 现状注记（保留 P5_3 既有语义）。
- **P23 继承的公开约定**：P22 L3 暂缓、P22+P23 合并候选一次完整 L3（T7 唯一执行者）；FL 例外不默认继承；合并/推送/预览/迁移应用需用户另行批准；不改 P11 历史数字与结论。
## P23 注记（2026-12-18，T1 最终收口；只增不改历史）

- P23 资料与配置组专项整改与视觉重构：18 项 MC-01…18 全部整改并关闭（T8 t18/t22/t26/t28/t33/t34/t37/t41 pass）；A-01/S1–S3 关闭；G-01 不纳入（既有规格缺口，最终用户报告单列）/G-02/G-03 登记；M-01 多货主映射口径关闭（映射机制不变；新映射/迁移/全量增量/Excel 未实现待用户/设计确认）；T7 最终 L2 通过（t38 等效 136/136、31/31；t42 39/39）；T9 t43 复评 pass、PG=0（PG-1 closed）；AD-1（F-08 1280=7 vs 目标 9）/AD-6（200% 字段/编号横滚 1088/404）/AD-7 等残余待用户知悉（如坚持另议，不阻断本次 L3）。
- 最终候选 = 代码 `6514d95f` + docs `47835497` + P23 closeout docs（队长提交）；**P22+P23 合并 L3 由 T7 在最终候选 SHA 上执行一次完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库）；L3 未执行、不写 L3 通过**；P22 单独 L3 未执行；L3 前需用户批准；合并/推送/预览/迁移/用户验收需用户批准；FL 例外不默认继承（FL-05 关闭、FL-09/FL-20 OPEN）；L3 后不追加提交（含 docs）；L3 结果只落 `.local`/用户报告。
- **本批历史结论（含既有非全绿/例外/残余）不改、不默认继承、不追溯关闭。**
## P23 L3 R1 注记（2026-12-18，t47；append-only）

- P22+P23 合并候选 `d0b2622a` 第 1 次完整 L3 **未通过**：完整单测 **1163/1163 pass**（75.0m）；主 E2E **743 passed/4 failed**（87.7m，exit 1）、目录 **31 passed/0 failed**（10.1m，exit 0）；主未短路目录；总 exit 1（97m45s）；`retries=0`/`workers=1`/独立临时库/独占。
- 4 失败：① FL-09 既有 OPEN×2（`list-ux-a-resize` inbound/outbound longtask 54/51ms>50ms；隔离 repeat5 5/10；P23 未改该 spec/路径/`components/**`）；② 新增 p5-3×2（`ownerOption` 下拉未找到刚建货主；全量累计货主+选项窗口；隔离 repeat5 **10/10 通过** → 共享状态/测试隔离，非产品缺陷、非确定性；按纪律停下未自动第 2 次）。
- 用户决定（2026-12-18）：修 p5-3 测试隔离 + 第 2 次完整 L3；**批准 P23 的 FL-09 既有 OPEN 例外**（不关闭 FL、不写全绿、不继承 P5-3 旧例外；若第 2 次仅剩 FL-09 按**原始数字**交付候选）；**接受 AD-1/AD-6** 为可接受偏差/残余。
- 计划：T3 t45 → T8 t46 pass → T1 t47 → 新候选（`d0b2622a` + p5-3 测试修复 + T1 docs）→ T7 t48 第 2 次完整 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库）；**L3 未通过、不写通过；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；用户验收/合并/推送/预览/迁移需用户批准**。详见 `P23_ACCEPTANCE` §7.7/§7.8、`DECISION_LOG` P23-51/P23-52、`E2E_FLAKE_LEDGER` P23 段。
## P23 L3 R2 与第 3 次 L3 注记（2026-12-18，t50；append-only）

- P22+P23 合并候选 `23e446b8`/`b09902b8` 第 2 次完整 L3 R2 **未通过/不满足“仅 FL-09”交付口径**：完整单测 **1163/1163**（72.2m）；完整 E2E 主 **745 passed/2 failed**（88.9m，exit 1）、目录 **31/31**（9.4m，exit 0）；主未短路；**p5-3 修复验证 7/7**（R1 `:401/:459` 消除）；**R2 相对 R1 产品/API/契约/迁移零改动**。
- 失败 2：① **FL-09（用户批准 P23 例外内）**：`list-ux-a-resize` inbound 54ms；隔离 repeat5 inbound **1/4 过（1 passed/4 failed）**；保持 OPEN/不关/不写全绿；② **FL-05 复发（不在例外内）**：`inbound-list-toolbar:46` 第 54 行 Escape 关闭视图菜单后焦点未回「视图」按钮（Expected focused/Received **inactive** 5s）；**FL-05 已于 P21 关闭**；R1 同产品通过；R2 产品零改动；隔离 repeat5 **5/5 通过** → 环境/测试时序（焦点恢复），非本次改动引入的确定性回归；**需重开 FL-05**。
- **用户决定（2026-12-18）**：重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸；环境/测试时序）；**批准第 3 次完整 L3**（默认上限已到；原因：仅剩 FL-09 例外内 + FL-05 复发环境/时序，无新增产品/确定性缺陷）；判定口径：**仅 FL-09 与/或 FL-05 例外可为失败项 → 按原始数字交付候选，其他失败停下**；不自动第 4 次；新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 3 次完整 P22+P23 L3；**L3 后不追加提交（含 docs）**；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户。
- 详见 `P23_ACCEPTANCE` §7.9/§7.10、`DECISION_LOG` P23-53/P23-54、`E2E_FLAKE_LEDGER` P23 R2 段/FL-05 重开、`AUDIT_FINDINGS` AF-P23-13/14；**L3 未通过、不写通过**。
## P23 L3 R3 与第 4 次 L3 注记（2026-12-18，t52；append-only）

- P22+P23 合并候选 `00806e2e`（docs-only）第 3 次完整 L3 R3 **未通过/不满足“仅 FL-09 与/或 FL-05”交付口径**：完整单测 **1163/1163**（71.7m）；主 E2E **744 passed/3 failed**（101.3m，exit 1）、目录 **29 passed/2 failed**（14.5m，exit 1）→ 目录未全过；主未短路；p5-3 **7/7**；FL-09/FL-05 本轮未出现；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归。
- 失败：**FL-20 既有 OPEN**（`b6i4-resize-performance:27` inbound 70ms；隔离 repeat5 0/5）；**环境/负载超时 4 条**（`web-lists:40` stock/audit 30s；`catalog-upload-errors:15` fixture 60s、`:30` login heading 5s；隔离 10/10 通过；R1/R2 同产品通过）；均不在本轮批准例外内。
- **用户决定（2026-12-18）**：FL-20 保持 OPEN + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸）；4 条负载/超时按环境例外（**不改测试超时/断言**）；批准第 4 次完整 L3（默认上限已到；原因：R3 仅 FL-20 + 环境超时，无产品确定性缺陷）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按**原始数字**交付候选，其他产品/新增/确定性/目录失败停下；不关闭 FL/不写全绿；不自动第 5 次；新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 4 次完整 L3；**L3 后不追加提交（含 docs）**；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户。
- 详见 `P23_ACCEPTANCE` §7.11/§7.12、`DECISION_LOG` P23-55/P23-56、`E2E_FLAKE_LEDGER` P23 R3 段/FL-20 例外、`AUDIT_FINDINGS` AF-P23-15/16；**L3 未通过、不写通过**。
# P11 资料与配置组验收记录（MASTER-CONFIG-v1）

> 验收日期：2026-12-11。批次：**P11 资料与配置合并发布单元**（P11-1 分组 + 基础资料 + `/configuration` 壳与 058；P11-2 业务配置；P11-3 条码目录）。
> 基线：`master 51fee3fa`（P10 已合并；origin/master 同步）。子批工作区 `.local/p11-work` / 分支 `codex/p11-master-config`，最终子批 HEAD **`4647f177`**（父 `95ef8348`）。
> 候选分支 `codex/p11-candidate`：`master 51fee3fa` → `--no-ff` 合并 `codex/p11-master-config@4647f177`（合并提交 `b62ef185`）→ 本 closeout docs 提交；**最终候选 SHA 以该分支 HEAD 为准，L3 启动后冻结、不再追加提交（含 docs）**。
> 证据边界：本记录只登记口径、结论与指针。组级 L3 执行数字、失败冻结与证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3/`（不进 Git）；设计审计报告与截图只落 `.local/p11-visual-audit.md` 与 `.local/evidence/p11-visual/`（不进 Git）。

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

子批只做冒烟 + 定向验证；完整 `npm run test` / 完整 `npm run test:e2e` 只在含 **P6+P7+P8+P9+P10+P11 累计代码 + 全部 closeout docs** 的候选 SHA 上执行一次（主/目录分别、`retries=0`、`workers=1`）。

## 5. 设计理念审计

- **执行者/时点**：非实现者（T7 reviewer-web）在组级 L3 前执行；18 个页面/状态矩阵，1440/1280；参考 `.local/evidence/master-config-redesign/`（非像素标准）。
- **结论**：**通过（aligned，principle gap 0）**，无 blocker/high/medium；2 条 acceptable deviation、4 条 low residual（不阻断 L3/合并）。
- **acceptable deviation**：
  - **D1**：1280 客户/货主「状态」被右固定操作列覆盖，需表内横滚（操作列 220/300）；页面零横滚、操作完整、无数据/流程错误。建议后续收敛行内动作或前移状态列。
  - **D2**：条码目录版本摘要沿用三指标（版本/条数/规格），未显示更新时间；时间可进版本历史查看，不影响查询/发布语义。
- **low residual**：D1 对应 F-01（1280 列序/动作收敛）、F-02（版本摘要更新时间）、F-03（两处裸 `fontSize` 12）、F-04（商品表卡片标题「品名」）。证据 `.local/p11-visual-audit.md`、`.local/p11-t7-web-review.md`、`.local/evidence/p11-visual/`。

## 6. 组级 L3 与候选冻结

- **候选组成**：`master 51fee3fa`（含 P6+P7+P8+P9+P10 累计）→ `--no-ff` 合并 `codex/p11-master-config@4647f177`（`b62ef185`）→ closeout docs 提交（本文件、`DECISION_LOG` P11-21、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P5_HANDOVER_REGISTER`/`PAGE_INVENTORY`/`E2E_FLAKE_LEDGER`/`AGENTS`/`TEAM_TEST_GOVERNANCE` 回写）。候选含 **P6…P11 累计代码 + 全部 closeout docs**，工作区干净。
- **L3 一次**：在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即未通过。
- **冻结**：L3 启动后不改候选 SHA；**L3 通过后不追加任何提交（含 docs）**。若必须改，落新 SHA 并重做完整组级 L3；失败冻结/分类/隔离、`repeat5` 不覆盖首次失败、修复落新 SHA 后重做完整 L3；同 SHA 同条件只允许一次常规 L3，每批默认最多 2 次、第 3 次须队长/用户批准。
- **结果落点**：L3 执行数字、主/目录 passed/failed/flaky、失败用例与断言、分类结论**只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3/`**（不进 Git）；本记录提交时 L3 尚未执行，执行结果以台账为准。
- **三个结论分离**：① 组级 L3 是否通过（SHA/命令/数字，见 `.local` 台账）；② 失败/flaky 是否可归因、是否关闭（`E2E_FLAKE_LEDGER`）；③ 是否可合并（用户明确批准 + 本验收记录 + 证据边界）。**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**；本批不关闭任何既有 FL。

## 7. 下游与未做

- **未做**：B9 打印配置（独立另排）、任意自定义枚举/多级字典/按货主隔离字典、批次独立页面、报表中心/收藏、逐字段默认/静默记忆、库存估值/ABC/效期、P12 系统管理与账号身份、PDA/小程序、新 UI 库/字体。
- **未合并/未 push**；合并、预览重建均需用户明确批准。实体设备与生产验收未做。
- 交接与回写：`DECISION_LOG` P11-21、`IMPLEMENTATION_PLAN`「P11 资料与配置」执行状态、`PRODUCT_MASTER` 当前事实、`P5_HANDOVER_REGISTER` §17、`PAGE_INVENTORY` P11 注/行 10/14/26/39、`AGENTS.md`「P11 组级 L3」执行现状、`TEAM_TEST_GOVERNANCE` §21.5。

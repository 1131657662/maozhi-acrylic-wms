# P10 列表默认视图组验收记录（LIST-DEFAULT-VIEW）

> 验收日期：2026-12-11。批次：**P10 列表默认视图合并发布单元**（P10-1 公共能力、P10-2 10 页接入、P10-3 测试同步 + 设计审计）。
> 基线：`master 6ade9c3b`（P9 报表分析组已合并）。子批工作区 `.local/p10-work` / 分支 `codex/p10-list-default-view`，最终子批 HEAD `a7167078`。
> 候选分支 `codex/p10-candidate`：`master 6ade9c3b` → `--no-ff` 合并 `codex/p10-list-default-view@a7167078` → 本 closeout docs 提交；**最终候选 SHA 以该分支 HEAD 为准，冻结后不再追加提交（含 docs）**。
> 证据边界：本记录只登记口径、结论与指针。组级 L3 执行数字、失败冻结与证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/p10-l3/`（不进 Git）；设计审计报告与截图只落 `.local/p10-visual-audit.md` 与 `.local/evidence/p10-visual/`（不进 Git）。

## 1. 范围与不变量

- **覆盖 10 页/10 kind**：`/inbound`、`/outbound`、`/audit`、`/stock/query`、`/reports/details`、`/reports/stock-summary`、`/reports/stock-ledger`、`/reports/aging`、`/reports/turnover`、`/reports/count-variance`。
- **不覆盖**：`/stock`、`/stock/as-of`、`/statements`（含详情）、`/stocktakes`、`/cycle-counts`、`/exceptions` 等当前不渲染保存视图入口的页面——**不新增视图入口、不新增页面路由（含隐藏）/侧栏项**。
- **显式默认视图**：每用户、每页（保存视图 `kind`）最多一个；必须是**已保存视图之一**，应用效果与手动选中该视图完全一致（条件+排序+列+单位）；不是逐字段默认、不是静默记忆上次筛选、不是组织级/跨设备默认（Q2 继续生效）。
- **优先级固定**：`URL 显式业务筛选 > 默认视图 > 内置全部`；除 `page/pageSize/sortBy/direction` 与页面登记的非筛选键（如 stock `layer`）外，任何非空参数都算显式业务筛选 → 按 URL、不套默认。
- **首次查询前应用且不改写 URL**：默认参数进入首屏查询 key，列以显示覆盖首屏生效；判定只在进入时做一次；翻页/改每页条数/改列不退出，改筛选/排序/切状态/应用其它视图/清除则退出并写 URL。
- **双外壳动作/文案一致**：内置项改名「全部」、默认项 `★`+「默认」、新增重命名/设为默认/取消默认、删除/同名覆盖同步维护默认指向、删除默认回落全部。
- **顶部常显条**：默认态在筛选区后、结果区前（报表壳在筛选后、KPI/图表前）显示 32px 单行 `默认视图：{名称} × [查看全部]`；`×`/「查看全部」清筛选、保留列设置/列宽/页大小、回第 1 页、退出默认态；无默认不占位。
- **失效兜底**：默认视图引用的仓库/货主停用或不存在 → 忽略该条件、保留其余条件并中文常显提示；视图名不存在/`default` key 非法/参数键不被页面接受 → 回落全部 + 中文提示，悬空名与非法 key 自愈清理；**任何情况不自动改写用户视图或默认内容**。
- **存储**：默认 key `b6b-list-default-view:${encodeURIComponent(identity)}:${kind}:v1`，值仅 `{ "name": "视图名" }`；**不改现有 `b6b-list-views:...` key/结构/上限/校验，不提高 `WEB_LIST_VIEW_SCHEMA_VERSION`（仍 1）**；清 `localStorage` 不崩。
- **Web-only、无 API/契约/迁移/权限/写链**：`apps/api`、`packages/contracts`、`apps/api/migrations` 零 diff（迁移 **114**、最新 **057**）；不改库存/单据/审计写链，无新权限点；`routes.ts` 与 `sidebar-menu` 零 diff，保持 **38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7**。

## 2. 实测计数（T5 在候选 SHA 上复核，非推算）

| 项 | 基线 `master 6ade9c3b` | P10 候选实测 |
|---|---|---|
| `routes.ts` path | 38 | **38** |
| `hideInMenu` | 14 | **14** |
| 侧栏可见项 | 22（2/2/6/7/3/2） | **22（2/2/6/7/3/2）** |
| 报表分析入口 | 7（6 报表 + 对账单） | **7** |
| `apps/api/migrations` | 114（最新 057） | **114（最新 057）** |

复核方法：`apps/web/config/routes.ts` 的 `path:`/`hideInMenu` 计数 + `apps/web/src/components/sidebar-menu/index.tsx` 的 `SIDEBAR_GROUPS` 路径计数；`git diff --name-only 6ade9c3b HEAD -- apps/api packages/contracts apps/api/migrations` 为空。与 `LIST_DEFAULT_VIEW_SPEC` §7、`PAGE_INVENTORY` P10 注、`DECISION_LOG` P10-10 一致。

## 3. 交付摘要

- **公共能力（P10-1）**：`use-list-views` 扩展 `defaultName/setDefault/clearDefault/rename`（默认 key 与 views key 分离）；`use-list-state` 入口参数一次性解析（URL 显式筛选 > 默认视图 > 全部），默认参数直接进首屏查询 key；`default-view-bar` 顶部条；`view-mark` 默认标记；`view-store` 本地读写与 schema 校验；`use-default-view-validity` 停用/不存在校验；双外壳菜单（`DocumentViewMenu` / `ListViewToolbar`）同构。
- **10 页接入（P10-2）**：入/出库列表、操作记录、库存查询、6 张报表全部接入；报表壳顶部条位于筛选后、KPI/图表前；默认视图列以显示覆盖首屏生效、不写服务端列偏好。
- **测试同步 + 设计审计（P10-3）**：新增 `tests/e2e/list-default-view.spec.ts`（15 用例）并登记 `tests/e2e/impact-map.json`；同步 `inbound-list-toolbar`/`list-column-fixing` 等既有断言的「全部」文案；完成 10 页设计理念审计。
- **交互缺陷修复**：列稳定性（ProTable 初始化回显不得丢弃默认视图列 overlay）、数量列排序走页面唯一状态源、取消默认后顶部条/选择归位、重命名后顶部条实时更新、重选默认本身保持默认态、A18 写失败保留会话内存默认。

## 4. 验证与评审（子批，非组级 L3）

| 轮次 | 对象 | 结论 |
|---|---|---|
| T1 | 规格与组级规则（`4401a424`） | 10 页覆盖/不覆盖清单、P10-A1…A26、组级 L3 规则；纯文档批，未跑 E2E |
| T2 | Web 实现（`cbb23e4b`） | `check:preflight`/`build` 0；新 spec 9/9；回归 28/28、43/43、29/31（2 条既有 FL-09 longtask）、32/33（1 条 `stock-three-pages` 主数据首跑失败） |
| T3 | 独立 L2（`cbb23e4b`） | **未通过**：默认视图隐藏列被 ProTable 初始化回显覆盖（入库 13→14 列），缺列稳定性断言 |
| T6 | 修复 L2-01（`5c32f6db`） | `use-list-columns` onChange 初始化回显守卫；探针 first=13/stable=13/hidden_kept=1/mount_echo_writes=0；新 spec 10/10 |
| T7 | 独立 L2 复验（`5c32f6db`） | **pass**：preflight/build 0；定向 E2E 16/16；impact-map 18/18；独立探针（列稳定、流程 6/6） |
| T4 | Web/UX 评审 + 10 页设计审计（`5c32f6db`） | 设计审计 **pass**（aligned 为主、principle gap 0）；评审 **needs_revision**：F-01/F-02 medium（默认态数量列排序静默失效、取消默认后条仍在）、F-03/F-04 low |
| T8 | 评审修复（`a76706a6`/`fed6039f`/`a7167078`） | F-01…F-04、F-06、F-08 关闭；A18 会话内存默认；`list-default-view` 15/15；回归 20/20 + 31/31 + 21/21；preflight/build 0 |
| T9 | 复评 + 设计复核（`a7167078`） | **pass**：F-01…F-04/F-06/F-08/F-09 关闭，F-05 由规格澄清关闭；独立复跑 15/15 + 探针；无 blocker/high/medium；新增 4 项 low（T9-01…T9-04） |
| T10 | R1 测试漂移修复（`15b0a339`） | 仅 `tests/e2e/list-default-view.spec.ts` +9/−4：共享状态绝对断言改为唯一车辆号 marker 筛选后断言（过滤后 2 行、首行 1 包→降序首行 5 包），原覆盖保留；repeat 30/30、受影响 9/9、preflight 0；FL-22 关闭（确定性测试缺陷） |

子批只做冒烟 + 定向验证；完整 `npm run test` / 完整 `npm run test:e2e` 只在含 P6+P7+P8+P9+P10 的候选 SHA 上执行一次。

## 5. 设计理念审计

- **执行者/时点**：非实现者（T4 首审、T9 复评）在组级 L3 前执行；逐页矩阵 + 通用维度，见 `.local/p10-visual-audit.md` §4。
- **结论**：10 页全部 **aligned**（菜单动作/默认标记/顶部条位置/报表壳插槽/双宽/空错加载未知态/危险动作分层/组件语言），**principle gap 0**；无 blocker/high/medium。
- **acceptable deviation / 规格澄清（不阻断）**：
  - `/stock/query` 顶部条位于页面层切换之上、结果卡之前，语义仍是“筛选后、结果前”——记 acceptable。
  - 报表/审计页「查看全部」后 URL 带页面内置日期默认（既有 reset 语义，不是默认视图残留）；`LIST_DEFAULT_VIEW_SPEC` §5.2 已写明，F-05 关闭。
  - 双外壳按钮为紧凑措辞（`保存视图/重命名视图/设为默认/取消默认/删除视图`）与菜单壳同名语义；§5.1 已写明“工具条为紧凑措辞，语义同名”，F-09 关闭。
  - stock `layer` 作为页面非筛选键登记（§4.1），F-08 关闭。
- **T9-01 收口**：规格 §5.3/§6.3 的“前 200 窗口外→无法判定、保留条件”与实现（未命中即按不存在、忽略条件并提示）不一致；本 T5 按实现口径改文档（不改代码），并把“目录超过 200 条时可能误忽略仍有效条件”登记为已知 residual。
- **证据**：`.local/evidence/p10-visual/`（10 页 1440/1280、菜单、顶部条、失效态等）。

## 6. 残余（low，不阻断；后续批处理）

- **T9-02**：取消默认的 `applyAll()` 在“先在菜单点过默认视图本身”后会把当前列写服务端列偏好（实测 1 次 `PUT /me/list-preferences/inbound`）；直接取消为 0 次。显示与持久化一致，但与“默认视图列不写服务端偏好”的意图有偏差。
- **T9-03**：重命名默认视图时若**仅** default key 写失败（views 成功），磁盘出现“视图已改名、default 仍指旧名”；下次进入按“默认视图已失效”自愈回全部。真实配额/隐私模式通常两写同失败（该场景不半写）；rename + 写失败未进 E2E。
- **T9-04**：重选默认视图的 no-op 守卫按“名称+参数”比较：会话内重命名后 `defaultView` 快照仍是旧名，重选会退出默认态；no-op 同时跳过 `applyColumns`，用户改列后不能通过重选默认恢复其列。
- **A18 口径**：默认 key 写失败不半写、中文 toast；同一 SPA 会话内默认仍生效、整页刷新后按无默认处理（规格 §6.2，非缺陷）。
- **flaky（未关闭）**：`tests/e2e/stock-three-pages.spec.ts:341` 首跑 poll productCode 5s 超时（主数据下拉异步/共享状态疑似），隔离 `--repeat-each=2` 2/2、整文件重跑 10/10 通过；按台账五列登记于 `E2E_FLAKE_LEDGER` P10 段（FL-21），repeat5 未做，**不得关闭**。`list-ux-a-resize.spec.ts:50` inbound/outbound 为既有 FL-09 longtask>50ms（P9 台账同族，非本批回归）。
- **R1 测试漂移（已关闭）**：`list-default-view.spec.ts:385` 在 R1 全量中因共享库数据（其他 spec 的 `plannedPackages=100`）失败，T10 `15b0a339` 修复并登记 FL-22；属测试隔离缺陷，**非产品缺陷**。

## 7. 组级 L3 与三个结论

### 7.1 R1（2026-12-11，候选 `a26de3dd`）：未通过

- **执行**：完整单测 **1034/1034 通过**（exit 0，62.4m）；完整 E2E 主套件 **570 passed / 3 failed / 0 flaky**（exit 1，67.6m）、目录套件 **20/20 通过**（exit 0，5.7m）；`retries=0`、`workers=1`、独立临时库。
- **失败与分类**：
  - `list-default-view.spec.ts:385`「包数降序首行=5 包」实得「100 包 / 30.0000 吨」→ **测试/共享状态**：用例自建 5/1 包两张单却不加筛选、绝对断言全库降序首行；同库更早 spec 已建 `plannedPackages=100/30000000g`。隔离单例 `--repeat-each=2` **2/2 passed**；**无产品缺陷**。
  - `list-ux-a-resize.spec.ts:104` inbound **54 ms** / outbound **52 ms** longtask → **既有 FL-09 同族（环境/性能阈值）**，保持 OPEN、不改阈值。
- **处置**：T10 `15b0a339` 修复测试隔离（唯一车辆号 marker + 过滤后断言；原覆盖保留），repeat 30/30、受影响 spec 9/9、preflight 0；登记 FL-22。
- **证据与缺口**：`.local/p10-test-ledger.md` §L3 R1、`.local/evidence/p10-l3/`（单测/E2E 日志、summary、main-report、failures、e2e-api.log、隔离日志）。**证据缺口（如实登记）**：主套件失败截图/error-context/trace 在随后隔离运行复用 `outputDir` 时被清理，仅保留 JSON 报告/日志/断言文本；根因由失败值（100 包/30.0000 吨）与夹具代码确定性对应、隔离 2/2 通过佐证。

### 7.2 R2（本候选，第 2 次）：执行口径

- **候选**：`codex/p10-candidate` = `a26de3dd` + `--no-ff` 合并 `codex/p10-test-drift@15b0a339` + 本 closeout docs；含 **P6+P7+P8+P9+P10+T10 累计代码与全部 docs**。
- **执行**：在**最终候选 SHA** 上执行**一次**完整 `npm run test` + **一次**完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。
- **判定口径**：执行数字、失败冻结与证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/p10-l3/`（不进 Git），本记录不预写当次结论；若**仅剩** FL-09 既有例外，按既有例外记原始数字、**不写全绿、不关闭 FL**，并提交用户决定；出现新增产品/确定性缺陷则停止报告，不再自动第 3 次。

### 7.3 三个结论

1. **L3 是否通过**：R1 未通过（数字见 7.1）；R2 结果与数字只落 `.local`，本记录不预写。
2. **失败/flaky 是否可归因、是否关闭**：R1 唯一测试侧失败已由 T10 修复并以 FL-22 登记；FL-09 同族与 FL-21 按台账保持（repeat5/隔离标准未齐不得关闭）。**重复运行不覆盖首次失败。**
3. **是否可合并**：**未授权**。候选冻结、**未合并 master、未 push**；预览仍为 P9 树（本批无迁移）；合并与预览需用户明确批准。**L3 通过 ≠ FL 关闭 ≠ 可合并；既有例外接受 ≠ FL 关闭。**

## 8. 未做 / 边界

- 未改 `apps/`、`packages/`、`tests/`（T10 的 `tests/e2e/list-default-view.spec.ts` 测试修复已经由 T10 独立提交）、`apps/api/migrations/`；本 T11 收口只改 docs。未动库存键/桶键/写链；未新增权限点。
- 未迁移/合并/推送；未重建预览；未做生产或实体设备验收。
- 未做像素级返工；未引入新 UI 库/字体；未做逐字段默认、静默记忆上次、组织级/跨设备默认。

## 9. 证据指针

- 规格与决策：`LIST_DEFAULT_VIEW_SPEC` §1–§9、`WEB_UX_SPEC` §14.15、`PAGE_REDESIGN_SPEC`「列表默认视图（P10）」、`DECISION_LOG` P10-1…P10-16。
- 子批记录：`.local/p10-verify-report.md`（T7 Round 2）、`.local/p10-visual-audit.md`（T4/T9）、`.local/p10-test-ledger.md`（T10/R1/R2）。
- 设计审计：`.local/p10-visual-audit.md`、`.local/evidence/p10-visual/`（不进 Git）。
- 组级 L3：`.local/p10-test-ledger.md`、`.local/evidence/p10-l3/`（不进 Git）。

# P12 系统管理 / 账号身份 / Web 壳组验收记录（SM-IDENTITY-v1）

> 验收日期：2026-12-11。批次：**P12 系统管理/账号身份/Web 壳合并发布单元**（P12-1 账号身份后端 + P12-2 系统管理 IA + P12-3 系统维护 4 tabs + P12-6 Web 壳；P12-4 小程序端侧、P12-5 PDA 端侧冻结）。
> 基线：`master 2cd9ae8c`（P11 已合并；预览按队长口径 P11）。子批工作区 `.local/p12-work` / 分支 `codex/p12-system-mgmt`，最终子批 HEAD **`856f60d6`**（`4ffdabb8` 产品/测试修复 + T1 requirements docs）。
> 候选：`master 2cd9ae8c` → `--no-ff` 合并 `codex/p12-system-mgmt@856f60d6`（合并提交 **`b099832d`**）→ closeout docs `bd0e50ff`（R1 候选）→ T10 测试修复 **`d8e2dbb6`**（仅 6 个 `tests/e2e/`）→ R2 closeout docs `912ec84f` → T12 FL-11 测试修复 **`3c164d08`**（仅 2 个 `tests/e2e/`）→ R3 closeout docs（本文件等）。**R3 候选 SHA 以 `codex/p12-candidate-r2` HEAD 为准；组级 L3 启动后冻结、不再追加提交（含 docs）。**
> 证据边界：本记录只登记口径、结论与指针。组级 L3 执行数字、失败冻结与证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3/`（均不进 Git）；设计审计报告与截图只落 `.local/p12-visual-audit.md` 与 `.local/evidence/p12-*`（不进 Git）。
>
> **P13-WX 后续注记（2026-12-19，用户 D1）**：本记录中“P12-4 冻结、不验收”是 P12 批次历史结论，继续保留；P12-4 小程序端侧随后由 **P13-WX WX-1** 解冻并另批验收（真实登录联调/真机受 D6 阻塞），P12-5 PDA 仍冻结。P13-WX 不改写本验收记录/证据、不并入 P12 候选。详见 [DECISION_LOG.md](DECISION_LOG.md) P13WX-1、[P13_WX_SPEC.md](P13_WX_SPEC.md) §4.1。

## 1. 范围与不变量

- **系统管理 3 入口**：`/audit`（操作记录，admin/operator 可读）、`/system/accounts`（账号管理，**新增可见路由，仅 admin**）、`/maintenance?tab=health|backup|period|advanced`（系统维护，仅 admin）。`/maintenance?tab=accounts` → `/system/accounts`（replace）、`?tab=bucket-switch` → `?tab=advanced`（replace）、未知 tab → 健康；不 404、不留第二可见入口。operator 侧栏只保留操作记录；直达账号管理/系统维护给中文 403 且不发数据请求。
- **账号管理页**：列表 用户名（当前登录标记）/姓名/角色/状态/最近登录/小程序（已绑定/未绑定/未接入 + 最近小程序登录）/操作；新建账号抽屉（默认仓管员）、调整角色、停用/启用、重置密码（全端失效 + 小程序重新绑定）、解绑微信（危险二次确认）；不显示 OpenID/hash/appid；保持最后启用管理员/不能停用自己/不可删除；不新增权限点/角色。
- **系统维护 4 tabs**：`health|backup|period|advanced` 写 URL、默认 health；健康总体状态 + 分项 +「未接入」；备份恢复独立危险入口；会计期间影响说明与关账/重开原因；高级库存切换默认折叠、仅 admin、现有前置条件不放宽；不改库存切换业务口径/API/写链。
- **P12-1 账号身份后端**：渠道会话 TTL（web/miniapp 8h、pda 30d 服务端预留；`sessions` 不加列）；登录按渠道签发 `expires_at`，`authenticate` 继续校验 expires/disabled/epoch；迁移 **059** `account_wechat_binding`（OpenID 只存 HMAC-SHA256；active/revoked 状态 CHECK；`UNIQUE(owner_id,appid)`、`UNIQUE(appid,openid_hash)`；up 表已存在拒绝、down 有任意绑定行拒绝）；`/miniapp/login|bind|unbind` 与 `/accounts/:username/unbind-wechat`；重置=改密 + epoch+1 + 删全部会话 + 绑定 revoked；停用=删会话 + 绑定保留但 403；管理员/本人解绑只删 miniapp 会话；队列归属按 `scan_facts.recorded_by`，异账号重传 409 `SCAN_FACT_OWNER_MISMATCH` 零写入、不删旧、无改归属接口；审计 `account.wechat.bind/unbind` 与 `auth.login(method)` 脱敏；旧库（未应用 059）`GET /accounts` 可用且 `miniappAvailable:false`，reset/unbind/miniapp 409 `SCHEMA_NOT_MIGRATED`。
- **P12-6 Web 壳**：展开 208 六组文字标题 + 仅当前组展开（无记忆）；折叠 64 只显示 **6 个分组图标** + hover/focus/click/键盘/触摸浮层（图标/中文名/badge/active）；环境 chip 移 48px topbar（本地验证/生产，只用 token）；面包屑 `工作台 › 业务组 › 当前页`（与 `SIDEBAR_GROUPS` 共用映射）；消息/账号菜单保留；不做全局搜索/命令面板、topbar 新建、第二行、帮助/语言/应用切换。
- **冻结/排除**：P12-4 小程序端侧（`wx.login`/静默登录/绑定页/我的页/隐私文案）与 P12-5 PDA 端侧（7 天无操作/操作中不踢/401 延迟/Room `account`/队列恢复）**零改动、不验收**；P12-1 的 `/miniapp/*` 只是服务端能力；PDA 30d 仅服务端预留。**B9 `/print-config` 排除**：无路由/侧栏项/API/表/占位页。
- **不变量**：唯一迁移 **059**（P12 后 118 文件/59 组/最新 059）；**40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**；业务页 38 = 23 侧栏 + 2 页头 + 13 隐藏；不改库存/单据写链，审计只加 bind/unbind 事件与 login method；不引入新 UI 库/字体；不写主工作区；未合并/未 push。

## 2. 实测计数（在候选 SHA 上复核，非推算）

| 项 | 基线 `master 2cd9ae8c` | P12 候选实测 |
|---|---|---|
| `apps/web/config/routes.ts` path | 39（含 `/*`） | **40**（`+1` 可见 `/system/accounts`） |
| `hideInMenu` | 15 | **15**（无新增隐藏路由） |
| 侧栏可见项 | 22（2/2/6/7/3/2） | **23（2/2/6/7/3/3）** |
| 报表分析入口 | 7 | **7** |
| `apps/api/migrations` | 116 文件（58 组，最新 058） | **118 文件（59 组，最新 059）** |
| `/print-config` / B9 实现 | 无 | **无（全仓业务代码 0 命中；B9 将来 41/15/24/7）** |
| `apps/miniapp`、`apps/pda` 与 master diff | — | **0 文件** |

复核方法：`routes.ts` 的 `path:` 与 `hideInMenu` 计数；`apps/web/src/features/shell/sidebar-groups.tsx` 的 `SIDEBAR_GROUPS.paths` 分组计数；`apps/api/migrations` 文件数并核对 059 为最新；`git diff --name-only master -- apps/miniapp apps/pda` 为空；业务代码搜索 `print-config`（业务代码零命中，命中仅出现在文档说明）。

## 3. 交付摘要

- **P12-1 账号身份后端 / 迁移 059（T2，`236ee318`）**：38 文件；渠道 TTL/disabled/epoch、OpenID 绑定（HMAC）与冲突/解绑、重置/停用联动、队列账号归属、审计脱敏、旧库降级、059 up/down/再 up 与守卫；P12 定向单测 10/10（identity 4、migration 5、queue 1）；迁移链/账号/扫码/身份定向回归通过；typecheck/build/preflight 0；Web/miniapp/pda 与库存/单据写链零改动，未扩 RBAC。
- **P12-2/P12-3 系统管理 IA 与维护 4 tabs（T3，`4d7a2c68`）**：3 入口、账号独立页全动作、operator 隐藏 + 中文 403、旧 tab 重定向、维护 4 tabs/URL/默认 health、高级危险区默认折叠、备份/期间复用；system-p12 3/3、accounts 2/2、maintenance 6/6、restore 3/3、sidebar 6/6、相关定向 14 项；1440/1280 无整页横滚。
- **P12-6 Web 壳（T4，`34cd59d1`）**：展开 208 六组/当前组展开；折叠 64 六分组图标 + 官方浮层 hover/click/Enter/Space/↑↓/Escape（按身份记忆）；环境 chip 移 topbar；面包屑带组；账号菜单姓名/角色；无全局搜索/新建/新路由/新权限。定向 shell-p12 6/6、sidebar 7/7、app-header 7/7、账号 1/1、system-p12 3/3、accounts 2/2、stock/layout 21、stock 概览 3/3、p5-2 IA 1/1、stocktake 3/3。
- **测试修复（T8，`4ffdabb8`）**：`tests/e2e/impact-map.json` 增加 `apps/web/src/features/shell/` 映射（shell-p12 + app-header + app-header-account）；`accounts.spec.ts` 新增 loading/error/empty 三态用例；产品零 diff；impact-map 单测 18/18、受影响 4 spec 17/17。
- **T1 requirements docs（`856f60d6`）**：规格/设计/台账 16 文件入分支，候选一并纳入。

## 4. 验证与评审（子批，非组级 L3）

| 轮次 | 对象 | 结论 |
|---|---|---|
| T1 | 规格/设计/台账（`856f60d6`） | requirements 通过：3 入口/4 tabs/壳 208-64/40-15-23-7/059/P12-4/5 冻结/B9 排除；组级 L3 与设计审计规则入 `AGENTS`、`TEAM_TEST_GOVERNANCE` §22、`DECISION_LOG` P12D-1…18 |
| T2 | P12-1 后端（`236ee318`） | 定向单测 10/10；迁移链/账号/扫码/身份定向回归全过；typecheck/build/preflight 0；端侧与写链零改动 |
| T3 | P12-2/3 Web（`4d7a2c68`） | 定向 E2E 全过（system-p12/maintenance/restore/sidebar/accounts）；1280/1440 无整页横滚；未改 API/契约/端侧/B9 |
| T4 | P12-6 壳（`34cd59d1`） | 定向 E2E 全过（shell/sidebar/app-header/账号/相关回归）；双宽无横滚；无新路由/权限 |
| T5 | 独立 L2（`34cd59d1`） | 产品面通过；F-01 medium（impact-map 未映射 shell 目录 fail closed）、F-02 low（账号三态未入 spec） |
| T8 | 修复（`4ffdabb8`） | F-01/F-02 修复：impact-map 映射 + 三态用例；产品零改动 |
| T9 | 独立 L2 复验（`4ffdabb8`） | **pass**：F-01/F-02 关闭；定向 API 17/17、E2E 17/17、impact-map 单测 18/18；preflight/build 0；miniapp/pda 零 diff；未跑完整 L3 |
| T6 | Web/UX 评审 + 设计审计（`4ffdabb8`） | **pass**（reviewedTaskId=t3）：入口/角色/4 tabs/壳/双宽/键盘成立；设计审计 **aligned**、principle gap 0；保留 3 条 low（见 §5） |

子批只做冒烟 + 定向验证；完整 `npm run test` / 完整 `npm run test:e2e` 只在组级候选 SHA 上各执行一次（主/目录分别、`retries=0`、`workers=1`）。子批 L2/定向数字见 `.local/p12-l2-verify-r2.md` 与 `.local/p12-t6-web-review.md`。

## 5. 设计理念审计与验收缺口

- **执行者/时点**：非实现者（reviewer-web）在组级 L3 前执行；对象 `4ffdabb8`（产品 `34cd59d1`）；1440/1280 + 关键态；参考图为布局与意图参考，非像素稿（P12D-16）。
- **结论**：**aligned**；**3 项 acceptable deviation**；**principle gap 0**；不阻断组级 L3。
  - D1 展开态 active 项使用 antd 官方 selected 浅底 + 主色文字，未另加 2px 左侧条（折叠态已有主色条）；意图保留，纯视觉细节。
  - D2 账号页未复刻参考图标题旁计数/导出，改为统计卡 + 表格上方计数；P12 §5.2 未要求导出，信息完整。
  - D3 高级 tab 未复刻参考图「摘要 + 禁用开始切换」，而是默认折叠后复用现有库存切换表/运行表；抽屉内预检/阻断/原因/确认保留，未改库存切换 API/写链。
- **保留 low（不阻断 L3/合并，后续清理）**：
  - **F-01（low，功能缺口，登记为 acceptable gap）**：P12-2「操作记录 4 分类/分类列/操作人筛选」未落地，`/audit` 与 master 相同。**本条不宣称已完成**；`/audit` 的查询/导出/权限保持 P10/041 现状、无回归，不影响本轮 L3；合并前需用户确认接受该 gap 或另批补实现（建议后续 P12-2b/下一 UI 批）。`P12_ACCEPTANCE` 不把该子项记为已交付。
  - **F-02（low）**：账号页错误态仍显示「正在读取账号」、加载态同时显示「暂无账号」；错误可通过重试恢复，三态用例已覆盖（T9）。
  - **F-03（low）**：高级「执行前检查」清单静态、未联动禁用；抽屉内预检/原因/确认门禁仍在，危险动作不可绕过。
- 证据：`.local/p12-visual-audit.md`、`.local/p12-t6-web-review.md`、`.local/evidence/p12-shell/`、`.local/evidence/p12-system/`、`.local/evidence/p12-l2/states/`。
- **审计通过 ≠ 组级 L3 通过 ≠ 可合并**。本批不关闭任何既有 FL。

## 6. 组级 L3 与候选冻结

### 6.1 R1 候选与结果（`bd0e50ff`，未通过）

- **R1 候选组成**：`master 2cd9ae8c`（含 P6+P7+P8+P9+P10+P11 累计）→ `--no-ff` 合并 `codex/p12-system-mgmt@856f60d6`（`b099832d`）→ closeout docs `bd0e50ff`；含 **P6…P12 累计代码 + T1/T8 文档 + 全部 closeout docs**，工作区干净。
- **R1 实测**：40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7；迁移 118（59 组，最新 059）；P12-4/P12-5 端侧零 diff；B9 零实现；与 `856f60d6` 在 `apps/`、`packages/`、`tests/`、`apps/api/migrations/` 零 diff（仅 docs）。
- **R1 执行（一次）**：`.local/p12-work` 真实 node_modules；`npm run test` **1054/1054 passed，exit 0**（67.6 分钟）；`npm run test:e2e -- --retries=0 --workers=1` 主套件 **586 passed / 7 failed / 0 flaky，exit 1**（74.5 分钟）、目录套件 **22/22 passed，exit 0**（7.1 分钟）。**L3 R1 未通过。**
- **R1 失败分类（7 条）**：① **5 条 P12 壳同步测试 drift（确定性；隔离 17/5 稳定复现）**：`master-first-page.spec.ts:69`、`master-numbering.spec.ts:73`、`outbound.spec.ts:91`、`owner-filter.spec.ts:97`、`web-loading-route.spec.ts:38`——P12 分组壳只展开当前组、折叠状态按身份记忆，旧 spec 仍直接点未展开组的项/断言无任何 owner 相关 localStorage key；行为符合 P12D-13，**非产品缺陷**。② **2 条 accounts 冷启动环境**：`accounts.spec.ts:22/86` 首屏仍在 Umi dev Bundling、启动期 API 代理/数据库就绪竞态；同 spec 隔离 **3/3 passed**，非产品/非确定性。
- **R1 处置**：先冻结 `.local/evidence/p12-l3/`（report.json、主/目录 suite 日志、失败 trace/截图/error-context、API 日志）再隔离；未开新 FL、未关闭任何既有 FL；同 SHA 不重跑。T10 **`d8e2dbb6`**（父 `bd0e50ff`，仅 6 个 `tests/e2e/`）同步壳 drift + accounts 冷启动等待；修复前 5 failed 稳定复现、修复后受影响 6 spec **25 passed**、impact-map dry-run exit 0、preflight/build 0。详见 `.local/p12-test-ledger.md` §L3 R1。

### 6.2 R2 候选与第 2 次组级 L3

- **R2 候选组成**：`bd0e50ff` → T10 `d8e2dbb6`（仅 tests）→ R2 closeout docs `912ec84f`（本文件、`DECISION_LOG` P12D-21、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P5_HANDOVER_REGISTER`/`PAGE_INVENTORY`/`E2E_FLAKE_LEDGER`/`AGENTS.md`/`TEAM_TEST_GOVERNANCE` §22.5 回写）。候选含 **P6…P12 累计代码 + T10 + 全部 closeout docs**，工作区干净。
- **执行条件**：在 `.local/p12-work` **真实 node_modules**（非 junction；清 `apps/web/node_modules/.cache/mfsu*` 旧缓存）检出 R2 候选 SHA 执行；先清 4313/5176/4312/5175 与 `maozhi_test_*`；`retries=0`、`workers=1`、独立临时库；`npm run test` 与 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定）各一次。
- **R2 结果（`912ec84f`，未全绿）**：单测 **1054/1054 passed，exit 0**（63.6 分钟）；E2E 目录 **22/22 passed，exit 0**（6.4 分钟）；主套件 **590 passed / 3 failed / 0 flaky，exit 1**（69.4 分钟）。3 条失败均为既有 FL：**FL-20**（`b6i4-resize-performance.spec.ts:27` inbound 长任务 102ms；隔离 inbound/outbound 各 **5/5** 未复现）、**FL-09**（`list-ux-a-resize.spec.ts:50` inbound 51ms；隔离 inbound **0/5**、outbound **3/5**）、**FL-11**（`reports-charts.spec.ts:58` turnover 日期预设仍 `2025-11-01`；隔离 **4/5**）。无新增产品/确定性测试 drift；先冻结 `.local/evidence/p12-l3-r2/` 再隔离；不写全绿、不关 FL。详见 `.local/p12-test-ledger.md` §L3 R2。
- **失败处理**：失败**先复制失败附件再隔离**（trace/error-context/截图/JSON/API 日志到 `.local/evidence/p12-l3-r2/`），分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；`repeat5` 不覆盖首次失败；修复必须落新 SHA 并重建候选重做**完整**组级 L3；禁止同 SHA 反复全量碰绿。
- **三个结论分离**：① 组级 L3 是否通过（SHA/命令/数字，见 `.local` 台账）；② 失败/flaky 是否可归因、是否关闭（`E2E_FLAKE_LEDGER`）；③ 是否可合并（用户明确批准 + 本验收记录 + 证据边界）。**L3 通过 ≠ FL 关闭 ≠ 可合并**。

### 6.3 T12 修复 FL-11 与用户批准第 3 次 L3

- **用户指示（2026-12-12）**：只修 FL-11，FL-09/20 接受既有例外；T12 修复后重建 P12 候选做第 3 次完整 L3（预算例外，用户明确要求）。判定：FL-11 必须不再失败；若只剩 FL-09/20 既有例外，按用户指示接受原始数字、不写全绿、不关 FL、候选可交付；若 FL-11 复现或新增产品/确定性缺陷，停下报告。
- **T12 `3c164d08`（父 `912ec84f`，仅 2 个 `tests/e2e/`）**：FL-11 根因是测试 helper `setReportRange` 对受控 Antd RangePicker 直接 `fill`、未先聚焦展开；负载/长会话下起点被 rc-picker 受控值回退，报表未收到新范围——**测试交互竞态，非产品刷新/路由问题**。修复：先 click 起点/终点输入再 fill（无 sleep/retries），`reportResponse` 按 `fromDay/toDay` 精确等待；用例新增请求 URL/页面 URL/`report.fromDay/toDay`/`chart.month/points`/compact 与无空轴一致性断言，未删/放宽断言。证明：临时 CPU 节流探针旧 helper **5/5 失败**、新 helper **5/5 通过**；定向 reports-charts **8/8**、turnover `--repeat-each=5` **5/5**、常规 repeat20 **20/20**、preflight exit 0；未碰 FL-09/20、阈值、API/迁移/写链。
- **FL-11 关闭**：`E2E_FLAKE_LEDGER` FL-11 行登记「已关闭（2026-12-12，测试修复 `3c164d08` + 旧写法稳定失败/新写法 repeat5 5/5、repeat20 20/20）」，历史行只增不删；R3 若复现则重开并保留证据。

### 6.4 R3 候选与第 3 次组级 L3（用户批准，预算例外）

- **R3 候选组成**：R2 `912ec84f` → T12 `3c164d08`（仅 2 个 `tests/e2e/`）→ R3 closeout docs（本文件、`DECISION_LOG` P12D-22、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P5_HANDOVER_REGISTER`/`PAGE_INVENTORY`/`E2E_FLAKE_LEDGER`/`AGENTS.md`/`TEAM_TEST_GOVERNANCE` §22.5 回写）。候选含 **P6…P12 累计代码 + T10 + T12 + 全部 closeout docs**，工作区干净；**R3 候选 SHA 以 `codex/p12-candidate-r2` HEAD 为准**。
- **执行条件**：在 `.local/p12-work` **真实 node_modules**（非 junction；清 `apps/web/node_modules/.cache/mfsu*` 旧缓存）检出 R3 候选 SHA 执行；先清 4313/5176/4312/5175 与 `maozhi_test_*`；`retries=0`、`workers=1`、独立临时库；`npm run test` 与 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定）各一次。
- **失败处理**：失败**先复制失败附件再隔离**（trace/error-context/截图/JSON/API 日志到 `.local/evidence/p12-l3-r3/`），分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；`repeat5` 不覆盖首次失败；禁止同 SHA 反复全量碰绿。**判定**：FL-11 必须不再失败；若只剩 FL-09/20 既有例外，按用户指示接受原始数字、不写全绿、不关 FL、候选可交付；若 FL-11 复现或新增产品/确定性缺陷，停下报告；不再自动第 4 次。
- **结果落点**：L3 执行数字、主/目录 passed/failed/flaky、失败用例与断言、分类结论只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3-r3/`（不进 Git）；本记录与 `E2E_FLAKE_LEDGER` 只登记轮次、口径与状态。
- **冻结**：L3 启动后不再改 R3 候选 SHA；**L3 后不追加任何提交（含 docs）**。若必须改，落新 SHA 并重做完整组级 L3。
- **三个结论分离**：① 组级 L3 是否通过（SHA/命令/数字，见 `.local` 台账）；② 失败/flaky 是否可归因、是否关闭（`E2E_FLAKE_LEDGER`）；③ 是否可合并（用户明确批准 + 本验收记录 + 证据边界）。**L3 通过 ≠ FL 关闭 ≠ 可合并**。
- **既有 FL**：FL-09/20 按用户指示接受既有例外（保持 OPEN，不关闭）；FL-11 已由 T12 测试修复关闭；FL-05/13/14/19/21/22 等状态按 `E2E_FLAKE_LEDGER` 保持。**既有例外接受 ≠ 关闭。**

### 6.5 R3 记录方式

- 本文件随 R3 候选提交，因此候选内只登记 R2 数字、T12 修复证据与 R3 口径/判定；R3 执行数字与失败证据按 6.4 只落 `.local`（不进 Git），不预写、不追记。
- R3 若仅剩 FL-09/20：记原始数字、不写全绿、不关 FL，候选冻结交付；合并仍需用户明确批准。若 FL-11 复现或出现新增产品/确定性缺陷：T13 停止并报告，不合并。

### 6.6 R3 最终结果与收口（2026-12-12，用户批准 A）

- **R3 候选**：`codex/p12-candidate-r2 @ 17b2851f`（含 P6…P12+T10+T12+候选内 closeout docs）；合并后 master 为 `17b2851f` 并 push。
- **R3 执行**：完整单测 **1054/1054 passed，exit 0**（63.8 分钟）；E2E 目录 **22/22，exit 0**（6.7 分钟）；E2E 主 **591 passed / 2 failed / 0 flaky，exit 1**（77.2 分钟）。
- **失败明细**：
  - **FL-09**（`list-ux-a-resize.spec.ts:50` inbound 60ms >50ms）：用户已同意按既有例外接受，保持 OPEN。
  - **新增 FL-23**（`cycle-counts-schedule.spec.ts:360` 新建抽屉等待“区域”240s 超时）：失败快照为日期选择器 Escape 后抽屉关闭的长会话交互；隔离单跑 1/1、整文件该用例 5/5、单用例 `--repeat-each=20` 20/20；判定为**环境/测试交互**，非产品缺陷。用户于 2026-12-12 明确选择 A：接受该环境项并合并当前 `17b2851f`。
- **FL-11**：已由 T12 `3c164d08` 测试修复关闭，R3 未复现。
- **FL-20**：R3 未复现，保持既有 OPEN 状态。
- **结论**：R3 不是全绿；按用户 A 例外接受 FL-09/FL-23 的原始 591/593，候选冻结交付；未关闭任何既有 FL，未改阈值/加 retries/sleep。
- **合并/预览**：master `17b2851f` 已 push；预览已应用 059 并重建到该 SHA（40/15/23/7、迁移 118/59、schema 59），页面 200、库存指纹不变。
- **收口方式**：本条为合并后用户授权的 docs-only 回写，不改产品/测试/迁移；回写 FL-23 与 R3 实际数字，避免把 `.local` 例外留成仓库文档缺口。

## 7. 未做与下一步

- **未做**：P12-4 小程序端侧、P12-5 PDA 端侧；B9 打印配置；复杂 RBAC/权限点/SSO/多租户/组织架构/账号删除/旧系统账号迁移；微信昵称/头像/手机号/unionid/扫码登录 Web/多微信绑定；报表/库存/出入库业务改造；库存切换业务口径/API/写链改动；P12-2 操作记录 4 分类/分类列/操作人筛选（F-01 acceptable gap）；F-02/F-03 low 清理。
- **已合并/已 push**：P12 候选 `17b2851f` 已合并 master 并 push；预览已应用 059 并重建到该 SHA。生产与实体设备未验收。
- **说明**：P12 的合并按用户 A 例外口径（FL-09/20/23 保留 OPEN，其中 FL-23 为新增环境项），L3 原始数字 591/593，不写全绿；R3 收口 docs 仅回写不重跑 L3。
- **回写**：`DECISION_LOG` P12D-19…P12D-22、`IMPLEMENTATION_PLAN`「P12」、`PRODUCT_MASTER`、`P5_HANDOVER_REGISTER` §18、`PAGE_INVENTORY` P12 行/计数、`E2E_FLAKE_LEDGER` P12 段、`AGENTS.md`「P12 组级 L3」执行现状、`TEAM_TEST_GOVERNANCE` §22.5。

## 8. P22 后续处置与导航口径注记（2026-12-17 requirements 已确认；历史不改写）

> 本节为 P22（系统管理 B 六视图 + 侧边导航 + 库存查询内边距；用户 2026-12-17 已确认“按建议”）对 P12 遗留项与导航口径的后续登记。**P12 的 §1–§7 结论、R1/R2/R3 数字与 F-01/F-02/F-03 原文保留不改；P22 实现/独立验证/评审/视觉完成（T2/T3/T6R/T7/T8/T9；候选 `92ef9132`；G-1 closed、principle gap 0），但 P22 用户验收未执行、组级 L3 未执行（按用户 2026-12-17 17:35 指示：P22 组级 L3 暂缓，与 P23 资料与配置组专项整改合并候选一起执行），因此 F-01/F-02/F-03 仍不写已关闭、P22 不写验收/L3 通过。** 依据 `P22_SPEC`、`P22_ACCEPTANCE`、`DECISION_LOG` P22-1…P22-22。

### 8.1 P12 遗留项处置（P22 承接；实现/验证完成，P22 用户验收未执行、不写已关闭）

| P12 项 | P12 原记录（保留） | P22 处置 | 当前状态 |
|---|---|---|---|
| **F-01**（low，acceptable gap） | P12-2「操作记录 4 分类/分类列/操作人筛选」未落地，`/audit` 与 master 相同；不宣称完成；建议后续补实现 | 按 B 方案承接：服务端 `category`（`business`/`identity`/`configuration`）+ 操作人筛选（`actor`）+ 分类条（全部 + 业务操作/账号与安全/配置变更）+ 统计/分类前置、紧凑筛选行、高级抽屉；列表/统计/时间线/导出/保存视图同源；**不新增「分类列」**（按 B 以分类条/URL 表达）；`AUDIT_PAGE_SPEC` §17；无新迁移 | **实现/验证/评审/视觉完成**（T2 契约 140 动作→91/15/34 + T3 Web + T7 定向/E2E + T8 评审 pass + T9 审计 aligned）；**P22 用户验收未执行、组级 L3 未执行（暂缓，与 P23 合并候选一起）→ 仍不写已关闭/已完成**；P22 验收通过后按证据关闭 |
| **F-02**（low） | 账号页错误态仍显示「正在读取账号」、加载态同时显示「暂无账号」；错误可重试、三态用例已覆盖 | 账号页 loading / error / empty / loaded **互斥**（错误只显示错误+重试、加载不显示空态/计数加载文案、空态仅在加载成功后）；保留全部账号动作、唯一主操作「新建账号」、行内「更多」；不做“查看操作记录”跳转；operator 403 不变 | **实现/验证/评审/视觉完成**（T3 账号四态互斥 + T7 accounts 3/3 + T8 评审 pass + T9 复评四态互斥）；**P22 用户验收未执行、L3 未执行 → 仍不写已关闭**；P22 验收通过后关闭 |
| **F-03**（low） | 高级「执行前检查」清单静态、未联动禁用；抽屉内预检/原因/确认门禁仍在 | **仅改文案**：明确静态清单为「操作前提醒（静态清单，需现场核验）」，不作为准备完成凭证；**不绑定实时服务**、不新增联动/禁用；不改库存切换 API/门禁/写链；实际门禁不变 | **已实现（T3 仅文案）/T8 评审 pass/T9 审计**；F-03 按“静态提醒”设计口径保留（**不宣称实现实时联动、不写已关闭**） |
| 健康总览判定（REPORT P0） | P12 健康总览把 `unsupported`（磁盘/HTTP 未接入）计入 attention，与“未接入不当作故障”语义不一致 | P22 **运行可用性 / 监控信息完整度**（监控覆盖度）分离：运行可用性看 database/disk（error→故障、pending→检查中）；监控信息完整度看 http/消息/备份（backup error→存在异常；http error/消息失败中断/备份任务或调度失败中断→需要关注；unsupported/unknown→不完整（中性）；pending→检查中）；`unsupported` 不单独抬高可用性或告警；不新增备份时效阈值；不改健康 API/契约 | **实现/验证完成**（T3 健康两结论 + T7 maintenance 6/6 + T8 评审 pass + T9 审计 aligned；HLT-01…HLT-06）；P22 用户验收未执行 |
| 备份/期间/账号页布局 | P12 备份任务/文件/策略连续长页；期间 24 月与详情纵向堆叠；账号动作并列宽操作列 | P22 B：备份页内子视图（默认任务、无 URL/深链）；期间月份列表+详情并排（24 月、1280 键盘/滚动）；账号行内「调整角色」+「更多」；均为呈现/交互增量 | **实现/验证/评审/视觉完成**（BAK/PER/ACC；G-1 关账弹窗溢出经 T3 t21/T8 t22/T7 t23/T9 t24 **closed**）；P22 用户验收未执行、L3 未执行（暂缓） |

- 以上承接项均属 P22 发布单元；**P22 用户验收未执行、组级 L3 未执行（按用户 2026-12-17 17:35 指示暂缓，与 P23 一起在合并候选上执行）前，本文件不把 F-01/F-02/F-03 记为已关闭**；P12 历史验收结论（含 R3 非全绿、FL-09/FL-23 例外）不被改写。
- P22 不改变 P12 的账号身份后端、会话 TTL、OpenID 绑定、审计写链/原始数据保护、角色边界与 40/15/23/7 计数。

### 8.2 导航口径（P22 扩展；P12 结论仍为历史有效）

- P12 已实现并合并的壳口径保持：展开 208 六组文字标题 + 仅当前组展开/按身份记忆；折叠 64 只显示 **6 个分组图标** + 官方浮层（组名 + 图标 + 中文名 + 真实 badge + active + 键盘/触摸/Esc/回焦）；环境 chip 在 48px 顶栏；面包屑 `工作台 › 业务组 › 当前页`；消息/账号入口；无全局搜索/命令面板/新建；operator 系统管理仅操作记录；topbar/侧栏宽度不变。
- **P22 增量**：展开态 **23 个菜单项加语义图标**（`@ant-design/icons`，优先沿用 `routes.ts` icon 语义；规范映射见 `P22_SPEC` §4.1；图标装饰性、不改可访问名；不挤压文本/角标）；**分组标题仍纯文字**（无图标/无 chevron）；折叠态六组图标 + 浮层保持不变、不把 23 项图标平铺；1280×800 菜单区独立纵向滚动、底部折叠控制固定不随菜单滚走、细滚动条和/或固定 footer 行内非交互轻量提示（仅溢出且未到底时显示，不遮项、不位移、不挤压、无横向滚动）；48px 顶栏/面包屑/消息/账号/角标保持。
- P12 §5 的 D1（展开态 active 用 selected 浅底 + 主色文字、未加 2px 左侧条）不被 P22 改变；P22 不改 active/badge/键盘语义。
- 受影响 E2E（实现批同步，不删/不放宽业务断言、不新增专门键盘 E2E）：`sidebar-ia`、`shell-p12`、`sidebar-table-layout`、`app-header`、`app-header-account`、`header-control-states`；新增图标/1280 滚动/底部固定/可发现性回归断言。详见 `P22_SPEC` §4.3、`P22_ACCEPTANCE` NAV-01…NAV-09。

### 8.3 当前状态

- 2026-12-17：**requirements 已确认（T1 历史：当时实现未开始）；现 P22 实现/独立验证/评审/视觉完成（T2/T3/T6R/T7/T8/T9；候选 `92ef9132`；G-1 closed、principle gap 0）；P22 用户验收未执行；组级 L3 未执行——按用户 2026-12-17 17:35 指示 P22 组级 L3 暂缓，与 P23「资料与配置组专项整改」合并候选一起执行；P22 单独 L3 未执行；合并/推送/预览/迁移另行批准**；本节只登记处置口径、导航增量与 P22 收口状态，不改 P12 历史结论、不改产品/测试/迁移；不写 P22 验收/L3/关闭通过。P22 结果只记入 `P22_ACCEPTANCE` 与 `DECISION_LOG` P22-17…P22-22。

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
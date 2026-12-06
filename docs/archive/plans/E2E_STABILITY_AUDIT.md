# E2E 稳定性审计报告（E2E_STABILITY_AUDIT）

> 审计对象：主套件 378 条 + 目录套件 20 条 Playwright、`workers=1`、真实 MySQL 8 + 真实 API。
> 审计基线：分支 `codex/web-loading-states`，HEAD `84b6cb8`，工作区干净。
> 审计性质：**只读**。本文只记录结论、证据与整改路线，**未改任何代码、测试或配置**。
> 来源：三份并行只读审计（测试基础设施 / UI 生命周期 / 失败分布）合成本文；所有数字均可回到 §14 证据路径。
> 权威关系：本文不替代规格与决策台账。任何涉及规则变更的整改（重试策略、worker 梯度、限流豁免、隔离方式）**须另开批次并登记 `docs/DECISION_LOG.md`** 后方可实施。

---

## 0. 结论速览

| 问题 | 结论 |
|---|---|
| `84b6cb8` 现在能否合并 master | **否**。G1/G2/G3/G5 未满足、G4 仅部分满足（G6 已满足），见 §12 |
| 失败是否等于产品坏了 | 否。9 条失败用例中：2 条测试选择器/时机（已 test-only 修复）、3 条共享账号/限流（疑似，需一次状态码确认）、1 条环境（已证实）、1 条产品 P0（代码链已定位）、2 条待确认（缺 trace） |
| 产品是否存在真缺陷 | **存在，且只有 1 条 P0 已定位**：清点「批量粘贴 → 检查并加入待录」在 500ms 锁窗内**静默吞掉点击**（§5.1） |
| 最大风险是什么 | **不是产品代码，而是测量基座**：本地 MySQL 残留 312 个测试库 / 1,153 个恢复库（本次复核实测）、单 IP 登录限流余量只剩 2 次/轮、失败证据（`test-results/`）从不留存 |
| 当前抖动率 | 主套件 0.26%–1.06%/轮（1–4 条 / 378 条），5 轮共 11 次失败事件、9 条不同用例；目录套件 2 轮均 20/20 |
| 最低成本的止血动作 | P0-1 清理 MySQL 残留并调大 redo/buffer pool；P0-2 让临时库真正回收；P0-3 把 UI 登录从 19 次/轮压到 ≤6 次；P1-1 保留失败证据。四项都不改产品逻辑 |

**一句话**：这套套件的失败不是"产品不稳定"，而是"三件基础设施 + 两个 UI 生命周期假设"共同把 5s/30s 超时窗口压到了临界点；先把测量基座修干净，再用重试与台账把剩余抖动**量化**，才谈得上合并门槛。

---

## 1. 审计范围与方法

| 维度 | 覆盖 |
|---|---|
| 运行日志 | `.local/t4-full-e2e.log`、`t4-full-e2e-2.log`、`t8-full-e2e.log`、`t9-full-e2e.log`、`t9-full-e2e-2.log`、`t4-catalog-e2e.log`、`t8-catalog-e2e.log` |
| 配置与脚本 | `playwright.config.ts`、`playwright.catalog.config.ts`、`scripts/e2e-api.ts`、`scripts/e2e-endpoints.ts`、`scripts/mysql/test-database.ts`、`tests/e2e/{list-test,identity-fixture,catalog-helpers}.ts` |
| 产品代码 | 加载态（`loading.tsx`/`route-skeleton.tsx`/`page-data-skeleton.tsx`）、列表与偏好、焦点与浮层、`use-submit-lock`、scan-workbench entry/paste、auth（`router.ts`/`login.ts`/`account-commands.ts`/`service.ts`） |
| 数据与实例 | 直连 `127.0.0.1:3307` 只读查询 `information_schema`、`@@innodb_*`、`.local/mysql/error.log`、`Get-WinEvent`（Application 日志） |
| 版本控制 | `git log/show` 确认 `fb61214`、`84b6cb8` 两处 test-only 修复 |

**证据等级定义**（本文所有结论都标注等级）：

| 等级 | 判定标准 |
|---|---|
| 已证实 | 两次以上独立证据（如日志 + 代码、或实测查询 + 代码），或提交可追溯 |
| 疑似 | 单一证据 + 可解释机制；未排除等价解释 |
| 待确认 | 缺关键证据（无 trace / 无状态码 / 无服务端日志），**不得据此下结论** |

---

## 2. 基线事实（本次复核，非引用）

| 项 | 值 | 出处 |
|---|---|---|
| 主套件规模 | 111 个 spec、270 个静态 `test()`、运行期 **378 例**（循环参数化展开）、118 个 spec 文件含 7 个目录 spec | 本次统计；日志 `Running 378 tests`。注：t1 口径的静态 `test()` 为 290，差异来自参数化/嵌套写法的统计方式，**运行期 378 例各口径一致** |
| 目录套件规模 | 7 个 spec / 20 例 | `playwright.catalog.config.ts:5` |
| 并发模型 | `workers: 1`、`fullyParallel: false`、单 worker 串行 | `playwright.config.ts:6-7` |
| 单例超时 | 30000ms（目录套件 60000ms） | `playwright.config.ts:8`、`playwright.catalog.config.ts:8` |
| 断言默认超时 | 5000ms（未显式设置 `expect.timeout`） | Playwright 默认 |
| 重试 | **未配置 = 0 次**；全仓无 `describe.configure({ retries })` | `playwright.config.ts`（无 `retries` 键） |
| 证据留存 | `trace: 'retain-on-failure'`，主套件输出到默认 `test-results/`（`.gitignore` 忽略）；目录套件输出 `.local/catalog-test-results` | `playwright.config.ts:13`、`playwright.catalog.config.ts:9` |
| 数据库 | 一轮 **1 个** `maozhi_test_<24hex>` 库，建库→迁移→`seedDemo`→三套证据夹具，指针写 `.local/e2e-database.json` | `scripts/e2e-api.ts:18-24` |
| 库回收 | 仅 `SIGTERM`/`SIGINT` 走 `shutdown()`→`dispose()`；Windows 下该路径实际未执行 | `scripts/e2e-api.ts:66-78`、`scripts/mysql/test-database.ts:11-15` |
| 会话 | 102/111 主套件 spec 走 `list-test.ts` 的 **worker 级** 会话（直接调 `login()` 服务，绕过 HTTP 限流）；其余走 UI 登录或 identity 夹具 | `tests/e2e/list-test.ts:8-48` |
| 每例清偏好 | `DELETE FROM user_list_preferences WHERE user_id='owner'`（storageState fixture） | `tests/e2e/list-test.ts:39-47` |
| 登录限流 | `/api/v1/auth/login` **20 次 / 15 分钟 / 单 IP**，计数含失败与锁定尝试 | `apps/api/src/features/auth/router.ts:11-19`、`packages/contracts/src/identity.ts:8-12` |
| 账号锁定 | 连续失败 **5 次锁 15 分钟**（429 `ACCOUNT_LOCKED`）；成功登录清零 | `apps/api/src/features/auth/login.ts:34-45` |
| 改密连带 | 改密执行 `DELETE FROM sessions WHERE username=?`，**撤销该用户全部会话** | `apps/api/src/features/auth/account-commands.ts:38` |
| Web 请求超时 | `WEB_REQUEST_TIMEOUT_MS = 30_000`，与 Playwright 单例超时**数值相同** | `apps/web/src/text.ts:20`、`apps/web/src/api/client.ts:41-42` |
| 服务端日志 | E2E 期间 API `LOG_LEVEL=silent`，`401/429/500` 无任何落盘 | `playwright.config.ts:20` |
| 实测耗时 | 主套件墙钟 40.4–40.9 min（测试净耗时 ≈2390s、均值 6.31–6.45s）；目录套件 4.4 min | 5 轮日志时长统计 |
| MySQL 实例 | 8.0.46、`innodb_buffer_pool_size=134217728`（128MB）、`innodb_redo_log_capacity=104857600`（100MB）、`max_connections=151` | 本次 `SELECT @@...` 实测 |
| MySQL 残留 | `maozhi_test_*` **312** 个、`maozhi_restore_*` **1,153** 个、schema 合计 **1,474**、表合计 **57,762**；孤儿账号 `mr_*` 1,175 个（t1 实测）；datadir 34.8GB / 1,475 目录（t1 实测） | 本次只读查询 + t1 |
| MySQL 错误日志 | 1,134 行；`MY-014089`（redo 写满等文件）**713** 次、`MY-014084`（线程无法预留 redo 空间）**304** 次；上一次启动 **22:37:03 → 22:38:15 就绪（72s）**，其中 `Starting XA crash recovery` → **非正常关闭** | `.local/mysql/error.log` 实测 |
| 指针库仍在 | `.local/e2e-database.json` 指向的 `maozhi_test_3f8753cff2ff4d183700006d` **确实仍存在**（`ptr_left=1`） | 本次只读查询 |

---

## 3. 五轮全量：失败分布

| 轮次 | 日志（落盘时间 +08） | 主套件 | 目录套件 | 失败事件 |
|---|---|---|---|---|
| R1 | `t4-full-e2e.log`（11-29 21:34） | 376/378 | 未跑（`&&` 中断） | 2 |
| R2 | `t4-full-e2e-2.log`（11-29 22:18） | 377/378 | 未跑 | 1 |
| R3 | `t4-catalog-e2e.log`（11-29 22:29） | — | **20/20**（4.4m） | 0 |
| R4 | `t8-full-e2e.log`（11-29 23:19） | 374/378 | **20/20**（23:24） | 4 |
| R5 | `t9-full-e2e.log`（11-30 00:07） | 377/378 | 未跑 | 1 |
| R6 | `t9-full-e2e-2.log`（11-30 00:48） | **376/378 中止**（第 376 条后 API 断连，无失败明细、无汇总） | 未跑 | ≥3 |

**关键观察**

1. **失败位次分散**：#94、#273、#361、#372–374、#376 —— 早、中、晚都有，**否定"末段数据膨胀才是主因"**。
2. **各轮负载一致**：净耗时 2,354–2,419s、均值 6.31–6.45s，说明不是"越跑越慢"，而是**窄窗口竞态**（5s 断言 + 30ms–300ms 级时序差）。
3. **同一代码路径跨轮表现不同**：numbering 在 R1 失败、R2–R6 通过；editor 在 R1/R2/R4 失败、R5/R6 通过（修复后）；说明这些不是稳定缺陷。
4. **目录套件 2 轮 20/20**：它"每例建库 + 每例起 API"（`tests/e2e/catalog-helpers.ts:10-24`），是本仓**唯一被证明稳定的隔离形态**——这是 §7 数据隔离建议的实证依据。

---

## 4. 失败矩阵（11 次事件 / 9 条用例）

| # | 用例（UI 语义） | 现象（日志原文摘要） | 归类 | 等级 | 证据 |
|---|---|---|---|---|---|
| 1 | `numbering.spec.ts:115` 配置空态/可重试错误/无权限/加载态 | `locator('.ant-skeleton')` **strict violation：解析到 60 个元素**（路由骨架 `.ant-skeleton-element` 与页面骨架并存） | 测试（选择器）＋产品（两阶段骨架） | 已证实·已修 | `t4-full-e2e.log:691`；修复 `fb61214` |
| 2 | `outbound-editor-consistency.spec.ts:58` 下拉建档回填/保存 | `scrollWidth-innerWidth` 期望 **0** 实得 **95**（`setViewportSize(1280)` 后立即测量，AntD 下拉仍停在 1440 坐标，约 300ms 后归 0） | 测试（同步测量）＋产品（浮层重定位延迟） | 已证实·已修 | `t4-full-e2e.log:734`、`t4-full-e2e-2.log:689`、`t8-full-e2e.log:695`；修复 `84b6cb8` |
| 3 | `outbound.spec.ts:115` 1280 布局/空态/退出登录 | 点"登录"后 5s 仍停 `/user/login?redirect=%2Foutbound`（`login()` 第 13 行 `toHaveURL` 失败，`14 × locator resolved to <html>`） | 共享状态（账号/限流） | 疑似（需状态码） | `t8-full-e2e.log:723` |
| 4 | `outbound.spec.ts:129` 入库单+基础资料 | 同上 | 共享状态 | 疑似 | `t8-full-e2e.log:757` |
| 5 | `outbound.spec.ts:158` 新建/编辑出库计划 | 同上 | 共享状态 | 疑似 | `t8-full-e2e.log:791` |
| 6 | `app-header-account.spec.ts:4` 账号菜单键盘/退出确认/锚点焦点 | **30.4s 超时**，等 `getByRole('dialog').getByRole('button', /取\s*取消/)` 始终未出现 | 产品（弹窗/浮层生命周期）或测试（下拉关闭竞态） | 待确认 | `t9-full-e2e.log:651,689` |
| 7 | `inbound-list-toolbar.spec.ts:47` 视图保存/复制/删除/焦点 | 10.0s 失败（同轮通过时 13.2s），推定命中 51–64 段 `toBeFocused` | 产品（焦点恢复多 owner）或测试 | 待确认 | `t9-full-e2e-2.log:306` |
| 8 | `scan-paste-retry.spec.ts:5` 二百条粘贴两批校验 | 9.5s 失败（同轮通过 7.3s），推定命中「仅计入有效 100/200 条」按钮状态断言 | **产品 P0**（§5.1）＋测试（无 settle） | 机制已证实·该次触发待确认 | `t9-full-e2e-2.log:520` |
| 9 | `stock-adjustment.spec.ts:13` 库存调整余额/流水/审计 | `/api/v1/stock/adjustments` 返回 **ECONNREFUSED 4313**，随后 dashboard、`auth/me` 同样拒连；整轮在 376/378 中止 | 环境（API 进程死亡） | 已证实 | `t9-full-e2e-2.log:687,690-695` |

**分类统计（按用例）**：测试侧 2（已修）｜共享状态 3（疑似）｜环境 1（已证实）｜产品 1（P0 代码链已证实）｜待确认 2。
**分类统计（按事件）**：测试侧 4｜共享状态 3｜环境 1｜待确认 3（scan-paste 的产品机制已证实，但该次触发放待确认）。

---

## 5. 根因分析

### 5.1 产品 P0：批量粘贴「检查并加入待录」静默吞点击

- 代码链：按钮 `loading={lock.busy}`，但 `disabled` **未包含** `lock.busy`（`apps/web/src/features/scan-workbench/paste.tsx:96-102`）；而 `useSubmitLock` 在动作完成后再额外保持 busy 到 **500ms**（`apps/web/src/components/form-protection/use-submit-lock.ts:8-27`、`SUBMIT_LOCK_MS=500` 见 `form-protection/copy.ts:29`）；antd Button 在 loading 期间**吞掉 onClick**。→ 500ms 内第二次点击被**静默丢弃**，界面无任何反馈；测试里表现为「仅计入有效 200 条」永不出现。
- 用户可感知影响：清点员在粘贴校验后连点确认时，第二次点击无效且无提示，误以为已提交（比 E2E 抖动严重）。
- 修复方向（未实施）：`disabled` 并入 `lock.busy`，或按钮 `loading` 期间给出 `aria-disabled` 与文案；并保证 `useSubmitLock` 的 500ms 不拦截「已结束但仍在锁窗」的合法第二次动作（或把锁窗收敛到动作耗时）。

### 5.2 产品 P1：busy 期间禁用输入导致焦点丢失

- `entry.tsx:41-53`、`paste.tsx:87-94`、`inbound/editor.tsx:152` 在 `busy` 期间把输入框/整表单 `disabled`，浏览器会移走焦点且不恢复 → 扫码枪连续录入断流；E2E 中表现为"第二次输入落空"。

### 5.3 产品 P1：占位行可点但不响应

- 列表 `keepPreviousData` 的 placeholder 期间行可见，但 `onRow`/勾选被占位层挡住且无视觉/aria 标记 → "点了没反应"，与真实点击体验混淆。

### 5.4 产品 P1：焦点恢复无唯一 owner

- `document-view-menu` 同步 + `afterClose`（三处）、`document-toolbar` 的 `rAF`、account-menu 的 250ms `setTimeout` 各自恢复焦点；同时 antd 6 Modal/Drawer 内置 `lockFocus` 会在 focusin 时强制拉回 → `toBeFocused()` 断言**天生对时序敏感**（矩阵 #6/#7 的直接土壤）。

### 5.5 环境 P0：MySQL 实例被历史残留拖到临界（实测）

- 残留 **312** 个 `maozhi_test_*` + **1,153** 个 `maozhi_restore_*`（schema 合计 1,474、表 57,762）、1,175 个孤儿账号、datadir 34.8GB；`innodb_buffer_pool_size` 仅 128MB、`innodb_redo_log_capacity` 仅 100MB。
- 错误日志 713 次 `MY-014089` + 304 次 `MY-014084`（反复"redo 写满/线程无法预留 redo 空间"）→ 提交写停顿；建库/迁移变慢。
- **11-29 22:37:03 启动 → 22:38:15 就绪（72s），日志出现 `Starting XA crash recovery` → 上一实例非正常关闭**。时间线：R2 结束 22:18、R3 结束 22:29、MySQL 于 22:30–22:37 间死亡、22:38 恢复、R4（t8）23:19 才开跑。Windows Application 日志在 22:00–23:20 无错误事件（本次查询为空）→ 死因**待确认**（无 OS 级证据）。
- 结论：**这是全轮抖动的共同放大器**，任何"偶发 5s 超时"都可能被它放大成失败；必须先清基线再谈稳定性。

### 5.6 环境 P0：临时库从不回收 + API 中途死亡

- `dispose()` 只在 `SIGTERM`/`SIGINT` 触发（`scripts/e2e-api.ts:66-78`），Windows 下 Playwright 停止 webServer 时该路径未生效 → **每轮 +1 库、约 +52 表**（本次复核指针库仍存在，`ptr_left=1`）。这是 §5.5 残留的直接制造者。
- R6 第 376 条前后 API 进程消失（`ECONNREFUSED`），**MySQL 未重启**（错误日志最后一条 `ready` 仍是 22:38）→ 不是数据库连带；API 自己静默死亡。因 `LOG_LEVEL=silent` 且未落盘 stdout，**死因无证据 = 待确认**。后果：该轮不能作合并证据，且临时库残留。

### 5.7 共享状态 P0：单 IP 登录限流余量只剩 2 次

- 单轮 HTTP/UI 登录请求静态计数 **≈19 次**：identity 9（`identity.spec.ts` 3 例：3+4+2）、outbound 5（4 UI + 1 PDA）、inventory-outbound 2、b6b-preferences 1、workbench-routing 1、app-header-account 1。
- 且尾部聚集：`#356`（workbench-routing）→ `#361`（app-header）→ `#362–364`（identity 9 次）→ `#365`（inventory-outbound 2 次）→ `#371–374`（outbound 5 次）≈ **18 次集中在最后约 15 分钟**，而限流是 **20 次/15 分钟/单 IP**（所有请求都来自 `127.0.0.1`）。
- 于是：**任何额外登录都会越线**（并发调试浏览器、单例重跑、人工补登）。越线后 15 分钟内，剩余 owner UI 登录一律 429，用例停在 `/user/login` —— 与矩阵 #3/#4/#5 形态完全一致（`.local/e2e-instability-summary.md`「outbound.spec 3 条登录失败」记录当时并发开了诊断浏览器，与该形态互相印证，但**仍缺一次状态码实证**）。
- 关联污染：账号失败计数/锁定是**全局**的（5 次即锁 15 分钟），改密会**撤销该用户全部会话**；单账号 `owner` 同时承担 UI 登录、API 会话、PDA/小程序会话。
- 差异：R6 同一批用例通过，说明这是"余量 + 外部登录"的临界问题，不是稳定缺陷。**仍需一次状态码证据**（429 vs 401）才能从"疑似"升级为"已证实"。

### 5.8 共享状态 P1：单库串行、无逐例重置、每例删共享偏好

- 一轮一库、一次播种、378 例串行累积写入；`list-test` 用 **worker 级** 会话（1 个 owner 会话复用 102 个 spec）；每例 `DELETE user_list_preferences WHERE user_id='owner'`（`tests/e2e/list-test.ts:39-47`）是"共享偏好"的补丁式清理，与 500ms 防抖 PUT 存在跨例落地窗口。
- 影响：依赖共享夹具（`DEMO-001`、`ACR-032`、单据号段、库存余额）的断言，其前提随执行顺序漂移；但**本轮未观察到顺序性失败**（位次分散），故列为 P1 而非 P0。

### 5.9 测试/框架 P1/P2

| 问题 | 证据 | 影响 |
|---|---|---|
| `retries=0` + 单 worker + 40 min | `playwright.config.ts`（无 `retries`） | 一次抖动即整轮红，且**无 flaky 统计** |
| 单例超时 = 请求超时 = 30000ms | `playwright.config.ts:8`、`apps/web/src/text.ts:20` | 卡死只表现为"超时"，无法区分"网络挂"与"产品慢"（矩阵 #6 的 30.4s 即此类） |
| 两阶段骨架：路由骨架 120ms 延迟 + 页面骨架 | `route-skeleton.tsx:9`（`LOADING_APPEAR_DELAY_MS=120`）、`loading.tsx:9`、`page-data-skeleton.tsx` | 断言可能落在任一阶段；裸 `.ant-skeleton` 必然歧义 |
| 骨架三阶段整树重建 | t2 审计：结果表 unmount→remount、外壳 div 复用、首帧 `canResize=false` | 焦点/列宽手柄/滚动位置时序敏感 |
| resize 后立即测量 | 72 处 `setViewportSize`、84 处 `scrollWidth` | AntD 浮层延迟重定位 → 假溢出（#2） |
| 裸 `.ant-*` 内部类选择器 | 204 处（`tests/e2e/**/*.ts`） | 升级 antd 即碎；与骨架/浮层实现强耦合 |
| 固定等待 | 仅 6 处 `waitForTimeout`（25–400ms），另有 `waitFor({timeout:2000})` 等短超时 | 数量不大，但都是"猜时间" |
| 焦点断言 | 31 处 `toBeFocused/toHaveFocus` | 与 §5.4 的多 owner 恢复叠加 |

### 5.10 证据链 P1：失败永远无法复盘

- 主套件 `outputDir` 是默认 `test-results/`（被 `.gitignore` 忽略），**R1–R6 的 `error-context.md` / `trace.zip` 在本机已全部不存在**（本次扫描：11-29 20:00 之后无任何 `trace.zip`、`error-context.md`）。
- 目录套件反而持久化（`.local/catalog-test-results`，但全绿只剩 `.last-run.json`）。
- API `LOG_LEVEL=silent` → 服务端 401/429/500 无日志。
- 后果：矩阵 #6/#7/#8 只能靠时长倒推行号；#3/#4/#5 无法确认 429/401；#9 无法确认进程死因。**这是本次审计最大的方法论障碍**，也是 P1 之首。

---

## 6. 账号与会话隔离方案

| 方案 | 做法 | 改动面 | 收益 | 风险/成本 |
|---|---|---|---|---|
| A0 现状 | 全站一个 `owner`；102 spec 用 worker 级服务登录；UI 登录 19 次/轮 | — | 简单 | 限流临界、锁定/改密连带、污染不可归因 |
| **A1 角色分账号（推荐先做）** | 用 seed/夹具建 `owner-ui`、`owner-api`、`owner-pda`、`owner-miniapp` 等**专用账号**，身份类用例沿用 identity 夹具的**每例随机账号**（`tests/e2e/identity-fixture.ts:26-40` 已是范式） | 测试侧 | 锁定/改密/撤销只影响自己的账号；限流 key 从"单 IP 全站"降为"按账号分散但仍同 IP"（限流仍按 IP，需 A3 或 A2 配合） | 需同步 seed 与少量断言（显示名/用户名） |
| **A2 减少 HTTP 登录次数（推荐先做）** | 把"登录 UI"覆盖收敛到 1–2 条专门 spec；其余用例一律用 `list-test` 式**服务级会话**（直接 `login()` 造 cookie），不产生 `/auth/login` 请求 | 测试侧 | 19 次/轮 → **≤6 次/轮**，限流余量从 2 次升到 14 次 | 需确认"服务级登录"不掩盖登录链路缺陷（登录链路仍有专门 spec） |
| A3 限流测试豁免 | 让 `AUTH_POLICY.httpLimit` 在 `NODE_ENV=test` 下可覆盖（env 或路由参数） | **产品代码** | 根治临界 | 须登记 `DECISION_LOG`，且不得在生产生效；有"测试绕过安全策略"的评审成本 |
| A4 会话按用例 | storageState 从 worker 级下放到每例（含改密/撤销用例） | 测试侧 | 消除跨例会话残留 | 每例多一次服务登录（无 HTTP 计数），耗时 +0.1s 量级 |

**建议组合**：A1（分账号）+ A2（收敛 UI 登录）+ A4（每例会话）；A3 作为"若清理后仍越线"的后备，需单独获批。**不推荐**单纯提高 `httpLimit` 到 1000——那会把真实安全策略在测试环境变成摆设，且掩盖"19 次登录"这一设计味道。

---

## 7. 数据隔离方案

现状：**一轮一库、一次播种、串行累积**（`scripts/e2e-api.ts:18-24`），目录套件却是**每例一库**（`catalog-helpers.ts:10-24`）且 2 轮 20/20。

| 方案 | 隔离单位 | 改动面 | 预计墙钟 | 结论 |
|---|---|---|---|---|
| S0 现状 | 库/轮 | — | 40.5m | 兜底，不消失 |
| **S1 唯一前缀 + 只读夹具（近期必做）** | 库/轮，但数据身份唯一 | 测试侧 | 40.5m | 所有新建实体（货主/商品/客户/单据/条码）用 `随机后缀`；`DEMO-*` 只读；禁止"全库计数"断言，改断"本前缀集合" |
| S2 库/worker（中期） | 库/worker + 端口/worker | `scripts/e2e-api.ts`、`playwright.config.ts` | 2 worker ≈ 25–30m | 需要端口/库名分配与 teardown，收益明确 |
| S3 库/spec（中期备选） | 库/spec | 夹具重构 | 未知（建库 ≈2–4s/次 × 111） | 仅在 S2 不足时评估 |
| S4 库/例 | 库/例 | 夹具重构 | >4h | 仅目录套件规模（20 例）可行，已被证明稳定 |

**四条数据纪律**（无论选哪个方案）：

1. **身份唯一**：新建实体必须带 `randomUUID().slice(0,8)` 后缀（本仓已大量使用该模式，如 `COUNT-xxxx`、`TX-xxxxx`）。
2. **夹具只读**：`DEMO-WH / DEMO-001 / ACR-032 / DEMO-CUST-1` 等"故事夹具"只读；任何用例不得对其做不可逆修改（需要改的用例自建实体）。
3. **禁止全局计数**：`total / COUNT(*)` 类断言改为"本前缀范围内的计数"；日志里的 50/100/200 行分页断言用前缀过滤保证稳定。
4. **清理可重入**：启动时 **sweep** 上次残留（按 `.local/e2e-database.json` 指针 + 超过 N 小时的 `maozhi_test_*`），结束时 `dispose()`，两者都做（单靠 teardown 在 Windows 不可靠）。

---

## 8. 等待、重试与断言规范（测试侧，先于产品改动）

| 规则 | 替代做法 | 理由 |
|---|---|---|
| 禁止裸 `.ant-skeleton` 判加载 | 只认 `data-testid="page-loading"`（`route-skeleton.tsx:136`）；页面级骨架用 `:not(.ant-skeleton-element)` + 作用域限定 | 两阶段骨架并存，strict locator 必炸（#1） |
| `setViewportSize` 后禁止立即测量布局 | `expect.poll(() => scrollWidth - innerWidth, { timeout: 1000 }).toBe(0)`，随后保留原断言 | AntD 浮层延迟重定位（#2，已按此修复） |
| 焦点断言前先"静场" | `await expect(trigger).toBeVisible()` → `await expect.poll(...)` 或 `toBeFocused({ timeout: 5_000 })` 前先等浮层关闭（`expect(dropdown).toHaveCount(0)`） | 多 owner 焦点恢复 + antd lockFocus（§5.4） |
| 网络就绪用 `waitForResponse`，不用固定 sleep | 已有 6 处 `waitForTimeout` 逐条替换；短超时 `waitFor({timeout:2000}).catch()` 只在"可选元素"场景使用 | 猜时间必然在满载时失效 |
| 禁用 `disabled` 期间的输入断言 | 断言"可输入"需先等 `busy=false`（`expect(button).toBeEnabled()`），避免用 `disabled` 抢焦点 | §5.2 |
| 断言必须能区分"产品错"与"环境错" | 关键用例捕获 `response.status()`（登录 200/401/429）、失败时把 `page.url()` 写入输出 | 本轮 4 条失败因缺状态码无法定论 |

**重试政策（建议，需登记台账）**：`retries: 1` **仅用于完整套件**（合并前/夜间），受影响 spec 与 PR 冒烟保持 0 重试；报告必须区分 **first-run 失败** 与 **flaky（重试后通过）**，且 flaky 必须进台账（§10）。**禁止**用重试把稳定失败"变绿"；也禁止把 `retries` 提到 3+ 掩盖设计问题。

---

## 9. 分层测试与 worker 梯度

现有决策（`docs/DECISION_LOG.md`「测试分层与验证节奏（生效，2026-11-28）」）只调整"什么时候跑"。本文**不推翻**它，只补充"跑的时候必须带什么证据 + 失败怎么判"。

| 层级 | 范围 | 触发 | 目标时长 | 门槛 |
|---|---|---|---|---|
| L0 PR 冒烟 | 约 40 条：登录/工作台/入库登记确认/出库确认/库存/报表/审计 | 每次推送 | ≤8 min | 0 失败（0 重试） |
| L1 受影响 | 按改动路径映射的 spec（如改 `features/scan-workbench/**` → scan-*） | 每次提交/修复 | ≤15 min | 0 失败（0 重试） |
| L2 合并前全量 | 主套件 378 + 目录 20，**各一次**（沿用现行硬门禁） | 合并 master 前 | ≈45 + 5 min | 见 §12 |
| L3 夜间 | 全量 × `--repeat-each=2` 或 `--shuffle`（1.65 支持） | 每晚 | ≈90 min | flaky 台账更新，不阻断 |
| L4 发布/里程碑 | 全量 + 慢网/双宽手工 + 目录套件 | 发布前 | 人工 | 同 L2 + 手工清单 |

**worker 梯度（演进路径，不是立刻改）**：

| 阶段 | 形态 | 前置改造 | 预期 |
|---|---|---|---|
| W0 现状 | 1 worker / 1 库 / 0 重试 | — | 40.5m |
| **W1（先做）** | 1 worker / 1 库 / `retries:1` / 证据留存 / 台账 | P1-1、P1-2 | 40.5m，可解释的绿灯 |
| W2 | 2–4 workers / **库+端口按 worker 分配** | S2、`e2e-endpoints` 参数化、`e2e-api` 支持 `--db`/`--port` | 15–25m |
| W3 | 按业务域 shard（入库/出库/报表/主数据各一 shard），shard 内串行 | W2 + shard 映射表 | 10–15m |

> 注意：W2/W3 会**放大**账号/限流问题（并发登录更多），必须与 §6 的 A1/A2 一起做；顺序反了会得到"更快但更红"的套件。

---

## 10. Flaky 台账（现行基线，含关闭条件）

| ID | 用例 | 现象 | 归类 | 证据 | 现状 | 复现/关闭方式 |
|---|---|---|---|---|---|---|
| FL-01 | `outbound-editor-consistency.spec.ts` 双宽溢出 | 1280 下 `overflow=95` | 测试时机 | 3 轮日志 + `84b6cb8` | **已关闭**（`expect.poll` 后 11.0/11.3s 通过） | `npx playwright test tests/e2e/outbound-editor-consistency.spec.ts --repeat-each=5` |
| FL-02 | `numbering.spec.ts` 加载态断言 | `.ant-skeleton` strict 命中 60 个 | 测试选择器 | `t4-full-e2e.log:691` + `fb61214` | **已关闭** | 同上，5× |
| FL-03 | `outbound.spec.ts` 登录（3 条） | 停在 `/user/login` | 共享状态（限流/账号） | `t8-full-e2e.log:723,757,791` | **开放**（疑似） | 捕获 `response.status()`；A2/A1 后 `--repeat-each=5` |
| FL-04 | `app-header-account.spec.ts` | 退出确认弹窗 30.4s 超时 | 待确认（焦点/浮层） | `t9-full-e2e.log:651,689` | **开放** | 先开证据（P1-1）复跑 5×；焦点 owner 收敛后关闭 |
| FL-05 | `inbound-list-toolbar.spec.ts:47` | 焦点断言失败（推定） | 待确认（焦点恢复） | `t9-full-e2e-2.log:306` | **开放** | 同上；断言改为 `data-testid` 作用域 + 静场后再断焦点 |
| FL-06 | `scan-paste-retry.spec.ts:5` | 「仅计入有效 200 条」未出现 | **产品 P0** + 测试 | `t9-full-e2e-2.log:520` + §5.1 代码链 | **开放** | 产品修复后 `--repeat-each=5` + 手工"500ms 连点"复现 |
| FL-07 | `stock-adjustment.spec.ts:13` | ECONNREFUSED，整轮中止 | 环境（API 死亡） | `t9-full-e2e-2.log:687,690-695` | **开放**（不可复现） | API stdout 落盘（P1-1）后重跑；死因查清才关闭 |
| FL-08 | 目录套件 20 例 | — | — | 2×20/20 | **无 flaky** | 保持每例建库 |

---

## 11. P0 / P1 / P2 整改路线

> 原则：**先修测量基座与隔离，再动产品语义**；每一项都要有"验收标准 + 验证命令"，且实施须另开批次。

### P0（阻塞合并，必须先做）

| 编号 | 内容 | 验收标准 | 验证 |
|---|---|---|---|
| P0-1 | **清理 MySQL 残留并调参**：删除 1,153 个 `maozhi_restore_*`、312 个 `maozhi_test_*`（保留 `maozhi_dev*`）、清理孤儿 `mr_*`；`innodb_redo_log_capacity` 100MB→≥512MB、`buffer_pool` 128MB→≥512MB；记录清理前后基线 | schema ≤10、表 ≤3k；`MY-014089/014084` 零新增；建库 + 迁移耗时有记录 | `SELECT COUNT(*) FROM information_schema.SCHEMATA`；`.local/mysql/error.log` 前后对比 |
| P0-2 | **临时库回收**：`dispose()` 真正执行（Windows 兜底：Playwright `globalTeardown` 或启动时 sweep 上次指针库 + 超时库） | 连续 2 轮结束后 `maozhi_test_*` 数量不增 | 轮次前后 schema 计数 |
| P0-3 | **登录限流隔离**：A2（UI 登录收敛到专门 spec）+ A1（分账号）；如需 A3 产品侧豁免，单独登记台账 | 单轮 `/auth/login` ≤6 次；尾窗余量 ≥10 次 | 日志/网络计数 + `--repeat-each=5` on outbound |
| P0-4 | **产品 P0 修复**：`paste.tsx` 按钮 `disabled` 并入 `lock.busy`（或加载期给出明确不可点语义） | 500ms 内连点两次不再静默丢弃；`scan-paste-retry` 5× 通过 | 单测/手工 + `--repeat-each=5` |

### P1（合并前完成，可与 P0 并行）

| 编号 | 内容 | 验收标准 |
|---|---|---|
| P1-1 | **证据留存**：主套件 `outputDir` 指向 `.local/test-results`（对齐目录套件）；失败保留 `trace.zip`+`error-context.md`；API 起 E2E 时 `LOG_LEVEL=info` 且 stdout 落 `.local/e2e-api.log` | 任一失败可在 `.local` 找到 trace 与服务端日志；`--last-failed` 可用 |
| P1-2 | **重试与统计**：完整套件 `retries:1`，报告区分 first-run/flaky，flaky 入台账 | 连续两轮全量都有"首跑失败/重试通过"清单 |
| P1-3 | **焦点/浮层生命周期**：焦点恢复收敛为**唯一 owner**（路由级 restore），Modal/Drawer 关闭后统一 restore；busy 期间不 `disabled` 输入 | 31 处焦点断言 5× 稳定；扫码枪连录不失焦 |
| P1-4 | **数据纪律**：S1（唯一前缀 + 夹具只读 + 禁全局计数）+ 每例会话（A4） | `--shuffle` 全量通过；无"顺序敏感"失败 |
| P1-5 | **声明式等待规范**：把 §8 六条规则写成 `tests/e2e/README`（或本文附录）并修掉 6 处固定等待 | review checklist 可勾选 |

### P2（后续演进）

| 编号 | 内容 |
|---|---|
| P2-1 | `.ant-*` 内部类选择器 204 处逐步替换为 `data-testid`（优先 dialog 91 处、resize 测量 72/84 处） |
| P2-2 | 骨架三阶段合并（或首帧即给 `data-testid` 稳定的骨架壳），减少 unmount/remount |
| P2-3 | 列表 placeholder 期间给出 `aria-busy`/骨架遮罩，禁止"可点无响应" |
| P2-4 | 每例 `DELETE user_list_preferences` 改为"每例独立用户"，消除共享偏好补丁 |
| P2-5 | W2/W3 worker 梯度（库/端口按 worker 分配） |

---

## 12. `84b6cb8` 合并判定与缺口

**判定：不可合并。**

| 门槛 | 现状 | 缺口 |
|---|---|---|
| G1 无 P0 未闭环 | ✗ | P0-1（MySQL 残留/崩溃）、P0-2（库不回收）、P0-3（限流临界）、P0-4（scan-paste 静默丢点击）全部开放 |
| G2 合并前完整 `npm run test` + `npm run test:e2e`（主+目录）各一次（现行硬门禁） | ✗ | 最近一次 R6 在 376/378 中止且无证据；R5 仍 1 失败 |
| G3 失败项均有 `--repeat-each=5` 隔离证据并登记台账 | ✗ | FL-03/04/05/06/07 全无隔离证据 |
| G4 失败可归因（产品/环境/测试/共享状态） | 部分 | 2 条待确认（FL-04/05）缺 trace；FL-03 缺状态码；FL-07 缺进程死因 |
| G5 证据可复盘（trace + 服务端日志随交付） | ✗ | `test-results/` 不存在、API silent |
| G6 无"未登记的产品改动" | ✓ | 两处修复均 test-only（`fb61214`、`84b6cb8`），产品零改动 |

**还缺的证据（按取得顺序）**：

1. **一轮干净全量**（主 378 + 目录 20）在清理后的 MySQL 上跑，且 `outputDir` 持久化、API 日志开启。
2. **状态码证据**：FL-03 那次到底是 429（限流）还是 401（凭据/会话）。取得方式：失败时打印 `response.status()` 与页面错误文案（P1-1 落地后自然可得）。
3. **隔离证据**：FL-03/04/05/06 各 `--repeat-each=5`（`npx playwright test <file> --repeat-each=5`），记录通过率。
4. **顺序无关性证据**：`npx playwright test --shuffle` 一轮，确认无顺序敏感失败（Playwright 1.65 支持）。
5. **产品 P0 的可感知复现**：手工在 500ms 内连点两次"检查并加入待录"，确认第二次静默丢失（1 分钟）。
6. **MySQL 基线前后对比**：清理后建库+迁移耗时、错误日志零新增、连续两轮无残留库。
7. **API 死因**：R6 的 `ECONNREFUSED` 是否可复现；若不能，至少要有 API stdout 落盘 + Node 退出码。

**不建议的做法**（会把问题从"可见"变成"隐藏"）：调大 `timeout` 到 60s、加 `waitForTimeout` 兜底、把失败用例 `test.fixme` 掉、`retries: 3` 刷绿、提高 `httpLimit` 到 1000、给 `.ant-skeleton` 加 `nth(0)` 了事。

---

## 13. 待确认清单（缺证据，不得据此下结论）

| 编号 | 待确认事项 | 现有唯一线索 | 需要的证据 |
|---|---|---|---|
| U-1 | FL-03 登录失败的真实原因（限流 429 / 凭据 401 / 会话被撤销） | 日志停在 `/user/login`，无状态码 | 失败时的响应状态 + 页面错误文案 |
| U-2 | FL-04 退出确认弹窗为何 30.4s 未出现 | 仅时长与断言行 | trace / `error-context.md`（DOM 快照） |
| U-3 | FL-05 具体失败的焦点断言（51–64 段推定） | 10.0s vs 通过 13.2s | trace |
| U-4 | FL-07 API 进程死因 | `ECONNREFUSED`；MySQL 未重启 | Node 退出码/stderr、系统事件 |
| U-5 | MySQL 22:30–22:37 非正常关闭的原因 | `XA crash recovery`；Windows 应用日志无错误事件 | mysqld stderr 落盘 / 系统日志 |
| U-6 | `mr_*` 孤儿账号 1,175 个的来源与清理影响 | t1 实测 | 清理后回归（备份/恢复演练不得依赖这些账号） |

---

## 14. 附录

### 14.1 证据索引

| 类型 | 路径 |
|---|---|
| 五轮日志 | `.local/t4-full-e2e.log:691,734,762-765`、`.local/t4-full-e2e-2.log:689,717-719`、`.local/t8-full-e2e.log:695,723,757,791,825-830`、`.local/t9-full-e2e.log:651,689,717-719`、`.local/t9-full-e2e-2.log:306,520,687,690-695` |
| 目录套件 | `.local/t4-catalog-e2e.log`、`.local/t8-catalog-e2e.log`（各 `20 passed`，4.4m） |
| 运行指针/残留 | `.local/e2e-database.json`（`maozhi_test_3f8753cff2ff4d183700006d`，本次复核仍存在于实例） |
| MySQL | `.local/mysql/error.log`（1,134 行；713×MY-014089、304×MY-014084；22:37:03→22:38:15） |
| 配置 | `playwright.config.ts:6-14,20`、`playwright.catalog.config.ts:5-14` |
| 脚本 | `scripts/e2e-api.ts:18-24,66-78`、`scripts/e2e-endpoints.ts:1-7`、`scripts/mysql/test-database.ts:11-15`、`scripts/mysql/local-config.ts:8-25` |
| 夹具/会话 | `tests/e2e/list-test.ts:8-48`、`tests/e2e/identity-fixture.ts:26-50`、`tests/e2e/catalog-helpers.ts:10-24` |
| 产品代码 | `apps/api/src/features/auth/router.ts:11-19`、`login.ts:28-53`、`account-commands.ts:38`、`packages/contracts/src/identity.ts:8-14`、`apps/web/src/text.ts:20`、`api/client.ts:41-42`、`components/form-protection/{copy.ts:29,use-submit-lock.ts:8-27}`、`features/scan-workbench/paste.tsx:87-106`、`entry.tsx:41-53`、`components/loading/route-skeleton.tsx:9,120-139`、`apps/web/src/loading.tsx:9` |
| 提交 | `fb61214`（编号页加载态断言避开路由骨架）、`84b6cb8`（等下拉重定位后再测双宽溢出）——均 test-only |
| 既有总结 | `.local/e2e-instability-summary.md`（其引用的 `.local/evidence/t8-editor-*`、`web-loading-*` 目录**不存在**，指针需修正） |

### 14.2 复核命令（只读/可直接执行）

```powershell
# 失败隔离 5 次（config 里的 webServer 会自动起 4313/5176）
npx playwright test tests/e2e/inbound-list-toolbar.spec.ts:47 --repeat-each=5
npx playwright test tests/e2e/scan-paste-retry.spec.ts:5 --repeat-each=5
npx playwright test tests/e2e/app-header-account.spec.ts:4 --repeat-each=5
npx playwright test tests/e2e/outbound.spec.ts --repeat-each=5

# 顺序无关性（Playwright 1.65 支持 --shuffle）
npx playwright test --shuffle

# 实例基线（密码走环境变量，不进命令行、不回显）
$env:MYSQL_PWD = (Get-Content .local/mysql/admin.json | ConvertFrom-Json).password
& 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe' '-h' '127.0.0.1' '-P' '3307' '-u' 'root' '-N' -e "SELECT COUNT(*) FROM information_schema.SCHEMATA"
$env:MYSQL_PWD = $null
```

### 14.3 术语

| 术语 | 含义 |
|---|---|
| 两阶段骨架 | 路由级 `page-loading` 骨架（120ms 延迟出现）+ 页面级数据骨架并存 |
| 锁窗 | `useSubmitLock` 在动作结束后仍保持 busy 的 500ms 窗口 |
| 共享状态失败 | 因账号/会话/偏好/单库数据在用例间共享导致的失败，非产品缺陷 |
| 尾窗 | 一轮最后约 15 分钟，登录请求密集区（与限流窗口同量级） |

### 14.4 与既有决策的关系

- 本文**不改变** `docs/DECISION_LOG.md`「测试分层与验证节奏（生效，2026-11-28）」：合并前完整 `npm run test` + `npm run test:e2e` 各一次仍是硬门禁。
- 本文**新增两类门槛**：证据留存（trace + 服务端日志）与 flaky 台账（含 `--repeat-each=5` 隔离证据）。二者属于"怎么算通过"，需用户确认后写入 `DECISION_LOG` 再实施。
- 本文**不授权**任何代码/测试改动；P0/P1/P2 的实施须另开批次。
- 本文**暂未登记**到 `docs/README.md` 的文档索引（本轮合同限定"只新建本文件"）；索引补一行的事待确认后处理，避免与队长汇总时的文档清单冲突。

### 14.5 修订记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-11-30 | 初版 | 综合三份只读审计（基础设施 / UI 生命周期 / 失败分布）；基线 `84b6cb8`；结论"不可合并"，P0 四项开放 |

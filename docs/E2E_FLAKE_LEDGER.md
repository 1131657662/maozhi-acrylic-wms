# E2E Flake 台账（E2E Flake Ledger）

> 用途：登记主套件 / 目录套件的失败与抖动证据，明确区分 **首跑失败**、**重试通过（flaky）**、**隔离复现** 与 **repeat5 通过率**，作为合并门槛「失败可归因、可隔离」的记录载体。
> 关系：`docs/E2E_STABILITY_AUDIT.md` §10 是 2026-11-30 的只读基线快照；**本文件是可写的现行台账**，两者冲突时以本文件的最新证据为准，并在本文件记录变更。
> 证据位置（`.local/` 已被 `.gitignore` 忽略，**不进 Git**）：
> - `outputDir`：`.local/e2e-artifacts/main/<用例目录>/`
>   - `trace.zip`（失败保留）
>   - `error-context.md`（失败时的 DOM/可访问性快照）
>   - `test-failed-*.png`（失败截图）
> - `.local/e2e-artifacts/report.json`：本轮 JSON 报告（含每个用例首跑/重试结果与耗时）
> - `.local/e2e-artifacts/e2e-api.log`：E2E API 服务端日志（`LOG_LEVEL=info`，含每次请求的 `method/path/status/ms/traceId`，启动/关闭标记）
> 说明：`report.json` 与 `e2e-api.log` 每次运行重写；需要保留某轮证据时，先把 `.local/e2e-artifacts/` 复制到 `.local/evidence/<轮次>/` 再跑下一轮。

---

## 1. 记录规则

| 字段 | 填写要求 |
|---|---|
| 轮次 / 日期 / HEAD | 分支 + `git rev-parse --short HEAD`，工作区是否干净 |
| 首跑（first-run） | 完整套件**未重试**的原始结果；首发失败必须记，不允许只记重试后的绿灯 |
| 重试（retry） | `retries: 1` 后第二次结果；`首跑失败 + 重试通过` = flaky，必须进本台账 |
| 隔离（isolation） | 单条用例单独运行（默认 `retries: 0`）是否稳定复现；复现率与次数 |
| repeat5 | 单条用例 `--repeat-each=5` 的通过数（如 `5/5`、`4/5`）；未跑写「未跑」 |
| 归类 | 产品 / 测试 / 环境 / 共享状态 / 待确认（用词与审计报告 §4 一致） |
| 证据 | 指向具体 `trace.zip`、`error-context.md`、API 日志行号或 `report.json` 路径 |
| 关闭条件 | 产品修复并 repeat5 通过，或测试修复并 repeat5 通过，或环境项已证实消除；**仅凭一次重试通过不得关闭** |

常用命令（在仓库根目录执行，`webServer` 会自动起 4313/5176 并写证据到 `.local/e2e-artifacts/`）：

```powershell
# 完整主套件（合并前门槛；是否带 retries 以当轮合同为准）
npx playwright test

# 目录套件
npx playwright test -c playwright.catalog.config.ts

# 只重跑上一轮失败（证据目录保留）
npx playwright test --last-failed

# 单条用例隔离（默认 0 重试）
npx playwright test tests/e2e/<spec>.spec.ts:<line>

# 单条用例 repeat5（隔离结论）
npx playwright test tests/e2e/<spec>.spec.ts:<line> --repeat-each=5
```

---

## 2. 单条用例台账（模板 + 现行条目）

> 新增失败时复制一行；「首跑 / 重试 / 隔离 / repeat5」四列缺一不得标记关闭。

| ID | 用例 | 现象 | 归类 | 首跑 | 重试 | 隔离 | repeat5 | 证据 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| FL-01 | `outbound-editor-consistency.spec.ts` 双宽溢出 | 1280 下 `overflow=95` | 测试时机 | 通过（修复后） | — | 通过 | 未跑（审计期） | `84b6cb8` | 已关闭 |
| FL-02 | `numbering.spec.ts` 加载态断言 | `.ant-skeleton` strict 命中 60 个 | 测试选择器 | 通过（修复后） | — | 通过 | 未跑（审计期） | `fb61214` | 已关闭 |
| FL-03 | `outbound.spec.ts` 登录（3 条） | 停在 `/user/login` | 共享状态（限流/账号） | 通过（W1 首跑，未复现） | 未用 | 不适用（登录收敛后不再走 UI/HTTP 登录） | 未跑 | W1 `.local/evidence/w1/main/e2e-api.log`：登录 5 次、无 429 限流；`.local/evidence/p0-3/` | **已关闭（2026-11-30，登录收敛 `b75a075`）** |
| FL-04 | `app-header-account.spec.ts` | 退出确认弹窗 30.4s 超时 | 待确认（焦点/浮层） | 通过（W1 未复现） | 未用 | 未跑（W1 无失败可隔离） | 未跑 | W1 `.local/evidence/w1/main/summary.json`（无失败）；旧证据 `t9-full-e2e.log:651,689` | 开放（P1-3 未做；W1 未复现，维持跟踪） |
| FL-05 | `inbound-list-toolbar.spec.ts:47` | 焦点断言失败（推定） | 待确认（焦点恢复） | 通过（W1 未复现） | 未用 | 未跑（W1 无失败可隔离） | 未跑 | W1 `.local/evidence/w1/main/summary.json`；旧证据 `t9-full-e2e-2.log:306` | 开放（P1-3 未做；W1 未复现，维持跟踪） |
| FL-06 | `scan-paste-retry.spec.ts` | 「仅计入有效 200 条」未出现 | 产品 P0 + 测试 | 通过（W1 首跑；新增锁窗用例亦通过） | 未用 | 通过（旧代码稳定失败、修复后通过） | **10/10**（2 用例 ×5） | `.local/evidence/p0-4/`（旧代码 trace 5.8 MB、repeat5、W1 `report.json`）；修复 `e939734` | **已关闭（2026-11-30，产品修复 + repeat5）** |
| FL-07 | `stock-adjustment.spec.ts:13` | ECONNREFUSED，整轮中止 | 环境（API 死亡） | 通过（W1 未复现） | 未用 | 未跑（W1 无失败可隔离） | 未跑 | W1 `e2e-api.log`（启动/退出标记完整、ECONNREFUSED=0）；旧证据 `t9-full-e2e-2.log:687,690-695` | 开放（环境项；证据链已具备，维持跟踪） |
| FL-08 | 目录套件 20 例 | — | — | 20/20（W1，合计 3 轮） | — | — | — | `.local/evidence/w1/catalog/` | 无 flaky |
| FL-09 | `list-ux-a-resize.spec.ts:50` inbound/outbound 长任务 | 拖拽预览期出现 1 个 `longtask` 51–61 ms，超过 `>50ms` 断言 | 环境（性能阈值 + 机器负载；本批未改该 spec 与拖拽路径） | 失败 ×2（R8 主套件首跑） | 通过 ×2（`retries=1`，10.2s/10.6s） | 复现：分支 `--repeat-each=5` **6/10**；同机 master 基线 `62faf3a` **3/10** | 分支 inbound 2/5、outbound 4/5；master 基线 inbound 0/5、outbound 3/5 | R8 `report.json` + `main/list-ux-a-resize-*`（trace/error-context/截图）；隔离 `flake-isolation-repeat5.log`、基线 `flake-baseline-master-repeat5.log`（基线为临时 `git checkout --detach 62faf3a` 后运行、跑后恢复分支）；均在 `.local/evidence/w1-loading-rebase/` | **开放；已接受例外（用户 2026-11-30）**：不阻断加载态批合并，性能阈值项继续跟踪；口径见 `DECISION_LOG`「加载态批合并门槛例外」 |


> W1（2026-11-30）已完成：主套件 **377/377 首跑全绿**（42.1 min，flaky=0）、目录套件 **20/20**（4.7 min），登录 5 次、MySQL 零新增告警、无 ECONNREFUSED。上表每一行均能指到 `.local/evidence/w1/` 或对应批次证据；「未复现」不等于已修，FL-04/05/07 保持开放并在 P1 批次跟踪。
>
> R8（2026-11-30，加载态 rebase 分支）：主套件首跑 **377 expected + 2 flaky / 0 unexpected**（44.6 min），重试后 **379/379**；目录套件 **20/20**（4.7 min）；HTTP 登录 5 次、ECONNREFUSED/RESET=0、MySQL 未重启、无遗留 `maozhi_test_*`。2 条 flaky 均为 FL-09 长任务阈值（51/61 ms），隔离 `--repeat-each=5` 复现 6/10，**同机 master 基线 `62faf3a` 同样复现且更差（3/10）**，属机器性能阈值/负载，与本批改动无关；**用户已于 2026-11-30 接受 FL-09 为环境 flaky（例外口径见 `DECISION_LOG`），不阻断本批合并**；首跑非严格全绿仍如实登记，不以「重试通过」冒充全绿。

---

## 3. 每轮全量记录（现行 + 模板）

| 轮次 | 日期 | 分支 / HEAD | 工作区 | 命令 | 主套件首跑 | 主套件重试后 | 目录套件 | flaky 清单 | 证据目录 |
|---|---|---|---|---|---|---|---|---|---|
| **R7(W1)** | 2026-11-30 | `codex/e2e-p0-hold` / `e939734` | 干净 | `npx playwright test --retries=1`；`npx playwright test -c playwright.catalog.config.ts --retries=1 --reporter=json` | **377/377 passed（42.1 min）** | 未使用重试（flaky=0） | **20/20 passed（4.7 min）** | 无 | `.local/evidence/w1/` |
| **R8** | 2026-11-30 | `codex/loading-rebase-w1` / `a41491a`（基于 `62faf3a`） | 干净 | `npx playwright test --retries=1`；`npx playwright test -c playwright.catalog.config.ts --retries=1` | 377 expected + **2 flaky** / 0 unexpected（44.6 min） | **379/379 passed**（2 条 retry 通过） | **20/20 passed（4.7 min）** | FL-09 ×2（长任务 51/61 ms） | `.local/evidence/w1-loading-rebase/` |
| R9（模板） | 待填 | 待填 | 待填 | 待填 | 待填 | 待填 | 待填 | 待填 | 待填 |

> 判定：
> - **绿**：首跑全绿；或首跑失败全部在重试后通过且已登记 flaky、隔离结论明确。
> - **红**：存在稳定失败（隔离可复现且 repeat5 未通过），或失败无法归因（缺 trace / 缺 API 日志）。
> - 报告必须同时给出首跑与重试后数字，禁止只报重试后的通过数。

---

## 4. 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-11-30 | 初版 | P0-1 证据留存配套模板；基线条目取自 `docs/E2E_STABILITY_AUDIT.md` §10（首跑/重试/隔离/repeat5 待 W1 补齐） |
| 2026-11-30 | R7(W1) 回填 | 主套件 377/377 + 目录 20/20 首跑全绿、flaky=0、登录 5；关闭 FL-03（登录收敛）、FL-06（paste 修复 + repeat5 10/10）；FL-04/05/07 未复现但保持开放；FL-08 累计 3 轮 20/20 |
| 2026-11-30 | R8 回填（加载态 rebase 分支） | 主套件首跑 377 expected + 2 flaky、0 unexpected，重试后 379/379；目录 20/20；新增 FL-09（`list-ux-a-resize` 长任务，分支 6/10、master 基线 3/10，环境项，开放）；证据 `.local/evidence/w1-loading-rebase/` |
| 2026-11-30 | FL-09 例外接受（用户确认） | 用户接受 FL-09 为环境 flaky，不阻断加载态批合并；台账状态改为「开放；已接受例外」，口径登记 `DECISION_LOG`「加载态批合并门槛例外」；其余规则（失败必留证、禁止用 retries 冒充全绿）不变 |

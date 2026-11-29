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
| FL-03 | `outbound.spec.ts` 登录（3 条） | 停在 `/user/login` | 共享状态（限流/账号） | 待 W1 | 待 W1 | 待 W1 | 待 W1 | `t8-full-e2e.log:723,757,791`；W1 起看 `e2e-api.log` 的 `status`（429/401） | 开放 |
| FL-04 | `app-header-account.spec.ts` | 退出确认弹窗 30.4s 超时 | 待确认（焦点/浮层） | 待 W1 | 待 W1 | 待 W1 | 待 W1 | `t9-full-e2e.log:651,689`；W1 起看 `main/.../trace.zip` | 开放 |
| FL-05 | `inbound-list-toolbar.spec.ts:47` | 焦点断言失败（推定） | 待确认（焦点恢复） | 待 W1 | 待 W1 | 待 W1 | 待 W1 | `t9-full-e2e-2.log:306` | 开放 |
| FL-06 | `scan-paste-retry.spec.ts:5` | 「仅计入有效 200 条」未出现 | 产品 P0 + 测试 | 待 P0-4 修复后 W1 | 待 W1 | 待 W1 | 待 W1 | `t9-full-e2e-2.log:520`；审计 §5.1 代码链 | 开放 |
| FL-07 | `stock-adjustment.spec.ts:13` | ECONNREFUSED，整轮中止 | 环境（API 死亡） | 待 W1 | 待 W1 | 待 W1 | 待 W1 | `t9-full-e2e-2.log:687,690-695`；W1 起看 `e2e-api.log` 末尾与退出痕迹 | 开放 |
| FL-08 | 目录套件 20 例 | — | — | 20/20（2 轮） | — | — | — | `.local/t4-catalog-e2e.log`、`t8-catalog-e2e.log` | 无 flaky |

> W1 起：上表每一行必须能指到本轮 `.local/e2e-artifacts/` 下的具体文件；「待 W1」= 本轮尚未取得证据，**不得据此下结论**。

---

## 3. 每轮全量记录（模板）

| 轮次 | 日期 | 分支 / HEAD | 工作区 | 命令 | 主套件首跑 | 主套件重试后 | 目录套件 | flaky 清单 | 证据目录 |
|---|---|---|---|---|---|---|---|---|---|
| R7(W1) | 待填 | 待填 | 待填 | `npm run test:e2e` | 待填 | 待填 | 待填 | 待填 | `.local/e2e-artifacts/` |

> 判定：
> - **绿**：首跑全绿；或首跑失败全部在重试后通过且已登记 flaky、隔离结论明确。
> - **红**：存在稳定失败（隔离可复现且 repeat5 未通过），或失败无法归因（缺 trace / 缺 API 日志）。
> - 报告必须同时给出首跑与重试后数字，禁止只报重试后的通过数。

---

## 4. 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-11-30 | 初版 | P0-1 证据留存配套模板；基线条目取自 `docs/E2E_STABILITY_AUDIT.md` §10（首跑/重试/隔离/repeat5 待 W1 补齐） |

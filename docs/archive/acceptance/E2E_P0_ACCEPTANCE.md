# E2E P0 止血批验收记录（E2E_P0_ACCEPTANCE）

> 批次：E2E 稳定性 P0 止血（审计 [E2E_STABILITY_AUDIT.md](../plans/../plans/E2E_STABILITY_AUDIT.md) §11 的 P0-1…P0-4 + W1 验证）
> 分支：`codex/e2e-p0-hold`（起点 `master@9ad3385`；前置 `dc04d72` 仅新增审计文档）；合并后收尾：`codex/e2e-p0-closeout`（仅 docs/.dsh）
> 代码 HEAD：`e939734`（`fix(scan): P0-4 …`）；收尾提交：`1f35f89`
> 合并状态：**已合并 master（2026-11-30，用户授权 `--no-ff`）**：merge `5c9c638`（父提交 `9ad3385` + `1f35f89`），origin/master 同步 `5c9c638`；工作区干净
> 执行：2026-11-30 06:50–08:20 (+08)；复核：t6 独立只读复核 **verdict=pass**
> 成熟度：本地合成库 + 本机 MySQL 8 + Playwright；**代码完成 ≠ 构建通过 ≠ 模拟器验证 ≠ 实体设备/生产验收**

---

## 1. 结论

P0 四项（证据留存、MySQL 清理/调参/回收、登录 ≤6、paste 吞点击）全部达成审计 §11 验收口径；W1 干净全量（主套件 377 + 目录套件 20）**首跑全绿、零 flaky**；t6 复核 pass 并补跑单测 `731/731`。**未改业务语义、未改库存/单据链路、未扩 worker；已按用户授权以 `--no-ff` 合并 master（merge `5c9c638`）。**

| 项 | 审计基线（2026-11-30 前） | 本批结果 |
|---|---|---|
| 主套件 | R1–R6：374–377/378，1–4 失败/轮，无 trace/服务端日志 | **377/377 首跑通过（42.1 min）**，flaky=0，report.errors=[] |
| 目录套件 | 20/20（2 轮） | **20/20（4.7 min）**，flaky=0 |
| HTTP `/auth/login` | ≈19 次/轮，尾窗逼近 20 次/15 min | **5 次/轮**（4×200 + 1×429 锁定用例预期） |
| 临时库残留 | `maozhi_test_*` 312、`maozhi_restore_*` 1,153、`mr_*` 1,175 | test/restore/账号清理后；每轮 teardown 回收 test 库 |
| MySQL 冷启动 | 72 s（含 XA crash recovery） | **0.9 s**（干净 shutdown 后；无 crash recovery） |
| MySQL 错误日志 | 1,134 行；MY-014089 ×713 / MY-014084 ×304 | 1,144 行；W1 全程**新增 0** |
| 失败证据 | `test-results/` 不留存；API `LOG_LEVEL=silent` | trace/error-context/screenshot + JSON 报告 + API 日志落 `.local/e2e-artifacts/` |
| 产品 P0 | 批量粘贴 500 ms 锁窗静默吞点击 | 已修（`e939734`），旧代码回归用例稳定失败、新代码 repeat5 通过 |

---

## 2. 提交与改动范围

| 提交 | 内容 | 主要文件 |
|---|---|---|
| `49096e5` | P0-1 失败证据留存 / JSON 报告 / API 日志 / 台账模板 | `playwright.config.ts`、`scripts/e2e-api.ts`、`docs/E2E_FLAKE_LEDGER.md` |
| `9449c4b` | P0-2 临时库回收 + MySQL 调参 + 脚本编码修复 | `scripts/mysql/test-database.ts`、`scripts/e2e-api.ts`、`scripts/e2e-teardown.ts`、`scripts/mysql/start.ps1`、`playwright.config.ts`、`.dsh/architecture.md` |
| `b75a075` | P0-3 登录收敛（服务级会话） | `tests/e2e/session.ts`（新）、`identity-fixture.ts`、`identity.spec.ts`、`outbound.spec.ts`、`inventory-outbound.spec.ts`、`b6b-preferences.spec.ts`、`app-header-account.spec.ts`、`.dsh/architecture.md` |
| `e939734` | P0-4 paste 锁窗修复 + 回归用例 | `apps/web/src/features/scan-workbench/paste.tsx`、`apps/web/src/components/form-protection/use-submit-lock.ts`、`tests/e2e/scan-paste-retry.spec.ts` |
| 本收口提交 | 验收/台账/计划/.dsh/AGENTS 口径 | 本文件、`DECISION_LOG`、`AUDIT_FINDINGS`、`IMPLEMENTATION_PLAN`、`E2E_FLAKE_LEDGER`、`.dsh/architecture.md`、`AGENTS.md`、`docs/README.md` |

- 产品代码只动 2 个文件：`paste.tsx`（paste 按钮状态 + `lockMs: 0`）与 `use-submit-lock.ts`（新增可选 `lockMs`，默认 500 ms 不变）。其余为测试/脚本/文档。
- 无迁移、无接口/契约/数据库结构变更；未写 `maozhi_dev`/`maozhi_dev_sample`。

---

## 3. 逐项验收

### P0-1 证据留存（审计 §5.10 / §11 P1-1 口径）

| 验收要求 | 结果 | 证据 |
|---|---|---|
| 主套件 `outputDir` 指向持久目录（不进 Git） | `.local/e2e-artifacts/main` | `.gitignore` `.local/`；`git check-ignore` exit 0 |
| 失败保留 trace + error-context + screenshot | `trace` retain-on-failure、`screenshot: only-on-failure`；error-context 自动生成 | `.local/evidence/p0-1-smoke/`（故意失败用例：trace 53 KB、error-context 1.6 KB、截图 14 KB） |
| 增加 JSON reporter | `report.json`（list 仍保留） | `.local/e2e-artifacts/report.json` |
| E2E API `LOG_LEVEL=info` 并落盘 | `scripts/e2e-api.ts` stdout/stderr → `e2e-api.log`；含启动/关闭与每请求 `traceId/status` | `.local/e2e-artifacts/e2e-api.log`（W1 有 database ready/seed/listening 标记） |
| `--last-failed` 可用 | `outputDir/.last-run.json` 存在 | W1 未用（无失败） |
| flake 台账模板 | 首跑/重试/隔离/repeat5/证据/关闭条件 + 每轮模板 | [E2E_FLAKE_LEDGER.md](../../E2E_FLAKE_LEDGER.md) |

### P0-2 MySQL 白名单清理、调参与库回收

| 验收要求 | 结果 | 证据 |
|---|---|---|
| 白名单只清理 test/restore 残留 + 孤儿 `mr_*` | 删除 **1,467 schema**（test 314 + restore 1,153）+ **1,175 账号**，0 失败（391 s）；保留 dev/dev_sample/preview 及非白名单命名的 heat_real/theme_t1 | `.local/evidence/p0-2/{drop-list-before.*,cleanup-result.json,summary.md}` |
| 调大 buffer pool / redo 并记录重启 | `innodb_buffer_pool_size` 128 MB→**1 GB**；`innodb_redo_log_capacity` 100 MB→**512 MB**；干净 shutdown + 重启 | `.local/mysql/my.ini`；`scripts/mysql/start.ps1` 模板 |
| 冷启动 / 错误日志改善 | 72 s → **0.9 s**；error.log 1,134→1,144 行仅启动信息；重启后 MY-014089/014084 **零新增** | `.local/mysql/error.log` |
| 测试库指针可回收 | e2e-api 启动按 `.local/e2e-database.json` 删残留 + sweep >120 min；Playwright `globalTeardown` 正常结束删本轮库 | `scripts/mysql/test-database.ts`、`scripts/e2e-teardown.ts`；W1 teardown 日志 |
| 不改业务数据 | dev_sample 60 表 / dev 19 表逐表 `COUNT(*)` 差异 0 | `inventory-before/after.json` |

### P0-3 登录收敛（≤6）

| 验收要求 | 结果 | 证据 |
|---|---|---|
| 单轮 HTTP `/auth/login` ≤6 | **5 次**（identity 4 + workbench AuthGate 1；含 1×429 锁定用例） | W1 `e2e-api.log` 过滤 `"path":"/api/v1/auth/login"` |
| 鉴权用例仍覆盖 | identity 三端会话/撤销/改密后旧 token 401/旧密码提示/锁定文案；AuthGate 回跳；渠道 HTTP 登录契约由 `apps/api/tests/identity-*` 覆盖 | W1 377/377；`identity.spec.ts`、`workbench-routing.spec.ts` 首跑通过 |
| 无并发账号争用 | workers=1；identity 每例随机 `b8b-*`；owner 会话按用例注入，outbound 退出只删自身会话 | `tests/e2e/session.ts`；W1 无 429 限流 |

### P0-4 paste 锁窗吞点击（产品）

| 验收要求 | 结果 | 证据 |
|---|---|---|
| 修复 paste.tsx:96-102 | `useSubmitLock({ lockMs: 0 })`；inspect 按钮 `disabled` 并入 `lock.busy`（busy 期显式 disabled+loading） | `e939734` |
| 不削弱写路径防连点 | `useSubmitLock` 默认仍 500 ms；`useCountingCommand` 防连点 + Idempotency-Key 不变；paste「仅计入」仍随 `command.busy` 禁用 | t6 复核；`use-submit-lock.ts` diff |
| 回归测试（500 ms 内二次点击） | 新增确定性用例：首次 check 延迟 300 ms 返 413，响应后立即二次点击；旧代码稳定失败（trace 5.8 MB 留档），新代码 repeat5 通过 | `.local/evidence/p0-4/`；`scan-paste-retry.spec.ts` |
| 定向测试 | `scan-paste-retry` 2 passed；`scan-paste-retry + scan-workbench --repeat-each=5` 15 passed；`tsc/build` exit 0 | `.local/evidence/p0-4/summary.md` |

### W1 干净全量（1 worker，retries 1）

| 项 | 结果 |
|---|---|
| 主套件 | `npx playwright test --retries=1` → **377/377 passed，42.1 min**；`expected=377/unexpected=0/skipped=0/flaky=0`；`errors=[]`；首跑全绿、**未使用重试** |
| 目录套件 | `npx playwright test -c playwright.catalog.config.ts --retries=1 --reporter=json` → **20/20 passed，4.7 min**；flaky=0 |
| 登录 | 5 次（4×200 + 1×429 预期锁定）；唯一 429 路径 `/auth/login` |
| 连接 | ECONNREFUSED / ECONNRESET = 0；API 全程存活 |
| 库回收 | 主套件 teardown 删除本轮库；跑后 `maozhi_test_* = 0`、指针不存在；目录套件每例库已回收 |
| MySQL | 全程未重启（PID/启动时间不变 07:07:18）；error.log 无新增；health 200 |
| 失败分类 | 无失败；无需隔离复跑 |

- 重试口径：配置 `retries` 仍为默认 0，W1 仅以 CLI `--retries=1` 执行；本轮无首跑失败，故无「首跑失败/重试通过」样本。该策略是否写入配置属 P1-2，见 §5。
- 证据：`.local/evidence/w1/summary.md`、`main/{run.log,report.json,summary.json,e2e-api.log}`、`catalog/{report.json,summary.json}`。

---

## 4. 复核与门禁

- **t6 独立复核 verdict=pass**：逐项复算 P0-1…P0-4 与 W1；文件、提交边界、证据路径、MySQL 参数与库状态均核对；无阻塞项。
- **单测硬门禁**：t6 补跑 `npm run test` → **731 tests / 0 fail / 25.5 min / exit 0**；跑后 `maozhi_test_*=0`。完整 `npm run build` → exit 0（P0-4 时已跑，t6 复核）。
- 合并：2026-11-30 用户授权后已以 `--no-ff` 合并 master，**merge `5c9c638`**（代码 HEAD `e939734`、收尾 `1f35f89`），origin/master 同步 `5c9c638`；合并后收尾在 `codex/e2e-p0-closeout`（仅 docs/.dsh）。

---

## 5. 未做 / 边界 / 残留（不阻塞本批）

1. **P1 未做**（审计 §11）：P1-2 `retries:1` 写入配置与 first-run/flaky 统计策略、P1-3 焦点/浮层唯一 owner、P1-4 数据纪律/`--shuffle`、P1-5 声明式等待规范。本批只在 W1 用 CLI `--retries=1`，配置默认仍 0。
2. **目录套件登录**：每例新建独立 API 实例（各自内存限流器），仍有约 22 次 UI 登录/轮；与主套件 4313 的 5 次互不影响，未改其用例。
3. **restore 演练残留（P1 风险）**：B8a-2 每轮留下约 3 个 `maozhi_restore_*` + 3 个 `mr_*` 账号；t2 的 sweep 只回收超龄 restore 库，不删对应账号，长期会累积孤儿账号。需下一批确认 B8a-2 断言后把「超龄 restore 库 + 对应 `mr_*` 账号」一起纳入 sweep。
4. **未改业务语义**：库存只认 Web 人工实发、扫码不参与库存、纸单/PDA/小程序通道等红线均未触碰；P0-4 只改按钮可点状态与锁窗时长。
5. **成熟度**：W1 为本机合成库 + 本机 MySQL 的自动化证据；不代表实体设备、微信真机、生产部署验收。

---

## 6. 复现命令

```powershell
# 干净起点（可选）：确认无临时库/指针、MySQL 参数
# （见 .local/evidence/w1/summary.md §3）

# 主套件（W1 口径：1 worker，retries 1 仅 CLI）
npx playwright test --retries=1

# 目录套件（JSON 落证据目录）
npx playwright test -c playwright.catalog.config.ts --retries=1 --reporter=json

# 登录次数（应为 5）
Select-String -Path .local/e2e-artifacts/e2e-api.log -Pattern '"path":"/api/v1/auth/login"'

# P0-4 回归（新用例；旧代码上应稳定失败）
npx playwright test tests/e2e/scan-paste-retry.spec.ts -g "锁窗内再次点击"

# 单测 / 构建（合并前硬门禁）
npm run test
npm run build
```

---

## 7. 证据索引（均在 `.local/`，不进 Git）

| 路径 | 内容 |
|---|---|
| `evidence/p0-1-smoke/` | 故意失败用例的 trace/error-context/截图/JSON/API 日志 |
| `evidence/p0-2/summary.md`、`inventory-before/after.json`、`drop-list-before.*`、`cleanup-result.json` | MySQL 清理/调参/回收证据 |
| `evidence/p0-3/summary.md`、`auth-login-posts.log`、`e2e-api.log`、`report.json` | 登录收敛证据（5 次） |
| `evidence/p0-4/summary.md`、`old-code/`（trace 5.8 MB）、`repeat5.log`、`build.log` | paste 修复与回归证据 |
| `evidence/w1/summary.md`、`main/`、`catalog/` | W1 全量证据（377 + 20、首跑/重试/失败统计） |

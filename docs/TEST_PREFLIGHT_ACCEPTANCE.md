# 测试预检 L0/L1/L2/L3 收口验收记录（TEST_PREFLIGHT_ACCEPTANCE）

> 批次：测试预检 L0/L1/L2 落地 + L3 合并门禁口径；团队 `test-preflight`
> 分支：`codex/test-preflight`（起点 `master@2ad1eb2`）；t5 时点代码 HEAD：`cef7ac3`（L0 `1d30587`、L1 `46b236c`、L2/L3 口径与 `check:preflight` `cef7ac3`）
> 合并状态：**未合并 master、未推送**；合并与推送仍须用户确认
> 复核：t4 只读评审 **verdict=pass**（2026-11-30，分支 @`cef7ac3`）；t4 另发现 impact-map 两个可靠性缺口，已开 t6 修复 / t7 复核。**本记录写于 t5 时点；t6/t7 后的最终字节与该两缺口结论以 t7 复核为准，队长另补一次 docs 小提交。**
> 成熟度：本地合成库 + 本机 MySQL 8 + Playwright；**未跑完整 L3（完整 test + 完整 E2E 各一次）**；未做实体设备/生产验收

---

## 1. 结论

L0 文案静态扫描 + allowlist、L1 impact-map 变更路径→E2E（无映射 fail closed）、L2/L3 跑测口径与 `npm run check:preflight` 已落地，`AGENTS.md`「验证与证据」与 `docs/DECISION_LOG.md` 已同步；旧「测试分层与验证节奏」时机表标已废弃并保留历史，E2E 失败证据 / flaky 台账 / 登录预算继续有效。t4 只读复核 **pass**，无阻塞项。

| 项 | 结果 |
|---|---|
| L0 `npm run check:preflight` | **exit 0**：typecheck + `check:copy`（0 命中）+ `check:design-tokens`（现有 18 / 新增 0）+ `check:hover-tooltip`（0 裸 DOM title），不启动浏览器 |
| L1 `npm run test:e2e:impact` | 119 个 spec / 101 个前缀全量映射；custom-fields 子目录只选 `custom-fields.spec.ts`，inbound/outbound 各自 spec；无映射路径列出并 **exit 1**；实跑只跑 `business-date.spec.ts`（1 passed，42.0s） |
| L2 / L3 口径 | 已写入 `AGENTS.md` 与 `DECISION_LOG` PRE-0…PRE-5；L2 不跑完整 test/E2E，L3 合并前完整 test + 完整 E2E 各一次；L3 后改代码重跑受影响 E2E |
| 产品影响 | **零产品代码/接口/契约/迁移/库存改动**；未写 `maozhi_dev_sample`；未合并 master |
| 遗留 | t6/t7 修复 impact-map 未跟踪/删除文件与 `scripts/` 漏判（AF-TP-1/2）；完整 L3 待合并队列执行；design-tokens B0 8 条待 UI token 批清理 |

---

## 2. 提交与改动范围

| 提交 | 内容 | 主要文件 |
|---|---|---|
| `1d30587` | L0 文案静态扫描 + allowlist | `scripts/check-copy.ts`、`scripts/copy/*`、`package.json`（`check:copy`、typecheck） |
| `46b236c` | L1 impact-map + fail closed | `tests/e2e/impact-map.json`、`scripts/e2e-impact.ts`、`scripts/e2e-impact/*` |
| `cef7ac3` | L2/L3 口径 + `check:preflight` + design-tokens B0 基线 | `AGENTS.md`、`docs/DECISION_LOG.md`、`package.json`、`scripts/design-tokens/allowlist.json` |
| 本收口提交 | 验收/台账/计划/.dsh | 本文件、`AUDIT_FINDINGS.md`、`IMPLEMENTATION_PLAN.md`、`.dsh/{overview,architecture}.md`、`DECISION_LOG` 验收链接 |

- 只改测试基础设施/脚本/文档；无产品代码、无接口/契约/迁移/数据库结构变更，无新依赖。
- 未写开发样本库；t2 的实跑 E2E 使用独立临时库，`e2e-teardown` 正常删库。
- 未合并 master、未推送。

---

## 3. 分层验收

### 3.1 L0 静态预检（`npm run check:preflight`）

| 验收要求 | 结果 | 证据 |
|---|---|---|
| 组合命令不启动浏览器 | `typecheck && check:copy && check:design-tokens && check:hover-tooltip`，exit 0 | 本机执行；`package.json` |
| 文案扫描范围/输出 | 扫 `apps/web/src` 510 个 TS/TSX 的字符串、模板片段与 JSX 文本；注释/标识符不参与；命中 15 禁用词输出 `file:line [词]「文案」` 并 exit 1 | `scripts/copy/*`；单测 18/18 |
| 业务短语白名单 | 「字段配置」「自定义字段」「待接入积木报表」不误报；P2-3 字段配置页 15 处「字段」按文件级 business 放行 | `scripts/copy/allowlist.json`；单测「P2-3 已批准…不报错」「普通「字段」仍命中」 |
| 存量豁免与清理口径 | 12 处 legacy（报表口径 7、备份恢复/粘贴核对校验 5）默认放行并给「待清理」；`check:copy -- --strict` 把 12 条计为失败 exit 1 | t4 复算；`scripts/copy/allowlist.json` |
| design-tokens 基线 | 现有 18（B6j-2 10 + `B0` 8）、新增 0、待清理 0、exit 0；B0 为 2026-11-30 登记的基线遗留（AF-WLS-5，非本批引入，待 UI token 批清理） | `scripts/design-tokens/allowlist.json`、AF-TP-4、AF-WLS-5 |
| 裸 DOM title | TSX 303、裸 DOM title 0 | `check:hover-tooltip` 输出 |
| 新脚本纳入类型检查 | `scripts/copy`、`scripts/e2e-impact` 均在 `npm run typecheck` 链内 | `package.json`；t3/t4 执行 |

### 3.2 L1 影响 E2E（`npm run test:e2e:impact`）

| 验收要求 | 结果 | 证据 |
|---|---|---|
| 路径前缀→spec | `tests/e2e/impact-map.json` 覆盖 **119 个 spec / 101 个 map 前缀**，最长前缀命中 | 单测「impact-map 覆盖全部 E2E spec」 |
| 示例：master-data/custom-fields | `master-data/custom-fields/` 只选 `custom-fields.spec.ts`；`master-data/` 其余选 12 个主数据相关 spec（含 custom-fields） | t4 复核；单测两组最长前缀用例 |
| 示例：inbound / outbound | 各自只选自身 spec，不交叉 | 单测「inbound 与 outbound 只跑各自 spec」 |
| 示例：数据/全局影响 | 契约、迁移、db/middleware/shared、根配置、E2E 服务器与夹具脚本映射 `all`；docs/.dsh/工具脚本/小程序/PDA/单测目录显式跳过 | 单测「契约、迁移与根配置映射为全部 spec」「E2E 服务器/夹具脚本…其他工具脚本跳过」 |
| fail closed | `--paths=apps/web/src/unknown/feature.ts` 在 stderr 列出未映射路径并 exit 1；无 smoke 分支 | t4 实测；L1 单测 |
| 只跑匹配 spec（真实执行） | `--paths=apps/web/src/features/business-date/` 只运行 `business-date.spec.ts`，Playwright **1 passed（42.0s）**，临时库 `e2e-teardown` 已回收 | t2 执行记录 |
| git diff 模式 | `--base=origin/master --dry-run`：18 个路径全部命中 skip/map，选出 112 主套件 + 7 目录套件，无未映射 | t4 复核 |
| 主/目录套件分流 | 目录套件用 `-c playwright.catalog.config.ts`；主套件用默认 config；串行执行 | `scripts/e2e-impact.ts`；catalog dry-run 输出 |
| 已知缺口 | 未跟踪/删除文件与 `scripts/` 漏判由 t6 修复、t7 复核（AF-TP-1/2）；本记录不把 t5 时点结果当作最终实现字节 | `AUDIT_FINDINGS` AF-TP-1/2 |

### 3.3 L2 / L3 跑测口径

| 验收要求 | 结果 | 证据 |
|---|---|---|
| 日常 L0 + L1 | 每次改动/提交前 `check:preflight` + `test:e2e:impact`，不再默认跑完整 test/E2E | `AGENTS.md`「测试预检分层 L0/L1/L2/L3」 |
| L2 批次收口 | `npm run build` + 定向 API/单测 + L1 受影响 E2E；不跑完整 `npm run test` 与完整 E2E | 同上；`DECISION_LOG` PRE-4 |
| L3 合并队列 | 合并 master 前完整 `npm run test` 与完整 `npm run test:e2e`（主套件 + 目录套件）各一次；硬门禁 | `AGENTS.md`；`DECISION_LOG` PRE-5 |
| impact-map 无映射 fail closed | 不得静默跳过或退回 smoke；新增/改名 spec 或目录必须同步映射，单测校验全部 spec 被映射 | `AGENTS.md`；L1 单测 |
| L3 后改代码重跑 | L3 通过后又改产品代码，至少按 impact-map 重跑受影响 E2E，再决定是否重新全量；同一批不重复跑完整 E2E | `AGENTS.md`；`DECISION_LOG` PRE-5 |
| 旧决定处理 | 旧「测试分层与验证节奏（2026-11-28）」标已废弃并保留历史；E2E P0 证据/flaky/登录预算继续有效 | `DECISION_LOG` 标题与本条；t4 复核 |

---

## 4. 验证命令与结果（t5 时点）

| 命令 | 结果 | 说明/证据 |
|---|---|---|
| `npm run check:preflight` | **exit 0** | typecheck + `check:copy`（0 命中）+ `check:design-tokens`（现有 18/新增 0/待清理 0）+ `check:hover-tooltip`（0） |
| `npx tsx --test scripts/copy/*.test.ts scripts/e2e-impact/*.test.ts` | **30/30 pass** | 文案 18 + impact 12（t4 复核亦 30/30） |
| `npx tsx --test scripts/design-tokens/*.test.ts` | **71/71 pass** | token 扫描器/allowlist 单测 |
| `npm run test:e2e:impact -- --paths=apps/web/src/features/master-data/custom-fields/copy.ts --dry-run` | **exit 0** | 只输出 `custom-fields.spec.ts`（主套件 1、目录 0） |
| `npm run test:e2e:impact -- --paths=apps/web/src/unknown/feature.ts --dry-run` | **exit 1** | 列出未映射路径（fail closed） |
| `npm run test:e2e:impact -- --paths=apps/web/src/features/business-date/` | **exit 0，1 passed（42.0s）** | 只跑 `business-date.spec.ts`，临时库 teardown 成功 |
| `npm run build` | **exit 0** | 严格 typecheck（含 `scripts/copy`、`scripts/e2e-impact`）+ Web 生产构建 |
| `git diff --check` | **exit 0** | 无空白错误 |

---

## 5. 证据边界与环境

- **代码/脚本完成**：是（分支 `codex/test-preflight`，t5 时点 HEAD `cef7ac3`；t6/t7 修复后另记）。
- **构建通过**：是（`npm run build` exit 0；t5 执行）。
- **L0/L1 脚本行为**：是（命令实跑 + 单测；t4 独立复核）。
- **完整 L3**：**未执行**（完整 `npm run test` 与完整 `npm run test:e2e` 属合并队列；本批未合并，不能宣称 L3 通过）。
- **浏览器/数据库**：仅 L1 实跑 1 个 spec，使用独立临时库并由 teardown 回收；未写 `maozhi_dev_sample`；未做实体设备/生产验收。
- **环境事件**：t4 复核中一次 `--paths` 演练误以非 dry-run 触发 E2E，已立即中止并按 `e2e-teardown` 回收临时库 `maozhi_test_af10b28176de9c31c0be9f9a`、删除指针；无残留服务、产品代码零改动、MySQL 3307 保持运行。该次运行不作为本批证据。
- **未合并**：master 仍为 `2ad1eb2`；合并与推送须用户确认。

---

## 6. t4 复核结论与非阻塞观察

t4 只读评审 **verdict=pass**（分支 @`cef7ac3`，未改实现）：check:copy 0 违规/27 豁免与 allowlist 逐项对应；impact-map 119 spec 全覆盖、custom-fields 最长前缀、inbound/outbound 隔离；未映射 fail closed；`check:preflight` exit 0；AGENTS/DECISION_LOG 口径一致。非阻塞观察及处置：

| # | 观察 | 处置 |
|---|---|---|
| 1 | `.dsh/architecture.md` §10 未同步 `check-copy` / `check-preflight` / `e2e-impact` 与两个单测目录 | **已关闭（t5）**：更新 `.dsh/architecture.md` §10 表格/命令与 `.dsh/overview.md` 的预检说明 |
| 2 | `git diff --diff-filter=ACMR` 不含未跟踪新文件与删除文件 | **AF-TP-1**：t6 修复、t7 复核；以 t7 后字节为准 |
| 3 | `scripts/` 整体 skip，仅 6 个 E2E 夹具脚本映射 `all`；`scripts/mysql/test-database.ts` 等改动不选 E2E | **AF-TP-2**：t6 修复、t7 复核；以 t7 后字节为准 |
| 4 | `master-data/custom-fields/` 只跑 `custom-fields.spec.ts`，页壳回归不在 L1 选中 spec 内 | **AF-TP-3**：设计取舍，由 L3 完整 E2E 兜底 |

---

## 7. 未做与后续

- **未合并 master、未推送**：合并与推送须用户确认；合并前按 L3 跑完整 test + 完整 E2E 各一次。
- **未跑完整 L3**：本批不宣称完整 test/E2E 通过。
- **t6/t7**：修复 impact-map 未跟踪/删除文件与 `scripts/` 漏判；t7 复核通过后，本记录与 `.dsh` 的最终字节以 t7 后为准（队长补 docs 小提交）。
- **design-tokens B0**：8 条基线遗留待 UI token 批迁移后删除；B0 不得用于新增裸值。
- **后续扩展**：新增/改名 E2E spec 或目录必须同步 `tests/e2e/impact-map.json`；新增文案业务词/存量豁免须在 `scripts/copy/allowlist.json` 写明原因并更新台账。

---

## 8. 修订记录

- 2026-11-30：新建本记录（t5 收口）。分支 `codex/test-preflight`（起点 `master@2ad1eb2`）；t5 时点 HEAD `cef7ac3`；t4 复核 pass；未合并 master，未跑完整 L3。t6/t7 修复 impact-map 可靠性缺口后，最终字节以 t7 复核与队长 docs 小提交为准。

# 测试预检 L0/L1/L2/L3 收口验收记录（TEST_PREFLIGHT_ACCEPTANCE）

> 批次：测试预检 L0/L1/L2 落地 + L3 合并门禁口径；团队 `test-preflight`
> 分支：`codex/test-preflight`（起点 `master@2ad1eb2`）；最终字节 HEAD：`a0974ca`（L0 `1d30587`、L1 `46b236c`、L2/L3 口径与 `check:preflight` `cef7ac3`、t5 收口 `b8609fd`、t6 impact-map 漏判修复 `8b5436c`、t8 最终字节同步 `a0974ca`）
> 合并状态：**已按用户授权以 `--no-ff` 合并 master：merge `effd89b`（parents `2ad1eb2` + `a0974ca`），代码 HEAD `a0974ca`，origin/master 同步 `effd89b`；合并后收尾在 `codex/test-preflight-closeout`（仅 docs/.dsh）。**
> 复核：t4 只读评审 **verdict=pass**（@`cef7ac3`）；t7 复核 impact-map 漏判修复 **verdict=pass**（@`8b5436c`）。t4 发现的未跟踪/删除与 `scripts/` 两个可靠性缺口已由 t6 修复并关闭 AF-TP-1/2；本记录已按 t8/t9 后字节同步。
> 成熟度：本地合成库 + 本机 MySQL 8 + Playwright；**未跑完整 L3（完整 test + 完整 E2E 各一次）**；未做实体设备/生产验收

---

## 1. 结论

L0 文案静态扫描 + allowlist、L1 impact-map 变更路径→E2E（无映射 fail closed）、L2/L3 跑测口径与 `npm run check:preflight` 已落地，`AGENTS.md`「验证与证据」与 `docs/DECISION_LOG.md` 已同步；旧「测试分层与验证节奏」时机表标已废弃并保留历史，E2E 失败证据 / flaky 台账 / 登录预算继续有效。t4 与 t7 只读复核均 **pass**，无阻塞项；本批已按用户授权合并 master（merge `effd89b`）。

| 项 | 结果 |
|---|---|
| L0 `npm run check:preflight` | **exit 0**：typecheck + `check:copy`（0 命中）+ `check:design-tokens`（现有 18 / 新增 0）+ `check:hover-tooltip`（0 裸 DOM title），不启动浏览器 |
| L1 `npm run test:e2e:impact` | 119 个 spec / **103 个 map 前缀**全量映射；变更集含 git diff（含删除）与未跟踪文件；custom-fields 子目录只选 `custom-fields.spec.ts`，inbound/outbound 各自 spec；无映射路径列出并 **exit 1**；实跑只跑 `business-date.spec.ts`（1 passed，42.0s） |
| L2 / L3 口径 | 已写入 `AGENTS.md` 与 `DECISION_LOG` PRE-0…PRE-5；L2 不跑完整 test/E2E，L3 合并前完整 test + 完整 E2E 各一次；**L3 后只允许 docs 变化，产品/测试代码再改必须新 SHA 再做新 L3**（TB-5；原「L3 后改代码重跑受影响 E2E」已被取代，历史保留） |
| 产品影响 | **零产品代码/接口/契约/迁移/库存改动**；未写 `maozhi_dev_sample`；已合并 master（merge `effd89b`） |
| 遗留 | 完整 L3 未执行（本次合并按用户授权，不宣称完整 test/E2E 通过）；design-tokens B0 8 条待 UI token 批清理；AF-TP-3（custom-fields 子目录只跑自身 spec）为设计取舍，由 L3 全量兜底 |

---

## 2. 提交与改动范围

| 提交 | 内容 | 主要文件 |
|---|---|---|
| `1d30587` | L0 文案静态扫描 + allowlist | `scripts/check-copy.ts`、`scripts/copy/*`、`package.json`（`check:copy`、typecheck） |
| `46b236c` | L1 impact-map + fail closed | `tests/e2e/impact-map.json`、`scripts/e2e-impact.ts`、`scripts/e2e-impact/*` |
| `cef7ac3` | L2/L3 口径 + `check:preflight` + design-tokens B0 基线 | `AGENTS.md`、`docs/DECISION_LOG.md`、`package.json`、`scripts/design-tokens/allowlist.json` |
| `b8609fd` | t5 收口：验收/台账/计划/.dsh | 本文件、`AUDIT_FINDINGS.md`、`IMPLEMENTATION_PLAN.md`、`.dsh/{overview,architecture}.md`、`DECISION_LOG` 验收链接 |
| `8b5436c` | t6 修复 impact-map 未跟踪/删除与 `scripts/` 漏判（t7 复核 pass） | `scripts/e2e-impact/{changes,map,e2e-impact}.ts`、`tests/e2e/impact-map.json` |
| `a0974ca` | t8 文档同步最终字节（t9 合并前字节） | 本文件、`AUDIT_FINDINGS.md`、`DECISION_LOG.md`、`IMPLEMENTATION_PLAN.md`、`.dsh/{overview,architecture}.md` |
| `effd89b` | 合并 master（`--no-ff`，parents `2ad1eb2` + `a0974ca`） | master 合并提交；合并后收尾在 `codex/test-preflight-closeout`（仅 docs/.dsh） |

- 只改测试基础设施/脚本/文档；无产品代码、无接口/契约/迁移/数据库结构变更，无新依赖。
- 未写开发样本库；t2 的实跑 E2E 使用独立临时库，`e2e-teardown` 正常删库。
- **已按用户授权以 `--no-ff` 合并 master（merge `effd89b`，代码 HEAD `a0974ca`，origin/master 同步 `effd89b`）**；合并后收尾仅 docs/.dsh。
- t6 后 impact-map：119 spec / 103 前缀；`scripts/` 不再整体 skip（`scripts/`、`scripts/mysql/` 与六个 E2E 服务器/夹具脚本映射 `all`）；变更集含未跟踪与删除文件。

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
| 路径前缀→spec | `tests/e2e/impact-map.json` 覆盖 **119 个 spec / 103 个 map 前缀**，最长前缀命中 | 单测「impact-map 覆盖全部 E2E spec」；t6/t7 |
| 示例：master-data/custom-fields | `master-data/custom-fields/` 只选 `custom-fields.spec.ts`；`master-data/` 其余选 12 个主数据相关 spec（含 custom-fields） | t4/t7 复核；单测两组最长前缀用例 |
| 示例：inbound / outbound | 各自只选自身 spec，不交叉 | 单测「inbound 与 outbound 只跑各自 spec」 |
| 示例：数据/全局影响 | 契约、迁移、db/middleware/shared、根配置映射 `all`；`scripts/`、`scripts/mysql/` 与 E2E 服务器/夹具脚本映射 `all`（不再整体 skip）；docs/.dsh/小程序/PDA/单测目录显式跳过 | 单测「契约、迁移与根配置映射为全部 spec」「scripts/ 不再整体跳过」 |
| fail closed | `--paths=apps/web/src/unknown/feature.ts` 列出未映射并 exit 1；未跟踪未知新文件同样 exit 1；无 smoke 分支 | t4/t6 实测；L1 单测 |
| 未跟踪/删除变更 | 变更集 = `git diff`（ACMR + D）∪ `git status --porcelain -z --untracked-files=all`；未跟踪 inbound 新文件 → 13 个 inbound spec；删除产品文件 `business-date/field.tsx` → `business-date.spec.ts`；删除 spec → exit 1 fail closed（必须同步 impact-map）；干净工作区才输出「无变更路径」 | t6 实测 + t7 复核；`AUDIT_FINDINGS` AF-TP-1 |
| 只跑匹配 spec（真实执行） | `--paths=apps/web/src/features/business-date/` 只运行 `business-date.spec.ts`，Playwright **1 passed（42.0s）**，临时库 `e2e-teardown` 已回收 | t2 执行记录 |
| git diff 模式 | `--base=origin/master --dry-run`：25 个路径全部命中 map/skip，选出 119 spec（112 主 + 7 目录），无未映射 | t6/t7 |
| 主/目录套件分流 | 目录套件用 `-c playwright.catalog.config.ts`；主套件用默认 config；串行执行 | `scripts/e2e-impact.ts`；catalog dry-run 输出 |
| 原已知缺口 | 未跟踪/删除文件与 `scripts/` 漏判已由 t6 `8b5436c` 修复、t7 复核 pass（AF-TP-1/2 关闭）；删除 spec 明确 fail closed | `AUDIT_FINDINGS` AF-TP-1/2 |

### 3.3 L2 / L3 跑测口径

| 验收要求 | 结果 | 证据 |
|---|---|---|
| 日常 L0 + L1 | 每次改动/提交前 `check:preflight` + `test:e2e:impact`，不再默认跑完整 test/E2E | `AGENTS.md`「测试预检分层 L0/L1/L2/L3」 |
| L2 批次收口 | `npm run build` + 定向 API/单测 + L1 受影响 E2E；不跑完整 `npm run test` 与完整 E2E | 同上；`DECISION_LOG` PRE-4 |
| L3 合并队列 | 合并 master 前完整 `npm run test` 与完整 `npm run test:e2e`（主套件 + 目录套件）各一次；硬门禁 | `AGENTS.md`；`DECISION_LOG` PRE-5 |
| impact-map 无映射 fail closed | 不得静默跳过或退回 smoke；新增/改名 spec 或目录必须同步映射，单测校验全部 spec 被映射 | `AGENTS.md`；L1 单测 |
| L3 后只允许 docs 变化 | L3 通过后只允许 docs 变化；产品/测试代码再改必须新 SHA 再做一次新 L3，不得只跑 impact-map 就宣称 L3 仍通过。原句「L3 通过后又改产品代码，至少按 impact-map 重跑受影响 E2E，再决定是否重新全量；同一批不重复跑完整 E2E」已由 2026-12-06 TB-5 取代，历史保留 | `AGENTS.md`「L3 后只允许 docs 变化」；`DECISION_LOG` PRE-5/TB-5；`TEAM_TEST_GOVERNANCE.md` §5 |
| 旧决定处理 | 旧「测试分层与验证节奏（2026-11-28）」标已废弃并保留历史；E2E P0 证据/flaky/登录预算继续有效 | `DECISION_LOG` 标题与本条；t4 复核 |

---

## 4. 验证命令与结果（最终字节 `a0974ca`；t5/t6/t7/t8 证据）

| 命令 | 结果 | 说明/证据 |
|---|---|---|
| `npm run check:preflight` | **exit 0** | typecheck + `check:copy`（0 命中）+ `check:design-tokens`（现有 18/新增 0/待清理 0）+ `check:hover-tooltip`（0） |
| `npx tsx --test scripts/e2e-impact/*.test.ts` | **18/18 pass** | changes 4 + impact 14（t6/t7）；原 t5 为 12/12 |
| `npx tsx --test scripts/design-tokens/*.test.ts scripts/copy/*.test.ts scripts/e2e-impact/*.test.ts scripts/check-hover-tooltip.test.mjs` | **108/108 pass** | 全部脚本单测（design-tokens 71 + copy 18 + impact 18 + hover 1） |
| `npm run test:e2e:impact -- --paths=apps/web/src/features/master-data/custom-fields/copy.ts --dry-run` | **exit 0** | 只输出 `custom-fields.spec.ts`（主套件 1、目录 0） |
| `npm run test:e2e:impact -- --paths=apps/web/src/unknown/feature.ts --dry-run` | **exit 1** | 列出未映射路径（fail closed） |
| `npm run test:e2e:impact -- --base=HEAD --dry-run`（未跟踪 inbound 新文件） | **exit 0，变更 1** | 选中 13 个 inbound spec；探针已删（AF-TP-1） |
| `npm run test:e2e:impact -- --base=HEAD --dry-run`（删除 `business-date/field.tsx`） | **exit 0，变更 1** | 只选 `business-date.spec.ts`；文件已恢复（AF-TP-1） |
| `npm run test:e2e:impact -- --base=HEAD --dry-run`（删除 spec） | **exit 1** | map 引用 spec 不存在 → fail closed，不静默少跑；文件已恢复 |
| `npm run test:e2e:impact -- --paths=scripts/mysql/test-database.ts --dry-run` | **exit 0** | 119 spec（112 主 + 7 目录）；`scripts/` 不再整体 skip（AF-TP-2） |
| `npm run test:e2e:impact -- --base=origin/master --dry-run` | **exit 0** | 25 个路径全部命中 map/skip，119 spec，无未映射 |
| `npm run test:e2e:impact -- --paths=apps/web/src/features/business-date/` | **exit 0，1 passed（42.0s）** | 只跑 `business-date.spec.ts`，临时库 teardown 成功 |
| `npm run build` | **exit 0** | 严格 typecheck（含 `scripts/copy`、`scripts/e2e-impact`）+ Web 生产构建 |
| `git diff --check` | **exit 0** | 无空白错误 |

---

## 5. 证据边界与环境

- **代码/脚本完成**：是（分支 `codex/test-preflight`，最终字节 `a0974ca`；t6 修复与 t7/t8 复核、同步已完成；已合并 master `effd89b`）。
- **构建通过**：是（`npm run build` exit 0；t5/t6 执行）。
- **L0/L1 脚本行为**：是（命令实跑 + 单测；t4 与 t7 独立复核 pass；e2e-impact 单测 18/18、全部脚本 108/108）。
- **完整 L3**：**未执行**（完整 `npm run test` 与完整 `npm run test:e2e` 未在本批执行；本次合并按用户授权，不宣称 L3 通过）。
- **浏览器/数据库**：仅 L1 实跑 1 个 spec，使用独立临时库并由 teardown 回收；未写 `maozhi_dev_sample`；未做实体设备/生产验收。
- **环境事件**：t4 复核中一次 `--paths` 演练误以非 dry-run 触发 E2E，已立即中止并按 `e2e-teardown` 回收临时库 `maozhi_test_af10b28176de9c31c0be9f9a`、删除指针；无残留服务、产品代码零改动、MySQL 3307 保持运行。该次运行不作为本批证据。
- **已合并**：master 合并提交 `effd89b`（parents `2ad1eb2` + `a0974ca`），代码 HEAD `a0974ca`，origin/master 同步 `effd89b`；合并后收尾在 `codex/test-preflight-closeout`（仅 docs/.dsh）。

---

## 6. 评审链与观察处置

t4 只读评审 **verdict=pass**（分支 @`cef7ac3`，未改实现）：check:copy 0 违规/27 豁免与 allowlist 逐项对应；impact-map 119 spec 全覆盖、custom-fields 最长前缀、inbound/outbound 隔离；未映射 fail closed；`check:preflight` exit 0；AGENTS/DECISION_LOG 口径一致。t7 复核 impact-map 漏判修复 **verdict=pass**（@`8b5436c`）：未跟踪/删除与 scripts 漏判已关闭，单测 18/18、全部脚本 108/108，未改实现。非阻塞观察及处置：

| # | 观察 | 处置 |
|---|---|---|
| 1 | `.dsh/architecture.md` §10 未同步 `check-copy` / `check-preflight` / `e2e-impact` 与两个单测目录 | **已关闭（t5）**：更新 `.dsh/architecture.md` §10 表格/命令与 `.dsh/overview.md` 的预检说明 |
| 2 | `git diff --diff-filter=ACMR` 不含未跟踪新文件与删除文件 | **已关闭（t6 `8b5436c` + t7 pass，AF-TP-1）**：变更集并入 `git status --porcelain -z --untracked-files=all` 与 `--diff-filter=D`；未跟踪新文件映射/未知 fail closed、删除产品文件选 spec、删除 spec fail closed；探针均恢复、工作区干净 |
| 3 | `scripts/` 整体 skip，仅 6 个 E2E 夹具脚本映射 `all`；`scripts/mysql/test-database.ts` 等改动不选 E2E | **已关闭（t6 `8b5436c` + t7 pass，AF-TP-2）**：移除 `scripts/` 整体 skip，`scripts/` 与 `scripts/mysql/` 映射 `all`；五个代表脚本 dry-run 均 119 spec |
| 4 | `master-data/custom-fields/` 只跑 `custom-fields.spec.ts`，页壳回归不在 L1 选中 spec 内 | **AF-TP-3**：设计取舍，由 L3 完整 E2E 兜底 |

---

## 7. 未做与后续

- **已合并 master**：merge `effd89b`（parents `2ad1eb2` + `a0974ca`），代码 HEAD `a0974ca`，origin/master 同步；合并后收尾在 `codex/test-preflight-closeout`（仅 docs/.dsh）。
- **未跑完整 L3**：本批不宣称完整 test/E2E 通过（本次合并按用户授权）。
- **impact-map 可靠性缺口**：t6 `8b5436c` 已修复、t7 复核 pass；AF-TP-1/2 已关闭（详见第 4/6 节与 `AUDIT_FINDINGS`）。
- **design-tokens B0**：8 条基线遗留待 UI token 批迁移后删除；B0 不得用于新增裸值。
- **后续扩展**：新增/改名 E2E spec 或目录必须同步 `tests/e2e/impact-map.json`；新增文案业务词/存量豁免须在 `scripts/copy/allowlist.json` 写明原因并更新台账。
- **团队执行边界（2026-12-06）**：L0–L3 定义与本文件验收历史不变；T1–T8 的跑测预算、**全量必跑/L3 未通过不得合并**、防重跑、串行单跑者与测试台账规则见 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) 与 `DECISION_LOG` TB-1…TB-13。

---

## 8. 修订记录

- 2026-11-30：新建本记录（t5 收口）。分支 `codex/test-preflight`（起点 `master@2ad1eb2`）；t5 时点 HEAD `cef7ac3`；t4 复核 pass；未合并 master，未跑完整 L3。
- 2026-11-30：t6 `8b5436c` 修复 impact-map 未跟踪/删除与 `scripts/` 漏判，t7 复核 pass；本记录同步最终字节（HEAD `8b5436c`、103 前缀、18/18、108/108、AF-TP-1/2 关闭），`.dsh`/台账/计划/`DECISION_LOG` 同步；仍未合并 master、未跑完整 L3。
- 2026-11-30：t8 `a0974ca` 同步 t7 后文档最终字节；t9 按用户授权以 `--no-ff` 合并 master（merge `effd89b`，parents `2ad1eb2` + `a0974ca`，origin/master 同步），本记录/台账/计划/`DECISION_LOG`/`.dsh` 改「已合并」并写入合并信息；合并后收尾在 `codex/test-preflight-closeout`（仅 docs/.dsh）。
- 2026-12-06：补团队执行边界指针；L0–L3 定义与历史验收不变，新增 `TEAM_TEST_GOVERNANCE.md`（全量必跑、L3 未通过不得合并、防重跑、L2/L3 角色预算与台账）；只改文档，不改产品代码/测试/迁移。
- 2026-12-06（t10）：§1「L2 / L3 口径」与 §3.3「L3 后改代码重跑」旧句对齐 TB-5——L3 后只允许 docs 变化；产品/测试代码再改必须新 SHA 再做一次新 L3；原句保留并标注被 TB-5 取代，历史不删。与 `DECISION_LOG` TB-5/PRE-5、`AGENTS.md` 新规则一致。

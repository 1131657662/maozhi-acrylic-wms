# P14 数据看板 v2 验收记录（DASHBOARD-v2）

> 验收日期：2026-12-13（上海时间）
> 批次：**P14 数据看板 v2**（仅 `/dashboard` 展示层；工作台、壳、其他页面、API、契约、聚合、写入、数据库、权限、依赖均不改）
> 基线：`master = origin/master = 314a5691`（P7-2/P13 已合并；迁移最高 059，下一号 060 本批不用）
> 工作区/分支：`.local/p14-work` / `codex/p14-dashboard`
> 产品提交：`e4670f53`（P14 页面/KPI/筛选/明细） + `b16f1a9c`（冲回、空排行、非法货主日期修复）
> 测试提交：`d1b2550e`（E2E/fixtures/impact-map）
> 验收记录提交：本文件所在 closeout 提交（以分支 `codex/p14-dashboard` HEAD 为准）
> 状态：**实现完成、L0/定向单测/build/L1 通过；浏览器模拟验证完成；完整 L3 未全绿（主套件 605/608，3 条既有 longtask；目录 22/22），用户已按既有 FL-09/FL-20 环境例外接受原始数字；已合并 master `c2e54370` 并 push；预览 head `c2e54370`（产品树；docs closeout 随后）**
> 证据：`.local/evidence/p14/`（不进 Git）；规格：`WORKBENCH_SPEC` P14、`OVERVIEW_PAGES_REDESIGN` §10、`DECISION_LOG` P14-1…P14-12；派发合同 `.local/P14-CONTRACT.md`

---

## 1. 范围与不变量

- **只改 `/dashboard` 展示层**：`apps/web/src/features/analysis/` 及对应测试/文档；工作台 `/`、Web 壳、其他页面零改动。
- **单快照只读**：`GET /api/v1/web/analysis` 一个请求、30 秒查询缓存；不新增 API/契约/迁移；应用、数据库、写链、权限不变。
- **计数不变**：**40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**；`routes.ts`、`sidebar-menu` 与 `master` 零 diff。
- **角色**：admin / operator 同权只读；无新权限点、无写操作。
- **数据语义**：零、未知、失败分离；不可验证不补 0；货主缺名不展示编码；冲回/排名冲突不生成占比；未归龄与超 90 天分别守证据；收发结论独立于库存/归龄。
- **视觉**：沿用 antd 6.7 + ProComponents + 现有 ECharts/`Chart` + 项目 token；无新 UI 库/字体；页高上限 2,400 保留。
- **不做**：工作台/壳、库存/单据/审计写链、API/契约/迁移、数据库、权限、依赖、合并/push、实体设备/生产验收。

---

## 2. 提交与交付摘要

| 提交 | 内容 |
|---|---|
| `2248d987` | P14 规格/台账：`WORKBENCH_SPEC` P14.1–P14.5、`OVERVIEW_PAGES_REDESIGN` §10、`DECISION_LOG` P14-1…12、`IMPLEMENTATION_PLAN`、`PAGE_INVENTORY`、`WEB_UX_SPEC`；P72 冲突展示条款标废弃并保留历史 |
| `e4670f53` | 页面/筛选/预取、四 KPI + 小图、两行摘要、核对收发/库存原因弹层、趋势/星期柱、排行、库龄/周转、时效；新增 `analysis-copy.ts`、`analysis.css`、`dashboard-evidence.ts`、`duration-text.ts`；删除旧 `analysis-summaries.tsx`/`comparison-change.tsx` |
| `b16f1a9c` | 冲回/排名冲突占比抑制、空排行、非法/歧义货主日期、热力关闭回焦等修复 |
| `d1b2550e` | E2E 同步：`tests/e2e/analysis-dashboard.spec.ts`、专属 fixtures、`impact-map.json`；保留原 6 条主流程覆盖并新增 P14 场景 |
| closeout | 本验收记录、`E2E_FLAKE_LEDGER` P14 段、`IMPLEMENTATION_PLAN`/`PAGE_INVENTORY`/`WORKBENCH_SPEC`/`OVERVIEW_PAGES_REDESIGN`/`PRODUCT_MASTER`/`DECISION_LOG` 状态回写（docs-only，无产品代码） |

---

## 3. 验证结果

### 3.1 L0 / 定向单测 / 构建

| 项 | 命令 | 结果 |
|---|---|---|
| L0 | `npm run check:preflight` | **通过**；typecheck/copy/design-token/hover-tooltip 均 0 失败；禁用词 0、token 新增 0。保留 1 条历史 `dashboard-copy.ts [口径]` 白名单（无命中、非本批新增，待文案批清理） |
| 定向单测 | `npx tsx --test apps/web/tests/analysis-charts.test.ts apps/web/tests/dashboard-p14.test.ts` | **15/15 通过**（趋势整数克/缺月、周均值 84 日、时效短时长、预设/闰年/显式日期、预取一致性、冲回/排名、热力裁剪取反、库存证据） |
| 定向收口 | 同批 `targeted-final.log` | **31/31 通过**（含 impact-map 映射/未跟踪/删除路径等脚本测试） |
| 构建 | `npm run build` | **通过**（严格 typecheck + Web 构建；`build-final.log`） |

### 3.2 L1 影响 E2E

- 命令：`npm run test:e2e:impact -- --base=origin/master`；唯一 L2 跑者；`retries=0`、`workers=1`、独立临时库。
- **首跑 24/25**：唯一失败 `analysis-dashboard.spec.ts:126`「P14 chart units...」热力图关闭回焦；证据 `.local/evidence/p14/l1-r1-failed/`（trace/error-context/test-failed-1.png/report.json/e2e-api.log）。
- 归类：**产品问题（焦点恢复）**；根因是关闭时立即卸载弹窗打断焦点恢复；修复后以 `open` 控制 Modal、隐藏完成后销毁内容，原焦点断言不变。
- **repeat5 5/5**；最终 L1 **25/25 passed**（14 条 analysis-dashboard + 11 条 owner-filter），`report.json` `expected=25, unexpected=0, flaky=0`，耗时约 151.8s。
- 台账：`docs/E2E_FLAKE_LEDGER.md`「P14 数据看板 v2 · 热力图关闭回焦」；首跑失败保留，未用重试覆盖；**不关 FL-09 等既有项**。
- L1 目录套件本批无命中；完整 L3（含目录 22/22）见 §3.3。

### 3.3 完整 L3（2026-12-13，候选 `5e336168`）

| 项 | 命令 | 结果 |
|---|---|---|
| 完整单测 | `npm run test` | **1054/1054 pass，fail 0，skipped 0，exit 0**，约 65.2 分钟 |
| 完整 E2E 主套件 | `npm run test:e2e`（主） | **605 passed / 3 failed / 0 flaky / 0 skipped，exit 1**，约 74.9 分钟 |
| 完整 E2E 目录套件 | `npm run test:e2e`（目录） | **22/22 passed，exit 0**，约 6.5 分钟 |
| 套件汇总 | `.local/e2e-artifacts/suites/summary.json` | `ok=false`（主套件失败、目录套件通过；不短路） |

3 条失败均为既有性能/环境长任务阈值，**不是 P14 页面失败**：

| 用例 | 实测 | 阈值 |
|---|---|---|
| `b6i4-resize-performance.spec.ts` inbound | 52 ms | >50 ms |
| `b6i4-resize-performance.spec.ts` outbound | 89 ms | >50 ms |
| `list-ux-a-resize.spec.ts` inbound | 54 ms | >50 ms |

隔离复现（同机、同配置、单 worker、零重试、`--repeat-each=5`）：**11 passed / 9 failed**；其中 `b6i4` **10/10 passed**（未复现），`list-ux-a-resize` **1/10 passed / 9 failed**（52–55 ms，稳定受环境/性能影响）。归类 **环境/性能（FL-09 同族；b6i4 为 FL-20 观察项）**；无 P14 产品回归。证据：

- `.local/evidence/p14/l3/unit.log`、`e2e.log`、`e2e-exit.txt`、`unit-exit.txt`
- `.local/evidence/p14/l3/e2e-artifacts/`（完整主/目录日志、`report.json`、`summary.json`、失败 trace/截图/error-context）
- `.local/evidence/p14/l3/isolate.log`、`isolate-exit.txt`、`isolate-artifacts/`

**L3 未通过，按纪律不合并、不 push**；同 SHA `5e336168` 不重跑完整 L3。是否按既有 FL-09/FL-20 例外接受，或先修复/隔离该性能问题，需用户明确决定；不得改 50 ms 阈值或删断言。

**用户决定（2026-12-13，明确批准）**：按既有 FL-09/FL-20 环境例外接受上述原始数字；**不写全绿、不关闭 FL、不改 50 ms 阈值、不删断言**；批准 P14 合并、push 与预览重建。记录见 `DECISION_LOG` P14-13 与 `E2E_FLAKE_LEDGER` P14 L3 段。

### 3.3 浏览器模拟验证（Playwright，Chromium，DPR=1）

| 对象 | 视口 | 结果 |
|---|---|---|
| 真实样本（`/dashboard?preset=previousMonth`，全部启用货主，按入账日期） | 1440×960 | 页高 **1,416**；无横滚；筛选一行；四 KPI 284×108；两图并排；排行三列 |
| 真实样本 | 1280×800 | 页高 **1,416**；无横滚；筛选一行（137/255/363/220）；四 KPI 244×108 |
| 真实默认（本月，2026-12-01～12-13） | 1440×960 | 页高 **1,252**（`final/dashboard-default-1440-full.png`）；零值/未知正确；截止库存 1,393.1562；结论「本期没有收发」 |
| E2E 专用夹具（合成数据） | 1440×960 / 1280×800 | 页高 **1,656**；图表底对齐 785；无横滚；三列排行；两行摘要 |
| E2E 专用夹具 | 390×844 | 页高 **3,690**；无页面横滚；长名/停用多选无控件矩形重叠 |
| 交互 | 1440/1280 | 期间切换、核对收发/库存原因/逐月核对/183 日热力/排除项弹层可打开并关闭回焦；键盘选日/下钻；排行展开前 10；无 console error |

证据：
- 真实样本：`.local/evidence/p14/final/dashboard-1440.png`、`dashboard-1440-full.png`、`dashboard-1280.png`、`dashboard-1280-full.png`、`dashboard-default-1440.png`。
- E2E 夹具：`.local/evidence/p14/fixtures/dashboard-1440.png`、`dashboard-1440-full.png`、`dashboard-1280.png`、`dashboard-390.png`、`long-owners-1280.png`、`dashboard-1440-heatmap.png`、`metrics.json`。
- 交互：`.local/evidence/p14/draft2/interactions.json`；失败轮：`.local/evidence/p14/l1-r1-failed/`；最终 L1：`.local/evidence/p14/l1-final-artifacts/`；repeat5：`.local/evidence/p14/repeat5-artifacts/`。
- 日志：`l0-final.log`、`targeted-final.log`、`build-final.log`、`l1-final.log`、`repeat5.log`、`T4-BASELINE.md`。

### 3.4 只读复核（非实现者视角）

- `git diff --name-only master...HEAD` 仅 `apps/web/src/features/analysis/`、`apps/web/tests/`、`tests/e2e/`、`docs/`；无允许范围外产品文件。
- `apps/api`、`packages/contracts`、`apps/api/migrations`、`apps/web/config/routes.ts`、`apps/web/src/components/sidebar-menu` 与 `master` **零 diff**；计数 40/15/23/7 未变；无新依赖。
- 主页面仍只发一个 analysis 请求；预取/查询/返回/下钻共用日期与货主规范化；非法/倒序/未来/超 367 天不发请求。
- 截图核对：真实样本零/未知、库存待核验、货主缺名（显示「历史未记录」或「当前档案名，历史名称未记录」）、三列排行、长货主名/停用标签、390 无横滚均符合 P14 规格。
- 未发现 blocker/high/medium 产品缺陷；1 条 low residual 为历史 copy 白名单未清理（不影响功能/验收）。

---

## 4. 页面计数与边界

| 项 | 实测 | 结果 |
|---|---|---|
| 路由 path | 40 | 与 master 零 diff |
| `hideInMenu` | 15 | 零 diff |
| 侧栏可见项 | 23（2/2/6/7/3/3） | 零 diff |
| 报表分析入口 | 7 | 零 diff |
| 迁移 | 118 文件 / 最新 059 | 本批不新增、不应用 060 |
| API / 契约 | 零 diff | 单 analysis 请求保持 |
| 写链/权限/依赖 | 零 diff | 只读、admin/operator 同权 |

---

## 5. 未做、残留与证据边界

- **完整 L3 未全绿，用户按既有例外接受**：单测 1054/1054、目录 22/22 通过；主套件 605/608，3 条失败均为既有性能/环境长任务（FL-09 同族/FL-20 观察），隔离后 b6i4 10/10 未复现、list-ux 1/10 通过。用户明确接受原始数字，不写全绿、不关闭 FL、不改阈值；合并/push/预览已获批准。
- **未合并/未 push**：`codex/p14-dashboard` 仅本地分支；master 未变；合并、推送、预览重建须用户明确批准。
- **未应用主预览**：主常驻预览 `5174/4311` 仍为 master `314a5691`；P14 使用临时构建/临时端口做浏览器模拟，不改变常驻预览。P14 预览重建需用户批准。
- **角色覆盖**：浏览器只登录 `owner`（UI 显示仓库管理员）；admin/operator 同权只读由规格/`AuthGate`/现有测试确认，未另做双账号截图。
- **样本覆盖**：真实样本验证了 2026-11、默认本月、全部货主、按入账日期；核销/冲回、空排行、非法/重复 owner、长名/停用、短时长、失败/加载/保留时间等由 E2E 专用合成夹具覆盖；生产数据与真实货主名称未验收。
- **修复/规格**：P14 已取代 P7-2 冲突展示条款；P72 旧行保留历史。`WORKBENCH_SPEC` P14 中的 108 KPI/28-36/四位吨/双宽单行/三列排行/弹层等已实现。
- **L0 残留**：`scripts/copy/allowlist.json` 的 `dashboard-copy.ts [口径]` 历史条目已无命中，仍被扫描器列为「待清理白名单」；不影响 P14 功能，建议文案批一并删除。
- **证据边界**：截图/日志/trace 只存 `.local/evidence/p14/`，不进 Git；本记录只登记结论与指针。

---

## 6. 三个结论分离

1. **L2 是否通过**：是。L0/定向单测/build/L1 25/25/repeat5 5/5 均通过；首跑失败已修复并保留证据。
2. **失败/flaky 是否可归因/关闭**：P14 首跑唯一失败为**产品焦点恢复**，修复后 repeat5 5/5，已登记 `E2E_FLAKE_LEDGER`；既有 FL-09 等未在本批关闭或改动。
3. **是否可合并**：**是（按用户明确环境例外）**。用户接受主套件 3 条既有性能/环境项（目录 22/22），保留原始数字、不写全绿、不关闭 FL、不改阈值；已于 2026-12-13 合并 master `c2e54370` 并 push；预览 head `c2e54370`（产品树；docs closeout 随后）。

---

## 7. 下一步

- 用户确认是否按 P14 候选合并；如需合并，先批准候选 SHA 与预览重建。
- 用户已按既有 FL-09/FL-20 环境例外接受；执行 `--no-ff` 合并、push 与预览重建；原始 L3 数字保留，不写全绿、不关闭既有 FL、不改阈值。
- 合并后更新 `IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`PAGE_INVENTORY` 状态与预览 head；预览重建使用合并后的 master 构建。
- 后续 UI 清理：历史 copy 白名单、控件级 12px/10px 字号复核（不阻断本批）。

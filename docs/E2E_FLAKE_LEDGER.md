# E2E Flake 台账（E2E Flake Ledger）

> 用途：登记主套件 / 目录套件的失败与抖动证据，明确区分 **首跑失败**、**重试通过（flaky）**、**隔离复现** 与 **repeat5 通过率**，作为合并门槛「失败可归因、可隔离」的记录载体。
> 关系：`docs/archive/plans/E2E_STABILITY_AUDIT.md` §10 是 2026-11-30 的只读基线快照；**本文件是可写的现行台账**，两者冲突时以本文件的最新证据为准，并在本文件记录变更。
> 证据位置（`.local/` 已被 `.gitignore` 忽略，**不进 Git**）：
> - `outputDir`：`.local/e2e-artifacts/main/<用例目录>/`
>   - `trace.zip`（失败保留）
>   - `error-context.md`（失败时的 DOM/可访问性快照）
>   - `test-failed-*.png`（失败截图）
> - `.local/e2e-artifacts/report.json`：本轮 JSON 报告（含每个用例首跑/重试结果与耗时）
> - `.local/e2e-artifacts/e2e-api.log`：E2E API 服务端日志（`LOG_LEVEL=info`，含每次请求的 `method/path/status/ms/traceId`，启动/关闭标记）
> 说明：`report.json` 与 `e2e-api.log` 每次运行重写；需要保留某轮证据时，先把 `.local/e2e-artifacts/` 复制到 `.local/evidence/<轮次>/` 再跑下一轮。

---

## UI-CONSISTENCY 收口段（2026-12-19，t15；UIC-3 同批增补；不新增 FL）

- **范围与状态**：UI-CONSISTENCY（原 UI 部分 + UIC-3 入/出库单号与柜号拆分搜索）当前实现/测试字节 **`22c55bc3`**（父 `80d9db3d`；基线 `c42e1ca2`）；t13 独立 L2/视觉验证通过、t14 独立评审 pass（无 blocker/high/medium）；t15 收口 docs。**L2/视觉/评审通过 ≠ L3**；未执行 L3、未合并/推送；按用户 2026-12-19 指示，L3 待四组 L2 完成后在最终候选统一执行（四组名单以用户确认/统一 L3 清单为准，不虚构）。
- **FL-05（既有 OPEN；P23 R2 重开、P23 R3 未出现但未关闭）— t12 首跑复发 1 次（不关闭）**：`tests/e2e/inbound-list-toolbar.spec.ts` 视图菜单 `Escape` 关闭后焦点断言失败（既有 FL-05 同族；t12 首跑 **72 passed / 2 failed** 之一，另一个为 `owner-filter` 测试选择器问题）；**隔离单用例 1/1 pass（36.6s）**；t12 终跑 **74/74 通过**（`retries=0`、`workers=1`，10.6m）；**t13 独立 E-12 首跑 74/74 未复现**（`inbound-list-toolbar` 3/3）。未改该 spec、未重试、未改阈值/断言、**未关闭 FL-05**；**「未复现」≠「已修复/已关闭」**。证据：`.local/ui-consistency-t12-e2e.log`、`.local/ui-consistency-t12-toolbar-isolate.log`、`.local/ui-consistency-t12-e2e-final.log`、`.local/evidence/ui-consistency-split-search/verify/logs/e2e-e12.log`、`.local/ui-consistency-test-ledger.md`（t12/t13 段）。
- **其他首跑失败（非 FL）**：`owner-filter.spec.ts` t12 首跑因 `getByLabel('柜号')` 与 `aria-label=搜索柜号` 不匹配（测试选择器问题，业务行为正确；提交内改 `getByRole('textbox',{name:'搜索柜号'})`，等强更准）；t12 复跑 `inbound-list-toolbar + owner-filter` 14/14、t13 E-12 `owner-filter` 11/11 通过。不登记 FL。
- **FL 状态（t15 后）**：**FL-05 保持 OPEN**（t12 复发；未关闭；t13 未复现不关闭）；FL-09/FL-20 等按本台账保持，本批未涉及、未关闭；本批未新增 FL。`stock-details.spec.ts:669/:741` 测试漂移已由 `c42e1ca2` 修复（t14 单 spec 13/13、`retries=0`、`workers=1`、1.7m），属测试侧定向修复、非 L3、不关闭任何 FL，记录见 `UI_CONSISTENCY_ACCEPTANCE` §11-1。
- **L3 说明**：本段仅登记 L2 轮次失败/复发与 FL 状态，不是完整 L3；完整 L3 待四组 L2 完成后的最终候选执行；性能例外按用户 2026-12-19 口径（`DECISION_LOG` UIC-5），仅纯耗时边界差异/本机性能导致的 30s 级超时且无功能/接口/数据错误；不关 FL、不删断言、不放宽阈值、不用重试刷绿。

## P23 收口段（2026-12-18，T1 t39；不新增 FL）

- **P23 全程未用 retries 刷绿**；T7 各轮 `retries=0`、`workers=1`、独立临时库、独占端口。
- **t29 最终 L2（候选 `8a21d449`）未通过**：主套件 60/67（7 failed）、目录 30/31（1 failed）；8 失败 = 7 条测试漂移/可访问名/严格定位 + 1 条 A-01 旧 spec；隔离 6 failed/2 passed（同断言同点确定性）。**不新增 FL**（均为确定性测试/可访问性问题，非 flaky；后由 T6R t31 / T5 t32 修复并经 T8 t33/t34 pass）。
- **t35 复验 R2（候选 `cbe95baa`/`be3ecf9f`）**：主 27 spec/136 tests **134 passed/2 failed**、目录 31/31；仅剩 2 条旧 spec 确定性漂移（`boundary.spec.ts:141`、`product-code-hidden.spec.ts:53`）；隔离 `--repeat-each=5` 2 用例×5 → **0/5 通过**（5/5 失败）；**不新增 FL**；T3 t36 修复、T8 t37 pass。
- **t38 R3 通过**：主 35/35、目录 11/11 exit 0；**t42**（PG-1 修复后）主 39/39 exit 0；均无失败/无 flaky。
- **t31 / t32 修复轮**：T6R `configuration-p23` 13/13 + `numbering` 4/4 = 17/17 exit 0；T5 `catalog-abandon` 测试同步（T8 t34 pass）；无重试/无放宽断言。
- **并发/环境**：T3/T5 并行 `.umi` 共享编译冲突（`./core/defineApp`/`testBrowser` 解析失败、2m 超时）与端口占用曾致失败，归环境（不计产品/测试结论；T5 日志保留）；T7 最终轮独占 4313/5176、4312/5175。
- **FL 状态（2026-12-18 R3 后更新）**：**FL-05 重开 OPEN**（R2 复发；P23 本次例外；R3 未出现≠关闭）；**FL-09 保持 OPEN**（R3 未出现≠关闭）；**FL-20 保持 OPEN，P23 本次例外（R3 复发 70ms；不关闭/不写全绿/仅本次/不自动延伸；R3 未获批前不在例外内）**；**P23 不默认继承 FL 例外**；P23 仅使用用户批准的本次例外（FL-09、FL-05、FL-20；均不关闭/不写全绿/不自动延伸）；4 条负载/超时按用户 2026-12-18 环境例外（不改测试超时/断言；仅本次、不自动延伸）；未使用 retries；最终 L3 结果只落 `.local`/用户报告。
- 证据：T7 `final-l2.md`/`final-l2-r2.md`/`final-l2-r3.md`/`final-l2-r4.md` 与 `.local/evidence/p23/t7/final-l2*/`；`.local/p23-test-ledger.md`。

### P23 最终合并 L3 R1（t44，候选 `d0b2622a`，2026-12-18）——未通过（不新增 FL；FL 不关闭）

- 完整 `npm run test` **1163/1163 pass**（75.0m）；完整 E2E 主套件 **743 passed/4 failed**（87.7m，exit 1）、目录 **31 passed/0 failed**（10.1m，exit 0）；主未短路目录；总 exit 1（97m45s）；`retries=0`/`workers=1`/独立临时库/独占。
- 失败 4：① **FL-09 既有 OPEN ×2**：`list-ux-a-resize.spec.ts:50` inbound/outbound longtask 54/51ms>50ms；隔离 `--repeat-each=5` **5/10** 失败（inbound 3/5、outbound 2/5）；P23 未改该 spec/路径/`components/**`；**FL-09 保持 OPEN**；**用户批准 P23 本次既有 OPEN 例外（不关闭 FL、不写全绿；仅剩 FL-09 按原始数字交付候选；不自动继承 P5-3 旧例外）**。② **p5-3 ×2（新增，非 FL）**：`p5-3-owner-capability-catalog:401/459` ownerOption 未找到刚建货主（全量累计货主+选项窗口）；隔离 repeat5 **10/10 通过** → 共享状态/测试隔离，非产品缺陷、非确定性；**T3 t45 测试修复**（仅 `tests/e2e/p5-3-owner-capability-catalog.spec.ts` +8/-2：owner 下拉 click+`fill(name)` 触发服务端搜索再断言/选择、商品建档同；原断言全保留、无 retries/sleep/fixme；`--repeat-each=5` **35/35 exit 0**（6.8m；7 tests×5；累计 45 个新货主+种子）；产品零改动；报告 `.local/evidence/p23/t3/l3-p5-3-isolation.md`）+ **T8 t46 复核 pass**；测试修复后待 T7 t48 第 2 次 L3 验证；**不登记新 FL**。
- 纪律：按新增失败停下、未自动第 2 次；同 SHA 同条件只 1 次；第 2 次完整 L3 需新 SHA（用户已批准）→ T7 t48；**L3 后不追加提交（含 docs）**；L3 结果只 `.local`/用户报告；**不写全绿**。
- 证据：`.local/evidence/p23/t7/final-l3.md`、`.local/evidence/p23/t7/final-l3/`。
### P23 第 2 次完整合并 L3 R2（t48，候选 `23e446b8`/HEAD `b09902b8`，2026-12-18）——未通过 / 不满足“仅 FL-09”交付口径

- 完整 `npm run test` **1163/1163 pass**（72.2m；exit 0）；完整 E2E 主 **745 passed/2 failed**（88.9m；exit 1）、目录 **31 passed/0 failed**（9.4m；exit 0）；主未短路目录；总 exit 1（98m20s）；`retries=0`/`workers=1`/独立临时库/独占端口；未用 retries。
- **p5-3 修复验证通过 7/7**（R1 `:401/:459` 消除；T3 t45/T8 t46 pass）；R1 相关回归 `configuration-p23` 13/13、`master-p23` 15/15、`boundary` 2/2、`product-code-hidden` 2/2、`b6i4-resize-*` 通过（FL-20 未出现）。
- 失败 2：① **FL-09（用户批准 P23 本次例外内）**：`list-ux-a-resize.spec.ts:50` inbound longtask **54ms**>50ms；隔离 `--repeat-each=5` inbound **1 passed/4 failed**（可复现）；FL-09 保持 OPEN、不关闭、不写全绿；② **FL-05 复发（不在例外内）**：`inbound-list-toolbar.spec.ts:46` 第 54 行 Escape 关闭视图菜单后焦点未回「视图」按钮（Expected focused/Received **inactive** 5s）；**FL-05 已于 P21 关闭**；R1 同产品该 spec 通过；R2 相对 R1 产品/API/契约/迁移零改动；隔离 `--repeat-each=5` **5/5 通过** → **环境/测试时序（焦点恢复）**、非本次改动引入的确定性回归；**重开/登记 FL-05**；**用户批准 P23 本次例外：不关闭、不写全绿、仅本次、不自动延伸**。
- 判定：**不满足“仅 FL-09 为唯一失败项” → L3 未通过、不按例外交付候选、不可验收/合并**；第 2 次完整 L3（默认上限 2 已到）；未自动第 3 次；第 3 次需用户明确批准并登记原因；任何提交→新 SHA→再完整 L3；**L3 后不追加提交（含 docs）**；L3 结果只 `.local`/用户报告。
- 证据：`.local/evidence/p23/t7/final-l3-r2.md`、`.local/evidence/p23/t7/final-l3-r2/`（`failures-main/`、`e2e/`、`isolation/`（inbound-list-toolbar 5/5 通过；list-ux inbound 1/5 通过）、`npm-test.log`、`npm-test-exit.txt`、`npm-test-e2e.log`、`npm-test-e2e-exit.txt`）。
### P23 第 3 次完整合并 L3 R3（t51，最终候选 `00806e2e`，docs-only，2026-12-18）——未通过 / 不满足“仅 FL-09 与/或 FL-05”交付口径

- 完整 `npm run test` **1163/1163 pass**（71.7m；exit 0）；完整 E2E 主 **744 passed/3 failed**（101.3m；exit 1）、目录 **29 passed/2 failed**（14.5m；exit 1）→ **目录未全过**；主未短路；总 exit 1（115m51s）；`retries=0`/`workers=1`/独立临时库/独占；未用 retries。
- **通过**：p5-3 **7/7**、`configuration-p23` 13/13、`master-p23` 15/15、`boundary` 2/2、`product-code-hidden` 2/2；**FL-09/FL-05 本轮未出现**（`list-ux-a-resize` 2/2、`inbound-list-toolbar` 3/3）≠ 关闭（仍 OPEN）；目录除 2 条外均过。
- **5 失败（均不在本轮批准例外内）**：① **FL-20 既有 OPEN**：`b6i4-resize-performance:27` inbound 长任务 **70ms**>50ms；隔离 repeat5 **0/5 通过**（5/5 复现）；**P23 本次例外（用户 2026-12-18）**：保持 OPEN、不关闭、不写全绿、仅本次、不自动延伸；② **环境/负载超时 4 条**：`web-lists:40` stock/audit 30s 超时（隔离 **10/10 通过**；R1/R2 同产品通过）；`catalog-upload-errors:15` fixture 60s、`:30` login heading 5s（隔离 **10/10 通过**）；**按用户 2026-12-18 环境例外接受（不改测试超时/断言；仅本次、不自动延伸）**。
- **三轮对比**：R1/R2/R3 **同产品代码**（R2 仅 p5-3 测试、R3 仅 docs），失败集合彼此不同；**无产品确定性回归证据**；未修产品测试、未加 retries、未重跑完整；**不新增 FL**。
- **判定**：**L3 R3 未通过 / 不满足“仅 FL-09 与/或 FL-05”口径**（5 失败均非该例外 + 目录未全过）→ 不可验收/合并；用户批准第 4 次完整 L3（默认上限已到；原因：R3 仅 FL-20 + 4 条环境/负载超时，无产品确定性缺陷；FL-09/FL-05 本轮未出现；p5-3 7/7）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选，其他产品/新增/确定性/目录失败停下；不关闭 FL、不写全绿；不自动第 5 次；**L3 后不追加提交（含 docs）**；L3 结果只 `.local`/用户报告。
- 证据：`.local/evidence/p23/t7/final-l3-r3.md`、`.local/evidence/p23/t7/final-l3-r3/`（`failures-main/`、`failures-catalog/`、`e2e/`、`isolation-main/`（FL-20 0/5；web-lists 10/10）、`isolation-catalog/`（10/10）、`npm-test.log`、`npm-test-exit.txt`、`npm-test-e2e.log`、`npm-test-e2e-exit.txt`）。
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
| 关闭条件 | 见 §1.1 关闭标准（五列齐备 + 按根因给证据）；**仅凭一次重试通过或一次全量未复现不得关闭** |

### 1.1 关闭标准（澄清，2026-12-01）

> 口径来源：`AGENTS.md`「L3 失败诊断与重跑纪律」与 `docs/DECISION_LOG.md`「测试治理与 L3 失败诊断（生效）」。本节只澄清「什么时候能写已关闭」，不改变 §1 的记录字段。

1. **五列齐备**：`首跑 / 重试 / 隔离 / repeat5 / 证据` 缺一不得关闭；未跑的列写「未跑」并说明原因，不能留空。
2. **按根因给出证据**：
   - **产品修复**：修复提交（SHA）+ 原失败用例 `--repeat-each` 通过数（如 `20/20`）+ 相关 spec 回归；
   - **测试修复**：先证明「旧写法稳定失败」（隔离复现数据，如 `4/30`）→ 再给新写法 `--repeat-each` 通过数（如 `20/20`）+ 调用方 spec 回归，并在本行写明如何避免降低覆盖；
   - **环境项**：证实消除（如 API 日志 `ECONNREFUSED=0` 连续多轮、孤儿测试库 0）或有同机 master/基线对比说明「与本批无关」。
3. **不得关闭的情形**：仅一次重试通过；仅一次全量未复现；仅「本轮没再出现」；只改了重试次数/超时/等待时间但无复现数据；证据只有结论没有 trace/日志路径。
4. **关闭写法**：在 §2 对应行写日期、修复提交、通过次数，状态改「已关闭（日期，修复方式）」；历史行只增不删。
5. **与 L3 结论分离**：L3 通过不等于 FL 已关闭（P3-0a/b 即 L3 绿而 FL-11 开放），两者分别记录。

常用命令（在仓库根目录执行，`webServer` 会自动起 4313/5176 并写证据到 `.local/e2e-artifacts/`）：

```powershell
# 完整主套件（L3 合并前门槛；常规 L3 不启用 retries，失败不得原样重跑）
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

> 新增失败时复制一行；「首跑 / 重试 / 隔离 / repeat5 / 证据」五列缺一不得标记关闭（详见 §1.1）。
>
> **编号统一（2026-12-28，docs-only，t5 收口）**：P13-WX 原 `FL-28`（`reports-aging.spec.ts:373`）与 master/P25 的 `FL-28`（`stock-three-pages.spec.ts` P17 长用例超时；P25 T16 `b9c72bfd` 已关闭，见本文件 P25 段）撞号。本收口仅做 docs 重编号：**P13 `reports-aging.spec.ts:373` 统一为 `FL-29`**（P13 历史引用同步改号并保留撞号事实）；**P25 `FL-28` 及其关闭记录不变**。本文件 §2 现行最高编号为 **FL-32**（FL-30/31/32 为 2026-12-28 新登记/收口条目）。

| ID | 用例 | 现象 | 归类 | 首跑 | 重试 | 隔离 | repeat5 | 证据 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| FL-24 | `retry-numbering.spec.ts:40`（第 2 行商品下拉等待 `SRC-ERP-A` 选项） | P15 L3 R1 @ `77c13383` 主套件 601/608：第 2 行 `fill('SRC-ERP-A')` 后 30s 等不到 `.ant-select-dropdown:visible .ant-select-item-option`；失败快照第 2 行商品 combobox 为空、页面无 listbox，第 1 行 combobox 仍 `[active]`（新增行后立即 fill 的 ProFormList 重渲染/下拉打开时序） | **测试/时序（1/5 通过，非确定性；未发现产品丢值证据）** | 失败 ×1（P15 L3 R1 主 **601 passed + 7 failed**，`retries=0`） | 未用（L3 不启用重试） | 单 spec 隔离 `--repeat-each=5`：**4 failed / 1 passed（复现 4/5）** | **4/5 失败** | `.local/evidence/p15/l3/isolate-retry-numbering-repeat5.log`、`artifacts/retry-numbering-B1a-…/`（trace/error-context/png） | 开放（待第 2 次 L3 观察；若复现再交测试/产品定位）→ **已关闭（测试侧，2026-12-13）**：**t24** 修复新增行下拉时序（仅 `tests/e2e/retry-numbering.spec.ts`），repeat5 **5/5 passed**（1.3m），P15 L3 R2 @ `ce249fa8` **未复现**（`retry-numbering.spec.ts:60` 通过 12.0s）；证据 `.local/evidence/p15/t24/{single.log,single2.log,repeat5.log}`（修复前 1 failed → 修复后 1 passed 33.9s）；按关闭标准「首跑/重试/隔离/repeat5/证据」齐备后关闭（测试侧修复） |
| FL-25 | `custom-field-search.spec.ts:120` P2-5 自定义字段筛选 | P15 L3 R1 @ `77c13383` 主套件：`route.fulfill: Route is already handled!`（spec 自身 `overrideStatus` 路由被重复处理），随后 `openAdvancedFilters` click test ended；非产品列表/自定义字段缺陷 | **测试/共享状态（route 双重处理竞态）** | 失败 ×1（P15 L3 R1 主 **601 passed + 7 failed**） | 未用（L3 不启用重试） | `-g "P2-5"` 三用例 `--repeat-each=5`：**15/15 passed（失败用例 5/5，未复现）** | 5/5 通过 | `.local/evidence/p15/l3/isolate-custom-field-search-repeat5.log`、`artifacts/custom-field-search-…/`（trace/error-context/png） | 开放（t23 修复 route 竞态中；第 2 次 L3 观察）→ **已关闭（测试侧，2026-12-13）**：**t23** 修复 spec 内路由重复 `fulfill` 竞态（仅 `tests/e2e/custom-field-search.spec.ts`），repeat5 **5/5 passed**（1.7m），P15 L3 R2 @ `ce249fa8` **未复现**（`custom-field-search.spec.ts:120` 通过 15.6s）；证据 `.local/evidence/p15/t23/{run1.log,repeat5-cfsearch.log}`；按关闭标准齐备后关闭（测试侧修复） |
| FL-26 | `master-search-vehicle.spec.ts:45`《B6g-2 车辆防抖后用 q 查询，加载显示 Spin，零结果与等待状态分离》（断言行 65） | P13-WX 当前候选 `a3937046` 第七次完整 L3（r7，2026-12-26）主套件 **746 passed / 5 failed**：行 65 `expect(requests).toEqual([])` 实得 `["8"]`；trace 显示 q=8 候选请求在第二次 `fill('80807')` 前 2.5ms 已由首次防抖发出（首次 fill('8') 1,389.6ms + `runFor(100)` 233.5ms；`page.clock.install()` 未 `pauseAt`/暂停时钟，首次 300ms 防抖在第二次输入前到期） | **测试/时序（时钟/实时窗口脆弱为主 + 外部负载放大；非产品回归，候选该路径零 diff）** | 失败 ×1（P13-WX r7 主套件 751 执行 = **746 passed / 5 failed / 0 skipped / 0 flaky**，`retries=0`） | 未用（`retries=0`） | 未做（本轮未重跑/未隔离） | 未做 | `.local/evidence/p13-wx/l3-final-a3937046/e2e-artifacts/main/master-search-vehicle-B6g-2-车辆防抖后用-q-查询，加载显示-Spin，零结果与等待状态分离/`（`trace.zip`/`test-failed-1.png`/`error-context.md`）、`all-failures-main.json`；`owner-fields-impl/l3-report-final.md` §5、`l3-audit-report-final.md` §4.3 | **开放（2026-12-26 新登记 FL-26；测试侧）**：r3–r6 均 pass、候选零 diff；未修复、未隔离、无 repeat5 通过数，不关闭；待新 SHA 修复后完整 L3 验证或隔离复现，按关闭标准关闭；**后续状态（2026-12-26，t5 docs 收口）：已修复、定向 repeat 与新 SHA 完整 L3 验证通过；按 §1.1 暂留 OPEN（lead 决定），关闭依据待用户决定，不写已关闭**——修复提交 `f86c387ae495ce3608d7e1a7ba5246add2110470`（父 `c55e1eda`；仅 `tests/e2e/master-search-vehicle.spec.ts` 测试时钟改动：`install()` 移到 `goto` 前，输入可见后 `pauseAt(Date.now()+1000)` 冻结，仅由 `runFor` 推进，防抖边界断言后 `resume()`；产品 `debounceMs=300`、全部断言保留，无产品/配置改动，无 retry/sleep/fixme）；重试未用（`retries=0`）；修复前隔离复现未做（旧写法历史 r3–r6 均 pass、r7 完整 L3 1/5 次失败；不以一次全量未复现作关闭依据）；修复后 t1 整 spec 单跑 4/4、整 spec `--repeat-each=5` 20/20、防抖 `--grep Spin --repeat-each=20` 20/20；t2 独立整 spec 20/20、防抖 repeat20 20/20；新 SHA 完整 L3 整 spec 4/4、目标用例 passed 3,148ms retry0；证据 `.local/evidence/p13-wx/l3-testfix/implementation/`（28/28）、`verification/`（29/29）、`.local/evidence/p13-wx/owner-fields-impl/l3-audit-report-final-r2.md` §6.1、`.local/evidence/p13-wx/l3-final-f86c387a/`；详见本文件 P13-WX 新候选段；**最终整合 L3 @`9320da53` 该用例 passed 3,421ms retry=0（同 spec 4/4）；仅单轮未复现，维持 OPEN（已修复验证、暂留），不关闭**。 |
| FL-27 | `stock-three-pages.spec.ts:545`《P17 查询：组合搜索/清单找货/视图切换/跨搜索已选/客户图》 | P13-WX 当前候选 `a3937046` 第七次完整 L3（r7，2026-12-26）主套件 `timedOut` **33,021ms**：仅 `Test timeout of 30000ms exceeded.` 无具体失败断言行；trace 超时约 +30.014s 落在行 688 点击「品名」发起（+29.782s）后约 0.23s；超时后 fill「丝束」/查询/URL/chips 仍成功至 +31.73s，测试体约需 31.73s、固定 30s 累计预算顶破；多步 click 0.7–1.44s；r3 pass 22.699s、r4/r5 timeout（33.8s/33.2s）、r6 pass 23.042s | **测试（30s 固定累计预算过紧为主 + 外部负载放大；非产品挂起/确定缺陷，候选零 diff）** | 失败 ×1（P13-WX r7 主套件 751 执行 = **746 passed / 5 failed / 0 skipped / 0 flaky**，`timedOut`，`retries=0`） | 未用（`retries=0`） | 未做（本轮未重跑/未隔离） | 未做 | `.local/evidence/p13-wx/l3-final-a3937046/e2e-artifacts/main/stock-three-pages-P17-查询：组合搜索-清单找货-视图切换-跨搜索已选-客户图/`（`trace.zip` 46.8MB/`test-failed-1.png`/`error-context.md`）、`all-failures-main.json`；`owner-fields-impl/l3-report-final.md` §5、`l3-audit-report-final.md` §4.4；历史 r3–r6 `owner-fields-l3-r3..r6/e2e-artifacts/report.json` | **开放（2026-12-26 新登记 FL-27；测试侧）**：无既有 FL 编号/例外；历史 r4/r5 同 timeout、r3/r6 pass；未修复、未隔离、无 repeat5 通过数，不关闭；待新 SHA 修复（经治理批准调整/拆分/优化预算，不得删断言/加 retries）后完整 L3 验证；**后续状态（2026-12-26，t5 docs 收口）：已关闭（测试侧，测试预算；修复提交 `f86c387ae495ce3608d7e1a7ba5246add2110470`）**——修复仅 P17 单用例首行 `test.setTimeout(60_000)` + 注释，未改产品、全局 `timeout=30000`、断言、步骤或覆盖，无 retry/sleep；首跑 r7 @ `a3937046` `timedOut` 33,021ms（仅 30s 累计预算顶破、非产品挂起）；重试未用（`retries=0`）；修复前隔离 repeat5 未做，旧代码复现数据为完整 L3 r3–r7 五次中 r4/r5/r7 三次 timeout（历史记录约 33.8s/33.2s/33.021s；r3 pass 22.699s、r6 pass 23.042s）；修复后 t1 P17 单跑 1/1、repeat5 5/5（22.46/21.62/20.64/17.83/17.79s），t2 独立单跑 1/1、repeat5 5/5（18.06–19.13s，均 retry0）；新 SHA 完整 L3 P17 passed 21,391ms retry0、同文件其余 35 条在本轮覆盖并通过（main 751/751）；证据 r7 冻结 `l3-final-a3937046/`、t1/t2 报告与 `.local/evidence/p13-wx/l3-testfix/{implementation,verification}/`、`.local/evidence/p13-wx/l3-final-f86c387a/`、`.local/evidence/p13-wx/owner-fields-impl/l3-audit-report-final-r2.md` §6.2；residual：60s 是测试执行预算非产品性能阈值，未来若再逼近不应无条件放大，且缺修复前隔离 repeat5 已如实记录；**最终整合 L3 @`9320da53` 该用例 passed 22,458ms retry=0（同 spec 36/36）；保持已关闭（测试侧，测试预算；`f86c387a`）**。 |
| FL-29 | `reports-aging.spec.ts:373`《P18-7 库存库龄：quick 与 band 互斥（切换清空对方，quickCounts 回到全量）》 | P13-WX 新整合候选 `19b715ef` 完整 L3（2026-12-27，新整合候选轮）主套件 **821 passed / 1 failed**（822 执行）唯一失败：`timedOut` **90,684ms**（`test.setTimeout(90000)`，`retry=0`）；`page.waitForResponse` 超时在 `:422`（反向等 `band=over90 && !quick` 响应）；trace 解包：前 7.2s 全部正常、3 个 aging 请求均 200（71.7/62.4/45.7ms）；点「超 90 天」时 antd Select 下拉仍入场/重定位，选项仅 `active` 未 `selected`（仍「全部库龄」），点击后无第 4 个 aging 请求、列表无报错；`master..integration` 的 reports 代码/spec 零 diff | **测试/时序（antd Select 选项点击未提交；同族 FL-10/FL-24/T113-F-01/M7；非 API/DB/产品逻辑/外部负载；E2E 窗口清洁）** | 失败 ×2：owner-fields r5 `911886ad` `timedOut` 90,666ms（当时漏登记，本行补记）；整合 `19b715ef` `timedOut` 90,684ms（retry=0）；历史 r3/r4/r6/r7(`a3937046`)/候选 `f86c387a` 该用例 passed（11,631/13,548/11,083/16,795/10,686ms） | 未用（`retries=0`） | 未做（本轮未重跑/未隔离；历史 r5 warm `--repeat-each=3` 3/3 passed 仅作参考、不作关闭依据） | 未做 | `.local/evidence/p13-wx/l3-final-integration-19b715ef/e2e-artifacts/main/reports-aging-P18-7-库存库龄：q-aa5a6-互斥（切换清空对方，quickCounts-回到全量）/`（`trace.zip` 10,344,203B/`test-failed-1.png` 144,791B/`error-context.md` 83,258B）、`all-failures-main.json`、`main-failed-test-detail.json`、`e2e-artifacts/report.json`、`suites/main.log`、`e2e-api.log`；`owner-fields-impl/l3-report-integration.md` §4.4、`l3-audit-report-integration.md` §5；历史 `.local/evidence/p13-wx/owner-fields-impl/e2e-instability-root-cause.md` §2.2、`e2e-instability-analysis.md` §3.1、`owner-fields-l3-r5/` | **开放（2026-12-27 新登记 FL-29；测试/时序）**：无既有 FL 编号；r5 首跑当时漏登记已补记；未修复、本轮未隔离、无 repeat5 通过数，不关闭；须测试侧加固（等选中真正提交/下拉关闭，或稳健 role/键盘选择；参考 T113-F-01 等动画结束）后 `--repeat-each=5` 通过 + 新 SHA 完整 L3 并五列齐备才可关闭；不得 sleep/force/加 retries/单纯加大超时；**后续状态（2026-12-27，t5 docs 收口，整合候选 `df9ea418`）**：已修复验证通过，按 §1.1 暂留 OPEN，待用户决定（不写已关闭）——修复提交 `df9ea41834ad542b1ea3788a5462c0999ae5382e`（父 `5ecc02fb`；仅 `tests/e2e/reports-aging.spec.ts` P18-7，+12/−3）；新写法与 `6d0fe625` 同 blob `2252f4e0d0154ec4fdb62083375825e28ab6756a`（无 sleep/force/retry/timeout 变化、断言保留）；首跑/重试：整合 `19b715ef` 90,684ms 与 owner-fields r5 `911886ad` 90,666ms 两次 timeout（`retries=0`，重试未用）；修复前隔离 repeat5 未做（缺旧写法稳定失败隔离复现，审计不代闭，如实记录）；修复后 t1 整 spec 10/10（75.1s，目标 11.5s）、目标 `:373 --repeat-each=5` 5/5（10.5/9.8/9.8/9.8/9.8s），t2 独立整 spec 10/10（72.5s，P18-7 10.1s）、repeat5 5/5（10.3/10.7/10.1/11.0/9.8s，全 retry0，25 条 aging 全 200，teardown dropped DB）；新 SHA `df9ea418` attempt2 完整 L3 **passed 12,352ms retry=0**（同 spec 10/10）；证据 `.local/evidence/p13-wx/integration-fix2/{implementation-report.md,verify-report.md,verify/logs/}`、`.local/evidence/p13-wx/l3-final-integration-df9ea418-attempt2/`（`SHA256SUMS.txt` 76/76）、`.local/evidence/p13-wx/owner-fields-impl/l3-audit-report-integration-r2.md` §2/§6；本轮完整 L3 整体未通过（唯一失败既有 FL-04），FL-29 自身转绿属实；**按 §1.1 暂留 OPEN，关闭依据待用户决定**；**后续（2026-12-28，t5 收口；编号统一 + 最终整合 L3；仍 OPEN、待用户决定）**：P13 本项原登记为 `FL-28`，与 master P25 的 `FL-28`（`stock-three-pages` P17 超时，P25 T16 `b9c72bfd` 已关闭，见本文件 P25 段）撞号；本收口仅 docs 将 P13 本项统一改 **`FL-29`**，P25 `FL-28` 行/关闭段保留不变。最终整合 L3 @`9320da53` 该用例 **passed 12,922ms retry=0**（同 spec 10/10）；仍按 §1.1 暂留 OPEN、待用户决定，不关闭；证据 `.local/evidence/p13-wx/l3-final-integration-9320da53/`、`.local/evidence/p13-wx/owner-fields-impl/l3-report-integration-r3.md` §3.4。 |
| FL-30 | `stock-three-pages.spec.ts:1215`《P17 高级筛选多选商品：发送 productCodes/productMode 且不再 422》（断言原在 `:1231`） | P13-WX 最终整合前定向：`724177e8` 整 spec **35/36**，唯一失败 `:1215`：高级筛选连续鼠标点选两个商品选项后 Apply，`productCodes` 期待长度 **2** 实得 **1**（`["SRC-LOCAL"]`），chips 显示「多选商品：1 个」；trace 显示两选项 click 均稳定命中（box y=73/137）但第二个选项未进入选中值，`productMode=any` 请求 200、无 pageerror/5xx；该用例与 `query-attributes.tsx` 相对 base/master 零 diff | **测试/antd Select 多选浮层交互时序（非确定性产品缺陷证据；外部完整单测高负载放大）**；同族 FL-10/24/29 交互时序 | 失败 ×1（`724177e8` 整 spec 35/36；`--repeat-each=5` 隔离 4/5、首跑失败同断言） | 未用（`retries=0`） | `--repeat-each=5` **4/5 passed**（第 1 次失败，2–5 次通过；非确定性复现） | 修复前未做 repeat5 稳定失败复现（缺旧写法稳定失败隔离，审计不代闭）；修复后 t6 `:1215 --repeat-each=10` **10/10**、t6 首版鼠标+selected 实验 9/10 首跑失败已弃用；t7 独立 repeat10 **10/10**（7.9/7.8/7.3/7.9/7.0/8.2/7.8/7.6/7.2/7.8s）；t7 整 spec **36/36**（8.1m）；最终 L3 @`9320da53` passed **5,337ms** retry=0 | `.local/evidence/p13-wx/final-consolidation/stock-three-pages-postmerge.log`、`stock-three-pages-1215-isolate-repeat5-r3.log`、`stock-three-pages-failure-artifacts/`、`stock-three-pages-isolate-r3-run1-failure-artifacts/`、`t6-report.md`、`verify/t7-report.md`、`verify/t7-stock-three-pages-full.log`；`.local/evidence/p13-wx/l3-final-integration-9320da53/` | **开放（2026-12-28 新登记 FL-30；已修复验证通过，按 §1.1 暂留 OPEN，待用户决定）**：修复提交 `9320da53`（仅 `tests/e2e/stock-three-pages.spec.ts` **+13/−3**，test-only）：不再连续鼠标 click 浮层选项，改取多选 Select 的 `input` 走 rc-select 键盘通路 `ArrowDown`+`Enter`，每步断言 `.ant-select-item-option-selected` count **=1** 再 **=2**，随后 Apply 与原响应/URL/chips 断言全部保留；无 timeout/retry/sleep/waitForTimeout/force/fixme/skip/放宽/删断言。缺修复前旧写法稳定失败隔离复现（旧失败为整 spec 35/36、隔离 4/5），不写已关闭；待用户决定或后续补隔离证据 |
| FL-31 | `tests/e2e/cycle-counts-schedule.spec.ts:397:1`《循环盘点新建抽屉：720px 四段、范围/层、日期禁未来、冲突名与 409 兜底》（断言行在 helper `:85:62`，调用链 `chooseSelectOption` `:98:9` ← `:434:3`） | 最终整合 L3 @`9320da53` 主套件首跑 `failed` **13,409ms** retry=0：点「计量方式」→「按件重盘点」后 `expectSelectClosed` 对 `.ant-select-dropdown:visible` `toHaveCount(0)` **5s 超时、实得 1**；快照 combobox `[expanded][active]`、选项「按件重盘点」未选中、值仍「按包数和吨数盘点」、摘要仍默认、无错误/无提交；trace：Playwright 自动滚动 `scrollTop 0→267`，rc-select 下拉 `inset top 231px→498px` 重锚，点击按滚动后旧 box（y=0..32 / point y=16）落空，下拉保持展开、无请求；同 spec 其余 2 条 passed（:128 40,664ms、:508 26,952ms）；失败窗 API 43 条全 200/1–92ms；无 pageerror/5xx | **测试/浮层交互时序（高置信；与 FL-04 同族：Playwright 自动滚动 + antd 下拉重定位导致点击落空；非 API/DB/业务逻辑问题，无 merge 引入证据）**；与既有 OPEN **FL-23**（同用例旧行号 `:360` 240s 超时、卡日期选择器 Escape 后）为**不同失效点**，不因此关闭 FL-23 | 失败 ×1（`9320da53` 完整 L3 主套件 842 执行 = **840 passed / 2 failed**） | 未用（`retries=0`） | 未做（本轮未重跑/未单 spec 隔离） | 未做 | `.local/evidence/p13-wx/l3-final-integration-9320da53/e2e-artifacts/main/cycle-counts-schedule-*/`（`trace.zip` 7,753,252B、`test-failed-1.png` 136,114B、`error-context.md` 53,355B）、`all-failures-main.json`、`e2e-artifacts/report.json`、`suites/main.log`、`e2e-api.log`；`.local/evidence/p13-wx/owner-fields-impl/l3-report-integration-r3.md` §3.3、`l3-audit-report-integration-r3.md` §4 | **开放（2026-12-28 新登记 FL-31；未修复/未隔离/未 repeat，不关闭）**：`cycle-counts-schedule.spec.ts`、`apps/web/src/features/cycle-count/**`、共享 `BusinessList/**` 相对 master `4afe9987` 零 diff；历史上 P25 三轮与 P13 此前有效轮该用例均 passed（15–20s），本轮为首次失败；属新首跑失败、非既有 FL 目标，不得当既有例外放行。后续由获授权任务先隔离/repeat 取证，再在新 SHA 测试侧加固（等浮层动画稳定/键盘选择，保留全部断言，不得 sleep/force/retry/放宽），新 SHA 完整 L3；证据为冻结件。 **后续状态（2026-12-28，t5 docs 收口，最终整合 `e97f7f5f`）→ OPEN（已修复验证通过，按 §1.1 暂留 OPEN 待用户决定）**：修复提交 `37332c7fb838e750af6e0c934afeaa0b8d300977`（键盘 `ArrowDown`/`Enter` + 新增 `.ant-select-content` 显示值提交/active/关闭正断言，原业务断言全留，仅 `cycle-counts-schedule.spec.ts` +27/−5）+ `e97f7f5f8ea98751114850452288c2f2df91278d`（helper 锚点 `.ant-select-dropdown:visible` → `.ant-select-dropdown:not(.ant-select-dropdown-hidden)`，+5/−1）；t2 独立 verifier 在 `c5b5bbbe` 抓到的第二失效点 `:150`（现 `:154`）为 helper 在入场 `scale(0)` 0×0 帧对 `:visible` 空集读取（`targetIndex=-1`；trace：appear-start 39754.192/39757.245 根 0×0、选项在 DOM，allInnerTexts 39755.057 空集），属测试/浮层动画期竞态，非产品；最终修复保留 `toBeVisible` 自动重试与全部正断言、无 sleep/timeout/retry/force/Home。重试未用（retries=0）。**隔离缺口（如实保留）**：修复前旧 helper baseline @`0b77f38c` `:397 --repeat-each=10` **10/10 passed**、`c5b5bbbe` 旧锚点 repeat5 **5/5 passed**，均未稳定复现旧红；首败仅 1 次（@`9320da53` 完整 L3）加冻结 trace，§1.1 对测试修复要求「旧写法稳定失败」的复现数据缺失，故不写已关闭。修复后证据（全 exit0、retry0、0 failed/flaky）：t6 实现者 `:154` repeat5 5/5 + repeat10 10/10 + 整 spec repeat5 中 5 次 = **20/20**、`:423` **10/10**、整 spec repeat5 **15/15**；t7 独立 @`e97f7f5f` 整 spec **3/3**、`:154` repeat5 **5/5**、`:423` repeat5 **5/5**；最终 L3 @`e97f7f5f` 整 spec **3/3**（`:154` 27,656ms、`:423` 14,648ms、`:534` 23,015ms retry0）。t6 `t6-fl31-case150-repeat5.*` 为沿用旧行号 `No tests found` exit1（harness 参数错，非测试失败）。残余：锚点依赖 antd 6.7 rc-trigger 关闭浮层带 hidden 类或卸载（前置 `expectSelectClosed` 守护），升级需复核；FL-23 不同失效点仍 OPEN。证据 `.local/evidence/p13-wx/final-bounded/`（`implementation-report-2.md`、`verify-report-2.md`、`fl31-baseline-oldhelper-target-repeat10.*`、`t6-fl31-*`、`verify-t7/`）、`.local/evidence/p13-wx/l3-final-integration-e97f7f5f/`、`.local/evidence/p13-wx/owner-fields-impl/l3-audit-report-integration-r4.md` §4.1。关闭依据待用户决定。 |
| FL-32 | `tests/e2e/shell-p12.spec.ts:77:1`《P12-6 折叠 64：七组图标、hover/focus/click/键盘浮层、active 与跳转》（断言 `:154:87`） | 最终整合 L3 @`9320da53` 主套件首跑 `failed` **12,068ms** retry=0：`:145` Escape 关浮层 → `:150` 聚焦「库存」组标题 → `:152` press Space → `:153` 浮层 visible 通过 → `:154` `popupFor('库存').getByRole('link',{name:'库存概览',exact:true})` `toBeFocused` **5s 超时、实得 inactive**（13 次解析均 inactive）；trace：Space 后浮层 DOM `ant-zoom-big-enter-prepare` 已存在且 visible 判定通过，但视觉首帧约 0.22s 后才出现，rc-menu `useAccessibility` 收到合成 Enter 后经 5 个 rAF 寻焦、`activeKey` 已落在首项（最终 LI 带 `ant-menu-item-active`）而 `<a>` 始终未聚焦；同 spec 其余 5 条 passed（:48 6,240ms、:157 12,087ms、:196 5,738ms、:232 9,283ms、:295 5,377ms）；无 JS/React 未捕获错误、失败窗 API 16 条全 200/1–102ms | **浮层键盘焦点交接时序（倾向测试/环境交互时序；可能为既有 rc-menu 5-rAF 寻焦 + 慢入场/长会话下的可访问性偶发，正式产品/测试归类待隔离）**；非合并回归：`apps/web/src/components/sidebar-menu/**`、`apps/web/config`、`tests/e2e/shell-p12.spec.ts` 相对 master 零 diff；不是旧 `shell-p12:232` 等已关闭项 | 失败 ×1（`9320da53` 完整 L3 主套件 840/842） | 未用（`retries=0`） | 未做（本轮未重跑/未单 spec 隔离） | 未做 | `.local/evidence/p13-wx/l3-final-integration-9320da53/e2e-artifacts/main/shell-p12-*/`（`trace.zip` 6,698,490B、`test-failed-1.png` 214,904B、`error-context.md` 15,357B）、`all-failures-main.json`、`e2e-artifacts/report.json`、`suites/main.log`、`e2e-api.log`；`.local/evidence/p13-wx/owner-fields-impl/l3-report-integration-r3.md` §3.3、`l3-audit-report-integration-r3.md` §5 | **开放（2026-12-28 新登记 FL-32；未修复/未隔离/未 repeat，不关闭）**：P25 三轮与 P13 此前有效轮该用例均 passed（6–10s），本轮为首次失败；属新首跑失败、非既有 FL 目标。需隔离判定产品/测试边界（若稳定复现焦点丢失则为既有 rc-menu/Space shim 无障碍时序问题→产品侧；若仅慢帧/长会话→测试侧等待入场/寻焦稳定并保留键盘覆盖）；不得删断言/sleep/force/retry/放宽；新 SHA 修复后完整 L3。证据为冻结件。 **后续状态（2026-12-28，t5 docs 收口，最终整合 `e97f7f5f`）→ 维持 OPEN（未做产品修复；A 仅为测试等待界面稳定）**：**原条件隔离** @`0b77f38c`（未改代码）`shell-p12.spec.ts:77 --repeat-each=5` **5/5 passed**、无失败附件，未稳定复现产品 focus 缺失（既有 rc-menu 5-rAF 寻焦 + zoom-big 慢入场/长会话风险未消除）。**lead 裁决 A（否决 B/Home；不改产品）**：`c5b5bbbecd70068f1e2d764f67f8679a7d0a4b96` 仅 `tests/e2e/shell-p12.spec.ts` **+8/−2**：Space 后提出 `inventoryPopup`，等 `toBeVisible()` 且 `ant-zoom-big-enter/appear` 入场类移除后再做原首项链接 `toBeFocused` 断言；原键盘打开→焦点首项断言逐字保留，无 sleep/timeout/retry/force/Home，未降 a11y；`e97f7f5f` 该文件 blob 与 c5b5bbbe 同为 `ffe275156bae108b55e44d315a0dbb0a32810d03`（未再改）。验证：t1 目标 repeat5 **5/5**、整 spec **6/6**；t7 独立整 spec **6/6**、`:77` repeat5 **5/5**（7.1/6.9/7.0/6.8/7.0s，retry0）；最终 L3 @`e97f7f5f` 整 spec **6/6**（`:77` passed 6,817ms retry0）。**A 非 rc-menu 一帧 focus 竞态的因果/产品修复**，不写产品已修、不写已关闭；慢入场/长会话可访问性残余仍真实存在，若后续再出现同类 focus 失败不得以本轮 A 通过视为已修复，需另立产品/可访问性范围。证据 `.local/evidence/p13-wx/final-bounded/`（`implementation-report.md`、`fl32-baseline-repeat5.*`、`fl32-fixed-wait-*`、`verify-report-2.md`、`verify-t7/`）、`.local/evidence/p13-wx/l3-final-integration-e97f7f5f/`、`.local/evidence/p13-wx/owner-fields-impl/l3-audit-report-integration-r4.md` §4.2。 |

| FL-01 | `outbound-editor-consistency.spec.ts` 双宽溢出 | 1280 下 `overflow=95` | 测试时机 | 通过（修复后） | — | 通过 | 未跑（审计期） | `84b6cb8` | 已关闭 |
| FL-02 | `numbering.spec.ts` 加载态断言 | `.ant-skeleton` strict 命中 60 个 | 测试选择器 | 通过（修复后） | — | 通过 | 未跑（审计期） | `fb61214` | 已关闭 |
| FL-03 | `outbound.spec.ts` 登录（3 条） | 停在 `/user/login` | 共享状态（限流/账号） | 通过（W1 首跑，未复现） | 未用 | 不适用（登录收敛后不再走 UI/HTTP 登录） | 未跑 | W1 `.local/evidence/w1/main/e2e-api.log`：登录 5 次、无 429 限流；`.local/evidence/p0-3/` | **已关闭（2026-11-30，登录收敛 `b75a075`）** |
| FL-04 | `app-header-account.spec.ts` | 退出确认弹窗 30.4s 超时 | 待确认（焦点/浮层） | 通过（W1 未复现） | 未用 | 未跑（W1 无失败可隔离） | 未跑 | W1 `.local/evidence/w1/main/summary.json`（无失败）；旧证据 `t9-full-e2e.log:651,689` | 开放（P1-3 未做；W1 未复现，维持跟踪）；**整合候选 `df9ea418` 复发（2026-12-27，t4 审计归因；不关闭）**：完整 L3 attempt2 唯一失败 `app-header-account.spec.ts:4:1`《账号菜单键盘、退出确认与同页锚点焦点》`timedOut` 30,501ms retry=0（19:45:40.177 +08 起）；`:55:6` 等 dialog 取消按钮超时；快照 dropdown 仍开、`menuitem "退出登录" [active]`、无 dialog；附件 png 98,712B/error-context 35,585B/trace 6,717,671B；t4 解包 trace：Playwright 5.690s「scrolling into view」致页面下滚、input box y=0 h=21.84、点击点 (1336,10.92)（正常项约 y≈210）、「退出登录」瞬时在视口顶后菜单重锚定保持展开、点击后无 logout 请求；identity/header/spec 相对 `f1a275c8`/`5ecc02fb` 零 diff；前 3 轮同用例 passed 8,397/6,404/7,613ms；失败窗口 API 14 请求全 200/1–8ms/无 5xx → 归 **测试/浮层交互时序**（非 API/DB/产品逻辑回归证据）；未重试、未单 spec 隔离/repeat5（`retries=0`）；**FL-04 保持 OPEN、不得关闭**；证据 `.local/evidence/p13-wx/l3-final-integration-df9ea418-attempt2/`（`SHA256SUMS.txt` 76/76）、`.local/evidence/p13-wx/owner-fields-impl/l3-report-integration-r2.md` §3.4、`l3-audit-report-integration-r2.md` §4；**后续（2026-12-28，t1/t2/t7 与最终整合 L3；仍 OPEN、不关闭）**：测试侧加固 `81ba898da87ded9af3ac85b3714c6302fa06b1eb`（仅 `tests/e2e/app-header-account.spec.ts` **+24/−4**：`openLogoutConfirm` 以 `trigger.focus()`+`ArrowDown` 逐项断言聚焦定位退出项、对已聚焦的 `items.nth(3)` 真实 click，新增菜单关闭/dialog 可见/取消后关闭/URL `/messages` 断言，保留原 Escape/ArrowDown/Enter 断言；无 timeout/retry/sleep/force）；合并前整 spec **1/1** + repeat10 **10/10**；`724177e8` 整 spec **1/1（11.7s）** + repeat5 **5/5**（t1），t2 独立 repeat5 **5/5**（11.8/10.0/10.8/10.7/10.8s）；`9320da53` t7 独立 repeat5 **5/5**；最终整合 L3 @`9320da53` 该用例 **passed 8,593ms retry=0**。纯 Enter 激活退出项在该 antd 组合下确定性会同步开弹窗后被同一 Enter 默认点击自动聚焦的取消按钮即刻关闭（`fl04-probe-events.log`；产品可访问性边角，未改产品）。单轮通过/修复后验证不构成关闭，**FL-04 保持 OPEN**；证据 `.local/evidence/p13-wx/final-consolidation/{implementation-report.md,verify/t2-report.md,verify/t7-report.md}` 与 `.local/evidence/p13-wx/l3-final-integration-9320da53/`。 |
| FL-05 | `inbound-list-toolbar.spec.ts:47` | 焦点断言失败（推定） | 待确认（焦点恢复） | 通过（W1 未复现） | 未用 | 未跑（W1 无失败可隔离） | 未跑 | W1 `.local/evidence/w1/main/summary.json`；旧证据 `t9-full-e2e-2.log:306`；**P6-1 R3 证据 `.local/evidence/p6-1-t18-l3-r3/`（main.log + 失败截图/error-context/trace + `isolate-inbound-toolbar-repeat5.log`）** | 开放（P1-3 未做；W1 未复现，维持跟踪）；**P6-1 R3（`d8984ce2`）复发 1 次：主套件 472/474 的 2 failed 之一；隔离该用例 `--repeat-each=5` 5/5 通过、未复现，按关闭标准不关闭**；**已关闭（2026-12-17，P21 期间；产品修复 `e61a92e7` + 修复后 repeat 通过）**：P21 T7 t26 诊断该 spec 目标用例为确定性失败（单跑 **1 failed/1**、`--repeat-each=5` **5 failed/5**，line 52–53 Escape 后视图菜单未关闭；主分类 **测试（时序）**，叠加既有 P20 产品 a11y 边界；**非 P21 柜号/车号功能回归**）；根因 = P20 `use-column-setting-a11y` 在列设置弹层关闭动画期间拦截 Escape 并合成触发 click + 测试 helper 未等弹层隐藏即开视图菜单；T6R t31 产品修复（仅 `use-column-setting-a11y.ts`，`e61a92e7`，T8 t32 pass）；T7 t33 整 spec **3/3** + 目标用例 `--repeat-each=5` **5/5**；T7 L2 最终字节首跑 **3/3**（`retries=0`）。P21 证据补齐五列：首跑 1 failed/1（修复前 `t7/fl05/repro-single.log`）→ 重试 未用（`retries=0`）→ 隔离 `--repeat-each=5` 0/5 通过（修复前 `t7/fl05/repro-repeat5.log`）→ 修复后 repeat5 5/5 → 证据 `t7/fl05/`、`t7/fl05-after/`、`t7/l2/e2e-batch-a.log`；历史行与 P6-1 R3 复发记录保留（不删改）；失败点 line 53 与历史 line 47 焦点断言属同一 spec 键盘族；**重开（2026-12-18，P23 合并候选第 2 次完整 L3 R2 `23e446b8`/`b09902b8`）**：`inbound-list-toolbar.spec.ts:46/:54` 复发——Escape 关闭视图菜单后焦点未回「视图」按钮（Expected focused/Received inactive 5s）；R1 同产品通过；R2 相对 R1 产品/API/契约/迁移零改动；隔离 `--repeat-each=5` **5/5 通过** → 环境/测试时序（焦点恢复），非本次改动引入的确定性回归；**FL-05 状态=重开/OPEN**；**P23 本次例外（用户 2026-12-18 批准）：不关闭、不写全绿、仅本次、不自动延伸**；证据 `.local/evidence/p23/t7/final-l3-r2/`（`failures-main/`、`isolation/`）；P21 关闭历史保留不改；待第 3 次 L3 验证；**UI-CONSISTENCY（2026-12-19，t12/t13/t15）复发（不关闭）**：`inbound-list-toolbar` 视图菜单 Escape 后焦点断言复发 1 次（t12 首跑 72/74 之一）；隔离单用例 **1/1 pass**、t12 终跑 **74/74**、t13 独立 E-12 首跑 **74/74 未复现**（`inbound-list-toolbar` 3/3）；未改 spec/未重试/未改断言；**FL-05 保持 OPEN**（未复现 ≠ 关闭）；证据 `.local/ui-consistency-t12-e2e.log`、`.local/ui-consistency-t12-toolbar-isolate.log`、`.local/evidence/ui-consistency-split-search/verify/logs/e2e-e12.log`；详见本文件「UI-CONSISTENCY 收口段」 |
| FL-06 | `scan-paste-retry.spec.ts` | 「仅计入有效 200 条」未出现 | 产品 P0 + 测试 | 通过（W1 首跑；新增锁窗用例亦通过） | 未用 | 通过（旧代码稳定失败、修复后通过） | **10/10**（2 用例 ×5） | `.local/evidence/p0-4/`（旧代码 trace 5.8 MB、repeat5、W1 `report.json`）；修复 `e939734` | **已关闭（2026-11-30，产品修复 + repeat5）** |
| FL-07 | `stock-adjustment.spec.ts:13` | ECONNREFUSED，整轮中止 | 环境（API 死亡） | 通过（W1 未复现） | 未用 | 未跑（W1 无失败可隔离） | 未跑 | W1 `e2e-api.log`（启动/退出标记完整、ECONNREFUSED=0）；旧证据 `t9-full-e2e-2.log:687,690-695` | 开放（环境项；证据链已具备，维持跟踪） |
| FL-08 | 目录套件 20 例 | — | — | 20/20（W1，合计 3 轮） | — | — | — | `.local/evidence/w1/catalog/` | 无 flaky |
| FL-09 | `list-ux-a-resize.spec.ts:50` inbound/outbound 长任务 | 拖拽预览期出现 1 个 `longtask` 51–61 ms，超过 `>50ms` 断言；P4-1 R15 outbound 失败为 52 ms | 环境（性能阈值 + 机器负载；本批未改该 spec 与拖拽路径） | 失败 ×2（R8 主套件首跑）；失败 ×1（P4-1 R15 主套件首跑，406 passed + 1 failed） | 通过 ×2（`retries=1`，10.2s/10.6s）；R15 未用重试（L3 首跑不启用） | 复现：分支 `--repeat-each=5` **6/10**；同机 master 基线 `62faf3a` **3/10**；**P4-1 R15 隔离 `list-ux-a-resize.spec.ts --repeat-each=5` 10/10 通过（未复现）** | 分支 inbound 2/5、outbound 4/5；master 基线 inbound 0/5、outbound 3/5；P4-1 隔离 10/10 | R8 `report.json` + `main/list-ux-a-resize-*`（trace/error-context/截图）；隔离 `flake-isolation-repeat5.log`、基线 `flake-baseline-master-repeat5.log`；**P4-1 R15：`.local/evidence/p4-1/fl-09/`（trace/error-context/截图）+ `fl-09-repeat5.log` + `p4-1-l3-e2e.log`（均在 `.local/`，不进 Git）**；**P6-3 R2：`.local/evidence/p6-3-t7-l3-r2/`（`isolate-longtask-repeat5.log`）** | **开放；已接受例外（用户 2026-11-30）**：不阻断加载态批合并，性能阈值项继续跟踪；口径见 `DECISION_LOG`「加载态批合并门槛例外」L-6。P4-1 R15 与 P4-1 改动无关（未改该 spec/拖拽路径），按同一例外处理，L3 首跑仍如实记录为 406/407。**R32（P5-3 L3 R3）再次 2 条（inbound 51 ms / outbound 55 ms），隔离 `--repeat-each=5` 10/10 通过、未复现，保持 OPEN；该轮主套件 461/463，L3 未通过（例外不等于自动可合并）**；R32 证据 `.local/evidence/p5-3-t7-l3-r3/`。**R38（P6-3 L3 R2，`59b1667e`）inbound 51 ms / outbound 51 ms；隔离 inbound/outbound ×5 共 20 次跑 9 passed/11 failed（51–58 ms），保持 OPEN、阈值不改；用户 2026-12-08 按 1–8 ms 性能/环境例外接受 P6-3 验收**；**P15 L3 R2（`ce249fa8`）inbound 58 ms / outbound 61 ms 复现；用户 2026-12-13 明确按既有 FL-09 环境/性能例外接受 P15 原始数字（主套件 606/608）并批准合并 master `a6abaa89` + push；FL-09 保持 OPEN、不关闭、不改 50 ms 阈值、不删断言（例外 ≠ 关闭）**；**P20+P21 组合候选 L3 R1（`d2c3340b`）复发：主套件 2 条（inbound 55ms / outbound 54ms）；T7 t51 在 `36f7483b` 定向：首跑 0/2、`--repeat-each=5` **2/10 通过**（inbound 0/5、outbound 2/5，52–62ms），保持 OPEN；用户例外须针对 P20+P21 组合候选另行明确批准（不自动沿用旧例外）**；**P23 R1/R2 复发**：R1 inbound 54/outbound 51ms（隔离 5/10）、R2 inbound 54ms（隔离 inbound 1/5）；**用户批准 P23 本次例外（不关闭/不写全绿；仅 FL-09 与/或 FL-05 例外可为第 3 次失败项）**；**最终整合 L3 @`9320da53` inbound/outbound passed 11,889/12,308ms retry=0；仅本轮未复现，保持 OPEN，不改 50ms 阈值/不删断言**。 |
| FL-10 | `stock-as-of.spec.ts:101`（货主筛选） | 首跑断言 `url.searchParams.get('owner')` 期望 `DEMO-SUPPLIER`、实得 `null`；抽屉货主仍为「全部货主」——`chooseOwner` 直接点 antd 下拉 option 在打开动画期间偶发不落选（其余筛选/结果正常） | 测试（`owner-filter-helpers.chooseOwner` 点击时序；非产品库存/接口/截止库存逻辑缺陷） | 失败 ×1（R9 主套件首跑 390 passed + 1 failed，46.4m；无 retries） | 未用（L3 首跑不启用重试） | 单跑 `stock-as-of.spec.ts` **20/20**（4 用例 ×5，`--repeat-each=5`）；`--repeat-each=20 --workers=4` **19/20**（复现 1 次）；同条件 debug 旧点选法 **4/30 失败**、keyboard 选法 **30/30 通过** | 修复后 `stock-as-of.spec.ts --repeat-each=5` **20/20**（`.local/evidence/p3-0/stock-as-of-repeat5.log`）；`chooseOwner` 调用方 5 个 spec **26/26** | 首跑日志 `.local/evidence/p3-0-l3-e2e.log`（断言与 390 passed）；修复后 repeat5 日志 `.local/evidence/p3-0/stock-as-of-repeat5.log`；修复 `tests/e2e/owner-filter-helpers.ts` | **已关闭（2026-12-01，测试修复 + repeat5 20/20；R9 第二次全量中 stock-as-of 4/4 通过）** |
| FL-11 | `reports-charts.spec.ts:56:3` turnover「shortening the default date preset」 | R9 第二次全量主套件失败：`shortened.report.fromDay` 期望 `2026-04-01`、实得 `2025-11-01`——抓到的仍是页面初始默认区间请求（开发态可能存在重复/滞后请求），非本批 039/截止库存路径；P3-3b2c L3 R23 同用例逐字复现（主 425 passed + 1 failed），本批未改该 spec 与报表/图表代码 | 环境/测试（既有 spec 的响应等待与 antd RangePicker 交互时序；P3-3b2c 未改报表/图表/helper） | 失败 ×3（R9 第二次全量 390 passed + 1 failed，45.7m；R23 主 425 passed + 1 failed，51.6m；均无 retries）；P12 R2（`912ec84f`）复发 1 次（主 590/593，同 `fromDay`） | 未用（L3 首跑不启用重试） | 失败用例 `--repeat-each=5` **10/10 通过**（R23，1.1m，未复现）；R9 未做；P12 R2 隔离 **4/5** | **10/10**；P12 R2 隔离 4/5 | 失败日志 `.local/evidence/p3-0-l3-e2e-2.log`；R23 冻结 `.local/evidence/p3-3b2c-l3-r1/e2e/`（main.log / failure-reports-charts / e2e-api.log）与 `fl-11-repeat5.log`；R10 全量复跑同用例通过（未复现）；P12 R2 冻结 `.local/evidence/p12-l3-r2/`；P12 T12 修复 `.local/p12-t12-old-probe.log` / `p12-t12-new-probe.log` | **已关闭（2026-12-12，P12 T12 测试修复 `3c164d08`）**：根因是测试 helper `setReportRange` 对受控 Antd RangePicker 直接 `fill`、未先聚焦展开；负载/长会话下起点被 rc-picker 受控值回退，报表未收到新范围（测试交互竞态，非产品）。修复先 click 起点/终点输入再 fill（无 sleep/retries）+ `reportResponse` 按 `fromDay/toDay` 精确等待 + 加强断言。关闭证据：旧 helper CPU 节流 **5/5 失败**、新 helper **5/5 通过**；reports-charts **8/8**、turnover repeat5 **5/5**、常规 repeat20 **20/20**。历史行保留：R9/R23/R26/P12 R2 复现与 P3-3b2c/P3-1 例外合并记录不删除；若 P12 R3 复现则重开。 |
| FL-13 | `corrections.spec.ts:192` P3-0c 更正业务日期默认原业务日 | L3 R13（`d9c9a2a`）主套件首跑 398 passed + 1 failed：点选「2026-11-30」后断言 `toHaveValue` 实得 `2026-11-16`；trace 显示点击时 antd 日期面板处于 `ant-slide-up-enter-active` 入场动画、Playwright 多次「element is not stable」重试后点击（推定落点被动画位移影响）。隔离单跑 spec 5/5、同用例 `--repeat-each=10` **10/10** 通过，未复现 | 测试（E2E 日期面板点击时序；本批未改更正日期默认逻辑与 `corrections.spec`，t3 仅按角色隐藏入口且 E2E 以管理员运行） | 失败 ×1（主套件首跑 398+1，44.8m；`retries=0`；目录套件 20/20 通过） | 未用（L3 首跑不启用重试） | 单跑 `corrections.spec.ts` **5/5**；失败用例 `--repeat-each=10` **10/10** | 隔离 10/10（=repeat5 加强） | 首跑冻结：`.local/evidence/multi-user-l3-r1/`（main.log / report.json / trace / error-context / 截图）；隔离日志 `.local/evidence/multi-user-l3-corrections-single.log`、`.local/evidence/multi-user-l3-corrections-repeat10.log`；R14（`d38d780`）同用例通过（仅一次未复现，不关闭） | **开放（未修复）**：0/15 隔离不复现，待后续在最终代码上 repeat5 或修复日期面板交互后关闭；L3 R13 该轮判定为失败。**R24 复发 1 次（P2-6 L3 主 430/431），隔离 repeat5 5/5 未复现；用户 2026-12-04 批准 P2-6 以 FL-13 例外合并 master（merge `c905df6e`，origin 同步）；例外 ≠ FL-13 关闭，FL-13 保持 OPEN。** |
| FL-14 | `master-b6a.spec.ts:10`「新建商品立即回填入出库…」 | P3-3b2a L1（`test:e2e:impact --base=master`）主套件 408 passed + 1 failed：`choose` 的 `.ant-select-item-option` 过滤「合成货主」点击 90s 超时；长串行套件负载下的 antd 下拉时序，与本批 outbound/corrections 改动无交集 | 环境/测试（时序；未改主数据/货主下拉路径） | 失败 ×1（L1 主套件 49.6m；`retries=0`；目录套件未由 impact 运行） | 未用（L1 不启用重试） | 单 spec `--repeat-each=3` **6/6**；同用例 `--repeat-each=5` **5/5**（同 Playwright 配置、workers=1、独立临时库） | 5/5 | 首跑失败文本与路径 `.local/evidence/p3-3b2a-l1-r1/failure-summary.md`（trace/截图在隔离前未冻结，已注明过程缺口）；隔离运行日志见同目录/终端记录 | **开放（未修复，环境/测试时序）**：隔离 5/5 未复现；不据此关闭，L3 由 t5 在最终代码上另行执行 |
| FL-15 | `stock-buckets.spec.ts:52` 空态断言 | P3-3b2a L3 R1（`45ac577`）主套件 412+1：新增 `outbound-bucket-ui` E2E 在同一临时库留下 306.0kg 实桶；该用例点击查询后只按「具体件重 306」筛选、未带本用例商品/仓库范围，命中他批桶导致全局空态断言失败 | 测试/共享状态（用例缺少商品/仓库隔离；非库存查询缺陷） | 失败 ×1（L3 R1 主套件 49.4m；`retries=0`；目录 20/20） | 未用（L3 首跑不启用重试） | 修正测试隔离（查询前显式填本用例商品名/仓库名）后 `outbound-bucket-ui + stock-buckets` 顺序连跑 **6/6** | 6/6（定向顺序连跑；全量由 R2 覆盖） | `.local/evidence/p3-3b2a-l3-r1/`（main.log、stock-buckets error-context/截图/trace、summary.json、e2e.log）；修复 `ac1a242` | **已关闭（2026-12-03，测试修复 `ac1a242` + 新 SHA L3 R2 通过；不删除/放宽断言）** |
| FL-16 | `outbound-bucket-ui.spec.ts:374`（候选过期用例，断言原在 :410） | 随机批号 `C-${randomUUID().slice(0,8)}` 可含子串 `306`；原断言 `not.toContainText('306')` 与批号/商品名耦合，t8 mix1 实测批号 `C-cc306fca` 导致 306 桶已扣空仍断言失败（8 位 hex 任一 3 位窗口约 1/680） | 测试（测试数据与断言耦合；非出库/库存缺陷） | 失败 ×1（t8 mix1：`outbound-bucket-ui + stocktake-buckets + stocktake.spec` 9 passed/1 failed，`retries=0`；证据 `.local/e2e-t8-mix1.log`） | 未使用（定向 3-spec 运行不启用重试） | 根因由数据确定（批号/商品名含 `306`），未做旧断言隔离；改前 1 次命中即足够定位 | 改后 `outbound-bucket-ui.spec.ts:374 --repeat-each=5` **5/5**（`.local/e2e-t10-repeat5.log`）；3-spec 同库顺序 **10/10 × 3**（`.local/e2e-t10-mix1..3.log`） | 前置 `.local/e2e-t8-mix1.log`；t10 修复 `tests/e2e/outbound-bucket-ui.spec.ts`（断言改 `306 kg`/`305.5 kg`，不删断言/不放宽覆盖）；定向日志 `.local/e2e-t10-repeat5.log`、`.local/e2e-t10-mix1..3.log` | **已关闭（2026-12-03，测试断言修复 + repeat5 5/5 + 3-spec×3，SHA `36e6c28`；P3-3b2b-1 L3 主 416/416 未复发）** |
| FL-12 | `maintenance-restore.spec.ts:82` + `maintenance.spec.ts:53`（L1 受影响三 spec 连跑） | 恢复接口 POST 得 409、备份产物表出现两条同摘要行，strict mode 命中 2 个「下载」 | 环境（上一轮 E2E 的 API 4313 / Web 5176 进程未回收，新一轮与残留服务叠跑，页面与接口指向不同临时库；与本批 Web 改动无关——失败用例只在备份/健康页签，新增「会计期间」页签未挂载） | 失败 ×2（L1 三 spec：11 passed + 2 failed） | 未用（`retries=0`） | 清理 4313/5176 残留进程后同命令连跑 **13/13** 两次（1.6 min/次） | 未跑（环境项，非时序 flaky；同条件两次全绿） | 失败 trace/error-context：`.local/e2e-artifacts/main/maintenance-*`；通过日志 `.local/evidence/p3-0d/e2e-impact.log` | **已关闭（环境项：残留 E2E 服务未回收；清理后不复现，同命令两次 13/13）** |
| FL-17 | `p5-2-owner-statements.spec.ts:350`（断言在 `:405`「已关账 409」用例内） | P5-2 L3 R1 主套件首跑 **455 passed + 1 failed**：用例关闭 `periodBack(3)=2026-09` 时 `expect(closed.status()).toBe(200)` 实得 **422 `ACCOUNTING_PERIOD_HAS_PENDING`**；`unposted.inbound` 含 `RK-20260905-001`（业务日 2026-09-05、1 包/302.5kg），来自其他 spec 在共享临时库留下的未入账入库；本条用例自己的 `carryover`（1 单/60 包）只提示、未阻断。**关账守卫按设计阻断 `unposted`，行为正确** | **测试 / 共享状态**（用例假设目标月份只有自身数据，未隔离/清理同月未入账入库；非产品关账缺陷） | 失败 ×1（`bfd5e1b2`，主套件 456 例：455 passed + 1 failed，55.3m/3318.7s；`retries=0`；目录套件同轮 20/20） | 未用（L3 首跑不启用重试；同 SHA 不重跑全量） | **已修复 `aa3bdf23`**：目标 spec **6/6**（`.local/p5-2-t25-e2e-spec.log`） | **5/5**（`--repeat-each=5`，`.local/p5-2-t25-e2e-repeat5.log`） | **冻结证据** `.local/evidence/p5-2-t8-l3-e2e-r1/`（`failure/` 截图+error-context+trace、`main.log`、`report.json`、`e2e-api.log`、`summary.json`、`catalog.log`/`catalog.json`）、`.local/evidence/p5-2-t8-l3-e2e-bfd5e1b2.log` | **已关闭（2026-12-07）**：修复 `aa3bdf23`（仅测试：`periodBack(24)` + `backdateConfirmed`），目标 spec **6/6**、失败用例 `--repeat-each=5` **5/5**；R2/R3 该用例均通过；**L3 R3（`c53d3057`）主 456/456 + 目录 20/20 全绿**，按关闭标准关闭 |
| FL-18 | `period-close.spec.ts:161`（断言在 `:181`「关账生成版本与记录」用例内） | P5-2 L3 R2 主套件 **455 passed + 1 failed**：用例关闭 `monthsBack(19)=2025-05` 后断言关账记录含「合成仓库 2 包 / 0.6050 吨」，实得 v1 快照 **「合成仓库 -28 包 / -8.3950 吨」**。根因：关账快照按 `effective_date <= 期末` 累积全部库存流水；FL-17 修复把 P5-2 夹具改到 `periodBack(24)=2024-12` 后，其已确认出库流水（净 -30 包）落在 2025-05 期末之前，被计入 period-close 的全局合计；period-close 用例假设仓库合计只含自身 seed 的 2 包。**关账快照口径按设计正确；失败为跨 spec 测试数据相互作用** | **测试 / 共享状态**（period-close 断言全局仓库合计、未限定本 spec 商品；P5-2 专用历史月份早于其期末；非产品关账/快照缺陷） | 失败 ×1（`aa3bdf23` L3 R2，主套件 456 例：455 passed + 1 failed，53.6m/3215755ms，`retries=0`；目录 20/20） | 未用（L3 首跑不启用重试） | **确定性复现**：`p5-2 → period-close` 顺序单跑 **10 passed / 1 failed**（同一 -28 值）；`period-close` 单跑 **5/5**。**修复 `c53d3057`**：P5-2 专用月份改 `periodBack(14)=2025-10`（晚于 16–20 月窗口）→ p5-2 **6/6**、period-close **5/5**、顺序 **11/11 × 2 = 22/22** | 不适用（同用例 `--repeat-each=5` 在未清理库上 1 pass + 4 fail，失败点为第 2 次起 period 已 v2 的自身非幂等，非本根因；见 `.local/evidence/p5-2-t8-fl18-repeat5.log`） | 冻结 `.local/evidence/p5-2-t8-l3r2-e2e/`（`failure/` trace+error-context+截图、`main.log`、`summary.json`、`catalog.log`、`catalog.json`）、`.local/evidence/p5-2-t8-l3r2-e2e-aa3bdf23.log`；隔离 `.local/evidence/p5-2-t8-fl18-*.log`、`p5-2-t8-fl18/`；T27 验证 `.local/p5-2-t27-e2e-{p52,period,order,order2}.log` | **已关闭（2026-12-07）**：修复 `c53d3057`（仅测试），p5-2 6/6、period-close 5/5、顺序 22/22；**L3 R3（`c53d3057`）主 456/456 + 目录 20/20 全绿**，按关闭标准关闭 |
| FL-19 | `stock-as-of.spec.ts:76`（等待在 `:71` `search()` 的 `waitForResponse`） | P6-1 L3 R3（`d8984ce2`）主套件 **472 passed + 2 failed**：第二次点「查询」后 30s 内未等到 as-of 响应（`waitForResponse` 超时）；同页其余用例通过。长套件负载下的请求/响应等待时序；非产品库存/接口/截止口径缺陷（隔离 5/5 通过） | **环境/测试（长套件负载下的响应等待时序）** | 失败 ×1（L3 R3 主 472/474，56.0m/3362456ms，`retries=0`；目录 20/20） | 未用（L3 首跑不启用重试） | 失败用例 `--grep "截止库存独立 URL" --repeat-each=5` **5/5 passed（50.5s）**；整 spec repeat5 的 21 passed/4 failed 均落在「服务端分页/排序」用例（repeat 复用同库重复播种的非幂等假失败），不是本用例复现 | **5/5** | 冻结 `.local/evidence/p6-1-t18-l3-r3/`（`main.log`、`report.json`、`summary.json`、失败截图/error-context/trace、`isolate-stock-as-of-single-repeat5.log`、`isolate-stock-as-of-repeat5.log`） | **开放（新增，2026-12-08）**：仅一次全量复现，隔离 5/5 未复现，按 §1.1 不关闭；后续若按例外合并须用户明确批准 |
| FL-20 | `b6i4-resize-performance.spec.ts:27` inbound/outbound 长任务 | P6-3 L3 R2（`59b1667e`）主套件 **474 passed + 3 failed**：B6i-4 inbound 出现 1 个 `longtask` **58 ms**，超过 `>50ms` 断言；同轮 list-ux 两条 51 ms 见 FL-09。非 P6-3 页面路径（本批未改该 spec/列表拖拽） | **环境 / 性能阈值（机器负载；1–8 ms 超出 50 ms）** | 失败 ×1（P6-3 L3 R2 主 474/477，60.3m/3615265ms，`retries=0`；目录 20/20） | 未用（L3 首跑不启用重试） | 同轮两条 spec ×5 共 20 次运行 **9 passed / 11 failed**（含本 spec），失败值 51–58 ms；未单独拆本 spec 复现率 | 本 spec inbound/outbound 各 5 次中多次复现（与 FL-09 同轮合计 11 failed） | 冻结 `.local/evidence/p6-3-t7-l3-r2/`（`main.log`、`report.json`、`summary.json`、3 条失败截图/error-context/trace、`isolate-longtask-repeat5.log`） | **开放观察（新增，2026-12-08）**：性能阈值项，与 FL-09 同族；用户 2026-12-08 按 1–8 ms 性能/环境例外接受 P6-3 验收，但**不关闭、不改 50 ms 阈值**；**P20+P21 组合候选 L3 R1（`d2c3340b`）主套件 1 条 inbound 55ms；T7 t51 在 `36f7483b` 定向首跑 2/2 + `--repeat-each=5` 10/10（合计 12/12）未复现，保持 OPEN、不关闭；用户例外须针对组合候选另行明确批准**；**P23 合并候选第 3 次完整 L3 R3（`00806e2e`，docs-only，t51）复发**：`b6i4-resize-performance.spec.ts:27` inbound 长任务 **70ms**>50ms；隔离 `--repeat-each=5` **0/5 通过**（5/5 复现）；环境/性能阈值（同族 FL-09）；P23 未改该 spec/拖拽路径/`components/**`；**FL-20 保持 OPEN**；**用户 2026-12-18 批准 P23 本次例外：不关闭、不写全绿、仅本次、不自动延伸**；证据 `.local/evidence/p23/t7/final-l3-r3/`（`failures-main/`、`isolation-main/`）；不改 50ms 阈值；**最终整合 L3 @`9320da53` inbound/outbound passed 35,534/35,705ms retry=0；仅本轮未复现，保持 OPEN，不改 50ms 阈值/不删断言**。 |
| FL-21 | `stock-three-pages.spec.ts:341`（主数据商品下拉 `productCode` poll） | P10 T2 子批定向首跑 **32/33**：poll `productCode` 5s 超时，疑似主数据下拉异步/全量共享状态；同 spec 其余用例通过 | **测试/共享状态（疑似，证据缺口未确认）** | 失败 ×1（T2 定向 32/33，`retries=0`） | 未用（子批定向不启用重试） | 失败用例 `--repeat-each=2` **2/2** 通过；整文件重跑 **10/10** 通过（T2 交接记录） | 未跑（按 §1.1 不得据此关闭） | **首跑日志未单独冻结（证据缺口，T2 交接仅文字记录）**；隔离 2/2 与整文件 10/10 为 T2 记录 | **开放（2026-12-11 登记）**：首跑 1 次、隔离未复现；evidence 缺口使根因**不可完全归因**，不得合并前忽略；P10 组级 L3 若再复现按纪律冻结并按 产品/测试/环境/共享状态 判定 |
| FL-22 | `list-default-view.spec.ts:385`（P10 R1 主套件） | 「包数降序首行=5 包」实得 **「100 包 / 30.0000 吨」**（timeout 5s）；用例自建 5/1 包两张单未加筛选，绝对断言全库降序首行；同库更早 `multiple-shipments`/`shipment-corrections`/`scan-paste-retry` 已建 `plannedPackages=100/30000000g` 单 | **测试 / 共享状态**（确定性测试隔离缺陷；产品排序正确） | 失败 ×1（P10 R1 主套件 570 passed + 3 failed，`retries=0`；目录 20/20） | 未用（L3 首跑不启用重试） | 隔离单例 `--repeat-each=2` **2/2 passed**（独立临时库，teardown 删库） | 修复后 `list-default-view.spec.ts --repeat-each=2` **30/30**（15 用例×2） | **冻结缺口如实登记**：R1 失败截图/trace/error-context 在随后隔离运行复用 `outputDir` 时被清理，仅保留 JSON 报告/`main.log`/`e2e-api.log`/失败断言文本（`.local/evidence/p10-l3/`）；隔离日志 `.local/evidence/p10-l3/isolate-p10-sort.log`；测试修复 `15b0a339`（仅 `tests/e2e/list-default-view.spec.ts` +9/−4：唯一车辆 marker 建单+筛选、过滤后 2 行、首行 1 包→降序 5 包，原覆盖保留） | **已关闭（2026-12-11，确定性测试修复 `15b0a339` + repeat 30/30 + 受影响 `outbound-list`/`outbound-list-b`/`multiple-shipments` 9/9 + preflight 0；L3 R2 结果另记）** |


> W1（2026-11-30）已完成：主套件 **377/377 首跑全绿**（42.1 min，flaky=0）、目录套件 **20/20**（4.7 min），登录 5 次、MySQL 零新增告警、无 ECONNREFUSED。上表每一行均能指到 `.local/evidence/w1/` 或对应批次证据；「未复现」不等于已修，FL-04/05/07 保持开放并在 P1 批次跟踪。
>
> R8（2026-11-30，加载态 rebase 分支）：主套件首跑 **377 expected + 2 flaky / 0 unexpected**（44.6 min），重试后 **379/379**；目录套件 **20/20**（4.7 min）；HTTP 登录 5 次、ECONNREFUSED/RESET=0、MySQL 未重启、无遗留 `maozhi_test_*`。2 条 flaky 均为 FL-09 长任务阈值（51/61 ms），隔离 `--repeat-each=5` 复现 6/10，**同机 master 基线 `62faf3a` 同样复现且更差（3/10）**，属机器性能阈值/负载，与本批改动无关；**用户已于 2026-11-30 接受 FL-09 为环境 flaky（例外口径见 `DECISION_LOG`），不阻断本批合并**；首跑非严格全绿仍如实登记，不以「重试通过」冒充全绿。

---

## 3. 每轮全量记录（现行 + 模板）

| 轮次 | 日期 | 分支 / HEAD | 工作区 | 命令 | 主套件首跑 | 主套件重试后 | 目录套件 | flaky 清单 | 证据目录 |
|---|---|---|---|---|---|---|---|---|---|
| **R7(W1)** | 2026-11-30 | `codex/e2e-p0-hold` / `e939734` | 干净 | `npx playwright test --retries=1`；`npx playwright test -c playwright.catalog.config.ts --retries=1 --reporter=json` | **377/377 passed（42.1 min）** | 未使用重试（flaky=0） | **20/20 passed（4.7 min）** | 无 | `.local/evidence/w1/` |
| **R8** | 2026-11-30 | `codex/loading-rebase-w1` / `a41491a`（基于 `62faf3a`） | 干净 | `npx playwright test --retries=1`；`npx playwright test -c playwright.catalog.config.ts --retries=1` | 377 expected + **2 flaky** / 0 unexpected（44.6 min） | **379/379 passed**（2 条 retry 通过） | **20/20 passed（4.7 min）** | FL-09 ×2（长任务 51/61 ms） | `.local/evidence/w1-loading-rebase/` |
| **R9** | 2026-12-01 | `codex/inventory-asof` / `7e54b49`（+ t5 文档/helper 改动） | 改动前干净；含 t5 helper/文档 | `npm run test:e2e`（主套件后接目录套件；`retries=0`） | 第一次：**390 passed + 1 failed**（46.4 min，FL-10 `stock-as-of:116`）；修 `chooseOwner` 后第二次：**390 passed + 1 failed**（45.7 min，FL-11 `reports-charts:56` turnover） | 未用（L3 首跑不启用重试） | **未运行**（主套件失败，`&&` 未进入目录套件） | FL-10（已修复并 repeat5 20/20）；FL-11（开放，非本批范围；R10 未复现） | `.local/evidence/p3-0-l3-e2e.log`、`.local/evidence/p3-0-l3-e2e-2.log`、`.local/evidence/p3-0/stock-as-of-repeat5.log` |
| **R10** | 2026-12-01 | `codex/inventory-asof` / `a5071e3` | 干净 | `npm run test:e2e`（主套件后接目录套件；`retries=0`） | **391/391 passed（45.7 min）**，flaky=0 | 未使用重试 | **20/20 passed（4.8 min）** | 无（FL-11 未复现） | `.local/evidence/p3-0-l3-e2e-3.log` |
| **R11** | 2026-12-01 | `codex/inventory-corrections` / `a7f08ff` | 干净（L3 前） | `npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | **393/393 passed（46.7 min，2800.2s）**，flaky=0 | 未使用重试 | **20/20 passed（4.8 min，288.0s）** | 无（FL-11 未复现，保持 OPEN） | `.local/evidence/p3-0c-l3/{e2e.log,e2e-main.log,e2e-catalog.log,e2e-summary.json,e2e-main-report.json}` |
| **R13** | 2026-12-02 | `codex/multi-user-basic` / `d9c9a2a`（工作区含 t5 文档改动，代码字节未变） | 文档改动（未提交） | `npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | **主套件 398 passed + 1 failed（44.8 min，2685.1s；FL-13 corrections:192）**；完整单测 `npm run test` **825/825 pass（29m11s）** | 未使用重试 | **20/20 passed（4.5 min，272.3s）** | FL-13（开放，见上表） | `.local/evidence/multi-user-l3-e2e-d9c9a2a.log`、`.local/evidence/multi-user-l3-r1/`、`.local/evidence/multi-user-l3-test-d9c9a2a.log` |
| **R14** | 2026-12-02 | `codex/multi-user-basic` / `d38d780`（t5 文档提交；代码字节同 `d9c9a2a`） | 干净 | `npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | **399/399 passed（44.6 min，2678.1s）**，flaky=0 | 未使用重试（首跑全绿） | **20/20 passed（4.5 min，270.7s）** | 无（FL-13 未复现，保持 OPEN） | `.local/evidence/multi-user-l3-e2e-r14.log`、`.local/e2e-artifacts/suites/`（main.log / catalog.log / summary.json） |
| **R12** | 2026-12-01 | `codex/inventory-period-close` / `5873c2a`（t4 独立验证；合并后代码 HEAD `c8cf3f8`、merge `4bf50e0`） | 干净（L3 前） | `npm run test:e2e`（主套件、目录套件分别执行、分别判定；`retries=0`） | **397/397 passed（44.9 min）**，flaky=0 | 未使用重试 | **20/20 passed（4.5 min）** | 无（FL-11 未复现，保持 OPEN） | t4 独立验证留存（`.local/e2e-artifacts/`）；t5/t7 未重跑同 SHA 常规 L3（见 `P3_0D_ACCEPTANCE` §4） |
| **R15** | 2026-12-02 | `codex/p4-1-work-list` / `274a460` | 干净 | `npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`）；完整单测 `npm run test` | **主套件 406 passed + 1 failed（48.2 min，2892.0s；FL-09 `list-ux-a-resize:50` outbound 长任务 52 ms）**；完整单测 **842/842 pass（33m22.8s，2002798 ms）** | 未使用重试（L3 首跑不启用） | **20/20 passed（4.8 min，287.0s）** | FL-09（既有环境 flaky，L-6 例外；隔离 repeat5 10/10 未复现） | `.local/evidence/p4-1/`（`p4-1-l3-e2e.log`、`p4-1-l3-test.log`、`fl-09/` trace/error-context/截图、`fl-09-repeat5.log`）；完整日志 `.local/p4-1-l3-test-final3.log`、`.local/p4-1-l3-e2e.log`。**P4-1 后经用户批准 merge `ee6480f`；FL-09 状态与上述数字不变** || **R16** | 2026-12-03 | `codex/p3-3b1-inbound-bucket` / `50ae535` → `19bf16d` → `2f5ed73` | 干净 | `npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`）；完整单测 `npm run test` | R1（`50ae535`）**主套件 403 passed + 6 failed（2795.9s）**；修复后 R2（`19bf16d`）**408 passed + 1 failed（2762.8s）**；最终 R3（`2f5ed73`）**409/409 passed（2769.5s）**，flaky=0 | 未使用重试（L3 首跑不启用；失败轮不追记） | **20/20 passed（293.6s）** | R1：document-lifecycle 日期、inventory-posting/stocktake SQL、stock-adjustment 包数文案、stock-source 小计×2、stocktake；R2：document-lifecycle 日期面板跨月点击（同类 FL-13） | `.local/evidence/p3-3b1-l3-r1/`（R1 report/main/catalog/summary）、`.local/evidence/p3-3b1-l3-r3/`（R3 report/main/catalog/summary、unit-test）、`.local/p33b1-l3-r2-e2e.log`。**R1/R2 均冻结证据；测试修复见 `19bf16d`/`2f5ed73`，未用 retries；FL-13 保持 OPEN** |
> **R16 后续**：P3-3b1 已按用户批准以 --no-ff 合并 master（merge b364b4，origin/master 同步）；本批 L3 通过不等于 FL-13 关闭，**FL-13 保持 OPEN**；P2-6 顺延 046。

| **R17（L1）** | 2026-12-03 | `codex/p3-3b2a-outbound-bucket`（工作区改动未提交；起点 `ba4e510`） | 改动中 | `npm run test:e2e:impact -- --base=master`（`retries=0`） | 主套件 **408 passed + 1 failed（49.6m；FL-14 `master-b6a:10`）** | 未使用重试（L1 不启用） | 未运行（impact 只跑主套件） | FL-14（开放，环境/测试时序；隔离 5/5 未复现） | 首跑摘要 `.local/evidence/p3-3b2a-l1-r1/failure-summary.md`；隔离 `master-b6a` spec repeat3 6/6、同用例 repeat5 5/5 |

| **R18（L3）** | 2026-12-03 | `codex/p3-3b2a-outbound-bucket` / `45ac577`（R1）→ `ac1a242`（R2，仅测试隔离） | R1 干净；R2 干净 | `npm run test`；`npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | R1 单测 **866/866**；主套件 **412 + 1 failed（FL-15 `stock-buckets:52`，2967.3s）**；R2 单测 **866/866（2272893.4ms）**；主套件 **413/413（2961.7s / 49.4m）** | 未使用重试（L3 首跑不启用；失败轮不追记） | R1 **20/20（313.5s）**；R2 **20/20（323.3s / 5.4m）** | R1 FL-15（测试/共享状态；测试修复 `ac1a242`）；FL-14 本批 L3 未复现、保持 OPEN | `.local/evidence/p3-3b2a-l3-r1/`（main/catalog/summary、stock-buckets error-context/截图/trace、unit/e2e 日志）、`.local/evidence/p3-3b2a-l3-r2/`（unit.log、e2e.log、main.log、catalog.log、summary.json、main-report.json、catalog.json、e2e-api.log）。**R1 失败轮不追记为通过；R2 为新 SHA 完整 L3** |

| **R20（L3）** | 2026-12-03 | `codex/p3-3b2b1-bucket-stocktake` / `36e6c28`（t11 复审 pass；工作区干净） | 干净 | `npm run test`；`npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | 单测 **873/873 pass（37m31.9s，2251977.7ms）**；主套件 **416/416 passed（47m24.4s，2844427ms）**，flaky=0 | 未使用重试（L3 首跑全绿） | **20/20 passed（4m56.5s，296500ms）** | 无新增 flaky；FL-16 已由 t10 测试断言修复（repeat5 5/5），本 L3 未复发；FL-13/FL-14 保持 OPEN | `.local/evidence/p3-3b2b1/`（`l3-test.log`/`.exit`、`l3-e2e.log`/`.exit`、`e2e-summary.json`、`e2e-main.log`、`e2e-catalog.log`、`preview-047.log`、`build.log`、`preflight.log`）；完整报告 `.local/e2e-artifacts/suites/{main,catalog}.log`、`summary.json`。**已按用户批准 merge `1f9e578`，origin/master 同步；合并后收尾仅 docs/.dsh** |
| **R21（L3）** | 2026-12-04 | `codex/p3-3b2b2-reports-layers` / 代码 `ab12de1`（运行 HEAD `fd80c5a`，仅文档差异） | 干净 | `npm run test`；`npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | 单测 **883/883 pass（37m51.9s，2271977.2ms）**；主套件 **419/419 passed（47m38.8s，2858.8s）**，flaky=0 | 未使用重试（L3 首跑全绿） | **20/20 passed（4m54.1s，294.1s）** | 无新增 flaky；FL-13 本轮未复现、**保持 OPEN**（L3 通过 ≠ FL 关闭）；FL-14 保持 OPEN；FL-15/16 已关闭 | `.local/evidence/p3-3b2b2-l3/`（`unit.log`、`e2e.log`、`summary.json`、`main.log`、`catalog.log`、`main-report.json`、`catalog-report.json`）。**已按用户批准 merge `510a358`，origin/master 同步；合并后收尾仅 docs/.dsh；L3 通过 ≠ FL-13 关闭** |

| **R22（L3）** | 2026-12-04 | `codex/p3-3b2b3-bucket-switch` / `ea2822c1` | 干净 | `npm run test`；`npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | 单测 **892/892 pass（38m17.1s，2297105.6ms）**；主套件 **423/423 passed（49m15.3s，2955.3s）**，flaky=0 | 未使用重试（L3 首跑全绿） | **20/20 passed（5m14.3s，314.3s）** | 无新增 flaky；FL-13/FL-14 本轮未复现、**保持 OPEN**（L3 通过 ≠ FL 关闭）；FL-15/16 已关闭 | `.local/evidence/p3-3b2b3-l3-r1/`（`unit.log`/`unit-exit.txt`、`e2e.log`/`e2e-exit.txt`、`summary.json`、`main.log`、`catalog.log`、`main-report.json`、`catalog.json`、`e2e-api.log`）。**已按用户批准 merge `b0bd793`（parents `4719a19e` + `b7216d5`），origin/master 同步；合并后收尾仅 docs/.dsh；L3 通过 ≠ FL-13/14 关闭** |
| **R23（L3）** | 2026-12-04 | `codex/p3-3b2c-inbound-bucket-reversal` / `3ffa048c` | 干净（L3 期间仅有 t5 验收草案/README 文档改动，产品代码与 SHA 一致） | `npm run test`；`npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | 单测 **901/901 pass（40m55.3s，2455330.9ms）**；主套件 **425 passed + 1 failed（51m34.3s，3094.3s；FL-11 `reports-charts:56` turnover，既有 OPEN 环境/测试时序）** | 未使用重试（L3 首跑不启用；失败轮不追记、不重跑同 SHA 全量） | **20/20 passed（5m18.0s，318.0s）** | FL-11（既有，复现 1 次；隔离 `--repeat-each=5` **10/10** 未复现，保持 OPEN）；FL-13/FL-14 未复现但保持 OPEN；FL-15/16 已关闭；未新增 FL | `.local/evidence/p3-3b2c-l3-r1/`（`unit.log`/`unit-exit.txt`、`e2e.log`/`e2e-exit.txt`、`e2e/` 冻结的 main/catalog/summary/report/error-context/截图/trace、`e2e/failure-reports-charts/`、`fl-11-repeat5.log`、`preflight.log`、`build.log`、`preview-check.{ts,json}`）。**L3 主套件非全绿（425/426），按纪律未宣称通过；用户批准以 FL-11 例外合并 master `7bba0e1b`（parents `29e1346c` + `34821131`，origin 同步）；L3 未通过 ≠ FL-11 关闭；合并后收尾仅 docs/.dsh** |
| **R24（L3）** | 2026-12-04 | `codex/p2-6-master-import` / `e39b553a`（代码 `da0d3c77`，仅文档差异：修 t7 nit；工作区干净） | 干净 | `npm run test`；`npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | 单测 **912/912 pass（41m5.7s，2465731.98ms）**；主套件 **430 passed + 1 failed（50.5m，3032.4s；FL-13 `corrections.spec.ts:192` 日期面板 `title="2026-12-02"` 单元格未找到，既有 OPEN 测试时序）** | 未使用重试（L3 首跑不启用；失败轮不追记、不重跑同 SHA 全量） | **20/20 passed（5m28.1s，328.1s）** | FL-13（既有，复发 1 次；隔离 `corrections.spec.ts:192 --repeat-each=5` **5/5** 未复现，保持 OPEN）；FL-11/FL-09/FL-14 本轮未复现但保持 OPEN；FL-15/16 已关闭；未新增 FL | `.local/evidence/p2-6-l3-r1/`（`p2-6-l3-test.log`、`p2-6-l3-e2e.log`、`main.log`、`catalog.log`、`summary.json`、`report.json`、`corrections-*` error-context/截图、`fl-13-repeat5.log`、`sha.txt`、`preview-048.json`）。**L3 主套件非全绿（430/431），按纪律未宣称通过、不重跑同 SHA 全量；048 已应用预览、指纹 127/4637/1393.1562 不变；已按用户批准的 FL-13 例外合并 master `c905df6e`（origin 同步），合并后收尾仅 docs/.dsh；FL-13 保持 OPEN** |
| **R25（L3，P3-0e）** | 2026-12-04 | `codex/p3-0e-exceptions-cycle-count` / `f49464a3` | 干净（L3 期间仅 t5 验收/台账文档改动，产品代码与 SHA 一致） | `npm run test`；`npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | 单测 **921/921 pass（44m54s，2692443.5ms）**；主套件 **435 passed + 1 failed（51m20.5s，3080.5s；FL-09 `list-ux-a-resize.spec.ts:50` outbound 拖拽长任务 52 ms > 50 ms）** | 未使用重试（L3 首跑不启用；失败轮不追记、不重跑同 SHA 全量） | **20/20 passed（5m14.6s，314.6s）** | FL-09（既有环境 flaky，L-6 例外；隔离 `list-ux-a-resize.spec.ts --repeat-each=5` **9/10**，1 次 outbound 53 ms 复现，保持 OPEN）；FL-11/13/14 本轮未复现但保持 OPEN；未新增 FL | `.local/evidence/p3-0e-l3/`（r1：`cycle-count.spec.ts:77` 单号 strict-mode 选择器失败，测试问题，修复 `f49464a3`；r1 单测 921/921、主 435/436、目录 20/20）、`.local/evidence/p3-0e-l3-r2/`（`unit-test.log`、`e2e.log`、`fl-09-repeat5.log`）；r1 cycle trace/error-context 在 `.local/e2e-artifacts/main/`。**L3 主套件非全绿（435/436），按纪律未宣称 L3 通过；FL-09 按 L-6 例外不阻断；未合并 master；L3 未通过 ≠ FL-09 关闭 ≠ 可合并** |
| **R26（L3，P3-1）** | 2026-12-05 | `codex/p3-1-stock-aggregate` / `df3f7fbb` | 干净（L3 期间仅 t5 文档改动，产品代码与 SHA 一致） | `npm run test`；`npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | 单测 **926/926 pass（3008667 ms，50m08s）**；主套件 **435 passed + 1 failed（3104.1s，51.7m；FL-11 `reports-charts:56` turnover 复发）** | 未使用重试（L3 首跑不启用；失败轮不追记、不重跑同 SHA 全量） | **20/20 passed（348.7s，5.8m）** | FL-11（既有，复发 1 次；隔离 `--repeat-each=5` **10/10** 未复现，保持 OPEN）；FL-09/13/14 本轮未复现但保持 OPEN；未新增 FL | `.local/evidence/p3-1-t5/`（`l3-r1/main.log`、`catalog.log`、`summary.json`、`report.json`、`failure-reports-charts/`、`fl-11-repeat5.log`）、`.local/evidence/p3-1-t6/full-test.log`。**L3 主套件非全绿（435/436），按纪律未宣称 L3 通过、不重跑同 SHA 全量；已按用户批准的 FL-11 例外以 `--no-ff` 合并 master `1041addc`（parents `16c9654d` + `bc14a9be`，origin 同步），例外 ≠ FL-11 关闭；L3 未通过 ≠ FL-11 关闭 ≠ 可合并** |
| **R27（L3，P5-2）** | 2026-12-06 | `codex/p5-2-owner-statements` / 产品 `bfd5e1b2`（运行期间 T24 追加 docs-only `69ae3b79`，产品/测试字节未变） | L3 开始前干净（`git status` 空；T5 两个未跟踪 independent 测试已临时移出、未提交） | `npm run test`；`npm run test:e2e`（主套件→目录套件串行、失败不短路；`retries=0`） | 单测 **993/993 pass（52m30s，3150009ms）**；主套件 **455 passed + 1 failed / 456（55.3m，3318.7s；FL-17 `p5-2-owner-statements.spec.ts:350`，断言 `:405` 已关账 200 实得 422 `ACCOUNTING_PERIOD_HAS_PENDING`，共享临时库残留 2026-09 未入账入库 `RK-20260905-001`）** | 未使用重试（L3 首跑不启用；失败轮不追记、不重跑同 SHA 全量） | **20/20 passed（5m48.9s，348.9s）**，单独判定通过 | FL-17（新增，测试/共享状态，开放）；FL-09/11/13/14 本轮未复现但保持 OPEN；未关闭任何既有 FL | **冻结证据** `.local/evidence/p5-2-t8-l3-e2e-r1/`（`failure/` 截图+error-context+trace、`main.log`、`report.json`、`e2e-api.log`、`summary.json`、`catalog.log`/`catalog.json`）、`.local/evidence/p5-2-t8-l3-e2e-bfd5e1b2.log`、`.local/evidence/p5-2-t8-l3-test-bfd5e1b2.log`。**L3 主套件非全绿（455/456），按纪律未宣称 L3 通过、不重跑同 SHA 全量；修复须落新 SHA（仅测试夹具）后做本批第 2 次 L3；未合并/未 push；L3 未通过 ≠ FL-17 关闭 ≠ 可合并** |
| **R28（L3 R2，P5-2）** | 2026-12-07 | `codex/p5-2-owner-statements` / `aa3bdf23`（T25 仅测试夹具修复；产品仍 `bfd5e1b2`） | L3 前干净（T5 两个未跟踪测试移出、未提交） | `npm run test`；`npm run test:e2e`（主→目录，失败不短路；`retries=0`） | 单测 **993/993 pass（52m，3118851ms）**；主套件 **455 passed + 1 failed / 456（53.6m，3215755ms；FL-18 `period-close.spec.ts:161`，2025-05 快照合计被 P5-2 2024-12 流水污染）** | 未使用重试（L3 首跑不启用；未重跑同 SHA 全量） | **20/20 passed（5.6m，334618ms）**，单独判定通过 | FL-18（新增，测试/共享状态，开放）；FL-17（本用例在 R2 通过，修复 `aa3bdf23` spec 6/6 + repeat5 5/5；按队长要求随批次 L3 未转绿保持 OPEN）；FL-09/11/13/14 未复现保持 OPEN；未关闭任何既有 FL | `.local/evidence/p5-2-t8-l3r2-e2e/`（`failure/`、`main.log`、`summary.json`、`catalog.log`、`catalog.json`）、`.local/evidence/p5-2-t8-l3r2-e2e-aa3bdf23.log`、`.local/evidence/p5-2-t8-l3r2-test-aa3bdf23.log`、`.local/evidence/p5-2-t8-fl18*`。**L3 R2 主套件非全绿，按纪律未宣称通过；本批已用满 2 次常规 L3，第 3 次须队长/用户批准；未合并/未 push；L3 未通过 ≠ FL-17/18 关闭 ≠ 可合并** |
| **R29（L3 R3，P5-2）** | 2026-12-07 | `codex/p5-2-owner-statements` / `c53d3057`（T27 仅测试夹具修复；产品仍 `bfd5e1b2`） | L3 前干净（T5 两个未跟踪测试移出、未提交） | `npm run test`；`npm run test:e2e`（主→目录，失败不短路；`retries=0`） | 单测 **993/993 pass（52m，3138081ms）**；主套件 **456/456 passed，failed=0，flaky=0，exit 0（53.6m，3214651ms）** | 未使用重试（L3 首跑全绿） | **20/20 passed，failed=0，flaky=0，exit 0（5.5m，331479ms）**，单独判定通过 | 无新增 flaky；FL-17/FL-18 已按关闭标准关闭；FL-09/11/13/14 按台账保持 OPEN | `.local/evidence/p5-2-t8-l3r3-e2e/`（`main.log`、`catalog.log`、`summary.json`、`catalog.json`、`report.json`、`e2e-api.log`）、`.local/evidence/p5-2-t8-l3r3-e2e-c53d3057.log`、`.local/evidence/p5-2-t8-l3r3-test-c53d3057.log`、`p5-2-t8-l3r3-test-summary.txt`。**L3 R3 通过；未合并/未 push；L3 通过 ≠ 既有 FL 全部关闭 ≠ 自动授权合并（合并需用户明确批准）** |
| **R30（L3 R1，P5-3）** | 2026-12-07 | `codex/p5-3-owner-capability-catalog` / `55474a6a`（产品/测试字节；运行期他人 docs-only `79140999`） | 干净（L3 前 `git status --porcelain` 0 条；L3 期间仅 docs 变化） | `npm run test`；完整 E2E 未运行（单测门禁确定性失败，按纪律不在同 SHA 追加/重跑） | 单测 **tests 1004 / pass 978 / fail 26 / skipped 0，exit 1（58.5m，3509137.7ms）**；26 条全部为旧迁移链/旧库契约测试（21 个文件）：055/056 链头使硬编码 `migrateDown` 错位 2 步、`fixture()` 默认 `seedOwnerCatalog` 使 `rewindTo()` 被 056 down 守卫拒绝、`catalog-abandon-migration` 旧库上传应为 409 `SCHEMA_NOT_MIGRATED`；P5-3 功能套件全部通过 | 未启用（单测无 retry） | **未运行**（主套件、目录套件均未启动；不判定为通过） | 无新增 flaky（本轮为单测失败，非 E2E）；FL-09/11/13/14 保持 OPEN | `.local/evidence/p5-3-t7-l3-r1/`（`unit-test.log` 1,025,668 bytes、`unit-failures.tsv` 26 条、`unit-test-summary.txt`）；`.local/p5-3-test-ledger.md` §10–§11。**L3 R1 未通过、不可合并；归类测试（测试维护缺口）；修复须新 SHA + 本批第 2 次常规 L3（完整 test + 完整 E2E 主/目录分别）；055/056 未应用预览；未合并/未 push** |

| **R31（L3 R2，P5-3）** | 2026-12-07 | `codex/p5-3-owner-capability-catalog` / `b86d65c7`（T19 测试修复，产品/迁移/契约/Web 字节仍 `55474a6a`；T20 复审 pass） | 干净（L3 前 `git status --porcelain` 0 条；L3 期间仅 docs/evidence 变化） | `npm run test`；`npm run test:e2e -- --retries=0`（主→目录，失败不短路）；**目录套件运行至 9/20 被会话额度中断** | 单测 **1004/1004 pass，fail=0，skipped=0，exit 0（58.8m，3526379.8ms）**；主套件 **417 passed + 46 failed / 463，flaky=0，skipped=0，exit 1（69.4m，4161860.3ms）**；前 77 spec 全绿，首个失败 `p5-1-trips-plan`（6/7），随后 p5-2/p5-3/shipment/stocktake/web-ux-b/inventory 等级联 | 未启用（`--retries=0`；未同 SHA 重跑） | **未完成**（运行至 `catalog-ui-states.spec.ts` 第 9/20 例时中断，无 `summary.json`/`catalog.json`；判定未通过） | 失败归类 **共享状态/测试隔离**：`owner-filter.spec.ts:34-39` 永久改共享货主 `preferred_measure_mode=piece_weight`（P1-3 时仅展示列），P5-3（P53-4）起成为新单默认 → 缺桶 422 `BUCKET_REQUIRED`/桶 UI 超时级联；`p5-3` spec 3 条 `CATALOG_PUBLISH_BLOCKED`（旧协议门禁被前序占用，独立 7/7 通过）。隔离：`p5-1` 单跑 **7 passed**；`owner-filter→p5-1` **5 failed/18**（确定性）。无新增 E2E flaky（flaky=0）；FL-09/11/13/14 保持 OPEN | `.local/evidence/p5-3-t7-l3-r2/`（冻结 `e2e/report.json`（463 项，46 unexpected）、`e2e/main.log`、`e2e-console.log`、`catalog.log` 中断片段、`main-failures*.json`、`iso-p5-1-trips-plan.log`、`iso-owner-filter-then-p51.log`）；失败用例 trace/截图目录被随后隔离运行的 `outputDir` 清理覆盖，已如实记录。**L3 R2 未通过、不可合并；修复须新 SHA + 经用户批准的第 3 次常规 L3；055/056 未应用预览；未合并/未 push** |

| **R32（L3 R3，P5-3）** | 2026-12-07 | `codex/p5-3-owner-capability-catalog` / `d6a8ee57`（T21 仅 2 个 `tests/e2e/` 路径；产品/迁移/契约/Web 字节仍 `55474a6a`；T22 复审 pass；按 T7 派发合同执行第 3 次常规 L3） | 干净（L3 前 `git status --porcelain` 0 条；期间仅 `.local/` 与随后 docs 变化） | `npm run test`；`npm run test:e2e -- --retries=0`（主→目录，失败不短路） | 单测 **1004/1004 pass，fail=0，skipped=0，exit 0（56.3m，3377829.7ms）**；主套件 **461 passed + 2 failed / 463，flaky=0，skipped=0，exit 1（57.3m，3438282ms）**；目录 **20/20 passed，flaky=0，skipped=0，exit 0（6.0m，357978ms）**；汇总 `ok=false`、`exitCode=1` | 未启用（`--retries=0`；未同 SHA 重跑） | **20/20 passed（6.0m，exit 0）** | 失败仅既有 **FL-09**（`list-ux-a-resize.spec.ts:50` inbound 51 ms / outbound 55 ms 长任务 >50 ms，环境/性能阈值）；隔离 `--repeat-each=5` **10/10 passed（2.2m，未复现）**，FL-09 保持 OPEN；R2 共享状态级联（owner-filter 偏好、p5-3 发布门禁）未复现（p5-1/p5-3 spec 均通过）；无新增 FL；FL-09/11/13/14 保持 OPEN | `.local/evidence/p5-3-t7-l3-r3/`（`unit-test.log`、`e2e/report.json`、`e2e/main.log`、`e2e/catalog.log`、`e2e/catalog.json`、`e2e/summary.json`、`e2e/e2e-api.log`、`e2e/artifacts-main/`（2 条失败 trace/error-context/截图，隔离前冻结）、`e2e-console.log`、`fl-09-isolate-repeat5.log`）；`.local/p5-3-test-ledger.md` §14–§15。**主套件非全绿 → L3 未通过、不可合并；L3 未通过 ≠ FL-09 关闭 ≠ 可合并；055/056 未应用预览；未合并/未 push** |

> **R25 合并后收尾（2026-12-04）**：P3-0e 已按用户批准的 **FL-09 例外**以 `--no-ff` 合并 master **`26503937`**（parents `972eb0a5` + `5f92beeb`；代码/L3 仍 `f49464a3`），L3 数字（单测 921/921；主 435/436；目录 20/20）与 FL-09 隔离 9/10 不变；**FL-09/FL-11/FL-13/FL-14 保持 OPEN（例外 ≠ 关闭）**；049 已应用预览、指纹 127 行/4637 包/1393.1562 吨未变；合并后收尾 `codex/p3-0e-closeout` 仅 docs/.dsh；下一批 P3-1/P3-2。

> **2026-12-03 更新**：046 已归 P3-3b2a（出库扣桶 + `document_correction_bucket_lines`），**P2-6 顺延 047**；FL-13 仍 OPEN。

> **R19 合并后收尾（2026-12-03）**：P3-3b2a 已按用户批准以 `--no-ff` 合并 master **merge `b167f12`**（parents `ba4e510` + `19a4ad7`），origin/master 同步；代码/L3 仍 `ac1a242`，L3 数字不变（单测 866/866、E2E 主 413/413 + 目录 20/20，exit 0/flaky 0）。**FL-14 保持 OPEN**（L1 时序，隔离 5/5 未复现不关闭）；**FL-15 已关闭**（测试修复 `ac1a242` + R2 L3 通过）。P2-6 顺延 047；P3-3b2b 边界不变；合并后收尾仅 docs/.dsh。

> 判定：
> - **绿**：首跑全绿；或首跑失败全部在重试后通过且已登记 flaky、隔离结论明确。
> - **红**：存在稳定失败（隔离可复现且 repeat5 未通过），或失败无法归因（缺 trace / 缺 API 日志）。
> - 报告必须同时给出首跑与重试后数字，禁止只报重试后的通过数。
> - **主/目录独立判定**：主套件与目录套件分别记录、分别判定；目录套件未运行 = 未通过，不得用主套件绿抵销或只报合计。
> - **三个结论分离**：本轮 L3 是否通过 ≠ FL 是否关闭 ≠ 是否可合并；仅一次全量未复现不得关闭 FL（见 §1.1）。

---

## 4. 变更记录

| 日期 | 变更 | 说明 |
|---|---|---|
| 2026-11-30 | 初版 | P0-1 证据留存配套模板；基线条目取自 `docs/archive/plans/E2E_STABILITY_AUDIT.md` §10（首跑/重试/隔离/repeat5 待 W1 补齐） |
| 2026-12-02 | R14 回填 | 041 收口 L3 重跑（`d38d780`，代码同 `d9c9a2a`）：主套件 **399/399**（44.6 min）、目录 **20/20**（4.5 min），exit 0、flaky 0；FL-13 未复现，保持 OPEN |
| 2026-12-02 | R13 回填 + FL-13 | 041 收口 L3（`d9c9a2a`）：完整单测 825/825；主套件首跑 398+1（FL-13 corrections 日期面板点击时序，隔离 15/15 不复现）、目录 20/20；登记 FL-13（开放） |
| 2026-11-30 | R7(W1) 回填 | 主套件 377/377 + 目录 20/20 首跑全绿、flaky=0、登录 5；关闭 FL-03（登录收敛）、FL-06（paste 修复 + repeat5 10/10）；FL-04/05/07 未复现但保持开放；FL-08 累计 3 轮 20/20 |
| 2026-11-30 | R8 回填（加载态 rebase 分支） | 主套件首跑 377 expected + 2 flaky、0 unexpected，重试后 379/379；目录 20/20；新增 FL-09（`list-ux-a-resize` 长任务，分支 6/10、master 基线 3/10，环境项，开放）；证据 `.local/evidence/w1-loading-rebase/` |
| 2026-11-30 | FL-09 例外接受（用户确认） | 用户接受 FL-09 为环境 flaky，不阻断加载态批合并；台账状态改为「开放；已接受例外」，口径登记 `DECISION_LOG`「加载态批合并门槛例外」；其余规则（失败必留证、禁止用 retries 冒充全绿）不变 |
| 2026-12-01 | R9 回填（P3-0a/b 收口） | 主套件两次 `retries=0` 均 390 passed + 1 failed：第一次 FL-10（`stock-as-of` owner 选择 helper 点击时序，已改 keyboard 选择，repeat5 20/20、调用方 26/26，关闭）；第二次 FL-11（`reports-charts` turnover 抓到初始默认区间请求，既有 spec/环境时序，按队长不扩面本批不修，开放）。目录套件因主套件失败未运行；3 条证据日志见 `.local/evidence/` |
| 2026-12-01 | R10 回填（P3-0a/b 收口，最终代码 `a5071e3`） | 完整 `npm run test:e2e`（`retries=0`）**主套件 391/391 passed（45.7 min）+ 目录套件 20/20 passed（4.8 min），exit 0、flaky=0**；FL-11 未复现，保持开放跟踪；L3 E2E 达成；证据 `.local/evidence/p3-0-l3-e2e-3.log` |
| 2026-12-01 | 新增 §1.1 关闭标准（澄清）与 §3 判定补强 | 固化 FL 关闭「五列齐备 + 按根因给证据」、仅一次重跑或一次全量未复现不得关闭；FL-11 明确保持 **OPEN**（R10 未复现不算关闭）；§3 增加主/目录独立判定与「L3 通过 ≠ FL 关闭」；口径见 `DECISION_LOG`「测试治理与 L3 失败诊断（生效）」与 `AGENTS.md`「L3 失败诊断与重跑纪律」 |
| 2026-12-01 | R11 回填（P3-0c 收口 L3，`a7f08ff`） | 新运行器首个完整 L3：主套件 **393/393 passed（46.7 min，2800.2s）** + 目录套件 **20/20 passed（4.8 min，288.0s）**，exit 0、无 retry、flaky=0；主/目录独立记录与判定；FL-11 未复现，**保持 OPEN（L3 通过 ≠ FL-11 关闭）**；证据 `.local/evidence/p3-0c-l3/` |
| 2026-12-01 | R12 回填（P3-0d 收口 L3，`5873c2a`；合并 `4bf50e0`） | t4 独立验证完整 L3：完整 `npm run test` **816/816**；主套件 **397/397 passed（44.9 min）** + 目录套件 **20/20 passed（4.5 min）**，flaky=0、两套件 exit 0；FL-11 未复现，**保持 OPEN**；t5 仅文档（`c8cf3f8`）、t7 仅文档/.dsh，按「同 SHA 同条件只允许一次常规 L3」不重跑；验收 `docs/archive/acceptance/P3_0D_ACCEPTANCE.md` §4 |
| 2026-12-02 | R15 回填（P4-1 收口 L3，`274a460`；未合并 master） | 完整 `npm run test` **842/842 pass（33m22.8s）**；完整 `npm run test:e2e`（`retries=0`）：主套件 **406 passed + 1 failed（48.2 min）**，唯一失败 FL-09（`list-ux-a-resize:50` outbound 长任务 52 ms，既有环境 flaky、L-6 例外），目录套件 **20/20 passed（4.8 min）**。按纪律不重跑同 SHA 全量；隔离 `list-ux-a-resize.spec.ts --repeat-each=5` **10/10 通过**（未复现）。**L3 首跑非全绿（主套件 406/407）**，按 L-6 不阻断合并，但 L3 通过 ≠ FL-09 关闭（保持开放）、≠ 可合并（本批未合并）；证据 `.local/evidence/p4-1/`。另：收口过程中本机会话中断导致 `.local` MySQL 3307 停机，一次单测运行全为 ECONNREFUSED（环境，不计 L3），重启实例后重跑本行结果 |
| 2026-12-03 | P3-3b2b-2 t2 L1 观察（FL-13 复现） | `test:e2e:impact --base=HEAD` 主套件 **415 passed + 1 failed**（47.6 min）：唯一失败 `corrections.spec.ts:192` 即 **FL-13**（日期面板入场动画，断言业务日期实得 `2026-11-17`）；隔离单跑 **1/1**、失败用例 `--repeat-each=5` **4/5**（复现 1 次）。本批只改报表/工作台/库存只读口径与展示，未改更正日期默认逻辑与 `corrections.spec`；FL-13 保持 **OPEN**，不关闭、不新增条目。证据 `.local/p3b2b2-e2e-impact.log`、`.local/p3b2b2-corrections.log`、`.local/p3b2b2-corrections-repeat.log`（不进 Git） |
| 2026-12-04 | P3-3b2b-2 合并后收尾 | 已按用户批准 merge `510a358`（parents `ad9702a` + `76dfb6d`），origin/master 同步；R21 L3 主 419/419 + 目录 20/20（exit 0/flaky 0）；FL-13/FL-14 保持 OPEN，FL-15/16 已关闭，未新增 FL；收尾仅 docs/.dsh |
| 2026-12-04 | R22 回填（P3-3b2b-3 收口 L3，`ea2822c1`；已合并 master `b0bd793`） | 完整单测 **892/892 pass（38m17.1s）**；完整 E2E（`retries=0`，主/目录分别执行）**主 423/423（49m15.3s）+ 目录 20/20（5m14.3s）**，两套件 exit 0、skipped 0、flaky 0。FL-13/FL-14 未复现但保持 **OPEN**（L3 通过 ≠ FL 关闭）；FL-15/16 已关闭，未新增 FL。证据 `.local/evidence/p3-3b2b3-l3-r1/`；**已按用户批准 merge `b0bd793`（parents `4719a19e` + `b7216d5`），origin/master 同步；合并后收尾仅 docs/.dsh** |
| 2026-12-04 | P3-3b2c 合并后收尾（t6） | **已按用户批准以 FL-11 例外 merge `7bba0e1b`（parents `29e1346c` + `34821131`，`--no-ff`），origin/master 同步**；代码/L3 仍 `3ffa048c`，L3 **901/425+20**（单测 901/901；主 425/426 唯一失败 FL-11；目录 20/20；总 exit 1）不变；**FL-11 保持 OPEN（例外 ≠ 关闭）**，FL-13/14 OPEN、FL-15/16 已关闭；无迁移、P2-6 仍 048；预览 047 applied、指纹 126 live/4637/1393.1562、journal 846、bucket 0、switch runs/操作 0 不变；合并后收尾 `codex/p3-3b2c-closeout` 仅 docs/.dsh，不再合并 |
| 2026-12-05 | R27（L3，P5-0） | `codex/p5-0-ledger-consistency` / `72dd0233`（最终代码 `8e5903c5` + 并发测试断言修复；工作区在 L3 期间仅 docs/.dsh 改动） | 干净 | `npm run test`；`npm run test:e2e`（主/目录串行、失败不短路；`retries=0`） | 单测 **950/950 pass（45.7m）**；主套件 **441 passed + 1 failed（51.7m；FL-13 `corrections.spec.ts:192` 日期面板点击时序复发）** | 未使用重试（L3 首跑不启用；失败轮不追记、不重跑同 SHA 全量） | **20/20 passed（5.2m）** | FL-13（既有 OPEN，复发 1 次；同用例 `--repeat-each=5` **4/5** 复现 1 次，保持 OPEN）；未新增 FL；**L3 主套件非全绿（441/442），未宣称通过；用户已批准按 FL-13 例外合并 master `c76e15f0` 并 push（例外 ≠ FL-13 关闭）** | `.local/evidence/p5-0-t6-l3-r2/`（`npm-test.log`、`npm-e2e.log`、`e2e-main.log`、`e2e-catalog.log`、`e2e-summary.json`、`isolate-corrections-r5.log`、失败 repeat4 trace/error-context/截图、`preflight.log`、`build.log`）；首轮 R1 冻结在 `.local/evidence/p5-0-t6-l3-r1/` |
| 2026-12-07 | R30 回填（L3 R1，P5-3；**未通过，未合并**） | `codex/p5-3-owner-capability-catalog` / `55474a6a`（产品/测试字节；运行期他人 docs-only `79140999`）；工作区 L3 前干净、期间仅 docs 变化 | 干净 | `npm run test`；完整 E2E **未运行**（单测门禁确定性失败，按纪律不在同 SHA 追加/重跑） | 单测 **tests 1004 / pass 978 / fail 26 / skipped 0，exit 1（58.5m，3509137.7ms）**；26 条全部为旧迁移链/旧库契约测试（`apps/api/tests` 21 个文件）：055/056 链头使硬编码 `migrateDown` 错位 2 步、`fixture()` 默认 `seedOwnerCatalog` 使 `rewindTo()` 被 056 down 守卫拒绝、`catalog-abandon-migration` 旧库上传断言应为 409 `SCHEMA_NOT_MIGRATED`；P5-3 功能套件全部通过 | 未启用（单测无 retry） | **未运行**（主/目录均未启动，不判定通过） | 无新增 E2E flaky（本轮为单测失败）；FL-09/11/13/14 保持 OPEN | `.local/evidence/p5-3-t7-l3-r1/`（`unit-test.log` 1,025,668 bytes、`unit-failures.tsv` 26 条、`unit-test-summary.txt`）；`.local/p5-3-test-ledger.md` §10–§11。**归类测试（测试维护缺口）；L3 未通过 ≠ 可合并；修复须新 SHA + 第 2 次常规 L3（完整 test + 完整 E2E 主/目录分别）；055/056 未应用预览；未合并/未 push** |

| 2026-12-07 | R31 回填（L3 R2，P5-3；**未通过，未合并**） | `codex/p5-3-owner-capability-catalog` / `b86d65c7`（T19 测试修复，产品字节仍 `55474a6a`；T20 pass）；工作区 L3 前干净 | 干净 | `npm run test`；`npm run test:e2e -- --retries=0`（主→目录、失败不短路）；目录套件 9/20 中断 | 单测 **1004/1004 pass（exit 0，58.8m）**；主套件 **417/463，46 failed，flaky=0，exit 1（69.4m）**；目录未完成 | 未启用（未同 SHA 重跑） | 未完成（不判定通过） | 归类共享状态/测试隔离（`owner-filter` 写共享货主计量偏好 × P5-3 起成为默认；p5-3 发布门禁被前序旧协议占用）；隔离 `p5-1` 7/7、`owner-filter→p5-1` 5 failed/18；FL-09/11/13/14 保持 OPEN | `.local/evidence/p5-3-t7-l3-r2/`。**L3 R2 未通过 ≠ 既有 FL 关闭 ≠ 可合并；修复须新 SHA + 用户批准第 3 次 L3；055/056 未应用预览；未合并/未 push** |

| 2026-12-07 | R32 回填（L3 R3，P5-3；**主套件 461/463，仅 FL-09；L3 未通过，未合并**） | `codex/p5-3-owner-capability-catalog` / `d6a8ee57`（T21 仅测试修复；产品字节仍 `55474a6a`；T22 pass）；工作区干净 | 干净 | `npm run test`；`npm run test:e2e -- --retries=0`（主→目录、失败不短路） | 单测 **1004/1004 pass（exit 0，56.3m）**；主套件 **461 passed + 2 failed / 463，flaky=0，exit 1（57.3m）**；目录 **20/20 pass（exit 0，6.0m）** | 未启用（未同 SHA 重跑） | 20/20 passed | FL-09（既有 OPEN，环境/性能阈值；隔离 repeat5 10/10 未复现）；R2 共享状态级联未复现；FL-09/11/13/14 保持 OPEN | `.local/evidence/p5-3-t7-l3-r3/`。**L3 未通过 ≠ FL-09 关闭 ≠ 可合并；055/056 未应用预览；未合并/未 push** |

| 2026-12-08 | R33 回填（L3 R1，P6-1；**单测 1010/1009/1 failed；完整 E2E 未运行；L3 未通过，未合并**） | `codex/p6-1-stock-three-pages` / `dfb139fe`（T11，含 T13 `12277789`；工作区干净） | 干净 | `npm run test`；完整 E2E **未运行**（单测门禁确定性失败，按纪律不在同 SHA 追加/重跑） | 单测 **tests 1010 / pass 1009 / fail 1 / skipped 0，exit 1（55.2m，3311138.9ms）**；唯一失败 `apps/api/tests/report-interactions.test.ts:108`（B7a-3 报表库龄下钻期望 `/^\/stock\?/`，P61-2 已改为 `/stock/query?...`） | 未启用（未同 SHA 重跑） | **未运行**（主/目录均未启动，不判定通过） | 归类 **测试（过期断言）**：产品按 P61-2 改为 `/stock/query?...`，API 单测断言未同步；非产品回归、非 E2E flaky；FL-09/11/13/14 本轮未触发，保持 OPEN | `.local/t7-full-test.log`；冻结 `.local/evidence/p6-1-t7-l3-r1/{unit-test.log,summary.txt}`；`.local/p6-1-test-ledger.md` §2；`docs/P6_1_ACCEPTANCE.md` §3。**L3 未通过 ≠ 可合并；须新 SHA 同步断言后重做第 2 次常规 L3（完整 test + 完整 E2E 主/目录分别）；055/056 已应用预览、P6-1 无迁移；未合并/未 push** |

> **2026-12-08 P6-1 T14 定向 E2E 并发首跑（非 L3，不改变 FL 状态）**：T14 复跑 `web-exports` 时首跑 **4 failed / 1 passed**，原因是 T12 Web 复审的 E2E 同时占用 4313/5176，web dev server 被终止（`npm dev:e2e` exit 4294967295、5176 `ERR_CONNECTION_REFUSED`），非 stock 代码路径；T12 结束后无并发复跑 **5/5 passed（1.6m）**。归类 **环境/共享端口并发**；`docs/AGENTS` 纪律下「仅重试通过」不关闭任何项，本项不是 FL 新增、也不关闭既有 FL；证据 `.local/review-t14-e2e-wepexports.log`（首跑）、`.local/review-t14-e2e-wepexports-r2.log`（无并发 5/5）。L3 独立复核时以完整主套件结果为准。

| 2026-12-08 | R34 回填（L3 R2，P6-1；**单测 1010/1010、目录 20/20；主套件 470/474，4 failed 均测试侧；L3 未通过，未合并**） | `codex/p6-1-stock-three-pages` / `99eee3a1`（T15 仅改 1 个 API 测试；产品字节仍 `dfb139fe`；工作区干净） | 干净 | `npm run test`；`npm run test:e2e`（主→目录、失败不短路；`retries=0`） | 单测 **1010/1010 pass（exit 0，54.2m，3250852.9ms）**；主套件 **470 passed + 4 failed / 474，flaky=0，exit 1（55.8m，3349353ms）**；目录 **20/20 pass（exit 0，5.7m，341526ms）** | 未启用（未同 SHA 重跑） | 20/20 passed | 4 条失败均归类 **测试侧**：① `p5-2-owner-statements.spec.ts:153` 路由计数 32 未随 P6-1 的 34 更新；② `stock-layers.spec.ts:197` 与 ④ `web-list-states.spec.ts:97` 仍断言旧通用空态文案；③ `web-exports.spec.ts:83` 期望 240 行被 `stock-three-pages` 的 P6-1 fixture 行（实得 246）污染，隔离复跑 **1/1 passed（37.1s）** → 共享状态/数据隔离。未发现产品回归；未新增/关闭 FL，FL-09/11/13/14 保持 OPEN | `.local/t16-full-test.log`、`.local/t16-full-e2e.log`、`.local/e2e-artifacts/suites/`；冻结 `.local/evidence/p6-1-t16-l3-r2/`（4 条失败截图/error-context/trace、`isolate-web-exports.log`、`summary.txt`）；`.local/p6-1-test-ledger.md` §2.1。**L3 未通过 ≠ 可合并；本批已用满 2 次常规 L3，第 3 次须队长/用户批准；修复须仅改 `tests/e2e/` 后落新 SHA；未合并/未 push** |

| 2026-12-08 | R36 回填（L3 R1，P6-2；**单测 1011/1011、主套件 474/474、目录 20/20，failed 0/flaky 0，2/2 exit 0；L3 通过，未合并**） | `codex/p6-2-exception-ledger` / `90cb3710`（T1 `b31971b0`/`70eb0d67` + T2 `923cf0b2` + T3 `90cb3710`；T4/T5/T6 pass；工作区干净） | 干净（L3 前 `git status --porcelain` 0 条；运行期间只写 `.local/` 证据） | `npm run test`；`npm run test:e2e`（主→目录、失败不短路；`retries=0`、workers=1） | 单测 **1011/1011 pass，fail=0，skipped=0，exit 0（58.3m，3500363.5ms）**；主套件 **474/474 passed，failed=0，flaky=0，skipped=0，exit 0（59.6m，3576666ms）**；目录 **20/20 passed，failed=0，flaky=0，exit 0（6.2m，375268ms）**；汇总 `ok=true`、`exitCode=0` | 未启用（未同 SHA 重跑） | 20/20 passed | **无失败、无 flaky（0）**，未新增 FL、未关闭任何既有 FL；FL-05/09/11/13/14/19 状态按台账保持（05/09/11/13/14/19 开放）。无产品回归证据；L3 通过 ≠ FL 关闭 ≠ 自动授权合并 | `.local/evidence/p6-2-t7/{test-full.log,e2e-full.log}`、`.local/evidence/p6-2-t7/l3/{unit-test.log,main.log,catalog.log,catalog.json,summary.json,main-report.json,e2e-api.log}`、`.local/e2e-artifacts/suites/`；台账 `.local/p6-2-test-ledger.md` §7。**L3 通过；057 未应用预览/样本库/生产；未合并/未 push，合并/推送须用户明确批准** |

## P5-1 L3 轮次（2026-12-06）

| 轮次 | SHA | 套件 | 首跑 | 重试 | 隔离 / repeat | 归类 | 证据 |
|---|---|---|---|---|---|---|---|
| R1 | `1c2e7ff2` | 完整单测 | 977/978 | 未启用 | `scan.test` 单测隔离稳定失败；修复测试期望 `3933fbc` | 测试/旧 P5-0 期望 | `.local/evidence/p5-1-t6/npm-test-r1.log` |
| R2 | `3933fbc` | 完整单测 | **978/978 pass** | 未启用 | — | 通过 | `npm-test-r2.log` |
| R2 | `3933fbc` | E2E 主/目录 | 主 443/449，目录 20/20 | 未启用 | 6 失败：P5-1 断言缺 order 过滤、work-list/outbound 共用条码、detail-c 首屏、reports 日期控件 | 测试夹具/旧首屏假设；修复 `68c5bc3` | `e2e-main-r2.log` |
| R3 | `68c5bc3` | E2E 主/目录 | 主 448/449，目录 20/20 | 未启用 | 唯一 reports 日期控件开始日期未提交；受影响 29/29；repeat3 6/6 | 测试时序；修复 `bf8f9d1` | `e2e-main-r3.log` |
| R4 | `bf8f9d1` | E2E 主 + 目录 | **主 449/449 + 目录 20/20，flaky=0，exit 0** | 未启用 | 主/目录分别执行、分别记录 | 通过 | `e2e-main-r4.log` / `e2e-catalog-r4.log` / `e2e-summary-r4.json` |

说明：E2E 首次尝试与完整单测并发运行，B6i-4 resize 性能用例被并发负载拖超时；该轮中止并保留 `e2e-main-contaminated.log`，不作为 L3 轮次。R2–R4 均为单测结束后的单套件运行。R4 通过不等于后续任何生产/实体设备验收。

> **2026-12-07 R32 FL-09 例外**：用户明确批准 P5-3 以 FL-09 既有环境/性能阈值项例外合并 master **`912ccc5d`**；R32 主套件 461/463，仅 FL-09 2 条（51/55 ms），隔离 repeat5 10/10 未复现。**FL-09 保持 OPEN，例外 ≠ 关闭**；055/056 未应用预览。
> **2026-12-07 P5-3 用户验收容差**：FL-09 两条 51/55 ms 超 50 ms 1–5 ms，用户确认无实际影响，**P5-3 验收计为通过**；原始主套件 461/463 保留，不修改测试/不重跑全量。FL-09 通用性能项保持 OPEN；容差只适用于 P5-3，不自动延伸。
> **2026-12-07 055/056 预览应用**：用户确认可用后应用到 `maozhi_preview_ee33f6c8441a55c0`；schema 56 条、末条 056；health/statements/dashboard/capability/catalog 200；owner capability/owner heads 0（默认/空）；库存指纹 126/4637/1393.1562、journal 846、bucket 0 不变。生产未应用。
>
> **2026-12-08 P6-1 预览核对（T7/T16，只读）**：`/api/v1/health` 200、`/stock` 200；`X-Preview-Head=dd1ad146`（P5-3 树，P6-1 未重建预览）；预览库 schema 56 条、末条 056；指纹 126/4637/1393.1562、journal 846、bucket 0 未变。
>
> **2026-12-08 R34 回填（L3 R2，P6-1）**：`99eee3a1` 单测 **1010/1010**、目录 **20/20**、主套件 **470/474（4 failed，flaky 0）**；4 条均为测试侧（3 条过期断言 + 1 条共享状态，`web-exports` 隔离 1/1 通过），未发现产品回归；**L3 未通过**，本批已用满 2 次常规 L3，第 3 次须队长/用户批准；未合并/未 push。
>
> **2026-12-08 R35 回填（L3 R3，P6-1，用户批准第 3 次）**：`d8984ce2` 单测 **1010/1010**、目录 **20/20**、主套件 **472/474（2 failed，flaky 0）**；2 条为环境/测试时序 flaky：**FL-05 复发**（`inbound-list-toolbar` 焦点，隔离 repeat5 5/5 未复现）与**新增 FL-19**（`stock-as-of` waitForResponse 超时，隔离该用例 repeat5 5/5 未复现）；均不关闭，无产品回归证据。**L3 未通过**；3 次自动 L3 已用尽，失败不再自动第 4 次；后续须用户决定 FL-05/FL-19 例外或新修 + 批准第 4 次 L3；未合并/未 push。
> **2026-12-08 P6-1 FL-05/FL-19 例外合并**：用户批准按 FL-05 复发 + FL-19 环境/时序 flaky 例外合并 master `86846e87`；R3 单测 1010/1010、主 472/474（仅 2 条）、目录 20/20；FL-05/FL-19 保持 OPEN，例外≠关闭；3 次 L3 用尽，不再第 4 次。
> **2026-12-08 R36 回填（L3 R1，P6-2）**：`90cb3710` 单测 **1011/1011**、E2E 主 **474/474** + 目录 **20/20**，failed=0、flaky=0、2/2 exit 0，`retries=0`、未同 SHA 重跑 → **L3 通过**；未新增/关闭任何 FL（FL-05/09/11/13/14/19 保持 OPEN）。057 未应用本地预览/样本库/生产；未合并/未 push。证据 `.local/evidence/p6-2-t7/`、`.local/p6-2-test-ledger.md` §7。

> **2026-12-08 P6-2 L3 通过/合并/057 预览**：L3 单测 1011/1011、E2E 主 474/474、目录 20/20，failed=0/flaky=0；合并 master `cbc52248`；057 应用本地预览（schema 57/末条 057，product_model_snapshot，exception_packages 0 行）；指纹不变；无 FL 新增/关闭；下一批 P6-3。

| 2026-12-08 | R37 回填（L3 R1，P6-3，**未通过**） | `codex/p6-3-cycle-list` / `379d61ec`（T1 docs `6aa62970` + T2 `379d61ec`；T3 L2 pass、T4 评审 pass；工作区 L3 前干净，期间仅写 `.local/` 证据） | 干净 | `npm run test`；`npm run test:e2e -- --retries=0`（主→目录、失败不短路；`retries=0`、workers=1） | 单测 **1011/1011 pass（exit 0，58.5 分钟）**；主套件 **476 passed + 1 failed / 477（flaky=0、skipped=0、exit 1，60.5 分钟）**；目录 **20/20 passed（failed=0、flaky=0、exit 0，6.1 分钟）**；汇总 `ok=false`/`exitCode=1` | 未启用（未同 SHA 重跑） | 单用例 `product-code-hidden.spec.ts:20` `--repeat-each=5` **5/5 passed**（1.0 分钟，独立临时库） | **共享状态 / 测试数据隔离（测试侧）**：全量共享库 339 条库存、默认 50 条/页，新商品不在第 1 页；失败用例未按关键词/翻页定位即断言可见；隔离新库 5/5 通过 → **非产品回归**。无 retry/flaky 通过项；未新增 FL 编号，未关闭任何既有 FL（FL-05/09/11/13/14/19 保持 OPEN）；**L3 未通过 ≠ 可合并** | 冻结 `.local/evidence/p6-3-t5-l3-r1/`（summary/main/catalog/main-report/失败截图+error-context+trace、`isolate-product-code-hidden.log`）；`.local/evidence/p6-3-l3-test.log`、`p6-3-l3-e2e.log`；台账 `.local/p6-3-test-ledger.md` §1；**P6-3 无迁移，预览仍 P6-2 树 `8678b275`；未合并/未 push** |

| 2026-12-08 | R38 回填（L3 R2，P6-3；**原始未全绿，用户性能例外接受**） | `codex/p6-3-cycle-list` / `59b1667e`（产品/页面 `379d61ec` + docs `18cbcc4d` + T6 `59b1667e` 仅 `product-code-hidden` 测试 +3/−1；工作区 L3 前干净，期间仅写 `.local/` 证据） | 干净 | `npm run test`；`npm run test:e2e -- --retries=0`（主→目录、失败不短路；`retries=0`、workers=1） | 单测 **1011/1011 pass（exit 0，58.8 分钟）**；主套件 **474 passed + 3 failed / 477（flaky=0、skipped=0、exit 1，60.3 分钟）**；目录 **20/20 passed（failed=0、flaky=0、exit 0，6.3 分钟）**；汇总 `ok=false`/`exitCode=1` | 未启用（未同 SHA 重跑） | 两条 spec 的 inbound/outbound ×5 共 20 次运行 **9 passed / 11 failed（9.6 分钟）**，失败值 51–58 ms（`isolate-longtask-repeat5.log`） | **环境 / 性能阈值（1–8 ms 超出 50 ms）**：① b6i4 58 ms（新 FL-20）；②/③ list-ux inbound/outbound 各 51 ms（FL-09 同族）。R1 的 `product-code-hidden` 经 T6 修复后通过；无 retry/flaky 通过项。**用户 2026-12-08 按 1–8 ms 性能/环境例外接受 P6-3 验收；原始 474/477 保留、不写成全绿、FL 不关闭、阈值不改**；未自动加跑第 3 次 L3 | 冻结 `.local/evidence/p6-3-t7-l3-r2/`（summary/main/catalog/main-report/3 条失败截图+error-context+trace、`isolate-longtask-repeat5.log`）；`.local/evidence/p6-3-l3-r2-test.log`、`p6-3-l3-r2-e2e.log`；台账 `.local/p6-3-test-ledger.md` §2；**P6-3 无迁移，预览仍 P6-2 树 `8678b275`；不合并/不 push，合并需用户另行批准** |

> **2026-12-08 P6-3 合并/预览**：L3 单测 1011/1011、主 474/477（3 条 1–8ms longtask，用户性能例外）、目录 20/20；合并 master `7c16e0f9`；预览重建 P6-3 head 3f37beee；/cycle-counts 200；FL-09/FL-20 保持 OPEN；下一批 P6-4+P6-5 一个发布单元。
## P6-4/P6-5 子批与 P6 组级 L3（2026-12-08）

> P6-4+P6-5 为合并发布单元；子批只做冒烟 + 定向验证，组末在含 P6-1～P6-5 累计代码的 P6 合并候选 SHA 上跑一次完整组级 L3（P6G-1…P6G-10）。本节登记子批首跑失败与组级 L3 指针；**本批不关闭任何既有 FL**（FL-05/09/11/13/14/19/20 保持 OPEN）。

### 子批（定向/L2，非 L3）

| 轮次 | SHA / 分支 | 范围 | 首跑结果 | 隔离/复跑 | 归类 | 证据 |
|---|---|---|---|---|---|---|
| P6-4 Web r1–r3 | `159df982` / `codex/p6-4-5-stock-details` | `cycle-count-detail.spec.ts` 定向 | r1–r3 失败（详情断言写法 + 应用未预热） | 修正测试写法/预热后 **5/5**（含旧 `cycle-count` 2/2）；T5 独立库复跑 28/28、`retries=0` | **测试写法 / 环境（非产品）** | `.local/evidence/p6-4-web-r1..r3` |
| P6-5/T5 探针 r1 | `159df982` | 独立 admin/operator 探针 | r1 失败（探针 locator 写法） | 修正 locator 后 **1/1** | **测试写法（非产品）** | `.local/p6-4-5-t5-operator.log` |
| T9 回归 | `f0b58f7e` | `stock-details.spec.ts` 两组 | 首跑 8/8 通过 | 无需重跑；T10 独立复跑 **8/8** | — | `.local/evidence/p6-4-5-t5/` |

> 子批首跑失败均**不是产品缺陷**，未新增 FL 编号、未用 retries 刷绿；失败证据已保留在 `.local/`（不进 Git）。

### 组级 L3 R1 @ `d8c9890d`（未通过；测试侧修复 `73f5946a`）

| 项 | 内容 |
|---|---|
| 候选 | `codex/p6-4-5-candidate`；`master@e1fa431c` + `--no-ff` 合并 `codex/p6-4-5-stock-details`（docs `0d689095`） |
| 条件 | 完整 `npm run test` + 完整 `npm run test:e2e -- --retries=0`；`workers=1`、独立临时库；主 4313/5176、目录 4312/5175 分别执行/记录/判定 |
| 单测 | **1018/1018 pass，exit 0**（约 56.1 分钟） |
| E2E 主套件 | **486 passed + 2 failed / 488（flaky 0，exit 1，约 58.7 分钟）** |
| E2E 目录套件 | **20/20 pass，exit 0**（约 5.8 分钟） |
| 失败 1 | `cycle-counts-schedule.spec.ts:426`：P6-4 详情页头同时渲染面包屑与标题两份单号，`getByText(...,{exact:true})` strict mode 命中 2 元素；隔离 `--repeat-each=3` **3/3 失败** → **测试定位（非产品）** |
| 失败 2 | `stock-three-pages.spec.ts:346`：全量数据 29 仓，仓库条内联仅前 5 项，`合成仓库` 落入「更多仓库（25）」下拉；隔离 `--repeat-each=3` **3/3 通过** → **测试数据/定位假设（非产品）** |
| 修复 | `73f5946a`（仅 `tests/e2e/`，产品零改动）：页头单号断言取首个可见；仓库条缺少内联 facet 时走「更多仓库」下拉同一筛选路径。`check:preflight` 0；两 spec 定向 **13/13** |
| 纪律 | 未同 SHA 重跑、未用 retries、未放宽/删除断言；`repeat5` 仅用于缩小复现、不覆盖首次失败；R2 在新候选 SHA 上重做完整 L3 |
| 证据 | 冻结 `.local/evidence/p6-l3/`（`summary.json`/`main-report.json`/`main.log`/`catalog.log`/失败截图+error-context+trace、`isolate-repeat3.log`、`verify-fix-full.log`）；台账 `.local/p6-4-5-test-ledger.md` §3 |

### P6 组级 L3 R2（新候选）

- **候选**：`master@e1fa431c` 重建 `codex/p6-4-5-candidate-r2`，`--no-ff` 合并 `codex/p6-4-5-stock-details`（tip `73f5946a`，含 docs 与测试修复）。
- **结果记录**：按 P6G-3，R2 通过后候选冻结、不再追加任何提交（含 docs），故执行数字、主/目录各自 passed/failed/flaky、失败用例与断言、分类结论**只落 `.local/p6-4-5-test-ledger.md` §3 与 `.local/evidence/p6-l3-r2/`（不进 Git）**，本台账不追记数字。
- **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、失败/flaky 是否可归因/关闭（本台账）、是否可合并（用户批准 + 验收 + 证据边界）。**组级 L3 通过 ≠ FL 关闭 ≠ 可合并。**

## P12 系统管理/账号身份/Web 壳组（2026-12-11）

### 子批定向/L2（非 L3）

- P12 子批只做 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审，未跑完整 test/E2E。P12-1 定向单测 10/10；T3 定向 system-p12 3/3、accounts 2/2、maintenance 6/6、restore 3/3、sidebar 6/6、相关回归 14 项；T4 定向 shell-p12 6/6、sidebar 7/7、app-header 7/7 等；T8 修复后受影响 4 spec 17/17；T9 复验定向 API 17/17、E2E 17/17。
- **首跑失败（子批，已关闭）**：T5 独立 L2 首轮 F-01 medium（`apps/web/src/features/shell/` 未映射 `impact-map`，`test:e2e:impact --base=master` fail closed）与 F-02 low（账号三态未由 spec 断言）；均**测试侧**，T8 `4ffdabb8` 补映射 + 三态用例后 T9 复验通过，不登记 FL 行。
- **既有 FL-09 同族**：P12 子批与 T9 定向集未新增 longtask/性能失败；FL-05/09/11/13/14/19/20/21/22 等状态不变。

### 组级 L3 轮次（候选 `codex/p12-candidate` / `codex/p12-candidate-r2`）

- **R1 候选**：`master@2cd9ae8c` 建 `codex/p12-candidate`，`--no-ff` 合并 `codex/p12-system-mgmt@856f60d6`（`b099832d`）+ closeout docs `bd0e50ff`；含 P6…P12 累计代码 + T1/T8 docs + 全部 closeout docs。
- **R1（`bd0e50ff`）未通过**：单测 1054/1054、目录 22/22、主套件 **586 passed / 7 failed / 0 flaky**。分类：**5 条确定性测试 drift**（P12 分组壳只展开当前组 + 折叠记忆；`master-first-page:69`、`master-numbering:73`、`outbound:91`、`owner-filter:97`、`web-loading-route:38`；隔离 17/5 稳定复现）+ **2 条环境**（`accounts:22/86` 首屏 Umi dev Bundling + 启动期代理/DB 就绪竞态；同 spec 隔离 3/3 通过）。**无产品缺陷、未新增 FL**；既有 FL 不关闭。
- **T10 修复**：`d8e2dbb6`（父 `bd0e50ff`，仅 6 个 `tests/e2e/`）按 P12 分组壳行为先展开所属组、过滤壳记忆 key、首屏等壳；修复前 5 failed 稳定复现，修复后受影响 6 spec 25 passed、impact-map dry-run exit 0、preflight/build 0；未删/未放宽断言、未加 sleep/retries。
- **R2 候选与结果**：`codex/p12-candidate-r2` = `d8e2dbb6` + R2 docs `912ec84f`；R2 完整 L3——单测 1054/1054、目录 22/22、主 **590 passed / 3 failed / 0 flaky**；失败仅既有 **FL-20**（b6i4 inbound 102ms；隔离 inbound/outbound 各 5/5 未复现）、**FL-09**（list-ux inbound 51ms；隔离 0/5、outbound 3/5）、**FL-11**（日期预设；隔离 4/5）；无新增产品/确定性 drift，不写全绿、不关 FL。
- **T12 修复 FL-11**：`3c164d08`（父 `912ec84f`，仅 2 个 `tests/e2e/`）修受控 RangePicker 先 click 再 fill + 精确等待新范围 + 加强断言；旧 5/5 失败、新 5/5 通过、reports-charts 8/8、turnover repeat5 5/5、repeat20 20/20、preflight 0；**FL-11 关闭**（见 §2 行）。
- **R3 候选与用户批准**：用户指示只修 FL-11、FL-09/20 接受既有例外，并批准第 3 次完整 L3（预算例外）。R3 候选 = `3c164d08` + R3 docs；在真实 node_modules 上执行第 3 次完整 test + E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`、先复制失败附件再隔离）。判定：FL-11 必须不再失败；仅 FL-09/20 则接受原始数字、不写全绿、不关 FL、候选可交付；FL-11 复现或新增产品/确定性缺陷则停下报告；不再自动第 4 次。
- **结果记录**：按 P12D-22/§22，R3 执行数字、主/目录各自 passed/failed/flaky、失败用例与断言、分类结论**只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3-r3/`（不进 Git）**；本台账只登记轮次、分类与状态。
- **失败处理**：失败即**先复制失败附件再隔离**（trace/error-context/截图/JSON/API 日志到 `.local/evidence/p12-l3-r3/`）；单 spec→单用例→`--repeat-each=5`；`repeat5`/隔离通过不覆盖首次失败；禁止同 SHA 反复全量碰绿。
- **既有 FL**：FL-09/20 按用户指示接受既有例外（保持 OPEN，不关闭）；FL-11 已由 T12 关闭；FL-05/13/14/19/21/22 等状态按本台账保持；既有例外接受 ≠ 关闭。
- **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、失败/flaky 是否可归因/关闭（本台账）、是否可合并（用户批准 + 验收 + 证据边界）。**组级 L3 通过 ≠ FL 关闭 ≠ 可合并。**

## P8 入出库组（2026-12-09）

> P8-L/F/D 为合并发布单元，子批只做冒烟 + 定向验证；组级 L3 数字按 P8G 规则只落 `.local/p8-test-ledger.md` 与 `.local/evidence/p8-l3/`。本节登记 T17 修复的测试侧 flaky。

### T15 B7d：出库双击在 CPU 负载下识别为两次单击（测试输入/环境）

| 项 | 内容 |
|---|---|
| 轮次 / 分支 | T6 验证轮（首跑失败）；T15 修复 @ `codex/p8-inbound-outbound`（`33f1000b`） |
| 首跑 | `tests/e2e/list-ux-a-selection.spec.ts` ›「B7d outbound 双击最终选中并打开只读预览，焦点行 Enter 进详情」在全量轮失败；单跑 1/1 通过；并发环境 repeat5 曾 3/5、0/5（并发轮按纪律作废） |
| 隔离（证明负载相关） | 安静基线 `--grep "B7d outbound" --repeat-each=5` **5/5 passed**；同命令与 `npm run build` 并发 **1/5 passed / 4 failed**；失败断言 `changes.filter(v=>'false')` 收到 `["false"]`，未见 `true` |
| 归类 | **环境（并发负载输入时序）/ 测试输入方式**：产品双击窗口为两次 click 间隔 ≤500ms，CPU 负载下 Playwright 两次 `click` 协议往返可超窗，产品按设计识别为两次单击；**非产品缺陷，未改 `apps/`** |
| 修复 / 复跑 | 测试侧新增 `doubleClick()`：用 CDP `Input.dispatchMouseEvent` 显式 `clickCount=1→2` 派发真实鼠标事件，让浏览器按双击语义派发 click/dblclick；断言未删、未放宽（仍验证最终选中、预览、URL、Enter 详情）。修复后安静 **5/5**、负载 **5/5**；T18 L2 定向轮与合同轮均通过 |
| 证据 | `.local/t15-b7d-quiet.log`、`.local/t15-b7d-load.log`（修复前）；`.local/t15-b7d-quiet2.log`、`.local/t15-b7d-load2.log`（修复后）；`.local/p8-fl-ledger.md` |

### T17 V4：入库日期快捷 presets 读取竞态（测试侧，非产品）

| 项 | 内容 |
|---|---|
| 轮次 / 分支 | T16 定向轮 @ `0e297c79`；T17 修复 `e9a366a9` @ `codex/p8-inbound-outbound` |
| 首跑 | T16 定向轮 `inbound-list.spec.ts`「入库日期快捷：今天点击即查询；跨年日期完整显示」读取 `.ant-picker-presets li` 文本时得到空集，四标签断言失败；同轮其余列表用例通过 |
| 隔离（证明竞态） | 同一用例点击日期框后**立即**读取预设项数量 20 次：`0` 出现 **9/20**、`4` 出现 11/20 → antd 预设面板在弹层挂载后才渲染，旧写法读取早于渲染；非产品功能问题 |
| repeat5 / 复跑 | 加 `await expect(presets).toHaveCount(4)` 后：安静 `--repeat-each=5` **5/5**、`--repeat-each=20` **20/20**；全量定向轮（inbound-list + p5-0-ledger-ui + list-ux-a-selection）**14/14 passed** |
| 归类 | **测试（异步读取竞态）**：未等待 antd 弹层/presets 就绪；不是产品缺陷，`datePresets` 在重渲染中未丢失，不改 RangePicker/presets |
| 修复 | `tests/e2e/inbound-list.spec.ts`：读取文本前先 `await expect(presets).toHaveCount(4)`；保留原四标签断言，不删断言、不放宽 |
| 证据 | `.local/t17-presets-old.log`、`.local/t17-presets-wait.log`（immediate count 0/4 分布 + 20/20）、`.local/t17-presets-repeat5.log`、`.local/t17-targeted.log` |

### P8 组级 L3 R1 @ `24ed91e4`（未通过；测试漂移为主 + FL-05/FL-09）

| 项 | 内容 |
|---|---|
| 候选 / 条件 | `codex/p8-inbound-outbound-candidate` = `master@d01b3505` + `--no-ff` 合并 P8 分支（docs `e3104b32`）；完整 `npm run test` + `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库） |
| 首跑 | 完整单测通过；E2E **主套件有 17 条失败、目录套件 20/20** → 组级 L3 未通过。失败冻结 `.local/evidence/p8-l3/`（`main-report.json`/`main.log`/`catalog.log`/`summary.json`/artifacts 59 files/API 日志） |
| 归类 | **测试漂移 15 条**：P8 规格已改变摘要项数（明细事实 3→4）、表单分组标题（单据/货主与仓库）、状态快捷 chips→tabs、发货明细列宽（980/100→1100/140）、入库页脚合计、列表 mock 缺 `summary`/`statusCounts`、切货主新增二次确认、车号新增 `match=exact` 即时提示、列表量>200 等，旧全量 spec 未同步；**既有 flaky 2 条**：FL-05（`inbound-list-toolbar` 焦点，隔离通过）与 FL-09（`list-ux-a-resize` 长任务 51–60ms，repeat3 3/6 通过）；**无新增产品缺陷** |
| 修复 | `358f772d`（仅 `tests/e2e/`，10 files +46/−28）：按 P8 行为更新断言/夹具/mock，未删断言、未放宽阈值、未加 retries；FL-05 增加“菜单/弹窗关闭后再断言焦点”的稳定等待；FL-09 保持阈值与 OPEN 状态 |
| 证据 | `.local/evidence/p8-l3/` 与 `.local/p8-test-ledger.md` §L3；按 P8G-4 不在 Git 追记执行数字 |

### P8 组级 L3 R2 @ `9755fe51`（未通过；共享状态/owner 目录首屏）

| 项 | 内容 |
|---|---|
| 候选 / 条件 | `codex/p8-inbound-outbound-candidate-r2` = `master@d01b3505` + `--no-ff` 合并 P8 分支（含 `358f772d`、docs `b4bb5b3c`）；完整 test + E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库） |
| 首跑 | 完整单测通过；E2E **主套件 1 条失败、目录套件 20/20** → 组级 L3 未通过。失败冻结 `.local/evidence/p8-l3-r2/` |
| 失败 / 归类 | `p5-2-owner-statements.spec.ts:445`「停用货主：显式筛选仍可查历史并重印」：全量套件累计 owner 超过 owner 目录 `pageSize=200`，新建夹具未出现在虚拟列表可见候选（勾选“显示停用货主”后仍不可见）。**共享状态/测试数据量**；owner 目录首屏上限为既有实现，不是 P8 产品回归。该用例单独运行通过 |
| 修复 | `a550701c`（仅 `p5-2-owner-statements.spec.ts` +2）：打开货主选择器后键入夹具名称，用组件自带搜索定位；断言未放宽 |
| 后续 | 按 T9 合同失败处理重建候选 R3，做完整组级 L3；R3 数字/证据只落 `.local` |

### P8 组级 L3 R3 @ `2ad4cf44`（未通过；API 单测全局锁共享状态，T23 修复）

| 项 | 内容 |
|---|---|
| 候选 / 条件 | `codex/p8-inbound-outbound-candidate-r3` = `master@d01b3505` + `--no-ff` 合并 P8 分支（含 `a550701c`、docs `51492bd1`）；完整 test + E2E（主/目录分别、`retries=0`、`workers=1`） |
| 首跑 | 单测 **1023/1024**；唯一失败 `apps/api/tests/p5-2-trip-date-correction.test.ts:126`「P5-2 趟级日期更正…」：期望 200 得 **409 Conflict**；单测已失败，E2E 未执行 → L3 未通过。证据 `.local/evidence/p8-l3-r3/unit-test.log` |
| 归类 | **共享状态/环境**：月单生成使用 MySQL 全局命名锁 `p52:statement:*`（跨测试库共享），全量并行时 `p5-2-statements` 同月 2026-11 持锁返回 `STATEMENT_BUSY`；该文件单独运行 **3/3 通过**（`isolate-p52-trip-unit.log`），非 P8 产品回归 |
| 修复 | T23 `a157457c`（P8 分支 cherry-pick `e309be31`）：该用例改为写入唯一 document/statement/line 快照夹具、不调用生成接口/不占锁；原 statementBefore/After 深比较断言保留；单文件 repeat5 5×3/3、并行 10/10、合同 3/3、preflight 0 |
| 后续 | 用户批准第 4 次 L3；候选 R4 完整重跑（主/目录分别），R4 失败不再自动第 5 次 |

> **T9 回写（2026-12-09）**：B7d（环境/测试输入）与 V4（测试异步读取竞态）均已在测试侧修复并有安静/负载或 repeat5/repeat20 通过记录，按关闭标准登记为「测试侧已消除」；组级 L3 若复现则重开并保留证据。既有 FL-09（`list-ux-a-resize` 长任务 51–58ms）仍为环境/性能项，保持 OPEN；本批不关闭任何既有 FL。**L3 通过 ≠ FL 关闭 ≠ 可合并。**

## P7 总览组（P7-1 工作台 / P7-2 数据看板）（2026-12-09）

> P7-1+P7-2 为**合并发布单元**；子批只做冒烟 + 定向验证（P7G-2），组末在含两页累计代码的 P7 合并候选 SHA 上跑一次完整组级 L3（P7G-3）。本节登记子批执行状态与组级 L3 口径；**按 P7G-4，组级 L3 执行数字与失败证据只落 `.local/p7-test-ledger.md` 与 `.local/evidence/p7-l3/`，本台账不追记数字**。本批不新增/关闭任何 FL。

### 子批（定向 L2，非 L3）

| 轮次 | SHA / 分支 | 范围 | 首跑结果 | 隔离/复跑 | 归类 | 证据 |
|---|---|---|---|---|---|---|
| T2 P7-1 定向 | `398253bb` / `codex/p7-overview-pages` | 4 份工作台 spec | **23 passed / 0 failed** | 无需重跑 | — | `.local/evidence/p7-1/` |
| T3 P7-2 定向 | `667d27b7` | `analysis-dashboard.spec.ts` | **6 passed / 0 failed** | 无需重跑 | — | `.local/evidence/p7-2/` |
| T4 独立验证 L2 | `667d27b7`（worktree 干净） | 定向 6 spec + 定向 API 7 | **E2E 35/35 passed（retries=0，2.3m）；API 7/7（46.2s）** | 无需重跑 | — | `.local/evidence/p7-verify/L2_VERIFICATION.md`、`.local/e2e-artifacts/report.json` |
| T5 评审独立复跑 | `667d27b7` | `analysis-dashboard.spec.ts` | **6/6 passed（41.2s）** | 无 | — | T5 评审记录；`.local/evidence/p7-2/metrics.json` 重生成 1440 2246 / 1280 2396 |

> 子批零失败、无 retry/flaky 通过项；未新增 FL 编号。T5 发现的两条 low（周转紧凑卡等高拉伸、KPI 副行重复「上期」）为展示残留，不是 E2E flaky，登记于 `P7_ACCEPTANCE` §4，不扩修。

### 组级 L3 R1 @ `ab8b5e25`（未通过；产品展示密度 + 测试夹具，T7 修复 `a0b334b7`）

| 项 | 内容 |
|---|---|
| 候选 | `codex/p7-overview-pages-candidate`；`master@ab5fa4b3` + `--no-ff` 合并 `codex/p7-overview-pages`（T6 docs `8061f932`） |
| 工作区 / 分支 | `codex/p7-overview-pages-candidate`，L3 前 `git status --porcelain` 空；仅写 `.local/` 证据 |
| 条件 | 完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；主 4313/5176、目录 4312/5175） |
| 单测 | **1018/1018 pass，fail 0 / skipped 0，exit 0**（约 55.8 分钟） |
| E2E 主套件 | **498 passed + 1 failed / 499（flaky 0、skipped 0、exit 1，约 60.1 分钟）** |
| E2E 目录套件 | **20/20 pass，exit 0**（约 6.1 分钟） |
| 失败用例与断言 | `tests/e2e/workbench-density.spec.ts:55:3` › 工作台 1440 密度、真实悬停与四档截图：`expect(dims.pageHeight).toBeLessThanOrEqual(2000)`，Expected ≤2000，**Received 2012** |
| 上下文 | 全量数据集下工作台车号区 6 条（95 单），`wb-vehicle-chips` `flex-wrap: wrap` + chip nowrap 在 1440 内容宽 1184 下换行；页高 1945→2012（+67px），其余 498 主套件用例通过、单测全绿 |
| 隔离 | 同 SHA 孤立库 `--grep 1440 --repeat-each=5` **5/5 passed（1945）**；4 个造车号 spec 同库 **16/16 passed（未复现，车号不足 6）** |
| 归类 | **产品（展示密度）为主**：P71-A9 在最大 6 车号数据下未满足；**测试（夹具覆盖）为辅**：density 未固定车号数据。非环境/随机 flake；`repeat5` 不覆盖首次失败 |
| 纪律 | 未同 SHA 重跑完整套件、未用 retries、未放宽/删除断言；首次失败保留 |
| 修复 | `a0b334b7`（产品 + 测试）：`.wb-vehicles` 单行 flex / `.wb-vehicle-chips` nowrap + 自身横向滚动 /「查看全部」同排；density `sample()` 固定 10 条车号响应（前 6 chip）+ total=95，先复现 2012/`chipRows=2`，修复后 1945/`chipRows=1`；保留 ≤2000 断言并新增 6 chip/查看全部 95/弹层 11 条/单行断言；density 6/6、四档 overflow=0 |
| 证据 | 冻结 `.local/evidence/p7-l3/`（`unit-test.log`/`e2e.log`/`main.log`/`catalog.log`/`summary.json`/`main-report.json`、失败截图/error-context/trace、隔离日志）与 `.local/p7-test-ledger.md` §L3 R1；T7 截图 `.local/evidence/p7-1/` |

### 组级 L3 R2（新候选，第 2 次 / 本批最后一次）

- **候选**：`master@ab5fa4b3` 重建 `codex/p7-overview-pages-candidate`，`--no-ff` 合并 `codex/p7-overview-pages`（tip 含 P7-1/P7-2 代码、T7 `a0b334b7`、4 个 P7 E2E 与 T8 closeout docs）。
- **条件**：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；主 4313/5176、目录 4312/5175）。
- **结果记录**：按 P7G-4，组级 L3 通过后候选冻结、不再追加任何提交（含 docs），故执行数字、主/目录各自 passed/failed/flaky、失败用例与断言、分类结论**只落 `.local/p7-test-ledger.md` §L3 R2 与 `.local/evidence/p7-l3/`（不进 Git）**，本台账不追记数字。
- **失败处理**：R2 若失败即停止（本批不再自动第 3 次）；冻结 trace/截图/JSON/API 日志，分类并隔离，`repeat5` 不覆盖首次失败。
- **既有 FL**：FL-05/09/11/13/14/19/20 等状态按本台账保持，本批不关闭任何 FL。
- **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、失败/flaky 是否可归因/关闭（本台账）、是否可合并（用户批准 + 验收 + 证据边界）。**组级 L3 通过 ≠ FL 关闭 ≠ 可合并。**

## P9 报表分析组（2026-12-10）

### 子批定向/L2（非 L3）

- P9 子批只做 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 评审，未跑完整 test/E2E；T6/T12 定向 E2E 88/88、T14/T18 ledger/turnover/variance 定向通过；未见新增首跑失败。

### 组级 L3 轮次（候选 `codex/p9-candidate`）

- **R1（`5fafba67`）**：完整单测 1033/1034 未通过——`scripts/e2e-impact/map.test.ts` 发现 `reports-turnover/variance` 未被 impact-map 引用（测试侧）；E2E 未执行。修复 T19 `7d3eaa06`（impact-map +4；map 14/14、changes 4/4）。
- **R2（`7d3eaa06`）**：完整单测 1034/1034 通过；完整 E2E 主套件 **546 passed / 12 failed / 0 flaky**、目录 **19/20（1 failed）** → 未通过。分类：7 条确定性测试 drift（旧 spec/helper 未同步 P9 双行类型+方向、库存层隐藏、仓库+货主双行、对账嵌套 summary、新文案；fresh DB 隔离 7 failed/9 passed）；3 条既有 FL/共享状态（`corrections` 与 FL-13 同族、`reports-charts` 与 FL-11 同族、`reports-variance` 全量累计盘点单；隔离均通过）；2 条 FL-09 同族 longtask（53ms）；1 条 `catalog-abandon` teardown 超 60s（隔离通过）。**无新增产品缺陷。** 修复 T21 `95d3c80e`（仅 tests/e2e 7 文件；drift 同步 + variance warehouse 隔离）。
- **R3（用户批准 A）**：在含 T21 的新候选 SHA 上执行一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`）。按 P9R-14：若**仅剩** FL-09/11/13 与 catalog teardown 既有例外，记原始数字、**不写全绿、不关闭 FL**，候选冻结可交付；新增产品/确定性缺陷则停止报告；不再自动第 4 次。
- **结果记录**：按 P9R-12/P9R-14，R3 执行数字、主/目录各自 passed/failed/flaky、失败用例与断言、分类结论**只落 `.local/p9-test-ledger.md` §L3 R3 与 `.local/evidence/p9-l3-r3/`（不进 Git）**；本台账只登记轮次、分类与状态，不预写/不追记 R3 数字。
- **既有 FL**：FL-05/09/11/13/14/19/20 等状态按本台账保持，本批不关闭任何 FL；FL-09/11/13 与 catalog teardown 的例外接受不等于关闭。
- **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、失败/flaky 是否可归因/关闭（本台账）、是否可合并（用户批准 + 验收 + 证据边界）。**组级 L3 通过 ≠ FL 关闭 ≠ 可合并。**

## P10 列表默认视图组（2026-12-11）

### 子批定向/L2（非 L3）

- P10 子批只做 `check:preflight` + `build` + 定向单测 + 定向 E2E + 评审，未跑完整 test/E2E。T7 定向 16/16（`list-default-view` 10/10、`inbound-list-toolbar` 3/3、`list-column-fixing` 3/3）；T9 独立复跑 `list-default-view` 15/15（`retries=0`、teardown 删库）；T4/T9 设计审计 10 页（1440/1280）通过。
- **首跑失败 1 条**：`stock-three-pages.spec.ts:341`（T2 定向 32/33）已登记 **FL-21**（隔离 2/2、整文件 10/10；repeat5 未跑、首跑证据未单独冻结 → 未关闭，根因未确认）。
- **既有 FL-09 同族**：`list-ux-a-resize.spec.ts:50` inbound/outbound longtask>50ms 在 P10 子批回归中出现（T2 记录），与 P9 台账同族，**非本批回归、不关闭**。

### 组级 L3 轮次（候选 `codex/p10-candidate`）

- **候选**：`master@6ade9c3b` 建 `codex/p10-candidate`，`--no-ff` 合并 `codex/p10-list-default-view@a7167078` + closeout docs（含 `P10_ACCEPTANCE`、`DECISION_LOG` P10-15、`PAGE_INVENTORY`/`PRODUCT_MASTER`/`IMPLEMENTATION_PLAN`/`AGENTS.md`/§20 回写、本台账 FL-21）；工作区 clean。
- **条件**：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；主 4313/5176、目录 4312/5175；先清端口与 `maozhi_test_*`）。
- **结果记录**：按 P10-14/§20，L3 执行数字、主/目录各自 passed/failed/flaky、失败用例与断言、分类结论**只落 `.local/p10-test-ledger.md` 与 `.local/evidence/p10-l3/`（不进 Git）**；本台账只登记轮次、分类与状态，不预写/不追记 L3 数字。
- **失败处理**：失败即冻结 trace/error-context/截图/JSON/API 日志到 `.local/evidence/p10-l3/<轮次>/`，分类 产品/测试/环境/共享状态 并隔离（单 spec→单用例→`--repeat-each=5`），`repeat5` 不覆盖首次失败；修复落新 SHA 后重做**完整**组级 L3；同 SHA 同条件只允许一次常规 L3。
- **R1（`a26de3dd`）**：完整单测 1034/1034（exit 0）；E2E 主 570 passed / 3 failed / 0 flaky、目录 20/20 → **未通过**；失败 = 1 条测试/共享状态（`list-default-view.spec.ts:385`，登记 FL-22，T10 `15b0a339` 修复 + repeat 30/30）+ 2 条既有 FL-09（54/52 ms）。证据与缺口见 `.local/p10-test-ledger.md` §L3 R1。
- **R2（本候选）**：`a26de3dd` + `--no-ff` 合并 `codex/p10-test-drift@15b0a339` + closeout docs；在最终候选 SHA 上执行**第 2 次**完整 test + E2E（主/目录分别、`retries=0`、`workers=1`）。若仅剩 FL-09 既有例外，按既有例外记原始数字、不写全绿、不关 FL，并报用户决定；不再自动第 3 次。
- **既有 FL**：FL-05/09/11/13/14/19/20/21 等状态按本台账保持；FL-22 已由测试修复关闭；FL-09/11/13 与 FL-21 的观察/例外接受不等于关闭。
- **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、失败/flaky 是否可归因/关闭（本台账）、是否可合并（用户批准 + 验收 + 证据边界）。**组级 L3 通过 ≠ FL 关闭 ≠ 可合并。**

## P11 资料与配置组（2026-12-11）

### 子批定向/L2（非 L3）

- P11 子批只做 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 评审，未跑完整 test/E2E。T2 定向 E2E **63 passed**；T4 catalog **22/22** + p5-3 7/7；T9 定向 E2E 20 passed、API 9/9；T10 主套件 14 spec **65/65**、P11 API **10/10**、preflight/build/typecheck 0；T7 复跑 `master-p11` 9/9、`catalog-query` 1/1。
- **首跑失败（子批，已关闭）**：T6 独立 L2 首轮发现 F-01（车辆导出被 `:id` 遮蔽，422）/ F-02（customers/owners `export?quality=missing-contact` 500）/ F-03（products `export?cf.*` 422）/ F-04…F-06（low），均**产品缺陷**，T9 `4647f177` 修复后 T10 独立探针 + 新用例复验通过；不属 flaky、不登记 FL 行，按评审 findings 关闭。
- **既有 FL-09 同族**：P11 子批与 T10 定向集未新增 longtask/性能失败；FL-09 等既有项状态不变。

### 组级 L3 轮次（候选 `codex/p11-candidate`）

- **候选**：`master@51fee3fa` 建 `codex/p11-candidate`，`--no-ff` 合并 `codex/p11-master-config@4647f177`（`b62ef185`）+ closeout docs（`ed308695`）。
- **R1（`ed308695`）未通过**：单测 1043/1044（`migration-chain.test.ts:34` 写死 4 次 down，P11 新增 058 后未回退 054；确定性测试 drift，隔离仍 1 failed）；E2E 主 325/582、目录 21/22（候选 worktree node_modules junction → Umi MFSU `render is not a function`；同 SHA 真实 node_modules 下 `accounts` 2/2、`catalog-handoff` 1/1 通过）→ **环境**，不登记 FL。
- **R2 候选**：`master@51fee3fa` + `--no-ff` 合并 `codex/p11-master-config@a261d599`（T11，`0b2e41ce`）+ closeout docs；在 `.local/p11-work` 真实 node_modules（无 junction、清旧 MFSU cache）执行第 2 次也是最后一次完整 L3；先复制失败附件再隔离。
- **条件**：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；主 4313/5176、目录 4312/5175；先清端口与 `maozhi_test_*`）。
- **结果记录**：按 P11-21/§21，L3 执行数字、主/目录各自 passed/failed/flaky、失败用例与断言、分类结论**只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3/`（不进 Git）**；本台账只登记轮次、分类与状态，不预写/不追记 L3 数字。
- **失败处理**：失败即冻结 trace/error-context/截图/JSON/API 日志到 `.local/evidence/p11-l3/<轮次>/`，分类 产品/测试/环境/共享状态 并隔离（单 spec→单用例→`--repeat-each=5`），`repeat5` 不覆盖首次失败；修复落新 SHA 后重做**完整**组级 L3；同 SHA 同条件只允许一次常规 L3。若 L3 失败，FL 行在**新候选 SHA** 的 closeout 回写中登记，不在已冻结候选追加。
- **既有 FL**：FL-05/09/11/13/14/19/20/21 等状态按本台账保持，本批不关闭任何 FL；既有例外接受 ≠ 关闭。
- **三个结论分离**：组级 L3 是否通过（SHA/命令/数字）、失败/flaky 是否可归因/关闭（本台账）、是否可合并（用户批准 + 验收 + 证据边界）。**组级 L3 通过 ≠ FL 关闭 ≠ 可合并。**

## P12 收口新增 FL-23（2026-12-12）

| 字段 | 内容 |
|---|---|
| FL | **FL-23** |
| 用例 | `cycle-counts-schedule.spec.ts:360`「循环盘点新建抽屉：720px 四段、范围/层、日期禁未来、冲突名与 409 兜底」 |
| 首跑失败 | P12 R3 全量主套件 240s 超时；等待抽屉内「区域」fill，失败快照显示日期选择器 Escape 后抽屉已关闭（长会话交互） |
| 首跑/重试 | 首跑 failed；未用 retries。 |
| 隔离 | 单跑 **1/1 passed（12.7s）**；整文件 repeat5 中该用例 **5/5 passed**（另 4 条失败为 line102 重复数据共享状态）；单用例 `--repeat-each=20` **20/20 passed**。 |
| 证据 | `.local/evidence/p12-l3-r3/`（report/主/目录日志、失败 trace/截图/error-context 先冻结；`isolate-cycle-repeat20.log` 20/20） |
| 归类 | **环境/测试交互（长会话）**，非产品、非确定性；不新增产品缺陷。 |
| 状态 | **OPEN**。用户 2026-12-12 选择 A：按环境项接受并合并 P12 `17b2851f`，不关闭、不改阈值；后续如复现再按缩短复现处理。 |
| 备注 | 本行在合并后 docs-only 收口回写；不改变 R3 原始 591/593，也不写全绿。 |

## P13 工作台 v2 组（2026-12-12）

### 子批定向/L2（非 L3）

- P13-1…P13-4 子批只做 L0/build/定向单测/受影响 E2E；t6c 复验单测 **47/47**、受影响 L1 **44/44**；t17 复验 R-01/R-04/R-09/R-11 后 44/44；未跑完整 test/E2E。
- 既有 FL-09 同族：t22 受影响 L1 唯一失败 `list-ux-a-resize` inbound **54 ms**（维持 OPEN、不改 50 ms 阈值）。

### 组级 L3 R1 @ `e53f9438`（未通过；6 条，均测试侧/共享/既有 FL）

- 单测 **1054/1054**（exit 0）；E2E 主套件 **592/598**（6 failed）、目录 **22/22**（exit 0）。
- #1 `inbound-vehicle.spec.ts:117` P13 折叠带结构漂移；#2 `stocktake-context.spec.ts:21` P13 队列入口；#3 `stocktake.spec.ts:98` 共享状态（前序用例遗留 counting 盘点）；#4 `workbench.spec.ts:67` 共享状态/首屏未固定夹具；#5/#6 FL-09 同族 56/57 ms。
- 修复 `b42bcc14`（仅 4 个 `tests/e2e/`，+30/−3；未降断言、未加 retries/sleep）。复验：单跑 15/15、4/4、4/4、23/23；四 spec 合跑 **39/39**；受影响 L1 **54/1**（唯一 FL-09 同族 54 ms）。

### 组级 L3 R2 @ `3fe7bbcd`（严格口径未通过；用户按环境例外接受原始数字）

- 单测 **1054/1054**（exit 0）；E2E 主套件 **597/598**（唯一失败 FL-09 `list-ux-a-resize.spec.ts:50` inbound **55 ms**）；目录套件 **21/22**（唯一失败 `catalog-abandon.spec.ts:40` 的 `catalogDb` fixture teardown 60s 超时；用例体未报错，隔离单跑 **2/2**）。
- v2 的 4 条测试侧修复全部消失；**0 产品失败、0 确定性测试漂移、0 不可归因**。
- **用户决定（2026-12-12）**：按环境例外接受原始数字；**FL-09 维持 OPEN、不关闭、不改 50 ms 阈值**（沿用 2026-11-30 例外）；catalog teardown 登记为**环境观察**（未做 repeat5），后续测试清理与本台账回写另行处理；不写全绿。
- 合并 `f27d38c2`（`master ab727ae7` + `--no-ff` `codex/p13-candidate3@3fe7bbcd`）并 push；候选后未追加提交（含 docs）。

## P14 数据看板 v2 · 热力图关闭回焦（2026-12-13，上海时间）

分支 `codex/p14-dashboard`，均为 L1 主套件选测，目录套件无命中、未执行。首跑于上海时间 00:45 启动，HEAD `314a5691`，工作区含 P14 未提交实现和测试。修复后验证基于产品提交 `e4670f53` 与本批 E2E 工作区，使用同机、同配置、独立临时库、单 worker、零重试。

| 首跑 | 重试 | 隔离 | repeat5 | 证据 |
|---|---|---|---|---|
| `npm run test:e2e:impact -- --base=origin/master` 24/25，数据看板 13/14、货主筛选 11/11。唯一失败为 `analysis-dashboard.spec.ts:126` 的热力弹窗按 Esc 后触发按钮未重新获得焦点 | 未跑，禁用 retries，直接定位产品焦点问题 | 修复前未重复运行，保留失败 DOM 与 trace。修复后按原用例标题 `-g "P14 chart units"` 单独执行 5 次 | `e4670f53` 修复后 5/5，原焦点断言不变。两份受影响 spec 回归 25/25 | `.local/evidence/p14/l1-r1-failed/` 下 `main/analysis-dashboard-P14-cha-f3f84-d-month-day-band-and-period/{trace.zip,error-context.md,test-failed-1.png}`、`report.json`、`e2e-api.log`。同级 `repeat5-artifacts/`、`l1-final-artifacts/` 保留独立报告和日志 |

**归因与结论**　产品问题，已关闭。旧写法关闭时立即卸载整个弹窗，打断焦点恢复。修复后通过 `open` 控制 Modal，隐藏完成后销毁内容。原测试继续要求按钮获得焦点，无超时放宽、重试或固定等待。首跑失败保留，本项不影响已有 FL-09 的状态，未进行 L3。

## P14 数据看板 v2 · 组级 L3（2026-12-13，上海时间）

分支 `codex/p14-dashboard`，候选 `5e336168`（含 P14 产品/测试/closeout docs，工作区干净）；`retries=0`、`workers=1`、独立临时库。主套件与目录套件由 `npm run test:e2e` 分别执行、分别记录。

| 轮次 | 命令 | 结果 | 证据 |
|---|---|---|---|
| 完整单测 | `npm run test` | **1054/1054 pass，fail 0，skipped 0，exit 0**（约 65.2 分钟） | `.local/evidence/p14/l3/unit.log`、`unit-exit.txt` |
| 完整 E2E 主套件 | `npm run test:e2e` | **605 passed / 3 failed / 0 flaky / 0 skipped，exit 1**（约 74.9 分钟） | `.local/evidence/p14/l3/e2e.log`、`e2e-artifacts/main/`、`suites/summary.json` |
| 完整 E2E 目录套件 | `npm run test:e2e` | **22/22 passed，exit 0**（约 6.5 分钟） | `.local/evidence/p14/l3/e2e-artifacts/suites/catalog.json`、`catalog.log` |
| 隔离 repeat5 | `npx playwright test tests/e2e/b6i4-resize-performance.spec.ts tests/e2e/list-ux-a-resize.spec.ts --repeat-each=5 --retries=0 --workers=1` | **11 passed / 9 failed**；b6i4 **10/10 通过（未复现）**，list-ux-a-resize **1/10 通过（9/10 失败，52–55 ms）** | `.local/evidence/p14/l3/isolate.log`、`isolate-artifacts/` |

3 条失败：

| 用例 | 实测 | 归类 |
|---|---|---|
| `b6i4-resize-performance.spec.ts` inbound | 52 ms | 环境/性能（FL-20 观察项；隔离 10/10 未复现） |
| `b6i4-resize-performance.spec.ts` outbound | 89 ms | 环境/性能（同上） |
| `list-ux-a-resize.spec.ts` inbound | 54 ms | 环境/性能（FL-09 同族；隔离 9/10 失败） |

**归因与结论**　无 P14 产品失败、无确定性测试漂移；失败均为既有列表拖拽 `longtask >50 ms` 性能阈值，与 `/dashboard` 无直接关系。**L3 未通过**；同 SHA 不重跑完整 L3，不合并/不 push，不改 50 ms 阈值、不删断言、不关闭既有 FL-09/FL-20。是否按既有环境例外接受，或另批修复/隔离后新 SHA 重做完整 L3，需用户明确决定；本项不改变 P14 的 L1/L2 通过结论。

**用户决定（2026-12-13）**　按既有 **FL-09/FL-20 环境例外**接受上述原始数字；**不写全绿、不关闭 FL、不改 50 ms 阈值、不删断言**；批准 P14 合并、push 与预览重建；已合并 master `c2e54370` 并 push，预览 head `c2e54370`。记录见 `DECISION_LOG` P14-13。

## P15 入出库 v4 · L3 R1（2026-12-13，`77c13383`；未通过）

分支 `codex/p15-inbound-outbound-v4`，L3 前 `git status --short` 为空；`retries=0`、`workers=1`、独立临时库；主套件与目录套件由 `npm run test:e2e` 分别执行、分别记录。同 SHA 只跑这一次完整 L3，失败未重跑碰绿。

| 轮次 | 命令 | 结果 | 证据 |
|---|---|---|---|
| 完整单测 | `npm run test` | **1057 tests / 1057 passed / 0 failed / 0 skipped / 0 todo，exit 0**（3585.9s） | `.local/evidence/p15/l3/npm-test.log` |
| 完整 E2E 主套件 | `npm run test:e2e` | **601 passed / 7 failed / 0 skipped / 0 flaky，exit 1**（4453.6s） | `.local/evidence/p15/l3/npm-e2e.log`、`l3/artifacts/report.json`、`l3/artifacts/main.log` |
| 完整 E2E 目录套件 | 同上 | **22 passed / 0 failed / 0 skipped / 0 flaky，exit 0**（403.0s） | `l3/artifacts/catalog.log` |

7 条失败：

| 用例 | 实测 | 归类 | 隔离/复现 |
|---|---|---|---|
| `business-date.spec.ts:7` | `locator.fill` 60s 超时，等待 `getByLabel('业务日期')`；spec:24 | **测试漂移（P15-C 折叠）**：业务日期收进默认折叠「补充信息」，旧 spec 未展开 | 单 spec 1/1 失败；L3 + 隔离 **2/2 复现**（确定性） |
| `document-draft-conflicts.spec.ts:11` | 30s 超时（草稿备注操作） | **测试漂移（P15-C 折叠）**：`单据备注（选填）` 在折叠区，旧 spec 直接 fill/blur | 单 spec 隔离 2 failed / 2 passed，同 L3 失败集；**2/2 复现** |
| `document-draft-conflicts.spec.ts:118` | `locator.fill` 30s 超时，等待 `getByLabel('单据备注（选填）')`；spec:121 | **测试漂移（P15-C 折叠）**，同上 | 同上 |
| `custom-field-search.spec.ts:120` | `route.fulfill: Route is already handled!`（spec 自身 `overrideStatus`），随后 `openAdvancedFilters` click test ended | **测试/共享状态（route 双重处理竞态）** | `-g "P2-5"` 三用例 repeat5 **15/15 passed（失败用例 5/5，未复现）**；登记 **FL-25** |
| `list-ux-a-resize.spec.ts:50` inbound | `expect(longtasks).toEqual([])` 实得 1 个 `longtask` **52 ms** | **环境/性能（既有 FL-09）** | 单 spec repeat5：10 例中 4 failed / 6 passed；inbound **1/5 通过** |
| `list-ux-a-resize.spec.ts:50` outbound | 同上 **53 ms** | **环境/性能（FL-09 同族）** | 同上：outbound **5/5 通过（未复现）** |
| `retry-numbering.spec.ts:40` | 第 2 行 `fill('SRC-ERP-A')` 后 30s 等不到下拉选项；快照第 2 行 combobox 为空、无 listbox，第 1 行仍 active | **测试/时序（新增行后立即 fill 的重渲染/下拉打开竞争；1/5 通过，未发现产品丢值证据）** | 单 spec repeat5 **4 failed / 1 passed（复现 4/5）**；登记 **FL-24** |

隔离命令与日志：`isolate-collapse-drift.log`（3 failed / 2 passed）、`isolate-retry-numbering-repeat5.log`（4/1）、`isolate-custom-field-search-repeat5.log`（15/15）、`isolate-list-ux-repeat5.log`（4/6）。失败附件冻结在 `.local/evidence/p15/l3/artifacts/`（trace / error-context / 截图 / report.json / e2e-api.log）。

**归因与结论**　无 P15 产品侧确定性失败、无不可归因项。**L3 未通过**：主套件 601/608，其中 3 条为 P15-C 折叠导致的确定性测试漂移（待 t23 测试同步后落新 SHA）、2 条为既有 FL-09（52/53 ms，保持 OPEN、不改 50 ms 阈值）、2 条为隔离未复现/低复现率抖动（FL-25 0/5、FL-24 4/5，保持 OPEN）。同 SHA 不重跑完整 L3、不碰绿、不合并、不 push；修复落新 SHA 后执行第 2 次（最后一次）完整 L3。

## P15 入出库 v4 · L3 R2（2026-12-13，`ce249fa8`；主套件仅余既有 FL-09，用户例外接受）

分支 `codex/p15-inbound-outbound-v4`，SHA `ce249fa8`（`test(e2e): stabilize P15 L3 drift and FL-24/FL-25 timing/route races`，上一提交 `77c13383`）；L3 开始时与结束时 `git status --short` 为空；`retries=0`、`workers=1`、独立临时库；主套件与目录套件由 `npm run test:e2e` 分别执行、分别记录、分别判定；同 SHA 只跑这一次，未重跑碰绿。

| 项 | 命令 | 结果 | exit | 用时 |
|---|---|---|---:|---:|
| 完整单测 | `npm run test` | **1057 tests / 1057 passed / 0 failed / 0 skipped / 0 todo** | 0 | 3978.6s（66.3m） |
| 完整 E2E 主套件 | `npm run test:e2e` | **606 passed / 2 failed / 0 skipped / 0 flaky** | 1 | 4443.0s（74.1m） |
| 完整 E2E 目录套件 | 同上 | **22 passed / 0 failed / 0 skipped / 0 flaky** | 0 | 396.4s（6.6m） |
| 合计 | — | 主套件仅剩既有 FL-09 → **L3 非全绿（不算通过）** | 总退出码 1 | 4839.9s |

**与 R1（`77c13383`）对比**：主套件 601/608 → **606/608**，t23/t24 修复的 5 条测试侧失败全部转绿——`business-date.spec.ts:18` ✓ 10.1s、`document-draft-conflicts.spec.ts:11/:118` ✓ 4/4、`custom-field-search.spec.ts:120` ✓ 15.6s（FL-25 未复现）、`retry-numbering.spec.ts:60` ✓ 12.0s（FL-24 未复现）。无新增产品/确定性/测试侧失败，无不可归因项。

仅剩 2 条失败（均为既有 FL-09 同族，环境/性能）：

| 用例 | 实测 | 归类 | 处置 |
|---|---|---|---|
| `list-ux-a-resize.spec.ts:50` inbound | 拖拽预览期 1 个 `longtask` **58 ms**（断言 >50 ms 即失败） | **环境/性能（既有 FL-09，OPEN）** | 记原始数字，不写全绿、不改 50 ms 阈值、不删断言；交用户决定例外 |
| `list-ux-a-resize.spec.ts:50` outbound | 同上 **61 ms** | **环境/性能（FL-09 同族，OPEN）** | 同上 |

证据：`.local/evidence/p15/l3-r2/`（`l3-record-r2.md`、`npm-test.log`、`npm-e2e.log`、`artifacts/`：`report.json`、`e2e-api.log`、`suites/main.log`、`suites/catalog.log`、2 条 FL-09 失败用例 trace/error-context/截图；均不进 Git）。主套件 JSON 统计 `expected 606 / unexpected 2 / flaky 0`。

**归因与结论**　**L3 非全绿，仅既有 FL-09，不算通过**；单测 1057/1057、目录 22/22 通过，主套件 606/608。同 SHA 不重跑、不碰绿、不改代码与测试；**FL-09 保持 OPEN、不关闭、不改 50 ms 阈值**。

**用户决定（2026-12-13）**　用户明确选择：按既有 **FL-09 环境/性能例外**接受上述原始数字，**批准以 FL-09 例外合并并 push**，并**另开 FL-09 降噪批（P16）**。已合并 master **`a6abaa89`**（parents `a5b5cd78` + `ce249fa8`），origin/master 同步；**例外接受 ≠ FL-09 关闭**；FL-24 / FL-25 按关闭标准记「**已关闭（测试侧）**」。记录见 `DECISION_LOG` P15-12 / P15-13。

## P18 报表分析组改版（REPORTS-v2）· 组级 L3 R1/R2（2026-12-14～15）

分支 `codex/p18-reports`；基线 `master d0626ed2`；R1 SHA `fb7ed649`；测试修复 SHA `03f910fe`；R2 通过后经用户批准 `--no-ff` 合并 master `2a73e1b2`（merge tree 与 `03f910fe` 相同）并 push `origin/master`（`d0626ed2`→`2a73e1b2`）。`retries=0`、`workers=1`、独立临时库；主套件与目录套件由 `npm run test:e2e` 分别执行、分别记录、分别判定；L3 运行前后工作区 CLEAN。

### R1 @ `fb7ed649`（未通过；7 主 + 2 目录失败，无已证实 P18 产品缺陷）

| 项 | 命令/范围 | 结果 | exit | 用时 | 证据（`.local/evidence/p18-l3/`） |
|---|---|---|---:|---:|---|
| 完整单测 | `npm run test` | tests 1101 / pass 1101 / fail 0 / skipped 0 | 0 | 71m02s | `unit-test.log` |
| 完整 E2E 主套件 | `npm run test:e2e` | passed 649 / failed 7 / 0 flaky（共 656） | 1 | 86m53s | `e2e-artifacts/report.json`、`suites/main.log` |
| 完整 E2E 目录套件 | 同上 | passed 20 / failed 2（共 22） | 1 | 8m37s | `e2e-artifacts/suites/catalog.json`、`catalog.log` |
| E2E 总入口 | `npm run test:e2e` | 失败（主+目录） | 1 | 95m31s | `e2e-full.log` |

失败与隔离（冻结证据；隔离为同 SHA、同机、同数据集口径，仅诊断）：

| # | 用例 | 实测/断言 | 归类 | 隔离（通过数） |
|---|---|---|---|---|
| M1 | `b6i4-resize-performance.spec.ts:27` inbound | longtask >50ms（26 个 51–121ms） | 环境/性能阈值（FL-20，OPEN） | **0/5** 通过 |
| M2 | `b6i4-resize-performance.spec.ts:27` outbound | longtask >50ms（26 个 51–98ms） | 环境/性能阈值（FL-20，OPEN） | **2/5** 通过 |
| M3 | `inbound-list-chips.spec.ts:51` | 5s 内未找到「查询结果 · 119 条」；trace DOM/截图已为 119 条（加载晚于 5s） | 环境/测试等待过紧（新候选） | **3/3** 通过 |
| M4 | `list-ux-a-resize.spec.ts:50` inbound | longtask 61ms | 环境/性能阈值（FL-09，OPEN） | **1/5** 通过 |
| M5 | `list-ux-a-resize.spec.ts:50` outbound | longtask 88ms | 环境/性能阈值（FL-09，OPEN） | **2/5** 通过 |
| M6 | `list-ux-a-selection.spec.ts:146` B7d outbound | 双击被识别为两次单击，`changes.filter(v=>'false')` 得 `["false"]` | 测试/环境时序（B7d 复现，按规则重开/不关闭） | **2/5** 通过 |
| M7 | `reports-ledger.spec.ts:124` P9-2 | 30s timeout：等 `layer=bucket` 请求未发出；antd Select 选项点击竞态 | 测试交互竞态（新候选） | **2/3** 通过 |
| C1 | `catalog-abandon.spec.ts:40` | 用例体通过；`catalogDb` teardown 超 60s | 测试（既有 catalog teardown 族） | teardown 超时复现 **1/2**（1 通过 1 失败） |
| C2 | `catalog-handoff.spec.ts:22` | 用例体通过；`catalogDb` teardown 超 60s | 测试（同族） | **2/2** 通过 |

- 失败附件冻结在 `.local/evidence/p18-l3/`（`e2e-artifacts/report.json`、`suites/main.log`/`catalog.log`/`catalog.json`/`summary.json`、`e2e-artifacts/main/` 7 个失败目录、`catalog-test-results/` 2 个失败目录、`e2e-api.log`、失败原文 `main-failure-errors.txt`）；隔离日志 `isolate-*.log/json`。
- R1 结论：**L3 未通过**（主/目录分别判定、不相互抵销）；失败均为测试/环境（FL-09/FL-20 既有 OPEN、B7d 复现、M3/M7 测试时序、catalog teardown 既有族），**无已证实 P18 产品缺陷**。同 SHA 未重跑完整 L3、未用 retries 碰绿。

### 测试修复 `03f910fe`（仅 4 个 `tests/e2e/` 文件）

- `03f910fe test(p18): stabilize e2e selector/wait races and catalog teardown`（父 `fb7ed649`）仅改：`tests/e2e/reports-ledger.spec.ts`（P9-2 选择器/上下文）、`tests/e2e/inbound-list-chips.spec.ts`（结果条等待）、`tests/e2e/list-ux-a-selection.spec.ts`（B7d 双击交互）、`tests/e2e/catalog-helpers.ts`（`catalogDb` teardown 关闭连接/预算）；`git diff --stat fb7ed649..HEAD` 为 4 文件 +74/−27；产品/API/docs 零改动；未删断言、未放宽阈值、未加 retries。R1 的 4 类修复项在 R2 全部通过。

### R2 @ `03f910fe`（通过；未使用 FL-09/FL-20 例外）

| 项 | 命令 | 结果 | exit | 用时 | 证据（`.local/evidence/p18-l3b/`） |
|---|---|---|---:|---:|---|
| 完整单测 | `npm run test` | **tests 1101 / pass 1101 / fail 0 / skipped 0 / todo 0** | 0 | 60m50s | `unit-test.log`、`.start/.end/.exit/.sha` |
| 完整 E2E 主套件 | `npm run test:e2e` | **passed 656 / failed 0 / skipped 0 / flaky 0（共 656）** | 0 | 74m10s | `e2e-artifacts/report.json`、`suites/main.log` |
| 完整 E2E 目录套件 | 同上（主/目录分别） | **passed 22 / failed 0 / skipped 0 / flaky 0（共 22）** | 0 | 6m19s | `e2e-artifacts/suites/catalog.json`、`catalog.log` |
| 总入口 | `npm run test:e2e` | 通过（主 656/656 + 目录 22/22） | 0 | 80m30s | `e2e-full.log`、`suites/summary.json` |

- **R2 结论：L3 通过（PASS）**——完整单测 1101/1101、完整 E2E 主 656/656 + 目录 22/22，全部 exit 0；`retries=0`、`workers=1`、独立临时库，无失败/无 flaky/无重试；**本轮无失败，未使用“FL-09/FL-20 已接受例外”条款**。
- 与 R1 对比：主 649/656 → 656/656，目录 20/22 → 22/22；R1 四类测试修复全部通过；R1 中表现为 FL-09/FL-20 的 b6i4/list-ux-a 本轮也通过（`ok 50/51`、`ok 212/213`），且未改这些 spec 及其产品路径。证据 `.local/evidence/p18-l3b/`，台账 `.local/p18-l3b-ledger.md`。

### FL 状态与处置（与 L3 结论分离）

- **FL-09（`list-ux-a-resize.spec.ts:50`）/ FL-20（`b6i4-resize-performance.spec.ts:27`）：保持 OPEN**。R1 失败且隔离复现（b6i4 0/5、2/5；list-ux-a 1/5、2/5 通过）；R2 本轮未复现（相关 4 条均通过），但按规则**不因一次全量通过关闭**，不改 50 ms 阈值、不删断言、不写“已解决”。是否做同机 master 基线/降噪批由 lead/用户决定。
- **B7d（`list-ux-a-selection.spec.ts` 双击选中竞态）**：R1 复现 2/5 通过（按既有规则重开/不关闭）；`03f910fe` 已改其 spec，R2 通过（`ok 217`）；**不因一次通过关闭**，按规则留 OPEN/观察，后续按关闭标准（首跑/重试/隔离/repeat5/证据）处理。
- **新候选 M3（`inbound-list-chips.spec.ts:51` 结果条 5s 等待）与 M7（`reports-ledger.spec.ts:124` P9-2 antd Select 选择器竞态）**：R1 失败、隔离 M3 3/3、M7 2/3；`03f910fe` 已修其等待/选择器，R2 通过；**不因一次通过关闭**；按规则登记为候选观察项，是否分配 FL 编号/关闭由 lead 按台账决定。
- **catalog teardown 族（`catalogDb` 60s 超时）**：R1 `catalog-abandon:40` 复现 1/2、`catalog-handoff:22` 2/2 通过；`03f910fe` 已修 `catalog-helpers.ts`，R2 22/22 通过；**不因一次通过关闭**，保留既有环境/测试观察。
- **R1 失败证据保留**（不覆盖）：`.local/evidence/p18-l3/e2e-artifacts/`、`catalog-test-results/`、`isolate-*.log/json`；R2 无失败证据；台账 `.local/p18-l3-ledger.md`、`.local/p18-l3b-ledger.md`。

### 合并、推送与预览

- 用户明确批准后，已 `--no-ff` 合并 `codex/p18-reports@03f910fe` 到 master：`d0626ed2` → **`2a73e1b2`**（完整 SHA `2a73e1b24c38b141099aa498908a336710ea870f`；merge tree=`03f910fe`）；已 push `origin/master`（`d0626ed2`→`2a73e1b2`）。
- 主预览：由 lead 在 docs 收口后按 master 重建（代码树 `2a73e1b2`=`03f910fe`；API 4311 / Web 5174）；是否已完成及实际 PID/head 以 lead 最终确认为准（本台账不写不存在的 PID/head）。
- 三个结论分离：**L3 通过（R2）**、**FL-09/FL-20 等保持 OPEN（未关闭）**、**合并授权来自用户明确批准（不来自 L3 绿）**。

## P20 P18/P19 二次专项整改 · Wave 7（2026-12-16；L2/独立复验，非组级 L3）

分支 `codex/p20-p18p19-rectification`；基线 `master@73dd6d86`；Wave 7 起点 `93051dbe`；最终 HEAD `182ae22b`（仅测试提交；产品字节/dist = `2a94d89b9d24cfe3188347094501dfc12bf60ef3ac60824016282f3c088fd720`，163 files / 8,117,897 bytes）。**P20 单独组级 L3 未执行（P20-33 延后至组合候选）；Wave 7 仅执行定向 L2（`retries=0`、`workers=1`、独立临时库）与 T9/T8 独立复验**；主套件/目录套件未运行。本段登记 Wave 7 过程中实际出现的失败与关闭情况（均为测试侧），历史行不改。**2026-12-17 用户调整（P21-20）：原 P20-33 组合范围调整为 P20+P21；P20 未执行 L3 与 P21 L3 在 P21 最终候选合并执行；资料与配置组/系统管理组未纳入；P20 单独 L3 仍未执行；P20/P21 均未验收。**

| ID | 用例 | 现象 | 归类 | 首跑 | 重试 | 隔离 | repeat5 | 证据 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| T113-F-01（非新增 FL 编号；W6 T7 t113 唯一失败） | `tests/e2e/reports-ledger.spec.ts:159`「P9-2 库存流水：层筛选与分页/排序写 URL，旧页面不支持的条件下拉时提示并丢弃」 | Wave 6 T7 L2 t113 唯一失败：点击层选项 `件重桶层` 时下拉仍带 `ant-slide-up-appear/enter` 入场动画类；选项只获 `active` 无 `selected`，`全部层` 仍 selected；无 `layer=bucket` 请求、URL 未变。旧等待只等可见/option visible，未等动画结束 | **测试/时序（flaky；测试侧，非产品/API 回归）** | 失败 ×1（Wave 6 T7 L2 t113，`retries=0`） | 未用（L2/L3 `retries=0`，无重试刷绿） | T5 t115 同字节单跑 1/1 通过；`--repeat-each=5` **3 passed / 2 failed**（-repeat3/-repeat4 复现） | **3/5 通过（2/5 失败）** | `.local/evidence/p20-wave6/t5/t113-f01-isolation.md`（隔离/失败 trace）；Wave 7 T5 `t5/t113-f01-fix.md`、`t5/run1.log`、`t5/repeat10.log`、`t5/preflight.log`；T8 `t8/review-t1.md`；T7 `t7/l2.md` §4、`t7/e2e-main.log` | **已关闭（测试侧，2026-12-16）**：T5 `d6b0ae3d` 仅 `reports-ledger.spec.ts` 增加等待 antd 下拉入场动画真正结束（`expect.poll` + `getAnimations`，+15 行；无 sleep/force/retries）；修复后 `-g "层筛选与分页"` 单次 **1/1**、`--repeat-each=10` **10/10**；T7 L2 新字节 `reports-ledger` 首跑 **5/5**（含 `:159`，12.0s，`retries=0`）；T8 review-t1 pass；五列/证据齐备 |
| T7-L2-F01（W7 T7 L2 finding；非 FL 编号） | `tests/e2e/stock-movements.spec.ts:85`「翻页、筛选与刷新清空 Peek 缓存，失败可重试且不显示空态」 | T7 t17 L2 @ `5948a772` 首跑唯一失败：`:105 chooseProduct` → `:150 locator.click` 等待 `list-filters` 下 `getByLabel('商品', {exact:true})` 30s 超时；V03 已将商品单选移入「高级筛选」抽屉，主行仅隐藏 `productCode`，页面合理无该控件；页面快照证明为 P20 库存查询页且前置步骤已通过 | **测试（测试漂移；确定性，非产品/环境/共享状态）** | 失败 ×1（T7 L2 t17：20 spec/168 用例 **167 passed / 1 failed / 0 flaky / 0 skipped**，`retries=0`） | 未用（L2 `retries=0`） | 单 spec **1 passed / 1 failed**；单用例 `:85` **0 passed / 1 failed**；`--repeat-each=5` **0 passed / 5 failed**（确定性同栈） | **0/5 通过（5/5 失败）** | `.local/evidence/p20-wave7/t7/failures/`（trace/error-context/test-failed png/report.json/e2e-api.log）、`t7/iso-spec.log`、`t7/iso-test.log`、`t7/iso-repeat5.log`、`t7/iso-repeat5-report.json`；修复与复验 `t6r/t7-l2-f01-fix.md`、`t7/l2-addendum.md`、`t8/review-t24.md`、`t7/t25-stock-movements-first.log`、`t7/t25-stock-movements-repeat3.log` | **已关闭（测试侧，2026-12-16）**：t24 仅 `stock-movements.spec.ts` `chooseProduct`（+10/−3）改走 V03 高级筛选抽屉（打开→选商品→断言已选→等 `/web/lists/stock`→应用→抽屉关闭）；用例正文/断言未改；captain 提交 `182ae22b`；T8 review-t24 pass；T7 t25 新字节 `stock-movements` 首跑 **2/2**（`:130 role=img reload` 执行）、`--repeat-each=3` **6/6**、preflight exit 0；产品字节/dist 未变（`2a94d89b`）；T7 L2 复验 PASS；其余 19 spec 167/167 因产品字节相同复用；五列/证据齐备 |

- **Wave 7 其他运行无新增 flaky**：T7 L2 t17 首跑除 T7-L2-F01 外 19 spec 167/167 全过（0 flaky/0 skipped）；T7 t25 复验首跑 2/2 与 repeat3 6/6 无失败；T9 独立复验未跑 E2E（视觉/量测/探针）；T8 仅只读/评审，未跑 E2E；无其他未冻结/未分类失败。Wave 7 未跑完整 `npm run test`/完整 `npm run test:e2e`/目录套件/L3。
- **与 L3 结论分离**：上述两项均为测试侧关闭，不构成 P20 组级 L3 通过；P20 单独 L3 未执行（P20-33 延后组合候选）；合并/推送/预览仍需用户明确批准。台账汇总见 `.local/p20-test-ledger.md`（不进 Git）。

## P21 入出库柜号功能优化（2026-12-17；实现/独立验证/评审/视觉完成；L2/T9/T8 已记录；L3 R1 已执行未通过（`d2c3340b`）；修复 `36f7483b`；L3 R2 待新候选）

分支 `codex/p21-container-number`（起点 P20 冻结 `47ca3862`；最终 HEAD `48397fd8`，产品/测试字节 `a557b326`）；最终 dist 163 files / 8,135,149 bytes / index `1a39dfbd…` / 聚合 `15dc8c88…`。**L3 未执行**（按 P21-20 在 P20+P21 组合候选执行；用户 2026-12-17 已提前授权直接跑）；T7 L2（t34）无失败/无 flaky/无重试（preflight/build exit 0；Web 112/112；API 152/152；E2E 43 spec/209 tests 首跑、`retries=0`、`workers=1`；`p21-container-w2` 11/11；`inbound-list-toolbar` 3/3）。本段只登记 P21 期间出现的测试失败与测试侧修复（含非 FL 项）；历史行不改；无新增 FL 编号。

| ID | 用例 | 现象 | 归类 | 首跑 | 重试 | 隔离 | repeat5 | 证据 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| FL-05（P21 复发与关闭；历史行见 §2） | `inbound-list-toolbar.spec.ts` 目标用例（line 52–53 Escape 后视图菜单未关闭） | 修复前确定性失败：单跑 1/1 failed（line 53，Expected 0 / Received 1）；T3 W2 定向批次 34 passed / 1 failed（不计通过）；T7 t26 归因 = P20 a11y 钩子关闭动画拦截 Escape + helper 未等弹层隐藏；非 P21 柜号/车号回归 | **测试（时序）+ 既有 P20 产品 a11y 边界** | 失败 ×1（T7 t26 单跑 1 failed/1，exit 1；`t7/fl05/repro-single.log`） | 未用（`retries=0`） | 单跑 1/1 failed；`--repeat-each=5` **0/5 通过（5/5 failed）**（修复前） | 修复前 0/5；修复后 **5/5** | `t7/fl05/`（trace/截图/error-context/report.json）、`t7/fl05-after/inbound-list-toolbar-full.log`（3/3）、`t7/fl05-after/inbound-list-toolbar-repeat5.log`（5/5）、`t7/l2/e2e-batch-a.log`（3/3） | **已关闭（2026-12-17，P21 期间，产品修复 `e61a92e7` T6R t31 + T7 t33 整 spec 3/3/repeat5 5/5 + T7 L2 首跑 3/3；五列齐备；历史行保留）** |
| T3-W2-E2E-FIRST（新 spec 调试；非 FL） | `p21-container-w2.spec.ts` 新写用例（首轮第 4 个用例） | 首轮 **1 failed / 3 passed**：`getByTestId('trip-vehicle-dialog')` 在 antd Modal 根节点为 hidden；修正为 `role` 定位后该用例 1 passed，最终 5 passed（后扩至 9 → 11） | **测试（新断言写法）** | 失败 ×1（T3 t17 首轮 1 failed/3 passed，exit 1） | 未用 | 修正断言后单用例 1/1 passed | 未跑（确定性断言错误已修正，非 flaky） | `t3/e2e-p21-w2.log`、`t3/e2e-p21-w2-retry.log`、`t3/e2e-p21-w2-final.log`；T8 review-t17 §3.8/T25-F-04 | **已关闭（测试侧，T3 t17；非产品缺陷、非重试刷绿；报告计数已更正；后续 t28 中间调试 5 passed/3 failed 属修复轮调试并已保留/说明）** |
| P21-T3-DRIFT-inbound-detail-c（非 FL） | `inbound-detail-c.spec.ts` U06 | P21 W1 后空柜号在「单据信息」按规格定向显示 `—`，旧断言「首屏可见未记录」失效（测试漂移） | **测试（规格变更后的测试漂移）** | 失败 ×1（T3 t35 修复前定向；旧断言失效） | 未用 | 修复测试：先断言柜号 `—`、展开全部断言其他缺失字段仍「未记录」、收起后保留原 3 列高度量测；产品未改 | 48 passed 定向批次含该 spec 通过 | `t3/e2e-visual-fix-regression-final.log`、`t3/visual-fix.md` §3；T8 review-t35 §4.5 | **已关闭（测试侧，T3 t35；未删/放宽业务断言）** |
| 其他（非新增） | `stock-movements` 等 | 属 P20 已登记（T7-L2-F01 已关闭）；P21 期间无新增确定性/产品失败 | — | — | — | — | — | 见 P20 段 | 不改历史 |

- **P21 失败/测试侧修复登记小结**：①FL-05（P21 复发，产品 a11y 修复 `e61a92e7` + T7 t33/L2；见 §2 行与上表）已关闭；②T3 首轮新 spec 断言调试（1 failed/3 passed）为测试侧并已修正；③`inbound-detail-c` U06 为 P21 W1 规格变更引起的测试漂移（测试侧，T3 t35 修复）；④`stock-movements` 属 P20 已登记/关闭，非 P21 新增；⑤T9 审计脚本首跑失败（`.ant-drawer-content` 选择器、漏 import）为审计脚本问题，重跑成功，非产品/非 FL（`t9/visual-audit.md` §7.10）；⑥T7 L2 与 T9 t37 均无失败需冻结/分类/缩小复现；无新增 flaky、无重试刷绿。T7-T33-O1（outbound 保存视图菜单 Esc 后焦点回触发偶发）为 low 观察（既有 DocumentViewMenu 竞态），非新增 FL、不阻断。
- **L3 与台账**：P21 L3 R1 已在 P20+P21 组合候选 `d2c3340b` 执行并**未通过**（详见下段与 `.local/evidence/p21/t10/l3-result.md`）；修复 `36f7483b` 后 T7 t51 定向 pass（五项定向关闭），**完整 L3 R2 待新候选**；结果只落 `.local/p21-test-ledger.md` 与用户报告；**L3 通过 ≠ FL 关闭 ≠ 可合并**；合并/推送/预览需用户明确批准。P21 台账见 `.local/p21-test-ledger.md`（不进 Git）。

### P21 L3 R1（2026-12-17，`d2c3340b`；未通过；修复 `36f7483b`）

- 候选：`codex/p20-p21-candidate` / `d2c3340b`（工作区干净；dist 163/8,135,149/`1a39dfbd…`/`15dc8c88…`）。**完整 `npm run test`：1149 tests / 1147 pass / 2 fail / exit 1（4097.4s）**；**完整 `npm run test:e2e -- --retries=0 --workers=1`：主 711 pass/6 fail（exit 1）+ 目录 22 pass/0 fail（exit 0）、总 exit 1（5497.8s，flaky 0）**。同 SHA 不重跑；证据 `.local/evidence/p21-l3/r1/`（详情/分类/隔离日志/失败 artifacts）、`.local/evidence/p21/t10/l3-result.md`。
- **8 失败**：确定性 **5 项（6 条失败：U1、U2、E1+E2（两个宽度）、E3、E6）** 为测试漂移/产品回归，已修复、**不登记为 FL**；既有 FL 族 **2 项（FL-09、FL-20，各 1 条失败）** 保持 OPEN。

| ID | 用例 | 现象 | 归类 | 首跑 | 重试 | 隔离 | repeat5 | 证据 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| P21-R1-U1 | `apps/api/tests/report-interactions.test.ts:123` | monthRange 断言期望 2026-01-10、实得 2026-01-01 | **测试（P20 测试漂移；非产品）** | 失败 ×1（L3 R1 完整 test；exit 1） | 未用 | 整文件 4/5；单用例 0/5 | 单用例 0/5 | `.local/evidence/p21-l3/r1/`（npm-test-failures.txt、isolation/）；P20 Wave2 `f09560fa` 改整月、单测停在 Wave1 `18c22ca5` | **已修复（测试侧，36f7483b；T2 t44；T8 review-t44 pass；T7 t51 API 5/5；不登记为 FL）** |
| P21-R1-U2 | `scripts/e2e-impact/map.test.ts:9` | 未显式引用 `p21-container-w2.spec.ts` | **测试（P21 测试配置遗漏）** | 失败 ×1（L3 R1 完整 test；exit 1） | 未用 | 整文件 13/14；单用例 0/5 | 单用例 0/5 | 同上；`tests/e2e/` 前缀 all 不满足显式引用要求 | **已修复（测试侧，36f7483b；T3 t45；`impact-map` 显式加入 p21 spec；T8 review-t45 pass；T7 t51 map 14/14；不登记为 FL）** |
| P21-R1-E1+E2 | `app-header.spec.ts:114`（1280/1440） | 共享 helper 入库摘要期望 4 项、实得 5 项 | **测试（P21 测试漂移）** | 失败 ×2（L3 R1 主套件） | 未用 | 两宽度 ×5 = 0/10 | 0/10 | `r1/isolation/app-header-repeat5.log`；`header-detail-geometry.ts:43` 未随 P21 新增「柜号」摘要项更新 | **已修复（测试侧，36f7483b；T3 t45 入库 4→5/出库仍 3；T8 review-t45 pass；T7 t51 app-header 7/7；不登记为 FL）** |
| P21-R1-E3 | `b6b-preferences.spec.ts:73`（`action` 位置） | 新上下文列序 `… deliveryAddress, action, status, postingState` vs 原页 `… status, postingState, action` | **产品（P21 回归：`mergeColumns` `autoAddOrders` 对未持久化 `action` 插到默认前驱后）** | 失败 ×1（L3 R1 主套件） | 未用 | 0/5 | 0/5 | `r1/b6b-column-repro.mts`（candidate action.order=18 vs legacy 21）；轨迹 PUT 保存 19 个 listFields 键不含 action | **已修复（产品，36f7483b；T6R t42 仅对缺省 order 的 `containerNo` 按默认前驱插入；其他缺省列 legacy；T8 review-t42 pass；T7 t51 b6b 3/3 + Web 116/116；不登记为 FL）** |
| P21-R1-E6 | `report-interactions.spec.ts:71` | `goBack()` 后仍在 `/reports/details` | **产品（P20 回归：`useReportState` 挂载归一化 `{movement:''}` 经 `change`→`setSearch` push 历史项）** | 失败 ×1（L3 R1 主套件） | 未用 | 0/5 | 0/5 | `r1/report-interactions-repro.mts`（patch `{movement:''}`）；P20 Wave2 `f09560fa` 新增 `use-report-state` | **已修复（产品，36f7483b；T5 t43 归一化写回改 `setSearch(...,{replace:true})`；T8 review-t43 pass；T7 t51 report-interactions 3/3 + 报表 47/47；不登记为 FL）** |
| FL-09 | `list-ux-a-resize.spec.ts:104` inbound/outbound 长任务 | R1 主套件 2 条（55/54ms）；T7 t51：首跑 0/2（52ms）、repeat5 2/10（52–62ms；inbound 0/5、outbound 2/5） | **环境/性能阈值（既有 FL-09；OPEN）** | 失败 ×2（L3 R1 主套件；T7 t51 首跑 0/2） | 未用（`retries=0`） | 2/10（repeat5）；首跑 0/2 | 2/10（inbound 0/5、outbound 2/5） | `r1/isolation/list-ux-a-resize-repeat5.log`；`t7/r1fix/`（e2e-fl.log、e2e-fl-listux-repeat5.log、failures/run1-list-ux、run2-listux-repeat5*）；`r1/e2e-main-artifacts/` | **保持 OPEN；未关闭；用户例外须针对 P20+P21 组合候选明确批准（不自动沿用）** |
| FL-20 | `b6i4-resize-performance.spec.ts:27` 长任务 | R1 主套件 1 条 inbound 55ms；T7 t51：首跑 2/2 + repeat5 10/10（合计 12/12）未复现 | **环境/性能阈值（既有 FL-20；OPEN）** | 失败 ×1（L3 R1 主套件；T7 首跑 2/2 通过） | 未用（`retries=0`） | 5/5 通过（T7 repeat5；合计 12/12） | 10/10（T7） | `r1/isolation/b6i4-resize-performance-repeat5.log`（5/5）；`t7/r1fix/e2e-fl-b6i4-repeat5.log`；`r1/e2e-main-artifacts/` | **保持 OPEN、不关闭；用户例外须针对组合候选明确批准**；**P23 合并候选第 3 次完整 L3 R3（`00806e2e`，docs-only，t51）复发**：`b6i4-resize-performance.spec.ts:27` inbound 长任务 **70ms**>50ms；隔离 `--repeat-each=5` **0/5 通过**（5/5 复现）；环境/性能阈值（同族 FL-09）；P23 未改该 spec/拖拽路径/`components/**`；**FL-20 保持 OPEN**；**用户 2026-12-18 批准 P23 本次例外：不关闭、不写全绿、仅本次、不自动延伸**；证据 `.local/evidence/p23/t7/final-l3-r3/`（`failures-main/`、`isolation-main/`）；不改 50ms 阈值 |

- **其他**：FL-05 保持关闭（`e61a92e7` + T7 t33/L2；本轮未复发）；无新增 FL 编号；用户例外未批（FL 保持 OPEN；不自动沿用旧例外）；确定性 5 项按治理走修复+新 SHA 完整 L3 R2（不登记为 FL、不关闭任何 FL）；修复提交 `36f7483b` 已由 T7 t51 定向复验 pass（五项定向关闭），**完整 L3 R2 待新候选**。

## P22 系统管理 B + 侧边导航 + 库存查询内边距（2026-12-17；实现/独立验证/评审/视觉完成（T2/T3/T6R/T7/T8/T9；候选 `92ef9132`）；G-1 closed、principle gap 0；**P22 组级 L3 暂缓（用户 17:35：与 P23 合并候选一起执行；P22 单独 L3 未执行）**）

分支 `codex/p22-system-nav-shell`（起点 `master f3d41f3f`；`71fc6ca8` docs → `81a61011` 实现 → `78922e50` L2 修复 → `92ef9132` G-1 弹窗修复；相对基线 83 文件，40/15/23/7，迁移 122/61/最新 061 无新迁移；dist `92ef9132` 163 文件/8,156,391 字节/聚合 `88be19be…`）。**P22 组级 L3 暂缓：按用户 2026-12-17 17:35 新指示，与 P23「资料与配置组专项整改」一起在合并候选上执行；P22 单独 L3 未执行**（届时完整 L3：`retries=0`、`workers=1`、独立临时库；结果只落 `.local/p22-test-ledger.md`、证据目录与用户报告；合并/推送/预览/迁移另行批准）。本段登记 P22 期间实际失败/冻结/分类与测试侧修复（含非 FL 项）；**无新增 FL 编号；未使用 FL 例外；不使用 retries 刷绿**；历史行不改。证据在 `.local/evidence/p22/`（不进 Git），汇总见 `.local/p22-test-ledger.md`。

| ID | 用例 | 现象 | 归类 | 首跑 | 重试 | 隔离 | repeat5 | 证据 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| T7-L2-R1-F-PROD-01（非 FL 编号；产品） | `shell-p12:232`、`sidebar-ia:260/348`、`sidebar-table-layout:58`×2 | 导航滚动提示永不渲染：实现/测试使用不存在的 `.ant-pro-sider-scroll`，ProLayout 3.1.15-9 真实滚动容器为 `.ant-pro-sider-menu` 父级无类名 `div`（`proSiderScrollExists=false`）；实际滚动与固定 footer 正常，缺的是新滚动可发现性提示 | **产品（F-PROD-01）** | 失败 ×5（T7 t14 L2 首跑：134 tests → 123 passed / 11 failed / 0 flaky，`retries=0`） | 未用（`retries=0`） | `sidebar-ia:348` 单用例 `--repeat-each=5` **0/5 通过**（5/5 失败） | 0/5 | `t7/l2.md` §4.1、`t7/failures/`（trace/error-context/screenshot + report/API 日志）、`t7/isolation.log`/`isolation-report.json`、`t7/dom-sider.json`；修复 `t6r/l2-fixes.md`、`t8/review-t16.md`、`t7/l2-r2.md` §3.1 | **已关闭（产品修复 T6R t16 `78922e50`：`menuScrollerFor` 动态找真实 overflowY auto/scroll 容器 + 3 spec 滚动区改真实容器；T8 t16 review pass；T7 t20 `sidebar-ia` 8/8、`shell-p12` 6/6、`sidebar-table-layout` 2/2、总 134/134；不登记为 FL）** |
| T7-L2-R1-F-PROD-02（非 FL 编号；产品） | `period-close` 5 用例（首跑被 F-TEST-01 按钮定位挡住）；独立探针 `debug-period.mts` | 会计期间页 1440/1280 整页横向溢出：`.period-detail` 隐式 grid 轨道被 5 表 min-content≈1050 撑开，页面 `scrollWidth` 1578/1546 | **产品（F-PROD-02）** | 首跑直接失败 0（被 F-TEST-01 挡住）；探针稳定复现；`period-close` 修选择器后会命中 | 未用 | `debug-period.mts` 两次稳定复现 1578/1546 | 未跑（确定性由探针复现） | `t7/l2.md` §4.2、`t7/debug-period.log`、`t7/measure.json`；修复 `t3/l2-fixes.md`、`t8/review-t17.md`、`t7/l2-r2.md` §3.2 | **已关闭（产品修复 T3 t17 `78922e50`：`.period-workspace`/`.period-detail`/内部包装逐层 min-width:0 + 表内 `overflow-x:auto`；T8 t17 review pass；T7 t20 `period-close` 5/5、5 条 `PERIOD_NO_OVERFLOW` 1440→1440/1280→1280；不登记为 FL）** |
| T7-L2-R1-F-TEST-01（非 FL 编号；测试） | `period-close.spec.ts:52/84/126/163/216` | antd 两字中文按钮可访问名为「关 账」「重 开」，`exact: true` 定位失败（T3 把按钮移到详情头部 primary/danger 后出现） | **测试（选择器漂移）** | 失败 ×5（T7 t14 L2 首跑） | 未用 | `period-close.spec.ts:52` 单用例 `--repeat-each=5` **0/5 通过** | 0/5 | `t7/l2.md` §4.3、`t7/isolation.log`；修复 `t3/l2-fixes.md` §2、`t8/review-t17.md`、`t7/l2-r2.md` §3.3 | **已关闭（测试修复 T3 t17 `78922e50`：`/^关\s*账$/`、`/^重\s*开$/` + `expectNoPageOverflow`；既有断言保留；T7 t20 5/5；不登记为 FL）** |
| T7-L2-R1-F-TEST-02（非 FL 编号；测试） | `sidebar-ia.spec.ts:196`（库存盘点角标） | `filter({ has: stocktakesLink })` 内层定位器含 `aside.ant-layout-sider .ant-menu` 祖先链，`li` 内永不匹配 → 30s 超时 | **测试（定位器）** | 失败 ×1（T7 t14 L2 首跑） | 未用 | `sidebar-ia:196` 单用例 `--repeat-each=5` **0/5 通过**（30.3s/次） | 0/5 | `t7/l2.md` §4.4、`t7/isolation.log`；修复 `t6r/l2-fixes.md` §2、`t8/review-t16.md`、`t7/l2-r2.md` §3.3 | **已关闭（测试修复 T6R t16 `78922e50`：`stocktakesLink.locator('xpath=ancestor::li[1]')` + 等待登录态就绪；角标业务断言保留；T7 t20 `sidebar-ia` 8/8；不登记为 FL）** |
| T6R-t16-R1/R2（非 FL 编号；测试同步） | `sidebar-ia`/`shell-p12`/`sidebar-table-layout` 定向 16 tests | R1 15 passed/1 failed：新增角标断言 `filter({ has: page.locator(...) })` 返回 null → 改 xpath；R2 15 passed/1 failed：`boundingBox()` null，reload 后身份加载触发 `SidebarMenuHost` 重挂载与 `ensureGroupOpen` 点击展开竞态（截图显示「库存」组收起） | **测试（断言写法 + 同步时序）**，非产品功能缺陷 | 失败 ×1（R1）、失败 ×1（R2）；均 `retries=0`/`workers=1` | 未用 | 单用例 `--grep "库存盘点角标" --repeat-each=3` **3/3 passed**（51.3s） | 未跑 repeat5（repeat3 3/3） | `t6r/l2-fixes.md` §3、`t6r/l2-e2e.log`、`t6r/l2-e2e-r2.log`、`t6r/l2-e2e-r1-failure/`、`t6r/l2-e2e-r2-failure/`、`t6r/trace-r2-extract/`、`t6r/debug-badge2.log` | **已关闭（T6R t16 R3 16/16 passed（2.1m，exit 0）；T8 t16 review pass；产品未改；不登记为 FL）** |
| T3-t17-r2（非 FL 编号；环境/并发） | `period-close.spec.ts` 补测（记录 `PERIOD_NO_OVERFLOW` 数值） | T6R 同时在跑 sidebar 定向 E2E，占用 4313 API 与 `.local/e2e-artifacts/e2e-api.log`，Playwright `webServer` 无法启动，exit 1 | **环境/并发**（非产品/测试断言失败） | exit 1（r2，`period-close-e2e-r2.log`，已冻结） | 未用 | 待 T6R 首轮结束、端口空闲后独占复跑 r3 **5/5 passed**，5 条 `PERIOD_NO_OVERFLOW` 1440→1440/1280→1280 | 未跑 | `t3/l2-fixes.md` §3、`t3/period-close-e2e-r2.log`、`t3/period-close-e2e-r3.log` | **已关闭（环境；r1 5/5、r3 5/5；不登记为 FL）** |
| P22-T7-L2-R2（无失败） | 22 spec 定向 | T7 t20 首跑 **134/134 passed、0 failed、0 flaky、exit 0**（18.9m） | — | 0 failed | 未用 | — | — | `t7/l2-r2.md` §2、`t7/r2-e2e-targeted.log`、`r2-e2e-summary.json` | 无需冻结/分类；非 L3 |
| P22-T7-G1（无失败） | `period-close`、`maintenance`、`maintenance-restore`、`system-p12`、`accounts` | T7 t23 首跑 **20/20 passed、0 failed、0 flaky、exit 0**（2.6m）；弹窗实测探针 1 passed/exit 0（8 张 `p22-g1-*.png`） | — | 0 failed | 未用 | — | — | `t7/g1-reverify.md` §2/§3、`t7/g1-e2e.log`、`t7/g1-measure.json` | 无需冻结/分类；非 L3 |

- **P22 失败/测试侧修复登记小结**：①T7 t14 L2 首轮 11 failed = 产品 F-PROD-01（5）+ 测试 F-TEST-01（5）+ 测试 F-TEST-02（1），F-PROD-02 另有独立探针复现；全部冻结、分类、缩小复现并修复（`78922e50`），T7 t20 **134/134** 首跑通过；**均非 FL、未登记新 FL 编号**；②T6R t16 R1/R2 两次测试同步失败（15/1×2）→ R3 16/16；③T3 t17 并发 r2 exit 1 属环境 → 独占 r3 5/5；④T9 审计/复评探针与 T7 探针无失败需冻结；⑤**FL-05 维持关闭（P22 期间未复发）；FL-09、FL-20 维持 OPEN、不关闭、不改 50ms 阈值/不删断言**；合并候选若仅剩需豁免项，须用户针对该合并候选另行明确批准（原始数字、不写全绿、FL 保持 OPEN；**不自动沿用旧例外**）；⑥**无新增 retries/sleep/fixme/放宽断言**；无新增专门键盘 E2E；⑦P22 未跑完整 `npm run test`/完整 `npm run test:e2e`/组级 L3；**P22 组级 L3 暂缓（用户 2026-12-17 17:35：与 P23 合并候选一起执行；P22 单独 L3 未执行）**；届时由 T10 在合并候选上执行一次（主/目录分别记录判定）；**L3 通过 ≠ FL 关闭 ≠ 可合并**；合并/推送/预览需用户明确批准。台账 `.local/p22-test-ledger.md`（不进 Git）。

## R1 正确性与业务闭环收口段（2026-12-21，t57/t65；保留既有行，不关闭无证据 FL）

> 本节只追加 R1 的第一次完整 L3 原始失败记录与第二次完整 L3 的用户批准例外；既有 FL-09/FL-20 历史行及状态全部保留，不覆盖/不改写。第一次 L3 **未通过**；第二次 L3（t66）待执行，本节不预写结果、不写通过/全绿/关闭/合并/发布。完整报告 `.local/review-rectification/r1-l3-r1-report.md`、原始台账 `r1-l3-r1-ledger.md`、证据 `.local/evidence/review-rectification/r1/l3/`、用户批准记录 `.local/review-rectification/R1-PERF-EXCEPTION-2026-12-21.md`。

### 1. R1 第一次完整 L3（t57，候选 `2651336b`）——未通过（原始数字保留）

| 范围 | 命令/环境 | 结果 | 证据 |
|---|---|---|---|
| 完整单测 | `npm run test`（全量 API+小程序+脚本；一次） | **exit=1；tests 1305 / pass 1295 / fail 10 / cancelled 0 / skipped 0 / todo 0 / flaky 0**；≈5842.5s；U1–U10 原始失败 | `.local/evidence/review-rectification/r1/l3/full-api-test.log`、`full-api-test-summary.txt`、`full-api-test-failures.txt` |
| E2E 主套件 | `npm run test:e2e` 主套件（独立临时 MySQL/4313/5176；workers=1、retries=0；不继承四组性能例外） | **exit=1；passed 729 / failed 54 / total 783 / skipped 0 / flaky 0**；≈6241s；54 个原始失败 trace/error-context/截图/JSON 保留 | `e2e-suites/main.log`、`e2e-main-report.json`、`e2e-main-artifacts/`、`main-failures-extracted.json`、`e2e-main-failures-classified.md`、`e2e-api.log` |
| E2E 目录套件 | `tsx scripts/e2e-suites.ts` 目录套件（独立临时库/4312/5175；workers=1、retries=0） | **exit=0；passed 39 / failed 0 / total 39 / skipped 0 / flaky 0**；≈858.8s；主套件失败未短路目录套件 | `e2e-suites/catalog.log`、`e2e-suites/catalog.json`、`e2e-catalog-test-results/` |
| 整体 L3 | 完整 `npm run test` + 完整 `npm run test:e2e` | **NOT PASS**（单测 10 失败 + 主套件 54 失败；整体 exit=1） | `full-api-test.log`、`full-e2e.log`、`e2e-suites/summary.json` |

- 第一次 L3 的 10 个单测失败（U1–U10）与 54 个主套件失败均在 L3-R2 四域修复（t60 `477e1ba9` → t58 `f1797b40` → t59 `adf52625` → t61 `4bc32b56`）中处理；t62 独立验证 PASS（合同 25/25、Web 22/22、10k 时延/清理探针），t63/t64 评审 pass。根因/修复详见 `R1_ACCEPTANCE.md` §7C、`DECISION_LOG` R1-28。
- 第一次 L3 的失败不被重试/延迟/改阈值碰绿；不写入历史行“已通过”；原始证据保持冻结。

### 2. FL-09 / FL-20 本次状态与用户批准的第二次 L3 例外（R1-29）

| FL | 用例 | 第一次 L3 原始表现（2651336b） | 隔离/诊断（t61） | 状态（截至本收口） |
|---|---|---|---|---|
| FL-09 | `tests/e2e/list-ux-a-resize.spec.ts:50` inbound/outbound 长任务 >50ms | 主套件失败：inbound **54ms**（原始失败之一） | 隔离 repeat-each=2：inbound **0/2 passed**（超限）；outbound **2/2 passed**；首次隔离 inbound 83ms/outbound 95ms；JS 处理器 <7ms，超限在 pointerdown/mouseup 的浏览器布局绘制/React 提交；R1 未改该 spec/拖拽路径/inbound 列 | **保持 OPEN，未关闭**；仅第二次完整 L3 按用户本次批准为例外，不写通过/全绿 |
| FL-20 | `tests/e2e/b6i4-resize-performance.spec.ts:27` inbound/outbound 长任务 >50ms | 主套件失败：inbound **57ms**、outbound **55ms**（两个原始失败） | 隔离 repeat-each=2：inbound **0/2 passed**（53/55ms）；outbound **1/2 passed**（另 1 次无 >50ms 任务；超限 57ms）；首次隔离 4/4 fail（b6i4 in 4 个 60/60/59/70ms、out 5 个 57/54/55/60/62ms）；master 基线历史亦 3/10 通过；R1 拖拽路径零 diff | **保持 OPEN，未关闭**；仅第二次完整 L3 按用户本次批准为例外，不写通过/全绿 |

- **用户批准（2026-12-21 22:29 Asia/Shanghai，交互选项原文：“批准 R1 本次仅 FL-09/FL-20 例外（推荐）”；记录 `.local/review-rectification/R1-PERF-EXCEPTION-2026-12-21.md`）**：仅 R1 **第二次完整 L3**（t66，最终含收口 docs 候选）中的 FL-09/FL-20 三项——`b6i4-resize-performance.spec.ts:27` inbound、outbound，`list-ux-a-resize.spec.ts:50` inbound——按既有性能债口径记原始数字；**仅本次、仅这三项，不自动扩展到后续轮次/其他失败**。
- **约束（必须遵守）**：不关闭 FL-09/FL-20（保持 OPEN）；不放宽/不删除 50ms 阈值或断言、不加 retry/fixme/skip、不写“全绿/第二次 L3 通过”；t61 任务记录保持 failed（功能修复 `4bc32b56` 已落盘，仅性能 3 项按本次批准作第二次 L3 例外）；第二次完整 L3 若出现任何其他失败（含其他性能/环境/产品/测试/共享状态/目录套件），仍按治理停下/分类，不以此例外覆盖；目录套件与主套件分别执行/记录/判定；不授权 merge/push/预览/业务库迁移/发布，L3 通过也不自动授权合并。
- **第二次完整 L3（t66）**：待 verifier 在含 R1-30/t65 收口 docs 的最终 HEAD 上执行；本轮本段不预写结果；执行后只在 `.local` 原始记录/报告与台账回填实际数字，不修改本节第一次原始数字、不关闭 FL。
- 既有其他 FL/历史行全部保留；本批 L3-R2 未新增 FL 编号，功能/测试/清理失败经 t62/t63/t64 关闭不改写既有 FL 状态。
## R1 第二次/第三次完整 L3 与 F66-1 收口段（2026-12-22，t66/t70；保留既有行，FL-09/FL-20 保持 OPEN）

> 本节只追加第二次完整 L3 原始失败、F66-1 测试竞态修复与第三次 L3 用户授权；既有 FL-09/FL-20 历史行与状态全部保留，不覆盖/不改写、不关闭。第二次 L3 **未通过**；第三次 L3（t71）待执行，本节不预写结果、不写通过/全绿/关闭/合并/发布。原始报告 `.local/review-rectification/r1-l3-r2-report.md`、台账 `r1-l3-r2-ledger.md`、结果 `R1-L3-R2-RESULT-2026-12-22.md`、第三次授权 `R1-THIRD-L3-AUTHORIZATION-2026-12-22.md`；证据 `.local/evidence/review-rectification/r1/l3-r2/`（不覆盖第一次 `l3/`）。

### 1. R1 第二次完整 L3（t66，最终 HEAD `785c745c`/代码 `4bc32b56`；用户预授权 + 仅第二次 FL-09/FL-20 例外）——未通过

| 范围 | 命令/环境 | 结果 | 证据 |
|---|---|---|---|
| 完整单测 | `npm run test`（全量 API/小程序/脚本；一次） | **exit=0；tests 1306 / pass 1306 / fail 0 / cancelled 0 / skipped 0 / todo 0 / flaky 0**；≈5965.2s（99m25s）；首次 10 单测失败全部关闭 | `.local/evidence/review-rectification/r1/l3-r2/run2-full-api-test.log`、`run2-full-api-test-summary.txt` |
| E2E 主套件 | `npm run test:e2e` 主套件（独立临时 MySQL/4313/5176；workers=1、retries=0） | **exit=1；passed 781 / failed 2 / total 783 / skipped 0 / flaky 0**；≈5552.0s；2 失败附件/日志保留 | `run2-e2e-suites/main.log`、`run2-main-report.json`、`run2-e2e-main-artifacts/`、`run2-list-column-fixing-error.txt`、`run2-isolate-list-column-fixing.log` |
| E2E 目录套件 | runner → Playwright 目录套件（独立临时库/4312/5175；workers=1、retries=0） | **exit=0；passed 39 / failed 0 / total 39 / skipped 0 / flaky 0**；≈781.6s；主失败未短路目录 | `run2-e2e-suites/catalog.log`、`catalog.json`、`run2-e2e-catalog-test-results/` |
| 整体 L3 | 完整 `npm run test` + 完整 `npm run test:e2e` | **NOT PASS**（整体 exit=1；单测 1306/1306 pass；E2E 主 2 fail，其中 F66-1 不属批准例外、F66-2 属第二次批准例外；目录 39/39 pass） | `run2-full-api-test.log`、`run2-full-e2e.log`、`run2-e2e-suites/summary.json` |

- **F66-1（非批准例外，导致第二次 L3 未通过）**：`tests/e2e/list-column-fixing.spec.ts:56` 30s timeout；line 69 点击 `.anticon-vertical-align-bottom` 元素 not stable→not visible，最终弹层仍开。原始证据 `.local/review-rectification/l3-r3/fix-e/original-trace.zip`、`original-error-context.md`、`original-test-failed-1.png`。冻结后单例隔离 `--workers=1 --retries=0` 1 passed（10.5s）仅用于分类，不改第二次 L3 结果/不视为重试碰绿。
- **F66-2（第二次批准例外内，不关闭/不写全绿）**：`tests/e2e/list-ux-a-resize.spec.ts:50` inbound longtask **55ms**（FL-09 同族）；属用户 R1-29 仅第二次批准的 FL-09/FL-20 例外（第二次原始数字），FL-09 保持 OPEN、不关闭、不写通过/全绿；本次 b6i4 inbound/outbound 均通过。第二次 FL 例外不扩展到第三次（见 §3）。
- 第二次 L3 未通过后未自行开始第三次；根因排查/修复/验证/评审由用户另行授权（t67/t68/t69）。

### 2. F66-1 根因、修复与状态（t67 `ff8ccee0`，t68 PASS、t69 pass）

- **归类：测试竞态/时序（非产品缺陷）**。原始 run2 trace 显示 gear click 后列设置 Popover 仍 `ant-zoom-big-appear-start/-active`；测试立即 hover 入库单号行并在入场缩放期间 click `.anticon-vertical-align-bottom`；ProTable 钉选图标仅 `.ant-tree-treenode:hover` 时 `display:block`，zoom-big 缩放位移结束后固定指针脱离行→hover 消失→图标隐藏→click `not stable`→`not visible` 持续至 30s；弹层仍打开。
- **修复 `ff8ccee0`**（父 `785c745c`；仅 `tests/e2e/column-helpers.ts` + `tests/e2e/list-column-fixing.spec.ts` 2 文件 +20/−2；无产品/迁移/docs/P13/Playwright 配置改动）：`column-helpers.ts` 新增 `waitForColumnSettingsSettled(page)`（popover 含 tree 可见 → `ant-zoom-big-appear` 类移除 → `getAnimations({subtree:true})` 全部 `finished`，cancel catch；无 `waitForTimeout`/固定 sleep/retry/fixme/skip/force/阈值放宽）；失败用例 gear click 后与 `pin()` 入口调用，`reorderColumn` gear click 后调用；仅移除一空行保持原失败用例 `:56`；列序/右侧固定/滚动/视图持久化/重置/XLSX 导出一致断言（13 字段 differences=0）保留。
- **复现/验证（同机 workers=1、retries=0、fresh 临时库/端口）**：原始完整 L3 **0/1**（30s timeout）；冻结后单例 1/1 pass（历史）；修复前空闲 repeat5 **5/5 pass**、完整 spec **3/3 pass**（合计 9/9 未复现；未凭空闲隔离关闭，依据原始 trace 机制+修复后验证，R69-L3 证据边界保留）；修复后实现方 repeat5 5/5、完整 spec 3/3、reorderColumn 1/1、preflight/build exit0；**t68 独立**：`:56 --repeat-each=5` **5/5 pass（1.4m；10.8/10.3/10.3/10.3/10.4s）**、完整 spec **3/3 pass（1.2m；:56 10.8s、1440 16.6s、1280 17.9s、B1B2_SCREEN_XLSX comparedCells=13 differences=0）**；t69 评审 pass（无 blocker/high/medium）。
- **状态与边界**：F66-1 为测试竞态/时序根因，已由 `ff8ccee0` 修复并 t68/t69 关闭根因；**不新增 FL 编号、不关闭既有 FL**；原始 L3 失败/证据保留。low：R69-L1 helper 依赖 antd `ant-zoom-big-appear` 类名+Web Animations（升级若同时变更需同步；无限动画理论可致等待超时，当前有限 zoom）；R69-L2 其它未用 helper 的 hover-only 入口（如 `inbound-fixed-columns.ts:59-64`、`list-row-number.spec.ts:88-94` 自带 toPass）理论仍有同类竞态，本批范围外、L3-R2 已通过，t71 若出现其他失败仍按治理停下；R69-L3 pre-fix 空闲 repeat5 未复现（关闭依据为原始 trace 机制+修复后独立 repeat5/完整 spec+diff 评审）。证据 `.local/review-rectification/l3-r3/fix-e/`、`l3-r3-fix-e-verify.md`、`review-f66-1.md`、`.local/evidence/review-rectification/r1/l3-r3/fix-e/`。

### 3. FL-09 / FL-20 状态与第三次完整 L3 用户授权（R1-33，2026-12-22 06:57）

- **FL-09 / FL-20 保持 OPEN，未关闭**：第二次 FL-09 原始失败 `list-ux-a-resize:50` inbound **55ms** 属 R1-29 仅第二次批准例外；第二次 b6i4 in/out 通过不关闭 FL-20。不关闭、不放宽阈值/不删断言/不加 retry、不写全绿/通过。
- **用户 2026-12-22 明确选择**：“授权排查/修复 F66-1，并批准第 3 次完整 L3（推荐）”及“第 3 次 FL 口径：不扩展：第 3 次若仅剩 FL-09/FL-20 仍停下报告（推荐）”；记录 `.local/review-rectification/R1-THIRD-L3-AUTHORIZATION-2026-12-22.md`。
- **第三次完整 L3（t71）授权（预算例外）**：在含 R1-31…R1-33/t70 收口 docs 的最终 HEAD 上执行完整 `npm run test` + 完整 E2E 主/目录套件各一次（`retries=0`、`workers=1`、独立临时库、主/目录分别记录判定）。预算例外原因：默认上限 2 已到；F66-1 已完成单 spec/repeat5+trace 根因排查与修复 `ff8ccee0`、t68 独立验证 PASS、t69 评审 pass，用户明确批准第 3 次。
- **FL-09/FL-20 例外不扩展到第三次**：仅第二次的例外不自动沿用/不扩展；第三次若出现 FL-09/FL-20（b6i4 in/out、list-ux-a in）失败，即使仅剩它们也按**未通过**停下报告；第三次出现任何其他失败（含 R69-L2 同类 hover 竞态、性能/环境/产品/测试/共享状态/目录套件）同样停下/分类；FL-09/FL-20 保持 OPEN；不预写第三次结果、不写通过/全绿/关闭；不授权 merge/push/预览重建/业务库迁移/发布，第三次通过也不自动授权上述操作。
## R2 全站布局/文案批 E2E 记录与 FL 状态（2026-12-22，t28 收口；append-only；历史行保留）

> 本节只登记 R2 批次的 E2E 发现/验证与 FL 状态；不改写 R1 历史行，不关闭任何既有 FL。R2 完整 L3（完整 `npm run test` + 完整主/目录 E2E）**未执行**，需用户另行批准。

- **F66-1 历史行保留**：R1 第二次 L3 的 `list-column-fixing.spec.ts:56` 30s timeout/列设置动效竞态已由 R1 `ff8ccee0` 修复、t68 独立验证 5/5+3/3、t69 评审 pass，根因已关闭；R2 不改动该历史记录、不重新编号、不据此新增 FL。
- **R2 首轮 W3 独立验证（t26，`b33f4740`）**：受影响代表组 E2E **30 passed / 8 failed（38 项，exit 1）**：`stock-as-of.spec.ts` 6 项（旧文案/无障碍名）、`maintenance-restore.spec.ts` 2 项（旧“库存总包数”row 定位）。根因为 **W3 文案更新后旧断言漂移**，非产品/环境 flaky，不新登记 FL；t31 `0bcdf8ce` 仅更新两 spec 文案/定位并保留原断言强度；t31 自测 `stock-as-of + maintenance-restore` 31 passed（4.6m）、代表组 `custom-fields + web-ux-b-copy` 7 passed（1.2m）。
- **R2 修复后独立验证（t32，最终 HEAD `0bcdf8ce` 隔离快照）**：W3 代表组 `custom-fields + web-ux-b-copy + stock-as-of + maintenance-restore` **38 passed / 0 failed（exit0，5.0m，workers=1/retries=0）**；t29 官方 E2E `b6i4-resize-lifecycle.spec.ts` 2/2 + `list-ux-a-resize.spec.ts` 2/2（exit0，1.2m；默认 1280 sider64/clientWidth1168，inbound/outbound longTasks=[]、220→320）；t29 相关 Web 单测 56/56、轻量预览纯单测 3/3；t31/t32 的 F-W3-01/02/03 全关闭。t26 `30/38` 旧失败保留在证据中，不作为最终结论。
- **R2 阶段/t29 性能观察**：t7 阶段在隔离快照曾观察到 `list-ux-a-resize` longtask（1280 默认折叠 97/69ms；显式展开 1024 下 110/89ms），为 R2-T8-F03 根因线索，最终由用户方案 A 轻量预览 t29 解决并由 t32 最终验证（longTasks=[]）；不据此关闭 FL-09/FL-20，不修改 50ms 阈值、不加 retry/skip/sleep。
- **环境边界**：隔离快照初次 Umi 冷编译/共享 worktree 并发导致的历史 E2E 启动失败不作为最终产品失败结论；t32 在 `0bcdf8ce` 隔离快照（`r2-final-snapshot.tar`）干净环境复跑通过；真实 headed 主环境 Win11+Chrome 1920×1080@100%→1920×945/DPR1 + 兼容 1440×960/1280×800；2560×1440 原生/真实 125% 未实测。
- **FL 状态**：**FL-09、FL-20 保持 OPEN，未关闭、不放宽阈值、不删断言、不加 retry/fixme；R2 不继承 R1 例外**；R2 本次不新增 FL 编号；F04/F05 为 open low（非 FL，见 `AUDIT_FINDINGS` R2 段）；F03 方案 A 不自动扩展任何 FL 例外。
- 证据：`.local/review-rectification/r2-w3-verify.md`、`r2-w3-reverify.md`、`r2-stage-review-r2.md`、`r2-final-review.md`、`.local/evidence/review-rectification/r2/w3-verify/`、`t29/`、`t31/`、`r2-final-snapshot.tar`。
## R2 完整 L3 第一次（L3-R1，2026-12-22 t33）与测试修复记录（t38 回填；append-only；不关 FL-09/20）

> 本节登记 R2 批次完整 L3 第一次原始结果、测试-only 修复与第二轮修复复验；历史 R1/F66 行与全部既有 FL 保持原样。**FL-09/FL-20 保持 OPEN；E-T41-01 为环境观察项，不是关闭 FL，也不写产品已修。**

### 1. R2 完整 L3 第一次（t33：候选 `4c23599f` / 代码 `0bcdf8ce`）—— **失败（测试侧）**

- 授权：用户 2026-12-22 同意执行 R2 完整 L3 第一次（`.local/review-rectification/R2-L3-AUTHORIZATION-2026-12-22.md`）；同 SHA 同条件仅执行一次，未重试、未开始第二次、未享任何例外、未改阈值/删断言。
- 完整 `npm run test`（一次）：**1344 tests / 1317 pass / 27 fail / 0 cancelled / 0 skipped / 0 todo；exit1**；duration 6,519,988.26ms。27 fail 全在 `apps/api/tests` 20 文件（任务文本 17 为笔误；机器明细 `npm-test-failure-summary.json`），均为 W3 旧文案/表头/错误断言（`重量（千克）`→`单件重量（千克）`、CSV 旧表头→`原文件行号/原文件中这一行的内容/原因`、旧错误/迁移/盘点/导入文案等），确定性字符串/正则失败，无超时/连接/数值/码差异 → **测试侧，非产品回归**。
- E2E 主套件（一次）：**exit1；passed 0/failed 0/skipped 0/flaky 0；55.7s，0 tests 被加载执行**。根因 `tests/e2e/stock-three-pages.spec.ts:1985` 非法正则字面量（缺开头 `/`；t15 文案提交引入）→ Playwright 加载全部 main spec 时 SyntaxError → **L3-R1-01 blocker（测试代码语法）**，不是产品/环境，也不能评价 main 性能。
- E2E 目录套件（一次）：**39 tests / 32 pass / 7 fail / 0 skipped / 0 flaky；exit1，874.3s**（workers=1、retries=0、独立临时库）。7 fail 全为目录测试旧断言/定位（catalog-exports 3、catalog-p23 1、catalog-p24-flow 1、catalog-ui-states 2）→ **L3-R1-03（测试侧）**；其余 32 通过。
- 证据冻结：`.local/evidence/review-rectification/r2/l3/`（`npm-test.log` 3.2MB、`npm-test-failure-summary.json`、`npm-test-meta.json`、`npm-run-test-e2e.log`、`e2e-artifacts/suites/*`、`catalog-test-results/`、`postcheck.txt` 等）；报告 `.local/review-rectification/r2-l3-r1-report.md`；原始 L3 未通过记录保留，后续修复不改写。

### 2. 测试-only 修复链（无产品文件改动）

| 任务/提交 | 范围与结果 |
|---|---|
| t35 `28ac24b5`（父 `4c23599f`） | 5 个 `tests/e2e` +10/−8：修复 stock-three-pages 非法正则（L3-R1-01 关闭，主 `--list` 783/165 exit0）+ catalog 4 specs 7 处旧断言（L3-R1-03）；保留导出数据/行数/列/权限/错误/定位。t35 catalog 首跑 23/26 后 3 个超时用例隔离复跑 3/3（timeout 非断言/产品；原始保留）；t36 独立干净 catalog 4 specs **26/26 pass exit0（10.0m，无 skip/flaky）**。 |
| t34 `d49b5081`（父 `28ac24b5`） | 20 个 `apps/api/tests` +56/−31：27 fail 对应约 28 处旧文案/表头/错误断言（L3-R1-02 关闭）；保留 code/status/data/outcome/数字/合计/行列/权限/幂等/零写入/强度。t34 首轮 95/93/2 中间失败→修两处→最终 **95/95 pass exit0**；t36 独立同 20 文件 **95/95 pass exit0（585.6s）**。 |
| t36 复验（第一轮） | **FAIL（历史，保留）**：API 95/95、catalog 26/26、p5-3+configuration 20/20、sample 13/13、main `--list` 783/165 均通过；但新发现 **F-L3R1-04（high/测试）**：未改的 `tests/e2e/shipment-ui.spec.ts:61` 仍断言 `出库状态：已终结`，当前产品 short_closed=`已短关`；实际定向运行 shipment-ui 1 failed（getByLabel 找不到，18.9s exit1），非产品/环境。 |
| t39 `9a534f57`（父 `d49b5081`） | 26 个 main `tests/e2e` +105/−101：静态+上下文修复 main 残留旧文案/无障碍名（p5-3/config 等）；p5-3 7/7、configuration 13/13；`--list` 783/165；t39 首轮 3 组运行期误判已回退为当前产品仍有效断言（不强行改产品）。 |
| t40 `d4c90c30`（父 `9a534f57`；**最终代码候选**） | 7 个 main `tests/e2e` +15/−13：`shipment-ui:61` `出库状态：已终结`→`已短关`（F-L3R1-04 关闭）；`bucket-switch:202` 提升→转换；`reports-ledger:187` 库存层→库存计量方式；`stock-buckets:107/232`、`stock-layers:106/141`、`stock-three-pages:432` radiogroup→库存计量方式视图；`stock-layers:118` 合计→全部库存；`stocktake:252` 进行中→盘点中；stocktake B3a 在 1280 窄屏截图后恢复 1440 viewport（t6 ≤1280 自动折叠侧栏测试兼容，经队长批准，保留全部业务断言/截图，不写侧栏偏好）。 |

- 修复范围 `4c23599f..d4c90c30` 共 **56 files（20 apps/api/tests + 36 tests/e2e，+186/−153）**，无产品/契约/迁移/脚本/docs/package 改动；相对已审 W3 代码候选 `0bcdf8ce` 非测试/docs 改动=0；无删 test/it/describe；无 skip/only/fixme/soft/retries/sleep/force/放宽阈值；断言 added=removed=76。

### 3. 第二轮修复复验（t41 @`d4c90c30`）与评审（t37）—— PASS 带环境观察

- main `npx playwright test --list`：**exit0；783 tests / 165 files；11.3s**（L3-R1-01 关闭且适用）。
- t41 对 t40 7 个改动 spec 首跑（workers=1、retries=0）：**60 passed / 4 failed，exit1，8.1m（64 tests）**；4 fail 全为 `bucket-switch.spec.ts` 在套件冷启动最早执行时 `seedCell` 的 `POST /api/v1/master/products` 收到 Umi dev HTML `<!DOCTYPE ...`（`Unexpected token '<'`），发生在页面/业务断言之前。
  - **E-T41-01（环境观察，OPEN/保留，不分配 FL 编号、不关闭 FL）**：dev 代理冷启动未就绪竞态；非断言/非产品缺陷。同 SHA、无代码/测试改动，先暖机探针 POST 返回 JSON 422，再定向隔离复跑 `bucket-switch.spec.ts`（同 workers=1/retries=0，非 Playwright 内部 retry）→ **4/4 passed，exit0，48.4s**。原始日志/截图/trace 冻结于 `.local/evidence/review-rectification/r2/l3-fix-verify/t41-e2e-fail-artifacts-7specs/`。
  - 其余 6 spec 首跑全部通过：shipment-ui **6/6**（F-L3R1-04 关闭）、reports-ledger 5/5、stock-buckets 2/2、stock-layers 3/3、stock-three-pages 36/36、stocktake 8/8。
  - **7 个改动 spec 的 64 个唯一 tests 均在 `d4c90c30` 有实际通过记录，但不是单次 64/64 全绿**；首跑环境失败如实保留；下一次完整 L3 前确保 Umi dev 代理就绪/预热，不将环境竞态写成产品已修或 FL 关闭。
- t37 独立评审 **PASS**（绑定 `d4c90c30`；带 E-T41-01 与未全量复跑边界；无未关闭 blocker/high/medium）：范围/断言强度/无产品回归核实通过；L3-R1-01/02/03 与 F-L3R1-04 全关闭；t39 的 26 个 main spec 未全部动态重跑（静态+抽样+ p5-3/configuration 全量），完整 main/catalog/单测仍待用户批准完整 L3 第二次。
- **FL 状态**：**FL-09 / FL-20 保持 OPEN**，不关闭、不放宽阈值、不删断言、不加 retry/fixme、不继承任何例外；E-T41-01 不改变 FL 状态、不写产品已修；F66-1 等历史行保留。完整 R2 L3 第二次**未执行、未通过**，须用户明确批准后由 verifier 在最终含 docs HEAD 执行完整主/目录套件与完整单测；本节不授权 merge/push/预览/业务库迁移/发布。
- 证据：`.local/review-rectification/r2-l3-r1-fix-verify.md`（t36 FAIL 历史）、`r2-l3-r1-fix-verify-r2.md`（t41 PASS）、`r2-l3-r1-fix-review.md`（t37 PASS）、`r2-l3-r1-ledger.md`；`.local/evidence/review-rectification/r2/{l3-fix-api,l3-fix-e2e,l3-preflight-e2e,l3-fix2,l3-fix-verify}/`。
## R2 完整 L3 第二次（L3-R2，2026-12-22 t42）与修复复验记录（t48 回填；append-only；不关 FL-09/20）

> 本节登记 R2 批次完整 L3 第二次原始结果、P01/P02 修复与 12 条测试修复、t46 复验与 E-T46-01；R2 第一次（t33）与 R2 修复链 t34/t35/t39/t40、t41 t36 t37 记录见上节，保留原样。**FL-09/FL-20 保持 OPEN；E-T41-01/E-T46-01 为环境观察，不关闭 FL、不写产品已修、不继承例外；第三次 L3 未执行/未通过。**

### 1. 完整 L3 第二次（t42 @`544363a0`；代码 `d4c90c30`）—— 未通过

- 授权：用户 2026-12-22 明确同意 **仅 R2 完整 L3 第二次**（`.local/review-rectification/R2-L3-R2-AUTHORIZATION-2026-12-22.md`）；各完整套件仅执行一次；未重试、未改断言/阈值/测试、未使用任何性能例外；主/目录均完整执行完，不因主失败跳过目录。
- 完整 `npm run test`：**1344 tests / 1344 pass / 0 fail / 0 skipped / 0 cancelled / 0 todo；exit0**；wrapper 5,450,102.7ms（约90m50s）。全绿；t34/t35/t39/t40 修复生效。
- 完整 E2E **main**：**783 tests / 769 passed / 14 failed / 0 skipped / 0 flaky；exit1**；5,808.0s（96.8m）。14 fail 全部首次失败保留；无环境/共享状态主因（旧按钮定位的 30s timeout 属测试旧文案，不是资源/性能）。
- 完整 E2E **catalog**：**39 tests / 39 passed / 0 failed / 0 skipped / 0 flaky；exit0**；844.1s（14.1m）；独立预热后全绿。总 wrapper `npm run test:e2e` exit1，整体 L3 第二次 FAIL。
- **E-T41-01 更新**：t42 开工先清旧缓存并预热 Umi dev/API（4313/5176、4312/5175）；正式完整 E2E 中 `bucket-switch` 全部通过，**本次未复现 E-T41-01**（t41 历史冷启动失败证据保留；不关 FL、不写成产品已修/单次全绿）。E-T41-01 保留环境观察，下次完整 L3 前建议继续预热代理/夹具。
- 原始证据：`.local/review-rectification/r2-l3-r2-report.md`、`r2-l3-r2-ledger.md`、`.local/evidence/review-rectification/r2/l3-r2/`（`npm-test.log`、`npm-test-summary.json`、`npm-run-test-e2e.log`、`npm-e2e-meta.json`、`e2e-failure-summary.json`、`e2e-artifacts/suites/{main,summary,catalog}.*`、`e2e-artifacts/main/*`、`warmup-*`；20:31–23:57）。

### 2. 14 条 main 失败最终分类（P01 经 t43 重分类；P02 产品；12 测试）

| 分类 | 失败（t42） | 根因/修复/验证 |
|---|---|---|
| P01 测试时序（1） | `b6b-resizable-columns.spec.ts:21` inbound1280 勾选后 rect.y 392→407（+15px） | t42 初记产品；t43 `5c2d40c5` 诊断重分类：列设置 Popover/Tooltip 退场未完成使 docHeight 983→968、scrollY 23→4（viewport 相对 y 差15）；文档坐标 toolbar/container/body top=415/462 前后一致、x/w/h 不变（built-dist 探针无位移/无折行）→ **测试时序非产品**。仅 b6b spec +61/−3：等待 overlay 隐藏+scrollY0+两帧 rAF 文档稳定；保留 selected.rect==unselected.rect 与全部列宽/对齐/50行/保存/导出/批量断言，新增 scrollY/文档坐标/overlay 防御；displacementPx 实测。**不写产品已修**。t46 b6b **4/4 pass，exit0，1.9m**，四例 displacementPx=0、rect/scrollY同、15列宽一致；F19 list-ux-a-selection 4/4 + list-status-layout 4/4；F02 r2-t29-table-height 5/5；t47 PASS，关闭。 |
| P02 产品布局（1） | `owner-filter.spec.ts:288` dashboard 1280 页面 `scrollWidth-innerWidth=8px`、筛选右按钮被裁 | t44 `314823cd` 仅 `apps/web/src/features/analysis/dashboard.css` +7：`@media (max-width:1366px) .an-filters { grid-template-columns: repeat(2,minmax(0,1fr)); }`；1440 保持四列单行；不缩字号/不隐藏/不改查询权限路由文案/token。**产品修复关闭**：owner-filter **11/11 pass（1.8m）**，五路径×双宽10组实际 overflow≤1；1280 2×2 四筛选、两统计按钮完整单行、无裁切；页面高 1112→1176 仅多一行；t46 11/11、t47 目视复核；t44 preflight/build exit0。 |
| 测试旧文案/选择器/t6（12） | accounts:102；master-p11:271；outbound-bucket-ui:661、775；outbound-manual:10；p5-2-owner-statements:626；reports-basis:143；reports-charts:17×2；shipment-layout:6；stock-pending:36；workbench-kpi-layout:39 | t45 `638159e1` 仅 10 个 `tests/e2e` 文件 +32/−15：accounts 截图后恢复1440 viewport导航；master-p11 旧058→当前业务升级句；outbound-bucket-ui `共10000条件重库存明细`/`共10000条件重明细`；outbound-manual 按钮`带入本趟扫码记录`；p5-2 当前多趟日期说明；reports-basis/charts N-004 不再显示 journalMaxId（否定断言+不含“流水水位”；保留数据截至/日期更正/UUID禁止/数值）；shipment-layout/stock-pending tooltip 按目标 exact accessible name（shipment 循环前清理至 count0；stock hover/focus 两路径）；workbench-kpi-layout 按 t6 1280 默认64→UI toggle显式208后做原布局断言（独立 context，不直接写存储；1440 保持208→64→208）。保留全部数据/数值/权限/隐藏/预填/实发/确认/导出/布局断言，无删/放宽/retry/sleep/force。t46 10 specs **55 passed / 0 failed / 0 skipped / 0 flaky，exit0，6.2m**（accounts3、master-p119、outbound-bucket-ui8、outbound-manual1、p5-2 7、reports-basis13、reports-charts8、shipment-layout1、stock-pending3、workbench2）；main `--list` 783/165 exit0；t47 PASS，12 条全关闭。 |

- 修复范围：`544363a0..638159e1` 共 **12 files +100/−18**（t43 1 test + t44 1 CSS + t45 10 tests）；无 API/契约/迁移/scripts/docs/package/权限/路由/写链/新库；无删 test/无 retry/sleep/fixme/force/放宽阈值；t46/t47 范围/强度/无产品回归复核通过。**新代码候选 `638159e145e55513bc10062870bf6b6265cd0a6e`**；t48 docs-only 提交基于此，最终含 docs HEAD 由回传/台账登记。

### 3. E-T46-01（环境观察，OPEN/保留，不关 FL）与 low R2-T47-O1

- **E-T46-01**：t46 在产品/F19 四 spec 组合（b6b、owner-filter、list-status-layout、list-ux-a-selection）首跑中 **20 passed/3 failed（23 tests，3.3m，exit1）**；3 fail 全为 b6b 前三条在 `toHaveCount(50)` 读到0行（`beforeAll seedListEvidence` 240行列表夹具冷启动数据就绪时序，失败位于 t43 helper 之前第63行），第4条 b6b 及其余 spec 全过；同 SHA `638159e1`、无代码/测试改动，b6b 单独隔离复跑 **4/4 pass exit0，1.9m**（非 Playwright 内部 retry）。原始失败 logs/meta/截图/trace/error-context 冻结 `.local/evidence/review-rectification/r2/l3-r2-fix-verify/e2e-fail-artifacts-product-f19/`；归类为环境/夹具冷启动观察，不是 t43 断言/F19/F02 产品失败；不关闭任何 FL、不写单次全绿、不继承例外。第三次完整 L3 前建议确保列表证据夹具与 Umi dev 代理预热/就绪（E-T41-01 本次已预热未复现）。
- **low R2-T47-O1**：等待 overlay 退场仅加在 b6b spec；`column-helpers.ts` 未改，其他复用同 helper/同类列设置退场的 spec 仍可能有时序风险，保留为低风险边界，第三次完整 L3 观察（不阻断、不视为已修）。
- **FL 状态**：**FL-09/FL-20 保持 OPEN**；F66-1 历史保留；E-T41-01/E-T46-01 为环境观察项；不关闭/不降阈值/不删断言/不加 retry/fixme。**第三次完整 R2 L3 未执行、未通过**：每批默认最多2次常规完整 L3（t33/t42 已用2次），第三次须**用户另行明确批准并登记预算原因**后由 verifier 在最终含 docs HEAD 执行完整单测 + 完整 E2E 主/目录（retries=0、workers=1、独立临时库；先清端口/临时库、预热 Umi dev/API 与列表夹具）；不得以定向 55/55、b6b 4/4、owner-filter 11/11 替代完整 L3；不授权/不执行 merge/push/预览/迁移/发布。
- 证据：`.local/review-rectification/{r2-l3-r2-fix-verify.md,r2-l3-r2-fix-review.md,r2-l3-r2-ledger.md}`、`.local/evidence/review-rectification/r2/{l3-r2-fix-product-a,l3-r2-fix-product-b,l3-r2-fix-tests,l3-r2-fix-verify}/`。
## R2 完整 L3 第三次（L3-R3，2026-12-23 t49）与 P14 测试修复记录（t53 回填；append-only；不关 FL-09/20）

> 本节登记 R2 批次完整 L3 第三次原始结果、唯一测试失败 F-L3R3-01 修复/t51 复验/t52 评审；R2 前两次（t33/t42）及修复链保留上节原样。**FL-09/FL-20 保持 OPEN；E-T41-01/E-T46-01 为环境观察，本次预热后未复现、历史保留、不关 FL/不写单次全绿；第四次 L3 未执行/未通过、不自动开始。**

### 1. 完整 L3 第三次（t49 @候选 `1a831b06` / 代码 `638159e1`）—— 未通过

- 授权：用户 2026-12-23 明确“同意在 1a831b06 上执行 R2 完整 L3 第三次”，**预算例外**（每批默认最多2次常规完整 L3；本批 t33/t42 两次均已未通过；前两次失败均已定位/修复于新 SHA，无未关闭 blocker/high/medium）；记录 `.local/review-rectification/R2-L3-R3-AUTHORIZATION-2026-12-23.md`；仅授权第三次，不自动第四次、不含 merge/push/预览重建/业务库迁移/发布。
- 完整 `npm run test`：**1344 tests / 1344 pass / 0 fail / 0 skipped / 0 cancelled / 0 todo；exit0**；wrapper 5,256,658.1ms（约87m37s）；全绿。
- 完整 E2E **main**：**783 tests / 782 passed / 1 failed / 0 skipped / 0 flaky；exit1**；5,614.9s（93.6m）。除唯一失败外 782 tests 全过（含 t42 曾失败 10 spec、b6b 4/4、owner-filter 等）；无 skipped/flaky/重试。
- 完整 E2E **catalog**：**39 tests / 39 passed / 0 failed / 0 skipped / 0 flaky；exit0**；798.6s（13.3m）；独立预热后全绿、未跳过。
- wrapper `npm run test:e2e` exit1（duration 6,414,234.0ms≈1h46m54s）；**L3-R3 整体 FAIL**；unit/catalog 全绿不抵销 main 1 failed。**未重试/未改阈值/未删放宽/未采用或继承任何性能/FL 例外；FL-09/FL-20 OPEN**。
- **E-T41-01/E-T46-01 更新**：t49 执行前清缓存/临时库并预热 Umi dev/API（4313/5176、4312/5175）与列表夹具；正式 main `bucket-switch`/b6b 全过，**两项本次均未复现**；t41/t46 历史失败证据保留，不关 FL、不写单次全绿/产品已修。前序 E-T41-01/E-T46-01 观察继续保留。
- 原始证据：`.local/review-rectification/r2-l3-r3-report.md`、`r2-l3-r3-ledger.md`、`.local/evidence/review-rectification/r2/l3-r3/`（`npm-test.log`、`npm-test-summary.json`、`npm-run-test-e2e.log`、`npm-e2e-meta.json`、`e2e-artifacts/suites/*`、`e2e-artifacts/main/*` 等）。

### 2. 唯一失败 F-L3R3-01 medium（测试）— 根因/修复/复验/关闭

- **失败**：`tests/e2e/analysis-dashboard.spec.ts:215` P14 “ordinary filters and rankings stay on one row at both desktop widths…” 在 1280 下 `expect.poll` 对 `.an-field` rounded top distinct 期望 **1**、实得 **2**。根因：t44/P02 已按用户批准在 `@media(max-width:1366px)` 将 dashboard `.an-filters` 改为 `repeat(2,minmax(0,1fr))` 2×2 修复 1280 横溢；旧 P14 仍要求 1280 四字段一行，未同步；P02 本身 t46 owner-filter 11/11 已验证，**无新产品/环境回归**；非环境/共享状态。
- **t50 修复（`f1ad144e`，最终代码候选）**：父 `1a831b06`；仅 `tests/e2e/analysis-dashboard.spec.ts` **1 file +15/−2**；无产品/CSS/API/contracts/其他测试/scripts/docs/迁移。P14 标题更新为 `P14 ordinary filters wrap 2×2 at 1280 while rankings stay on one row at both desktop widths with no page overflow`；保留 `.an-field` `toHaveCount(4)`；新增 `expect.poll` 按 rounded top 分组计数 `.toEqual(width === 1440 ? [4] : [2, 2])`——**1440 四字段同一行（top=1）；1280 明确两行、每行 2（2×2，top=2）**；3+1/三行不通过。保留原 `.an-kpi`4/`.an-top-col`3/`.an-row-2-1 .an-section`2 top distinct=1、每宽无横溢、1440 页高≤2400、图表 ready、卡片高度108/圆角8/字号28、URL/请求、390 移动、双宽/390 截图与 metrics；无删/放宽/retry/sleep/force/改阈值。
- **t50 验证**：`npm run check:preflight` exit0；定向 `analysis-dashboard.spec.ts --workers=1 --retries=0` **16 passed / 0 failed / 0 skipped / 0 flaky，exit0，1.5m**（首跑即全过，无环境复跑；P14 第5例 3.8s）；`npx playwright test --list` exit0 **783 tests/165 files**；端口串行。证据 `.local/evidence/review-rectification/r2/l3-r3-fix-dashboard/`。
- **t51 独立验证 PASS（无未关闭 blocker/high/medium；F-L3R3-01 关闭/测试侧）**：最终绑定 `f1ad144e`；隔离快照仅覆盖同 SHA 测试文件（SHA256 与 worktree 一致），沿用 t49 预热、无 E-T41/E-T46 复现；定向 spec **16 passed / 0 failed / 0 skipped / 0 flaky，exit0，96.0s（1.6m）**，P14 第5例 3.9s 通过；`--list` 783/165 exit0；无重试/无环境失败。报告 `r2-l3-r3-fix-verify.md`；证据 `.local/evidence/review-rectification/r2/l3-r3-fix-verify/`。
- **t52 独立评审 PASS（无未关闭 blocker/high/medium；无 needs_revision findings）**：绑定 `f1ad144e`；仅 1 file +15/−2；唯一 `-test` 为同 P14 标题重写（非删用例）、无删断言/无 skip/only/fixme/soft/retry/sleep/force/阈值放宽；核实 t51 meta sha=f1ad144e、exitCode0、duration 96,026.1ms、16 passed、P14 通过；dashboard.css ≤1366 2×2 仍在最终 HEAD，与批准 P02 及 t46 owner-filter 11/11 一致，**不写产品已修**。报告 `r2-l3-r3-fix-review.md`。
- t49 原始 FAIL 保留不改写；unit 1344/1344、catalog 39/39、main 782 passed/1 failed（唯一本项）保留并适用（t50 仅改该 spec 测试）；唯一失败已关闭。

### 3. 边界与第四次 L3

- **FL 状态**：**FL-09/FL-20 保持 OPEN**；F66-1 等历史行保留；E-T41-01/E-T46-01 为环境观察（本次预热未复现，历史保留），不关闭 FL/不重置/不放宽/不删断言/不加 retry/fixme；low R2-T47-O1（overlay等待仅局域 b6b、column-helpers 未改）继续观察；F04/F05/L01/L02、2560/125%、满数据打印/计费/count-variance、B9-0/U-09/实体套打、t39 26 main specs 未全量动态重跑等残余不变。
- **第四次完整 R2 L3 未执行、未通过**：本批已用 **3 次**完整 L3（t33 `4c23599f`、t42 `544363a0`、t49 `1a831b06`，均未通过；第三次/user 2026-12-23 预算例外批准）；第四次须**用户另行明确批准并登记预算原因**后，由 verifier 在最终含 docs HEAD（t53 docs 提交后 SHA）执行完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、retries=0、workers=1、独立临时库；先清端口/缓存/临时库，预热 Umi dev/API 与列表夹具以防 E-T41-01/E-T46-01）；不得以 t50/t51 16/16、t52 PASS、main `--list` 替代完整 L3；未批准前不开始第四次/不重跑同 SHA；不授权/不执行 merge/push/预览/业务库迁移/发布。
- 证据：`.local/review-rectification/{r2-l3-r3-report.md,r2-l3-r3-ledger.md,r2-l3-r3-fix-verify.md,r2-l3-r3-fix-review.md,R2-L3-R3-AUTHORIZATION-2026-12-23.md}`；`.local/evidence/review-rectification/r2/{l3-r3,l3-r3-fix-dashboard,l3-r3-fix-verify}/`。

## 浮层审查整改批（OVR）最终 L3 R1 与修复观察（2026-12-24，O8；append-only；不关 FL-09/FL-20）

> 本节登记 OVR 最终 L3 R1（t29 @ O7 候选 `e3c60bf7`，**FAIL**）的 10 条失败中与 flaky/时序相关的两条新观察 **FL-26 / FL-27**，以及 R1-01/R1-10 的修复→独立定向复验链。**FL-26、FL-27 均为新观察条目、未关闭/待复现**：首跑失败、隔离通过、t31 条件等待/响应等待、t32 定向通过，但 **未做 repeat5**，本次定向通过不等于关闭、不等于完整 L3 通过；须第二次（最后一次）完整最终 L3 验证。**FL-09/FL-20 保持 OPEN**，未关闭、未继承例外；R1 10 条失败均未命中 FL-09/FL-20；其余既有 FL 不改；历史行不改。R1-02/R1-03/R1-08/R1-09 为确定性测试口径/等待/产品问题，不登记为 FL，详见 `DECISION_LOG` OVR-R1、`OVERLAY_RECTIFICATION_ACCEPTANCE` §9。
>
> 完整 R1 数字：`npm run test` 1344/1344 PASS；`npm run test:e2e` 主套件 812 passed/9 failed，目录 38 passed/1 failed（合计 850 passed/10 failed），`workers=1`、`retries=0`、headless；证据冻结 `.local/evidence/final-l3/r1/`，报告 `.local/overlay-rectification/final-l3-r1.md`；修复/复验报告 `.local/overlay-rectification/verify-r1-fixes.md`。

| 观察编号/状态 | 用例（位置） | 首跑失败（完整 R1 @ `e3c60bf7`，2026-12-24） | 隔离复现（同 SHA，不计 L3） | 分类/根因与 t31 修复（`03da66d1`） | 定向复验（t32 O9，@ `03da66d1`）与 repeat5/结论 |
|---|---|---|---|---|---|
| **FL-26（新观察；OPEN/待重复验证；未关闭）** | 主套件 `tests/e2e/master-dropdown.spec.ts:25:3`「主数据面板宽度、单页、多页、空态与复制 1280」（R1-01） | 主 812/9 之一：footer 按钮 `focus()` 后仍为 activeElement（`footer buttons.every(focus()=>document.activeElement!==button)` expected true/received false）；失败时弹层仍展开（快照 combobox `* 商品` expanded、listbox、下一页资料 active）；1440 版通过 | 整 spec 隔离 **2/2 passed**（1.7m；同 headless/workers=1/retries=0） | **环境/共享状态时序（测试等待缺口，非产品缺陷证据）**：整套件负载下按 Escape 调 `changeOpen(false)` 后，React 状态提交晚于立即同步 `evaluateAll` 的焦点断言，`inert={!open}` 尚未生效；隔离不复现。t31 在 Escape 后新增 `await expect(popup).toBeHidden()` 再执行原 footer 不可聚焦断言；未改阈值、未加 sleep/force/retry、未删断言 | t32 独立 headless 主定向 **master-dropdown 1440 & 1280 均 passed**（7.7s/9.5s）；**repeat5 未做**；仅本次定向通过/条件等待有效，**不关闭、不写已关闭、不称 L3**；须第二次完整最终 L3 再验证 |
| **FL-27（新观察；OPEN/待重复验证；未关闭）** | 目录套件 `tests/e2e/catalog-handoff.spec.ts:23:1`「catalog-handoff-batch：60条按原单批量交接，门禁展示未收妥与解除条件」（R1-10） | 目录 38/1 之一：`page.getByText('待确认商品行 58 条：可按单批量处理，无需逐条点击').not.toBeVisible()` expected not visible/received visible（5s）；日志显示 `POST …/bind` 耗时 **5219 ms**，整套件前序已累积数据 | 单 spec 隔离 **1/1 passed**（1.8m；日志 `B1C2_E2E manifest=60 received_before=2 unresolved=58 batch_action=1 received_after=60 gate=allowed`；bind 2447ms） | **共享状态/负载时序（非产品写链缺陷证据）**：bind 成功响应在整套件负载下约 5.2s，越过 `not.toBeVisible` 默认 5s 窗口；前端/后端业务结果正确（隔离开门禁 allowed）。t31 在点击批量确认前注册 `waitForResponse` 等 `POST /api/v1/catalog/handoffs/:id/bind` 200 与后续详情 GET 刷新（仅 POST 完成后接受后续 GET，避免误配），再执行原 Alert/Dialog/60/60/门禁断言；未改业务阈值、未加 retry/sleep | t32 独立 headless 目录套件 **catalog-handoff 1/1 passed**（42.1s；`manifest=60 received_before=2 unresolved=58 batch_action=1 received_after=60 gate=allowed`）；**repeat5 未做**；仅本次定向通过/响应等待有效，**不关闭、不写已关闭、不称 L3**；须第二次完整最终 L3 再验证 |

- **状态说明**：FL-26/FL-27 均为 **OPEN/待复现**；关闭需按台账标准具备首跑/重试/隔离/repeat5/证据五列并完成 repeat5（现缺 repeat5，未关闭）；本次 t32 **18/18 定向 PASS**（主 17 + 目录 1；非完整 L3）不替代完整 L3 判定，也不改 FL-09/FL-20 的 OPEN 状态。
- **非 FL 的 R1 处理（摘要）**：R1-02 根因为预期 HintTooltip focus（关闭 ImportDrawer 后 focus 回触发按钮开提示；首 Esc 只关提示、次 Esc 才关下层 BatchDrawer），非产品缺陷，t31 测试同步、t32 独立通过（CLOSED）；R1-03 旧 aria-label 断言按共享 HintTooltip 新语义同步（wrapper 名=导入客户、禁用原因由 focus Tooltip/aria-describedby 承载），t32 通过（CLOSED）；R1-04..R1-07 `scrollbar-overlay.spec` 按真实 `probeWidth=0` headless When-scrolling 分支适配，t32 独立 headless 11/11（CLOSED）；R1-08 sidebar-ia 按 probeWidth 等淡出收敛后原断言通过（CLOSED）；R1-09 为产品回归，t30 `1e53b651` 修 `stock/customer-image.tsx` 画布容器零 padding（390 显示宽 310→约 10.33px，原 9.8；1440/1280 自然宽 480 不变），t32 P19 通过（CLOSED；1280 未单测低残余）。
- **边界**：t29 R1 为第一次完整最终 L3（@ `e3c60bf7`）失败，结果原样保留；`docs/E2E_FLAKE_LEDGER.md` 本节仅追加观察，未修改历史段/未关闭既有 FL；t32 为定向复验，不是第二次完整 L3；O8 docs-only 提交为新最终候选（父 `03da66d1`；SHA 见回传与 `.local/overlay-rectification/OVR-FINAL-CLOSE-OUT.md`），第二次（最后一次）完整 L3 待 verifier 对该 SHA 执行；未 merge/push/预览/服务器。

## P13-WX R3 定向 E2E 首跑环境失败（2026-12-19，非 FL）

- **对象**：`.local/p13-wx-work` / `codex/P13-WX@718cd03f`；首跑命令为标准 `playwright.config.ts` 的单 spec `npx playwright test tests/e2e/outbound-work-list.spec.ts`（`retries=0`、`workers=1`、独立临时库）。
- **首跑结果**：**4 failed / 1 passed**（50.5s）。4 条失败均在 `tests/e2e/work-list-helpers.ts:25`：`post(page,'/outbound')` → `response.json()` 报 `Unexpected token '<', "<!DOCTYPE "...`；HTTP 200 HTML，`POST /api/v1/outbound` 未到达 API，e2e API log 仅第 5 条通过用例的 POST。判断为 **环境（Umi dev server 冷启动时 `/api` 代理未就绪，HTML 回给同源 page.request）**，非产品/测试断言失败，不登记新 FL、不关闭任何既有 FL。
- **证据（保留不覆盖）**：`.local/evidence/p13-wx/r3-e2e-outbound-work-list.log`（首跑原日志）与 `.local/evidence/p13-wx/e2e/outbound-work-list-run1/`（原始 log、截图、trace.zip、error-context、e2e-api.log）；基线/后续结果见 `.local/evidence/p13-wx/r3-verify-report.md` §4.2。
- **后续**：手动启动 `scripts/e2e-api.ts`（4313，独立临时库）+ `API_TARGET=4313 PORT=5176 npm run dev:e2e -w @wms/web`，轮询 5176 `/api/v1/health` 就绪后，以等价单 spec config（仓库外，`.local/evidence/p13-wx/r3-playwright.config.ts`；workers=1、retries=0、timeout=30000、trace/screenshot only-on-failure）逐 spec 重跑；`outbound-work-list` 5/5，8 个受影响 spec 合计 35/35（0 failed/0 flaky/0 skipped）。首跑失败未用重试刷绿、未改断言语义/阈值；**本批仍非完整 E2E/L3**。
- **收尾**：自建 `maozhi_test_*` 已 teardown/drop；4313/4314/5176 无监听；未触碰常驻预览 4311/5174 与业务库。**不新增 FL 编号**；临时环境自身准备不足按环境记录。

## P13-WX 当前候选 a3937046 第七次完整 L3（r7，2026-12-26；**未通过**；非仅 FL-09/FL-20 例外；新增 FL-26 / FL-27）

- **轮次/对象**：P13-WX owner-fields 当前候选第七次完整 L3（r7；既有 r1–r6 之后用户新授权一次，非自动重试）；候选 `a3937046cc9528b859cd28ec001ffca5c47d790e`（worktree `.local/p13-wx-owner-fields-work`、分支 `codex/p13-wx-owner-fields`；运行时/测试 `d7820124d5e622581196ac8f7f037ce48d2163ca`；docs 基线父 `95cdf97b`）；执行前/后 tracked clean、HEAD 不变；t1（l3-runner）执行、t2（l3-auditor）独立只读审计。**主/目录套件均运行**（main→catalog 串行、失败不短路）。
- **命令/数字**：① 完整 `npm run test` 一次 **exit 0；tests 1842 / pass 1842 / fail 0 / cancelled 0 / skipped 0 / todo 0**；`duration_ms 5861811.727`；wrapper 5862.597s（97.71min；2026-12-25 21:21:12.563→22:58:55.161 +08；stdout 1,645,294B / stderr 0B）。② 完整 `npm run test:e2e` 一次 **exit 1**；wrapper 7543.175s（125.72min；23:15:36.307→2026-12-26 01:21:19.483 +08）；**main exit 1：751 执行 = 746 passed / 5 failed / 0 skipped / 0 flaky**（6602.2s；751/751 retry=0；workers=1、retries=0、repeatEach=1、maxFailures=0、grep 空、errors=[]）；**catalog exit 0：38 passed / 0 failed / 0 skipped / 0 flaky**（940.3s；38/38 retry=0；errors=[]）；未重试/未过滤/未提前终止。**总 exit 1 → 本轮 L3 未通过。**
- **5 失败（3 条既有 FL + 2 条新登记）**：
  1. **FL-20（既有 OPEN）** `b6i4-resize-performance.spec.ts:27` inbound failed **51,725ms**（行 56 断言 `duration>50`；**20 个 >50ms longtask 53–113ms**）/outbound failed **48,085ms**（**13 个 52–71ms**）——较 r6 的 4/4 个（51–74ms）量级显著放大，不能淡化；同 spec/同断言、候选零 diff；环境/性能阈值；**保持 OPEN、不关闭、不改 50ms 阈值、不删断言**。
  2. **FL-09（既有 OPEN）** `list-ux-a-resize.spec.ts:50` outbound failed **8,283ms**（行 104 断言，**1 个 58ms**；inbound pass）——同族、候选零 diff；**保持 OPEN、不关闭、不改阈值、不删断言**。
  3. **FL-26（新登记 OPEN，测试侧）** `master-search-vehicle.spec.ts:45` failed **4,736ms**：行 65 `expect(requests)=[]` 实得 `["8"]`；trace：q=8 候选请求在第二次 `fill('80807')` 前 2.5ms 已发出（`page.clock.install()` 未 `pauseAt`，首次 fill('8') 1,389.6ms + runFor(100) 233.5ms 使 300ms 防抖提前到期）→ 测试时钟/实时窗口脆弱为主 + 外部负载放大；r3–r6 pass、候选零 diff、非产品回归；**未做隔离/repeat、不关闭**（见 §2 FL-26）。
  4. **FL-27（新登记 OPEN，测试侧）** `stock-three-pages.spec.ts:545` **timedOut 33,021ms**：仅 `Test timeout of 30000ms exceeded.`；超时约 +30.014s 落在行 688 点击「品名」后约 0.23s，超时后 fill「丝束」/查询/URL/chips 仍成功至 +31.73s，测试体约需 31.73s、30s 累计固定预算顶破；r3 pass 22.699s、r4/r5 timeout、r6 pass 23.042s → 测试预算过紧为主 + 外部负载放大，非产品挂起/确定缺陷；无既有 FL 编号/例外；**未做隔离/repeat、不关闭**（见 §2 FL-27）。
- **判定与失败集合**：**本轮完整 L3 未通过**；失败集合**不是仅 FL-09/FL-20 例外**（含两条非 FL 新失败）；单测通过、catalog 38/38 通过不能抵销 main 5 failed；不得写全绿/通过/门 B 通过/可合并。独立审计（t2）确认原始记录真实自洽有效（报告/JSON/时间/失败附件可复算一致，`SHA256SUMS.txt` 67/67 复算一致，证据根未改），但运行期非独占清洁 L3；不得改判通过；**不建议同 SHA 无条件重跑**；下一步由 lead/用户决定，本台账不预写修复/复跑/例外接受。
- **环境干扰（如实记录）**：启动前等待外部 billing-r2-work 结束并连续 120s 稳定；运行期单测 96 采样中 **80 行含额外测试 root（27 个额外 PID**；确认样本 billing-r2-work PID 22980/39340/27332、另有 21936）；E2E 123 采样中 **61 行含额外 PID（29 个**；确认 p25-work PID 6100，结束时 40600）；catalog 窗口外部 PID 22288/30920/7468/40560/41864 占 4313/4314/5176（未抢 catalog 4312/5175）；两条非 FL 失败窗口均有额外测试 root（master 窗口 PID 37400；stock 窗口 PID 40364）；main 4313/4314/5176 为本次 PID 34072/21420，catalog 4312/5175 为本次 PID 32036/25260；无 `EADDRINUSE`/`ECONNREFUSED`/unhandled；额外 PID 多数未取 cmd/CPU 量化、外部进程未杀。**不称为安静/独占基线。**
- **清理/保护**：main 临时库 `maozhi_test_c8653ea8bd32e9faf8f5480e` ready→teardown DROP；pre-unit []（初始 10 个为既有外部）；post-unit 5、post-e2e 另 2 个不同残留未手工清、属主不推断；目录 helper 逐库名未落盘；final listeners 仅 4311:16332/4336:28184/5174:16332（4336/4311 health 200、PID 28184/16332 不变）；cache 1128 files/613.81MB 未清/未重建；`.umi` 31 files、`.umi-production` 31 files 原样；未重打 Playwright patch/未改依赖或 link/未合并/未推送/未发布。
- **证据**：`.local/evidence/p13-wx/l3-final-a3937046/`（67 清单条目 + `SHA256SUMS.txt` = 68 files；含 npm-test/e2e 原始日志、report.json、suites、all-failures、5 组 trace/png/error-context、前后 snapshot、monitor/外部并发日志）；执行报告 `.local/evidence/p13-wx/owner-fields-impl/l3-report-final.md`；独立审计 `.local/evidence/p13-wx/owner-fields-impl/l3-audit-report-final.md`；本次收口报告 `.local/evidence/p13-wx/l3-final-a3937046-closeout/report.md`（均不进 Git）。
- **FL 状态与下一步**：**FL-09/FL-20 保持 OPEN**（不关闭/不改阈值/不删断言；历史例外按轮/候选批准、不自动延伸；本轮无新例外批准）；**FL-26/FL-27 新增 OPEN**（测试侧，待隔离/修复验证）；历史 `list-column-fixing.spec.ts:56` 等不在本轮失败集内亦未关闭；不自动第 8 次/不自动同 SHA 重跑；后续是否新 SHA 修测试后完整 L3、或明确例外/预算决定待 lead/用户决定（两者都不能把本轮改记为通过）；本轮结果不等于可合并。记录落点：`P13_WX_SPEC` §24.24、`P13_WX_ACCEPTANCE` §29.15、`DECISION_LOG` P13WX-69、`TEAM_TEST_GOVERNANCE` §31.58、本文件 §2 FL-26/FL-27 与本段。

## P13-WX 新候选 `f86c387a`：FL-26/FL-27 test-only 修复、repeat5 与新 SHA 完整 L3 原始通过（2026-12-26；docs-only 收口）

> 性质：append-only；上方 r7 `a3937046` 未通过历史保留不改。**本轮 L3 原始通过只绑定候选 `f86c387ae495ce3608d7e1a7ba5246add2110470` 的代码/测试字节；L3 通过 ≠ FL 关闭 ≠ 可合并/已采用。** 证据在 `.local/evidence/`，不进 Git。

- **修复提交/范围**：`f86c387a`（父 `c55e1eda`，分支 `codex/p13-wx-owner-fields`，worktree `.local/p13-wx-owner-fields-work`）仅 2 个 E2E spec（+11/−1，git 统计；t1 按 +8/−1 与 +4 行数口径）：`master-search-vehicle.spec.ts` +7/−1（仅测试时钟：`clock.install()` 移到 `goto` 前，输入可见后 `pauseAt(Date.now()+1000)` 冻结、仅由 `runFor` 推进、防抖边界断言后 `resume()`；100ms→改输入→299ms 无请求→+1ms 请求 `80807`；`debounceMs=300` 与全部断言保留）；`stock-three-pages.spec.ts` +4（仅 P17 单用例首行 `test.setTimeout(60_000)` + 注释；全局 timeout 仍 30000）。`apps/`、`packages/`、`scripts/`、配置零 diff；无产品行为变更、无配置/阈值放宽、无删断言、无固定 sleep/retry/fixme；`git diff --check` exit 0。
- **红基线（r7 冻结，保留）**：`a3937046` 主套件 746/751；FL-26 `:45` failed 4,736ms，行 65 `expect(requests)=[]` 实得 `["8"]`（trace：`q=8` 请求在第二次 `fill('80807')` 前 2.5ms 到期）；FL-27 `:545` timedOut 33,021ms（仅 `Test timeout of 30000ms exceeded.`，超时后步骤仍成功至约 31.73s；历史 r3 pass 22.699s、r4/r5 timeout、r6 pass 23.042s、r7 timeout 33.021s）。r7 失败轮不改记为通过。
- **修复后定向（workers=1、retries=0、真实 node_modules）**：t1 FL-26 spec 单跑 4/4（38.2s）、整 spec `--repeat-each=5` **20/20**（106.0s）、防抖 `--grep Spin --repeat-each=20` **20/20**（114.3s，3.20–3.36s/次）；FL-27 P17 单跑 1/1（19.29s）、repeat5 **5/5**（22.46/21.62/20.64/17.83/17.79s，JSON timeout=60000）。t2 独立验证：FL-26 spec 单跑 4/4（36.7s）、repeat5 **20/20**（99.1s）、防抖 repeat20 **20/20**（4.08–5.62s/次，默认 30s 预算）；FL-27 P17 单跑 1/1（18.74s）、repeat5 **5/5**（18.06–19.13s）；合计 50 passed/0 failed/0 skipped/0 flaky、retry=0、五轮均正常 teardown。t1 首次 FL-26 定向尝试（07:17–07:19，`fl26-new-single.*`，expected=2/unexpected=2）与外部 `.local/billing-r2-work` E2E 占用 4313/4314/5176 重叠（POST 得 HTML、Umi MFSU Bundling 56%），属环境/外部共享端口冲突，已保留证据，**不计通过数、不用作旧代码红基线**；未杀外部进程/未清理外部资源。
- **新 SHA 完整 L3 一次（t3 执行、t4 独立只读审计原始通过，无阻断）**：`npm run test` 一次 exit 0——**tests 1842 / pass 1842 / fail 0 / cancelled 0 / skipped 0 / todo 0**；wrapper 10,237,071.518ms = **170.62min**（08:24:59.224→11:15:36.297 +08；runner duration 10,236,258.8036ms）；stderr 0B，无 `not ok`。`npm run test:e2e` 一次 exit 0——**main 751/751 passed、catalog 38/38 passed，总 789/789**，0 failed/skipped/flaky；全跑到底、无过滤、无重试；JSON 751 执行与 38 执行全部 expected、`maxRetry=0`、`errors=[]`、`all-failures-main/catalog=[]`；wrapper 5,959,803.252ms = **99.33min**（16:52:42.993→18:32:02.797 +08；runner main 5224.5s、catalog 734.6s）。关键用例：FL-26 `master-search-vehicle.spec.ts:45` passed **3,148ms**（整 spec 4/4：4,072/3,148/2,988/3,008ms）；FL-27 `stock-three-pages.spec.ts:545` passed **21,391ms**，retry0；FL-09 `list-ux-a-resize.spec.ts:50` inbound/outbound passed **10,087/10,930ms**；FL-20 `b6i4-resize-performance.spec.ts:27` inbound/outbound passed **36,607/38,344ms**；本轮无失败/无新失败。
- **环境/外部干扰（如实边界）**：unit 按 captain 选择 B（仅 unit）于 08:24:59 启动，允许外部 unit 并发——外部 `.local/billing-r2-work` unit（cmd PID 17720 / tsx PID 41500）与另一外部 unit（cmd PID 32076，10:37:52–12:29:26）部分窗口与本次重叠；unit 窗口五测试端口无监听、未杀/未停/未重试，**原始通过有效但不是独占单负载基线，不作性能/时序基准**。E2E 严格等待：外部 p25/billing E2E 结束、测试根 0 且五端口空闲连续 120s，16:52:36 `STABLE_120S` 后启动；16:52:43–18:32:03 窗口 monitor 仅本次 roots/listeners（主 4313/4314 PID 36500、5176 PID 39548；目录 4312 PID 16540、5175 PID 38924），无外部 root/端口干扰，无 `EADDRINUSE`/`ECONNREFUSED`/unhandled；monitor 为采样、不能证明采样间隙绝无瞬时进程。
- **清理/保护**：main 临时库 `maozhi_test_ffdab324353f5b863d381dd0` ready→teardown dropped；`pre-e2e`/`post-e2e`/`final` 的 `maozhi_test_*` 均 `[]`；初始/pre-unit/post-unit 的外部残留未手工清、不推断属主；目录 helper 无逐库 teardown 行（与 r7 相同），前后/最终为空且 passed。final `test_root_count=0`，listeners 仅 `4311:16332`/`4336:28184`/`5174:16332`、health 200、PID 未变；warm cache 保留未清（1128 files/643,667,278 bytes；mfsu/mfsu-deps 未变）；HEAD 全程 `f86c387a`、tracked clean；验收副本代码/产物未改（仅既有常驻预览 API 因健康探活自然追加日志）；未合并/未推送/未发布/未重建预览。
- **证据完整性**：新证据根 `.local/evidence/p13-wx/l3-final-f86c387a/`（未覆盖 r7）`SHA256SUMS.txt` **59/59** 重算一致，清单列 59 文件 **9,182,348 bytes**，manifest SHA-256 `2956B607F1056C73B11F7DD4E7ECA75D9C7A1FB1714A4CE1A917912096A9B3AB`；runner 报告 `.local/evidence/p13-wx/owner-fields-impl/l3-report-final-r2.md`；独立审计 `.local/evidence/p13-wx/owner-fields-impl/l3-audit-report-final-r2.md`（SHA-256 `faa4284797d0c0fffe3b6788b86aba1b74937a8c7959a3a46926348b55a90fcd`）；t1 报告 `.local/evidence/p13-wx/l3-testfix/implementation-report.md`（SHA-256 `589933b542987acd59c277cb493884f06304dd619068f9a8f97df9760f726d46`，implementation manifest 28/28）；t2 报告 `.local/evidence/p13-wx/l3-testfix/verify-report.md`（SHA-256 `427183c1e9ee2a88a1ba2a378655186e35d7adbb8fa3cd85a5f4f423b79685da`，verification manifest 29/29）。
- **FL 状态与边界（与 L3 结论分离）**：**FL-27 已关闭（测试侧，测试预算；2026-12-26，`f86c387a`）**；**FL-26 已修复、验证通过，按 §1.1 暂留 OPEN（lead 决定；缺修复前旧代码隔离/稳定失败复现数据，关闭依据待用户决定）**，不写已关闭；**FL-09/FL-20 保持 OPEN**，本轮相关用例 passed 仅为未复现，不关闭、不改 50ms 阈值/断言、不自动延伸历史例外。旧 r7 未通过历史保留。**本次 docs-only 提交位于 `f86c387a` 之后，不是新 L3 候选；L3 结论仅绑定 `f86c387a` 的代码/测试字节**；后续改产品/测试/配置须新 SHA 重做完整 L3；未合并/推送/发布/重建预览，用户已看但未正式采用、未授权合并，D6 真机/真实微信合规仍未完成。记录落点：`P13_WX_SPEC` §24.25、`P13_WX_ACCEPTANCE` §29.16、`DECISION_LOG` P13WX-70、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.59、本段与 §2 FL-26/FL-27 行。

## P13-WX 整合候选 `19b715ef` 完整 L3（2026-12-27；**未通过**；U-1 文案 / 环境 / E-1 测试时序 → FL-29）

> 性质：append-only；上方候选 r7 `a3937046`、`f86c387a` 与 r1–r7 历史保留不改。对象为 master `f1a275c8` + P13-WX 候选 `c92122b7` 合并后的**整合线**（新整合候选轮，不改写候选自身 r1–r7 次数）。**L3 未通过；不得写全绿/门B/可合并；同 SHA 不重跑。** 证据在 `.local/evidence/`，不进 Git。

- **对象/范围**：worktree `.local/p13-wx-integration-work`，分支 `codex/p13-wx-integration`；merge 基线 `383f5d9fa58dcbb970bb0e1ee3897db1280b481c` → 修复提交 **`19b715ef649b107d57e88fef773c53c0e1709267`**（单父 `383f5d9f`，tracked clean，未 push）；修复批 12 文件 +113/−62（2 API 源码 `miniapp/docs.ts`、`outbound/rows.ts` + 10 测试）；t2 独立验证 pass（Web 14/14、迁移 API 15/15、p13-wx+custom API 62/62、受影响 E2E 16/16、typecheck/preflight/build 0，仅作 L3 输入）。
- **命令/数字（各一次，主/目录分别记录、分别判定）**：① 完整 `npm run test` **exit 1**——**tests 1982 / pass 1977 / fail 5 / cancelled 0 / skipped 0 / todo 0**；wrapper 6,606.935s（110.12min；2026-12-26 22:55:51.637→2026-12-27 00:45:57.213 +08）；全跑到底、无过滤/重试；unit 窗口有外部 `.local/p25-work` 完整 E2E 并发约 110min（如实记录，未杀；5 失败均静态断言/文件读取，与时间性/负载无关）。② 完整 `npm run test:e2e` **总 exit 1**；wrapper 7,530.061s（125.50min；2026-12-27 01:44:52.147→03:50:22.208 +08）：**main 822 执行 = 821 passed / 1 failed / 0 skipped / 0 flaky，exit 1**（runner 6,625.5s；report duration 6,625,010.909ms；`errors: []`）；**catalog 39/39 passed、exit 0**（903.8s；duration 903,281.545ms），main 失败后仍跑到底；合计 **861 = 860 passed / 1 failed**；`retries=0`、全部 `results.length=1`、`extraArgs=[]`、workers=1；E2E 窗口外部干扰为零、webServer 未超时。
- **5 个 unit 失败与审计归因**：**U-1 产品/整合文案漂移（须修）** `r2-w3-backend-a1.test.ts:75` 命中 4 条「件重桶」，全在 `apps/api/src/features/work-list/commands.ts:229/237/253/260`（`BUCKET_NOT_ALLOWED` 422 可见文案）；P13-WX `41dd4fe8` 引入、候选独有；master 测试 `28262a00` 晚于候选分叉新增、候选 `c92122b7` 无该测试（候选自身 L3 绿不矛盾）；须改产品文案保留错误码/422/细节，不得删/弱化测试或 allowlist。**U-2/U-3 环境** `stock-subviews.test.cjs:87`、`stock-visual.test.cjs:76` CRLF（`i/lf w/crlf`，blob LF，owner w/lf）→ LF 检出。**U-4/U-5 环境** `pa-fixes.test.cjs:378` ENOENT、`structure.test.cjs:27` 缺 Vant；集成 worktree 未 `miniapp:prepare` → `npm run miniapp:prepare`（owner/root 有；忽略目录不入库）。
- **E2E 唯一失败 → FL-29（新登记 OPEN，不关闭）**：`reports-aging.spec.ts:373` P18-7 `timedOut` 90,684ms（retry=0；`waitForResponse` @:422）；trace：前 7.2s 正常、3 个 aging 请求 200/71.7、62.4、45.7ms，点「超 90 天」时下拉入场/重定位、选项仅 active 未 selected、无第 4 个 aging 请求；归 **测试/时序（antd Select 选项点击未提交）**，同族 FL-10/FL-24/T113-F-01/M7，r5 `911886ad` 90,666ms 同机制（r5 补记）；非 API/DB/产品逻辑/外部负载；`master..integration` reports 代码/spec 零 diff；台账原无行。FL-29 行已加入 §2 表（位于 FL-27 之后）；须测试侧加固 + repeat5 后才可关闭，不得 sleep/force/retries/单纯加大超时。
- **额外发现 A-01/A-02/A-03**：**A-01** `check:copy:full` 在 `19b715ef` exit 1/8 命中：`commands.ts` 4 条 + 契约 3 处 4 命中（`packages/contracts/src/work-list.ts:94`、`:101`×2、`miniapp.ts:356`，均 P13-WX 候选独有）；`check:copy --strict` Web exit 0；master `f1a275c8` `--full` exit 0/0 命中；按 R2-10/R2-13 O-7/`R2_COPY_GOVERNANCE` O-7 列入下一修复批。**A-02** 台账缺 reports-aging 行（本收口补 FL-29，补记 r5）。**A-03** 下一轮 L2 增跑 strict/full、`r2-w3-backend-a1.test.ts`、prepare 后 `apps/miniapp/tests/*`、reports-aging 目标用例隔离。
- **既有 FL 本轮状态**：FL-26 相关 `master-search-vehicle.spec.ts:49` passed 3,308ms（同 spec 4/4）、FL-27 `stock-three-pages.spec.ts:545` passed 22,149ms、FL-20 inbound/outbound passed 34,978/35,212ms、FL-09 inbound/outbound passed 11,855/11,930ms；均 retry=0、flaky=0，仅未复现、不关闭。**FL-26 维持 OPEN（已修复验证，关闭待用户）；FL-27 已关闭（测试侧，测试预算；`f86c387a`）；FL-09/FL-20 OPEN；FL-29 新登记 OPEN。**
- **判定与下一步**：**本轮完整 L3 @`19b715ef` 未通过**；无新增运行期业务逻辑/接口/数据正确性回归证据；无证据表明 reports-aging 是产品回归；文案漂移属整合产品问题需修，环境/prep 属工作区；**同 SHA 不重跑**。下一步新整合修复批落**新 SHA**：W3 产品文案 + contracts A-01 文案 → `check:copy:full` 0 命中；reports-aging 测试加固 + repeat5；LF 检出 + `miniapp:prepare`；再在新 SHA 完整 L3 各一次。未合并/未 push/未发布/未重建预览；用户尚未批准合并；D6 未完成。
- **证据**：`.local/evidence/p13-wx/l3-final-integration-19b715ef/`（75 文件、20,981,303 bytes、`SHA256SUMS.txt` 75/75、manifest SHA-256 `9A1B9C92302246A6B523E5368411137AC65E28B7F0B2E8020CB3B0CEBB75BC82`）；runner `.local/evidence/p13-wx/owner-fields-impl/l3-report-integration.md`；独立审计 `.local/evidence/p13-wx/owner-fields-impl/l3-audit-report-integration.md`；t1/t2 `.local/evidence/p13-wx/integration-fix/{implementation-report.md,verify-report.md,verify/}`；本收口报告 `.local/evidence/p13-wx/integration-fix/closeout-report.md`。记录落点：`P13_WX_SPEC` §24.26、`P13_WX_ACCEPTANCE` §29.17、`DECISION_LOG` P13WX-71、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.60、本段与 FL-29 行。

## P13-WX 整合候选 `df9ea418` 完整 L3（attempt2 唯一有效；2026-12-27；**未通过**；唯一失败既有 OPEN FL-04；FL-29 本轮 passed）

> 性质：append-only；上方候选 r7 `a3937046`、`f86c387a`、整合 `19b715ef` 与 r1–r7 历史保留不改。对象为 `5ecc02fb`（docs）之上、运行时 `19b715ef` 之后的**整合修复批2**。**L3 未通过；不得写全绿/门B/可合并；同 SHA 不重跑。** 证据在 `.local/evidence/`，不进 Git。

- **对象/范围**：worktree `.local/p13-wx-integration-work`，分支 `codex/p13-wx-integration`；父 `5ecc02fb9f06ccfc7292c02a0ab415047304e88c` → 修复提交 **`df9ea41834ad542b1ea3788a5462c0999ae5382e`**（单父 `5ecc02fb`，普通修复提交；tracked clean；未 push；远端无 ref 含）；修复批2 4 文件 +19/−10（`commands.ts` U-1 W3 4 条 + `packages/contracts/src/work-list.ts` / `miniapp.ts` A-01 3 处 + `tests/e2e/reports-aging.spec.ts` FL-29 +12/−3）；无 docs/allowlist/迁移/依赖/Web/miniapp 源码改动。
- **attempt1（作废、无 verdict、不计次数）**：08:01:13.752 启动 `npm run test`（目录 `.local/evidence/p13-wx/l3-final-integration-df9ea418/`）；08:48:03.7 wrapper 与整棵进程树突然消失（无 summary、stderr 0B、meta `status=running`）；外部 `p25-stock-query` T31 独占环境隔离窗口 guard 的 `taskkill` 清障；captain 决策保留证据不动（30 files/608,144B，最新 mtime 08:55:35）、让出 P25 窗口；12:27:07 `P25_RELEASED_STABLE_120S` 后新目录 attempt2。**无第 2 次 attempt2 重跑、无同 SHA 常规 L3 重跑。**
- **命令/数字（attempt2，各一次；主/目录分别记录、分别判定）**：① 完整 `npm run test` **exit 0**——**tests 1982 / pass 1982 / fail 0 / cancelled 0 / skipped 0 / todo 0 / suites 1**；`duration_ms 5539394.9843`；wrapper 5,539.949s（**92.33min**；2026-12-27 12:27:27.335→13:59:47.285 +08）；stdout 1,891,934B/stderr 0B；全跑到底、无过滤/重试；unit 窗口无外部重型重叠（P25 guard 12:24:44 STOP、12:25:05 消失；billing unit 14:01:20 才启动）；`19b715ef` 5 条 unit 失败（W3/BackendA1 文案 1 + miniapp 4：CRLF 2 + 缺 Vant 2）本轮全部转绿。② 完整 `npm run test:e2e` **总 exit 1**；wrapper 7,613.935s（**126.90min**；17:57:16.887→20:04:10.822 +08）；启动前严格等外部 billing unit（14:01:20–15:45:13）与 E2E（15:46:56–约 17:55）自然结束、17:57:11 `STABLE_120S`（外部测试根=0、五端口 ≥120s 空闲）：**main 822 执行 = 821 passed / 1 failed(timedOut) / 0 skipped / 0 flaky，exit 1**（runner 6,751.2s；report duration 6,750,580.951ms；startTime 09:57:18.156Z；`errors: []`）；**catalog 39/39 passed、exit 0**（runner 862.0s；duration 861,377.694ms；startTime 11:49:49.346Z；`errors: []`），main 失败后仍跑到底（不短路）；合计 **861 = 860 passed / 1 failed**；`retries=0`、全部 `results` `retry=0`、`workers=1`、`fullyParallel=false`、`grep={}`、`extraArgs=[]`；两套件日志各一次 `Running`。主/目录分别判定，目录全过不能抵销主套件失败。
- **唯一失败 = 既有 OPEN FL-04（同用例/同现象）**：`tests/e2e/app-header-account.spec.ts:4:1`《账号菜单键盘、退出确认与同页锚点焦点》`timedOut` **30,501ms** retry=0（19:45:40.177 +08 起）；`locator.click` 于 `:55:6` 等 `getByRole('dialog').getByRole('button', { name: /取\s*消/ })` 超时；快照 dropdown 仍开、`menuitem "退出登录" [active]`、无 dialog；附件 `test-failed-1.png` 98,712B、`error-context.md` 35,585B、`trace.zip` 6,717,671B。t4 解包 trace：Playwright 5.690s「scrolling into view」致页面下滚、input box y=0 h=21.84、点击点 (1336,10.92)（正常项约 y≈210）、「退出登录」瞬时在视口顶后菜单重锚定保持展开、点击后无 logout 请求；identity/header/spec 相对 `f1a275c8`/`5ecc02fb` 零 diff；前 3 轮同用例 passed 8,397/6,404/7,613ms；失败窗口 API 14 请求全 200/1–8ms/无 5xx。归 **测试/浮层交互时序**（非 API/DB/产品逻辑回归证据）；本轮未重试、未单 spec 隔离/repeat5、无正式根因落账；**FL-04 保持 OPEN、不得关闭，不写产品已修**（台账 §2 FL-04 行已追加本轮事实）。
- **FL-29 本轮转绿属实**：`reports-aging.spec.ts:373` P18-7 **passed 12,352ms retry=0**（同 spec 10/10）；修复后 t1/t2 整 spec 10/10（75.1s/72.5s）、目标 repeat5 5/5（t1 10.5/9.8/9.8/9.8/9.8s；t2 10.3/10.7/10.1/11.0/9.8s，retry0，25 aging 全 200）；新写法与 `6d0fe625` 同 blob `2252f4e0…`，无 sleep/force/retry/超时变化/删断言。按 §1.1 缺「旧写法稳定失败隔离复现」（修复前隔离 repeat5 未做；旧失败 r5 `911886ad` 90,666ms 与 `19b715ef` 90,684ms），审计不代闭；**按 captain 指示：已修复验证通过，按 §1.1 暂留 OPEN，待用户决定**（台账 §2 FL-29 行已追加，不写已关闭）。
- **其余既有 FL 本轮状态**：FL-26 `master-search-vehicle.spec.ts:49` passed 3,525ms（同 spec 4/4：:7 4,023、:89 客户 3,594/货主 3,356ms）—维持 OPEN（已修复验证，关闭待用户）；FL-27 `stock-three-pages.spec.ts:545` passed 21,983ms—保持已关闭（测试侧，测试预算；`f86c387a`）；FL-20 inbound/outbound passed 34,233/34,578ms；FL-09 inbound/outbound passed 11,819/12,439ms—保持 OPEN；均 retry=0/flaky=0，仅本轮未复现、不关闭。无其它失败/skipped/flaky/重试通过项。
- **监控空窗（证据限制，不改判）**：load monitor 18:27:51 因 6h（MaxSeconds=21600）上限自然 STOP；失败 19:45:40 落在空窗内 → **不能宣称 E2E 全窗口外部测试根=0**；18:27:51–20:04:10 无外部重型采样（只见 P25 截图 18:28、billing 合并 18:42–18:58、billing 定向单测 20:04:38 仅 1.2s）；但失败窗口 API 全 200/1–8ms、E2E 全程占用固定端口（main API 4313/4314 PID 24596、Web 5176 PID 33420；catalog 4312 PID 8664、5175 PID 43824）、无 `EADDRINUSE`/被抢/被杀、trace 直接显示浮层/滚动交互机制 → 记证据限制，**L3 未通过结论不变**。
- **证据**：`.local/evidence/p13-wx/l3-final-integration-df9ea418-attempt2/`（**76 文件、17,447,508 bytes**、`SHA256SUMS.txt` **76/76** 复算一致、bad=0、manifest sha256 `98FEBEF7FE5F44355BB33F758C76DA17FE677E5A5E143B22978ABE9FA45FEE71`；含清单 77 files/17,455,196B）；attempt1 原目录未覆盖；main 自建临时库 `maozhi_test_2deabb11dd8a71158277554a` teardown dropped；initial 外部残留 10 个未手工清、post-unit 5 个无本次新增、pre-e2e/post-e2e/final `[]`；启动 `swept 9 stale test/restore databases` 为脚本内建；未人工 DROP/未杀外部。runner `.local/evidence/p13-wx/owner-fields-impl/l3-report-integration-r2.md`；独立审计 `.../l3-audit-report-integration-r2.md`（43.7KB，**verdict=PASS：确认 L3 未通过成立、无新增产品/测试回归证据、无 must-fix；审计 pass ≠ L3 通过**）；t1/t2 `.local/evidence/p13-wx/integration-fix2/{implementation-report.md,verify-report.md,verify/}`；本收口报告 `.local/evidence/p13-wx/integration-fix2/closeout-report.md`。记录落点：`P13_WX_SPEC` §24.27、`P13_WX_ACCEPTANCE` §29.18、`DECISION_LOG` P13WX-72、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.61、本段与 §2 FL-04/FL-29 行。
- **判定与边界**：**本轮完整 L3 @`df9ea418`（attempt2 唯一有效）未通过**；无新增运行期业务逻辑/接口/数据正确性回归证据；唯一失败既有 OPEN FL-04；FL-29 已修复验证通过、按 §1.1 暂留 OPEN 待用户决定；FL-26 OPEN；FL-27 已关闭；FL-09/FL-20 OPEN；**同 SHA 不重跑**。外部漂移：root `master` 由 `f1a275c8`→`4afe9987e51eb9a4572d281a2a4eb128e4ec2b0b`（P25 17:03 merge + 17:04 docs，非 `df9ea418` 祖先；merge-base 仍 `f1a275c8`），整合不基于最新 master；若要合并需先再整合 P25（候选 vs P25 重叠约 10 文件）→ 新 SHA → 新完整 L3；4311/5174 PID 16332→29840（17:15:14 外部重启；当前预览非 `df9ea418` 构建、不能作候选验收证据），4336 PID 28184 未变；candidate `c92122b7` clean；验收副本未动；未合并/未 push/未发布/未重建预览；用户未批准合并；D6 未完成。下一步未定（lead/用户决定）：可选 FL-04 测试侧加固 + 整合最新 master `4afe9987` + 新 SHA 完整 L3，或冻结候选/等待。**本次 docs-only 新 HEAD（直接父 `df9ea418`）不是新 L3 候选或通过依据。**

## P25 库存查询页优化（2026-12-26 T12 阶段，append-only；不关闭 FL-09/FL-20）

| 观察 | 用例/位置 | 首跑 | 隔离/重跑 | 归类与证据 | 结论/状态 |
|---|---|---|---|---|---|
| **FL-28（新观察；OPEN/待重复验证；未关闭）** | `tests/e2e/stock-three-pages.spec.ts` 的 P17 查询组合搜索长用例（T13 完整 spec 运行） | 默认单测 30s 下 35 passed / 1 failed，该 P17 用例耗时约 33.6s 撞 30s 超时，无稳定产品断言差异（`p25-t13-three-pages.log`） | 两次隔离在 30s 总超时下于不同等待点中断（`p25-t13-p17-isolate*.log`）；同文件不改测试/产品，以 runner `--timeout=60000` 重跑 36 passed（P17 30.2s，8.5m；`p25-t13-three-pages-t60.log`） | 测试/环境慢用例导致超时（非 V-04 产品回归证据，无代码/断言放宽、无 retries/固定 sleep）；T8 早前同文件 36/36 通过 | **OPEN/待验证**；未做 repeat5，不关闭/不称 L3；最终完整 L3 观察；当前只登记观察，不修改旧 spec、不增加 retries 或提高仓库默认阈值 |

- 边界：本次 T13 的 P25 spec 18/18、回归 17/17、`check:preflight`/`build` 已通过；`stock-three-pages` 的 30s 超时观察仅作治理记录，不是 P25 产品缺陷，也不以 `--timeout=60000` 重跑结果替代最终 L3 或关闭 FL-28。历史 FL-09/FL-20 保持 OPEN，不继承例外。

### FL-28 关闭（P25 T16，2026-12-26；append-only，不修改历史行）

| 证据列 | 内容 |
|---|---|
| 首跑失败 | T13 默认 30s：`stock-three-pages.spec.ts` 35 passed / 1 failed，P17 用例 33.6s 撞 30s 超时；T14 独立默认 30s 两次 timeout（一次 32.94s），无稳定产品断言差异；旧日志 `.local/evidence/p25/t16-old-failure-*.log`、`p25-t13-three-pages.log`、`p25-t13-p17-isolate*.log`。 |
| 重试/隔离 | 隔离同用例 60s 通过：T13 `--timeout=60000` 整文件 36/36；T14 60s 两次 pass（一次 25.329s）；不将这些重跑当 L3，仅归因测试超时。 |
| 修复 | `b9c72bfd`（P25 T16）：仅 `tests/e2e/stock-three-pages.spec.ts` 的 P17 单条用例体加 `test.setTimeout(60_000)` + 注释（+3 行）；不改全局配置/产品/断言，不加 sleep/retries/放宽断言。 |
| repeat5 | T16 修复后同用例 `--repeat-each=5` **5/5 pass**（27.0/20.3/23.8/17.1/17.4s，总 2.4m）；`stock-three-pages.spec.ts` 默认 runner 30s 下整文件 **36/36 pass**（5.6m，P17 22.6s），`.local/evidence/p25/t16-new-single.log`、`t16-new-repeat5.log`、`t16-new-three-pages.log`、`t16-summary.md`。 |
| 状态 | **CLOSED（2026-12-26，test-only timeout 超时治理）**；FL-28 为旧长用例测试超时，无产品缺陷/无断言差异；不关闭 FL-09/FL-20；最终完整 L3 仍须在包含本修复的新候选 SHA 上执行，L3 未通过前不写 L3/验收/合并。 |

### P25 R3 的 FL-20 观察（2026-12-27，append-only；不改 FL-20 状态）

- 候选 `69eec3dd`；第三次完整 L3（预算例外）主套件唯一失败：`b6i4-resize-performance.spec.ts:27` outbound 连续十次拖拽/保存，断言 `:58` `longTask >50ms` 收到 `[{duration:104,startTime:8649.5}]`；同 spec inbound 通过，列宽/10次保存断言通过；主套件 840 passed/1 failed/0 flaky，目录 39/39，P25 spec 20/20，单测 1354/1354。证据 `.local/evidence/p25/l3-r3/e2e-artifacts/main/b6i4-resize-performance-*/`、`.local/evidence/p25/l3-r3/R3-summary.md`。
- **FL-20 保持 OPEN，不关闭**；本次失败与既有 FL-20 同族（该 spec inbound/outbound 长任务 >50ms 性能阈值，历史已有多次观察）。P25 未改 outbound 拖拽/性能逻辑；无 P25 回归证据。用户 2026-12-27 批准方案 A：仅对本 R3 的 FL-20 作一次性例外验收，不写全绿、不关闭 FL-20、不延伸其他 FL/批次/第四次 L3；50ms 阈值/断言未改、未重试、未重跑同 SHA。

- **2026-12-27 合并后记录**：用户批准合并并推送，最终验收基线 `4f99656a` 已以 `--no-ff` 合入 master（merge `e984e5d5`）并推送 origin/master（核对一致）；合并后仅 docs 收尾，不改产品/测试、不重跑 L3。FL-20 保持 OPEN、FL-09 OPEN；本 P25 R3 FL-20 观察不改写 R3 未通过记录。


## P13-WX 最终整合 `9320da53` 完整 L3（2026-12-28；**未通过**；2 条新首跑失败 → 新登记 FL-31 / FL-32；FL-04/FL-26/FL-27/FL-29/FL-30/FL-09/FL-20 本轮 passed 仅单轮、不关闭）

> 性质：append-only；上文 `19b715ef`、`df9ea418` 等历史与计数保留不改。FL 编号统一（本收口，docs-only）：P13 原 `FL-28`（`reports-aging.spec.ts:373`）改 **FL-29**；master P25 的 `FL-28`（`stock-three-pages` P17 超时，CLOSED）不变。新登记 **FL-31**（cycle-counts-schedule:397，OPEN）、**FL-32**（shell-p12:77，OPEN）、**FL-30**（stock-three-pages:1215，已修复验证通过、暂留 OPEN）。证据在 `.local/evidence/`，不进 Git。

- **对象/范围**：worktree `.local/p13-wx-integration-work`，分支 `codex/p13-wx-integration`；HEAD **`9320da53b5a83ac543e9957b2fc736670b203170`**（单父 `724177e844d1062170a1b3c89fd757e7570aba8d`；仅 `tests/e2e/stock-three-pages.spec.ts` **+13/−3** 的 test-only 提交；tracked clean；未 push）；后续 docs-only 收口提交为直接父 `9320da53` 的新 HEAD，**不是新 L3 候选**。提交链：`cbbcf54e`（docs；代码 `df9ea418`）→ `81ba898d`（FL-04 测试加固，`tests/e2e/app-header-account.spec.ts` +24/−4）→ `c141120a`（`--no-ff` merge master `4afe9987`，父 `81ba898d`+`4afe9987`，9 冲突语义解决）→ `724177e8`（P25 继承文案清理 3 files +3/−3）→ `9320da53`（FL-30 多选加固）。
- **最终整合完整 L3 @`9320da53`（t3 一次；t4 独立只读审计）→ 未通过**：`npm run test` **exit 0；tests 1992 / pass 1992 / fail 0 / cancelled 0 / skipped 0 / todo 0**；`duration_ms 5887279.6633`；wrapper **98.13min**（2026-12-28 09:16:19.845→10:54:27.726 +08）；stdout 1,908,079B/stderr 0B；全跑到底无过滤/重试；unit 窗口无外部重型重叠（外部 billing r8 unit 09:14:48 已结束、09:16:20 检测到本次 heavy 后 reset、未启动其 E2E）。`npm run test:e2e` **总 exit 1**，wrapper **129.23min**（10:54:30.647→13:03:44.417 +08；10:54:30.640 gate immediate busy=False ports= roots= rootCount=0；无并发实际 E2E、webServer 未超时）：**main 842 = 840 passed / 2 failed / 0 skipped / 0 flaky，exit 1**（runner 6,876.2s；report duration 6,875,654.248ms；`errors: []`）；**catalog 39/39 passed、exit 0**（runner 876.9s；duration 876,439.008ms），main 失败后仍完整跑到底；合计 **881 = 879 passed / 2 failed**；`retries=0`、全部 result `retry=0`、`workers=1`、`fullyParallel=false`、`grep={}`、`extraArgs=[]`。主/目录分别记录、分别判定，目录全过不能抵销主套件失败。**同 SHA 不重跑。**
- **新失败 1 → FL-31（新登记 OPEN，不关闭）**：`tests/e2e/cycle-counts-schedule.spec.ts:397:1`《循环盘点新建抽屉：720px 四段、范围/层、日期禁未来、冲突名与 409 兜底》`failed` **13,409ms** retry=0（11:13:32.554 +08 起）；`expect(locator).toHaveCount(0)` on `.ant-select-dropdown:visible`，Received 1，Timeout 5000ms，14 次解析均 1；位置 `expectSelectClosed`（`:85:62`）← `chooseSelectOption`（`:98:9`）← `:434:3`（先在前一下拉已关后点开「计量方式」，选「按件重盘点」后期待下拉关闭）。快照：抽屉仍开、combobox `[expanded][active]`、listbox 两项（aggregate `[selected]`、bucket 未选）、摘要仍「按包数和吨数盘点」、无错误/无提交。trace：Playwright `scrolling into view if needed` 把窗口 `scrollTop 0→267`，rc-trigger 把下拉 `inset top 231px→498px` 重锚；点击按旧 box（x:1092,y:0,w:320,h:32）/point (1252,16) 落空 → 无 onSelect、下拉保持打开、值不变、无请求。同 spec 其余 2 条 passed（`:128` 40,664ms、`:508` 26,952ms）；失败窗 API 43 条全 200/1–92ms。归 **测试/浮层交互时序（高置信；同 FL-04 族）**；非旧 FL-23 失效点（FL-23 是同用例旧行号 `:360` 的 240s 超时、卡日期选择器 Escape 后；本轮在更早的 `:434` 计量方式选择、抽屉仍开；**FL-23 不因此关闭，也不可拿 FL-23 例外覆盖本轮**）；spec/`cycle-count`/共享 `BusinessList` 相对 master 零 diff，P25 三轮与本轮前 P13 有效轮该用例 all passed → 无 merge 回归证据、首次失败；未隔离/repeat/未修复。证据 `.local/evidence/p13-wx/l3-final-integration-9320da53/e2e-artifacts/main/cycle-counts-schedule-*/`（png 136,114B/error-context 53,355B/trace 7,753,252B）、`all-failures-main.json`、`e2e-artifacts/report.json`、`suites/main.log`、`e2e-api.log`；`owner-fields-impl/l3-report-integration-r3.md` §3.3、`l3-audit-report-integration-r3.md` §4。
- **新失败 2 → FL-32（新登记 OPEN，不关闭）**：`tests/e2e/shell-p12.spec.ts:77:1`《P12-6 折叠 64：七组图标、hover/focus/click/键盘浮层、active 与跳转》（断言 `:154:87`）`failed` **12,068ms** retry=0（12:17:53.290 +08 起）；`expect(locator).toBeFocused()` on `popupFor('库存').getByRole('link',{name:'库存概览',exact:true})`，Expected focused/Received inactive/Timeout 5000ms，13 次解析到 `<a href="/stock" aria-label="库存概览">…</a>`；上下文 `:145` Escape 关浮层→`:150` 聚焦「库存」组标题→`:152` press Space→`:153` 浮层 visible 通过→`:154` toBeFocused 失败。trace：Space 后浮层 DOM `ant-zoom-big-enter-prepare` 已存在且 Playwright visible 判定通过（视觉首帧约 +0.22s 才出现）；rc-menu `useAccessibility` 收到合成 Enter 后 `raf(...,5)` 5 帧后寻焦 + `tryFocus` 再下一帧 focus；最终 LI 已带 `ant-menu-item-active` 而 `<a>` 始终 inactive；同 spec 其余 5 条 passed（`:48` 6,240ms、`:157` 12,087ms、`:196` 5,738ms、`:232` 9,283ms、`:295` 5,377ms）；无 JS/React 未捕获错误、失败窗 API 16 条全 200/1–102ms。归 **浮层键盘焦点交接时序（倾向测试/环境交互时序；可能既有 rc-menu/Space shim 无障碍偶发，正式产品/测试归类待隔离）**；`sidebar-menu/**`、`apps/web/config`、`shell-p12.spec.ts` 相对 master 零 diff；非 merge 回归、非旧 `shell-p12:232` 等已关闭项；未隔离/repeat/未修复。证据 `.local/evidence/p13-wx/l3-final-integration-9320da53/e2e-artifacts/main/shell-p12-*/`（png 214,904B/error-context 15,357B/trace 6,698,490B）、`all-failures-main.json`、`report.json`、`suites/main.log`、`e2e-api.log`；`owner-fields-impl/l3-report-integration-r3.md` §3.3、`l3-audit-report-integration-r3.md` §5。
- **其余失败/跳过/flaky**：main 仅上述 2 条非 expected、无 timedOut/skipped/中断；catalog 0；unit 0；无重试通过项。catalog.log 中一条 `/api/v1/catalog/versions/2/publish → 500` 为目录负向用例预期（spec 39/39 passed），不是失败项。
- **FL 目标本轮原始事实（全部 retry=0；仅单轮通过、不关闭任何 FL）**：FL-04 `app-header-account.spec.ts:4` passed **8,593ms**；FL-30 `stock-three-pages.spec.ts:1215` passed **5,337ms**（同 spec 36/36）；FL-27 `:546` passed **22,458ms**；**FL-29**（原 P13 FL-28）`reports-aging.spec.ts:373` passed **12,922ms**（同 spec 10/10）；FL-26 `master-search-vehicle.spec.ts:49` passed **3,421ms**（同 spec 4/4）；FL-09 inbound/outbound passed **11,889/12,308ms**；FL-20 inbound/outbound passed **35,534/35,705ms**。状态：**FL-04 保持 OPEN（本轮 passed、不关闭）；FL-23 保持 OPEN；FL-30 OPEN（已修复验证通过、按 §1.1 暂留、待用户）；FL-31/FL-32 新登记 OPEN；FL-26 OPEN（暂留）；FL-27 保持 closed（测试侧）；FL-09/FL-20 OPEN；FL-28(P25) CLOSED 不变；FL-29（P13 reports-aging）暂留 OPEN 待用户。**
- **环境/证据/清理/保护**：只读 monitor 09:16:20→13:04:21 **442 样本、30s、无 >45s 空洞**；unit/E2E 窗口仅自有测试根与端口（main API 4313/4314 PID 25940、Web 5176 PID 24716；catalog 4312/5175），结束 testRoots=0、五端口空闲；monitor 不计量全机 CPU/内存（证据限制，不改判）。冻结证据 `.local/evidence/p13-wx/l3-final-integration-9320da53/` **86 文件（含 manifest）/28,084,166 bytes**、`SHA256SUMS.txt` **85 条复算 85/85、bad=0**、manifest SHA-256 **`851474ACEF8BC5FD8AA8252E2C9A733FE8749716844AE54EBB38E1B00666150D`**。main 自建临时库 `maozhi_test_197bf37ed7585f9477f647f7` teardown dropped；initial 12 个外部/历史残留只读记录未手工清；final `[]`；启动 `swept 9 stale` 为脚本内建；未人工 DROP/未杀外部。root `master`=`origin/master`=**`4afe9987e51eb9a4572d281a2a4eb128e4ec2b0b`** + 原 3 untracked（`0`、两份 BILLING 文档）未动；candidate `c92122b78b9ef248e365825fafeab62a527dff9c` clean（自身 L3 证据仍有效）；预览 4311/5174 PID **29840**、4336 PID **28184** 未动；验收副本未动；LF w/crlf 0（3563 files/w-lf 3429/w-text 134）、Vant 466 文件/`button/index.js`、真实 node_modules；未 `npm ci`/setup/prepare；未合并/未 push/未发布/未重建预览；D6 未完成。
- **独立审计（t4）**：verdict PASS（只读）——确认 runner 记录与「本轮完整 L3 未通过」成立；两失败均为新增首跑失败、非既有 FL 目标、非已接受例外；无 P25/merge 耦合或共同产品回归证据；无 must-fix；未重跑 L3/隔离、未改产品/测试/证据/环境；建议新登记两条 FL（本收口已落 FL-31/32 OPEN）、后续隔离/repeat 后测试侧加固（shell 视结果产品/测试二选一）、新整合 SHA 完整 L3 一次；不建议直接按旧 FL 例外放行。**审计 pass ≠ L3 通过。**
- **判定/下一步/边界**：**完整 L3 @`9320da53` 未通过**（主套件 840/842，2 条新首跑失败 FL-31/FL-32；catalog 39/39、unit 1992/1992）；**不写通过/全绿/门B/可合并；同 SHA 不重跑**；无新增产品/测试回归证据；FL 状态见上；采用/合并未定；下一步未定（lead/用户）：可选对 FL-31/32 隔离取证 + 测试侧加固（不得 sleep/force/retry/删断言/放宽）→ 新 SHA 定向/独立验证 → 新整合 SHA 完整 L3 一次，或冻结独立候选/由用户在被如实告知两条新失败后明确决定是否例外；不自动同 SHA 重跑、不自动合并/推送/重建预览。**最终 docs HEAD** = 记录本段的 docs-only closeout 提交（直接父 `9320da53`），完整 SHA/文件清单见 `.local/evidence/p13-wx/final-consolidation/closeout-report.md` 与 `git rev-parse HEAD`；本次 docs-only 未跑测试/E2E/构建/L3，新 docs HEAD 不是新 L3 候选或通过依据。记录落点：`P13_WX_SPEC` §24.28、`P13_WX_ACCEPTANCE` §29.19、`DECISION_LOG` P13WX-73、`IMPLEMENTATION_PLAN` 补记、`PRODUCT_MASTER` 补记、`TEAM_TEST_GOVERNANCE` §31.62、本节与 §2 FL-04/FL-26/FL-27/FL-29/FL-30/FL-31/FL-32/FL-09/FL-20 行。

---

## P13-WX 最终整合 `e97f7f5f` 完整 L3（2026-12-28；**通过**；有界 flaky 专项 A：FL-31 键盘选择 + 动画期锚点测试修复、FL-32 原条件隔离后按裁决 A 仅测试等待；t7 独立验证 PASS、t4 独立审计 PASS；无新 FL、不关闭任何 FL）

> 性质：append-only；上文 `9320da53` 未通过轮、FL-31/FL-32 新登记事实及其余历史保留不改。本轮只追加事实：**L3 通过 ≠ FL 已关闭 ≠ 可合并/已采用**。证据在 `.local/evidence/`，不进 Git。

- **对象/SHA 链/范围**：worktree `.local/p13-wx-integration-work`，分支 `codex/p13-wx-integration`；最终整合 SHA **`e97f7f5f8ea98751114850452288c2f2df91278d`**（父 `c5b5bbbecd70068f1e2d764f67f8679a7d0a4b96`；tracked clean；未 push、未合并）。链：`0b77f38cda20b9526fc409da1c960f57369b08fd`（docs 收口 `9320da53`）→ `37332c7fb838e750af6e0c934afeaa0b8d300977`（FL-31 键盘选择/正断言，仅 `tests/e2e/cycle-counts-schedule.spec.ts` +27/−5）→ `c5b5bbbecd70068f1e2d764f67f8679a7d0a4b96`（FL-32 等待入场稳定，仅 `tests/e2e/shell-p12.spec.ts` +8/−2）→ `e97f7f5f8ea98751114850452288c2f2df91278d`（FL-31 helper 锚点去 `:visible`，仅 `tests/e2e/cycle-counts-schedule.spec.ts` +5/−1）。`0b77f38c..e97f7f5f` 仅上述 2 个 E2E 测试文件 **+39/−7**；产品/API/契约/脚本/配置/依赖/docs 零 diff；`shell-p12.spec.ts` blob `ffe275156bae108b55e44d315a0dbb0a32810d03` 在 c5b5bbbe 与 e97 相同。全轮 `workers=1`、`fullyParallel=false`、`retries=0`、`extraArgs=[]`、标准 Playwright 配置（main timeout 30000/catalog timeout 60000）未改；累计新增行 39，扫描 `waitForTimeout|sleep|setTimeout|retry|retries|force:true|.skip|.only|fixme|timeout:` 命中 0。
- **FL-31（首败→修复→第二失效点→最终修复→判定）**：① 首败 @`9320da53` 完整 L3 `cycle-counts-schedule.spec.ts:397`（现 `:423`）选「按件重盘点」后旧 `expectSelectClosed` 对 `.ant-select-dropdown:visible` 5s 超时、实得 1；trace 显示自动滚动使 rc-select 下拉重锚、click 按旧 box 落空（测试/浮层交互时序，非 API/业务证据）。② `37332c7f` 仅测试：`chooseSelectOption` 改走 rc-select 键盘通路 `ArrowDown`/`Enter`，新增选项/active 落点、`.ant-select-content` 显示值提交、`expectSelectClosed` 正断言，原业务/URL/chips/摘要/409 等断言全保留。首版中间调试误用 `.ant-select-content-value` 在筛选 Select（`:274`）导致中间失败，经探针确认 antd 6.7 显示值节点为 `.ant-select-content`（文本/title）后修正；该中间失败附件保留在 `fl31-fixed-whole-cycle-spec.attachments/`，非原断言/产品问题。③ t2 独立 verifier 在 `c5b5bbbe` 整 spec 首跑 `:150`（现 `:154`）helper `targetIndex=-1` 失败：冻结 trace `appear-prepare 39742.858 → toBeVisible 39744.459 通过 → appear-start 39754.192/39757.245 根 0×0（CSS scale(0)）且选项在 DOM → allInnerTexts 39755.057 对 :visible 空集`；t2 同发 `:150` repeat5 5/5（非确定性），红证据为冻结 trace。④ `e97f7f5f` 仅将 dropdown 锚点改为 `.ant-select-dropdown:not(.ant-select-dropdown-hidden)`（+5/−1，1 行选择器 +4 行注释）；排除 hidden 类、入场动画全程保持匹配，options/active/selected 读取不再依赖 `:visible`，自动重试 `toBeVisible` 等目标真实可见，旧浮层由前置 `expectSelectClosed` 排除，无 sleep/timeout/retry/force/Home。⑤ 修复后证据（全 exit0、retry0、0 failed/flaky）：t6 实现者 `:154` repeat5 5/5 + repeat10 10/10 + 整 spec repeat5 中 5 次 = **20/20**；`:423` **10/10**；整 spec repeat5 **15/15**；t7 独立 @`e97f7f5f`：整 cycle spec **3/3**、`:154` repeat5 **5/5**、`:423` repeat5 **5/5**；最终 L3 整 spec **3/3**（`:154` 27,656ms、`:423` 14,648ms、`:534` 23,015ms，retry0）。t6 的 `t6-fl31-case150-repeat5.*` 为沿用旧行号的 `No tests found` exit1（harness 参数错，非测试失败，保留原件）。⑥ **隔离缺口/状态**：修复前旧 helper baseline @`0b77f38c` `--repeat-each=10` **10/10 passed**；`c5b5bbbe` 旧锚点 repeat5 **5/5 passed**——均未稳定复现旧红；§1.1 对测试修复要求「旧写法稳定失败」的复现数据缺失。**FL-31 记 OPEN（已修复验证通过，按 §1.1 暂留 OPEN 待用户决定）**，不写已关闭；重试未用（retries=0）；首败、冻结 trace、中间失败与修复后 repeat5/repeat10/整 spec/L3 证据链齐全，缺口如实保留；用户明确决定关闭时可再登记后关闭。残余：新锚点依赖 antd 6.7 rc-trigger 关闭浮层带 hidden 类或卸载（由 `expectSelectClosed` 守护），未来升级需复核；与既有 FL-23 不同失效点，FL-23 保持 OPEN。
- **FL-32（隔离→裁决 A→验证→维持 OPEN）**：首败 @`9320da53` L3 `shell-p12.spec.ts:77`（断言 `:154`）Space 后浮层 visible 通过但首项链接 `toBeFocused` 5s 超时、实得 inactive；rc-menu 5-rAF 寻焦 + zoom-big 入场慢帧。**原条件隔离**：@`0b77f38c` 未改代码 `shell-p12.spec.ts:77 --repeat-each=5` **5/5 passed**、无失败附件，未稳定复现产品 focus 缺失；不改产品。lead 裁决 **A**（否决 B/Home）：`c5b5bbbe` 仅 `tests/e2e/shell-p12.spec.ts` +8/−2，Space 后提出 `inventoryPopup`，等 `toBeVisible()` 且 `not.toHaveClass(/ant-zoom-big-(enter|appear)/)` 再做原首项 `toBeFocused` 断言；原键盘打开→焦点首项要求逐字保留，无 sleep/timeout/retry/force/Home，未降 a11y。验证：t1 目标 repeat5 **5/5**、整 spec **6/6**；t7 独立整 spec **6/6**、`:77` repeat5 **5/5**；最终 L3 整 spec **6/6**（`:77` passed 6,817ms retry0）。**FL-32 维持 OPEN**：A 仅为测试等待界面稳定，非 rc-menu 一帧 focus 竞态的因果/产品修复；慢入场/长会话可访问性残余风险仍在，不写产品已修、不关闭；若后续再出现同类 focus 失败不得以本轮 A 通过视为已修复，需另立产品/可访问性范围。
- **最终整合完整 L3 @`e97f7f5f`（t3 一次；t4 独立只读审计 PASS）→ 通过**：
  - `npm run test`：**exit 0**；`tests 1992 / pass 1992 / fail 0 / cancelled 0 / skipped 0 / todo 0`，`duration_ms 5857059.4416`；wrapper **97.63min**（2026-12-28 15:13:28.776→16:51:06.404 +08）；stdout 1,908,294B/stderr 0B；failing markers 0；全跑到底无过滤/重试。
  - `npm run test:e2e`：**总 exit 0**；wrapper **122.60min**（16:51:09.400→18:53:45.424 +08）；stdout 638,277B/stderr 3,594B（仅 WebServer/Node 环境警告）。**main 842/842 passed**（0 failed/skipped/flaky，exit0，6,470.9s；report duration 6,470,410.195ms，start 16:51:10.284 +08；expected 842/unexpected 0/skipped 0/flaky 0；errors []；retry `{0:842}`；workers1/fullyParallel=false/retries0/timeout 30000）；**catalog 39/39 passed**（0 failed/skipped/flaky，exit0，884.6s；duration 884,092.12ms，start 18:39:01.253 +08；expected 39/unexpected 0/skipped 0/flaky 0；errors []；retry `{0:39}`；timeout 60000）；catalog 在 main 正常结束后完整运行到底、未短路。**合计 881/881 passed**，全 result retry=0；`extraArgs=[]`；无失败附件（`all-failures-main.json=[]`、`all-failures-catalog.json=[]`，两份 `.last-run.json` 均 passed/failedTests=[]）。
- **FL 相关原始通过（均单轮、retry0；不据此关闭任何 FL）**：FL-04 `app-header-account:4` passed 8,248ms；FL-30 `stock-three-pages:1215` passed 5,338ms（整 spec 36/36）；FL-27 `stock-three-pages:546` passed 24,006ms（整 spec 36/36）；FL-29（原 P13 FL-28）`reports-aging:373` passed 11,999ms（整 spec 10/10）；FL-26 `master-search-vehicle:49` passed 3,143ms（整 spec 4/4）；FL-09 `list-ux-a-resize:50` inbound/outbound passed 10,844/11,335ms；FL-20 `b6i4-resize-performance:27` inbound/outbound passed 34,778/34,192ms。**状态**：FL-04 OPEN；FL-23 OPEN；FL-26 OPEN（已修复验证、暂留待用户）；FL-29 OPEN（已修复验证、暂留待用户）；FL-30 OPEN（已修复验证、暂留待用户）；FL-09/FL-20 OPEN；FL-27 已关闭（测试预算，保持不变）；P25 FL-28 已关闭（`b9c72bfd`，保持不变）；**FL-31 OPEN（已修复验证通过，暂留待用户决定）；FL-32 OPEN**；**本轮无新 FL**。
- **环境/证据/保护**：unit gate 15:11:18.508→15:13:23.153 连续五端口空、testRoots=0，stableFor=124s，STABLE_120S 后 15:13:28.776 启动 unit；unit end 16:51:06.404 → watcher 16:51:07.196 见 exit0 → GATE_IMMEDIATE 16:51:09.235 busy=False/ports=/roots=/rootCount=0 → E2E 16:51:09.327 启动，两轮无重叠。monitor 428 samples（15:13:43→18:53:42，30s）：unit 190 异常 0（仅预览+自有 2 测试根）、E2E 238 异常 0（仅预览+自有预期端口）、窗外 0；无外部重负载或抢端口证据；30s 采样为证据边界。main 自建临时库 `maozhi_test_98f537faafdd74d735abebd5` teardown dropped；initial/final `maozhi_test_*` 均 `[]`。冻结证据 `.local/evidence/p13-wx/l3-final-integration-e97f7f5f/`：**90 文件（含 manifest）/11,905,138 bytes**，`SHA256SUMS.txt` **89 条复算 89/89、bad=0、missing=0**，manifest SHA-256 **`C7BDD86CFFB4A1AAE3F45A86C93C7F142E4DE84EC8BCCB99DE46BB883DDD058C`**；无失败 trace/test-failed/error-context。保护未动：root `master`=`origin/master`=`4afe9987e51eb9a4572d281a2a4eb128e4ec2b0b` + 原 3 untracked（`0`、两份 BILLING）保持；候选 `.local/p13-wx-owner-fields-work` `c92122b78b9ef248e365825fafeab62a527dff9c`（branch `codex/p13-wx-owner-fields`）clean、其自身独立 L3 仍有效且未被采用；验收副本 `.local/p13-wx-acceptance/runtime.json` mtime UTC `2026-12-25T09:42:55.6370819Z` 未变；常驻预览监听/PID 4311=29840、4336=28184、5174=29840 未动；E2E 端口 4312/4313/4314/5175/5176 结束时空闲；未合并/未 push/未发布/未重建预览。
- **独立审计（t4，只读）与停止条件**：**PASS（无阻断发现）**。t4 独立读取原始 stdout/report.json/catalog.json/日志/哈希/git/monitor/保护对象，全部与 runner 记录一致；确认 unit 1992/1992、main 842/842、catalog 39/39、0 failed/skipped/flaky、retry 全 0、config workers1/retries0；catalog 在 main 后实跑到底；证据 90 文件/11,905,138B、89/89 复算；monitor 428 samples 无异常；wrapper/monitor/watcher PID 均退出；e97 相对 0b77f38c 范围仅 2 个测试文件 +39/−7、无产品/配置/依赖变动。**停止条件逐项**：最终新 SHA 完整 L3 一次 → 满足；再出现新的经审计非产品 flaky → **未出现/未触发**（本轮 L3 0 failed/flaky）；产品回归 → **无证据/未触发**；不得重试/放宽断言/降 a11y/扩范围 → 满足；不改候选/验收/不合并/不推送 → 满足。**未触发硬停止 B、不采用 `c92122b7`（候选保持原已审/冻结保护状态）**；A 收尾 L3 通过，进入 docs-only 收口。**非阻断观察/残余**：辅助摘要 `e2e-full.summary.txt` 夹带部分 catalog API 日志行，独立以原始日志与 JSON 交叉一致，不影响判定；monitor 为 30s 采样非内核连续审计；FL-31/32 均为测试侧稳定化非产品因果修复。typecheck/preflight/build/copy-full/copy-strict/diff-check 为 t1/t6/t7 阶段证据（t7 独立：typecheck 37.6s、preflight 47.4s、build 80.6s、copy-full 1701/0、copy-strict 963/0、diff-check 0，均 exit0），非 L3 或本次 docs-only 重跑。
- **三个结论/边界/下一步**：① **L3 是否通过：通过**（仅 `e97f7f5f` 代码/测试字节；unit 1992/1992、E2E main 842/842 + catalog 39/39 = 881/881，全 exit0/retry0；同 SHA 同条件不重跑）；② **FL 是否关闭：未关闭任何 FL**（FL-31 OPEN 已修复验证通过、暂留待用户；FL-32 OPEN；其余既有状态不变；单轮通过不关闭）；③ **是否可合并/已采用：否**——未合并/未 push/未发布/未采用，合并仍须用户明确批准。**L3 通过 ≠ FL 已关闭 ≠ 可合并/已采用。** **最终 docs HEAD** = 记录本段的 docs-only closeout 提交（直接父 `e97f7f5f`），不是新 L3 候选或通过依据；L3 结论只绑定 `e97f7f5f`；后续若改产品/测试须落新 SHA 并重做完整 L3。本次 docs-only 未跑测试/E2E/构建/L3，仅只读核对与证据哈希复算。记录落点：`P13_WX_SPEC` §24.29、`P13_WX_ACCEPTANCE` §29.20、`DECISION_LOG` P13WX-74、`IMPLEMENTATION_PLAN` 补记、`PRODUCT_MASTER` 补记、`TEAM_TEST_GOVERNANCE` §31.63、本节与 §2 FL-31/FL-32 行；收口报告 `.local/evidence/p13-wx/final-bounded/closeout-report.md`。

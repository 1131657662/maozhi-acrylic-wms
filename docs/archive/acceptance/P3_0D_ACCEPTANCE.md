# P3-0d 月度硬关账/重述 — 验收记录

> 批次：P3-0d（040 会计期间/关账快照/重开 + 关账后写入守卫 + 关账月建单守卫 + Web 期间页签）
> 状态：**已按用户授权以 `--no-ff` 合并 master：merge `4bf50e0`（parents `c1d5a6e` + `c8cf3f8`），代码 HEAD `c8cf3f8`（产品代码 `5873c2a`），origin/master 同步 `4bf50e0`**；合并后收尾在 `codex/p3-0d-closeout`（仅 docs/.dsh）。
> 日期：2026-12-01。评审：t4 独立验证 **verdict=pass**（findings 见 §5）。
> 关联：`DECISION_LOG`「P3-0d 月度硬关账/重述」P3D-1…19、`IMPLEMENTATION_PLAN` 批次表、[P3_0D_SPEC.md](../../P3_0D_SPEC.md)、`AUDIT_FINDINGS` AF-P3-0D-1…4。

## 1. 交付范围

| 项 | 内容 | 归属 |
|---|---|---|
| **040** | `accounting_periods`（period=YYYY-MM、open/closed、closed_at/by、reopened_at/by、reopen_reason、version）+ `accounting_period_snapshots`（版本/时间/合计）+ `accounting_period_snapshot_lines`（仓/货主/商品包吨）；up/down，down 有数据拒绝 | t1 |
| **关账/重开 API** | `POST /accounting-periods/{period}/close`（有效业务日 pending 入/出库 → 422 返回数量/单号；成功 closed+快照+审计；同键重放、换键重复 409）；`POST /{period}/reopen`（原因 2–500 字 + `confirm:true`；保留 version 与历史快照；重复开 409）；`GET /accounting-periods`、`/current`、`/{period}`（状态/待确认单号/全部快照摘要） | t1 |
| **写入守卫** | 所有新增/移动 `stock_journal.effective_date` 的入口在同一事务内按期间升序锁期间行再校验 closed，已关账 409 `PERIOD_CLOSED`、零写入；覆盖入库确认、出库确认/发货、撤销（含批量）、数量更正、日期更正（移出+移入）、库存调整、盘点回写（差异+盘盈）、未入账改业务日期；与关账共用 app_meta 写锁 + 期间行 FOR UPDATE | t2 |
| **建单守卫** | 入库创建、出库计划创建在占号/INSERT 前按解析后的业务日期（显式或默认）校验；关账月 409、零写入（不占号/不落单）；开放月/默认行为不变；重开后允许 | t6 |
| **Web** | 系统维护页第三个页签「会计期间」（不新增侧栏/路由）：月份列表、期间详情、关账二次确认（pending 时拦截说明+单号表、确认禁用不发请求）、重开原因+勾选确认、关账记录版本与按仓汇总、409 中文原因 | t3 |
| **文档/契约** | 契约 `accounting-periods.ts`、OpenAPI/ENDPOINTS、`P3_0D_SPEC`、`DECISION_LOG`、本验收、`.dsh`、`AUDIT_FINDINGS` | t1/t3/t5 |

明确不做：关账通知/导出/打印/审批流、多用户/RBAC、跨期间自动重排（重述只以新版本表达）、P3-0e、P2-6、B9。

## 2. 提交链（分支 `codex/inventory-period-close`）

| 提交 | 内容 |
|---|---|
| `53ecc03` | t1：040 迁移 + 会计期间/关账/重开/查询 API + 契约 + OpenAPI + API/迁移测试 |
| `a50fb55` | t2：`accounting-periods/guard.ts` + 9 类写入入口守卫 + 并发测试；4 个迁移测试因 040 成为最新迁移多一次 down（断言未改） |
| `491f604` | t3：Web 系统维护页「会计期间」页签 + `period-close.spec.ts`（4 例）+ impact-map + 文档 |
| `5873c2a` | t6：入库/出库建单守卫（409 零写入）+ `accounting-period-create-guard.test.ts`（3 例）；t2 守卫测试改用直写模拟存量数据 |
| `c8cf3f8` | t5：本验收 + PRODUCT_MASTER/IMPLEMENTATION_PLAN/AUDIT_FINDINGS/DECISION_LOG/.dsh（仅文档） |
| `4bf50e0` | **合并提交**：用户授权 `--no-ff` 合并 master（parents `c1d5a6e` + `c8cf3f8`），origin/master 同步；合并后收尾在 `codex/p3-0d-closeout`（仅 docs/.dsh） |

## 3. 功能验收清单

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 040 up/down/up；期间格式/状态/关账必填/快照版本唯一/孤儿行拒绝；有数据拒绝回退 | 通过 | `accounting-period-migration.test.ts` 1/1；t4 复验 |
| 2 | 合法月校验（非法 422、未来月 422）；允许关当前月 | 通过 | `accounting-period.test.ts` 3/3 |
| 3 | 关账前 pending 入/出库按**有效业务日**统计；422 返回每类总数与单号/包吨、零写入 | 通过 | 同上；`data.pending` 断言 |
| 4 | 关账成功写 closed、按仓/货主/商品包吨快照（= 期间末日截止库存）、审计；同键重放不新增快照、换键 409 | 通过 | 同上；t4 独立 as-of 交叉核对：快照逐行 = `GET /stock/as-of` 期间末日、关账/重开不改 `stock`/`stock_journal` |
| 5 | 重开：原因+二次确认、写 open、保留 version 与全部历史快照；重复重开 409；重开补单再关生成 v2，v1 不重算 | 通过 | 同上（v1/v2/v3 与快照版本断言） |
| 6 | 写入守卫覆盖每个入口：确认/发货/撤销/数量更正（默认与显式关账月 409、显式开账月允许）/日期更正（移出、月内、移入）/调整/盘点/未入账改日期；零写入与库存指纹 | 通过 | `accounting-period-guard.test.ts` 9/9 |
| 7 | 并发：关账 vs 确认/撤销/日期更正；写入先提交则计入快照，关账先提交则写入 409 | 通过 | 同上三组并发用例 |
| 8 | 建单守卫：入库/出库创建显式关账月 409、不占号/不落单；默认日期与开放月 200；当前月关账后默认创建 409；重开后同幂等键可建；改业务日期到关账月 409 | 通过 | `accounting-period-create-guard.test.ts` 3/3 |
| 9 | Web 页签：列表/详情/关账二次确认/pending 拦截/重开原因+勾选/409 中文/1440+1280 无横滚；禁用词 0 | 通过 | `period-close.spec.ts` 4/4；截图 `.local/evidence/p3-0d-period-close-{1440,1280}.png`（不进 Git） |
| 10 | 单用户、无新增侧栏/路由；审计 `accounting-period.close/reopen`（target_kind/target_no）；原始值与 UUID 不展示 | 通过 | API 测试 + Web E2E + t4 只读复核 |

## 4. 验证与 L3 证据

**定向 API（t4 独立复验 16/16）**：关账 3 + 040 迁移 1 + 写入守卫 9 + 建单守卫 3。
**L0**：`npm run check:preflight` 通过（typecheck 全 workspace；`check:copy` 0 命中、禁用词 0；design-tokens 新增 0；hover-tooltip 裸 DOM title 0）。
**构建**：`npm run build` 通过（严格类型检查 + Web 生产构建）。

**L3（t4 在代码 HEAD `5873c2a` 执行，主/目录分别运行、分别判定）**：

| 套件 | 命令 | 结果 |
|---|---|---|
| 完整单测 | `npm run test` | **816/816 pass** |
| 完整 E2E 主套件 | `npm run test:e2e`（主配置） | **397/397 pass（44.9m）**，exit 0 |
| 完整 E2E 目录套件 | `npm run test:e2e`（目录配置） | **20/20 pass（4.5m）**，exit 0 |

flaky 0，两套件 exit 0。计数核对：上一批完整 test 800 → +16（本批四个测试文件）＝816；主套件上一批 393 → +4（`period-close.spec.ts`）＝397；目录套件不变 20。

**本收尾未重跑完整 L3**：t5 只改文档/.dsh，代码与测试字节未变；按「同 SHA 同条件只允许一次常规 L3」纪律，沿用 t4 在 `5873c2a` 的 L3 结论，不重复全量。本批为文档收尾批，按 L0 + 构建执行；L1 各批记录：t2 14 spec/40 passed、t3 三 spec 13/13（两次，见 FL-12）、t6 26 spec/79 passed。

**边界**：以上是本机自动化与本地合成/临时库证据；不等于实体设备、生产或现场验收。

**预览库 schema 与 040 迁移决定（合并后核对，2026-12-01）**：

| 库 | 当前 schema | 040 状态 | 决定 |
|---|---|---|---|
| 预览克隆 `maozhi_preview_ee33f6c8441a55c0`（`.local/mysql/fixed-preview.json`） | 最高 `040_accounting_periods`（039/038 均在列） | **已应用**：`state='applied'`，`accounting_periods`/`accounting_period_snapshots`/`accounting_period_snapshot_lines` 三表存在；`stock` 127 行 / 4637 包 / 1393.1562 吨不变 | 由队长/用户在合并后用 `.local/preview-040-migrate-admin.ts` 执行 `migrateUp`，迁移前备份 `.local/preview-before-040.sql`；本收尾批只读核对、未写库。预览服务进程早于合并启动，需按既有预览约定重启后才会加载合并后的会计期间 API/页面（收尾时点 4311/5174 未监听）。 |
| 开发样本库 `maozhi_dev_sample` | 最高 `031_inbound_line_evidence` | **未应用**（032–040 均未应用） | 与既有批次一致：不默认升级开发样本库；升级需单独立项（备份 + 指纹 + 用户确认），不在本批范围。 |

040 的迁移正确性由测试库/E2E 临时库的 up/down/up 与约束测试（`accounting-period-migration.test.ts`）以及预览克隆实际迁移共同覆盖；未在开发样本库执行。

## 5. t4 findings 处理（AF-P3-0D-1…4）

| ID | 级别 | 问题 | 处理 | 状态 |
|---|---|---|---|---|
| AF-P3-0D-1 | 中 | t6 改变建单语义后，`DECISION_LOG` P3D-9/P3D-13 与 `P3_0D_SPEC` §5/§6 仍写「建单不拦/未做建单即拒绝」 | P3D-9/P3D-13 标已废弃并注明被 P3D-17（建单守卫）取代；规格 §5 增加建单守卫行、§6 改为「关账月建单/改日期 409」；本验收记录 t2 守卫测试用直写模拟 040 前存量数据的原因（API 已不能建出关账月 pending 单，确认/发货守卫保留为防御纵深） | **已修（本收尾提交）** |
| AF-P3-0D-2 | 低 | `guard.ts` 的 `PERIOD_CLOSED` 文案对建单场景说「不能新增或移动该月库存流水」，未区分单据 | 不随收尾改产品代码（改文案会产生新 SHA 并需重跑 L3）；登记待文案批统一为「该期间已关账，不能再新增或变动该月单据与库存流水」 | 计划内（文案批） |
| AF-P3-0D-3 | 低 | `GET /accounting-periods` 先并入全部已落库期间再截断 24 个月：超出窗口的已关账月份没有 UI 入口（详情 API 仍可访问） | 不随收尾改读模型/UI（需月份选择器设计）；登记待 Web 期间列表批增加「更早月份」入口或分页 | 计划内（Web 批） |
| AF-P3-0D-4 | 低 | Web 建单页未预先感知关账月：关账月仍可打开新建表单，保存时由 API 409 返回中文原因（t6 之后） | 不随收尾改 Web（属建单页交互优化）；登记待 UI 批在日期字段旁提示并禁用提交，或提前禁用建单入口 | 计划内（Web 批） |

## 6. 已知边界

- **重述不做级联**：重开旧月份并补单后再关账生成新版本快照；更晚已关账期间的历史快照仍按原关账时点保留，不做自动重算/重排。
- **无有效业务日的 pending 单据不参与关账拦截**（同 P3-0b 截止库存待确认口径）；历史/种子行不归月。
- **快照口径 = 期间末日截止库存**（读 `stock_journal.effective_date`，不读当前 `stock`）；补录次月流水不改变旧版本快照。
- **确认/发货守卫为防御纵深**：t6 后关账月无法再通过 API 建单，t2 的确认/发货 409 只在升级前存量 pending 单据或直接改库时可达（测试以直写模拟）。
- 不做关账通知、导出、打印、审批流、RBAC；不做 P3-0e、P2-6、B9。

## 7. 结论与合并状态

**代码完成、构建通过、本机完整测试与 E2E 通过、t4 独立评审 pass，已按用户授权以 `--no-ff` 合并 master：merge `4bf50e0`（parents `c1d5a6e` + `c8cf3f8`），代码 HEAD `c8cf3f8`（产品代码 `5873c2a`），origin/master 同步 `4bf50e0`。** 合并后收尾在 `codex/p3-0d-closeout`（仅 docs/.dsh），不再合并 master。FL-11 仍 OPEN（非本批路径，t4 L3 未复现），本批不宣称解决；AF-P3-0D-1 已修，AF-P3-0D-2/3/4 保留为计划内（文案批/Web 批）。

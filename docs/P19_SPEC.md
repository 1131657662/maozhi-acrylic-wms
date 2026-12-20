# 库存组定稿还原与整改施工合同（P19_SPEC）

## R1 生效补充（2026-12-20；F11/F12/F03 相关口径）

> 本节由 R1-W0 写入；只补充 R1 对库存组页面的正确性口径，不改 P19 已合并布局/已验证结果；与旧文冲突处以本节及 `DECISION_LOG` R1-13/R1-07 为准。

- **F11 默认视图→“查截止库存”**：从库存默认视图/查询入口生成截止库存链接时必须基于生效查询，保留货主、仓库等来源条件；当前视图不能承接时明确提示原因，不得静默丢失条件后打开全仓/全货主结果。
- **F12 选中项隔离**：库存/列表勾选按用户 + 列表 + 真实业务范围（含货主/仓库/查询条件/层）隔离；盘盈与盘亏、入库与出库不共用选中项；排序、翻页、筛选、清空、导出及返回详情后选中语义一致；不得因 R1 改动造成表格位移或布局回退（U-10 留 R2）。
- **F03 截止库存**：库存组的截止库存/导出若调用 `stock/as-of`，遵循 R1-07 自动重算/关账规则（全部层用关账快照；单层自动按流水重算并标注；单层显式关账 422 提供切换入口；不把合并数当分层、不把缺依据显示 0）。
- **状态**：R1 已实现（`5d08f687` F03、`417872e7` F11/F12）、t16/t17/t19 独立验证通过、t20/t23 评审 pass；未执行完整 L3/合并/推送，低残余见 [R1_ACCEPTANCE.md](R1_ACCEPTANCE.md)。

> 状态：**2026-12-15 实现/验证/评审/设计复评完成（T30 r2/T35/T37 pass）；P0/P1/P2 32/32 关闭；T8/T11 findings 全部关闭；P18 已合并 master `2a73e1b2`；master 现为 P18 收尾 docs `efcfbf20`；P19 已合入 master（merge `f7e5a794`，代码树 `50d8de53` 未变）；L3 R2（`fe2fa290`）未通过（单测 1121/1121；E2E 主 680/686、目录 22/22；5 项测试侧已修 T39/T40/T41、1 项既有 FL-09 OPEN）；第 3 次 L3（R3，`ae1f5e2b`）单测 1121/1121、E2E 主 684/686（仅既有 FL-09：inbound 56ms、outbound 60ms；exit 1）、目录 22/22，按用户 P19-22 例外不写全绿、候选可交付、不自动合并；最终候选 = 本次 T45 docs 提交；P19 未合并 master/未 push/预览未重建。** 本文件定义 P19「库存组定稿还原与整改」的批次边界、逐项对照、冲突处置、API/契约/唯一迁移 060 与验收矩阵；**不表示 L3 通过、合并授权或生产验收**。验收记录见 [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md)；不变量与残差见其 §6/§7。
>
> 基线：**`master d0626ed2`**（P17 已合并）。迁移 **118 个文件（59 up + 59 down）、最新 059**；本批**唯一迁移 060**；页面计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**。**不新增 Web 路由/侧栏/权限点/角色**；不新增 UI 库/字体/图表库/服务端出图依赖。
>
> 设计/交互/体验基准：`.local/evidence/stock-review/2026-12-13/final/index.html`（SHA-256 `356CF268973AD38FAAC46029880FEE63B338F0CD20DB1B5C984710EC708E7275`）及同目录 `README.md` / `INDEX.md` / `img/`；**数据正确性基准**：`DOMAIN_RULES.md`、已确认决策与 P17 仍生效规则。原型只作设计/交互参考，不复制源码、演示数据、角色切换、内存读数、模拟写入或禁用按钮背后的假操作。
>
> 审查依据（只读证据，不进 Git）：`.local/evidence/stock-implementation-review/2026-12-14/HANDOFF.md`、`REPORT.md`、`html-comparison/REPORT.md`、`html-comparison/index.html`（22 组对照）、`html-comparison/html/results.json`、`sample.json`、`probe.json`、`changed.xlsx` 与截图。当前实现基线为 `master d0626ed2`，与报告复核的 5174/4311 预览版本一致（响应头 d0626ed2）。
>
> **编号冲突已裁决（2026-12-14，用户选择 A）**：报表分析组保留 **P18**（`.local/p18-work`，`codex/p18-reports`，`DECISION_LOG` P18-1…P18-15，不建 060）；本库存组整改使用 **P19**（本文件、`P19_ACCEPTANCE`、`DECISION_LOG` P19-1…P19-17）。两批合同文件不再同名；迁移 060 仅本批使用。报表组 worktree 不在本批修改范围。
>
> **执行状态（2026-12-15 T9；T38 合并态；T42 L3 R2 更新；T44 L3 R3；T45 P18 收尾 docs 并入）**：基线 `master d0626ed2`；分支 `codex/p19-stock-remediation`；P19 代码 **`6ca3ad7d`**、当前代码树 **`50d8de53`**（含 T39/T40/T41 测试修复；T9 closeout docs `da0f5ccb`）；**P18 已合并 master `2a73e1b2`（L3b：单测 1101/1101、主 656/656、目录 22/22；证据 `.local/evidence/p18-l3b/`）；P19 已合入 P18 master 为 merge `674f5d39`**（冲突仅 3 处文档：`IMPLEMENTATION_PLAN`/`PAGE_INVENTORY` 保留 P18+P19 两段、`openapi.json` 合并后重生成；`.umi` 经 `npm run setup -w @wms/web` 重新生成后 preflight/build 通过）；**master 现为 P18 收尾 docs `efcfbf20`（docs-only；改 `P18_ACCEPTANCE`/`P18_SPEC`/`E2E_FLAKE_LEDGER`/`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PAGE_INVENTORY`/`PRODUCT_MASTER`）；P19 已合入 master 为 merge `f7e5a794`（parents `7f4681cd` + `efcfbf20`；仅 `IMPLEMENTATION_PLAN`/`PAGE_INVENTORY` 两处文档冲突保留 P18+P19 两段；代码树仍 `50d8de53` 未变）**；**迁移 120 文件（60 up + 60 down）/最新 `060_display_scheme`**；**40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**；T8 needs_revision → T23 pass；T11 needs_revision → T25 R2 needs_revision（R2-01 low）→ T35 pass（`6ca3ad7d`）；T37 增量 pass；T30 r2（`6350f7cf`）L0/build 0、API 42/42 + 23/23、完整基线主 88/87（T31 修）、扩展 45/44（T31/T33 修）、最终定向 stocktake 7/7、cycle 5/5、stock-three-pages 32/32、aging 4/4、T33 组合 36/36、T34 2、T36 4+3；**L3 R2（合并候选 `fe2fa290`）未通过：完整单测 1121/1121 exit 0；E2E 主 686 tests 680 pass/6 fail（4994.7s）、目录 22/22（381.7s）；6 失败为 cycle-counts-schedule:102/360（共享状态/时序）、list-ux-a-resize:50（既有 FL-09，OPEN）、stock-as-of:1403（时序）、stock-three-pages:1320（共享状态）、web-lists:40（测试漂移）；无新增产品缺陷被证明**；**T39 `b02b1639`（cycle schedule 3/3、组合 22/22）/T40 `0412b6cb`（web-lists+three-pages 41/41）/T41 `50d8de53`（stock-as-of 27/27、repeat5 5/5）测试侧修复**；**用户 2026-12-15 批准第 3 次完整 L3（预算例外）并接受既有 FL-09 例外（P19-22）。第 3 次 L3（R3，候选 `ae1f5e2b`，代码树 `50d8de53`）：完整单测 1121/1121 exit 0；E2E 主 686 tests 684 pass/2 fail（仅既有 FL-09：`list-ux-a-resize` inbound 56ms、outbound 60ms；4899.6s，exit 1）、目录 22/22（403.3s，exit 0）；T39/T40/T41 修复在完整默认顺序生效；无新增产品/确定性/共享状态失败；FL-09 保持 OPEN、FL-20 本轮通过不关闭；按用户 P19-22 例外：不写全绿、候选可交付、不自动合并**；**L3 R3 结果仍绑定代码树 `50d8de53`**；最终候选 `P19_FINAL_CANDIDATE_SHA` = 本次 T45 docs 提交后（代码树 `50d8de53`，代码未变）；**P19 未合并 master、未 push、预览未重建**（当前 4311/5174 由 P18/master 预览进程 PID 5332 占用，branch=master、head=`efcfbf20`，非 P19；本批未重建）。详见 [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md) 与 `DECISION_LOG` P19-20/P19-21/P19-22/P19-23/P19-24。

## 0. 状态口径、术语与优先级

### 0.1 状态分层（不得混用）

| 层级 | 本文件写法 |
|---|---|
| requirements 定稿 | 本文件（2026-12-14 T1）只改 `docs/**`；未写产品/测试/迁移代码，未 commit/push |
| 代码完成 | 实现提交落在 `codex/*` 分支；本文件当前统一为「未实现（待 P19）」 |
| 构建通过 | `npm run check:preflight`、`npm run build`、定向 API/单测、定向 E2E 的实际退出码与数字 |
| 浏览器验证 | 1440×960 与 1280×800 同场景截图、实际 PNG/Excel 回读与原生 Excel 打开视觉核对；只存 `.local/evidence/p19/` |
| 生产验收 | 生产数据、真实权限、并发、打印/设备、现场确认；**本批不声称** |

### 0.2 对照编号与优先级

- 本文件使用 **P0-xx / P1-xx / P2-xx** 统一编号；P0/P1/P2 与审查报告的「P1/P2」不是同一编号，映射见下表。
- 每项必须在本文件 §3 有「证据、当前实现、差异、整改动作与文件、验收方法、验收结果」六要素；「验收结果」在 T1 统一为 `待实现（P19）`，实现后由验收记录回填，不得在代码/测试/浏览器证据缺失时写通过。
- 新增/改名测试文件必须同步 `tests/e2e/impact-map.json`；无映射按 fail closed 处理。

| 本文件优先级 | 定义 | 审查报告来源映射 |
|---|---|---|
| **P0** | 数量、范围、身份、文件内容正确性；对外提供数量/图片/导出前必须修复 | 报告 `REPORT.md`「P1 · 对外提供库存数量前修复」#1–#8 中的范围/选中/清单/截止/版本部分 + `HANDOFF.md`「先处理会报错数、发错货品的问题」#1–#3；报告 #8 的匹配一致性拆入 P0-07，完整综合搜索能力拆入 P1-01 |
| **P1** | 定稿核心操作与配置能力；不改变数据口径但必须补齐才能称完成 | `html-comparison/REPORT.md` §1/§2/§5 的并排核对、显示方案与图片配置、按已选查截止、型号候选、Excel 格式；报告 #8 的综合搜索扩展、#10 显示方案、#11 密度中的功能部分 |
| **P2** | 页面/密度/连续录入/重量恢复与保真回归 | 报告 `REPORT.md`「P2 · 连续作业与通用显示」#9–#11、HANDOFF 其余入口与子页、`html-comparison` §3 页面矩阵；重量建议/恢复按既有业务规则在 P2 恢复并定边界（见 §4.7） |

### 0.3 证据与结论边界

- `REPORT.md` 的浏览器验证使用 Chromium、正式预览静态资源和隔离仓管员界面，所有 API 在浏览器内拦截回放；函数验证使用内存替代数据库读操作；**不等同于真实数据库并发、生产或完整回归**。
- `html-comparison/REPORT.md` 的原型验证在 Chromium 实际打开最终 HTML 运行，仅调整读写路径；其截图/结果只说明原型脚本完成，**不构成正式版通过项数**。
- P17 既有证据（临时库双尺寸截图、`P17_ACCEPTANCE.md`、L3 R2 单测 1091/1091、主套件 635/638、目录 22/22）只作为回归基线引用，**不能当作 P19 重跑结果**。
- **既有 FL-09/FL-20 仍为 OPEN**；P17 的 FL 例外接受不等于 L3 通过、不等于 FL 关闭、**也不自动作为 P19 的合并授权或跳过测试的依据**。P19 合并与推送仍需用户另行明确批准。

## 1. 范围、路由、不变量与不做项

### 1.1 一句话

在不改变库存身份、聚合、流水、权限、事务、幂等与审计口径的前提下，按 2026-12-13 最终 HTML 与 2026-12-14 独立审查，修复库存组 11 页的**选中—数量—图片—导出**范围一致性，补齐定稿核心操作/配置，恢复盘点重量建议与恢复，完成页面密度与连续录入跨页整改；唯一新增迁移 **060**。

### 1.2 11 个路由（不新增、不删除、不改可见性）

| # | 路由 | 入口 | 页面类型 |
|---:|---|---|---|
| 1 | `/stock` | 侧栏·库存概览 | 总览 |
| 2 | `/stock/query` | 侧栏·库存查询 | 列表/查询 |
| 3 | `/stock/as-of` | 侧栏·截止库存 | 查询（只读） |
| 4 | `/stocktakes` | 侧栏·库存盘点 | 列表 |
| 5 | `/cycle-counts` | 侧栏·循环盘点 | 列表 + 日程 |
| 6 | `/exceptions` | 侧栏·异常包台账 | 列表 |
| 7 | `/stock/warehouses/:code` | 概览仓库卡/查询仓库条（隐藏） | 详情 |
| 8 | `/stock/products/:code` | 查询商品行/仓库详情（隐藏） | 详情 |
| 9 | `/stocktakes/new` | 盘点列表「新建盘点」（隐藏） | 表单 |
| 10 | `/stocktakes/:id` | 盘点列表（隐藏） | 详情 |
| 11 | `/cycle-counts/:id` | 循环盘点列表（隐藏） | 详情 |

侧栏库存组 6 项与顺序不变：库存概览 → 库存查询 → 截止库存 → 库存盘点 → 循环盘点 → 异常包台账。侧栏总计 23 项（2/2/6/7/3/3），报表分析 7 项。**API 只读端点/参数扩展见 §5，不新增 Web 页面路由（含隐藏）。**

### 1.3 必须守住的不变量

1. **路由/侧栏/权限/角色**：40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表；只有 admin / operator 两角色；不新增 Web 路由（含隐藏）、侧栏项、权限点、角色、组织或审批。`apps/web/config/routes.ts`、侧栏与权限点相对 `d0626ed2` 零 diff。
2. **唯一迁移 060**：迁移从 118 文件/最新 059 变为 **120 文件（60 up + 60 down）/最新 060**。060 只包含本文件 §5.10 定义的内容（通用显示方案版本/头表 + `weight_source` 列）；**严禁另建 061/第二个迁移**。若实现确需 060 之外的库对象/列，立即停下报告队长，不得自行扩号。
3. **库存身份与写链**：不改库存键/桶键（仓库 + 货主 + 商品；桶键 + 批次/等级/具体件重克）、`stock_aggregate`、`stock_buckets`、`stock_journal`、`StockBalance`、库存聚合/流水、盘点回写事务、锁序、幂等键、审计动作与字段。所有查询/导出/出图/清单解析/型号候选读接口零写入。写链只允许现有盘点/循环读数保存接口增加 `weightSource` 校验与持久化（§5.7）；显示方案保存是独立 admin 配置写，审计动作见 §5.4/§5.5，不触碰库存。
4. **业务身份**：货主 = 来货方，客户 = 收货方；单据/库存/流水不得无货主；新单不预选默认货主；界面、图片、导出零「供应商」；不展示货主编码、UUID、内部 ID、`batchId`、snapshot hash、库值；业务商品编码取 `external_code`，缺失显示「未记录」；内部 `code` 只作接口/URL 定位，不进界面主标签、客户图或导出（旧参数兼容除外）。
5. **数量口径**：包数与吨数独立累计；聚合层按包/吨、实桶层按件/实际件重；1 件 = 1 包仅用于合计展示；影子桶不计；可发 = 在库 − 待发，允许负数并标「计划缺口」；待确认单据不进入截止库存合计/导出；未分配到批次的待发不可填零、不可按比例拆分；零库存是有效结果（§4.8）。
6. **不硬编码**：不写死货主、仓库、商品、货主编码、型号或演示名称；不按显示名合并库存；分组/分行不改变计算粒度；字段/单位/精度只用现有常量与 token；不引入新 UI 库/字体/图表库。
7. **旧能力不丢**：P17 已交付且仍有效的能力必须保留并通过回归：三工作表/legacy 8 列/CSV、关账快照与按流水重算、`versionToken`、待确认不入账、服务端分页（50/100/200）、跨搜索已选（修订后范围见 §4.1）、保存视图 `kind=stock` 与列 key、列设置/冻结/排序/分页、Peek、调整二次确认、详情返回来源、键盘 Enter/Tab/Esc、角色守卫、写链事务/审计、旧 URL/参数、旧测试与旧断言；不以「原型未画」为由删除。
8. **显示方案与权限**：显示方案只决定「在可见/可导出集合内显示什么」，**不授予字段权限**；有效字段 = 全局 AND 货主能力；隐藏/不可导出字段不得进入列表、客户图或 Excel；管理员维护公共方案；仓管员只可临时调整自己的查询展示与客户图内容，不影响他人、不持久化为公共方案。
9. **owner capability schemaVersion**：由 `1` 升级为 `2`（新增 `display` 段，§5.5）；**v1 版本继续可读且按「继承通用显示方案」解释**；旧单绑定版本、历史配置、计量/目录/审计口径不变；不得因升级重算库存或历史单据。
10. **原型边界**：演示数据、角色切换、样本开关、内存读数、禁用按钮背后的模拟写入、演示货主/仓库名、固定演示时间、浏览器本地方案作为公共配置（原型行为）均不得进入产品；正式版使用真实登录角色、真实数据、真实服务端持久化与真实写入链。
11. **状态与证据分离**：代码完成、构建通过、浏览器验证、生产验收分开记录；不以 L2/截图/代码完成冒充生产验收；不自行 merge/push。

### 1.4 明确不做项

- 不做多租户、组织权限、复杂 RBAC、权限点配置、多级审批、角色切换。
- 不做跨仓调拨、跨仓抵销、预占/锁定量、在途库存、自动补货、批次成本、标签打印、件级追溯。
- 不做 B9 打印配置/积木模板、PDA/小程序端侧、新报表中心、页内报表 tabs、新保存视图体系、新 Web 路由/侧栏/隐藏页。
- 不做历史单据迁移、旧 ERP 未完成单据承接、生产连接/生产写入/样本库造数、其他迁移编号。
- 不新增「导出已选」接口；不新增服务端出图接口/依赖；不把客户图改为服务端渲染。
- 不引入新 UI 库/字体/图表库；不改变库存身份/聚合/流水/关账/重述/月单口径；不把截止重算称作「关账原件」。
- 不把原型公式当成正式 Excel 交付方式；正式 Excel 保持服务端权威静态值（无公式）。
- 不删除/放宽断言、不加固定 sleep/retries/fixme 掩盖失败；不为截图改测试基础设施或写开发样本库。

### 1.5 旧能力与旧断言保留策略

| 旧能力/旧条款 | P19 处理 |
|---|---|
| P17 三工作表/legacy 8 列/CSV、关账快照/重算、待确认、`versionToken` | 保留；P19 只增强令牌覆盖、预览服务端全量分组与 Excel 格式（§4.6/§5.6/§5.2） |
| `kind=stock` 保存视图、列 key/列宽/排序/分页、`schemaVersion` | 保留；不改 localStorage key 与 `WEB_LIST_VIEW_SCHEMA_VERSION`；显示方案另建服务端方案，不替代列设置 |
| 旧 URL/参数（`warehouse`/`product`/`owner`/`layer`/`page`/`scope`/`productList`/`listMode`/`fragments`/`keyword` 等） | 保留；新参数并存，旧参数语义不悄然改变；旧测试断言不删，失效断言先登记证据 |
| 详情返回 `returnTo`、流水返回、键盘、Peek、调整二次确认、角色守卫、写链/幂等/审计 | 保留并回归；两详情双击互链与返回按 §3 P2-08 回归 |
| 旧 E2E/API 断言 | 不删除；失效断言先证明旧写法稳定失败或规格变更，再同步；测试代码改动与产品同等评审/登记 |
| 跨搜索已选（P17-14）、客户图（P17-15）、无 060（P17-22）、D3 窄口径（P17-3/P17-13）、分行限单货主单商品（STOCK_GROUP_V2_SPEC §4.2/§5.2） | 按 §4 修订并在 `DECISION_LOG` 标注被 P19 修订/取代；**历史原文保留不删**（§4.10） |

### 1.6 本次 docs-only 变更范围

- 新建：`docs/P19_SPEC.md`。
- 修订：`docs/DECISION_LOG.md`（新增 P19 段、旧条目标注修订）、`docs/STOCK_GROUP_V2_SPEC.md`、`docs/STOCK_PAGE_SPEC.md`、`docs/STOCKTAKE_SPEC.md`、`docs/P3_0E_SPEC.md`（异常包核对摘要/循环列表筛选指针）、`docs/P5_3_SPEC.md`（owner capability v2 指针）、`docs/IMPLEMENTATION_PLAN.md`（P19 批次表）、`docs/PRODUCT_MASTER.md`、`docs/PAGE_INVENTORY.md`。
- **不改** `apps/`、`packages/`、`tests/`、`apps/api/migrations/`；不写产品/测试/迁移；不 commit/push。

## 2. 证据索引与样本基线

### 2.1 审查证据

| 证据 | 路径 | 用途 |
|---|---|---|
| 交接结论与先处理问题 | `.local/evidence/stock-implementation-review/2026-12-14/HANDOFF.md` | 三大先处理问题、按定稿补齐、同样本验收、交付要求 |
| 正式实现复核（11 项） | 同目录 `REPORT.md` | #1–#11 当前实现位置、复现、边界；六入口/五内部页判断 |
| HTML 与正式实现差异 | 同目录 `html-comparison/REPORT.md` | 同样本任务、22 组判断、其他入口、导出文件、按业务动作验收 |
| 22 组对照索引 | 同目录 `html-comparison/index.html` | 22 组名称/状态/说明；左图最终 HTML、右图正式前端或 P17 留存 |
| 隔离样本 | 同目录 `html-comparison/sample.json` | 中新 7 款 9 行、两仓 219 包 65.8998 吨的同样本基线 |
| 复现数据 | `probe.json`、`requests.json`、`changed.xlsx`、各截图 | 同合计换明细、未提交条件、范围扩大等反例 |
| P17 验收/合同 | `docs/P17_ACCEPTANCE.md`、`docs/STOCK_GROUP_V2_SPEC.md` | 已交付能力、残余 R-06 等、P17 条款原文 |

### 2.2 同样本基线与关键反例（合成样本，不是生产常量）

- 中新货主：龙山库 003、006、012 + 茂智A库 003 → **3 款、4 行、89 包、26.8540 吨**；从已选移除茂智A库 003 后 → **3 款、3 行、76 包、22.9140 吨**；003 跨仓为 37 包、11.1500 吨，待发 2 包、0.6000 吨，可发 35 包、10.5500 吨。
- 加成 `26A-101`（批号/等级分行）：示例为 **21 件、6.9604 吨**（同一商品全量/整款数值以固定夹具为准；HTML 高频三页规则示例为整款 45 包、14.8724 吨，仅作范围变化反例，不与 21 件样本混算）。
- 单一仓库 1 包/0.2509 吨被错误带入另一仓 3 包/1.0632 吨 → 必须修复为 1 包/0.2509 吨（`scope.png`）。
- 同仓同货主两款合计 3 包/0.9000 吨，1 包↔2 包及吨数互换后合计不变，旧版本仍被接受 → 修复后必须 409（`probe.json`/`changed.xlsx`）。
- 关键输入样例：`003`、`1003`、`169 3.3 re`、`中新 003`、`加成 26A-101`、全角/半角、乱序片段、同码跨货主、清单待选/缺项/零库存、第 201 行。

## 3. 完整对照矩阵（HTML 定稿—当前实现—差异—整改动作—验收）

> 「当前实现」行号/文件以 `master d0626ed2` 为准；路径根 Web 为 `apps/web/src/features/`，API 为 `apps/api/src/features/`。同一问题在多个报告出现时合并为一个编号并在「证据」列全部列出；完整覆盖映射见 §3.4/§3.5。验收结果列在 T1 统一记 `待实现（P19）`。

### 3.1 P0 · 数据/范围正确性（对外提供数量前必须修复）

| 编号 | HTML 定稿功能/正确性要求 | 证据 | 当前实现 → 差异（基线 d0626ed2） | 整改动作与文件 | 验收方法（API/单测/E2E） | 验收结果 |
|---|---|---|---|---|---|---|
| **P0-01** | **统一选择**：表格勾选与行尾加入已选是同一选择状态；稳定身份 = 货主+仓库+商品+层（分行/桶行记录其底层行集合）；选中栏显示行/款/货主/包吨；表头全选、行尾操作与左侧勾选互相同步；勾选/批量不位移；清空需确认；**不新增导出已选** | HANDOFF 1；REPORT #1；22 组 1/2/3；HTML REPORT §1「勾选商品」、§5.1 | `components/BusinessList/table.tsx:318–350` 勾选为当前页局部状态，变更筛选清空；`stock/workspace.tsx:464–479` 行尾「加入已选」走另一套计数；`stock/list-columns.tsx:230–274`、`stock/query-selection.ts`；首击勾选提示「已选择 1 条，变更筛选将清空选择」，未进入跨搜索已选（`web-check`, `web-basket`） | Web：`stock/workspace.tsx`、`stock/query-selection.ts`、`stock/list-columns.tsx`、`components/BusinessList/table.tsx`、`stock/stock-copy.ts`；统一选择 hook/状态；选择身份含层与底层行；表格勾选/全选/行尾按钮同一入口；按服务端字段计算选中合计 | API：`GET /web/lists/stock` 支持 `cells` 校验（§5.2）；单测：新增/扩展 `apps/web/tests/stock-selection.test.ts`（身份去重、分行/跨页、清空确认）；E2E：`tests/e2e/stock-selection.spec.ts`（新，需同步 impact-map）+ 回归 `stock-three-pages.spec.ts`：勾选与行尾一致、筛选清空已选不丢、全选/取消、无位移、无「导出已选」 | 待实现（P19） |
| **P0-02** | **跨搜索/分页保留全部有效已选；出图前重核**：换搜索/翻页/返回不丢已选；已选栏可「只看已选/返回原查询」；不把已选限定为当前页/当前可见；出图/并排/按已选查截止前重核数量、字段权限、有效性；失效项明确提示并剔除（不静默扩大/遗漏）；有效零库存保留；选中的筛选外行在图中带「筛选外」提示或明确计数；超出批量上限时明确提示/分批，不默认截断 | HANDOFF 1；REPORT #1；HTML REPORT §5.1；P17-14 修订 | `workspace.tsx` 已选与当前可见 `visibleSelection` 混用；跨搜索已选仅部分（R-04）；客户图 `selected >200` 默认截断；失效剔除/提示不完整；已选栏打开客户图仍取当前筛选 | Web：`stock/query-selection.ts`、`stock/workspace.tsx`、`stock/customer-image.tsx`；API：`GET /web/lists/stock?cells=` 返回精确命中/缺失状态（§5.2），客户端按 ≤200 cells/批分页取全部并合并；文案表增加「筛选外」「已失效/无当前库存」「超过上限」 | API：`stock-p18.test.ts`（cells 精确匹配、缺失、零库存、权限）；单测：`stock-selection.test.ts`（跨搜索/分页、失效提示、200+ 批次）；E2E：`stock-selection.spec.ts`：选 4 行→换词/翻页/返回到原查询仍 4 行；失效行提示并排除；不静默带入未选行 | 待实现（P19） |
| **P0-03** | **客户图范围与默认**：有已选→**默认已选**（不是当前筛选）；无已选→当前筛选；已选栏直接打开已选范围；单次只输出一个货主，多货主必须明确选择；按货主+仓库+商品精确组合求交后再汇总，移除 A 仓甲款/B 仓乙款后不得带回 A 仓乙款/B 仓甲款；只选一仓 1 包/0.2509 吨不得带入另一仓 3 包/1.0632 吨；全部跨页行参与；不等于当前页前 200 行 | HANDOFF 1；REPORT #1；22 组 3/4；HTML REPORT §1「发客户」、§5.1；`scope.png` | `stock/workspace.tsx:464–475,557–559` 传全部已选但范围/字段不完整；`stock/customer-image.tsx:67–114` 只取 `productCode` 并切 `by-product`、重查当前条件，丢失仓库配对；默认 `range='current'`，首次从已选栏打开仍当前筛选 7 款（`web-default`）；已选范围只由商品码重查，仓库组合丢失 | Web：`stock/customer-image.tsx`、`stock/workspace.tsx`、`stock/query-selection.ts`、`stock/stock-copy.ts`；以精确 cells 重新取数（§5.2）；默认 range=selected if selection non-empty；多货主显式选择；范围/合计/人数提示 | API：`GET /web/lists/stock?cells=` 精确结果；单测：`apps/web/tests/stock-customer-image.test.ts`（范围/默认/多货主/跨仓）；E2E：`stock-three-pages.spec.ts` + 新 `stock-p18-image.spec.ts`：4 行选→打开已选 3 款；选 A 仓甲+B 仓乙只含两组合；单仓 1 包不带另一仓；图与已选合计一致 | 待实现（P19） |
| **P0-04** | **客户图正确性与拦截**：字段受有效权限（全局 AND 货主）约束；不出现内部 code/UUID/货主编码/库值；同名同型号不同商品且未展示业务编码时阻止出图；按可发出图存在计划缺口时阻止并提示返回核对或切换在库；按批号/等级/逐桶分行且无可发逐批依据时不得伪造可发（提示改看在库或按商品汇总）；图片过长阻止并提示分组；零库存允许出图并显示 0；出图成功/失败均有明确中文反馈；连续变化/失效数据不静默沿用旧图 | HANDOFF 1/按定稿；REPORT #1；22 组 6/19；HTML REPORT §1「发客户/批号给客户」 | `customer-image.tsx` 字段仅 6 个开关（编码/包数/吨/待发/可发/仓库），没有批号/等级/逐桶、动态属性或默认隐藏控制；固定按商品汇总；存在计划缺口/歧义/无逐批依据时的拦截不完整；无「复制」 | Web：`stock/customer-image.tsx`、`stock/query-attributes.tsx`（字段权限）、`stock/stock-copy.ts`；用有效配置取 `visible && exportable` 字段；增加原型同口径阻塞校验；无服务端出图接口 | 单测：`stock-customer-image.test.ts`（字段权限、歧义、缺口、无逐批依据、过长、零库存）；API：`stock-p18.test.ts`（隐藏/不可导出字段不返回图用数据/显式请求 422）；E2E：`stock-p18-image.spec.ts`（各阻塞态有中文说明且禁用保存/复制）；PNG 回读与 1440/1280 实际视觉 | 待实现（P19） |
| **P0-05** | **批号/等级筛选真正生效**：全部层高级筛选填 LOT-901/AA 后标签、URL、列表请求、行、总计、导出、客户图一致；不支持批号/等级的层（聚合层）禁止应用并说明；带批号打开 URL 也向列表传参；按批号分行与按批号筛选分别验收（不能相互替代）；无匹配显示 0 不悄悄退回全量 | HANDOFF 2；REPORT #2；HTML REPORT §2/§5.2 | `stock/workspace.tsx:159–183` 解构时丢弃 `batchNo`/`grade`；API `web-lists/stock.ts:264–267` 已支持全部层校验；页面出现标签但新增列表请求 0；URL 带批号直开也不下发 | Web：`stock/workspace.tsx`（条件构造/URL 同步）、`stock/query-attributes.tsx`、`stock/query-chips.tsx`；API：`web-lists/stock.ts` 保持校验并返回明确 422 中文；层切换时清理不允许的条件并提示 | API：`apps/api/tests/stock-p17.test.ts` / 新 `stock-p18.test.ts`：全部层支持、聚合层 422、同款两批/不同等级/无匹配；单测：条件序列化不丢参数；E2E：`stock-three-pages.spec.ts`：输入 LOT-901/AA 后请求含参数、标签在、行数/总计/导出/图片一致；切聚合层禁止应用 | 待实现（P19） |
| **P0-06** | **清单消歧与未解决阻断**：按输入逐项返回全部候选身份（货主/商品/业务编码/型号/仓库数/包吨）；多候选必须逐项选择或明确排除；缺项必须处理或明确排除；未解决（待选/未找到）阻止应用/合并/出图；同码跨货主、同名不同款可区分；多仓超过 200 行仍能看到全部候选；去重（重复项/重叠库存）后再应用；真实零库存单列不阻断；「排除」与「恢复」显式；两项结果不得错误合并 | HANDOFF 2；REPORT #7；22 组 21；HTML REPORT §1「重码或缺项」；`list.png` | `stock/query-list-search.tsx:76–131,225,279–303` 只取首 200 行、候选仅文本、仅排除/恢复；待选 1/未找到 1 仍可点「应用清单（2）」；零库存与缺项混用同一列表 | API：复用现有 `GET /web/lists/stock` 的 `searchText/searchExact` 服务端全量分页（`pageSize` 循环直到 `rows >= total` 或不足一页；§5.2/§5.3，**不新增 `POST /web/stock/query/list-resolve`**）；Web：`stock/query-list-search.tsx`、`stock/stock-copy.ts`，逐项候选表/选择器/排除/恢复/应用禁用；候选中显示业务编码与货主；应用时带稳定身份选择（§4.1） | API：`web-lists-p18.test.ts`/`stock-p18.test.ts`：服务端全量匹配（>200 行）、同码跨货主、多候选、缺项、零库存、重复、无权限字段不外泄；单测：清单状态机+分页循环终止条件（`rows>=total` 或不足一页）；E2E：`stock-p18-list.spec.ts`（新，需 impact-map）：待选/未找到时应用按钮禁用，选择/排除后开放，候选可区分，零库存可继续；不要求也不得依赖不存在的 `list-resolve` 路由 | 待实现（P19） |
| **P0-07** | **统一生效条件**：列表、客户图、分仓、清单解析、截止使用同一条件构造与匹配规则；`169 3.3 re` 列表/图片/分仓结果一致（不得一处 6 行 5 款、另一处 0 款）；货主+商品片段组合（「中新 003」「加成 26A-101」）可查；综合搜索覆盖货主/仓库/品名/型号/业务编码/品类/包装/包装颜色/打包带颜色/单位/动态属性；不匹配内部 code/UUID/货主编码；NFKC 全半角、大小写、乱序片段一致；不重算本地全量 | HANDOFF 2；REPORT #8；22 组 11；HTML REPORT §1「综合搜索」、§5.2 | `stock/workspace.tsx:174–180,557` 列表用 `fragments`；`stock/customer-image.tsx:94–115` 改用整串 `keyword` 导致 `169 3.3 re` 图片 0 款；API `web-lists/stock-filters.ts:226–236`；搜索占位写「货主」但实际片段仅查品名/型号/业务编码 | API：`web-lists/stock-filters.ts`、`stock/as-of.ts` 共用服务端归一化/匹配函数（§5.2/§5.6）；Web：`stock/workspace.tsx`、`stock/customer-image.tsx`、`stock/as-of-*` 共用 canonical query builder；占位与搜索范围说明准确 | API：`stock-p18.test.ts`：`fragments`/`searchText` 在列表与图片参数一致、NFKC、乱序、全角、货主+碎片、不匹配内部 code；单测：canonical query 构造；E2E：`stock-p18-search.spec.ts`（新）列表→分仓→客户图→截止同一条件结果一致 | 待实现（P19） |
| **P0-08** | **查询→截止与「按已选查截止」**：从查询实际点击进入截止时必须保留精确仓库+货主+商品组合（或产品身份集合）；不能只余货主或直接 `/stock/as-of`；范围变化/无法表达时阻止直接下载；已选区提供「按已选查截止」只读入口：保留精确 cells、默认进入只读结果复核、显式确认后再按生效筛选导出；不新增「导出已选」；批号/等级/桶/单层选中转截止须明确「整款全部层」范围变化；不把仓库集合与商品集合做交叉组合；刷新/返回/单家/页头/预览一致 | HANDOFF 1/2；REPORT #3；22 组 8/22；HTML REPORT §1「查截止」「截止对账范围」、§5.1/§5.3；`transfer.png`/`landed.png`/`batch-warning` | `stock/workspace.tsx:82–132,382–395` 转发截止删除关键条件；`stock/as-of-keys.ts:164–170` 靠这些条件识别变化；`stock/as-of-export.tsx:84` 跳过预览；到达页仅余货主且无范围变化告警；无「按已选查截止」入口；现有 E2E `stock-as-of.spec.ts:740` 直接构造目标 URL 漏掉来源转换 | API：`GET /stock/as-of` 新增 `cells`（精确组合，§5.6）与 `productCodes`；Web：`stock/workspace.tsx` 构造 cells/layer/batch 标记并跳转、`stock/as-of-keys.ts` 识别 `cells`/range 变化、`stock/as-of-page.tsx`/`as-of-filters.tsx`/`as-of-export.tsx` 显示来源条与范围告警；在已选栏增加「按已选查截止」 | API：`stock-p18-asof.test.ts`（cells 精确、交叉组合禁止、无余额/失效区分、批号标记）；单测：URL 序列化/恢复/范围变化；E2E：`stock-as-of.spec.ts` 真正从查询页点击进入（刷新/页头/单家/预览）、按已选查截止只读确认后导出、批号转整款提示 | 待实现（P19） |
| **P0-09** | **截止精确商品与范围文本**：单选/多选商品按稳定商品身份精确过滤（`003` 不得命中 `1003`；`1003` 不得命中 `003`）；保留旧 `product` 文本模糊语义；型号候选以「**货主+商品**」成对身份精确选择并传 `ownerProducts`（≤200；不得由 `owners`×`productCodes` 产生笛卡尔组合）；同一码跨货主不得混合；范围说明/文件名/页头/预览使用业务名称、型号及允许展示的业务编码，不直接写内部定位值；201 行同款也能计入服务端全量分组 | HANDOFF 2/3；REPORT #6；22 组 9；HTML REPORT §1「选货主和型号」、§5.3；T11 F-DR-04 | `stock/as-of-filters.tsx:58–89` 回传商品档案 `code`；API `stock/as-of.ts:333–342` 与 `web-lists/query.ts:31–37` 以编码/名称包含匹配，存在 `003` 连带 `1003`；`stock/as-of.ts:485` 范围说明直接写原始定位值；型号只能手填标签；T11 发现候选多选只传 `productCode`、按 code 去重、同款跨货主丢身份 | API：`stock/as-of.ts` 新增 exact `productCodes`（稳定身份）与 `ownerProducts`（owner+product 成对精确条件，≤200，超限/非法 422；成对 SQL 匹配，不产生 owner×product 笛卡尔组合）；范围说明改用业务名称/型号/允许的业务编码；Web：`as-of-filters.tsx`、`as-of-export.tsx` 传 productCodes/ownerProducts；候选选择（P1-06）传 `ownerProducts` | API：`stock-p18-asof.test.ts`：003/1003 并存、跨货主同码（A/003+B/003、A/003+B/006）、与 ownerCodes 组合、ownerProducts 超限/非法 422、旧 `product` 模糊保留、范围文本不含内部码；单测：筛选/范围文本构造；E2E：`stock-as-of.spec.ts`：从候选选 003 只返回所选商品；003 vs 1003；同款跨货主仅带所选货主行 | 待实现（P19，含 T26/T28） |
| **P0-10** | **截止草稿/加载/失效禁导出**：筛选控件编辑后但未查询时显示「条件已变更，请先查询」，禁用所有下载入口（页头、行内、预览/导出）；恢复原值或重新查询并完成预览且版本一致后才开放；加载中、查询失败、范围失效、版本不一致同样禁下载；不得用旧结果静默导出 | HANDOFF 2；REPORT #4；HTML REPORT §5.3；`dirty.png` | `stock/as-of-filters.tsx:150–157` 仅提交时更新；`stock/as-of-page.tsx:122–148` 未比较草稿与生效条件，也未核对查询与预览版本；输入 `003` 未点查询就导出，请求不含 keyword | Web：`stock/as-of-filters.tsx`（draft/applied 双态）、`stock/as-of-page.tsx`（比较 + 统一导出可用性）、`stock/as-of-export.tsx`、`stock/use-as-of.ts`；错误文案入文案表 | 单测：草稿比较/禁用状态；E2E：`stock-as-of.spec.ts`：输入未提交禁用所有下载、恢复原值恢复、延迟/加载禁用、查询+预览同版后开放；验证清空/日期/货主/关键词 | 待实现（P19） |
| **P0-11** | **版本令牌覆盖全明细**：`versionToken` 覆盖完整有效筛选结果（不止筛选/汇总/合计）；同仓同货主两款 1 包↔2 包且合计不变也必须使旧预览/旧版本失效；导出/预览必须带与当前查询相同的令牌；过期/范围/快照/展示字段/导出配置变化返回 **409 `STOCK_AS_OF_STALE`**；旧版 legacy 兼容不强制令牌；待确认不入合计/导出 | HANDOFF 1/3；REPORT #5；HTML REPORT §5.3；`probe.json`/`changed.xlsx` | API `stock/as-of.ts:155–180` contentKey 仅含筛选/汇总/合计等，未覆盖完整行；`stock/as-of-export.ts:50–54` 因而校验通过；旧版本可生成变更后的 Excel | API：`stock/as-of.ts` 的 contentKey 加入按稳定键排序的全筛选明细身份/dto 行（仓库、货主、商品、包数、吨数、数据提示等）与有效导出配置/口径（date/basis/closeVersion/effectiveFields）；`stock/as-of-export.ts` 同源校验；Web：`as-of-export.tsx` 只使用查询返回的同版 token | API：`stock-p18-asof.test.ts`：1↔2 互换同合计 409、任一明细变化/字段配置变化 409、旧/新格式兼容、同请求重试成功；单测：令牌内容构造；E2E：`stock-as-of.spec.ts`：变更明细后旧预览下载 409 并引导重新核对 | 待实现（P19） |
| **P0-12** | **服务端预览与全量分组**：导出预览由服务端基于全筛选结果分组生成，不从前端前 200 行重组；第 201 行同款计入款数/合计/预览；返回文件范围、行数、款数、货主数、单家列表、`versionToken`、生成时刻；单家范围在服务端先过滤再汇总；分页不影响导出；预览行数/款数/合计与下载文件一致 | HANDOFF 3；REPORT #5；HTML REPORT §4/§5.3；`web-export` | 现 `export-preview` 返回范围/行数/货主等但 Web `as-of-export.tsx:153,433–447` 仅按前 200 行重组商品预览，会少算第 201 行同款；预览未保证全量分组 | API：`stock/as-of-export.ts`/`export-preview` 返回每个工作表分组预览（前 5 行+总数/合计，含第 201 行）；Web：`stock/as-of-export.tsx` 只渲染服务端预览，不再本地求和/分组；保持单家服务端先过滤 | API：`stock-p18-asof.test.ts`：201 行夹具、预览=下载、单家隔离、分页无关；单测：预览格式化；E2E：`stock-as-of.spec.ts`：第 201 行同款出现在预览计数/合计与下载文件；单家仅含该货主 | 待实现（P19） |
| **P0-13** | **单家入口与 D3 严格再确认**：行内只导出「该货主 ∩ 当前筛选」；单家预览只影响本次下载，其他货主不得出现在隐藏行/缓存/共享字符串/任何工作表；关闭单家预览后，再次点击页头主导出必须先打开范围预览/核对（不得直接下载全部货主）；普通未变更的同范围导出仍可一键完成；预览/下载必须同版本 | HANDOFF 2/3；REPORT #5；HTML REPORT §1「截止对账范围」、§5.3；D3 严格化 | P17 D3 仅要求关闭后显示页头范围、普通导出一键完成；HTML 原型实现关闭单家后主导出重新打开范围预览；当前页面没有该再确认行为；其他货主隔离 P17 已有但需回归 | Web：`stock/as-of-page.tsx`/`as-of-export.tsx` 记录 `singleOwnerScopeChanged`，关闭单家预览后下一次主导出先开预览；API：单家过滤前置与隔离保持；文案说明「仅本次下载」 | API：`stock-p18-asof.test.ts`：单家文件仅含该货主（含压缩包/共享字符串检查）；E2E：`stock-as-of.spec.ts`：选单家→关闭→点页头导出出现范围预览而非直接下载；普通同范围一键下载保留；范围/版本一致 | 待实现（P19） |
| **P0-14** | **D1 按批转整款、D2 范围恢复**：批号/等级/桶/单层选货转截止变为整款全部层时，页头、预览、行内单家、按已选入口全部先提示「按整款全部层导出」；行内入口预选该货主并展示范围；不能用当前批次分布填补历史；未分配待发不得填零/比例拆分；截止筛选/页码/汇总视角/层/cells 全部写 URL；刷新/返回/分享恢复原范围不得扩大；条件失效/非法组合显示「条件已失效，请重新查询」并禁导出，不回全量 | HANDOFF 1/2；REPORT #3；HTML REPORT §1「截止对账范围」、§5.3；D1/D2 | P17 合同已要求 D1/D2，但查询入口丢条件导致提示路径失效；HTML 原型有来源范围告警；当前 URL 恢复/失效测试已有，需补齐 `cells` 与范围变化标记 | Web：`stock/as-of-keys.ts`、`stock/as-of-filters.tsx`、`stock/as-of-table.tsx`、`stock/as-of-export.tsx`、`stock/workspace.tsx`；API：`stock/as-of.ts` 范围校验、cells 恢复；`STOCK_PAGE_SPEC` P19 修订 | API：`stock-p18-asof.test.ts`：范围变化/失效/非法 cells 422 或 409、无扩大；单测：URL 序列化；E2E：`stock-as-of.spec.ts`：从批号行进入→页头/预览/行内均提示整款；刷新/分享/返回保持范围；失效不回全量；未分配待发不可填零 | 待实现（P19） |
| **P0-15** | **零库存与状态区分**：零库存是有效查询结果（数量确认 0），允许明确选择、并排核对、生成客户图、参与截止选择/说明；零库存需与「未找到」「无法核验/计数不可用」「待选择」「已排除」「无当前库存/已失效」分别表达；未找到与多候选未解决阻止误操作；零库存不阻断（可带提示）；零库存不能伪装成缺项，也不能把缺项当零库存导出 | HANDOFF 2；REPORT #7；HTML REPORT §1「重码或缺项」、§5.2；DOMAIN_RULES 零/无记录/不可核验分开 | 当前清单把零库存与缺项混在同一状态流程；查询可能将零库存行与无记录混淆；图片/对比对零库存无明确标签；零库存选定客户图被 R-04 的截断/校验影响 | API：`web-lists/stock` 返回零行与 missing 分开；清单解析经现有 `GET /web/lists/stock` 全量分页结果由前端按货主+商品归并后判定 `zero`/`missing`/`pending`（不再有 `list-resolve`）；`stock/as-of` 对无余额 cells 列表「无余额行」而非失效；Web：`query-list-search.tsx`、`customer-image.tsx`、`stock-copy.ts` 状态标签/提示 | API：`stock-p18.test.ts`：零库存 cell 可查、缺项 404/状态、计数失败区分、不等价；单测：状态机/标签；E2E：`stock-p18-list.spec.ts`/`stock-p18-image.spec.ts`：零库存可选/核对/出图显示 0；缺失/待选阻止应用和出图；计数失败显示「总数暂不可用」而非 0 | 待实现（P19） |

### 3.2 P1 · 定稿核心能力补齐

| 编号 | HTML 定稿要求 | 证据 | 当前实现与差异（基线 d0626ed2） | 整改动作与文件 | 验收方法（API/单测/E2E） | 验收结果 |
|---|---|---|---|---|---|---|
| **P1-01** | **综合搜索完整交互**：字段选择「综合搜索」或指定字段；多字段（货主/仓库/品名/型号/业务编码/品类/包装/包装颜色/打包带颜色/单位/动态属性）；NFKC 全半角、大小写不敏感；空格同时满足、逗号/分号/顿号/换行任选一组；精确/模糊切换；粘贴多行转清单；命中高亮；唯一结果 Enter 加入已选；搜索范围说明准确；不匹配内部 code/UUID/货主编码；字段权限受限时不显示/不命中 | HANDOFF 2；REPORT #8/#10；22 组 7/11/21；HTML REPORT §1「综合搜索」、§5.2；final HTML 688–689/791–799/819–824 | 当前搜索 `query-attributes.tsx` 三快捷+高级筛选，片段仅品名/型号/业务编码，占位写「货主」但未包含真货主字段；无字段选择器/精确高亮/唯一行 Enter/粘贴多行自动转清单；多选商品入口在高级筛选内（`web-multi`） | API：`GET /web/lists/stock` 新增 `searchText/searchField/searchExact`（§5.2），服务端归一化/匹配/高亮字段可配置；`stock/as-of` 同步；Web：`stock/query-attributes.tsx`、`stock/workspace.tsx`、`stock/stock-copy.ts`；高亮只作用于显示文本（不注入 HTML）；搜索范围受有效字段权限；多选商品入口按 P1-06 前置 | API：`stock-p18.test.ts`：全半角/乱序/大小写/精确/多字段/货主+商品组合/动态属性/禁忌字段不命中；单测：归一化与高亮；E2E：`stock-p18-search.spec.ts`：输入 `003`、`169 3.3 re`、`中新 003`、粘贴多行、唯一行回车、模糊/精确、高亮、字段选择器 | 待实现（P19） |
| **P1-02** | **三款并排核对/内部对比**：已选栏有入口；并排卡片显示每款在库、待发、可发与分仓，可逐仓移除；对比跨页已选一致；从内部对比可切换到客户图片；移除后合计同步且不改变库存；零库存/计划缺口清楚标识；多货主可同时对比但客户图仍按单货主 | HANDOFF 按定稿；REPORT #1；22 组 1/3/4；HTML REPORT §1「核对三款」、§5.1 | 当前已选栏只有行数、客户图片、清空；单行「核对」只查看该款分仓缺口；无并排卡片、无逐仓移除、无内部对比→客户图切换 | Web：`stock/workspace.tsx`、新增/扩展 `stock/compare-*.tsx`、`stock/customer-image.tsx`、`stock/query-selection.ts`、`stock/stock-copy.ts`；复用现有分仓数据/服务端字段，不本地重算合计 | 单测：对比分组/逐仓移除/合计；E2E：`stock-p18-image.spec.ts`：选 3 款并排、显示在库/待发/可发/分仓、移除 A 库 003 后 3 款 3 行 76 包 22.9140 吨、切换客户图只含剩余 3 款；API：使用 `stock-p18.test.ts` 的单款/多仓数据 | 待实现（P19） |
| **P1-03** | **按货主显示方案**：通用方案 + 逐货主覆盖 + 恢复继承；管理员维护公共方案；仓管员可临时调整自己的查询展示与客户图内容、不影响他人、不突破字段权限；**库存与对比一列 + 客户图独立**；字段含编码、品类、包装、包装颜色、打包带颜色、单位、动态属性；品名/型号固定；实时样例预览；服务端持久化（060 通用方案版本/头表 + owner capability v2 覆盖）；字段权限只收紧不放宽；第三家按可用属性配置 | HANDOFF 按定稿；REPORT #10；22 组 5/6；HTML REPORT §1「决定显示内容」「批号给客户」；HTML REPORT §2 | 当前 `stock/query-attributes.tsx` `StockDisplayPrefs` 只有 view/split/show（编码/库龄/缺口/最近变动/粗位置），本机 localStorage 按账号保存；无通用/继承/逐货主覆盖、无客户图独立字段、无实时预览、无服务端持久化；`workspace.tsx:775–810` 本地偏好；`query-chips.tsx:51–64` 目录缺失显示货主编码 | 迁移 060：`stock_display_plan_versions`/`stock_display_plan_heads`（§5.10）；API：`GET/PUT /api/v1/stock/display-plan`（管理员写、幂等/审计）与 owner capability v2 `display`（§5.5）；Web：`stock/query-attributes.tsx`（重做设置抽屉）、`stock/workspace.tsx`、`stock/customer-image.tsx`、`stock/stock-copy.ts`；仓管员临时调整仅会话，不写公共方案；有效字段取全局 AND 货主 ∩ 方案 | API：`stock-p18.test.ts`（方案版本/继承/权限/422/409/403/v1 兼容/审计）；单测：方案合并/临时覆盖不影响公共；E2E：`stock-p18-display.spec.ts`（新）：管理员改通用→中新继承→加成覆盖→第三家动态属性；仓管员临时改自己→另一账号/管理员不受影响、刷新/重新登录恢复方案；实时预览变化；不可导出字段不出现在图片 | 待实现（P19） |
| **P1-04** | **客户图完整能力**：默认隐藏货主名称/仓库/待发（可按需显式显示）；可切换在库/可发；可临时选择按商品汇总/分仓/批号/等级/批号+等级/逐桶；字段按方案并含动态属性；可复制图片与保存 PNG；复制失败有中文降级提示；加载失败/无结果/字段不可用/过长/多货主/歧义/缺口/无逐批依据分别提示；不自动发送；清单出图只含本清单并标已排除项；**390px 宽显示时正文/关键字段有效字号 ≥10px（§4.2 第 11 条，2x PNG/单货主/默认隐藏货主等保留）**；不得把当前图像用于以后库存承诺（提示「数量随库存变动，发货前请再次核对」） | HANDOFF 按定稿；REPORT #1/#10；22 组 4/6/19；HTML REPORT §1「发客户」「批号给客户」、§5.1；`lotpic`；T11 F-DR-06 | `customer-image.tsx` 固定按商品汇总、无分行入口；只有保存按钮、无复制；字段开关仅 6 项（无批号/等级/逐桶/动态属性等），图片显示货主名称；在库/可发与仓库/待发控制不完整；首次打开仍为当前筛选（`web-default`）；T11：390px 下正文约 5–6px 不可读 | Web：`stock/customer-image.tsx`、`stock/query-attributes.tsx`、`stock/stock-copy.ts`；字段按方案（`P1-03`）与有效权限；分行复用统一分组（P1-05）；复制使用 Clipboard API + 失败降级；PNG 文件名不含内部标识；调整逻辑宽/字号/版式达 390px 可读，无新增服务端出图接口 | 单测：图片分组/字段/拦截/文件名/390px 有效字号与布局参数；E2E：`stock-p18-image.spec.ts`：默认隐藏货主/仓库/待发，切在库/可发，批号+等级分行 26A-101 21 件/6.9604 吨（夹具），复制失败降级提示，保存 PNG 可打开（2x）；390px 模拟图/实际 PNG 回读；清单出图排除项提示；不自动发送（无请求） | 待实现（P19） |
| **P1-05** | **分行取消单货主单商品限制**：按批号/等级/批号+等级/逐桶分行可在多货主、多商品、当前筛选/已选集合上使用；分组键含货主+商品+仓库（明细视图）+批次/等级/件重，聚合层无批次行单独成组/不推算；底层行去重、不重复展示商品汇总行；不改变账面数量/合计；仍受层与字段权限约束；合法空数据按「未记录/未分批」不伪造 | HANDOFF 按定稿；REPORT #10；HTML REPORT §2「规格有意限定」；P17 规格 §4.2/§5.2 限制 | P17 合同 `split` 仅单货主+单商品；当前 `workspace.tsx` 分行需 `splitReady`（单货主单商品）才可启用；多货主/多商品无法按批号/等级/桶分行；客户图无分行 | API：`web-lists/stock` 取消 `STOCK_SPLIT_SCOPE_INVALID` 的单货主单商品范围限制，保留非法枚举/非法层校验；分组键与去重服务端执行；Web：`stock/query-attributes.tsx`、`workspace.tsx`、`list-columns.tsx`、`customer-image.tsx`；文案更新 | API：`stock-p18.test.ts`：多货主多商品 split 成功、底层行去重、合计不变、聚合层无批次行为；单测：分组键/去重；E2E：`stock-p18-split.spec.ts`（新）：选多货主多商品按批号/等级/批号+等级/逐桶分行与图一致；聚合层/空批次不伪造 | 待实现（P19） |
| **P1-06** | **截止型号候选与常用多选商品入口**：截止按日期、货主、仓库提供可搜索、多选的实际商品型号候选，显示品名/型号/业务编码/货主/仓库数/包吨（1440/1280 不裁切；已选与候选区分）；候选选择以「**货主+商品**」为身份（tag 显示货主与业务编码/型号，去重不得只按 `productCode`），应用后传 `ownerProducts` 成对条件按精确商品身份过滤；同款跨货主可区分且不混入他货主；不手填不可核验标签；模型候选受字段权限；多选商品入口前置到查询首屏（原型入口，首屏点选/键盘/连续勾选真正进入主查询提交），保留高级筛选可搜索多选；多选按货主+商品区分、勾选一款可选当前范围多个仓库；不把目录缺失当作有数据（搜 1003 无候选时不得把已选 003 列为候选） | HANDOFF 按定稿；REPORT #10/#11；22 组 7/9；HTML REPORT §1「选货主和型号」「综合搜索」；`model`/`multi`；T11 F-DR-02/03/04 | 截止型号框输入 `169` 只显示自填标签，可多填，不能勾选实际商品；API 无候选端点；查询多选商品在高级筛选内；`query-chips` 目录缺失显示编码；T11：首屏多选点选无效、候选弹层裁切、多选只按 productCode 去重 | API：新增只读 `GET /api/v1/stock/as-of/model-options`（§5.6，按日期/货主/仓库/关键词，返回货主+商品身份、业务编码/名称/型号/包吨/仓库数，字段权限裁剪）；`stock/as-of` 新增 `ownerProducts`（§5.6，成对精确，≤200）；Web：`as-of-filters.tsx`（候选选择器传 ownerProducts、popup 可读、tag 含货主）、`stock/query-attributes.tsx`/`workspace.tsx`（首屏多选商品入口进入主表单提交）；`stock/stock-copy.ts` | API：`stock-p18-asof.test.ts`：候选只含该日期/货主/仓库实际商品、同款跨货主候选不折叠、权限裁剪、无内部 code、可搜索/分页、ownerProducts 成对不笛卡尔；单测：候选选择/ownerProducts 精确传参；E2E：`stock-as-of.spec.ts`：输入 003 出现真实候选并显示编码/库存/仓库数/包吨，选择后结果精确；同款跨货主只带所选货主行；`stock-three-pages.spec.ts`：查询首屏「多选商品」可勾选一款带出当前范围多仓并进入查询 URL | 待实现（P19） |
| **P1-07** | **截止导出/Excel 格式**：XLSX 默认三工作表（对账汇总/商品汇总/分仓明细），每表注明截止日与有效范围、生成时刻/实际过滤条件；**冻结表头与关键列；长名称/型号自动换行；表头/标题/合计加粗醒目；静态值、无公式**；业务编码文本保留前导零、包数整数、吨数数值四位小数；合计跨页；待确认不导出；CSV 保留 8 列明细+合计；文件名区分同日不同款/筛选版本（业务编码/安全型号/生成时刻毫秒，不含内部码/货主编码）；legacy 8 列入口至少保留一个批次（P17 已交付）；实际用原生 Excel/兼容客户端打开检查视觉 | HANDOFF 3/4；HTML REPORT §4；22 组 10；REPORT 证据边界（三表样表） | 当前 P17 三表/legacy/CSV/范围/静态值已交付；HTML 原型三表冻结到 A8、含 23/26/14 个公式单元格；正式样表三表均未冻结表头，长型号无自动换行，加重不足；R-02 缺真实分行导出逐格回读 | API：`as-of-export.ts`/`stock/as-of.ts` 增加冻结 pane/换行/加粗/醒目合计；保留静态值（无公式）与 P17 三表/legacy 兼容；Web 预览/下载同源文件名与范围；不改服务端权威数值 | API：`stock-p18-asof.test.ts` + 新增/扩展 `as-of-export` 测试：三表结构/冻结/换行/加粗/无 formula/编码文本/吨四位/跨页合计/CSV/legacy/单家隔离；单测：文件名与单元格格式；E2E：`stock-as-of.spec.ts` 下载回读 + `.local/evidence/p19/` 原生 Excel 打开截图/实际视觉验收（非仅 openpyxl 回读） | 待实现（P19） |
| **P1-08** | **清单出图与「只含本清单」**：清单解析后预览客户图片只包含本清单（不带入之前已选），已排除项明确提示；多货主先选一个货主；未找到/待选/缺项解除后开放；清单可仅此次出图或加入已选（合并去重）；与当前查询/已选互不污染；不自动发送；预览/保存与最终范围一致 | HANDOFF 按定稿；HTML REPORT §1「重码或缺项」、§5.1；22 组 21 | 当前 `query-list-search.tsx` 只改 `productList` 筛选，不提供清单独立出图/加入已选分离；待选/缺项可应用；无排除项提示 | Web：`stock/query-list-search.tsx`、`stock/customer-image.tsx`、`stock/workspace.tsx`、`stock/query-selection.ts`、`stock/stock-copy.ts`；API：现有 `GET /web/lists/stock` 全量分页（`searchText/searchExact`，P0-06 口径，不新增接口）+ `cells` 精确读取；清单出图范围仅本清单 | 单测：清单合并/独立/排除项；E2E：`stock-p18-list.spec.ts`：解析后出图不含既有已选；排除项提示且不计入；加入已选去重；多货主须选择；未解决时按钮禁用 | 待实现（P19） |

### 3.3 P2 · 页面/密度/连续录入/重量恢复与回归

| 编号 | HTML 定稿/业务要求 | 证据 | 当前实现与差异（基线 d0626ed2） | 整改动作与文件 | 验收方法（API/单测/E2E） | 验收结果 |
|---|---|---|---|---|---|---|
| **P2-01** | **查询首屏密度与可读性**：正常长度样本 1280×800 首屏可见 **≥5 行**、1440×960 **≥7 行**（优化目标 **6/9 行**）；1280 搜索输入文字区与匹配方式标签不重叠；品名、完整型号、业务编码同列分行；行内动作收拢；可发数量/单位不被遮挡；正常长度不截断关键身份；长文本换行不撑破；页面无横向滚动；不得为密度删除筛选/列设置/汇总/已选/表格功能；与定稿同场景截图为视觉验收 | HANDOFF 按定稿；REPORT #11；22 组 11；HTML REPORT §2；`screen-1280.png`/`screen-1440.png`/定稿 `query-1280.png` | 当前 1280 首条数据约 y=671，完整可见仅 1 行；`stock/query-attributes.tsx:269–305` 固定宽度/四等分导致 1280 输入文字区右端 x=540.4 与匹配标签 x=518.5 重叠约 22px；品名/型号/编码/动作位置与定稿差距大；1440 间距偏紧 | Web：`stock/query-attributes.tsx`、`stock/workspace.tsx`、`stock/list-columns.tsx`、`stock/stock-copy.ts`、`stock/query-chips.tsx`；用 antd/Pro 官方布局与 token 收拢页头/筛选/工具条空白；商品列分行显示品名/完整型号/业务编码；动作收拢到行内可读位置；响应式断点修复重叠 | E2E：扩展 `stock-three-pages.spec.ts` 以视口相对测量验证 1280 完整可见 ≥5 行、1440 ≥7 行（正常长度样本，不写死脆弱像素阈值）；检查 1280 无控件重叠/无横滚/可发单位可见；截图 `.local/evidence/p19/` 双尺寸同场景；单测：无（视觉由 E2E+设计审计） | 待实现（P19） |
| **P2-02** | **循环盘点列表保留未盘/差异筛选**：列表（可放高级筛选）提供未盘/差异筛选，服务端分页前过滤；与详情筛选共用语义但互不改变整单统计；命中单据口径明确（含未盘行/含差异行）；详情筛选保留；列表分页/盘点统计/回写范围不因筛选改变；URL 可恢复；不新增统计接口；日程/列表独立失败 | 团队委托；`html-comparison/REPORT.md` §3；REPORT 六页判断；P17 规格 §4.5/§5.6；P17-8 | 合同 P17 要求列表筛选，但当前 `cycle-count/advanced-filters.tsx` 只有日期/单号；`list-params.ts` 未接 `filter`；API `cycle-count/read-model.ts` `listCycleCounts` 忽略 `query.filter`（schema 已有但未用）；详情 `lines.tsx` 有未盘/差异筛选 | API：`cycle-count/read-model.ts` 实现列表 `filter=all|unrecorded|changed`（存在未盘/差异行的单据，分页前过滤；整单头部统计仍为整单）；契约 `cycleCountQuerySchema.filter` 保持；Web：`cycle-count/advanced-filters.tsx`、`list-params.ts`、`list.tsx`、`filters.tsx`、`query-chips.tsx`、`copy.ts`；保留详情筛选 | API：`cycle-count-p18.test.ts`：8 行 4 已录 2 差异夹具：列表未盘筛出含未盘单据、差异筛出含差异单据、total 正确、详情统计/回写不变；单测：URL 参数；E2E：`cycle-count.spec.ts`/`cycle-count-detail.spec.ts`：高级筛选选未盘/差异后列表行数正确、chips/重置、详情筛选仍可独立使用 | 待实现（P19） |
| **P2-03** | **连续录入跨页**：全仓盘点、循环盘点、桶层保存成功后按**保存后的全单未盘数量**判断是否还有下一行；不能只在本页找下一行；若本页无下一未盘而行/桶在后续页，自动重新获取未盘下一页或定位下一条（同步筛选页码回第一页/回到未盘列表），焦点移到继续录入；空值不自动保存；保存失败保留输入与焦点；Enter 下一行/Tab 下一列/Esc 放弃本行；整单统计/回写范围不变；21 行全仓、51 行循环验证 | HANDOFF 其余入口；REPORT #9；22 组 17/19；STOCKTAKE_SPEC §5/§17；P17 连续录入 | `stocktake/lines.tsx:298–315,351–361` 与 `cycle-count/lines.tsx:242–253,279–289` 只在本页找下一行，找不到就提示「已没有未盘行」；自动切筛选未同步回第一页；跨页未盘仍存在时误报；21/51 行未覆盖 | Web：`stocktake/lines.tsx`、`stocktake/query-state.tsx`、`stocktake/use-save-reading.ts`（或沿用现有保存调用）、`cycle-count/lines.tsx`、`cycle-count/keys.ts`、`cycle-count/detail.tsx`；保存成功后按返回的整单 `unrecordedCount` 判断，必要时切换到「未盘」筛选并取下一个未盘页/行；桶层同样；不改保存接口 | API：现有 `stocktake-p18.test.ts`/`cycle-count-p18.test.ts` 校验整单 `unrecordedCount` 与分页筛选一致；E2E：`stocktake.spec.ts`/`stocktake-buckets.spec.ts`/`cycle-count-detail.spec.ts`：21 行全仓第 1 页最后一项保存→焦点到第 2 页未盘；51 行循环含桶层；全部录完才提示无未盘；失败保留输入 | 待实现（P19） |
| **P2-04** | **盘点重量建议、手工覆盖、恢复与来源持久化**：全仓盘点聚合层明盘默认按「系统吨数 ÷ 系统包数 × 实盘包数」按整数克四舍五入到 100 克建议吨数；用户手工改吨数后改包数不静默重算；显式「恢复默认」重新折算；保存/读取 `weight_source=estimated|manual`；系统包数=0/盘盈发现行/半包/桶层不能折算，吨数必填或按件重只读折吨；盲盘未揭示不泄露均重/不显示建议，手填写 `manual`；揭示后已录值不自动覆盖，可显式恢复默认；循环盘点聚合层同样支持默认建议/手工覆盖/「恢复默认」与来源持久化；来源持久化纳入唯一 060；旧行为/旧断言回归；文案不得再写「不按统一包重换算」之类与 §11 冲突的话 | HANDOFF 其余入口/子页；HTML REPORT §2/§3；STOCKTAKE_SPEC §11/§14/§17；DOMAIN_RULES §11；22 组 17/19；P17 验收 R-06（部分） | `stocktake/reading-drawer.tsx` 注释写「独立录入实重，不按统一包重换算」，只有独立输入，无建议/恢复/来源；`cycle-count/reading-drawer.tsx` 有默认比例折算但无显式「恢复默认」按钮、手动覆盖状态只能本次会话、无 `weightSource` 持久化；读表 `stocktake_readings`/`cycle_count_readings` 无 `weight_source` 列（009/049 表定义） | 迁移 060：`stocktake_readings ADD weight_source`、`cycle_count_readings ADD weight_source`（§5.10）；API：`save-reading`/`save-bucket-reading` 与循环读数接口接受/校验/返回 `weightSource`（estimated 必须与公式一致，盲盘未揭示必须 manual；旧客户端缺省 manual）；Web：`stocktake/reading-drawer.tsx`、`cycle-count/reading-drawer.tsx`、`stocktake/copy.ts`、`cycle-count/copy.ts`、对应 keys/types；历史 NULL 按未知/手工不自动重算 | API：`stocktake-p18.test.ts`/`cycle-count-p18.test.ts`：estimated 公式校验/手工保留/恢复默认/零基数 422/盲盘未揭示禁止 estimated/旧行 NULL/读写来源/合计差异；单测：100 克舍入与来源状态；E2E：`stocktake.spec.ts`/`cycle-count-detail.spec.ts`：明盘输入包数显示建议→手改→改包数不覆盖→恢复默认→保存刷新后来源保留；盲盘不显示建议；桶层只读折吨 | 待实现（P19） |
| **P2-05** | **新建盘点指定商品上限统一 200 与盘点保真**：新建盘点指定商品上限在所有入口统一为 **200**（前端多选 `maxCount`、文案、契约、后端校验、OpenAPI/文档）；>200 明确拒绝/中文提示；≤200 行为一致；同时回归 P17 已交付：整仓暂停提醒、盲盘/明盘、桶层强制明盘与只盘正余额实桶、范围确认、冲突提示、草稿/提交锁、进行中摘要、终态只读、作废摘要 | 团队委托；P17 验收 R-06；STOCKTAKE_SPEC §4；HTML REPORT §3；`create-1440`/`scope`/`lock` | Web `stocktake/create.tsx:179` `fieldProps={{ maxCount: 100 }}`；`stocktake/copy.ts:102` 写「最多 100 个」；契约 `packages/contracts/src/stocktake.ts:19–22` `.max(100)`；规格为 ≤200；API `stocktake/create.ts` 依赖契约/查询；后端/候选 lookup LIMIT 100（候选搜索上限另计，不改变选择上限） | 契约：`createStocktakeSchema.productCodes.max(200)`；Web：`stocktake/create.tsx`、`copy.ts` 改 200；API：`stocktake/create.ts` 校验/OpenAPI 描述；循环盘点如已有常量核对为 200；不新增接口 | API：`stocktake-p18.test.ts`：200 通过、201 422、重复/越权/冲突；单测：契约边界；E2E：`stocktake.spec.ts`/`stocktake-context.spec.ts`：UI 200 选择上限与文案、>200 无法提交/提示；回归整仓暂停/盲盘/桶层/范围确认 | 待实现（P19） |
| **P2-06** | **异常包登记核对摘要**：登记前显示核对摘要（货主、仓库、商品/型号、批次/等级、包数、原因、日期、备注等），用户确认后才真实登记；取消返回保留草稿；无真实写入前不显示成功；成功后刷新列表/汇总/有效包数；保留草稿、提交锁、失败保留、切换货主清空失效关联、其他原因备注必填、日期禁未来；作废权限保留 admin 二次确认/operator 无入口且 API 403、重复 409；不新增路由/详情/状态计数接口；原型「登记核对」只是试填复核，不模拟真实写入 | HANDOFF 其余入口；HTML REPORT §3「异常包」；22 组 20；P3_0E_SPEC §15；P3_0E_SPEC §15 C6 | 当前 `exception-packages/create-drawer.tsx:63–78,104–111` 表单通过后直接登记；无核对摘要步骤；其他草稿/备注/关联清空/作废限制已实现；`html` 原型有核对登记演示 | Web：`exception-packages/create-drawer.tsx`、`page.tsx`、`copy.ts`（新增确认摘要弹层/步骤，不改 API）；保留全部既有校验；P3_0E_SPEC 注明 | 单测：摘要内容/取消保留；E2E：`exceptions-ledger.spec.ts`：打开登记→填写→点提交出现摘要→取消返回草稿保留→确认后真实登记并刷新；operator 无作废入口/403；重复作废 409；库存不变；不新增页面/接口 | 待实现（P19） |
| **P2-07** | **概览留白与缺口下钻**：单货主/少数据时卡片区域不留大片空白、不改变双视角（货主/仓库）；四项 KPI、缺口摘要、构成、最近变动、上月末对账保留；跨仓净可发为正仍显示「N 仓有缺口」，点击进入查询/分仓核对；缺口不用于跨仓调拨或直接扣减；对象链接到仓库/商品详情；刷新/错误/加载分区；1440/1280 无横滚 | HANDOFF 其余入口；HTML REPORT §3「库存概览」；22 组 12；`t35-overview-inactive` | 概览双视角/缺口/构成/最近变动/上月末均有实现（REPORT 判断「基本符合」）；单货主时卡片区域留白较大；与定稿 1440/1280 的紧凑度差异需视觉核对 | Web：`stock/overview-*.tsx`、`stock/stock-copy.ts`（仅布局/密度调整，不改数据口径与请求）；保留 gapSummary/owners/composition；测试 screenshot | API：`stock-p17.test.ts` / `stock-p6-1.test.ts` 回归缺口/双视角；E2E：`stock-three-pages.spec.ts`/`stock-details.spec.ts`：单货主/多货主切换、KPI/构成、缺口点击下钻、对象跳转、无横滚；1440/1280 截图 | 待实现（P19） |
| **P2-08** | **两详情双击、返回与 KPI 单位**：仓库详情与商品详情保留双击商品/仓库行进入对应另一详情的互链；浏览器返回/页面返回恢复来源筛选、页码、滚动/查询状态；从详情返回查询后使用统一已选（不丢/不误选）；入库/出库/流水返回来源白名单保持；商品详情 KPI 单位与其他 KPI 统一（在库/待发/可发均以吨为主、包为副或一致口径，计划缺口同时标包吨），不混用主单位；计数失败/截断/导出保留；空态/错误不误导 | HANDOFF 其余入口；REPORT 六页判断（可发主单位与其余指标不统一）；22 组 13/14；P17-17；STOCK_GROUP_V2_SPEC §4.7/§4.8 | `product-warehouse-table.tsx:51`、`warehouse-detail-table.tsx:65` 已有双击进入对方详情；`product-detail-kpi.tsx:25–36` 待发/可发以包为主，在库以吨为主；`warehouse-detail-kpi.tsx` 待发/可发以吨为主；返回来源已有（`stock-return.ts` 等）需回归；R-04 统一选择返回后可能丢失 | Web：`stock/product-detail-kpi.tsx`、`stock/warehouse-detail-kpi.tsx`、`stock/stock-detail-copy.ts`、`stock/product-warehouse-table.tsx`、`stock/warehouse-detail-table.tsx`、`stock/stock-return.ts`；统一 KPI 主/副单位文案；返回后读取统一已选状态 | 单测：单位格式；E2E：`stock-details.spec.ts`/`stock-three-pages.spec.ts`：双击仓库→商品→返回、筛选/页码/已选恢复；4 KPI 主副单位一致；计数失败/截断/空态回归；1440/1280 截图 | 待实现（P19） |
| **P2-09** | **其余定稿页面保真回归**：库存盘点、新建盘点、盘点详情、循环盘点及详情、异常包台账、两详情的 P17 已交付结构与状态（进行中摘要、暂停/超时/作废摘要、盲盘隔离、桶层、零值核对、发现行、整单回写/幂等、导出、重置保留页签、展开、作废权限、计数失败与截断、库龄分母）不因 P19 整改丢失；与定稿差异按五类标记处理（§7） | HANDOFF 其余入口/子页；HTML REPORT §3；22 组 15/16/17/18/19/20；P17_ACCEPTANCE 24 项/残余 | P17 已实现并验收；本轮报告仅标注个别差异：盘点重量建议/恢复（P2-04）、连续录入跨页（P2-03）、循环列表筛选（P2-02）、新建上限（P2-05）、异常核对（P2-06）、概览留白（P2-07）、详情 KPI（P2-08）；其余功能应以回归证明不退化，而非重做 | 不重写无关模块；在整改触及文件处保持既有行为；回归 P17 已有 E2E/API；设计审计逐页复核五类标记 | 定向回归：`stocktake*.spec.ts`、`cycle-count*.spec.ts`、`exceptions-ledger.spec.ts`、`stock-details.spec.ts`、`stock-*` API；设计审计 11 页 aligned/acceptable deviation/principle gap 结论；不得只跑受影响子集就宣称全量通过 | 待实现（P19） |

### 3.4 22 组 HTML 对照逐组覆盖

| # | 22 组名称 / 对照状态 | 定稿要求 | P19 整改编号 | 处置 |
|---:|---|---|---|---|
| 1 | 三款并排核对 / 缺少入口 | 并排显示在库/待发/可发/分仓，逐仓移除 | P1-02、P0-01 | 补齐；验收 3 款 4 行→移除 3 款 3 行 |
| 2 | 勾选与加入已选 / 操作分裂 | 统一表格勾选与加入已选 | P0-01、P0-02 | 合并为同一选择状态 |
| 3 | 已选栏出图 / 范围扩大 | 默认已选，精确范围 | P0-03、P0-15 | 修复；单仓 1 包不带另一仓 |
| 4 | 手动切到已选 / 部分实现 | 默认隐藏货主、可切在库/可发、可复制、字段更多 | P1-04、P1-03、P1-02 | 补齐默认/字段/复制/分行 |
| 5 | 显示与分行 / 配置缩减 | 通用+逐货主、库存与图片独立、分行策略、即时预览 | P1-03、P1-05 | 重做显示方案（060+owner v2） |
| 6 | 加成批号与等级 / 图片能力缺失 | 图片临时按批号+等级/逐桶分行 | P1-04、P1-05 | 补齐图片分行 |
| 7 | 多选商品 / 入口变化 | 首屏多选、组合查找与勾选 | P1-06、P1-01 | 入口前置；与高级筛选并存 |
| 8 | 按已选查截止 / 缺少入口 | 保留 4 个仓库商品组合查截止，先只读复核 | P0-08、P0-09、P1-06 | 新增已选入口与 cells；不新增导出已选 |
| 9 | 截止选型号 / 能力缩减 | 按日期/货主/仓库列带编码与库存的实际型号候选 | P1-06、P0-09 | 新增候选 API/选择器；精确商品；候选按「货主+商品」身份、应用传 `ownerProducts`（T11 F-DR-04/T26/T28） |
| 10 | 导出预览 / 保留并调整 | 三表预览与单家范围；正式增加 legacy/来源说明；不直接比数量 | P0-12、P0-13、P1-07 | 服务端全量分组/令牌/Excel 格式；保留 P17 兼容 |
| 11 | 查询首屏 / 同组样本 | 型号、编码、可见行数、动作位置；定稿密度 | P2-01、P1-01、P0-07 | 密度/无重叠/分行；搜索一致 |
| 12 | 概览 / 主路径保留 | 双视角、缺口、构成、上月末 | P2-07 | 保留并优化单货主留白 |
| 13 | 仓库详情 / 主路径保留 | 按仓筛选、商品链接、库龄、当前页导出、返回 | P2-08、P2-09 | 保留/回归双击返回与统一选择 |
| 14 | 商品详情 / 主路径保留 | 分仓、待发、库龄、可发卡单位与缺口仓数 | P2-08、P2-09 | 统一 KPI 单位；保留主结构 |
| 15 | 库存盘点 / 状态不同 | 进行中单据、持续暂停摘要、同场景复核 | P2-09、P2-03 | 以进行中夹具回归摘要/连续录入 |
| 16 | 新建盘点 / 主路径保留 | 仓库/层/范围；实桶强制明盘；真实校验；上限 | P2-05、P2-09 | 保留；上限统一 200 |
| 17 | 盘点详情 / 状态不同 | 进行中连续录入/跨页；明盘实重建议 | P2-03、P2-04、P2-06 | 补齐跨页、重量建议/恢复、来源 |
| 18 | 循环盘点 / 部分实现 | 日程/单据；核对抽盘范围；新建前确认 | P2-02、P2-09 | 列表未盘/差异筛选；保留确认逻辑 |
| 19 | 循环盘点详情 / 部分实现 | 未盘/差异筛选；手改后恢复默认 | P2-04、P2-02、P2-03 | 增加恢复默认与来源持久化；保留详情筛选 |
| 20 | 异常包台账 / 主路径保留 | 日期/状态/原因/展开；真实登录角色；登记核对摘要 | P2-06、P2-09 | 补齐确认摘要；角色切换不复制 |
| 21 | 清单重码与缺项 / 缺少选择 | 同码逐项选定；缺项处理/排除后再操作；零库存单列 | P0-06、P0-15、P1-08 | 候选选择+未解决阻断 |
| 22 | 按批转整款 / 范围风险 | 从批号进入整款保留商品并明确扩大范围；下载入口先提示 | P0-14、P0-08、P0-13 | 修复入口丢失条件；D1 全入口提示 |

### 3.5 两份 REPORT 与 HANDOFF 全部条目覆盖映射

| 来源条目 | 内容摘要 | P19 编号 |
|---|---|---|
| REPORT #1 | 客户图片扩大已选范围且默认范围易误用 | P0-01/02/03/04/15、P1-03/04 |
| REPORT #2 | 批号、等级看似生效 | P0-05 |
| REPORT #3 | 从查询进入截止丢失具体商品 | P0-08/13/14 |
| REPORT #4 | 截止条件编辑中可导出旧结果 | P0-10 |
| REPORT #5 | 合计相同明细更正无法使旧预览失效 | P0-11/12 |
| REPORT #6 | 截止选定一款仍走模糊匹配 | P0-09、P1-06 |
| REPORT #7 | 清单待选项没有选择入口 | P0-06、P0-15、P1-08 |
| REPORT #8 | 组合查找与客户图使用不同匹配规则 | P0-07、P1-01 |
| REPORT #9 | 两种盘点可能过早提示没有未盘行 | P2-03 |
| REPORT #10 | 按货主显示和截图可读性不足 | P0-07/15、P1-03/04/06 |
| REPORT #11 | 搜索和列表首屏未达到定稿密度 | P2-01、P1-01/06 |
| REPORT §三 六入口/五内部页 11 行 | 概览、查询、截止、盘点、循环、异常、仓库详情、商品详情、新建盘点、盘点详情、循环详情 | 概览 P2-07；查询 P0/P1/P2；截止 P0-08…14、P1-06/07；盘点 P2-02/03/05/09；循环 P2-02/03/09；异常 P2-06/09；仓库/商品详情 P2-08/09；新建/盘点详情/循环详情 P2-03/04/05/09 |
| REPORT §四 证据边界 | 三表回读、并发/生产未验收、复验建议 | §0.3、§6、§8；不将模拟当生产验收 |
| HTML REPORT §1 表格 10 行 | 勾选商品、核对三款、发客户、查截止、选货主和型号、决定显示内容、批号给客户、重码或缺项、综合搜索、截止对账范围 | 依次 P0-01、P1-02、P0-03/04、P0-08、P0-09/P1-06、P1-03、P1-04、P0-06/15、P1-01、P0-13/14；详见 §3.4 |
| HTML REPORT §2 四点 | 规格有意限定（分行、导出已选、显示方案、客户图、并排等）；合同没完整写入；已写明仍需修复；可保留正式差异（角色/分页/权限/关账/调整/旧格式/写事务） | 修订点见 §4；保留项见 §1.3/§1.5；不复制原型见 §1.4 |
| HTML REPORT §3 五页 | 库存概览、仓库/商品详情、库存盘点/新建/详情、循环盘点及详情、异常包 | P2-06/07/08/09、P2-03/04；逐页见 §7 |
| HTML REPORT §4 导出文件 | 公式/冻结/换行/静态值/醒目标题；不比较不同样本合计 | P1-07；正式静态值、无公式；原生 Excel 视觉验收 |
| HTML REPORT §5 四动作 | 锁定选中对象；明确货主/字段/货品身份；截止单独验证；以原型任务为基线补齐冲突处 | P0-01/02/03、P1-03/04、P0-05…15、§4 |
| HTML REPORT §6 验证边界 | 1280/1440 截图、SHA、模拟脚本结果不对应正式通过 | §0.3、§6、§7、§8 |
| HANDOFF 三大先处理 | 选中与出图；搜索与清单；截止库存与导出筛选结果 | P0-01…15 全覆盖 |
| HANDOFF 按定稿补齐 | 库存查询；多货主通用设置；截止库存；其余入口和子页 | P1-01…08、P2-01…09 |
| HANDOFF 同样本验收/开工与交付 | 3 款 4 行 89 包 26.8540 吨等；先只读核对/输出理解/逐项差异/证据/截图/实际 PNG/Excel/未解决项 | §2.2、§6、§8 |

## 4. 冲突处置与决策口径（落入规格 + 台账）

> 本节是 P17 旧条款的修订/取代口径；原文保留。逐条对应 `DECISION_LOG` P19-3…P19-14 与 P19-15（旧条款清单）。

### 4.1 统一选择（取代 P17-14 的可见交集口径）

1. **一个选择状态**：表格左侧勾选、表头全选、行尾「加入已选」（保留入口时）全部读写同一个选择集合；不再有「当前页局部勾选」与「跨搜索已选」两套计数。左侧勾选状态反映已选；任何批量动作不移动表格布局。
2. **稳定身份**：`ownerCode + warehouseCode + productCode + layer`（`layer` 为实际底层/所在层；分行/桶行保存其底层行身份集合，避免重复）。选择按稳定身份去重，不按显示名/型号合并；同名跨货主不合并。
3. **保留范围**：换搜索、翻页、排序、切换视图/层（层切换时对不再适用的选中项保留但标为「当前层不适用」或按既有规则处理，不得静默清空或扩选）后保留**全部有效已选**；同一路由会话/返回恢复查询后仍在；刷新不要求恢复未持久化的选择（原型刷新后重置），但页面内返回/详情返回必须保留；不把选择写入 URL、localStorage 跨账号共享或保存视图。
4. **重核**：打开并排、客户图、按已选查截止或导出相关动作前，通过只读 `cells` 查询重核所选行的当前数量、有效性、字段权限与货主；重核期间加载态；失效行明确列示并排除（不静默扩大/遗漏），用户可移除或重新选择；不能核验时阻止动作并提示重试。
5. **有效零库存**：零库存行若仍在当前库存范围中（包吨均为 0）是有效选择，保留并在选中栏/图片显示 0；不把它当失效或未找到。若身份已不存在/范围失效，按失效处理。
6. **筛选外已选**：已选不要求当前可见；选中栏显示「另有 N 行含筛选外库存」或等价提示；客户图范围 = 全部有效已选（不是当前筛选交集）；并排同理；「只看已选」为只读视图，可返回原查询（原查询条件/页码/排序/滚动恢复）。这与 P17-14「只作用于当前可见交集」不同，按本款取代。
7. **不新增导出已选**：导出仍按当前有效筛选或行内单家范围；「按已选查截止」是只读查询入口，进入截止后按可见确认范围导出（§4.6），不是新导出 API。
8. **上限**：清单每项/URL/单次 `cells` 请求有明确上限；已选集合可跨多次搜索累积，但读接口按 ≤200 cells/批请求并合并，不静默截断；按已选查截止若超过单次上限，明确提示分批核对/不使用，不自行丢弃；客户图过长时提示分组，不生成缺行图片。

### 4.2 客户图（修订 P17-15）

1. **生成方式不变**：前端浏览器 Canvas 生成 PNG；不新增服务端出图依赖/API/库；不自动发送。
2. **范围默认与精确性**：有已选→默认「已选（全部有效已选行）」；无已选→当前筛选；用户可显式在两者间切换（切换时重新取数/重核，显示范围摘要）；已选范围按精确 `owner+warehouse+product` cells 求交/汇总，不把仓库集合与商品集合做交叉组合；不按前 200 行截断，使用服务端完整/分批读取；`cells` 与当前筛选不混用。
3. **货主**：一次只输出一个货主；多货主必须显式选择（<select> 默认「请选择一个货主」）；不静默取第一个；选择后若货源变化导致所选货主无行，提示重新选择。
4. **默认与可选显示项**：**默认隐藏货主名称、仓库、待发**；默认数量指标为「在库」；可显式切换「可发」、显示仓库、显示货主名称（若开启）、显示待发/编码/其他字段；字段集合受 `P1-03` 有效方案与 `visible && exportable` 权限约束；品名、型号固定；不显示内部 code/UUID/货主编码/`batchId`/库值。
5. **分行**：图片可临时选择按商品汇总/分仓/批号/等级/批号+等级/逐桶（受可用数据约束；多货主/多商品不再被限制为单货主单商品，按 P1-05 统一分组）；未记录批次只出现一次并标「未记录/未分批」，不推算；按批号/等级/逐桶的「可发」在无逐批待发分配依据时**阻止并提示**改看在库或按商品汇总，禁止填零/按比例拆分；分仓=按仓库分组并显示每仓数量；「批号给客户」示例 26A-101 21 件/6.9604 吨必须可由夹具复现。
6. **字段**：按显示方案（通用/货主覆盖/临时调整）+ 有效权限；字段包含业务编码、品类、包装、包装颜色、打包带颜色、单位、动态属性（自定义字段）；客户图字段与库存/对比列独立；不能用方案开启被权限关闭的字段。
7. **复制与保存**：提供「复制图片」与「保存图片」；复制使用 Clipboard API，权限/浏览器不支持时显示中文降级提示并保留保存；保存 PNG 文件名包含业务上可识别信息（如货主/在库或可发/日期），不含内部标识；保存/复制前必须已生成当前图；图片底部提示「数量随库存变动，发货前请再次核对」。
8. **拦截（阻止生成并禁用按钮）**：多货主未选；同名同型号不同商品且未展示业务编码；按可发出图存在计划缺口；按批/等级/逐桶按可发且无逐批依据；图片过高（超过 Canvas 安全高度）；加载失败/无有效行。零库存（确认 0）不阻止；单货主缺失/重核失败阻止并提示重试。
9. **清单出图**：只含本清单解析后的有效商品（不带入既有已选）；已排除项提示；待选/未找到未解决前阻止（P0-06/P1-08）。
10. **变更提示**：图片生成后库存/权限/方案变化，再次打开/重新生成需重新取数；已生成图片不因后台变化自动更新；不缓存旧图冒充当前。
11. **微信可读性（可执行验收；2026-12-15 T11 F-DR-06 设计变更）**：
    - **目标**：客户图按微信聊天窗口约 **390px 宽**显示时，**正文与关键字段的有效字号 ≥10px**（品名、型号、业务编码（若显示）、包数、吨数、合计、批号/等级/仓库（按当前分组/显示项）等必要字段清晰可读；标题/合计可更大但不得以标题代替正文）；不得以「点开放大」代替验收，撤回 T7「微信聊天窗口缩放后仍易读」的无证据结论。
    - **有效字号口径**：有效字号 = Canvas 字体 px ×（390 ÷ 图片逻辑宽度）。例：逻辑宽 960 时正文需 ≥25px 才能达到 10px 有效字号；实现可自由选择**逻辑宽度、字号、版式/列布局**（如收窄逻辑宽、增大字号、减少列/分行、改单列/多列版式）以达标；同时保持 2x PNG 输出（物理宽 = 2 × 逻辑宽）与原有清晰度，不得用低分辨率/缩小物理图代替。
    - **必须保留**：前端 Canvas PNG、不新增服务端出图 API/依赖/库、不自动发送；一次一个货主（默认隐藏货主、多货主显式选）；默认隐藏仓库/待发、默认在库/可切可发；按商品汇总/分仓/批号/等级/批号+等级/逐桶分行；字段按显示方案与 `visible && exportable`；复制/保存及中文降级；同名歧义/计划缺口/可发+无逐批依据/过长/多货主未选等拦截；零库存出图显示 0；清单出图只含本清单；26A-101 21 件/6.9604 吨与 3 款 76 包 22.9140 吨夹具；底部「数量随库存变动，发货前请再次核对」提示。
    - **验收方法**：记录逻辑宽/物理宽（2x）/正文字号/关键字段字号，按 390px 显示折算有效字号并给出计算；生成实际 PNG 回读尺寸；用 390px 等比模拟图（`.local/evidence/p19/`）与设计审计复验可读性；在浏览器/E2E 中可核对导出的布局参数或等价纯函数。过长图片仍按既有安全高度拦截/提示分组，不因字号增大而缺行。
    - **边界**：未在真实微信客户端验证时，结论只能写「390px 等比模拟 + 实际 PNG 回读达标」，不得写成微信客户端实测通过；真实微信样本由用户/后续现场补验。

### 4.3 显示方案与 owner capability v2（新增/取代 P17 本地偏好范围）

1. **服务端公共方案**：通用方案（scope=`*`）存 060 `stock_display_plan_versions`/`stock_display_plan_heads`（版本/头表）；管理员可编辑、保存新版本并即时生效；历史版本保留（superseded），保存写审计 `stock.display_plan.save`，带 `baseRevision` 乐观锁、幂等键、相同配置 422、非法配置 422。
2. **逐货主覆盖**：owner capability 配置升级 `schemaVersion=2`，新增 `display` 段（`inherit` 或 `viewFields/shareFields/groupMode`）；管理员通过既有 owner capability 保存入口维护（沿用版本/head/审计/幂等/乐观锁与 `owner.capability.save`，`changedSections` 增加 `display`）；未设置或 `inherit=true` 使用通用方案；「改用通用方案」= 删除覆盖并继承；v1 版本按继承通用方案解释，仍可读；新保存写 v2。
3. **方案内容**：`groupMode` = `none`（按商品/默认）/`batch`/`grade`/`batch_grade`/`bucket`；`viewFields` = 库存与内部对比附加字段；`shareFields` = 客户图片附加字段；品名/型号固定；数量/单位/仓库分布作为客户图控制项（默认见 §4.2），不入字段权限扩张；字段键白名单 = 业务编码（`externalCode`）、品类、包装、包装颜色、打包带颜色、单位、动态自定义字段（`cf:<key>`）；禁止内部 `code`/`id`/`ownerCode` 等；动态字段必须在全局启用且对该货主有效可见；默认值取当前业务默认（编码可见等与 P17 有效配置一致，逐步由实现按默认表确定，不得依赖货主名）。
4. **权限**：方案只选择「在已允许字段里显示哪些」；运行时有效字段 = 全局 AND 货主能力的 `visible`（库存与对比）∩ `visible && exportable`（客户图）∩ 方案；保存时对当前不存在的字段/显式禁忌字段 fail closed（422/`CAPABILITY_CONFIG_INVALID` 或 `DISPLAY_PLAN_INVALID`）；字段后来被权限关闭时运行时收紧并提示，已存方案不删除配置但不得泄露。
5. **管理员 vs 仓管员**：管理员维护通用/货主方案并可保存；**仓管员不写公共方案**，只能在当前会话临时调整自己的查询展示与客户图片内容（视图字段/图片字段/分行/图片选项），调整仅对自己当前页面生效、退出/刷新恢复公共方案、不影响其他账号或公共数据、不突破字段权限；临时调整不发写请求；无仓管员个人方案表。
6. **实时预览**：设置抽屉选择通用/货主范围、字段勾选、分行模式时即时用样例数据/当前数据预览效果；不保存即不生效；保存后新查询/新图使用新方案；「恢复继承/恢复默认」清楚说明范围。
7. **持久化与兼容**：通用方案在 060；逐货主覆盖在 owner capability v2 JSON；旧本地 `StockDisplayPrefs`（`view/split/show`）保留为列设置/个人视图偏好，不得与公共方案混淆或互相覆盖；`kind=stock` 保存视图与 localStorage key/schemaVersion 不变；显示方案不改变库存查询数据口径、排序、保存视图或导出数据列权限（Excel 仍按有效权限/既有 exportable）。

### 4.4 分行取消单货主单商品限制（修订 STOCK_GROUP_V2_SPEC §4.2/§5.2）

- `split=batch|grade|batch-grade|bucket` 可用于任意当前筛选/已选集合（多货主、多商品、跨仓）；服务端与前端使用同一分组键与去重：`owner + product + warehouse（明细视图）+ batch/grade/pieceWeight`（按对应模式）；聚合层无批次行归入「未记录/未分批」，不与桶行混合、不推算；底层行只计一次；分组不改变账面包吨与合计；全部层列头仍标「合计」。
- 保留非法枚举/非法层 422；原 `STOCK_SPLIT_SCOPE_INVALID` 仅用于非法 split/层组合，不再用于「非单货主单商品」；旧单货主单商品 URL/验收继续有效。
- 客户图分行遵循同一分组键（并按图片字段/权限）；图片按货主分开，不能跨货主合并输出。

### 4.5 综合搜索、清单与匹配一致性

> **P24-20 注记（2026-12-18 用户澄清；`DECISION_LOG` P24-20）**：①`master_products.code` 在非内部 UUID 时是真实商品编码（如 003/011/014；内部 UUID 表示未赋业务编码，不展示/不匹配）；`external_code` 是外部/业务编码，两者不同。②旧“不匹配内部 code”表述改为“**不匹配内部 UUID/货主编码；非内部 UUID 的真实商品编码可搜**”。③综合搜索新增固定字段键 `productCode`（标签“商品编码”，位于品名/型号之后、业务编码之前）；固定在搜索项下拉中可见可用，**不因货主能力字段配置隐藏**；只匹配非内部 UUID 的真实 `master_products.code`；占位改为“货主/品名/型号/商品编码，如 003 或 货主 003”；`searchFieldLabel`/综合搜索 chip 显示“商品编码”；命中高亮与库存查询/分桶/客户图/as-of/型号候选/清单同一生效条件；`keyword` 语义不变。**`productCode` 为固定业务字段（与 name/model/ownerName/warehouseName 同类）：始终参与 `all` 综合搜索且 `searchField=productCode` 始终允许，不受货主字段 visible/searchable 自定义权限关闭影响；不要求先选货主——未指定货主时按行匹配所有货主的真实商品编码（如 003/011/014 分属不同货主均可命中），指定货主时仍按原货主过滤；不写库存。** ④旧 P18/P19 历史测试规则按 P24-20 改写（保留历史行；原“searchText ACR-032 不匹配内部 code”失效，改为真实业务商品编码可命中，并补内部 UUID 负向断言）。

1. 新增 canonical 搜索条件（`searchText/searchField/searchExact` 或等价命名，§5.2/§5.6），Web 列表、分仓、客户图、截止、清单解析共用同一归一化/分词/匹配实现；旧 `keyword`/`fragments`/`productList` 语义保留，不能改变旧 URL 结果含义；最终实现需在 API/契约写明两套参数关系。
2. 归一化：Unicode NFKC、大小写不敏感、首尾去空白；不改变展示原文；高亮基于归一化命中、安全转义；**不匹配内部 UUID/货主编码；非内部 UUID 的真实商品编码（`master_products.code`，如 003/011/014）可搜**；受有效 `searchable`/可见权限约束（**`productCode` 商品编码为固定可搜索业务字段，不因货主能力字段配置隐藏**）；货主名、仓库名、品名、型号、**商品编码（productCode）**、业务编码、品类、包装、包装颜色、打包带颜色、单位、动态属性进入多字段搜索（字段是否可搜索以全局 AND 货主有效配置与已确认字段为准；`name/model/productCode/externalCode` 按上述规则可用）。
3. 分词：逗号/分号/顿号/换行/`|` 分组任选；组内空格片段同时满足（片段可命中不同字段，如「中新 003」= 货主中新 + 业务编码/型号 003）；精确模式整字段相等；单字段选择器将搜索限制在该字段。
4. 交互：即时刷新（受控输入不因组合输入法误触发）、清空、字段选择、模糊/精确提示、粘贴多行转清单、唯一结果 Enter 加入统一已选、命中高亮；搜索范围占位文案准确（不再写「货主」却只查商品）。
5. **清单解析（§5.3）不新增专用接口**，复用 `GET /api/v1/web/lists/stock` 的 `searchText/searchExact` 服务端匹配与全量分页（`pageSize` 分页循环直到 `rows >= total` 或不足一页），前端按货主+商品归并候选并逐项选择/排除；与搜索共用字段/归一化/分组；输入上限 200 项/每项长度按契约；单次结果不是前 200 行截断（服务端全量匹配）；选择/排除/去重/零库存/未找到状态按 §4.8；未解决阻断应用/合并/出图。

### 4.6 截止库存（修订 P17-12/13/客户已选）

1. **精确商品/型号**：`productCodes`（多值精确、业务稳定身份）取代/补充模糊 `product`；`ownerProducts` 为「货主+商品」成对精确条件（≤200，超限/格式非法 422），用于型号候选按货主+商品身份应用，SQL 以 `(owner_code, product_code)` 成对匹配，不得由 `owners`×`productCodes` 产生笛卡尔组合；`productModel` 保留；旧 `product` 文本模糊语义不变；003 不得匹配 1003；跨货主同码不混合；候选（§5.6）是截止日/货主/仓库范围实际存在的商品，返回货主+商品身份、业务编码/名称/型号/包吨/仓库数，受字段权限裁剪，不暴露内部 code 作为展示；候选选择器以「货主+商品」去重/取值，标签显示货主与业务编码/型号，搜索无候选时不得把已选伪装为候选。
2. **按已选查截止**：已选栏入口只读跳转 `/stock/as-of?cells=...`（cells 为该次精确 owner+warehouse+product 组合，≤200，重复去重）；进入后先显示「来自已选 N 个仓库商品组合」只读结果，日期默认/按当前选择，用户确认范围后再查询/预览/导出；不直接下载；批号/等级/桶/单层选择转整款全部层时醒目提示范围变化并提供返回查询；cell 在截止日无余额行→明确列「无余额行」并说明导出只含实际行；cell 身份失效/无权/格式错误→条件失效并禁导出、不扩大；不新增「导出已选」API。
3. **草稿/加载/失效**：筛选控件 draft vs applied；未提交变化显示「条件已变更，请先查询」；查询中/失败/范围失效/版本不一致/无结果均禁用所有下载入口；恢复原值或新查询+预览同版后开放。
4. **版本/预览**：`versionToken` 必须覆盖完整全筛选明细（按稳定键排序的仓库+货主+商品、包数、吨数、数据提示、快照/口径、筛选（含 `ownerProducts`）、汇总视角、有效导出配置）；同合计换明细 409；查询、汇总、预览、下载同一快照/同版本；`export-preview` 服务端从全量结果生成分组预览（每工作表和单家范围，含第 201 行同款）并返回范围/行数/款数/货主/文件名单家列表/token/生成时刻；前端只展示，不从首页 200 行重算；legacy 兼容无令牌可下载但新 UI 必须带令牌；导出前范围校验。
5. **范围与下载入口**：
   - 页头主导出 = 当前有效全筛选（分页不影响，待确认不导出）；
   - 行内/单家导出 = 该货主 ∩ 当前筛选；服务端先过滤再生成，其他货主不得出现在隐藏行/缓存/共享字符串/任何工作表/CSV；
   - 单家预览只影响本次下载；关闭后再次点击页头主导出，若曾改变单家范围则必须先打开范围预览/核对（严格 D3），普通未变更同范围一键导出保留；
   - 按批/等级/桶/单层转整款时，所有下载入口（主、预览、行内、按已选）先显示「按整款全部层导出」/范围变化提示；行内预选该货主并展示范围；未分配待发不可填零/比例拆分；
   - URL 保存日期/货主/仓库/型号/关键词/层/cells/排序/页签/页码/汇总视角/范围变化标记；刷新/返回/分享不扩大；失效保留条件不加载全量。
6. **Excel/CSV 格式**：默认三工作表（对账汇总/商品汇总/分仓明细）保留，每表标题/截止日/有效范围/生成时刻/实际过滤条件；冻结表头/关键列；长名称型号自动换行；表头/标题/合计加粗醒目；**静态值、无公式**（不照搬原型公式）；业务编码文本保留前导零、包数整数、吨数数值四位小数；合计跨页；负库存数据提示；每仓/全局商品数去重；文件名含日期/范围/单款业务编码或安全型号/款数/行数/上海生成时刻毫秒，不含内部 code/UUID/货主编码；legacy 8 列入口保留至少一个批次、旧断言不删；CSV 保留 8 列明细+合计；实际打开视觉验收见 §7。
7. **行内导出与 D3 的关系**：P17-3 D3 的「普通同范围一键完成」保留；本款把「单家预览关闭后再点主导出」升级为必须重新确认（与最终 HTML 一致），替代 P17 对 D3 的较窄处置；同时保留所有旧 D3 验收（单家文件隔离、关闭后显示页头范围）。

### 4.7 盘点、循环盘点与重量（修订/恢复 STOCKTAKE_SPEC §11 的能力边界）

1. **重量建议（全仓盘点聚合层明盘）**：当系统快照包数 > 0 时，默认按「快照吨数 ÷ 快照包数 × 实盘包数」按整数克计算并四舍五入到 100 克（0.0001 吨）给出建议；用户手工修改吨数后标记 `manual`，之后改包数不静默重算；显式「恢复默认」才重新折算并标记 `estimated`。系统包数为 0（指定零快照、盘盈发现行）不能折算，吨数必填（`manual`）；半包/拆包按 STOCKTAKE_SPEC 手工吨数。`weight_source` 保存 `estimated|manual`；历史 NULL 视为未知/手工，不自动重算。
2. **盲盘边界**：盲盘未揭示时不返回/不显示系统包吨、均重、差异或建议值；包吨手填，保存 `manual`；揭示后已录值不自动覆盖，编辑时显式「恢复默认」可重新折算并标 `estimated`；盲盘揭示规则/令牌/审计口径不变（§14 B6e-1 继续有效）。
3. **循环盘点聚合层**：已有默认比例折算与手工覆盖保留，补齐显式「恢复默认」按钮与 `weightSource` 持久化；计算/舍入/手工规则与全仓一致；桶层仍按件数×具体件重只读折吨，不适用重量建议/来源；保存失败保留输入与来源状态。
4. **服务端校验与兼容**：读数保存请求 `weightSource` 可选；缺省按 `manual`（旧客户端兼容）；显式 `estimated` 必须与服务端按快照公式重算的值一致（否则 422 `STOCKTAKE_WEIGHT_SOURCE_INVALID`）；未揭示盲盘拒绝 `estimated`；服务端返回来源用于重开抽屉判断；未揭示/无权限不泄露系统数。
5. **来源持久化迁移**：唯一 060 在 `stocktake_readings` 与 `cycle_count_readings` 各增 `weight_source VARCHAR(16) NULL`（带 CHECK/枚举限制）；down 删除列；不回填历史；不新增表；若实现发现需要其他字段/表，停下报告。
6. **上限统一**：新建盘点指定商品上限 **200** 统一前端、契约、后端、文案、OpenAPI；>200 拒绝/提示；循环盘点既有上限复核为 200（若不同按现行规格统一/报告）。
7. **循环盘点列表筛选**：`GET /cycle-counts` 支持 `filter=all|unrecorded|changed`（服务端分页前过滤）；`unrecorded` = 存在未盘行的单据（含聚合层/桶层按各自未盘判定），`changed` = 存在差异行的单据；整单头部统计不变；列表高级筛选/URL/chips 提供入口；详情 `lines?filter=` 保留；不新增统计接口；盲盘未揭示不得借列表泄露差异（列表仅返回既有允许的整单汇总；不得新增未揭示差异计数查询）。
8. **连续录入跨页**：全仓盘点/循环盘点/桶层保存成功后，按保存后的**整单未盘数量**决定是否还有下一未盘行/桶；若当前页/筛选无下一行，自动切到「未盘」筛选并请求下一页/下一条，焦点移到新行；空值不自动保存；保存失败保留输入/焦点；Enter/Tab/Esc 保留；整单统计/回写范围不变；验证 21 行全仓与 51 行循环（含桶层）跨页。

### 4.8 零库存与状态语义（跨页统一）

| 状态 | 含义与表达 | 是否可选中/出图/操作 |
|---|---|---|
| 零库存 | 该身份在当前范围存在且包数、吨数确认为 0（可能来自库存行零余额或明确零结果） | 可明确选择、并排核对、发送客户图（显示 0）、参与截止选择并说明无余额；可带「零库存」提示但不阻止 |
| 未找到 | 输入/清单项在当前允许范围找不到任何匹配身份 | 阻止应用/合并/出图/按清单出图；说明可能在其他货主/仓库/筛选范围外，提示调整或排除；不当作 0 |
| 无法核验/计数失败 | 查询/计数不可用（如 `total=null`、接口失败） | 不用 0/本页行数代替；显示「总数暂不可用」/错误+重试；不生成/导出不完整结果 |
| 待选择 | 清单/搜索命中多个候选身份，尚未选择或排除 | 阻止应用/合并/出图；要求选择或明确排除 |
| 已排除 | 用户明确将清单某项排除 | 不计入合计/图片/合并；可恢复；不能算未找到 |
| 无余额行/已失效 | 截止按已选进入后，该截止日无余额行（不是身份失效） vs 身份/范围失效 | 无余额行：列示说明「导出仅含实际返回行」，不伪造 0 行；身份/范围失效：显示条件失效、禁导出、不扩范围 |

产品硬规则：未找到/待选未解决阻止误操作；零库存不阻止；三种以上状态不得用同一标签/空态互相冒充。

### 4.9 其他页面

- **异常包核对摘要**（P2-06）：登记前只读摘要 + 用户确认；不新增 API/页面/假写入；保留表单校验/草稿/幂等/权限/作废规则；确认后的失败保留输入；不改变库存。
- **概览留白/缺口下钻**（P2-07）：只做布局/密度优化，保留双视角/指标/构成/最近变动/上月末/缺口摘要/对象跳转；缺口按仓-货主-商品格计算，不得跨仓抵销或直接调账；不留大片无信息空白。
- **详情双击/返回/KPI 单位**（P2-08）：保留双击仓库↔商品互链与返回恢复（筛选/页码/来源/统一已选）；两详情 KPI 计量主/副单位统一（在库/待发/可发以同一主单位+副单位表达，计划缺口同时说明包吨）；保留计数失败 `total=null`+「总数暂不可用」+重试、≤200 截断明示、空态/错误、当前页导出。
- **查询密度**（P2-01）：1280×800/1440×960 同场景正常长度样本首屏完整可见行数 ≥5/≥7（优化目标 6/9）；修复 1280 控件重叠、可发单位遮挡；品名/完整型号/业务编码同列分行、行内动作收拢；不得删除筛选/列设置/已选/对比/汇总功能；不硬编码假数据凑密度。
- **原型不进入产品清单**：演示数据/角色切换/样本开关/演示时间/模拟写入/禁用按钮假行为/本地方案作为公共配置/公式导出/固定 100 上限等；逐项见 §7。

### 4.10 旧条款处置清单（保留历史）

| 旧条款 | 处置 |
|---|---|
| `DECISION_LOG` P17-14 跨搜索已选限定「当前可见交集」 | **被 P19-3 修订**：保留全部有效已选；重核后作用于全部有效已选；不新增导出已选、不改变导出范围不变 |
| `DECISION_LOG` P17-15 客户图范围/字段/默认 | **被 P19-4 修订**：默认已选（有已选）/当前筛选；默认隐藏货主/仓库/待发；分行/字段/复制/拦截/单货主规则按 §4.2 |
| `DECISION_LOG` P17-22 不做 060 | **被 P19-1/P19-11 修订**：本批唯一允许 060（通用显示方案 + weight_source）；其余不做项保留 |
| `DECISION_LOG` P17-3 D3 窄口径、P17-13 版本令牌 | **被 P19-10 修订**：D3 关闭单家后主导出重新确认；令牌覆盖全明细+有效配置；预览服务端全量分组；P17 既有 D1/D2/D3 测试保留并增强 |
| `DECISION_LOG` P17-7 搜索参数范围 | **被 P19-7 扩展**：新增综合搜索/字段选择/NFKC/精确/高亮；旧参数语义保留 |
| `DECISION_LOG` P17-8 未盘/差异筛选 | **P19-12 补充明确**：循环盘点列表也提供未盘/差异筛选（可入高级筛选）；详情筛选保留 |
| `DECISION_LOG` P17-4 Excel 格式 | **P19-10 补充**：冻结/换行/加粗/醒目合计/静态值无公式；三表/legacy/CSV 保留 |
| `STOCK_GROUP_V2_SPEC` §4.2/§5.2 单货主单商品分行限制 | **被 P19-6 取消**；其余分组/去重/合计口径保留 |
| `STOCK_GROUP_V2_SPEC` §1.4「不建 060」、§5.2 `split` 限制、§4.2 已选/客户图、§5.4 参数表、§5.5 导出/预览 | **由 P19_SPEC §4/§5 修订**；P17 旧文保留并加 P19 提示；P17 24 项规则与其余能力继续有效 |
| `STOCK_PAGE_SPEC` §0.4/§0.5.3 截止筛选/导出/恢复 | **由 P19_SPEC §4.6/§5.6 增补**（cells/productCodes/草稿禁导出/令牌/服务端预览/D3/精确商品）；其余继续有效 |
| `STOCKTAKE_SPEC` §4/§5/§11/§17 指定商品 ≤200、重量折算/来源、连续录入、未盘/差异筛选 | **P19-11/12 落地/强化**：200 全链路统一；重量建议/恢复/`weight_source`；循环列表筛选；跨页连续录入；既有业务要求不废弃 |
| `P3_0E_SPEC` §15 异常包、§16 循环列表、§17 循环详情 | **P19-13/12 补充**：登记核对摘要；循环列表未盘/差异筛选；详情筛选保留；旧 reset/权限/盲盘口径不变 |
| `P5_3_SPEC` §4.2/§4.7 owner capability schemaVersion 1 | **由 P19-5 升级 v2（display 段）**；v1 读取兼容；字段有效值/只收紧/审计/历史版本规则保留 |
| `P17_ACCEPTANCE` R-06（盘点 UI maxCount 100 vs 合同 200 等） | **由 P19 关闭目标**：P2-05 统一 200；as-of closeVersion 文案/回读等随 P19-09/10 回归；旧验收记录保留不改写历史 |
| `P16`/其他无关批次 | 不受本批影响；不扩大范围 |

## 5. API、契约与迁移 060 方案

### 5.1 通用原则

1. 所有读接口只读、同一只读快照/事务；查询、汇总、预览、下载、客户图取数、清单解析、型号候选同源；读前后 `stock_aggregate`/`stock_buckets`/`stock_journal`/`operation_log` 指纹不变。
2. 服务端返回权威数字；前端只做显示换算/分组渲染，不重算库存合计/可发/库龄/缺口；导出/预览由服务端全量结果生成。
3. 只增不改：新参数与旧参数并存；旧参数/旧响应键保留；未知参数严格 422；旧 URL/legacy 兼容。
4. 响应不向 UI/导出泄露内部 code/UUID/货主编码（定位码仅接口/URL 使用）；显式权限错误中文可读；错误码见 §5.9。
5. 写操作：只有 admin 显示方案保存、owner capability 保存与既有盘点/循环读数保存；沿用幂等/乐观锁/审计；不新增写接口（除显示方案配置写）；不新增权限点。
6. 新 API 文档由 `npm run openapi` 更新 `docs/api/ENDPOINTS.md`/`openapi.json`（属于实现阶段；本 T1 不改 API 文档）。

### 5.2 库存查询 `GET /api/v1/web/lists/stock`（兼容扩展）

**保留**现有参数（`page/pageSize/direction/sortBy/owner/warehouse/product/layer/source|scope/warehouseCodes/productCode/...` 全部 P17 参数）与响应字段；新增/扩展：

| 参数 | 规则 |
|---|---|
| `cells` | 可重复（或 JSON 数组，实现统一契约）；每项 `[ownerCode, warehouseCode, productCode]` 精确组合（URL 编码）；去重；单次最多 200 项；格式/长度/未知码 422 `STOCK_CELLS_INVALID`；与其它筛选 AND；不匹配内部模糊；返回精确行（含零库存）及缺失列表 |
| `searchText` | 综合搜索原文；与 `searchField/searchExact` 配套；与旧 `keyword/fragments` 并存且语义独立（旧参数不变）；≤200 字符；归一化 NFKC/大小写；逗号等分组、空格 AND |
| `searchField` | 可选字段键（`all` 默认；允许的显示/可搜索字段）；**含固定字段键 `productCode`（商品编码；位于搜索项中品名/型号之后、业务编码之前；固定可见可用、不因货主能力字段配置隐藏；与 name/model/ownerName/warehouseName 同类固定字段，始终参与 `all` 且 `searchField=productCode` 始终允许，不受货主字段 visible/searchable 关闭影响；只匹配非内部 UUID 的真实 `master_products.code`，不匹配内部 UUID/货主编码；不要求先选货主，未指定货主时按行匹配所有货主的真实商品编码如 003/011/014，指定货主时仍按原货主过滤；覆盖库存查询/分桶/客户图/as-of/型号候选/清单）**；未知/不可搜索 422 `OWNER_FIELD_NOT_SEARCHABLE`/`STOCK_QUERY_INVALID`；`keyword` 旧语义不变 |
| `searchExact` | 布尔；整字段精确；仅作用于 `searchText` |
| `split` | 取消单货主单商品限制；保留枚举校验与层/权限约束；服务端分组键+去重；非法 422 |

**响应扩展**：保留原字段；新增 `selection`（当传 `cells` 时：`requested` 数量、`matched` 数量、`missing: string[]`（内部定位键，仅用于前端标出失效，不展示）、`zeroStockCount` 可选）；`search` 归一化回显可选；`split` 组键/未分批说明可选；不返回任何不允许字段。

### 5.3 清单解析（复用现有 `GET /api/v1/web/lists/stock` 全量分页；**不新增接口**）

> **校正（2026-12-15 T13，T7 发现 F-02，用户授权）**：原规格要求新增只读 `POST /api/v1/web/stock/query/list-resolve`；实现未交付该路由/后端（T2 未交付），实际 Web 使用 `GET /web/lists/stock` 的 `searchText/searchExact` 多轮全量分页逐项解析，并在前端按货主+商品归并候选。用户授权按实现校正规格、**不新增接口/不改代码**。理由：现有列表 API 已能在服务端按综合搜索规则全量逐项匹配，新增只读接口会造成第二套匹配/分页实现与双实现漂移；功能验收口径（多候选/缺项/零库存/权限/去重/未解决阻断）不变。本节与 §5.2 接口清单、§5.7、§5.9、P0-06/P0-15/P1-06/P1-08、§6 A4/A9 已同步。

- **接口与权限**：复用现有 `GET /api/v1/web/lists/stock`（Web 登录、admin/operator 同权只读、无写入、无副作用）；**不新增 `POST /web/stock/query/list-resolve`**，不新增 `STOCK_LIST_ITEM_INVALID` 等专用错误码；服务端匹配/字段权限/综合搜索规则沿用 §5.2。
- **输入与全量分页**：清单文本按逗号/换行/分号/顿号/`|` 分隔、去空项、重复项单独标注，最多 200 项（超限使用既有 `STOCK_QUERY_LIST_TOO_LARGE`/前端校验，不新增接口）；逐项以当前查询作用域（货主/仓库/层等生效条件，排除当前页/排序/视图/分行/搜索框本身）调用列表 API：先 `searchText=<项>&searchExact=1`，无结果再 `searchText=<项>`（模糊）；每次请求 `pageSize` 分页循环，**直到 `rows >= total` 或某页返回不足一页**；不得只取首页/前 200 行，不得把当前页当全量。
- **服务端全量匹配**：匹配由服务端按 §5.2 的归一化（NFKC/大小写/trim）、字段、权限规则执行；不匹配内部 `code`/UUID/货主编码；不返回无权限字段；多仓/多货主超过 200 行仍返回全部匹配行。前端只对服务端返回的全量结果做候选归并（按 `ownerCode+productCode` 分组：仓库数、包吨、业务编码、`zeroStock` = 组内全部行包吨为 0）与状态展示，不截断、不伪造候选。
- **状态与去重（§4.8）**：组内无行 = `missing`（未找到，必须处理或明确排除）；单候选 = `matched`（组内全零另标 `zero`，零库存有效不阻断）；多候选 = `pending`（必须逐项选择候选或显式排除）；重复项/重叠库存/已被同项覆盖只计一次并提示；同名不同款、同码跨货主可区分；未解决（待选/未找到）阻止应用/合并/出图；权限不足/字段隐藏不得显示该字段。
- **应用**：选择候选或排除后，按稳定身份通过 `cells`（§5.2；单次 ≤200 分批）加入统一已选/清单出图，不依赖 `productList` 前 200 行；清单出图只含本清单（P1-08）；服务端不代替用户自动选择。
- **验收（服务端全量匹配）**：`web-lists-p18.test.ts`/`stock-p18.test.ts` 验证服务端搜索匹配、>200 行全量分页、多仓候选、权限裁剪、零库存/缺项区分；单测验证分页循环终止条件（`rows>=total` 或不足一页）与状态机；E2E `stock-p18-list.spec.ts` 验证逐项选择/排除/未解决阻断/零库存/多仓 >200 行/去重；**不以不存在或未实现的 `list-resolve` 路由作为验收项或失败项**；T13 不改变既有验证结论，未写通过。

### 5.4 显示方案 API（新增；仅管理员写）

- `GET /api/v1/stock/display-plan?ownerCode=...`（Web 登录）：返回通用方案（`schemaVersion`, `viewFields`, `shareFields`, `groupMode`, `versionNo`, `revision`, `updatedAt`, `updatedBy?`）、可选 `ownerEffective`（该货主有效字段/覆盖/继承状态）、可用字段目录（仅当前允许字段及权限标记；不含隐藏/禁止内部键）。无权限差别（只读）。
- `PUT /api/v1/stock/display-plan`（**仅 admin**；operator 403 `DISPLAY_PLAN_FORBIDDEN`）：Body `{ config, baseRevision, note? }` + `Idempotency-Key`；校验结构/字段键/大小/当前全局字段；与当前版本相同 422 `DISPLAY_PLAN_UNCHANGED`；`baseRevision` 不匹配 409 `DISPLAY_PLAN_BASE_CHANGED`；事务锁 head/写新版本/更新 head/写审计 `stock.display_plan.save`（前后版本号/哈希/变更段/操作者）；失败零写入；重放同一结果。
- 替代：owner capability 保存（`POST /api/v1/master/owners/:code/capability/versions`）新增 v2 `display` 段；`GET .../effective` 响应增加 `display` 有效方案（继承通用/覆盖来源）。沿用 P5-3 版本/审计/幂等/只收紧规则；`changedSections` 增 `display`。
- 错误码：`DISPLAY_PLAN_INVALID`(422)、`DISPLAY_PLAN_BASE_CHANGED`(409)、`DISPLAY_PLAN_UNCHANGED`(422)、`DISPLAY_PLAN_FORBIDDEN`(403)、`CAPABILITY_CONFIG_INVALID`(422 复用)；不新增权限点/角色；node 层只读接口不写方案。

### 5.5 owner capability schemaVersion v2（兼容 v1）

- 契约常量 `OWNER_CAPABILITY_SCHEMA_VERSION` 1→2；`ownerCapabilityConfigSchema` 接受 `schemaVersion: 1 | 2`（解析/存储保真：v1 旧版本仍可读，读取响应保留其版本 schema 或按明确规则返回；新保存默认写 2）；v2 增加可选 `display`：`{ inherit: true } | { inherit: false, viewFields: ..., shareFields: ..., groupMode: ... }`（字段校验见 §4.3）。
- 缺省/`inherit: true`：有效显示方案 = 通用方案；v1 配置视同继承；不改变已有入出库/条码/计量/字段有效配置；历史版本不迁移改写；新单绑定新版本为既有能力版本行为，不重算库存/单据。
- `changedSections` 增加 `display`；只改 display 也生成新版本/写审计（非空配置）；与当前相同 422 `CAPABILITY_UNCHANGED`；`baseRevision` 409 等 P5-3 行为不变；`P5_3_DESIGN`/SPEC 更新引用。
- 若实现选择把 owner 覆盖存入 060 表而非 owner capability，则**不满足本合同的「owner capability schemaVersion 升级与 v1 兼容」要求**，须停下报告重新确认；不得双写双源。

### 5.6 截止库存 API 扩展

- `GET /api/v1/stock/as-of` 新增：`productCodes`（可重复/多值，精确稳定身份；与 `product` 模糊并存）、`ownerProducts`（「货主+商品」成对精确条件，JSON 数组或重复参数，≤200，超限/格式非法 422；成对 SQL 匹配，不产生 owner×product 笛卡尔组合；与 `productCodes`/`cells`/`owners`/`warehouses`/`layer`/`basis` 组合为 AND；保留旧 `product`/`productModel`/`productCodes` 兼容）、`cells`（精确 owner+warehouse+product 组合；≤200；与其它筛选 AND；格式/未知/越权 fail closed；返回无效/无余额分类）、`searchText/searchField/searchExact`（与库存查询共用归一化/匹配；`product`/`keyword` 旧语义保留）、`rangeFromSelection`/范围变化标记（如需要由前端/URL 传来源，不泄漏内部）；响应新增 `cellsMeta`（requested/matched/absentCells/noBalanceCells；失效与无余额分开）、`rangeChange`（batch/grade/layer 转整款标记，若有）、预览扩展。保持 `date/basis/summaryBy/layer/packages*/weight*/negativeOnly/owner*/warehouse*/productModel/keyword/page/pageSize/sortBy/direction/tab`。
- `GET /api/v1/stock/as-of/export-preview`：返回三工作表/CSV 的服务端全量分组预览（每表前 5 行+总数/合计；单家范围时仅该货主）、`rowCount/productCount/ownerCount/owners[]/range/filename/versionToken/generatedAt/layout`；不生成文件不写审计；预览计算基于全量筛选结果（含第 201 行同款），不依赖前端 200 行。
- `GET /api/v1/stock/as-of/export`：保持 `format=xlsx|csv&layout=reconciliation|legacy&versionToken`；服务端校验 versionToken 覆盖全明细与有效配置，过期/任意明细变化 409 `STOCK_AS_OF_STALE`；单家先过滤再生成；新 UI 必带令牌；legacy 兼容无令牌；名/范围/格式按 §4.6；增加冻结/换行/加粗/醒目合计（XLSX）；不生成公式。
- `GET /api/v1/stock/as-of/model-options`（新增只读候选；**路径按 T7 F-03 校正，唯一路径**）：query `date`（必填/默认今天，上海日期，未来 422 沿用）、`ownerCodes/owner`、`warehouseCodes/warehouse`、`keyword`（可选，NFKC 多字段/片段）、`page/pageSize`（上限 200）；返回候选实际商品（ownerCode/ownerName、productCode? 仅作返回身份不展示、productName/productModel/externalCode（受权限，缺失「未记录」/null）/packages/weightGrams/warehouseCount/negative?）；候选按 `(owner, product)` 逐项返回，同款跨货主不得折叠；仅当前截止日范围存在的商品；不返回内部 UUID；不显示内部 code；权限裁剪；无数据空结果说明。**候选选择传 `ownerProducts`（成对身份）；`productCodes` 仍保留用于仅按商品的精确筛选。**
- `versionToken` 内容键（建议字段）：`version=2`、date、basis、closeVersion、snapshotAt?、filters（全部生效参数，包括 owners/warehouseCodes/warehouse/product/productCodes/ownerProducts/cells/keyword/searchText/searchField/searchExact/productModels/layer/packages*/weight*/negativeOnly/summaryBy）、稳定排序全筛选明细行（warehouseCode, ownerCode, productCode, packages, weightGrams, dataHint/negative, externalCode/display fields? — 仅按有效导出配置可见的展示字段）、有效导出配置（列/权限/格式/layout）、totals/汇总/行数/负库存行数、closePeriod/recomputeAvailable；保证同合计换明细必变，`ownerProducts` 增删/换货主必变，不因无关 UI 状态/分页变。

### 5.7 盘点与循环盘点 API 扩展

- 读数保存（现有 `PUT /stocktakes/:id/lines/:product`、`PATCH /stocktakes/:id/readings`、循环读数保存接口，名称以实现为准）：请求可选 `weightSource: 'estimated' | 'manual'`；缺省 `manual`；`estimated` 需与快照公式（100 克舍入）一致，否则 422 `STOCKTAKE_WEIGHT_SOURCE_INVALID`；未揭示盲盘拒绝 `estimated`（422，不泄露）；响应/明细/列表返回 `weightSource`（历史 null 可返回 null/`manual`? 契约明确：库空返回 null，UI 视作未知/手工）；保存仍只调用现有接口、不新增保存接口、不改变事务/令牌/幂等。
- `POST /api/v1/stocktakes`：`productCodes` 上限 200（契约/后端/UI/文案统一）；其余层/模式/范围/冲突/幂等不变。
- `GET /api/v1/cycle-counts`：支持 `filter=all|unrecorded|changed`（服务端分页前过滤，按单据存在未盘/差异行；整单统计不变；盲盘未揭示不新增泄露；详情统计字段保持）；`cycleCountQuerySchema` 已有参数，补齐实现与 OpenAPI；详情 `GET /cycle-counts/:id/lines?filter=` 保留。
- `GET /stocktakes/:id/lines` 及循环明细：`filter` 保持；响应整单统计字段（`unrecordedCount` 等）与 `filteredTotal` 语义不变；连续录入前端使用整单 `unrecordedCount`。
- 不改库存回写/作废/锁/窗口/发现行/桶层只读折吨/导出/审计；不新增页面/权限点/接口（除候选 `GET /stock/as-of/model-options`、显示方案读取/保存；候选/方案读写在 §5.4–§5.6；**清单解析复用现有列表 API，不新增接口**）。

### 5.8 异常包

- 不新增接口/状态计数；核对摘要纯前端步骤（在现有登记流程中增加只读确认，不改变请求体/幂等/权限）；作废/登记/权限/重复 409/有效包数口径保持不变。

### 5.9 错误码（新增/沿用）

- 沿用：`STOCK_QUERY_INVALID`、`STOCK_SPLIT_SCOPE_INVALID`（仅非法 split/层）、`STOCK_QUERY_LIST_TOO_LARGE`、`STOCK_AS_OF_CLOSE_UNAVAILABLE`、`STOCK_AS_OF_STALE`、`STOCK_AS_OF_LAYOUT_UNSUPPORTED`、`STOCKTAKE_BLIND_FILTER_UNSUPPORTED`、`OWNER_FIELD_NOT_SEARCHABLE`、`OWNER_FIELD_NOT_EXPORTABLE`、`CAPABILITY_CONFIG_INVALID`、`CAPABILITY_BASE_CHANGED`、`CAPABILITY_UNCHANGED`。
- 新增：`STOCK_CELLS_INVALID`(422)、`STOCK_AS_OF_CELLS_INVALID`(422)、`DISPLAY_PLAN_INVALID`(422)、`DISPLAY_PLAN_BASE_CHANGED`(409)、`DISPLAY_PLAN_UNCHANGED`(422)、`DISPLAY_PLAN_FORBIDDEN`(403)、`STOCKTAKE_WEIGHT_SOURCE_INVALID`(422)、`STOCK_AS_OF_DRAFT_UNSUBMITTED`（可选前端状态，不一定要服务端错误码；实现以契约最终为准）。所有错误中文可读，不泄露内部 ID/UUID/原始定位值；新增错误码仅用于读/配置/校验，不改写链失败语义。**清单解析复用现有列表 API，不新增 `STOCK_LIST_ITEM_INVALID`/`list-resolve` 专用错误码**；清单项超限/非法走既有 `STOCK_QUERY_INVALID`/`STOCK_QUERY_LIST_TOO_LARGE` 或前端提示（T7 F-02 校正）。

### 5.10 唯一迁移 060（`060_stock_display_plan_and_weight_source`）

- **Up**：
  1. `CREATE TABLE stock_display_plan_versions`：`id CHAR(36) PK`、`version_no INT NOT NULL`（全局递增，唯一）、`config_json JSON NOT NULL`、`config_sha256 CHAR(64) NOT NULL`、`note VARCHAR(500) NULL`、`created_by VARCHAR(80) NOT NULL`（FK→owner(username) ON DELETE RESTRICT，按现有迁移风格）、`created_at DATETIME(3) NOT NULL`、`superseded_at DATETIME(3) NULL`；唯一 `version_no`；CHECK `JSON_VALID(config_json)`；不存用户/货主私有覆盖（货主覆盖在 owner capability v2）。
  2. `CREATE TABLE stock_display_plan_heads`：`id TINYINT PK CHECK(id=1)`、`active_version_id CHAR(36) NOT NULL`（FK→versions(id) ON DELETE RESTRICT）、`revision INT UNSIGNED NOT NULL CHECK(revision>=1)`、`updated_at DATETIME(3) NOT NULL`；初始无行（未保存时运行时返回系统默认通用方案），首次保存事务插入/更新。
  3. `ALTER TABLE stocktake_readings ADD COLUMN weight_source VARCHAR(16) NULL` + CHECK（NULL 或 `estimated`/`manual`）；`ALTER TABLE cycle_count_readings ADD COLUMN weight_source VARCHAR(16) NULL` + CHECK；历史 NULL；不改其他列/约束；不新增 snapshot/流水/回写表。
  - 审计：`stock.display_plan.save`（通用方案保存）；owner capability `owner.capability.save` 已含 `changedSections` 扩为 `display`；不改既有审计字段；若新增审计 action 需要登记 `AUDIT` 文档/测试，实现阶段一并完成，不新增库存写链审计。
- **Down**：先删表（有版本行时按项目惯例拒绝/需确认，具体 down guard 遵循迁移规范；至少不能静默丢历史版本）/删 `weight_source` 列（恢复旧行为，历史来源信息丢弃需在回退演练记录）；回退后迁移链回到 059；不自动回滚产品代码以外数据；down 必须在隔离测试库演练并记录。
- **验证**：迁移 up/down/up、空表与非空回退、owner 空值/指纹、聚合差、历史数据默认；更新迁移链测试的固定 down 步数（060 后 118→120 文件/60 组；如 `migration-chain.test.ts` 之类写死次数必须补一步并证明）；`apps/api/src/db/migrate.ts`/schema-support/migration readiness 按现有模式登记 060（实现阶段）；不创建 061；若出现额外列/表需求立即停下报告。

## 6. 验收矩阵（同样本流程与场景）

> 所有验收以固定夹具/测试数据为准，不写死生产常量；API/契约与单测用隔离临时库/内存夹具，E2E 用独立临时库；完整测试只属于组级 L3，子批只做 `check:preflight` + `build` + 定向 API/单测 + L1/定向 E2E；本轮 T1 不执行任何测试。新测试文件应在 `impact-map.json` 登记；下表「拟落点」可在实现时调整但不得减少覆盖。

| # | 场景与断言 | API/契约落点 | 单测落点 | E2E 落点 |
|---:|---|---|---|---|
| A1 | **同样本选择/出图/对比/截止**：选中龙山 003/006/012 + 茂智A 003 → 3 款 4 行 89 包 26.8540 吨；已选栏首次打开客户图只含 3 款；移除茂智A 003 → 3 款 3 行 76 包 22.9140 吨；并排核对同步；按已选查截止保留 4 个组合 89 包，只读确认后导出只含 3 款 4 行；A 仓甲+B 仓乙不出现 A 仓乙/B 仓甲；单仓 1 包 0.2509 吨不带另一仓 3 包 1.0632 吨；客户图 PNG 为 2x、单货主、默认隐藏货主，且按 390px 宽显示时正文/关键字段有效字号 ≥10px（§4.2 第 11 条） | `web/lists/stock` `cells`；`stock/as-of` `cells`/export-preview/export | `stock-p18.test.ts`、`stock-as-of-p18.test.ts`；`stock-selection.test.ts`、`stock-customer-image.test.ts`（含 390px 有效字号/布局参数） | `stock-selection.spec.ts`、`stock-p18-image.spec.ts`、`stock-as-of.spec.ts`、`stock-three-pages.spec.ts`；390px 模拟图/实际 PNG 回读 |
| A2 | **003 vs 1003 精确商品与货主+商品身份**：截止/型号候选单选 003 只含 003 不含 1003，选 1003 只含 1003；候选以「货主+商品」为身份（同款跨货主 A/003+B/003 不折叠，选择只带所选货主行，`ownerProducts` 成对匹配不产生 owner×product 笛卡尔组合，超限/非法 422）；跨货主同码不混合；`product` 旧模糊仍可查；范围文本用业务名称/型号/允许业务编码；201 行同款进入预览/Export 计数；`ownerProducts` 纳入 versionToken/范围/预览/导出 | `stock/as-of` `productCodes`/`ownerProducts`/`model-options`/`export-preview`/`export` | `stock-as-of-p18.test.ts`（ownerProducts 成对、同款跨货主、token 变化） | `stock-as-of.spec.ts`、`stock-p18-search.spec.ts` |
| A3 | **批号/等级筛选、分行与导出/图片一致**：同款两批/不同等级/无匹配；全部层 LOT-901+AA 标签/URL/请求/行/总计/导出/图片一致；聚合层禁止应用；批号分行与批号筛选独立；`169 3.3 re`、`中新 003`、全半角、乱序/大小写列表/图/截止一致；加成 26A-101 21 件/6.9604 吨按批号+等级出图（夹具）；批号转整款所有下载入口提示，不能填零未分配待发 | `web/lists/stock` search/split；`stock/as-of` | `stock-p18.test.ts`、`stock-as-of-p18.test.ts`、`stock-customer-image.test.ts` | `stock-p18-search.spec.ts`、`stock-p18-split.spec.ts`、`stock-p18-image.spec.ts`、`stock-as-of.spec.ts` |
| A4 | **清单多候选/缺项/零库存/201 行（服务端全量匹配）**：同码跨货主、同名不同款、多仓 >200 行、真实零库存、缺项、重复项、部分重叠；每项经 `GET /web/lists/stock` 以 `searchText/searchExact` 服务端全量分页匹配（`pageSize` 循环至 `rows>=total` 或不足一页），不新增 `list-resolve`；清单候选按「货主+商品」归并（与截止 `ownerProducts` 同身份口径，不把同码跨货主合并）；逐项候选可选/可排除；未解决阻断应用/出图；排除项提示；零库存单列且允许；>200 行候选不丢；清单出图只含本清单 | `GET /web/lists/stock`（`searchText/searchExact` 全量分页）；`cells` | `web-lists-p18.test.ts`；前端状态单测（分页终止/归并/去重） | `stock-p18-list.spec.ts`、`stock-p18-image.spec.ts` |
| A5 | **同合计换明细 409**：同仓同货主两款 1↔2 包/吨互换、合计仍 3 包 0.9000 吨 → 旧版本预览/导出 409；其他明细/字段配置/范围/快照变化同样 409；重新预览后成功；legacy 兼容 | `stock/as-of` versionToken、export/export-preview | `stock-as-of-p18.test.ts`（内容键/409） | `stock-as-of.spec.ts` |
| A6 | **21/51 跨页未盘**：21 行全仓盘点、51 行循环盘点（含桶层）第 1 页最后一项保存后仍提示有未盘并自动定位下一页/下一条焦点；全部录完才提示无未盘；空值不保存；保存失败保留输入焦点；整单统计/回写不变 | `stocktakes/:id/lines`、`cycle-counts/:id/lines`（现有整单字段） | `stocktake-p18.test.ts`、`cycle-count-p18.test.ts` | `stocktake.spec.ts`、`stocktake-buckets.spec.ts`、`cycle-count-detail.spec.ts` |
| A7 | **重量建议/手改/恢复**：明盘聚合层包数→建议吨数（100 克舍入）；手改吨数后改包数不覆盖；恢复默认重新折算；`weightSource` 保存/刷新保留；零基数/发现行/半包/桶层规则；盲盘未揭示不显示/不返回建议；揭示后显式恢复；循环默认+恢复；历史 NULL 不自动重算 | 读数保存/返回契约；060 列 | `stocktake-p18.test.ts`、`cycle-count-p18.test.ts` | `stocktake.spec.ts`、`cycle-count-detail.spec.ts` |
| A8 | **多货主继承/操作员临时/第三家动态属性**：管理员保存通用方案→未配置货主继承；配置加成覆盖（批号+等级）→中新仍继承；第三家（未写死名称）按可用动态属性配置/显示；仓管员临时调整自己的查询/图片字段不影响他人、刷新/退出恢复公共方案、不能显示权限外字段；客户图按方案字段出图且 390px 宽显示时正文/关键字段有效字号 ≥10px（§4.2 第 11 条）；v1 配置兼容；审计/版本/409/422/403 | 显示方案 API；owner capability v2；060 表 | `stock-p18.test.ts`、`stock-display-plan` 单测 | `stock-p18-display.spec.ts`；客户图 390px 可读性证据 |
| A9 | **零库存完整流程**：零库存行在查询显示、可勾选、并排核对、生成客户图显示 0；清单中零库存单列不阻断（清单匹配复用 `GET /web/lists/stock` 全量分页，不再有 `list-resolve`）；未找到/待选择仍阻断；计数失败显示总数暂不可用不冒充 0；截止无余额 cells 与失效 cells 分开说明；不把零库存当缺项导出 | `web/lists/stock` zero 状态 + 清单全量分页（`searchText/searchExact`）；`stock/as-of` cellsMeta | `stock-p18.test.ts`、`stock-as-of-p18.test.ts` | `stock-p18-image.spec.ts`、`stock-p18-list.spec.ts`、`stock-details.spec.ts` |
| A10 | **长型号/全半角/乱序/特殊字符**：长品名/型号/编码换行不撑破；`003`、`1003`、`169 3.3 re`、全半角/大小写/乱序/星号问号波浪号/前导零不串款、不丢码；文件名可区分 006/012、长名截短保留差异；范围说明业务化 | 搜索归一化；Excel 文件名/单元格；预览 | `stock-p18.test.ts`、`stock-as-of-p18.test.ts` | `stock-p18-search.spec.ts`、`stock-as-of.spec.ts` |
| A11 | **大数据量/跨页/201 行/上限**：0/1/50/51/200/201 行；201 行导出/预览/分组；已选 >200 分批不静默截断；清单 >200 项拒绝/中文提示；新建盘点 200 通过/201 拒绝（前后端/契约一致）；分页不影响合计/导出 | `web/lists/stock`、`web-exports`、as-of、`stocktakes` create | 边界单测/契约测试 | 现有/新增 E2E + API 定向；`stocktake.spec.ts`、`stock-as-of.spec.ts`、`stock-p18-list.spec.ts` |
| A12 | **条件失效/异常恢复**：截止 URL 失效/非法 cells/未来日期/范围失效提示且禁导出、不回全量；草稿未提交禁下载；网络失败/加载/409/422 保留输入与已选、可重试；打开图片/导出失败不静默；显示方案并发修改 409 保留草稿；盘点保存失败保留输入；异常包登记失败保留草稿；权限/角色 403 不外泄 | 各 API 错误码；前端错误态 | API 错误/契约测试；前端状态单测 | `stock-as-of.spec.ts`、`stock-p18-display.spec.ts`、`stocktake.spec.ts`、`exceptions-ledger.spec.ts` |
| A13 | **导出文件实际打开视觉**：三表冻结表头/长型号换行/加粗/醒目合计/静态值无公式/编码文本/吨四位；CSV 8 列+合计；legacy 8 列；单家隔离；PNG 实际打开；原生 Excel（或本机可用兼容客户端）打开截图与 openpyxl 回读；不把回读当视觉验收 | `as-of-export.ts` | `stock-as-of-p18.test.ts`（工作簿结构/无公式） | `stock-as-of.spec.ts` + `.local/evidence/p19/` 实际打开截图 |
| A14 | **页面/密度/其他入口回归**：查询 1280≥5/1440≥7（优化 6/9），无重叠/横滚/遮挡；概览留白与缺口下钻；两详情双击/返回/KPI 单位；异常包核对摘要；循环列表未盘/差异筛选+详情筛选；盘点/循环盲盘/桶层/回写/幂等/发现行/重置保留页签/作废权限/计数失败/截断/库龄分母全部回归 | P17 既有 API/契约 | 既有 API/单测回归 | `stock-three-pages.spec.ts`、`stock-details.spec.ts`、`cycle-count*.spec.ts`、`exceptions-ledger.spec.ts`、`stocktake*.spec.ts`、1440/1280 截图 |
| A15 | **客户图微信可读性（390px，可执行验收，T11 F-DR-06 设计变更）**：按 390px 宽显示时正文与品名/型号/业务编码（若显示）/包数/吨数/合计/批号等级等关键字段有效字号 ≥10px（有效字号 = Canvas px × 390 ÷ 逻辑宽）；允许调整逻辑宽/字号/版式；保留 2x PNG、单货主、默认隐藏货主/仓库/待发、在库/可发切换、分行、字段方案、复制/保存、拦截与 26A-101 21 件/6.9604 吨、3 款 76 包 22.9140 吨；不新增服务端出图 API/依赖；以 390px 等比模拟图 + 实际 PNG 回读 + 设计审计复验，不再以「点开放大」代替验收 | 无新增 API（前端 Canvas；布局/字号参数可在实现内导出/等价纯函数） | 单测：有效字号/布局参数（390px 折算、逻辑宽/物理宽 2x）；不新增服务端出图接口 | `stock-p18-image.spec.ts`/`stock-three-pages.spec.ts` 核对 PNG 尺寸与配置；`.local/evidence/p19/` 390px 模拟图与 PNG 回读；设计审计复验 |

**验证层级**：子批执行 `npm run check:preflight` + `npm run build` + 定向 API/单测 + 定向 E2E（合同列明 spec；禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`）；组末在含全部代码+closeout docs 的候选 SHA 上执行一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；L3 失败按冻结/分类/隔离/新 SHA 重做，不得同 SHA 碰绿；迁移相关加 up/down/up、空/非空回退、指纹/聚合差；测试数字/证据只落 `.local`。**P19 的合并/推送仍需用户明确批准；FL-09/FL-20 例外不自动成为合并授权。**

## 7. UI/UX 设计还原矩阵（五类标记与逐页结论）

### 7.1 五类标记与处理结论要求

| 标记 | 含义 | 处理结论要求 |
|---|---|---|
| **完整还原** | 定稿功能/信息层级/交互已实现且与终稿一致（允许 antd/Pro 组件替换） | 必须由验收场景/截图证明；不得因已实现免检回归 |
| **合理优化** | 保留定稿功能/流程/层级，因 antd/Pro、真实数据、权限、分页/性能等作实现调整（如服务端分页、真实校验、响应式布局） | 记录理由与影响；不得删除/简化定稿功能、信息层级、流程；按等效验收；设计审计记 `acceptable deviation`；不得仅因「像参考图」引入新库或像素返工 |
| **部分实现** | 已有入口/结构但关键交互/规则/状态缺失 | 必须列入 P0/P1/P2 并整改；整改前不得写「完成」；验收通过后更新标记/结论 |
| **未实现** | 定稿明确且未超出边界的操作/能力缺失 | 必须实现（纳入 P1/P2）；如确属不做项须在台账记录；实现前不得用占位按钮冒充 |
| **与业务规则冲突** | 原型演示行为与 DOMAIN_RULES/已确认决策/正式权限/写链/审计/历史约束冲突 | **业务规则优先**；记录冲突与处置到 `DECISION_LOG`；原型行为不得进入产品；若规则本身未确认/冲突无法裁定时停下报告；验收以规则合规行为为准，必要时在原型基础作 `合理优化` 说明 |

### 7.2 逐页设计还原矩阵（11 页）

| 页面 | 定稿关键功能/层级 | 当前判断（d0626ed2） | 五类标记 | 处理结论/验收要求 |
|---|---|---|---|---|
| `/stock` 概览 | 双视角、4 KPI、缺口摘要与下钻、构成、最近变动、上月末对账、仓库/商品对象入口 | 主路径已实现；单货主卡片留白偏大 | 完整还原（主路径）；合理优化（密度/留白） | 保留数据口径与缺口下钻；仅布局优化；1440/1280 无横滚、无大片空白；P2-07 |
| `/stock/query` 查询 | 综合搜索/精确/粘贴/清单、首屏多选商品、属性和常用查询、统一已选栏、并排核对、客户图、显示与分行、跨仓缺口、分页/保存视图/列设置/调整 | 完整还原；T11 F-DR-01/02/06/08 已由 T24/T32 修复、T30/T35 复验关闭；低残差：密度 8/5（门槛达、优化 9/6 未达）、1280 表体 18px 内滚 | 完整还原（选择/清单/搜索/显示/图片/密度/并排/按已选查截止/显示方案服务端化）；合理优化（antd/Pro 布局、紧凑密度、服务端分页、9/6 优化目标样本差异）；与业务规则冲突（原型角色/样本切换/模拟写入不复制；原型固定公式/本地方案作为公共配置不复制） | P0-01…07、P0-15、P1-01…05、P1-08、P2-01 关闭；主流程验收与双尺寸截图；T11 项关闭（`.local/p19-design-audit.md` R3） |
| `/stock/as-of` 截止 | 精确商品/型号候选、组合条件、恢复范围、待确认 Tabs、关账快照/重算、汇总视角、三表/legacy/CSV、范围预览、单家/再确认、D1/D2/D3 | 完整还原；精确 `productCodes`/`ownerProducts`/`cells`、草稿禁导出、令牌全明细、服务端全分组、D3、型号候选（货主+商品身份/可读弹层）、Excel 格式已交付；T11 F-DR-03/04 已关闭；低残差：1280 KPI 2×2 | 完整还原（三表/legacy/待确认/快照/恢复/精确商品/令牌/草稿/D3/预览/候选/格式/ownerProducts）；合理优化（静态值代替公式、服务端分页、业务化范围文本）；与业务规则冲突（原型公式/固定数据/演示时间不照搬） | P0-08…14、P1-06/07 关闭；实际点击来源→范围→预览→导出全链路；LibreOffice 视觉 + 回读（原生 Excel 未装）；T11 项关闭（T26/T28/T34/T35） |
| `/stocktakes` 盘点列表 | 进行中摘要、暂停/超时、层/模式、终态作废摘要、筛选/分页/导出/来源 | P17 摘要与结构保留；T11 F-DR-05（1280 内滚/遮挡）已由 T29/T31 修复、T30/T35 复验关闭 | 完整还原（1440/1280）；合理优化（真实角色/数据） | P2-09 回归；不因其他改动破坏；1280 无内滚/遮挡已复验 |
| `/stocktakes/new` 新建 | 仓库→层→模式→范围→备注、影响摘要、整仓暂停提醒、冲突提示、范围核对、指定商品 | 主路径已实现；指定商品上限 100 与规格 200 不一致 | 部分实现（200 上限）；完整还原（其余）；合理优化（真实校验/范围核对） | P2-05 统一 200；回归盲盘/桶层/冲突/草稿 |
| `/stocktakes/:id` 盘点详情 | 连续录入/下一未盘、零值确认、盲盘隔离、桶层、发现行、回写预览/整单校验、终态只读 | 大部分已实现；重量建议/恢复/来源未实现；跨页下一行误判 | 部分实现（重量建议与来源、跨页）；完整还原（盲盘/零值/回写/发现行/桶层/筛选）；合理优化（真实写入/审计/并发） | P2-03/04/09；21 行跨页、盲盘/明盘重量、来源持久化验收 |
| `/cycle-counts` 循环列表/日程 | 日程三态、高级筛选、新建联动/范围核对/冲突、列表 8 列、未盘/差异筛选 | 日程/列表/高级筛选/新建已实现；列表未盘/差异筛选未实现 | 部分实现（列表筛选）；完整还原（其余）；合理优化（真实校验/数据） | P2-02 列表筛选；回归日程/新建/冲突；P2-09 |
| `/cycle-counts/:id` 循环详情 | 未盘/差异筛选、连续录入/下一未盘、桶层只读折吨、KPI 行/桶、锁定格、回写/作废 | 详情筛选/桶层/回写/恢复默认/重量来源/跨页已交付；T11 F-DR-07（货主列截断）已由 T29/T31 修复并复验关闭 | 完整还原；合理优化（真实写入/权限） | P2-03/04/09 关闭；51 行跨页与恢复默认；详情筛选保留；货主列 1440/1280 完整 |
| `/exceptions` 异常包 | 有效包数/作废条数、日期/原因/状态、展开、草稿/校验、登记核对、作废权限 | 主路径/权限已实现；缺登记核对摘要 | 部分实现（登记摘要）；完整还原（其余）；与业务规则冲突（原型角色切换/模拟写入不复制） | P2-06/09；真实 admin/operator 权限；库存不变 |
| `/stock/warehouses/:code` 仓库详情 | 4 KPI、筛选/分页、库龄含不可归龄、商品互链/双击、返回、当前页 CSV、计数失败/空态 | 已实现；KPI 单位与返回/选择需回归 | 完整还原；合理优化（真实校验/计数失败/双击互链） | P2-08/09；1440/1280 截图、计数失败/截断/返回 |
| `/stock/products/:code` 商品详情 | 4 KPI、分仓、件重桶/待发截断、库龄分母、流水、双击/返回、当前页 CSV、可发单位 | 已实现；待发/可发主单位与在库不一致；返回/选择需回归 | 部分实现（KPI 单位）；完整还原（其余）；合理优化（真实计数/截断） | P2-08/09；统一 KPI 主副单位；回归双击/返回/导出 |

### 7.3 原型与正式规则冲突/不可复制项（必须留档）

| 原型行为/资产 | 冲突或风险 | 正式处置 | 标记 |
|---|---|---|---|
| 顶部「多货主演示/仅原始快照」样本开关、演示时间、演示货主/仓库名、客户图「演示数据」水印 | 正式无演示数据/固定时间；不得写死名称 | 正式使用真实数据/账号/时间；不使用演示开关/水印 | **与业务规则冲突**（不复制） |
| 角色切换（管理员/仓管员）与禁用按钮背后的模拟写入 | 正式只有真实登录角色与受权限写入链；无假写操作 | 使用真实角色守卫/API 权限/现有写链；不复制切换或模拟状态 | **与业务规则冲突** |
| 显示方案仅保存在本机浏览器、不区分管理员/仓管员 | 正式需服务端持久化、公共方案由管理员维护、仓管员仅临时调整、不影响他人 | 060 通用方案 + owner capability v2 覆盖 + 仓管员会话临时；`LOCAL` 仅保留列设置偏好（P1-03） | **与业务规则冲突 → 合理优化**（按规则重建） |
| 三表公式 + 冻结；正式以服务端静态值为准 | 公式与「服务端权威数值、静态值、无公式」和导出稳定性要求冲突 | 保持三表静态值、无公式；补齐冻结/换行/加粗/醒目合计；实际打开验收（P0-12/P1-07） | **与业务规则冲突**（公式不复用；格式优化） |
| 新建盘点「指定商品最多 100 款」 | 与现行规格 200 冲突 | 统一 200（前端/契约/后端/文案，P2-05） | **与业务规则冲突**（按规格 200） |
| 客户图可用剪贴板复制；部分浏览器拒绝 | 浏览器能力差异，不是业务规则 | 保留复制并提供中文降级提示；保存 PNG 始终可用（P1-04） | **合理优化** |
| 原型 `split` 仅单货主单商品可分行（P17 继承限制） | 与最终 HTML 多货主/多商品分组不同，且非库存正确性规则 | 取消限制，统一分组/去重/合计（P1-05） | **合理优化/缺口修复**（旧规格修订） |
| 原型按已选查截止直接携带 cells 到只读截止；正式旧 P17 无入口 | 与 P17-14 旧口径不同，但符合「不新增导出已选、先只读确认」 | 增加只读按已选查截止；不新增导出已选；D3 严格再确认（P0-08/P0-13） | **合理优化** |
| 原型货主/仓库/商品/权限字段无真实服务端约束 | 正式必须服务端分页、权限、审计、事务、版本令牌 | 保留正式服务端能力；原型仅作布局/交互参考 | **合理优化** |
| 原型长/短样本数字（89 包 26.8540 吨等） | 合成样本不是生产常量 | 只作为固定夹具验收样本，不写入产品默认/演示数据 | 边界说明 |

### 7.4 截图与回读证据要求

- 设计/体验验收：同场景 1440×960 + 1280×800 截图（关键态另存）存 `.local/evidence/p19/`；设计审计报告与逐页/逐项判定放 `.local/p18-visual-audit.md`（P19 设计还原评审为 `.local/p19-design-audit.md`；均不进 Git）；仓库内验收文档只登记结论与指针。
- 图片/文件验收：实际生成 PNG 可打开、实际下载 XLSX/CSV 逐表读回，Excel 冻结/换行/加粗/无公式/编码文本/吨四位/合计跨页；**实际打开原生 Excel（或本机可用兼容客户端）做视觉核对**并留截图/记录，不得仅以 openpyxl 回读替代视觉验收；记录客户端版本与样本。
- 密度验收：用正常长度样本测 1280/1440 首屏完整可见行数（目标 ≥5/≥7，优化 6/9），不写死绝对 y 阈值；同时核对控件无重叠/无横滚/可发单位可见。
- 客户图微信可读性验收：按 §4.2 第 11 条记录逻辑宽/2x 物理宽/正文字号/关键字段字号与 390px 有效字号计算；实际 PNG 回读尺寸；390px 等比模拟图存 `.local/evidence/p19/` 并交设计审计复验；未在真实微信客户端验证时不得写「微信客户端实测通过」。
- 设计验收不等同于完整测试/L3/生产验收；任何未解决项、无法归因失败、残余风险必须在 `P19_ACCEPTANCE.md` 单列。

### 7.5 T11 设计还原评审结论与 findings 处置（2026-12-15）

- **评审对象与结论**：T11 对 `f77467b3`（产品/UI 代码 `796d0d40`）独立打开最终 HTML 与正式实现，逐页/逐流程采集 11 页 × 1440/1280；**verdict = `needs_revision`（未通过，不按通过收口）**，新增 8 项 finding（6 medium + 2 low，无 blocker/high）。报告 `.local/p19-design-audit.md`；证据 `.local/evidence/p19-design/`。**后续：T24/T26/T28/T29/T32/T34/T36 修复 → T25 R2 needs_revision（R2-01 low）→ T35 R3 verdict `pass`（绑定 `6ca3ad7d`，11 页 9 aligned/2 low/0 gap，无 open finding）**；T11 8 项全部关闭，R2-01/T36 关闭。设计复评 pass ≠ L3 通过 ≠ 可合并。
- **T8 状态**：T8 独立评审 **needs_revision**（2 high + 7 medium + 3 low；F-01 只看已选→页头查截止丢 cells、F-02 客户图当前筛选多货主只取当前页、F-03…F-09、L-01…L-03），由 T22/T24/T26/T28/T29/T31/T32/T33/T34/T36 修复、T23 复审 **pass**；**13 项全部关闭**（残余 R-01 low 测试覆盖，见 `P19_ACCEPTANCE` §6）；处理结论登记 `DECISION_LOG` P19-19/P19-20。
- **T11 findings 处置表**（T35 R3 复评后**全部关闭**）：

| Finding | 级别 | 页面/问题 | 处置域 | 状态 |
|---|---|---|---|---|
| F-DR-01 | medium | 查询表头被省略为「库存…」「待发（…」「可发（…」，无 tooltip | Web 查询（T24） | **已关闭**（T24 完整换行；T30/T35 复验） |
| F-DR-02 | medium | 查询首屏「多选商品」点选无效，未进入主查询 | Web 查询（T24） | **已关闭**（T24 主表单提交/popover；E2E 3 款；T35） |
| F-DR-03 | medium | 截止型号候选弹层裁切，业务编码/仓库数/包吨不可见；1003 无候选仍列已选 003 | Web 截止（T28/T34） | **已关闭**（T28 可读弹层；T34 标签；T35） |
| F-DR-04 | medium | 型号候选多选仅按 `productCode` 去重/取值，同款跨货主丢货主身份、可能混入他货主 | API `ownerProducts`（T26）+ Web 截止（T28/T34） | **已关闭**（T26 成对；T28/T34；T35） |
| F-DR-05 | medium | 盘点列表 1280 内滚 136px，固定操作列遮住状态/作废摘要 | Web 盘点（T29/T31） | **已关闭**（T29 列宽收拢；T31 测试；T35） |
| F-DR-06 | medium | 客户图微信可读性不成立（390px 下正文约 5–6px）；T7「仍易读」无证据 | 产品决策：客户图设计变更（§4.2 第 11 条/A15，Web 查询 T24） | **已关闭**（T24 逻辑宽 480/2x 960/最小正文 16→13.0px@390；T30/T35 复验；撤回 T7 结论） |
| F-DR-07 | low | 循环盘点详情货主列 96px ellipsis，1440/1280 均截断 | Web 循环（T29/T31） | **已关闭**（T29；T35） |
| F-DR-08 | low | 首次勾选挂载已选栏使结果表下移 104px（与 T8 L-03 同项） | Web 查询（T32/T22 已含） | **已关闭**（T32 首勾选 0px；T35） |

- **设计变更（F-DR-06）**：用户要求把客户图微信可读性改为**可执行验收**——390px 宽显示时正文与关键字段有效字号 **≥10px**，允许调整逻辑宽/字号/版式；保留 2x PNG、单货主、默认隐藏货主、在库/可发、分行、字段方案、复制/保存、拦截与 26A-101 合计；不新增依赖/API。已落 §4.2 第 11 条、§6 A1/A8/A15、§7.4、`DECISION_LOG` P19-19；不再接受「点开放大」代替验收，并撤回 T7「微信聊天窗口缩放后仍易读」的无证据结论。
- **新增精确选择（F-DR-04）**：截止新增 `ownerProducts`（货主+商品成对，≤200，超限/非法 422，不产生 owner×product 笛卡尔组合），纳入 versionToken/范围说明/预览/导出；型号候选按「货主+商品」身份返回与选择（T26/T28）。已同步 P0-09/P1-06、§4.6、§5.6、§6 A2、本矩阵。
- **五类标记（T35 R3 最终，11 页）**：`/stock` 完整还原（主路径）+合理优化（首屏取舍）；`/stock/query` **完整还原**（表头/首屏多选/首勾 0 位移/清单/密度门槛达标；9/6 优化目标未达为已登记 low）；`/stock/as-of` **完整还原**（R2-01 关闭；ownerProducts/候选/整款来源/提示/导出正常；1280 KPI 2×2 为 low）；`/stocktakes`、`/cycle-counts`、`/exceptions`、`/stock/warehouses/:code`、`/stock/products/:code`、`/stocktakes/new`、`/stocktakes/:id`、`/cycle-counts/:id` **完整还原**；无 `部分实现`/`未实现` open 项；`与业务规则冲突` 项均按正式规则处置。**「aligned/完整还原」不吸收未关闭的中等可见性/入口缺陷（T30/T35 已关闭）。**
- **残余与证据边界（截至 P19-T9）**：客户图未在真实微信客户端验证，仅 390px 等比模拟 + 实际 PNG 回读；原生 Excel 未安装，视觉以本机兼容客户端（LibreOffice）渲染 + openpyxl/ExcelJS 回读；长图安全高度（103 行 960×17116）未单独边界验证；写入态/异常有数据/显示方案服务端保存未独立复现（T7/T30 E2E/API 覆盖）；显示方案无专门 E2E（API + 浏览器冒烟）；operator 临时 UI 调整未 E2E；T20 cleanup `try/catch+warn` 为可评审点；T37 观察共享 clone seed 缺 S9002 journal（夹具缺口，非产品）；密度 8/5（门槛 7/5 达、优化 9/6 未达）、1280 查询 18px 内滚、详情包主吨副、概览最近变动 y=1071、候选长标签省略、T23 R-01 low 测试覆盖为已登记残差。详见 `P19_ACCEPTANCE` §6。

## 8. 执行门禁、子批与停止报告条件

1. **当前状态**：P19 实现/验证/评审/设计复评完成（T30 r2/T35/T37 pass；P19 代码 `6ca3ad7d`、当前代码树 `50d8de53`；P18 已合并 master `2a73e1b2`；master 现为 P18 收尾 docs `efcfbf20`；P19 已合入 master 为 merge `f7e5a794`；迁移 120/060；计数 40/15/23/7）；P18 L3b 通过（1101/1101、主 656/656、目录 22/22）；L3 R2（`fe2fa290`）未通过；**第 3 次 L3（R3，`ae1f5e2b`）单测 1121/1121 exit 0；E2E 主 684/686（仅既有 FL-09：inbound 56ms、outbound 60ms；4899.6s，exit 1）、目录 22/22（403.3s，exit 0）；按用户 P19-22 例外：不写全绿、候选可交付、不自动合并**；L3 R3 结果仍绑定代码树 `50d8de53`；最终候选 `P19_FINAL_CANDIDATE_SHA` = 本次 T45 docs 提交后（代码树同 `50d8de53`，代码未变）。**P19 未合并 master、未 push、预览未重建**（4311/5174 为 P18/master 预览进程 PID 5332，branch=master、head=`efcfbf20`，非 P19；本批未重建）；合并/推送需用户明确批准，P17 FL 例外不构成 P19 合并授权。本文件保留 T1 历史门禁说明供追溯。
2. **建议子批顺序**（实现阶段由队长按依赖再拆卡/派发）：
   - **P19-A**：P0 数据/范围正确性（统一选择、客户图范围与校验、批号/等级、清单解析、统一生效条件、查询→截止/按已选、精确商品、草稿/令牌/服务端预览/D3/D1/D2、零库存）。可先落 API 契约/只读端点/令牌与 Web 选择/图片/清单/截止修复，再做完整 P1。
   - **P19-B**：P1 定稿核心（综合搜索交互、并排核对、显示方案 + owner capability v2 + 060、客户图完整分行/字段/复制、分行限制取消、型号候选/多选入口、Excel 格式）。
   - **P19-C**：P2 页面/密度/连续录入跨页/重量恢复/200 上限/循环列表筛选/异常摘要/概览/详情/回归。
   - **P19-D**：测试同步、独立验证、独立评审、设计理念审计、组级 L3 与 `P19_ACCEPTANCE.md` 收口；closeout docs 入最终候选 SHA；L3 后不追加提交；不自动 merge/push。
3. **验证纪律**：子批只跑合同定向命令；不跑完整 `npm run test`/`npm run test:e2e`；组末一次完整 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口和 `maozhi_test_*`）；失败冻结/分类/隔离、新 SHA 再 L3；不得 retries/放宽断言；迁移 up/down 演练；设计审计在 L3 前完成（非实现者）；审计 `principle gap` 不修复不进 L3。P19 合并/推送需用户另行明确批准；FL-09/FL-20 既有例外不自动授权。
4. **停止报告条件**（发现即停下报告队长，不自行扩大）：
   - 需要 060 之外的迁移/列/表，或需要修改其他迁移文件；
   - 需要新增/删除 Web 路由（含隐藏）、侧栏、权限点、角色、页面模块，或改变 40/15/23/7；
   - 发现与 `DOMAIN_RULES`/已确认规则冲突且无法在本文件口径下裁定，或需要废弃既有业务要求；
   - 需要引入新 UI 库/字体/图表库/服务端出图依赖/新依赖；需要改变库存身份/聚合/流水/回写/审计口径；
   - 发现其他并行批次与本批 P19 合同/提交/迁移发生实际冲突（报表组 P18 编号已协调，不构成冲突）；
   - 超出 P0/P1/P2 范围或需要变更本文件验收基线；
   - 关键测试/构建失败需要降低覆盖/删断言才能通过，或设计 `principle gap` 无法按业务约束保留。
5. **交付证据要求（实现后）**：1440×960 与 1280×800 同场景截图；实际 PNG 与 XLSX/CSV 回读 + 原生 Excel 打开视觉记录；定向 API/单测/E2E 日志；迁移 up/down/up 与指纹/聚合差；未解决项/残余风险清单；只登记结论与 `.local` 路径（不进 Git）。生产/设备/现场验收未做不得声称。

## 9. 变更记录

- 2026-12-14：T1 requirements 定稿。基于 2026-12-14 独立审查 `HANDOFF.md`/`REPORT.md`/`html-comparison/REPORT.md`、22 组对照 `.local/evidence/stock-implementation-review/2026-12-14/html-comparison/index.html`、最终 HTML `2026-12-13/final/index.html` 与 P17 规格/验收，建立 P19 对照矩阵（P0-01…P0-15、P1-01…P1-08、P2-01…P2-09）、22 组覆盖、两份报告映射、冲突处置、API/契约/唯一迁移 060 方案、验收矩阵、设计还原五类标记与逐页矩阵、执行门禁。修订 `DECISION_LOG`（新增 P19-1…P19-17，旧 P17 条款标注被修订/取代并保留原文）、`STOCK_GROUP_V2_SPEC`、`STOCK_PAGE_SPEC`、`STOCKTAKE_SPEC`、`P3_0E_SPEC`、`P5_3_SPEC`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`PAGE_INVENTORY` 的 P19 指针/待办。**只改 docs；未写产品/测试/迁移代码，未运行测试/构建，未 commit/push；待用户确认本批理解；已报告并行 P19 编号并存冲突。**
- 2026-12-15（T13，按 T7 findings 与用户授权）：仅校正规格与台账，不新增接口/不改代码。F-02：§5.3 改为复用现有 `GET /api/v1/web/lists/stock` 全量分页（`searchText/searchExact`，`pageSize` 循环至 `rows>=total` 或不足一页），明确不新增 `POST /web/stock/query/list-resolve` 与 `STOCK_LIST_ITEM_INVALID`，补充多候选/缺项/零库存/权限/去重/服务端全量匹配验收与理由（现有列表 API 已能全量逐项匹配、避免双实现漂移）；同步 P0-06/P0-15/P1-08、§4.5、§5.7、§5.9、§6 A4/A9。F-03：截止型号候选路径统一为实际只读 `/stock/as-of/model-options`（§5.6、P1-06、§6 A2；错误旧路径已移除，不再保留）。F-01（修复中未关闭）、L-01（Excel 换行修复项未关闭）处理结论登记在 `DECISION_LOG` P19-18；未写通过，未改产品/测试/迁移，未 commit/push，060 与不变量不变。
- 2026-12-15（P19-T29，按 T8/T11 needs_revision 与用户要求；仅改 docs）：① 客户图微信可读性设计变更（T11 F-DR-06）——§4.2 新增第 11 条可执行验收（390px 宽显示时正文与关键字段有效字号 ≥10px；可调整逻辑宽/字号/版式；保留 2x PNG/单货主/默认隐藏货主/在库可发/分行/字段方案/复制保存/拦截/26A-101 合计；不新增依赖/API；未在真实微信客户端验证不得写实测通过），同步 §6 A1/A8/A15、§7.4、§7.5。② 截止精确选择新增 `ownerProducts`（货主+商品成对，≤200，超限/非法 422，不产生 owner×product 笛卡尔组合；纳入 versionToken/范围说明/预览/导出），型号候选按「货主+商品」身份返回/去重/选择（T26/T28）；同步 P0-09/P1-06、§4.6、§5.6、§6 A2。③ 登记 T11 8 项 findings（6 medium + 2 low）与 T8 needs_revision 处置域（T22/T23、T24、T26、T28、T29），新增 §7.5 与五类标记修订（/stock/query、/stock/as-of、/stocktakes 1280、/cycle-counts/:id）及残余/证据边界；`DECISION_LOG` 新增 P19-19。**均为待修复/复验，不写通过、不写合并授权；未改产品/测试/迁移，未 commit/push。**
- 2026-12-15（P19-T9 收口；仅改 docs）：状态更新为「实现/验证/评审/设计复评完成（T30 r2/T35/T37 pass）；P0/P1/P2 32/32 关闭；T8/T11 findings 全部关闭；组级 L3 待 T10；未合并/未 push/预览未重建」；代码 SHA `6ca3ad7d`、迁移 120/060、40/15/23/7；§7.5 更新为 T35 R3 **pass**（T11 8 项、T8 13 项全部关闭，五类标记最终：/stock/query、/stock/as-of、/stocktakes、/cycle-counts/:id 完整还原，无 `部分实现`/`未实现` open 项）；§7.2 受影响页标记同步；§7.4 残余/证据边界更新（密度 8/5、1280 18px 内滚、真实微信未验、原生 Excel 用 LibreOffice、长图安全高度、写入态/异常有数据/显示方案服务端保存未独立复验等）；§8 当前状态更新。新增 [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md)、`DECISION_LOG` P19-20，并回写 `IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`AUDIT_FINDINGS` P19、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24。**只改 docs，未写产品/测试/迁移，未 commit/push；不写 L3 通过/合并授权。**
- 2026-12-15（P19-T38 合并态更新；仅改 docs）：**P18 已合并 master `2a73e1b2`（P18 L3b：单测 1101/1101、主 656/656、目录 22/22；证据 `.local/evidence/p18-l3b/`）；P19 已合入 P18 master 为 merge `674f5d39`**（冲突仅 3 处文档：`IMPLEMENTATION_PLAN`/`PAGE_INVENTORY` 保留 P18+P19 两段、`openapi.json` 合并后重生成；`.umi` 经 `npm run setup -w @wms/web` 重新生成后 preflight/build 通过）；T10 旧候选 `da0f5ccb` 完整单测 1111/1111 不作最终，**组级 L3 待新候选（`P19_FINAL_CANDIDATE_SHA`，代码树 `674f5d39`）重跑**；P19 未合并 master、未 push、预览未重建（主预览进程已退出，4311/5174 无监听）；迁移 120/060、40/15/23/7 不变；P18 原段落保留。同步 [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md)、`DECISION_LOG` P19-21、`IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`AUDIT_FINDINGS` P19、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24.5。**只改 docs，未写产品/测试/迁移，未 commit/push；不写 L3 通过/合并授权。**
- 2026-12-15（P19-T42 L3 R2 更新；仅改 docs）：**L3 R2（合并候选 `fe2fa290`，第 2 次）未通过**：完整单测 **1121/1121 exit 0**；E2E 主 **686 tests：680 pass / 6 fail（4994.7s）**、目录 **22/22（381.7s）**；6 失败 = cycle-counts-schedule:102/360（共享状态/时序）、list-ux-a-resize:50（既有 FL-09，52ms，OPEN）、stock-as-of:1403（时序）、stock-three-pages:1320（共享状态）、web-lists:40（测试漂移）；隔离：cycle schedule 3/3、stock-three-pages 33/33、stock-as-of 单用例 1/1+repeat5 5/5、web-lists B1b1 孤立 1/1 确定失败；**无新增产品缺陷被证明**；失败冻结 `.local/evidence/p19-l3/merged/`。**T39 `b02b1639`（cycle schedule 3/3、组合 22/22）/T40 `0412b6cb`（web-lists+three-pages 41/41）/T41 `50d8de53`（stock-as-of 27/27、repeat5 5/5）测试侧修复**（无产品改动）；**用户 2026-12-15 批准第 3 次完整 L3（预算例外）并接受既有 FL-09 例外（P19-22）；L3 R3 待新候选（`P19_FINAL_CANDIDATE_SHA`，代码树 `50d8de53`）执行**；P19 未合并 master、未 push、预览未重建；迁移 120/060、40/15/23/7 不变。同步 [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md)、`DECISION_LOG` P19-22、`IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`AUDIT_FINDINGS` P19、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24.5。**只改 docs，未写产品/测试/迁移，未 commit/push；不写 L3 通过/合并授权。**
- 2026-12-15（P19-T44 第 3 次 L3 与最终候选；仅改 docs）：**第 3 次 L3（R3，候选 `ae1f5e2b`，代码树 `50d8de53`）**：完整单测 **1121/1121 exit 0**；E2E 主 **686 tests：684 pass / 2 fail（仅既有 FL-09：`list-ux-a-resize` inbound 56ms、outbound 60ms；4899.6s，exit 1）**、目录 **22/22（403.3s，exit 0）**；T39/T40/T41 修复在完整默认顺序生效；无新增产品/确定性/共享状态失败；FL-09 保持 OPEN、FL-20 本轮通过不关闭；**按用户 P19-22 例外：不写全绿、候选可交付、不自动合并**（合并需用户明确批准）。最终候选 `P19_FINAL_CANDIDATE_SHA` = 本次 T44 docs 提交后（代码树 `50d8de53`，代码未变）；未合并/未 push/预览未重建（4311/5174 无监听）；迁移 120/060、40/15/23/7 不变。同步 [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md)、`DECISION_LOG` P19-23、`IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`AUDIT_FINDINGS` P19、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24.5。**只改 docs，未写产品/测试/迁移，未 commit/push；不写 L3 全绿/合并授权。**
- 2026-12-15（P19-T45 P18 收尾 docs 并入与最终候选；仅改 docs）：**master 为 P18 收尾 docs `efcfbf20`（docs-only：`P18_ACCEPTANCE`/`P18_SPEC`/`E2E_FLAKE_LEDGER`/`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PAGE_INVENTORY`/`PRODUCT_MASTER`）；已合入 P19 分支为 merge `f7e5a794`（parents `7f4681cd` + `efcfbf20`；仅 `IMPLEMENTATION_PLAN`/`PAGE_INVENTORY` 两处文档冲突保留 P18+P19 两段；代码树仍 `50d8de53` 未变）**；**L3 R3 结果仍绑定代码树 `50d8de53`**（单测 1121/1121；E2E 主 684/686 仅既有 FL-09；目录 22/22；不写全绿；FL-09 OPEN）；最终候选 `P19_FINAL_CANDIDATE_SHA` = 本次 T45 docs 提交后；P19 未合并 master、未 push、预览未重建（当前 4311/5174 为 P18/master 预览进程 PID 5332，branch=master、head=`efcfbf20`，非 P19；本批未重建）；迁移 120/060、40/15/23/7、P18 段落与 P18 收尾状态保留。同步 [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md)、`DECISION_LOG` P19-24、`IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24.5。**只改 docs，未写产品/测试/迁移，未 commit/push；不写合并授权。**

## 10. P20 修订与补充（2026-12-15 Wave 0；修订 r4；docs-only；未实施/未验收）

> 本节登记 P18/P19 合并后二次只读审查（`.local/evidence/p18-p19-audit-73dd6d86/PHASE1_REPORT.md`）对库存 S01–S10、N01–N17、V01–V13 的 P20 整改口径（r4 修订：用户 2026-12-16 回写 V08 方案 A、S02 客户图拦截、S07/N10 服从 S01、旧参范围、密度；r2 关闭 T7/T8/T9 findings，N07/N08/N13 冻结，S01 精确身份为默认；T7/T8/T9 已对 Wave 0 r3 复评 pass）；**不改变本文件 P19 历史结论、验收数字、残余或合并记录，不修改 `P19_ACCEPTANCE.md`；P20 未实施/未验收**。施工合同 [P20_SPEC.md](P20_SPEC.md)、验收方案 [P20_ACCEPTANCE.md](P20_ACCEPTANCE.md)、库存页面口径见 `STOCK_PAGE_SPEC`/`STOCK_GROUP_V2_SPEC` P20 段、决策 `DECISION_LOG` P20-4/P20-5/P20-6/P20-11/P20-18/P20-19/P20-21/P20-23。

1. **S01/S02/S03/S04/S05/S06/S07/S08/S09/S10**：**S01 本批客户图/只看已选必须保留完整精确底层身份（batch/grade/pieceWeight/layer 与底层 bucket/cell 集合），不以「产品明确整款确认」作为默认实现分支；如保留整款入口须单列待用户确认、不进入默认验收**；**S02 任一仓×品格存在计划缺口时，禁止生成“可发”客户图（拦截，不得以仅标“N 仓有缺口”替代拦截）；内部核对可展示净额但须明确缺口，不得用于客户“可发”图**；**S07 只看已选保留完整精确身份与原 split，不得聚合、不得混入未选批次/等级/桶/层**；客户图/并排按 cell 保留跨仓缺口、不抵销；未知待发/可发显式 unknown、并排任一未知即未知；重核按每 cell 分块按 total 循环取全量、取不全阻断不误判失效；全部失效空态/阻断并提示重选、不自动切当前筛选；结果绑定核对文本快照、dirty/超限禁用；只看已选真实分页/排序并原子恢复进入前快照；只读视图隐藏/禁用调整/粗位置等写入口；选择保存底层 bucket/cell 身份并跨模式去重、合计同源；详情→流水保留 owner/warehouse/product、精确参数与旧模糊并存、仓库最近流水应用商品筛选、evidence 链接补 owner/返回链路正确。
2. **N01/N02/N03/N04/N05/N06/N07/N08/N09/N10/N11/N12/N13/N14/N15/N16/N17**：库龄聚合/读取键含 owner（多货主对平）；按当前 layer 计算待发/可发/缺口、修正衍生/分组混层；选择 key 含层/来源/底层身份消除碰撞与重核膨胀；报表相关分析白名单与 KPI/范围说明（报表侧详见 `REPORTS_PAGE_SPEC` §0.12）；仓库详情最近流水/证据链接修复；**N06 记为「保留既有规则，补验收覆盖」，不作待修缺陷**（流水未选货主默认启用货主范围、停用货主历史需显式选择的规则不变，补默认范围/显式选择/详情/URL 覆盖）；**N07 按 P20-18 冻结（P20-24 补充）**——invalid（格式/长度/未知码/超限）→ 422 `STOCK_CELLS_INVALID` 无部分行；对象 cells 的未知额外键/类型与件重上限/跨字段矛盾（如 aggregate+桶维度）→ 422，不落 missing；outOfScope（合法存在但被有效筛选/读权限排除）→ 200 `selection.outOfScope`（仅内部键、不返回行/不展示），不得计 missing/零库存/失效；missing（合法有权但当前库存数据集不存在）→ 200 `selection.missing`；零库存身份 matched 0；`selection {requested,matched,missing,outOfScope,zeroStockCount}`；UI 分示「筛选外/不可见」与「无当前库存/已失效」、显式处理不静默删除；**N08 按 P20-19 冻结（P20-24 澄清）**——as-of `cellsMeta {requested,matched,absentCells,noBalanceCells,outOfScopeCells}`；invalid（格式/长度/未知码/未知额外键/未知或不可库存主数据/扩展维度）→ 422 `STOCK_AS_OF_CELLS_INVALID`，无部分行；outOfScopeCells 含合法且库存身份存在、有基础行/余额但被当前筛选/权限/层/日期范围/关账排除（有余额也不得进 noBalanceCells）；noBalanceCells 为合法且库存身份存在但日期范围无余额；absentCells 为合法库存主数据身份但当前库存数据集无该身份；as-of cells 仅 owner+warehouse+product，扩展层/批次/等级/件重→422；不再保留“未知主数据 200 absent”旧行为；UI 分别提示；**N13 按 P20-20 在报表侧冻结**（支持 asOf 目标保留/白名单，不支持目标禁用并说明，不静默回当前快照）；客户图 selected/list 保留 layer/derived、清单出图重核、不支持组合显式阻止/提示；**N10 只看已选保留原 split/选择身份与完整精确底层身份，不得聚合、不得混入未选批次/等级/桶/层**；盘点差异排序/差异方向分离（`sortBy+sortDirection` vs `direction`）；单位/精度/对齐与 V09 一致；category/facet count/错误文案按规格统一；KPI/图表可访问名/键盘等价入口/焦点归还（与 V12/N17 联动，按 P20_SPEC §2.8 清单逐项记录）。
3. **V01–V13**：V01 三款并排三栏（1280 评估 2/3 栏）；V02 汇总 1280 工具栏/表头重叠修复；V03 查询筛选不拥挤/不截断（汇总搜索主宽、货主/仓库保留、商品单选取舍按方案）；V04 截止 1280 KPI 压缩/结果首屏；V05 概览缺口/最近变动/留白/构成；V06 盘点/循环详情状态条/KPI/Alert 压缩、导出进更多、1280 连续录入；V07 隔离 ≥7 行差异样本复验容量（不得缩字号）；**V08 方案 A 已实施（Wave 3 t57 `98198395`）/T9 t97 审计通过（P20-34）：仅六张报表、不扩展其他列表、`/statements` 不新增入口；保留全部 P10 功能/当前视图及默认视图可见状态/键盘/默认视图优先级/key/schema；R-V08-01 low 证据时效；P18-15/A-01 历史验收不改写，仅六张报表现有偏差由 P20 取代**；**V09 查询页保留包数/重量分列并统一「包数→重量（吨）」列顺序、单位/精度/右对齐，详情页/KPI 吨主包副；已登记后再实施**；**V10 组件矩阵（`P20_SPEC` §2.7）与 19 页必测状态/抽屉/弹窗证据槽（`P20_ACCEPTANCE` §4.2）**；V11 只看已选列集/范围/合计一致；**V12/N17 按 `P20_SPEC` §2.8 A1–A10 逐项验证（焦点环、Tab 顺序、焦点陷阱/Esc、图标可访问名、对比度 token、焦点归还、KPI aria-label、图表键盘替代）**；V13 1280 货主/单号/日期/型号可辨不被固定列遮挡（适用于 19 页含表格/列表/详情页，不靠缩字号）。
4. **V09 具体口径**：查询页表格保留独立「包数」「重量（吨）」列（不合并）；统一列顺序为包数在前、重量（吨）在后；表头单位明确（包/吨）；包数整数、吨四位小数、数值右对齐；页面/列设置/导出/合计一致；详情页与 KPI 统一吨主包副（先吨后包，计划缺口说明包吨）；不改数值/精度，不改列设置/保存视图 key/schema（如必须改须先用户批准并登记台账）；**不得缩小字号；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言**。`DECISION_LOG` P20-5 已登记，实施前复核旧能力兼容。**P20-27 用户确认补充**：库存盘点/循环盘点净差异 KPI、详情警告/缺口提示/待发依据缺失提示（含 `gapQuantity`、`pendingEvidenceMissing`）全部吨主包副；件重桶层吨主、件数辅，明确区分包与件；盈亏/正负符号/实际数值正确；盲盘未揭示前继续隐藏差异；不改盘点录入顺序/业务操作逻辑。
5. **N06 具体口径**：保留既有规则并补验收覆盖；不改默认过滤/业务含义，不新增未经确认的提示/设置功能；`P20_ACCEPTANCE` 记录规则、覆盖场景与证据，不记为「修复缺陷」。
6. **不变量与门禁**：仍 40/15/23/7、迁移 120/最新 060；不新增路由/侧栏/权限/角色/UI 库/写接口；不改库存写链/确认/审计；**不得缩小字号（不低于整改前基线与设计 token）；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言**；旧 URL/参数/保存视图/列 key/详情返回/键盘/legacy 8 列/旧测试旧断言保留（**报表旧参兼容仅 R06 汇总：明细原有筛选继续有效、旧流水 URL 按 R05；不得泛化**）；P20 子批只做 L0/L2 定向、组末一次完整 L3；**首屏行数门槛（查询 ≥7/≥5；其余有门槛页见 `P20_ACCEPTANCE` §4.5；其他 12 页无门槛）、19 页必测状态/可访问性/五类标记/严重度/T9 报告模板按 `P20_ACCEPTANCE` §4**；**P20 组级 L3 与 P19 FL-09 例外不自动延续**（P20 若留既有 FL 需用户另行批准例外、记录原始数字且不写全绿）；**候选内 closeout docs 标 L3 未执行；L3 结果只落 `.local`+用户报告，L3 后默认不追加提交（含 docs）；如确需 L3 后 docs-only 回写须用户事先明确批准并登记（不默认）**；隔离合成数据只用于一次性隔离测试库/视觉验收，不写开发样本库/常驻预览库/生产；P18/P19 历史验收不改写；收口含 `AUDIT_FINDINGS` P20、`E2E_FLAKE_LEDGER` P20；合并/推送/预览需用户明确批准。

**P20 状态（2026-12-16 Wave 0，r4）**：仅规格/台账/验收方案（r2 已按 T7/T8/T9 findings 修订；r3 已完成 R05 口径纠正与 L0/build 回填；r4 已按用户 2026-12-16 回写 V08 A、S02/S07/N10、旧参、密度、复评状态）；**T7/T8/T9 已对 Wave 0 r3 完成复评 pass（`.local/evidence/p20-wave0/review-T7.md`、`review-T8.md`、`review-T9.md`，由审阅人写入）；r4 为用户回写，不写成实现/视觉/L3 通过**；**P20 未实施、未视觉复评、未 L3、未验收**；**Wave 0 纯文档批 L0/build 已由队长补跑成功（`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`），L1/L2/L3 未运行；build 成功不等于功能/视觉/L3 验收**；本段不写功能/视觉/L3 通过结论；后续实现/验收按 `P20_SPEC` Wave 1–5 与 `P20_ACCEPTANCE` 记录。

## P22 密度口径注记（2026-12-17；只增不改历史）

- P22 将 `/stock/query` 的 `.stock-query-page .wms-page-shell` 上下内边距由 4px 恢复为 **24px**（对齐库存组；不采用报表 16px），以既有 token 的小幅间距补偿保持 P19 P2-01 硬门槛：1440×960 首屏完整可见 **≥7 行**、1280×800 **≥5 行**，首行 y 1440 **≤480** / 1280 **≤540**（`stock-three-pages.spec.ts` 既有断言），**不缩字号、不隐藏/删除字段或控件、不改阈值/断言语义、不改表格列宽/行高语义、不用假数据凑密度**。
- 本条是 P19 之后的新增注记，不改变 P19 的 P2-01 原文、验收数字与结论；若最小补偿无法同时满足门槛与“不缩字号/不隐藏/不改阈值”，P22 停下报告，不静默放宽。详见 `P22_SPEC` §5、`P22_ACCEPTANCE` STK-01…STK-05、`DECISION_LOG` P22-11。

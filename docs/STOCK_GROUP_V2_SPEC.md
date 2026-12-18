# 库存组全量改版施工合同（STOCK_GROUP_V2_SPEC）

> 状态：**2026-12-13 requirements 定稿；2026-12-14 实现、独立验证与评审完成（T38 verdict=pass）；组级 L3 R1（候选 `f7341140`）未通过（单测 1091/1084/7、E2E 主 634/4、目录 22/0）；T39/T39b/T39c 修复后 HEAD `d81752b3`，L3 R2 待执行。** 本文件是 P17「库存组全量改版」的唯一施工合同（6 个侧栏入口 + 5 个内部页面，共 11 页）。与旧规格冲突时以本文件为准；旧条款不删除，在被取代处标注「已被 P17-… 取代」。验收、失败分类、修复卡与候选/L3 流程见 [P17_ACCEPTANCE.md](P17_ACCEPTANCE.md) §5.4/§5.5/§8。**未合并/未 push/预览未重建；生产/设备/现场验收未做；FL-09/FL-20 未关闭。**
>
> **2026-12-14 P19 修订提示（requirements 定稿，用户已批准开工（批次 P19；T1 完成））**：库存组 11 页的定稿还原与整改以 [P19_SPEC.md](P19_SPEC.md) 为施工合同；本文件的 P17 历史内容保留不删，冲突/修订处以 P19 为准：跨搜索已选改为保留全部有效已选并出图前重核（P19-3）、客户图默认范围/隐藏项/分行/字段/复制/拦截（P19-4）、显示方案通用+货主覆盖服务端持久化与 owner capability v2（P19-5，唯一迁移 060）、分行取消单货主单商品限制（P19-6）、综合搜索与统一生效条件（P19-7）、清单消歧与未解决阻断（P19-8）、按已选查截止/精确商品/型号候选（P19-9）、截止草稿禁导出/令牌全明细/服务端全量预览/D3 严格再确认/Excel 格式（P19-10）、盘点重量建议/恢复/来源持久化（P19-11）、盘点上限 200/循环列表筛选/连续录入跨页（P19-12）、异常包核对摘要/概览留白/详情返回与 KPI 单位/查询密度（P19-13）、零库存与状态语义（P19-14）。逐条见本文件 §10；迁移由 P17 的「无 060」变为 **唯一 060**；页面计数 40/15/23/7 与不新增 Web 路由/侧栏/权限点/角色不变。P17 其余 24 项规则与已交付能力继续有效。
>
> **2026-12-18 P24-20 注记（用户澄清；`DECISION_LOG` P24-20）**：①**商品编码语义**：`master_products.code` 在非内部 UUID 时是真实商品编码（如中新 003/011/014）；内部 UUID 表示未赋业务编码，界面/导出显示 `—`、不展示/不匹配；`external_code` 仍是**业务商品编码/外部编码**（可空；中新为 NULL），两者不同、不能互相替代。②**综合搜索新增固定字段键 `productCode`（标签“商品编码”，位于品名/型号之后、业务编码之前）**：固定出现在搜索项下拉且可用、**不因货主能力字段配置隐藏**；与 name/model/ownerName/warehouseName 同类固定字段（始终参与 `all`、`searchField=productCode` 始终允许，不受货主字段 visible/searchable 关闭影响）；只匹配非内部 UUID 的真实 `master_products.code`，**不匹配内部 UUID/货主编码**；占位“货主/品名/型号/商品编码，如 003 或 货主 003”；`searchFieldLabel`/综合搜索 chip 显示“商品编码”；命中高亮（库存查询/分桶/客户图/as-of/型号候选/清单同一生效条件）；`keyword` 语义不变；**不要求先选货主**——未指定货主时按行匹配所有货主真实商品编码（003/011/014 分属不同货主均可命中），指定货主时仍按原货主过滤；不写库存。③旧“不匹配内部 code”表述改为“不匹配内部 UUID/货主编码；非内部真实商品编码可搜”；本文件历史条款保留，冲突处以 P19_SPEC §4.5/§5.2 与 P24-20 为准。④列表“商品编码”列默认隐藏（列设置开启才显示），内部 UUID 显示 `—`，非内部编码命中高亮；导出/查询/模板/差异使用商品编码快照。
>
> 基线：`master 88b75d9e`（P15 已合并）；迁移 **118 个文件、最新 059**，本批**不新增 060**；页面计数保持 **40 path / 15 hideInMenu / 23 侧栏 / 7 报表**。P17 不新增路由（含隐藏）、侧栏、权限点或角色。
>
> 证据与原型：`.local/evidence/stock-review/2026-12-13/final/README.md`、`final/INDEX.md`、`../库存六页开发交接.md`、`../高频三页规则.md`、`../six/README.md`、`../frequent/FINAL_REVIEW.md`、`../frequent/outputs/stock-review-20261213/截止库存_2026-12-13_全部货主_对账示例.xlsx`。设计截图以 `final/img/` 的 1440/1280 图为准；原型只作设计参考，**不复制源码、不复制模拟角色、不复制内存读数或演示货主/仓库名**。
>
> 状态口径：**代码完成、构建通过、浏览器验证、生产验收分开记录**。本文件写「定稿」只表示施工口径，不表示代码已实现、构建已通过、浏览器已验收或生产已验收。

## 1. 范围、路由、不变量与不做项

### 1.1 一句话

在不改变库存身份、聚合、流水、权限、事务、幂等与审计口径的前提下，把库存组 11 页按 2026-12-13 最终原型统一到可执行口径：多货主通用化、按货主字段/分行配置、组合与清单搜索、跨搜索已选、跨仓缺口、客户图、截止库存组合筛选与三工作表对账导出、盘点/循环盘点连续录入与未盘/差异筛选、异常包台账、两详情计数失败与截断。

### 1.2 11 个路由（不新增、不删除、不改可见性）

| # | 路由 | 入口 | 页面类型 | P17 子批 |
|---:|---|---|---|---|
| 1 | `/stock` | 侧栏·库存概览 | 总览 | P17-A |
| 2 | `/stock/query` | 侧栏·库存查询 | 列表/查询 | P17-A |
| 3 | `/stock/as-of` | 侧栏·截止库存 | 查询（只读） | P17-B |
| 4 | `/stocktakes` | 侧栏·库存盘点 | 列表 | P17-C |
| 5 | `/cycle-counts` | 侧栏·循环盘点 | 列表 + 日程 | P17-D |
| 6 | `/exceptions` | 侧栏·异常包台账 | 列表 | P17-E |
| 7 | `/stock/warehouses/:code` | 概览仓库卡/查询仓库条（隐藏） | 详情 | P17-A |
| 8 | `/stock/products/:code` | 查询商品行/仓库详情（隐藏） | 详情 | P17-A |
| 9 | `/stocktakes/new` | 盘点列表「新建盘点」（隐藏） | 表单 | P17-C |
| 10 | `/stocktakes/:id` | 盘点列表（隐藏） | 详情 | P17-C |
| 11 | `/cycle-counts/:id` | 循环盘点列表（隐藏） | 详情 | P17-D |

侧栏库存组 6 项与顺序不变：库存概览 → 库存查询 → 截止库存 → 库存盘点 → 循环盘点 → 异常包台账。侧栏总计 23 项（2/2/6/7/3/3），报表分析 7 项。面包屑、侧栏高亮、隐藏路由归属沿用现状；P17 只改页面内容与只读/写入交互，不改 IA。

### 1.3 必须守住的不变量

1. **计数与迁移**：40 path / 15 hideInMenu / 23 侧栏 / 7 报表；迁移 118 个文件、最新 059；本批不建 060、不改迁移文件。若实现确需迁移，立即停下报告，不在本批擅自扩号。
2. **库存身份与写链**：不改库存键/桶键（仓库 + 货主 + 商品；桶键 + 批次/等级/具体件重克）、`stock_aggregate`、`stock_buckets`、`stock_journal`、`StockBalance`、库存聚合/流水/盘点回写事务、锁序、幂等键、审计动作与字段。所有查询/导出/出图/详情读接口零写入。
3. **权限**：仍只有 admin / operator 两角色；不新增权限点、角色、组织或审批。调整、撤销/更正、盘点回写、循环回写、异常作废等写权限沿用现状；页面不得提供演示用角色切换。
4. **业务身份**：货主 = 来货方，客户 = 收货方；单据/库存/流水不得无货主；新单不预选默认货主；界面与导出零「供应商」，不展示货主编码、UUID、内部 ID、`batchId`、snapshot hash 或库值。
5. **数量口径**：包数与吨数独立累计；聚合层按包/吨、实桶层按件/实际件重；1 件 = 1 包仅用于合计展示；影子桶不计；可发 = 在库 − 待发，允许负数并标「计划缺口」；待确认单据不进入截止库存合计与导出。
6. **不硬编码**：不写死货主、仓库、商品、货主编码或演示名称；不按显示名合并库存；分组展示不改变计算粒度；字段/单位/精度只用现有常量与 token。
7. **不新增依赖**：不引入新 UI 库、字体、图表库、服务端出图库或新服务端出图 API；客户图只在前端浏览器 Canvas 生成。
8. **旧能力不丢**：旧 URL/参数、`kind=stock` 保存视图与列 key、列宽/排序/分页/Peek、详情返回来源、键盘（Enter/Tab/Esc）、错误恢复、角色守卫、调整二次确认、旧测试与旧断言不删除；新旧格式分别断言。

### 1.4 明确不做项

- 不做多租户、组织权限、复杂 RBAC、权限点配置、多级审批；不做角色切换。
- 不做跨仓调拨、跨仓抵销、预占/锁定量、在途库存、自动补货、批次成本、标签打印、件级追溯。
- 不做生产连接、生产写入、历史单据迁移、旧 ERP 未完成单据承接；不写 `maozhi_dev_sample` 或生产库。
- 不做 B9 打印配置/积木模板、PDA/小程序端侧、新报表中心、页内报表 tabs、新保存视图体系。
- 不新建 060 迁移；不改库存切换、关账/重述、月单口径；不把截止重算结果称作「关账原件」。
- 不复制原型离线源码、演示角色、内存读数、演示货主/仓库名、禁用按钮背后的假写操作。
- 不把「L2 通过」「浏览器截图」「代码完成」写成生产验收；不自行 merge/push。

### 1.5 旧能力与旧断言保留策略

| 旧能力 | P17 处理 |
|---|---|
| 旧 `/stock?...` → `/stock/query?...` replace 重定向 | 保留；条件不丢，不新增历史记录 |
| 查询旧参数 `warehouse`/`product`/`owner`/`layer`/`page`/`scope`/`warehouseCodes`/`productCode`/`drilldown` | 保留；与新增参数同时出现按 AND 处理 |
| `kind=stock` 保存视图、列 key、列宽/排序/分页 | 保留；不改 localStorage key、不改 `schemaVersion`；新增列默认隐藏或按列设置开启 |
| 导出 `viewToken`/`rowTokens`、`asOf`/`watermark` | 保留；新增 `rangeToken`/`versionToken` 与旧字段并存 |
| 详情返回来源 `returnTo`、流水返回、键盘 Enter/Tab/Esc、Peek 3 条 | 保留；新入口沿用现有白名单并补两详情 |
| 截止库存旧 8 列单表 XLSX/CSV | **legacy 入口至少保留一个批次**；旧 API/E2E 断言改为 legacy 通过，新格式新增断言，不删除旧断言 |
| 旧 E2E/API 断言 | 不删除；失效断言先登记证据（旧写法稳定失败/规格变更），再按新口径改写并保留覆盖 |

### 1.6 状态分层

| 层级 | 本文件含义 |
|---|---|
| 代码完成 | 实现提交落在 `codex/*` 分支，未合并/未 push |
| 构建通过 | `npm run build`、`check:preflight`、定向测试的实际退出码 |
| 浏览器验证 | 1440/1280 截图与真实浏览器交互；只存 `.local/evidence/p17/` |
| 生产验收 | 生产数据、真实权限、并发、打印/导出回读与现场确认；**本批不声称** |

## 2. 24 项业务规则（01–24）

> 01–15 来自 `高频三页规则.md`，16–24 来自 `库存六页开发交接.md` 的新增验收条目；性质列区分既有、定稿、补充。所有规则都必须落到 §6 验收矩阵，不允许只写页面不写断言。

| # | 性质 | 规则与通过条件 |
|---:|---|---|
| 01 | 既有 | 库存按仓库、货主、商品稳定身份区分；货主是来货方，客户是收货方；同名/同规格/同外部码跨货主不合并；禁止输出货主编码、内部编号、UUID。 |
| 02 | 既有 | 当前库存默认启用货主；历史截止范围包含历史停用货主；当前查询可保留包重双零行，截止剔除双零、保留负值；不可核验、未入账、零和无记录分开表达。 |
| 03 | 既有 | 按上海业务日期截至当天结束，只统计已入账流水；业务日更正可能改变重查结果；关账版本按会计期间快照读取，不把重算的截止库存当作关账原件；待确认单据独立列出，出库显示当前待发，不进入期末合计或库存文件。 |
| 04 | 既有 | 包数、吨数分别累计；合并层仅含聚合层和实桶，1 件折 1 包，重量按真实件重计算，排除影子桶；库存只认 Web 确认链路，扫码和选桶只提供作业结果；查库存、导出和出图不改变库存。 |
| 05 | 定稿 | 按货主配置可见字段、商品识别和客户图；品名/型号固定；商品编码示例保留前导零；有批次/等级的货主支持按批号、等级、批号加等级或实桶分行；第三家按可用属性配置；列表、搜索、客户图、Excel 分别受有效字段权限约束。 |
| 06 | 定稿 | 组合查询支持整字段精确、乱序片段、逗号或换行查多项；清单多候选需选择，缺项需处理或明确排除，底层行去重；跨搜索勾选不丢，返回恢复原查询；客户图一次只输出一个货主，不自动发送。 |
| 07 | 补充 | 分组显示不改变账面数量；当前按批次、等级、桶或单层选货后转截止时，若变为整款全部层，主按钮、预览、行内单家下载都要先提示范围变化；不能用当前批次分布填补历史，未分配到批次的待发不可填零或比例拆分。 |
| 08 | 补充 | 商品历史归属以稳定身份核对；名称变更、货主停用、型号缺失或同名时不误合并；说明历史数量和当前档案字段的来源，未留快照不得宣称是当时的名称或规格。 |
| 09 | 补充 | 跨仓商品净可发为正也要提示缺口仓数，按仓/货主/商品格分别判断包数、重量；分仓缺口可下钻，不能默认跨仓抵销或用汇总行直接调账。 |
| 10 | 补充 | 保存截止日、具体货主与仓库商品组合、层范围、筛选、排序、页签及页码；刷新、返回、分享不得恢复成更大的范围；失效时明确提示并禁导出。 |
| 11 | 定稿 | 页头一键导出当前有效全筛选；行内只导出该货主与当前筛选的交集；预览中选择单家只影响本次下载，关闭后明确显示页头范围；单家文件先过滤再生成，其他货主不得出现在隐藏内容或缓存中。 |
| 12 | 补充 | 同一版本支撑查询、汇总、预览及下载；历史更正、范围或快照变化先重新核对；未生效条件、过期、错误和加载期间不得按旧结果静默下载；空结果、网络失败、超限和重试给出明确中文反馈。 |
| 13 | 定稿 | Excel 包含对账汇总、商品汇总、分仓明细；每张表注明截止日和有效范围；业务商品编码为文本，包数为整数，吨数为数值并显示四位小数；合计跨页，待确认不导出；CSV 保留明细和合计。 |
| 14 | 补充 | 每仓商品数按该仓内货主和商品去重，全局商品数按整个筛选集去重；文件名区分同一天的不同商品与筛选版本；文件内补生成时刻、实际过滤条件；型号含星号、问号、波浪号、前导零时，重算后不串款、不丢码。 |
| 15 | 补充 | 超过五个货主或仓库要标预览行数和总数；验证 0、1、50、51、200、201 行及导出上限；旧视图、列设置、流水、详情返回、角色守卫、调整二次确认、错误恢复和键盘可操作性不得因改版丢失。 |
| 16 | 补充 | 库存盘点有进行中单据时，列表筛选外持续显示受影响仓库、暂停/超时与已盘/未盘/差异摘要；恢复单据后能定位未盘；原有分页、导出、来源返回和历史终态只读保留；多仓同时盘点逐仓列示，不只取第一张。 |
| 17 | 补充 | 新建盘点先选仓库，再选库存层、模式与范围；一张单只盘一层，仍暂停整仓；件重桶层强制明盘，只盘正余额实桶的完整桶键；指定商品与范围联动；冲突不得建单；建单前二次核对范围。 |
| 18 | 补充 | 盲盘、发现行、明盘录入零值和覆盖吨数：明盘零值先核实，盲盘不透露系统数量或差异；揭示不解除锁仓；聚合层可登记独立发现行，手动重量不被后续包数覆盖；桶层不新增发现桶。 |
| 19 | 补充 | 回写前有未录行、未入账单据、读数变化或真实库存漂移：有未录行阻止；未入账清单须显式核对且绑定预览；过期预览重取；真实漂移按既有规则拒绝；失败不静默丢读数；计数始终为整单。 |
| 20 | 补充 | 循环盘点切换聚合层与件重桶层时，顶部与字段说明一致，只锁本层抽中格；日程故障不妨碍列表，列表故障不清空日程。 |
| 21 | 补充 | 循环单 8 行、已录 4 行、差异 2 行：未盘筛选显示 4 行，差异筛选显示 2 行；净差异 +1 包不可替代两条差异；筛选不改变整单回写范围；桶层 329.0 千克 × 3 件为 0.9870 吨。 |
| 22 | 补充 | 异常包 6 条含已作废 1 条：有效 18 包；仅作废页签显示 1 条、有效 0 包；重置条件保留当前页签；展开后登记与作废信息清楚；有效包数与作废条数独立。 |
| 23 | 补充 | 切换货主、选其他原因、仓管员与管理员分别查看：失效商品/批次/等级清空；其他原因必须有备注；仓管员可登记无作废入口；管理员作废须原因和确认，重复操作 409；实际库存不变。 |
| 24 | 补充 | 仓库详情计数失败、商品详情实桶超限：不得以猜测行数代替总数，不静默截断；可重试、可返回；单个分区异常不误导其他数量；空态与失败分开。 |

## 3. 五项原型缺陷与十项规格冲突处置

### 3.1 五项原型已复现缺陷

| # | 原型问题 | P17 正式处置 | 验收落点 |
|---:|---|---|---|
| D1 | 按批转整款时行内导出直接下载，跳过范围提示 | 所有下载入口共用同一范围校验：主按钮、预览、行内单家下载都先显示「按整款全部层导出」；行内入口预选该货主并展示范围；普通同范围导出仍一键完成 | §2-07、§2-11；`stock-as-of.spec.ts` |
| D2 | 刷新后范围从 1 家 45 包扩大到 4 家 5015 包 | 截止筛选/页码/汇总视角全部写 URL；用稳定身份或校验后的只读引用恢复；失效时保留条件并禁导出，不回全量 | §2-10；`stock-as-of.spec.ts` |
| D3 | 预览临时选单家后关闭，页头导出仍请求多家 | 预览明确「仅本次下载」；关闭后显示页头范围；单家文件在生成汇总/公式/工作表之前收窄；其他货主不得出现在隐藏内容或缓存 | §2-11、§2-12；`stock-as-of.spec.ts` |
| D4 | 跨仓净额遮住单仓缺口 | 汇总行增加「N 仓有缺口」；按仓/货主/商品格计算；分仓下钻突出缺口行；总量仍显示净额；缺口不得用于调拨或直接扣减 | §2-09；`stock-three-pages.spec.ts`、`stock-details.spec.ts` |
| D5 | 同一天不同款文件重名 | 文件名补业务商品编码或安全型号、筛选摘要、上海生成时间与毫秒；多款附款数；文件内列生成时刻与实际过滤条件；长名截短但保留区分信息 | §2-14；`stock-as-of.spec.ts` |

### 3.2 十项规格冲突（C1–C10）

| # | 冲突 | P17 定稿处置 | 影响文档/旧条款 |
|---:|---|---|---|
| C1 | 截止库存旧 8 列单表 vs 三工作表 | **三工作表（对账汇总/商品汇总/分仓明细）为 Web 默认 XLSX**；旧 8 列单表保留 `layout=legacy` 入口至少一个批次；旧 API/E2E 断言改为 legacy 通过 + 新格式新增断言，不删旧断言 | `STOCK_PAGE_SPEC` §0.4/§0.5；`DECISION_LOG` P61-9/P17-4；P3-0b 导出段落保留历史 |
| C2 | 业务商品编码口径 | 业务商品编码取 `external_code`，缺失显示「未记录」；内部 `code` 不进导出/客户图；若业务坚持内部码，须用户书面批准并修订 P53-2 | `P5_3_SPEC` §4.2；`STOCK_GROUP_V2_SPEC` §5.9；P53-2 保留历史 |
| C3 | 货主字段配置只到商品表单/选择器/导出 | 扩到**库存展示、客户图、Excel**；有效值 = **全局 AND 货主**，只收紧不放宽；三面分别受效字段约束；不改库存键/聚合/流水 | `P5_3_SPEC` §4.2/§4.3；`P5_3_DESIGN` §3.6/§4；P53-2/P53-3 |
| C4 | P61-12「查询不做高级筛选」 | P17 纳入高级筛选：待发/零库存/负库存/计划缺口/库龄/数量范围/最近变动/批次/等级/型号/外部码/清单；保留旧参数与保存视图 | `STOCK_PAGE_SPEC` §0.3/§0.5.2；`DECISION_LOG` P61-12 标注被 P17-7 取代 |
| C5 | P3B2B1-9/P3E-10/P64 十项「未盘/差异筛选延期」 | P17 正式覆盖全仓盘点与循环盘点、聚合层与件重桶层；服务端分页前过滤，统计恒为整单，回写范围不变；取消延期 | `STOCKTAKE_SPEC` §5/§17；`P3_0E_SPEC` §17；`DECISION_LOG` P3B2B1-9/P3E-10/P64 标注被 P17-8 取代 |
| C6 | 异常包重置恢复本月但可能丢页签 | 重置/清空只恢复默认日期与快捷条件，**保留当前状态页签**与 pageSize；URL `status` 不因重置删除（全部除外）；不新增状态计数 API | `P3_0E_SPEC` §15.4/§15.5；`DECISION_LOG` P62-2 补充 |
| C7 | 盘点新建未暴露库存层 | `/stocktakes/new` 首屏补「库存层（聚合层/件重桶层）」；与仓库、模式、范围联动；桶层规则按 §2-17；冲突/范围核对前置 | `STOCKTAKE_SPEC` §4；`STOCK_PAGE_SPEC` 盘点条目；`DECISION_LOG` P17-10 |
| C8 | 截止库存只重算 vs 关账快照 | 默认 `basis=auto`：按已入账流水重算；截止日命中关账期间末日时显示「关账版本 vN（快照）」并优先读快照；提供「按流水重算」切换；重算结果不得称「关账原件」 | `STOCK_PAGE_SPEC` §0.4；`P3_0D_SPEC`/`P3D-3`；`DECISION_LOG` P17-11 |
| C9 | 截止筛选只有日期/仓库/货主/商品 | 扩为组合筛选：货主多选、仓库多选、型号多选、关键词、层范围、数量范围、仅负库存、汇总视角；全部写 URL；失效禁导出 | `STOCK_PAGE_SPEC` §0.4/§0.5.3；`DECISION_LOG` P17-12 |
| C10 | 预览/导出无版本令牌 | 同一版本令牌贯穿查询、汇总、预览、下载；预览返回 `versionToken`；导出带令牌，过期/范围变化 409 `STOCK_AS_OF_STALE`，保留条件并提示重新核对；legacy 兼容不强制令牌 | `STOCK_PAGE_SPEC` §0.4；`DECISION_LOG` P17-13 |

### 3.3 用户已确认默认（2026-12-13 回复「按默认」，不得再列为未决）

1. Excel：新三工作表为 Web 默认；旧 8 列单表保留 legacy 入口至少一个批次；旧 API/E2E 断言不删（legacy 通过 + 新格式新增断言）。
2. 业务商品编码取 `external_code`；缺失显示「未记录」；内部 `code` 不进导出；若业务坚持内部码须用户书面批准并修订 P53-2。
3. 截止库存默认按已入账流水重算；截止日命中关账期间末日时显示「关账版本 vN（快照）」并优先读快照，提供重算切换，不得称关账原件。
4. 客户图由前端浏览器 Canvas 生成 PNG：一次一个货主、当前筛选/已选范围、字段白名单、不自动发送；不新增服务端出图依赖/API/新库。
5. 未盘/只看差异筛选覆盖全仓盘点与循环盘点、聚合层与件重桶层；服务端分页前过滤、统计恒为整单、回写范围不变；正式取代 P3B2B1-9/P3E-10/P64 十项的延期。
6. 同仓仍只允许一张进行中循环盘点（不放开聚合层与桶层并行）；本批不加 060 迁移，迁移保持 118 文件/最新 059。

### 3.4 旧条款处置（保留历史，不删除）

| 旧条款 | 处置 |
|---|---|
| `STOCK_PAGE_SPEC` P6-1 概览/查询/截止基线 | 仍为基线；P17 在 §0.2–§0.5 追加最终态并标注差异；未冲突部分继续有效 |
| `STOCK_PAGE_SPEC` P3-0b 截止抽屉 | 历史；P6-1 已由独立页取代，P17 不再恢复抽屉 |
| `DECISION_LOG` P61-12 查询高级筛选不做 | **被 P17-7 取代**；其余不做项继续有效 |
| `DECISION_LOG` P61-9 导出同筛选全部行 | 继续有效；P17-4 修订默认文件格式与文件名，并保留 legacy 8 列 |
| `DECISION_LOG` P61-8 截止日期/快捷/Tabs | 继续有效；P17-12 扩展组合筛选与汇总视角 |
| `DECISION_LOG` P3B2B1-9 / P3E-10 / P64 十项未盘/差异延期 | **被 P17-8 取代**；其余边界继续有效 |
| `DECISION_LOG` P62-2 异常包 tabs/三快捷/高级/chips | 继续有效；P17-9 补充重置保留页签、独立日期选择、草稿与展开 |
| `STOCKTAKE_SPEC` §14 盲盘边界 | 继续有效；P17 只增加连续录入与筛选，不改变揭示/令牌/回写 |
| `STOCK_MODULE_REDESIGN_PROPOSAL` §18 P6-5 两详情 | 继续有效；P17-15/§4.7/§4.8 追加计数失败、截断、导出与库龄分母 |

## 4. 11 页逐页组件级差异与 1440/1280 验收点

> 下列「相对当前实现」以 `master 88b75d9e` 的 P6 完成态为基线；组件名以现有 `apps/web/src/features/stock/`、`stocktake/`、`cycle-count/`、`exception-packages/` 为准。截图路径相对仓库根目录，均为 `.local/evidence/stock-review/2026-12-13/final/img/`。

### 4.1 库存概览 `/stock`

**目标**：10 秒内回答「总共多少、哪个货主/仓库多少、仓里主要是什么、哪里要处理」，并给出上月末对账入口。

相对当前实现的组件差异：

- 顶部增加「计划缺口」摘要条：跨仓净可发为正时仍显示「N 仓有缺口」，点击进入查询页并带 `planGap=1`；缺口按仓/货主/商品格计算，不在概览直接调账。
- KPI 保留 4 卡，但「待发/可发」副行补「涉及 D 张出库单」；库龄分母包含不可归龄（不可确认库龄单列，不用 0 冒充）。
- 新增「货主 / 仓库」双视角切换（URL `view=owner|warehouse`，缺省 owner）：货主视角卡片显示货主名称、总吨/包、商品数、仓库数、待发/可发、Top 2；仓库视角沿用现有仓库卡。停用但有库存的货主/仓库仍显示并标「已停用」。
- 新增「构成」区块（商品 Top 5 + 占比），原「每仓 Top 2」保留在卡片内；不画无数据依据的趋势。
- 最近 6 条变动保留；「上月末对账」增加一行只读摘要：上月末截止 包/吨、与当前差额、口径（关账快照/重算），点击进入 `/stock/as-of?date=<上月末>&basis=auto`。
- 概览仓库卡/货主卡链接到已有 `/stock/warehouses/:code`、`/stock/products/:code`；概览本身仍无筛选、无 20 条流水、无导出。

1440/1280 验收点：

- 4 KPI 1440 四列、1280 四列（内容不足 2×2）；卡片网格 1440/1280 均 3 列；页面无横向滚动，卡片内部可滚动。
- 双视角切换后 KPI 与卡片数量一致；空/错/加载分区块；刷新保留旧值；库龄不可验证显示「—」+ Tooltip。
- 证据：`overview-1440.png`、`overview-1280.png`、`overview-wh-1440.png`、`overview-wh-1280.png`、`composition-1440.png`、`composition-1280.png`、`only-gap-1440.png`、`only-gap-1280.png`。

### 4.2 库存查询 `/stock/query`

**目标**：日常找货、核数、导出、调整；支持组合与清单搜索、多视图分组、跨仓缺口、跨搜索已选与客户图。

相对当前实现的组件差异：

- 查询区从「三快捷」扩为「快捷 + 高级筛选」：快捷保留货主/仓库/商品；高级抽屉增加型号、外部码、批次、等级、层、待发/零库存/负库存/计划缺口、包/吨范围、库龄档、最近变动区间、清单文本（逗号/换行，≤200 项）、精确/片段模式；生效 chips 与清空保留。
- 新增视图切换：`groupBy=row|product|warehouse`（明细/按商品汇总/按仓库汇总）；`split=batch|grade|bucket` 仅在单货主+单商品时可用，分行显示批次/等级/实桶，底层行去重；分组不改变账面数量，全部层列头仍标「合计」。
- 汇总行/商品行补「N 仓有缺口」与缺口包/吨；分仓抽屉突出缺口行；跨仓净额仍显示，但不用于调账或扣减。
- 勾选跨搜索保留：选中行以稳定身份（仓库+货主+商品+层）保存在页面内存与同一路由会话；换搜索/翻页/返回后仍显示已选数；失效行自动剔除并提示；批量/客户图只作用于仍有效且当前可见的交集，不改变库存。跨搜索已选不改变数据导出范围，导出仍按当前筛选/单家范围；不新增「导出已选」接口。
- 新增「客户图」次操作：一次只选一个货主；范围 = 当前筛选或已选；字段白名单；前端 Canvas 生成 PNG，下载前预览，不自动发送；混合货主时要求先选一个，不静默取默认。已选范围只使用当前会话已加载且有效的选中行；跨页未加载的选中行不静默补数，提示改用当前筛选或回对应页确认；不新增服务端出图/补数接口。
- 字段配置：商品名称/型号固定；外部码按业务编码显示（缺失「未记录」）；自定义字段只在有效 `visible` 且 `exportable` 时进入列/客户图/Excel；内部 `code`、UUID、货主编码不出现。
- 导出保留 `kind=stock` 当前筛选/排序/层/viewToken；全部层数量列标「合计」；跨搜索已选不改变导出范围，不新增「导出已选」接口。
- 保存视图、列设置、Peek、调整、粗位置、键盘 Enter/Esc 全部保留；新增列默认隐藏。

1440/1280 验收点：

- 1440 筛选两行内完成，1280 可折为两行但不溢出；表格 1280 允许表内横滚、页面不横滚；商品列左固定、操作列右固定。
- 长名称/型号换行不撑破列；`*`、`?`、`~`、前导零按字面匹配；清单去重与未找到/排除有明确中文提示。
- 客户图 1440/1280 均只含一个货主；PNG 可下载；字段缺失显示「未记录」；不出现内部标识。
- 证据：`query-1440.png`、`query-1280.png`、`views-1440.png`、`views-1280.png`、`settings-1440.png`、`settings-1280.png`、`attributes-1440.png`、`attributes-1280.png`、`multiselect-1440.png`、`multiselect-1280.png`、`list-1440.png`、`list-1280.png`、`risk-1440.png`、`risk-1280.png`、`split-1440.png`、`split-1280.png`、`picture-1440.png`、`picture-1280.png`、`mixed-1440.png`、`mixed-1280.png`、`return-selected-1440.png`、`return-selected-1280.png`、`duplicates-1440.png`、`duplicates-1280.png`、`excluded-1440.png`、`excluded-1280.png`、`long-1440.png`、`long-1280.png`。

### 4.3 截止库存 `/stock/as-of`

**目标**：按业务日期看历史库存，范围可恢复、可核对、可导出；只读，与当前库存和报表默认口径隔离。

相对当前实现的组件差异：

- 页头增加「下载范围」说明：截止日、货主/仓库/型号/组合条件、结果行数、款数、口径（关账快照/重算）；单家预览标「仅本次下载」。
- 日期保留今天/上月末/本月末快捷；新增货主多选、仓库多选、型号多选、关键词、层范围、包/吨范围、仅负库存；全部写 URL。
- 新增「汇总视角」：按货主/按仓库/按商品/不汇总；与结果表同版本；KPI、汇总、分页、页签全部来自同一响应。
- 截止日命中关账期间末日时：默认显示「关账版本 vN（快照）」并读快照；提供「按流水重算」切换；重算时标「重算结果，非关账原件」。无快照时回落重算并说明。
- Tabs 保留库存结果/待确认入库/待确认出库；待确认不计合计、出库列头「当前待发」、每类最多 200 + 明确截断；待确认不进入导出。
- 导出升级：XLSX 默认三工作表；旧 8 列单表通过「旧版格式」入口（`layout=legacy`）保留至少一个批次；CSV 仍为 8 列明细 + 合计；导出前有范围预览与版本令牌；单家导出先过滤再生成。
- 失效范围（货主/仓库/商品被停用或条件不再成立）显示「条件已失效，请重新查询」并禁导出；刷新/返回/分享不得扩大范围。

1440/1280 验收点：

- 1440 筛选两行内、1280 两行不溢出；KPI 4 列/2×2；仓库汇总 5 列完整；结果表 1280 页面不横滚。
- 负数行只标「负库存，需核对」+ 错误色文字，不整行红底；空结果说明「该截止日没有已入账库存」；加载保留旧结果。
- 三工作表各自含截止日与筛选范围；合计行跨页；业务编码文本、包数整数、吨数四位；文件名可区分 006/012 与不同筛选版本。
- 证据：`asof-1440.png`、`asof-1280.png`、`asof-full-1440.png`、`asof-full-1280.png`、`owners-1440.png`、`owners-1280.png`、`model-1440.png`、`model-1280.png`、`restored-1440.png`、`restored-1280.png`、`by-wh-1440.png`、`by-wh-1280.png`、`lastmonth-1440.png`、`lastmonth-1280.png`、`invalid-1440.png`、`invalid-1280.png`、`export-1440.png`、`export-1280.png`、`owner-export-1440.png`、`owner-export-1280.png`、`again-1440.png`、`again-1280.png`、`pending-1440.png`、`pending-1280.png`、`csv-1440.png`、`csv-1280.png`、`batch-match-1440.png`、`batch-match-1280.png`、`batch-warning-1440.png`、`batch-warning-1280.png`、`batch-export-1440.png`、`batch-export-1280.png`、`absent-1440.png`、`absent-1280.png`、`recalc-1440.png`、`recalc-1280.png`。

### 4.4 库存盘点列表 `/stocktakes`

**目标**：接班时先看到哪个仓库仍暂停、还有几行没盘，然后能接着录。

相对当前实现的组件差异：

- 列表筛选外增加「进行中盘点摘要」：每个受影响仓库一行，显示仓库名、单号、库存层、模式、已盘/总行、未盘、差异、暂停时长、>24h 警示；筛选不得隐藏仍暂停的仓库；多仓同时盘点逐仓列示。
- 列表列合并单号与开始时间，库存层与模式上下排；终态单增加只读「作废摘要」（原因/人/时间），不恢复行内「查看」按钮。
- 原有筛选、分页、导出、来源返回、历史终态只读、角色守卫保留；新建入口仍为页头唯一 primary。
- 空/错/加载：摘要与列表分区；摘要失败不阻断列表，列表刷新保留旧数据。

1440/1280 验收点：

- 1440/1280 列表列完整；1280 表内不溢出；摘要行不挤压表格；>24h 文案与颜色只在警示处使用。
- 证据：`take-1440.png`、`take-1280.png`、`take-full-1440.png`、`take-full-1280.png`、`archive-1440.png`、`archive-1280.png`。

### 4.5 循环盘点列表/日程 `/cycle-counts`

**目标**：日程用来找已到期的仓库，列表用来找未盘/差异的格；日程与列表独立读取、独立失败。

相对当前实现的组件差异：

- 日程卡保留全部启用仓库三态（已到期/未到期/未安排），行内「新建」预填仓库；保留并补齐高级日期范围与单号筛选（抽屉 420–480），不设默认日期；三快捷保留仓库/层/周期。
- 新建抽屉保留四段分组，增加「层联动说明」：切桶层显示逐桶件数提示，切聚合层显示包/吨提示；仓库冲突显示仓库名称与在办单入口；提交前可查看抽盘范围核对（只读，不新增预检 API）。
- 列表 8 列保留，差异第二行必须同时显示包/件与吨；净差异不能替代差异行数；状态 tabs 不做计数。
- 新增「未盘 / 差异」筛选（P17 纳入）：与详情共用服务端筛选参数；列表不新增独立统计接口。

1440/1280 验收点：

- 1440/1280 日程 6 列完整、多仓卡内滚动；列表 8 列 1280 完整；页面无横滚；筛选行单行。
- 证据：`cycle-1440.png`、`cycle-1280.png`、`cycle-full-1440.png`、`cycle-full-1280.png`、`advanced-1440.png`、`advanced-1280.png`、`cycle-new-1440.png`、`cycle-new-1280.png`、`cycle-preview-1440.png`、`cycle-preview-1280.png`。

### 4.6 异常包台账 `/exceptions`

**目标**：登记时核准哪家、哪款、几包和原因；查询时区分有效包数、作废数和实际库存。

相对当前实现的组件差异：

- 顶部汇总把「有效包数」放最前，紧邻筛选总数与状态分布；有效包数与作废条数独立；已作废页签有效包数为 0。
- 日期改为独立范围选择（默认本月，禁未来，倒置给中文反馈）；重置/清空恢复默认日期与快捷条件，**保留当前状态页签**与 pageSize；全部页签时 URL 删除 `status`。
- 行展开一次只展开一行，显示备注、登记人/时间、作废原因/人/时间；不新增详情路由/接口。
- 登记抽屉保留两列分组、原因不预选、其他原因备注必填、包数 >0、日期禁未来；切换货主清空失效商品/批次/等级；草稿、提交锁、失败保留输入；成功后刷新列表与汇总。
- 作废仅 admin「更多」进入，原因必填 + 二次确认；operator 无入口且 API 403；重复作废 409 中文；库存不变。

1440/1280 验收点：

- 1440/1280 7 列完整，包数/原因/状态首屏可见；第二行仓库/货主/批号/等级；页面无横滚；展开行文本完整。
- 证据：`exceptions-1440.png`、`exceptions-1280.png`、`exceptions-full-1440.png`、`exceptions-full-1280.png`、`opened-1440.png`、`opened-1280.png`、`voided-1440.png`、`voided-1280.png`、`void-1440.png`、`void-1280.png`、`operator-1440.png`、`operator-1280.png`、`range-1440.png`、`range-1280.png`、`ex-batch-1440.png`、`ex-batch-1280.png`、`other-1440.png`、`other-1280.png`、`ex-draft-1440.png`、`ex-draft-1280.png`、`register-1440.png`、`register-1280.png`、`bad-range-1440.png`、`bad-range-1280.png`。

### 4.7 仓库库存详情 `/stock/warehouses/:code`

**目标**：按目标仓读取真实对象，支持货主/商品筛选、分页、当前页 CSV、库龄与商品互链。

相对当前实现的组件差异：

- 页头按仓库真实名称/启用状态显示；描述显示商品数/货主数/包/吨/数据截至；无 primary，导出本仓为次操作。
- 4 KPI 来自全仓汇总，不是当前页累加；商品表 7 列保留，默认吨降序；筛选/排序/分页写 URL；表底当前页合计与全仓 KPI 标注区分。
- 库龄色带分母包含不可归龄：各档占比 = 档吨 / 在库吨（含不可归龄），不可归龄单列；不可验证显示「— + 原因」。
- 计数失败：`total` 允许 `null`，显示「总数暂不可用」+ 重试，不用本页行数伪装总数；分页仍可用。
- 空仓显示「该仓库暂无库存」+ 导航；无结果不显示无关流水；空文件禁用导出；最近变动 ≤6 条。
- 入口互链：仓库商品行/商品名 → 商品详情并带当前仓；商品详情仓库行 → 本页并带商品；流水返回来源白名单扩展。

1440/1280 验收点：

- 1440/1280 7 列完整、KPI 4 列/2×2；页面无横滚；当前页 CSV 只含本页；空态/错误/加载分区。
- 证据：`warehouse-1440.png`、`warehouse-1280.png`、`warehouse-full-1440.png`、`warehouse-full-1280.png`、`warehouse-filtered-1440.png`、`warehouse-filtered-1280.png`、`warehouse-second-1440.png`、`warehouse-second-1280.png`、`warehouse-empty-1440.png`、`warehouse-empty-1280.png`、`warehouse-link-1440.png`、`warehouse-link-1280.png`。

### 4.8 商品库存详情 `/stock/products/:code`

**目标**：按货主与所点商品展示跨仓数量、分仓风险、实桶明细、库龄与待发。

相对当前实现的组件差异：

- 页头显示商品名/规格/货主/停用标签；不显示 UUID；历史编码只在次要信息/Tooltip；无 primary，导出该商品为次操作。
- 4 KPI 保留；库龄 >90 天占比分母包含不可归龄，不可归龄单列；可发负数标计划缺口。
- 仓库分布 7 列保留；行/仓库名 → 仓库详情带商品；分页/当前页合计保留。
- 件重桶明细仅实桶，列批号/等级/具体件重/件数/吨数；无桶不显示空表头；`bucketTotal=null` 时显示「总数暂不可用」+ 重试；`bucketTruncated=true` 显示「仅显示前 200 条，共 N 条」。
- 待发明细只计 open/partially_shipped；有效已发 != 扫码；`pendingTotal=null` 时显示不可用原因，不显示 0；`pendingTruncated` 明示。
- 最近流水 ≤6 条；无库存但有历史流水仍显示；无样本说明「暂无可追溯单据」，不伪造。
- 缺口：分仓行标「本仓有缺口」；净可发为正也展示；不提供跨仓调拨/直接扣减。

1440/1280 验收点：

- 1440/1280 7 列完整；件重桶/待发表允许表内横滚；页面无横滚；桶/待发截断文案可见。
- 证据：`product-1440.png`、`product-1280.png`、`product-full-1440.png`、`product-full-1280.png`、`product-003-1440.png`、`product-003-1280.png`、`product-bucket-1440.png`、`product-bucket-1280.png`、`product-bucket-full-1440.png`、`product-bucket-full-1280.png`、`product-gap-1440.png`、`product-gap-1280.png`、`partial-distri-1440.png`、`partial-distri-1280.png`。

### 4.9 新建盘点 `/stocktakes/new`

**目标**：选仓、层、模式与商品范围联动；右侧始终说明整仓影响；开始前二次核对。

相对当前实现的组件差异：

- 表单先选仓库，再补「库存层（聚合层/件重桶层）」、模式（明盘/盲盘）、范围（全部商品/指定商品）、备注；桶层强制明盘并说明只盘正余额实桶的完整桶键；无实桶不能建桶层单。
- 右侧影响摘要：该仓是否有进行中盘点/循环盘点、暂停影响、未入账清单提示、指定商品行数/桶数；冲突显示仓库名与在办单入口，不显示编码。
- 指定商品多选 ≤200；聚合层允许零账面行，桶层只含已有实桶；范围确定后不可改，只能作废重建。
- 开始前二次核对显示仓库、层、模式、范围、预计行数/桶数；确认后才提交；草稿/提交锁/失败保留输入。
- 不新增建单前只读预检 API；核对使用现有主数据/在办查询。

1440/1280 验收点：

- 1440 两列/1280 单列不溢出；右侧影响摘要不遮挡主操作；桶层提示与模式联动；冲突/范围核对可见。
- 证据：`create-1440.png`、`create-1280.png`、`create-full-1440.png`、`create-full-1280.png`、`lock-1440.png`、`lock-1280.png`、`scope-1440.png`、`scope-1280.png`、`start-1440.png`、`start-1280.png`。

### 4.10 库存盘点详情 `/stocktakes/:id`

**目标**：定位未盘、连续录入、核对读数与差异，回写只按整单校验。

相对当前实现的组件差异：

- 头部就近展示已盘/未盘/差异计数；未录完先「定位未盘」，保存成功后进入下一行（保存并录下一行）；行内 Enter 下一行、Tab 下一列、Esc 放弃本行。
- 新增「未盘 / 只看差异」筛选（服务端分页前过滤）；统计恒为整单，筛选不改回写范围；桶层同样支持。
- 明盘零值先核对；盲盘未揭示不展示账面/差异，且不允许差异筛选；揭示后仍按现有令牌/回写规则。
- 回写预览增加逐行实盘与差异；未录行、未入账清单、读数变化、真实漂移分别阻断；失败不丢输入。
- 终态只读，显示完成/作废摘要；保留独立发现行增改删、导出、操作记录、作废原因与窗口释放。

1440/1280 验收点：

- 1440/1280 明细列完整；1280 状态/操作可见；连续录入焦点不丢失；筛选后计数仍为整单。
- 证据：`detail-1440.png`、`detail-1280.png`、`detail-full-1440.png`、`detail-full-1280.png`、`blocked-1440.png`、`blocked-1280.png`、`draft-1440.png`、`draft-1280.png`、`zero-1440.png`、`zero-1280.png`、`post-1440.png`、`post-1280.png`、`blind-1440.png`、`blind-1280.png`、`closed-1440.png`、`closed-1280.png`、`next-1440.png`、`next-1280.png`、`unrecorded-1440.png`、`unrecorded-1280.png`。

### 4.11 循环盘点详情 `/cycle-counts/:id`

**目标**：锁定格数与桶数分开；按行找未盘、已盘和有差异；净差异不能替代差异行数。

相对当前实现的组件差异：

- KPI 4 卡保留（实盘进度/差异行数/差异合计/锁定格数），聚合层单位「行」、桶层「桶」；零账面是附加标签，零账面实盘 >0 显示「有差异（盘盈）」。
- 新增「未盘 / 只看差异」筛选，聚合层与桶层都支持；服务端分页前过滤，统计恒为整单，回写范围不变；盲盘未揭示不可查差异。
- 连续录入：保存成功后定位下一未盘行；桶层按完整桶键录入件数、只读折吨（329.0 kg × 3 = 0.9870 吨）；空=未盘、0=读数。
- 底部操作条只在进行中出现：`更多→作废` + primary「核对差异并回写」；终态无操作条。
- 锁定格数与锁定桶数分开说明；只暂停抽中格/桶键，不锁全仓；差异行数优先于净差异。

1440/1280 验收点：

- 1440/1280 聚合 9 列完整；桶层 11 列允许表内横滚但状态/操作固定可见；页面无横滚；筛选后行数与整单统计分别展示。
- 证据：`count-1440.png`、`count-1280.png`、`count-full-1440.png`、`count-full-1280.png`、`diff-1440.png`、`diff-1280.png`、`next-1440.png`、`next-1280.png`、`bucket-1440.png`、`bucket-1280.png`、`bucket-read-1440.png`、`bucket-read-1280.png`、`bucket-post-1440.png`、`bucket-post-1280.png`、`unrecorded-1440.png`、`unrecorded-1280.png`。

## 5. API、契约、字段与导出格式

### 5.1 通用原则

1. 所有读接口只读，使用现有 `readSnapshot`/`REPEATABLE READ`；查询、汇总、预览、下载必须同一快照、同一有效筛选。
2. 服务端返回权威数字；前端只做显示换算，不重算合计/可发/库龄/缺口。
3. 新增参数只增不改；旧参数/旧字段/旧响应键保留；未知参数严格 422。
4. 不在 API 返回内部 `code`/UUID/货主编码给界面或导出；`ownerCode`/`productCode` 只在接口与 URL 中作定位，界面显示名称。
5. 写操作仍走现有幂等/事务/审计；本批除盘点连续录入的现有保存调用外，不新增写接口。

### 5.2 库存查询 `GET /api/v1/web/lists/stock`（兼容扩展）

新增查询参数（与现有 `page/pageSize/direction/sortBy/owner/warehouse/product/layer/source|scope/warehouseCodes/productCode` 并存）：

| 参数 | 取值/规则 |
|---|---|
| `view` | `rows`（默认）/`by-product`/`by-warehouse`；汇总视图行身份分别为「货主+商品」/「仓库+货主」，不改变底层计算粒度 |
| `split` | `batch`/`grade`/`bucket`；仅单货主+单商品时允许，否则 422 `STOCK_SPLIT_SCOPE_INVALID`；底层行去重 |
| `productModel` | 型号，多值逗号分隔，trim ≤200 |
| `externalCode` | 业务商品编码精确匹配，trim ≤80 |
| `keyword` | 名称/型号/外部码片段，trim ≤80；不匹配内部 code |
| `batchNo` / `grade` | 批次/等级精确；等级无批次时 422 |
| `hasPending` / `zeroStock` / `negativeStock` / `planGap` | 布尔；`1/true` |
| `packagesMin/Max`、`weightGramsMin/Max` | 非负整数，Min ≤ Max，否则 422 |
| `agingBucket` | `0-30/31-60/61-90/91-180/over180` |
| `hasUnaging` | 布尔 |
| `lastMovementFrom/To` | 上海日期；From ≤ To |
| `productList` | 逗号/换行分隔 ≤200 项；`listMode=match/exclude`，默认 match |
| `exact` | 布尔；整字段精确（名称/型号/外部码） |

响应扩展（保留现有字段）：

- 行新增 `warehouseCount`/`gapWarehouseCount`（按商品视图）、`productCount`/`gapProductCount`（按仓库视图）、`gapPackages`/`gapWeightGrams`、`externalCode`（业务编码，缺失 `null`，前端显示「未记录」）、`batchNo`/`grade`/`pieceWeightGrams`（分行时）。
- `summary` 增 `gapRows`、`gapPackages`、`gapWeightGrams`、`ownerCount`、`warehouseCount`；`warehouseFacets` 保留。
- 选择不进入服务端库存计算；选择只用于页面只读批量动作/客户图，不改变导出范围；失效行由前端剔除并提示，不向服务端提交已失效键；不新增导出已选接口。
- 错误：`STOCK_QUERY_INVALID`（参数）、`STOCK_SPLIT_SCOPE_INVALID`、`OWNER_FIELD_NOT_SEARCHABLE`（货主关闭字段）、`STOCK_QUERY_LIST_TOO_LARGE`；全部中文可读。

### 5.3 库存概览 `GET /api/v1/web/stock/overview`（兼容扩展）

- 查询新增 `view=owner|warehouse`（默认 owner）；未知参数 422。
- 响应保留 `totals/aging/warehouses/recentMovements/alerts/asOf/watermark`；新增 `owners`（货主视角分组，字段同仓库卡：名称、吨/包、商品数、仓库数、待发/可发、库龄、Top 2）、`composition`（全局 Top 5 商品：名称/型号/吨/占比）、`lastMonthReconciliation`（上月末截止日、包/吨、与当前差额、`basis=close_snapshot|recalc`）、`gapSummary`（缺口仓数/商品数/包/吨）。
- `alerts` 增 `gapWarehouseCount`；`onHand/pending/available/productCount` 仍与查询页同快照；库龄五档 + 不可归龄之和等于在库。

### 5.4 截止库存 `GET /api/v1/stock/as-of`（兼容扩展）

查询参数：

| 参数 | 规则 |
|---|---|
| `date` | 必填，上海日期；未来 422 `STOCK_AS_OF_FUTURE` |
| `owner` / `ownerCodes` | 多选；历史停用货主可显式查 |
| `warehouse` / `warehouseCodes` | 多选；名称/编码兼容 |
| `productModel` | 型号多选 |
| `product` / `keyword` | 商品名称/外部码/型号片段 |
| `layer` | `all/aggregate/bucket`，默认 all |
| `packagesMin/Max`、`weightGramsMin/Max` | 非负整数 |
| `negativeOnly` | 布尔 |
| `basis` | `auto`（默认）/`recalc`/`close` |
| `summaryBy` | `owner`（默认）/`warehouse`/`product`/`none` |
| `tab` | `result/pending-inbound/pending-outbound` |
| `page/pageSize/sortBy/direction` | 沿用；排序增 `ownerCode/ownerName/productModel` 需后端支持后再开，否则保持现有四字段 |

响应扩展：

- `basis`（`close_snapshot|recalc`）、`closePeriod`、`closeVersion`、`closeSnapshotAt`、`recomputeAvailable`、`range`（有效范围中文摘要）、`summary`（按 `summaryBy` 分组，含包/吨/商品数/库存行数/负库存行数）、`versionToken`、`watermark` 保留。
- `basis=close` 且无快照/非期末 → 422 `STOCK_AS_OF_CLOSE_UNAVAILABLE`；`basis=recalc` 始终按 `stock_journal.effective_date` 重算，并在响应标 `isCloseOriginal=false`。
- `date` 命中期末且有快照：`auto` 返回 `close_snapshot` + 最新 `closeVersion`（vN）；只读最新版，不回退旧版；无快照回落 `recalc` 并 `recomputeAvailable=false`。
- 关账快照行按 `warehouse+owner+product` 读取；只含可入账商品；负数保留；零余额行不落行；历史停用货主仍显示名称。
- 待确认仍独立 `pending`，不进入 `totals/summary/export`；出库列头「当前待发」。

### 5.5 导出/预览（C1、C10）

**端点**：

- `GET /api/v1/stock/as-of/export?format=xlsx|csv&layout=reconciliation|legacy&versionToken=...`（其余参数同查询）。
- `GET /api/v1/stock/as-of/export-preview?...`：只读，返回 `{layout, filename, rowCount, ownerCount, productCount, owners:[{ownerName, rowCount, packages, weightGrams}], range, versionToken, generatedAt}`；不生成文件、不写审计。

**格式**：

- XLSX 默认 `layout=reconciliation`，三张工作表；`layout=legacy` 生成旧 8 列单表（工作表名仍为「截止库存」）。CSV 固定 8 列明细 + 合计行，不支持三工作表。
- `versionToken` 可选；提供时与当前条件/快照不一致 → 409 `STOCK_AS_OF_STALE`，不生成文件。legacy 无令牌仍可下载（兼容旧客户端/旧测试）；新格式 UI 必须携带令牌。
- 单家导出：`owner` 只有一个时，文件在生成汇总/公式/工作表前过滤；其他货主不得出现在隐藏行、缓存、共享字符串或任何工作表。

**三工作表结构（服务端快照值）**：

| 工作表 | 行 1–7 | 数据列 | 合计 |
|---|---|---|---|
| 对账汇总 | 标题「截止库存对账表」、截止日（上海）、筛选范围、包数合计、重量（吨） | 货主、商品数、库存行数、包数、重量（吨）、负库存行数 | 每个货主一行 + 「全筛选合计」 |
| 商品汇总 | 标题「按货主汇总同款商品」、截止日、筛选范围、全筛选包数/重量 | 货主、商品编码（`external_code`，缺失「未记录」）、品名、型号、仓库数、包数、重量（吨）、数据提示（有负库存/编码重复等） | 每个货主×商品一行 + 「全筛选合计」 |
| 分仓明细 | 标题「仓库与商品期末余额」、截止日、筛选范围、全筛选包数/重量 | 货主、商品编码、品名、型号、仓库、包数、重量（吨）、数据提示 | 每个货主×商品×仓库一行 + 「全筛选合计」 |

- 每张表都注明截止日与有效范围；待确认不导出；每仓商品数按仓内货主+商品去重，全局商品数按筛选集去重；两种汇总不能相加。
- 业务编码写文本格式，保留前导零；包数整数；吨数数值、四位小数；负库存行数据提示「负库存」；合计跨页。
- 文件名：`截止库存_<YYYY-MM-DD>_<范围摘要>_<N>款_<M>行_<HHmmssSSS>.xlsx`；单家加货主名；单款加 `external_code` 或安全型号；不出现内部 code/UUID/货主编码。legacy 文件名保持旧格式，避免破坏旧断言。
- 旧 8 列：仓库、货主、商品、规格、包数、吨数、截止日、数据提示；CSV 顺序不变。

### 5.6 盘点与循环盘点 API

- `GET /api/v1/stocktakes` 响应新增 `inProgressSummary`（不受筛选影响）：单号、仓库名、层、模式、开始时间、暂停小时、已录/总行、未录、差异、`overdue`；多仓逐项。
- `GET /api/v1/stocktakes/:id/lines?filter=all|unrecorded|changed&page&pageSize`；`filter` 在服务端分页前生效；响应 `filteredTotal` 只表示当前筛选行数，整单统计仍用详情/预览字段 `recordedCount/lineCount/unrecordedCount/changedCount`。
- `GET /api/v1/cycle-counts/:id/lines?filter=all|unrecorded|changed&page&pageSize` 同口径；聚合层与桶层均支持。
- 盲盘未揭示：`filter=changed` 返回 409 `STOCKTAKE_BLIND_FILTER_UNSUPPORTED`（或 422，最终以实现契约为准，但不得泄露差异）；页面隐藏差异筛选。
- `POST /api/v1/stocktakes` 继续接收 `inventoryLayer`（aggregate/bucket，默认 aggregate）；桶层只盘正余额实桶、强制明盘、无发现行/导出；`bucket+blind` 仍 422。
- 连续录入复用现有 `PUT /stocktakes/:id/lines/:product`、`PATCH /stocktakes/:id/readings`、桶层读数接口；不新增保存接口；保存成功后前端定位下一未盘行，失败保留输入。
- 回写/作废/锁/令牌/幂等/审计全部沿用；筛选不改变回写范围，预览仍按整单校验。

### 5.7 异常包 API

- 不新增接口、不新增状态计数；沿用 `GET/POST /api/v1/exception-packages`、作废接口。
- 重置保留页签是前端 URL 行为：`status` 不清除（「全部」除外）；`dateFrom/dateTo` 恢复默认本月；page 回 1；pageSize 保留。
- `summary.packages` 仍为当前全部筛选（含 status）下未作废行包数之和；`total` 为可见行数；已作废页签有效包数为 0。
- 行展开只用列表字段；不新增详情接口。

### 5.8 两详情 API（计数失败与截断）

- `GET /api/v1/web/stock/warehouses/:code` 响应新增 `counts`：`{status:'ok'|'unavailable', total:number|null, retryable:boolean}`；计数失败时 `total=null`，`items`/`pageSubtotal` 仍返回本页，不用本页行数伪装总数。
- `GET /api/v1/web/stock/products/:code` 保留 `bucketTotal/bucketTruncated/pendingTotal/pendingTruncated`；新增 `bucketCountStatus/pendingCountStatus`（`ok|unavailable`），失败时 `total=null`、`truncated=false`，显示「总数暂不可用」+ 重试；数组仍最多 200。
- 两详情均保留 `asOf/watermark`、当前页合计、`recentMovements ≤6`；仓库/商品不存在 404 中文；无库存空态不 404；读操作零写入。
- 库龄响应仍为五档 + `unagingGrams`；前端色带分母 = 五档之和 + 不可归龄，禁止把不可归龄排除后重算占比。

### 5.9 字段与业务编码（C2、C3）

- 业务商品编码 = `master_products.external_code`；导出/客户图/搜索展示都用它；缺失显示「未记录」，不取 `code`、UUID、条码或货主编码补齐。**（P24-20：`master_products.code` 非内部 UUID 时为“商品编码”独立字段，可展示/可搜索/可作为目录映射目标与快照；不替代业务编码 `external_code`；内部 UUID 仍不展示/不匹配。）**
- 内部 `code` 不进入导出/客户图/界面主标签；接口仍可用 `productCode` 定位，但 UI 显示名称/型号/业务编码。**（P24-20：内部 UUID 形态的 `code` 不进入界面/导出/搜索匹配；非内部 UUID 的真实商品编码在“商品编码”列/搜索字段 `productCode` 中展示与匹配，列默认隐藏、内部 UUID 显示 `—`。）**
- 货主字段配置扩展：库存查询列、客户图字段、截止库存 Excel 列受同一有效配置约束；有效值 = 全局 AND 货主；只收紧不放宽；`name/model` 始终可见；隐藏字段不出现在新导出/图中，但历史已存值不删除。
- 三个消费面分别判定：库存展示用 `visible`；搜索/高级筛选用 `searchable`；Excel/客户图用 `exportable`（客户图额外要求 `visible`）。关闭字段的显式筛选 422 `OWNER_FIELD_NOT_SEARCHABLE`；关闭字段的导出列 422 `OWNER_FIELD_NOT_EXPORTABLE`。
- 字段配置不改库存键/聚合/流水/报表默认口径；客户图一次一个货主，字段白名单最多 10 个（名称/型号/业务编码/在库/待发/可发/仓库分布必选，其余按配置），不自动发送。

### 5.10 权限、错误、幂等

- 权限沿用：查询/导出/出图/详情登录态；调整/撤销/更正/盘点回写/循环回写/异常作废沿用现有角色；不新增权限点/角色。
- 错误仍中文、可读、不泄露内部 ID；新增错误码仅用于查询/导出范围/截断，不改变写路径：
  `STOCK_QUERY_INVALID`、`STOCK_SPLIT_SCOPE_INVALID`、`STOCK_QUERY_LIST_TOO_LARGE`、`STOCK_AS_OF_CLOSE_UNAVAILABLE`、`STOCK_AS_OF_STALE`、`STOCK_AS_OF_LAYOUT_UNSUPPORTED`、`STOCKTAKE_BLIND_FILTER_UNSUPPORTED`。
- 写命令继续 `Idempotency-Key`；同键同正文重放，异正文 409；失败整笔回滚，不静默丢读数。
- 无迁移、无新表、无新权限点、无新审计动作；读接口前后 `stock_aggregate`/`stock_buckets`/`stock_journal`/`operation_log` 指纹不变。

## 6. 24 行验收矩阵（含 API/单测/E2E 落点）

> 下列文件名为现有落点或 P17 拟新增/改写的落点；实现时如改名，必须同步 `tests/e2e/impact-map.json`，不得无映射 fail open。每行至少一个 API/契约断言 + 一个浏览器断言；纯客户端项用单测/组件测试补足。

| # | 验收场景与断言 | API/契约落点 | 单测落点 | E2E 落点 |
|---:|---|---|---|---|
| 01 | 跨货主同码不合并；界面/导出无货主编码/UUID；货主停用历史仍可查 | `stock-as-of.ts`、`stock-details.ts`、`exception-packages.ts` | `stock-as-of.test.ts`、`stock-details.test.ts` | `stock-as-of.spec.ts`、`stock-details.spec.ts`、`stock-three-pages.spec.ts` |
| 02 | 当前查询保留双零行；截止剔除双零、保留负值；停用货主历史可查；空/未知/无记录分开 | `stock-as-of.ts`、`web-lists/stock` 契约 | `stock-as-of.test.ts`、`stock-p6-1.test.ts` | `stock-as-of.spec.ts`、`stock-layers.spec.ts` |
| 03 | 截止按上海业务日/已入账流水；期末命中关账快照；重算不称关账原件；待确认不计合计/导出 | `stock-as-of.ts`（新增 `basis/closeVersion/versionToken`） | `stock-as-of.test.ts`、`stock-pending-export.test.ts` | `stock-as-of.spec.ts`、`stock-pending.spec.ts` |
| 04 | 两层层合计、影子桶不计、1 件=1 包；查询/导出/出图前后库存/流水/审计指纹不变 | 现有 `StockBalance`/`web-lists/stock` 契约 | `stock-balance.test.ts`、`stock-as-of.test.ts`、`stock-p6-1.test.ts` | `stock-layers.spec.ts`、`stock-buckets.spec.ts`、`stock-as-of.spec.ts` |
| 05 | 字段配置扩到列表/客户图/Excel；`name/model` 固定；前导零保留；第三家配置化；分面分别受限 | `P5_3` 有效字段契约、`stock-details`/`as-of` 列契约 | `stock-p6-1.test.ts`、`master-owner-capability` 相关测试（现有） | `stock-three-pages.spec.ts`、`stock-as-of.spec.ts`、新增客户图 spec |
| 06 | 精确/片段/多选/清单搜索；多候选选择/缺项处理/去重；跨搜索已选不丢；客户图单货主 | `web-lists/stock` 新增参数、`viewToken` | `stock-p6-1.test.ts`（新增查询参数） | `stock-three-pages.spec.ts`、`return-selected` 场景、客户图 spec |
| 07 | 按批/等级/桶/单层转截止为整款全部层时，主按钮/预览/行内都提示；不填历史/不拆未分配待发 | `stock-as-of.ts` 范围校验、导出预览 | `stock-as-of.test.ts`（范围/令牌） | `stock-as-of.spec.ts`（batch-warning/batch-export） |
| 08 | 改名/停用/型号缺失/同名不误合并；历史数量与当前档案来源说明；无快照不宣称 | `stock-details.ts`、`as-of` 行契约 | `stock-details.test.ts`、`stock-as-of.test.ts` | `stock-details.spec.ts`、`stock-as-of.spec.ts` |
| 09 | 净可发为正仍提示缺口仓数；分仓下钻；不跨仓抵销/直接调账 | `web-lists/stock` 缺口字段、`overview.gapSummary` | `stock-p6-1.test.ts`、`stock-details.test.ts` | `stock-three-pages.spec.ts`、`stock-details.spec.ts` |
| 10 | 截止 URL 保存日期/货主/仓库/型号/层/筛选/排序/页签/页码；刷新/返回/分享不扩大；失效禁导出 | `stock-as-of.ts` 查询、`as-of-keys` 前端 | `stock-as-of.test.ts` | `stock-as-of.spec.ts`（restored/invalid） |
| 11 | 页头全筛选导出；行内仅该货主∩筛选；单家预览仅本次；关闭恢复页头；其他货主不在隐藏内容 | `as-of-export.ts`、`export-preview` | `stock-as-of.test.ts`、`web-exports.test.ts` | `stock-as-of.spec.ts`（owner-export/again） |
| 12 | 同版本贯穿查询/汇总/预览/下载；失效/过期/错误/加载不静默旧下载；中文反馈 | `stock-as-of.ts` `versionToken`、`export-preview` | `stock-as-of.test.ts`（stale 409） | `stock-as-of.spec.ts`（invalid/again） |
| 13 | XLSX 三工作表默认；每表截止日/范围；编码文本/包整数/吨四位；合计跨页；待确认不导出；CSV 8 列 | `as-of-export.ts`、`stock-as-of.ts` 常量 | `stock-as-of.test.ts`（工作簿/CSV） | `stock-as-of.spec.ts`（export/csv） |
| 14 | 每仓/全局商品数去重；文件名区分同天不同款/版本；文件内生成时刻/过滤条件；`*?~`/前导零不串款 | `as-of-export.ts` 文件名/工作簿 | `stock-as-of.test.ts` | `stock-as-of.spec.ts`（batch-match/batch-export） |
| 15 | >5 货主/仓库预览行数+总数；0/1/50/51/200/201 行与上限；旧视图/列/流水/返回/权限/调整确认/键盘不丢 | `web-lists/stock`、`as-of` 导出上限 | `stock-p6-1.test.ts`、`stock-as-of.test.ts`、`web-exports.test.ts` | `stock-as-of.spec.ts`、`stock-three-pages.spec.ts`、`stock-adjustment.spec.ts` |
| 16 | 盘点进行中摘要筛选外持续显示；多仓逐仓；恢复定位未盘；分页/导出/返回/终态只读保留 | `GET /stocktakes` `inProgressSummary` | `stocktake-aggregate.test.ts`、`stocktake-window.test.ts` | `stocktake.spec.ts`、`stocktake-context.spec.ts` |
| 17 | 新建补库存层；一单一层仍暂停整仓；桶层强制明盘/正实桶；指定商品联动；冲突不建单；开工前核对 | `POST /stocktakes` `inventoryLayer`、桶层校验 | `stocktake-buckets.test.ts`、`stocktake-positive.test.ts` | `stocktake.spec.ts`、`stocktake-buckets.spec.ts` |
| 18 | 盲盘不泄露；明盘零值核对；覆盖吨数不被包数覆盖；发现行独立；桶层无发现桶 | `stocktakes` 读数/发现行契约 | `stocktake-blind-*.test.ts`、`stocktake-discovery-*.test.ts` | `stocktake-blind.spec.ts`、`stocktake-discovery.spec.ts` |
| 19 | 未录行阻止；未入账 ACK 绑定；过期预览重取；真实漂移拒绝；失败不丢读数；整单统计 | `stocktake` 预览/回写契约 | `stocktake-post.test.ts`、`stocktake-integrity-versions.test.ts` | `stocktake.spec.ts`、`stocktake-integrity.spec.ts` |
| 20 | 循环层切换提示一致；只锁本层抽中格；日程故障不阻列表；列表故障不清空日程 | `GET /cycle-counts/due`、`POST /cycle-counts` | `cycle-count.test.ts`、`cycle-count-buckets.test.ts` | `cycle-counts-schedule.spec.ts`、`cycle-count.spec.ts` |
| 21 | 8 行/4 已录/2 差异：未盘 4、差异 2；净差异不替代行数；筛选不改回写范围；329.0×3=0.9870 | `GET /cycle-counts/:id/lines?filter=` | `cycle-count.test.ts`、`cycle-count-by-key.test.ts` | `cycle-count-detail.spec.ts`、`cycle-count.spec.ts` |
| 22 | 6 条含 1 作废：有效 18 包；作废页签 1 行/0 包；重置保留页签；展开显示登记/作废信息 | `GET /exception-packages` `summary.packages` | `exception-packages.test.ts` | `exceptions-ledger.spec.ts` |
| 23 | 切货主清空失效商品/批次/等级；其他原因必填；operator 无作废、admin 需原因+确认；重复 409；库存不变 | `exception-packages` 契约/权限 | `exception-packages.test.ts` | `exceptions-ledger.spec.ts` |
| 24 | 仓库计数失败/商品实桶超限：不猜总数、不静默截断；可重试/返回；分区异常不误导其他数量 | `warehouse-detail.ts`、`product-detail.ts` `counts` | `stock-details.test.ts` | `stock-details.spec.ts` |

### 6.1 验证层级与证据

- 子批：`check:preflight` + `npm run build` + 定向 API/单测 + 定向 E2E + 独立验证/评审；**不跑完整 `npm run test`/完整 `npm run test:e2e`**。
- 组末：在一个包含 P17 全部子批累计代码 + 全部 closeout docs 的候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）。
- 设计理念审计：组级 L3 前由非实现者按 `TEAM_TEST_GOVERNANCE` §18 对 11 页逐页判定 `aligned/acceptable deviation/principle gap`；principle gap 不修复不得进 L3。
- 证据：实现 1440/1280 截图存 `.local/evidence/p17/`；审计报告 `.local/p17-visual-audit.md`；测试台账 `.local/p17-test-ledger.md`；数字与证据不进 Git。

### 6.2 预计失效断言清单（实现前先登记，改前先证明）

| 文件/位置 | 现断言 | 预计失效原因 | 处置 |
|---|---|---|---|
| `apps/api/tests/stock-as-of.test.ts:230–279` | 工作表名「截止库存」、8 列表头、文件名、CSV 顺序 | XLSX 默认改三工作表 | 保留旧断言并改走 `layout=legacy`；新增三工作表/文件名字段断言；不删旧覆盖 |
| `tests/e2e/stock-as-of.spec.ts:252–278` | 同上（下载/回读） | 同上 | 同上；新增导出预览/令牌/单家范围断言 |
| `tests/e2e/stock-as-of.spec.ts` 日期/筛选/KPI/Tabs | 现有条件与 KPI 结构 | 组合筛选、汇总视角、关账快照 | 保留旧场景；新增 URL 恢复/失效/重算切换断言；旧断言按新结构同步 |
| `tests/e2e/stock-three-pages.spec.ts` | 概览/查询既有结构 | 货主视角、构成、上月末、高级筛选、分组 | 保留旧页面断言；新增双视角/缺口/高级筛选/客户图断言 |
| `tests/e2e/stocktake.spec.ts` | 列表/详情既有列与筛选外摘要 | 进行中摘要、库存层、未盘/差异筛选、连续录入 | 同步新结构；保留原有回写/盲盘/权限断言不降覆盖 |
| `tests/e2e/cycle-count.spec.ts`、`cycle-count-detail.spec.ts` | 列表/详情既有列与无筛选 | 未盘/差异筛选、连续录入、锁定格/桶说明 | 同步新结构；保留净差异/状态语义断言 |
| `tests/e2e/exceptions-ledger.spec.ts` | 重置恢复本月/筛选 | 重置保留页签、独立日期范围 | 新增页签保留断言；旧日期/权限/作废断言保留 |
| `tests/e2e/stock-details.spec.ts` | 计数/截断/库龄分母 | `counts` 可为 null、库龄分母含不可归龄 | 新增计数失败/超限/分母断言；旧路由/权限/空态断言保留 |
| `tests/e2e/sidebar-ia.spec.ts` | 40/15/23/7 | 本批计数不变 | **不应失效**；作为守卫必须保持通过 |

> 测试修改纪律：先证明旧写法稳定失败或规格已变更，再改断言；禁止删断言、加固定 sleep、加 retries、fixme 或放宽阈值。测试代码改动与产品改动同等评审、同等登记。

## 7. 证据与原型边界

### 7.1 证据清单

- 设计证据：`final/INDEX.md` 的逐张 1440/1280 截图；本文件 §4 已按页引用。图集/原型只用于理解交互与层级，不作为代码来源。
- 导出样本：`frequent/outputs/stock-review-20261213/截止库存_2026-12-13_全部货主_对账示例.xlsx`；已回读 3 张工作表、92 行、86 款、5015 包、1508.0169 吨。样表数字是合成样本，不是生产常量。
- 实现证据：L0/L1/L2 日志、定向 API/单测、1440/1280 截图、Excel/CSV/PNG 回读记录，统一存 `.local/evidence/p17/`；仓库内只登记结论与路径。
- 生产验收：未做。不得把原型浏览器验证、样本回读或 L2 通过写成生产验收。

### 7.2 原型边界（不得越过）

1. 原型是本地静态快照；服务端分页/持久化、完整审计/流水、历史待发逐单证据、正式调整/发现行/单据导出/揭示/回写未执行。
2. 原型中的角色切换、内存读数、禁用按钮、演示货主/仓库名只用于演示；正式实现不得复制，不得提供前端角色切换或假写操作。
3. 原型未覆盖真实并发、权限、事务、超大数量、掉线恢复、原生 Excel 重算、打印、剪贴板、实体设备；这些必须在正式开发另行验收。
4. 设计还原以 1440/1280 截图为验收依据，不要求逐像素；禁止为「像参考图」引入新 UI 库/字体或像素级返工。

## 8. 未决问题与默认处置

> 用户 2026-12-13 已确认的六项默认见 §3.3，**不再列为未决**。下表只列仍需确认或已有默认处置的事项；未确认前按默认执行，但不得用默认绕过红线。

| # | 未决问题 | 默认处置 | 状态 |
|---:|---|---|---|
| 1 | legacy 8 列导出保留期限 | 至少保留一个批次；本批不删入口/不删旧断言；下线批次另行登记 | **待用户确认** |
| 2 | `external_code` 同货主重复或为空 | 空显示「未记录」；重复不合并，按商品稳定身份分行并在数据提示标「编码重复」；导出不猜 | **待用户确认** |
| 3 | 截止重算/关账快照的展示命名 | 快照标「关账版本 vN（快照）」；重算标「按流水重算」；二者都不称「关账原件」 | 已定（P17-11），命名细节待确认 |
| 4 | 客户图字段白名单数量/版式 | 最多 10 个字段；名称/型号/业务编码/在库/待发/可发/仓库分布必选；前端 Canvas、单货主、不自动发送 | 已定（P17-15），版式待确认 |
| 5 | 跨搜索已选失效规则 | 稳定身份失效/范围变化/超过会话即剔除并提示；不把失效行计入批量/客户图；不改变导出范围 | **待用户确认** |
| 6 | 上月末对账口径 | 取上月末上海日期；有期末关账快照优先快照，否则按流水重算并标注；不与当前库存强行相等 | **待用户确认** |
| 7 | 截止命中关账期末但存在多个快照版本 | 只读最新 `snapshot_version`，不回退旧版；需要旧版另开只读入口时再登记 | 默认，待用户确认 |
| 8 | 盘点「未盘/差异」筛选默认值 | 默认「全部」；不记忆上次筛选；切换不改回写范围 | 默认，待用户确认 |

## 9. 变更记录

- 2026-12-13：P17 requirements 定稿。建立 11 页施工合同、24 项规则、D1–D5/C1–C10 处置、API/导出格式、24 行验收矩阵、旧断言保留策略与未决默认；同步 `DECISION_LOG` P17-1…P17-2x、`STOCK_PAGE_SPEC`、`STOCKTAKE_SPEC`、`P3_0E_SPEC` §15–17、`STOCK_MODULE_REDESIGN_PROPOSAL` §18、`P5_3_SPEC`/`P5_3_DESIGN`、`DOMAIN_RULES`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE`。**只改 docs；未写产品/测试/迁移代码，未合并/未 push。**
- 2026-12-14：P17 实现/独立验证/评审完成（T38 verdict=pass）。代码 `codex/p17-stock-redesign` @ `6fbc2574`（27 笔）；24/24 规则、设计审计 principle gap 0；L0/build exit 0、API 定向 42/42、E2E 定向 46/46；未合并/未 push、组级 L3 未执行。验收与候选/L3 流程见 `P17_ACCEPTANCE.md`；本文件只更新状态，不改施工口径。
- 2026-12-14（T42b）：组级 L3 R1 候选 `f7341140` **未通过**（单测 1091/1084/7、E2E 主 634/4、目录 22/0）；T39/T39b/T39c 修复后 HEAD `d81752b3`（重复导出列恢复 422 fail-closed；shell 焦点/日期交互、空态 mock/密度测量稳定），L3 R2 待修复后新候选 SHA。未合并/未 push/预览未重建；生产/设备验收未做；FL-09/FL-20 未关闭。本文件只更新状态，不改施工口径。

## 10. P19 修订（2026-12-14 requirements 定稿；用户已批准开工（批次 P19；T1 完成））

> P19 施工合同见 [P19_SPEC.md](P19_SPEC.md)，决策见 `DECISION_LOG` P19-1…P19-17。以下为本文件条款的修订/取代明细；旧文保留不删。

| 本文件旧条款 | P19 处置 |
|---|---|
| §1.3 第 1 项「不新增 060」、§1.4「不新建 060」 | **被 P19-1/P19-11 修订**：唯一迁移 060（通用显示方案版本/头表 + 两读数表 `weight_source`）；不得另建 061；其余不变量保留 |
| §4.2/§5.2 `split` 仅单货主+单商品 | **被 P19-6 取消**；多货主/多商品/跨仓可按批号/等级/批号+等级/逐桶分行；分组键、去重、合计不变；非法 split/层仍 422 |
| §4.2 跨搜索已选「只作用于仍有效且当前可见的交集」、§5.2 同一表述 | **被 P19-3 修订**：保留全部有效已选（筛选外已选显示计数/提示），出图/并排/按已选截止前经 `cells` 重核数量/字段权限/有效性；失效明确提示并排除；不新增导出已选、不改变导出范围 |
| §4.2 客户图范围/字段/默认、§5.9 客户图字段 | **被 P19-4 修订**：有已选默认已选、无已选当前筛选；精确仓库+货主+商品组合；单货主；默认隐藏货主名称/仓库/待发；在库/可发；商品汇总/分仓/批号/等级/批号+等级/逐桶；字段按显示方案且受 `visible && exportable`；复制/保存/拦截；零库存可出图 |
| §4.2/§5.2 字段配置仅 visible/exportable 消费、本地偏好 | **P19-5 补充**：显示方案通用+货主覆盖服务端持久化（060 通用方案 + owner capability v2 `display`）；管理员维护公共方案；仓管员可临时调整自己的查询展示与客户图内容、不影响他人、不突破字段权限；库存与对比一列、客户图独立；字段含编码/品类/包装/包装颜色/打包带颜色/单位/动态属性；实时预览；P17 有效字段=全局 AND 货主与保存视图/列设置继续有效 |
| §4.2 综合搜索 keyword 仅名称/型号/外部码、§5.2 参数 | **被 P19-7 扩展**：多字段（含货主/仓库/品类/包装/颜色/单位/动态属性）、NFKC/大小写、分词/精确、粘贴转清单、高亮、唯一行 Enter、字段选择；旧 `keyword/fragments/productList` 语义保留；列表/分仓/图片/截止/清单共用同一生效条件 |
| §4.2/§5.2 清单仅 productList/前 200 行 | **被 P19-8 修订**：清单解析只读端点逐项返回全量候选；多候选/缺项未解决阻止应用/合并/出图；显式选择/排除；去重/零库存单列；不以前 200 行判命中 |
| §4.3 截止筛选、§5.4 参数表、§5.5 导出/预览 | **被 P19-9/10 修订/增补**：`productCodes` 精确商品（003 vs 1003）、`cells` 精确仓库货主商品组合、按已选查截止只读确认（不新增导出已选）、型号候选只读端点、范围文本业务化；草稿≠生效禁全部下载；`versionToken` 覆盖全明细/有效导出配置（同合计换明细 409）；`export-preview` 服务端全量分组（含第 201 行同款）；单家文件隔离；关闭单家预览后再主导出先重新确认（严格 D3，取代本文件 §3.1 D3 较窄口径）；D1 全下载入口提示/D2 恢复不扩大保留；Excel 三表/legacy/CSV 保留并补冻结/换行/加粗/醒目合计/静态值无公式 + 实际打开视觉验收 |
| §4.5/§5.6 循环盘点列表未盘/差异筛选 | **P19-12 明确落地**：`GET /cycle-counts?filter=all|unrecorded|changed` 服务端分页前过滤（可入高级筛选），整单统计不变，盲盘不泄露；详情筛选保留；P17-8 原口径不变 |
| §4.9 新建盘点指定商品 ≤200（及前端/契约/后端实现不一致） | **P19-12 统一为 200**：前端 `maxCount`/文案、契约 `productCodes.max(200)`、后端校验、OpenAPI 一致；>200 拒绝/中文提示 |
| §4.10/§4.11 连续录入下一未盘、明盘重量 | **P19-12 补充跨页**：保存后按整单未盘数量判断，当前页无下一行时切未盘筛选取下一页/下一条并移焦；21 行全仓/51 行循环验证；空值不保存/失败保留输入。**P19-11 恢复重量建议/恢复/来源**：明盘聚合层默认按比例建议（100 克舍入）、手工覆盖不静默重算、显式恢复默认、`weight_source=estimated|manual` 持久化（060）；盲盘未揭示不显示/不写 estimated；零包/发现行/半包/桶层不折算；循环聚合层补恢复默认与来源；历史 NULL 不自动重算 |
| §1.3 第 8 项/§4.7/§4.8 两详情与旧能力 | **P19-13 补充**：两详情双击互链/返回/统一选择、KPI 主副单位统一（在库/待发/可发一致，计划缺口标包吨）；计数失败/截断/导出/空态保留；概览单货主留白优化、缺口下钻保留；异常包登记核对摘要+确认（不新增接口/假写入）；查询密度 1280≥5 行/1440≥7 行（优化 6/9）、1280 控件不重叠、品名/完整型号/业务编码分行、动作收拢 |
| §2 规则 02/06、§4.2 零库存/状态 | **P19-14 明确**：零库存为有效结果，可选/核对/出图显示 0/按已选截止列明无余额；与未找到、无法核验/计数失败、待选择、已排除、失效/无余额行分别表达；未找到与多候选未解决阻止误操作，零库存不阻断 |
| 本文件 P17 其余 24 项规则、§4 各页已实现结构、§5.1/§5.3/§5.7/§5.8/§5.10、§6 验收、§7 证据边界、§8 默认 | 继续有效；P19 修订未涉及部分不改口径；旧文与旧断言保留 |

## 11. P20 修订（2026-12-15 Wave 0；修订 r4；docs-only；未实施/未验收）

> 依据 `.local/evidence/p18-p19-audit-73dd6d86/PHASE1_REPORT.md`、[P20_SPEC.md](P20_SPEC.md)、[P20_ACCEPTANCE.md](P20_ACCEPTANCE.md)；基线 `master@73dd6d86`；**不改变本文件 P17/P19 条款与历史验收记录；P20 未实施、未验收**。旧文与「已废弃/被取代」标注保留。逐项页面口径以 `P19_SPEC` §10、`STOCK_PAGE_SPEC` P20 段与 `P20_SPEC` 为准；r4 已按用户 2026-12-16 回写 V08 方案 A、S02 客户图拦截、S07/N10 服从 S01、旧参范围、密度行高口径与复评状态；T7/T8/T9 已对 Wave 0 r3 复评 pass。

| 本文件/旧条款 | P20 处置 |
|---|---|
| §4.2/§5.2 选择身份、跨搜索已选、客户图范围/字段/默认、只看已选、重核、导出 | **P20-11/`P20_SPEC` S01–S10/N03/N09/N10**：精确已选/出图/只看已选保留完整底层身份（batch/grade/pieceWeight/layer + 底层 bucket/cell 集合），跨模式去重；**本批默认以完整精确身份实现，不以「产品明确整款确认」作为默认分支；如保留整款入口须单列待用户确认、不进入默认验收**；**S02 任一仓×品格存在计划缺口时禁止生成“可发”客户图（拦截，不得以仅标“N 仓有缺口”替代拦截）；内部核对可展示净额但须明确缺口**；**S07 只看已选保留原 split 与完整精确身份，不得聚合、不得混入未选批次/等级/桶/层**；客户图/并排按 cell 保留跨仓缺口、不抵销；未知待发/可发显式 unknown、并排任一未知即未知；重核按 total 循环取全量；全部失效阻断并提示；文本结果绑定核对快照；只看已选真实分页/排序并原子恢复进入前快照；只读视图隐藏调整/粗位置等写入口；跨模式去重、合计同源；详情→流水保留 owner/warehouse/product 精确条件 |
| §4.1–§4.2 库龄/层/待发/分组派生 | **P20-11**：库龄聚合/读取键含 owner（多货主同仓同商品对平）；按当前 layer 计算待发/可发/缺口与衍生筛选/分组，不用全部层待发混算；选择 key 含层/来源/底层身份 |
| §5.2/§5.4/§5.6 cells 与筛选、客户图 selected/list、as-of cellsMeta | **P20-11/P20-18/P20-19 冻结（P20-24 澄清）**：list cells invalid（格式/长度/未知码/超限）→ 422 `STOCK_CELLS_INVALID` 无部分行；对象 cells 的未知额外键/类型与件重上限/跨字段矛盾→422，不落 missing；outOfScope（合法存在但被有效筛选/读权限排除）→ 200 `selection.outOfScope`（仅内部键、不返回行/不展示），不得计 missing/零库存/失效；missing（合法有权但当前库存数据集不存在）→ 200 `selection.missing`；零库存 matched 0；`selection {requested,matched,missing,outOfScope,zeroStockCount}`；UI 分示并显式处理、不静默删除。as-of `cellsMeta {requested,matched,absentCells,noBalanceCells,outOfScopeCells}`；invalid（格式/长度/未知码/未知额外键/未知或不可库存主数据/扩展维度）→422 `STOCK_AS_OF_CELLS_INVALID`，无部分行；outOfScopeCells 含合法且库存身份存在、有基础行/余额但被当前筛选/权限/层/日期范围/关账排除（有余额不得进 noBalanceCells）；noBalanceCells 为库存身份存在但日期范围无余额；absentCells 为合法库存主数据身份但当前库存数据集不存在；as-of cells 仅 owner+warehouse+product，扩展层/批次/等级/件重→422；UI 分别提示；先改契约/OpenAPI；客户图 selected/list 保留 layer/derived、清单出图重核、不支持组合阻止/提示；**N10 只看已选保留原 split/选择身份与完整精确底层身份，不得聚合、不得混入未选批次/等级/桶/层** |
| §4.7/§4.8 两详情、最近流水、证据链接 | **P20-11**：仓库详情最近流水应用商品筛选；详情→流水保留 owner/warehouse/product 并统一 `stockLedgerHref`；evidence 链接补 owner；详情返回链路正确；KPI/详情主副单位按 V09 吨主包副 |
| §4.8/其他 待发/可发/缺口/零库存/状态语义 | **P20-11**：**S02 任一仓×品格存在计划缺口时禁止生成“可发”客户图（拦截，不得仅标“N 仓有缺口”替代拦截）；内部核对可展示净额但须明确缺口**；跨仓缺口不抵销；未知不补 0/不按比例；零库存/未找到/待选/无余额/失效分别表达；V09 统一单位/精度/对齐/列顺序，不改数值 |
| 流水默认范围（N06 相关） | **P20-6**：保留既有规则（未选货主默认启用货主、停用货主历史需显式选择查看），补验收覆盖，**不作待修缺陷**，不改业务含义 |
| §4.1–§4.11 页面视觉/交互与组件 | **P20-11 V01–V13 + T9 修订**：V01 三款并排三栏；V03 查询筛选不拥挤；V04 截止 1280 KPI 紧凑；V05 概览缺口/最近变动/留白/构成；V06 盘点/循环详情压缩与连续录入；V09 查询页包数/重量分列统一（包→吨、包整数、吨四位、右对齐、单位明确），详情/KPI 吨主包副；**P20-27：盘点/循环净差异 KPI、gapQuantity/pendingEvidenceMissing 等详情警告全部吨主包副；件重桶层吨主件数辅；盲盘隐藏；不改录入顺序/业务**；**V10 组件矩阵（`P20_SPEC` §2.7）+ 19 页必测状态/抽屉/弹窗/危险确认证据槽（`P20_ACCEPTANCE` §4.2）；V11 只看已选一致；V12/N17 按 `P20_SPEC` §2.8 A1–A10 逐页逐项记录；V13 1280 可辨适用于 19 页含表格/列表/详情页**；**V08 方案 A 已实施（Wave 3 t57 `98198395`）/T9 t97 审计通过（P20-34）：仅六张报表、不扩展其他列表、`/statements` 不新增入口；保留全部 P10 功能/当前视图及默认视图可见状态/键盘/默认视图优先级/key/schema；R-V08-01 low 证据时效；P18-15/A-01 历史验收不改写，仅六张报表现有偏差由 P20 取代**；V02/V07 属报表页按 `REPORTS_PAGE_SPEC` §0.12（V07 须 ≥7 行合成样本）；**不得缩小字号；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言**；`/stock/query` 首屏 ≥7/≥5，其余库存页无行数门槛 |
| §1.3/§1.4 不变量与不做项 | **P20-9/`P20_SPEC` §4**：仍 40/15/23/7、迁移 120/最新 060；不新增路由/侧栏/权限/角色/UI 库/写接口；不改库存身份/写链/确认/审计；**不得缩小字号（不低于整改前基线与设计 token）；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言**；旧能力/旧 URL/旧断言保留（**报表旧参兼容仅 R06 汇总：明细原有筛选继续有效、旧流水 URL 按 R05；不得泛化**）；隔离合成数据只用于一次性隔离测试库/视觉验收，不写开发样本库/常驻预览库/生产；P20 组级 L3 与 P19 FL-09 例外不自动延续；候选内 closeout docs 标 L3 未执行，L3 结果只落 `.local`+用户报告、L3 后默认不追加提交；收口含 `AUDIT_FINDINGS` P20、`E2E_FLAKE_LEDGER` P20；**Wave 0 纯文档批 L0/build 已由队长补跑成功（`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`），L1/L2/L3 未运行；build 成功不等于功能/视觉/L3 验收**；**T7/T8/T9 已对 Wave 0 r3 复评 pass；P20 未实施/未验收** |
| 本文件 P17/P19 其余规则、24 项规则、验收与证据边界 | 继续有效；P20 修订未涉及部分不改口径；历史验收记录（`P19_ACCEPTANCE` 等）不改写，旧文与旧断言保留 |

# 产品总纲（PRODUCT_MASTER）

> 这份文件回答：**产品做什么、现在做到哪、哪些已确认、下一步做什么、细节去哪看。**
>
> **当前事实基线（2026-12-10）：`master` `6ade9c3b`（`merge: P10/P11 specs into master`；origin/master 同步）。P9 报表分析组已合并 master**（候选合并提交 `acaf7d96`，R3 记录 `f7a64156`），六报表 + `/statements` 独立保留在 master：出入库明细、收发存汇总、库存流水、库存库龄、周转率、盘点差异；实测 **38 path / 14 hideInMenu / 22 侧栏 / 7 报表**（月度改隐藏重定向、退役隐藏 `/stock/journal` 页面路由、新增收发存/流水/盘点差异）；**无迁移**（`apps/api/migrations` 114 个文件，最新 057），不改库存/对账写链/权限。P7 工作台/看板补审 aligned + acceptable deviation；P9 六页设计审计 PASS（principle gap 0，N-05/N-06 low residual）。详见 `P9_ACCEPTANCE`、`REPORTS_PAGE_SPEC` §0、`REPORTS_UI_OPTIMIZATION_PLAN` §11、`DECISION_LOG` P9R-1…P9R-14、`IMPLEMENTATION_PLAN`「P9 报表分析」。**P10 LIST-DEFAULT-VIEW**：requirements 门禁通过（2026-12-10，只改文档、**实现未开始**）——每用户/每页最多一个**显式默认视图**（已保存视图之一）、`URL 显式筛选 > 默认视图 > 内置全部`、首次查询前应用且不改写 URL、顶部常显可清除、停用仓库/货主忽略条件并中文提示、无法识别回落全部、本地 key、覆盖 10 页、**无 API/迁移/权限/写链**、保持 **38/14/22/7**；详见 `LIST_DEFAULT_VIEW_SPEC`、`WEB_UX_SPEC` §14.15、`DECISION_LOG` P10-1…P10-14。
>
> 以下为 P7/P6 阶段既有事实（合并前状态，历史保留不改）：2026-12-09 `master` `ab5fa4b3`（P6-4/P6-5 合并发布单元已合并，**P6 完成**；预览按队长 2026-12-09 口径为 P6，T1 只读探测 `:4311/api/v1/health` = OK，未重验预览代码版本）。**P7 总览组（P7-1 工作台 `/` + P7-2 数据看板 `/dashboard`）实现完成、子批 L2 与 Web/UX/IA 评审通过（2026-12-09）；组级 L3 R1 @ `ab8b5e25` 未通过（工作台 1440 车号密度 2012>2000），T7 修复 `a0b334b7` 后重建候选做第 2 次（本批最后一次）完整组级 L3；未合并/未 push**：保持 **36 path / 14 hideInMenu / 20 侧栏 / 5 报表分析**、Web-only、不新增 API/契约/迁移/路由/侧栏/权限；判据见 `OVERVIEW_PAGES_REDESIGN` §9、`WORKBENCH_SPEC`「P7 总览两页最终态」、`DECISION_LOG` P7G-*/P71-*/P72-*/P7C-*，验收见 [P7_ACCEPTANCE.md](P7_ACCEPTANCE.md)。以下为 P6 阶段既有事实，保留不改：2026-12-08 `master` `e1fa431c`（P6-3 已合并；预览 P6-3 head `3f37beee`；057 已应用本地预览）。已合并 master：**P6-3 `7c16e0f9`/`e1fa431c`**、**P6-2 `cbc52248`/`6ade3a90`**、**P6-1 `86846e87`**、**P5-3 `912ccc5d`**、P5-2 `47a837a7`、P5-1 `335a2178`、P5-0 `c76e15f0`、P3-2 `1704078a`、P3-3b2b-3 `b0bd793`、P3-3b2b-2 `510a358`、P3-3b2b-1 `1f9e578`、P3-3b2a `b167f12`、P3-3b1 `ab364b4`、P3-3b0 `f3523b1`、P4-1 `ee6480f`、基础多用户 `e8061a8`、P3-0d `4bf50e0`、P3-0c `b1e95db`、P3-0a/b `8eee934`。**055/056/057 已应用本地预览**（057 `product_model_snapshot`；生产未应用）；P5-2 054 已应用预览；P6-1/P6-3 无迁移。验收见 `P6_4_5_ACCEPTANCE.md`、`P6_3_ACCEPTANCE.md`、`P6_2_ACCEPTANCE.md`、`P6_1_ACCEPTANCE.md`、`P5_3_ACCEPTANCE.md`、`P5_2_ACCEPTANCE.md`、`archive/acceptance/P5_1_ACCEPTANCE.md`、`./archive/acceptance/P5_0_ACCEPTANCE.md`、`archive/acceptance/P3_2_ACCEPTANCE.md`、`archive/acceptance/P3_3B2B3_ACCEPTANCE.md`、`./archive/acceptance/P3_3B2B2_ACCEPTANCE.md`、`archive/acceptance/P3_3B2B1_ACCEPTANCE.md`、`archive/acceptance/P3_3B2A_ACCEPTANCE.md`、`archive/acceptance/P3_3B1_ACCEPTANCE.md`、`archive/acceptance/P3_0D_ACCEPTANCE.md`、`archive/acceptance/P3_0C_ACCEPTANCE.md`、`P3_0_ACCEPTANCE.md`。**P6-4 循环盘点详情/读数 + P6-5 仓库/商品库存详情已合并 master `ab5fa4b3`（merge parents `e1fa431c` + `e178b861`）：子批 L2 + 两轮评审通过，组级 L3 R1 @ `d8c9890d` 未通过（2 条测试侧失败、产品零改动），测试修复 `73f5946a` 后新候选 r2 重做完整 L3；最终 36/14/20/5，无迁移/写链/权限扩展。**
> 本文件是产品入口，不替代专项规格；冲突按 `docs/README.md` 权威顺序。代码完成、构建通过、设备/生产验收必须分开记录。

## 1. 定位

仓库与开发共同评审的入口为[多货主进出仓方案审定稿](MULTI_OWNER_WORKFLOW_PROPOSAL.md)，包括已确认的现场规则、待决定的推荐做法、分批实施顺序和验收例。

**茂智云仓 · 腈纶仓储管理系统**：大宗腈纶仓储的 Web 主系统，覆盖入库、库存、出库、盘点、主数据、条码目录、报表、审计、备份恢复。PDA 与微信小程序是**功能对等的两个作业端**：都能查库存、看入库/出库单、扫码或选件重桶、回传 Web；Web 是唯一确认库存点。差异只在设备、网络、扫码方式和屏幕：PDA 是 M71 小屏、实体扫码、可离线；小程序是手机、相机扫码、在线、大屏适合件重桶。

- 多仓、单用户内的多货主；多货主不是多租户。
- 货主 = 来货方；客户 = 收货方。
- 包数参与库存、不参与计费；吨位参与库存，未来参与计费。
- 不做生产连接、历史单据迁移、旧系统未完成单据承接。

## 2. 角色

| 角色 | 职责 | 状态 |
|---|---|---|
| 管理员 | 主数据、确认、撤销、更正、账期、报表、配置、账号管理 | 已实现（041 已合并 master，merge `e8061a8`） |
| 仓管员 | 建单、扫码/清点、确认入库/发货、盘点；不能撤销/更正/改主数据/关账/账号管理 | 已实现（同上；API 403 + 页面入口隐藏） |
| 当前代码 | `owner.role ∈ {admin,operator}`，存量账号回填 admin；登录/鉴权返回角色 | 已实现（041 已合并 master） |

原则：仓管员可确认；撤销、更正、改主数据、改账期只管理员。不做复杂 RBAC、多级审批。规格见 `MULTI_USER_SPEC.md`。

## 3. 端能力

| 端 | 现在 | 目标 |
|---|---|---|
| Web | 所有业务、唯一库存确认 | 保持 |
| PDA | 扫码记录/离线补传基础；未实现完整作业、件重桶、库存/入库/我的 | M71 小屏：查库存、入/出库单、扫码/选件重桶、离线作业、联网自动上传；功能不因小屏缩水 |
| 小程序 | 3 页只读查询 | 手机：相机扫码、查库存、入/出库单、选件重桶、商品/包装查询、回传 Web；在线实时 |
| 打印 | 按钮占位 | 后续接积木报表 |

## 4. 业务闭环

1. 入库：建单待确认 → 核对/确认入账 → 库存/流水/审计；可撤销、作废、数量更正、日期更正。
2. 出库：计划 → PDA/小程序扫码或选件重桶（只提交作业结果/预填）→ Web 按人工实发确认 → 扣库存；支持分批、短关、完成、撤销、更正。两端都能扫码、都能选件重桶，不按设备固定分工。
3. 库存：库存格、流水、来源、调整、库龄；**业务日期截止库存查询/导出与待确认清单（P3-0a/b，已合并 master）**；**会计期间月度关账/重开与关账版本快照（P3-0d，已按授权合并 master：merge `4bf50e0`）**；循环盘点列表/日程已实现并合并（P6-3），详情/读数 P6-4 已实现（L2 + 两轮评审通过，组级 L3 候选冻结，未合并）；仓库/商品库存详情 P6-5 已实现（同上）。
4. 纠错：原单不覆盖；撤销/更正追加反向/差额流水；日期更正独立；撤销/更正默认记原业务日、可改选（P3-0c），as-of 随新日期重算。
5. 主数据、条码目录、报表、审计/备份恢复按现有规格。

## 5. 状态矩阵

| 模块 | 现在 | 目标/缺口 | 状态 |
|---|---|---|---|
| 入库 | 建单/确认/撤销/作废/更正；自定义字段（含按值筛选/导出列） | 粗位置、包装特征、待确认提醒；**P8 列表/表单/详情最终态** | 主体已实现；自定义字段随 P2-4/P2-5 合并；角色守卫随 041；**粗位置/包装特征经 P3-0e 规格定为库存行信息字段（入库单不加行字段），已实现并合并 master `26503937`（FL-09 例外；049 已应用预览、指纹未变）**；**P8 入出库页面 v3 requirements 通过（2026-12-09），实现未开始（见 §7）** |
| 出库 | 计划/扫码/清点/分批/短关/更正/预填 | 预占、PDA+小程序端侧作业（功能对等）、拣货任务、打印；**P8 列表/表单/详情最终态** | 主体已实现；端侧作业另立批；**P8 入出库页面 v3 requirements 通过（2026-12-09），实现未开始（见 §7）** |
| 库存 | 当前库存/流水/调整/库龄；业务日期截止库存查询/导出、待确认清单、负数标记（P3-0a/b，已合并 master）；撤销/更正业务日期默认原业务日、可改选（P3-0c，已合并 master）；会计期间月度关账/重开、关账版本快照、关账月写入拦截（P3-0d，已按授权合并 master） | 循环盘点；关账通知/导出/打印；**P6-4 详情/读数、P6-5 仓库/商品详情已实现（`f0b58f7e`，L2 + 两轮评审通过，组级 L3 候选冻结，未合并）** | P3-0a/b 已合并 master（merge `8eee934`）；P3-0c 已合并 master（merge `b1e95db`）；P3-0d 已按授权合并 master（merge `4bf50e0`，代码 HEAD `c8cf3f8`；t4 pass、L3 见 `archive/acceptance/P3_0D_ACCEPTANCE.md`）；**P6-1 三页已按 FL-05/FL-19 例外合并 master `86846e87`（34 path/20 侧栏/5 报表，无迁移）；P6-4/P6-5 已实现、L2 + 两轮评审通过、P6 组级候选冻结（最终 36/14/20/5；未合并/未 push）** |
| 盘点 | 全仓/选商品盘点，锁仓 | 循环抽盘，不锁全仓 | **P3-0e 规格已出（`P3_0E_SPEC.md` §6）：独立 `cycle_counts`、cell/桶键级暂停、聚合层或件重桶层（一张单只盘一层）、与全仓盘点互斥；已实现并合并 master `26503937`（FL-09 例外；049 已应用预览、指纹未变）。P6-3 列表/日程已合并 master `7c16e0f9`；P6-4 详情/读数规格已出、待实现** |
| 主数据 | 商品/货主/客户/仓库/批次 | 包装颜色/包带/标签颜色、客户多地址 | 部分 |
| 退货/调拨 | 只有类型占位 | 退货入库、仓库间调拨 | 未做 |
| 仓库并库 | 无 | 只并账、不改老单据 | 未做 |
| 异常包 | 无 | 数量台账：几包/原因/日期 | **P3-0e 规格已出（`P3_0E_SPEC.md` §4，迁移 049 `exception_packages`）；已实现并合并 master `26503937`（FL-09 例外；049 已应用预览、指纹未变）。P6-2 台账重做已实现（2026-12-08，T2 `923cf0b2` 含迁移 057 规格快照、T3 `90cb3710` Web），L2 评审通过、L3 @ `90cb3710` 通过；057 未应用预览；未合并/未 push** |
| 账号权限 | 管理员/仓管员双角色、账号管理、路由级 403 守卫、页面入口隐藏（041） | 复杂 RBAC/组织权限（明确不做） | 已实现（041 已合并 master，merge `e8061a8`；L3 R13 完整单测 825/825、主套件 398+1（FL-13 开放）、目录 20/20，R14（`d38d780`）主 399/目录 20；验收 `archive/acceptance/MULTI_USER_ACCEPTANCE.md`） |
| 打印 | 占位 | 列表上方悬停下拉模板，接积木报表 | 未做 |
| 对账单 | 仓内已有月度报表；**P5-2 规格完成，待实现** | 每月为每个货主生成一份业务月对账单：已确认入库/出库事实、原版/更正版、快照重印；正式格式由积木报表生成 | **P5-2 将交付对账文档/版本/快照重印（`/statements`，报表分析组独立第 7 入口，不并入 P9 六张报表）；B9 正式样张与计费后置** |
| 计费 | 只有单据类型预留 | 吨位、集装箱/平板车，后置 | 未做 |
| 测试预检 | L0/L1/L2/L3 已合并 | 保持 | 已实现 |

## 6. 已确认决策

### 6.1 已生效（已实现或已写入规格）

- 入库不扫码；按包/吨或按件重二选一；不用统一件重反推。
- 出库扫码/选件重桶只预填/形成作业结果；唯一实发是 Web 人工逐行/逐桶录入并确认；结束扫码或提交选择不等于出库。
- PDA 与小程序功能对等：都能查库存、看入库/出库单、扫码或选件重桶、回传 Web；PDA 可离线、实体扫码、小屏；小程序在线、相机扫码、大屏；两端都不确认/不扣库存。
- 库存只经 Web 确认链路、调整、撤销/更正、盘点回写改变；负库存禁止。
- 扫码 UUID/正文不可变；重试保留原 UUID/正文。
- 多货主：单据/库存/流水必须有货主；界面零“供应商”。
- 批次/等级纳入首版；P2 做批次主数据；**P3-3a（042）已把批次/等级/计量模式/具体件重落到入库行/出库行**：层级 = 商品/型号 → 批号 → 等级，批次可选、**等级依附批次（无批号=无等级）**，不参与库存聚合（桶层属 P3-3b）。
- 打印模板按货主；B9 接积木报表；有打印记录/补打/别名。
- 测试预检 L0/L1/L2/L3；合并前完整 test+E2E 各一次。
- **设计理念审计（2026-12-09 生效）**：每个 P 组/发布单元在组级 L3 前对照参考图与实现页做设计理念审计；参考图非像素标准；按 `aligned` / `acceptable deviation` / `principle gap` 三类判定；只有 principle gap 阻断 L3/合并；禁止为“像参考图”引入新 UI 库/字体、改设计系统或像素级返工。P7 已合并页面在 P9 L3/Web 全页面验收前补审；P9/P10 及后续组适用。详见 `AGENTS.md`、`TEAM_TEST_GOVERNANCE` §18、`DECISION_LOG` DA-1…DA-10。

### 6.2 最新确认、待实施

**首版 Web 范围包含出库作业清单。** 042 合并并将本规格纳入 master 后，首个 Web 功能批 P4-1 交付清单和共用 API。仓库发来标签照片时，Web 操作员可在本单商品行输入条码或登记具体件重，指定任意已登记包、移除、替换、保存并重新打开。**P4-1 已完成并已按用户批准合并 master（2026-12-02，merge `ee6480f`；代码 HEAD `d8336b1`；origin/master 同步）**：043 作业会话/作业项/作业事件、三端共用 API、Web「本次作业清单」区块、撤回/替换痕迹与零库存；P4-2 由 PDA 和小程序接入同一清单。随后进入 P3-3b 件重桶库存，使用库存前补 A。只有 Web 人工确认的实发才记库存。详见 [Web 出库作业](WEB_UX_SPEC.md) §7.1、[P4-1 验收]() 与 [实施批次表](IMPLEMENTATION_PLAN.md)。

| 决策 | 说明 |
|---|---|
| 库存截止/导出 | 按业务日期；选截止日 23:59:59.999；列待确认单；负数标出；导出必须带截止日期。**P3-0a/b 已实现截止库存查询/导出（含 XLSX/CSV 与待确认清单），默认报表口径不变；P6-1 把原抽屉独立为 `/stock/as-of` 页面（含 URL/分页/仓库汇总），仍只读、不写库存、不改报表默认口径** |
| 关账/重述 | 月度对账后关账；跨期更正默认当前月；改已关账月需显式重述。**P3-0d 已按授权合并 master（merge `4bf50e0`，代码 HEAD `c8cf3f8`）：关账生成按仓/货主/商品包吨的版本快照；重开需原因+二次确认并保留历史版本；关账后新增/撤销/更正/建单/改日期一律 409**。**P5-2 规格（待实现）：待确认分类改为 `unposted`（待确认入库/活动趟/待归行/未关闭会话，阻断）与 `carryover`（余量待提，只提示），见 `P3_0D_SPEC` §3/§4/§8** |
| 撤销/更正日期 | 默认原业务日期；可选当前月；只是日期错走日期更正。**P3-0c 已实现并合并 master（merge `b1e95db`）：缺省=该单全部库存流水最晚业务日，可改选非未来日期，as-of 随新日期重算** |
| 循环盘点 | 按周期抽盘，不锁全仓。**P3-0e 规格已出**（`P3_0E_SPEC.md` §6）：独立循环盘点单、只暂停抽中的库存格/桶键、周/月/季+区域/指定商品/随机比例、**聚合层包/吨或件重桶层完整桶键件数（一张单只盘一层）**、差异只写差异行（桶层聚合零变化）；已实现并合并 master `26503937`（FL-09 例外；049 已应用预览、指纹未变） |
| 仓库并库 | 商桥并A：库存/报表算A；老单据保留原字样并标“已并入A”；商桥停用；不改历史 |
| 退货/调拨 | 都做；退货关联原单，调拨两边记录 |
| 异常包 | 只记数量：几包/原因/日期；不扫码、不绑定具体包、不拦出库。**P3-0e 规格已出**（`P3_0E_SPEC.md` §4）：纯台账、不写库存/流水、作废留痕；已实现并合并 master `26503937`（FL-09 例外；049 已应用预览、指纹未变）。**P6-2 台账重做已实现（2026-12-08，`P3_0E_SPEC` §15）：tabs/三快捷+高级/chips、有效包数、7 列+次行+行展开、admin 更多→作废、登记抽屉、历史名/规格用 `productNameSnapshot`/`productModelSnapshot`（迁移 057）、关键词转义、作废审计 before 完整原行；仍 34 path/20 侧栏/5 报表、零库存副作用；L3 @ `90cb3710` 通过，057 未应用预览，未合并/未 push** |
| 包装颜色 | 商品资料加包装颜色/包带颜色/标签颜色/备注；选填；小程序可搜；不拆库存 |
| 粗位置 | 只记大概区域+包装特征；不建库位档案；选填、可后补。**P3-0e 规格已出**（`P3_0E_SPEC.md` §5）：落在库存行（聚合层+实桶）信息字段、不进库存键、入库单不加字段；已实现并合并 master `26503937`（FL-09 例外；049 已应用预览、指纹未变） |
| 出库预占 | 建计划先占库存；显示可用/已占；撤单/发完释放 |
| 账号 | 管理员+仓管员；仓管员可确认；撤销/更正/主数据/账期只管理员。**041 已按用户授权合并 master（merge `e8061a8`）**：双角色、账号管理 API/页签、路由 403 守卫、页面入口隐藏 |
| 业务月对账 | 每个业务月、每个货主一份月单，只取该月已确认入库/出库事实；跨月余量留原单；v1 原版不可变、可重印，vN 更正版列差额；**P5-2 已实现（产品 `bfd5e1b2`）、L3 R3 通过（`c53d3057`：单测 993/993、主 456/456、目录 20/20）、FL-17/18 已关闭、已合并 master `47a837a7` 并 push、054 已应用预览**；内部硬关账只阻断 `unposted`，余量待提只提示；`/statements` 为报表分析组独立第 7 入口，不并入 P9 六报表（`P5_2_SPEC` §5–§9；`DECISION_LOG` P52-1…15；`P5_2_ACCEPTANCE`） |
| 报表分析六页 | **P9 已实现并合并 master（2026-12-10，候选合并 `acaf7d96`）**，T6/T7/T8 与 T13–T18 评审通过：出入库明细、收发存汇总（`groupBy`）、库存流水（复用 `/web/stock/journal`）、库存库龄、周转率（压缩）、盘点差异（准确率）；月度改隐藏重定向、退役隐藏 `/stock/journal` 页面路由；**实测 38 path/14 hideInMenu/22 侧栏/7 报表**；无页内 tabs/报表中心/收藏页/批次页，**无迁移**（114/最新 057），不改库存/对账写链/权限；`/statements` 独立保留（`P9_ACCEPTANCE`；`REPORTS_PAGE_SPEC` §0；`DECISION_LOG` P9R-1…P9R-14） |
| 列表默认视图 | **P10 requirements 通过（2026-12-10，实现未开始）**：每用户/每页面最多一个**显式默认视图**（必须是已保存视图，效果等同手动选中），`URL 显式业务筛选 > 默认视图 > 内置全部`；默认在**首次查询前**应用且不改写 URL，顶部常显“默认视图：xxx × / 查看全部”；菜单（双外壳）内置项改名「全部」、默认 `★`+「默认」、新增重命名/设为默认/取消默认；停用仓库/货主忽略条件并中文提示，无法识别回落全部且不自动覆盖；本地 key `b6b-list-default-view:${identity}:${kind}:v1`（不改 views key）。**覆盖 10 页**（入/出库、操作记录、库存查询、6 报表）；**Web-only、无 API/契约/迁移/权限/写链**，保持 **38/14/22/7**；不是逐字段默认、不是静默记忆上次、不是组织级/跨设备默认（Q2 继续生效）。详见 `LIST_DEFAULT_VIEW_SPEC`、`WEB_UX_SPEC` §14.15、`PAGE_REDESIGN_SPEC`「列表默认视图（P10）」、`DECISION_LOG` P10-1…P10-14、`TEAM_TEST_GOVERNANCE` §20 |
| 端能力 | PDA 与小程序功能对等：查库存、看入库/出库单、扫码/选件重桶、回传 Web；PDA 是 M71 小屏/实体扫码/可离线，小程序是手机/相机/在线/大屏；都不确认库存；详见 `DEVICE_ENDPOINT_SPEC.md` |
| 打印交互 | 列表上方按钮；悬停展开模板；点模板直接打印；不做第二层弹窗 |
| 不做 | 收货差异（现场已核对）；送货签收（只管仓）；**计费/单价/费用后置**；货主对账单本身由 P5-2 做，不等同计费 |

### 6.3 与现有规格冲突（以最新意图为准，待修规格）

| 冲突 | 现有规格 | 最新意图 |
|---|---|---|
| 多用户 | `AGENTS.md`/`DOMAIN_RULES` 单用户 | **已解决（2026-12-01/02 基础多用户 041）：`MULTI_USER_SPEC.md` 生效、`AGENTS.md` 单用户约束改为 admin/operator 双角色；仍不做多租户/复杂 RBAC/审批** |
| 通道互斥 | `MULTI_OWNER_SPEC` 纸单/PDA 互斥、小程序只辅助纸单 | **已由 `DEVICE_ENDPOINT_SPEC.md`（2026-12-01 生效）取代**：没有扫码纸单；PDA/小程序功能对等，都能扫码/选件重桶；旧规格待修，历史保留 |
| 端侧设备 | 旧规格按纸单/PDA 通道划分，小程序只辅助纸单 | 两端功能对等；差异仅是 M71 小屏/实体扫码/离线 vs 手机相机/在线/大屏；见 `DEVICE_ENDPOINT_SPEC.md` |
| 打印交互 | `PRINT_SPEC` 360px 点击面板 | 列表上方按钮，悬停下拉模板 |
| 报表归期 | `DOMAIN_RULES` 默认按入账日 | 新增“库存截止”按业务日期；**P3-0a/b 已实现为独立截止库存接口/抽屉，默认报表归期不变**；是否改默认报表另定，不静默改旧口径 |

> 这些是产品意图，不代表代码已改。P2-5 已收口并合并（2026-12-01，merge `d9a031f`）；未写入 `DECISION_LOG` 与专项规格的意图在写规格前冲突必须停下确认。

## 7. 路线图

**产品状态（2026-12-02）：首版业务需求定稿，专项规格分批收口。** 已完成/进行中的批次按「已合并 master」「分支收口未合并」分开记录；收口只表示代码/验收完成，不等于可合并或生产验收。

**当前**
- **P10 LIST-DEFAULT-VIEW：requirements 门禁通过（2026-12-10），实现未开始**——基线 `master 6ade9c3b`（P9 已合并），工作区 `.local/p10-work` / 分支 `codex/p10-list-default-view`；只改文档，未写产品代码/测试/迁移。覆盖 10 页（`/inbound`、`/outbound`、`/audit`、`/stock/query`、6 张报表），每用户/每页最多一个显式默认视图、URL 优先、首次查询前应用、顶部常显可清除、失效回落、本地 key，保持 **38/14/22/7**、**无 API/迁移/权限/写链**。下一批按 P10 子批（公共能力 → 逐页接入 → 测试/设计审计 → 组级 L3）；P11 资料与配置在其后。详见 `LIST_DEFAULT_VIEW_SPEC`、`DECISION_LOG` P10-1…P10-14、`IMPLEMENTATION_PLAN`「P10」。
- P2-4 自定义字段值/动态表单：**已合并 master**（merge `891cf36`，代码 HEAD `76ea66a`、收尾 `793e936`）；L3 完整 test/E2E 证据见 `archive/acceptance/P2_4_ACCEPTANCE.md` §4。
- P2-5 索引/可搜索/回填/字段值导出：**已合并 master**（merge `d9a031f`，代码 HEAD `6e2d679`、收尾 `7add1f0`、origin/master 同步）；L3 完整 test **782/782**、完整 E2E 主 **387** + 目录 **20**，证据见 `archive/acceptance/P2_5_ACCEPTANCE.md` §4。
- **P3-0a/b 流水业务日期 + 截止库存查询/导出 + 待确认清单：已按用户授权合并 master**（merge `8eee934`（parents `d76cc12` + `614b2b2`），代码 HEAD `614b2b2`，origin/master 同步 `8eee934`；合并后收尾在 `codex/p3-0-closeout`（仅 docs/.dsh）；分支 `codex/inventory-asof` 提交 `ccc7f61`→`722c249`→`7e54b49`→`a5071e3`→`614b2b2`；039 迁移、`effective_date` 写入/回填、日期更正同步、`GET /stock/as-of` 与 XLSX/CSV 导出、库存页「截止日查询」抽屉；t4 评审 **verdict=pass**；L3 完整 test **791/791**、完整 E2E（R10）主套件 **391** + 目录套件 **20** 全绿、exit 0、无 retry；前两次各 390+1 failed 见 `E2E_FLAKE_LEDGER` FL-10/FL-11，**FL-11 仍 OPEN，L3 通过 ≠ FL-11 解决**；验收见 `archive/acceptance/P3_0_ACCEPTANCE.md`）。
- **基础多用户 041：已按用户授权以 `--no-ff` 合并 master：merge `e8061a8`（parents `88451d9` + `d7c6b3b`），代码 HEAD `d7c6b3b`，origin/master 同步 `e8061a8`；合并后收尾在 `codex/multi-user-closeout`（仅 docs/.dsh）**（分支 `codex/multi-user-basic`，起点 `master@88451d9`，代码 HEAD `d7c6b3b`；t1 `066bc31` 角色/账号管理 API/登录角色 → t2 `79da52f` 路由级角色守卫 → t3 `d9c9a2a` Web 账号页签与入口隐藏 → t5 收口；t4 评审 **verdict=pass**；L3 R13 完整单测 825/825、主套件 398+1（FL-13 开放）、目录 20/20，R14（`d38d780`，代码同 `d9c9a2a`）主套件 399/399、目录 20/20；验收 `archive/acceptance/MULTI_USER_ACCEPTANCE.md`）。范围：`owner.role`/`disabled_at`、存量回填 admin、管理员账号管理、仓管员受限写操作、页面隐藏；不做多租户/复杂 RBAC/审批。
- **P3-3a 单据行批次/等级/计量模式/具体件重（042）：已按用户授权以 `--no-ff` 合并 master**（merge `3ace2b1`（parents `2346e2d` + `2187fd0`）；代码 `8c8a049`（t9 修 T7-1/2/3）+ 收口 docs `c9ce9fb`/`2187fd0`；docs merge `679b014`（`3ace2b1` + `fb2a809`），origin/master 同步 `679b014`；收尾 `codex/p3-3a-closeout`，仅 docs/.dsh。分支 `codex/p3-3a-line-batch-grade`：t1 `d51842d` 042/契约/API/测试 → t2 `985104b` Web 行编辑/详情 → t5 `42addb8` E2E/映射/等级候选/截图 → t4 `d74196c`/`d0345cf`/`b20f029`（B 四类异常、换商品 422、文案）→ 等级依附批次修正 `591b553` → t9 `8c8a049`；t7/t10 复审 **verdict=pass**；**L3 在 `c9ce9fb` 一次通过：单测 838/838、E2E 主 402/402、目录 20/20，exit 0/flaky 0**）。**层级 = 商品/型号 → 批号 → 等级；批次可空=未分批，等级依附批次（无批号=无等级）；件重允许无批次、具体件重逐项。** B 收口：批次不存在/行商品不能唯一定位/批次与行商品不符/批次与单头货主不符四类异常在入库/出库两表分别计数为 0（`verify-line-batch-grade.sql` §10 含逐行清单），异常不得用清 NULL 掩盖；编辑不可改单头货主与完整明细换商品（422），删行/改数量仍 409，保留旧批次不重验归属、失败整笔回滚；软删商品 HTTP 409 `MASTER_DATA_INACTIVE`、函数层 422 `LINE_PRODUCT_NOT_UNIQUE`（两层分记）。**A（product_id + 复合 FK + 行商品/单头货主一致 + 有批次行 product_id 非空）是 P3-3b 前置（完成时点=P3-3b 使用件重库存前），不在 042**。**预览：042 已应用；库存指纹 127 行/4637 包/1393.1562 吨未变**；验收与 L3 证据见 `archive/acceptance/P3_3A_ACCEPTANCE.md`；**FL-13 保持 OPEN**（本批未修复）。
- **P4-1 Web 作业清单与三端共用 API：已按用户批准以 `--no-ff` 合并 master（2026-12-02，merge `ee6480f`（parents `c08029a` + `d8336b1`）；代码 HEAD `d8336b1`；origin/master 同步；合并后收尾 `codex/p4-1-closeout`，仅 docs/.dsh）**：043 作业会话/作业项/作业事件、7 条共用 API、Web「本次作业清单」区块（加入/移除/换包/整单保存/重开核对/变更痕迹）、撤回/替换复用 `scan_facts` 痕迹、重传不复活；所有写零库存/流水/发货记录，发货后只读。t3 独立评审 **pass**，t4 修 F1–F3；**L3 `274a460`：单测 842/842、E2E 主 406/407（FL-09 环境例外，保持 OPEN）、目录 20/20**。**预览 043 已应用，库存指纹 127 行/4637 包/1393.1562 吨未变**。**F4（历史作业次查看/汇总、跨作业次唯一）转 P4-2 待定。** 验收 [P4_1_ACCEPTANCE.md](./archive/acceptance/P4_1_ACCEPTANCE.md) §5/§7。
- **P3-3b1 入库建桶 + Web 看桶：已完成并已按用户批准以 `--no-ff` 合并 master（merge `ab364b4`，parents `ede5192` + `1df3ed0`；origin/master 同步；代码/测试 `2f5ed73`；合并后收尾 `codex/p3-3b1-closeout` 仅 docs/.dsh；验收 [P3_3B1_ACCEPTANCE.md](./archive/acceptance/P3_3B1_ACCEPTANCE.md)）**：044 注册/应用、045 桶层结构；入库按件重写 `stock_buckets`（同克重合并、无批号/无等级、只写实桶、桶行聚合 delta=0）；`GET /stock/buckets`、库存列表 `bucketSubtotal`、as-of/040 快照/来源/旧 `/stock`/基线/停用守卫含实桶；Web 库存页聚合/件重桶分层与只读桶列表；movements/peek/最近变动带层与件数/克重；报表/工作台显示「仅聚合层」提示（并入桶延 P3-3b2）；含桶盘点 422、含桶撤销/更正 409。t11 复审 pass；**L3 完整单测 849/849、E2E 主 409/409 + 目录 20/20（exit 0/flaky 0）**。**出库扣桶、桶级盘点、报表并入桶、切换工具、`StockBalance` 与「全部层」合并视图仍归 P3-3b2/P3-2**；不得写成「件重库存可用」。
- **P3-3b2a 出库扣桶：已完成并已按用户批准以 `--no-ff` 合并 master（merge `b167f12`，parents `ba4e510` + `19a4ad7`；origin/master 同步；代码/L3 `ac1a242`；合并后收尾 `codex/p3-3b2a-closeout` 仅 docs/.dsh；验收 [P3_3B2A_ACCEPTANCE.md](./archive/acceptance/P3_3B2A_ACCEPTANCE.md)）**：分支 `codex/p3-3b2a-outbound-bucket`（起点 `master@ba4e510`）；短规格 [P3_3B2A_SPEC.md](P3_3B2A_SPEC.md) + 迁移 **046** `document_correction_bucket_lines`；Web 按件重行选具体桶实发、服务端按桶扣减并写桶层流水、发货记录/差异、出库撤销/更正回原桶键、按桶可用量；t4 needs_revision → t6 修 F1–F6 → t7 pass；t5 补 O1/O2。**L3 完整单测 866/866、E2E 主 413/413 + 目录 20/20（exit 0/flaky 0）**；046 已应用预览、指纹不变。**不得写成「件重库存可用」**；入库件重单撤销/更正仍 409 延期；FL-14 保持 OPEN、FL-15 已关闭。P3-3b2b 后续做桶级盘点/报表并入/切换/全层视图。
- **P3-3b2b-1 桶级盘点与桶级调整：已完成并已按用户批准以 `--no-ff` 合并 master（merge `1f9e578`，parents `6c16f8e` + `af93034`；origin/master 同步 `1f9e578`；代码/L3 `36e6c28`；合并后收尾 `codex/p3-3b2b1-closeout` 仅 docs/.dsh；验收 [P3_3B2B1_ACCEPTANCE.md](./archive/acceptance/P3_3B2B1_ACCEPTANCE.md)）**：分支 `codex/p3-3b2b1-bucket-stocktake`（起点 `master@6c16f8e`）；短规格 [P3_3B2B1_SPEC.md](P3_3B2B1_SPEC.md) + 迁移 **047**。`stocktakes.inventory_layer` 分层；桶层按完整桶键逐桶盘件数（明盘）、同仓锁仓、差异预览/回写/作废，只改 `stock_buckets.pieces` + bucket 流水（聚合零变化）；桶级调整只调已有实桶件数（货主定位/原因/`expectedPieces`，不跨货主/不新建桶键）；Web 盘点页桶层 + 库存页桶调整入口。t4/t7/t9 findings 已修，t11 复审 pass；**L3 完整单测 873/873、E2E 主 416/416 + 目录 20/20（exit 0/flaky 0）**；047 已应用预览、指纹不变。**不做**：报表/工作台并入桶、全层视图、切换、桶层盲盘/发现行/导出、入库件重撤销/更正；「只看差异/只看未盘」延期（P3B2B1-9）。P2-6 顺延 048。
- **P3-3b2b-2 报表并入实桶 + 全部层合并视图 + 只读 StockBalance：已完成并已按用户批准以 `--no-ff` 合并 master（merge `510a358`，parents `ad9702a` + `76dfb6d`，origin/master 同步 `510a358`；合并后收尾 `codex/p3-3b2b2-closeout` 仅 docs/.dsh）**：四类报表/工作台/看板按层链重放后合计（聚合 + 实桶，影子不计），明细新增「库存层」，周转/库龄逐层计算，锚点写回合并行；库存页默认 `layer=all` 全部层合并视图（含桶-only 仓品）并保留聚合层/件重桶层视图，删除「仅聚合层」提示；库存导出 `layer=all` 列名标「合计」；无迁移（P2-6 仍 048）；L3 完整单测 **883/883**、E2E **主 419/419 + 目录 20/20**（exit 0/flaky 0）；验收 [P3_3B2B2_ACCEPTANCE.md](./archive/acceptance/P3_3B2B2_ACCEPTANCE.md)；切换工具/入库件重撤销仍待后续。
- **P3-3b2b-3 聚合库存切桶（切换工具）：已完成并已按用户批准以 `--no-ff` 合并 master（merge `b0bd793`，parents `4719a19e` + `b7216d5`，origin/master 同步；代码/L3 `ea2822c1`；合并后收尾 `codex/p3-3b2b3-closeout` 仅 docs/.dsh；验收 [P3_3B2B3_ACCEPTANCE.md](archive/acceptance/P3_3B2B3_ACCEPTANCE.md)）**：维护页「库存切换」页签（admin）；只处理 live 聚合 cell（del=0），可重建（仅纯聚合 cell）/逐桶实盘候选，影子 run（`is_shadow=1`）不写流水不改聚合，提升写同一 `stock.bucket_switch` 成对流水（净额 0）、聚合置 0、影子转正/并入并保留 0 件，abort/`superseded` 接管链零删除；影子期聚合层写入 409 守卫；审计含 cell/expected/水位/影子键件数。**无迁移**（P2-6 仍 048）；L3 完整单测 **892/892**、E2E **主 423/423 + 目录 20/20**（exit 0/flaky 0）。**不做**实盘差异自动入账（先走聚合层盘点）、入库件重撤销/更正（b2c）、日常口径改动。
- **P3-3b2c 入库件重单撤销/更正：已完成并已按用户批准以 FL-11 例外以 `--no-ff` 合并 master（merge `7bba0e1b`，parents `29e1346c` + `34821131`，origin/master 同步；代码/L3 `3ffa048c`；合并后收尾 `codex/p3-3b2c-closeout` 仅 docs/.dsh；验收 [P3_3B2C_ACCEPTANCE.md](archive/acceptance/P3_3B2C_ACCEPTANCE.md)）**：分支 `codex/p3-3b2c-inbound-bucket-reversal`（起点 `master@29e1346c`）；已确认入库件重单可整单撤销（按完整原桶键回补、有效净额、聚合零变化、净额零仍可撤销）与数量更正（只改原桶键件数，换桶/改具体件重 422 撤销重录）；桶流水/证据/审计/幂等/归属日/关停守卫沿用；Web 复用更正/撤销抽屉与详情，无新路由/侧栏/权限点；**无迁移（048 仍 P2-6）**。t4 独立评审 **pass**；L3 代码 `3ffa048c`：完整单测 **901/901**、E2E **主 425/426**（唯一失败为既有 FL-11 `reports-charts:56` turnover，隔离 repeat5 10/10 未复现，**以 FL-11 例外合并、FL-11 保持 OPEN**）、**目录 20/20**（即 L3 901/425+20）。预览库仍 047 applied、指纹 126 live/4637/1393.1562、journal 846、bucket 0 不变。
- **P2-6 商品/批次 Excel 导入：已按用户批准的 FL-13 例外以 `--no-ff` 合并 master（2026-12-04，merge `c905df6e`，parents `1345725d` + `24e72236`，origin/master 同步；分支 `codex/p2-6-master-import`，迁移 048；代码/L3 `da0d3c77`/HEAD `e39b553a`；合并后收尾 `codex/p2-6-closeout` 仅 docs/.dsh）**：模板 → 预览 → 确认两步式，只建商品/批次主数据、不建单据/不动库存；Web 商品页签/批次子视图内导入，不新增路由；t4 needs_revision → t6 修复 → t7 pass；**L3 单测 912/912、E2E 主 430/431（既有 FL-13 OPEN，隔离 5/5 未复现）+ 目录 20/20；FL-13 例外 ≠ 关闭（FL-11/13/14 OPEN）**；048 已应用预览、指纹 127/4637/1393.1562 不变；验收 [P2_6_ACCEPTANCE.md](./archive/acceptance/P2_6_ACCEPTANCE.md)。**P2 收尾批完成；下一批 P3-0e/P3-1/P3-2**。

**下一阶段：P3-0 库存真实性（历史路线段落；当前批次 = P6-4+P6-5 合并发布单元，已实现/评审通过；组级 L3 R1 未通过、测试侧已修并在新候选 r2 重做，见 §7「当前」）**
1. P3-0a 流水加业务日期（确认/撤销/更正/调整/盘点）——**已合并 master**（merge `8eee934`）。
2. P3-0b 截止库存查询/导出、待确认清单、负数标记——**已合并 master**（同一 merge）。
3. P3-0c 撤销/更正“记到哪天”、日期更正统一策略（含出库更正后继续发货的归属日边界 F1）——**已实现并合并 master（merge `b1e95db`，代码 HEAD `3b657db`）；验收见 `archive/acceptance/P3_0C_ACCEPTANCE.md`**。
4. P3-0d 月度关账/快照/重述——**已按用户授权合并 master**（merge `4bf50e0`，parents `c1d5a6e` + `c8cf3f8`；代码 HEAD `c8cf3f8`，origin/master 同步；t4 评审 **verdict=pass**；L3 完整 test **816/816**、完整 E2E 主 **397** + 目录 **20**、flaky 0；验收见 `archive/acceptance/P3_0D_ACCEPTANCE.md`；合并后收尾在 `codex/p3-0d-closeout`，仅 docs/.dsh）。
5. P3-0e 异常包台账、粗位置/包装特征、循环盘点（待确认工作台为建议）——**规格已出（`P3_0E_SPEC.md`，迁移 049）；API/Web 已实现并合并 master `26503937`（FL-09 例外；049 已应用预览，指纹 127/4637/1393.1562 未变）；未写样本库**。
- **P3-2 完整 StockBalance + 删除 `stock` 兼容视图：已按用户批准以 `--no-ff` 合并 master（2026-12-05，merge `1704078a`，parents `037a3ddd` + `ce1460c1`；代码/L3 `32bc152a`；origin/master 同步；合并后收尾 `codex/p3-2-closeout` 仅 docs/.dsh；验收 [P3_2_ACCEPTANCE.md](./archive/acceptance/P3_2_ACCEPTANCE.md)）**：051 注册并**已应用预览**，`stock` 视图删除；完整只读 `StockBalance`（聚合/桶/合计/可用量、`cellBalances(at)`、owner 待发）与 `stockReadTable` 解析；库存页/导出、报表、盘点、旧 `/stock`、选桶候选、主数据/证据/备份切换；`stock_legacy` 只读归档。**L3 `32bc152a`：完整单测 936/936、E2E 主 436/436 + 目录 20/20（exit 0/flaky 0）**；预览指纹 `stock_aggregate` 126 行/4637 包/1393.1562 吨、legacy 1、journal 846、bucket 0。**P3 阶段完成；下一批 P5-0**。

- **P5-0 实账一致性：已完成并合并 master（2026-12-05，分支 `codex/p5-0-ledger-consistency`，起点 `master@23b9b61a`；最终代码 `8e5903c5`，L3 测试修复 `72dd0233`；已按 FL-13 例外合并 master **`c76e15f0`**；验收 [P5_0_ACCEPTANCE.md](./archive/acceptance/P5_0_ACCEPTANCE.md)）**：052 增发货行 `line_disposition/not_shipped_reason`（历史行=shipped）与盘盈 `owner_code`，**052 已应用预览**（指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0）；确认四态/空白不补零/整车守卫/未装 0/0/0 变化不写流水；扫码与作业项按原计划行归行、错规格/重复包 422；商品下拉按货主、盘盈归实际货主、工作台分项计数与跳转同口径；A6 同合计逐桶更正可留证据。L3 单测 950/950、E2E 主 441/442（FL-13 既有 OPEN 例外）+ 目录 20/20；**例外 ≠ FL-13 关闭**。A5.5/A5.7 归 P5-1；PDA/小程序冻结；P5-0-D1 OPEN；低风险表头裁字转 P8-1；下一批 **P5-1**。

- **P5-1 趟次、改货与余量：已完成并合并 master（2026-12-06，分支 `codex/p5-1-trips-plan-changes`，起点 `master@1db3ffb2`；产品代码 `8d720c17`，L3 测试 `bf8f9d1`；合并 **`335a2178`**；验收 [P5_1_ACCEPTANCE.md](./archive/acceptance/P5_1_ACCEPTANCE.md)）**：053 七表 + 关联列；多趟/换车（原趟 cancelled + 新趟）/同车多收货方；计划取消/新增规格/加量减量；逐行结束待发（最后一行管理员短关）；006 待归行/正式加行/归行；批量趟次摘要。L3 单测 978/978、E2E 主 449/449 + 目录 20/20、flaky 0；**053 已应用预览**：trips=8，库存指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0。PDA/小程序冻结；下一批 **P5-2**。

- **P5-2 跨月余量与货主对账单：已合并 master `47a837a7`、L3 R3 通过（2026-12-07，分支 `codex/p5-2-owner-statements`，起点 `master@1f923f4d`，产品代码 `bfd5e1b2`，L3 R3 测试 SHA `c53d3057`，迁移 **054**）**：`/statements` 报表分析组新增唯一侧栏入口（详情隐藏）；月单按业务月×货主取已确认入库/出库事实，跨月余量留原单；v1/vN 版本、不可变快照、原版重印、停用货主查询；仅趟级业务日期更正（多趟整单 422）；硬关账只阻断 `unposted`、`carryover` 只提示；admin 生成/更正/关账、operator 只读；`/statements` 为独立第 7 入口，不并入 P9 六报表。独立验证 A1–A9+A10 通过（T5），T6/T7 findings 修复后 T21/T23 复审 pass。**L3 R1（`bfd5e1b2`）未通过**（FL-17，已修 `aa3bdf23`：spec 6/6、repeat5 5/5）；**L3 R2（`aa3bdf23`）未通过**（FL-18，已修 `c53d3057`：p5-2 6/6、period-close 5/5、顺序 22/22）；**L3 R3（`c53d3057`，经批准第 3 次）通过**：单测 **993/993**、主 **456/456（flaky=0，exit 0）**、目录 **20/20（exit 0）**；FL-17/FL-18 按关闭标准关闭。**054 已应用预览、已合并并 push、生产与实体设备未验收**。验收 [P5_2_ACCEPTANCE.md](P5_2_ACCEPTANCE.md)。**下一批 P5-3。**
- **P5-3 状态更正（2026-12-07 晚，当前生效）**：P5-3 已按用户批准的 FL-09 例外以 `--no-ff` 合并 master **`912ccc5d`** 并 push；**055/056 已应用本地预览**（`maozhi_preview_ee33f6c8441a55c0`，schema 56 条、末条 056；未写业务数据、生产未应用）。下方旧行中的“未合并/未 push、055/056 未应用预览、不可合并”是 T7 当时历史，不再作为当前状态；L3 R3 数字与 FL-09 保持 OPEN 的事实不变。
- **P6-1 库存三页：实现/评审完成；L3 R1/R2/R3 均未通过（2026-12-08，产品 `dfb139fe` + T15 `99eee3a1` + T17 `d8984ce2`）**：`/stock` 库存概览、`/stock/query` 库存查询、`/stock/as-of` 截止库存三个独立 URL/侧栏项；旧 `/stock?...` replace 到 `/stock/query?...`；概览 4 KPI/每仓卡/最近 6 变动/提示；查询完整承接老列表/筛选/排序/分页/导出/调整/Peek/列设置/保存视图 + 仓库条/全筛选汇总/当前页合计/层视图；截止独立 URL/日期/KPI/仓库汇总/三 Tabs/分页/导出/待确认不计合计/负数标签；**34 path/20 侧栏/5 报表**；详情/隐藏路由留 P6-5。**不改库存读模型/写链/权限，无迁移**。T4/T10 独立验证、T12 复审均 pass（L2）；**L3 R1** 单测 tests 1010 / pass 1009 / fail 1（`report-interactions.test.ts:108` 过期断言），E2E 未运行；**T15 `99eee3a1` 修复后 L3 R2**：单测 **1010/1010 pass**、目录套件 **20/20 pass**、主套件 **470 passed + 4 failed / 474（flaky 0）**——4 条均为测试侧（`p5-2-owner-statements` 路由计数 32、`stock-layers`/`web-list-states` 旧空态文案、`web-exports` 行数被 P6-1 fixture 污染，隔离 1/1 通过），未发现产品回归；**T17 `d8984ce2` 修复后 L3 R3（用户批准第 3 次）**：单测 **1010/1010 pass**、目录 **20/20 pass**、主套件 **472 passed + 2 failed / 474（flaky 0）**——2 条为环境/测试时序 flaky（既有 FL-05 复发 + 新增 FL-19 `stock-as-of` waitForResponse 超时），隔离均 **5/5 未复现**，按关闭标准不关闭。**L3 未通过 → 不可合并、未合并/未 push**；3 次自动 L3 已用尽，失败不再自动第 4 次；如继续须用户决定 FL-05/FL-19 例外或新修 + 批准第 4 次 L3。055/056 已应用本地预览（schema 56/末条 056；预览服务仍 P5-3 树 `dd1ad146`，P6-1 未预览）；生产与实体设备未验收。详见 [STOCK_PAGE_SPEC.md](STOCK_PAGE_SPEC.md) §0、`DECISION_LOG` P61-1…15、[P6_1_ACCEPTANCE.md](P6_1_ACCEPTANCE.md)。
- **P6-2 异常包台账：已实现、L2 评审通过、L3 通过并合并 master `cbc52248`（2026-12-08，T2 `923cf0b2` + T3 `90cb3710`；057 已应用本地预览）**：`/exceptions` 台账重做——tabs 全部/已登记/已作废（URL、不做计数）、日期/仓库/原因三快捷 + 高级（货主/商品关键词）、生效 chips、有效包数汇总、7 列 + 次行 + 行展开、admin「更多→作废」抽屉、登记抽屉（原因不预选/`other` 必填/日期禁未来）；历史商品名/规格用 `productNameSnapshot`/`productModelSnapshot`（**迁移 057 `product_model_snapshot`**，登记时冻结、历史行回填迁移时当前规格）；`productKeyword` 匹配快照名/编码/规格并转义 LIKE；作废审计 before 完整原行、after 原行 + 原因/人/时间。**保持 34 path/12 hideInMenu/20 侧栏/5 报表**；不写库存/流水、不拦出库、不扫码/绑包、无详情/导出/编辑/新权限点。基线 `master@f7838307`，工作区 `.local/p6-2-work`、分支 `codex/p6-2-exception-ledger`；验收 P62-A1…A14，T4/T5/T6 均 pass。**L3 @ `90cb3710` 一次常规运行通过：完整单测 1011/1011（exit 0，58.3 分钟）、E2E 主 474/474 + 目录 20/20（failed 0/flaky 0，2/2 exit 0）；`retries=0`、未同 SHA 重跑。057 已应用本地预览**（schema 57，`product_model_snapshot`，`exception_packages` 0 行；指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变）；**已合并 master `cbc52248`（merge `6ade3a90`）并 push**。详见 [P3_0E_SPEC.md](P3_0E_SPEC.md) §15、`DECISION_LOG` P62-1…14、[CYCLE_COUNT_EXCEPTION_REDESIGN.md](CYCLE_COUNT_EXCEPTION_REDESIGN.md) §10、[P6_2_ACCEPTANCE.md](P6_2_ACCEPTANCE.md)。
- **P6-3 循环盘点列表/日程（T7 历史记录；现已合并 master `7c16e0f9`/`e1fa431c`，见顶部基线）**：已实现、L2/T4 评审通过；L3 R1 未通过（T6 已修）、R2 原始 474/477 经用户性能例外接受，验收通过（2026-12-08，T1 `6aa62970` docs + T2 `379d61ec` Web + T6 `59b1667e` 测试修复）：基线 `master@6ade3a90`（P6-2 已合并、057 已应用预览），工作区 `.local/p6-3-work`、分支 `codex/p6-3-cycle-list`。`/cycle-counts` 重做为顶部「循环盘点日程」（`GET /cycle-counts/due` **全部 items**，全部启用仓库三态：已到期/未到期/未安排；不是一仓一 Alert、不只 overdue、不进工作台待办）+ **8 列列表**（单号/仓库/范围/盘点日期/实盘进度含锁定格/差异/状态/操作；层/周期放范围第二行；创建人/时间默认隐藏）+ 状态 tabs（URL、不做计数）+ 仓库/层/周期三快捷 + 高级日期/单号 + chips/清空 + 进行中「更多→作废」+ 720px 四段新建抽屉（冲突显示仓库名称不显示编码、日期禁未来）。**保持 34 path/12 hideInMenu/20 侧栏/5 报表**；不改 API/契约/迁移/库存锁语义/权限；P6-4 详情/读数不做。**L3 R1 @ `379d61ec`**：单测 1011/1011、E2E 主 476/477 + 目录 20/20，唯一失败为 `product-code-hidden` 共享状态（隔离 5/5 通过），T6 `59b1667e` 仅测试 +3/−1 修复（未放宽 UUID 断言）。**L3 R2 @ `59b1667e`**：单测 1011/1011（58.8 分钟）、E2E 主 **474/477（3 failed：b6i4 58 ms、list-ux inbound/outbound 51/51 ms，flaky 0，exit 1）+ 目录 20/20**；隔离两条 spec ×5 共 20 次 9 passed/11 failed，归类环境/性能阈值（FL-09 同族，新增 FL-20 观察）。**用户 2026-12-08 按 1–8 ms 性能/环境例外接受，P6-3 验收计为通过；原始 474/477 保留、不写成全绿、FL 不关闭、阈值不改。** **P6-3 无迁移**，预览仍 P6-2 树 `8678b275`（`/cycle-counts` 200、schema 57/末条 057、指纹 126/4637/1393.1562 未变）；**未合并/未 push，合并需用户另行明确批准**。T4 3 条 low 非阻断（1280 26px/§16.3 列宽算术冲突、ellipsis 无 Tooltip、旧库 409 文案 049 实为 P3-0e）。详见 [P3_0E_SPEC.md](P3_0E_SPEC.md) §16、`DECISION_LOG` P63-1…12、[CYCLE_COUNT_EXCEPTION_REDESIGN.md](CYCLE_COUNT_EXCEPTION_REDESIGN.md) §11、[P6_3_ACCEPTANCE.md](P6_3_ACCEPTANCE.md)。
- **P6-4 循环盘点详情/读数 + P6-5 仓库/商品库存详情（合并发布单元）：已实现、子批 L2 + 两轮评审通过、P6 组级候选冻结（2026-12-08）**：基线 `master@e1fa431c`（P6-1/P6-2/P6-3 已合并；预览 P6-3 head `3f37beee`），工作区 `.local/p6-4-5-work`、分支 `codex/p6-4-5-stock-details`，最终子批 HEAD `f0b58f7e`（T2 `f705199d` + P6-4 Web `159df982` + P6-5 Web `e28891e6` + T9 `f0b58f7e`）。P6-4 重做已有隐藏 `/cycle-counts/:id` 详情/读数：4 KPI、状态信息条（进行中/已完成/已作废）、紧凑概览、明细未盘/已盘/有差异（零账面为附加标签，零账面实盘>0=有差异（盘盈））、1280 状态/操作可见、唯一主操作「核对差异并回写」、作废进「更多」、读数抽屉按完整行身份刷新（新增只读 `GET /cycle-counts/:id/lines/by-key`，聚合 2 键/桶 5 键）、只写差异/审计沿用。P6-5 新增两条隐藏路由 `/stock/warehouses/:code`、`/stock/products/:code`：仓库详情 4 KPI（全仓汇总）/7 列商品表/当前页合计/库龄五档/最近 6 变动/导出当前页/刷新/admin 调整入口；商品详情 4 KPI/仓库分布/仅实桶件重桶明细/待发明细（open+partially_shipped）/最近 6 流水/admin 调整入口；**不新增侧栏**；新增两个只读详情 API（含商品 `pageSubtotal`）。**最终 36 path / 14 hideInMenu / 20 侧栏 / 5 报表**；无迁移（下一号 058 不动）、无库存写链/锁语义/权限扩展、读接口零写入。**P6 作为合并发布单元**：子批只做冒烟+定向验证（T5 定向 API 27/27、定向 E2E 28/28 `retries=0`；T6 后端/契约评审 pass，4 条 low；T7/T10 Web 评审 pass，`stock-details.spec.ts` 8/8）；P6 合并候选（含 P6-1～P6-5 累计代码与 closeout 文档）上跑完整组级 L3：**R1 @ `d8c9890d` 未通过**（单测 1018/1018；E2E 主 486/488、目录 20/20，2 条测试侧失败），已冻结证据、隔离并修复 `73f5946a`（产品零改动），在新候选 r2 重做完整 L3；R2 数字与证据按 P6G-3 只落 `.local`，通过后候选冻结、不再追加提交（含 docs）；**未合并/未 push，合并与预览需用户明确批准**。详见 [P3_0E_SPEC.md](P3_0E_SPEC.md) §17、[STOCK_MODULE_REDESIGN_PROPOSAL.md](STOCK_MODULE_REDESIGN_PROPOSAL.md) §18、`DECISION_LOG` P64-*/P65-*/P6G-*、[P6_4_5_ACCEPTANCE.md](P6_4_5_ACCEPTANCE.md)。

- **P7 总览两页（P7-1 工作台 `/` + P7-2 数据看板 `/dashboard`，合并发布单元）：实现完成、子批 L2 与 Web/UX/IA 评审通过；L3 R1 失败后 T7 修复、候选 R2 待第 2 次完整 L3（2026-12-09）**：基线 `master@ab5fa4b3`（P6 已完成），工作区 `.local/p7-work`、分支 `codex/p7-overview-pages`（从 `ab5fa4b3` 新建）。P7-1：今天先处理摘要条（超时→待确认入库→待发货→盘点，纯导航）、4 KPI（仅今日收发带 14 天迷你线、待确认/盘点无环比说明）、待办 2×2 每组 ≤3 条 + 查看全部 N 且组标题各带筛选（去掉整卡「查看出库」、空组给动作）、14 天趋势 Y 轴吨刻度 4–5 档 + X 轴 1440 7–8/1280 5–6 + 悬停包吨净额 + 汇总行/每日明细、最近操作 5 + 查看全部、车号 6 + 查看全部（弹层只列响应内 ≤10 并注明上限）、专用空态、六区块骨架与区块级重试、数据行一行 + `ⓘ`、零「供应商」；1440 页高 ≤2,000px。P7-2：本期 4 KPI + 一句结论（由 `comparison`/`aging` 前端派生、不新增接口、不可验证不造句）、每块一行元数据、两列重排（趋势 2/3 + 对比 1/3 → Top 全宽 → 库龄 + 周转 → 作业节奏 → 单据时效）、Top 前 5（1440 三列/1280 两列，保留 10 条数据与查看全部）、库龄/周转不可验证 120px 紧凑说明 + 报表入口、默认按星期负载 7 柱 + 折叠 183 日热力、单据时效紧凑、统计方式文案、页头刷新不改 URL/筛选；1440 页高 ≤2,400px（目标 2,200）。**保持 36 path / 14 hideInMenu / 20 侧栏 / 5 报表分析；Web-only、无 API/契约/迁移/路由/侧栏/权限变化。P7 为合并发布单元**：子批只做冒烟 + 定向验证，组末在含两页累计代码的候选 SHA 上跑一次完整组级 L3，closeout 文档入候选、L3 通过后不再追加提交（含 docs），失败精准重跑/新 SHA 完整 L3、repeat5 不覆盖首次失败。详见 [OVERVIEW_PAGES_REDESIGN.md](OVERVIEW_PAGES_REDESIGN.md) §9、[WORKBENCH_SPEC.md](WORKBENCH_SPEC.md)「P7 总览两页最终态」、[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §14.11/§14.12、`DECISION_LOG` P7G-*/P71-*/P72-*、[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)「P7-1 + P7-2」。**P7-1 提交 `398253bb`、P7-2 `667d27b7`（父链 `8e50c7e2`）；T4 L2（定向 E2E 35/35、API 7/7、计数 36/14/20/5）与 T5 评审 pass；T5 low 残留（周转紧凑卡等高拉伸、KPI 副行重复「上期」、stale 白名单）登记不扩修。组级 L3 R1 @ `ab8b5e25` 未通过：单测 1018/1018；E2E 主 498/499、目录 20/20，唯一失败 `workbench-density.spec.ts` 1440 `pageHeight=2012>2000`（全量 6 车号 chip 换行 +67px）；已冻结/隔离/归类（产品展示密度 + 测试夹具覆盖）。T7 修复 `a0b334b7`：单行 chip + 自身横向滚动、固定 6 车号夹具，1440 1945/`chipRows=1`、四档 overflow=0、density 6/6。T8 closeout docs 入 P7 分支 tip 后由 `master@ab5fa4b3` 重建候选 `--no-ff` 合并，做第 2 次（本批最后一次）完整 L3；R2 数字/证据只落 `.local/`（P7G-4），通过后候选冻结、不再追加提交。未合并/未 push，合并与预览需用户明确批准。**

- **P8 入库/出库页面 v3（P8-L 列表与预览 + P8-F 表单与基础资料 + P8-D 详情与确认，合并发布单元）：实现完成、子批 L2/评审/设计审计通过；组级 L3 R1 未通过、测试对齐后 R2 候选待最终 L3（2026-12-09）**：基线 `master@d01b3505`（`merge: P7 release unit r2`，P7 已完成），工作区 `.local/p8-work`、分支 `codex/p8-inbound-outbound`（最终子批 HEAD **`099e945f`**；P8-L `eac4ad6c`、P8-F `ec43040b`、P8-D `eb011ac1`，加 `01454156`/`f3f340d8`/`33f1000b`/`0e297c79`/`e9a366a9`/`093d941c`/`099e945f`）。P8-L：`/inbound`、`/outbound` 列表保留细列/左右冻结/列设置，默认列序 勾选→序号→单号（三者左固定、序号 48px），日期 `YYYY-MM-DD HH:mm` + 今天/昨天/本周/本月快捷，状态 tabs+count，全量 `summary`，批量栏替换结果条（52px、零位移），双击/Space 只读预览、Enter/单号详情、滚动恢复、未识别入口；API `summary`/`statusCounts` + 只读 `batch-preview`；P5-0 表头裁字一并修。P8-F：入库登记、新建/编辑出库 1440 三列/1280 两列、分组/行号、吸底合计+唯一主操作、草稿/提交锁/未保存/行内校验；下拉搜索/分页/空错停用/底部新建、商品 owner 过滤、切货主/商品/计量模式确认、批次新建、件重弹窗、640px 新建抽屉、联系档案、最多 50 行。P8-D：入库详情唯一吸底「核对并确认入库」、去空卡/重复确认；出库详情唯一吸底「开始本次发货」→「确认本次发货」、「完成发货」仅待发=0、短关/数量更正/撤销进更多、840px 逐行发货确认、1280 单栏；两页分别 1440/1280 截图与验收。**保持 36 path / 14 hideInMenu / 20 侧栏 / 5 报表；无迁移（057 不动）、无页面路由/侧栏/权限点；API 只新增列表 `summary`/`statusCounts` 与只读 `batch-preview`；不改库存写链/确认口径/权限。P8 为合并发布单元**：子批只做冒烟+定向验证（契约路径触发 all 时用合同定向 spec 集）。**验证：T18 L2 pass（preflight/build 0、P8 API 5/5、合同 E2E 8/8、定向 44 spec 161/161 `retries=0`、1440/1280）；T20/T22 复核 pass；T10/T14 设计理念审计 PASS（B1/B2/H1–H5 关闭，无 blocker/high/principle gap）；B7d/V4 测试侧 flaky 入正式台账，FL-09 保持 OPEN。** 组级 L3 R1 @ `24ed91e4` **未通过**（单测通过；E2E 主套件 17 条失败、目录 20/20）：15 条测试漂移（P8 规格变更旧 spec 未同步）+ FL-05/FL-09 既有 flaky，无新增产品缺陷；测试对齐 `358f772d`（仅 `tests/e2e/`，未删断言/未放宽/未加 retries），重建候选 R2 做本批最后一次完整 L3；数字/证据只落 `.local`，通过后候选冻结、不追加提交（含 docs）；**未合并/未 push，合并与预览需用户明确批准；L3 通过 ≠ FL 关闭 ≠ 可合并**。详见 [P8_ACCEPTANCE.md](P8_ACCEPTANCE.md)、[INBOUND_OUTBOUND_LIST_REDESIGN.md](INBOUND_OUTBOUND_LIST_REDESIGN.md) §14、[INBOUND_OUTBOUND_TEAM_ALIGNMENT.md](INBOUND_OUTBOUND_TEAM_ALIGNMENT.md) §6、[INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN.md](INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN.md) §6、[PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md)「入出库列表/表单/详情 P8 最终态」、[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §14.13、`DECISION_LOG` P8L-*/P8F-*/P8D-*/P8A-*/P8G-*/P8C-*、[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)「P8 入库/出库页面 v3」。

- **设计理念审计（2026-12-09 生效，后续所有组）**：P8 T10 首审 + T14 复审计 **PASS**（`.local/p8-visual-audit.md`），B1/B2/H1–H5 全部关闭，12 张参考图逐图 aligned/acceptable deviation，无 blocker/high/principle gap；acceptable deviation/residual 见 `P8_ACCEPTANCE` §4。P9（6 报表 + 对账单）在组级 L3 前必须逐页审计；P10 及后续组同样适用。**P7 已合并页面（工作台/看板）须在 P9 组级 L3 或 Web 全页面验收前补审**，不回滚 P7 合并，principle gap 转后续 UI 清理/下一组。参考图非像素标准，禁止新 UI 库/像素返工。详见 `AGENTS.md`、`TEAM_TEST_GOVERNANCE` §18、`DECISION_LOG` DA-1…DA-10。

- **P5-3 货主能力档案与独立条码目录（T7 历史记录，合并前状态；当前状态见上条更正）**：实现/评审完成（2026-12-07，T5/T6 经 T13/T15/T17 复审 pass、T19 测试修复经 T20 pass、T21 E2E 隔离修复经 T22 pass；分支 `codex/p5-3-owner-capability-catalog`，worktree `.local/p5-3-work`，起点 `master@1f81cd9d`，产品/迁移/契约/Web `55474a6a`，测试 `d6a8ee57`，迁移 **055/056**，未合并/未 push）；L3 R3 未通过硬门禁（单测 1004/1004、目录 20/20 通过；主套件 461/463，仅既有 FL-09 2 条；R2 共享状态失败已修复且未复现），不可合并**：按货主版本化配置商品字段可见/必填/可搜索/导出、搜索展示顺序、计量默认+允许+商品覆盖、现场作业默认、条码目录启用/列映射/单位/完整码解析；新单绑定建单时版本、旧单不回改。同一货主同商品两次来货不同计量继续走现有聚合层/桶层（A1–A7 验证为主，只修默认/候选缺口），不改库存键/桶键/流水/报表默认口径。条码目录按货主独立整版版本/原文件/旧版回放；同货主完整码唯一、不同货主同码并存；旧全局目录冻结只读并提供“复制为货主候选”，不自动归属、不删历史、不改码；Web 只供查资料/预填、不写库存、不截前三位。**不新增侧栏/路由（保持 32 path/18 侧栏/报表 5 项）**：能力配置挂 `/master-data?tab=owners` 作业设置抽屉，目录按货主是 `/catalog` 页内选择器。验收 A1–A11 + B1–B7 + M1/M2；第三家为合成、配置化。**P12-1 迁移从 055 顺延 057+。** 详见 [P5_3_SPEC.md](P5_3_SPEC.md)、[P5_3_DESIGN.md](P5_3_DESIGN.md)、`DECISION_LOG` P53-1…19、验收 [P5_3_ACCEPTANCE.md](P5_3_ACCEPTANCE.md)。**T7 收口（2026-12-07）**：L3 R1 `55474a6a` 单测 **978/1004（26 failed）**、E2E 未运行；R2 `b86d65c7` 单测 **1004/1004 通过**、完整 E2E 主套件 **417/463（46 failed，flaky=0）**、目录套件 **9/20 中断未完成**；R2 失败已归因共享状态（`owner-filter` 改共享货主计量偏好 × P5-3 起成为新单默认），由 T21 `d6a8ee57` 修复、T22 pass。**R3 `d6a8ee57`（第 3 次常规 L3）**：完整单测 **1004/1004 通过（exit 0，56.3 分钟）**、完整 E2E **目录 20/20 通过（exit 0，6.0 分钟）、主套件 461/463（2 failed，均为既有 FL-09 拖拽长任务 51/55 ms，flaky=0，exit 1，57.3 分钟）**；R2 级联未复现（p5-1/p5-3 spec 均通过）；FL-09 隔离 repeat5 10/10 通过、未复现、保持 OPEN。**主套件非全绿 → L3 未通过、不可合并**；055/056 未应用预览（预览库 54 条迁移、末条 054、无 055/056 表；指纹 126/4637/1393.1562 未变）；生产与实体设备未验收。

**其后**
- P3-1 已按用户批准的 FL-11 例外合并 master `1041addc`（050 已应用预览：`stock`=VIEW 127 行 = aggregate 126 + legacy 1/P001；L3 单测 926/926、E2E 主 435/436（FL-11 保持 OPEN）+ 目录 20/20）；**P3-2 已合并 master `1704078a`（051 已应用预览、`stock` 视图删除；下一批 P5-0）**；P3-3b 桶层收尾仍待做；**P3-3a（042）单据行批次/等级/计量/具体件重已合并 master（merge `3ace2b1`；docs merge `679b014`）**；**A（product_id + 复合 FK）是 P3-3b 前置**；P3-3b 桶键按「型号 + 批号 + 等级 + 具体件重」，**无批号件重可建桶、无批号=无等级**。**P3-3b0 已合并 master（merge `f3523b1`）：规格 + 044 DDL；P3-3b1 已合并 master（merge `ab364b4`）：044/045 应用 + 入库建桶/Web 看桶；P3-3b2a 已完成并已按用户批准合并 master `b167f12`（代码/L3 `ac1a242`；出库扣桶 + 046）；**P3-3b2b-1 已完成并已按用户批准合并 master `1f9e578`（代码/L3 `36e6c28`；桶级盘点/桶级调整 + 047；验收 `archive/acceptance/P3_3B2B1_ACCEPTANCE.md`）**；**P3-3b2b-2 已完成并合并 master `510a358`（代码/L3 `ab12de1`；报表/工作台并入实桶、全部层合并视图、只读 `StockBalance`；验收 `./archive/acceptance/P3_3B2B2_ACCEPTANCE.md`）**；**P3-3b2b-3 已完成并已按用户批准合并 master `b0bd793`（代码/L3 `ea2822c1`；切换工具/影子/提升/abort/接管/守卫 + 维护页入口；验收 `archive/acceptance/P3_3B2B3_ACCEPTANCE.md`）**；**P3-3b2c 已完成并已按用户批准以 FL-11 例外合并 master `7bba0e1b`（parents `29e1346c` + `34821131`，origin 同步；代码/L3 `3ffa048c`；入库件重单撤销/更正，无迁移；L3 单测 901/901、E2E 主 425/426（FL-11 例外）+ 目录 20/20；FL-11 保持 OPEN；合并后收尾仅 docs/.dsh；验收 `archive/acceptance/P3_3B2C_ACCEPTANCE.md`）**；见 [P3_3B_SPEC.md](P3_3B_SPEC.md) 与 [P3_3B2A_SPEC.md](P3_3B2A_SPEC.md)。
- **后续专项（P3-3a 收口登记，均不在 042）**：①**货主字段贯通 Web/两端**（自定义字段值/字段模板按货主启用，PDA/小程序同一口径）；②**无批号件重桶/旧聚合切换**（P3-3b：无批号件重可建桶、桶键可选批次/等级；旧聚合库存切换策略）；③**两端同单晚到重复复核**（PDA/小程序离线晚到记录与 Web 唯一确认的重复/冲突复核）。
- **端侧作业（PDA/小程序）**：功能对等，规格 `DEVICE_ENDPOINT_SPEC.md` 已生效；两端都能查库存、看入/出库单、扫码/选件重桶、回传 Web；PDA 可离线，小程序在线；不确认库存。实现前另拆批次。
- 首版 Web 作业清单与共享 API 为 **P4-1（已合并 master `ee6480f`）**，PDA／小程序共用清单为 **P4-2（下一步）**；两批先于 P3-3b。逐桶实发面板与扣减在启用可信件重库存后验收。P4-2 另需定义历史作业次查看/汇总与跨作业次唯一（P4-1 F4）。见 §6.2 和实施批次表。
- B9 打印（积木报表）/打印配置/对账单；计费后置。
- 客户多地址、偏好中心按原设计后置。

## 8. 明确不做

- 多租户、复杂 RBAC、多级审批矩阵；
- 序列号/件级追溯、标签打印（除非单独立项）；
- 波次/路径优化、月台/堆场、劳动力管理；
- 自动补货、AI 预测、完整会计成本核算、发票/应收应付；
- 配送/签收（只管仓库发货）。

## 9. 待确认

1. ~~业务日期截止是否替代现有报表默认口径，还是只做独立“截止库存”~~：**已定（2026-12-01，P3-0a/b）——先做独立“截止库存”，默认报表归期不变**；是否改默认口径另议；
2. ~~关账时点：月末还是对账完成日~~：**已定（2026-12-01，P3-0d）——管理员在对账完成后手动关账，不强制月末；关账按上海自然月归属，关当前月需该月无待确认单据**；
3. 退货/调拨的单据与审批细节；
4. 并库后老单据显示“商桥（已并入A）”还是只显示A；
5. 多用户上线时历史单据操作人如何保留。
6. **货主简称**（P5-3 待确认）：是否新增字段与迁移；本批不加，界面仍只显示货主名称/联系人+地址。
7. **旧全局条码目录归属**（P5-3 待确认）：是否对可证明单一货主的旧版自动归属；本批默认不归属，只提供“复制为货主候选”。
8. **第三家货主真实数据**（P5-3 待确认）：本批只用合成第三家；真实目录/标签到达后另做样本核对与字段/单位确认。

## 10. 文档索引（只留入口）

> 详细规格/验收在 `docs/`；`.local/` 只是原始设计记录，不进 Git，正式落地前迁入 docs。

| 主题 | 看哪份 |
|---|---|
| 硬约束/业务规则 | [AGENTS.md](../AGENTS.md)、[DOMAIN_RULES.md](DOMAIN_RULES.md) |
| 决策是否生效 | [DECISION_LOG.md](DECISION_LOG.md) |
| 批次/路线 | [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) |
| 多货主/P2 | [MULTI_OWNER_SPEC.md](MULTI_OWNER_SPEC.md)、[P2_SPEC.md](P2_SPEC.md) |
| 界面/交互/视觉 | [UX_STANDARDS.md](UX_STANDARDS.md)、[WEB_UX_SPEC.md](WEB_UX_SPEC.md)、[VISUAL_SPEC.md](VISUAL_SPEC.md)、[PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md)、[PAGE_INVENTORY.md](PAGE_INVENTORY.md) |
| 列表/页面历史 | [LIST_UX_AUDIT.md](./archive/design/LIST_UX_AUDIT.md)、[SIDEBAR_IA_ACCEPTANCE.md](./archive/acceptance/SIDEBAR_IA_ACCEPTANCE.md)、[APP_HEADER_ACCEPTANCE.md](./archive/acceptance/APP_HEADER_ACCEPTANCE.md)、[WEB_LOADING_STATE_ACCEPTANCE.md](./archive/acceptance/WEB_LOADING_STATE_ACCEPTANCE.md) |
| 入库/出库 | [OUTBOUND_FACT_SPEC.md](OUTBOUND_FACT_SPEC.md)、[B5C_SPEC.md](B5C_SPEC.md)、[INBOUND_PER_LINE_ACCEPTANCE.md](archive/acceptance/INBOUND_PER_LINE_ACCEPTANCE.md) |
| 库存/盘点/报表 | [STOCK_PAGE_SPEC.md](STOCK_PAGE_SPEC.md)、[STOCKTAKE_SPEC.md](STOCKTAKE_SPEC.md)、[REPORT_SPEC.md](REPORT_SPEC.md)、[REPORTS_PAGE_SPEC.md](REPORTS_PAGE_SPEC.md) |
| 列表默认视图（P10） | [LIST_DEFAULT_VIEW_SPEC.md](LIST_DEFAULT_VIEW_SPEC.md)、[FILTER_DEFAULT_REQUIREMENT.md](FILTER_DEFAULT_REQUIREMENT.md)、[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §14.15 |
| 月单/对账 | [P5_2_SPEC.md](P5_2_SPEC.md)、[P5_2_DESIGN.md](P5_2_DESIGN.md)、[PRINT_SPEC.md](PRINT_SPEC.md)「货主月度对账单」、[REPORTS_UI_OPTIMIZATION_PLAN.md](REPORTS_UI_OPTIMIZATION_PLAN.md) |
| 主数据/目录/打印/编号 | [MASTER_DATA_SPEC.md](MASTER_DATA_SPEC.md)、[CATALOG_PAGE_SPEC.md](CATALOG_PAGE_SPEC.md)、[PRINT_SPEC.md](PRINT_SPEC.md)、[NUMBERING_SPEC.md](NUMBERING_SPEC.md) |
| PDA/小程序 | [DEVICE_ENDPOINT_SPEC.md](DEVICE_ENDPOINT_SPEC.md)、[PDA_SCAN_SPEC.md](PDA_SCAN_SPEC.md)、[references/handoff/MINIAPP_REFERENCE.md](references/handoff/MINIAPP_REFERENCE.md) |
| 运维/审计/恢复 | [OPS_PAGES_SPEC.md](OPS_PAGES_SPEC.md)、[AUDIT_PAGE_SPEC.md](AUDIT_PAGE_SPEC.md)、[B8A_2_ACCEPTANCE.md](./archive/acceptance/B8A_2_ACCEPTANCE.md) |
| 测试/质量 | [TEST_PREFLIGHT_ACCEPTANCE.md](TEST_PREFLIGHT_ACCEPTANCE.md)、[E2E_STABILITY_AUDIT.md](./archive/plans/E2E_STABILITY_AUDIT.md)、[E2E_FLAKE_LEDGER.md](E2E_FLAKE_LEDGER.md) |
| **本地原始设计** | [多货主](../.local/multi-owner-design-decisions.md)、[多用户](../.local/multiuser-basic-design.md)、[客户多地址](../.local/master-quick-create-design.md)、[偏好中心](../.local/preferences-hub-design.md)、[件重录入 UI](../.local/piece-weight-entry-ui.md)、[打印悬停](../.local/print-hover-design.md)、[库存截止](../.local/inventory-asof-design.md)、[包装找货](../.local/packaging-hint-design.md)、[产品缺口](../.local/product-gap-analysis.md) |

**怎么查**：先看 §6 决策 → 按主题到上表找规格 → 用 `DECISION_LOG` 确认是否生效 → 源码冲突以源码为准，产品意图以本总纲/最新确认优先。

## 11. 开发怎么用（每批固定）

1. 先看本文件 §5 状态、§6 已确认决策、§7 路线图，确定本批范围和不做项；
2. 查 [DECISION_LOG.md](DECISION_LOG.md)，确认相关决定是否仍生效；
3. 按 §10 索引找模块规格（DDL、API、字段、页面、验收都在专项规格，不在本文件）；
4. 如果该需求还没有规格，或本文件 §6.3 标了“与现有规格冲突”：**先更新规格/决策，再写代码**，不能只看总纲直接开工；
5. 开发按 L0/L1/L2，合并前跑 L3；收口更新本文件 §5/§7；
6. 新决策回写本文件 §6 + `DECISION_LOG` + 专项规格，不再只写 `.local` 散页。

> 一句话：**总纲决定“做什么、先做什么”，模块规格决定“具体怎么做”。** 总纲不承载 DDL、接口字段和逐条验收。

## 12. 维护

- 新需求先写本文件 §6，再写 `DECISION_LOG` + 专项规格；不再只写 `.local` 散页。
- 每批收口更新 §5/§7；不改历史决策，只标“已废弃/被取代”。
- `.local` 设计记录只在正式规格化前追溯；落地后迁入 docs 并登记。

2026-12-07 P5-3 合并收口：已按用户批准的 FL-09 例外以 `--no-ff` 合并 master **`912ccc5d`** 并 push。L3 R3 @ `d6a8ee57`：单测 1004/1004、E2E 主 461/463（仅 FL-09）、目录 20/20；L3 仍记未通过，FL-09 保持 OPEN。055/056 未应用预览；下一批 P6。
2026-12-07 055/056 已应用本地预览：`maozhi_preview_ee33f6c8441a55c0` schema 56 条、末条 056；预览 P5-3 树 `dd1ad146`；health/statements/dashboard/capability/catalog 200；owner 能力/目录未配置，未写业务数据；生产未应用。
2026-12-07 P6-1 库存三页 requirements 门禁：T1 只读核对 master `0f24d78f`（P5-3 已合并、055/056 已应用预览）后，登记 `/stock` 概览、`/stock/query` 查询、`/stock/as-of` 截止三独立路由/侧栏项、旧 `/stock?...` replace 到查询、概览/查询/截止 API 边界、34 path/20 侧栏/5 报表、验收与不做项；详见 `STOCK_PAGE_SPEC` §0 与 `DECISION_LOG` P61-1…12。**只改文档，未写产品代码/测试/迁移，未合并/push；实现待 T2/T3。**
2026-12-08 P6-1 库存三页 L3 R1 收口：最终稳定 SHA `dfb139fe`（T11；含 T13 `12277789` 导出列兼容），工作区干净；T4/T10 独立验证与 T12 复审均 pass（L2）。完整 `npm run test` **tests 1010 / pass 1009 / fail 1 / exit 1（55.2 分钟）**，唯一失败 `apps/api/tests/report-interactions.test.ts:108` 仍断言旧 `/stock?...`（P61-2 已改 `/stock/query?...`），归类测试/过期断言；完整 E2E 主/目录**未运行**。**L3 未通过 → 不可合并、未合并/未 push**；须新 SHA 同步断言后重做第 2 次常规 L3。055/056 已应用预览（schema 56/末条 056；预览仍 P5-3 树 `dd1ad146`）；P6-1 无迁移。详见 `P6_1_ACCEPTANCE.md`、`.local/p6-1-test-ledger.md`。
2026-12-08 P6-1 第 2 次常规 L3（T16，`99eee3a1`）：T15 修复 R1 过期断言（仅 1 个 API 测试）。完整 `npm run test` **1010/1010 pass（exit 0，54.2 分钟）**；完整 `npm run test:e2e` **目录 20/20 pass（exit 0，5.7 分钟）**、**主套件 470 passed + 4 failed / 474（flaky 0，exit 1，55.8 分钟）**。4 条失败均测试侧：`p5-2-owner-statements` 路由计数 32、`stock-layers`/`web-list-states` 旧空态文案、`web-exports` 240 行被 P6-1 fixture 行（246）污染（隔离 1/1 通过）；未发现产品回归。**L3 R2 未通过 → 不可合并、未合并/未 push**；本批已用满 2 次常规 L3，第 3 次须队长/用户批准；修复仅改 `tests/e2e/` 后落新 SHA。055/056 已应用预览、指纹不变；P6-1 无迁移。证据 `.local/evidence/p6-1-t16-l3-r2/`、`.local/p6-1-test-ledger.md` §2.1。
2026-12-08 P6-1 第 3 次常规 L3（T18，`d8984ce2`，用户批准）：T17 修复 R2 的 4 个测试侧问题（仅 `tests/e2e/`）。完整 `npm run test` **1010/1010 pass（exit 0，54.6 分钟）**；完整 `npm run test:e2e` **目录 20/20 pass（exit 0，5.7 分钟）**、**主套件 472 passed + 2 failed / 474（flaky 0，exit 1，56.0 分钟）**。2 条失败为环境/测试时序 flaky：既有 **FL-05** 复发（`inbound-list-toolbar` 焦点）与新增 **FL-19**（`stock-as-of` waitForResponse 超时），隔离均 **5/5 未复现**，按关闭标准不关闭；无产品回归证据。**L3 R3 未通过 → 不可合并、未合并/未 push**；3 次自动 L3 已用尽，失败不再自动第 4 次；后续须用户决定 FL-05/FL-19 例外或新修 + 批准第 4 次 L3。055/056 已应用预览、指纹不变；P6-1 无迁移。证据 `.local/evidence/p6-1-t18-l3-r3/`、`.local/p6-1-test-ledger.md` §2.2。

2026-12-08 P6-1 合并收口：已按用户批准的 FL-05/FL-19 例外合并 master 86846e87 并 push；L3 R3 单测 1010/1010、E2E 主 472/474、目录 20/20；FL 保持 OPEN；3 次 L3 用尽；055/056 预览已应用，P6-1 预览未重建；下一批 P6-2。
2026-12-08 P6-2 异常包台账 requirements 门禁：T1 只读核对 master `f7838307`（P6-1 已合并）后，登记 `/exceptions` 重做口径：tabs/三快捷+高级/chips/有效包数/7 列+次行+行展开/admin 更多→作废/登记抽屉；历史名/规格用 `productNameSnapshot`/`productModelSnapshot`，**新增迁移 057**；`productKeyword` 匹配快照并转义；作废审计 before 完整原行；保持 34 path/12 hideInMenu/20 侧栏/5 报表；零库存副作用。**只改文档，未写产品代码/测试/迁移，未合并/push；实现未开始。**

2026-12-08 P6-2 异常包台账实现与 L3 收口：T2 `923cf0b2` 落 057 规格快照 + 行契约改快照字段 + 关键词转义 + 作废审计完整原行；T3 `90cb3710` 重做 `/exceptions`（tabs/筛选/chips/有效包数/7 列+次行+展开/admin 作废/登记抽屉/空错加载）并重命名 E2E spec。T4 独立验证、T5/T6 评审均 pass（T6 3 条 low 非阻断）。**L3 @ `90cb3710` 一次常规运行通过：完整单测 1011/1011（exit 0，58.3 分钟）；E2E 主 474/474 + 目录 20/20（failed 0/flaky 0，2/2 exit 0）；`retries=0`、未同 SHA 重跑。** 057 未应用预览/样本库/生产（预览仍 P6-1 树 `c8c1a109`、schema 56/末条 056、`exception_packages` 0 行无规格快照列；指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变），**预览应用 057 需用户单独批准**。**未合并/未 push**；合并/推送须用户明确批准。详见 `P6_2_ACCEPTANCE.md`、`E2E_FLAKE_LEDGER` R36、`.local/p6-2-test-ledger.md` §7。

2026-12-08 P6-2 合并收口：L3 单测 1011/1011、E2E 主 474/474、目录 20/20；合并 master cbc52248 并 push；057 已应用本地预览（schema 57，product_model_snapshot，exception_packages 0 行）；/exceptions 200；指纹不变；下一批 P6-3。

2026-12-08 P6-3 循环盘点列表/日程 requirements 门禁：T1 只读核对 master `6ade3a90`（P6-2 已合并、057 已应用预览）后，登记 `/cycle-counts` 重做口径：日程全部启用仓三态（已到期/未到期/未安排）、8 列（范围第二行层/周期、进度含锁定格、差异两行）、状态 tabs/URL、仓库/层/周期快捷 + 高级日期/单号 + chips、进行中「更多→作废」、720px 四段新建抽屉；**保持 34 path/12 hideInMenu/20 侧栏/5 报表**；不改 API/契约/迁移/库存锁语义/权限；P6-4 详情/读数不做。详见 `P3_0E_SPEC` §16、`DECISION_LOG` P63-1…12、`CYCLE_COUNT_EXCEPTION_REDESIGN` §11。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-08 P6-3 循环盘点列表/日程实现、评审与 L3 R1（未通过）：T2 `379d61ec` 重做 `/cycle-counts`（日程全部启用仓三态/6 列/卡片内滚动；列表 8 列含范围/进度/差异次行；tabs 写 URL、三快捷+高级+chips、进行中更多作废、720px 四段新建抽屉；空/错/加载分区），同步旧 spec 并新增 `cycle-counts-schedule.spec.ts` + `impact-map`；无 API/契约/迁移/详情/权限改动。T3 独立验证 L2 pass（定向 E2E 5/5、路由计数 34/12/20/5、定向 API 5/5、独立探针 1440 1136/1136 与 1280 1002/976）；T4 Web/UX/IA 评审 pass（3 条 low 非阻断）。**L3 @ `379d61ec` 一次常规运行未通过：单测 1011/1011（exit 0，58.5 分钟）、E2E 主 476/477（1 failed，flaky 0，exit 1，60.5 分钟）+ 目录 20/20（exit 0，6.1 分钟），总 exit 1；`retries=0`、未同 SHA 重跑。** 唯一失败 `product-code-hidden.spec.ts:20`（共享库 339 条、默认 50 条/页，新商品不在第 1 页；未过滤/翻页），隔离 `--repeat-each=5` **5/5 通过** → **共享状态/测试数据隔离（测试侧），非产品回归**；失败冻结 `.local/evidence/p6-3-t5-l3-r1/`。P6-3 无迁移；预览仍 P6-2 树 `8678b275`（`/cycle-counts` 200、schema 57/末条 057、指纹 126/4637/1393.1562 未变）；**不可合并、未合并/未 push**，须测试修复落新 SHA + 第 2 次 L3（须用户批准）。详见 `P6_3_ACCEPTANCE.md`、`E2E_FLAKE_LEDGER` R37、`.local/p6-3-test-ledger.md` §1。
2026-12-08 P6-3 第 2 次 L3 与用户性能例外：T6 `59b1667e`（仅 `product-code-hidden` 测试 +3/−1：`/stock/query?product=<唯一商品名>` 先过滤再断言，UUID 断言未放宽）修复 R1。T7 `59b1667e` 第 2 次常规 L3：单测 **1011/1011（exit 0，58.8 分钟）**；E2E **主 474/477（3 failed：b6i4 58 ms、list-ux inbound/outbound 51/51 ms，flaky 0，exit 1，60.3 分钟）+ 目录 20/20（exit 0，6.3 分钟）**，总 exit 1；隔离两条 spec ×5 共 20 次 **9 passed / 11 failed**，归类环境/性能阈值（FL-09 同族，新增 FL-20 观察）。**用户 2026-12-08 按 1–8 ms 性能/环境例外接受，P6-3 验收计为通过；原始 474/477 保留、不写成全绿、FL 不关闭、阈值不改。** 失败冻结 `.local/evidence/p6-3-t7-l3-r2/`。P6-3 无迁移；预览仍 P6-2 树 `8678b275`（health/`/cycle-counts` 200、schema 57/末条 057、指纹 126/4637/1393.1562 未变）；**未合并/未 push，合并需用户另行明确批准**。详见 `P6_3_ACCEPTANCE.md`、`E2E_FLAKE_LEDGER` R38、`.local/p6-3-test-ledger.md` §2。

2026-12-08 P6-3 合并收口：L3 单测 1011/1011、E2E 主 474/477（3 条 1–8ms longtask 用户例外）、目录 20/20；合并 master 7c16e0f9 并 push；Web-only 无迁移；预览重建 P6-3 head 3f37beee；/cycle-counts 200；下一批 P6-4+P6-5 一个发布单元。

2026-12-08 P6-4+P6-5 合并发布单元 requirements 门禁：T1 在干净工作区 `.local/p6-4-5-work`、分支 `codex/p6-4-5-stock-details`（起点 master `e1fa431c`）登记——P6-4 重做已有隐藏 `/cycle-counts/:id` 详情/读数（4 KPI/状态信息条/未盘-已盘-有差异/零账面标签/唯一主操作/作废进更多/读数按完整行身份刷新 + 新增只读 `lines/by-key`）；P6-5 新增两条隐藏路由 `/stock/warehouses/:code`、`/stock/products/:code`（KPI/表/库龄/最近变动/待发/件重桶/调整入口，不新增侧栏）；**最终 36 path/14 hideInMenu/20 侧栏/5 报表**；无迁移（下一号 058 不动）、无库存写链/锁语义/权限扩展。同时登记 **P6 组级 L3 规则**（P6G-1…P6G-10）：子批只做冒烟+定向验证；所有子批完成后在包含 P6-1～P6-5 累计代码的 P6 合并候选 SHA 上跑一次完整组级 L3；closeout 文档必须在候选 SHA 内，L3 通过后不得再追加提交；失败精准重跑/新 SHA 完整 L3；repeat5 不覆盖首次失败。详见 `P3_0E_SPEC` §17、`STOCK_MODULE_REDESIGN_PROPOSAL` §18、`DECISION_LOG` P64-*/P65-*/P6G-*、`TEAM_TEST_GOVERNANCE` §15、`PAGE_INVENTORY`、`WEB_UX_SPEC` §14.9/§14.10。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-09 P7 总览组（P7-1 工作台 + P7-2 数据看板）requirements 门禁：T1 在干净工作区 `.local/p7-work`、分支 `codex/p7-overview-pages`（起点 master `ab5fa4b3`，P6 已完成）登记两页最终态——工作台（今天先处理摘要条、4 KPI 仅今日收发带 14 天迷你线、待办 2×2 每组 3 条 + 查看全部 N、组标题各带筛选、14 天趋势 Y 轴吨刻度 + X 轴 1440 7–8/1280 5–6、最近 5/车号 6 + 查看全部、专用空态、六区块骨架、数据行 + `ⓘ`、零供应商）与数据看板（本期 4 KPI + 一句结论由 `comparison`/`aging` 派生、每块一行元数据、两列重排、Top 前 5（1440 三列/1280 两列）、库龄/周转 120px 紧凑、按星期负载 7 柱 + 折叠 183 日热力、单据时效紧凑、统计方式文案、刷新不改 URL）；**保持 36 path/14 hideInMenu/20 侧栏/5 报表分析**，Web-only、不新增 API/契约/迁移/路由/侧栏/权限（必须新增 API 时停下报告）；登记 **P7 组级 L3 与候选冻结**（P7G-1…P7G-10）。详见 `OVERVIEW_PAGES_REDESIGN` §9、`WORKBENCH_SPEC`「P7 总览两页最终态」、`WEB_UX_SPEC` §14.11/§14.12、`DECISION_LOG` P7G-*/P71-*/P72-*、`IMPLEMENTATION_PLAN`「P7-1 + P7-2」、`PAGE_INVENTORY` 行 01/02。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-09 P8 入库/出库页面 v3 合并发布单元 requirements 门禁：T1 在干净工作区 `.local/p8-work`、分支 `codex/p8-inbound-outbound`（起点 master `d01b3505`，P7 release unit r2 已合并）登记——P8-L 列表与预览（细列/冻结/列设置/序号 48px 左固定/日期完整年份与快捷/状态 tabs+count/全量 summary/批量栏替换结果条/双击与 Space 预览/Enter 详情/滚动恢复/未识别；API `summary`/`statusCounts`/`batch-preview`）、P8-F 表单与基础资料（1440 三列/1280 两列、分组/行号/吸底/草稿/提交锁/行内校验、owner 过滤/切换确认/批次新建/件重/640px 抽屉/联系档案/50 行）、P8-D 详情与确认（入库唯一吸底确认；出库唯一吸底开始/确认本次发货；840px 逐行确认；短关/更正/撤销进更多；1280 单栏；两页分别截图/验收）；**保持 36 path/14 hideInMenu/20 侧栏/5 报表**，**无页面路由/侧栏/权限点/迁移**（057 不动），API 只新增列表 `summary`/`statusCounts` 与只读 `batch-preview`，不改库存写链/确认口径/权限。同时登记 **P8 组级 L3 规则（P8G-1…P8G-10）**：子批只做冒烟+定向（契约路径触发 all 时用合同定向 spec 集）；组末在含 P6+P7+P8 累计代码的候选 SHA 上跑一次完整组级 L3；closeout 文档入候选、L3 通过后不再追加提交（含 docs）；失败精准重跑/新 SHA 完整 L3；repeat5 不覆盖首次失败；L3 通过 ≠ FL 关闭 ≠ 可合并。详见 `INBOUND_OUTBOUND_LIST_REDESIGN` §14、`INBOUND_OUTBOUND_TEAM_ALIGNMENT` §6、`INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN` §6、`PAGE_REDESIGN_SPEC`「入出库列表/表单/详情 P8 最终态」、`WEB_UX_SPEC` §14.13、`DECISION_LOG` P8L-*/P8F-*/P8D-*/P8A-*/P8G-*、`IMPLEMENTATION_PLAN`「P8 入库/出库页面 v3」、`PAGE_INVENTORY` 行 16–22、`TEAM_TEST_GOVERNANCE` §17、`AGENTS.md`「P8 组级 L3 与合并候选冻结」。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-09 P8 入出库组合并发布单元实现、子批 L2/评审/设计审计与组级候选收口：P8-L `eac4ad6c`（列表/预览/列序/日期快捷/tabs+count/全量 summary/批量栏替换/预览与返回恢复）、P8-F `ec43040b`（入库登记/新建编辑出库、双宽、分组/行号/吸底/草稿/提交锁、下拉/批次/件重/640px 抽屉/联系档案/50 行）、P8-D `eb011ac1`（入库唯一吸底确认；出库唯一吸底开始/确认本次发货；840px 逐行确认；短关/更正/撤销进更多；1280 单栏），加 `9532557c`/`bb6bd359`/`01454156`/`f3f340d8`/`33f1000b`/`0e297c79`/`e9a366a9`/`093d941c`/`099e945f`；T2 后端 `0b614514` 增列表 `summary`/`statusCounts`（同查询快照、facet 排除、失败降级 + `summaryReason` + logger）与只读 `POST /web/lifecycle/batch-preview`（1–50、逐单资格/token/数量/原业务日/原因；批量撤销逐单事务/幂等/部分成功不变）。**保持 36 path/14 hideInMenu/20 侧栏/5 报表，迁移 057，无页面路由/侧栏/权限点/写链变化。** 验证：T18 L2 pass（preflight/build 0、P8 API 5/5、合同 E2E 8/8、定向 44 spec 161/161 `retries=0`、1440/1280）、T20/T22 复核 pass、T10/T14 设计理念审计 PASS（B1/B2/H1–H5 关闭，无 blocker/high/principle gap）；B7d/V4 测试侧 flaky 入正式台账，FL-09 保持 OPEN。T9 closeout docs 入 P8 分支后由 `master@d01b3505` 重建候选 `--no-ff` 合并（含 P6+P7+P8 累计），在候选 SHA 上跑**一次**完整组级 L3（P8G-4；数字/证据只落 `.local`）；通过后候选冻结、不追加提交（含 docs）；**未合并/未 push，合并与预览需用户明确批准；L3 通过 ≠ FL 关闭 ≠ 可合并**。验收 `P8_ACCEPTANCE.md`、`DECISION_LOG` P8C-1…P8C-6、`E2E_FLAKE_LEDGER` P8 段。

2026-12-09 设计理念审计门禁（生效）：按用户确认，后续所有 P 组/发布单元在组级 L3 前必须做设计理念审计——参考图是参考不是像素标准，按 aligned/acceptable deviation/principle gap 三类判定；只有 principle gap 阻断 L3/合并，acceptable deviation 记录理由与影响，principle gap residual 须用户明确批准；审计由非实现者执行，报告 `.local/<组>-visual-audit.md`、证据 `.local/evidence/<组>-visual/`（不进 Git）。P8 由 T10 先例执行（B1/B2/H1/H2 未关闭前 T9 阻断）；P9（6 报表 + 对账单）在组级 L3 前逐页审计；P10 及后续组适用；P7 已合并页面在 P9 组级 L3/Web 全页面验收前补审，不回滚 P7 合并。禁止为“像参考图”引入新 UI 库/字体、随意改设计系统或像素级返工。详见 `AGENTS.md`「设计理念审计（组级门禁）」、`TEAM_TEST_GOVERNANCE` §18、`DECISION_LOG` DA-1…DA-10。**只改文档，未写产品代码/测试/迁移，未合并/未 push。**

2026-12-09 P8 组级 L3 R1 失败、测试对齐与 R2：候选 `24ed91e4` 上完整单测通过；完整 E2E 主套件 17 条失败、目录 20/20 → L3 未通过。失败冻结 `.local/evidence/p8-l3/`；逐条隔离为 15 条测试漂移（P8 规格变更旧 spec 未同步：明细事实 3→4、表单分组标题、状态 chips→tabs、发货明细 1100/140、入库页脚、列表 mock 缺 summary/statusCounts、切货主确认、车号 match=exact 提示、列表量>200）与 2 条既有 FL-05/FL-09，无新增产品缺陷。测试对齐 `358f772d`（仅 `tests/e2e/`，10 files +46/−28，未删断言/未放宽阈值/未加 retries）。按 P8G-5/6/8 重建候选 `codex/p8-inbound-outbound-candidate-r2` 并重做完整组级 L3；R2 数字/证据只落 `.local`。**未合并/未 push；L3 通过 ≠ FL 关闭 ≠ 可合并。** 详见 `P8_ACCEPTANCE` §3.2/§4 R14、`E2E_FLAKE_LEDGER` P8 段、`DECISION_LOG` P8C-7。

2026-12-09 P8 组级 L3 R2/R3 未通过、T23 与用户批准第 4 次 L3：R2 `9755fe51` 唯一失败为 p5-2 owner 目录首屏/共享状态（夹具搜索 `a550701c`）；R3 `2ad4cf44` 单测 1023/1024，唯一失败 p5-2-trip-date-correction 全局命名锁 409（单独 3/3），T23 快照夹具 `a157457c`/`e309be31`。用户批准 B：R4 候选执行第 4 次完整 L3，失败不再自动第 5 次；未合并/未 push。

2026-12-10 P9 报表分析组 requirements 门禁：T1 在干净工作区 `.local/p9-work`、分支 `codex/p9-reports`（起点 `master 60a55bc2`，P8 已完成）登记——6 报表 + `/statements` 独立第 7 入口；实测基线 **36 path/14 hideInMenu/20 侧栏/5 报表**，目标 **38/14/22/7**（收发存/流水/盘点差异新增，`/reports/monthly` 隐藏重定向，退役隐藏 `/stock/journal` 页面路由）；API kinds、`groupBy`、`accuracy`、`emptyReason`、`viewToken`/同快照、流水复用 `/web/stock/journal`；无迁移、不改库存/对账写链/权限；报表收藏星移除、无 tabs/报表中心/批次页。P7 工作台/看板补审完成：两页 aligned、无 principle gap、2 条 acceptable deviation 转后续 UI 清理（`.local/p9-visual-audit.md`）。同时登记 **P9 组级 L3 与候选冻结（P9R-1…P9R-9）**：子批只做冒烟+定向；组末在含 P6+P7+P8+P9 累计代码 + closeout docs 的候选 SHA 上跑一次完整组级 L3；L3 后不追加提交（含 docs）；失败精准重跑/新 SHA 完整 L3；L3 通过 ≠ FL 关闭 ≠ 可合并。详见 `REPORTS_PAGE_SPEC` §0、`REPORTS_UI_OPTIMIZATION_PLAN` §11、`WEB_UX_SPEC` §14.14、`IMPLEMENTATION_PLAN`「P9 报表分析」、`PAGE_INVENTORY` P9 注、`TEAM_TEST_GOVERNANCE` §19、`AGENTS.md`「P9 组级 L3 与合并候选冻结」。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-10 P9 报表分析组实现与候选收口：T2 后端/契约 `40ea6a14`、T3 P9-1 `df21b237`、T4 P9-2 `d3d7abdb`、T5 P9-3 `f72282fd`、T10 monthly 过渡删除 `b4497df8`、T11/T12 依据链接 `9fbc4af6`、T13/T14 F-01…F-08 `8531c3d2`、T15/T16 F1–F4 `530e0d2b`、T17/T18 N-01…N-04 `5c20918c`；最终子批 HEAD `5c20918c`。六报表 + `/statements` 独立保留；实测 **38 path / 14 hideInMenu / 22 侧栏 / 7 报表**；`apps/api/migrations` 114 个文件与 master 零 diff（最新 057）；无库存/对账写链、无权限点、无新 UI/图表库。T7/T16 后端评审、T8/T14/T18 Web 与六页设计审计均通过（principle gap 0；N-05 图表页首屏 <4 行/§0.2/§0.5 文字与 N-06 count-variance 1280 固定列过宽为 low acceptable deviation）。T9 从 `master@60a55bc2` 建候选 `codex/p9-candidate`，`--no-ff` 合并 `codex/p9-reports`（合并提交 `acaf7d96`）并加入 closeout docs，在候选 SHA 上跑**一次**完整组级 L3（主/目录分别、`retries=0`、`workers=1`；数字/证据只落 `.local`）；候选冻结、**未合并/未 push**；合并与预览需用户明确批准。**L3 通过 ≠ FL 关闭 ≠ 可合并。** 详见 `P9_ACCEPTANCE.md`、`DECISION_LOG` P9R-10…P9R-13、`E2E_FLAKE_LEDGER` P9 段。

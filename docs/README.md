# 文档索引与权威顺序（docs/README.md）

> **状态：2026-12-06 按 docs 治理重写为「当前活动索引」；Phase 1–4d 已归档 125 个文档，归档候选清零；`TEST_PREFLIGHT_ACCEPTANCE` 复核后保留 ACTIVE。** 本页只列权威/现行文档与归档入口；历史验收、旧设计、旧审计、旧计划不在此逐份展开，统一由 [archive/INDEX.md](archive/INDEX.md) 索引；**候选 0、删除 0**。盘点数字、分类、建议归档/删除与链接影响见 [DOC_GOVERNANCE_AUDIT.md](DOC_GOVERNANCE_AUDIT.md)。
>
> 文档状态不等于代码状态：代码完成、构建通过、L0–L3 验证、设备/生产验收分别记录，最终以 [PRODUCT_MASTER.md](PRODUCT_MASTER.md) §5/§7、[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) 与各批验收记录为准。
>
> **不写死会漂移的路由/侧栏数**：页面与入口数量以 [PAGE_INVENTORY.md](PAGE_INVENTORY.md) §2 的当时核对值为准；本页不固化旧数字，也不把某次核对的计数当作长期常量。

## 1. 权威顺序（冲突时从上到下）

1. `AGENTS.md`（项目硬约束；含 L0/L1/L2/L3、团队测试预算与防重跑）。
2. [DOMAIN_RULES.md](DOMAIN_RULES.md)（业务规则总纲）。
3. [UX_STANDARDS.md](UX_STANDARDS.md)（文案、格式、图标、无硬编码、操作舒适度）。
4. [WEB_UX_SPEC.md](WEB_UX_SPEC.md)（全局交互、操作分层、选择、查询抽屉）。
5. [REPORT_SPEC.md](REPORT_SPEC.md)（报表会计口径与不可验证规则；算术优先于页面示例，仍服从 DOMAIN）。
6. 各模块/页面规格（`*_SPEC.md`、`*_PAGE_SPEC.md`）与当前批次规格（`P*_SPEC.md`）。
7. 历史验收/旧设计与旧计划：只在 [archive/INDEX.md](archive/INDEX.md) 追溯，**不作为当前规则依据**。

页面规格与 `UX_STANDARDS` 冲突时，以 `UX_STANDARDS` 为准；同一规则只保留一处权威，其他文档引用不重复定义。

## 2. 权威来源（同一类规则只看一处）

| 规则类型 | 只看这份 |
|---|---|
| 业务规则（更正、日期、发货、盘点、取样、对账文档） | [DOMAIN_RULES.md](DOMAIN_RULES.md) |
| 文案、错误提示、语言、格式、图标、防重复 | [UX_STANDARDS.md](UX_STANDARDS.md) |
| 间距、字号、颜色、栅格、卡片、响应式 | [VISUAL_SPEC.md](VISUAL_SPEC.md) |
| 操作入口、选择、查询抽屉、详情多入口 | [WEB_UX_SPEC.md](WEB_UX_SPEC.md) |
| 报表算术与对账等式 | [REPORT_SPEC.md](REPORT_SPEC.md) |
| 测试层级（L0/L1/L2/L3）、L3 失败诊断与重跑纪律、团队测试预算、flaky 关闭标准 | `AGENTS.md`「验证与证据」+ [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) + [DECISION_LOG.md](DECISION_LOG.md) TB-1…TB-13/TG-1…TG-12 |
| 某条决定是否还有效 | [DECISION_LOG.md](DECISION_LOG.md) |
| 页面/路由/侧栏清单与当前计数 | [PAGE_INVENTORY.md](PAGE_INVENTORY.md) §2 |
| 产品状态与下一步 | [PRODUCT_MASTER.md](PRODUCT_MASTER.md) §5/§7 + [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) |

## 3. 当前活动文档

### 3.1 治理、入口与台账

| 文档 | 作用 |
|---|---|
| [PRODUCT_MASTER.md](PRODUCT_MASTER.md) | 产品总纲：定位、角色、业务闭环、状态矩阵、已确认决策与路线图；产品导航入口 |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | 批次表、实施进度、未决项与验证要求（实时更新） |
| [DECISION_LOG.md](DECISION_LOG.md) | 决策台账：生效/已废弃/待定与落点；开工前必查 |
| [PAGE_INVENTORY.md](PAGE_INVENTORY.md) | 页面清单矩阵、路由/侧栏计数与「增强 vs 新建路由」判定；数字以该文当时核对值为准 |
| [AUDIT_FINDINGS.md](AUDIT_FINDINGS.md) | 验收问题台账：历次审计发现、状态、归属批次与待办 |
| [E2E_FLAKE_LEDGER.md](E2E_FLAKE_LEDGER.md) | E2E flaky 台账：首跑/重试/隔离/repeat5、关闭标准与历史轮次 |
| [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) | 团队测试预算与防重跑：角色层级、L2/L3 清单、失败隔离、串行单跑者、测试台账 |
| [DOC_GOVERNANCE_AUDIT.md](DOC_GOVERNANCE_AUDIT.md) | 2026-12-06 docs 盘点、分类、归档/删除建议、链接影响与执行顺序 |
| [archive/INDEX.md](archive/INDEX.md) | 归档索引：历史验收/旧设计/已取代文档的状态、替代与禁止删除规则；Phase 1–4d 已登记 125 个 |

### 3.2 业务规则、标准与跨模块规格

| 文档 | 作用 |
|---|---|
| [DOMAIN_RULES.md](DOMAIN_RULES.md) | 业务规则总纲：时间/业务月、数量更正、入出库异常、趟次、取样、报表与对账 |
| [UX_STANDARDS.md](UX_STANDARDS.md) | 文案映射、数值格式、图标、配置默认、错误提示、界面语言、数据联想、防重复提交、评审清单 |
| [VISUAL_SPEC.md](VISUAL_SPEC.md) | 全局视觉与布局：栅格、间距、字号、卡片、表格、表单、响应式 |
| [WEB_UX_SPEC.md](WEB_UX_SPEC.md) | 全局交互与查询：操作分层、选择、查询抽屉、表单保护、页面地图 |
| [REPORT_SPEC.md](REPORT_SPEC.md) | 报表会计口径、期间/重述、不可验证规则 |
| [OUTBOUND_FACT_SPEC.md](OUTBOUND_FACT_SPEC.md) | 出库事实来源：人工实发为准、扫码只预填、单位换算与多行分配 |
| [B5C_SPEC.md](B5C_SPEC.md) | 出库分批发货：发货记录、短关、溢发、打印与更正衔接 |
| [PRINT_SPEC.md](PRINT_SPEC.md) | 打印子系统：模板、别名、打印记录、对账单打印边界（B9 未解冻部分为设计口径） |
| [DEVICE_ENDPOINT_SPEC.md](DEVICE_ENDPOINT_SPEC.md) | PDA 与微信小程序功能对等、离线/在线、作业结果回传与 Web 唯一确认 |
| [MULTI_OWNER_SPEC.md](MULTI_OWNER_SPEC.md) | 多货主模式正式规格：货主化、SKU/批次、双层库存、行锚点、条码、自定义字段与迁移 |
| [MULTI_USER_SPEC.md](MULTI_USER_SPEC.md) | 基础双角色 admin/operator、账号管理、路由守卫与审计边界 |
| [NUMBERING_SPEC.md](NUMBERING_SPEC.md) | 单据号与主数据编码规则、容量与切换重编 |

### 3.3 页面与模块规格

| 文档 | 页面/模块 |
|---|---|
| [PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md) | Web 页面改版总规格：Layout、路由落位、交互与判定规则 |
| [WORKBENCH_SPEC.md](WORKBENCH_SPEC.md) | 工作台 + 数据看板 |
| [STOCK_PAGE_SPEC.md](STOCK_PAGE_SPEC.md) | 库存概览/查询/截止库存与流水 |
| [STOCKTAKE_SPEC.md](STOCKTAKE_SPEC.md) | 库存盘点 |
| [STOCK_GROUP_V2_SPEC.md](STOCK_GROUP_V2_SPEC.md) · [P17_ACCEPTANCE.md](P17_ACCEPTANCE.md) | 库存组全量改版（P17）唯一施工合同与验收：11 页、24 规则、冲突处置、契约/导出、验收矩阵、候选/L3 流程 |
| [REPORTS_PAGE_SPEC.md](REPORTS_PAGE_SPEC.md) | 报表页面规范 |
| [CATALOG_PAGE_SPEC.md](CATALOG_PAGE_SPEC.md) | 条码目录 |
| [MASTER_DATA_SPEC.md](MASTER_DATA_SPEC.md) | 基础资料（商品/分类/仓库/客户/货主/车辆/字段配置） |
| [AUDIT_PAGE_SPEC.md](AUDIT_PAGE_SPEC.md) | 操作记录 |
| [OPS_PAGES_SPEC.md](OPS_PAGES_SPEC.md) | 消息中心 / 系统维护 / 个人中心 |
| [PDA_SCAN_SPEC.md](PDA_SCAN_SPEC.md) | PDA 连续扫码、离线补传与作业结果边界 |
| [CUTOVER_PLAN.md](CUTOVER_PLAN.md) | 切换方案：期初库存、主数据重编、单号切点、校验与回滚 |

### 3.4 当前与近期批次规格

| 批次/主题 | 规格 | 说明 |
|---|---|---|
| **P5-2 跨月余量与货主对账单（当前）** | [P5_2_SPEC.md](P5_2_SPEC.md) · [P5_2_DESIGN.md](P5_2_DESIGN.md) | 业务月月单、v1/vN、快照重印、趟级日期更正、硬关账 `unposted`/`carryover` 分离；`/statements` 独立第 7 入口 |
| P5-1 趟次/改货/余量 | [P5_1_SPEC.md](P5_1_SPEC.md) | 已交付；趟次、计划变更、结束行待发、待归行、待补重量 |
| P5-0 实账一致性 | [P5_0_SPEC.md](P5_0_SPEC.md) | 已交付；四态实发、归行、盘盈归属、工作台口径 |
| P5-3 货主能力档案/独立目录 | [P5_3_SPEC.md](P5_3_SPEC.md) | 待实施；货主字段/搜索/计量/目录隔离 |
| P5 交接 | [P5_HANDOVER_REGISTER.md](P5_HANDOVER_REGISTER.md) | P5-0…P5-3 顺序、验收例与待定项 |
| P3 库存底座/桶层 | [P3_0D_SPEC.md](P3_0D_SPEC.md) · [P3_0E_SPEC.md](P3_0E_SPEC.md) · [P3_1_SPEC.md](P3_1_SPEC.md) · [P3_2_SPEC.md](P3_2_SPEC.md) · [P3_3A_SPEC.md](P3_3A_SPEC.md) · [P3_3B_SPEC.md](P3_3B_SPEC.md) · [P3_3B2A_SPEC.md](P3_3B2A_SPEC.md) · [P3_3B2B1_SPEC.md](P3_3B2B1_SPEC.md) · [P3_3B2B2_SPEC.md](P3_3B2B2_SPEC.md) · [P3_3B2B3_SPEC.md](P3_3B2B3_SPEC.md) · [P3_3B2C_SPEC.md](P3_3B2C_SPEC.md) | 会计期间/关账、异常包/循环盘点、聚合键、`StockBalance`、批次/等级、件重桶、切换 |
| P2 主数据/字段 | [P2_SPEC.md](P2_SPEC.md) · [P2_6_SPEC.md](P2_6_SPEC.md) | 商品/SKU、批次/等级、字段配置、Excel 导入 |
| P1 货主底座/过滤 | [P1_1_OWNER_BASE_SPEC.md](P1_1_OWNER_BASE_SPEC.md) · [P1_2_OWNER_FILTER_SPEC.md](P1_2_OWNER_FILTER_SPEC.md) | 货主表/默认货主/回填、页面与 API 过滤 |
| B6i 导出/性能 | [B6I_1_EXPORT_SPEC.md](B6I_1_EXPORT_SPEC.md) · [B6I_2_PERFORMANCE_SPEC.md](B6I_2_PERFORMANCE_SPEC.md) · [B6I_3_PERFORMANCE_SPEC.md](B6I_3_PERFORMANCE_SPEC.md) · [B6I_4_PERFORMANCE_SPEC.md](B6I_4_PERFORMANCE_SPEC.md) | 导出与列表/查询性能口径 |

### 3.5 当前计划、设计与交接输入（非验收权威）

> 以下为**当前/后续批次的计划或设计输入**，可指导排期与设计，但未写入规格/台账前不等于生效规则。

| 主题 | 文档 |
|---|---|
| 库存组 P6 | [STOCK_GROUP_UI_OPTIMIZATION_PLAN.md](STOCK_GROUP_UI_OPTIMIZATION_PLAN.md) · [STOCK_MODULE_TEAM_ALIGNMENT.md](STOCK_MODULE_TEAM_ALIGNMENT.md) · [STOCK_MODULE_REDESIGN_PROPOSAL.md](STOCK_MODULE_REDESIGN_PROPOSAL.md) · [STOCK_MODULE_VISUAL_REFERENCES.md](STOCK_MODULE_VISUAL_REFERENCES.md) |
| 总览 P7 | [OVERVIEW_UI_OPTIMIZATION_PLAN.md](OVERVIEW_UI_OPTIMIZATION_PLAN.md) · [OVERVIEW_PAGES_TEAM_ALIGNMENT.md](OVERVIEW_PAGES_TEAM_ALIGNMENT.md) · [OVERVIEW_PAGES_REDESIGN.md](OVERVIEW_PAGES_REDESIGN.md) |
| 入库/出库 P8 | [INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN.md](INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN.md) · [INBOUND_OUTBOUND_LIST_REDESIGN.md](INBOUND_OUTBOUND_LIST_REDESIGN.md) · [INBOUND_OUTBOUND_TEAM_ALIGNMENT.md](INBOUND_OUTBOUND_TEAM_ALIGNMENT.md) |
| 报表 P9 | [REPORTS_UI_OPTIMIZATION_PLAN.md](REPORTS_UI_OPTIMIZATION_PLAN.md) |
| 系统管理/账号 P12 | [SYSTEM_MGMT_P12_PLAN.md](SYSTEM_MGMT_P12_PLAN.md) · [SYSTEM_MGMT_DEV_HANDOFF.md](SYSTEM_MGMT_DEV_HANDOFF.md) · [SYSTEM_MANAGEMENT_GROUP_REVIEW.md](SYSTEM_MANAGEMENT_GROUP_REVIEW.md) · [WEB_SHELL_REVIEW.md](WEB_SHELL_REVIEW.md) · [WEB_SIDEBAR_COLLAPSE_ANALYSIS.md](WEB_SIDEBAR_COLLAPSE_ANALYSIS.md) · [ACCOUNT_IDENTITY_SPEC.md](ACCOUNT_IDENTITY_SPEC.md) · [PDA_PERSISTENT_LOGIN_SPEC.md](PDA_PERSISTENT_LOGIN_SPEC.md) · [MINIAPP_ACCOUNT_BINDING_SPEC.md](MINIAPP_ACCOUNT_BINDING_SPEC.md) |
| 小程序 P13 | [WECHAT_MINIAPP_P13_PLAN.md](WECHAT_MINIAPP_P13_PLAN.md) · [WECHAT_MINIAPP_DEV_HANDOFF.md](WECHAT_MINIAPP_DEV_HANDOFF.md) · [WECHAT_MINIAPP_DEEP_REVIEW.md](WECHAT_MINIAPP_DEEP_REVIEW.md) · [MINIAPP_STACK_DECISION.md](MINIAPP_STACK_DECISION.md) |
| Web 全局优化 | [WEB_FINAL_OPTIMIZATION_PLAN.md](WEB_FINAL_OPTIMIZATION_PLAN.md) |
| 循环盘点/异常包设计 | [CYCLE_COUNT_EXCEPTION_REDESIGN.md](CYCLE_COUNT_EXCEPTION_REDESIGN.md) · [CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md](CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md) |
| P5 主交接/审查 | [MULTI_OWNER_WORKFLOW_PROPOSAL.md](MULTI_OWNER_WORKFLOW_PROPOSAL.md) · [MULTI_OWNER_CAPABILITY_AUDIT.md](MULTI_OWNER_CAPABILITY_AUDIT.md) · [WEB_OPERATIONS_DESIGN_REVIEW.md](WEB_OPERATIONS_DESIGN_REVIEW.md) |
| 双端设计评审 | [HANDHELD_PAGE_REVIEW.md](HANDHELD_PAGE_REVIEW.md) · [HANDHELD_CHANGE_VERIFICATION.md](HANDHELD_CHANGE_VERIFICATION.md) · [HANDHELD_STORYBOARD.html](HANDHELD_STORYBOARD.html) · [WECHAT_DISPATCH_PREVIEW.html](WECHAT_DISPATCH_PREVIEW.html) |

### 3.6 归档与只读参考

| 位置 | 说明 |
|---|---|
| [archive/INDEX.md](archive/INDEX.md) | 历史验收/验证/回归、已完成批次设计、旧计划/旧审计、已被取代文档的归档索引；**Phase 1–4d 已归档 125 个，候选 0** |
| `docs/references/` | 旧项目/旧设计只读参考（136 个文件），禁止作为当前实现依据；其中 `references/handoff/figma/` 为废弃设计 |
| `docs/api/ENDPOINTS.md`、`docs/api/openapi.json` | 后端契约生成物/API 清单，随 `npm run openapi` 更新；不是业务规则 |

## 4. 文档状态与维护规则

1. **ACTIVE**：现行权威、当前批次规格或当前计划/设计输入；链接列入 §3。
2. **ARCHIVE**：历史验收、旧设计、旧审计、旧计划；迁入 `docs/archive/` 后由 [archive/INDEX.md](archive/INDEX.md) 索引。**Phase 1–4d 已移动 125 个，候选 0；`TEST_PREFLIGHT_ACCEPTANCE` 保留 ACTIVE。**
3. **SUPERSEDED**：已被明确取代的整份文档（如 `UI_SPEC.md`、`./archive/superseded/UI_DESIGN_PLAN.md`）；保留历史，必须标注替代文档。`UI_SPEC` 已归档到 `archive/superseded/`。
4. **REFERENCE**：`docs/references/` 与生成的 API 文档；只读，不参与当前规则。
5. **WIP**：主工作区未跟踪的 HTML/JS/CSS 预览；只在 [DOC_GOVERNANCE_AUDIT.md](DOC_GOVERNANCE_AUDIT.md) 列建议，不放入 docs 索引、不移动。
6. 新增/改名/移动/删除文档时，**先改本页与 archive/INDEX，再改文件**；移动后必须更新所有入链，不得留断链。
7. **不删除历史验收/变更证据**；删除或整份归档必须用户明确批准并记录在 [DOC_GOVERNANCE_AUDIT.md](DOC_GOVERNANCE_AUDIT.md)。
8. 不新增第 5 份 UI 规范：UI 约束只放 `UX_STANDARDS.md` 与 `WEB_UX_SPEC.md`；新规则优先写入现有权威文档，治理/索引文档例外。
9. 文档中的代码完成、构建通过、L0–L3、设备/生产验收必须分开写；历史批次的验收数字不回填、不改写。

## 5. 维护检查

- 本页新增链接必须指向存在的文件；改动后检查相对链接（`git diff --check` 不能替代链接检查）。
- 路由/侧栏/页面数量不在本页写死；以 [PAGE_INVENTORY.md](PAGE_INVENTORY.md) §2 的核对值为准。
- 归档/移动/删除前先跑 [DOC_GOVERNANCE_AUDIT.md](DOC_GOVERNANCE_AUDIT.md) 中的 inbound 引用检查，列出受影响链接与替代文档。
- 历史验收记录只增不改；`archive/INDEX.md` 的「已归档清单」已登记 Phase 1–4d 的 125 个。

## 6. 修订记录

- 2026-12-06：按 docs 治理第一步，将 README 由历史堆积索引重写为当前活动索引；只列 ACTIVE 文档与 archive/API/references 指针；删除写死的路由/侧栏计数与已完成 B1–B8 状态表，改由 `PAGE_INVENTORY`/`PRODUCT_MASTER`/`IMPLEMENTATION_PLAN` 提供；增加文档状态、归档与禁止删除历史证据规则。**未移动/删除任何文件；未改产品代码/测试/迁移；不合并/不 push。**
- 2026-12-06（T12）：Phase 1 归档 5 个零引用文档到 `docs/archive/acceptance/`；README 的归档状态由「未移动」改为「Phase 1 已移动 5 个、其余未移动」；未删除文件、未改产品代码/测试/迁移、不合并/不 push。
- 2026-12-06（T13）：Phase 2/3 归档 12 个文档到 `docs/archive/acceptance|design|plans|superseded/`；同步相关文档的入链与文字路径；README 状态改为「Phase 1+2+3 已归档 17 个、其余 109 个未移动」；未删除文件、未改产品代码/测试/迁移、不合并/不 push。
- 2026-12-06（T14）：Phase 4a 归档 25 个低风险 acceptance 到 `docs/archive/acceptance/`；同步 7 个 ACTIVE 文档的 37 处入链；README 状态改为「Phase 1–4a 已归档 42 个、其余 84 个未移动」；未删除文件、未改产品代码/测试/迁移、不合并/不 push。
- 2026-12-06（T15）：Phase 4b 归档 25 个 acceptance（nonAcc≤2）；同步 `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER` 入链、1 条 archive/design 旧链与 `INBOUND_OUTBOUND_TEAM_ALIGNMENT` 文字路径；README 改为「Phase 1–4b 已归档 67 个、其余 59 个未移动」；未删除文件、未改产品代码/测试/迁移、不合并/不 push。
- 2026-12-06（T16）：Phase 4c 归档 26 个 acceptance（nonAcc=3/4）；同步 `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`DECISION_LOG`/`PAGE_REDESIGN_SPEC` 及 P1/P2/P3 规格入链与文字路径；README 改为「Phase 1–4c 已归档 93 个、其余 33 个未移动」；未删除文件、未改产品代码/测试/迁移、不合并/不 push。
- 2026-12-06（T17）：Phase 4d-a 逐份评估高风险 5 个；移动 `ACCEPTANCE`、`WEB_LOADING_STATE_ACCEPTANCE`、`P3_0_ACCEPTANCE`、`P5_1_DESIGN`，`TEST_PREFLIGHT_ACCEPTANCE` 复核后保留 ACTIVE；README 改为「Phase 1–4d-a 已归档 97 个、其余 28 个未移动」；未删除文件、未改产品代码/测试/迁移、不合并/不 push。
- 2026-12-06（T18）：Phase 4d-b 归档最后 28 个（17 acceptance/regression +5 design +5 plans + `UI_DESIGN_PLAN` superseded）；归档候选清零 125/0；`TEST_PREFLIGHT_ACCEPTANCE` 保留 ACTIVE；未删除文件、未改产品代码/测试/迁移、不合并/不 push。

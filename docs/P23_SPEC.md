# P23 资料与配置组专项整改与视觉重构（规格）

> **状态（2026-12-18 L3 R3 后，T1 t52，docs-only；L3 R3 未通过/不满足“仅 FL-09 与/或 FL-05”交付口径）**：用户 2026-12-17 委托；18 项 MC-01…18 全部整改并由独立评审/验证关闭（T8 t18/t22/t26/t28/t33/t34/t37/t41 pass；待用户验收，不写验收通过）；A-01/S1–S3 关闭；G-01 10% 同规格偏离不纳入（既有规格缺口，最终用户报告单列）/G-02/G-03 登记；M-01 多货主映射口径关闭（映射机制不变；新映射/迁移/全量增量/Excel 未实现、待用户/设计确认）；Waves 0–5 完成；T7 最终 L2 通过（t38 等效 136/136、31/31；t42 39/39）；T9 审计 t30 needs_revision（PG-1）→t43 复评 pass、principle gap=0（PG-1 closed）；AD-1/AD-6/AD-7 残余待用户知悉（如坚持另议，不阻断本次 L3）；最终代码候选 `6514d95f` + docs `47835497`（HEAD；最终候选 = 当前候选 + 本次 closeout docs，队长提交后 T7 执行一次完整 P22+P23 L3）；**L3 R1（`d0b2622a`，t44）未通过（单测 1163/1163；主 743/4 failed [FL-09×2 + 新增 p5-3×2]；目录 31/31；主未短路目录）；**L3 R2（`23e446b8`/`b09902b8`，t48）未通过/不满足“仅 FL-09”交付口径**（单测 1163/1163；主 745/2 failed [FL-09 54ms 例外内 + FL-05 复发 Escape 焦点 5s]；目录 31/31；p5-3 7/7；R2 相对 R1 产品零改动；第 2 次）；**用户决定（2026-12-18）**：重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸；环境/测试时序）；**批准第 3 次完整 L3**（默认上限已到，登记原因）；仅 FL-09 与/或 FL-05 例外可为失败项 → 按原始数字交付候选，其他失败停下；不自动第 4 次；**新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 3 次完整 L3**；**L3 R3（`00806e2e`，t51，docs-only）未通过/不满足“仅 FL-09 与/或 FL-05”交付口径**（单测 1163/1163；主 744/3 failed [FL-20 70ms + web-lists 30s×2]；目录 29/2 failed [catalog-upload-errors fixture 60s/login 5s]；p5-3 7/7；FL-09/FL-05 本轮未出现；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归；第 3 次 L3）；**用户决定（2026-12-18）**：FL-20 保持 OPEN + P23 本次例外；4 条负载/超时按环境例外（不改测试超时/断言）；**批准第 4 次完整 L3**（默认上限已到，登记原因：R3 仅 FL-20 + 环境超时，无产品确定性缺陷）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选，其他产品/新增/确定性/目录失败停下；不自动第 5 次；**新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 4 次完整 L3**；L3 未通过、不写 L3 通过；用户验收未做；合并/推送/预览/迁移需用户明确批准；P22 单独 L3 未执行**。
> 基线：**P22 候选 `5ba47cda`**（master `f3d41f3f` + P22 累计实现/测试 + P22 closeout docs）；分支 `codex/p23-master-config`；主工作区；迁移 **122 文件 / 61 组 / 最新 061**，**本批无新迁移**；计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**；角色仅 `admin` / `operator`。
> 依据：用户 2026-12-17 委托与确认（P22 L3 暂缓、18 项全部处理、第 13 项权限不变、契约增量/无迁移、导出口径、视觉方向、不引入库/字体/路由、B9 不做、Wave 0–5）；本组审查材料 `.local/evidence/master-config-review/2026-12-16/`（`REPORT.md`、`INDEX.md`、`FILES.md`、`VERIFY.md`、`gallery.html`、`prototype.html`、`source/`、`master-data/`、`configuration/`、`catalog/`）；用户可视图 `master-config-review/2026-12-16/{catalog/query-compare.png,master-data/owners-compare.png,configuration/dictionaries-compare.png}`、推荐稿 `*/design/*-A|B-*`、`.local/evidence/p23-readonly-{gallery,prototype,prototype-owner}-1440.png`。
> 配套：验收方案与 18 项台账 [P23_ACCEPTANCE.md](P23_ACCEPTANCE.md)；决策 `DECISION_LOG` P23-1…P23-56；批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P23；测试治理 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §29；需求记录 `.local/requirements/p23-master-config.md`；Wave 0 报告 `.local/evidence/p23/t1/wave0.md`。
> **本文件只登记已确认口径与验收目标，不写实现完成、验收通过或 L3 通过；参考图为意图参考而非像素稿；合并/推送/重建预览/迁移应用需用户另行明确批准；不启动 B9，不扩其他模块。**

---

## 1. 范围、不变量与不做项

### 1.1 范围（本组三入口 + 视觉重构 + 18 项整改）

| 模块 | 范围 | 主要落点 |
|---|---|---|
| ① 基础资料 `/master-data` | 6 页签（商品/分类/仓库/客户/货主/车辆）、商品批次抽屉、收送货档案（联系人列表与联系人抽屉）、货主作业设置抽屉、各表单（商品/档案/车辆/批次/联系人）、导入/导出、页头跨资料搜索、页签启用数、质量条、停启用与引用摘要、列设置与 1280 几何 | `apps/web/src/features/master-data/**`、`apps/api/src/features/master-data/**`、`apps/api/src/features/{batches,owner-capability,contacts}/**`（按现有归属）、`packages/contracts/src/{master-data,master-insights,master-import}.ts`、`tests/e2e/{master-b6a,master-import,master-p11,product-batches,p5-3-owner-capability-catalog}.spec.ts` |
| ② 业务配置 `/configuration` | 业务字典（四类：计量单位/包装类型/包装颜色/扎带颜色）、字段配置、单据编号规则（只读）、存量值映射；相关表单异常（商品四类字典下拉、字段/编号页、字典抽屉/选择器） | `apps/web/src/features/configuration/**`、`features/master-data/dictionaries/**`、`features/master-data/custom-fields/**`、`features/document-numbering/**`、`apps/api/src/features/{master-data/options,custom-fields,document-numbering}/**`、`packages/contracts/src/{master-options,custom-fields,document-numbering}.ts`、`tests/e2e/{master-p11,custom-fields}.spec.ts` |
| ③ 条码目录 `/catalog` | 货主选择、当前目录与版本摘要、精确查码、目录搜索、规格分组、条码轨迹、管理目录（上传候选/候选与差异/发布与放弃/重建/版本历史/设备交接/历史全局目录） | `apps/web/src/features/catalog/**`、`apps/api/src/features/{catalog,handoff}/**`、`packages/contracts/src/{catalog,catalog-owner,catalog-query,handoff}.ts`、`tests/e2e/{catalog-query,catalog-versioning,catalog-handoff,p5-3-owner-capability-catalog}.spec.ts` |
| ④ 视觉重构 | 基础资料六页签 **A**；批次抽屉 **B**；业务字典/字段配置/单据编号/存量值映射 **B**；条码目录查询与管理目录 **B**（见 §3） | 本表三模块 Web 样式/布局/文案；不引入新 UI 库/字体/路由/权限 |
| ⑤ 契约增量与文档 | 兼容性增量契约（§6）并同步契约/OpenAPI/规格；`P23_SPEC`/`P23_ACCEPTANCE`/`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`TEAM_TEST_GOVERNANCE` §29；相关规格 P23 注记 | `packages/contracts/src/**`、`apps/api/src/**`、`docs/api/{openapi.json,ENDPOINTS.md}`、`docs/*.md` |

### 1.2 必须守住的不变量

- **计数**：40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7 不变；**不新增/删除路由（含隐藏）**、侧栏项/菜单组、权限点、角色；角色仅 `admin` / `operator`；不新增三级菜单。
- **迁移**：122 文件 / 61 组 / 最新 **061**；**本批无新迁移**，不改表/列/索引/约束，不改 `apps/api/migrations`。
- **条码目录语义**：只查资料/预填；上传/移出/发布/扫码/查码都不写库存、单据、流水、扫码事实或审计；候选未发布期间仍查当前版；发布整版原子、`baseVersionId/baseRevision` CAS、门禁、幂等重放、放弃/重建语义不变；旧全局目录只读、不自动归属、不改码；同一货主同码唯一、不同货主同码可并存；条码 1–80 位不透明、不截断/不归一/不前缀匹配。
- **业务写链**：不改入库/出库/库存/盘点/关账/备份恢复/库存切换/编号发号/审计/导入确认的 API、门禁、事务与幂等语义；不改 `master_products` 身份与库存键；不迁移历史单据。
- **数据范围与口径**：列表/总数/质量条/跨资料搜索/导出使用同一筛选谓词与服务端完整范围；停用 422 仍是唯一权威（引用摘要只读、不预禁用、不替代校验）；导入只新增不更新，`valid+error+skipped=total`；存量值映射只改商品资料四列、不自动合并/不丢弃、停用目标不可选、保留历史值不改商品；字典停用不重写商品原值；字典项同类型同名唯一（含停用）。
- **角色与权限**：沿用现有权限矩阵——基础资料/业务配置：admin 可写、operator 只读查看/导出/查批次/查作业设置；条码目录：上传候选 operator+admin，发布/复制/放弃/重建/交接确认等按现有权限（**第 13 项不改任何交接权限/动作**）；不收紧、不新增权限点。
- **界面语言与安全**：业务中文，不显示库值/UUID/内部键/追踪号/货主编码；货主编码 `S` 为内部标识不展示；审计原值与追踪号例外不变；不新增导出字段暴露内部编码。
- **组件与依赖**：沿用 React 19.3.1、Umi Max 4.7.3、antd 6.7.0、ProComponents 3.1.15-9、`@ant-design/icons` 6.3.2、React Query 5.107.1；**不引入新 UI 库、图表库、字体或整套设计系统**；颜色/间距只用 theme token；16px 线性标题图标；官方已有能力不自写替代。
- **请求上限**：仅将存量映射两个路径 `/api/v1/master/options/legacy/{preview,apply}`（及兼容前缀 `/api/v1/master-data/options/legacy/{preview,apply}`）纳入既有 **bulk 256KB** 请求上限（`JSON_BODY_BYTES.bulk`；`P23-24`），使契约上限 1,000 个动作可提交、1,001 由服务层显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`；**不改其他接口/限流策略/权限/迁移**；不出现 413/ZodError/500（合法 1,000）。
- **验证与证据**：子批只做 L0/定向/L1/L2；P22+P23 合并候选执行**一次完整 L3**（§8）；截图/量测/失败冻结/测试台账只落 `.local/evidence/p23/**` 与 `.local/`（不进 Git）；不写开发样本库、常驻预览库或生产；不为截图改测试基础设施或向样本库造数。
- **范围**：不启动 B9 `/print-config`；不扩其他模块（系统管理、导航、库存查询、入出库、报表等）；不改 P22/P21/P20/P12/P11 历史结论与验收数字；不重做 P22；参考稿不逐像素复刻。

### 1.3 明确不做项

| 不做 | 说明 |
|---|---|
| B9 打印配置 `/print-config` | 不新增路由/侧栏/API/表/占位页；`PRINT_SPEC` §10 保持设计锁定 |
| 新数据库迁移 | 本批零迁移；不改现有 061 及之前迁移 |
| 新路由/隐藏路由/侧栏/权限点/角色/写接口 | 一律不加；超范围先停下报告 |
| 新 UI 库/字体/新依赖 | 不引入；antd/ProComponents/@ant-design/icons/现有 token 已足够 |
| 所见列导出 / 列白名单 / 导出勾选列 | 用户口径：导出筛选结果/全部命中、标准业务列（§5 第 11 项） |
| 第 13 项权限/动作变更 | 不改现有交接权限/动作；只明示范围与发布确认信息 |
| 批次独立页面/批次顶层页签 | 不新增；批次仍是商品行抽屉 |
| 货主编码展示/导出 | 货主编码内部标识，界面与导出零编码 |
| 字段配置以外的字段语义/字段列表结构性改造 | 不在 18 项内；仅按第 17 项分组列展示，不改字段语义 |
| 设计稿像素级返工/静态稿原生缩放 | 参考图是意图；1440/1280 按真实字体/antd 约束验收 |
| 缩放字号、隐藏字段/控件、放宽阈值/断言、改测试框架 | 禁止；密度不足先停下报告 |
| 生产/设备/现场验收、PDA/小程序、历史数据迁移 | 不做 |
| 同规格偏离 >10% 标黄 | **不纳入 P23**（`CATALOG_PAGE_SPEC` §4/§13/§18.1 既有条目保留但本批不实现）：比较基数（均值/中位数）、精度、适用范围未定义，不属 18 项，且需超出 K1–K4 的契约增量；登记为既有规格缺口与后续项（`DECISION_LOG` P23-17），不宣称已解决 |
| 全局交接“登记时间”列 | `handoffSummary` 无 `createdAt` 字段；P23 不新增字段/不伪造时间、不用确认时间冒充（`DECISION_LOG` P23-18）；登记既有规格缺口与后续项 |
| 目录关闭/停用后的查询语义 | 保持 `P5_3_SPEC` 既有口径（目录关闭后上传/复制/发布 422、查询 422 `OWNER_CATALOG_DISABLED`，历史版本只读回放）；P23 只修发布门禁 `gate.allowed` 与前端入口守卫，不改查询权限/错误码 |

---

## 2. 已确认口径总表（用户 2026-12-17 委托与确认）

| # | 已确认口径 | 落点 |
|---|---|---|
| C1 | **18 项全部处理**：逐项独立复核并登记；不成立/不适用须具体证据与理由；不得漏项或只改文案掩盖；复核由 T2/T3/T5/T6R/T8 执行，T1 汇总入台账 | §5、`P23_ACCEPTANCE` §2 |
| C2 | **第 13 项不改现有交接权限/动作**：只明示“本货主候选证据 / 全局设备交接”两个范围；发布确认补货主、原版与目标版、增减与变更；`CATALOG_PAGE_SPEC` §18.2「交接只读」与现状冲突只登记决定，不改权限 | §5 第 13 项、`DECISION_LOG` P23-3 |
| C3 | **允许必要的兼容性增量契约**（按需最小化）：轨迹 `ownerVersionNo`、映射去重商品/新增项计数与预览指纹、跨资料搜索稳定引用与规格/可见外部编码、同名档案分类计数；同步契约/OpenAPI/规格；**不新增数据库迁移** | §6、`DECISION_LOG` P23-4 |
| C4 | **导出口径**：采用「导出筛选结果 / 全部命中、标准业务列」；不改为所见列；保留 20,000 行上限与 422 `EXPORT_TOO_LARGE` | §5 第 11 项、MASTER_DATA_SPEC §16 |
| C5 | **视觉方向**：基础资料六页签 **A**；批次抽屉 **B**；业务字典/字段配置/单据编号/存量值映射 **B**；条码目录查询与管理目录 **B** | §3 |
| C6 | **不引入新 UI 库/字体/路由/权限/迁移**；B9 不做；不扩其他模块 | §1.2/§1.3 |
| C7 | **批号 P23，Wave 0–5**；子批只做 L0/定向/L1/L2；**P22+P23 合并候选一次完整 L3**（主/目录分别、`retries=0`、`workers=1`、独立临时库） | §4/§8、`TEAM_TEST_GOVERNANCE` §29 |
| C8 | **FL 历史例外不默认继承**：既有 FL-09/FL-20 等不自动沿用；若合并候选仅剩需豁免项，须用户针对合并候选明确批准（原始数字、不写全绿、FL 保持 OPEN） | §7/§8 |
| C9 | **合并/推送/重建预览/迁移应用需用户明确批准**；L3 通过 ≠ FL 关闭 ≠ 可合并 | §8 |
| C10 | **P22 L3 暂缓已在 P22 文档记录**；保留 P22 历史行；本批不改写 P22/P21/P20/P12/P11 历史结论 | §8、`DECISION_LOG` |
| C11 | **按最标准方案、不偷工减料**：根因级修复、统一谓词/来源、服务端完整范围、可恢复与键盘可达、验证与证据匹配改动 | §5/§7 |
| C12 | **超范围先停下报告**：任何需新迁移/新路由/新权限/新库/扩模块的需求，先补规格 + 台账并经用户批准 | §1.3/§9 |
| C13 | **多货主条码→商品映射口径（用户 2026-12-17 关切）**：禁止按条码前缀/位置推断商品编码；归属只来自货主作业设置配置的“商品编码列”值→同货主商品 `external_code` 匹配；同一完整码可跨货主映射不同商品；无商品编码列/未匹配=未映射（仅参考重量，不猜 `003`）；旧全局 legacy 只读、不用于新上传/当前归属；T5 Wave 4 文案/旧全局标注/回归；未来货主级别名/映射表或按货主解析规则另登记另批 | §5.5、`DECISION_LOG` P23-23、`P23_ACCEPTANCE` §2.6/CAT-11/BC-14 |

---

## 3. 视觉方向与设计理念

> 依据：审查材料 `.local/evidence/master-config-review/2026-12-16/REPORT.md` §5「A/B 如何选」与各 `*/design/*` 静态稿；用户 2026-12-17 确认的方向。A/B 是意图/层级/密度参考，**不是像素稿**；实现沿用 ProLayout / PageShell / Toolbar / ProTable / DrawerForm / Table / Popconfirm / Alert / RequestError，不引入新组件框架。

### 3.1 基础资料六页签 · A（全宽列表）

- 取消右侧常驻卡（B 的 320px 侧栏不采用）；列表全宽，1280 首屏可同时看到名称、状态、电话与关键操作。
- 状态紧跟名称（客户/货主/仓库/分类/商品/车辆按页签顺序），常用操作留表内（商品：编辑/批次 + 更多；客户/货主：作业设置或收送货档案 + 更多；其余：编辑 + 更多）；低频动作（停用/启用等）进“更多”，二次确认保留。
- 页头紧凑：标题 + 计数（启用数）+ 导入/导出筛选结果/唯一主操作“新增…”；低频筛选（外部编码、自定义字段等已有能力）进“更多筛选”，不删能力。
- 保留列设置/分页/列偏好/跨资料搜索/质量条（质量条可换行，`min-height` 而非固定 32）；同名提示与质量跳转按 §5 第 7/9 项。
- 参考稿的页签数字为“启用数”；表内计数与服务端 total 一致。
- **首屏密度门槛（队长 2026-12-17 决定，T9 独立复评）**：商品页 **1440×960 首屏完整可见行 ≥8、1280×800 ≥6**（A 方案目标 1440 10 / 1280 9；不得低于 8/6）；客户/货主在 1440 与 1280 初始位置均须**同屏看到状态、电话与关键操作**（不被固定操作列遮挡）；各页无页面级横向滚动；其余页签按首屏关键信息/操作可达判定，不硬造行数；**不缩字号、不隐藏字段/控件换密度**。
- **操作列宽**：商品/分类/仓库/车辆沿用 150；客户 210、货主 240（按 P23 列宽，列宽合计 976；见 `PAGE_REDESIGN_SPEC` P23 段）。

### 3.2 批次抽屉 · B（复用本次商品上下文）

- 720px 抽屉；标题/页头显示「批次 + 货主 / 品名 / 规格」（来自当前商品行上下文），不再只写“批次”。
- 新建批次沿用本次选择（`initialOwnerCode`/`initialProductId`/`lockParties`），不默认货主、不允许在抽屉内改选成别的商品；如确需其他商品请返回列表另选（空态说明“该货主下暂无批次”改为“该商品暂无批次”，并说明范围）。
- 等级说明：等级随批次在单据行与桶层记录（不是批次档案缺失属性）；空值“—”不解释为缺失等级；等级列的 Tooltip/说明须可聚焦（键盘可读），不得用不可聚焦 `span` 作为唯一提示。
- 列表列：批号 / 生产信息（生产日期、产地）/ 等级 / 状态 / 操作（参考稿裁去等级列时仍保留“等级随批次记录”说明）；筛选（批号、状态、更多）/导入批次（admin）/新增批次（admin，唯一主操作）。

### 3.3 业务字典 · B（四类页内分类）

- 页内左侧分类栏（计量单位/包装类型/包装颜色/扎带颜色，带条数）+ 右侧列表；窄屏（1280）可收回为横向分段控件（不横向滚动/不遮挡）；不再使用顶部分段切换导致筛选词残留。
- 文案明确「所有货主共用」「停用后新商品不能选，已有商品仍保留原名称」「使用次数按商品资料统计，0 表示当前没有商品使用该项」。
- 列表列：名称/排序/使用次数/状态/备注/操作（编辑 + 更多：停用或启用）；不新增删除；被引用只可停用，提示与 API 一致。
- 存量值映射抽屉见 §3.5。

### 3.4 字段配置 / 单据编号规则 · B

- 字段配置：按业务含义合列——使用对象 / 字段标签与键 / 数据格式（类型、单位、小数位）/ 业务规则（必填/可搜索/可导出）/ 排序 / 状态 / 操作；更新时间进详情；0 位与未设置分开；空态引导区分权限/筛选/失败（§5 第 18 项）。
- 单据编号规则：下一号前置；三类规则共用说明（仅当三类规则相同时合并展示；不把预览当承诺号码）；只读标签 + 刷新预览；去掉内部批号 B10，改为「盘点单独立编号；基础资料编码由系统生成」；刷新失败保留上次有效值与日期并就地说明。**“日期”= 响应业务日期 `dateKey`**；不新增 `updatedAt` 字段/迁移；上次成功的规则与 `dateKey` 一并保留（`DECISION_LOG` P23-19）。

### 3.5 存量值映射抽屉 · B

- 840px 抽屉；逐项确认表：类型 / 历史值 / 使用商品数 / 处理方式 / 目标值；动作：映射到已有项 / 新建项并映射 / 保留历史值（默认全部保留；已停用目标不可选；初始无改动禁用应用）。
- 预览结果区：「涉及 N 处商品资料值」与「预计新增 N 个字典项」（有契约计数时显示；无预览不猜测）；注明“同一商品的单位与包装颜色各计 1 处，不能据此推断商品数”；改动任一选项后需重新预览。
- 吸底唯一主操作「核对后应用」+ 取消；二次确认保留；错误项阻挡应用并逐行给原因；超过 1,000 个动作上限提前报告（§5 第 12 项）。

### 3.6 条码目录查询 · B

- 货主选择 + 当前版本摘要合区（货主/当前目录 vN/有效条码数/规格数/发布检查/发布时间）；说明合并为一条（保留“不记录扫码、不扣库存、目录移出不代表出库”）；发布检查与查码有效性分开。
- 查码卡：左侧完整码输入 + 重查按钮，右侧结论区并排；结果带「货主 / vN / 本次完整码」身份；未命中/待查/输入已变更/版本已变化/失败各有独立状态；目录搜索在下方独立成区（不共享输入）；改码即让旧结果失效。
- 规格分组默认折叠，展开按全目录（接口只带货主）；搜索分页 50/100/200 与导出保留。
- **多货主映射口径（§5.5）**：查码/搜索/上传预览/管理目录/旧全局文案须明确“不按条码前缀推断商品；归属仅按该货主配置的商品编码列匹配；未映射仅参考重量/预填”；不显示/不猜测商品编码前缀；legacy 只读、不用于新映射。
- 1440 并排；1280 容器不足时按 A 纵排（保持可读），长码换行不截断。

### 3.7 管理目录 · B（固定章节）

- 960px 抽屉（`?manage=1`，非新路由），左侧固定章节导航：上传候选 / 候选差异 / 版本历史 / 设备交接 / 历史全局目录；右侧内容区；差异宽表时收起章节栏改为横排/分段，保持 960 抽屉与单一路由。
- 顶部说明与状态：尚未发布/候选进行中/当前版本；范围明示「本货主候选证据」与「全局设备交接」；不凭视觉改版收放权限/动作（§5 第 13 项）。
- 发布确认：货主、原版、目标版、增减与变更；候选不改变当前查询；放弃/重建保留原因与二次确认。
- **多货主映射口径（§5.5）**：上传/候选/差异/旧全局目录文案与标注明示“不按条码前缀推断商品；未映射仅参考重量；旧全局只读、不用于新上传/当前归属”；旧全局目录只读，复制为货主候选时 `product_id`/`source_product_code` 保持为空（不继承旧归属、不自动重映射）。

### 3.8 设计理念与共享约束

- 业务中文；状态不单靠颜色；空态/错误/加载互斥，不闪 0；每页最多 1 个主操作；危险动作不与主操作并排且需二次确认；勾选/批量切换不造成表格位移；关闭/取消恢复触发点与草稿。
- 1280 表内横滚、页面零横滚；长文在容器内换行/内部滚动；操作列右固定不遮挡状态；地址等长值可聚焦/悬停看全文。
- 1440×960 与 1280×800 双宽截图 + 关键态；T9 设计理念审计（非实现者）；`principle gap` 必须修复，`acceptable deviation` 记录理由与影响；审计通过 ≠ L3 通过 ≠ 可合并。
- 参考与真实实现的合理偏差（antd 组件语言、token、真实数据导致的换行/密度）按设计审计记录，不做像素级返工。
- **200% 文本缩放与质量条 `min-height`** 为 **P23 范围**验收要求（T7/T9 probe + 手动步骤记录；不新增专门键盘/缩放 E2E）；不改写 `WEB_UX_SPEC`/`UX_STANDARDS` 其余全站标准，如需全站化另立决定（T8 W0-22 处置）。
- **首屏密度/遮挡门槛**按 §3.1 与 `P23_ACCEPTANCE` §5 的数值与判据；几何以真实构建的 T9 基线 + 实施后实测为准，不引用历史截图/A-B 静态稿数字作验收。

---

## 4. Wave 规划（Wave 0–5）

> 批号 P23；成员：T1 规格/台账/收尾，T2 后端/契约/OpenAPI，T3 基础资料 Web，T6R 业务配置 Web，T5 条码目录 Web，T7 独立验证/L2/L3 执行，T8 独立评审，T9 独立视觉/设计理念审计。子批只做 L0/定向/L1/L2；**同一时间只允许一个重负载运行者**；子批 findings 未关闭不得进入下一 Wave 或最终候选。

| Wave | 负责 | 内容 | 产出/门禁 |
|---|---|---|---|
| **Wave 0** | T1 + T2/T3/T5/T6R/T7/T8 | 读审查材料/规格/代码；18 项复核框架；`P23_SPEC`/`P23_ACCEPTANCE`/`DECISION_LOG` P23/批次/治理 §29/需求与 Wave 0 报告；同步相关规格 P23 注记；**T2/T3/T5/T6R/T7/T8 提交 18 项独立复核（均已提交：18 项核心事实成立；MC-07/09/12/16/17 后端部分成立、MC-18 分域成立；新增 A-01/S1/S2/S3 纳入本批）**；T1 t9 收口补充（本文件/验收/台账/决策/规格精度修订）；T9 基线已完成（170 图/26 场景；见 §8 与 `P23_ACCEPTANCE` §5.3） | 只改 docs 与 `.local`；不跑测试/构建/E2E；不 commit/push；18 项复核结论与新增观察入台账（append-only）；**T9 基线完成前不写三方对照/设计复评结果** |
| **Wave 1** | T2 | 契约增量（K1 含 trace 时间 ISO 化、K2、K3、K4）+ OpenAPI + 后端根因修复：第 01/02/05/07/09/14 项服务端/契约部分；**A-01：`catalog/read.ts` 的 `gate.allowed` 纳入 owner.active 与目录启用；S2：联系人投影统一“默认启用优先，否则最早启用”**；导出 owner 可筛选校验一致；第 13 项权限不变核对；API/契约测试 | L0 + 定向 API/契约测试 + `npm run openapi`；生成物随实现提交；无新迁移 |
| **Wave 2** | T3 | 基础资料 Web：第 05/06/07/09/10/11/12(作业设置/表单)/15/17(字段配置入口)/18 项与 01 的 UI 消费；六页签 A（含密度门槛）、批次抽屉 B、收送货档案/作业设置调整；**S1 联系人抽屉按角色隐藏写入口；S2 列表联系人消费；S3 列表 total 加载/失败不显示假 0**；E2E 同步 | L0 + 定向 Web 单测 + L1（按合同定向 spec 集）+ build（由 T7 统一或按合同）；1440/1280 截图与量测落 `.local` |
| **Wave 3** | T6R | 业务配置 Web：第 02/08/12/17(编号)/18 项；业务字典/字段配置/单据编号/存量值映射 B；字典选择器与相关表单异常；**字段旧链接六参数（含 pageSize）**；**编号“日期”= `dateKey`、无 `updatedAt`**；字典/字段 total 不闪 0；E2E 同步 | 同上；文件边界按下方定稿（`master-data/{dictionaries,custom-fields}/**`、`configuration/**`、`document-numbering/**`、共享组件归 T6R） |
| **Wave 4** | T5 | 条码目录 Web：第 03/04/13/14/16/18 项与轨迹/管理目录/交接/旧目录；查询 B、管理目录 B；**A-01 前端入口守卫（停用/关闭/门禁时禁用上传/复制/发布并说明；不改权限/动作）**；**K1 时间 ISO 消费、轨迹回焦、换货主 `key` 重置、1280 首屏（T5 基线 input bottom 810 / card bottom 932，未达标）**；**多货主条码→商品映射口径文案/旧全局标注/回归（§5.5 M-01–M-05：不按前缀推断、同码两货主映射不同、缺商品编码列不映射、legacy 只读）**；E2E 同步 | 同上；不新增路由/权限；不改目录写链/发布语义；不显示 `baseVersionId`/UUID/内部键；**T2 不改映射机制** |
| **Wave 5** | T7/T8/T9/T1 | 5a 测试同步（**impact-map 唯一 owner = T7**：补 4 处既有缺口、各 Wave 新 spec 显式登记；实现者只报告新 spec 名）+ T7 独立验证/L2/量测/截图；5b T8 独立评审（代码/契约/权限/不变量/18 项关闭）；5c T9 三方视觉对照与设计理念审计（1440/1280、principle gap 0）；5d T1 收口 docs 入候选；5e **P22+P23 合并候选一次完整 L3（T7 为唯一执行者）** | 子批只 L0/定向/L1/L2；T9 审计门禁通过后 T1 收口；候选含 P22+P23 累计代码/测试 + 全部 P22/P23 closeout docs；L3 主/目录分别、`retries=0`、`workers=1`、独立临时库；**L3 由 T7 执行（本团队无 T10；T7 做 L2 与最终合并候选 L3，T1 负责 closeout docs；不双跑/双执行人）**；`npm run test` 不含 `apps/web/tests`，T7 在 L2/最终候选补充跑 `npx tsx --test apps/web/tests/*.test.ts` 并记录（不改 npm 脚本）；L3 结果只落 `.local` 与用户报告；L3 后不追加提交（含 docs） |

- **Wave 1 建议**：先做第 01/05/07/09/14 项（查询谓词/计数/引用/版本）与第 02 项契约计数，因为它们是 Wave 2/3/4 的 UI 数据来源；**A-01 `gate.allowed` 与 S2 联系人投影同批**（均为后端小改、无迁移）；第 13 项只做范围文案与发布确认数据核对，不动权限；第 03/04/16 项属目录 Web，可在 Wave 4 集中处理但契约（14）先落。
- **文件边界（队长 2026-12-17 决定，定稿）**：T2 单改 `packages/contracts/**`、`apps/api/src/**`、`apps/api/tests/**` 与 `docs/api/*` 生成物；T3 拥有 `apps/web/src/features/master-data/**`（含 `select.tsx`/`copy.ts`/批次/联系人/作业设置/跨资料搜索）与 master-data 相关测试——**例外：`features/master-data/dictionaries/**` 与 `features/master-data/custom-fields/**` 属业务配置 Web 实现落点，归 T6R**（如 captain 另行调整以合同为准）；T6R 拥有 `apps/web/src/features/configuration/**`、`features/master-data/{dictionaries,custom-fields}/**`、`features/document-numbering/**`、`components/form-protection/**`、`components/ui/**`、`components/RequestError*`（目录/资料需要共享组件改动时由 T6R 统一改，其他实现者提需求）；T5 只拥有 `apps/web/src/features/catalog/**` 与 catalog 测试/样式（需 `master-data/select.tsx` 改动提给 T3，不直接改）；**`tests/e2e/impact-map.json` 由 T7 唯一拥有**（实现者只报告新 spec 名，不自行改 map）；新增 spec 必须被非 `all` 项显式覆盖、`catalog-*` 只进目录套件。
- **验证命令（子批）**：`npm run check:preflight`（L0）；定向 API/契约/Web 单测（Web 单测 `npx tsx --test apps/web/tests/<file>.test.ts`）；`npm run test:e2e:impact -- --base=<ref>`（L1；impact-map 先行、无映射 fail closed；`packages/contracts`/`pages`/`components` 映射 `all` 时按合同列出定向 spec 集并记录清单）；`npm run build`（L2；同一时间一个构建者）；T2 的 `npm run openapi`；`scripts/e2e-impact/*.test.ts`（改 map 时）。**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`。**
- **预计提交数**：**18–26 个提交（不含 merge commit）**：Wave 0 docs 1–2；契约/API/OpenAPI 2–4；基础资料 Web 4–6；业务配置 Web 2–4；条码目录 Web 3–5；测试同步/impact-map 2–3（T7）；L2/评审修复 1–3；closeout docs 1–2。最终以确认范围/派发合同/实际 diff 为准；成员不自行提交。

---

## 5. 18 项整改口径（逐项）

> 编号沿用审查 `REPORT.md` §4。每项均须独立复核（成立/部分成立/不成立/不适用 + 证据）后整改；验收标准为最低要求，测试与验收记录只落 `.local`。旧行为/旧文案以本表与对应规格 P23 注记取代；历史记录保留。

### 5.1 第一优先级：避免处理错对象或读错结果（01–06）

| # | 审查发现（摘要） | 整改口径（必须达到） | 主要文件 | 验收标准 |
|---|---|---|---|---|
| **01** | 质量条“缺联系人”点击后名单扩大：客户/货主把复数目录名绑定给 `party_type`（`customers`/`owners`），汇总却用单数 `customer`/`owner`；列表与 CSV 共用错误筛选 | 目录→联系人类型显式映射（customers→`customer`、owners→`owner`），沿用各自关联列（`customer_code` / `owner_ref_code`）；汇总/列表/总数/CSV 使用同一“存在启用联系人”谓词（抽样/共享 helper 或等价常量，避免再分叉）；加入启用联系人后相关列表/质量条及时更新（配合第 09 项失效）；不改变“无联系人”含义（只有停用/从未建立都算缺） | `apps/api/src/features/master-data/{search-query.ts,insights.ts,read.ts,export-catalog.ts}`；`apps/api/tests/master-insights.test.ts` | 客户、货主各造三行（有启用联系人/仅停用/从未建立），两组列表都只返回后两行，`total` 与列表、CSV 名单一致；新建启用联系人后移出名单与质量条计数；旧测试保留且补结果集断言 |
| **02** | 存量映射初值把有 `optionId` 的全部设为“映射”（含停用项）；说明承诺“全部保留”；`totalAffected`/`appliedRows` 是覆盖行数却称“N 个商品”；停用目标仍可选；超过契约 1,000 动作才失败 | 默认全部保留；仅当同名项存在且启用时初始才可映射，停用项禁止作为目标（“新建并映射”可用）；无改动禁用应用；预览/结果文案改为“涉及 N 处商品资料值”“已处理 N 处资料值”，并注明同一商品多列各计 1 处；契约增 `affectedProductCount`（有效非保留动作命中的商品去重）、`newOptionCount`（同类型同名去重且排除已有项）、`planFingerprint`；应用请求可带 `expectedFingerprint`，影响集合变化返回 409 冲突并要求重看差异；任何改动清除预览、逐行原因、二次确认保留；1,000 动作上限提前报告，不静默分批 | `packages/contracts/src/master-options.ts`；`apps/api/src/features/master-data/options/legacy.ts`；`apps/web/src/features/master-data/dictionaries/{legacy-mapping-drawer.tsx,copy.ts,queries.ts}`；API/Web 测试 | 初始全保留且应用禁用；一件商品单位+包装颜色两处 → `totalAffected=2`、`affectedProductCount=1`、`newOptionCount` 正确；停用目标无效/不可选；仅保留时应用禁用；预览后改选/改目标必须重新预览且旧指纹应用被 409 拒绝；1,001 项显示处理范围并阻断；成功/失败文案与计数一致 |
| **03** | 查码草稿与已提交结果未分离：改码未回车旧重量仍在；连续扫同码不重新取数；目录搜索自动抢焦点；`maxLength` 静默截断超长码（T5 复现：81 字符输入被截到 80、无提示、旧结果仍在） | 去掉目录搜索 `autoFocus`；选定货主且已发布目录可查后聚焦完整码框（刷新/输入过程中不反复抢焦点）；拆分「输入草稿」与「已提交查询」四态（待查/输入已变更/查询中/命中·未命中·失败）：改码或清空立即让旧结果失效并隐藏旧重量/导出；清空回待查；同码再次提交显式重新查询（`refetch`/请求序号/请求身份；同码新增请求必须 >0）；失败保留输入并给可重试中文原因，错误态隐藏旧命中；**输入不设静默截断**：允许输入超过 80 后校验，>80 显示“完整码最长 80 位，当前 N 位，未查询”，不请求、不截断、不归一（保留大小写、只去首尾空白），用 `aria-invalid`/`aria-describedby` 关联；慢请求乱序不得覆盖新结论（请求序号/取消/版本守卫）；其他货主同码 422 已正确显示，保留不回归（`found:false,otherOwner:true` 与 HTTP 422 两种来源均按 422 错误态处理）；回车重试 | `apps/web/src/features/catalog/{lookup.tsx,directory-search-table.tsx,directory-search.tsx,query-copy.ts,keys.ts}`；`tests/e2e/catalog-query.spec.ts`；Web 单测 | 连续同码（新请求>0）、换码、清空、81 字符（保留 81 位+上限提示+0 请求）、慢请求乱序、其他货主同码、回车重试逐项覆盖；旧响应不能覆盖新结论；命中→改码→未命中三态截图正确；重量千克三位小数（300.000 千克）；不写库存/扫码事实 |
| **04** | 版本标签与查码结果错配：刷新只刷概览且未选货主也可按；结果 vN 来自概览，外部发布/手动刷新后概览与结果可能不同版；换货主未清全部状态（T5 复现：概览 v1 而结果 102/revision 2 时仍标 v1、导出发出隐藏 `versionId=102`；缓存货主来回切换残留草稿并自动用旧条码查新货主；刷新失败仍显示旧“已放行”） | 未选货主禁用刷新且点击 0 请求；**换货主用 `key={ownerCode}` 重建查码/搜索/规格分组（或等价显式重置全部受控 state）**，清空草稿/已提交码/搜索词/页码/轨迹/候选/上传文件，搜索框改受控；**版本一致性公式**：仅当 `result.version.versionId === overview.current.versionId` **且** `result.version.revision === overview.revision`（`revision` 在 `overview` 顶层，`overview.current` 无 `revision` 字段）且货主一致时关联货主内 vN；不一致显示“目录版本已变化，请重新查询”，停止展示旧重量/旧行重量并禁用或隐藏导出（不得让导出带隐藏的旧 `versionId`）；本地发布/放弃/重建/复制后失效相关键，外部发布与手动刷新同样校验（刷新应重取概览并失效当前货主活跃查询）；刷新失败时旧“已放行”不得当最新（显示“尚未核实”+重试）；搜索/轨迹/规格分组随版本变化失效 | `apps/web/src/features/catalog/{page.tsx,overview.tsx,lookup.tsx,directory-search.tsx,directory-search-table.tsx,spec-summary.tsx,barcode-trace-drawer.tsx,manage-panel.tsx,keys.ts,query-copy.ts}`；E2E `catalog-query`/`catalog-versioning` | v1 发布 300kg、候选 302kg 期间仍查到 300kg；候选发布/外部发布后旧结果不得标为新版，先刷新再查；缓存货主/未缓存货主切换均清空且不以旧码查新货主；未选货主刷新禁用；版本冲突态有明确中文与可重试路径且导出不可用；刷新失败不显示旧“已放行” |
| **05** | 分类下拉单选使用包含匹配（选 A1 命中 A10）；列表只读前 200 个分类，查不到名称与真正未分类都显示“—”；选择器非服务端检索 | 服务端 `categoryCode` 单选改精确匹配（T2 实查：列表查询仅 `product-table.tsx` 使用该条件、`apps/api/tests` 无模糊依赖，可按精确实现；如他处需模糊另登记）；列表分类名称不依赖前 200 条缓存：由服务端按行补充名称（可选 `categoryName` 契约增量须登记）或按已见编码补查（最小改动择一）；选择器改服务端检索与分页（沿用现有分类列表接口）；有编码但名称未取到显示“分类待核实”，仅空编码显示“未分类”；停用分类可正确显示名称；读写/导出一致（导出 `loadLookups` 对软删分类口径与列表统一） | `apps/api/src/features/master-data/{search-query.ts,read.ts,export-catalog.ts}`；`apps/web/src/features/master-data/{product-table.tsx,use-master-items.ts,select.tsx}`（T3 owner）；API/Web 测试、`master-p11`/`product-batches` E2E | 第 201 个分类、A1/A10 精确、停用分类、分类读取失败、重试、导出与筛选一致；名称解析失败与空分类文案可区分；不因缓存缺失误判未分类 |
| **06** | 商品行批次新建未传已选货主/商品/锁定，可能选到别的商品后当前列表看不到；标题/空态缺上下文；等级“—”易误解 | 批次抽屉启动新建时复用当前商品上下文（`initialOwnerCode`、`initialProductId`、`lockParties`；复用现有 props，不改 `document-lines/batch-select.tsx` 等调用方语义）；服务端校验商品存在且属于该货主，失败可重试、不默认货主；抽屉标题/页头显示货主、品名、规格；空态写“该商品暂无批次”并说明范围；等级说明“等级随批次在单据行与桶层记录”；等级列 Tooltip/说明可聚焦（键盘可读，不用不可聚焦 `span`）；旧深链无商品提示先选商品；批量导入保留逐行识别商品范围（行为不变） | `apps/web/src/features/master-data/{products-view.tsx,batches/batch-table.tsx,batches/batch-editor.tsx,batches/copy.ts}`；`tests/e2e/product-batches.spec.ts` | 两个货主同名商品不串；无商品深链提示；关闭回原列表/页码；新建后当前列表可见；批次模板仍无等级列；等级说明可见且键盘可读；`document-lines` 调用方不回归 |

### 5.2 第二优先级：操作范围、状态与恢复路径随时可见（07–15）

| # | 审查发现（摘要） | 整改口径（必须达到） | 主要文件 | 验收标准 |
|---|---|---|---|---|
| **07** | 跨资料搜索只回传 name；列表输入 `defaultValue` + 仅 keyword 非空时更新的副作用，页签复用可能残留旧条件；搜索下拉不显示总数/身份；缺稳定定位引用 | 列表搜索框改受控输入 + 显式生效条件（回车/查询按钮生效）；手动切页签按既定规则清理；质量跳转重置无关筛选；外部来源更新同时重置第一页；下拉每组标“共 N 条，展示前 M 条”；同名补充货主/规格/可显示的外部编码（不展示内部键）；搜索命中增 `model`/`externalCode`/`ref`（可选；`ref` 仅程序定位、不展示/不进 DOM/导出/日志/错误提示）；导出只在草稿生效后按当前条件执行且条件与列表一致；**后端补导出 owner 可筛选校验与列表一致（列表 422 时导出同样 422，不再导出 200）**；跨签/返回/清空/同名跨货主一致 | `packages/contracts/src/master-insights.ts`；`apps/api/src/features/master-data/{insights.ts,export-catalog.ts,read.ts}`；`apps/web/src/features/master-data/{master-global-search.tsx,use-master-search.ts,product-table.tsx,catalog-table.tsx,vehicle-table.tsx,query-params.ts,use-master-export.ts}`；E2E `master-b6a`/`master-p11` | 同页连续搜索、返回、清空、跨签、同名跨货主、外部编码命中、导出条件一致；下拉展示总数与身份；稳定引用仅程序使用且不出现于 DOM/导出/日志；不出现 UUID/内部键；导出/列表校验一致；**F-02：`ref` 仅商品 `product_id` / 分类·仓库·客户·货主编码；车辆无业务编码不返回 `ref`、用 `keyword`/`name`（车牌）定位，不得用 vehicle id 冒充（T3 Wave 2 消费）** |
| **08** | 字典下拉加载中显示“加载失败”；字典页切类型清 state 但不清受控输入；默认排序取自当前筛选最大+1；文案建议停用后重建同名（API 拒绝停用重名）；编辑抽屉切停用保存未二次确认 | 加载与失败分开（“正在加载”/失败+重试）；切类型清空可见关键词与状态；默认排序交后端按整类末位（`displayOrder` 不传，后端现有逻辑）；文案改为“已被引用，可停用后新建其他名称。恢复原名称请重新启用。”且与同类型停用重名拒绝一致；编辑抽屉切为停用再保存走二次确认；被引用停用不重写商品原值；取消恢复原状态；旧库 409、重名、使用数>0 保持 | `apps/web/src/features/master-data/dictionaries/{product-option-select.tsx,dictionary-panel.tsx,option-editor.tsx,copy.ts,queries.ts,readiness.ts}`；`apps/api/src/features/master-data/options/{service.ts,router.ts}`（如需确认）；E2E `master-p11`/相关选择器 | 筛选 KG 后新增排整类末位；慢网/失败重试；旧库 409；重名（启用/停用）拒绝文案；使用数>0 停用；切类型清空；停用二次确认 |
| **09** | 摘要/列表/质量条时间与范围不清；联系人/车辆/导入后的失效不全，汇总与跨资料搜索各有缓存键；重复名称合计只开客户；质量条生成时间未展示 | 统一失效相关键：联系人增改→联系人/资料列表/汇总/跨资料搜索；车辆增改→车辆/汇总/搜索；档案/批次/导入→对应列表+汇总+搜索（含车辆）；标签明确“启用数”（失败“—”保留）；质量条标“全档案”与生成时间（`generatedAt`），保留未获取与真实 0 的区别；**商品摘要/质量计数=全档案（含停用货主/停用商品）、列表默认=启用货主是既定口径，只在 UI 标注不改计数**；重复名称 = 客户+货主+仓库同名行数之和并给三类拆分（契约 `duplicateNamesBy`，可选字段），链接可在三类中选择目标；汇总失败不影响列表可用；**API 无缓存缺陷，缺口在 Web 失效键** | `packages/contracts/src/master-insights.ts`；`apps/api/src/features/master-data/insights.ts`；`apps/web/src/features/master-data/{use-create-contact.ts,use-update-contact.ts,use-create-vehicle.ts,use-update-vehicle.ts,use-master-import.ts,use-create-master-item.ts,use-update-master-item.ts,queries.ts,keys.ts,quality-bar.tsx,master-tab-label.tsx,page.tsx}`；E2E/单测 | 新建车辆/补联系人/导入后摘要与搜索更新；仅仓库重名；质量条显示全档案与生成时间；三类拆分之和等于合计；汇总失败仍可查列表；未获取与 0 区分；停用货主商品只在全档案计数、默认列表不含 |
| **10** | 客户/货主 1280 表体宽 976，列宽合计 1110/1090，右固定操作列遮挡状态；SCROLL_X 与列宽不一致；无内容仍渲染操作列 | 列顺序把状态前移到名称/编码之后；客户列宽 152/132/80/100/124/178/210（操作 210）、货主 184/80/108/128/236/240（操作 240），均合计 976；地址可收缩、聚焦/悬停看全文；`SCROLL_X` 与列宽同步；无操作内容时不渲染操作列（或不留空白固定列）；其余页签列宽保持/同步核对；勾选/展开不造成整表位移；**密度门槛见 §3.1（商品 1440≥8/1280≥6，目标 10/9；客户/货主 1440/1280 同屏状态+电话+关键操作）** | `apps/web/src/features/master-data/catalog-table.tsx`（列定义/`SCROLL_X`/操作列）及对应列偏好键；`tests/e2e/master-p11.spec.ts`/相关 1280 断言；T9 基线/实施后几何 | 1440/1280 初始横向位置可见名称、状态、电话与关键操作；操作列不遮挡状态；表格零页面横滚；勾选/展开无整表位移；地址全文可读；商品页首屏行数达标（T9 独立复评） |
| **11** | “导出当前视图”易被理解为所见列，实际导出固定标准业务列（商品 14 列）且去分页 | 文案/说明改为「导出筛选结果」与“全部命中，使用标准列”（按钮可用“导出筛选结果”；tooltip/说明/成功提示写清“全部命中、标准业务列，上限 20,000 行”）；**不改为所见列**；标准列以服务端既有固定表头为准（商品：货主/品名/规格/商品分类/外部编码/包装类型/包装颜色/扎带颜色/单位/最低库存预警(吨)/最高库存预警(吨)/备注/状态/更新时间；其余按现有标准列）；货主导出无编码；返回条数/上限提示；列偏好改变不影响标准列 | `apps/web/src/features/master-data/{use-master-export.ts,copy.ts,product-table.tsx,catalog-table.tsx,vehicle-table.tsx}`；`apps/api/src/features/master-data/export-catalog.ts`（列保持，必要注释）；`docs/MASTER_DATA_SPEC.md` §16；E2E `master-p11`/导出相关 | 跨页/更改列偏好/自定义筛选下导出一致；20,000/20,001 边界与 422 提示；文案不再承诺“所见列”；货主无编码；不改列与上限 |
| **12** | 货主作业设置/字典/映射可直接关闭丢失草稿；载入历史会重置当前草稿；缺版本与差异说明；映射 20 行分页 vs 契约 1,000 动作，超限后整批无提示失败 | 作业设置抽屉：标题带货主与当前生效版本，吸底显示本次差异与“保存并生效”（唯一主操作）；关闭/Esc/遮罩/载入历史统一 dirty 检测与确认，载入历史前确认；保存仍带 `baseRevision`（owner capability 已有 409），冲突保留输入并提示；字典/映射/字段等抽屉同类保护（**字典/存量映射当前无 baseRevision/预览令牌；P23 用 K2 `planFingerprint`/`expectedFingerprint`；不强行给字典加 CAS**）；映射：跨页提示与 1,000 动作上限提前检查（早于整批提交；**超限返回显式错误 `MASTER_OPTION_PLAN_TOO_LARGE` 422**，非泛化校验错误），问题行可定位/跳转，失败保留草稿；不得静默分批写；`plan()` 不发送无效 `keep` 动作导致超限（只提交有效非保留项或按服务端约定）；**B 决策（P23-24）：存量映射 `/master/options/legacy/{preview,apply}` 纳入既有 bulk 256KB 请求上限，合法 1,000 动作可提交，1,001 由服务层 422 `MASTER_OPTION_PLAN_TOO_LARGE`（非 413/ZodError/500）；`totalItems` 仍供 T6R 提前阻断；不改其他接口/限流策略/权限/迁移** | `apps/web/src/features/master-data/owner-capability/{drawer.tsx,model.ts,keys.ts,use-owner-capability.ts,sections.tsx,copy.ts}`；`dictionaries/{dictionary-panel.tsx,option-editor.tsx,legacy-mapping-drawer.tsx}`；`custom-fields/custom-field-editor.tsx`；`components/form-protection/*`；E2E `p5-3-owner-capability-catalog`/`master-p11` | 10/11 项跨页改选与 1,001 项处理范围；**HTTP 合法 1,000 动作可提交（bulk 256KB 路径，非 413）；1,001 返回 422 `MASTER_OPTION_PLAN_TOO_LARGE`（非 ZodError/500）；`totalItems` 提前阻断仍有效**；关闭/Esc/遮罩/载入历史均确认或保留；冲突保留输入；保存后版本/差异刷新；取消不产生写入；同方案重放幂等与指纹冲突 409 区分 |
| **13** | 管理目录把全局设备交接放在指定货主下，范围易混淆；`CATALOG_PAGE_SPEC` §18.2 写交接只读，与现有 Web 交接动作不一致；发布确认缺货主/原版/目标版/增减 | **不改现有交接权限/动作**（确认交接、客户端归属、补充原单商品行等按现状与 `MULTI_USER_SPEC` 矩阵保留）；界面明示两个范围：「本货主候选交接证据（基准版本，只读展示）」与「全局设备交接（不按货主隔离，含现有动作）」；发布确认补货主、原版、目标版、增减与变更（**原版 vN 用现有只读 `GET /catalog/versions/:id` 读取，不新增契约字段**；无 `againstLabel` 时不得显示 `baseVersionId` 等内部 ID；基准已变化时提示“基准版本已变化，需重建候选”并禁用发布，服务端 CAS 仍最终权威；空候选保留空目录确认）；候选存在期间仍查当前版；**A-01**：owner 停用/目录关闭时 `overview.gate.allowed` 置 false（T2 Wave 1）且前端按 `ownerActive && ownerCatalogEnabled && gate.allowed` 禁用上传/复制/发布入口并说明（T5 Wave 4；不改权限/动作）；**规格与现状冲突只登记决定**（`CATALOG_PAGE_SPEC` §19 注记：§18.2“交接只读”指候选证据只读展示，不覆盖既有 Web 交接动作；不改权限）；实际写操作在后续独立验证环境验证 | `apps/web/src/features/catalog/{manage-panel.tsx,handoff-panel.tsx,handoff-detail.tsx,handoff-bind.tsx,handoff-clients.tsx,candidate-evidence.tsx,candidate-publish.tsx,candidate.tsx,page-copy.ts,candidate-copy.ts}`；`apps/api/src/features/catalog/read.ts`（A-01）；`docs/CATALOG_PAGE_SPEC.md` §19；E2E `catalog-versioning`/`catalog-handoff`/`catalog-ui-states`/`p5-3-owner-capability-catalog` | 两角色、两个货主都有/无 v1、未收齐、无记录、禁止发布（含 A-01）、重复上传、放弃、显式重建场景；范围标签可见；发布确认信息齐全且无内部 ID；权限/动作行为零变化（diff 核对）；候选期间查当前版 |
| **14** | 轨迹抽屉多行都写“该货主目录版本”难辨；差异/交接重量格式不统一（T2/T5 复现：trace 缺 `ownerVersionNo`；`createdAt`/`publishedAt` 为库内 UTC 原文，直接 `listTime` 会差 8 小时） | 契约 `GET /catalog/barcode-trace` 的 `versions[]` 增 `ownerVersionNo: number \| null`（货主内版本号，按该货主版本序列；旧全局/未知为 null，不用全局自增编号替代）；**K1b**：trace 的 `createdAt`/`publishedAt` 由后端转为 ISO 8601（UTC，`isoDate`），契约 `z.iso.datetime()`，Web 统一走 `listTime`（版本历史/详情用到的 `createdAt`/`publishedAt` 同口径，按回归成本定范围）；同一货主内“首次/最近”按 `ownerVersionNo` 升序（缺失按原 `versionId` 兜底；legacy 沿用原语义），首末标签用行内 `ownerVersionNo`；轨迹抽屉每行显示上传/发布时间与中文状态（已发布/待发布/已放弃），`ownerVersionNo` 缺失显示“版本号待核实”，待发布/已放弃不显示伪造发布时间；差异页/交接页重量统一走既有千克格式化，时间走 `listTime`（`handoffSummary` 无登记时间字段：只格式化现有 `lastSeen`/`confirmedAt`/候选证据 `createdAt`，不伪造登记时间；全局交接登记时间登记为既有规格缺口 G-02） | `packages/contracts/src/catalog-query.ts`；`apps/api/src/features/catalog/{query.ts,repository.ts}`；`apps/web/src/features/catalog/{barcode-trace-drawer.tsx,query-display.ts,diff-preview.tsx,handoff-detail.tsx,handoff-clients.tsx,version-history.tsx}`；API/Web 测试 | 同一条码三版（v1/v2/v3 或待核实）、更重/更轻、未发布、同号不同货主；单包 300000 克显示 300.000 千克；时间走 `listTime` 且不再差 8 小时；legacy 语义保持；不使用全局自增号；不误写“已发布”；首末可区分 |
| **15** | 导入错误行被窄列压成竖排（批次多商品列、固定宽 928px）；预览后选文件区不折叠；原因列无最小宽；摘要混淆错误与跳过；货主导入不应套通用编码列 | 预览完成后折叠选文件区；行号/结论/原因优先；原因列最小宽 240 或允许表内滚动/合并商品名称与规格；保留原文件行号与错误行 CSV；明示“只导入 1 行，另有 2 行错误未导入”，已有档案跳过单列；确认继续二次核对，全部错误禁确认；确认中断保留预览；货主导入预览/错误 CSV 不套通用编码列 | `apps/web/src/features/master-data/import/{import-drawer.tsx,rows-table.tsx,copy.ts,error-row-csv.ts}`；`apps/api/src/features/master-data/import/*`（仅货主列/错误清单必要处）；E2E `master-import` | 1 可导入+2 错误、2 可导入+1 错误、全部错误禁确认、确认中断保留预览、货主导入无编码列；原因列 1280/1440 不竖排；错误 CSV 行号/原文/原因可读 |

### 5.3 第三优先级：减少找控件、读说明与恢复错误成本（16–18）

| # | 审查发现（摘要） | 整改口径（必须达到） | 主要文件 | 验收标准 |
|---|---|---|---|---|
| **16** | 查码首屏被两段约 96px 蓝色说明推低（输入框 y≈783）；概览未显示发布时间；发布检查未取到无“尚未核实”；阻断原因与未发布混淆；其他货主 422 可能被吞 | 合并说明为一条，保留“不记录扫码、不扣库存、目录移出不代表出库”，发布检查与查码有效性分开（标签用“允许发布新版本 / 暂不能发布 / 尚未核实”）；**概览展示 `current.publishedAt`（后端与契约早已提供，缺的是前端展示；缺失显示“发布时间待核实”，不用创建时间替代）**；gate 未取到/刷新失败显示“尚未核实”+重试，不把旧“已放行”当最新；区分无版本/已发布零条/关闭/停用/失败/阻断原因；保留其他货主条码 422 提示；已选货主完整码框与结果在 1280×800 首屏内（T5 当前基线：input top 788/bottom 810、查码卡 bottom 932、搜索卡 top 948——**基线未达标**；记录 y/底边）；未选货主不查询；**A-01**：owner 停用/目录关闭时门禁标签与入口一致不出现“已放行” | `apps/web/src/features/catalog/{page.tsx,lookup.tsx,overview.tsx,query-copy.ts,page-copy.ts,spec-summary.tsx}`；`apps/api/src/features/catalog/read.ts`（A-01）；`tests/e2e/catalog-query.spec.ts`/`catalog-ui-states.spec.ts` | 首次未选不查；已选后完整码框与结果首屏可见（1280×800 记录 y/底边，实测达标）；阻断发布仍可区分当前版查码结果；未核实/零条/关闭/停用/失败各有中文；422 保留；刷新失败不显示旧“已放行” |
| **17** | 字段配置旧地址 6 个参数被忽略（本地空查询初始化）；13 列空表不证明长行可读；编号页含内部批号 B10；刷新失败可能丢旧预览；未占用/不可预览混淆 | 字段配置：校验并消费 URL 白名单**六参数（`objectType`/`dataType`/`status`/`keyword`/`page`/`pageSize`）**，清空筛选时清 URL，非法页码明确回退（如回第 1 页；后端已接受旧六参数、未知参数 422）；标签与键、格式与精度、三种规则分组展示；更新时间进详情；0 位与未设置分开（数据层 0 vs null 已可区分）；编号：去掉 B10，改“盘点单独立编号”；刷新失败保留上次成功响应的规则与业务日期 `dateKey` 并就地提示（**不新增 `updatedAt` 字段/迁移**）；区分“未占用”（`preview` 非空）与“不可预览”（`previewError`）；规则/预览仍由服务端提供，不猜号、不发 PUT | `apps/web/src/features/master-data/custom-fields/{custom-field-table.tsx,custom-field-editor.tsx,copy.ts}`；`apps/web/src/features/configuration/numbering-rules.tsx`、`copy.ts`；`apps/web/src/features/document-numbering/{copy.ts,queries.ts}`；E2E `custom-fields`/`master-p11`/`numbering` | 带过滤旧链接（六参数）正确回填并消费；清空清 URL；非法页码回退；40 字符键/长枚举可读；0 位与未设置区分；跨日与刷新失败保留上次成功规则+`dateKey`；文案无 B10；无保存/编辑、无 PUT |
| **18** | 字典/字段空态引导无权限仓管员点击新增；错误时仍显示空列表/“暂无”；质量条固定 32 允许换行；长名称不可键盘查看；行操作可访问名无业务名称；关闭未恢复焦点 | 空态规则：仅请求成功且无筛选时给首次使用引导；有筛选→提供“清除筛选”；失败→错误+重试（不显示空态/引导）；operator 显示只读说明、不引导新增；**加载/失败不闪 0（列表 `total` 不得以 `data?.total ?? 0` 在加载/失败时显示“共 0 条”；T3/T6R/T5 适用页统一，S3）**；质量条改 `min-height` 支持换行；长名称/长值可聚焦/键盘查看全文；选择器保留方向键/F2/分页/底部动作；**关闭轨迹/管理目录/弹层后焦点回触发点（T5 复现轨迹关闭后 `activeElement=BODY`）**；行操作按钮可访问名称带业务名称（如“编辑 合成货主”）；**S1：联系人抽屉/联系人编辑器/由单据表单打开时按角色隐藏写入口（API 已 admin-only，前端不显示、不点击才 403；不改 API 权限）**；**S2：列表联系人列统一“默认启用优先，否则最早启用”，与质量计数/导出/搜索一致；“缺联系人”=无启用联系人**；200% 文本缩放、键盘连续切换、长中文、取消不丢草稿（200% 为 P23 范围验收，T7/T9 记录） | `apps/web/src/features/master-data/{catalog-table.tsx,product-table.tsx,vehicle-table.tsx,quality-bar.tsx,copy.ts,contact-drawer.tsx,contact-editor.tsx,party-fields.tsx}`、`custom-fields/custom-field-table.tsx`、`dictionaries/dictionary-panel.tsx`、`components/ui/*`、`select.tsx`、`forms`；API `party-projection.ts`（S2）；E2E/单测 | 加载/失败/空/有筛选四态互斥；operator 不出现新增引导与联系人写入口（S1）；列表联系人列与质量/导出/搜索一致（S2）；加载/失败不显示“共 0 条”假 0（S3）；质量条换行不破版；可访问名称含业务名；键盘可达与回焦；200% 缩放可用；弹层取消不丢草稿 |

> **复核与登记**：每项由合同指定独立复核人给出「成立/部分成立/不成立/不适用」与具体证据（文件:行、复现步骤、测试/截图路径、对照组）。不成立/不适用必须说明代码现状或规格边界；部分成立须列明成立范围与遗留说明。T1 汇总写入 `P23_ACCEPTANCE` 台账与 `DECISION_LOG`（append-only）；复核结论不得直接写成验收通过。**Wave 0 复核结果（2026-12-17）：T2/T3/T5/T6R/T7/T8 已提交；18 项核心事实在 `5ba47cda` 均可证实（无“不成立/不适用”）；T2 视角 MC-07/09/12/16/17 为部分成立（后端已具备部分能力/缺口在 Web），T5 视角 MC-18 目录子项部分成立，T2 视角 MC-18 后端不成立（后端已支持）；其余成立。详见 `P23_ACCEPTANCE` §2 各行。**

### 5.4 复核新增观察与既有规格缺口（18 项之外，2026-12-17 队长决定）

| 编号 | 来源/关联 | 复核结论 | 处置（纳入本批） | 验收 |
|---|---|---|---|---|
| **A-01** | T5 新增；关联 MC-13/MC-16 | 成立：`catalog/read.ts` 的 `overview()` 在 owner 停用/目录关闭时只向 `gate.reasons` 追加原因，未把 `gate.allowed` 置 false；页面按 `gate.allowed` 显示“已放行”，管理目录上传/复制入口未按 `ownerActive`/`catalogEnabled` 禁用，后端随后 422 | **纳入本批**：T2 Wave 1 修 `gate.allowed = gate.allowed && owner.active && effective.catalog.enabled`（或等价；不改变拒绝码/行为/权限/契约）；T5 Wave 4 概览标签与上传/复制/发布入口按 `ownerActive && ownerCatalogEnabled && gate.allowed` 守卫并说明；`abandon` 保留现有路由语义；**不改权限/动作/迁移** | owner 停用/目录关闭/门禁阻断时概览不出现“已放行”；入口按原因禁用/提示；后端 422 仍最终权威；权限/接口零 diff（除 T2 gate 语义）；API + E2E |
| **S1** | T3 新增；并入 MC-18（权限/可访问性） | 成立：`ContactDrawer`/`ContactEditor` 未按角色隐藏写入口；API 写联系人/车辆/资料均 admin-only，但由单据表单 `PartyFields` 打开的收送货档案抽屉对 operator 也显示新增/编辑/停用/默认按钮，点击才 403 | **纳入本批**：T3 Wave 2 按角色隐藏/只读（operator 不显示写按钮、显示只读说明）；**不改 API 权限/角色/权限点** | operator 无联系人写入口、无点击 403；admin 行为不变；API 权限不变 |
| **S2** | T3 新增；关联 MC-01/MC-09 | 成立：列表只投影“默认联系人”（`party-projection.ts`），而质量计数与列表/导出/搜索用“默认或最早启用”；无默认联系人时列表显示“—”、质量条/导出有联系人 | **纳入本批**：按既定口径统一为**默认启用优先，否则最早启用**；缺联系人=无启用联系人；T2 Wave 1 修后端投影（如需），T3 Wave 2 消费；不新增/不改权限 | 列表联系人列与质量条/导出/搜索一致；1 个启用非默认联系人时列表有名字且质量条不计缺；仅有停用/从未建立仍算缺 |
| **S3** | T3 新增；并入 MC-18（不闪 0） | 成立：商品/分类/仓库/客户/货主/批次等列表 `total: data?.total ?? 0` + `showTotal`，首屏加载/失败显示“共 0 条”；错误时表格空态与 `RequestError` 并存 | **纳入本批**：T3（基础资料列表）、T6R（字典/字段）、T5（目录适用处）在加载/失败态不显示假 0/空态，四态互斥 | 加载/失败/空/有数据互斥；加载/失败不闪“共 0 条”；错误时不同时出现空表文案 |

**既有规格缺口/后续项（不纳入 P23，不宣称已解决）**

| 编号 | 缺口 | 处置 |
|---|---|---|
| **G-01** | 同规格重量偏离均值 >10% 标黄（`CATALOG_PAGE_SPEC` §4/§13/§18.1 要求；当前 API/契约/搜索表/规格分组均无实现） | **不纳入 P23**：比较基数（均值/中位数）、比较精度（克/毫克）、适用范围（查询结果行/分组表）、是否需契约字段均未定义；不属 18 项，且需超出 K1–K4 的契约增量；登记为既有规格缺口与后续项（`DECISION_LOG` P23-17）。不得作为上传拒绝条件；P23 不写“已解决” |
| **G-02** | 全局交接“交接登记时间”（`CATALOG_PAGE_SPEC` §9 表列；`handoffSummary` 无 `createdAt` 字段，仅 `confirmedAt`/`lastSeen`） | **不纳入 P23**：不新增字段、不伪造、不用确认时间冒充登记时间；本批只格式化现有时间字段；登记为既有规格缺口与后续项（`DECISION_LOG` P23-18） |
| **G-03** | 目录关闭/停用后查询 422（`P5_3_SPEC` §4.6 `catalog.enabled=false` 时查询 422 `OWNER_CATALOG_DISABLED`）与 A-01 页面仍可操作的现状差异 | **不改语义**：保留既有查询 422 与只读回放边界；P23 只修发布门禁/入口显示，不改查询权限/错误码；作为现状注记登记（`DECISION_LOG` P23-18） |

> 另：T8 W0-06 凭据处置（审查报告 §2 自曝的本地演示密码/预览库凭据）不属实现缺陷，已列 `P23_ACCEPTANCE` §9 交用户/队长处置；本批文档/证据不得出现任何密码或库凭据。

### 5.5 多货主条码→商品映射口径（2026-12-17 用户关切；队长核对当前代码；非缺陷、口径确认；T5 Wave 4 落实文案/标注/回归；T2 不改映射机制；不新增迁移/契约）

> 用户 2026-12-17 关切：“多货主模式不能按 `003A0001598→商品编码 003`，太死了，货主是多样性的”。队长核对当前代码：新导入上传**不解析条码前缀**；`productId` 只来自货主作业设置配置的“商品编码列”值（`owner_capability.catalog.columns.productCode`），按同货主商品 `external_code` 匹配；无商品编码列/未匹配=未映射（允许，仅参考重量；不自动建商品/批次）；`legacy_product_code` 仅旧全局历史（legacy 行 `product_id`/`source_product_code` 为空），不用于新映射。**结论：当前映射机制已符合，本批不改机制（T2 无需改），只补口径/文案/标注与回归（T5 Wave 4）。**

| # | 口径（生效） | 落点/验收 |
|---|---|---|
| M-01 | **禁止按条码前缀/位置推断商品编码**（如 `003A0001598→003`）；沿 `P5_3_SPEC` §6.1/§6.3 口径：条码是不透明字符串（1–80 位、区分大小写、保留前导零、不截前三位、不做前缀匹配、不做大小写/全半角归一），**不得按固定前缀/位置认商品** | §5 #03/§5.5；`P23_ACCEPTANCE` §2.6/M-01、CAT-11、BC-14；T5 回归“前缀 003 不自动命中” |
| M-02 | **归属只来自货主配置的“商品编码列”值**（该货主当前能力版本 `catalog.columns.productCode` 指定的列位置取值 `source_product_code`），按**同货主**商品 `external_code` 匹配（同货主唯一命中→绑定 `product_id`）；**同一完整码在不同货主可各自映射到不同商品**（同码跨货主并存、互不覆盖）；未配置/未匹配=未映射（允许，仅参考重量/预填）；**不自动创建商品/批次**；命中商品属于其他货主→整版拒绝（既有口径不变） | §5.5；`P23_ACCEPTANCE` CAT-11/BC-14；T5 回归“同码两货主映射不同”“缺商品编码列不映射” |
| M-03 | **无商品编码列时全部未映射**：不猜 `003`、不按列位猜、不按旧数据猜、不按其他货主商品猜；仅显示参考重量/预填，不显示/不推断商品归属；查询/搜索/上传预览/管理目录文案明示“未映射（仅资料/参考重量）” | §3.6/§3.7/§5.5；`P23_ACCEPTANCE` CAT-11；T5 文案/回归 |
| M-04 | **旧全局 legacy 只读**：`legacy_product_code`/`source_product_code`/`product_id` 仅历史保留（legacy 行 `product_id`/`source_product_code` 为空），**不得作为当前商品归属、不得用于新上传**；旧全局目录只读查看/回放/复制为所选货主候选（复制不重新解析/不改码；`product_id`/`source_product_code` 保持为空，不继承旧全局归属、不自动重映射）；当前归属/新上传只按该货主配置与商品 `external_code` 走 M-02 | §3.7/§5.5；`P23_ACCEPTANCE` M-01/CAT-09/BC-14；T5 旧全局标注与回归（legacy 只读、不参与新映射） |
| M-05 | **文案与标注（T5 Wave 4）**：目录上传/上传预览/候选差异/查码/搜索/管理目录/旧全局目录等位置明示“不按条码前缀推断商品；未映射仅参考重量/预填；旧全局目录只读、不用于新上传/当前归属”；不展示/不暗示“前缀=商品编码”；帮助文本以 `P5_3_SPEC` §6.1/§6.3 与本表为准 | T5 Wave 4 合同；`P23_ACCEPTANCE` CAT-11/M-01；不改权限/写链/契约/迁移 |
| M-06 | **未来需求另批**：若以后要“货主级显式商品别名/映射表”或“按货主配置条码解析规则/前缀规则”，属**新增需求**——先登记 `DECISION_LOG` 与规格、评估契约/迁移/兼容/权限，另批实现；**不在 P23 擅做**（不新增映射表/迁移/契约/解析规则；T2 不改映射机制） | `DECISION_LOG` P23-23；`P23_SPEC` §9；`P23_ACCEPTANCE` §2.6/M-01 |

> 验收（T5 Wave 4 回归，`P23_ACCEPTANCE` CAT-11/BC-14）：①同码两货主各自映射不同商品（互不覆盖）；②前缀 `003` 的完整码不因前缀自动命中/归属；③缺商品编码列→全部未映射（仅参考重量/预填）；④legacy 只读、不用于新上传/当前归属、复制候选不继承旧归属；⑤文案/标注可见；⑥不改映射机制/权限/迁移/契约。测试/截图落 `.local/evidence/p23/t5/**` 与 `.local/evidence/p23/t7/**`（不进 Git）；不写验收通过。

---

## 6. 契约增量（兼容、无迁移）

> 用户 2026-12-17 允许必要的兼容性增量契约并同步契约/OpenAPI/规格，**不新增数据库迁移**。以下为最小集合；实现如需增减字段名/形态，须先在 `DECISION_LOG` 登记、同步本文件与 `P23_ACCEPTANCE` 后再改。所有新增字段尽量可选/可空，旧调用方不传/不读仍工作；不得静默扩大来源或权限。

| # | 契约/接口 | 增量 | 语义与兼容 | 消费/验收 |
|---|---|---|---|---|
| K1 | `packages/contracts/src/catalog-query.ts` · `catalogBarcodeTraceResultSchema.versions[]`；`GET /api/v1/catalog/barcode-trace`（owner 与 legacy） | `ownerVersionNo: number \| null`（契约字段可选/可空，服务端总是返回）；**K1b**：trace 的 `createdAt`/`publishedAt` 输出改为 ISO 8601 UTC（`isoDate`），契约 `z.iso.datetime()`；版本历史/详情 `createdAt`/`publishedAt` 同口径（按回归成本定范围，至少 trace） | 货主内版本号（`catalog_versions.owner_version_no`）；旧全局版本/无归属为 `null`；**不得用全局自增 version_id 替代**；首次/最近按 `ownerVersionNo` 升序（缺失按 `versionId` 兜底；legacy 原语义）；时间由库内 UTC 原文改 ISO（修复 `listTime` 差 8 小时；现有 `deepEqual`/字符串断言按“先证明旧断言失效”同步）；旧响应消费方忽略新字段即可；无迁移 | 轨迹抽屉显示 vN 或“版本号待核实”；时间 `listTime` 正确；API 测试三版/legacy/同号不同货主/时间格式；OpenAPI 同步 |
| K2 | `packages/contracts/src/master-options.ts` · `masterOptionLegacyPreviewSchema` / `masterOptionLegacyApplySchema`；`POST /api/v1/master/options/legacy/{preview,apply}` | 预览：`affectedProductCount`（有效非保留动作命中的商品 id 去重数）、`newOptionCount`、`planFingerprint`；应用响应：`affectedProductCount`；请求：`masterOptionLegacyPlanSchema` 增可选 `expectedFingerprint`；**新增/响应字段全部 optional（服务端总是返回；老客户端/老服务兼容）** | 保留 `totalAffected`/`appliedRows` 为“覆盖处数”（含原值未变行；去重商品数 ≠ 实际值改变商品数，**不新增 `changedRows`**）；**`newOptionCount` 规则**：仅统计有效 `create` 动作，按 `(type, newName)` 去重，排除同类型已存在名称（含停用）及计划内重复/无效动作；**`planFingerprint`**：对规范化计划（type/value/action/optionId/newName/memo，不含 UI 字段）+ 各动作影响行数/影响商品集合 + 目标项存在/启用状态做确定性摘要（如 SHA-256 hex），任何影响预览结果的变化都应改变摘要；`expectedFingerprint` 可选，缺失按原行为（保留同方案重跑幂等）；提供且与服务器重算不一致 → **409 `MASTER_OPTION_PLAN_CHANGED`** 要求重新预览；**1,000 动作超限返回显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`（含 limit/totalItems 说明，不再只有泛化校验错误）**；提交时服务端始终重算；禁止沿用旧确认；无迁移 | Web 映射抽屉计数/文案/冲突/超限提示；API 测试同商品两列、仅保留、目标停用、预览后改选、指纹冲突、同方案重跑、1000/1001、`newOptionCount` 边界；**B 决策（P23-24）**：`/api/v1/master/options/legacy/{preview,apply}` 纳入既有 bulk 256KB 请求上限（`JSON_BODY_BYTES.bulk`；`apps/api/src/app.ts` + `bulk-request-limits.test.ts`），合法 1,000 动作可提交（非 413）、1,001 由服务层 422 `MASTER_OPTION_PLAN_TOO_LARGE`（非 ZodError/500）；`totalItems` 供 T6R 提前阻断；不改其他接口/限流策略/权限/迁移；OpenAPI（无契约变化） |
| K3 | `packages/contracts/src/master-insights.ts` · `masterSearchHitSchema`；`GET /api/v1/master/search` | 可选 `model`（商品规格，其余为 null/省略）、`externalCode`（可显示的外部编码，空省略）、`ref`（仅供程序定位的稳定引用：**商品为 `product_id`，分类/仓库/客户/货主为编码；车辆无业务编码 → 不返回 `ref`**；**不得展示/导出/进 DOM/日志/错误提示**）；全部 optional。**F-02（T8 Wave 1 评审，P23-26）：车辆不得以 `vehicle id` 冒充业务编码；车辆用现有 `keyword`/`name`（车牌）定位；T2 修正契约 JSDoc「车辆为其 id」→「车辆无业务编码，不返回 ref」；T3 Wave 2 按此消费** | 保留 `total` 与 `items` 分离（总命中 ≠ 返回前 M 条）；分组成员与 `limit`（默认 5、最大 20）不变；不返回 UUID 以外的内部键展示；新增字段可选，旧客户端忽略；无迁移；**车辆返回 `ref: null`/省略（不复用 id）** | 下拉显示“共 N 条，展示前 M 条”、同名补货主/规格/可见外部编码；点选定位准确（商品用 `ref`；车辆用 keyword/name 车牌）；UI/DOM/导出/日志/错误提示不出现 `ref`/UUID（测试断言）；API/Web 测试（含车辆无 ref、T3 消费） |
| K4 | `packages/contracts/src/master-insights.ts` · `masterQualitySchema`；`GET /api/v1/master/summary` | `duplicateNamesBy?: { customers, owners, warehouses }`（可选；服务端总是返回；各为非负整数；三项之和 = `duplicateNames`；无法核实则省略并保留合计） | 旧 `duplicateNames` 保留；质量条链接可在三类中选目标；无法核实时保留总数与三类入口；三项之和必须等于合计（同一次查询）；无迁移 | 仅仓库重名/客户+货主同名/三者合计；汇总失败仍可查列表；API/Web 测试 |
| K5 | 导出（`GET /api/v1/master/:catalog/export`、`POST /api/v1/catalog/export` 等） | **无契约/列变更** | 维持固定标准业务列与 20,000 上限、422 `EXPORT_TOO_LARGE`；只改文案/说明/测试（第 11 项）；**后端行为修复（非契约）：导出补 owner 可筛选校验与列表一致（`assertOwnerFiltersSearchable`），列表 422 的条件导出同样 422**；目录导出沿用现有上限/口径不改 | 导出筛选结果/标准列文案；边界测试；列表/导出校验一致（07/11） |
| K6 | OpenAPI 与文档 | `npm run openapi` 重新生成 `docs/api/openapi.json`、`docs/api/ENDPOINTS.md`，随实现提交；同步 `MASTER_DATA_SPEC` §16、`CATALOG_PAGE_SPEC` §19、`MASTER_CONFIG_TEAM_ALIGNMENT` §7、`NUMBERING_SPEC` §8、`PAGE_REDESIGN_SPEC` P23 段。**F-04（T8 Wave 1 评审，P23-26）：`/master/options/legacy/preview` 的 OpenAPI 请求体不得声明仅 apply 有意义的 `expectedFingerprint`（T2 拆 preview 请求 schema，或至少在 OpenAPI summary/字段说明注明「preview 忽略」，并在生成物核对）** | 契约单一来源；不新增端点/权限/迁移；生成物纳入 diff 核对；**preview/apply 请求 schema 分离或注明（F-04）** | `npm run openapi` 后生成物与契约一致；preview 生成物不含仅 apply 字段或已注明忽略；T2/T8 核对 |

- **不做的契约变更**：不改 `catalogLookupResult` 既有语义（版本上下文已在结果中）；不改目录发布/交接/导入/编号发号/导出列/权限；不新增“按货主隔离字典”或任意枚举；不改 `master_products` 身份/库存键。
- **可选未列项**：`categoryName`（商品列表/详情按行补名）如 T2/T3 选择服务端按行补名而非按已见编码补查，属 K1–K4 之外的兼容增量，须先在 `DECISION_LOG` 登记并同步规格/验收后再加（可选/可空，与导出口径一致）；否则走前端按已见编码补查，不改契约。
- **如发现还需增量**：先在 `DECISION_LOG` P23 新增条目并同步 `P23_SPEC`/`P23_ACCEPTANCE`/对应规格，再实现；禁止只改对话或代码。
- **契约细节定稿（2026-12-17，`DECISION_LOG` P23-19）**：K1（含 K1b 时间 ISO）、K2（可选字段/指纹输入/`newOptionCount` 规则/`MASTER_OPTION_PLAN_TOO_LARGE`）、K3/K4（全部 optional；`ref` 不进 DOM/导出/日志）按上表执行；OpenAPI 由 T2 `npm run openapi` 生成并随实现提交；无迁移、无新端点/权限。

---

## 7. 测试、验证与证据

- **子批（L0/定向/L1/L2）**：`npm run check:preflight`（L0）+ 定向 API/契约测试 + 定向 Web 单测（`npx tsx --test apps/web/tests/<file>.test.ts`）+ `npm run test:e2e:impact -- --base=<ref>`（L1；impact-map 先行、无映射 fail closed；`packages/contracts`/`apps/web/src/pages`/`components` 命中 `all` 时按合同定向 spec 集并记录清单）+ `npm run build`（L2；同一时间一个构建执行者）+ T2 的 `npm run openapi`。**禁止子批完整 `npm run test` / 完整 `npm run test:e2e`。**
- **`npm run test` 与 Web 单测**：`npm run test` 保持既有全量构成（不含 `apps/web/tests`，不改 `package.json`）；T7 在 L2/最终候选补充跑 `npx tsx --test apps/web/tests/*.test.ts` 并记录，作为 P23 验收证据（`DECISION_LOG` P23-20）。
- **impact-map（T7 唯一 owner）**：T7 补 4 处既有缺口（catalog API → `p5-3-owner-capability-catalog`；master-data API → `master-p11`/`p5-3-owner-capability-catalog`/`custom-fields`/`custom-field-search`；configuration → `retry-numbering`/`p5-3-owner-capability-catalog`；custom-fields web → `custom-field-search`/`custom-field-values`），并把各 Wave 新增 spec 显式登记；实现者只需报告新 spec 名，不自行改 map；新增 spec 必须被非 `all` 项显式覆盖；`catalog-*` 只进目录套件；map 改动由 `scripts/e2e-impact/*.test.ts` 校验；`tests/e2e/` 下 helper/fixture 改动触发 L1 `all`，子批按合同定向 spec 集记录。
- **受影响测试（预计，以实际 diff 为准）**：API/契约：`master-insights`、`master-p11`、`master-options`（legacy 映射）、`catalog-query`（trace/lookup/versions）、`master-data`/`catalog-http` 导出/导入、`handoff`、`openapi-schemas`、`custom-fields`、`master-numbering`；Web 单测（T7 计划建议）：`master-config-helpers`、`master-capability-model`、`catalog-query-model`、`master-config-state`（实际以 T7/T3/T5/T6R 合同为准）；E2E：`master-b6a`、`master-import`、`master-p11`、`product-batches`、`custom-fields`、`custom-field-*`、`numbering`、`retry-numbering`、`catalog-query`、`catalog-ui-states`、`catalog-versioning`、`catalog-handoff`、`catalog-abandon`、`catalog-exports`、`p5-3-owner-capability-catalog`（及合同列出的相关定向 spec）；T7 计划中的新增建议 spec（`master-data-*`/`master-config-*`/`catalog-*`）由 T7 与 captain 裁剪后登记入 map。新增/改名 spec/目录/夹具先由 T7 同步 `tests/e2e/impact-map.json`。
- **测试代码修改**：先证明旧写法稳定失败或规格已变更；说明改动前后复现率、调用方回归、是否降低覆盖；禁止删断言、加固定 sleep/retries/fixme、放宽阈值；测试改动与产品改动同等评审/登记；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER`（P23 段，如适用）；旧 UI/文案 exact 耦合与 helper 影响面按 T7 `plan.md` §9.1/§9.2 逐项核对（`master-p11`/`master-import`/`product-batches`/`custom-fields`/`numbering`/`master-search-helpers` 等）。
- **视觉与量测**：T7/T9 在真实构建下 1440×960 与 1280×800 截图与关键态（六页签默认/空/失败/筛选/批量/更多/抽屉/导入预览/联系人/作业设置；业务配置四块；条码查询命中/未命中/改码/版本变化/失败、管理目录各章节、发布确认、交接两范围、轨迹）；**按 §3.1 密度门槛（商品 ≥8/≥6；客户/货主同屏状态+电话+关键操作；无页面横滚；其余按关键信息/操作可达）记录首屏行数/首行 y/表宽/固定列遮挡/横滚**；T9 独立复评；截图/量测落 `.local/evidence/p23/**`（不进 Git）；不写样本库/常驻预览库/生产，不向样本库造数制作截图（需造数先批准）。
- **独立验证/评审/设计审计**：T7 功能验证/L2/量测（及最终合并候选 L3 唯一执行者）；T8 代码/契约/权限/不变量/18 项关闭评审；T9 非实现者设计理念审计（对照历史/H/A/B，principle gap 必须修复，acceptable deviation 记录理由与影响）；实现者不得给自己签评审/视觉通过；`needs_revision`/`reject` 未关闭不得进入下一阶段或 L3。
- **证据边界**：命令/退出码/数字/截图/失败冻结与测试台账只落 `.local/evidence/p23/**`、`.local/p23-test-ledger.md` 与用户报告；仓库内文档只登记结论与指针；本文件不预写任何通过。T7 计划 `.local/evidence/p23/t7/plan.md`、T2/T3/T5/T6R/T8 报告 `.local/evidence/p23/<member>/audit.md|wave0-review.md` 为复核输入，不是验收通过。

---

## 8. 发布单元、L3 门禁与状态

- **发布单元**：**P22（系统管理 B + 导航 + 库存查询内边距）+ P23（资料与配置组专项整改 + 视觉重构）** 合并为一个候选；**P22 L3 暂缓**（用户 2026-12-17，P22 单独 L3 未执行，已在 P22 文档与 `DECISION_LOG` P22-21 记录）；P23 不单独合并。
- **子批**：Wave 1–4 及测试同步/独立验证/评审/设计审计只做 L0/定向/L1/L2；子批 L2 不等于组级 L3。
- **组级 L3（一次）**：Wave 1–5 完成、18 项复核与整改关闭（含 A-01/S1/S2/S3）、独立验证/评审/设计审计通过后，在**含 P22+P23 累计代码/测试 + 全部 P22/P23 closeout docs** 的合并候选 SHA 上执行**一次完整 L3**：完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件**分别执行、分别记录、分别判定**；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；任一失败即 L3 未通过。**L3 执行者 = T7（唯一；本团队无 T10；T7 做 L2 与最终合并候选完整 L3；T1 负责 closeout docs；不双跑/双执行人）**；`apps/web/tests` 补充定向在 L2/L3 证据中单独记录（不改 `npm run test` 构成）。
- **失败与重跑**：失败立即冻结 trace/error-context/截图/JSON/API 日志到 `.local/evidence/p23/l3/<轮次>/`（或届时约定的合并候选证据目录）并分类 产品/测试/环境/共享状态；缩小到单 spec→单用例→`--repeat-each=5`（`repeat5`/重试通过不覆盖首败）；修复落新提交（新 SHA）后重做**完整** L3；同 SHA 同条件只允许一次常规 L3；默认每批最多 2 次、第 3 次须队长/用户批准并登记；禁止同 SHA 反复全量碰绿。
- **FL 例外**：既有 FL（FL-09/FL-20 等）**不默认继承**；若合并候选仅剩需豁免项，须用户针对该合并候选明确批准；按原始数字记录、不写全绿、FL 保持 OPEN；FL 关闭按 `E2E_FLAKE_LEDGER` 五列标准。L3 通过 ≠ FL 关闭 ≠ 可合并。
- **候选冻结**：closeout docs 必须随候选 SHA 提交；L3 启动后候选冻结；**L3 后不追加提交（含 docs）**；如确需 docs-only 回写须用户事先明确批准并登记（不改代码/测试/迁移）。
- **另行批准**：合并、推送、重建预览、应用迁移（本批无新迁移）均需用户另行明确批准；不自动 merge/push/预览/应用；不启动 B9；不扩其他模块。
- **三个结论分离**：①合并候选 L3 是否通过（SHA/命令/原始数字/主目录分别）；②失败/FL 是否可归因、是否关闭（`E2E_FLAKE_LEDGER`）；③是否可合并（用户批准 + 验收 + 证据边界）。
- **当前状态（2026-12-18 最终收口，T1 t39）**：P23 规格/验收/决策/批次/治理 §29/相关规格注记/需求/报告与 closeout docs 已交付；18 项、A-01/S1–S3、G-01–G-03、M-01 登记与关闭/残余见 `P23_ACCEPTANCE` §2.12；Waves 0–5 完成；T2/T3/T5/T6R 实现与评审通过；T7 最终 L2 通过（t38、t42）；T9 审计 PG=0（t43）；AD-1/AD-6/AD-7 等残余待用户知悉/如坚持另议；**L3 未执行**；P22+P23 合并候选最终 L3 由 T7 在含 P22+P23 累计代码+closeout docs 的最终候选 SHA 上执行一次完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库）；L3 前需用户批准；合并/推送/预览/迁移需用户批准；FL 例外不默认继承、不自动第 3 次、L3 后不追加提交（含 docs）；L3 结果只落 `.local`/用户报告；T1 只改 docs 与 `.local`，未 commit/push。

---

## 9. 待实现与待确认项（交实现/评审消费）

1. **18 项独立复核（已完成，T1 汇总入 `P23_ACCEPTANCE` §2）**：T2/T3/T5/T6R/T7/T8 报告已提交——18 项核心事实成立；T2 视角 MC-07/09/12/16/17 部分成立（后端部分已具备）、MC-18 后端不成立；T5 视角 MC-18 目录子项部分成立；新增 A-01/S1/S2/S3 成立并纳入本批；无“不成立/不适用”漏项。复核结论不等于实现/验收通过。
2. **K1–K4 字段名/形态（已定稿，`DECISION_LOG` P23-19）**：按 §6 上表——K1 含 K1b 时间 ISO；K2 全部可选字段、`planFingerprint` 输入/`newOptionCount` 规则、`MASTER_OPTION_PLAN_CHANGED` 409、`MASTER_OPTION_PLAN_TOO_LARGE` 422；K3/K4 全部 optional、`ref` 不进 DOM/导出/日志；`categoryName` 如需新增须先登记；OpenAPI 由 T2 `npm run openapi` 重生成。
3. **文件边界与共用组件（已定稿，`DECISION_LOG` P23-21）**：T3 拥有 `features/master-data/**`（含 `select.tsx`/`copy.ts`/批次/联系人/作业设置/跨资料搜索）+ master-data 测试；**例外：`master-data/{dictionaries,custom-fields}/**` 归 T6R**；T6R 拥有 `features/configuration/**`、`features/document-numbering/**`、`components/form-protection/**`、`components/ui/**`、`components/RequestError*`（共享组件统一由 T6R 改）；T5 只拥有 `features/catalog/**` + catalog 测试/样式；T2 单改契约/API/API 测试/OpenAPI 生成物；T7 拥有 `tests/e2e/impact-map.json`；实现者只报告新 spec 名、不自行改 map。
4. **第 13 项**：权限/动作零 diff 由 T8 核对；`CATALOG_PAGE_SPEC` §19 的冲突处理与“交接只读=候选证据只读展示”口径已登记；A-01 后端 gate 语义（T2）与前端入口守卫（T5）已入 Wave；实际写操作只在后续独立验证环境验证。
5. **视觉实现确认**：A/B 为方向；T3/T6R/T5 可在不破坏 §3 原则下按 antd/ProComponents 与真实数据微调；首屏密度门槛按 §3.1（商品 1440≥8/1280≥6，目标 10/9；客户/货主同屏状态+电话+关键操作；无页面横滚；其余按关键信息/操作可达）；T9 用其 Wave 0 真实基线与实施后实测复评；与报告静态稿的合理偏差记 acceptable deviation（不阻断）并同步 `PAGE_REDESIGN_SPEC` P23 段。
6. **导出标准列**：以服务端既有固定表头为准；若实现发现某页签标准列缺少业务必需项，须先登记决定，不顺手加列/改列。
7. **测试清单与证据**：Wave 1–4 合同列定向 spec 集；T7 拥有 impact-map 并补 4 处既有缺口；新增 spec 必须被非 `all` 项显式覆盖、`catalog-*` 只进目录套件；`npm run test` 保持不含 `apps/web/tests`，T7 补跑 `npx tsx --test apps/web/tests/*.test.ts` 作 P23 证据；不新增专门键盘/200% E2E（T7/T9 probe + 手动步骤 + 独立复验）；`npx tsx --test scripts/e2e-impact/*.test.ts` 验证 map。
8. **既有规格缺口/后续项（不纳入 P23，不写已解决）**：G-01 同规格偏离 >10% 标黄；G-02 全局交接登记时间；G-03 目录关闭/停用查询 422 现状注记（不改语义）；后续由用户/队长排期或另立决定；**最终用户报告须单列 G-01（及 G-02/G-03）已登记缺口，不作为 18 项/本批验收通过，不静默忽略（队长 2026-12-17 确认）**。
9. **凭据处置（非实现缺陷，待用户/队长）**：审查报告 §2 自曝本地演示密码/预览库凭据泄露风险——需更换本地演示密码与预览库凭据、不复用泄露凭据、未经用户批准不查询/删除登录审计；P23 文档/证据/提交不得出现任何密码或库凭据（T8 W0-06）。
10. **多货主条码→商品映射（已确认，§5.5 / `DECISION_LOG` P23-23）**：禁止按条码前缀/位置推断商品编码；归属只按货主配置“商品编码列”→同货主 `external_code` 匹配；同码可跨货主映射不同商品；无编码列/未匹配=未映射（仅参考重量，不猜 `003`）；legacy 只读、不用于新上传/当前归属；T5 Wave 4 文案/旧全局标注/回归；T2 不改映射机制；不新增迁移/契约。**“货主级显式商品别名/映射表”或“按货主配置条码解析规则”属新增需求，先登记决策另批，不在本批擅做。**
11. **映射请求上限（P23-24，B 决策）**：存量映射 `/api/v1/master/options/legacy/{preview,apply}` 纳入既有 bulk 256KB 请求上限（`JSON_BODY_BYTES.bulk`；`apps/api/src/app.ts` + `bulk-request-limits.test.ts`），合法 1,000 动作可提交、1,001 由服务层 422 `MASTER_OPTION_PLAN_TOO_LARGE`（非 413/ZodError/500）；`totalItems` 供 T6R 提前阻断；不改其他接口/限流策略/权限/迁移；与 K2 一致。**代码注释中的“P23-12（B 决策）”指本裁决，台账编号以 P23-24 为准（T2 可收口时统一注释口径，非功能变更）。**
12. **超范围需求**：任何需新迁移/新路由/新权限/新库/扩模块/新写链的需求立即停止并报告，先改规格 + 台账并经用户批准后再排期。

---

## 附录 A 复核对齐项关闭记录（2026-12-17 收口；T2 `audit.md` §20 / T8 W0-19 等）

> 仅登记对齐项在当前 P23 文档中的关闭落点；**关闭=口径/规格层面已写明**，不等于实现/验收通过。T9 基线见 `P23_ACCEPTANCE` §5。

| 对齐项 | 内容 | 关闭落点 | 状态 |
|---|---|---|---|
| T2 §20.1 | 01 联系人投影/显示一致性 | `P23_SPEC` §5 #01/#18、§5.4 S2；`DECISION_LOG` P23-16；`P23_ACCEPTANCE` MC-01/MC-09/§2.6（S2）——列表/搜索/导出统一“默认启用优先，否则最早启用”；缺联系人=无启用联系人 | 已关闭（T2 Wave 1 后端 + T3 Wave 2 消费） |
| T2 §20.2 | 02/12 契约命名与超限错误码 | §6 K2：`affectedProductCount`/`newOptionCount`/`planFingerprint`/`expectedFingerprint`/`MASTER_OPTION_PLAN_CHANGED` 409；超限显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`（P23-19/P23-24） | 已关闭 |
| T2 §20.3 | 05 分类名称方案 | §5 #05：`categoryName` 可选增量须先登记，或前端按已见编码补查；选择器服务端检索/分页；分类待核实/未分类区分 | 已关闭（实现择一并在实现记录登记） |
| T2 §20.4 | 07 导出一致性 | §5 #07、§6 K5：后端导出补 owner 可筛选校验（`assertOwnerFiltersSearchable`，列表 422/导出同样 422）；不新增列 | 已关闭 |
| T2 §20.5 | 09 拆分字段 | §6 K4：`duplicateNamesBy` optional；三项之和=合计；无法核实省略并保留合计 | 已关闭 |
| T2 §20.6 | 11 导出 | §6 K5：无契约/列变更；文案/说明/测试；标准列/20,000 保持 | 已关闭 |
| T2 §20.7 / T8 W0-10 | 14 时间格式 | §6 K1b：trace（及版本历史/详情同口径）`createdAt`/`publishedAt` ISO 8601（`isoDate`）+ Web `listTime`；P23-19；修复 8 小时偏差 | 已关闭（T2 Wave 1 + T5 Wave 4） |
| T2 §20.8 | 16 `publishedAt` | §5 #16：后端/契约已有，前端补展示；缺失“发布时间待核实”；P23-19 | 已关闭 |
| T2 §20.9 | 17 编号 updatedAt | §5 #17：编号“日期”= 响应业务日期 `dateKey`；不新增 `updatedAt`/迁移；P23-19 | 已关闭 |
| T2 §20.10 | 18 权限 | §1.2/§5 #18：权限矩阵不变；S1 前端按角色隐藏写入口（API admin-only 不变）；P23-16 | 已关闭 |
| T8 W0-19(a) | 04 版本比较字段 | §5 #04：`result.version.versionId === overview.current.versionId` 且 `result.version.revision === overview.revision`（`revision` 在 overview 顶层；`overview.current` 无 `revision`）；货主一致 | 已关闭 |
| T8 W0-19(b) | 17 URL 白名单 | §5 #17、`P23_ACCEPTANCE` MC-17/CFG-04、`MASTER_CONFIG_TEAM_ALIGNMENT` §7：六参数含 `pageSize` | 已关闭 |
| T8 W0-19(c) | P23 操作列宽 | §3.1/`PAGE_REDESIGN_SPEC` P23：商品/分类/仓库/车辆沿用 150；客户 210、货主 240（合计 976）；不矛盾 | 已关闭 |
| T8 W0-19(d) | 旧决定就地标取代 | `DECISION_LOG` P11-5 行加“P23 起被 P23-5 取代”指针；`PAGE_REDESIGN_SPEC` P11 §121 加“P23 起被 P23-3 取代”指针（保留历史） | 已关闭 |
| T8 W0-19(e) | K2 细节 | §6 K2：指纹输入（规范化计划+影响行数/商品集合+目标项存在/启用状态）；`newOptionCount` 仅有效 create、`(type,newName)` 去重、排除已存在（含停用）与计划内重复/无效；新字段 optional | 已关闭 |
| T8 W0-19(f) | K3/K4 兼容与 `ref` | §6 K3/K4：K3/K4 全部 optional；`ref` 不得展示/导出/进 DOM/日志/错误提示（测试断言）；`duplicateNamesBy` optional | 已关闭 |
| T8 W0-19(g) | 发布确认“原版 vN” | §5 #13、`CATALOG_PAGE_SPEC` §19.3：用现有只读 `GET /catalog/versions/:id`（不新增接口/字段）；diff 无 `againstLabel` 时不得显示 `baseVersionId` 等内部 ID；基准变化提示并禁用；CAS 最终权威 | 已关闭 |
| T8 W0-04/W0-21 | 10% 同规格偏离 | §5.4 G-01：不纳入 P23；既有规格缺口+后续项；不写已解决；最终用户报告单列 | 已关闭（不纳入） |
| T8 W0-22 | 200% 缩放/质量条 | §3.8/§5 #18：P23 范围验收（T7/T9 probe + 手动步骤）；不改全站标准；质量条 `min-height` | 已关闭（规格范围） |
| T8 W0-06 | 凭据处置 | `P23_ACCEPTANCE` §9：待用户/队长处置（更换本地演示密码/预览库凭据、不复用泄露凭据、未经批准不查/删审计）；T1 不自行改账号/凭据 | 交用户（流程项，非实现缺陷） |
| T8 W0-13 / P23-21 | 共享文件 owner | §4/§9、`DECISION_LOG` P23-21：T3 `master-data/**`（例外 `dictionaries/**`、`custom-fields/**` 归 T6R）；T6R `configuration/**`+共享组件；T5 仅 `catalog/**`；T7 impact-map | 已关闭（owner 定稿） |
| T8 W0-14 | L3/FL 规则 | §8、`P23_ACCEPTANCE` §7、`TEAM_TEST_GOVERNANCE` §29：P22+P23 合并候选一次完整 L3（T7 唯一执行者）；FL 例外不默认继承/须用户针对候选批准；失败冻结/分类/新 SHA | 已关闭（规则登记） |
| T8 W0-05 / G9 | 基线与取证边界 | `P23_ACCEPTANCE` §5：T9 Wave 0 基线 170 图/26 场景（`5ba47cda` 界面 + 启动时 API；Web 零 diff、API 启动早于 Wave 1 改动）；**G9 裁决：接受为 `5ba47cda` 基线证据、不重拍**；Wave 5 改版后须用干净候选同场景/同夹具重拍；9 项缺口/10 项模拟态登记 | 已关闭（接受基线；后续重拍） |
| T8 W0-10 残余 / P11 F-02·D2 | P11 残余改进指针 | `P11_ACCEPTANCE` P23 注记、`DECISION_LOG` P23-11/P23-22：P23 第 16 项改进项登记；不提前关闭 P11 历史 | 已登记（不写已关闭） |
| 用户关切 / P23-23 | 多货主条码→商品映射 | §5.5 M-01–M-06、§2 C13、`P23_ACCEPTANCE` §2.6 M-01/CAT-11/BC-14、`CATALOG_PAGE_SPEC` §19.6 | 已关闭（T5 Wave 4 文案/回归） |
| T2 t10 / P23-24 | 存量映射 bulk 256KB | §1.2/§5 #12/§6 K2/§9、`P23_ACCEPTANCE` MC-12/CFG-03/BC-02：合法 1,000 可提交、1,001 显式 422（非 413/ZodError/500）；不改其他接口/限流策略 | 已关闭（T2 Wave 1） |

## 附录 B 收口状态（2026-12-18，T1 t39/t47/t50/t52；L3 R1/R2/R3 未通过；第 4 次 L3 已获用户批准）

| 项 | 结果 |
|---|---|
| 18 项 MC-01…MC-18 | 全部整改并由独立评审/验证关闭（T8 t18/t22/t26/t28/t33/t34/t37/t41 pass）；残余 Low/用户项见 `P23_ACCEPTANCE` §2.12；待用户验收 |
| A-01 / S1 / S2 / S3 | 已关闭（T8 t26/t18/t22/t28 pass；A-01 未放宽） |
| G-01 / G-02 / G-03 | G-01 不纳入（既有规格缺口+后续项，最终用户报告单列；不写已解决）；G-02 不纳入；G-03 现状注记（查询 422 保留） |
| M-01 多货主映射 | 已关闭（不按前缀/位置推断；按货主配置编码列→同货主 `external_code`；同码跨货主可映射不同；无编码列/未匹配=未映射仅参考重量；legacy 只读；T5 文案/回归；T8 t26 pass）；映射机制不变；新映射/迁移/全量增量/Excel 方案未实现、待用户/设计确认 |
| Waves 0–5 | 完成（W0 规格/台账/基线；W1 T2 后端/契约/OpenAPI；W2 T3 基础资料；W3 T6R 安全配置；W4 T5 条码目录；W5 评审/验证/审计/收尾） |
| T7 最终 L2 | t29 未通过（8 失败）→t35 严格未通过（2 条旧 spec 漂移）→T3 t36 修复→t38 通过（等效主 136/136、目录 31/31）→PG-1 修复→t42 通过（主 6 spec/39 tests 39/39）；Web 148/148、API 45/45；dist 164/8,248,634；迁移 122/61/061；40/15/23/7；openapi 零 diff |
| T9 审计 | t30 needs_revision（PG-1）→t43 复评 pass、principle gap=0（PG-1 closed）；aligned 16、AD-1…AD-7、L-1…L-8（L-1 closed）；after 截图 173 张 |
| 残余/用户项 | F-08 1280=7 行 vs 目标 9（硬门槛 ≥8/≥6 达标，AD-1 残余；如坚持另议）；AD-6 200% 字段/编号 1280 横滚 1088/404（如要求零横滚另议）；AD-7 dateKey 22px；AD-2…AD-5；L-2…L-8；F-07；CustomFieldEditor 内部防御未加；导出禁用 Tooltip 焦点/owner-capability 标题/refreshLatest 竞态；凭据事件待用户；用户验收未做 |
| L3 R2（t48） | `23e446b8`/`b09902b8`：单测 1163/1163（72.2m）；主 745/2 failed（88.9m；FL-09 54ms 例外内 + FL-05 复发）；目录 31/31（9.4m）；p5-3 7/7；R2 相对 R1 产品零改动；不满足“仅 FL-09”交付口径 → 未通过；第 2 次 L3；未自动第 3 次 |
| 用户决定/第 3 次 L3 | 重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸）；批准第 3 次完整 L3（默认上限已到，登记原因）；仅 FL-09 与/或 FL-05 例外可为失败项 → 按原始数字交付候选，其他失败停下；不自动第 4 次；docs-only 新候选；T7 执行；L3 后不追加提交 || 最终候选/L3 | **L3 R1（`d0b2622a`，t44）未通过**（单测 1163/1163；主 743/4 failed [FL-09×2 + 新增 p5-3×2]；目录 31/31）；**L3 R2（`23e446b8`/`b09902b8`，t48）未通过/不满足“仅 FL-09”交付口径**（单测 1163/1163；主 745/2 failed [FL-09 54ms 例外内 + FL-05 复发 Escape 焦点 5s]；目录 31/31；p5-3 **7/7**；R2 相对 R1 产品零改动；第 2 次）；**用户决定（2026-12-18）**：重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸；环境/测试时序）；**批准第 3 次完整 L3**（默认上限已到，登记原因：仅剩 FL-09 例外内 + FL-05 复发环境/时序，无新增产品/确定性缺陷）；判定口径：仅 FL-09 与/或 FL-05 例外可为失败项 → 按**原始数字**交付候选，其他失败停下；**新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 3 次完整 P22+P23 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库）**；**L3 未通过、不写通过**；不自动第 4 次；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；用户验收/合并/推送/预览/迁移需用户批准；P22 单独 L3 未执行 |
| L3 R3（t51） | `00806e2e`（docs-only）：单测 1163/1163（71.7m）；主 744/3 failed（101.3m；FL-20 70ms + web-lists 30s×2）；目录 29/2 failed（14.5m；catalog-upload-errors fixture 60s/login 5s）→ 目录未全过；p5-3 7/7；FL-09/FL-05 本轮未出现；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归；不满足“仅 FL-09 与/或 FL-05”口径 → 未通过；第 3 次 L3；未自动第 4 次 |
| 用户决定/第 4 次 L3 | FL-20 保持 OPEN + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸）；4 条负载/超时按环境例外（不改测试超时/断言）；批准第 4 次完整 L3（默认上限已到，登记原因：R3 仅 FL-20 + 环境超时，无产品确定性缺陷）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选，其他产品/新增/确定性/目录失败停下；不自动第 5 次 |
| 最终候选/L3（R3 后） | 新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 4 次完整 P22+P23 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库）；L3 未通过、不写通过；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户；P22 单独 L3 未执行 |## 10. 修订记录

- 2026-12-17（T1，Wave 0，requirements，docs-only）：按用户 2026-12-17 委托新建 P23 规格；登记 P22 L3 暂缓与 P22+P23 合并候选一次 L3；范围（基础资料/业务配置/条码目录）、不变量与不做项；18 项整改口径（01–18）；视觉方向（六页签 A、批次抽屉 B、业务配置四块 B、条码查询与管理目录 B）；Wave 0–5 规划与子批 L0/定向/L1/L2；兼容性增量契约 K1–K4（无迁移）；测试/证据/发布单元规则；同步 `P23_ACCEPTANCE`、`DECISION_LOG` P23、`IMPLEMENTATION_PLAN` P23、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §29、`MASTER_DATA_SPEC` §16、`PAGE_REDESIGN_SPEC` P23 段、`MASTER_CONFIG_TEAM_ALIGNMENT` §7、`CATALOG_PAGE_SPEC` §19、`NUMBERING_SPEC` §8。**未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push；未写实现/验收/L3 通过；不启动 B9、不扩其他模块。**
- 2026-12-17（T1，Wave 0 收口补充，docs-only；依 T2/T3/T5/T6R/T7/T8 复核与队长决定；`DECISION_LOG` P23-15…P23-22）：新增 §5.4（A-01/S1/S2/S3 纳入本批；G-01 10% 偏离/G-02 全局交接登记时间/G-03 目录关闭查询现状为既有缺口/注记）；按 T5/T2/T3/T6R 复核修订 03/04/05/06/07/09/10/12/13/14/16/17/18 口径（81 字符不静默截断、同码显式重查、换货主 `key` 重置、版本比较字段 `overview.current.versionId`+`overview.revision`、轨迹 `ownerVersionNo`/时间 ISO、1280 查码首屏基线、焦点回触发点、六参数含 pageSize、编号 `dateKey`、S1–S3、密度门槛、操作列宽）；§3.1/§3.2/§3.4/§3.8 增补；§4 Wave/文件边界/impact-map/验证命令按队长决定定稿（T7 impact-map 唯一 owner、T7 L3 唯一执行者、`apps/web/tests` 补充跑）；§6 K1 增 K1b 时间 ISO、K2–K4 可选字段/指纹/`newOptionCount`/`MASTER_OPTION_PLAN_TOO_LARGE`/`ref` 不展示；§7/§8/§9/§10 更新。同步 `P23_ACCEPTANCE`、`DECISION_LOG` P23-15…P23-22、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`TEAM_TEST_GOVERNANCE` §29、`MASTER_DATA_SPEC` §16、`PAGE_REDESIGN_SPEC` P23 段、`MASTER_CONFIG_TEAM_ALIGNMENT` §7、`CATALOG_PAGE_SPEC` §19、`NUMBERING_SPEC` §8、`WEB_UX_SPEC` §14.16 注记、`P11_ACCEPTANCE` P23 注记。**T1 只改 docs 与 `.local`；未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push；不写实现/验收/L3 通过；T9 基线与设计复评另记。**

- 2026-12-17（T1，Wave 0 收口补充 2 / 用户关切，docs-only；`DECISION_LOG` P23-23）：新增 §5.5（多货主条码→商品映射口径 M-01–M-06：禁止按前缀/位置推断；归属仅按货主配置“商品编码列”→同货主 `external_code`；同码跨货主可映射不同商品；无编码列/未匹配=未映射仅参考重量、不猜 003；legacy 只读/不用于新上传/当前归属；T5 Wave 4 文案/旧全局标注/回归；未来货主级别名/映射表或解析规则另登记另批）；§2 增 C13；§3.6/§3.7 增映射口径提示；§4 Wave 4 增 T5 回归；§9 增第 10 项。**只改 docs；无迁移/契约变更；T2 不改映射机制；未跑测试/构建/E2E；未 commit/push；不写验收/L3 通过。**

- 2026-12-17（T1，Wave 0 收口补充 3 / T2 t10 裁决 B，docs-only；`DECISION_LOG` P23-24）：§1.2 增请求上限不变量；§5 #12 与 §6 K2 增 B 决策（存量映射两路径纳入既有 bulk 256KB 请求上限；合法 1,000 动作可提交、1,001 服务层 422 `MASTER_OPTION_PLAN_TOO_LARGE`，非 413/ZodError/500；`totalItems` 仍供 T6R 提前阻断；不改其他接口/限流策略/权限/迁移）；§9 增第 11 项并标注代码注释“P23-12（B 决策）”以 P23-24 为准。**只改 docs；无迁移/契约变更；未跑测试/构建/E2E；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，Wave 0 收口 / t9；`DECISION_LOG` P23-25；T9 基线 t8 已完成；G9 裁决接受 `5ba47cda` 基线证据、不重拍）：头注/§8 状态更新（T9 基线 170 图/26 场景；Wave 1 进行中；设计复评/Wave 5 重拍待做）；新增 **附录 A 复核对齐项关闭记录**（T2 §20.1–§20.10 + T8 W0-19(a)–(g)、W0-04/21、W0-22、W0-06、W0-13、W0-14、W0-05/G9、W0-10、P23-23、P23-24 逐项关闭落点）；**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写实现/验收/视觉/L3 通过。**

- 2026-12-17（T1，Wave 1 T8 评审批注，docs-only；`DECISION_LOG` P23-26）：§6 K3 增 F-02（车辆无业务编码 → 不返回 `ref`；车辆用现有 `keyword`/`name`（车牌）定位；不得用 vehicle id 冒充；T2 修契约 JSDoc；T3 Wave 2 消费；`ref` 不进 DOM/导出/日志/错误提示）；§6 K6 增 F-04（`/master/options/legacy/preview` 的 OpenAPI 不声明仅 apply 的 `expectedFingerprint`：T2 拆 schema 或注明 preview 忽略）；§5 #07 增车辆 ref 口径；§10 修订。**只改 docs；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T2 t17 修复登记，docs-only；`DECISION_LOG` P23-27）：状态更新为「T2 t17 修复已交（F-01/F-02/F-03/F-04/F-05/F-06）；F-01/F-02/F-03/F-04 待 T8 t18 复核、未关闭；F-05 闭合；F-06 T7 最终态 L2 待办；F-07 残余保留」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push（docs/api 为 T2 重生成、未提交，待 T18 pass 后队长统一提交）；不写验收/L3 通过。**
- 2026-12-17（T1，Wave 2 T3 评审批注，docs-only；`DECISION_LOG` P23-28）：状态更新为「Wave 2 初版完成（T3）；T8 `review-t3-wave2` needs_revision（F-01 High→T3 t21；F-02–F-06 Medium/F-07–F-13 Low 未关闭，T22 复核）；Wave 3 T6R 实现完成、T8 t28 复核 **pass**（F-01/F-02/F-03/F-04/F-06 关闭；`CustomFieldEditor` 内部 `useIsAdmin` 防御未加 → Low residual，不阻断/无需另派；F-05 残余→T7 收口 L1/L2（新 12 例）、T9 200%/B 视觉、T3/T9 `displayOrderHint`）；T6R 代码已随候选 `8a21d449` 由队长提交（与 T3/T5/T2 handoff 一并）；Wave 4 T5 评审通过（T8 t26 **pass**；F-01 含 T2 t24 复核通过、F-02/F-03/F-04/F-05 关闭；F-06 Low 证据残余→T5/T7 重存带 `EXIT_CODE` 日志，T7 最终 L2 t29 记录 SHA/exit；E2E 22/22 跨两次独占；A-01 未放宽；3 新文件已随候选提交；候选 `8a21d449` 由队长提交）；T7 impact-map 收口完成（t16：169 spec 全显式、14/14 pass）；T7 最终 L2（t29，候选 `8a21d449`）**未通过**（主 60/67=7 failed、目录 30/31=1 failed；隔离 6 failed/2 passed 确定性，不新增 FL；8 失败分类：①图标可访问名→T6R t31；②严格定位/时序→T6R t31；③映射 409 loading 持续待定位→T6R/T8；④`catalog-abandon:40` A-01 旧口径→T5 t32；无业务写链/库存/发布/权限回归、A-01 未放宽；F-08：1440=10/1280=7 行，硬门槛达标、1280 目标 9 未达记残余，客户/货主 1280 状态+电话+3 键可见/列宽 976/无横滚；T6R t31 T8 t33 **pass**（可访问名/关闭守卫/409 非卡死/测试时序；无 finding；5 文件；16/16 exit 0；preflight/tsc/单测 18/18）；T5 t32 T8 t34 **pass**；**候选 `cbe95baa` + docs `be3ecf9f`（HEAD）已由队长提交**；**T7 最终 L2 复验 t35（候选 `cbe95baa`/`be3ecf9f`）严格未通过**（t29 8 失败已全部修复验证通过：configuration-p23 12/12、numbering 4/4、catalog-abandon 2/2、目录 31/31；主 27 spec/136 tests 134 passed/2 failed；仅剩 2 条旧 spec 测试漂移：`boundary.spec.ts:141`「共 605 条」strict 2、`product-code-hidden.spec.ts:53` 外部编码已移入“更多筛选”；非产品、repeat5 0/5 确定性、不新增 FL；F-08 10/7 行，硬门槛达标、1280 目标 9 未达残余；F-06 证据已补齐：全部日志 exit_code+关键 *-exit.txt；Web 148/148、API 45/45；16 截图）；**T3 t36 两 spec 修复 → T8 t37 复核 pass；候选 `86dbb1bf`（代码）+ `f9fc102e`（docs，HEAD）已由队长提交、工作区干净；T7 t38 最终 L2 定向复验 **通过**（主 5 spec/35 tests 35/35、目录 2 spec/11 tests 11/11 exit 0；等效主 136/136、目录 31/31；Web 148/148、API 45/45；F-08 1440=10/1280=7 硬门槛通过、1280 目标 9 残余；16 截图；F-06 日志 exit 齐；无失败、无新增 FL；**L2 通过 ≠ L3/验收/合并**）；**T9 t30 审计完成：needs_revision、principle gap=1（PG-1 blocker：业务字典 B 长名称+500 字备注表宽 5160、表头竖排、操作列非 fixed 不可达；短备注+长名称 1280 仍「更多」裁切）**；**T6R t40 修复 → T8 t41 pass；候选 `6514d95f`（代码）+ `47835497`（docs，HEAD）已由队长提交、工作区干净；T7 t42 定向 L2 **通过**（主 6 spec/39 tests 39/39；configuration-p23 13/13、numbering 4/4；dist 164/8,248,634；业务字典 1280 766/766；16 张 r4 截图；F-08 10/7）；T9 t43 复评进行中（PG=0 才可建议 L3）；PG-1 未关闭前不得进 L3**；AD-1（1280=7 行 vs 目标 9 残余）、AD-2…AD-7、L-1…L-8 登记（AD-1/AD-6/AD-7 用户如另有要求另议）；**T1 t39 收尾等待 t43（依赖已改）**；L3 前 closeout docs 必须入候选；**L3 未执行、不写 L3/验收/合并**；**PG-1 未关闭前不得进 L3**；F-06 证据待 T7 最终 L2；L3 未执行）；T7 impact-map 待 T3/T5/T6R」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写关闭/通过。**
- 2026-12-17（T1，Wave 4 T5 / Wave 3 T6R / T7 impact-map 收口登记，docs-only；`DECISION_LOG` P23-29/P23-30）：状态更新为「T2 t17 待 T8 t18；Wave 2 T3 待 t21/T22；Wave 3 T6R 完成待 T8 t23；Wave 4 T5 初版完成、T8 review-t5-wave4 实际 needs_revision（F-01 High→T2 t24 + T5 t25；F-02–F-05；T26 复核）；T7 impact-map 收口 t16（169 spec 全显式、14/14 pass）、T7 最终 L2（t29）进行中、T9 待 t29」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写关闭/通过。**
- 2026-12-17（T1，T2 t24 修复登记，docs-only；`DECISION_LOG` P23-31）：状态更新为「T5 F-01 High→T2 t24 已修（handoff `lastSeen`/`confirmedAt`/`context.resolvedAt` ISO；t24 自动 inScope 缺 `handoff/read.ts`，实际以 git diff 为准）+ T5 t25 消费待；F-02–F-05 未关闭，T26 复核」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写关闭/通过。**
- 2026-12-17（T1，Wave 3 T6R 评审登记，docs-only；`DECISION_LOG` P23-32）：状态更新为「Wave 3 T6R 初版完成（t14），T8 `review-t6r-wave3` needs_revision（t23 failed；F-01 Medium operator 字段页编辑入口→T6R t27；F-02 Medium 新 E2E strict→t27；F-03/F-04/F-06 Low→t27/观察；F-05 Low→T7 L2/T3/T9；未关闭，T6R t27 修复后 T8 复核）」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写关闭/通过。**
- 2026-12-17（T1，T6R t27 修复登记，docs-only；`DECISION_LOG` P23-33）：状态更新为「Wave 3 T6R t27 修复已交（F-01 入口+渲染门禁；F-02 选择器；F-03 逐行 dateKey；F-04 日志重存 `EXIT_CODE=0`；F-06 页脚；组件级 `custom-field-editor.tsx` 防御因声明路径限制未加，待 T8 t28 结论/另派；F-05→T7 最终 L2/T3/T9；新 `configuration-p23` 12 例待 T7）；F-01/F-02/F-03/F-04/F-06 待 T8 t28 复核，未关闭」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写关闭/通过。**
- 2026-12-17（T1，T6R Wave 3 评审通过登记，docs-only；`DECISION_LOG` P23-34）：状态更新为「Wave 3 T6R 实现完成、T8 t28 复核 pass（F-01/F-02/F-03/F-04/F-06 关闭；`CustomFieldEditor` 内部 `useIsAdmin` 防御未加 → Low residual，不阻断/无需另派；F-05 残余→T7 收口 L1/L2、T9 200%/B 视觉、T3/T9 displayOrderHint）；T6R 代码已随候选 `8a21d449` 由队长提交（与 T3/T5/T2 handoff 一并）」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T3 t21 修复登记，docs-only；`DECISION_LOG` P23-35）：状态更新为「Wave 2 T3 t21 修复已交（F-01–F-13 全部处理；E2E `master-p23` 15/15、受影响 5 spec 跨轮 40/40、retries=0/workers=1/独立临时库；L0/单测 8/8/tsc exit 0；t21 声明路径较窄、实际以 git diff 为准；F-07 改回 150/840 不申请偏离；F-08 留 T7/T9；F-09–F-13 已修/记录）；待 T8 t22 复核，不提前关闭」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T3 Wave 2 评审通过登记，docs-only；`DECISION_LOG` P23-36）：状态更新为「Wave 2 T3 t21 修复已交、T8 t22 复核 **pass**（F-01–F-07/F-09–F-13 关闭；F-08 密度/双宽/200%/键盘留 T7/T9 实测；Low 残余：导出禁用 Tooltip 焦点、owner-capability 标题取 baseline、refreshLatest 极端竞态、批次抽屉去默认 X；E2E `master-p23` 15/15、5 spec 跨轮 40/40；T7 仍需独立最终 L2；新增 untracked 随实现提交/未提交，队长统一提交）」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T5 t25 修复登记，docs-only；`DECISION_LOG` P23-37）：状态更新为「Wave 4 T5 t25 修复已交（F-01 消费 T2 handoff ISO 无手工 UTC；F-02 顶部候选状态；F-03 无版本不假 0；F-04 baseVersionId+baseRevision；F-05 E2E 补强/无版本输入兼容/P23-14 回焦真实修复；preflight/tsc exit 0、单测 10/10、首轮 21/22 仅 P23-14 失败已隔离 repeat2 2/2、catalog-p23 9/9、query 1/1、ui-states 7/7、upload-errors 5/5；3 新文件 untracked 随提交；A-01 未放宽；待 T8 t26（含 T2 t24）复核，未关闭；T7 最终 L2/T9 200%）」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T5 Wave 4 评审通过登记，docs-only；`DECISION_LOG` P23-38）：状态更新为「Wave 4 T5 评审通过（T8 t26 pass；F-01 含 T2 t24 复核通过、F-02/F-03/F-04/F-05 关闭；F-06 Low 证据残余→T5/T7 重存带 `EXIT_CODE` 日志，T7 最终 L2 t29 记录 SHA/exit）；候选 `8a21d449` 由队长提交（T2 handoff/T3/T5/T6R 代码+测试+新 spec+impact-map+docs/api）；T7 最终 L2（t29）进行中、T9 待 t29」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T7 最终子批 L2 未通过登记，docs-only；`DECISION_LOG` P23-39）：状态更新为「T7 最终 L2（t29，候选 `8a21d449`）**未通过**（主 60/67=7 failed、目录 30/31=1 failed；隔离 6 failed/2 passed 确定性、不新增 FL；8 失败分类：①图标可访问名→T6R t31；②严格定位/时序→T6R t31；③映射 409 loading 持续待定位→T6R/T8；④`catalog-abandon:40` A-01 旧口径→T5 t32；无业务写链/库存/发布/权限回归、A-01 未放宽；F-08：1440=10/1280=7 行，硬门槛达标、1280 目标 9 未达记残余，客户/货主 1280 状态+电话+3 键可见/列宽 976/无横滚；T6R t31+T5 t32→T8 t33/t34→新 SHA→T7 重跑 L2→T9 t30；L3 未执行）」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T6R t31 + T5 t32 修复登记，docs-only；`DECISION_LOG` P23-40/P23-41）：状态更新为「T6R t31 修复已交（①图标可访问名显式 aria-label/aria-busy/aria-hidden+加载守卫保留；②字典 `saving` ref 关闭守卫；③409 loading 为可访问名残留非卡死、409 probe 证实 isPending 回落；④下拉竞态测试；5 文件；configuration-p23+numbering 16/16 exit 0；preflight/tsc/单测 18/18）；T5 t32 A-01 测试同步、T8 t34 **pass**；待 T8 t33 复核→新 SHA→T7 重跑 L2→T9 t30；F-06 证据待 T7 最终 L2；L3 未执行」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T6R t31 复核通过 + 新候选登记，docs-only；`DECISION_LOG` P23-42）：状态更新为「T6R t31 T8 t33 **pass**（可访问名/关闭守卫/409 非卡死/测试时序；无 finding）；T5 t32 T8 t34 **pass**；候选 `cbe95baa` + docs `be3ecf9f`（HEAD）已由队长提交；T7 最终 L2 复验 t35（新 SHA，补额外风险面/密度/截图）进行中；T9 t30 依赖 t35；T7 通过后 T9 审计、T1 收尾、最终 P22+P23 合并 L3；未通过前不写通过/验收；F-06 证据待 T7 最终 L2；L3 未执行」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T7 最终 L2 复验 t35 严格未通过登记，docs-only；`DECISION_LOG` P23-43）：状态更新为「T7 最终 L2 复验 t35（候选 `cbe95baa`/`be3ecf9f`）**严格未通过**（t29 8 失败已全部修复验证通过：configuration-p23 12/12、numbering 4/4、catalog-abandon 2/2、目录 31/31；主 27 spec/136 tests 134 passed/2 failed；仅剩 2 条旧 spec 测试漂移：`boundary.spec.ts:141`「共 605 条」strict 2（h2+分页 total）、`product-code-hidden.spec.ts:53` 外部编码按 P23 A 布局移入“更多筛选”旧 spec 未先打开；非产品、repeat5 0/5 确定性、不新增 FL；F-08 10/7 行，硬门槛达标、1280 目标 9 未达残余；F-06 证据已补齐：全部日志 exit_code+关键 *-exit.txt；Web 148/148、API 45/45；16 截图）；T3 t36→T8 t37→新 SHA→T7 t38 定向复验→T9 t30→T1 收尾→最终 P22+P23 合并 L3；未通过前不写通过/验收」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T3 t36 两 spec 修复 + T8 t37 pass + 新候选登记，docs-only；`DECISION_LOG` P23-44）：状态更新为「T3 t36 两 spec 修复（`boundary` 总数限定 `.ant-pagination`；`product-code-hidden` 先点「更多筛选」+`aria-expanded`；仅测试；定向 4/4 exit 0）→ T8 t37 **pass**（无产品 finding；Low：`t36-web-tsc.log` 0 字节/`.exit=0`）；候选 `86dbb1bf`（代码）+ `f9fc102e`（docs，HEAD）已由队长提交、工作区干净；T7 t38 定向复验进行中；T9 t30 依赖 t38；T7 通过后 T9 审计、T1 收尾、最终 P22+P23 合并 L3；L2 严格通过前不写通过/验收」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T7 最终 L2 定向复验 t38 通过登记，docs-only；`DECISION_LOG` P23-45）：状态更新为「T7 t38 最终 L2 定向复验 **通过**（主 5 spec/35 tests 35/35、目录 2 spec/11 tests 11/11 exit 0；等效主 136/136、目录 31/31；Web 148/148、API 45/45；F-08 1440=10/1280=7 硬门槛通过、1280 目标 9 残余；16 截图；F-06 日志 exit 齐；无失败、无新增 FL）；**L2 通过 ≠ L3/验收/合并**；T9 t30 已解锁进行中；T1 收尾 t39（依赖 t30）；L3 前 closeout docs 必须入候选；L3 未执行、不写 L3/验收/合并；若 T9 principle gap 非 0 停下报告」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-18（T1，T9 t30 审计登记，docs-only；`DECISION_LOG` P23-46）：状态更新为「T9 t30 审计 **needs_revision、principle gap=1（PG-1 blocker）**（业务字典 B 长名称+500 字备注表宽 5160、表头竖排、操作列非 fixed 不可达；短备注+长名称 1280 仍「更多」裁切；根因 `dictionary-panel` 固定布局/操作列 fixed）；**PG-1 未关闭前不得进 L3**；T6R t40→T8 t41→新 SHA→T7 t42 定向 L2→T9 t43 复评（PG=0 才可建议 L3）；AD-1（1280=7 行 vs 目标 9 残余）、AD-2…AD-7、L-1…L-8 登记；T1 t39 收尾等待 t43（依赖已改）；不写 L3 通过、不启动 L3」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-18（T1，PG-1 修复 + T8 t41 pass + 新候选登记，docs-only；`DECISION_LOG` P23-47）：状态更新为「PG-1 修复：T6R t40（`dictionary-panel.tsx` fixed 布局/列宽/操作列 fixed/表头 nowrap + 新 PG-1 用例）→ T8 t41 **pass**（无产品 finding；实测 926/926@1440、766/766@1280、表头 47px、编辑/更多在视口；17/17 exit 0；preflight/tsc/unit 18/18）；候选 `6514d95f`（代码）+ `47835497`（docs，HEAD）已由队长提交、工作区干净；T7 t42 定向 L2 进行中；T9 t43 复评（PG=0 才可进 L3）；T1 t39 等待 t43；PG-1 未关闭前不得进 L3；AD-1/AD-6/AD-7 等按用户待决/残余；未写 L3/验收/合并」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-18（T1，T7 t42 定向 L2 通过登记，docs-only；`DECISION_LOG` P23-48）：状态更新为「T7 t42 PG-1 修复后定向 L2 **通过**（主 6 spec/39 tests 39/39；configuration-p23 13/13、numbering 4/4；dist 164/8,248,634；业务字典 1280 766/766；16 张 r4 截图；F-08 10/7；F-06 日志 exit 齐）；**定向 L2 通过 ≠ T9 PG=0 ≠ L3/FL/可合并**；T9 t43 复评进行中（PG=0 才可建议 L3）；T1 t39 等待 t43；AD-1/AD-6/AD-7 残余/用户待决；L3 未执行」；引用 P23-1…P23-56。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**

- 2026-12-18（T1，t39 最终收口，docs-only；`DECISION_LOG` P23-49/P23-50）：头注/§8 当前状态更新为最终收口（18 项关闭、A-01/S1–S3 关闭、G-01–G-03、M-01、Waves 完成、T7 L2 通过 t38/t42、T9 PG=0、残余 AD/Low、最终候选 `6514d95f`+`47835497`+closeout docs、L3 未执行）；新增 **附录 B 收口状态**；§10 修订。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写 L3/验收/合并通过。**
- 2026-12-18（T1，t47，L3 R1 与用户决定登记，docs-only；`DECISION_LOG` P23-51/P23-52）：头注/附录 B 更新为「L3 R1（`d0b2622a`）未通过（单测 1163/1163；主 743/4 failed [FL-09×2 + 新增 p5-3×2]；目录 31/31；主未短路目录）；用户决定：修 p5-3 测试隔离 + 第 2 次完整 L3；批准 P23 的 FL-09 既有 OPEN 例外（不关闭/不写全绿/不继承 P5-3 旧例外）；接受 AD-1/AD-6；T3 t45→T8 t46 pass→T1 t47→新候选→T7 t48；L3 未通过、不写通过」；§10 修订。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写 L3/验收/合并通过。**
- 2026-12-18（T1，t50，L3 R2 与第 3 次 L3 用户决定登记，docs-only；`DECISION_LOG` P23-53/P23-54）：头注/附录 B 更新为「L3 R2（`23e446b8`/`b09902b8`）未通过/不满足“仅 FL-09”交付口径（单测 1163/1163；主 745/2 failed [FL-09 54ms 例外内 + FL-05 复发]；目录 31/31；p5-3 7/7；第 2 次）；用户决定：重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸；环境/测试时序）；批准第 3 次完整 L3（默认上限已到，登记原因）；仅 FL-09 与/或 FL-05 例外可为失败项 → 按原始数字交付候选，其他失败停下；不自动第 4 次；新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only）→ T7 第 3 次完整 L3；L3 未通过、不写通过」；§10 修订。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写 L3/验收/合并通过。**
- 2026-12-18（T1，t52，L3 R3 与第 4 次 L3 用户决定登记，docs-only；`DECISION_LOG` P23-55/P23-56）：头注/附录 B 更新为「L3 R3（`00806e2e`，docs-only）未通过/不满足“仅 FL-09 与/或 FL-05”交付口径（单测 1163/1163；主 744/3 failed [FL-20 70ms + web-lists 30s×2]；目录 29/2 failed [catalog-upload-errors fixture 60s/login 5s]；p5-3 7/7；FL-09/FL-05 本轮未出现；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归；第 3 次 L3）；用户决定：FL-20 保持 OPEN + P23 本次例外；4 条负载/超时按环境例外（不改测试超时/断言）；批准第 4 次完整 L3（默认上限已到，登记原因）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选，其他产品/新增/确定性/目录失败停下；不自动第 5 次；新候选 = `00806e2e` + 本次 docs（docs-only）→ T7 第 4 次完整 L3；L3 未通过、不写通过」；§10 修订。**只改 docs 与 `.local`；未改产品/测试/超时/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写 L3/验收/合并通过。**
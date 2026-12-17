# P23 资料与配置组专项整改与视觉重构（规格）

> **状态（2026-12-17 Wave 0，T1 requirements，docs-only）**：用户 2026-12-17 委托；**18 项全部逐项复核登记**（复核由 T2/T3/T5/T6R/T8 在 Wave 0 后执行，T1 汇总入 `P23_ACCEPTANCE`）；**P22 L3 暂缓，P22+P23 合并候选一次完整 L3**（P22 单独 L3 未执行，已在 P22 文档记录）；**实现/独立验证/评审/视觉审计/L3/用户验收均未开始**；未改产品/测试/迁移/契约，未跑测试/构建/E2E，未 commit/push。
> 基线：**P22 候选 `5ba47cda`**（master `f3d41f3f` + P22 累计实现/测试 + P22 closeout docs）；分支 `codex/p23-master-config`；主工作区；迁移 **122 文件 / 61 组 / 最新 061**，**本批无新迁移**；计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**；角色仅 `admin` / `operator`。
> 依据：用户 2026-12-17 委托与确认（P22 L3 暂缓、18 项全部处理、第 13 项权限不变、契约增量/无迁移、导出口径、视觉方向、不引入库/字体/路由、B9 不做、Wave 0–5）；本组审查材料 `.local/evidence/master-config-review/2026-12-16/`（`REPORT.md`、`INDEX.md`、`FILES.md`、`VERIFY.md`、`gallery.html`、`prototype.html`、`source/`、`master-data/`、`configuration/`、`catalog/`）；用户可视图 `master-config-review/2026-12-16/{catalog/query-compare.png,master-data/owners-compare.png,configuration/dictionaries-compare.png}`、推荐稿 `*/design/*-A|B-*`、`.local/evidence/p23-readonly-{gallery,prototype,prototype-owner}-1440.png`。
> 配套：验收方案与 18 项台账 [P23_ACCEPTANCE.md](P23_ACCEPTANCE.md)；决策 `DECISION_LOG` P23-1…P23-14；批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P23；测试治理 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §29；需求记录 `.local/requirements/p23-master-config.md`；Wave 0 报告 `.local/evidence/p23/t1/wave0.md`。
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

---

## 3. 视觉方向与设计理念

> 依据：审查材料 `.local/evidence/master-config-review/2026-12-16/REPORT.md` §5「A/B 如何选」与各 `*/design/*` 静态稿；用户 2026-12-17 确认的方向。A/B 是意图/层级/密度参考，**不是像素稿**；实现沿用 ProLayout / PageShell / Toolbar / ProTable / DrawerForm / Table / Popconfirm / Alert / RequestError，不引入新组件框架。

### 3.1 基础资料六页签 · A（全宽列表）

- 取消右侧常驻卡（B 的 320px 侧栏不采用）；列表全宽，1280 首屏可同时看到名称、状态、电话与关键操作。
- 状态紧跟名称（客户/货主/仓库/分类/商品/车辆按页签顺序），常用操作留表内（商品：编辑/批次 + 更多；客户/货主：作业设置或收送货档案 + 更多；其余：编辑 + 更多）；低频动作（停用/启用等）进“更多”，二次确认保留。
- 页头紧凑：标题 + 计数（启用数）+ 导入/导出筛选结果/唯一主操作“新增…”；低频筛选（外部编码、自定义字段等已有能力）进“更多筛选”，不删能力。
- 保留列设置/分页/列偏好/跨资料搜索/质量条（质量条可换行，`min-height` 而非固定 32）；同名提示与质量跳转按 §5 第 7/9 项。
- 参考稿的页签数字为“启用数”；表内计数与服务端 total 一致。

### 3.2 批次抽屉 · B（复用本次商品上下文）

- 720px 抽屉；标题/页头显示「批次 + 货主 / 品名 / 规格」（来自当前商品行上下文），不再只写“批次”。
- 新建批次沿用本次选择（`initialOwnerCode`/`initialProductId`/`lockParties`），不默认货主、不允许在抽屉内改选成别的商品；如确需其他商品请返回列表另选（空态说明“该货主下暂无批次”改为“该商品暂无批次”，并说明范围）。
- 等级说明：等级随批次在单据行与桶层记录（不是批次档案缺失属性）；空值“—”不解释为缺失等级。
- 列表列：批号 / 生产信息（生产日期、产地）/ 等级 / 状态 / 操作（参考稿裁去等级列时仍保留“等级随批次记录”说明）；筛选（批号、状态、更多）/导入批次（admin）/新增批次（admin，唯一主操作）。

### 3.3 业务字典 · B（四类页内分类）

- 页内左侧分类栏（计量单位/包装类型/包装颜色/扎带颜色，带条数）+ 右侧列表；窄屏（1280）可收回为横向分段控件（不横向滚动/不遮挡）；不再使用顶部分段切换导致筛选词残留。
- 文案明确「所有货主共用」「停用后新商品不能选，已有商品仍保留原名称」「使用次数按商品资料统计，0 表示当前没有商品使用该项」。
- 列表列：名称/排序/使用次数/状态/备注/操作（编辑 + 更多：停用或启用）；不新增删除；被引用只可停用，提示与 API 一致。
- 存量值映射抽屉见 §3.5。

### 3.4 字段配置 / 单据编号规则 · B

- 字段配置：按业务含义合列——使用对象 / 字段标签与键 / 数据格式（类型、单位、小数位）/ 业务规则（必填/可搜索/可导出）/ 排序 / 状态 / 操作；更新时间进详情；0 位与未设置分开；空态引导区分权限/筛选/失败（§5 第 18 项）。
- 单据编号规则：下一号前置；三类规则共用说明（仅当三类规则相同时合并展示；不把预览当承诺号码）；只读标签 + 刷新预览；去掉内部批号 B10，改为「盘点单独立编号；基础资料编码由系统生成」；刷新失败保留上次有效值与日期并就地说明。

### 3.5 存量值映射抽屉 · B

- 840px 抽屉；逐项确认表：类型 / 历史值 / 使用商品数 / 处理方式 / 目标值；动作：映射到已有项 / 新建项并映射 / 保留历史值（默认全部保留；已停用目标不可选；初始无改动禁用应用）。
- 预览结果区：「涉及 N 处商品资料值」与「预计新增 N 个字典项」（有契约计数时显示；无预览不猜测）；注明“同一商品的单位与包装颜色各计 1 处，不能据此推断商品数”；改动任一选项后需重新预览。
- 吸底唯一主操作「核对后应用」+ 取消；二次确认保留；错误项阻挡应用并逐行给原因；超过 1,000 个动作上限提前报告（§5 第 12 项）。

### 3.6 条码目录查询 · B

- 货主选择 + 当前版本摘要合区（货主/当前目录 vN/有效条码数/规格数/发布检查/发布时间）；说明合并为一条（保留“不记录扫码、不扣库存、目录移出不代表出库”）；发布检查与查码有效性分开。
- 查码卡：左侧完整码输入 + 重查按钮，右侧结论区并排；结果带「货主 / vN / 本次完整码」身份；未命中/待查/输入已变更/版本已变化/失败各有独立状态；目录搜索在下方独立成区（不共享输入）；改码即让旧结果失效。
- 规格分组默认折叠，展开按全目录（接口只带货主）；搜索分页 50/100/200 与导出保留。
- 1440 并排；1280 容器不足时按 A 纵排（保持可读），长码换行不截断。

### 3.7 管理目录 · B（固定章节）

- 960px 抽屉（`?manage=1`，非新路由），左侧固定章节导航：上传候选 / 候选差异 / 版本历史 / 设备交接 / 历史全局目录；右侧内容区；差异宽表时收起章节栏改为横排/分段，保持 960 抽屉与单一路由。
- 顶部说明与状态：尚未发布/候选进行中/当前版本；范围明示「本货主候选证据」与「全局设备交接」；不凭视觉改版收放权限/动作（§5 第 13 项）。
- 发布确认：货主、原版、目标版、增减与变更；候选不改变当前查询；放弃/重建保留原因与二次确认。

### 3.8 设计理念与共享约束

- 业务中文；状态不单靠颜色；空态/错误/加载互斥，不闪 0；每页最多 1 个主操作；危险动作不与主操作并排且需二次确认；勾选/批量切换不造成表格位移；关闭/取消恢复触发点与草稿。
- 1280 表内横滚、页面零横滚；长文在容器内换行/内部滚动；操作列右固定不遮挡状态；地址等长值可聚焦/悬停看全文。
- 1440×960 与 1280×800 双宽截图 + 关键态；T9 设计理念审计（非实现者）；`principle gap` 必须修复，`acceptable deviation` 记录理由与影响；审计通过 ≠ L3 通过 ≠ 可合并。
- 参考与真实实现的合理偏差（antd 组件语言、token、真实数据导致的换行/密度）按设计审计记录，不做像素级返工。

---

## 4. Wave 规划（Wave 0–5）

> 批号 P23；成员：T1 规格/台账/收尾，T2 后端/契约/OpenAPI，T3 基础资料 Web，T6R 业务配置 Web，T5 条码目录 Web，T7 独立验证/L2/L3 执行，T8 独立评审，T9 独立视觉/设计理念审计。子批只做 L0/定向/L1/L2；**同一时间只允许一个重负载运行者**；子批 findings 未关闭不得进入下一 Wave 或最终候选。

| Wave | 负责 | 内容 | 产出/门禁 |
|---|---|---|---|
| **Wave 0** | T1（已交付本文件） | 读审查材料/规格/代码；18 项复核框架；`P23_SPEC`/`P23_ACCEPTANCE`/`DECISION_LOG` P23/批次/治理 §29/需求与 Wave 0 报告；同步相关规格 P23 注记 | 只改 docs 与 `.local`；不跑测试/构建/E2E；不 commit/push；随后 T2/T3/T5/T6R/T8 提交 18 项独立复核，T1 汇总入台账（后续任务） |
| **Wave 1** | T2 | 契约增量 + OpenAPI + 后端根因修复：第 01/02/05/07/09/14 项的服务端/契约部分；第 13 项权限不变核对；API/契约测试 | L0 + 定向 API/契约测试 + `npm run openapi`；生成物随实现提交；无新迁移 |
| **Wave 2** | T3 | 基础资料 Web：第 05/06/07/09/10/11/12(作业设置/表单)/15/17(字段配置入口)/18 项与 01 的 UI 消费；六页签 A、批次抽屉 B、收送货档案/作业设置调整；E2E 同步 | L0 + 定向 Web 单测 + L1（按合同定向 spec 集）+ build（由 T7 统一或按合同）；1440/1280 截图与量测落 `.local` |
| **Wave 3** | T6R | 业务配置 Web：第 02/08/12/17(编号)/18 项；业务字典/字段配置/单据编号/存量值映射 B；字典选择器与相关表单异常；E2E 同步 | 同上；与 Wave 2 分文件并行需合同明确文件边界（`dictionaries/**`、`custom-fields/**`、`configuration/**`、`document-numbering/**` 归 T6R；`master-data` 其余归 T3；共用 `select.tsx` 需协调） |
| **Wave 4** | T5 | 条码目录 Web：第 03/04/13/14/16/18 项与轨迹/管理目录/交接/旧目录；查询 B、管理目录 B；E2E 同步 | 同上；不新增路由/权限；不改目录写链/发布语义 |
| **Wave 5** | T7/T8/T9/T1 | 5a 测试同步 + T7 独立验证/L2/量测/截图；5b T8 独立评审（代码/契约/权限/不变量/18 项关闭）；5c T9 三方视觉对照与设计理念审计（1440/1280、principle gap 0）；5d T1 收口 docs 入候选；5e **P22+P23 合并候选一次完整 L3** | 子批只 L0/定向/L1/L2；T9 审计门禁通过后 T1 收口；候选含 P22+P23 累计代码/测试 + 全部 P22/P23 closeout docs；L3 主/目录分别、`retries=0`、`workers=1`、独立临时库；L3 结果只落 `.local` 与用户报告；L3 后不追加提交（含 docs） |

- **Wave 1 建议**：先做第 01/05/07/09/14 项（查询谓词/计数/引用/版本）与第 02 项契约计数，因为它们是 Wave 2/3/4 的 UI 数据来源；第 13 项只做范围文案与发布确认数据核对，不动权限；第 03/04/16 项属目录 Web，可在 Wave 4 集中处理但契约（14）先落。
- **文件边界（建议，最终以派发合同为准）**：T2 单改 `packages/contracts/**` 与 `apps/api/src/**`；T3 改 `features/master-data/**`（除 `dictionaries/**`、`custom-fields/**`）与 `features/configuration/page.tsx` 壳边界；T6R 改 `features/master-data/{dictionaries,custom-fields}/**`、`features/configuration/**`、`features/document-numbering/**`；T5 改 `features/catalog/**`；共用 `master-data/select.tsx`、`copy.ts`、`components/ui/**` 由 captain 在合同中指定单一 owner。
- **验证命令（子批）**：`npm run check:preflight`（L0）；定向 API/契约/Web 单测；`npm run test:e2e:impact -- --base=<ref>`（L1；impact-map 先行、无映射 fail closed；`packages/contracts`/`pages`/`components` 映射 `all` 时按合同列出定向 spec 集并记录清单）；`npm run build`（L2；同一时间一个构建者）；T2 的 `npm run openapi`。**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`。**
- **预计提交数**：**18–26 个提交（不含 merge commit）**：Wave 0 docs 1；契约/API/OpenAPI 2–3；基础资料 Web 4–6；业务配置 Web 2–4；条码目录 Web 3–5；测试同步/impact-map 2–3；L2/评审修复 1–3；closeout docs 1–2。最终以确认范围/派发合同/实际 diff 为准；成员不自行提交。

---

## 5. 18 项整改口径（逐项）

> 编号沿用审查 `REPORT.md` §4。每项均须独立复核（成立/部分成立/不成立/不适用 + 证据）后整改；验收标准为最低要求，测试与验收记录只落 `.local`。旧行为/旧文案以本表与对应规格 P23 注记取代；历史记录保留。

### 5.1 第一优先级：避免处理错对象或读错结果（01–06）

| # | 审查发现（摘要） | 整改口径（必须达到） | 主要文件 | 验收标准 |
|---|---|---|---|---|
| **01** | 质量条“缺联系人”点击后名单扩大：客户/货主把复数目录名绑定给 `party_type`（`customers`/`owners`），汇总却用单数 `customer`/`owner`；列表与 CSV 共用错误筛选 | 目录→联系人类型显式映射（customers→`customer`、owners→`owner`），沿用各自关联列（`customer_code` / `owner_ref_code`）；汇总/列表/总数/CSV 使用同一“存在启用联系人”谓词（抽样/共享 helper 或等价常量，避免再分叉）；加入启用联系人后相关列表/质量条及时更新（配合第 09 项失效）；不改变“无联系人”含义（只有停用/从未建立都算缺） | `apps/api/src/features/master-data/{search-query.ts,insights.ts,read.ts,export-catalog.ts}`；`apps/api/tests/master-insights.test.ts` | 客户、货主各造三行（有启用联系人/仅停用/从未建立），两组列表都只返回后两行，`total` 与列表、CSV 名单一致；新建启用联系人后移出名单与质量条计数；旧测试保留且补结果集断言 |
| **02** | 存量映射初值把有 `optionId` 的全部设为“映射”（含停用项）；说明承诺“全部保留”；`totalAffected`/`appliedRows` 是覆盖行数却称“N 个商品”；停用目标仍可选；超过契约 1,000 动作才失败 | 默认全部保留；仅当同名项存在且启用时初始才可映射，停用项禁止作为目标（“新建并映射”可用）；无改动禁用应用；预览/结果文案改为“涉及 N 处商品资料值”“已处理 N 处资料值”，并注明同一商品多列各计 1 处；契约增 `affectedProductCount`（有效非保留动作命中的商品去重）、`newOptionCount`（同类型同名去重且排除已有项）、`planFingerprint`；应用请求可带 `expectedFingerprint`，影响集合变化返回 409 冲突并要求重看差异；任何改动清除预览、逐行原因、二次确认保留；1,000 动作上限提前报告，不静默分批 | `packages/contracts/src/master-options.ts`；`apps/api/src/features/master-data/options/legacy.ts`；`apps/web/src/features/master-data/dictionaries/{legacy-mapping-drawer.tsx,copy.ts,queries.ts}`；API/Web 测试 | 初始全保留且应用禁用；一件商品单位+包装颜色两处 → `totalAffected=2`、`affectedProductCount=1`、`newOptionCount` 正确；停用目标无效/不可选；仅保留时应用禁用；预览后改选/改目标必须重新预览且旧指纹应用被 409 拒绝；1,001 项显示处理范围并阻断；成功/失败文案与计数一致 |
| **03** | 查码草稿与已提交结果未分离：改码未回车旧重量仍在；连续扫同码不重新取数；目录搜索自动抢焦点；`maxLength` 静默截断超长码 | 去掉目录搜索 `autoFocus`；选定货主且已发布目录可查后聚焦完整码框；拆分「输入草稿」与「已提交查询」：改码立即把结果区切为“输入已变更，请重新查询”并隐藏旧重量/导出；清空回待查；同码再次提交显式重新查询（`refetch`/新请求）；失败保留输入并给可重试中文原因；>80 字符拒绝并说明上限（不静默截断，保留大小写、只去首尾空白）；慢请求乱序不得覆盖新结论（请求身份/版本守卫或取消）；其他货主同码 422 提示保留；回车重试 | `apps/web/src/features/catalog/{lookup.tsx,directory-search-table.tsx,query-copy.ts,keys.ts}`；`tests/e2e/catalog-query.spec.ts`；Web 单测 | 连续同码、换码、清空、81 字符、慢请求乱序、其他货主同码、回车重试逐项覆盖；旧响应不能覆盖新结论；命中→改码→未命中三态截图正确；重量千克三位小数（300.000 千克）；不写库存/扫码事实 |
| **04** | 版本标签与查码结果错配：刷新只刷概览且未选货主也可按；结果 vN 来自概览，外部发布/手动刷新后概览与结果可能不同版；换货主未清全部状态 | 未选货主禁用刷新；换货主清空查码草稿/结果、搜索条件/页码、轨迹、候选；查码/搜索结果仅在 `version.versionId`、`revision` 与 `overview.current` 一致且货主一致时关联货主内 vN；不一致显示“目录版本已变化，请重新查询”，停止展示旧重量与导出；本地发布后失效相关键，外部发布与手动刷新同样校验；搜索/轨迹/规格分组随版本变化失效（拒绝把旧值标为新版） | `apps/web/src/features/catalog/{page.tsx,overview.tsx,lookup.tsx,directory-search.tsx,spec-summary.tsx,barcode-trace-drawer.tsx,manage-panel.tsx,keys.ts,query-copy.ts}`；E2E `catalog-query`/`catalog-versioning` | v1 发布 300kg、候选 302kg 期间仍查到 300kg；候选发布/外部发布后旧结果不得标为新版，先刷新再查；换货主清空；未选货主刷新禁用；版本冲突态有明确中文与可重试路径 |
| **05** | 分类下拉单选使用包含匹配（选 A1 命中 A10）；列表只读前 200 个分类，查不到名称与真正未分类都显示“—”；选择器非服务端检索 | 服务端 `categoryCode` 单选改精确匹配（先评估其他调用方对模糊搜索依赖，如有兼容需要单独登记）；列表分类名称不依赖前 200 条缓存：由服务端按行补充名称或按已见编码补查（最小改动择一）；选择器改服务端检索与分页（沿用现有分类列表接口）；有编码但名称未取到显示“分类待核实”，仅空编码显示“未分类”；停用分类可正确显示名称；读写/导出一致 | `apps/api/src/features/master-data/{search-query.ts,read.ts,export-catalog.ts}`；`apps/web/src/features/master-data/{product-table.tsx,use-master-items.ts,select.tsx}`（共用以合同 owner 为准）；API/Web 测试、`master-p11`/`product-batches` E2E | 第 201 个分类、A1/A10 精确、停用分类、分类读取失败、重试、导出与筛选一致；名称解析失败与空分类文案可区分；不因缓存缺失误判未分类 |
| **06** | 商品行批次新建未传已选货主/商品/锁定，可能选到别的商品后当前列表看不到；标题/空态缺上下文；等级“—”易误解 | 批次抽屉启动新建时复用当前商品上下文（`initialOwnerCode`、`initialProductId`、`lockParties`）；服务端校验商品存在且属于该货主，失败可重试、不默认货主；抽屉标题/页头显示货主、品名、规格；空态写“该商品暂无批次”并说明范围；等级说明“等级随批次在单据行与桶层记录”；旧深链无商品提示先选商品；批量导入保留逐行识别商品范围（行为不变） | `apps/web/src/features/master-data/{products-view.tsx,batches/batch-table.tsx,batches/batch-editor.tsx,batches/copy.ts}`；`tests/e2e/product-batches.spec.ts` | 两个货主同名商品不串；无商品深链提示；关闭回原列表/页码；新建后当前列表可见；批次模板仍无等级列；等级说明可见 |

### 5.2 第二优先级：操作范围、状态与恢复路径随时可见（07–15）

| # | 审查发现（摘要） | 整改口径（必须达到） | 主要文件 | 验收标准 |
|---|---|---|---|---|
| **07** | 跨资料搜索只回传 name；列表输入 `defaultValue` + 仅 keyword 非空时更新的副作用，页签复用可能残留旧条件；搜索下拉不显示总数/身份；缺稳定定位引用 | 列表搜索框改受控输入 + 显式生效条件（回车/查询按钮生效）；手动切页签按既定规则清理；质量跳转重置无关筛选；外部来源更新同时重置第一页；下拉每组标“共 N 条，展示前 M 条”；同名补充货主/规格/可显示的外部编码（不展示内部键）；搜索命中增 `model`/`externalCode`/`ref`（仅程序定位、不展示）；导出只在草稿生效后按当前条件执行且条件与列表一致；跨签/返回/清空/同名跨货主一致 | `packages/contracts/src/master-insights.ts`；`apps/api/src/features/master-data/insights.ts`；`apps/web/src/features/master-data/{master-global-search.tsx,use-master-search.ts,product-table.tsx,catalog-table.tsx,vehicle-table.tsx,query-params.ts,use-master-export.ts}`；E2E `master-b6a`/`master-p11` | 同页连续搜索、返回、清空、跨签、同名跨货主、外部编码命中、导出条件一致；下拉展示总数与身份；稳定引用仅程序使用；不出现 UUID/内部键 |
| **08** | 字典下拉加载中显示“加载失败”；字典页切类型清 state 但不清受控输入；默认排序取自当前筛选最大+1；文案建议停用后重建同名（API 拒绝停用重名）；编辑抽屉切停用保存未二次确认 | 加载与失败分开（“正在加载”/失败+重试）；切类型清空可见关键词与状态；默认排序交后端按整类末位（`displayOrder` 不传，后端现有逻辑）；文案改为“已被引用，可停用后新建其他名称。恢复原名称请重新启用。”且与同类型停用重名拒绝一致；编辑抽屉切为停用再保存走二次确认；被引用停用不重写商品原值；取消恢复原状态；旧库 409、重名、使用数>0 保持 | `apps/web/src/features/master-data/dictionaries/{product-option-select.tsx,dictionary-panel.tsx,option-editor.tsx,copy.ts,queries.ts,readiness.ts}`；`apps/api/src/features/master-data/options/{service.ts,router.ts}`（如需确认）；E2E `master-p11`/相关选择器 | 筛选 KG 后新增排整类末位；慢网/失败重试；旧库 409；重名（启用/停用）拒绝文案；使用数>0 停用；切类型清空；停用二次确认 |
| **09** | 摘要/列表/质量条时间与范围不清；联系人/车辆/导入后的失效不全，汇总与跨资料搜索各有缓存键；重复名称合计只开客户；质量条生成时间未展示 | 统一失效相关键：联系人增改→联系人/资料列表/汇总/跨资料搜索；车辆增改→车辆/汇总/搜索；档案/批次/导入→对应列表+汇总+搜索（含车辆）；标签明确“启用数”（失败“—”保留）；质量条标“全档案”与生成时间（`generatedAt`），保留未获取与真实 0 的区别；重复名称 = 客户+货主+仓库同名行数之和并给三类拆分（契约 `duplicateNamesBy`），链接可在三类中选择目标；汇总失败不影响列表可用 | `packages/contracts/src/master-insights.ts`；`apps/api/src/features/master-data/insights.ts`；`apps/web/src/features/master-data/{use-create-contact.ts,use-update-contact.ts,use-create-vehicle.ts,use-update-vehicle.ts,use-master-import.ts,use-create-master-item.ts,use-update-master-item.ts,queries.ts,keys.ts,quality-bar.tsx,master-tab-label.tsx,page.tsx}`；E2E/单测 | 新建车辆/补联系人/导入后摘要与搜索更新；仅仓库重名；质量条显示全档案与生成时间；三类拆分之和等于合计；汇总失败仍可查列表；未获取与 0 区分 |
| **10** | 客户/货主 1280 表体宽 976，列宽合计 1110/1090，右固定操作列遮挡状态；SCROLL_X 与列宽不一致；无内容仍渲染操作列 | 列顺序把状态前移到名称/编码之后；客户列宽 152/132/80/100/124/178/210、货主 184/80/108/128/236/240（均合计 976）；地址可收缩、聚焦/悬停看全文；`SCROLL_X` 与列宽同步；无操作内容时不渲染操作列（或不留空白固定列）；其余页签列宽保持/同步核对；勾选/展开不造成整表位移 | `apps/web/src/features/master-data/catalog-table.tsx`（列定义/`SCROLL_X`/操作列）及对应列偏好键；`tests/e2e/master-p11.spec.ts`/相关 1280 断言 | 1440/1280 初始横向位置可见名称、状态、电话与关键操作；操作列不遮挡状态；表格零页面横滚；勾选/展开无整表位移；地址全文可读 |
| **11** | “导出当前视图”易被理解为所见列，实际导出固定标准业务列（商品 14 列）且去分页 | 文案/说明改为「导出筛选结果」与“全部命中，使用标准列”（按钮可用“导出筛选结果”；tooltip/说明/成功提示写清“全部命中、标准业务列，上限 20,000 行”）；**不改为所见列**；标准列以服务端既有固定表头为准（商品：货主/品名/规格/商品分类/外部编码/包装类型/包装颜色/扎带颜色/单位/最低库存预警(吨)/最高库存预警(吨)/备注/状态/更新时间；其余按现有标准列）；货主导出无编码；返回条数/上限提示；列偏好改变不影响标准列 | `apps/web/src/features/master-data/{use-master-export.ts,copy.ts,product-table.tsx,catalog-table.tsx,vehicle-table.tsx}`；`apps/api/src/features/master-data/export-catalog.ts`（列保持，必要注释）；`docs/MASTER_DATA_SPEC.md` §16；E2E `master-p11`/导出相关 | 跨页/更改列偏好/自定义筛选下导出一致；20,000/20,001 边界与 422 提示；文案不再承诺“所见列”；货主无编码；不改列与上限 |
| **12** | 货主作业设置/字典/映射可直接关闭丢失草稿；载入历史会重置当前草稿；缺版本与差异说明；映射 20 行分页 vs 契约 1,000 动作，超限后整批无提示失败 | 作业设置抽屉：标题带货主与当前生效版本，吸底显示本次差异与“保存并生效”（唯一主操作）；关闭/Esc/遮罩/载入历史统一 dirty 检测与确认，载入历史前确认；保存仍带 `baseRevision`，冲突保留输入并提示；字典/映射/字段等抽屉同类保护；映射：跨页提示与 1,000 动作上限提前检查（早于整批提交），问题行可定位/跳转，失败保留草稿；不得静默分批写 | `apps/web/src/features/master-data/owner-capability/{drawer.tsx,model.ts,keys.ts,use-owner-capability.ts,sections.tsx,copy.ts}`；`dictionaries/{dictionary-panel.tsx,option-editor.tsx,legacy-mapping-drawer.tsx}`；`custom-fields/custom-field-editor.tsx`；`components/form-protection/*`；E2E `p5-3-owner-capability-catalog`/`master-p11` | 10/11 项跨页改选与 1,001 项处理范围；关闭/Esc/遮罩/载入历史均确认或保留；冲突保留输入；保存后版本/差异刷新；取消不产生写入 |
| **13** | 管理目录把全局设备交接放在指定货主下，范围易混淆；`CATALOG_PAGE_SPEC` §18.2 写交接只读，与现有 Web 交接动作不一致；发布确认缺货主/原版/目标版/增减 | **不改现有交接权限/动作**（确认交接、客户端归属、补充原单商品行等按现状与 `MULTI_USER_SPEC` 矩阵保留）；界面明示两个范围：「本货主候选证据」（按版本读取的候选交接证据）与「全局设备交接」（全局记录）；发布确认补货主、原版与目标版、增减与变更；候选存在期间仍查当前版；**规格与现状冲突只登记决定**（`CATALOG_PAGE_SPEC` §19 注记：§18.2“交接只读”指候选证据只读展示，不覆盖既有 Web 交接动作；不改权限）；实际写操作在后续独立验证环境验证 | `apps/web/src/features/catalog/{manage-panel.tsx,handoff-panel.tsx,handoff-detail.tsx,handoff-bind.tsx,handoff-clients.tsx,candidate-evidence.tsx,candidate-publish.tsx,candidate.tsx,page-copy.ts}`；`docs/CATALOG_PAGE_SPEC.md` §19；E2E `catalog-versioning`/`catalog-handoff` | 两角色、两个货主都有/无 v1、未收齐、无记录、禁止发布、重复上传、放弃、显式重建场景；范围标签可见；发布确认信息齐全；权限/动作行为零变化（diff 核对） |
| **14** | 轨迹抽屉多行都写“该货主目录版本”难辨；差异/交接重量格式不统一 | 契约 `GET /catalog/barcode-trace` 的 `versions[]` 增 `ownerVersionNo: number \| null`（货主内版本号，按该货主版本序列；旧全局/未知为 null，不用全局自增编号替代）；轨迹抽屉每行显示上传/发布时间与中文状态（已发布/待发布/已放弃），`ownerVersionNo` 缺失显示“版本号待核实”；差异页/交接页重量统一走既有千克格式化，时间走 `listTime`；默认首末与每行都可区分版本 | `packages/contracts/src/catalog-query.ts`；`apps/api/src/features/catalog/query.ts`；`apps/web/src/features/catalog/{barcode-trace-drawer.tsx,query-display.ts,diff-preview.tsx,handoff-detail.tsx,version-history.tsx}`；API/Web 测试 | 同一条码三版、更重/更轻、未发布、同号不同货主；单包 300000 克显示 300.000 千克；时间格式统一；legacy 语义保持 |
| **15** | 导入错误行被窄列压成竖排（批次多商品列、固定宽 928px）；预览后选文件区不折叠；原因列无最小宽；摘要混淆错误与跳过；货主导入不应套通用编码列 | 预览完成后折叠选文件区；行号/结论/原因优先；原因列最小宽 240 或允许表内滚动/合并商品名称与规格；保留原文件行号与错误行 CSV；明示“只导入 1 行，另有 2 行错误未导入”，已有档案跳过单列；确认继续二次核对，全部错误禁确认；确认中断保留预览；货主导入预览/错误 CSV 不套通用编码列 | `apps/web/src/features/master-data/import/{import-drawer.tsx,rows-table.tsx,copy.ts,error-row-csv.ts}`；`apps/api/src/features/master-data/import/*`（仅货主列/错误清单必要处）；E2E `master-import` | 1 可导入+2 错误、2 可导入+1 错误、全部错误禁确认、确认中断保留预览、货主导入无编码列；原因列 1280/1440 不竖排；错误 CSV 行号/原文/原因可读 |

### 5.3 第三优先级：减少找控件、读说明与恢复错误成本（16–18）

| # | 审查发现（摘要） | 整改口径（必须达到） | 主要文件 | 验收标准 |
|---|---|---|---|---|
| **16** | 查码首屏被两段约 96px 蓝色说明推低（输入框 y≈783）；概览未显示发布时间；发布检查未取到无“尚未核实”；阻断原因与未发布混淆；其他货主 422 可能被吞 | 合并说明为一条，保留“不记录扫码、不扣库存、目录移出不代表出库”，发布检查与查码有效性分开；概览显示 `current.publishedAt`（缺失显示“发布时间待核实”，不用创建时间替代）；gate 未取到显示“尚未核实”，区分无版本/已发布零条/关闭/停用/失败/阻断原因；保留其他货主条码 422 提示；已选货主完整码框与结果在 1280 首屏内（1440 更宽）；未选货主不查询 | `apps/web/src/features/catalog/{page.tsx,lookup.tsx,overview.tsx,query-copy.ts,spec-summary.tsx}`；`tests/e2e/catalog-query.spec.ts` | 首次未选不查；已选后完整码框与结果首屏可见（1280×800 记录 y/底边）；阻断发布仍可区分当前版查码结果；未核实/零条/关闭/停用/失败各有中文；422 保留 |
| **17** | 字段配置旧地址 6 个参数被忽略（本地空查询初始化）；13 列空表不证明长行可读；编号页含内部批号 B10；刷新失败可能丢旧预览；未占用/不可预览混淆 | 字段配置：校验并消费 URL 白名单（对象/数据类型/状态/关键词/页码），清空筛选时清 URL，非法页码明确回退（如回第 1 页）；标签与键、格式与精度、三种规则分组展示；更新时间进详情；0 位与未设置分开；编号：去掉 B10，改“盘点单独立编号”；刷新失败保留上次有效值与日期并就地提示；区分“未占用”与“不可预览”；规则/预览仍由服务端提供，不猜号、不发 PUT | `apps/web/src/features/master-data/custom-fields/{custom-field-table.tsx,custom-field-editor.tsx,copy.ts}`；`apps/web/src/features/configuration/numbering-rules.tsx`、`copy.ts`；`apps/web/src/features/document-numbering/{copy.ts,queries.ts}`；E2E `custom-fields`/`master-p11` | 带过滤旧链接正确回填并消费；清空清 URL；非法页码回退；40 字符键/长枚举可读；0 位与未设置区分；跨日与刷新失败保留旧值；文案无 B10 |
| **18** | 字典/字段空态引导无权限仓管员点击新增；错误时仍显示空列表/“暂无”；质量条固定 32 允许换行；长名称不可键盘查看；行操作可访问名无业务名称；关闭未恢复焦点 | 空态规则：仅请求成功且无筛选时给首次使用引导；有筛选→提供“清除筛选”；失败→错误+重试（不显示空态/引导）；operator 显示只读说明、不引导新增；加载/失败不闪 0；质量条改 `min-height` 支持换行；长名称/长值可聚焦/键盘查看全文；选择器保留方向键/F2/分页/底部动作；弹层关闭回触发点；行操作按钮可访问名称带业务名称（如“编辑 合成货主”）；200% 文本缩放、键盘连续切换、长中文、取消不丢草稿 | `apps/web/src/features/master-data/{catalog-table.tsx,product-table.tsx,vehicle-table.tsx,quality-bar.tsx,copy.ts,catalog...}`、`custom-fields/custom-field-table.tsx`、`dictionaries/dictionary-panel.tsx`、`components/ui/*`、`select.tsx`、`forms`；E2E/单测 | 加载/失败/空/有筛选四态互斥；operator 不出现新增引导；质量条换行不破版；可访问名称含业务名；键盘可达与回焦；200% 缩放可用；弹层取消不丢草稿 |

> **复核与登记**：每项由合同指定独立复核人给出「成立/部分成立/不成立/不适用」与具体证据（文件:行、复现步骤、测试/截图路径、对照组）。不成立/不适用必须说明代码现状或规格边界；部分成立须列明成立范围与遗留说明。T1 汇总写入 `P23_ACCEPTANCE` 台账与 `DECISION_LOG`（append-only）；复核结论不得直接写成验收通过。

---

## 6. 契约增量（兼容、无迁移）

> 用户 2026-12-17 允许必要的兼容性增量契约并同步契约/OpenAPI/规格，**不新增数据库迁移**。以下为最小集合；实现如需增减字段名/形态，须先在 `DECISION_LOG` 登记、同步本文件与 `P23_ACCEPTANCE` 后再改。所有新增字段尽量可选/可空，旧调用方不传/不读仍工作；不得静默扩大来源或权限。

| # | 契约/接口 | 增量 | 语义与兼容 | 消费/验收 |
|---|---|---|---|---|
| K1 | `packages/contracts/src/catalog-query.ts` · `catalogBarcodeTraceResultSchema.versions[]`；`GET /api/v1/catalog/barcode-trace`（owner 与 legacy） | `ownerVersionNo: number \| null` | 货主内版本号（`catalog_versions.owner_version_no`）；旧全局版本/无归属为 `null`；**不得用全局自增 version_id 替代**；新增字段，旧响应消费方忽略即可；无迁移 | 轨迹抽屉显示 vN 或“版本号待核实”；API 测试三版/legacy/同号不同货主 |
| K2 | `packages/contracts/src/master-options.ts` · `masterOptionLegacyPreviewSchema` / `masterOptionLegacyApplySchema`；`POST /api/v1/master/options/legacy/{preview,apply}` | 预览：`affectedProductCount`（有效非保留动作命中的商品 id 去重数）、`newOptionCount`（同类型同名新建项去重且排除已有项）、`planFingerprint`（计划+影响集合的不透明摘要）；应用响应：`affectedProductCount`；请求：`masterOptionLegacyPlanSchema` 增可选 `expectedFingerprint` | 保留 `totalAffected`/`appliedRows` 表示为“覆盖处数”；去重商品数 ≠ 实际值改变商品数；`newOptionCount` 仅新建动作；`expectedFingerprint` 可选，缺失按原行为；提供且与服务器重算不一致 → **409 `MASTER_OPTION_PLAN_CHANGED`**，要求重新预览；提交时服务端始终重算；禁止沿用旧确认；无迁移 | Web 映射抽屉计数/文案/冲突提示；API 测试同商品两列、仅保留、目标停用、预览后改选、指纹冲突 |
| K3 | `packages/contracts/src/master-insights.ts` · `masterSearchHitSchema`；`GET /api/v1/master/search` | 可选 `model`（商品规格，其余为 null/省略）、`externalCode`（可显示的外部编码，空省略）、`ref`（仅供程序定位的稳定引用：商品为 `product_id`，其他为编码；**不得展示/导出/进日志文案**） | 保留 `total` 与 `items` 分离（总命中 ≠ 返回前 M 条）；分组成员与 `limit`（默认 5、最大 20）不变；不返回 UUID 以外的内部键展示；新增字段可选，旧客户端忽略；无迁移 | 下拉显示“共 N 条，展示前 M 条”、同名补货主/规格/可见外部编码；点选定位准确；UI 不显示 `ref`；API/Web 测试 |
| K4 | `packages/contracts/src/master-insights.ts` · `masterQualitySchema`；`GET /api/v1/master/summary` | `duplicateNamesBy: { customers, owners, warehouses }`（各为非负整数；三项之和 = `duplicateNames`；若无法核实则不提供拆分并保留合计） | 旧 `duplicateNames` 保留；质量条链接可在三类中选目标；无法核实时保留总数与三类入口；无迁移 | 仅仓库重名/客户+货主同名/三者合计；汇总失败仍可查列表；API/Web 测试 |
| K5 | 导出（`GET /api/v1/master/:catalog/export`、`POST /api/v1/catalog/export` 等） | **无契约/列变更** | 维持固定标准业务列与 20,000 上限、422 `EXPORT_TOO_LARGE`；只改文案/说明/测试（第 11 项） | 导出筛选结果/标准列文案；边界测试 |
| K6 | OpenAPI 与文档 | `npm run openapi` 重新生成 `docs/api/openapi.json`、`docs/api/ENDPOINTS.md`，随实现提交；同步 `MASTER_DATA_SPEC` §16、`CATALOG_PAGE_SPEC` §19、`MASTER_CONFIG_TEAM_ALIGNMENT` §7、`NUMBERING_SPEC` §8、`PAGE_REDESIGN_SPEC` P23 段 | 契约单一来源；不新增端点/权限/迁移；生成物纳入 diff 核对 | `npm run openapi` 后生成物与契约一致；T2/T8 核对 |

- **不做的契约变更**：不改 `catalogLookupResult` 既有语义（版本上下文已在结果中）；不改目录发布/交接/导入/编号发号/导出列/权限；不新增“按货主隔离字典”或任意枚举；不改 `master_products` 身份/库存键。
- **如发现还需增量**：先在 `DECISION_LOG` P23 新增条目并同步 `P23_SPEC`/`P23_ACCEPTANCE`/对应规格，再实现；禁止只改对话或代码。

---

## 7. 测试、验证与证据

- **子批（L0/定向/L1/L2）**：`npm run check:preflight`（L0）+ 定向 API/契约测试 + 定向 Web 单测 + `npm run test:e2e:impact -- --base=<ref>`（L1；impact-map 先行、无映射 fail closed；`packages/contracts`/`apps/web/src/pages`/`components` 命中 `all` 时按合同定向 spec 集并记录清单）+ `npm run build`（L2；同一时间一个构建执行者）+ T2 的 `npm run openapi`。**禁止子批完整 `npm run test` / 完整 `npm run test:e2e`。**
- **受影响测试（预计，以实际 diff 为准）**：API/契约：`master-insights`、`master-p11`、`master-options`（legacy 映射）、`catalog-query`（trace/lookup/versions）、`master-data` 导出/导入、`handoff`；Web 单测：质量筛选/分类显示、映射计数、字典选择/排序、批次上下文、受控搜索、列宽/导出文案、轨迹格式化、字段 URL、空态/权限；E2E：`master-b6a`、`master-import`、`master-p11`、`product-batches`、`custom-fields`、`catalog-query`、`catalog-versioning`、`catalog-handoff`、`p5-3-owner-capability-catalog`（及合同列出的相关定向 spec）。新增/改名 spec/目录/夹具先同步 `tests/e2e/impact-map.json`。
- **测试代码修改**：先证明旧写法稳定失败或规格已变更；说明改动前后复现率、调用方回归、是否降低覆盖；禁止删断言、加固定 sleep/retries/fixme、放宽阈值；测试改动与产品改动同等评审/登记；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER`（P23 段，如适用）。
- **视觉与量测**：T7/T9 在真实构建下 1440×960 与 1280×800 截图与关键态（六页签默认/空/失败/筛选/批量/更多/抽屉/导入预览/联系人/作业设置；业务配置四块；条码查询命中/未命中/改码/版本变化/失败、管理目录各章节、发布确认、交接两范围、轨迹）；记录首屏位置/表格宽度/是否遮挡/横滚；截图/量测落 `.local/evidence/p23/**`（不进 Git）；不写样本库/常驻预览库/生产，不向样本库造数制作截图（需造数先批准）。
- **独立验证/评审/设计审计**：T7 功能验证/L2/量测；T8 代码/契约/权限/不变量/18 项关闭评审；T9 非实现者设计理念审计（对照历史/H/A/B，principle gap 必须修复，acceptable deviation 记录理由与影响）；实现者不得给自己签评审/视觉通过；`needs_revision`/`reject` 未关闭不得进入下一阶段或 L3。
- **证据边界**：命令/退出码/数字/截图/失败冻结与测试台账只落 `.local/evidence/p23/**`、`.local/p23-test-ledger.md` 与用户报告；仓库内文档只登记结论与指针；本文件不预写任何通过。

---

## 8. 发布单元、L3 门禁与状态

- **发布单元**：**P22（系统管理 B + 导航 + 库存查询内边距）+ P23（资料与配置组专项整改 + 视觉重构）** 合并为一个候选；**P22 L3 暂缓**（用户 2026-12-17，P22 单独 L3 未执行，已在 P22 文档与 `DECISION_LOG` P22-21 记录）；P23 不单独合并。
- **子批**：Wave 1–4 及测试同步/独立验证/评审/设计审计只做 L0/定向/L1/L2；子批 L2 不等于组级 L3。
- **组级 L3（一次）**：Wave 1–5 完成、18 项复核与整改关闭、独立验证/评审/设计审计通过后，在**含 P22+P23 累计代码/测试 + 全部 P22/P23 closeout docs** 的合并候选 SHA 上执行**一次完整 L3**：完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件**分别执行、分别记录、分别判定**；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；任一失败即 L3 未通过。
- **失败与重跑**：失败立即冻结 trace/error-context/截图/JSON/API 日志到 `.local/evidence/p23/l3/<轮次>/`（或届时约定的合并候选证据目录）并分类 产品/测试/环境/共享状态；缩小到单 spec→单用例→`--repeat-each=5`（`repeat5`/重试通过不覆盖首败）；修复落新提交（新 SHA）后重做**完整** L3；同 SHA 同条件只允许一次常规 L3；默认每批最多 2 次、第 3 次须队长/用户批准并登记；禁止同 SHA 反复全量碰绿。
- **FL 例外**：既有 FL（FL-09/FL-20 等）**不默认继承**；若合并候选仅剩需豁免项，须用户针对该合并候选明确批准；按原始数字记录、不写全绿、FL 保持 OPEN；FL 关闭按 `E2E_FLAKE_LEDGER` 五列标准。L3 通过 ≠ FL 关闭 ≠ 可合并。
- **候选冻结**：closeout docs 必须随候选 SHA 提交；L3 启动后候选冻结；**L3 后不追加提交（含 docs）**；如确需 docs-only 回写须用户事先明确批准并登记（不改代码/测试/迁移）。
- **另行批准**：合并、推送、重建预览、应用迁移（本批无新迁移）均需用户另行明确批准；不自动 merge/push/预览/应用；不启动 B9；不扩其他模块。
- **三个结论分离**：①合并候选 L3 是否通过（SHA/命令/原始数字/主目录分别）；②失败/FL 是否可归因、是否关闭（`E2E_FLAKE_LEDGER`）；③是否可合并（用户批准 + 验收 + 证据边界）。
- **当前状态（2026-12-17 Wave 0，T1）**：P23 规格/验收/决策/批次/治理 §29/相关规格注记/需求记录/Wave 0 报告已交付；**18 项独立复核待 T2/T3/T5/T6R/T8 提交后由 T1 汇总；实现/验证/评审/视觉审计/L3/用户验收均未开始**；P22+P23 合并候选尚未形成；未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push。

---

## 9. 待实现与待确认项（交实现/评审消费）

1. **18 项独立复核**：T2（01/02/05/07/09/14/15）、T3（05/06/07/09/10/11/12/15/17/18）、T5（03/04/13/14/16/18）、T6R（02/08/12/17/18）、T8（13 权限/不变量及交叉复核）在 Wave 0 后按合同提交「成立/部分成立/不成立/不适用 + 证据」；T1 汇总入 `P23_ACCEPTANCE` 台账（不预写）。
2. **K1–K4 字段名/形态**：T2 在 Wave 1 开工前确认并与本文件 §6 对齐；如需增减（如指纹字段名、`ref` 形态）先登记 `DECISION_LOG` 再改；OpenAPI 由实现阶段重生成。
3. **文件边界与共用组件**：`master-data/select.tsx`、`copy.ts`、`components/ui/**` 等共用件由 captain 在派发合同指定单一 owner；T3/T6R/T5 不并行改同一文件；T2 单改契约/API。
4. **第 13 项**：权限/动作零 diff 由 T8 核对；`CATALOG_PAGE_SPEC` §19 的冲突处理与“交接只读=候选证据只读展示”口径由 T8/评审确认；实际写操作只在后续独立验证环境验证。
5. **视觉实现确认**：A/B 为方向；T3/T6R/T5 可在不破坏 §3 原则下按 antd/ProComponents 与真实数据微调；如与报告静态稿有合理偏差，由 T9 审计记录（acceptable deviation，不阻断）并同步 `PAGE_REDESIGN_SPEC` P23 段。
6. **导出标准列**：以服务端既有固定表头为准；若实现发现某页签标准列缺少业务必需项，须先登记决定，不顺手加列/改列。
7. **测试清单**：Wave 1–4 派发合同须列出定向 spec 集与 `impact-map` 处理；新增/改名 spec 先同步 `impact-map`；不新增专门键盘 E2E 的边界沿用 P20/P22 裁决（T7/T9 probe + 手动步骤 + 独立复验）。
8. **超范围需求**：任何需新迁移/新路由/新权限/新库/扩模块/新写链的需求立即停止并报告，先改规格 + 台账并经用户批准后再排期。

---

## 10. 修订记录

- 2026-12-17（T1，Wave 0，requirements，docs-only）：按用户 2026-12-17 委托新建 P23 规格；登记 P22 L3 暂缓与 P22+P23 合并候选一次 L3；范围（基础资料/业务配置/条码目录）、不变量与不做项；18 项整改口径（01–18）；视觉方向（六页签 A、批次抽屉 B、业务配置四块 B、条码查询与管理目录 B）；Wave 0–5 规划与子批 L0/定向/L1/L2；兼容性增量契约 K1–K4（无迁移）；测试/证据/发布单元规则；同步 `P23_ACCEPTANCE`、`DECISION_LOG` P23、`IMPLEMENTATION_PLAN` P23、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §29、`MASTER_DATA_SPEC` §16、`PAGE_REDESIGN_SPEC` P23 段、`MASTER_CONFIG_TEAM_ALIGNMENT` §7、`CATALOG_PAGE_SPEC` §19、`NUMBERING_SPEC` §8。**未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push；未写实现/验收/L3 通过；不启动 B9、不扩其他模块。**

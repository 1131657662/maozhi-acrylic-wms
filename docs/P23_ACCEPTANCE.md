# P23 资料与配置组专项整改与视觉重构 · 验收方案与记录

> **状态（2026-12-18 L3 R3 后，T1 t52，docs-only；L3 R3 未通过/不满足“仅 FL-09 与/或 FL-05”交付口径）**：用户 2026-12-17 委托；**18 项 MC-01…MC-18 全部整改并由独立评审/验证关闭（T8 t18/t22/t26/t28/t33/t34/t37/t41 pass；T2/T3/T5/T6R/T7 复核；残余 Low 见 §2.12/F 项；待用户验收，不写验收通过）**；A-01/S1–S3 纳入并关闭；G-01 10% 同规格偏离（不纳入，既有规格缺口，最终用户报告单列）/G-02/G-03 登记；M-01 多货主映射口径关闭（映射机制不变；新映射/迁移/全量增量/Excel 方案未实现、待用户/设计确认）；**T7 最终 L2：t29 未通过→t35 严格未通过（2 条旧 spec 测试漂移）→T3 t36 修复→t38 定向复验通过→PG-1 修复后 t42 定向 L2 通过（主 6 spec/39 tests 39/39；等效主 136/136、目录 31/31；Web 148/148、API 45/45；dist 164/8,248,634；迁移 122/61/061；40/15/23/7）**；**T9 审计：t30 needs_revision（PG-1）→t43 复评 pass、principle gap=0（PG-1 closed）；AD-1…AD-7/L-1…L-8 登记（L-1 closed；AD-1 F-08 1280=7 vs 目标 9、AD-6 200% 字段/编号 1280 横滚 1088/404、AD-7 dateKey 22px 为残余/可接受偏差，待用户知悉；如坚持另议，不阻断本次 L3）**；**最终代码候选 `6514d95f` + docs `47835497`（HEAD；最终候选 = 当前候选 + 本次 P23 closeout docs，由队长提交后 T7 执行一次完整 P22+P23 L3）**；**L3 未执行、不写 L3 通过；用户验收未做；合并/推送/预览/迁移需用户明确批准；P22 单独 L3 未执行**；**L3 R1（`d0b2622a`）未通过（单测 1163/1163；主 E2E 743/4 failed；目录 31/31；主未短路目录；第 1 次完整 L3）；用户决定：修 p5-3 测试隔离 + 第 2 次完整 L3；批准 P23 的 FL-09 既有 OPEN 例外（不关闭 FL、不写全绿、不继承 P5-3 旧例外）；接受 T9 的 AD-1/AD-6 为可接受偏差/残余；T3 t45 → T8 t46 pass → T1 t47 → 新候选（`d0b2622a` + p5-3 测试修复 + 本次 docs）→ T7 t48 第 2 次完整 L3（R2 未通过/不满足仅 FL-09 口径）；**用户决定（2026-12-18）：重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸；环境/测试时序）、批准第 3 次完整 L3（默认上限已到，登记原因）；新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 3 次完整 L3（仅 FL-09 与/或 FL-05 例外可为失败项、按原始数字交付；其他失败停下；不自动第 4 次）**；**L3 R3（`00806e2e`，t51）未通过/不满足“仅 FL-09 与/或 FL-05”交付口径**（单测 1163/1163；主 744/3 failed [FL-20 70ms + web-lists 30s×2]；目录 29/2 failed [catalog-upload-errors fixture 60s/login 5s]；p5-3 7/7；FL-09/FL-05 本轮未出现；第 3 次 L3；未自动第 4 次）；**用户决定（2026-12-18）：FL-20 保持 OPEN + P23 本次例外；4 条环境/负载超时 P23 例外（不改测试）；批准第 4 次完整 L3（默认上限已到，登记原因）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选，其他产品/新增/确定性/目录失败停下；不自动第 5 次；新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 4 次完整 L3**；L3 未通过、不写 L3/验收/合并通过**；T1 只改 docs 与 `.local`，未改产品/测试/迁移/契约、未跑测试/构建/E2E/L3、未 commit/push。本文件不预写任何通过结论。
> 批次：**P23 发布单元**（资料与配置组专项整改 + 视觉重构；与 P22 组成 P22+P23 合并候选，P23 不单独合并）。
> 基线：P22 候选 `5ba47cda`（master `f3d41f3f` + P22 + P22 closeout docs）；分支 `codex/p23-master-config`；主工作区；迁移 **122 文件 / 61 组 / 最新 061**（本批无新迁移）；计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**；角色仅 `admin` / `operator`。
> 规格：[P23_SPEC.md](P23_SPEC.md)；决策 `DECISION_LOG` P23-1…P23-56；批次 `IMPLEMENTATION_PLAN` P23；治理 `TEAM_TEST_GOVERNANCE` §29。
> 复核输入（只读，不进 Git）：`.local/evidence/p23/t2/audit.md`、`t3/audit.md`、`t5/audit.md`、`t6r/audit.md`、`t7/plan.md`、`t8/wave0-review.md`；T5 探针/截图 `.local/evidence/p23/t5/`；**T9 基线报告 `.local/evidence/p23/t9/baseline.md`，索引/截图 `.local/evidence/p23-baseline/`（170 张/26 场景；`screens/`、`scenes.json`、`screenshots.txt`、`index-*.json`、`fixtures.json`、`README.md`）**。
> 依据：用户 2026-12-17 委托；`.local/evidence/master-config-review/2026-12-16/`（`REPORT.md` §4 的 18 项、`INDEX.md`、`FILES.md`、`VERIFY.md`、`gallery.html`、`prototype.html`、`source/`、图册与 A/B 设计稿）；`.local/evidence/p23-readonly-{gallery,prototype,prototype-owner}-1440.png`。
> 证据边界：本文件只登记验收口径、矩阵、结论与指针。截图、量测、命令/退出码/数字、失败冻结与测试台账只落 `.local/evidence/p23/**` 与 `.local/p23-test-ledger.md`（不进 Git）；设计审计报告 `.local/p23-visual-audit.md` 与 `.local/evidence/p23-visual/**` 不进 Git。**requirements 阶段不预写任何通过结论。**

## 1. 范围与不变量（验收前核对）

- **范围**：①基础资料 `/master-data`（6 页签 + 批次抽屉 + 收送货档案/联系人 + 货主作业设置 + 表单 + 导入导出 + 跨资料搜索 + 质量条）；②业务配置 `/configuration`（业务字典/字段配置/单据编号规则/存量值映射 + 相关表单异常）；③条码目录 `/catalog`（货主/当前版本/查码/搜索/规格分组/轨迹/管理目录/上传候选/差异发布/版本历史/交接/旧全局目录）；④视觉重构（六页签 A、批次抽屉 B、业务配置四块 B、条码查询与管理目录 B）；⑤18 项整改与兼容性契约增量。
- **不变量**：40/15/23/7 不变；无新增/删除路由（含隐藏）、菜单项、权限点、角色；迁移 122/61/最新 061、无新迁移；条码目录只查资料/预填，不写库存/单据/流水/扫码事实/审计；发布整版原子/CAS/门禁/幂等/放弃/重建/旧全局只读语义不变；编号只读、预览不占号、不发 PUT；停用 422 权威；导入只新增不更新；映射只改资料四列、不自动合并/不丢弃、停用目标不可选；权限矩阵不变（含第 13 项交接动作）；界面零货主编码/UUID/内部键/追踪号；不引入新 UI 库/字体/依赖；不改 P22/P21/P20/P12/P11 历史结论。
- **不做项**（与 `P23_SPEC` §1.3 一致）：B9 打印配置；新迁移；新路由/侧栏/权限/角色/写接口；新 UI 库/字体；所见列导出；第 13 项权限/动作变更；批次独立页面；货主编码展示/导出；设计稿像素级返工；缩字号/隐藏字段/放宽阈值；生产/设备/现场验收、PDA/小程序、历史数据迁移；**G-01 同规格偏离 >10% 标黄、G-02 全局交接登记时间、G-03 目录关闭查询语义变更不纳入 P23（只登记）**。
- **Wave 0 新增观察（18 项之外，纳入本批）**：**A-01**（catalog overview `gate.allowed` 在货主停用/目录关闭时未置 false → 页面仍显示“已放行”、写入口未禁；T2 Wave 1 后端 + T5 Wave 4 入口守卫）、**S1**（联系人抽屉写入口未按角色隐藏；T3 Wave 2）、**S2**（列表联系人投影仅默认联系人与质量/导出/搜索不一致；按“默认启用优先，否则最早启用”统一；T2 后端 + T3 UI）、**S3**（列表 total 加载/失败显示“共 0 条”；T3/T6R/T5 适用页）。详见 §2.5。

## 2. 18 项发现复核与整改台账

> 编号 MC-01…MC-18 对应 `REPORT.md` §4 的 01…18。**独立复核**列由合同指定复核人给出「成立/部分成立/不成立/不适用 + 证据（文件:行、复现步骤、测试/截图路径、对照组）」；T1 汇总后 append-only 更新本表与 `DECISION_LOG`。**最终结果**列在 Wave 5 收口时按证据回填（通过/部分/不通过/不适用），当前不预写。

### 2.0 汇总

| 编号 | 标题 | 优先级 | 复核责任人 | 复核结论（2026-12-17 已提交） | 整改状态 | 最终结果 |
|---|---|---|---|---|---|---|
| MC-01 | 缺联系人名单扩大 | P0 | T2 | **成立**（T2：missing-contact 返回全部；并发现汇总/筛选/列表/导出/搜索 5 处“有联系人”口径不一；T3 关联 S2；T8 成立） | 待整改（Wave 1 API + Wave 2 UI/失效/S2） | 待验收 |
| MC-02 | 存量映射初值与计量单位/计数 | P0 | T2 / T6R | **成立**（T2/T6R：初值/停用项/处数文案/1,000 上限复现；T8 成立） | 待整改（Wave 1 契约 K2 + Wave 3 UI） | 待验收 |
| MC-03 | 查码草稿与已提交结果分离 | P0 | T5 | **成立**（T5：改码/清空旧重量在、同码 0 新请求、81 字符截为 80、autoFocus；其他货主 422 已正确；T8 成立） | 待整改（Wave 4） | 待验收 |
| MC-04 | 版本标签与查码结果错配 | P0 | T5 | **成立**（T5：概览 v1/结果 102 仍标 v1、导出发隐藏 `versionId=102`、缓存货主切换残留、刷新失败仍显旧“已放行”；T2 部分成立（后端已有 version/revision/publishedAt，主要 Web）；T8 成立） | 待整改（Wave 4） | 待验收 |
| MC-05 | 分类下拉扩大命中 / 未分类误判 | P0 | T2 / T3 | **成立**（T2：`LIKE`；列表无分类名/软删口径；无模糊依赖可改精确；T3 成立；T8 成立） | 待整改（Wave 1 + Wave 2） | 待验收 |
| MC-06 | 批次新增丢失商品上下文 | P0 | T3 | **成立**（T3；T8 成立） | 待整改（Wave 2） | 待验收 |
| MC-07 | 跨资料搜索与导出条件脱节 | P1 | T2 / T3 | **成立**（T3）；**T2 部分成立**（搜索 `total`/`items` 已分开、缺 `model`/`externalCode`/`ref`；导出缺 owner 可筛选校验；T8 成立） | 待整改（Wave 1 契约 K3 + Wave 2） | 待验收 |
| MC-08 | 字典下拉、搜索和状态切换 | P1 | T6R | **成立**（T6R：loading/失败、切类型未清可见值、前端末位、文案与停用重名冲突、切停用未确认；T8 成立） | 待整改（Wave 3） | 待验收 |
| MC-09 | 摘要、列表与质量条的时间和范围 | P1 | T2 / T3 | **成立**（T3）；**T2 部分成立**（摘要=全档案、列表=启用货主为既定口径；重名仅合计；API 无缓存缺陷、Web 失效键缺口；T8 成立） | 待整改（Wave 1 契约 K4 + Wave 2） | 待验收 |
| MC-10 | 客户与货主操作列遮挡 | P1 | T3 | **成立**（T3 探针+算术；T8 成立；**真实几何待 T9 基线/实施后实测**） | 待整改（Wave 2） | 待验收 |
| MC-11 | 档案导出名称承诺过多 | P1 | T3 | **成立**（T3；T2 成立（后端固定 14 列/全命中/20,000 与审查一致，另发现导出缺 owner 校验）；T8 成立） | 待整改（Wave 2） | 待验收 |
| MC-12 | 配置影响和草稿保护 | P1 | T3 / T6R | **成立**（T3/T6R）；**T2 部分成立**（1,000 硬上限已有；字典/映射无 baseRevision/预览令牌，owner capability 有；T8 成立） | 待整改（Wave 2/3） | 待验收 |
| MC-13 | 交接可见范围与发布确认 | P1 | T5 / T8 | **成立**（T5：两范围未明示、§18.2 与现行动作冲突、发布确认缺信息、候选不改查询语义正确；T8 成立；权限/动作不变已登记）；**A-01 单列** | 待整改（Wave 4；权限不变；A-01 T2+T5） | 待验收 |
| MC-14 | 轨迹版本难辨 | P1 | T2 / T5 | **成立**（T2/T5：trace 缺 `ownerVersionNo`、时间非 ISO、每行同标签/未展示时间/部分格式裸值；T8 成立） | 待整改（Wave 1 K1+K1b + Wave 4） | 待验收 |
| MC-15 | 导入错误行被窄列压成竖排 | P1 | T3 / T2 | **成立**（T3；T2 备注货主模板无编码等；T8 成立） | 待整改（Wave 2） | 待验收 |
| MC-16 | 查码首屏与提示 | P2 | T5 | **成立**（T5：1280 实测 input top 788/bottom 810、卡 bottom 932、搜索顶 948——未达标；概览未展示 `publishedAt`；gate 未核实缺失；422 已正确；**T2 部分成立**（后端已有 `publishedAt`/`ownerVersionNo`、gate 仅三键、422 已保留）；T8 成立） | 待整改（Wave 4 + A-01） | 待验收 |
| MC-17 | 字段和编号 | P2 | T3 / T6R | **成立**（T3/T6R）；**T2 部分成立**（旧六参数已接受、未知参数 422；无“未占用”布尔；后端已可支撑；T8 成立） | 待整改（Wave 2/3；六参数含 `pageSize`） | 待验收 |
| MC-18 | 空、错、权限和键盘 | P2 | T3 / T6R / T5 | **成立（分域）**：T3/T6R 成立；T5 目录子项部分成立（长码截断、抢焦点、错误仍显空表、轨迹关闭焦点落 BODY）；T2 后端不成立（后端已支持读/写 403/空错分离）；T8 成立；**S1–S3 纳入** | 待整改（Wave 2/3/4） | 待验收 |
| **A-01** | 停用/关闭时门禁仍“已放行”、写入口未禁（T5 新增） | P0 | T5（T2 协同） | **成立**（T5 探针：`gate.allowed=true` + reasons 停用/关闭；`read.ts` 只追加 reasons；上传/复制/发布入口未禁；后端仍 422） | 待整改（T2 Wave 1 gate 语义 + T5 Wave 4 入口守卫；权限/动作不变） | 待验收 |
| **S1** | 联系人抽屉写入口未按角色隐藏（T3 新增） | P1 | T3 | **成立**（T3：API 已 admin-only；`ContactDrawer`/`ContactEditor`/`PartyFields` 对 operator 仍显示写按钮） | 待整改（T3 Wave 2；不改 API 权限） | 待验收 |
| **S2** | 列表联系人投影与质量/导出/搜索不一致（T3 新增） | P1 | T3（T2 协同） | **成立**（T3/T2：列表仅“默认且启用”；质量/导出/搜索为“默认或最早启用”；无默认时列表“—”而质量/导出有联系人） | 待整改（统一“默认启用优先，否则最早启用”；T2 Wave 1 后端 + T3 Wave 2；缺联系人=无启用联系人） | 待验收 |
| **S3** | 列表 total 加载/失败显示“共 0 条”（T3 新增） | P1 | T3 / T6R / T5 | **成立**（T3：`data?.total ?? 0` + `showTotal`；错误时空表与错误并存；T6R 确认字典/字段同类） | 待整改（Wave 2/3/4 适用页；四态互斥、不闪 0） | 待验收 |

### 2.1 第一优先级（MC-01…MC-06）

#### MC-01 缺联系人名单扩大

| 字段 | 内容 |
|---|---|
| 审查发现 | 从质量条点击客户/货主“缺联系人”，列表返回全部行。`apps/api/src/features/master-data/insights.ts:42–47` 按单数 `customer`/`owner` 统计；`search-query.ts:80–88` 把目录名复数（`customers`/`owners`）绑定给 `party_type`，`read.ts:61` 与 `export-catalog.ts:275` 共用该筛选；三行样本（有启用联系人/仅停用/从未建立）两组都返回 3 条，摘要应为 2 条（`source/quality-results.txt`）。 |
| 独立复核 | **T2（2026-12-17）：成立**——`missing-contact` 复数目录名绑定 `party_type` 复现返回全部；并发现摘要/列表/导出/搜索 5 处“有联系人”口径不一（`party-projection` 默认-only vs 默认或最早启用）；T3 另见 S2；T8 独立复核同结论（核心事实成立）。报告 `.local/evidence/p23/t2/audit.md` §01、`t3/audit.md` §0、`t8/wave0-review.md` §3。 |
| 根因 | 目录→联系人类型映射缺失（复数目录名直接当作 `party_type`），汇总与列表/导出没有共用同一“存在启用联系人”谓词与关联列（`customer_code`/`owner_ref_code`）。 |
| 整改方案 | 在服务端显式映射 customers→`customer`、owners→`owner` 并沿用各自关联列；把“存在启用联系人”抽象为共享谓词/常量，保证 summary、列表筛选、总数、CSV 导出同源；补结果集测试（三行样本、加入启用联系人后移出、列表/总数/CSV 一致）；联系人写操作后失效汇总/列表（与 MC-09 联动）。 |
| 涉及文件 | `apps/api/src/features/master-data/{search-query.ts,insights.ts,read.ts,export-catalog.ts}`；`apps/api/tests/master-insights.test.ts`（及列表/导出相关测试）；Web 失效键见 MC-09。 |
| 验收标准 | 客户/货主各三行样本：两组列表只返回“仅停用/从未建立”两行，`total` 与列表、CSV 名单一致；加入启用联系人后及时移出名单与质量条；不改变“缺联系人”语义（只有停用也算缺）；无回归。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-02 存量映射初值和计量单位（计数口径）

| 字段 | 内容 |
|---|---|
| 审查发现 | 历史空抽屉看不出有数据时的风险：`legacy-mapping-drawer.tsx` 的 `initialAction` 只要有 `optionId` 就选“映射”，说明却承诺全部保留，已停用项也进入目标；用真实 `options/legacy.ts` 预览函数复现：未手动改动的同名停用项出现 1 个无效目标；一件商品单位与包装颜色两处映射 `totalAffected=2`，但它是非保留动作覆盖行数之和（`appliedRows` 同），不能称“2 个商品”（`source/mapping-results.txt`）。 |
| 独立复核 | **T2/T6R（2026-12-17）：成立**——T2 探针复现停用目标 invalid=1、单商品两列 `totalAffected=2`、值不变 create 仍 `appliedRows=1`、1000/1001 边界（1001 仅泛化 422）、无指纹/令牌；T6R 复核 Web 初值/文案/关闭保护/1,000 前置；T8 同结论。报告 `t2/audit.md` §02、`t6r/audit.md` §2.1、`t8/wave0-review.md` §3。 |
| 根因 | 初始动作仅按 `optionId` 是否存在决定；未检查 `optionActive`；UI 把“覆盖行数”当“商品数”；契约缺去重商品数/新增项数/预览指纹；动作上限 1,000 与 20 行分页脱节，超限在整批提交时才暴露。 |
| 整改方案 | 默认全部保留；仅同名项存在且启用时可初始映射，停用项不可作为目标；无改动禁用应用；预览/结果文案改“涉及 N 处商品资料值”“已处理 N 处资料值”，注明同一商品多列各计 1 处；契约增 `affectedProductCount`、`newOptionCount`、`planFingerprint`，应用请求可选 `expectedFingerprint`（不一致 409 `MASTER_OPTION_PLAN_CHANGED` 要求重看）；改动后清预览、逐行原因、二次确认；1,000 动作提前报告，不静默分批。 |
| 涉及文件 | `packages/contracts/src/master-options.ts`；`apps/api/src/features/master-data/options/legacy.ts`；`apps/web/src/features/master-data/dictionaries/{legacy-mapping-drawer.tsx,copy.ts,queries.ts}`；API/Web 测试；规格 `MASTER_CONFIG_TEAM_ALIGNMENT` §7。 |
| 验收标准 | 初始全保留且应用禁用；一件商品两列 → `totalAffected=2`、`affectedProductCount=1`、`newOptionCount` 正确；停用目标无效/不可选；仅保留禁用；预览后改选/改目标必须重新预览，旧指纹 409；1,001 项显示处理范围并阻断；成功/失败文案与计数一致；不自动合并/不丢弃历史值。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-03 查码草稿和已提交结果分离

| 字段 | 内容 |
|---|---|
| 审查发现 | `catalog/lookup.tsx:25–61` 输入只改 draft，回车才改 barcode，结果按 `query.data` 绘制；改新码未回车时旧重量仍在，连续扫同码只设置相同字符串也未显式重新取数；`directory-search-table.tsx` 的第二个输入自动聚焦（抢焦点）；`maxLength` 静默截断超长扫码串到 80 字符。 |
| 独立复核 | **T5（2026-12-17）：成立**——浏览器探针复现改码/清空 0 请求且旧 300.000 千克仍在、同码再次回车 0 新请求、81 字符被截到 80 无提示、目录搜索抢焦点；其他货主 422 已正确显示（保留不回归）；不同条码 key 隔离未复现互相覆盖；T8 同结论。报告 `t5/audit.md` §2.1/§1.2、`t8/wave0-review.md` §3。 |
| 根因 | 输入草稿与已提交查询未分离，无失效态；查询键只含已提交条码且无显式重取；超长输入依赖 maxLength 静默截断；焦点由目录搜索占用。 |
| 整改方案 | 去掉目录搜索 autoFocus；选定货主且已发布目录可查询后聚焦完整码框（刷新/输入中不反复抢焦点）；改码或清空立即切“输入已变更，请重新查询”并隐藏旧重量/导出，清空回待查；拆分四态（待查/输入已变更/查询中/命中·未命中·失败）；同码提交显式重新查询（`refetch`/请求序号；同码新增请求必须 >0）；失败保留输入并给可重试中文原因，错误态隐藏旧命中；**输入不设静默截断**（允许 >80 后校验，提示“完整码最长 80 位，当前 N 位，未查询”，0 请求、不截断/不归一、保留大小写只去首尾空白，`aria-invalid`/`aria-describedby`）；慢请求乱序不得覆盖新结论（请求身份/版本守卫或取消）；其他货主同码 422 保留（`found:false,otherOwner:true` 与 HTTP 422 都按错误态，不降级为未找到）；回车重试。 |
| 涉及文件 | `apps/web/src/features/catalog/{lookup.tsx,directory-search-table.tsx,directory-search.tsx,query-copy.ts,keys.ts}`；`tests/e2e/catalog-query.spec.ts`；Web 单测。 |
| 验收标准 | 连续同码（新请求>0）、换码、清空、81 字符（保留 81 位+上限提示+0 请求）、慢请求乱序、其他货主同码、回车重试逐项覆盖；旧响应不覆盖新结论；命中→改码→未命中三态正确；300.000 千克格式；不写库存/扫码事实/审计；目录搜索与精确查码各自独立；422 不回归。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-04 版本标签与查码结果可能错配

| 字段 | 内容 |
|---|---|
| 审查发现 | `page.tsx` 刷新按钮只刷新概览，未选货主时也可按；`keys.ts` 精确查询按货主+条码分缓存、搜索按货主+条件分缓存；两个视图展示的 vN 来自概览，结果另有 `version.versionId` 与 `revision`；外部发布后概览与查码响应未必同版；本地发布已有整体失效，仍需覆盖外部发布与手动刷新；未选货主时刷新可用；换货主未清空搜索/页码/轨迹等全部状态。 |
| 独立复核 | **T5（2026-12-17）：成立（更严重）**——mock 概览 v1/101、lookup/search 响应 102/revision 2 时界面仍标 v1、导出请求带隐藏 `versionId=102`；缓存货主切换残留草稿并自动用旧条码查新货主；刷新失败仍显旧“已放行”；T2 部分成立（后端 `version{versionId,revision}`/`publishedAt`/`ownerVersionNo` 已有，主要 Web）；T8 同结论。报告 `t5/audit.md` §2.2、`t2/audit.md` §04、`t8/wave0-review.md` §3。 |
| 根因 | 版本号展示绑定概览而非结果版本；刷新/换货主状态与缓存失效不完整；缺版本一致性校验。 |
| 整改方案 | 未选货主禁用刷新且点击 0 请求；**换货主用 `key={ownerCode}` 重建查码/搜索/规格分组（或等价显式重置全部受控 state）**，清空草稿/已提交码/搜索词/页码/轨迹/候选/上传文件，搜索框改受控；**版本一致性公式**：仅当 `result.version.versionId === overview.current.versionId` **且** `result.version.revision === overview.revision`（`revision` 在 `overview` 顶层，`overview.current` 无 `revision`）且货主一致时关联货主内 vN；不一致显示“目录版本已变化，请重新查询”，停止展示旧重量/旧行重量并禁用/隐藏导出（不得带隐藏旧 `versionId`）；刷新重取概览并失效当前货主活跃查询（lookup/search/spec-summary/trace）；刷新失败不把旧“已放行”当最新；本地发布/放弃/重建/复制后失效相关键；外部发布与手动刷新同样校验；规格分组/轨迹随版本变化失效。 |
| 涉及文件 | `apps/web/src/features/catalog/{page.tsx,overview.tsx,lookup.tsx,directory-search.tsx,directory-search-table.tsx,spec-summary.tsx,barcode-trace-drawer.tsx,manage-panel.tsx,keys.ts,query-copy.ts}`；`tests/e2e/{catalog-query,catalog-versioning}.spec.ts`。 |
| 验收标准 | v1 已发布 300kg、候选 302kg，候选期间仍查到 300kg；候选发布/外部发布后旧结果不得标为新版，先刷新再查；缓存货主/未缓存货主切换均清空全部状态且不以旧条码自动查新货主；未选货主刷新禁用；冲突态有中文提示与可重试路径且导出不可用；刷新失败不显示旧“已放行”。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-05 分类下拉可能扩大命中，已分类可能看起来未分类

| 字段 | 内容 |
|---|---|
| 审查发现 | `product-table.tsx:63–81,155–163` 只读前 200 个分类，查不到名称与无分类都显示“—”；同文件选择单个编码，`search-query.ts:35–46` 却做包含匹配（`LIKE`）；选 A1 同时返回 A10（`source/quality-results.txt`）；分类数超 200、服务失败与真正缺分类混淆；选择器非服务端检索/分页。 |
| 独立复核 | **T2/T3（2026-12-17）：成立**——T2 实查 `categoryCode` 仅 `product-table.tsx` 列表条件使用、`apps/api/tests` 无模糊依赖（精确匹配可低风险实施）；并发现列表无分类名、导出 `loadLookups` 含软删分类口径；T3 探针复现 A1→A10；T8 同结论。报告 `t2/audit.md` §05、`t3/audit.md` §1(05)、`t8/wave0-review.md` §3。 |
| 根因 | 单选值走包含匹配；列表名称依赖前 200 条分类缓存；空编码与未知名称共用“—”；选择器直接消费全量缓存。 |
| 整改方案 | 服务端 `categoryCode` 单选改精确匹配（T2 实查仅列表条件使用该字段、无测试依赖模糊，可低风险实施；他处如需模糊单独登记）；列表按行补充分类名称（可选 `categoryName` 契约增量须先登记）或按已见编码补查（择一最小改动）；选择器改服务端检索与分页；有编码但名称未取到显示“分类待核实”，仅空编码显示“未分类”；停用分类正确显示；导出 `loadLookups` 软删分类口径与列表统一；筛选/列表/导出一致。 |
| 涉及文件 | `apps/api/src/features/master-data/{search-query.ts,read.ts,export-catalog.ts}`；`apps/web/src/features/master-data/{product-table.tsx,use-master-items.ts,select.tsx}`（T3 owner）；API/Web 测试、`master-p11`/`product-batches` E2E。 |
| 验收标准 | 第 201 个分类可见名称；A1 不命中 A10；停用分类显示正确；分类服务失败/读取失败/重试有区分；空编码与未知名称文案不同；导出与筛选一致；不因缓存缺失误判未分类。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-06 批次新增丢失商品上下文

| 字段 | 内容 |
|---|---|
| 审查发现 | 商品行批次原抽屉为单个商品却允许另选货主与商品，空态写“该货主下暂无批次”；`batches/batch-table.tsx:60,228–242` 查列表带 `productId`，启动 `BatchEditor` 新建时未传已有 `initialOwnerCode`、`initialProductId`、`lockParties`；可能选了别的商品保存后当前列表看不到；标题/空态缺上下文；等级“—”易被解释为缺失。 |
| 独立复核 | **T3（2026-12-17）：成立**——批次列表带 `productId`、新建未传 `initialOwnerCode/initialProductId/lockParties`；`document-lines/batch-select.tsx` 已在用这些 props（不得改其语义）；等级 Tooltip 为不可聚焦 span；T8 同结论。报告 `t3/audit.md` §1(06)、`t8/wave0-review.md` §3。 |
| 根因 | 新建批次未继承列表当前商品上下文与锁定参数；空态/标题未表达当前范围；等级随批次记录的说明缺失。 |
| 整改方案 | 新建时复用当前商品上下文（`initialOwnerCode`/`initialProductId`/`lockParties`；复用现有 props，不改 `document-lines/batch-select.tsx` 调用方语义）；商品及所属货主服务端校验，失败可重试、无默认货主；标题/页头显示货主、品名、规格；空态写“该商品暂无批次”并说明范围；等级说明“等级随批次在单据行与桶层记录”；等级列 Tooltip/说明可聚焦（键盘可读）；旧深链无商品提示先选；批量导入保逐行识别；模板仍无等级列。 |
| 涉及文件 | `apps/web/src/features/master-data/{products-view.tsx,batches/batch-table.tsx,batches/batch-editor.tsx,batches/copy.ts}`；`tests/e2e/product-batches.spec.ts`。 |
| 验收标准 | 两个货主同名商品不串；无商品深链提示；关闭回原列表/页码；新建后当前列表可见（不默认货主）；批次模板无等级列；等级说明可见且键盘可读；导入行为与 `document-lines` 调用方不回归。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

### 2.2 第二优先级（MC-07…MC-15）

#### MC-07 跨资料搜索与导出条件脱节

| 字段 | 内容 |
|---|---|
| 审查发现 | `master-global-search.tsx` 选商品或货主回传 name，检索外部编码后仍可能回到宽泛同名集合；`product-table.tsx`/`catalog-table.tsx`/`vehicle-table.tsx` 用 `defaultValue` + 仅 keyword 非空时更新的副作用，页签复用可能残留旧条件；下拉不显示总数/身份；缺稳定定位引用；导出条件需与列表一致。 |
| 独立复核 | **T2/T3（2026-12-17）：成立**（T2 部分成立：搜索 `total`/`items` 已分开、缺 `model`/`externalCode`/`ref`、导出缺 owner 可筛选校验；T3 成立：受控输入/页签残留/导出条件）；T8 同结论。报告 `t2/audit.md` §07、`t3/audit.md` §1(07)、`t8/wave0-review.md` §3。 |
| 根因 | 搜索框非受控 + 副作用条件不完整；搜索命中缺规格/外部编码/稳定引用；下拉只显示部分命中且无总数提示；外部来源更新未同时重置第一页。 |
| 整改方案 | 契约 K3：命中增 `model`/`externalCode`/`ref`（全部可选；`ref` 不展示/不进 DOM/导出/日志/错误提示）；**F-02（P23-26）：车辆无业务编码 → 不返回 `ref`，车辆用现有 `keyword`/`name`（车牌）定位、不得用 vehicle id 冒充；其他为 product_id/编码**；下拉每组“共 N 条，展示前 M 条”，同名补货主/规格/可见外部编码；列表输入改受控 + 显式生效条件；手动切签按规则清理；质量跳转重置无关筛选；外部更新重置第一页；导出仅在草稿生效后按当前条件执行且与列表一致（**后端补导出 owner 可筛选校验**）；不展示内部键/UUID。 |
| 涉及文件 | `packages/contracts/src/master-insights.ts`；`apps/api/src/features/master-data/insights.ts`；`apps/web/src/features/master-data/{master-global-search.tsx,use-master-search.ts,product-table.tsx,catalog-table.tsx,vehicle-table.tsx,query-params.ts,use-master-export.ts}`；E2E `master-b6a`/`master-p11`。 |
| 验收标准 | 同页连续搜索、返回、清空、跨签、同名跨货主、外部编码命中、导出条件一致；每组总数与返回数分开显示；`ref` 仅程序使用且不出现于 DOM/导出/日志；**车辆命中用 keyword/name（车牌）定位、不返回 `ref`/不出现 vehicle id**；同名可区分但零内部键展示；切签不残留旧筛选；列表 422 的筛选导出同样 422。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-08 字典下拉、搜索和状态切换

| 字段 | 内容 |
|---|---|
| 审查发现 | `product-option-select.tsx` 在 `isLoading` 时把占位设成 loadFailed；`dictionary-panel.tsx` 切类型重置 keyword 却未控制输入值，以当前筛选结果最大排序+1 作为默认末位（筛到 KG 后新增可能排到“件”之前）；`copy.ts` 对被引用名称建议停用后重建同名项，而 `options/service.ts` 对同类型停用重名会拒绝；编辑抽屉切为停用再保存未走二次确认。 |
| 独立复核 | **T6R（2026-12-17）：成立**（T2 协助核对 API：后端 `create` 已支持省略 `displayOrder` 按整类末位；停用重名拒绝已存在）；T8 同结论。报告 `t6r/audit.md` §2.2、`t2/audit.md` §08 备注、`t8/wave0-review.md` §3。 |
| 根因 | 加载态与失败态未分开；切类型只清状态未清可见值；默认排序在前端按筛选结果计算；文案与 API 规则不一致；状态切换未走确认。 |
| 整改方案 | 加载显示“正在加载”，失败单独给重试；切类型清空可见关键词与状态；默认排序不传 `displayOrder`，由后端按整类末位（现有逻辑）；文案改“已被引用，可停用后新建其他名称。恢复原名称请重新启用。”并与同类型停用重名拒绝一致；编辑抽屉切停用再保存走二次确认；取消恢复；停用不重写商品原值；旧库 409/重名/使用数>0 保留。 |
| 涉及文件 | `apps/web/src/features/master-data/dictionaries/{product-option-select.tsx,dictionary-panel.tsx,option-editor.tsx,copy.ts,queries.ts,readiness.ts}`；`apps/api/src/features/master-data/options/{service.ts,router.ts}`（如需确认）；E2E `master-p11`/相关选择器。 |
| 验收标准 | 筛选 KG 后新增排整类末位；慢网/失败重试；旧库 409；同类型启用/停用重名拒绝与文案一致；使用数>0 停用保留原值；切类型清空可见筛选；停用二次确认；取消恢复原状态。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-09 摘要、列表与质量条的时间和范围

| 字段 | 内容 |
|---|---|
| 审查发现 | 启用/缺分类/命中数字口径不同（汇总覆盖未删除档案、缺分类含停用、商品默认列表只含启用货主）；联系人增改只失效联系人与资料列表、车辆增改只失效车辆列表，汇总与跨资料搜索各有缓存键，导入后也需检查车辆列表；标签未标“启用数”；质量条未标“全档案”与生成时间；重复名称是客户+货主+仓库同名行数之和，链接只开客户；汇总失败仍可查列表。 |
| 独立复核 | **T2/T3（2026-12-17）：成立**（T2 部分成立：摘要=全档案/列表=启用货主属既定口径；重名仅合计；API 无缓存失效缺陷、Web 失效键缺口；T3 成立：探针复现失效可达性/范围/联系人投影；T8 同结论）。报告 `t2/audit.md` §09、`t3/audit.md` §1(09)、`t8/wave0-review.md` §3。 |
| 根因 | 各视图范围与时间未说明；变更失效键覆盖不全；重复名称无分类拆分；质量条缺“全档案”和生成时间。 |
| 整改方案 | 契约 K4：`duplicateNamesBy`（可选；三项之和=合计；无法核实省略并保留合计）；统一 Web 失效键（联系人/车辆/档案/批次/导入→对应列表+汇总+跨资料搜索，含车辆）；标签明确“启用数”（失败“—”）；质量条标“全档案”与 `generatedAt`；**商品摘要=全档案、列表默认=启用货主只在 UI 标注、不改计数**；重复名称链接可在三类中选目标；保留未获取与真实 0 区别；汇总失败不阻断列表。 |
| 涉及文件 | `packages/contracts/src/master-insights.ts`；`apps/api/src/features/master-data/insights.ts`；`apps/web/src/features/master-data/{use-create-contact.ts,use-update-contact.ts,use-create-vehicle.ts,use-update-vehicle.ts,use-master-import.ts,use-create-master-item.ts,use-update-master-item.ts,queries.ts,keys.ts,quality-bar.tsx,master-tab-label.tsx,page.tsx}`；单测/E2E。 |
| 验收标准 | 新建车辆/补联系人/导入后摘要与搜索更新；仅仓库重名可定位；质量条显示全档案与生成时间；三类拆分之和=合计；汇总失败仍可查列表；未获取与 0 区分；页签数字为启用数；停用货主商品只在全档案计数、默认列表不含。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-10 客户与货主操作列遮挡

| 字段 | 内容 |
|---|---|
| 审查发现 | 历史 1280 表体宽 976，客户列宽合计 1110、货主 1090，超 134/114px；固定操作列起点 1012/932，状态列从 1056/956 开始（状态被遮挡）；保留固定操作需把状态前移；地址需可收缩；改列宽同步 `SCROLL_X`；无操作内容不渲染操作列。 |
| 独立复核 | **T3（2026-12-17）：成立**——探针/算术复现客户/货主 1280 状态被右固定操作列遮挡、列宽合计 1110/1090>976、`SCROLL_X` 不一致；真实渲染几何待 T9 基线与实施后实测；T8 同结论。报告 `t3/audit.md` §1(10)、`t8/wave0-review.md` §3。 |
| 根因 | 列宽合计超出 976 且状态列位于固定操作列之后；`SCROLL_X` 未随列宽同步；操作列无条件渲染。 |
| 整改方案 | 状态前移到名称/编码之后；客户列宽 152/132/80/100/124/178/210（操作 210）、货主 184/80/108/128/236/240（操作 240），均合计 976；地址可收缩并支持聚焦/悬停看全文；`SCROLL_X` 与列宽同步；无内容不渲染该列；其他页签列宽同步核对；勾选/展开不造成整表位移；**首屏密度门槛：商品 1440×960 ≥8 行 / 1280×800 ≥6 行（目标 10/9）；客户/货主 1440/1280 同屏状态+电话+关键操作；无页面横滚；T9 独立复评**。 |
| 涉及文件 | `apps/web/src/features/master-data/catalog-table.tsx`（列定义/`SCROLL_X`/操作列）与列偏好键；`tests/e2e/master-p11.spec.ts`/相关 1280 断言。 |
| 验收标准 | 1440/1280 初始横向位置可见名称、状态、电话与关键操作；操作列不遮挡状态；页面零横滚；勾选/展开无整表位移；长地址可看全文；商品首屏行数 ≥8/≥6（目标 10/9）；客户/货主同屏可见状态+电话+关键操作（T9 复评）。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-11 档案导出名称承诺过多

| 字段 | 内容 |
|---|---|
| 审查发现 | 商品默认显示六列含操作，历史截图“导出当前视图”易被理解为所见列；实际 `query-params.ts` 去分页，`export-catalog.ts:105–146,233–280` 使用固定业务表头（商品 14 列）；需明确“导出筛选结果”和“全部命中，使用标准列”，必要时显示条数与上限；用户已确认不改所见列（C4）。 |
| 独立复核 | **T3/T2（2026-12-17）：成立**——T3 复核文案/范围一致；T2 复核后端固定 14 列/全命中/去分页/20,000 与审查一致，并发现导出缺 owner 可筛选校验（P23 行为修复）；T8 同结论。报告 `t3/audit.md` §1(11)、`t2/audit.md` §11、`t8/wave0-review.md` §3。 |
| 根因 | 按钮/说明文案与导出真实行为（固定标准列、全部命中、去分页）不一致。 |
| 整改方案 | 按钮/说明/成功提示改「导出筛选结果」+“全部命中，使用标准列，上限 20,000 行”；不改为所见列；标准列以服务端固定表头为准（商品 14 列：货主/品名/规格/商品分类/外部编码/包装类型/包装颜色/扎带颜色/单位/最低库存预警(吨)/最高库存预警(吨)/备注/状态/更新时间；其余按现有）；货主无编码；列偏好不影响标准列；上限/422 保留。 |
| 涉及文件 | `apps/web/src/features/master-data/{use-master-export.ts,copy.ts,product-table.tsx,catalog-table.tsx,vehicle-table.tsx}`；`apps/api/src/features/master-data/export-catalog.ts`（列保持）；`docs/MASTER_DATA_SPEC.md` §16；E2E `master-p11`/导出相关。 |
| 验收标准 | 跨页/改列偏好/自定义筛选下导出筛选结果全部命中；20,000/20,001 边界与 422 提示；文案不再承诺所见列；货主无编码；标准列与上限不变。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-12 配置影响和草稿保护

| 字段 | 内容 |
|---|---|
| 审查发现 | 货主作业设置抽屉直接 `onClose`，载入历史可重置当前草稿；字典、存量映射也有直接关闭路径；标题缺货主或类型/当前生效版本，吸底缺本次差异与“保存并生效”；关闭/Esc/遮罩/载入历史未统一修改检测，保存冲突未保留输入；映射 20 行分页而契约最多 1,000 个动作，`plan()` 遍历全部项，超过上限时翻页后整批无提示失败；不得静默分批写。 |
| 独立复核 | **T3/T6R（2026-12-17）：成立**（T2 部分成立：1,000 硬上限已有、字典/映射无 baseRevision/预览令牌、owner capability 有 409）；T3 复核作业设置 `onClose` 直出/载入历史重置；T6R 复核字典/映射/字段抽屉无修改检测、映射 `plan()` 遍历全部项导致 1001 整批失败；T8 同结论。报告 `t3/audit.md` §1(12)、`t6r/audit.md` §2.3、`t2/audit.md` §12、`t8/wave0-review.md` §3。 |
| 根因 | 抽屉关闭路径未接入统一草稿保护；无标题版本/吸底差异；保存冲突未保留输入；映射动作上限与分页脱节且缺提前校验。 |
| 整改方案 | 作业设置抽屉标题带货主与当前生效版本；吸底显示本次差异与“保存并生效”（唯一主操作）；关闭/Esc/遮罩/载入历史统一 dirty 检测与确认，载入历史前先确认；保存带 `baseRevision`（owner capability 已有 409），冲突保留输入并提示；字典/映射/字段同类保护（字典/映射无 baseRevision，用 K2 `planFingerprint`/`expectedFingerprint`，不强行给字典加 CAS）；映射 1,000 动作上限提前检查（早于提交；超限显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`）、`plan()` 不发送无效 `keep` 造成假超限、问题行定位、失败保留草稿；不静默分批；同方案重放幂等与指纹冲突 409 区分；**B 决策（P23-24）：`/api/v1/master/options/legacy/{preview,apply}` 纳入既有 bulk 256KB 请求上限（`JSON_BODY_BYTES.bulk`；T2 `apps/api/src/app.ts` + `bulk-request-limits.test.ts`），合法 1,000 动作可提交、1,001 由服务层 422 `MASTER_OPTION_PLAN_TOO_LARGE`；`totalItems` 仍供 T6R 提前阻断；不改其他接口/限流策略/权限/迁移**。 |
| 涉及文件 | `apps/web/src/features/master-data/owner-capability/{drawer.tsx,model.ts,keys.ts,use-owner-capability.ts,sections.tsx,copy.ts}`；`dictionaries/{dictionary-panel.tsx,option-editor.tsx,legacy-mapping-drawer.tsx}`；`custom-fields/custom-field-editor.tsx`；`components/form-protection/*`；E2E `p5-3-owner-capability-catalog`/`master-p11`。 |
| 验收标准 | 21 项跨页出错可跳至问题行；1,001 项显示处理范围并阻断（显式错误）；**HTTP 合法 1,000 动作可提交（bulk 256KB 路径，非 413）；1,001 返回 422 `MASTER_OPTION_PLAN_TOO_LARGE`（非 ZodError/500）；`bulk-request-limits.test.ts` 覆盖两个路径/两前缀；不改其他接口/限流策略**；关闭/Esc/遮罩/载入历史均确认或保留草稿；冲突保留输入；取消不写入；保存后版本/差异更新；同方案重跑幂等且不被 409 误伤。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-13 交接可见范围与发布确认

| 字段 | 内容 |
|---|---|
| 审查发现 | 历史管理抽屉为长滚动流；`manage-panel.tsx` 将全局 `HandoffPanel` 放在指定货主下，`handoff-keys.ts` 读全局记录，候选证据另按版本读；`CATALOG_PAGE_SPEC` §18.2 写交接只读，而 `MULTI_USER_SPEC` 矩阵与现行代码保留 Web 交接动作（确认交接、客户端归属、补充原单商品行）；发布确认缺货主、原版与目标版、增减与变更；候选不应改变当前查询。**用户 2026-12-17 决定：不改现有交接权限/动作，只明示范围，冲突只登记决定。** |
| 独立复核 | **T5/T8（2026-12-17）：成立**——T5 源码/探针确认两范围未明示、§18.2“交接只读”与现行 confirm/clients/bind 动作并存、发布确认缺货主/原版/目标版/增减、候选不改当前查询语义正确但缺显式验收；**A-01 单列**；T8 复核：权限/动作不变已登记（W0-01），权限/动作零 diff 留送核对。报告 `t5/audit.md` §2.3、`t8/wave0-review.md` §9.1/§9.2。 |
| 根因 | 全局交接与货主候选证据视觉上混在一个长流；规格“只读”表述与现行 Web 交接动作并存但未界定；发布确认信息不足。 |
| 整改方案 | 保留现有交接权限/动作（不改 API/门禁/权限）；管理目录 B 固定章节 + 明示两范围（「本货主候选交接证据（基准版本，只读展示）」/「全局设备交接（不按货主隔离，含现有动作）」）；发布确认显示货主/原版/目标版/增减与变更（**原版 vN 用现有只读 `GET /catalog/versions/:id`，不新增契约字段；无 `againstLabel` 不显示 `baseVersionId` 等内部 ID；基准变化时提示“基准版本已变化，需重建候选”并禁用发布，服务端 CAS 最终权威；空候选保留空目录确认**）；候选期间仍查当前版；**A-01**：T2 Wave 1 修 `gate.allowed`，T5 Wave 4 入口守卫（`ownerActive && ownerCatalogEnabled && gate.allowed`；`abandon` 保留现有路由语义；不改权限/动作）；`CATALOG_PAGE_SPEC` §19 登记：§18.2“交接只读”指候选证据只读展示，不覆盖既有 Web 交接动作；实际写操作在后续独立验证环境验证。 |
| 涉及文件 | `apps/web/src/features/catalog/{manage-panel.tsx,handoff-panel.tsx,handoff-detail.tsx,handoff-bind.tsx,handoff-clients.tsx,candidate-evidence.tsx,candidate-publish.tsx,candidate.tsx,page-copy.ts,candidate-copy.ts}`；`apps/api/src/features/catalog/read.ts`（A-01）；`docs/CATALOG_PAGE_SPEC.md` §19；E2E `catalog-versioning`/`catalog-handoff`/`catalog-ui-states`/`p5-3-owner-capability-catalog`。 |
| 验收标准 | 两角色、两个货主都有/无 v1、未收齐、无记录、禁止发布（含 A-01）、重复上传、放弃、显式重建场景；范围标签可见；发布确认信息齐全且无内部 ID；权限/动作行为零变化（diff 核对）；候选期间查当前版；基准变化提示且不能误发。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-14 轨迹版本难辨

| 字段 | 内容 |
|---|---|
| 审查发现 | `barcode-trace-drawer.tsx` 在货主模式首末与每行都用“该货主目录版本”，多行无法按版本区分；需露出上传/发布时间，已放弃/待发布/已发布中文标签；若显示 vN 需货主内版本号，禁止用全局自增编号替代；差异页/交接页重量与时间格式不统一（`sourceSpec`、`formatCatalogWeight`、`listTime`）。 |
| 独立复核 | **T2/T5（2026-12-17）：成立**——T2 探针：trace 3 版无 `ownerVersionNo`、时间返回库内 UTC 原文（直接 `listTime` 差 8 小时）；T5 复现抽屉三行/首末均为“该货主目录版本”、未展示上传/发布时间、差异/交接/版本历史格式裸值；T8 同结论。报告 `t2/audit.md` §14、`t5/audit.md` §2.4、`t8/wave0-review.md` §3。 |
| 根因 | 轨迹响应缺货主内版本号；抽屉对每行复用同一标签；重量/时间未统一走既有格式化。 |
| 整改方案 | 契约 K1：`versions[]` 增 `ownerVersionNo: number \| null`（`catalog_versions.owner_version_no`；legacy/未知 null）；**K1b：trace 的 `createdAt`/`publishedAt` 后端转 ISO 8601（UTC），Web 走 `listTime`（版本历史/详情同口径）**；同一货主内首次/最近按 `ownerVersionNo` 升序（缺失按 `versionId` 兜底；legacy 原语义），首末标签用行内 `ownerVersionNo`；轨迹每行显示上传/发布时间、中文状态（已发布/待发布/已放弃）与版本号，缺失显示“版本号待核实”，待发布/已放弃不显示伪造发布时间；差异/交接重量用既有千克格式化，时间走 `listTime`（`handoffSummary` 无登记时间字段：不伪造，只格式化 `lastSeen`/`confirmedAt`/候选证据 `createdAt`）；默认首末与每行可区分。 |
| 涉及文件 | `packages/contracts/src/catalog-query.ts`；`apps/api/src/features/catalog/{query.ts,repository.ts}`；`apps/web/src/features/catalog/{barcode-trace-drawer.tsx,query-display.ts,diff-preview.tsx,handoff-detail.tsx,handoff-clients.tsx,version-history.tsx}`；API/Web 测试。 |
| 验收标准 | 同一条码三版（v1/v2/v3 或待核实）、更重/更轻、未发布、同号不同货主；300000 克显示 300.000 千克；时间走 `listTime` 且不再差 8 小时；legacy 语义保持；不使用全局自增号；不误写“已发布”；首末与每行可区分。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-15 导入错误行被窄列压成竖排

| 字段 | 内容 |
|---|---|
| 审查发现 | 批次导入和商品导入中，批次多出商品处理列，固定声明宽度已达 928px，原因列剩余很少；预览完成后选文件区未折叠；行号/结论/原因优先，需保留原文件行号与错误行导出；原因需建议最小 240 或允许表内滚动/合并商品名称与规格；需明示“只导入 1 行，另有 2 行错误未导入”，已有档案跳过单列；确认继续二次核对，全部错误禁确认；货主导入预览与错误 CSV 不应套通用编码列。 |
| 独立复核 | **T3/T2（2026-12-17）：成立**——T3 复核导入表固定宽占用/原因列/未折叠/摘要混同/货主编码列；T2 备注后端货主模板无编码列、批次模板无等级列等；T8 同结论。报告 `t3/audit.md` §1(15)、`t2/audit.md` §15、`t8/wave0-review.md` §3。 |
| 根因 | 导入预览表固定声明宽度过大，原因列被挤压；选文件区占位；错误与跳过摘要未分开；货主沿用了通用编码列。 |
| 整改方案 | 预览完成后折叠选文件区；行号/结论/原因优先；原因列最小宽 240 或允许表内滚动/合并商品名称与规格；保留原文件行号与错误行 CSV；明示“只导入 1 行，另有 2 行错误未导入”，跳过单列；确认继续二次核对，全部错误禁确认；确认中断保留预览；货主导入预览/错误 CSV 不套编码列。 |
| 涉及文件 | `apps/web/src/features/master-data/import/{import-drawer.tsx,rows-table.tsx,copy.ts,error-row-csv.ts}`；`apps/api/src/features/master-data/import/*`（货主列/错误清单必要处）；`tests/e2e/master-import.spec.ts`。 |
| 验收标准 | 1 可导入+2 错误、2 可导入+1 错误、全部错误禁确认、确认中断保留预览、货主导入无编码列；原因列在 1440/1280 不竖排；错误 CSV 可读；`valid+error+skipped=total` 保持。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

### 2.3 第三优先级（MC-16…MC-18）

#### MC-16 查码首屏与提示

| 字段 | 内容 |
|---|---|
| 审查发现 | 1280 原始整页两块蓝色说明各约 96px；查码框 y≈783–815，未找到提示中心 y≈881，列表结果 y≈1141；需合并说明并保留“不记录扫码、不扣库存、目录移出不代表出库”；发布检查与查码有效性分开；概览补 `current.publishedAt`（只读创建时间不替代发布）；gate 未取到时显示“尚未核实”，无版本/已发布零条/关闭/停用/失败各有原因；保留其他货主条码 422 提示，不吞为未命中。 |
| 独立复核 | **T5（2026-12-17）：成立**——1280×800 实测输入框 top 788/bottom 810、查码卡 bottom 932、搜索卡 top 948（基线未达标）；概览未展示 `publishedAt`；gate 未取到无“尚未核实”；刷新失败仍显旧“已放行”；其他货主 422 已正确；T2 部分成立（后端已有 `publishedAt`/`ownerVersionNo`、gate 仅三键、422 已保留）；T8 同结论。报告 `t5/audit.md` §2.5/§1.2、`t2/audit.md` §16、`t8/wave0-review.md` §3。 |
| 根因 | 两段说明占位过大；概览未显示发布时间；gate 读取态与结论未区分；失败/未发布/其他货主提示未分离。 |
| 整改方案 | 合并说明为一条；发布检查与查码有效性分开（标签“允许发布新版本 / 暂不能发布 / 尚未核实”）；**概览展示 `current.publishedAt`（后端/契约已提供，前端补展示；缺失“发布时间待核实”，不替代为创建时间）**；gate 未取到/刷新失败显示“尚未核实”+重试，不显示旧“已放行”；区分无版本/已发布零条/关闭/停用/失败/阻断；保留其他货主 422 提示（已正确，不回归）；已选货主完整码框与结果在 1280×800 首屏内（T5 基线 input top 788/bottom 810、卡 bottom 932、搜索 top 948 未达标；记录 y/底边）；未选货主不查询；A-01 停用/关闭时标签与入口一致。 |
| 涉及文件 | `apps/web/src/features/catalog/{page.tsx,lookup.tsx,overview.tsx,query-copy.ts,page-copy.ts,spec-summary.tsx}`；`apps/api/src/features/catalog/read.ts`（A-01）；`tests/e2e/catalog-query.spec.ts`/`catalog-ui-states.spec.ts`。 |
| 验收标准 | 首次未选不查；已选后完整码框与结果首屏可见（1280×800 记录 y/底边，实测达标）；阻断发布仍可区分当前版查码结果；未核实/零条/关闭/停用/失败各有中文；422 保留；刷新失败不显示旧“已放行”；不缩字号/不隐藏功能。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-17 字段和编号

| 字段 | 内容 |
|---|---|
| 审查发现 | 旧字段地址会保留六个参数，但 `custom-field-table.tsx:45–54` 以本地空查询初始化；应校验并消费白名单，清空时清 URL，明确非法页码回退；原字段表 13 列空态不能证明长行可读；应把标签与键、格式与精度、三种规则分组，更新时间看详情，0 位与未设置分开；编号说明去掉内部批号 B10，用“盘点单独立编号”，刷新失败保留上次有效值和日期，区分未占用与不可预览。 |
| 独立复核 | **T3/T6R（2026-12-17）：成立**（T2 部分成立：旧六参数被接受、未知参数 422、编号 3 类/只读/`preview`/`previewError`、无“未占用”布尔；T3 复核旧链接重定向/字段入口；T6R 复核 13 列宽/URL 未消费/0 位与未设置/编号 B10/刷新失败）；T8 同结论。报告 `t3/audit.md` §1(17)、`t6r/audit.md` §2.4、`t2/audit.md` §17、`t8/wave0-review.md` §3。 |
| 根因 | 字段表未读取 URL；列信息分散；编号复制含内部批号；刷新失败/未占用/不可预览语义未分开。 |
| 整改方案 | 字段配置：URL 白名单**六参数（`objectType`/`dataType`/`status`/`keyword`/`page`/`pageSize`）**校验并消费，清空筛选清 URL，非法页码明确回退（后端已接受旧六参数、未知参数 422）；标签与键、格式与精度、业务规则分组；更新时间进详情；0 位与未设置分开（数据层 0 vs null）。编号：去掉 B10 文案，改“盘点单独立编号”；刷新失败保留上次成功响应的规则与业务日期 `dateKey` 并就地提示（不新增 `updatedAt`/迁移）；区分“未占用”（`preview` 非空）与“不可预览”（`previewError`）；规则/预览由服务端提供，不猜号、不发 PUT。 |
| 涉及文件 | `apps/web/src/features/master-data/custom-fields/{custom-field-table.tsx,custom-field-editor.tsx,copy.ts}`；`apps/web/src/features/configuration/numbering-rules.tsx`、`copy.ts`；`apps/web/src/features/document-numbering/{copy.ts,queries.ts}`；E2E `custom-fields`/`master-p11`/`numbering`。 |
| 验收标准 | 带过滤旧链接（六参数）正确回填并消费；清空清 URL；非法页码回退；40 字符键/长枚举可读；0 位与未设置区分；跨日与刷新失败保留上次成功规则+`dateKey`；文案无 B10；无保存/编辑入口、无 PUT。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

#### MC-18 空、错、权限和键盘

| 字段 | 内容 |
|---|---|
| 审查发现 | 字典和字段列表的空态引导无新增权限的仓管员点击新增；错误时空列表也可能重复给“暂无”；仅请求成功且无条件时显示首次使用引导，有筛选提供清除，失败显示重试，仓管员给只读说明；质量条固定高 32 同时允许换行，改 `min-height`；长名称允许键盘查看；保留选择器方向键/F2/分页/底部动作；关闭后恢复触发点；行操作按钮可访问名称带业务名称；验收 200% 文本缩放、键盘连续切换、长中文、加载和失败不闪 0、弹层取消不丢草稿。 |
| 独立复核 | **T3/T6R/T5（2026-12-17）：成立（分域）**——T3：空态引导越权、失败仍显空/暂无、加载 total 假 0、可访问名/回焦（S1/S2/S3）；T6R：字典/字段空态与总加载假 0、长名 ellipsis、行操作无业务名；T5：目录子项部分成立（81 字符/长码、抢焦点、错误仍显空表“没有匹配的条码”、轨迹关闭后 `activeElement=BODY`）；T2 后端不成立（后端已支持读/写 403/空错分离）；T8 同结论。报告 `t3/audit.md` §1(18)、`t6r/audit.md` §2.5、`t5/audit.md` §2.6、`t2/audit.md` §18、`t8/wave0-review.md` §3。 |
| 根因 | 空态未区分权限/筛选/失败；加载/失败/空态并存；质量条固定高度；长名称不可键盘读取；行操作无障碍名缺业务名；浮层关闭未回焦。 |
| 整改方案 | 四态互斥（加载/失败/空/有数据）；仅成功且无筛选显示首次使用引导；有筛选提供清除；失败显示重试；operator 只读说明不引导新增；**S1 联系人抽屉/编辑器按角色隐藏写入口（API 已 admin-only；不改权限）**；**S2 列表联系人列统一“默认启用优先，否则最早启用”，缺联系人=无启用联系人**；**S3 `total` 加载/失败不显示“共 0 条”假 0**；质量条 `min-height`；长名称/长值可聚焦/键盘查看；保留选择器方向键/F2/分页/底部动作；**关闭轨迹/管理目录/弹层回触发点**；行操作可访问名称含业务名（如“编辑 合成货主”）；200% 缩放（P23 范围）、键盘连续切换、长中文、取消不丢草稿。 |
| 涉及文件 | `apps/web/src/features/master-data/{catalog-table.tsx,product-table.tsx,vehicle-table.tsx,quality-bar.tsx,copy.ts,contact-drawer.tsx,contact-editor.tsx,party-fields.tsx}`、`custom-fields/custom-field-table.tsx`、`dictionaries/dictionary-panel.tsx`、`components/ui/*`、`select.tsx`、相关表单；`apps/api/src/features/master-data/party-projection.ts`（S2）；E2E/单测。 |
| 验收标准 | 加载/失败/空/有筛选四态互斥；operator 无新增引导且无联系人写入口（S1）；列表联系人列与质量/导出/搜索一致（S2）；加载/失败不显示“共 0 条”（S3）；质量条换行不破版；可访问名称含业务名；键盘可达与回焦；200% 缩放可用；弹层取消不丢草稿。 |
| 最终结果 | **已整改并关闭**（独立评审/验证通过；T8 复核 pass；T7 L2 通过；T9 审计对齐；详见 §2.12）；残余 Low/待用户项见 §2.12/F 项；**待用户验收（不写验收通过）** |

### 2.4 复核规则

- 复核人必须独立于该项实现者；结论四选一：**成立**（问题真实存在，按整改方案处理）、**部分成立**（列明成立范围与不成立部分及理由）、**不成立**（代码/行为/测试证据证明不存在，给出证据与复现）、**不适用**（超出本批边界、已被 P22/规格覆盖或属于设计意图，说明依据与遗留）。
- 证据需具体：文件:行号、复现步骤、测试/截图路径、对照组；不以“看起来/应该”代替。复核结论只说明问题是否成立，不等于实现/验收通过。
- **复核完成情况（2026-12-17，T1 汇总）**：T2（`t2/audit.md`）、T3（`t3/audit.md`）、T5（`t5/audit.md`）、T6R（`t6r/audit.md`）、T7（`t7/plan.md`）、T8（`t8/wave0-review.md`）均已提交；18 项核心事实均成立（无“不成立/不适用”漏项）；T2 对 MC-07/09/12/16/17 判“部分成立”（后端部分已具备/缺陷在 Web），T5 对 MC-18 判“部分成立（目录子项）”，T2 对 MC-18 判“后端不成立”，其余成立。复核结论不改变各 MC“最终结果=待验收”。
- T1 在收到复核后 append-only 更新本节各表与 `DECISION_LOG`（P23-15…P23-22）；后续 Wave 的实现/验证/验收结果同样按“只增不改结论”回写。

### 2.5 复核新增观察与既有规格缺口（18 项之外，2026-12-17 队长决定）

| 编号 | 来源/关联 | 复核结论 | 根因 | 整改方案 | 涉及文件 | 验收标准 | 最终结果 |
|---|---|---|---|---|---|---|---|
| **A-01** | T5 新增；关联 MC-13/MC-16 | **成立**：`catalog/read.ts` 的 `overview()` 在 owner 停用/目录关闭时只向 `gate.reasons` 追加原因，未把 `gate.allowed` 置 false；页面按 `gate.allowed` 显示“已放行”，上传/复制入口未按 `ownerActive`/`catalogEnabled` 禁用，后端随后 422（T5 `probe-gate.json`） | 门禁结论与 owner 可写前置被拆成“原因”与“allowed”两处；页面直接使用 `gate.allowed` | **T2 Wave 1**：`overview()` 计算 `gate.allowed = gate.allowed && owner.active && effective.catalog.enabled`（或等价；不改拒绝码/行为/权限/契约；补 API 测试 owner 停用/目录关闭）；**T5 Wave 4**：概览标签与上传/复制/发布入口按 `ownerActive && ownerCatalogEnabled && gate.allowed` 守卫并说明；`abandon` 保留现有路由语义；不改权限/动作/迁移 | `apps/api/src/features/catalog/read.ts`；`apps/web/src/features/catalog/{overview.tsx,manage-panel.tsx,upload.tsx,legacy-panel.tsx,candidate-publish.tsx,page.tsx}`；API/E2E `catalog-versioning`/`catalog-ui-states`/`p5-3-owner-capability-catalog` | owner 停用/目录关闭/门禁阻断时概览不再出现“已放行”；上传/复制/发布入口按原因禁用/提示；后端 422 仍最终权威；权限/接口零 diff（除 T2 gate 语义） | **已关闭**（overview `gate.allowed`；T5 三入口守卫；T8 t26 pass；A-01 未放宽；待用户验收） |
| **S1** | T3 新增；并入 MC-18（权限/可访问性） | **成立**：API 写联系人/车辆/资料均 admin-only，但 `ContactDrawer`/`ContactEditor` 及由单据表单 `PartyFields` 打开的收送货档案抽屉对 operator 也显示新增/编辑/停用/默认按钮，点击才 403 | 前端写入口未按角色隐藏；“点击才 403”不可接受 | **T3 Wave 2**：按角色隐藏/只读（operator 不显示写按钮、显示只读说明）；**不改 API 权限/角色/权限点** | `apps/web/src/features/master-data/{contact-drawer.tsx,contact-editor.tsx,party-fields.tsx,copy.ts}`；E2E | operator 无联系人写入口、无点击 403；admin 行为不变；API 权限不变 | **已关闭**（联系人写入口按角色；T8 t22 pass；待用户验收） |
| **S2** | T3 新增；关联 MC-01/MC-09 | **成立**：列表只投影“默认且启用联系人”（`party-projection.ts`），质量计数与列表/导出/搜索用“默认或最早启用”；无默认联系人时列表“—”、质量条/导出有联系人 | 两处“有联系人”投影口径不同 | **统一为默认启用优先，否则最早启用；缺联系人=无启用联系人**；T2 Wave 1 修后端投影（如需），T3 Wave 2 消费（列表联系人列与质量/导出/搜索一致）；A 方案“待补充”不得仅凭 `contact == null` 判定；不改权限 | `apps/api/src/features/master-data/party-projection.ts`；`apps/web/src/features/master-data/{catalog-table.tsx,product-table.tsx,quality-bar.tsx}`；API/Web 测试 | 列表联系人列与质量条/导出/搜索一致；1 个启用非默认联系人时列表有名字且质量条不计缺；仅有停用/从未建立仍算缺 | **已关闭**（默认启用优先，否则最早启用；缺联系人=无启用联系人；T8 t18 pass；待用户验收） |
| **S3** | T3 新增；并入 MC-18（不闪 0） | **成立**：商品/分类/仓库/客户/货主/批次等列表 `total: data?.total ?? 0` + `showTotal`，首屏加载/失败显示“共 0 条”；错误时表格空态与 `RequestError` 并存；T6R 确认字典/字段同类 | 加载/失败/空/有数据未互斥，`?? 0` 兜底 | **T3（基础资料列表）、T6R（字典/字段）、T5（目录适用处）**：加载/失败态不显示假 0/空态；四态互斥；错误时不同时出现空表文案 | `apps/web/src/features/master-data/{product-table.tsx,catalog-table.tsx,vehicle-table.tsx,batches/batch-table.tsx}`、`custom-fields/custom-field-table.tsx`、`dictionaries/dictionary-panel.tsx`、catalog 对应组件；E2E/单测 | 加载/失败/空/有数据互斥；加载/失败不闪“共 0 条”；错误时不同时出现空表文案 | **已关闭**（加载/失败不闪 0；T8 t22/t28 pass；待用户验收） |

**既有规格缺口/后续项（不纳入 P23，不写已解决）**

| 编号 | 缺口 | 处置 |
|---|---|---|
| **G-01** | 同规格重量偏离均值 >10% 标黄（`CATALOG_PAGE_SPEC` §4/§13/§18.1；当前 API/契约/搜索表/规格分组均无实现） | **不纳入 P23**：比较基数（均值/中位数）、精度、适用范围未定义，不属 18 项，且需超出 K1–K4 的契约增量；登记为既有规格缺口与后续项（`DECISION_LOG` P23-17）；不得作为上传拒绝条件；不写“已解决”；**最终用户报告须单列这一已登记缺口（不作为 18 项/本批验收通过；不静默忽略；队长 2026-12-17 确认）** |
| **G-02** | 全局交接“交接登记时间”（`CATALOG_PAGE_SPEC` §9 表列；`handoffSummary` 无 `createdAt`） | **不纳入 P23**：不新增字段、不伪造、不用确认时间冒充；本批只格式化现有 `lastSeen`/`confirmedAt`/候选证据 `createdAt`；登记为既有缺口与后续项（P23-18） |
| **G-03** | 目录关闭/停用后查询 422（`P5_3_SPEC` §4.6）与 A-01 页面仍可操作的现状差异 | **不改语义**：保留既有查询 422 与只读回放边界；P23 只修发布门禁/入口显示，不改查询权限/错误码；作为现状注记（P23-18） |

### 2.6 多货主条码→商品映射口径（用户 2026-12-17 关切；非缺陷/口径确认；T5 Wave 4 文案/标注/回归；T2 不改映射机制；无迁移/契约）

> 用户 2026-12-17：“多货主模式不能按 `003A0001598→商品编码 003`，太死了，货主是多样性的”。队长核对当前代码：新导入上传**不解析条码前缀**；`productId` 只来自货主作业设置配置的“商品编码列”值（`owner_capability.catalog.columns.productCode` 列位置），按同货主商品 `external_code` 匹配；无商品编码列/未匹配=未映射（允许，仅参考重量；不自动建商品/批次）；`legacy_product_code` 仅旧全局历史（legacy 行 `product_id`/`source_product_code` 为空），不用于新映射。**当前映射机制已符合，本批不改机制（T2 无需改）；只补口径/文案/旧全局标注与回归（T5 Wave 4）。** 详见 `P23_SPEC` §5.5、`DECISION_LOG` P23-23、`CATALOG_PAGE_SPEC` §19.6。

| 字段 | 内容 |
|---|---|
| 编号 | **M-01**（多货主条码→商品映射口径；新增观察/口径确认，非缺陷） |
| 复核结论 | 用户关切 + 队长核对当前代码确认：不按条码前缀/位置推断商品；归属仅按货主配置“商品编码列”值→同货主 `external_code`；同码可跨货主映射不同商品；无编码列/未匹配=未映射（仅参考重量，不猜 `003`）；legacy 只读、不用于新上传/当前归属；当前映射机制已符合（`parse-line.ts` 只取 `columns.productCode` 位置值；`upload.ts` 按同货主 `external_code` 映射并拒绝跨货主商品；`legacy.ts` 复制候选 `productId`/`sourceProductCode` 为空）。T5 复核补充：无前缀解析、无旧全局继承。 |
| 根因/风险 | 用户担心系统“按条码前缀拆商品编码”；实际机制按货主可配置列映射，但文案/旧全局标注/回归未明示，易被误解为固定前缀规则；未来若需货主级别名/映射表或按货主解析规则属新增需求。 |
| 整改方案 | 不改映射机制/权限/迁移/契约（T2 无需改）；**T5 Wave 4**：目录上传/上传预览/候选差异/查码/搜索/管理目录/旧全局目录文案与标注明示“不按条码前缀推断商品；未映射仅参考重量/预填；旧全局只读、不用于新上传/当前归属”；补回归（同码两货主映射不同、前缀 `003` 不自动命中、缺商品编码列不映射、legacy 只读/复制不继承）；未来货主级别名/映射表或按货主解析规则先登记决策另批。 |
| 涉及文件 | `apps/web/src/features/catalog/{upload.tsx,upload-errors.tsx,candidate.tsx,diff-preview.tsx,lookup.tsx,directory-search.tsx,directory-search-table.tsx,manage-panel.tsx,legacy-panel.tsx,page-copy.ts,query-copy.ts,candidate-copy.ts,export-copy.ts}`；`docs/P23_SPEC.md` §5.5；`docs/CATALOG_PAGE_SPEC.md` §19.6；T5 回归测试（`tests/e2e/catalog-*`/`p5-3-owner-capability-catalog` 及 T5 计划中新增 spec；impact-map 由 T7 唯一登记） |
| 验收标准 | ①同一完整码在两个货主各自映射到不同商品（互不覆盖，查码/搜索/发布互不影响）；②`003A0001598` 不因前缀 `003` 自动命中/归属（无商品编码列时未映射；有编码列时只有该列值匹配才映射）；③缺商品编码列→全部未映射，只显示参考重量/预填，不猜 `003`；④legacy 只读、不用于新上传/当前归属，复制为货主候选不继承旧全局归属（`product_id`/`source_product_code` 为空）；⑤文案/旧全局标注可见；⑥不改映射机制/权限/迁移/契约；不自动建商品/批次；跨货主商品整版拒绝保持 |
| 最终结果 | **已关闭**（T8 t26 pass；见 §2.12）；映射机制不变；新映射/迁移/全量增量/Excel 未实现、待用户/设计确认；**待用户验收（不写验收通过）** |

### 2.7 Wave 1 T8 评审（t11，needs_revision）登记与处置（2026-12-17；`DECISION_LOG` P23-26）

> 输入：T8 `.local/evidence/p23/t8/review-t2-wave1.md`（评审基线 `1edf30a6` + T2 工作区 diff；T2 报告 `.local/evidence/p23/t2/wave1.md`）。范围/不变量干净、OpenAPI 299/299·344/344、01/05/07/09/11/12/14/A-01 主要行为通过；**verdict=needs_revision**。以下登记处置，不写实现/验收通过；T2 修复后由 T8 t18 复核。

| ID | 级别 | 发现（摘要） | 处置/落点 | 状态 |
|---|---|---|---|---|
| **F-01** | High | `catalogVersionSchema.createdAt/publishedAt` 收紧 `z.iso.datetime()` 后，**旧格式持久化的幂等命令结果**（`idempotent_commands.result_json` 的 `catalog.upload` / `catalog.copy_legacy`）无法解析 → `GET /catalog/uploads/:id` 与旧幂等键重放 500 | **T2 t17 已修**：`apps/api/src/features/catalog/read.ts` 内联并导出 `normalizePersistedCatalogResultVersionTimes` / `persistedCatalogUploadResultSchema` / `persistedCatalogCopyResultSchema`（未新建文件）；仅把 `result.version.createdAt/publishedAt` 中库内 UTC 文本（`YYYY-MM-DD HH:MM:SS[.mmm]`）用 `isoDate` 归一，ISO 原样透传，其他字段不触碰；**新契约仍 `z.iso.datetime()`/date-time（未放宽）**；接入 `GET /catalog/uploads/:id`（`read.ts` `uploadResult`）、`catalog.upload` 幂等重放（`upload.ts`）、`catalog.copy_legacy` 幂等重放（`legacy.ts`）；旧行只读归一、**不改写/无迁移**；新增 `catalog-http.test.ts` P23-19 K1b 兼容用例（真实上传/复制→改旧格式 `result_json`→GET 200+ISO、同幂等键重放 upload/copy 200+时间 ISO、版本/条目行数不变）；`catalog-http.log` 2/2 pass、`EXIT_CODE=0`；旧库 055 轨迹/057 映射 409 定向通过。**T8 t18 复核；T1 台账保留 F-01 未关闭** | T2 t17 已修；**待 T8 t18 复核（未关闭）** |
| **F-02** | Medium | K3 车辆无 `ref` 的实现未在规格/台账登记，且契约 JSDoc 写「车辆为其 id」与实现矛盾 | **T1 已登记（P23-26/P23-19 补）**：K3 车辆**不返回 `ref`**；车辆用既有 `keyword`/`name`（车牌）定位；**不得用 vehicle id 冒充编码**；`ref` 仅商品 `product_id`/分类·仓库·客户·货主编码；**`ref` 不进 DOM/导出/日志/错误提示**（验收保留）；**T2 t17 已修契约 JSDoc**（`packages/contracts/src/master-insights.ts`：车辆无业务编码不返回 `ref`，用 keyword/name 车牌定位；不得用内部 id 冒充）；实现保持车辆 `NULL AS ref`；**T3 Wave 2 消费**（车辆用 keyword/name）；见 `P23_SPEC` §6 K3/§5 #07、§3.3 MD-03、MC-07 | 规格/台账已登记；T2 JSDoc 已改；**待 T8 t18 复核 + T3 Wave 2 消费** |
| **F-03** | Medium | B 决策（P23-24）测试覆盖不完整：缺 1,000 apply（任一前缀）与 `/master-data` alias apply 1,001 的 HTTP 断言；413 循环不能单独证明 bulk 生效 | **T2 t17 已修**：`master-options.test.ts` 增补 `/master/options/legacy/apply` 1,000 keep→200、`/master-data/options/legacy/apply` 1,000 keep→200、`/master-data` apply 1,001→422 `MASTER_OPTION_PLAN_TOO_LARGE`（data.limit=1000/totalItems=1001，非 413/500）；保留既有 1,000/1,001 preview/apply 用例与 4 路径 bulk 413、`/api/v1/outbound` 默认 10KB 413；`master-options.log` 4/4 pass、`EXIT_CODE=0`；不改其他接口/限流策略/权限/迁移。T8 t18 复核 | T2 t17 已修；**待 T8 t18 复核（未关闭）** |
| **F-04** | Low | `/master/options/legacy/preview` 的 OpenAPI 请求体带上仅 apply 有意义的 `expectedFingerprint`（preview 忽略，不报错但文档误导） | **T2 t17 已修**：`packages/contracts/src/master-options.ts` 拆分 `masterOptionLegacyPreviewRequestSchema = z.strictObject({ actions })`（不含 `expectedFingerprint`）与 `masterOptionLegacyPlanSchema`（apply 用，含可选 `expectedFingerprint`）；`options/legacy.ts` preview 改用预览请求 schema；`options/openapi.ts` preview 请求体仅 `actions`、apply 含可选 `expectedFingerprint`；`npm run openapi` 重生成 `docs/api/*`；`openapi-schemas.test.ts` 增断言（preview 仅 actions、apply 含可选字段）7/7 pass、`EXIT_CODE=0`；不动现有客户端/行为 | T2 t17 已修；**待 T8 t18 + OpenAPI 生成物核对** |
| **F-05** | Low | `app.ts` 注释写「P23-12（B 决策）」「这两个路径」但实际 4 条，台账编号为 P23-24 | **T2 t17 已改**：`apps/api/src/app.ts` 注释为「P23-24（B 决策）：…preview/apply 两路径（`/master` 与 `/master-data` 两前缀，共 4 条）」，与 `DECISION_LOG` P23-24 一致；非功能变更；T1 不改代码 | 已修（T2 t17，非功能） |
| **F-06** | Low | 证据留痕缺口：T2 日志无显式 exit code；回归批 1/2（`master-search-text`/`master-data`/`master-guards`/`boundary-master`/`master-b6a`/`catalog-exports`/`master-snapshots`/`catalog-context`）在最终契约收紧前运行、未在最终状态重跑 | **T2 t17 已补**：t17 命令日志追加 `EXIT_CODE=<n>`（`logs/{tsc-api,catalog-http,master-options,openapi-schemas,catalog-repair,openapi,check-preflight,bulk-request-limits}.log` 均 `EXIT_CODE=0`）；T2 明确不跑全量，**T7 在 Wave 1 收口 L2 最终状态重跑受影响面并记台账**（含回归批 1/2 与 `apps/web/tests` 补充跑）；**不夸大已验**；记录为证据留痕项（P23-26/`BC-13`/台账 §5/§9） | 日志已补；**T7 最终态 L2 待办保留** |
| **F-07** | Low（残余） | 已接受/登记残余：① 05 未加 `categoryName`（T3 按已见编码调 `GET /master/categories/:code` 补查缓存；停用 200/软删 404 → “分类待核实”）；② G-01 10% 偏离不纳入；③ K1b 范围覆盖 overview/历史/上传/发布/复制/版本详情（比至少 trace+历史/详情更广但合理）；④ `ref` 内含内部标识（product_id/其他 code）仅程序定位，T3/T5 保证不进 DOM/导出/日志/错误提示；⑤ 旧库 055/057 仅定向（未跑完整旧库链/E2E）；⑥ T2 未跑完整 test/E2E/L3 已如实声明 | **T1 保留在台账/验收**（本节 + `.local/p23-test-ledger.md`）；**T3/T5 在 Wave 2/4 跟踪**（categoryName 补查、ref 不展示、K1b 消费、ownerVersionNo/legacy 文案、duplicateNamesBy 三类跳转）；T7 在 L2 覆盖；不要求 T2 Wave 1 追加 `categoryName`/G-01 | 已登记；Wave 2/4/L2 跟踪 |

#### 2.7.1 T2 t17 修复登记（2026-12-17；未关闭，待 T8 t18；`DECISION_LOG` P23-27）

- **t17 自动生成 inScope/changedPaths 不完整**：工具记录未包含实际还改动的 `apps/api/src/features/catalog/upload.ts`、`apps/api/src/features/catalog/legacy.ts`、`packages/contracts/src/master-options.ts`、`apps/api/tests/catalog-http.test.ts`、`apps/api/tests/openapi-schemas.test.ts`、`docs/api/*` 等；**按“实际改动以 `git diff` 为准”记录，不因 tool 声明缺口否定修复**；T8 t18 以实际 diff 复核，队长在 t18 pass 后统一提交代码+生成物。
- **T2 Wave 1 实际改动（git diff + 新增，含 t10+t17）**：`apps/api/src/app.ts`；`apps/api/src/features/catalog/{legacy,openapi,query,read,repository,upload}.ts`；`apps/api/src/features/master-data/{export-catalog,insights,openapi,party-projection,search-query}.ts`、`party-contacts.ts`（新文件）、`options/{legacy,openapi}.ts`；`packages/contracts/src/{catalog,catalog-query,master-insights,master-options}.ts`；`apps/api/tests/{bulk-request-limits,catalog-http,catalog-query,master-insights,master-options,openapi-schemas,p5-3-capability,p5-3-catalog-owner}.test.ts`；`docs/api/{openapi.json,ENDPOINTS.md}`（T2 `npm run openapi` 重生成、未提交）。无 Web/E2E/迁移/路由/权限/写链改动（`apps/web`/`tests/e2e` 为 T3/T5 改动，非 T2）。
- **t17 验证（最终状态，带 exit code；T2 自测证据，非最终 L2）**：`npx tsc --noEmit -p apps/api` EXIT_CODE=0（`logs/tsc-api.log`）；`catalog-http.test.ts` 2/2 pass EXIT_CODE=0（F-01 兼容用例）；`master-options.test.ts` 4/4 pass EXIT_CODE=0（F-03/F-04/既有 K2/旧库 409）；`openapi-schemas.test.ts` 7/7 pass EXIT_CODE=0（F-04 preview/apply 请求字段）；`catalog-query/p5-3-catalog-owner/catalog-versioning/catalog-http` 8/8 pass EXIT_CODE=0（F-01 回归含旧库 055 轨迹，`catalog-repair.log`）；`bulk-request-limits.test.ts` 2/2 pass EXIT_CODE=0；`npm run openapi` EXIT_CODE=0（docs/api 重生成；preview 仅 actions、apply 含可选 `expectedFingerprint`；paths 0 增/0 删）；`npm run check:preflight` EXIT_CODE=0（typecheck API+Web+scripts、文案 0 新增、token 0 新增、hover-tooltip 0）。t17 未重跑 `master-insights`（仅改 F-02 JSDoc 等不影响运行时）；**T7 在 Wave 1 收口 L2 最终状态重跑受影响面（含回归批 1/2 与 `apps/web/tests`）并记台账（待办保留）**。
- **状态**：F-01/F-02/F-03/F-04/F-05 由 T2 t17 修复；F-05 已闭合（非功能）；F-06 日志已补、T7 最终态 L2 待办；**F-01/F-02/F-03/F-04 待 T8 t18 复核，T1 不写“关闭/通过”**；F-07 残余保留；`docs/api/*` 未提交（等 T18 pass 后队长统一提交）；T1 只改 docs 与 `.local`。

### 2.8 Wave 2 T3 评审（`review-t3-wave2.md`，needs_revision）登记与处置（2026-12-17；`DECISION_LOG` P23-28）

> 输入：T8 `.local/evidence/p23/t8/review-t3-wave2.md`（评审基线 HEAD `f1319a7a` + 工作区；只以 T3 范围文件为准；T3 报告 `.local/evidence/p23/t3/wave2.md`）。范围干净（仅 `features/master-data/**` 不含 `dictionaries/**`/`custom-fields/**` + 测试/helper；无共享组件/配置/目录/API/契约/迁移/路由/权限/写链改动）；01/S1/S2/S3、05、06、07/09/11、10、12、15、18、K3、A 布局主体落地；**verdict=needs_revision**。以下逐项登记；**T8 t22 复核 pass：F-01–F-07/F-09–F-13 关闭；F-08 残余→T7/T9 实测；Low 观察见 §2.8.2**。

| ID | 级别 | 发现（摘要） | 处置/跟踪 | 状态 |
|---|---|---|---|---|
| **F-01** | **High** | 打开/关闭批次抽屉时 `useLocation().key` 变化触发 `ProductTable` 导航重置，清空已提交的 owner/status/externalCode/categoryCode/自定义字段筛选与页码（违反 P23 #06「关闭回原列表/页码/筛选」；新 E2E 未覆盖） | **T3 t21 修复**：商品表外部导航重置不因 `productId`/`view` 变化触发（剔除 `productId`/`view` 的导航签名或仅切签/质量/跨资料搜索等触发；其他表切签/质量行为不变）；补 E2E「设置 keyword/owner/status 并翻第 2 页 → 打开批次 → 关闭 → URL 无 productId 且筛选/页码保留、请求参数一致」；T1 复核 #06 验收（已核 `page.tsx` 导航签名剔除 `productId`/`view`；E2E P23-F01 断言筛选/页码保留、打开后无新列表请求、最后请求 `keyword=同名&status=active&page=2`）；**T8 t22 复核** | **已关闭（T8 t22 复核 pass）** |
| **F-02** | Medium | 商品表「外部编码」草稿未纳入导出未生效判断（`externalDraft` 变化后导出仍启用，使用旧 `query.externalCode`） | T3 修复（把 `externalDraft` 与 `query.externalCode` 纳入 pending 或改受控生效；待生效禁用导出并提示；补断言）；**T8 t22 复核** | **T3 t21 已修**：`product-table.tsx` `exportPending` 含主搜索草稿或 `externalDraft` 未生效（均 trim）；`onSearch` 同步 trim；P23-07 新增「填外部编码不回车→导出禁用；回车请求 `externalCode=EXT-DRAFT` 后启用；质量跳转请求不含 keyword/externalCode」 | **已关闭（T8 t22 复核 pass）** |
| **F-03** | Medium | 空态/首次使用引导判定漏筛选：`ProductTable.filtered` 漏自定义字段（`cf.*`）；`BatchTable.hasFilters` 漏生产日期范围与自定义字段；仅此筛选无结果时误显示首次使用引导而非「无匹配+清除筛选」 | T3 修复（`ProductTable` 计 `Object.keys(customFieldFilterValues(query)).length>0`；`BatchTable` 计 `productionFrom/productionTo` 与自定义字段；补单测/E2E）；**T8 t22 复核** | **T3 t21 已修**：`product-table.tsx` `filtered` 含 `Object.keys(customFieldFilterValues(query)).length`；`batch-table.tsx` `hasFilters` 含 `productionFrom/productionTo` 与 cf；商品/目录/车辆 `hasFilters` 主关键字改已提交 `query.keyword`；新增 P23-F03（仅 `cf.size` 筛选空→筛选无命中+清除回首次空）与 P23-F03/F-04（仅生产日期筛选） | **已关闭（T8 t22 复核 pass）** |
| **F-04** | Medium | 批次抽屉 `keyword`/`batchNo` 搜索输入非受控；清除筛选只改 query 不移除显示文本（界面与结果不一致） | T3 修复（改受控草稿：回车/查询生效、清空立即提交、清除筛选清输入、外部重置；或由 T1 明确排除 #07——不建议；补清除后输入断言）；**T8 t22 复核** | **T3 t21 已修**：`batch-table.tsx` `keywordDraft`/`batchNoDraft` 受控；回车提交、清空（×/删空）立即提交、`clearFilters` 清 query 与输入、`productId` 变化重置；P23-F03/F-04 断言批号回车、清除后输入为空、日期清除后 RangePicker 清空 | **已关闭（T8 t22 复核 pass）** |
| **F-05** | Medium | 新 E2E `master-p23.spec.ts:398` 期望客户表头「客户名称」，实现/规格为「名称」（首跑必失败） | T3 修复测试期望为 `['名称','编码','状态','联系人','电话','地址','操作']`（若确需「客户名称」先改规格/实现再同步，不能仅放宽测试）；T7 首跑 `master-p23`；**T8 t22 复核** | **T3 t21 已修**：期望改回 `['名称','编码','状态','联系人','电话','地址','操作']`；P23-10 首跑后通过（失败项均为定位/布局/测试） | **已关闭（T8 t22 复核 pass）** |
| **F-06** | Medium | 作业设置 409 冲突保护可被窗口焦点触发的 `overview` 刷新绕过（`submit` 用当前 `overview.data.revision`，baseline 快照不随焦点刷新更新，旧草稿可能带新 revision 覆盖他人修改） | T3 修复（记录与 baseline 对应的 `baselineRevision`，`submit` 用它；`refreshLatest` 同步更新 baseline+revision；或抽屉打开期间成对刷新/禁用后台焦点刷新并显式更新基线；补并发场景测试/说明）；**T8 t22 复核** | **T3 t21 已修**：`owner-capability/drawer.tsx` `baselineRevision`/`baselineVersionNo`；仅 `overview.current.id === effective.versionId` 时建立 baseline；`submit` 用 `baselineRevision`；`refreshLatest` 成对更新 baseline+revision+versionNo；`overview.revision !== baselineRevision` 显示 stale warning+刷新按钮+禁用保存；409 保留输入；保存按钮移入吸底栏并保持 sticky；P23-F06（修改必填→后台 overview revision+1→stale/禁保存/输入保留→刷新最新恢复） | **已关闭（T8 t22 复核 pass）** |
| **F-07** | Low | 商品操作列宽 170、`scroll.x=860` 与 `PAGE_REDESIGN_SPEC` P23「商品操作 150」不一致，T3 报告未登记偏差 | **待 T3 给证据/选择**：若保留 170（容纳 3 个操作的必要设计调整）→ **T1 更新 `PAGE_REDESIGN_SPEC` P23 商品操作宽/合计**（并交 T9 记 acceptable deviation）；否则 **T3 改回 150（`scroll.x` 840）**；不口头偏离 | **T3 t21 决定并已改**：商品操作列改回 **150**、`scroll.x=840`（默认 6 列合计 840）；不申请规格偏离；`master-p11` 1280 零横滚用例通过；**T1 不改 PAGE_REDESIGN P23** | **已关闭（T8 t22 复核 pass）** |
| **F-08** | Low/验证缺口 | A 布局/密度门槛未验证：商品 1440×960 ≥8 行/1280×800 ≥6 行（目标 10/9）、客户/货主两档同屏状态+电话+关键操作、无页面横滚；新 E2E 无商品行数断言 | **T7/T9 在真实构建按 T9 baseline 同场景量测并记录**；**不达标 → T3 在不缩字号、不隐藏必要列/控件前提下调整并复测**；通过前不声称密度达标；T9 记 acceptable deviation/principle gap | **T3 t21 未声称密度通过**；不缩字号/不隐藏必要列；仍 **待 T7/T9 真实构建按 T9 baseline 量测**（1440≥8/1280≥6、客户/货主同屏、无页面横滚）；不达标 T3 调整并复测； | **T7 t29 实测：商品 1440=10/1280=7（硬门槛 ≥8/≥6 达标；1280 目标 9 未达，记残余）；客户/货主 1280 状态+电话+3 键可见、列宽 976、无横滚；查码首屏、200%、字典/字段/编号零溢出；详见 §5.4；T9 t30 复核/完整矩阵待做；不写通过** |
| **F-09** | Low | 收送货档案抽屉错误/加载态仍显示空表（`RequestError` + `Table`/「暂无联系人档案」并存） | T3 修复（错误且无数据仅 RequestError+重试；加载用加载态文案；成功无数据才显示空态；operator 保留只读说明）；**T8 t22 复核** | **T3 t21 已修**：`contact-drawer.tsx` `error && !hasContacts` 仅 `RequestError`+重试（不渲染 Table/空态）；`loading` 时 `emptyText='正在加载'`；仅成功空数据显示空态（operator 只读说明/只读 Tag）；错误且有缓存数据保留表+错误；P23-S1 mock contacts（空成功→空态+只读；错误无数据→仅重试；重试成功→空态恢复） | **已关闭（T8 t22 复核 pass）** |
| **F-10** | Low | 部分提示仍用原生 `title` 不可键盘聚焦（「待补充」Tag、批次导入/新增禁用按钮、车辆/资料导入 `title={reason}` 等） | T3 修复（用 antd `Tooltip` 包可聚焦元素/`aria-describedby` 承载禁用/阻塞原因；至少本轮新增「待补充」「批次新建禁用原因」改可聚焦）；**T8 t22 复核** | **T3 t21 已修**：「待补充」改可聚焦 `Tooltip`+`span tabIndex=0`/`aria-label`；批次新建/目录/车辆/批次导入禁用原因同；批次导入可用时 title 改 Tooltip 包 Button；其余 `title=` 为 antd 组件语义属性；T7/T9 键盘 probe 待做 | **已关闭（T8 t22 复核 pass）** |
| **F-11** | Low | 导入确认未失效 `master-options`（增量商品/批次可能改变字典使用次数，字典列表可能显示旧计数） | T3 修复（导入成功追加 `['master-options']` 失效或确认产品字典 usage 在导入场景重取；不新增契约）；**T8 t22 复核** | **T3 t21 已修**：`invalidation.ts` `import` 失效键追加 `master-options`（usage 计数）；单测更新断言；无契约变更；单测 8/8 | **已关闭（T8 t22 复核 pass）** |
| **F-12** | Low | 作业设置仅改「版本说明」不计 dirty（关闭无提示且无法单独保存） | **T3 明确口径**：若备注算编辑 → 把 `note !== baselineNote` 计入 dirty（可仍禁止仅改备注保存但关闭应提示）；若不算 → 在 copy/规格注明「仅随配置变更提交的说明」；**T8 t22 复核** | **T3 t21 已修并明确口径**：备注算可编辑输入、计入离开 dirty（`dirty = isDraftDirty(...) || note.trim() !== ''`）；仍禁止仅凭备注保存（`canSave` 需配置 changes>0），footer 提示「仅修改版本说明：需同时调整配置才能保存为新版本」；P23-12 断言只填备注→Esc 放弃确认→继续编辑→清空 | **已关闭（T8 t22 复核 pass）** |
| **F-13** | Low（证据） | 证据/交付小缺口：`check-preflight.log` 无 exit code/exit 文件；T3 未跑 build/E2E/L3、新 E2E 未实跑（F-05 由此漏出）；新增 7 个文件仍 untracked（`master-p23.spec.ts`、`master-data-p23.test.ts`、`import/columns.ts`、`invalidation.ts`、`list-state.ts`、`use-category-names.ts`、`use-restore-focus.ts`） | **T7 最终 L2 覆盖**（首跑 `master-p23`、记录/修复 F-05、L2 记录 exit code；无需 T3 跑全量）；**收口提交时包含全部新增文件**（untracked 随实现提交）；T1 台账保留 | **T3 t21 已补/记录**：`.local/evidence/p23/t3/logs/check-preflight.exit` 已落盘（exit 0）；preflight/单测 8/8/tsc exit 0；新文件仍 untracked 须随实现提交（未 commit）；**T7 最终 L2 exit 由 T7 记录** | **已关闭（T8 t22 复核 pass）** |

#### 2.8.1 T3 t21 修复登记（2026-12-17；未关闭，待 T8 t22；`DECISION_LOG` P23-35）

- 输入：T3 `.local/evidence/p23/t3/wave2.md` §7；T3 未 commit/push；未跑 build/完整 E2E/L3。
- **t21 声明路径较窄，实际还改**（按 `git diff` 实际记录，不因 tool 声明缺口否定修复）：`apps/web/src/features/master-data/**`（含 `vehicle-table.tsx`、`products-view.tsx`、`copy.ts`、`owner-capability/copy.ts`、`page.tsx`、`product-table.tsx`、`catalog-table.tsx`、`contact-drawer.tsx`、`batches/batch-table.tsx`、`owner-capability/drawer.tsx` 等）；新增 `import/columns.ts`、`invalidation.ts`、`list-state.ts`、`use-category-names.ts`、`use-restore-focus.ts`、`apps/web/tests/master-data-p23.test.ts`、`tests/e2e/master-p23.spec.ts`；E2E 同步 `master-p11`/`master-b6a`/`master-import`/`product-batches`/`p5-3-owner-capability-catalog`；未改 `components/**`、`configuration/**`、`catalog/**`、`dictionaries/**`、`custom-fields/**`、`apps/api/**`、`packages/contracts/**`、migrations、docs、路由/权限/写链（`dictionaries/**`/`custom-fields/**` 的 diff 为 T6R t14/t27，非 T3）。**新文件 untracked 须随实现提交**；T8 t22 以实际 diff 复核。
- **修复**：F-01 `page.tsx` 导航键从当前 `search` 计算签名并剔除 `productId`/`view`（tab/keyword/quality/跨资料搜索/返回仍变化），`master-p23` P23-F01（keyword=同名+状态=启用+第 2 页→打开批次→Esc 关闭→URL 无 productId/view、输入仍同名、活动页 2、第 2 页行仍在、打开后无新列表请求、最后请求 `keyword=同名&status=active&page=2`）；F-02 `product-table.tsx` `exportPending` 含主搜索草稿或 `externalDraft`（均 trim），P23-07；F-03 `product-table.tsx`/`batch-table.tsx`/`catalog-table.tsx`/`vehicle-table.tsx` 空态/筛选计入 cf/生产日期、主关键字用已提交 `query.keyword`，P23-F03 与 P23-F03/F-04；F-04 `batch-table.tsx` 受控草稿/清空/重置；F-05 表头改回「名称」；F-06 `owner-capability/drawer.tsx` `baselineRevision`/`baselineVersionNo`/成对刷新/stale warning/禁用保存、保存按钮吸底并保持 sticky、P23-F06；F-07 商品操作列 **150**/`scroll.x=840`（不申请偏离）；F-08 密度留 T7/T9；F-09 `contact-drawer.tsx` 错误/加载/空互斥、P23-S1；F-10 可聚焦 Tooltip（「待补充」、批次/目录/车辆/导入禁用原因）；F-11 `invalidation.ts` 导入失效 `master-options`；F-12 备注计入 dirty 但禁止仅备注保存（footer 提示）；F-13 `check-preflight.exit` 落盘、新文件随提交。
- **E2E（`retries=0 --workers=1`、独立临时库、T3 独占主套件窗口）**：首跑 `master-p23` 11 passed/4 failed；定向 r1 6 spec 40 条 34 passed/6 failed；r2 4 spec 33 条 32 passed/1 failed；**final `master-p23` 15/15 passed exit 0**；跨轮最终全绿：`master-b6a` 2/2、`master-import` 5/5（r1）、`master-p11` 9/9、`p5-3-owner-capability-catalog` 7/7、`product-batches` 2/2（r2）、`master-p23` 15/15（final），**合计 40/40**；r1/r2 失败均为测试定位/漂移/无障碍名（P23-12 AntD v6 loading 图标离场致可访问名 `loading 保存并生效` → 显式 `aria-label` 修复；p5-3/产品批次/旧库 058 定位等），**无产品缺陷遗留**；T5 并发编译共享 `.umi` 轮次不计结论；证据 `.local/evidence/p23/t3/logs/{e2e-master-p23,e2e-t3-targeted,e2e-t3-targeted-r2}.log`/`.exit`。
- **L0/单测**：`npm run check:preflight` exit 0（`check-preflight.exit`）；`master-data-p23` 单测 8/8；`tsc` exit 0（T3 自测，非最终 L2）。
- **状态**：**F-01–F-13 全部处理**（F-07 改回 150/840 不申请偏离；F-08 留 T7/T9 密度/双宽；F-09/F-10/F-11/F-12/F-13 已修/记录）；**待 T8 t22 复核，不提前关闭**；T6R 两处漂移仍归 t14（T3 未改 `custom-field-values`/`master-numbering`）；未写验收/L3 通过。

#### 2.8.2 T8 t22 复核（pass）结论（2026-12-17；`DECISION_LOG` P23-36）

- **Verdict：pass**（无阻断 finding；保留 T7/T9 的密度/视觉/键盘验证残余与若干 Low 观察）。复核 t21 的 F-01–F-13：
  - **F-01 关闭**：`page.tsx` 导航键用 `search` 剔除 `productId`/`view` 后加 hash；P23-F01 E2E 通过（15/15）。
  - **F-02 关闭**：`exportPending` 含 `keywordDraft` 与 `externalDraft`（trim）；P23-07 通过。
  - **F-03 关闭**：`filtered` 含 cf；批次 `hasFilters` 含生产日期+cf；商品/目录/车辆/批次改用已提交 `query.keyword`；仅日期/仅 cf 空态 E2E 通过。
  - **F-04 关闭**：批次受控草稿/回车/清空/`clearFilters`/`productId` 重置；E2E 通过。
  - **F-05 关闭**：表头 `['名称','编码','状态','联系人','电话','地址','操作']`；15/15。
  - **F-06 关闭**：`baselineRevision`/`baselineVersionNo`、仅 overview/effective 版本一致初始化、`submit` 仅用 baseline revision、`revisionStale` 禁保存+提示、`refreshLatest` 成对更新；P23-F06/P23-12 通过。
  - **F-07 关闭**：商品操作列 150/`scroll.x=840`（默认 6 列合计）；不要求规格偏离登记。
  - **F-08 残余（不阻断）**：商品 1440≥8/1280≥6、客户/货主双宽同屏、200% 文案缩放/焦点返回/键盘连续切换仍需 **T7/T9** 真实构建量测；T3 已完成 E2E/几何可测部分。
  - **F-09 关闭**：联系人抽屉错误无数据仅 `RequestError`+重试；加载「正在加载」；仅成功空数据空态；错误有缓存保留表；P23-S1 通过（operator 只读/空错加载互斥）。
  - **F-10 关闭主要项**：「待补充」、批次新建禁用、目录/车辆/批次导入禁用原因改 antd `Tooltip`+可聚焦 span/`aria-label`；保存/刷新按钮显式 `aria-label` 规避 loading 图标污染可访问名；`master-p11` 断言改查可聚焦 span，未放宽。
  - **F-11 关闭**：`import` 失效键追加 `master-options`；单测 8/8；导入后 usage 刷新。
  - **F-12 关闭**：备注计入 dirty；仅备注 footer `footerNoteOnly`、保存仍禁用；P23-12 备注-only 关闭确认/继续编辑断言通过。
  - **F-13 关闭（残余随提交）**：preflight `.exit` 0；新增文件仍 untracked 须随 T3 实现同批提交；T7 独立首跑/最终工作区 L2 exit 仍待。
- **E2E 证据**：`e2e-master-p23.log` 15/15 pass、exit 0（`retries=0 workers=1`、独立临时库）；`e2e-t3-targeted` 34/40（6 失败为测试漂移/定位）、r2 32/33（仅 P23-12，根因 AntD loading 图标离场污染按钮名）；修复后 `master-p23` 15/15；5 个受影响 spec 跨轮最后绿：`master-b6a` 2/2、`master-import` 5/5、`master-p11` 9/9、`p5-3` 7/7、`product-batches` 2/2（合计 40/40）。
- **测试/门禁**：新 spec 已登记 impact-map（T7）；两处 T6R 漂移（`custom-field-values`/`master-numbering`）未由 T3 改；`p5-3` 的 A-01 route 转发为既有 test-only 夹具（未改产品门禁/权限；operator 只读/权限未放宽）；未删/放宽业务断言、无 `retries`/`waitForTimeout`/`fixme`/新键盘 E2E。
- **报告声明/实际差异**：`vehicle-table.tsx`、`products-view.tsx`、`copy.ts`、`owner-capability/copy.ts`、`master-data-p23.test.ts` 及 `master-p11`/`p5-3`/`product-batches` 未列入 changedPaths 但均为范围内必要改动（T3 报告 §7 与 captain 汇报已列）；`products-view.tsx` 去掉默认 X。
- **Low 残余（不阻断）**：商品/目录/车辆导出禁用时 Tooltip 的 `<span>` 仍无可聚焦 `tabIndex`（原 F-10 未列举的既有项）；作业设置标题使用 baseline 版本号（外部版本更新时以 stale 提示为准）；`refreshLatest` 两次取 effective 仍与 overview 不一致时未强制拒绝基线更新（竞态极窄，服务端 `baseRevision` 校验兜底）；批次抽屉去默认 X 等 UI 小项。**T7/T9 验证项**：F-08 密度/双宽/200%/键盘；T7 独立最终 L2（新 spec/旧 spec 漂移）；T9 视觉/设计审计。
- **状态**：**Wave 2 T3 评审通过（T8 t22 pass）**；F-01–F-07/F-09–F-13 关闭；F-08 待 T7/T9；Low 观察记录；**新增 untracked 随实现提交（未提交，队长统一提交）**；T6R 两处漂移归 t14；T1 只改 docs 与 `.local`；不写验收/L3 通过。

**其他跟踪（非 T3 缺陷）**：
- **T6R 两处漂移**（`custom-field-values.spec.ts`、`master-numbering.spec.ts`：客户编辑进更多、货主/仓库编辑可访问名、商品编辑名）归 **t14/T6R Wave 3**；不属 T3。
- **`p5-3-owner-capability-catalog.spec.ts`** 的 operator 上传用例在 operator 段安装 `page.route` 转发 `/api/v1/catalog/**` 到本 spec 启用目录的本地 API，并清理未交接的 `catalog_client_activity` 活动行：**未改产品 gate/权限/API、未放宽 `CATALOG_PUBLISH_BLOCKED` 或角色校验**；该 route 覆盖该 test 后续 catalog 请求、清活动行为共享测试库状态——记 **T5/T7 复核**（T7 L3 需知悉；默认接受）。
- **T3 已通过项**（静态/证据）：01/S1/S2/S3（主列表；F-03/F-09 缺口除外）、05（精确/补查/选择器/未加 `categoryName`）、06（批次 B 主体；F-01/F-03/F-04/F-08 缺口）、07/09/11（F-02/F-11 缺口除外）、10（F-05/F-07/F-08 除外）、12（F-06/F-12 除外）、15、18（F-09/F-10 除外）、K3 `ref` 不展示（单测覆盖、新 E2E 未跑）；测试/证据与报告一致但新 E2E 未实跑。

### 2.9 Wave 4 T5 评审（`review-t5-wave4.md`，needs_revision）登记与处置（2026-12-17；`DECISION_LOG` P23-29）

> 输入：T8 `.local/evidence/p23/t8/review-t5-wave4.md`（评审基线 HEAD `f1319a7a` + 工作区；只以 T5 范围为准；**T8 结构化字段误填 pass 已更正、任务 failed；以报告/evidence_note 为准，实际 verdict=needs_revision**）；T5 报告 `.local/evidence/p23/t5/wave4.md`、`wave4-checks.md`、日志 `wave4-*.log`；T2 Wave 1 消费说明；T9 基线。**范围干净**：仅 `apps/web/src/features/catalog/**`（22 文件）+ `apps/web/tests/catalog-p23.test.ts` + `tests/e2e/catalog-p23.spec.ts` + `catalog-upload-errors.spec.ts`；新增 `catalog-query-state.ts` 等 3 文件；未改 `components/**`、`master-data/**`、其他 features、API/契约/迁移/docs/路由/权限/写链/映射机制/解析。03/04/13/14/16/18/A-01/M-01 主体落地；**verdict=needs_revision**。以下逐项登记；**T5 t25（+T2 t24）修复已交；T8 t26 复核 pass：F-01–F-05 关闭；F-06 Low 证据残余；见 §2.9.1/§2.9.2/§2.9.3**。

| ID | 级别 | 发现（摘要） | 处置/跟踪 | 状态 |
|---|---|---|---|---|
| **F-01** | **High** | `handoff-clients.tsx` 将 `handoff.overview.clients[].lastSeen` 直接交给 `listTime`；API `handoff/read.ts` 返回 MySQL UTC `DATETIME(3)` 文本（无 `Z`/偏移），T2 K1b 只归一 catalog 版本/轨迹、未改 handoff → Asia/Shanghai 显示早 8 小时（`10:00` 应 `18:00`），不解析空格日期的浏览器可能 `Invalid Date` 抛错；违反 P23 #14「时间走 `listTime` 且不再差 8 小时」 | **T2 t24 已修（后端）**：`apps/api/src/features/handoff/read.ts` 引入 `isoDate`：`handoffSummary.confirmedAt`（null 保留）与 `handoffOverview.clients[].lastSeen` 归一 ISO；`context.resolvedAt` 应为 ISO（`scanContextInputSchema`）并把 `handoffRecordSchema.context` 收紧为同一 schema；**契约 `packages/contracts/src/handoff.ts`**：`confirmedAt: z.iso.datetime().nullable()`、`lastSeen: z.iso.datetime()`、`context: scanContextInputSchema.nullable()`；DB 原文不改写、旧 UTC 文本读取归一、无迁移；`confirm.ts` 逻辑/审计、`gate.ts` SQL、A-01/权限/只读/确认语义不变；OpenAPI 重生成（lastSeen/confirmedAt/resolvedAt 为 `date-time`；paths/权限/channel 不变）；测试 `handoff.test.ts` 5/5、`openapi-schemas.test.ts` 8/8、`catalog-abandon+catalog-query` 9/9、tsc/openapi/preflight `EXIT_CODE=0`（见 §2.9.1）。**T5 t25**：后端已 ISO，直接 `listTime(lastSeen)`，无需前端手工 UTC 解析（移除/不依赖 `replace(' ','T')+'Z'` 兜底）；补 Asia/Shanghai UTC+8 断言；**T8 t26 复核；F-01 未关闭，不提前写通过** | T2 t24 已修（后端）+ **T5 t25 已消费**（`handoff-clients.tsx` 直接 `listTime`，无手工 UTC；单测 ISO→`18:00`/`+08:00` 同值/异常“时间待核实”/空 `—`；E2E P23-13 mock ISO 10:00 → 显示 18:00）；**已关闭（T8 t26 复核 pass；含 T2 t24 复核通过）** |


| **F-02** | Medium | `manage-panel.tsx` 顶部「候选进行中」取页面 `candidate.version` 快照；发布/放弃后页面 `candidate` 不更新 → 发布后/放弃后顶部仍显示「候选进行中 · vN 待发布」，上传与当前版相同的已发布版本时显示「候选进行中 · vN 已发布」 | T5 t25 修复（顶部状态来自候选 detail 最新状态，或至少要求 `versionId !== overview.current?.versionId && status === 'validated'`；发布/放弃成功后同步 `onCandidate`/失效并回填；补「发布后/放弃后顶部不显示候选进行中」E2E）；T8 t26 复核 | **T5 t25 已修**：`manage-panel.tsx` 用 `catalogKeys.version(candidate.versionId)` 查询候选最新详情 + 纯函数 `catalogCandidateInProgress(version,currentVersionId)`（仅 `status==='validated'`）；发布/放弃/重复上传同步；单测 4 状态 + E2E P23 F-02；已关闭（T8 t26 复核 pass） |
| **F-03** | Low | 无当前版时 `CatalogSpecSummary` 折叠栏仍显示「当前目录全部 0 种规格」（`overview.current?.specCount ?? 0`），与正文「当前目录尚未发布」矛盾（假 0） | T5 t25 修复（无当前版时显示「当前目录尚未发布」或隐藏计数；仅 `current` 存在时显示 `summaryHint(specCount)`；补无版本断言）；T8 t26 复核 | **T5 t25 已修**：`spec-summary.tsx` 无当前版折叠栏显示“当前目录尚未发布”（`summaryUnpublishedShort`）、正文同、不发查询；单测未发布态 + E2E P23 F-03；已关闭（T8 t26 复核 pass） |
| **F-04** | Low | `CandidatePublish.baseLabel`/`DiffPreview.againstLabel` 仅比较 `baseVersionId`，而 `baseMatches` 还要求 `baseRevision === overview.revision`；版本号相同 revision 不同时仍显示当前 vN，与「基准不匹配显示基准版本待核实」不一致 | T5 t25 修复（标签复用完整 `baseMatches`（versionId+baseRevision）；不匹配用「基准版本待核实」/不传 againstLabel；补 revision-only 不匹配测试）；T8 t26 复核 | **T5 t25 已修**：新增 `candidateBaseState` 同时校验 `baseVersionId`+`baseRevision`；不匹配“基准版本待核实”（不泄露内部 ID）；初始空目录“无（初始空目录）”；`CatalogCandidate`/`CandidatePublish`/`DiffPreview` 共用；单测覆盖同版本号 revision 不同等；已关闭（T8 t26 复核 pass） |
| **F-05** | Low（验证/证据） | 新 `catalog-p23.spec.ts` 6 例未实跑；P23-03 的 1280×800 只断言输入框与命中标签底边；A-01 E2E 只验上传禁用未验复制；422/换货主 `key` 重置/规格分组冲突未在新 E2E 覆盖；`wave4-preflight.log` 为 19:14 检查点、其后非 catalog tsc 报错为 T6R 并行（不归 T5）；新增 3 文件 untracked | **T7 最终 L2 覆盖**：T3/T6R 收口后重跑完整 `check:preflight`/L2、记录最终 SHA、跑目录套件（含 `catalog-p23` 6 例）；按需补 copy/422/换货主断言（不得放宽）；T7/T9 实测 1280×800 与 200%；新 3 文件随实现提交；T9 视觉审计；T8 t26 复核；**T3 的 p5-3 夹具属 T3（t19 已核对未放宽 A-01/权限）；impact-map 属 T7** | **T5 t25 已补/修**：1280 完整结果/卡片底边、422 同码、规格分组版本冲突、A-01 legacy 复制禁用、handoff ISO、候选状态、无版本、换货主缓存回切；无版本查码输入保持可输入（不发查询/显示未发布，兼容 `catalog-ui-states` F07）；P23-14 关闭回焦真实修复（`focusTriggerAfterClose:false`+DOM 稳定后按 aria-label 回焦；隔离 repeat2 2/2、`catalog-p23` 复跑 9/9）；**已关闭（T8 t26 复核 pass）**；T7 最终 L2（完整 catalog 套件其余 abandon/exports/handoff/versioning）；T9 视觉/200% 保留 |
| **F-06** | Low（证据） | T8 t26 复核发现：T5 报告引用 `wave4-fixes-tsc.log`（文件不存在）；现存 `wave4-tsc-web-current.log` 含旧 T6R `spacing[12]` TS7053（非 T5 代码）；`wave4-fixes-preflight.log`/E2E/unit 日志无 `EXIT_CODE` 行（报告有 exit 声明）；T2 日志带 EXIT_CODE | **T5/T7 重存**当前 `npx tsc`、preflight、最终 E2E 的带 `EXIT_CODE` 日志并更新报告引用；不改变代码结论（T8 只读 tsc exit 0、T5 preflight 21:07 通过）；T7 最终 L2 统一记录最终 SHA/exit；**不阻断** | 残余（不阻断；待 T5/T7 最终 L2 重存日志） |

#### 2.9.1 T2 t24 修复登记（handoff F-01 后端；2026-12-17；未关闭，待 T8 t26；`DECISION_LOG` P23-31）

- **t24 自动 inScope 未含 `apps/api/src/features/handoff/read.ts`**（finding 必需路径）：t24 自动 inScope 目录为 `apps/api/src/features/catalog/`、`packages/contracts/src/`、`apps/api/tests/`、`docs/api/`、`.local/evidence/p23/t2/`；实际按任务要求改 `apps/api/src/features/handoff/read.ts` —— **按“实际改动以 `git diff` 为准”记录，不因 tool 声明缺口否定修复**；T8 t26 以实际 diff 复核。
- **实际改动（git diff 确认）**：`apps/api/src/features/handoff/read.ts`、`packages/contracts/src/handoff.ts`、`apps/api/tests/handoff.test.ts`、`apps/api/tests/openapi-schemas.test.ts`、`docs/api/openapi.json`（`npm run openapi` 重生成，未提交；`ENDPOINTS.md` 无 diff）；无 Web/E2E/迁移/路由/权限/写链/库存/单据/发码/发布语义变化。
- **验证（T2 自测，带 EXIT_CODE；非最终 L2）**：`handoff.test.ts` 5/5 pass `EXIT_CODE=0`（新增 2 条：旧格式 UTC 文本 `2026-12-17 10:00:00.000` → `2026-12-17T10:00:00.000Z`、`listTime` Asia/Shanghai `18:00:00`；HTTP GET `/catalog/handoffs` 与 `/:id` 同 ISO；读取后 DB 仍为原文；旧库 055 同样归一）；`openapi-schemas.test.ts` 8/8 pass `EXIT_CODE=0`（`/catalog/handoffs`、`/{id}` 响应 `lastSeen`/`confirmedAt`/`context.resolvedAt` 为 `date-time`、nullable 为 anyOf）；`catalog-abandon.test.ts`+`catalog-query.test.ts` 9/9 pass `EXIT_CODE=0`（candidate handoffs/轨迹旧库回归）；`npx tsc --noEmit -p apps/api`、`npm run openapi`、`npm run check:preflight` 均 `EXIT_CODE=0`；日志 `.local/evidence/p23/t2/logs/{handoff-fix,openapi-schemas,catalog-handoff-regression,tsc-api,openapi,check-preflight}.log`。
- **T5 t25 消费说明**：`GET /catalog/handoffs` 的 `clients[].lastSeen`、`GET /catalog/handoffs/:id` 的 `summary.confirmedAt`/`items[].context.resolvedAt` 已为 ISO-8601（带 Z）/null；T5 直接 `listTime` 即可，**不再需要前端 `replace(' ','T')+'Z'` 兜底**；旧缓存响应刷新/重新拉取；不改接口路径/参数/权限。**T5 t25 仍待做**；T8 t26 复核后 T1 回填，**F-01 未关闭**。
- **T5 已通过项（静态/证据）**：范围干净且无 Web 其他改动（未改 components/master-data/其他 features/API/契约/迁移/docs/路由/权限/写链/映射）；03（`catalog-query-state` 状态机/请求身份/81 字符不截断/慢请求/422 保留/只读）；04 核心版本守卫（lookup/search/spec/trace、换货主 `key` 重置、刷新 `refreshAll`、`gate` 三态）；13 管理目录 B（960 章节、两范围、A-01 三入口守卫、发布确认不显示内部 ID、`abandon`/`rebuild` 保留、权限矩阵未改；F-02/F-04 除外）；14 轨迹（`ownerVersionNo`/vN/legacy、`createdAt/publishedAt` `listTime`、状态中文、回焦；**F-01 handoff `lastSeen` 除外**）；16 查询 B（合并摘要、`publishedAt`、三态、说明合并、查码/搜索独立；F-03 除外）；18 空/错/加载/权限/回焦（F-02/F-03 除外）；A-01/M-01（未放宽门禁/权限；未改映射机制）；单测 `catalog-p23.test.ts` 7/7 pass；新 E2E 未实跑（F-05）。
- **残余交接**：T2 `handoff/read.ts` `lastSeen` 归一 ISO（F-01 主修复路径）；T5 F-02/F-03/F-04 修复；T7 收口后完整 preflight + catalog L2 + 目录套件 + L1；T9 查码/管理 B 设计审计、1280 首屏/200%；T1 验收口径含 handoff `lastSeen` ISO+`listTime`、F-02/F-03 备注、`baseRevision` 标签。

#### 2.9.2 T5 t25 修复登记（2026-12-17；未关闭，待 T8 t26；`DECISION_LOG` P23-37）

- 输入：T5 `.local/evidence/p23/t5/wave4-fixes.md`（t25；F-01 High/F-02 Medium/F-03 Low/F-04 Low/F-05 验证）；T5 未 commit/push；未跑 build/完整 E2E/L3；依赖 T2 t24 的 handoff ISO（工作区未提交）。
- **F-01**：`handoff-clients.tsx` 仍经 `catalogHandoffTimeLabel`，现直接 `listTime` 消费 T2 归一后的 ISO（**无手工 `replace(' ','T')+'Z'`**）；空值 `—`、异常“时间待核实”不抛错；单测 `listTime('2026-12-17T10:00:00.000Z')==='2026-12-17 18:00:00'`、`+08:00` 同值；E2E P23-13 mock `/catalog/handoffs` ISO 10:00 → 面板显示 `2026-12-17 18:00:00`。旧缓存需刷新（T2 说明）；无接口路径/权限/A-01 改动。
- **F-02**：`manage-panel.tsx` 顶部候选状态改用 `catalogKeys.version(candidate.versionId)` 查询候选最新详情（与 `CatalogCandidate` 共用缓存）+ 纯函数 `catalogCandidateInProgress(version, currentVersionId)`（仅 `status==='validated'`）；发布/放弃/重复上传已发布内容后同步不显示；新候选/重建 validated 显示；单测 4 状态 + E2E P23 F-02。
- **F-03**：`spec-summary.tsx` 无当前版折叠栏显示“当前目录尚未发布”（`summaryUnpublishedShort`）、正文同、无当前版不发起查询；单测 + E2E P23 F-03。
- **F-04**：新增 `candidateBaseState`：`baseVersionId===currentVersionId` **且** `baseRevision===overview.revision`；不匹配“基准版本待核实”（不泄露内部 ID）；初始空目录“无（初始空目录）”；`CatalogCandidate`/`CandidatePublish`/`DiffPreview` 共用；`baseMatches` 仍用于发布禁用/`publishBlockedReason`；单测覆盖同版本号 revision 不同等。
- **F-05**：新 E2E 补 1280 完整结果/查码卡底边、422 其他货主同码不吞为未找到、慢响应/同码/81 字符/焦点保持、规格分组版本冲突、刷新失败“尚未核实”、A-01 **legacy 复制按钮禁用**（不改权限/动作）、handoff ISO、候选状态、无版本、换货主 `key` 重置（含缓存回切）；保留 `catalog-ui-states` F07 兼容：**无当前版时查码输入框仍可输入**（不发查询、显示“当前目录尚未发布”、不显示旧结果，不通过禁用输入破坏既有行为）；**P23-14 关闭回焦真实修复**：`BarcodeTraceDrawer` `focusTriggerAfterClose:false` + 关闭动画后回焦，`directory-search.tsx` DOM 稳定后按当前按钮/aria-label 回焦（非测试时序）；无 retries/fixme/新键盘 E2E；慢响应仅 `page.route` 500ms。
- **实际改动**：`features/catalog/**`（`candidate-copy.ts`、`candidate-publish.tsx`、`candidate.tsx`、`catalog-query-state.ts`、`barcode-trace-drawer.tsx`、`directory-search.tsx`、`handoff-clients.tsx`、`lookup.tsx`、`manage-panel.tsx`、`query-copy.ts`、`query-display.ts`、`spec-summary.tsx` 等 Wave 4 既有文件）；`apps/web/tests/catalog-p23.test.ts`、`tests/e2e/catalog-p23.spec.ts`、`tests/e2e/catalog-upload-errors.spec.ts`（未再改）；**3 个新文件 untracked 随实现提交**（`catalog-query-state.ts`、`catalog-p23.test.ts`、`catalog-p23.spec.ts`）；未改 API/契约/迁移/docs/共享/其他 features/路由/权限/写链/映射机制；未改 `p5-3`/`impact-map`（T7 已登记 `catalog-p23`，无新 helper/fixture）。
- **验证（T5 自测；非 T7 最终 L2）**：`npm run check:preflight` exit 0；`npx tsc --noEmit -p apps/web` exit 0；`catalog-p23.test.ts` **10/10**。独占定向（`retries=0`/`workers=1`/独立临时库/4312+5175）：第 4 轮 4 spec 22 tests **21 passed/1 failed**（仅 P23-14 回焦，exit 1；原始失败冻结保留、产品根因）；隔离 `--repeat-each=2` **2/2**（修复后）；第 5 轮 `catalog-p23` **9/9 exit 0**；`catalog-query` 1/1、`catalog-ui-states` 7/7、`catalog-upload-errors` 5/5（第 4 轮已全绿）；**最终定向证据合计 22/22**（分两次独占执行）。并发轮 `.umi` 解析失败/2m 超时归环境（T3 主套件并发；日志保留）；A-01 未放宽；无 retries/放宽断言。
- **状态**：**F-01–F-05 已修/已补（T5 t25）+ F-01 依赖 T2 t24；待 T8 t26 复核（含 T2 t24），未关闭、不写通过**；T7 最终 L2 在 T3/T6R 收口后重跑 preflight + 受影响 catalog specs（完整 catalog 套件其余 abandon/exports/handoff/versioning）；T9 视觉/200%；T1 只改 docs 与 `.local`。

#### 2.9.3 T8 t26 复核（pass）结论（2026-12-17；`DECISION_LOG` P23-38）

- 输入：T8 `.local/evidence/p23/t8/review-t5-wave4-r2.md`（复核 T5 t25 + T2 t24）。**Verdict：pass**（无 blocker/high/medium 产品 finding；证据记法 1 条 Low）。**F-01–F-05 关闭；F-06 Low 证据残余**。
- **F-01 关闭（含 T2 t24 复核通过）**：T2 `handoff/read.ts` `confirmedAt`/`clients[].lastSeen` 经 `isoDate` 归一、`context.resolvedAt` ISO 并收紧契约；契约 `confirmedAt: z.iso.datetime().nullable()`、`lastSeen: z.iso.datetime()` required、`context: scanContextInputSchema.nullable()`；OpenAPI 重生成（`lastSeen`/`confirmedAt`/`context.resolvedAt` date-time；paths 0 增/0 删；权限/channel 不变）；`handoff.test.ts` 5/5、`openapi-schemas` 8/8、`catalog-abandon+catalog-query` 9/9（EXIT_CODE 齐）；旧库 055 归一、DB 原文不改写；`confirm.ts`/`outstandingClientsSql`/权限/只读/门禁/写链不变、无迁移。T5 `catalogHandoffTimeLabel` 直接 `listTime`（空 `—`、异常“时间待核实”，无手工 UTC）；单测 UTC 10:00→18:00/+08:00/invalid/empty；E2E P23-13 mock ISO 10:00→18:00（final 9/9）。
- **F-02 关闭**：`manage-panel.tsx` 候选详情 query（仅 `open && candidateSnapshot`；version 0 不发请求）+ `catalogCandidateInProgress`（仅 `validated` 且非当前版）；发布/放弃/重复上传同步；单测 5 组 + E2E F-02；**残余观察（低）**：详情错误时 `candidateCurrent=null` 会隐藏顶部标签（安全侧，但候选面板仍可能有快照），T7/后续可复核错误态展示。
- **F-03 关闭**：无当前版 summary query `enabled:false`；折叠栏「当前目录尚未发布」、正文 EmptyState、不显示假 0；E2E F-03。
- **F-04 关闭**：`catalogCandidateBaseState` 同时校验 `baseVersionId`+`baseRevision`；初始空目录匹配、未知/不同 revision → unknown；`baseMatches` 同时控制 allowed/`publishBlockedReason`/`baseLabel`；`againstLabel` 初始省略/其他用 baseState.label；`diff-preview` fallback 仅「基准版本」；单测覆盖并 E2E 通过。
- **F-05 关闭（本层验证完成）**：`catalog-p23.test.ts` 10 例、`catalog-p23.spec.ts` 9 例、`catalog-upload-errors` 5 例；最终 `catalog-p23` 9/9、`catalog-query` 1/1、`catalog-ui-states` 7/7、`catalog-upload-errors` 5/5（跨两次独占合计 22/22）；P23-14 回焦为产品焦点回焦问题（`focusTriggerAfterClose:false`+DOM 稳定后回焦），隔离 `--repeat-each=2` 2/2、`catalog-p23` 9/9；无 retries/放宽断言/新键盘 E2E。
- **F-06 Low（证据，残余）**：T5 报告引用 `wave4-fixes-tsc.log` 不存在；`wave4-tsc-web-current.log` 为旧 T6R `spacing[12]` TS7053；`wave4-fixes-preflight.log`/E2E/unit 日志无 `EXIT_CODE` 行 → **T5/T7 重存带 `EXIT_CODE` 的 tsc/preflight/最终 E2E 日志并更新报告引用**；不改变代码结论；**T7 最终 L2（t29）统一记录最终 SHA/exit**。
- **范围/交付**：T2 仅 handoff 读取/契约/生成物/测试；T5 仅 `features/catalog/**` + 目录测试/`.local`；无共享/其他 features/路由/权限/写链/迁移/映射机制；T5 3 新文件（`catalog-query-state.ts`、`catalog-p23.test.ts`、`catalog-p23.spec.ts`）已随候选提交；**候选 `8a21d449` 由队长提交（T2 handoff/T3/T5/T6R 代码+测试+新 spec+impact-map+docs/api）**。
- **状态**：**Wave 4 T5 评审通过（T8 t26 pass）**；F-01–F-05 关闭；F-06 Low 证据残余；**T2 handoff t24 复核通过**；T7 最终 L2（t29）进行中；T9 待 t29；全部实现/评审通过；T1 收尾前不改产品/测试；只改 docs 与 `.local`；不写验收/L3 通过。

### 2.10 Wave 3 T6R 完成（待 T8 t23）与 T7 impact-map 收口（t16）登记（2026-12-17；`DECISION_LOG` P23-30）

- **T6R Wave 3（t14）实现完成；T8 t28 复核 pass（F-01/F-02/F-03/F-04/F-06 关闭；F-05 残余→T7 收口 L1/L2、T9 200%/B 视觉、T3/T9 displayOrderHint；`CustomFieldEditor` 内部防御未加记为 Low residual；见 §2.11.2；T6R 代码未 commit，待队长统一提交）**：报告 `.local/evidence/p23/t6r/wave3.md`；实现 02/08/12/17/18 配置侧 + 草稿保护 + K2 消费（预览计数/指纹、apply 用已预览 actions 快照+`expectedFingerprint`、409/413/422/`tooLarge` 区分；字典 B 左分类+右表、加载/失败/空/只读互斥；字段 URL 六参数、`0 位` vs `小数位未设`、三规则；编号 `dateKey`/三类共用规则/只读；`configuration/page.tsx` 动作槽）；**共享 `components/**` 零改动**（未改 `form-protection/**`/`ui/**`/`RequestError`/`master-data/select.tsx`/`copy.ts`，只读复用 T3 落盘纯函数）；**两处 T3 漂移已同步**（`custom-field-values.spec.ts`、`master-numbering.spec.ts`：客户编辑进更多、货主/仓库编辑可访问名、商品编辑名）；`configuration-p23` 已由 T7 登记；未 commit/push；未跑 build/完整 E2E/L3；**待 T8 t23 结论**；T7 最终 L2 覆盖 `configuration-p23` 10 例；T9 视觉审计。
- **T7 impact-map 收口（t16）完成**：报告 `.local/evidence/p23/t7/impact-map-final.md`；最终 `tests/e2e/impact-map.json`（+24/−2；prefixes 126/skip 15/all 42；既有 all/skip 语义未改）；**169 spec 全部被非 `all` 项显式引用**；`npx tsx --test scripts/e2e-impact/map.test.ts` **14/14 pass（exit 0）**；t15 有效缺口保留、`configuration/` 两项保守追加已回退、`owner-capability/` 新条目保留、三份 P23 新 spec（`master-p23`/`catalog-p23`/`configuration-p23`）全部显式登记；只改 impact-map 与 `.local`；未 commit/push；未跑完整 test/E2E/L3。**T7 最终 L2（Wave 1 最终态重跑 + 回归批 + `apps/web/tests` + T3/T6R 收口后 preflight/L2）仍待办。**
- 当前状态：T6R Wave 3 评审通过（T8 t28 pass；代码未 commit，待队长统一提交）；T5 t25/T2 t24 待修；T3 t21/T22 待；T2 t17/T18 待；T7 待最终 L2；T9 待 Wave 4 完成后重拍/审计；未写验收/L3 通过。

### 2.11 Wave 3 T6R 评审（`review-t6r-wave3.md`，needs_revision；t23 failed）登记与处置（2026-12-17；`DECISION_LOG` P23-32）

> 输入：T8 `.local/evidence/p23/t8/review-t6r-wave3.md`（评审基线 `f1319a7a` + 工作区；t23 failed，实际 verdict=needs_revision）；T6R 报告 `.local/evidence/p23/t6r/wave3.md`、日志 `preflight-final.log`/`tsc-web.log`/`unit-web-final.log`。**范围干净**（`dictionaries/**`、`custom-fields/**`、`configuration/**`、测试/helper；**共享 `components/**` 零 diff**；未改 API/契约/迁移/docs/路由/权限/写链）；02/08/12/17 主体通过（映射默认全保留/停用禁选/完整计划/指纹/409·422·413/逐行跳页；字典 B/受控搜索/排序交后端/二次确认/下拉收发态；草稿保护；字段六参数/详情/URL；编号 `dateKey`/共用规则/只读/失败保留/去 B10；单测 18/18、当前 `npx tsc -p apps/web` exit 0、preflight-final 通过）；**两处 T3 漂移已同步**（`custom-field-values.spec.ts`、`master-numbering.spec.ts`）；`configuration-p23` 已由 T7 登记 impact-map（3 处）；T6R 未声称跑 build/完整 E2E/L3。以下逐项登记；**T8 t28 复核 pass：F-01/F-02/F-03/F-04/F-06 关闭；F-05 残余不阻断；`CustomFieldEditor` 内部防御未加记为 Low residual；见 §2.11.2**。

| ID | 级别 | 发现（摘要） | 处置/跟踪 | 状态 |
|---|---|---|---|---|
| **F-01** | Medium | **operator 字段页仍见「编辑」入口并可打开编辑器**：`CustomFieldTable` actions 列对 operator 仍渲染 Edit 并 `setEditing(row)`；`CustomFieldEditor` 无 `useIsAdmin`/只读保护；与同页 `copy.readOnly`「新增、编辑与停用仅管理员可操作」及报告矛盾（停用/启用有 admin 守卫、新增隐藏，是 Edit 漏守卫）；旧实现曾整体过滤 actions 列；新 E2E operator 用例把字段列表 mock 成空，未覆盖有行 | **T6R t27 已修（入口+渲染门禁）**：`custom-field-table.tsx` actions 列仅 `admin &&` 渲染「编辑」、保留「详情」；编辑器挂载 `{(creating || editing) && admin && <CustomFieldEditor … />}`（非 admin 即使状态异常也不挂载）；`configuration-p23.spec.ts` operator 用例补**有数据行**阶段（行含「仓管字段」、有「详情 仓管字段」、无「编辑/停用 仓管字段」、无「新增字段」、只读说明、点详情只读 region）。**t27 声明文件限制未加 `custom-field-editor.tsx` 内部 `useIsAdmin` 防御**（t27 work order 声明文件快照不含该文件，修改会被 `undeclared` 拒绝；如 T8 t28 认为需组件级防御，由 captain 另派/扩 scope）。**T8 t28 复核**；T1 复核 18 项/角色边界 | **已关闭（T8 t28 复核 pass）**；组件级 `CustomFieldEditor` 内部 `useIsAdmin` 防御未加 → Low residual，不阻断/无需另派（见 §2.11.2） |
| **F-02** | Medium（测试缺陷，T7 首跑会失败） | 新 `configuration-p23.spec.ts:610`：字段详情展开后清除筛选，`expandedKeys` 未清，展开行（Antd `ExpandedRow` 为 `tr`，隐式 role=row）与数据行都含 40 字符 `longKey` → `getByRole('row').filter({hasText: longKey}).toBeVisible()` strict mode violation | **T6R t27 已修测试**：字段用例 4 处 row 选择器（初始/清筛选/非法参数/越界页）改为 `page.locator('tr.ant-table-row').filter({ hasText: longKey })`（排除 `tr.ant-table-expanded-row`）；保留完整 40 字符键、`0 位（整数）`、`更新时间`、三规则、详情 region 断言，未删/未放宽；**E2E 未本地运行**，待 T7 首跑复核 + **T8 t28 复核** | **已关闭（T8 t28 复核 pass）**；T7 首跑仍执行（待办，见 §2.11.2） |
| **F-03** | Low | 编号三规则 `dateKey` 不一致时标题「业务日期待核实」、表体退回逐行，但非共用 `dateRule` 列仍只渲染 `dateHint`，**不展示该行实际 `dateKey`**；P23-17 要求业务日期取自响应 `dateKey`，用户无法核对三个日期 | **T6R t27 已修**：`numbering-rules.tsx` 非共用表「日期规则」列改为 `formatBusinessDate(row.dateKey)` 为主 + `t.dateHint` 次级说明（列宽 220 / 非共用 `scroll.x=1020`）；`numbering-state` 仍返回 null（标题“业务日期待核实”、不合并共用规则）；未新增单测（声明路径限制，`apps/web/tests/configuration-p23.test.ts` 不在 t27 声明清单；既有 t14 mixed-dateKey 断言 + 新 E2E 12 例之一「三类规则 dateKey 不一致时逐行显示实际日期且不合并规则」）；**T8 t28 复核**；T1 暂不单改口径 | **已关闭（T8 t28 复核 pass）** |
| **F-04** | Low（证据一致性） | 报告 §3.1 把 `npx tsc --noEmit -p apps/web` exit 0 指向 `tsc-web.log`，但该日志（19:17）含 4 条 T6R 文件 `spacing[12]` TS7053（`dictionary-panel.tsx:208/227/324`、`legacy-mapping-drawer.tsx:471`）；`preflight-final.log`（19:32）typecheck 通过、评审当前只读 `npx tsc` exit 0 → 错误已修但日志陈旧 | **T6R t27 已重存**：`npx tsc --noEmit -p apps/web` 19:54:52 覆盖 `tsc-web.log`（含 `# command`/`# at`/`EXIT_CODE=0`）；`preflight-final.log` 19:55:17 重跑含 `EXIT_CODE=0`；`unit-web-final.log` 18/18 pass `EXIT_CODE=0`（19:55:15）；报告 §3.1 引用已更新；T7 收口再记录最终工作区 preflight/tsc；**T8 t28 复核** | **已关闭（T8 t28 复核 pass）** |
| **F-05** | Low（残余/验证，非产品缺陷） | T6R 未跑 E2E（如实声明）；新 `configuration-p23` 10 例与旧 `custom-fields`/`numbering`/`master-p11` 漂移均待 T7 首跑；operator 用例字段为空（漏 F-01）；E2E route-mock 选择器（antd 6 disabled option/modal/展开行）与 200% 断点待 T7/T9；`dictionaryCopy.displayOrderHint` 值变长（键保留、无功能断裂），T3 `OptionStepFields` 共用需回归视觉 | **T7 在 T3/T5/T6R 收口后跑** `configuration-p23`（现 12 例）+ 受影响 `master-p11`/`custom-fields`/`custom-field-values`/`master-numbering`/`numbering`/`custom-field-search`/`retry-numbering` L1/L2、记录 SHA/exit；优先验证 operator 有数据行、字段详情展开、映射 409/422/1001、编号失败/共用规则、下拉失败重试；**T9 审计** 200%/B 布局；**T3 回归** `dictionaryCopy.displayOrderHint` 显示；T1 台账保留 | **残余（不阻断；T8 t28 pass 保留）**：待 T7 收口 L1/L2（新 12 例）、T9 200%/B 视觉、T3/T9 `displayOrderHint` 文案回归 |
| **F-06** | Low（观察） | `LegacyMappingDrawer` 页脚 `scopeSummary(plan.length, totalItems)` 在 legacy 初始加载/失败且 `totalItems` 兜底为 0 时显示「本次将处理 0 项 / 共 0 项历史值」；非列表 total 假 0，但加载中可见 0 语义可能被误读 | **T6R t27 已修**：表格分页在 `legacy.isLoading || legacy.error || !legacy.data` 时为 `false`；页脚 `isLoading → t.loading`（“正在加载”）、`error/无数据 → t.legacy.loadFailed`（“存量值加载失败，请重试”）、仅成功有数据才 `scopeSummary`；**未新增 copy 键**（复用 t14 既有键）；新 E2E 12 例之一「映射页脚加载/失败不显示‘共 0 项’」；**T8 t28 复核** | **已关闭（T8 t28 复核 pass）** |

#### 2.11.1 T6R t27 修复登记（2026-12-17；未关闭，待 T8 t28；`DECISION_LOG` P23-33）

- 输入：T6R `.local/evidence/p23/t6r/wave3.md` §6（t27；针对 `review-t6r-wave3.md` F-01/F-02/F-03/F-04/F-06）；T6R 未 commit/push；未跑 build/完整 E2E/L3。
- **声明路径限制**：t27 repair work order 的 inScope/声明文件仅含 `custom-field-table.tsx`、`numbering-rules.tsx`、`legacy-mapping-drawer.tsx`、`configuration-p23.spec.ts`（及 `tsc-web.log` 等证据）；`custom-field-editor.tsx`、`dictionaries/copy.ts`、`apps/web/tests/configuration-p23.test.ts` 不在声明清单（apps/web 200 文件 cap），修改会以 `undeclared` 拒绝。因此 **`CustomFieldEditor` 组件内部 `useIsAdmin` 防御未落地**（改用表格入口+渲染门禁达到“operator 不出现编辑按钮/不打开编辑器”）；copy 键复用 t14 既有键；F-03 未新增单测（既有 t14 mixed-dateKey 断言 + 新 E2E 覆盖）。**如 T8 t28 认为需组件级防御，由 captain 另派小任务或扩 scope；T1 不扩大范围。**
- **F-01**：`custom-field-table.tsx` actions 列仅 `admin &&` 渲染「编辑」、保留「详情」；编辑器挂载 `{(creating || editing) && admin && <CustomFieldEditor … />}`；`configuration-p23.spec.ts` operator 用例补有数据行阶段（`fieldsHasRow=true` → 行含「仓管字段」、有「详情 仓管字段」、无「编辑 仓管字段」/「停用 仓管字段」、无「新增字段」、有只读说明、点详情只读 region）。
- **F-02**：字段用例 4 处 row 选择器改 `page.locator('tr.ant-table-row').filter({ hasText: longKey })`（排除展开行）；保留 40 字符键、`0 位（整数）`、`更新时间`、三规则、详情 region 断言，不弱化。
- **F-03**：非共用表「日期规则」列 `formatBusinessDate(row.dateKey)` 为主 + `t.dateHint` 次级（列宽 220 / `scroll.x=1020`）；`numbering-state` 仍返回 null（标题“业务日期待核实”、不合并共用规则）；新 E2E「dateKey 不一致逐行显示实际日期且不合并规则」（RK 20261216 / CK·GZ 20261217）。
- **F-04**：`npx tsc --noEmit -p apps/web` 19:54:52 覆盖 `tsc-web.log`（`# command`/`# at`/`EXIT_CODE=0`）；`preflight-final.log` 19:55:17 `EXIT_CODE=0`；`unit-web-final.log` 18/18 pass `EXIT_CODE=0`（19:55:15）；报告 §3.1 引用已更新。
- **F-06**：分页在加载/失败/无数据时 `false`；页脚 `t.loading`（“正在加载”）/`t.legacy.loadFailed`（“存量值加载失败，请重试”）/成功有数据 `scopeSummary`；未新增 copy 键；新 E2E「映射页脚加载/失败不显示‘共 0 项’」。
- **验证（T6R 本地自测，非最终 L2）**：`npm run check:preflight` `EXIT_CODE=0`（19:55:17，typecheck api/web/scripts、copy 新增 0、token 新增 0、hover-tooltip 0）；`npx tsc --noEmit -p apps/web` `EXIT_CODE=0`；`npx tsx --test apps/web/tests/{configuration-p23,master-data-p23,system-web}.test.ts` 18/18 pass `EXIT_CODE=0`；**新 `configuration-p23.spec.ts` 现 12 例（新增 operator 有数据行、不一致 dateKey、映射页脚 loading/failed 三组）未由 T6R 运行**，待 T7 在收口工作区执行并记录 SHA/exit。
- **状态**：**F-01/F-02/F-03/F-04/F-06 待 T8 t28 复核，不提前关闭**；F-05 由 T7 最终 L2/T3/T9 覆盖；共享 `components/**`/API/契约/迁移/docs/catalog/路由/权限/写链零改不变；T6R 未跑 build/完整 E2E/L3；T1 只改 docs 与 `.local`。

#### 2.11.2 T8 t28 复核（pass）结论（2026-12-17；`DECISION_LOG` P23-34）

- **Verdict：pass**（无阻断 finding；保留 1 条 Low residual 与 T7/T9 验证项）。复核 t27 的 F-01/F-02/F-03/F-04/F-06：
  - **F-01 关闭**：`CustomFieldTable` actions 仅 `admin &&` 渲染「编辑」（`:261-269`）、保留「详情」；编辑器挂载 `(creating || editing) && admin`（`:433-434`）；operator 无法打开编辑器；E2E operator 有数据行阶段通过静态核对。**`CustomFieldEditor` 内部 `useIsAdmin` 防御未加 → Low residual**（全仓仅一处调用/当前不可打开；不阻断、无需另派；如需组件级防御另开）。
  - **F-02 关闭**：字段用例 4 处数据行选择器 `tr.ant-table-row`（`:619/641/649/661`）；完整键/0 位/更新时间/三规则/详情 region 断言保留未放宽。
  - **F-03 关闭**：非共用表日期列 `formatBusinessDate(row.dateKey)` 为主 + `dateHint` 为辅（`:117-130`；列宽 220/`scroll.x=1020`）；新 E2E 三类不同 dateKey（`:738-783`）断言标题“业务日期待核实”、无共用 aside、逐行日期可见；既有 mixed-dateKey 单测继续。
  - **F-04 关闭**：`tsc-web.log`（19:54:52）、`preflight-final.log`（19:55:17）、`unit-web-final.log`（19:55:15/19:56:59）均带 command/at/`EXIT_CODE=0`；t28 再只读运行 `npx tsc --noEmit -p apps/web` exit 0；旧 4 条 TS7053 不再出现。
  - **F-06 关闭**：映射 Table 加载/失败/无数据时 `pagination=false`；页脚 `t.loading`/`t.legacy.loadFailed`/仅成功 `scopeSummary`（`:369-375,428-436`）；新 E2E 12 例之一。
  - **F-05 残余（不阻断）**：新 `configuration-p23.spec.ts` 12 例 T6R 未本地执行 → **T7 收口 L1/L2**；200%/B 视觉 → **T9**；`dictionaryCopy.displayOrderHint` 变长 → **T3/T9 回归**；`configuration-p23` 已由 T7 登记 impact-map（3 处）。
- **范围复核**：t27 仅改 `custom-field-table.tsx`、`numbering-rules.tsx`、`legacy-mapping-drawer.tsx`、`configuration-p23.spec.ts` 及证据日志（与声明路径限制一致；`custom-field-editor.tsx`/dictionary copy/单测未改）；无共享 `components/**`、API/契约/迁移/docs/路由/权限/写链变更。
- **发布判定**：t27 修复满足 t23 F-01/F-02/F-03/F-04/F-06 当前验收；无需再修复即可交 T7 收口 L1/L2（新 E2E 12 例与 200% 仍需 T7/T9 实跑）；component 内部防御作为 Low residual 记录，不改变 pass。
- **状态**：**T6R Wave 3 评审通过（T8 t28 pass）**；F-01/F-02/F-03/F-04/F-06 关闭；F-05 残余/T7/T9/T3 待办保留；T6R 代码已随候选 `8a21d449` 由队长提交（与 T3/T5/T2 handoff 一并）；T1 只改 docs 与 `.local`；不写验收/L3 通过。

**其他归属**：T3 的 p5-3 属 T3；impact-map 属 T7；T2 handoff 属 t24（待 t26）；`dictionaryCopy` 保留 T3 使用全部键、仅 `displayOrderHint` 与 `nameLocked` 文案值调整（`nameLocked` 与后端停用同名不可创建一致，纠正旧文案）；无新路由/侧栏/角色/权限点，`useIsAdmin`/API 权限未改。**T8 t28 复核 pass：F-01/F-02/F-03/F-04/F-06 已关闭；F-05 残余不阻断；`CustomFieldEditor` 内部防御记为 Low residual；不写验收/L3 通过。**

### 2.12 18 项最终结果与残余（2026-12-18 收尾，T1 t39）

> 依据：§2 各 MC 复核、T8 t18/t22/t26/t28/t33/t34/t37/t41 复核 pass、T7 L2（t38/t42）、T9 t30/t43 审计（PG=0）、T6R/T3/T5/T2 实现与自测。“已关闭”= 整改/实现/测试/独立复核/视觉审计已过；**用户验收未执行，不写验收通过**。

| MC | 最终结果 | 关闭依据/残余 |
|---|---|---|
| MC-01 | 已关闭 | S2 联系人投影统一；K3/K4；T8 t18 pass；T3/T2 实现 |
| MC-02 | 已关闭 | K2 计数/指纹/显式超限/1,000–1,001/P23-24 bulk 256KB；T6R 映射 B；T8 t22/t28 pass |
| MC-03 | 已关闭 | 查码状态机/81 字符不截断/慢请求/422；T8 t26 pass；T9 aligned |
| MC-04 | 已关闭 | 版本守卫/换货主 `key`/`refreshAll`/gate；T8 t26 pass |
| MC-05 | 已关闭 | 分类精确匹配/补查名称/选择器服务端检索/导出；T8 t22 pass；残余 F-07（05 未加 `categoryName`，T3 按已见编码补查，停用 200/软删 404→分类待核实） |
| MC-06 | 已关闭 | 批次抽屉 B/商品上下文/空态；T8 t22 pass；T9 aligned |
| MC-07 | 已关闭 | 搜索字段/`ref` 不展示/导出校验；T8 t18/t22 pass；Low：导出禁用 Tooltip 焦点、owner-capability 标题取 baseline、`refreshLatest` 极端竞态、批次抽屉去默认 X |
| MC-08 | 已关闭 | 字典 B/受控搜索/排序交后端/二次确认/下拉；T8 t28 pass；PG-1 closed t43 |
| MC-09 | 已关闭 | 缓存/重名三类/质量口径；T8 t22 pass |
| MC-10 | 已关闭 | 客户/货主 1280 状态+电话+3 键、列宽 976、无横滚；T8 t22、T9 t30/t43 |
| MC-11 | 已关闭 | 导出标准列/20,000/后端校验；T8 t18 pass |
| MC-12 | 已关闭 | 草稿保护/409/1,000 上限/分页/跨页；T8 t18/t22/t28 pass |
| MC-13 | 已关闭 | 管理目录 B/发布确认/两范围/旧全局；T8 t26 pass；T9 aligned |
| MC-14 | 已关闭 | 轨迹 v1/v2/版本/ISO 时间/回焦；T8 t26 pass；T9 aligned |
| MC-15 | 已关闭 | 导入原因列/折叠/摘要/错误行；T8 t22 pass；T9 aligned |
| MC-16 | 已关闭 | 查码首屏 1280 输入/结果在视口（T9 MC-16 closed）；T8 t26 pass |
| MC-17 | 已关闭 | 字段 7 列/URL 六参数/编号 `dateKey`/去 B10；T8 t28 pass；AD-7 残余（dateKey 22px，不阻断） |
| MC-18 | 已关闭 | 空/错/加载/权限/键盘/焦点；S1/S3；T8 t22/t28 pass；Low：`CustomFieldEditor` 内部防御未加（当前唯一调用受门禁）、Tooltip 仅 hover 等 |

- **A-01**：已关闭（overview `gate.allowed`；T5 三入口守卫；T8 t26 pass；A-01 未放宽；`p5-3` 为 test-only 夹具）。
- **S1**：已关闭（当前范围：联系人抽屉写入口按角色；T3/T8 t22 pass）。**S2**：已关闭（默认启用优先，否则最早启用；缺联系人=无启用联系人；T8 t18 pass）。**S3**：已关闭（加载/失败不闪 0；T8 t22/t28 pass）。
- **G-01**：**不纳入 P23**（既有规格缺口 + 后续项；最终用户报告单列；不写已解决；不作为上传拒绝条件）。**G-02**：不纳入（既有缺口；不伪造/不冒充）。**G-03**：现状注记（目录关闭查询 422 保留）。
- **M-01**：已关闭（不按前缀推断；按货主配置编码列→同货主 `external_code`；同码跨货主可映射不同商品；无编码列/未匹配=未映射仅参考重量；legacy 只读；T5 Wave 4 文案/回归；T8 t26 pass）。**映射机制不变；新映射/迁移/全量增量/Excel 方案未实现、待用户/设计确认。**
- **F 项/评审/R2**：T8 t11 → T2 t17 → T8 t18 pass（F-01 旧幂等结果 ISO、F-02/F-03/F-04/F-05 等）；T8 t20 → T2 t24 + T5 t25 → T8 t26 pass（F-01 handoff ISO、F-02 候选状态、F-03/F-04、F-05、F-06 证据）；T8 t23 → T6R t27 → T8 t28 pass（F-01 operator 字段页、F-02 E2E strict、F-03 dateKey、F-04 tsc 日志、F-06 页脚；组件级防御记为 Low residual）；T3 t21 → T8 t22 pass；T3 t36 → T8 t37 pass；T6R t40 → T8 t41 pass；T9 t43 PG=0。
- **Waves**：W0–W5 完成；T2/T3/T5/T6R 实现与评审通过；T7 最终 L2 通过（t38 等效 136/136、31/31；t42 39/39）；T9 审计 t43 PG=0；**L3 未执行**。
- **残余/用户决定项（不阻断本次 L3；送用户知悉）**：AD-1（F-08 1280=7 行 vs 目标 9；硬门槛 ≥8/≥6 达标；如用户坚持 9 行另议，不缩字号/隐藏列）；AD-6（200% 字段/编号 1280 横滚 1088/404；如用户要求零横滚另议）；AD-7（dateKey 不一致 22px）；AD-2…AD-5 可接受偏差；L-1 已关闭（随 PG-1 修复），L-2…L-8 残余；F-07（05 未加 `categoryName`）；`CustomFieldEditor` 内部防御未加；导出禁用 Tooltip 焦点/owner-capability 标题/`refreshLatest` 竞态；**凭据事件待用户**；**用户验收未做**；**合并/推送/预览/迁移需用户批准**；**新映射/迁移/全量增量/Excel 方案未实现**。

## 3. 页面/组件验收矩阵

> 状态列在 Wave 5 收口按证据回填；当前全部“待实现/待验证”。双宽 = 1440×960 与 1280×800；截图/量测落 `.local/evidence/p23/**`。

### 3.1 基础资料 `/master-data`

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| MD-01 | 六页签 A 布局与密度 | 六页签名称/顺序/启用数；全宽列表（无右侧 320 常驻卡）；状态紧跟名称；常用操作在表内、低频进“更多”；页头紧凑且唯一主操作「新增…」；保留列设置/分页/列偏好；**商品列表 1440×960 首屏完整可见行 ≥8、1280×800 ≥6（目标 10/9）；客户/货主 1440/1280 同屏状态+电话+关键操作；各页无页面级横滚；其余按关键信息/操作可达；T9 独立复评** | 待实现 |
| MD-02 | 质量条 | 标“全档案”+生成时间；四项与三类重名拆分；有筛选/无权限/失败态规则（MC-18）；`min-height` 可换行；点击跳转重置无关筛选；汇总失败不阻断列表 | 待实现 |
| MD-03 | 跨资料搜索 | 受控输入生效；下拉显示“共 N 条，展示前 M 条”；同名补货主/规格/外部编码（不显示 `ref`/UUID，且 `ref` 不进 DOM/导出/日志）；点选定位到正确页签/记录（商品用 `ref`；**车辆用 keyword/name 车牌，不返回/不显示 ref**）；外部来源重置第一页；导出条件与列表一致 | 待实现 |
| MD-04 | 商品页签 | 分类精确匹配与“分类待核实/未分类”（MC-05）；列宽 1280 不遮挡（MC-10 适用页）；批次行操作；质量筛选；外部编码/包装/单位/更新时间列设置保留；导出文案（MC-11）；首屏行数 ≥8/≥6（目标 10/9） | 待实现 |
| MD-05 | 分类/仓库/车辆页签 | A 布局；车辆来源/状态/列设置；空态引导区分权限/筛选/失败；停启用/引用摘要（480 确认、失败可重试）；长文可读 | 待实现 |
| MD-06 | 客户/货主页签 | 列顺序/宽度（MC-10）；收送货档案抽屉（联系人/默认联系人/停用再确认；operator 按角色隐藏写入口 S1）；货主作业设置入口与抽屉（MC-12）；不展示货主编码；同名区分；状态+电话+关键操作同屏 | 待实现 |
| MD-07 | 批次抽屉 B | 标题/上下文（MC-06）；720px；筛选/列/导入/新增/编辑/停用；等级说明；关闭回原列表/页码；旧深链兼容 | 待实现 |
| MD-08 | 收送货档案与联系人 | 抽屉/表单/默认联系人/停用二次确认；新建/编辑后失效汇总/搜索/列表（MC-09）；联系人缺/有权重口径一致（MC-01）；**S1 按角色隐藏写入口；S2 列表联系人列=默认启用优先否则最早启用** | 待实现 |
| MD-09 | 货主作业设置 | 标题货主+生效版本；吸底差异与“保存并生效”；dirty 关闭/载入历史保护；`baseRevision` 冲突保留输入；版本历史/分页保留 | 待实现 |
| MD-10 | 商品/档案/车辆/批次表单 | 表单分组/校验/错误定位/草稿保护；商品四类字典下拉（MC-08）与新建字典项返回；货主锁定；0 位等字段语义不变；不显示内部键 | 待实现 |
| MD-11 | 导入 | 6 类导入模板/预览/确认/错误行 CSV；预览后折叠选文件区、原因列最小宽（MC-15）；`valid+error+skipped=total`；全错禁确认；货主无编码列；24h 过期/幂等保留 | 待实现 |
| MD-12 | 导出 | 文案与标准列（MC-11）；全部命中/去分页/列偏好不影响/上限 20,000/422；货主无编码；跨页一致 | 待实现 |
| MD-13 | 停用/引用 | 480 确认弹窗、摘要只读、失败可重试；422 权威；不预禁用；撤销后不写入 | 待实现 |
| MD-14 | 1280/1440 几何与稳定性 | 页面零横滚、表内横滚；操作列固定不遮挡；勾选/展开/分页无位移；长文换行；**S3 加载/失败不闪“共 0 条”**；200% 文本缩放（P23 范围；T9/T7 probe 记录） | 待实现 |

### 3.2 业务配置 `/configuration`

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| CFG-01 | 业务字典 B | 左侧四类分类（窄屏分段）；“所有货主共用”与停用说明；列表列/排序/使用次数/状态/备注/操作；启停二次确认；无删除；被引用只能停用；旧库 409/权限 403/失败重试 | 待实现 |
| CFG-02 | 字典抽屉/选择器 | 新增/编辑抽屉 480；排序默认后端整类末位（MC-08）；被引用名称锁定；加载/失败分开；文案与 API 重名规则一致；切停用二次确认；商品表单下拉与新建返回 | 待实现 |
| CFG-03 | 存量值映射 B | 840 抽屉；**默认全部保留**；停用目标不可选；计数文案与 `affectedProductCount`/`newOptionCount`；预览指纹/409 冲突；二确认；1,000 上限提前报告（MC-02/MC-12）；**1,000 动作可提交（bulk 256KB）、1,001 显式 422（非 413/ZodError/500）** | 待实现 |
| CFG-04 | 字段配置 B | 列合并分组（使用对象/标签与键/数据格式/业务规则/排序/状态/操作）；更新时间进详情；0 位与未设置；新增/编辑/停用；导出字段清单；**URL 白名单六参数（含 `pageSize`）校验消费、清空清 URL、非法页码回退**（MC-17） | 待实现 |
| CFG-05 | 单据编号规则 B | 下一号前置；三类共用规则（仅相同规则时合并）；只读+刷新预览；发布时间/“未占用”（`preview` 非空）与“不可预览”（`previewError`）区分；刷新失败保留上次成功规则与业务日期 `dateKey`；无 B10；无编辑/PUT（MC-17） | 待实现 |
| CFG-06 | 空/错/权限/键盘 | 四态互斥；operator 只读不引导新增；失败重试；**S3 加载/失败不闪“共 0 条”**；质量/长文/键盘/回焦（MC-18）；旧库 409 提示 | 待实现 |

### 3.3 条码目录 `/catalog`

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| CAT-01 | 货主选择/版本摘要 | 必选不预选；`?owner=` 保持；摘要合区显示 vN/有效条码/规格/发布检查/发布状态/发布时间；`publishedAt` 缺失显示“发布时间待核实”（后端已提供，前端展示）；**A-01：owner 停用/目录关闭/门禁阻断时 `gate.allowed` 为 false，不显示“已放行”**；无版本/零条/关闭/停用/失败/未核实各态；未选货主刷新禁用 | 待实现 |
| CAT-02 | 精确查码 B | 输入与结论并排；草稿/已提交分离（四态）；改码失效、清空待查、同码显式重查、**81 字符保留原文+上限提示+0 请求（不静默截断）**、失败保留输入且隐藏旧命中、乱序守卫、其他货主 422（已正确，不回归）；目录搜索不 autoFocus；结果带货运主/vN/完整码身份 | 待实现 |
| CAT-03 | 版本一致性 | 仅 `result.version.versionId === overview.current.versionId` 且 `result.version.revision === overview.revision` 且货主一致才关联 vN；不一致提示重新查询并停旧重量/导出（不得带隐藏 `versionId`）；刷新/换货主 `key` 重置/发布失效；刷新失败不显示旧“已放行” | 待实现 |
| CAT-04 | 目录搜索/规格分组 | 搜索独立分页 50/100/200、导出筛选命中；规格分组默认折叠、接口只带货主；**G-01 同规格偏离 >10% 标黄不纳入 P23（既有规格缺口，不宣称实现/已解决；不新增猜测）**；版本变化失效 | 待实现 |
| CAT-05 | 条码轨迹 | 每行上传/发布时间（**K1b ISO + `listTime`，不再差 8 小时**）/中文状态/`ownerVersionNo`（缺失“版本号待核实”）；首末按 `ownerVersionNo` 区分；重量千克格式（差异/交接一致）；legacy 语义；关闭回触发点（MC-14/MC-18） | 待实现 |
| CAT-06 | 管理目录 B | 960 抽屉 `?manage=1`；固定章节/窄宽回退；上传候选/候选差异/发布/放弃/重建/版本历史/交接/旧目录；权限动作按现状（MC-13）；**A-01 入口守卫：停用/关闭/门禁阻断时上传/复制/发布禁用并说明** | 待实现 |
| CAT-07 | 发布确认与候选语义 | 确认显示货主/原版/目标版/增减/变更（原版 vN 用现有只读接口，不显示内部 ID）；基准变化提示“需重建候选”并禁用；候选不改当前查询；失败不覆盖当前目录；CAS/门禁/幂等保持；空候选保留确认 | 待实现 |
| CAT-08 | 交接范围（不改权限） | 明示「本货主候选交接证据（基准版本，只读展示）」「全局设备交接（不按货主隔离，含现有动作）」；现有交接动作/权限零变化；未登记设备不编造；不显示实时覆盖率/离线队列；不伪造登记时间（G-02）（T8 diff 核对） | 待实现 |
| CAT-09 | 旧全局目录 | 只读查看/回放/下载原文件；复制为所选货主候选（不猜、不删、不改码）；不改旧全局当前版 | 待实现 |
| CAT-10 | 首屏与双宽 | 1280 完整码框与结果在首屏（**T5 基线：input top 788/bottom 810、卡 bottom 932、搜索 top 948 未达标**；记录 y/底边）；1440 并排/1280 容器不足纵排；长码换行；页面零横滚；阻断/查码结果可区分；停用/关闭时 A-01 标签/入口一致（MC-16/A-01） | 待实现 |
| CAT-11 | 多货主条码→商品映射（M-01） | 不按条码前缀/位置推断商品；归属仅按该货主配置“商品编码列”值→同货主 `external_code` 匹配；同一完整码可跨货主映射不同商品；缺商品编码列/未匹配=未映射（仅参考重量/预填，不猜 `003`）；legacy 只读、不用于新上传/当前归属、复制候选不继承旧归属；文案/旧全局标注可见；回归见 §2.6/BC-14；不改映射机制/权限/迁移/契约 | 待实现/待验证 |

### 3.4 共享组件与跨页

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| SHR-01 | 列表表格/列设置 | 受控筛选/显式生效；列偏好 key 不变；无内容列不渲染；勾选/批量不位移；分页/总数一致 | 待实现 |
| SHR-02 | 抽屉/弹层/草稿保护 | dirty 检测、Esc/遮罩/关闭确认、取消返回、焦点回触发点、冲突保留输入、吸底唯一主操作 | 待实现 |
| SHR-03 | 空/错/加载/权限 | 四态互斥、重试、只读说明、**不闪 0（含列表 total S3）**、不隐藏必要功能；运营/管理员权限分支保持；operator 无联系人写入口（S1） | 待实现 |
| SHR-04 | 文案与中文 | 业务中文；不显示库值/UUID/内部键/追踪号/货主编码；状态不全靠颜色；文案表集中；L0 文案扫描 0 新增 | 待实现 |
| SHR-05 | 可访问性与 200% 缩放 | 可访问名称带业务名；键盘可达（方向/F2/Tab/Esc/回焦）；长中文/200% 缩放不破版（P23 范围验收；T7/T9 probe + 手动步骤，不新增专门 E2E；不改全站标准） | 待实现 |
| SHR-06 | 依赖与 token | 无新 UI 库/字体/依赖；颜色/间距只用 token；16px 线性标题图标；官方组件优先 | 待实现 |

### 3.5 文档与不变量

| ID | 验收项 | 判据/方法 | 状态 |
|---|---|---|---|
| DOC-01 | 规格/台账同步 | `P23_SPEC`/`P23_ACCEPTANCE`/`DECISION_LOG` P23-1…P23-56/`IMPLEMENTATION_PLAN` P23/`PRODUCT_MASTER`/`TEAM_TEST_GOVERNANCE` §29/`MASTER_DATA_SPEC` §16/`PAGE_REDESIGN_SPEC` P23 段/`MASTER_CONFIG_TEAM_ALIGNMENT` §7/`CATALOG_PAGE_SPEC` §19/`NUMBERING_SPEC` §8/`WEB_UX_SPEC` §14.16 注记/`P11_ACCEPTANCE` P23 注记一致；历史行只增不删 | Wave 0 收口补充已同步（2026-12-17）；后续收口继续维护 |
| DOC-02 | 验收/L3 边界 | 不预写验收/L3 通过；子批只 L0/定向/L1/L2；P22+P23 合并候选一次完整 L3（**T7 唯一执行者**）；`apps/web/tests` 补充定向由 T7 记录（不改 `npm run test`）；impact-map 由 T7 唯一拥有；失败/重跑/FL 例外/候选冻结按 §7；合并/推送/预览/迁移另行批准 | Wave 0 已遵守（未跑测试/构建/E2E/L3；未 commit/push）；Wave 1 进行中 |
| REL-01 | 不变量实测 | 40/15/23/7；迁移 122/61/最新 061（无新迁移）；无新路由/菜单/权限/角色/写接口/依赖；权限矩阵（含交接动作）零变化；`apps/api/migrations` 零 diff；P22/P21/P20/P12/P11 历史结论未改 | 待 Wave 5（T7/T8 diff 核对） |
| REL-02 | 契约/OpenAPI 一致 | K1（含 K1b 时间 ISO）/K2/K3/K4 增量字段按 §6（K2–K4 可选字段、K2 指纹/`newOptionCount`/`MASTER_OPTION_PLAN_TOO_LARGE`、`ref` 不展示、车辆不返回 `ref`）；**F-04：`/master/options/legacy/preview` 生成物不得声明仅 apply 的 `expectedFingerprint`（T2 拆 schema 或注明「preview 忽略」）**；`npm run openapi` 生成物与契约一致、随实现提交；无新端点/权限/迁移 | 待 T2 t17 + T8 t18 |

## 4. 业务正确性验收

> 与页面矩阵分开验收；以下为必须成立的业务语义与不变量（证据落 `.local/evidence/p23/**`，测试/命令/数字不进 Git）。当前全部“待验证”。

| ID | 业务正确性项 | 判据/方法 | 状态 |
|---|---|---|---|
| BC-01 | 缺联系人/质量口径 | 三行样本两组只返回缺行；汇总/列表/总数/CSV 同源；有启用联系人后移出（MC-01/MC-09） | 待验证 |
| BC-02 | 存量映射语义 | 只改商品四列、不自动合并/不丢弃；停用目标不可选；计数/指纹/409 冲突；1,000 上限；成功/失败回执与前后统计；**请求上限（P23-24）：合法 1,000 动作可提交（bulk 256KB 路径），1,001 服务层 422 `MASTER_OPTION_PLAN_TOO_LARGE`，非 413/ZodError/500；不改其他接口/限流策略** | 待验证 |
| BC-03 | 查码正确性 | 只查该货主当前版；完整码精确、1–80 位、不截断/不归一/不前缀；其他货主 422；未命中不猜测；不写库存/扫码事实/审计 | 待验证 |
| BC-04 | 版本/发布语义 | 版本号=货主内 vN；候选期间查当前版；发布 CAS/门禁/整版原子/幂等/失败不覆盖；放弃/重建/复制旧版不改历史；legacy 只读 | 待验证 |
| BC-05 | 批次/等级 | 批次身份=货主+商品+批号；批次抽屉锁定当前商品；等级随批次在单据行/桶层记录、不在批次档案另造；模板无等级列 | 待验证 |
| BC-06 | 分类/导入/导出 | 分类单选精确；导入只新增不更新 `valid+error+skipped=total`；导出筛选结果全部命中、标准列、20,000 上限/422；货主无编码 | 待验证 |
| BC-07 | 字典/编号 | 四类全局（不按货主隔离）；同类型同名唯一；停用不重写商品原值；编号只读、预览不占号、刷新不改计数器、无 PUT、不猜号 | 待验证 |
| BC-08 | 权限/交接 | admin/operator 矩阵不变；交接动作/权限零变化；operator 无新增引导；审计/原始数据保护不变 | 待验证 |
| BC-09 | 写链/不变量 | 不改库存/单据/盘点/关账/备份/编号发号/导入确认写链；迁移/路由/侧栏/权限/角色零新增；无新依赖 | 待验证 |
| BC-10 | 运行时/测试证据 | L0/定向/L1/L2 子批证据；T8 评审；T9 设计审计；合并候选 L3（§7） | 待验证 |
| BC-11 | 门禁/入口一致（A-01） | owner 停用/目录关闭/门禁阻断时 `overview.gate.allowed=false`；前端入口按原因禁用并说明；后端 422 仍最终权威；权限/动作/写链不变；API + E2E 证据 | 待验证 |
| BC-12 | 联系人投影与权限（S1/S2） | operator 无联系人写入口（API 仍 admin-only，权限不变）；列表联系人列=默认启用优先否则最早启用，与质量/导出/搜索一致；缺联系人=无启用联系人；1 个启用非默认联系人不误报缺 | 待验证 |
| BC-13 | 测试构成与证据边界 | `npm run test` 保持不含 `apps/web/tests`（不改脚本）；T7 在 L2/最终候选补跑 `npx tsx --test apps/web/tests/*.test.ts` 并记录；impact-map 由 T7 唯一维护（补 4 处既有缺口、新 spec 显式登记、`catalog-*` 仅目录套件）；T7 为最终合并候选 L3 唯一执行者；**F-06：T2 日志 exit code 缺口/回归批 1–2 非最终状态 → T7 在 Wave 1 收口 L2 最终状态重跑受影响面并记台账（不夸大已验）**；证据只落 `.local` | 待验证 |
| BC-14 | 多货主映射正确性（M-01） | 前缀 `003` 不自动命中；同码两货主映射不同商品且互不覆盖；缺商品编码列→全部未映射、只显示参考重量，不猜 `003`；不自动建商品/批次；legacy 只读、不用于新上传/当前归属，复制候选 `product_id`/`source_product_code` 为空；跨货主商品整版拒绝保持；T5 回归证据落 `.local` | 待验证 |

## 5. 三方视觉对照（历史 / A / B）

> 对照材料：历史图为 `master-config-review/2026-12-16/*/archive|prior|detail` 顶部裁片（12 月 11 日/15 日历史浏览器结果；本轮审查仅到登录页，无新目标页截图）；A/B 为 `*/design/*` 静态设计稿（1280×800、1440×960）；试用户原型 `gallery.html`/`prototype.html`（`.local/evidence/p23-readonly-*.png` 为本地只读渲染）。**用户 2026-12-17 选定方向：基础资料六页签 A；批次抽屉 B；业务配置四块 B；条码目录查询与管理目录 B。** 参考为意图，非像素稿。

**首屏/密度门槛（队长 2026-12-17 决定，T9 独立复评；T7 提供量测数据）**

- 商品列表：**1440×960 首屏完整可见行 ≥8；1280×800 ≥6**（A 方案目标 1440 10 / 1280 9；不得低于 8/6）；不得缩字号、隐藏必要列或删内容换密度。
- 客户/货主：1440 与 1280 初始位置（`scrollLeft=0`）均须**同屏看到状态、电话与关键操作**，不被右固定操作列遮挡；客户列宽 152/132/80/100/124/178/210（操作 210）、货主 184/80/108/128/236/240（操作 240），合计 976。
- 各页无页面级横向滚动；其余页签按首屏关键信息/操作可达判定，不硬造行数。
- 条码查码：已选货主时完整码输入框与结果（命中/未找到/待查/冲突）全部在 1280×800 首屏内；**T5 当前基线：input top 788/bottom 810、查码卡 bottom 932、搜索卡 top 948（未达标）**；实施后记录 y/底边。
- 质量条 `min-height` 可换行；导入原因列最小宽 240；200% 文本缩放为 P23 范围验收（T7/T9 probe + 手动步骤，不新增专门 E2E）。
- **基线/三方对照必须用 T9 Wave 0 真实 1440/1280 截图（已完成 170 张/26 场景；`.local/evidence/p23-baseline/`、`.local/evidence/p23/t9/baseline.md`）与实施后真实截图**；历史图与 A/B 静态稿仅作意图参考，不作验收证据；具体测量由 T9 独立复评。

| 场景 | 历史对照（P11/12-15 图） | A | B | 采用方向与实现要点 |
|---|---|---|---|---|
| 商品 | `master-data/detail/master-products-1280-top.png`（首行约 y=485，1280 可见约 6 行） | `master-data/design/products-A-1280/1440.png`（全宽、首行约 y=395、1280 可容 9 行、低频筛选进更多） | `.../products-B-*`（右侧常驻卡，窄屏压缩） | **A**；保留列设置/同名核对提示；状态/分类列可读 |
| 分类/仓库/客户/货主/车辆 | `master-data/detail/master-{categories,warehouses,customers,owners,vehicles}-*-top.png` | `.../{categories,warehouses,customers,owners,vehicles}-A-*.png` | `.../{...}-B-*.png` | **A**；状态紧跟名称；客户/货主按 MC-10 列宽；仓库保留可复制辅助编码；货主无编码 |
| 商品行·批次抽屉 | `master-data/detail/master-batch-drawer-1440-detail.png`（空态只属单商品却可改选） | `master-data/design/batches-A-1440.png`（手选） | `master-data/design/batches-B-1440.png`（复用本次选择、标题带货运主/商品） | **B**；复用 `initialOwnerCode`/`initialProductId`/`lockParties`；空态“该商品暂无批次” |
| 业务字典 | `configuration/detail/configuration-dict-{1280,1440}-top.png` | `configuration/design/dictionaries-A-1280.png`（横向分段+宽表） | `configuration/design/dictionaries-B-1440.png`（左侧四类分类+右表+共用/停用说明） | **B**；窄屏分类收回为横向分段；文案按 CFG-01/02 |
| 字段配置 | `configuration/detail/configuration-fields-*-top.png`（空表 13 列） | `configuration/design/fields-A-1440.png` | `configuration/design/fields-B-1440.png`（按业务含义合列） | **B**；列分组与更新时间进详情；空态规则按 MC-18 |
| 单据编号规则 | `configuration/detail/configuration-numbering-1440-top.png` | `configuration/design/numbering-A-1440.png` | `configuration/design/numbering-B-1440.png`（下一号前置+共用规则） | **B**；仅三类规则相同时合并说明；不把预览当承诺号 |
| 存量值映射 | `configuration/detail/configuration-legacy-mapping-1440-detail.png`（空抽屉） | `configuration/design/mapping-A-1440.png` | `configuration/design/mapping-B-1280.png`（“涉及 2 处商品资料值/预计新增 1 个字典项”） | **B**；默认全部保留/停用不可选/计数/指纹/二确认按 CFG-03 |
| 条码查询（未选/未命中/命中/改码） | `catalog/detail/catalog-query-*-top.png`、`catalog/prior/p5-3-catalog-owner-*`、`catalog/prior/b1c1-p11-catalog-query-*` | `catalog/design/{unselected,query,hit}-A-*.png` | `catalog/design/{unselected,query,hit}-B-*.png`、`catalog/design/pending-B-*.png` | **B**（未选/查询/命中/改码）；未选也 B；长码换行、容器不足纵排 |
| 管理目录 | `catalog/detail/catalog-manage-*-top.png` / `archive/catalog-manage-*.png`（长滚动流） | `catalog/design/manage-A-1440.png` | `catalog/design/manage-B-1440.png`（固定章节） | **B**；差异宽表收起章节栏；960 抽屉 + `?manage=1`；范围与发布确认按 MC-13 |

- **对照记录方式**：T9 逐场景给出参考图路径、实现截图路径（1440/1280）、组件/布局证据、判定（`aligned` / `acceptable deviation` / `principle gap`）；`acceptable deviation` 写理由/影响；`principle gap` 必须修复并复评。历史图/静态稿不作为实现验收证据。
- **已知有意偏差（待 T9 确认）**：antd/ProComponents 组件语言与原型静态 CSS 的差异；真实数据行数/长文本换行；批次抽屉标题加货主/商品；管理目录章节宽度与内容密度；委托稿不含的共享组件（选择器/弹层）沿用项目既有风格。
- **禁止**：为“像参考图”引入新 UI 库/字体、随意改设计系统、像素级返工、隐藏必要功能/缩字号/造假数据凑密度。

### 5.3 T9 Wave 0 真实基线（改版前；2026-12-17 完成；`DECISION_LOG` P23-25）

- **证据**：报告 `.local/evidence/p23/t9/baseline.md`；索引/截图 `.local/evidence/p23-baseline/`（`screens/` 170 张、`screenshots.txt`、`scenes.json`、`index-a-master.json`/`index-b-config.json`/`index-c-catalog.json`/`index-e-zoom.json`、`fixtures.json`、`README.md`、`run-*.log`、`serve-api.ts`/`seed-fixtures.ts`/`baseline-*.spec.ts`）。**170 张 / 26 场景组**（1440×960 + 1280×800；客户/货主右滚 2 张为 1280 专属）；A 基础资料 5/5、B 业务配置 6/6、C 条码目录 5/5、E 质量条缩放 1/1 全部通过（exit 0）；隔离 API 4313 + 临时库 `maozhi_test_5dad4ee79ce42068fbfdc30f`（已 DROP）、Web 5176；未触碰 4311/5174 与共享/样本/生产库；未改产品/测试/docs；未 commit/push。
- **取证边界/G9 裁决（队长 2026-12-17）**：取证期间 HEAD 已到 `5fad7f31`、工作区含 T2 Wave 1 未提交 API/contracts 改动；**`apps/web` 相对 `5ba47cda` 零 diff，运行 API 进程 17:46 启动早于 17:54 起的改动且无热重载**；**裁决：接受本轮基线为 `5ba47cda` 基线证据、不重拍**。记录为环境注记（G9）；后续 Wave 5 改版后须在**干净合并候选**上用同场景/同夹具/同视口重拍（`.local/evidence/p23-visual/t9/after/` 或 T9 约定目录；先确认种子与脚本兼容）。
- **关键基线复现（供 18 项/A-01/S1–S3/三方对照）**：
  - **MC-10**：客户 1280 表 `1110/976`，状态列 `x=1056–1146` 被固定操作列 `x=1012–1232` 完全遮挡（`visibleWidth=0`）；货主表 `1090/976`，状态列 `x=956–1046` 被 `x=932–1232` 遮挡（`visibleWidth=0`）；右滚到底后状态恢复（客户 134、货主 114）；1440 两表不溢出，状态可见 92.1/93.8px。
  - **MC-16/MC-03**：概览卡 310–580、扫码卡 596–832、目录搜索 848–1496；**查码框 y=788.4–810.4：1440×960 刚入首屏底缘，1280×800 完全在首屏外**；初始焦点在目录搜索（autoFocus）；两块蓝色说明约 96px+96px；**改码未回车仍显示旧结果（DEMO-032-11/302.500 千克）**；命中/未命中/他货主 422（ONLY-B-001）已正确显示。
  - **MC-14**：发布前轨迹 1 行、发布后 2 行（302.500/330.000）版本列两行均“该货主目录版本”，无 v1/v2 区分，无上传/发布时间。
  - **MC-06**：商品行批次抽屉内点“新增批次”，货主/商品为空（未继承当前商品上下文）；空批次抽屉“该货主下暂无批次”；批次抽屉 10 列在 800px 内严重挤压、列文字竖排。
  - **MC-02**：存量映射 6 行初始处理方式**全部为“映射到已有项”**（文案却“默认保留全部历史值”）；“旧单位”目标为“旧单位（停用）”；初始预览报“1 行需要修正后才能应用 / 目标字典项已停用”；改保留后确认框“将影响 8 个商品”（使用商品数合计 9、保留 1 行后 8，未说明处/商品口径）。
  - **MC-08/MC-17/MC-15/MC-18**：字典表 1280 `scrollWidth=5323 / clientWidth=990`（500 字备注把表撑出 4333px 横滚、备注被固定操作列遮住）；新增字典默认排序按当前筛选最大+1（51）；字段表 13 列 `976/976` 不横滚但对象/标签/小数位/必填等竖排挤压、首屏约 2.5 行；编号默认含“盘点 PD 编号另属 B10”，刷新失败保留上次 RK/CK/GZ 预览（现状方向正确）；批次导入固定列 928px、原因列竖排、选文件区未折叠；**质量条 150%/200% 文本缩放换行溢出固定高 32（200% 第 2 行底 623.4 vs 条底 604，溢出 19.4px）**。
  - **MC-01/MC-09（S2）**：客户列表联系人/电话/地址列显示“—”，即使已建启用联系人（华东纺织/长名称客户/DEMO-CUST-1）；质量条 `customersMissingContact=12` 按 `party_contacts` 启用联系人计算；收送货档案抽屉可见联系人——列表/质量口径不一致。
  - **MC-07/MC-13/权限（S1/A-01）**：跨资料搜索下拉分组显示仓库/客户/货主（货主不显示编码）；管理目录章节顺序上传→版本历史→交接→旧全局、版本历史为第二层 720 抽屉、旧全局只读；候选 v2 待发布（新增 1/消失 1/重量变更 1/规格变更 1；已映射 0/未映射 6 因默认货主未配商品编码列——M-01 佐证）；发布确认框为“发布 v2 完整目录？…6 条…”，缺货主/原版/目标版/增减汇总；operator 无商品导入/新增、无客户收送货档案/编辑、无新增字典/字段/操作列、作业设置只读提示可见且无“保存并生效”；目录 operator 概览有只读提示、管理目录有上传、无发布/放弃/重建、货主选择器无“新建货主”。
- **缺口/模拟态（T9 报告 §4；均不阻断，Wave 5 重拍/审计时补）**：
  - **10 项模拟态（路由级替换/延迟，已标注，不冒充真实数据）**：商品列表/汇总 500 与延迟、字典 500 与 409、字段 500、映射空态、编号刷新失败、目录概览门禁阻断/500/延迟。
  - **9 项缺口**：G1 目录放弃/重建/重复上传/上传错误/版本对比抽屉；G2 交接有数据态/确认详情；G3 编号不可预览/容量用尽；G4 导入确认冲突/中断保留预览/全错禁确认；G5 真实旧库 058 未应用 409；G6 外部发布版本不一致/慢请求乱序/81 字符/连续同码；G7 停用筛选/引用摘要/编辑等次级交互；G8 键盘遍历/焦点返回/其余页面 200% 缩放；G9 干净 worktree 严格基线（**已裁决：接受本轮基线、不重拍**；Wave 5 改版后用干净候选重拍）。
- **三方对照安排**：改版前真实基线（本节）↔ 改版后真实页面（Wave 5 干净候选同夹具/同场景重拍）↔ A/B 方向参考（`master-config-review/2026-12-16` + `prototype.html`）；T9 产出 `.local/evidence/p23/t9/visual-audit.md`（或约定路径），矩阵含判定（aligned/acceptable deviation/principle gap）与证据；审计通过 ≠ L3 通过 ≠ 可合并。**本节只登记基线事实与指针，不写整改后视觉/验收/L3 通过。**

### 5.4 F-08 密度/双宽/关键态量测（T7 最终 L2 t29，候选 `8a21d449`；2026-12-17）

- **商品密度**：1440×960 **10** 行（硬门槛 ≥8 ✅、目标 10 ✅）；1280×800 **7** 行（硬门槛 ≥6 ✅、目标 9 ❌ 差 2，记残余/交 T9 判定）；首行 top 445、行高 49、数据行 11、页面横向溢出 0；表 scroll/client 1136/1136（1440）、976/976（1280）；未缩字号/未隐藏列。**判定：满足验收硬门槛；1280 目标未达记残余。**
- **客户/货主 1280（scrollLeft=0）**：列宽合计 976（客户 152/132/80/100/124/178/210；货主 184/80/108/128/236/240）；状态列 visible（客户 540–620、货主 440–520）；电话列 visible（客户 720–844、货主 628–756）；操作列起点 1022/992；状态/电话与操作列不相交；行内按钮 3 个可见；页面横向溢出 0；表 scroll/client 976/976 → **通过**。
- **业务配置 1280**：字典/字段/编号页面横向溢出均 0；字典表内 scrollWidth 5160/client 766（表内横滚，正常）；字典 5 行可见。
- **查码首屏**：1280（货主 S0006 v1，`ONLY-B-001`）`scrollY=0`、页面溢出 0；输入框 y=338–360；结果「512.000 千克」bottom=429；查码卡 bottom=476（≤800）；「当前目录有效」可见；1440 同几何（≤960）→ **通过**。
- **200% 文本缩放（1280，`body.zoom=2`）**：页面溢出 0；质量条高度 111.7、`scrollHeight=clientHeight=55`、`overflow: visible`、`min-height: 32` → 换行不裁切；截图 `master-zoom-200`。
- **截图 10 张**：`.local/evidence/p23/t7/final-l2/measure/screens/`（products-1440/1280、customers-1280、owners-1280、dictionaries-1280、fields-1280、numbering-1280、lookup-1280/1440、master-zoom-200；非 Git）；结果 `measure-results.json`。
- **未测/未拍**：见 §7.1（T9 t30 完整矩阵）；**T9 t30 待做**；不写视觉/验收通过。

## 6. 设计复评

- **时点/执行者**：Wave 5 组级 L3 前由非实现者 T9 执行（实现者不得给自己签视觉通过）；`principle gap` 未关闭不得进 L3/合并。
- **范围**：基础资料六页签 + 批次抽屉 + 收送货档案/作业设置 + 业务配置四块 + 条码查询与管理目录（含轨迹、交接两范围、发布确认、旧目录）。
- **必测状态/截图槽（1440×960、1280×800；落 `.local/evidence/p23*/`）**：
  - 基础资料：六页签默认/空/失败/筛选/质量条/跨资料搜索下拉/更多筛选/列设置；商品批次抽屉（有/无批次、新建上下文、导入预览）；收送货档案（联系人/默认/停用再确认）；货主作业设置（当前版本/差异/历史/关闭确认）；导入错误行（1+2/2+1/全错）；导出文案与提示。
  - 业务配置：字典四类（含筛选 KG 后新增）、加载/失败/旧库 409/停用确认；映射（全保留/有改动/停用目标/409/1,001 上限）；字段配置（空/有数据/旧链接过滤/长键）；编号（正常/刷新失败/未占用/不可预览/跨日）。
  - 条码目录：未选/已选；查码待查/命中（300.000 千克、v1）/改码失效/未命中/失败/版本变化/其他货主 422；搜索分页/规格分组；轨迹多版/legacy；管理目录各章节/差异宽表回退/发布确认/放弃/重建；交接两范围（admin/operator、有/无记录、未收齐）；旧全局目录只读/复制候选。
- **输出**：`.local/p23-visual-audit.md`（逐场景 aligned/acceptable deviation/principle gap + findings/severity）；摘要 `.local/evidence/p23/t9/`；仓库内只登记结论与指针；截图不进 Git。
- **复评**：修复 `principle gap` 或高优先级 finding 后由 T9 复评（新 SHA/新截图）；复评只关对应项，不把历史已通过项重开；审计通过 ≠ L3 通过 ≠ 可合并。

### 6.1 T9 Wave 5 视觉/可访问性/设计理念审计（t30，2026-12-17）——**needs_revision；principle gap=1（PG-1）**（`DECISION_LOG` P23-46）

- 输入：T9 `.local/p23-visual-audit.md`、`.local/evidence/p23/t9/audit.md`；162 张 after 截图 `.local/evidence/p23-visual/after/`；HEAD `f9fc102e`（代码 `86dbb1bf`）；T9 未改产品/测试/docs、未 commit/push、未跑完整 test/E2E/L3；隔离库/端口独占（未触碰 4311/5174/共享库）。
- **审计结论：`needs_revision`（未通过；principle gap = 1）——不推荐在修复前进入最终 L3。** 判定：21 个页面/区块矩阵，`aligned` 15 项（基础资料六页签主体、批次抽屉 B、收送货/作业设置、字段配置 B、编号 B、映射 B、查码首屏/状态机 B、搜索/规格、轨迹、管理目录 B、门禁 A-01、旧全局/角色/多货主、质量条/搜索、空错加载权限）；`acceptable deviation` 5 项 + AD-6/AD-7 低影响残余；**`principle gap` 1 项 PG-1**。
- **PG-1（blocker；必须修复后才能进 L3）**：业务字典 B 长名称（100 字内）+500 字备注在 **1440 与 1280** 表宽 **5160**（1440 client 926、1280 client 766）；「排序」「使用次数」表头被压成 32.4px/30px 宽、113px 高（竖排）；「备注」列 4497.1px；「操作」列 x=5524.6–5632.6（**非 fixed**），首行「编辑 KG」/「更多 KG」不可达/不可见；**短备注+长名称 1280** 表 830/766，操作 x=1195–1303，编辑可见但「更多 KG」不可见（需横滚 64px）→ 非仅 500 字备注极端；表头仍竖排。根因：`dictionary-panel.tsx` `Table scroll={{x:652}}` + 名称/备注 `OverflowText`（nowrap）+ 计算 `table-layout: auto`，长文本 min-content 撑开备注列；操作列未 `fixed:'right'`。**影响**：编辑/停用/启用核心工作流默认视口不可达、表头不可扫读，属「破坏工作流+扫读性」且相对基线（操作列固定可见、表头水平）回退。**修复（T6R t40）**：固定表布局/列宽与省略（`tableLayout="fixed"` 或 `ellipsis`+固定 `scroll.x`）；操作列 `fixed:'right'` 独立宽度；排序/使用次数表头不换行（≥文字宽度）；长名称/长备注省略+现有 Tooltip/可聚焦查看；不改设计方向/数据/接口/权限/写链；验证 1440/1280×（500 字备注、长名称短备注、普通、operator、空/错）下操作列首屏可见、表头单行、页面无横滚、表内不出现 5000px 级横滚。**门禁：PG-1 未关闭前不得进入最终 L3**；T6R t40 → **T8 t41** 复核 → 新 SHA → **T7 t42** 定向 L2（`configuration-p23` 等受影响）→ **T9 t43** 复评（PG=0 方可建议 L3）。**T1 t39 收尾等待 t43（已改依赖）；先记录 T9 审计/AD/Low/PG-1，待 t43 后再写最终结论/候选/L3 计划。**
- **Acceptable deviations（不阻断；T1 记录）**：AD-1 F-08 1280=7 行 vs 目标 9（1440=10 达标；硬门槛 ≥8/≥6 达标；1280 目标差 2 → **残余**；如用户坚持 9 行另议，不以缩字号/隐藏列换密度）；AD-2 字段表 1440 留白/1280 规则标签换行；AD-3 映射两步预览/停用目标置灰；AD-4 编号只读标签/「刷新预览」；AD-5 商品操作列 150/实际表内自适应 193–224.6（F-07 关闭）、批次抽屉无默认 X、导航图标沿用 P22；**AD-6 200% 业务配置字段/编号页 1280 出现页面级横滚（1088/404px；字典表 client 仅 126px）→ 可接受偏差/残余，待用户如要求零横滚另议**；**AD-7 编号 dateKey 不一致（模拟）1280 页面横滚 22px（dateKey 卡片右缘略出）→ 可接受偏差/残余**，待用户如坚持零横滚另议。均为 P23 范围；**AD-1/AD-6/AD-7 为用户可选后续项，不写已解决**。
- **Low/残余 L-1–L-8（不阻断）**：L-1 operator 字典同受 PG-1 根因（随 PG-1 修复消失）；L-2 发布成功后候选差异头「基准版本待核实 → v2 差异」（发布前 v1 → v2；仅文案/回查基准标签，不影响数据）；L-3「待补充」Tooltip 仅 hover（有 aria-label/焦点环，可后续 `trigger=['hover','focus']`）；L-4 轨迹上传/发布时间在 720 抽屉折三行（ISO→本地，可读）；L-5 1280×800@200% 页头/标题竖排（基线既有、非 P23 引入）；L-6 字段「小数位」未设置：数字字段后端 null 归一 0（0 位）；非数字显示「不适用」；数字字段无「未设置」态（口径确认，非视觉缺陷，如需可留空另立口径/契约）；L-7 长字段键/标签 1280 列表省略（详情可见/Tooltip/可访问名）；L-8 字典「共 N 项」在各分类按钮（5 项/2 项等，operator 与 admin 一致）。
- **已确认对齐项**：F-08 1440=10/1280=7 行；客户/货主 1280 状态+电话+3 键可见、列宽 976、无横滚（aligned）；查码首屏 1280 输入/结果在 800 视口内（aligned；MC-16 关闭）；A-01 门禁/operator 无写入口/无「新建货主」（aligned）；200% 质量条 `min-height` 不裁切/页面横滚 0；分类按钮键盘可达、焦点环 3px、Enter 切换；轨迹 Esc 回焦；行操作可访问名带业务名称；「待补充」可聚焦/`aria-label`（Tooltip 仅 hover → L-3）；MC-10/16/13/14/15/03/04/18 与 A-01/S1/S2/S3/F-01/F-09/F-10/M-01/K2 已验证或由 E2E 覆盖。
- **未测/边界**：未跑完整 test/E2E/L3/build/preflight（沿用 T7 t38）；未单拍若干操作员收送货档案/映射 20 行分页/批次导入确认冲突/旧库真实 058/PDA/小程序（行为由 E2E 覆盖）；模拟项（门禁/编号 500/dateKey/映射 409·1001·加载失败/列表 500·延迟）已标注；200% 用 `body.style.zoom` 模拟；未覆盖更大数据量（商品 >20、字段 >7、映射 >20）视觉；未做像素/对比度自动扫描（token 由 `check:design-tokens` 通过）。**审计通过 ≠ L3 通过 ≠ 可合并**；审计不构成合并/推送/预览/迁移/L3 批准。
- **后续**：T6R t40 修复 PG-1 → T8 t41 复核 → 新 SHA（队长统一提交）→ T7 t42 定向 L2 → T9 t43 复评（重拍业务字典 1440/1280 默认/长备注/长名称短备注/更多停用确认/operator，并回归字段/编号/映射邻接；**PG=0 才可建议 L3**）→ T1 t39 收尾（依赖 t43；更新最终结论/候选/L3 计划）；**不写 L3 通过、不启动 L3**；合并/推送/预览/迁移需用户批准。**（后续更新：T6R t40/T8 t41 pass、候选 `6514d95f`/`47835497` 见 §6.2；PG-1 最终判定以 T9 t43 复评 PG=0 为准。）**

### 6.2 PG-1 修复登记：T6R t40 + T8 t41 复核（pass）+ 新候选 `6514d95f`/`47835497`（2026-12-18；`DECISION_LOG` P23-47；未关闭，待 T7 t42 + T9 t43）

- 输入：T8 `.local/evidence/p23/t8/review-t6r-pg1.md`（t41；基线 `f9fc102e`；只读；未跑 build/完整 E2E/L3）；T6R `.local/evidence/p23/t6r/pg1-fix.md`；T9 `.local/p23-visual-audit.md` §7。**Verdict：pass（无 blocker/high/medium/low 产品 finding；T9 复评 PG=0 与 T7 新 SHA L2 为剩余门）。**
- **PG-1 修复（T6R t40；仅 `dictionary-panel.tsx` + `configuration-p23.spec.ts`）**：`Table` 改 `tableLayout="fixed"` + 显式列宽（名称 176/排序 76/使用次数 92/状态 76/备注 210/操作 128，合计 758）+ `scroll.x=758` + `min-width:100%`；操作列 `fixed:'right'`（宽 128，`ant-table-cell-fix-end` sticky）；全部表头 `whiteSpace: nowrap`；名称/备注复用 `OverflowText`（fixed 布局下省略+Tooltip/可聚焦完整全文）；未改搜索/切类型/排序请求/停用确认/operator 分支/可访问名/焦点；无 API/契约/迁移/docs/共享 components/其他 features/configuration/catalog/路由/权限/写链/映射。
- **实测（T8 核对 T6R geo）**：长名称（32 字）+500 字备注 **1440 表 926/926、1280 766/766**（原 5160），页面/表内容横滚 0；表头高 **47px**（原 113）；排序/使用次数 1440 92.8/112.4、1280 76.8/93（不再竖排）；编辑/更多 x 1440 1250.6–1342.6、1280 1117.6–1209.6 **均在视口**；短备注+长名称 1280 766/766；operator 不渲染操作列、admin 全量；空/错/加载保持 fixed/47px/0 横滚、原空态/错误+重试不变；长名称下「更多→停用」菜单可打开（只开菜单不写入）。
- **T6R 验证**：`configuration-p23` 13/13（含新 PG-1 用例）+ `numbering` 4/4 = **17/17 passed `EXIT_CODE=0`**（1.9m；`retries=0`/`workers=1`/独占 4313/5176/独立库 `maozhi_test_5a3a723034eb7d06582b0a7a` 已 DROP）；`preflight.log`/`tsc-web.log`/`unit-web.log`（18/18）均 `EXIT_CODE=0`；首跑 16/17（测试断言误用 `fix-right`）与 harness 5/6（mock keyword）已记录/修复，不涉及产品回归/放宽断言；T6R 未跑 build/完整 E2E/L3（如实声明）。
- **T8 t41**：范围/断言核对通过；无删除/放宽既有断言（PG-1 用例为新增；原配置/编号全绿）；无 retries/sleep/fixme/新键盘 E2E；无产品 finding。**PG-1 最终判定待 T9 t43 复评（PG=0 才可进 L3）。**
- **候选**：**`6514d95f`（代码：`dictionary-panel.tsx` + `configuration-p23.spec.ts`）+ `47835497`（docs，HEAD）已由队长提交、工作区干净**；**T7 t42 定向 L2 通过**（主 6 spec/39 tests 39/39；见 §6.3）；**T9 t43 复评**（业务字典 1440/1280 默认/长备注/长名称短备注/更多停用确认/operator + 回归字段/编号/映射邻接；**PG=0 才可建议 L3**）；**T1 t39 等待 t43**；**PG-1 未关闭前不得进 L3**；AD-1/AD-6/AD-7 等继续按用户待决/残余；**未写 L3/验收/合并**；T1 只改 docs 与 `.local`、不 commit/push。

### 6.3 T7 t42 PG-1 修复后定向 L2 复验（候选 `6514d95f`/HEAD `47835497`）——**通过**（2026-12-18；`DECISION_LOG` P23-48；不写 L3/验收/合并）

- 输入：T7 `.local/evidence/p23/t7/final-l2-r4.md`、`final-l2-r4/`；HEAD `47835497`（代码 `6514d95f`）；工作区代码/测试/脚本零改动（收尾仅 T1 docs）；未改产品/测试/docs、未 commit/push；未跑完整 test/E2E/L3；独占 E2E（`retries=0`/`workers=1`/独立临时库；未触碰 4311/5174；无 `maozhi_test_*` 残留）。
- **结论：PG-1 修复后定向 L2 通过。** 主套件 6 spec/39 tests：**39 passed/0 failed exit 0**（`configuration-p23` **13/13** 含新 PG-1 用例、`numbering` 4/4、`custom-fields` 2/2、`custom-field-values` 3/3、`master-numbering` 2/2、`master-p23` 15/15；4.7m；`MAIN_EXIT=0`）；无失败、无需冻结/分类/缩小。
- **通过项**：map.test 14/14（`MAP_EXIT=0`）；preflight exit 0；build exit 0（dist 164 文件/**8,248,634** 字节，较 r3 +181；index.html SHA-256 同 r3）；迁移 122/61/最新 061（零 diff）；40 path/15 hideInMenu/侧栏 23/报表 7（routes/sidebar/权限/依赖零 diff）；openapi exit 0（零 diff）；单测沿用 T6R `pg1` 18/18 与 t35/r3（同产品代码）Web 148/148、API 45/45。
- **量测（r4 复跑）**：**业务字典 1280 表内容 766/766**（r3 为 5160/766）、页面横滚 0、5 行、表头「名称/排序/使用次数/状态/备注/操作」单行水平、长名称/备注省略、操作列「编辑/更多」固定在右侧视口内（`dictionaries-1280.png`）；**F-08 1440=10/1280=7 不变**（硬门槛 ≥8/≥6 达标；1280 目标 9 未达，残余延续）；客户/货主 1280、查码首屏 1280/1440、200% 质量条、候选/发布、轨迹/回焦、版本冲突、422、未发布、映射默认、修复探针（编号 `aria-label=刷新预览` 图标 aria-hidden；字典继续编辑 800ms confirm=0）与 r3/t35 一致；**16 张截图** `final-l2-r4/measure/screens/`（含 PG-1 修复后 `dictionaries-1280.png`）；`measure-exit.txt` `MEASURE_EXIT=0`。
- **F-06 证据**：全部本轮日志 `exit_code` + 关键 `*-exit.txt`（`MAP_EXIT=0`、`PREFLIGHT_EXIT=0`、`BUILD_EXIT=0`、`MAIN_EXIT=0`、`MEASURE_EXIT=0`；`openapi.log` 末行 `exit_code=0`；单测沿用 T6R pg1 18/18 与 t35 exit 证据）。
- **残余与边界**：商品 1280 首屏 7 行（硬门槛 ≥6 通过；目标 9 未达 → 延续/AD-1，交 T1/T9 判定/用户待决；未改阈值/字号/隐藏列）；**定向 L2 通过 ≠ T9 PG=0 ≠ L3 通过 ≠ FL 关闭 ≠ 可合并**；目录套件未跑（本轮仅字典表格改动；t38 目录 32/32 结论继续有效→目录 31/31 + `catalog-p23` 9/9、`catalog-abandon` 2/2）；其余主 spec 未跑（t38 35/35、t35 27 spec 134/136 结论继续有效）；最终 L3 未执行。
- **后续**：**T9 t43 复评进行中**（独立复评业务字典 PG-1 与邻页；可复用 16 张 r4 截图与 T6R pg1 harness 或独立重拍；**PG=0 才可建议 L3**）；**T1 t39 等待 t43 结论收尾**（更新最终文档、候选与 L3 计划；不写 L3 通过、不启动 L3）；AD-1/AD-6/AD-7 按残余/用户待决；**L3 前 closeout docs 必须入候选**；合并/推送/预览/迁移需用户批准。

## 7. 发布单元、L3 与证据边界

- **发布单元**：P22+P23 合并候选。P22 单独 L3 未执行（用户 2026-12-17 暂缓，已在 P22 文档记录）；P23 不单独合并。合并候选须包含 P22+P23 累计代码/测试 + 全部 P22/P23 closeout docs。**候选 `8a21d449`（前一轮，队长提交；T7 t29 L2 **未通过**，见 §7.1）→ 修复候选 `cbe95baa`（代码）+ `be3ecf9f`（docs；T6R t31 T8 t33 pass、T5 t32 T8 t34 pass；T7 t35 L2 严格未通过——仅剩 2 条旧 spec 测试漂移）→ **最新候选 `86dbb1bf`（代码）+ `f9fc102e`（docs，HEAD；T3 t36 两 spec 修复 T8 t37 pass；工作区干净）；T7 t38 最终 L2 定向复验 **通过**（主 5 spec/35 tests 35/35、目录 2 spec/11 tests 11/11；等效主 136/136、目录 31/31）；**T9 t30 审计 needs_revision、principle gap=1（PG-1 blocker）** → **T6R t40 修复、T8 t41 pass；候选 `6514d95f`（代码）+ `47835497`（docs，HEAD）已由队长提交、工作区干净；T7 t42 定向 L2 通过（39/39）；T9 t43 复评 pass、principle gap=0（PG-1 closed）；T1 t39 收尾完成（本文件等 closeout docs，待队长提交入最终候选）**；AD-1/AD-6/AD-7 待用户知悉/如坚持另议；**最终候选 = 当前候选 `6514d95f`/`47835497` + closeout docs；T7 在该最终候选 SHA 上执行一次完整 P22+P23 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库）；L3 未执行、不写通过；合并/推送/预览/迁移仍需用户批准；P22 单独 L3 未执行；FL 例外不默认继承、不自动第 3 次（后续：第 3 次已由用户批准，见 §7.10）；L3 后不追加提交（含 docs）**）****；含 T2 handoff、T3/T5/T6R 代码+测试+新 spec+impact-map+docs/api；全部 Wave 实现/独立评审已通过（T8 t18/t22/t26/t28，F-01/F-03/F-05 等按各记录关闭）；T7 最终 L2（t29，候选 `8a21d449`）**未通过**（主 60/67=7 failed、目录 30/31=1 failed；隔离 6 failed/2 passed 确定性，不新增 FL；8 失败分类：①图标可访问名→T6R t31；②严格定位/时序→T6R t31；③映射 409 loading 持续待定位→T6R/T8；④`catalog-abandon:40` A-01 旧口径→T5 t32；无业务写链/库存/发布/权限回归、A-01 未放宽；F-08：1440=10/1280=7 行，硬门槛达标、1280 目标 9 未达记残余，客户/货主 1280 状态+电话+3 键可见/列宽 976/无横滚；T6R t31 T8 t33 **pass**（可访问名/关闭守卫/409 非卡死/测试时序；无 finding；5 文件；16/16 exit 0；preflight/tsc/单测 18/18）；T5 t32 T8 t34 **pass**；**候选 `cbe95baa` + docs `be3ecf9f`（HEAD）已由队长提交**；**T7 最终 L2 复验 t35（候选 `cbe95baa`/`be3ecf9f`）严格未通过**（t29 8 失败已全部修复验证通过：configuration-p23 12/12、numbering 4/4、catalog-abandon 2/2、目录 31/31；主 27 spec/136 tests 134 passed/2 failed；仅剩 2 条旧 spec 测试漂移：`boundary.spec.ts:141`「共 605 条」strict 2、`product-code-hidden.spec.ts:53` 外部编码已移入“更多筛选”；非产品、repeat5 0/5 确定性、不新增 FL；F-08 10/7 行，硬门槛达标、1280 目标 9 未达残余；F-06 证据已补齐：全部日志 exit_code+关键 *-exit.txt；Web 148/148、API 45/45；16 截图）；**T3 t36 两 spec 修复 → T8 t37 复核 pass；候选 `86dbb1bf`（代码）+ `f9fc102e`（docs，HEAD）已由队长提交、工作区干净；T7 t38 最终 L2 定向复验 **通过**（主 5 spec/35 tests 35/35、目录 2 spec/11 tests 11/11 exit 0；等效主 136/136、目录 31/31；Web 148/148、API 45/45；F-08 1440=10/1280=7 硬门槛通过、1280 目标 9 残余；16 截图；F-06 日志 exit 齐；无失败、无新增 FL；**L2 通过 ≠ L3/验收/合并**）；**T9 t30 已解锁进行中**；**T1 收尾 t39（依赖 t30）**；L3 前 closeout docs 必须入候选；**L3 未执行、不写 L3/验收/合并**；若 T9 principle gap 非 0 停下报告**；F-06 证据待 T7 最终 L2；L3 未执行）；**L3 R1（`d0b2622a`，t44）未通过**（单测 1163/1163；主 743/4 failed [FL-09×2 + 新增 p5-3×2]；目录 31/31；主未短路目录）；**用户决定（2026-12-18）**：修 p5-3 测试隔离 + 第 2 次完整 L3；批准 P23 的 FL-09 既有 OPEN 例外（不关闭/不写全绿/不继承 P5-3 旧例外）；接受 AD-1/AD-6；计划：T3 t45 → T8 t46 pass → T1 t47 → 新候选（`d0b2622a` + p5-3 测试修复 + 本次 docs）→ T7 t48 第 2 次完整 L3（主/目录分别、retries=0、workers=1、独立临时库）；**R2（`23e446b8`/`b09902b8`）未通过/不满足仅 FL-09 口径**（单测 1163/1163；主 745/2 failed [FL-09 54ms + FL-05 复发]；目录 31/31；p5-3 7/7；第 2 次）；**用户决定（2026-12-18）**：重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸；环境/测试时序）；批准第 3 次完整 L3（默认上限已到，登记原因）；**新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 3 次完整 L3（仅 FL-09 与/或 FL-05 例外可为失败项、按原始数字交付；其他失败停下；不自动第 4 次）**；**R3（`00806e2e`，t51）未通过/不满足“仅 FL-09 与/或 FL-05”口径**（单测 1163/1163；主 744/3 failed [FL-20 70ms + web-lists 30s×2]；目录 29/2 failed [catalog-upload-errors fixture 60s/login 5s]；p5-3 7/7；FL-09/FL-05 本轮未出现；第 3 次）；**用户决定（2026-12-18）**：FL-20 保持 OPEN + P23 本次例外；4 条环境/负载超时 P23 例外（不改测试）；批准第 4 次完整 L3（默认上限已到，登记原因）；**新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 4 次完整 L3（仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项、按原始数字交付；其他产品/新增/确定性/目录失败停下；不自动第 5 次）**；L3 未通过、不写通过；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告**；T1 收尾 docs 待入候选，合并/推送/预览/迁移仍需用户批准。**
- **组级 L3（一次）**：Wave 1–5 完成、18 项复核与整改关闭（含 A-01/S1/S2/S3）、T7 独立验证/T8 评审/T9 设计审计通过后，在合并候选 SHA 上执行**一次完整 L3**：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录**分别执行、分别记录、分别判定**；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；任一失败即 L3 未通过。**L3 执行者 = T7（唯一；本团队无 T10；T7 做 L2 与最终合并候选完整 L3，T1 负责 closeout docs；不双跑/双执行人）**；**`npm run test` 不含 `apps/web/tests`，T7 在 L2/最终候选补充跑 `npx tsx --test apps/web/tests/*.test.ts` 并记录（不改 `package.json`）**；**impact-map 由 T7 唯一拥有**（补 4 处既有缺口、新 spec 显式登记、`catalog-*` 只进目录套件）。
- **失败/重跑/FL 例外/候选冻结**：按 `P23_SPEC` §8 与 `TEAM_TEST_GOVERNANCE` §29；失败先冻结 `.local/evidence/p23/l3/<轮次>/`，分类产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5`（repeat5 不覆盖首败）；修复落新 SHA 后完整重做；同 SHA 同条件一次；默认每批最多 2 次、第 3 次须批准；**既有 FL 不默认继承**，需用户针对合并候选明确批准（原始数字、不写全绿、FL 保持 OPEN）；L3 后不追加提交（含 docs），确需 docs-only 回写须事先批准并登记。
- **三个结论分离**：合并候选 L3 是否通过（SHA/命令/原始数字/主目录分别）、失败/FL 是否可归因关闭（`E2E_FLAKE_LEDGER`）、是否可合并（用户批准+验收+证据边界）不得互相替代。
- **证据落点**：`.local/evidence/p23/t1|t2|t3|t5|t6r|t7|t8|t9/**`、`.local/p23-test-ledger.md`、`.local/p23-visual-audit.md`、`.local/evidence/p23-visual/**`；本文件只登记结论与指针。
- **另行批准**：合并、推送、重建预览、应用迁移（本批无新迁移）均需用户另行明确批准；不自动执行；不启动 B9。
- **当前状态（2026-12-17 T1 t9 收口）**：Wave 0 docs 已交付；18 项复核已提交（T2/T3/T5/T6R/T7/T8；A-01/S1/S2/S3 纳入；G-01/G-02/G-03 登记）；T1 收口/补充已入（P23-15…P23-25）；**T9 Wave 0 改版前真实基线已完成（170 张/26 场景；G9 裁决：接受为 `5ba47cda` 基线证据、不重拍；9 项缺口/10 项模拟态见 §5.3）；设计复评未做（Wave 4 后）；Wave 1（T2）进行中；实现/整改后验证/评审/L3/用户验收未完成**；合并候选未形成；T1 未改产品/测试/迁移/契约、未跑测试/构建/E2E/L3、未 commit/push。

### 7.1 T7 最终子批 L2（t29，候选 `8a21d449`）——**未通过**（2026-12-17；`DECISION_LOG` P23-39）

- 输入：T7 `.local/evidence/p23/t7/final-l2.md`、证据 `.local/evidence/p23/t7/final-l2/`；HEAD `8a21d449`；工作区代码/测试/脚本零改动（仅 T1 docs）；未改产品/测试/docs、未 commit/push；未跑完整 test/E2E/L3；独占 E2E（`retries=0`、`workers=1`、独立临时库；主/目录分别；未触碰 4311/5174）。
- **通过项**：`scripts/e2e-impact/map.test.ts` 14/14 exit 0；`npm run check:preflight` exit 0（typecheck/copy 禁用词 0/design-tokens 新增 0/hover-tooltip 0）；`npm run build` exit 0（dist 164 文件/8,247,369 字节；Compiled 36.63s）；迁移 122 文件/61 组/最新 061（相对 `5ba47cda` 零 diff）；路由 40 path/15 hideInMenu/侧栏 23/报表 7（routes/sidebar/权限/依赖零 diff）；`npm run openapi` exit 0（生成物相对 HEAD 零 diff）；Web 单测 148/148；定向 API 45/45；新 `master-p23` **15/15**、`catalog-p23` **9/9**；`master-p11` 9/9、`master-import` 5/5、`product-batches` 2/2、`master-b6a` 2/2、`p5-3` 7/7、`custom-fields` 2/2、`custom-field-values` 3/3、`custom-field-search` 3/3、`master-numbering` 2/2、`retry-numbering` 1/1；`catalog-query` 1/1、`catalog-ui-states` 7/7、`catalog-upload-errors` 5/5、`catalog-exports` 4/4、`catalog-handoff` 1/1、`catalog-versioning` 2/2。
- **未通过**：主套件 **60/67（7 failed）**、目录套件 **30/31（1 failed）**；exit 1；无 skipped/flaky；失败已冻结（`failures-main-a/`、`failures-catalog/`、`failures-isolation-1/`）。隔离复现 6 条可隔离用例：**6 failed / 2 passed**（同断言、同点复现，确定性；未再 `--repeat-each`，单次隔离已确定性复现；**不新增 FL**）。
- **8 失败分类**：①测试可访问名含图标前缀（`reload 刷新预览`、`loading 预览影响`、`loading 核对后应用`）→ **T6R t31**（`numbering` ×3、`configuration-p23` P23-17/P23-02）；②测试时序/严格定位（`.ant-modal-confirm` strict 命中 2 个）→ **T6R t31**；③**待定位**：`configuration-p23` P23-02/12 映射 409 后「预览影响」「核对后应用」持续 ≥5s `loading`（disabled）→ **T6R/T8 定位**（产品/测试待定；探针支持“测试 exact 名 + loading 态未回落可能产品”）；④测试旧口径：`catalog-abandon:40` A-01 未同步（门禁阻断时上传禁用；`catalog-upload-errors` 已按新口径）→ **T5 t32**。**无证据显示业务写链/库存/发布/权限回归；A-01 门禁未放宽**（`p5-3` route 为 test-only 夹具；产品 `catalogPublishEnabled`/gate 未改）。
- **F-08 量测（T7 t29）**：商品 1440×960 **10** 行（硬门槛 ≥8 ✅、目标 10 ✅）、1280×800 **7** 行（硬门槛 ≥6 ✅、目标 9 ❌ 差 2，记残余/交 T9）；首行 top 445、行高 49、数据行 11、页面横向溢出 0、表 scroll/client 1136/1136（1440）与 976/976（1280）；无缩字号/隐藏列。客户/货主 1280（scrollLeft=0）：列宽合计 976、状态 visible（客户 540–620/货主 440–520）、电话 visible（720–844/628–756）、操作列起点 1022/992、不相交、3 按钮可见、页面横溢 0、scroll/client 976/976 → **通过**。业务配置 1280 字典/字段/编号页面横溢 0（字典表内 scrollWidth 5160/client 766 表内横滚正常）；查码首屏 1280/1440 输入/结果/卡片在视口内（input 338–360、结果 bottom 429、卡片 bottom 476）→ **通过**；200% 文本缩放（1280）质量条高 111.7、`scrollHeight=clientHeight=55`、`overflow visible`、`min-height 32` → 换行不裁切。截图 10 张 `.local/evidence/p23/t7/final-l2/measure/screens/`（`products-1440/1280`、`customers-1280`、`owners-1280`、`dictionaries-1280`、`fields-1280`、`numbering-1280`、`lookup-1280/1440`、`master-zoom-200`）。**未独立截图/未测**：映射抽屉各态、字典编辑停用/草稿、字段详情、编号不可预览/刷新失败、查码版本冲突/422/无版本/候选发布/放弃/重复上传/轨迹 ISO/回焦/A-01 门禁、映射 21 项跨页、质量条 150%、完整 T9 矩阵（由 E2E 覆盖）；主套件额外风险面 11 spec 未在最终候选首跑（`form-dropdowns`、`inbound-form`、`outbound-form`、`master-dropdown`、`master-first-page`、`master-option-columns`、`master-search`、`master-search-error`、`master-search-vehicle`、`owner-filter`、`product-code-hidden`）；`--repeat-each=5` 未跑。
- **后续**：**T6R t31**（①②③）+ **T5 t32**（④）修复 → **T8 t33/t34** 复核 → **新 SHA** → **T7 重跑 L2**（主/目录分别、`retries=0`/`workers=1`/独立临时库；建议补跑主套件额外风险面）→ **T9 t30** 设计审计/量测复核（F-08 1280 目标差值为残余判定）；新 SHA 候选重新提交；T5 日志 `EXIT_CODE` 证据（F-06）由 T7 最终 L2 重存；**T7 最终 L3 未执行**；不写验收/L3 通过。

### 7.2 T7 最终 L2（t29）失败修复登记：T6R t31 + T5 t32（2026-12-17；`DECISION_LOG` P23-40/P23-41；未关闭，待 T8 t33 + 新 SHA 重跑）

- **T5 t32（`catalog-abandon.spec.ts` A-01 测试同步）**：仅改 `tests/e2e/catalog-abandon.spec.ts`（第 2 用例：先 `loginCatalog` 在 gate 放行时 `uploadFile` 形成候选 v1 → `closeCatalogManage` 保留候选快照 → `prepareHandoff`+`startHandoff` 制造未收齐 60 条+旧协议客户端 → 页面「刷新状态」刷新 → 断言 gate 阻断/发布检查未通过/`选择全量文件`/`文件编码`/`上传并检查`/`发布整版` disabled/候选 v1 待发布 → 保留 60 条证据、放弃原因、确认放弃、`v1 已放弃`、放弃后证据、截图）；未改 helper/产品/API/契约/权限/写链/门禁/映射/其他 spec；无 retries/sleep/fixme；`map.test` 14/14；**未启动 E2E**（交 T7 新 SHA 重跑）。**T8 t34 复核 pass**（无 blocker/high/medium；Low：报告引用 `abandon-a01-tsc-web.log` 缺失/证据细节；`npx tsc --noEmit -p apps/web` exit 0）；**A-01 未放宽**（先合法上传再制造阻断，未用清 gate/转路由绕过）。
- **T6R t31（T7 L2 失败中 T6R 范围 4 类，产品问题）**：报告 `.local/evidence/p23/t6r/l2-fixes.md`；5 文件 `numbering-rules.tsx`、`legacy-mapping-drawer.tsx`、`option-editor.tsx`、`product-option-select.tsx`、`tests/e2e/configuration-p23.spec.ts`；未改 API/契约/迁移/docs/共享/其他目录/路由/权限/写链；未 commit/push；未跑 build/完整 E2E/L3。
  - **①图标 aria-label 污染按钮可访问名（`reload 刷新预览`/`loading 预览影响`/`loading 核对后应用`）**：**产品修复**——`numbering-rules.tsx` 刷新按钮显式 `aria-label={t.refresh}`、`ReloadOutlined aria-hidden`、`aria-busy`（保留 `loading` 守卫）；`legacy-mapping-drawer.tsx` 预览/应用按钮显式 `aria-label`（`previewCurrent ? rePreview : preview` / `apply`）+ `aria-busy`（`canPreview`/`canApply` 仍含 `!isPending`，加载守卫不变）；`product-option-select.tsx` 新建字典项按钮 `aria-label`+`PlusOutlined aria-hidden`；**保留精确名测试，不放宽**。
  - **②字典编辑 `.ant-modal-confirm` strict 2**：**产品根因**——停用确认期间 `onOpenChange(false)` 无条件 `draft.leave` 生成第二个“有未保存的修改”弹窗；`option-editor.tsx` 新增 `saving` ref，提交/等待停用确认期间忽略关闭/取消/离开确认；**测试加固**——点「继续编辑」后等旧 confirm 退场（`toHaveCount(0)`）、停用确认用 `.ant-modal-confirm:visible`；断言保留（取消不写入、确认才 PATCH、草稿保留）。
  - **③映射 409 后两按钮持续 ≥5s `loading`**：**定位为产品可访问性（非 pending 卡死）**——409 probe 证实 `isPending` 回落、预览按钮 enabled、应用按钮因旧预览丢弃 disabled、`aria-busy` 否；`loading …` 为 antd 加载图标 `aria-label` 残留（与①同源）；修复同①；**409 用例新增状态断言**（预览 enabled/非 busy、应用 disabled/非 busy、冲突/选择保留、1,001 阻断），单独隔离 1/1 pass（`l2/409-probe.log`）。
  - **④P23-02 下拉动画竞态**：**测试时序**——按 Escape 后等 `.ant-select-dropdown:visible` 为 0 再开下一行；保留全部业务断言，无 sleep/retry/fixme。
  - **验证（T6R 自测；非 T7 L2）**：`configuration-p23 + numbering` 定向 E2E **16/16 passed exit 0**（1.9m；`configuration-p23` 12/12、`numbering` 4/4；`retries=0`/`workers=1`/独立临时库/独占 4313/5176；日志 `l2/e2e-targeted-final.log` 末尾 `EXIT_CODE=0`）；preflight/web tsc/定向单测（18/18）exit 0；过程 409 隔离 1/1、定向首轮 14/2（strict 2 与下拉竞态已修）。
- **状态**：**T6R t31 修复已交，待 T8 t33 复核；T5 t32 T8 t34 复核 pass**；**待新 SHA（队长统一提交）→ T7 重跑 L2（主/目录分别；补 11 个额外风险面；重存带 `EXIT_CODE` 日志）→ T9 t30**；F-06 证据待 T7 最终 L2；**L2 未通过状态在新 SHA 重跑前不解除**；不写验收/L3 通过。

### 7.3 T8 t33 复核（pass）结论与新候选 `cbe95baa` / `be3ecf9f` 登记（2026-12-17；`DECISION_LOG` P23-42）

- 输入：T8 `.local/evidence/p23/t8/review-t6r-l2-fixes.md`（复核 T6R t31；基线 `8a21d449` + 工作区；只读；未跑 build/完整 E2E/L3）。**Verdict：pass（无 blocker/high/medium/low 产品 finding；T7 最终 L2 为唯一剩余验证门）。** T5 t32 T8 t34 pass 见 §7.2。
- **T6R t31 四类关闭**：①可访问名（`numbering-rules.tsx` 刷新按钮 `aria-label`/`aria-busy`/`ReloadOutlined aria-hidden`；`legacy-mapping-drawer.tsx` 预览/应用稳定 `aria-label`+`aria-busy`；`product-option-select.tsx` 新建按钮；加载守卫 `!isPending` 保留）；②字典编辑 strict 2（**产品关闭守卫**：`option-editor.tsx` `saving` ref 在 `onFinish` 整个 `lock.run(save)` 期间置真、`onOpenChange`/`onClose`/`onReset` 仅在 `!saving.current` 调用 `draft.leave`；测试等旧 confirm `toHaveCount(0)`+`:visible`；产品/断言未放宽）；③映射 409 后 loading（**产品可访问性，非 pending 卡死**：409 probe 仅 1 preview+1 apply、`isPending` 回落、应用 disabled/非 busy、预览 enabled/非 busy；新测试断言状态；`canPreview`/`canApply` 加载守卫未变）；④P23-02 下拉竞态（测试时序，Escape 后等 `.ant-select-dropdown:visible` 0；无 sleep/retry/fixme）。范围仅 4 产品文件 + `configuration-p23.spec.ts` + `.local`；无 API/契约/迁移/docs/共享 components/其他 features/路由/权限/写链/映射机制。
- **证据**：`e2e-targeted-final.log` 16 passed/0 failed `EXIT_CODE=0`（configuration-p23 12 + numbering 4；`retries=0`/`workers=1`/独占 4313/5176/独立临时库已 DROP）；`409-probe.log` 1/1；preflight/tsc-web/unit-web 均 exit 0；T6R 未跑 build/完整 test/E2E/L3（如实声明）。
- **Low 观察（不阻断）**：`saving` 在 `lock.run` 最短 500ms 锁窗口内仍为真（防重复提交/保护确认的有意行为；现有用例覆盖取消/确认/草稿；T7 最终 L2 可顺带观察保存失败关闭/重试）；未新增专门用例。
- **残余**：T7 需在新提交 SHA 上重跑 `configuration-p23`+`numbering` 及受影响 L1/L2，并处理最终 L2 其他失败（不属 T6R）；T6R 范围 4 类在 T7 重跑前不解除“L2 未通过”整体状态。
- **候选**：**`cbe95baa`（代码：T6R 4 文件 + `configuration-p23.spec.ts`、T5 `catalog-abandon.spec.ts`、T1 docs）** + **`be3ecf9f`（docs，HEAD）** 已由队长提交；**T7 最终 L2 复验 t35 进行中**（新 SHA；补额外风险面/密度/截图）；T9 t30 已改为依赖 t35；T7 通过后 T9 审计、T1 收尾、最终 P22+P23 合并 L3；**未通过前不写通过/验收**；T1 只改 docs 与 `.local`。

### 7.4 T7 最终 L2 复验 R2（t35，候选 `cbe95baa`/`be3ecf9f`）——**严格未通过**（2026-12-17；`DECISION_LOG` P23-43）

- 输入：T7 `.local/evidence/p23/t7/final-l2-r2.md`、`final-l2-r2/`；HEAD `be3ecf9f`（代码 `cbe95baa`）；工作区代码/测试/脚本零改动；未改产品/测试/docs、未 commit/push；未跑完整 test/E2E/L3；独占 E2E（`retries=0`/`workers=1`/独立临时库；未触碰 4311/5174；E2E/量测后无 `maozhi_test_*` 残留，量测库已 DROP）。
- **通过项**：map.test 14/14 exit 0（`map-test-exit.txt` `MAP_EXIT=0`）；`check:preflight` exit 0；`build` exit 0（dist 164 文件/8,248,453 字节；较 t29 +1,084；Compiled 36.63s）；迁移 122/61/最新 061（零 diff）；40 path/15 hideInMenu/侧栏 23/报表 7；`openapi` exit 0（`docs/api` 零 diff）；**Web 单测 148/148**（`web-unit-exit.txt` `WEB_UNIT_EXIT=0`）；**定向 API 45/45**（`api-unit-exit.txt` `API_UNIT_EXIT=0`）；**目录套件 31/31 exit 0**（`catalog-abandon` **2/2**、`catalog-p23` 9/9、`catalog-query` 1/1、`catalog-ui-states` 7/7、`catalog-upload-errors` 5/5、`catalog-exports` 4/4、`catalog-handoff` 1/1、`catalog-versioning` 2/2）；新 `master-p23` **15/15**、`configuration-p23` **12/12**、`numbering` **4/4**；t29 的 8 条失败（`configuration-p23` 4 + `numbering` 3 + `catalog-abandon` 1）**全部修复并验证通过**；主套件 27 spec（13 必跑 + 14 额外风险面）：**134 passed / 2 failed**（必跑 13 spec 67/67；额外风险面 `form-dropdowns` 4/4、`master-dropdown` 2/2、`master-first-page` 3/3、`master-option-columns` 12/12、`master-search` 6/6、`master-search-error` 1/1、`master-search-vehicle` 4/4、`owner-filter` 11/11、`inbound-form` 9/9、`outbound-form` 5/5、`accounts` 3/3、`web-ux-b-copy` 5/5 通过）。
- **未通过（严格口径）**：仅剩 **2 条额外旧 spec 测试漂移（非产品、repeat5 0/5 确定性）**：①`boundary.spec.ts:141`「共 605 条」strict 命中 2（h2 总数 + 分页 total）；②`product-code-hidden.spec.ts:53`「外部编码」已按 P23 A 布局移入“更多筛选”，旧 spec 未先打开；T7 冻结 `failures-main/`、`failures-isolation/`；隔离 `--repeat-each=5` 2 用例×5 → **10 failed/0 passed**（各 5/5 失败，确定性，**不新增 FL**）；未改产品/测试、未放宽断言/加 retries/sleep/fixme。
- **F-08 量测（t35，与 t29 持平）**：商品 1440=**10** 行、1280=**7** 行（硬门槛 ≥8/≥6 达标；1280 目标 9 未达，**残余延续/交 T9**）；首行 445/行高 49/数据行 11/页面横溢 0；表 scroll/client 1136/1136、976/976；客户/货主 1280 状态+电话+3 键可见、列宽 976、无横滚；查码首屏 1280（输入 338–360、结果 bottom 429、卡 284–476）/1440 通过；新证据：候选状态「候选进行中 · v2 待发布」、发布后候选标签消失/当前 v2/查码 520.000、轨迹 v1/v2+时间+回焦、版本冲突「目录版本已变化」、422 其他货主、无版本/未发布、映射默认（旧单位停用提示）、200% 质量条（高 111.7、`scrollHeight=clientHeight=55`、`overflow visible`、`min-height 32`）不裁切；**16 张截图** `.local/evidence/p23/t7/final-l2-r2/measure/screens/`；`measure.log` 末行 `exit_code=0`。未独立拍：A-01 门禁阻断态、映射 409/422/1,001、预览失效、字典停用确认/草稿、字段展开/清除、编号不可预览/刷新失败等 B 态（由 E2E 覆盖，T9 可重拍）。
- **F-06 证据已补齐**：所有 T7 命令日志带 `exit_code` 且关键命令有 `*-exit.txt`（`map-test-exit.txt` `MAP_EXIT=0`、`preflight-exit.txt` `PREFLIGHT_EXIT=0`、`build-exit.txt` `BUILD_EXIT=0`、`web-unit-exit.txt` `WEB_UNIT_EXIT=0`、`api-unit-exit.txt` `API_UNIT_EXIT=0`、`e2e-main-exit.txt` `MAIN_EXIT=1`、`e2e-isolation-exit.txt` `ISOLATION_EXIT=1`、`e2e-catalog-exit.txt` `CATALOG_EXIT=0`、`measure-exit.txt` `MEASURE_EXIT=0`、`openapi.log` 末行 `exit_code=0`）；**F-06（T5 日志）仍待 T7 最终 L2 统一重存/引用（本 t35 已覆盖 T7 自身全部日志）**。
- **残余与后续**：**T3 t36** 同步 2 个旧 spec 到 P23 A 布局（仅测试：`boundary` 将「共 605 条」限定分页 total 或 `.first()`；`product-code-hidden` 先打开「更多筛选」再断言「外部编码」；保持覆盖/断言强度，不删断言/不加 sleep/retries）→ **T8 t37** 复核（并认可 2 条纳入 L2 范围）→ **新 SHA**（队长统一提交）→ **T7 t38 定向复验**（`boundary`+`product-code-hidden`+受影响主 spec；`retries=0`/`workers=1`/独占/独立库；出 `final-l2-r3.md`；`be3ecf9f` 不再重复跑）→ **T9 t30** 视觉/审计（可复用 16 张截图或独立重拍；关注 1280 首屏 7 行目标 9 与完整矩阵）→ **T1 收尾** → 最终 P22+P23 合并 L3；**L2 严格未通过；未通过前不写通过/验收**；合并/推送/预览/迁移仍需用户批准。

### 7.5 T3 t36 两旧 spec 修复 + T8 t37 复核（pass）+ 新候选 `86dbb1bf`/`f9fc102e`（2026-12-17；`DECISION_LOG` P23-44）

- 输入：T8 `.local/evidence/p23/t8/review-t3-l2-specs.md`（t37；基线 `cbe95baa`/`be3ecf9f`；只读；未跑 build/完整 E2E/L3）；T3 `.local/evidence/p23/t3/l2-spec-drift.md`；T7 `final-l2-r2.md` §3.3。
- **Verdict：pass**（无 blocker/high/medium/low 产品 finding；Low 证据记法 1 项不阻断）。
- **T3 t36 修复（仅两 spec，无产品改动）**：`boundary.spec.ts` 将「共 605 条」「共 1 条」限定到 `panel.locator('.ant-pagination').getByText(..., {exact:true})`，保留精确文本/可见断言；第 2/31 页、末条、选择器分页/搜索/回显、4 类资料断言原样。`product-code-hidden.spec.ts` 在 1440/1280 循环前点击「更多筛选」并断言 `aria-expanded=true`，随后保留外部编码可见/宽度/无横溢/过滤/UUID 断言；未改产品/API/契约/迁移/docs/helper/其他 spec/路由/权限/写链。
- **T3 验证**：`npx tsc --noEmit -p apps/web` exit 0；定向 E2E `boundary`+`product-code-hidden`（`retries=0`/`workers=1`/独立临时库/独占 4313/5176、跑后释放）**4 passed/0 failed exit 0**（boundary 2/2、product-code-hidden 2/2；1.1m；`t36-targeted-e2e.log`/`.exit=0`）；**Low**：`t36-web-tsc.log` 为 0 字节（`t36-web-tsc.exit=0` 有值，证据记法不阻断）。
- **T8 t37 复核**：根因/修复/范围核对通过；`boundary` 2/2、`product-code-hidden` 2/2、首跑 4/4 exit 0；原覆盖/断言强度保留、无 sleep/retries/fixme/新键盘 E2E；无产品 finding；T7 新 SHA 定向 L2 仍待（不构成 L2/L3/合并结论）。
- **候选**：**`86dbb1bf`（代码：`boundary.spec.ts`、`product-code-hidden.spec.ts`）+ `f9fc102e`（docs，HEAD）已由队长提交；工作区干净**；**T7 t38 定向复验进行中**（`boundary`+`product-code-hidden`+受影响主 spec；`retries=0`/`workers=1`/独占/独立库；出 `final-l2-r3.md`；`be3ecf9f`/`cbe95baa` 不再重复跑）；**T9 t30 依赖 t38**；T7 通过后 T9 审计、T1 收尾、最终 P22+P23 合并 L3；**L2 严格通过前不写通过/验收**；T1 只改 docs 与 `.local`、不 commit/push。

### 7.6 T7 最终 L2 定向复验 R3（t38，代码 `86dbb1bf`/HEAD `f9fc102e`）——**通过**（2026-12-17；`DECISION_LOG` P23-45；不写 L3/验收/合并）

- 输入：T7 `.local/evidence/p23/t7/final-l2-r3.md`、`final-l2-r3/`；HEAD `f9fc102e`（代码 `86dbb1bf`；仅两 spec + 6 docs）；工作区代码/测试/脚本零改动（收尾仅 T1 docs）；未改产品/测试/docs、未 commit/push；未跑完整 test/E2E/L3；独占 E2E（`retries=0`/`workers=1`/独立临时库；未触碰 4311/5174；无 `maozhi_test_*` 残留，量测库已 DROP）。
- **结论：最终 L2 定向复验通过。** t35 仅剩 2 条旧 spec 漂移（`boundary.spec.ts`、`product-code-hidden.spec.ts`）由 T3 t36 修复、T8 t37 pass；新 SHA 首跑：
  - **主套件定向 5 spec/35 tests：35 passed/0 failed exit 0**（`boundary` 2/2、`product-code-hidden` 2/2、`master-p23` 15/15、`configuration-p23` 12/12、`numbering` 4/4；3.5m；`MAIN_EXIT=0`）。
  - **目录套件定向 2 spec/11 tests：11 passed/0 failed exit 0**（`catalog-p23` 9/9、`catalog-abandon` 2/2；3.5m；`CATALOG_EXIT=0`）。
  - **等效覆盖**：t35 主 27 spec/136 tests（134 pass + 失败 2 条已修复验证 → 等效 **136/136**）、目录 8 spec/31 tests（**31/31**）；本轮产品代码相对 `be3ecf9f` 零 diff，未变的 22 主 spec/6 目录 spec 沿用 t35 通过证据（如实记录未复跑）。
- **通过项**：map.test 14/14（`MAP_EXIT=0`）；`check:preflight` exit 0；`build` exit 0（dist 164 文件/8,248,453 字节；与 t35 一致）；openapi exit 0（零 diff）；迁移 122/61/最新 061（零 diff）；40 path/15 hideInMenu/侧栏 23/报表 7；**Web 单测 148/148、定向 API 45/45**（沿用 t35 同产品代码证据：`final-l2-r2/web-unit-exit.txt` `WEB_UNIT_EXIT=0`、`api-unit-exit.txt` `API_UNIT_EXIT=0`）。
- **F-08/关键态量测（r3 复跑，与 t35 一致）**：商品 1440=**10** 行（首行 445/行高 49/数据行 11/页面横滚 0/1136/1136；硬门槛 ≥8、目标 10 达标）、1280=**7** 行（976/976；硬门槛 ≥6 达标；**目标 9 未达，残余延续**）；客户/货主 1280 状态/电话 visible、3 按钮、actionLeft 1022/992、无横滚；查码首屏 1280/1440（输入 338–360、结果 bottom 429、卡 284–476）；200% 质量条（111.7、55=55、overflow visible、min-height 32）不裁切；候选/发布（v2、ONLY-B-001=520.000）、轨迹 v1/v2+时间+回焦、版本冲突、422、无版本、映射默认、字典/字段/编号零溢出、修复探针（编号 `aria-label=刷新预览` 图标 aria-hidden；字典继续编辑 800ms confirm=0）；**16 张截图** `.local/evidence/p23/t7/final-l2-r3/measure/screens/`；`measure-exit.txt` `MEASURE_EXIT=0`。
- **F-06 证据**：全部 T7 日志 `exit_code` + 关键 `*-exit.txt`（`MAP_EXIT=0`、`PREFLIGHT_EXIT=0`、`BUILD_EXIT=0`、`MAIN_EXIT=0`、`CATALOG_EXIT=0`、`MEASURE_EXIT=0`；`openapi.log` 末行 `exit_code=0`；单测沿用 t35 证据）；T5 日志仍待 T7 最终 L2 统一重存/引用（不阻断）。
- **残余（非阻断）**：商品 1280 首屏 7 行（硬门槛 ≥6 达标、目标 9 未达；首行 445/行高 49；未改阈值/未缩字号/未隐藏列）→ 交 T1/T9 决定接受为残余或后续优化。**无失败、无新增 FL**（t35 两条为确定性测试漂移，已由 t36 修复）。
- **边界**：**L2 通过 ≠ L3 通过 ≠ FL 关闭 ≠ 可合并**；本轮未跑完整 `npm run test`/完整 `npm run test:e2e`/L3；最终 L3 仍需在含 P22+P23 累计代码 + closeout docs 的最终候选 SHA 上由 T7 执行一次完整 test + 完整 E2E（主/目录分别、`retries=0`/`workers=1`/独立临时库），**L3 未执行、不写 L3/验收/合并**；合并/推送/预览/迁移仍需用户明确批准。
- **后续**：**T9 t30 视觉/设计理念审计已解锁进行中**（可复用 16 张截图或独立重拍；关注 1280 首屏 7 行目标 9 与完整 B 态矩阵；审计输出 `.local/p23-visual-audit.md`；**若 principle gap 非 0 停下报告**）；**T1 收尾任务 t39**（依赖 t30）更新最终收尾文档（L2、T9 审计、18 项、A-01/S1–S3、G-01/G-02/G-03、M-01、F 项/Low、用户决定、最终候选与 L3 计划）；**L3 前 closeout docs 必须入候选**；T1 只改 docs 与 `.local`、不 commit/push。

### 7.7 P22+P23 合并候选最终 L3 R1（t44，候选 `d0b2622a`）——**未通过**（2026-12-18；`DECISION_LOG` P23-51；仅 `.local` 证据）

- 输入：T7 `.local/evidence/p23/t7/final-l3.md`、`final-l3/`；HEAD `d0b2622a`（含 P22 累计 + P23 Wave 1–4 + 修复 + PG-1 + closeout docs）；T7 未改产品/测试/docs、未 commit/push、未 merge、未做第 2 次全量；收尾 HEAD 干净；按用户此前“P23 完成后与 P22 合并跑一次完整 L3”的授权执行（**非合并/推送/预览/迁移授权**；P22 单独 L3 未执行）。
- **原始数字**：完整 `npm run test` **1163/1163 pass**（fail 0/skipped 0/todo 0；75.0m；exit 0；`npm-test.log`、`NPM_TEST_EXIT=0`）；完整 E2E 主套件 **743 passed / 4 failed**（skipped 0/flaky 0；87.7m；exit 1）；目录套件 **31 passed / 0 failed**（10.1m；exit 0）；**主失败未短路目录**；总 exit 1（97m45s）；`retries=0`/`workers=1`/独立临时库/独占端口。
- **4 失败分类**：① **FL-09 既有 OPEN ×2**：`list-ux-a-resize.spec.ts:50` inbound/outbound longtask 54/51ms >50ms；隔离 `--repeat-each=5` 复现 **5/10** 失败（inbound 3/5、outbound 2/5）；P23 未改该 spec/拖拽路径/`components/**`；P23 无用户批准 FL 例外（R1 时），不自动当通过/不关 FL/不写全绿；② **新增 p5-3 ×2**：`p5-3-owner-capability-catalog.spec.ts:401/459` `ownerOption` 下拉未找到刚建货主（`选品货主乙67ef49`/`商品能力货主d94177`；全量累计货主+选项窗口；helper 未输入搜索）；隔离 `--repeat-each=5` **10/10 通过** → 共享状态/测试隔离，非产品缺陷、非确定性；新增失败按纪律停下、未自动第 2 次；T3 t45 测试修复（`ownerOption` 搜索定位）见 §7.8，T8 t46 复核 pass（Low：`t45-web-tsc.log` 0B/`.exit=0`）。
- **判定**：**L3 未通过 → 不可验收/合并推进**；本次为合并候选**第 1 次完整 L3**（默认最多 2 次；未自动第 2/3 次；无第 3 次）；FL-09 保持 OPEN、p5-3 新失败需登记/修复；不可合并。
- 证据：`.local/evidence/p23/t7/final-l3.md`、`.local/evidence/p23/t7/final-l3/`（`failures-main/`（4 失败 trace/error-context/截图/API 日志）、`e2e/`、`isolation/`（5 失败目录；list-ux 5/10、p5-3 10/10 pass）、`npm-test.log`、`npm-test-exit.txt`、`npm-test-e2e.log`、`npm-test-e2e-exit.txt`）。

### 7.8 用户决定与第 2 次完整 L3 计划（2026-12-18；`DECISION_LOG` P23-52）

- **用户决定（2026-12-18）**：① **修 p5-3 测试隔离并跑第 2 次完整 L3**（T3 t45 仅测试 owner 搜索定位 → T8 t46 复核 pass → 新 SHA → T7 t48；本次为默认最多 2 次中的第 2 次；不自动第 3 次）；② **批准 P23 的 FL-09 既有 OPEN 例外**（**不关闭 FL、不写全绿**；若第 2 次仅剩 FL-09 失败按**原始数字**交付候选；**不自动继承 P5-3 旧例外**；FL-09 保持 OPEN；本次例外仅 P23 合并候选这一次 L3；最终验收/合并仍由用户决定）；③ **接受 T9 的 AD-1/AD-6 为可接受偏差/残余**（AD-1 F-08 1280=7 行 vs 目标 9；AD-6 200% 字段/编号 1280 横滚 1088/404；用户接受；如后续需优化另议；不阻断本次 L3）。AD-2…AD-5、AD-7、L-2…L-8 等残余继续记录。
- **T3 t45 修复（p5-3 测试隔离；仅测试；产品零改动）**：仅改 `tests/e2e/p5-3-owner-capability-catalog.spec.ts`（+8/-2）：本文件 `ownerOption` 点击/聚焦「货主」后先 `fill(name)` 触发 `MasterSelect` 既有 `showSearch` 服务端检索，再断言目标选项可见并点击（切换清空确认/清空等待不变）；「商品建档按货主能力」抽屉内同样 click+`fill(owner.name)` 再断言/选择。**断言全部保留**（刚建货主可见可选、切货主清空/计量回落/商品按货主隔离、受限能力回退/禁用包吨、备注隐藏/外部编码/单位必填、operator 上传候选/不发布、其他 P5-3 用例原断言）；无 retries/sleep/fixme/新键盘 E2E；未改共享 helper/其他 spec/产品/API/契约/权限/门禁。**验证（T3 自测；非 L3）**：`npx tsc --noEmit -p apps/web` exit 0；`p5-3-owner-capability-catalog.spec.ts --retries=0 --workers=1 --repeat-each=5`（独立临时库/独占 4313/5176）**35 passed / 0 failed exit 0**（6.8m；7 tests×5；每轮新建 9 个货主、累计 45 个新货主+种子，覆盖首屏 20 条窗口累计场景）；未跑完整 test/完整 E2E/L3；报告 `.local/evidence/p23/t3/l3-p5-3-isolation.md`、日志 `.local/evidence/p23/t3/logs/t45-*`。**T8 t46 复核 pass**（无 blocker/high/medium/low 产品 finding；报告 `.local/evidence/p23/t8/review-t3-p5-3-isolation.md`；**Low 证据记法 1 项**：`t45-web-tsc.log` 0 字节/`t45-web-tsc.exit` exit 0、repeat5 日志无 EXIT_CODE 文本；T7 第 2 次 L3 统一保存带 EXIT_CODE 日志）。
- **第 2 次 L3 计划**：T3 t45 修复（仅测试，见上）→ **T8 t46 复核 pass** → T1 t47 记录 R1/用户决定/计划（本文件）→ 队长提交新候选（`d0b2622a` + p5-3 测试修复 + 本次 T1 docs）→ **T7 t48 在新候选 SHA 上执行第 2 次完整 P22+P23 L3**：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；**L3 后不追加提交（含 docs）**；L3 结果只落 `.local`/用户报告；**第 3 次需用户批准（不自动）**。
- **判定口径（不预写）**：第 2 次 L3 若仍有 p5-3 或新增产品/确定性失败 → L3 未通过、停下报告；若仅剩 FL-09 既有 OPEN（按 P23 本次例外）→ 按**原始数字**交付候选（**不写全绿、FL 不关闭**）；最终验收/合并仍由用户决定；**L3 通过 ≠ FL 关闭 ≠ 可合并**；用户验收、合并、推送、预览、迁移仍需用户另行明确批准；P22 单独 L3 未执行；无第 3 次（不自动；第 3 次需用户批准）。

### 7.9 第 2 次完整合并 L3 R2（t48，候选 `23e446b8`/HEAD `b09902b8`）——**未通过 / 不满足“仅 FL-09”交付口径**（2026-12-18；`DECISION_LOG` P23-53）

- 输入：T7 `.local/evidence/p23/t7/final-l3-r2.md`、`final-l3-r2/`；HEAD `b09902b8`（`23e446b8` 仅 `tests/e2e/p5-3-owner-capability-catalog.spec.ts`；`b09902b8` 仅 docs）；`d0b2622a..b09902b8` 产品/API/契约/迁移/依赖零 diff；工作区干净；T7 未改产品/测试/docs、未 commit/push、未做第 3 次；`retries=0`/`workers=1`/独立临时库/独占端口。
- **原始数字**：完整 `npm run test` **1163/1163 pass**（fail 0/skipped 0；72.2m；exit 0）；完整 E2E 主套件 **745 passed / 2 failed**（skipped 0/flaky 0；88.9m；exit 1）；目录套件 **31 passed / 0 failed**（9.4m；exit 0）；**主未短路目录**；总 exit 1（98m20s）。
- **p5-3 修复验证通过 7/7**（R1 `:401/:459` 两处新增失败消除；T3 t45/T8 t46 pass）；R1 相关回归：`configuration-p23` 13/13、`master-p23` 15/15、`boundary` 2/2、`product-code-hidden` 2/2、`b6i4-resize-lifecycle` 2/2、`b6i4-resize-performance` 2/2（FL-20 未出现）；`catalog-p23` 9/9 等目录 31/31。
- **2 失败**：① **FL-09（用户批准 P23 本次例外内）**：`list-ux-a-resize.spec.ts:50` inbound longtask **54ms** >50ms（outbound 本次通过）；隔离 `--repeat-each=5` inbound **1 passed/4 failed**（可复现）；FL-09 保持 OPEN、不关闭、不写全绿；② **FL-05 复发（不在例外内）**：`inbound-list-toolbar.spec.ts:46` 第 54 行 `expect(trigger(page)).toBeFocused()` 失败——Escape 关闭视图菜单后焦点未回「视图」按钮（Expected focused / Received **inactive**，5s 超时）；**FL-05 已于 P21 关闭**（产品修复 `e61a92e7` + 修复后 repeat 5/5）；R1 同产品该 spec 通过；R2 相对 R1 产品零改动；隔离 `--repeat-each=5` **5/5 通过** → **环境/测试时序（焦点恢复）**、非本次改动引入的确定性回归；**需重开/登记 FL-05**；③ R1 的 p5-3 两条已消除。
- **判定**：**不满足“仅 FL-09 为唯一失败项”的交付口径 → L3 未通过、不按例外交付候选、不可验收/合并**；本次为 P23 合并候选**第 2 次完整 L3**（默认上限 2 次已到）；**未自动第 3 次**；第 3 次需用户明确批准并登记原因；若任何提交→新 SHA→再完整 L3；禁止同 SHA 反复碰绿；**L3 后不追加提交（含 docs）**；**L3 通过/按例外交付 ≠ FL 关闭 ≠ 可合并**。
- 证据：`.local/evidence/p23/t7/final-l3-r2.md`、`.local/evidence/p23/t7/final-l3-r2/`（`failures-main/`（inbound-list-toolbar、list-ux-a-resize inbound + hover-tooltip 附件；trace/error-context/截图/API 日志）、`e2e/`、`isolation/`（inbound-list-toolbar 5/5 通过；list-ux inbound 1/5 通过）、`npm-test.log`、`npm-test-exit.txt`、`npm-test-e2e.log`、`npm-test-e2e-exit.txt`）。

### 7.10 用户决定：重开 FL-05、P23 例外、批准第 3 次完整 L3（2026-12-18；`DECISION_LOG` P23-54）

- **用户决定（2026-12-18）**：① **重开 FL-05**，给 **P23 本次例外**（**不关闭、不写全绿、仅本次、不自动延伸**；证据：R1 同产品该用例通过、R2 相对 R1 产品零改动、隔离 repeat5 **5/5 通过**；分类 **环境/测试时序（焦点恢复）**；FL-05 重开登记于 `E2E_FLAKE_LEDGER`，P21 关闭历史保留不改）；② **批准第 3 次完整 L3**（默认上限已到，**登记原因**：第 2 次仅剩 FL-09（用户例外内）与 FL-05 复发（环境/测试时序；隔离 5/5、R1 同产品通过、产品零改动），无新增产品/确定性缺陷；p5-3 修复验证通过 7/7；为在仅余既有/环境项下完成合并候选门禁，用户批准第 3 次）；③ **第 3 次判定口径**：仅 FL-09 与/或 FL-05 例外可为失败项 → 按**原始数字**交付候选；其他新增/产品/确定性失败 → L3 未通过、停下报告；**不关闭 FL、不写全绿**；**不自动第 4 次**；L3 后不追加提交（含 docs）；验收/合并/推送/预览/迁移仍待用户。
- **新候选构成**：`23e446b8`（p5-3 测试修复）+ `b09902b8`（HEAD；R1/用户决定/T8 pass docs）+ 本次 T1 docs（**docs-only；产品/测试零改动**）；T1 写完后队长提交 docs-only 新 SHA；**T7 在该 SHA 上执行第 3 次完整 P22+P23 L3**：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；**L3 后不追加提交（含 docs）**；L3 结果只落 `.local`/用户报告。
- **判定（不预写）**：仅 FL-09 与/或 FL-05 例外失败 → 按**原始数字**交付候选（不写全绿、FL 保持 OPEN/FL-05 重开/不关闭）；其他失败 → L3 未通过、停下报告；**L3 通过/按例外交付 ≠ FL 关闭 ≠ 可合并**；用户验收、合并、推送、预览、迁移仍需用户另行明确批准；P22 单独 L3 未执行；**无第 4 次（不自动）**。

### 7.11 第 3 次完整合并 L3 R3（t51，最终候选 `00806e2e`，docs-only）——**未通过 / 不满足“仅 FL-09 与/或 FL-05”交付口径**（2026-12-18；`DECISION_LOG` P23-55）

- 输入：T7 `.local/evidence/p23/t7/final-l3-r3.md`、`final-l3-r3/`；HEAD `00806e2e`（相对 `b09902b8` 仅 11 docs；产品/API/契约/迁移/测试零 diff）；工作区干净；T7 未改产品/测试/docs、未 commit/push、未做第 4 次；`retries=0`/`workers=1`/独立临时库/独占端口；主→目录串行不短路。
- **原始数字**：完整 `npm run test` **1163/1163 pass**（fail 0/skipped 0；71.7m；exit 0）；完整 E2E 主套件 **744 passed / 3 failed**（skipped 0/flaky 0；101.3m；exit 1）；目录套件 **29 passed / 2 failed**（14.5m；exit 1）→ **目录未全过**；主未短路目录；总 exit 1（115m51s）。
- **通过项**：p5-3 **7/7**、`configuration-p23` 13/13、`master-p23` 15/15、`boundary` 2/2、`product-code-hidden` 2/2；**FL-09 与 FL-05 本轮未出现**（`list-ux-a-resize` 2/2、`inbound-list-toolbar` 3/3）；`catalog-abandon` 2/2、`catalog-exports` 4/4、`catalog-handoff` 1/1、`catalog-p23` 9/9、`catalog-query` 1/1、`catalog-ui-states` 7/7、`catalog-versioning` 2/2。
- **5 失败（均不在本轮批准例外内）**：① **FL-20 既有 OPEN**：`b6i4-resize-performance.spec.ts:27` inbound longtask **70ms** >50ms；隔离 `--repeat-each=5` **0/5 通过**（5/5 复现）；环境/性能阈值（与 FL-09 同族）；P23 未改该 spec/拖拽路径/`components/**`；② **环境/负载超时 4 条**：`web-lists.spec.ts:40` stock 30s 超时（隔离 10/10 通过；R1/R2 同产品通过）、audit 30s 超时（隔离 10/10 通过）；`catalog-upload-errors.spec.ts:15` invalid-encoding fixture 60s 超时（隔离 10/10 通过）、`:30` invalid-snapshot `loginCatalog` heading 5s 不可见（隔离 10/10 通过）；③ **三轮对比** R1/R2/R3 失败集合不同（同产品代码；R2 仅 p5-3 测试、R3 仅 docs）；**无产品确定性回归证据**；未修产品测试/未加 retries/未重跑完整。
- **判定**：**L3 R3 未通过 / 不满足“仅 FL-09 与/或 FL-05 例外”的交付口径**（5 失败均非该例外 + 目录未全过）→ 不可验收/合并；本次为 P23 合并候选**第 3 次完整 L3**（用户明确批准、默认上限已到）；**未自动第 4 次**；L3 后不追加提交（含 docs）。
- **FL 状态**：FL-05 重开 OPEN；FL-09 OPEN；**FL-20 OPEN（本轮未获批例外）**；均不关闭、不写全绿；FL-05/FL-09 本轮未失败 ≠ 关闭（仍 OPEN）。
- 证据：`.local/evidence/p23/t7/final-l3-r3.md`、`.local/evidence/p23/t7/final-l3-r3/`（`failures-main/`、`failures-catalog/`、`e2e/`、`isolation-main/`（FL-20 0/5；web-lists 10/10）、`isolation-catalog/`（10/10）、`npm-test.log`、`npm-test-exit.txt`、`npm-test-e2e.log`、`npm-test-e2e-exit.txt`）。

### 7.12 用户决定：FL-20 与 4 条环境超时 P23 例外、批准第 4 次完整 L3（2026-12-18；`DECISION_LOG` P23-56）

- **用户决定（2026-12-18）**：① **FL-20 保持 OPEN，给 P23 本次例外**（同族 FL-09；空载 5/5 复现 70ms；P23 未改该 spec/拖拽路径/`components/**`；**不关闭、不写全绿、仅本次、不自动延伸**）；② **4 条负载/超时按环境例外接受**（`web-lists` stock/audit 30s；`catalog-upload-errors` fixture 60s/login 5s；隔离 10/10 通过；R1/R2 同产品通过；**不改测试超时/断言**；仅本次、不自动延伸）；③ **批准第 4 次完整 L3**（默认上限已到；**登记原因**：R3 仅 FL-20 + 4 条环境/负载超时，无产品确定性缺陷；FL-09/FL-05 本轮未出现；p5-3 7/7；先 docs-only 新 SHA 记录后执行；任何提交→新 SHA 后再完整 L3；不自动第 5 次）。
- **判定口径**：仅 **FL-09 / FL-20 / FL-05 / 环境负载超时例外**可为失败项 → 按**原始数字**交付候选；其他**产品/新增/确定性/目录失败** → L3 未通过、停下报告；**不关闭 FL、不写全绿**；不自动第 5 次；L3 后不追加提交（含 docs）；验收/合并/推送/预览/迁移仍待用户。
- **新候选构成**：`00806e2e` + 本次 T1 docs（**docs-only；产品/测试零改动**）；T1 写完后队长提交 docs-only 新 SHA；**T7 在该 SHA 上执行第 4 次完整 P22+P23 L3**：完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；**L3 后不追加提交（含 docs）**；L3 结果只落 `.local`/用户报告。
- **边界（不预写）**：仅上述例外失败 → 按**原始数字**交付候选（不写全绿、FL 保持 OPEN/FL-05 重开/不关闭）；其他失败 → L3 未通过、停下报告；**L3 通过/按例外交付 ≠ FL 关闭 ≠ 可合并**；用户验收、合并、推送、预览、迁移仍需用户另行明确批准；P22 单独 L3 未执行；**无第 5 次（不自动）**。

## 8. Wave 0–5 验收矩阵

| Wave | 交付/门禁 | 验收要点 | 状态 |
|---|---|---|---|
| Wave 0 | T1 规格/验收/决策/批次/治理 §29/需求/报告 + 规格注记；T2/T3/T5/T6R/T7/T8 提交 18 项复核；T1 t9 收口（含 T9 基线引用、对齐项关闭）；T9 基线（t8） | 材料读全；边界/不变量/不做项明确；18 项复核已提交（无漏项；A-01/S1/S2/S3 纳入；G-01/G-02/G-03 登记）；台账/决策/规格精度修订；T9 基线 170 图/26 场景（G9 接受为 `5ba47cda` 基线证据、不重拍；9 缺口/10 模拟态登记）；只改 docs/`.local`、不跑测试/构建/E2E、不 commit/push；设计复评另记 | **T1 已交付并收口（2026-12-17）**；18 项复核已提交；**T9 基线已完成**；不写验收通过 |
| Wave 1 | 契约 K1（含 K1b 时间 ISO）/K2/K3/K4 + OpenAPI + 后端根因（MC-01/02/05/07/09/14 服务端）+ **A-01 gate.allowed + S2 联系人投影** + 导出 owner 可筛选校验 + **B 决策：存量映射两路径纳入 bulk 256KB 上限（合法 1,000 可提交、1,001 显式 422）** + 权限不变核对 | L0 + 定向 API/契约测试 + `npm run openapi`；无新迁移；测试覆盖三行样本/计数/指纹/分类精确/搜索字段/轨迹版本/时间 ISO/gate 语义/联系人投影/bulk 256KB 与 1000–1001 边界（非 413/ZodError/500） | 进行中（T2 t10） |
| Wave 2 | 基础资料 Web（六页签 A + 密度、批次抽屉 B、收送货/作业设置、导入导出、搜索/质量条）+ **S1/S2/S3** + 相关 E2E | L0 + 定向 Web 单测 + L1 定向 spec + build（按合同）；1440/1280 截图/量测（商品 ≥8/≥6、客户/货主同屏）；MC-05/06/07/09/10/11/12/15/17(字段入口)/18 | 待开始 |
| Wave 3 | 业务配置 Web（四块 B + 字典选择器/表单异常）+ 相关 E2E | 同上；MC-02/08/12/17(编号)/18；**六参数含 pageSize、dateKey、字典/字段 total 不闪 0**；文件边界按定稿 | 待开始 |
| Wave 4 | 条码目录 Web（查询 B/管理目录 B/轨迹/交接范围/旧目录）+ **A-01 入口守卫、换货主 key 重置、回焦、1280 首屏** + **多货主映射口径文案/旧全局标注/回归（M-01/CAT-11/BC-14）** + 相关 E2E | 同上；MC-03/04/13/14/16/18；不改权限/写链；K1b 时间消费；**T2 不改映射机制** | 待开始 |
| Wave 5 | T7 验证/L2/量测 + T8 评审 + T9 设计审计（**改版后在干净候选上用同场景/同夹具/同视口重拍 `after` 并与 Wave 0 基线对照**）+ T1 收口 docs + P22+P23 合并候选一次完整 L3（**T7 唯一执行者**） | 子批不跑完整 test/E2E；`apps/web/tests` 补充跑并记录；impact-map T7 维护（4 处缺口+新 spec）；T8 18 项+A-01/S1–S3 关闭；T9 principle gap 0（含 G1–G8 补拍）；closeout docs 入候选；L3 主/目录分别、exit 0、无重试/无新 FL；失败冻结/分类/新 SHA；不写未通过项 | 待开始 |

## 9. 当前状态与下一步

- **已完成（Wave 0，T1，docs-only）**：读审查材料（`REPORT.md`、`INDEX.md`、`FILES.md`、`VERIFY.md`、`gallery.html`/`prototype.html`、`source/*-results.txt`）、实际打开关键图（对照图 3 张、推荐稿 A/B 多张、`p23-readonly-*` 3 张）与当前代码/规格；新建 `P23_SPEC`/`P23_ACCEPTANCE`；`DECISION_LOG` P23-1…P23-14；`IMPLEMENTATION_PLAN` P23；`PRODUCT_MASTER` P23 入口；`TEAM_TEST_GOVERNANCE` §29；同步 `MASTER_DATA_SPEC` §16、`PAGE_REDESIGN_SPEC` P23 段、`MASTER_CONFIG_TEAM_ALIGNMENT` §7、`CATALOG_PAGE_SPEC` §19、`NUMBERING_SPEC` §8；建立 `.local/requirements/p23-master-config.md` 与 `.local/evidence/p23/t1/wave0.md`。
- **已完成（Wave 0 收口补充，T1，2026-12-17，docs-only）**：汇总 T2/T3/T5/T6R/T7/T8 复核（18 项全部成立/部分成立，无漏项；A-01/S1/S2/S3 单列并纳入；G-01/G-02/G-03 登记既有缺口/注记）；修订本文件 §2 台账与 §2.5、§3–§9；同步 `P23_SPEC`、`DECISION_LOG` P23-15…P23-22、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`TEAM_TEST_GOVERNANCE` §29、五个规格与 `WEB_UX_SPEC` §14.16/`P11_ACCEPTANCE` 注记；记录 T7 为 impact-map 唯一 owner 与合并候选 L3 唯一执行者、密度门槛、六参数、版本比较字段、时间 ISO、操作列宽、契约细节与文件 owner。**未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push；不写实现/验收/L3 通过。**
- **未执行/待办**：T9 设计复评（Wave 5 改版后在干净候选同场景/同夹具重拍后对照）；Wave 1–4 实现与验证（T2 进行中）；整改后 T7 L2/量测、T8 评审、T9 设计审计；T1 收口；P22+P23 合并候选与完整 L3；用户验收；合并/推送/重建预览/迁移应用（待批）。
- **待用户/队长处置（非实现缺陷）**：T8 W0-06 凭据处置（审查报告 §2 自曝本地演示密码/预览库凭据风险）——更换本地演示密码与预览库凭据、不复用泄露凭据、未经用户批准不查询/删除登录审计、P23 文档/证据/提交不得出现任何密码或库凭据。
- **用户 2026-12-17 新关切（已登记，非缺陷）**：多货主条码→商品映射不得按条形码前缀/位置推断（如 `003A0001598→003`）；当前机制按货主作业设置“商品编码列”值→同货主 `external_code` 匹配（无编码列/未匹配=未映射、仅参考重量；同码可跨货主映射不同商品；legacy 只读、不用于新上传/当前归属）；**T5 Wave 4** 文案/旧全局标注/回归（M-01/CAT-11/BC-14）；**T2 不改映射机制**；未来“货主级显式商品别名/映射表”或“按货主配置条码解析规则”属新增需求，先登记另批；无迁移/契约。
- **T2 t10 裁决 B（2026-12-17，已登记）**：存量映射 1,000 动作在全局 10KB 限制下会被前置 413；裁决将 `/api/v1/master/options/legacy/{preview,apply}` 纳入既有 **bulk 256KB** 请求上限（`JSON_BODY_BYTES.bulk`；T2 改 `apps/api/src/app.ts` + `bulk-request-limits.test.ts`），合法 1,000 动作可提交、1,001 由服务层 422 `MASTER_OPTION_PLAN_TOO_LARGE`（非 413/ZodError/500）；`totalItems` 仍供 T6R 提前阻断；不改其他接口/限流策略/权限/迁移（`DECISION_LOG` P23-24；MC-12/CFG-03/BC-02/§8 Wave 1）。
- **T9 Wave 0 基线（已完成，t8；`DECISION_LOG` P23-25）**：170 张/26 场景（A 5/5、B 6/6、C 5/5、E 1/1，exit 0）；报告 `.local/evidence/p23/t9/baseline.md`、索引 `.local/evidence/p23-baseline/`；G9 裁决接受为 `5ba47cda` 基线证据、不重拍；关键基线复现、9 项缺口、10 项模拟态、三方对照安排见 §5.3。**设计复评未做（Wave 4 后由 T9 独立执行）**。
- **T1 t9 收口（2026-12-17，docs-only）**：`P23_SPEC` 附录 A 关闭 T2 §20 / T8 W0-19 等对齐项；本文件补 T9 基线引用/证据/边界、§9、§10；`DECISION_LOG` P23-25；`.local/p23-test-ledger.md` 建立；18 项最终结果保持“复核已提交；待整改/待验收（不预写）”。未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push。
- **Wave 1 T8 评审（t11，needs_revision；`DECISION_LOG` P23-26，详见 §2.7）**：T8 `review-t2-wave1.md`（基线 `1edf30a6` + T2 工作区 diff）确认范围/不变量干净、OpenAPI 299/299·344/344、01/05/07/09/11/12/14/A-01 主要行为通过；**F-01（High）旧格式持久化幂等结果（`idempotent_commands.result_json` 的 `catalog.upload`/`catalog.copy_legacy`）在 `catalogVersionSchema` ISO 收紧后无法解析 → GET/重放 500**；**F-02** 车辆无业务编码不返回 `ref`（已登记；T2 修 JSDoc；T3 消费）；**F-03** B 决策测试缺 1,000 apply（两前缀）/alias apply 1,001；F-04 preview OpenAPI 带仅 apply 的 `expectedFingerprint`（T2 拆 schema/注明）；F-05 注释 P23-12→P23-24（T2）；F-06 T2 日志 exit code/回归批非最终态 → T7 最终态 L2 重跑记台账；F-01/F-03 由 **T2 t17 修复后 T8 t18 复核**；F-07 残余（05 未加 `categoryName`、G-01 不纳入、K1b 范围、`ref` 内部标识、旧库 055/057 仅定向、未跑完整 test/E2E/L3）保留台账并在 Wave 2/4 跟踪。
- **T2 t17 修复登记（2026-12-17；`DECISION_LOG` P23-27；详见 §2.7.1）**：F-01 已修（`catalog/read.ts` 内联 `normalizePersistedCatalogResultVersionTimes`/persisted schemas；覆盖 `GET /catalog/uploads/:id`、`catalog.upload` 重放、`catalog.copy_legacy` 重放；旧行只读归一/不改写/无迁移；新契约仍 ISO）；F-02 JSDoc 已改；F-03 测试补齐（1,000 apply 两前缀→200、`/master-data` apply 1,001→422、保留 413 对照）；F-04 preview 请求 schema 拆分（仅 `actions`）+ OpenAPI 重生成；F-05 注释 P23-24（两前缀 4 条，已闭合）；F-06 t17 日志 `EXIT_CODE=0`（tsc-api/catalog-http/master-options/openapi-schemas/catalog-repair/openapi/check-preflight/bulk-request-limits），**T7 Wave 1 收口 L2 最终状态重跑受影响面仍为待办**；F-07 残余保留。**t17 自动生成 inScope/changedPaths 不完整（实改还含 `catalog/upload.ts`、`catalog/legacy.ts`、`master-options.ts`、`catalog-http.test.ts`、`openapi-schemas.test.ts`、`docs/api/*` 等）——以 `git diff` 实际为准，不因工具声明缺口否定修复。** **F-01/F-02/F-03/F-04 待 T8 t18 复核，T1 不写关闭/通过**；`docs/api/*` 由 T2 重生成、未提交，待 T18 pass 后队长统一提交代码+生成物。
- **Wave 2 T3 评审通过（`review-t3-wave2.md`；T8 t22 复核 pass；`DECISION_LOG` P23-28/P23-35/P23-36，详见 §2.8/§2.8.1/§2.8.2）**：T8 评审 T3 Wave 2 初版（基线 `f1319a7a` + 工作区，仅 T3 范围）：范围干净、01/S1/S2/S3、05、06、07/09/11、10、12、15、18、K3、A 主体落地；**F-01 High**（打开/关闭批次抽屉触发 `useLocation().key` 变化重置商品筛选/页码）→ **T3 t21 修复**（导航键剔除 `productId`/`view` 或仅切签/质量/搜索触发；补 E2E；T1 复核 #06 验收）；**F-02–F-06 Medium**（外部编码草稿未纳入导出 pending；商品/批次空态漏自定义字段/生产日期筛选；批次搜索非受控/清除不清显示；新 E2E 表头「客户名称」vs「名称」；作业设置 409 可被窗口焦点刷新绕过）；**F-07–F-13 Low**（商品操作列 170 vs 150 待 T3 证据/选择；密度待 T7/T9 实测；联系人抽屉错误/加载空表；原生 title 不可聚焦；导入未失效 master-options；备注不计 dirty；F-13 untracked/preflight exit 由 T7 最终 L2）；**T3 t21 修复已交；T8 t22 复核 pass：F-01–F-07/F-09–F-13 关闭；F-08 残余（商品 1440≥8/1280≥6、客户/货主双宽同屏、200% 文案缩放/焦点返回/键盘连续切换）留 T7/T9 实测；Low 残余（导出禁用 Tooltip 焦点、owner-capability 标题取 baseline、refreshLatest 极端竞态、批次抽屉去默认 X）记录；E2E `master-p23` 15/15、5 spec 跨轮 40/40；T7 仍需独立最终 L2；新增 untracked 随实现提交（未提交，队长统一提交）**；T6R 两处漂移归 t14；p5-3 route/清活动行夹具记 T5/T7 复核、未放宽 A-01/权限。
- **Wave 4 T5 评审通过（`review-t5-wave4-r2.md`；T8 t26 复核 pass；F-01 含 T2 t24 复核通过、F-02–F-05 关闭、F-06 Low 证据残余；`DECISION_LOG` P23-29/P23-31/P23-37/P23-38，详见 §2.9/§2.9.1/§2.9.2/§2.9.3）**：T8 结构化字段误填 pass 已更正、任务 failed，以报告/evidence_note 为准；范围干净（仅 `features/catalog/**` + catalog 测试/新 3 文件）；03/04/13/14/16/18/A-01/M-01 主体落地；**F-01 High**（`handoff-clients.tsx` `lastSeen` 无 `Z` UTC 文本直接 `listTime` → 早 8 小时/可能 Invalid Date）→ **T2 t24 已修（后端 `isoDate` 归一 + 契约 `handoff.ts` `z.iso.datetime()`；见 §2.9.1）**；T5 t25 直接 `listTime` 消费待；**F-02 Medium** 管理目录顶部候选状态发布/放弃后失真；**F-03/F-04 Low**（无版本 spec-summary 假 0；baseRevision 未参与基准标签）；**F-05 Low** 新 E2E 未跑/A-01 只验上传未验复制/422·换货主·规格分组缺测/T6R 并行 tsc 不归 T5 → T7 最终 L2/目录套件/T9 量测；T5 t25/T2 t24 修复后 **T8 t26 复核**；均未关闭；T3 的 p5-3 夹具属 T3、impact-map 属 T7。
- **Wave 3 T6R 评审通过（T8 t28 pass）与 T7 impact-map 收口（t16）**（`DECISION_LOG` P23-30/P23-32/P23-33/P23-34，详见 §2.10/§2.11/§2.11.2）：T6R Wave 3（t14）实现完成（02/08/12/17/18 配置侧 + 草稿保护 + K2 消费；共享 `components/**` 零改动；两处 T3 漂移已同步；`configuration-p23` 已由 T7 登记）；**T8 t28 复核 pass：F-01/F-02/F-03/F-04/F-06 关闭；`CustomFieldEditor` 内部 `useIsAdmin` 防御未加 → Low residual（不阻断/无需另派）；F-05 残余（新 `configuration-p23` 12 例→T7 收口 L1/L2、200%/B 视觉→T9、`dictionaryCopy.displayOrderHint`→T3/T9 回归）；T6R 代码已随候选 `8a21d449` 由队长提交（与 T3/T5/T2 handoff 一并）**；T7 impact-map 收口（t16）完成（169 spec 全部非 `all` 显式引用、14/14 pass；t15 有效缺口保留、configuration 两项保守追加回退、owner-capability 新条目保留、三份 P23 新 spec 全登记；只改 impact-map 与 `.local`）。
- **下一步**：**T7 t51 第 3 次完整 L3 未通过/不满足“仅 FL-09 与/或 FL-05”交付口径**（`00806e2e`，docs-only；单测 1163/1163；主 744/3 failed [FL-20 70ms + web-lists 30s×2]；目录 29/2 failed [catalog-upload-errors 60s/5s]；p5-3 7/7；FL-09/FL-05 本轮未出现）；**用户决定（2026-12-18）**：FL-20 保持 OPEN + P23 本次例外；4 条环境/负载超时 P23 例外（不改测试）；批准第 4 次完整 L3（默认上限已到，登记原因）；T1 t52 文档登记完成 → 队长提交 **docs-only 新候选**（`00806e2e` + 本次 docs；产品/测试零改动）→ **T7 第 4 次完整 P22+P23 L3**（完整 test + 完整 E2E 主/目录分别、`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；**判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选；其他产品/新增/确定性/目录失败 → L3 未通过、停下报告；不写全绿、不关 FL；不自动第 5 次**；**L3 未通过、不写 L3/验收/合并通过；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告**；用户验收、合并、推送、预览、迁移仍需用户明确批准；P22 单独 L3 未执行。

## 10. 修订记录

- 2026-12-17（T1，Wave 0，requirements，docs-only）：新建 P23 验收方案；登记范围/不变量/不做项；建立 18 项复核与整改台账（MC-01…MC-18，含审查发现/独立复核槽/根因/整改方案/涉及文件/验收标准/最终结果，全部待复核/待整改/待验收）；页面/组件矩阵（MD/CFG/CAT/SHR/DOC/REL）；业务正确性矩阵（BC）；三方视觉对照与设计复评安排；发布单元与 P22+P23 合并候选 L3 边界；Wave 0–5 验收矩阵。**未执行任何实现/验证/验收/L3；不预写通过；未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push。**
- 2026-12-17（T1，Wave 0 收口补充，docs-only；依 T2/T3/T5/T6R/T7/T8 复核与队长决定；`DECISION_LOG` P23-15…P23-22）：18 项台账回填独立复核结论（成立/部分成立；无漏项）；新增 §2.5 A-01/S1/S2/S3 与 G-01/G-02/G-03；按 T5/T2/T3/T6R 细节修订 MC-03/04/05/06/07/09/10/11/12/13/14/16/17/18（81 字符不截断、同码重查、换货主 key、版本比较字段、时间 ISO、1280 首屏基线、回焦、六参数、dateKey、A-01、S1–S3）；§3 矩阵补密度门槛/A-01/S1–S3/十% 缺口；§4 增 BC-11–BC-13；§5 增首屏/密度门槛与 T9 基线/三方对照要求；§7/§8 明确 T7 L3 唯一执行者、`apps/web/tests` 补充跑、impact-map T7 唯一 owner；§9 当前状态/凭据处置/下一步；同步相关文档。**T1 只改 docs 与 `.local`；未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push；不写实现/验收/L3 通过；T9 基线与设计复评另记。**

- 2026-12-17（T1，Wave 0 收口补充 2 / 用户关切，docs-only；`DECISION_LOG` P23-23）：新增 §2.6 **M-01 多货主条码→商品映射口径**（非缺陷/口径确认；不按前缀/位置推断；按货主配置“商品编码列”→同货主 `external_code`；同码跨货主可映射不同商品；无编码列/未匹配=未映射仅参考重量、不猜 003；legacy 只读/不用于新上传/当前归属/复制候选不继承；T5 Wave 4 文案/旧全局标注/回归；未来货主级别名/映射表或解析规则另批）；§3.3 增 CAT-11；§4 增 BC-14；§8 Wave 4 增 T5 回归；§9 增用户关切条目。**只改 docs；无迁移/契约；T2 不改映射机制；未跑测试/构建/E2E；未 commit/push；不写验收/L3 通过。**

- 2026-12-17（T1，Wave 0 收口补充 3 / T2 t10 裁决 B，docs-only；`DECISION_LOG` P23-24）：MC-12 整改/验收增存量映射请求上限（`/master/options/legacy/{preview,apply}` 纳入既有 bulk 256KB；合法 1,000 可提交、1,001 显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`；非 413/ZodError/500；不改其他接口/限流策略/权限/迁移）；CFG-03、BC-02 同步；§8 Wave 1 增 bulk 256KB/1000–1001；§9 增裁决 B 条目。**只改 docs；无迁移/契约变更；未跑测试/构建/E2E；未 commit/push；不写验收/L3 通过。**

- 2026-12-17（T1，Wave 0 收口 / t9，docs-only；`DECISION_LOG` P23-25；T9 基线 t8 已完成）：头注/复核输入/T9 基线完成；新增 **§5.3 T9 Wave 0 真实基线**（170 张/26 场景；A 5/5、B 6/6、C 5/5、E 1/1 exit 0；证据/索引路径；G9 裁决接受 `5ba47cda` 基线证据、不重拍；关键基线复现映射 MC-01/02/03/06/07/08/09/10/13/14/15/16/17/18 与 S1/S2/A-01/M-01；9 项缺口 G1–G9 与 10 项模拟态；三方对照安排）；§7/§8/§9/§10 更新（Wave 0 完成、Wave 5 干净候选重拍）；统一“默认全部保留”措辞。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写实现/验收/视觉/L3 通过。**
- 2026-12-17（T1，Wave 1 T8 评审批注，docs-only；`DECISION_LOG` P23-26）：新增 **§2.7 Wave 1 T8 评审（t11 needs_revision）登记与处置**（F-01 High 旧持久化幂等结果 ISO 兼容/T2 t17+T8 t18；F-02 车辆无 ref 已登记/T2 JSDoc/T3 消费；F-03 B 决策测试补/T2 t17；F-04 preview OpenAPI 不带 expectedFingerprint/T2；F-05 注释 P23-12→P23-24/T2；F-06 T2 证据留痕缺口→T7 最终态 L2 重跑记台账；F-07 残余保留台账+Wave 2/4 跟踪）；MC-07/MD-03 增 F-02、BC-13 增 F-06、REL-02 增 F-02/F-04；§9/§10 更新。**只改 docs；无迁移/契约变更；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**

- 2026-12-17（T1，T2 t17 修复登记，docs-only；`DECISION_LOG` P23-27）：§2.7 回填 F-01/F-02/F-03/F-04/F-05/F-06 修复证据与状态（F-01 兼容归一/持久化 schemas/覆盖 GET uploads、upload replay、copy_legacy replay/旧行不改写/无迁移；F-02 JSDoc；F-03 测试 1,000 apply 两前缀与 alias apply 1,001；F-04 preview 请求 schema 拆分+OpenAPI 重生成；F-05 注释已改；F-06 日志 EXIT_CODE=0/T7 最终态 L2 待办）；新增 **§2.7.1**（t17 自动生成 inScope/changedPaths 不完整 → 以 git diff 实际改动为准；T2 Wave 1 实际改动清单；t17 验证表含 EXIT_CODE=0；状态：F-01/F-02/F-03/F-04 待 T8 t18、不写关闭；F-05 闭合；F-07 残余）；§9 增 t17 条目与下一步。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，Wave 2 T3 评审登记，docs-only；`DECISION_LOG` P23-28）：新增 **§2.8**（F-01 High→T3 t21；F-02–F-06 Medium 逐项列；F-07 商品操作列 170/150 待 T3 选择；F-08 密度 T7/T9 实测；F-09–F-12 跟踪；F-13 T7 最终 L2/untracked 随提交；T6R 两处漂移归 t14；p5-3 夹具 T5/T7 复核；T3 已通过项）；§9 增 T3 评审条目与下一步；§10 修订。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写关闭/通过；T3 修完 T8 t22 复核后 T1 回填。**
- 2026-12-17（T1，Wave 4 T5 评审 + Wave 3 T6R/T7 impact-map 收口登记，docs-only；`DECISION_LOG` P23-29/P23-30）：新增 **§2.9**（T5 review-t5-wave4 实际 needs_revision；F-01 High handoff `lastSeen`→T2 t24+T5 t25；F-02 Medium；F-03/F-04 Low；F-05 Low→T7 L2/T9；T5 已通过项/残余交接；T3 p5-3 夹具属 T3、impact-map 属 T7）；新增 **§2.10**（T6R Wave 3 完成待 T8 t23；T7 impact-map t16 收口：169 spec 全显式、14/14 pass；T7 最终 L2（t29）进行中、T9 待 t29）；§9 增 T5/T6R/T7 条目与下一步；§10 修订。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写关闭/通过。**

- 2026-12-17（T1，T2 t24 修复登记，docs-only；`DECISION_LOG` P23-31）：§2.9 F-01 回填 T2 t24 后端修复（`handoff/read.ts` `isoDate` 归一 `lastSeen`/`confirmedAt`；`context.resolvedAt` ISO；`handoffRecordSchema.context` 收紧 `scanContextInputSchema`；契约 `confirmedAt` nullable/`lastSeen` required/`resolvedAt` ISO；DB 原文不改写、旧 UTC 文本归一、旧库 055、权限/A-01/只读/确认逻辑不变、无迁移；测试 5/5、8/8、9/9、`EXIT_CODE=0`）；新增 **§2.9.1**（t24 自动 inScope 未含 `handoff/read.ts` → 以 git diff 实际为准；实际改动；验证表；T5 t25 消费说明）；§9 下一步更新；F-01 仍“待 T5 t25 消费 + T8 t26 复核（未关闭）”。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写关闭/通过。**
- 2026-12-17（T1，Wave 3 T6R 评审登记，docs-only；`DECISION_LOG` P23-32）：新增 **§2.11**（T6R review-t6r-wave3 needs_revision / t23 failed；F-01 Medium operator 字段页编辑入口→T6R t27+有数据行 E2E；F-02 Medium `configuration-p23.spec.ts:610` strict→t27；F-03 Low 编号 dateKey 不一致逐行日期→t27/口径；F-04 Low tsc-web.log 陈旧→t27 重存；F-05 Low 新 10 例/漂移旧 spec→T7 最终 L2、route-mock/200%/displayOrderHint→T3/T9；F-06 Low 映射加载页脚「共 0 项」观察；范围/共享组件零 diff/两处 T3 漂移同步/02/08/12/17 主体通过）；§2.10、§9、§10 同步。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写关闭/通过。**

- 2026-12-17（T1，T6R t27 修复登记，docs-only；`DECISION_LOG` P23-33）：§2.11 回填 F-01/F-02/F-03/F-04/F-06 t27 修复与状态（F-01 仅 admin 编辑+挂载门禁、operator 有数据行 E2E、组件级 `custom-field-editor.tsx` 防御未加→t28 结论/另派；F-02 `tr.ant-table-row`；F-03 逐行 `dateKey`+E2E、未新增单测；F-04 日志重存 `EXIT_CODE=0`；F-06 分页/页脚 loading-failed、复用 t14 copy 键；F-05 待 T7 最终 L2/T3/T9）；新增 **§2.11.1**（t27 登记：声明路径限制、修复、验证、状态）；§9/§10 修订。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写关闭/通过。**
- 2026-12-17（T1，T6R Wave 3 评审通过登记，docs-only；`DECISION_LOG` P23-34）：§2.11 行状态更新为 F-01/F-02/F-03/F-04/F-06 已关闭（T8 t28 复核 pass）、F-05 残余不阻断；新增 **§2.11.2 T8 t28 复核（pass）结论**（F-01 关闭+`CustomFieldEditor` 内部防御未加→Low residual 不阻断/无需另派；F-02/F-03/F-04/F-06 关闭依据；F-05 残余→T7 收口 L1/L2、T9 200%/B、T3/T9 文案；范围复核；发布判定）；§2.10/§9/§10 更新。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T3 t21 修复登记，docs-only；`DECISION_LOG` P23-35）：§2.8 F-01–F-13 回填 t21 处理与状态（F-01 导航签名剔除 productId/view+P23-F01；F-02 exportPending 含 externalDraft；F-03 cf/生产日期筛选；F-04 批次受控搜索；F-05 表头“名称”；F-06 baselineRevision/成对刷新/stale/禁保存/吸底；F-07 改回 150/840 不申请偏离；F-08 留 T7/T9；F-09 联系人抽屉错误/加载/空；F-10 可聚焦 Tooltip；F-11 导入失效 master-options；F-12 备注 dirty 但禁单独保存；F-13 preflight .exit/untracked 随提交）；新增 **§2.8.1**（t21 声明路径较窄→git diff 实际改动、E2E 15/15+跨轮 40/40、r1/r2 失败归类、L0/单测）；§9/§10 修订。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T3 Wave 2 评审通过登记，docs-only；`DECISION_LOG` P23-36）：§2.8 行状态更新为 F-01–F-07/F-09–F-13 已关闭（T8 t22 复核 pass）、F-08 残余→T7/T9；新增 **§2.8.2 T8 t22 复核（pass）结论**（F-01–F-07/F-09–F-13 关闭依据；F-08 残余；E2E 15/15+跨轮 40/40；测试/门禁；报告声明/实际差异；Low 残余：导出禁用 Tooltip 焦点、owner-capability 标题取 baseline、refreshLatest 极端竞态、批次抽屉去默认 X；T7/T9 验证项）；§9/§10 更新。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**

- 2026-12-17（T1，T5 t25 修复登记，docs-only；`DECISION_LOG` P23-37）：§2.9 F-01–F-05 回填 t25 修复（F-01 直接 listTime 无手工 UTC+单测/E2E 18:00；F-02 candidate detail+`catalogCandidateInProgress`；F-03 无版本文案；F-04 `candidateBaseState` baseVersionId+baseRevision；F-05 E2E 补强/无版本输入兼容/P23-14 回焦真实修复）；新增 **§2.9.2**（t25 登记/实际改动/验证 21/22 首轮+隔离 repeat2 2/2+catalog-p23 9/9+query/ui-states/upload-errors 全绿/并发归环境/A-01 未放宽/3 新文件 untracked）；§9/§10 更新。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T5 Wave 4 评审通过登记，docs-only；`DECISION_LOG` P23-38）：§2.9 行状态更新（F-01–F-05 关闭；新增 F-06 Low 证据残余；T2 handoff t24 复核通过）；新增 **§2.9.3 T8 t26 复核（pass）结论**（F-01 含 T2 t24 复核通过/契约/OpenAPI/旧库 055/权限不变；F-02 候选状态+残余观察；F-03；F-04；F-05；F-06 证据；范围/交付；候选 `8a21d449`）；§7 发布单元增候选 `8a21d449` 与 T7 t29/T9；§9/§10 更新。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T7 最终子批 L2 未通过登记，docs-only；`DECISION_LOG` P23-39）：新增 **§7.1 T7 最终子批 L2（t29，候选 `8a21d449`）未通过**（通过项；主 60/67、目录 30/31；隔离 6 failed/2 passed 确定性、不新增 FL；8 失败分类 ①–④ 与后续任务；A-01 未放宽；无业务回归；F-08 量测；10 截图；未测项）；新增 **§5.4 F-08 密度/双宽/关键态量测**；§2.8 F-08 行同步；§9 下一步更新；§10 修订。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T6R t31 + T5 t32 修复登记，docs-only；`DECISION_LOG` P23-40/P23-41）：新增 **§7.2**（T5 t32 `catalog-abandon` A-01 测试同步 + T8 t34 pass；T6R t31 4 类根因/修复/验证：①图标可访问名→显式 aria-label/aria-busy/aria-hidden+加载守卫；②字典关闭守卫 `saving` ref；③409 loading 为可访问名残留非卡死、409 probe 证实 isPending 回落；④下拉竞态测试；5 文件；configuration-p23+numbering 16/16 exit 0、preflight/tsc/单测 18/18；待 T8 t33→新 SHA→T7 重跑 L2→T9 t30）；§9 下一步更新；§10 修订。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T6R t31 复核通过 + 新候选登记，docs-only；`DECISION_LOG` P23-42）：新增 **§7.3 T8 t33 复核（pass）结论与新候选 `cbe95baa`/`be3ecf9f` 登记**（T6R 四类关闭：可访问名/关闭守卫/409 非卡死/下拉竞态测试；范围仅 4 产品文件+spec；16/16 exit 0；Low 观察 `saving` 500ms 锁窗口；候选 `cbe95baa`+docs `be3ecf9f` HEAD；T7 最终 L2 复验 t35 进行中；T9 t30 依赖 t35；T7 通过后 T9 审计、T1 收尾、最终 P22+P23 合并 L3；未通过前不写通过/验收）；§7 发布单元更新候选；§9 下一步；§10 修订。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T7 最终 L2 复验 t35 严格未通过登记，docs-only；`DECISION_LOG` P23-43）：新增 **§7.4 T7 最终 L2 复验 R2（t35，候选 `cbe95baa`/`be3ecf9f`）严格未通过**（通过项：map/preflight/build/openapi、迁移/计数、Web 148/148、API 45/45、目录 31/31、必跑 13 spec 67/67、额外风险面 14 spec/69 tests 67 pass；t29 8 失败修复验证通过；仅剩 2 条旧 spec 测试漂移 `boundary.spec.ts:141`、`product-code-hidden.spec.ts:53`；repeat5 0/5 确定性、不新增 FL；F-08 10/7 行残余；16 截图；F-06 证据已补齐；后续 T3 t36→T8 t37→新 SHA→T7 t38→T9 t30→T1 收尾→最终 L3）；§7 发布单元、§9 下一步、§10 修订。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T3 t36 两 spec 修复 + T8 t37 pass + 新候选登记，docs-only；`DECISION_LOG` P23-44）：新增 **§7.5**（T8 t37 pass 结论；T3 t36 两 spec 修复：`boundary` `.ant-pagination` 限定、`product-code-hidden` 先点「更多筛选」+`aria-expanded`；定向 4/4 exit 0；Low `t36-web-tsc.log` 0 字节；候选 `86dbb1bf`+`f9fc102e` HEAD 工作区干净；T7 t38 定向复验进行中；T9 t30 依赖 t38；T7 通过后 T9 审计、T1 收尾、最终 L3；L2 严格通过前不写通过/验收）；§7 发布单元、§9 下一步、§10 修订。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-17（T1，T7 最终 L2 定向复验 t38 通过登记，docs-only；`DECISION_LOG` P23-45）：新增 **§7.6 T7 最终 L2 定向复验 R3（t38，代码 `86dbb1bf`/HEAD `f9fc102e`）通过**（结论/首跑 35/35+11/11/等效主 136/136、目录 31/31/通过项/单测沿用/16 截图/F-06 日志/残余 1280 目标 9/边界 L2 通过 ≠ L3/后续 T9 t30、T1 t39、最终 L3）；§7 发布单元、§9 下一步、§10 修订。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-18（T1，T9 t30 审计登记，docs-only；`DECISION_LOG` P23-46）：新增 **§6.1 T9 Wave 5 审计（needs_revision；PG-1=1）**（PG-1 业务字典 B 表宽 5160/表头竖排/操作列非 fixed/短备注+长名称裁切；根因 `dictionary-panel`；修复 T6R t40→T8 t41→新 SHA→T7 t42→T9 t43；PG=0 才可建议 L3；PG-1 未关闭前不得进 L3；AD-1…AD-7/L-1…L-8；aligned 项；未测/边界；T1 t39 等待 t43）；§7 发布单元、§9 下一步、§10 修订。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-18（T1，PG-1 修复 + T8 t41 pass + 新候选登记，docs-only；`DECISION_LOG` P23-47）：新增 **§6.2**（T6R t40 修复/T8 t41 pass：`tableLayout="fixed"`/列宽 176/76/92/76/210/128 合计 758/`scroll.x=758`/操作列 `fixed:'right'`/表头 nowrap/`OverflowText` 省略+Tooltip；实测 926/926@1440、766/766@1280、表头 47px、编辑/更多在视口；17/17 exit 0、preflight/tsc/unit 18/18；范围仅 2 文件+测试；无产品 finding；候选 `6514d95f`+`47835497` HEAD 工作区干净；T7 t42 定向 L2 进行中；T9 t43 复评 PG=0 才可进 L3；T1 t39 等待 t43；PG-1 未关闭前不得进 L3；AD-1/AD-6/AD-7 待用户/残余）；§6.1 后续指针、§7 发布单元、§9 下一步、§10 修订。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-18（T1，T7 t42 定向 L2 通过登记，docs-only；`DECISION_LOG` P23-48）：新增 **§6.3 T7 t42 PG-1 修复后定向 L2 通过**（主 6 spec/39 tests 39/39；configuration-p23 13/13 含 PG-1 用例、numbering 4/4、custom-fields 2/2、custom-field-values 3/3、master-numbering 2/2、master-p23 15/15；dist 164/8,248,634；业务字典 1280 766/766、表头单行、操作列 fixed 视口内；F-08 10/7 残余；16 截图；F-06 日志 exit 齐；定向 L2 通过 ≠ T9 PG=0 ≠ L3；T9 t43 复评中；T1 t39 等待 t43）；§6.2 指针、§9 下一步、§10 修订。**只改 docs 与 `.local`；未改产品/测试；未跑测试/构建/E2E/L3；未 commit/push；不写验收/L3 通过。**
- 2026-12-18（T1，t39 最终收口，docs-only；`DECISION_LOG` P23-49/P23-50）：头注更新为最终收口状态；18 项最终结果回填（`最终结果` 行统一“已整改并关闭；待用户验收（不写验收通过）”；新增 **§2.12 18 项最终结果与残余**（MC-01…18 逐项关闭依据/A-01/S1–S3/G-01–G-03/M-01/F 项/评审/R2/Waves/残余与用户决定项）；§7 发布单元更新为最终候选 `6514d95f`+`47835497`+closeout docs 与 L3 计划；§9 新增 T9 t43 复评与最终收口；§10 修订。**T1 只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；L3 未执行、不写 L3/验收/合并通过。**

- 2026-12-18（T1，t47，L3 R1 与用户决定登记，docs-only；`DECISION_LOG` P23-51/P23-52）：新增 **§7.7 L3 R1（`d0b2622a`，t44）未通过**（单测 1163/1163；主 743/4 failed [FL-09×2 + 新增 p5-3×2]；目录 31/31；主未短路目录；隔离 5/10 与 10/10；L3 未通过/不可验收合并；第 1 次）；新增 **§7.8 用户决定与第 2 次完整 L3 计划**（修 p5-3 测试隔离+第 2 次 L3；FL-09 既有 OPEN 例外仅 P23 本次、不关闭/不写全绿/不继承 P5-3 旧例外；接受 AD-1/AD-6；T3 t45→T8 t46 pass→T1 t47→新候选→T7 t48；L3 后不追加提交；L3 结果只 `.local`/用户报告）；头注/§7 发布单元/§9 下一步/§10 修订。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写 L3/验收/合并通过。**
- 2026-12-18（T1，t50，L3 R2 与第 3 次 L3 用户决定登记，docs-only；`DECISION_LOG` P23-53/P23-54）：新增 **§7.9 第 2 次完整合并 L3 R2（`23e446b8`/`b09902b8`）未通过/不满足“仅 FL-09”交付口径**（单测 1163/1163；主 745/2 failed [FL-09 54ms 例外内 + FL-05 复发 Escape 焦点 5s]；目录 31/31；p5-3 7/7；R2 相对 R1 产品零改动；第 2 次；未自动第 3 次）；新增 **§7.10 用户决定**（重开 FL-05 + P23 本次例外；批准第 3 次完整 L3/原因/判定口径：仅 FL-09 与/或 FL-05 例外可为失败项、按原始数字交付；其他失败停下；不关 FL/不写全绿；不自动第 4 次；docs-only 新候选 `23e446b8`/`b09902b8`+本次 docs；T7 第 3 次完整 L3；L3 后不追加提交）；头注/§7 发布单元/§9 下一步/§10 修订。**只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写 L3/验收/合并通过。**
- 2026-12-18（T1，t52，L3 R3 与第 4 次 L3 用户决定登记，docs-only；`DECISION_LOG` P23-55/P23-56）：新增 **§7.11 第 3 次完整合并 L3 R3（`00806e2e`，docs-only）未通过/不满足“仅 FL-09 与/或 FL-05”交付口径**（单测 1163/1163；主 744/3 failed [FL-20 70ms + web-lists 30s×2]；目录 29/2 failed [catalog-upload-errors fixture 60s/login 5s]；p5-3 7/7；FL-09/FL-05 本轮未出现；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归；第 3 次 L3；未自动第 4 次）；新增 **§7.12 用户决定**（FL-20 保持 OPEN + P23 本次例外；4 条环境/负载超时 P23 例外（不改测试）；批准第 4 次完整 L3/原因/判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选，其他产品/新增/确定性/目录失败停下；不关 FL/不写全绿；不自动第 5 次；新候选 = `00806e2e` + 本次 docs（docs-only）→ T7 第 4 次完整 L3；L3 后不追加提交；验收/合并/推送/预览/迁移待用户）；头注/§7 发布单元/§9 下一步/§10 修订。**只改 docs 与 `.local`；未改产品/测试/超时/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；不写 L3/验收/合并通过。**
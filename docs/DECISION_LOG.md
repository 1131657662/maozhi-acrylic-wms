# 决策台账（DECISION_LOG）

## 资料与配置组专项整改与视觉重构（P23，用户 2026-12-17 委托；**最终收口 2026-12-18（T1 t39）；L3 R1（`d0b2622a`，t44）未通过**（单测 1163/1163；主 E2E 743/4 failed [FL-09×2 + 新增 p5-3×2]；目录 31/31；主未短路目录）；**L3 R2（`23e446b8`/`b09902b8`，t48）未通过/不满足“仅 FL-09”交付口径**（单测 1163/1163；主 745/2 failed [FL-09 54ms 例外内 + FL-05 复发 Escape 焦点 5s]；目录 31/31；p5-3 7/7；R2 相对 R1 产品零改动；第 2 次）；**用户决定（2026-12-18）**：重开 FL-05 + P23 本次例外；**批准第 3 次完整 L3** → **L3 R3（`00806e2e`，t51，docs-only）未通过/不满足“仅 FL-09 与/或 FL-05”交付口径**（单测 1163/1163；主 744/3 failed [FL-20 70ms + web-lists 30s×2]；目录 29/2 failed [catalog-upload-errors fixture 60s/login 5s]；p5-3 7/7；FL-09/FL-05 本轮未出现；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归；第 3 次；未自动第 4 次）；**用户决定（2026-12-18）**：FL-20 保持 OPEN + P23 本次例外；4 条环境/负载超时 P23 例外（不改测试）；**批准第 4 次完整 L3**（默认上限已到，登记原因：R3 仅 FL-20 + 环境超时，无产品确定性缺陷）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选，其他产品/新增/确定性/目录失败停下；不关闭 FL/不写全绿；不自动第 5 次；新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 4 次完整 L3；L3 未通过、不写通过；L3 后不追加提交；验收/合并/推送/预览/迁移待用户；18 项 MC-01…18 全部整改并关闭（T8 t18/t22/t26/t28/t33/t34/t37/t41 pass；A-01/S1–S3 关闭；G-01 不纳入/最终用户报告单列、G-02/G-03 登记；M-01 关闭，映射机制不变、新映射/迁移/全量增量/Excel 未实现待用户/设计确认）；Waves 0–5 完成；T7 最终 L2 通过（t38 等效 136/136、31/31；t42 39/39）；T9 t30 needs_revision（PG-1）→t43 复评 pass、PG=0（PG-1 closed）；AD-1/AD-6/AD-7 等残余待用户知悉（如坚持另议，不阻断本次 L3）；最终代码候选 `6514d95f` + docs `47835497`（HEAD；最终候选 = 当前候选 + 本次 closeout docs）；T7 在该最终候选 SHA 上执行一次完整 P22+P23 L3（主/目录分别、retries=0、workers=1、独立临时库）；L3 未执行、不写通过；L3 前需用户批准；合并/推送/预览/迁移/用户验收需用户批准；P22 单独 L3 未执行；FL 例外不默认继承、不自动第 3 次、L3 后不追加提交（含 docs）；L3 结果只落 `.local`/用户报告；见 P23-1…P23-56）

依据用户 2026-12-17 委托与确认：**P22 L3 暂缓，P22+P23 合并候选一次完整 L3**；18 项全部逐项复核登记；按最标准方案、不偷工减料；第 13 项不改现有交接权限/动作，只明示“本货主候选证据/全局设备交接”范围；允许必要的兼容性增量契约（轨迹 `ownerVersionNo`、映射去重商品/新增项计数、跨资料搜索稳定引用等，按需最小化）并同步契约/OpenAPI/规格，**不新增数据库迁移**；导出采用“导出筛选结果/全部命中、标准业务列”的清晰口径（不改为所见列）；视觉方向：基础资料六页签 A、批次抽屉 B、业务字典/字段配置/单据编号/存量值映射 B、条码目录查询与管理目录 B；不引入新 UI 库/字体/路由/权限/迁移，B9 打印配置不做，不扩其他模块；批号 P23、Wave 0–5、子批 L0/定向/L1/L2、组末合并 L3；FL 历史例外不默认继承；合并/推送/预览/迁移应用需用户明确批准；P22 L3 暂缓已在 P22 文档记录。**基线 P22 候选 `5ba47cda`**（master `f3d41f3f` + P22 + P22 closeout docs）；分支 `codex/p23-master-config`；主工作区；迁移 **122 文件 / 61 组 / 最新 061**（**本批无新迁移**）；计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**；角色仅 `admin` / `operator`。施工合同 [P23_SPEC.md](P23_SPEC.md)，验收方案与 18 项台账 [P23_ACCEPTANCE.md](P23_ACCEPTANCE.md)，批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P23，治理 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §29，需求记录 `.local/requirements/p23-master-config.md`，Wave 0 报告 `.local/evidence/p23/t1/wave0.md`。**T1 Wave 0 只改 docs 与 `.local`；未写产品代码/测试/契约/迁移、未跑测试/构建/E2E、未 commit/push；P23 实现/验收/L3 均未开始；P22 单独 L3 未执行（暂缓）；不启动 B9；不扩其他模块；合并/推送/预览/迁移应用另行批准；P22/P21/P20/P12/P11 历史结论保留不改。** **（Wave 0 收口补充：T1 按 T2/T3/T5/T6R/T7/T8 复核与队长决定更新本段落 P23-15…P23-22 及 `P23_SPEC`/`P23_ACCEPTANCE`/相关规格；只改 docs 与 `.local`；T9 基线/Wave 1 进行中。）**

| # | 决定 | 规格/落点 |
|---|---|---|
| P23-1 | **范围与发布单元（用户 2026-12-17 委托）**：P23 = ①基础资料 `/master-data`（6 页签/批次抽屉/收送货档案/货主作业设置/表单/导入导出/跨资料搜索/质量条）；②业务配置 `/configuration`（业务字典/字段配置/单据编号/存量值映射及相关表单异常）；③条码目录 `/catalog`（货主/当前目录与版本/查码/搜索/规格分组/轨迹/管理目录/上传候选/差异发布/版本历史/交接/旧全局目录）；④视觉重构（六页签 A、批次抽屉 B、业务配置四块 B、条码查询与管理目录 B）；⑤18 项整改与兼容性增量契约。**P22（系统管理 B + 导航 + 库存查询内边距）+ P23 属同一合并候选**；**P22 L3 暂缓，P22+P23 合并候选执行一次完整 L3；P22 单独 L3 未执行**（已在 P22 文档记录）；P23 不单独合并；不启动 B9；不扩其他模块；合并/推送/预览/迁移另行批准。 | `P23_SPEC` §1/§8；`P23_ACCEPTANCE` §1/§7；`IMPLEMENTATION_PLAN` P23；`TEAM_TEST_GOVERNANCE` §29 |
| P23-2 | **18 项全部处理（用户 2026-12-17 决定）**：`REPORT.md` §4 的 01–18 全部逐项独立复核并登记；不成立/不适用须具体证据与理由；不得漏项、不得只改文案掩盖；复核人 T2/T3/T5/T6R/T8，结论四选一（成立/部分成立/不成立/不适用 + 证据），独立于实现者；T1 汇总入 `P23_ACCEPTANCE` §2 台账（append-only）；复核结论不等于验收通过。 | `P23_SPEC` §5；`P23_ACCEPTANCE` §2/§2.4；`.local/evidence/master-config-review/2026-12-16/REPORT.md` §4 |
| P23-3 | **第 13 项：交接权限/动作不变（用户 2026-12-17 决定）**：**不改现有交接权限/动作**（确认交接、客户端归属、补充原单商品行等按现状与 `MULTI_USER_SPEC` 矩阵保留；不改 API/门禁/权限）；只明示「本货主候选证据」（按版本读取、只读展示）与「全局设备交接」（全局记录 + 现有动作）两个范围；发布确认补货主、原版与目标版、增减与变更；候选存在期间仍查当前版；`CATALOG_PAGE_SPEC` §18.2「交接只读」与现行 Web 交接动作的冲突**只登记决定**：§18.2 指候选证据只读展示，不覆盖既有 Web 交接动作（见 `CATALOG_PAGE_SPEC` §19）；实际写操作在后续独立验证环境验证；不改权限、不改写链。 | `P23_SPEC` §5 MC-13/§6；`P23_ACCEPTANCE` MC-13/CAT-08/BC-08；`CATALOG_PAGE_SPEC` §19；T8 权限/动作零 diff 核对 |
| P23-4 | **兼容性增量契约与无迁移（用户 2026-12-17 允许，按需最小化）**：K1 轨迹 `catalogBarcodeTraceResultSchema.versions[]` 增 `ownerVersionNo: number \| null`（货主内版本号，legacy/未知 null，不用全局自增号）；K2 映射预览增 `affectedProductCount`（有效非保留动作命中的商品去重）、`newOptionCount`（同类型同名去重且排除已有项）、`planFingerprint`，应用响应增 `affectedProductCount`，计划请求增可选 `expectedFingerprint`（不一致 409 `MASTER_OPTION_PLAN_CHANGED` 要求重看；保留 `totalAffected`/`appliedRows` 为覆盖处数）；K3 跨资料搜索命中增可选 `model`/`externalCode`/`ref`（`ref` 仅供程序定位、不展示/导出）；K4 质量汇总增 `duplicateNamesBy.customers/owners/warehouses`（三项之和=合计，无法核实不提供拆分并保留合计）；K5 导出无契约/列变更；K6 `npm run openapi` 重生成 `docs/api/openapi.json`/`ENDPOINTS.md` 并同步规格。**不新增数据库迁移**；不改既有端点/权限/发号/发布语义；如需增减契约项须先登记本台账并同步规格/验收后再实现。 | `P23_SPEC` §6；`P23_ACCEPTANCE` REL-02/BC-01…BC-09；`packages/contracts/src/{catalog-query,master-options,master-insights}.ts`；`docs/api/*`（实现阶段生成） |
| P23-5 | **导出口径（用户 2026-12-17 确认）**：采用「导出筛选结果 / 全部命中、标准业务列」；**不改为所见列**；按钮/说明/成功提示明确“全部命中、使用标准列，上限 20,000 行”；标准列以服务端既有固定表头为准（商品 14 列：货主/品名/规格/商品分类/外部编码/包装类型/包装颜色/扎带颜色/单位/最低库存预警(吨)/最高库存预警(吨)/备注/状态/更新时间；其余按现有标准列）；货主导出无编码；列偏好不影响标准列；保留 20,000 行上限与 422 `EXPORT_TOO_LARGE`；跨页/自定义筛选/列偏好场景导出一致。 | `P23_SPEC` §5 MC-11；`P23_ACCEPTANCE` MC-11/MD-12/BC-06；`MASTER_DATA_SPEC` §16 |
| P23-6 | **视觉方向（用户 2026-12-17 确认）**：基础资料六页签 **A**（全宽列表、状态紧跟名称、常用操作留表内、低频进更多、不采用右侧 320 常驻卡）；批次抽屉 **B**（复用本次选择、标题带货主/商品/规格、等级说明）；业务字典/字段配置/单据编号/存量值映射 **B**（字典左侧四类分类+共用/停用说明并窄屏回退分段；字段按业务含义合列；编号下一号前置+仅规则相同时合并共用说明；映射逐项确认与“涉及 N 处商品资料值/预计新增 N 个字典项”）；条码目录查询与管理目录 **B**（输入与结论并排、改码失效、目录搜索独立；管理目录固定章节+960 抽屉+`?manage=1`）；参考图为意图参考非像素稿；1440×960/1280×800 双宽；T9 非实现者设计理念审计（principle gap 必须修复，acceptable deviation 记录理由与影响）；不为像参考图引入新库/字体或像素返工。 | `P23_SPEC` §3；`P23_ACCEPTANCE` §5/§6；`PAGE_REDESIGN_SPEC` P23 段；`MASTER_DATA_SPEC` §16；`CATALOG_PAGE_SPEC` §19；`NUMBERING_SPEC` §8；`MASTER_CONFIG_TEAM_ALIGNMENT` §7 |
| P23-7 | **不引入库/字体/路由/权限/迁移；B9 不做；不扩模块（用户 2026-12-17 确认）**：沿用 React 19.3.1/Umi Max 4.7.3/antd 6.7.0/ProComponents 3.1.15-9/`@ant-design/icons` 6.3.2/React Query 5.107.1 与 theme token；不新增/删除路由（含隐藏）、侧栏/菜单组、权限点、角色、写接口、表/列/索引；迁移保持 122/61/最新 061 无新增；B9 `/print-config` 不做；不改 P22/P21/P20/P12/P11 历史结论与验收数字；不改库存/单据/盘点/关账/备份/编号发号/导入确认/目录发布写链；不扩系统管理/导航/库存查询/入出库/报表等模块；超范围先停下报告。 | `P23_SPEC` §1.2/§1.3；`P23_ACCEPTANCE` §1/REL-01 |
| P23-8 | **Wave 0–5 与子批边界（用户 2026-12-17 确认）**：Wave 0 只读材料+规格/决策/验收/台账框架（T1）；Wave 1 契约/OpenAPI/后端根因（T2）；Wave 2 基础资料 Web（T3）；Wave 3 业务配置 Web（T6R）；Wave 4 条码目录 Web（T5）；Wave 5 测试同步/T7 独立验证与 L2/量测、T8 评审、T9 设计审计、T1 收口、P22+P23 合并候选一次完整 L3。子批只做 **L0** `check:preflight` + 定向 API/契约/Web 单测 + **L1** `test:e2e:impact`（impact-map 先行、无映射 fail closed；`all` 时按合同定向 spec 集）+ **L2** `build`/定向/L1；**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`**；子批 L2 ≠ 组级 L3；同一时间只允许一个构建/E2E 运行者；共用件 owner 由派发合同指定。 | `P23_SPEC` §4；`P23_ACCEPTANCE` §8；`TEAM_TEST_GOVERNANCE` §29；`IMPLEMENTATION_PLAN` P23 |
| P23-9 | **测试、证据与 FL 例外（用户 2026-12-17 确认）**：组级 L3 在含 **P22+P23 累计代码/测试 + 全部 P22/P23 closeout docs** 的合并候选 SHA 上执行**一次完整 L3**（完整 `npm run test` + 完整 `npm run test:e2e`；主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；失败立即冻结 `.local/evidence/p23/l3/<轮次>/`、分类产品/测试/环境/共享状态、缩小到单 spec→单用例→`--repeat-each=5`（repeat5 不覆盖首败）；修复落新 SHA 后完整重做；同 SHA 同条件只允许一次常规 L3、默认每批最多 2 次、第 3 次须队长/用户批准并登记、**不自动第 3 次**；**既有 FL 例外不默认继承**，若合并候选仅剩需豁免项须用户针对合并候选明确批准（原始数字、不写全绿、FL 保持 OPEN）；数字/证据只落 `.local/evidence/p23/**`、`.local/p23-test-ledger.md` 与用户报告；**L3 后不追加提交（含 docs）**（确需 docs-only 回写须事先批准并登记）。 | `P23_SPEC` §7/§8；`P23_ACCEPTANCE` §7；`TEAM_TEST_GOVERNANCE` §29 |
| P23-10 | **合并/推送/预览/迁移需用户批准（用户 2026-12-17 口径）**：L3 通过 ≠ FL 关闭 ≠ 可合并；三个结论分离（L3 是否通过 / FL 是否可归因关闭 / 是否可合并）；合并、推送、重建预览、应用迁移（本批无新迁移，仍不改现有迁移状态）均需用户另行明确批准，不自动执行；不私自合并/push 任一子批或候选；预览重建需用户明确要求；不启动 B9、不扩模块。 | `P23_SPEC` §8；`P23_ACCEPTANCE` §7；`TEAM_TEST_GOVERNANCE` §29.2 |
| P23-11 | **文档同步与历史保留（2026-12-17 T1 Wave 0）**：新建 `P23_SPEC.md`/`P23_ACCEPTANCE.md`；本台账新增 P23 段；同步 `IMPLEMENTATION_PLAN` P23、`PRODUCT_MASTER` P23 入口、`TEAM_TEST_GOVERNANCE` §29、`MASTER_DATA_SPEC` §16、`PAGE_REDESIGN_SPEC` P23 段、`MASTER_CONFIG_TEAM_ALIGNMENT` §7、`CATALOG_PAGE_SPEC` §19、`NUMBERING_SPEC` §8；建立 `.local/requirements/p23-master-config.md` 与 `.local/evidence/p23/t1/wave0.md`。**P22 L3 暂缓已在 P22 文档（`P22_SPEC` §8、`P22_ACCEPTANCE` §7/§11、`DECISION_LOG` P22-21、`TEAM_TEST_GOVERNANCE` §28）记录，本批保留 P22 历史行不改**；旧规格与现状冲突只登记决定/加注记（如 `CATALOG_PAGE_SPEC` §18.2），不删历史；过期现状行以注记更正。 | `P23_SPEC` §10；`P23_ACCEPTANCE` §10；各同步文档 P23 注记 |
| P23-12 | **Wave 0 交付与当前状态（2026-12-17 T1）**：已读审查材料（`REPORT.md`、`INDEX.md`、`FILES.md`、`VERIFY.md`、`gallery.html`/`prototype.html`、`source/*-results.txt`）、实际打开对照图/推荐稿/`.local/evidence/p23-readonly-*`；核对当前 `master`/P22 候选与本组代码、规格（本组代码自 `18c22ca5` 起无变化）；**P23 文档/台账已写；实现未开始、18 项独立复核待提交、验收未执行、L3 未执行、合并候选未形成、未合并/未推送/未预览**；T1 只改 docs 与 `.local` 报告，未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push。 | `P23_SPEC` §8/§9；`P23_ACCEPTANCE` §9；`.local/evidence/p23/t1/wave0.md` |
| P23-13 | **复核与后续登记规则（2026-12-17 T1）**：18 项复核结论与 Wave 1–5 实现/验证/评审/设计审计/收口结果由 T1（或合同指定收口人）在 `P23_ACCEPTANCE` 与 `DECISION_LOG` **append-only** 回填；复核结论四选一且带证据；**不预写实现/验收/L3 通过**；测试改动先证明旧写法稳定失败或规格变更，禁止删断言/加 sleep/retries/fixme/放宽阈值；`needs_revision`/`reject` 未关闭不得进入下一阶段；实现者不得给自己签评审/视觉通过；T9 审计通过 ≠ L3 通过 ≠ 可合并。 | `P23_ACCEPTANCE` §2.4/§6/§7；`TEAM_TEST_GOVERNANCE` §29 |
| P23-14 | **范围边界与后续（2026-12-17 T1）**：不启动 B9 `/print-config`；不扩其他模块；不改 P22/P21/P20/P12/P11 历史结论/验收数字；不重做 P22；不改第 13 项权限/动作；不做所见列导出；不做批次独立页面；不做货主编码展示/导出；不做生产/设备/现场验收、PDA/小程序、历史数据迁移；如发现必须扩范围（新迁移/路由/表/列/权限/角色/写接口/新库/新阈值等）立即停止并报告队长/用户，按新决定同步规格/本台账后方可实施；P23 由用户 2026-12-17 委托启动，后续 Wave 由队长按合同派发。 | `P23_SPEC` §1.3/§9；`P23_ACCEPTANCE` §1/§9 |
| P23-15 | **Wave 0 复核结论汇总（2026-12-17，T1 汇总 T2/T3/T5/T6R/T7/T8 报告）**：18 项核心事实在 `5ba47cda` 均可证实，**无“不成立/不适用”漏项**；T2 视角 MC-07/09/12/16/17 为部分成立（后端部分已具备、缺陷在 Web/契约）、MC-18 后端不成立；T5 视角 MC-18 目录子项部分成立；其余成立；T2/T3/T5/T6R 探针与 T8 独立复核结论一致（几何仍需 T9 当前基线）。**复核结论 ≠ 实现/验收通过**；T1 已回填 `P23_ACCEPTANCE` §2（append-only）。 | `P23_ACCEPTANCE` §2.0/§2.4；`.local/evidence/p23/{t2,t3,t5,t6r,t7,t8}/` |
| P23-16 | **新增观察纳入本批（A-01/S1/S2/S3，2026-12-17 队长决定）**：**A-01**（T5）：`catalog/read.ts` `overview()` 在 owner 停用/目录关闭时只追加 `gate.reasons`、未置 `gate.allowed=false`，页面仍显示“已放行”、上传/复制/发布入口未禁，后端随后 422 → **T2 Wave 1** 修 `gate.allowed = gate.allowed && owner.active && effective.catalog.enabled`（不改拒绝码/行为/权限/契约）+ **T5 Wave 4** 入口守卫（`ownerActive && ownerCatalogEnabled && gate.allowed`；`abandon` 保留现有语义）；**S1**（T3）：联系人抽屉/编辑器/由单据表单打开时按角色隐藏写入口（API 已 admin-only，不改 API 权限）；**S2**（T3/T2）：列表联系人列统一“**默认启用优先，否则最早启用**”，与质量计数/导出/搜索一致，“缺联系人=无启用联系人”；**S3**（T3/T6R/T5）：列表/字典/字段/目录加载/失败不显示假 0/空态（`data?.total ?? 0` 不得在加载/失败显示“共 0 条”）。**均不改 API 权限/角色/权限点/迁移**。 | `P23_SPEC` §5.4；`P23_ACCEPTANCE` §2.5/§3/§4 BC-11/BC-12；`DECISION_LOG` P23-15；`.local/evidence/p23/t5/audit.md`（A-01）、`t3/audit.md`（S1–S3） |
| P23-17 | **10% 同规格偏离：不纳入 P23，登记既有规格缺口（2026-12-17 队长授权 T1 判断）**：`CATALOG_PAGE_SPEC` §4/§13/§18.1 要求“同规格偏离均值 >10% 标黄/提示”，当前 API/契约/搜索表/规格分组均无实现；比较基数（均值/中位数）、比较精度（克/毫克）、适用范围（查询结果行/分组表）与是否需契约字段均未定义，且不属 18 项、需超出 K1–K4 的契约增量。**结论：不纳入 Wave 4/P23，登记为既有规格缺口与后续项（G-01）**；不改 `CATALOG_PAGE_SPEC` 原文（保留要求），在 §19.5 标注 P23 不实现、不宣称已解决；不得作为上传拒绝条件；后续由用户/队长排期或另立决定。**最终用户报告须单列这一已登记缺口（不作为 18 项/本批验收通过；不静默忽略）。** | `P23_SPEC` §1.3/§5.4 G-01；`P23_ACCEPTANCE` §2.5/§3.3 CAT-04；`CATALOG_PAGE_SPEC` §19.5；T8 W0-04/W0-21、T5 §2.7/§5.3 |
| P23-18 | **全局交接登记时间与目录关闭查询现状：不纳入/不改语义（2026-12-17）**：**G-02** `CATALOG_PAGE_SPEC` §9 表列“交接登记时间”在 `handoffSummary` 无 `createdAt` 字段（仅 `confirmedAt`/`lastSeen`）→ P23 不新增字段、不伪造、不用确认时间冒充；本批只格式化现有时间字段；登记既有规格缺口与后续项。**G-03** 目录关闭/停用后查询 422（`P5_3_SPEC` §4.6 `OWNER_CATALOG_DISABLED`）与 A-01 页面现状差异 → 保留既有查询 422 与只读回放边界，P23 只修发布门禁/入口显示，不改查询权限/错误码；作为现状注记。 | `P23_SPEC` §1.3/§5.4 G-02/G-03；`P23_ACCEPTANCE` §2.5；`CATALOG_PAGE_SPEC` §19.5；T5 §2.4/§2.7/§5.3 |
| P23-19 | **契约细节定稿（2026-12-17，T1；T2 Wave 1 按此实现）**：**K1** 增 `ownerVersionNo: number\|null`（可选/可空，服务端总返回；按 `owner_version_no`，legacy/未知 null；不用全局自增号；首次/最近按 `ownerVersionNo` 升序、缺失按 `versionId` 兜底）；**K1b** trace `createdAt`/`publishedAt` 由库内 UTC 原文改 ISO 8601（`isoDate`）+ `listTime`（版本历史/详情同口径，按回归成本定范围），修复 8 小时偏差；**K2** 新字段全部 optional（服务端总返回）；`affectedProductCount`（有效非保留动作命中的商品 id 去重）、`newOptionCount`（仅有效 create，按 `(type,newName)` 去重，排除已存在含停用与计划内重复/无效）、`planFingerprint`（规范化计划+影响行数/商品集合+目标项存在/启用状态的确定性摘要）、应用请求可选 `expectedFingerprint`（不一致 409 `MASTER_OPTION_PLAN_CHANGED`）、超限显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`（含 limit/totalItems）；`totalAffected`/`appliedRows` 仍为覆盖处数，不新增 `changedRows`；同方案重跑幂等；**K3** 命中 `model`/`externalCode`/`ref` 全部 optional，`ref`（商品 `product_id`/其他编码）不展示/不进 DOM/导出/日志/错误提示；**K4** `duplicateNamesBy` optional，三项之和=合计；**K5** 导出无契约/列变更，后端补导出 owner 可筛选校验与列表一致；**K6** `npm run openapi` 生成物随实现提交、无迁移；`categoryName` 如新增须先登记；**编号“日期”=响应 `dateKey`，不新增 `updatedAt`/迁移**。**（P23-26 补：K3 车辆无业务编码不返回 `ref`、用 keyword/name 车牌定位；`/master/options/legacy/preview` OpenAPI 不带仅 apply 的 `expectedFingerprint` 或注明忽略。）** | `P23_SPEC` §6 K1–K6/§9；`P23_ACCEPTANCE` REL-02/CFG-04/CFG-05；`MASTER_CONFIG_TEAM_ALIGNMENT` §7；`NUMBERING_SPEC` §8 |
| P23-20 | **验收门槛与测试/证据（2026-12-17 队长决定）**：**首屏/密度**（T9 独立复评，T7 量测）：商品列表 1440×960 首屏完整可见行 **≥8**、1280×800 **≥6**（A 方案目标 10/9；不得低于 8/6）；客户/货主 1440 与 1280 初始位置**同屏状态+电话+关键操作**（不被固定操作列遮挡）；各页无页面级横向滚动；其余按首屏关键信息/操作可达判定，不硬造行数；不缩字号/不隐藏换密度；1280 查码输入+结果在首屏（T5 基线 input bottom 810/卡 bottom 932/搜索 top 948 未达标）。**测试构成**：`npm run test` 不并入 `apps/web/tests`（保持既有全量构成，不改脚本）；**T7 在 L2/最终候选补充跑 `npx tsx --test apps/web/tests/*.test.ts` 并记录**作为 P23 验收证据。**impact-map**：**T7 为唯一 owner**（补 T7 所列 4 处既有缺口、各 Wave 新增 spec 显式登记；实现者只报告新 spec 名、不自行改 map；新增 spec 必须被非 `all` 项覆盖；`catalog-*` 仅进目录套件；`scripts/e2e-impact/*.test.ts` 校验）。**L3 执行者 = T7**（本团队无 T10；T7 做 L2 与最终合并候选完整 L3；T1 负责 closeout docs；**不双跑/双执行人**）。 | `P23_SPEC` §3.1/§4/§7/§8/§9；`P23_ACCEPTANCE` §3/§5/§7/§8；`TEAM_TEST_GOVERNANCE` §29；`.local/evidence/p23/t7/plan.md` |
| P23-21 | **文件 owner 定稿（2026-12-17 队长决定；`P23_SPEC` §4 按此定稿）**：**T2** 单改 `packages/contracts/**`、`apps/api/src/**`、`apps/api/tests/**`、`docs/api/*` 生成物；**T3** 拥有 `apps/web/src/features/master-data/**`（含 `select.tsx`/`copy.ts`/批次/联系人/作业设置/跨资料搜索）+ master-data 相关测试（**例外：`features/master-data/dictionaries/**` 与 `features/master-data/custom-fields/**` 属业务配置 Web 实现落点，归 T6R**；如 captain 另行调整以合同为准）；**T6R** 拥有 `apps/web/src/features/configuration/**`、`features/master-data/{dictionaries,custom-fields}/**`、`features/document-numbering/**`、`components/form-protection/**`、`components/ui/**`、`components/RequestError*`（目录/资料需要共享组件改动由 T6R 统一改，其他实现者提需求）；**T5** 只拥有 `apps/web/src/features/catalog/**` 与 catalog 测试/样式（需 `master-data/select.tsx` 改动提给 T3，不直接改）；**T7** 唯一拥有 `tests/e2e/impact-map.json`；实现者只报告新 spec 名。 | `P23_SPEC` §4/§9；`P23_ACCEPTANCE` DOC-01；派发合同 |
| P23-22 | **Wave 0 收口补充状态（2026-12-17 T1，docs-only）**：已汇总 T2/T3/T5/T6R/T7/T8 复核（18 项全部成立/部分成立、无漏项；A-01/S1–S3 纳入；G-01–G-03 登记）；已修订 `P23_SPEC`（§1.3/§3/§4/§5/§5.4/§6/§7/§8/§9/§10）、`P23_ACCEPTANCE`（§2/§2.5/§3/§4/§5/§7/§8/§9/§10）、本台账 P23-15…P23-22、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`TEAM_TEST_GOVERNANCE` §29、`MASTER_DATA_SPEC` §16、`PAGE_REDESIGN_SPEC` P23 段/§109/§119/§121 旧句指针、`MASTER_CONFIG_TEAM_ALIGNMENT` §7、`CATALOG_PAGE_SPEC` §19、`NUMBERING_SPEC` §8、`WEB_UX_SPEC` §14.16 注记、`P11_ACCEPTANCE` P23 注记、本台账 P11-5 旧行取代指针；T1 只改 docs 与 `.local`，未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push。**T9 当前真实基线（t8）进行中、设计复评未做；Wave 1（T2）进行中；实现/整改后验证/评审/视觉/L3/用户验收未完成；不写实现/验收/L3 通过。**（历史状态；后续见 P23-25：T9 基线已完成、G9 接受为 `5ba47cda` 基线证据、Wave 5 重拍。） T8 W0-06 凭据处置列 `P23_ACCEPTANCE` §9 交用户/队长；`T8 W0-19` 文档精度项已在本次修订闭环（版本比较字段、六参数、操作列宽、旧决定指针、K2/K3/K4 细节、发布确认数据路径）。 | 本文件；`P23_SPEC` §10；`P23_ACCEPTANCE` §9/§10；`.local/evidence/p23/t1/wave0-closeout.md`、各成员报告 |
| P23-23 | **多货主条码→商品映射口径（用户 2026-12-17 关切；队长核对当前代码；非缺陷/口径确认；T5 Wave 4 文案/旧全局标注/回归；T2 不改映射机制；无迁移/契约）**：①**禁止按条码前缀/位置推断商品编码**（如 `003A0001598→003`）；沿 `P5_3_SPEC` §6.1/§6.3 口径：条码不透明（1–80 位、区分大小写、保留前导零、不截前三位、不做前缀匹配、不做大小写/全半角归一）；②归属只来自**货主作业设置配置的“商品编码列”值**（`owner_capability.catalog.columns.productCode` 列位置），按**同货主**商品 `external_code` 匹配（同货主唯一命中→`product_id`）；**同一完整码可在不同货主各自映射到不同商品**（同码跨货主并存、互不覆盖）；无商品编码列/未匹配=未映射（允许，仅参考重量/预填；不自动建商品/批次）；命中商品属于其他货主→整版拒绝（既有口径不变）；③**无商品编码列时全部未映射**：不猜 `003`、不按列位猜、不按旧数据猜、不按其他货主商品猜；④**旧全局 legacy 只读**：`legacy_product_code`/`source_product_code`/`product_id` 仅历史保留（legacy 行 `product_id`/`source_product_code` 为空），**不得作为当前商品归属、不得用于新上传**；旧全局目录只读查看/回放/复制为货主候选（复制不重新解析/不改码；`product_id`/`source_product_code` 保持为空、不继承旧归属、不自动重映射）；⑤**T5 Wave 4** 负责文案/旧全局标注与回归：上传/预览/候选差异/查码/搜索/管理目录/旧全局明示“不按条码前缀推断商品；未映射仅参考重量/预填；旧全局只读、不用于新上传/当前归属”；回归同码两货主映射不同、前缀 `003` 不自动命中、缺商品编码列不映射、legacy 只读/不继承；`P23_ACCEPTANCE` §2.6 M-01/CAT-11/BC-14；⑥若以后要“货主级显式商品别名/映射表”或“按货主配置条码解析规则/前缀规则”属**新增需求**：先登记决策/另批评审（必要时契约/迁移），**本批不擅做**；T2 无需改映射机制；无迁移/契约变更。 | `P23_SPEC` §5.5/§2 C13/§3.6/§3.7/§4 Wave 4/§9；`P23_ACCEPTANCE` §2.6 M-01/CAT-11/BC-14/§8；`CATALOG_PAGE_SPEC` §19.6；`P5_3_SPEC` §6.1/§6.3/§6.6；队长 2026-12-17 核对 |
| P23-24 | **存量映射请求上限裁决 B（T2 t10，2026-12-17；队长裁决）**：映射 1,000 动作在全局 10KB 限制下会被前置 413；裁决 **B**——将 `/api/v1/master/options/legacy/{preview,apply}`（及兼容前缀 `/api/v1/master-data/options/legacy/{preview,apply}`，同路由）纳入既有 **bulk 256KB** 请求上限（`JSON_BODY_BYTES.bulk`；T2 改 `apps/api/src/app.ts` + `apps/api/tests/bulk-request-limits.test.ts`，同步测试/报告）；使合法 **1,000** 动作可提交（非 413），**1,001** 由服务层显式 **422 `MASTER_OPTION_PLAN_TOO_LARGE`**（非 ZodError/500）；`totalItems` 仍供 T6R 提前阻断；**不改其他接口/限流策略/权限/迁移**；无契约变化；代码注释中“P23-12（B 决策）”指本裁决，台账编号以 P23-24 为准（T2 可收口时统一注释口径，非功能变更）。 | `P23_SPEC` §1.2/§5 #12/§6 K2/§9 第 11 项；`P23_ACCEPTANCE` MC-12/CFG-03/BC-02/§8 Wave 1；`apps/api/src/app.ts`；`apps/api/tests/bulk-request-limits.test.ts`；`.local/evidence/p23/t2/` |
| P23-25 | **Wave 0 收口（T1 t9，2026-12-17；T9 基线 t8 已完成；docs-only）**：**T9 Wave 0 改版前真实页面基线完成**——170 张/26 场景（A 5/5、B 6/6、C 5/5、E 1/1，exit 0；隔离 API 4313 + 临时库 `maozhi_test_5dad4ee79ce42068fbfdc30f` 已 DROP、Web 5176；未触碰 4311/5174 与共享/样本/生产库；未改产品/测试/docs）；报告 `.local/evidence/p23/t9/baseline.md`、索引/截图 `.local/evidence/p23-baseline/`；**G9 裁决：取证期间 HEAD 到 `5fad7f31`、工作区含 T2 Wave 1 未提交 API/contracts，但 `apps/web` 相对 `5ba47cda` 零 diff、API 进程 17:46 启动早于改动且无热重载 → 接受本轮为 `5ba47cda` 基线证据、不重拍**；记录边界/风险、9 项缺口 G1–G8 + G9、10 项模拟态；**Wave 5 改版后须在干净合并候选上用同场景/同夹具/同视口重拍后与基线对照**（T9 独立；不写视觉/验收/L3 通过）。**T1 收口**：T9 基线引用/证据指针入 `P23_ACCEPTANCE` §5.3/§9/§8；18 项最终结果保持“复核已提交；待整改/待验收（不预写）”；`P23_SPEC` 新增附录 A 关闭 T2 §20.1–§20.10、T8 W0-19(a)–(g)、W0-04/21、W0-22、W0-06、W0-13、W0-14、W0-05/G9、W0-10、P23-23、P23-24 对齐项；`DECISION_LOG` P23-25、规则 ⑭；`.local/p23-test-ledger.md` 建立（Wave 0 材料/18 项/各报告/决策/Wave 1 计划）。**T1 只改 docs 与 `.local`；未改产品/测试/迁移/契约；未跑测试/构建/E2E/L3；未 commit/push；Wave 1（T2）进行中；T2 Wave 1 完成后进入 Wave 2 派发。** | 本文件；`P23_SPEC` 附录 A/§8；`P23_ACCEPTANCE` §5.3/§7/§8/§9；`TEAM_TEST_GOVERNANCE` §29；`IMPLEMENTATION_PLAN` P23；`PRODUCT_MASTER` P23；`.local/p23-test-ledger.md`；`.local/evidence/p23/t1/wave0-closeout.md` |
| P23-26 | **Wave 1 T8 评审批注（2026-12-17；T8 `review-t2-wave1.md`，t11 needs_revision；docs-only 登记）**：**F-02**：K3 车辆无业务编码 → **不返回 `ref`**；车辆用现有 `keyword`/`name`（车牌）定位；不得用 vehicle id 冒充编码；`ref` 仅商品 `product_id` / 分类·仓库·客户·货主编码，仅程序定位、不进 DOM/导出/日志/错误提示；T2 修契约 JSDoc「车辆为其 id」，T3 Wave 2 按此消费；**F-04**：`/master/options/legacy/preview` 的 OpenAPI 请求体不得声明仅 apply 的 `expectedFingerprint`（T2 拆 preview 请求 schema 或注明「preview 忽略」，重新生成 `docs/api/*`；K6/REL-02）；**F-05**：`app.ts` 注释 `P23-12`→`P23-24`、两路径（两前缀）（T2 代码、非功能）；**F-06**：T2 日志 exit code 缺口、回归批 1/2 非最终状态 → T7 Wave 1 收口 L2 在最终状态重跑受影响面（含回归批与 `apps/web/tests`）并记台账（不夸大已验）；**F-01（High：旧格式 `idempotent_commands.result_json` 的 `catalog.upload`/`catalog.copy_legacy` 在 `catalogVersionSchema` ISO 收紧后无法解析→GET/重放 500）与 F-03（B 决策测试缺 1,000 apply 两前缀与 alias apply 1,001）由 T2 t17 修复后 T8 t18 复核**；**F-07 残余**：05 未加 `categoryName`（T3 按已见编码调 `GET /master/categories/:code` 补查缓存，停用 200/软删 404→“分类待核实”）、G-01 不纳入、K1b 覆盖范围更广合理、`ref` 内部标识仅程序定位（T3/T5 保证不进 DOM/导出/日志）、旧库 055/057 仅定向、T2 未跑完整 test/E2E/L3 已如实声明——T1 保留台账/验收，Wave 2/4 跟踪；不改现有客户端/行为/权限/迁移；无契约新字段。 | `P23_SPEC` §6 K3/K6/§5 #07；`P23_ACCEPTANCE` §2.7/MC-07/MD-03/BC-13/REL-02；`.local/evidence/p23/t8/review-t2-wave1.md`；T2 t17 + T8 t18 |
| P23-27 | **T2 t17 修复登记（2026-12-17；T2 `wave1.md` §9；未关闭，待 T8 t18）**：① **t17 自动生成 inScope/changedPaths 不完整**（实际还改 `apps/api/src/features/catalog/upload.ts`、`catalog/legacy.ts`、`packages/contracts/src/master-options.ts`、`apps/api/tests/catalog-http.test.ts`、`apps/api/tests/openapi-schemas.test.ts`、`docs/api/*` 等）——**按“实际改动以 `git diff` 为准”记录，不因 tool 声明缺口否定修复**；T8 t18 以实际 diff 复核。② **F-01 已修**：`catalog/read.ts` 内联 `normalizePersistedCatalogResultVersionTimes`/`persistedCatalogUploadResultSchema`/`persistedCatalogCopyResultSchema`，覆盖 `GET /catalog/uploads/:id`、`catalog.upload` 重放、`catalog.copy_legacy` 重放；旧行只读归一、不改写、无迁移；新契约仍 ISO（未放宽）；`catalog-http.test.ts` 新增兼容用例 2/2 pass。③ F-02 契约 JSDoc 已改（车辆无业务编码不返回 ref；keyword/name 车牌；不得用内部 id）；F-03 测试补齐（1,000 apply 两前缀→200、`/master-data` apply 1,001→422、4 路径 bulk 413/outbound 10KB 413 保留）；F-04 拆分 preview 请求 schema（仅 actions）与 apply plan，OpenAPI 重生成；F-05 注释 P23-24（两前缀 4 条）；F-06 t17 日志 `EXIT_CODE=0`（tsc-api/catalog-http/master-options/openapi-schemas/catalog-repair/openapi/check-preflight/bulk-request-limits），回归批最终状态仍由 **T7 Wave 1 收口 L2 重跑并记台账**（待办保留）。④ **T8 t18 复核前 F-01/F-02/F-03/F-04 不写关闭/通过**；F-05 已闭合（非功能）；F-07 残余保留（05 未加 `categoryName`、G-01 不纳入、K1b 范围、`ref` 内部标识、旧库 055/057 仅定向、未跑完整 test/E2E/L3）。⑤ `docs/api/openapi.json`/`ENDPOINTS.md` 由 T2 重新生成、未提交；**队长在 T18 pass 后统一提交代码+生成物**；T1 只改 docs 与 `.local`、不 commit/push。 | `P23_ACCEPTANCE` §2.7/§2.7.1/§9；`P23_SPEC` §6 K3/K6；`.local/evidence/p23/t2/wave1.md` §9；`.local/evidence/p23/t2/logs/*`；`.local/p23-test-ledger.md` §9；T8 t18；T7 L2 |
| P23-28 | **Wave 2 T3 评审登记（2026-12-17；T8 `review-t3-wave2.md`，needs_revision；docs-only）**：范围干净（仅 `features/master-data/**` 不含 `dictionaries/**`/`custom-fields/**` + 测试/helper）；01/S1/S2/S3、05、06、07/09/11、10、12、15、18、K3、A 主体落地；**F-01 High**（打开/关闭批次抽屉重置商品筛选/页码）→ **T3 t21 修复**（导航键剔除 `productId`/`view` 或仅切签/质量/搜索触发；补 E2E；T1 复核 #06 验收；T22 复核）；**F-02–F-06 Medium**（外部编码草稿未纳入导出 pending；商品/批次空态漏自定义字段/生产日期筛选；批次搜索非受控/清除不清显示；新 E2E 表头「客户名称」vs「名称」；作业设置 409 可被窗口焦点刷新绕过）逐项列入 `P23_ACCEPTANCE` §2.8，T3 修复后 T8 t22 复核，**均未关闭**；**F-07 Low** 商品操作列 170 vs 规格 150 → 待 T3 给证据/选择：保留 170 则 T1 更新 `PAGE_REDESIGN_SPEC` P23 并交 T9 acceptable deviation，否则 T3 改回 150（scroll.x 840）；**F-08** 密度由 T7/T9 实测，不达标 T3 调；**F-09/F-10/F-11/F-12** 跟踪（联系人抽屉错误/加载空表；原生 title 不可聚焦；导入未失效 `master-options`；备注不计 dirty）；**F-13** untracked/preflight exit 由 T7 最终 L2 覆盖、新增 7 文件随实现提交；**T6R 两处漂移**（`custom-field-values.spec.ts`/`master-numbering.spec.ts`）归 t14；**p5-3 route/清活动行夹具**记 T5/T7 复核、未放宽 A-01/权限；T1 只改 docs 与 `.local`、不 commit/push、不写关闭/通过；T3 修完 T8 t22 复核后 T1 回填。 | `P23_ACCEPTANCE` §2.8/§9；`.local/evidence/p23/t8/review-t3-wave2.md`；`.local/evidence/p23/t3/wave2.md`；`.local/p23-test-ledger.md` §11；T3 t21 + T8 t22 |
| P23-29 | **Wave 4 T5 评审登记（2026-12-17；T8 `review-t5-wave4.md`，实际 needs_revision；T8 结构化字段误填 pass 已更正、任务 failed；以报告/evidence_note 为准；docs-only）**：范围干净（仅 `features/catalog/**` + catalog 测试/新 3 文件；未改 components/master-data/其他 features/API/契约/迁移/docs/路由/权限/写链/映射机制）；03/04/13/14/16/18/A-01/M-01 主体落地；**F-01 High**：`handoff-clients.tsx` `lastSeen` 无 `Z` UTC 文本直接 `listTime` → 早 8 小时/可能 Invalid Date；**T2 t24** `handoff/read.ts` 用 `isoDate` 归一 + 契约 `handoff.ts` `z.iso.datetime()` + 测试；**T5 t25** 归一后统一 `listTime`（归一前显式 UTC 解析）；补 Asia/Shanghai UTC+8 断言；T1 明确 P23 #14 含 handoff `lastSeen`；**F-02 Medium** 管理目录顶部候选状态发布/放弃后失真（T5 t25 顶部取 detail 最新或要求 `versionId!==overview.current?.versionId && status==='validated'`；发布/放弃同步 onCandidate；补 E2E）；**F-03/F-04 Low**（无版本 spec-summary 假 0；baseRevision 未参与 baseLabel/againstLabel → 复用完整 baseMatches/基准版本待核实）；**F-05 Low**（新 E2E 6 例未实跑、A-01 只验上传未验复制、422/换货主/规格分组缺测、T6R 并行 tsc 不归 T5、新 3 文件 untracked → T7 最终 L2/目录套件/T9 量测；T3 的 p5-3 夹具属 T3、impact-map 属 T7）；**T5 t25/T2 t24 修复后 T8 t26 复核；未关闭、不写通过**；T1 台账保留。 | `P23_ACCEPTANCE` §2.9/§9；`.local/evidence/p23/t8/review-t5-wave4.md`；`.local/evidence/p23/t5/wave4.md`；`.local/p23-test-ledger.md` §12；T2 t24 + T5 t25 + T8 t26 |
| P23-30 | **Wave 3 T6R 完成与 T7 impact-map 收口登记（2026-12-17；docs-only）**：**T6R Wave 3（t14）实现完成、T8 t23 评审中**（后续见 P23-34：T8 t28 复核 pass）（报告 `.local/evidence/p23/t6r/wave3.md`；02/08/12/17/18 配置侧 + 草稿保护 + K2 消费；共享 `components/**` 零改动；`master-data/select.tsx`/`copy.ts` 未改；两处 T3 漂移（`custom-field-values.spec.ts`/`master-numbering.spec.ts`）已同步；`configuration-p23` 已由 T7 登记；未 commit/push；未跑 build/完整 E2E/L3；待 T8 t23 结论）；**T7 impact-map 收口（t16）完成**（报告 `.local/evidence/p23/t7/impact-map-final.md`；最终 `tests/e2e/impact-map.json` +24/−2；prefixes 126/skip 15/all 42；**169 spec 全部被非 `all` 显式引用**；`map.test.ts` 14/14 pass exit 0；t15 有效缺口保留、configuration 两项保守追加回退、owner-capability 新条目保留、`master-p23`/`catalog-p23`/`configuration-p23` 全部显式登记；只改 impact-map 与 `.local`）；**T7 最终 L2（Wave 1 最终态重跑 + 回归批 + `apps/web/tests` + T3/T6R 收口后 preflight/L2）仍待办**；T6R 待 T8 t23；未写关闭/通过。 | `P23_ACCEPTANCE` §2.10/§9；`.local/evidence/p23/t6r/wave3.md`；`.local/evidence/p23/t7/impact-map-final.md`；`.local/p23-test-ledger.md` §13；T8 t23；T7 L2 |
| P23-31 | **T2 t24 修复登记（handoff F-01 后端；2026-12-17；未关闭，待 T8 t26；docs-only）**：**t24 自动 inScope 未含 `apps/api/src/features/handoff/read.ts`**（finding 必需）——实际改 `apps/api/src/features/handoff/read.ts`、`packages/contracts/src/handoff.ts`、`apps/api/tests/{handoff,openapi-schemas}.test.ts`、`docs/api/openapi.json`（`npm run openapi` 重生成，未提交）；**按 git diff 实际改动为准，不因 tool 声明缺口否定修复**；T8 t26 以实际 diff 复核。**修复**：`handoff/read.ts` 引入 `isoDate`：`handoffSummary.confirmedAt`（null 保留）、`handoffOverview.clients[].lastSeen` 归一 ISO；`context.resolvedAt` 为 ISO 并把 `handoffRecordSchema.context` 收紧 `scanContextInputSchema`；契约 `handoff.ts`：`confirmedAt: z.iso.datetime().nullable()`、`lastSeen: z.iso.datetime()`、`context` 同 schema；**DB 原文不改写**、旧 UTC 文本读取归一、**无迁移**；`confirm.ts` 逻辑/审计、`gate.ts` SQL、A-01/权限/只读/确认逻辑不变；OpenAPI（lastSeen/confirmedAt/resolvedAt `date-time`，paths/权限/channel 不变）；测试 `handoff` 5/5、`openapi-schemas` 8/8、`catalog-abandon+query` 9/9、tsc/openapi/preflight `EXIT_CODE=0`；旧库 055 通过。**T5 t25 消费**：后端已 ISO，直接 `listTime(lastSeen)`，无需前端手工 UTC；补 UTC+8 断言；**F-01 待 T8 t26 复核关闭，不提前写通过**；F-02–F-05 由 T5 t25 修。 | `P23_ACCEPTANCE` §2.9/§2.9.1/§9；`.local/evidence/p23/t2/handoff-fix.md`；`.local/evidence/p23/t2/logs/*`；`.local/p23-test-ledger.md` §14；T5 t25 + T8 t26 |
| P23-32 | **Wave 3 T6R 评审登记（2026-12-17；T8 `review-t6r-wave3.md`，needs_revision；t23 failed；docs-only）**：范围干净（`dictionaries/**`、`custom-fields/**`、`configuration/**`、测试/helper；**共享 `components/**` 零 diff**；未改 API/契约/迁移/docs/路由/权限/写链）；02/08/12/17 主体通过、单测 18/18、当前 `npx tsc -p apps/web` exit 0、preflight-final 通过；两处 T3 漂移已同步；`configuration-p23` 已由 T7 登记（3 处）；**F-01 Medium** operator 字段页仍见编辑并可打开编辑器（与 readOnly/报告矛盾）→ **T6R t27**（仅 admin 渲染 Edit/编辑器保护/补有数据行 operator E2E）；**F-02 Medium** 新 `configuration-p23.spec.ts:610` strict mode（展开行+数据行）→ T6R t27 改 `.ant-table-row`/`.first()`/先收起（不弱化业务断言）；**F-03 Low** 编号 dateKey 不一致逐行未显示实际日期 → T6R t27 显示 `formatBusinessDate(row.dateKey)` 或 T1/T9 明确仅标题口径；**F-04 Low** `tsc-web.log` 陈旧错误与报告 exit 引用 → T6R t27 重存/更新；**F-05 Low** 新 10 例/漂移旧 spec 待 T7 最终 L2；route-mock/200%/`dictionaryCopy.displayOrderHint` 待 T3/T9；**F-06 Low** 映射抽屉加载页脚「共 0 项」观察（可选 t27）；**T6R t27 修复后 T8 复核；未关闭、不写通过**；T3 p5-3 属 T3、impact-map 属 T7、T2 handoff 属 t24。 | `P23_ACCEPTANCE` §2.11/§9；`.local/evidence/p23/t8/review-t6r-wave3.md`；`.local/evidence/p23/t6r/wave3.md`；`.local/p23-test-ledger.md` §15；T6R t27 + T8 复核 |
| P23-33 | **T6R t27 修复登记（2026-12-17；T6R `wave3.md` §6；未关闭，待 T8 t28；docs-only）**：**声明路径限制**——t27 work order 声明文件仅含 `custom-field-table.tsx`、`numbering-rules.tsx`、`legacy-mapping-drawer.tsx`、`configuration-p23.spec.ts`（及日志证据）；`custom-field-editor.tsx`、`dictionaries/copy.ts`、`apps/web/tests/configuration-p23.test.ts` 不在清单（200 文件 cap，修改会 `undeclared`）→ **未加 `custom-field-editor.tsx` 内部 `useIsAdmin` 防御**（改用表格入口+渲染门禁；如 T8 t28 认为需组件级防御，由 captain 另派/扩 scope）；copy 键复用 t14 既有；F-03 未新增单测（既有 t14 mixed-dateKey 断言 + 新 E2E）。**修复**：F-01 actions 列仅 `admin &&` 渲染「编辑」、保留「详情」；编辑器挂载 `(creating || editing) && admin`；operator 用例补有数据行；F-02 4 处 row 选择器改 `page.locator('tr.ant-table-row').filter(...)`（排除展开行，不弱化断言）；F-03 非共用表日期列 `formatBusinessDate(row.dateKey)` 为主 + `dateHint` 次级（列宽 220/`scroll.x=1020`），标题仍“业务日期待核实”不合并；F-04 重存 `tsc-web.log`（19:54:52 `EXIT_CODE=0`）、`preflight-final.log`（19:55:17 `EXIT_CODE=0`）、`unit-web-final.log`（18/18 `EXIT_CODE=0`）；F-06 加载/失败分页 `false`、页脚 `t.loading`/`t.legacy.loadFailed`/成功 `scopeSummary`、未新增 copy 键。**验证**：preflight/tsc/unit 均 `EXIT_CODE=0`（T6R 本地自测，非 L2）；新 `configuration-p23.spec.ts` 现 12 例未本地跑，待 T7 最终 L2；**F-01/F-02/F-03/F-04/F-06 待 T8 t28 复核，不提前关闭**；F-05 交 T7/T3/T9；共享/API/契约/迁移/docs/catalog/路由/权限/写链零改；未 commit/push；不写通过。 | `P23_ACCEPTANCE` §2.11/§2.11.1/§9；`.local/evidence/p23/t6r/wave3.md` §6；`.local/p23-test-ledger.md` §16；T8 t28 + T7 L2 |
| P23-34 | **T6R Wave 3 评审通过（T8 t28 复核 pass；2026-12-17；docs-only）**：T8 `review-t6r-wave3.md` §5：**Verdict pass**（无阻断 finding；保留 1 条 Low residual 与 T7/T9 验证项）。**F-01 关闭**（表格入口仅 `admin &&` 编辑+`(creating || editing) && admin` 挂载门禁；`CustomFieldEditor` 内部 `useIsAdmin` 防御未加 → **Low residual**，全仓仅一处调用/当前不可打开，不阻断、无需另派）；**F-02 关闭**（`tr.ant-table-row`）；**F-03 关闭**（逐行 `formatBusinessDate(row.dateKey)`+`dateHint` 辅，新 E2E 三类 dateKey）；**F-04 关闭**（日志带 command/at/`EXIT_CODE=0`，t28 再跑 `npx tsc -p apps/web` exit 0，旧 4 条 TS7053 不再出现）；**F-06 关闭**（加载/失败分页 false、页脚 loading/loadFailed/成功 scopeSummary）；**F-05 残余（不阻断）**：新 `configuration-p23.spec.ts` 12 例未本地执行（T6R）→ **T7 收口 L1/L2**；200%/B 视觉 → **T9**；`dictionaryCopy.displayOrderHint` 变长 → **T3/T9** 回归；`configuration-p23` 已由 T7 登记 impact-map（3 处）。范围：t27 仅改 4 文件及证据（与声明路径限制一致）；无共享/API/契约/迁移/docs/路由/权限/写链变更。**发布判定**：无需再修复即可交 T7 收口 L1/L2；component 内部防御作 Low residual，不改变 pass。**T6R 代码未 commit（与 T3/T5 一并由队长统一提交；后续已随候选 `8a21d449` 提交，见 P23-38）**；T1 只改 docs 与 `.local`；不写验收/L3 通过。 | `P23_ACCEPTANCE` §2.11/§2.11.2/§2.10/§9；`.local/evidence/p23/t8/review-t6r-wave3.md` §5；`.local/p23-test-ledger.md` §17；T7 收口 L1/L2；T9 200%/B 视觉；T3/T9 文案回归 |
| P23-35 | **T3 t21 修复登记（2026-12-17；T3 `wave2.md` §7；未关闭，待 T8 t22；docs-only）**：**t21 声明路径较窄，实际还改** `vehicle-table.tsx`、`products-view.tsx`、`copy.ts`、`owner-capability/copy.ts`、`page.tsx`、`product-table.tsx`、`catalog-table.tsx`、`contact-drawer.tsx`、`batch-table.tsx`、`owner-capability/drawer.tsx` 等及新 7 文件、单测/E2E 同步（`master-p11`/`master-b6a`/`master-import`/`product-batches`/`p5-3`）；**按 git diff 实际为准，不因 tool 声明缺口否定修复**；T8 t22 以实际 diff 复核；新文件 untracked 随提交。**F-01–F-13 全部处理**：F-01 导航键从 `search` 计算签名剔除 `productId`/`view`（P23-F01 E2E：筛选/页码保留、无新列表请求、最后请求 `keyword=同名&status=active&page=2`）；F-02 `exportPending` 含 `externalDraft`（P23-07）；F-03 空态/筛选计入 cf/生产日期、主关键字用已提交 `query.keyword`（P23-F03/F-03+F-04）；F-04 批次搜索受控/清空/重置；F-05 表头改回「名称」；F-06 `baselineRevision`/成对刷新/stale warning/禁用保存/吸底按钮（P23-F06）；**F-07 操作列改回 150、`scroll.x=840`、不申请偏离**（T1 不改 `PAGE_REDESIGN_SPEC` P23）；**F-08 密度留 T7/T9**；F-09 联系人抽屉错误/加载/空互斥；F-10 可聚焦 Tooltip；F-11 导入失效 `master-options`；F-12 备注计入 dirty 但禁止仅备注保存（footer 提示）；F-13 preflight `.exit`/新文件随提交。**E2E**：`master-p23` final 15/15 exit 0；6 spec 跨轮合计 40/40（`retries=0`/`workers=1`/独立临时库；`master-b6a` 2/2、`master-import` 5/5 r1、`master-p11` 9/9、`p5-3` 7/7、`product-batches` 2/2 r2、`master-p23` 15/15 final）；r1 34/40、r2 32/33 失败均为测试定位/漂移/无障碍名（P23-12 AntD loading 图标可访问名 → 显式 aria-label），**无产品缺陷遗留**；T5 并发 `.umi` 轮次不计；L0 preflight/单测 8/8/tsc exit 0；T6R 两处漂移仍归 t14；**待 T8 t22 复核，不提前关闭**；未 commit/push；不写验收/L3 通过。 | `P23_ACCEPTANCE` §2.8/§2.8.1/§9；`.local/evidence/p23/t3/wave2.md` §7；`.local/p23-test-ledger.md` §18；T8 t22 |
| P23-36 | **T3 Wave 2 评审通过（T8 t22 复核 pass；2026-12-17；docs-only）**：T8 `review-t3-wave2.md` §5：**Verdict pass**（无阻断 finding；保留 T7/T9 的密度/视觉/键盘验证残余与若干 Low 观察）。**F-01/F-02/F-03/F-04/F-05/F-06/F-07/F-09/F-10/F-11/F-12/F-13 关闭**；**F-08 残余（不阻断）**：商品 1440≥8/1280≥6、客户/货主双宽同屏、200% 文案缩放/焦点返回/键盘连续切换仍需 **T7/T9** 真实构建量测；**Low 残余（不阻断）**：导出禁用 Tooltip `<span>` 无可聚焦 `tabIndex`（原 F-10 未列举既有项）、owner-capability 标题取 baseline 版本号（stale 提示为准）、`refreshLatest` 极端竞态（服务端 `baseRevision` 兜底）、批次抽屉去默认 X；范围仅 `features/master-data/**` + 测试/`.local`（报告声明/实际差异：`vehicle-table`/`products-view`/`copy`/`owner-capability-copy`/单测/`master-p11`/`p5-3`/`product-batches` 等必要改动；以 git diff 为准）；E2E `master-p23` 15/15、5 spec 跨轮 40/40（`retries=0`/`workers=1`/独立临时库；**T7 仍需独立最终 L2**）；新增 untracked 随实现提交（未提交，队长统一提交）；T6R 两处漂移归 t14；T1 只改 docs 与 `.local`；不写验收/L3 通过。 | `P23_ACCEPTANCE` §2.8/§2.8.2/§9；`.local/evidence/p23/t8/review-t3-wave2.md` §5；`.local/p23-test-ledger.md` §19；T7 最终 L2；T9 视觉/设计审计 |
| P23-37 | **T5 t25 修复登记（2026-12-17；T5 `wave4-fixes.md`；未关闭，待 T8 t26；docs-only）**：**F-01** 消费 T2 t24 handoff ISO（`handoff-clients.tsx` 直接 `listTime`，无手工 UTC；单测 ISO→`18:00`/`+08:00` 同值/异常“时间待核实”/空 `—`；E2E P23-13 mock ISO 10:00→18:00）；**F-02** 顶部候选状态用 candidate detail + `catalogCandidateInProgress`（仅 `status==='validated'`）；发布/放弃/重复上传同步；**F-03** 无版本显示“当前目录尚未发布”无假 0；**F-04** `candidateBaseState` 同校验 `baseVersionId`+`baseRevision`、不匹配“基准版本待核实”（不泄露内部 ID）、初始空目录“无”；**F-05** 补 1280 完整结果/卡片底边、422 同码、规格分组冲突、A-01 legacy 复制禁用、handoff ISO、候选状态、无版本、换货主缓存回切；无版本查码输入保持可输入（不发查询/显示未发布，兼容 `catalog-ui-states` F07）；**P23-14 关闭回焦真实修复**（`focusTriggerAfterClose:false`+DOM 稳定后按 aria-label 回焦；隔离 repeat2 2/2、`catalog-p23` 复跑 9/9）；验证 preflight exit 0、web tsc 0、单测 10/10、独占首轮 22 tests/21 passed/1 failed（仅 P23-14，exit 1，原始失败冻结保留/产品根因）、隔离 repeat2 2/2、`catalog-p23` 9/9 exit 0、`catalog-query` 1/1、`catalog-ui-states` 7/7、`catalog-upload-errors` 5/5（合计 22/22 分两次独占）；并发失败归环境；A-01 未放宽；3 新文件 untracked 随实现提交；实际改动 `features/catalog/**` + 测试；未改 API/契约/迁移/docs/共享/其他 features/路由/权限/写链/映射机制；**待 T8 t26 复核（含 T2 t24），未关闭、不写通过**；T7 最终 L2（完整 catalog 套件其余 abandon/exports/handoff/versioning）/T9 视觉 200%。 | `P23_ACCEPTANCE` §2.9/§2.9.2/§9；`.local/evidence/p23/t5/wave4-fixes.md`；`.local/p23-test-ledger.md` §20；T8 t26 + T7 L2 |
| P23-38 | **T5 Wave 4 评审通过（T8 t26 复核 pass；2026-12-17；docs-only）**：T8 `review-t5-wave4-r2.md`：**Verdict pass**（无 blocker/high/medium 产品 finding；证据记法 1 条 Low）。**F-01 关闭（含 T2 t24 复核通过）**：T2 handoff `confirmedAt`/`lastSeen`/`context.resolvedAt` ISO、契约收紧、OpenAPI 重生成、旧库 055、DB 原文不改写、权限/只读/门禁/写链不变、无迁移；T5 `catalogHandoffTimeLabel` 直接 `listTime`（空 `—`/异常“时间待核实”、无手工 UTC），单测 UTC 10:00→18:00、E2E P23-13 mock ISO 10:00→18:00；**F-02 关闭**（候选详情 query + `catalogCandidateInProgress` 仅 validated 且非当前版；发布/放弃/重复上传同步；残余观察：详情错误时顶部标签隐藏）；**F-03 关闭**（无版本不发 query/不显示假 0）；**F-04 关闭**（`catalogCandidateBaseState` 校验 baseVersionId+baseRevision；baseMatches 控制 allowed/publishBlockedReason/baseLabel；againstLabel 一致）；**F-05 关闭（本层）**（`catalog-p23` 9/9、`catalog-query` 1/1、`catalog-ui-states` 7/7、`catalog-upload-errors` 5/5 跨两次独占 22/22；P23-14 回焦产品修复、repeat2 2/2、`catalog-p23` 9/9；无 retries/放宽断言）；**F-06 Low 证据残余**（`wave4-fixes-tsc.log` 缺失/旧 tsc 日志/部分日志无 EXIT_CODE → T5/T7 重存带 EXIT_CODE 日志并更新报告引用；T7 最终 L2 t29 统一记录 SHA/exit）；范围干净（T2 仅 handoff+契约/生成物/测试；T5 仅 catalog+测试/`.local`）；T5 3 新文件已随候选提交；**候选 `8a21d449` 已由队长提交（T2 handoff/T3/T5/T6R 代码+测试+新 spec+impact-map+docs/api）**；**T7 最终 L2（t29）进行中；T9 待 t29**；T1 收尾前不改产品/测试；只改 docs 与 `.local`；不写验收/L3 通过。 | `P23_ACCEPTANCE` §2.9/§2.9.3/§7/§9；`.local/evidence/p23/t8/review-t5-wave4-r2.md`；`.local/p23-test-ledger.md` §21；候选 `8a21d449`；T7 t29；T9 |
| P23-39 | **T7 最终子批 L2（t29，候选 `8a21d449`）未通过登记（2026-12-17；T7 `final-l2.md`；docs-only）**：**未通过**——主套件 60/67（7 failed）、目录套件 30/31（1 failed），exit 1，无 skipped/flaky；失败冻结/隔离 6 failed/2 passed（确定性，**不新增 FL**）。**通过项**：map.test 14/14；preflight exit 0；build exit 0（dist 164/8,247,369）；迁移 122/61/最新 061（零 diff）；40 path/15 hideInMenu/侧栏 23/报表 7；openapi 零 diff；Web 148/148；定向 API 45/45；新 `master-p23` 15/15、`catalog-p23` 9/9；其余相关 spec 全过。**8 失败分类**：①测试可访问名含图标前缀（`reload 刷新预览`/`loading 预览影响`/`loading 核对后应用`）→ **T6R t31**（`numbering` ×3、`configuration-p23` P23-17/P23-02）；②测试时序/严格定位（`.ant-modal-confirm` strict）→ T6R t31；③**待定位** `configuration-p23` P23-02/12 映射 409 后两按钮持续 ≥5s loading（产品/测试待 T6R/T8）；④测试旧口径 `catalog-abandon:40` A-01 未同步 → **T5 t32**。**无业务写链/库存/发布/权限回归证据；A-01 门禁未放宽**（p5-3 route 为 test-only 夹具）。**F-08 量测**：商品 1440=10/1280=7 行（硬门槛 ≥8/≥6 达标；1280 目标 9 未达，记残余/交 T9）、首行 445/行高 49/页面横滚 0；客户/货主 1280 状态+电话+3 键操作可见、列宽 976、无横滚；查码首屏/200%/字典/字段/编号零溢出；10 截图 `.local/evidence/p23/t7/final-l2/measure/screens/`。**后续**：T6R t31 + T5 t32 → T8 t33/t34 → 新 SHA → T7 重跑 L2 → T9 t30；主套件 11 额外风险面待补跑；`--repeat-each=5` 未跑；**L3 未执行**；T1 只改 docs 与 `.local`；不写验收/L3 通过。 | `P23_ACCEPTANCE` §5.4/§7.1/§2.8；`.local/evidence/p23/t7/final-l2.md`；`.local/p23-test-ledger.md` §22；T6R t31；T5 t32；T8 t33/t34；T7 重跑；T9 t30 |
| P23-40 | **T6R t31 修复登记（2026-12-17；T6R `l2-fixes.md`；未关闭，待 T8 t33；docs-only）**：T7 L2 失败中 T6R 范围 4 类均为产品/可访问性/测试时序问题：**①图标 aria-label 污染按钮可访问名**（`reload 刷新预览`/`loading 预览影响`/`loading 核对后应用`）→ 产品显式 `aria-label`+`aria-busy`+图标 `aria-hidden`（`numbering-rules.tsx`、`legacy-mapping-drawer.tsx`、`product-option-select.tsx`），保留 `loading`/`canPreview`/`canApply` 加载守卫，精确名测试不放宽；**②字典编辑 `.ant-modal-confirm` strict 2** → **产品根因**：停用确认期间 `onOpenChange(false)` 无条件 `draft.leave` 生成第二个“有未保存的修改”弹窗；`option-editor.tsx` 新增 `saving` ref，保存/停用确认期间忽略关闭/取消/离开确认；测试等旧 confirm 退场+`:visible`、断言保留；**③映射 409 后两按钮持续 ≥5s loading** → **产品可访问性（非 pending 卡死）**：409 probe 证实 `isPending` 回落、预览 enabled、应用因旧预览丢弃 disabled、`aria-busy` 否；`loading …` 为加载图标 `aria-label` 残留；409 用例新增状态断言，隔离 1/1 pass；**④P23-02 下拉动画竞态** → 测试时序（Escape 后等 `.ant-select-dropdown:visible` 为 0，无 sleep/retry/fixme）。改动 5 文件（`numbering-rules.tsx`、`legacy-mapping-drawer.tsx`、`option-editor.tsx`、`product-option-select.tsx`、`tests/e2e/configuration-p23.spec.ts`）；未改 API/契约/迁移/docs/共享/其他目录/路由/权限/写链；定向 E2E `configuration-p23`+`numbering` **16/16 exit 0**（`retries=0`/`workers=1`/独立临时库/独占；日志 `EXIT_CODE=0`）；preflight/web tsc/单测 18/18 exit 0；**待 T8 t33 复核 → 新 SHA（队长统一提交）→ T7 重跑 L2 → T9 t30**；F-06 证据待 T7 最终 L2；**未关闭、不写通过**。 | `P23_ACCEPTANCE` §7.1/§7.2/§9；`.local/evidence/p23/t6r/l2-fixes.md`；`.local/p23-test-ledger.md` §23；T8 t33；T7 重跑；T9 t30 |
| P23-41 | **T5 t32 修复登记 + T8 t34 复核 pass（2026-12-17；docs-only）**：`catalog-abandon.spec.ts` 第 2 用例按 A-01 新口径同步——先 `loginCatalog` 在 gate 放行时 `uploadFile` 形成候选 v1 → `closeCatalogManage` 保留候选快照 → `prepareHandoff`+`startHandoff` 制造未收齐 60 条+旧协议客户端 → 「刷新状态」→ 断言 gate 阻断/`发布检查未通过`/上传与发布入口 disabled/候选 v1 待发布 → 保留 60 条证据、放弃原因、确认放弃、`v1 已放弃`、放弃后证据、截图；仅改 `tests/e2e/catalog-abandon.spec.ts` + `.local`，未改 helper/产品/API/契约/权限/写链/门禁/映射/其他 spec；无 retries/sleep/fixme；已 `--list` 2 tests、map.test 14/14；**未启动 E2E**（交 T7 新 SHA）；**T8 t34 复核 pass**（无 blocker/high/medium；Low：报告引用 `abandon-a01-tsc-web.log` 缺失/证据细节；`npx tsc --noEmit -p apps/web` exit 0）；**A-01 未放宽**（先合法上传再制造阻断，未清 gate/转路由绕过）；**待新 SHA → T7 重跑 L2 → T9 t30**；不写通过。 | `P23_ACCEPTANCE` §7.1/§7.2；`.local/evidence/p23/t5/abandon-a01-fix.md`；`.local/evidence/p23/t8/review-t5-abandon-a01.md`；`.local/p23-test-ledger.md` §23 |
| P23-42 | **T6R t31 复核通过（T8 t33 pass）与新候选登记（2026-12-17；docs-only）**：T8 `review-t6r-l2-fixes.md`：**Verdict pass**（无 blocker/high/medium/low 产品 finding；T7 最终 L2 为唯一剩余验证门）。T6R t31 四类关闭：①可访问名（显式 `aria-label`+`aria-busy`+图标 `aria-hidden`；加载守卫保留）；②字典关闭守卫（`option-editor.tsx` `saving` ref；测试等旧 confirm 退场+`:visible`、断言保留）；③映射 409 后 loading 为可访问名残留**非 pending 卡死**（probe 证实 `isPending` 回落、预览 enabled、应用 disabled、`aria-busy` 否；测试状态断言）；④P23-02 下拉竞态测试时序（无 sleep/retry/fixme）；范围仅 4 产品文件 + `configuration-p23.spec.ts` + `.local`；`e2e-targeted-final.log` 16/16 `EXIT_CODE=0`、preflight/tsc/unit exit 0；Low 观察：`saving` 在 500ms 锁窗口内仍为真（有意保护，T7 可顺带观察）；T5 t32 T8 t34 pass（见 P23-41）。**候选 `cbe95baa`（代码：T6R 4 文件+spec、T5 catalog-abandon spec、T1 docs）+ `be3ecf9f`（docs，HEAD）已由队长提交**；**T7 最终 L2 复验 t35（新 SHA，补额外风险面/密度/截图）进行中**；T9 t30 已改为依赖 t35；T7 通过后 T9 审计、T1 收尾、最终 P22+P23 合并 L3；**未通过前不写通过/验收**；T1 只改 docs 与 `.local`、不 commit/push。 | `P23_ACCEPTANCE` §7.2/§7.3/§7/§9；`.local/evidence/p23/t8/review-t6r-l2-fixes.md`；`.local/p23-test-ledger.md` §24；候选 `cbe95baa`/`be3ecf9f`；T7 t35；T9 t30 |
| P23-43 | **T7 最终 L2 复验 R2（t35，候选 `cbe95baa`/`be3ecf9f`）严格未通过登记（2026-12-17；T7 `final-l2-r2.md`；docs-only）**：**t29 的 8 失败已全部修复验证通过**（`configuration-p23` 12/12、`numbering` 4/4、`catalog-abandon` 2/2、目录 31/31；必跑 13 spec 67/67）；主 27 spec/136 tests **134 passed/2 failed**；仅剩 **2 条旧 spec 测试漂移（非产品、repeat5 0/5 确定性、不新增 FL）**：①`boundary.spec.ts:141`「共 605 条」strict 2（h2 总数+分页 total）；②`product-code-hidden.spec.ts:53`「外部编码」按 P23 A 布局移入“更多筛选”，旧 spec 未先打开；Web 148/148、API 45/45、preflight/build/openapi/map.test 全绿；F-08 10/7 行（硬门槛 ≥8/≥6 达标；1280 目标 9 未达，残余延续）；16 截图 `.local/evidence/p23/t7/final-l2-r2/measure/screens/`；**F-06 证据已补齐**（全部 T7 日志 `exit_code`+关键 `*-exit.txt`；T5 日志仍待 T7 最终 L2 统一重存/引用）；冻结 `failures-main/`、`failures-isolation/`；**T3 t36** 同步两 spec → **T8 t37** 复核 → 新 SHA → **T7 t38** 定向复验（`boundary`+`product-code-hidden`+受影响主 spec；出 `final-l2-r3.md`；`be3ecf9f` 不再重复跑）→ **T9 t30** → T1 收尾 → 最终 P22+P23 合并 L3；**L2 严格未通过、不写通过/验收**；T1 只改 docs 与 `.local`、不 commit/push。 | `P23_ACCEPTANCE` §7.4/§7/§9；`.local/evidence/p23/t7/final-l2-r2.md`；`.local/evidence/p23/t7/final-l2-r2/`；`.local/p23-test-ledger.md` §25；T3 t36；T8 t37；T7 t38；T9 t30 |
| P23-44 | **T3 t36 两旧 spec 修复 + T8 t37 复核 pass + 新候选登记（2026-12-17；docs-only）**：T8 `review-t3-l2-specs.md`：**Verdict pass**（无 blocker/high/medium/low 产品 finding；Low 证据记法 1 项不阻断）。T3 t36 仅改两 spec：`boundary.spec.ts`「共 605 条」「共 1 条」限定到 `panel.locator('.ant-pagination').getByText(..., {exact:true})`（保留精确文本/可见断言；第 2/31 页/末条/选择器/4 类资料断言原样）；`product-code-hidden.spec.ts` 在 1440/1280 循环前点击「更多筛选」并断言 `aria-expanded=true`（保留外部编码可见/宽度/无横溢/过滤/UUID 断言）；无产品/API/契约/迁移/docs/helper/其他 spec/路由/权限/写链改动。T3 验证：`npx tsc --noEmit -p apps/web` exit 0；定向 E2E **4/4 exit 0**（boundary 2/2、product-code-hidden 2/2；`retries=0`/`workers=1`/独立库/独占 4313/5176）；Low：`t36-web-tsc.log` 0 字节（`.exit=0` 有值，证据记法不阻断）。**候选 `86dbb1bf`（代码：两 spec）+ `f9fc102e`（docs，HEAD）已由队长提交；工作区干净**；**T7 t38 定向复验进行中**（`boundary`+`product-code-hidden`+受影响主 spec；`final-l2-r3.md`；`be3ecf9f`/`cbe95baa` 不再重复跑）；**T9 t30 依赖 t38**；T7 通过后 T9 审计、T1 收尾、最终 P22+P23 合并 L3；**L2 严格通过前不写通过/验收**；T1 只改 docs 与 `.local`、不 commit/push。 | `P23_ACCEPTANCE` §7.4/§7.5/§7/§9；`.local/evidence/p23/t8/review-t3-l2-specs.md`；`.local/evidence/p23/t3/l2-spec-drift.md`；`.local/p23-test-ledger.md` §26；候选 `86dbb1bf`/`f9fc102e`；T7 t38；T9 t30 |
| P23-45 | **T7 最终 L2 定向复验 R3（t38，代码 `86dbb1bf`/HEAD `f9fc102e`）通过登记（2026-12-17；T7 `final-l2-r3.md`；docs-only）**：**最终 L2 定向复验通过**——主 5 spec/35 tests **35/35 exit 0**（`boundary` 2/2、`product-code-hidden` 2/2、`master-p23` 15/15、`configuration-p23` 12/12、`numbering` 4/4）；目录 2 spec/11 tests **11/11 exit 0**（`catalog-p23` 9/9、`catalog-abandon` 2/2）；等效主 **136/136**（t35 134 pass + 2 修复）、目录 31/31；Web 148/148、API 45/45（沿用 t35 同产品代码）；map.test 14/14、preflight/build/openapi exit 0、迁移 122/61/061、40/15/23/7；F-08 1440=10/1280=7 行（硬门槛 ≥8/≥6 达标；1280 目标 9 未达残余）；16 截图 `final-l2-r3/measure/screens/`；F-06 日志 exit 齐；无失败、无新增 FL；**L2 通过 ≠ L3 通过 ≠ 可合并**；**T9 t30 已解锁进行中**；**T1 收尾 t39（依赖 t30）**：更新最终收尾文档（L2、T9 审计、18 项、A-01/S1–S3、G-01/G-02/G-03、M-01、F 项/Low、用户决定、最终候选与 L3 计划）；**L3 前 closeout docs 必须入候选**；**L3 未执行、不写 L3/验收/合并**；若 T9 principle gap 非 0 停下报告；T1 只改 docs 与 `.local`、不 commit/push。 | `P23_ACCEPTANCE` §7.6/§7/§9；`.local/evidence/p23/t7/final-l2-r3.md`；`.local/p23-test-ledger.md` §27；T9 t30；T1 t39；最终 L3 |
| P23-46 | **T9 Wave 5 审计完成：needs_revision、principle gap=1（PG-1）；AD/Low 登记（2026-12-18；T9 `p23-visual-audit.md`；docs-only）**：21 项矩阵 aligned 15、AD 5+AD-6/AD-7、**PG-1 1**；162 after 截图 `.local/evidence/p23-visual/after/`；HEAD `f9fc102e`；T9 未改产品/测试/docs、未 commit/push、未跑完整 test/E2E/L3。**PG-1（blocker）**：业务字典 B 长名称+500 字备注 1440/1280 表宽 **5160**、排序/使用次数表头竖排（32.4/30px 宽、113px 高）、备注 4497.1px、操作列 x=5524.6–5632.6 **非 fixed** → 编辑/更多不可达；短备注+长名称 1280 仍「更多」裁切（需横滚 64px）；根因 `dictionary-panel` 固定布局缺失/操作列未 fixed；**T6R t40** 修复（`tableLayout="fixed"`/列宽+省略/操作列 `fixed:'right'`/表头不换行；不改方向/数据/接口/权限/写链）→ **T8 t41** → 新 SHA → **T7 t42** 定向 L2 → **T9 t43** 复评（**PG=0 才可建议 L3**）；**PG-1 未关闭前不得进 L3**；**T1 t39 收尾等待 t43（依赖已改）**，先记 T9 审计/AD/Low/PG-1。**AD-1** F-08 1280=7 行 vs 目标 9（硬门槛达标；残余；用户坚持 9 行另议）；AD-2 字段表留白/换行；AD-3 映射两步预览/停用置灰；AD-4 编号只读标签；AD-5 操作列/抽屉无 X/导航图标；**AD-6** 200% 字段/编号 1280 页面横滚 1088/404（可接受偏差/残余，用户要求零横滚另议）；**AD-7** dateKey 不一致 22px（可接受偏差/残余）；**L-1…L-8**（L-1 随 PG-1 消失；L-2 发布后基准标签；L-3 Tooltip 仅 hover；L-4 轨迹时间折行；L-5 基线既有；L-6 数字小数位口径；L-7 长键省略；L-8 分类计数）；aligned 项（F-08 1440=10、客户/货主 1280、查码首屏 MC-16 关闭、A-01/operator、200% 质量条、键盘/回焦/可访问名）；审计通过 ≠ L3/可合并；不写 L3 通过、不启动 L3；T1 只改 docs 与 `.local`、不 commit/push。 | `P23_ACCEPTANCE` §6.1/§2.8/§7/§9；`.local/p23-visual-audit.md`；`.local/evidence/p23/t9/audit.md`；`.local/evidence/p23-visual/after/`；`.local/p23-test-ledger.md` §28；T6R t40；T8 t41；T7 t42；T9 t43；T1 t39 |
| P23-47 | **PG-1 修复登记：T6R t40 + T8 t41 pass + 新候选 `6514d95f`/`47835497`（2026-12-18；docs-only）**：T8 `review-t6r-pg1.md`：**Verdict pass**（无 blocker/high/medium/low 产品 finding；T9 复评 PG=0 与 T7 新 SHA L2 为剩余门）。T6R t40 仅改 `dictionary-panel.tsx` + `configuration-p23.spec.ts`：`tableLayout="fixed"`、列宽（名称 176/排序 76/使用次数 92/状态 76/备注 210/操作 128，合计 758）、`scroll.x=758`+`min-width:100%`、操作列 `fixed:'right'`、表头 `whiteSpace: nowrap`、`OverflowText` 省略+Tooltip；未改搜索/切类型/排序请求/停用确认/operator 分支/可访问名/焦点；无 API/契约/迁移/docs/共享/其他 features/configuration/catalog/路由/权限/写链/映射。**实测**：长名称+500 字备注 1440 表 **926/926**、1280 **766/766**（原 5160）、页面/表内容横滚 0、表头高 **47px**（原 113）、编辑/更多均在视口（1440 1250.6–1342.6、1280 1117.6–1209.6）、短备注+长名称 1280 766/766、operator 无操作列；`configuration-p23` 13/13 + `numbering` 4/4 = **17/17 `EXIT_CODE=0`**、preflight/tsc/unit 18/18 exit 0；首跑 16/17（测试断言误用 `fix-right`）与 harness 5/6 已记录/修复。**候选 `6514d95f`（代码）+ `47835497`（docs，HEAD）已由队长提交、工作区干净**；**T7 t42 定向 L2 进行中**（新 SHA；`configuration-p23`+`numbering`+受影响面）；**T9 t43 复评（PG=0 才可进 L3）**；**T1 t39 等待 t43**；**PG-1 未关闭前不得进 L3**；AD-1/AD-6/AD-7 等按用户待决/残余；**未写 L3/验收/合并**；T1 只改 docs 与 `.local`、不 commit/push。 | `P23_ACCEPTANCE` §6.1/§6.2/§7/§9；`.local/evidence/p23/t8/review-t6r-pg1.md`；`.local/evidence/p23/t6r/pg1-fix.md`；`.local/p23-test-ledger.md` §29；候选 `6514d95f`/`47835497`；T7 t42；T9 t43；T1 t39 |
| P23-48 | **T7 t42 PG-1 修复后定向 L2 通过登记（2026-12-18；T7 `final-l2-r4.md`；docs-only）**：**PG-1 修复后定向 L2 通过**——主 6 spec/39 tests **39/39 exit 0**（`configuration-p23` 13/13 含 PG-1 用例、`numbering` 4/4、`custom-fields` 2/2、`custom-field-values` 3/3、`master-numbering` 2/2、`master-p23` 15/15）；map.test 14/14、preflight/build exit 0（dist 164/**8,248,634**，+181）、迁移 122/61/061、40/15/23/7、openapi 零 diff；单测沿用 T6R pg1 18/18 与 t35 Web 148/148、API 45/45；**r4 量测：业务字典 1280 表 766/766（r3 5160/766）、页面横滚 0、表头单行、操作列固定视口内**；F-08 1440=10/1280=7 不变（硬门槛达标；1280 目标 9 残余）；**16 截图** `final-l2-r4/measure/screens/`（含 PG-1 修复后 `dictionaries-1280.png`）；F-06 日志 exit 齐；无失败；**定向 L2 通过 ≠ T9 PG=0 ≠ L3/FL/可合并**；**T9 t43 复评进行中（PG=0 才可建议 L3）**；**T1 t39 等待 t43**；AD-1/AD-6/AD-7 按残余/用户待决；L3 前 closeout docs 必须入候选；L3 未执行；T1 只改 docs 与 `.local`、不 commit/push。 | `P23_ACCEPTANCE` §6.2/§6.3/§7/§9；`.local/evidence/p23/t7/final-l2-r4.md`；`.local/evidence/p23/t7/final-l2-r4/`；`.local/p23-test-ledger.md` §30；T9 t43；T1 t39 |
| P23-49 | **T9 t43 复评 pass、principle gap=0（PG-1 closed）（2026-12-18；T9 `p23-visual-audit.md`/`audit.md`；docs-only）**：T9 复评 **pass**；PG-1 独立 7/7（默认 1440 926/926、1280 766/766；表头 47px；操作列 fixed right 视口内；精确 500 字备注 Tooltip 全文；短备注+长名称 1280 不再裁切；operator 5 列无操作列；邻页字段/编号/映射/目录无回归；字典 200% 1280 pageOverflow 0；页面/表内容横滚 0）；aligned 16、AD 5+AD-6/AD-7、**PG=0**；L-1 closed、L-2…L-8 残余；F-08 仍 1440=10/1280=7（AD-1 残余）；字段/编号 200% 仍 1088/404（AD-6 保留）；AD-7 dateKey 22px；after 截图 173 张；**建议进入最终 L3**（仅建议；不构成 L3/合并/推送/预览/迁移批准）；**L3 未执行、不写 L3 通过**；合并/推送/预览/迁移/用户验收需用户批准；T1 只改 docs 与 `.local`。 | `P23_ACCEPTANCE` §6.1/§6.2/§6.3/§2.12；`.local/p23-visual-audit.md`；`.local/evidence/p23/t9/audit.md`；`.local/p23-test-ledger.md` §31；`6514d95f`/`47835497` |
| P23-50 | **P23 最终收口与 P22+P23 合并候选 L3 安排（2026-12-18；T1 t39；docs-only）**：**18 项 MC-01…18 全部整改并关闭**（T8 t18/t22/t26/t28/t33/t34/t37/t41 pass；A-01/S1–S3 关闭；G-01 不纳入/最终用户报告单列、G-02/G-03 登记；M-01 关闭，映射机制不变，新映射/迁移/全量增量/Excel 未实现、待用户/设计确认）；F 项/评审/R2 修复记录；Waves 0–5 完成；T2/T3/T5/T6R 实现与评审通过；T7 最终 L2 通过（t38 等效 136/136、31/31；t42 39/39；Web 148/148、API 45/45）；T9 t43 PG=0；**最终代码候选 `6514d95f` + docs `47835497`（HEAD）；最终候选 = 当前候选 + 本次 P23 closeout docs（队长提交）**；**T7 在该最终候选 SHA 上执行一次完整 P22+P23 L3**（主/目录分别、`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；**L3 未执行、不写 L3 通过；L3 前需用户批准；默认不自动第 3 次 L3；FL 例外不默认继承（FL-05 关闭、FL-09/FL-20 OPEN）；L3 后不追加提交（含 docs）；L3 结果只落 `.local`/用户报告**；合并/推送/预览/迁移需用户明确批准；P22 单独 L3 未执行；**残余/用户项送用户知悉**：AD-1（F-08 1280=7 vs 目标 9）、AD-6（200% 字段/编号 1280 横滚 1088/404）、AD-7（dateKey 22px）、AD-2…AD-5、L-2…L-8、F-07、`CustomFieldEditor` 内部防御未加、导出禁用 Tooltip 焦点/owner-capability 标题/`refreshLatest` 竞态、凭据事件待用户；用户验收未做；T1 只改 docs 与 `.local`、未 commit/push。 | `P23_ACCEPTANCE` §2.12/§7/§9；`P23_SPEC` 附录 B；`AUDIT_FINDINGS` P23 段；`E2E_FLAKE_LEDGER` P23 段；`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P12_ACCEPTANCE`/`TEAM_TEST_GOVERNANCE` §29；`.local/p23-test-ledger.md` §31；`.local/evidence/p23/t1/final-closeout.md` |
| P23-51 | **P22+P23 合并候选最终 L3 R1（t44，候选 `d0b2622a`）未通过登记（2026-12-18；T7 `final-l3.md`；docs-only）**：完整 `npm run test` **1163/1163 pass**（fail 0/skipped 0；75.0m；exit 0）；完整 E2E 主套件 **743 passed/4 failed**（87.7m；exit 1）；目录套件 **31 passed/0 failed**（10.1m；exit 0）；**主未短路目录**；总 exit 1（97m45s）；`retries=0`/`workers=1`/独立临时库。4 失败：① **FL-09 既有 OPEN ×2**（`list-ux-a-resize.spec.ts:50` inbound/outbound longtask 54/51ms>50ms；隔离 repeat5 **5/10**；P23 未改该 spec/路径/`components/**`；R1 时无 P23 FL 例外，不自动当通过/不关 FL/不写全绿）；② **新增 p5-3 ×2**（`:401/459` `ownerOption` 未找到刚建货主；全量累计货主+选项窗口；隔离 repeat5 **10/10 通过** → 共享状态/测试隔离，非产品缺陷、非确定性；按纪律停下未自动第 2 次）。**L3 未通过 → 不可验收/合并推进**；第 1 次完整 L3（默认最多 2 次；未自动第 2/3 次）；FL-09 保持 OPEN；p5-3 新失败需登记/修复；不可合并。T7 未改产品/测试/docs、未 commit/push、未 merge、未做第 2 次全量。 | `P23_ACCEPTANCE` §7.7/§9；`.local/evidence/p23/t7/final-l3.md`；`.local/evidence/p23/t7/final-l3/`；`.local/p23-test-ledger.md` §32/§33；T3 t45；T7 t48 |
| P23-52 | **用户决定（2026-12-18；t47 登记；docs-only）**：① **修 p5-3 测试隔离并跑第 2 次完整 L3**（T3 t45 已修：仅 `tests/e2e/p5-3-owner-capability-catalog.spec.ts`（+8/-2）owner 下拉 click+`fill(name)` 触发 `MasterSelect` 既有 `showSearch` 服务端检索再断言/选择、商品建档抽屉同；原断言全保留、无 retries/sleep/fixme、产品零改动；`npx tsc --noEmit -p apps/web` exit 0、`p5-3` `--repeat-each=5` **35/35 exit 0**（6.8m；7 tests×5；累计 45 个新货主+种子）；报告 `.local/evidence/p23/t3/l3-p5-3-isolation.md`；**T8 t46 复核 pass**（无产品 finding；Low：`t45-web-tsc.log` 0B/`.exit=0`）→ T1 t47 记录 → 新候选 → T7 t48；默认最多 2 次中的第 2 次；不自动第 3 次、第 3 次需用户批准）；② **批准 P23 的 FL-09 既有 OPEN 例外**（**不关闭 FL、不写全绿**；若第 2 次仅剩 FL-09 失败按**原始数字**交付候选；最终验收/合并仍由用户决定；**不自动继承 P5-3 旧例外**；FL-09 保持 OPEN；例外仅 P23 合并候选这一次 L3）；③ **接受 T9 的 AD-1/AD-6 为可接受偏差/残余**（AD-1 F-08 1280=7 vs 目标 9；AD-6 200% 字段/编号 1280 横滚 1088/404；用户接受；后续如需优化另议；不阻断本次 L3）；AD-2…AD-5、AD-7、L-2…L-8 等继续记录。**计划/口径**：T3 t45 → T8 t46 pass → T1 t47（本文件等 docs）→ 队长提交新候选（`d0b2622a` + p5-3 测试修复 + 本次 T1 docs）→ T7 t48 第 2 次完整 P22+P23 L3（完整 test + 完整 E2E 主/目录分别、`retries=0`、`workers=1`、独立临时库）；第 2 次若仍有 p5-3 或新增产品/确定性失败 → L3 未通过、停下报告；仅剩 FL-09 既有 OPEN 按本次例外按原始数字交付候选；**L3 未通过、不写通过；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；L3 通过 ≠ FL 关闭 ≠ 可合并；用户验收/合并/推送/预览/迁移仍需用户明确批准；P22 单独 L3 未执行**；T1 只改 docs 与 `.local`、未 commit/push。 | `P23_ACCEPTANCE` §7.8/§9；`E2E_FLAKE_LEDGER` P23 段；`AUDIT_FINDINGS` P23 段；`.local/p23-test-ledger.md` §33；`.local/evidence/p23/t1/final-closeout.md`；T3 t45；T8 t46；T7 t48 |
| P23-53 | **第 2 次完整合并 L3 R2（t48，候选 `23e446b8`/HEAD `b09902b8`）未通过/不满足“仅 FL-09”交付口径登记（2026-12-18；T7 `final-l3-r2.md`；docs-only）**：完整 `npm run test` **1163/1163 pass**（72.2m；exit 0）；完整 E2E 主 **745 passed/2 failed**（88.9m；exit 1）；目录 **31/31**（9.4m；exit 0）；主未短路目录；总 exit 1（98m20s）；`retries=0`/`workers=1`/独立临时库。**p5-3 修复验证通过 7/7**（R1 `:401/:459` 消除；T3 t45/T8 t46 pass）；R1 相关回归 `configuration-p23` 13/13、`master-p23` 15/15、`boundary` 2/2、`product-code-hidden` 2/2、`b6i4-resize-*` 通过（FL-20 未出现）。2 失败：① **FL-09（用户批准 P23 本次例外内）**：`list-ux-a-resize` inbound longtask 54ms>50ms；隔离 repeat5 inbound 1 passed/4 failed（复现）；保持 OPEN/不关/不写全绿；② **FL-05 复发（不在例外内）**：`inbound-list-toolbar:46` 第 54 行 Escape 关闭视图菜单后焦点未回「视图」按钮（Expected focused/Received inactive 5s）；FL-05 已于 P21 关闭；R1 同产品该 spec 通过；R2 相对 R1 产品/API/契约/迁移零改动；隔离 repeat5 **5/5 通过** → 环境/测试时序（焦点恢复）、非本次改动引入的确定性回归；需重开/登记 FL-05。**不满足“仅 FL-09 为唯一失败项” → L3 未通过、不按例外交付候选、不可验收/合并**；第 2 次完整 L3（默认上限 2 已到）；未自动第 3 次；L3 后不追加提交。 | `P23_ACCEPTANCE` §7.9/§9；`.local/evidence/p23/t7/final-l3-r2.md`；`.local/evidence/p23/t7/final-l3-r2/`；`.local/p23-test-ledger.md` §34/§35；T7 t48 |
| P23-54 | **用户决定（2026-12-18；t50 登记；docs-only）**：① **重开 FL-05**，给 **P23 本次例外**（不关闭/不写全绿/仅本次/不自动延伸；证据：R1 同产品该用例通过、R2 相对 R1 产品零改动、隔离 repeat5 5/5 通过；分类 **环境/测试时序（焦点恢复）**；FL-05 重开登记于 `E2E_FLAKE_LEDGER`；P21 关闭历史保留）；② **批准第 3 次完整 L3**（默认上限已到，**登记原因**：第 2 次仅剩 FL-09（用户例外内）与 FL-05 复发（环境/测试时序；隔离 5/5、R1 同产品通过、产品零改动），无新增产品/确定性缺陷；p5-3 修复验证 7/7；为在仅余既有/环境项下完成合并候选门禁）；③ **判定口径**：仅 FL-09 与/或 FL-05 例外可为失败项 → 按**原始数字**交付候选；其他新增/产品/确定性失败 → L3 未通过、停下报告；**不关闭 FL、不写全绿**；**不自动第 4 次**；**新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only；产品/测试零改动）**；T1 写完后队长提交 docs-only 新 SHA → **T7 第 3 次完整 P22+P23 L3**（完整 test + 完整 E2E 主/目录分别、`retries=0`、`workers=1`、独立临时库）；**L3 后不追加提交（含 docs）**；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户；P22 单独 L3 未执行。 | `P23_ACCEPTANCE` §7.10/§9；`E2E_FLAKE_LEDGER` P23 R2 段/FL-05 重开；`AUDIT_FINDINGS` AF-P23-13/14；`.local/p23-test-ledger.md` §35；`.local/evidence/p23/t1/final-closeout.md` §11；T7 第 3 次 L3 |
| P23-55 | **第 3 次完整合并 L3 R3（t51，最终候选 `00806e2e`，docs-only）未通过/不满足“仅 FL-09 与/或 FL-05”交付口径登记（2026-12-18；T7 `final-l3-r3.md`；docs-only）**：完整 `npm run test` **1163/1163 pass**（71.7m；exit 0）；完整 E2E 主 **744 passed/3 failed**（101.3m；exit 1）[**FL-20** `b6i4-resize-performance:27` inbound longtask **70ms** >50ms，隔离 repeat5 **0/5 通过**；`web-lists:40` stock/audit 30s 超时，隔离 10/10 通过；`catalog-upload-errors:15` fixture 60s、`:30` login heading 5s，隔离 10/10 通过]；目录 **29 passed/2 failed**（14.5m；exit 1）→ 目录未全过；主未短路；总 exit 1（115m51s）；p5-3 **7/7**；**FL-09/FL-05 本轮未出现**（list-ux 2/2、inbound-list-toolbar 3/3）；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归；第 3 次 L3；未自动第 4 次；L3 未通过/不满足仅 FL-09/FL-05 口径 → 不可验收/合并；FL-05 重开 OPEN、FL-09 OPEN、FL-20 OPEN。 | `P23_ACCEPTANCE` §7.11/§9；`.local/evidence/p23/t7/final-l3-r3.md`；`.local/evidence/p23/t7/final-l3-r3/`；`.local/p23-test-ledger.md` §36/§37；T7 t51 |
| P23-56 | **用户决定（2026-12-18；t52 登记；docs-only）**：① **FL-20 保持 OPEN，给 P23 本次例外**（同族 FL-09；空载 5/5 复现 70ms；P23 未改该 spec/拖拽路径/`components/**`；不关闭/不写全绿/仅本次/不自动延伸）；② **4 条负载/超时按环境例外接受**（`web-lists` stock/audit 30s；`catalog-upload-errors` fixture 60s/login 5s；隔离 10/10 通过；R1/R2 同产品通过；**不改测试超时/断言**；仅本次、不自动延伸）；③ **批准第 4 次完整 L3**（默认上限已到；**登记原因**：R3 仅 FL-20 + 4 条环境/负载超时，无产品确定性缺陷；FL-09/FL-05 本轮未出现；p5-3 7/7；先 docs-only 新 SHA 记录后执行；任何提交→新 SHA 再完整 L3；不自动第 5 次）；**判定口径**：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按**原始数字**交付候选；其他产品/新增/确定性/目录失败 → L3 未通过、停下报告；不关闭 FL/不写全绿；不自动第 5 次；**新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）** → T7 第 4 次完整 P22+P23 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库）；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户；P22 单独 L3 未执行。 | `P23_ACCEPTANCE` §7.12/§9；`E2E_FLAKE_LEDGER` P23 R3 段/FL-20 例外；`AUDIT_FINDINGS` AF-P23-15/16；`.local/p23-test-ledger.md` §37；`.local/evidence/p23/t1/final-closeout.md` §13；T7 第 4 次 L3 |

规则：①本 P23 段落只登记 P23 已确认口径与范围，不替代实现、独立验证、评审、设计审计与验收；②**18 项全部处理并逐项复核登记；第 13 项权限/动作不变；契约增量按 K1–K4 最小化且无新迁移；导出采用筛选结果/全部命中/标准业务列；视觉方向 A/B 如 P23-6；不引入库/字体/路由/权限/迁移；B9 不做；不扩其他模块**；③**P22 L3 暂缓，P22+P23 合并候选执行一次完整 L3（P22 单独 L3 未执行，已在 P22 文档记录）**；子批只做 L0/定向/L1/L2，不跑完整 test/E2E；④**既有 FL 例外不默认继承**，须用户针对合并候选明确批准（原始数字、不写全绿、FL 保持 OPEN）；不自动第 3 次；⑤合并/推送/预览/迁移应用另行用户批准；L3 通过 ≠ FL 关闭 ≠ 可合并；⑥旧行只增不删（含 P22 行）；过期现状以 P23 注记更正；旧规格与现状冲突只登记决定；⑦任何新决定/口径变更须同步 `P23_SPEC`、`P23_ACCEPTANCE` 与本台账；超出范围立即停止报告队长/用户；⑧**未写实现/验收/L3 通过**；Wave 0 只改 docs 与 `.local`，未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push。**⑨Wave 0 复核（P23-15）：18 项全部成立/部分成立、无漏项；A-01/S1/S2/S3 纳入本批（P23-16）；G-01 10% 偏离不纳入、G-02/G-03 登记既有缺口/注记（P23-17/P23-18）；契约细节按 P23-19；密度门槛/测试构成/impact-map（T7 唯一 owner）/L3 执行者（T7 唯一）按 P23-20；文件 owner 按 P23-21；收口状态按 P23-22。⑩P23_SPEC 与 P23_ACCEPTANCE 为本段生效口径；T8 W0-04/W0-21 的 10% 偏离已明确不纳入（不写已解决、最终用户报告单列）；T8 W0-19 精度项已闭环。⑪T9 基线与设计复评另记；不写验收/L3 通过。⑫多货主条码→商品映射按 P23-23：禁止按条码前缀/位置推断；归属仅按货主配置“商品编码列”→同货主 `external_code`；同码跨货主可映射不同商品；无编码列/未匹配=未映射（仅参考重量、不猜 003）；legacy 只读、不用于新上传/当前归属；T5 Wave 4 文案/旧全局标注/回归；T2 不改映射机制；未来货主级别名/映射表或按货主解析规则另登记另批。⑬存量映射请求上限按 P23-24 裁决 B：两路径纳入既有 bulk 256KB（合法 1,000 可提交、1,001 服务层 422 `MASTER_OPTION_PLAN_TOO_LARGE`，非 413/ZodError/500）；不改其他接口/限流策略/权限/迁移；代码注释“P23-12（B 决策）”以 P23-24 为准。⑭T9 基线按 P23-25：接受本轮 170 图/26 场景为 `5ba47cda` 基线证据、不重拍（G9 边界记入 `P23_ACCEPTANCE` §5.3）；Wave 5 改版后须在干净合并候选上同场景/同夹具/同视口重拍后对照；T9 的 9 项缺口与 10 项模拟态登记；不写视觉/验收/L3 通过。⑮Wave 1 T8 评审按 P23-26：F-02 车辆无业务编码不返回 `ref`（用 keyword/name 车牌；不得用 vehicle id；T2 修 JSDoc；T3 消费）；F-04 preview OpenAPI 不带仅 apply 的 `expectedFingerprint` 或注明忽略；F-05 注释 P23-12→P23-24（T2 代码）；F-06 T7 最终状态 L2 重跑并记台账；F-01/F-03 T2 t17 修复后 T8 t18 复核；F-07 残余保留台账并在 Wave 2/4 跟踪；不写实现/验收/L3 通过。⑯T2 t17 修复按 P23-27 登记：实际改动以 `git diff` 为准（tool 声明缺口不否定修复）；F-01/F-02/F-03/F-04/F-05/F-06 已修/已补，F-05 闭合（非功能）；F-01/F-02/F-03/F-04 待 T8 t18 复核前不写关闭；F-06 T7 L2 最终态待办保留；F-07 残余保留；docs/api 重生成未提交，待 T18 pass 后队长统一提交。⑰Wave 2 T3 评审按 P23-28：F-01 High→T3 t21 修复（批次抽屉开关不重置商品筛选/页码；补 E2E）；F-02–F-06 Medium/F-07–F-13 Low 列入 `P23_ACCEPTANCE` §2.8，均未关闭、T8 t22 复核；F-07 商品操作列 170/150 待 T3 证据选择（保留 170 → T1 更新 PAGE_REDESIGN P23 + T9 acceptable deviation；否则改回 150）；F-08 密度 T7/T9 实测；F-13 T7 最终 L2；T6R 两处漂移归 t14；p5-3 夹具 T5/T7 复核；不写关闭/通过。⑱Wave 4 T5 评审按 P23-29：实际 needs_revision（结构化字段误填 pass 已更正、任务 failed，以报告/evidence_note 为准）；F-01 High handoff `lastSeen` 无 Z → T2 t24 后端 ISO + T5 t25 消费/显式 UTC 解析；F-02 Medium 顶部候选状态；F-03/F-04 Low；F-05 Low 验证缺口 T7 最终 L2/目录套件/T9 量测；T5 t25/T2 t24 修复后 T8 t26 复核；T3 的 p5-3 夹具属 T3、impact-map 属 T7；不写关闭/通过。⑲T6R Wave 3 完成待 T8 t23；T7 impact-map 收口 t16 完成（169 spec 全显式、14/14 pass）；T7 最终 L2 仍待办；不写关闭/通过。⑳T2 t24 修复按 P23-31 登记：handoff F-01 后端（`handoff/read.ts` `lastSeen`/`confirmedAt`/`context.resolvedAt` ISO、契约收紧、DB 原文不改写、旧库 055、权限/只读/确认不变、无迁移）；t24 自动 inScope 未含 `handoff/read.ts`，实际改以 git diff 为准；T5 t25 消费（直接 `listTime`，无需手工 UTC）；T8 t26 复核前 F-01 不写关闭；不写通过。㉑Wave 3 T6R 评审按 P23-32：needs_revision（t23 failed）；F-01 operator 字段页编辑入口→T6R t27；F-02 新 E2E strict→t27；F-03 编号 dateKey 不一致逐行日期→t27 或 T1/T9 口径；F-04 tsc 日志陈旧→t27 重存；F-05 新 10 例/漂移旧 spec→T7 最终 L2、route-mock/200%/displayOrderHint→T3/T9；F-06 映射加载页脚「共 0 项」观察；共享组件零 diff；T6R t27 修复后 T8 复核，未关闭不写通过。㉒T6R t27 修复按 P23-33 登记：F-01 入口+渲染门禁（`custom-field-editor.tsx` 组件级防御因 t27 声明路径限制未加，如 T8 t28 认为需要则另派/扩 scope）；F-02 `tr.ant-table-row`；F-03 逐行 dateKey+E2E（未新增单测）；F-04 日志重存 `EXIT_CODE=0`；F-06 加载/失败不渲染分页、页脚复用 t14 既有 copy 键；新 spec 12 例待 T7 最终 L2；F-01/F-02/F-03/F-04/F-06 待 T8 t28 复核，不提前关闭；不写通过。㉓T6R Wave 3 按 P23-34：T8 t28 复核 **pass**；F-01/F-02/F-03/F-04/F-06 关闭；`CustomFieldEditor` 内部 `useIsAdmin` 防御未加记为 Low residual（不阻断/无需另派）；F-05 残余→T7 收口 L1/L2（新 12 例）、T9 200%/B 视觉、T3/T9 `displayOrderHint`；T6R 代码未 commit（与 T3/T5 一并由队长统一提交；后续已随候选 `8a21d449` 提交，见 P23-38）；不写验收/L3 通过。㉔T3 t21 修复按 P23-35 登记：F-01–F-13 全部处理；F-01 导航签名剔除 productId/view（P23-F01）；F-07 改回 150/840（不申请偏离，T1 不改 PAGE_REDESIGN P23）；F-08 密度留 T7/T9；t21 声明路径较窄、实际以 git diff 为准；E2E `master-p23` 15/15、6 spec 跨轮 40/40（retries=0/workers=1/独立临时库；r1/r2 失败均为测试定位/漂移/无障碍名）；L0/单测 8/8/tsc exit 0；T6R 两处漂移仍归 t14；待 T8 t22 复核，不提前关闭；不写通过。㉕T3 Wave 2 按 P23-36：T8 t22 复核 **pass**；F-01–F-07/F-09–F-13 关闭；F-08 残余→T7/T9（1440≥8/1280≥6、客户/货主双宽同屏、200% 文案缩放/焦点返回/键盘）；Low 残余：导出禁用 Tooltip 焦点、owner-capability 标题取 baseline、refreshLatest 极端竞态、批次抽屉去默认 X；E2E 15/15+40/40、T7 仍需独立最终 L2；新增 untracked 随实现提交（未提交，队长统一提交）；T6R 两处漂移归 t14；不写验收/L3 通过。㉖T5 t25 修复按 P23-37 登记：F-01 消费 T2 handoff ISO（无手工 UTC）；F-02 顶部候选状态 detail+`catalogCandidateInProgress`；F-03 无版本不假 0；F-04 baseVersionId+baseRevision；F-05 E2E 补强/无版本输入兼容/P23-14 回焦真实修复；首轮 22 tests/21 passed/1 failed（仅 P23-14，原始失败保留）、隔离 repeat2 2/2、catalog-p23 9/9、query 1/1、ui-states 7/7、upload-errors 5/5；并发失败归环境；A-01 未放宽；3 新文件 untracked 随提交；待 T8 t26（含 T2 t24），未关闭不写通过；T7 最终 L2/T9 200%。㉗T5 Wave 4 按 P23-38：T8 t26 复核 **pass**；F-01（含 T2 t24 复核通过）/F-02/F-03/F-04/F-05 关闭；F-06 Low 证据残余（T5/T7 重存带 EXIT_CODE 日志；T7 最终 L2 t29 记录 SHA/exit）；候选 `8a21d449` 已由队长提交（T2 handoff/T3/T5/T6R 代码+测试+新 spec+impact-map+docs/api）；T7 最终 L2（t29）进行中、T9 待 t29；T1 收尾前不改产品/测试；不写验收/L3 通过。㉘T7 最终子批 L2（t29，候选 `8a21d449`）按 P23-39：**未通过**（主 60/67=7 failed、目录 30/31=1 failed；隔离 6 failed/2 passed 确定性；不新增 FL）；8 失败：①图标可访问名→T6R t31；②严格定位/时序→T6R t31；③映射 409 loading 持续待定位→T6R/T8；④`catalog-abandon:40` A-01 旧口径→T5 t32；无业务写链/库存/发布/权限回归、A-01 未放宽；F-08：1440=10/1280=7 行（硬门槛达标，1280 目标 9 未达记残余）、客户/货主 1280 状态+电话+3 键可见/列宽 976/无横滚；T6R t31+T5 t32→T8 t33/t34→新 SHA→T7 重跑 L2→T9 t30；L3 未执行；不写验收/L3 通过。㉙T6R t31 按 P23-40：4 类失败均为产品/可访问性/测试时序（①图标 aria-label 污染→显式 aria-label/aria-busy/aria-hidden、加载守卫保留；②字典关闭守卫缺失→`saving` ref 忽略保存/确认期间 leave；③409 loading 为可访问名残留非卡死、409 probe 证实 isPending 回落；④下拉竞态测试修正）；5 文件；定向 E2E configuration-p23+numbering 16/16 exit 0、preflight/tsc/单测 18/18；待 T8 t33→新 SHA→T7 重跑 L2→T9 t30；未关闭不写通过。㉚T5 t32 按 P23-41：catalog-abandon 第 2 用例按 A-01 新口径同步（先合法上传再制造阻断），T8 t34 复核 **pass**；A-01 未放宽；仅测试+.local；待新 SHA→T7 重跑→T9 t30。㉛T6R t31 按 P23-42：T8 t33 复核 **pass**（无 finding；四类关闭：可访问名/关闭守卫/409 非卡死/下拉竞态测试）；T5 t32 T8 t34 pass；候选 `cbe95baa`（代码）+ `be3ecf9f`（docs，HEAD）已由队长提交；T7 最终 L2 复验 t35 进行中；T9 t30 依赖 t35；T7 通过后 T9 审计、T1 收尾、最终 P22+P23 合并 L3；未通过前不写通过/验收。㉜T7 最终 L2 复验 t35（候选 `cbe95baa`/`be3ecf9f`）按 P23-43：**严格未通过**（t29 8 失败已全部修复验证通过：configuration-p23 12/12、numbering 4/4、catalog-abandon 2/2、目录 31/31；主 27 spec/136 tests 134 passed/2 failed；仅剩 2 条旧 spec 测试漂移：`boundary.spec.ts:141`「共 605 条」strict 2、`product-code-hidden.spec.ts:53` 外部编码已移入“更多筛选”；非产品、repeat5 0/5 确定性、不新增 FL）；F-08 10/7 行（硬门槛达标；1280 目标 9 未达残余）；F-06 证据已补齐（全部日志 exit_code+关键 *-exit.txt）；Web 148/148、API 45/45；T3 t36→T8 t37→新 SHA→T7 t38 定向复验→T9 t30→T1 收尾→最终 L3；不写通过/验收。㉝T3 t36 两 spec 修复 + T8 t37 按 P23-44：T8 t37 **pass**（无产品 finding；Low：`t36-web-tsc.log` 0 字节/`.exit=0`）；`boundary.spec.ts` 总数限定 `.ant-pagination`；`product-code-hidden.spec.ts` 先点「更多筛选」+`aria-expanded`；定向 4/4 exit 0；候选 `86dbb1bf`（代码）+ `f9fc102e`（docs，HEAD）已由队长提交、工作区干净；T7 t38 定向复验进行中；T9 t30 依赖 t38；T7 通过后 T9 审计、T1 收尾、最终 L3；L2 严格通过前不写通过/验收。㉞T7 t38 按 P23-45：**最终 L2 定向复验通过**（主 5 spec/35 tests 35/35、目录 2 spec/11 tests 11/11 exit 0；等效主 136/136、目录 31/31；Web 148/148、API 45/45；F-08 1440=10/1280=7 硬门槛通过、1280 目标 9 残余；16 截图；F-06 日志 exit 齐；无失败、无新增 FL）；**L2 通过 ≠ L3/验收/合并**；T9 t30 已解锁进行中；T1 收尾 t39（依赖 t30）；L3 前 closeout docs 必须入候选；L3 未执行、不写 L3/验收/合并；若 T9 principle gap 非 0 停下报告。㉟T9 t30 审计按 P23-46：**needs_revision、principle gap=1（PG-1 blocker）**；PG-1 业务字典 B 长名称/500 字备注表宽 5160、表头竖排、操作列非 fixed 不可达；T6R t40→T8 t41→新 SHA→T7 t42 定向 L2→T9 t43 复评（PG=0 才可建议 L3）；**PG-1 未关闭前不得进 L3**；AD-1（1280=7 行 vs 目标 9 残余）、AD-2…AD-7、L-1…L-8 登记；AD-1/AD-6/AD-7 用户如另有要求另议；T1 t39 收尾等待 t43（依赖已改）；不写 L3 通过、不启动 L3。㊱PG-1 修复按 P23-47：T6R t40（`dictionary-panel.tsx` fixed 布局/列宽/操作列 fixed/表头 nowrap + 新 PG-1 用例）→ T8 t41 **pass**（无产品 finding；实测 926/926@1440、766/766@1280、表头 47px、编辑/更多在视口；17/17 exit 0；preflight/tsc/unit 18/18）；候选 `6514d95f`（代码）+ `47835497`（docs，HEAD）已提交、工作区干净；T7 t42 定向 L2 进行中；T9 t43 复评（PG=0 才可进 L3）；T1 t39 等待 t43；**PG-1 未关闭前不得进 L3**；AD-1/AD-6/AD-7 等按用户待决/残余；未写 L3/验收/合并。㊲T7 t42 按 P23-48：**PG-1 修复后定向 L2 通过**（主 6 spec/39 tests 39/39 exit 0；configuration-p23 13/13、numbering 4/4、custom-fields 2/2、custom-field-values 3/3、master-numbering 2/2、master-p23 15/15；dist 164/8,248,634；业务字典 1280 766/766；16 张 r4 截图；F-08 10/7；F-06 日志 exit 齐）；**定向 L2 通过 ≠ T9 PG=0 ≠ L3/FL/可合并**；T9 t43 复评进行中；T1 t39 等待 t43；AD-1/AD-6/AD-7 残余/用户待决；L3 未执行、不写 L3/验收/合并。**
 ㊳T9 t43 按 P23-49：复评 pass、PG=0、PG-1 closed；AD-1/AD-6/AD-7 残余待用户知悉（如坚持另议，不阻断本次 L3）；after 173 张；建议进入最终 L3（仅建议）。P23 最终收口按 P23-50：18 项关闭、A-01/S1–S3 关闭、G-01–G-03 登记、M-01 关闭（映射机制不变；新映射/迁移/全量增量/Excel 未实现待用户/设计确认）；最终候选 = `6514d95f`+`47835497`+closeout docs；T7 执行一次完整 P22+P23 L3（主/目录分别、retries=0、workers=1、独立临时库）；L3 未执行、不写通过；L3 前需用户批准；默认不自动第 3 次；FL 例外不默认继承；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；合并/推送/预览/迁移/用户验收需用户批准；P22 单独 L3 未执行；凭据事件待用户。 ㊴L3 R1（t44，`d0b2622a`）按 P23-51：**未通过**（完整单测 1163/1163；主 E2E 743/4 failed [FL-09 既有 OPEN×2 + 新增 p5-3×2]；目录 31/31；主未短路目录；隔离 5/10 与 10/10；第 1 次完整 L3；未自动第 2/3 次；FL-09 保持 OPEN；不可验收/合并）。㊵用户决定按 P23-52：修 p5-3 测试隔离+第 2 次完整 L3；批准 P23 的 FL-09 既有 OPEN 例外（不关闭/不写全绿/不继承 P5-3 旧例外；仅剩 FL-09 按原始数字交付候选）；接受 AD-1/AD-6；T3 t45→T8 t46 pass→T1 t47→新候选→T7 t48；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；用户验收/合并/推送/预览/迁移需用户批准；无第 3 次（当时口径；第 3 次用户批准见 ㊷）。 ㊶L3 R2（t48，`23e446b8`/`b09902b8`）按 P23-53：**未通过/不满足“仅 FL-09”交付口径**（单测 1163/1163；主 745/2 failed [FL-09 54ms 例外内 + FL-05 复发 Escape 焦点 5s]；目录 31/31；p5-3 7/7；R2 相对 R1 产品零改动；第 2 次；未自动第 3 次；FL-05 需重开；不可验收/合并）。㊷用户决定按 P23-54：重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸；环境/测试时序）；批准第 3 次完整 L3（默认上限已到；原因：仅剩 FL-09 例外内 + FL-05 复发环境/时序，无新增产品/确定性缺陷；p5-3 7/7）；判定口径：仅 FL-09 与/或 FL-05 例外可为失败项 → 按原始数字交付候选，其他失败停下；不自动第 4 次；新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 3 次完整 L3；L3 后不追加提交（含 docs）；验收/合并/推送/预览/迁移待用户。 ㊸L3 R3（t51，`00806e2e`，docs-only）按 P23-55：**未通过/不满足“仅 FL-09 与/或 FL-05”口径**（单测 1163/1163；主 744/3 failed [FL-20 70ms + web-lists 30s×2]；目录 29/2 failed [catalog-upload-errors fixture 60s/login 5s]；p5-3 7/7；FL-09/FL-05 本轮未出现；R1/R2/R3 同产品失败集合不同、无产品确定性回归；第 3 次；未自动第 4 次；FL-20 OPEN；不可验收/合并）。㊹用户决定按 P23-56：FL-20 保持 OPEN + P23 本次例外；4 条负载/超时按环境例外（不改测试）；批准第 4 次完整 L3（默认上限已到；原因：R3 仅 FL-20 + 环境超时，无产品确定性缺陷）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按原始数字交付候选，其他产品/新增/确定性/目录失败停下；不关闭 FL/不写全绿；不自动第 5 次；新候选 = `00806e2e` + 本次 docs（docs-only）→ T7 第 4 次完整 L3；L3 后不追加提交（含 docs）；验收/合并/推送/预览/迁移待用户。

## 系统管理组 B + 侧边导航 + 库存查询内边距（P22，requirements 已确认 2026-12-17（用户“按建议”）；**实现/独立验证/评审/视觉完成（T2/T3/T6R/T7/T8/T9；候选 `92ef9132`）**；G-1 closed、principle gap 0；**P22 组级 L3 暂缓（用户 2026-12-17 17:35：与 P23「资料与配置组专项整改」合并候选一起执行；P22 单独 L3 未执行）**；用户验收未做、未合并/未推送/未预览；见 P22-1～P22-22）

依据用户 2026-12-17 确认“按建议”、系统管理 B 对照与交接（`.local/evidence/system-management/2026-12-17/REPORT.md`、`DEV_HANDOFF.md`）与导航原型（`.local/evidence/navigation-review/prototype.html`）。基线 **`master f3d41f3f`**（P20+P21 已合并）；分支 `codex/p22-system-nav-shell`；主工作区；迁移 **122 文件 / 61 组 / 最新 061**（**本批无新迁移**）；计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**；角色仅 `admin` / `operator`。施工合同 [P22_SPEC.md](P22_SPEC.md)，验收方案 [P22_ACCEPTANCE.md](P22_ACCEPTANCE.md)，批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P22，治理 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §28。**T1 本阶段只改 docs 与新增 `.local` 报告；未写产品代码/测试/契约/迁移、未跑测试/构建、未 commit/push；P22 实现/验收/L3 均未开始；不启动资料与配置组；不自动启动 B9；合并/推送/预览/迁移应用另行批准；P12/P19/P20/P21 历史结论保留不改。**

| # | 决定 | 规格/落点 |
|---|---|---|
| P22-1 | **范围与发布单元（用户 2026-12-17 确认“按建议”）**：P22 = ①系统管理组 B（六视图：操作记录、账号管理、健康、备份与恢复、会计期间、高级）；②侧边导航；③库存查询内边距。**三项属同一个 P22 发布单元**，不按子项各自合并/验收；全部完成后在最终候选 SHA 上执行**一次完整组级 L3**（用户已确认）；**不启动资料与配置组**、B9 不做、P21/P20 不重做；筛选控件拖动/宽度偏好不在本批；合并/推送/预览/迁移应用另行批准。 | `P22_SPEC` §1/§8；`P22_ACCEPTANCE` §1/§7；`IMPLEMENTATION_PLAN` P22；`TEAM_TEST_GOVERNANCE` §28 |
| P22-2 | **操作记录 B：布局与同源范围**：统计条（记录数/失败数/涉及对象数/危险操作数）与分类条置于结果之前；时间（默认近 7 天，上海时区）/操作类型/关键字收拢为紧凑筛选行；渠道/结果/危险操作/操作人下沉高级筛选抽屉；列表/时间线切换、详情抽屉（关联事件/受保护原始数据）、保存/默认视图（P10 现有入口/key/schema）、导出范围菜单保留。**服务端完整查询范围**：新增 `category` 与 `actor` 条件同时作用于列表、统计、时间线、导出、保存/默认视图回填与 URL/chips，使用同一谓词与同一读取水位；**禁止当前页本地过滤**；不新增列表「分类」列；不新增导出字段；近 7 天/上海时区/审计只读不变。 | `P22_SPEC` §3.1；`P22_ACCEPTANCE` AUD-01…AUD-10；`AUDIT_PAGE_SPEC` §17；`AUDIT_PAGE_SPEC` §7/§11 既有条款保留 |
| P22-3 | **审计 `category` 枚举/映射与操作人参数**：`category=business\|identity\|configuration`（可选，不传=全部；界面 业务操作/账号与安全/配置变更；不显示英文枚举）；`actor`（可选，trim 后精确匹配认证后的操作人，空忽略，上限 200 字符，不新增操作人选项接口）。映射唯一来源 = `packages/contracts/src/audit-registry.ts` 动作注册表 + 契约分类：`account`→identity；`master`/`master.owners`/`catalog`/`custom-field`/`product-batch`/`contact`/`vehicle` 及显式 `stock.display_plan.save`、`stock.bucket_switch.create/promote/abort/supersede`、`stock.rough_location.update`→configuration；其余含 `handoff`、`stock.adjust`、`stock.correct`、`maintenance`、`export`、`message`、`accounting-period`、`statement`、`unknown` 与未注册/历史动作→business（`business` 用 `action NOT IN (identity ∪ configuration 动作)` 保证不丢行）；覆盖全部现有动作，不读 raw JSON、不回填、不加列。更新 `webAuditQuerySchema`/`auditPredicate`、`docs/api/openapi.json`/`ENDPOINTS.md`（实现期 `npm run openapi`）；**无新迁移**；旧 URL/旧保存视图无两项仍有效；非法 `category` 按契约校验处理、Web 回填丢弃非法值不发非法参数。 | `P22_SPEC` §3.1.2；`P22_ACCEPTANCE` AUD-03…AUD-07/AUD-10；`AUDIT_PAGE_SPEC` §17；T2 对齐记录 |
| P22-4 | **账号管理**：加载中 / 请求失败 / 已加载空列表 / 已加载有数据**互斥**（修 P12 F-02；错误态不再显示“正在读取账号”、加载态不再与空态并存；保留错误重试）；行内保留「调整角色」直达，低频安全动作（重置密码、停用/启用、解绑微信）收入 antd 行内「更多」菜单，原二次确认/危险样式/禁用规则保留（键盘/Esc/回焦、不位移）；「新建账号」仍唯一页面主操作；**不做**账号行“查看操作记录”跳转；不新增账号搜索/筛选（参考稿示意）、账号删除、第三角色、RBAC/权限点；operator 直达仍中文 403 且不请求数据；统计卡/风险提示/最后启用管理员与不能停用自己保护保留。 | `P22_SPEC` §3.2；`P22_ACCEPTANCE` ACC-01…ACC-06；`P12_ACCEPTANCE` P22 注记（F-02 待实现/待验收，不提前写关闭） |
| P22-5 | **健康：运行可用性 / 监控信息完整度分离**：**运行可用性**只看核心运行——`database`/`disk` 任一 `error` → 存在故障；任一 `pending` → 检查中（系统检查中）；其余正常。**监控信息完整度**（监控覆盖度）——`backup.status=error` → 监控信息存在异常；`http.status=error`、消息扫描 `failed`/`interrupted`、最近备份任务/自动调度 `failed`/`interrupted` → 监控信息需要关注；`http`/`backup` 为 `pending` 或消息 `running` → 监控信息检查中；`http`/`backup` 为 `unsupported` 或消息 `unknown` → 监控信息不完整（中性/信息语义）；其余 → 监控信息完整。`unsupported`（未接入，中性）与 `pending`（检查中）不单独抬高运行可用性或触发告警；`error`/消息失败/中断语义保持（不消失、不改成正常）；不新增超时推断。保留各卡来源/采集时间/有效指标/中文原因/错误与加载状态；**不新增最近备份时效阈值**、不新增采集器、不改健康 API/契约。 | `P22_SPEC` §3.3；`P22_ACCEPTANCE` HLT-01…HLT-06；`P12_ACCEPTANCE` P22 注记 |
| P22-6 | **备份与恢复：页内子视图**：任务 / 文件 / 策略拆为页内子视图，**默认「任务」**；**不加 URL 参数/深链**（URL 仍 `/maintenance?tab=backup`；刷新/收藏回默认任务）；`立即备份`（唯一主操作）与`刷新`保留在子视图上方对三视图始终可见（与参考稿放「文件」工具栏的差异为有意，设计审计记 acceptable deviation）；恢复/清理/原因/二次确认/恢复报告/异步任务轮询/失败保留证据全部保留；任务 20 条上限、文件空/错误/加载、运行中禁用、清理结果/部分失败保留；不改备份/恢复/清理 API、写链与门禁。 | `P22_SPEC` §3.4；`P22_ACCEPTANCE` BAK-01…BAK-06 |
| P22-7 | **会计期间：月份列表 + 详情并排**：左侧 24 个月列表（`ACCOUNTING_PERIOD_DEFAULT_LIST_MONTHS`，默认选中当前月），右侧所选期间详情；1440/1280 均并排、不隐藏详情；列表固定高度内部滚动；月份行键盘可达（Tab + Enter/Space；listbox 可加方向/Home/End）、选中态清晰、焦点项滚入可视区；阻断关账/余量仅提示语义、2026-11（1 阻断+2 余量）样本、全部详情（状态/关账人/重开/版本/待入账/活动趟/待归行/未关闭会话/余量/关账记录）保留；关账/重开原因+二次确认不变；不改 API/写链/历史单据；长表容器内换行或内部横滚，整页不横滚、不缩字号。 | `P22_SPEC` §3.5；`P22_ACCEPTANCE` PER-01…PER-06 |
| P22-8 | **高级维护：仅文案（F-03 处置）**：静态清单明确为「操作前提醒（静态清单，需现场核验）」，状态改「需现场核验」等静态措辞，去除会被理解为实时门禁的表述（如“缺一项都不能继续”），说明不作为准备完成凭证；**不绑定实时服务**、不新增实时检查/禁用逻辑；保留管理员门禁、默认折叠、实施窗口说明、库存切换组件自身预检/阻断/原因/确认；不改库存切换 API/门禁/写链。P12 F-03 按“静态提醒”设计口径保留，**不宣称实现实时联动**（实际门禁不变）。 | `P22_SPEC` §3.6；`P22_ACCEPTANCE` ADV-01…ADV-03；`P12_ACCEPTANCE` P22 注记 |
| P22-9 | **导航：展开态 23 项语义图标 + 分组标题纯文字 + 折叠保持**：23 项各加 `@ant-design/icons` 语义图标（优先沿用 `routes.ts` 现有 icon 语义；缺项/歧义按业务语义补齐并写映射表；规范映射见 `P22_SPEC` §4.1，T6R 最终实现映射若不同由 T1/收口人按报告 append-only 同步）；图标装饰性 `aria-hidden`、不改可访问名（中文文本/折叠 aria-label）、16px 级、token 配色、不挤压/截断文本与库存盘点角标；`routes.ts` 路径/组件/隐藏属性不变、不用 iconfont 字符串渲染；分组标题保持纯文字（无图标/无 chevron、12px 次级色）；折叠 64 只显示 6 组图标 + 官方浮层（组名+图标+中文名+badge+active）+ 键盘/触摸/Esc/回焦保持；不把 23 项图标平铺；默认当前组展开/记忆/权限过滤/角标规则不变；208/64 宽度不变。 | `P22_SPEC` §4.1；`P22_ACCEPTANCE` NAV-01…NAV-04/NAV-07…NAV-09；`WEB_UX_SPEC` §1.1/§1.4；`WEB_SHELL_REVIEW` P22 注记 |
| P22-10 | **导航：1280 滚动、底部折叠固定、滚动可发现性、48px 顶栏保持**：1280×800 菜单区独立纵向滚动（不挤压内容区、无横向滚动）、底部折叠控制固定在滚动区外不被最后项遮挡；轻量可发现性（细可见滚动条 token 配色约 6px 和/或固定 footer 行内的非交互轻量提示——仅溢出且未滚到底时显示、不遮菜单项、不位移折叠按钮、不新增可点按钮/第二滚动条、尊重减少动态偏好）；六组/系统管理 3 项滚动可达、键盘聚焦滚入视区；1440×960 无需滚动/不回归；48px 顶栏/面包屑（工作台›业务组›当前页）/环境 chip/消息铃铛+未读/账号菜单四项与角色显示保持，不加第二行/全局搜索/命令面板/新建/帮助/语言/应用切换。 | `P22_SPEC` §4.2；`P22_ACCEPTANCE` NAV-05…NAV-08；`WEB_UX_SPEC` §1.1；`WEB_SHELL_REVIEW` P22 注记 |
| P22-11 | **库存查询内边距**：`.stock-query-page .wms-page-shell` 上下内边距 **4px → 24px**（`--wms-space-24`，对齐库存组；**不采用报表 16px**）；允许用既有 token 的小幅垂直间距补偿（页头下间距、列表/结果区 gap、筛选卡纵向内边距等，最小改动并按实测选）；**必须保住** 1440×960 首屏 ≥7 行、1280×800 ≥5 行、首行 y 1440 ≤480 / 1280 ≤540、无页面横滚、1440 筛选 ≤2 行、1280 搜索不重叠；**不缩字号、不隐藏/删字段或控件、不改表格列宽/行高语义、不改验收阈值/断言、不用假数据凑密度**；若最小补偿无法同时满足则停下报告，不静默放宽；只作用于 `/stock/query`，只改样式，不改功能/筛选/列/导出/保存视图；量测/截图落 `.local`；P19/P20/P21 密度文档只追加 P22 注记、不改写历史数字。 | `P22_SPEC` §5；`P22_ACCEPTANCE` STK-01…STK-05；`P19_SPEC`/`P19_ACCEPTANCE`/`P20_SPEC`/`P20_ACCEPTANCE`/`P21_SPEC`/`P21_ACCEPTANCE` P22 注记 |
| P22-12 | **不变量与明确不做**：保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**、迁移 **122 文件/61 组/最新 061**（**无新迁移**）、角色仅 `admin`/`operator`；不新增/删除路由（含隐藏）、菜单项/组、权限点、角色、写接口、表/列/索引；不改审计写链/原始数据与追踪号保护/脱敏/只读；不改库存/单据/扫码/盘点/关账/备份恢复/库存切换 API、门禁与写链；不改报表/对账口径；不引入新 UI 库/字体/依赖（仅既有 `@ant-design/icons`）；**不做**：账号“查看操作记录”跳转、账号搜索/删除/第三角色、备份子视图 URL/深链、健康新备份阈值/新采集器、高级实时联动、当前页本地过滤、筛选控件拖动/宽度偏好、审计删除/清理/分类列、资料与配置组、B9。超出范围先停下报告。 | `P22_SPEC` §1.2/§1.3；`P22_ACCEPTANCE` §1/§9 |
| P22-13 | **测试、验收与 L3（用户已确认）**：子批（契约/API、系统管理 Web 五视图、操作记录 Web、导航、库存查询、测试同步、独立验证/评审/设计审计）只做 **L0** `check:preflight` + 定向 API/单测 + **L1** `test:e2e:impact`（impact-map 先行、无映射 fail closed；`all` 时按合同定向清单）+ **L2** build/定向/L1；**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`**；三项全部完成、findings 关闭后，在含 P22 累计代码/测试 + 全部 closeout docs 的最终候选 SHA 上执行**一次完整 L3**（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；失败冻结/分类/隔离（repeat5 不覆盖首败）/新 SHA 完整重做；同 SHA 同条件一次、默认每批最多 2 次、第 3 次须批准；**既有 FL 例外不自动沿用，须用户针对 P22 候选明确批准**（原始数字、不写全绿、FL 保持 OPEN）；L3 后默认不追加提交（含 docs）；三个结论分离（L3 通过 ≠ FL 关闭 ≠ 可合并）；**本批不写验收/L3/合并通过**；合并/推送/预览/迁移应用另行批准。 | `P22_SPEC` §7/§8；`P22_ACCEPTANCE` §4/§7；`TEAM_TEST_GOVERNANCE` §28 |
| P22-14 | **文档同步、历史保留与 P12 缺口处置**：新建 `P22_SPEC.md`、`P22_ACCEPTANCE.md`；本台账新增 P22 段；同步 `IMPLEMENTATION_PLAN` P22、`PRODUCT_MASTER` P22、`AUDIT_PAGE_SPEC` §17、`P12_ACCEPTANCE` P22 注记、`SYSTEM_MANAGEMENT_GROUP_REVIEW`/`SYSTEM_MGMT_DEV_HANDOFF` 顶部现状更正（P12 已落地三入口/四 tabs；§1 两入口五页签为历史保留）、`WEB_UX_SPEC` §1、`WEB_SHELL_REVIEW`、`TEAM_TEST_GOVERNANCE` §28、P19/P20/P21 密度注记。**P12 F-01**（操作记录 4 分类/分类列/操作人筛选未落地）由 P22 服务端分类+操作人筛选+分类前置布局承接（不加分类列），实现/验收后按证据关闭；**F-02**（账号三态混淆）由 P22 三态互斥承接，验收后关闭；**F-03**（高级静态清单不联动）按“操作前提醒”口径保留、不绑定实时、不改门禁；**均待实现/待验收，不提前写关闭**；P12 历史原文/数字保留。旧行只增不删；过期“未启动/未实现/两入口五页签”现状行以注记更正，不删除历史。 | `P22_SPEC` §6；`P22_ACCEPTANCE` §6；`P12_ACCEPTANCE`, `PRODUCT_MASTER`, `SYSTEM_MANAGEMENT_GROUP_REVIEW`, `SYSTEM_MGMT_DEV_HANDOFF` 等 |
| P22-15 | **当前状态与待实现/确认（2026-12-17 T1）**：requirements 已确认（用户“按建议”）；P22 文档/台账已写；**实现未开始、验收未执行、L3 未执行、未合并/未推送/未预览**；T1 只改 docs 与 `.local` 报告，未改产品/测试/迁移、未跑测试/构建、未 commit/push。T2 对齐：`category`/`actor` 参数名、`actor` 上限 200；映射含 `master.owners`、`stock.rough_location.update`、`stock.bucket_switch.*`→configuration，`handoff`→business，`account`→identity，business 排除法不丢行。待 T6R 报告最终 23 项图标映射（如与 `P22_SPEC` §4.1 不同，T1/收口人按报告 append-only 同步规格/验收/台账）。有意偏差待设计审计确认：备份「立即备份」置于子视图上方、账号不采用参考稿搜索框、导航不采用参考稿 chevron。报告 `.local/evidence/p22/t1/spec.md`。 | `P22_SPEC` §9；`P22_ACCEPTANCE` §8；`.local/evidence/p22/t1/spec.md` |
| P22-16 | **范围边界与后续**：资料与配置组未启动、不纳入 P22；B9 `/print-config` 不做；P21/P20 不重做；不改 P12/P19/P20/P21 历史结论/验收数字；筛选拖动/宽度偏好不做（如后续需要先改规格/决策、扩展 `list-preferences` 契约并另批）；账号“查看操作记录”跳转按用户 2026-12-17 确认不做；如发现必须扩范围（新路由/表/列/权限/角色/写接口/实时检查/新阈值等）立即停止并报告队长/用户，按新决定同步规格/本台账后方可实施。 | `P22_SPEC` §1.3/§9；`P22_ACCEPTANCE` §1/§9 |
| P22-17 | **实现与评审结论（2026-12-17 T10 收口）**：T2 审计后端/契约/OpenAPI（`category` business/identity/configuration + `actor`；`auditActions` 140 动作 → business 91 / identity 15 / configuration 34；列表/统计/时间线对象/导出同谓词；不读 raw JSON、无新迁移、权限不变）；T3 系统管理 Web 六视图（操作记录 B / 账号四态互斥+行内更多 / 健康运行可用性与监控信息完整度两结论 / 备份任务·文件·策略页内子视图无 URL / 会计期间 24 月主从并排 / 高级仅文案）；T6R 导航 23 项图标 + 真实滚动容器提示；T6R 库存查询 `.wms-page-shell` 上下 4px→24px + 16px 补偿（净 +4px）。T8 评审 t7/t8/t9/t10/t11 全 pass（t11 初轮 1 medium F-01：Audit 复用 `tableLabels` 致选择告警/清空选择丢失 → T3 t12 修复 → T8 t13 复评 pass；F-02/F-03 low 已补，F-04 low 留用户）；t18/t19/t22 修复评审 pass。候选：`71fc6ca8`（T1 docs）→ `81a61011`（实现）→ `78922e50`（L2 修复）→ `92ef9132`（G-1 弹窗修复）；相对基线 `f3d41f3f` 83 文件（+4049/−737）；40/15/23/7、迁移 122/61/最新 061、无路由/权限/角色/依赖变更。 | `P22_ACCEPTANCE` §2/§5/§8；`P22_SPEC` §8；`.local/evidence/p22/{t2,t3,t6r,t8}/` |
| P22-18 | **L2 结果（T7）**：t14 首轮未通过（`81a61011`：134 tests → 123 passed/11 failed；产品 F-PROD-01 导航滚动提示用不存在的 `.ant-pro-sider-scroll`（5 失败）、F-PROD-02 会计期间整页横滚（探针独立发现，1578/1546；0 失败计数因被 F-TEST-01 挡住）；测试 F-TEST-01 关账/重开按钮空白定位（5 失败）、F-TEST-02 `has` 内层定位器链错误（1 失败）；失败冻结 `.local/evidence/p22/t7/failures/`；归因产品/测试，非 FL）。修复 `78922e50`（T6R t16 真实滚动容器 + T3 t17 期间约束/period-close 定位）后 T7 t20 定向重验 **134/134、22 spec、`--retries=0 --workers=1`、exit 0**；T7 t20 `check:preflight` exit 0、`build` exit 0（dist 163 文件/8,155,626 字节/聚合 `51b5c982…`）。T7 t23 针对 `92ef9132`：`check:preflight` exit 0、`build` exit 0（dist 163/8,156,391/聚合 `88be19be…`，index `1a39dfbd…` 不变）、5 spec 首跑 **20/20**（period-close 5、maintenance 6、maintenance-restore 3、system-p12 3、accounts 3）。**均为定向 L2，不是组级 L3。** | `.local/evidence/p22/t7/l2.md`、`l2-r2.md`、`g1-reverify.md`、`l2-r2.md` §1/§4；`P22_ACCEPTANCE` §8 |
| P22-19 | **设计理念审计与 G-1（T9）**：t15 首轮（`78922e50`）aligned 为主体、**principle gap = 1（G-1：2026-11 阻断关账确认弹窗 520px 内 5 表 min-content≈1050 → wrap 横滚 94/174、内容高 1291、footer 视口外）**、7 acceptable deviations、残余 R-2…R-7/D-1；T3 t21 修复 `92ef9132`（`centered`、`className="period-modal"`、`width="min(920px, calc(100vw - 32px))"`；重开 520；`.period-modal .ant-modal-body` `min-width:0; max-height:calc(100vh - 240px); overflow-x:hidden; overflow-y:auto`；`.period-modal-content`/内部 min-width 约束；表内容 `overflow-x:auto`；保留 `.period-detail` 全部规则；未隐藏字段/未缩字号/未改阈值/确认语义不变）；T8 t22 评审 pass；T7 t23 20/20 + 1440/1280 弹窗实测；T9 t24 复评 **G-1 closed、principle gap = 0、审计门禁通过**（blocked 2026-11：modal 920×836/920×676、wrap/doc 1440·1280 无横滚、body 872/872 且 sh 1076/1138 > ch 720/560 可内滚、footer 846..878 / 686..718 视口内、5 表 872/980/1050/872/920 → 3 表内滚、Alert/按钮不裁切；余量/重开/普通弹窗不回归）。**审计门禁通过 ≠ L3 通过 ≠ 可合并。** | `.local/p22-visual-audit.md` §0/§13；`.local/evidence/p22/t9/{audit.md,g1-recheck.md}`；`P22_ACCEPTANCE` §5 |
| P22-20 | **偏差、残余与用户决定项（如实保留，不写成已关闭/已修复）**：7 acceptable deviations = D-1 审计表结果列被右固定操作列遮挡（P10/P12 既有、P11 D1 先例）、D-2 审计首行 y≈585 vs B≈380、D-3 切换行在结果区上方、D-4 账号无搜索、D-5 立即备份在子视图上方、D-6 导航无 chevron/组标题纯文字、D-7 期间详情表内横滚。残余：R-2 审计首勾选表头/首行下移 72px（P10/P12 既有、P22 F-01 A 恢复；与 AGENTS「勾选不得造成表格位移」冲突；须用户决定修复或接受）、R-3 图标 glyph 14px、R-4 浮层玻璃态、R-5 健康覆盖度摘要无原因、R-6 恢复确认「原因」措辞（既有 `RECOVER` 流程）、R-7/F-04 审计保存视图改筛选后保留选中名（P10 基线重置；交用户）；弹窗常量 920/32/240 未 token 化、阻断弹窗 3 表表内横滚保留、body 内滚无持久滚动条指示、fresh 库 2026-11 默认余量 0（夹具注记）。**均不阻断 L3，但须如实登记、不写成已关闭/已修复。** | `P22_ACCEPTANCE` §11；`.local/evidence/p22/t9/audit.md` §3/§4/§6；`.local/evidence/p22/t8/review-t6.md`、`review-t6-r1.md`；T7 `l2-r2.md` §5 |
| P22-21 | **L3 安排与用户预授权（2026-12-17 用户已确认三项一个发布单元、全部完成后一次完整 L3；17:35 新指示调整时机）**：**用户 2026-12-17 17:35 新指示：P22 组级 L3 暂缓，与 P23「资料与配置组专项整改」一起在合并候选上执行；P22 单独 L3 未执行**（P23 范围/口径以用户对 P23 的指示为准，本批不预写、不自动启动资料与配置组）。届时在含 P22 累计代码/测试 + 全部 P22 closeout docs（及 P23 累计）的合并候选 SHA 上执行**一次完整组级 L3**：完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件**分别执行、分别记录、分别判定**；`--retries=0 --workers=1`；独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。失败立即冻结 `.local/evidence/p22/l3/<轮次>/`（或届时约定的合并候选证据目录）、分类 产品/测试/环境/共享状态、缩小到单 spec→单用例→`--repeat-each=5`（repeat5 不覆盖首败）；修复落新 SHA 后重做完整 L3；同 SHA 同条件一次、默认每批最多 2 次、不自动第 3 次；**既有 FL 例外不自动沿用**（FL-05 维持关闭；FL-09/FL-20 维持 OPEN；若合并候选仅剩需豁免项，须用户针对该合并候选明确批准，按原始数字记录、不写全绿、FL 保持 OPEN）；**L3 后不追加提交（含 docs）**；L3 结果只落 `.local/p22-test-ledger.md`、证据目录与用户报告；**L3 通过 ≠ FL 关闭 ≠ 可合并**；合并/推送/预览/迁移应用另行用户批准。 | `P22_SPEC` §8；`P22_ACCEPTANCE` §7；`TEAM_TEST_GOVERNANCE` §28；`.local/p22-test-ledger.md` |
| P22-22 | **Closeout docs 状态（T10 t25，2026-12-17）**：已更新 `P22_ACCEPTANCE`（矩阵状态回填、§5 审计结果、§6 F-01/F-02/F-03 处置、§8 当前状态、§11 偏差/残余/用户决定项）、`P22_SPEC`（§3.5 弹窗实现口径、§8 状态、修订记录）、本台账 P22-17…P22-22、`AUDIT_FINDINGS` AF-P22-*、`E2E_FLAKE_LEDGER` P22 段、`IMPLEMENTATION_PLAN` P22、`PRODUCT_MASTER` P22、`P12_ACCEPTANCE` §8、`TEAM_TEST_GOVERNANCE` §28.4/执行现状，并建立 `.local/p22-test-ledger.md` 与 `.local/evidence/p22/t10/closeout.md`。**F-01/F-02 实现/验证通过但 P22 用户验收未执行、不写已关闭；F-03 按静态提醒口径保留、不宣称实时联动；G-1 closed；无 open blocker/high/medium；P22 单独 L3 未执行（按用户 17:35 指示暂缓，与 P23 合并候选一起执行；合并/推送/预览/迁移另行批准）；用户验收未做；不写 L3/验收/合并通过。** | 本文件；`P22_ACCEPTANCE` §8/§11；`AUDIT_FINDINGS` P22 段；`.local/evidence/p22/t10/closeout.md` |

规则：①本 P22 段落只登记 P22 已确认口径与范围，不替代实现、独立验证、评审、设计审计与验收；②用户 2026-12-17 已确认“按建议”；**实现/独立验证/评审/视觉完成（P22-17/P22-18/P22-19）；G-1 closed、principle gap 0；P22 组级 L3 暂缓（用户 2026-12-17 17:35：与 P23 合并候选一起执行；P22 单独 L3 未执行）；用户验收未做、未合并/未推送/未预览**（原 T1 行“实现未开始”为历史记录）；③三项（系统管理 B 六视图、导航、库存查询内边距）属**同一发布单元**，全部完成后在合并候选 SHA 执行**一次完整 L3**（P22-21）；④子批只做 L0/L1/L2，不跑完整 test/E2E；⑤不启动资料与配置组（P23 由用户另行安排）、不自动启动 B9；⑥筛选控件拖动/宽度偏好不做；合并/推送/预览/迁移应用另行批准；⑦既有 FL 例外不自动沿用，须用户针对合并候选明确批准；⑧旧行只增不删；过期“未启动/未实现/两入口五页签”现状行以 P22 注记更正并保留历史；⑨P12 F-01/F-02 实现/验证通过但 P22 验收未执行、不写已关闭；F-03 按静态提醒口径保留、不宣称实时联动（P22-22）；⑩任何新决定/口径变更须同步 `P22_SPEC`、`P22_ACCEPTANCE` 与本台账；超出范围立即停止报告队长/用户；未写验收/L3/合并通过。

## 入出库柜号功能优化（P21，requirements 已确认 2026-12-17（D1–D7 按建议；P20+P21 组合 L3 提前授权）；实现/独立验证/评审/视觉完成（T7 L2 pass、T9 视觉 pass、T8 终审 pass）；**L3 R1 已执行·未通过（`d2c3340b`；P21-23）；修复 `36f7483b`、T7 t51 定向 pass；完整 L3 R2 待新候选**；未合并/未推送/未预览/未最终验收；见 P21-21～P21-23）

依据用户 2026-12-16《入出库柜号功能优化——业务需求确认书》（`.local/requirements/p21-inbound-outbound-container-number.md`）、T2《数据库/接口/契约/迁移方案》（`.local/evidence/p21-requirements/db-api-plan.md`）与 T3《Web 页面布局/交互/影响范围方案》（`.local/evidence/p21-requirements/web-layout-plan.md`）。基线 **P20 冻结分支 `47ca3862`**；工作树 `.local/p21-work`、分支 `codex/p21-container-number`；迁移 **120 文件/最新 060** 为起点，本批唯一迁移 **061** 后为 **122 文件/61 组/最新 061**；计数保持 **40 path / 15 hideInMenu / 23 侧栏 / 7 报表**。施工合同 [P21_SPEC.md](P21_SPEC.md)，验收方案 [P21_ACCEPTANCE.md](P21_ACCEPTANCE.md)，批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P21。**T1 本阶段只改 docs 与新增 `.local` 报告；未写产品代码/测试/契约/迁移、未创建/应用迁移、未跑测试/构建/迁移/数据库、未 commit/push（历史 requirements 阶段记录；现状见 P21-21/P21-22）；P21 实现/独立验证/评审/视觉完成；L3 未执行（待 P20 未执行 L3 与 P21 L3 在 P21 最终候选合并执行，P21-20）；未合并/未推送/未预览/未最终验收。用户 2026-12-17 已确认 D1–D7 全部按建议，并提前授权 P20 未执行 L3 与 P21 L3 在 P21 最终候选合并执行（P21-19/P21-20）。** P20-32/33/34/35 与 P20 历史结论保留不改；**按 P21-20/用户 2026-12-17，P20-33 原「P20+资料与配置组+系统管理组」组合候选范围调整为「P20+P21」；资料与配置组/系统管理组未启动、不纳入本次组合候选；计费不做。** A+B 同批、C 后续、计费不做。

| # | 决定 | 规格/落点 |
|---|---|---|
| P21-1 | **范围与批次（2026-12-16 用户确认书）**：P21 = 入出库柜号功能优化；用户选择 **B：出库每趟一个柜号（趟次级字段）**；**A（061/接口/表单/列表/详情/预览/导出）+ B（综合搜索/高级筛选/多趟查询）本批一起完成、纳入同一个 P21 发布/验收单元**；**C（打印模板、计费模块、费用快照、完整更正机制）后续专项，不在本批**；**计费/费用快照/按柜收费/计费预留不做（用户未定；不设计、不落库、不写占位）**；不启动资料与配置组/系统管理组改造；不干扰 P20 收尾；P20-32/33/34/35 仅引用、不改其历史/结论；P21 的 L3 执行时机/发布单元/候选安排**待用户确认**，不自动沿用 P20-33 组合候选或既有 FL 例外。 | `P21_SPEC` §1/§9/§10；`P21_ACCEPTANCE` §1/§9；`IMPLEMENTATION_PLAN` P21；`PRODUCT_MASTER` P21 |
| P21-2 | **柜号字段规则（冻结口径）**：字段「柜号」/`containerNo`；选填、≤64 字符、自动去首尾空格、自由输入（不校验 ISO 6346/格式/校验和）、允许重复、无唯一约束、不参与库存/库存键/流水/成本/计费；空值归一 `null`、不存空串；超 64 前端限制/服务端 422，不截断后保存；**入库一单一个（表头 `inbound_receipts.container_no`）**；**出库每趟一个（`outbound_trips.container_no`）**；`outbound_orders.container_no` 保留为**计划柜号**，与趟次独立；历史空值不补造；界面与导出柜号空值统一 **`—`**，其他字段既有空值规则不改。 | `P21_SPEC` §2/§4.1/§6；`P21_ACCEPTANCE` §3.1/A-01…A-05；`P5_1_SPEC` P21 段 |
| P21-3 | **出库趟次落点、迁移 061 与旧库**：唯一落点 **`outbound_trips.container_no VARCHAR(64) NULL`**；唯一迁移 **061 `061_outbound_trip_container_no`**（`ADD COLUMN`，无 AFTER、无唯一/无索引/无 CHECK/无默认、**零回填/不复制计划值**）；`outbound_shipments` 不加列（经既有 `trip_id` 1:1 join 读取）；不建新表、不改 `outbound_orders`/`outbound_trip_vehicle_changes`/库存/流水表；`migrate.ts` 登记 + up 轻量 preflight（列已存在 fail closed）+ down 守卫（任一 `container_no IS NOT NULL`（含 cancelled）拒绝删列，消息「拒绝回退：出库趟次已有柜号数据，禁止删除」）；新增独立 `p61Ready`（不并入 `p51Ready`；**必须先判 `p51Ready`/`outbound_trips` 表存在，未 053 不执行 `SHOW COLUMNS`、不 500**）：旧库读降级 null/空摘要、筛选只匹配计划柜号、**仅显式非空柜号写 409 `SCHEMA_NOT_MIGRATED`**、未传/空/null 旧行为成功（**含首趟不套计划默认**；见 P21-4）、不 500、不静默丢弃；`editShipmentPlan` 空串归一 null（R-08）；要求先应用 061 再启用柜号录入。 | `P21_SPEC` §4.1–§4.4；`P21_ACCEPTANCE` §3.2/B-09、§3.8/H-01…H-06；`IMPLEMENTATION_PLAN` P21 |
| P21-4 | **多趟写入与默认值**：首趟**创建时**（显式开趟、扫码/工作清单隐式开趟、确认自动开趟全部路径）仅在 `p61Ready=true` 且未显式给柜号时取当时计划柜号；显式 `null`/空不取计划；**旧库 `p61Ready=false` 不套计划默认（未传/空/null→NULL 成功，仅显式非空 409）**；后续趟次默认空；计划修改不追溯已有趟次；每趟确认保存该趟实际柜号（未传保持、`null`/空清空、非空覆盖）；只写本次/当前趟，不改其他已确认趟；换车旧趟取消保留原车号/原柜号、新趟默认空/可重填、不继承旧/计划；**同车号换车不建新趟：未携带 `containerNo` 保持旧 200 unchanged；携带 `containerNo`（含空/null）→ 422 `TRIP_VEHICLE_UNCHANGED`、零写入、不静默丢弃；Web 换车弹窗拦截并提示**；**旧库 `p61Ready=false` 且携带非空 `containerNo` 时先 409 `SCHEMA_NOT_MIGRATED`（schema 优先，即使同车号）；`null`/空才进入同车号 422/旧 200 分支**；取消保留原值；已确认/取消趟不可直接改（`TRIP_NOT_OPEN`）；已确认单据不开放柜号直接修改；**`PATCH trip` 的 `lines` 放宽为可选**（`lines` 出现仍 min 1；`status` 必须有 lines；`lines` 与 `containerNo` 全缺仍 422；只传 `containerNo` 合法；**`PATCH` 仅柜号为 API 契约能力，P21 Web 不新增独立保存按钮，确认弹窗为当前趟柜号主要编辑入口（验收仅 API 契约）**）；确认 `payloadFor` 幂等白名单加入 `containerNo`；审计 `open/draft/vehicle-change` 用 `containerNo`/`oldContainerNo`，确认 after 用 **`tripContainerNo`**（不与计划 `containerNo` 冲突）；无新增写链/路由/权限、不改库存计算。 | `P21_SPEC` §3/§4.4–§4.7；`P21_ACCEPTANCE` §3.2/B-01…B-12、§5；`P5_1_SPEC` P21 段 |
| P21-5 | **表单布局与补充信息（D2/D3 待确认）**：入库「货主/仓库/送货人；车号/柜号（选填）」；出库「货主/客户/仓库；收货人/车号*/柜号」；**柜号从「补充信息」移到车号旁常驻**；删除补充信息重复柜号输入、watch、摘要柜号提示与自动展开触发；其余补充字段折叠/校验/错误定位不变；草稿结构/键不变（保留/恢复柜号），编辑回填保留，新建空白空，**复制历史入库清空柜号**（`receipt-template.ts` 移除 `containerNo`）；出库无复制入口、不新增；**按确认书移除出库 owner 侧重复「送货人」输入、只保留收货人（D2）**；1440 三列 / 1280 两列，入库 1280 送货人跨两列、车号柜号同一行；入库/出库表单 P15 几何阈值实施后复测（D3），不缩字号/不隐藏字段；确认弹窗与趟次/换车弹窗车号+柜号相邻；**当前趟卡片/历史只读展示；P21 Web 不新增 `PATCH` 仅柜号的独立保存按钮，确认弹窗是当前趟柜号的主要编辑入口；换车弹窗同车号拦截并提示**；首趟/后续默认、防弹窗值残留按 §5.4。 | `P21_SPEC` §5；`P21_ACCEPTANCE` §3.3/C-01…C-07、§5/§8；`P15_SPEC` §10；`WEB_UX_SPEC` §14.19；`PAGE_REDESIGN_SPEC` P21 |
| P21-6 | **车号文案统一（D7 边界）**：入库/出库业务范围（表单、列表、预览、详情、发货确认、发货记录、趟次、筛选、导出、报表明细扩展列标签）车辆字段统一显示「车号」；业务范围零「车牌」；内部 `vehicleNo`/`vehicle_no` 不改名；**车辆主数据档案页面、`masterCopy.plate`、`vehicles` schema、`VehicleInput` 默认等车辆档案仍称「车牌」**；`report-fields.ts` 的 `report-details` 扩展列 `vehicleNo` 标签建议纳入（D7）；不改报表查询/数据/统计口径，不改车辆档案/导入模板。 | `P21_SPEC` §2.2；`P21_ACCEPTANCE` §3.3/C-03、§3.9/I-03；`MASTER_DATA_SPEC` 车辆节 P21 注 |
| P21-7 | **列表列、列偏好自动补列与排序（D1/D4）**：入库/出库各新增独立「柜号」列（列 key **`containerNo`**，紧随 `vehicleNo` 后；屏幕默认宽 **160**、车号 140；默认显示、**不强制冻结**；可调宽/调序/固定/显隐/偏好/导出；`containerNo` 不设 sorter；出库 `vehicleNo` 既有 sorter 保留，按表头值排序（D4）；不新增柜号/趟次排序）；`listFields` 加入 `containerNo`（出库 `vehicleNo` 标签「车号」），`ListField.width` 为 Excel 列宽（约 24，**不写 160**）；**已有保存列设置/默认视图自动补柜号列并保留原列宽/顺序/固定/显隐**：在 `mergeColumns` 用「显式 order 稳定排序 + 缺省新列按默认前驱插入 + 重编号 0..n-1」合并；**该归一化仅 `kind=inbound|outbound` 启用；audit/stock/6 报表等其他 kind 保持原行为并做旧偏好列序回归**；新列显式页面列定义（不依赖 `completeColumns` 默认隐藏补列）；不改列 key/`WEB_LIST_VIEW_SCHEMA_VERSION`/`b6b-list-views`/`b6b-list-default-view`/`list-preferences` 结构/存储；不自动写服务端偏好；`KIND_KEYS.inbound/outbound` 接受 `containerNo`；旧视图/旧默认视图/旧 URL 不失效；**不新增筛选控件拖动手柄/筛选宽度偏好**；P8L-1「不新增列 key」因 P21 新增 `containerNo` 而部分取代（旧 key/`schemaVersion` 不变）；**「导出仍含完整字段」为与基线实现不符的陈旧文本（基线 `list-export.tsx:27-34`、`web-exports.spec.ts:148-171` 已按可见列导出），P21 仅文档对齐、不改现有可见列导出行为/测试**；用户确认后旧行相应部分转「已废弃/更正」注记。 | `P21_SPEC` §6.1/§6.4/§7.4；`P21_ACCEPTANCE` §3.4/D-01…D-04、§8；`LIST_DEFAULT_VIEW_SPEC` P21 段；`PAGE_REDESIGN_SPEC` P21 |
| P21-8 | **多趟列表 `trips[]`、摘要与完整查看（D1 待确认）**：出库列表行新增 **`trips[]`**（该单**全部趟次**，按 `tripNo` 升序、逐趟对象 `{tripNo,status,vehicleNo,containerNo}`，含 `cancelled`，不平行数组/不只最后趟/不裁剪命中趟）与 **`tripVehicleSummary`/`tripContainerSummary`**；API/Web/导出共用契约纯函数 `summarizeOutboundTrips`；本方案口径：**摘要与导出取有效趟次=非取消趟（含当前 loading/weight_pending/confirmed）**、按**去重非空不同值**计数（`首值 等N辆/等N个`，N 为不同值数）；0 个有效趟回退表头计划值，有有效趟但无柜号显示 `—`（不回退计划）；061 前历史多趟（confirmed/null）显示 `—`、不把计划冒充实发；无有效趟含仅取消趟→回退计划；`trips[]` 全量/完整查看含取消/当前并按状态中文标示；列表 Popover 用 `trips[]` 展示全部逐趟对应（车号/柜号/状态），不配错、不隐藏、不只最后趟、键盘可达/aria 完整、点击不误触行预览；`trip-summaries` 仍只作状态 chip，不用于多趟柜号；列表行 `containerNo`/`vehicleNo` 字段仍为表头计划/当前值，列展示由 helper 派生；搜索匹配全部趟次（含取消），命中不改行内容；`p51Ready=false` → `trips:[]`、摘要 null。 | `P21_SPEC` §4.5/§4.6/§6.2/§6.3/§7.3；`P21_ACCEPTANCE` §3.4/D-05…D-08、§5/§6；`P21_SPEC` §11 D1 |
| P21-9 | **快速预览/详情/发货记录/趟次记录与空值**：入库预览车号旁柜号；出库预览车号旁柜号 + 趟次区（同源 `trips[]`，空 `—`）；入库详情顶部摘要常驻柜号；出库详情顶部摘要常驻柜号摘要（计划柜号在「单据信息」标「计划柜号」区分）；出库发货记录每趟 shipment 独立显示车号+柜号；出库趟次当前/历史每趟保留车号+柜号；空值统一 `—`（不出现空白/`null`/「历史未记录」；**详情「单据信息」空柜号由局部特判 `—`，共享 `snapshotText`/`detailValue`/`text.missing` 不改，`document-extra-fields-display.test.ts:63` 保留**）；行字段/`trips[]`/导出对应不错配；不新增写操作/页面/表；几何（摘要项数/表宽）实施后双宽复测；D6 屏幕摘要 vs 导出文本差异按规格登记。 | `P21_SPEC` §6.5–§6.7；`P21_ACCEPTANCE` §3.5/E-01…E-07；`PAGE_REDESIGN_SPEC` P21 |
| P21-10 | **搜索与筛选（B，D5 文案）**：顶部 `keyword` 入库匹配入库单号/表头柜号；出库匹配出库单号/计划柜号/**任意趟次柜号**（含取消）；高级筛选新增独立 `containerNo`（入/出，**包含匹配**，完整/部分）；与货主/客户/仓库/日期/状态/类型/车号/商品反查/自定义字段等 AND；出库用 **`EXISTS` 子查询**（不 JOIN）匹配计划 OR 任意趟；同一单多趟命中只出现一次，`total`/`summary`/`statusCounts`/分页/导出不重复；**`matchedTotals` 仅在商品反查组合（`productCodes` + `productMode`）时返回并断言 `documentCount`，普通 `keyword`/`containerNo` 查询不返回该字段属正常**；`p61Ready=false` 只匹配计划柜号、不 500；UI 补 `filterValues`/`filter-text`/`document-conditions`/`view-entry KIND_KEYS`/URL/回填/chips，旧 URL/旧视图仍有效；顶部标签建议入库「单号 / 柜号」、出库保留「关键字」，提示「支持部分单号或柜号」（D5）；不加索引（实施后 L2 EXPLAIN 记录）。 | `P21_SPEC` §7.1–§7.3；`P21_ACCEPTANCE` §3.6/F-01…F-08、§6 |
| P21-11 | **导出（D6 待确认）**：导出列沿用当前**可见列**（列设置显隐决定；柜号列可见才导出，隐藏不导出；不新增导出字段多选面板；**基线已是可见列导出；P8「导出仍含完整字段」为陈旧文本，本批仅文档对齐、不改现有可见列导出行为/测试**）；`listFields` 入/出新增柜号（标签柜号；出库车号标签车号；空柜号 `—`）；出库多趟仍**一张订单一行**、数量/重量只累计一次；车号/柜号按**有效趟次**、`tripNo` 升序完整对应文本：单趟无前缀、>1 趟 `第1趟 <值>；第2趟 <值>`、空位 `—`、重复值也逐趟列出、**历史全空多趟按 `第1趟 —；第2趟 —` 逐趟列出（不合并单个 `—`）**；无有效趟回退计划值；取消趟不进导出完整文本（在 Popover/趟次记录保留）；`matched_lines` 固定字段不变；导出复用列表读模型/predicate，`rowToken`/`viewToken` 含新数据，导出中柜号变化 409 `EXPORT_VIEW_CHANGED` 属正确；屏幕摘要/Popover 与导出文本允许不同但记录集/数量/重量/趟次对应一致。 | `P21_SPEC` §7.4–§7.5；`P21_ACCEPTANCE` §3.7/G-01…G-06、§7 |
| P21-12 | **复制、草稿、修改与留痕**：新建空白柜号空；复制历史入库新建清空柜号（保留其他字段）；复制历史出库当前无入口、不新增（未来若支持则清空计划且不复制趟次）；草稿保存/恢复保留；编辑回填保留；新增趟次默认空（首趟按创建默认）；确认弹窗不残留上趟输入；沿用现有权限/编辑/锁定；不开放已确认单据直接改；既有数量/日期更正不改柜号；完整更正留痕（修改前后/所属单据及趟次/人/时间/原因）与计费快照属 **C 后续**，本批不做。 | `P21_SPEC` §8；`P21_ACCEPTANCE` §3.3/C-04…C-06；`P5_1_SPEC` P21 段 |
| P21-13 | **权限、路由、写链、端侧与不扩范围**：admin/operator 权限与入口不变（operator 可查看/筛选/导出并在允许单据填柜号；admin-only 撤销/更正/短关/批量撤销等不放开；历史只读单不开放）；无新增路由（含隐藏）/侧栏/权限点/角色/写接口；不改库存/流水/桶/有效量/状态机/确认/撤销/更正/审计动作集；不改报表/月单/对账柜号口径（出库报表明细仍计划柜号；仅 D7 扩展列标签）；不对 PDA/小程序做改动/验收；不新增 UI 库/字体/依赖；不新增柜号/趟次排序；不做筛选控件拖动手柄/筛选宽度偏好保存；不用不相关批次占用 P20 文件；不启动资料与配置组/系统管理组改造；计费不做。 | `P21_SPEC` §1.3/§1.4/§4.8/§7.5；`P21_ACCEPTANCE` §1/§3.9/I-01…I-06 |
| P21-14 | **测试/验收与预计提交**：本 requirements 阶段为 docs-only（T1 不改产品/测试/迁移/数据库，不跑测试/构建，不 commit/push）；T7/T8 独立评审 + 用户确认（含 D1–D7）后再进入实现；实施期 L0 `check:preflight` + L1 影响 E2E（impact-map 先行、无映射 fail closed；contracts/pages/components 触发 `all` 时按确认定向清单）+ L2 build/定向单测/L1/迁移 up/down/旧库/双宽截图/独立验证/设计审计；**L3 发布单元/候选/时机待用户确认**（A+B 同一 P21 验收单元；不自动沿用 P20-33 或 FL 例外；完整 test + 完整 E2E 主/目录分别执行/记录/判定；同 SHA 同条件一次；每批默认最多 2 次；失败冻结/分类/隔离/新 SHA 完整重做；不预写通过）；预计提交 **9–11（范围 8–12，不含 merge commit）**，最终以派发合同为准；成员不自行提交；合并/推送/预览需用户明确批准。 | `P21_SPEC` §9.3/§10；`P21_ACCEPTANCE` §9/§10；`TEAM_TEST_GOVERNANCE` §27（草案） |
| P21-15 | **文档同步与历史保留**：新建 `P21_SPEC.md`、`P21_ACCEPTANCE.md`；追加本 P21 台账；更新 `IMPLEMENTATION_PLAN` P21、`PRODUCT_MASTER` P21、`P15_SPEC`（P21 修订节/指针）、`WEB_UX_SPEC` §14.19/§14.13/§14.15/§14.18 指针、`PAGE_REDESIGN_SPEC` P21 段、`P5_1_SPEC` P21 段、`LIST_DEFAULT_VIEW_SPEC` P21 段、`MASTER_DATA_SPEC` 车辆节 P21 边界注、`INBOUND_OUTBOUND_LIST_REDESIGN` 顶部 P21 指针、`TEAM_TEST_GOVERNANCE` §27 草案；P15-2/P8L-1 旧行追加「部分已废弃（待用户确认 P21 后生效；被 P21-5/P21-6/P21-7/P21-11 取代/更正）」注记、不删除历史；**用户确认 D1–D7 后由收口人将相应旧行/旧句正式标为「已废弃（被…取代/更正）」并保留原文**；不改 P18/P19/P20 历史验收/结论，不改 P20-32/33/34/35；`docs/api` 生成物待实施阶段 `npm run openapi` 再更新。 | `P21_SPEC` §12；`P21_ACCEPTANCE` §13；各规格 P21 段 |
| P21-16 | **T2/T3 对齐与冻结的技术点**：采用 `trips[]`（全部趟次）+ 摘要 helper（而非 T3 的 `shipmentTrips` 仅已确认）；列 key `containerNo`（不使用 `tripContainerNo` 列 key；行字段仍计划值）；`ListField.width` 不用屏幕 140/160；`PATCH trip` `lines` 可缺省 + 仅柜号更新合法（仅 API 契约、Web 不新增独立入口，确认弹窗为主要编辑入口）；同车号换车：未携带 `containerNo` 旧 200 unchanged、携带则 422 `TRIP_VEHICLE_UNCHANGED`（不静默丢弃）；确认弹窗可编辑本趟柜号；确认审计 `tripContainerNo`；首趟默认覆盖显式/隐式/确认自动全部创建路径（仅创建时；旧库不套计划默认）；`trip-summaries` 不扩展/不用于多趟；搜索含取消趟、EXISTS 不 JOIN；`p61Ready` 独立且先判 `p51Ready`/表存在；列合并按「显式 order 稳定排序 + 缺省前驱插入 + 重编号」**仅 inbound/outbound 启用（其他 kind 不改并回归）**；旧偏好/旧视图/旧 URL 保留；导出保持既有可见列（P8 陈旧文本仅文档对齐）；详情空柜号局部 `—` 不改共享 helper；同车号换车/`PATCH` UI 边界见 P21-4/P21-5。若 T7/T8 评审或用户确认改口径，须同步修改 `P21_SPEC`/本台账/`P21_ACCEPTANCE` 后再开发。 | `P21_SPEC` §11（T-01…T-17）、§4–§7；T2/T3 报告 `.local/evidence/p21-requirements/` |
| P21-17 | **当时状态与 D1–D7 待确认（2026-12-17 已确认，见 P21-19/P21-20）**：P21 为 **requirements/方案阶段**；未改代码/测试/迁移、未建/未应用迁移、未跑测试/构建/迁移/数据库、未 commit/push；P21 未实现/未验收/未 L3。**D1** 多趟摘要/导出是否按有效趟次（非取消）及历史回退、搜索含取消；**D2** 移除出库 owner 侧送货人；**D3** 入库 1280 几何/阈值；**D4** 保留车号表头排序、不新增柜号排序；**D5** 顶部搜索标签/提示；**D6** 维持既有可见列导出（基线行为，P8 陈旧文本仅文档对齐）+ 多趟完整文本 vs 屏幕摘要；**D7** 报表明细扩展列标签范围；D1–D7 当时待用户确认（2026-12-17 已按建议确认，见 P21-19）；T7/T8 评审不是用户确认；确认前实现成员不得改产品代码；报告 `.local/evidence/p21-requirements/spec-report.md`、`spec-revision.md`。 | `P21_SPEC` §11/§13；`P21_ACCEPTANCE` §3/§10；`IMPLEMENTATION_PLAN` P21；`PRODUCT_MASTER` P21 |
| P21-18 | **2026-12-16 T1 round 1 按 T7/T8 findings 修订（requirements；T7/T8 round-2 复评/窄复核 pass；2026-12-17 用户确认见 P21-19/P21-20；未开发）**：旧库 `p61Ready=false` 首趟不套计划默认（未传/空/null→NULL 成功，仅显式非空 409；显式/扫码/工作清单/确认四路径）；`p61Ready` 先判 `p51Ready`/表存在（未 053 不 `SHOW COLUMNS`/不 500）；**导出保持基线已有可见列**（P8 陈旧文本仅文档对齐；不改现有 `web-exports.spec.ts`）；历史全空多趟导出逐趟 `第N趟 —`（单有效趟 `—`/无有效趟回退计划）；`matchedTotals` 仅商品反查 `productCodes`+`productMode` 组合返回；详情单据信息空柜号局部渲染 `—`、共享 `snapshotText`/`detailValue`/`text.missing` 不改（`document-extra-fields-display.test.ts:63` 保留）；`mergeColumns` 归一化仅 `inbound/outbound`、其他 kind 不改并回归；同车号换车未携带 `containerNo` 旧 200 unchanged / 携带则 422 `TRIP_VEHICLE_UNCHANGED` 不静默丢弃、Web 弹窗拦截；**旧库 `p61Ready=false` 且携带非空 `containerNo` 先 409 `SCHEMA_NOT_MIGRATED`（schema 优先于同车号 422）；`null`/空才进入 422/200 分支**；`PATCH` 仅柜号为 API 契约能力、确认弹窗为当前趟主要编辑入口；键盘沿用 P20 T12-F-04 裁决②不新增专门 E2E；验收分组前缀/D 依赖逐行标注/审计 B-13/`trip-summaries` D-09/跨页 D-10/既有 E2E 漂移清单；P15-2/P8L-1 旧行标「部分已废弃（待用户确认后生效）」；D1–D7 待确认、L3 待确认；仍未改产品/测试/迁移、未跑测试/构建、未 commit/push；报告 `.local/evidence/p21-requirements/spec-revision.md`。 | `P21_SPEC` §3.2/§4.3–§4.4/§6.4/§6.6/§7.4/§9.2/§11–§13；`P21_ACCEPTANCE` §3/§6–§9/§13；`DECISION_LOG` P21-7/P21-11/P21-15；各规格 P21 段 |
| P21-19 | **用户 2026-12-17 确认 D1–D7 全部按建议（requirements 确认；实现待开始）**：①**D1**：摘要/导出以有效趟次=非取消趟为准（含当前 `loading`/`weight_pending`/`confirmed`）；`trips[]`/Popover/趟次记录保留全部趟次（含取消并按状态标示）；搜索匹配全部趟次（含取消）；无有效趟回退表头计划值；有有效趟但无柜号显示 `—`、不回退计划；061 前历史趟次 null 显示 `—`，计划值不冒充实发。②**D2**：出库移除 owner 侧重复「送货人」，只保留「收货人」。③**D3**：入库 1440/1280 排布按方案实施后实测；不修改 P15 几何阈值、不缩字号、不隐藏字段；超阈值按既有 token/间距/布局处理，确需改阈值另行批准。④**D4**：保留 `sortBy=vehicleNo`（按表头值）、不新增柜号/趟次排序。⑤**D5**：入库「单号 / 柜号」、出库「关键字」；两处提示「支持部分单号或柜号」；aria/chips 同步、参数语义不变。⑥**D6**：维持既有可见列导出（基线行为；P8「导出仍含完整字段」仅文档对齐）；多趟导出完整对应文本与屏显摘要/Popover 允许不同但记录集/数量/重量/趟次对应一致；不按趟拆行、不做导出字段多选面板。⑦**D7**：车号统一到入出库业务界面/导出 + 报表明细扩展列标签；车辆主档案与 `vehicles` 保留「车牌」。**用户确认仅解除 D1–D7 待确认状态；验收条目仍待执行，不构成验收通过或 L3 通过；实现尚未开始。** | `P21_SPEC` §11；`P21_ACCEPTANCE` §3/§10；`DECISION_LOG` P21-17/P21-18；报告 `.local/evidence/p21-requirements/confirmation-2026-12-17.md` |
| P21-20 | **L3 安排（用户 2026-12-17 明确确认并提前授权；P20-33 组合范围调整）**：P20 未执行的组级 L3 与 P21 L3 **合并**，在 **P21 最终候选 SHA（= `master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs）** 上统一执行**一次**完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。**用户已提前授权：P21 完成后直接执行该组合 L3，无需再次询问；合并/推送/预览重建仍须用户另行明确批准。** 资料与配置组/系统管理组未启动、不纳入本次组合候选；原 P20-33「P20+资料与配置组+系统管理组」组合范围按用户 2026-12-17 指示调整/延后，P20-33 旧行保留并注明范围被调整；P20 单独组级 L3 仍未执行。P20/P21 证据仍绑定各自分支；P21 改动触及 P20 已验面（共享列表列合并/筛选/导出/组件等）须对受影响面补验，不得直接沿用 P20 原证据。失败冻结/分类/隔离、新 SHA 完整重做；同 SHA 同条件只允许一次常规 L3，默认每批最多 2 次、第 3 次须队长/用户批准并登记；FL 例外须用户针对组合候选另行明确批准、按原始数字、FL 保持 OPEN；**组合 L3 通过 ≠ FL 关闭 ≠ 可合并**；L3 后不追加提交（含 docs），除非用户事先明确批准例外。 | `TEAM_TEST_GOVERNANCE` §26/§27；`P20_ACCEPTANCE`/`P20_SPEC`/`IMPLEMENTATION_PLAN` P20；`P21_SPEC` §9/§10/§13；`P21_ACCEPTANCE` §9/§10；`DECISION_LOG` P20-33（范围调整注记） |
| P21-21 | **2026-12-17 T10 最终 closeout：实现/独立验证/评审/视觉收口记录（不写 L3/验收/合并通过）**：①**实现**：A+B 已实现（迁移 061 + API/契约/OpenAPI + Web 表单/列表/预览/详情/记录/搜索/导出 + 测试）；最终 HEAD `48397fd8`、产品/测试字节 `a557b326`（47ca3862..HEAD **129 files，+5976/−636**）；迁移 **122 文件/61 组/最新 061**；计数 **40/15/23/7 不变**（routes/侧栏/权限/页面零 diff，以 diff 核对）；无新写接口/路由/权限/角色/UI 库/字体/依赖；061 仅测试临时库、未应用任何常驻/预览/开发库（常驻 preview 仍 060、无 `container_no`）。②**独立验证/评审/视觉**：T7 L2 **pass**（t34；preflight/build exit 0；Web 单测 **112/112**；API 定向 **152/152**；E2E 受影响面 **43 spec/209 tests 首跑通过**，`retries=0`、`workers=1`、0 failed/flaky；`p21-container-w2` **11/11**；`inbound-list-toolbar` **3/3**；dist **163 files/8,135,149 bytes**、index `1a39dfbd…`、聚合 `15dc8c88…`）；T9 视觉 **pass**（t27 fail → T3 t35 修复 → t37 pass；**F-01/F-02 关闭**；0 principle gap、无新增 medium+；1280/1440 入库 76/76、出库 90/90；真实 060 迁移提示/输入保留/重试/换车）；T8 各评审与**终审 pass**（t39；无 open blocker/high/medium，可交 T10 并按 P21-20 跑组合 L3）。③**残余（low/边界，不写成已关闭）**：R-01（真实 060 409 全局 `ErrorNotifications` 仍通用标题）、R-02（出库操作记录共享审计映射仍「车牌」，T8 t39 裁决按 D7 枚举范围作 low residual）、R-03（1280 紧凑阈值已 T1 补记、1281–1439 未测）、F-03（antd Modal Tab BODY 哨兵）、F-04（列表长值单元格省略，完整在 aria/Popover/导出）、T36-F-01…F-04、T29 R2-F-01（旧 052 Web 未验）、T7-T33-O1、T3/T7 low（草稿 trim 边缘、共享组件位置、无独立 PATCH 仅柜号 Web 入口、无新增专门键盘 E2E）、P20 既有 F03-05/F03-09。④**FL-05**：T7 t26 确定性诊断（非 P21 回归；P20 a11y 钩子 + helper 时序）→ T6R t31 修复 `e61a92e7` → T7 t33 整 spec 3/3 + repeat5 5/5 → T7 L2 首跑 3/3；按「首跑/重试/隔离/repeat5/证据」与修复后 repeat 通过由 T10 在 `E2E_FLAKE_LEDGER` P21 段记录关闭（历史行保留）。⑤**L3**：**未执行**；按 P21-20 在 P20+P21 组合候选（`master@73dd6d86` + P20 累计代码 + P21 实现/测试 + 全部 P20/P21 closeout docs）执行；用户 2026-12-17 已提前授权直接跑；closeout docs 入候选后由 T10 执行；失败冻结/分类/隔离/新 SHA 完整重做；同 SHA 同条件一次、默认最多 2 次、第 3 次批准；FL 例外须用户针对组合候选明确批准；**L3 数字/结论只落 `.local/p21-test-ledger.md` 与用户报告，不写通过**。⑥**未合并/未推送/未重建预览/未最终验收**；P20-32 不变；资料与配置组/系统管理组未启动；计费/C（打印/计费/费用快照/按柜收费/完整更正留痕）不做。报告 `.local/evidence/p21/t10/closeout.md`、台账 `.local/p21-test-ledger.md`；本轮 T10 只改 docs + `.local`、未跑测试/构建/L3、未 commit/push。 | `P21_SPEC` §9.4/§13；`P21_ACCEPTANCE` §3/§9/§11/§13；`E2E_FLAKE_LEDGER` P21 段；`AUDIT_FINDINGS` P21 段；`TEAM_TEST_GOVERNANCE` §27；`IMPLEMENTATION_PLAN` P21；`.local/evidence/p21/t10/closeout.md` |
| P21-22 | **2026-12-17 残余裁决与接受记录（按 T8 t39；不写已修复/已关闭）**：①**R-02（操作记录「车牌」）**：T8 t39 裁决——该显示来自共享 `apps/api/src/features/audit/changes.ts:48`（同时服务车辆主数据审计，D7 保留「车牌」）；按现有 D7 枚举范围（入出库业务界面/导出 + 报表明细扩展列标签）作 **low residual**，不阻断 T10 closeout/L3/合并候选；**不宣称 P21 业务范围“所有页面零车牌”**；如用户要求合并前解决，须另立按动作上下文（出入库动作→车号；车辆档案→车牌）修复并复验后再合并。②**R-01（全局 409 toast）**：合同验收项为确认弹窗/输入保留/无弹窗通用冲突/重试（已达标）；全局 `ErrorNotifications` 为既有 API 错误统一层，对 409 `SCHEMA_NOT_MIGRATED(061)` 仍显示通用标题；作 **low residual**，不阻断；用户可决定后续在全局通知层展示迁移原因/去重。③**R-03**：1280 紧凑策略（≤1280 >16 字符用既有 OverflowText；1440 仍 >40；≤90 不变）由 T9 t37 接受、T1 `48397fd8` 补记 `P21_SPEC` §6.6 / `P21_ACCEPTANCE` J-02；**文档项已收口**，1281–1439 未测为已记录边界（不写成已测）。④**其他 low/边界**：T36-F-01（规格/宽度边界，随 R-03 收口）、T36-F-02（F-01 自动化未断言 1440 精确 76/90、ChangeVehicleDialog 迁移无独立 E2E）、T36-F-03（`serverMessage /未应用\s*061/` 维护性，真实 060 已由 T9 t37 复验）、T36-F-04（T3 报告措辞）、T29 R2-F-01（旧 052 无 053 Web 未验；P21 目标 060/061，如纳入兼容另修）、T7-T33-O1（outbound 保存视图菜单 Esc 后焦点回触发偶发，既有 DocumentViewMenu 竞态）、F-03/F-04 —— 均记录、不阻断、不写成已关闭；不自动沿用既有 FL 例外，组合候选若仅剩需豁免项须用户针对组合候选另行明确批准（P21-20）。 | `P21_ACCEPTANCE` §11；`P21_SPEC` §13；`AUDIT_FINDINGS` P21 段；`.local/evidence/p21/t8/final-review.md` §4–§5；`.local/evidence/p21/t9/visual-recheck.md` §5 |

| P21-23 | **2026-12-17 P20+P21 组合候选 L3 R1 结果与修复定版（不写通过）**：①**R1（`d2c3340b`）未通过**：完整 `npm run test` **tests 1149 / pass 1147 / fail 2 / skipped 0，exit 1**（4097.4s）；完整 `npm run test:e2e -- --retries=0 --workers=1` **主 711 passed/6 failed（exit 1）、目录 22 passed/0 failed（exit 0）、总 exit 1**（5497.8s；flaky 0）。②**8 失败分类**：**产品 2**——E3 P21 列序（`mergeColumns` `autoAddOrders` 把未持久化 `action` 插到 `deliveryAddress` 后，新上下文右固定组 `action→status→postingState`；隔离 0/5）、E6 P20 报表历史（`useReportState` 挂载归一化 `{movement:''}` 经 `change`→`setSearch` push，`goBack` 回不到 stock-summary；隔离 0/5）；**测试 3**——U1 P20 单测 monthRange 整月语义漂移（`report-interactions.test.ts:123`，0/5）、U2 P21 impact-map 缺 `p21-container-w2.spec.ts` 显式引用（0/5）、E1+E2 P21 `header-detail-geometry.ts:43` 入库摘要 4→5 漂移（0/10）；**环境/性能 2**——FL-09 `list-ux-a-resize`（R1 全量 55ms；隔离 0/5 54ms；FL-09 保持 OPEN）、FL-20 `b6i4-resize-performance`（R1 全量 55ms；隔离 5/5 通过未复现；FL-20 保持 OPEN）。③**修复提交 `36f7483b`**（`d2c3340b` 之上；10 files +289/−52）：T6R 列顺序（仅缺省 order 的 `containerNo` 按默认前驱插入并重编号 active 列；其他缺省列保持 legacy；已有 `containerNo.order` 原样 legacy；`column-config.ts` + `list-column-autoadd` 单测扩展）；T5 报表归一化 replace（`report-params.ts` `normalizedReportWriteTarget` + `use-report-state.ts` `setSearch(...,{replace:true})` + `reports-p20` 单测）；T2 月范围单测（`report-interactions.test.ts` 期望改 `2026-01-01`）；T3 `header-detail-geometry.ts` 入库 4→5 + `impact-map` 显式加入 p21 spec；T1 `P21_SPEC`/`P21_ACCEPTANCE` 列序口径同步（t50）。**T8 评审 t42/t43/t44/t45 pass**（各 3–4 条 low；无 blocker/high/medium）；**T7 t51 定向复验 pass**（`36f7483b`；preflight/build exit 0；dist 163 files/8,138,033 bytes/index `1a39dfbd…`/聚合 `97de5ad5…`；API `report-interactions` 5/5、Web 116/116、map 14/14；定向 E2E 19 spec/117 tests 中 17 spec/113 tests 通过（核心 60/60 + 回归 53/53）；E3/E6/U1/U2/E1+E2 五项**定向关闭**）。④**FL**：FL-09 保持 OPEN（R1 55/54ms；T7 首跑 0/2、repeat5 2/10、52–62ms）；FL-20 保持 OPEN（R1 55ms；T7 12/12 未复现）；FL-05 保持关闭；**FL 例外不自动沿用，须用户针对本组合候选明确批准**（按原始数字、FL 保持 OPEN）。⑤**L3 R2 待执行**：在含本 closeout docs 的新候选 SHA 上执行一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、清端口/`maozhi_test_*`）；用户 2026-12-17 已提前授权直接跑；同 SHA 不重跑；失败冻结/分类/新 SHA 完整重做；**L3 通过 ≠ FL 关闭 ≠ 可合并**。⑥未合并/未推送/未预览/061 未应用；**本决定不写通过**。 | `P21_ACCEPTANCE` §9/§11/§13；`E2E_FLAKE_LEDGER` P21 L3 R1 段；`AUDIT_FINDINGS` P21 段；`TEAM_TEST_GOVERNANCE` §26/§27；`.local/evidence/p21/t10/l3-result.md`、`.local/evidence/p21/t10/l3-r1-closeout.md`、`.local/evidence/p21/t7/r1fix-verify.md`、`.local/evidence/p21/t8/review-t42…t45.md` |
| P21-24 | **2026-12-17 用户批准合并与预览应用（生效）**：用户批准候选 `8a6fbf65` 以 `--no-ff` 合并 master 并 push、重建本机常驻预览并应用迁移 061。结果：merge commit `1c05015c` 已 push origin/master（master=origin/master=`1c05015c`，工作区干净）；常驻预览在 master `1c05015c` 重建（branch master、dirty=false、4311/5174、health/web 200），库 `maozhi_preview_ee33f6c8441a55c0` 已应用 061（schema_migrations applied；`outbound_trips.container_no` VARCHAR(64) NULL；8 条 trips 全 NULL 未回填）；登录账号 owner（克隆带入，密码不回显）；L3 R2 通过（`8a6fbf65`：完整 `npm run test` 1149/1149、完整 `npm run test:e2e -- --retries=0 --workers=1` 主 717/717 + 目录 22/22、exit 0、无重试/无 flaky）；FL-05 保持关闭、FL-09/FL-20 保持 OPEN（未使用例外、未关闭）；L3 通过≠FL 关闭≠可合并已由本次用户明确批准合并；合并后仅 docs closeout（不改产品/测试/迁移）；P20/P21 用户验收仍待定；资料与配置组/系统管理组未启动、计费不做。 | `P21_ACCEPTANCE`/`P20_ACCEPTANCE` 顶部合并状态、`IMPLEMENTATION_PLAN` P20/P21、`PRODUCT_MASTER`、`AUDIT_FINDINGS`、`TEAM_TEST_GOVERNANCE` §27、`.local/p21-test-ledger.md` |
规则：①本 P21 段落只登记 P21 规格/方案口径，不替代实现、验证、独立评审、视觉复评与用户验收；②用户 2026-12-16 确认业务口径（含 B 选择），2026-12-17 确认 D1–D7 全部按建议并提前授权 P20+P21 组合 L3（P21-19/P21-20）；D1–D7 已确认、实现/独立验证/评审/视觉完成；**L3 R1 已执行未通过（P21-23）、修复 `36f7483b`；L3 R2 通过（`8a6fbf65`，P21-24）；已合并 master `1c05015c` 并 push、预览重建且 061 已应用（P21-24）；尚未最终验收**；③A+B 属同一 P21 发布/验收单元；C（打印/计费/费用快照/完整更正留痕）与计费预留不做；④本台账 P21 当前为 docs + `.local` 交付；L0/L1/L2/独立验证/评审/视觉与 L3 R1 均已执行并记录（R1 未通过）；未写验收/L3/合并通过结论；⑤P21 起点为 P20 冻结 `47ca3862`；不修改 P20/P18/P19 历史结论与验收；P20-33 原组合范围按 P21-20/用户 2026-12-17 调整为 P20+P21 组合候选（P20-33 旧行保留并注明）；P21 不自动沿用既有 FL 例外；组合 L3 用户已提前授权，合并/推送/预览重建仍需用户另行明确批准；⑥旧行只增不删：P15-2/P8L-1 已追加「部分已废弃（自 2026-12-17 用户确认 P21 起生效；被 P21 取代/更正）」注记，保留历史；引用 P20-32/33/34/35 但不改其历史；⑦任何新决定/口径变更须同步更新 `P21_SPEC`、`P21_ACCEPTANCE` 与本台账；超出范围（新路由/表/列/权限/角色/UI 库/计费/报表口径/端侧等）立即停止报告队长/用户；⑧合并/推送/预览重建均需用户明确批准；P21 未验收；⑨P21-18 记录 2026-12-16 T1 round 1 按 T7/T8 findings 的修订；P21-19/P21-20 记录 2026-12-17 用户确认与组合 L3 安排；P21-21/P21-22 记录 2026-12-17 T10 closeout（实现/独立验证/评审/视觉完成、残余裁决）；P21-23 记录 L3 R1 未通过与修复定版（R2 待新候选）；round 2 收口见下。

**P21 round 2 收口记录（2026-12-16，docs-only）**：T8 R2-F-01（P21-18 脱离表/孤立 `+`）已关闭；T7R2-F01…F04 已处理；T7 round-1 findings 关闭（`review-t7-r2.md` round-2 复评 **pass**）；T8 round-1 findings 关闭（`review-t8-r2.md` 仅格式 residue；修复后 `review-t8-r3.md` 窄复核 **pass**）；报告 `.local/evidence/p21-requirements/spec-revision-r2.md`。**以上均为 requirements 文档评审（pass），不代表用户确认、实现完成或验收/L3 通过；D1–D7 与 L3 仍待用户确认；未改产品/测试/迁移、未跑测试/构建、未 commit/push；计费不做/C 后续/两组未启动不变；未开发。**（历史记录；2026-12-17 用户已确认 D1–D7 与 P20+P21 组合 L3，见 P21-19/P21-20。）

**2026-12-17 用户确认（P21-19/P21-20）**：D1–D7 全部按建议；P20 未执行的组级 L3 与 P21 L3 在 P21 最终候选 SHA 合并执行，用户提前授权 P21 完成后直接执行、无需再次询问；资料与配置组/系统管理组未启动、不纳入本次组合候选；合并/推送/预览重建仍需用户另行明确批准。**（历史记录；当时实现待开始、验收未执行。）**

**P21 最终 closeout 记录（2026-12-17，T10，docs-only）**：实现/独立验证/评审/视觉完成——T7 L2 pass（t34）、T9 视觉 pass（t27→t35→t37；F-01/F-02 关闭）、T8 终审 pass（t39，各评审 pass）；验收矩阵 78 行按证据更新（已执行·通过/部分）；残余 R-01/R-02/R-03/F-03/F-04 及 T36/T29/T7-T33-O1/T3/T7 low 记录为 low/边界；FL-05 关闭（t31 修复 `e61a92e7` + T7 t33/L2 证据，五列齐备）；**L3 未执行（待 P20+P21 组合候选，P21-20；用户已提前授权直接跑）**；未合并/未推送/未重建预览/未最终验收；061 未应用任何常驻/预览/开发库；P20-32 不变、两组未启动、计费不做。详细见 P21-21/P21-22、`.local/evidence/p21/t10/closeout.md`、`.local/p21-test-ledger.md`；本轮仅改 docs 与 `.local`、未跑测试/构建/L3、未 commit/push。**不写实现验收/L3/合并通过。**

**P21 L3 R1 记录（2026-12-17，T10，docs-only；不写 R2/L3 通过）**：在 P20+P21 组合候选 `codex/p20-p21-candidate` / `d2c3340b` 上执行 L3 R1——完整 `npm run test` **1147 pass / 2 fail（tests 1149，exit 1）**、完整 `npm run test:e2e -- --retries=0 --workers=1` **主 711 pass/6 fail（exit 1）+ 目录 22/22 pass（exit 0）、总 exit 1**；8 失败按 P21-23 分类（产品 2 / 测试 3 / 环境·性能 2）；修复提交 `36f7483b`（T6R/T5/T2/T3/T1；T8 t42–t45 pass、T7 t51 定向 pass、五项定向关闭）；FL-09（隔离 2/10）与 FL-20（隔离 12/12 未复现）保持 OPEN、例外须用户针对组合候选明确批准；**完整 L3 R2 待 closeout docs 入新候选后执行**；未合并/未推送/未预览/061 未应用。证据 `.local/evidence/p21-l3/r1/`、`.local/evidence/p21/t10/l3-result.md`、`.local/evidence/p21/t10/l3-r1-closeout.md`、`.local/evidence/p21/t7/r1fix-verify.md`、`.local/p21-test-ledger.md`。

## P18 / P19 二次专项整改（P20，Wave 0 只读规格定稿 2026-12-15；修订 r4（用户 2026-12-16 回写：V08 A、S02/S07/N10、旧参、密度、复评状态；r3 R05 口径纠正 + L0/build 回填；r2 关闭 T7/T8/T9 findings）；**未实施/未验收**；docs-only）

依据 `.local/evidence/p18-p19-audit-73dd6d86/PHASE1_REPORT.md`（2026-12-15 第一阶段只读审查）及 S01–S10/R01–R10/N01–N17/V01–V13 清单，并按 T7/T8/T9 findings 与队长补充完成 r2、按 T9 最终修订完成 r3、按用户 2026-12-16 指示完成 r4 回写（V08 A、S02/S07/N10、旧参、密度、复评状态）。基线 **`master 73dd6d86`**（`merge: P19 merge closeout docs`）；工作分支 **`codex/p20-p18p19-rectification`**；迁移 **120 文件/最新 060**；页面计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**。施工合同 [P20_SPEC.md](P20_SPEC.md)，验收方案 [P20_ACCEPTANCE.md](P20_ACCEPTANCE.md)，批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P20。**T1 仅改 docs 与新增 `.local/p20-wave0-handoff.md`；未写产品/测试/迁移/数据库，未 commit/push；Wave 0 纯文档批 L0/build 已由队长补跑成功（`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`），L1/L2/L3 未运行；T7/T8/T9 已对 Wave 0 r3 完成复评 pass（报告路径 `.local/evidence/p20-wave0/review-T7.md`、`review-T8.md`、`review-T9.md`）；P20 未实施、未验收；r4 是用户回写，不写成实现/视觉/L3 通过。** P18/P19 历史结论与验收记录保留不改。

| # | 决定 | 规格/落点 |
|---|---|---|
| P20-1 | **范围与不变量**：P20 为 P18/P19 合并后的二次专项整改，修复 S01–S10、R01–R10、N01–N17、V01–V13 及同类问题；P20 是对已合并批次的整改，**不追认/不改写 P18/P19 验收结论**；不改库存/单据/盘点/对账写链、确认口径、事务、幂等、审计口径；不改库存身份/桶键/`stock_aggregate`/`stock_buckets`/`stock_journal`/`StockBalance`；保持 40/15/23/7、迁移 120/最新 060；不新增写入口；旧 URL/旧能力/旧测试与旧断言保留（**旧参兼容仅 R06 汇总：明细原有 `movement`/`movements`/`types` 筛选继续有效、旧流水 URL 按 R05、仅汇总页 R06 提示并移除；不得将「API 兼容接收但不使用方向/类型」泛化到明细/流水**）；**不得缩小字号（不低于整改前基线与设计 token），允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言；字号调整例外须用户批准并登记**；只读查询/契约增量先改规格/契约/OpenAPI 并测试；隔离合成数据规则见 P20-7。 | `P20_SPEC` §1/§4；`P20_ACCEPTANCE` §7；`IMPLEMENTATION_PLAN` P20；`P18_SPEC` §11；`P19_SPEC` §10 |
| P20-2 | **R06 收发存汇总方向/类型筛选**：删除收发存汇总无服务端支持的方向/类型筛选（`movement`/`movements`/`types` 非默认条件；**不涉及排序参数 `direction=asc\|desc`**），清理 `更多筛选` 空候选/原始库值与从汇总发出的相关分析/下钻链接；旧 URL 携带这些条件时页面以明确中文提示「收发存汇总不支持按方向/类型筛选，已忽略该条件」，不作为生效筛选/回显/请求参数并规范化 URL（去除这些参数），刷新/分享/返回不误导；**旧 API 契约兼容接收但不使用仅限汇总，并注明；不得泛化到明细/流水（明细原有筛选继续有效、旧流水 URL 按 R05）**；不得静默按这些条件过滤或让旧链接无提示。 | `P20_SPEC` §2.2/§2.5；`REPORTS_PAGE_SPEC` §0.12；`P18_SPEC` §11；`DECISION_LOG` P20-10 |
| P20-3 | **R05 明细保留撤销、流水不新增撤销（Wave 0 已只读核实并冻结；r3 口径纠正）**：**出入库明细保留「撤销(reversal)」类型筛选、自身查询与 `types=reversal` 旧 URL**（明细自身可准确表达撤销，不得为方便删除明细能力）；**库存流水不新增撤销筛选**——只读代码/样本核实：新建交易 `operation_type` 有 `inbound.reverse`/`outbound.reverse`，但流水 `family` 将撤销并入入库/出库；历史行（`source_id`/`source_business_type`，`operation_id`/`operation_type` 为空）在 `.local/prod-sample/stock_journal.csv`（828 行：inbound 182/import 60/outbound 539/check 47）仅这些业务类型、`source_row_json` 只有前后量、无撤销标记，无法准确区分全部撤销。**明细→库存流水**：当 `types` 仅含 `reversal` 时隐藏/禁用「查看库存流水」链接并说明「库存流水暂不支持按撤销筛选」；当 `types` 同时含其他类型时从目标链接去掉 `reversal`、保留其他类型并明确提示范围变化（如「库存流水不支持按撤销筛选，已按其余类型查看」）；**旧流水 URL `types=reversal` 一律不发送、明确提示并规范化、不产生 422**；不新增流水 `reversal` 值域、不改 `family`/KPI/对账口径；**保留 `correction` 更正类型筛选/相关链接/筛选回显/返回行正向回归（T7 F-01）**，明细自身 `reversal` 与 `correction` 查询均须正向回归。 | `P20_SPEC` §2.2/§2.5/§7/§8.1；`REPORTS_PAGE_SPEC` §0.12；`P18_SPEC` §11；`P20_ACCEPTANCE` §3.2/§3.3/§5 |
| P20-4 | **V08 保存视图工具条（历史方案阶段；已被 P20-21 取代）**：保持 P18 已接受的设计偏差（P18-15：保存视图整行工具条保留）；当时仅提交保留全部 P10 功能的方案（保存/重命名/设为默认/删除/默认视图、key/schema 与既有行为不变；方案见 `P20_SPEC` §2.6，历史方案 A/B/C）；当时未实施；不得用压缩为由删除 P10 能力或改动 key/schema。**用户 2026-12-16 已确认方案 A（见 P20-21）；本行保留为历史，实施范围/状态以 P20-21 与 `P20_SPEC` §2.6 为准；未实施前不写成完成/验过。** | `P20_SPEC` §1.4/§2.6/§10；`P20_ACCEPTANCE` §3.4/§8；`P18_SPEC` §11；`P18_ACCEPTANCE` §9（历史保留，不改写）；P20-21 |
| P20-5 | **V09 包吨主次/单位/精度/对齐/列顺序**：查询页保留**包数/重量（吨）分列**并统一「包数→重量（吨）」列顺序、表头单位明确（包/吨）、包数整数、吨四位小数、数值右对齐；页面/列设置/导出/合计同口径；详情页与 KPI 统一**吨主包副**（先吨后包、单位明确，计划缺口说明包吨）；**登记后再实施**（本行即登记；实施前复核列设置/保存视图 key/schema 与旧能力兼容，不改数值/精度）。 | `P20_SPEC` §2.4/§2.5；`P19_SPEC` §10；`STOCK_PAGE_SPEC` P20 段；`STOCK_GROUP_V2_SPEC` §11；`P20_ACCEPTANCE` §3.4 |
| P20-6 | **N06 流水默认范围**：记为「**保留既有规则，补验收覆盖**」，**不作待修缺陷**；保留未选货主时默认按启用货主过滤、停用货主历史需显式选择查看的既有规则，不改默认过滤/业务含义；P20 补验收覆盖（默认范围、显式选择停用货主、详情/URL 恢复与相关跳转），验收记录写明规则与覆盖范围；不新增未经确认的提示/设置功能。 | `P20_SPEC` §2.3/§2.5；`P19_SPEC` §10；`STOCK_PAGE_SPEC` P20 段；`P20_ACCEPTANCE` §3.3/§8 |
| P20-7 | **隔离合成数据**：仅用于一次性隔离测试库（`maozhi_test_*`/独立临时库）或独立创建的一次性视觉验收库（`maozhi_p20_*`）；**不写开发样本库 `maozhi_dev_sample`、常驻预览库 `maozhi_preview_*` 或生产**；不复制有效会话/密码散列；独立端口/独立服务，验收后停止并清理临时库/进程；数据脚本、快照、截图、日志只放 `.local/evidence/p20-*/`（不进 Git）；至少覆盖多批/多等级/逐桶同 cell、跨仓一缺一余、>200 行/条件桶、多货主同仓同商品、撤销/更正历史、停用货主历史、盘点差异 ≥7 行等场景；不把合成数据写成产品默认/演示数据。 | `P20_SPEC` §8；`P20_ACCEPTANCE` §6；`TEAM_TEST_GOVERNANCE` §25 |
| P20-8 | **P20 组级 L3、FL 例外与结果登记**：P20 在最终候选 SHA（累计代码 + closeout docs）上执行**自己的**完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定，`retries=0`、`workers=1`、独立临时库）；**P19 FL-09 例外不自动延续**；P20 若仅剩既有 FL 等需豁免项，须用户**针对 P20 重新明确批准**、记录原始数字且不写全绿、FL 保持 OPEN；默认最多 2 次 L3、第 3 次须队长/用户批准并登记原因；同 SHA 不得反复全量碰绿；失败冻结/分类/隔离/新 SHA 完整重做；L3 通过 ≠ FL 关闭 ≠ 可合并；合并/推送/预览需用户明确批准；**候选 SHA 内 closeout docs 先写实现/独立评审/视觉结果并标 L3 未执行；L3 数字/结论只落 `.local/p20-test-ledger.md` 与用户报告，默认不回写仓库；L3 后默认不追加任何提交（含 docs）；如确需 L3 后 docs-only 回写须用户事先明确批准并登记例外（不默认，不改代码/测试/迁移，旧 L3 结果仍绑定原代码树）**。 | `P20_SPEC` §7/§10；`P20_ACCEPTANCE` §2/§5/§8；`TEAM_TEST_GOVERNANCE` §25 |
| P20-9 | **不新增路由/角色/权限/迁移/UI 库**：保持 40/15/23/7；不新增/删除 Web 路由（含隐藏）、侧栏项、权限点、角色、组织或审批；不新增迁移（保持 120 文件/最新 060，不改迁移文件）；不引入新 UI 库/字体/图表库/服务端出图依赖/新依赖；不新增写接口/写链；只读查询参数/契约增量须先改规格/契约/OpenAPI 并测试；若实现确需上述变更立即停下报告队长。 | `P20_SPEC` §1.4/§4；`P20_ACCEPTANCE` §7；`IMPLEMENTATION_PLAN` P20 |
| P20-10 | **报表 R 项与导航/单位/原因/术语口径**：R01 点击月份直接进入该月不与表格本期求交；R02 方向 KPI/行链互斥参数清理并回显生效值；R03/R04 相关分析按目标 schema 白名单并清理不支持参数；**R05 按 P20-3 新口径（明细保留撤销查询/旧 URL；流水不新增撤销筛选；明细→流水仅 reversal 隐藏/禁用链接+说明、混合类型去 reversal+范围提示；旧流水 URL 规范化；保留 correction 正向回归）**；R07 周转趋势区分 no-data/insufficient-points/unverifiable 并显示具体原因；R08 入库/出库 KPI 显示单/包/吨且 null 不补 0；R09 库龄首屏紧凑原因入口+完整列表；R10 统一「规格」术语（字段标签/列设置/导出/测试）并明确名称列与独立规格列是否重复；N04/N11–N16 参数白名单、**盘点差异分离表头排序（`sortBy`+`sortDirection`）与差异方向（`direction=all\|surplus\|shortage`）**、单位/精度、category/facet count/错误文案统一；**N04 链接规则按 P20-3（明细仅 reversal 隐藏/禁用明细→流水链接+说明；混合类型去 reversal 保留其他类型+范围提示）**；**N13 按 P20-20 冻结：支持 `asOf` 的目标保留并白名单、不支持目标隐藏/禁用并说明、不静默回当前快照**；N17 可访问名/键盘/焦点与 V12 联动；**R01/R02 是 Web 归 T5，R03–R06 后端/契约归 T4**。 | `REPORTS_PAGE_SPEC` §0.12；`P18_SPEC` §11；`P20_SPEC` §2.2/§2.3；`P20_ACCEPTANCE` §3.2/§3.3 |
| P20-11 | **库存 S/N/V 其余口径**：**S01/S09 选择与客户图必须保留完整精确底层身份（batch/grade/pieceWeight/layer）并跨模式去重，不以「产品明确整款确认」作为默认实现分支；如保留整款入口须单列待用户确认、不进入默认验收**；**S02：任一仓×品格存在计划缺口时禁止生成“可发”客户图（拦截，不得仅标“N 仓有缺口”替代拦截）；内部核对可展示净额但须明确缺口**；**S07/N10 服从 S01：只看已选/客户图保留完整精确身份与原 split，不聚合、不混入未选批次/等级/桶/层**；S03 未知待发/可发显式 unknown、并排任一未知即未知；S04 重核按 total 循环取全量；S05/S06/S08/S10 保持失效阻断、文本快照、只读视图写入口隐藏、详情→流水 owner/warehouse/product 精确保留；N01 库龄聚合含 owner；N02 按 layer 计算；N03 消除 key 碰撞；**N07/N08 按 P20-18/P20-19 冻结**；N05/N09/N12/N17 的 contract/验收按 P20_SPEC；V01–V13 视觉整改（V08/V09/N06 另见专项）；V01 三款并排、V02 汇总 1280、V03 查询筛选、V04 截止 KPI、V05 概览、V06 盘点/循环详情、V07 ≥7 行容量、V10 组件矩阵、V11 只看已选、V12 键盘/焦点/可访问性、V13 1280 可辨；**不缩字号；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言**；未明确处先改规格再实现，发现同类问题按 P20_SPEC §2.5 报告。 | `P20_SPEC` §2.1/§2.3/§2.4/§2.5；`P19_SPEC` §10；`STOCK_PAGE_SPEC` P20 段；`STOCK_GROUP_V2_SPEC` §11；`P20_ACCEPTANCE` §3；P20-23 |
| P20-12 | **波次、分工与 reasoning effort**：Wave 0 T1 docs（+ 队长 L0/build 补跑成功记录；T7/T8/T9 已对 Wave 0 r3 复评 pass；r4 用户回写）→ Wave 1 T2（库存后端）/T4（**仅 R03–R06、N04/N11/N13–N16 后端/相关分析/流水/契约**；R05 契约/related 白名单）并行 → Wave 2 T3（库存 Web）/T5（**报表 Web，含 R01/R02；R05 明细撤销保留/明细→流水链接规则/旧流水 URL 规范化；V08 方案 A 行为/默认视图回归**）并行 + T6 独立页/预研 → Wave 3 T6 视觉/公共组件（**V08 方案 A 仅六张报表实施**） → Wave 4 T7/T8/T9 独立验证/评审/设计复评 → Wave 5 T10 验收/台账/最终 L3/收口；T1–T9 = `high`，T10 = `low`；全部显式档位、不继承队长、不设 `max`；T7/T8/T9 不参与实现；共享文件按 Wave 2/3 串行交接；成员不自行提交；队长派发合同前不进入 Wave 1；**V08 已确认方案 A（P20-21，仅六张报表、待 Wave 3 实施）；不得把 Web 任务写入 T4 后端合同**。 | `P20_SPEC` §5/§6；`P20_ACCEPTANCE` §9；`IMPLEMENTATION_PLAN` P20 |
| P20-13 | **测试计划 L0/L1/L2/L3**：子批只做 `check:preflight` + `build` + 定向 API/单测 + 受影响 E2E（L1；contracts/pages/components 映射 `all` 时用合同定向、**实测存在且已映射**的 spec 集并记录）；不跑完整 test/E2E；组级 L3 只在最终候选 SHA 执行一次完整 test + 完整 E2E（主/目录分别）；`impact-map` 无映射 fail closed；旧断言先证失效再同步；不删断言/不放宽/不加 retries/sleep/fixme；测试改动同等评审/登记；数字/证据只落 `.local/`；**Wave 0 纯文档批：T1 未运行；队长已在 r2 后补跑 `check:preflight`/`build` 成功（`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`）；L1/L2/L3 未运行；build 成功不等于功能/视觉/L3 验收**。 | `P20_SPEC` §7；`P20_ACCEPTANCE` §5；`TEAM_TEST_GOVERNANCE` §25 |
| P20-14 | **19 页同数据三方证据**：**原型分组来源**——库存 11 页用 2026-12-13 最终 HTML（`.local/evidence/stock-review/2026-12-13/final/index.html`），报表/对账单 8 页用 P18 B 原型（`.local/evidence/reports-review/2026-12-14/prototype/index.html`）；**整改前（`master@73dd6d86`）与整改后（P20 候选 SHA）必须同库/同数据快照/同场景/同视口/同固定采集条件（浏览器+版本、zoom=100%、DPR=1、浅色、zh-CN、侧栏、字体加载、scrollY=0、1440×960/1280×800）**；原型同数据为 best-effort、逐页记录是/否+原因，不能同数据时仅作设计参考、以整改前/后同数据为绑定证据，不取消/降级视觉复评；**历史静态原型截图/旧拼图不得直接当三方证据**；19 页含必测状态/交互/抽屉/弹窗证据槽（隐藏详情、流水抽屉、客户图/并排、保存视图、危险确认）、首屏行数门槛/不缩字号（允许合理收拢行高/间距并记录前后对比）、五类标记/严重度/可访问性清单、T9 报告 `.local/p20-visual-audit.md`；**V08 方案 A（P20-21，仅六张报表）待 Wave 3 实施后纳入受影响六张报表页三方证据**；截图/量测不替代 API/单测/E2E；证据只落 `.local/evidence/p20-*/`（不进 Git）。 | `P20_SPEC` §2.7/§2.8/§8；`P20_ACCEPTANCE` §4/§6；`TEAM_TEST_GOVERNANCE` §25；`TEAM_TEST_GOVERNANCE` §18 |
| P20-15 | **预计提交数**：**14 个提交（范围 13–16，不含 merge commit）**——T1 docs 1；T2 库存后端/契约+测试 2；T3 库存 Web+测试 2；T4 报表/流水**后端/契约**（R03–R06 等）+测试 2；T5 报表 Web（R01/R02 等）+测试 2；T6 视觉/公共组件 2；修复/评审发现 1；T10 验收/台账/closeout docs 2（含 `AUDIT_FINDINGS` P20、`E2E_FLAKE_LEDGER` P20；候选内先写实现/独立评审/视觉结果并标 L3 未执行；L3 数字/结论只落 `.local/p20-test-ledger.md` 与用户报告，不默认回写）；由队长协调、成员不自行提交；合并提交与合并/推送/预览重建需用户明确批准，不计入上表；L3 后默认不追加提交（含 docs）。 | `P20_SPEC` §9；`IMPLEMENTATION_PLAN` P20；`P20_ACCEPTANCE` §9 |
| P20-16 | **规格同步与历史保留**：新建 `P20_SPEC`、`P20_ACCEPTANCE`；追加本 P20 台账；更新 `IMPLEMENTATION_PLAN` P20、`PRODUCT_MASTER` P20 状态/下一步入口、`REPORTS_PAGE_SPEC` §0.12、`P18_SPEC` §11、`P19_SPEC` §10、`STOCK_PAGE_SPEC`/`STOCK_GROUP_V2_SPEC` P20 段、`TEAM_TEST_GOVERNANCE` §25（必要）；**不修改 `P18_ACCEPTANCE`/`P19_ACCEPTANCE` 等历史验收记录**；不删旧行/旧条款，保留「已废弃/被取代」标注；P20 未明确修订的 P17/P18/P19 规则继续有效。 | `P20_SPEC` §3/§11；`P20_ACCEPTANCE` §1/§10；各规格 P20 段 |
| P20-17 | **Wave 0 状态、用户确认与停止报告**：本 P20 段为 **Wave 0 只读规格（docs-only，r4 已按用户 2026-12-16 回写：V08 A、S02/S07/N10、旧参、密度、复评状态；r3 已做 R05 口径纠正 + L0/build 回填；r2 已按 T7/T8/T9 findings 修订）**；P20 **未实施/未视觉复检/未 L3/未验收**；**Wave 0 纯文档批 L0/build 已由队长在 r2 后补跑成功（`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`），L1/L2/L3 未运行**；**T7/T8/T9 已对 Wave 0 r3 完成复评 pass（`.local/evidence/p20-wave0/review-T7.md`、`review-T8.md`、`review-T9.md`，由审阅人写入）；r4 为用户回写，不表示实现/视觉/L3/验收通过**；本文件/规格/验收方案不构成实现或通过结论；Wave 0 范围与 V08 方案 A 已按用户确认/记录（V08 仅六张报表、待 Wave 3 实施；用户确认前实现成员不改产品代码）；**R05 新口径：明细保留撤销/旧 URL、流水不新增撤销筛选、明细→流水链接按规则禁用/去 reversal+范围提示、旧流水 URL 规范化、保留 correction 正向回归；S02 客户图拦截；S07/N10 服从 S01 完整精确身份；N07/N08/N13 已冻结；S01 精确身份为默认，整款入口单列待用户确认**；同类问题按 `P20_SPEC` §2.5 报告 T1/队长，不静默扩范围；需新增路由/权限/角色/迁移/UI 库/写接口或规则冲突无法裁定时立即停止报告；不得自动 merge/push/重建预览；合并/推送/预览/生产/设备/现场验收均需另行批准与记录。 | `P20_SPEC` §1.4/§10；`P20_ACCEPTANCE` §1/§8；`IMPLEMENTATION_PLAN` P20 |
| P20-18 | **N07 cells 三态冻结（Wave 0）**：`invalid`（格式/长度/未知码/超限）→ 422 `STOCK_CELLS_INVALID`，无部分行/不清空；`outOfScope`（格式合法且身份存在，但被当前有效筛选或读权限排除）→ 200 `selection.outOfScope`（仅内部键，不返回行/不展示），不得计为 missing/零库存/失效；`missing`（合法且有权但当前库存数据集不存在）→ 200 `selection.missing`；零库存身份为 matched 且数量 0；`selection` 含 `requested/matched/missing/outOfScope/zeroStockCount`；UI 分示「筛选外/不可见」与「无当前库存/已失效」并需显式处理、不静默删除；先改契约/OpenAPI；验收按分支：invalid→422、outOfScope→列表且不误判、missing→列表且不误判、零库存→matched 0。**P20-24 补充**：对象 cells 严格校验额外未知键、类型/件重上限、跨字段矛盾（如 `inventoryLayer='aggregate'` 同时带 batch/grade/pieceWeight）→ 422 `STOCK_CELLS_INVALID`，不得落 missing。 | `P20_SPEC` §2.3/§2.5；`P19_SPEC` §10；`STOCK_PAGE_SPEC` P20 段；`STOCK_GROUP_V2_SPEC` §11；`P20_ACCEPTANCE` §3.3；P20-24 |
| P20-19 | **N08 as-of cellsMeta 冻结（Wave 0；P20-24 澄清）**：`cellsMeta {requested,matched,absentCells,noBalanceCells,outOfScopeCells}`；`invalid`（格式/长度/未知码/未知额外键/未知或不可库存主数据/扩展维度）→ 422 `STOCK_AS_OF_CELLS_INVALID`，无部分行；`outOfScopeCells` = 合法且库存身份存在、有基础行/余额但被当前筛选/权限/层/日期范围/关账排除（含 cells+search/negativeOnly/数量范围），有余额也不得进 `noBalanceCells`；`noBalanceCells` = 合法且库存身份存在但日期范围内无余额；`absentCells` = 合法库存主数据身份但当前库存数据集不存在（无聚合/桶库存行）；as-of cells 仅 `owner+warehouse+product` 精确组合，不接受 layer/batch/grade/pieceWeight 扩展维度；UI 分别提示，不得用同一标签/空态冒充；先改契约/OpenAPI；验收按分支：未知/不可库存主数据或扩展维度→422、合法主数据但库存身份不存在→absent、有基础余额但被筛选排除→outOfScope、无余额→noBalance。 | `P20_SPEC` §2.3/§2.5；`P19_SPEC` §10；`STOCK_PAGE_SPEC` P20 段；`STOCK_GROUP_V2_SPEC` §11；`P20_ACCEPTANCE` §3.3；P20-24 |
| P20-20 | **N13 asOf 跨页冻结（Wave 0）**：目标 schema 支持 `asOf` 的报表间链接/下钻保留 `asOf` 并加入 `reportLink/reportDrilldown/reportFilters` 白名单，以目标 schema 契约测试校验；目标不接受 `asOf` 的固定快照下钻/跳转入口（如库存查询、入库/出库详情等）隐藏或禁用并明确说明，不得静默回当前快照，须由用户显式清除 `asOf`/切换当前快照后再操作；清除 `asOf` 后恢复普通链接；旧 URL 不回归；验收按分支：支持目标保留且返回同快照、不支持目标不生成静默跳转且有说明、清除 asOf 恢复普通链接、生成参数均可被目标 schema 解析。 | `P20_SPEC` §2.3/§2.5；`REPORTS_PAGE_SPEC` §0.12；`P18_SPEC` §11；`P20_ACCEPTANCE` §3.3 |
| P20-21 | **V08 用户确认方案 A（2026-12-16）**：用户选择 A——仅在**六张报表**（`/reports/details`、`/reports/stock-summary`、`/reports/stock-ledger`、`/reports/aging`、`/reports/turnover`、`/reports/count-variance`）的视图工具条实施紧凑「视图 ▾」方案；**严格限六张报表，不扩展到其他列表；`/statements` 不新增保存视图入口（P10-2）**；保留全部 P10 功能、当前视图及默认视图可见状态、键盘、默认视图优先级、key/结构/`WEB_LIST_VIEW_SCHEMA_VERSION`；不缩字号、不隐藏必要字段/功能、不降低断言；**方案已确认、待 Wave 3 实施**；P18-15/P18_ACCEPTANCE A-01 已接受偏差保留为历史，**仅六张报表现有偏差在实现后由 P20 方案 A 取代**，历史验收不改写；P20-4 为历史方案阶段；未实施前写成「方案已确认 A（待实施）」，不写成完成/验收通过。 | `P20_SPEC` §1.4/§2.6/§5/§10；`P20_ACCEPTANCE` V08/§4.2/§8；`REPORTS_PAGE_SPEC` §0.12；`P18_SPEC` §11；`P18_ACCEPTANCE` §9（历史不改写） |
| P20-22 | **Wave 0 r3 复评 pass（T7/T8/T9）**：T7/T8/T9 已对 **Wave 0 r3** 完成复评 **pass**（报告由审阅人写入 `.local/evidence/p20-wave0/review-T7.md`、`review-T8.md`、`review-T9.md`；**报告仅覆盖 r3，不含 r4 重新审查**）；该 pass 仅针对 Wave 0 r3 的规格/验收/台账，**不表示 P20 实现/视觉/L3/验收通过**；r4 为用户 2026-12-16 回写（V08 A、S02/S07/N10、旧参、密度、复评状态），P20 仍未实施/未验收；历史 r2/r3 变更记录保留为历史。 | `P20_SPEC` §10/§11；`P20_ACCEPTANCE` §1/§10；`IMPLEMENTATION_PLAN` P20；`PRODUCT_MASTER` P20；`TEAM_TEST_GOVERNANCE` §25.6 |
| P20-23 | **2026-12-16 用户回写（S02/S07/N10/旧参/密度）**：① **S02**：任一仓×品格存在计划缺口时，**禁止生成“可发”客户图（拦截，不得以仅标“N 仓有缺口”替代拦截）**；内部核对可展示净额但须明确缺口（N 仓有缺口/缺口包吨），不得用于客户“可发”图；② **S07/N10 服从 S01**：只看已选/客户图保留完整精确身份（底层 bucket/cell + batch/grade/pieceWeight/layer）与原 split，**不得聚合、不得混入未选批次/等级/桶/层**；删除聚合备选表述；③ **旧参兼容仅 R06 汇总**：明细原有 `movement`/`movements`/`types` 筛选继续有效；旧流水 URL 按 R05 处理；仅汇总页 R06 对旧方向/类型条件提示并移除；删除旧参兼容的例外与泛化表述；④ **密度**：删除对行高的笼统禁止；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；继续禁止缩小字号、隐藏必要字段/功能、降低断言；⑤ 复评状态记录见 P20-22；P20 实现/视觉/L3/验收仍未实施未验收。 | `P20_SPEC` §1.4/§2.1/§2.3/§2.5/§4/§8.4；`P20_ACCEPTANCE` §3/§4.5/§7/§8；`REPORTS_PAGE_SPEC` §0.12；`P18_SPEC` §11；`P19_SPEC` §10；`STOCK_PAGE_SPEC`/`STOCK_GROUP_V2_SPEC` P20 段；`TEAM_TEST_GOVERNANCE` §25；`IMPLEMENTATION_PLAN` P20 |
| P20-24 | **Wave 1 review N08/N07 澄清（2026-12-16；生效，仅规格/验收同步）**：① **as-of cells 维度**：仍仅支持 `owner+warehouse+product` 精确组合，携带 `inventoryLayer`/`batchNo`/`grade`/`pieceWeightGrams` 等扩展维度 → 422 `STOCK_AS_OF_CELLS_INVALID`，不得静默忽略或放宽；按已选转截止的整款/全部层范围变化仍按 P19 规则由 Web 显式提示/阻断。② **invalid**：格式/长度/未知额外键/超限/跨字段矛盾/未知或不可库存主数据 → 422 `STOCK_AS_OF_CELLS_INVALID`，无部分行；`NO-SUCH` 等未知主数据不再 200 `absentCells`。③ **cellsMeta 分类**：`absentCells` = 合法库存主数据身份但当前库存数据集无该身份（无聚合/桶库存行）；`noBalanceCells` = 库存身份存在但截止日无余额；`outOfScopeCells` = 身份存在且有基础行/余额但被当前筛选/权限/层/日期/关账排除；UI 分示。④ **N07 列表**：对象 cells 同样严格校验未知额外键、类型/件重上限、跨字段矛盾 → 422 `STOCK_CELLS_INVALID`，不得落 `missing`。⑤ 本澄清替代 P19 旧测试“未知身份 200 absent”；`P19_ACCEPTANCE` 历史不改写；T2 更新测试（未知主数据 422、合法主数据但无库存身份 absent、无余额 noBalance、筛选排除 outOfScope）。⑥ 关闭 T8 t20 F-01/F-02/F-03 的验收条件；仍不表示实现/L3/验收通过。 | `P20_SPEC` §2.3/§2.5；`P20_ACCEPTANCE` §3.3；`P19_SPEC` §10；`STOCK_PAGE_SPEC` P20 段；`STOCK_GROUP_V2_SPEC` §11；`.local/evidence/p20-wave1/review-T8-stock.md` |
| P20-25 | **Wave 1 后端实现/验证/评审状态（2026-12-16；不替代验收）**：Wave 1（T2 库存后端、T4 报表/流水后端+契约/OpenAPI；T4 为共享 index/OpenAPI 单一修改者）已实现 S01–S04/S09/S10、N01/N02/N03/N05/N07/N08/N09 后端及 R03–R06、N04/N11/N13–N16、N06 后端/契约；P20-24 澄清已实现；T7 独立功能验证（t33，当前字节）pass（定向 35/35 + 库存 14/14 + openapi 6/6；preflight/build exit 0；N16 REPORT_RANGE、N08/N07、range-exact 真实 fixture 均复验）；T8 代码评审（t24/t30/t35）pass（库存/报表/OpenAPI）；T5 已确认 Web 提示规则；未新增路由/权限/角色/迁移/UI 库/写链；`T7-W1-03` low 文案 residual（`stock-as-of` 的 cellsAbsent/OutOfScope 文案）留 Wave 2 修正，T8 的未关联历史 correction 严格等价假设与 OpenAPI 错误 code 非机器可读为已知边界；**P20 未验收、Wave 2–5（T3/T5 Web、T6R 视觉/V08/V09、T9 19 页、T10 closeout、L1–L3）未实施/未执行；不合并/不 push/不重建预览**。报告：`.local/evidence/p20-wave1/review-T7.md`、`review-T8-stock-r2.md`、`review-T8-report-r3.md`、`review-T8-openapi-r4.md`。 | `P20_SPEC` 顶部状态/§5；`P20_ACCEPTANCE` §1；`P20_ACCEPTANCE` §3；`.local/evidence/p20-wave1/`；`DECISION_LOG` P20-24 |
| P20-26 | **Wave 2 Web 实现/验证/评审状态（2026-12-16；不替代验收）**：T3 库存 Web（t36/t41/t47/t49）与 T5 报表 Web（t38/t43/t51）已实现 S01–S10/N07–N10 Web、R01–R10、R05 链接规则、N11/N13–N17、V09 查询/详情合计（T2 t39 文案 residual）；T6R t37 只读视觉/V08/V09/19 页预研完成（未改产品）；T7 最终稳定字节 t54 pass（preflight/build exit 0；Web 单测 16/16；显式 14 spec 141/141 E2E；F-01/F-02 首屏与新增 E2E 覆盖）；T8 t46/t48/t52 pass（报表/库存/修复）；V08 未实施（Wave 3 T6R）；未新增路由/权限/迁移/UI 库/写链；T9 19 页视觉、V08/V09 完整视觉、T10 closeout、L2/L3 未执行；P20 未验收；不合并/不 push/不重建预览。已知边界：t29 未关联历史 correction 严格等价假设、OpenAPI 错误码非机器可读、V09 gapQuantity/pendingEvidenceMissing 文案与 N12 精度待 Wave 3 确认；Wave 3–5 未实施。报告：`.local/evidence/p20-wave2/t7/review-T7-wave2-r3.md`、`t8-review-reports.md`、`t8-review-stock-r3.md`、`t6r-visual-plan.md`。 | `P20_SPEC` 顶部状态/§5；`P20_ACCEPTANCE` §1；`.local/evidence/p20-wave2/`；`DECISION_LOG` P20-25 |
| P20-27 | **2026-12-16 用户确认 N12 数值精度与 V09 详情范围（生效）**：① **N12**：库存重量 4 位小数 ton；包数整数；件数整数；单件重量 1 位小数 kg；周转次数 **4 位小数**（KPI 由 2 位调整为与表格/导出/REPORT_SPEC §6 一致）；周转天数 1 位小数；百分比/覆盖率/准确率 1 位小数；KPI/表格/合计/图表/Tooltip/详情/导出统一显示精度；全精度计算、最终展示格式化，禁止先舍入再参与计算；未知/不可验证/不适用/真实零分别表达；数值右对齐、单位明确、纵向可比；不改变 API 原始计算精度/库存计算规则。② **V09**：库存盘点/循环盘点净差异 KPI、详情警告/缺口提示/待发依据缺失提示全部吨主包副（含 `gapQuantity`、`pendingEvidenceMissing` 残留）；查询表格保留包数→重量（吨）独立列；详情/KPI 吨主包副；件重桶层吨主、件数辅，区分包与件；盈亏/正负符号/实际数值正确；盲盘未揭示前继续隐藏差异；不改盘点录入顺序和业务操作逻辑；不改数值/API/库存规则。③ 落地责任：T5 报表精度（与 T6R 交接）；T6R 库存/报表视觉、V09、V08 A、19 页；T7/T8 复验；T9 独立视觉复评；不提前 L3/合并/推送/预览。 | `P20_SPEC` N12/V09/§2.5/§8；`P20_ACCEPTANCE` N12/V09/§4；`REPORTS_PAGE_SPEC` §0.12；`P19_SPEC` §10；`STOCK_PAGE_SPEC`/`STOCK_GROUP_V2_SPEC` P20 段；`UX_STANDARDS` §3；`TEAM_TEST_GOVERNANCE` §25 |
| P20-28 | **2026-12-16 用户确认进入 Wave 3 与视觉交付（生效）**：T6R 实施 V01–V13 视觉/公共组件；**V08 方案 A 仅限六张报表、保留全部 P10、`/statements` 不新增入口**；V09 按 P20-27；V10/V12/N17；T5 先完成 N12 报表精度并交接；T7 独立功能验证、T8 独立代码评审、T9 独立视觉/设计复评；**T9 交付 19 页原型/整改前（master@73dd6d86）/整改后候选三方，1440×960/1280×800，主操作/弹窗/抽屉/异常态、原型差异与保留理由、组件/字号/间距/列宽/遮挡/首屏行数、遗留与建议；额外制作本地 HTML 对照报告 `.local/evidence/p20-wave3-visual/index.html`（按页、切换分辨率、原图、整改说明；不进 Git）**；隔离合成数据，不写开发样本/常驻预览/生产；不合并、不 push、不重建常驻预览、不提前组级 L3；Wave 3+视觉复评后先交视觉报告供用户最终审查；T10 后续入队。 | `P20_SPEC` §5/§8/§10；`P20_ACCEPTANCE` §4/§9；`TEAM_TEST_GOVERNANCE` §25；`.local/evidence/p20-wave3-visual/` |
| P20-29 | **2026-12-16 用户视觉审查后的视觉缺项补验（Wave 5；不替代验收）**：用户认可 Wave 3 整体改进方向；**F-01…F-07 已关闭历史记录保留、不重开、不改写 T9 原报告**；本次视觉缺项另行登记为 **U-01…U-06**：U-01 页面专属弹层 A3/A6、U-02 V10 disabled 逐页、U-03 N12 真实可计算周转行视觉样本、U-04 V13 长名称逐页变体、U-05 cycle 列表/录入行列顺序口径确认、U-06 客户图合计/列表差异单元格口径确认；有效证据直接复用，仅补缺项；U-01…U-04 由 T9 补验、T6R/T5 修复（如有）、T7 受影响 L2、T8 代码终审、T9 独立复评；U-05/U-06 按 P20-27 查询/录入口径保留，不改业务/录入顺序；补交问题关闭表与 L2 结果；**视觉缺项关闭后再安排最终候选与组级 L3；暂不合并、不 push、不重建常驻预览、不提前 L3**。台账 `.local/evidence/p20-wave5/issue-register.md`。 | `P20_SPEC` 顶部状态/§5/§8；`P20_ACCEPTANCE` 顶部状态/§4/§8；`.local/evidence/p20-wave5/issue-register.md`；T9 `.local/p20-visual-audit.md`；T8 `review-T8-wave3-final.md` |
| P20-30 | **2026-12-16 Wave 5 视觉缺项关闭（不替代验收）**：U-01（A3/A6 页面专属弹层 14 项；T6R t100/t101/t106 修复，T9 t105 13/14、t108 U-01-07 关闭，最终 **U-01 pass**）、U-02（V10 disabled 19 页补采，无缺陷）、U-03（N12 独立合成库真实可周转行，无缺陷）、U-04（V13 长名称 8 页补采，无缺陷）均 **closed**；U-05/U-06 按 P20-27 查询/录入口径 **retained**；**F-01…F-07 历史关闭记录保留、未重开/未改写原 T9 报告**。T7 t107 最终 L2：preflight/build、Web 18/18、t61 API 16/16、15-spec E2E **117/117**、14.4 min、无重试；T8 t103 代码终审 **pass**；T7 L2/T8/T9 独立结论见 `.local/evidence/p20-wave5/`。问题关闭表 `.local/evidence/p20-wave5/issue-closure-table.md`、L2 `.local/evidence/p20-wave5/l2-result.md`。**最终候选与组级 L3 待用户安排；本轮未合并、未 push、未重建常驻预览、未执行 L3**；P20 未验收；T10 closeout 待安排。 | `P20_SPEC` 顶部状态/§5/§8；`P20_ACCEPTANCE` 顶部状态/§4/§8；`.local/evidence/p20-wave5/issue-closure-table.md`、`l2-result.md`、`t9-u01-recheck.md`、`t9-u01-07-recheck.md`、`t7/l2.md`、`t8/review-U01.md` |
| P20-31 | **2026-12-16 独立审查报告十项意见处理（Wave 6；不替代验收）**：保留 F-01…F-07、U-01…U-06 全部历史关闭/保留记录；原报告 01–10 独立编号处理（01 未盘误标、02 V09 概览/详情可发、03 product/cells 内部值、04 只看已选栏窄屏操作、05 客户图拦截空画布/窄屏按钮、06 报表重量主值单位/流水副行去重、07 首屏量测与同分页、08 §4.2/§4.6 全量状态矩阵、09 周转/混合库龄样本、10 月份自洽样本）；U-05/U-06 口径保留不覆盖 01–10；有效证据复用；01 优先，随后 02/03/04/05/06/07/10，补 08/09；修复或明确裁决后 T7 受影响 L2、T8 代码终审、T9 独立视觉复评；处理矩阵 `.local/evidence/p20-wave6/independent-review-handling-matrix.md`；**遗漏项关闭前不安排最终候选/L3；暂不合并、不 push、不重建常驻预览**。 | `P20_SPEC` 顶部状态/§5/§8；`P20_ACCEPTANCE` 顶部状态/§4/§8；`.local/evidence/p20-wave6/independent-review-handling-matrix.md`；`.local/evidence/p20-independent-review/` |
| P20-32 | **2026-12-16 库存查询筛选区宽度修补范围（Wave 7；仅登记范围，不表示已修复/已验收）**：用户 2026-12-16 要求修补库存查询筛选区宽度并询问拖动/偏好保存；修补范围——统一搜索框/搜索模式/匹配方式/货主/仓库等筛选控件默认宽度与最小宽度、非搜索控件不被压窄、搜索保持主宽、`查询/重置/高级筛选` 按钮改为默认（middle）尺寸、1440×960/1280×800 复核不截断/不遮挡与首屏行数门槛（≥7/≥5）；**本批不做筛选控件拖动手柄与个人宽度偏好保存/跨设备同步**（现有 `/me/list-preferences/{kind}` 契约只接受表格列设置；如以后需要，须先新增规格/决策并扩展 `list-preferences` 契约，另批实施）；不改筛选字段/功能/高级筛选入口/URL/业务规则/权限/契约/API/路由/迁移/缩字号；不新增 UI 库/依赖；**Wave 7 修补进行中（未验收）**。 | `P20_SPEC` §2.4 V03；`P20_ACCEPTANCE` §3.4 V03；`.local/evidence/p20-wave7/t10/p20-32-registration.md` |
| P20-33 | **2026-12-16 P20 组级 L3 延后至组合候选统一执行（用户明确询问并同意；仅流程口径，不写任何通过结论）**：P20 团队**不单独跑组级 L3**，待「资料与配置组」「系统管理组」改造全部完成后，在包含 P20 累计代码 + 两组改造 + 全部 closeout docs 的**组合候选 SHA**（= `master` + P20 累计代码 +「资料与配置组」+「系统管理组」全部改造 + 全部 closeout docs；两组具体批号/范围待其 requirements 确定）上统一执行一次完整 L3，作为 P20 与两组的合并门禁；当前 P20 团队仍须完成 Wave 7 非 L3 门禁（T9 独立审查 08/F03/F04 等关闭、T6R 筛选区修补、T7 L2、T8 评审、T10 closeout docs）并冻结 P20 分支/最终 SHA（不再改动）；**P20 单独组级 L3 记为「未执行（延后至组合候选）」**，不得写成通过；组合候选 L3 = 完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；P20 证据/视觉结论仍绑定 P20 分支 SHA，若两组改动触及 P20 页面/共享组件/测试面，须对受影响面补验（T7/T9/T8），不得直接沿用；FL 例外须用户针对组合候选另行明确批准、按原始数字记录、FL 保持 OPEN；组合 L3 失败按治理冻结/分类/缩小复现/新 SHA 完整重做，同 SHA 同条件只允许一次常规 L3，每批默认最多 2 次、第 3 次须批准并登记；**组合 L3 通过 ≠ FL 关闭 ≠ 可合并**，合并/推送/预览仍需用户明确批准；本决定仅流程口径，不写任何通过结论。**【2026-12-17 用户调整（P21-20；旧文保留）：原组合范围「P20+资料与配置组+系统管理组」调整为「P20+P21」；P20 未执行 L3 与 P21 L3 在 P21 最终候选 SHA 合并执行；资料与配置组/系统管理组未启动、不纳入本次组合候选；P20 单独 L3 仍未执行；当前以 P21-20 与 TEAM_TEST_GOVERNANCE §26 注记/§27 为准。】** | `TEAM_TEST_GOVERNANCE` §26、§25.2/§25.5/§25.6；`P20_ACCEPTANCE` §1/§5/§9；`P20_SPEC` 顶部状态/§5/§7；`IMPLEMENTATION_PLAN` P20；`PRODUCT_MASTER` P20；`.local/evidence/p20-wave7/t10/p20-33-l3-deferral.md` |
| P20-34 | **2026-12-16 V08 方案 A 状态更正（Wave 7；不写 P20 验收通过）**：V08 方案 A 已由 Wave 3 T6R-B（t57；`98198395`）实现——仅 `/reports/details`、`/reports/stock-summary`、`/reports/stock-ledger`、`/reports/aging`、`/reports/turnover`、`/reports/count-variance` 六张报表提供紧凑「视图 ▾」；保留全部 P10 功能、当前视图及默认视图可见状态、键盘/焦点与默认视图优先级、key/schema；`/statements` 不新增保存视图入口，不扩展到其他列表；T9 独立审计 t97（`.local/p20-visual-audit.md` L72–77/L152/L167；`.local/evidence/p20-wave3-visual/after-t83/v08-audit.json`）**通过**；T7 t75 `list-default-view` 16/16、T8 评审 pass；**T9 t16 `item08-final-report.md` §4.4/L24/L44/L86/L131/L134–137/L197 的「V08 未实施/待 Wave 3」为沿用过期文档的表述错误，以 T9 `v08-status-addendum.md` 为准**；边界 **R-V08-01（low 证据时效，非产品 finding）**：最新构建 `2a94d89b` 全六表完整 P10 交互/全量键盘未在 t22 逐表重跑，T7 L2 在 `5948a772`/`2a94d89b` 已跑 `list-default-view` 16/16（含 V08 六表/`/statements`），不写 T9 重新全量验证；**P20 仍未验收；P20 单独组级 L3 未执行、延后至组合候选（P20-33）**。 | `P20_ACCEPTANCE` 顶部状态/§1/§3.4 V08/§4/§7-§8；`P20_SPEC` 顶部/§2.4 V08/§2.6；`REPORTS_PAGE_SPEC`/`P18_SPEC`/`P19_SPEC`/`STOCK_PAGE_SPEC`/`STOCK_GROUP_V2_SPEC` V08 当前状态行；`.local/evidence/p20-wave7/t9/v08-status-addendum.md` |
| P20-35 | **2026-12-16 P20 Wave 7 收口（独立验证/评审/视觉终审完成；不替代验收、不写 L3 通过）**：**第 08 项（F01–F04）T9 t16 pass**——W6-08-F01 closed（17 页，`f01-report.md`）、F02 closed（19 页，`f02-report.md`）、F03 closed（A1–A10 19 页，`f03-recheck.md`；W7-08-F03-01…04 medium 经 T6R t11/t14 修复与 T8 t12/t15 评审/T9 复验 resolved）、F04 closed as low residual（F04-R01…R13 证据重采缺口逐项理由/裁决，`item08-final-report.md` §4）；**W7-V03-01 closed**（T9 t20 `v03-recheck-r2.md`：1280 筛选单行/首屏 5 行/搜索 input 235.7；18px 表体内滚维持既有 W6-07-O1 low、不写零内滚；P20-32 V03 视觉/量测通过）；**T12-F-01/F-02 resolved**（t14 修复、T8 t15 Round 2 pass、T9 复验）、**T12-F-03 计数更正（新增 3 条、总 24/24）**、**T12-F-04 按裁决②：不新增键盘 E2E，以 probe + T9 独立复验替代，T10 台账登记**（不声称键盘 E2E）；**T113-F-01 closed**（T5 `d6b0ae3d` 仅 spec 等待 antd 下拉动画；T8 review-t1 pass；T7 L2 新字节 `reports-ledger` 首跑 5/5）；**T7-L2-F01 closed**（t24 `182ae22b` 仅 `stock-movements.spec.ts` 选择器漂移修复 +10/−3，T8 review-t24 pass；T7 t25 新字节首跑 2/2、repeat3 6/6）；**T7 L2 pass**（t17 首跑 20 spec/168 用例 167/167+1 测试漂移、T7-L2-F01 闭环后复用其余 19 spec 167/167；Web 单测 24/24、API 单测 5/5、preflight/build exit 0；dist `2a94d89b` 163 files/8,117,897 bytes）；**T8 终审 pass**（`.local/evidence/p20-wave7/t8/final-review.md`：无代码/门禁阻断；范围/计数 40 path/15 hideInMenu/23 侧栏/7 报表、迁移 120/060 零 diff、无新路由/侧栏/权限/写链/依赖、未缩字号；**口径纠偏：Wave 7 增量（`93051dbe..HEAD`）零 API/契约/OpenAPI；P20 累计 vs `master@73dd6d86` 含 Wave 1–3 已评审只读查询契约/OpenAPI 增量（P20-25/26/27），无写接口/路由/权限/迁移**）；**残余保留（不写成已修复）**：W7-08-F03-05…09 low、F04-R01…R13 low、18px W6-07-O1、V08 R-V08-01 low、OBS 低观察；**历史保留不改写**：F-01…F-07 关闭、U-01…U-04 closed、U-05/U-06 retained；**open medium+ 为 0**；**P20 单独组级 L3 未执行（P20-33 延后组合候选：master + P20 累计代码 + 资料与配置组 + 系统管理组 + 全部 closeout docs）**；**未合并、未 push、未重建常驻预览；P20 未验收**；计费/打印/更正后续不在本批；资料与配置组/系统管理组未启动，柜号仅排队/待立批次。 | `P20_ACCEPTANCE` §11/§1/§5/§8/§10；`P20_SPEC` 顶部/§8/§11；`AUDIT_FINDINGS` P20 段；`E2E_FLAKE_LEDGER` P20 Wave 7 段；`IMPLEMENTATION_PLAN` P20；`PRODUCT_MASTER` P20；`TEAM_TEST_GOVERNANCE` §25.5/§25.6；`.local/evidence/p20-wave7/t8/final-review.md`、`t7/l2.md`/`l2-addendum.md`、`t9/item08-final-report.md`、`t9/v08-status-addendum.md`、`.local/p20-test-ledger.md` |

规则：①本条 P20 段落只登记 P20 规格与整改口径，不替代实现、验证、设计复评与验收；②S/R/N/V 逐项验收判据以 `P20_SPEC` 与 `P20_ACCEPTANCE` 为准；③**Wave 1 后端已实现并通过 T7/T8（P20-25）；P20 未验收**；V08 为用户已确认方案 A（仅六张报表，Wave 3 已实现）、N06 为保留规则补覆盖、R05 为明细保留撤销/流水不新增撤销新口径并保留 correction 回归、S02 客户图拦截、S07/N10 服从 S01、N07/N08/N13 已冻结（N08/N07 由 P20-24 澄清并已由 T2/T8 关闭）；④P20 只改 docs（及新增 `.local/p20-wave0-handoff.md`）的 Wave 0 不写产品/测试/迁移/数据库；Wave 0 纯文档批 L0/build 已由队长补跑成功（证据见上），L1/L2/L3 未运行；Wave 1 已改后端/测试/OpenAPI（P20-25）；⑤P18/P19 历史结论与验收记录保留不改；⑥任何新范围/口径变更须同步更新规格与本台账，旧行只增不删；⑦P20 L3 与 P19 FL-09 例外不自动延续，L3 结果只落 `.local`+用户报告且候选内标 L3 未执行，合并/推送/预览需用户明确批准；⑧r4 已按用户 2026-12-16 回写并记录 T7/T8/T9 对 Wave 0 r3 复评 pass；⑨P20-24 为 Wave 1 review 后的 as-of cells 维度与 N07/N08 分类澄清，T2/T8 已关闭；P20-25 记录 Wave 1 后端实现/验证/评审状态；P20-26 记录 Wave 2 Web 实现/验证/评审状态；P20-27 确认 N12/V09 口径；P20-28 确认 Wave 3 与视觉交付；P20-29 登记用户视觉审查后的 U-01…U-06 缺项补验（F-01…F-07 历史保留）；P20-30 记录 U-01…U-04 closed、U-05/U-06 retained、T7 L2/T8/T9 pass；P20-31 登记独立审查报告 01–10 处理（F/U 历史保留）；P20-32 登记库存查询筛选区宽度修补范围（不做拖动/偏好保存；Wave 7 修补进行中未验收）；P20-33 登记 P20 组级 L3 延后至「资料与配置组」+「系统管理组」组合候选统一执行（P20 单独 L3 未执行）；P20-34 更正 V08 方案 A 状态（已实施/Wave 3 t57 `98198395`/T9 t97 审计通过；t16 V08 过期句以 `v08-status-addendum.md` 为准；R-V08-01 low 证据时效）；P20-35 记录 Wave 7 收口（第 08 项 F01–F04 pass、W7-V03-01 closed、T12-F-01/F-02 resolved、T12-F-03/F-04 裁决、T113-F-01/T7-L2-F01 closed、T7 L2 pass、T8 终审 pass；残余保留；L3 未执行延后组合候选；未合并/未 push）；Wave 3 已实现；最终候选/组级 L3 待遗漏项关闭后由用户安排（P20-33：P20 单独组级 L3 未执行，延后至组合候选统一执行）；P20 未验收。**（2026-12-17 用户调整：P20-33 原「P20+资料与配置组+系统管理组」组合范围调整为 P20+P21 组合候选；资料与配置组/系统管理组未纳入；P20 单独 L3 仍未执行；见 P21-20。）**

## 报表分析组改版（P18，REPORTS-v2，requirements 定稿 2026-12-14，用户审查修订版 B；实现/L2/评审/L3 完成（L2 PASS、评审 PASS、设计审计 aligned/principle gap 0；L3 R2 `03f910fe` 通过）；已合并 master `2a73e1b2` 并 push `origin/master`）

依据用户 2026-12-14 对报表分析组的页面审查与「第二版修订」（审查报告与对照图 `.local/evidence/reports-review/2026-12-14/REPORT.md`「第二版修订」「0.1 审查意见核对」，证据不进 Git；B 原型/截图是设计参考，不是像素验收）。基线 **`master d0626ed2`**（P17 已合并），工作区 `.local/p18-work`、分支 `codex/p18-reports`；页面唯一口径见 [REPORTS_PAGE_SPEC.md](REPORTS_PAGE_SPEC.md) §0.11，施工合同 [P18_SPEC.md](P18_SPEC.md)，批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P18，对账单覆盖接口补充 [P5_2_SPEC.md](P5_2_SPEC.md) §11.4。**本次只改 docs/，未写产品代码/测试/迁移，未合并/未 push。** 保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**，迁移 **118 文件/最新 059**、不建 060；无新路由/侧栏/权限点/角色/写接口/迁移；无新 UI 库/字体/图表库。

| # | 决定 | 规格/落点 |
|---|---|---|
| P18-1 | **范围与不变量**：报表分析组 7 入口（6 张报表 + `/statements` 列表/详情）按任务分型改版统一壳、默认值、结果呈现、对账单覆盖统计与详情动作层级；保持 40/15/23/7、迁移 118/最新 059、不建 060；不改路由/侧栏/权限/角色/库存与对账写链；报表只读、不参与库存计算；`/statements` 独立第 7 入口与隐藏详情、生成/更正/打印/快照语义不变；admin/operator 同权只读（生成/更正仍 admin）；不新增写接口；无新 UI 库/字体/图表库。 | `REPORTS_PAGE_SPEC` §0.11/§0.11.9；`IMPLEMENTATION_PLAN` P18；`P18_SPEC` §1–§2 |
| P18-2 | **分型与首屏标准**：明细/流水=筛选→紧凑合计条（约 70px）→表格；汇总/周转=筛选→关键指标→结果→可展开趋势（默认折叠）；库龄/差异=筛选→异常/构成（两段构成条/准确率与分母）→表格；对账单=业务月→覆盖/生成情况→文档列表。1440×960 / 1280×800 不滚动：明细/流水 **≥9 / ≥6 行**；汇总/库龄/周转 **≥7 / ≥4 行**；盘点差异 **≥7 / ≥4 行，须样本 ≥7 行后复验**（当前样本 2 行，不宣称达标，验收后补）。结论含未知/异常必须首屏可见，图表页不例外。**取代 P9 §0.2「4–5 行」与 P9R-13 的 N-05 图表页例外**。 | `REPORTS_PAGE_SPEC` §0.11.1；`P9_ACCEPTANCE` §5（P18 注）；`P18_SPEC` §5 |
| P18-3 | **明细默认与优先级**：默认本月（今天/昨天/本月/上月/近 30 天快捷，保留自定义）；不因当月样本为空自动切上月；空态一键「查看上月」显式改条件；URL 显式业务筛选 > 个人默认视图 > 页面默认（沿用 P10-3），默认应用不写 URL；其余 KPI/列/原单可点/无图/三范围导出/`viewToken` 沿用 P9；1280 表头不截断。 | `REPORTS_PAGE_SPEC` §0.11.2；`P10-3`；`P9R-4` |
| P18-4 | **汇总（默认期间/指标/筛选/排序/趋势/规格/导出）**：默认**上一个完整月**（保留本月/近 30 天/自定义）；关键指标按期初/入库/出库/调整/期末；表指标 期初/入库/出库/调整/其他库存变动/期末/差额，**不再并列净出库/净入库**；其他库存变动存在时必须显示、不并入调整；默认展示全部行，提供**全部/本期有变动/无变动**筛选（`activity=all\|moved\|unmoved`；计数 `summary.movementCounts {total,moved,unmoved}` 服务端全量返回）；默认**本期有变动优先**且由服务端全量排序（页面默认 `sortBy=activity`，不只排当前页）；趋势**默认折叠**，展开显示与本期对齐的连续 12 个自然月（默认上一完整月/本期 2026-11 → 2025-12..2026-11 为完整月；非月末 `toDay` 时末月截至 `toDay`、`chart.range.toDay = 表格 toDay`、不推未来；切期同步对齐），标题/数据月份不得错位，趋势窗口（`trendMonths`/`chart.range`）与表格本期分离且同快照/asOf；商品列带 `productModel` 规格；**导出只保留一处**（页头）。 | `REPORTS_PAGE_SPEC` §0.11.3/§0.11.9；`P18_SPEC` §4.2；P18-15 |
| P18-5 | **周转分类与默认排序**：默认近 6 个月，完整日规则不变；三类互斥且合计=总行数——**可计算**（`calculable`）=次数与天数均非空；**无出库**（`noOutbound`）=净出库 0 且平均库存 > 0（次数有值、天数为空，天数无法估计）；**次数为空**（`empty`）=其余次数 null，再分不适用（可验证）与不可验证；**默认排序 无出库（平均库存降序）→ 可计算（周转天数降序）→ 次数为空**，页面默认 `sortBy=risk&direction=desc`，服务端全量执行；提供 `category=all\|noOutbound\|calculable\|empty` 筛选与 `summary.categories {noOutbound,calculable,empty,emptyNotApplicable,emptyUnverifiable}` 计数（服务端全量）；原因可见；整体次数/天数不可算仍 `null + 原因`。核对样本（2026-12-14 近 6 个月 126 行）：可计算 61 / 无出库 16 / 次数为空 49（不适用 6、不可验证 43）；**旧的可判断行数口径已作废，不得引用**。 | `REPORTS_PAGE_SPEC` §0.11.6；`P18_SPEC` §4.3 |
| P18-6 | **库龄两段构成、快捷入口与规格**：第一阶段用现有 `closingGrams`/`unagedGrams` 计算**已归龄 = closingGrams − unagedGrams**、**不可归龄 = unagedGrams** 两段构成，**不新增必需 API**；五档完整时恢复五档+不可归龄；整体超 90 天占比仍 `null + 原因`；快捷入口 **全部库存 / 存在超 90 天库存（行内已知分档 > 0，当前样本 32 行）/ 存在不可归龄库存（当前样本 31 行）**（`quick=all\|over90\|unaged`；服务端先 `band`/维度/owner 基础过滤→再 `quick`；`summary.quickCounts {all,over90,unaged}` 未应用 `quick`、跨分页、受 `band` 影响、不受 `quick` 影响；既有 `band` 深链接保留；Web 三快捷与更多筛选 `band` 互斥/不叠加）；表头短标签（0–30/31–90/91–180/181–365/>365/不可归龄/覆盖率）；商品带规格；1280 不截断。可选增量字段（`verifiedAgedGrams` 等）非必需，添加须同步契约。 | `REPORTS_PAGE_SPEC` §0.11.5；`P18_SPEC` §4.4；P18-15 |
| P18-7 | **盘点差异**：默认保持 `scope=diff`；准确率条与分母首屏可见；**修复 1280 列宽/固定列溢出与单元格截断**（完整日期、盘点单号；固定列只保留必要列）；商品带规格；容量验收须 **≥7 行样本后复验**（当前 1/2 行样本记为**待补验收**，不宣称完成）；差异行/方向/准确率口径/行跳盘点详情/零写操作沿用 P9R-5/P9R-10。**取代 P9R-13 的 N-06 例外**。 | `REPORTS_PAGE_SPEC` §0.11.7；`P9_ACCEPTANCE` §5（P18 注）；`P18_SPEC` §5/§10 |
| P18-8 | **对账单独立入口与覆盖统计**：保持独立第 7 入口/隐藏详情/权限/打印/版本快照/生成与更正语义；列表新增只读覆盖统计「**本月有收发货主 / 已生成 / 待生成 / 零行月单**」，必须基于业务数据（复用 `ownersWithData` 的趟级日期更正/有效业务日期、已确认有效状态、排除作废/删除、启用货主规则；新增 `GET /api/v1/statements/coverage?period=`，admin/operator 同权只读、不写库、**不受生成批量上限约束**；响应按货主数返回 `totalOwners` 与 `ownersWithData/generated/pending/zeroLine` 四组 `{count,owners:[{code,name}]}`，界面只显示名称），**不得从没有月单推断没有收发**；四态：本月暂无已确认收发 / 有收发未生成 / 已生成 / 已生成 0 行（可并存，空态不引导生成空月单）；列表 **9 列**（月单号/货主/业务月/版本状态/入库合计/出库合计/生成时间人/明细行/操作）在 1440/1280 可读，入库/出库合计两行「包/吨」，**0 行标识**；生成弹窗前给有/无数据货主预览；详情 **重印为唯一 primary**，更正版进「更多」+二次确认，参考库存从属，单版本时版本链折叠。 | `REPORTS_PAGE_SPEC` §0.11.8；`P5_2_SPEC` §11.4；`P18_SPEC` §4.6 |
| P18-9 | **默认值与 URL/个人默认视图优先级不变**：沿用 P10-3「URL 显式业务筛选 > 默认视图 > 内置全部」与默认视图应用不写 URL；`/statements` 不新增保存视图/默认视图入口（P10-2）；默认值只改本批口径（明细本月、汇总上一完整月、周转近 6 个月等），不改用户已保存视图/列偏好 key/schema、`viewToken`、导出三范围、保存视图结构。 | `P10-2`/`P10-3`；`REPORTS_PAGE_SPEC` §0.11.1/§0.11.9 |
| P18-10 | **API 增量（只读）**：`GET /web/reports/stock-summary` 增 `trendMonths`（`chart.range`）、`activity=all\|moved\|unmoved`、`summary.movementCounts {total,moved,unmoved}`、`sortBy=activity`/数值列服务端排序、行 `productModel`；`GET /web/reports/turnover` 增 `category=all\|noOutbound\|calculable\|empty`、`sortBy=risk\|turnoverDays\|averageInventory\|netOutboundGrams`（页面默认 `sortBy=risk&direction=desc`）、`summary.categories` 与原因；`GET /web/reports/aging` 增 `quick=all\|over90\|unaged`、`summary.quickCounts` 与 `productModel`（沿用 `band`，无必需新 API）；`GET /api/v1/statements/coverage` 新增只读（`statementCoverageSchema`）；盘点差异补 `productModel`。所有报表/对账单行由服务端补规格；**筛选/排序/统计/计数一律服务端全量**；同一 `asOf`/watermark/快照；OpenAPI/ENDPOINTS 同步。 | `REPORTS_PAGE_SPEC` §0.11.9；`P5_2_SPEC` §11.4；`P18_SPEC` §4 |
| P18-11 | **无迁移/无新路由/无权限变化/无新库**：不改迁移文件（118/最新 059，不建 060）、`routes.ts`、侧栏、权限点、角色；不新增写接口；不改库存键/桶键/`stock_journal`/`StockBalance`/库存与对账写链；不引入新 UI 库/字体/图表库/服务端出图依赖；界面零「供应商」，不展示货主编码/UUID/内部 ID；链接不带 token。 | `REPORTS_PAGE_SPEC` §0.11.9；`P18_SPEC` §2；`AGENTS.md` 红线 |
| P18-12 | **验收标准与样本边界**：按 `REPORTS_PAGE_SPEC` §0.11.10 与 `P18_SPEC` §5 验收矩阵执行；1440/1280 截图与量测只存 `.local/evidence/`（不进 Git）；盘点差异容量验收须 ≥7 行样本后复验并注明「验收后补」，当前 1/2 行样本记为**待补验收**，不得宣称达标；样本核对数字（周转 61/16/49、库龄 32/31）仅作口径核对，不作生产数据承诺；B 原型/报告不替代真实构建验收；代码完成、构建通过、浏览器验证、生产验收分开记录。 | `REPORTS_PAGE_SPEC` §0.11.10；`P18_SPEC` §5/§8 |
| P18-13 | **测试同步、设计审计与收口**：旧断言因规格变化失效时先留证据再同步，不删断言/不放宽/不加 retries；同步 `tests/e2e/impact-map.json`（无映射 fail closed）；设计理念审计由非实现者执行（aligned / acceptable deviation / principle gap），principle gap 阻断组级 L3；子批只做冒烟+定向验证，完整 L3 与候选冻结按既有治理规则在候选 SHA 上执行、closeout docs 入候选、L3 后不追加提交；**本批不预写完成/验收结论**，`P18_ACCEPTANCE` 留到实现与验证后；不合并/不 push；合并与推送须用户明确批准。 | `P18_SPEC` §6/§7；`TEAM_TEST_GOVERNANCE`；`AGENTS.md` L3/设计审计纪律 |
| P18-14 | **旧口径取代与历史保留**：P9R-13 的 N-05（图表页首屏 <4 行例外）与 N-06（count-variance 1280 固定列溢出 acceptable deviation）标注为「已废弃（被 P18-2/P18-7 取代）」并保留历史；P9 §0.2 首屏「4–5 行」与报告 §6.1/§7.1 中未采纳的旧提案（明细默认上月、差异默认全部行、汇总旧可判断行数口径、旧趋势月份示例）不再作为实现/验收依据；P5-2 列表空态「无月单给生成月单」由 P18-8/P5-2 §11.4 覆盖统计口径取代，生成/更正/权限/写链不变。 | `REPORTS_PAGE_SPEC` §0.11；`P9R-13`；`P5_2_SPEC` §11.4；`P18_SPEC` §9 |

| P18-15 | **2026-12-14 评审勘误与裁决（生效；仅文档；P20 注：③ 保存视图偏差的范围已被 P20-21 方案 A 修订）**：①**趋势非月末语义**：末月 = 表格 `toDay` 所在月，`chart.range.toDay = 表格 toDay`；`toDay` 非月末时末月截至 `toDay`，不推到月末、不推未来/不画假数据；仍为 `trendMonths` 个自然月点（末月可部分）；默认上一完整月时末月完整；API 侧补非月末回归单测（`p18-report-summary.test.ts`）。②**库龄 `quickCounts` 顺序**：服务端先应用 `band`/维度/owner 基础过滤，再 `quick`，最后返回行；`summary.quickCounts` 为同一基础过滤、未应用 `quick`、跨分页的全量计数（**受 `band` 影响、不受 `quick` 影响**）；Web 三快捷与更多筛选 `band` 互斥/不叠加（设置一方清空另一方或禁用提示；如实现已避免需注明）。③**可接受偏差**：P10 保存视图整行工具条保留（未收进「视图 ▾」），首屏行数已达标，记 **acceptable deviation**；**待补验收**：盘点差异样本仅 1/2 行，≥7 行样本的 1440/1280 容量复验为待补验收（不宣称完成）。本行不改范围/功能，不写 `P18_ACCEPTANCE` 完成结论，不改产品/测试/迁移，不合并/不 push。**P20 注（2026-12-16）：③ 的 P10 保存视图整行工具条保留偏差保留为历史；用户已确认 P20-21 方案 A，仅六张报表（`/reports/details`、`/reports/stock-summary`、`/reports/stock-ledger`、`/reports/aging`、`/reports/turnover`、`/reports/count-variance`）的现有偏差在 P20 实现后由 P20 取代；不扩展到其他列表、`/statements` 不新增保存视图入口；P18 历史验收不改写。** | `REPORTS_PAGE_SPEC` §0.11.1/§0.11.3/§0.11.5/§0.11.7/§0.11.9/§0.11.10；`P18_SPEC` §4.2/§4.4/§5 A6/A8/A16/§10；`IMPLEMENTATION_PLAN` P18；P20-21 |

| P18-16 | **验收记录与收口（2026-12-14，仅文档）**：实现、独立验证（L2）与独立评审完成——`check:preflight`/`build` exit 0；定向 API/单测 **87/87**（29 文件）；定向 E2E **15 spec/100 tests** 首跑 99 passed + 1 failed（`report-interactions.spec.ts` 旧 `band=unagedGrams` 断言，测试侧 drift；task-12 仅改测试后该 spec **3/3**；失败证据冻结 `e2e-phaseB-fail/`）；真实 1440×960/1280×800 capture **78/78**。首屏：明细 10/6、流水 10/6、汇总 9/5、库龄 8/4（firstTop 619）、周转 9/4；盘点差异样本 1/2 行（1440 firstTop 591/1280 613、可见 1、不宣称 ≥7/≥4）。关键数据：汇总 126/23/103、趋势 `2025-12..2026-11` 对齐且趋势合计可见、非月末 12 点 `2026-01..2026-12`/`range.toDay=2026-12-14`；周转 16/61/49（不适用 6/不可验证 43）；库龄 126/32/31、超 90 天整体 `null`；**对账单正式覆盖（`ownersWithData` 规则）实测：2026-12 0/0/0/0、2026-11 1/3/0/2、2026-10 0/1/0/1（1 份零行）、2026-09 0/0/0/0**；此前原型按明细/流水样本推算的 2026-10「1/1/1/1」、2026-09「1/0/1/0」**不是正式口径，已纠正/作废**。「有收发未生成」由 E2E/API 夹具覆盖。评审 **PASS**、设计审计 **aligned / principle gap 0**；保留 **40/15/23/7**、迁移 **118/最新 059**；无新路由/侧栏/权限/写链/UI 库/字体。**残留/acceptable 不写成达标**：P10 保存视图整行工具条保留 acceptable deviation（P18-15）；盘点差异 ≥7 行容量待补复验（当前 1280 firstTop 613、行高约 97）；库龄 `chart.reasons` 明细行移除（KPI/底部原因仍在）；low：`productModel` 标签「型号」vs 页面「规格」、`analysis/derived` 空、少量文案未集中。**（历史：2026-12-14 验收记录当时 L3 未跑、未合并/未 push、预览未重建；后续 L3/合并/预览见 P18-17。）** | [P18_ACCEPTANCE.md](P18_ACCEPTANCE.md)；`.local/p18-l2-ledger.md`；`.local/p18-review.md`；`P18_SPEC` §10；`IMPLEMENTATION_PLAN` P18；`PRODUCT_MASTER` |

| P18-17 | **L3 R1/R2、测试修复、合并/推送与预览（2026-12-15，仅文档收口）**：**R1 `fb7ed649` 未通过**——单测 1101/1101（exit 0，71m02s）；E2E 主 649/656（7 失败）、目录 20/22（2 失败），exit 1（95m31s）；失败为 FL-20×2（b6i4 inbound/outbound longtask）、FL-09×2（list-ux-a inbound 61ms/outbound 88ms）、B7d 时序、`inbound-list-chips` 5s 断言、`reports-ledger` 选择器竞态、`catalogDb` teardown×2；无已证实 P18 产品缺陷；隔离通过数：b6i4 0/5、2/5；list-ux-a 1/5、2/5；B7d 2/5；inbound-list-chips 3/3；reports-ledger 2/3；catalog-abandon teardown 超时复现 1/2、catalog-handoff 2/2（证据 `.local/p18-l3-ledger.md`、`.local/evidence/p18-l3/`）。**测试修复 `03f910fe`** 仅改 4 个 `tests/e2e/` 文件（reports-ledger 选择器、inbound-list-chips 等待、B7d 双击、catalog-helpers teardown；+74/−27；产品/API/docs 零改动）。**R2 `03f910fe` 通过**：完整单测 **1101/1101**（exit 0，60m50s）；完整 E2E **主 656/656 + 目录 22/22**（exit 0，80m30s；主 74m10s、目录 6m19s）；`retries=0`、`workers=1`、独立临时库，无失败/无 flaky/无重试，**未使用 FL-09/FL-20 例外**；R1 的 4 类修复项全部通过（证据 `.local/p18-l3b-ledger.md`、`.local/evidence/p18-l3b/`）。**FL-09/FL-20 保持 OPEN（不因 R2 通过关闭）；B7d/新候选/catalog 族按规则登记、不因一次通过关闭。** 用户明确批准后已 `--no-ff` 合并 `codex/p18-reports@03f910fe` 到 master **`2a73e1b2`**（完整 SHA `2a73e1b24c38b141099aa498908a336710ea870f`；merge tree=`03f910fe`）并 push `origin/master`（`d0626ed2`→`2a73e1b2`）；主预览由 lead 在 docs 收口后按 master 重建（代码树 `2a73e1b2`=`03f910fe`；API 4311 / Web 5174；以 lead 最终确认为准，不写不存在的 PID/head）。**L3 通过 ≠ FL 关闭 ≠ 合并授权**；合并授权来自用户明确批准；生产/设备验收未做。 | [P18_ACCEPTANCE.md](P18_ACCEPTANCE.md) §10；`.local/p18-l3-ledger.md`；`.local/p18-l3b-ledger.md`；`.local/evidence/p18-l3/`；`.local/evidence/p18-l3b/`；`E2E_FLAKE_LEDGER` P18 段；`P18_SPEC` §10 第 8 条；`IMPLEMENTATION_PLAN` P18；`PRODUCT_MASTER` |

规则：①本条登记 P18 规格与施工口径，不替代实现、验证与验收；②页面默认值/首屏/分型以 `REPORTS_PAGE_SPEC` §0.11 为唯一来源，本台账不重复字段级定义；③本批只改 docs/，未写产品代码/测试/迁移，未合并/未 push；④未实现前不得写成已完成、已通过或可合并；⑤任何计数变化须以 `routes.ts` 实测重核并同步 `PAGE_INVENTORY`/`REPORTS_PAGE_SPEC`；⑥样本与报告证据不进 Git，生产/设备验收未做；⑦P18-15 为 2026-12-14 评审勘误与裁决，仅文档同步，不改变 P18-1…P18-14 的范围与不变量；⑧P18-16 为验收收口记录，L3 未跑、未合并/未 push；residual/acceptable deviation 不写成达标；旧覆盖样例（2026-10 1/1/1/1、2026-09 1/0/1/0）已作废，以正式实测为准；⑨P18-17 记录 L3 R1/R2、测试修复 `03f910fe`、合并/推送 `2a73e1b2` 与预览（以 lead 最终确认为准）；FL-09/FL-20 保持 OPEN，L3 通过 ≠ FL 关闭 ≠ 合并授权。

## 库存组全量改版（P17，requirements 定稿 2026-12-13；实现/独立验证/评审完成 2026-12-14，T38 verdict=pass；**L3 R1 未通过，T39/T39b/T39c 修复后 L3 R2 非全绿（仅既有 FL-09/FL-20），用户 2026-12-14 接受例外、FL 保持 OPEN；未合并/未 push/预览未重建**）

基线 `master 88b75d9e`（P15 已合并），迁移 **118 文件/最新 059**、本批**不建 060**。施工合同 [STOCK_GROUP_V2_SPEC.md](STOCK_GROUP_V2_SPEC.md)；批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P17；证据 `.local/evidence/stock-review/2026-12-13/`（不进 Git）。**T1 只改 docs，不写产品/测试/迁移代码，不合并/不 push。**

| # | 决定 | 规格/落点 |
|---|---|---|
| P17-1 | **范围（P17 历史；迁移口径由 P19-1 修订为唯一 060）**：库存组 11 页（6 侧栏 + 5 内部）全量改版；路由/侧栏/权限/角色/迁移均不新增，保持 **40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**、迁移 **118/最新 059**；不改库存身份/聚合/流水/权限/事务/幂等/审计口径。 | `STOCK_GROUP_V2_SPEC` §1；`IMPLEMENTATION_PLAN` P17 |
| P17-2 | **24 项业务规则**：01–15 沿用 `高频三页规则`，16–24 取自六页交接的新增验收；逐条区分既有/定稿/补充，并映射到 24 行验收矩阵（API/单测/E2E）。 | `STOCK_GROUP_V2_SPEC` §2/§6；`STOCK_PAGE_SPEC` §0.7；`STOCKTAKE_SPEC` §19 |
| P17-3 | **五项原型缺陷处置（历史；D3 严格口径被 P19-10 修订）**：D1 按批转整款范围提示、D2 刷新丢范围、D3 预览与页头范围不一致、D4 跨仓净额遮缺口、D5 同日文件重名；正式实现必须按缺陷反例测试，不复制原型跳过提示/宽度假象。 | `STOCK_GROUP_V2_SPEC` §3.1；`frequent/FINAL_REVIEW.md` §一 |
| P17-4 | **C1 导出格式（历史；格式补充见 P19-10）**：截止库存 XLSX 默认三工作表（对账汇总/商品汇总/分仓明细）；旧 8 列单表保留 `layout=legacy` 入口至少一个批次；旧 API/E2E 断言不删（legacy 通过 + 新格式新增断言）；CSV 仍为 8 列明细+合计。 | `STOCK_GROUP_V2_SPEC` §5.5；`STOCK_PAGE_SPEC` §0.4/§0.5.3；本台账 P61-9 保留并标注 |
| P17-5 | **C2 业务商品编码**：取 `master_products.external_code`；缺失显示「未记录」；内部 `code` 不进导出/客户图；若业务坚持内部码，须用户书面批准并修订 P53-2。导出编码为文本，保留前导零。 | `P5_3_SPEC` §4.2；`P5_3_DESIGN` §3.6；`STOCK_GROUP_V2_SPEC` §5.9 |
| P17-6 | **C3 货主字段配置扩展（P19-5 补充 display 段，字段有效值规则不变）**：库存列表、客户图、截止库存 Excel 均受有效字段配置约束；有效值 = **全局 AND 货主**，只收紧不放宽；`name/model` 始终可见必填；三面分别受 `visible/searchable/exportable` 约束；不改库存键。 | `P5_3_SPEC` §4.2/§4.3；`P5_3_DESIGN` §3.6/§4；本台账 P53-2/P53-3 继续有效 |
| P17-7 | **C4 查询高级筛选（取代 P61-12 的不做项；P19-7 扩展综合搜索）**：查询页纳入待发/零库存/负库存/计划缺口/库龄/数量范围/最近变动/批次/等级/型号/外部码/清单搜索；保留旧参数、保存视图 `kind=stock`、列 key 与键盘/Peek/调整。 | `STOCK_PAGE_SPEC` §0.3/§0.5.2；本台账 P61-12 标「被 P17-7 取代」 |
| P17-8 | **C5 未盘/差异筛选（取代 P3B2B1-9、P3E-10、P64 十项的延期；P19-12 补充循环列表筛选）**：覆盖全仓盘点与循环盘点、聚合层与件重桶层；服务端分页前过滤；统计恒为整单；回写范围不变；盲盘未揭示不可查差异。**同仓仍只允许一张进行中循环盘点，不放开聚合层与桶层并行。** | `STOCKTAKE_SPEC` §5/§17/§19；`P3_0E_SPEC` §17；本台账 P3B2B1-9/P3E-10/P64-10 标注 |
| P17-9 | **C6 异常包重置**：重置/清空恢复默认日期与快捷条件，**保留当前状态页签**与 pageSize；全部页签才删除 `status`；不新增状态计数 API；有效包数/作废条数独立。 | `P3_0E_SPEC` §15.4/§15.5；本台账 P62-2 补充 |
| P17-10 | **C7 盘点新建补库存层（历史；指定商品上限由 P19-12 统一为 200）**：`/stocktakes/new` 补「聚合层/件重桶层」选择，与仓库、模式、范围联动；一张单只盘一层，仍暂停整仓；桶层强制明盘、只盘正余额实桶的完整桶键；冲突不得建单。 | `STOCKTAKE_SPEC` §4；本台账 P3B2B1-1 继续有效 |
| P17-11 | **C8 截止口径**：默认 `basis=auto` 按已入账流水重算；截止日命中关账期间末日时显示「关账版本 vN（快照）」并优先读快照；提供「按流水重算」切换；重算结果不得称「关账原件」；无快照回落重算并说明。 | `STOCK_PAGE_SPEC` §0.4；本台账 P3D-3；`P3_0D_SPEC` 关账快照 |
| P17-12 | **C9 截止组合筛选（P19-9/10 补充 cells/productCodes/型号候选/草稿禁导出）**：新增货主多选、仓库多选、型号多选、关键词、层范围、数量范围、仅负库存、汇总视角；全部写 URL；刷新/返回/分享不扩大范围；失效提示并禁导出；待确认仍不计合计/导出。 | `STOCK_PAGE_SPEC` §0.4/§0.5.3；`STOCK_GROUP_V2_SPEC` §5.4 |
| P17-13 | **C10 导出/预览版本令牌（历史；被 P19-10 修订为全明细覆盖+服务端全量预览）**：查询、汇总、预览、下载共用 `versionToken`；预览返回文件名/范围/行数/货主数；导出带令牌，过期或范围变化 409 `STOCK_AS_OF_STALE`；legacy 兼容不强制令牌，新格式 UI 必须携带。 | `STOCK_PAGE_SPEC` §0.4；`STOCK_GROUP_V2_SPEC` §5.5 |
| P17-14 | **跨搜索已选（历史；被 P19-3 修订为保留全部有效已选）**：选中行以稳定身份（仓库+货主+商品+层）保存在页面内存与同一路由会话；换搜索/翻页/返回不丢；失效行自动剔除并提示；批量/客户图只作用于仍有效且当前可见的交集，不改变库存；不把跨搜索选择当作导出范围，不新增「导出已选」接口。 | `STOCK_GROUP_V2_SPEC` §4.2/§5.2；默认处置待用户确认 |
| P17-15 | **客户图（历史；被 P19-4 修订默认范围/隐藏项/分行/字段/复制/拦截）**：前端浏览器 Canvas 生成 PNG；一次一个货主；范围 = 当前筛选或已选；字段白名单 = 名称/型号/业务编码/在库/待发/可发/仓库分布 + 有效可见可导出字段（≤10）；不自动发送；不新增服务端出图依赖/API/库；不显示内部码/UUID/货主编码。 | `STOCK_GROUP_V2_SPEC` §4.2/§5.9；`P5_3_SPEC` §4.2 |
| P17-16 | **跨仓缺口**：净可发为正仍显示「N 仓有缺口」；按仓/货主/商品格分别计算包/吨；汇总行与分仓抽屉均可下钻；缺口不用于跨仓调拨或直接扣减；概览顶部与查询/详情同步。 | `STOCK_GROUP_V2_SPEC` §3.1 D4/§4.1–§4.2；`STOCK_PAGE_SPEC` §0.5.2 |
| P17-17 | **两详情**：保留 4 KPI/7 列/件重桶/待发/最近 6 流水/当前页 CSV；计数失败 `total=null` + 「总数暂不可用」+ 重试，不用本页行数伪装总数；件重桶/待发 ≤200 + 明示截断；库龄色带分母含不可归龄；空态不显示无关流水，空文件禁用导出。 | `STOCK_MODULE_REDESIGN_PROPOSAL` §18；`STOCK_GROUP_V2_SPEC` §4.7/§4.8/§5.8 |
| P17-18 | **旧能力与旧断言保留**：legacy 8 列导出、旧 URL/参数、`kind=stock` 保存视图与列 key、详情返回、键盘、Peek、调整二次确认、旧测试均不删除；预计失效断言先登记证据再改；测试修改与产品改动同等评审。 | `STOCK_GROUP_V2_SPEC` §1.5/§6.2；`TEAM_TEST_GOVERNANCE` §23 |
| P17-19 | **P17 子批与提交**：P17-A 库存概览/查询/两详情（含客户图/字段配置/跨搜索已选/跨仓缺口）→ P17-B 截止库存（组合筛选/关账快照/三工作表/legacy/版本令牌）→ P17-C 全仓盘点 → P17-D 循环盘点 → P17-E 异常包台账 → P17-F 测试同步/独立验证 → P17-G 独立设计审计/组级 L3/收口。预计 **12–16 笔提交**；成员不自行提交；子批评审通过后再进入下一子批。 | `IMPLEMENTATION_PLAN` P17；`TEAM_TEST_GOVERNANCE` §23 |
| P17-20 | **未决问题默认**：legacy 保留期限、`external_code` 空/重复、截止快照命名、客户图版式、跨搜索失效规则、上月末对账口径等按 `STOCK_GROUP_V2_SPEC` §8 默认执行并标「待用户确认」；不得以默认绕过红线。 | `STOCK_GROUP_V2_SPEC` §8 |
| P17-21 | **状态与证据分离**：代码完成、构建通过、浏览器验证、生产验收分开记录；设计还原以 1440/1280 截图为验收依据；原型只作设计参考，不复制源码/模拟角色/内存读数/演示名称；不声称生产/设备验收。 | `STOCK_GROUP_V2_SPEC` §1.6/§7；`TEAM_TEST_GOVERNANCE` §18/§23 |
| P17-22 | **不新增依赖与不做项（历史；060 禁止由 P19-1/P19-11 修订为唯一 060）**：不引入新 UI 库/字体/图表库/服务端出图库；不做多租户/RBAC/审批、跨仓调拨/预占/在途、B9、PDA/小程序、历史迁移、060、生产写入、自动 merge/push。 | `STOCK_GROUP_V2_SPEC` §1.4；`AGENTS.md` 红线 |
| P17-23 | **执行/评审状态（2026-12-14 T12）**：`codex/p17-stock-redesign` @ `6fbc2574`（27 笔，相对基线 `88b75d9e` 161 文件/+19915/−2817，工作区干净）；11/11 页完成、24/24 规则 pass、设计审计 aligned 8 / acceptable deviation 3（low）/ principle gap 0；L0/build exit 0、API 定向 42/42、E2E 定向 46/46；T11/T29/T33 三轮 needs_revision → T28/T30/T31/T32/T34/T35/T36/T37 修复 → T38 受限第 4 轮 **pass**；残余 F-03R（accepted）、F-10/F-14…F-18/F-20（low）。**40/15/23/7、迁移 118/059、无 060、`apps/web/config/routes.ts`/`apps/api/src/routes.ts`/侧栏/权限点零 diff。未合并 master、未 push、未重建预览；生产/设备验收未做。** | [P17_ACCEPTANCE.md](P17_ACCEPTANCE.md)；`.local/p17-test-ledger.md`；`.local/p17-visual-audit.md` |
| P17-24 | **候选与组级 L3**：closeout docs（`P17_ACCEPTANCE.md` + `IMPLEMENTATION_PLAN` P17 + `PRODUCT_MASTER` + `PAGE_INVENTORY` + 本台账 + `TEAM_TEST_GOVERNANCE` §23）由队长提交到 `codex/p17-stock-redesign`，该提交即 **`P17_CLOSEOUT_SHA`**；verifier 必须在该 SHA 上执行一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）。**closeout docs 必须在候选 SHA 内；L3 通过后不得追加任何提交（含 docs）。** L3 失败须冻结/分类/隔离，修复落新 SHA 后重做完整 L3；不得只跑受影响 E2E 替代。L3 通过 ≠ FL 关闭 ≠ 可合并；合并/推送需用户明确批准。 | `TEAM_TEST_GOVERNANCE` §23；`P17_ACCEPTANCE` §8；`AGENTS.md` L3 纪律 |
| P17-25 | **L3 R1 结果与修复（2026-12-14 T42b）**：closeout 候选 `f7341140`（含 `docs/P17_ACCEPTANCE.md`）完整 L3 R1 **未通过**——单测 **1091/1084/7**、E2E 主 **634/4（共 638）**、目录 **22/0**。7 条单测失败 = 6 条测试陈旧（externalCode/「业务编码」表头/SQL 13→14）+ U7 产品回归（重复导出列期望 422 实际 202，`normalizeStockExportColumns` Set 静默去重）；4 条 E2E = 2 条测试断言/契约陈旧（shell 焦点、空态 mock）+ 2 条共享状态/数据阈值（P3-0c 日期时序、32 仓密度）。**T39 `e16fc47d` 恢复重复导出列 422 fail-closed + 5 个旧断言同步（5 文件 18/18、typecheck 0）；T39c `b94777aa` 修 shell 焦点/日期交互（12/12、repeat5 5/5）；T39b `d81752b3` 修空态 mock/密度视口相对（27/27、repeat5 5/5）**；修复后 HEAD `d81752b3`。**L3 R2 待修复后新候选 SHA（`P17_L3_R2_SHA`）执行；不写通过、未合并/未 push/预览未重建、生产/设备未验收；FL-09/FL-20 未关闭。** | [P17_ACCEPTANCE.md](P17_ACCEPTANCE.md) §5.4/§5.5/§8；`.local/p17-test-ledger.md` §18/§19；`TEAM_TEST_GOVERNANCE` §23.5 |
| P17-26 | **L3 R2 结果与 FL-09/FL-20 例外（2026-12-14 T45）**：L3 R2 代码候选 `90f51f7d`（父 `d81752b3`，含修复提交与 closeout docs）完整执行——单测 **1091/1091 pass**、E2E 主 **635 passed / 3 failed（共 638）**、目录 **22/22 pass**；**3 条失败均为既有 FL-09（`list-ux-a-resize` inbound/outbound，隔离 1/2）与 FL-20（`b6i4` outbound longtask>50ms，隔离 2/2）**；上轮 7+4 失败全部关闭。**L3 非全绿、不算通过，不得写「L3 通过/全绿」。用户 2026-12-14 选择 A：接受既有 FL-09/FL-20 环境/性能阈值例外，FL 保持 OPEN，不删除断言、不改 50 ms 阈值、不登记为已关闭；例外接受 ≠ L3 通过 ≠ 可合并，合并仍需用户另行明确批准。** 最终候选 = 本次 docs-only 提交后的 SHA（`P17_FINAL_CANDIDATE_SHA`，代码树与 `90f51f7d` 一致）；提交后不再追加任何提交（含 docs）。未合并 master、未 push、未重建预览；生产/设备/现场验收未做。 | [P17_ACCEPTANCE.md](P17_ACCEPTANCE.md) §5.6/§8；`.local/p17-test-ledger.md` §20.4；`.local/evidence/p17-l3-r2/`；`TEAM_TEST_GOVERNANCE` §23.5；FL 台账 FL-09/FL-20 |
| P17-27 | **合并、推送与预览（2026-12-14，用户明确批准）**：用户批准合并最终候选 `4b763662` 到 master 并 push/重建预览。已以 `--no-ff` 合并为 **`master 828b33d4`**（parents `88b75d9e` + `4b763662`），`origin/master` 同步；按 master 重建常驻预览（Web 5174 / API 4311，库 `maozhi_preview_ee33f6c8441a55c0`，账号来源为克隆演示账号）。**例外接受 ≠ L3 通过 ≠ FL 关闭**：L3 R2 原始数字为非全绿（仅既有 FL-09/FL-20），FL 保持 OPEN；未做生产/设备/现场验收。 | `IMPLEMENTATION_PLAN` P17；`P17_ACCEPTANCE` §5.6/§8；`AUDIT_FINDINGS` P17；`AGENTS.md` 合并纪律 |

## 库存组定稿还原与整改（P19，requirements 定稿 2026-12-14；**用户已批准开工（批次 P19；T1 完成）**；未实现/未构建/未浏览器验收/未生产验收）

基线 **`master d0626ed2`**（P17 已合并）；设计/交互/体验基准 `.local/evidence/stock-review/2026-12-13/final/index.html`；审查依据 `.local/evidence/stock-implementation-review/2026-12-14/{HANDOFF.md,REPORT.md,html-comparison/REPORT.md,html-comparison/index.html}`；施工合同 [P19_SPEC.md](P19_SPEC.md)；批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P19。**T1 只改 docs，不写产品/测试/迁移，不运行测试/构建，不 commit/push。** 迁移 **118/059 → 唯一 060**；页面计数保持 **40 path / 15 hideInMenu / 23 侧栏 / 7 报表**。**编号冲突已裁决（2026-12-14，用户选择 A）：报表分析组保留 P18（`.local/p18-work`，`codex/p18-reports`）；库存组整改使用 P19（本段/`P19_SPEC`/`P19_ACCEPTANCE`）；两批不再同名。**

| # | 决定 | 规格/落点 |
|---|---|---|
| P19-1 | **范围与不变量**：库存组 11 页定稿还原与整改（P0 数据/范围正确性、P1 定稿核心、P2 页面/密度/连续录入/重量）；基线 `master d0626ed2`；保持 **40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**，不新增 Web 路由（含隐藏）/侧栏/权限点/角色；不改库存身份/聚合/流水/写链/事务/幂等/审计；**唯一迁移 060**（通用显示方案版本/头表 + `stocktake_readings`/`cycle_count_readings` `weight_source`），不得另建 061；不新增依赖；P17 旧能力保留。 | `P19_SPEC` §1/§5.10；`IMPLEMENTATION_PLAN` P19；本台账 P19-15 |
| P19-2 | **验收基准与优先级**：以 2026-12-13 最终 HTML（SHA-256 `356CF268973AD38FAAC46029880FEE63B338F0CD20DB1B5C984710EC708E7275`）为页面设计/交互/体验基准，以 `DOMAIN_RULES`/正式确认规则为数据正确性基准；P0 数据/范围正确性、P1 定稿核心、P2 页面/密度/连续录入/重量；保留 P17 正式差异（真实角色/服务端分页/权限/关账/写事务/legacy），不以原型为由删除正式能力；原型演示数据/角色切换/模拟写入不进入产品。 | `P19_SPEC` §0/§2/§7 |
| P19-3 | **统一选择（修订 P17-14）**：表格勾选/全选/行尾加入已选统一为一个选择态；稳定身份 = 货主+仓库+商品+层（分行/桶行含底层行集合）；跨搜索/翻页/返回保留全部有效已选，不限于当前可见；出图/并排/按已选截止前经 `cells` 只读重核数量/字段权限/有效性，失效明确提示并剔除，不静默扩大/遗漏；有效零库存保留；不新增「导出已选」，导出仍按当前筛选/单家；已选 >200 分批读取/明确提示不截断。 | `P19_SPEC` §4.1/§5.2；`STOCK_GROUP_V2_SPEC` P19 修订 |
| P19-4 | **客户图（修订 P17-15）**：前端 Canvas PNG、不自动发送、不新增服务端出图 API/依赖；有已选默认已选、无已选当前筛选；按精确 owner+warehouse+product 组合汇总，不交叉组合；一次一货主，多货主显式选；默认隐藏货主名称/仓库/待发，可显式切换、默认在库/可切可发；支持按商品汇总/分仓/批号/等级/批号+等级/逐桶；字段按方案且受 `visible && exportable`；支持复制与保存（复制失败降级）；同名歧义/计划缺口/可发+无逐批依据/过长/多货主未选等阻止；零库存可出图；清单出图只含本清单。 | `P19_SPEC` §4.2/§5.2/§5.6；`STOCK_GROUP_V2_SPEC` §4.2 P19 修订 |
| P19-5 | **显示方案与 owner capability v2**：通用方案（管理员维护）存 060 `stock_display_plan_versions`/`heads`；逐货主覆盖存 owner capability `schemaVersion=2` 新 `display` 段，v1 继续可读并视同继承通用；库存与对比一列、客户图独立；字段含业务编码/品类/包装/包装颜色/打包带颜色/单位/动态属性；实时预览；有效字段 = 全局 AND 货主 ∩ 方案，只收紧不放宽；仓管员可临时调整自己的查询展示与客户图内容，不影响他人、不写公共方案、不突破字段权限；列设置/保存视图/localStorage 不受破坏；保存幂等/乐观锁/审计。 | `P19_SPEC` §4.3/§5.4/§5.5/§5.10；`P5_3_SPEC` P19 修订 |
| P19-6 | **分行取消单货主单商品限制**：`split=batch/grade/batch-grade/bucket` 可用于任意筛选/已选集合（多货主/多商品/跨仓）；服务端与前端同一分组键 `owner+product+warehouse+批次/等级/件重`，聚合层无批次行单列不推算，底层行去重，合计/账面不变；非法 split/层仍 422；旧单货主单商品 URL/验收保留。 | `P19_SPEC` §4.4/§5.2；`STOCK_GROUP_V2_SPEC` §4.2/§5.2 修订 |
| P19-7 | **综合搜索与统一生效条件**：列表/分仓/客户图/截止/清单共用归一化（NFKC、大小写、trim）与分词（逗号等 OR、空格 AND、精确整字段）；多字段含货主/仓库/品名/型号/业务编码/品类/包装/包装颜色/打包带颜色/单位/动态属性；不匹配内部 code/UUID/货主编码，受字段权限；粘贴多行转清单、命中高亮、唯一结果 Enter 加入已选；旧 `keyword/fragments/productList` 语义保留；修复 `169 3.3 re` 列表与图片规则不一致。 | `P19_SPEC` §4.5/§5.2/§5.6；`STOCK_GROUP_V2_SPEC` P19 修订 |
| P19-8 | **清单消歧与未解决阻断（历史；实现口径由 P19-18 校正为复用 GET /web/lists/stock 全量分页，不新增 list-resolve）**：新增只读 `POST /web/stock/query/list-resolve` 逐项返回全量候选（跨货主/多仓，不截断 200 行）、零库存单列；多候选必须选择或排除，缺项必须处理或排除，未解决阻止应用/合并/出图；去重/重叠只计一次；同码跨货主/同名不同款可区分；零库存不阻断。 | `P19_SPEC` §4.5/§5.3/§4.8；`STOCK_GROUP_V2_SPEC` P19 修订 |
| P19-9 | **按已选查截止与精确商品（历史；候选路径由 P19-18 校正为 /stock/as-of/model-options）**：已选栏「按已选查截止」只读进入 `/stock/as-of?cells=...`（精确 owner+warehouse+product 组合，≤200，去重），先只读复核再按生效筛选导出，**不新增导出已选**；批号/等级/桶/单层转整款须明确提示；截止新增 `productCodes` 精确过滤（003 不命中 1003），保留旧 `product` 模糊；新增只读 `/stock/as-of/model-options` 型号候选（按日期/货主/仓库，业务编码与库存，权限裁剪；原写法已由 P19-18 校正）；范围文本业务化。 | `P19_SPEC` §4.6/§5.6；`STOCK_PAGE_SPEC` P19 修订 |
| P19-10 | **截止草稿/令牌/预览/D3/Excel**：控件 draft≠applied 时显示「条件已变更，请先查询」并禁用所有下载；loading/失败/失效/版本不一致禁下载；`versionToken` 覆盖全筛选明细身份/包吨/展示字段/有效导出配置/口径，同合计换明细 409 `STOCK_AS_OF_STALE`；`export-preview` 服务端全量分组（含第 201 行同款）并返回范围/行数/款数/货主/文件名/token；单家只取当前筛选交集且文件不含其他货主；关闭单家预览后再次主导出先重新确认（严格 D3，P17 D3 窄口径被修订）；D1 全部下载入口按整款提示、D2 URL 恢复不扩大；Excel 三表/legacy/CSV 保留并补冻结/换行/加粗/醒目合计/静态值无公式，实际打开视觉验收。 | `P19_SPEC` §4.6/§5.6/§7.4；`STOCK_PAGE_SPEC` §0.4/§0.5.3 P19 修订 |
| P19-11 | **盘点重量建议/恢复/来源持久化（060）**：全仓盘点明盘聚合层默认按「系统吨÷系统包×实盘包」四舍五入到 100 克建议；手工改吨后改包数不静默重算；显式「恢复默认」重新折算；保存/返回 `weight_source=estimated|manual`（服务端校验 estimated 与公式一致；盲盘未揭示禁止 estimated，保持手填；揭示后不自动覆盖）；系统包=0/发现行/半包/桶层不折算；循环聚合层补恢复默认与来源；060 在 `stocktake_readings`/`cycle_count_readings` 增 `weight_source`；历史 NULL 不自动重算；文案改口径。 | `P19_SPEC` §4.7/§5.7/§5.10；`STOCKTAKE_SPEC` §11/§14/§17 P19 修订；`DOMAIN_RULES` §11 |
| P19-12 | **盘点上限/循环列表筛选/连续录入跨页**：新建盘点指定商品上限 **200** 统一前端（`maxCount`/文案）、契约、后端、OpenAPI；>200 拒绝/提示；循环盘点列表支持 `filter=all|unrecorded|changed`（可入高级筛选，服务端分页前过滤，整单统计不变，盲盘不泄露），详情筛选保留；全仓/循环/桶层连续录入保存后按整单未盘数量判断下一行，必要时自动切未盘筛选并取下一页，焦点移入；空值不保存/失败保留输入；21 行全仓与 51 行循环验证。 | `P19_SPEC` §4.7/§5.7/§6 A6/A11；`STOCKTAKE_SPEC` §4/§5/§17 P19 修订；`P3_0E_SPEC` §16/§17 P19 修订 |
| P19-13 | **其他页面与体验**：异常包登记前只读核对摘要+确认（取消保留草稿、不新增接口/假写入、权限/幂等/作废保留）；概览单货主留白优化、缺口下钻/双视角/构成/上月末保留；两详情双击互链/返回/统一选择、KPI 主副单位统一（在库/待发/可发一致，计划缺口标包吨）、计数失败/截断保留；查询 1280≥5 行、1440≥7 行（优化目标 6/9），修复 1280 控件重叠/可发遮挡，品名/完整型号/业务编码同列分行、动作收拢，不删功能。 | `P19_SPEC` §4.9/§6/§7；`STOCK_PAGE_SPEC` P19 修订；`STOCKTAKE_SPEC` P19 修订 |
| P19-14 | **零库存与状态语义**：零库存是有效查询结果（数量确认 0），允许明确选择、核对、客户图显示 0、按已选截止列明无余额；与未找到、无法核验/计数失败、待选择、已排除、失效/无余额行分别表达；未找到与多候选未解决阻止应用/出图/合并，零库存不阻断；不得把缺项当零库存或伪造 0。 | `P19_SPEC` §4.8/§6 A9；`DOMAIN_RULES` |
| P19-15 | **P17 条款修订清单（保留历史）**：P17-3（D3 严格化）、P17-4（Excel 格式）、P17-6（display 补充）、P17-7（综合搜索）、P17-8（循环列表筛选）、P17-10（200 上限）、P17-13（令牌/预览）、P17-14（选择改为全部有效已选）、P17-15（客户图默认/隐藏/分行/字段/复制/拦截）、P17-22（允许唯一 060）在台账标注被 P19 修订/取代并保留原文；`STOCK_GROUP_V2_SPEC` §4.2/§5.2/§5.4/§5.5、`STOCK_PAGE_SPEC`、`STOCKTAKE_SPEC`、`P3_0E_SPEC`、`P5_3_SPEC` 按 `P19_SPEC` §4 修订并保留旧文。 | `P19_SPEC` §4.10；本台账各旧行；各规格 P19 修订段 |
| P19-16 | **验收矩阵与门禁**：P0/P1/P2 逐项对照矩阵 + 22 组 + 两份 REPORT 全覆盖；同样本 3 款 4 行 89 包 26.8540 吨/移除后 3 款 3 行 76 包 22.9140 吨、003 vs 1003、26A-101 21 件/6.9604、清单多候选/缺项、201 行、批号等级与导出/图片一致、同合计换明细 409、21/51 跨页未盘、重量建议/手改/恢复、多货主继承/操作员临时/第三家动态属性/零库存/长型号/大数据量/跨页/条件失效/异常恢复落到 API/单测/E2E；保留 P17 已交付能力；子批不跑完整 test/E2E，组末一次完整 L3；设计审计在 L3 前；FL-09/FL-20 例外不自动作为 P19 合并授权；合并/推送需用户明确批准。 | `P19_SPEC` §6/§8；`P17_ACCEPTANCE` 兜底引用 |
| P19-17 | **执行门禁与停止报告**：T1 只改 docs，**用户已批准开工（批次 P19；T1 完成）**；实现中若需 060 之外迁移/列/表、新增 Web 路由/侧栏/权限/角色、引入新依赖、废弃既有业务要求、规则冲突无法裁定、或与并行批次（报表组 P18 编号已协调）发生合同/迁移冲突，立即停下报告队长；不自行 commit/push；原型演示/角色切换/模拟写入不进入产品。 | `P19_SPEC` §1.4/§8；编号裁决见 P19 头部 |

| P19-18 | **T7 findings 登记与处理结论（2026-12-15 T13，用户授权仅校正规格/台账；不新增接口、不改代码、不写通过）**：①**F-02（中）**：T7 发现原规格要求新增只读 `POST /web/stock/query/list-resolve`，实际未交付（`apps/api/src/features/web-lists/router.ts` 无此路由、后端无实现；Web T4 改用 `GET /web/lists/stock` 的 `searchText/searchExact` 多轮全量分页逐项解析，`apps/web/src/features/stock/query-list-search.tsx` 以 `pageSize=200` 循环至行数达到 `total` 或不足一页，再按货主+商品归并候选；`STOCK_LIST_ITEM_INVALID` 未使用；`POST .../list-resolve` 返回 401/404）。用户授权按实现校正、**不新增接口/不改代码**；理由：现有列表 API 已能在服务端按综合搜索规则全量逐项匹配，避免新增只读接口与第二套匹配/分页实现漂移；功能口径（多候选/缺项/零库存/权限裁剪/去重/未解决阻断/服务端全量匹配）保留并同步 `P19_SPEC` §3 P0-06/P0-15/P1-08、§4.5、§5.3、§5.7、§5.9、§6 A4/A9；验收不再要求 `list-resolve` 路由。②**F-03（低）**：原规格 `/stock/as-of/models` 与实现/E2E 的只读路径 `/stock/as-of/model-options`（`apps/api/src/features/stock/as-of-router.ts`、`as-of-models.ts`）不一致；实际功能（真实候选、pendingOnly、权限裁剪、未来日期 422）已由 T5/E2E 覆盖；按实现统一规格（§5.6、P1-06、§6 A2 等），**不保留错误路径**；不新增通过结论。③**F-01（中，修复中、未关闭）**：`parseStockCells` 把 HTTP 重复 `cells` 参数（3 个字符串项）整体误当单个三元组，导致列表返回 0 行/missing、截止返回 absentCells；Web 当前只发单个 JSON 数组故主路径不受影响，API/E2E 测试均用 JSON 数组未覆盖重复参数；处理结论：**修复中，不写通过**，修复后须补重复参数 3 项与 JSON 数组两种形式回归再复验。④**L-01（低残余，Excel 换行修复、未关闭）**：导出三表 B3「有效范围」为超长单行、单元格未设 wrap/行高，LibreOffice 渲染/打印可能超出列宽或页边截断（表头/商品表格型号换行与加粗已具备；不影响数据正确性/静态值）；处理结论：纳入 Excel 换行修复项（合并换行或缩短范围说明行），修复/复验前保持残余、不写通过。**本节只登记 T7 发现与处理结论：T7 仍在滚动验证、E2E/L3 未完成，F-01/F-02/F-03/L-01 均不得写成已通过；060 与全部不变量不变；本 T13 只改 `docs/P19_SPEC.md` 与 `docs/DECISION_LOG.md`，未写产品/测试/迁移，未 commit/push。** | `P19_SPEC` §3 P0-06/P0-15/P1-06/P1-08、§4.5、§5.3、§5.6、§5.7、§5.9、§6 A2/A4/A9、§9；`.local/p19-test-ledger.md` §6；本台账 P19-8/P19-9（历史原文保留并标注校正） |
| P19-19 | **T8/T11 needs_revision 登记、修复分域与验收口径变更（2026-12-15 P19-T29，按用户要求；不写通过、不写合并授权）**：① **T8 独立评审 needs_revision**（2 high + 7 medium + 3 low）：F-01 只看已选→页头查截止丢 cells、F-02 客户图当前筛选多货主只取当前页（high），F-03…F-09、L-01…L-03；由 T22 修复、T23 复审，本规格不声称已关闭。② **T11 独立 UI/UX 设计还原评审 needs_revision**（对象 `f77467b3`/产品 UI `796d0d40`；6 medium + 2 low，无 blocker/high；报告 `.local/p19-design-audit.md`）：F-DR-01 查询表头省略（两个「库存…」/待发（…/可发（…）、F-DR-02 首屏「多选商品」点选无效、F-DR-03 截止型号候选弹层裁切（编码/仓库数/包吨不可见、1003 无候选仍列已选 003）、F-DR-04 型号候选多选仅按 `productCode` 去重/取值、同款跨货主丢货主身份、F-DR-05 盘点列表 1280 内滚 136px 固定操作列遮挡状态/作废摘要、F-DR-06 客户图微信可读性不成立（390px 下正文约 5–6px，T7「仍易读」无证据）、F-DR-07 循环详情货主列 96px ellipsis 截断（low）、F-DR-08 首次勾选结果表下移 104px（low，同 T8 L-03）。③ **修复分域**：F-DR-01/02/06/08 → T24（Web 查询；F-DR-08 已含 T22）；F-DR-03 → T28（Web 截止）；F-DR-04 → T26（API `ownerProducts`）+ T28（Web 截止）；F-DR-05/07 → T29（Web 盘点/循环）；（队长原始合同将 web-asof 修复记作 T27，实际任务为 T28、Web 盘点/循环为 T29；以任务清单为准）。④ **用户要求（客户图可读性设计变更，F-DR-06）**：不再以「点开放大」代替验收；改为**可执行验收**——客户图按微信聊天约 390px 宽显示时正文与品名/型号/业务编码（若显示）/包数/吨数/合计/批号等级等关键字段**有效字号 ≥10px**（有效字号 = Canvas px × 390 ÷ 逻辑宽），允许调整逻辑宽/字号/版式；保留 2x PNG、单货主、默认隐藏货主/仓库/待发、在库/可发、分行、字段方案、复制/保存、拦截与 26A-101 21 件/6.9604 吨、3 款 76 包 22.9140 吨；不新增依赖/服务端出图 API；撤回 T7「微信聊天窗口缩放后仍易读」结论；未在真实微信客户端验证不得写实测通过。⑤ **验收口径变更（F-DR-04）**：截止新增 `ownerProducts`（「货主+商品」成对精确条件，JSON 数组/重复参数，≤200，超限/格式非法 422，SQL 成对匹配、不产生 owner×product 笛卡尔组合；纳入 versionToken/范围说明/预览/导出）；型号候选按「货主+商品」身份返回、去重、展示（品名/型号/业务编码/货主/仓库数/包吨）与应用；`productCodes`/旧 `product` 模糊保留。⑥ **规格同步**：`P19_SPEC` §3 P0-09/P1-04/P1-06、§4.2 第 11 条、§4.6、§5.6、§6 A1/A2/A8/A15、§7.2、§7.4、§7.5、§9 已更新；新增 §7.5 T11 findings 处置表与五类标记修订（`/stock/query` F-DR-01/02/06/08、`/stock/as-of` F-DR-03/04、`/stocktakes` 1280 F-DR-05、`/cycle-counts/:id` low F-DR-07）。⑦ **残余/证据边界**：真实微信客户端未用（390px 等比模拟 + 实际 PNG 回读）；原生 Excel 未安装（LibreOffice 渲染 + openpyxl/ExcelJS 回读）；显示方案无专门 E2E（API + 浏览器冒烟）；operator 临时 UI 调整未 E2E；T20 cleanup `try/catch+warn` 为可评审点。**T8/T11 及 F-DR-01…08 均未关闭；不写通过、不写「微信可读达标」、不写合并授权；用户未批准合并/推送。本 P19-T29 只改 `docs/P19_SPEC.md` 与 `docs/DECISION_LOG.md`，未改产品/测试/迁移，未 commit/push；060 与全部不变量不变。** | `P19_SPEC` §3 P0-09/P1-04/P1-06、§4.2/§4.6/§5.6、§6 A1/A2/A8/A15、§7.2/§7.4/§7.5/§9；`.local/p19-design-audit.md`；本台账 P19-18 |
| P19-20 | **P19 执行/候选/编号裁决与收口（2026-12-15 T9，docs-only；不写通过、不写合并授权）**：① **执行状态**：批次 P19，基线 `master d0626ed2`，分支 `codex/p19-stock-remediation`，产品/最终代码 SHA **`6ca3ad7d`**（工作区干净；提交链 29 笔 `0bea5164`…`6ca3ad7d`）；**迁移 120 文件（60 up + 60 down）/最新 `060_display_scheme`**（059 后仅 060）；**40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**；`routes.ts`/侧栏/权限点/写链/审计口径相对基线零 diff（新增 admin 配置审计 `stock.display_plan.save` 与 owner capability `display` 段除外）；无新依赖/UI 库/字体/服务端出图；读接口零写入（13 端点指纹不变）；P17 旧能力/24 项规则保留。② **验证/评审**：T8 needs_revision → T22/T24/T26/T28/T29/T31/T32/T33/T34/T36 修复 → T23 **pass**（残余 R-01 low）；T11 needs_revision → T25 R2 needs_revision（唯一 R2-01 low）→ T34 修复 → T35 R3 **pass**（绑定 `6ca3ad7d`：11 页 9 aligned/2 low/0 principle gap；R2-01/T36 关闭；T11 8/T8 13/T7/T30 未回退）；T37 增量 **pass**（无 findings；独立 11 E2E + preflight 0）；T30 r2（`6350f7cf`）L0/build exit 0、API 合同 42/42 + 其余 23/23、060 up/down/再 up ok、完整基线主 88/87（1 fail 为 T29 测试自测，T31 修）、扩展 45/44（T31/T33 修）、最终定向 stocktake 7/7、cycle-count-detail 5/5、stock-three-pages 32/32、stock-aging 4/4；T33 组合 36/36；T34 2 passed；T36 4+3 passed。**组级 L3 尚未执行（T10 待跑完整 test + 完整 E2E，主/目录分别）**。③ **关闭/残差**：P0/P1/P2 **32/32 关闭**；T8 13 项（F-01…F-10/L-01…L-03）与 T11 8 项（F-DR-01…F-DR-08）全部关闭；22/22 组 HTML 对照覆盖。残差 low/边界：密度 8/5（硬门槛 7/5 达、优化 9/6 未达，样本差异）、1280 查询 18px 内滚、截止 1280 KPI 2×2、详情包主吨副、概览最近变动 y=1071、候选长标签 CSS 省略、T23 R-01 测试覆盖、T20 cleanup、T37 观察（共享 clone seed 缺 S9002 journal，夹具缺口非产品）；**未独立/未验**：真实微信客户端（仅 390 模拟+PNG 回读）、原生 Excel（用 LibreOffice）、长图安全高度、写入态/异常有数据/显示方案服务端保存；生产/设备/现场验收未做。④ **候选与冻结**：closeout docs（`P19_ACCEPTANCE`、`IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`AUDIT_FINDINGS` P19、`PAGE_INVENTORY`、`TEAM_TEST_GOVERNANCE` §24、`P19_SPEC` 状态、本行）提交后形成 **`P19_FINAL_CANDIDATE_SHA`**（代码树与 `6ca3ad7d` 一致）；T10 在该 SHA 上执行一次完整 L3；**L3 通过后不追加任何提交（含 docs）**；失败按 `TEAM_TEST_GOVERNANCE` §24 冻结/分类/隔离、新 SHA 完整重做。⑤ **编号裁决与 P18 协调**：2026-12-14 用户选择 A——报表分析组保留 **P18**（`.local/p18-work`，`codex/p18-reports`，`DECISION_LOG` P18-1…P18-15，不建 060），库存组整改使用 **P19**；两批不再同名；**P18 尚未回复**；建议 **P18 先合并、P19 再 rebase 后做组级 L3**（L3 候选须基于最终 rebase 后 SHA；若 P18 先合并影响本分支，按新 SHA 重做 L3，不得只跑受影响 E2E 替代）；迁移 060 仅本批使用。⑥ **测试环境备注**：`npx tsx --test` 偶发 tsx 缓存/子进程失败（exit 1 无输出），加 `--no-cache` 稳定通过，L3 前建议稳定 shell 复跑留档；组合命令曾受 `stock-aging-summary` 保存列偏好未恢复影响（T30-F6，T33 已加恢复/清理，组合 36/36）。⑦ **纪律**：**未合并 master、未 push、预览未重建；L3 未执行，不写 L3 通过；合并/推送/预览需用户明确批准；P17 FL-09/FL-20 等既有例外不构成 P19 合并授权；不写「微信可读实测通过」**。本 T9 只改 docs，未写产品/测试/迁移，未 commit/push。 | [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md)、[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P19、[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §24；`.local/p19-test-ledger.md`、`.local/p19-design-audit.md`、`.local/p19-visual-audit.md`、`.local/review-t8/`、`.local/review-t23/`、`.local/review-t37/`；本台账 P19-19 |
| P19-21 | **P18 合并、P19 合入 master 与合并后候选/环境备注（2026-12-15 T38，docs-only；不写通过、不写合并授权）**：① **P18 已合并 master**：报表分析组以 **`master 2a73e1b2`** 合并（parents `d0626ed2` + `03f910fe`），P18 L3b 通过——单测 **1101/1101**、主套件 **656/656**、目录套件 **22/22**；证据 `.local/evidence/p18-l3b/`；P18 原段落保留（本行不覆盖/不改写 P18 结论）。② **P19 合入 P18 master**：`codex/p19-stock-remediation` 已合并 `master 2a73e1b2` 为 **merge `674f5d39`**（parents `da0f5ccb` + `2a73e1b2`；工作区干净）；冲突仅 3 处——`docs/IMPLEMENTATION_PLAN.md`、`docs/PAGE_INVENTORY.md`（保留 P18 + P19 两段）与 `docs/api/openapi.json`（合并后重新生成）；合并后 `.umi` 陈旧，经 `npm run setup -w @wms/web` 重新生成 `.umi` 后 `check:preflight`/`build` 通过。③ **候选与 L3**：T10 在旧候选 `da0f5ccb` 上完整单测 **1111/1111**，因 P18 合并/合入改变代码树，**旧候选与 1111/1111 不作最终**；新候选 **`P19_FINAL_CANDIDATE_SHA`** = 本次 T38 closeout docs 提交后的 SHA（**代码树与 merge `674f5d39` 一致**）；P19 组级 L3 待 T10 在新候选上重跑一次完整 test + 完整 E2E（主/目录分别）；**不写 L3 通过**；L3 通过后不追加提交（含 docs）。④ **不变式**：迁移 **120 文件/最新 060**；**40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**；P19 未合并 master、未 push、预览未重建（当前主预览进程已退出，**4311/5174 无监听**）。⑤ **测试环境备注**：`.umi` 陈旧须 `npm run setup -w @wms/web` 重新生成后再 preflight/build；`npx tsx --test` 偶发 tsx 缓存/子进程失败，加 `--no-cache` 稳定通过；组合命令须恢复 `stock-aging-summary` 保存的列偏好（T33 已加清理）；L3 前清 4313/5176/4312/5175 与 `maozhi_test_*`。⑥ **纪律**：P19 合并/推送/预览需用户明确批准；P17 FL-09/FL-20 例外不构成 P19 合并授权；合并后若再改产品/测试/迁移须新 SHA 重做完整 L3。本 T38 只改 docs，未写产品/测试/迁移，未 commit/push。 | [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md) §5.2/§8/§10；[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P19；[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §24；`.local/evidence/p18-l3b/`；本台账 P19-20 |
| P19-22 | **L3 R2 结果、T39/T40/T41 测试修复与用户批准第 3 次 L3/FL-09 例外（2026-12-15 T42，docs-only；不写 L3 通过、不写合并授权）**：① **L3 R2（合并候选 `fe2fa290`，第 2 次 L3）未通过**：完整 `npm run test` **1121/1121** exit 0；完整 `npm run test:e2e` 主套件 **686 tests：680 passed / 6 failed（4994.7s）**、目录套件 **22/22（381.7s）**；总 exit 1 → **L3 未通过**（本 SHA 未重跑完整套件；旧候选 `da0f5ccb` 单测 1111/1111 仅历史）。② **6 失败分类/隔离**（同 SHA、`workers=1`、`retries=0`、独立临时库；仅缩小复现）：`cycle-counts-schedule.spec.ts:102` 与 `:360`（共享状态/时序；整 spec 单跑 3/3）、`list-ux-a-resize.spec.ts:50`（既有 FL-09，52ms 长任务，**保持 OPEN**）、`stock-as-of.spec.ts:1403`（测试/时序；单用例 1/1、`--repeat-each=5` 5/5）、`stock-three-pages.spec.ts:1320`（共享状态/测试顺序；整 spec 单跑 33/33）、`web-lists.spec.ts:40`（测试漂移；孤立 1/1 确定失败）；**无新增产品缺陷被证明**；失败冻结 `.local/evidence/p19-l3/merged/`。③ **测试侧修复（无产品改动）**：**T39 `b02b1639`**（cycle-counts-schedule 稳定选择器/主数据检索；cycle counts 3/3、组合 22/22）、**T40 `0412b6cb`**（web-lists+stock-three-pages 选择栏断言/主数据隔离；41/41）、**T41 `50d8de53`**（stock-as-of 等待型号候选布局弹层稳定；27/27、单用例 repeat5 5/5）；仅 `tests/e2e/`，未删/未放宽断言，无 sleep/retries/fixme。④ **用户 2026-12-15 决定**：批准**第 3 次完整 L3（预算例外）**；若仅剩既有 **FL-09**，按既有例外记录原始数字、**不写全绿**、FL 保持 OPEN、候选可交付；若出现新产品/确定性缺陷则停下报告。**例外接受 ≠ L3 通过 ≠ FL 关闭 ≠ 可合并。** ⑤ **候选**：`P19_FINAL_CANDIDATE_SHA` = 本次 T42 closeout docs 提交后的 SHA（**代码树与 `50d8de53` 一致**，含 P18 合并代码 + T39/T40/T41）；T10 在该 SHA 执行第 3 次完整 test + 完整 E2E（主/目录分别）；**L3 R3 待执行，不写 L3 通过**；L3 通过后不追加提交（含 docs）。⑥ **不变式/纪律**：迁移 **120 文件/最新 060**、**40/15/23/7**、P18 段落保留；P19 未合并 master、未 push、预览未重建（主预览进程已退出，4311/5174 无监听）；合并/推送需用户明确批准，FL 例外不构成 P19 合并授权。本 T42 只改 docs，未写产品/测试/迁移，未 commit/push。 | [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md) §5.2/§8/§10；[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P19；[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §24；`.local/p19-test-ledger.md` §9；`.local/evidence/p19-l3/merged/`；本台账 P19-21 |
| P19-23 | **第 3 次 L3（R3）结果、用户 FL-09 例外与 P19 最终候选（2026-12-15 T44，docs-only；不写全绿、不写合并授权）**：① **L3 R3（候选 `ae1f5e2b`，第 3 次完整 L3，代码树 `50d8de53`，合并态）**：完整 `npm run test` **1121/1121 exit 0**；完整 `npm run test:e2e` 主套件 **686 tests：684 passed / 2 failed / 0 flaky（4899.6s，exit 1）**、目录套件 **22 tests：22 passed（403.3s，exit 0）**；合计 706/708 passed、2 failed，**`test:e2e` 退出码 1，原始数字非全绿**。② **仅有的 2 项失败均为既有 FL-09**：`list-ux-a-resize.spec.ts:50` inbound 长任务 **56ms**、outbound 长任务 **60ms**（期望空数组）；**FL-09 保持 OPEN、不关闭**；**FL-20 本轮通过（不关闭）**；**无新增产品/确定性/共享状态失败**；T39/T40/T41 修复在完整默认顺序生效（cycle-counts-schedule 80/81/82、web-lists:40 四个 kind、stock-three-pages:1320、stock-as-of:1403 均通过）；R2 的 `reports-ledger:124` 人工顺序失败未在完整默认顺序出现。③ **用户 P19-22 例外已批准**：仅剩既有 FL-09 时按既有例外记录原始数字、**不写全绿**、FL 保持 OPEN、候选可交付、**不自动合并**；出现新产品/确定性缺陷则停下报告。**例外接受 ≠ L3 全绿 ≠ L3 通过（不写「L3 通过」）≠ FL 关闭 ≠ 可合并。** ④ **最终候选**：`P19_FINAL_CANDIDATE_SHA` = **本次 T44 closeout docs 提交后的 SHA**（**代码树与 `50d8de53` 一致，代码未变**；含 P18 合并代码 + T39/T40/T41 测试修复 + T42/T44 docs）；L3 R3 候选 `ae1f5e2b`（T42 docs）已完成第 3 次 L3；未自动第 4 次。⑤ **不变式/纪律**：迁移 **120 文件/最新 060**、**40/15/23/7**、P18 段落保留；P19 未合并 master、未 push、预览未重建（主预览进程已退出，4311/5174 无监听）；**合并/推送/预览需用户明确批准**，P17 FL-09/FL-20 例外不构成 P19 合并授权。L3 R3 证据 `.local/evidence/p19-l3-r3/`、台账 `.local/p19-test-ledger.md` §10。本 T44 只改 docs，未写产品/测试/迁移，未 commit/push。 | [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md) §5.2/§8/§10；[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P19；[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §24；`.local/p19-test-ledger.md` §10；`.local/evidence/p19-l3-r3/`；本台账 P19-22 |
| P19-24 | **P18 收尾 docs 并入 P19 分支与最终候选（2026-12-15 T45，docs-only；不写通过、不写合并授权）**：① **master 状态**：P18 merge `2a73e1b2` 后新增 P18 收尾 docs **`efcfbf20`**（docs-only，改 `P18_ACCEPTANCE`/`P18_SPEC`/`E2E_FLAKE_LEDGER`/`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PAGE_INVENTORY`/`PRODUCT_MASTER`）；**master 现为 `efcfbf20`**。② **并入 P19 分支**：`codex/p19-stock-remediation` 已合并 master `efcfbf20` 为 **merge `f7e5a794`**（parents `7f4681cd` + `efcfbf20`）；冲突仅 `docs/IMPLEMENTATION_PLAN.md`、`docs/PAGE_INVENTORY.md` 两处文档，已保留 P18 + P19 两段；**代码树仍 `50d8de53` 未变**；工作区干净。③ **L3 R3 绑定不变**：第 3 次 L3（候选 `ae1f5e2b`，代码树 `50d8de53`）结果仍绑定该代码树——完整单测 **1121/1121 exit 0**；E2E 主 **684/686（仅既有 FL-09：`list-ux-a-resize` inbound 56ms、outbound 60ms；4899.6s，exit 1）**、目录 **22/22（403.3s，exit 0）**；**不写全绿**；按用户 P19-22 例外候选可交付、不自动合并；FL-09 保持 OPEN、FL-20 本轮通过不关闭；P18 收尾 docs 为 docs-only，不改变 L3 结论。④ **最终候选**：`P19_FINAL_CANDIDATE_SHA` = **本次 T45 closeout docs 提交后的 SHA**（**代码树与 `50d8de53` 一致，代码未变**）；未合并 master、未 push、预览未重建——**当前 4311/5174 由 P18/master 预览进程 PID 5332 占用（branch=master、head=`efcfbf20`），非 P19；本批未重建预览**。⑤ **不变式/纪律**：迁移 **120 文件/最新 060**、**40/15/23/7**；P18 段落与 P18 收尾状态保留；**合并/推送/预览需用户明确批准**，P17 FL-09/FL-20 例外不构成 P19 合并授权；L3 R3 后不追加代码/测试/迁移提交；本 T45 只改 docs，未写产品/测试/迁移，未 commit/push。 | [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md) §1/§5.2/§8/§10/§11；[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P19；[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §24；[PAGE_INVENTORY.md](PAGE_INVENTORY.md)；[P19_SPEC.md](P19_SPEC.md) 状态；本台账 P19-23 |
| P19-25 | **P19 合并 master `dca16a9a`、推送与预览状态（2026-12-15 T46，docs-only；不写 L3 全绿）**：① **合并**：用户批准第 3 次 L3 与 FL-09 例外（P19-22）后，P19 最终候选 `94d89937`（代码树 `50d8de53`）以 **`--no-ff` 合并 master `dca16a9a`**（parents `efcfbf20`（P18 收尾）+ `94d89937`）；**`origin/master` 已同步 `dca16a9a`**；P18 合并 `2a73e1b2` 与收尾 `efcfbf20` 保留；P19 合并提交 `merge: P19 stock group remediation (11 pages; FL-09 exception)`。② **L3 R3 记录不变**：单测 **1121/1121**；E2E 主 **684/686（仅既有 FL-09：`list-ux-a-resize` inbound 56ms、outbound 60ms；exit 1）**、目录 **22/22**；**不写全绿**；FL-09 保持 OPEN、FL-20 本轮通过不关闭；按 P19-22 例外合并。③ **收口 docs 流程**：当前分支 `codex/p19-merge-closeout`（基于 `dca16a9a`）；本次合并后收口 docs 提交后以 `--no-ff` 合入 master（仅 docs，不改代码/测试/迁移）；**L3 R3 结果仍绑定代码树 `50d8de53`**。④ **预览**：**常驻预览待按最终 master 重建**（4311/5174；替换当前 P18/master 预览进程 PID 5332；重建结果由队长执行后登记；旧 P18/master 预览不作为 P19 验收证据）。⑤ **不变式/边界**：迁移 **120 文件/最新 060**、**40/15/23/7**、routes/侧栏/权限零 diff、无新依赖/新路由/新权限/写链变更；**生产/设备/现场验收未做**；全部残余/边界（密度 8/5、1280 18px 内滚、真实微信未验、原生 Excel 用 LibreOffice、长图安全高度等）保留。本 T46 只改 docs，未写产品/测试/迁移，未 commit/push。 | [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md) §1/§8/§10/§11；[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P19；[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §24；[AUDIT_FINDINGS.md](AUDIT_FINDINGS.md) P19；本台账 P19-23/P19-24 |

## 入出库 v4（P15，requirements 定稿，2026-12-13；**L3 R2 仅余既有 FL-09，按用户批准的 FL-09 例外合并 master `a6abaa89` 并 push；FL-09 保持 OPEN**）

按 `.local/evidence/io-20261213/DEEP-REVIEW.md`（2026-12-13 深度复查，109 行，逐项诊断 + 源码行号）与同目录 `REPORT.md` 收口入出库 7 个页面。基线 **`master a5b5cd78`**（P14 已收口），分支 `codex/p15-inbound-outbound-v4`（收尾分支 `codex/p15-closeout`），迁移最新 **059**、**本批无迁移**。规格 [P15_SPEC.md](P15_SPEC.md)；页面版式 [PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md)「入出库 v4 P15 最终态」；交互 [WEB_UX_SPEC.md](WEB_UX_SPEC.md) §14.18；表单旧顺序 [INBOUND_OUTBOUND_LIST_REDESIGN.md](INBOUND_OUTBOUND_LIST_REDESIGN.md) §7.9.5（已废弃）；计划 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P15。**收口（2026-12-13）：实现 81 tracked + 3 新增、+2253/−609（提交 `77c13383`）；独立验证 L0/build exit 0、定向 16 spec 72 passed；复审 verdict=pass（RV-01…RV-04 已关闭，RV-05 为已接受 residual）；组级 L3 R1（`77c13383`）主套件 601/608、R2（`ce249fa8`）606/608（仅剩既有 FL-09 58/61 ms），单测 1057/1057、目录 22/22；按用户批准的 FL-09 例外合并 master `a6abaa89` 并 push；验收见 [P15_ACCEPTANCE.md](P15_ACCEPTANCE.md)。**

| # | 决定 | 规格/落点 |
|---|---|---|
| P15-1 | **范围与不变量**：只改 `/inbound/new`、`/outbound/new`、`/outbound/:id/edit`、`/inbound/:id`、`/outbound/:id` 的版式与信息顺序，并修列表预览/清点工作台/作业清单/列表行/详情的有效量同源与十项组件缺陷。**Web+API 只读修复**：`apps/api` 只允许修 §4 同源读模型缺陷，`packages/contracts` 无行为变更；**无迁移**（059 不动）；保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**；不新增路由/侧栏/权限点，不改库存写链、确认口径、审计口径、列偏好 key、保存视图 schema；不引入新 UI 库/字体；列表信息架构结论不变（入库 A / 出库 B）。 | `P15_SPEC` §1/§6；`PAGE_REDESIGN_SPEC` P15「验收与不做」 |
| P15-2（**部分已废弃（自 2026-12-17 用户确认 P21 起生效）；被 P21-5/P21-6 取代**） | **B 信息顺序（表单）**：三张表单改为「往来方/运输主体（货主、客户、仓库、送货人/收货人、车牌）→ 商品明细 → 补充信息」。补充信息收纳业务日期、单据类型、柜号、随货单号、备注、合同号、自定义字段；**默认折叠**，**有用户已填值（含编辑回填/草稿恢复/模板带入/自定义字段有值）或该区校验错误/422 定位时自动展开**，展开后不自动收起；**折叠不丢值**（提交 payload 与展开态一致）；折叠区必填错误必须能触发并自动展开；默认业务日期不算「已填值」。**取代 `INBOUND_OUTBOUND_LIST_REDESIGN` §7.9.5 与 `P8F-1` 的「单据信息 → 货主与仓库 → 商品明细」顺序（旧行标已废弃，历史保留）**；三列/两列、行号、吸底合计、唯一主操作、草稿/提交锁继续生效。**【2026-12-16 P21 修订（2026-12-17 用户确认生效）：柜号从补充信息移出、置于车号旁常驻；删除补充信息中的柜号输入/摘要/自动展开触发；入出库单据车辆字段统一「车号」；其余 B 顺序、折叠、草稿/提交锁与校验规则继续生效；本行历史原文保留】** | `P15_SPEC` §2/§10；`PAGE_REDESIGN_SPEC` P15/P21；`WEB_UX_SPEC` §14.18/§14.19；P21-5 |
| P15-3 | **B 信息顺序（详情）**：两页详情先显示**完整往来方 + 有效数量 + 本次动作**，再明细，最后折叠单据元信息/操作记录/审计。**入库详情固定六列改业务宽度自适应**——货主与仓库可同时完整显示、长值换行不截断；1280 单栏。危险动作（作废/撤销/数量更正/业务日期更正/短关）仍只在「更多」+ 二次确认，**唯一吸底主操作不变**（不新增第二主按钮、不把确认搬进折叠区）；操作记录常显 3 条 + 查看全部。 | `P15_SPEC` §3；`PAGE_REDESIGN_SPEC` P15「详情」；`WEB_UX_SPEC` §14.18 |
| P15-4 | **几何（唯一判据，1280×800）**：第一行商品输入 top **≤ 520px**、bottom **≤ 700px**；吸底栏占位不超过 80px（**内容可用高度 ≥ 720px**，栏顶 y ≥ 720px），与第一行底端净空 ≥ 20px；**1440 三列 / 1280 两列**；页面零横滚，明细表内横滚（1280 去除原版 80px 表内横滚）。原文「吸底层顶 ≤ 720px」按「吸底栏占位 ≤ 80px、内容可用高度 ≥ 720px」执行，与「bottom ≤ 700 且净空 ≥ 20」等价。参考实测（`.local/evidence/io-20261213/B-stats.json`）：1280 首行 449–502、1440 433–439，目标取阈值、不要求逐像素复刻原型。 | `P15_SPEC` §2.3；`PAGE_REDESIGN_SPEC` P15「表单」；`WEB_UX_SPEC` §14.18 |
| P15-5 | **有效量唯一来源**：出库「计划/有效已发/待发」只能来自 `GET /outbound/:id/shipments` 的 `plannedPackages/effectivePackages/remainingPackages`（`packages/contracts/src/outbound-shipments.ts` `shipmentListSchema.lines[]`，**按 `lineId` 对齐**）或列表行/`summary` 的服务端同源表达式（`web-lists/outbound-actual.ts`，已含更正差额与结束量）。**禁止前端 `planned - actual` 相减**，禁止用原始已发充作有效已发；原始量只允许出现在发货记录的「原始/更正」对比位。列表行、只读预览、清点工作台、本次作业清单、出库详情、确认前复核**六处一致**。读取失败显示「有效数量暂不可核验」+ 重试（不回退成计划量或 0）；真实 0 显示 0；短关/撤销/作废待发为 0（以服务端判定，前端不强制置 0；`/shipments` 对终态返回非零余量按服务端缺陷登记）。**样本 `CK-20261112-005` = 计划 100 / 有效已发 80 / 待发 20（30 / 24 / 6 吨）**；短关样本 100/80/0。 | `P15_SPEC` §4；`PAGE_REDESIGN_SPEC` P15「有效量」；`WEB_UX_SPEC` §14.18 |
| P15-6 | **组件修复 ①–⑤**：①商品抽屉内新建分类/单位改为**同一抽屉 step 切换，DOM 同时只有 1 个抽屉**，返回恢复品名/规格与焦点、脏关闭提示；②批次下拉空态与页脚**只保留 1 个「新建批次」入口**；③新建批次抽屉打开即正确回显**品名/型号**，缺失给重试，**未核实不可保存**；④件重输入 **Enter = 添加且不触发外层提交**，未采用输入时禁用确定；⑤行删除确认统一显示**行号 + 商品 + 数量**，删除后重排行号、焦点回表。 | `P15_SPEC` §5-①…⑤；`INBOUND_OUTBOUND_LIST_REDESIGN` §7.11 P15 修订 |
| P15-7 | **组件修复 ⑥–⑩**：⑥列表行「数量更正」同时判角色与资格，**`operator` 看不到、admin 可见**（服务端仍复核）；⑦变更方式下拉占满列、弹层宽度用常量，「**结束余量**」完整可读；待归行正式行选择器加宽显示规格/行号/包吨不截断；⑧导出抽屉/批次抽屉/待归行面板移除内部技术文案与编号（「验收目标」说明、等级阶段编号、`006` 式待归行编号）；⑨阻断原因与撤销原因**共用一套中文映射**，业务视图/Tooltip/无障碍名称零库值、零 UUID、零内部单号，未知给安全文案、未核实不得提交；⑩**库存查询失败 ≠ 暂无库存**——失败给「暂不可核验」+ 重试，真实零值才写「暂无可用库存」，加载/失败/零/未知四态可区分。 | `P15_SPEC` §5-⑥…⑩；`INBOUND_OUTBOUND_LIST_REDESIGN` §7.11 P15 修订 |
| P15-8 | **不做项**：客户必填规则（→ P15-OPEN-1）；迁移；新路由（含隐藏）/侧栏/权限点/角色；新 UI 库/字体/图表库；库存写链、确认口径、审计口径；列表信息架构重做；数量/单位口径（吨 4 位、件重 100g 不变）；PDA/小程序；合并/推送/预览重建。 | `P15_SPEC` §6；`IMPLEMENTATION_PLAN` P15「不做项」 |
| P15-9 | **验证与证据口径**：L0 `check:preflight` + L2 `build` + 定向 API/单测 + L1 受影响 E2E；**不跑完整 test/E2E**（留组级 L3）。B 顺序与几何必须有 1440/1280 真实构建后截图；DOM/入口计数/禁用态/键盘等能自动化的判定用现有 E2E/单测覆盖，不新建测试框架。证据存 `.local/evidence/p15/`（不进 Git）；复查目录 `.local/evidence/io-20261213/` 只在规格中引用相对路径与结论，不进 Git。**复查为浏览器只读 + 浏览器内模拟，不构成产品已修复或生产/设备验收**；代码完成、构建通过、浏览器验证、现场验收分别判定。 | `P15_SPEC` §8；`PAGE_REDESIGN_SPEC` P15「验收与不做」 |
| P15-10 | **取代关系与历史保留**：`P8F-1` 的表单分组顺序、`INBOUND_OUTBOUND_LIST_REDESIGN` §7.9.5 的字段顺序标**已废弃（被 P15 取代）**并保留历史行；P8 的列表几何/列/结果条/预览/吸底唯一主操作/发货确认/验收不做、§7.9.3/§7.9.4 的确认与发货规则、§7.11 其余条款**继续生效**；`WEB_UX_SPEC` §14.13 的表单/详情顺序与待发口径由 §14.18 取代。客户必填目标仍为 `MULTI_OWNER_SPEC` §2.6，但本批不改，现行必填继续生效。 | `P15_SPEC` §9；`PAGE_REDESIGN_SPEC` P8 顶部 P15 注；`INBOUND_OUTBOUND_LIST_REDESIGN` §7.9/§7.9.5/§7.11 |
| P15-11 | **自定义字段位置取代 `P2_SPEC` §3.5 的位置要求**：入库/出库表单的自定义字段从「基本信息之后、明细之前」改为**商品/计划明细之后的「补充信息」折叠区**（默认折叠；有已填值、草稿/模板回填值或该区校验错误/422 定位时自动展开；折叠不丢值）。**只改界面位置**——不改提交 payload（`customFields` 整体替换与必填校验不变）、不改字段定义/渲染/输入/历史值只读/打印导出勾选、不改审计与写链；`P2_SPEC` §3.5 旧位置行标**已废弃**并保留历史，P2 其余规则继续生效；详情页自定义字段仍按「自定义字段」小节只读展示。t4 实现口径与之对齐（补充信息在明细之后）；既有 E2E 中依赖旧 h2 顺序的断言：**表单 spec（11 个）由 t12（P15-T3）**同步，**出库详情顺序**的 spec 由 **t9** 同步。 | `P2_SPEC` §3.5（已废弃）；`P15_SPEC` §2/§9；`PAGE_REDESIGN_SPEC`「入出库 v4 P15 最终态」表单 ③ |
| P15-12 | **P15 以 FL-09 例外合并并 push**：组级 L3 R2（SHA `ce249fa8`）原始数字——单测 **1057/1057**、E2E 主套件 **606 passed / 2 failed（仅 `list-ux-a-resize.spec.ts:50` inbound **58 ms** / outbound **61 ms**，既有 FL-09）**、目录套件 **22/22**、总退出码 1 → **L3 非全绿、不算通过**；R1（`77c13383`）601/608，t23/t24 修复的 5 条测试侧失败在 R2 全部转绿。用户 **2026-12-13** 明确选择：按既有 FL-09 环境/性能例外接受原始数字，**批准合并并 push**，另开 FL-09 降噪批（P16）。已合并 master **`a6abaa89`**（parents `a5b5cd78` + `ce249fa8`，`--no-ff`），origin/master 同步。**例外接受 ≠ FL-09 关闭**：FL-09 保持 OPEN、不改 50 ms 阈值、不删断言；FL-24/FL-25 按关闭标准记「已关闭（测试侧）」。证据 `.local/evidence/p15/l3-r2/`（`l3-record-r2.md`、`npm-test.log`、`npm-e2e.log`、`artifacts/`）。 | `E2E_FLAKE_LEDGER`「P15 L3 R2」；`P15_ACCEPTANCE` §12；`IMPLEMENTATION_PLAN` P15 |
| P15-13 | **后续批 P16「E2E 长任务归因/降噪」（未开工）**：对既有 `longtask >50 ms` 性能阈值项做归因与降噪——用 longtask attribution / trace 定位拖拽（`list-ux-a-resize`、`b6i4-resize-performance` 同族）中的长任务来源，控制并消除新增长任务（如拖拽期布局/测量抖动、同步渲染块），降噪后在最终字节上**复测**并如实记录原始数字。**不改 50 ms 阈值、不删断言**；若确需调整阈值，须有数据支撑并经用户明确批准。P16 不并入 P15，未开工。 | `E2E_FLAKE_LEDGER` FL-09/FL-20；`IMPLEMENTATION_PLAN` P16；本台账 P15-12 |
| P15-OPEN-1 | **客户必填规则 · 待对齐（本批不做）**：现行实现/契约（`packages/contracts/src/outbound-plan.ts:29`）/DB **均必填**，表单只留客户空白即「请输入客户」，无「提示后继续」路径；而 `MULTI_OWNER_SPEC` §2.6 目标为「提示后可保存 + 空值显示『未填写客户』+ `CUSTOMER_MISSING` 警告与审计 + 首次发货后不可改 + 报表单列」。**本批保持现行必填**（不改代码/契约/DB/文案），登记为待对齐；另批须先核对①接口/契约可空性与 422 码、②DB 列可空性与迁移影响、③默认客户与停用货主、④编辑锁定、⑤导出与报表「未填写客户」、⑥审计事件与文案、⑦依赖必填的 E2E 基线，**未完成前不得只去掉星号**。上次复查报告曾把目标规则写成现状，本条为更正。 | `P15_SPEC` §7；`MULTI_OWNER_SPEC` §2.6；`WEB_UX_SPEC` §14.18「待对齐」 |
| P15-OPEN-2 | **详情 API 原始 `actualPackages` · 待对齐（不阻塞 P15）**：详情读模型 `GET /outbound/:id` **仍返回原始量**——`apps/api/src/features/outbound/rows.ts:55` 以 `originalActualSql` 投影 `actualPackages/actualWeightGrams`，`assemble.ts:45` 单头合计同源；`repository.ts:82-86` 只把 `corrections.effective` 用于 `remainingPackages/remainingWeightGrams`，**不改行 `actualPackages`**。更正样本 `CK-20261112-005` 因此同时存在 API 行 `actualPackages=100` 与 `corrections.effective=80`。**本批 web 视图已全部改读 `GET /outbound/:id/shipments`**（出库列表、只读预览、清点工作台、本次作业清单、出库详情逐行、确认前复核，按 `lineId` 对齐 `planned/effective/remaining`），**不再读详情 `actualPackages`**，界面读数 100/80/20 正确。**未修详情 API**：改装配会同时改 audit before/after、`document-lifecycle`（撤销/更正/批量预览）与 `trips` 读取者语义与断言，超出本批只读修复范围，另批对齐（须同改上述消费者与契约、OpenAPI，并补 API 级回归含短关/撤销/作废）。 | `P15_SPEC` §7.2；`apps/api/src/features/outbound/{rows,assemble,repository}.ts`；`P15-5` |
| P15-OPEN-3 | **删除行后延迟聚焦抢焦点 · 待对齐（low，另批小修）**：t4 实现「删除行后延迟约 600 ms 聚焦商品字段」；若用户在延迟窗口内已开始在别处（如搜索框/筛选）输入，聚焦会把光标抢走并可能清空已输入的搜索文本。**无数据丢失**（表单值不变），与 t15 同族的延迟聚焦问题，定级 **low**；本批不改（避免动已验收的表单交互），另批改为「仅在焦点仍在明细区且用户未开始新输入时聚焦」或取消延迟聚焦。 | `P15_ACCEPTANCE` §13；`P15_SPEC` §7.3；`INBOUND_OUTBOUND_LIST_REDESIGN` §7.11 |

## 数据看板 v2（P14，生效，2026-12-12；L2 通过/L3 未全绿，用户按既有环境例外接受（2026-12-13），已合并 master `c2e54370` 并 push；预览 head `c2e54370`）

用户已确认最新版统一 C 效果实施。基线 `314a5691`，工作区 `.local/p14-work`、分支 `codex/p14-dashboard`，派发合同 `.local/P14-CONTRACT.md`。规格见 `WORKBENCH_SPEC` P14 与 `OVERVIEW_PAGES_REDESIGN` §10。以下只登记本批经确认的展示与兼容规则。

| # | 决定 | 规格 |
|---|---|---|
| P14-1 | 仅改 `/dashboard` 展示，单只读快照、30秒缓存、40/15/23/7、角色同权、现有依赖与聚合保持；无迁移 | P14.1 |
| P14-2 | 统一 C 布局，独立数据时间，四张同工作台108高/8圆角/16间距KPI，两行摘要，趋势与星期图并排，排行双宽均三列 | P14.1 |
| P14-3 | 日期、货主解析统一覆盖预取/查询/返回/下钻，显式完整日期优先，重复与逗号 owner 展平去重，合法冷开唯一匹配请求 | P14.2 |
| P14-4 | 四位精确吨值、一位百分比、整数包数，净额按整数克计算；零、未知、失败分离 | P14.3 |
| P14-5 | 非失败块已知余额独立展示；收发结论独立于库存；未归龄与超90天分别守证据条件；冲回或排名冲突不生成占比 | P14.3 |
| P14-6 | 上期量放KPI副行，等长上下期移「核对收发」弹层，库存原因移「库存数据说明」弹层，报表链接与关闭回焦保留 | P14.3 |
| P14-7 | 小图仅用完整本期热力真实日值，出库取反、合计吻合、非全零且复用sparklineModel，覆盖不足省略 | P14.3 |
| P14-8 | 月趋势用主题蓝棕实线、平滑0.4与单调x、220图高、无常驻点与尾标避让，四行深色提示和吨包同步，12行逐月核对 | P14.4 |
| P14-9 | 近12周星期七柱保留，缺天显示样本数，整体日均限完整84日；183日热力弹层支持键盘选日与真实下钻 | P14.4 |
| P14-10 | 排行前5可展开已返回最多10，与报表入口分开；货主缺名禁编码回退，当前目录名明确来源；商品与客户保留真实Link | P14.4 |
| P14-11 | 库龄/周转按本块口径独立恢复图或紧凑态；时效排除项独立列无法归期，短正时长显示不足1分钟 | P14.4 |
| P14-12 | 同步旧结构断言并保持业务覆盖；仅L0/定向单测/build/L1与双宽证据，L3留合并队列，队长协调提交，合并推送须用户确认 | P14.5 |
| P14-13 | **L3 环境例外接受（2026-12-13 用户明确批准）**：完整 L3 原始数字保留——单测 1054/1054、E2E 主套件 605/608（3 条既有 longtask：b6i4 52/89 ms、list-ux-a-resize 54 ms；隔离 b6i4 10/10、list 1/10）、目录 22/22；按既有 FL-09/FL-20 环境例外接受，不写全绿、不关闭 FL、不改 50 ms 阈值、不删断言；批准合并、push、预览重建。 | P14.5；`P14_ACCEPTANCE` §3.3/§6 |

P72-2…6、P72-8…12、P72-14 中与 P14 冲突的展示决定标记为已废弃并由本节取代，旧行历史保留。P72-1 的36/14/20/5历史计数由后续壳与报表已实现计数40/15/23/7取代，本批保持现状。P72-7统计方式文案与P72-13货主命名继续生效。

## 工作台 v2（P13，requirements 门禁通过，2026-12-12）

2026-12-12 按总览工作台复审方案落地 P13 可执行口径：依据 `.local/evidence/workbench/2026-12-10-r2/REPORT.md` §6 **F1–F23**、`IMPLEMENTATION-MAP.md`（组件/交互/状态/验收契约）与原型 `prototype/workbench.html`。基线 **`master ab727ae7`**（P12 closeout 后 master，工作区干净）；工作区 `.local/p13-work`、分支 `codex/p13-workbench-v2`，均从该 SHA 新建。规格落 [WORKBENCH_SPEC.md](WORKBENCH_SPEC.md)「工作台 v2（P13）」与 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P13；验收骨架 `.local/evidence/workbench/2026-12-12-p13/P13_ACCEPTANCE.md`。**T1 只改 docs 与 `.local/` 证据，不写产品代码/测试/迁移、不应用数据库、不合并/不 push。**

| # | 决定 | 依据/落点 |
|---|---|---|
| P13-1 | **范围与不变量**：只重做 `/` 工作台展示层；`/dashboard`（P7-2）、报表、看板、PDA、小程序、打印均不动。**Web-only**：`apps/api`、`packages/contracts`、`apps/api/migrations` 零 diff（迁移 118 文件/最新 059）；不新增路由（含隐藏）/侧栏项/权限点/写操作；保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**；仍只发 `GET /api/v1/web/dashboard` 一次（30s 缓存）。 | `WORKBENCH_SPEC` P13.1；基线只读核对（2026-12-12） |
| P13-2 | **采用 A「单据队列」**：待我处理从 2×2 类型组改为**一行一张单**，按 `href` 合并跨组同单、状态叠标签；排序=已超时（含超时盘点）优先，其余 入库→出库→盘点 再按 `elapsedHours` 降序；业务若确认其它排序，先改本条再改代码。**取代 P7-1 第 5 条与 P71-4**。 | REPORT §5.2/§5.4；`IMPLEMENTATION-MAP` §1；`WORKBENCH_SPEC` P13.5 |
| P13-3 | **计数只出现一次**：类型 chips **只过滤本页**、不跳转，「全部」不显示数字；chips 下 meta 行 `本页展示 N 张`；仅具体类型 chip 在 meta 行给唯一列表入口（`count>本页数`→「查看全部 N 张」；`count==本页数`、`count==0` 或未知→「在列表中查看」），**「全部」不给单一列表链接**（横跨三张列表）；**同地址入口全页只保留一处，列表入口只在 meta 行**。删除「今天先处理」摘要条（全 0 语义并入队列空态）。 | REPORT §9.7 Q1/Q5、§9.8 Q6；MAP §1；P13.5 |
| P13-4 | **空态三分法**：分类 0 写「当前没有{类型}单」+「返回全部待办」（切回「全部」chip，不新增列表入口）；「全部」工作总量=入库+出库+盘点，为 0 才写「今天没有待处理事项」；计数>0 但明细未返回写「本页未返回{类型}明细，{类型}共 N 张」／「本页未返回待办明细，共 N 张」；分类计数未知写「本页未返回{类型}明细，数量待核实」+「返回全部待办」；空态块不重复 meta 行的列表入口。 | REPORT §9.7 Q1、§9.8 Q6；P13.5 |
| P13-5 | **数字带三行**：每卡固定 标签行 / 数值行（吨主数 + 单位，迷你线在数值右侧同一行）/ 一行上下文；主数 **28/36、600**、单位 12/20、数字带高 **≤112px**（原型 103px；最小高 **`viewLimits.kpiMinHeight=108`**，不写裸值）；四卡等宽等高（≤2px）；长吨数不换行。**实现口径（R-10，2026-12-12 t16）**：KPI 数值用官方 `Card` + 自定义三行 readout（`.wms-workbench-kpi-readout` + 现有 `Sparkline`），**不用 `IMPLEMENTATION-MAP` §1 建议的 `Statistic`**——三行（标签/数值+右侧迷你线/上下文）需要同排组合，且 `Statistic` 的 `valueStyle` 在 antd 6.7 已废弃；组件基础仍是官方 Card、字号/颜色/间距全走 token。**取代 P7-1 第 4 条的四层结构与 2026-11-23 段「主数 32/600」**。 | REPORT §4.17/§5.4、F21；`REVIEW.md` R-10；`WORKBENCH_SPEC` P13.4 |
| P13-6 | **迷你线与系列色**：迷你线取同一响应 `trend14d`、`chartTheme(token)` inbound/outbound（#2D526D / #92541C）、单调平滑（Fritsch–Carlson 不过冲）、`round` 端点、占满整卡宽度；全零不画线；趋势两条线同为**实线**并加线端直接标签；页面上不再出现第二套系列色。 | REPORT F9/F16；P13.4/P13.6 |
| P13-7 | **吨/包单一格式**：吨 2 位小数、`>0 且 <0.01` 吨 4 位，包数千分位；KPI、合计、tooltip、每日明细共用同一格式化函数（消除 `kpiTonnes` 与 `tonnes()` 两套口径）。 | REPORT F3；P13.4/P13.6 |
| P13-8 | **环比展示**：收发卡有值才显示 `较昨日 ↑/↓ x%`（中性灰）；**无值整行不显示**（不写「较昨日 — · 上期为零」，也不写「较昨日同时段 —」），完整原因只进 `ⓘ`/tooltip；待确认/盘点不显示环比行。**按 REPORT D15 取代 F2 的“就近短因”方案**；同时收口 2026-11-23「环比仅收发有值时展示」未覆盖的漂移（§4.18）。 | REPORT D15、§4.18；P13.4 |
| P13-9 | **趋势日期集合校验**：按 `asOf` 的上海业务日生成 14 个应有日期，要求恰 14 行、唯一且与集合一致。**缺天/偏移**（<14 行、缺应有日期、整体前移/后移）→「近 14 天日期数据不完整（N/14 天）」；**多天/重复**（14 个应有日期都在但行数/唯一性不符）→「近 14 天日期集合不一致（多 N 天、重复 N 天）」，明细计数写实际行数（如「15 行」），不得出现「14/14 天」。两类异常都不给全零结论、不显示合计、表尾 `tfoot` 不出现；0 行仍保留「每日明细 0/14 天」入口（展开「未返回逐日明细」）。 | REPORT F23、§9.9 R4-1/R4-2/R4-3；`REVIEW.md` R-05；P13.6 |
| P13-10 | **合计逐项独立**：吨与包各自累计（入库吨/包、出库吨/包互不连坐）；净额=入库吨−出库吨，只依赖两侧重量；任一项未知该项「—」+ 原因，其余已知照常显示。**取代 P7-1 汇总行与 2026-11-23「任一方向未知时合计为 —」的整体置空口径**。 | REPORT §9.8 Q7；P13.6 |
| P13-11 | **零/缺数/负值**：全零收成一行「14 天各日收发量均为 0 · 查看报表」（不画 Canvas、卡高 ≤140px、明细可展开）；缺数写「N 天入库/出库数量待核实」、明细缺数格「—」，缺数≠无作业；坐标范围含负值（负更正不裁切、不读成 `−0.00`）。 | REPORT F13、§9.7 Q3；P13.6 |
| P13-12 | **每日明细 6 列表格**：日期/入库(吨)/入库(包)/出库(吨)/出库(包)/净额(吨)，右对齐、`tabular-nums`、表头底色、`th scope`；合计行只在 14 天齐备时出现；默认收起、零与缺数也保留入口；`<1280` 日期 `MM-DD` + 可聚焦完整日期（不用裸 `title`）。 | REPORT F18、§9.9 R4-3；P13.6 |
| P13-13 | **待办行语义**：行高 44、左条 3px **只表达「已超时」（红）**，其余中性；类型 chip 中性；**不设面板头图例**（红条含义由行内「已超时」文字标签承载，REPORT D15）；超时同有「已超时」文字标签；单号/整行 overlay 跳单据，行尾**只留「查看依据」**（`aria-expanded`/`aria-controls`，展开收起后焦点回按钮）；删除「详情/去处理」。 | REPORT F19、D15、§9.7 Q4；MAP §1；P13.5 |
| P13-14 | **时间依据按类型**：出库超时=「距扫码结束 N 小时」；盘点=「**盘点数据时间**」（`at` 取盘点数据时间，即 snapshot_at，**不是锁仓起点**；页面零「快照」）+「已锁仓 N 小时」；入库/出库建单=「建单已 N 天」；`elapsedHours`/`at` 空写「—」。**锁仓开始时间需活动窗口 `started_at`，当前未暴露，不扩契约**。**偏差登记**：REPORT Q8 原用「盘点快照时间」，与 P13-19「页面零快照」冲突，按业务词改为「盘点数据时间」，含义/字段不变。 | REPORT §9.7 Q2、§9.8 Q8（措辞按 D15/P13-19 修正）；P13.5/P13.15 |
| P13-15 | **契约提案不做**：`workbenchTodoSchema.atKind`、`remainingPackages`/`remainingWeightGrams` 仍只是 REPORT §6.3 提案；本批不改 `packages/contracts`、不改聚合接口；实现中若必须新增 API/字段，**停下报告**。 | REPORT §6.3；P13.1 |
| P13-16 | **快捷入口卡片化**：从「与最近操作同一行」拆出为整宽卡片（标题 + 4 个行动 tile，**图标 / 名称 / 箭头**；**不写「常用开单与盘点入口」副说明，也不写 tile 小字**（REPORT D15）；图标 **18px 走 `fontSize.quickActionIcon` token**（不写裸值）；高 56–64px（上限 72px），hover/focus 边框主色 + `colorInfoBg`），位置在队列之后、趋势之前；4 项沿用 `shortcuts`，仍为导航。 | REPORT F17/D12/D15；P13.7 |
| P13-17 | **最近操作**：整宽；作业/系统双签**带计数**、默认作业；空签只写「暂无作业记录」；页脚「显示 5 条，共 N 条 · 查看全部」→ `/audit`；不写跨签长句。**例外（R-07/P13-28）**：作业与系统两签**都为空**时写 `workbenchCopy.noRecent`「暂无操作记录」（契约键不动）；仅单签为空仍写「暂无作业记录」。 | REPORT F4；`REVIEW.md` R-07①；P13.7 |
| P13-18 | **车号 / 目录 / 交接折叠带**：三块合并为可折叠「车号、目录与交接」，默认收起，摘要行只显示异常（目录超 30 天、交接有冲突尝试）；展开三块并排；车号仍 6 chip（响应 ≤10）+「查看全部 N」弹出层 + 上限说明（P7C-7 单行不遮挡口径保留）；交接写「已记录冲突尝试 N 条」；任一块数据缺省写「部分数据不可用」，不写“无异常”。 | REPORT F5/F14、§9.7；P13.7 |
| P13-19 | **文案清理**：删除页头描述；数据行只留「数据截至 …」，「含实桶合计」与 basis 长句进 `ⓘ`；空态按 P13-4/17；行操作只留「查看依据」；页面零「快照/口径/校验/聚合层/设备实时队列/未归入两签/今天该干什么/按单去重/较昨日同时段 —/较昨日 — · 上期为零/红条 = 已超时/常用开单与盘点入口」；`npm run check:copy` 通过（工作台路径 0 命中、新增豁免 0；`--strict` 的 11 条存量属其它模块，不在本批范围，登记遗留）；`workbenchCopy` 契约键不动、页面级文案进 `features/workbench/display.ts`。 | REPORT F20/D15；`UX_STANDARDS` §11；P13.8 |
| P13-20 | **失败/加载/焦点**：区块失败给原因 + 重试，重试后**真实恢复**（不是只弹提示）并保留筛选/展开，键盘重试后焦点落 `#queue-panel`/`#trend-panel`；整页失败文案改「数据未能加载」+ 内联重试；四卡/队列/趋势/快捷入口各有骨架且保留区块标题；未知不补 0、不显示假零。 | REPORT F6/F22、§9.4 R3；P13.8 |
| P13-21 | **整卡与键盘**：KPI 整卡覆盖链接可点，`ⓘ` 与分项链接浮于覆盖层之上（悬停不整卡变色）；整卡 hover/`:focus-visible` 用 `color-mix` 背景 + 1px 内描边；键盘 4 次 Tab 过完 4 张卡（`ⓘ` 不单独占一次 Tab）；尊重 `prefers-reduced-motion`。**取舍（R-06/P13-27）**：待确认卡的「入库/出库」分项链接保留 `tabIndex=-1`（鼠标可点、不占 Tab），A7 仍按「4 次 Tab 过 4 卡」验收；等价路径=队列 chips「待确认入库/待发货」+ meta 行 + 整卡链接，均可达同一筛选列表。 | REPORT F8、§9.5；MAP §2；`REVIEW.md` R-06；P13.4 |
| P13-22 | **测试同步与组级 L3**：同步 `workbench.spec.ts`、`workbench-density.spec.ts`、`workbench-kpi-layout.spec.ts`、`workbench-routing.spec.ts` 与 `tests/e2e/impact-map.json`（新增/改名 spec 先映射，无映射 fail closed）；**禁止删断言、放宽阈值、加 retries/sleep/fixme**；子批只做 L0 + build + 定向单测 + 受影响 E2E；**P13 为合并发布单元**，组末在含全部 closeout docs 的候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；closeout 文档先入候选、**L3 后不追加提交（含 docs）**；失败冻结证据、分类、缩小复现、repeat5 不覆盖首次失败、修复落新 SHA 后重做完整 L3；同 SHA 同条件一次、每批默认最多 2 次、第 3 次须队长/用户批准；**L3 通过 ≠ FL 关闭 ≠ 可合并**，不合并/不 push。 | `AGENTS.md`「测试预检 L0/L1/L2/L3」「L3 失败诊断与重跑纪律」；`TEAM_TEST_GOVERNANCE`；`IMPLEMENTATION_PLAN` P13 |
| P13-23 | **子批与依赖**：P13-1 规格/视图模型（`display.ts`、新增 `rows.ts`、`kpis.tsx`、`metric.tsx`、`sparkline.tsx`、`kpis.css`、单测）→ P13-2 队列（`todos.tsx`、删除 `summary.tsx`、`rows.css`、`section.tsx`）→ P13-3 趋势（`trend.tsx`、`trend-panel.tsx`、`trend-options.ts`、新增 `daily-table.tsx`、`layout.css`）→ P13-4 快捷入口/最近/折叠带/失败加载（`activity.tsx`、`evidence.tsx`、`page.tsx`、`retry.tsx`、`skeleton.tsx`、`layout.css`）→ P13-5 测试同步 + 1440/1280（+1024）截图 + 验收 → 独立评审/设计审计 → 组级 L3。P13-2/3/4 依赖 P13-1 的 `rows.ts`/格式化/文案底座；**不得跳卡并做**。 | PLAN §3；`IMPLEMENTATION_PLAN` P13 任务行 |
| P13-24 | **环境复用（T1）**：`.local/p13-work` 复用 `.local/p12-work` 的**真实 `node_modules`**（整目录复制、非 junction；P11 R1 已证 junction 破坏 Umi MFSU），且**必须同时复制 `apps/web/node_modules`**（react 19.3.1 装在 app 本地，根 `node_modules/react` 是 umi 依赖的 18.3.1；只复制根会在 `max build` 报 `useOptimistic` 不存在）；`apps/web/src/.umi` 缺失时用 `npm run setup -w @wms/web` 生成。**`check:preflight` exit 0、`npm run build` exit 0**（证据 `.local/evidence/workbench/2026-12-12-p13/env-preflight.log`、`env-build.log`）。后续子批与新 L3 工作区沿用同一口径。 | T1 环境核对；P11-22 环境归因 |
| P13-25 | **明确不做**：看板（P7-2）改动；`atKind`/`remainingPackages` 契约提案；新指标/接口/聚合口径；页内 tabs、首页写操作、可拖拽/可配置卡片；给未知补 0、画空轴；新 UI/图表库/字体；打印配置（B9）；PDA/小程序；主工作区改动；合并/push。 | REPORT §6.3/§7；`AGENTS.md` 红线 |
| P13-26 | **A34 页高 acceptable deviation（2026-12-12 t11）**：1440 有收发页高**设计目标 1,400 保留**，**验收硬上限改为 1,520**（在目标上留约 8% 余量；实测 1,502 在内）；零收发/待办清零 **≤1,240**；**P7-1 的 1440 ≤2,000 硬上限不变**（1,520 更严，不重复放宽，也不回退旧口径）。依据：原型同密度（最近操作 5 行）实测 **1,445**，实现 **1,502** 仅 **+3.9%**（+57px）；差异来自最近操作行高 36 vs 原型 34、双签与「显示 5 条，共 N 条」页脚、车号/目录/交接独立折叠带 57px、P12 壳页脚；零收发实测 **1,012**（优于原型 1,142）、横滚 0、首屏判据全满足。判定 **acceptable deviation，非 principle gap**，不派代码收紧；t6 按新口径复核。 | `.local/evidence/workbench/2026-12-12-p13/t6-EVIDENCE.md` §5.3、`P13_ACCEPTANCE` §8；`WORKBENCH_SPEC` §P13.2/§P13.9 |
| P13-27 | **R-06 分项链键盘取舍（acceptable deviation，2026-12-12 t16）**：KPI 待确认卡的「入库/出库」分项链接保留 `tabIndex=-1`（鼠标可点、不占 Tab），**A7 仍为「4 次 Tab 过 4 张卡」**；等价路径：队列 chips「待确认入库/待发货」+ meta 行「查看全部 N 张/在列表中查看」、以及整卡链接，均可到达同一筛选列表，键盘用户不失去功能。理由：整卡覆盖链接已提供等价导航，分项链不额外占 Tab 停靠点可让键盘最快到队列；代价是分项链不能直接键盘聚焦。登记为 **low acceptable deviation**（不阻断 WCAG 2.1.1 等价路径），不派代码改动。 | `REVIEW.md` R-06；`P13_ACCEPTANCE` A7；P13-21 |
| P13-28 | **R-07 双签全空文案例外（acceptable deviation，2026-12-12 t16）**：作业与系统两签**都为空**时统一写 `workbenchCopy.noRecent`「暂无操作记录」（**全局例外**，覆盖 P13-17 的字面「暂无作业记录」）；只有单签为空时仍写「暂无作业记录」。`workbenchCopy` 契约键零 diff（复用既有键）、页面级文案在 `display.ts`。理由：全空时“作业签为空”不是唯一语境，写「暂无作业记录」会暗示系统签仍有内容；复用契约键避免新增文案键。 | `REVIEW.md` R-07①；`WORKBENCH_SPEC` §P13.7；P13-17 |

| P13-29 | **P13 合并与 L3 R2 环境例外（2026-12-12 T26，用户批准）**：`master ab727ae7` + `--no-ff` `codex/p13-candidate3@3fe7bbcd` → 合并 **`f27d38c2`**，已 push（`ab727ae7..f27d38c2 master -> master`，origin/master 同步）。第 2 次 L3 严格口径未通过：单测 **1054/1054**、主 **597/598**（唯一 FL-09 `list-ux-a-resize` inbound **55 ms**）、目录 **21/22**（`catalogDb` fixture teardown 60s 超时，用例体未报错、隔离 2/2）。**用户按环境例外接受原始数字**：FL-09 **维持 OPEN、不关闭、不改 50 ms 阈值**；catalog teardown 登记**环境观察**（`E2E_FLAKE_LEDGER` P13 段，无 repeat5），后续测试清理/FL 回写另行；v2 的 4 条测试侧修复全部消失（0 产品失败/0 确定性漂移/0 不可归因）；候选后未追加提交；docs 收口 `codex/p13-closeout`（合回 SHA 见 `.local/p13-test-ledger.md` §12）。 | `P13_ACCEPTANCE` §9.4；`.local/p13-test-ledger.md` §10–§12；`E2E_FLAKE_LEDGER` P13 段 |

规则：①本条登记 P13 规格/实施口径，不替代实现与验收；②**编号说明**：2026-12-06 登记的「微信小程序 V1（P13）」改称 **P13-WX**（见该条头部更正），`WECHAT_MINIAPP_P13_PLAN.md` 文件名保留、不占用 P13 编号，其实施状态不变（未启动）；③工作台与看板不得互相暗示同一范围，`/dashboard` 仍按 P7-2 执行；④实现中的字段/文案微调回写本条与 `WORKBENCH_SPEC` P13 节；改业务口径（如队列排序、锁仓起点）须先改本条；⑤未实现前不得写成已完成，不得声称契约已扩、接口已改或截图已通过；⑥P13 组级 L3 只按 P13-22 执行，执行数字/证据只落 `.local/p13-test-ledger.md` 与 `.local/evidence/`（不进 Git）；⑦**文案优先序**：REPORT D15（文案密度清理）优先于 F2/Q8 的原措辞——环比无值整行不显示（P13-8）、盘点标「盘点数据时间」（P13-14），偏差已登记；⑧**T7 low 取舍登记**：P13-27（R-06 分项链键盘）、P13-28（R-07 双签全空文案）、R-10（KPI 用官方 Card + 自定义三行 readout，并入 P13-5）为 acceptable deviation/实现口径，不派代码改动；R-08 全量回填由 t8 在候选 SHA 内完成。

**执行现状（2026-12-12 T8 收口 + T19/T20 + T22/T23/T25/T26）**：实现 P13-1 `aba834b0`、P13-2 `1b4097b7`、P13-3 `a87a90b3`、P13-4 `c28d9fdf`、P13-2 收尾 `b3ccfdcf`；测试同步 `86df5706`/`681748f7`/`30077f8e`；评审修复 `7fa67c6a`/`c1675278`/`3a7ff8e2`/`3452717d`；测试修复 `b42bcc14`；规格/验收 docs `e3118a6a`/`0fae42b0`/`1d4d86d1`/`f5c45e71` + T8/T20 回填。T7 needs_revision（1 medium + 10 low）经修复后 T18 复审 **pass**（无 blocker/high/medium；REVIEW2.md）；R2-01…R2-04 已在 T8 文档回填关闭。**设计理念审计（T19）verdict = aligned、principle gap = 0、5 条 acceptable deviation（A-1…A-5：页高 P13-26、KPI 标签纯文本+整卡覆盖、失败态迷你线、分项链 tabIndex、1024 2×2），不阻断 L3**；报告 `.local/evidence/workbench/2026-12-12-p13/p13-visual-audit.md`。验证：L0 exit 0、build exit 0、定向单测 **47/47**、受影响 L1 **44/44**（`retries=0`/`workers=1`）、页高 **1,012/1,502**（P13-26）、横滚 0；`apps/api`/`packages`/`apps/api/migrations` 零 diff，**40/15**、迁移 **118/059**、`workbenchCopy` 零 diff。**L3 第 1 次（`e53f9438`）未通过（6 条测试侧）→ 修复 `b42bcc14` → 第 2 次（`3fe7bbcd`）严格口径未通过（单测 1054/1054、主 597/598 唯一 FL-09 55 ms、目录 21/22 catalogDb teardown）；用户按环境例外接受原始数字（FL-09 维持 OPEN、不关闭、不改阈值；teardown 登记环境观察）。合并 `f27d38c2` 已 push（origin/master 同步）；docs 收口 `codex/p13-closeout`（合回 SHA 见 `.local/p13-test-ledger.md` §12）。P13 关闭；下一批由用户指定。**

## 资料与配置 MASTER-CONFIG-v1（P11，2026-12-11 requirements 门禁通过；实现/子批 L2/评审/设计审计完成；R1 未通过、T11 修复、R2 候选待第 2 次 L3）

2026-12-11 按 P11 requirements 门禁，把已登记方案（[MASTER_CONFIG_GROUP_REVIEW.md](MASTER_CONFIG_GROUP_REVIEW.md) §1–§9、[MASTER_CONFIG_TEAM_ALIGNMENT.md](MASTER_CONFIG_TEAM_ALIGNMENT.md) §1–§5）落成可执行口径。基线 **`master 51fee3fa`**（P10 已合并；P11 文档已归集；预览按队长口径 P10）；工作区 `.local/p11-work`、分支 `codex/p11-master-config`，均从 `51fee3fa` 新建。**本门禁最初只改文档，未写产品代码/测试/迁移，未应用数据库，未合并/未 push；打印配置（B9）不在本批。** 后续实现由 T3 `863bb8da`（后端/058）、T2 `cdee09a4`（Web）、T4 `95ef8348`（条码目录）交付，T9 `4647f177` 修复 T6 L2 findings；候选、冻结与 L3 口径见 P11-21 与 [P11_ACCEPTANCE.md](P11_ACCEPTANCE.md)。

| # | 决定 | 依据/落点 |
|---|---|---|
| P11-1 | **分组保留、入口 3+1**：侧栏仍是固定六组「组 → 项」两级；「资料与配置」组本批固定 **3 项**（基础资料 `/master-data`、业务配置 `/configuration`、条码目录 `/catalog`）。**打印配置（B9 `/print-config`）不在本批实现**：不新增该路由/侧栏项/API/表/占位页面，只保留未来归属说明；B9 落地时侧栏由 22→23 项、路由 39→40，属 C17 明确例外，须随 B9 批单独登记。 | `MASTER_CONFIG_GROUP_REVIEW` §3/§7；`PRINT_SPEC` §10；`WEB_UX_SPEC` §1.1 |
| P11-2 | **基础资料 6 页签**：`/master-data` 页签固定 商品(`products`)/分类(`categories`)/仓库(`warehouses`)/客户(`customers`)/货主(`owners`)/车辆(`vehicles`)；第 7 页签「字段配置」**迁出**到 `/configuration?tab=fields`。URL `?tab=` 承载并保持刷新/直达；默认 `products` 不写参。**旧 `/master-data?tab=custom-fields` 重定向到 `/configuration?tab=fields`（replace，保留可分享与书签，不 404、不保留第二入口）**。 | `MASTER_DATA_SPEC` §15；`WEB_UX_SPEC` §14.16 |
| P11-3 | **去掉商品页「商品/批次」页面级双层视图**：批次不再是与商品并列的页面级子视图；商品行保留「批次」次级操作，打开该商品的批次 720px 抽屉（新建/编辑/停用/导入批次沿用现有能力）。旧深链 `?tab=products&view=batches&productId=…` 兼容为「打开该商品批次抽屉」，`view` 不再驱动页面级 `Segmented`；`/master-data?tab=batches` 不新增。 | `MASTER_DATA_SPEC` §15.3；`MASTER_CONFIG_GROUP_REVIEW` §2.7/§4.2 |
| P11-4 | **页签计数 + 跨资料搜索 + 数据质量提示（单请求）**：新增只读 `GET /api/v1/master/summary` 一次返回 6 类资料的启用/停用计数与数据质量计数（商品缺分类、客户/货主缺联系人、货主/客户同名档案、`external_code` 重复=0），页签标签显示启用数；新增只读 `GET /api/v1/master/search?q=&limit=` 跨 6 类资料按**名称/编码/联系人**搜索并分组返回，点结果跳对应页签并带 `keyword`。汇总失败只让计数显示「—」，不得阻断列表；搜索 q 去空白 1–50 字符，空 q 不发请求。 | `MASTER_DATA_SPEC` §15.4 |
| P11-5 | **每个页签导入/导出**：导出为服务端生成 CSV（UTF-8 BOM，列与屏幕一致，中文表头，货主不含编码），上限 20,000 行、超出 422 `EXPORT_TOO_LARGE`，不落库；导入复用现有「模板 → 预览 → 确认」两步式（`master_import_*`，admin-only、24h 过期、零业务写入的预览、确认单事务），`kind` 从 `products/batches` 扩展到 `categories/warehouses/customers/owners/vehicles`；重复键按**跳过**计 `skipped`（不覆盖既有档案），错误行逐行中文原因并可下载 CSV。**不新建导入框架、不做导入更新/合并、不建单据不写库存。** **（P23 起导出列/文案口径被 `DECISION_LOG` P23-5 取代：导出筛选结果/全部命中、固定标准业务列、不随列偏好变化；导入其余口径保留；本条历史内容保留不改。）** | `MASTER_CONFIG_GROUP_REVIEW` §4.4；`MASTER_DATA_SPEC` §15.5；`DECISION_LOG` P11-11；P23-5 |
| P11-6 | **停用前引用摘要**：新增只读 `GET /api/v1/master/:catalog/:code/references` 返回进行中单据（入库/出库/盘点/循环盘点/未确认调整）、商品数/库存包吨与桶件数摘要；停用确认弹窗展示该摘要。**服务端 422 + `MASTER_IN_USE`/`WAREHOUSE_HAS_STOCK`/`OWNER_HAS_STOCK` 仍是唯一权威**，摘要只读不做预判拦截。 | `MASTER_DATA_SPEC` §15.6；`features/master-data/references.ts` |
| P11-7 | **1280 列优先**：6 页签默认列与右固定操作列见 `PAGE_REDESIGN_SPEC`「资料与配置 P11 最终态」；商品 1280 默认 品名/规格/货主/分类/状态/操作，外部编码/包装/单位/更新时间进列设置；操作列右固定且不可被截断；表内横滚、页面零横滚。 | `PAGE_REDESIGN_SPEC` P11；`WEB_UX_SPEC` §9.1 |
| P11-8 | **业务配置 3 页签**：`/configuration?tab=dictionaries\|fields\|numbering`，默认 `dictionaries`；三页签共用页头与一个主操作（字典页「新增字典项」，字段页「新增字段」，编号页无写操作）。**业务字典只做 4 类**：`unit` 计量单位 / `package_type` 包装类型 / `package_color` 包装颜色 / `strap_color` 扎带颜色；每类内部再分类展示；列表列 名称/排序/使用次数/状态/备注/操作；写操作仅 `admin`（新建/编辑/停用），operator 只读；**无删除**（被引用只能停用）。 | `MASTER_CONFIG_GROUP_REVIEW` §5；`WEB_UX_SPEC` §14.16 |
| P11-9 | **商品表单接字典 + 存量自由文本映射**：`unit/package_type/package_color/strap_color` 改为字典下拉（`ProFormSelect`）+ 显式「新建字典项」抽屉（admin；operator 无入口）。保存校验：**新值/变更值**必须是同类型启用项，否则 422 `MASTER_OPTION_INVALID` 并给中文原因；**未变动的历史自由文本豁免**（不在保存时静默清洗）。存量映射为独立 admin 动作：先列出 distinct 历史值与使用数并预览影响行数，再选择「映射到已有项 / 新建项并映射 / 保留历史值」；**不自动合并、不静默丢弃**，应用只改 `master_products` 四列并写 1 条汇总审计（含映射清单与 before/after 计数），零库存/流水/单据变化、可重跑幂等。 | `MASTER_CONFIG_GROUP_REVIEW` §2.1/§5.4；`DECISION_LOG` P11-11 |
| P11-10 | **字段配置、编号规则迁移**：字段配置沿用现有 `/api/v1/master/custom-fields`（不新增第三套字段系统），只换页面/路由；单据编号规则沿用 `GET /api/v1/document-numbering`，页面只读（前缀/日期规则/位宽/今日下一号/刷新，失败不显示猜测号），**不新增写接口、不提供编辑入口**；现有 `PUT /document-numbering/:kind` 保留但不在 P11 暴露、不删除（清理另立批）。旧 `/system/document-numbering` 重定向到 `/configuration?tab=numbering`。 | `NUMBERING_SPEC` §7；`MASTER_DATA_SPEC` §15.2 |
| P11-11 | **唯一迁移 058（归 P11，P12 顺延 059）**：`058_master_config.up/down.sql` 一次建好 ①`master_options`（id CHAR(36)、`type` CHECK 4 类、`name`、`display_order`、`active`、`memo`、时间戳、`UNIQUE(type,name)`）；②扩展 `master_import_jobs.kind` CHECK 到 6 类、`master_import_rows.action` 增 `skip`、`master_import_jobs` 增 `skipped_rows` 并校正计数 CHECK。**P11-1 的 5 类导入与 P11-2 的字典共用 058，不得再开 059**；down 在有字典行/新 kind 导入任务时拒绝；旧库（未应用 058）字典接口统一 409 `SCHEMA_NOT_MIGRATED`，商品表单降级为自由文本并提示，商品保存不做字典校验（不得伪造成功）。P12-1 迁移号由 **058 改为 059**，后续顺延。 | `apps/api/migrations/058_*.sql`；`IMPLEMENTATION_PLAN` P11/P12；`SYSTEM_MGMT_P12_PLAN` §3 |
| P11-12 | **条码目录：查询优先 + 管理目录后置**：`/catalog` 首屏顺序 = 页头（刷新 + 「管理目录」入口）→ 货主选择（`?owner=`，必选、不预选默认货主）→ 当前版本摘要（版本/条数/规格数/更新时间/门禁三态）→ 扫码/条码查询卡（命中显示规格/单包重量/当前版本有效；未找到明确「未找到」）→ 按条码/规格搜索与规格分组（折叠）→ 权限提示。上传候选、差异预览、整版发布、版本历史、设备交接、旧全局目录收进「管理目录」面板（`?manage=1` 打开，非新路由）。**入口可见性按现有权限**：admin 与 operator 均可见（operator 有候选上传权限），面板内动作逐个按现有权限渲染（发布/复制/放弃/重建/旧目录 admin；上传 operator+admin；版本/交接只读）。**不新增权限点、不收紧既有权限、不新增路由/侧栏**；设备交接只展示已登记证据、实时观测仍「不支持」；**目录移出/发布不推断出库、不逐条改库存、不写扫码事实**。 | `CATALOG_PAGE_SPEC` §18；`P5_3_SPEC` §6；`DECISION_LOG` P53-7/8/9 |
| P11-13 | **路由/页签/重定向/页面计数（实测 + 预期）**：基线 `51fee3fa` 实测 **38 path（含 `/*`）/ 14 hideInMenu / 侧栏 22（2/2/6/7/3/2）/ 报表分析 7**，迁移 114（最新 057）。P11 预期 **39 path / 15 hideInMenu / 侧栏 22 / 报表分析 7**：`+1` `/configuration`（可见）、`−0`（`/system/document-numbering` **保留为隐藏重定向路由**，不删除，避免旧 URL 404）；侧栏「资料与配置」3 项不变（`/system/document-numbering` 移出、`/configuration` 加入）。旧预估「+2/−1」含 B9 打印配置（+1）与删除编号独立页（−1），**B9 排除后按 +1/−0 执行**。B9 将来落地再 `+1`（40 path / 侧栏 23）。业务页 37 = 22 侧栏 + 2 页头 + 13 隐藏。**实施后必须用 `routes.ts`/`SIDEBAR_GROUPS` 实测复核并回写 `PAGE_INVENTORY`/`WEB_UX_SPEC`。** | `PAGE_INVENTORY` P11 注；`WEB_UX_SPEC` §1 |
| P11-14 | **API/契约/权限/写链不变量**：新增读接口只读（summary/search/references/export）；新增写接口仅业务字典（`POST/PATCH /api/v1/master/options`，admin）与存量映射（admin）、导入扩展（admin，复用 048 链）；**不新增角色/权限点**（admin/operator 矩阵不变：主数据写、导入、字典、映射 admin；候选上传 operator+admin；发布/复制/放弃/重建 admin）；**不改库存/单据/审计/条码发布/编号发号写链**；商品保存新增字典校验但**不得改库存键、数量口径、单据快照与批次身份**；字典停用不改写商品值（商品存的是名称快照，非外键）；映射只改 `master_products` 四列；导入只建主数据。契约在 `packages/contracts` 做兼容增量并由 `npm run openapi` 同步；`packages/contracts/` 与 `apps/api/migrations/` 变更在 impact-map 为 `all`。 | `MASTER_DATA_SPEC` §10；`WEB_UX_SPEC` §12 |
| P11-15 | **测试边界与 impact-map**：P11 改 `apps/web/config/`、`apps/web/src/pages/`、`apps/web/src/components/`，impact-map 必然展开 `all`——子批**改用任务合同列出的定向 spec 集**（`master-b6a`、`master-search*`、`master-first-page`、`master-option-columns`、`master-numbering`、`master-import`、`master-dropdown`、`form-dropdowns`、`product-batches`、`product-code-hidden`、`owner-filter`、`p5-3-owner-capability-catalog`、`custom-fields`、`custom-field-search`、`custom-field-values`、`numbering`、`retry-numbering`、`catalog-*`、`sidebar-ia`、`hover-tooltip`），新增 spec 先同步 `tests/e2e/impact-map.json`；**禁止删断言、放宽阈值、加 retries/sleep/fixme 掩盖**；既有断言按新规格同步（`sidebar-ia` 22 项含 `/configuration`、`/system/document-numbering` 退出侧栏）。全量只留组级 L3。 | `TEAM_TEST_GOVERNANCE` §21；`AGENTS.md`「P11 组级 L3」 |
| P11-16 | **设计理念审计（组级门禁）**：P11 有 UI 改版（IA/页签/列/首屏/抽屉），组级 L3 前由**非实现者**审计 基础资料 6 页签 + 业务配置 3 页签 + 条码目录查询/管理目录；按 aligned / acceptable deviation / principle gap 三判，principle gap 阻断；报告 `.local/p11-visual-audit.md`、证据 `.local/evidence/p11-visual/`（1440/1280 + 关键态，不进 Git）；参考 `.local/evidence/master-config-redesign/` 只作理念参考、非像素标准；禁止为新库/字体或像素返工。审计通过 ≠ L3 通过 ≠ 可合并。 | `TEAM_TEST_GOVERNANCE` §18/§21；`AGENTS.md`「设计理念审计」 |
| P11-17 | **P11 组级 L3 与候选冻结**：P11 为**合并发布单元**（P11-1/2/3 串行）。子批只做 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审，**禁止子批跑完整 test/E2E**；全部子批 + 评审 + 设计审计通过后，在含 **P6+P7+P8+P9+P10+P11 累计代码 + 全部 closeout docs** 的候选 SHA 上跑**一次**完整 `npm run test` + **一次**完整 `npm run test:e2e`（主/目录分别执行、记录、判定；`retries=0`、`workers=1`、独立临时库、先清 4313/5176/4312/5175 与 `maozhi_test_*`）。**closeout 文档必须先入候选 SHA，L3 通过后不得再追加任何提交（含 docs）**；失败冻结证据到 `.local/evidence/p11-l3/`、分类 产品/测试/环境/共享状态、缩小复现（单 spec→单用例→`--repeat-each=5`，repeat5 不覆盖首次失败）、修复落新 SHA 后重做完整 L3；同 SHA 同条件一次、每批默认最多 2 次、第 3 次须队长/用户批准；数字/证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/`；**L3 通过 ≠ FL 关闭 ≠ 可合并**，不私自 push/合并。 | `AGENTS.md`「P11 组级 L3 与合并候选冻结」；`TEAM_TEST_GOVERNANCE` §21；`IMPLEMENTATION_PLAN` P11 |
| P11-18 | **子批与任务卡**：P11-1 分组 + 基础资料（IA/计数/搜索/质量/导入导出/引用摘要/1280 + `058` 导入扩展与字典表）→ P11-2 业务配置（字典 API/Web、商品校验、存量映射、字段配置/编号规则迁入、重定向）→ P11-3 条码目录（查询优先 + 管理目录）→ 组末候选 + 设计审计 + 完整组级 L3 + closeout。依赖：P11-2 依赖 P11-1（058 已建表）、P11-3 依赖 P11-2（侧栏/路由稳定）、组末依赖三子批全部评审通过；**不得跳卡并做**。**打印配置（B9）不建任务卡**。 | `IMPLEMENTATION_PLAN` P11 任务表 |
| P11-19 | **思考档位**：spec/backend/web/verifier/reviewer = `high`，registrar = `low`，禁止 `max`；建队/加成员必须显式传 `reasoning_effort`，不得空白继承。 | `AGENTS.md`「Agent 思考档位」 |
| P11-20 | **明确不做**：B9 打印配置实现、任意自定义枚举/多级字典/按货主隔离字典、批次独立页面、报表中心/收藏页、逐字段默认/静默记忆、库存估值/ABC/效期、P12 系统管理与账号身份、PDA/小程序、新 UI 库/字体、主工作区改动、合并/push。 | `MASTER_CONFIG_TEAM_ALIGNMENT` §5；`MASTER_CONFIG_GROUP_REVIEW` §5.1/§10；`AGENTS.md` 红线 |
| P11-21 | **组级候选冻结与 L3 执行（2026-12-11 T8）**：三卡（后端 `863bb8da`、Web `cdee09a4`、条码 `95ef8348`）+ 修复 `4647f177` 完成，独立 L2（T10）与 Web/UX 评审 + 设计审计（T7）通过；候选 `codex/p11-candidate` = `master 51fee3fa` + `--no-ff` 合并 `codex/p11-master-config@4647f177`（`b62ef185`）+ closeout docs，含 **P6+P7+P8+P9+P10+P11 累计代码 + 全部 closeout docs**；实测 **39 path / 15 hideInMenu / 侧栏 22 / 报表 7**、迁移 **116 个文件/最新 058**（P12 顺延 059）、B9 `/print-config` 零实现。组级 L3 在候选 SHA 上执行**一次**完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库）；**L3 启动后候选冻结、通过后不追加任何提交（含 docs）**，失败冻结/分类/隔离、`repeat5` 不覆盖首次失败、修复落新 SHA 后重做完整 L3；L3 数字与证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3/`（不进 Git）；**L3 通过 ≠ FL 关闭 ≠ 可合并**，不合并/不 push。 | `P11_ACCEPTANCE`；`AGENTS.md`「P11 组级 L3」；`TEAM_TEST_GOVERNANCE` §21 |
| P11-22 | **R1 未通过、T11 修复与 R2 候选（2026-12-11 T12）**：R1 候选 `ed308695` 完整单测 **1043/1044**（唯一失败 `apps/api/tests/migration-chain.test.ts:34`：P11 新增 058 后写死 4 次 `migrateDown` 只回退到 055，054 表仍在；P11 漏改本文件，属**确定性测试 drift**，干净 worktree 隔离复现）；完整 E2E 主 **325/582**、目录 **21/22**，根因是 R1 候选 worktree 的 `node_modules` 为 junction，Umi Max MFSU vendor chunk 解析错误致 `render is not a function`（同 SHA 在 `.local/p11-work` 真实 node_modules 下 `accounts` 2/2、`catalog-handoff` 1/1 通过），归因**环境**、不登记 FL。T11 `a261d599` 仅补 `migration-chain.test.ts` 的 058 down 一步（隔离 2/2、受影响链 8/8，不删/不放宽断言）。R2 候选 `codex/p11-candidate-r2` = `master 51fee3fa` + `--no-ff` 合并 `codex/p11-master-config@a261d599`（`0b2e41ce`）+ closeout docs，含 P6…P11+T11+docs；R2 在 `.local/p11-work` **真实 node_modules**（无 junction、清旧 MFSU cache）上执行**第 2 次也是本批最后一次**完整 L3（主/目录分别、`retries=0`、`workers=1`），先复制失败附件再隔离；L3 后冻结、不追加提交（含 docs）、不 push/不合并；**不再自动第 3 次**；**L3 通过 ≠ FL 关闭 ≠ 可合并**。 | `P11_ACCEPTANCE` §6；`.local/p11-test-ledger.md`；`TEAM_TEST_GOVERNANCE` §21.5 |

规则：①本条登记 P11 规格/设计口径与子批拆分，**不替代实现与验收**；②与 `MASTER_CONFIG_GROUP_REVIEW` 已确认方向、`MASTER_DATA_SPEC`/`CATALOG_PAGE_SPEC`/`NUMBERING_SPEC`/`PRINT_SPEC` 及 Q2/Q5 等既有决议一致；P11 只改变资料与配置分组的页面归属与展示，不改变库存/单据/审计/条码发布/编号发号语义；③计数以 `apps/web/config/routes.ts` 与 `SIDEBAR_GROUPS` 实测为准（基线 38/14/22/7，P11 预期 39/15/22/7，实施后必须实测复核）；迁移以 `apps/api/migrations` 实测为准（114，最新 057；P11 仅 058，P12 顺延 059）；④`field 配置/编号规则` 只换页面与路由，不改其 API 与数据口径；⑤**B9 打印配置不在本批**，不得以本卡作为 `/print-config` 实现授权；⑥P11 组级 L3 只按 P11-17 执行，数字/证据只落 `.local`，仓库内文档不预写当次 L3 结论；⑦未实现前不得写成已完成，不得声称字典已落库/商品校验已生效/条码目录已改版。

## 列表默认视图 LIST-DEFAULT-VIEW（P10，登记，2026-12-10 requirements 门禁通过；2026-12-11 实现/评审/独立验证完成，候选与组级 L3 收口）

2026-12-10 按 P10 requirements 门禁把原候选需求（[LIST_DEFAULT_VIEW_SPEC.md](LIST_DEFAULT_VIEW_SPEC.md)、[FILTER_DEFAULT_REQUIREMENT.md](FILTER_DEFAULT_REQUIREMENT.md)）升级为可执行规格。基线 `master 6ade9c3b`（P9 已合并；P10/P11 规格已归集；预览按队长口径 P9）；工作区 `.local/p10-work`、分支 `codex/p10-list-default-view`，均从 `6ade9c3b` 新建。**本门禁只改文档，未写产品代码/测试/迁移，未应用数据库，未合并/未 push。**

| # | 决定 | 依据/落点 |
|---|---|---|
| P10-1 | **显式默认视图**：每个用户、每个页面（保存视图 `kind`）**最多一个**默认视图；默认视图必须是**已保存视图之一**，应用效果与手动选中该视图完全一致（条件+排序+列+单位）。不是逐字段默认值、不是静默记住上次筛选、不是组织级/全局默认。**Q2「不记忆上次货主」继续生效**——Q2 约束临时上次选择，默认视图是用户显式保存并显式设为默认、名称常显可清除的可解释条件。 | `LIST_DEFAULT_VIEW_SPEC` §1；`FILTER_DEFAULT_REQUIREMENT` §0/§4；`WEB_UX_SPEC` §14.15；Q2 |
| P10-2 | **覆盖 10 页/10 kind**：`/inbound`、`/outbound`、`/audit`、`/stock/query`、`/reports/details`、`/reports/stock-summary`、`/reports/stock-ledger`、`/reports/aging`、`/reports/turnover`、`/reports/count-variance`。`/stock`、`/stock/as-of`、`/statements`、`/stocktakes`、`/cycle-counts`、`/exceptions` 等**当前不渲染保存视图入口**，P10 不新增视图入口、不做默认视图。 | `LIST_DEFAULT_VIEW_SPEC` §2；2026-12-10 `6ade9c3b` 只读核对 |
| P10-3 | **优先级固定**：`URL 显式业务筛选 > 默认视图 > 内置全部`。进入页面只看原始 URL，除 `page/pageSize/sortBy/direction`（`traceId` 永不进 URL、`listReturn` 存 router state）外的任何非空参数都算显式业务筛选 → 按 URL、不套默认；下钻/相关分析/报表互链携带的条件不被默认覆盖；页面新增非筛选键须在该页规格登记。 | §4.1；`WEB_UX_SPEC` §14.15 |
| P10-4 | **首次查询前应用且不改写 URL**：默认视图在首个查询 key 上生效（`effective={...页面默认,...view.params,...fixed}`），禁止先请求全部再二次请求/`useEffect` 校正；列也首屏生效；判定只在进入时做一次，之后由用户动作驱动；默认应用不写 URL（刷新仍套默认，浏览器返回不被污染）。 | §4.2/§4.3 |
| P10-5 | **退出默认态**：提交查询/改任一业务筛选/切状态标签/应用其它视图/改排序/点清除 → 退出并写 URL；翻页、改每页条数、改列宽/显隐/固定/顺序不退出。已交互后刷新按 URL（等价保留用户操作），不再显示顶部条；未交互刷新仍套默认。 | §4.4 |
| P10-6 | **菜单/动作（双外壳同一套）**：`DocumentViewMenu`（下拉）与 `ListViewToolbar`（筛选卡内下拉+名称+按钮组）承载可不同，但动作、文案、默认标记一致。内置项「默认视图」改名「全部」；默认项显示主色 `★`+文本「默认」；动作顺序 保存当前视图… → 另存为… → **重命名…（新增）** → 设为默认视图 \| 取消默认视图 → 删除（危险、二次确认）。每页唯一默认，设新默认直接替换不弹二次确认；重命名/删除/同名覆盖同步维护默认指向；删除默认视图回落全部。 | §5.1；`PAGE_REDESIGN_SPEC`「列表默认视图（P10）」；`WEB_UX_SPEC` §14.15 |
| P10-7 | **顶部条**：默认态在筛选区之后、结果区之前（报表壳在筛选后、KPI 前）显示单行 `默认视图：{名称} × [查看全部]`，32px、不换行、无默认不占位；`×`/「查看全部」等价：清筛选、保留列设置/列宽/页大小、回第 1 页、退出默认态；导出按当前生效条件不变。 | §5.2 |
| P10-8 | **失效与兜底**：默认视图引用的仓库/货主停用或不存在 → 忽略该条件、保留其余条件并给具体中文提示（「默认视图中的仓库「W02」已停用，已忽略该条件」）；视图名不存在/`default` key 非法/参数键不被该页接受 → 回落全部 + 「默认视图已失效，已回到全部」，悬空名与非法 key 自愈清理。**任何情况不自动改写用户视图或默认内容**，重新启用后恢复条件；停用的“有效集合”以该页当前筛选选项为准，无法判定按无法识别整体回落。 | §5.3 |
| P10-9 | **本地存储**：`b6b-list-default-view:${encodeURIComponent(identity)}:${kind}:v${WEB_LIST_VIEW_SCHEMA_VERSION}`，值 `{ "name": "视图名" }`；`identity=anonymous` 不读不写；**不改现有 `b6b-list-views:...` key/结构/上限/校验，不提高 `WEB_LIST_VIEW_SCHEMA_VERSION`（仍 1）**，不把 `isDefault` 并入每个视图；清 `localStorage` 不崩；不跨设备同步，不做服务端 `defaultViewId`。 | §6；`WEB_UX_SPEC` §12/§14.15 |
| P10-10 | **无 API/契约/迁移/权限/写链**：`apps/api`、`packages/contracts`、`apps/api/migrations` 零 diff（迁移 114、最新 057）；不改库存/单据/审计写链，无新权限点（admin/operator 同权，仅本机显示偏好）；**不新增路由（含隐藏）/侧栏项**，保持 **38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7**；不改 URL 结构与列偏好 key/服务端 `list-preferences` 规则。 | `LIST_DEFAULT_VIEW_SPEC` §7；`PAGE_INVENTORY` P10 注 |
| P10-11 | **隔离与健壮性**：账号 A 不影响 B、页面 A 不影响 B；不记忆“上次选择”；`localStorage` 不可写时内存态可用并给中文失败提示、不白屏不半写；默认/视图两写失败不得出现“视图已改名但默认仍指旧名”。 | §6.3/§5.1；验收 A15–A18 |
| P10-12 | **测试边界**：子批只做 `check:preflight`+`build`+定向单测+`test:e2e:impact --base=origin/master` 受影响 spec+独立验证/评审，**禁止完整 test/E2E**；同步 `inbound-list-toolbar`/`document-list-filters`/`audit-page`/`web-list-preferences`/`b6i4-resize-lifecycle`/`b6b-preferences` 等现有视图断言（按新文案，不删断言/不放宽/不加 retries），新增 `list-default-view` spec 并发同步 `tests/e2e/impact-map.json`（无映射 fail closed）。 | §9.1；`TEAM_TEST_GOVERNANCE` §20 |
| P10-13 | **设计理念审计**：P10 有 UI 变化（菜单/顶部条/失效态），组级 L3 前由**非实现者**审计 10 页；按 aligned / acceptable deviation / principle gap 判定，principle gap 阻断；报告 `.local/p10-visual-audit.md`、证据 `.local/evidence/p10-visual/`（不进 Git）；禁止为对齐参考引入新 UI 库/字体或像素返工。 | §9.2；`AGENTS.md`「设计理念审计」；`TEAM_TEST_GOVERNANCE` §18 |
| P10-14 | **P10 组级 L3 与候选冻结**：P10 为合并发布单元（子批串行）。全部子批+评审+审计通过后由基线建候选分支 `--no-ff` 合并 `codex/p10-list-default-view`，候选含 **P6+P7+P8+P9+P10 累计代码 + 全部 closeout docs**；在候选 SHA 上跑**一次**完整 `npm run test`+**一次**完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；closeout docs 入候选、**L3 通过后不得追加提交（含 docs）**；失败冻结/分类/隔离、repeat5 不覆盖首次失败、修复落新 SHA 后重做完整 L3；同 SHA 同条件一次、每批默认最多 2 次、第 3 次须队长/用户批准；数字/证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/`；**L3 通过 ≠ FL 关闭 ≠ 可合并**，不私自 push/合并。 | `AGENTS.md`「P10 组级 L3 与合并候选冻结」；`TEAM_TEST_GOVERNANCE` §20；`IMPLEMENTATION_PLAN` P10 |
| P10-15 | **实现与收口口径（T5 登记）**：①失效校验目录（前 200 条）**请求成功时未命中即按“不存在”处理**——忽略该条件并提示；目录失败/空时不判定、保留条件；主数据超过 200 条可能误忽略仍有效条件，登记 residual（T9-01 文档与实现对齐，不改代码）。②取消默认后可能产生 1 次列偏好 `PUT`（T9-02）、rename 遇“仅 default 写失败”半状态下次进入自愈回全部（T9-03）、重选默认 no-op 守卫按名称+参数比较（T9-04）均为 **low residual，不阻断**，留后续批。③A18 写失败保留**会话内存默认**、刷新后无默认。④候选 `codex/p10-candidate` 从 `master 6ade9c3b` `--no-ff` 合并 `codex/p10-list-default-view@a7167078` + closeout docs；L3 后冻结、不追加（含 docs）；不 push/不合并、不重建预览。 | `LIST_DEFAULT_VIEW_SPEC` §5.3/§6.2/§6.3；`P10_ACCEPTANCE` §5/§6；`TEAM_TEST_GOVERNANCE` §20 |
| P10-16 | **第 2 次组级 L3 与 R1 处置（T11 登记）**：R1 候选 `a26de3dd` 上完整单测 1034/1034、E2E 主 570 passed/3 failed（1 条 `list-default-view.spec.ts:385` 共享状态测试漂移 + 2 条既有 FL-09 54/52 ms）、目录 20/20 → **未通过**。T10 `15b0a339` 仅改 `tests/e2e/list-default-view.spec.ts`（唯一车辆号 marker + 过滤后断言，原覆盖保留；repeat 30/30、受影响 9/9、preflight 0），登记 FL-22，**非产品缺陷**。R2 候选 = `a26de3dd` + `--no-ff` 合并 `15b0a339` + closeout docs，在最终候选 SHA 上做**第 2 次**完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库）；若仅剩 FL-09 既有例外，按既有例外记原始数字、不写全绿、不关 FL，并报用户决定；**不再自动第 3 次**；R2 后冻结、不追加（含 docs）、不 push/不合并。 | `P10_ACCEPTANCE` §7；`.local/p10-test-ledger.md` §L3 R1/R2；`E2E_FLAKE_LEDGER` P10 段/FL-22 |

规则：①本条登记 P10 规格/设计口径，不替代实现与验收；②与 Q2、`WEB_UX_SPEC` §12 本地保存视图、`PAGE_REDESIGN_SPEC` 视图菜单口径一致；③任何页面/计数变化须以 `routes.ts` 实测重核并同步 `PAGE_INVENTORY`/`WEB_UX_SPEC`；④P10 实现批只按本合同与 §10 建议子批执行，不扩大范围；⑤未实现前不得写成已完成，不得声称跨设备同步/组织默认/逐字段默认。

**执行状态（2026-12-11 T5→T11）**：P10-1 公共能力 `cbb23e4b`、L2-01 修复 `5c32f6db`、T4 评审修复 `a76706a6`/`fed6039f`（docs `a7167078`）完成，最终子批 HEAD **`a7167078`**；T3 独立 L2 首轮因列稳定性未通过、T7 复验与 T9 复评 **pass**，10 页设计审计 **pass**（principle gap 0，无 blocker/high/medium）。候选 R1 `a26de3dd` 实测 **38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7**，迁移 **114（最新 057）**，`apps/api`/`packages/contracts`/`apps/api/migrations` 零 diff、`routes.ts`/`sidebar-menu` 零 diff、无新依赖/权限/写链。**R1 组级 L3 未通过**：单测 1034/1034；E2E 主 570 passed/3 failed（1 条 P10 spec 共享状态测试漂移 + 2 条既有 FL-09 54/52 ms）、目录 20/20；T10 `15b0a339` 修复测试隔离（repeat 30/30、受影响 9/9、preflight 0，FL-22 关闭）。R2 候选 = `a26de3dd` + `--no-ff` 合并 `15b0a339` + closeout docs，在最终候选 SHA 上做第 2 次完整 L3；数字/证据只落 `.local`。**候选冻结、L3 后不追加提交（含 docs）、未合并/未 push；合并与预览需用户明确批准；L3 通过 ≠ FL 关闭 ≠ 可合并。**

## P5-3 货主能力档案与独立条码目录（生效，2026-12-07 t1 规格/设计口径；实现/评审完成，L3 R3 未通过（单测 1004/1004、目录 20/20、主套件 461/463 仅 FL-09 2 条）；R2 共享状态失败已修复；未合并/push）

2026-12-07 按 P5-3 已确认范围，落地为专项规格 [P5_3_SPEC.md](P5_3_SPEC.md) 与设计 [P5_3_DESIGN.md](P5_3_DESIGN.md)。基线 master `1f81cd9d`（P5-2 已合并、054 已应用预览、docs governance 已合并）；**t1 只读核对并只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push**。实现与验收以规格/设计为准；后续补充验证数字只增不删。

**状态更正（2026-12-07 晚，当前生效）**：P5-3 已按用户批准的 FL-09 例外以 `--no-ff` 合并 master **`912ccc5d`** 并 push；**055/056 已应用本地预览**（`maozhi_preview_ee33f6c8441a55c0`，schema 56 条、末条 056；未写业务数据、生产未应用）。下文 t7 R1/R2/R3 中的“未合并/未 push”“055/056 未应用预览”“不可合并”均为当时历史，不再作为当前状态；L3 R3 数字与 FL-09 保持 OPEN 的事实不变。

| # | 决定 | 落点 |
|---|---|---|
| P53-1 | **能力档案按货主版本化**：每货主连续版本号 + 当前 head/revision；保存即生效、旧版本不可变、不可回滚（只能复制旧配置为新版本）；新单绑定建单时版本，旧单/历史单不回改。 | `P5_3_SPEC` §4.1；`P5_3_DESIGN` §3 |
| P53-2 | **商品字段只收紧不放宽（P17-5/P17-6 扩展到库存展示/客户图/截止库存 Excel，并确定业务编码取 `external_code`；本行历史保留）**：内置+product 自定义字段可配可见/必填/可搜索/导出；`name/model` 始终可见必填，全局必填不可取消、全局不可搜索/导出不可开启；隐藏不删历史值，只影响表单/选择器/导出。 | §4.2；`P5_3_DESIGN` §3.2/§3.6 |
| P53-3 | **搜索展示**：`search.resultFields` 决定商品选择器/搜索结果列顺序；关闭字段的显式筛选 422；关键字 `q` 仍用现有 `search_text`，不按货主重做全文索引。 | §4.3；`P5_3_DESIGN` §3.6 |
| P53-4 | **计量默认+允许+商品覆盖**：`defaultMode` 只作默认；`allowedModes` 对新行执行（不在集合内 422 `MEASURE_MODE_NOT_ALLOWED`）；商品覆盖只能更窄；默认必须落在最终允许集合。**`MULTI_OWNER_SPEC` §5.2 “货主偏好只作默认、不校验不阻断”中货主能力档案部分由本条取代**（仅新行；无档案时旧 `preferred_measure_mode` 仍只作默认不阻断）。A4“默认包吨不阻塞件重”仍成立。 | §4.4；`P5_3_DESIGN` §3.7 |
| P53-5 | **现场作业默认**：`defaultPickMode` 只决定出库作业初始入口/焦点；扫码与手选始终可切换、服务端不阻断、不成为通道开关。 | §4.5；`P5_3_DESIGN` §3.6/§8.3 |
| P53-6 | **目录配置**：启用开关、固定 `whitespace_txt_v1`、规格/条码/重量/可选商品编码列位置、`kg/g/t` 单位、`full_exact` 完整码；不截前三位、不做前缀/大小写归一、前导零保留；换算后必须精确 100g。 | §4.6；`P5_3_DESIGN` §5.3 |
| P53-7 | **目录按货主独立**：`catalog_versions.owner_code/owner_version_no` + 每货主 `catalog_owner_heads`；同货主内完整码唯一，不同货主同码并存；版本按货主连续、旧版只读、不删除。 | §6.1/§6.2；`P5_3_DESIGN` §5.1/§5.2 |
| P53-8 | **旧全局目录冻结**：现有版本全部标记 legacy/owner=NULL，不自动归属、不猜默认货主；`catalog_head` 冻结为只读 `catalog_legacy_head`；提供“复制为货主候选”（条目/原文件/哈希原样，不重新解析、不改码），原版本和扫描事实不变。是否自动归属可证明单一货主的旧版列为待确认，本批不做。 | §6.6；`P5_3_DESIGN` §5.6 |
| P53-9 | **owner 查码**：只查该货主当前 published 版本；未命中且他货主有同码 422 `BARCODE_OTHER_OWNER`；旧全局目录不参与新作业写路径查码；目录只供查资料/预填，不写库存。 | §6.5；`P5_3_DESIGN` §5.5 |
| P53-10 | **导入解析**：按能力配置列映射/单位/商品编码列解析；未映射商品行允许（仅资料），跨货主商品整版拒绝；重复完整码整版拒绝；不自动创建商品/批次、不解析条码含义。 | §6.3；`P5_3_DESIGN` §5.3 |
| P53-11 | **权限**：能力读取/目录读取登录态（admin/operator）；能力保存、目录上传/复制/放弃/重建/发布为 admin；operator 写 403 零写入；小程序渠道目录管理 403。（**历史行：其中“目录上传 admin-only”已由 P53-18 按 MU-13 修正为 operator 可上传候选；发布/复制/放弃/重建仍 admin**） | §8；`P5_3_DESIGN` §9 |
| P53-12 | **审计/幂等/错误码**：`owner.capability.save`、`catalog.upload/publish`（补 owner/版本）、`catalog.copy_legacy`；写命令 Idempotency-Key + 输入哈希；`CAPABILITY_CONFIG_INVALID`/`CAPABILITY_BASE_CHANGED`/`CAPABILITY_UNCHANGED`/`MEASURE_MODE_NOT_ALLOWED`/`OWNER_FIELD_REQUIRED`/`OWNER_FIELD_NOT_SEARCHABLE`/`OWNER_FIELD_NOT_EXPORTABLE`/`OWNER_CATALOG_DISABLED`/`OWNER_REQUIRED`/`BARCODE_OTHER_OWNER`/`CATALOG_OWNER_MISMATCH`/`CATALOG_LEGACY_IMMUTABLE` 等。 | §8；`P5_3_DESIGN` §7/§9 |
| P53-13 | **迁移拆 055/056**：055 货主能力档案（两表 + 入库/出库单 `capability_version_id` 可空），056 条码目录 owner 化（owner 列/版本号/heads/条目商品映射/旧 head 冻结）；056 依赖 055；down 有版本/绑定/owner 目录/商品映射拒绝；旧库新接口 409 `SCHEMA_NOT_MIGRATED`。**P12-1 原登记 055 顺延为 057+**。 | §7；`P5_3_DESIGN` §6；本文件 P12 段 |
| P53-14 | **不新增侧栏/路由**：能力配置挂 `/master-data?tab=owners` 行内“作业设置”抽屉；目录按货主是 `/catalog` 页内选择器与只读历史面板；保持 P5-2 后 **32 path / 12 hideInMenu / 18 侧栏 / 报表 5 项**。 | §9；`P5_3_DESIGN` §8 |
| P53-15 | **不做**：多租户/组织权限/复杂 RBAC/审批；货主编码展示；通用截前三位/条码含义解析；通用拖拽表单生成器；PDA/微信/B9；库存键/桶键/`stock_journal`/报表默认口径；目录自动建商品/批次、xlsx/csv、批号/等级列（留 P4-6/后续）；历史单据迁移；能力版本回滚。 | §2.3；`P5_3_DESIGN` §12 |
| P53-16 | **首版目录格式**：继续空白分隔 TXT；xlsx/csv、自动建商品/批次、批号/等级列不在 P5-3。 | §4.6/§6.3 |
| P53-17 | **验收分组**：P53-A1…A11 业务（双计量/第三家/同码/不截码/旧版回放）；P53-B1…P53-B7 能力档案/目录配置/权限/审计/幂等；P53-M1/P53-M2 055/056 迁移与回滚；第三家为合成数据、全部经配置/API 建立，不写死中新/加成。T4/T5/T6/T7 覆盖 A/B/M。 | `P5_3_SPEC` §10；`P5_3_DESIGN` §10 |
| P53-18 | **目录上传权限按 MU-13（2026-12-07 用户确认，修正 P53-11 的上传部分）**：**operator 可上传目录候选（只建候选，不发布）**；operator **不能**发布/复制/放弃/重建；**admin 可发布/复制/放弃/重建**；能力保存仍 admin；读取为登录态。上传只创建候选，不切换当前目录；P53-17 验收分组不变，P53-B7 按本口径断言（operator 候选上传 200、发布/复制/放弃/重建 403）。 | `P5_3_SPEC` §8；`P5_3_DESIGN` §7/§9；P53-11 |
| P53-19 | **通知目录新鲜度口径（2026-12-07 登记，来自 T15 非阻断提醒）**：通知扫描（`catalog_stale`）按 `p53CatalogReady` 选表；未应用 056 的旧库仍读 `catalog_head`；056 库以 `catalog_legacy_head` + 各货主 `catalog_owner_heads` 关联的 published 版本中最新 `published_at` 为“最近发布”，任一货主发布新目录即刷新并在下一次扫描解除提醒，冻结旧目录不产生永久误报；扫描只读，不改旧版本/原文件/扫描事实/库存。 | `P5_3_DESIGN` §5.9；`P5_3_SPEC` §6.4 |

规则：①本条登记 P5-3 规格/设计口径与迁移判断，不替代实现与验收；②与 `MULTI_OWNER_SPEC` §5/§7（双计量、目录辅助键、按货主隔离）一致，P53-4 仅取代其中“货主偏好不校验”的旧表述并保留无档案回退；③P5-0 实发状态、P5-1 趟次、P5-2 月单/对账、B9、P9、PDA/小程序冻结不变；④实现中的字段/错误码微调回写规格/设计；改业务口径须先改本条；⑤未合并 master、未应用 055/056 预览之前不得写成已完成。

2026-12-07 t7 集成收口（**L3 R1 未通过，未合并/未 push**）：产品/测试字节 `55474a6a`（T16 Web 修复；运行期他人 docs-only `79140999` = P53-19，产品/测试字节未变），worktree 干净。完整单测 `npm run test` **未通过：tests 1004 / pass 978 / fail 26（exit 1，3,509,137.67 ms）**——26 条全部为旧迁移链/旧库契约测试（`apps/api/tests` 21 个文件）：①055/056 加在迁移链头后，旧测试按条数硬编码的连续 `migrateDown` 整体错位 2 步（`Missing expected rejection`/表未删除）；②`fixture()` 在 056 就绪时默认 `seedOwnerCatalog`，`rewindTo()` 退 056 被 down 守卫拒绝「已存在货主条码目录版本」；③`catalog-abandon-migration` 仍按 pre-056 旧库可上传断言（T14 F2 后应为 409 `SCHEMA_NOT_MIGRATED`）。P5-3 功能套件（capability/catalog-owner/dual-measure/edit-measure/audit-registry/056 通知扫描/目录 OpenAPI/055-056 迁移）本轮全部通过。归类 **测试**；产品 056 down 守卫与旧库 409 符合 P53-13/§8，非产品缺陷。完整 E2E **未运行**（单测硬门禁确定性失败，按纪律不在同 SHA 追加/重跑；主/目录均未判定通过）。→ **本批 L3 未通过、不可合并**；修复须落新 SHA 后做本批第 2 次常规 L3（完整 test + 完整 E2E 主/目录分别、`retries=0`）。**055/056 未应用预览**（预览库 `maozhi_preview_ee33f6c8441a55c0` 54 条迁移、末条 `054_p52_owner_statements`、无 055/056 表；指纹 126 行/4637 包/1393.1562 吨、journal 846、bucket 0 未变）；生产/实体设备未验收。验收 [P5_3_ACCEPTANCE.md](P5_3_ACCEPTANCE.md)；失败证据 `.local/evidence/p5-3-t7-l3-r1/`（不进 Git）。

2026-12-07 t7 集成收口 **L3 R2（未通过，未合并/未 push）**：T19 测试修复 `b86d65c7`（父 `0368ffd8`；仅 16 个 `apps/api/tests/` 路径含 `p53-fixture.ts`，产品/迁移/契约/Web 字节仍 `55474a6a`），T20 复审 pass；worktree 干净。**完整单测 `npm run test` 通过：tests 1004 / pass 1004 / fail 0 / skipped 0（exit 0，3,526,379.83 ms）**。**完整 E2E 主套件未通过：463 项中 417 passed + 46 failed，flaky 0，skipped 0（exit 1，4,161,860.26 ms）**；**目录套件未完成**（运行至 9/20 用例时会话额度中断，无 summary.json/catalog.json，不判定通过）。失败时序：前 77 个 spec 全绿，首个失败为 `p5-1-trips-plan`（6/7），随后 p5-2/p5-3/shipment/stocktake/web-ux-b/inventory 等级联。**根因（已缩小复现，归类共享状态/测试隔离）**：①`tests/e2e/owner-filter.spec.ts:34-39` 在共享 E2E 库把 DEMO-SUPPLIER `preferred_measure_mode` 永久改为 `piece_weight`（P1-3 时该列仅展示、注释如此），P5-3（P53-4）起该偏好成为无能力版本时新单默认 → 后续 spec 新建行默认件重、确认缺桶 422 `BUCKET_REQUIRED`/桶 UI 超时；②`p5-3-owner-capability-catalog` 的 3 条为发布门禁被前序旧协议请求占用（`CATALOG_PUBLISH_BLOCKED`），该 spec 独立运行 7/7 通过。隔离证据：`p5-1` 单跑 **7 passed**；`owner-filter → p5-1` 顺序 **5 failed / 18**（确定性）。→ **本批 L3 未通过、不可合并**；需测试修复（owner-filter 恢复货主偏好、p5-3 发布门禁隔离）落新 SHA，再做**第 3 次常规 L3（需用户批准）**（完整 test + 完整 E2E 主/目录分别、`retries=0`），禁止同 SHA 重跑。**055/056 未应用预览**（54 条迁移、末条 054、无 055/056 表；指纹 126/4637/1393.1562、journal 846、bucket 0 未变）；生产/实体设备未验收。证据 `.local/evidence/p5-3-t7-l3-r2/`（report.json/main.log/e2e.log/catalog.log 片段 + 隔离日志；失败用例 trace/截图目录被随后隔离运行的 outputDir 清理覆盖，如实记录）；验收 [P5_3_ACCEPTANCE.md](P5_3_ACCEPTANCE.md) §3.2。

2026-12-07 t7 集成收口 **L3 R3（硬门禁未通过，未合并/未 push）**：T21 E2E 测试修复 `d6a8ee57`（父 `3ff35c60`；仅 2 个 `tests/e2e/` 路径：`owner-filter.spec.ts` 在 `beforeAll` 保存并在 `afterAll` 恢复 `default_customer_code/preferred_measure_mode/preferred_pick_mode` 原值（含 NULL）；`p5-3-owner-capability-catalog.spec.ts` 发布前删除无 `pda_handoff_clients` 引用的 `catalog_client_activity` 残留，不放宽 `CATALOG_PUBLISH_BLOCKED`、不触碰扫描事实/交接记录），T22 复审 pass；产品/迁移/契约/Web 字节仍 `55474a6a`。按 T7 派发合同在最终稳定 SHA 执行本批**第 3 次常规 L3**（工作区干净；`workers=1`、`retries=0`；主/目录分别执行、分别记录）。**完整单测 `npm run test` 通过：tests 1004 / pass 1004 / fail 0 / skipped 0（exit 0，3,377,829.65 ms）**；**完整 E2E 主套件：463 项中 461 passed + 2 failed，flaky 0，skipped 0（exit 1，3,438,282 ms）**；**目录套件：20/20 passed，flaky 0（exit 0，357,978 ms）**；汇总 `ok=false`、`exitCode=1`。失败仅 **FL-09 `list-ux-a-resize.spec.ts:50` inbound 51 ms / outbound 55 ms 长任务超 50 ms 阈值**（既有 OPEN 环境/性能项；本批未改该 spec 与拖拽路径）；隔离 `--repeat-each=5 --retries=0` **10/10 passed（2.2 分钟）**、未复现，按关闭标准**保持 OPEN**（一次隔离通过不算关闭）。R2 的共享状态级联在 R3 全量顺序中未复现（`p5-1-trips-plan`、`p5-3` spec 均通过；无 `BUCKET_REQUIRED`/`CATALOG_PUBLISH_BLOCKED`）。→ **主套件非全绿（461/463），按硬门禁本批 L3 未通过、不可合并**；FL-09 是否按用户例外处理需明确认定（2026-11-30 L-6 例外针对当时加载态批，未自动延伸至本批），055/056 预览未应用。证据 `.local/evidence/p5-3-t7-l3-r3/`（unit-test.log、e2e/report.json/main.log/catalog.log/catalog.json/summary.json/e2e-api.log/artifacts-main 失败 trace 截图（隔离前冻结）、e2e-console.log、fl-09-isolate-repeat5.log）；验收 [P5_3_ACCEPTANCE.md](P5_3_ACCEPTANCE.md) §3.3/§5；测试台账 `.local/p5-3-test-ledger.md` §14；`E2E_FLAKE_LEDGER` R32。

## 微信小程序 V1（P13-WX，登记，2026-12-06；**批次号更正 2026-12-12**）

> **批次号更正（2026-12-12）**：本条原登记的 **P13** 编号被「工作台 v2（P13，2026-12-12）」使用；微信小程序 V1 改称 **P13-WX**，`WECHAT_MINIAPP_P13_PLAN.md` 文件名保留（文中 P13-x 视为 P13-WX-x），不占用 P13 编号；其实施状态不变（未启动，等待 P12 收口与微信侧接口/appid）。以下原文保留，仅加本注。

微信小程序 V1 登记为 **P13-WX**（原 P13），排在 P12 系统管理/账号/端侧登录之后；在原 `apps/miniapp` 迭代，微信原生 + `@vant/weapp 1.11.7`，原生 navigationBar/tabBar，不新建工程、不换框架/组件库。

9 个工作流：WX-0 合同与登记、W0 原生壳与账号、W1 发货列表/详情、W2 扫码/手输/选件重、W3 本趟复核/回传、W4 库存、W5 单据与文件、W6 我的、W7 真机验收。页面→接口→字段→货主/计划/趟次/原行标识表见 `WECHAT_MINIAPP_P13_PLAN.md`。

已定：四入口 IA 保留，只做原生壳/登录 OpenID/日期 picker/去演示文案/加载空弱网/44px/吨位精度补丁；计划量、估算、本趟有效、回传、Web 确认实发分开，无值写“待确认”；微信端不确认/不扣库存；不做供应商/内部 UUID/货主编码；扫码/回传接口未补前不假装可提交。

缺件：appid/环境/AppSecret 部署、微信隐私与相机审核、微信可用扫码/提交/入库/文件端点、回执聚合接口、真机型号。无服务端表/迁移；依赖 P12 的 054 与小程序绑定。详见 `WECHAT_MINIAPP_P13_PLAN.md`、`WECHAT_MINIAPP_DEV_HANDOFF.md`、`WECHAT_MINIAPP_DEEP_REVIEW.md`、`MINIAPP_STACK_DECISION.md`。

## 系统管理 + 账号身份 + Web 壳（P12，requirements 定稿，2026-12-11）

**状态**：2026-12-12 实现、验证/评审与设计审计完成；组级 L3 **R1 未通过**（5 条壳测试 drift + 2 条 accounts 冷启动）、**R2 未全绿**（仅 FL-09/20/11 既有项），T10 `d8e2dbb6` 同步壳、T12 `3c164d08` 修复 FL-11 后，**用户批准第 3 次完整 L3（预算例外）；R3 候选 `codex/p12-candidate-r2` 冻结待 R3 执行，未合并/未 push。** 基线 **`master 2cd9ae8c`**（P11 已合并；预览按队长口径 P11）；子批工作区 `.local/p12-work`、分支 `codex/p12-system-mgmt`（最终 `856f60d6`），R1 `bd0e50ff`（合并 `b099832d` + docs）、R2 `912ec84f`（T10+docs）、R3 候选含 T12 `3c164d08` + R3 closeout docs。验收见 [P12_ACCEPTANCE.md](P12_ACCEPTANCE.md)。

本批只实现 **P12-1 / P12-2 / P12-3 / P12-6**；**P12-4 小程序 OpenID 绑定端侧、P12-5 PDA 持久化登录端侧冻结**；**B9 打印配置排除**：

| 批次 | 工作流 | 本批 | 范围 |
|---|---|---|---|
| P12-1 | ID-1 账号身份后端 | 实现 | 渠道会话 TTL（web/miniapp 8h、pda 30d 服务端预留）、`account_wechat_binding`（059）、OpenID 绑定/解绑/冲突、重置/停用联动、队列账号、审计、旧库降级 |
| P12-2 | SM-1 系统管理 IA | 实现 | 3 入口（`/audit`、`/system/accounts`、`/maintenance?tab=…`）、账号独立页、操作记录增强、角色可见性 |
| P12-3 | OPS-1 系统维护页 | 实现 | 4 tabs/URL、默认健康、备份/期间口径、库存切换高级危险区 |
| P12-6 | SHELL-1 Web 壳 | 实现 | 展开 208 六组标题/当前组展开；折叠 64 六分组图标 + hover/focus 浮层；环境标识 topbar；面包屑带组；不做全局搜索/新建；**必须在 P12-2 最终菜单后验收** |
| P12-4 | MP-1 小程序绑定 | **冻结** | 端侧 `wx.login`/静默登录/解绑/我的页/隐私文案不做；后端能力由 P12-1 提供 |
| P12-5 | PDA-1 PDA 持久化登录 | **冻结** | 端侧 7 天无操作/操作中不踢/401 延迟/Room `account`/队列恢复不做；服务端 30d 预留 |
| B9 | 打印配置 | **排除** | 不实现 `/print-config`；P12 后 40/15/23/7，B9 将来 41/15/24/7 |

已定稿：系统管理 3 入口；账号管理独立页且 operator 不显示；系统维护 4 tabs/URL、默认健康、库存切换进高级危险区；SHELL-1 展开/折叠六组、环境标识 topbar、面包屑带组、不做全局搜索/新建；小程序 OpenID 绑定账号且不采集昵称/头像/手机号；PDA 7/30 天、操作中不踢、队列不清；密码重置撤销全部会话并解绑小程序；打印配置仍留资料与配置另行排期；不做复杂 RBAC/SSO/多租户。**迁移：唯一 059（旧 054/055/056/057 登记均已被 P5-2/P5-3/P6-2/P11 占用或取代，历史保留）。** 详见 `SYSTEM_MGMT_P12_PLAN.md`、`SYSTEM_MGMT_DEV_HANDOFF.md`、`WEB_SHELL_REVIEW.md`、`WEB_SIDEBAR_COLLAPSE_ANALYSIS.md`、`ACCOUNT_IDENTITY_SPEC.md`、`MINIAPP_ACCOUNT_BINDING_SPEC.md`、`PDA_PERSISTENT_LOGIN_SPEC.md`。

| # | 决定 | 落点 |
|---|---|---|
| P12D-1 | **范围与冻结**：P12-1/2/3/6 在本批；P12-4/P12-5 端侧冻结、不建实现任务卡、不进候选/验收/L3；B9 排除。P12-1 的 `/miniapp/*` 只是服务端能力，不宣称小程序可绑定登录；PDA 30d 仅服务端预留，不宣称端到端持久登录可用。 | `SYSTEM_MGMT_P12_PLAN` §1；`MINIAPP_ACCOUNT_BINDING_SPEC`；`PDA_PERSISTENT_LOGIN_SPEC` |
| P12D-2 | **系统管理 IA/计数**：3 入口 `/audit`、`/system/accounts`、`/maintenance?tab=health\|backup\|period\|advanced`；账号管理独立可见页（admin）；operator 只保留 `/audit`。**P12 后 40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**；唯一新增路由 `/system/accounts`；不新增隐藏路由/第三级菜单/权限点。 | `SYSTEM_MANAGEMENT_GROUP_REVIEW` §2/§5；`PAGE_INVENTORY`；`WEB_UX_SPEC` §1/§14.17 |
| P12D-3 | **系统维护 4 tabs**：`health\|backup\|period\|advanced` 写 URL，默认 health；`?tab=accounts` → `/system/accounts`、`?tab=bucket-switch` → `?tab=advanced`（replace）；未知 tab → 健康；健康总体状态 +「未接入」；备份恢复独立危险入口；期间影响说明；高级库存切换默认折叠、仅 admin、现有前置条件不放宽。 | `SYSTEM_MANAGEMENT_GROUP_REVIEW` §5/§6；`WEB_UX_SPEC` §14.17 |
| P12D-4 | **账号管理页**：列表 用户名/姓名/角色/状态/最近登录/小程序（已绑定/未绑定/未接入）/操作；新建抽屉、调整角色、停用/启用、重置密码（全端失效 + 小程序重新绑定）、解绑微信（危险二次确认）；不显示 OpenID；保持最后启用管理员/不能停用自己/不可删除；operator 中文 403。 | `SYSTEM_MANAGEMENT_GROUP_REVIEW` §6.2；`MULTI_USER_SPEC` §11 |
| P12D-5 | **操作记录增强**：顶部结论、快捷分类 业务操作/账号与安全/配置变更/全部、默认近 7 天、列表/时间线/详情/导出；只读，不提供删除/清理；原始值只在登录态详情折叠区脱敏展示。operator 的查询/导出按 041 现状保留，P12 不收紧。 | `SYSTEM_MANAGEMENT_GROUP_REVIEW` §6.1；`MULTI_USER_SPEC` §11.3 |
| P12D-6 | **会话 TTL**：契约集中 `SESSION_TTL_MS={web:8h,miniapp:8h,pda:30d}`；登录按渠道写 `expires_at`；`authenticate` 继续校验 expires/disabled/epoch；`sessions` 不加列；PDA 30d 为服务端预留。 | `ACCOUNT_IDENTITY_SPEC` §2 |
| P12D-7 | **迁移 059**：唯一迁移 `account_wechat_binding`（`openid_hash` active 必填/revoked 置 NULL、`status` active/revoked、`UNIQUE(owner_id,appid)`、`UNIQUE(appid,openid_hash)`、状态 CHECK）；up 表存在拒绝、down 有任意绑定行拒绝；**118 文件/59 组/最新 059**；不新增 `scan_facts.account`/`scan_submissions.account`；PDA Room 迁移归 P12-5。 | `ACCOUNT_IDENTITY_SPEC` §3/§8；`SYSTEM_MGMT_P12_PLAN` §4.3 |
| P12D-8 | **OpenID 绑定**：只存 HMAC-SHA256；`/miniapp/login` 未绑定 409 `MINIAPP_BIND_REQUIRED`、`/miniapp/bind` 首绑、`/miniapp/unbind` 本人解绑、`/accounts/:username/unbind-wechat` 管理员解绑；冲突 409 不覆盖；appid/secret/HMAC key 只走环境；未配置 503；绑定/登录沿用登录限流；测试用 code2Session 替身。 | `ACCOUNT_IDENTITY_SPEC` §3–§5 |
| P12D-9 | **重置/停用/启用/解绑联动**：重置同一事务改密 + epoch+1 + 删全部会话 + 绑定 revoked；停用删会话、绑定保留但 403；启用不恢复会话；管理员/本人解绑只删 miniapp 会话、保留 Web/PDA；审计分别记 `wechatBindingRevoked`/`sessionsRevoked:'miniapp'`。 | `ACCOUNT_IDENTITY_SPEC` §4/§5/§7 |
| P12D-10 | **队列账号归属（服务端）**：`scan_facts.recorded_by` 即归属；原账号重传幂等、异账号重传 409 `SCAN_FACT_OWNER_MISMATCH` 零写入；幂等键 `scope:actor:key` 隔离；不提供管理员改归属接口；PDA 本地 Room/换账号提示归 P12-5。 | `ACCOUNT_IDENTITY_SPEC` §6 |
| P12D-11 | **审计**：新增 `account.wechat.bind`/`account.wechat.unbind`；`auth.login` 增 `method`；重置/停用记录绑定与会话撤销；不记录 OpenID/hash/密码/token/session_key；操作记录把绑定事件归“账号与安全”。 | `ACCOUNT_IDENTITY_SPEC` §7；`MULTI_USER_SPEC` §7 |
| P12D-12 | **旧库与契约**：059 未应用时 `GET /accounts` 可用且 `miniappAvailable:false`（显示“未接入”），`reset-password`/`unbind-wechat`/`/miniapp/*` 409 `SCHEMA_NOT_MIGRATED`，新建/停用/启用/改角色继续可用；不 500；契约加 `miniappBound/miniappAvailable/miniappLastLoginAt`；`npm run openapi` 同步。 | `ACCOUNT_IDENTITY_SPEC` §8；`SYSTEM_MGMT_P12_PLAN` §4.8 |
| P12D-13 | **Web 壳**：展开 208 六组文字 + 无记忆只展开当前组；折叠 64 只显示 **6 个分组图标** + hover/focus/click 浮层（图标/中文名/badge/active、键盘/触摸）；环境芯片移 topbar（本地验证/生产，只用 token）；面包屑 `工作台 › 业务组 › 当前页`；消息/账号菜单保留；**不做**全局搜索/命令面板、topbar 新建、第二行、帮助/语言/应用切换。 | `WEB_SHELL_REVIEW` §4–§6；`WEB_UX_SPEC` §1.1/§14.17 |
| P12D-14 | **计数/迁移不变量**：40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7；业务页 38 = 23 侧栏 + 2 页头 + 13 隐藏；迁移 118 文件（59 组）/最新 059；`sidebar-ia` 同步 23 项与 40/15；B9 零实现，将来 41/15/24/7。 | `PAGE_INVENTORY`；`WEB_UX_SPEC` §1；`IMPLEMENTATION_PLAN`「P12」 |
| P12D-15 | **测试/验证**：P12-1 迁移 up/down/再 up、TTL/disabled/epoch、绑定/冲突/重置解绑、队列异账号 409、审计、旧库 409；P12-2 3 入口/账号页/角色/重定向/操作记录；P12-3 4 tabs/URL/默认/危险区；P12-6 208/64 六组/浮层/环境 chip/面包屑/双宽；**不得删断言/放宽阈值/加 retries/sleep/fixme**；新增/改名 spec 先同步 `impact-map`。 | `SYSTEM_MGMT_P12_PLAN` §9；`TEAM_TEST_GOVERNANCE` §22 |
| P12D-16 | **设计理念审计**：组级 L3 前由非实现者审 `/audit`、`/system/accounts`、`/maintenance` 4 tabs 与壳展开/折叠；参考图非像素稿；aligned/acceptable deviation/principle gap；principle gap 未关闭不得 L3；截图 `.local/evidence/p12-visual/`、报告 `.local/p12-visual-audit.md`（不进 Git）；**审计通过 ≠ L3 通过 ≠ 可合并**。 | `AGENTS.md`「P12 组级 L3」；`TEAM_TEST_GOVERNANCE` §22 |
| P12D-17 | **组级 L3/候选冻结**：P12 为合并发布单元；子批只做冒烟 + 定向验证、禁止完整 test/E2E；组末在含 **P6…P12 累计代码 + closeout docs** 的候选 SHA 上跑一次完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；closeout docs 入候选、L3 后不追加（含 docs）；失败冻结/分类/隔离、repeat5 不覆盖首次失败、修复落新 SHA 重做完整 L3；同 SHA 一次、每批默认最多 2 次、第 3 次须批准；数字/证据只落 `.local`。 | `AGENTS.md`「P12 组级 L3」；`TEAM_TEST_GOVERNANCE` §22 |
| P12D-18 | **不做/纪律**：不写 P12-4/P12-5 端侧；不实现 B9；不新增权限点/角色；不改库存/单据/审计写链、库存切换业务口径、报表组；不引入新 UI 库/字体；不写主工作区；不合并/不 push；requirements 门禁只改文档，不写产品/测试/迁移。 | `SYSTEM_MGMT_P12_PLAN` §11；`AGENTS.md` 红线 |
| P12D-19 | **验收与缺口**：P12-1 渠道 TTL/059/绑定/重置解绑/队列归属/审计/旧库降级、P12-2 3 入口/账号页/operator 403/重定向、P12-3 4 tabs/默认 health/危险区、P12-6 208-64 六组/浮层/环境 chip/面包屑均按 P12D-1…18 实现并通过子批定向验证、独立 L2 与 Web/UX 评审；设计审计 **aligned、principle gap 0、3 acceptable deviation**。**P12-2 操作记录 4 分类/分类列/操作人筛选未落地**，登记为 **acceptable gap（low，不阻断 L3；合并前需用户确认接受或另批补实现）**，不得把该子项写成已完成；F-02 账号三态文案、F-03 高级检查静态为 **low residual**。实测 40/15/23（2/2/6/7/3/3）/7、迁移 118/059、P12-4/5 零 diff、B9 零实现。 | `P12_ACCEPTANCE` §2/§3/§5；`.local/p12-t6-web-review.md`；`.local/p12-visual-audit.md` |
| P12D-20 | **候选冻结与组级 L3**：P12 作为合并发布单元，从 `master 2cd9ae8c` 建 `codex/p12-candidate`，`--no-ff` 合并 `codex/p12-system-mgmt@856f60d6`（`b099832d`）+ closeout docs（`P12_ACCEPTANCE`、本台账、`PLAN`/`PRODUCT_MASTER`/`P5_HANDOVER_REGISTER`/`PAGE_INVENTORY`/`E2E_FLAKE_LEDGER`/`AGENTS`/`TEAM_TEST_GOVERNANCE` §22）；候选含 P6…P12 累计代码 + docs、工作区干净。在 `.local/p12-work` 真实 node_modules 上对该候选 SHA 执行**一次**完整 `npm run test` + **一次**完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）。数字/证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3/`；**L3 后不追加提交（含 docs）**；失败冻结/分类/隔离、repeat5 不覆盖首次失败、修复落新 SHA 重做完整 L3。**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**；合并与预览需用户明确批准。 | `P12_ACCEPTANCE` §6；`TEAM_TEST_GOVERNANCE` §22；`AGENTS.md`「P12 组级 L3」 |
| P12D-21 | **R1 结果与 R2 候选**（2026-12-11 T11）：R1 候选 `bd0e50ff` 在 `.local/p12-work` 真实 node_modules 执行一次完整 L3——单测 **1054/1054 exit 0**；E2E 目录 **22/22 exit 0**、主套件 **586 passed / 7 failed / 0 flaky exit 1** → **R1 未通过**。分类：**5 条确定性测试 drift**（P12 分组壳只展开当前组 + 按身份记忆折叠已由 P12D-13 规定；`master-first-page:69`/`master-numbering:73`/`outbound:91`/`owner-filter:97`/`web-loading-route:38`；隔离 17/5 稳定复现）与 **2 条环境**（`accounts` 首屏 Umi dev Bundling + 启动期代理/DB 就绪竞态；同 spec 隔离 3/3 通过）；**无产品缺陷证据，未新增/关闭 FL**。T10 `d8e2dbb6`（父 `bd0e50ff`，仅 6 个 `tests/e2e/`）先展开所属组/过滤壳记忆 key/首屏等壳，修复后受影响 6 spec 25 passed、impact-map dry-run 0、preflight/build 0。**R2 候选 = `d8e2dbb6` + R2 closeout docs**（含 P6…P12+T10+docs）；在 R2 候选 SHA 上执行**第 2 次、本批最后一次**完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；**先复制失败附件再隔离**；失败冻结/分类/隔离、repeat5 不覆盖、修复落新 SHA 重建候选再做完整 L3；若仅剩既有 FL-09 按既有例外记原始数字、不写全绿、不关 FL 并报用户；**不再自动第 3 次**。数字/证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3-r2/`；L3 后不追加提交（含 docs）、不合并/不 push。 | `P12_ACCEPTANCE` §6.1/§6.2；`.local/p12-test-ledger.md`；`E2E_FLAKE_LEDGER` P12 段 |
| P12D-22 | **R2 结果、T12 修复 FL-11 与用户批准第 3 次 L3**（2026-12-12 T13）：R2 候选 `912ec84f` 完整 L3——单测 **1054/1054 exit 0**；E2E 目录 **22/22 exit 0**；主套件 **590 passed / 3 failed / 0 flaky exit 1**，失败仅 **FL-20**（b6i4 inbound 102ms；隔离 inbound/outbound 各 5/5 未复现）、**FL-09**（list-ux inbound 51ms；隔离 inbound 0/5、outbound 3/5）、**FL-11**（reports-charts turnover 日期预设仍 2025-11-01；隔离 4/5）；无新增产品/确定性 drift。**用户指示**：只修 FL-11，FL-09/20 接受既有例外；T12 修复后重建候选做第 3 次完整 L3（预算例外，用户明确要求）——本条取代 P12D-21「不再自动第 3 次」的本批自动限制，仅此一次。T12 `3c164d08`（父 `912ec84f`，仅 2 个 `tests/e2e/`）根因为 RangePicker 受控 `fill` 前未 click/focus 的测试交互竞态，修复为先 click 再 fill + `reportResponse` 按 `fromDay/toDay` 精确等待，并新增请求/页面 URL、report 日期、chart month/points、compact/无空轴断言（未删/放宽）；旧 helper CPU 节流 5/5 失败、新 5/5 通过，reports-charts 8/8、turnover repeat5 5/5、repeat20 20/20、preflight 0；**FL-11 按测试修复关闭**（R3 若复现则重开）。**R3 候选 = `3c164d08` + R3 closeout docs**（含 P6…P12+T10+T12+docs）；在真实 node_modules 上执行**第 3 次完整 L3**（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`、**先复制失败附件再隔离**）。判定：**FL-11 必须不再失败**；若只剩 FL-09/20 按用户指示接受原始数字、不写全绿、不关 FL、候选可交付；若 FL-11 复现或新增产品/确定性缺陷，停下报告；不再自动第 4 次。数字/证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3-r3/`；L3 后不追加提交（含 docs）、不合并/不 push。 | `P12_ACCEPTANCE` §6.2–§6.5；`.local/p12-test-ledger.md`；`E2E_FLAKE_LEDGER` P12 段/FL-11 |

规则：①本条登记 P12 可执行口径与子批拆分，**不替代实现与验收**；②与 `SYSTEM_MANAGEMENT_GROUP_REVIEW`、`WEB_SHELL_REVIEW`、`ACCOUNT_IDENTITY_SPEC`、`MINIAPP_ACCOUNT_BINDING_SPEC`、`PDA_PERSISTENT_LOGIN_SPEC`、`MULTI_USER_SPEC` 及 Q2/Q5 等既有决议一致；③计数以 `apps/web/config/routes.ts` 与 `SIDEBAR_GROUPS` 实测为准（基线 39/15/22/7，P12 目标 40/15/23/7，实施后必须实测复核）；迁移以 `apps/api/migrations` 实测为准（118，最新 059）；④P12-1 只改账号/会话/绑定/队列归属与审计事件，不改库存/单据/审计写链；⑤**P12-4/P12-5 冻结、B9 排除**，不得以本卡作为端侧或 `/print-config` 实现授权；⑥P12 组级 L3 只按 P12D-17 执行，数字/证据只落 `.local`，仓库内文档不预写当次 L3 结论；⑦未实现前不得写成已完成，不得声称绑定可用/PDA 持久登录可用/TTL 已生效。

## P5-1 趟次、改货与余量（生效，2026-12-06 t1 设计口径；实现待 t2/t3/t4）

2026-12-06 按 2026-12-05 已审定的逐行收尾、整趟待补重量、临时改规格与数量、空车换车、同车多收货方规则，落地为 P5-1 专项规格 [P5_1_SPEC.md](P5_1_SPEC.md) 与设计 [P5_1_DESIGN.md](./archive/design/P5_1_DESIGN.md)。本条只登记口径与迁移判断；**t1 不写代码、不建 053、不应用数据库、不合并 master**。实现以规格/设计为准，后续补充验证数字时只增不删。

| # | 决定 | 落点 |
|---|---|---|
| P51-1 | **趟次身份**：趟次属于一张出库单，业务键 `(order_id,trip_no)`；同车送两个收货方建两张单、各自独立趟次，只共享车号/业务日展示，不共享库存、作业项、待归行或确认结果。 | `P5_1_SPEC` §2；`P5_1_DESIGN` §3.1 |
| P51-2 | **一趟一条发货记录**：确认前趟次只承载作业结果/待补重量/待归行；确认时生成唯一 `outbound_shipments(trip_id)` 并写库存/流水；确认后趟次不可重开或再登记。 | §3.2/§3.3；053 A/G |
| P51-3 | **多趟/换车**：同一单最多一个活动趟；空车换车 = 原趟 `cancelled`（保留旧车号与变更记录）+ 新趟 `loading` 使用新车号、待发量不变；历史可从 `GET /outbound/:id/trips/vehicle-changes` 读取；已确认后换车由下一趟承接，各趟保留车号/日期/数量。 | §3.4；053 F；t7 修订 |
| P51-4 | **计划变更**：一次保存可取消行余量、加量/减量、新增规格行，全成或全不成；保留原行/合同/已确认趟次；改后计划不得小于有效已发，减量不得小于当前趟已装；一次变更写变更头/行、原因、人、时间、基础修订号。 | §4.1；053 D/H |
| P51-5 | **结束行待发**：上游明确取消时开单仓管员可逐行结束，记录取消包/吨、原因、人、时间；不改计划原值、不改已确认实发、不写库存/流水；其他行继续提。 | `P5_1_SPEC` §5；053 E |
| P51-6 | **最后一行规则**：若结束某行会使整单剩余归零，等同整单收尾，仓管员禁止（409 `SHORT_CLOSE_ADMIN_REQUIRED`），由管理员短关；短关为每个仍有剩余的行写结束证据。整单短关权限不变。 | §5.5；`MULTI_USER_SPEC` §2 |
| P51-7 | **剩余口径**：剩余 = max(计划 − 有效已发 − 已结束待发, 0)，包数与克数分别；详情、发货、完成、列表、工作台、导出一律使用；完成为剩余 0，结束行不自动结单。 | `P5_1_DESIGN` §4.3；O3/O10 |
| P51-8 | **006 待归行**：临时换规格先按本单/本趟/本收货方记录目标商品的待归行，单列包/吨；不写库存、不能直接确认；正式新增 006 行后逐项归行，未归行或未加行确认 → 422 零写入；003 行不变。 | `P5_1_SPEC` §4.3；053 C |
| P51-9 | **同包唯一归属**：同一货主同一实物包在任意单/趟只能有一个有效归属；同车两单、两设备并发不得双计；冲突返回原单/原趟/原行，不静默改归属；不同货主同码独立。 | §3.5/§4.4；O8 |
| P51-10 | **整趟待补重量**：服务端保存当前趟逐行四态草稿；存在待补行可保存、不可确认（422 零写入）；补齐后一次确认整车；草稿不影响库存。 | §6；053 B |
| P51-11 | **迟到/撤回/重传**：旧车/旧队列迟到记录归原单原趟，只作核对证据，不增加下一趟/另一单有效数量；同一 UUID+正文重放一次；已撤回项重传仍为已撤回。 | §3.5；O7 |
| P51-12 | **053 迁移**：053 归本批；7 张新表（`outbound_trips`、`outbound_trip_lines`、`outbound_pending_items`、`outbound_plan_changes`、`outbound_plan_change_lines`、`outbound_line_closures`、`outbound_trip_vehicle_changes`）+ 发货/会话/扫码事实/计划行关联列；历史发货回填 confirmed 趟次，历史会话/事实 trip_id 留空；up/down 先校验，P5-1 业务证据存在拒绝回退；未应用 053 的新接口 409 `SCHEMA_NOT_MIGRATED`，既有流程不中断。 | `P5_1_DESIGN` §5；052 之后下一号 |
| P51-13 | **权限**：仓管员可开趟/编辑当前趟/空车换车/计划变更/结束非最后一行/待归行/归行/确认；整单短关、结束最后一行、撤销、更正仍为管理员；被拒零写入并记失败尝试。 | `P5_1_SPEC` §8；`MULTI_USER_SPEC` §2 |
| P51-14 | **验收**：多趟、换车、同车两单、取消两款、加量/减量、006 加行归行、待补重量、迟到/撤回/重传/并发、权限、旧库、库存指纹零变化均需 API/Web 负向用例；P5-0 四态与既有确认链路不得回归。 | `P5_1_SPEC` §10；`P5_1_DESIGN` §8 |
| P51-15 | **本批不做**：月单/跨月/货主对账/按趟更正与重印（P5-2）、货主能力档案与独立条码目录（P5-3）、PDA/小程序页面与队列、B9/打印、库存键/桶键/`stock_journal`/报表/`StockBalance`、在途/预占库存、已确认趟次重开、历史单据迁移、多租户/RBAC/审批、新侧栏/新页面路由。 | `P5_1_SPEC` §11；`P5_1_DESIGN` §9 |

规则：①本条登记 P5-1 设计口径与 053 判断，不替代实现与验收；②`P50-9` 保留的 006 待归行/正式加行/整趟草稿/趟次/行余量由本条落地；③P5-0 四态、库存底座、Web 唯一确认、端侧冻结均不变；④实现中的字段/错误码微调回写规格与设计，改业务口径须先改本条；⑤未合并 master、未应用 053、未写样本/生产库前不得写成已完成。

## P5-2 跨月余量与货主对账单（生效，2026-12-06 t1 规格口径；t2/t3/t4 已实现，T5/T6/T7/T21/T23 验收与评审完成；**L3 R3 通过（`c53d3057`，主 456/456 + 目录 20/20 + 单测 993/993），FL-17/FL-18 已关闭；已合并 master `47a837a7` 并 push；054 已应用预览（用户批准）**）

2026-12-06 按用户已确认的 5 项口径，落地为 P5-2 专项规格 [P5_2_SPEC.md](P5_2_SPEC.md) 与设计 [P5_2_DESIGN.md](P5_2_DESIGN.md)。本条只登记口径与 054 判断；**t1 不写代码、不建 054、不应用数据库、不合并 master**。实现以规格/设计为准，后续补充验证数字时只增不删。

| # | 决定 | 落点 |
|---|---|---|
| P52-1 | **月单按业务月 + 货主**：只取该业务月已确认的入库/出库事实；业务月 = 有效业务日所在上海自然月；跨月余量留在原单，下月实际提走再计（11 月 100 包通知、已确认 96 包 → 11 月月单只列 96 包）。月单不替换既有报表默认按入账日归月。 | `P5_2_SPEC` §5；`P5_2_DESIGN` §3 |
| P52-2 | **版本与快照**：v1 原版不可变、可重印；vN 更正版完整重算整月 + 差额区（原因/车次/包吨差），版本连续、不覆盖、不删除；无差异不生成空更正版。 | §6.1/§6.2；`P5_2_DESIGN` §4 |
| P52-3 | **原版快照重印**：按该版本落库快照渲染，不联当前主数据、不重算；后续改名/停用/更正不影响；重印只写打印审计。 | §6.3；`P5_2_DESIGN` §4.3 |
| P52-4 | **只做趟级业务日期更正**：已确认趟新增追加式更正链；只改该趟日期与该趟确认流水 `effective_date`，不改其他趟/车号/数量/客户/已发月单；**多趟（≥2 趟）整单日期更正 422 `TRIP_LEVEL_DATE_CORRECTION_REQUIRED`**，单趟兼容路径保留；关账月仍 409。 | §7；`P5_2_DESIGN` §6 |
| P52-5 | **业务月对账与内部硬关账分离**：硬关账只阻断 `unposted` = 待确认入库 + 活动趟/待补重量 + 待归行 + 未关闭作业会话；`open`/`partially_shipped` 的剩余计划量只作 `carryover` 提示，不阻断。 | §8；`P3_0D_SPEC` §3/§4/§8；`P5_2_DESIGN` §7 |
| P52-6 | **`/statements` 是报表分析组独立第 7 入口/对账文档**：只加这一个侧栏入口，详情隐藏；不并入 P9 六张报表、不扩报表中心、不加页内 tabs；P9 实施不得删除/并入/迁移该入口。 | `P5_2_SPEC` §3.3/§9；`REPORTS_UI_OPTIMIZATION_PLAN` §2/§6 |
| P52-7 | **权限**：admin 生成原版/更正版、趟级更正、关账；operator 只读（含查看/重印）；写请求 403、页面入口隐藏、零写入。 | §11；`P5_2_DESIGN` §10 |
| P52-8 | **停用货主**：历史月单列表（显式筛选）/详情/版本链/重印不受限；对停用货主新生成/更正 422 `OWNER_INACTIVE`；重新启用后可继续，历史版本不重建。 | §6.4 |
| P52-9 | **054 迁移归 P5-2**：5 张表（`monthly_statement_documents`/`monthly_statements` 版本/`monthly_statement_lines`/`monthly_statement_changes`/`outbound_trip_date_corrections`）；不改库存键/桶键/`stock_journal` 结构/既有报表口径/`StockBalance`；down 有数据拒绝；旧库 409 `SCHEMA_NOT_MIGRATED`。**P12-1 账号身份原登记 054 顺延为 055+**。 | `P5_2_DESIGN` §5；本文件 P12 段 |
| P52-10 | **月单生成/重印不写库存/流水**：只读事实 + 写月单/审计；不要求重开会计期间；库存/流水/库存指纹零变化。 | §5/§9；`P5_2_DESIGN` §3 |
| P52-11 | **无有效业务日行**：不计入任何月份，生成结果给 `unattributed` 数量/单号提示；不补 0、不用入账日猜测。 | §5.2 |
| P52-12 | **P9 数量关系**：P5-2 后报表分析组 5 项；P9 后 6 张报表 + 对账单 = 7 项；P9 的 `/reports/stock-summary` 取代 `/reports/monthly`（重定向），不新增报表中心/收藏页/批次页。 | §9；`REPORTS_UI_OPTIMIZATION_PLAN` §6 |
| P52-13 | **“本月单列调整”**：用 P3-0c 更正的可选记账日实现（更正差额行按更正记账日归月，同一差额只出现一次）；不新增调整表/调整行；计费/单价/费用后置。 | §5.3；`IMPLEMENTATION_PLAN` P5-2 段 |
| P52-14 | **页内交互**：不加页内 tabs；版本切换用选择/链接，方向筛选用 Segmented；重印用同一详情 URL 的打印态，不新增路由。 | §11.2；`P5_2_DESIGN` §9 |
| P52-15 | **T21-BE-2 文档补登（2026-12-06）**：①同日趟级更正返回 422 `TRIP_DATE_UNCHANGED`（新业务日期与当前有效日期相同，零写入、不写链）；整单兼容 mirror 同日不写 `before_date=after_date` 空链。②趟级更正锁单后调用 `assertWarehouseOpen`，仓库盘点暂停返回 409 `WAREHOUSE_STOCKTAKE_PAUSED`，与整单更正一致。③批量生成（`ownerCode` 数组/`allOwnersWithData`）中停用货主（原版/更正）、无数据货主（原版）逐项返回 `skipped` + 中文原因，零月单/零版本落库，其他货主继续；单货主行为不变（停用 422 `OWNER_INACTIVE`，无数据仍允许 0 行原版）。本条只补文档，不改写历史结论。 | `P5_2_SPEC` §11.1/§11.2；`P5_2_DESIGN` §6.2/§8 |

规则：①本条登记 P5-2 规格口径与 054 判断，不替代实现与验收；②与 `P3-0d`、`P5-1`、`PRINT_SPEC`「货主月度对账单」、2026-12-05「跨月提货对账」「已发月单更正」一致；③P9 六报表、B9 积木、PDA/小程序、P5-3 冻结不变；④实现中的字段/错误码微调回写规格与设计，改业务口径须先改本条；⑤未合并 master、未应用 054、未写样本/生产库前不得写成已完成。

**2026-12-06/07 t8 收口（L3 R3 通过；2026-12-07 状态更正：已合并/已应用预览）**：产品代码 `bfd5e1b2`（054 五表 + 月单取数/生成/版本/原版快照重印 + 趟级业务日期更正 + `unposted`/`carryover` 硬关账分类 + `/statements` Web）；独立验证 A1–A9+A10 通过（T5），T6/T7 findings 修复后 T21/T23 复审 **pass**，T24 `69ae3b79` 补登 P52-15。**L3 R1（`bfd5e1b2`）未通过**：单测 993/993、目录 20/20、主 **455/456**（FL-17：`p5-2-owner-statements.spec.ts:350` 关闭 2026-09 时被共享库残留未入账入库 `RK-20260905-001` 阻断；测试/共享状态）。T25 `aa3bdf23` 仅改测试夹具（`periodBack(24)` + `backdateConfirmed`，spec 6/6、repeat5 5/5）。**L3 R2（`aa3bdf23`）仍未通过**：单测 993/993、目录 20/20、主 **455/456**（FL-18：`period-close.spec.ts:161` 关账快照按 `effective_date<=期末` 累积，P5-2 2024-12 流水被计入 2025-05 合计，期望 2 包/0.6050 吨实得 -28 包/-8.3950 吨；确定性复现，测试/共享状态）。T27 `c53d3057` 仅改测试夹具（`periodBack(14)=2025-10`，晚于 period-close 的 16–20 月窗口；p5-2 6/6、period-close 5/5、顺序 22/22）。**L3 R3（`c53d3057`，经队长批准的第 3 次、本批最后一次常规 L3）通过**：完整单测 **993/993**、主套件 **456/456 passed（flaky=0，exit 0，53.6m）**、目录套件 **20/20（exit 0，5.5m）**、汇总 `ok=true`；`retries=0`、未重跑同 SHA 全量。**FL-17、FL-18 按关闭标准关闭**（修复 SHA + spec/顺序/repeat5 + R3 全绿）。**2026-12-07 状态更正**：P5-2 已获用户批准以 `--no-ff` 合并 master **`47a837a7`** 并 push，**054 已获用户批准应用预览**（2026-12-07）；t8 当时记录的“预览保持 053/未合并/未 push”保留为历史，不再作为当前状态。下一批 **P5-3**。验收见 `P5_2_ACCEPTANCE.md`。

## 侧栏/路由计数口径更正（生效，2026-12-06）

2026-12-06 只读核对 `apps/web/config/routes.ts`（30 条 path、11 条 `hideInMenu`）、`apps/web/src/components/sidebar-menu/index.tsx`（六组 2/2/4/4/3/2 = 17 项）与 `tests/e2e/sidebar-ia.spec.ts`（可见 17 项）。此前台账/规格中的 **27 条 / 15 项 / 16 项 / 28 条** 均为 P1/B9 登记时点的历史口径，**不得再作为当前实现或验收数字**。分阶段以 `P5_2_SPEC` §3.2 为准：

| 阶段 | 路由条目 | `hideInMenu` | 侧栏项 | 报表分析组 |
|---|---:|---:|---:|---:|
| 现状（P5-1 交付后，`master@1f923f4d`） | **30** | **11** | **17** | 4 |
| P5-2 后 | **32** | **12** | **18** | **5**（+货主对账单） |
| B9 后 | **33** | **12** | **19** | 5 |
| P5-2 + B9 后 | **33** | **12** | **19** | 5 |
| P5-2 + P9 后 | **34** | **12** | **20** | **7**（6 报表 + 对账单） |
| P5-2 + B9 + P9 后 | **35** | **12** | **21** | 7 |
| **P5-3 后（P6-1 前）** | **32** | **12** | **18** | 5 |
| **P6-1 后** | **34** | **12** | **20** | 5 |
| **P6-2 后** | **34** | **12** | **20** | 5 |
| **P6-1 + B9 后** | **35** | **12** | **21** | 5 |
| **P6-1 + P9 后** | **36** | **12** | **22** | **7**（6 报表 + 对账单） |
| **P6-1 + B9 + P9 后** | **37** | **12** | **23** | 7 |

**T19 计数更正（2026-12-06）**：T4 实测 P5-2 后 `routes.ts` 为 **32 条 path / 12 条 `hideInMenu` / 侧栏 18 项 / 报表分析 5 项**。T1 表原只写「隐藏业务路由 10」且未写 `hideInMenu` 合计；T19 补合计列：P5-2 后 **12 = 10 隐藏业务 + 2 页头（`/messages`、`/me`）**。B9 不增隐藏路由，P9 不增隐藏路由（P9 单独行见 `P5_2_SPEC` §3.2，为 11）。

**P9 实测更正（2026-12-10）**：上表 `P6-1 + P9` 的 **36 / 12 / 22 / 7** 与 `P6-1 + B9 + P9` 的 **37 / 12 / 23 / 7** 是 P6-4/P6-5 之前的推算，已被基线 `master 60a55bc2` 实测取代：P8 后 **36 / 14 / 20 / 5**；P9 后 **38 / 14 / 22 / 7**（收发存/流水/盘点差异新增，月度隐藏重定向，退役隐藏 `/stock/journal` 页面路由；净 +2 path、hide 不变、+2 侧栏、报表组 +2）。P9 + B9 目标 **39 / 14 / 23 / 7**。历史行保留、不删除；后续任何实现/验收必须按 `routes.ts` 实测重核并同步 `REPORTS_PAGE_SPEC` §0.1、`WEB_UX_SPEC` §1、`PAGE_INVENTORY`。

规则：①任何新文档/实现/验收写侧栏或路由总数必须带阶段，并以当时 `routes.ts` 重核；②历史行不删除，只在行内注明“计数已由 2026-12-06 口径更正取代”；③P5-2 只新增 `/statements` 一个侧栏入口与隐藏 `/statements/:id`，B9 只新增 `/print-config`，P9 只新增 6 报表方案内的路由；不得借计数更正重排/改名/合并侧栏；④2026-12-07 补 P6-1：新增 `/stock/query`、`/stock/as-of` 两个可见侧栏入口，**34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；表中 B9/P9 且不含 P6-1 的旧行保留为 P5-2 基线历史，P6-1 后的 B9/P9 组合按新增行重核；⑤2026-12-08 补 P6-2：异常包台账只重做内容，**不新增路由/侧栏，保持 34/12/20/5**（P62-1）。

## 报表分析 REPORTS-v1（P9，登记，2026-12-06）

报表分析分组最终 6 张报表，登记为 **P9**，排在 **P8 入库/出库之后、Web 全页面验收之前**；2026-12-06 只登记、不改代码/迁移/测试。**2026-12-10 requirements 门禁已通过，实现口径见下；原“只登记”保留为历史。**

| # | 报表 | 路由 | 说明 |
|---|---|---|---|
| P9-1 | 出入库明细 | `/reports/details` | 保留 |
| P9-1 | 收发存汇总 | `/reports/stock-summary` | 新；旧 `/reports/monthly` 重定向并保留筛选参数 |
| P9-2 | 库存流水 | `/reports/stock-ledger` | 新；复用 `/stock/journal` 读模型，侧栏只出现一次 |
| P9-2 | 库存库龄 | `/reports/aging` | 保留 |
| P9-3 | 周转率 | `/reports/turnover` | 保留但压缩 |
| P9-3 | 盘点差异 | `/reports/count-variance` | 新增 |

硬约束：左侧栏唯一同级导航、页面内不加报表 tabs；不做报表中心/收藏页/批次页；跨报表只用带条件的“相关分析”链接；批次只做可选列/行详情，不做独立查询对象。

统一壳：面包屑 → 页头 → 范围条 → 筛选 → KPI → 表格 → 对账/准确率 → 相关分析；首屏结论 + 4–5 行；筛选最多两行；列设置/拖宽/显隐/持久化；1440/1280 页面不横滚；日期 `YYYY-MM-DD HH:mm` 完整年份；对账通过折叠、异常展开；空/不可验证不补零、不画假图。

API：保持 `GET /api/v1/web/reports/:kind`；kinds `report-details`/`report-stock-summary`/`report-aging`/`report-turnover`/`report-count-variance`；流水复用 `/web/stock/journal`；统一 `meta/summary/chart/items/totals/facets/page/pageSize/viewToken/related`；`summary/chart/items` 同快照同 asOf；导出复用 `viewToken`；收发存 `groupBy`，盘点差异 `summary.accuracy`，库龄/周转 `emptyReason`；不新增表/迁移、不改库存/对账写链。

不做：库存余额另造报表页、库存估值/ABC/效期/作业效率。**货主对账单由 P5-2 规格确定为报表分析组独立第 7 入口（对账文档，不属 P9 六张报表；待实现）；P9 不得删除/并入/迁移 `/statements`。计费/单价/费用仍后置，3PL 结算另议。**

施工：P9-1 明细+收发存 → P9-2 流水+库龄 → P9-3 周转+盘点差异；每批独立 1440/1280 验收。详见 `REPORTS_UI_OPTIMIZATION_PLAN.md`。

### 2026-12-10 P9 requirements 门禁（生效）

基线 `master 60a55bc2`（P8 已完成）；工作区 `.local/p9-work`、分支 `codex/p9-reports`（从 60a55bc2 新建）；实测 `routes.ts` **36 path / 14 hideInMenu**、侧栏 **2/2/6/5/3/2=20**、报表分析 **5**。本门禁只改文档，未写产品代码/测试/迁移，未合并/未 push。

| # | 决定 | 依据/落点 |
|---|---|---|
| P9R-1 | **路由与计数固定为 38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7**：新增 `/reports/stock-summary`、`/reports/stock-ledger`、`/reports/count-variance`；`/reports/monthly` 改隐藏重定向到 stock-summary（保留 search/hash）；**退役隐藏 `/stock/journal` 页面路由**，流水由 stock-ledger 承载；`/reports/details`、`/reports/aging`、`/reports/turnover` 保留；`/statements` + 隐藏详情独立保留、不改路径/入口/详情/权限。净 path +2、hide 0、侧栏 +2、报表组 +2。报表组顺序：明细、收发存、流水、库龄、周转、盘点差异、对账单。 | `REPORTS_PAGE_SPEC` §0.1；`WEB_UX_SPEC` §1/§1.1/§14.14；`PAGE_INVENTORY` P9 注；`tools` 以 `routes.ts` 实测 |
| P9R-2 | **`/statements` 独立第 7 入口不并入 P9 六报表**：不改路径、不并入、不删除、不迁移、不隐藏详情；P9 只在其前新增/替换报表入口。 | `P5_2_SPEC` §9；P52-6/P52-12；`REPORTS_PAGE_SPEC` §0.1 |
| P9R-3 | **API kinds 固定 5 个**：`report-details`/`report-stock-summary`/`report-aging`/`report-turnover`/`report-count-variance`；`report-monthly` 从契约移除（页面只做前端重定向，导出任务为进程内存，不做旧 kind 别名）；库存流水复用 `/web/stock/journal` 扩展读模型，导出 kind `stock-journal`。 | `REPORTS_PAGE_SPEC` §0.9/§13；`REPORTS_UI_OPTIMIZATION_PLAN` §7 |
| P9R-4 | **统一信封为增量扩展**：保留现有 `report/view/totals/facets/page/pageSize/total/viewToken/rowTokens`，新增 `meta/summary/chart/items/related`；`summary/chart/items` 同快照、同 asOf/watermark；导出复用 `viewToken`；收发存 `groupBy=product / warehouse / owner`，盘点差异 `summary.accuracy`，库龄/周转 `chart.emptyReason`；未知 KPI 用 null+reason，不补 0。 | `REPORTS_PAGE_SPEC` §0.2/§0.9 |
| P9R-5 | **盘点差异口径**：来源为现有库存盘点 + 循环盘点读模型，排除 `voided`、保留 `counting`/`completed`；默认只看有差异；`accuracy=1−有差异行/盘点总行`，分母为筛选范围内全部盘点行（库存盘点=快照+发现行，循环盘点=快照行），`totalLines=0` 时 null+原因；行跳对应盘点详情，本页零写操作；不新增表/迁移/自由文本原因。 | `REPORTS_PAGE_SPEC` §0.8 |
| P9R-6 | **无迁移、无写链、无权限扩展**：不改库存键/桶键/`stock_journal`/`StockBalance`/对账写链；不新增权限点；所有接口登录态 `requireChannel('web')`，admin/operator 同权只读；`/statements` API/权限不动。 | `REPORTS_PAGE_SPEC` §0.9；`REPORTS_UI_OPTIMIZATION_PLAN` §7 |
| P9R-7 | **P7 工作台/看板设计理念补审结论**：两页 aligned；2 条 acceptable deviation（工作台全未知趋势仍画坐标轴+原因；看板周转不可验证紧凑卡被 1:1 网格拉伸），无 principle gap；不回滚 P7，偏差转后续 UI 清理；报告 `.local/p9-visual-audit.md`。 | `AGENTS.md`「设计理念审计」；`TEAM_TEST_GOVERNANCE` §18.6；`IMPLEMENTATION_PLAN`「设计理念审计」 |
| P9R-8 | **P9 组级 L3 与候选冻结**：子批只做冒烟+定向验证，禁止完整 test/E2E；T9 在含 P6+P7+P8+P9 累计代码 + closeout docs 的候选 SHA 上跑一次完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`）；closeout docs 入候选、L3 后不得追加提交（含 docs）；失败冻结/分类/隔离，repeat5 不覆盖首次失败，修复落新 SHA 后重做完整组级 L3；L3 通过 ≠ FL 关闭 ≠ 可合并。 | `AGENTS.md`「P9 组级 L3 与合并候选冻结」；`TEAM_TEST_GOVERNANCE` §19；`IMPLEMENTATION_PLAN` P9 |
| P9R-9 | **报表收藏星移除、无报表中心/收藏页/批次页/页内 tabs**；批次只做可选列/行详情；报表六页保留列设置/拖宽/显隐/持久化与保存视图；6 页均保留导出，流水导出列名与屏幕一致；1440/1280 页面不横滚。 | `REPORTS_PAGE_SPEC` §0.2/§0.9；`WEB_UX_SPEC` §14.14 |

规则：①本条登记 P9 requirements 口径与实现边界，不替代实现与验收；②与 REPORTS-v1 2026-12-06 登记、P52-6/P52-12、P7G/DA 门禁一致；③任何计数变化须以 `routes.ts` 实测重核并同步 `REPORTS_PAGE_SPEC`/`WEB_UX_SPEC`/`PAGE_INVENTORY`/侧栏 IA 回归；④P9 子批与组级 L3 按 P9R-8 执行，不私自合并/push；⑤未实现前不得写成已完成。

### 2026-12-10 P9 实现收口与差异口径（生效）

P9 六报表 + `/statements` 独立保留已在分支 `codex/p9-reports` 实现完成，最终子批 HEAD `5c20918c`；T6/T12 子批 L2、T7/T16 后端评审、T8/T14/T18 Web 与六页设计审计均通过。T9 由 `master 60a55bc2` 建候选分支 `codex/p9-candidate`，`--no-ff` 合并 `codex/p9-reports@5c20918c`（合并提交 `acaf7d96`）并加入 closeout docs；候选工作区干净、未合并 master、未 push。实测 `routes.ts` **38 path / 14 hideInMenu**、侧栏 **2/2/6/7/3/2=22**、报表分析 **7**；`apps/api/migrations` 仍 114 个文件（最新 057），与 master 零 diff。

| # | 决定 | 依据/落点 |
|---|---|---|
| P9R-10 | **盘点差异差异行/方向/单数与准确率统一口径**：`scope=diff` 定义为包数或吨数任一不为 0（不再只看吨）；`direction` 先判吨、吨为 0 再判包（盘盈/盘亏）；`accuracy=1−有差异行/盘点总行`，分母为筛选范围内全部盘点行（含未盘）；表、导出、SQL `differenceLineCount` 与 `accuracy` 同口径；`applyDocumentCounts` 按事件本地日 `fromDay..toDay` 截断，部分月份单数按本地日统计。 | `REPORTS_PAGE_SPEC` §0.8；`apps/api/src/features/reports/count-variance.ts`；P9 T15/T16 |
| P9R-11 | **库存流水 `asOf` 双语义 + 盘点差异无 `report` 的唯一例外**：流水 `asOf` 同时是数据上界与快照水位——`movementWhere` 取本地入账日 `< asOf`（缺省 now）、`journalMaxId` 取 asOf 前最大 id、期末结存上界取 `min(nextDay(toDay), asOf)`；count-variance 仍不返回 `report`（本页无收发存对账），不以 0 伪造对账，已在 `REPORTS_PAGE_SPEC` §0.9 与 OpenAPI 登记为统一信封唯一例外。`asOf` 恰等于流水时刻的开闭边界尚未定义（T16 low F6），后续统一 `<=` 并补边界用例。 | `REPORTS_PAGE_SPEC` §0.9；`apps/api/src/features/web-lists/journal.ts`；P9 T15/T16 |
| P9R-12 | **P9 组级候选与 closeout 冻结**：候选含 **P6+P7+P8+P9** 累计代码 + 全部 closeout docs；组级 L3 只在该候选 SHA 上执行**一次**完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`）；L3 执行数字/失败冻结/证据只落 `.local/p9-test-ledger.md` 与 `.local/evidence/p9-l3/`（不进 Git）；L3 后不追加任何提交（含 docs）；失败按 §1.1 冻结/分类/隔离，修复落新 SHA 后重做完整组级 L3；不合并、不 push。 | `AGENTS.md`「P9 组级 L3 与合并候选冻结」；`TEAM_TEST_GOVERNANCE` §19；P9R-8 |
| P9R-13 | **P9 设计审计结论与 residual**：P7 工作台/看板补审 **aligned、无 principle gap、2 条 acceptable deviation**（不回滚 P7）；P9 六页 T14/T18 最终 **PASS**，principle gap 0，无 blocker/high/medium。**N-05（low）** 图表页首屏表格 <4 行与 §0.2/§0.5 文字收口（含流水“行点击/双击”表述）记 acceptable deviation，留后续纯文档批，不作像素返工；**N-06（low）** count-variance 1280 四列固定右侧致「实盘（包）」需表内横滚，记 acceptable deviation。**【N-05（首屏图表页例外）与 N-06（count-variance 1280 固定列溢出）已废弃（被 P18-2/P18-7 取代）：P18 恢复按任务分型的首屏行数标准并要求修复 count-variance 1280 列宽/固定列溢出；历史记录保留，不再作为后续批次可接受的例外。】** | `.local/p9-visual-audit.md` §7/§8；`P9_ACCEPTANCE` §5；`TEAM_TEST_GOVERNANCE` §18/§19；`REPORTS_PAGE_SPEC` §0.11；本台账 P18-2/P18-7 |
| P9R-14 | **R2 失败分类、T21 修复与第 3 次组级 L3 用户批准（方案 A）**：R2（`7d3eaa06`）单测 1034/1034 通过，完整 E2E 主 546/558、目录 19/20；分类为 7 条确定性测试 drift（双行类型+方向、库存层隐藏、仓库+货主双行 screen↔XLSX、对账嵌套 summary、新文案；旧 spec/helper 未同步）、3 条既有 FL/共享状态（FL-13 同族、FL-11、variance 累计盘点单）、2 条 FL-09 同族 longtask、1 条 catalog teardown，**无新产品缺陷**。T21 `95d3c80e` 仅改 `tests/e2e` 7 文件修 drift + variance 唯一 warehouse 隔离。用户批准 A：在含 T21 的新候选 SHA 上执行**第 3 次**完整组级 L3（预算例外；R1+R2 已用满 2 次常规）。R3 若**仅剩** FL-09/11/13 与 catalog teardown 既有例外，记原始数字、**不写全绿、不关闭 FL**，候选可冻结交付；若出现新增产品/确定性缺陷则停止报告；不再自动第 4 次。 | `.local/p9-test-ledger.md` §L3 R2/R3；`P9_ACCEPTANCE` §6；`E2E_FLAKE_LEDGER` P9 段；`AGENTS.md` P9 执行现状 |

规则：①本条登记 P9 实现收口后的差异口径、asOf 语义、候选冻结与审计 residual，不替代实现与验收；②与 P9R-1…P9R-9、P52-6/P52-12、P9 T15/T16/T17/T18 复审结论一致；③计数以 `routes.ts`/`SIDEBAR_GROUPS` 实测为准（38/14/22/7），迁移以 `apps/api/migrations` 实测为准（114，最新 057，无新增）；④组级 L3 只按 P9R-12/P9R-14 执行，数字/证据只落 `.local`，仓库内文档不预写当次 L3 结论；⑤候选冻结后不追加提交（含 docs），合并与推送需用户明确批准；⑥N-05/N-06/F6 为 low acceptable deviation/residual，不阻断 L3，不得据此宣称审计已全绿或可合并；⑦FL-09/11/13 与 catalog teardown 为既有/环境例外，按用户 A 只记原始数字、不关闭、不写全绿；既有例外接受 ≠ FL 关闭 ≠ 可合并。

## 入库/出库页面 v3（P8，登记，2026-12-05）

`/inbound`、`/outbound` 及列表内表格/筛选/批量/预览、入库详情、出库详情、新建入库、新建/编辑出库、表单下拉/创建抽屉/确认弹窗，登记为 **P8**。因范围大、互相遮挡，拆步施工，一卡一验收。

### 2026-12-09 P8 requirements 门禁：施工卡收敛为 3 张

基线 master **`d01b3505`**（`merge: P7 release unit r2`，P7 已完成），工作区 `.local/p8-work`、分支 `codex/p8-inbound-outbound`（从 `d01b3505` 新建）。3 张卡同分支串行；原 2026-12-05 的 4 卡表保留为页面级范围与验收细分（历史），P8-D 覆盖 P8-3+P8-4，但入库详情/出库详情仍分别 1440/1280 截图与验收。

| 卡 | 范围 | 关键验收 |
|---|---|---|
| **P8-L 列表与预览** | 两页列表/表格/列设置/冻结/序号/完整年份日期/日期快捷/状态 tabs+count/全量 summary/批量栏替换/双击与 Enter/Space 预览/滚动恢复/未识别；API `summary`/`statusCounts`/`batch-preview` | 细列不合并；勾选→序号→单号三者左固定；批量栏零位移；预览只读带 `listReturn`；1280 页面零横滚；列表零库存写入 |
| **P8-F 表单与基础资料** | 入库登记、新建/编辑出库；三列/两列、吸底合计+唯一主操作、下拉 owner 过滤、切换确认、批次新建、计量切换、件重弹窗、草稿/未保存/删除/复制/50 行、640px 新建抽屉、联系档案 | owner 未选禁用商品；切换先确认且取消不丢输入；件重 100g；抽屉保存后自动选中；1280 两列、明细表内横滚 |
| **P8-D 详情与确认** | 入库详情、出库详情、发货确认（两页分别截图/验收） | 入库唯一吸底确认；出库唯一吸底开始/确认本次发货；840px 逐行确认；短关/更正/撤销进更多；1280 单栏；确认是唯一库存写入点 |

### 2026-12-05 原 4 卡登记（历史，页面级细分继续有效）

因范围大、互相遮挡，原拆 4 步，一卡一验收：

| # | 批次 | 范围 |
|---|---|---|
| P8-1 | 列表与预览 | 细列/左右冻结/列设置/序号/完整日期/快捷筛选/状态 tab 计数/批量栏/双击与 Enter/Space 预览；API `summary`/`statusCounts`/`batch-preview` |
| P8-2 | 表单与基础资料 | 三列/两列、吸底合计+唯一主操作、下拉 owner 过滤、批次新建、计量切换、件重弹窗、草稿/未保存/删除/复制/50 行、640px 新建抽屉 |
| P8-3 | 入库详情与确认 | 摘要+明细+右栏事实/审计、唯一吸底“核对并确认入库”、去空卡/重复确认 |
| P8-4 | 出库详情与发货 | 计划/已发/待发+本次发货、唯一吸底“开始本次发货”、840px 逐行确认、短关/更正/撤销进更多、完成发货仅待发=0 |

规则：原顺序 P8-1 → P8-2 → P8-3 → P8-4；2026-12-09 起施工顺序改为 **P8-L → P8-F → P8-D**（见下方「P8 入出库组实施口径」）。列表/预览不确认、不发货；确认入账/发货仍是唯一库存写入点；不新增表/迁移/页面路由/UI 库；不改库存写链/确认口径/权限；不做批量确认。规格已写回 `PAGE_REDESIGN_SPEC`/`WEB_UX_SPEC`/本条。

P8 排在 P7 之后、Web 全页面串联验收之前；设计与图片见 `INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN.md`、`INBOUND_OUTBOUND_LIST_REDESIGN.md`、`INBOUND_OUTBOUND_TEAM_ALIGNMENT.md`。

## 总览两页 OVERVIEW v3（P7，登记，2026-12-05）

工作台 `/` 与数据看板 `/dashboard` 的最终态已确认，登记为 **P7**，排在 **P6 库存组页面之后、Web 全页面验收之前**：

| # | 批次 | 页面 | 内容 |
|---|---|---|---|
| P7-1 | 工作台 | `/` | 4 KPI（仅今日收发 14 天迷你线）、今天先处理、2×2 待办 3 条 + 查看全部、14 天双线、最近 5/车号 6、专用空态；不新增写操作 |
| P7-2 | 数据看板 | `/dashboard` | 期间/日期/货主/统计方式、本期 4 KPI + 结论、叙事分区、一行元数据、Top 前 5、库龄/周转紧凑、每周负载 + 折叠热力、单据时效；1440 约 2,200px |

规则：一页一页做（工作台 → 看板），每页独立 1440/1280 截图与验收；不新增路由/权限点/业务对象/写操作；不引入新 UI 库/字体；工作台不改库存/单据/审计写链，看板只读、不改统计口径、不新增接口。

同时修：`WORKBENCH_SPEC` 的“供应商 Top”改“货主 Top”；KPI 迷你线只给今日收发；最近操作 5、常规待办 3 写回规格；看板“报表口径/视图”改“统计方式/按入账日期/按重述后”；待办组标题各带筛选、去掉整卡“查看出库”；车号/最近操作/快捷入口专用空态。设计/图片 manifest 见 `OVERVIEW_UI_OPTIMIZATION_PLAN.md`、`OVERVIEW_PAGES_TEAM_ALIGNMENT.md`、`OVERVIEW_PAGES_REDESIGN.md`。

## P7 总览组实施口径（生效，2026-12-09 t1 requirements 门禁通过；实现完成并由 P7C-1…P7C-8 收口）

2026-12-09 按 master **`ab5fa4b3`**（P6-4/P6-5 合并发布单元已合并，含 P6-1～P6-5 累计代码与 closeout 文档）在干净工作区 `.local/p7-work`、分支 `codex/p7-overview-pages` 落地 P7 可执行规格 [OVERVIEW_PAGES_REDESIGN.md](OVERVIEW_PAGES_REDESIGN.md) **§9**、[WORKBENCH_SPEC.md](WORKBENCH_SPEC.md)「P7 总览两页最终态」、[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §14.11/§14.12。本条只登记实施口径；**T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push**。实现以 §9 为准。

### P7-1 工作台决策

| # | 决定 | 落点 |
|---|---|---|
| P71-1 | **计数与边界不变**：`/` 重做展示层，**保持 36 path / 14 hideInMenu / 20 侧栏 / 5 报表**；不新增路由/侧栏/权限点/写操作；Web-only，无 API/契约/迁移变化；必须新增 API 时停下报告。 | `OVERVIEW_PAGES_REDESIGN` §9.1；`PAGE_INVENTORY` 行 01；`WEB_UX_SPEC` §14.11 |
| P71-2 | **「今天先处理」摘要条**：数据行与 KPI 之间；顺序 已扫码超时→待确认入库→待发货→进行中盘点；名称+数量+直达链接；未知「—」+ tooltip；全 0「今天没有待处理事项」；纯导航。 | §9.2 补充第 1 条 |
| P71-3 | **KPI 迷你线只给今日收发**：14 点取自同一响应 `trend14d`，不新增请求；待确认/盘点只给数字 + 「无历史快照，不计算环比」或整行不显示；缺值断线、未知不补 0、全零空态。 | §9.2 W3/W9 |
| P71-4 | **待办 2×2、每组 ≤3 条 + 「查看全部 N」**：N = 该组 `count.value`；超时组「已显示 3 条，共 N 条」；接口仍每组 ≤5 条，前端裁剪不改契约；去掉整卡「查看出库」。 | §9.2 W1/W4 |
| P71-5 | **组标题各自带筛选**：超时 `/outbound?quickStatus=pending&stale=true`、待确认入库 `/inbound?postingState=pending&history=live`、待发货 `/outbound?quickStatus=pending`、盘点 `/stocktakes?status=counting`；与 KPI 子链同条件，不新增参数。 | §9.2 W2 |
| P71-6 | **最近操作 5 + 查看全部、车号 6 + 查看全部**：最近 → `/audit`；车号弹出层只列响应内 ≤10 条并注明上限与完整清单入口；快捷入口 4 项。 | §9.2 W5 |
| P71-7 | **14 天趋势坐标**：高约 220；Y 轴 4–5 档并标「吨」；X 轴 1440 7–8 刻度、1280 5–6；悬停含包数/吨数/净额；汇总行 + 每日明细折叠；右上报表入口；不切按月。 | §9.2 补充第 3 条 |
| P71-8 | **专用空态 + 空组动作**：车号/最近操作/快捷入口/待办空组各用专用文案与动作，不再复用「暂无数据」。 | §9.2 W6/W11 |
| P71-9 | **分区骨架 + 区块级重试**：六区块保留标题与最小高度；单区块失败只替换该区块；整包 failed 才出顶部提示；未知不显示 0。 | §9.2 W7 |
| P71-10 | **数据行一行 + 口径 tooltip**：主行「数据截至 … · 含实桶合计」；现有 `workbenchCopy.basis` 长句（件重/折吨）移入 `ⓘ`（hover/focus），**不新增/不改 `packages/contracts` 文案键**；新增页面文案落 `features/workbench/display.ts`。 | §9.2 W8；§9.1「文案表」 |
| P71-11 | **零「供应商」**：规格/界面统一「货主 Top」；旧截图重截；`check:copy` 0 命中。 | §9.2 W10；`WORKBENCH_SPEC` 修订记录 |
| P71-12 | **验收**：P71-A1…A12；1440 页高 ≤2,000px、1280 无页面横滚；1440/1280 截图 `.local/evidence/p7-*/`；子批只做冒烟 + 定向验证。 | §9.7；§9.6 |

### P7-2 数据看板决策

| # | 决定 | 落点 |
|---|---|---|
| P72-1 | **计数与只读边界**：`/dashboard` 只做展示层重排，保持 **36/14/20/5**；只读、无写操作；无 API/契约/迁移/路由/侧栏/权限变化。 | §9.1；`PAGE_INVENTORY` 行 02；`WEB_UX_SPEC` §14.12 |
| P72-2 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **本期 4 KPI + 一句结论（不新增接口）**：入库/出库/净入库/截止库存+超90天，由 `comparison.current/previous` 与 `aging` 前端派生；未知「—」+ 原因；结论句仅在三个数量可验证时生成，否则「本期数据不完整，暂不生成结论」。 | §9.3 D1；§9.4 |
| P72-3 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **两列重排 + 页高目标**：KPI → 趋势(2/3)+对比(1/3) → Top 全宽 → 库龄+周转 → 作业节奏 → 单据时效；1440 目标 2,200px、上限 2,400px（原约 3,593px）。 | §9.3 D2；§9.3 布局顺序 |
| P72-4 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **每块一行元数据**：`期间 · 单位 · 统计方式 · 数据状态`；原因进 tooltip/异常展开；全页说明行 ≤8 行。 | §9.3 D3 |
| P72-5 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **库龄/周转不可验证紧凑态**：120px 紧凑说明 + 「查看报表」，卡高 ≤160px；不画空坐标轴、不补 0；截止库存/未归龄数字保留。 | §9.3 D4/D7 |
| P72-6 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **Top 前 5（1440 三列/1280 两列）**：删除「列表 + 图」重复；保留 10 条数据与「查看全部」；排序/克数口径不变。 | §9.3 D5；§9.1 不可变口径 |
| P72-7 | **文案改「统计方式 / 按入账日期 / 按重述后」**：同步说明文案；去掉「报表口径/入账视图/重述视图」开发词；URL 参数仍为 `basis=posted` 或 `basis=restated`。 | §9.3 D6 |
| P72-8 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **范围标注消歧**：趋势「12 个月合计」、本期 KPI「本期」、对比「等长窗口」。 | §9.3 D8 |
| P72-9 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **作业节奏默认「按星期负载」7 柱**：近 12 周按星期均值（自 `heatmap.days` 前端聚合，不可核验日不计入并注明「已核验 X/84 日」）+ 最忙/最静；**完整 183 日热力折叠**保留 0/未知/正值档与下钻。 | §9.3 D14；§9.4 |
| P72-10 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **单据时效紧凑**：4 指标 + 最长滞留单行 + 排除项折叠；卡高 ≤160px。 | §9.3 D9 |
| P72-11 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **页头刷新 + 筛选两行**：刷新只刷当前查询、保留 30 秒缓存、不改 URL/筛选；1280 两行（期间+日期 / 货主+统计方式），1440 单行。 | §9.3 D10/D12 |
| P72-12 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **文字层级统一**：标题 → 一行元数据 → 图 → 一句结论；元数据 12/20 次色、token。 | §9.3 D13 |
| P72-13 | **零「供应商」**：统一「货主 Top 10」。 | §9.3 D11 |
| P72-14 | **冲突展示部分已废弃，由 P14 取代，旧文保留。** **验收与测试同步**：P72-A1…A14；同步 `analysis-dashboard.spec.ts`（7 区块计数/Top 文案/basis 文案/KPI/周负载/折叠热力）与 `impact-map`；1440 页高 ≤2,400px、1280 无横滚；截图存 `.local/evidence/p7-*/`。 | §9.7；§9.5 |

### P7 组级 L3 与合并候选冻结

| # | 决定 | 落点 |
|---|---|---|
| P7G-1 | **P7 是合并发布单元**：P7-1 工作台与 P7-2 数据看板累计代码不按子批各自合并 master。 | `OVERVIEW_UI_OPTIMIZATION_PLAN` §8；`OVERVIEW_PAGES_TEAM_ALIGNMENT` §6.4 |
| P7G-2 | **子批只做冒烟 + 定向验证**：`check:preflight` + `build` + 定向 API/单测 + `test:e2e:impact --base=origin/master` + 独立验证/评审；禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`。 | 同上 §8.2 |
| P7G-3 | **组末一次完整组级 L3**：两页完成后，在含 P7-1+P7-2 累计代码的候选 SHA 上跑一次完整 test + 完整 E2E（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清端口与 `maozhi_test_*`）；任一失败即未通过。 | 同上 §8.3 |
| P7G-4 | **closeout 文档入候选、L3 后冻结**：验收/台账/计划/产品状态/计数/决策回写必须随候选 SHA 提交；**L3 通过后不得追加任何提交（含 docs）**；必须改则新 SHA 重做完整 L3，不得只跑受影响 E2E 替代。 | 同上 §8.4 |
| P7G-5 | **失败先冻结再定位**：trace/error-context/截图/JSON/API 日志入 `.local/evidence/<轮次>/`；分类 产品/测试/环境/共享状态（归不进写「不可归因」，不可合并）；单 spec→单用例→`--repeat-each=5` 并记录通过数。 | 同上 §8.5；`AGENTS.md`「L3 失败诊断与重跑纪律」 |
| P7G-6 | **repeat5 不覆盖首次失败**：隔离/重复通过不改变首次失败；不得据此关闭 FL 或改记通过。 | 同上 §8.6 |
| P7G-7 | **修复后新 SHA 完整 L3**：产品/测试/环境修复落新提交，新 SHA 重做**完整**组级 L3；不得只重跑失败 spec；同 SHA 同条件只允许一次常规组级 L3。 | 同上 §8.7 |
| P7G-8 | **主/目录分别记录**：任一失败即 L3 未通过，不相互抵销、不只报合计；测试代码改动与产品改动同等评审/登记，禁止 retries/sleep/fixme/放宽断言掩盖。 | 同上 §8.8 |
| P7G-9 | **三个结论分离**：L3 是否通过（SHA/命令/数字）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代；**L3 通过 ≠ FL 关闭 ≠ 可合并**。 | 同上 §8.9 |
| P7G-10 | **合并仍需用户批准**：队长只汇总三个结论与证据，不自行 merge/push，不私自合并任一 P7 子批；「组级 L3 绿」不是合并授权。 | 同上 §8.10 |

规则：①本条登记 P7 实施口径，不替代实现与验收；②基线 master `ab5fa4b3`，P6 已完成、P6-1～P6-5 累计代码已在 master；③两页均只做展示层收口，**保持 36 path/14 hideInMenu/20 侧栏/5 报表**、无 API/契约/迁移/路由/侧栏/权限变化；④工作台不改库存/单据/审计写链，看板只读、不改统计口径；⑤实现中的字段/文案微调回写本条与 `OVERVIEW_PAGES_REDESIGN` §9、`WORKBENCH_SPEC`「P7 总览两页最终态」；改业务口径须先改本条；⑥T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push；⑦P7 组级 L3 规则以 P7G-1…P7G-10 为准，失败不得带病合并；⑧`AGENTS.md`/`TEAM_TEST_GOVERNANCE` 的 P7 对应段落按同一口径由队长在组级收口时另行登记，不在 T1 范围。

### P7 实现与组级收口（2026-12-09，T6）

| # | 决定 | 落点 |
|---|---|---|
| P7C-1 | **P7-1/P7-2 实现完成**：P7-1 `398253bb`、P7-2 `667d27b7`（父链 `8e50c7e2`）；累计 diff 仅 `apps/web/src/features/workbench/**`、`apps/web/src/features/analysis/**`、4 个 P7 E2E 与 9 份 docs；`routes.ts`/`sidebar-menu`/`packages/contracts`/`apps/api`（含 migrations）相对 `ab5fa4b3` 零 diff，**36/14/20/5 不变**、迁移仍 057。 | T2/T3 提交；`P7_ACCEPTANCE` §1 |
| P7C-2 | **子批验证与评审通过**：T4 L2（preflight/build exit 0、定向 E2E 35/35 `retries=0`、定向 API 7/7、1440/1280 证据、计数 36/14/20/5）；T5 Web/UX/IA 评审 verdict=pass（独立复跑 `analysis-dashboard.spec.ts` 6/6、metrics 1440 2246/1280 2396 无横滚、preflight exit 0）。均不构成组级 L3。 | `P7_ACCEPTANCE` §2；`.local/evidence/p7-verify/`、`.local/evidence/p7-*/` |
| P7C-3 | **T5 low 残留登记、不扩修**：①P7-2 库存周转紧凑卡被等高网格拉伸约 310px@1440（P72-5 字面 ≤160px，内容/原因/入口正确，页高与横滚合规）；②KPI 副行「上期为零/不可验证」重复「上期」；③`check:copy` 1 条 stale「口径」白名单告警（代码 0 命中）。均为 low residual，不影响信息/交互/权限/首屏。 | `P7_ACCEPTANCE` §4；交后续 UI/文案清理批 |
| P7C-4 | **候选与组级 L3**：closeout docs 入 P7 分支 tip；由 `master@ab5fa4b3` 建 `codex/p7-overview-pages-candidate` 并 `--no-ff` 合并，候选 SHA 含 P6 累计 + P7 全部代码 + docs；在该 SHA 上按 P7G-3 跑一次完整 test + 完整 E2E（主/目录分别，`retries=0`、`workers=1`、独立临时库）；**L3 执行数字、失败冻结与证据按 P7G-4 只落 `.local/p7-test-ledger.md` 与 `.local/evidence/p7-l3/`，不进 Git**。 | `P7_ACCEPTANCE` §3；`AGENTS.md`/`TEAM_TEST_GOVERNANCE` P7 段 |
| P7C-5 | **L3 后冻结、不合并/push**：L3 通过后候选冻结、不再追加任何提交（含 docs）；删除候选分支/改动须重做完整 L3。合并与预览重建需用户明确批准；**L3 通过 ≠ FL 关闭 ≠ 可合并**。 | `P7_ACCEPTANCE` §5；`P7G-4/9/10` |
| P7C-6 | **组级 L3 R1 未通过（`ab8b5e25`）**：完整单测 1018/1018 pass；E2E 主套件 498 passed + 1 failed / 499（flaky 0，exit 1）、目录 20/20（exit 0）；唯一失败 `workbench-density.spec.ts:55` 工作台 1440 `pageHeight=2012 > 2000`——全量数据下 6 条车号（95 单）chip `flex-wrap` 换行，较孤立库 1945 增高 67px。已冻结证据（`.local/evidence/p7-l3/`）、repeat5 5/5（1945）、4 个造车号 spec 同库 16/16（未复现）；归类 **产品展示密度为主 + 测试夹具覆盖为辅**，非环境/随机 flake；repeat5 不覆盖首次失败。 | `P7_ACCEPTANCE` §3.1；`E2E_FLAKE_LEDGER` P7 段；`.local/p7-test-ledger.md` §L3 R1 |
| P7C-7 | **T7 修复 `a0b334b7`**（2 files +50/−4）：`.wb-vehicles` 单行 flex、`.wb-vehicle-chips` nowrap + flex:1 + 自身横向滚动（隐藏滚动条、页面不横滚）、「查看全部」固定同排；仍渲染 6 chip、弹层不变。density `sample()` 固定 10 条车号响应（前 6 chip）+ total=95，先复现 2012/`chipRows=2`，修复后 1945/`chipRows=1`；保留 ≤2000 断言并新增 6 chip/查看全部 95/弹层 11 条/单行断言（未放宽阈值）。验证：typecheck/build/preflight 0；density 6/6；四档 overflow=0。 | `P7_ACCEPTANCE` §3.2；T7 提交与 `.local/evidence/p7-1/` |
| P7C-8 | **候选 R2 与第 2 次组级 L3**：closeout docs（本文件/P7_ACCEPTANCE/PLAN/PRODUCT_MASTER/P5_HANDOVER/PAGE_INVENTORY/FL 台账）提交到 P7 分支后，由 `master@ab5fa4b3` 重建候选 `codex/p7-overview-pages-candidate` 并 `--no-ff` 合并（含 P6 累计 + P7 + T7 + docs）；候选 SHA 上做本批第 2 次也是最后一次完整组级 L3（完整 test + E2E 主/目录分别，`retries=0`、`workers=1`）。R2 执行数字与证据只落 `.local/p7-test-ledger.md` §L3 R2 与 `.local/evidence/p7-l3/`（P7G-4）；R2 通过后候选冻结、不追加提交；失败即停止，不再自动第 3 次。 | `P7_ACCEPTANCE` §3.3/§3.4；`TEAM_TEST_GOVERNANCE` §16 |

规则：①本条只登记 P7 实现与组级收口事实，不追记 L3 执行数字（P7G-4）；②T6/T8 只改 docs 与 `.local/`，不写 `apps/`/`packages/`/`tests/`/迁移；③未合并/未 push，P8/P9 未动。

## P8 入出库组实施口径（生效，2026-12-09 t1 requirements 门禁通过；实现未开始）

2026-12-09 按 master **`d01b3505`**（P7 release unit r2 已合并）在干净工作区 `.local/p8-work`、分支 `codex/p8-inbound-outbound` 落地 P8 可执行口径：设计依据 [`INBOUND_OUTBOUND_LIST_REDESIGN.md`](INBOUND_OUTBOUND_LIST_REDESIGN.md) §4–§14、[`INBOUND_OUTBOUND_TEAM_ALIGNMENT.md`](INBOUND_OUTBOUND_TEAM_ALIGNMENT.md) §6、[`INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN.md`](INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN.md) §6；布局写入 [`PAGE_REDESIGN_SPEC.md`](PAGE_REDESIGN_SPEC.md)「入出库列表/表单/详情 P8 最终态」；交互写入 [`WEB_UX_SPEC.md`](WEB_UX_SPEC.md) §14.13。本条只登记实施口径；**T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/不 push**。

### P8-L 列表与预览决策

| # | 决定 | 落点 |
|---|---|---|
| P8L-1（**部分已废弃/更正（自 2026-12-17 用户确认 P21 起生效）；「不新增列 key」被 P21-7 取代；「导出仍含完整字段」为陈旧文本由 P21-11 文档对齐**） | **默认列序与序号**：复选框 → 序号 → 单号，三者连续左固定；序号 48px（原 56 保留历史）、默认固定、等宽右对齐；已有用户显式隐藏/移动/改宽/取消固定继续生效，重置恢复新默认；**不新增/合并列 key、不提高 schemaVersion**；导出仍含完整字段。**【2026-12-16 P21 修订（2026-12-17 用户确认生效）：新增独立列 key `containerNo`（不合并/不改既有列 key）；已有保存列设置/默认视图自动补入该列并保留原设置（该归一化仅 inbound/outbound kind）；**基线已是可见列导出，本行「导出仍含完整字段」为陈旧文本，P21 仅文档对齐、不改现有可见列行为/测试**；不提高 schemaVersion 继续生效；P21 其余口径见 `P21_SPEC` §6/§7】** | `PAGE_REDESIGN_SPEC` P8；`INBOUND_OUTBOUND_LIST_REDESIGN` §5.1/§6.1/§7.4；P21-7 |
| P8L-2 | **保留细列与冻结**：保留全部细列、左右冻结、列显隐、拖宽、重排、排序、服务端持久化；入库右固定 原始状态/入账状态/操作；出库右固定 状态/操作；表内横滚、页面不横滚。 | 同上 §5.1/§6.1 |
| P8L-3 | **日期完整年份**：列表、筛选、详情、预览、导出统一 `YYYY-MM-DD HH:mm`（业务日期 `YYYY-MM-DD`，上海时区）；禁止 `MM-DD` 作唯一证据；跨年查询必须可直接区分。 | §9；`PAGE_REDESIGN_SPEC` P8 |
| P8L-4 | **日期快捷**：入库登记时间/出库建单时间改 `RangePicker` + presets 今天/昨天/本周/本月；点击即应用并查询；自定义范围走查询/Enter；保留单端日期。 | §7.1；`WEB_UX_SPEC` §6.1/§14.13 |
| P8L-5 | **状态 tabs + count**：计数来自 API `statusCounts`（其他条件不变、排除 status/quickStatus/statusMissing facet）；0 显示 0、加载中 `—`、失败不显示 0；未识别单独 warning 入口，不混入 tabs。 | §7.2；`WEB_UX_SPEC` §14.13 |
| P8L-6 | **全量 summary**：结果条全量合计来自 API `summary`（当前查询全量）；页脚只算当前页；聚合失败行照常、合计 `—` + 原因，不显示 0。 | §5.3/§6.3/§8.1 |
| P8L-7 | **批量栏替换结果条**：固定 52px、原地替换；未选 = 查询结果 + 全量合计 + 导出/刷新/列设置；选中 = 已选 N + 批量导出（出库 admin 批量撤销，危险动作分隔）+ 清空；选择浅主色 8% + 首格 2px 内条，表格零位移。 | §7.3；`WEB_UX_SPEC` §4/§14.13 |
| P8L-8 | **双击/Space 预览、Enter 详情**：双击/Space = 只读预览抽屉（720px、1280 92%）；Enter/单号 = 完整详情；单击仍切换选中；预览 footer 只导航且带 `listReturn`；不写库存、不确认、不发货。 | §7.5/§7.10；`WEB_UX_SPEC` §5/§14.13 |
| P8L-9 | **滚动恢复**：按列表 scope + 筛选 + 页码记录 `scrollTop`/选中行；从详情返回恢复；筛选变化清空选择且不恢复旧位置；列偏好按既有语义恢复。 | §8.4；`WEB_UX_SPEC` §14.13 |
| P8L-10 | **未识别入口**：状态列 warning + tooltip“状态未记录/无法识别，不能发货，请核对原始单据”；出库提供 `未识别 N` 入口（`statusMissing=1`）；**非空但未识别的值只在行内提示，不并入计数、不新增筛选参数**。 | §6.2/§7.2；`INBOUND_OUTBOUND_LIST_REDESIGN` §8.1 |
| P8L-11 | **1280 口径**：删除 `--outbound-quantity-viewport` 负 margin hack；首屏看到单号/序号、状态、时间、操作 + 数量或主要往来；页面零横滚、表内横滚；P5-0 遗留 100px 表头裁字由 P8-L 修（≥107 或 tooltip）。 | `PAGE_REDESIGN_SPEC` P8；`IMPLEMENTATION_PLAN` P5-0 低风险转 P8-1 |
| P8L-12 | **列表/预览零写入**：列表与预览不确认、不发货、不批量确认；确认入账/发货仍只在详情，是唯一库存写入点。 | §0.1/§11；`WEB_UX_SPEC` §14.13 |

### P8-F 表单与基础资料决策

| # | 决定 | 落点 |
|---|---|---|
| P8F-1 | **版式**：入库登记、新建/编辑出库 1440 三列 / 1280 两列；分组 单据/往来仓库/运输/明细；行号从 1 开始；吸底合计 + 唯一主操作；1280 无页面横滚、明细表内横滚。**【已废弃（2026-12-13）：分组顺序「单据 → 往来仓库 → 运输 → 明细」由 P15-2 的 B 顺序取代（往来方/运输主体 → 商品明细 → 补充信息折叠）；三列/两列、行号、吸底合计、唯一主操作、零页面横滚继续生效】** | `PAGE_REDESIGN_SPEC` P8；`INBOUND_OUTBOUND_LIST_REDESIGN` §7.9.5（已废弃）；P15-2 |
| P8F-2 | **草稿/提交锁/未保存/行内错误**：沿用 `WEB_UX_SPEC` §10.5 的 `inbound-new`/`outbound-new` 槽位；字段变化 2s 防抖、恢复弹窗、成功清槽；提交锁、离开保护、错误定位到字段；失败保留输入。 | §7.9.5/§10.5；`WEB_UX_SPEC` §10 |
| P8F-3 | **下拉统一契约**：输入即搜索（300ms、≥1 字符）、分页、空/加载/错误、选中/停用、底部新建；货主不显示编码、同名靠联系人/地址区分；商品不显示 UUID；选择后关闭、新建后打开抽屉。 | §7.11.1；`WEB_UX_SPEC` §14.13 |
| P8F-4 | **owner 作用域与破坏性确认**：商品候选按当前 owner 过滤；未选货主禁用并提示“先选货主”；切货主/商品有已填行先确认，确认后清商品/批次/等级/件重；取消恢复原值。 | §7.11.2/§8.5；`WEB_UX_SPEC` §14.13 |
| P8F-5 | **计量模式/件重**：有数量时切换先确认；确认后清另一侧；取消不丢输入；件重弹窗 720px、100g 精度、件数自动、合计四位吨；取消保留原值。 | §7.11.4/§10.6；`WEB_UX_SPEC` §14.13 |
| P8F-6 | **批次新建**：批次空态/页脚“新建批次”，预填 owner+product；保存后自动选中并回焦；不显示 UUID；停用批次只回显。 | §7.11.2；`WEB_UX_SPEC` §14.13 |
| P8F-7 | **新建基础资料**：640px 抽屉；保存后自动选中/回焦/toast；取消/脏关闭确认；失败保留输入；商品抽屉预填并锁定当前货主，新建分类走同抽屉 step；联系档案单抽屉 list↔edit，保存后自动选中。 | §7.11.3；`WEB_UX_SPEC` §14.13 |
| P8F-8 | **行操作**：回填超 3 个月二次确认；删除行 Popconfirm；复制行带商品/批次/模式/数量；最多 50 行；行号显示重排、行身份不重排。 | §7.11.2/§7.11.4 |
| P8F-9 | **出库编辑态**：锁客户/仓库/已发批次与计划数量规则，只允许运输/备注/允许字段；入库字段与权限不变；不新增主数据字段。 | `PAGE_REDESIGN_SPEC` Layout C；§7.9.5 |
| P8F-10 | **不做**：不改库存写链/确认口径/权限；不做服务端草稿/自动提交；不叠第二层抽屉；不引入新 UI 库/字体。 | §7.11.3/§11 |

### P8-D 详情与确认决策

| # | 决定 | 落点 |
|---|---|---|
| P8D-1 | **入库详情唯一主操作**：吸底“核对并确认入库”；确认区只解释影响，不出现第二个主操作；去掉空“单据操作”卡与重复确认；确认资格/幂等不变。 | §7.9.3；`PAGE_REDESIGN_SPEC` P8 |
| P8D-2 | **出库详情唯一主操作**：吸底“开始本次发货”→ 录入态“确认本次发货”；“完成发货”仅待发=0 出现；短关/数量更正/撤销进“更多”、二次确认、不与主操作并排；清点/预填为右栏辅助。 | §7.9.4；`PAGE_REDESIGN_SPEC` P8 |
| P8D-3 | **发货确认 840px 逐行表格**：行/商品/待发/本次实发/差异/溢发原因；只列非零行；表体滚动、footer sticky；顶部四个合计；不可遮罩关闭；现有 `SHIPMENT_UI.modalWidth=720` 改 840。 | §7.7；`PAGE_REDESIGN_SPEC` P8；`outbound/shipment-copy.ts` |
| P8D-4 | **提交与失败**：沿用提交锁、同键重试、409 刷新；成功回读态、刷新摘要/记录、焦点回本次记录；失败保留输入与滚动位置。 | §7.9.4；`WEB_UX_SPEC` §14.13 |
| P8D-5 | **1280 单栏**：摘要 → 明细 → 本次发货 → 操作/记录；页面不横滚；吸底主操作常驻；审计 3 条 + 查看全部。 | §7.9.3/§7.9.4 |
| P8D-6 | **唯一库存写入点**：列表/预览不确认、不发货；确认/发货仍只经详情；不改库存写链、确认口径、审计。 | §0.1/§11 |
| P8D-7 | **两页分别验收**：P8-D 合并施工不等于合并验收；入库详情、出库详情分别 1440/1280 截图与验收，组级 L3 前两页都完成。 | `INBOUND_OUTBOUND_TEAM_ALIGNMENT` §6 |

### P8-A API 决策

| # | 决定 | 落点 |
|---|---|---|
| P8A-1 | **列表 `summary`**：当前查询（含全部条件）全量合计；入库 `documents/packages/weightGrams`；出库 `documents/plannedPackages/plannedWeightGrams/actualPackages/actualWeightGrams/remainingPackages/remainingWeightGrams`；与 items 同一只读事务/快照；不新增表/迁移。 | `INBOUND_OUTBOUND_LIST_REDESIGN` §8.1；`packages/contracts` `web-list.ts` |
| P8A-2 | **`statusCounts`**：其他条件不变、排除 status/quickStatus/statusMissing 的 facet，按原始 status `GROUP BY`；缺失补 0；出库 `unknownStatusCount` = `status IS NULL`；`summaryReason` ≤120 字中文。 | §8.1 |
| P8A-3 | **聚合失败不阻断行**：`summary`/`statusCounts` 为 null + reason；UI 显示 `—`，行照常；不把失败显示成 0。 | §8.1/§10.2 |
| P8A-4 | **批量预览**：`POST /api/v1/web/lifecycle/batch-preview`（web 频道 + admin，1–50、去重）；逐单返回 `allowed/token/packages/weightGrams/originalEffectiveDates/blockers`；单号不存在项级 `allowed=false` + 中文原因，不整体 404；非法/超限 422；只读、不写库存/审计。 | §8.2 |
| P8A-5 | **批量撤销写入不变**：`POST /web/lifecycle/batch-reverse` 仍逐单事务/幂等/部分成功，提交带逐单 `token`；权限仍 admin-only，不新增权限点。 | §8.2；`document-lifecycle` 现有契约 |
| P8A-6 | **预览复用详情**：快速预览复用现有 `GET /inbound/:id`、`GET /outbound/:id`，不新增写接口、不拼假详情；失败给原因+重试。 | §8.3 |
| P8A-7 | **边界**：不新增页面路由（含隐藏）/侧栏/权限点/迁移；`routes.ts` 仍 **36 path / 14 hideInMenu**、侧栏 20、报表 5；OpenAPI/ENDPOINTS 同步，契约只做兼容性增量。 | `IMPLEMENTATION_PLAN` P8；`PAGE_INVENTORY` |

### P8 组级 L3 与合并候选冻结

| # | 决定 | 落点 |
|---|---|---|
| P8G-1 | **P8 是合并发布单元**：P8-L/F/D 累计代码不按卡各自合并 master。 | `INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN` §6；`INBOUND_OUTBOUND_TEAM_ALIGNMENT` §6 |
| P8G-2 | **子批只做冒烟 + 定向验证**：`check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审；禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`。 | 同上 §6.2 |
| P8G-3 | **契约路径触发 all**：`packages/contracts/` 在 impact-map 映射 `all`；子批若因此展开全量，改用任务合同定向 spec 集并在验证记录写明命令/清单；全量只留组级 L3。 | `tests/e2e/impact-map.json`；`TEAM_TEST_GOVERNANCE` §17 |
| P8G-4 | **组末一次完整组级 L3**：三卡完成后由 `master@d01b3505` 建候选分支并 `--no-ff` 合并 `codex/p8-inbound-outbound`，候选含 **P6+P7+P8 累计代码**；在候选 SHA 上跑一次完整 test + 完整 E2E（主/目录分别执行/记录/判定；`retries=0`、`workers=1`、独立临时库；先清端口与 `maozhi_test_*`）。 | 同上 §6.2 |
| P8G-5 | **closeout 文档入候选、L3 后冻结**：验收/台账/计划/产品状态/计数/决策回写必须随候选 SHA 提交；**L3 通过后不得追加任何提交（含 docs）**；必须改则新 SHA 重做完整 L3。 | 同上 §6.2 |
| P8G-6 | **失败先冻结再定位**：trace/error-context/截图/JSON/API 日志入 `.local/evidence/<轮次>/`；分类 产品/测试/环境/共享状态（归不进写「不可归因」，不可合并）；缩到单 spec→单用例→`--repeat-each=5` 并记录通过数。 | 同上 §6.2；`AGENTS.md` L3 纪律 |
| P8G-7 | **repeat5 不覆盖首次失败**：隔离/重复通过不改变首次失败；不得据此关闭 FL 或改记通过。 | 同上 §6.2 |
| P8G-8 | **修复后新 SHA 完整 L3**：产品/测试/环境修复落新提交，新 SHA 重做**完整**组级 L3；不得只重跑失败 spec；同 SHA 同条件只允许一次常规组级 L3。 | 同上 §6.2 |
| P8G-9 | **主/目录分别记录、三个结论分离**：任一失败即未通过、不相互抵销；L3 是否通过（SHA/命令/数字）、FL 是否关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代。 | 同上 §6.2 |
| P8G-10 | **合并仍需用户批准**：队长只汇总结论与证据，不自行 merge/push，不私自合并任一 P8 子批；「组级 L3 绿」不是合并授权。 | 同上 §6.2 |

规则：①本条登记 P8 实施口径，不替代实现与验收；②基线 master `d01b3505`，P6/P7 已完成并在 master；③保持 **36 path / 14 hideInMenu / 20 侧栏 / 5 报表**、无页面路由/侧栏/权限点/迁移，API 只新增列表 `summary`/`statusCounts` 与只读 `batch-preview`；④列表/预览不确认、不发货，不改库存写链/确认口径/审计；⑤实现中的字段/文案微调回写本条、`INBOUND_OUTBOUND_LIST_REDESIGN` §14、`INBOUND_OUTBOUND_TEAM_ALIGNMENT` §6；改业务口径须先改本条；⑥T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push；⑦P8 组级 L3 以 P8G-1…P8G-10 为准；⑧L3 执行数字与证据只落 `.local/p8-test-ledger.md` 与 `.local/evidence/p8-l3/`（不进 Git），仓库内验收文档只登记口径与指针。

## P8 入出库组收口（生效，2026-12-09 T9 组级候选与验收）

P8-L/F/D 实现、子批 L2、独立评审与设计理念审计均完成后，按 P8G 规则做合并候选、一次组级 L3 与收口文档冻结。本条登记收口结论与边界；执行数字与失败证据只落 `.local`（P8G-4/P8G-9）。

| # | 决定 | 落点 |
|---|---|---|
| P8C-1 | **P8-L/F/D 实现完成**：P8-L `eac4ad6c`、P8-F `ec43040b`、P8-D `eb011ac1`（父链 `e565fc16` → `0b614514`），加修复 `01454156`/`f3f340d8`/`33f1000b`/`0e297c79`/`e9a366a9`/`093d941c`/`099e945f`；最终子批 HEAD **`099e945f`**。累计 diff 覆盖 `apps/web/src/features/inbound|outbound|web-lists|shared`、`apps/api/src/features/web-lists`、`packages/contracts`、P8 E2E 与 docs；**36 path / 14 hideInMenu / 20 侧栏 / 5 报表**、迁移仍 **057**、无页面路由/侧栏/权限点/写链变化。 | `P8_ACCEPTANCE` §1；T3/T2/P8-F/P8-D 提交 |
| P8C-2 | **子批验证/评审/审计通过**：T18 L2（preflight/build exit 0、P8 API 5/5、合同 E2E 8/8、定向 44 spec **161/161** `retries=0`、边界 36/14/20/5）；T20/T22 独立复核 verdict=pass（关闭 T7/T8 全部 findings）；T10/T14 设计理念审计 **PASS**（12 张参考图逐图 aligned/acceptable deviation，B1/B2/H1–H5 关闭，无 blocker/high/principle gap）。均不构成组级 L3。 | `P8_ACCEPTANCE` §2；`.local/p8-l2-verification-r3.md`；`.local/p8-visual-audit.md` |
| P8C-3 | **残留登记、不扩修**：1280 列表部分数量列表内横滚、件重弹窗标题缺上下文、快速预览缺状态/最近操作、创建抽屉缺副标题、入库详情单栏/表单两层明细行/出库两行数量行高约 56、`WEB_FINAL` 1280 单列文档冲突、状态 facet 独立失败回退求和、outbound-object 旧几何锚——均为 acceptable deviation/low observation，不影响工作流/层级/权限/首屏；FL-09 保持 OPEN。 | `P8_ACCEPTANCE` §4；`E2E_FLAKE_LEDGER` P8 段 |
| P8C-4 | **候选与一次组级 L3**：closeout docs 入 P8 分支 tip；由 `master@d01b3505` 重建 `codex/p8-inbound-outbound-candidate` 并 `--no-ff` 合并，候选含 **P6+P7+P8** 全部代码 + docs；在该 SHA 上按 P8G-4 跑**一次**完整 test + 完整 E2E（主/目录分别，`retries=0`、`workers=1`、独立临时库）；L3 数字/失败冻结/证据只落 `.local/p8-test-ledger.md` 与 `.local/evidence/p8-l3/`。 | `P8_ACCEPTANCE` §3；`TEAM_TEST_GOVERNANCE` §17；`AGENTS.md` P8 段 |
| P8C-5 | **L3 后冻结、不合并/push**：L3 通过后候选冻结、不再追加任何提交（含 docs）；必须改则新 SHA 重做完整 L3。合并与预览重建需用户明确批准；**L3 通过 ≠ FL 关闭 ≠ 可合并**。 | `P8_ACCEPTANCE` §5；P8G-5/P8G-10 |
| P8C-6 | **Flaky 回写**：T15 B7d 双击（环境/测试输入，显式 clickCount 后安静/负载各 5/5）与 T17 V4 日期 presets（测试异步读取竞态，repeat5 5/5、repeat20 20/20）登记正式台账；FL-09 保持 OPEN；本批不关闭任何既有 FL。 | `E2E_FLAKE_LEDGER` P8 段；`.local/p8-fl-ledger.md` |
| P8C-7 | **组级 L3 R1 @ `24ed91e4` 未通过、测试对齐后 R2**：完整单测通过；E2E 主套件有 17 条失败、目录 20/20。逐条隔离后：15 条为 P8 行为已按规格变化但旧全量 spec 未同步（摘要项数/分组标题/状态 tabs/发货明细列宽/页脚/mock 字段/切货主确认/车号即时提示/列表量>200），2 条为既有 FL-05/FL-09；无新增产品缺陷。测试对齐 `358f772d`（仅 `tests/e2e/`，未删断言/未放宽阈值/未加 retries），重建候选 R2 后重做完整组级 L3；R1 证据冻结 `.local/evidence/p8-l3/`，数字按 P8G-4 只落 `.local`。 | `P8_ACCEPTANCE` §3.2/§4 R14；`E2E_FLAKE_LEDGER` P8 段；`.local/p8-test-ledger.md` §L3 |
| P8C-8 | **组级 L3 R2 @ `9755fe51` 未通过、夹具修正后 R3**：完整单测通过；E2E 主套件 1 条失败、目录 20/20。唯一失败 `p5-2-owner-statements:445`：全量累计 owner 超出 owner 目录首屏/虚拟列表，新建夹具不可见；属共享状态/测试数据量，非 P8 产品回归（单独运行通过）。夹具改用选择器自带搜索 `a550701c`（断言未放宽），按 T9 合同失败处理重建候选 R3 做完整组级 L3；R2 证据冻结 `.local/evidence/p8-l3-r2/`。 | `P8_ACCEPTANCE` §3.2/§4 R15；`E2E_FLAKE_LEDGER` P8 段；`.local/p8-test-ledger.md` §L3 |
| P8C-9 | **组级 L3 R3 @ `2ad4cf44` 未通过、T23 隔离修复与第 4 次 L3（用户批准）**：R3 单测 1023/1024；唯一失败 `p5-2-trip-date-correction`（期望 200 得 409）根因为月单生成 MySQL 全局命名锁 `p52:statement:*` 与并行 `p5-2-statements` 同月冲突；单独 3/3 通过，非 P8 产品回归。T23 `a157457c`（P8 分支 cherry-pick `e309be31`）改为唯一快照夹具、不占锁，原深比较断言保留。用户批准 B：重建候选 R4 执行第 4 次完整组级 L3（P8G 预算例外，登记原因）；R4 失败不再自动第 5 次。 | `P8_ACCEPTANCE` §3.2/§4 R16；`E2E_FLAKE_LEDGER` P8 段；`.local/p8-test-ledger.md` §L3 |

规则：①本条登记 P8 收口结论，不替代实现与验收；②候选基线 `master@d01b3505`，P6/P7 已在 master；③保持 **36 path / 14 hideInMenu / 20 侧栏 / 5 报表**、迁移 057、无页面路由/侧栏/权限点/写链变化；④L3 执行数字与证据不追记进 Git；⑤T9 只改在 scope 的 docs 与 `.local`，不改产品/测试/API/迁移；⑥不合并/不 push，push/预览需用户批准。

## 设计理念审计（组级门禁，生效，2026-12-09 用户确认）

用户确认：后续团队都必须做设计理念审计，**参考图是参考不是像素标准**。每个 P 组/发布单元在组级 L3 前对照对应参考图与实现页审计工作流、层级、密度与组件语言；只把破坏工作流/层级/扫读性的问题判为 principle gap 并阻断。详细执行清单见 `TEAM_TEST_GOVERNANCE` §18、`AGENTS.md`「设计理念审计（组级门禁）」；P8 先例见 `.local/p8-visual-audit.md`。本条只登记决策；**不改产品/测试/API/迁移，不合并/不 push**。

| # | 决定 | 落点 |
|---|---|---|
| DA-1 | **设计理念审计是组级门禁**：每个 P 组/发布单元（含 P8、P9、P10 及后续；P7 已合并页补审）在组级 L3 前必须完成；审计未关闭不得进 L3/合并。 | `AGENTS.md`「设计理念审计」；`TEAM_TEST_GOVERNANCE` §18 |
| DA-2 | **参考图非像素标准**：不要求逐像素/逐色值/逐间距一致；允许真实数据、业务规则、antd/ProComponents/响应式导致的合理偏差；**禁止**为“像参考图”引入新 UI 库/字体、随意改设计系统或像素级返工。 | §18.2/§18.7 |
| DA-3 | **三类判定**：`aligned` / `acceptable deviation` / `principle gap`；逐图/逐页矩阵，含参考图与实现图路径、组件/布局证据。 | §18.2/§18.4 |
| DA-4 | **审计维度**：工作清单扫读性、信息层级/主次操作、密度、工具栏/结果条/批量栏、预览/详情分工、表单分组/流程/吸底/唯一主操作/行内校验、详情渐进披露/危险动作、组件语言（antd/ProComponents/token）、1440/1280、空/错/加载/禁用/未知。 | §18.3 |
| DA-5 | **阻断与 residual**：只有 `principle gap` 阻断组级 L3/合并；必须修复，确因业务约束保留须用户明确批准并登记 residual；`acceptable deviation` 不阻断但必须写理由与影响；审计通过 ≠ L3 通过 ≠ 可合并。 | §18.2/§18.5 |
| DA-6 | **执行者与时点**：组末、L3 前；由非实现者的独立验证/评审成员执行；实现者不得自审自签；子批可增量核查，正式审计以组末累计页面为准。 | §18.1 |
| DA-7 | **证据与输出**：`.local/<组>-visual-audit.md` 审计报告、`.local/evidence/<组>-visual/` 1440/1280 + 关键态截图；报告不进 Git；仓库内验收文档只登记结论与指针；设计稿不作验收证据。 | §18.4 |
| DA-8 | **与 L0–L3 关系**：审计不替代 typecheck/build/单测/E2E、不改变覆盖；修复 principle gap 后落新 SHA 跑受影响验证并重审受影响页；组级 L3 后 UI 再改，按新 SHA 重做 L3 并重审。 | §18.5 |
| DA-9 | **过渡范围**：P7 已合并页面（工作台/看板）在 P9 组级 L3 或 Web 全页面验收前补审，不回滚 P7，gap 转后续 UI 清理/下一组；P8 由 T10 执行（B1/B2/H1/H2 未关闭前 T9 阻断）；P9/P10 及后续每个 P 组适用；纯文档/测试/无 UI 批可记 N/A。 | §18.6；`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER` |
| DA-10 | **禁止事项**：实现者自审自签、用测试断言替代视觉证据、用设计稿冒充实现、隐藏/裁剪不利截图、以 acceptable deviation 为名保留破坏工作流/层级/扫读性的问题、principle gap 未修复/未获用户批准就进 L3/合并。 | §18.7/§18.8 |

规则：①本条登记用户确认的设计审计门禁，不替代具体组的设计规格/验收；②基线现状为 P8 分支 T10 已执行、P7 已合并待补审；③审计只改文档与 `.local` 证据，不改产品/测试/API/迁移；④P9/P10 及后续组在各自组末执行；⑤审计报告与截图不进 Git，closeout docs 只入结论与指针；⑥T11 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/不 push。

## 库存组页面优化清单（P6，登记，2026-12-05）

P5-0…P5-3 完成并合并后**立即开始**库存组页面收口，不插其他功能批。顺序：

| # | 批次 | 页面 | 范围 |
|---|---|---|---|
| P6-1 | 库存三页 | `/stock`、`/stock/query`、`/stock/as-of` | 概览/查询/截止库存；旧 `/stock?...` 重定向查询；详情页后置、流水页不动。**2026-12-07 t1 requirements 通过；2026-12-08 实现/评审完成（产品 `dfb139fe` + T15 `99eee3a1` + T17 `d8984ce2` 测试修复）；L3 R1/R2/R3 均未通过（R3 用户批准第 3 次：单测 1010/1010、目录 20/20、主 472/474，2 failed = FL-05 复发 + FL-19，隔离 5/5 未复现）；3 次自动 L3 用尽、不可合并；口径见 P61-1…15** |
| P6-2 | 异常包台账 | `/exceptions` | 台账结构、7 列、关键词筛选、快照/审计、作废进“更多”。**2026-12-08 t1 requirements 通过；口径见 P62-1…14；实现未开始** |
| P6-3 | 循环盘点列表/日程 | `/cycle-counts` | 全仓日程（已到期/未到期/未安排）、8 列、状态 tabs、作废进“更多”。**2026-12-08 t1 requirements 通过；口径见 P63-1…12；实现未开始** |
| P6-4 | 循环盘点详情 | `/cycle-counts/:id` | 4 KPI、状态语义、零账面无差异修正、唯一主操作 |

规则：每页独立施工/验收，不三页一起赶；只改页面与必要一致性，不新增路由（库存三页的 `/stock/query`、`/stock/as-of` 除外）、权限点、业务对象；异常包零库存副作用、循环盘点只锁抽中格/两层分开/只写差异行不变。P6 完成后才做 Web 全页面串联验收。设计与施工卡见 `STOCK_GROUP_UI_OPTIMIZATION_PLAN.md`、`CYCLE_COUNT_EXCEPTION_REDESIGN.md`、`CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md`。

## 库存模块三页定稿（生效，2026-12-05）

老 `/stock` 一个页面里的三件事拆成三个独立路由、三个侧栏入口，不是 Tab、不是抽屉：

| # | 路由 | 页面 | 做什么 | 不做什么 |
|---|---|---|---|---|
| STK3-1 | `/stock` | 库存概览 | 4 个 KPI + 每仓一张卡片 + 最近 6 条变动 + 库存提示，回答“总共多少、每仓多少、主要是什么、哪里异常” | 不放完整明细表、不放 20 条流水、不放截止抽屉 |
| STK3-2 | `/stock/query` | 库存查询 | 老 `/stock` 的列表/筛选/导出/调整迁入；三快捷条件 + 仓库切换条 + 仓库×商品明细表 | 不做按商品/仓库分组表，不做截止 Tab |
| STK3-3 | `/stock/as-of` | 截止库存 | 老“截止日查询”抽屉独立成页；截止日/快捷日期 + KPI + 仓库汇总 + 库存结果/待确认入库/待确认出库 Tabs + 分页/导出；条件写 URL | 不写库存、不改当前库存/报表口径、不做关账 |

规则：

- 侧栏顺序：**库存概览 → 库存查询 → 截止库存 → 库存盘点 → 循环盘点 → 异常包台账**。
- 旧 `/stock?...` 带条件链接自动跳到 `/stock/query?...`；`/stock` 不再出现截止库存抽屉。
- 仓库库存、商品库存详情页**后置**，不混入三页；库存流水页保持只读，不改结构。
- 三页分别建施工卡、按顺序做，不三页一起开工；每页按 `STOCK_MODULE_TEAM_ALIGNMENT.md` 的“首屏必须有/必须做到/不要做/做到什么算完”验收。
- 本条只登记路由与范围，不改代码；实现前另批。

## P6-1 库存三页实施口径（生效，2026-12-07 t1 requirements 门禁通过；实现待 T2/T3；未改产品代码/迁移，未合并/push）

2026-12-07 按 master `0f24d78f`（P5-3 已合并、055/056 已应用本地预览）落地为可执行的 P6-1 规格 [STOCK_PAGE_SPEC.md](STOCK_PAGE_SPEC.md) §0。本条只登记实施口径与页面/接口边界；**T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push**。实现以规格为准，后续验证数字只增不删。

| # | 决定 | 落点 |
|---|---|---|
| P61-1 | **三独立路由/侧栏**：`/stock` 库存概览、`/stock/query` 库存查询、`/stock/as-of` 截止库存；侧栏库存组顺序 概览→查询→截止→库存盘点→循环盘点→异常包台账（4→6 项）。三页不是 Tab/抽屉，页内不互相嵌套。P6-1 后 **34 path / 12 hideInMenu / 20 侧栏 / 报表分析 5 项**；详情/隐藏路由留 P6-5。 | `STOCK_PAGE_SPEC` §0.1/§0.6；`PAGE_INVENTORY`；`WEB_UX_SPEC` §1/§1.1/§14.6 |
| P61-2 | **旧链接与下钻**：`/stock?...` 有查询串即用 `replace` 到 `/stock/query?...`，条件不丢；空串才显示概览；库龄报表 `rowDrilldown`、工作台/看板带条件“查看当前库存”改指查询页；流水“返回库存”接受概览/查询来源，无来源回退查询页。 | §0.1；`reports/drilldown`、`stock/movement-page`、`features/stock/page` |
| P61-3 | **概览**：4 KPI（总库存/待发/可发/库龄）+ 每仓卡片（吨/包/占比/商品数/货主数/待发/可发/库龄/Top2）+ 最近 6 条变动 + 库存提示（负库存/计划缺口/待确认入出）；单 overview 请求同快照；无完整明细/20 条流水/截止抽屉。停用仓仍显示；库龄不可验证显示「—」；空/错/加载分区块。仓库卡/仓库条先指向 `/stock/query?warehouseCodes=<编码>`，详情 P6-5。 | `STOCK_PAGE_SPEC` §0.2；`STOCK_MODULE_TEAM_ALIGNMENT` §3.1 |
| P61-4 | **新增 `GET /api/v1/web/stock/overview`（结论：新增）**：返回 totals（onHand/pending/available/productCount/warehouseCount/ownerCount/pendingDocumentCount）、aging、每仓汇总+Top2、最近 6 变动、alerts；`asOf/watermark` 同快照；无查询参数、严格校验；登录态只读；旧库不 500；无迁移。不复用 `/web/lists/stock` 原因：需同一快照下总 KPI+每仓汇总+Top+库龄+最近变动+提示，分页列表需多次请求或前端扫全表。 | §0.5.1 |
| P61-5 | **查询完整承接老列表**：`/stock/query` 保留老筛选/排序/分页/导出/调整/Peek/列设置/保存视图；三快捷条件=货主/仓库/商品（仓库/商品主数据联想，仓库存 `warehouseCodes`、商品存 `productCode`，旧 `warehouse/product` 文本参数兼容）；生效 chips + 仓库条 + 全筛选汇总 + 表底当前页合计；层视图 all/aggregate/bucket，全部层数量列标「合计」；1280 表内横滚、页面不横滚。P6-1 **不新增高级筛选**，不做详情入口。 | §0.3；`STOCK_MODULE_TEAM_ALIGNMENT` §3.2 |
| P61-6 | **list 契约只增兼容**：行增 `productModel`（model 优先、source_model 兜底）与 `lastMovementAt`（最近流水记录时间，无则 null）；响应增 `summary`（全筛选 onHand/pending/available/productCount）与 `warehouseFacets`（按当前 layer、除 `warehouse`/`warehouseCodes` 外其余筛选聚合，供仓库条）；分层 onHand 仍取 `subtotal`/`bucketSubtotal`；保留 `items/subtotal/bucketSubtotal/asOf/watermark/viewToken/rowTokens`、分页/排序/层/导出语义。当前页合计仍只加当前页服务端字段，不把全筛选 `summary` 当页合计。 | §0.5.2 |
| P61-7 | **查询导出/视图**：导出沿用 `kind=stock` 当前筛选/排序/层与 viewToken；至少含仓库名称、商品名称、规格、货主、库存/待发/可发（包/吨）、超 90 天吨数、不可归龄吨数、最近变动，保留现有仓库/商品编码列在末尾（UUID 仍显示「—」）；不含 UUID/内部键。件重桶不新增逐桶导出，导出仍按合并行并标「合计」。保存视图 `kind` 仍为 `stock`，不换 localStorage key，老视图可恢复。 | §0.3；`list-display`/`web-exports` |
| P61-8 | **截止库存独立页（P17-11/12 扩展关账快照、组合筛选与汇总视角；本行历史保留）**：`/stock/as-of` 独立 URL/刷新/分享；截止日/今天/上月末/本月末（未来禁用）+ 服务端 `STOCK_AS_OF_FUTURE` 422；KPI（截止库存/负库存行数/待确认入/待确认出）+ 仓库汇总 + 库存结果/待确认入库/待确认出库 Tabs + 服务端分页 50/100/200 + 导出；`date/warehouse/owner/product/tab/page/pageSize/sortBy/direction` 写 URL；待确认不计合计；出库列头「当前待发」；负数标签+错误色、不整行红底。 | `STOCK_PAGE_SPEC` §0.4；`STOCK_MODULE_TEAM_ALIGNMENT` §3.3 |
| P61-9 | **as-of 契约扩展（P17-4 修订默认导出为三工作表并保留 legacy 8 列；P17-13 增版本令牌；本行历史保留）**：查询增 `page/pageSize/sortBy/direction`；行增 `productModel`；响应增 `total/page/pageSize`、`totals.productCount`、`warehouseTotals`（仓库/包/吨/商品数/负库存行数）；`rows` 只含当前页，`totals/warehouseTotals` 始终全筛选；待确认每类最多 200、`total/truncated` 保留、不进入合计；导出同筛选、**全部筛选行**+合计（不得复用分页 rows）、文件名含截止日；未来日期 422 同口径。 | §0.5.3 |
| P61-10 | **不改库存/口径/权限/迁移**：不改库存键/桶键/库存聚合表结构（`stock_aggregate`；旧库兼容 `stock`）/`stock_buckets`/`stock_journal`/`StockBalance`/报表默认口径/待发/可发/库龄算法；不新增表/迁移/权限点/审计动作；所有读接口零写入；三页读操作前后库存/流水/审计指纹不变。 | §0.5.4/§0.8 |
| P61-11 | **验收**：P61-A1 路由/侧栏/计数；A2 旧链接/下钻/流水返回；A3 概览 4KPI/每仓卡/6 变动/提示；A4 概览与查询同快照一致；A5 查询完整承接 + 仓库条/汇总/层；A6 截止 URL/日期/422/KPI/汇总/Tabs/分页/导出/待确认/负数；A7 零副作用；A8 不做项；A9 1440/1280 + 空/错/加载 + 定向 E2E/API/OpenAPI 证据。 | `STOCK_PAGE_SPEC` §0.7；`P6_1_ACCEPTANCE`（T7） |
| P61-12 | **本批不做（其中「查询高级筛选」已被 P17-7 取代，历史保留）**：P6-2 异常包、P6-3 循环盘点列表、P6-4 循环盘点详情；仓库库存/商品库存详情页（P6-5）；库存流水结构/页面结构；库存写链/口径/权限对象；迁移；新 UI 库/字体；查询高级筛选（待发/零库存/负库存/计划缺口/库龄/数量范围/最近变动）；合并/push（由队长按用户批准）。**P17-7 起查询高级筛选纳入施工范围；其余不做项继续有效。** | §0.8；`STOCK_MODULE_TEAM_ALIGNMENT` §5；P17-7 |
| P61-13 | **实现/验收收口（2026-12-08，T7）**：最终稳定 SHA **`dfb139fe`**（含 T2 `424ca099`、T8 `4080af6d`、T3 `eaded9a9`、T9 `df7eafae`、T13 `12277789`、T11 `dfb139fe`）；三页/重定向/同快照/查询/as-of/层视图/34-20-5/1440-1280 已由 T4/T10/T12 定向验证与评审（均 pass），验收见 `P6_1_ACCEPTANCE.md`。**L3 R1 未通过**：完整单测 **tests 1010 / pass 1009 / fail 1（exit 1）**，唯一失败为 `apps/api/tests/report-interactions.test.ts:108` 仍断言旧 `/stock?...`（P61-2 已把报表库龄下钻改为 `/stock/query?...`），归类 **测试/过期断言**；完整 E2E 按纪律未运行。处置：T7 不改 `tests/`；须新 SHA 同步该断言后重做第 2 次常规 L3。**O1 导出列顺序**：T9 将仓库名称列置首后，T13 的 `web-exports/generate.ts` 同时接受旧 productName-first 与新 warehouseName-first；未知/重复/空列仍 422，未放宽为任意列；旧保存视图可恢复（以 `git show 12277789` 为准）。**O2**：as-of 三次聚合为后续性能观察（low）。**055/056 已应用本地预览**（schema 56/末条 056；预览服务仍 P5-3 树 `dd1ad146`，P6-1 未预览）；P6-1 无迁移；未合并/未 push。 | `P6_1_ACCEPTANCE` §3/§5；`E2E_FLAKE_LEDGER` R33；`.local/p6-1-test-ledger.md` |
| P61-14 | **L3 R2（2026-12-08，T16，第 2 次常规 L3）**：T15 `99eee3a1` 修复 R1 过期断言后，完整单测 **1010/1010 pass（exit 0，54.2 分钟）**；完整 E2E **目录套件 20/20 pass（exit 0，5.7 分钟）**、**主套件 470 passed + 4 failed / 474（flaky 0，exit 1，55.8 分钟）** → **L3 未通过**。4 条失败均为**测试侧**：① `p5-2-owner-statements.spec.ts:153` 路由计数 32 未随 P6-1 的 34 更新；② `stock-layers.spec.ts:197` 与 ④ `web-list-states.spec.ts:97` 仍断言旧通用空态文案（P6-1 已改「没有符合条件的库存」）；③ `web-exports.spec.ts:83` 期望 240 行被 `stock-three-pages` 的 P6-1 fixture 行（实得 246）污染，隔离复跑 **1/1 passed**（共享状态/数据隔离）。未发现产品回归；未使用 retries、未同 SHA 重跑；本批已用满 2 次常规 L3，**第 3 次须队长/用户批准**；修复须仅改 `tests/e2e/` 后落新 SHA。 | `P6_1_ACCEPTANCE` §3.2/§6；`E2E_FLAKE_LEDGER` R34；`.local/p6-1-test-ledger.md` §2.1 |
| P61-15 | **L3 R3（2026-12-08，T18，用户批准的第 3 次常规 L3，本批最后一次自动 L3）**：T17 `d8984ce2`（仅 `tests/e2e/` 4 文件）修复 R2 的 4 个测试侧问题后，完整单测 **1010/1010 pass（exit 0，54.6 分钟）**；完整 E2E **目录套件 20/20 pass（exit 0，5.7 分钟）**、**主套件 472 passed + 2 failed / 474（flaky 0，exit 1，56.0 分钟）** → **L3 未通过**。2 条失败均为**环境/测试时序 flaky**：① `inbound-list-toolbar.spec.ts:54` 焦点断言 = 既有 **FL-05 复发**；② `stock-as-of.spec.ts:71` `waitForResponse` 30s 超时 = 新增 **FL-19**。隔离均 **5/5 未复现**，按关闭标准不关闭；无产品回归证据。R2 的 4 条经 T17 修复后 R3 未复现。未使用 retries、未同 SHA 重跑；**3 次自动 L3 已用尽，失败不再自动第 4 次**；后续须用户决定「FL-05/FL-19 例外」或新修 + 用户批准第 4 次 L3；合并仍需用户明确批准。 | `P6_1_ACCEPTANCE` §3.3/§6；`E2E_FLAKE_LEDGER` R35/FL-05/FL-19；`.local/p6-1-test-ledger.md` §2.2 |

规则：①本条登记 P6-1 实施口径，不替代实现与验收；②P6-1 以 master `0f24d78f` 为基线，P5-3 已合并、055/056 已应用预览；③概览/查询同快照数字必须一致，截止为业务日期口径、允许不同并须页面说明；④实现中的字段/错误码微调回写本条与 `STOCK_PAGE_SPEC`；改业务口径须先改本条；⑤T1 只改文档，不写产品代码/测试/迁移、不合并/push；⑥详情页/隐藏路由归 P6-5，P6-1 不建、不链接；⑦L3 未通过期间不得合并；测试修复须落新 SHA 后重做完整 L3。

## P6-2 异常包台账实施口径（生效，2026-12-08 t1 requirements 门禁通过；实现未开始）

2026-12-08 按 master **`f7838307`**（P6-1 已合并）在干净工作区 `.local/p6-2-work`、分支 `codex/p6-2-exception-ledger` 落地 P6-2 可执行规格 [P3_0E_SPEC.md](P3_0E_SPEC.md) §15 与 [CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md](CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md) §7。本条只登记实施口径；**T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push**。实现以 §15 为准。

| # | 决定 | 落点 |
|---|---|---|
| P62-1 | **只做台账、计数不变**：`/exceptions` 页面重做，不写库存/流水、不拦出库、不扫码/绑包、无详情/导出/编辑/附件、无新权限点/新审计动作；**保持 34 path / 12 hideInMenu / 20 侧栏 / 5 报表**，不新增路由/侧栏/隐藏路由。 | `P3_0E_SPEC` §15.1；`PAGE_INVENTORY` 行 30/§3/§4；`WEB_UX_SPEC` §14.7 |
| P62-2 | **tabs + 三快捷 + 高级（P17-9 补充重置保留当前页签、独立日期范围；本行历史保留）**：全部/已登记/已作废写 URL `status`（不做计数）；日期范围（默认本月）/仓库/原因三快捷；高级抽屉放货主/商品关键词；生效 chips 可单个移除、清空恢复本月；筛选态隐藏「新增基础资料」。 | §15.4/§15.5；`CYCLE_COUNT_EXCEPTION_REDESIGN` §10 |
| P62-3 | **7 列 + 次行 + 行展开**：日期、单号、商品与来源、包数、原因、状态、操作；第二行仓库/货主/批号/等级；1440/1280 无页面横滚；行展开显示备注/登记人时间/作废信息；不新增详情路由/接口。 | §15.5 |
| P62-4 | **规格快照落迁移 057**：`exception_packages.product_model_snapshot VARCHAR(200) NULL`；up 加列 + 按 `master_products.model` 回填历史行（best-effort，非登记时值）；down 只删列；`migrate.ts` 注册 + `p62Ready` 守卫（未应用 057 → 409），**不并入 `p3_0eReady`**。 | §15.2；`CYCLE_COUNT_EXCEPTION_REDESIGN` §10.2 |
| P62-5 | **行契约改快照字段**：`productNameSnapshot`/`productModelSnapshot` + `productCode`；移除当前主数据 `productName`/`productModel`；列表不再 JOIN `master_products` 取名称/规格；登记时同时写名称/规格快照。 | §15.3；`packages/contracts/src/exception-packages.ts` |
| P62-6 | **`productKeyword`**：trim ≤80；匹配快照名/编码/规格快照；转义 `\`、`%`、`_` 后包 `%…%`，SQL 显式 `ESCAPE '\\'`；不匹配当前主数据新名。 | §15.4 |
| P62-7 | **作废审计 before 完整原行**：单号/日期/货主/仓库/名称与规格快照/批号/等级/包数/原因/备注/状态/登记人时间；after = 原行 + 作废原因/人/时间；create after 补规格快照与备注；`audit-registry` 字段同步。 | §15.6；`packages/contracts/src/audit-registry.ts` |
| P62-8 | **作废交互**：仅 admin「更多 ▾」→ 480–520 抽屉（记录摘要 + 原因必填 + 不可恢复/库存不变说明）；operator 无入口且 API 403；重复作废 409 中文；不新增权限点。 | §15.5/§15.7 |
| P62-9 | **登记抽屉**：720px 两列；异常对象/异常信息分组；原因不预选、`other` 备注必填、日期默认今天禁未来、包数 >0；草稿/提交锁/失败保留；成功刷新列表与合计。 | §15.5 |
| P62-10 | **有效包数汇总**：`summary.packages` = 当前全部筛选（含 status）下未作废行包数之和；`voided` tab 为 0；`total` = 可见行数；**本批不做 status tabs 计数**（不加 `activeCount/voidedCount`）。 | §15.4 |
| P62-11 | **权限/错误/幂等**：列表/登记登录态，作废 admin；404/422/409 `SCHEMA_NOT_MIGRATED` 中文；登记/作废继续 `Idempotency-Key`；同键同正文重放，异正文 409。 | §15.7 |
| P62-12 | **验收**：P62-A1…A14（路由/计数、tabs、筛选/chips、7 列/1440-1280、行展开、快照、关键词、审计 before、登记/作废抽屉、权限/409、汇总、空错加载、零库存指纹、057 演练/旧库 409）。 | §15.8；`P6_2_ACCEPTANCE`（T7 产出） |
| P62-13 | **不做项**：P6-3/P6-4 循环盘点、详情路由、导出、编辑、附件、批量、扫码/绑包、库存/出库拦截、新权限点、status tabs 计数、货主/仓库名称快照列、新 UI 库/字体、合并/push。 | §15.9 |
| P62-14 | **测试同步**：`tests/e2e/exceptions-ledger.spec.ts`（P6-2 由 `exception-packages.spec.ts` 重命名）旧断言（行内「作废」、旧合计文案、旧列顺序）随实现更新；新增 057 旧库 409、快照不跟变、审计 before、关键词转义断言；`impact-map` 覆盖本 spec。 | §15.8；`CYCLE_COUNT_EXCEPTION_REDESIGN` §10.3 |

规则：①本条登记 P6-2 实施口径，不替代实现与验收；②P6-2 以 master `f7838307` 为基线，P6-1 已合并、055/056 已应用预览；③业务不变量不变：异常包零库存副作用、不拦出库、不扫码/绑包、台账行只增不改；④实现中的字段/错误码/迁移微调回写本条与 `P3_0E_SPEC` §15；改业务口径须先改本条；⑤T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push；⑥P6-3/P6-4 不在本批；⑦L3 未通过期间不得合并；测试/产品修复须落新 SHA 后重做完整 L3。

## P6-3 循环盘点列表/日程实施口径（生效，2026-12-08 t1 requirements 门禁通过；实现未开始）

2026-12-08 按 master **`6ade3a90`**（P6-2 已合并、057 已应用本地预览）在干净工作区 `.local/p6-3-work`、分支 `codex/p6-3-cycle-list` 落地 P6-3 可执行规格 [P3_0E_SPEC.md](P3_0E_SPEC.md) §16 与 [CYCLE_COUNT_EXCEPTION_REDESIGN.md](CYCLE_COUNT_EXCEPTION_REDESIGN.md) §11。本条只登记实施口径；**T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push**。实现以 §16 为准。

| # | 决定 | 落点 |
|---|---|---|
| P63-1 | **只做列表/日程、计数不变**：重做 `/cycle-counts` 列表与顶部日程，以及列表页「新建循环盘点」抽屉；`/cycle-counts/:id` 详情/读数不改（P6-4）。**保持 34 path / 12 hideInMenu / 20 侧栏 / 5 报表**，不新增路由/侧栏/隐藏路由。 | `P3_0E_SPEC` §16.1；`PAGE_INVENTORY` 行 28/§3/§4；`WEB_UX_SPEC` §14.8 |
| P63-2 | **日程列全部启用仓库三态**：`GET /cycle-counts/due` 的**全部 items**，不按 `overdue` 过滤、不逐仓 Alert；`nextDueOn=null`=未安排、`overdue`=已到期、其余=未到期；未安排=从未完成过循环盘点；只在本页提示，不进工作台待办。 | §16.2；`CYCLE_COUNT_EXCEPTION_REDESIGN` §11.2 |
| P63-3 | **日程 6 列 + 操作**：仓库/最近盘点/周期/下次到期/状态/操作；空值 `—`；行「新建」预填仓库；多仓卡片内滚动约 6 行，不新增「查看全部仓库」路由；日程独立空/错/加载。 | §16.2 |
| P63-4 | **列表默认 8 列**：单号/仓库/范围/盘点日期/实盘进度（含锁定格）/差异/状态/操作；范围第二行层/周期；创建人/时间默认隐藏、列设置可开启；锁定格不单独占列；不整行染色。 | §16.3；`CYCLE_COUNT_EXCEPTION_REDESIGN` §4.1 |
| P63-5 | **tabs 写 URL**：全部/进行中/已完成/已作废；全部删除 `status`；切 tab 保留筛选与 pageSize、页码回 1；**不做 tabs 计数**。 | §16.4 |
| P63-6 | **快捷 3 项 + 高级 + chips**：仓库/盘点层/周期为快捷；日期范围/单号关键词进 420–480 高级抽屉；生效 chips 可单个移除、清空保留 tab/pageSize；**不设默认日期范围**；URL 白名单，非法值回退默认。 | §16.4；`WEB_UX_SPEC` §6.1/§6.2 |
| P63-7 | **作废进「更多 ▾」**：仅进行中显示；480–520 抽屉 + 原因必填 + 不可恢复/库存不变说明；终态无入口；不做行内红字；admin/operator 同权（沿用现有权限，不新增权限点）。 | §16.5；`P3_0E_SPEC` §6.7 |
| P63-8 | **新建抽屉 720px 四段分组**：盘点对象/盘点规则/范围明细/日期；仓库/层/周期/范围/日期校验与前缀提示沿用 §4.2；仓库冲突显示**仓库名称**不显示编码并禁用提交，服务端 409 中文兜底；草稿/提交锁/失败保留；成功进现有详情；无建单前预检。 | §16.6；`CYCLE_COUNT_EXCEPTION_REDESIGN` §4.2 |
| P63-9 | **空/错/加载/权限/1440-1280**：日程与列表分区互不阻塞；列表刷新保留旧数据；空态分「无条件/筛选态」；admin/operator 同权；页面无横滚、8 列完整；不引入新 UI 库/字体。 | §16.7 |
| P63-10 | **不改 API/契约/迁移/库存锁/权限**：使用现有列表、due、创建、作废接口；列表读零写入；创建只锁格、作废只释放格；仓库「已停用」标签只用现有主数据只读接口，判定失败不猜测。 | §16.1/§16.9 |
| P63-11 | **验收**：P63-A1…A14（路由/计数、日程三态/6 列、8 列/1440-1280、tabs/URL、快捷/高级/chips、更多作废、抽屉/冲突、空错加载、权限/409、零副作用、测试同步）。 | §16.8；实现后由 T3/T4 评审、T5 收口 |
| P63-12 | **不做项**：P6-4 详情/读数、详情版面/状态语义、导出、盲盘、发现行、只看差异/未盘、跨层一张单、整仓锁、工作台待办、tabs 计数、保存视图、新权限/审计/迁移、新 UI 库/字体、合并/push。 | §16.9 |

规则：①本条登记 P6-3 实施口径，不替代实现与验收；②P6-3 以 master `6ade3a90` 为基线，P6-2 已合并、057 已应用预览；③业务不变量不变：只锁抽中格/桶键、两层分开、只写差异行；④实现中的字段/文案微调回写本条与 `P3_0E_SPEC` §16；改业务口径须先改本条；⑤T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push；⑥P6-4 不在本批；⑦L3 未通过期间不得合并。

## P6-4 循环盘点详情/读数 + P6-5 仓库/商品库存详情（合并发布单元）实施口径（生效，2026-12-08 t1 requirements 门禁通过；实现未开始）

2026-12-08 按 master **`e1fa431c`**（P6-1/P6-2/P6-3 已合并；预览 P6-3 head `3f37beee`）在干净工作区 `.local/p6-4-5-work`、分支 `codex/p6-4-5-stock-details` 落地 P6-4+P6-5 合并发布单元规格：[P3_0E_SPEC.md](P3_0E_SPEC.md) §17、[STOCK_MODULE_REDESIGN_PROPOSAL.md](STOCK_MODULE_REDESIGN_PROPOSAL.md) §18、[CYCLE_COUNT_EXCEPTION_REDESIGN.md](CYCLE_COUNT_EXCEPTION_REDESIGN.md) §12/§13、[PAGE_INVENTORY.md](PAGE_INVENTORY.md)、[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §14.9/§14.10、[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §15。本条只登记实施口径；**T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push**。实现以 §17/§18 为准。

### P6-4 决策

| # | 决定 | 落点 |
|---|---|---|
| P64-1 | **只做详情/读数、计数不变**：只重做已有隐藏 `/cycle-counts/:id` 详情与聚合层/件重桶层读数抽屉；列表/日程（P6-3）冻结不改。P6-4 不新增路由/侧栏，单独保持 **34 path / 12 hideInMenu / 20 侧栏 / 5 报表**。 | `P3_0E_SPEC` §17.1；`PAGE_INVENTORY` 行 29/§3/§4；`WEB_UX_SPEC` §14.9 |
| P64-2 | **详情 4 KPI + 状态信息条 + 紧凑概览**：实盘进度/差异行数/差异合计/锁定格数；进行中/已完成/已作废各一条信息条；概览 2–3 列，终态显示完成时间/回写原因；页头左侧返回+面包屑，不在右上放返回按钮。 | §17.2 |
| P64-3 | **明细状态唯一口径**：`actual=null` 未盘、`actual=snapshot` 已盘、其余有差异；**零账面是附加标签不是状态**，零账面实盘 >0 显示「有差异（盘盈）」。 | §17.3；`CYCLE_COUNT_EXCEPTION_REDESIGN` §12.2 |
| P64-4 | **列收敛**：聚合层 9 列、桶层 11 列，状态/操作固定可见；1280 聚合层完整、桶层可表内横滚；操作仅进行中「录入/修改」，终态 `—`。 | §17.3 |
| P64-5 | **唯一主操作与危险层级**：进行中底部条 `更多 ▾（作废）` + primary「核对差异并回写」；危险不与 primary 并排；终态无底部条、只读。 | §17.4 |
| P64-6 | **读数刷新按完整行身份**：新增只读 `GET /cycle-counts/:id/lines/by-key`（聚合 2 键、桶 5 键）；刷新不再使用 keyword+pageSize 后前端查找；只读、不 `FOR UPDATE`。 | §17.5/§17.7；`router.ts`/`read-model.ts`/`openapi.ts` |
| P64-7 | **读数规则不变**：聚合吨折算 100g 可覆盖、0 必须明确填；桶层 0 允许、空=未盘；保存只改读数不改库存；保存锁/幂等/409 `STALE_READING` 沿用。 | §17.5 |
| P64-8 | **不改回写/作废/锁/权限/迁移**：只写差异、零差异不写流水、桶层只改实桶与桶流水；作废只释放 cell、保留快照/读数；无迁移（下一号 058 不动）、无新权限点/审计动作。 | §17.1/§17.6/§17.9 |
| P64-9 | **空/错/加载/权限/1440-1280**：404 结果态 + 返回；旧库 409 迁移提示；分区骨架/错误重试；admin/operator 同权；页面无横滚；不引入新 UI 库/字体。 | §17.6 |
| P64-10 | **验收（P17-8 取代其中「不做只看差异/未盘」的延期；本行历史保留）**：P64-A1…A14；实现后由独立验证/评审通过，再进入 P6 组级 L3（P6G-*）。 | §17.8 |

### P6-5 决策

| # | 决定 | 落点 |
|---|---|---|
| P65-1 | **两隐藏路由、不新增侧栏**：新增 `/stock/warehouses/:code`、`/stock/products/:code`，均 `hideInMenu`；库存组仍 6 项/侧栏 20 项；P6-5 后 **36 path / 14 hideInMenu / 20 侧栏 / 5 报表**（与 P6-4 合并发布单元最终数字一致）。 | `STOCK_MODULE_REDESIGN_PROPOSAL` §18.1；`PAGE_INVENTORY` 行 35/36/§3；`WEB_UX_SPEC` §14.10 |
| P65-2 | **入口/互链/返回来源**：概览仓库卡、查询仓库条/商品行、详情互链进入；流水 `returnTo` 白名单扩到两详情；无来源回 `/stock/query`；不新增侧栏入口。 | §18.2 |
| P65-3 | **仓库详情**：页头+描述+导出本仓/刷新；4 KPI（总库存/商品货主/待发/可发）；7 列商品表+当前页合计；库龄五档+不可归龄；最近 6 变动；admin「更多→调整库存/更新粗位置」；无 primary。 | §18.3；`STOCK_MODULE_REDESIGN_PROPOSAL` §8 |
| P65-4 | **商品详情**：页头+KPI（总库存/待发/可发/库龄>90天）；仓库分布 7 列；件重桶明细仅实桶、无桶一句说明；待发明细只计 open/partially_shipped；最近 6 流水；admin「更多→调整库存/调整件数」；无 primary。 | §18.4；`STOCK_MODULE_REDESIGN_PROPOSAL` §9 |
| P65-5 | **件重桶/待发上限**：buckets/pendingOutbound 最多 200 条 + `truncated` 明示；不静默截断；不显示 batchId/UUID；影子桶不计。 | §18.4/§18.5 |
| P65-6 | **只读 API**：新增 `GET /api/v1/web/stock/warehouses/:code`、`GET /api/v1/web/stock/products/:code`；同一快照 `asOf`/`watermark`；服务端合计、前端不重算；404 `WAREHOUSE_NOT_FOUND`/`PRODUCT_NOT_FOUND`。 | §18.5 |
| P65-7 | **调整入口复用现有写链**：admin 行内「更多」打开现有 `POST /stock/adjustments`/`POST /stock/bucket-adjustments` 抽屉；operator 无入口；不新增写接口/事务/锁语义/权限点。 | §18.3/§18.4/§18.6 |
| P65-8 | **不改库存/口径/权限/迁移**：不改库存键/桶键/`stock_aggregate`/`stock_buckets`/`stock_journal`/`StockBalance`/报表默认口径/待发/可发/库龄算法；读操作零写入；无迁移（下一号 058 不动）。 | §18.1/§18.5/§18.7 |
| P65-9 | **空/错/加载/1440-1280**：404 结果态 + 返回；无库存空态；读取失败保留页头 + 重试；分区骨架；页面无横滚；不引入新 UI 库/字体。 | §18.4 |
| P65-10 | **验收**：P65-A1…A14；实现后由独立验证/评审通过，再进入 P6 组级 L3（P6G-*）。 | §18.6 |

### P6 组级 L3 与合并候选冻结

| # | 决定 | 落点 |
|---|---|---|
| P6G-1 | **P6 是一个合并发布单元**：P6-1…P6-5 累计代码不按子批各自合并 master；子批只做冒烟+定向验证。 | [AGENTS.md](AGENTS.md)「P6 组级 L3 与合并候选冻结」；`TEAM_TEST_GOVERNANCE` §15.1 |
| P6G-2 | **子批禁跑全量**：P6 各子批只跑 `check:preflight` + `build` + 定向 API/单测 + 受影响 E2E + 评审；不得跑完整 `npm run test`/完整 `npm run test:e2e`。 | `TEAM_TEST_GOVERNANCE` §15.1 |
| P6G-3 | **组末一次完整组级 L3**：所有子批完成后，在包含 P6-1～P6-5 累计代码的 P6 合并候选 SHA 上跑一次完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库）；任一失败即未通过。 | `TEAM_TEST_GOVERNANCE` §15.2 |
| P6G-4 | **closeout 文档入候选**：验收/测试台账/计划/产品状态/计数/决策回写必须在候选 SHA 内；**L3 通过后不得追加任何提交（含 docs）**；必须改则新 SHA 重做完整 L3。 | §15.2；`AGENTS.md` P6 组级第 3 条 |
| P6G-5 | **失败先冻结/分类/隔离**：trace/截图/JSON/API 日志入 `.local/evidence/<轮次>/`；分类产品/测试/环境/共享状态；单 spec→单用例→`--repeat-each=5` 并记录通过数。 | §15.3；`AGENTS.md`「L3 失败诊断与重跑纪律」 |
| P6G-6 | **repeat5 不覆盖首次失败**：隔离/重复通过不等于组级 L3 通过；不得据此关闭 FL 或改记通过。 | §15.3 |
| P6G-7 | **修复后新 SHA 完整 L3**：产品/测试/环境修复落新提交，新 SHA 重做完整组级 L3；不得只重跑失败 spec/影响面；同 SHA 同条件只允许一次常规组级 L3。 | §15.3；`AGENTS.md` P6 组级第 5 条 |
| P6G-8 | **主/目录分别记录**：主套件与目录套件分别执行/记录/判定；任一失败即组级 L3 未通过，不得只报合计。 | §15.2/§15.3 |
| P6G-9 | **三个结论分离**：组级 L3 是否通过、FL 是否关闭、是否可合并不互相替代；组级 L3 通过 ≠ FL 关闭 ≠ 可合并。 | §15.2；`AGENTS.md` P6 组级第 6 条 |
| P6G-10 | **合并仍需用户批准**：队长只汇总三个结论与证据，不自行 merge/push，不私自合并任一 P6 子批。 | §15.2；`AGENTS.md` P6 组级第 7 条 |

规则：①本条登记 P6-4+P6-5 合并发布单元实施口径，不替代实现与验收；②基线 master `e1fa431c`，P6-1/P6-2/P6-3 已合并、预览 head `3f37beee`；③P6-4 只改已有详情/读数，P6-5 只新增两条隐藏详情；最终计数 36 path/14 hideInMenu/20 侧栏/5 报表；④无迁移（下一号 058 不动）、无库存写链/锁语义/权限扩展；⑤实现中的字段/文案/接口微调回写本条与 `P3_0E_SPEC` §17/`STOCK_MODULE_REDESIGN_PROPOSAL` §18；改业务口径须先改本条；⑥T1 只改文档，不写产品代码/测试/迁移、不应用数据库、不合并/push；⑦P6 组级 L3 规则以 P6G-1…P6G-10 为准，失败不得带病合并。

## 现场装车明细由 Web 采用并确认本次发货（生效，2026-12-04）

用户希望预计包数与实装包数同时可见。原单按吨下达时，页面可同时展示按吨的发货进度与相对预计包数的装车差额。例见[出库事实 §5](OUTBOUND_FACT_SPEC.md)。此项为显示需求，待实现。

用户补充，创建出库计划时可以按库存平均每包重量双向换算。输入原单包数可估算吨数，输入原单吨数可估算包数。计划页面应同时保留原单给出的数量和换算值的来源。业务口径已确认，功能待实现。估算值是否可由经办人采用为正式计划量待确认。

加成提货委托书可以只给吨数，如「半光 S611 6.67×102」5 吨。计划按原单保留包数、吨数或两者，只对给出的计划量计算短装、超发和待发。现场根据车辆的实际装载情况决定是否加减，Web 依实发包数和吨数确认。短装后仍可分次提取，明确取消余量时可短关。详见[出库事实 §3](OUTBOUND_FACT_SPEC.md)。

加成装车时，若按实物标签的品名、型号、批号和等级查不到对应件重，仓管员先把这包放到一边，继续处理其他货。本趟只登记实际装走的包，差异原因留待事后核对。

用户确认，中新扫码和加成选件重均属于出库单的辅助作业。仓管员在 PDA 或微信小程序登记一次。Web 经办人可以直接采用本趟有效明细，也可按实际装车情况调整或手填。经办人点击「确认本次发货」，系统才按本趟最终实发记账。原“必须在 Web 再逐行／逐桶手填”的限制**已废弃，由本决定取代**。加成计划按品名、型号、包数开单，同趟允许混批号和等级，现场逐包按标签选实际件重。业务规格已确认，实现及四端验收待办。见 [出库事实 §3](OUTBOUND_FACT_SPEC.md)。

同一货主、同一品名和型号的货允许在同一张发货单、同一趟车上混合装货。现场可以给有条码的包扫码，给另一部分包选具体件重。Web 汇总本趟实装，保留两部分的明细，按各自的库存计量方式确认，每包只计一次。验收例见[出库事实 §3](OUTBOUND_FACT_SPEC.md)。

## P3-0e 异常包台账 / 粗位置与包装特征 / 循环盘点（生效，2026-12-04 t1 规格口径；实现待 t2/t3；**049 归本批**）

2026-12-04 按 `PRODUCT_MASTER` §6.2 已确认的产品意图（异常包只记数量、粗位置只记区域+包装特征、循环盘点按周期抽盘不锁全仓）落地为字段级规格 [P3_0E_SPEC.md](P3_0E_SPEC.md)。本条只登记规格口径与迁移判断；**不写代码、不建表、不写样本库/预览库、不合并 master**。决定如下：

| # | 决定 | 落点 |
|---|---|---|
| P3E-1 | **异常包台账是纯记录，不是库存动作**：新表 `exception_packages`；只记包数（>0 整数）/原因（破损/受潮/污染/其他）/日期/货主/仓/商品/批次/等级/备注；**不扫码、不绑包/条码/托盘、不拦出库、不写 `stock`/`stock_journal`/`inventory_operations`**；不参与可用量、待发、库龄、报表、盘点差异。只增不改，错误走「作废 + 重新登记」，作废不删除；**列表合计包数只计未作废（有效）行，`total` 仍按筛选**。 | `P3_0E_SPEC.md` §4；`DECISION_LOG` P3E-10 |
| P3E-2 | **粗位置/包装特征落在库存行，不入库单**：`stock`（聚合 live 行）与 `stock_buckets`（实桶行）各加 `rough_area`/`packaging_trait`/`rough_location_updated_at`；选填、可后补、可清空；自由文本（≤64，不校验档案）；**不进库存键、不参与数量/金额/负库存/盘点差异/报表，不写流水**；**不建库位/垛位档案、不做移库/移垛/容量/分配**；库存页聚合层/件重桶层维护，全部层视图不展示。入库行不加字段（理由见规格 §5.1）。044 的 `last_location_code`/`last_stack_code`/`last_inbound_at` 保持「历史预留、未启用」，不复用不删除。 | `P3_0E_SPEC.md` §5；`STOCK_PAGE_SPEC` P3-0e 段 |
| P3E-3 | **循环盘点是独立单据，不锁全仓**：新表 `cycle_counts`/`cycle_count_snapshots`/`cycle_count_readings`/`cycle_count_bucket_snapshots`/`cycle_count_bucket_readings`/`cycle_count_cells`；只在创建时对**抽中的库存格**写持久化暂停行（聚合层按仓+货主+商品；件重桶层按完整桶键），**不写 `stocktake_windows`、不产生整仓暂停**；同仓同时最多 1 张进行中循环盘点（两层串行）；与全仓盘点双向互斥。暂停只拦本层被抽中格的数量变动；同仓其他 cell/桶键、其他仓库、另一层写入、日期更正不受影响。 | `P3_0E_SPEC.md` §6.1/§6.5/§7 |
| P3E-4 | **抽盘范围与周期**：一张单只盘一层（`inventory_layer=aggregate\|bucket`）；范围 `area` 按区域（必须已填粗位置；聚合层筛 `stock.rough_area`、桶层筛 `stock_buckets.rough_area`）/`products` 指定商品（≤200；聚合层允许零账面行，桶层只含 `pieces>0` 实桶）/`sample` 随机比例（1–100%；聚合层按 `CRC32(单号+货主+商品)`、桶层按完整桶键复算取行）；行集 ≤2,000；周期 `weekly/monthly/quarterly` 只作节奏与到期提示（完成时写 `next_due_on`，只在列表提示，不阻止同周期多次抽盘，不进入工作台待办）。 | `P3_0E_SPEC.md` §6.2/§6.3 |
| P3E-5 | **差异回写口径**：差异 = 实盘 − 快照；回写前当前库存（聚合包/吨或桶件数）必须等于快照（cell 已暂停，漂移即 409 零写入）；只写差异行，零差异不写流水；聚合层只写 `stock` + 聚合流水（零账面行盘盈可插入库存行），**件重桶层只改 `stock_buckets.pieces` + 桶流水（聚合列/前后值全 0）**；复用 `inventory_operations.operation_type='stocktake.post'`（中文「盘点回写」），归属日=操作上海日，受关账守卫；**不新增 operation_type、不改 `stock_journal` 列与报表类型映射**；流水 `reason` 由服务端写「循环盘点 `<单号>`：<用户原因>」。 | `P3_0E_SPEC.md` §6.6 |
| P3E-6 | **与全仓盘点关系**：全仓盘点继续「整仓锁 + 同仓串行」不变（`MULTI_OWNER_SPEC` §13.3 / Q9 只适用于全仓盘点，不推翻）；循环盘点按行显式带货主、cell 级暂停，不使用整仓窗口，也不适用 G1「一商品一货主」推断。两类盘点同仓互斥，禁止同时进行。 | `P3_0E_SPEC.md` §6.1；`STOCKTAKE_SPEC` §18 |
| P3E-7 | **迁移判断：需要 049**，归本批；`050` 及以后未启用。049 新增 5 张表 + `stock`/`stock_buckets` 各 3 列与区域索引；不修改 044–048、`stocktake_*` 与 `stocktake_windows`；`migrate.ts` 注册并加 `guardedTables`，down 在任一新表非空或粗位置列有值时拒绝回退；`schema-support` 增 `p3_0eReady`。P2-6 的 048 已合并/已应用预览，本批不动。 | `P3_0E_SPEC.md` §3；`IMPLEMENTATION_PLAN` P3-0e 行 |
| P3E-8 | **旧库 fail closed**：未应用 049 时异常包/粗位置/循环盘点接口 409 `SCHEMA_NOT_MIGRATED`，循环盘点 cell 守卫 no-op；日常入/出库/调整/撤销/更正/盘点/桶层/报表行为与错误码不变，不 500。 | `P3_0E_SPEC.md` §3.4/§7 |
| P3E-9 | **权限与审计**：异常包登记=admin/operator、作废=**admin only**；循环盘点建单/读数/回写/作废=登录用户（与现有盘点一致）；粗位置更新=admin/operator。审计动作 `exception_package.create/void`、`stock.rough_location.update`、`cycle_count.create/reading/post/void`，同事务、中文、列表不出现 UUID/库值。 | `P3_0E_SPEC.md` §9 |
| P3E-10 | **本批不做（其中「只看差异/只看未盘」已被 P17-8 取代，其余继续有效）**：循环盘点盲盘/揭示/发现行/导出/「只看差异/只看未盘」/工作台待办/建单前只读预检接口、异常包导出/附件/关联单据/重量/条码绑定、入库行粗位置、库存页按区域筛选、库位/垛位档案与移库/容量、多租户/RBAC、P3-1/P3-2/P5-1、历史单据迁移。**桶层循环盘点不在此列**（见 P3E-13）。 | `P3_0E_SPEC.md` §2.2 |
| P3E-11 | **验收边界**：t1 只交规格与 049 判断；049 需 up/down 演练与回退守卫；异常包/粗位置以「库存/流水指纹不变」证明零副作用；循环盘点以「同仓其他 cell 可写、被锁 cell 409、其他仓可写、桶层可写」证明不锁全仓；L3 由 t5 执行。**不得把代码完成写成实体设备/生产验收**。 | `P3_0E_SPEC.md` §11；`./archive/acceptance/P3_0E_ACCEPTANCE.md`（t5） |
| P3E-12 | **待确认项（实现前不得擅自扩大）**：①若现场要求「入库即填粗位置」，另立批次改入库单/确认事务，不得在本批夹带；②桶层循环盘点与分层抽盘另立批次；③异常包是否需要在工作台/消息提醒，另行确认。 | `P3_0E_SPEC.md` §2.2/§12 |
| P3E-13 | **范围变更（2026-12-04 用户确认，t2 实现口径）**：循环盘点**必须支持件重桶层**，不再延期——`cycle_counts.inventory_layer=aggregate\|bucket` 一张单只盘一层；桶层按完整桶键（货主+商品+可选批次+可选等级+具体件重克）快照/读数/暂停/回写；回写只改 `stock_buckets.pieces` 与桶流水，聚合层零变化；049 增 `cycle_count_bucket_snapshots`/`cycle_count_bucket_readings` 并把 `cycle_count_cells` 扩到层+完整桶键。本行**取代** P3E-12 ②「桶层循环盘点另立批次」，P3E-3/4/5/10 按本行口径执行；聚合层循环盘点、异常包、粗位置范围不变。 | `P3_0E_SPEC.md` 顶部范围变更/§3.3/§6；t2 实现与单测 |
| P3E-14 | **Web 入口（t3，2026-12-04）**：新增两个侧栏入口 `/exceptions`「异常包台账」与 `/cycle-counts`「循环盘点」（排「库存盘点」之后，库存组 15→17 项）；`/cycle-counts/:id` 为隐藏详情路由，建单在列表抽屉，不新增 `new` 页。库存页聚合层/件重桶层视图各加「区域」「包装特征」两列与「更新粗位置」抽屉；全部层合并视图不加列，只在展开分层明细显示并维护各层值。侧栏 17 项在 1280×800 由 `.ant-layout-sider-children` 内部滚动，不与环境标识重叠（`sidebar-ia.spec.ts` 同步）。页面不提供导出/附件/盲盘/只看差异/工作台待办；异常包只登记数量、不扫码、不绑包、不拦出库。 | `P3_0E_SPEC.md` §10；`WEB_UX_SPEC` §1/§1.1；`apps/web/config/routes.ts`；`apps/web/src/components/sidebar-menu/index.tsx` |
| P3E-15 | **t6 修 t4 F1–F7（2026-12-04，实现口径修正，不扩范围）**：F1 循环盘点四个读接口补 `p3_0eReady`（旧库 409 不 500）；F2 聚合回写补 `assertNoShadowSwitch` backstop（影子期 409 零写入）；F3 粗位置审计补层/批号/等级/具体件重/区域/包装特征/更新时间、bucket `target_id` 追加桶键摘要，`cycle_count.create` 审计补层/抽盘区域/比例/锁定格数；F4 预览补商品失效/当前月关账阻断（post 仍 409 零写入兜底）；F5 建单前只读预检**不做**（删 §10.3 预检句、§2.2 登记延期，不扩 API）；F6 单号统一 10 位十六进制、错误码 `CYCLE_COUNT_CELL_LOCK_LOST`/`CHANGE_MISMATCH`/`PRODUCT_INVALID`/`PERIOD_CLOSED` 登记；F7 异常包合计只含未作废（有效）行并同步 E2E。本行只登记修正，不改变 P3E-1…13 的业务口径。 | `P3_0E_SPEC.md` §4.4/§6.6/§6.8/§10.3/§11；t6 提交与单测 |
| P3E-16 | **t5 收口（2026-12-04，分支收口，不合并 master）**：t7 复审 pass 后在 `2c1efe13` 补 049 迁移 down 链（036–048 十组旧测试少一步）并修 039 stock 列快照；L3 首轮 `2c1efe13` 单测 **921/921**、主 E2E **435/436**（唯一失败为 `cycle-count.spec.ts` 单号 strict-mode 选择器命中页头+审计对象链接，测试问题）、目录 20/20，**不宣称 L3 通过**；测试选择器修复落 `f49464a3`，新 SHA 重做 L3：单测 **921/921**、主 **435/436**（唯一失败 FL-09 outbound 长任务 52ms，既有环境 flaky、L-6 例外；隔离 repeat5 **9/10**）、目录 **20/20**；**按纪律不宣称 L3 全绿、不重跑同 SHA，FL-09 保持 OPEN、例外≠关闭**。验收 `./archive/acceptance/P3_0E_ACCEPTANCE.md`；049 未应用预览/样本库；合并需用户明确批准。 | `./archive/acceptance/P3_0E_ACCEPTANCE.md`；`IMPLEMENTATION_PLAN` P3-0e；`E2E_FLAKE_LEDGER` R25 |
| P3E-17 | **P3-0e 合并与预览（2026-12-04）**：按用户批准的 **FL-09 例外**以 `--no-ff` 合并 master **`26503937`**（parents `972eb0a5` + `5f92beeb`；代码/L3 仍 `f49464a3`）；049 已应用预览 `maozhi_preview_ee33f6c8441a55c0`（`schema_migrations` state=`applied`，checksum `71b222d8…`；7 表存在）；预览指纹不变：`stock` **127 行/4637 包/1393.1562 吨**、`stock_journal` **846**、`stock_buckets`/`stock_bucket_switch_runs` **0**、`exception_packages`/`cycle_counts` **0**；未写 `maozhi_dev_sample`。**FL-09/FL-11/FL-13/FL-14 保持 OPEN，FL-15/16 已关闭；FL-09 例外 ≠ 关闭；L3 主套件 435/436 非全绿、不宣称通过。** 下一批 P3-1/P3-2；合并后收尾 `codex/p3-0e-closeout` 仅 docs/.dsh。 | `./archive/acceptance/P3_0E_ACCEPTANCE.md` §7；`IMPLEMENTATION_PLAN` P3-0e；`E2E_FLAKE_LEDGER` R25 |

规则：①本条只登记 P3-0e 规格与迁移口径，实现细节以 `P3_0E_SPEC.md` 为准；②`PRODUCT_MASTER` §6.2 的原意图（只记数量/只记区域+包装特征/按周期抽盘不锁全仓）不改，本批把它落到字段与接口；③全仓盘点、入/出库、桶层、报表口径不因本条改变；④t4 评审与 t5 收口补充验证数字/合并信息时**只增不删**；⑤不写样本库、不应用预览库、不合并 master；⑥P3E-13 为用户确认的范围变更，旧行保留历史、按 P3E-13 执行；⑦P3E-14 的侧栏 15→17 只在 P3-0e 生效，`WEB_UX_SPEC` 固定 15 项口径按本行局部更新。

## Web 手工登记和确认前换包（生效，首版必交，2026-12-02）

Web 可在出库单当前行输入／粘贴条码搜索，也可直接选具体件重和件数，与 PDA、小程序共用辅助作业结果。Web 可在本次实发确认前移除任一已登记项、加入替换项、再次保存。已接收的原始扫码 UUID 和正文保留，撤回与替换留痕；重试原记录不会恢复已撤回项。每次保存作业只更新有效清单，库存扣减只发生在 Web 人工确认本次实发时。「只能撤销最近一条」作为唯一入口的限制已废弃，由本决定取代。见 [Web 出库作业](WEB_UX_SPEC.md) §7.1 和 [出库事实](OUTBOUND_FACT_SPEC.md)「记录与撤销」。本条登记需求，待端侧作业批实现验收。

交付顺序为 042 完成 L3 并获准合并 → Web 作业清单规格纳入 master → P4-1 Web 作业清单与共用 API → P4-2 PDA／小程序接入 → P3-3b 件重库存。P4-1 引入可持久化的作业及明细，并可引用原始扫码事实。两端查看同一份服务端有效清单，离线 PDA 显示上次同步内容和待上传的本机操作。P4-1、P4-2 的保存、撤回、替换只改变作业结果。P3-3b 启用可信桶余额后再按库存件数展示可发量。旧 P4-1／P4-2 分工已废弃，由本决定与实施批次表取代。

## 产品总纲与开发入口（生效，2026-11-30）

2026-11-30 用户确认：以 [PRODUCT_MASTER.md](PRODUCT_MASTER.md) 作为**产品总纲/开发入口**，回答“做什么、现在做到哪、哪些已确认、下一步做什么”；专项规格仍负责 DDL、API、页面细节与验收。总纲已在 [README.md](README.md) 文档索引登记，不覆盖 `AGENTS.md`/`DOMAIN_RULES.md`/`DECISION_LOG` 的权威顺序。

| # | 决定 | 落点 |
|---|---|---|
| PM-0 | **产品入口**：开发先看总纲 §5 状态、§6 决策、§7 路线图，再按 §10 索引到模块规格；总纲不承载字段级实现细节。 | `docs/PRODUCT_MASTER.md`、`docs/README.md` |
| PM-1 | **开发流程**：总纲定范围 → `DECISION_LOG` 确认生效 → 模块规格看怎么做；没有规格或总纲 §6.3 标“与现有规格冲突”时，**先补/改规格，再写代码**，不得只看总纲开工。 | `AGENTS.md`「验证与证据」、各专项规格 |
| PM-2 | **最新确认但未规格化**：总纲 §6.2（库存截止/关账、循环盘点、并库、退货/调拨、异常包、包装颜色、粗位置、预占、多用户、端能力、打印悬停等）是产品意图，**不代表代码已实现**；P2-4/P2-5 收口后按批次写入 `DECISION_LOG` 与专项规格，未写入前不得直接合并相关实现。 | `docs/PRODUCT_MASTER.md` §6.2/§6.3 |
| PM-3 | **不再散页**：新需求先写总纲 §6，再写本台账与专项规格；`.local/*.md` 只作原始设计追溯，正式落地后迁入 `docs/` 并登记，不得只留本地笔记。 | `docs/PRODUCT_MASTER.md` §11/§12 |

规则：①总纲是产品导航，不是技术规格；②总纲与 `AGENTS.md`/`DOMAIN_RULES.md` 冲突时按 `docs/README.md` 权威顺序；③总纲 §6.2 的决策未进专项规格前，施工必须停下补规格；④本条只登记产品入口/流程口径，不改产品代码、接口、迁移或库存链路。

## PDA/小程序端侧作业口径（生效，2026-12-01 登记）

2026-12-01 用户口头修正端侧口径：**PDA 和微信小程序不是“一个扫码、一个选桶”的分工，而是功能对等的两个作业端**；没有“扫码纸单”流程；扫码或选件重桶取决于现场条件，两端都可切换；两端都不确认库存、不扣库存，Web 是唯一确认点。旧“纸单/PDA 二选一、小程序只读/只辅助纸单”口径 **已废弃**，被 [DEVICE_ENDPOINT_SPEC.md](DEVICE_ENDPOINT_SPEC.md) 取代；旧行保留历史，不删除。

设备事实（来自旧项目 `1131657662/acrylic-pda-outbound` 的 M71 验收记录）：PDA = Mobydata m71，480×800 px / density 240（320×533 dp）、Android 9 / API 28、MT8768WB、约 1.9GB RAM、顶部实体扫码器 + 广播 + 实体扫描键；旧项目做过 1/2/3/4 包/秒各 600 秒负载，2/3/4 包/秒通过，4 包/秒 2,400 条数据一致，1 包/秒 P95 曾未达标，真实连续光学仍待现场验收。小程序 = 手机、相机扫码、一直有网、大屏。

| # | 决定（2026-12-01 生效） | 落点 |
|---|---|---|
| EP-1 | **两端功能对等**：PDA 与小程序都能查库存、看入库/出库单、对出库单扫码或选件重桶、回传 Web、查我的/同步/商品包装；不再按设备固定分工。 | `DEVICE_ENDPOINT_SPEC.md` §3/§4；`PRODUCT_MASTER` §3/§6 |
| EP-2 | **没有扫码纸单**：现场不扫纸单二维码；扫码是包装/商品条码（PDA 实体、手机相机）。旧纸单/PDA 通道互斥口径废弃。 | `AGENTS.md`、`DOMAIN_RULES`、`MULTI_OWNER_SPEC` §18 C5/C25/C26/C27 标废弃 |
| EP-3 | **PDA 必须离线可用**：联网拉取订单 + 条码 + 件重桶数据；无网可查已同步订单、扫码、选桶、暂存；联网自动上传；失败/冲突/重复不静默丢失；小屏件重桶不得阉割。 | `DEVICE_ENDPOINT_SPEC.md` §5.3/§7.3；`PDA_SCAN_SPEC` 待修 |
| EP-4 | **小程序在线 + 大屏**：相机扫码、实时提交、件重桶优先大屏体验；不做整套离线目录。 | `DEVICE_ENDPOINT_SPEC.md` §5.2 |
| EP-5 | **端侧只提交作业结果**：扫码/选桶只是预填，不写库存；Web 人工实发确认才扣库存。 | `DEVICE_ENDPOINT_SPEC.md` §5/§6；`AGENTS.md` 红线 |
| EP-6 | **设备/设计基线**：PDA 设计按 M71 480×800、density 240（320×533 dp）；小程序按手机竖屏；页面版式由设计阶段决定，本文只定功能/入口。 | `DEVICE_ENDPOINT_SPEC.md` §2/§4 |
| EP-7 | **旧文档处理**：`AGENTS.md` 旧纸单/PDA 红线、`MULTI_OWNER_SPEC` §18 C5/C25/C26/C27、`DOMAIN_RULES` §1.4/§5.3、`README`/`docs/README` 小程序定义逐项标废弃或改写；历史行只增不删。 | 各文档修订记录 |
| EP-8 | **当前代码状态**：小程序仍是 3 页只读；PDA 只有扫码/离线补传基础；本决定不改代码、不改迁移，仅登记目标口径与规格入口。 | `DEVICE_ENDPOINT_SPEC.md` §8 |
| EP-9 | **件重选择不是重量区间**（2026-12-02 修正）：先按产品名称/规格型号、批号、等级定位，再列该组合下的**具体件重**（如 305.5kg、306.0kg），逐项选择；不得把 300–305kg 这类区间当选择单位。有包装条码时扫码解析产品/批次/等级/件重；无条码时按产品信息逐级定位。P3-3a 行字段/P3-3b 库存层/端侧均按此语义，不得做自由区间档位。 | `DEVICE_ENDPOINT_SPEC.md` §4.1；`PRODUCT_MASTER` §6；P3-3a/P3-3b 规格 |

规则：①两端差异只允许是设备/网络/扫码方式/屏幕，不允许是功能缺失；②PDA 离线是硬要求，不能等联网才允许作业；③端侧不确认、不扣库存；④旧纸单/只读口径不得再作为新实现依据；⑤设计稿先探索，不把页面写死；⑥本条只改文档，不改产品代码、接口、迁移与库存链路。

## 测试预检 L0/L1/L2/L3（生效，2026-11-30 登记）

2026-11-30 按用户「测试预检 L0/L1/L2 落地、最终 L3 只做合并门禁」要求，在分支 `codex/test-preflight`（起点 `master@2ad1eb2`）落地 L0 文案静态扫描（`1d30587`）、L1 impact-map 与 fail-closed 选择（`46b236c`）、L2/L3 口径（`cef7ac3`）、t6 漏判修复（`8b5436c`，t7 复核 pass）与 t8 文档同步（`a0974ca`），并登记本条跑测时机口径。**只改测试基础设施/脚本/文档，不改产品代码、接口、契约、迁移、库存链路。已按用户授权以 `--no-ff` 合并 master：merge `effd89b`（parents `2ad1eb2` + `a0974ca`），代码 HEAD `a0974ca`，origin/master 同步 `effd89b`；合并后收尾在 `codex/test-preflight-closeout`（仅 docs/.dsh）。** 本条取代「测试分层与验证节奏（用户 2026-11-28 确认）」的时机表（旧表保留并标已废弃）；「E2E 稳定性 P0 止血与证据/台账门槛（生效）」继续有效，失败证据、flaky 台账与登录预算不变。

| # | 决定（2026-11-30 生效） | 落点 |
|---|---|---|
| PRE-0 | **日常 = L0 + L1**：每次改动/提交前先跑 `npm run check:preflight`（typecheck + `check:copy` + `check:design-tokens` + `check:hover-tooltip`，不启动浏览器），再跑 `npm run test:e2e:impact -- --base=<ref>` 只跑受影响 E2E。日常修复不再默认跑完整 `npm run test` 与完整 E2E。 | `package.json`、`scripts/check-copy.ts`、`scripts/copy/*`、`scripts/e2e-impact.ts`、`scripts/e2e-impact/*` |
| PRE-1 | **L0 文案静态扫描**：扫 `apps/web/src` 的 TS/TSX 字符串、模板片段与 JSX 文本，注释与标识符不参与；命中 `UX_STANDARDS` §11.6 的 15 个禁用词输出 `file:line [词]「文案」` 并 exit 1。`scripts/copy/allowlist.json` 分业务短语（字段配置/自定义字段/待接入积木报表，P2-3 与 UX §11.6 已批准）、文件级 business（P2-3 字段配置页词汇）与 legacy 存量（报表口径、备份恢复/粘贴核对校验）；未命中的条目输出「待清理白名单」，`npm run check:copy -- --strict` 供文案清理批把存量计为失败。 | `scripts/copy/allowlist.json`、`docs/UX_STANDARDS.md` §11.6 |
| PRE-2 | **L0 token 基线**：`check:design-tokens` 在本批前有 8 条未登记基线条目（`app-header/style.css` 5 条、`sidebar-menu/style.css` 3 条；AF-WLS-5 记录、相对 master 无 diff、非本批引入）。为使 L0 可用，按工具既有 allowlist 机制登记为 `batch: "B0"`（基线遗留，非清理批，待 UI token 批迁移后删除）；`B0` 只用于已核对的基线，**不得用于新增裸值**。登记后 `check:design-tokens` 现有 18、新增 0、exit 0。 | `scripts/design-tokens/allowlist.json`、`docs/AUDIT_FINDINGS.md` AF-WLS-5 |
| PRE-3 | **L1 impact-map 与 fail closed**：`tests/e2e/impact-map.json` 路径前缀→spec，最长前缀命中；覆盖全部 119 个 spec、**103 个 map 前缀**，`master-data/custom-fields` 子目录只跑 `custom-fields.spec.ts`，inbound/outbound 各自 spec，契约/迁移/根配置映射 `all`；**`scripts/`、`scripts/mysql/` 与 E2E 服务器/夹具脚本映射 `all`（不再整体 skip）**，docs/.dsh/小程序/PDA/单测目录显式跳过。变更集 = `git diff`（含删除）+ 未跟踪文件（`git status --porcelain -z --untracked-files=all`）；未映射路径**列出并 exit 1**，不跑 smoke；未跟踪新文件按路径映射、删除产品文件仍选 spec、删除 spec 明确 fail closed；spec 改动只跑自身、helper/夹具跑全部；主套件与目录套件分别用对应 config 串行运行。`--dry-run`/`--paths` 只用于排障与验证。 | `tests/e2e/impact-map.json`、`scripts/e2e-impact.ts`、`scripts/e2e-impact/{map,changes}.ts` |
| PRE-4 | **L2 批次收口**：`npm run build` + 定向 API/单测 + L1 受影响 E2E；**不跑完整 `npm run test`（737 项）与完整 E2E**。纯文档/文案批按既有口径 L0 + 构建、不跑 E2E、沿用上一轮完整证据并注明 HEAD；迁移相关加 up/down 演练、owner 空值/指纹与聚合差核对。 | `AGENTS.md`「验证与证据」 |
| PRE-5 | **L3 合并队列**：合并 master 前完整 `npm run test` 与完整 `npm run test:e2e`（主套件 + 目录套件）**各一次**，硬门禁；失败证据/flaky 台账/登录预算按「E2E 稳定性 P0 止血」条执行。**L3 通过后只允许 docs 变化；产品/测试代码再改必须新 SHA 再做新 L3**（TB-5）；旧「按 impact-map 重跑受影响 E2E 再决定是否全量」不再作为 L3 仍通过的依据。 | `AGENTS.md`「验证与证据」「分支与提交纪律」、`TEAM_TEST_GOVERNANCE.md` §5 |

规则：①本分层只调整「什么时候跑、跑哪一部分」，不删测试、不降覆盖；②impact-map 无映射不得静默跳过、不得退回 smoke，新增/改名 spec 或新增目录须同步映射（单测校验全部 spec 均被映射）；③文案 allowlist 与 token `B0` 均为已登记既有项，新增豁免须写明原因并登记本台账；④L3 后只允许 docs 变化；产品/测试代码有改必须新 SHA 再做新 L3（TB-5），不得用旧证据或仅按 impact-map 重跑声称通过；⑤本批已按用户授权合并 master（merge `effd89b`）；此后若再改此口径须另开分支并重新登记。

证据：`npm run check:preflight` exit 0（`check:copy` 0 命中：业务豁免 15、存量 12；`check:design-tokens` 现有 18、新增 0、待清理 0；`check:hover-tooltip` 0）；**L1 单测 18/18**（t6 后），`npm run test:e2e:impact -- --paths=apps/web/src/features/business-date/` 实跑只跑 `business-date.spec.ts`（1 passed，42s）；t6 `8b5436c` 修复未跟踪/删除与 `scripts/` 漏判、t7 复核 pass（全部脚本 108/108）；L2/L3 为口径登记，本批未跑完整 L3 全量。验收记录见 [TEST_PREFLIGHT_ACCEPTANCE.md](TEST_PREFLIGHT_ACCEPTANCE.md)（t4/t7 复核 pass；AF-TP-1/2 已关闭）。

## 测试治理与 L3 失败诊断（生效，2026-12-01 登记）

理由与触发（P3-0a/b 收口复盘）：同一批代码连续三次完整 E2E —— R9 两次均 **390 passed + 1 failed**（第一次 FL-10 测试 helper 时序，修复后第二次失败为 FL-11 既有 `reports-charts` 时序，**既未修复也未隔离**），第三次 R10 仅在文档收尾后全量「未复现」即变绿。复盘暴露三个问题：①「L3 绿灯」是用重跑次数换来的，不是新证据；②L3 通过时 FL-11 仍 OPEN，容易被当成 flake 已解决；③当时 `npm run test:e2e` 以 `&&` 串联主套件与目录套件，主套件失败即短路，**目录套件在失败的轮次里根本没跑**，合计数字掩盖了「目录套件未执行」。故把四层定义、L3 失败诊断与重跑纪律、主/目录独立记录、FL 关闭标准、测试代码修改说明、三个结论分离与合并授权固化到 `AGENTS.md`「验证与证据」与 `docs/E2E_FLAKE_LEDGER.md`。**本条只登记口径，不改产品代码、不改测试脚本与测试内容。**

| # | 决定（2026-12-01 生效） | 落点 |
|---|---|---|
| TG-1 | **L0/L1/L2/L3 定义**：L0 = 不启浏览器/不连库的静态预检（通过不代表功能正确）；L1 = 按变更路径选受影响 spec（通过不代表未受影响面没坏）；L2 = 批次收口的构建 + 定向单测 + L1（只说明本批范围，不构成合并证据）；L3 = 合并前的**测试硬门禁** = 完整 test + 完整 E2E（主/目录分别执行）。四层只调「什么时候跑、跑哪一部分」，不删测试、不降覆盖。 | `AGENTS.md`「验证与证据」四层定义 |
| TG-2 | **同 SHA 同条件只允许一次常规 L3**：同一代码 SHA、同一命令与参数（`retries=0`、同 worker、同端口/临时库口径）只跑一次常规 L3；失败后不得原样重跑。一次常规 L3 = 一个 SHA 一个条件的一次运行。 | `AGENTS.md`「L3 失败诊断与重跑纪律」、`E2E_FLAKE_LEDGER` §1.1 |
| TG-3 | **失败冻结证据**：失败立即冻结 trace/error-context/截图/JSON 报告/API 日志，复制到 `.local/evidence/<轮次>/`（不进 Git）；台账登记轮次/日期/SHA/分支/工作区/命令/首跑数字/失败用例与断言/证据路径，并写明**主套件与目录套件各自是否运行**。 | `AGENTS.md`、`docs/E2E_FLAKE_LEDGER.md` §1/§3 |
| TG-4 | **保留上下文缩小复现**：全量 → 单 spec → 单用例 → `--repeat-each=N`，保留同机/同数据集/同 worker 限流等原始上下文；必须给出复现次数与通过数（如 `6/10`），不得用再一次全量代替缩小复现。 | `AGENTS.md`、`docs/E2E_FLAKE_LEDGER.md` §1 记录规则 |
| TG-5 | **根因分类**：失败必须归入 产品 / 测试 / 环境 / 共享状态 之一并写判定理由与证据；归不进去写「不可归因」，**不可归因的失败不得合并**。 | `AGENTS.md`、`docs/E2E_FLAKE_LEDGER.md` |
| TG-6 | **修复后新 SHA 再做 L3**：产品修复或测试修复都必须落成新提交（新 SHA），在新 SHA 上重做 L3；不得同 SHA 重跑代替修复，不得把失败轮事后改记为通过。 | `AGENTS.md`、`docs/E2E_FLAKE_LEDGER.md` §3 |
| TG-7 | **禁止同 SHA 反复全量碰绿**：不得连续多次跑完整套件直到出现绿灯；确需再跑须有新提交或用户明确批准，并在台账写「为何再跑」。 | `AGENTS.md` |
| TG-8 | **主/目录独立记录与判定**：主套件与目录套件分别运行、分别记录、分别判定；任一套件失败即 L3 未通过，不得相互抵销，不得只报合计或只报主套件。脚本侧要求（`npm run test:e2e` 主/目录独立执行、不用 `&&` 短路）由同批 t6 落地；落地前报告必须显式写明目录套件是否运行，**未运行不得计为通过**。 | `AGENTS.md`、`package.json`（t6）、`docs/E2E_FLAKE_LEDGER.md` §3 |
| TG-9 | **FL 关闭标准**：`首跑 / 重试 / 隔离 / repeat5 / 证据` 五列齐备，且产品修复或测试修复后 repeat5 通过（如 `20/20`；环境项须证实消除并有同机/基线对比）；仅一次重跑通过或一次全量未复现**都不得关闭**；关闭写修复提交与通过次数，历史行只增不删。 | `docs/E2E_FLAKE_LEDGER.md` §1.1、`AGENTS.md` |
| TG-10 | **测试代码修改须单独说明**：为让 L3 通过而改 spec/helper/断言/时序，须先证明「是测试问题而非产品问题」（旧写法稳定失败的复现数据），并说明改动前后复现率、调用方回归范围、是否降低覆盖；**禁止**删断言、加固定 sleep、加 retries、fixme、放宽阈值掩盖；测试改动与产品改动同等进评审与台账。 | `AGENTS.md`、`docs/E2E_FLAKE_LEDGER.md` §1.1 |
| TG-11 | **三个结论分离**：① L3 是否通过（SHA/命令/数字）；② 失败与 flaky 是否可归因、是否关闭（台账状态）；③ 是否可合并（用户批准 + 验收记录 + 证据边界）。三者不得互相替代：**L3 通过 ≠ flaky 已解决 ≠ 可合并**（P3-0a/b 即 L3 绿而 FL-11 仍开放）。 | `AGENTS.md`、`docs/archive/acceptance/P3_0_ACCEPTANCE.md` §5 |
| TG-12 | **合并需用户明确批准**：队长只汇总上述三个结论与证据，不自行 merge/push；「L3 绿」不是合并授权，用户明确批准后才能合并。 | `AGENTS.md`「会话边界与交接」「分支与提交纪律」 |

规则：①本条与「测试预检 L0/L1/L2/L3（生效）」并存，不改变 L0/L1/L2/L3 的跑测时机与范围，只把 PRE-5 的「完整 test + 完整 E2E 各一次」细化为「同 SHA 同条件一次常规 L3 + 失败诊断」；②已合并批次（P3-0a/b R9/R10）的历史证据保持原样，不回填、不改写；③t6 的脚本改造只影响「主/目录是否短路」，不改变任何 spec 内容与断言；④本条自 2026-12-01 起对新批次生效，后续若再改口径须另开 `codex/*` 分支并重新登记；⑤不写产品代码、不改测试内容、不合并 master。

证据：`docs/E2E_FLAKE_LEDGER.md`（FL-10 已关闭、**FL-11 开放**、§1.1 关闭标准）；`docs/archive/acceptance/P3_0_ACCEPTANCE.md` §4/§5（R9 两次 390+1、R10 391+20、L3 通过 ≠ FL-11 解决）；`AGENTS.md`「验证与证据」四层定义与「L3 失败诊断与重跑纪律」。

## 团队测试预算与防重跑（生效，2026-12-06 登记）

2026-12-06 按 P5-2 已执行的团队测试纪律，把「谁在什么时候跑哪一层、每批最多几次、失败如何缩小复现、如何留台账」从队长本地台账提升为 Git 内生效治理，防止后续批次在实现/评审阶段反复跑全量、同 SHA 反复全量、失败不隔离直接重跑。**目标不是省掉全量，而是不把全量当调试回路：L3 的完整 test + 完整 E2E 必须跑、L3 未通过不得合并；本条只补充执行边界，不改变 L0/L1/L2/L3 定义、测试内容、断言与覆盖；详细清单、台账模板与违规示例见 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md)，`AGENTS.md`「验证与证据」同步硬规则。**

| # | 决定（2026-12-06 生效） | 落点 |
|---|---|---|
| TB-1 | **全量只属 L3，且 L3 必须跑全量**：T2/T3/T4/T5/T6/T7 禁止 `npm run test` 全量与 `npm run test:e2e` 全量；只跑任务合同的定向命令。T1 纯文档批按 L0 + 构建、不跑 E2E；L3 的完整 test + 完整 E2E 是正确性门禁，不得跳过/削减/只跑一部分。 | `AGENTS.md`「团队测试预算与防重跑」1；`TEAM_TEST_GOVERNANCE` §3/§5 |
| TB-2 | **T5 只做 L2**：`check:preflight` + `build` + 定向 API/单测 + `test:e2e:impact --base=origin/master` 受影响 spec；本批有迁移时加 up/down/再 up、旧库 409 `SCHEMA_NOT_MIGRATED`、库存/流水指纹核对、预览重建。 | `TEAM_TEST_GOVERNANCE` §4 |
| TB-3 | **T6/T7 只读评审**：最多单 spec/单用例复现（必要时 `--repeat-each=5`）；禁止用重跑全量代替评审，禁止改产品/测试代码。 | `TEAM_TEST_GOVERNANCE` §3/§6 |
| TB-4 | **T8 才跑 L3**：在最终稳定 SHA 上完整 `npm run test` 与完整 `npm run test:e2e` 各一次；主套件与目录套件分别执行、分别记录、分别判定，任一失败即 L3 未通过。 | `TEAM_TEST_GOVERNANCE` §5；`AGENTS.md` L3 表 |
| TB-5 | **次数与 SHA**：同 SHA 同条件只允许一次常规 L3；每批最多 2 次 L3（含失败轮），第 3 次须队长/用户明确批准并在测试台账写原因；**L3 后只允许 docs 变化；产品/测试代码再改必须新 SHA 再做新 L3**。旧「L3 后按 impact-map 重跑受影响 E2E 再决定是否全量」不再作为 L3 仍通过的依据（取代 PRE-5 该句）。 | `TEAM_TEST_GOVERNANCE` §5；本文件 PRE-5；`AGENTS.md`「L3 后只允许 docs 变化」 |
| TB-6 | **失败处理**：先冻结 trace/截图/JSON/API 日志到 `.local/evidence/<轮次>/`；分类 产品/测试/环境/共享状态；隔离到单 spec→单用例→`--repeat-each=5` 并记录通过数；测试/环境修复只重跑受影响面，产品修复走定向 + L1；禁止 retries/sleep/fixme/放宽断言掩盖。 | `TEAM_TEST_GOVERNANCE` §6；`E2E_FLAKE_LEDGER` §1.1 |
| TB-7 | **单跑者与串行**：L2 由 T5、L3 由 T8；同一时间只允许一个重负载；先清理 4313/5176/4312/5175 残留进程与 `maozhi_test_*` 临时库（确认非开发/预览/他人库）；`retries=0`、`workers=1`；环境冲突按环境失败停止。 | `TEAM_TEST_GOVERNANCE` §7 |
| TB-8 | **impact-map 先行**：新增/改名 spec、目录或夹具先同步 `tests/e2e/impact-map.json`；L1 无映射列出并 exit 1，不得跳过或退回 smoke。 | `TEAM_TEST_GOVERNANCE` §8；`AGENTS.md`「impact-map 无映射 fail closed」 |
| TB-9 | **测试运行台账**：每次 L2/L3/隔离复现登记 SHA、执行人、层级、命令、范围、结果、用时、证据、是否 L3；主/目录分开；台账放 `.local/<batch>-test-ledger.md`，不进 Git，不替代 `E2E_FLAKE_LEDGER`。 | `TEAM_TEST_GOVERNANCE` §9 |
| TB-10 | **测试代码修改**：先证明旧写法稳定失败，再说明改动前后复现率、调用方回归、是否降低覆盖；测试改动与产品改动同等评审/登记；禁止用 retries/sleep/fixme/放宽断言掩盖。 | `TEAM_TEST_GOVERNANCE` §10；TG-10 |
| TB-11 | **全量必跑，不是可选项**：L3 完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别）是正确性门禁，必须执行；不得以节省时间为由跳过、削减或只跑一部分；不得把「L3 通过」写成可以省略。 | `TEAM_TEST_GOVERNANCE` §1/§5；`AGENTS.md`「用户澄清」 |
| TB-12 | **L3 未通过不得合并**：产品缺陷/测试缺陷/环境问题都必须定位；既有 FL 例外也必须用户明确批准；不允许带病提交、带病合并；不允许用 retries 刷绿。 | `TEAM_TEST_GOVERNANCE` §5；`AGENTS.md`「用户澄清」；`E2E_FLAKE_LEDGER` §1.1 |
| TB-13 | **不把全量当调试回路**：实现/评审阶段用定向测试 + L1 + 评审 + 验收例建立高置信；最终 L3 仍必须跑；L3 失败一次即冻结/分类/隔离并落新 SHA，不是同 SHA 反复全量；不要求一次就绿，但每次失败必须说明根因、修复与新 SHA 再 L3；每批最多 2 次，第 3 次须队长/用户批准。 | `TEAM_TEST_GOVERNANCE` §1/§5/§6；`AGENTS.md`「用户澄清」 |

规则：①本条只补充执行边界，**不改变** L0/L1/L2/L3 定义与「测试治理与 L3 失败诊断」TG-1…TG-12；②与 PRE-5 冲突处按 TB-5 执行（L3 后只允许 docs；代码/测试再改新 SHA 新 L3），旧句保留历史；③每批 L3 次数、第 3 次批准、测试台账必须可核；④T5/T6/T7/T8 的角色预算见 `TEAM_TEST_GOVERNANCE` §3–§5；⑤本条自 2026-12-06 起对新批次生效；后续若改 L0–L3 定义仍须另开 `codex/*` 分支并重新登记；⑥只改文档，不改产品代码/测试/迁移，不合并/不 push；⑦**TB-11…TB-13 为用户 2026-12-06 明确**：全量必跑（不是可选项）、L3 未通过不得合并（含 FL 例外须批准）、不把全量当调试回路；不得以节省时间为由跳过/削减/只跑一部分，也不得把 L3 通过写成可省略。

## P3-0c 撤销/更正业务日期：默认原业务日、可选新日、F1 统一（生效，实现口径；**已按授权合并 master：merge `b1e95db`**）

2026-12-01，P3-0c 在分支 `codex/inventory-corrections`（起点 `master@359519a`）完成：撤销（单笔/批量）与数量更正请求增加可选 `effectiveBusinessDate`；缺省按原单据/原流水业务日（该单全部库存流水的最晚业务日），显式日期须为合法日历日且不晚于上海今天；只改本次反向/差额流水的 `stock_journal.effective_date`，不改数量、单据头与原始流水；审计记 before/after 归属日与来源；同键同内容幂等、同键改日期 409；同时统一 F1（出库日期更正后继续发货的运行时归属日与 039 回填一致）、日期更正同步移动该单数量更正流水。**无 schema 变更、无新迁移、039 未改；已按用户授权以 `--no-ff` 合并 master：merge `b1e95db`（parents `359519a` + `3b657db`），代码 HEAD `3b657db`，origin/master 同步；合并后收尾在 `codex/p3-0c-closeout`（仅 docs/.dsh）；不写样本库。** 验收见 [P3_0C_ACCEPTANCE.md](./archive/acceptance/P3_0C_ACCEPTANCE.md)；t3 评审 **verdict=pass**（F-A medium、F-B/F-C low 已在 `a7f08ff` 修复）。

| # | 决定（生效，实现口径） | 落点 |
|---|---|---|
| P3C-1 | **撤销缺省归属日** = 该单**全部库存流水**（确认 + 数量更正）的最晚 `effective_date`；无流水回退单据有效业务日，再回退操作日；**绝不用今天**。显式选择才用用户日期。 | `apps/api/src/features/inventory/effective-date.ts` |
| P3C-2 | **显式日期校验**：`z.iso.date` 合法日历日（`2026-02-30` 等 422）+ 不晚于上海今天（未来 422）；422 时零写入（流水/库存/更正头/撤销回执）。沿用既有登录 + Web 同源 + 仓库盘点锁 + 单据资格守卫，不新增 RBAC。 | 契约 `document-lifecycle.ts`/`corrections.ts`、`effective-date.ts` |
| P3C-3 | **写入范围**：只给本次新增的反向/差额流水写归属日；原流水逐字段不变、库存行数不变、单据头与发货记录不变；数量只按撤销/更正本身增减。 | `inventory/posting.ts`、`document-lifecycle/execute.ts`、`corrections/create.ts` |
| P3C-4 | **审计**：before/after 记 `effectiveBusinessDate`、`effectiveBusinessDateBasis`（`original_journal`/`document_business_date`/`user`/`operation`）、`effectiveBusinessDateSource`、`originalEffectiveDates`；未改日期时 before 与 after 同口径同日，不误读为改过日期。 | `execute.ts`、`corrections/create.ts` |
| P3C-5 | **幂等**：payload 含 `effectiveBusinessDate`；同键同正文重放返回原结果不新增流水；同键改日期 409 `IDEMPOTENCY_CONFLICT`。 | `shared/idempotency.ts` 调用点 |
| P3C-6 | **批量撤销**接受统一可选日期；留空逐单回退原业务日。 | `document-lifecycle/batch-reverse.ts` |
| P3C-7 | **更正缺省归属日** = 被更正原行的确认流水归属日（多行/多批次取最晚，只对差额≠0 的行）；Web 更正抽屉按同一口径计算缺省日期。 | `effective-date.ts`、`corrections/drawer.tsx` |
| P3C-8 | **F1 统一**：`outbound.confirm` 归属日 = 最新日期更正 > 发货批次 `business_date` > 单据日期；`inbound.confirm` = 最新日期更正 > 单据日期；与 039 回填口径一致（039 未改）。 | `effective-date.ts` |
| P3C-9 | **日期更正同步**：最新有效日期同时移动该单 confirm 与**数量更正**流水（只改 `effective_date`，不增删流水、不改数量），保证 as-of 净额一致。 | `effective-date.ts` `syncDocumentEffectiveDate` |
| P3C-10 | **迁移边界**：无 schema 变更、无新迁移、039 未改；039 的 down/up 重迁移对撤销/更正流水仍按 P3-0a「操作日」回填（派生列，不改数量/库存），与运行时默认不同，登记 `AUDIT_FINDINGS` AF-P3-0C-2。 | 039、`AUDIT_FINDINGS` |
| P3C-11 | **不做**：P3-0d 关账/快照/重述、多用户/RBAC、P2-6 导入、B9 打印；默认报表归期不变（仍按入账日）。 | — |
| P3C-12 | **Web**：撤销/更正/批量撤销抽屉显示原业务日并提供可选新日（禁未来），未改选不显式传参（保留 `basis=original_journal`）；提交后失效 `asOf` 查询键刷新截止库存。 | `apps/web/src/features/{document-lifecycle,corrections,business-date}` |

规则：①本条只登记 P3-0c 撤销/更正业务日期口径；②与「P3-0a/b 库存真实性」并存，**撤销/更正的归属日以本条为准**（P3-0a 表中「撤销/更正=操作上海日」被取代，历史行保留）；③显式用户日期仍写 `effective_date_source='business_date'`（039 CHECK 仅三值，不扩枚举），来源靠审计 `basis=user` 区分；④本批已按用户授权合并 master（merge `b1e95db`），此后改此口径须另开分支重新登记；⑤不写样本库、不改 039、不做 P3-0d。

证据：`docs/archive/acceptance/P3_0C_ACCEPTANCE.md`（L2/L3、t3 findings 处理、E2E 截图路径）；提交 `c0cf5f0`（t5 文档治理）→ `04052c3`（t6 运行器）→ `1f1f738`（t1 API）→ `a5c152c`（t2 Web）→ `a7f08ff`（t4 前置 A/B/C 修复）→ `3b657db`（t4 收口文档）；已按授权以 `--no-ff` 合并 master：merge `b1e95db`（parents `359519a` + `3b657db`），代码 HEAD `3b657db`，origin/master 同步；合并后收尾在 `codex/p3-0c-closeout`（仅 docs/.dsh）。

## P3-0d 月度硬关账/重述：会计期间、关账快照、重开与关账后守卫（生效，实现口径；**已按用户授权合并 master：merge `4bf50e0`，代码 HEAD `c8cf3f8`（产品代码 `5873c2a`），origin/master 同步**）

2026-12-01，P3-0d 在分支 `codex/inventory-period-close`（起点 `master@c1d5a6e`）开工：迁移 **040** 建会计期间与关账快照，关账前按**有效业务日**拦截该月待确认入库/出库（有 pending 返回 422 数量与单号并拒绝），成功后写 `closed`、按仓/货主/商品冻结包吨快照并写审计；重开要求**显式原因 + 二次确认**，写 `open`、保留历史快照与版本；再次关账 `version+1` 生成新版本作为重述证据。当前单用户，仅 Web 同源会话可操作，不建 RBAC。**t1 当时范围不含写入拦截（t2）、Web（t3）；两者随后由 t2/t3 补齐，建单守卫由 t6 补齐（见下方 P3D-10…17），本条历史范围保留。** 不写样本库。规格见 [P3_0D_SPEC.md](P3_0D_SPEC.md)，验收见 [P3_0D_ACCEPTANCE.md](./archive/acceptance/P3_0D_ACCEPTANCE.md)。

| # | 决定（生效，实现口径） | 落点 |
|---|---|---|
| P3D-1 | **期间身份与版本**：`accounting_periods.period = YYYY-MM`（2000-01…2100-12）；`status ∈ {open,closed}`；`version` = 成功关账次数 = 最新快照版本，重开不回退；关账必须有 `closed_at/by` 且 `version>=1`。 | 040、`contracts/accounting-periods.ts` |
| P3D-2 | **关账前 pending 判定**：入库 `posting_state=pending` 且 `status=pending`；出库 `status IN ('open','partially_shipped')`；两类都按**有效业务日**（最新日期更正 > 单据业务日期）落在 `[期间首日,期间末日]` 统计，出库数量取剩余待发包吨；有 pending → 422 `ACCOUNTING_PERIOD_HAS_PENDING`，`data.pending` 返回每类 `total` 与最多 50 条 `documentNo`/包吨，**零写入**。无有效业务日的历史行不归月（同 P3-0b 截止库存待确认清单口径）。 | `features/accounting-periods/pending.ts` |
| P3D-3 | **快照口径**：关账同事务内按 `stock_journal.effective_date <= 期间末日` 聚合 `(warehouse_code,owner_code,product_code)` 包/吨净额，只算可入账商品、零余额行不落行、负数保留；等价于「截止期间末日的截止库存」，**不是**当前 `stock`；补录次月流水不改旧版本快照。快照只增不改，`UNIQUE(period,snapshot_version)`。 | 040、`features/accounting-periods/snapshot.ts` |
| P3D-4 | **重开**：body `{reason(2–500 字), confirm:true}`，缺原因或未二次确认 422；成功写 `open`、清空 `closed_at/by`、记 `reopened_at/by/reason`，**保留 `version` 与全部历史快照**；对开启期间重开 409 `ACCOUNTING_PERIOD_NOT_CLOSED`；再次关账版本 +1（重述证据）。不级联重算更晚已关账期间快照。 | `features/accounting-periods/commands.ts` |
| P3D-5 | **幂等与并发**：关账/重开要求 `Idempotency-Key`，同键同正文重放返回原结果、不新增快照；换新键重复操作用 409 明确。关账/重开与库存写者共用 `lockInventoryWriter` 全局锁，状态校验 + `SELECT ... FOR UPDATE` 保证并发只成功一次。 | `commands.ts`、`shared/idempotency.ts` |
| P3D-6 | **权限与审计**：仅 `requireChannel('web')` 的已登录同源会话可关账/重开（当前单用户不开 RBAC）；审计 `accounting-period.close` / `accounting-period.reopen`（`target_kind=accounting-period`、`target_no=YYYY-MM`），记状态、版本、快照版本、行数、重开原因。 | `audit-registry.ts`、`audit/route-target.ts`、`commands.ts` |
| P3D-7 | **查询**：`GET /accounting-periods`（当前月 + 最近月份 ∪ 已落库期间、待确认数量）、`GET /accounting-periods/current`、`GET /accounting-periods/{period}`（待确认单号 + 全部快照版本摘要）；月份非法 422 `ACCOUNTING_PERIOD_INVALID`，关未来月 422 `ACCOUNTING_PERIOD_FUTURE`；允许关当前月（只要无 pending）。 | `features/accounting-periods/read.ts`、`router.ts`、`openapi.ts` |
| P3D-8 | **迁移边界**：040 只增 `accounting_periods` / `accounting_period_snapshots` / `accounting_period_snapshot_lines` 三张表，不改既有表；三张表列入 `guardedTables`，有数据拒绝回退（关账/重开是审计证据）。 | 040、`db/migrate.ts` |
| P3D-9 | **已废弃（被 P3D-10…17 取代）**：原 t1 范围「不做关账后写入拦截（t2）、Web（t3）」已由 t2/t3 补齐；P2-6 导入、P3-0e、关账通知/导出/打印/审批、RBAC 仍不做。 | — |

规则：①本条只登记 P3-0d 期间/快照/重开口径；②关账快照与 P3-0b 截止库存同源（`effective_date`），不改默认库存/报表口径；③重开不删除历史快照，重述以新版本表达；④本条为 t1 实现口径，t4 独立验证与 t5 收口补充验证数字/合并信息时**只增不删**；⑤不写样本库、不做 P2-6/P3-0e。

证据（t1）：`docs/P3_0D_SPEC.md`；`npx tsx --test apps/api/tests/accounting-period.test.ts` **3/3 pass**（pending 422 数量+单号、关账快照 v1、同键重放、重复关 409、列表/当前月、非法月/未来月/未登录 401/PDA 403、空月份零行快照、重开三连 422、重开保留版本与快照、库存/流水不变、次月流水不入旧快照、补单再关 v2/v3、审计 5 条）；`npx tsx --test apps/api/tests/accounting-period-migration.test.ts` **1/1 pass**（040 up/down/up、CHECK、快照版本唯一、孤儿行拒绝、有数据拒绝回退）。L3 与 Web E2E 归 t4/t5。

### P3-0d t2 追加：关账后写入守卫（生效，实现口径）

| # | 决定（生效，t2 实现口径） | 落点 |
|---|---|---|
| P3D-10 | **统一守卫**：所有新增/移动 `stock_journal.effective_date` 的入口，在同一事务内按**期间升序** `SELECT ... FOR UPDATE` 锁定目标 `accounting_periods` 行后校验 `closed`；已关账 → 409 `PERIOD_CLOSED`（`data.period`）。期间行不存在视为开启；锁缺失行同时挡住并发关账插入。禁止「先查 status 再写」。 | `features/accounting-periods/guard.ts`、`inventory/posting.ts`、`inventory/stocktake-posting.ts`、`inventory/discovery-posting.ts` |
| P3D-11 | **覆盖入口**：入库确认、出库确认/发货、撤销（单笔/批量）、数量更正、日期更正、库存调整、盘点回写（差异 + 盘盈发现），以及未入账单据改业务日期（显式用户日期不得落到关账月）。显式 `effectiveBusinessDate` 不能绕过：写进关账月一律 409；撤销/更正**显式写到开账月允许**（只新增反向/差额流水，不移动关账月旧流水）；日期更正同时检查**移出**的旧期间与**移入**的新期间（关账月内改到另一天也算移动旧流水）。 | 同左 + `date-corrections/create.ts`、`inventory/effective-date.ts` `documentSyncDates`、`business-date/change.ts` |
| P3D-12 | **并发语义（关账 vs 写入）**：关账与写入共用 `lockInventoryWriter` 全局锁 + 期间行 `FOR UPDATE`。写入先提交 → 关账的 pending 统计与快照包含它；关账先提交 → 写入看到 `closed` 并 409。因此关账快照不漏已提交流水、也不会事后被移动；失败 409 零写入（业务表回滚，仅 `operation_attempts` 留证据）。 | `commands.ts`、`guard.ts`、`posting.ts` |
| P3D-13 | **已废弃（被 P3D-17 取代）**：原「建单不拦」不再成立。t6 起关账月不能创建待确认入库/出库单，也不能把未入账单据业务日期改到关账月；确认/发货守卫（t2）保留为防御纵深（API 已不能经建单产生关账月 pending 单）。 | `inbound/create.ts`、`outbound/plans.ts`（t6 已改） |

证据（t2）：`npx tsx --test apps/api/tests/accounting-period-guard.test.ts` **9/9 pass**（确认/发货 409 + 库存指纹不变；撤销默认/显式关账月 409、显式开账月 200 且关账快照不变；数量更正同上；日期更正移出/月内/移入 409 零写入、重开后移动且再关快照 lineCount=0；调整/盘点 409 零写入、重开后允许；未入账改业务日期 409；三组并发关账 vs 确认/撤销/日期更正均保持一致：快照不漏已提交流水、旧流水要么先移出要么被 409）。规格见 `docs/P3_0D_SPEC.md` §5。

### P3-0d t3 追加：Web 会计期间页签（生效，实现口径）

| # | 决定（生效，t3 实现口径） | 落点 |
|---|---|---|
| P3D-14 | **入口为系统维护页签**：`/maintenance` 增加「会计期间」页签，不新增侧栏项、不新增路由；备份/健康页签默认行为不变（默认仍为「备份」）。月份列表 = `GET /accounting-periods?limit=24`，行内提供查看/关账/重开；详情展开在页签内（状态、待确认单号、关账记录按仓汇总）。 | `apps/web/src/features/accounting-periods/`、`features/maintenance/page.tsx` |
| P3D-15 | **界面用语**：状态用契约 `accountingPeriodStatusLabels`（开启/已关账）；关账产物在界面称「关账记录」「关账版本」，不使用 `UX_STANDARDS` §11.6 禁用词（含「快照」）；不展示内部 ID。关账/重开均二次确认：关账弹窗给出本次版本并说明影响，有待确认单据时改为拦截说明 + 单号表且确认禁用（不发请求）；重开必填原因（2–500 字）+ 勾选确认，未满足时确认禁用。 | 同左 |
| P3D-16 | **请求与失败口径**：关账/重开带 `Idempotency-Key`（同期间同动作会话内复用，成功后清除），请求期间按钮锁定，双击只发一次；409 分别显示「该期间已关账，无需重复关账」「该期间处于开启状态，没有可重开的关账记录」，422 显示服务端中文原因；成功/失败后失效期间列表与详情查询，选中期间保持。 | 同左 + `queries.ts`、`hooks/*` |

证据（t3）：`docs/P3_0D_SPEC.md` §8；提交见同批 t3 提交；`npm run build` **通过**（严格类型 + Web 构建）；`npm run check:preflight` **通过**（文案禁用词 0、设计 token 新增 0、裸 DOM title 0）；`npx playwright test tests/e2e/period-close.spec.ts` **4/4 passed**（首轮 3/4：antd 两字按钮自动插入空格的定位错误，修正 spec 后 4/4，见 `E2E_FLAKE_LEDGER` FL-12 备注）；受影响三 spec `maintenance-restore + maintenance + period-close` **13/13 passed**，在清理 4313/5176 残留 E2E 进程后连跑两次均通过（首两次因残留服务叠跑失败 ×2，登记 FL-12，环境项）；截图 `.local/evidence/p3-0d-period-close-{1440,1280}.png`（不进 Git）。

### P3-0d t6 + t5 追加：关账月建单守卫与收口（生效，实现/收口口径）

| # | 决定（生效） | 落点 |
|---|---|---|
| P3D-17 | **建单/改日期也拦（取代 P3D-13）**：入库创建、出库计划创建在 `validateBusinessDate` 之后、占号/任何 INSERT 之前调用 `assertPeriodsOpen`；解析后的业务日期（显式或默认今天）落在 closed 期间 → 409 `PERIOD_CLOSED`（`data.period`），**零写入（不占号、不落单据、不记编号计数）**；开放月/默认日期行为不变，重开后允许且失败请求不保存幂等结果（同键可重试成功）。未入账单据改业务日期沿用 t2 的 `business-date/change.ts` 守卫。**不改** t2 的入账/撤销/更正守卫代码。 | `inbound/create.ts`、`outbound/plans.ts`、t2 的 `accounting-periods/guard.ts`（复用） |
| P3D-18 | **测试与防御纵深**：t6 后 API 无法再建出关账月 pending 单，t2 的确认/发货 409 场景改为在测试中直写模拟「040 前存量数据」，断言不变；该守卫保留为升级/直接改库场景的最后一道闸。收口不改产品代码（仅文档/.dsh），避免产生新 SHA 后重跑 L3。 | `apps/api/tests/accounting-period-guard.test.ts`、`accounting-period-create-guard.test.ts` |
| P3D-19 | **P2-6 迁移号顺延**：039 已被 P3-0a/b 占用、040 已被 P3-0d 占用，P2-6 迁移号由「040/041」改为 **041**（下一号），批次表同步。 | `IMPLEMENTATION_PLAN` 批次表 |

收口结论：t4 独立验证 **verdict=pass**（HEAD `5873c2a`）；定向 API **16/16**；完整 L3（t4 在 `5873c2a` 执行一次）：`npm run test` **816/816 pass**、完整 E2E 主套件 **397/397（44.9m）** + 目录套件 **20/20（4.5m）**，flaky 0、两套件 exit 0；t5 仅改文档/.dsh，**不重跑同 SHA 的常规 L3**（纪律：同 SHA 同条件只允许一次），L0/构建见验收。t4 findings：AF-P3-0D-1 已修（本文档与规格口径）、AF-P3-0D-2/3/4 登记 `AUDIT_FINDINGS` 计划内（文案批 / Web 批）。**已按用户授权以 `--no-ff` 合并 master：merge `4bf50e0`（parents `c1d5a6e` + `c8cf3f8`），代码 HEAD `c8cf3f8`（产品代码 `5873c2a`），origin/master 同步 `4bf50e0`；合并后收尾在 `codex/p3-0d-closeout`（仅 docs/.dsh），不再合并 master。预览库：预览克隆 `maozhi_preview_ee33f6c8441a55c0` 已应用 040（备份 `.local/preview-before-040.sql`，本收尾批只读核对）；开发样本库 `maozhi_dev_sample` 仍停 031、升级需单独立项。** 验收见 [P3_0D_ACCEPTANCE.md](./archive/acceptance/P3_0D_ACCEPTANCE.md)。

## E2E 稳定性 P0 止血与证据/台账门槛（生效，2026-11-30 执行口径）

2026-11-30，E2E P0 止血批（分支 `codex/e2e-p0-hold`，起点 `master@9ad3385`，代码 HEAD `e939734`；前置 `dc04d72` 仅新增审计文档）按 [E2E_STABILITY_AUDIT.md](./archive/plans/E2E_STABILITY_AUDIT.md) §11 完成 P0-1…P0-4，并跑 W1 干净全量；验收见 [E2E_P0_ACCEPTANCE.md](./archive/acceptance/E2E_P0_ACCEPTANCE.md)，t6 独立复核 **pass**、单测 731/731。本条登记执行口径与**新增合并门槛**；跑测时机自 2026-11-30 起由「测试预检 L0/L1/L2/L3（生效）」取代，本条补充「跑时必须带什么证据、如何判定通过」，继续有效。**已于 2026-11-30 按用户授权以 `--no-ff` 合并 master：merge `5c9c638`（代码 HEAD `e939734`、收尾 `1f35f89`）；origin/master 同步 `5c9c638`；合并后收尾在 `codex/e2e-p0-closeout`（仅 docs/.dsh）。**

| # | 决定（2026-11-30 生效，执行口径） | 落点 |
|---|---|---|
| E2E-P0-1 | **失败证据强制留存**：主套件 `outputDir=.local/e2e-artifacts/main`，失败保留 trace/error-context/screenshot；JSON 报告 `.local/e2e-artifacts/report.json`；E2E API `LOG_LEVEL=info` 且 stdout/stderr 落 `e2e-api.log`。`.local/` 不进 Git。 | `playwright.config.ts`、`scripts/e2e-api.ts`、`docs/E2E_FLAKE_LEDGER.md` |
| E2E-P0-2 | **登录预算**：非鉴权 E2E 一律用服务级会话（`tests/e2e/session.ts` 直接调产品 `login()`，不产生 HTTP 登录）；单轮主套件 HTTP `/api/v1/auth/login` **≤6 次**；identity 与 workbench AuthGate 保留登录链路覆盖；**不提高 `httpLimit`**、不豁免限流。 | `tests/e2e/session.ts`、identity/outbound 等 spec、本台账 |
| E2E-P0-3 | **测试库回收与白名单**：e2e-api 启动按 `.local/e2e-database.json` 回收上次库 + sweep >120 min 的 `maozhi_test_*`/`maozhi_restore_*`；Playwright `globalTeardown` 正常结束删本轮库。MySQL 清理只允许 test/restore 与孤儿 `mr_*`，**绝不碰 `maozhi_dev`/`maozhi_dev_sample`/`maozhi_preview_*`**。本地 3307 实例调参（buffer 1 GB / redo 512 MB）由 `scripts/mysql/start.ps1` 模板维护。 | `scripts/mysql/test-database.ts`、`scripts/e2e-api.ts`、`scripts/e2e-teardown.ts`、`scripts/mysql/start.ps1` |
| E2E-P0-4 | **锁窗语义**：`useSubmitLock` 默认仍 500 ms 防连点；仅允许「动作结束应立即可再次操作」的交互显式传 `lockMs: 0`（当前仅批量粘贴），且按钮 `disabled` 必须与 loading/busy 同步，禁止用 loading 静默吞点击。 | `apps/web/src/components/form-protection/use-submit-lock.ts`、`features/scan-workbench/paste.tsx` |
| E2E-P0-5 | **合并门槛新增**（在「完整 test + 完整 E2E 各一次」之上）：①失败必须带 trace/error-context/API 日志；②首跑失败/重试通过必须登记 `docs/E2E_FLAKE_LEDGER.md`（首跑/重试/隔离/repeat5/证据）；③仅重试通过不算通过，禁止用 `retries` 刷绿、禁止提高 `httpLimit`、禁止固定 sleep/fixme 掩盖。 | `AGENTS.md`「验证与证据」、`docs/E2E_FLAKE_LEDGER.md` |
| E2E-P0-6 | **W1 口径**：1 worker；`retries:1` 仅在完整套件轮用 CLI 执行（配置默认仍 0，P1-2 未实施）；报告必须同时给首跑与重试后数字；本轮主套件 377/377、目录 20/20、登录 5、flaky 0。 | `docs/archive/acceptance/E2E_P0_ACCEPTANCE.md`、`docs/E2E_FLAKE_LEDGER.md` §3 |

规则：①本条只登记测试/环境基础设施与合并判定口径，不改业务语义、库存链路、接口/契约/迁移；②目录套件每例独立 API 实例与限流器，其 UI 登录不计入主套件 ≤6；③restore 演练产生的 `maozhi_restore_*` 在 <120 min 内保留为演练证据，超龄后由 sweep 回收；其对应 `mr_*` 账号暂不自动删除（已知 P1 残留，见 `AUDIT_FINDINGS`）；④P1-2…P1-5 未在本批实施，不得据 W1 宣称 P1 已完成；⑤本批已于 2026-11-30 按用户授权 `--no-ff` 合并 master（merge `5c9c638`）；此后若再改此口径，须按「分支与提交纪律」另开分支并重新登记。

证据：`docs/archive/acceptance/E2E_P0_ACCEPTANCE.md`；`.local/evidence/{p0-1-smoke,p0-2,p0-3,p0-4,w1}/`（不进 Git）。

## Web 加载态小批：路由/列表/详情/图表统一加载态（生效，实现口径；已合并 master；merge `89cb29e`）

**状态：生效（2026-11-29 实现；t2 独立验证通过并提 F1/F2，t5 修复 + F3 测试补强，t6 复核 pass、t7 最终评审 pass、t4 收口；原分支 `codex/web-loading-states`（起点 `master@9ad3385`），代码 HEAD `3ec9e13`；验收记录见 [WEB_LOADING_STATE_ACCEPTANCE.md](./archive/acceptance/WEB_LOADING_STATE_ACCEPTANCE.md)）。** 本批只改 Web 展示层加载态，不改接口/契约/迁移/库存/业务逻辑，不新增 UI 库。**2026-11-30 rebase：已 rebase 到 `master@62faf3a`（E2E P0 收尾；工作分支 `codex/loading-rebase-w1`，原分支备份 `codex/web-loading-states-pre-p0`），只解 docs/.dsh 冲突、产品代码零语义变化；提交号映射见验收记录 §3。** rebase 后 W1/R8 验证（t2）与独立复核（t3 **pass**）：主套件首跑 377 expected + 2 flaky / 0 unexpected（重试后 379/379）、目录 20/20、定向 9/9、登录 5、测试库 0；2 条 flaky 为 FL-09，**用户 2026-11-30 接受为环境 flaky（见 L-6）**。**已按用户授权以 `--no-ff` 合并 master：merge `89cb29e`（parents `62faf3a` + `3d35c62`），代码 HEAD `5c6fff4`、收口 `3d35c62`，origin/master 同步 `89cb29e`；合并后收尾在 `codex/loading-closeout`（仅 docs/.dsh）。** 决定如下（旧行不删；与 `VISUAL_SPEC` §10.1、`WEB_UX_SPEC` §4 的旧表述冲突处按本条实现口径为准）：


| # | 决定（2026-11-29 生效，实现口径） | 落点 |
|---|---|---|
| L-1 | **路由切换出页面骨架**：用 Umi 约定 `src/loading.tsx` 作为所有懒加载路由的 Suspense fallback；保留 ProLayout 头部与侧栏，内容区按 URL 出列表/详情/表单/工作台/登录骨架；骨架延迟 **120ms** 出现（快网不闪），`role=status` + `aria-busy="true"` + 「正在加载页面」。骨架期内容页让出内距、骨架自带宽 24，避免双内距/横跳 | `apps/web/src/loading.tsx`、`apps/web/src/components/loading/{route-kind,route-skeleton,primitives,copy}.ts(x)`、`apps/web/src/components/app-shell/style.css` |
| L-2 | **列表首载统一表内骨架，且与加载后列集合完全一致**：`ListTable` 新增 `skeleton` 模式复用真实列管线（`matchedSummary` 按 `productCodes` 过滤、ProTable `columnsState` 排序/固定列、`useColumnLayout` 宽度、选择/展开列），显示表头 + 6 行；`usePreferences.ready` 在服务端列偏好应用到 store 后的下一提交置真，未就绪不出骨架，消除 15→22→21 列重排；骨架期 `columnsState.onChange`、表头 resize/sort 不落盘并禁用指针交互，禁止骨架写回默认列。**取代 `LIST_UX_A_ACCEPTANCE`「首次加载为小 Spin」的旧口径** | `apps/web/src/components/BusinessList/table.tsx`、`results-content.tsx`、`use-list-columns.tsx`、`features/list-preferences/use-preferences.ts` |
| L-3 | **刷新/排序/翻页保留旧数据不变**：继续用 `keepPreviousData` 保留旧行，工具栏小 Spin 带 `role=status` 与「正在更新列表，暂显示上次结果」，shell `aria-busy=true`；不闪骨架、不清表、不整表遮罩 | `apps/web/src/components/BusinessList/table.tsx`、`docs/WEB_UX_SPEC.md` §4 |
| L-4 | **详情/表单与图表 fallback**：详情/表单用 `PageDataSkeleton`（detail=摘要字段+明细表、form=字段网格、plain=原 Skeleton，均带 status 语义）；图表懒加载 fallback 由 `null` 改为 `ChartLoading`（看板）与 `TrendPanel`/`TrendFallback`（工作台，保留卡片标题、280px 图表位与折叠「每日明细」占位，fallback 与加载后 section 同高 366px），不得以空白占位 | `apps/web/src/components/loading/page-data-skeleton.tsx`、`components/ui/chart-loading.tsx`、`features/workbench/{trend,trend-panel,page}.tsx`、`features/analysis/analysis-plot.tsx` |
| L-5 | **边界**：只用 antd `Skeleton`/`Spin` 与既有 token；不改 API/契约/迁移/库存/业务逻辑；不新增 UI 库；本批不合并 master（合并须用户确认） | 全批提交 `3fde3b6`/`cca7317`/`bf847e0`/`3ec9e13` |
| L-6 | **加载态批合并门槛例外（2026-11-30 用户确认，生效）**：W1/R8 主套件首跑 2 条 flaky（`list-ux-a-resize.spec.ts:50` 长任务 51/61ms，FL-09）按**已接受的环境 flaky**处理，不作为本批合并阻断项；依据：隔离 `--repeat-each=5` 分支 6/10、同机 master `62faf3a` 基线 3/10（更差），本批未改该 spec 与拖拽路径，失败证据（trace/error-context/截图/JSON 报告）完整并已登记 `E2E_FLAKE_LEDGER` FL-09。**例外只覆盖 FL-09 这一条性能阈值抖动**：失败必留证、禁止提高 `httpLimit`、禁止用 `retries` 冒充全绿、禁止 fixme/sleep 掩盖等规则不变；其他用例首跑失败仍按原门槛处理，不得援引本例外 | `docs/E2E_FLAKE_LEDGER.md` FL-09、`docs/WEB_LOADING_STATE_ACCEPTANCE.md` §5/§9、`docs/AUDIT_FINDINGS.md` AF-WLS-10 |


规则：①本条是实现口径登记，视觉口径以 `VISUAL_SPEC` §10.1、交互口径以 `WEB_UX_SPEC` §4 为准；②「首次加载为小 Spin」的历史验收记录保留但不再作为现状；③列偏好未就绪的短窗口只出 status 占位是「先稳定列再画骨架」的取舍，不视为白屏缺陷（t6/t7 非阻塞观察）；④L-6 为例外口径，仅覆盖 FL-09，不改变「失败必留证、仅重试通过不算通过、禁止用 retries 刷绿」的通用规则；⑤本批已按用户授权以 `--no-ff` 合并 master（merge `89cb29e`），推送与后续批次仍须用户确认；合并后收尾仅 docs/.dsh。

## 多货主 P2-3 实现批：036 自定义字段定义、字段 API 与基础资料第 7 页签（生效，实现口径）

**状态：生效（2026-11-30 实现；t2 独立验证判 failed（F1–F5），t5 修复批已关闭；t3 判 needs_revision（T3-1 阻塞/T3-4 低危），t7 已关闭并通过 t8 复核/t9 最终评审；t4 收口完成；已按用户授权以 `--no-ff` 合并 master：merge `e9b1152`，代码 HEAD `d651b5f`、收尾 `1df00e2`、origin/master 同步 `e9b1152`；合并后收尾在 `codex/p2-3-closeout`（仅 docs/.dsh）；验收记录见 [P2_3_ACCEPTANCE.md](./archive/acceptance/P2_3_ACCEPTANCE.md)）。** 本批按 `P2_SPEC` §3.4、`MASTER_DATA_SPEC` §14.4/§14.5、`MULTI_OWNER_SPEC` §12/§20.4 实现自定义字段**定义**与字段清单导出，不做字段值、动态表单与索引回填。决定如下（旧行不删；与规格冲突处按本条实现口径为准）：

| # | 决定（2026-11-30 生效，实现口径） | 落点 |
|---|---|---|
| P2-3-036 | **`custom_field_defs` 建表**：`id CHAR(36) PK DEFAULT (UUID())`、7 类固定 `object_type`、`field_key VARCHAR(40)`、`label VARCHAR(20)`、5 类 `data_type`、`unit VARCHAR(16) NULL`、`decimal_places TINYINT UNSIGNED NULL`、`required/searchable/exportable/active TINYINT(1)`、`options_json JSON NULL`、`sort_order INT`、`description VARCHAR(200) NULL`、时间戳；`UNIQUE(object_type,field_key)` + `custom_field_list(object_type,active,sort_order)`；CHECK 覆盖对象/字段键正则/数据类型/**数字小数位必须非空 0–6（非数字必须 NULL）**/非数字元数据/下拉选项/布尔标志；有定义时 down 拒绝（`guardedTables`） | `apps/api/migrations/036_custom_field_defs.{up,down}.sql`、`apps/api/src/db/migrate.ts`、`scripts/sql/verify-custom-field-defs.sql` |
| P2-3-API | **字段定义接口在既有 `/master`（与 `/master-data` 别名）前缀下**：`GET /master/custom-fields`（分页；筛选 objectType/dataType/status/keyword（标签或字段键）；默认按对象类型固定序 + `sort_order`）、`GET /master/custom-fields/export`（CSV，与列表筛选一致，中文表头/标签，不含 UUID/field_key）、`GET /master/custom-fields/:id`、`POST /master/custom-fields`、`PATCH /master/custom-fields/:id`。**无 DELETE**；`PATCH active=false` 只停用。对象类型/字段键/数据类型创建后不可改（显式改值 422 `CUSTOM_FIELD_OBJECT_IMMUTABLE`/`CUSTOM_FIELD_KEY_IMMUTABLE`/`CUSTOM_FIELD_TYPE_IMMUTABLE`）；单位/小数位仅数字（`CUSTOM_FIELD_NUMBER_META_ONLY`），下拉至少 1 项（`CUSTOM_FIELD_OPTIONS_REQUIRED`），非下拉不得带选项（`CUSTOM_FIELD_OPTIONS_ONLY_SELECT`）；重复键 422 `CUSTOM_FIELD_EXISTS`。契约只回 `options: string[]`（`options_json` 不出接口）。**不写对象表/字段值/索引** | `apps/api/src/features/custom-fields/{read,service,router,openapi,export}.ts`、`apps/api/src/features/master-data/{router,openapi}.ts`、`packages/contracts/src/custom-fields.ts`、`docs/api/*` |
| P2-3-审计 | **字段定义审计**：动作 `custom-field.create`/`custom-field.update`，`target_kind='custom-field'`（PATCH 也一致）；投影补 `objectType`/`fieldKey`/`dataType`/`options`/`description`，对象/类型显示中文、下拉选项以「、」连接；新增时可选空值不产生「未记录→未记录」摘要（**该去重仅限 custom-field，其他动作审计行为不变**） | `apps/api/src/features/audit/{route-target,changes}.ts`、`apps/api/tests/custom-fields.test.ts`、`apps/api/tests/audit-query.test.ts` |
| P2-3-T3 | **CSV 公式注入防护**：字段清单导出的文本单元格对齐 `web-exports/csv-writer`，以 `= + - @` 开头时加 `'` 前缀；标签/单位/下拉/说明等文本列全部防护，数字列（小数位/排序）不处理。**审计去重限定 custom-field**，避免改变全站审计摘要 | `apps/api/src/features/custom-fields/export.ts`、`apps/api/src/features/audit/changes.ts`、`apps/api/tests/{custom-fields,audit-query}.test.ts`、`tests/e2e/custom-fields.spec.ts` |
| P2-3-036-EXC | **036 up.sql 的范围例外（t4 登记，t10 合并后保留）**：t5 为 F4 将 `custom_field_decimal_ck` 改为数字 `decimal_places IS NOT NULL AND BETWEEN 0 AND 6`，只改这一行 CHECK；该路径不在 t5 派发 inScope（仅到 apps/api/src）。合并前 036 未应用到任何持久库，合并后随 merge `e9b1152` 进入 master；036 up/down/再 up 与验收 SQL 在独立临时库通过，`migrate.ts` checksum 未报「已变更或中断」，接受为例外 | `apps/api/migrations/036_custom_field_defs.up.sql`、`docs/AUDIT_FINDINGS.md` AF-P2-3-4、`docs/archive/acceptance/P2_3_ACCEPTANCE.md` §9 |
| P2-3-文案 | **字段键重复提示用「该对象下已存在相同键名」**：全站 `businessErrorText` 会把「字段」替换为「填写内容」，沿用规格里的「同名字段键」会在界面变成「同名填写内容键」；改文案既保留含义又不触发替换。`P2_SPEC` §3.4 同步为本条 | `apps/api/src/features/custom-fields/service.ts`、`docs/P2_SPEC.md` §3.4 |
| P2-3-展示 | **基础资料第 7 页签「字段配置」，不加路由/侧栏**：`/master-data?tab=custom-fields` 直达；页签用 `?tab=` 记状态（默认商品不写参），离开商品页签清 `view/productId`。列表 13 列、筛选 4 项、唯一主操作「新增字段」、工具栏「导出字段清单」（按当前筛选下载 CSV）、行内编辑/停用（二次确认）、空态；抽屉对象类型/字段键/数据类型编辑态只读并给原因，单位与小数位仅数字显示，下拉选项仅下拉显示且至少 1 项，启停/排序/说明；**可搜索本批只保存标记**，抽屉说明索引/筛选在后续批次；不新增侧栏项与路由 | `apps/web/src/features/master-data/{page,copy}.tsx`、`apps/web/src/features/master-data/custom-fields/*`、`tests/e2e/custom-fields.spec.ts` |
| P2-3-不做 | 不做字段值落库、动态表单、`custom_field_index`、可搜索筛选/回填、字段值导出与打印（P2-4/P2-5）；不做客户/仓库/车辆/联系人对象、按货主字段集；不写样本库 `maozhi_dev_sample`；不合并 master | — |

规则：①本条是实现口径登记，业务口径以 `P2_SPEC`/`MASTER_DATA_SPEC` §14.4/§14.5、`MULTI_OWNER_SPEC` §12/§20.4 为准；冲突处按本条（已实现且有证据）。②本批只启用 **036**；`IMPLEMENTATION_PLAN` 中 P2-4 仍为 037、P2-5 仍为 038。③字段定义是全局一套，不按货主拆分；`unit`/`decimal_places` 只影响显示与导出/打印格式，不参与库存、数量与校验分支。④审计动作 `custom-field.create`/`custom-field.update`，前值/后值入操作日志；停用写同一条 update 审计；PATCH 的 `target_kind` 必须为 `custom-field`，投影含对象类型/字段键/数据类型/下拉/说明。⑤t5 修复 F1–F5：导出字段清单 CSV、审计 target_kind/投影、036 数字 `decimal_places` 非空 CHECK、测试标题 6→7；导出与审计改动不触碰库存/单据。⑥t7 修复 T3-1/T3-4：CSV 文本列公式注入加 `'` 前缀；审计 before≠after 去重仅限 custom-field，其他动作保持原摘要行为。

## 多货主 P2-4 实现批：037 自定义字段值、按定义校验与 Web 动态字段（生效，实现口径）

**状态：生效（2026-11-30 实现；t4 评审 verdict=pass、t7 复核 pass；分支 `codex/multi-owner-p2-4`（起点 `master@04a3f72`）；**已按用户授权以 `--no-ff` 合并 master：merge `891cf36`（parents `04a3f72` + `793e936`），代码 HEAD `76ea66a`、收尾 `793e936`、origin/master 同步 `891cf36`；合并后收尾在 `codex/p2-4-closeout`（仅 docs/.dsh）**；合并说明覆盖用户 docs-only `388ba23`（PRODUCT_MASTER/DECISION_LOG/README/AGENTS）、代码链 `dc622a8`→`5f8e51f`→`969deec`→`76ea66a` 与收尾 `793e936`；验收记录见 [P2_4_ACCEPTANCE.md](./archive/acceptance/P2_4_ACCEPTANCE.md)）。** 本批按 `P2_SPEC` §3.5、`MASTER_DATA_SPEC` §14.4/§14.5、`MULTI_OWNER_SPEC` §12/§20.4 实现**字段值**（7 类对象动态表单、服务端校验、`custom_fields` 落库），不做索引/可搜索/回填/字段值导出（P2-5）。决定如下（旧行不删；与规格冲突处按本条实现口径为准）：

| # | 决定（2026-11-30 生效，实现口径） | 落点 |
|---|---|---|
| P2-4-037 | **7 类对象表加 `custom_fields JSON NULL`**：`inbound_receipts`/`inbound_lines`/`outbound_orders`/`outbound_lines`/`master_products`/`product_batches`/`master_owners`；无默认、无值存 NULL（读回 `{}`），不建索引/生成列、不回填历史值、不改库存/流水/状态列；down 在任一表 `JSON_LENGTH(custom_fields)>0` 时拒绝，空值可回退并再迁移 | `apps/api/migrations/037_custom_fields_values.{up,down}.sql`、`apps/api/src/db/migrate.ts`、`scripts/sql/verify-custom-fields-values.sql` |
| P2-4-API | **契约与校验**：`CustomFieldsValue` 为 `{fieldKey: 文本/数字/日期/下拉/布尔值}`；共享 `validateCustomFieldValues(definitions, input, previous)` 按定义校验（必填、数字 `decimal_places` 0–6、日期 `YYYY-MM-DD` 且日历合法、下拉命中 `options`、布尔、未知 key/停用 key 拒绝），停用字段 `previous` 历史值保留；文本 trim、上限 500 字符；空对象写 NULL、读取回 `{}`。API 错误统一 422 `CUSTOM_FIELD_VALUE_INVALID`（中文原因，`data.issues` 带字段键）。**写入口**：入库建单（主表+明细）、出库建计划/编辑（主表+明细）、商品/批次/货主建改；入库无编辑接口，确认/撤销/更正/扫码/发货/盘点不写字段值 | `packages/contracts/src/{custom-fields,inbound,outbound-plan,index,master-data,batches}.ts`、`apps/api/src/features/custom-fields/values.ts`、`features/{inbound,outbound,master-data,batches}/*` |
| P2-4-UPDATE | **更新语义**：省略 `customFields` 不改列；提交时按「启用字段整体替换」（必填须补齐、未提交的启用可选字段清空），停用字段旧值原样保留（历史只读）；`null` 目前按空对象处理（与契约注释的「null=不改」不一致，当前无消费者，登记 AF-P2-4-1 后续批统一，本批不改代码） | 同上 |
| P2-4-WEB | **Web 动态字段区**：共用 `features/custom-fields/*`（表单区/明细行字段/只读小节/停用历史）；接入入库/出库表单主表与明细行、商品/批次/货主抽屉、出库编辑回填、入库模板复制；详情主表「自定义字段」+ 明细字段（仅列有值行，放表格下方，不改列）；无定义或全停用整块不渲染、既有表格列结构不变；提交统一清空值（`customFieldPayload`）；数字显示单位/小数位、空值「—」、停用字段标「已停用」只读 | `apps/web/src/features/custom-fields/*`、`features/{inbound,outbound,master-data}/*`、`tests/e2e/custom-field-values.spec.ts` |
| P2-4-READ | **读模型**：详情与 `/api/v1/inbound`、`/api/v1/outbound`、`/master/products|owners|batches` 返回 `customFields`；**Web 入库列表行不返回字段值**（`webInboundRowSchema` 显式 `.omit({lines,corrections,customFields})`，保证列表 `rowTokens` 与选中导出重算同形；列表不展示字段值，P2-5 才做导出列），详情/API 列表仍返回值。t6/t7 修复 rowToken 恒 `EXPORT_VIEW_CHANGED` 回归 | `packages/contracts/src/web-list.ts`、`features/inbound/repository.ts`、`features/outbound/rows.ts`、`apps/api/tests/custom-field-values.test.ts`、`tests/e2e/{b6b-selection-sort,document-list-filters,web-exports}.spec.ts` |
| P2-4-不做 | 不做 `custom_field_index`、可搜索筛选、回填、字段值导出/打印勾选（P2-5/B9）；不做客户/仓库/车辆/联系人对象、按货主字段集、字段级权限/联动公式；不写样本库 `maozhi_dev_sample`；不合并 master | — |

规则：①本条是实现口径登记，业务口径以 `P2_SPEC` §3.5、`MASTER_DATA_SPEC` §14.4/§14.5、`MULTI_OWNER_SPEC` §12/§20.4 为准；冲突处按本条（已实现且有证据）。②本批只启用 **037**，P2-5 仍为 038；字段定义（036）不改。③字段值不参与库存、数量、流水、单据状态与报表口径；字段停用不删除、历史值只读。④t6 的 Web 列表读模型取舍：列表不返回字段值以保持 `rowTokens`/选中导出/详情三方一致，不视为详情丢值。⑤t4 非阻塞项见 `P2_4_ACCEPTANCE` §7 与 `AUDIT_FINDINGS` AF-P2-4-1/2（null 语义、导入+必填边界），本批不扩代码。⑥已按用户授权以 `--no-ff` 合并 master（merge `891cf36`，代码 HEAD `76ea66a`、收尾 `793e936`，origin/master 同步）；合并后收尾在 `codex/p2-4-closeout`（仅 docs/.dsh）。

## 多货主 P2-5 实现批：038 自定义字段索引/回填、按值筛选与导出列（生效，实现口径）

**状态：生效（2026-12-01 实现；分支 `codex/multi-owner-p2-5`（起点 `master@bf8d016`），代码 `b2a490b`（038/后端）→ `f299942`（Web 筛选/导出列）→ `6e2d679`（文案白名单）→ 收尾 `7add1f0`（验收/台账/`.dsh`）；t3 独立验证通过、t4 评审 verdict=pass、t6 修复 + t7 复核 pass；L3 完整 `npm run test` **782/782**、完整 `npm run test:e2e` 主套件 **387** + 目录套件 **20**（exit 0、无 retry）；**已按用户授权以 `--no-ff` 合并 master：merge `d9a031f`（parents `bf8d016` + `7add1f0`），代码 HEAD `6e2d679`、收尾 `7add1f0`、origin/master 同步 `d9a031f`；合并后收尾在 `codex/p2-5-closeout`（仅 docs/.dsh）**；合并说明覆盖 038、t6 文案白名单修复与三条非阻塞 AF；验收记录见 [P2_5_ACCEPTANCE.md](./archive/acceptance/P2_5_ACCEPTANCE.md)）。** 本批按 `P2_SPEC` §2.1 D/§3.4/§4.2/§4.3、`MASTER_DATA_SPEC` §14.4/§14.5、`MULTI_OWNER_SPEC` §12.3/§12.4 实现**索引 + 回填 + 按值筛选 + 字段值导出列**，不做 P2-6 导入与 B9 打印。决定如下（旧行不删；与规格冲突处按本条实现口径为准）：

| # | 决定（2026-12-01 生效，实现口径） | 落点 |
|---|---|---|
| P2-5-038 | **建 `custom_field_index` + `custom_field_index_jobs`**：索引主键 `(object_type,object_id,field_key)`，`value_text`(500)/`value_number DECIMAL(20,6)`/`value_date`/`value_bool` 四选一（CHECK：恰好一列非空），四类 `(object_type,field_key,value_*)` 查询索引；`object_id` = 对象表身份列（商品/批次/入出库行 UUID `id`，货主 `code`）。任务表一字段一行（`UNIQUE(object_type,field_key)`，`queued/running/succeeded/failed`、`total/processed/attempts/error/requested_by`）。两表都是派生数据，无库存语义；down 由 `migrate.ts` 的 `guardedTables` 守卫（有数据拒绝、空表可回退并再迁移） | `apps/api/migrations/038_custom_field_index.{up,down}.sql`、`apps/api/src/db/migrate.ts`、`scripts/sql/verify-custom-field-index.sql` |
| P2-5-INDEX | **只索引 `active+searchable`**：索引写入只经 `searchableDefinitions`（`active=1 AND searchable=1`）与回填 worker；7 类对象写入同事务`syncCustomFieldIndex`（先删该对象旧行再按当前可搜索字段写），停用/取消可搜索即删该字段索引行与任务行；无关编辑（改名/必填/排序）不重建索引；无值不建行（不写空字符串） | `apps/api/src/features/custom-fields/{index-store,backfill}.ts`、`features/inbound/create.ts`、`features/outbound/plans.ts`、`features/master-data/service.ts`、`features/batches/service.ts` |
| P2-5-BACKFILL | **回填任务语义**：启用可搜索（含停用后重新启用）自动排队；worker 一次一个任务，按对象表主键 keyset 分块（500 行/事务、`FOR UPDATE`）扫描 `custom_fields` 重建，`total/processed` 供进度、失败写中文 `error` 可重试；进程重启把 `running` 放回 `queued`（038 未应用的库跳过，不隐式迁移）；`GET /master/custom-fields/index-status` 给界面置灰/进度，`POST /master/custom-fields/{id}/backfill` 手动重试（running 409、不可搜索 422，写审计 `custom-field.backfill.retry`）；**回填完成前该字段不参与筛选**（422 带进度） | `features/custom-fields/{backfill,read,router,service,openapi}.ts`、`apps/api/src/server.ts`、`packages/contracts/src/custom-field-index.ts` |
| P2-5-FILTER | **列表按值筛选**：参数 `cf.<fieldKey>=值`（重复键取或），先由 controller 摘出再按原严格 schema 解析其余参数；只接受 `active+searchable` 且回填成功，未知/停用/未回填分别 422 `CUSTOM_FIELD_FILTER_UNKNOWN`/`CUSTOM_FIELD_NOT_SEARCHABLE`/`CUSTOM_FIELD_NOT_INDEXED`（失败消息提示重试），取值非法 422 `CUSTOM_FIELD_FILTER_INVALID`；匹配语义文本=包含（转义 `!%_`）、下拉命中选项、数字有限数、日期合法日历、布尔 `true/false/1/0/是/否`；生成 `EXISTS` 子查询 + 参数绑定，与既有 keyword/货主/仓库/状态/日期同一 WHERE；覆盖入库/出库列表与商品/货主/批次列表；行级对象无独立列表，不做行级筛选 | `apps/api/src/features/custom-fields/filter.ts`、`features/web-lists/{controller,inbound,outbound,query}.ts`、`features/master-data/{read,search-query}.ts`、`features/batches/read.ts` |
| P2-5-EXPORT | **导出列**：请求 `columns` 用 `custom:<fieldKey>`，只接受 `active+exportable`（否则 422 `EXPORT_COLUMNS`）；列标题取中文 `label`，值读对象表 `custom_fields`（不依赖是否可搜索），数字「值 单位」按 `decimal_places`、日期/下拉原样、布尔「是/否」、空值「—」；只对 inbound/outbound 的 `document_summary` 生效，命中行/其它列表带该列 422；`rowToken`/`viewToken` 仍按列表原样行（导出注入值不参与选中校验）；导出表头/预览/CSV/XLSX 不含字段键/UUID | `apps/api/src/features/custom-fields/export-columns.ts`、`features/web-exports/{job,generate,read,service}.ts` |
| P2-5-WEB | **Web 接入**：入/出库高级筛选抽屉「自定义字段」分组（只列 active；回填中/排队中置灰显示「回填中 x/y」、失败/待回填就地重试并轮询 `index-status`；已用条件标签用中文标签/布尔值、可单删、刷新保留 `cf.*`）；商品/批次/货主页签工具条「自定义字段 n」抽屉（不新增路由/侧栏）；入/出库导出抽屉「自定义字段（可导出）」勾选（追加 `custom:<fieldKey>`，命中明细导出不叠加）；5 个列表页接入，行级对象无入口 | `apps/web/src/features/{web-lists,master-data,web-exports,custom-fields}/*`、`tests/e2e/custom-field-search.spec.ts` |
| P2-5-不做 | 不做 P2-6 商品/批次 Excel 导入与自动创建预览、B9 打印/导出勾选、行级列表与行级筛选、客户/仓库/车辆/联系人对象、按货主字段集、字段级权限/联动公式；不写样本库 `maozhi_dev_sample`；不自行合并 master | — |

规则：①本条是实现口径登记，业务口径以 `P2_SPEC` §3.4/§4.2 C-D、`MASTER_DATA_SPEC` §14.4/§14.5、`MULTI_OWNER_SPEC` §12.3/§12.4 为准；冲突处按本条（已实现且有证据）。②本批只启用 **038**，字段定义（036）与字段值（037）不改。③索引/回填/筛选/导出列**不参与库存、数量、流水、单据状态与报表口径**；P2 期间库存零变化（迁移差 0、业务差 0）。④「可搜索」的接口语义是 `active+searchable` 且回填成功；`index-status` 目前仍返回 inactive 字段（Web 已过滤），登记 AF-P2-5-1。⑤t4 非阻塞项（inactive 过滤、停用与运行中回填窄竞态、数字上限 vs `DECIMAL(20,6)`）见验收 §7.2 与 `AUDIT_FINDINGS` AF-P2-5-1/2/3，本批不扩代码。⑥已按用户授权以 `--no-ff` 合并 master（merge `d9a031f`，代码 HEAD `6e2d679`、收尾 `7add1f0`，origin/master 同步）；合并后收尾在 `codex/p2-5-closeout`（仅 docs/.dsh）。

## 多货主 P2-6 实现批：048 商品/批次 Excel 导入（模板 → 预览 → 确认）（已按 FL-13 例外合并 master，2026-12-04）

**状态：已按用户批准的 FL-13 例外以 `--no-ff` 合并 master（2026-12-04；merge `c905df6e`，parents `1345725d` + `24e72236`，origin/master 同步 `c905df6e`；代码/L3 `da0d3c77`；分支 `codex/p2-6-master-import`，起点 `master@1345725d`；t1 `34c0344c` 规格/048 → t2 `9e37a4b8` API → t3 `750df2b2` Web → t4 needs_revision → t6 `da0d3c77` 修复 F1–F5 → t7 **pass** → t5 收口 → 合并 → t8 收尾 `codex/p2-6-closeout` 仅 docs/.dsh；未写样本库）。** 本批按 `P2_SPEC` §3.2/§3.3/§4、`MASTER_DATA_SPEC` §14.3/§14.6、`MULTI_OWNER_SPEC` §4.2/§4.4（Q11）实现**商品/批次 Excel 导入**：只建商品与批次主数据，不建单据、不动库存；口径如下（旧行不删；与旧表述冲突处按本条）：

| # | 决定（2026-12-04 开工，口径） | 落点 |
|---|---|---|
| P2-6-048 | **建 048 `master_import_jobs` + `master_import_rows`**：一次预览一个任务（`kind products/batches`、`file_name/file_hash`、`previewed/confirmed`、`total/valid/error`、`actor` FK、`expires_at`、`confirmed_at/result_json`）与逐行暂存（`row_no`、`action create/error`、`product_action create/reuse`、`message/warning`、`payload_json`、`outcome created/error`）；CHECK 保证计数守恒、确认完整性、JSON 合法、错误行有原因；行随任务级联删除；不建商品/批次外键；不改商品/批次既有结构、不写库存 | `apps/api/migrations/048_master_import_jobs.{up,down}.sql`、`apps/api/src/db/{migrate,master-import-migration}.ts`、`scripts/sql/verify-master-import.sql`、`apps/api/tests/master-import-migration.test.ts` |
| P2-6-FLOW | **两步式取代一次性导入**：`GET /master/import/:kind/template`（xlsx）、`POST /master/import/:kind/preview`（解析+校验，落 job/rows，零业务写入）、`POST /master/import/:kind/:jobId/confirm`（单事务落库预览通过行）；**删除 P2-1 的 `POST /master/products/import` 与 `ProductImportResult` 契约**（Web/测试同批改写），避免绕过预览的旁路；预览 24 小时过期、任务状态幂等（重复确认返回首次结果）、确认原子（任一通过行失效整笔 409 `MASTER_IMPORT_CONFLICT` 回滚、任务仍可重新预览） | `packages/contracts/src/master-import.ts`、`features/master-data/{router.ts,import/*}`、`apps/web/src/features/master-data/*` |
| P2-6-TPL | **模板列**：商品 = 货主/品名/规格/外部编码/商品分类/包装类型/包装颜色/扎带颜色/单位/备注 + `自定义字段：<标签>`（商品 active 字段，按 `sort_order,label`）；批次 = 货主/品名/规格/批号/生产日期/产地/备注 + 批次 active 字段；沿用旧别名（货主名称/型号/名称/分类/扣带颜色）；核心列/启用自定义字段列之外为未知列 422，不静默丢列；**同对象自定义字段标签重复 422**（要求先改标签，不猜）；**批次模板不含等级列**（`product_batches` 无等级存储，等级属单据行/桶层 P3-3/P3-2；出现等级列按未知列 422 并说明）；模板第二张「填表说明」工作表不参与解析 | `features/master-data/import/template.ts`、`packages/contracts/src/master-import.ts`、`P2_6_SPEC.md` §4 |
| P2-6-VALID | **逐行校验（预览）**：货主空/不存在/重名/停用；品名/规格空或超长；批次批号空/超长/同货主同商品重复（库内或文件内）；商品行同货主同品名同规格重复、外部编码重复（库内或文件内）、分类不存在/停用；商品/批次自定义字段按 P2-4 定义校验（必填、类型、小数位、日期、下拉、布尔、停用 key）；批次行商品停用报错，商品不存在且商品有必填自定义字段报错，否则预览确认后自动新建商品（Q11）；生产日期晚于今天只提示不阻断；文件级错误（扩展名/解析/2 MB/2000 行/表头/未知列/重复列/无数据行）整文件 422。错误行不阻塞正确行、不落库 | `features/master-data/import/{parse,preview}.ts`、`P2_6_SPEC.md` §5/§6 |
| P2-6-CONFIRM | **确认落库**：只重放预览 `action='create'` 行，按 `payload_json` 重新解析（不信任前端），走 `createMasterItem`/`createBatch`（自定义字段值与 `custom_field_index` 同事务）；行级 `outcome=created/error`、任务 `confirmed`、`result_json` 留证；**只新增不更新**（库内重复 SKU/批号是错误行）；确认失败整笔回滚、不写半批；job 级审计 `master.import` + 逐行 `master.create`/`product-batch.create`；三个端点 admin-only（operator 403，Web 隐藏入口） | `features/master-data/import/confirm.ts`、`features/batches/service.ts`、`features/custom-fields/{values,index-store}.ts`、`packages/contracts/src/audit-registry.ts` |
| P2-6-WEB | **Web（不新增路由/侧栏/权限点）**：商品页签「导入商品」、批次子视图「导入批次」；抽屉 = 下载模板 → 预览（统计 + 行级结论/原因/提示 + 导出错误行 CSV）→ 确认（二次确认「将新建 N 个商品/M 个批次」）→ 结果与刷新列表；错误行 CSV 前端生成（UTF-8 BOM，列 行号/货主/品名/规格/批号/原因，不含 UUID/内部键）；1440/1280 无整页横向滚动 | `apps/web/src/features/master-data/{product-table,batches/batch-table,import/*}`、`tests/e2e/master-import*.spec.ts` |
| P2-6-IMPORT-FIX | **导入健壮性实现口径（2026-12-04 t6，修 t4 F1–F5）**：①**超长只判本行**：货主/品名/规格 >200 时为逐行错误行，错误行展示值按契约上限截断，单行超长不得让整份文件预览/确认 422（其余行仍可确认）；②**重复判定统一含软删**：预览的同 SKU/外部编码判定与 034 唯一键、`assertProductIdentityFree` 同口径（**不过滤 `source_del_flag`**），命中软删/历史档案给可操作中文原因；批次导入自动建商品前先识别同货主同品名同规格的历史档案并判错误行，消除「预览 ready → 确认 409 → 重预览仍 ready」循环；③**CSV 物理行号**：`csv-parse` info 的 `lines` 反推记录起始行，空行/多行单元格不使行号偏移（xlsx 仍用 `row.number`）；④错误码补登 `MASTER_IMPORT_JOB_INVALID`（任务/结果 JSON 不完整）与 `MASTER_IMPORT_ROW_INVALID`（行自检，对外转 `MASTER_IMPORT_CONFLICT`）；⑤Web 预览/确认失败在抽屉内 Alert 直出服务端中文原文并给「重新预览」，不用统一 `RequestError` 文案；⑥并发两次确认同一任务不双写（自动化用例）。只改导入链路，不改其他业务 | `apps/api/src/features/master-data/import/{evaluate,parse,preview,confirm}.ts`、`apps/api/tests/master-import.test.ts`、`docs/P2_6_SPEC.md` §6/§9/§11/§13、`docs/MULTI_USER_SPEC.md` 权限矩阵 |
| P2-6-不做 | 不做期初/库存导入、单据导入、条码目录导入（P4-6）、货主/客户/仓库/车辆导入、商品/批次更新或合并、等级落库（P3-3/P3-2）、打印/导出勾选、行级对象、多租户/RBAC/审批、端侧页面；不写样本库 `maozhi_dev_sample`；不自行合并 master | — |

规则：①本条是开工口径登记，业务口径以 [P2_6_SPEC.md](P2_6_SPEC.md)、`P2_SPEC` §3.2/§3.3/§4、`MASTER_DATA_SPEC` §14.3/§14.6 为准；实现完成后如有差异再按实现批补登。②本批只占用 **048**，049 及以后未启用；046/047 结构语义不改。③导入只写商品/批次主数据与 048 导入元数据，**不写单据、不写库存/流水/桶、不改计量模式与单据状态**；验收用 `stock`/`stock_journal`/单据指纹前后相等证明。④「预览确认」替代 P2-1 一次性导入；P2-1-API 行内导入端点说明按本批取代。⑤Q11 的「按品名+规格+批号+等级自动创建」在本批落为「商品按货主+品名+规格自动新建、批次必填批号」，等级不参与（P2 无等级存储）。⑥t1 只交规格/048/文档；实现、评审、L3 与验收按 `P2_6_SPEC.md` §16 交接执行。⑦P2-6-IMPORT-FIX 是 t4 评审后的实现口径修订（t6），行级长度/软删重复/物理行号/错误码/Alert/并发用例以该行为准。⑧**t5 收口（2026-12-04）**：L3 代码 `da0d3c77`/运行 HEAD `e39b553a`——完整单测 **912/912 pass**、E2E **主 430/431（唯一失败为既有 FL-13 `corrections:192`，OPEN；隔离 repeat5 5/5 未复现）+ 目录 20/20**；**主套件非全绿，按纪律不宣称 L3 通过、不重跑同 SHA 全量**；048 已应用预览库、库存指纹 127/4637/1393.1562 不变；AF-P2-4-2 随导入模板含自定义字段列关闭（见 `AUDIT_FINDINGS`）。⑨**t8 合并后收尾（2026-12-04）**：用户批准以 **FL-13 例外**以 `--no-ff` 合并 master **merge `c905df6e`**（parents `1345725d` + `24e72236`，origin/master 同步 `c905df6e`）；合并后收尾 `codex/p2-6-closeout` 仅 docs/.dsh，不写代码、不再合并 master；**L3 未通过 ≠ FL-13 关闭，FL-13 保持 OPEN**（FL-11/13/14 均 OPEN；FL-15/16 已关闭）；下一批 P3-0e/P3-1/P3-2。

## P3-0a/b 库存真实性：039 流水业务日期、截止库存查询/导出与待确认清单（生效，实现口径；**已按授权合并 master：merge `8eee934`**）

**状态：生效（2026-12-01 实现；分支 `codex/inventory-asof`（起点 `master@d76cc12`），提交 `ccc7f61`（039 + 归属日写入/回填）→ `722c249`（截止库存 API/导出/待确认）→ `7e54b49`（Web 截止日查询抽屉）→ `a5071e3` + `614b2b2`（L3 收口）；t4 独立验证与评审 **verdict=pass**（无阻断；F1/F2/F3 medium、F4–F9 low）；t5 收口（L3/验收/台账/`.dsh`）；**已按用户授权以 `--no-ff` 合并 master：merge `8eee934`（parents `d76cc12` + `614b2b2`），代码 HEAD `614b2b2`，origin/master 同步 `8eee934`；合并后收尾在 `codex/p3-0-closeout`（仅 docs/.dsh）**；验收记录见 [P3_0_ACCEPTANCE.md](./archive/acceptance/P3_0_ACCEPTANCE.md)）。** 本批按用户 2026-11-30 确认的「库存导出必须支持截止日期、截止口径按业务日期、先做 P3-0a/b」方向实现；业务口径以本表为准（与旧表述冲突处按本条），旧行不删：

| # | 决定（2026-12-01 生效，实现口径） | 落点 |
|---|---|---|
| P3-0a-039 | **`stock_journal` 加派生归属日**：`effective_date DATE NOT NULL`（业务日期，含当天 23:59:59.999）+ `effective_date_source`（`business_date/operation/created_at`，无默认值）+ 索引 `(effective_date,warehouse_code,owner_code,product_code)`。回填：入库确认=入库单有效业务日期（有日期更正取最新）、出库确认=发货批次 `business_date`（同单日期更正优先，无批次回退出库单）、撤销/调整/盘点/`stock.correct`=操作上海日、历史来源=`source_row_json.create_time` 优先否则 `created_at` 上海日并标记 `created_at`。派生列可 down、再 up 同口径回填（含更正链）；不改数量/单据头/审计 | `apps/api/migrations/039_stock_journal_effective_date.{up,down}.sql`、`apps/api/src/db/migrate.ts` |
| P3-0a-WRITE | **所有库存写入同事务写归属日**：`inventory/effective-date.ts` 统一求值（确认类=单据/批次日期，其余=操作日；确认类缺业务日期回退 `created_at` 并标记）；`posting`/`stocktake-posting`/`discovery-posting` 写两列；`seed-history` 历史样本按 `create_time` 上海日标记推算。只写派生列，不改变任何库存数量、单据状态或审计事实 | `features/inventory/{effective-date,posting,stocktake-posting,discovery-posting}.ts`、`apps/api/src/db/seed-history.ts` |
| P3-0a-DATE-CORRECTION | **日期更正移动对应确认流水归属日**：只把该单据 `<kind>.confirm` 流水的 `effective_date` 移到最新有效业务日期（`effective_date_source='business_date'`），**不改数量、不改单据头/发货记录、不新增/删除流水**；撤销/更正/调整/盘点流水保留各自操作日。旧「日期更正不写库存流水」继续成立（不新增流水），新派生列例外；审计 after 增 `journalEffectiveDate/journalRows`。详见 `REPORT_SPEC` §11.3 | `apps/api/src/features/date-corrections/create.ts`、`features/inventory/effective-date.ts` |
| P3-0a-F1 | **已知边界（归 P3-0c）**：出库日期更正后**继续发货**时，运行时新批次流水取发货批次日期，而 039 回填/down-up 对同单所有 `outbound.confirm` 取「最新日期更正优先」；同单归属日可能不一致（实测 `live=[11-10,11-10,11-25]` vs 回填 `=[11-10,11-10,11-10]`）。仅影响派生归属日，不影响包/吨、`stock`、单据与审计；**本批不扩代码、不改 039 回填条件**，由 P3-0c 统一定「记到哪天」时一并处理 | `AUDIT_FINDINGS` AF-P3-0-1；`REPORT_SPEC` §11.3 |
| P3-0b-ASOF | **只读截止库存 `GET /api/v1/stock/as-of`**（Web 渠道）：只读 `stock_journal.effective_date<=date`（含当天 23:59:59.999）、`source_del_flag=0`、商品 `inventory_eligible=1`，按仓/货主/商品 SUM 包/吨（整数克），**不读 `stock` 当前值**，与现有库存/报表默认口径隔离；净额为零的格不返回；负数行 `negative=true`、响应 `negativeRows`；`cutoff=YYYY-MM-DDT23:59:59.999+08:00`。筛选 `warehouse/product` 为编码或名称包含、`owner` 为显式货主码（未知 422）；未指定货主包含全部货主（含停用），便于历史对账；未来日期 422 `STOCK_AS_OF_FUTURE`、非法日历日 422 | `packages/contracts/src/stock-as-of.ts`、`apps/api/src/features/stock/{as-of,as-of-controller,as-of-router,as-of-openapi}.ts` |
| P3-0b-PENDING | **待确认清单随截止查询返回**：入库 `posting_state='pending' AND status='pending'`、出库 `open/partially_shipped`，按有效业务日期（有日期更正取最新，否则 `business_date`）`<=` 截止日；出库待发量复用 `web-lists/outbound-actual` 的实发/更正口径（是**当前**未发量，不是截止日余额，低优先边界 AF-P3-0-3）；每类最多 200 条并给 `total/truncated`，数量不计入上方汇总；行给 `businessDate/effectiveBusinessDate`（后者对未入账单是预防字段，AF-P3-0-2） | `apps/api/src/features/stock/as-of.ts`、`packages/contracts/src/stock-as-of.ts` |
| P3-0b-EXPORT | **导出 `GET /api/v1/stock/as-of/export?format=xlsx|csv`**（缺省 xlsx，直接附件下载，非 web-exports 任务框架）：中文表头 仓库/货主/商品/包数/吨数/截止日/数据提示，只写名称与业务数量，不含仓库/货主/商品编码、内部 key 或 UUID；负数行标「负库存，需核对」，附合计行；超 `WEB_EXPORT_MAX_ROWS` 422 | `apps/api/src/features/stock/as-of-export.ts`、`features/web-exports/csv-writer.ts` |
| P3-0b-WEB | **库存页截止日查询抽屉**（不新增路由/侧栏）：默认今天自动查询；快捷今天/上月末/本月末（本月末未来时禁用并提示、日期选择器禁未来）；筛选仅点「查询」提交；汇总表仅名称与包/吨 + 合计行；`negativeRows>0` 显示警示与行内标记；待确认两张表含单号/有效日期/仓库/货主/包吨与截断提示、注明不计入汇总；XLSX/CSV 按最近查询条件直链下载并在抽屉内显示中文失败原因；1440/1280 无整页横滚 | `apps/web/src/features/stock/as-of-*`、`features/stock/workspace.tsx`、`tests/e2e/stock-as-of.spec.ts` |
| P3-0b-不做 | 不做 P3-0c 撤销/更正记到哪天与日期更正统一模式、P3-0d 关账/快照/重述、P3-0e 异常包台账/循环盘点、P2-6 导入、B9 打印、多用户/权限；不写样本库 `maozhi_dev_sample`；不在实现批合并 master | — |

规则：①本条是实现口径登记；业务口径以 `REPORT_SPEC` §11.3、`STOCK_PAGE_SPEC`「P3-0b 截止日查询抽屉」与用户确认方向为准，冲突处按本条（已实现且有证据）。②本批只启用 **039**；040 及以后未占用。③`effective_date` 是派生列，不参与库存键、数量、金额、当前库存、盘点差异与默认报表口径；P3 期间库存零变化（迁移差 0、业务差 0）。④日期更正只移动派生归属日；原「日期更正不写库存流水」的“不新增/删除流水、不改数量”继续有效。⑤F1 边界与其余 t4 非阻塞项见 `P3_0_ACCEPTANCE` §7 与 `AUDIT_FINDINGS` AF-P3-0-1…7，本批不扩代码。⑥**已按用户授权以 `--no-ff` 合并 master（merge `8eee934`，parents `d76cc12` + `614b2b2`，代码 HEAD `614b2b2`、origin/master 同步），合并后收尾在 `codex/p3-0-closeout`（仅 docs/.dsh）**；预览库 039 与样本库迁移须另按用户确认处理；FL-11 仍 OPEN，R10 L3 通过不等于 FL-11 解决。

## 多货主 P2-2 实现批：035 批次主数据、批次 API/契约与商品页签子视图（生效，实现口径）

**状态：生效（2026-11-29 实现；t2 独立验证 pass、t3 评审 pass、t4 收口；已按用户授权以 `--no-ff` 合并 master：merge `ed698d5`，代码 HEAD `917271e`、收口 `bd5d4c3`、origin/master 同步 `ed698d5`；合并后收尾在 `codex/multi-owner-p2-2-closeout`（仅 docs/.dsh）；验收记录见 [P2_2_ACCEPTANCE.md](./archive/acceptance/P2_2_ACCEPTANCE.md)）。** 本批按 `P2_SPEC` §3.3/§5、`MASTER_DATA_SPEC` §14.3/§14.6、`MULTI_OWNER_SPEC` §4.2 实现批次**主数据**，不碰库存、数量、计量模式与单据行结构。决定如下（旧行不删；与规格冲突处按本条实现口径为准）：

| # | 决定（2026-11-29 生效，实现口径） | 落点 |
|---|---|---|
| P2-2-035 | **`product_batches` 建表**：`id CHAR(36)`（`DEFAULT (UUID())` 主键）、`owner_code VARCHAR(80) NOT NULL`、`product_id CHAR(36) NOT NULL`、`batch_no VARCHAR(64) NOT NULL`、`production_date DATE NULL`、`origin_place VARCHAR(200) NULL`、`active TINYINT(1) NOT NULL DEFAULT 1 CHECK(active IN (0,1))`（即规格里的「状态」启用/停用，沿用主数据 `active` 惯例）、`memo VARCHAR(500) NULL`、`created_at`/`updated_at DATETIME(3)`；`UNIQUE(owner_code,product_id,batch_no)` 为批次身份；索引 `batch_product_list(product_id,active,batch_no)`、`batch_owner_list(owner_code,active,batch_no)`、`batch_production_date`。**不建 grade 列**（等级是批次属性但落单据行/桶层，属 P3-3/P3-2） | `apps/api/migrations/035_product_batches.{up,down}.sql`、`apps/api/src/db/migrate.ts`、`scripts/sql/verify-product-batches.sql` |
| P2-2-OWNER-FK | **货主必须等于商品货主，库层兜底**：035 给 `master_products` 增 `UNIQUE(owner_code,id)`，并让 `product_batches` 用复合外键 `(owner_code,product_id) → master_products(owner_code,id)`；服务端仍先校验并给中文 422 `BATCH_OWNER_MISMATCH`。`owner_code` 另有 `batch_owner_fk → master_owners(code)`。两外键均 `ON DELETE RESTRICT` | 同上 |
| P2-2-API | **批次接口在既有 `/master`（与 `/master-data` 别名）前缀下**：`GET /master/batches`（分页；筛选 owner/商品品名或规格/batchNo/生产日期区间/status；默认只看启用货主，显式 owner 可含停用）、`GET /master/batches/:id`、`POST /master/batches`（可选 `Idempotency-Key`）、`PATCH /master/batches/:id`。错误码：`BATCH_EXISTS`（同货主同商品批号重复 422）、`BATCH_OWNER_MISMATCH`（422）、`BATCH_PRODUCT_INACTIVE`（422）、`BATCH_PRODUCT_NOT_FOUND`（404）、`BATCH_OWNER_IMMUTABLE`/`BATCH_PRODUCT_IMMUTABLE`（422）、`BATCH_NOT_FOUND`（404）。**不提供物理删除**；`PATCH active=false` 只停用，历史可读、默认选择只取 `status=active`。P2 没有单据行 `batch_id`（P3-3 才落库），因此停用不设「进行中引用」拦截，也不写任何入库行/出库行/库存/流水 | `apps/api/src/features/batches/{read,service,router,openapi}.ts`、`apps/api/src/features/master-data/{router,openapi}.ts`、`packages/contracts/src/batches.ts`、`docs/api/*` |
| P2-2-展示 | **商品页签内「商品 / 批次」子视图，不加路由/侧栏**：`/master-data` 商品页签顶部用 antd `Segmented`（`商品`/`批次`）切换，query 记 `view=batches&productId=…`（刷新/直达保持）；商品行「批次」入口带该商品 `productId` 过滤。批次列表列＝货主/商品（品名·规格）/批号/生产日期/产地/等级/状态/备注/更新时间/操作；**等级列只作建议占位「—」**（tooltip 说明随单据行维护，P3-3），抽屉底部同样只列建议值，不写单据行、不存等级。抽屉：货主（必填，编辑态只读）、商品（必填，候选按货主过滤，编辑态只读，可「+ 新建商品」）、批号（必填）、生产日期（可空，晚于今天只提示不阻断）、产地、备注、状态；**不预选默认货主**；空态「该货主下暂无批次」 | `apps/web/src/features/master-data/products-view.tsx`、`apps/web/src/features/master-data/batches/*`、`apps/web/src/features/master-data/{page,product-table,select,use-master-options,copy}.ts(x)`、`tests/e2e/product-batches.spec.ts` |
| P2-2-不做 | 不做自定义字段/字段配置（P2-3）、单据行 `batch_id`/`grade`/件重与选批、批号弹确认（P3-3）、P3–P5/B9；不新增侧栏项与路由（商品页内子视图）；不写样本库 `maozhi_dev_sample`；不合并 master | — |

规则：①本条是实现口径登记，业务口径以 `P2_SPEC`/`MASTER_DATA_SPEC` §14.3/`MULTI_OWNER_SPEC` §4.2 为准；冲突处按本条（已实现且有证据）。②`035` 已被本批占用，`IMPLEMENTATION_PLAN` 中 P2-3 及以后的迁移编号顺延一位（仅规划文本，未启用任何迁移）。③批次停在主数据层：P2 的「等级建议候选」只是常量 + 占位，不建等级主数据表、不做白名单校验（D10）。

## 多货主 P2-1 实现批：034 商品/SKU 身份、商品 API/契约与 Web 商品页（生效，实现口径）

**状态：生效（2026-11-29 实现并验收，**已按用户授权以 `--no-ff` 合并 master**：merge `03c09e6`、代码 HEAD `e0f6a5a`、origin/master 同步 `03c09e6`；分支 `codex/multi-owner-p2-1`（起点 `master@67bba7e`），收口提交 `71fe969`；评审 t3 pass、二次复核 t8 pass、最终复核 t9 pass，验收记录见 [P2_1_ACCEPTANCE.md](./archive/acceptance/P2_1_ACCEPTANCE.md)，合并后收尾在 `codex/multi-owner-p2-1-closeout`）。** 本批先修 F1（`scripts/verify-owner-base.ts` 期望值表 + 参数化）作为 034 开工门禁，再做 034 迁移、商品 API/契约与 Web 商品页签；小程序/PDA 只改商品编码显示。决定如下（旧行不删；与 `P2_SPEC`/`MASTER_DATA_SPEC` §14.2 冲突处以本条实现口径为准）：

| # | 决定（2026-11-29 生效，实现口径） | 落点 |
|---|---|---|
| P2-1-SKU | **商品身份 = UUID**：`master_products.id CHAR(36)`（`DEFAULT (UUID())`，存量 `UUID()` 回填）为内部身份；`code` 降为内部兼容别名（新商品 `code = id`），历史外键/URL/报表继续可用。SKU 身份 `UNIQUE(owner_code,name,model)`；`external_code` 可空可改、非空时 `UNIQUE(owner_code,external_code)`；空串归一为 NULL。**商品不再手工编码**（C15 落地），新建必须显式选货主 + 品名 + 规格 | `apps/api/migrations/034_master_sku_identity.{up,down}.sql`、`db/product-identity-migration.ts`、`master-data/{service,read,fields,product-import,router}.ts`、`contracts/master-data.ts`、`P2_SPEC` §3.2/§4.3 |
| P2-1-034 | **存量回填与重复清单**：存量商品全部归默认货主并回填 UUID；「同货主同名同规格」**不自动合并**——preflight 先把分组写入 `product_sku_duplicate_report`（带主键，满足备份 baseline 稳定主键要求）再拒绝迁移，用户逐条处理后重跑；down 在「已有外部编码」或「商品挂非默认货主」时拒绝（`unit` 只影响展示，回退丢弃并记为已接受差异）。`model` 列保持可空以兼容 002 首次导入的历史行（空值不参与唯一键），新商品由 API/界面强制必填 | 同上 + `scripts/sql/verify-product-identity.sql` |
| P2-1-API | **商品接口口径**：`GET /master/products` 支持 owner（默认只看启用货主，显式可含停用）/UUID/外部编码/分类/包装/单位/状态筛选，排序 `created_at DESC,code`（UUID 不参与主序、新建商品在第一页、同毫秒用 code 兜底保证分页稳定）；`GET /master/products/:code` 同时接受 code 别名与 UUID；同货主同名同规格 422 `PRODUCT_SKU_EXISTS`、外部编码被占 422 `PRODUCT_EXTERNAL_CODE_EXISTS`（带占用商品名）、改货主 422 `PRODUCT_OWNER_IMMUTABLE`、改 ID 422 `PRODUCT_ID_IMMUTABLE`、显式清空规格 422 `PRODUCT_MODEL_REQUIRED`；新增 `POST /master/products/import`（xlsx/csv 整表上传，逐行中文报错并提交正确行，表头统一「商品分类/扎带颜色」、兼容旧「分类/扣带颜色」、未识别列 422 不静默丢列）；**该一次性导入端点已被 P2-6 取代**（模板/预览/确认两步式，见本文件「多货主 P2-6 实现批」P2-6-FLOW），路径与契约同批删除 | `master-data/{service,read,search-query,product-import,openapi}.ts`、`contracts/master-data.ts`、`docs/api/openapi.json` |
| P2-1-展示 | **内部 UUID 编码不展示**：界面、导出（含 XLSX）、打印与移动端一律不显示 UUID 形态的商品编码，历史人工编码作为辅助信息保留。唯一实现 `@wms/contracts/product-code`（`isInternalProductCode`/`productLabel`/`displayProductCode`），列表与导出经 `listCellText` 统一掩码；小程序 `utils/product-code.js`、PDA `ui/ProductLabel.kt` 为同规则副本（改动任一处须同步三处） | `packages/contracts/src/{product-code,list-display}.ts`、`apps/web/src/lib/product-label.ts` 与各处调用、`apps/miniapp/utils/{product-code,present}.js`、`apps/pda/.../ui/{ProductLabel,ScanScreen}.kt` |
| P2-1-不做 | 不做批次主数据（P2-2）、自定义字段/字段配置（P2-3）、单据行 `batch_id`/`grade`/件重与选批（P3-3）、P3–P5/B9；不新增侧栏项与路由（商品页签内扩展）；不写样本库 `maozhi_dev_sample`；不合并 master | — |

规则：①本条是实现口径登记，业务口径以 `P2_SPEC`/`MULTI_OWNER_SPEC`/`MASTER_DATA_SPEC` §14 为准；冲突处按本条（已实现且有证据）。②「商品编码」在报表/库存筛选输入框仍按用户输入回显（用户无法输入 UUID），彻底隐藏归 **P2-6** 全局引用重做，不在本批扩面。③三份同规则实现（TS/CJS/Kotlin）如需合并为单一来源，须另立决定，不在 P2-1 顺手改。

## B9 打印配置侧栏（C17 明确例外）与打印面板选项口径（生效，用户 2026-11-28 确认）

2026-11-28 用户确认 B9 打印配置的入口与打印面板选项默认值（来源 `.local/print-design.md`）。**状态：设计口径生效；B9 未开工，无代码、无迁移、无页面。** 本条同时消解设计收口批出现的两处文档冲突：①「不新增侧栏菜单、侧栏六组 15 项不变」只对**打印别名页签**成立，**打印配置页本身是新增侧栏入口**；②打印面板选项以用户确认的紧凑面板为准 = **默认折叠**（契约、文案与规格一律按「默认折叠」写，不得把选项区默认状态写成展开）。

| # | 决定 | 口径 | 落点 |
|---|---|---|---|
| B9-1 | **打印配置页新增侧栏入口，属 C17 明确例外** | 路由 `/print-config`；**B9 起总 33 条、侧栏 19 项**（2026-12-06 计数更正取代原「第 28 条 / 15→16」；P5-2 后基线 32 条/18 项；**P6-1 后为 35 条/21 项，见计数表**）。侧栏「资料与配置」组新增第 4 项（基础资料、条码目录、单据编号配置之后）。六组名称与顺序不变、仍「组 → 项」两级、不建三级菜单；不新增「打印中心」第二入口，打印记录并入本页。须随 B9 批实现并重跑侧栏 IA 回归（组顺序、组内顺序、折叠记忆、208/64 宽度、盘点角标不变）；未登记、未实现前不得重排侧栏 | `PAGE_REDESIGN_SPEC` §七末「页面清单与阶段归属」、`PRINT_SPEC` §10、`WEB_UX_SPEC` §1/§8.3、`PAGE_INVENTORY` §3/§4、`VISUAL_SPEC` §18、`MULTI_OWNER_SPEC` §20.7、§18 C17 |
| B9-2 | **打印面板选项区默认折叠** | 「显示选项」默认**折叠**，点它才展开「显示货主名称 / 显示收货方名称 / 份数」；展开后两个开关默认勾选、份数默认 1；每次打开都回到默认值，不记忆、不跨单据沿用（入库单只有「显示货主名称」，出库单两个都有）；模板不支持时该开关禁用或隐藏并说明「模板未支持」，不得「勾了没生效」 | `PRINT_SPEC` §5.0 第 2 条/§13-19、`WEB_UX_SPEC` §8.2、`VISUAL_SPEC` §18.2 |
| B9-3 | **旧句「侧栏六组 15 项不变」的适用范围** | 该句只是 P1 历史口径；2026-12-06 起 **17 项**、P5-2 后 **18 项**、**P6-1 后 20 项**、B9 起（P6-1 后基线）**21 项**（见「侧栏/路由计数口径更正」）。字段配置页签、打印别名页签都不各自新增侧栏项，仍走「基础资料 / 打印配置」页内页签；任何新文档写侧栏总数必须标阶段并以 `routes.ts` 重核 | `MULTI_OWNER_SPEC` §12.2/§18 C17/§20.7、`MASTER_DATA_SPEC` §1/§14.5、`P2_SPEC` §4.1、`WEB_UX_SPEC` §1.1 |

规则：①**新增侧栏项 = 改 IA = 必须登记本台账并重跑侧栏 IA 回归**，不得夹带重排、改名或合并；②打印配置页是 C17 的**唯一明确例外**，其余页面增强仍挂现有页内、不新增侧栏项；③打印面板选项默认折叠是用户确认值，实现批与接口文档按此口径，若用户改主意须回到本台账改行；④本条只改文档，`npm run build` 与既有验收不因本文档批改变；B9 实现前以**P6-1 后基线 34 条/20 项**为准（P5-2 后 32/18、P5-3 不变），不复用 15/27/30 旧数。

**与打印别名的关系**：打印别名页签本身不新增侧栏项（D7 原句本意保留），它挂在新增的打印配置页里；`MULTI_OWNER_SPEC` §20.7 已按本条改写，不再写「侧栏六组 15 项不变」。

## 多货主 P2 前设计收口：D1–D10（生效，用户 2026-11-28 确认）

2026-11-28 用户确认 P2 前的 10 项设计与业务边界决定（来源 `.local/multi-owner-design-decisions.md`）。**状态：业务条款自本条起生效；产品代码、接口、迁移、页面均未实现**——P1-1/P1-2/P1-3 已合并 master（分支 `codex/multi-owner-design-closeout` 起点 `b29d333`），P2 未开工。落地顺序固定为「先写规格（本批）→ 再开 P2 实现批」，P2 范围、字段与验收见 [P2_SPEC.md](P2_SPEC.md)，实现批次仍按 `MULTI_OWNER_SPEC` §15.2 的 P2-1…P2-6。与旧条款冲突处按本节执行，旧行不删、按 AGENTS「推翻旧决定」规则改写。

| # | 决定（用户 2026-11-28 确认） | 关键口径 | 落点 |
|---|---|---|---|
| D1 | **出库单一单一个货主** | `outbound_orders.owner_code` 保持单头货主，订单行货主继承单头，**不采用行级多货主**；一张出库单不能混两个货主，多货主送货拆成多张单。033 的「出库单头货主 NOT NULL」因此成立；纸单/拣货任务/打印模板都按单头货主匹配 | `MULTI_OWNER_SPEC` §20.1、§10.1、§15.7；`P1_3` 033 |
| D2 | **聚合层库存先不区分批次/等级** | 按包/吨的聚合层只按「货主 + 仓库 + 商品」记总数；批次/等级只在按件重的桶层（`stock_buckets`）区分；单据上可记批次/等级，但**不改变聚合层库存键**。已知限制：按包/吨的货不能按批次/等级查库存，需要批次库存时走按件重；以后要「所有库存按批次」须改库存键、盘点与报表，属更大改动，另立台账 | `MULTI_OWNER_SPEC` §20.2、§5.3、§5.4 |
| D3 | **入库单的「客户名称」= 货主** | 入库单没有独立的收货方核心字段，「客户」一律指来货方（货主）；打印/导出的显示开关，入库单只控制「显示货主名称」，出库单控制「显示货主名称 + 显示收货方名称」。**不新增入库收货方核心字段**；如以后确实需要，走自定义字段 | `MULTI_OWNER_SPEC` §20.3、§9.2、§12；`PRINT_SPEC`（B9 规格） |
| D4 | **自定义字段数字加单位/小数位** | 字段定义增加 `unit`、`decimal_places`，数字字段支持单位与精度；建议默认：旦数/纤度 dtex 2 位、孔数 0 位、回潮率/含油率/伸长率 % 1 位、强度 cN/dtex 1 位、长度 mm 0 位、色号/质检报告号文本。具体字段在字段配置页维护，**不写死**；查询/导出/打印按单位与小数位显示 | `MULTI_OWNER_SPEC` §20.4、§12.2、§12.4；`MASTER_DATA_SPEC` §14 |
| D5 | **货权转移首版不做** | 不建货权转移单；需要换货主时**撤销原单、重新录入**；与「首版不做调拨」一致，后续里程碑再评估（届时按 §1.3 只留口子） | `MULTI_OWNER_SPEC` §20.5、§1.2、§1.3 |
| D6 | **P2 前先做设计收口** | 先补设计再开发 P2，避免字段/表单返工。收口内容：①把 D1–D10 写入 `DECISION_LOG` 与 `MULTI_OWNER_SPEC`；②补 P2 页面规格（商品/SKU、批次/等级、自定义字段配置含单位/小数位、入出库表单字段）；③明确 P2 不做项与验收；④之后才开 P2 实现批。**收口未完成不得开 P2 编码** | 本批（`docs/P2_SPEC.md`、台账、规格） |
| D7 | **打印别名（按货主换对外叫法）** | 不改内部主数据，新增「打印别名」表 `print_aliases(owner_code, object_type, object_code, alias, enabled)`，唯一键 `(owner_code, object_type, object_code)`；对象先支持**仓库、客户、商品**（例：A 货主打印时，日日顺仓→帽子a库、商桥仓→龙山仓，其他货主仍用内部名）。配置位置 = **B9 打印配置页（`/print-config`，B9 起 33 条/19 项，P5-2 后 18 项；C17 明确例外，见「B9 打印配置侧栏」）的「打印别名」页签**；别名页签本身不另加侧栏项。影响范围**只限打印与「按模板导出 Excel」**：页面、库存、报表、数据导出仍用内部名。打印任务存 `display_snapshot`，历史补打用打印当时的别名快照，后来改别名不影响历史任务。模板必须使用「显示名」字段，模板写死内部名时别名不生效，**测试打印要能发现** | `MULTI_OWNER_SPEC` §20.7；`PRINT_SPEC`、打印配置页规格（B9 落地）；`P2` 不做，B9 落地 |
| D8 | **打印别名补充** | 同一货主的别名**不按客户再分**（一套到底）；批次号/等级**不做**别名（只做仓库/客户/商品）；商品/批次仍只要**一个外部编码**；别名支持 **Excel 批量导入**；单据编号**统一**，不按货主/仓库变；打印重量单位**统一 kg/吨**，不按货主切换 | `MULTI_OWNER_SPEC` §20.8；`PRINT_SPEC`、`NUMBERING_SPEC`（引用，不改编号规则） |
| D9 | **业务边界收口** | ①**入库单同样一单一个货主**，一车多货主拆单（与 D1 对称）；②**客户档案共用**：同一客户可从多个货主收货，不按货主建重复客户，不同货主对同一客户的打印叫法用别名解决；③**所有仓库对所有货主可选**，**不建「货主-仓库绑定」**，叫法差异用打印别名；④**自定义字段全局一套**，不按货主启用/隐藏、不建每货主独立字段集，用不到就留空 | `MULTI_OWNER_SPEC` §20.9、§2.6、§12.1；`MASTER_DATA_SPEC` §5/§6/§14 |
| D10 | **深度优化取舍** | ①**公定重量不做**，只按实际重量；②**批次质量状态/出库拦截不做**，批次只记批号/等级；③**货主库存对账单**用户要，**P5-2 规格已定收发对账文档（`/statements`，不含金额；待实现）**；带单价/其他费用的正式账单与每货主样式仍后置，属「计费」模块，不混进 P5-2 与仓储核心；④**库存预占不做**，库存只显示**可用量**，单操作员先用；⑤**等级**给标准建议（优等品/一等品/合格品/等外/协议品），允许自定义、不强制 | `MULTI_OWNER_SPEC` §20.10、§1.2、§4.2、§13.1；`MASTER_DATA_SPEC` §14；`P5_2_SPEC` §5/§9 |

**设计问题收敛结论（以下已定，不再反复问）**：①出库单/入库单都是一单一个货主；②聚合层库存不区分批次/等级，批次只在件重桶层；③入库「客户」= 货主，出库才有收货方；④自定义字段全局一套，数字字段有单位/小数位；⑤货权转移首版不做，撤销重录；⑥P2 前先做设计收口；⑦打印别名按货主、只覆盖仓库/客户/商品、只影响打印/模板 Excel、用快照、可批量导入；⑧客户共用、仓库全开、单据编号统一、打印单位统一、一个外部编码、商品暂不加「标准包重/包装方式」。

**范围与冻结**：本条只改文档，不改代码/契约/迁移/数据库/页面，不合并 master；`npm run test` / `npm run build` / E2E 的既有结果不因本文档批改变。P2 页面规格见 [P2_SPEC.md](P2_SPEC.md)；P2 验收与不做项在该文 §4/§5。D7/D8 的打印页面与交互细节由 `PRINT_SPEC` 与打印配置页规格承载（仅引用本节业务规则，不重复定义）。

## 测试分层与验证节奏（已废弃，2026-11-30 被「测试预检 L0/L1/L2/L3」取代）

> **已废弃（2026-11-30）**：跑测时机由「测试预检 L0/L1/L2/L3（生效）」取代；下表与规则保留为历史，不再作为跑测依据。

2026-11-28 用户确认按改动类型分层跑测试（来源 `.local/test-strategy.md`），**调整的只是「什么时候跑」，不删测试、不降覆盖**。本策略自下一批起执行；P1-3 t4 已跑过的完整套件结果继续作为该批证据。落点：`AGENTS.md`「验证与证据」「开发命令」。

| 时机 | 跑什么 |
|---|---|
| 每次提交/修复 | 定向单测 + `npm run build` + **受影响的 E2E** |
| 合并 master 前 | 完整 `npm run test` 与完整 `npm run test:e2e`（主套件 + 目录套件）**各一次** |
| 纯文档/文案批 | 旧词/链接/标题检查 + 构建；**不跑 E2E**，沿用上一轮完整证据并注明 HEAD |
| 迁移相关 | 加 up/down 演练、owner 空值/指纹检查、聚合差核对 |
| 夜间/发布前 | 完整单测 + 完整 E2E |

规则：

1. **不在同一批里重复跑完整 E2E**：验证成员先跑受影响 spec，合并前只跑一次全量；若验证后又改了产品代码，至少重跑受影响 E2E，再决定是否全量；
2. **文档-only 批不跑 E2E**：沿用上一轮完整证据，报告里写清 HEAD 与证据来源；
3. **全量失败先隔离复跑**：失败项与 owner/库存无关时记录抖动，不盲目重跑整轮；
4. **不为省时间砍覆盖**，只调整时机；
5. **合并前全量是硬门禁**，小修复阶段不重复全量。

旧做法「每次改一点就把完整 test + 完整 E2E 各跑一遍」自本条起不再要求；历史批次的验收数字继续有效，不改写。

## 多货主正式规格（生效，用户 2026-11-27 确认）

2026-11-27 用户要求把多货主模式写成正式规格并确认。产出 [MULTI_OWNER_SPEC.md](MULTI_OWNER_SPEC.md)，覆盖货主化（供应商表改货主表、界面不显示供应商）、货主内 SKU（名称+规格，UUID，编码可空可改）、批次/等级、计量模式按入库/出库行、聚合层与件重桶层并存、订单行锚点（行号+货主+商品 UUID+批次/等级）、条码按货主辅助（不产生库存、不做标签打印）、纸单/PDA 二选一互斥、独立拣货任务、纸单/PDA/小程序只提交选择与 Web 唯一实发确认、差异待复核、出入库字段、7 类对象自定义字段、老数据补默认货主、切换运行手册、五阶段约 30 批计划；Q1–Q22 已全部由用户 2026-11-27 确认并关闭。

状态：**生效（用户 2026-11-27 确认）**。规格条款已生效；产品代码、接口、迁移尚未实现（最高仍 031，下一号 032 未启用），本任务只改文档，不授权代码实施。用户 2026-11-27 确认：①纸单/PDA 二选一、小程序辅助纸单、纸单单不进 PDA、PDA 单不打印纸单；②独立拣货任务（生成→打印→勾选→提交，纸单由任务打印，勾选结果 Web 回录）；③件重精度 100 克（0.1kg），沿用现有 `%100`/`DECIMAL(12,4)`/CHECK，不新增克列、不为精度新增迁移；④旦数/孔数/光泽/色号等质量属性及生产线/生产厂全部自定义；⑤小程序有限写入，只对纸单提交发货选择，Web 确认才扣库存；⑥Q2/Q3/Q7/Q8/Q9/Q10/Q11/Q12/Q13/Q14/Q16/Q17/Q18/Q19/Q20/Q21/Q22 按建议关闭。旧规则按规格 §18 取代；实现前按 §18 同步修订 `AGENTS.md` 红线、`DOMAIN_RULES`、`README` 与各专项规格。

被取代/兼容旧行（保留不删，状态已按 AGENTS「推翻旧决定」规则改写，落到哪注明取代条目）：§1「入库只录包数与总吨数」（C1）、§3「商品编码手工不可重编」（C15）、「客户/供应商/仓库编码」（C3）、「客户/供应商收货送货档案」（C30）、§4「退货入库/出库类型可用」（Q2/C13）、「退货类型保留为分类」（Q2/C13）、§9「期初库存五字段」（C14，部分取代；切换窗口/停写按 §14.11/Q22）、§10「小程序只读」（C5/Q15）；兼容补充：§2「盘点锁仓含分批发货每次确认」（Q9：整仓锁 + 同仓串行）、§2「取样条码级标记」（C13：按货主隔离、`sample_marks` 由 B5c 建表）。

## 多货主 P1 文档就绪与 032 交付口径（生效，文档口径）

2026-11-27 用户确认多货主规格后，P1 文档就绪批（分支 `codex/multi-owner-doc-ready`，只改文档）按 [MULTI_OWNER_SPEC §18](MULTI_OWNER_SPEC.md) 把红线与专项规格对齐，并把 P1-1 的迁移 032 写成可实施规格 [P1_1_OWNER_BASE_SPEC.md](P1_1_OWNER_BASE_SPEC.md)；界面批另出 [P1_2_OWNER_FILTER_SPEC.md](P1_2_OWNER_FILTER_SPEC.md)。**状态：文档口径生效；产品代码、接口、迁移、页面均未实现（最高仍 031，下一号 032 未启用），本条不授权代码实施。** 台账同步行如下（旧行不删，状态按 AGENTS「推翻旧决定」规则改写）：

| # | 决定（2026-11-27 生效，按阶段落地） | 落点 |
|---|---|---|
| C1 | 入库按明细行二选一：按包/吨 或 按件重（逐件人工重量、100 克）；都不扫码、不用统一件重推算总重量。旧「入库只录包数和总吨数」**已废弃被取代** | `AGENTS.md` 红线、`DOMAIN_RULES` §1.2 |
| C3/C30 | 供应商表改货主表；界面、纸单、导出、错误提示零「供应商」；货主编码 `S`+4 位为**内部标识、界面不展示**（客户/仓库仍名称+编码辅助）；联系人 `party_type=owner` | `AGENTS.md`、`DOMAIN_RULES` §1.3、`MASTER_DATA_SPEC` §5/§6/§10、`NUMBERING_SPEC` §1/§3 |
| C4 | 批次/等级纳入首版（批次 = 货主+商品+批号，等级为批次属性）；序列号/件级/标签打印仍不做。旧「批次/序列号管理不做」**已修订** | `AGENTS.md`、`DOMAIN_RULES` §1.5/§8、`README` §4.1、`MASTER_DATA_SPEC` §2 |
| C5 | ~~小程序由「只读」改为「只读查询 + 仅对纸单提交发货选择」~~ **已废弃（2026-12-01，由 EP-1/EP-2 取代）**：小程序与 PDA 功能对等，可扫码/选件重桶并回传 Web，仍不确认、不扣库存。旧「小程序只读」更早已废弃 | `DEVICE_ENDPOINT_SPEC.md`、本台账「PDA/小程序端侧作业口径」 |
| C17 | 字段配置放「基础资料」第 7 个页签（`/master-data?tab=custom-fields`，P2），不建三级菜单；**当前 17 项（P3-0e）、P5-2 后 18、B9 起 19**（2026-12-06 计数更正）；**B9 明确例外**：打印配置页新增侧栏第 4 项（`/print-config`，C17 至今唯一例外，须登记台账并重跑 IA 回归，见「B9 打印配置侧栏」） | `MASTER_DATA_SPEC` §1、`WEB_UX_SPEC`/`PAGE_REDESIGN_SPEC`/`VISUAL_SPEC`/`UX_STANDARDS`（界面批）、`MULTI_OWNER_SPEC` §20.7 |
| C23 | 件重精度 100 克（0.1kg），界面 kg 显示 1 位小数，沿用 `%100`/`DECIMAL(12,4)`/016/025 CHECK，不新增克列、不为精度新增迁移 | `UX_STANDARDS`（kg 位数，界面批）、`AGENTS.md`、`MULTI_OWNER_SPEC` §5.1 |
| C25/C26/C27 | ~~纸单/PDA 建单二选一互斥；纸单单不进 PDA、PDA 单不打印纸单；通道只提交选择，唯一实发 = Web 逐行/逐桶录入并确认；小程序只辅助纸单~~ **已废弃（2026-12-01，由 EP-1/EP-2/EP-3 取代）**：没有扫码纸单；PDA/小程序功能对等，都能扫码/选件重桶；PDA 必须离线可用；两端仍只提交作业结果，Web 唯一实发 | `DEVICE_ENDPOINT_SPEC.md`、`AGENTS.md`、`DOMAIN_RULES` §5.3 |
| C15 | 商品改为 UUID 身份 + `external_code` 可空可改别名；旧「商品编码手工不可重编」**已废弃被取代**（P2 落地） | `MASTER_DATA_SPEC` §2、`NUMBERING_SPEC` §5 |
| C13 | `sample_marks` 当前不存在，B5c 建表时带 `owner_code`；本阶段不回填不造表 | `DOMAIN_RULES` §6.1、`MULTI_OWNER_SPEC` §7.7 |
| C2/C14/C24 | 老 ERP 历史单据仍不迁移、不承接；期初库存增加默认货主维度；切换运行手册按 §14.11（2 小时停写、对账失败回滚、用户签收） | `DOMAIN_RULES` §12、`CUTOVER_PLAN`（P5） |

**迁移 032 交付口径澄清（本规格登记，实施按此执行；如需变更须回到用户确认）**：

1. `master_owners` 沿用原 `master_suppliers.code` 作主键列名（与客户/仓库一致，对应 §2.3 字段表）；§2.2/§14.1 的「`supplier_code` 改名 `owner_code`」指**引用表**（`inbound_receipts`、`party_contacts`）的物理列，不是货主表主键列。
2. `stock` 的 `owner_code` 进入主键（`warehouse_code, owner_code, product_code, source_del_flag`），否则 P1-3 起新货主与默认货主同商品会撞行；`stock→stock_aggregate` 改名与 `product_id` 键仍按 §15 P3-1 实施。
3. `outbound_orders.owner_code` 在 032 先可空 + 回填默认货主 + 外键；**NOT NULL 收紧放到 P1-3 迁移 033**（Web 提供货主选择、API 强制后再收紧）；过渡期 P1-1 最小适配写默认货主，P1-3 删除该回退（Q21 的「不预选」在界面层与 P1-3 之后成立）。
4. 历史名称快照按单据类型区分：入库历史单 `owner_name_snapshot` 保留原供应商名称 + `legacy_supplier_code`；出库历史单原本无供应商字段，只回填迁移时默认货主名称作快照，界面不写「原供应商」。
5. 032 的回退（down）**不回退 `master_code_counters` 的 S 计数器**（沿用「号码不复用」），回滚演练报告须把该 1 行列为已接受差异；重跑 up 会得到新编码的默认货主。

范围与冻结：本条只改文档，不改代码/接口/契约/迁移/数据库/页面；`npm run test`、`npm run build` 与既有验收不因本文档批自动通过或作废。实施顺序按 §15 P1-1 → P1-5，032 规格见 `P1_1_OWNER_BASE_SPEC.md`。同步把 `MULTI_OWNER_SPEC` 的状态表述由「待合并」改为「已合并（master）、实现按 §15 分批」，业务条款一字未改。

**2026-11-27 t3 复核修复（R1/R2/R4/R8/R9，仍只改文档）**：P1_1 补全 `apps/api/src` **44 文件** stock/stock_journal 读写清单（38 直接 SQL + 6 写入口；`baseline.ts` 为 C 类只核对；逐项 owner 来源与改法，取消「约 16/20 文件」估算）；down 改为可执行 D1–D10（先恢复 `inbound.supplier_code` → 再删默认货主 → 再改回表名并重建 FK），条件 2 用 `legacy_code IS NULL` 区分新建货主、条件 5a/5b 拒绝默认货主联系人，统一拒绝口径并登记接受差异；契约 8 文件影响写入 P1_1 §2.4（Web 20 / E2E 16 spec + 2 helper 由 t5 写 P1_2，不重复）；032 放宽 `outbound_orders.customer_name` NULL 并定义存量不改写/显示「未填写客户」；登记 P1-3 迁移 033 收紧与过渡守卫 **G0–G5（方案 A：P1-1/P1-2 新单只允许默认货主 422，P1-3 先上线 G1 再放开）**（`MULTI_OWNER_SPEC` §15.7、P1_1 §3.6/§7.9）；P1-4 去掉盘点过滤、盘点留 P5-2；`IMPLEMENTATION_PLAN` 增 P1-1..P1-5 批次行（状态「文档就绪、待实现」）。未授权实现。

**2026-11-28 用户选 A：down 接受 `legacy_code` 内部标记差异（生效，文档口径）**：032 步骤 4a 把**迁移来源**货主（014 后新建、`legacy_code` 为空）的 `legacy_code` 回填为自身 `code`，作为迁移来源标记；该列只作内部标记，库存包/吨、单据、流水、金额、客户、日期、状态均不变，界面不展示、API/客户端不得写入。`migrateDown` 的 D1–D10 **不回退该列**，登记为 P1-1 down 的**第 4 项已接受差异**（前 3 项：`S` 计数器 +1、`customer_name` NULL→`''`、FK/索引物理名）；演练报告只写回填行数、不逐行，其余数据逐项一致。落点：`P1_1_OWNER_BASE_SPEC.md` §5.4/§5.2 要点/§7.7/§9.3、`MULTI_OWNER_SPEC` §14.8 与修订记录、`IMPLEMENTATION_PLAN` P1-1 行。旧条款不删，未授权实现。

**2026-11-28 六项界面/目录决定（生效，文档口径，用户确认）**：以下决定只落文档，代码/契约/迁移/页面未实现；落地按「文档批（t13 UI + t14 域/目录）→ P1-3/P1-4 → P4-6」推进，验收按本表口径，不再出现「待用户确认 A/B/C」残留。

| 编号 | 决定（用户 2026-11-28 确认） | 落点 |
|---|---|---|
| Q1 | 出库列表货主筛选：**货主进顶部快捷区（保持四项），车号移入高级筛选**；1280 单行、无整页横向滚动（选项 B） | `P1_2` §2/§9/§11 Q1、`WEB_UX_SPEC` §6.1、`PAGE_REDESIGN_SPEC` §六/九、`VISUAL_SPEC`（t13） |
| Q5 | 报表/看板/库龄：**顶部独立「货主」栏，快捷条件仍 3 项**，不破「其他页面最多三项」规则（选项 C） | `P1_2` §2/§9/§11 Q5、`WEB_UX_SPEC` §6.1/§14.2、`PAGE_REDESIGN_SPEC`、`VISUAL_SPEC`（t13） |
| Q2 | **不记忆「上次货主」**：默认全部货主，URL 显式携带 `owner` 才生效 | `P1_2` §3/§4、`WEB_UX_SPEC`（t13） |
| Q6 | 停用货主 URL：**允许显式带停用货主编码**（历史可查、标签「已停用」）；**默认仅查启用货主，候选默认不含停用**；下拉「显示停用货主」开关**只影响候选、不写 URL**；不启用停用开关参数 | `P1_2` §3/§12、`P1_1` §2.4（`web-list-query.ts` 只加 `owner`）、`WEB_UX_SPEC` §6.1、`UX_STANDARDS` §12.10（t13） |
| Q8 | 条码目录：**P1 保持单目录**（默认货主遗留目录，无货主选择器、`catalog_*` 不加 owner 维度）；**P4-6 再按货主整版导入** | `CATALOG_PAGE_SPEC` §1/§13、`MULTI_OWNER_SPEC` §7.2/§15.4、`MASTER_DATA_SPEC` §6/§11、`IMPLEMENTATION_PLAN` P1/P4 行、`P1_2` §11.1 Q8 |
| Q11 | 同名货主：**允许重名**（`name` 不唯一、`S`+4 编码唯一且内部不展示）；以「名称 + 默认联系人（姓名/电话）+ 地址/默认客户 + 状态」区分，候选不得回退编码；缺字段显示「—/历史未记录」 | `MASTER_DATA_SPEC` §6/§11/§12、`MULTI_OWNER_SPEC` §2.5、`P1_2`/`WEB_UX_SPEC`（t13） |

> 说明：Q1/Q5/Q2/Q6 的界面细则由 t13 写入 UI 文档，Q8/Q11 的域/目录口径由 t14 写入本表所列域文档；两批都只改 docs。旧「待用户确认」行保留在 `P1_2` 修订记录作历史，不删。

## 多货主 P1-3 实现批：G1 上线、放开 G0、033 收紧、G4 与货主页签（生效，实现口径）

**状态：生效（2026-11-28 实现并验收，已按用户授权以 `--no-ff` 合并 master：merge `580ee89`、代码 HEAD `6c509d9`、收口提交 `20c6433`，origin/master 同步 `580ee89`）。** 本批按派发合同固定顺序「先 G1 → 再放开 G0 → 同批 033」执行；产品代码、契约、迁移、Web 页面与测试已落地，E2E 与迁移演练证据见 [P1_3_ACCEPTANCE.md](./archive/acceptance/P1_3_ACCEPTANCE.md)。决定如下（旧行不删）：

| # | 决定（2026-11-28 生效） | 落点 |
|---|---|---|
| P1-3-G1 | **G1 盘点歧义守卫上线**：按「仓 + 商品」判定，创建盘点（本单范围商品）、继续录入（该行商品）、预览/回写（快照 + 发现行商品）先校验；同仓同商品「有库存货主数 > 1」或「多个货主库存行全为零、无法唯一确定货主」→ 422 `STOCKTAKE_OWNER_AMBIGUOUS`，中文消息与 `data.products` 列出受影响商品/货主（最多 3 个 + 总数）。盘点快照、账面差异核对与回写改为按商品解析唯一货主（有库存货主 > 唯一库存行货主 > 默认货主），不再整仓取单一 owner | `apps/api/src/features/stocktake/owner-guard.ts`、`create/save-reading/preview/discovery-validation/post`、`inventory/stocktake-posting.ts`、`inventory/discovery-posting.ts`；`MULTI_OWNER_SPEC` §15.7/`P1_1` §3.6 |
| P1-3-G0 | **放开 G0**：删除 `assertSelectableOwner`/`OWNER_NOT_SELECTABLE_UNTIL_P1_3` 与默认货主回退；入库新单接受全部启用货主；**出库新单契约新增必填 `ownerCode`，编辑不得改货主（422 `OWNER_NOT_EDITABLE`）**；`selectableForNewDocuments` 保留兼容但只过滤启用，不再只返回默认货主；corrections/lifecycle 的 `?? defaultOwner` 回退删除（033 后缺货主按数据完整性失败，不猜默认货主）；库存调整优先使用请求 `ownerCode`（`P1_1` §2.3 OA），未传时只接受「该仓该商品唯一库存行货主」：**多货主 → 422 `STOCK_ADJUST_OWNER_AMBIGUOUS`；无任何库存行 → 422 `STOCK_ADJUST_OWNER_REQUIRED`（中文「库存调整必须指定货主」），不再回退默认货主** | 契约 `outbound-plan.ts`/`inventory-posting.ts`；API `inbound/create`、`outbound/plans`、`master-data/{owners,search-query}`、`corrections/prepare`、`document-lifecycle/execute`、`stock/adjust`；Web 入库/出库新单与货主页签 |
| P1-3-033 | **迁移 033**：`outbound_orders.owner_code` 回填默认货主后收紧 `NOT NULL`（`owner_code` 空值 = 0、列 `is_nullable=NO`）；up 前置守卫要求默认货主唯一存在，否则拒绝迁移；down 只放宽可空、不删数据；032 down 的六条守卫继续拒绝非默认货主数据 | `apps/api/migrations/033_outbound_owner_required.{up,down}.sql`、`db/migrate.ts`、`db/owner-migration.ts`、`scripts/owner-base-checks.ts` |
| P1-3-G4 | **G4 货主停用守卫按该货主**：库存（有库存不能停用）与进行中入库/出库引用均按 `owner_code` 过滤，不按全货主合计；仓库停用仍按全仓全货主合计（`WAREHOUSE_HAS_STOCK`）。P1-1 已按此实现，本批补正向/负向测试证明 | `master-data/references.ts`（无代码改动）＋ `owner-p1-3.test.ts` |
| P1-3-UI | **货主页签与文案**：货主页签新增「默认客户/计量方式/拣货方式」列（编码仍不展示；默认客户显示名称，缺失「—」；计量「按包/吨/按件重」、拣货「扫码/手工」）；启用 F4 `ownerFilterCopy.inactiveEmpty`（所选货主全部停用且无数据时显示「该货主已停用，历史无记录」，仍可「查看全部货主」）；全站代码零「供应商」由 P1-2 达成，本批回归确认 | `master-data/{catalog-table,copy,fields}`、`master-data.ts`、`owner-filter/owner-state.tsx` |
| P1-3-不做 | 不做 P2/P3/P4/P5；不做 `stocktakes.owner_code` 与盘点按货主（原登记 P5-2，G1 那时移除；**2026-12-06 注：未纳入 P5-2 五项口径，顺延 P5-3/后续**）；不做 G5；**出库默认客户自动带出（`default_customer_code` 预填）未在本批 6 项内，留 P1-4/P5**；不改样本库、不合并 master | — |

**2026-11-28 t5 修复（O1/O2/T3-3，生效，实现口径）**：t2 独立验证提出 2 项非阻塞观察并由 t3 追加 1 项，本批修复：①**O1**：库存调整「多货主且未传 `ownerCode`」的业务校验统一为 **HTTP 422**（原先经 `ensure` 抛 409），`STOCK_ADJUST_OWNER_AMBIGUOUS` 中文原因不变；②**O2**：库存调整「该仓该商品无任何库存行且未传 `ownerCode`」不再回退默认货主，改为 **422 `STOCK_ADJUST_OWNER_REQUIRED`**（中文「库存调整必须指定货主」），与 P1-3「删除默认货主回退」一致；显式传 `ownerCode` 仍按所选货主入账；③**T3-3**：`scripts/sql/verify-owner-base.sql` §7.9 的「非默认货主库存必须为 0」改为历史/信息项（与 `scripts/verify-owner-base.ts` 的 informational 口径一致），G0 已放开后不再作为失败断言。落点：`apps/api/src/features/master-data/owners.ts`、`apps/api/src/features/stock/adjust.ts`、`apps/api/tests/owner-p1-3.test.ts`、`scripts/sql/verify-owner-base.sql`、本表与 `P1_1`/`P1_3_ACCEPTANCE`。旧行不删。

## Web 壳改用 ProLayout 官方 mix header（生效）

2026-11-27 用户确认：Web 壳改用 ProLayout 官方 mix header 渲染，删除自定义 `ContentLayout` 顶栏。具体为——Logo 进顶栏（官方 `headerTitleRender` 槽位，品牌标记 + 名称；`menuHeaderRender` 不是 mix 头部品牌入口，置 `false` 从源头关闭侧栏品牌）；侧栏从顶栏下方开始（`layout: 'mix'`）；`splitMenus` 关闭，侧栏保留六组及组内顺序；面包屑放进官方 header 内容槽位（`headerContentRender`），铃铛与账号放进官方 header 右侧槽位（`actionsRender` 与 `avatarProps`）；内容区不再有自写顶栏，只保留页面内距与标题前缀。吸顶与高度对齐由官方 header 承担（mix 布局本身启用 fixed header），高度仍为 48px，用官方 header 高度 token 固定，不另写替代容器。表头吸顶为后续批：`codex/web-header-sticky` 未合并，48px 视口偏移暂不生效，当前表格只使用 antd 表格自身滚动吸顶。

影响文件（实现批范围，不含路由/API/契约/迁移）：`apps/web/src/app.tsx`（`layout: 'mix'`、`splitMenus: false`、`fixSiderbar`/`fixedHeader`、header 48px 高度 token、`headerTitleRender`/`headerContentRender`/`actionsRender`/`avatarProps` 接线、`menuHeaderRender: false` 关闭侧栏品牌）、`apps/web/src/components/app-header/`（`index.tsx` 铃铛、`breadcrumbs.tsx` 面包屑、`style.css` 官方 header 样式）、`apps/web/src/components/app-shell/`（`index.tsx` 内容区、`style.css` 页面内距与标题前缀、`design-token-variables.tsx` `:root` 设计变量）、`apps/web/src/components/sidebar-menu/`（六组数据、折叠记忆与角标行为不变）。

受影响测试与回归口径见 [VISUAL_SPEC「内容区顶栏」](VISUAL_SPEC.md#内容区顶栏) 及其「壳改造影响面与回归口径」表：`tests/e2e/app-header.spec.ts`、`app-header-account.spec.ts`、`header-control-states.spec.ts`、`header-detail-geometry.ts`、`messages.spec.ts`、`messages-layout.spec.ts`、`sidebar-ia.spec.ts`、`outbound.spec.ts`、`not-found.spec.ts` 的顶栏定位由 `.content-header` 改为官方 header 容器；48px 高度、面包屑语义、账号与铃铛槽位、侧栏宽度与六组、无横向溢出等断言口径不变。UI 改版另需 1440×960 与 1280×800 截图（工作台、入库列表与详情、出库列表与详情五页，展开/折叠各一次，存 `.local/evidence/`）；本规格提交只改文档，不产出截图、不改代码与测试。

取代的旧表述：「Web 内容顶栏与导航」中「内容区增加 48px 顶栏，Logo 留在 208/64px 侧栏」、顶栏铺满侧栏右侧且面包屑首项左缘 = 侧栏右缘 + 24px、以及由自定义 `ContentLayout` 渲染顶栏的实现方式；顶栏 48px 高度、面包屑可访问语义（`aria-current`、可键盘聚焦）、账号按钮 ≤160px、铃铛未读角标、消息入口与详情返回规则继续生效。历史行不删。

## Web 侧栏信息架构（生效）

2026-11-27 用户确认侧栏 IA 修订，规格见 [WEB_UX_SPEC §1–1.4](WEB_UX_SPEC.md)（页面地图、六组、角标、消息入口、实现边界与验收口径）。侧栏固定六组、组名与组内顺序固定：总览（工作台、数据看板）／出入库作业（入库记录、出库列表）／库存（库存概览、库存盘点）／报表分析（出入库明细、月度汇总、周转率、库存库龄）／资料与配置（基础资料、条码目录、单据编号配置）／系统管理（操作记录、系统维护）。层级只到「组 → 项」；分组可折叠，默认全展开，展开状态按登录身份在浏览器本地记忆。组名只用文字（12px、辅助文字色、无图标），不作导航。

「库存盘点」菜单项在存在进行中盘点时显示数量角标：> 0 显示纯数字，0、加载中、读取失败均不显示；计数沿用现有工作台待办聚合，不新增接口。移除侧栏顶部由 `menuExtraRender` 注入的「进行中盘点（N）」单项；工作台页内「进行中盘点」待办卡保留，点击「库存盘点」仍进 `/stocktakes` 默认列表。

消息中心从侧栏移除，页头铃铛（`/messages`）为唯一入口，未读角标只在页头显示；`/messages` 路由、URL、页面、筛选、分页、轮询与面包屑「工作台 › 消息中心」不变，侧栏菜单渲染层不再附加消息未读角标。个人中心仍只从页头账号菜单进入。

范围与冻结：只改菜单渲染（含 `/messages` 的 `hideInMenu` 与分组所需元数据），不新增或删除路由，不改 path、component、URL、权限、API 契约、库存写链、页面内容，不动小程序与 PDA。同步修正 [WEB_UX_SPEC §1](WEB_UX_SPEC.md) 页面地图的三处旧路径：`/outbound` 由「出库工作台」更正为「出库列表」，`/stocktake` → `/stocktakes`，`/settings/numbering` → `/system/document-numbering`。

受影响 E2E 与回归口径见 WEB_UX_SPEC §1.4：`app-header-account.spec.ts`、`messages.spec.ts` 的侧栏未读角标断言改用页头 `header-unread-badge`；`app-header.spec.ts` 折叠态「进行中盘点」链接改为「库存盘点」菜单项；`stocktake.spec.ts` 的 `active-stocktakes` 直达详情改为菜单角标 + 进入列表；`stocktake-context.spec.ts`、`workbench-kpi-layout.spec.ts` 的工作台待办断言不变。实现批必须同步更新定位后跑相关专项与完整 E2E。

取代的旧表述：WEB_UX_SPEC §1 原平铺菜单与「出库工作台」、`/stocktake`、`/settings/numbering` 旧路径；`menuExtraRender` 顶部「进行中盘点（N）」入口。F06 条中「侧栏『盘点进行中』直达详情、以 `/stocktakes?status=counting` 为返回来源」的侧栏入口部分不再生效，工作台待办来源规则继续。`STOCKTAKE_SPEC` §2 同一句的侧栏入口描述待实现批同步修订一行；历史行不删。

## UI 组件与外部库引入规则（生效）

2026-11-27 用户确认，适用于 Web 视觉方案实施阶段。默认**不引入新的 UI 库、图表库或字体**，继续使用现有 antd 6.7、ProComponents、ECharts 6（已装）；颜色与间距只用 token。

antd 组件不够用时，按以下顺序评估（2026-11-27 修订：官方优先，自定义放最后）：

1. 官方 antd 6.7 + ProComponents 原生能力：layout/header/菜单/表格/表单等官方已有时直接使用，不得自写替代；
2. 成熟 UI 库 / 无样式库（Radix、Ark UI、React Aria、TanStack Table、dnd-kit 等）：只在官方能力不足时评估，须经用户批准并登记本台账；无样式库只提供交互与无障碍，视觉走本项目 token；专用库只解决一件事、限定使用范围；
3. 最后才自封装到 `apps/web/src/components/ui/`，全站复用；
4. 整套设计系统（MUI、Mantine、shadcn）：与 antd 视觉语言冲突、包体与维护成本最高，默认不混用。

例外流程（一次只引一个）：先出选型小报告（缺口、候选 2–3 个、成本/风险/主题/包体/许可证/维护活跃度）→ 用户拍板 → 登记本台账并同步修订 `AGENTS.md` 红线 → 统一封装后页面才可用，页面不得直接依赖第三方组件库 → 记录版本与升级责任。

查询与校验（2026-11-27 用户确认）：antd 本体能力优先用本地 `@ant-design/cli`（`antd info/demo/token --version 6.7.0`），仓库未安装时用 `npx --yes @ant-design/cli@<版本>`（与 antd 主版本匹配），改完运行 `antd lint`（同样可用 npx）；离线时以本地 `node_modules/antd` 类型与官方文档为准。ProComponents 优先读本地 `node_modules/@ant-design/pro-components/guidelines/`（当前 3.1.15-9），本地不够再查官方 `https://pro-components.antdigital.dev/llms-full.txt`，以本地类型为准。

图表：折线 / 曲线 / 柱状等复用现有 ECharts 封装；数据不足显示空状态，不画没有依据的趋势；图表需要新数据时接口**只增不改**，前端不重算业务数字（周转率、合计等以接口为准）。

范围与冻结：本条只约束 Web 组件与视觉实现；小程序、PDA 当前冻结，不因引入库而改动。本条不改变 F11 的实现范围；本提交为用户要求立即登记（2026-11-27），随 F11 分支提交，F11 收尾时在验收记录中注明。

取代的旧表述：`AGENTS.md` 原文「不引入新 UI 库/字体」的绝对表述，自本条起改为「默认不引入 + 例外流程」；「颜色与间距只用 token」不变。2026-11-27 再次修订：评估顺序由「组合现有 → 自封装 → 无样式/行为库 → 专用库 → 整套设计系统」改为「官方 antd/ProComponents → 成熟 UI 库/无样式库（经用户批准并登记）→ 最后自定义」，并明确官方已有 layout/header/菜单等能力时不得自写替代；旧第 1–3 步顺序不再生效，历史内容保留。

## F11 粘贴清点批量候选校验（生效）

2026-11-27 用户确认：粘贴清点的候选校验由「每候选 1 次 `GET /outbound/:id/scan-candidates`」改为批量端点 `POST /outbound/:id/scan-candidates/check`（outboundId 走路径，请求体为 `{ productCode, barcodes }`，每批 ≤100），响应逐条 `{ barcode, acceptable, reasonCode, reason }`，`items` 与请求等长同序、不合并不丢弃；原因码固定 5 个：`available` / `already_recorded` / `duplicate_in_request` / `not_in_order` / `bad_format`，中文原因沿用 §5.1 既有文案。逐条语义与旧逐条 GET 的精确命中结果等价，失败原因逐条可定位。

Web 200 条 = 2 批 = 2 请求（顺序发送、不并发），失败只重试该批、已返回结果的批次不重发；阈值：本机回环 200 条 ≤300 ms、50 条 ≤150 ms，请求数 ≤2 / ≤1，修前基线为 200 条 200 请求、0.80–0.87 s（见 [MEASUREMENT_F10_F12 §3](./archive/design/MEASUREMENT_F10_F12.md)）。

取代的旧表述：无。F04 的「Web 最多检查 200 条候选、有效行按每批最多 100 条顺序发送、失败只重试原批」原样保留，并扩展到校验批次；`GET /outbound/:id/scan-candidates` 保留（片段搜索 ≥4 字与翻页仍用它），不废弃、不改路径与语义、不做「仅内部」折叠。

保持不变：默认 JSON 限额 10 KiB 不放宽，批量校验端点**不加入** 256 KiB 白名单（F04 的入库与清点批量 POST 256 KiB 例外不变）；一次最多 200 条、候选每页 20 条、条码 ≤64、扫码写入/幂等/审计与库存规则、`frozen` 不新增写入均不变；无迁移（最高仍 031，下一号 032 未启用），不改库存写链与鉴权。

范围：只涵盖粘贴候选校验的读路径与传输方式；扫码记录写入、计入批量接口、逐条失败原因与 UI 三态文案不变。见 [OUTBOUND_FACT_SPEC §5.1「批量候选校验」](OUTBOUND_FACT_SPEC.md) 与「批量传输（F04）」；实现时同步改 `tests/e2e/scan-paste-retry.spec.ts` 拦截新端点。

## 常驻队长协作模式（生效）

2026-11-27 用户确认协作模式，登记为批次规则前置（先于 F11 粘贴清点批量候选校验实现）：主会话常驻当队长，只做只读核对、定计划、派发、汇总，不写产品代码；每批开工时新建团队，批后归档，团队成员每批都是新的执行上下文，不复用上一批成员（一批一队）。

取代的旧表述：`AGENTS.md`「会话边界与交接」原三条——「每个批次合并后新开会话」「不跨 3 个批次连续开发」「批次进行中不换会话」——自本条起不再生效，分别由「队长常驻」「一批一队」「队长每 3 批做一次交接刷新」取代。台账中历史上的「换新会话」「换新会话后停止」等分句只作当时执行记录保留，不是新批次的规则；历史行不删。

保持不变的四项：5 项只读核对（起点 commit 与分支、下一个迁移编号、批次表本批前置与不做项、台账相关「生效」决定、本批规格与最近验收）；「本批理解」须经用户确认后才动代码；合并与推送仍须用户确认；红线原文不变（不迁移历史单据/不承接未完成单据、扫码不参与库存、`frozen` 仅兼容历史且不得新增写入、不引入新 UI 库/字体且颜色与间距只用 token、不扩大本批范围）。

范围限协作约定：不改产品代码、接口契约、库存写链、鉴权、业务规格与迁移（最高仍 031，下一号 032 未启用）。提交纪律不变：工作落在 `codex/f11-paste-batch` 等 `codex/*` 分支，merge 与 push 仍由用户确认。见 `AGENTS.md`「会话边界与交接」与其文末修订记录（2026-11-27）。

## F10 备份基线指纹键集分页（生效）

备份逐表基线指纹由 `LIMIT 500 OFFSET n` 改为主键键集分页：单列主键用 `pk > ?`，复合主键用等价展开式 `(a > ?) OR (a = ? AND b > ?)`，每页仍 500 行（`RESTORE.fingerprintPage` 不变）。同一冻结数据的内容哈希、行序列化与表结构指纹必须逐字节不变，恢复核验继续比较同一 `content` 哈希；视图无主键，保留 OFFSET 兜底且不改变既有行为。

`LOCK TABLES ... READ` 覆盖 dump 与基线采集全程的语义、锁顺序、5 秒等待上限与释放时机不变；dump 命令与参数、恢复核验口径、任务/幂等/审计/失败重试/保留策略均不改。本批无迁移（最高仍 031，下一号 032 未使用），不改接口契约、库存写链、鉴权与 UI。

目标阈值（同机同日同驱动复测，确认后不放宽）：10 万行基线指纹 ≤1.2 s、备份总耗时与最大写等待 ≤1.8 s；5 万行 ≤0.7 s / ≤1.2 s / ≤1.2 s；基础档基线指纹与总耗时不高于修前 110%；5 万→10 万基线增长比 ≤2.5（修前 3.51）。若修后 10 万行仍未达硬指标，停止报告实际数字、成本与原因，不改一致性锁或拆备份。见 [OPS_PAGES_SPEC §7.7](OPS_PAGES_SPEC.md)。

## 审计 F08/F09 修复与 F14/F17 收口（生效）

盘点合计吨数改用合计口径的独立换算：合计可以超过单格 `DECIMAL(12,4)` 的 8 位整数吨上限，但仍须落在契约可表示的安全整数克内；单格四位小数、100 克精度与单格上限不放宽，发现行仍按整数克相加。见 [STOCKTAKE_SPEC「合计吨数口径」](STOCKTAKE_SPEC.md)。

通知扫描端到端：E2E 启动器与正式入口一样注入扫描回调，测试用仅监听 `127.0.0.1:4314` 的测试专用开关，按可配置间隔启动/停止通知轮次，证明「启动器时钟 → 扫描 → 角标」。生产启动、60 秒间隔与备份调度语义不变，控制口不进产品路由。见 [OPS_PAGES_SPEC §9](OPS_PAGES_SPEC.md)。

F14 文档披露：`AGENTS.md` 与 `README.md` 各补一句，说明 E2E 启动会建库、播种，正常结束删除临时库。F17 按既有决定关闭：普通点击先跳转再异步标读，修饰键保留浏览器原生动作，不改代码；见本台账 Layout D 条与 [OPS_PAGES_SPEC §9.3](OPS_PAGES_SPEC.md#93-接口页面健康)。

## Web 缺陷清理批 F06/F07/F13/F15（生效）

盘点列表的筛选、页码随 URL 恢复；单号与「查看」链接携带列表来源，详情返回恢复原筛选与页码。工作台待办与侧栏「盘点进行中」直达详情时同以 `/stocktakes?status=counting` 为返回来源；缺少来源回默认列表。见 STOCKTAKE_SPEC §3。

条码目录纳入统一登录门禁：匿名直达 `/catalog` 带目的地址跳转登录，登录后回原页；会话过期按同一路径恢复。服务端仍只做既有 Web 登录校验，不改渠道或鉴权语义。见 CATALOG_PAGE_SPEC §1。

404 兜底页保持独立结果态、不套管理侧栏，提供「返回工作台」与「登录」出口，不放业务菜单。见 PAGE_REDESIGN_SPEC 页面清单。

F15 经复核已在对象页改版满足（入库详情标题左侧 16px 线性图标、无底色、未放大），本批不改代码，只补 1440 验收证据并把审计条目标为已修。

## Layout D 第一批（生效）

单据编号先显示类别、今日下一号、未占用状态和刷新，再列固定规则。预览失败保留上次成功结果并提示错误。编号分配和历史单号沿用 NUMBERING_SPEC。

消息类型、阅读状态常显，筛选和页码随 URL 恢复。活动未读标题加粗，全部已读作用于全部活动未读。普通点击先打开目标，再异步标读，失败仍提示。修饰键保留浏览器原生行为。旧决定「普通点击成功标已读后跳」已废弃，由本条取代，见 OPS_PAGES_SPEC。

## 工作台信息密度与图表统一（生效）

用户确认工作台专用背景、两类 KPI 单位、待办展示上限、最近十条按对象分签和带符号合计，见 WORKBENCH_SPEC「工作台信息密度与图表统一」。四卡保留等宽等高、数值与单位左对齐。仅本页取代原 28px / 四位吨主读数、SVG 小趋势和空图隐藏轴的表现。工作台继续使用单聚合与 T1 收发色位。

待确认卡出库分项统计所有未完成出库，点击打开计划中筛选，ⓘ 明示统计与去向。待发货组保留原口径。

## 入库与出库列表筛选补全（生效）

原「顶部最多三项」与「只保留另一区已应用条件」对入出库已废弃，由本条取代。两页采用 WEB_UX_SPEC §6 与 PAGE_REDESIGN_SPEC 入出库工具栏规则。四个顶部条件与抽屉共用草稿、合并提交；快捷状态和抽屉条件同时生效。字面前缀、合并计数、单端上海日期、固定宽度和双宽验收均按上述规格。入库计数索引跟踪见 AUDIT_FINDINGS。

## AF-064 至 AF-069 回归验收口径（生效）

补充范围（生效）：用户批准修正同轮出库确认冒烟用例的列表定位。按完整单号搜索，等待对应列表请求成功后点击结果，保留确认、库存、流水及审计核验；该用例独立运行三次后再运行全量双套件。见[本批验收]()。

2026-11-22 确认两项验收条件。消息列表成功返回空集合时显示空态，读取失败后重试返回一条合成消息时显示表格及该条内容。发货商品列最小宽度为 200px，1280 视口实测 226px 符合规格；默认位置检查差异文字完整，表格可用空间不足时验证表内横滚。[消息规格 §9](OPS_PAGES_SPEC.md) · [发货明细规格 §8](B5C_SPEC.md)

## 新建表单草稿槽位（生效）

草稿批合并决定（2026-11-22，已履行）：用户确认草稿相关 E2E 26/26、单测 687/687，六项失败在原 master 上逐项复现，批准草稿批本地合并。当时要求推送前清零 AF-064 至 AF-069，该前置条件已由本页上方批次完成，用户授权的交付范围为本地合并。见 [Web 交互规格 §10.5](WEB_UX_SPEC.md#105-新建表单草稿槽位) 与[草稿批验收]()。

入库登记与出库新建计划采用 WEB_UX_SPEC §10.5。每个身份每种新单只有一个版本化本地槽位，复制首次编辑后保存来源单号。普通新建兼容旧普通草稿。离开前补写，失败保留原生保护；超过 30 天只提示，跨标签后写覆盖并提示载入最新。

## Web 内容顶栏与导航（生效）

顶栏面包屑位置固定（原生效；2026-11-27 起被「Web 壳改用 ProLayout 官方 mix header」取代）：各页面的首项文字左缘取侧栏实际右缘 + 24px，展开为 232px，折叠为 88px。顶栏占满侧栏右侧。标题前缀只用于页面标题行，宽屏详情正文独立居中。见 [VISUAL_SPEC「内容区顶栏」](VISUAL_SPEC.md#内容区顶栏)。mix 布局下顶栏横跨整行、面包屑位于顶栏 Logo 之后，不再取侧栏右缘 + 24px；48px 高度保留。

侧栏折叠时显示品牌标记及导航图标，盘点快捷入口保留目标和计数提示。原「详情返回提示在箭头右侧」已废弃，由下条的下方提示取代。

顶栏与详情补修：原「面包屑首项和可见标题文字共用内距，双宽及两种侧栏状态误差 ≤1px」已废弃，由「侧栏右缘 + 24px」取代。其余决定生效。箭头仅自身向前偏移，右缘距单号 ≥8px，悬停满 300ms 向下显示提示。账号按钮整体 ≤160px，完整姓名可通过提示读取。铃铛承载右上小号角标。关键信息第二行随实际项数等分；出库关键信息区上下内距各 8px，沿用三行单的首屏验收线。对象时间线空态为「暂无操作记录」。见 VISUAL_SPEC「内容区顶栏」、PAGE_REDESIGN_SPEC「详情关键信息」与 AUDIT_PAGE_SPEC。（其中「侧栏右缘 + 24px」的顶栏几何已于 2026-11-27 由「Web 壳改用 ProLayout 官方 mix header」取代；账号、铃铛、详情返回与关键信息规则继续生效。）

内容区增加 48px 顶栏，Logo 留在 208/64px 侧栏（2026-11-27 起被「Web 壳改用 ProLayout 官方 mix header」取代：顶栏改由官方 mix header 渲染，Logo 进顶栏，48px 高度不变）。原「面包屑与页题左缘对齐」已废弃，由「侧栏右缘 + 24px」取代。末段标识当前页。详情箭头与面包屑恢复同一份列表来源，侧栏打开默认列表。消息计数沿用 B8c。账号入口按显示名、登录用户名的顺序取值。个人信息、修改密码、登录设备和退出使用固定文案；改密定位原密码框，登录设备定位标题。旧设计计划中“不新设顶栏高度”的约定已废弃，由本条取代。见 VISUAL_SPEC「内容区顶栏」及 OPS_PAGES_SPEC §8。

## 入出库列表序号与展示列偏好（生效）

入出库单号之后默认显示序号，宽度及最小宽度均为 56px，允许隐藏、调宽及变更固定位置。按当前结果页及页内行序计算。列定义声明的最小宽度优先；原统一 80px 下限对显式声明最小宽度的列已废弃，由此规则取代。仅在列定义中存在的展示键按身份及列表在当前浏览器保存，命名视图可恢复这些设置。查询、导出及接口字段继续使用既有契约。见 WEB_UX_SPEC §9、PAGE_REDESIGN_SPEC「入出库列表序号」。

沿用 U05 的 1280 首屏待发与状态可见要求。序号显示时，出库表视口可从两侧现有留白各使用最多 16px，以保留老列宽度及固定区。

## Layout C 出库计划新建与编辑（生效）

出库新建计划沿用入库的下拉建档方式，客户、仓库和商品在面板底部建档并回填当前字段或行。新建与编辑共用「单据备注（选填）」标签，车牌必填。见 PAGE_REDESIGN_SPEC「Layout C 出库计划新建与编辑」。

页头、单据信息、原序计划行、吸底合计与提交依次呈现。新建支持同商品多行，已有计划固定原行。计划中锁定客户、仓库、商品及计划数量，部分发货可修改原行计划量，输入旁列出同一版本的有效已发与待发。合计逐行汇总整数包和整数克，标明「计划合计（不扣库）」。发货行内及确认弹窗统一按包、吨各自差异着色，欠发使用普通文字色，溢发使用警示色。原 OUTBOUND_FACT_SPEC §8 差异配色已废弃，由本条取代。

## AF-062 / AF-063（生效）

自 2026-11-22，看板以每日有效入库和有效出库克数各取绝对值后相加作为吞吐量，只按吞吐量着色。净额保留库存方向。已知日 Tooltip 按吞吐量、入库、出库、净额依次展示。分位、零值与不可核验起点沿用原规则。业务页和全局通知仅展示中文错误及原有恢复动作，诊断信息仅限登录审计详情的原始数据区。[热力图规格](VISUAL_SPEC.md) · [错误规范](UX_STANDARDS.md)

## 出库详情对象页 U07（生效）

出库详情采用单栏六区：身份、关键信息、逐行明细、单据操作与发货批次、双折叠查询、审计。原始状态与进度分别显示计划中｜待发货、部分发货｜部分已发、已出库｜已发清、已短关｜已终结、已作废｜未出库。已撤销和历史各用单标签，支持焦点与悬停提示。部分发货在标签下读当前待发，短关读关闭时未发快照。表尾为计划合计（不扣库）。吸底入口仅对当前可发货单打开逐行录入，原二次确认、三套纠错资格、库存写入链路继续生效。发货记录内保留唯一打印占位。双折叠总高上限 78px，最近三条审计使用 160px 时间列。

## Layout C 出库详情 U07（原布局已废弃，由出库详情对象页取代；发货规则继续生效）

出库详情以人工本次实发为唯一发货依据。行内填写溢发原因，二次确认复核，本次合计与原单余额分开。批次展开与终结回执使用现有证据，三套纠错资格分别判定。审计置底并在发货成功后刷新。详见 PAGE_REDESIGN_SPEC 的 U07 章节。B5c 原有发货事务、幂等与库存规则继续生效。

## Layout B 出库列表 U05（生效）

原出库三项快捷条件已废弃，由「入库与出库列表筛选补全」取代。按客户、计划、已发、待发优先展示，包吨同行组内分两行。待发逐计划行、逐单位截零后汇总，短关后归零。计划中与部分发货仅导航到详情核对实发。历史来源与历史状态只读，建单人取建计划证据。列设置和导出保留各自的字段顺序及数值单位。见 PAGE_REDESIGN_SPEC「Layout B 出库列表 U05」。

## 主数据下拉选项行（生效）

所有 MasterSelect 目录和车辆联想共用四个列位，依次为名称、编码、型号、复制。空值保留列位。分类只显示名称与编码；车辆使用车牌、空编码、司机姓名，复制车牌。字段截断才提示全文，键盘复制沿用 F2。尺寸与对齐见 UX_STANDARDS §12.9。

## 入出库列固定偏好（生效）

原强制恢复单号、状态与操作固定位置的规则已废弃，由用户列偏好取代。首次与全列重置使用页面默认位置。固定位置缺失沿用定义，显式空值表示取消固定，左右值表示指定位置；视图采用相同语义。单号和操作必须可见，使用 ProTable 的单列复选框禁用配置，允许调整固定位置。见 WEB_UX_SPEC §9 与 PAGE_REDESIGN_SPEC 的入库列表规则。

## 冻结列原生阴影（生效）

入库列表使用项目安装的 Ant Design v6 表格原生冻结阴影。可横滚时，最左仅右侧、中间两侧、最右仅左侧；所有可见列能完整放下时两侧都无阴影。表头与表身按用户实际固定分组显示同一边界。见 PAGE_REDESIGN_SPEC 的 U04/U05。

## 入库列表状态列与固定列（状态规则生效，原阴影覆盖已废弃）

仅入库列表用两列短标签分别表达原始状态与入账结果。两列重复展示「已作废（未入账）」的旧展示已废弃，由「已作废」与「未入账」取代。未知原始值与明确的历史状态分开。默认各宽 120px，悬停和键盘聚焦均能读完整说明。原自定义阴影及「可横滚但停在最左时两侧无阴影」已废弃，由「冻结列原生阴影」取代。筛选、统计、导出及详情沿用已有口径。

## 入库列表工具栏（生效）

仅入库改用页内工具栏；查询卡片和常显视图编辑控件已废弃，由菜单与命名弹窗取代。视图不保存页码，应用后从第一页核对。随货单号、车号、登记人默认显示的旧决定已废弃，仅无显式偏好时默认隐藏。继续使用原有列表查询、视图和列偏好。本批验收为相关 E2E、双宽截图、构建及 Token，不运行全量 E2E。

## 入库列表本页合计与提示（生效，仅 U04/U05）

结果标题区只合计本页返回的单据包数与重量，不代表全部筛选结果或选中范围。加载与换页占位显示「—」，已返回空页才显示零。入库说明仅本标签页会话可关闭；选择提示随勾选数切换，跨页保留与变更筛选清空的行为不变。见 PAGE_REDESIGN_SPEC「入库列表 U04/U05」。

## 入库详情阅读顺序（方案甲，生效）

身份、关键信息、明细、操作、双折叠查询、审计组成六区。发生数量更正即前置原单与当前有效包吨，表尾标原单合计。日期读取及重试独立于数量证据。两个收起行共用表面、总高 ≤78px。待确认吸底栏展示仓库、行数、确认后增加的包吨与确认按钮。见 PAGE_REDESIGN_SPEC 同名章节与 INBOUND_DETAIL_DESIGN_REVIEW 的方案甲。

## 入库详情单栏对象页（原独立表面已废弃，由方案甲取代，其余规则延续）

全部宽度共用单栏，从表尾直接核对单据操作。日期更正与单据信息分别折叠，信息展开后列出全部快照字段。操作记录使用整宽时间轴，时间列固定 160px。原有各项资格及待确认吸底操作继续生效。

## 入库详情对象页（双栏布局已废弃，由单栏对象页取代）

页头只提供模板新建，单据操作集中右栏。数量更正和禁用打印放常规区，待确认作废与已入账撤销按各自资格进入危险区。日期更正在「更正与业务日期」内。仅待确认显示吸底确认。数量按行汇总，审计可由最近三条展开至全部。布局见 PAGE_REDESIGN_SPEC「入库详情对象页」。

## 入库详情收尾（旧布局已废弃，由入库详情对象页取代；资格规则继续生效）

已确认入库提示仅显示标题。入库信息按供应商与仓库、运输、往来联系、登记信息分组。核对区在同一卡中显示一行行数与包吨合计，确认按钮紧邻合计下方。数量更正无记录、业务日期无日期更正记录分别默认收起，保持可展开；无可用终结操作显示阻断说明，有终结回执仍保留证据。明细商品宽 200px、型号宽 160px，窄屏也保持单行。

## Layout C 入库详情 U06（2026-11-21，生效；五项合计已废弃，由上条取代）

详情先核对明细和五项合计，再决定是否确认。页头分列原始与入账状态；只读缺值显示「未记录」。列表锚点只聚焦合计和确认区，不发写请求。待确认才有唯一主操作，保留二次确认、同键重试；确认成功刷新本单审计。已入账原单只读，数量更正、日期更正、撤销分别按原资格作为次要操作。终态展示回执；历史只读不堆叠不可用操作。打印全页唯一、禁用且提示「待接入积木报表」。既往已入账详情把数量更正突出为主按钮的表现已废弃，仅入库由 U06 取代，不改出库。见 PAGE_REDESIGN_SPEC「入库详情 U06」。

## Layout B 入库列表 U04/U05（2026-11-20，生效）

状态快捷筛选（生效）：五项为全部、待确认入账、已入账、已作废、已撤销；作废和撤销分开。原复用单值原始状态与高级状态优先规则已废弃，由「入库与出库列表筛选补全」的独立 AND 取代。历史只读单只计入全部，单号旁标「历史」，不按类型推断。入库四态图标、选中/悬停主题色、批量撤销提示和空结果重置按 PAGE_REDESIGN_SPEC；均不改变查询、导出或撤销资格。

仅入库：待确认只提供导航「去确认」，详情核对才入账，不做批量确认。保留历史只读，撤销状态统一「已撤销」。原入库行内独立打印位已废弃，由「更多」内禁用打印及详情同文提示「待接入积木报表」取代；其他单种不变。

原默认 2 项快捷、7 项高级以及两区只保留另一区已应用条件的规则已废弃，由「入库与出库列表筛选补全」取代；固定勾选和单号、两状态和操作。旧决定「中间按供应商、仓库、包吨优先」已废弃，由下述数量优先决定取代。行内仅有待确认导航和更多，复制保留在更多。目标单行 44px，不改选择、导出、逐单撤销或个人列偏好。完整动作矩阵与列序见 PAGE_REDESIGN_SPEC「入库列表 U04/U05」。

2026-11-20 生效，仅入库默认布局：包数 → 总重量 → 供应商 → 仓库 → 业务日期 → 单据类型 → 商品明细。右固定原始状态、入账状态、操作分别 120、120、150 px；左固定不变。侧栏展开、零横滚时 1280 同屏可核对单号和包吨，1440 还可见供应商，两档均保留状态和操作。不覆盖已有个人列宽或列序。

## 本机长期预览（2026-11-20）

本机预览端口（2026-11-20，生效；操作规格见 AGENTS.md「开发命令」）：4311/5174 专供长期预览，取代原开发预览 4310/5173 及主套件对预览端口的占用。主 E2E 改用 4313/5176 和一次性 MySQL，目录套件保持 4312/5175。服务只监听本机；换分支、改代码后原端口重启并验明分支与 HEAD，不随验收收尾停止预览。

预览身份（2026-11-20，生效）：直接使用样本源库作为常驻预览已废弃，改为源库一致性克隆，保留演示 `owner` 的哈希、不继承已登录会话。允许在本次克隆内通过正常业务操作补齐四态，不对源库造数。每次预览报告必须同时给出页面、API、实际库名、登录账号、账号来源、服务分支与 HEAD。验收须有真实登录和已登录的入库列表，不以健康检查替代。

## 全站悬浮提示（2026-11-20）

| 日期 | 决定 | 状态 | 规格 |
|---|---|---|---|
| 2026-11-20 | 业务说明支持鼠标悬停与键盘焦点，不以省略为条件；表格全文仅在实际省略时展示。禁用原因及负可发说明仍可读。用 antd 提示代替原生悬浮提示；保留组件可见标题与 iframe 的无障碍名称。 | 生效 | VISUAL_SPEC 单元格与悬浮提示 |
| 2026-11-20 | 列表拖宽的三轮对照定位到逐格挂载 Typography 的开销。单元格改用 CSS 省略，在悬停或聚焦时测量当前格并按需挂载 Tooltip。保留 50 ms 拖拽门槛。 | 生效 | VISUAL_SPEC 悬浮提示 |

## B7c 工作台试点（2026-11-18）

| 日期 | 决定 | 状态 | 规格 |
|---|---|---|---|
| 2026-11-18 | 本批仅 U01 共享侧栏与 U02 工作台四指标。双宽同样本实量 208/64、四卡铺满等宽且高差 ≤2px、长吨数与辅助单位不换行；1280 另验证入库固定列及库存合计和待发/可发。三笔提交后停止，不合并。 | 已废弃（三笔后不合并的限制由下一条取代；测量要求继续生效） | VISUAL_SPEC §1；WORKBENCH_SPEC §10.2；UI_DESIGN_PLAN §7 |
| 2026-11-18 | 用户确认 U01/U02 原测量达标，要求仅将工作台四张卡的主数字与单位作为一组在卡内左对齐，保留原字号、卡高和单位样式；同基线、左边缘偏移误差 ≤1px。双宽复测及完整回归通过后授权非快进合并并推送 master。 | 部分已废弃：工作台原字号与卡高由「工作台信息密度与图表统一」取代，其余继续生效 | VISUAL_SPEC §3；WORKBENCH_SPEC §10.2 |

## 全栈审计 P1（2026-11-18）

| 日期 | 决定 | 状态 | 规格 |
|---|---|---|---|
| 2026-11-18 | F01 全仓明盘、盲盘纳入有余额的停用商品，不纳入停用零余额；盲盘揭示前不公开账面。不放宽指定商品、盘盈发现行或真实漂移守卫。 | 生效 | STOCKTAKE_SPEC「全仓快照范围」 |
| 2026-11-18 | F04 入库新建和清点批量 POST 的 JSON 上限 256 KiB；默认仍 10 KiB。Web 粘贴每批至多 100 条，逐批显示结果，传输失败只重试原批；提交过大显示中文。 | 生效 | OUTBOUND_FACT_SPEC「批量传输」 |
| 2026-11-18 | F03 新基线逐物理库存行核验；旧基线按全部包吨组合及出现次数比较，未记录的物理归属标未验证，不伪报通过。 | 生效 | OPS_PAGES_SPEC §7.1 |

## B8c 消息中心（2026-11-17）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-17 | 用户批准B8c，029两表、四接口、六类批量扫描、活动event_key去重、解除与锚点新周期、已读及侧栏60秒角标、扫描健康状态；五笔提交后停止 | 生效 | OPS_PAGES_SPEC §9；IMPLEMENTATION_PLAN B8c |
| 2026-11-17 | 原90天无条件清理通知、重复扫描合并last_seen/count | 已废弃；被本日B8c用户决定取代 | OPS_PAGES_SPEC §9.1 |
| 2026-11-17 | B8c时间阈值含满时点、差异严格超阈值；备份后续成功解除原失败通知；六类扫描/清理同事务，失败回滚并记录，消息与长备份独立防重入；不改变业务或任务历史 | 生效（实现口径） | OPS_PAGES_SPEC §9.2 |
| 2026-11-17 | B8c完整回归恢复导入遇readline背压关闭错误，局部替换为按需逐行读取；保留跨库检查、字节限制和隔离恢复权限/核验，不扩展恢复功能 | 生效（兼容修正） | OPS_PAGES_SPEC §9.4 |
| 2026-11-17 | 只清已读或已解除且过期通知；活动未读保留，scan_state保留持续事件锚点，已读后不重发；两表任一非空在down前拒绝 | 生效 | OPS_PAGES_SPEC §9.1 |
| 2026-11-17 | 未读数只计活动未读；盘点差异按已录入可见行绝对包差超过max(账面10%,50包)，未揭示盲盘排除；六类时间/来源沿工作台口径，扫码不写库存、不写frozen | 生效（本批实现口径） | OPS_PAGES_SPEC §9.2–9.3；UX_STANDARDS §8 |

## B8a-2 隔离恢复与核验（2026-11-17）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-17 | 收尾真实页面冒烟发现恢复预检409被通用单据冲突文案覆盖；仅对恢复接口409且正文精确等于已确认前提提示的响应显示固定文案，不放宽其他错误的安全过滤 | 生效（落实用户要求的明确预检提示） | OPS_PAGES_SPEC §7.6；Web错误文案映射 |
| 2026-11-17 | B8a-2用户验收通过，授权重启本地3307验证信任设置持久化；备份/指纹后应用027到开发样本库并做新旧备份恢复/预检冒烟；全部通过后按指定消息非快进合并推送master，更新B8a全部完成609/231/0并停止 | 生效（用户收尾授权）；替代本批此前不应用样本027、不合并推送的阶段限制，其余不变量不变 | OPS_PAGES_SPEC §7.6；IMPLEMENTATION_PLAN；B8A_2_ACCEPTANCE |
| 2026-11-17 | 仅已核验127.0.0.1:3307本地实例由管理员SET GLOBAL并持久配置log_bin_trust_function_creators=1；恢复受理前预检log_bin及该值，binlog开启而信任值为0则拒绝并明确提示管理员开启；导入账号仍无SUPER且不是root。生产是否开启另行决定，不默认继承 | 生效（用户明确授权本地实例级设置及关/开验收） | OPS_PAGES_SPEC §7.2 |
| 2026-11-17 | 原恢复失败/中断后留证再清理隔离库 | 已废弃；由本日B8a-2失败保留决定取代，保留历史说明 | OPS_PAGES_SPEC §2/7 |
| 2026-11-17 | POST恢复严格要求RECOVER，先验证当前库预备份产物存在、正大小及重算SHA一致；失败不得建隔离库或导入。异步幂等/库级互斥覆盖完整恢复任务 | 生效（用户明确确认） | OPS_PAGES_SPEC §7 |
| 2026-11-17 | 每次恢复随机隔离库并登记归属，管理员仅做管理动作；专用账号只有隔离库必要权限，mysql导入启用--one-database，禁止root导入及跨库写入；不覆盖、不切换、不自动迁移 | 生效（用户明确确认） | OPS_PAGES_SPEC §7 |
| 2026-11-17 | 027增加备份时基线与restore_verifications；恢复对比所选备份基线，旧备份无基线显示“无基线，仅核验结构与可读性”，不得伪造通过；报告逐项给期望、实际、差异和结论 | 生效（用户明确确认） | OPS_PAGES_SPEC §7 |
| 2026-11-17 | 失败/中断保留隔离库与证据，不自动清理；任务、账号创建、导入、失败保留分别审计，业务流水不变；页面真实显示备份→建库建账号→导入→核验→报告 | 生效（用户明确确认） | OPS_PAGES_SPEC §7 |
| 2026-11-17 | 基线采集与mysqldump期间对当前库表加读锁，锁只作用于该库并有等待上限，业务写入短暂等待；管理员仅管理锁，正文由原导出账号读取。不扩大全局授权；凭证不持久化，导入结束/中断后专用账号锁定并终止其连接 | 生效（本批技术落实） | OPS_PAGES_SPEC §7 |
| 2026-11-17 | B8a-2恢复证据保全 | 生效 | 恢复关联的来源/预备份SQL免于自动过期；核验实际基线随任务持久化，账号关闭失败保留日志并在重启重试。CLI接受本项目维护目录登记产物；旧CLI目录产物显式提供RECOVER后先复制校验登记为无基线来源，再走共同恢复流程，原文件不动。backup CLI在027后写入基线，027前保留升级前原始导出并明确无基线。见OPS_PAGES_SPEC §7。 |

## B8a-1 备份与健康（2026-11-17）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-17 | B8a-1用户验收通过，授权开发样本库按备份→指纹→026→实际页面冒烟收尾，并按指定消息非快进合并推送master；随后更新批次、验收与审计记录并停止，不开始B8a-2 | 生效（用户收尾授权）；替代本批此前“不合并/不推送、开发样本库不应用026”的阶段限制 | OPS_PAGES_SPEC §6.6；IMPLEMENTATION_PLAN B8a-1；AUDIT_FINDINGS |
| 2026-11-17 | 自动调度操作人读取当前账户表实际username，任务与审计一致，不硬编码owner名称；当前单用户范围内账户缺失或无法唯一确定时记录调度失败，不任意选择账户 | 生效（落实操作人按字段取的既有约束） | OPS_PAGES_SPEC §6.4 |
| 2026-11-17 | 本批仅手动备份、每日自动调度后置 | 已废弃；由本日用户明确的进程内每日调度决定取代 | OPS_PAGES_SPEC §6.4 |
| 2026-11-17 | 进程内定时检查，上海每日03:00后首个检查点备份；启动最近成功超过24小时（从未成功同样补跑）立即补偿；已有任务跳过不排队；每次到期尝试记scheduler_runs及跳过原因。测试默认关闭，以MAINTENANCE_SCHEDULER_ENABLED环境变量控制；失败时间/原因可查询并在健康页显示，通知归B8c | 生效（用户明确确认）；不含调度可视化、改时间、选主或外部通知 | OPS_PAGES_SPEC §6.4；IMPLEMENTATION_PLAN B8a-1 |
| 2026-11-17 | 清理保留产物元数据，在任务result标记删除意图及完成时间；不把建表当成调度完成 | 生效 | OPS_PAGES_SPEC §6.3 |
| 2026-11-17 | mysqldump固定不输出tablespaces/GTID_PURGED，不扩大全局数据库权限；隔离低权限账户验收。026只在隔离验证库应用，开发样本库迁移另行执行，服务有迁移就绪检查 | 权限与就绪检查仍生效；仅隔离库应用的阶段限制已废弃，由本日用户收尾授权取代 | OPS_PAGES_SPEC §6.4/6.6 |
| 2026-11-17 | 原OPS从012分配迁移的安排 | 已废弃；由本日026及后续按实际最大号递增取代 | OPS_PAGES_SPEC §5/6 |
| 2026-11-17 | 原OPS以冻结状态计出库超时、以上次上传计目录时效 | 已废弃；由本日与工作台一致的结束扫码/已发布口径取代 | OPS_PAGES_SPEC §1；WORKBENCH_SPEC §10.1 |
| 2026-11-17 | 出库提醒按本地未删除open/frozen/partially_shipped的scan_closed_at；2小时待人工实发、7天发货超时，终态排除，缺时间标未知，不写frozen；目录按当前发布版本published_at满30天，未发布上传不刷新时效 | 生效（用户确认三项漂移修订） | OPS_PAGES_SPEC §1 |
| 2026-11-17 | B8a拆为B8a-1备份/健康和B8a-2隔离恢复/对账；本批026仅三表、六组接口、备份/健康Tab；五笔提交后停止，不合并推送，不进入下一批 | 范围仍生效；五笔后不合并推送的阶段限制已废弃，由本日用户验收后的收尾授权取代；B8a-2仍不开始 | OPS_PAGES_SPEC §6/6.6；IMPLEMENTATION_PLAN UI-8 |
| 2026-11-17 | 真实异步mysqldump、同键幂等/不同键并发拒绝、私有产物流完整后登记大小SHA、下载前校验；库级互斥与重启中断留证，HTTP不得指定路径/命令/连接 | 生效 | OPS_PAGES_SPEC §6.2 |
| 2026-11-17 | 保留最近连续30天全部产物，另保留含当前月最近12个上海自然月各最新成功产物；只清超期且登记/归属核验的文件，任务/审计保留，旧CLI未登记文件不动 | 生效（按本批30日+12月验收保守落实） | OPS_PAGES_SPEC §6.2 |
| 2026-11-17 | 健康必须真实连接探测；数据库断连不绕过认证，503时页面撤下旧正常数据；24hHTTP未接采集器显示不支持/null，其他缺测明示；验证只用隔离合成库 | 健康规则仍生效；仅隔离合成库的阶段限制已废弃，由本日用户授权的开发样本库冒烟取代 | OPS_PAGES_SPEC §6.2/6.3/6.6 |

## B7d 导航与行点击交互修复（2026-11-17）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-17 | B7d在B7b之后、B8之前，交互修复，不含视觉改版；两笔提交后停止，不合并 | 不合并限制已废弃，由本日用户验收后的合并收尾授权取代；范围及批次位置仍生效 | IMPLEMENTATION_PLAN B7d；WEB_UX_SPEC §5 |
| 2026-11-17 | B7d验收通过，565/222/0；按指定消息非快进合并codex/b7d-navigation-row-click并推送master，合并后更新批次、审计与验收记录；完成后停止，不开始B8a | 生效（用户收尾授权） | IMPLEMENTATION_PLAN B7d；WEB_UX_SPEC §5；B7D_ACCEPTANCE；AUDIT_FINDINGS |
| 2026-11-17 | 内部页面统一同标签路由跳转并保留URL筛选及浏览器返回；可见链接使用Link，由原生Ctrl/Cmd点击打开新标签，不自行拦截修饰键；文件下载仍保持_blank | 生效；取代B7a-3强制新开页要求，其他下钻口径保留 | WEB_UX_SPEC §5；REPORTS_PAGE_SPEC §8/10；WORKBENCH_SPEC §11 |
| 2026-11-17 | 行空白单击立即切换选中，删除250ms延迟及定时器；第二次click不反转，dblclick显式选中后打开详情；空格/Enter、交互控件及拖选排除保持 | 生效；取代WEB_UX_SPEC §4的延迟判定 | WEB_UX_SPEC §4 |

## B7b-2 数据看板（2026-11-16）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-16 | 新增只读 `/web/analysis`，参数 fromDay/toDay/basis，basis 默认 posted；一次只读快照，缓存按日期范围、basis、写版本区分，TTL 30 秒并写后失效 | 生效 | WORKBENCH_SPEC §11 |
| 2026-11-16 | 12个月趋势与月度对比共用月度聚合；Top 最多10项且只列正排名克数对象，商品按有效出库克数、客户按有效出库克数、供应商按有效入库克数排名，Tooltip 展示双向数量，并列按业务编码升序 | 生效 | WORKBENCH_SPEC §11 |
| 2026-11-16 | 热力图按日有效入库克数+有效出库克数，以 toDay 为末日返回183天；0为已核验无发生，null为不可核验；周转为截至 toDay 的近六个月 | 生效 | WORKBENCH_SPEC §11 |
| 2026-11-16 | 入库时长为建单至确认操作流水；出库为建单至最终完成发货；最长滞留取快照时未完成单据中建单最早者，按小时展示 | 生效 | WORKBENCH_SPEC §11 |
| 2026-11-16 | Top 与库龄使用 Bar；不注册 Pie；热力按需注册 HeatmapChart、CalendarComponent、VisualMapComponent；首屏数字先绘制，图表后初始化 | 生效 | WORKBENCH_SPEC §5、§11 |
| 2026-11-16 | 收发按日/商品/往来SQL压缩，固定8次批量读取；完整月份共用月聚合、边界按日裁剪；复用报表日终边界索引及只含计算字段的周转图，无流水同状态零贡献项折叠仍传播未知。下钻复用现有报表：库龄同截止日band，客户按编码检索出库列表并说明与流水期间口径不同 | 生效（既有能力落实） | WORKBENCH_SPEC §4、§11 |
| 2026-11-16 | 冷首屏提前启动当前日期范围的唯一 analysis 请求，查询一次消费内存响应；30秒有效期、登录清理、鉴权与契约校验保持一致，业务写入失效看板客户端查询；图表模块在绘制后动态加载，首次侧栏统计等待analysis响应后发起并保留加载态 | 生效（性能修正） | WORKBENCH_SPEC §11 |
| 2026-11-16 | 首屏 p95 < 2s，冷热各30次、并发1/5；与报表三组同范围对账、全量 test/build/E2E；五笔提交后停止，不合并推送 | 验证要求生效；五笔停止阶段已完成，由2026-11-17用户合并授权取代 | WORKBENCH_SPEC §11；IMPLEMENTATION_PLAN B7b-2 |
| 2026-11-16 | 独立余额证据读取与日聚合排入同一只读连接，使Node投影与数据库聚合重叠；所有读取结束再提交/回滚，保持单快照和固定8次SQL | 生效（性能修正） | WORKBENCH_SPEC §11 |
| 2026-11-17 | 时效样本统一限定当前有效完成，撤销/短关/作废/未完成不计均值；补充澄清未回复时采用建议口径，等待最终验收确认 | 已废弃；由本日用户确认的有发货短关纳入均值规则取代 | WORKBENCH_SPEC §11 |
| 2026-11-17 | 入库仅已确认入账未撤销，取建单至确认操作时间；出库已出库及至少一次发货的已短关，取建单至最后发货。撤销/作废/零发货短关排除，响应分方向给中文原因和计数；排除按终态事件归期，缺失或倒序终态时间另计无法归期数并标不可核验 | 生效（用户验收修正及响应落实） | WORKBENCH_SPEC §11 |
| 2026-11-17 | B7b-2验收通过；时效修正与两条短关回归通过后，非快进合并codex/b7b-2-dashboard并推送master；B7b全部完成，验收基线561/221/0，追加修正验证独立记录；完成停止，不开始B7d | 生效（用户授权） | WORKBENCH_SPEC §11；IMPLEMENTATION_PLAN B7b-2 |

## B7b-1 工作台与路由（2026-11-16）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-16 | WORKBENCH原“更正不混入收发”条款 | 已废弃；由本日同报表有效收发决定取代 | WORKBENCH_SPEC §9/10.1 |
| 2026-11-16 | 工作台收发数字与报表同posted/inventory-eligible口径，复用normalizeEvent/addMovement；更正差额计入有效收发，调整/盘点/转移分开，不另算一套 | 生效 | WORKBENCH_SPEC §9/10.1、DOMAIN_RULES §7 |
| 2026-11-16 | 超时依据scan_closed_at，本地open/frozen/partially_shipped满7天；缺时间不猜，终态排除，不新增frozen；counting活动窗口显示锁仓时长及24小时提醒 | 生效 | WORKBENCH_SPEC §10.1、UX_STANDARDS §8 |
| 2026-11-16 | 待确认/盘点只提供当前去重数，历史环比/趋势缺依据明确未知；收发同比较窗和14天趋势复用报表事件；真实空与未知分开 | 生效 | WORKBENCH_SPEC §10.1 |
| 2026-11-16 | 取样统计、设备实时状态后置；交接只显示已登记匹配证据及服务器保存的冲突尝试，不推断实时/未解决状态 | 生效 | WORKBENCH_SPEC §10.1/10.2 |
| 2026-11-16 | 库龄下钻、看板/analysis、热力图、Top、单据时效后置，本批不扩大库存接口 | 生效 | WORKBENCH_SPEC §10.1 |
| 2026-11-16 | B7b-1单聚合响应/只读快照/固定批量SQL，30秒TTL与写版本时钟失效；四KPI、待办、目录、交接、车号、最近操作、快捷入口、14天趋势，侧栏共用聚合结果，数字先显示 | 生效 | WORKBENCH_SPEC §10.2 |
| 2026-11-16 | /outbound为独立出库列表；根路径带已知列表参数replace并保留参数，裸/工作台；更新全部返回和登录路径，不显示旧书签提示 | 生效 | WORKBENCH_SPEC §10.3 |
| 2026-11-16 | 固定SQL先压缩可加流水，复用报表归期校验/分类/累计，不新建汇总表；保留未知归期和历史午夜。待办独立列内滚动；SVG数字绘制后挂载；列宽偏好保存不触发工作台刷新，保留B6i-4约束 | 部分已废弃：SVG 与独立列滚动由「工作台信息密度与图表统一」取代，其余生效 | WORKBENCH_SPEC §10.2 |
| 2026-11-16 | 车号区块总单数跨车号去重，同单不同车号保留关联；待办/车号复用审计安全文本投影，UUID不显示为业务名称 | 生效（既有边界落实） | WORKBENCH_SPEC §10.2、UX_STANDARDS §11 |
| 2026-11-16 | 首轮冷首屏1262/1525ms未达标；根页head尽早启动唯一聚合请求，共享query消费内存响应并统一校验；接口鉴权/30秒TTL不变，非根页不预取，失败不自动重复请求 | 生效（性能修正） | WORKBENCH_SPEC §10.2 |
| 2026-11-16 | 六笔提交后停止，不合并推送；三组同报表对比，1万主单/10万流水冷热各30次，首屏/接口p95<1秒目标，完整test/build/E2E和双宽截图 | 生效 | WORKBENCH_SPEC §10.4、IMPLEMENTATION_PLAN B7b-1 |

## B6i-4 列宽松手与保存渲染（2026-11-16）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-16 | 用户确认仅做A，调整为收敛松手提交与保存阶段的渲染：最终列宽先写DOM，偏好异步持久化，保存不触发表格渲染；必要状态更新在不阻塞手势的时机。保留列宽结果、拖动预览、取消、重置与偏好同步语义，不做排序优化/虚拟滚动 | 生效 | B6I_4_PERFORMANCE_SPEC；WEB_UX_SPEC §9.1 |
| 2026-11-16 | 先dev测量，仍>50ms才允许性能断言在生产build+serve测量并记录环境差异；原断言文字、50ms门槛不变，不删/不跳过。连续10次松手超限0，完整test/build/E2E，3笔提交后停止，不合并推送 | 生效 | B6I_4_PERFORMANCE_SPEC；IMPLEMENTATION_PLAN B6i-4 |
| 2026-11-16 | B6i-4宽度缓存静默提交，保存确认仅写缓存/修订号；Query MutationCache执行保存但表格不订阅状态。DOM接管到下一次正常布局，列设置/重置前恢复React旧样式；视图取实时宽度，保留列最小宽度。偏好按字段值比较，排除契约解析的键顺序差异；不加延时规避任务 | 生效（技术实现） | B6I_4_PERFORMANCE_SPEC §实现约束 |
| 2026-11-16 | 完整回归确认固定合计行使用独立表，必须与表头/表体一起做DOM宽度预览、提交及横滚锁定；补齐共享拖宽链路，不依赖松手React补齐合计宽度。保留现有库存合计对齐断言 | 生效（兼容修复） | B6I_4_PERFORMANCE_SPEC §实现约束 |

## B6i-3 BusinessList 虚拟滚动（2026-11-16）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-16 | 用户确认只实施 D：先验证 antd 6.7.0 虚拟表格与固定列、展开行、summary、现有拖宽、选择/全选兼容；通过后只在 BusinessList 表格层对超过 30 行启用内置 virtual。行高交由 antd/rc-virtual-list 测量；小表保持普通表格；不组合 memo、稳定化或选择状态拆分，不改业务页面/排序/分页/筛选交互 | 已废弃（D实施决定）；由本日下方「不做虚拟滚动，接受当前绘制耗时」决定取代 | B6I_3_PERFORMANCE_SPEC |
| 2026-11-16 | 生产构建排序绘制 p95 目标保持 ≤150ms；10/50/200 行各 30 次、排序 hash/ID 顺序与基线完全一致；验证展开、合计、拖宽、全选及周转冷首屏。E2E 仅允许调整数据行 DOM 窗口断言，保留交互断言。任一规模仍超 150ms，或兼容能力不通过则停止并报告，不手写虚拟器、不连续迭代；三笔提交后停止，不合并推送 | 目标与失败停止规则保留；不合并阶段限制已废弃，由本日下方合并收尾授权取代 | B6I_3_PERFORMANCE_SPEC |
| 2026-11-16 | 用户确认D方案不可行，B6i-3记「虚拟滚动评估后放弃」：与列宽拖拽预览、排序回顶冲突，官方无现成兼容方案。**不做虚拟滚动，接受当前绘制耗时**；生产排序绘制p95仍为275–310ms，目标150ms未达。该区间按用户本次确认记录，非本次收尾重测；保留原始基线。授权合并aad9063/92df56d/f3b8b98及收尾文档，停止，不开始B6i-3b；未授权推送 | 技术结论保留；「未授权推送」阶段限制已废弃，由本日下方推送与最终停止决定取代 | B6I_3_PERFORMANCE_SPEC §合并收尾；B6I_3_ACCEPTANCE §合并收尾；IMPLEMENTATION_PLAN；AUDIT_FINDINGS AF-024 |
| 2026-11-16 | 用户授权推送master及本次文档收尾；B6i-3b（渲染路径重复计算记忆化）不做：预期收益30–60ms，需改动列布局与选择逻辑，风险大于收益。**接受排序绘制p95 275–310ms，不再优化**，保留150ms目标未达记录；收益区间为预估，非实测。完成后停止，不开始B6i-4 | 排序结论生效；「不开始B6i-4」阶段限制已废弃，由本日B6i-4专项授权取代 | B6I_3_PERFORMANCE_SPEC §B6i-3b不做；B6I_3_ACCEPTANCE §推送与最终停止；IMPLEMENTATION_PLAN；AUDIT_FINDINGS AF-024 |

执行记录（2026-11-16，落实上述停止规则）：初始探针「五项通过」结论因遗漏拖动过程被后续直接取证推翻，已更正规格。生产构建虚拟表格拖动中表头280px/表体240px，排序后scrollTop仍300px；兼容性不通过，停止正式实现。候选产品代码和E2E适配归档后撤回，不运行改后p95或周转冷首屏，不宣称性能目标达成。三笔仅文档提交：规格/基线 `aad9063`、停止报告 `92df56d`、批次状态；未合并推送，详见 B6I_3_ACCEPTANCE。

合并收尾记录（2026-11-16）：上述三笔文档已按用户授权以--no-ff合并为 `3fb5e8fb1b196693437172d729209804db2b9e75`，替代前段「未合并」阶段状态。收尾只更新文档，经 `codex/b6i-3-closeout` 提交后非快进合并到本地master；不推送，不开始B6i-3b。产品与测试代码沿用已验收版本，不将本次文档收尾称为性能达标或新一轮测试。

推送记录（2026-11-16）：用户随后授权 `git push origin master`，已推送收尾合并 `eee00c3500071b9258e4e1192eb52f2b2effbbc4`，远端HEAD及refs/heads/master均一致；push exit 0、远端核对exit 0，取代上段「不推送」阶段状态。本次仅补记B6i-3b不做及不再优化的决定，文档经codex分支提交、非快进合并后推送，停止，不开始B6i-4。

## B6i-2 商品反查与周转率冷首屏（2026-11-15）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-15 | 用户授权 B6i-2：先测量再实现，同数据改前/后各30次，反查同条件翻页复用准确COUNT/汇总、周转同时降低冷请求读取与渲染成本；目标500/800ms，不改阈值或业务数值；026仅按实测收益创建，完整test/build/E2E；三笔提交后停止不合并推送 | 技术与验证约束生效；不合并推送阶段约束已废弃，由下行用户合并授权取代 | B6I_2_PERFORMANCE_SPEC |
| 2026-11-15 | 用户确认B6i-2部分达标，授权以指定消息非快进合并推送现分支；反查724/752→390/397ms记达标，周转冷1523→1184ms未达800ms记部分完成。更新批次表及合并状态后停止，不开始B6i-2b | 生效 | B6I_2_PERFORMANCE_SPEC 合并收尾；B6I_2_ACCEPTANCE；IMPLEMENTATION_PLAN |
| 2026-11-15 | B6i-2按实测采用现有商品索引驱动的一次反查聚合、按筛选/本地API写入版本复用服务端汇总；周转专用投影跳过未使用统计/标签扫描并复用请求内日期计算，行公式D展示完整日数，复用现有PRIMARY范围；不新建026，不改变周转计算或原快照导出 | 生效（实测技术决定） | B6I_2_PERFORMANCE_SPEC 实现决定 |
| 2026-11-15 | B6i-2验收复现图表切宽时画布保留旧宽度；尝试窗口resize同步缩放 | 已废弃（未消除失败，由下行容器裁切取代） | B6I_2_PERFORMANCE_SPEC 实现决定 |
| 2026-11-15 | B6i-2图表容器裁切异步缩放前的旧画布，保留原ResizeObserver与tooltip的confine约束，不改高度/稳态布局/阈值；撤回memo的对照仍复现，因此保留渲染复用 | 生效（验收修复） | B6I_2_PERFORMANCE_SPEC 实现决定 |
| 2026-11-15 | 报表对齐E2E在脚本设置scrollLeft后等待两帧再读取坐标，原<2px断言与所有性能阈值不变；不改通用截图helper | 生效（验证同步） | B6I_2_PERFORMANCE_SPEC 实现决定 |
| 2026-11-16 | B6i-2b测量后放弃A/B/C改动：冷首屏p95 1184ms未达800ms；主要耗时为脚本执行，SQL合并估计仅省10–16ms，缓存不能改善冷启动，chunk预加载对应网络34ms/主线程解析编译3ms；B6i-3前端渲染优化纳入周转冷首屏复测，若仍高于800ms接受1184ms并记录「目标未达，成本集中在框架初始化」 | 生效 | B6I_2_PERFORMANCE_SPEC §B6i-2b评估结论；B6I_2B_ACCEPTANCE；IMPLEMENTATION_PLAN |

## B6i-1 通用导出键集分页（2026-11-15）

| 日期 | 决定 | 状态 | 对应规格 |
|---|---|---|---|
| 2026-11-15 | 本批改库存、操作记录、入出库的导出批次为稳定业务排序＋唯一兜底键；普通列表与阈值不变；026 只加 EXPLAIN 证明需要的索引，非空拒绝 down；三笔提交（基线/实现/验收）后停止，不合并推送 | 生效 | B6I_1_EXPORT_SPEC |
| 2026-11-15 | 保留已有排序及 NULL/字典序、单据汇总与命中行粒度；库存唯一键为仓库＋商品，操作记录含来源的记录 ID，入出库主单按请求排序＋主单 ID，命中行按行 ID 展开；不得为性能改变字段、行数、列顺序、快照、上限 | 生效 | B6I_1_EXPORT_SPEC |
| 2026-11-15 | 按“只加实测必要索引”实施：库存候选新索引无收益，复用 stock_product_fk/PRIMARY；入出库复用 receipt_no/order_no，审计键投影使用现有覆盖索引。当前不创建空的026或无收益索引，026仍为下一编号，迁移往返/down守卫不适用；导出专用审计批次2000，其余1000，业务上限不变 | 生效（本批实测技术决定） | B6I_1_EXPORT_SPEC §索引与验证、B6I_1_ACCEPTANCE |

## B4g 归属裁定（2026-11-12）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-12 | Web 清点请求必传本单 productCode；可靠目录映射不一致拒绝，无映射接受并记 manual；批量逐条传商品且允许混合，审计记商品与归属方式 | 生效 | OUTBOUND_FACT_SPEC §5.1 |
| 2026-11-12 | 清点撤销保留不可变原记录，进度/预填/导出排除；018 扩展原表及订单内条码唯一约束，历史新列保持 NULL，有新证据拒绝 down | 生效 | OUTBOUND_FACT_SPEC §5.1 |
| 2026-11-12 | 同商品多行的清点记录仅绑定首行作追溯；预填按商品汇总后沿 §4.1 行序分配，不以绑定行决定实发或库存 | 生效 | OUTBOUND_FACT_SPEC §4.1、§5.1 |

> 一行一条决定。状态只有三种：**生效 / 已废弃 / 待定**。
> 规则：任何新决定必须同时更新本台账与对应规格；只改对话不算数。

## B6e-1 盲盘（2026-11-14）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | 四项均选 A；先只做 B6e-1 盲盘，盘盈发现行和锁仓补全后置；批量录入、键盘、默认折吨均不做 | 生效 | STOCKTAKE_SPEC §14、IMPLEMENTATION_PLAN B6e |
| 2026-11-14 | mode=open/blind，缺省及已有单 open；024 增加 mode/revealed_at，存在盲盘或揭示证据拒绝破坏性 down | 生效 | STOCKTAKE_SPEC §14 |
| 2026-11-14 | 未揭示盲盘由接口白名单隔离账面/差异/可反推均重信息，覆盖查询、写响应、最小 XLSX 及审计；字段 key 不出现，不使用 null/0 占位 | 生效 | STOCKTAKE_SPEC §14、DOMAIN_RULES §11 |
| 2026-11-14 | 显式 POST /stocktake/:id/reveal（复数路径等价别名），完成手填包吨后按版本/幂等揭示；揭示、审计、幂等同事务，不动库存。揭示不可撤销；再改读数仅使回写预览失效 | 生效 | STOCKTAKE_SPEC §14、DOMAIN_RULES §11 |
| 2026-11-14 | 四笔提交：规格、契约与接口、页面、验收；完整 test/build/E2E 与 1440/1280 隔离截图后停止，不合并推送，不应用开发样本库 | 已废弃 | 实施阶段已执行；被 2026-11-14 用户验收后的 B6e-1 收尾授权取代，见 STOCKTAKE_SPEC §14.2 |
| 2026-11-14 | B6e-1 实现通过；备份、指纹核对后应用 024 至开发样本库并冒烟，再跑完整 E2E。全绿可合并；若仅原两条拖拽性能断言失败，须单独复验通过并记「已知环境敏感，历史出现 3 次，归 AF-056 / B6i」，保留门槛与断言后允许合并。非快进合并并推送 master，更新记录后停止，不开始 B6e-2 | 生效 | STOCKTAKE_SPEC §14.2、IMPLEMENTATION_PLAN B6e |

实施阶段记录（非新增业务决定）：B6e-1 在 `codex/b6e-1-blind-stocktake` 完成规格 `ee8e05f`、契约/API `7c378fb`、页面 `7753255`、验收 `2e99b9a`，见 STOCKTAKE_SPEC §14.1。483/483 单测、构建通过；E2E 主套件首轮151/153，原有拖拽性能两项复验2/2、目录18/18，保留首轮失败及 AF-056，不写成一次全绿；1440/1280截图已复核。当时024仅在可销毁测试库验证、未应用开发样本库，未合并推送，等待用户验收。

收尾验证记录：用户已确认实现通过。024 经备份、51表恢复指纹核对、恢复库演练后应用开发样本库，50张原业务表原字段不变；实际HTTP盲盘/揭示/重复揭示拒绝/默认明盘冒烟通过，两张冒烟单正常作废并保留。完整 E2E 本次一次执行153+18=171/171全绿、exit 0，50ms门槛与原断言未改，无需性能例外；483单测及构建结果沿用，AF-056历史记录保留。详情见 STOCKTAKE_SPEC §14.2；按授权合并推送并更新完成状态后停止，不开始B6e-2。

合并执行记录：功能已非快进合并并推送 `9c788eda06cf3715926743de1fab8deae7e80307`，checkout/merge/push/远端HEAD核对exit均0。B6e-1完成状态通过 `codex/b6e-1-closeout` 更新并非快进合并推送；后续B6e-2不启动，AF-056/B6i和AF-057继续保留。

## B6e-3 清单完整性与锁仓口径（2026-11-14）

| 日期 | 决定 | 状态 | 规格 |
|---|---|---|---|
| 2026-11-14 | ACK 覆盖部分发货及其行锁；出库汇总一次批量，未收妥仅计已登记且 UUID/正文未匹配的去重记录，未登记/实时队列不得推断为零 | 生效 | STOCKTAKE_SPEC §16 |
| 2026-11-14 | 令牌显式绑定订单 id/status/revision、已收事实数/最新接收时间、读数与发现行版本集合；变化后 409“清单已变化，请重新核对”，保留漂移阻断与事务/幂等 | 生效 | STOCKTAKE_SPEC §16 |
| 2026-11-14 | 盘点期间更正包括业务日期更正，沿用 assertWarehouseOpen；无迁移，规格/实现/验收三笔后停止，不合并推送；不做转移、PDA盘点、历史迁移 | 生效 | STOCKTAKE_SPEC §9/16、REPORT_SPEC §11、DOMAIN_RULES §2 |

实施验证记录（非新增业务决定）：B6e-3规格2d1d20c、实现74b2fa3，第3笔验收。完整test509/509、build exit0；完整E2E一次155+18=173/173全绿，失败/跳过/重试均0、exit0，原两条拖拽性能断言通过、50ms门槛不变。专项12/12、浏览器1/1及1440/1280已复核；早期测试准备/页面统一冲突文案断言修正记录见 STOCKTAKE_SPEC §16.1。无迁移，未写开发样本库、未合并推送；代码完成待用户验收，三笔提交后停止。AF-057代码闭环待验收，AF-056/B6i与B6e其他后续能力保留。

## B6e-2 独立发现行（2026-11-14）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | 用户授权盘盈方案A：025新增stocktake_discovery_lines，快照外且该仓当前零账面的有效商品可登记；同单商品唯一，独立包克与原因必填，终态不可增改删，非空拒绝down | 生效 | STOCKTAKE_SPEC §15 |
| 2026-11-14 | Web POST/PATCH/DELETE discoveries，编辑与删除校验version，写审计/幂等并递增盘点revision；详情与合并分页明细返回发现行，盲盘仍隔离账面/差异 | 生效 | STOCKTAKE_SPEC §15 |
| 2026-11-14 | 发现行基数0，预览令牌绑定id+version集合；回写复验零账面、行集合、窗口/漂移/ACK，与普通差异同事务写库存/流水/审计/终态，不修改固定快照 | 生效 | STOCKTAKE_SPEC §15、DOMAIN_RULES §11 |
| 2026-11-14 | 四笔提交后停止，不合并推送、不应用开发样本库；锁仓补全/批量/键盘/默认折吨等继续后置。B6e-1停止记录保留为已完成阶段历史 | 已废弃 | 实施阶段已执行；被2026-11-14用户验收后的B6e-2收尾授权取代，见STOCKTAKE_SPEC §15.2 |
| 2026-11-14 | B6e-2验收通过；备份、指纹核对后应用025到开发样本库，实际HTTP核验发现行预览/回写/422/终态拒绝；按指定--no-ff命令合并推送，更新完成状态497/172/0后停止，不开始B6e-3 | 生效 | STOCKTAKE_SPEC §15.2、IMPLEMENTATION_PLAN B6e-2 |

实施验证记录（非新增业务决定）：B6e-2规格 `8a28c12`、迁移/API `9d1fcc8`、页面 `188801a`，第4笔为验收。完整test 497/497、build exit 0；完整E2E一次154+18=172/172全绿，失败/跳过/重试均0、exit 0，两条原拖拽性能断言通过且50ms门槛未改。新增14项API、盘点/迁移93项、浏览器定向5项与窄屏复验均通过，1440/1280截图已复核；早期文案断言、仅认快照的核对SQL及窄屏列宽问题和处理记录见STOCKTAKE_SPEC §15.1。代码完成待用户验收，025未应用开发样本库、未合并推送；完成四笔提交后停止，AF-056/B6i与AF-057继续保留。

收尾执行记录：用户已验收B6e-2。025经备份、51表恢复指纹核对和演练后应用开发样本库；首次触发器权限失败已使用既有本地管理员连接核对恢复，最终applied、3个触发器齐全，50张原业务表未变。实际HTTP发现行预览与回写3包/0.8123吨、单条流水、完成状态、已有库存/重复422、终态改删409全部通过，原库存其他格与原流水不变、窗口释放、冒烟记录保留。验证记录f687f7a，功能已按指定--no-ff命令合并并推送 `4ea1ede2df695a0994ae1b7fc95166062a2bc053`，checkout/merge/push/远端HEAD核对exit均0。497/172/0沿用，完成状态文档经codex/b6e-2-closeout非快进合并推送后停止，不开始B6e-3。

## B8b 身份与个人中心（2026-11-17）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-17 | 原新密码按字符长度≥12、含字母数字 | 已废弃；由本日B8b UTF-8字节规则取代 | OPS_PAGES_SPEC §3/8 |
| 2026-11-17 | 用户批准028字段与/me资料、会话列表/撤销、改密、退出；保留/auth兼容；账号来自会话，仅Web与Origin白名单写入 | 生效（用户明确确认） | OPS_PAGES_SPEC §8.1/8.2 |
| 2026-11-17 | 新密码UTF-8 12–72字节含英文字母数字；旧超长仍可登录并在Web/PDA/小程序提示改密；秘密不进审计/日志/草稿 | 生效（用户明确确认） | OPS_PAGES_SPEC §8.3 |
| 2026-11-17 | 连续5次失败持久锁15分钟，成功清零；锁中429含剩余时间且不比较密码、不续锁，到期重新计数；与HTTP限流独立 | 生效（用户确认与技术落实） | OPS_PAGES_SPEC §8.3 |
| 2026-11-17 | owner行锁、事务内复验epoch/会话；改密更新哈希/时间/epoch、撤销全端会话、审计同事务；阻止并发旧密码签发及双改密 | 生效（用户明确确认） | OPS_PAGES_SPEC §8.3 |
| 2026-11-17 | 旧会话补UUID与既有8小时反推创建时间；down对任一会话及owner扩展非默认数据先拒绝；上次登录取当前会话之前审计，无证据显示未知 | 生效（既定字段技术落实） | OPS_PAGES_SPEC §8.1/8.2 |
| 2026-11-17 | PDA仅下次联网401后重新认证，队列/UUID/正文保留；完整验证和1440/1280截图；五笔提交后停，不合并推送 | 技术规则生效；提交暂停约束已废弃，由本日B8b验收收尾授权取代 | OPS_PAGES_SPEC §8.4；IMPLEMENTATION_PLAN B8b |
| 2026-11-17 | B8b用户验收通过；备份/指纹后应用028到开发样本库，验证显示名、会话和5次锁定，SQL清锁恢复；禁止开发库改密；合并推送后标记629/234/0并停止，不开始B8c | 生效（用户明确授权） | OPS_PAGES_SPEC §8.5；B8B_ACCEPTANCE；IMPLEMENTATION_PLAN B8b |

## 1. 系统与边界

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-06 | 单用户系统，保留登录、审计、备份；不做多租户、RBAC、多级审批 | 已废弃（由 2026-12-01「基础多用户 041」取代：只做 admin/operator 双角色与账号管理，仍不做多租户/复杂 RBAC/审批） | AGENTS.md、`MULTI_USER_SPEC.md` |
| 2026-11-06 | 替代老系统，四端（Web/API/PDA/小程序）全新实现 | 生效 | AGENTS.md、README |
| 2026-11-06 | 不连生产，只用本地库 | 生效 | AGENTS.md |
| 2026-11-09 | 入库只录包数与总吨数，不扫码，不用件重推算 | 已废弃（由多货主规格 2026-11-27 取代） | DOMAIN_RULES §1；`MULTI_OWNER_SPEC` §9.3/C1（件重行逐件录，聚合行仍包/吨；仍不扫码、不用统一件重推算） |
| 2026-11-10 | 扫码是辅助：只预填与打印凭证，不参与库存计算 | 生效 | OUTBOUND_FACT_SPEC、DOMAIN_RULES §1.3 |
| 2026-11-09 | 库存只能经 Web 明确确认变更；冻结不等于出库 | 生效 | AGENTS.md、DOMAIN_RULES |

## 2. 单据与库存

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-09 | 负库存一律禁止 | 生效 | DOMAIN_RULES §1.5 |
| 2026-11-09 | 历史导入单只读，不可更正、不可撤销 | 生效 | DOMAIN_RULES |
| 2026-11-09 | 已入账单据纠错走更正单（GZ-），不改原值 | 生效 | DOMAIN_RULES §3 |
| 2026-11-09 | 业务日期可回填、不晚于今天、入账后锁定；报表按入账日归月 | 生效 | DOMAIN_RULES §2、REPORT_SPEC |
| 2026-11-09 | 短装/溢装允许；短发按实发确认，剩余待发 | 生效 | DOMAIN_RULES §5 |
| 2026-11-10 | 短关：原因必填，不动库存、不计出库量，不可重开 | 生效 | B5C_SPEC §5 |
| 2026-11-10 | 分批发货：一次确认一条发货记录，按单计不按车计 | 生效 | B5C_SPEC §3 |
| 2026-11-10 | 已出库/已短关由人工结单，不按数字自动判定 | 已废弃 | 被 2026-11-12 用户“发满自动结单、未满保留待发”裁定取代；短关仍须人工填写原因 |
| 2026-11-10 | 完成发货要求待发为 0，否则引导短关 | 生效 | B5C_SPEC §4 |
| 2026-11-10 | 短关后允许整单撤销；不开放单批发货记录撤销 | 生效 | B5C_SPEC §9.1 |
| 2026-11-10 | 更正作用于发货记录行（`shipment_line_id`），兼容 B5a 订单行口径 | 生效 | B5C_SPEC §9.1 |
| 2026-11-10 | 盘点锁仓范围含分批发货的每次确认 | 生效（多货主规格补充：整仓锁 + 同仓串行） | STOCKTAKE_SPEC §9；`MULTI_OWNER_SPEC` §13.3/Q9 |
| 2026-11-09 | 取样：条码级标记，不扣库存、不写流水 | 生效（多货主规格补充：按货主隔离；`sample_marks` 由 B5c 建表） | DOMAIN_RULES §6；`MULTI_OWNER_SPEC` §7.7/C13（表当前不存在，B5c 建表时带 `owner_code`） |
| 2026-11-10 | 样品出库仍是整包出库，按人工实发扣库存 | 生效 | DOMAIN_RULES §5.2 |

## 3. 主数据

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-10 | 商品由本系统维护，取消只读（推翻 B4a） | 生效 | MASTER_DATA_SPEC §2 |
| 2026-11-10 | 商品编码手工填写，外部有含义不可重编 | 已废弃（由多货主规格 2026-11-27 取代） | NUMBERING_SPEC §5；`MULTI_OWNER_SPEC` §4.1/C15（UUID 身份，`external_code` 可空可改别名，历史编码快照保留） |
| 2026-11-10 | 客户/供应商/仓库编码系统生成，不可编辑 | 已废弃（由多货主规格 2026-11-27 取代） | NUMBERING_SPEC §3；`MULTI_OWNER_SPEC` §2/C3（供应商改货主，编码沿用 S；客户 C、仓库 W 规则继续沿用） |
| 2026-11-10 | 编码：客户 C+5 位、货主（原供应商）S+4 位、仓库 W+2 位；用尽报错不扩位 | 生效（多货主规格：S 语义改为货主编码，格式不变） | NUMBERING_SPEC §3；`MULTI_OWNER_SPEC` §2.5/C3 |
| 2026-11-10 | 切换时统一重编主数据编码，旧码存 `legacy_code` | 生效 | CUTOVER_PLAN §7.1 |
| 2026-11-10 | 商品分类单层，不建树；只用于筛选，不进报表分组 | 生效 | MASTER_DATA_SPEC §3 |
| 2026-11-11 | 车牌唯一，隐式建档；**不做车辆合并功能** | 生效 | MASTER_DATA_SPEC §7 |
| 2026-11-10 | 客户/供应商可有多个收货/送货档案，默认项唯一 | 已废弃（由多货主规格 2026-11-27 取代） | MASTER_DATA_SPEC §5–6；`MULTI_OWNER_SPEC` §2.2/C30（供应商送货档案改货主 `party_type=owner`；客户收货档案与默认唯一继续沿用） |
| 2026-11-10 | 车辆隐式建档：保存单据时车牌不存在则自动创建 | 生效 | MASTER_DATA_SPEC §7 |
| 2026-11-10 | 车辆别名表不做，只做归一化 | 生效 | MASTER_DATA_SPEC §7 |
| 2026-11-10 | 商品库存资格 `inventory_eligible` 与来源分离；条码目录商品永不参与库存 | 生效 | MASTER_DATA_SPEC §2 |
| 2026-11-10 | 库存预警本期不做，`min/max_alert_tonnes` 字段删除（随下一次主数据迁移执行） | 生效 | MASTER_DATA_SPEC §2、PARITY_MATRIX |
| 2026-11-10 | 往来对账（客户欠款/供应商应付）明确不做 | 生效 | DOMAIN_RULES §8 |

## 4. 单据字段与类型

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-10 | 单据类型：入库 采购入库/退货入库/其他；出库 销售出库/样品出库/退货出库/其他 | 已废弃（由多货主规格 2026-11-27 取代） | MASTER_DATA_SPEC §9；`MULTI_OWNER_SPEC` §1.3/Q2/C13（首版仅采购入库/销售出库/样品出库/其他；退货/调拨/借出预留禁用） |
| 2026-11-10 | 退货类型保留为分类，RMA 流程后置 | 已废弃（由多货主规格 2026-11-27 取代） | MASTER_DATA_SPEC §9；`MULTI_OWNER_SPEC` §1.3/Q2/C13（退货类型仅预留、首版禁用；RMA 仍后置） |
| 2026-11-10 | 编号不按类型分前缀，统一 RK/CK/GZ/PD | 生效 | NUMBERING_SPEC §2 |
| 2026-11-10 | 单据号 3 位流水、999/日；历史 4 位号保留并兼容解析 | 生效 | NUMBERING_SPEC §2 |
| 2026-11-10 | 出库单增加柜号、收货人/电话/地址；入库增加送货联系人/电话 | 生效 | MASTER_DATA_SPEC §9，批次 B4e |
| 2026-11-10 | 明细增加型号快照、合同号、行备注 | 生效 | MASTER_DATA_SPEC §9，批次 B4e |

## 5. 打印与导出

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-09 | 打印走积木报表，不自行排版；延后接入 | 生效 | PRINT_SPEC |
| 2026-11-11 | 积木先本地开发调试，上线后配置云端积木地址即可，不改代码 | 生效 | PRINT_SPEC（配置表存地址） |
| 2026-11-10 | 积木批量导出为 ZIP，不是合并 PDF；由服务端逐单调用 + pdf-lib 合并 | 生效 | PRINT_SPEC §5.1 |
| 2026-11-10 | 打印要有进度弹窗：1–2 张同步，≥3 张异步，按单计进度 | 生效 | PRINT_SPEC §5.2 |
| 2026-11-10 | 补打需填原因，纸上标「补打 第 N 次」 | 生效 | PRINT_SPEC §6 |
| 2026-11-10 | 积木不可用时降级为简易 HTML 打印，标注「非套打」 | 生效 | PRINT_SPEC §9 |
| 2026-11-10 | 送货单按本次发货打印，参数为单号 + 第几次 | 生效 | PRINT_SPEC §5.3 |
| 2026-11-10 | 扫码清单走导出（XLSX），不走积木打印 | 生效 | OUTBOUND_FACT_SPEC §5 |
| 2026-11-10 | 打印模板 JSON 收进仓库 `docs/references/print-templates/` | 生效 | PRINT_SPEC §5.4 |
| 2026-11-09 | Web 导出 XLSX 为主，CSV 可选；上限 10 万行 | 生效 | WEB_UX_SPEC、UX_STANDARDS |

## 6. 报表

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-09 | 报表口径 D1–D7：入账日归月、切账快照、更正不双计、周转率公式、FIFO 库龄、不可验证标注 | 已废弃（更正分类部分） | 更正计调整部分由 2026-11-12 B5c-2 有效收发量裁定取代，其余 D1–D7 继续有效 |
| 2026-11-10 | 报表不提供口径切换，一套口径 | 已废弃（被 2026-11-12 重述视图取代） | REPORTS_PAGE_SPEC §2；由 B5d-2 查询口径决定取代 |
| 2026-11-10 | 分批发货后出库量取流水，不直接累加发货记录 | 生效 | REPORT_SPEC「分批发货后的出库量」 |

## 7. 界面与交互

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-10 | 工作台=干活，看板=看数；看板只读可下钻 | 生效 | WORKBENCH_SPEC |
| 2026-11-10 | 图表用 ECharts，按需注册、自封组件、不引 wrapper | 生效 | WORKBENCH_SPEC §5 |
| 2026-11-10 | 三层操作：页头单主操作、工具栏、行内最多 3 个入口 | 生效 | WEB_UX_SPEC §2 |
| 2026-11-10 | 点击行切换选中，双击打开详情 | 生效 | WEB_UX_SPEC §4 |
| 2026-11-10 | 复选框不受撤销资格限制，历史单也能选来导出 | 生效 | WEB_UX_SPEC §4 |
| 2026-11-10 | 排序三态：升/降/取消，取消回默认 | 生效 | WEB_UX_SPEC §4 |
| 2026-11-10 | 列宽可拖、总宽增长不挤压、按列 key 持久化到服务端 | 生效 | WEB_UX_SPEC §9.1 |
| 2026-11-10 | 表头吸顶 | 生效（实现待后续批 `codex/web-header-sticky`，该分支未合并；48px 视口偏移暂不生效） | LIST_UX_AUDIT P1（待实现） |
| 2026-11-10 | 密度切换、列宽自适应、单元格复制 | 生效 | LIST_UX_AUDIT P1（待实现） |
| 2026-11-10 | 命令面板 Ctrl+K、行快速预览、滚动位置恢复 | 生效 | LIST_UX_AUDIT §7（P1） |
| 2026-11-10 | 批量操作后给撤销 toast | 生效 | WEB_UX_SPEC §4（待实现） |
| 2026-11-10 | 表单未保存离开确认 + 本地草稿 | 两个新建页的离开确认与分键规则已废弃，由「新建表单草稿槽位」取代；其他表单继续生效 | WEB_UX_SPEC §10 |
| 2026-11-10 | 写操作按钮统一加锁 + 幂等键；查询类用 300ms 防抖 | 生效 | UX_STANDARDS §13 |
| 2026-11-10 | 错误按类型给中文文案与动作，禁止暴露异常原文 | 生效 | UX_STANDARDS §10 |
| 2026-11-10 | 界面禁止开发术语与英文库值，名称优先、编码辅助 | 生效 | UX_STANDARDS §11 |
| 2026-11-11 | 全站统一视觉：间距只用 4/8/16/24、字号 4 档、卡片 12px 圆角、行高 44/36、页面骨架三模板 | 生效 | VISUAL_SPEC |
| 2026-11-10 | 实体输入必须联想（含拼音首字母），禁止精确手打 | 生效 | UX_STANDARDS §12 |
| 2026-11-09 | 不做暗色模式、AI 建议、协作、大面积动效 | 生效 | LIST_UX_AUDIT §7 |
| 2026-11-09 | 分页不做无限滚动 | 生效 | LIST_UX_AUDIT §5 |

## 8. 审计与运维

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-10 | 成功事件与失败尝试分开保存，统一投影查询 | 生效 | AUDIT_PAGE_SPEC、B6C 系列 |
| 2026-11-10 | raw 仅详情按需读取，递归脱敏，旧接口收紧 | 生效 | AUDIT_PAGE_SPEC §4 |
| 2026-11-11 | B6c-3 审计默认近 7 个上海自然日，统计按当前筛选、仅完整今天标今日；首次/换筛选用结果区骨架，排序翻页保留旧数据 | 生效 | AUDIT_PAGE_SPEC §4、§7 |
| 2026-11-11 | 审计页头单一导出入口；时间线导出先回列表，全部/本页/选中按记录计，XLSX 跟随可见列，10 万条硬上限 | 生效 | AUDIT_PAGE_SPEC §8 |
| 2026-11-10 | 审计不可修改、不可删除，支持按年导出 | 生效 | AUDIT_PAGE_SPEC §8 |
| 2026-11-09 | 消息中心只做系统通知，保留 90 天 | 生效 | OPS_PAGES_SPEC |
| 2026-11-09 | 备份保留 30 日备 + 12 月备；恢复需输入确认词并先备份当前库 | 生效 | OPS_PAGES_SPEC |

## 9. 切换

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-11 | **不迁移历史单据**（115 入库 / 415 出库不导入），查旧单回老系统 | 生效 | CUTOVER_PLAN §5 |
| 2026-11-11 | **不承接未完成单据**：切换前老系统四项清零（待确认入库、未完成出库、进行中盘点、待补传） | 生效 | CUTOVER_PLAN §8 |
| 2026-11-11 | 期初库存只导：仓库、商品、包数、吨数、业务日期（=导入日）；客户/供应商/车辆走主数据另行导入 | 部分取代（由多货主规格 2026-11-27 增加货主维度） | CUTOVER_PLAN §5；`MULTI_OWNER_SPEC` §14.10/C14（期初增加默认货主维度；其余字段不变） |
| 2026-11-11 | 切换日 = 用户实际导入期初库存那天，由用户自己操作 | 生效 | CUTOVER_PLAN §5 |
| 2026-11-10 | 期初库存导入后锁定，只能走库存调整 | 生效 | CUTOVER_PLAN §5 |
| 2026-11-10 | 七项校验必须为 0，否则回退老系统 | 生效 | CUTOVER_PLAN §6 |

## 9.1 专项批次

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-11 | **B6i 性能专项**：排序绘制 579ms、反查翻页 850ms、10 万行导出 45.6s，一次还清，排在 B7b 之前 | 生效 | README §1.3 |
| 2026-11-11 | **B10 上线专项**：打印真实模板联调、切换演练、备份恢复演练，排在 B5c 之后 | 生效 | README §1.3、CUTOVER_PLAN |
| 2026-11-11 | 文档冻结：不再新增大文档，新规则写进现有文档，新增文件必须先在 README 登记 | 生效 | README §1.2 |
| 2026-11-11 | **B4e 单据字段扩展**：柜号、合同号、行备注、收货地址快照、送货联系人、单据类型落库，排在 B4d 之后 | 生效 | README §7.1 |
| 2026-11-11 | **B4f PDA 文案改口**：只改文案不改功能，B4d 合并后立即做 | 生效 | PDA_SCAN_SPEC §8.1 |
| 2026-11-14 | **B7c 全站界面走查与优化**：放在 Web 功能全部完成（B8a-c）之后，小程序/PDA/打印之前；三小步：走查 → 修复 → 复验 | 生效 | IMPLEMENTATION_PLAN 主链 |
| 2026-11-18 | **B8c 用户验收通过并完成收尾**：029应用开发样本库并完成备份、指纹、通知生成/去重/解除/已读角标/受限清理冒烟；B8全部完成，停止，不开始B7c | 生效 | OPS_PAGES_SPEC §9、archive/acceptance/B8C_ACCEPTANCE.md |
| 2026-11-16 | **B7c 改为按范式重构**：按 A 现代 SaaS / B 专业 ERP / C 业务表单 / D 系统配置四类页面重做布局，不再只做间距统一 | 四类分工生效；旧名称已废弃，由 2026-11-18「主题与布局命名」取代 | IMPLEMENTATION_PLAN、enterprise-uiux |
| 2026-11-16 | **开发样本库可写**：审查与修复阶段允许加字段、改数据、重置样本；生产迁移仍须备份与回滚方案 | 生效 | AGENTS.md 开发库条款 |
| 2026-11-16 | **多用户为未来可能**：现在不建 RBAC，但新代码不得写死单用户假设（操作人、owner、审计按字段取，不硬编码） | 已废弃（「现在不建 RBAC」由 2026-12-01「基础多用户 041」取代；「不硬编码操作人/owner/审计」继续沿用） | 全项目、`MULTI_USER_SPEC.md` |
| 2026-11-14 | 小程序、PDA、打印顺延到 B7c 之后；打印按积木集成处理，不自行排版 | 生效 | IMPLEMENTATION_PLAN 主链 |
| 2026-11-11 | **B8d 小程序补页**：补入库、库存、流水三个只读页 | 生效 | README §7.1 |
| 2026-11-11 | **B4g Web 清点工作台**：扫码/手输/批量粘贴、实时进度、撤销、带入实发，排在 B4e 之后 | 生效 | README §7.1、OUTBOUND_FACT_SPEC §5.1 |
| 2026-11-11 | **B6j 改为设计系统**：token、共享组件、裸值 lint；不审“好不好看”，只定“怎么统一” | 生效 | IMPLEMENTATION_PLAN 主链 |
| 2026-11-11 | **界面全量评审推迟**到页面全部完成后（B7b 后），不审将被重写的旧页；每批可做轻量对照 | 生效 | IMPLEMENTATION_PLAN |

## 10. 端
| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-09 | PDA 离线扫码、补传、目录版本，保持现状 | 生效 | CATALOG_PAGE_SPEC、IMPLEMENTATION_PLAN |
| 2026-11-11 | PDA 连续扫描：常驻焦点、即扫即存、声音反馈、撤销上一条；参考旧项目做法但不沿用其流程 | 生效 | PDA_SCAN_SPEC，批次 B11 |
| 2026-11-11 | PDA 扫码双模式：广播优先，键盘楔兜底；action/key 可配置 | 生效 | PDA_SCAN_SPEC §2.1 |
| 2026-11-11 | 小程序定位：WMS 的只读查询延伸，只查进出库单、流水、库存；不面向客户、不做交易、不做下单与退货 | 已废弃（由多货主规格 2026-11-27 取代） | README；`MULTI_OWNER_SPEC` §8.7/C5/Q15（仅纸单有限写入选择，不确认/不扣库存；只读查询仍保留） |
| 2026-11-11 | 小程序「退货上下文」**不做**（退货流程后置，且小程序不交易） | 生效 | — |
| 2026-11-11 | **frozen 降级为「结束扫码」标记**：不再作为单据状态，不阻断确认；计划与明细在生成第一条发货记录后锁定 | 已废弃 | 由 2026-11-12 B5c-1 衔接取代：保留扫码标记，锁定发货记录；部分发货仍可改计划 |
| 2026-11-11 | **Web 清点工作台**：扫码/手输/批量粘贴三通道、实时进度、一键带入实发、可撤销；只做计数与预填，不扣库存 | 生效 | OUTBOUND_FACT_SPEC §5.1 |
| 2026-11-11 | **PDA 手工输入完整条码**：扫不出时手输，回车计入；PDA 不做模糊搜索 | 生效 | PDA_SCAN_SPEC §4.1 |

## B4d 实施裁定（2026-11-11）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-11 | 单行实发可填 0，全单全 0 拒绝；空值 422 指出行，替代旧“扫码行不能填 0” | 已废弃（页面空白必填部分） | 被 2026-11-12 B5c-3 页面空白转零裁定取代；接口明确数值、单行可零及全单全零拒绝继续有效 |
| 2026-11-11 | B4d 新增发货 #1，实发由其汇总；新单序固定、旧单兼容只读取值，补传不改实发/快照/库存 | 生效 | OUTBOUND_FACT_SPEC §11 |
| 2026-11-11 | 发货接口/表用整数克，库存沿用精确四位吨数；多批发货和更正发货行关联留 B5c | 生效 | OUTBOUND_FACT_SPEC §7、§11，B5C_SPEC §3.1 |
| 2026-11-11 | 经用户确认：B4d 016 同步调整更正明细主键为“更正单 + 原单行”，兼容同商品多行；关联发货行留 B5c，非空更正明细拒绝回退 | 生效 | OUTBOUND_FACT_SPEC §11，016 |
| 2026-11-11 | 经用户再次确认：本轮 B4d 保持原开工范围，保留 frozen 兼容；scan_closed_at 与扫码/单据状态拆分留后续，替代本轮期间扩大 B4d 范围的排期口径 | 已废弃 | 被本日 B4d 收尾补修裁定取代：OUTBOUND_FACT_SPEC §12 |
| 2026-11-11 | B4d 收尾补修：结束扫码不比较计划、不改单据状态；016 增加 scan_closed_at 并转换历史 frozen；仅 open 且无发货记录可重新扫码；确认自动结束扫码 | 生效 | OUTBOUND_FACT_SPEC §12、B5C_SPEC §3.1 |
| 2026-11-11 | outbound_orders 无 updated_at；历史结束时间依次取 scan_submissions.created_at、scan.freeze 审计时间、created_at 兜底，应用记录须披露来源 | 生效 | OUTBOUND_FACT_SPEC §12 |
| 2026-11-11 | 页面、错误诊断和 XLSX 日期统一上海时区 YYYY-MM-DD HH:mm:ss，公共 formatter 使用 sv-SE | 生效 | UX_STANDARDS、OUTBOUND_FACT_SPEC §12 |
| 2026-11-11 | 迁移校验和兼容同内容 LF/CRLF 行尾；新记录统一 LF 哈希，原记录不改，内容变化或非 applied 状态仍拒绝。应用 016 时发现 013/015 原存 LF 与 Windows 检出 CRLF 不一致 | 生效 | OUTBOUND_FACT_SPEC §12、db/migrate.ts |

## B5c-1 实施衔接（2026-11-12）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-12 | 按本轮开工范围：019 仅加四列；部分发货可改现有行计划，已生成发货记录与业务日期不变；明细增删保留为完整 B5c 后续目标 | 生效 | DOMAIN_RULES §2.2/§5.1、B5C_SPEC §2.1/§15.1 |
| 2026-11-12 | B5c-1 以新增 shipments 命令提供分批，旧 confirm 暂保留单次兼容；页面和旧入口统一留 B5c-3 | 已废弃 | 被本日用户最后裁定“confirm 保留严格别名、两入口统一状态规则”取代 |
| 2026-11-12 | 完成时间取显式完成审计时间或自动完成的最后发货时间；短关四列保存关闭时包/克，零值亦阻止迁移回退 | 生效 | B5C_SPEC §15.1、019 |
| 2026-11-12 | 整单撤销核对全部发货操作后按商品一次补偿，保留逐次记录与后续库存依赖保护；部分发货可撤，已撤销继续存 cancelled | 生效 | DOMAIN_RULES §5.1、B5C_SPEC §15.1 |
| 2026-11-12 | 用户最后裁定：confirm 保留为 shipments 别名，共用锁、校验与幂等；发满自动 confirmed，未满 partially_shipped；complete 不能绕过待发检查。本步不改页面调用，分批界面留 B5c-3 | 生效 | DOMAIN_RULES §5.1、B5C_SPEC §2/§15.1 |
| 2026-11-12 | 已发货后的扫码补传沿用 B4d 只追加不改库存，覆盖部分发货与短关；Web 清点不因此重新开放编辑 | 生效 | B5C_SPEC §15.1 |
| 2026-11-12 | B5c-1 收尾：新计划包数、克数不得低于该行已发量，低于或终态编辑均 422；待发归零须显式完成；逐行保存审计前后值，发货记录与库存不变。取代 B5C_SPEC §12 原“可改到已发以下”描述 | 生效 | DOMAIN_RULES §5.1、B5C_SPEC §7/§12 |
| 2026-11-12 | 用户批准 B5c-1 独立应用 019 至开发样本库并合并推送；取代 B5C_SPEC §15 原“B5c-2 前不得合并”限制；不开始 B5c-2 | 生效 | B5C_SPEC §15 |

## B5c-2 发货行更正（2026-11-12）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-12 | 按本轮开工要求：020 为更正行增加可空发货行引用、索引和外键；仅单批且唯一匹配回填，非空引用禁止回退 | 生效 | B5C_SPEC §9.1、020 |
| 2026-11-12 | 更正目标为原始发货行，单批自动归属、多批必选且验证原单/原行；NULL 历史沿用订单行，有效量只累计未抵消更正。库存保护、历史单拒绝、版本链与幂等继续沿用 | 生效 | B5C_SPEC §9.1 |
| 2026-11-12 | 发货行 BIGINT 使用十进制字符串传输；整单撤销按本单发货与更正的流水时序核对，保留外部库存动作依赖保护 | 生效 | B5C_SPEC §9.1 |
| 2026-11-12 | 无发货行的 016 前本地单据，以原入账流水保留数量并兼容更正/补发/撤销；不补造历史发货记录，不将缺失的现代发货记录误判为旧单 | 生效 | B5C_SPEC §9.1 |
| 2026-11-12 | 用户合并裁定：收发更正对称计入有效收发量，按更正入账日归月；调整只留盘点/期初，更正明细保留且不双计 | 生效 | REPORT_SPEC §10、DOMAIN_RULES §7 |
| 2026-11-12 | 用户合并裁定：更正后的状态、待发、短关剩余与审计统一按 B5C_SPEC §9.1；020 不新增状态列，完成时间不清空 | 生效 | B5C_SPEC §9.1 |
| 2026-11-12 | 用户合并裁定：每张更正单每条订单行限一个原发货行，明确提示另开更正单，详情展示批次；半年观察后再评估主键 | 生效 | B5C_SPEC §9.1 |
| 2026-11-12 | 用户验收 B5c-2 后授权：备份后应用 020 到 3307 开发样本库、执行四项冒烟、提交外部文档、合并推送并更新完成状态；取代实现阶段“仅隔离库验证”的执行边界。B5c-3 未开始，换新会话 | 生效 | B5C_SPEC §16.3、IMPLEMENTATION_PLAN B5c-2 完成记录 |

## B5c-3 分批发货界面（2026-11-12）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-12 | 差异为本次实发减该行待发，正数溢发、负数欠发、空白显示「—」；有效已发与待发只取后端值，前端差异仅展示，不判断提交资格 | 生效 | B5C_SPEC §8、§17 |
| 2026-11-12 | 完成发货在所有行包/克待发为零时可用，有待发禁用并提示「还有待发，请继续发货或短关」；终态不重新开放操作 | 生效 | B5C_SPEC §4、§8 |
| 2026-11-12 | B5c-3 页面空白实发按零提交，全单全零禁止；溢发原因在确认弹窗逐行输入，现有发货接口最终校验。取代 B4d 页面空白必填，接口仍提交明确数值 | 生效 | B5C_SPEC §4、§8、§17；OUTBOUND_FACT_SPEC §8/§11 的页面必填规则由此取代 |
| 2026-11-12 | 本批复用 shipments/complete/short-close，不新增接口；现有发货 GET 补充后端逐行数量与预填。仅做详情界面和打印占位，不做真实打印、PDA、报表口径或更正界面 | 生效 | B5C_SPEC §11、§15、§17 |
| 2026-11-12 | 批准三提交（范围同步、界面实现、验证记录），test/build/E2E 与 1440/1280 截图后停止，不合并、不 push；截图仅存 .local/evidence，不写开发样本库 | 已废弃（停止与禁止合并部分） | 被本日 B5c-3 功能验收后的视觉修复与合并授权取代；保留隔离验证和截图存储约束 |
| 2026-11-12 | B5c-3 功能通过；补修 AF-049～052：数量列加宽不换行、差异合并显示符号与状态、原因标签只写「溢发原因」；AF-053 留 B6j | 生效 | B5C_SPEC §8/§17.3、AUDIT_FINDINGS |
| 2026-11-12 | 视觉补修后重截 1440/1280 详情与确认弹窗，运行 test/build/完整 E2E，再以 `merge: b5c-3 shipment ui` 执行 no-ff 合并并推送，报告 hash 与远端 HEAD | 生效 | B5C_SPEC §17.3、IMPLEMENTATION_PLAN B5c-3 |
| 2026-11-12 | AF-054 取代上一轮列宽配置：商品最小 200，三数量列各 130，实发列 160，差异列 200；商品名称与非空合同/备注两行省略 + Tooltip，空值不占位，仅表格内部横向滚动；完成截图及全量回归后再次合并推送 | 生效 | B5C_SPEC §8/§17.4、AUDIT_FINDINGS AF-054；AF-053 控件样式仍留 B6j |
| 2026-11-12 | AF-054 1280 复测：只改差异单元格为两行左对齐、逐行 nowrap，状态仅在第二行；保留列宽策略和确认弹窗，测试及界面回归后合并推送 | 生效 | B5C_SPEC §8/§17.5；取代表格差异单行展示要求，差异业务语义不变 |

## B5d-1 追加式业务日期更正（2026-11-12）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-12 | 021 仅新增日期更正表，已入账原单追加版本链并审计/幂等，不改原日期/发货日期/库存/报表归期；独立 POST/GET，详情和列表显示有效日期 | 生效 | REPORT_SPEC §11、DOMAIN_RULES §2 |
| 2026-11-12 | 原日期 NULL 的旧单拒绝日期更正，422 使用指定提示；不补录、不改变旧列可空性、不猜日期；补 audited 旧单拒绝且数据不变测试 | 生效 | REPORT_SPEC §11、DOMAIN_RULES §2 |
| 2026-11-12 | B5d-1 一个指定 feat 提交，运行 test/build/完整 E2E 后停下，不合并、不 push；仅隔离验证，不应用开发样本库 | 已废弃：被同日 B5d-1 验收收尾授权取代 | IMPLEMENTATION_PLAN B5d-1、REPORT_SPEC §11 |
| 2026-11-12 | B5d-1 验收通过；授权开发样本库 3307 备份→指纹→应用021→冒烟，更新完成状态333/134/0后no-ff合并推送master；停止，B5d-2换新会话 | 生效 | REPORT_SPEC §11.2、IMPLEMENTATION_PLAN B5d-1 |

## B5d-2 报表重述读模型（2026-11-12）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-12 | basis=posted\|restated 由查询参数切换，默认 posted；查询和导出固定 asOf、库存流水水位及日期更正水位；取代 2026-11-10「不提供口径切换」 | 生效 | REPORT_SPEC §10.1、DOMAIN_RULES §2.3 |
| 2026-11-12 | B5d-2 只做报表读模型、契约与现有导出口径；posted 实际余额独立保留，重述余额缺少可定位锚点/事件时为 null 并标不可验证；不改页面、日期更正写入、库存链路，不做 T0 或迁移 | 生效 | REPORT_SPEC §10.1、IMPLEMENTATION_PLAN B5d-2 |
| 2026-11-12 | B5d-2 三提交：文档同步、读模型与契约、验证记录；完成后停止，不合并、不 push | 已废弃（停止与禁止合并部分） | 被同日 B5d-2 验收收尾授权取代；三笔实现提交保留 |
| 2026-11-12 | 用户更正桥接等式：同一事件集覆盖入账月与重述月并集（含区间外月份、未归期）；逐行 inRange，month=null 附 reason；所有行总 delta 为零，单月允许非零，查询与导出共用 bridge | 生效 | REPORT_SPEC §10.1 |
| 2026-11-12 | 日期更正水位保留 UUID 最大值，但重放固定可见记录集合，不假定 UUID 递增；默认实际余额字段不变，重述余额独立返回；无新增迁移 | 生效 | REPORT_SPEC §10.1 |
| 2026-11-12 | B5d-2 周转分子按所选 basis 归期，日均库存分母及 FIFO 保持入账序列；完整日受 asOf 限制，无法归期出库不以零计算重述周转 | 生效 | REPORT_SPEC §10.1 |
| 2026-11-12 | B5d-2 用户验收通过，349/134/0；授权更新完成状态、以 merge: b5d-2 report restatement 非快进合并并推送 master；本批无迁移，收尾后停止，B6j 换新会话 | 生效 | IMPLEMENTATION_PLAN B5d-2、REPORT_SPEC §10.3 |

## B6j-1 token 与检查（2026-11-12）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-12 | B6j 分步执行：B6j-1 仅目标 token、CSS 变量输出与 Web 检查；共享组件、页面迁移和 AF-053 留后续。全局主题保留 borderRadius=8 及所有原有效值，目标卡片 12/控件 8 留 B6j-2 接入 | 生效 | VISUAL_SPEC §13、IMPLEMENTATION_PLAN B6j-1 |
| 2026-11-12 | 目标间距 4/8/16/24；常规字号 20/16/14/12，KPI 专用 fontSize.kpi=28；颜色只以语义名映射调用方 AntD token。补充原“字号四档”决定：四档仅指常规文字，KPI 单列 | 生效 | VISUAL_SPEC §3/§12/§13 |
| 2026-11-12 | 检查仅 apps/web/src：颜色 hex/rgb/命名色、所有数值圆角和所有非零非百分比裸 padding；padding 裸 4/8/16/24 同样违规。token/CSS 变量引用放行，裸 fallback 检查。取代本轮最初 padding 范围中的歧义表述 | 生效 | VISUAL_SPEC §13.3 |
| 2026-11-12 | allowlist 按 file/kind/value/reason/计划批次逐项登记且限制出现次数；旧项报告、新项失败，不允许整目录豁免；不扫不改小程序/PDA | 生效 | VISUAL_SPEC §13.3 |
| 2026-11-12 | 批准三提交：规格与台账、token 与脚本、验证记录；检查用例、单测与构建完成后停止，不合并、不 push。页面视觉不变，不为截图改基础设施或写样本库 | 已废弃（停止及禁止合并部分） | 被本日 B6j-1 用户验收后的收尾授权取代；三实现提交、页面视觉与样本库边界保留 |
| 2026-11-12 | B6j-1 用户验收通过，401/134/0（E2E 134 沿用 B5d-2 基线，本批未重跑）；授权更新完成状态与 check:design-tokens 命令记录，以 merge: b6j-1 design tokens 非快进合并并推送 master。本批无迁移，收尾后停止，不开始 B6j-2 | 生效 | VISUAL_SPEC §13.6、IMPLEMENTATION_PLAN B6j-1 |

## B6j-2 共享 UI 与审计 pilot（2026-11-12）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-12 | 只新增 PageShell、Card、SectionTitle、Toolbar、StatusTag、EmptyState、StatCard 七个纯展示壳；不导入 feature、不含业务判断。StatusTag 接收展示状态与受限语义类型，审计结果/危险操作的业务映射留在现有审计标签模块。 | 生效 | VISUAL_SPEC §14 |
| 2026-11-12 | 只迁移操作记录列表、时间线和详情壳。BusinessList 仅允许通过明确的 design shell 接入替换外壳；表格列/内部、排序、分页、导出、查询和缓存保持原样。全局 AntD borderRadius 仍为 8；不调整表格行高或字重。 | 生效 | AUDIT_PAGE_SPEC §16、VISUAL_SPEC §14 |
| 2026-11-12 | 新壳及 KPI 使用 VISUAL_SPEC 既有排版档位；行高/字重 token 只可用于这些壳，不传播到 BusinessList 表格。紧凑空态最大高度 120px，颜色、间距、字号、圆角均走语义设计 token/CSS 变量，不提供裸色或裸圆角覆盖参数。 | 生效 | VISUAL_SPEC §3、§14 |
| 2026-11-12 | 改前改后截图必须来自同一隔离合成数据集、同一记录/筛选/视图和相同滚动位置；仅对比同状态证据。不修改截图基础设施、冒烟数据源或开发样本库。 | 生效 | AUDIT_PAGE_SPEC §16 |
| 2026-11-12 | 一个提交 `feat(web): shared ui components and audit pilot`；完整本地验证后停止，不合并、不 push，不开始其他迁移。 | 已废弃（停止及禁止合并部分） | 被 2026-11-13 B6j-2 KPI 修订与合并推送授权取代；原实现提交和范围边界保留 |
| 2026-11-13 | B6j-2 用户验收通过，合并前只修审计 KPI 布局：四项使用 repeat(auto-fit, minmax(180px, 1fr))，最多四列，等高、标签与数字对齐；只改 statistics.tsx 与 StatCard 的布局。补 1440/1280 截图，重跑 test/build/完整 E2E/check:design-tokens 后，非快进合并到 master 并推送；不开始其他批次。 | 生效 | VISUAL_SPEC §14.2、IMPLEMENTATION_PLAN B6j-2 |

## B6j-3 保留页面外壳迁移（2026-11-13）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-13 | 保留页面外壳迁移，不含后续重建页面；仅入库/出库列表、主数据六页签页头与工具条、登录展示壳。审计保持原样作回归，库存/目录/盘点/报表/B7b 工作台不动 | 生效 | IMPLEMENTATION_PLAN B6j-3、VISUAL_SPEC §15、MASTER_DATA_SPEC §13 |
| 2026-11-13 | BusinessList designShell 默认 false，仅入库/出库新增显式 true；视图工具条用独立 designViewToolbar 显式开启，并同时受 designShell 限定。审计已有接入保持不变，不改变其他调用方或共享组件默认样式。表格引擎、查询、分页、导出、筛选及现有交互完全不变 | 生效 | VISUAL_SPEC §15 |
| 2026-11-13 | 本批迁移文件消除对应裸值并删除 allowlist 条目，不增加豁免；检查现有条目必须从 34 下降，新裸值仍失败 | 生效 | VISUAL_SPEC §15 |
| 2026-11-13 | 入库/出库/主数据/登录各 1440/1280 截图；排除页面和审计按同数据同状态截图验证零变化；运行完整 E2E、test/build/token 检查，不改截图基础设施、不写开发样本库 | 生效 | VISUAL_SPEC §15、IMPLEMENTATION_PLAN B6j-3 |
| 2026-11-13 | B6j-3 使用单提交 feat(web): migrate list shell master data and login，完成后停止，不合并、不 push | 已废弃（停止及禁止合并部分） | 被 2026-11-13 B6j-3 用户验收收尾及 B6j-4 授权取代；原实现提交边界保留 |
| 2026-11-13 | B6j-3 验收通过；补收尾文档后以 merge: b6j-3 retained page shells 非快进合并并推送 master，报告 hash 与 exit code；随后继续 B6j-4 AF-055，B6d 排在其后 | 生效 | IMPLEMENTATION_PLAN B6j-3、VISUAL_SPEC §15.2 |

## B6j-4 AF-055 列表状态列遮挡（2026-11-13）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-13 | 仅修入库/出库列定义与滚动配置：状态/入账状态默认 140px、最小 90px、nowrap，固定在右侧操作列左边；其他列宽不变，scroll.x 覆盖最终可见列宽及选择列之和，不改查询与业务逻辑 | 生效 | VISUAL_SPEC §16、IMPLEMENTATION_PLAN B6j-4 |
| 2026-11-13 | 补入库/出库 1440/1280 截图，运行 test/build/完整 E2E/token 检查；以 fix(web): keep list status column readable 提交，通过后非快进合并推送；B6d 排在本批之后 | 生效 | VISUAL_SPEC §16、IMPLEMENTATION_PLAN B6j-4 |

## B6d 拆分与 B6g 顺序（2026-11-13）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-13 | B6d 拆为 B6d-1 页面骨架与 B6d-2 新增能力；B6g 联想搜索顺延到 B6d-1 之后，理由：联想搜索不影响目录页结构；其余批次顺序不变 | 已废弃（拆分范围由本日 B6d-2 只读查询决策取代；B6g 顺序保留） | IMPLEMENTATION_PLAN 主链、CATALOG_PAGE_SPEC §16 |

## B6g 持久化搜索（2026-11-13）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-13 | 选 A：后端持久化 search_text；数据联想的正确规格入口为 UX_STANDARDS §12，不是 WEB_UX_SPEC §12 | 生效 | UX_STANDARDS §12.8、WEB_UX_SPEC §12 |
| 2026-11-13 | 使用 pinyin-pro 精确版本 3.29.5，MIT 许可证（包内 LICENSE，Copyright (c) 2022-present zh-lx）；默认多音字，无人工词库；仅写入/回填时转换 | 生效 | UX_STANDARDS §12.8、apps/api/package.json、package-lock.json |
| 2026-11-13 | 商品=编码+名称+型号+名称/型号全拼与首字母；客户/供应商=编码+名称+旧编码+名称全拼与首字母；车辆=归一化车牌+原车牌；小写、去空白/标点、按片段去重，超 512 字符明确拒绝且不截断 | 生效 | UX_STANDARDS §12.8 |
| 2026-11-13 | 022 为四表增加 nullable VARCHAR(512) 与非唯一普通索引；四表任一 search_text 非 NULL 则拒绝 down；同函数同步所有应用写入，独立幂等脚本只补 NULL；授权开发样本库备份后迁移及回填 | 生效 | UX_STANDARDS §12.8、022_master_search_text |
| 2026-11-13 | 本批复用分页接口，q 优先、keyword 兼容；空词按编码分页、管理列表启停筛选不变、候选只启用且商品限库存资格；车辆继续归一化搜索；完整联想其他目标不在本次交付 | 生效 | UX_STANDARDS §12.8、IMPLEMENTATION_PLAN B6g |
| 2026-11-13 | B-tree 不能为前后通配提供范围定位；开发样本 428 个启用库存商品/377 个启用客户的 EXPLAIN 均未选 search_text 索引；各 10 个不同词服务端 p95（nearest-rank）为 6.878/3.381ms，低于 150ms；只对本机样本可接受，不代表生产/放大量，超过阈值后报告并提出方案，不擅自缓存 | 生效 | UX_STANDARDS §12.8、B6G_ACCEPTANCE |
| 2026-11-13 | 本次持久化检索交付按 B6g-1 收尾：先逐条复核两个 E2E 红灯、各连续三次记录实测；稳定失败必须修复，不改 50ms 长任务门槛或放宽断言；确认的长任务偶发记录原始分布并归 B6i；完整主套件全绿、022 已应用且四表 search_text 无 NULL 后才允许合并推送，随后停止，不启动 B6g-2 | 生效 | UX_STANDARDS §12.8、B6G_ACCEPTANCE、AUDIT_FINDINGS |
| 2026-11-13 | B6g-2 接入现有 Web MasterSelect 与车辆字段：300ms 防抖、满 1 字符、q 与旧 keyword 调用兼容、20 条分页、取消旧请求并隔离响应；候选只启用且商品限库存资格，已选详情独立回填，不展示不可用候选；车辆保留可输入新车牌；加载 Spin、分类型空态和键盘操作；不改后端/数据库及其他列表筛选 | 部分已废弃：MasterSelect 空词规则由下条取代，其余生效 | UX_STANDARDS §12.9、IMPLEMENTATION_PLAN B6g-2 |
| 2026-11-20 | 为让用户展开后可直接浏览资料，MasterSelect 主动展开空词时可读第一页；仅聚焦、渲染不读取。每类首页缓存 60 秒，新增或编辑后失效，输入词取消首页请求。车辆、候选资格与 300ms 防抖不变。固定底部建档、条件分页与键盘复制见规格。 | 生效 | UX_STANDARDS §12.9 |
| 2026-11-20 | 明细连续录入优先：选中后 Tab 到当前行包数。已废弃 046267c 中 Tab 进入候选复制按钮的交互，由 F2 定位高亮候选的复制按钮取代；分页及建档只在展开时可聚焦。 | 生效 | UX_STANDARDS §12.9 |

## B6d-2 目录只读查询（2026-11-13）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-13 | B6d-2 限定为当前目录条码/规格搜索、规格聚合、条码版本轨迹及只读扫描测试；任意两版对比、XLSX 导出、上传错误 CSV、候选放弃（含迁移）与交接证据投影移至 B6d-3 | 生效 | CATALOG_PAGE_SPEC §16、IMPLEMENTATION_PLAN B6d-2/B6d-3 |
| 2026-11-13 | 规格聚合按 source_spec 分组，输出条码数、总重量、最小/最大/平均重量；重量是指标，不作分组键 | 生效 | CATALOG_PAGE_SPEC §4 |
| 2026-11-13 | 当前目录搜索仅匹配条码和规格，不支持商品名；目录快照不含商品名，当前解析流程不填充旧商品映射，避免依赖不完整关联产生错误命中 | 生效 | CATALOG_PAGE_SPEC §3 |
| 2026-11-13 | 条码版本轨迹包含已发布版本和已校验待发布候选，并返回版本状态供界面映射为中文展示 | 生效 | CATALOG_PAGE_SPEC §§3、12、16 |

## B6d-3a 目录只读对比与导出（2026-11-13）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-13 | B6d-3 拆为 B6d-3a 与 B6d-3b；3a 仅任意两版对比、当前命中集 XLSX、上传错误 CSV；候选放弃和交接证据投影归 3b | 生效 | IMPLEMENTATION_PLAN B6d-3a/B6d-3b、CATALOG_PAGE_SPEC §16 |
| 2026-11-13 | 当前视图 XLSX 导出完整搜索/筛选命中集而非当前页，列与屏幕一致（条码、规格、重量、版本），最多 100,000 行；超限 422；校验屏幕 versionId，当前版变化返回 409；复用流式 writer，不整表载入内存，产物不持久化 | 生效 | CATALOG_PAGE_SPEC §§3、12、16 |
| 2026-11-13 | 上传解析收集全部错误但最多返回 500 条；错误含行号、最多 200 字符的原始行及原因；超限明确提示，仅随 422 返回并由页面生成 CSV，不落库/保存新增错误明细；既有 source_bytes 与失败安全审计不变 | 生效 | CATALOG_PAGE_SPEC §§6、12、16 |
| 2026-11-13 | 现有 diff 接口增加 against；缺省沿用 baseVersionId，不存在返回 404，存在但未校验返回 422，两版均须已校验或已发布；查询分页处理，不整表载入。当前只有单目录，不加 catalog_id 或跨目录校验；将来引入多目录时补归属校验 | 生效 | CATALOG_PAGE_SPEC §§5、12、16 |
| 2026-11-13 | 错误 CSV 对以公式字符开头的单元格添加文本前缀以防表格软件执行输入；接口错误数据仍保留原始截断行 | 生效 | CATALOG_PAGE_SPEC §6 |

## B6d-3b 整版候选放弃（2026-11-13）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-13 | Q1=B：候选是一整份目录版本，不做逐条放弃/跳过/部分发布；放弃仅禁止该版发布，不阻断其他合格候选 | 生效 | CATALOG_PAGE_SPEC §§7、17 |
| 2026-11-13 | Q2=A：普通同内容重传返回匹配的已放弃版本及状态，不自动新建或恢复；不按条码建立永久黑名单 | 生效 | CATALOG_PAGE_SPEC §§7、17 |
| 2026-11-13 | Q3=B：不可原位撤销放弃；显式重建分配新版本、使用当前基准，旧放弃证据保留 | 生效 | CATALOG_PAGE_SPEC §§7、12、17 |
| 2026-11-13 | Q4=B：交接预期扫码记录数来自 PDA 已登记事实快照，目录放弃不扣减预期数、不豁免未收齐事实 | 生效 | CATALOG_PAGE_SPEC §§9、17 |
| 2026-11-13 | Q5=A：原因必填，服务端操作人/时间，放弃和成功审计同事务；同键同请求成功重放，新键重复放弃/已发布放弃422，同键异正文409 | 生效 | CATALOG_PAGE_SPEC §§12、17 |
| 2026-11-13 | 旧基准候选发布前重算差异并重新确认（原 CATALOG_PAGE_SPEC §7） | 已废弃（由本日“基准已变拒绝发布，需重建候选”决定取代） | CATALOG_PAGE_SPEC §7 |
| 2026-11-13 | 基准已变时拒绝发布，需重建候选；规格与现有实现一致，不自动重算/改写旧基准 | 生效 | CATALOG_PAGE_SPEC §§7、17 |
| 2026-11-13 | 行数骤减 >50% 触发二次确认（原规格验收项） | 已废弃（由本日“≥50% warning + 前端确认 backlog”取代） | CATALOG_PAGE_SPEC §§6、13、15 |
| 2026-11-13 | 行数骤减 ≥50% 定义为上传返回 warning + 前端确认，记 backlog，本批不实现，不做服务端发布硬门禁 | 生效 | CATALOG_PAGE_SPEC §§6、13、15、17；IMPLEMENTATION_PLAN B6d-3b |
| 2026-11-13 | 023 新增追加式 catalog_candidate_abandons；version_id 用有符号 INT、正值 CHECK、父版本外键 RESTRICT；operation_id CHAR(36) UNIQUE；不改父键，非空 down 在 DDL 前拒绝 | 生效 | CATALOG_PAGE_SPEC §17 |
| 2026-11-13 | 候选详情下分页只读展示基准版本已登记交接摘要；无证据显示未知，不推断实时设备状态；已放弃候选保留历史/轨迹/差异可查 | 生效 | CATALOG_PAGE_SPEC §§9、12、17 |
| 2026-11-13 | B6d-3b 用户验收通过；查重命中 abandoned 时提示补充匹配版本号：「与第 X 版内容一致，该候选已放弃；如需重新处理，请显式重建候选」，其他状态文案不变、前端不改；授权备份后应用 023 到开发样本库并冒烟，再合并推送，B6d 全部结束 | 生效 | CATALOG_PAGE_SPEC §7、B6D_3B_ACCEPTANCE |

## B6f 库存页分阶段交付（2026-11-14）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | B6f 拆分为 B6f-1 页面骨架与 B6f-2 库存读模型/交互；B6f-1 仅迁移现有库存小计、在库列表、全局最近 20 条流水和调整入口，不改接口、查询及调整行为 | 生效 | IMPLEMENTATION_PLAN B6f-1/B6f-2、STOCK_PAGE_SPEC §12 |
| 2026-11-14 | B6f-2 的待发/可发与库龄必须通过新的库存读模型按一致快照提供；不能用前端基于计划总量或当前页数据推算 | 已废弃（交付合并部分） | 被本日 B6f-2a/b/c 拆分决定取代；保留后端一致快照和前端不推算原则 |
| 2026-11-14 | B6f-1 保持当前调整提交方式，不新增二次确认弹窗；是否增加由 B6f-2 决定 | 生效 | STOCK_PAGE_SPEC §12 |

## B6f-2a 本页待发/可发（2026-11-14）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | B6f-2 拆成 a 本页待发/可发、b 库龄、c 流水交互/固定合计行/调整二次确认决策；本轮只做 a，三提交后停止，不合并推送 | 已废弃（停止/合并边界及 b/c 固定合计行归属部分） | a 合并边界由本日用户验收后授权取代；b/c 固定合计行归属及 b 开工由本日 B6f-2b 决定取代 |
| 2026-11-14 | 待发只计 open / partially_shipped，删除库存规格旧承接表述；按订单行分别 max(计划－有效已发,0)，包/克独立，再按本页仓×品一次批量聚合；软删与其他状态不计，扫码不参与 | 生效 | STOCK_PAGE_SPEC §§3、11、12 |
| 2026-11-14 | 扩展原库存列表 onHand/pending/available 与 asOf/watermark；同事务读取，可发允许负数但仅展示；前端不重算，负数错误色及 tooltip「待发超过在库」 | 生效 | STOCK_PAGE_SPEC §12 |
| 2026-11-14 | 响应名称统一 subtotal，改正规格中的 summary，不改现有小计契约与口径；保留分页/排序/筛选/导出，导出只增加待发/可发两列 | 生效 | STOCK_PAGE_SPEC §§8、10、12 |
| 2026-11-14 | 本批水位采用返回业务内容摘要；asOf 为数据库 UTC 读取时间且不参与 token；不承诺历史重放或全库序号，不以时间变化使原导出失效 | 生效 | STOCK_PAGE_SPEC §12 |

执行记录（2026-11-14，非新增业务决定）：B6f-2a 规格 `b9649e6`、实现 `07073e7`；代码和本地验证完成，待用户验收。446 项 test、构建通过；Web 主套件首轮测试分隔符问题已修正并按影响范围复验，146+18 项均有通过记录，详情见 B6F_2A_ACCEPTANCE。验收随第三笔提交后停止，未合并推送，b/c 未开始。

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | 用户验收 B6f-2a 通过；完整主/目录 E2E 必须全绿后提交固定列规则、以 --no-ff 合并推送，再更新完成状态并停止；不开始 B6f-2b | 生效 | B6F_2A_ACCEPTANCE 合并前完整验证、STOCK_PAGE_SPEC §12、IMPLEMENTATION_PLAN B6f-2a |
| 2026-11-14 | 固定列边缘遮挡先检查表内横滚；有横滚且滚动可见全文属正常交互，无横滚溢出检查 ellipsis，有省略号但 tooltip 为空按数据问题核查；不能仅凭截图认定列宽不足 | 生效 | AUDIT_FINDINGS 固定列判定规则、WEB_UX_SPEC §9.1 |

合并执行记录（2026-11-14，非新增业务决定）：合并前完整 E2E 主146/146、目录18/18，一次全绿、exit 0，无失败/跳过/重试；固定列规则与验证记录提交 `da741c7`。功能以 --no-ff 合并推送 `ae20ebd3758c294d8ca1a7f90213e4f630354a6b`，远端 HEAD 已核对一致，checkout/merge/push/核对 exit 均 0；446 项 test 与构建通过记录沿用。B6f-2a 已完成、用户验收通过，文档收尾后停止，B6f-2b/c 未开始。

## B6f-2b 固定合计行与库龄合并（2026-11-14）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | 本批仅固定合计行与库龄合并；固定合计行由 c 移至 b。三笔提交（规格/实现/验收）后停止，不合并推送；行内展开/流水抽屉/调整二次确认仍归 c | 已废弃（仅停止/合并边界；由本日用户验收后合并授权取代，其余范围仍生效） | STOCK_PAGE_SPEC §12、IMPLEMENTATION_PLAN B6f-2b/c |
| 2026-11-14 | BusinessList 可选表底固定合计，未传行为不变；库存页只累加本页后端包/克/待发/可发，保留负数，全部缺值为「—」，subtotal 仍为全筛选在库小计 | 生效 | STOCK_PAGE_SPEC §12 |
| 2026-11-14 | 库存页改用 0–30/31–60/61–90/91–180/>180 新五档，复用 D7 FIFO；不可归龄单列，五档已归龄克数＋不可归龄克数＝在库克数，误差 0；报表原五档不变 | 生效 | STOCK_PAGE_SPEC §§4、12，REPORT_SPEC §7 |
| 2026-11-14 | 库龄在原库存列表事务内一次查询本页所有仓×品并返回，统一 asOf/watermark；50 行 1 次列表 HTTP、1 次库龄批量 SQL，禁止 N+1；调整成功刷新统一响应，合计同步更新 | 生效 | STOCK_PAGE_SPEC §12 |

执行记录（2026-11-14，非新增业务决定）：B6f-2b 规格 `2873cc9`、实现 `9c59f33`；代码与本地验证完成，待用户验收。468/468 test、build exit 0；完整 E2E 首轮主149/150，唯一失败为旧库存重量断言同时命中新增合计行，限定真实 tbody 数据行后完整重跑主150/150＋目录18/18全绿，exit 0，无失败/跳过/重试。50 行1次列表 HTTP、1次库龄批量 SQL，service 7读+3事务；1440/1280已复核，token既有22/新增0；详见 B6F_2B_ACCEPTANCE。第三笔验收提交后停止，未合并、未推送，不开始 c。

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | 用户验收 B6f-2b 通过；按指定命令以 --no-ff 合并推送，更新完成状态 468/168/0，收尾后停止，不开始 B6f-2c | 生效 | STOCK_PAGE_SPEC §12、B6F_2B_ACCEPTANCE、IMPLEMENTATION_PLAN B6f-2b |

合并执行记录（2026-11-14，非新增业务决定）：规格/实现/验收三提交已以 --no-ff 合并为 `7f751d8d2719bb77de6b6e0562c760da4b2f683e`（`merge: b6f-2b stock aging and summary`），推送 origin/master 成功；功能推送后远端 HEAD 与 refs/heads/master 均为该 hash，checkout/merge/push/核对 exit 均 0。468/168/0 全绿记录沿用，本次仅合并与文档收尾。收尾文档通过 codex 分支提交后以 --no-ff 合并推送；不开始 B6f-2c。


## B6f-2c 行内展开、商品流水与调整确认（2026-11-14）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | 本批启用行内 Peek、按商品流水抽屉、最小流水页与调整二次确认；取代 b 收尾记录中 c 未开始状态；三笔提交后停止，不合并推送 | 已废弃（仅停止/合并边界；由本日用户验收后合并授权取代，其余范围仍生效） | STOCK_PAGE_SPEC §12、IMPLEMENTATION_PLAN B6f-2c |
| 2026-11-14 | Peek 上限 200，单条 SQL 分组取 3 条；20/50/100/200 分页不改；首次展开全页批量、同页缓存，翻页/筛选/调整后失效 | 生效 | STOCK_PAGE_SPEC §§5、12 |
| 2026-11-14 | 新增最小只读流水页，仓库/商品精确筛选与分页；抽屉和页面共用查询，前20条一致；带条件跳转及保留库存原筛选的返回入口；不加导出/图表/保存视图；抽屉仅打开请求，关闭不请求 | 生效 | STOCK_PAGE_SPEC §§6、12 |
| 2026-11-14 | 调整二次确认展示前值/后值/差额/原因，取消无请求；确认使用原幂等/版本校验/负库存阻断/三者同事务；成功关闭并刷新 | 生效 | STOCK_PAGE_SPEC §12、DOMAIN_RULES §1 |

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | 用户验收 B6f-2c 通过；按指定命令以 --no-ff 合并推送，更新完成状态 471/170/0；B6f 整体完成，收尾后停止，不开始 B6e | 生效 | STOCK_PAGE_SPEC §12、B6F_2C_ACCEPTANCE、IMPLEMENTATION_PLAN B6f |

合并执行记录（2026-11-14，非新增业务决定）：规格/实现/验收三提交已以 --no-ff 合并为 `c56591a30adc5b3d3145e2f2331fe6b14bfebf22`（`merge: b6f-2c stock peek journal and confirm`），推送 origin/master 成功；功能推送后远端 refs/heads/master 与该 hash 一致，checkout/merge/push/核对 exit 均 0。471/170/0 全绿记录沿用，本次仅合并与文档收尾。收尾文档通过 `codex/b6f-2c-closeout` 提交后以 --no-ff 合并推送；B6f 整体完成，不开始 B6e。

## B7a-1 报表外壳与口径控制（2026-11-14）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | B7a-1 在四个独立报表页复用 ReportShell；不合并路由，不改既有查询或报表语义 | 生效 | REPORTS_PAGE_SPEC §§2、4–7、9 |
| 2026-11-14 | 入账/重述选择由 ReportFilters 写入 URL 并参与查询键；重置其他筛选保留 basis，切换 basis 保留其他筛选 | 生效 | REPORTS_PAGE_SPEC §2 |
| 2026-11-14 | 报表口径条显示 basis、asOf、journalMaxId 与 dateCorrectionMaxId；仅此报表快照元数据区显示水位标识。重述余额不可验证时显示原因，不以零代替未知 | 已废弃：被 2026-11-15 B7a-2 收尾日期更正计数展示决定取代；余额不可验证提示规则仍保留 | REPORTS_PAGE_SPEC §§2、11、16 |
| 2026-11-14 | 报表图表依赖锁定 `echarts@6.1.0`，许可证 Apache-2.0；按需注册、自封组件、不引入 wrapper | 生效 | REPORTS_PAGE_SPEC §9 |
| 2026-11-14 | 报表收藏按报表类型保存在当前浏览器，不保存筛选条件；保存视图仍保留查询条件。B7a-1 将现有三范围导出入口放入页头，打印保持禁用占位 | 生效 | REPORTS_PAGE_SPEC §2 |

## B7a-2 报表图表与汇总卡（2026-11-14）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-14 | 月报默认近 12 个月、周转默认近 6 个月，均为可改日期预设；图表只按当前所选日期范围按月聚合，首末月裁剪，不设固定图窗；取代周转页原本月默认值，完整日规则不变 | 生效 | REPORTS_PAGE_SPEC §§5、6、9；REPORT_SPEC §6 |
| 2026-11-14 | 三页原响应增加服务端 chart 聚合，与表格共享 basis/asOf/双水位，不新增 URL；明细不返回 chart，浏览器不汇总全量行；月报单数跨仓品去重、周转比率按总分子分母重算、库龄不可归龄独立第六段 | 生效 | REPORTS_PAGE_SPEC §9 |
| 2026-11-14 | 卡片采用月报入库/出库/净入库、周转次数/天数、库龄截止库存/超90天占比/不可归龄；超90天比例为已知超龄量除截止库存，不推测未知年龄；卡片和图表本批不可点击，联动归 B7a-3 | 生效 | REPORTS_PAGE_SPEC §§5–9 |
| 2026-11-14 | 复用 ECharts 6.1.0 自封 Chart、按需六模块注册、主题 token 配色与 resize 不重建；加载/空态/错误分开，图表/卡片/表格同响应同步更新，导出不依赖图表 | 生效 | REPORTS_PAGE_SPEC §9 |
| 2026-11-15 | B7a-2 收尾：watermarks 增加 dateCorrectionCount，取同一快照截至 asOf 的全部日期更正条数（含同单修订），不随报表筛选改变；口径条显示「日期更正：N 条」/「无日期更正」，保留数值流水水位与 asOf；dateCorrectionMaxId 仅为契约兼容追踪字段，UUID 不在业务界面展示，仅允许审计原始数据例外；不可验证仍显示原因且不填零 | 生效 | REPORTS_PAGE_SPEC §2；REPORT_SPEC §10 |
| 2026-11-15 | B7a-2 收尾采用短列名「入库（包/吨）」「出库（包/吨）」，仍为有效收发净额；屏幕与 XLSX 共用列定义，双宽度核对完整表头 | 生效 | REPORTS_PAGE_SPEC §5 |

## B7a-3 视觉筛选、下钻与导出（2026-11-15）

| 日期 | 决定 | 状态 | 落到哪 |
|---|---|---|---|
| 2026-11-15 | 仓库 chips 四页通用，方向/类型用于明细与月报；原响应返回按其他条件统计的行数，同维度并集/跨维度交集，与抽屉共用 URL，清除不动 basis；原参数保持兼容 | 生效 | REPORTS_PAGE_SPEC §10 B7a-3 |
| 2026-11-15 | 六条下钻新开页、自动查询、保留日期/仓库/商品/方向/basis，不带导出 token；月报按所点月裁剪，周转行标「周转分子：出库量」，周转点打开该月周转；库存/单据页保留来源上下文，不伪装历史快照 | 新开页要求已废弃，由2026-11-17 B7d同标签路由取代；其余口径生效 | REPORTS_PAGE_SPEC §8/§10 B7a-3 |
| 2026-11-15 | 库龄 band 含五档、超90天组合与独立不可归龄，写 URL；库存概览下钻仅截止日为上海今天启用，否则禁用提示；库龄卡片进入对应库龄结果 | 生效 | REPORTS_PAGE_SPEC §10 B7a-3 |
| 2026-11-15 | 表底只累加可加字段，比率和期初期末显示「—」；全范围实际入账对账独立保留其他库存变动与未知原因，不受方向/类型裁剪，不跨月累加边界 | 生效 | REPORTS_PAGE_SPEC §10 B7a-3；REPORT_SPEC §4 |
| 2026-11-15 | XLSX页头中文元数据/筛选、同屏列名、可加合计与全范围对账附页；文件名按报表和起止日；只复用页面viewToken快照，过期409并提示刷新，不输出UUID/token/内部ID/SQL/接口路径 | 生效 | REPORTS_PAGE_SPEC §10 B7a-3 |
| 2026-11-15 | B7a-3启用B7a-2后置的交互；仅取代2026-11-14“本批不可点击”的阶段限制，B7a-2计算公式与快照规则继续生效。原“四笔提交后停下、不合并”阶段限制已废弃，被本日用户验收后的合并推送授权取代；不做图表类型、新指标、合并报表、B6i性能优化、CSV，收尾后停止 | 生效（阶段限制按本日收尾授权更新） | REPORTS_PAGE_SPEC §10 B7a-3；IMPLEMENTATION_PLAN B7a-3 |
| 2026-11-15 | 原报表导出随库存/更正变化而失效的规则已废弃，由本批原快照导出取代；固定完整筛选读模型，后续入账不改变已查看值，30分钟/256份/序列化256MiB上限，失效或淘汰409不重算；表底为全筛选可加合计，导出主表为所选范围合计、附页为原页面对账 | 生效 | REPORTS_PAGE_SPEC §16 |

## B7c 阶段一：主题与布局命名（2026-11-18）

| 日期 | 决定 | 状态 | 规格 |
|---|---|---|---|
| 2026-11-18 | 主题候选叫 T1 石板蓝、T2 墨紫、T3 暖灰棕；页面叫 Layout A 总览、Layout B 查询核对、Layout C 表单详情、Layout D 资料配置。仅更名，不变更四类页面分工。 | 生效（用户指定命名）；不决定选色 | PAGE_REDESIGN_SPEC §3–4；UI_DESIGN_PLAN §2–4 |
| 2026-11-18 | 只在本地同样本比较指标卡、库存行、入库首错，临时开关和截图不进 Git；提交记录后等用户选色。组件细则仅列待填项，不改正式主题、不启动页面重构。 | 生效（阶段一边界）；不取代 B6j 全局主题和 U01/U02 排版决定 | THEME_TRIAL；VISUAL_SPEC「组件视觉细则（待填）」 |

## B7c 阶段二：T1 暂行图表与颜色源检查（2026-11-18）

| 日期 | 决定 | 状态 | 规格 |
|---|---|---|---|
| 2026-11-18 | T1 石板蓝暂行实施；色位 1 入库、2 出库，排行按指标，3–6 按单图分配。库龄五档按明度、不可归龄独立。热力图保留每日原值；`M/5` 曾列为待评估分档候选。 | 映射继续生效。「主题暂行」已废弃，由 2026-11-19 T1 正式定案取代；`M/5` 候选已由下列同日热力图口径废弃。 | VISUAL_SPEC §4.1；PAGE_REDESIGN_SPEC §3 |
| 2026-11-18 | 采用检查器方案 A：颜色源保留在 Web 扫描内，只允许唯一 Token 模块中 T1 对象的 15 个指定静态字段及恰好六项的色板初始化值。其他位置仍检出相同裸色；不增白名单，不豁免尺寸。 | 检查机制生效；仅“15 个字段”已废弃，由本批次文规则的 16 个字段取代。 | VISUAL_SPEC §13.3 |
| 2026-11-18 | 热力图按带符号的每日合计判空。窗口内有有效非零日才绘图。负值单列“净减少”并显示原始负值，正值按当前窗口 P20/P40/P60/P80 分档，不同正值不足 5 个合并为单档。图例依次为净减少、零、正值档、未知，区间用实际吨数标明。 | 已废弃，由 AF-062 吞吐量着色取代；正值分位及合档规则沿用。 | VISUAL_SPEC §4.1 窗口状态对照表 |
| 2026-11-18 | 细化 B7c 热力图。图例仅列窗口内出现的类别。正值分位取第 ⌈n×p/100⌉ 个观测值，边界去重后左开右闭。请求错误优先，全零用「本期间无收发」，全未知显示不可核验原因。出库对日合计取库存方向。 | 分档与空态继续生效；带符号合计着色已废弃，由 AF-062 取代。 | VISUAL_SPEC §4.1 |
| 2026-11-18 | 聚合按首个可核验上海自然日区分此前未知与其后已知无发生。 | 区分规则生效；“来源待选”已废弃，由下列优先级取代。 | VISUAL_SPEC §4.1 可核验起点 |
| 2026-11-18 | 原热力图 tooltip 只显示日期和入库、出库分项，不显示日合计。 | 已废弃，由下条带符号合计取代。 | VISUAL_SPEC §4.1 |
| 2026-11-18 | 热力图按库存方向显示四位吨：首行日合计，其次入库、出库，保留日期；未知只显示原因，不补零。分位重合时图例注明实际合并档数。刷新失败保留同查询缓存并提示重试；无缓存只显示错误。 | 旧提示顺序已废弃，由 AF-062 取代。缓存与重试仍生效，仅限看板；不改月报和排行的出库口径。 | VISUAL_SPEC §4.1 |
| 2026-11-18 | 起点优先取 `app_meta.go_live_date`，缺失才回退到同快照最早有效流水入账日；响应带日期及来源，起点前未知，起点起可核验无发生为零。无有效起点不得填零。 | 生效；入账与重述共用起点。 | VISUAL_SPEC §4.1 可核验起点 |
| 2026-11-18 | T1 显式设置 `colorTextSecondary` 与 `colorTextTertiary` 为实色 `#52616D`；AntD Typography 次级文字使用 `colorTextDescription`，其别名来自 `colorTextTertiary`，不得依赖默认 alpha 派生。Token 检查器精确要求 16 个静态字段。 | 生效；真实页面 151 个次文样本均须达到 4.5:1 后方可验收。 | VISUAL_SPEC §§4、13.3 |
| 2026-11-18 | VISUAL_SPEC §6.1 是适用于全站所有图表的全局视觉规范；Layout A 首先落地，其他范式后续遵循同一规范。 | 生效；不表示本批启动 Layout A 重构。 | VISUAL_SPEC §6.1；IMPLEMENTATION_PLAN B7c |

## B7c 收尾：T1 正式定案（2026-11-19）

| 日期 | 决定 | 状态 | 规格与依据 |
|---|---|---|---|
| 2026-11-19 | 用户确认 T1 石板蓝为正式产品主题，取代 11-18 的暂行状态。现有色位与 Token 规则不变；本次不启动 Layout 样板页。 | 生效 | [视觉规格 §4](VISUAL_SPEC.md#4-颜色)；[B7c-2 验收记录](archive/acceptance/B7C_2_T1_ACCEPTANCE.md) |
| 2026-11-19 | 接受本机开发样本库的只读一致性快照作为 T1 视觉取证数据源。API 连接独立克隆，认证和取证写入仅限克隆；不授权在源库造数、写入或连接生产。克隆库双尺寸正值、负值、起点前未知 tooltip 共 6 张，是本地真实页面证据，不是生产或现场验收。 | 生效，限本次 T1 验收 | [来源、窗口与逐图索引](./archive/design/B7C_3D_HEATMAP_EVIDENCE.md)；VISUAL_SPEC §4.1 |
| 2026-11-19 | 样本窗口的 116 个已知日中有 51 个净减少日，现有单色块不能区分这些日子的忙闲。将「吞吐量显示强度、净额保留在 tooltip」登记为 P2，不在主题定案时变更计算。 | 已废弃，由 AF-062 吞吐量规则取代 | [AF-062](AUDIT_FINDINGS.md#2-交互与体验)；VISUAL_SPEC §4.1 |

## Layout C 单页试点（例外，2026-11-19）

本批扩展决定（生效）：入库登记可填车号，按出库相同规则归一化、复用或自动建档，在建单事务内保存快照和入库专用关联。工作台展示两类单据及真实状态。原 WORKBENCH_SPEC §10.2「车号仅出库、不增加入库车号」已废弃，由本条及更新后的 §10.2 取代。登记页使用四张卡片（仅此布局决定已废弃，由下条取代）。

入库登记结构压缩（生效，PAGE_REDESIGN_SPEC §五）：单据信息、商品明细两卡，沿用 ProFormList；至少留一行，不固定保留首行；删除和重置均确认，提交锁及幂等不变。仅本页使用表格化录入和 1400px 内容上限。原双位置合计已废弃，由本节「入库同商品多行」的吸底栏单处合计取代，不推广到出库页。

用户批准先在 `/inbound/new` 验证一张整单表单：建单不入账，可在不动库存链路的前提下验证明细逐行纠错、合计和唯一提交区。**生效范围只有登记页**；不启动整类，不改变 A→B→C→D 的整体实施顺序。候选号只读，仅 `dateKey` 与所选业务日相同且预览成功时展示「未占用」；否则显示「创建时按业务日期生成」。候选号不得进入建单正文。见 [PAGE_REDESIGN_SPEC §五](PAGE_REDESIGN_SPEC.md#五表单先让人知道提交后会发生什么)。

入库同商品多行（生效）：登记不入账，确认在原锁与事务中按行承接余额，新入库流水以原行 ID 核验更正及撤销；出库不变。允许复制行或从列表、详情复制业务字段为新待确认单，停用商品必须替换或删除。上一条压缩决定中“双位置合计”已废弃，由仅吸底栏合计取代。见 PAGE_REDESIGN_SPEC §五与 DOMAIN_RULES §3。

入库明细录入（生效，仅 `/inbound/new`）：商品、供应商及仓库的新建入口收进各自下拉底部，保存回填当前字段；包数与吨数隐藏步进箭头，列宽、精度和单位位置按 PAGE_REDESIGN_SPEC §五。不改变出库及建档规则。

## 基础多用户 041：admin/operator 角色与账号管理（生效；**已按用户授权以 `--no-ff` 合并 master：merge `e8061a8`（parents `88451d9` + `d7c6b3b`），代码 HEAD `d7c6b3b`，origin/master 同步 `e8061a8`；合并后收尾在 `codex/multi-user-closeout`（仅 docs/.dsh））

2026-12-01 用户确认团队目标：保留基础多用户，只区分**管理员（admin）**与**仓管员（operator）**；管理员可建/停用/重置仓管员账号；仓管员可建单、扫码/清点、确认入库/发货、盘点，不能撤销/更正/改主数据/关账/账号管理；现有账号回填 admin；不做多租户、复杂 RBAC、审批、找回密码、OAuth。本条取代 `AGENTS.md` 与旧台账「单用户、不建角色权限」的边界，历史行标已废弃并保留。规格见 [MULTI_USER_SPEC.md](MULTI_USER_SPEC.md)；迁移 **041**（040 已用于 P3-0d），分支 `codex/multi-user-basic`（起点 `master@88451d9`）。

| # | 决定（生效，实现口径） | 落点 |
|---|---|---|
| MU-1 | **双角色**：`owner.role ENUM('admin','operator') NOT NULL DEFAULT 'admin'`；存量账号回填 admin；`disabled_at DATETIME(3) NULL`，空=启用。只有两种角色，不做角色表/权限点配置。 | 041、`MULTI_USER_SPEC.md` §2/§3 |
| MU-2 | **迁移守卫**：up 前拒绝 `owner.role`/`disabled_at` 已存在（半迁移）；down 前拒绝存在 `role<>'admin'` 或已停用账号，其余允许只删两列、不删账号行。 | `db/owner-role-migration.ts`、`db/migrate.ts` |
| MU-3 | **角色随会话**：`sessionSchema` 增加 `role`；`/auth/me`、登录响应、`requireAuth` 注入的会话都带角色。Web 登录响应补 `role`；PDA/小程序登录响应同构含 `role`（端侧本批不展示）。 | `contracts/identity.ts`、`contracts/index.ts`、`auth/router.ts` |
| MU-4 | **账号管理 API（admin-only）**：`GET/POST /accounts`、`PATCH /accounts/:username`、`POST /accounts/:username/{disable,enable,reset-password}`；创建默认 `operator`；列表含用户名/显示名/角色/停用时间/最近登录。统一 `requireRole('admin')`（t2 复用到业务守卫）。 | `features/auth/admin-account*.ts`、`middleware/http.ts` |
| MU-5 | **最后 admin 守卫**：停用或降级「最后一个启用的 admin」→ 409 `ACCOUNT_LAST_ADMIN`；不能停用自己 → 409 `ACCOUNT_SELF_DISABLE`。命名/密码规则、用户名唯一、重复停用/启用/角色未变化都用明确错误码，422/409 区分。 | 同上 |
| MU-6 | **并发安全**：账号写命令在同一事务内按 `username` 升序 `SELECT ... FROM owner ... FOR UPDATE` 锁全部账号行后再计算剩余启用 admin，避免两个管理员并发停用/降级架空最后 admin；创建靠主键唯一兜底并发重名。 | `features/auth/admin-account-commands.ts` |
| MU-7 | **停用/重置即撤销会话**：停用删除该账号全部 `sessions`；重置密码改哈希 + `auth_epoch+1` + 删除全部会话；`authenticate` 额外要求 `disabled_at IS NULL`。 | `auth/session.ts`、命令 |
| MU-8 | **登录口径**：密码正确且账号停用才 403 `ACCOUNT_DISABLED`；密码错误仍 401，避免探测账号存在；现有账号登录与权限不变。 | `auth/login.ts` |
| MU-9 | **审计**：`account.read/create/disable/enable/password-reset/role`（kind=`account`，target=username），before/after 只含用户名、角色、启用状态、会话撤销标记，**绝不写密码/哈希/令牌**；失败尝试按 `/accounts` 路由规则记录。 | `audit-registry.ts`、`audit/route-target.ts`、`audit/changes.ts`、命令 |
| MU-10 | **能力矩阵**：仓管员保留建单/扫码/清点/确认入库发货/盘点与全部查询；禁止撤销/作废/短关、数量更正、更正业务日期、主数据/批次/字段配置、关账重开、目录发布/放弃/重建、备份恢复/维护查看、单据编号配置、账号管理。按 `requireRole('admin')` 逐路由落地，不做数据范围权限。 | `MULTI_USER_SPEC.md` §2/§2.1、t2 |
| MU-11 | **不做**：多租户/数据隔离、组织架构、自定义角色、权限点配置、审批流、找回密码/邮箱验证、OAuth/SSO、账号删除、按仓/货主的数据权限。 | — |
| MU-12 | **t2 路由级守卫**：admin-only = 撤销/作废/批量撤销（`document-lifecycle`）、短关（`/outbound/:id/short-close`）、数量更正/未入账改日期/已入账日期更正（`corrections`、`date-corrections`）、库存手工调整（`/stock/adjustments`）、主数据写与商品导入/联系人/车辆/批次/自定义字段及回填（`master-data`、`batches`、`custom-fields`）、关账/重开（`accounting-periods` 写）、单据编号写（`PUT /document-numbering/:kind`）、目录发布/放弃/重建（`catalog`）、全部 `/maintenance/*`（含只读）、`/accounts/*`。未授权统一 403 `ROLE_NOT_ALLOWED`（中文「该账号没有此操作权限，请联系管理员」），校验前拒绝、零写入。 | `routes.ts`、各 feature router、`middleware/http.ts` |
| MU-13 | **t2 保留给 operator**：建单/改计划（含重新扫码）、Web 清点与扫码记录撤销、PDA 扫码回传/交接、确认入库与发货/完成发货、盘点全流程（含揭示/入账/作废/盘盈发现）、库存 peek/候选校验、查询与导出、消息与个人设置、条码目录上传（只建候选，不发布）。渠道只改变客户端能力、不改变角色。 | 各 feature router |
| MU-14 | **t2 审计与测试**：403 失败尝试按路由映射写入 `operation_attempts`（actor=真实账号、code=`ROLE_NOT_ALLOWED`），成功动作 `operation_log.actor` 仍取会话账号；新增 `account-role-matrix.test.ts` 覆盖 34 条 admin-only 反向、operator 正向作业、渠道角色一致与管理员不被误拦；041 成为最新迁移后同步修正 4 个按「最新迁移」计数的迁移测试（custom-fields/index/values、inventory-effective-date），仅补 1 次 down，不改断言口径。 | `apps/api/tests/account-role-matrix.test.ts`、迁移测试 |
| MU-15 | **t3 账号页签**：系统维护页新增第 4 个页签「账号」（不新增侧栏/路由）：列表（用户名/姓名/角色/状态/最近登录）、新建（默认「仓管员」，用户名 2–32 位且以字母数字开头，密码 12–72 字节含字母与数字，姓名可选）、停用/启用（停用二次确认，停用即结束该账号全部登录）、重置密码（弹窗提示旧登录失效）、调整角色（二次确认）。整页 `/maintenance` 仅管理员：仓管员进入显示中文「只有管理员可以进入系统维护」说明，不渲染页签。账号失败文案按契约中文直出（`api/account-error.ts` 白名单），不退化成通用「保存冲突」。 | `apps/web/src/features/accounts/`、`features/maintenance/page.tsx`、`api/account-error.ts` |
| MU-16 | **t3 角色可见性**：Web 以会话 `role`（`features/auth/role-gate.tsx` 的 `useIsAdmin`/`AdminOnly`）隐藏 admin-only 入口：撤销/作废/批量撤销、数量更正与业务日期更正、短关、库存手工调整、基础资料与批次/字段配置写与导入、目录发布/放弃/重建、索引回填重跑、单据终结预览；`完成发货`、建单/改计划、清点与扫码、确认入库与发货、盘点、查询/导出、条码目录上传仍可见。页面隐藏只少走一步，拦截仍以 API 403 `ROLE_NOT_ALLOWED` 为准（中文提示）。单据编号页当前只有只读预览、无写入口，将来落地必须 admin-only。 | Web 各 feature 入口、`MULTI_USER_SPEC.md` §10 |
| MU-17 | **t3 验证**：新增 `tests/e2e/accounts.spec.ts` 两例——① 管理员账号页签新建仓管员（默认角色）、重复用户名中文提示、停用/启用、重置密码、调整角色，并出 1440/1280 截图；② 仓管员 `/accounts` 403 中文、`/maintenance` 中文说明、基础资料写与调整库存入口隐藏、建单与确认入库保留且看不到撤销/更正；`impact-map` 增加 `apps/web/src/features/accounts/` → `accounts.spec.ts`，`features/auth/` 追加 `accounts.spec.ts`。不删断言、不放宽阈值、不加 retries。 | `tests/e2e/accounts.spec.ts`、`tests/e2e/impact-map.json` |

| MU-18 | **t5 收口**：`archive/acceptance/MULTI_USER_ACCEPTANCE.md`、`PRODUCT_MASTER`/`IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`/`DECISION_LOG`/`.dsh` 更新，F1 规格修正，P2-6 迁移号顺延 042；不合并 master。L3：R13（代码 `d9c9a2a`）完整 `npm run test` **825/825**、完整 E2E 主套件 **398 passed + 1 failed**（FL-13 `corrections.spec.ts:192` 日期面板点击时序；隔离 0/15 复现，登记 OPEN）、目录套件 **20/20**；R14（`d38d780`，t5 文档提交，代码字节同 `d9c9a2a`）完整 E2E 主套件 **399/399**、目录套件 **20/20**、exit 0、flaky 0。三个结论分离：L3 R14 通过 ≠ FL-13 关闭 ≠ 可合并（需用户批准）。 | `archive/acceptance/MULTI_USER_ACCEPTANCE.md` §4、`E2E_FLAKE_LEDGER` FL-13/R13/R14 |
规则：①本条只登记基础多用户口径与 t1–t3 实现，不改库存/单据/扫码/盘点业务链路；②角色中文只允许「管理员」「仓管员」，界面与文案不得直接显示 `admin/operator`；③`货主` 仍是业务维度，不是登录/隔离主体；④后续调整角色集合或权限口径须另开分支并重新登记；⑤t1–t6 不写开发样本库；合并已按用户授权完成（merge `e8061a8`），此后改口径须另开分支并重新登记；⑥Web 隐藏入口不替代 API 拦截：页面按会话角色渲染，API 仍以 403 `ROLE_NOT_ALLOWED` 兜底，两者口径不一致时以 API 为准。

## P3-3a 单据行批次/等级/计量模式/件重 042（生效，实现口径）

2026-12-02 按团队目标开工 P3-3a：P3-3 拆两段，本批只做**单据行字段与校验**（042），件重桶库存层归 P3-3b。分支 `codex/p3-3a-line-batch-grade`（起点 `master@2346e2d`），规格 [P3_3A_SPEC.md](P3_3A_SPEC.md)；不合并 master，改库存聚合/扣减口径与 P3-1/P3-2 均不在本批。与 `MULTI_OWNER_SPEC` §5.1/§5.2/§9.3/§10.2 冲突处按本条（已实现且有测试）。

| # | 决定（生效，实现口径） | 落点 |
|---|---|---|
| P3A-1 | **042 加列**：`inbound_lines` 增 `batch_id`/`batch_no_snapshot`/`grade`/`measure_mode`/`piece_weights_json`；`outbound_lines` 增前四列（不存件重明细，实发件重来自发货桶，P3-3b/P4）。`batch_id CHAR(36) NULL` + FK `product_batches(id)` `ON DELETE RESTRICT` + 索引；`grade VARCHAR(32) NULL`；`measure_mode VARCHAR(20) NOT NULL DEFAULT 'package_tonne'` + CHECK(`package_tonne`,`piece_weight`)。 | `042_line_batch_grade.{up,down}.sql`、`db/migrate.ts` |
| P3A-2 | **存量回填**：先加可空 `measure_mode` → `UPDATE ... WHERE measure_mode IS NULL` 回填 `package_tonne` → `MODIFY ... NOT NULL DEFAULT`；批次/等级/件重保持 NULL；库存/流水/单据数量与金额不变。down 有批次/等级/件重/非默认模式时拒绝回退。 | 042、`db/migrate.ts`、`scripts/sql/verify-line-batch-grade.sql` |
| P3A-3 | **批次归属（042 按 B）**：行上只有 `product_code`，没有 `owner_code`/`product_id`，**042 不表达复合外键**；库层只 FK 保证批次存在，货主+商品一致性由服务端按行校验（`LINE_BATCH_OWNER_MISMATCH`/`LINE_BATCH_PRODUCT_MISMATCH`），并显式拒绝「行商品不能唯一定位」（`LINE_PRODUCT_NOT_UNIQUE`）；验收 SQL 把跨货主/跨商品等四类异常计数固定为 0。**A（`product_id` + 复合 FK + 行商品/单头货主一致 + 有批次行 `product_id` 非空）是 P3-3b 前置，不在 042**（见 P3A-12）。 | `features/document-lines/measure.ts`、验收 SQL |
| P3A-4 | **批次启用与快照**：新建单据/新选批次必须启用（422 `LINE_BATCH_INACTIVE`）；编辑未改批次不重校验启用（批次停用后仍可改备注）。批号由服务端按 `batch_id` 写入 `batch_no_snapshot`，客户端不得直写；批次改批号不回写历史单据。 | 同上、`features/{inbound,outbound}` |
| P3A-5 | **等级口径（依附批次）**：层级 = 商品/型号 → 批号 → 等级，**等级挂在批号下，不是独立维度**；有等级必须有 `batch_id`，无批号则等级必须为空（库层 CHECK + 422 `LINE_GRADE_REQUIRES_BATCH`，见 P3A-13）。自由文本 ≤32、trim 后空串=NULL（未分级）；不建等级主数据、不做白名单（D10）；**P3-3a 候选只有契约常量 `batchGradeSuggestions`（优等品/一等品/合格品/等外/协议品），「该货主历史使用值」候选后置、不在本批**；不按等级拦截出库。 | `contracts/line-measure.ts`、`contracts/batches.ts`、`apps/web/src/features/document-lines/measure-fields.tsx` |
| P3A-6 | **计量模式与件重**：按行选择，`measureMode` 省略=package_tonne（每行保留计量口径必填）；按包/吨不得带件重明细；按件重时**批次可选（空=未分批，仅当有批次时校验归属/启用）**，入库行必须带件重明细且 `件数=packages`、`Σ件重=weightGrams`；**件重是具体单件重量、逐个列出，不做重量区间/档位**（选择顺序：产品名称/规格→批号（如有）→等级（有批号才可选）→该组合下的具体件重，如 305.5kg、306.0kg；有包装条码时扫码解析产品/批次/等级/件重，无条码时先按产品信息定位再选具体件重）；件重为**整数克数组**（DB `piece_weights_json`，100 的整数倍、单件 ≤2,000 kg、单行 ≤10,000 件），与全仓 `weightGrams` 口径一致（细化 `MULTI_OWNER_SPEC` §9.3 的「4 位小数吨字符串数组」为整数克，避免浮点转换）；P3-3b 桶层只能按**完全相等的单件重量**归组件数，不得按范围切桶。 | `contracts/line-measure.ts`、`features/document-lines/measure.ts` |
| P3A-7 | **库存口径不变**：确认入库仍按行 `packages`/`weight_tonnes` 写聚合层 `stock` 与 `stock_journal`；`piece_weight` 行在 P3-3a 同样只入聚合层（桶层 P3-3b 才建）；`stock`/`stock_journal` 不加批次/等级/层列，库存与流水指纹零变化。 | `features/inbound/confirm.ts`（未改）、测试 |
| P3A-8 | **API**：入库 `POST /inbound` 行接受 `measureMode`/`batchId`/`grade`/`pieceWeightsGrams`；出库 `POST /outbound` 与 `PATCH /outbound/:id` 行接受 `measureMode`/`batchId`/`grade`；详情行返回 `measureMode`/`batchId`/`batchNo`/`grade`（入库另含 `pieceWeightsGrams`）。错误码 422：`LINE_BATCH_NOT_FOUND`/`LINE_BATCH_OWNER_MISMATCH`/`LINE_BATCH_PRODUCT_MISMATCH`/`LINE_BATCH_INACTIVE`/`LINE_PRODUCT_NOT_UNIQUE`/`LINE_PRODUCT_NOT_EDITABLE`/`LINE_MEASURE_INVALID`（`data.issues`）。软删/停用商品在 HTTP 建单路径先返回 409 `MASTER_DATA_INACTIVE`（零写入）；`LINE_PRODUCT_NOT_UNIQUE` 属函数/服务层批次校验，两层不混写。 | `contracts/{line-measure,inbound,outbound-plan,index}.ts`、`features/{inbound,outbound}` |
| P3A-9 | **测试与边界**：新增 042 up/down/再迁移、存量回填、down 守卫、库层 CHECK/FK、批次跨货主/商品/停用拒绝、grade 空/值、package_tonne/piece_weight 组合、出库创建/编辑保留、HTTP 详情与库存/流水指纹测试；「最新迁移计数」4 个迁移测试与 `product-batches` 边界断言随 042 顺延（只补一次 down、不放宽断言）。Web 行编辑/详情展示归 t2；件重桶层（P3-3b）、P3-1/P3-2、端侧、P2-6 不做。 | `apps/api/tests/line-batch-grade*.test.ts` 等 |

| P3A-10 | **商品层级与维度裁决（2026-12-02，用户最终口径）**：商品主件 = 货主 + 商品名称 + 规格型号（内部 UUID，外部编码可空）；层级 = **商品/型号 → 批号（n）→ 等级（该批号下 n）**；批次可选（空=未分批），**等级依附批次：不存在「无批号但有等级」的货主，无批号=无等级**；件重是商品/批次/等级下的具体单件重量，可无批次；等级不独立、不得与批号并列；货主级维度开关（用不用批号/等级/件重/外部编码/包装）归 P3-3b/后续批次，不在 042。 | `contracts/line-measure.ts`、`features/document-lines/measure.ts`、`P3_3A_SPEC` §2/§3 |
| P3A-11 | **NULL 语义与架构冻结（2026-12-02）**：`batch_id` 为 NULL = 未分批；`grade` 为 NULL = 未分级；**`batch_id` 为 NULL 时 `grade` 必须为 NULL**（无批号=无等级，库层 CHECK）；不加 `batch_status`/`grade_status`；042 不引用尚不存在的货主维度配置/字段模板/配置版本化；只有货主把某维度配置为必填时才禁止该维度 NULL（等级依附批次是结构规则，不是必填配置），**目前无必填配置**；`measure_mode` 仍非空。批次归属数据库硬化、配置版本化/字段模板/货主分类/商品默认计量/离线版本冲突全部后置，不在 t5/042 扩展。 | `P3_3A_SPEC` §2.5、`DECISION_LOG` 规则⑦ |
| P3A-12 | **042 按 B 收口、A 归 P3-3b 前置（2026-12-02 第三方定案）**：042 保持「服务端校验批次归属 + FK 只保证批次存在」，**不在 042 做数据库硬化**。B 验收必须四类异常**各自为 0**：①批次不存在；②行商品不能唯一定位；③批次与行商品不符；④批次与单头货主不符——入库/出库两表分别计数并保留逐行异常清单（`verify-line-batch-grade.sql` §10），异常不得用「清 NULL」掩盖；行写入前归属校验与写行同事务。编辑场景：单头货主不可改（422 `OWNER_NOT_EDITABLE`）；完整明细格式换商品 422 `LINE_PRODUCT_NOT_EDITABLE`，**文案固定「出库计划保存后不能更换明细商品」**（不得提示删除后重加，删行本身是 409），删行/改计划数量仍 409 `PLAN_LINES_IMMUTABLE`；保留旧 `batchId` 不重验归属。**A 的定义**：`product_id` 落行 + 复合外键 + 行商品/单头货主一致 + 有批次行 `product_id` 非空；**A 是 P3-3b 前置，完成时点 = P3-3b 使用件重库存之前**，不在 042。 | `features/outbound/edit-policy.ts`、`features/document-lines/measure.ts`、`scripts/sql/verify-line-batch-grade.sql` §10、`apps/api/tests/{line-batch-grade,plans,boundary-http}.test.ts`、[P3_3A_ACCEPTANCE.md](./archive/acceptance/P3_3A_ACCEPTANCE.md) |

| P3A-13 | **等级依附批次修正（2026-12-02 用户确认，推翻 P3A-10 旧「相互独立」表述）**：层级固定为 **商品/型号 → 批号 → 等级**，不存在「无批号但有等级」的货主；无批号=无等级。落地：①库层 042 两表加 CHECK `batch_id IS NOT NULL OR grade IS NULL`（up/down 同步，down 守卫包含 grade）；②API/契约 `grade` 非空必须 `batchId` 非空，否则 422 `LINE_GRADE_REQUIRES_BATCH`；批次可空、等级可空、件重允许无批次；③Web 未选批次时等级禁用、切换/清空批次清空等级（先批号后等级）；④测试覆盖无批号无等级/无批号有等级 422/有批号无等级/有批号有等级四组合与 UI 联动；⑤文档收回「等级独立」表述；⑥P3-3b 桶键按「型号 + 批号 + 等级 + 具体件重」，无批号无等级。**流程：t4 只做代码/契约/Web/测试/验收草稿，t7 复审、t8 最终收口与 L3；t4 不跑 L3、不合并 master。** | `042_line_batch_grade.{up,down}.sql`、`contracts/line-measure.ts`、`features/document-lines/measure.ts`、`apps/web/src/features/document-lines/measure-fields.tsx`、`tests/e2e/line-batch-grade.spec.ts`、`P3_3A_SPEC`/`P3_3A_ACCEPTANCE`/`DEVICE_ENDPOINT_SPEC`/`MULTI_OWNER_SPEC` |

| P3A-10（旧，已废弃） | **原文（2026-12-02 初稿，已废弃）**：商品主件 = 货主 + 商品名称 + 规格型号（内部 UUID，外部编码可空）；批次、等级、件重是**可选库存维度**，不同货主维度不同；**批次与等级相互独立，等级不得强制依赖批次**；无批号/等级用「未分批/未分级」表达，不阻塞；本批只保证行字段可空、无强制关联、无区间档位（`piece_weight` 原「必须选批次」按此收窄为可选）；货主级维度开关归后续批次。 | **已废弃：被 P3A-13 取代**（无批号=无等级；等级不得独立） |
| P3A-14 | **P3-3a 收口（2026-12-02）**：t3 needs_revision → t5 修复 → t6 pass → t4 等级依附批次修正 → t7 **needs_revision**（T7-1…5）→ t9 修 T7-1/2/3 → t10 **pass** → t8 收口。**L3 在 `c9ce9fb`（代码 `8c8a049` + 收口 docs）一次通过：完整单测 838/838、E2E 主 402/402、目录 20/20，均 exit 0/flaky 0/无重跑**；本行回填为 docs-only。**首版业务需求定稿，专项规格分批收口**：042 按 B、等级依附批次（无批号=无等级）、A 归 P3-3b 前置；P2-6 顺延 **043**；**已按用户授权合并 master（见 P3A-16）**。 | `P3_3A_ACCEPTANCE`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`AUDIT_FINDINGS`、`.dsh` |
| P3A-15 | **后续专项立项（P3-3a 收口时登记，均不在 042）**：①**货主字段贯通 Web/两端**（自定义字段值/字段模板按货主启用，PDA/小程序读取同一口径）；②**无批号件重桶/旧聚合切换**（P3-3b：无批号件重可建桶、桶键可选批次/等级；旧聚合库存切换策略）；③**两端同单晚到重复复核**（PDA/小程序离线晚到记录与 Web 唯一确认的重复/冲突复核）。 | `PRODUCT_MASTER` §7、`DECISION_LOG` |
| P3A-16 | **P3-3a 合并与预览（2026-12-02）**：042 已按用户授权以 `--no-ff` 合并 master：merge **`3ace2b1`**（parents `2346e2d` + `2187fd0`）；P4-1 Web 作业清单规格以 docs merge **`679b014`**（parents `3ace2b1` + `fb2a809`）并入，**origin/master 同步 `679b014`**；合并后收尾 `codex/p3-3a-closeout`（仅 docs/.dsh，不再合并）。**预览克隆 `maozhi_preview_ee33f6c8441a55c0` 042 已应用**（`state='applied'`），库存指纹不变：`stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` 846 行；未写 `maozhi_dev_sample`。顺序固定 **P4-1 → P4-2 → P3-3b**；**FL-13 保持 OPEN**；P2-6 顺延 **043**。 | `P3_3A_ACCEPTANCE` §6、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`.dsh` |

规则：①本批只改单据行字段/校验与契约，不改库存聚合、扣减口径、确认/撤销/更正/盘点链路，也不改扫码与端侧；②批次/等级/件重不进库存键（D2 继续生效）；③批次停用只影响新单据选批，历史单据仍可读；④「等级来源」= 契约常量 `batchGradeSuggestions` 五个建议值（**不含货主历史值；历史值候选后置，见 P3A-5**），服务端只做长度/归一校验，不做白名单；⑤P3-3b 才建 `stock_buckets`、按桶扣减与库存页两层，届时不得回改本批字段语义；⑥**已合并 master（P3A-16）；本收尾分支不再合并；不写开发样本库**；⑦批次与件重可空，**等级依附批次（无批号=无等级）**，任何入口不得把等级写成与批次并列的独立维度；⑧042 按 B 收口，A 不在 042（见 P3A-12）；⑨等级依附批次由「库层 CHECK + 服务端 422 + Web 联动」三重保证，P3-3b 桶键无批号即无等级（见 P3A-13）；⑩**首版业务需求定稿，专项规格分批收口**：旧「等级独立」口径已废弃（P3A-10 历史行保留），等级依附批次为最终口径。

## P4-1 出库作业清单 043 与三端共用 API（生效，实现口径，2026-12-02）

2026-12-02 开工 P4-1（Web 出库作业清单 + 三端共用 API）：分支 `codex/p4-1-work-list`（起点 `master@c08029a`），迁移 **043**，落地 [WEB_UX_SPEC](WEB_UX_SPEC.md) §7.1「首版 P4-1 作业清单」与 [DEVICE_ENDPOINT_SPEC](DEVICE_ENDPOINT_SPEC.md) §5.1；不实现端侧页面（P4-2）、不做件重桶库存（P3-3b）、不改库存聚合/确认口径。P2-6 顺延 **044**。**已按用户批准合并 master：merge `ee6480f`（parents `c08029a` + `d8336b1`）；预览 043 已应用、库存指纹未变（P4A-10）。**

| # | 决定（生效，实现口径） | 落点 |
|---|---|---|
| P4A-1 | **043 三表**：`outbound_work_sessions`（`order_id` + `attempt_no` 唯一、`version` 清单版本、open/closed）、`outbound_work_items`（会话/单据/行/行号快照、货主/商品/型号/批次/等级快照、条码原文或具体单件净重+件数、来源端、录入方式、业务状态、同步状态、撤回/替换关系、幂等键、原始扫码 UUID）、`outbound_work_events`（变更历史）。作业项不参与库存键；`scan_fact_id` 不建外键（端侧可先上传 UUID 后到事实），同会话唯一。 | `043_outbound_work_list.{up,down}.sql`、`db/migrate.ts` |
| P4A-2 | **有/无条码二选一**：有包装条码时件数必须 1、单件重量以目录或既有扫码事实为准（禁止重复填净重）；无条码时必须填具体单件净重（100 克整数倍）与件数。作业项批次/等级取所属单据行快照（行上已有 042 字段），不另传，避免与行不一致；无批号=无等级继续由 042 CHECK 保证。 | `contracts/work-list.ts`、`features/work-list/commands.ts` |
| P4A-3 | **共用 API**（web/pda/miniapp 同一路径，`source` 由会话渠道落库）：`GET /outbound/{id}/work-list`（可 `?sessionId=`）、`POST /outbound/{id}/work-sessions`（默认复用当前 open 作业次，`newAttempt=true` 结束当前次并开下一作业次）、`POST .../{sessionId}/items`、`DELETE .../items/{itemId}`（撤回，保留痕迹）、`POST .../items/{itemId}/replace`（换包）、`POST .../{sessionId}/save`（整单保存）。写请求必须带 `Idempotency-Key`；Web 会话沿用同源写校验，PDA/小程序用 Bearer。 | `features/work-list/router.ts`、`routes.ts`、`openapi.ts` |
| P4A-4 | **版本与整单保存**：会话 `version` 每次成功写入 +1；整单保存带 `version`，不符返回 **409 `WORK_LIST_CONFLICT`**（中文「作业清单已被其他端修改，请刷新核对后再保存」，`data.version` 为当前版本），零写入；任一操作失败整次回滚，原清单保留；一次换包 = 同事务原项 `replaced` + 新项 `active`，互相记录 `replaces_item_id`/`replaced_by_item_id` 与操作人/时间。 | 同上、`contracts/work-list.ts` |
| P4A-5 | **撤回与重传不复活**：撤回/替换写作业项 `status`+`ended_by/ended_at`+`revoke_reason`；若链接到真实 `scan_facts` 行，同时写 `revoked_at`/`revoked_by`（`COALESCE` 保留首次撤回人，**复用既有撤回人/时间，不新建撤销事实**）。重传按 `client_key` 或原扫码 UUID 识别为同一条记录：已撤回/已替换返回 `outcome=not_active`，不生成有效项、不新增行；已有效返回 `duplicate`。同一出库单（含分次作业）同一条码只能有一条有效项（422 `DUPLICATE_BARCODE`）。 | `features/work-list/commands.ts` |
| P4A-6 | **零库存/零流水**：所有作业清单写入只改 043 三表与 `scan_facts` 撤回标记，**不写 `stock`/`stock_journal`/`outbound_shipments`，不改 `outbound_orders.revision`**；只有 Web 人工确认（P4-4）才扣库存。发货后（非 open、历史来源、已有发货记录）清单只读 409 `PLAN_CLOSED`。 | 同上、`apps/api/tests/work-list.test.ts` |
| P4A-7 | **测试与边界**：覆盖 PDA 登记 A/C → Web 换 A 为 B → 保存重开 B/C、A 原 UUID 重传不复活、305.5→306.0 件重换包、失败替换整次回滚、并发保存版本冲突 409、幂等重放、`scan_facts` 撤回人/时间复用、库存/流水指纹零变化、043 up/down/再 up。Web 交互归 t2、独立评审归 t3、L3/验收/.dsh 归 t4；PDA/小程序页面、件重桶、按桶实发、拣货任务/纸单编号不在本批。 | `apps/api/tests/work-list*.test.ts`、`docs/api` |
| P4A-8 | **Web 交互（t2）**：作业清单作为出库详情内的「本次作业清单」区块（**不新增路由/侧栏**），放在「单据操作」之后，保持既有「明细 → 单据操作」首屏阅读顺序；按商品行加入，手输条码先经已发布目录核对到这一包，无条码按该行型号/批次/等级填具体件重与件数；新增/撤回/换包先暂存，点「保存作业」带清单版本一次提交，409 保留暂存并提供「刷新到最新清单」，「重开核对」读取服务端清单并丢弃暂存；撤回/替换项只在「变更痕迹」显示操作人、时间与替换关系；页面明确提示「未确认发货前不扣库存」。行号 = `outbound_lines.line_position`（1 起，历史 0 归 1），作业项 `line_no` 与界面行号一致（修正 t1 的 +1）。 | `apps/web/src/features/work-list/`、`tests/e2e/outbound-work-list.spec.ts` |
| P4A-9 | **P4-1 收口（2026-12-02；t4 收口时分支未合并，合并见 P4A-10）**：t3 独立验证与评审 **verdict=pass**（HEAD `28e925c`）；t4 修复 t3 低风险项 **F1**（add/remove/replace 审计补 `productName`，replace 补 `reason` 并在 audit-registry 声明）、**F2**（items/lines/history 与件重弹窗中文改走 `apps/web/src/features/work-list/copy.ts`）、**F3**（删除未使用 `itemStatusText`）；新增提交 `a5fa76f` 并重跑定向。**F4 不实现**：Web 只用 `newAttempt=false`，端侧开下一作业次后上一作业次有效项在 Web 无入口、跨作业次条码唯一不能重加 —— **转 P4-2 定义「历史作业次查看/汇总 + 跨作业次唯一」**，不在 P4-1 扩。**L3 在 `274a460` 一次：完整单测 842/842；E2E 主套件 406/407（唯一失败 FL-09 `list-ux-a-resize` 拖拽长任务 52ms，既有环境 flaky，按 L-6 例外；隔离 repeat5 10/10）、目录 20/20；主套件首跑非全绿，不宣称 L3 全绿、不重跑刷绿，FL-09 保持 OPEN**。P2-6 顺延 **044**；未写样本库。 | `archive/acceptance/P4_1_ACCEPTANCE.md`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`E2E_FLAKE_LEDGER` R15、`.dsh/features/work-list.md` |
| P4A-10 | **P4-1 合并与预览（2026-12-02）**：用户批准后按 `--no-ff` 合并 master：merge **`ee6480f`**（parents `c08029a` + `d8336b1`）；代码 HEAD `d8336b1`（L3 `274a460` + docs 回填）；**origin/master 同步 `ee6480f`**；合并后收尾 `codex/p4-1-closeout`（仅 docs/.dsh，不再合并）。**预览克隆 `maozhi_preview_ee33f6c8441a55c0` 043 已应用**（`schema_migrations.state='applied'`，2026-12-02），三张作业清单表存在；**库存指纹不变：`stock` 127 行 / 4637 包 / 1393.1562 吨、`stock_journal` 846 行**；未写 `maozhi_dev_sample`。**FL-09 保持 OPEN**（L3 主套件 406/407 如实保留，L-6 例外；隔离 repeat5 10/10 未复现，不关闭）；**顺序 P4-2 → P3-3b**；**P2-6 顺延 044**。 | `P4_1_ACCEPTANCE` §7、`IMPLEMENTATION_PLAN` P4-1、`PRODUCT_MASTER` §7、`.dsh` |

规则：①作业清单是「本次准备发货」的作业结果，确认与扣减仍只认 Web 人工实发（P4-4），端侧不得确认；②清单写入不得触碰库存聚合、流水、发货批次与确认口径；③撤回/替换只保留历史，不物理删除；重传不得复活已失效项；④P4-1 实现从行快照取批次/等级。将此作为唯一来源的旧约束已废弃，由 2026-12-04「现场装车明细由 Web 采用并确认本次发货」取代；加成未限批次的计划行按各实际桶记录，同一实桶无批号=无等级；⑤不同端使用同一作业、单据行与作业项标识（P4-2 接入）；⑥本批不新增端侧页面、不做件重桶（P3-3b）、不迁移历史单据。

## P3-3b0 件重桶底座：A + stock_buckets 044（已合并 master；044 staged 未注册、未应用）（生效，实现口径，2026-12-02）

2026-12-02 开工 P3-3b0（P3-3b 的前置段）：起点 `master@c1ad379`（P4-1 合并后收尾），迁移 **044**，只写 `docs/` 与 044 DDL，不写入库/出库、不建桶、不按桶扣减、不改 Web/端侧。规格 [P3_3B_SPEC.md](P3_3B_SPEC.md)；与 `MULTI_OWNER_SPEC` §5.4/§14.1/§15.3 冲突处按本条目与规格（044 尚未启用，P3-3b1 落地时以此为准）。

| # | 决定（生效，实现口径） | 落点 |
|---|---|---|
| P3B0-1 | **本批边界**：只交付规格 + `044_bucket_base.{up,down}.sql`；**044 不注册进 `apps/api/src/db/migrate.ts`、不应用预览/开发样本库**。原因：A 给行加 `owner_code`/`product_id` 与复合外键后，现有入/出库行写入与 fixtures 还没写这两列，注册即会让应用与测试整批失败；P3-3b1 必须同批补写入并注册。**P3-3b0 不得被误报为「044 已应用」或「件重库存已可用」**；P3-3b1 第一个提交必须同批完成：①所有入/出库行写入补 `owner_code`/`product_id`；②seed/fixtures/测试补这两列；③注册 044 到 `migrate.ts`；④应用预览并记录库存指纹；⑤`stock_journal` 层列迁移后才允许第一次桶写入。 | `docs/P3_3B_SPEC.md` §1/§7.5、`044_bucket_base.{up,down}.sql` |
| P3B0-2 | **A 落库**：`inbound_lines`/`outbound_lines` 加 `owner_code`、`product_id`；回填 = 单头货主 + `product_code → master_products.id`（code 是主键，无歧义）；父表补 `product_batches UNIQUE(id,product_id)`、`inbound_receipts UNIQUE(id,owner_code)`、`outbound_orders UNIQUE(id,owner_code)`；行加 `(receipt_id/order_id, owner_code) → 单头(id,owner_code)`、`(owner_code, product_id) → master_products(owner_code,id)`、`(batch_id, product_id) → product_batches(id,product_id)` 三条复合外键与「有批次行 `product_id` 非空」CHECK。042 单列批次 FK 保留，down 只拆 044 新增部分。 | `044_bucket_base.{up,down}.sql` |
| P3B0-3 | **行货主=单头货主、行商品属于该货主、批次属于行商品/同货主** 全部由复合外键在库层保证；服务端 042 的 422 校验保留用于可读报错，不替代库层兜底。为此行上必须有 `owner_code`（派生冗余列，单头货主自 P3-3a 起不可改，无更新漂移）。 | 同上、`features/document-lines/measure.ts`（P3-3b1 适配） |
| P3B0-4 | **历史例外不猜**：`product_id` 为空仅允许 `source_id` 非空且 `source_del_flag=1` 的历史软删来源快照；`owner_code` 为空仅允许同一类历史孤儿快照（单头已不存在）。预览克隆实测：空商品 4 入库 + 1 出库（`P001` 不在主数据）、空货主 1 出库（`erp-outbound-line-443` 单头已不存在）；不补默认货主、不清 NULL、不删行。非历史行出现空值 → up 守卫失败。 | `P3_3B_SPEC` §2.5、044 up 守卫 |
| P3B0-5 | **桶键**：`stock_buckets` 业务键 = 仓库 + 货主 + `product_id` + 可选 `batch_id` + 可选 `grade` + 具体件重（整数克）；NULL 批次/等级用 `STORED` 生成列 `batch_key`/`grade_key = IFNULL(...,'')` 归一后进主键，解决 MySQL 唯一索引「NULL 互不相等」导致的重复桶；`grade` 禁止空串、无批次不得有等级。 | `044_bucket_base.up.sql`、`P3_3B_SPEC` §3 |
| P3B0-6 | **件重单位**：桶键用整数克 `piece_weight_grams INT`（100 的整数倍、>0），与 042 `piece_weights_json`、全仓 `weightGrams`/`gramsToDecimal` 同口径；吨数只在读模型换算 4 位小数，不落键。取代 `MULTI_OWNER_SPEC` §5.4 旧表述「键用 `piece_weight_tonnes DECIMAL(12,4)`」；业务语义（具体单件重量、非区间）不变。 | 同上、`MULTI_OWNER_SPEC` §5.4 |
| P3B0-7 | **桶状态维度**：`is_shadow TINYINT(1)`（0=实桶，1=切换影子候选）只区分生命周期，业务键仍是 6 列；主键含 `is_shadow`，同一业务键最多 1 实桶 + 1 影子桶。**所有可发量/合计/扣减/报表只读 `is_shadow=0`**；正常入库只写实桶，影子只来自切换工具且需审计。 | `P3_3B_SPEC` §3.4/§5.4 |
| P3B0-8 | **双层不重复**：一行只有一层（`package_tonne`→聚合，`piece_weight`→桶），禁止同一行/同一确认同时写两层；可发量/合计 = 聚合 + Σ实桶，影子不计；总包数 = 聚合包数 + 桶件数但必须分层展示。`stock_journal` 的 `inventory_layer`/桶键列不在 044，由 P3-3b1 在第一次桶写入前另迁移补齐并回填历史为 `aggregate`；在此之前不存在桶写入路径。 | `P3_3B_SPEC` §4 |
| P3B0-9 | **旧聚合切换四策略**：默认**保留聚合**（存量不迁移，旧货继续包/吨，按批次库存新走件重）；**可重建**只在 cell 全部变动为可精确对应的件重入库/撤销、且 `Σ件数=聚合包数`、`Σ折吨=聚合吨数` 时逐 cell 审计执行；**实盘**（桶级盘点）用于混合历史/有出库历史，回写桶并把聚合 cell 置 0，差异按盘点差异记；**影子写入**先写 `is_shadow=1` 对账，提升在一个事务内完成并保证总量不变。禁止默认自动切换、按比例/平均值拆分、层间互转。 | `P3_3B_SPEC` §5 |
| P3B0-10 | **期初与历史 JSON 不可唯一还原**：聚合层无批次/等级/件重，`piece_weights_json` 只覆盖 042 后件重行，聚合出库无桶身份，批次/等级可空且可混合；因此期初只导仓库+货主+商品+包数+吨数到聚合层，**不生成桶、不按平均件重/总量÷件数/FIFO 反推**。桶余额只允许来自：新件重入库确认、条件齐备的可重建、桶级实盘、影子提升。 | `P3_3B_SPEC` §6 |
| P3B0-11 | **迁移守卫**：up 前用临时表 + 命名 CHECK 校验**六类**异常（商品无法解析、**有批次但商品无法解析（任意来源，含历史软删快照）**、行商品货主≠单头、批次商品≠行商品、批次货主≠单头、非历史孤儿单头），**六项预演三条待建 CHECK 的谓词**，失败时结构零变化；down 先拒绝 `stock_buckets` 有数据，再按 桶表 → 行 FK/索引/CHECK → 行列 → 父表唯一键 逆序拆除。**预览克隆实测**：up/down/再 up 通过（up 16 条、down 9 条，`migrate.ts` 同款语句切分）；`stock` 127 行/4637 包/1393.1562 吨、`stock_journal` 846 行前后不变；down 后 `inbound_lines`/`outbound_lines` 的 `SHOW CREATE TABLE` 与 up 前逐字符相等；down 有桶数据被拒绝；桶键/100g/等级依附批次/影子共存/跨商品批次/行商品跨货主/空货主/有批次无 `product_id` 负例全部按预期失败；043 迁移测试 1/1 pass。 | `P3_3B_SPEC` §7、044 两个 SQL |
| P3B0-12 | **迁移号与后续**：**044 归 P3-3b0**；P2-6 不再锁定具体号，取 044 之后下一可用号（P3-3b1 的 `stock_journal` 层列迁移预计先占 045）。P3-3b1（入库建桶）第一步 = 注册/应用 044 + 所有行写入补 `owner_code`/`product_id` + seed/fixtures/测试更新 + `stock_journal` 层列迁移，之后才允许第一次桶写入；P3-3b2 做出库扣桶；P3-1/P3-2 仍按原批次。桶键与 `is_shadow` 语义在 P3-3b1/2 不得回改。 | `IMPLEMENTATION_PLAN` P3-3b/P2-6、`P3_3B_SPEC` §8 |
| P3B0-13 | **F1 守卫原子性修复（t2）**：044 up 守卫增加 `p3_3b0_batch_unresolved_chk`，对入库/出库两表统计**任意来源**（含历史软删快照）`batch_id IS NOT NULL AND product_code` 无法解析的行；与 `line_doc_orphan`（owner identity）、`product_unresolved`（product identity）、`batch_product_mismatch`（batch identity）一起**预演三条待建 CHECK**，确保任何数据组合下 DDL 不会中途失败、失败时结构零变化。实测：历史软删快照 + 批次 + `P001` 无法解析，入库/出库分别被拒绝且 `new_cols/bucket_table/parent_uq=0`；修复前 t2 已复现中途失败留部分列。P3-3b1 应用 044 前必须再跑同款检测。 | `044_bucket_base.up.sql`、`P3_3B_SPEC` §7.2/§7.4/§9 |
| P3B0-14 | **F2 桶层流水契约与读路径归属**：桶行 `inventory_layer='bucket'` 只写 `pieces_delta/piece_weight_grams/pieces_before/pieces_after`，**`packages_delta/tonnes_delta/packages_before/after/tonnes_before/after 必须为 0`**；聚合行 `pieces_*` 为 NULL。这样现有按聚合列求和的消费者不会重复计数（结果仅为聚合层）；总量 = 聚合 + Σ实桶，影子不写流水/不计。045 加 `journal_layer_values` CHECK + 逐层索引。`P3_3B_SPEC` §4.4 列明 as-of/040 快照/报表/流水/库存列表/出库可用量/停用守卫/备份基线/负库存告警/盘点/写入/单据证据/商品资格/货主候选的归属（b1/b2/P3-1/P3-2）与验收；**b1 门禁**：未完成 `StockBalance.total` 与 b1 读路径适配、未对含实桶 cell 拒绝盘点前，不得写桶库存；未适配视图必须标注“仅聚合层”。 | `P3_3B_SPEC` §4.3/§4.4/§4.6、`IMPLEMENTATION_PLAN` P3-3b1 |
| P3B0-15 | **F3 切换层/水位/down 守卫**：`inventory_layer` 仅 `aggregate`/`bucket`，**切换不是第三层**；切换用同一 `stock.bucket_switch` 操作下的成对流水（aggregate `-N/-W` + bucket `+pieces×grams`，净额 0），识别靠 `inventory_operations.operation_type`。045 增 `stock_bucket_switch_runs`（expected 包/吨、`journal_watermark`=cell 的 aggregate 层 max journal id、status）与 `stock_buckets.switch_run_id`；影子期 aggregate 层变动 → 写入端 409 `BUCKET_SWITCH_IN_PROGRESS` + 提升事务内水位双校验，bucket 写入不影响水位；提升单事务、失败零写入。**045 down 必须自定义 guard 先拒绝 bucket 流水/`stock.bucket_switch` 操作/switch runs/桶行**，否则逆序回退会把切换流水重标 aggregate；仅聚合数据时 down→up 重放结构一致且回填 aggregate（§7.3.1）。 | `P3_3B_SPEC` §4.3/§5.2/§5.4/§7.3.1/§9 |
| P3B0-16 | **F4/F5：journal 桶键列与来源读路径**：045 的 `stock_journal` 扩列补 `product_id CHAR(36) NULL`、`batch_id CHAR(36) NULL`、`grade VARCHAR(32) NULL`；聚合行 pieces_* 与 product_id/batch_id/grade 全 NULL，桶行 `product_id` 非空、`batch_id/grade` 按桶键可空、聚合 delta 与 before/after 全 0；`journal_layer_values` 同步，`journal_product_owner`/`journal_batch_product` 两条 FK（batch FK 依赖 044 `UNIQUE(id,product_id)`，顺序 **044→045**），`journal_balance_layer`/`journal_bucket_key`/`journal_effective_layer` 索引；§4.6 按完整桶键（NULL 安全 `<=>`）对账、反向回原桶；§5.4 切换桶行写全键。§4.4 增 `/stock/by-source` 合计/小计（含同来源商品实桶，影子不计）、`sourceJournalRows`/`journal-row`（b1 API）、`outbound/original-actual`（层中立、旧实发不变）、`inventory/effective-date`（层中立，桶行带引用随日期更正移动）；by-source 小计纳入 b1 验收。MULTI_OWNER_SPEC §5.6/§14.1/§15.3 同步。 | `P3_3B_SPEC` §4.3/§4.4/§4.6/§5.4/§7.3.1/§9、`MULTI_OWNER_SPEC` §5.6/§14.1/§15.3 |
| P3B0-17 | **F6/F7：live cell 与 abort 接管**：`stock_bucket_switch_runs` 增 `source_del_flag`（CHECK=0），创建/对账/expected/水位/提升只允许 `source_del_flag=0` live cell，del=1 历史行永不转换、不参与置 0；status 增 `superseded`，增 `reopened_from_run_id`/`superseded_by_run_id`/`superseded_at`/`superseded_by`。abort 后必须走接管事务：旧 run→superseded、新 run shadow、影子行原地改 `switch_run_id`/`pieces`（不新增重复、不撞主键）、不再候选置 0 保留、新键插入、无删除、旧 run 不可再提升；`promoted` 留下的 0 件影子行可复用。**§5.3 实盘回写也必须写同款成对切换流水**（同一 `stock.bucket_switch`，aggregate `-N/-W` + bucket `+pieces×grams`，净额 0，只 live cell），差异按盘点差异记录。 | `P3_3B_SPEC` §5.2/§5.3/§5.4/§5.5/§7.3.1/§9 |
| P3B0-18 | **P3-3b0 收口（2026-12-02）**：t2 needs_revision → t5 `efd53ba` → t6 needs_revision（F4–F7）→ t7 `ce40339` → **t8 verdict=pass**。收口只改 docs/.dsh：新增 [P3_3B0_ACCEPTANCE.md](./archive/acceptance/P3_3B0_ACCEPTANCE.md)，补 P3B0-16/17 与 IMPLEMENTATION_PLAN P3-3b0/b1 行、PRODUCT_MASTER、`.dsh` 边界。**L2**：`npm run build`、043 回归 1/1、044 up/down/再 up（CLI + migrate.ts 同款切分 16/9/16）、down 结构逐字符还原、库存指纹 127/4637/1393.1562 与 846 流水不变；**不跑完整 L3/E2E**（无业务写入、044 未注册）。**044 仍未注册/未应用**，预览仍 043/无 `stock_buckets`；**当时不合并 master（合并见 P3B0-19）**。P3-3b1 第一个提交同批补行写入 + preflight + 注册/应用 044 + 045。 | `./archive/acceptance/P3_3B0_ACCEPTANCE.md`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`.dsh` |
| P3B0-19 | **P3-3b0 合并与合并后收尾（2026-12-02）**：用户批准后以 `--no-ff` 合并 master：merge **`f3523b1`**（parents `c1ad379` + `c72b4b1`），**origin/master 同步 `f3523b1`**；合并后收尾在 `codex/p3-3b0-closeout`（仅 docs/.dsh，不再合并）。**044 是 staged：文件已进 master，但未注册 `migrate.ts`、未应用预览/样本库；预览仍 `043_outbound_work_list`(applied)、无 `stock_buckets`，`stock` 127/4637/1393.1562、`stock_journal` 846 不变**。合并只带入 docs（`c72b4b1`），044 DDL 自 `efd53ba` 未变，合并前 L2（build exit 0、043 回归 1/1、044 up/down/up 16/9/16、结构逐字符还原、指纹不变）继续有效；**不补跑 L3、不写“044 已应用”**。P3-3b1 五步交接保留：行写入补 `owner_code`/`product_id` + seed/fixtures + preflight + 注册/应用 044 + 045，之后才允许首次桶写入。 | `./archive/acceptance/P3_3B0_ACCEPTANCE.md` §1/§9、`IMPLEMENTATION_PLAN` P3-3b0、`PRODUCT_MASTER`、`.dsh` |

规则：①本批只改 docs 与 044 DDL，不改库存聚合/流水/确认/撤销/更正/盘点链路，不改 Web/端侧；②044 已随 P3-3b0 合并 master（merge `f3523b1`）但 staged、未注册、未应用（预览仍 043，`maozhi_dev_sample` 未动），P3-3b1 注册前不得直接执行；③一行一层、双层只算一次，影子桶不计；④桶键件重是具体单件重量（整数克、100g 精度），不按区间/档位，无批号=无等级；⑤历史软删来源快照的空商品/空货主是**被解释的例外**，不得用默认货主、平均件重或清 NULL 掩盖；⑥期初只进聚合层，桶余额只来自新件重入库/可重建/实盘/影子提升；⑦044 的桶键、复合外键与 `is_shadow` 语义在 P3-3b1/P3-3b2 不得回改；⑧P2-6 取 044 之后下一可用号（不锁定 045），P3-3b1 前不得宣称「件重库存可用」；⑨P3-3b0 的状态只能是「规格 + 044 DDL 就绪（未注册、未应用）」，任何文档/验收/汇报不得误报「044 已应用」；P3-3b1 第一个提交必须同批补行写入 + seed/fixtures + 注册 044 + 预览应用（详见 P3B0-1 与 `P3_3B_SPEC` §7.5）；⑩044 up 六项守卫必须先于任何 DDL，失败零结构，历史软删快照带 `batch_id` 且商品无法解析必须拒绝（P3B0-13）；⑪桶行 `packages_delta/tonnes_delta` 必须为 0，总量 = 聚合 + 实桶、影子不写流水；b1 未完成 `StockBalance.total`/读路径适配、未拒绝含实桶 cell 盘点前不得写桶库存（P3B0-14）；⑫切换只能用同一 `stock.bucket_switch` 操作下的成对流水（无第三层/无 switch 层），影子期 aggregate 层变动必须 409 并中止提升，045 down 必须先拒绝 bucket/switch 流水与 runs 再删层列（P3B0-15）；⑬045 的 journal 必须带桶键列 `product_id/batch_id/grade`（聚合 NULL、桶行完整键），按完整桶键 NULL 安全对账/反向；来源库存/`/stock/by-source` 小计、旧实发、日期更正按 P3B0-16 口径（P3B0-16）；⑭切换只允许 `source_del_flag=0` live cell，abort 后只能受审计接管（superseded/reopened），影子行不无痕删除；实盘回写同款成对流水（P3B0-17）；⑮P3-3b0 已合并 master（merge `f3523b1`，origin 同步），但 **044 仅 staged、未注册、未应用**；任何文档不得写「044 已应用」或「件重库存可用」，P3-3b1 首个提交须按 P3B0-19 五步交接执行。

## P3-3b1 件重桶入库与报表口径（生效，2026-12-03）

2026-12-03 P3-3b1 t6 按独立验证 t4 的 F1–F5 收口：本批**只做入库建桶与关键读路径适配**，不扩展出库扣桶、撤销/更正、桶级盘点（仍归 P3-3b2）。

| # | 决定 | 落点 |
|---|---|---|
| P3B1-1 | **报表仅聚合层标注（F1）**：月度汇总、出入库明细、周转率、库存库龄等报表余额/周转/库龄/明细仍按 `stock_journal` 的聚合 `packages_delta/tonnes_delta` 汇总，**本批不改报表口径**；所有受影响报表页面显示可见提示「报表余额仅含聚合层（包/吨）；件重桶库存尚未并入本页合计，P3-3b2 并入桶后统一」，不得把聚合层结果宣称为总库存。件重桶明细以库存页「件重桶层」为准。工作台「今日入库/出库」与 14 日趋势同样只按聚合层，页面显示同一可见提示；分析/看板沿用同一标注原则。P3-3b2 把实桶并入报表后删除该提示并补 A+B 验收。 | `apps/web/src/features/reports/report-shell.tsx`、`apps/web/src/features/workbench/page.tsx`、`docs/P3_3B_SPEC.md` §4.4/§8/§9、`IMPLEMENTATION_PLAN` P3-3b1 |
| P3B1-2 | **流水/筛选层（F2/F3/F4）**：`/stock/movements`、`/stock/peek` 与最近变动返回 `inventoryLayer/piecesDelta/pieceWeightGrams/piecesBefore/After`；桶行 UI 显示「件重桶」及件数/折吨，不再把桶入库显示成聚合 0 包/0 吨；报表 drilldown 的 `warehouseCodes`/`productCode` 继续传入 `/stock/buckets` 查询与 `bucketSubtotal`，切到件重桶层不静默丢筛选。 | `stock/movement-row.ts`、`stock-movements` 契约、`apps/web/src/features/stock/*`、`stock/buckets.ts` |
| P3B1-3 | **实桶覆盖与延期（F5）**：商品资格 `productEligibilityReport`、未归属诊断 `unclassifiedStockCount`、桶查询/桶小计均纳入实桶（`is_shadow=0`）并按 `inventory_eligible` 对齐；`stockOwnerForCell`（库存调整货主候选）与桶级盘点仍只按聚合层，明确延期到 P3-3b2，b1 不解析桶货主、不写聚合库存。延期项在 `IMPLEMENTATION_PLAN` 与验收记录登记，不写成已适配。 | `db/product-eligibility.ts`、`stock/source-repository.ts`、`stock/buckets.ts`、`master-data/owners.ts` |
| P3B1-4 | **收口与 L3（t5）**：P3-3b1 以 `2f5ed73` 收口（合并前，未合并 master）；完整单测 849/849、完整 E2E 主 409/409 + 目录 20/20（exit 0/flaky 0）；L3 首轮失败均为测试/共享状态（桶 E2E 污染 DEMO-WH 盘点、来源 A+B 对聚合小计、对账 SQL 未排除 bucket 行、日期面板跨月点击），已以 `19bf16d`/`2f5ed73` 修复并重跑通过，失败轮不追记。验收 [P3_3B1_ACCEPTANCE.md](./archive/acceptance/P3_3B1_ACCEPTANCE.md)。 | `docs/archive/acceptance/P3_3B1_ACCEPTANCE.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/E2E_FLAKE_LEDGER.md` |
| P3B1-5 | **合并后收尾（2026-12-03）**：用户批准后以 `--no-ff` 合并 master：merge **`ab364b4`**（parents `ede5192` + `1df3ed0`），**origin/master 同步 `ab364b4`**；合并后收尾在 `codex/p3-3b1-closeout`（仅 docs/.dsh，不再合并）。L3：完整单测 **849/849**、完整 E2E **主 409/409 + 目录 20/20**（exit 0/flaky 0）；R1/R2 失败为测试/共享状态，修复 `19bf16d`/`2f5ed73`，R3 通过。预览 `maozhi_preview_ee33f6c8441a55c0` 在 `ab364b4`：044/045 applied，`stock` 127/4637/1393.1562、`stock_journal` 846、`stock_buckets` 0、switch runs 0。**FL-13 保持 OPEN**；P2-6 顺延 **046**；P3-3b2 边界不变（出库扣桶/撤销更正/桶级盘点/报表并入桶/切换工具/StockBalance/全部层）。 | `archive/acceptance/P3_3B1_ACCEPTANCE.md`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`.dsh` |

规则：①报表提示只解决「不得静默不一致」，不改变报表口径；②流水 UI 只展示分层与件数/克重，不提供扣桶；③桶查询/小计与报表 drilldown 使用同一 `warehouseCodes`/`productCode` 筛选；④F5 延期项不得被汇报成已覆盖；⑤本批不改出库扣减、撤销/更正与桶级盘点。

## P3-3b2a 出库扣桶（生效，2026-12-03）

2026-12-03 P3-3b2a 开工（分支 `codex/p3-3b2a-outbound-bucket`，起点 `master@ba4e510`）：只做**出库**件重桶闭环（Web 选具体桶实发、按桶扣减、桶层流水、发货记录/差异、出库撤销/更正回原桶键、按桶可用量）与 **046**；桶级盘点/报表并入/切换/全部层视图归 P3-3b2b。口径见 [P3_3B2A_SPEC.md](P3_3B2A_SPEC.md)。

| # | 决定 | 落点 |
|---|---|---|
| P3B2A-1 | **范围**：只做 `measure_mode='piece_weight'` 出库行的按桶实发/扣减/流水，与出库单撤销/更正回原桶键；不改聚合层口径、不改盘点/报表/工作台/切换/`StockBalance`。**入库件重单的撤销/更正仍保持 409 `BUCKET_LAYER_UNSUPPORTED`**，作为已知缺口由队长另排后续批次（不属于 P3-3b2b 的盘点/报表/切换/全层范围）。库存调整仍只写聚合层。 | `P3_3B2A_SPEC` §2、`docs/IMPLEMENTATION_PLAN.md` |
| P3B2A-2 | **确认按桶实发**：`actualQuantitySchema` 增加可选 `buckets[{batchId,grade,pieceWeightGrams,pieces}]`；件重行必填，服务端校验 `actualPackages=Σpieces`、`actualWeightGrams=Σpieces×grams`、桶键与行商品/批次/等级一致、无重复；包/吨行禁止传桶。候选只读、确认时 `stock_buckets ... FOR UPDATE` 复核，件数不足 409 `INSUFFICIENT_BUCKET_STOCK`；任一行失败整笔回滚。 | `packages/contracts/src/outbound-actual.ts`、`features/shipments/create.ts`、`features/outbound/shipments.ts` |
| P3B2A-3 | **桶层流水与发货记录**：桶行 `inventory_layer='bucket'`、完整桶键、`pieces_delta=-件数`、`pieces_before/after` 一致且 ≥0、聚合列全 0、`product_code` 写商品当前 `code`；**确认/撤销写 `order_id`，更正只写 `correction_id`（`order_id=NULL`，与既有聚合更正一致）**；`source_line_id`/`effective_date` 按路径必填（撤销回原桶键但不改发货行归属，`source_line_id=NULL`）；**不为发货桶明细另建表**，发货明细按 `shipment.operation_id + source_line_id`（更正按 `correction_id → 046.shipment_line_id`）从桶流水派生（单一事实来源，避免两套漂移）；混合层单据按行分别写聚合/桶流水，不得把件数并入聚合 delta。 | `features/inventory/outbound-bucket-posting.ts`、`features/shipments/{create,read}.ts` |
| P3B2A-4 | **撤销/更正回原桶键**：撤销预览/执行按层取证据（聚合行只取 `inventory_layer='aggregate'`，桶行按完整桶键 NULL 安全分组并校验当前桶件数/无下游桶流水），反向写**正数件数**回原桶键，不新建/删除桶、不写聚合行冲桶；混合单两层同时反向。更正按原桶键的**绝对件数**调整（可减可增，增件受桶可用量限制；不换桶/不加新桶键），桶层变化 = `-delta`，桶件数不得为负；归属日/关账/审计/幂等/offset 沿用 P3-0c。 | `features/document-lifecycle/{proof,shipment-proof,preview,execute}.ts`、`features/corrections/*` |
| P3B2A-5 | **046 桶更正证据**：新增 `document_correction_bucket_lines`（完整桶键 + `pieces_before/after/delta` + `shipment_line_id`），并给 `outbound_shipment_lines` 补 `UNIQUE(id,order_line_id)` 作复合外键父索引（锁「发货明细属于该订单行」）；**`document_correction_lines` 保留行级证据**（聚合包/吨、件重行的件数/折吨汇总），**046 只存发生变化的桶键与逐桶前后件数**；桶更正流水 `order_id=NULL`（与聚合更正一致，只靠 `correction_id` 归属/日期更正），读模型按 `correction_id + outbound_line_id` 合并；down 先由 `guardedTables` 拒绝表内数据再删表/父唯一键。不写库存，库存/流水指纹不变。 | `apps/api/migrations/046_bucket_correction.{up,down}.sql`、`db/migrate.ts` |
| P3B2A-6 | **按桶可用量**：新增只读 `GET /outbound/:id/bucket-options`（Web 渠道、登录+同源、不新增权限点），按单据仓库/货主与件重行商品/批次/等级返回 `is_shadow=0 AND pieces>0` 的候选桶（完整桶键/件数/折吨/批号显示）；不写表不锁库存；确认时以 P3B2A-2 的加锁复核为唯一权威，候选过期 409、输入保留。 | `features/outbound`/`features/shipments` 新只读模块、契约 |
| P3B2A-7 | **迁移号与注册**：**046 归 P3-3b2a**，`migrate.ts` 注册并带 up 半迁移 preflight；**P2-6 顺延 047**。046 不触碰 `stock`/`stock_journal`；既有固定次数回退的迁移测试各补一次 046 回退，新增 046 up/down/再 up + 约束负例 + down 数据守卫测试。 | `migrate.ts`、`apps/api/tests/bucket-correction-migration.test.ts`、`IMPLEMENTATION_PLAN` |
| P3B2A-8 | **边界与验证**：本批 t1 只交付短规格 + 046 + 迁移注册/测试，不写业务代码；t2 出库扣桶 API、t3 Web 按桶实发、t4 独立验证/评审、t5 L3/验收。**不得写成「件重库存可用」**（盘点/报表并入/切换仍待 P3-3b2b）；**不合并 master，合并需用户明确批准**；端侧不扣桶、Web 唯一确认点不变。 | `P3_3B2A_SPEC` §10/§12、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER` |
| P3B2A-9 | **t4 F1–F6 修复（t6）**：①未变化的件重行返回零差额并由末尾过滤，整笔全无变化才 422（Web 提交全部行时改一行可用）；②046/桶流水归属改为 `(correction_id,outbound_line_id)`，两行同次更正摘要/发货记录 effective 正确，后续不再误 409；③撤销预览 `compensationLineSchema`/proof 增加 `batchId/batchNo/grade`，Web 显示完整桶键；④新增 `correctionBucketLinesReady`，046 未就绪时聚合更正/详情/发货记录可用、桶更正 409，不 500；⑤`/bucket-options` 候选增加稳定 `id`；⑥净额为零（桶全更正为 0）撤销 `lines=[]` 仍可执行，只写关闭证据不写库存流水、不 500；另在发货记录行增加 `effectivePieces`（件重行有效件数，聚合行 0）便于按层核对。不改聚合扣减。 | `apps/api/src/features/{corrections,shipments,document-lifecycle,outbound}`、`db/schema-support.ts`、`packages/contracts`、Web 撤销预览、API/E2E 测试 |
| P3B2A-10 | **t5 收口（2026-12-03，未合并 master）**：①**O1** `shipments/openapi.ts` 登记 `GET /outbound/{id}/bucket-options`，`npm run openapi` 生成 `docs/api/openapi.json`/`ENDPOINTS.md`；②**O2** `assertPriorCorrectionEvidence` 在 046 未就绪且存在历史件重桶更正记录时明确 409 `BUCKET_LAYER_UNSUPPORTED`（不查缺失表/不 500），撤销预览按证据不完整阻断；③L3：代码/L3 最终 **`ac1a242`**，完整单测 **866/866**、完整 E2E **主 413/413 + 目录 20/20**（exit 0/flaky 0）；R1（`45ac577`）主套件 412+1（`stock-buckets` 空态受新增桶 E2E 数据污染，测试/共享状态），仅改测试隔离（查询前限定本用例商品/仓库）后新 SHA 重跑，R1 不追记；④046 已应用预览克隆，指纹 **127 行/4637 包/1393.1562 吨、journal 846、bucket 0、switch runs 0** 不变；⑤FL-14 保持 OPEN；P2-6 顺延 047；**不合并 master，合并/推送需用户明确批准**。 | `docs/archive/acceptance/P3_3B2A_ACCEPTANCE.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/E2E_FLAKE_LEDGER.md`、`.dsh`、`tests/e2e/stock-buckets.spec.ts` |
| P3B2A-11 | **合并后收尾（2026-12-03）**：用户批准后以 `--no-ff` 合并 master：**merge `b167f12`（parents `ba4e510` + `19a4ad7`），origin/master 同步 `b167f12`**；代码/L3 最终仍 `ac1a242`，L3 数字不变（单测 866/866、E2E 主 413/413 + 目录 20/20，exit 0/flaky 0）；合并后收尾在 `codex/p3-3b2a-closeout`（**仅 docs/.dsh**，不改代码、不再合并）。046 已应用预览且指纹不变；**FL-14 保持 OPEN、FL-15 已关闭**；**P2-6 顺延 047**；**P3-3b2b 边界保留**（桶级盘点/差异回写、报表并入实桶并删除「仅聚合层」提示、切换工具、`StockBalance`/全部层、库存调整桶层）；入库件重单撤销/更正仍 409 延期。 | `docs/archive/acceptance/P3_3B2A_ACCEPTANCE.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/E2E_FLAKE_LEDGER.md`、`.dsh` |

规则：①本批只做出库件重桶闭环与 046，不改聚合层/盘点/报表/切换/`StockBalance`；②一行一层、桶行聚合 delta=0、影子桶不计；③桶键是具体单件重量（整数克、100g），不按区间/平均；④撤销/更正只回原桶键，禁止层间互转与加桶/换桶；⑤发货桶明细由同事务桶流水派生，不另建第二来源；⑥入库件重单撤销/更正保持 409 延期，不得在文档/汇报里写成已支持；⑦046 是桶更正证据表，不写库存；P2-6 → 047；⑧本批未合并 master，L3/验收由收口批完成，不得以 t1 的 L2 代替 L3。

## P3-3b2b-1 桶级盘点与桶级调整 047（生效，2026-12-03）

2026-12-03 P3-3b2b-1 开工（分支 `codex/p3-3b2b1-bucket-stocktake`，起点 `master@6c16f8e`）：只做**桶层自身盘点**（按完整桶键数件数、锁仓、差异预览/回写/作废）与**桶级手工调整**（件数、货主定位、原因），只动桶层、不转聚合；**不做**报表/工作台并入、全层视图、切换工具、入库件重撤销/更正。口径见 [P3_3B2B1_SPEC.md](P3_3B2B1_SPEC.md)。

| # | 决定 | 落点 |
|---|---|---|
| P3B2B1-1 | **分层盘点取代 b1 临时守卫**：`stocktakes.inventory_layer ∈ {aggregate,bucket}`（默认 aggregate，历史行回填），一张盘点单只盘一层；同仓仍只允许一张进行中盘点、两层串行。P3-3b1 的「含实桶即拒绝建单」422 取消：聚合层盘点只写聚合、桶层盘点只写桶件数，各单在页面显式标注「仅盘<层>；另一层不参与本次盘点」。**不做全层合并盘点/合并差异；混合仓要盘全必须两层各建一张单并分别回写，不得把未盘层当 0 后宣称全盘完成**。 | `apps/api/migrations/047_bucket_stocktake.up.sql`、`features/stocktake/*`、`apps/web/src/features/stocktake/*`、`docs/STOCKTAKE_SPEC.md` §17 |
| P3B2B1-2 | **桶层快照/读数（047）**：`stocktake_bucket_snapshots` 按完整桶键（货主 + 商品 UUID + 可空批次 + 可空等级 + 具体件重克；仓库由单头固定）一件一行，NULL 批次/等级用 `batch_key/grade_key` 生成列归一；不可变触发器拒绝 UPDATE/DELETE。`stocktake_bucket_readings` 逐桶 `pieces NULL=未盘`、行级 `revision`，复合外键只允许已快照桶键。快照只收 `is_shadow=0 AND pieces>0`，空桶不生成行；不建到 `stock_buckets` 的外键（其主键含 `is_shadow`，服务层只取实桶并按完整键加锁复核）。 | `047_bucket_stocktake.{up,down}.sql`、`db/migrate.ts`、`db/bucket-migration.ts`、`apps/api/tests/bucket-stocktake-migration.test.ts` |
| P3B2B1-3 | **桶层盘点只动桶层**：回写只更新 `stock_buckets.pieces`（空桶保留行、不删除）并写 `inventory_layer='bucket'` 流水（完整桶键、聚合 delta 与前后值全 0）；**不写 `stock`、不写聚合行、不写 `stock.bucket_switch`、不把聚合 cell 置 0**。零差异只终结不写流水；失败整笔回滚、盘点保持进行中；重复回写只生效一次；作废不改库存/流水并释放锁仓。`P3_3B_SPEC` §5.3 的「聚合→桶切换实盘」**仍归切换工具批次**，本批不实现。 | `features/inventory/bucket-stocktake-posting.ts`、`features/stocktake/post.ts`、`P3_3B_SPEC` §4.4/§5.3/§6.3 |
| P3B2B1-4 | **桶层盘点边界**：本批只支持明盘（`bucket+blind` → 422 `STOCKTAKE_BUCKET_BLIND_UNSUPPORTED`）；只盘快照内已有实桶（不在快照 → 422 `STOCKTAKE_BUCKET_LINE_MISSING`），**不做盘盈发现行/快照外新桶键**；桶层 XLSX 空白表/结果导出 → 422 `STOCKTAKE_BUCKET_EXPORT_UNSUPPORTED`，页面禁用并提示。未录/漂移/快照外正件数桶阻断；预览令牌绑定桶读数集合。 | `features/stocktake/{create,read-model,preview,post,export}.ts`、`packages/contracts`、Web 盘点页 |
| P3B2B1-5 | **桶级手工调整**：新增 `POST /stock/bucket-adjustments`（Web/admin，同聚合调整守卫，`Idempotency-Key`），完整桶键 + `piecesDelta` + `expectedPieces` + `reason`；**货主是桶键必需项、显式传，不推断默认货主/候选**（P3B1-3 的桶层口径），`ownerCode` 只是定位字段、**不是可修改的调整字段**；**只调整已有实桶的件数/原因**（缺桶/影子桶 422），不跨货主、不新建桶键、不改批次/等级/件重；**「改货主」= 货权转移，不按普通调整做，另排批次**。服务端加锁复核 `expectedPieces`，写 `stock.adjust` 操作（`target_id=仓库/商品`）与一行桶层流水，`after>=0`；不写 `stock`/聚合流水、不删空桶。盘点窗口内/关账 409。 | `features/stock/bucket-adjust*.ts`、`routes.ts`、`packages/contracts/src/stock-buckets.ts`、Web 库存页桶面板 |
| P3B2B1-6 | **迁移号与注册**：**047 归 P3-3b2b-1**，注册 `migrate.ts`（`guardedTables` 两表 + up 半迁移 preflight + down 表头/表数据守卫）；**P2-6 顺延 048**。047 不触碰 `stock`/`stock_journal`，历史盘点头回填 aggregate，库存/流水指纹不变；既有固定次数回退的迁移测试各补一次 047 回退，新增 047 up/down/再 up、约束/触发器负例与指纹不变测试。 | `migrate.ts`、`bucket-migration.ts`、`apps/api/tests/bucket-stocktake-migration.test.ts`、`IMPLEMENTATION_PLAN` |
| P3B2B1-7 | **验收与边界**：t1 只交付短规格 + 047 + 迁移注册/测试，不写业务代码；t2 桶层盘点/调整 API、t3 Web、t4 独立验证/评审、t5 L3/验收。**不得写成「件重库存全部可用」**（报表并入/全层/切换/入库撤销仍待后续）；**不合并 master，合并需用户明确批准**；端侧不写桶、Web 唯一确认点不变。 | `P3_3B2B1_SPEC` §7/§9、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`（收口） |
| P3B2B1-8 | **t2 API 实现（2026-12-03，未合并 master）**：`POST /stocktakes` 增 `inventoryLayer`（默认 aggregate，旧幂等指纹不变）；桶层建单按完整桶键快照并生成读数，无桶 422、盲盘 422、同仓窗口 409。新增 `PUT /stocktakes/{id}/bucket-lines`（完整桶键+件数+行 revision）；聚合层仍用 `PUT /stocktakes/{id}/lines/{product}`（无 PATCH 盘点路由）；`GET /stocktakes` 支持 `inventoryLayer` 筛选；预览按层校验未录/漂移/快照外正桶；回写只改 `stock_buckets.pieces` 并写桶行（聚合 delta/前后值全 0），失败整笔回滚；桶层导出 422、发现行 422、层路由错配 422。新增 `POST /stock/bucket-adjustments`（admin）只调已有实桶件数/原因，`ownerCode` 仅定位，不跨货主/不新建桶键。验证：新 API 测试 6/6、完整 `npm run test` 873/873、L0/build 通过。 | `features/stocktake/*`、`features/inventory/bucket-*.ts`、`features/stock/bucket-adjust*.ts`、`packages/contracts`、`docs/api`、`apps/api/tests/stocktake-buckets.test.ts` |
| P3B2B1-9 | **t4 F1–F3 修复（t6，2026-12-03，未合并 master；其中「只看差异/只看未盘」延期已被 P17-8 取代）**：①**F1** `scripts/sql/verify-stocktake.sql` 的聚合 query3 增 `t.inventory_layer='aggregate'` 作用域，新增桶层差异/前后值/流水约束/当前余额/分层不变量查询；根因是旧验收资产未分层（桶层差异流水无 `stocktake_snapshots`/发现行，被 `(s.product_code IS NULL AND d.id IS NULL)` 误计 mismatch），属测试资产缺口、非产品回归；复现数据：单跑 `stocktake.spec.ts` 3/3、与 `stocktake-buckets.spec.ts` 同库顺序 5 passed/1 failed（`stocktake.spec.ts:87`，query3 mismatches=2），修复同序 6/6。②**F2** 「只看差异/只看未盘」选择延期：**聚合盘点页与 API 同样未实现**，本批不新增过滤参数/开关，删除 `P3_3B2B1_SPEC` §6「沿用」表述并登记；同步 `IMPLEMENTATION_PLAN`/`.dsh`。③**F3** P3B2B1-8 删除不存在的 `PATCH` 盘点路由表述。不改产品业务逻辑。 | `scripts/sql/verify-stocktake.sql`、`docs/P3_3B2B1_SPEC.md` §6、`docs/IMPLEMENTATION_PLAN.md`、`.dsh/features/inventory.md`、`.dsh/overview.md` |
| P3B2B1-10 | **t7-F1 修复（t8，2026-12-03，未合并 master）**：query7（桶当前余额=最后一条桶流水 after）原为全局校验；既有 `outbound-bucket-ui.spec.ts:386` 直接 `UPDATE stock_buckets SET pieces=0`（无流水）模拟并发，导致 `outbound-bucket-ui + stocktake-buckets + stocktake.spec` 同库顺序连续 3 次 9 passed/1 failed（offender `W04/306000`，pieces=0 vs last_after=1）。t8 把 query7 限定为**已完成桶层盘点涉及的桶键**（`EXISTS stocktake_bucket_snapshots + status='completed'`），核心不变量仍由 query4/5/6 覆盖；**跨 spec 风险：测试可直接改桶件数而不写流水，verify SQL 不得把全局桶余额当跨 spec 断言，新增直接改桶 spec 须重跑 3-spec 组合**。修复后 mix2–mix4 **10/10 连续 3 次全绿**；mix1 为测试数据/断言耦合（随机批号可含 306，见 `E2E_FLAKE_LEDGER` FL-16），t10 已改断言并复跑 3×10/10。`STOCKTAKE_SPEC` §5 第 8 条补「只看差异/只看未盘」延期（见 P3B2B1-9）。仅 SQL/docs，不改产品。 | `scripts/sql/verify-stocktake.sql`、`docs/STOCKTAKE_SPEC.md`、`docs/P3_3B2B1_SPEC.md` §7、`docs/IMPLEMENTATION_PLAN.md`、`.dsh/features/inventory.md` |
| P3B2B1-11 | **t9-F1/F2 修复（t10，2026-12-03，未合并 master）**：①**F1** `outbound-bucket-ui.spec.ts` 的随机批号 `C-${hex8}` 可含 `306`，原 `not.toContainText('306')` 断言误报（t8 mix1 `C-cc306fca`；8 位 hex 任一 3 位窗口约 **1/680**）；改为按桶行文本 `not.toContainText('306 kg')` / `toContainText('305.5 kg')`，**不删断言/不放宽覆盖**；单用例 `--repeat-each=5` **5/5**、3-spec 同库顺序 **10/10 × 3 次**；登记 `E2E_FLAKE_LEDGER` FL-16。②**F2** query7 的 EXISTS 补 `AND t.warehouse_code=j.warehouse_code`，另一仓同桶键不误报、本盘点仓仍检出（跨仓探针 base=0 → 他仓裸改=0 → 还原=0 → 本仓裸改=1）；复跑 3-spec×3、stocktake-post 11/11、L0。仅测试/SQL/docs，不改产品。 | `tests/e2e/outbound-bucket-ui.spec.ts`、`scripts/sql/verify-stocktake.sql`、`docs/P3_3B2B1_SPEC.md` §7、`docs/E2E_FLAKE_LEDGER.md`、`docs/IMPLEMENTATION_PLAN.md`、`.dsh/features/inventory.md` |
| P3B2B1-12 | **t5 收口（2026-12-03；当时未合并，后合并见 P3B2B1-13）**：代码/L3 最终 **`36e6c28`**（t10 修 T9-F1/F2；t11 复审 pass）；完整单测 **873/873**、完整 E2E **主 416/416 + 目录 20/20**（exit 0、flaky 0；主 47m24.4s、目录 4m56.5s）；`npm run build`/`check:preflight` exit 0。**047 已应用预览克隆** `maozhi_preview_ee33f6c8441a55c0`，应用前后指纹不变（`stock` 127 行/4637 包/1393.1562 吨、journal 846、bucket 0）；历史盘点 3 张回填 aggregate。验收 [P3_3B2B1_ACCEPTANCE.md](./archive/acceptance/P3_3B2B1_ACCEPTANCE.md)；FL-16 已关闭，FL-13/FL-14 保持 OPEN。**本批 t5 当时未合并 master；后经用户批准合并，见 P3B2B1-13**；P2-6 顺延 **048**；下一段 P3-3b2b 其余（报表/工作台并入、切换、`StockBalance`/全层视图）。 | `docs/archive/acceptance/P3_3B2B1_ACCEPTANCE.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/E2E_FLAKE_LEDGER.md`、`.dsh` |
| P3B2B1-13 | **合并后收尾（2026-12-03）**：用户批准后以 `--no-ff` 合并 master：**merge `1f9e578`（parents `6c16f8e` + `af93034`），origin/master 同步 `1f9e578`**；代码/L3 最终仍 `36e6c28`，L3 数字不变（单测 873/873、E2E 主 416/416 + 目录 20/20，exit 0/flaky 0）；047 已应用预览、指纹 127/4637/1393.1562、journal 846、bucket 0 不变。合并后收尾 `codex/p3-3b2b1-closeout`（**仅 docs/.dsh，不再合并**）。**FL-16 已关闭，FL-13/FL-14 保持 OPEN**；**P2-6 顺延 048**；**b2b-2（报表/工作台并入桶）、b2b-3（切换工具/StockBalance/全层视图）、b2c（入库件重撤销/更正）边界保留**；「只看差异/只看未盘」延期 P3B2B1-9。 | `docs/archive/acceptance/P3_3B2B1_ACCEPTANCE.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/E2E_FLAKE_LEDGER.md`、`docs/P3_3B_SPEC.md`、`docs/STOCKTAKE_SPEC.md`、`.dsh` |

规则：①本批只做桶层自身盘点与桶级调整，不改聚合层/出库/报表/切换/`StockBalance`；②盘点/调整只改 `stock_buckets.pieces` 并写桶层流水，桶行聚合 delta=0、影子桶不计；③桶键是具体单件重量（整数克、100g），无批号=无等级、不按区间/平均；④桶层不做盲盘、盘盈发现行、导出，均显式 422，不静默降级；⑤货主是桶键必需定位项，不支持改货主/跨货主转移，不新建桶键；⑥047 是盘点头分层 + 桶层快照/读数，不写库存；P2-6 → 048；⑦本批已按用户批准合并 master `1f9e578`（origin 同步）；合并后收尾仅 docs/.dsh，L3/验收由收口批完成，不得以 t1 的 L2 代替 L3。

## P3-3b2b-2 报表并入实桶 + 全部层合并视图 + 只读 StockBalance（生效，实现口径，2026-12-03）

2026-12-03 P3-3b2b-2 开工（分支 `codex/p3-3b2b2-reports-layers`，起点 `master@ad9702a`）：只做**读口径与展示**——四类报表与工作台 KPI/趋势并入 `is_shadow=0` 实桶、Web 库存页「全部层」合并视图、统一只读 `StockBalance`、删除「仅聚合层」提示；**无迁移**；**不做**切换工具、盘点/调整/确认/撤销/更正的写入路径、入库件重单撤销/更正、`stock`→`stock_aggregate`（P3-1）、P5-1 报表按货主/层重构。口径见 [P3_3B2B2_SPEC.md](P3_3B2B2_SPEC.md)。

| # | 决定 | 落点 |
|---|---|---|
| P3B2B2-1 | **范围**：只做报表/工作台并入实桶、库存页全部层合并视图、只读 `StockBalance` 与提示替换；**不改任何库存写入路径**（入库/出库确认、撤销、更正、调整、盘点回写）、不改 044/045/046/047 结构或语义、不做切换工具/影子提升、不做入库件重撤销/更正（仍 409 `BUCKET_LAYER_UNSUPPORTED`）、不做 P3-1/P5-1。**本批无迁移**，下一个迁移号仍为 **048（P2-6）**。 | `P3_3B2B2_SPEC` §1/§2/§10、`IMPLEMENTATION_PLAN` |
| P3B2B2-2 | **统一只读 `StockBalance`**：集中定义「聚合层 = `stock`/`inventory_layer='aggregate'` 流水；件重桶层 = `stock_buckets.is_shadow=0`/`bucket` 流水；合计 = 聚合 + 实桶（1 件 = 1 包；件×具体克重÷1e6，DECIMAL(12,4)）；影子不计」，提供 `journalLayerSums`/`cellBalances`/`bucketBalances`/`pendingByLayer`/`available`；`stock/as-of`、040 快照、旧 `/stock`、库存列表/小计、库龄、按层待发/可发改由它提供，页面/报表不得再写第二套两层 SQL；**只读、无预占、无写方法**（写服务仍留在各写入模块，P3-2/切换批如需要再重构）。 | `apps/api/src/features/stock/balance.ts`、`P3_3B2B2_SPEC` §3、`MULTI_OWNER_SPEC` §5.8 |
| P3B2B2-3 | **报表逐层账本**：桶流水归一为层内等价包/克（`pieces_delta`、`pieces_delta×piece_weight_grams`），桶行按完整桶键成链（NULL 安全），聚合行按仓品成链；**每链独立前/后值与链校验**，月度行 = 各链相加（期初/期末/收发/调整/其他），`checkState` 仅当所有链可验证才「可验证」；收发存等式按层分别成立后合计；**桶链期初 = 0**（044 桶表从空开始、首笔 before 必须 0），聚合链沿用 T0/导入锚点与「无证据即空值」现口径（不改既有基线）。 | `features/reports/{normalize,types,periods,accumulate,projection,sql}.ts`、`P3_3B2B2_SPEC` §4.1 |
| P3B2B2-4 | **明细加层**：`/reports/details` 一行仍 = 一笔流水；新增 `inventoryLayerLabel`（聚合层/件重桶层）、`batchNo`/`grade`/`pieceWeightGrams`（桶行有值，默认隐藏）；数量为层内等价量，桶行 before/after 为该桶键前后件数/折吨；导出与屏幕同列同名；`posted-report-baseline` 改为按基线字段集合比较 + 新字段显式断言，**不重生成基线、不放宽既有字段**；不显示 UUID/内部 ID。 | `packages/contracts/src/{reports,report-fields}.ts`、`features/reports/{detail-page,interaction-model}.ts`、`P3_3B2B2_SPEC` §4.2 |
| P3B2B2-5 | **周转/库龄**：周转 `O` 含桶出库、`Q(d)` = 聚合日终 + 桶日终（逐链相加）、完整日要求所有链可验证，公式/小数/零分母规则不变；库龄**逐层 FIFO 后合计**（聚合链沿用操作 ID 层；每个桶链以流水行 ID 成层，出库按「操作 + 桶键」分配、撤销恢复原桶键原层），五档 = 各链之和、`无法归龄 = 截止 − 已归龄`、覆盖率按合计吨；任一链 tainted 只影响该链余额，不污染其他链；**不做分层周转/分层列**（P3-2/P5-1）。 | `features/reports/{derived-rows,derived-balances,turnover-*,fifo,fifo-buckets}.ts`、`features/stock/{aging,aging-projection}.ts`、`P3_3B2B2_SPEC` §4.3/§4.4 |
| P3B2B2-6 | **锚点与对账**：聚合链末笔 after = `stock` 行、历史导入锚点不变；新增桶锚点：每桶键末笔 after = `stock_buckets.pieces`（`is_shadow=0`、NULL 安全），不一致标「桶层末笔余额与当前件数不一致」并标该格不可验证；`missingClosing` 只在既无 `stock` 行又无实桶时标记（桶-only 格不得误标）；水位 `MAX(stock_journal.id)` 已含桶流水，不用层过滤证据。 | `features/reports/{anchors,diagnostics,snapshot}.ts`、`P3_3B2B2_SPEC` §4.5 |
| P3B2B2-7 | **重述与看板**：`readDatedEvents` 读桶行层/桶键字段，重述桥接/月报收发含桶行按有效业务日期归期；`restatedBalance` 仍为不可验证（无认证 T0），不得改写结论。**看板/分析共用报表投影与派生引擎**，`analysis/movement-query.ts` 与 `reports/analysis-ledger.ts` 同批归一，避免同页「图表含桶、月度/热力不含桶」；若队长决定看板不进本批，必须显式限定为聚合层并补可见提示，**不得半并入**。 | `features/reports/{analysis-ledger,restated-*}.ts`、`features/analysis/{movement-query,read}.ts`、`P3_3B2B2_SPEC` §4.6/§4.7 |
| P3B2B2-8 | **工作台**：今日入库/出库、环比、14 日趋势 = 聚合 + 实桶（桶行按件数×克重折算），单位/四位小数/未知原因规则不变，桶行缺时间仍整块不可验证；**删除** `workbench-layer-notice` 警告，改为在既有「数据截至…·按入账时间」辅助行追加合口径文案（`workbenchCopy.basis`），不新增警告条、不改首屏结构。 | `features/workbench/{movement-query,movements}.ts`、`apps/web/src/features/workbench/page.tsx`、`packages/contracts/src/workbench-copy.ts`、`P3_3B2B2_SPEC` §5 |
| P3B2B2-9 | **库存页全部层合并视图**：`?layer=all|aggregate|bucket`，缺省 = **all**（默认）；不新增路由/侧栏。`layer=all` 行 = live 聚合仓品 ∪ 实桶仓品（含桶-only），`packages/weightGrams/onHand/待发/可发` = 合计，新增 `bucket`/`total`/`layers.*`（含分层待发/可发）；库龄按逐层 FIFO 合计；`sortBy=packages|weightGrams` 在 all 视图按合计、aggregate 视图按聚合层；导出基于同一合并关系（keyset）与列表同序同筛选；`layer=aggregate` 保持改造前单层列表；`layer=bucket` 保持件重桶明细/调整入口。展开行先显示分层明细再显示最近变动；合并行只在有 live 聚合行时给「调整库存」，有实桶给次操作「查看件重桶」。 | `features/web-lists/stock.ts`、`features/web-exports/*`、`apps/web/src/features/stock/*`、`P3_3B2B2_SPEC` §6 |
| P3B2B2-10 | **按层可用量**：待发按出库行 `measure_mode` 拆层（`package_tonne` → 聚合包/吨；`piece_weight` → 桶件数/折吨），可发 = 层内在库 − 层内待发，两层分别算再合计；允许负可发（计划缺口）、**不做预占/锁定、不写 reservation 表**；出库确认仍以服务端加锁复核为唯一权威（P3-3b2a 口径不变）。 | `features/stock/{pending,pending-query}.ts`、`packages/contracts/src/web-list.ts`、`P3_3B2B2_SPEC` §7 |
| P3B2B2-11 | **删除「仅聚合层」提示**：报表 `report-shell` 警告、工作台警告、库存页桶面板「报表与工作台仍只含聚合层」全部删除/改写为合口径说明；层中文映射与口径文案集中在 `packages/contracts`，页面不散落硬编码；只显示业务中文，不出现 `aggregate/bucket`/UUID/内部 ID；L0 文案扫描零违规。 | `apps/web/src/features/{reports/report-shell,workbench/page,stock/bucket-copy}.tsx`、`packages/contracts`、`P3_3B2B2_SPEC` §8 |
| P3B2B2-12 | **旧库回退**：未应用 045/044 的演练库上报表/工作台/库存页/截止/040/旧 `/stock` 只按聚合层工作、SQL 不引用缺失列、结果与改造前一致、不 500；`stockJournalLayersReady`/`stockBucketsReady` 每次请求解析一次并传入片段；043–047 迁移与固定次数回退测试继续通过，**不新增/不修改迁移**。 | `db/schema-support.ts`、`features/reports/sql.ts`、`P3_3B2B2_SPEC` §9 |
| P3B2B2-13 | **测试与验收**：A+B 夹具（聚合 A + 多桶 B + 影子 C + 桶-only 仓品 + 聚合-only 回归组）；API 单测覆盖月度/明细/周转/库龄/锚点/重述/工作台/库存列表排序分页导出/旧库回退/只读零写入；E2E 新增库存三层视图与报表并入 spec，更新 `report-derived`/`workbench` 的「仅聚合层」断言与 `stock-buckets`/`stock-aging-summary`/`stock-pending`/`sidebar-table-layout`；新 spec 登记 `impact-map`；1440/1280 截图存 `.local/evidence/`；L0/L1/L2 由本批执行，L3 由收口批执行。**不得把本批写成「件重库存全部可用」**（切换/入库撤销仍待）。 | `apps/api/tests/*`、`tests/e2e/*`、`tests/e2e/impact-map.json`、`P3_3B2B2_SPEC` §12 |
| P3B2B2-14 | **t1 规格交付（2026-12-03，未合并 master）**：本批 t1 只交付 `P3_3B2B2_SPEC.md` + `P3_3B_SPEC`/`REPORT_SPEC`/`WORKBENCH_SPEC`/`STOCK_PAGE_SPEC` 口径、本台账、`IMPLEMENTATION_PLAN`、`docs/README`；**不写业务代码、不加迁移、不改 Web**。t2 读模型/API、t3 Web、t4 独立验证/评审、t5 L3/验收。合并/推送需用户明确批准，未合并前文档不得写「已合并」。 | `docs/P3_3B2B2_SPEC.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/README.md` |
| P3B2B2-15 | **t2 读路径实现（2026-12-03，未合并 master）**：新增只读 `apps/api/src/features/stock/balance.ts`（`journalLayerSums`/`cellBalanceSource`/`cellSubtotal`/`bucketKeyBalances`），`as-of`/040 快照/旧 `/stock` 复用同一层换算片段。报表 `sql.ts` 的 `balanceFields/ledgerFields/balanceFrom/ledgerFrom` 改为按 `stockJournalLayersReady` 条件拼层列与 `product_batches` join；`normalizeEvent` 输出层/桶键/件数与层内等价包/克；`Cell` 新增按层链（`chains`），`mergeChains` 合并月度行，桶链期初可证 0、聚合链沿用原口径；`anchors` 新增桶链 vs `stock_buckets.pieces`（NULL 安全、影子不计）与桶-only 格；`derived-balances`/`derived-rows` 改为逐层日终与逐层 FIFO 后合计；明细新增库存层/批次/等级/具体件重并显式断言基线字段比较。工作台与看板 movement 查询按层换算（看板 `converted` CTE），共用投影/派生引擎同口径。库存列表 `layer=all`（默认）合并行（含桶-only 仓品、`bucket/total/layers.*`、按 `measure_mode` 拆层待发、keyset 导出走合并关系），`layer=aggregate` 保留单层；删除报表/工作台「仅聚合层」提示与 E2E 断言。验证：完整 `npm run test` **876/878**（两处失败均已修：analysis 批查询常数 8→12、目录 10 万行 XLSX 公斤格式），修复后定向单测全过；`check:preflight`/`build` exit 0；L1 影响 E2E **415 passed / 1 failed**，唯一失败 `corrections.spec.ts:192` 日期选择器未落到目标日（单独跑 1/1、`--repeat-each=5` **4/5**，与本次只读改动无关，登记为观察项待台账）。 | `apps/api/src/features/{stock/balance.ts,reports/*,workbench/*,analysis/*,web-lists/stock.ts,web-exports/*,accounting-periods/snapshot.ts}`、`packages/contracts/*`、`apps/web/src/features/{reports,workbench,stock}/*`、`apps/api/tests/*`、`tests/e2e/*` |

| P3B2B2-16 | **t2 验证补充（2026-12-03）**：提交 `66edc47`（实现）+ `b31469d`（排除 `pieces=0` 空桶生成合并行、`044` 单独存在而 `045` 缺失时报表锚点按聚合层退化、台账证据）。**完整 `npm run test` 878/878 通过**（2252.5s，`66edc47`）；`b31469d` 后定向单测 **16/16**（report-buckets/web-lists/stock-aging/stock-pending-read）；`npm run check:preflight`、`npm run build` exit 0；L1 影响 E2E **415/416**（唯一失败为既有 **FL-13** 日期面板动画 flake：单跑 1/1、`--repeat-each=5` 4/5，本批未改更正日期逻辑，FL-13 保持 OPEN），`b31469d` 后定向 E2E 5 spec **15/15**（stock-buckets、stock-aging-summary、stock-pending、report-derived、workbench）。未合并 master；L3 由收口批执行。 | `docs/DECISION_LOG.md`、`docs/E2E_FLAKE_LEDGER.md`、`apps/api/tests/report-buckets.test.ts`、`.local/p3b2b2-*.log` |

| P3B2B2-17 | **t4 F1–F6 修复与登记（2026-12-04，未合并 master）**：①**F1** `validateAnchors` 在 `mergeChains` 之后，锚点失败改为同时标记层链与 `cell.periods`（`markChainInterval`），聚合/桶两类负例都使合并月度行不可验证；②**F2** `cellBalanceSource` 返回 `sourceRow`（聚合 `stock.source_row_json`、桶 NULL），库存列表传 `AgingCell.sourceRow`，历史入库恢复逐层归龄；`objectJson` 兼容 mysql2 返回的已解析 JSON 对象；③**F3** 报表库龄链级归龄不再以合并行 `checkState` 一刀切，聚合断链只让聚合余额进无法归龄、干净桶链仍入档；④**F4** `stockListFields('all')` 将库存导出数量列名标「合计」，`layer=aggregate` 保持原列名，job 列标签与 writer 同源并补两种视图表头断言；⑤**F5** 层换算收敛到 `layerDelta`/`journalLayerSums`（as-of/040/工作台复用），删除未使用 `cellSubtotal`；`cellBalances(db,filter,at)`、独立 `available()` 与看板 CTE/旧 `/stock` 跨路径统一查询**登记延期 P3-2**；⑥**F6** 聚合层视图待发/可发只计 `package_tonne` 行（不再把件重计划压聚合库存），与改造前不完全逐字段一致属有意修正并登记。只读报表口径，不改写入/盘点/切换/迁移。 | `features/reports/{anchors,derived-rows,source-values}.ts`、`features/stock/{balance,aging}.ts`、`features/web-lists/stock.ts`、`features/web-exports/{generate,job}.ts`、`packages/contracts/src/list-display.ts`、`P3_3B2B2_SPEC` §3.2/§4.4/§4.5/§6/§7/§15、`STOCK_PAGE_SPEC`、`REPORT_SPEC` §12、`apps/api/tests/{report-buckets,web-exports}.test.ts` |
| P3B2B2-18 | **t6 验证补充（2026-12-04）**：提交 `ab12de1`。定向回归 **223/223**（全部 report*/workbench*/stock*/analysis*/web-export*/inbound-buckets 测试文件）；相关 E2E 9 spec **45/45**（report-derived/reports/reports-basis/reports-charts/stock-aging-summary/stock-pending/stock-buckets/stock-layers/web-exports）；`check:preflight` 与 `build` exit 0。**示例库只读回归**（`maozhi_preview_ee33f6c8441a55c0`，127 行口径中 126 行有在库）：全部行 `Σ五档 + 无法归龄 = 在库` 成立；纯历史收发行 **31/48 已归龄**（如 `WH003/728` 14.701t 全部落 >180，未归龄 0），其余无法归龄行均含 import/manual/count 等非分层事件或历史 T0 缺口，符合未知池规则。未合并 master；待 t7 复核、t5 L3。 | `apps/api/tests/{report-buckets,web-exports,stock-pending-export}.test.ts`、`.local/t6-sample-*.ts`（不进 Git） |
| P3B2B2-19 | **t5 收口（2026-12-04，未合并 master）**：T7-F1 文档精度修正（§3.2 消费者不再列旧 `/stock`/`source-repository`，与 F5 延期一致）。L3 在最终代码 `ab12de1`（运行 HEAD `fd80c5a`，仅文档差异）一次通过：完整单测 **883/883**（2271977.2 ms，exit 0）、完整 E2E **主 419/419 + 目录 20/20**（2858.8s + 294.1s，exit 0/skipped 0/flaky 0）；`build`/`check:preflight` exit 0；`openapi` 重生成 `9b1d0a7`。预览 `maozhi_preview_ee33f6c8441a55c0` 仍 047 applied、指纹 127（live 126）/4637/1393.1562、journal 846、bucket 0；示例库只读库龄合计守恒、纯历史收发行 31/48 已归龄。FL-13 本轮未复现但保持 **OPEN**，FL-14 保持 OPEN，FL-15/16 关闭；P2-6 仍 **048**；下一段 **b2b-3** 切换工具、**b2c** 入库件重撤销/更正。**当时不合并；后按用户批准合并（见 P3B2B2-20）。** | `docs/archive/acceptance/P3_3B2B2_ACCEPTANCE.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/E2E_FLAKE_LEDGER.md`、`docs/api/*`、`.dsh` |
| P3B2B2-20 | **合并后收尾（t8，2026-12-04）**：**已按用户批准以 `--no-ff` 合并 master：merge `510a358`（`merge: P3-3b2b-2 reports with buckets and all-layer view`；parents `ad9702a` + `76dfb6d`），origin/master 同步 `510a358`**；功能分支 `codex/p3-3b2b2-reports-layers` 工作区干净，L3 代码 `ab12de1`（运行 HEAD `fd80c5a`，仅文档差异）完整单测 **883/883**、E2E **主 419/419 + 目录 20/20**（exit 0/flaky 0），构建/L0 exit 0。合并后收尾分支 `codex/p3-3b2b2-closeout` **仅 docs/.dsh，不改产品代码、不再次合并**。无迁移，P2-6 仍 **048**；预览 `maozhi_preview_ee33f6c8441a55c0` 仍 047 applied、指纹 127（live 126）/4637/1393.1562、journal 846、bucket 0，合并前后未写样本库。**FL-13/FL-14 保持 OPEN，FL-15/FL-16 已关闭**，未新增 FL。后续 **b2b-3** 切换工具、**b2c** 入库件重撤销/更正；分层周转/列归 P3-2/P5-1。 | `docs/archive/acceptance/P3_3B2B2_ACCEPTANCE.md`、`docs/P3_3B2B2_SPEC.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/E2E_FLAKE_LEDGER.md`、`docs/README.md`、`.dsh` |

规则：①本批只做报表/工作台/看板与库存列表的只读口径和展示，不改入库/出库确认、撤销、更正、调整、盘点的写入路径；②聚合 + 实桶只算一次，桶行聚合列恒 0，影子桶不计、不写流水；③报表/工作台/看板合计 = 聚合 + 实桶，桶流水按件数×具体件重归一、按层链重放后合计，缺证据不填 0；④库存列表默认 `layer=all` 合并视图（含桶-only 仓品），`layer=aggregate` 保持改造前单层原义，按层可用量只作提示、不预占；⑤无迁移，下一个迁移号仍为 048（P2-6）；⑥未合并 master，合并/推送需用户明确批准；L3 由收口批执行，不得以本批 L1/L2 代替。

## P3-3b2b-3 聚合库存切桶（生效，实现口径，2026-12-04）

2026-12-04 P3-3b2b-3 开工（分支 `codex/p3-3b2b3-bucket-switch`，起点 `master@4719a19e`）：只做 `P3_3B_SPEC` §5.4 的切换运行——按 live 聚合 cell 建 run/影子桶、expected 与水位、对账、提升（成对流水 + 聚合置 0）、abort/接管、写入守卫、审计与维护页运维入口；默认仍保留聚合；**无迁移**（048 仍 P2-6）；**不做**实盘差异自动入账、入库件重撤销/更正、日常入出库/盘点/报表口径改动。口径见 [P3_3B2B3_SPEC.md](P3_3B2B3_SPEC.md)。

| # | 决定 | 落点 |
|---|---|---|
| P3B2B3-1 | **范围与迁移判断**：只做 §5.4 切换运行与 §5.2 可重建/§5.3 实盘候选；不改 044/045/046/047 结构或语义、不改日常写入数量口径（只加影子期守卫）、不做入库件重撤销/更正（仍 409 `BUCKET_LAYER_UNSUPPORTED`）、不做 P3-1/P3-2/P5-1/P2-6。**044/045 已提供 run 表全部字段、影子归属、成对流水操作类型与索引；审计走 `operation_log`、幂等走 `idempotent_commands`、候选由影子行持久化，故本批无迁移，048 仍 P2-6**。实现中若必须新增列/索引，先停下报告，不得自行扩迁移。 | `P3_3B2B3_SPEC` §1/§2/§3、`IMPLEMENTATION_PLAN` |
| P3B2B3-2 | **live cell 与影子生命周期**：只处理 `stock.source_del_flag=0`；del=1 历史快照永不建 run、不计 expected/水位、不被置 0。同一 live cell 同时最多 1 条 `shadow` run（cell 行锁校验）；状态机 `shadow → promoted｜aborted｜superseded`，`promoted`/`aborted`/`superseded` 均为审计证据，**零删除**（影子行只改状态/件数/归属）。同业务键最多 1 条影子行，创建/接管一律原地复用（含 promoted run 留下的 0 件行），不插入重复。 | `P3_3B2B3_SPEC` §4.1/§4.4、`045` |
| P3B2B3-3 | **候选来源**：**可重建**仅限纯聚合 cell（无实桶/影子/桶层流水），且该 cell 全部 aggregate 流水可追溯到件重入库行、Σ件数/Σ折吨与 `stock` 精确相等（100g）；服务端推导，不信任客户端件数。**实盘**由操作员逐完整桶键录件数，Σ必须与 expected 精确相等；**差异不在切换事务内入账**，先由既有聚合层盘点把 cell 调到实盘合计（run 原因注明盘点单号），保持「差异按盘点记录、不伪装单据」。混合 cell 实盘只填聚合待转桶部分，提升时同键并入实桶。**保留聚合仍是默认，不自动切换。** | `P3_3B2B3_SPEC` §4.2/§4.3、`P3_3B_SPEC` §5.1–§5.3 |
| P3B2B3-4 | **水位与提升**：创建时 expected = 当前 live cell、`journal_watermark` = 该 cell del=0 的 aggregate 层 `MAX(stock_journal.id)`；影子期聚合层变动在写入端 409 `BUCKET_SWITCH_IN_PROGRESS`（主闸），提升事务内再校验 stock 当前值 = expected 且无 `id > watermark` 的 aggregate 流水（backstop），不符则库存零写入、run 置 `aborted`、409 `BUCKET_SWITCH_STALE`。提升单事务：全局写锁 → cell 锁 → run 锁 → 影子行排序锁；写同一 `stock.bucket_switch` 操作的成对流水（aggregate `-expected` + bucket `+pieces×grams`，净额 0），只把 del=0 cell 置 0；同键无实桶转正、已有实桶并入并把影子行 `pieces=0` 保留；run=`promoted`；归属日=操作上海日、受关账 409 与盘点锁仓 409。 | `P3_3B2B3_SPEC` §4.5/§4.6、`P3_3B_SPEC` §5.4 |
| P3B2B3-5 | **abort/接管**：abort 仅 shadow，原因必填，只改状态并写审计，库存零变化；重开/接管仅接受 `aborted` 或显式 `abandonShadow=true` 的 shadow（`promoted`/`superseded` 409 `BUCKET_SWITCH_NOT_RETRYABLE`）；接管单事务重算 expected/水位、新 run 带 `reopened_from_run_id`、旧 run → `superseded` 并写链接与审计、影子行原地改归属/件数、不再候选置 0 保留、新键插入、失败整笔回滚。旧 aborted/superseded run 永不可提升。 | `P3_3B2B3_SPEC` §4.7、`P3_3B_SPEC` §5.4 第 6 步 |
| P3B2B3-6 | **守卫（只加守卫，不改口径）**：按唯一 cell 批量查询 `status='shadow'`；入库确认聚合行、出库确认聚合行、库存调整、撤销、数量更正、聚合盘点回写/发现行在写入前 409 `BUCKET_SWITCH_IN_PROGRESS`；件重桶写入、日期更正、切换提升自身不拦；聚合层盘点建单在仓库有 shadow 时 409（桶层盘点允许）；无 045 时守卫 no-op、切换接口 409 `BUCKET_SWITCH_UNSUPPORTED`，不 500。**无 shadow 时既有写入的数量、错误码与 SQL 结果不变。** | `P3_3B2B3_SPEC` §6、`features/inventory/{posting,stocktake-posting,discovery-posting}.ts`、`features/stocktake/create.ts` |
| P3B2B3-7 | **审计与 Web 运维入口**：新增审计动作 `stock.bucket_switch.create/promote/abort/supersede`（kind=`stock`，中文标签），`target_id=run.id`，before/after 含 cell/expected/水位/状态/影子摘要/原因/链接；系统维护页新增「库存切换」页签（页面已 admin-only，**不新增路由/侧栏**），提供候选 cell、预检、建影子、对账、提升二次确认、abort/接管；状态/来源/动作全中文，不展示 UUID/库值；API 全部 web + admin。 | `packages/contracts/src/audit-registry.ts`、`apps/web/src/features/maintenance/*`、`P3_3B2B3_SPEC` §5/§7/§8 |
| P3B2B3-8 | **t1 规格交付（2026-12-04，未合并 master）**：t1 只交付 `P3_3B2B3_SPEC.md` + `P3_3B_SPEC` 状态/§5.4/§10、`IMPLEMENTATION_PLAN`、本台账、`docs/README`；**不写业务代码、不加迁移、不改 Web**。t2 API、t3 Web、t4 独立验证/评审、t5 收口 L3/验收。合并/推送需用户明确批准，未合并前不得写「已合并」；不得写成「件重库存全部可用」。 | `docs/P3_3B2B3_SPEC.md`、`docs/P3_3B_SPEC.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/README.md` |

| P3B2B3-9 | **t2 API 实现（2026-12-04，未合并 master）**：契约 `packages/contracts/src/stock-bucket-switch.ts`（cell/预检/run/候选/状态/错误文案，重量统一整数克 `expectedWeightGrams`）；API `features/stock/bucket-switch/{shared,candidates,cells,shadow,runs,promote,abort,takeover,guard,router,openapi}.ts` 挂载 `routes.ts`；`OperationType` 增 `stock.bucket_switch`、`schema-support.bucketSwitchReady`、审计动作四类；OpenAPI 9 条已重生成 `docs/api`。实现要点：清单 keyset（仓/货主/商品）并批量给 canRebuild/run/盘点暂停；预检与创建共用候选解析（可重建服务端推导、实盘逐桶键校验 Σ=expected）；创建锁 cell、expected 乐观校验、同键影子行原地复用、非 promoted 影子行必须先接管；提升写同一 `stock.bucket_switch` 成对流水（aggregate `-expected` + bucket `+pieces`）、只置 0 del=0、影子转正/并入并保留 0 件行，失败零库存写入并置 `aborted`（409 `BUCKET_SWITCH_STALE`）；abort 只改状态；retry 仅 aborted/显式放弃 shadow，旧 run=`superseded`、影子行原地改归属/置 0 保留；守卫 `assertNoShadowSwitch` 挂 `postInboundLines`/`prepareInventory`/聚合盘点回写/盘盈发现行，聚合层盘点建单在影子期 409，桶层写入与日期更正不拦；旧库无 045 接口 409、守卫 no-op。新增错误码 `BUCKET_SWITCH_NOT_PROMOTABLE`/`RUN_NOT_FOUND`/`EFFECTIVE_DATE_INVALID`/`CURSOR_INVALID`/`NOT_CONSERVED`。验证：新增单测 **8/8**（影子→提升守恒/幂等/审计、水位 stale 自动中止、主闸与桶层写入合并、abort/接管零删除、del=1、可重建、差额/重复/旧值/混合拒绝、旧库 fail closed）；定向回归 **48/48**（inventory-posting/inbound-buckets/outbound-buckets/stocktake-post/stocktake-buckets/lifecycle-reverse/correction-guards/openapi-schemas）；补充回归 **46/46**（inbound/confirm/correction/lifecycle/stocktake/accounting-period/inventory-effective-date）；`npm run check:preflight`、`npm run build`、`npm run openapi` exit 0。**不改迁移、不改 Web/端侧、不改日常写入数量口径；未合并 master。** | `packages/contracts/src/{stock-bucket-switch,index,audit-registry}.ts`、`apps/api/src/features/stock/bucket-switch/*`、`apps/api/src/features/inventory/{posting,stocktake-posting,discovery-posting,operation}.ts`、`apps/api/src/features/stocktake/create.ts`、`apps/api/src/{routes,openapi,db/schema-support}.ts`、`apps/api/tests/bucket-switch*.ts`、`docs/api/*`、`docs/P3_3B2B3_SPEC.md`、`.dsh/features/inventory.md` |

| P3B2B3-10 | **t6 修 t4 F1–F6（2026-12-04，未合并 master）**：①**F1** cells/preview/run 的 `productModel` 改取 `master_products.model`（`source_model` 仅旧 ERP 快照列），按型号搜索同源；API 断言 model 与搜索命中，E2E 断言表格显示型号。②**F2** 接管复用任意**非 shadow run**（promoted/aborted/superseded）的 0 件影子行；create 的 orphan 只拦 aborted/superseded 且 `pieces>0` 的行，不再永久占死 cell；新增接管链两次换键（A 250/350 → B 300 → C 回 250/350）用例。③**F3** 四类审计 before/after 统一含 `cell`、expected 包/克重、`watermark`、`shadowKeys`（完整桶键+件数）与影子合计；abort/接管/提升在改写影子行前冻结旧证据，supersede before 保留旧键件数；单测断言 JSON 载荷。④**F4** 提升锁顺序固定为 `lockInventoryWriter → run → cell → 影子行`（run 状态为唯一闸门），同步规范。⑤**F5** 盘点状态列未暂停显示「未暂停」（不再用动作词「可切换」）。⑥**F6** 预检/详情/对账不展示 `stock_journal.id` 内部水位 ID（仅服务端校验与审计原始数据）。验证：切换单测 **9/9**；定向写入回归 **48/48**；`bucket-switch.spec` E2E **4/4**；`check:preflight`/`build`/`openapi` exit 0（openapi 无 diff）。只改切换 API/Web/测试与文档，不改日常写入、不新增迁移。 | `apps/api/src/features/stock/bucket-switch/*`、`apps/api/src/features/audit/changes.ts`、`packages/contracts/src/audit-registry.ts`、`apps/web/src/features/stock/bucket-switch/{copy,cell-section,create-drawer,reconcile-modal,run-detail-modal}.*`、`apps/api/tests/bucket-switch.test.ts`、`tests/e2e/bucket-switch.spec.ts`、`docs/P3_3B2B3_SPEC.md`、`.dsh/features/inventory.md` |

| P3B2B3-11 | **t5 收口（2026-12-04，未合并 master）**：修正 t7 低风险文档项（`P3_3B2B3_SPEC` §4.4 旧 409 表述与复用规则冲突）。L3 在代码/L3 最终 **`ea2822c1`**（工作区干净）各跑一次：完整单测 **892/892**（2297105.6 ms / 38m17.1s，fail 0，exit 0）、完整 E2E **主 423/423**（2955.3s / 49m15.3s）+ **目录 20/20**（314.3s / 5m14.3s），两套件 exit 0/skipped 0/flaky 0、总 exit 0；`build`/`check:preflight` exit 0；`openapi` 无 diff（9 条 bucket-switch 端点已在 t2 `fefeafa7` 生成）。预览 `maozhi_preview_ee33f6c8441a55c0` 仍 047 applied；只读指纹 126 live 行/4637 包/1393.1562 吨、journal 846、bucket 0、switch runs 0、switch 操作 0，未写预览/样本库。t7 非阻断观察（操作记录 summary 对 `shadowKeys` 数组/`status='none'` 显示未识别、审计对象类型仍「库存调整」）登记后续审计展示清理，不影响原始审计证据与 L3。**FL-13/FL-14 保持 OPEN，FL-15/16 已关闭，未新增 FL**；P2-6 仍 **048**；下一批 **b2c** 入库件重撤销/更正。验收 `docs/archive/acceptance/P3_3B2B3_ACCEPTANCE.md`；**不合并 master，合并/推送需用户明确批准**。 | `docs/archive/acceptance/P3_3B2B3_ACCEPTANCE.md`、`docs/P3_3B2B3_SPEC.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/E2E_FLAKE_LEDGER.md`、`docs/README.md`、`docs/P3_3B_SPEC.md`、`.dsh`、`.local/evidence/p3-3b2b3-l3-r1/` |

| P3B2B3-12 | **合并后收尾（t8，2026-12-04）**：**已按用户批准以 `--no-ff` 合并 master：merge `b0bd793`（`merge: P3-3b2b-3 aggregate-to-bucket switch tool`；parents `4719a19e` + `b7216d5`），origin/master 同步 `b0bd793`**；功能分支 `codex/p3-3b2b3-bucket-switch` 工作区干净，L3 代码 `ea2822c1` 完整单测 **892/892**、E2E **主 423/423 + 目录 20/20**（exit 0/flaky 0），构建/L0 exit 0、openapi 无 diff。合并后收尾分支 `codex/p3-3b2b3-closeout` **仅 docs/.dsh，不改产品代码、不再次合并**。无迁移，P2-6 仍 **048**；预览 `maozhi_preview_ee33f6c8441a55c0` 仍 047 applied，只读指纹 **126 live 行/4637 包/1393.1562 吨**、journal 846、bucket 0、switch runs 0、switch 操作 0，合并前后未写样本库。**FL-13/FL-14 保持 OPEN，FL-15/FL-16 已关闭**，未新增 FL。后续 **P3-3b2c** 入库件重撤销/更正；分层周转/列归 P3-2/P5-1。 | `docs/archive/acceptance/P3_3B2B3_ACCEPTANCE.md` §7、`docs/P3_3B2B3_SPEC.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/E2E_FLAKE_LEDGER.md`、`docs/README.md`、`.dsh` |

规则：①本批只做 §5.4 切换运行与候选/提升/abort/接管，不改日常入出库、盘点、报表的数量口径（只加影子期守卫），不改 044–047；②只处理 live cell（`source_del_flag=0`），del=1 永不参与/不被置 0；③总量守恒：成对流水净额 0、聚合 + Σ实桶前后不变、桶吨精确等于 expected；④影子桶不计、不写流水，不存在第三层；⑤run 与影子行零删除，状态/归属变更必须留审计；⑥默认保留聚合、不自动切换，实盘差异先走既有聚合层盘点；⑦无迁移，048 仍 P2-6；⑧未合并 master，合并/推送需用户明确批准；L3 由收口批执行，不得以 t1 文档检查或 t2 的 L1/L2 代替。

## P3-3b2c 入库件重单撤销/更正（生效，实现口径，2026-12-04）

2026-12-04 P3-3b2c 开工（分支 `codex/p3-3b2c-inbound-bucket-reversal`，起点 `master@29e1346c`）：只做**已确认入库件重单**的整单撤销与数量更正——撤销按完整原桶键回补、更正按原桶键改件数（折吨随件数）、聚合层零变化、审计/证据/幂等/状态沿用现有；**无迁移**（048 仍 P2-6）；**不做**出库扣桶/撤销/更正、盘点、切换、端侧、报表/工作台/库存页读口径改动。口径见 [P3_3B2C_SPEC.md](P3_3B2C_SPEC.md)。

| # | 决定 | 落点 |
|---|---|---|
| P3B2C-1 | **范围与迁移判断**：只做入库 `piece_weight` 行/单的撤销与更正，移除 P3-3b1/b2a 的入库桶 409 `BUCKET_LAYER_UNSUPPORTED`；出库扣桶/出库撤销更正（046）、盘点、切换、端侧、读口径不动。**045 的完整桶键与 `pieces_delta/before/after`（叠加 011 的 `correction_id`、031 的 `source_line_id`、039 的 `effective_date`）+ 011/016 的 `document_corrections`/`document_correction_lines`（行级包吨、`correction_id`+`original_line_id` 主键、非零差额 CHECK）+ `document_closures`/`inventory_operations`/`operation_log`/`idempotent_commands` 已覆盖撤销/更正/审计/幂等/状态，**故本批无迁移，048 仍 P2-6**。046 是出库桶更正证据（`outbound_line_id`+`shipment_line_id` 复合外键、多发货批次归属），**不适用于入库**；入库行在单据内唯一，逐桶前后值由不可变桶流水承载、行级汇总留 `document_correction_lines`，不建第二套可漂移证据表。实现中若必须新增表/列/索引，先停下报告，届时取 048、P2-6 顺延 049。 | `P3_3B2C_SPEC` §1/§3、`IMPLEMENTATION_PLAN` |
| P3B2C-2 | **撤销（`inbound.reverse`）**：预览按 `inbound_lines.measure_mode` 分流；聚合分支只取 aggregate 行（`inbound-proof` 与证据断言按层过滤）；桶分支（新增 `inbound-bucket-proof`，参照 `outbound-bucket-proof`）校验确认操作唯一、每条桶行属于本单件重行且为确认/本单更正、每行原确认桶行 Σ件数/Σ折吨 = 行原值、按完整桶键（NULL 安全）校验区间无其他动作与无更晚同键流水（`DOWNSTREAM_DEPENDENCY`）、前后值连续且当前 `stock_buckets.pieces` = 最后 after（`STOCK_EVIDENCE_MISMATCH`）；反向按有效净额 `-net` 回原桶键，`net=0` 键不写行、全零 `lines=[]` 仍允许撤销（只写关闭证据）。执行按层写：桶行 `inbound_receipt_id=本单`、`correction_id=NULL`、聚合列全 0、不写 `stock`；`document_closures`/`status='cancelled'`/`posting_state='reversed'`/更正链 `offset`/审计/幂等/归属日/关账/盘点锁仓/批量撤销/整笔回滚不变。预览契约复用 `compensationLineSchema` 已有层/桶键字段，不新增字段或接口。 | `P3_3B2C_SPEC` §5、`features/document-lifecycle/*` |
| P3B2C-3 | **更正（`stock.correct`）**：件重行 `buckets` 为**原桶键的绝对件数**（未列出=0；只允许原确认桶键，不得换桶/加桶；`packages`=Σ件数、`weightGrams`=Σ件数×克重，服务端校验）；`before` = 原确认 + 前序更正按键累加，只写 `delta≠0` 键；行级 before/after/delta 写 `document_correction_lines`（1 件=1 包、折吨=Σ件数×克重），**不写 046**；桶层更新 `stock_buckets.pieces` 并写 bucket 流水（`correction_id`+`source_line_id`、`inbound_receipt_id=NULL`、完整桶键、聚合列 0、归属日同本次更正）；`inbound_receipts.correction_revision+1`、状态不变、更正链/`offset`/幂等/审计/日期更正（按 `correction_id` 同步移动）沿用。**不支持改具体件重/批次/等级/商品/货主**（`DOMAIN_RULES` §3.1、`MULTI_OWNER_SPEC` §5.7：桶行只改同一桶件数；换桶撤销重录）。负库存/缺桶行/整笔无变化/换桶分别 409/409/422/422，失败零写入。 | `P3_3B2C_SPEC` §6、`features/corrections/*`、`features/inventory/bucket-posting.ts` |
| P3B2C-4 | **读模型与 Web**：更正记录的 `measureMode` 按 `inbound_lines`/`outbound_lines` 分别 JOIN 后合并（出库不变）；入库件重行逐桶 `before/after/delta` 由 bucket 流水按 `(correction_id, inbound_line_id)` 派生（出库仍用 046）；更正摘要每行返回 `buckets`（原单/有效）供抽屉/撤销预览；`assertOriginalEvidence`/`assertPriorCorrectionEvidence` 入库分支按层拆分，桶证据缺失/不一致分别 `ORIGINAL_EVIDENCE_MISSING`/`CORRECTION_EVIDENCE_INVALID`（不 500）。Web 复用现有更正抽屉（件重行按原桶键填件数）与按层撤销预览，入库列表/详情入口对含桶单可用；**不新增路由/侧栏/权限点**，撤销/更正仍 admin（operator 不渲染、API 403 兜底）；1 件=1 包沿用现有显示。 | `P3_3B2C_SPEC` §6.4/§7、`features/corrections/{read,summary,evidence}.ts`、`apps/web/src/features/{corrections,document-lifecycle,inbound}` |
| P3B2C-5 | **t1 规格交付（2026-12-04，未合并 master）**：t1 只交付 `P3_3B2C_SPEC.md` + `P3_3B_SPEC` 状态/§4.4/§8/§10、`IMPLEMENTATION_PLAN`、本台账、`docs/README`；**不写业务代码、不加迁移、不改 Web**。t2 API、t3 Web、t4 独立验证/评审、t5 收口 L3/验收。合并/推送需用户明确批准，未合并前不得写「已合并」；不得写成「件重库存全部可用」（P3-1/P3-2/P5-1、P2-6 仍未完成）。 | `docs/P3_3B2C_SPEC.md`、`docs/P3_3B_SPEC.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/README.md` |

| P3B2C-6 | **t2 API 实现（2026-12-04，未合并 master）**：①撤销：`document-lifecycle/proof.ts` 按 `inbound_lines.measure_mode` 分流，新增 `inbound-bucket-proof.ts`（确认操作唯一、每行原确认桶行 Σ件数/Σ折吨=原行值、完整桶键区间无其他动作/无更晚同键流水、链连续、当前 `stock_buckets.pieces`=最后 after、净额回原桶键，净额零键跳过）；`inbound-proof.ts` 聚合分支按 `inventory_layer='aggregate'` 过滤；`execute.ts` 删除入库桶 409 守卫并按层补偿（桶行 `inbound_receipt_id=本单`、`correction_id=NULL`、聚合列 0）。②更正：`attribution.ts` 支持入库件重行按**原确认桶键绝对件数**（未列出=0，禁止换桶/加桶/重复键，`packages`/`weightGrams` 必须等于逐桶合计；`inbound-bucket-state.ts` 按 `source_line_id` 还原原确认/有效桶键）；`create.ts` 写 `document_correction_lines` 行级证据 + `stock_buckets`/桶流水（`correction_id`、`source_line_id`、`inbound_receipt_id=NULL`、聚合列 0，不写 046）；`evidence.ts` 入库分支按层拆分原确认/前序更正证据；`read.ts`/`summary.ts` 按入库行 join `measure_mode`、入库逐桶 before/after/delta 由桶流水派生（出库仍 046）。③新增 `inventory/bucket-posting.ts` 的 `postInboundBucketDeltas` 共用写入口（完整桶键、`FOR UPDATE`、负库存/缺桶/溢出 409、空桶保留）。④错误：换具体件重/换桶 422 `CORRECTION_BUCKET_INVALID` 文案显式要求撤销重录；缺桶 409 `BUCKET_ROW_MISSING`；负库存 409；整笔无变化 422。⑤OpenAPI 更正摘要更新为「按件重行按原桶键改件数（换桶/改具体件重须撤销重录）」并重生成 `docs/api`。验证：新增 `apps/api/tests/inbound-bucket-lifecycle.test.ts` **9/9**（纯桶撤销/混合单/更正链/多行同键/零净额撤销/换桶与负库存/缺桶零写入/批次等级桶键）；定向回归 **55/55**（inbound-buckets/outbound-buckets/correction-success/guards/integrity/lifecycle-reverse/guards/inbound/inbound-per-line/inventory-posting）；`npm run check:preflight`、`npm run build`、`npm run openapi` exit 0。**无迁移、无 Web 改动、未改 044–047；未合并 master。** | `apps/api/src/features/corrections/{attribution,create,evidence,inbound-bucket-state,openapi,read,summary}.ts`、`apps/api/src/features/document-lifecycle/{execute,inbound-bucket-proof,inbound-proof,proof}.ts`、`apps/api/src/features/inventory/bucket-posting.ts`、`apps/api/tests/inbound-bucket-lifecycle.test.ts`、`docs/api/*` |
| P3B2C-7 | **t3–t5 与 L3 收口（2026-12-04，未合并 master）**：t3 `3ffa048c` 交付 Web 复用（更正抽屉件重行按原桶键展示具体件重/原单件数/当前有效件数/更正后件数并绝对件数提交、撤销预览按层、详情逐桶差额；不新增路由/侧栏/权限点）与 E2E `inbound-bucket-lifecycle-ui.spec.ts` 3 例；t4 独立验证与评审 **pass**（独立跑 API 9/9、定向 55/55、探针 2/2、E2E 3/3；2 条非阻断观察：多行同键撤销行的 `source_line_id` 取最后一条流水所属行、日期更正桶行无专用断言）。t5 L3 在代码 `3ffa048c` 一次常规运行：**完整单测 901/901 pass（40m55.3s，exit 0）**；完整 E2E **主套件 425/426 passed（51m34.3s，exit 1）**、**目录套件 20/20 passed（5m18.0s，exit 0）**；主套件唯一失败为 **既有 FL-11**（`reports-charts.spec.ts:56:3` turnover 抓到页面初始默认区间，期望 `2026-04-01` 实得 `2025-11-01`；本批未改报表/图表/spec），隔离 `--repeat-each=5` **10/10 通过**；按纪律**失败轮冻结证据、不重跑同 SHA 全量、不宣称 L3 通过**，`E2E_FLAKE_LEDGER` R23 与 FL-11 行已更新（FL-11 保持 OPEN）。`check:preflight`/`build` exit 0；`openapi` 仅 t2 摘要、t4 复核无漂移；预览库仍 047 applied、`stock` 126 live/127 行/4637 包/1393.1562 吨、journal 846、bucket 0、switch runs/操作 0，未写预览/样本库。**无迁移、048 仍 P2-6；当时未合并 master，合并/推送需用户明确批准并决定 FL-11 例外（后按用户批准以 FL-11 例外合并，见 P3B2C-8）。** | `docs/archive/acceptance/P3_3B2C_ACCEPTANCE.md`、`docs/E2E_FLAKE_LEDGER.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/P3_3B_SPEC.md`、`docs/README.md`、`.dsh` |
| P3B2C-8 | **合并后收尾（t6，2026-12-04）**：**已按用户批准以 FL-11 例外以 `--no-ff` 合并 master：merge `7bba0e1b`（`merge: P3-3b2c inbound bucket reversal and correction`；parents `29e1346c` + `34821131`），origin/master 同步 `7bba0e1b`**；功能分支 `codex/p3-3b2c-inbound-bucket-reversal` 工作区干净，代码/L3 仍 `3ffa048c`，L3 数字不变：**单测 901/901、E2E 主 425/426（唯一失败 FL-11）+ 目录 20/20（即 L3 901/425+20；总 exit 1）**。**FL-11 为例外项**：用户批准以既有 FL-11 合并，但 **FL-11 保持 OPEN（例外 ≠ 关闭）**；FL-13/FL-14 保持 OPEN，FL-15/16 已关闭，未新增 FL。无迁移，**P2-6 仍 048**；预览 `maozhi_preview_ee33f6c8441a55c0` 仍 047 applied、只读指纹 **126 live 行/4637 包/1393.1562 吨**、journal 846、bucket 0、switch runs/操作 0；合并/收尾未写预览/样本库。合并后收尾分支 `codex/p3-3b2c-closeout` **仅 docs/.dsh，不改产品代码、不再次合并**。下一批 P2-6 048；分层周转/列归 P3-2/P5-1。 | `docs/archive/acceptance/P3_3B2C_ACCEPTANCE.md` §7、`docs/E2E_FLAKE_LEDGER.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`、`docs/P3_3B_SPEC.md`、`docs/README.md`、`.dsh` |

规则：①本批只做入库件重单撤销/更正，出库扣桶/撤销/更正、盘点、切换、端侧与读口径不动；②一行一层、桶行聚合列恒 0、纯桶单聚合零变化，禁止层间互转/用聚合行冲桶；③只回**完整原桶键**（NULL 安全），禁止换桶/加桶/删桶与把 305.5kg 反向写到 306.0kg；④更正只改同一原桶键件数，具体件重/批次/等级/商品/货主只能撤销重录；⑤撤销按有效数量（原确认+前序更正）反向，更正按有效件数算差额；⑥证据不足/下游依赖/负库存一律阻断且零写入；⑦无迁移，048 仍 P2-6；⑧未合并 master，合并/推送需用户明确批准；L3 由收口批执行，不得以 t1 文档检查或 t2 的 L1/L2 代替。

R23 规则：①L3 在代码 `3ffa048c` 只跑一次常规（单测 + 完整 E2E，主/目录分别记录）；②主套件 425/426，唯一失败为既有 FL-11（环境/测试时序，与本批无交集）；隔离 `--repeat-each=5` 10/10 未复现，但按 §1.1 **不关闭 FL-11**；③失败轮证据已冻结到 `.local/evidence/p3-3b2c-l3-r1/`，未用重试、未同 SHA 重跑全量、未把失败轮追记为通过；④**L3 未全绿 ≠ 可合并**：本批未合并，合并/推送需用户明确批准并决定 FL-11 例外；⑤目录套件 20/20 独立通过，不抵消主套件失败；⑥t5 仅 docs/.dsh，不改产品代码。

收尾规则（t6）：①用户已批准以 FL-11 例外合并，merge `7bba0e1b`（parents `29e1346c` + `34821131`），origin/master 同步；②**FL-11 例外 ≠ FL-11 关闭**，FL-11/13/14 保持 OPEN，FL-15/16 已关闭；③代码/L3 仍 `3ffa048c`，L3 数字（901/425+20）不变，不得改写成「L3 全绿」；④无迁移、P2-6 仍 048；预览/指纹不变；⑤合并后收尾仅 docs/.dsh，不再改代码、不再合并；⑥后续若再遇 FL-11，仍按「三个结论分离」由队长/用户判定。

## P3-1 聚合库存表改名 `stock_aggregate` 与 `product_id` 键（生效，t1 规格口径，2026-12-05；**050 归本批**）

2026-12-05 P3-1 开工（分支 `codex/p3-1-stock-aggregate`，起点 `master@16c9654d`）：按 `MULTI_OWNER_SPEC` §5.3/§14.1/§14.4/§15.3 落实聚合层改名与 `product_id` 键，先把 F2 硬门禁修掉，再出 050 迁移与读模型兼容设计。**本条只登记 t1 规格口径；不写 DDL/业务代码、不应用任何库、不合并 master**，实现细节以 [P3_1_SPEC.md](P3_1_SPEC.md) 为准。

| # | 决定 | 落点 |
|---|---|---|
| P31-1 | **迁移判断与编号**：P3-1 需要 **050**（`stock` → `stock_aggregate` + `product_id` 回填 + 换键）；049 之后首号，不复用不跳号；t1 只交文档，050 由 t2 实现并在克隆库演练。**未创建/未注册 050 文件前不得写「已迁移」**。 | `P3_1_SPEC.md` §3.1；`IMPLEMENTATION_PLAN` P3-1 |
| P31-2 | **F2 先行（硬门禁）**：`scripts/sql/verify-inventory-posting.sql` 的三个窗口/`GROUP BY`/`JOIN` 全部补 `owner_code`，**语句数保持 3**（`inventory-posting.spec.ts` 断言不变）；新增多货主单测证明两货主各自 `balanced=1`、`chain_breaks=0`。F2 未通过不得开始 050。 | `P3_1_SPEC.md` §2；`AUDIT_FINDINGS` AF-P1-5-2 |
| P31-3 | **改名与双唯一键**：`stock` → `stock_aggregate`；主键 `(warehouse_code,owner_code,product_id,source_del_flag)`；`product_code` 保留为历史别名列；新增等价唯一键 `stock_aggregate_code_uq(warehouse_code,owner_code,product_code,source_del_flag)` 保证别名一致与 down 安全。索引的保留/删除以克隆库 `SHOW INDEX` 实际清单为准，不凭猜。 | `P3_1_SPEC.md` §1.1/§3.2 |
| P31-4 | **回填规则**：`product_id = master_products.id WHERE code = stock.product_code`（`code` 为 PK、全局唯一；商品 `code` 不可编辑，`code ↔ id` 稳定 1:1）；不改数量/软删/来源/粗位置；无法解析 = 0、行货主与商品货主一致 = 0 才继续；不猜、不清行，preflight 列最多 20 条拒绝。**生产/样本库回填**只在克隆演练，应用按 §14.11 备份+指纹+用户确认另立。 | `P3_1_SPEC.md` §3.4/§3.5 |
| P31-5 | **已废弃（被 P31-15 取代）**：读模型兼容 = MERGE 兼容视图（已废弃）；现有 32 文件 53 处 `stock` SQL 引用（读为主）与 13 个验收 SQL 不改，靠 `CREATE ALGORITHM=MERGE SQL SECURITY INVOKER VIEW stock`（显式列清单）承接；`TEMPTABLE` 不可用（会物化整表）；参照 006 `scan_catalog` 先例，`baseline-tables.ts` 已支持视图指纹。 | `P3_1_SPEC.md` §4.1/§4.2 |
| P31-6 | **视图生命周期与写边界**：视图不是第二事实来源，不建触发器、不复制数据；**新代码禁止 `FROM stock` 读或写视图**，写入统一 `stock_aggregate` 且同写 `product_code`/`product_id`；`product_id NOT NULL` 让漏改写入显式失败。视图由 **P3-2** 在 `StockBalance` 接管读后删除（取当时下一迁移号或并入 P3-2 迁移），P5 前必须移除。 | `P3_1_SPEC.md` §4.2/§4.4 |
| P31-7 | **写路径（8 条写语句 + 锁定读）**：`inventory/posting`、`stocktake/posting`、`discovery-posting`、`cycle-count/post`、`bucket-switch/{promote,shared,cells,runs}`、`rough-location/service`、`stocktake/{owner-guard,discovery-validation}` 改 `stock_aggregate` 并补 `product_id`；数量/负库存/幂等/审计/归属日/关账/盘点锁仓/切换守卫**逻辑不变**。纯读（含 `stocktake/{create,preview}`、`cycle-count/{create,preview}`）继续走视图。 | `P3_1_SPEC.md` §4.3/§4.4 |
| P31-8 | **down 与守卫**：`guardAggregateKeyDown` 校验 `product_id` 可解析、旧键无重复、视图定义未被改写，然后 `DROP VIEW` → 删 FK/索引/列/主键 → 改名回 `stock`；只回结构、不丢数据；已接受差异 = 索引/FK 物理名与视图消失。新 FK 先显式建 `stock_aggregate_owner_product(owner_code,product_id)` 支撑索引，保证 down 能确定删除。 | `P3_1_SPEC.md` §3.6 |
| P31-9 | **种子/夹具/测试**：`seed-test`/`seed-history` 按 `SHOW COLUMNS … product_id` 版本分支；API 测试 21 条 `INSERT INTO stock` 中跑旧 `through` 的（`master-migration` 011、`owner-p1-3` 032、`switchFixture` 047、`exportFixture` 037 等）改用 `stock-fixture.ts` 列探测 helper；7 处 E2E 夹具（最新 schema）直接补 `product_id`；从全量 schema 回退的 down 链序列各加一次 050 回退（仅用 `through<050` 建库的文件不涉及）；`owner-base.test.ts` 主键断言改 `stock_aggregate`；`p3-0e-migration` 的 `SHOW COLUMNS FROM stock` 走视图不改。 | `P3_1_SPEC.md` §5 |
| P31-10 | **范围与不做**：不改桶层 044–049、不改 `stock_journal`（045 已有 `product_id`，聚合历史行 NULL 不回填）、不改报表/工作台/库存页口径、不做 `StockBalance`（P3-2）/Web/端侧/P5-1、不迁历史单据、不写样本库/生产、不合并 master。发现必须扩大时停下报告。 | `P3_1_SPEC.md` §1/§3.7 |
| P31-11 | **已废弃（被 P31-15 取代）**：历史验证与验收：迁移前备份+`SHOW CREATE`/`SHOW INDEX` 快照+逐行包/吨/流水/桶指纹；up 后断言 `product_id` 空值/无法解析/货主不一致/旧键重复全 0、视图=基表、库存零变化、journal/bucket 不变；down/再 up 结构与指纹一致；拒绝条件演练；报告区分代码/单测/构建/克隆演练/预览/生产。 | `P3_1_SPEC.md` §6 |
| P31-12 | **t1 交付边界**：本笔只交付 `P3_1_SPEC.md` + 本台账 + `IMPLEMENTATION_PLAN` + `docs/README`；**不创建 050 文件、不注册迁移、不改产品代码/测试/夹具/Web、不写 `.dsh`**。t2 实现、t3 独立验证、t4 评审、t5 收口 L3/验收；合并/推送需用户明确批准，未合并前不得写「已合并」，也不得写成「双层库存可用」。 | `docs/P3_1_SPEC.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/README.md` |
| P31-13 | **t2 实施口径调整（2026-12-05）**：050 **不新增** stock 的 `(owner_code,product_id)` 复合外键——044 已对单据行/桶层保证商品属货主，聚合库存由这些写入派生；加 FK 会让 050 前置拒绝历史跨货主库存行，并使 G1/多货主守卫（`owner-p1-3`、`stocktake-owner-guard`）失去可构造的测试数据。050 只加 `product_id` 列/主键/等价唯一键 `stock_aggregate_code_uq`，up 前置仍拒绝无法解析商品与行货主不一致。同期落地：`requireInventoryProduct` 返回商品 id、`PostedChange.productId`、盘点/发现行/循环盘点 JOIN 取 id、写路径锁读改基表、`scripts/stock-fixture.ts` 列探测夹具、迁移链测试补 050 回退。**不改变 P31-1…12 的范围与业务口径**。 | `P3_1_SPEC.md` §3.8、050 up/down、`apps/api/src/db/aggregate-key-migration.ts`、`scripts/stock-fixture.ts` |
| P31-14 | **t2 实现与验证（2026-12-05，未合并 master）**：F2 SQL 先行（语句数 3 不变，新增 `inventory-posting-sql.test.ts`）；050 up/down + `db/aggregate-key-migration.ts` preflight/down 守卫（up 拒绝非基础表/product_id 已存在/无法解析商品/货主不一致/旧键重复；down 拒绝 product_id 空或身份不一致/回退后旧键重复/视图缺失或列被改写），新增 `stock-aggregate-migration.test.ts` 4 例；8 条写语句与锁读改 `stock_aggregate` 并同写 `product_id`；夹具统一 `scripts/stock-fixture.ts`（旧 `through<050` 库写 `stock`），13 段全量回退序列补 050；维护恢复 SQL 守卫去除 DEFINER 时兼容 `SQL SECURITY INVOKER`（隔离恢复账号无 SUPER/SET_USER_ID），`maintenance-backup` 断言改 `stock_aggregate` + `VIEW stock`。验证：L0/build exit 0；迁移链 49 文件 **938 例，933 pass / 5 B8a fail**（失败为视图 definer 与备份断言，修复后四文件重跑 **10/10 pass**）；定向写路径 **23/23**；新测试 **5/5**；L3 由 t5 执行。不改 044–049/`stock_journal`/报表口径；未应用预览/样本库、未合并 master。 | `P3_1_SPEC.md` §3.8/§5、`IMPLEMENTATION_PLAN` P3-1、050、写路径、`scripts/stock-fixture.ts`、`restore-sql.ts` |
| P31-15 | **t6 修 t4 F1：历史例外移入 `stock_legacy`（2026-12-05）**：050 up 对「`source_del_flag=1` 且 `packages=0` 且 `weight_tonnes=0` 且商品无法解析」的存量行，先复制到 `stock_legacy`（原 11 列原值 + `product_id` NULL + `legacy_reason`/`migrated_at`，不建占位商品）再从 `stock` 删除；`stock_aggregate` 只迁可解析行，`stock` 兼容视图改为 `stock_aggregate UNION ALL stock_legacy`（历史行 `product_id` 为 NULL），保留旧读与总行数。活行或非零无法解析仍 fail closed。down 先校验 legacy 行均为软删 0/0、旧键/source_id 无冲突、视图同时引用两表且列类型一致，再把 legacy 行原样插回 `stock` 并回退结构；逐行指纹精确还原。**UNION 视图只能 TEMPTABLE**（不支持 MERGE），是 P3-1 过渡期已知读性能代价，P3-2 `StockBalance` 接管读后删除视图。preview 新鲜克隆已演练 up/down/再 up（127 行/4637 包/1393.1562 吨、journal 846、bucket 0 不变）。 | `P3_1_SPEC.md` §3/§4/§6、050 up/down、`db/aggregate-key-migration.ts`、`tests/stock-aggregate-migration.test.ts` |

| P31-16 | **t5 收口（2026-12-05，未合并 master）**：代码/L3 SHA `df3f7fbb`；L0 exit 0、build exit 0；完整单测 **926/926 pass**；完整 E2E（`retries=0`）主套件 **435/436**（唯一失败为既有 FL-11 `reports-charts:56` turnover，隔离 `--repeat-each=5` **10/10 未复现**、保持 OPEN）+ 目录 **20/20**。**主套件非全绿，按纪律不宣称 L3 通过、不重跑同 SHA 全量、不用重试刷绿；L3 未通过 ≠ FL-11 关闭 ≠ 可合并**。preview 新鲜克隆 up/down/再 up：127 行/4637 包/1393.1562 吨、journal 846、bucket 0 不变，down 逐行指纹精确还原。t7 两项文档 low findings 已修（P31-5/P31-11 标已废弃、`stock_legacy` 后续处置、11 个原列口径）。未应用任何常驻库（preview/dev 仍 049）；合并/推送需用户明确批准。验收 `docs/archive/acceptance/P3_1_ACCEPTANCE.md`。 | `docs/archive/acceptance/P3_1_ACCEPTANCE.md`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`.dsh` |

| P31-17 | **P3-1 合并后收尾（t8，2026-12-05）**：已按用户批准的 **FL-11 例外**（`reports-charts:56` turnover；L3 主 435/436、隔离 repeat5 10/10 未复现）以 `--no-ff` 合并 master **merge `1041addc`**（parents `16c9654d` + `bc14a9be`），origin/master 同步；代码/L3 仍 `df3f7fbb`，L3 数字（单测 926/926、主 435/436、目录 20/20）不变，**FL-11 保持 OPEN（例外 ≠ 关闭）**。**050 已应用预览** `maozhi_preview_ee33f6c8441a55c0`：`stock`=VIEW，**127 行 = `stock_aggregate` 126 + `stock_legacy` 1（P001）**，视图 4637 包/1393.1562 吨、journal 846、bucket 0 不变；P001 软删 0/0、`product_id` NULL、无占位商品。`maozhi_dev_sample`/`maozhi_dev` 仍 049。合并后收尾 `codex/p3-1-closeout` 仅 docs/.dsh；**下一批 P3-2**（`StockBalance` 双层读 + 库存页两层；删除 `stock` 视图、`stock_legacy` 保留只读历史表）。 | `archive/acceptance/P3_1_ACCEPTANCE.md` §7、`IMPLEMENTATION_PLAN` P3-1、`E2E_FLAKE_LEDGER` R26、`.dsh` |

规则：①本条只登记 P3-1 规格与迁移设计，业务口径以 `MULTI_OWNER_SPEC` §5.3/§14 为准，本文件不重复定义；②D2「聚合层不区分批次/等级」继续生效，本批只改聚合表名与键，不把批次/等级带进聚合键；③F2 是硬门禁，未修不得开 050；④视图是过渡读兼容层，不是第二事实来源，P3-2 必须移除并登记；⑤不改 044–049/`stock_journal`/报表口径，扩范围先停下报告；⑥不写样本库/预览库/生产，应用另立批准；⑦t4/t5 只增不删地补验证数字与合并信息。

## PDA 整趟离线与每月货主对账单（生效，2026-12-05）

- 用户确认 PDA 在仓内通常整趟无网。取单、拉取库存及所需资料、提交或补传作业结果时使用网络。已取单的扫码、选件重及本机保存均须可离线完成。Web 确认实发后记账。此项细化既有设备端决定。[端侧作业规格](DEVICE_ENDPOINT_SPEC.md)
- 用户确认每个月为每个货主生成一份对账单，按用户自己的正式格式交付，生成方式为积木报表。D10 的后续报表目标据此明确，接入与正式样张核验待实施。[多货主规格](MULTI_OWNER_SPEC.md) · [积木报表规格](PRINT_SPEC.md)

## 现场接班与跨月提货对账（生效，2026-12-05）

微信发货入口层级（2026-12-05 用户明确）：首先展示跨货主的待发货单列表，以货主和发货车号识别单据。点开一张单后，按 Web 计划展示本单产品明细。扫码或选件重从对应产品行进入。配色与控件仍为意向。见[端侧作业规格 §4](DEVICE_ENDPOINT_SPEC.md)。

2026-12-05 补充。同一货主、仓库、车号、产品可对应不同收货方。用户在 Web 按收货方分别建计划，例如中新在龙山库的同车两单。用户确认装车时已分清每包给谁，现场按收货方分别记。端侧查同车列出各单和收货方，向另一家装货时主动切到该家计划，Web 按原计划分别确认实发。[设备规格 §4](DEVICE_ENDPOINT_SPEC.md)

2026-12-05 用户确认微信切单顺序（生效）。切到另一张计划后先看该单产品，再点对应行的「扫码记录」。单行计划与多行计划均按此顺序。[设备规格 §4](DEVICE_ENDPOINT_SPEC.md)

2026-12-05 用户确认微信选件重顺序（生效）。进入计划产品行后，先按标签找到批号和等级，再在该批的具体件重旁点「＋」记一包。同重跨批分别记录，汇入本行小计。[设备规格 §4.1](DEVICE_ENDPOINT_SPEC.md)

2026-12-05 用户确认微信选件重的两种记数方式（生效）。现场以逐包核标签、核好一包点一次「＋」为主，也保留直接填写同批同等级同件重包数的入口。[设备规格 §4.1](DEVICE_ENDPOINT_SPEC.md)

2026-12-05 用户确认「本趟未装」为现场可选的逐行标记（生效）。已知本趟没有装的产品可明确标记，其余无人登记的行保持「尚无装车记录」。两类行分别展示，均允许其余已装行回传。本趟标记的作用范围是当前趟次与计划行，原单余量由 Web 经办人处理。[设备规格 §5.1](DEVICE_ENDPOINT_SPEC.md)

2026-12-05 用户确认装车中途收到新增规格时，两种作业顺序都需支持（生效，待实现）。有网时可由 Web 经办人先改计划，仓管员取到新行再登记。PDA 无网时也可先按新通知装货、现场记录实物，联网后补传，待 Web 有正式计划行再核对归入。库存以 Web 确认实发为准。[设备规格 §5.1](DEVICE_ENDPOINT_SPEC.md) · [原单变更方案](IMPLEMENTATION_PLAN.md)

2026-12-05 原单变更方案（生效，待实现）。同一张通知由 Web 经办人点「变更计划」，在原单一次完成取消余量、新增规格及原行加减量。手持端取到变更后在原趟继续作业。被取消且已有装车记录的行保留记录，现场核对实际装卸后由 Web 确认。[设备规格 §5.1](DEVICE_ENDPOINT_SPEC.md)

2026-12-05 补充离线换规格的验码设计（待实现）。旧单 003 临时改发 006 时，原行仍按 003 校验。现场按变更通知显式指定 006 后，按本机货主目录逐包核验，匹配的包暂记在本趟 006 下。未知包保留原码待核对，正式归行由 Web 对照新版计划办理。[设备规格 §5.1](DEVICE_ENDPOINT_SPEC.md)

- 一趟通常一人负责，偶尔换人接班；手持端需覆盖原趟交接。页面稿为评审草案。[设备规格](DEVICE_ENDPOINT_SPEC.md)
- 11 月通知 100 包、当月实发已确认 96 包、剩余 4 包明确 12 月提时，11 月按 96 包对账，4 包留在原通知，下月按实际发货入账。正式月单按货主使用用户的积木报表格式。内部硬关账是否允许仍有待提通知另议。[打印规格](PRINT_SPEC.md) · [Web 审查](WEB_OPERATIONS_DESIGN_REVIEW.md)

2026-12-05 装车差额处置（生效，待实现验收）。计划 4 包、3 吨，实际已装 10 包、2.8 吨时，分别显示多 6 包、少 0.2 吨。是否按当前实装收单或再加装一包，由经办人按业务决定。Web 按最后确认的实发记账。[出库事实 §3](OUTBOUND_FACT_SPEC.md)

2026-12-05 空车换车（生效，待实现验收）。来车不合适、一包未装离场，原通知保留全部待发量。上游重新安排车辆并给出新车号后，Web 在原单登记换车，保留原车号和变更记录，新车沿原单装货。旧车此次没有实发和库存流水。[设备规格 §5.1](DEVICE_ENDPOINT_SPEC.md)

2026-12-05 中新发货通知行合同号（已确认，生效）。合同号来自中新原始发货单，由仓库逐行照抄，允许留空。空合同号的行可正常建计划、登记装车和确认实发。同品多行按选定的原计划行归集。[出库事实 §4.1](OUTBOUND_FACT_SPEC.md) · [方案审定稿](MULTI_OWNER_WORKFLOW_PROPOSAL.md)

2026-12-05 仓库审定逐行收尾、整车待补重量和已发月单更正（生效，待实施验收）。① 上游明确取消某行尾数，开单仓管员可在 Web 直接结束该行待发并填原因，留操作人、时间和取消量；无需管理员审批，其他行照常提货，不改实发和流水。此前「管理员代为逐行收尾」建议已废弃，由本决定取代；既有整单短关权限另按双角色规格。② 某款已装但实重完全未知，整趟保留各行已记明细，补齐后一次确认。③ 月单原版留存可重印，默认按受影响趟次出上月更正版，列原因与差额；货主要求本月列调整时只计一次。正式样张和设备实测依既定批次办理。[交接稿](MULTI_OWNER_WORKFLOW_PROPOSAL.md) · [角色权限](MULTI_USER_SPEC.md) · [出库事实](OUTBOUND_FACT_SPEC.md) · [打印规格](PRINT_SPEC.md)

2026-12-05 微信跨仓看单、按行登记与逐包撤回（设计口径生效，正式端待实现验收）。微信待发货默认显示全部仓库，可选单仓。每行均提供扫码、手输完整条码和选件重，中新与加成都可使用。扫码和手输按同一货主目录核验同一码，选件重按本仓本货主本商品的件重资料。三种入口均可查看本行记录并撤回指定包；同重多包按原批号、等级和件重减一，保留操作痕迹。撤回更新有效装车量；已经确认的实发由 Web 更正。PDA 离线撤回与恢复联网后的回传沿用原单、原行和去重规则。[设备规格](DEVICE_ENDPOINT_SPEC.md) · [逐页设计](HANDHELD_PAGE_REVIEW.md) · [微信交互预览](WECHAT_DISPATCH_PREVIEW.html)

2026-12-05 本行记录与本趟回传入口（设计口径生效，正式端待实施验收）。微信扫码操作下方优先显示当前原计划行最近的有效包码和件重。「本行记录」只看本单本趟所选行，可核对或撤回，返回原作业页。整趟回传仅在发货详情进入的本单本趟汇总办理；同车不同收货方仍分单回传。[设备规格](DEVICE_ENDPOINT_SPEC.md) · [逐页设计](HANDHELD_PAGE_REVIEW.md)

2026-12-05 微信发货详情短屏与计划包吨（设计口径生效，正式端待实施验收）。完整收货方单头随产品滚动，滑出后保留一行收货方与车号，底部保留本趟复核。所有现场计划量统一先包后吨，原通知数与开单时库存均重换算的「约」数各自标清；缺少可用均重时保留待估状态。已记与实发独立累计。[设备规格](DEVICE_ENDPOINT_SPEC.md) · [出库事实](OUTBOUND_FACT_SPEC.md)

2026-12-05 微信发货模块交互深化（设计评审稿，正式端待实施验收）。同车分单标识和多条件搜单、长单展开原行、件重按批号等级及重量搜索、本行撤回、整趟复核与版本回执形成一条操作路径。上次已回传且未修改时查看原回执；修改后重新复核并回传，保留先前回执。Web 确认实发与库存的规则继续生效。[设备规格](DEVICE_ENDPOINT_SPEC.md) · [微信交付与验收](HANDHELD_PAGE_REVIEW.md#微信发货交付与验收)

2026-12-05 微信本单产品排序、视觉层次及货主简称（设计评审，正式端和货主字段待实施）。列表可切显示顺序，原单原行归属保留。收货方降低字重，产品、规格、计划与本行已记作为详情重点。建议货主档案新增可选简称，作业端简称优先、缺失回退全称，正式名称快照保留。[设备规格](DEVICE_ENDPOINT_SPEC.md) · [微信设计与主数据建议](HANDHELD_PAGE_REVIEW.md#微信发货交付与验收)

2026-12-05 微信发货首页精简（设计稿）。底部「发货」标识当前模块，导航栏下直接显示搜索框；列表以「发货计划」为标题，涵盖各作业状态。[设备规格](DEVICE_ENDPOINT_SPEC.md)

## P3-2 完整 StockBalance 双层读模型与删除 `stock` 兼容视图（生效，t1 规格口径，2026-12-05；**051 归本批**）

2026-12-05 P3-2 开工（分支 `codex/p3-2-stock-balance`，起点 `master@037a3ddd`）：P3-1 已合并 master `1041addc` 并收尾 `037a3ddd`，050 已应用预览（`stock` 视图 127 行 = `stock_aggregate` 126 + `stock_legacy` 1/P001）。本批按 `MULTI_OWNER_SPEC` §5.5/§5.6/§5.8、`P3_3B_SPEC` §4.4 与 P31-6/P31-15 完成只读 `StockBalance` 并删除过渡视图。**本条只登记 t1 规格口径；不创建 051、不改代码/测试/夹具/Web、不应用任何库、不合并 master**，实现细节以 [P3_2_SPEC.md](P3_2_SPEC.md) 为准。

| # | 决定 | 落点 |
|---|---|---|
| P32-1 | **迁移判断与编号**：P3-2 需要 **051**（`DROP VIEW stock`；不改表、不搬数据）；050 之后首号，不复用不跳号；t1 只交文档，051 由 t2 创建/注册并在克隆库演练。**未创建/未注册 051 前不得写「视图已删除」**。 | `P3_2_SPEC.md` §2；`IMPLEMENTATION_PLAN` P3-2 |
| P32-2 | **先切读、后删视图**：t2 必须先让全部运行时读改用 `stock_aggregate`/解析表名并跑通定向与受影响 E2E，再创建/应用 051；051 up 用不带 `IF EXISTS` 的 `DROP VIEW stock`，视图缺失/被改写/结构不完整一律 fail closed。051 后运行时、测试、验收 SQL 不得再依赖 `stock` 视图。 | `P3_2_SPEC.md` §2.2/§2.3；P31-6 |
| P32-3 | **表名解析 helper**：`db/schema-support.ts` 新增 `stockAggregateReady`/`stockReadTable`，按 `information_schema.TABLES` 返回 `stock_aggregate`（新库）或 `stock`（未应用 050 的旧库）；只返回白名单字面量、正结果按 `readCacheClock` 缓存、负结果复查。运行时读一律使用；`FROM stock` 只允许留在迁移历史 SQL、050/049/032 迁移守卫、`through<050` 测试分支与 `stock_legacy` 自身。 | `P3_2_SPEC.md` §3.2；`db/schema-support.ts` |
| P32-4 | **完整只读 StockBalance**：补齐 `getAggregate`/`aggregateRows`/`getBuckets`/`bucketBalances`/`cellBalances(db,filter,at)`/`totalPackages`/`totalTonnes`/`available(db,key,layer,bucketKey?)`；`pendingByLayer` 键改为仓库+货主+商品并补 `o.owner_code`；`layerDelta` 补 alias 列变体供看板复用。**本批只交付读侧**；`applyInbound/applyOutbound/applyAdjust/applyStocktake/reverse` 仍留各写入模块，不搬事务/错误码；不建 reservation、`available` 只读提示。 | `P3_2_SPEC.md` §3；`features/stock/balance.ts`；P3B2B2-17 F5 |
| P32-5 | **消费方接入**：库存页/导出、报表锚点与看板 CTE、截止库存/040 快照、盘点快照/差异/守卫、循环盘点、旧 `/stock` 出库可用量、出库选桶候选、主数据停用/货主候选、单据证据、负库存告警、粗位置、备份基线全部改走解析表名/`StockBalance`；写入事务内的锁定读/校验 SQL 可留在写入模块但只换表名。响应字段/排序/单位/错误码不变；不新增公开路由。 | `P3_2_SPEC.md` §4；`P3_3B_SPEC` §4.4 |
| P32-6 | **051 down 与回退**：down 守卫要求 `stock` 名称不存在、aggregate/legacy 结构完整、legacy 仍全部软删 0/0，然后精确重建 050 视图（显式列清单、`SQL SECURITY INVOKER`、`ALGORITHM=UNDEFINED`）；down 顺序必须是 051（重建视图）→ 050（`guardAggregateKeyDown` 校验后 DROP VIEW 并还原）。全量 down 链各加 051 一步；050 专属测试隔离到 through 050。 | `P3_2_SPEC.md` §2.4/§2.5 |
| P32-7 | **`stock_legacy` 只读归档**：051 后不进入任何日常读/合计/可用量/报表/盘点/导出；不并入 aggregate、不删除、不建触发器；备份/恢复仍包含该物理表，库存 inventory 指纹只来自 `stock_aggregate`（预览 126 行/4637 包/1393.1562 吨）。归档/冷存另行立项并按会计留存与用户确认。 | `P3_2_SPEC.md` §5；P31-15/§4.2 |
| P32-8 | **测试/夹具/验收 SQL**：新增 `stock-view-drop-migration.test.ts` 与 `stock-balance.test.ts`；最新 schema 的 API 测试/脚本/E2E 读 SQL 改 `stock_aggregate`，`through<050` 保留 `stock`；`scripts/stock-fixture.ts` 与 `scripts/e2e-source-fixtures.ts` 先解析表名再探测列；13 个 `verify-*.sql` 改 aggregate 且语句数/列断言不变；读 SQL 条数断言只随有意统一更新并说明；不得删断言或放宽阈值。 | `P3_2_SPEC.md` §6 |
| P32-9 | **不变量与证据边界**：051 前后 `stock_aggregate`/`stock_legacy`/`stock_journal`/`stock_buckets` 行数与逐行指纹不变；对 `source_del_flag=0` 的聚合和实桶，库存页/报表/盘点/可用量结果逐字段不回归；一层只算一次、影子不计、桶行聚合 delta=0；旧库不 500。代码完成/单测/构建/克隆演练/预览应用/生产验收分别报告，不得互相替代。 | `P3_2_SPEC.md` §1/§7 |
| P32-10 | **t1 交付边界**：本笔只交付 `P3_2_SPEC.md` + 本台账 + `IMPLEMENTATION_PLAN` + `docs/README`；**不创建 051、不注册迁移、不改产品代码/测试/夹具/Web、不应用预览/样本库、不写 `.dsh`、不合并 master**。t2 实现、t3 独立验证、t4 评审、t5 收口 L3/验收。 | `docs/P3_2_SPEC.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/README.md` |
| P32-11 | **明确不做**：不搬写服务、不做预占/锁定、不做分层周转/分层列与报表按货主/层完整重构（P5-1）、不做库存页新增路由/新列/分层筛选（P5-1）、不改契约字段/Web/端侧、不迁历史单据/期初、不做 P2-6/P5-1、不应用 `maozhi_dev_sample`/生产。发现必须扩大时停下报告。 | `P3_2_SPEC.md` §1/§4 |
| P32-12 | **开工基线**：`master@037a3ddd`；050 applied（preview `maozhi_preview_ee33f6c8441a55c0`：`stock`=VIEW 127 = aggregate 126 + legacy 1/P001，4637 包/1393.1562 吨、journal 846、bucket 0）；`stock_journal`/桶层 044–049 不回改；P3-2 不改 P3-1 的 `product_code`/`product_id` 双身份与等价唯一键。合并/推送需用户明确批准。 | `P3_2_SPEC.md` §1；P31-17 |
| P32-13 | **t2 实现与 t4→t6 修复（2026-12-05，未合并 master）**：t2 `51a372cb` 实现 051、`stockReadTable`、完整只读 `StockBalance`、消费方切换、测试/夹具/脚本/E2E；t3 Web 30 spec 99/99、P3-1 vs P3-2 API 快照 0 差异；t4 发现 18 个稳定红灯+2 low；t6 `32bc152a` 修复 catalog-fixture（`physicalStockTable` 保留逻辑键）、inbound-per-line、verify-inventory-posting（按物理表分流）、analysis-cache（schema 探测预热/缓存）、inventorySnapshot、stock-balance 6 用例、verify-catalog-migration、t3/.dsh 表述；t7 复审 **pass**（无 findings）。**代码/L3 SHA `32bc152a`；期间 P5 docs 提交不属于 P3-2 产品代码。** | `archive/acceptance/P3_2_ACCEPTANCE.md` §1/§4；`P3_2_SPEC.md`；`.dsh/features/inventory.md` |
| P32-14 | **t5 收口与 L3（2026-12-05，未合并 master）**：`32bc152a` 一次常规 L3——完整单测 **936/936 pass**（exit 0，3,106,853 ms）；完整 E2E **主 436/436 + 目录 20/20**，均 0 failed/0 flaky，2/2 exit 0；未重跑同 SHA、未用 retries 刷绿。`check:preflight`/`build` exit 0。**未应用预览（仍 050，051 应用另立批准）、未合并 master；合并/推送需用户明确批准**。L3 通过、flaky 状态、可合并性三结论分离；本批不把 L3 绿写成生产可用。 | `archive/acceptance/P3_2_ACCEPTANCE.md` §3/§6；`E2E_FLAKE_LEDGER`（本轮 flaky 0，无新增 FL） |
| P32-15 | **合并与合并后收尾（2026-12-05）**：按用户批准以 `--no-ff` 合并 master **`1704078a`**（parents `037a3ddd` + `ce1460c1`；origin/master 同步）；代码/L3 仍 `32bc152a`，L3 数字（936/436+20）不变。**051 已应用预览** `maozhi_preview_ee33f6c8441a55c0`：`stock` 视图删除；`stock_aggregate` 126 行/4637 包/1393.1562 吨、`stock_legacy` 1 行 P001、`stock_journal` 846、`stock_buckets` 0。合并后收尾分支 `codex/p3-2-closeout` 仅 docs/.dsh，不改产品代码、不再合并；**P3 阶段完成，下一批 P5-0**。合并 ≠ 生产验收；FL-11 仍 OPEN（L3 绿不关闭既有 FL）。 | `archive/acceptance/P3_2_ACCEPTANCE.md` §1/§6；`IMPLEMENTATION_PLAN` P3-2；`PRODUCT_MASTER` |

规则：①本条只登记 P3-2 规格与 051 设计，业务口径以 `MULTI_OWNER_SPEC` §5.5/§5.6/§5.8 与 `P3_3B_SPEC` §4 为准，本文件不重复定义；②D2「聚合层不区分批次/等级」继续生效；③视图是过渡读兼容层，P3-2 必须删除并登记；④写服务仍留各写入模块，不得把「只读 StockBalance」写成「写服务已统一」；⑤不改 044–049/`stock_journal`/桶层语义，扩范围先停下报告；⑥不写样本库/预览库/生产，应用另立批准；⑦t2/t5 只增不删地补验证数字与合并信息。

## P5-0 实账一致性：四态实发、归行与服务端拒绝（生效，2026-12-05；**052 归本批**）

2026-12-05 P5-0 开工（分支 `codex/p5-0-ledger-consistency`，起点 `master@23b9b61a`）。t1 交付 [P5_0_SPEC.md](P5_0_SPEC.md) 的定稿补充与 [P5_0_DESIGN.md](./archive/design/P5_0_DESIGN.md)；t2 实现 052 与确认链路四态。以下只登记已确认口径，实现细节以 `./archive/design/P5_0_DESIGN.md` 为准。

| # | 决定 | 落点 |
|---|---|---|
| P50-1 | **四态实发**：`shipped/not_shipped/weight_pending/unrecorded`；空白保持 null、服务端不补 0；只有 shipped 写库存/流水/发货数量，not_shipped 保留本趟 0/0 与原因，weight_pending/unrecorded 整车确认 422 零写入。 | `P5_0_SPEC` §2/§3；`packages/contracts/src/outbound-actual.ts` |
| P50-2 | **旧请求兼容**：省略 `lineDisposition` 时，两个显式数字（含 0）=shipped；任一空白/缺行=unrecorded；新 UI 必须显式传状态。 | `P5_0_SPEC` §3.1 定稿补充；`resolveActualLines` |
| P50-3 | **052 发货行状态**：`outbound_shipment_lines` 增 `line_disposition('shipped'|'not_shipped')`、`not_shipped_reason` 与三条 CHECK；历史行默认 shipped；down 有未装证据拒绝。 | `052_p50_ledger_disposition.{up,down}.sql` |
| P50-4 | **052 盘盈货主**：`stocktake_discovery_lines` 增 `owner_code`（商品货主回填、NOT NULL、FK），update 触发器把 owner 列为不可改写；盘盈创建落实际货主，过账不再回退默认货主（读/过账完整切换由 t3 完成）。 | `052_*.sql`、`db/p50-migration.ts` |
| P50-5 | **确认写路径**：跳过 not_shipped 与 0 变化，不写零流水、不建零库存行；循环盘点 cell 暂停只看 shipped 行，B 行未装不挡 A 行。 | `features/outbound/{actuals,shipments,bucket-actuals}.ts`、`features/shipments/create.ts` |
| P50-6 | **错误码**：`ACTUAL_QUANTITY_INCOMPLETE`（单边空白）、`ACTUAL_QUANTITY_INVALID`（未装带正值/原因/桶）、`TRIP_NOT_READY`（待补/未录/缺行）、`LINE_NOT_IN_PLAN`（未进计划）；保留 `ACTUAL_LINES_INVALID/ACTUAL_EMPTY/OVERAGE_REASON_REQUIRED`。 | `features/outbound/actuals.ts`、`P5_0_SPEC` §3 |
| P50-7 | **证据兼容**：发货证据与更正忽略零变化流水/零 0 行；`not_shipped` 不可作为更正目标；发货读模型返回 `lineDisposition/notShippedReason`。 | `features/corrections/{shipment-basis,effective,shipment-evidence}.ts`、`features/shipments/read.ts` |
| P50-8 | **旧库回退**：未应用 052 时 shipped 照旧、not_shipped 409 `SCHEMA_NOT_MIGRATED`；盘盈读写回退商品货主；不要求旧库先迁移才能日常发货。 | `db/schema-support.ts`、`features/stocktake/discovery-command.ts` |
| P50-9 | **保留到 P5-1**：006 持久化「待对应计划行」、正式计划加行、归行后确认；服务端跨会话「整趟待补重量」草稿；趟次/行余量/取消行。P5-0 只拒绝、`LINE_NOT_IN_PLAN`、零写入，A5.5/A5.7 不计 P5-0 通过。 | `P5_0_SPEC` §5 定稿补充；`P5_0_DESIGN` §7/§9 |
| P50-10 | **保留边界**：P5-0 不改库存键/桶键/`stock_journal`/报表与 `StockBalance` 口径；PDA/小程序页面冻结；P5-0-D1 单列 OPEN；仓储/生产库不写、不合并 master（需用户明确批准）。 | `P5_0_DESIGN` §7；`AGENTS.md` 红线 |

规则：①本批不迁移历史单据、不承接未完成单据；②扫码/作业清单仍只形成作业结果，Web 确认是唯一扣减点；③not_shipped 不是 0 发货，已确认后不能改回；④052 的 down 有业务证据就必须拒绝，不得以清 NULL 掩盖；⑤t2 只登记实现口径，t3 的归行/盘盈读模型与 t4 Web、t5 评审、t6 L3 另记；⑥合并/推送需用户明确批准。

2026-12-05 t3 实现补充（生效，2026-12-05）：①扫码记录/批量可带 `lineId`，服务端按原计划行校验商品与货主；错商品/错行 `LINE_PRODUCT_MISMATCH`、未进计划 `LINE_NOT_IN_PLAN`、跨货主 `OWNER_MISMATCH`、同包跨行/跨作业次 `PACKAGE_ALREADY_COUNTED`（替换作业清单原 `DUPLICATE_BARCODE` 跨行场景），同 `clientKey`/`scanFactId` 重放仍幂等；②盘盈发现行读模型返回实际货主，过账按 `owner_code` 写库存行，不回退默认货主；③工作台“待发货”=`quickStatus=pending`（open/partially/frozen 且非历史来源）、入库待确认链接带 `history=live`、超时组 `stale=true`，列表 total 与工作台分项计数同口径；④P50-A6 行包/吨合计不变、仅逐桶分布变化的更正不再判 `CORRECTION_NO_CHANGE`：不写零差额 `document_correction_lines`（DB `correction_line_nonzero`），只写 046 桶证据并由读模型合成只读明细；⑤P50-A5.5/A5.7 仍归 P5-1，P5-0 不持久化 006 待归行。见 `./archive/design/P5_0_DESIGN.md` §6/§7、`P5_0_SPEC.md` §3/§5。

2026-12-05 t6 收口与合并（P5-0）：最终代码 `8e5903c5`（t7 R1/R2/R4），L3 在测试修复 SHA `72dd0233` 一次常规运行：完整单测 **950/950 pass**；完整 E2E **主 441 passed + 1 failed（FL-13 既有 OPEN，日期面板点击时序）**、**目录 20/20**，主/目录分别记录，总 exit 1。按 L3 纪律**未宣称 L3 通过、未重跑同 SHA 全量、未用 retries 刷绿**；FL-13 隔离 repeat5 4/5 复现 1 次，保持 OPEN；未新增 FL。L0 `check:preflight`/`build` exit 0。A5.5/A5.7 归 P5-1，PDA/小程序冻结，P5-0-D1 OPEN；表头计划/已发/待补列 100px 下裁约 7px 记 P5-0 低风险并转 P8-1。**用户已批准按 FL-13 例外合并 master `c76e15f0`**（parents `23b9b61a` + `5452f68b`）并 push；**052 已应用预览**，指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0；**例外 ≠ FL-13 关闭（仍 OPEN）**，未写生产/样本库；下一批 **P5-1**。验收见 `docs/archive/acceptance/P5_0_ACCEPTANCE.md`。

2026-12-06 t6 收口（P5-1，验收通过，未合并）：产品代码 `8d720c17`，L3 测试 SHA `bf8f9d1`。完整单测 **978/978 pass**（R1 唯一失败为旧 `scan.test` 跨单期望，`3933fbc` 测试修复）；完整 E2E **主 449/449 + 目录 20/20、failed=0、flaky=0、exit 0**（R2 测试夹具/旧首屏与 R3 日期控件问题均以测试提交 `68c5bc3`/`bf8f9d1` 修复，R4 通过）。`check:preflight`/`build` exit 0，`openapi` 无 diff；053 未应用预览/样本库，PDA/小程序冻结，**未合并 master、未 push**。验收与低风险残留见 `docs/archive/acceptance/P5_1_ACCEPTANCE.md`，L3 轮次见 `docs/E2E_FLAKE_LEDGER.md`。下一批 P5-2（跨月余量与货主对账）。
2026-12-06 t6 合并与预览应用（P5-1）：按用户批准以 `--no-ff` 合并 master **`335a2178`**（parents `1db3ffb2` + `72edf44`，merge: P5-1 trips, plan changes and line remainder）并 push，origin/master 同步。产品代码 `8d720c17`，L3 测试 `bf8f9d1`；完整单测 978/978，E2E 主 449/449 + 目录 20/20、flaky 0，preflight/build exit 0、OpenAPI 无 diff。**053 已应用预览** `maozhi_preview_ee33f6c8441a55c0`：7 张 P5-1 表、trips=8；库存指纹 126 行/4637 包/1393.1562 吨、legacy 1、journal 846、bucket 0 未变。PDA/小程序冻结，生产/实体设备未验收。低风险残留见 `docs/archive/acceptance/P5_1_ACCEPTANCE.md`；下一批 **P5-2**。

2026-12-07 P5-3 FL-09 例外与合并（生效）：用户明确批准 P5-3 以既有 FL-09 环境/性能阈值项例外合并。L3 R3 @ `d6a8ee57` 单测 **1004/1004**、E2E 主 **461/463**（仅 FL-09 两条长任务 51/55 ms，flaky=0）、目录 **20/20**、L3 仍判未通过；FL-09 隔离 repeat5 **10/10** 未复现，保持 **OPEN**，例外 ≠ 关闭。合并 master **`912ccc5d`**（`--no-ff`，parents `92f25212` + `dd1ad146`）并 push；055/056 未应用预览；下一批 P6。
2026-12-07 P5-3 FL-09 用户验收容差（生效）：用户确认 51/55 ms 超 50 ms 阈值 1–5 ms、实际无影响，P5-3 验收计为通过；原始 L3 主套件 461/463 保留，不改写、不修改测试、不重跑全量。FL-09 通用性能项保持 OPEN，本容差只适用于 P5-3，不自动延伸其他批次；055/056 未应用预览。
2026-12-07 055/056 预览应用（用户确认“可以用用吧”）：已应用到本地预览 `maozhi_preview_ee33f6c8441a55c0`，schema_migrations 56 条、末条 056；P5-3 五表存在；预览以 P5-3 产品树 `dd1ad146` 重建，health/statements/dashboard/capability/catalog 接口 200；owner 能力版本与 owner 目录 heads 均为 0（默认/空），未写业务数据；库存指纹 126/4637/1393.1562、journal 846、bucket 0 不变。生产/实体设备未验收。

2026-12-08 P6-1 FL-05/FL-19 例外与合并（生效）：用户明确批准按既有 FL-05 复发 + 新增 FL-19 环境/测试时序 flaky 例外接受 L3 R3，并批准合并。原始单测 1010/1010、E2E 主 472/474（2 failed，flaky 0）、目录 20/20；L3 仍记未通过。合并 master **`86846e87`**（--no-ff，parents 0f24d78f+c8c1a109）并 push；FL-05/FL-19 保持 OPEN，例外≠关闭；3 次 L3 用尽，不再自动第 4 次。055/056 已应用预览，P6-1 未重建预览。
2026-12-08 P6-2 异常包台账 requirements 门禁：T1 只读核对 master `f7838307`（P6-1 已合并）后，登记 `/exceptions` 台账重做口径：tabs 全部/已登记/已作废（URL，不做计数）、日期/仓库/原因三快捷 + 高级（货主/商品关键词）、生效 chips、有效包数汇总、7 列 + 次行 + 行展开、admin「更多→作废」抽屉、登记抽屉（原因不预选/other 必填/日期禁未来）；历史商品名/规格采用 `productNameSnapshot`/`productModelSnapshot`，**新增迁移 057 `product_model_snapshot`**；`productKeyword` 匹配快照名/编码/规格并转义 LIKE；作废审计 before 完整原行；**保持 34 path/12 hideInMenu/20 侧栏/5 报表**。详见 `P3_0E_SPEC` §15、`CYCLE_COUNT_EXCEPTION_REDESIGN` §10、`DECISION_LOG` P62-1…14。**只改文档，未写产品代码/测试/迁移，未合并/push；实现未开始。**

2026-12-08 P6-2 异常包台账实现、L3 与收口（生效）：T2 `923cf0b2` 落 **057**（up 加 `product_model_snapshot` + 按 `master_products.model` 回填、down 只删列、`p62Ready` 旧库 409）+ 行契约改 `productNameSnapshot`/`productModelSnapshot`（列表不再 JOIN 当前商品名/规格）+ `productKeyword` 转义 `\`/`%`/`_` 且显式 `ESCAPE '\\'` + 作废审计 before 完整原行/after 含原因/人/时间 + 审计注册字段中文投影；tabs 计数按 P62-10 不做。T3 `90cb3710` 重做 `/exceptions`（tabs 写 URL、日期/仓库/原因快捷 + 高级/chips、有效包数汇总、7 列 + 次行 + 行展开、admin 更多→作废抽屉、登记抽屉 720 两列/原因不预选/other 必填/日期禁未来、空/错/加载），E2E 重命名 `exceptions-ledger.spec.ts` 并同步 `impact-map`。T4 L2 独立验证、T5 后端/契约/迁移评审、T6 Web/UX/IA 评审均 pass（T6 3 条 low 非阻断：默认月 chip 关闭无可见效果、重置连带清 status、docs spec 名滞后）。最终稳定 SHA **`90cb3710`**（工作区干净）；**L3 一次常规运行通过**：完整单测 **1011/1011 pass（exit 0，58.3 分钟）**、完整 E2E **主套件 474/474 + 目录套件 20/20（failed 0、flaky 0、2/2 exit 0，59.6/6.2 分钟）**，`retries=0`、同 SHA 未重跑。**057 未应用本地预览/样本库/生产**（预览仍 P6-1 树 `c8c1a109`、schema 56/末条 056、`exception_packages` 0 行且无规格快照列；指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变），**预览应用 057 需用户单独批准**。**未合并、未 push**；合并与推送须用户明确批准。详见 `P6_2_ACCEPTANCE.md`、`E2E_FLAKE_LEDGER` R36、`.local/p6-2-test-ledger.md` §7。

2026-12-08 P6-2 合并与 057 预览（生效）：L3 @90cb3710 单测 1011/1011、E2E 主 474/474、目录 20/20，failed=0/flaky=0；合并 master **`cbc52248`**（--no-ff，parents f7838307+8678b275）并 push。用户批准后 057 已应用本地预览：schema 57/末条 057，product_model_snapshot varchar(200) NULL，exception_packages 0 行；预览 head 8678b275，/exceptions 200，API 200 空列表；库存指纹 126/4637/1393.1562、journal 846、bucket 0 不变。下一批 P6-3。

2026-12-08 P6-3 循环盘点列表/日程 requirements 门禁：T1 只读核对 master `6ade3a90`（P6-2 已合并、057 已应用预览）后，登记 `/cycle-counts` 重做口径：日程用 `/cycle-counts/due` **全部 items** 列全部启用仓库三态（已到期/未到期/未安排），不是一仓一 Alert、不只 overdue、不进工作台待办；列表 8 列（单号/仓库/范围/盘点日期/实盘进度含锁定格/差异/状态/操作），层/周期放范围第二行，创建人/时间默认隐藏；状态 tabs 全部/进行中/已完成/已作废写 URL；快捷仓库/层/周期 + 高级日期/单号 + chips/清空；作废只在进行中「更多 ▾」，不做行内红字；新建抽屉 720px 四段分组、三种范围、两层、日期禁未来、冲突显示仓库名称不显示编码、草稿/提交锁/失败保留；**保持 34 path/12 hideInMenu/20 侧栏/5 报表**，不改 API/契约/迁移/库存锁语义/权限，P6-4 详情/读数不做。详见 `P3_0E_SPEC` §16、`CYCLE_COUNT_EXCEPTION_REDESIGN` §11、`DECISION_LOG` P63-1…12。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-08 P6-3 循环盘点列表/日程实现、L2 与评审（生效）：T2 `379d61ec` 重做 `/cycle-counts`——日程 `/cycle-counts/due` 全部 items 列全部启用仓库三态（已到期/未到期/未安排、空值 `—`、6 列、行内新建预填、卡片内滚动/表头固定、无逐仓 Alert）；列表 8 列（范围第二行层/周期、进度含锁定格、差异两行）、创建人/时间默认隐藏；tabs 写 URL（全部无 `status`、不做计数、切 tab 保留筛选/pageSize）；仓库/层/周期三快捷 + 高级日期/单号 + chips/清空/非法回退；进行中「更多→作废」480–520 抽屉二次确认、无行内红字；720px 四段新建抽屉（冲突显示仓库名称不显示编码并禁用提交、日期禁未来、409 兜底）；日程/列表独立空错加载。同步旧 `cycle-count.spec.ts`，新增 `cycle-counts-schedule.spec.ts` 并登记 `impact-map`；无 API/契约/迁移/详情/权限改动。T3 独立验证 L2 pass（定向 E2E 5/5、路由计数 34/12/20/5、定向 API 5/5、独立探针 1440 1136/1136 与 1280 1002/976、8 表头）；T4 Web/UX/IA 评审 pass（reviewed `379d61ec`；3 条 low 非阻断：R1 1280 26px 表内余量与 §16.3 列宽算术冲突属规格层、R2 `ellipsis` 无 antd Tooltip、R3 旧库 409 文案「049」实为 P3-0e）。**未合并/未 push。**

2026-12-08 P6-3 集成收口与 L3 R1（生效；未通过）：最终稳定 SHA **`379d61ec`**（T1 docs `6aa62970` + T2 `379d61ec`；L3 前工作区干净）。**L3 一次常规运行未通过**：完整 `npm run test` **1011/1011 pass（exit 0，58.5 分钟）**；完整 `npm run test:e2e -- --retries=0` **主套件 476 passed + 1 failed / 477（flaky 0，exit 1，60.5 分钟）+ 目录套件 20/20（exit 0，6.1 分钟）**，总 exit 1；同 SHA 未重跑。唯一失败 `tests/e2e/product-code-hidden.spec.ts:20`：全量共享库 339 条库存、默认 50 条/页，新商品不在第 1 页，用例未按关键词/翻页定位即断言可见；隔离单用例 `--repeat-each=5` **5/5 通过**（独立临时库）→ 归类 **共享状态 / 测试数据隔离（测试侧），非产品回归**；失败冻结 `.local/evidence/p6-3-t5-l3-r1/`。**P6-3 无迁移**；预览只读：health/`/cycle-counts` 200、`X-Preview-Head=8678b275`（仍 P6-2 树）、schema 57/末条 057、指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变。**不可合并、未合并、未 push**；须测试修复落新 SHA（`tests/e2e/`，不在 T5 范围）后再做第 2 次 L3（须用户批准）；**L3 未通过 ≠ 产品回归 ≠ 可合并**（FL-05/09/11/13/14/19 保持 OPEN）。详见 `P6_3_ACCEPTANCE.md`、`E2E_FLAKE_LEDGER` R37、`.local/p6-3-test-ledger.md` §1。

2026-12-08 P6-3 第 2 次常规 L3 与用户性能例外（生效）：T6 `59b1667e`（父 `18cbcc4d`，仅 `tests/e2e/product-code-hidden.spec.ts` +3/−1：`/stock/query?product=<唯一商品名>` 先过滤再断言；UUID 精确文本/body 正则断言未放宽）修复 R1 共享状态测试。T7 在最终稳定 SHA **`59b1667e`** 跑第 2 次常规 L3（用户已批准；`retries=0`、workers=1、同 SHA 未重跑）：完整单测 **1011/1011 pass（exit 0，58.8 分钟）**；完整 E2E **主套件 474 passed + 3 failed / 477（flaky 0，exit 1，60.3 分钟）+ 目录套件 20/20（exit 0，6.3 分钟）**，总 exit 1。3 条失败均为拖拽预览期 `longtask >50ms`：**b6i4-resize-performance 58 ms、list-ux-a-resize inbound 51 ms、outbound 51 ms**；隔离两条 spec ×5 共 20 次运行 **9 passed / 11 failed**（51–58 ms），归类 **环境/性能阈值**（FL-09 同族；b6i4 新登记 FL-20），与 P6-3 页面改动无直接关系。**用户 2026-12-08 明确「按建议来」：3 条按 1–8 ms 性能/环境例外接受，P6-3 验收计为通过；原始 L3 保留 474/477、不写成全绿、不关闭 FL、不改 50 ms 阈值。** 失败冻结 `.local/evidence/p6-3-t7-l3-r2/`。**P6-3 无迁移**；预览只读：health/`/cycle-counts` 200、`X-Preview-Head=8678b275`（仍 P6-2 树）、schema 57/末条 057、指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变。**未合并、未 push；合并需用户另行明确批准**；**L3 原始未全绿 ≠ FL 关闭 ≠ 可合并**（FL-05/09/11/13/14/19 保持 OPEN，新增 FL-20 观察不关闭）。详见 `P6_3_ACCEPTANCE.md`、`E2E_FLAKE_LEDGER` R38、`.local/p6-3-test-ledger.md` §2。

2026-12-08 P6-3 合并与预览（生效）：L3 R2 @59b1667e 单测 1011/1011、E2E 主 474/477（3 条 1–8ms longtask，用户性能例外接受）、目录 20/20；合并 master **`7c16e0f9`**（--no-ff，parents 6ade3a90+3f37beee）并 push。P6-3 Web-only 无迁移；预览重建到 P6-3（head 3f37beee），/cycle-counts 200，due/列表 200；schema 57/末条 057，指纹不变。下一批 P6-4+P6-5 合并为一个发布单元。

2026-12-08 P6-4+P6-5 合并发布单元 requirements 门禁（生效）：T1 在 `.local/p6-4-5-work`、分支 `codex/p6-4-5-stock-details`（起点 master `e1fa431c`）登记——P6-4 重做已有隐藏 `/cycle-counts/:id` 详情/读数（4 KPI、三态信息条、未盘/已盘/有差异、零账面附加标签、唯一主操作、作废进更多、读数按完整行身份刷新 + 新增只读 `lines/by-key`）；P6-5 新增两条隐藏路由 `/stock/warehouses/:code`、`/stock/products/:code`（KPI/表/库龄/最近变动/待发/件重桶/调整入口，不新增侧栏）；**最终 36 path/14 hideInMenu/20 侧栏/5 报表**；无迁移、无库存写链/锁语义/权限扩展。同时登记 **P6 组级 L3 规则**（P6G-1…P6G-10）：子批只做冒烟+定向验证；所有子批完成后在包含 P6-1～P6-5 累计代码的合并候选 SHA 上跑一次完整组级 L3；closeout 文档必须在候选 SHA 内，L3 通过后不得再追加提交；失败精准重跑/新 SHA 完整 L3；repeat5 不覆盖首次失败。详见 `P3_0E_SPEC` §17、`STOCK_MODULE_REDESIGN_PROPOSAL` §18、`CYCLE_COUNT_EXCEPTION_REDESIGN` §12/§13、`TEAM_TEST_GOVERNANCE` §15、`AGENTS.md`「P6 组级 L3 与合并候选冻结」。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-08 P6-4+P6-5 实现、子批 L2 与两轮评审（生效）：T2 `f705199d` 后端/契约——P6-4 新增只读 `GET /cycle-counts/:id/lines/by-key`（聚合 **2 键** `ownerCode+productCode`、桶 **5 键** `ownerCode+productCode+batchId+grade+pieceWeightGrams`（批号/等级为空也参与匹配），返回真实 `batchId`+等级；404/422/层不匹配语义；保存/幂等/409 原样不改；revision 刷新）；P6-5 新增只读 `GET /web/stock/warehouses/:code`、`GET /web/stock/products/:code`（同一只读快照 `asOf`/`watermark`；服务端分页/排序/当前页合计/分层合计；仓库 KPI 全仓汇总、库龄五档+不可归龄、最近 ≤6 变动；商品跨仓分布、仅实桶件重桶明细（≤200 且 `bucketTruncated` 明示）、待发明细只计 `open`+`partially_shipped`（`shipped`=有效已发，不是扫码数，≤200 且 `pendingTruncated` 明示）、最近 ≤6 流水；404 `WAREHOUSE_NOT_FOUND`/`PRODUCT_NOT_FOUND`）；复用 `cellBalance`/`cellBalances`/待发/库龄/最近流水读模型，`readSnapshot = START TRANSACTION READ ONLY`、`requireChannel web`；**商品详情新增 `pageSubtotal`（仓库分布当前页合计）为兼容性增量字段，已回写 `STOCK_MODULE_REDESIGN_PROPOSAL` §18.5.2（T6-F1）**。T3 `159df982` P6-4 Web（详情 4 KPI/三态信息条/紧凑概览/明细未盘-已盘-有差异-零账面标签/聚合 9 列与桶 11 列且 1280 状态操作可见/唯一 primary「核对差异并回写」/作废进更多/读数按完整行身份刷新/409 保留输入/终态只读）；T4 `e28891e6` P6-5 Web（两隐藏路由、仓库 4 KPI 全仓汇总+7 列+当前页合计+库龄五档+最近 ≤6、商品 4 KPI+仓库分布+仅实桶件重桶+待发明细+最近 ≤6 流水、入口互链与 returnTo、admin 调整入口、operator 无入口）；T9 `f0b58f7e` 修复返回来源（`stock-return.ts` 白名单 + `stock-detail-back.tsx`，保留 query/hash，无 state/非法来源才回 `/stock/query`）及导出当前页/服务端 total/库龄原因 Tooltip/标题 16px 图标/流水仅显式 `warehouse` 带 `warehouseCode`。T5 独立验证 **L2 pass**：preflight/build exit 0、定向 API 27/27、定向 E2E 28/28（`retries=0`）、admin/operator 探针 1/1（r1 为探针 locator 写法失败，非产品）、库存 057 未变、无写链/锁/权限扩展。T6 后端/契约评审 **pass**（reviewed `f705199d`；OpenAPI 与 ENDPOINTS 内存生成比对完全同步 3 条新 operation；typecheck + 定向 API 28/28；findings 仅 4 条 low：F1 规格 `pageSubtotal` 未回写、F2 详情无 total 的 UI 近似、F3 `pendingOutbound` 同行多行 id 重复风险、F4 OpenAPI 生成器 required 标记限制）。T7/T10 Web 评审 **pass**（reviewed `f0b58f7e`；preflight exit 0，文案/token/裸 title 0；T10 独立复跑 `stock-details.spec.ts` **8/8**；剩余仅 low）。**无迁移（仍 057，下一号 058 不动）、无库存写链/锁语义/权限/审计动作扩展、读接口零写入；最终 36 path/14 hideInMenu/20 侧栏/5 报表。未合并/未 push。**

2026-12-08 P6 组级候选与收口文档冻结（生效）：T8 在 `.local/p6-4-5-work` 完成 closeout 文档（`P6_4_5_ACCEPTANCE.md`、`PAGE_INVENTORY` 行 29/35/36 与 P6 汇总、本台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`P5_HANDOVER_REGISTER`、`E2E_FLAKE_LEDGER`、`STOCK_MODULE_REDESIGN_PROPOSAL` §18.5.2/§18.8、`.local/p6-4-5-test-ledger.md`），文档提交落在 `codex/p6-4-5-stock-details`；再从 `master@e1fa431c` 建 P6 合并候选分支并 `--no-ff` 合并该分支，候选 SHA 含 **P6-1～P6-5 全部代码 + 全部 closeout 文档**。在候选 SHA 上执行**一次**完整组级 L3（完整 `npm run test` + 完整 `npm run test:e2e -- --retries=0`，主套件 4313/5176 与目录套件 4312/5175 分别执行/记录/判定，`workers=1`、独立临时库）。按 **P6G-3**，L3 通过后候选冻结、不再追加任何提交（含 docs），因此**执行数字与逐条证据只落 `.local/p6-4-5-test-ledger.md` 与 `.local/evidence/p6-l3/`（不进 Git），不在通过后回写 Git 文档**；若未通过则冻结证据、分类（产品/测试/环境/共享状态）、修复落新 SHA 并在新候选上重做完整组级 L3，`repeat5` 只用于缩小复现、不覆盖首次失败。**三个结论分离：组级 L3 是否通过（SHA/命令/数字）、失败/flaky 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）。本任务不合并、不 push；push/预览需用户批准。**

2026-12-08 P6 组级 L3 R1 未通过与测试侧修复（生效）：候选 `d8c9890d`（`master@e1fa431c` + `--no-ff` 合并 `codex/p6-4-5-stock-details`，含 docs `0d689095`）上执行一次完整组级 L3：完整 `npm run test` **1018/1018 pass（exit 0，56.1 分钟）**；完整 `npm run test:e2e -- --retries=0` **主套件 486 passed + 2 failed / 488（flaky 0，exit 1，58.7 分钟）+ 目录套件 20/20（exit 0，5.8 分钟）**，总 exit 1 → **组级 L3 未通过，不可合并**。失败均为**测试侧**：① `cycle-counts-schedule.spec.ts:426` 详情页头同时渲染面包屑与标题两份单号，`getByText(...,{exact:true})` strict mode 命中 2 元素，隔离 `--repeat-each=3` **3/3 失败**（确定性定位问题）；② `stock-three-pages.spec.ts:346` 全量数据 29 仓时仓库条内联仅前 5 项，`合成仓库` 落入「更多仓库（25）」下拉，隔离 `--repeat-each=3` **3/3 通过**（数据/定位假设，非产品）。**产品零改动**；修复落 `73f5946a`（仅 `tests/e2e/`：页头单号取首个可见、仓库条缺失内联 facet 时走「更多仓库」下拉同一筛选路径），`check:preflight` exit 0、两 spec 定向 13/13。按 P6G-5 以 `master@e1fa431c` 重建候选 `codex/p6-4-5-candidate-r2` 并在新候选 SHA 上重做**完整**组级 L3；同 SHA 未重跑、未用 retries、未放宽/删除断言，`repeat5` 不覆盖首次失败。失败冻结 `.local/evidence/p6-l3/`；R2 数字与证据按 P6G-3 落 `.local/p6-4-5-test-ledger.md` §3 与 `.local/evidence/p6-l3-r2/`（不进 Git）。**R1 未通过 ≠ 产品回归；R2 通过前仍不可合并。**

2026-12-09 设计理念审计门禁（生效）：按用户确认，后续所有 P 组/发布单元在组级 L3 前必须做设计理念审计——参考图是参考不是像素标准，按 aligned/acceptable deviation/principle gap 三类判定；只有 principle gap 阻断 L3/合并，acceptable deviation 记录理由与影响，principle gap residual 须用户明确批准；审计由非实现者执行，报告 `.local/<组>-visual-audit.md`、证据 `.local/evidence/<组>-visual/`（不进 Git）。P7 已合并页面在 P9 组级 L3/Web 全页面验收前补审，不回滚 P7；P8 由 T10 先例执行（B1/B2/H1/H2 未关闭前 T9 阻断）；P9/P10 及后续组适用。禁止为“像参考图”引入新 UI 库/字体、随意改设计系统或像素级返工。详见 `TEAM_TEST_GOVERNANCE` §18、`AGENTS.md`「设计理念审计（组级门禁）」、本台账 DA-1…DA-10。**只改文档，未写产品代码/测试/迁移，未合并/未 push。**

2026-12-09 P8 入出库组 requirements 门禁（生效）：T1 在干净工作区 `.local/p8-work`、分支 `codex/p8-inbound-outbound`（起点 master `d01b3505`，P7 release unit r2 已合并）把 2026-12-05 的 P8 设计落成可执行口径——3 张施工卡 **P8-L 列表与预览 → P8-F 表单与基础资料 → P8-D 详情与确认**（原 4 卡保留为页面级细分）；列表保留细列/左右冻结/列设置/序号 48px 左固定/日期完整年份与快捷/状态 tabs+count/全量 summary/批量栏替换结果条/选择零位移/双击与 Space 预览/Enter 详情/滚动恢复/未识别入口；表单 1440 三列/1280 两列、分组/行号/吸底/草稿/提交锁/行内校验、owner 过滤/切换确认/批次新建/件重/640px 抽屉/联系档案/50 行；详情入库唯一吸底确认、出库唯一吸底开始/确认本次发货、840px 逐行确认、短关/更正/撤销进更多、1280 单栏；API 列表新增 `summary`/`statusCounts` 与只读 `POST /web/lifecycle/batch-preview`，批量撤销写入语义不变；**保持 36 path/14 hideInMenu/20 侧栏/5 报表，无页面路由/侧栏/权限点/迁移，不改库存写链/确认口径**。同时登记 **P8 组级 L3 规则（P8G-1…P8G-10）**：子批只冒烟+定向；组末在含 P6+P7+P8 累计代码的候选 SHA 上跑一次完整组级 L3；closeout 文档入候选、L3 通过后不再追加提交（含 docs）；失败冻结/分类/隔离，修复落新 SHA 后重做完整 L3，repeat5 不覆盖首次失败；L3 通过 ≠ FL 关闭 ≠ 可合并。详见 `INBOUND_OUTBOUND_LIST_REDESIGN` §14、`INBOUND_OUTBOUND_TEAM_ALIGNMENT` §6、`INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN` §6、`PAGE_REDESIGN_SPEC` P8、`WEB_UX_SPEC` §14.13、`IMPLEMENTATION_PLAN`「P8 入库/出库页面 v3」、`TEAM_TEST_GOVERNANCE` §17、`AGENTS.md`「P8 组级 L3 与合并候选冻结」。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-09 P8 入出库组实现、子批 L2、评审与设计审计收口（生效）：P8-L `eac4ad6c`（列表/预览/API 消费）、P8-F `ec43040b`（表单/下拉/创建抽屉）、P8-D `eb011ac1`（详情/发货确认），加 `9532557c`/`bb6bd359` 样式收口、T12 `01454156`/`0e297c79`（出库详情首屏与列宽）、T13 `f3f340d8`（选中/结果条/页头/chips/批量弹窗）、T15 `33f1000b`（A7 同步、B7d 双击测试侧）、T17 `e9a366a9`（V4 presets 等待）、T19 `093d941c`（batch-preview OpenAPI/零明细单/BigInt 吨克/logger）、T21 `099e945f`（全部计数/单行页脚/日期提交/null 状态 warning/规格）；最终子批 HEAD **`099e945f`**，T2 后端 `0b614514` 含列表 `summary`/`statusCounts` 与只读 `POST /web/lifecycle/batch-preview`（批量撤销逐单事务/幂等/部分成功不变）。**保持 36 path/14 hideInMenu/20 侧栏/5 报表，迁移仍 057，无页面路由/侧栏/权限点/写链变化。** 验证：T18 L2 pass（preflight/build exit 0、P8 API 5/5、合同 E2E 8/8、定向 44 spec **161/161** `retries=0`、1440/1280 截图）；T20/T22 复核 pass；T10/T14 设计理念审计 PASS（12 张参考图逐图 aligned/acceptable deviation，B1/B2/H1–H5 关闭，无 blocker/high/principle gap）；B7d/V4 测试侧 flaky 入正式台账，FL-09 保持 OPEN。T9 closeout docs 入 P8 分支后由 `master@d01b3505` 重建候选 `--no-ff` 合并，在候选 SHA 做**一次**完整 P8 组级 L3（P8G-4；数字/证据只落 `.local`）；L3 通过后候选冻结、不追加提交，不合并/不 push，push/预览需用户批准。详见 `P8_ACCEPTANCE`、本台账 P8C-1…P8C-6、`E2E_FLAKE_LEDGER` P8 段、`TEAM_TEST_GOVERNANCE` §17、`.local/p8-visual-audit.md`。**本任务只改在 scope 的 docs 与 `.local`，未写产品代码/测试/API/迁移。**

2026-12-09 P8 组级 L3 R1 失败、测试对齐与 R2 候选（生效）：候选 `24ed91e4`（`master@d01b3505` + `--no-ff` 合并 P8 分支含 closeout docs `e3104b32`）上完成第 1 次完整组级 L3——完整 `npm run test` 通过；完整 E2E **主套件 17 条失败、目录套件 20/20**，组级 L3 **未通过**；失败冻结 `.local/evidence/p8-l3/`。逐条隔离/分类：**15 条测试漂移**（P8 规格已改变摘要项数、表单分组标题、状态 tabs、发货明细列宽 1100/140、入库页脚、列表 mock 的 summary/statusCounts、切货主二次确认、车号 `match=exact` 即时提示、列表量>200 等，旧 spec 未同步），**2 条既有 flaky**（FL-05 `inbound-list-toolbar` 焦点、FL-09 `list-ux-a-resize` 长任务 51–60ms，repeat3 3/6），**无新增产品缺陷**。测试对齐落 `358f772d`（仅 `tests/e2e/`，10 files +46/−28，未删断言/未放宽阈值/未加 retries）。按 P8G-5/6/8，由 `master@d01b3505` 重建 `codex/p8-inbound-outbound-candidate-r2` 并 `--no-ff` 合并 P8 分支 tip，在 R2 SHA 重做**完整**组级 L3（主/目录分别、`retries=0`、`workers=1`）；R2 数字/证据只落 `.local/p8-test-ledger.md` §L3 与 `.local/evidence/p8-l3/`。**未合并/未 push；L3 通过 ≠ FL 关闭 ≠ 可合并。** 详见 `P8_ACCEPTANCE` §3.2/§4 R14、`E2E_FLAKE_LEDGER` P8 段。

2026-12-09 P8 组级 L3 R2 未通过、夹具修正与 R3（生效）：候选 `9755fe51`（`master@d01b3505` + `--no-ff` 合并 P8 分支含 `358f772d`、docs `b4bb5b3c`）上第 2 次完整组级 L3——完整单测通过；完整 E2E **主套件 1 条失败、目录 20/20**，**未通过**；失败冻结 `.local/evidence/p8-l3-r2/`。唯一失败 `p5-2-owner-statements:445`：全量套件累计 owner 超过 owner 目录首屏 `pageSize=200`，新建停用货主夹具不在虚拟列表可见候选；单独运行通过；归类**共享状态/测试数据量**，owner 目录首屏上限为既有实现，**非 P8 产品回归**。夹具修正 `a550701c`（仅该 spec +2：打开货主选择器后键入夹具名称，用组件自带搜索定位；断言未放宽）。按 T9 合同失败处理路径重建 `codex/p8-inbound-outbound-candidate-r3` 并做完整组级 L3（主/目录分别、`retries=0`、`workers=1`）；R3 数字/证据只落 `.local`。**未合并/未 push；L3 通过 ≠ FL 关闭 ≠ 可合并。** 详见 `P8_ACCEPTANCE` §3.2/§4 R15、`E2E_FLAKE_LEDGER` P8 段。

2026-12-09 P8 组级 L3 R3 未通过、T23 隔离修复与用户批准第 4 次 L3（生效）：候选 `2ad4cf44` 上第 3 次完整组级 L3——单测 **1023/1024**；唯一失败 `apps/api/tests/p5-2-trip-date-correction.test.ts:126`，期望 200 得 **409 Conflict**；单测已失败，E2E 未执行，L3 **未通过**。根因：月单生成使用 MySQL 全局命名锁 `p52:statement:*`（跨测试库共享），全量并行时 `p5-2-statements` 同月 2026-11 持锁返回 `STATEMENT_BUSY`；该文件单独运行 **3/3 通过**，**非 P8 产品回归**。T23 修复 `a157457c`（P8 分支 cherry-pick `e309be31`）：改为写入唯一 document/statement/line 快照夹具、不调用生成接口/不占锁，原 statementBefore/After 深比较断言保留；单文件 repeat5 5×3/3、并行 10/10、合同 3/3、preflight exit 0。**用户批准 B：** 用新 SHA 重建候选并执行**第 4 次完整组级 L3**（P8G 预算例外；R4 失败不再自动第 5 次）；R4 数字/证据只落 `.local`。**未合并/未 push；L3 通过 ≠ FL 关闭 ≠ 可合并。** 详见 `P8_ACCEPTANCE` §3.2/§4 R16、`E2E_FLAKE_LEDGER` P8 段、本台账 P8C-9。
2026-12-12 P12 R3 收口与 FL-23 例外（生效）：P12 第 3 次完整 L3 在候选 `codex/p12-candidate-r2 @ 17b2851f` 上执行——单测 1054/1054、E2E 目录 22/22、主套件 591 passed/2 failed/0 flaky；FL-11 已由 T12 `3c164d08` 关闭、FL-20 未复现，失败仅 FL-09（inbound 60ms，既有例外）与新增 FL-23（`cycle-counts-schedule.spec.ts:360` 240s 超时，隔离单跑1/1、整文件5/5、单用例 repeat20 20/20，判环境/测试交互）。用户 2026-12-12 明确选择 A：接受 FL-23 环境项、FL-09 既有例外，按非全绿原始数字 591/593 合并当前 `17b2851f`；不关闭任何 FL、不改阈值、不写全绿。master 已 push、预览已应用 059 并重建到该 SHA；P12 合并后仅做 docs-only 收口回写（本文件、`P12_ACCEPTANCE` §6.6、`E2E_FLAKE_LEDGER` FL-23），不重跑 L3、不改产品/测试/迁移。P12-4/P12-5 端侧、B9、P12-2 操作记录 4 分类/分类列/操作人筛选（F-01 acceptable gap）仍不在本次交付。**L3 原始数字未全绿 ≠ FL 关闭 ≠ 后续批次可跳过验证。**

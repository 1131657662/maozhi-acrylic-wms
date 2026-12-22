# 四端重建 / 第一里程碑

> **2026-12-17 合并与预览状态**：P20+P21 组合候选 `8a6fbf65` 经用户批准以 `--no-ff` 合并 master（merge **`1c05015c`**）并 push，master=origin/master；组合 L3 R2 通过（完整 test 1149/1149、E2E 主 717/717 + 目录 22/22、exit 0、无重试/无 flaky）；常驻预览已重建于 master `1c05015c`，库 `maozhi_preview_ee33f6c8441a55c0` 已应用迁移 061（历史 trips 柜号保持 NULL）；FL-05 关闭、FL-09/FL-20 保持 OPEN；P20/P21 用户验收仍待定；资料与配置组/系统管理组未启动；计费不做。
>
## P13-WX 微信小程序（2026-12-19 **用户确认 D1–D7 及 P13WX-10；WX-0 已确认；WX-1…WX-6 已实现；独立第二轮定向复审 pass；完整 L3/模拟器/真机/验收未完成；真实 `wx.login` 联调与真机验收阻塞**）

- **独立推进**：P13-WX 与 UI 一致性、B9 打印、计费分开并行；工作区 `.local/p13-wx-work`，分支 `codex/P13-WX`，基线 `master` = `origin/master` = `4873d5b3`（P24 已合并）。**不进入四组统一 L3 候选，不修改四组工作区/候选分支/未提交文件/证据，不碰 B9 工作区；不自动 merge/push/应用迁移/部署。** 共享 API/契约/Web 确认改动必须先进入 P13-WX 独立规格与任务合同，不混四组；避免与四组重负载测试同时运行。
- **口径/施工合同**：[P13_WX_SPEC.md](P13_WX_SPEC.md)、[P13_WX_ACCEPTANCE.md](P13_WX_ACCEPTANCE.md)；`DECISION_LOG` P13WX-1…P13WX-13；治理 `TEAM_TEST_GOVERNANCE` §31。原 `WECHAT_MINIAPP_P13_PLAN.md`/`WECHAT_MINIAPP_DEV_HANDOFF.md`/`WECHAT_MINIAPP_DEEP_REVIEW.md` 为历史参考并已加指针，冲突以本批规格为准。用户 2026-12-19 已确认《本批理解》通过并授权按合同开始实现。
- **D1**：解冻 **P12-4** 小程序端侧（`wx.login`/OpenID 绑定/静默登录/解绑/8h 会话过期/退出/账号绑定状态）纳入 WX-1；复用 P12-1 服务端 `/miniapp/login|bind|unbind` 与 059，不把服务端接口写成已可用；真实登录联调/真机验收因 appid、开发体验环境/平台材料未提供而**阻塞**，不以模拟登录替代。AppSecret 只在受控服务端。
- **D2**：**共享 work-list 是唯一在线作业记录来源**；扫码/手输/选件重只写 `outbound_work_sessions/items/events`，不调用 PDA `facts`/`submit`、不写 `scan_facts`/不伪造 `scanFactId`/不建 PDA 离线队列；不新建独立“结束并回传”；每次新动作稳定 `clientKey`+`Idempotency-Key`、重试原正文、撤回/换包留痕；结果未知先读 work-list 按 `clientKey` 核对上下文，不报告成功/不静默丢弃；Web 唯一确认实发/扣库存/写流水。
- **D3**：计划行明确指定的批号/等级是限制；未指定某一维度时该维度允许符合其余条件的实际库存（通配），两维独立。“只选未分批/只选未分级”必须另有明确选项，留空不得解释为只选空值（当前无该显式字段，未实现）。已同步服务端实际桶候选、work-item 实际桶字段/校验/保存、Web `validateBucketActuals`/`bucket-picker`/更正/发货记录完整桶键、契约/OpenAPI/测试/验收；实际桶实现复用 `outbound_work_items` 现有批次列。**P13WX-11 / 迁移 065**（原 063，R3 按 P13WX-13 改名）：为覆盖“仅指定等级”，只放宽 `outbound_lines` 的等级依附批次约束（inbound_lines 仍保留）；出库 plans/edit/plan-changes 与 Web 出库计划表单允许无批号+等级，入库仍禁止；实际库存桶/工作项/Web 确认仍保持“实际无批号=无等级”不变量。当前已实现，独立 R2 定向通过，不能把“仅指定等级”称为不可用。
- **D4**：未找到/未映射/歧义条码不建有效作业项、**不新增服务端待核对记录**；保留当前页面输入和可读原因；结果未知按 D2 核对原作业记录；不造重量、不把失败变成功/待上传；已有事实/纠错待核对与已确认实发不变。
- **D5**：保留 P13-WX 方案的出库作业、库存、入库只读、账号与“我的”（含我的作业/回执）、独立条码资料查询及文件能力；每项核实真实接口/权限，缺接口列待补、不静默删除/不用模拟数据冒充。待补：`GET /api/v1/miniapp/me`、`GET /api/v1/miniapp/work-history`（**只显示当前账号 `recorded_by` 的 work-list 记录**+服务器状态/时间；回执不新建表）、`GET /api/v1/miniapp/catalog-lookup`（必填货主当前目录单码只读最小字段）、`GET /stock/buckets`/`GET /inbound`/`GET /inbound/:id` 最小允许 miniapp 只读；列表组合筛选；**无可验证服务端来源的估算不推算、不显示数字、不标实际/计划**；文件 PDF/Excel 预览转发保留但 **B9 稳定前阻塞**、不提供假文件/不调用别组 B9 分支。
- **D6**：appid 暂未提供；WX-0、页面结构、接口合同可继续；真实登录联调与 iOS/Android 真机验收**阻塞**，待正式开发或体验环境；`touristappid` 只用于模拟器开发；模拟器 320×568/390×844 证据 ≠ 真机验收；AppSecret 不进小程序包。
- **D7**：本期不新增计划变更、临时换规格、独立“未装”命令/页面；不使用 `plan-changes`、`end-pending`、`pending-items`、`newAttempt` 完成语义；不新增 `/submit`/结束作业次/回执写动作；计划/实发由 Web 维护，小程序按当前订单和 work-list 核对。
- **2026-12-19 复核补充（P13WX-10）**：①**clientKey 正文冲突**：同一 `clientKey` 同正文幂等，**不同正文必须冲突拒绝**，不得返回旧项当成功；相同 Idempotency-Key 不同正文 409。②**扫码/手输预填**：经服务端核实商品+订单行后可作装车预填；当前条码无批号/等级时**不得从计划行复制 batch/grade 到 work item 当实物，也不得视为已选实际库存桶**；Web 确认必须选择实际件重库存，按计划已填批号/等级过滤候选和校验；找不到符合限制实际库存时拒绝确认、保留记录提示核对。WX-4 覆盖批号/等级空、仅批、仅级、两者、同重不同批/等级；显式只选未分批/未分级不在本批新增。③**数量标签/来源**：**计划量**=计划字段；**已登记作业量**=当前有效 work-list `summary`（active 且排除 pendingReview/revoked/replaced）；**尚未确认量**=同单/行同口径 `max(已登记作业量−Web确认实发,0)` 展示差（不落库、不作库存/确认依据，不可靠同口径显示待确认）；**Web 确认实发**=已确认发货/有效更正 actual，未确认不显示 0；**估算**无可验证服务端来源不推算、不显示数字、不标实际/计划。工作量只从有效 work-list 汇总；`scanPackages`/`facts` 不作已登记量；“我的作业/回执”仅当前账号自己的 work-list 记录，不新增回执表。
- **必须守住**：小程序只登记作业结果，不确认/不扣库存；`source=miniapp` 服务端派生；完整条码原文/当前货主当前目录/显式 `lineId`/不自动换行；D3 桶来源服务端验证；无内部 ID/货主编码/供应商/库值上界面；文案中文；不改四组候选、不继承 P24 FL-09。**明确不做**：B9 打印/模板/报告、PDA facts/离线队列/计划变更/临时换规格、新 UI 库/第二工程、权限/角色、历史数据迁移/重算、生产写入、自动合并/推送。
- **WX-0 状态（历史）**：docs-only 已交付本规格/验收/决策/批次/相关规格注记/治理；未改产品代码/测试/迁移/部署、未跑测试/构建/模拟器/真机、未提交/未推送。当时迁移 **124 文件/62 组/最新 062**；本批原不计划迁移（后续 D3 仅指定等级由 P13WX-11 新增，R3 改名为 065）。预计提交 **14–20 个（不含 merge；以确认范围和任务合同为准）**。
- **2026-12-19 实施/复验状态**：WX-1…WX-6 已实现，实现提交 **`41dd4fe8`**（未推送；R2 复审字节与该提交代码一致，复审后仅补文档/构建）；原生四 tab 壳、P12-4 微信登录/绑定流程、列表详情四类标签、work-list 扫码/手输/选件重/结果未知恢复、D3 实际桶候选/保存/Web 确认同规则、库存/入库/查码只读、我的作业/回执、文件 B9 阻塞显示不模拟）；**独立第二轮 verifier 定向复审 pass**（首轮 F-01…F-09/F-11 关闭，F-10/L-R2 残余 low；`.local/evidence/p13-wx/verify-report-r2.md`）。迁移 **126 文件/63 组/最新 065**（新增 065_outbound_line_grade_only，原 063 改名：只放宽 outbound_lines，inbound 不变；迁移链/up/down/守卫通过；测试无 DROP CHECK 绕过；063/064 预留给四组）。Web/API/契约/小程序定向测试与 typecheck/check:preflight 已通过；**未跑完整 `npm run test`/完整 E2E/单 spec E2E、模拟器 320×568/390×844、真机/生产、迁移应用、L3、merge/push**；captain 已运行 `npm run build`（typecheck+Web build）exit 0（日志 `.local/evidence/p13-wx/captain-build.log`，worktree `.local`），不等于模拟器/真机。D6 appid/平台材料与 B9 文件仍阻塞。Web 路由/侧栏计数不变（未新增 Web 路由/侧栏）；改动未进入四组候选。
- **2026-12-19 R3 复核整改状态（非 L3）**：按 `.local/evidence/p13-wx-advice/reassessment.md` 完成 A–G 整改并新增 P13WX-12/13；提交 **`718cd03f`** → **`4ea332ad`** → **`4cca078d`**。独立 verifier t7 **pass**（4ea332ad：F01/F02/L01 关闭；preflight/build、API 合同 12/12、grade/migration 16/16、miniapp 112/112、Web 7/7、OpenAPI 一致、受影响 E2E 8 spec 35/35、既有受影响 API 49/49、迁移样本 7/7）；Web 1440/1280 真实 Chromium + 隔离 API 证据 20 张/12 步，0 pageerror/console error/failed request；R3-UI-GAP-01 Work-list 叠压在 4cca078d 修复并复截关闭（t8：Web 单测 7/7、preflight/build、outbound-work-list 5 pass）；其余设计审查 aligned/acceptable deviation。**微信 DevTools 模拟器未执行（0 截图）**：`islogin false`（main-ticket empty）、touristappid `open` code10 `formatProject reject tourist/empty appid`、证据副本 appid `open` 需重新登录/`auto` APPID_ERROR、CUA getApp `APP_ACCESS_TIMED_OUT`；320×568/390×844 页面/异常态待登录/appid 工具可用后补验。D6 真机/真实登录、B9 文件仍单列阻塞；未跑完整 test/E2E/L3、未合并/推送/应用迁移；最终候选须在含四组 063_print+064_billing 的整合基线重跑迁移/L2/L3。
- **2026-12-20 R4 专项整改状态（非 L3）**：按用户 R4 复核意见完成 A–E：`905c52f8`（服务端五写命令 replay-first + `idempotencyChecked:true` 凭据；miniapp 创建作业次原 key/正文重放、统一解除/二次确认/旧输入隔离、review.openReplace/bucket replaceMode、develop+显式能力/发布环境门禁）。captain（非 R4 实现者，接管卡住的 verifier）定向复验 **150/150 pass**（R4 API 5/5、miniapp 133/133、miniapp.test 1/1、R3/backend/bucket 等）、preflight/build exit 0、原 3 before/after 用例 after exit 0、`outbound-work-list` E2E **5/5 passed (2.1m)**；报告 `.local/evidence/p13-wx/r4-verify-report.md`（PASS，无 finding），范围无 apps/web/迁移/四组改动。**模拟器**：用户登录并允许后 **390×844 逻辑视口 13/13 路由 + 独立 UI/UX 审查 aligned**（523×1131 栅格；13 路由 doc scrollWidth=390，无横溢）；**320×568 未执行**（内置 30 机型无此尺寸，需用户手加自定义 320×568 后补；375×667 仅 11 页替代参考）；报告 `r4-simulator-report.md`/`r4-simulator-ui-audit.md`/`P13_WX_SIMULATOR_PREP.md`。D6 真实登录/真机、B9、063/064 整合树、065 整合应用、完整 L3、合并/推送/预览重建/生产仍未做/未授权；四组先统一 L3/合并，P13-WX 后独立整合并保留唯一 065。
- **子批与验证**：WX-0 合同 → WX-1 账号/外壳 → WX-2 列表/详情 → WX-3 扫码/手输 → WX-4 选件重/共享桶/Web 确认 → WX-5 复核/库存/入库/查码/文件（文件阻塞）→ WX-6 我的/作业回执 → WX-7 验证验收。子批只 L0 + 定向 API/契约/miniapp 单测 + 受影响 L1/L2；`apps/miniapp` 在 impact-map 为 skip（无 Playwright），不得声称自动覆盖；改 contracts 时按合同定向 spec，不跑全量。最终候选含本批累计代码/测试 + closeout docs 后按独立组级治理执行完整 L3（主/目录分别、失败冻结/分类/隔离/新 SHA、默认最多 2 次、证据仅 `.local/evidence/p13-wx`/`.local/p13-wx-test-ledger.md`）；模拟器/真机证据分开。详见 [P13_WX_ACCEPTANCE.md](P13_WX_ACCEPTANCE.md)。

## P24 多货主条码目录与全页管理（2026-12-18 **用户确认“按建议确认并开始 P24”；W0 requirements 已完成（T1，docs-only）；实现/整改（F-01…F-11）完成；t32 复评 pass；t9 设计审计 pass（principle gap 0；R-01 low 残余；AD-03/04/05）；t30 最终 L2 全通过；A01–A35/G/P/M/W/D 已回填（A26/A27 与 D-02/03/04/D-06 设备现场残余不阻断）；最终候选（含 closeout docs）与完整 L3 待 t11；未合并/推送/预览/应用迁移**；基线 `master`/HEAD `06d64be3`；分支 `codex/p24-barcode-catalog`；主工作区；唯一迁移 **062**（P24 后 124 文件/62 组/最新 062）；计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**；角色仅 `admin`/`operator`；不继承 P23 FL 例外；不自动 merge/push/预览重建/应用迁移；不启动生产/实体设备验收/小程序新增扫码选桶页）
> **2026-12-19 合并/推送/预览（用户指示）**：候选 `695e7a04` 以 `--no-ff` 合并 master **`02cf8092`** 并 push；预览重建到 master 当前 HEAD（`maozhi_preview_ee33f6c8441a55c0`，迁移 062 已应用）。L3 R1（`2a34b4f1`）完整单测 1202/1204（2 条旧迁移回退测试夹具未清 P24 快照，测试侧）、主 E2E 749/750（`p24-stock-search` 共享库断言过窄，测试侧）、目录 38/38；L3 R2（`695e7a04`，第 2 次/默认最后一次）完整单测 **1204/1204**、主 E2E **749 pass / 1 fail**（唯一失败 `list-ux-a-resize.spec.ts` inbound longtask **53ms > 50ms**，FL-09 既有 OPEN；隔离 repeat5 **1 passed / 4 failed**）、目录 **38/38**；无新增 FL、未关闭任何 FL、未改 50ms 阈值/断言/retries/fixme，未重跑同 SHA、未跑第 3 次。 **FL-09 保持 OPEN、未关闭、不写全绿、仅本批、不自动延伸；L3 未判定通过；不合并后续批次。** 证据 `.local/evidence/p24/l3/r2/`、`.local/p24-test-ledger.md` §11。

- **前置与依据**：用户 2026-12-18 确认“按建议确认并开始 P24”；移交提示词 `.local/evidence/p23/barcode-catalog-development-handoff-prompt.md`；V4 方案/原型/验证/审查（`.local/evidence/p23/barcode-catalog-redesign-proposal-v4.md`、`barcode-catalog-redesign-prototype-v4.html`、`verify-barcode-prototype-v4.cjs`、`barcode-catalog-v4-verification.json`、`barcode-catalog-redesign-review-v3.md`，仅意图/交互参考）；真实样本只读核验（`sku.txt` GB18030 12,950 行/12,950 唯一码/136 完整描述组/6 品名；重量 60–324、5,187 带 .5；`sku.xlsx` 4 列无表头）；现行规格/台账（`CATALOG_PAGE_SPEC` §18/§19、`P5_3_SPEC`、`MASTER_DATA_SPEC`、`MULTI_USER_SPEC`、`DEVICE_ENDPOINT_SPEC`、`OUTBOUND_FACT_SPEC`、`P23_SPEC`/`P23_ACCEPTANCE`）；`DECISION_LOG` P24-1…P24-19；施工合同 [P24_SPEC.md](P24_SPEC.md)，验收与 A01–A33 追踪 [P24_ACCEPTANCE.md](P24_ACCEPTANCE.md)，治理 `TEAM_TEST_GOVERNANCE` §30，需求记录 `.local/requirements/p24-barcode-catalog.md`。
- **范围（单一发布单元）**：①四级模型/规则（货主独立版本化导入规则、来源商品组、系统商品、目录条码）；②文件接入 XLSX（主）/CSV（兼容）/明确 TXT + 安全限额（保留旧 `whitespace_txt_v1` 兼容上传路径）；③来源组显式映射/复用/冲突 + 模板硬上下文绑定（货主+合并后完整来源快照+来源键定义+模板版本+模板记录；模板生成时的候选修订仅作上下文信息，validate 记当前候选修订为 `base_revision`、apply 需一致否则 409 重新预览）与两步应用/错误补丁（同快照/键定义/模板版本可重新校验再应用）；④候选服务端持久化/修订/恢复、全量/增量、参考/商品扫码可用双发布态、管理员纠错与“待核对”；⑤哈希/差异/历史快照（含最终商品身份）；⑥在线扫码/订单改品（003/002→003/566 等）/同品多行（缺 lineId 拒绝）/件重桶/离线回传冲突/同 UUID 改正文/临时换规格/设备当前目录（manifest=货主当前目录，legacy 只读入口保留）；⑦Web `/catalog?manage=1` 应用主内容区全页（替代 960 抽屉；查询 B 保持）；⑧迁移 062、契约/API/OpenAPI、A01–A33 追踪、测试与独立验证/评审/设计审计；⑨D-01…D-07 设备相关路径（不新增小程序扫码/选桶页，不新增 PDA 离线选桶页面，登记残余）。
- **必须守住的不变量**：40/15/23/7 不变；不新增/删除路由（含隐藏）/侧栏/菜单组/权限点/角色；仅 admin/operator、无多级审批；目录/扫码/选桶/回传不写库存，Web 确认是唯一扣减点；扫码 UUID/正文不可变、不静默丢弃离线/冲突；不迁移历史单据/不重算已确认实发；条码不透明（1–80、区分大小写、前导零、不截断/不归一/不前缀推断）；一货主一完整条码某版本只对应一个系统商品；不自动建商品/批次/库存；旧全局只读、不继承旧归属；旧 `whitespace_txt_v1` 兼容不回归；界面业务中文、不显示库值/UUID/内部 ID/追踪号/货主编码/`ref`；不引入新 UI 库/字体；真实样本只读、不写样本/预览/生产库；**不继承 P23 FL 例外**。
- **涉及文件（预计，实施以 diff 为准）**：docs：新增 `P24_SPEC.md`/`P24_ACCEPTANCE.md`，更新 `DECISION_LOG` P24、本文件 P24、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §30、`CATALOG_PAGE_SPEC` §20 及 §18/§19 注记、`P5_3_SPEC` §2.3/§4.6/§6/§8/§9 注记、`OUTBOUND_FACT_SPEC` §14、`DEVICE_ENDPOINT_SPEC` §11、`DOMAIN_RULES` §14、`MULTI_USER_SPEC` §2 注记、`MASTER_DATA_SPEC` §16.6。实现：`apps/api/migrations/062_p24_barcode_catalog.{up,down}.sql`；`apps/api/src/features/catalog/**`、`features/scan/**`、`features/scan-workbench/**`、`features/outbound/**`（校验/读模型按最小必要）、`apps/api/tests/**`、`docs/api/*`（`npm run openapi` 生成）；`packages/contracts/src/catalog*.ts`、`handoff.ts`、实际扫码/作业契约；`apps/web/src/features/catalog/**`（全页/来源组/模板/差异发布/纠错）及 catalog 测试；`apps/pda/**`（目录 manifest/离线校验/回传冲突/临时换规格相关路径）；`apps/miniapp/**`（相关服务调用，不新增页面）；`tests/e2e/catalog*.ts`、`p5-3-owner-capability-catalog.spec.ts`、`tests/e2e/impact-map.json`（由合同指定 owner 维护）。
- **不做项**：小程序新增扫码/选桶页面；PDA 新增离线选桶页面；生产/实体设备验收/现场验收；自动 merge/push/重建预览/应用迁移；新角色/权限点/多级审批/多租户/RBAC；历史单据迁移/历史库存或已确认实发重算；自动建商品/批次/库存/件级追溯/标签打印/计费；新 UI 库/字体/复制原型壳；真实样本业务发布/真实映射率宣称；G-01 同规格偏离 >10% 标黄、G-02 全局交接登记时间（既有缺口不自动纳入）；继承 P23 FL 例外。
- **验收**：按 `P24_ACCEPTANCE`（§2 A01–A33 + P24-20 补充 A34/A35 追踪、§3 G-01…G-24、§4 权限/状态机 P-01…P-07、§5 迁移 062 M-01…M-10（含 selection_json/原因码 CHECK/索引、数值/枚举 CHECK 与 FK、`weight_tonnes` 可空/down 守卫恢复、`product_code_snapshot`）、§6 Web/视觉 W-01…W-10、§7 设备 D-01…D-07、§8 测试治理）与 `P24_SPEC`：中新样本只读计数（可用 `apps/api/src/features/catalog/p24/parse.ts` 的 `parseP24CatalogFile`/`previewP24CatalogFile`（`weightUnit=null`；XLSX 4 列无表头或 `format='whitespace_txt_v1'`）只读解析）；至少两家合成货主；上传任务持久化/失败任务可按幂等键查询；来源组显式映射/复用/冲突/空规格/模板硬上下文过期但条数不变与仅候选修订变化重新校验后可应用/同组不同目标/重复行/部分应用/错误补丁；单位与精度（含**单位未确认草稿：允许导入仅语法校验、不换算/不判 100g、映射/模板可用、reference/scan_ready 发布 422 `CATALOG_WEIGHT_UNIT_UNKNOWN`、补单位→等价规则版本 activate→rebuild/重传→发布成功、旧草稿/旧版本保留、已发布/manifest 不受影响**）；全量删除/增量继承/合并快照；双发布态/未映射不成功；纠错待核对排除；在线改品/同品多行/缺 lineId；PDA 离线迟到/冲突/重复 UUID/改正文；件重桶约束；旧全局只读/复制不继承；旧 TXT 兼容；**P24-20 补充：库存综合搜索固定字段键 `productCode`（商品编码，品名/型号后、业务编码前；不因货主能力字段配置隐藏；只匹配非内部 UUID 的真实 `master_products.code` 如 003/011/014，不匹配内部 UUID/货主编码；占位“货主/品名/型号/商品编码，如 003 或 货主 003”；label/chip“商品编码”；高亮；keyword 不变）、目录映射系统商品编码候选/模板目标（`systemProductCode`）与 `product_code_snapshot` 快照/摘要/差异/查询/模板/导出/down 守卫、`catalogTemplates` 冲突与内部 UUID 拒绝、旧“不匹配内部 code”断言显式改写**；30,000 行聚合；所有非确认动作库存零变化；1440×960/1280×800 与键盘/无位移；设计理念审计；A01–A35 证据回填。
- **测试与证据**：子批只做 **L0** `npm run check:preflight` + 定向 API/契约/Web 单测 + **L1** `npm run test:e2e:impact -- --base=<ref>`（impact-map 先行、无映射 fail closed；`contracts`/`pages`/`components` 映射 `all` 时按合同定向 spec 集并记录清单）+ **L2** `npm run build` + 定向 + 受影响 E2E；本批有迁移时加隔离库 up/down/再 up、旧库 409、约束/owner/指纹核对（含 `weight_tonnes` 可空、`catalog_entry_weight_tonnes_chk`、DROP 旧 `catalog_entries_chk_1`、down 守卫 `weight_tonnes IS NULL` 与 down 恢复 NOT NULL/原 CHECK、`scan_fact_context` 5 列守卫）；**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`**；`npm run openapi` 生成物随实现提交；测试改动先证明旧写法稳定失败或规格变更（**旧“未映射可人工归行”断言按 P24 规格失效，显式改写为负向断言并登记，不静默删除**；**旧“不匹配内部 code”断言按 P24-20 显式改写为“不匹配内部 UUID/货主编码；非内部真实商品编码可搜”并登记，保留历史**）；定向测试含 `catalog-p24-product-code.test.ts`、`stock-p20.test.ts` 等；证据只落 `.local/evidence/p24/**` 与 `.local/p24-test-ledger.md`（不进 Git）；**不继承 P23 FL 例外**。
- **最终候选 L3 与发布单元**：P24 为单一合并候选/发布单元；最终候选须含 P24 累计代码/测试 + 全部 P24 closeout docs（`P24_ACCEPTANCE` 回填、测试台账引用、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`DECISION_LOG` 回写、设计审计结论与指针、相关规格注记）；在最终候选 SHA 上执行**一次完整 L3**（完整 `npm run test` + 完整 `npm run test:e2e`；主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；失败冻结 `.local/evidence/p24/l3/<轮次>/`、分类、缩小复现（repeat5 不覆盖首败）、新 SHA 完整重做；同 SHA 同条件一次、默认最多 2 次、第 3 次须队长/用户批准并登记、不自动第 3 次；**L3 后不追加提交（含 docs）**；三个结论分离（L3 通过 ≠ FL 关闭 ≠ 可合并）；合并/推送/预览/迁移应用需用户另行明确批准；FL 例外须用户针对 P24 候选明确批准（原始数字、不写全绿、FL 保持 OPEN）。
- **实施顺序/子批（建议，按派发合同）**：**P24-W0** requirements/规格/决策/验收/A01–A33 框架/规格注记/需求记录（T1，已完成，docs-only）→ **P24-W1** 迁移 062 + 契约/OpenAPI + 规则/来源组/映射/模板/候选/双发布/纠错/哈希差异 API 与测试 → **P24-W2** 文件解析（XLSX/CSV/TXT 兼容）与安全限额/模板校验/错误补丁/恢复 → **P24-W3** Web 全页（恢复候选/导入/来源对应/模板/差异发布/纠错/双宽/键盘）→ **P24-W4** 扫码/订单改品/同品多行/件重桶/离线回传/同 UUID 改正文/设备 manifest 相关路径（PDA/共享 API/相关服务）→ **P24-W5** 测试同步（spec/impact-map/旧断言显式改写）+ 独立验证 L2 + 设计审计 + 评审 + 收口 docs → 最终候选一次完整 L3。子批 findings 关闭并复验后方可进入最终候选。
- **预计提交数**：**16–26 个提交（不含 merge commit）**：W0 docs 1–2；迁移/契约/API 3–5；文件/模板/候选 3–5；Web 全页 3–5；端侧相关 2–4；测试/impact-map/修复 2–3；closeout docs 1–2。最终以确认范围/派发合同/实际 diff 为准；成员不自行提交。
- **当前状态与下一步（2026-12-19 t10 收口，docs-only）**：P24 实现、F-01…F-11 整改、t32 复评 **pass**（`.local/evidence/p24/review-r2.md`）、t9 设计理念审计 **pass**（principle gap 0；R-01 low 残余；AD-03/04/05；`.local/p24-visual-audit.md`）、t30 最终 L2 全通过（API 151/151、Web 45/45、迁移 5/5、impact 18/18、目录 38/38、主 17/18→p5-3 7/7、stock-as-of 1/1；最终 SHA 复跑 API 13/13、F-06 1/1、Web 26/26、preflight 0）；A01–A35/G/P/M/W/D 已按证据回填（A26/A27 与 D-02/03/04/D-06 设备现场残余不阻断）；`P24_SPEC`/`P24_ACCEPTANCE`/`DECISION_LOG` P24-1…P24-23/本批次/`PRODUCT_MASTER`/`TEAM_TEST_GOVERNANCE` §30/相关规格注记/`.local/requirements` 已同步；**最终候选（含 closeout docs）尚未创建，完整 L3 待 t11；不写 L3 通过/全绿/可合并**；未改产品/测试/迁移、未 commit/push（B9 print 未提交内容不属 P24）、未 merge/push/预览/应用迁移；真实单位/A 列/136 组对照/目录货主待用户确认；**不继承 P23 FL 例外**。

## P23 资料与配置组专项整改与视觉重构（2026-12-17 **用户委托；Wave 0 requirements 已完成（T1，docs-only）；18 项复核已提交（T2/T3/T5/T6R/T7/T8：全部成立/部分成立、无漏项）；T1 Wave 0 收口补充已入；新增 A-01/S1/S2/S3 纳入本批；G-01 10% 偏离不纳入、G-02/G-03 登记；T9 基线（t8）已完成（170 图/26 场景；G9 接受为 `5ba47cda` 基线证据、不重拍；Wave 5 改版后重拍）、设计复评未做；Wave 1 初版完成（T2 t10）、T8 评审 needs_revision（t11）；T2 t17 修复已交（实际改动以 git diff 为准；F-01/F-02/F-03/F-04 待 T8 t18 复核/未关闭；F-05 闭合；F-06 T7 最终态 L2 待办；F-07 残余保留）；Wave 2 T3 t21 修复已交、T8 t22 复核 **pass**（F-01–F-07/F-09–F-13 关闭；F-08 密度/双宽/200%/键盘留 T7/T9 实测；Low 残余：导出禁用 Tooltip 焦点、owner-capability 标题取 baseline、refreshLatest 极端竞态、批次抽屉去默认 X；E2E `master-p23` 15/15、5 spec 跨轮 40/40、retries=0/workers=1/独立临时库；T7 仍需独立最终 L2；新增 untracked 随实现提交/未提交，队长统一提交）；Wave 3 T6R 实现完成、T8 t28 复核 **pass**（F-01/F-02/F-03/F-04/F-06 关闭；`CustomFieldEditor` 内部 `useIsAdmin` 防御未加 → Low residual，不阻断/无需另派；F-05 残余→T7 收口 L1/L2（新 12 例）、T9 200%/B 视觉、T3/T9 `displayOrderHint`）；T6R 代码已随候选 `8a21d449` 由队长提交（与 T3/T5/T2 handoff 一并）；Wave 4 T5 评审通过（T8 t26 **pass**；F-01 含 T2 t24 复核通过、F-02/F-03/F-04/F-05 关闭；F-06 Low 证据残余→T5/T7 重存带 `EXIT_CODE` 日志，T7 最终 L2 t29 记录 SHA/exit；E2E 22/22 跨两次独占；A-01 未放宽；3 新文件已随候选提交；候选 `8a21d449` 由队长提交）；T7 impact-map 收口完成（t16：169 spec 全显式、14/14 pass）；T7 最终 L2（t29，候选 `8a21d449`）**未通过**（主 60/67=7 failed、目录 30/31=1 failed；隔离 6 failed/2 passed 确定性，不新增 FL；8 失败分类：①图标可访问名→T6R t31；②严格定位/时序→T6R t31；③映射 409 loading 持续待定位→T6R/T8；④`catalog-abandon:40` A-01 旧口径→T5 t32；无业务写链/库存/发布/权限回归、A-01 未放宽；F-08：1440=10/1280=7 行，硬门槛达标、1280 目标 9 未达记残余，客户/货主 1280 状态+电话+3 键可见/列宽 976/无横滚；T6R t31 T8 t33 **pass**（可访问名/关闭守卫/409 非卡死/测试时序；无 finding；5 文件；16/16 exit 0；preflight/tsc/单测 18/18）；T5 t32 T8 t34 **pass**；**候选 `cbe95baa` + docs `be3ecf9f`（HEAD）已由队长提交**；**T7 最终 L2 复验 t35（候选 `cbe95baa`/`be3ecf9f`）严格未通过**（t29 8 失败已全部修复验证通过：configuration-p23 12/12、numbering 4/4、catalog-abandon 2/2、目录 31/31；主 27 spec/136 tests 134 passed/2 failed；仅剩 2 条旧 spec 测试漂移：`boundary.spec.ts:141`「共 605 条」strict 2、`product-code-hidden.spec.ts:53` 外部编码已移入“更多筛选”；非产品、repeat5 0/5 确定性、不新增 FL；F-08 10/7 行，硬门槛达标、1280 目标 9 未达残余；F-06 证据已补齐：全部日志 exit_code+关键 *-exit.txt；Web 148/148、API 45/45；16 截图）；**T3 t36 两 spec 修复 → T8 t37 复核 pass；候选 `86dbb1bf`（代码）+ `f9fc102e`（docs，HEAD）已由队长提交、工作区干净；T7 t38 最终 L2 定向复验 **通过**（主 5 spec/35 tests 35/35、目录 2 spec/11 tests 11/11 exit 0；等效主 136/136、目录 31/31；Web 148/148、API 45/45；F-08 1440=10/1280=7 硬门槛通过、1280 目标 9 残余；16 截图；F-06 日志 exit 齐；无失败、无新增 FL；**L2 通过 ≠ L3/验收/合并**）；**T9 t30 审计完成：needs_revision、principle gap=1（PG-1 blocker：业务字典 B 长名称+500 字备注表宽 5160、表头竖排、操作列非 fixed 不可达；短备注+长名称 1280 仍「更多」裁切）**；**T6R t40 修复 → T8 t41 pass；候选 `6514d95f`（代码）+ `47835497`（docs，HEAD）已由队长提交、工作区干净；T7 t42 定向 L2 **通过**（主 6 spec/39 tests 39/39；configuration-p23 13/13、numbering 4/4；dist 164/8,248,634；业务字典 1280 766/766；16 张 r4 截图；F-08 10/7）；T9 t43 复评 pass、principle gap=0（PG-1 closed）；T1 t39 最终收口完成（P23 closeout docs；最终候选 = 当前候选 `6514d95f`/`47835497` + closeout docs，队长提交后 T7 执行一次完整 P22+P23 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库））；L3 未执行、不写通过；L3 前需用户批准；AD-1/AD-6/AD-7 残余待用户知悉（如坚持另议，不阻断本次 L3）；AD-2…AD-5、L-2…L-8 残余；L3 前 closeout docs 必须入候选；**L3 未执行、不写 L3/验收/合并**；**PG-1 未关闭前不得进 L3**；F-06 证据待 T7 最终 L2；L3 未执行）；P22 L3 暂缓、P22+P23 合并候选一次完整 L3（T7 唯一执行者）；实现/整改后验证/评审/视觉审计/L3/用户验收未完成**；基线 **P22 候选 `5ba47cda`**（master `f3d41f3f` + P22 + P22 closeout docs）；分支 `codex/p23-master-config`；主工作区；迁移 **122 文件/61 组/最新 061**，**无新迁移**；计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**；角色仅 `admin`/`operator`；不启动 B9；不扩其他模块；合并/推送/预览/迁移应用另行批准）

- **前置与依据**：用户 2026-12-17 委托与确认（18 项全部处理；第 13 项权限/动作不变；兼容性增量契约/无迁移；导出口径；视觉方向；不引入库/字体/路由；B9 不做；Wave 0–5；P22 L3 暂缓、合并 L3）；审查材料 `.local/evidence/master-config-review/2026-12-16/`（`REPORT.md` §4 的 18 项、`INDEX.md`、`FILES.md`、`VERIFY.md`、`gallery.html`、`prototype.html`、`source/`、图册与 A/B 设计稿）；本组代码自 `18c22ca5` 起无变化（P20/P21/P22 未触本组）；复核报告 `t2/t3/t5/t6r/t7/t8`（`.local/evidence/p23/`）；`DECISION_LOG` P23-1…P23-56；施工合同 [P23_SPEC.md](P23_SPEC.md)，验收方案与 18 项台账 [P23_ACCEPTANCE.md](P23_ACCEPTANCE.md)，治理 `TEAM_TEST_GOVERNANCE` §29。
- **范围（同一发布单元，与 P22 组成合并候选）**：①**基础资料 `/master-data`**——6 页签（商品/分类/仓库/客户/货主/车辆）、批次抽屉、收送货档案/联系人、货主作业设置、表单、导入导出、跨资料搜索、页签启用数、质量条、停用/引用摘要、列设置与 1280 几何、首屏密度（商品 1440≥8/1280≥6，客户/货主同屏状态+电话+关键操作）；②**业务配置 `/configuration`**——业务字典（四类）、字段配置、单据编号规则（只读）、存量值映射及相关表单异常；③**条码目录 `/catalog`**——货主/当前目录与版本/精确查码/目录搜索/规格分组/轨迹/管理目录（上传候选/候选差异/发布与放弃/重建/版本历史/设备交接/历史全局目录）；④**视觉重构**——基础资料六页签 A、批次抽屉 B、业务字典/字段配置/单据编号/存量值映射 B、条码目录查询与管理目录 B；⑤**18 项整改与兼容性增量契约**（K1 轨迹 `ownerVersionNo` + K1b 时间 ISO、K2 映射去重商品/新增项计数/预览指纹/显式超限、K3 跨资料搜索 `model`/`externalCode`/`ref`、K4 重名分类计数；无迁移）；⑥**复核新增观察**：A-01（catalog overview gate 语义 + 入口守卫）、S1（联系人写入口按角色隐藏）、S2（联系人投影统一“默认启用优先，否则最早启用”）、S3（加载/失败不闪 0）。
- **必须守住的不变量**：**40/15/23/7** 不变；无新增/删除路由（含隐藏）/侧栏/菜单项/权限点/角色；迁移 **122/061**、**无新迁移**；条码目录只查资料/预填，不写库存/单据/流水/扫码事实/审计；发布整版原子/CAS/门禁/幂等/放弃/重建/旧全局只读不变；编号只读、预览不占号、不发 PUT；停用 422 权威；导入只新增不更新；映射只改商品四列、不自动合并/不丢弃、停用目标不可选；**第 13 项交接权限/动作零变化**；界面零货主编码/UUID/内部键/追踪号；不引入新 UI 库/字体/依赖；不改 P22/P21/P20/P12/P11 历史结论；不写开发样本库/常驻预览库/生产。
- **涉及文件（预计，实施以 diff 为准；owner 按 `DECISION_LOG` P23-21）**：docs：新增 `P23_SPEC.md`/`P23_ACCEPTANCE.md`，更新 `DECISION_LOG` P23、本文件 P23、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §29、`MASTER_DATA_SPEC` §16、`PAGE_REDESIGN_SPEC` P23 段、`MASTER_CONFIG_TEAM_ALIGNMENT` §7、`CATALOG_PAGE_SPEC` §19、`NUMBERING_SPEC` §8、`WEB_UX_SPEC` §14.16 注记、`P11_ACCEPTANCE` P23 注记。实现：**T2** `packages/contracts/src/{catalog-query,master-options,master-insights}.ts`（K1–K4）、`apps/api/src/features/{master-data,catalog,...}/**`（含 `catalog/read.ts` A-01、`party-projection.ts` S2）、`apps/api/tests/**`、`docs/api/{openapi.json,ENDPOINTS.md}`；**T3** `apps/web/src/features/master-data/**`（含 `select.tsx`/`copy.ts`/批次/联系人/作业设置/跨资料搜索；例外 `dictionaries/**`、`custom-fields/**` 归 T6R）+ master-data 测试；**T6R** `features/configuration/**`、`features/master-data/{dictionaries,custom-fields}/**`、`features/document-numbering/**`、`components/form-protection/**`、`components/ui/**`、`components/RequestError*`；**T5** `features/catalog/**` + catalog 测试/样式；**T7** `tests/e2e/impact-map.json`（唯一 owner）。
- **不做项**：B9 `/print-config`；新迁移；新路由（含隐藏）/侧栏/权限点/角色/写接口；新 UI 库/字体/依赖；所见列导出/列白名单；第 13 项权限/动作变更；批次独立页面；货主编码展示/导出；设计稿像素级返工；缩字号/隐藏字段/放宽阈值；生产/设备/现场验收、PDA/小程序、历史数据迁移；**G-01 同规格偏离 >10% 标黄、G-02 全局交接登记时间、G-03 目录关闭查询语义变更不纳入本批（只登记）**；自动 merge/push/预览/应用迁移。
- **验收**：按 `P23_ACCEPTANCE`（MC-01…MC-18 + A-01/S1/S2/S3 台账、MD/CFG/CAT/SHR/DOC/REL 页面矩阵、BC 业务正确性、§5 三方视觉对照与首屏/密度门槛、§6 设计复评、§8 Wave 矩阵）与 `P23_SPEC`：18 项与新增观察逐项复核并整改关闭；1440×960/1280×800（商品首屏 ≥8/≥6；客户/货主同屏状态+电话+关键操作；1280 查码输入+结果在首屏且记录 y/底边）；缺联系人三行样本；映射计数/指纹/409/1,000/显式超限；分类精确与待核实；批次上下文；受控搜索/导出标准列；字典排序/文案/确认；摘要与失效；客户/货主列宽与状态可见；映射/表单草稿保护；交接两范围与发布确认（权限零变化；A-01 门禁显式）；轨迹版本/时间 ISO/格式；导入错误行；查码状态机/版本冲突/回焦；字段六参数 URL 与编号 `dateKey`；空错权限键盘与 S1–S3；T7/T8/T9 独立结论；证据只落 `.local`。
- **测试与证据**：子批只做 **L0** `npm run check:preflight` + 定向 API/契约/Web 单测（`npx tsx --test apps/web/tests/<file>.test.ts`）+ **L1** `npm run test:e2e:impact -- --base=<ref>`（impact-map 先行、无映射 fail closed；`contracts`/`pages`/`components` 映射 `all` 时按派发合同定向 spec 集并记录清单）+ **L2** `npm run build`（同一时间一个构建执行者）；**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`**；Wave 1 由 T2 运行 `npm run openapi` 并核对生成物；**本批无迁移**；**`npm run test` 不并入 `apps/web/tests`（不改脚本）；T7 在 L2/最终候选补充跑 `npx tsx --test apps/web/tests/*.test.ts` 并记录**；**impact-map 由 T7 唯一 owner**（补 4 处既有缺口、新 spec 显式登记、新增 spec 必须被非 `all` 项覆盖、`catalog-*` 只进目录套件；`scripts/e2e-impact/*.test.ts` 校验）；测试改动先证明旧写法稳定失败或规格变更，禁止删断言/加 sleep/retries/fixme/放宽阈值；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER` P23 段（如适用）；证据落 `.local/evidence/p23/**` 与 `.local/p23-test-ledger.md`（不进 Git）；**L3 不预写通过**。
- **组级 L3 与发布单元（用户 2026-12-17）**：**P22 L3 暂缓；P22+P23 合并为一个候选**，在**含 P22+P23 累计代码/测试 + 全部 P22/P23 closeout docs 的合并候选 SHA** 上执行**一次完整 L3（T7 为唯一执行者；本团队无 T10；T7 做 L2 与最终合并候选完整 L3，T1 负责 closeout docs；不双跑/双执行人）**：完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；`apps/web/tests` 补充定向另记；失败冻结 `.local/evidence/p23/l3/<轮次>/`、分类（产品/测试/环境/共享状态）、缩小复现（repeat5 不覆盖首败）、修复落新 SHA 后重做完整 L3；同 SHA 同条件一次、默认每批最多 2 次、第 3 次须队长/用户批准并登记、不自动第 3 次；**既有 FL 例外不默认继承，须用户针对合并候选明确批准**（原始数字、不写全绿、FL 保持 OPEN）；L3 启动后候选冻结、**L3 后不追加提交（含 docs）**（确需 docs-only 回写须事先批准）；三个结论分离（L3 通过 ≠ FL 关闭 ≠ 可合并）；合并/推送/预览/迁移应用另行批准；**P22 单独 L3 未执行**；不启动 B9；不扩其他模块。
- **实施顺序/子批（建议，按派发合同）**：**P23-W0 requirements + 收口补充**（已完成：T1 规格/台账/验收/决策/文档同步；T2/T3/T5/T6R/T7/T8 18 项复核已提交；T9 基线已完成）→ **P23-W1 契约/OpenAPI/后端根因**（T2 进行中：K1 含 K1b、K2–K4、MC-01/02/05/07/09/14 服务端根因、**A-01 gate 语义、S2 联系人投影**、导出 owner 校验、**存量映射两路径纳入 bulk 256KB（P23-24：合法 1,000 可提交、1,001 显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`，非 413/ZodError/500）**、API/契约测试、`npm run openapi`）→ **P23-W2 基础资料 Web**（T3：六页签 A + 密度、批次抽屉 B、收送货/作业设置、导入导出、搜索/质量条、列宽、**S1/S2/S3**；MC-05/06/07/09/10/11/12/15/17/18）→ **P23-W3 业务配置 Web**（T6R：四块 B、字典选择器/表单异常、六参数、dateKey、S3；MC-02/08/12/17/18）→ **P23-W4 条码目录 Web**（T5：查询 B、管理目录 B、轨迹、交接两范围、旧目录、**A-01 入口守卫、key 重置、回焦、1280 首屏**、**多货主映射口径文案/旧全局标注/回归（M-01/CAT-11/BC-14；不按前缀推断、同码两货主映射不同、缺编码列不映射、legacy 只读）**；MC-03/04/13/14/16/18）→ **P23-W5 测试同步（T7 impact-map 唯一 owner）+ T7 独立验证/L2/量测 + T8 评审 + T9 设计审计 + T1 收口 docs + P22+P23 合并候选一次完整 L3（T7）**。子批 findings 关闭并复验后方可进入最终候选。
- **预计提交数**：**18–28 个提交（不含 merge commit）**：Wave 0 docs 1–2；契约/API/OpenAPI 2–4；基础资料 Web 4–6；业务配置 Web 2–4；条码目录 Web 3–5；测试同步/impact-map 2–3（T7）；修复 1–3；closeout docs 1–2。最终以确认范围/派发合同/实际 diff 为准；成员不自行提交；合并/推送/预览需用户明确批准。
- **当前状态与下一步（2026-12-17 Wave 0 收口补充，T1）**：P23 规格/验收（18 项台账 + A-01/S1/S2/S3 + G-01–G-03）/决策 P23-1…P23-56/批次/治理 §29/相关规格注记/需求与报告已交付；**18 项复核已提交（T2/T3/T5/T6R/T7/T8）；T1 收口已完成（含 T9 基线引用/对齐项关闭；只改 docs 与 `.local`，未改产品/测试/迁移/契约、未跑测试/构建/E2E/L3、未 commit/push）**；**T9 Wave 0 基线已完成（170 图/26 场景；G9 接受为 `5ba47cda` 基线证据、不重拍；9 缺口/10 模拟态见 `P23_ACCEPTANCE` §5.3）；设计复评未做；Wave 1（T2 t10）进行中；实现/整改后验证/评审/视觉/L3/用户验收未完成；P22+P23 合并候选未形成**；下一步：T2 Wave 1 完成后派发 T3 Wave 2；T6R/T5 Wave 3–4；T9 改版后在干净候选同场景/同夹具重拍并设计复评；T7 impact-map 与 L2；**P22 单独 L3 未执行（暂缓）**；合并/推送/预览/迁移应用待用户另行批准；B9 不做；FL 例外须用户针对合并候选明确批准、不自动沿用；L3 后不追加提交（含 docs）；**T8 W0-06 凭据处置交用户/队长（P23_ACCEPTANCE §9）**。

## P22 系统管理组 B + 侧边导航 + 库存查询内边距（2026-12-17 **requirements 已确认（用户“按建议”）；实现/独立验证/评审/视觉完成（T2/T3/T6R/T7/T8/T9；候选 `92ef9132`）；G-1 closed、principle gap 0；P22 组级 L3 暂缓（用户 17:35：与 P23 合并候选一起执行；P22 单独 L3 未执行）、用户验收未做、未合并/未推送**；用户 2026-12-17 已确认三项同一发布单元、全部完成后一次完整 L3；基线 **`master f3d41f3f`**；分支 `codex/p22-system-nav-shell`；主工作区；迁移 **122 文件/61 组/最新 061**，**无新迁移**；计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**；角色仅 `admin`/`operator`；不启动资料与配置组；B9 不做；合并/推送/预览/迁移应用另行批准）

- **前置与依据**：用户 2026-12-17 确认“按建议”；系统管理 B 对照与交接 `.local/evidence/system-management/2026-12-17/REPORT.md`、`DEV_HANDOFF.md`；导航原型 `.local/evidence/navigation-review/prototype.html`；`P12_ACCEPTANCE` §5（F-01/F-02/F-03）；`AUDIT_PAGE_SPEC`、`WEB_UX_SPEC` §1、`WEB_SHELL_REVIEW`；`DECISION_LOG` P22-1…P22-22；施工合同 [P22_SPEC.md](P22_SPEC.md)，验收方案 [P22_ACCEPTANCE.md](P22_ACCEPTANCE.md)，治理 `TEAM_TEST_GOVERNANCE` §28。基线 `master f3d41f3f`（P20+P21 已合并；`f3d41f3f` 为 P20/P21 closeout docs）；主工作区分支 `codex/p22-system-nav-shell`。
- **范围（三项同一发布单元）**：①**系统管理 B（六视图）**——操作记录（统计/分类前置、紧凑筛选行、高级条件抽屉；服务端 `category=business|identity|configuration` 与 `actor` 操作人精确筛选，按 `audit-registry` 映射，列表/统计/保存视图/导出/时间线同源、禁止当前页本地过滤；更新契约/API/OpenAPI、`AUDIT_PAGE_SPEC` §17；无新迁移）、账号管理（loading/error/empty/loaded 互斥；行内「调整角色」+「更多」含重置/停用启用/解绑；新建账号唯一主操作；**不做**“查看操作记录”跳转；不做账号搜索）、健康（运行可用性/监控覆盖度分离；`unsupported` 中性、`pending` 检查中、`error`/消息失败语义保持；不新增备份阈值）、备份与恢复（任务/文件/策略页内子视图、默认任务、**无 URL/深链**、恢复/清理/确认/报告/异步保留）、会计期间（24 个月列表 + 详情并排、阻断/提示语义、1280 键盘/内部滚动）、高级（仅文案明确静态清单为“操作前提醒/需现场核验”，不绑定实时、不改库存切换 API/门禁/写链）；②**侧边导航**——展开 23 项 `@ant-design/icons` 语义图标（映射表见 `P22_SPEC` §4.1；T6R 最终映射如不同按报告同步）、分组标题纯文字、折叠六组图标+浮层/active/badge/键盘保持、1280 菜单区独立滚动+底部折叠固定+轻量滚动可发现性（不挤压/无横滚）、48px 顶栏/面包屑/消息/账号保持；③**库存查询**——`.stock-query-page .wms-page-shell` 上下内边距 4px→24px（对齐库存组、非报表 16px）+ 既有 token 小补偿保 1440 ≥7/1280 ≥5 行与首行 y ≤480/≤540（不缩字号/不隐藏/不改阈值）。
- **必须守住的不变量**：**40/15/23/7** 不变；无新增/删除路由（含隐藏）/侧栏/菜单项/权限点/角色；迁移 **122/061**、**无新迁移**；不改审计写链/原始数据与追踪号保护/脱敏/只读；不改库存/单据/扫码/盘点/关账/备份恢复/库存切换 API、门禁与写链；不改报表/对账口径；不引入新 UI 库/字体/依赖（仅既有 `@ant-design/icons`）；不启动资料与配置组；B9 不做；筛选拖动/宽度偏好不做；不改 P12/P19/P20/P21 历史结论与验收数字；不写开发样本库/常驻预览库/生产。
- **涉及文件（预计，实施以 diff 为准）**：docs：新增 `P22_SPEC.md`/`P22_ACCEPTANCE.md`，更新 `DECISION_LOG` P22、本文件 P22、`PRODUCT_MASTER`、`AUDIT_PAGE_SPEC` §17、`P12_ACCEPTANCE`、`SYSTEM_MANAGEMENT_GROUP_REVIEW`、`SYSTEM_MGMT_DEV_HANDOFF`、`WEB_UX_SPEC` §1、`WEB_SHELL_REVIEW`、`TEAM_TEST_GOVERNANCE` §28、`P19_*`/`P20_*`/`P21_*` 密度注记。实现：`packages/contracts/src/{audit-registry,audit,web-list-query}.ts` 等；`apps/api/src/features/audit/**`（查询/统计/时间线/导出消费）；`apps/web/src/features/{outbound/audit,audit,system,accounts,maintenance,accounting-periods,shell}/**`、`components/BusinessList/{style.css,view-entry.ts,...}`、`components/sidebar-menu/**`、`app.tsx`（必要处）；`docs/api/{openapi.json,ENDPOINTS.md}`（`npm run openapi` 生成）；`apps/api/tests/**`、`apps/web/tests/**`、`tests/e2e/**`、`tests/e2e/impact-map.json`（新增/改名 spec 时）。
- **不做项**：账号行“查看操作记录”跳转；账号搜索/删除/第三角色/RBAC/权限点；备份子视图 URL/深链；健康新备份阈值/新采集器；高级静态清单实时联动/禁用库存切换；当前页本地过滤；审计删除/清理/分类列/导出字段改造；筛选控件拖动/宽度偏好；新路由（含隐藏）/菜单项/权限点/角色/写接口/表/列/索引/迁移；资料与配置组；B9 `/print-config`；P21/P20 重做；不改其他页面布局；自动 merge/push/预览/应用迁移。
- **验收**：按 `P22_ACCEPTANCE` 矩阵（AUD/ACC/HLT/BAK/PER/ADV/NAV/STK/DOC/REL）与 `P22_SPEC`：1440×960 + 1280×800；审计分类/操作人与跨页/统计/时间线/导出/保存视图一致；账号三态互斥/更多菜单/唯一主操作；健康 unsupported/pending/error/消息失败与覆盖度；备份三子视图/确认/报告/异步/空错/20 任务；期间并排/24 月/2026-11 阻断+余量/键盘/内部滚动；高级仅文案；导航 23 项图标/分组纯文字/折叠浮层/1280 滚动+底部固定+可发现性/顶栏；库存查询 24px + 首屏 7/5 与首行 y 门槛前后量测；E2E/单测更新；独立验证/评审/设计审计（非实现者，principle gap 0 才可进 L3）；证据只落 `.local`。
- **测试与证据**：子批只做 **L0** `npm run check:preflight` + 定向 API/契约/Web 单测 + **L1** `npm run test:e2e:impact -- --base=<ref>`（impact-map 先行、无映射 fail closed；`contracts`/`pages`/`components` 映射 `all` 时按派发合同定向 spec 集并记录清单）+ **L2** `npm run build`（T7 统一构建）；**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`**；实现阶段 T2 运行 `npm run openapi` 并核对 `docs/api` 生成物；**本批无迁移**；子批之间不并行重负载；新增/改名 spec 先同步 `tests/e2e/impact-map.json`；测试改动先证明旧写法稳定失败或规格变更，禁止删断言/加 sleep/retries/fixme/放宽阈值；不新增专门键盘 E2E（T7/T9 probe + 手动步骤 + 独立复验）；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER` P22 段；证据落 `.local/evidence/p22-*` 与 `.local/`（不进 Git）；**L3 不预写通过**。
- **组级 L3 与发布单元（用户 2026-12-17 已确认）**：三项全部完成、独立验证/评审/设计审计通过后，在**包含 P22 三项累计代码/测试 + 全部 P22 closeout docs 的最终候选 SHA** 上执行**一次完整 L3**：完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；失败冻结 `.local/evidence/p22/l3/<轮次>/`、分类（产品/测试/环境/共享状态）、缩小复现（repeat5 不覆盖首败）、修复落新 SHA 后重做完整 L3；同 SHA 同条件一次、默认每批最多 2 次、第 3 次须队长/用户批准并登记；**既有 FL 例外不自动沿用，须用户针对 P22 候选明确批准**（原始数字、不写全绿、FL 保持 OPEN）；L3 启动后候选冻结、**L3 后不追加提交（含 docs）**（确需 docs-only 回写须事先批准）；三个结论分离（L3 通过 ≠ FL 关闭 ≠ 可合并）；合并/推送/预览/迁移应用另行批准；**不启动资料与配置组**。
- **实施顺序/子批（建议，按派发合同）**：**P22-W0 requirements**（已完成：T1 规格/台账/验收/文档同步；实现未开始）→ **P22-W1 契约/API**（T2 审计 `category`/`actor`、映射、查询/统计/时间线/导出同源、OpenAPI 生成、API/契约测试）→ **P22-W2 系统管理 Web**（T3 账号/健康/备份/期间/高级；后续操作记录 Web B + 测试）→ **P22-W3 导航**（T6R 23 项图标/分组纯文字/折叠保持/1280 滚动与可发现性；同步导航 E2E）→ **P22-W4 库存查询内边距**（T6R 24px + 补偿；T7 量测；不放宽门槛）→ **P22-W5 测试同步/独立验证/评审/设计审计**（T7 统一 build + 定向/L1 + 量测/截图；T8 评审；T9 非实现者设计审计）→ **P22-W6 closeout docs 入最终候选 + 一次完整组级 L3**（L3 数字/证据只落 `.local` + 用户报告；不预写通过）。T2/T3/T6R 子批并行时按文件范围分工（契约由 T2 单改；Web 操作记录与系统管理五视图分文件）；子批 findings 关闭并复验后方可进入最终候选。
- **预计提交数**：**10–14 个提交（不含 merge commit）**：requirements docs 1；契约/API/OpenAPI 1–2；系统管理 Web（五视图/操作记录）2–3；导航 1–2；库存查询 1；测试同步/impact-map 1–2；修复 0–2；closeout docs 1。最终以确认范围/派发合同/实际 diff 为准；成员不自行提交；合并/推送/预览需用户明确批准。
- **当前状态与下一步（2026-12-17 T10 收口；用户 17:35 新指示 L3 暂缓）**：**实现/独立验证/评审/视觉完成**——T2 审计后端/契约/OpenAPI（`category` business/identity/configuration + `actor`；140 动作→91/15/34；列表/统计/时间线对象/导出同谓词；无新迁移、权限不变）；T3 系统管理 Web 六视图；T6R 导航 23 项图标 + 真实滚动容器提示、库存查询 24px+16px 补偿（净 +4px）。T8 评审 t7/t8/t9/t10/t11 pass（t11 1 medium F-01 经 t12 修复 t13 复评 pass；F-02/F-03 low 已补、F-04 留用户）、t18/t19/t22 pass；T7 t14 L2 首轮未通过（2 产品 F-PROD-01/02 + 2 测试 F-TEST-01/02）→ 修复 `78922e50` → T7 t20 定向重验 **134/134、22 spec、`retries=0`/`workers=1`、exit 0**；T7 t23 G-1 定向重验 **20/20**、preflight/build exit 0（dist 163/8,156,391/聚合 `88be19be…`）；T9 t15 首次审计 principle gap=1（G-1）+7 acceptable deviations+残余 → T3 t21 修复 `92ef9132` → T8 t22 pass → T7 t23 20/20 → T9 t24 **G-1 closed、principle gap=0、审计门禁通过**。候选：`71fc6ca8`（T1 docs）→ `81a61011`（实现）→ `78922e50`（L2 修复）→ `92ef9132`（G-1 修复）；相对基线 83 文件（+4049/−737）；40/15/23/7、迁移 122/61/最新 061、无路由/权限/角色/依赖变更。**T10 收口只改 docs 与 `.local`（本文件、`P22_SPEC`、`P22_ACCEPTANCE`、`DECISION_LOG` P22-17…P22-22、`AUDIT_FINDINGS` AF-P22-*、`E2E_FLAKE_LEDGER` P22 段、`PRODUCT_MASTER`、`P12_ACCEPTANCE`、`TEAM_TEST_GOVERNANCE` §28、`.local/p22-test-ledger.md`、`.local/evidence/p22/t10/closeout.md`），未改产品/测试/迁移/契约、未跑测试/构建/L3、未 commit/push。** **P22 组级 L3 暂缓：按用户 2026-12-17 17:35 新指示，与 P23「资料与配置组专项整改」一起在合并候选上执行；P22 单独 L3 未执行**；用户验收未做、未合并/未推送/未预览/未应用迁移；F-01/F-02 实现/验证通过但不写已关闭（P22 验收未执行）；F-03 按静态提醒口径保留；R-2…R-7/D-1/F-04 与 7 acceptable deviations 保留待用户（不阻断 L3）；**下一步：captain 提交 closeout docs 入候选并冻结；等待用户对 P23 的安排；P22 组级 L3 与 P23 一起在合并候选上执行一次（完整 test + 完整 E2E 主/目录分别、`retries=0`、`workers=1`、独立临时库）→ 结果只落 `.local` 与用户报告；合并/推送/预览/迁移应用待用户另行批准**；资料与配置组不自动启动（P23 由用户另行安排）；B9 不做；FL 例外须用户针对合并候选明确批准、不自动沿用；L3 后不追加提交（含 docs）。

## P21 入出库柜号功能优化（2026-12-17 **requirements 已确认（D1–D7 全部按建议；P20 未执行 L3 与 P21 L3 在 P21 最终候选合并执行，用户提前授权见 P21-20）；实现/独立验证/评审/视觉完成（T7 L2 pass t34、T9 视觉 pass t37、T8 终审 pass t39）；L3 R1 已执行未通过（`d2c3340b`；P21-23）；修复 `36f7483b`（T8 t42–t45 pass、T7 t51 定向 pass、五项定向关闭）；完整 L3 R2 待新候选（用户 2026-12-17 已提前授权直接跑）；未合并/未推送/未预览/未最终验收**；起点为 P20 冻结分支 `47ca3862`；P20+P21 候选分支 `codex/p20-p21-candidate`（requirements commit `1d32b800`；修复提交 `36f7483b`；dist 163 files/8,138,033 bytes/index `1a39dfbd…`/聚合 `97de5ad5…`；相对 `a557b326` 变更：列顺序 + 报表历史）；迁移 **061**（`061_outbound_trip_container_no`，P21 后 **122 文件/61 组/最新 061**）；计数保持 **40 path / 15 hideInMenu / 23 侧栏 / 7 报表**；**T10 R1 收口未改产品代码/测试/迁移、未跑测试/构建/L3、未 commit/push；实现/修复由成员按合同完成**；**P21 的 L3 按 P21-20 与 P20 在 P20+P21 组合候选执行；用户已提前授权 P21 完成后直接执行**；A+B 本批统一验收，C 后续，计费不做）

- **前置与依据**：用户 2026-12-16《入出库柜号功能优化——业务需求确认书》（`.local/requirements/p21-inbound-outbound-container-number.md`，用户选择 B：出库每趟一个柜号）；T2《数据库/接口/契约/迁移方案》（`.local/evidence/p21-requirements/db-api-plan.md`）与 T3《Web 页面布局/交互/影响范围方案》（`.local/evidence/p21-requirements/web-layout-plan.md`）；基线 **P20 冻结 `47ca3862`**（P20 未合入 master；P21 不修改 P20 规格/验收/收口结论，不干扰 P20 收尾）；独立于 P20-32 库存筛选区修补；施工合同 [P21_SPEC.md](P21_SPEC.md)，验收方案 [P21_ACCEPTANCE.md](P21_ACCEPTANCE.md)，决策 `DECISION_LOG` P21-1…P21-20，报告 `.local/evidence/p21-requirements/spec-report.md`、`spec-revision.md`、`spec-revision-r2.md`、`confirmation-2026-12-17.md`；评审证据 `review-t7.md`、`review-t8.md`、`review-t7-r2.md`、`review-t8-r2.md`、`review-t8-r3.md`（round 1 findings 关闭、round-2 复评/窄复核 pass；仅 requirements 文档评审，非用户确认/验收）。**P21 起点包含 P20 冻结代码；按用户 2026-12-17 与 P21-20，P20 未执行 L3 与 P21 L3 在 P20+P21 组合候选合并执行；资料与配置组/系统管理组未启动、不纳入；合并/推送/预览仍需用户另行明确批准。**
- **范围（A+B 同一批统一验收）**：A = 柜号字段（选填/≤64/trim/自由输入/不校验 ISO/可重复/不参与库存；入库一单一个；出库每趟一个）、唯一迁移 061（`outbound_trips.container_no`，零回填/无唯一/无索引、旧库降级、**旧库首趟未传/空/null 不套计划默认且成功、仅显式非空写 409**、`p61Ready` 先判 `p51Ready`/表存在、up preflight/down 守卫）、既有 trips/shipments 命令与契约/API/OpenAPI 增量、表单（柜号移出补充信息至车号旁常驻、删除重复输入/摘要/自动展开触发、草稿/回填/复制清空、确认弹窗为当前趟柜号主要编辑入口、换车同车号拦截/422、趟次只读展示）、列表（独立柜号列、车号文案统一、多趟摘要+Popover 完整查看、已有列设置/默认视图自动补列保留原设置**但仅入/出库 kind 归一化、其他页不变**）、快速预览/详情顶部摘要/发货记录/趟次记录（详情单据信息空柜号局部 `—`、不改共享 helper）、导出（**保持既有可见列导出；P8 陈旧文本仅文档对齐**）；B = 顶部综合搜索 + 高级筛选独立柜号 + 多趟任一命中/去重/合计/UI 链路。C（打印模板、计费模块/费用快照/按柜收费、完整更正留痕）**后续**；计费预留**不做**（用户未定）。
- **必须守住的不变量**：**40/15/23/7** 不变；不新增/删除 Web 路由（含隐藏）/侧栏/权限点/角色；唯一迁移 061，无 `outbound_shipments` 新列/无新表/不改 `outbound_orders`/`outbound_trip_vehicle_changes`/库存/流水表；不新增写接口/写链；不改库存计算/有效量/桶/流水/状态机/确认/撤销/更正/审计动作集；不新增 UI 库/字体/依赖；不改报表/月单/对账柜号口径（出库报表明细仍计划柜号；仅 D7 报表明细扩展列标签按 2026-12-17 用户确认改「车号」）；主数据车辆档案/导入模板仍称「车牌」，入出库业务零「车牌」；PDA/小程序零改动、不验收；不新增柜号/趟次排序；不做筛选控件拖动手柄/筛选宽度偏好保存（表格列既有调宽/列偏好继续）；不改 P20/P18/P19 历史结论与验收；不改 `routes.ts`/侧栏/权限；不动既有 FL 例外。
- **涉及文件（预计，实施阶段以 diff 为准）**：docs：新增 `P21_SPEC.md`/`P21_ACCEPTANCE.md`；更新 `DECISION_LOG` P21 段、`IMPLEMENTATION_PLAN` P21、`PRODUCT_MASTER` P21、`P15_SPEC`、`WEB_UX_SPEC` §14.13/§14.15/§14.18/§14.19、`PAGE_REDESIGN_SPEC` P21、`P5_1_SPEC` P21、`LIST_DEFAULT_VIEW_SPEC` P21、`MASTER_DATA_SPEC` 车辆节注、`INBOUND_OUTBOUND_LIST_REDESIGN` 顶部指针、`TEAM_TEST_GOVERNANCE` §27（生效）。实现期：`packages/contracts/src/{outbound-trips,outbound-shipments,web-list-query,web-list,list-display,report-fields,audit-registry}.ts`；`apps/api/migrations/061_outbound_trip_container_no.{up,down}.sql`；`apps/api/src/db/{migrate,schema-support}.ts`；`apps/api/src/features/{trips,shipments,web-lists,web-exports}/**`；`docs/api/{openapi.json,ENDPOINTS.md}`（`npm run openapi` 生成）；`apps/web/src/features/{inbound,outbound}/**`、`apps/web/src/components/BusinessList/**`、`features/master-data/party-fields.tsx`/`vehicle-field.tsx`（仅必要处）；`apps/api/tests/**`、`apps/web/tests/**`、`tests/e2e/**`、`tests/e2e/impact-map.json`。**不修改** P18/P19/P20 历史验收记录；不改既有 053–060 迁移。
- **验收**：按 `P21_SPEC` 与 `P21_ACCEPTANCE` 的 A/B 矩阵（字段/入库、多趟写入/换车/取消/历史、表单/草稿/复制、列表列/摘要/Popover/旧偏好/默认视图、预览/详情/记录、搜索/筛选去重与统计、导出、迁移 061 up/down/旧库/指纹、角色/旧能力/旧 URL 回归、双宽视觉与 A1–A10 可访问性）。**实现完成；T7 L2（t34）、T9 视觉（t37）、T8 终审（t39）独立验证/评审/视觉已记录；`P21_ACCEPTANCE` 78 行按证据更新；L3 未执行（待 P20+P21 组合候选，P21-20）**。用户 2026-12-17 已确认 D1–D7 全部按建议及 P20+P21 组合 L3（P21-19/P21-20）。迁移相关在 L2 加 up/down/再 up、旧库首趟未传/空/null 不套计划默认、仅显式非空 409、历史空值/数据指纹/结构核对；视觉 1440×960 + 1280×800 真实构建截图存 `.local/evidence/p21-*/`；设计理念审计由非实现者在 L3 前执行；证据只落 `.local/`。
- **不做项**：计费/费用快照/按柜收费/计费预留；打印模板；完整更正机制/柜号更正留痕/已结算处理；新增路由（含隐藏）/侧栏/权限/角色；新增写接口/写链；061 之外迁移/表/列/索引/唯一约束；改库存/单据/报表/对账/端侧；新增出库复制入口；强制冻结/新增排序/行展开/按趟拆行导出/独立发货明细导出/`matched_lines` 叠柜号/导出字段多选面板；筛选控件拖动/宽度偏好；新 UI 库/字体/依赖；资料与配置组/系统管理组改造；P20 整改重做；自动 merge/push/重建预览；自动沿用 P20-33 或既有 FL 例外。
- **执行门禁与停止报告**：**当前 P21 实现/独立验证/评审/视觉完成；L3 R1 已执行未通过（`d2c3340b`）；修复 `36f7483b`（T8 t42–t45 pass、T7 t51 定向 pass）；完整 L3 R2 待新候选；未合并/未推送/未预览/未最终验收**；T10 R1 收口只改 docs 与 `.local` 报告/台账，未改产品/测试/迁移，未跑测试/构建/L3，未 commit/push；**P21 实现由成员按派发合同完成**。T7/T8 评审 `needs_revision`/`reject` 须修订并复评；用户已确认 D1–D7 全部按建议（P21-19）；`DECISION_LOG` P15-2/P8L-1 已由收口人标为「部分已废弃/更正（自 2026-12-17 生效）」并保留原文；**L3 按 P21-20：P20 未执行 L3 与 P21 L3 在 P21 最终候选合并执行，用户提前授权 P21 完成后直接执行；合并/推送/预览仍需另行批准**；不自动沿用既有 FL 例外。实现中若需新增路由/表/列/权限/角色/UI 库/写接口/计费/报表口径/端侧，或与确认书/规格/DOMAIN_RULES 冲突无法裁定，或需降低覆盖/删断言/放宽阈值，立即停止报告队长/用户；不自行扩范围；成员不自行提交。
- **实施顺序/波次（P21 已确认；按派发合同执行）**：**W0 requirements**（已完成：T1 规格/台账/验收方案/影响与计划；round 1 按 T7/T8 findings 修订，round 2 低风险收口完成；T7/T8 复评/窄复核 pass；用户 2026-12-17 已确认 D1–D7 与 P20+P21 组合 L3）→ **W1**（已完成：T2 后端/061/契约/OpenAPI + API 定向 14/152 批；旧库首趟不套计划默认/仅显式非空 409、`p61Ready` 未 053 防护/迁移链）→ **W2**（已完成：T3 Web 表单/列表/预览/详情/确认/趟次/导出 + T6R 列合并/共享配套；Web 测试与受影响 E2E）→ **W3**（已完成：T7 L2 t34 pass、T9 视觉 t37 pass、T8 终审 t39 pass）→ **W4**（进行中：T10 closeout docs 已写；**待 closeout docs 入最终候选 SHA 后由 T10 执行 P20+P21 组合 L3**；用户 2026-12-17 提前授权直接跑；主/目录分别执行/记录/判定；合并/推送/预览仍需另行批准）。A/B 可分期开发验证，但同一 P21 发布/验收单元；不得将 B 变成未验收后续。
- **测试与证据**：W1/W2 子批只跑 L0 `npm run check:preflight` + 定向 API/单测 + L1 受影响 E2E（`test:e2e:impact`；`impact-map` 无映射 fail closed；contracts/pages/components 映射 `all` 时用用户确认的定向 spec 集并记录）；L2 `npm run build` + 定向 API/单测 + L1/定向 E2E；迁移相关加 up/down/再 up、旧库首趟未传/空/null 不套计划默认、仅显式非空 409、历史空值/数据指纹/结构核对；键盘验证沿用 P20 T12-F-04 裁决②（不新增专门键盘 E2E，一次性只读 probe + 手动步骤 + 独立复验，既有键盘 E2E 回归）；列合并仅入/出库 kind，其他页旧偏好列序回归；新增/改名 spec 先同步 `tests/e2e/impact-map.json`；测试改动先证明旧断言失效/规格变更，禁止删断言/加 retries/sleep/fixme/放宽阈值；测试改动同等评审/登记；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER` P21 段；证据（命令/退出码/实际数字/截图/量测/失败冻结/隔离数据）只落 `.local/`（不进 Git）；**L3 不预写通过**；按 P21-20，P20 未执行 L3 与 P21 L3 在 P21 最终候选（`master@73dd6d86` + P20 累计代码 + P21 实现/测试 + 全部 P20/P21 closeout docs）合并执行，用户已提前授权 P21 完成后直接执行；在最终候选 SHA 上完整 `npm run test` + 完整 `npm run test:e2e` 主/目录分别执行/记录/判定（`retries=0`、`workers=1`、独立临时库、清端口与 `maozhi_test_*`），失败冻结/分类/隔离/新 SHA 完整重做；同 SHA 同条件一次、每批默认最多 2 次、第 3 次须批准并登记；通过 ≠ FL 关闭 ≠ 可合并。
- **预计提交数**：**9–11 个提交（范围 8–12，不含 merge commit）**：requirements docs 1；迁移/后端/契约 2–3；Web 2–3；测试同步/impact-map 1–2；修复 1；closeout docs 1。最终以用户确认/派发合同/实际 diff 为准；成员不自行提交；合并/推送/预览需用户明确批准。
- **当前状态与下一步（2026-12-17 T10 L3 R1 收口）**：**实现/独立验证/评审/视觉完成；L3 R1 已执行未通过（`d2c3340b`；P21-23）；修复 `36f7483b`（T8 t42–t45 pass、T7 t51 定向 pass、五项定向关闭）；完整 L3 R2 待新候选（用户 2026-12-17 已提前授权直接跑）；未合并/未推送/未预览/未最终验收**。提交链：`65db1de5` → `f67367d8` → `9509e1d0` → `60e34b88`/`db5b06eb` → `3e979bb2` → `e61a92e7`（P20 a11y 修复 t31）→ `a557b326`（T3 t35 视觉修复）→ `48397fd8`（T1 docs）→ `d2c3340b`（closeout docs；候选）→ **`36f7483b`（L3 R1 修复：列顺序/报表历史/测试漂移）**。**验证**：T7 L2（t34）、T9 t37、T8 t39 均已记录；**L3 R1（`d2c3340b`）未通过**：完整 `npm run test` 1149 tests / 1147 pass / 2 fail / exit 1（4097.4s）；完整 `npm run test:e2e -- --retries=0 --workers=1` 主 711 pass/6 fail（exit 1）+ 目录 22/22 pass（exit 0）、总 exit 1（5497.8s）；8 失败=产品 2（E3 P21 列序/E6 P20 报表历史）+ 测试 3 项/6 条（U1/U2/E1+E2）+ FL-09/FL-20（环境/性能，保持 OPEN）；修复提交 `36f7483b`（T6R t42/T5 t43/T2 t44/T3 t45/T1 t50）；T8 review-t42–t45 pass、T7 t51 定向复验 pass（dist 163/8,138,033/`1a39dfbd…`/`97de5ad5…`；API 5/5、Web 116/116、map 14/14；定向 E2E 17 spec/113 tests 通过；五项定向关闭）；FL-09 T7 隔离 2/10（52–62ms）、FL-20 12/12 未复现。**待办**：①captain 提交本批 closeout docs 入新候选 SHA；②T10 在新候选 SHA 上按 P21-20 执行一次完整 P20+P21 组合 L3 R2（完整 `npm run test` + 完整 `npm run test:e2e` 主/目录分别、`retries=0`、`workers=1`、独立临时库、清端口/`maozhi_test_*`；结果只落 `.local/p21-test-ledger.md` 与用户报告）；L3 通过后不追加提交（含 docs）；③FL-09/FL-20 例外须用户针对组合候选明确批准（不自动沿用）；合并/推送/预览/061 应用待用户另行批准。**残余**：R-01/R-02/R-03/F-03/F-04、T36、T29 R2-F-01、T7-T33-O1、T3/T7 low 保留（不写成已关闭，见 `P21_ACCEPTANCE` §11、`DECISION_LOG` P21-22/P21-23）。**P20 未验收；P20 单独 L3 未执行；资料与配置组/系统管理组未启动、不纳入；计费不做；P20-32 不变；061 未应用任何常驻/预览库。**

## P20 P18/P19 二次专项整改（2026-12-16 **Wave 0–7 收口完成（独立结论：T9 第 08 项 F01–F04 pass、W7-V03-01 closed、W7-08-F03-01…04 resolved、W7-08-F03-05…09/F04-R01…R13 low 保留、T113-F-01/T7-L2-F01 closed；T7 L2 pass、T8 终审 pass；V08 方案 A 已实施（Wave 3 t57 `98198395`）/T9 t97 审计通过（P20-34；R-V08-01 low 证据时效）；Wave 7 残余/边界见 `P20_ACCEPTANCE` §11）；**P20 未验收；P20 单独组级 L3 未执行；按 P21-20（2026-12-17）与 P21 在 P20+P21 组合候选执行；未合并/未 push/未重建常驻预览**；基线 `master@73dd6d86`，分支 `codex/p20-p18p19-rectification`，迁移 **120 文件/最新 060**，计数保持 **40 path / 15 hideInMenu / 23 侧栏 / 7 报表**）

- **范围与依据**：按 2026-12-15 第一阶段只读审查（`.local/evidence/p18-p19-audit-73dd6d86/PHASE1_REPORT.md`）与 T7/T8/T9 findings 修订（r3 纠正 R05 口径并回填 L0/build；r4 按用户 2026-12-16 回写 V08 A、S02 客户图拦截、S07/N10 精确身份、旧参范围、密度行高口径与复评状态），对 P18/P19 合并后做二次专项整改：P0/P1/P2 覆盖 **S01–S10、R01–R10、N01–N17、V01–V13 及同类问题**（库存组 11 页 + 报表组 8 页/入口，共 19 页）；包括库存选择精确身份/客户图/只看已选/重核/详情流水范围、库龄货主/层与待发、cells 三态与 as-of cellsMeta；报表下钻月份/方向互斥/相关分析白名单/撤销筛选（**明细保留撤销筛选/旧 URL；流水不新增撤销筛选；明细→流水链接规则**）/汇总方向类型筛选/周转原因/KPI 单位/库龄原因/规格术语/盘点差异排序与方向/单位精度；19 页必测状态/交互/抽屉/弹窗、V10 组件矩阵、V12/N17 可访问性、首屏行数硬门槛与不缩字号（允许合理收拢行高/间距并记录前后对比）、五类标记/严重度/T9 报告模板、原型分组来源与同数据三方证据。施工合同 [P20_SPEC.md](P20_SPEC.md)；验收方案 [P20_ACCEPTANCE.md](P20_ACCEPTANCE.md)（**Wave 7 收口已记录（§11）；P20 未验收，不写通过结论**）；决策 `DECISION_LOG` P20-1…P20-35；页面/规格同步见 `P20_SPEC` §3 与 `REPORTS_PAGE_SPEC` §0.12、`P18_SPEC` §11、`P19_SPEC` §10、`STOCK_PAGE_SPEC`/`STOCK_GROUP_V2_SPEC` P20 段、`TEAM_TEST_GOVERNANCE` §25/§26；交接 `.local/p20-wave0-handoff.md`。
- **必须守住的不变量**：**40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**；**不新增/删除 Web 路由（含隐藏）、侧栏项、权限点、角色**；**不新增迁移**（120 文件/最新 060，`apps/api/migrations/**` 零 diff）；不改库存/单据/盘点/对账写链、确认口径、事务、幂等、审计口径；不改库存身份/桶键/`stock_aggregate`/`stock_buckets`/`stock_journal`/`StockBalance`；不新增写接口；不引入新 UI 库/字体/图表库/服务端出图依赖/新依赖；界面零「供应商」，不展示货主编码/UUID/内部 ID/库值；包/吨独立累计、未知保持 null+原因、零库存/未找到/待选/无余额/失效分别表达；**不得缩小字号（不低于整改前基线与设计 token）；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言**；**旧参兼容仅 R06 汇总（明细原有筛选继续有效、旧流水 URL 按 R05）**、`/reports/monthly` 重定向、`/statements`、保存视图/默认视图（P10；V08 方案 A 仅六张报表、已实施（Wave 3 t57）/T9 t97 审计通过）、列设置/列 key、`viewToken`/导出三范围、`kind=stock`、`WEB_LIST_VIEW_SCHEMA_VERSION`、详情返回、键盘、legacy 8 列、旧测试旧断言保留；P18/P19 历史验收记录与结论不改写；P19 FL-09 例外不自动延续；隔离合成数据不写开发样本库/常驻预览库/生产。
- **涉及文件（预期）**：docs 见 `P20_SPEC` §3.1（含新建 `P20_SPEC.md`/`P20_ACCEPTANCE.md`、`DECISION_LOG` P20-*、`IMPLEMENTATION_PLAN` P20、`PRODUCT_MASTER`、`REPORTS_PAGE_SPEC` §0.12、`P18_SPEC` §11、`P19_SPEC` §10、`STOCK_PAGE_SPEC`/`STOCK_GROUP_V2_SPEC` P20 段、`TEAM_TEST_GOVERNANCE` §25）；实现期 `apps/api/src/features/{stock,reports,web-lists}/**`、`packages/contracts/src/{stock*,report-*,stock-journal}.ts`、`apps/api/src/openapi.ts`/`docs/api/**`、`apps/web/src/features/{stock,reports,statements}/**`、`apps/web/src/components/BusinessList/**` 及必要公共组件、`apps/web/src/pages/**`（仅必要处，不新增路由）、`apps/api/tests/**`、`apps/web/tests/**`、`tests/e2e/**`、`tests/e2e/impact-map.json`；实际以 diff 为准。**不修改** `P18_ACCEPTANCE.md`/`P19_ACCEPTANCE.md` 历史验收记录。
- **验收**：按 `P20_SPEC` §2 逐项 S/R/N/V 与 `P20_ACCEPTANCE` §3–§8 执行；每项至少负向回归+业务场景正向验证，跳转类核对请求参数/返回行/筛选回显/数据范围（不只 URL）；**19 页同数据三方证据**（库存 11 页原型 2026-12-13 final HTML；报表/对账单 8 页原型 2026-12-14 B 原型 `prototype/index.html`；整改前 `73dd6d86` 与整改后候选**强制同库/同数据快照/同场景/同视口/同条件**；原型 best-effort 逐页记录、不能同数据只作设计参考）由 T9 独立五类标记与 `aligned/acceptable deviation/principle gap`；`principle gap`、open 部分实现/未实现/与业务规则冲突默认阻断（例外须用户批准并登记）；必测状态/交互/抽屉/弹窗、V10 组件矩阵、V12/N17 可访问性清单、7 页首屏行数硬门槛（查询 ≥7/≥5、明细/流水 ≥9/≥6、汇总/库龄/周转 ≥7/≥4、差异 ≥7/≥4 且须 ≥7 行合成样本；其余 12 页无门槛）与不缩字号（允许合理收拢行高/间距并记录前后对比）、T9 报告模板按 `P20_ACCEPTANCE` §4；**V08 方案 A 已实施（Wave 3 t57 `98198395`）/T9 t97 审计通过（P20-34；R-V08-01 low 证据时效），仅六张报表、保留全部 P10 功能/当前视图及默认视图可见状态/键盘/默认视图优先级/key/schema**；V09 按 P20-5 登记与实施；N06 保留既有规则、补验收覆盖、不作待修缺陷；**S02 任一仓×品格缺口禁止生成“可发”客户图（拦截，不得仅标缺口替代；内部核对可展示净额但须明确缺口）；S07/N10 服从 S01 保留完整精确身份与原 split（不聚合/不混入未选批次等级桶层）**；**R05 新口径：明细保留撤销筛选/自身查询/`types=reversal` 旧 URL；流水不新增撤销筛选；明细→流水仅含 reversal 隐藏/禁用链接+说明、含其他类型去掉 reversal+范围提示；旧流水 URL 提示/规范化/不发送/不 422；不改 family/KPI/对账；保留 correction 正向回归**；R06 删除汇总无服务端支持的方向/类型筛选并明确处理旧 URL；**N07/N08/N13 已冻结（P20-18/19/20）**；**P20 组级 L3 与 P19 FL-09 例外不自动延续**（P20 例外须另行用户批准、记录原始数字、不写全绿）；**P20 单独组级 L3 未执行；按 P21-20（2026-12-17 用户确认）与 P21 在 P20+P21 组合候选（P21 最终候选 = `master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs）统一执行；资料与配置组/系统管理组未启动、不纳入（见 `TEAM_TEST_GOVERNANCE` §26/§27）**；**候选内 closeout 文档先写实现/独立评审/视觉结果并标 L3 未执行；L3 数字/结论只落 `.local/p20-test-ledger.md` 与用户报告，默认不回写仓库/不追加提交；L3 后 docs-only 回写须用户事先明确批准并登记（不默认）**；合并/推送/预览需用户明确批准。
- **不做项**：多租户/RBAC/审批、跨仓调拨/预占/在途、标签打印、B9、PDA/小程序、历史单据迁移、新迁移/表/列、新路由/侧栏/权限/角色、新 UI 库/字体/图表库/服务端出图、新写接口/写链、新报表中心/页内 tabs、自动 merge/push/预览重建；不把这些整改作为 P18/P19 已合并结论的追认；不把审查报告探针/历史拼图当 P20 验收证据；不写开发样本库/常驻预览库/生产。
- **执行门禁与停止报告**：Wave 0 只读规格（T1 只改 docs 与新增 `.local/p20-wave0-handoff.md`，未写产品/测试/迁移/数据库，未 commit/push，T1 不运行测试/构建；**Wave 0 纯文档批 L0/build 已由队长在 r2 后补跑成功（`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`）；L1/L2/L3 未运行；build 成功不等于功能/视觉/L3 验收**）；**T7/T8/T9 已对 Wave 0 r3 复评 pass（`.local/evidence/p20-wave0/review-T7.md`、`review-T8.md`、`review-T9.md`）；r4 用户回写；未获队长派发合同前实现成员不改产品代码**；实现中若需新增路由/侧栏/权限/角色/迁移/UI 库/新写接口/新依赖、与 P18/P19 已确认规则/DOMAIN_RULES 冲突无法裁定、或需降低覆盖/删断言才能通过，立即停下报告队长；成员不自行提交；P20 未验收；Wave 7 已收口（独立结论见 `.local/evidence/p20-wave7/`），未执行组级 L3。
- **实施顺序/波次**：**Wave 0** T1 docs + 队长 L0/build 记录（当前）→ **Wave 1** T2（库存后端/契约）+ T4（**仅 R03–R06/N04/N11/N13–N16 后端/相关分析/流水/契约；不含 R01/R02 Web**）并行 → **Wave 2** T3（库存 Web）+ T5（**报表 Web，含 R01/R02；V08 方案 A 行为/默认视图回归**）并行 + T6 独立页/预研 → **Wave 3** T6 视觉/公共组件/19 页必测状态（V 项；**V08 按 P20-21 方案 A 仅六张报表实施，保留全部 P10 功能**；V09 按登记实施）→ **Wave 4** T7 功能验证 / T8 代码评审 / T9 视觉与设计复评并行（T9 报告须按模板逐页逐状态/可访问性/行数/字号）→ **Wave 5** T10 验收/测试台账/最终候选/组级 L3/收口（P20 单独组级 L3 未执行；按 P21-20 与 P21 在 P20+P21 组合候选统一执行）。目录互斥、共享文件由 T3/T5 先提交后 T6 按顺序交接；子批不跑完整 test/E2E。
- **团队与 reasoning effort**：T1（规格/决策/验收，high）、T2（库存后端，high）、T3（库存 Web，high）、T4（报表后端，high）、T5（报表 Web，high）、T6（UI/UX/视觉/公共组件，high）、T7（独立功能验证，high）、T8（独立代码评审，high）、T9（独立视觉/设计复评，high）、T10（文档/验收/测试台账/L3 收口，low）。全部显式档位、不继承队长、不设 `max`；T7/T8/T9 不参与实现；实现者不给自己签最终评审/视觉通过。
- **测试与证据**：L0 `check:preflight`（**Wave 0 纯文档批已由队长补跑成功并记录 `.local/p20-wave0-ledger.md`、`.local/evidence/.../p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`；T1 未运行；L1/L2/L3 未运行；不把 build 成功写成实现验收**）；L1 `test:e2e:impact -- --base=origin/master`（contracts/pages/components 映射 `all` 时用合同定向、实测存在且已映射的 spec 集并记录清单；无映射 fail closed）；L2 `build` + 定向 API/单测 + L1/定向 E2E；L3 按 P21-20（2026-12-17 用户确认）与 P21 在 P20+P21 组合候选 SHA（`master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs；资料与配置组/系统管理组未启动、不纳入）统一执行，用户已提前授权 P21 完成后直接执行，P20 单独 L3 未执行；在最终候选 SHA 一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；失败冻结/分类/隔离/新 SHA；不删断言/不放宽/不加 retries/sleep/fixme；`impact-map` 先行；数字/证据只落 `.local/`（三方证据、必测状态、行数/字号/可访问性、隔离数据脚本、台账、失败冻结、`p20-wave0-ledger`）；纯文档 Wave 0 按治理 L0+build、不跑 E2E（已补跑成功；L1/L2/L3 未运行）。
- **预计提交数**：**14 个提交（范围 13–16，不含 merge commit）**——T1 docs 1；T2 2；T3 2；T4 报表/流水后端/契约 2；T5 报表 Web（R01/R02）2；T6 视觉/公共组件（含必测状态）2；修复 1；T10 验收/台账/closeout docs 2（含 `AUDIT_FINDINGS` P20、`E2E_FLAKE_LEDGER` P20；候选内标 L3 未执行；L3 结果只落 `.local`+用户报告）；由队长协调、成员不自行提交；合并/推送/预览需用户另行明确批准；L3 后默认不追加提交（含 docs），L3 后 docs-only 回写须用户事先明确批准并登记（不默认）。
- **当前状态（Wave 0，2026-12-16，r4；历史记录，现状见下方 Wave 7 收口与下一步）**：本 P20 段为 docs-only 规格/计划/验收方案交付（r2 已按 T7/T8/T9 findings 与队长补充修订；r3 纠正 R05 口径并回填 L0/build 记录；r4 按用户 2026-12-16 回写 V08 A、S02/S07/N10、旧参范围、密度口径与复评状态）；**T7/T8/T9 已对 Wave 0 r3 完成复评 pass（`.local/evidence/p20-wave0/review-T7.md`、`review-T8.md`、`review-T9.md`，由审阅人写入）；r4 为用户回写，不表示 P20 实现/视觉/L3/验收通过**；**P20 未实施、未视觉复检、未组级 L3、未验收**；**Wave 0 纯文档批 L0/build 已由队长在 r2 后补跑成功（`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`），L1/L2/L3 未运行；build 成功不等于功能/视觉/L3 验收**；**V08 已确认方案 A（P20-21，仅六张报表，待 Wave 3 实施）**；**R05 新口径：明细保留撤销/旧 URL、流水不新增撤销筛选、明细→流水链接按规则禁用/去 reversal+范围提示、旧流水 URL 规范化、保留 correction 回归；S02 客户图拦截；S07/N10 服从 S01 完整精确身份；N07/N08/N13 已冻结；S01 默认保留完整精确身份（整款入口单列待确认）**；基线 `master@73dd6d86`、分支 `codex/p20-p18p19-rectification`；P18/P19 历史段落保留；未修改 P18/P19 历史验收记录；交接 `.local/p20-wave0-handoff.md`。
- **Wave 7 收口与下一步（2026-12-16）**：Wave 7 提交（分支记录）：`d6b0ae3d`（T5 reports-ledger 等待动画，T113-F-01）、`93051dbe`（Wave 6 01–06 修复+测试+docs）、`3588a7aa`（docs P20-32/33 范围/延后）、`010edfdd`（V03 筛选宽度/按钮 middle）、`6f6962e4`（F03 四项 medium 修复）、`5948a772`（V03 1280 筛选单行）、`182ae22b`（T7-L2-F01 stock-movements 选择器修复，仅 spec）；P20 未验收；**P20 单独组级 L3 未执行（P20-33 延后至组合候选）**；T9 第 08 项 F01–F04 pass（F01/F02/F03 closed、F04 closed as low residual；W7-08-F03-01…04 resolved；W7-08-F03-05…09 与 F04-R01…R13 low 保留）；W7-V03-01 closed（1280 筛选单行/首屏 5 行；18px W6-07-O1 既有 low 原样保留）；T12-F-01/F-02 resolved、T12-F-03 更正、T12-F-04 按裁决②不新增键盘 E2E；T113-F-01 closed（T5 `d6b0ae3d`，T7 L2 新字节 reports-ledger 首跑 5/5）；T7-L2-F01 closed（t24 `182ae22b` 仅 spec 修复，T7 t25 首跑 2/2、repeat3 6/6）；**T7 L2 pass**（t17 首跑 20 spec/168 用例 167/167+1 测试漂移；Web 24/24、API 5/5、preflight/build exit 0；dist `2a94d89b` 163 files/8,117,897 bytes）；**T8 终审 pass**（`.local/evidence/p20-wave7/t8/final-review.md`：无代码/门禁阻断；40 path/15 hideInMenu/23 侧栏/7 报表、迁移 120/060 零 diff、无新路由/侧栏/权限/写链/依赖/缩字号）；**V08 方案 A 已实施（Wave 3 t57 `98198395`）/T9 t97 审计通过（P20-34；R-V08-01 low 证据时效）**；**口径纠偏**：Wave 7 增量零 API/契约/OpenAPI，P20 累计 vs master 含 Wave 1–3 已评审只读查询契约/OpenAPI 增量（P20-25/26/27），无写接口/路由/权限/迁移；**残余/边界**：W7-08-F03-05…09、F04-R01…R13、18px W6-07-O1、R-V08-01、OBS 低观察、无键盘 E2E（裁决②）、U-05/U-06 retained、F-01…F-07/U-01…U-04 历史不改写；计费/打印/更正后续不在本批；**未合并/未 push/未重建常驻预览**；**下一步**（2026-12-17 更新）：P20 未执行 L3 与 P21 L3 按 P21-20 在 P20+P21 组合候选执行（组合候选 = `master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs；资料与配置组/系统管理组未启动、不纳入；P21 实现/独立验证/评审/视觉完成；组合 L3 R1（`d2c3340b`）已执行未通过、修复 `36f7483b`、L3 R2 待新候选（P21-19/P21-20；P21-21；P21-23）；P20 回归（E6/U1）已由 `36f7483b` 修复；P20 证据/视觉结论仍绑定 P20 分支 SHA，P21 改动触及 P20 页面/共享组件/测试面须补验 T7/T9/T8；FL 例外须针对组合候选另行明确批准；组合 L3 通过 ≠ FL 关闭 ≠ 可合并）；详见 `TEAM_TEST_GOVERNANCE` §26/§27 与 `DECISION_LOG` P20-33（范围调整注记）/P20-34/P20-35、P21-19/P21-20。

## P19 库存组定稿还原与整改（2026-12-15 **实现/验证/评审/设计复评完成（T30 r2/T35/T37 pass）；P0/P1/P2 32/32 关闭；T8/T11 findings 全部关闭；P18 已合并 master `2a73e1b2`；master 现为 P18 收尾 docs `efcfbf20`；P19 已合入 master（merge `f7e5a794`，代码树 `50d8de53` 未变）；L3 R2（`fe2fa290`）未通过；第 3 次 L3（R3，`ae1f5e2b`）单测 1121/1121、E2E 主 684/686（仅既有 FL-09 56/60ms）、目录 22/22，按用户 P19-22 例外不写全绿、候选可交付；**P19 最终候选 `94d89937` 已入 master；P19 已以 `--no-ff` 合并 master `dca16a9a` 并 push（`origin/master` 同步）；合并后收口 docs 本次提交后 `--no-ff` 合入 master；常驻预览待按最终 master 重建**；生产/设备/现场验收未做**）

- **范围与依据**：按 2026-12-14 独立审查（`.local/evidence/stock-implementation-review/2026-12-14/HANDOFF.md`、`REPORT.md`、`html-comparison/REPORT.md`、22 组对照 `html-comparison/index.html`）与 2026-12-13 最终 HTML（`.local/evidence/stock-review/2026-12-13/final/index.html`，SHA-256 `356CF268973AD38FAAC46029880FEE63B338F0CD20DB1B5C984710EC708E7275`）对库存组 11 页（6 侧栏 + 5 内部）作定稿还原与整改：P0 数据/范围正确性（统一选择、跨搜索保留、出图前重核、客户图范围、批号/等级、清单消歧与未解决阻断、统一生效条件、查询→截止/按已选查截止、精确商品 003 vs 1003、草稿禁导出、版本令牌全明细、服务端全量预览、D1/D2/D3、零库存/状态语义）；P1 定稿核心（综合搜索、三款并排核对、按货主显示方案与客户图配置、客户图分行/字段/复制、分行取消单货主单商品限制、截止型号候选、Excel 格式）；P2 页面/密度/连续录入跨页与重量恢复（查询 1280≥5/1440≥7 行、循环盘点列表未盘/差异筛选、全仓/循环/桶层跨页、重量建议/手改/恢复/来源持久化、新建盘点指定商品上限 200、异常包核对摘要、概览留白/缺口下钻、详情返回/KPI 单位）。合同 [P19_SPEC.md](P19_SPEC.md)；决策 [DECISION_LOG.md](DECISION_LOG.md) P19-1…P19-17；同步规格见 `P19_SPEC` §1.6。
- **必须守住的不变量**：**40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**；**不新增 Web 路由（含隐藏）/侧栏/权限点/角色**；**唯一迁移 060**（通用显示方案版本/头表 + `stocktake_readings`/`cycle_count_readings` `weight_source`；迁移 118/059→120/060；不得另建 061）；不改库存键/桶键/`stock_aggregate`/`stock_buckets`/`stock_journal`/`StockBalance`/库存写链/确认口径/审计口径（新增 admin 配置审计 `stock.display_plan.save` 与 owner capability `display` 段除外）；不引入新 UI 库/字体/图表库/服务端出图依赖；零「供应商」、零货主编码/UUID/内部 ID 展示；不写死货主/仓库/商品；读接口零写入；旧 URL/参数、`kind=stock` 保存视图与列 key、列设置、Peek、调整二次确认、详情返回、键盘、legacy 8 列、旧测试与旧断言不删除；P17 FL-09/FL-20 例外不自动作为 P19 合并授权；原型演示/角色切换/模拟写入不进入产品。
- **涉及文件（预期）**：docs 见 `P19_SPEC` §1.6；实现期 `apps/web/src/features/{stock,stocktake,cycle-count,exception-packages}/**`、`apps/web/src/components/BusinessList/**`（统一选择）、`apps/web/src/features/master-data/owner-capability*`（v2 display）；`apps/api/src/features/{stock,stocktake,cycle-count,exception-packages,web-lists,master-data}/**`、`apps/api/src/db/**`（060 登记/迁移链）；`packages/contracts/src/{stock-as-of,stock-details,stocktake,cycle-count,owner-capability,web-list-query}.ts`；`apps/api/src/openapi.ts`、`docs/api/**`；`apps/api/migrations/060_*`；`tests/e2e/**`、`tests/e2e/impact-map.json`、`apps/api/tests/**`、`apps/web/tests/**`；实际清单以实现 diff 为准。
- **验收**：`P19_SPEC` §3 逐项对照（P0-01…P0-15、P1-01…P1-08、P2-01…P2-09）、§3.4 22 组覆盖、§3.5 两份 REPORT/HANDOFF 映射、§6 验收矩阵 A1…A14（同样本 3 款 4 行 89 包 26.8540 吨／移除后 3 款 3 行 76 包 22.9140 吨；003 vs 1003；26A-101 21 件/6.9604；清单多候选/缺项；201 行；批号/等级筛选与导出/图片一致；同合计换明细 409；21/51 跨页未盘；重量建议/手改/恢复；多货主继承/操作员临时/第三家动态属性/零库存/长型号/大数据量/跨页/条件失效/异常恢复）、§7 五类标记逐页设计还原矩阵。子批只做 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E；组末一次完整 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库）；迁移 up/down/up 与指纹/聚合差；设计审计在 L3 前；交付 1440×960 + 1280×800 同场景截图、实际 PNG/Excel 回读与原生 Excel 打开视觉记录、未解决项。
- **不做项**：多租户/RBAC/审批、跨仓调拨/预占/在途、批次成本/标签打印、B9 打印、PDA/小程序、历史单据迁移、060 之外的迁移、生产写入、新保存视图体系、报表中心、服务端出图/新依赖、自动 merge/push；不新增「导出已选」。
- **执行门禁与停止报告**：T1 只改 docs，**用户已批准开工（批次 P19；T1 完成）**；实现中若需 060 之外迁移/列/表、新增 Web 路由/侧栏/权限/角色、引入新依赖、废弃既有业务要求、规则冲突无法裁定，或与并行批次（报表组 P18 编号已协调；本批为 P19）发生合同/迁移冲突，立即停下报告队长；不自行 commit/push；合并/推送需用户明确批准，FL 例外不构成合并授权。
- **预计子批**：**P19-A** P0 数据/范围正确性 → **P19-B** P1 定稿核心（含 060/owner capability v2/显示方案）→ **P19-C** P2 页面/密度/连续录入/重量与回归 → **P19-D** 测试同步、独立验证、独立评审、设计审计、组级 L3 与 `P19_ACCEPTANCE.md` 收口；closeout docs 入候选 SHA；L3 后不追加提交；子批不跑完整 test/E2E。由队长协调提交，成员不自行提交。

### P19 执行状态（2026-12-15 T9 收口；T38 合并态；T42 L3 R2；T44 L3 R3；T45 P18 收尾 docs 并入；T46 合并 master 与推送）

- **批次/基线/分支**：P19；基线 `master d0626ed2`；分支 `codex/p19-stock-remediation`；P19 代码 SHA **`6ca3ad7d`**（T9 closeout docs `da0f5ccb`）；**当前代码树 `50d8de53`**（含 T39/T40/T41 测试修复）；**P19 已以 `--no-ff` 合并 master `dca16a9a`**（parents `efcfbf20`（P18 收尾）+ `94d89937`（P19 最终候选，代码树 `50d8de53`）；`origin/master` 已同步 `dca16a9a`）；当前分支 `codex/p19-merge-closeout` 基于 `dca16a9a`（仅收口 docs；工作区干净）；**代码树仍 `50d8de53` 未变**；L3 R3 候选 `ae1f5e2b`；**P18 已合并 master `2a73e1b2`（L3b：单测 1101/1101、主 656/656、目录 22/22；证据 `.local/evidence/p18-l3b/`）与收尾 docs `efcfbf20` 保留；合并后收口 docs 将在本次提交后 `--no-ff` 合入 master；常驻预览待按最终 master 重建（4311/5174；替换 P18/master 预览进程 PID 5332；重建结果待队长执行后登记）**。
- **范围与不变量**：库存组 11 页定稿还原与整改；**40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**；**唯一迁移 060**（`060_display_scheme`，通用显示方案版本/头表 + 两读数表 `weight_source`；迁移 **120 文件/最新 060**；059 后仅 060）；`routes.ts`/侧栏/权限点/写链/审计口径相对基线零 diff（新增 admin 配置审计 `stock.display_plan.save` 与 owner capability `display` 段除外）；无新依赖/UI 库/字体/服务端出图；读接口零写入（13 端点指纹不变）；P17 旧能力/24 项规则保留。
- **交付**：T2/T3 后端（截止精确/令牌 v2/服务端预览/型号候选/客户图数据/060 显示方案/owner capability v2/盘点循环 nextUnrecorded/weightSource/上限 200/循环列表筛选）；T4/T5/T6 Web（查询统一选择/并排/客户图/清单/综合搜索/显示方案/密度；截止候选/精确组合/草稿守卫/版本/单家/服务端预览；盘点循环跨页/重量恢复/核对/版式）；T12/T14/T15/T16/T17/T18/T19/T20/T21 修复；T22/T24/T26/T28/T29/T31/T32/T33/T34/T36 评审修复；T27/T13 规格校正。
- **验证/评审**：T7 首轮验证（`f77467b3`，历史）；T8 needs_revision → T23 **pass**（`93ae86fe`）；T11 needs_revision → T25 R2 needs_revision（R2-01 low）→ T35 R3 **pass**（`6ca3ad7d`）；T37 增量 **pass**（无 findings）；T30 r2（`6350f7cf`）L0/build 0、API 42/42+23/23、060 up/down/再 up ok、完整基线主 88/87（T31 修）、扩展 45/44（T31/T33 修）、最终定向 stocktake 7/7、cycle-detail 5/5、stock-three-pages 32/32、stock-aging 4/4、T33 组合 36/36、T34 2、T36 4+3；合并 `674f5d39` 后 `.umi` 陈旧经 `npm run setup -w @wms/web` 重新生成，preflight/build 通过。**L3 R2（合并候选 `fe2fa290`，第 2 次）未通过**：完整单测 1121/1121 exit 0；E2E 主 680/686、目录 22/22；6 失败（5 测试侧 + 既有 FL-09）；测试侧修复 T39/T40/T41。**L3 R3（第 3 次，候选 `ae1f5e2b`，代码树 `50d8de53`）**：完整单测 **1121/1121 exit 0**；E2E 主 **686 tests：684 pass / 2 fail（仅既有 FL-09：`list-ux-a-resize` inbound 56ms、outbound 60ms；4899.6s，exit 1）**、目录 **22/22（403.3s，exit 0）**；T39/T40/T41 修复在完整默认顺序生效（cycle schedule 80/81/82、web-lists:40 四 kind、stock-three-pages:1320、stock-as-of:1403 均过）；无新增产品/确定性/共享状态失败；FL-09 保持 OPEN、FL-20 本轮通过不关闭；**按用户 P19-22 例外：不写全绿、候选可交付、不自动合并**；证据 `.local/evidence/p19-l3-r3/`、台账 §10。
- **关闭/残差**：P0/P1/P2 **32/32 关闭**；T8 13 项（F-01…F-10/L-01…L-03）与 T11 8 项（F-DR-01…F-DR-08）全部关闭；设计复评 **9 aligned / 2 low acceptable deviation / 0 principle gap**，五类标记无 `部分实现`/`未实现` open 项；残差 low：密度 8/5（硬门槛 7/5 达、优化 9/6 未达，样本差异）、1280 查询 18px 内滚、截止 1280 KPI 2×2、详情包主吨副、概览最近变动 y=1071、候选长标签 CSS 省略、T23 R-01 测试覆盖、T20 cleanup、T37 观察（共享 clone seed 缺 S9002 journal）；**未独立/未验**：真实微信客户端、原生 Excel（用 LibreOffice）、长图安全高度、写入态/异常有数据/显示方案服务端保存；生产/设备/现场验收未做。
- **候选与合并**：P19 最终候选 **`94d89937`**（代码树 `50d8de53`）已入 master；**P19 已按用户批准（第 3 次 L3 + FL-09 例外，P19-22）以 `--no-ff` 合并 master `dca16a9a`（parents `efcfbf20` + `94d89937`）并 push，`origin/master` 已同步 `dca16a9a`**；P18 合并 `2a73e1b2` 与收尾 `efcfbf20` 保留；合并后收口 docs 将在本次提交后 `--no-ff` 合入 master；**常驻预览待按最终 master 重建**（4311/5174，替换 P18/master 预览 PID 5332；重建结果待队长执行后登记）；L3 R3 候选 `ae1f5e2b` 结果仍绑定代码树 `50d8de53`（单测 1121/1121；E2E 主 684/686 仅 FL-09；目录 22/22；**不写全绿；FL-09 OPEN；FL-20 通过不关闭**）；无新依赖/新路由/新权限/写链变更；不自动第 4 次 L3。
- **与 P18 报表组协调（T46 更新）**：2026-12-14 用户选择 A——报表组保留 P18（`.local/p18-work`，`codex/p18-reports`），库存组为 P19；两批不再同名。**P18 已合并 master `2a73e1b2`（L3b 通过：单测 1101/1101、主 656/656、目录 22/22）与收尾 docs `efcfbf20` 保留；P19 已合入 master `efcfbf20`（merge `f7e5a794`）并最终以 `--no-ff` 合并 master `dca16a9a`（parents `efcfbf20` + `94d89937`），`origin/master` 同步；代码树 `50d8de53` 未变；P18 段落与 P18 收尾状态保留；迁移 060 仅本批使用；无新路由/权限/写链变化。** 详见 [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md)。
## P18 报表分析组改版（REPORTS-v2，requirements 定稿 2026-12-14 用户审查修订版 B；**实现/独立验证/独立评审完成（L2 PASS、评审 PASS、设计审计 aligned/principle gap 0）；L3 未跑、未合并/未 push**）
## P18 报表分析组改版（REPORTS-v2，requirements 定稿 2026-12-14 用户审查修订版 B；**实现/独立验证/独立评审完成（L2 PASS、评审 PASS、设计审计 aligned/principle gap 0）；L3 R2 通过（03f910fe）；已合并 master 2a73e1b2 并 push**）

- **范围与依据**：报表分析组 7 入口（6 张报表 `/reports/details`、`/reports/stock-summary`、`/reports/stock-ledger`、`/reports/aging`、`/reports/turnover`、`/reports/count-variance` + `/statements`、`/statements/:id`）按用户 2026-12-14 审查后的修订版 B 改版：按任务分型的统一壳与首屏标准、明细默认本月与快捷期间、汇总上一完整月/指标/有变动筛选与服务端排序/趋势折叠对齐 12 个月/商品规格/单导出、周转三类分类与默认排序、库龄两段构成与三快捷入口（不新增必需 API）、盘点差异默认只看差异与 1280 列宽修复、对账单只读覆盖统计与 9 列列表/详情动作层级。页面唯一口径 [REPORTS_PAGE_SPEC.md](REPORTS_PAGE_SPEC.md) §0.11；施工合同 [P18_SPEC.md](P18_SPEC.md)；对账单覆盖接口 [P5_2_SPEC.md](P5_2_SPEC.md) §11.4；决策 [DECISION_LOG.md](DECISION_LOG.md) P18-1…P18-14；审查报告与对照图 `.local/evidence/reports-review/2026-12-14/`（`REPORT.md`「第二版修订」「0.1 审查意见核对」等，不进 Git；B 原型/截图只作设计参考，不是像素验收）。基线 **`master d0626ed2`**（P17 已合并），工作区 `.local/p18-work`、分支 `codex/p18-reports`。

| 项 | 内容 |
|---|---|
| 页面 | 6 张报表 + 货主对账单列表/隐藏详情，共 7 入口。**不新增/不删除路由（含隐藏）、侧栏、权限点或角色**；`/reports/monthly` 隐藏重定向保留；`/statements` 独立第 7 入口不变。 |
| 核心能力 | 分型壳（明细/流水=筛选→紧凑合计→表格；汇总/周转=筛选→关键指标→结果→可展开趋势；库龄/差异=筛选→异常/构成→表格；对账单=业务月→覆盖/生成情况→文档列表）；默认值与 URL/个人默认视图优先级不变（P10-3）；汇总/周转/库龄/对账单覆盖 API 增量（只读）；`productModel` 由服务端补；所有筛选/排序/统计服务端全量；汇总导出只保留一处；对账单覆盖统计复用 `ownersWithData` 业务规则、无批量上限、不从无月单推断无收发。 |
| 涉及文件（预期） | docs：本批 T1 已列（`REPORTS_PAGE_SPEC`、`P5_2_SPEC`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`P18_SPEC`（新）、`PAGE_INVENTORY`、`P9_ACCEPTANCE` 注）；实现期 `apps/web/src/features/reports/**`、`apps/web/src/features/statements/**`、`apps/web/src/pages/reports/**`、`apps/web/src/features/shell/**`（零 diff）、`apps/web/config/routes.ts`（零 diff）；`apps/api/src/features/reports/**`、`apps/api/src/features/statements/**`；`packages/contracts/src/report-*.ts`、`packages/contracts/src/owner-statements.ts`；`apps/api/src/openapi.ts`；`tests/e2e/**`、`tests/e2e/impact-map.json`；`apps/api/tests/**`。实际清单以实现 diff 为准。 |
| 必须守住的不变量 | **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**；迁移 **118 文件/最新 059**，**不建 060**；`routes.ts`/侧栏/权限点/角色/迁移零 diff；报表只读、不参与库存计算；不改库存键/桶键/`stock_aggregate`/`stock_buckets`/`stock_journal`/`StockBalance`/库存与对账写链；`/statements` 独立、生成/更正/打印/快照语义与权限不变（admin 生成/更正、operator 只读）；不新增写接口；不引入新 UI 库/字体/图表库/服务端出图依赖；界面零「供应商」，不展示货主编码/UUID/内部 ID；链接/URL 不带 `viewToken`/行 token/UUID；`viewToken`/导出三范围/列偏好 key/保存视图结构/默认视图 key 不变；旧 URL/参数、`/reports/monthly` 重定向、旧测试与旧断言不删除；未知保持 `null + 原因`、不补 0、不画假图。 |
| 验收 | 页面与契约验收按 `REPORTS_PAGE_SPEC` §0.11.10、`P18_SPEC` §5 验收矩阵执行；重点：首屏 1440×960/1280×800 完整行 明细/流水 ≥9/≥6、汇总/库龄/周转 ≥7/≥4；盘点差异 **≥7 行样本后复验 ≥7/≥4**（当前 1/2 行样本，**待补验收**，不宣称达标/完成）；1280 无页面横滚、N-05/N-06 旧例外关闭；明细默认本月+快捷+空态一键上月；汇总指标/其他库存变动/有变动筛选与计数/服务端排序/趋势折叠且 12 个自然月与本期对齐（非月末 `toDay` 末月截至 `toDay`、不推未来）/规格/单导出；周转 61/16/49 三类分类与默认排序/计数/原因可见；库龄两段构成（`closingGrams−unagedGrams`）/三快捷入口（32/31，先 `band` 基础过滤再 `quick`，计数受 `band` 影响、不受 `quick` 影响）/超90天 `null+原因`/五档完整恢复；对账单覆盖四态/9 列/0 行/弹窗有数据预览/详情重印唯一 primary、更正版更多+二次确认、单版折叠；API 增量/同快照/OpenAPI 同步；无迁移/无新写接口/无新路由/无权限点。1440/1280 截图量测只存 `.local/evidence/`（不进 Git）。可接受偏差：P10 保存视图整行工具条保留（未收进「视图 ▾」），首屏行数已达标（见 `P18_SPEC` §10）。 |
| 不做项 | 新报表/报表中心/收藏页/页内报表 tabs；历史单据迁移；新迁移/表/060；库存/单据/对账写链与确认口径；新路由（含隐藏）/侧栏/权限点/角色；新 UI 库/字体/图表库；B9 打印配置/积木模板；PDA/小程序；多租户/组织权限/RBAC/审批；生产/样本库写入或造数；非报表分析组页面改版；图表导出图片/定时推送/透视表（`REPORTS_PAGE_SPEC` §14）；把 B 原型或审查报告当生产验收；自动 merge/push。 |
| 预计提交数 | **6–10 笔**（T1 规格/台账/计划 1 笔；API 增量 1–2 笔；Web 六报表与对账单 2–4 笔；测试同步/独立验证 1–2 笔；设计审计/收口 1 笔）。由队长协调提交，成员不自行提交；合并与推送须用户另行确认。 |

**执行状态（2026-12-15 最终）**：实现、L2 独立验证、L3 组级门禁与独立评审完成；分支 `codex/p18-reports`（基线 `master d0626ed2`；R1 `fb7ed649` → 测试修复 `03f910fe`）；用户批准后已 `--no-ff` 合并 master **`2a73e1b2`**（完整 SHA `2a73e1b24c38b141099aa498908a336710ea870f`；merge tree=`03f910fe`）并 push `origin/master`（`d0626ed2`→`2a73e1b2`）。L2：`check:preflight`/`build` exit 0；定向 API/单测 **87/87**（29 文件）；定向 E2E **15 spec/100 tests** 首跑 99 passed + 1 failed（测试侧 drift；task-12 修复后该 spec 3/3）；真实 1440×960/1280×800 capture **78/78**；首屏 明细 10/6、流水 10/6、汇总 9/5、库龄 8/4（firstTop 619）、周转 9/4；盘点差异样本 1/2 行（1440 firstTop 591/1280 613、可见 1，不宣称 ≥7/≥4，待补验收）。**L3 R1 `fb7ed649` 未通过**：单测 1101/1101；主 649/656（7 失败）、目录 20/22（2 失败）——FL-20×2、FL-09×2、B7d 时序、`inbound-list-chips` 5s 断言、`reports-ledger` 选择器竞态、`catalogDb` teardown×2；无已证实 P18 产品缺陷；隔离数字见 `.local/p18-l3-ledger.md`。**测试修复 `03f910fe`** 仅改 4 个 `tests/e2e/` 文件（+74/−27）。**L3 R2 `03f910fe` 通过**：完整单测 **1101/1101**（exit 0，60m50s）、完整 E2E 主 **656/656** + 目录 **22/22**（exit 0，80m30s），`retries=0`/`workers=1`/独立临时库，无失败/无 flaky/无重试，**未使用 FL-09/FL-20 例外**。**FL-09/FL-20 保持 OPEN（不因 R2 通过关闭）；B7d/新候选/catalog 族按 `E2E_FLAKE_LEDGER` P18 段登记、不因一次通过关闭。** 主预览由 lead 在 docs 收口后按 master 重建（代码树 `2a73e1b2`=`03f910fe`；API 4311 / Web 5174；以 lead 最终确认为准，不写不存在的 PID/head）。关键数据：汇总 126/23/103、趋势 `2025-12..2026-11` 对齐且趋势合计可见、非月末 12 点 `2026-01..2026-12`/`range.toDay=2026-12-14`；周转 16/61/49；库龄 126/32/31；对账单正式覆盖实测 2026-12 0/0/0/0、2026-11 1/3/0/2、2026-10 0/1/0/1、2026-09 0/0/0/0（旧原型推算 2026-10 1/1/1/1、2026-09 1/0/1/0 已作废纠正）。独立评审 **PASS**、设计审计 **aligned / principle gap 0**；residual/acceptable deviation（P10 视图整行工具条保留 acceptable deviation、盘点差异容量待补、库龄 `chart.reasons` 明细行移除、low 项）见 `P18_ACCEPTANCE` §9，不写成达标。**L3 通过 ≠ FL 关闭 ≠ 合并授权**（合并授权来自用户明确批准）；**生产/设备验收未做**。详见 `P18_ACCEPTANCE.md`、`DECISION_LOG` P18-16/P18-17、`.local/p18-l2-ledger.md`、`.local/p18-l3-ledger.md`、`.local/p18-l3b-ledger.md`、`.local/p18-review.md`。

**测试与证据边界**：子批只做 `check:preflight` + `build` + 定向 API/单测 + 受影响 E2E + 独立验证/评审（禁止子批跑完整 test/E2E）；旧断言因规格变更失效时先留证据再同步，不删断言/不放宽/不加 retries；`tests/e2e/impact-map.json` 同步（无映射 fail closed）；设计理念审计由非实现者执行（aligned / acceptable deviation / principle gap；principle gap 阻断组级 L3）；L3 在含累计代码与 closeout docs 的候选 SHA 上按既有治理规则执行、L3 后不追加提交；数字/证据只落 `.local/`，仓库内不预写当次 L3 结论。样本核对数字（周转 61/16/49、库龄 32/31、差异 1/2 行）只用于口径核对与验收条件说明，不作为生产数据承诺。

**2026-12-14 评审勘误与裁决**：①趋势非月末语义——末月=表格 `toDay` 所在月、`chart.range.toDay = 表格 toDay`，非月末末月截至 `toDay`、不推到月末/不推未来，仍为 `trendMonths` 个自然月点（默认上一完整月时末月完整）；API 补非月末回归单测。②库龄 `quickCounts`——先 `band`/维度/owner 基础过滤、再 `quick`，计数在 `quick` 前且跨分页（受 `band` 影响、不受 `quick` 影响）；Web 三快捷与更多筛选 `band` 互斥/不叠加（如实现已避免需注明）。③**可接受偏差**：P10 保存视图整行工具条保留（未收进「视图 ▾」），首屏行数已达标，记 acceptable deviation；**待补验收**：盘点差异仅 1/2 行样本，≥7 行容量复验为待补验收，不宣称完成。详见 `DECISION_LOG` P18-15、`P18_SPEC` §10；仅文档勘误，不写 `P18_ACCEPTANCE` 完成结论。

## P17 库存组全量改版（2026-12-14 **实现/验证/评审完成（T38 pass）；L3 R1 未通过；T39/T39b/T39c 修复后 L3 R2 非全绿（仅既有 FL-09/FL-20），用户接受例外、FL 保持 OPEN**；**用户 2026-12-14 批准合并；已 `--no-ff` 合并 master `828b33d4` 并 push；预览按 master 重建**；基线 `master 88b75d9e`，迁移 **118/最新 059**、**本批不建 060**）

- **范围与依据**：11 页（6 侧栏 + 5 内部）按 2026-12-13 最终原型全量改版。施工合同 [STOCK_GROUP_V2_SPEC.md](STOCK_GROUP_V2_SPEC.md)；设计/证据 `.local/evidence/stock-review/2026-12-13/`（`final/README.md`、`final/INDEX.md`、`库存六页开发交接.md`、`高频三页规则.md`、`six/README.md`、`frequent/FINAL_REVIEW.md`、`frequent/outputs/.../截止库存_2026-12-13_全部货主_对账示例.xlsx`，不进 Git）；决策 [DECISION_LOG.md](DECISION_LOG.md) P17-1…P17-22；同步规格 [STOCK_PAGE_SPEC.md](STOCK_PAGE_SPEC.md) §0、[STOCKTAKE_SPEC.md](STOCKTAKE_SPEC.md) §3–§19、[P3_0E_SPEC.md](P3_0E_SPEC.md) §15–§17、[STOCK_MODULE_REDESIGN_PROPOSAL.md](STOCK_MODULE_REDESIGN_PROPOSAL.md) §18、[P5_3_SPEC.md](P5_3_SPEC.md)/[P5_3_DESIGN.md](P5_3_DESIGN.md) §4、[DOMAIN_RULES.md](DOMAIN_RULES.md)、[PAGE_INVENTORY.md](PAGE_INVENTORY.md)、[PRODUCT_MASTER.md](PRODUCT_MASTER.md)、[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §23。

| 项 | 内容 |
|---|---|
| 页面 | `/stock`、`/stock/query`、`/stock/as-of`、`/stocktakes`、`/cycle-counts`、`/exceptions` 六个侧栏入口 + `/stock/warehouses/:code`、`/stock/products/:code`、`/stocktakes/new`、`/stocktakes/:id`、`/cycle-counts/:id` 五个内部页面。**不新增/不删除路由（含隐藏）、侧栏、权限点或角色。** |
| 核心能力 | 多货主通用化；按货主字段/分行配置扩到库存展示/客户图/Excel（有效值 = 全局 AND 货主）；组合与清单搜索、跨搜索已选；跨仓缺口；客户图（前端 Canvas PNG，单货主、字段白名单、不自动发送）；截止库存组合筛选/关账快照/重算切换/三工作表对账导出/legacy 8 列/版本令牌；盘点与循环盘点连续录入、未盘/差异服务端筛选；异常包重置保留页签/行展开/草稿/校验；两详情计数失败与截断。 |
| 涉及文件（预期） | docs：本批 T1 已列；实现期 `apps/web/src/features/{stock,stocktake,cycle-count,exception-packages}/**`、`apps/web/config/routes.ts`（零 diff）、`apps/web/src/features/shell/**`（零 diff）；`apps/api/src/features/{stock,stocktake,cycle-count,exception-packages}/**`；`packages/contracts/src/{stock-as-of,stock-details,stocktake*,cycle-count,exception-packages}.ts`；`apps/api/src/openapi.ts`；`tests/e2e/**`、`tests/e2e/impact-map.json`；`apps/api/tests/**`。实际清单以实现 diff 为准。 |
| 必须守住的不变量 | **40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**；迁移 **118 文件/最新 059**，**不建 060**；不改库存键/桶键/`stock_aggregate`/`stock_buckets`/`stock_journal`/`StockBalance`/库存写链/确认口径/审计口径；不新增权限点/角色/路由/侧栏；不引入新 UI 库/字体/图表库/服务端出图依赖；零「供应商」、零货主编码/UUID/内部 ID；不写死货主/仓库/商品；读接口零写入；旧 URL/参数、`kind=stock` 保存视图与列 key、详情返回、键盘、legacy 8 列导出、旧测试与旧断言不删除。**同仓仍只允许一张进行中盘点（含循环），不放开聚合层与桶层并行。** |
| 验收 | 24 项业务规则与 24 行验收矩阵见 `STOCK_GROUP_V2_SPEC` §2/§6；重点：C1 三工作表默认 + legacy 8 列、C2 `external_code`/「未记录」、C3 字段配置三面、C4 高级筛选、C5 未盘/差异、C6 重置页签、C7 新建库存层、C8 关账快照/重算、C9 组合筛选、C10 版本令牌；11 页逐页组件级差异与 1440/1280 验收点见 §4；预计失效断言清单见 §6.2。 |
| 不做项 | 多租户/RBAC/审批、跨仓调拨/预占/在途、批次成本/标签打印、B9 打印、PDA/小程序、历史单据迁移、060、生产写入、新保存视图体系、报表中心、自动 merge/push。 |
| 预计提交数 | **12–16 笔**（T1 规格与台账 1 笔；P17-A…P17-E 各 1–2 笔；P17-F 测试同步/独立验证 2–3 笔；P17-G 组级 L3/验收/收口 1–2 笔）。由队长协调提交，成员不自行提交；合并与推送须用户另行确认。 |

**执行状态（2026-12-14 T42 收口，L3 R1 后更新）**：

| 项 | 结果 |
|---|---|
| 代码 HEAD | `codex/p17-stock-redesign`；T38 实现 `6fbc2574` → L3 R1 候选 `f7341140`（未通过）→ 修复后 `d81752b3` → L3 R2 代码候选 **`90f51f7d`**（docs-only closeout，代码树同 `d81752b3`）；相对基线 `88b75d9e` **32 笔提交**、170 文件、+20290/−2825；工作区干净 |
| 功能完成 | 11/11 页完成；24/24 业务规则 pass（T9 逐条 + T38 复评关闭 F-08R2/F-21） |
| 设计还原 | aligned 8 / acceptable deviation 3（查询、截止、商品详情，均 low）/ principle gap 0；11 页 1440/1280 页面零横滚 |
| 验证 | T38 定向：L0/build exit 0、API **42/42**、E2E **46/46**。**L3 R1（`f7341140`）：1091/1084/7、主 634/4、目录 22/0 → 未通过**；T39/T39b/T39c 修复回归 18/18、27/27、12/12。**L3 R2（`90f51f7d`）：单测 1091/1091 pass、E2E 主 635/3（仅 FL-09/FL-20）、目录 22/22 → 非全绿、不算通过**；上轮 7+4 全部关闭 |
| 过程 | T9 首轮 E2E 80/88 → T23 89/90 → T27 r3 17/17；T11/T29/T33 三轮 needs_revision → T28…T37 修复 → T38 pass。L3 R1 7+4 失败（6 测试陈旧 + U7 产品重复导出列回归；2 测试断言/契约 + 2 共享状态/数据阈值）→ T39/T39b/T39c 修复；**L3 R2 仅剩 FL-09（`list-ux-a-resize` inbound/outbound，隔离 1/2）与 FL-20（`b6i4` outbound longtask，隔离 2/2），用户接受例外、FL 保持 OPEN**。03:48 E2E 互撞为协调/环境事故，不计 flaky |
| 不变量 | 40/15/23/7；迁移 **118/059**、无 060；`routes.ts`/侧栏/权限点/迁移零 diff；无新依赖/UI 库/字体；读接口零写入 |
| 候选/发布 | L3 R2 代码候选 `90f51f7d` 非全绿（仅 FL-09/FL-20）；最终候选 = 本次 docs-only 提交（`P17_FINAL_CANDIDATE_SHA`，代码树同 `90f51f7d`）；提交后不再追加提交（含 docs）；**未合并 master、未 push、未重建预览、未做生产/设备验收；FL-09/FL-20 保持 OPEN，例外接受 ≠ L3 通过 ≠ 可合并** |

**提交清单（32 笔，按时间顺序）**：

```
05a3a3f2 docs(p17): stock group v2 spec, decision ledger and batch plan
4353f77c feat(api): P17 stocktake/cycle/exception read filters, summaries and count status
071a6719 feat(api): P17 stock read models, owner views, gaps and count status
0ef84be3 feat(web): P17 stocktake, cycle count and exception ledger pages
c6845660 feat(api): P17 as-of filters, version token and three-sheet export
8abe369d feat(api): P17 stock query attribute filters, hasStock and batch-grade split
d2d38f58 feat(web): P17 stocktake scope confirmation drawer
292fec5e test(e2e): P17 blind stocktake uses scope confirmation
abe7dbcd feat(web): P17 as-of filters, export preview and range restore
500021df feat(api): P17 as-of summary warehouse and owner counts
87f6a1bf fix(web): P17 as-of summary uses server warehouse and owner counts
3257e191 feat(web): P17 stock overview and query redesign with customer image
2a1714ae fix(web): P17 stock query contract parsing in web-lists and outbound plan
4a588fb7 feat(api): P17 stock query space-separated fragments
48efcb70 feat(web): P17 warehouse and product stock detail redesign
079b4f5f feat(web): P17 query fragments and overview detail return context
038cbd57 test(e2e): P17 stock-as-of fixtures, cleanup order and seed shape
ddee7679 fix(web): P17 query first-screen density, default columns and gap drawer
de686828 fix(web): P17 stocktake create two-column at 1440 and context spec
a049d2f2 test(e2e): P17 query search clears planGap precondition
a7833657 fix(api): P17 review findings - product codes, codes in as-of, field access, export fields and strict schemas
6ec51b73 fix(web): P17 as-of codes, source note, filters, basis switch and stale recovery
489e0bb0 fix(web): P17 query-to-asof conditions, overview aging denominator, product codes and split export notice
1b516ea3 fix(api): P17 as-of export source note and field access for external code
c2d5d007 fix(web): P17 as-of two-row filters, input widths and source note
85c50e84 fix(web): P17 export column metadata and overview inactive-owner note
6fbc2574 fix(api): P17 split visible and exportable field access
f7341140 docs(p17): acceptance record, plan and ledger closeout
e16fc47d fix(api): P17 export duplicate columns fail-closed and L3 test sync
b94777aa test(e2e): P17 stabilize shell focus and lifecycle date interactions
d81752b3 test(e2e): P17 stock empty mock and viewport-relative density
90f51f7d docs(p17): L3 R1 results and R2 candidate closeout
```

**测试分层**：

| 层级 | 结果 |
|---|---|
| L0 静态预检 | `npm run check:preflight` exit 0；禁用词 0、token 新增 0、裸 DOM title 0 |
| L2 构建 | `npm run build` exit 0，57s |
| L2 定向 API | 合同 32/32；补充 54/54；T38 回归 42/42 |
| L2 定向 E2E | T38 46/46（5.2m）；T23 整集 89/90 + T27 r3 17/17；`--workers=1 --retries=0` |
| 组级 L3 | **R1（`f7341140`）未通过**：1091/1084/7、主 634/4、目录 22/0；**R2（`90f51f7d`）非全绿**：单测 1091/1091、主 635/3（仅 FL-09/FL-20）、目录 22/22；上轮 7+4 全部关闭；用户接受 FL 例外但 L3 不算通过，FL 保持 OPEN |

**子批与顺序**：

1. **P17-A 库存概览/查询/两详情**（含字段配置、跨搜索已选、跨仓缺口、客户图、高级筛选/分组）。
2. **P17-B 截止库存**（组合筛选、汇总视角、关账快照/重算、三工作表/legacy、预览/版本令牌）。
3. **P17-C 全仓盘点**（列表进行中摘要、新建库存层、详情连续录入、未盘/差异筛选）。
4. **P17-D 循环盘点**（列表/日程高级筛选、新建层联动与范围核对、详情连续录入、未盘/差异筛选）。
5. **P17-E 异常包台账**（重置保留页签、独立日期范围、行展开、草稿/校验、权限/幂等）。
6. **P17-F 测试同步 + 独立验证**（旧断言按证据同步；L0/定向单测/定向 E2E/1440-1280；不跑完整 test/E2E）。
7. **P17-G 独立设计审计 + 组级 L3 + 验收/收口**（含 closeout docs 入候选；L3 通过后不追加提交；合并需用户批准）。

**执行边界**：子批只做 `check:preflight` + `npm run build` + 定向 API/单测 + 定向 E2E + 独立验证/评审，**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`**；组末在包含 P17 全部子批累计代码 + closeout docs 的候选 SHA 上跑一次完整 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库）；失败先冻结/分类/隔离，repeat5 不覆盖首次失败，修复落新 SHA 再完整 L3。详见 `TEAM_TEST_GOVERNANCE` §23。

**状态（2026-12-14 T45）**：实现/独立验证/评审完成（T38 pass）；L3 R1 未通过（1091/1084/7、主 634/4、目录 22/0）；T39/T39b/T39c 修复后，**L3 R2 在代码候选 `90f51f7d` 上非全绿**——单测 **1091/1091 pass**、E2E 主 **635/3**（仅既有 FL-09 `list-ux-a-resize` inbound/outbound、FL-20 `b6i4` outbound longtask）、目录 **22/22**；上轮 7+4 全部关闭。**用户 2026-12-14 选择 A：接受既有 FL-09/FL-20 例外，FL 保持 OPEN，不删断言/不改 50 ms 阈值；例外接受 ≠ L3 通过 ≠ 可合并。** 最终候选 = 本次 docs-only 提交（`P17_FINAL_CANDIDATE_SHA`，代码树同 `90f51f7d`）；提交后不再追加提交（含 docs）。**未合并 master、未 push、未重建预览；生产/设备/现场验收未做。** 合并/推送需用户另行明确批准。详见 [P17_ACCEPTANCE.md](P17_ACCEPTANCE.md) §5.6/§8。

## P15 入出库 v4（2026-12-13 **已合并 master `a6abaa89` 并 push（FL-09 例外）**；L3 R2 主套件 606/608 仅剩既有 FL-09 58/61 ms；FL-09 保持 OPEN；下一批 P16 长任务降噪）

- **起点与分支**：基线 `master a5b5cd78`（P14 已收口），分支 `codex/p15-inbound-outbound-v4`，工作区 `D:\maozhi-acrylic-wms`；迁移最新 **059**，**本批无迁移**（下一号 060 不启用）。**T1 只改 docs，不写产品代码/测试/迁移、不合并/不 push。**
- **依据**：`.local/evidence/io-20261213/DEEP-REVIEW.md`（2026-12-13 深度复查，109 行，逐项诊断 + 源码行号）与同目录 `REPORT.md`、`COMPONENTS.md`、`geometry.json`/`B-stats.json` 及两档截图；该目录**不进 Git**，规格只引用相对路径与已登记结论。
- **规格**：[P15_SPEC.md](P15_SPEC.md)（范围、B 顺序与几何、有效量唯一来源与样本口径、十项组件修复、不做项、P15-OPEN-1…3）；页面版式 `PAGE_REDESIGN_SPEC`「入出库 v4 P15 最终态」；交互 `WEB_UX_SPEC` §14.18；表单旧顺序 `INBOUND_OUTBOUND_LIST_REDESIGN` §7.9.5（**已废弃**）与 §7.11（**已修订**）；决策 `DECISION_LOG` P15-1…P15-13 / P15-OPEN-1…3。

| 项 | 内容 |
|---|---|
| 范围 | ①三张表单 `/inbound/new`、`/outbound/new`、`/outbound/:id/edit` 改 B 信息顺序 + 补充信息折叠；②两页详情 `/inbound/:id`、`/outbound/:id` 改 B 信息顺序 + 入库详情六列改业务宽度自适应 + 1280 单栏；③出库计划/有效已发/待发**全站同源**（列表行、只读预览、清点工作台、本次作业清单、详情、复核），禁止前端相减；④十项组件修复（单抽屉 step、批次入口唯一、批次回显、件重 Enter、行删除确认、角色入口、下拉宽度、技术文案、原因中文映射、库存失败≠零）；⑤列表/预览/导出/批量撤销的文案与入口按上述逐条修正。**列表布局结论不变（入库 A / 出库 B）**。 |
| 涉及文件（预期） | `docs/P15_SPEC.md`（新）、`docs/PAGE_REDESIGN_SPEC.md`、`docs/INBOUND_OUTBOUND_LIST_REDESIGN.md`、`docs/WEB_UX_SPEC.md`、`docs/DECISION_LOG.md`、`docs/IMPLEMENTATION_PLAN.md`、`docs/PRODUCT_MASTER.md`（T1 文档）；实现期预期 `apps/web/src/features/{inbound,outbound,scan-workbench,work-list,master-data,document-lines,outbound/p5-1,web-exports}/**`、`apps/web/src/components/BusinessList/**`、`apps/web/src/pages/{inbound,outbound}/**`，以及 `apps/api/src/features/{web-lists,outbound,document-lifecycle}/**` **仅在需要修同源读模型或公众文案时**；`packages/contracts` 不新增行为变更。实际清单以实现提交 diff 为准。 |
| 必须守住的不变量 | **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7** 不变；**无迁移**（迁移文件与 059 零 diff）；不改库存写链、确认口径、审计口径、库存键/桶键/`stock_journal`；不改列偏好 key 与保存视图 `schemaVersion`；不新增路由（含隐藏）/侧栏/权限点/角色；不引入新 UI 库/字体；零「供应商」、零库值/内部标识；列表/预览不确认、不发货；确认入账与确认发货仍是唯一库存写入点；PDA/小程序零改动。 |
| 验收 | 逐项见 `P15_SPEC` §8.2 A1–A8：表单 B 顺序与折叠规则；1280×800 第一行 top ≤ 520 / bottom ≤ 700 / 内容可用高度 ≥ 720，1440 三列 / 1280 两列、页面零横滚；详情 B 顺序与入库详情货主+仓库同时完整、1280 单栏；有效量六处一致（`CK-20261112-005` = 100/80/20，短关 100/80/0，失败「暂不可核验」+ 重试、真实 0 显示 0）；组件十项逐条过；`operator` 无「数量更正」/admin 有；客户必填**未改**且 P15-OPEN-1 双登记。验证分层：L0 `check:preflight` + L2 `build` + 定向 API/单测 + L1 受影响 E2E（`--base=origin/master`；`pages/`/`components/` 触发 `all` 时按合同定向 spec 集并记录清单）；**不跑完整 test/E2E**（留组级 L3）；1440/1280 真实构建后截图存 `.local/evidence/p15/`（不进 Git）。 |
| 不做项 | 客户必填规则（P15-OPEN-1 待对齐，另批核对接口/DB/默认客户/编辑锁定/导出与报表）；迁移；新路由（含隐藏）/侧栏/权限点/角色；新 UI 库/字体/图表库；库存写链、确认口径、审计口径；列表信息架构重做；数量/单位口径变更；PDA/小程序；合并/推送/预览重建。 |
| 预计提交数 | **4–6 笔**（T1 规格与台账 → T2 有效量同源 + 十项组件修复 → T3 三表单 B 顺序 → T4 两详情 B 顺序与自适应宽度 → T5 独立验证/L2 收口；必要时 T6 修复）。由队长协调提交，成员不自行提交；合并与推送须用户另行确认。 |

**执行状态（2026-12-13 合并收口）**：实现完成（提交 `77c13383`；81 tracked + 3 新增、**+2253 / −609**；`apps/api/migrations/`、`packages/contracts/`、`apps/web/src/components/ui/`、`routes.ts`、侧栏/权限点**零 diff**，`apps/api/src` 零改动）。子批验证：L0 `check:preflight` exit 0（32.3s，禁用词 0 / 新增 token 0）、`npm run build` exit 0（58.1s）、定向 API 单测 23/23、定向 E2E **16 spec / 72 passed / 0 failed**（552.5s，`--workers=1 --retries=0`）；复审 **verdict=pass**（RV-01…RV-04 关闭，RV-05 已接受 residual）。**组级 L3**：R1（`77c13383`）单测 1057/1057、主套件 **601/608**、目录 22/22（失败 7 条：3 条 P15-C 折叠测试漂移、2 条既有 FL-09、FL-24/FL-25）；测试修复 `ce249fa8`（t23/t24，仅 `tests/e2e/`）后 R2 单测 **1057/1057**、主套件 **606 passed / 2 failed**（仅 `list-ux-a-resize.spec.ts:50` inbound **58 ms** / outbound **61 ms**，既有 FL-09）、目录 **22/22**、总退出码 1 → **L3 非全绿、不算通过**；FL-24/FL-25 测试侧修复后 repeat5 5/5、R2 未复现，按关闭标准记**已关闭（测试侧）**。**用户 2026-12-13 按既有 FL-09 环境/性能例外接受原始数字并批准合并/push**；已合并 master **`a6abaa89`**（parents `a5b5cd78` + `ce249fa8`，`--no-ff`），origin/master 同步。**例外接受 ≠ FL-09 关闭**（保持 OPEN、不改 50 ms 阈值、不删断言），后续批 **P16 长任务降噪**（见下）。验收与残余项见 [P15_ACCEPTANCE.md](P15_ACCEPTANCE.md)；未做现场/设备/生产验收。待对齐：客户必填（P15-OPEN-1）、详情 API 原始 `actualPackages`（P15-OPEN-2）、删除行延迟聚焦抢焦点（P15-OPEN-3，low）。

## P16 E2E 长任务归因与降噪（2026-12-13 登记，**未开工**）

> 登记口径见 `DECISION_LOG` P15-13；本段只记批次范围，未排期、未派发、未写代码/测试。

- **背景**：P15 组级 L3 R2 唯一失败为既有 FL-09（`list-ux-a-resize.spec.ts:50` inbound 58 ms / outbound 61 ms，`longtask >50 ms` 断言），FL-20（`b6i4-resize-performance`）同族；历史值 51–89 ms，属环境/性能阈值项，已按用户例外接受但不关闭。
- **范围**：用 longtask attribution / Playwright trace 定位列表拖拽（列宽调整、行拖拽预览）路径中的长任务来源，区分「测试自身测量/等待」与「产品同步渲染块」；控制并消除新增长任务来源；降噪后在最终字节上**复测** FL-09/FL-20 同族用例并如实记录原始数字（首跑/repeat5/负载对比）。
- **必须守住的不变量**：**不改 50 ms 阈值、不删断言、不加 retries/sleep、不放宽断言**；不改列表/拖拽产品行为与权限；若确需调阈值，须有数据支撑并经用户明确批准并登记台账；`retries=0`、`workers=1`；不改测试基础设施（如需改先说明成本并获批）。
- **验收**：给出归因结论（长任务归属：产品/测试/环境）与证据（trace/attribution/火焰图或 performance 记录）；同机基线对比（master 与 P16 分支）与 repeat5 数字；不得用「一次全量未复现」关闭 FL-09，关闭须满足台账 §1.1 五列 + 修复后 repeat5 通过。
- **不做**：不改业务功能/页面版式；不引入新测试框架/新依赖；不合并其他批次；不把 P16 结论回写为 P15 已通过。
- **状态**：未开工（未排期、无分支、无提交）。

## P14 数据看板 v2（2026-12-12 用户确认；2026-12-13 实现完成、L2 通过；L3 未全绿，用户环境例外接受，已合并 master `c2e54370` 并 push；预览 head `c2e54370`）

- 基线 master=origin/master=`314a5691`，工作区 `.local/p14-work`，分支 `codex/p14-dashboard`。P7-2、P13已合并，迁移最高059，下一060本批不用。主工作区既有改动保持原状。
- 范围采用 `dashboard-second-review-20261212/aligned` 最新统一C稿与上一层交互/读数修复，规格 `WORKBENCH_SPEC` P14、决策 P14-1…12、`OVERVIEW_PAGES_REDESIGN` §10。保持40/15/23/7与单快照只读。
- 不做项包括工作台/壳/其他页面、API、契约、聚合规则、写入、数据库、迁移、权限、依赖、新字体或库。合并与推送需用户另行确认。
- 预计5笔提交，由队长协调，成员不自行提交。顺序为T1规格 → 队长放行 → T2页面/KPI/筛选解析 + T3图表下半页 → T4/T5独立验证与收口 → 只读复核。T4/T5为唯一L2跑者，本批不跑L3。

| 任务 | 范围 | 状态 |
|---|---|---|
| T1 | 规格、台账与旧条款取代登记 | 已完成（`2248d987`） |
| T2 | 页面布局、筛选与预取、四KPI、两行摘要、核对与原因弹层 | 已完成（`e4670f53`） |
| T3 | 图表、排行、库龄/周转、热力与时效及对应单测 | 已完成（`e4670f53` + `b16f1a9c`） |
| T4/T5 | 旧断言冲突证据、L0/定向单测/build/L1、1440/1280截图与独立验收 | 已完成（测试 `d1b2550e`；验收见 `P14_ACCEPTANCE.md`） |

验收逐项对应 `WORKBENCH_SPEC` P14.5 A1–A8，证据仅 `.local/evidence/p14/`。本行状态只代表文档写入，代码完成、构建、浏览器验证与生产验收分别判定。

**执行状态（2026-12-13，本行所在提交）**：产品提交 `e4670f53`（P14 展示与交互）、`b16f1a9c`（冲回/空排行/非法货主日期修复）、测试提交 `d1b2550e`（E2E/fixtures/impact-map）。L0 `check:preflight` 通过（0 新增禁用词/0 新增 token；1 条历史「口径」白名单待文案批清理）；P14 定向单测 15/15（targeted-final 31/31 含 impact-map）；`npm run build` 通过；L1 `test:e2e:impact --base=origin/master` 25/25（首跑 24/25 热力关闭回焦失败，修复后 repeat5 5/5、失败轮保留）；真实样本 1440/1280 页高 1,416、无横滚，E2E 夹具 1440/1280 1,656、390 3,690、无横滚。验收 [P14_ACCEPTANCE.md](P14_ACCEPTANCE.md)。完整 L3 未全绿：主套件 605/608（3 条既有 longtask）、目录 22/22；用户按既有 FL-09/FL-20 环境例外接受原始数字（不写全绿、不关 FL、不改阈值），已合并 master `c2e54370` 并 push；预览 head `c2e54370`。

**后续出库验收（2026-12-05）。** 已知实重时由经办人决定按实装收单或加装。车型不合适且空车离场，收到上游新车号后原单换车。某行已装但实重完全未知时，整趟先存「待补重量」，保留各行已记明细，补齐后一次确认整车。[出库事实 §3](OUTBOUND_FACT_SPEC.md) · [设备规格 §5.1](DEVICE_ENDPOINT_SPEC.md)

**后续闭环验收（业务已确认）。** P5-1 用仓管员账号验中新 A 行最后 4 包按通知取消，B 行仍待提、库存流水无变化。P5-2 验按趟更正、保留已发原版和上月更正版；货主明确要求在本月体现时仅单列一次调整——P5-2 用 P3-0c 更正的可选记账日实现（更正差额行按更正记账日归月，同一差额只计一次；不新增调整表），见 `P5_2_SPEC` §5.3 与 `DECISION_LOG` P52-13。[交接稿](MULTI_OWNER_WORKFLOW_PROPOSAL.md) · [闭环核验](HANDHELD_CHANGE_VERIFICATION.md)

**发货通知临时改规格或数量（2026-12-05，业务方案已定，待实现）。** 同一张四行通知可能取消两款、追加新规格，或在保留的规格上增加包数。Web 经办人点原单「变更计划」，一次保存取消的规格、新增的规格和保留行的新计划量，记录改前、改后、时间与经办人。保留款沿用原行，新规格另建行，取消款保留原行并结束相应待发余量。现场仅获准多装几包时，可按原计划记录实际装车量。已装待确认的取消款单列，供经办人按实际装卸核对。已确认各趟保留原实发及流水。微信展示本次变化，PDA 离线旧记录按原单、原趟、原行和下载版本回传。

用户确认两种作业顺序都会用到：联网时可以先改 Web 计划再按新行登记；离线时可以先按通知记下新增规格的实物，回网后归入正式计划行。现场暂记、归行、差异提示与界面仍待实现验收。现有 Web 仅在部分发货编辑时提交原行的新计划量，发货计划接口只更新已有行。列为后续 Web 与手持端联调场景，库存底座批次按原安排推进。[业务总纲](DOMAIN_RULES.md) · [现有计划接口边界](B5C_SPEC.md) · [设备规格](DEVICE_ENDPOINT_SPEC.md)

**Web 月结与端侧评审（2026-12-05）。** 已确认跨月待提的原通知照常按本月实发对账，以及一趟通常一人负责、偶尔接班。待明确的是内部硬关账对跨月待提通知的处理、同机离线接班的身份切换。见[日常管理审查](WEB_OPERATIONS_DESIGN_REVIEW.md)与[双端逐页评审稿](HANDHELD_PAGE_REVIEW.md)。这些属于后续设计与验收，与当前 050 迁移分批实施。

**出库开单访谈待确认（2026-12-04）。** 包数和吨数的库存均重换算已确认。原单给出的量用于计算待发和短装。还需确认开单人能否把估算值采用为另一项正式计划量。见[出库事实 §3](OUTBOUND_FACT_SPEC.md)。

> **2026-12-01 端侧修正（生效）**：PDA 与微信小程序功能对等，都能查库存、看入/出库单、扫码或选件重桶、回传 Web；PDA（Mobydata m71，480×800）可离线、实体扫码、小屏，必须无网作业并联网自动上传；小程序手机、相机扫码、在线、大屏；没有扫码纸单；两端不确认/不扣库存。旧“纸单/PDA 二选一、小程序只读/只辅助纸单”口径废止，见 `DEVICE_ENDPOINT_SPEC.md` 与 `DECISION_LOG`「PDA/小程序端侧作业口径」。P4 仍可沿用原批次编号，但通道/页面/离线要求按新规格重写。

## P5-0 实账一致性（2026-12-05 **t1–t4 已交付；t5 needs_revision 的 R1–R5 已由 t7/t8 修复、t9 复审 pass；t6 收口完成并已按 FL-13 例外合并 master `c76e15f0`、052 已应用预览；合并后收尾完成**；分支 `codex/p5-0-ledger-consistency`，最终代码 SHA `8e5903c5`，L3 测试修复 `72dd0233`，起点 `master@23b9b61a`，迁移 **052**）

- 口径：规格 [P5_0_SPEC.md](P5_0_SPEC.md)、设计 [P5_0_DESIGN.md](./archive/design/P5_0_DESIGN.md)、`DECISION_LOG` P50-1…10；O1 006 待归行/计划加行归 P5-1；O2 省略 `lineDisposition` 两个显式数字=shipped、任一空白=unrecorded；O7 不做服务端跨会话草稿。
- t1：设计 + `P5_0_SPEC` 定稿补充，提交 `6aa9aedb`（worktree `.local/p5-0-work`）。
- t2：052 已创建/注册（`outbound_shipment_lines.line_disposition/not_shipped_reason` + CHECK；`stocktake_discovery_lines.owner_code` 回填/FK/触发器不可改；preflight/down 守卫/旧库回退）；确认链路空白不补零、四态归一、not_shipped 0/0 本趟记录、weight_pending/unrecorded 422、0 变化不写流水/零库存行、证据/更正适配；新增 `p5-0-actual-state`/`p5-0-migration` 单测，迁移链与受影响 API 回归通过。
- t3：扫码记录/批量支持 `lineId` 归行；作业项 `scanFact` 补商品/货主校验；错商品/错行/未进计划/跨货主分别 422 `LINE_PRODUCT_MISMATCH`/`LINE_NOT_IN_PLAN`/`OWNER_MISMATCH`，同包重复归行 422 `PACKAGE_ALREADY_COUNTED`；盘盈读模型/过账改实际货主；工作台列表新增 `quickStatus=pending`、入库 `history=live`、出库 `stale=true`，与 `dashboardPending` 计数同口径；A6 行合计不变但逐桶分布变化的更正不再被 `CORRECTION_NO_CHANGE` 跳过（只写 046 桶证据并在读模型合成）；新增 `p5-0-attribution-consistency`/`p5-0-bucket-correction` 单测。
- t4：Web 四态录入（实发/本趟未装/待补重量，未选=尚无记录）、空白保持 null、未装 0/0+原因、确认弹窗只汇总实发并单列未装/待补、发货记录显示本趟未装、清点工作台行选择/lineId、商品下拉按 owner、工作台 `quickStatus=pending`/`history=live`/`stale=true` 链接、盘盈实际货主显示；提交 `23aa28d6`。
- t5：独立验证与评审 **needs_revision**；R1 状态列/hint 横向溢出 258px、R2 单边空白合计/弹窗仍显示 0.0000 吨并预告扣库存为必修（t7）；R3 A5.6/052 CHECK 缺长期回归、R4 合计卡入口/history 可见性、R5 分支 docs 归属与计划状态为低优先级（R3/R5 归 t8，R4 由 t7/t9 处置）。
- t7：Web 修复 R1 状态列 170px + `white-space:normal`、提示换行且 Select 完整显示；R2 单边空白显示“数量待补/— 吨”，不再出现 0.0000 或“确认后将扣减库存”，保留 422 与表单；R4 合计卡改链 `/#workbench-todos`、入库 `history=live` 显示可移除条件标签；提交 `8e5903c5`（父 `5dac5bd2`）。
- t8：R3 补 `p5-0-migration` 的 052 三条 CHECK 正反向永久用例、`p5-0-actual-state` 的 A5.6 `LINE_NOT_IN_PLAN` 零写入用例；只加断言、不改产品代码、不降低既有断言。R5 更新本行 t4/t5 状态并说明非 P5-0 docs 提交归属；提交 `5dac5bd2`。
- t9：独立复审 **pass**，R1–R5 关闭；R1 复测 cell=170/hint=154/无横溢、R2 无 0.0000 且保留 422、R4 合计卡 `/#workbench-todos` 滚动与 history 标签移除、R3 API 14/14、R5 台账已更新。残余（低，不阻塞）：表头 `plan/shipped/pending` 100px 下 `scrollWidth=107`，最后“数”字裁约 7px 且无 tooltip，记 **P5-0 low-risk**，转 P8-1 列表施工卡处理。
- t6：收口完成。`72dd0233` 一次常规 L3：完整单测 **950/950 pass**；完整 E2E **主 441 passed + 1 failed（FL-13 既有 OPEN）**、**目录 20/20**，主/目录分别记录，总 exit 1；按纪律**未宣称 L3 通过、未重跑同 SHA 全量**；FL-13 隔离 repeat5 4/5 复现 1 次、保持 OPEN，未新增 FL；L0 `check:preflight`/`build` exit 0。验收 [P5_0_ACCEPTANCE.md](./archive/acceptance/P5_0_ACCEPTANCE.md)。
- 合并/收尾：用户已批准按 **FL-13 例外**合并 master **`c76e15f0`**（parents `23b9b61a` + `5452f68b`，`merge: P5-0 ledger consistency (FL-13 exception)`）并 push；**052 已应用预览**，指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0；`codex/p5-0-closeout` 仅 docs/.dsh。**例外 ≠ FL-13 关闭（仍 OPEN）**；未写生产/样本库。**下一批 P5-1**。
- **分支 docs 提交归属**：`e86abb2d` P6、`8cdbaf48`/`c5bccd6e` P7/P8、`6eb13fc0`/`a18e1426` 库存组等 docs 提交是用户另行要求登记的其他批次材料，不是 P5-0 产品代码；合并/收口时需单独确认归属，不并入 P5-0 产品实现说明。
- 边界：不改库存键/桶键/`stock_journal`/报表口径；PDA/小程序冻结；P5-0-D1 单列 OPEN；已合并 master `c76e15f0` 并 push、052 已应用预览，不写生产/样本库；A5.5/A5.7 归 P5-1。t2 的 worktree 测试需要 `.local` 指向主检出（`local-config`/`local-admin` 已按真实路径校验，仅解决 worktree 路径，不改变主检出行为）。

## P5-1 趟次、改货与余量（2026-12-06 **已完成并合并 master `335a2178`（--no-ff）并 push；L3 单测 978/978、E2E 主 449/449 + 目录 20/20、flaky 0；053 已应用预览（trips 8，库存指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0）**；分支 `codex/p5-1-trips-plan-changes`，起点 `master@1db3ffb2`，迁移 **053**）

- 口径：规格 [P5_1_SPEC.md](P5_1_SPEC.md)、设计 [P5_1_DESIGN.md](./archive/design/P5_1_DESIGN.md)、`DECISION_LOG` P51-1…15；上游 [P5 交接登记](P5_HANDOVER_REGISTER.md) §4、[多货主审定稿](MULTI_OWNER_WORKFLOW_PROPOSAL.md) §1/§2/§4/§5、[出库事实](OUTBOUND_FACT_SPEC.md)、[双角色规格](MULTI_USER_SPEC.md)；P5-0 的 O1（006 待归行/加行）与 A5.5/A5.7 在本批落地。
- t1：本批理解 + 053 设计，worktree `.local/p5-1-work`；定义趟次身份/状态机/一单一个活动趟、空车换车与已发后换车、同车多收货方跨单同包冲突、计划取消/新增规格/加量减量、结束行待发与最后一行归管理员短关、006 待归行与正式加行归行、整趟待补重量服务端草稿；053 预计 7 张新表（趟次/趟次行/待归行/计划变更头与行/行结束/换车记录）+ 发货、会话、扫码事实、计划行关联列与索引，含回填、up/down 守卫、旧库 fail closed。**t1 不创建迁移、不改代码/测试/Web、不应用数据库、不合并 master。**
- t2（提交 `fbab12f`）：053 已创建/注册——7 张表（`outbound_trips`/`outbound_trip_lines`/`outbound_pending_items`/`outbound_plan_changes`/`outbound_plan_change_lines`/`outbound_line_closures`/`outbound_trip_vehicle_changes`）+ 发货 `trip_id`/会话/扫码事实/计划行 `origin` 关联列与索引；历史发货回填为 confirmed 趟次，历史会话/事实 `trip_id` 留空；up preflight/唯一活动趟、down 守卫、旧库 `SCHEMA_NOT_MIGRATED`。trips API：`GET/POST /outbound/:id/trips`、`GET/PATCH /outbound/:id/trips/:tripId`、`POST .../cancel`、`POST .../vehicle`；开趟/草稿（待补重量）/空车换车/取消，确认绑定 `trip_id` 并固化本趟逐行四态；作业会话/扫码事实按趟关联，首趟确认后第二趟可写，迟到事实归最近确认趟；同货主跨单同包 409 且零写入；`complete`/短关在有活动趟时拒绝。新增 `p5-1-migration`、`p5-1-trips` 单测；迁移链测试补 053 down 一步，P5-0/扫描/作业清单旧预期按 P5-1 更新。**未改库存写链、Web 页面、PDA/小程序；未应用预览/样本库；未合并 master。**
- t2 验证：`tsc --noEmit -p apps/api` exit 0；定向 `p5-1` **6/6**、`p5-0`/迁移链/扫描/作业清单/出库/发货 **39/39**、此前的 P5-0 四态/多批发货/工作台回归均通过；**Web 构建与完整 E2E/完整 API 套件属 t4/t6 门禁，不在 t2 计通过**。OpenAPI 已由 `npm run openapi` 重新生成（提交 `051a36d`）。
- t3（提交 `3eadf91`）：`POST /outbound/:id/plan-changes`（add/increase/decrease/end_pending 一次保存，原行/合同/已确认趟次保留，低于已发 `PLAN_BELOW_SHIPPED`、低于已装 `PLAN_BELOW_LOADED`）、`POST /outbound/:id/lines/:lineId/end-pending`（仓管员结束非最后一行，最后一行 `SHORT_CLOSE_ADMIN_REQUIRED`，活动装车 `LINE_HAS_ACTIVE_ITEMS`，零库存/流水）、006 待归行 GET/POST/assign/revoke 与确认守卫（`PENDING_ITEMS_UNASSIGNED`/`PENDING_ITEMS_NOT_SHIPPED`）；`getOrder`/发货/出库列表剩余扣结束量，详情返回 `cancelled/pendingClosed/origin`；结束行拒绝新装车；短关为剩余行写逐行结束证据，短关更正同步逐行证据；兼容 `PATCH /outbound/:id/plan` 写同一变更台账。**未应用预览/样本库、未合并 master；Web 待 t4。**
- t3 验证：`tsc --noEmit -p apps/api` exit 0；`p5-1` **11/11**（migration 2 + trips 4 + plan 5）；出库/发货/更正/扫描/作业清单/工作台/列表定向回归 **51/51**；OpenAPI 已重新生成（待提交）。
- t7（提交 `942f635`，t5 1-6 修复）：旧库条码归属先判 `p51Ready` 且不 JOIN 新表；`PATCH /outbound/:id/plan` 复用计划变更守卫（已结束 409、低于已装/已发 422）；同货主同包跨单并发 advisory lock + 锁定读；`loadedByLine` 只算当前活动趟；已结束行确认实发 409；空车换车=原趟 cancelled+新趟新车号+`GET /outbound/{id}/trips/vehicle-changes`；clientKey 在正式加行后重放仍幂等。新增 `p5-1-fix` 回归。
- t7 验证：`npm run typecheck` exit 0；`npm run build` exit 0；`p5-1` **18/18**（fix 7 + migration 2 + trips 4 + plan 5）；定向回归 **49/49**；旧库条码、跨单并发 3 次均 200/409、active=1；未应用预览/样本库、未合并 master、未改 Web。
- t10（提交 `7d4547e`，t9 F1/F2/F6/F7）：named lock 按事务深度仅最外层释放；工作台 pending/stale 全量剩余>0计数（不按 top5）；clientKey 趟次确认后重放 200 同结果；loadedByLine 纳入当前趟 trip_lines 草稿（逐行取较大值），上一趟不阻塞。新增 `p5-1-fix2` 并发回归。
- t10 验证：`npm run typecheck`/`npm run build` exit 0；`p5-1-fix2` **5/5**；scan/pending 并发 3 次均 200/409；工作台 7 个零剩余单不计数、正剩余 +1（HTTP API count）；未改 Web、未合并 master。
- t13（提交 `c1e3968`）：新增 `GET /outbound/trip-summaries?ids=` 只读批量摘要（found/tripStatus/tripNo/currentTrip/lastTrip/nextTripNo/tripCount），最多 100 个，空/超限 422、未知 id found:false、旧库 409；不改写链、不加迁移、不改 Web；新增 `p5-1-trip-summary` 测试。
- t13 验证：`npm run typecheck` exit 0；`p5-1-trip-summary` 3/3；与 p5-1 fix/fix2/trips 合跑 19/19；旧库 409、空/超限 422、未知 found:false、匿名 401、PDA 403；未改 Web、无迁移、无写链。
- t14（提交 `773dab5`）：`addPendingItem` clientKey 查询加 order_id 并先按 (orderId,tripId) 校验归属，跨单 B tripId+ck 在 A 单 404/409 且不返回 B；同单确认后重放仍 200 同 ID。工作台 pending/stale 候选纳入 activeTrip（remaining=0 也计数），`outboundActuals` 200 分片；F4-lite 待归行文案进 copy；新增 `p5-1-fix3` 跨单/活动趟回归。
- t14 验证：`npm run typecheck`/`npm run build` exit 0；`p5-1-fix3` 2/2；fix3+workbench+fix2 11/11；attribution/report 7/7；跨单 B tripId+ck 在 A 单 404、A 无记录；活动趟零剩余计入 pending/stale；未合并 master。
- t6 收口（2026-12-06，产品 `8d720c17`，L3 测试 `bf8f9d1`）：完整单测 **978/978**（R1 唯一失败为旧 `scan.test` 跨单期望，`3933fbc` 测试修复）；完整 E2E **主 449/449 + 目录 20/20、flaky 0**（R2/R3 测试隔离/日期控件修复 `68c5bc3`/`bf8f9d1`，R4 通过）；`check:preflight`/`build` exit 0，OpenAPI 无 diff；**已合并 master `335a2178`（parents `1db3ffb2` + `72edf44`）并 push；053 已应用预览**，预览 trips=8、库存指纹 126/4637/1393.1562、legacy 1、journal 846、bucket 0。验收见 [P5_1_ACCEPTANCE.md](./archive/acceptance/P5_1_ACCEPTANCE.md)；下一批 **P5-2**。
- 范围/边界：只做 Web + API；PDA/小程序冻结，只保证旧报文兼容；不改库存键/桶键/`stock_journal`/报表/`StockBalance`，不设预占/在途库存；月单/跨月/按趟更正归 P5-2，货主独立目录归 P5-3；不新造订单状态、不新增侧栏/路由。
- 已确认项（P51-1…15/O1–O10）：趟次按单、最后一行必须管理员短关、剩余归零沿用既有 `settleStatus`/`complete`、减量低于已发/已装禁止、归行不生成工作项、仅空车可换车、历史会话/事实趟次留空、跨单查重含已确认事实、本批不做结束行撤销、工作台按剩余>0 或 activeTrip 统计。
- 任务：t2 053+趟次/确认/发货读模型/会话与事实关联；t3 计划变更/结束行/待归行/归行/跨单查重/剩余与工作台；t4 Web；t5 独立评审；t6 L3/验收/台账/合并。**t6 已完成并合并；下一批 P5-2**。

## P5-2 跨月余量与货主对账单（2026-12-06 **t1 规格/设计完成；t2/t3/t4 已实现；T5/T6/T7/T21/T23 验收与评审完成；L3 R3 通过（`c53d3057`，单测 993/993、主 456/456、目录 20/20），FL-17/FL-18 已关闭；已合并 master `47a837a7` 并 push；054 已应用预览；下一批 P5-3**；分支 `codex/p5-2-owner-statements`，worktree `.local/p5-2-work`，起点 `master@1f923f4d`，产品代码 `bfd5e1b2`，L3 R3 测试 SHA `c53d3057`，迁移 **054**）

- 口径：规格 [P5_2_SPEC.md](P5_2_SPEC.md)、设计 [P5_2_DESIGN.md](P5_2_DESIGN.md)、`DECISION_LOG` P52-1…14；上游 [P5 交接登记](P5_HANDOVER_REGISTER.md) §5、[PRINT_SPEC](PRINT_SPEC.md)「货主月度对账单」、[P3_0D_SPEC](P3_0D_SPEC.md)、[REPORTS_UI_OPTIMIZATION_PLAN](REPORTS_UI_OPTIMIZATION_PLAN.md)。
- **5 项已确认口径**：①`/statements` 报表分析组新增一个侧栏入口、详情隐藏，只加这一个，不扩报表中心/不加页内 tabs；②月单合同支持入库+出库，本批验收以出库为主；③本批只做趟级业务日期更正，多趟单据级更正 422；④硬关账只阻断 `unposted`（待确认入库/活动趟/待归行/未关闭会话），`carryover` 余量待提只提示；⑤admin 生成/更正/关账，operator 只读。
- **实际计数（2026-12-06 只读核对）**：当前 `routes.ts` **30 条**、侧栏 **17 项**、报表分析 **4 项**（不得沿用 27/15/16）；P5-2 后 **32 条 / 18 项 / 5 项**；B9 后 **33 条 / 19 项**；P5-2+B9+P9 后 **35 条 / 21 项**（P9 为登记推算）。详见 `P5_2_SPEC` §3。
- **P9 关系**：`/statements` 是报表分析组独立第 7 入口/对账文档，不并入 P9 六张报表、不扩报表中心、不加页内 tabs；P9 实施不得删除/并入该入口。P9 的 `/reports/stock-summary` 取代 `/reports/monthly`（重定向），不新增报表中心/收藏页/批次页。
- **054 判断**：5 张新表（`monthly_statement_documents`/`monthly_statements` 版本/`monthly_statement_lines`/`monthly_statement_changes`/`outbound_trip_date_corrections`）；不改库存键/桶键/`stock_journal` 结构/既有报表默认口径/`StockBalance`；down 有数据拒绝、旧库 409 `SCHEMA_NOT_MIGRATED`。**P12-1 原登记 054 顺延 055+**（`DECISION_LOG` P52-9）。
- **任务**：t2 054 + 月单读/生成/打印 API + 趟级更正 + 多趟 422 + 会计期间 `unposted`/`carryover` + 契约/OpenAPI/API 测试；t3 Web（`/statements` 列表/详情/打印态、出库详情趟级更正、会计期间页签）+ E2E/截图/impact-map/sidebar 17→18；t4 独立评审/验收/L3。**t1 只改 docs**：不建 054、不改 `apps/`/`packages/`/`tests/`/`scripts/`、不应用数据库、不合并/不 push。
- **验收**：A1 跨月余量、A2 出库多趟、A3 v1/vN、A4 单趟更正、A5 多趟 422、A6 原版重印、A7 停用货主、A8 `unposted` 关账拦截、A9 `carryover` 不阻断+operator 只读、A10 入库辅助；另覆盖幂等/版本冲突/空月/无有效业务日/旧库/库存指纹零变化。
- **边界**：不做计费/单价/费用、B9 积木正式模板/自动发送、按趟重开/改车号/改数量、PDA/小程序、历史单据迁移、多租户/RBAC/审批、报表中心/页内 tabs。**下一批 P5-3**（P5-2 已合并，待启动）。
- **t8 收口（2026-12-06/07，L3 R3 通过，已合并）**：验收 [P5_2_ACCEPTANCE.md](P5_2_ACCEPTANCE.md)。L3 R1 `bfd5e1b2`：单测 993/993、目录 20/20、主 **455/456**（FL-17，已由 T25 `aa3bdf23` 修复：spec 6/6、repeat5 5/5）；L3 R2 `aa3bdf23`：单测 993/993、目录 20/20、主 **455/456**（FL-18，已由 T27 `c53d3057` 修复：p5-2 6/6、period-close 5/5、顺序 22/22）；**L3 R3 `c53d3057`（经批准第 3 次）通过**：单测 **993/993**、主 **456/456（flaky=0，exit 0，53.6m）**、目录 **20/20（exit 0，5.5m）**、汇总 `ok=true`。三轮均 `retries=0`、证据冻结；FL-17/FL-18 按关闭标准关闭。**054 已应用预览**（2026-12-07，用户批准）、**已合并 master `47a837a7` 并 push**、生产与实体设备未验收。**下一批 P5-3（P5-2 已合并，待启动）。**

## P5-3 货主能力档案与独立条码目录（2026-12-07 **实现/评审完成；L3 R3 未通过硬门禁（单测 1004/1004、目录 20/20 通过；主套件 461/463，仅既有 FL-09 2 条；R2 共享状态失败已由 T21 修复且未复现）；不可合并**；分支 `codex/p5-3-owner-capability-catalog`，worktree `.local/p5-3-work`，起点 `master@1f81cd9d`，产品/迁移/契约/Web `55474a6a`，测试 `d6a8ee57`，迁移 **055/056**，未合并/push）

- **状态更正（2026-12-07 晚，当前基线）**：P5-3 已按用户批准的 FL-09 例外以 `--no-ff` 合并 master **`912ccc5d`** 并 push；**055/056 已应用本地预览**（`maozhi_preview_ee33f6c8441a55c0`，schema 56 条、末条 056；未写业务数据、生产未应用）。下文 T7 的“未合并/未应用预览/不可合并”为当时历史；L3 R3 数字与 FL-09 保持 OPEN 的事实不变。**下一批 P6-1。**
- 口径：规格 [P5_3_SPEC.md](P5_3_SPEC.md)、设计 [P5_3_DESIGN.md](P5_3_DESIGN.md)、`DECISION_LOG` P53-1…17；上游 [P5 交接登记](P5_HANDOVER_REGISTER.md) §6、[多货主规格](MULTI_OWNER_SPEC.md) §5/§7/§12、[多货主能力审计](MULTI_OWNER_CAPABILITY_AUDIT.md)。
- **只读核对（2026-12-07）**：master `1f81cd9d`；054 已应用预览；下一号 055；`routes.ts` **32 path / 12 hideInMenu**、侧栏 **18**、报表分析 **5**（P5-3 不新增）；`master_owners` 只有 `preferred_measure_mode/preferred_pick_mode`；`custom_field_defs` 全局；`catalog_head id=1` 全局单目录；双计量已按行写聚合/桶。
- **能力档案**：每货主连续版本 + 当前 head/revision；保存即生效、版本不可变、无回滚；新单绑定建单版本，旧单不回改。字段可见/必填/可搜索/导出（只收紧，`name/model` 不可隐藏/取消必填）、搜索展示顺序、计量默认+允许+商品覆盖、现场默认（两种始终可切换）、目录启用/列映射/单位/`full_exact` 解析。能力配置**不**新增页签/路由，挂 `/master-data?tab=owners` 行内“作业设置”抽屉。
- **双计量**：A1–A7 以验证现有聚合层/桶层写链与合计为主；只修“新行默认未接货主能力”“出库看不到两层可用量”“allowed 未校验/商品覆盖缺失”；不改库存键/桶键/`stock_journal`/报表默认口径/`StockBalance`；一行仍一种模式，两层都有货时拆行。
- **独立目录**：`catalog_versions.owner_code/owner_version_no/is_legacy/capability_version_id` + `catalog_owner_heads`；同货主完整码唯一、不同货主同码并存；按货主连续版本/原文件/旧版回放；Web 只供查资料/预填，不写库存、不截前三位；查码只查本货主当前版，他货主同码 422。
- **旧全局目录**：现有版本全部 legacy/owner=NULL，不自动归属；`catalog_head` 冻结为只读 `catalog_legacy_head`；管理员可“复制为货主候选”（条目/原文件/哈希原样、不重新解析、不改码）再发布；原版本/扫描事实不变。
- **055/056 判断**：055 能力档案（`owner_capability_versions`/`owner_capability_heads` + 入库/出库单 `capability_version_id` 可空）；056 目录 owner 化（owner/版本号/head 表/条目商品映射/旧 head 冻结）；056 依赖 055；down 有版本/绑定/owner 目录/商品映射拒绝；旧库新接口 409 `SCHEMA_NOT_MIGRATED`。**P12-1 原登记 055 顺延 057+**（P53-13）。
- **权限/审计/错误码**：读登录态；能力保存 admin；**目录上传候选 operator+admin（只建候选、不发布）**；目录复制/放弃/重建/发布 admin；operator 候选上传 200、其余写 403 零写入；`owner.capability.save`/`catalog.upload|publish|copy_legacy` 审计；写命令幂等；错误码见 `P5_3_SPEC` §8。
- **验收**：A1–A11（双计量/第三家/同码/不截码/旧版回放）+ P53-B1…P53-B7（能力档案/目录配置/权限/审计/幂等）+ P53-M1/P53-M2（055/056 up/down/回放）；第三家为合成数据、全部经配置/API 建立，不写死中新/加成。T4 独立验证、T5/T6 评审、T7 L3。
- **任务**：T1 规格/设计/口径（本行，已完成）；T2 055/056 + 后端/契约/OpenAPI/定向测试；T3 Web 抽屉/`/catalog` 按货主/入出库表单与详情 + E2E/截图/impact-map；T4 独立验证；T5/T6 评审；T7 收口。
- **边界/不做**：多租户/RBAC、货主编码展示、通用截码、拖拽表单生成器、PDA/小程序/B9、库存键/桶键/流水/报表默认口径、目录自动建商品/批次、xlsx/csv、历史单迁移、能力版本回滚、全量 test/E2E、合并/push。
- **t1 只改 docs**：不建 055/056、不改 `apps/`/`packages/`/`tests/`、不应用数据库、不合并/不 push；T2 从 T1 requirements 门禁通过后启动。
- **t7 集成收口（2026-12-07，L3 R1/R2/R3 均未通过硬门禁 → 不可合并）**：验收 [P5_3_ACCEPTANCE.md](P5_3_ACCEPTANCE.md)。产品/迁移/契约/Web `55474a6a`（T16 Web 修复；运行期他人 docs-only `79140999`=P53-19）；测试 `d6a8ee57`（T19 `b86d65c7` + T21 `d6a8ee57`，T20/T22 复审 pass）；worktree 干净、未合并/未 push。完整单测 `npm run test` R1 **tests 1004 / pass 978 / fail 26（exit 1，约 58.5 分钟）**：26 条全部为旧迁移链/旧库契约测试（055/056 在链头导致硬编码 down 错位 2 步、`fixture()` 默认种 owner 目录使 `rewindTo()` 被 056 down 守卫拒绝、`catalog-abandon-migration` 旧库上传断言应为 409 `SCHEMA_NOT_MIGRATED`）；P5-3 功能套件全部通过；归类 **测试**。完整 E2E R1 **未运行**（单测门禁确定性失败，按纪律不在同 SHA 追加/重跑）。**R2 `b86d65c7`**：单测 **1004/1004 通过（exit 0，58.8 分钟）**，完整 E2E 主套件 **417/463（46 failed，flaky=0，exit 1，69.4 分钟）**，目录套件运行至 9/20 被会话额度中断、未完成；失败已归因 **共享状态/测试隔离**（`owner-filter` spec 永久改共享货主 `preferred_measure_mode=piece_weight`，P5-3 起成为新单默认 → 缺桶 422/桶 UI 超时级联；`p5-3` spec 独立 7/7 通过），隔离 `p5-1` 单跑 7/7、`owner-filter→p5-1` 顺序 5 failed/18。**R3 `d6a8ee57`（第 3 次常规 L3，按 T7 派发合同）**：完整单测 **1004/1004 通过（exit 0，56.3 分钟）**；完整 E2E 主套件 **461/463（2 failed，均为既有 FL-09 `list-ux-a-resize` 拖拽长任务 51/55 ms，flaky=0，exit 1，57.3 分钟）**；目录套件 **20/20 通过（exit 0，6.0 分钟）**；R2 的共享状态级联未复现（`p5-1-trips-plan`、`p5-3` spec 均通过）。FL-09 隔离 repeat5 **10/10 通过、未复现**，按关闭标准保持 OPEN。**055/056 未应用预览**（54 条迁移、末条 054、无 055/056 表；指纹 126/4637/1393.1562、journal 846、bucket 0 未变）；生产/实体设备未验收。**下一步**：① 队长/用户决定既有 FL-09 是否按例外处理；② 用户明确批准 055/056 预览应用；③ 用户明确批准合并/push（`--no-ff`）。L3 未通过期间不得合并。

## P6-1 库存三页（2026-12-08 **实现/评审完成（T4/T10/T12 均 pass）；L3 R1 未通过（单测 1010/1009/1，过期断言）、R2 未通过（单测 1010/1010、目录 20/20、主 470/474，4 failed 测试侧）、T17 `d8984ce2` 修复后 R3（用户批准第 3 次）未通过（单测 1010/1010、目录 20/20、主 472/474，2 failed = FL-05 复发 + FL-19 新增，隔离 5/5 未复现）；3 次自动 L3 用尽、不可合并**；分支 `codex/p6-1-stock-three-pages`，worktree `.local/p6-1-work`，基线 **master `0f24d78f`**（P5-3 已合并、055/056 已应用本地预览），迁移 **无**）

- 口径：页面/接口规格 [STOCK_PAGE_SPEC.md](STOCK_PAGE_SPEC.md) §0；决策 [DECISION_LOG.md](DECISION_LOG.md) P61-1…12；设计来源 `STOCK_MODULE_REDESIGN_PROPOSAL.md` §4–§10、施工卡 `STOCK_MODULE_TEAM_ALIGNMENT.md` §3、视觉索引 `STOCK_MODULE_VISUAL_REFERENCES.md`；IA/页面清单 `WEB_UX_SPEC.md` §1/§14.6、`PAGE_INVENTORY.md`。
- **范围**：`/stock` 库存概览、`/stock/query` 库存查询、`/stock/as-of` 截止库存；侧栏库存组 4→6；旧 `/stock?...` 以 `replace` 到 `/stock/query?...`；概览 4 KPI/每仓卡/最近 6 变动/提示；查询完整承接老列表+三快捷条件+仓库条+全筛选汇总/当前页合计+层视图；截止独立 URL/日期/KPI/仓库汇总/三 Tabs/分页/导出；1440/1280。
- **API 边界**：新增 `GET /api/v1/web/stock/overview`；`GET /api/v1/web/lists/stock` 只增 `productModel/lastMovementAt/summary/warehouseFacets`；`GET /api/v1/stock/as-of` 增分页/排序/productModel/productCount/warehouseTotals；错误/权限/只读语义不变；无迁移。
- **计数**：P5-3 后 32 path/12 hideInMenu/18 侧栏/5 报表 → **P6-1 后 34 path/12 hideInMenu/20 侧栏/5 报表**；业务页 32 = 20 侧栏 + 2 页头 + 10 隐藏；详情/隐藏路由留 **P6-5**。
- **任务**：T1 规格/设计/台账（本行，2026-12-07 完成，verdict=pass）；T2 后端/契约/OpenAPI/定向测试（overview/list 扩展/as-of 扩展；无迁移；不改库存读模型/写链/权限）；T3 Web 三页/旧链接/下钻/侧栏/计数/1440-1280 截图/定向 E2E；T4 独立验证（三页/重定向/同快照/KPI/URL/待确认/负数/计数/视觉）；T5/T6 评审；T7 L3/验收/收口。顺序 T3 依赖 T2，T4 依赖 T3，T5/T6 依赖 T4，T7 依赖 T5/T6。
- **验收**：P61-A1…A9 见 `STOCK_PAGE_SPEC` §0.7；重点：旧链接条件不丢、概览/查询同快照数字一致、查询完整承接老能力、截止待确认不计合计/未来 422/负数标签、34/20/5、1440/1280 无页面横滚、读操作库存/流水/审计零变化、无 P6-2..P6-4/详情/流水结构/迁移。
- **边界/不做**：P6-2/P6-3/P6-4、仓库/商品详情页（P6-5）、库存流水结构、库存写链/口径/权限对象、迁移、新 UI 库/字体、查询高级筛选、合并/push。PDA/微信/B9 不动。
- **T1 只改 docs**：不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`、不应用数据库、不合并/不 push；T2 从 T1 requirements 门禁通过后启动。
- **T7 集成收口（2026-12-08，L3 R1 未通过 → 不可合并）**：验收 [P6_1_ACCEPTANCE.md](P6_1_ACCEPTANCE.md)。最终稳定 SHA **`dfb139fe`**（T11；含 T2 `424ca099`、T8 `4080af6d`、T3 `eaded9a9`、T9 `df7eafae`、T13 `12277789`）；工作区干净、未合并/未 push。L2 面：T4/T10 独立验证 + T12 复审均 pass（T12 定向 E2E 24/24；T10 三页 8/8 + 回归 40/40 + API 10/10；T14 定向 API 42/42、web-exports 无并发 5/5）。**L3 R1 `dfb139fe`**：完整 `npm run test` **tests 1010 / pass 1009 / fail 1 / skipped 0（exit 1，55.2 分钟）**，唯一失败 `apps/api/tests/report-interactions.test.ts:108` 仍断言旧 `/stock?...`（P61-2 已把报表库龄下钻改为 `/stock/query?...`），归类 **测试/过期断言**，非产品回归；完整 E2E 主/目录**均未运行**（单测门禁确定性失败，按纪律不在同 SHA 追加/重跑）。处置：T7 不改 `tests/`（Out of scope）；须新任务更新该断言（改为 `/^\/stock\/query\?/`，其余断言不变）落**新 SHA** 后做本批**第 2 次常规 L3**（完整 test + 完整 E2E 主/目录分别、`retries=0`）。**055/056 已应用本地预览**（schema 56/末条 056；预览服务仍 P5-3 树 `dd1ad146`，P6-1 未预览）；P6-1 无迁移；生产/实体设备未验收。**下一步**：① 测试断言修复新 SHA；② 第 2 次 L3；③ L3 通过后由用户明确批准合并/push。
- **T16 第 2 次常规 L3（2026-12-08，L3 R2 未通过 → 不可合并）**：T15 `99eee3a1`（父 `c23c9d3e`；仅 `apps/api/tests/report-interactions.test.ts:108` 断言改 `/^\/stock\/query\?/`）修复 R1 过期断言。完整 `npm run test` **1010/1010 pass（exit 0，54.2 分钟）**；完整 `npm run test:e2e` **目录套件 20/20 pass（exit 0，5.7 分钟）**、**主套件 470 passed + 4 failed / 474（flaky 0，exit 1，55.8 分钟）** → **L3 未通过**。4 条失败均**测试侧**：① `p5-2-owner-statements.spec.ts:153` 路由计数期望 32、实得 34（P6-1 新增 2 路由未同步）；② `stock-layers.spec.ts:197` 与 ④ `web-list-states.spec.ts:97` 仍断言旧通用空态文案（P6-1 已改「没有符合条件的库存」）；③ `web-exports.spec.ts:83` 两页 rows 期望 240、实得 246，多出行为 `stock-three-pages` 的 `P61-WH-A…F` fixture 泄漏到共享 E2E 库，隔离复跑 `web-exports --grep "B1b2 stock"` **1/1 passed（37.1s）**。未发现产品回归；未使用 retries、未同 SHA 重跑；**本批已用满 2 次常规 L3，第 3 次须队长/用户批准**；修复须仅改 `tests/e2e/` 后落新 SHA。**055/056 已应用预览（schema 56/末条 056；预览服务仍 P5-3 树 `dd1ad146`）；P6-1 无迁移；未合并/未 push**。证据 `.local/evidence/p6-1-t16-l3-r2/`、`.local/p6-1-test-ledger.md` §2.1。
- **T18 第 3 次常规 L3（2026-12-08，用户批准；R3 未通过 → 不可合并，本批最后一次自动 L3）**：T17 `d8984ce2`（父 `121504d7`；仅 `tests/e2e/` 4 文件：p5-2 路由 34/侧栏 20、stock-layers/web-list-states 新空态、stock-three-pages afterAll 清理 P6-1 fixture）修复 R2 的 4 条测试侧问题。完整 `npm run test` **1010/1010 pass（exit 0，54.6 分钟）**；完整 `npm run test:e2e` **目录套件 20/20 pass（exit 0，5.7 分钟）**、**主套件 472 passed + 2 failed / 474（flaky 0，exit 1，56.0 分钟）** → **L3 未通过**。2 条失败均为**环境/测试时序 flaky**：① `inbound-list-toolbar.spec.ts:54` 焦点断言 = 既有 **FL-05 复发**；② `stock-as-of.spec.ts:71` `waitForResponse` 超时 = 新增 **FL-19**；隔离均 **5/5 未复现**，按关闭标准不关闭。R2 的 4 条经 T17 修复后 R3 未复现；无产品回归证据。未使用 retries、未同 SHA 重跑；**3 次自动 L3 已用尽，失败不再自动第 4 次**；后续须用户决定 FL-05/FL-19 例外或新修 + 用户批准第 4 次 L3；合并仍需用户明确批准。**055/056 已应用预览（schema 56/末条 056；预览服务仍 P5-3 树 `dd1ad146`）；P6-1 无迁移；未合并/未 push**。证据 `.local/evidence/p6-1-t18-l3-r3/`、`.local/p6-1-test-ledger.md` §2.2。

## P6-2 异常包台账（2026-12-08 **已实现/L2 评审通过/L3 通过；已合并 master `cbc52248`（merge `6ade3a90`）；057 已应用本地预览**；分支 `codex/p6-2-exception-ledger`，worktree `.local/p6-2-work`，起点 **master `f7838307`**（P6-1 已合并），迁移 **057**）

- 口径：字段/页面/验收规格 [P3_0E_SPEC.md](P3_0E_SPEC.md) §15；决策 [DECISION_LOG.md](DECISION_LOG.md) P62-1…14；设计 [CYCLE_COUNT_EXCEPTION_REDESIGN.md](CYCLE_COUNT_EXCEPTION_REDESIGN.md) §3/§10、施工卡 [CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md](CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md) §7；IA/页面清单 `WEB_UX_SPEC.md` §14.7、`PAGE_INVENTORY.md` 行 30/§3。
- **范围**：`/exceptions` 台账重做：tabs 全部/已登记/已作废（URL、不做计数）→ 日期/仓库/原因三快捷 + 高级（货主/商品关键词）→ 生效 chips → 有效包数汇总 → 7 列（日期/单号/商品与来源/包数/原因/状态/操作）+ 次行（仓库/货主/批号/等级）+ 行展开 → admin「更多→作废」抽屉；登记抽屉 720px 两列、原因不预选、`other` 必填、日期禁未来；1440/1280。
- **快照/审计**：历史商品名/规格用 `productNameSnapshot`/`productModelSnapshot`；**新增迁移 057**（`exception_packages.product_model_snapshot VARCHAR(200) NULL`，up 加列 + 按 `master_products.model` 回填历史行，down 只删列）；`productKeyword` 匹配快照名/编码/规格并转义 LIKE `%/_`；作废审计 before 完整原行、after 原行 + 原因/人/时间；create after 补规格快照/备注。
- **计数/边界**：保持 **34 path / 12 hideInMenu / 20 侧栏 / 5 报表**；不新增路由/侧栏/权限点/审计动作；不写库存/流水、不拦出库、不扫码/绑包、无详情/导出/编辑/附件/批量；P6-3/P6-4 不在本批。
- **任务**：T1 规格/设计/台账（本行，requirements 通过）；T2 057 + 后端/契约/OpenAPI/定向测试（快照字段、关键词转义、审计完整原行、p62Ready 守卫）；T3 Web 台账重做 + E2E/截图/impact-map（旧 spec 断言同步）；T4 独立验证（1440/1280、tabs/筛选/chips/7 列/展开/抽屉/权限/409/快照/审计/零库存指纹）；T5/T6 评审；T7 L3/验收/收口。顺序 T3 依赖 T2，T4 依赖 T3，T5/T6 依赖 T4，T7 依赖 T5/T6。
- **验收**：P62-A1…A14 见 `P3_0E_SPEC` §15.8；重点：34/12/20/5、tabs URL、三快捷+高级+chips、7 列 1440/1280、行展开、快照不跟变、关键词转义、审计 before 完整原行、admin/operator/409、有效包数、空/错/加载、057 up/down/旧库 409、库存指纹不变。
- **边界/不做**：P6-3/P6-4、循环盘点、详情路由、导出、编辑、附件、批量、扫码/绑包、库存/出库拦截、新权限点、status tabs 计数、货主/仓库名称快照列、新 UI 库/字体、合并/push。
- **T1 只改 docs**：不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`、不应用数据库、不合并/不 push；T2 从 T1 requirements 门禁通过后启动。
- **T2 后端/契约/迁移（`923cf0b2`）**：057 up 加列 + 按 `master_products.model` 回填（`NULLIF` 空串）、down 只删列；`migrate.ts` 注册、`p62Ready` 独立于 `p3_0eReady`（旧库列表/登记/作废 409 不 500）；行契约改 `productNameSnapshot`/`productModelSnapshot`、列表移除 `master_products` JOIN；`productKeyword` 转义 `\`/`%`/`_` 并显式 `ESCAPE '\\'`；作废审计 before 完整原行 14 字段、after 含原因/人/时间、create after 补规格快照/备注；审计注册中文投影；typecheck/build/preflight 0，定向测试覆盖快照不跟变/关键词字面/审计/旧库 409/057 演练/零库存指纹。
- **T3 Web（`90cb3710`）**：`/exceptions` 重做（Warning 页头 + 唯一主操作 + 单条 info；tabs 全部/已登记/已作废写 URL；默认本月 + 仓库/原因快捷 + 高级货主/商品关键词 + 生效 chips/清空；有效包数汇总；7 列 + 次行 + 单行展开；admin 更多→作废 500px 抽屉；operator 无入口；登记抽屉 720px 两列/原因不预选/other 必填/日期禁未来/包数 >0；空/错/加载）；E2E 重命名 `exceptions-ledger.spec.ts` + `impact-map`；1440/1280 无页面横滚；`routes.ts`/侧栏无 diff。
- **T4 独立验证（L2）**：定向 API 4/4（`exception-packages`、`p6-2-migration`、`migration-chain`）、定向 E2E 3/3（台账两用例 + 路由计数 34/12/20/5）、补充探针（仓库/货主 chips、可见单行展开、无 UUID、筛选态无新增基础资料）、独立指纹/审计脚本、preflight/build 0；四表指纹在登记/作废前后 `deepEqual`，作废审计 before 14 字段完整；证据 `.local/p6-2-t4-test-ledger.md`、`.local/evidence/p6-2-t4/`。
- **T5/T6 评审（pass）**：T5 核对 057 up/down/回填、契约不再 JOIN、关键词转义、汇总只计未作废、审计完整原行、无库存/审计动作/权限新增、OpenAPI 零 drift；T6 复核 tabs/筛选/7 列/展开/抽屉/权限/空错加载/快照/关键词/1440-1280，仅 3 条 low 非阻断（默认月 chip 关闭无可见效果、重置连带清 status、docs spec 名滞后）。
- **T7 集成收口与 L3（`90cb3710`，通过）**：验收 [P6_2_ACCEPTANCE.md](P6_2_ACCEPTANCE.md)。**L3 一次常规运行通过**：完整 `npm run test` **1011/1011 pass（exit 0，58.3 分钟）**；完整 `npm run test:e2e` **主套件 474/474 + 目录套件 20/20，failed 0/flaky 0，2/2 exit 0（59.6/6.2 分钟）**；`retries=0`、同 SHA 未重跑。docs-only 收口修正旧 spec 文件名（`P3_0E_SPEC` §15.10、`DECISION_LOG` P62-14、`CYCLE_COUNT_EXCEPTION_REDESIGN` §10.3、`CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT` §7）。**057 未应用预览/样本库/生产**（预览仍 P6-1 树 `c8c1a109`、schema 56/末条 056、`exception_packages` 0 行且无规格快照列；指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变），**预览应用 057 需用户单独批准**。**未合并、未 push；合并/推送须用户明确批准。L3 通过 ≠ FL 关闭 ≠ 自动授权合并。**
- **状态更正（2026-12-08）**：上述 T7 中「057 未应用预览/未合并/未 push」为当时记录；P6-2 已合并 master **`cbc52248`**（merge `6ade3a90`），**057 已应用本地预览**（schema 57，`product_model_snapshot`，`exception_packages` 0 行）。

## P6-3 循环盘点列表/日程（2026-12-08 **已实现/L2 评审通过；L3 R1 未通过（T6 已修）、R2 原始 474/477（3 条 51–58 ms 性能/环境），用户性能例外接受、验收通过；未合并/未 push**；分支 `codex/p6-3-cycle-list`，worktree `.local/p6-3-work`，起点 **master `6ade3a90`**（P6-2 已合并、057 已应用本地预览），迁移 **无**）

- 口径：字段/页面/验收规格 [P3_0E_SPEC.md](P3_0E_SPEC.md) §16；决策 [DECISION_LOG.md](DECISION_LOG.md) P63-1…12；设计 [CYCLE_COUNT_EXCEPTION_REDESIGN.md](CYCLE_COUNT_EXCEPTION_REDESIGN.md) §11、施工卡 [CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md](CYCLE_COUNT_EXCEPTION_TEAM_ALIGNMENT.md) §7；IA/页面清单 `WEB_UX_SPEC.md` §14.8、`PAGE_INVENTORY.md` 行 28/§3。
- **范围**：`/cycle-counts` 列表 + 顶部「循环盘点日程」+ 列表页「新建循环盘点」抽屉。日程用 `GET /cycle-counts/due` **全部 items** 列全部启用仓库三态（已到期/未到期/未安排），不是一仓一 Alert、不只 overdue、不进工作台待办；日程 6 列 + 行「新建」预填。列表 8 列（单号/仓库/范围/盘点日期/实盘进度含锁定格/差异/状态/操作），层/周期放范围第二行，创建人/时间默认隐藏可选；状态 tabs 全部/进行中/已完成/已作废写 URL；快捷仓库/层/周期 + 高级日期/单号 + chips/清空；作废只在进行中「更多 ▾」；抽屉 720px 四段分组、三种范围、两层、日期禁未来、冲突显示仓库名称。1440/1280。
- **API/计数边界**：只用现有 `GET /cycle-counts`、`GET /cycle-counts/due`、`POST /cycle-counts`、`POST /cycle-counts/:id/void`；不改 API/契约/迁移/库存锁语义/权限/审计动作；**保持 34 path / 12 hideInMenu / 20 侧栏 / 5 报表**，不新增路由/侧栏/隐藏路由。
- **不变量**：一张单只盘一层；只锁抽中格/桶键、不锁全仓；只写差异行；创建只锁格、作废只释放格，库存/流水不变。
- **任务**：T1 规格/设计/口径（本行，requirements verdict=pass）；T2 Web 实现（日程/8 列/tabs/筛选/chips/更多作废/抽屉/1440-1280，更新 `tests/e2e/cycle-count.spec.ts`）；T3 独立验证（三态/8 列/URL/作废/抽屉/空错加载/权限/零写入，L2 定向）；T4 Web/UX 评审；T5 L3/验收/收口。顺序 T2 依赖 T1，T3 依赖 T2，T4 依赖 T3，T5 依赖 T4。
- **验收**：P63-A1…A14 见 `P3_0E_SPEC` §16.8；重点：全部启用仓三态、8 列 1440/1280、tabs/URL、快捷/高级/chips、作废更多、抽屉冲突名、空错加载、admin/operator、409、零库存副作用、34/12/20/5。
- **边界/不做**：P6-4 详情/读数、详情版面/状态语义、导出、盲盘、发现行、只看差异/未盘、跨层一张单、整仓锁、工作台待办、tabs 计数、保存视图、新权限/审计/迁移、新 UI 库/字体、合并/push。PDA/微信/B9 不动。
- **T1 只改 docs**：不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`、不应用数据库、不合并/不 push；T2 从 T1 requirements 门禁通过后启动。
- **T2 Web（`379d61ec`）**：`/cycle-counts` 重做——顶部日程卡用 `/cycle-counts/due` 全部 items 列全部启用仓库三态（已到期/未到期/未安排、空值 `—`、6 列、行内新建预填、卡片内滚动/表头固定、无逐仓 Alert）；列表 8 列（范围第二行层/周期、进度含锁定格、差异两行）、创建人/时间默认隐藏；tabs 写 URL（全部无 `status`、不做计数、切 tab 保留筛选/pageSize）；仓库/层/周期三快捷 + 高级日期/单号 + chips/清空/非法回退；进行中「更多→作废」480–520 抽屉二次确认、无行内红字；720px 四段新建抽屉（冲突显示仓库名称不显示编码并禁用提交、日期禁未来、409 兜底）；日程/列表独立空错加载。同步旧 `cycle-count.spec.ts`，新增 `cycle-counts-schedule.spec.ts` 并登记 `impact-map`；无 API/契约/迁移/详情/权限改动。
- **T3 独立验证（L2 pass）**：定向 E2E 5/5（新 3 + 旧 2）、路由计数 1/1（34/12/20/5）、定向 API 5/5；独立探针确认日程 items=7/行=7、Alert=0；1440 表内 1136/1136、1280 表内 1002/976（26px 表内余量，页面无横滚、8 列完整）；登记 1280 列宽算术冲突观察（非阻断）。证据 `.local/evidence/p6-3-verify-report.md` 与 `p6-3-verify-*` 日志/截图。
- **T4 Web/UX/IA 评审（pass，reviewed `379d61ec`）**：日程三态/6 列、列表 8 列/双宽、tabs/快捷/高级/chips/URL、作废更多/二次确认/409、新建抽屉四段/冲突名、空错加载、admin/operator、计数与边界均成立；3 条 low 非阻断：R1 1280 26px 与 §16.3 列宽算术冲突（规格层）、R2 `ellipsis` 无 antd Tooltip、R3 旧库 409 文案「049」实为 P3-0e。
- **T5 集成收口与 L3（`379d61ec`，R1 未通过；本行）**：验收 [P6_3_ACCEPTANCE.md](P6_3_ACCEPTANCE.md)。**L3 一次常规运行未通过**：完整 `npm run test` **1011/1011 pass（exit 0，58.5 分钟）**；完整 `npm run test:e2e -- --retries=0` **主套件 476 passed + 1 failed / 477（flaky 0，exit 1，60.5 分钟）+ 目录套件 20/20（exit 0，6.1 分钟）**，总 exit 1；同 SHA 未重跑。唯一失败 `product-code-hidden.spec.ts:20`（`/stock/query` 全量共享库 339 条、默认 50 条/页，新商品不在第 1 页；未按关键词/翻页定位即断言可见），隔离单用例 `--repeat-each=5` **5/5 通过** → 归类 **共享状态/测试数据隔离（测试侧），非产品回归**；失败已冻结 `.local/evidence/p6-3-t5-l3-r1/`。**P6-3 无迁移**；预览只读：health/`/cycle-counts` 200、`X-Preview-Head=8678b275`（仍 P6-2 树）、schema 57/末条 057、指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变。**不可合并、未合并/未 push**；须测试修复落新 SHA（`tests/e2e/`，不在 T5 范围）后再做第 2 次 L3（须用户批准）；L3 未通过 ≠ 产品回归 ≠ 可合并。
- **T6 测试修复（`59b1667e`）**：仅 `tests/e2e/product-code-hidden.spec.ts` +3/−1，`/stock/query?product=<唯一商品名>` 先过滤再断言；UUID 精确文本计数与 body 正则断言原样保留、未放宽。定向 product-code-hidden **2 passed**、`--repeat-each=5` **10 passed**（用例 5/5）；stock-three-pages + stock-source **13 passed**；typecheck/build/preflight exit 0。
- **T7 第 2 次常规 L3 与最终收口（`59b1667e`，用户已批准；原始未全绿、用户性能例外接受）**：完整 `npm run test` **1011/1011 pass（exit 0，58.8 分钟）**；完整 `npm run test:e2e -- --retries=0` **主套件 474 passed + 3 failed / 477（flaky 0，exit 1，60.3 分钟）+ 目录套件 20/20（exit 0，6.3 分钟）**，总 exit 1；同 SHA 未重跑。3 条失败均为 `longtask >50ms`：`b6i4-resize-performance` **58 ms**、`list-ux-a-resize` inbound/outbound **51/51 ms**；隔离两条 spec ×5 共 20 次 **9 passed / 11 failed**，归类 **环境/性能阈值**（FL-09 同族；b6i4 新登记 FL-20），与 P6-3 页面改动无直接关系；R1 的 `product-code-hidden` 修复后通过。**用户 2026-12-08 按 1–8 ms 性能/环境例外接受，P6-3 验收计为通过；原始 474/477 保留、不写成全绿、FL 不关闭、阈值不改。** 失败冻结 `.local/evidence/p6-3-t7-l3-r2/`。**P6-3 无迁移**；预览只读：health/`/cycle-counts` 200、`X-Preview-Head=8678b275`（仍 P6-2 树）、schema 57/末条 057、指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变。**未合并/未 push；合并需用户另行明确批准；L3 原始未全绿 ≠ FL 关闭 ≠ 可合并。**

## P6-4 循环盘点详情/读数 + P6-5 仓库/商品库存详情（合并发布单元）（2026-12-08 **已实现、子批 L2 + 两轮评审通过；组级 L3 R1 未通过（测试侧已修 `73f5946a`）、新候选 r2 重做完整 L3**；分支 `codex/p6-4-5-stock-details`，worktree `.local/p6-4-5-work`，基线 **master `e1fa431c`**（P6-1/P6-2/P6-3 已合并；预览 P6-3 head `3f37beee`），迁移 **无**）

- 口径：P6-4 字段/页面/验收 [P3_0E_SPEC.md](P3_0E_SPEC.md) §17、[CYCLE_COUNT_EXCEPTION_REDESIGN.md](CYCLE_COUNT_EXCEPTION_REDESIGN.md) §12；P6-5 字段/页面/验收 [STOCK_MODULE_REDESIGN_PROPOSAL.md](STOCK_MODULE_REDESIGN_PROPOSAL.md) §18；IA/页面清单 `WEB_UX_SPEC.md` §14.9/§14.10、[PAGE_INVENTORY.md](PAGE_INVENTORY.md) 行 29/35/36；决策 `DECISION_LOG` P64-*/P65-*/P6G-*；组级 L3 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §15、`AGENTS.md`「P6 组级 L3 与合并候选冻结」。
- **合并发布单元**：P6-4 重做已有隐藏 `/cycle-counts/:id` 详情/读数；P6-5 新增两条隐藏路由 `/stock/warehouses/:code`、`/stock/products/:code`。不新增侧栏；**最终 36 path / 14 hideInMenu / 20 侧栏 / 5 报表**（P6-4 不改计数，P6-5 +2 path/+2 hide）；业务页 34 = 20 侧栏 + 2 页头 + 12 隐藏。
- **P6-4 范围**：4 KPI（实盘进度/差异行数/差异合计/锁定格数）、状态信息条（进行中/已完成/已作废）、紧凑概览、明细状态（未盘/已盘/有差异；零账面附加标签、零账面实盘>0=有差异（盘盈））、聚合 9 列/桶层 11 列且 1280 状态/操作可见、唯一主操作「核对差异并回写」、作废进「更多」、读数抽屉按完整行身份刷新（新增只读 `GET /cycle-counts/:id/lines/by-key`）、聚合/桶层与回写只写差异、审计沿用现有；404/旧库 409/空/错/加载/1440-1280。
- **P6-5 范围**：仓库详情（4 KPI/7 列商品表/当前页合计/库龄五档+不可归龄/最近 6 变动/导出本仓/刷新/admin 调整入口/404/空错加载）；商品详情（4 KPI/仓库分布 7 列/件重桶明细仅实桶/待发明细只计 open+partially_shipped/最近 6 流水/导出该商品/admin 调整入口）；新增只读 `GET /api/v1/web/stock/warehouses/:code`、`GET /api/v1/web/stock/products/:code`；入口/互链/流水返回来源接通；不新增侧栏/权限点。
- **API/不变量**：无迁移（下一号 058 不动）；不改库存键/桶键/`stock_aggregate`/`stock_buckets`/`stock_journal`/`StockBalance`/报表默认口径/待发/可发/库龄算法/写链/锁语义/权限/审计；所有读接口零写入；调整入口复用现有抽屉与 `POST /stock/adjustments`、`POST /stock/bucket-adjustments`。
- **任务**：T1 规格/设计/台账（本行，requirements verdict=pass）；T2 P6-4 后端/契约（by-key 只读查询 + OpenAPI + 定向测试）；T3 P6-4 Web（详情/读数/底部操作条/状态语义/1440-1280 + E2E）；T4 P6-5 后端/契约（两个只读详情 API + OpenAPI + 定向测试）；T5 P6-5 Web（两隐藏路由/详情/入口互链/计数 36-14-20-5 + E2E）；T6 独立验证（P6-4/P6-5 定向 API/E2E、1440/1280、404/空/错/加载、admin/operator、零写入；子批冒烟，不跑全量）；T7 独立评审；T8 P6 组级 L3/验收/收口。顺序 T3 依赖 T2，T4 依赖 T3，T5 依赖 T4，T6 依赖 T5，T7 依赖 T6，T8 依赖 T7。
- **组级 L3（P6G-1…P6G-10）**：P6 子批只做冒烟+定向验证，禁止子批跑完整 test/E2E；所有 P6 子批完成后，在包含 P6-1～P6-5 累计代码的 P6 合并候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库）；**closeout 文档必须在候选 SHA 内，L3 通过后不得再追加提交（含 docs）**；失败冻结/分类/隔离，repeat5 不覆盖首次失败，产品/测试修复落新 SHA 后重做完整组级 L3；同 SHA 不反复全量；组级 L3 通过 ≠ FL 关闭 ≠ 可合并，合并仍需用户明确批准。
- **验收**：P6-4 P64-A1…A14（`P3_0E_SPEC` §17.8）、P6-5 P65-A1…A14（`STOCK_MODULE_REDESIGN_PROPOSAL` §18.6）；重点：36/14/20/5、P6-4 状态语义/读数刷新/唯一主操作、P6-5 两隐藏路由/入口互链/待发与件重桶/404/空错加载、读操作零写入、无迁移/写链/权限扩展。
- **边界/不做**：P6-4 不做列表/日程/导出/盲盘/发现行/只看差异/跨层一张单；P6-5 不做仓库容量/库位/移库/调拨/商品趋势/批次成本/标签打印；两页都不新增侧栏/权限点/审计动作/迁移/写链；不引入新 UI 库/字体；不合并/不 push（合并由用户批准）。PDA/微信/B9/P9 不动。
- **T1 只改 docs**：不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`、不应用数据库、不合并/不 push；T2/T4 从 T1 requirements 门禁通过后启动。
- **T2 后端/契约（`f705199d`）**：P6-4 只读 `GET /cycle-counts/:id/lines/by-key`（聚合 2 键 `ownerCode+productCode`、桶 5 键 `ownerCode+productCode+batchId+grade+pieceWeightGrams`；404/422/层不匹配；保存/幂等/409 原样；revision 刷新）；P6-5 只读 `GET /web/stock/warehouses/:code`、`GET /web/stock/products/:code`（同一只读快照、服务端分页/排序/当前页合计/分层合计、库龄五档+不可归龄、最近 ≤6、仅实桶件重桶 ≤200 `bucketTruncated`、待发只计 open+partially_shipped ≤200 `pendingTruncated`、404 中文）；复用现有读模型，`readSnapshot` 只读事务，`requireChannel web`；OpenAPI/ENDPOINTS 3 条新 operation。定向 by-key 3/3、stock-details 4/4、回归 17/17；typecheck/build/preflight 0。
- **T3 P6-4 Web（`159df982`）**：详情 4 KPI、三态信息条、紧凑概览、明细未盘/已盘/有差异（零账面附加标签、零账面实盘>0=盘盈）、聚合 9 列/桶 11 列且 1280 状态操作可见、唯一 primary 回写、作废进更多、读数按完整行身份刷新、409 保留输入、终态只读；同步 `cycle-count.spec.ts` 详情断言。定向 E2E 5/5（detail 3 + 旧 2）；1440/1280 截图。
- **T4 P6-5 Web（`e28891e6`）**：两条隐藏路由、仓库详情（4 KPI 全仓汇总/7 列/当前页合计/库龄五档/最近 ≤6/导出/刷新/admin 调整）、商品详情（4 KPI/仓库分布/仅实桶件重桶/待发明细/最近 ≤6 流水/admin 调整）、入口互链与 returnTo；同步 `impact-map` 与 `stock-three-pages`/`p5-2` 计数断言 34/12→36/14。定向 E2E 5/5。
- **T5 独立验证（L2 pass，`159df982`）**：preflight/build 0；定向 API 27/27；定向 E2E 28/28（`retries=0`）；admin/operator 探针 1/1；36/14/20/5；无迁移、无写链/锁/权限扩展。台账 `.local/p6-4-5-t5-verification.md`，证据 `.local/evidence/p6-4-5-t5/`。
- **T6 后端/契约评审（pass，reviewed `f705199d`）**：by-key 行身份/revision/幂等/409、两详情字段与 §18.5 一致、404/分页/截断/读模型复用/无迁移/无写链；OpenAPI 内存生成比对完全同步；typecheck + 定向 API 28/28。findings 4 条 low（F1 规格 `pageSubtotal` 未回写——已在本批 §18.5.2 回写；F2 详情无 total 的 UI 近似；F3 `pendingOutbound` 同行多行 id 重复风险；F4 OpenAPI required 标记限制）。
- **T7/T10 Web 评审（pass）**：P6-4 Web 评审 pass；T9 修复返回来源（F1）后 T10 复审 **pass**（reviewed `f0b58f7e`）；preflight exit 0（文案/token/裸 title 0）；T10 独立复跑 `stock-details.spec.ts` **8/8**；剩余仅 low（P6-4 商品两行/190、导出仍当前页 CSV、库龄档名、查询行双击、未使用导出文案键、既有「未识别」）。
- **T9 修复轮（`f0b58f7e`）**：`stock-return.ts` 多来源白名单 + `stock-detail-back.tsx`（保留 query/hash，无 state/非法来源才回 `/stock/query`）；导出改「导出当前页」+库龄列；仓库分页改 `/web/lists/stock` 服务端 total（>40 行回归）；库龄「— + Tooltip 原因」；标题 16px 图标；商品流水仅显式 `warehouse` 带 `warehouseCode`。E2E 8/8；typecheck/build/preflight 0。
- **T8 组级候选与收口（`f0b58f7e` + docs `0d689095` + 测试修复 `73f5946a`）**：closeout 文档全部入候选（`P6_4_5_ACCEPTANCE.md`、`PAGE_INVENTORY`、`DECISION_LOG`、本文件、`PRODUCT_MASTER`、`P5_HANDOVER_REGISTER`、`E2E_FLAKE_LEDGER`、`STOCK_MODULE_REDESIGN_PROPOSAL` §18.5.2/§18.8、`.local/p6-4-5-test-ledger.md`）；从 `master@e1fa431c` 建候选分支 `--no-ff` 合并 `codex/p6-4-5-stock-details`，候选 SHA 含 P6-1～P6-5 累计代码 + closeout 文档。**L3 R1 @ `d8c9890d` 未通过**：单测 **1018/1018**（exit 0）、E2E 主 **486/488**（2 failed，flaky 0，exit 1）、目录 **20/20**；两条失败均为测试侧（详情页头单号两份 strict mode 命中 2 元素，隔离 3/3 失败；仓库条内联 5 项上限致 `合成仓库` 落入「更多仓库」，隔离 3/3 通过），产品零改动；已冻结 `.local/evidence/p6-l3/`、未同 SHA 重跑、未用 retries。修复 \`73f5946a\`（仅 `tests/e2e/`，preflight 0、两 spec 13/13）后按 P6G-5 重建候选 `codex/p6-4-5-candidate-r2`，在其上重做**完整**组级 L3。**R2 结果按 P6G-3 只落 `.local/p6-4-5-test-ledger.md` §3 与 `.local/evidence/p6-l3-r2/`（不进 Git），通过后候选冻结、不再追加提交（含 docs）。未合并、未 push；合并/预览需用户批准。**

## P7-1 工作台 + P7-2 数据看板（合并发布单元）（2026-12-09 **实现完成、T7 修复后候选 R2 冻结、组级 L3 第 2 次（本批最后一次）**；分支 `codex/p7-overview-pages`，worktree `.local/p7-work`，基线 **master `ab5fa4b3`**（P6-4/P6-5 已合并；预览按队长口径为 P6），迁移 **无**）

- 口径：可执行判据 [OVERVIEW_PAGES_REDESIGN.md](OVERVIEW_PAGES_REDESIGN.md) **§9**（W1–W11 / D1–D14 / P71-A、P72-A、P7X-A）；字段级规格 [WORKBENCH_SPEC.md](WORKBENCH_SPEC.md)「P7 总览两页最终态」；IA/跨页 [WEB_UX_SPEC.md](WEB_UX_SPEC.md) §14.11/§14.12；页面清单 [PAGE_INVENTORY.md](PAGE_INVENTORY.md) 行 01/02；决策 `DECISION_LOG` P7G-*/P71-*/P72-*；组级规则 [OVERVIEW_UI_OPTIMIZATION_PLAN.md](OVERVIEW_UI_OPTIMIZATION_PLAN.md) §8；施工卡 [OVERVIEW_PAGES_TEAM_ALIGNMENT.md](OVERVIEW_PAGES_TEAM_ALIGNMENT.md) §6。
- **合并发布单元**：P7-1 工作台与 P7-2 数据看板累计代码不按页各自合并 master；**保持 36 path / 14 hideInMenu / 20 侧栏 / 5 报表分析**（业务页 34 = 20 侧栏 + 2 页头 + 12 隐藏；报表 5 = `details`/`monthly`/`turnover`/`aging`/`statements`）。`apps/web/config/routes.ts`、`apps/web/src/components/sidebar-menu/index.tsx` 相对 `ab5fa4b3` 零 diff。
- **Web-only**：不新增/不改 API 与契约字段、不新增迁移、不新增路由（含隐藏）/侧栏/权限点/审计动作；工作台仍只发 `GET /api/v1/web/dashboard`（30 秒缓存），看板仍只发 `GET /api/v1/web/analysis`（一次只读快照）；**若实现中发现必须新增 API，停下报告，不得自行扩范围**。无迁移（下一号 058 不动）。
- **P7-1 范围（`/`）**：「今天先处理」摘要条（已扫码超时→待确认入库→待发货→盘点，纯导航）；4 KPI（仅今日收发带 14 天迷你线，待确认/盘点无环比说明）；待我处理 2×2 每组 ≤3 条 + 「查看全部 N」、组标题各带筛选、去掉整卡「查看出库」、空组给动作；14 天趋势 Y 轴 4–5 档吨刻度 + X 轴 1440 7–8/1280 5–6 + 悬停包/吨/净额 + 汇总行 + 每日明细折叠；最近操作 5 + 查看全部、车号 6 + 查看全部（弹层只列响应内 ≤10 并注明上限）、快捷入口 4；专用空态、六区块骨架与区块级重试、数据行一行 + `ⓘ` 技术口径；零「供应商」；1440 页高 ≤2,000px、1280 无横滚。
- **P7-2 范围（`/dashboard`）**：筛选 1440 单行/1280 两行 + 文案「统计方式/按入账日期/按重述后」；本期 4 KPI + 一句结论（由 `comparison.current/previous` 与 `aging` 前端派生，不新增接口；不可验证不造句）；每块一行元数据；两列重排（趋势 2/3 + 对比 1/3 → Top 全宽 → 库龄 + 周转 → 作业节奏 → 单据时效）；Top 前 5（1440 三列/1280 两列，保留 10 条数据与查看全部）；库龄/周转不可验证 120px 紧凑说明 + 报表入口；默认「按星期负载」7 柱（不可核验日不计入并注明）+ 折叠 183 日热力（0/未知/正值档与下钻保留）；单据时效紧凑；页头刷新只刷当前查询；1440 页高 ≤2,400px（目标 2,200）、1280 无横滚。
- **不变量**：工作台不改库存/单据/审计写链与聚合口径；看板只读、不改统计口径/Top 排序/库龄/周转/待发可发算法；快照 `asOf`/`watermark` 与 30 秒缓存不变；两页均 admin/operator 同权只读；不引入新 UI/图表库/字体。
- **任务**：T1 规格/设计/台账（本行，requirements verdict=pass）；T2 P7-1 工作台实现；T3 P7-1 独立验证（1440/1280、定向 E2E、单请求、空/错/加载、双角色）；T4 P7-1 独立评审；T5 P7-2 数据看板实现；T6 P7-2 独立验证；T7 P7-2 独立评审；T8 P7 组级 L3/验收/收口。顺序 T3 依赖 T2，T4 依赖 T3，T5 依赖 T4，T6 依赖 T5，T7 依赖 T6，T8 依赖 T7；**工作台先做完并评审通过再动看板**。
- **组级 L3（P7G-1…P7G-10）**：P7 子批只做冒烟 + 定向验证（`check:preflight` + `build` + 定向 API/单测 + `test:e2e:impact --base=origin/master` + 独立验证/评审），禁止子批跑完整 test/E2E；两页完成后在含 P7-1+P7-2 累计代码的候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库）；**closeout 文档必须在候选 SHA 内，L3 通过后不得再追加提交（含 docs）**；失败冻结/分类/隔离，repeat5 不覆盖首次失败，产品/测试修复落新 SHA 后重做完整组级 L3；同 SHA 不反复全量；组级 L3 通过 ≠ FL 关闭 ≠ 可合并，合并仍需用户明确批准。
- **验收**：P71-A1…A12、P72-A1…A14、P7X-A1…A6（`OVERVIEW_PAGES_REDESIGN` §9.7）；重点：36/14/20/5 零 diff、两页 1440/1280 无横滚与页高上限、迷你线只今日收发、待办 3 条 + 准确链接、趋势坐标、车号 6 + 查看全部、专用空态/骨架、本期 KPI 与结论不猜、一行元数据、Top 前 5/1280 两列、库龄周转紧凑、周负载 + 折叠热力、时效紧凑、刷新不改 URL。
- **边界/不做**：可配置/可拖拽卡片、报表中心、页内 tabs、首页写操作、给待确认/盘点补假历史、不可验证补 0/画空图、新增指标或接口、改库存/报表口径、新 UI/图表库/字体、P8/P9 与 PDA/小程序、合并/push。
- **T1 只改 docs**：不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`、不应用数据库、不合并/不 push；T2/T5 从 requirements 门禁通过后启动。
- **测试同步点**：`workbench.spec.ts`、`workbench-density.spec.ts`、`workbench-kpi-layout.spec.ts`、`workbench-routing.spec.ts`、`analysis-dashboard.spec.ts`、`sidebar-ia.spec.ts`、`hover-tooltip.spec.ts`；新增/改名 spec 先同步 `tests/e2e/impact-map.json`（现有 `features/workbench|analysis` 映射已覆盖）。
- **2026-12-09 收口（T6/T7/T8）**：P7-1 `398253bb` + P7-2 `667d27b7`（父链 `8e50c7e2`）；T4 L2（preflight/build exit 0、定向 E2E 35/35、定向 API 7/7、1440/1280 证据、计数 36/14/20/5）与 T5 Web/UX/IA 评审 pass（独立复跑 `analysis-dashboard.spec.ts` 6/6、metrics 2246/2396 无横滚）。累计 diff 仅 `features/workbench/**`、`features/analysis/**`、4 个 P7 E2E 与 docs；`routes.ts`/`sidebar-menu`/`packages/contracts`/`apps/api`（含 migrations）相对 `ab5fa4b3` 零 diff，迁移仍 057。T5 low 残留（周转紧凑卡等高拉伸、KPI 副行重复「上期」、stale 白名单）登记不扩修。**组级 L3 R1 @ `ab8b5e25` 未通过**：单测 1018/1018；E2E 主 498/499、目录 20/20，唯一失败 `workbench-density.spec.ts` 工作台 1440 `pageHeight=2012>2000`（全量 6 车号 chip 换行 +67px）。已冻结证据、repeat5 5/5（1945）、归类产品展示密度/测试夹具覆盖；**T7 修复 `a0b334b7`**（单行 chip + 固定 6 车号夹具，1440 1945/`chipRows=1`、四档 overflow=0、density 6/6）。T8 将 closeout docs 提交后由 `master@ab5fa4b3` 重建候选 `codex/p7-overview-pages-candidate` `--no-ff` 合并（含 P6 累计 + P7 + T7 + docs），在其上做第 2 次也是最后一次完整组级 L3；R2 数字与证据按 P7G-4 只落 `.local/p7-test-ledger.md` 与 `.local/evidence/p7-l3/`，通过后候选冻结、不追加提交。**未合并/未 push，合并与预览需用户明确批准。** 详见 [P7_ACCEPTANCE.md](P7_ACCEPTANCE.md)、`DECISION_LOG` P7C-1…P7C-8。

- **设计理念审计（2026-12-09 起）**：P7 已合并页面（工作台/看板）须在 P9 组级 L3 或 Web 全页面验收前补审；P7 合并不回滚，principle gap 转后续 UI 清理/下一组。见「设计理念审计（后续所有组）」、`TEAM_TEST_GOVERNANCE` §18。

## P8 入库/出库页面 v3（合并发布单元）（2026-12-09 **实现完成、子批 L2/评审/设计审计通过；L3 R1/R2/R3 未通过，T23 隔离修复 `e309be31` 后 R4 候选待用户批准的第 4 次完整 L3**；分支 `codex/p8-inbound-outbound`，worktree `.local/p8-work`，基线 **master `d01b3505`**（P7 release unit r2 已合并），迁移 **无**（057 不动））

- 口径：可执行判据 [INBOUND_OUTBOUND_LIST_REDESIGN.md](INBOUND_OUTBOUND_LIST_REDESIGN.md) **§14** + §4–§10；施工卡 [INBOUND_OUTBOUND_TEAM_ALIGNMENT.md](INBOUND_OUTBOUND_TEAM_ALIGNMENT.md) §6；清单 [INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN.md](INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN.md) §6；布局 [PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md)「入出库列表/表单/详情 P8 最终态」；交互 [WEB_UX_SPEC.md](WEB_UX_SPEC.md) §14.13；决策 `DECISION_LOG` P8L-*/P8F-*/P8D-*/P8A-*/P8G-*；页面清单 `PAGE_INVENTORY` 行 16–22。
- **合并发布单元**：P8-L 列表与预览 → P8-F 表单与基础资料 → P8-D 详情与确认，三卡同分支串行，累计代码不按卡各自合并 master；**保持 36 path / 14 hideInMenu / 20 侧栏 / 5 报表**（`apps/web/config/routes.ts`、`apps/web/src/components/sidebar-menu/index.tsx` 相对 `d01b3505` 零 diff）；**无迁移**（下一号 058 不动）、无新表/新写链。
- **P8-L 范围**：`/inbound`、`/outbound` 列表/表格/列设置/左右冻结/序号（48px、勾选→序号→单号左固定）/完整年份日期/日期快捷/状态 tabs+count/全量 summary/批量栏替换结果条（52px、零位移）/双击与 Space 预览/Enter 详情/滚动恢复/未识别入口；API 列表 `summary`/`statusCounts` + 只读 `POST /web/lifecycle/batch-preview`；P5-0 遗留 100px 表头裁字一并修。
- **P8-F 范围**：入库登记、新建/编辑出库；1440 三列/1280 两列、分组、行号、吸底合计+唯一主操作、草稿/提交锁/未保存保护/行内校验；下拉搜索/分页/空/错/停用/底部新建、商品 owner 过滤、切货主/商品/计量模式确认、批次新建、件重弹窗、640px 新建抽屉、联系档案、最多 50 行。
- **P8-D 范围**：入库详情唯一吸底“核对并确认入库”、去空卡/重复确认；出库详情唯一吸底“开始本次发货”→“确认本次发货”、“完成发货”仅待发=0、短关/数量更正/撤销进更多、840px 逐行发货确认、1280 单栏；两页分别 1440/1280 截图与验收。
- **API/契约**：`summary`/`statusCounts` 与 items 同一只读事务/快照；聚合失败 `null` + `summaryReason`、行照常、UI `—`；`statusCounts` 排除 status/quickStatus/statusMissing facet；`batch-preview` 1–50、逐单 `allowed/token/blockers`、只读；批量撤销仍逐单事务/幂等/部分成功；OpenAPI/ENDPOINTS 同步；`packages/contracts` 只做兼容性增量。
- **不变量**：列表/预览不确认、不发货；确认入账/发货仍是唯一库存写入点；不改库存写链、确认口径、审计、主数据字段、权限矩阵；admin/operator 权限不变（批量撤销 admin-only）；不引入新 UI 库/字体。
- **任务**：T1 规格/设计/台账（本行，requirements verdict=pass）；P8-L、P8-F、P8-D 各按「实现 → 独立验证 → 评审」三步串行；组末 T11 P8 组级 L3/验收/收口。依赖：下一卡实现依赖上一卡评审通过；T11 依赖三卡全部评审通过；不得跳卡并做。
- **组级 L3（P8G-1…P8G-10）**：子批只做 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审，**禁止**子批跑完整 test/E2E；`packages/contracts/` 在 impact-map 为 `all`，子批若因此展开全量，改用合同列出的定向 spec 集并写明命令/清单；三卡完成后由 `master@d01b3505` 建候选分支并 `--no-ff` 合并，候选含 **P6+P7+P8 累计代码 + closeout docs**，在其上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行/记录/判定；`retries=0`、`workers=1`、独立临时库）；closeout 文档入候选、**L3 通过后不得追加提交（含 docs）**；失败冻结/分类/隔离，修复落新 SHA 后重做完整 L3，repeat5 不覆盖首次失败；同 SHA 不反复全量；**L3 通过 ≠ FL 关闭 ≠ 可合并**，合并需用户明确批准。
- **设计理念审计（T10，2026-12-09）**：`.local/p8-visual-audit.md` 已按 12 张参考图逐图审计；B1（出库详情首屏层级）、B2（关键状态截图缺口）、H1（出库选中行深灰）、H2（出库结果条截断）未关闭或未获用户 residual 批准前，T9 不得进组级 L3；修复后重审受影响页并在 closeout docs 登记结论/指针。
- **验收**：P8-L 列表/预览/API（细列、列序、日期、tabs 计数、summary、批量栏、预览无写、滚动恢复、未识别、1280）；P8-F 表单（双宽、分组/行号/吸底、草稿/锁/错误、owner 过滤、切换确认、批次/件重/抽屉/联系档案/50 行）；P8-D 详情（唯一吸主操作、危险动作分层、840px 确认、409/同键、1280 单栏）；P8-X 计数 36/14/20/5、无路由/侧栏/权限/迁移/写链变化。详见 `INBOUND_OUTBOUND_LIST_REDESIGN` §10/§14 与 `WEB_UX_SPEC` §11 验收 31–35。
- **测试同步点**：`inbound-list-b`、`outbound-list-b`、`web-lists`、`web-list-preferences`、`web-list-states`、`web-exports`、`list-row-number`、`list-column-fixing`、`list-ux-a-*`、`b6b-*`、`inbound-detail-c`、`inbound-object-page`、`inbound-reading-order`、`outbound-detail-c`、`outbound-detail-states`、`outbound-object`、`shipment-*`、`outbound-editor-*`、`inbound-vehicle`、`document-list-filters`、`sidebar-ia`；新增/改名 spec 先同步 `tests/e2e/impact-map.json`。
- **边界/不做**：新增页面路由（含隐藏）/侧栏/权限点/表/迁移；批量确认/批量发货；把确认搬进列表/预览；合并列 key/提高 schemaVersion；无限滚动、行内编辑、暗色模式、AI 建议；改库存/单据/审计写链、确认口径、主数据字段；新 UI 库/字体；P9/PDA/小程序；合并/push。
- **T1 只改 docs**：不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`、不应用数据库、不合并/不 push；实现从 requirements 门禁通过后启动。
- **2026-12-09 收口（T9）**：P8-L `eac4ad6c` + P8-F `ec43040b` + P8-D `eb011ac1`，加 `01454156`/`f3f340d8`/`33f1000b`/`0e297c79`/`e9a366a9`/`093d941c`/`099e945f`；最终子批 HEAD **`099e945f`**。累计 diff 覆盖入出库列表/表单/详情、`features/web-lists`、`packages/contracts`、P8 E2E 与 docs；**36 path / 14 hideInMenu / 20 侧栏 / 5 报表**、迁移 **057**、`routes.ts`/`sidebar-menu`/auth 相对 `d01b3505` 零 diff、无库存写链/确认口径变化。T18 独立验证 L2 pass（preflight/build exit 0、P8 API **5/5**、合同 E2E **8/8**、定向 44 spec **161/161** `retries=0`、1440/1280 截图）；T20/T22 复核 pass（T19 `093d941c`、T21 `099e945f` 关闭全部 findings）；T10/T14 设计理念审计 **PASS**（12 张参考图逐图 aligned/acceptable deviation，B1/B2/H1–H5 关闭，无 blocker/high/principle gap，残留见 `P8_ACCEPTANCE` §4）。T9 closeout docs 入 P8 分支后由 `master@d01b3505` 重建候选 `codex/p8-inbound-outbound-candidate` `24ed91e4` `--no-ff` 合并（含 **P6+P7+P8** 累计 + docs），完成第 1 次完整组级 L3：单测通过；E2E 主套件 17 条失败、目录 20/20 → **未通过**。逐条隔离为 15 条测试漂移（P8 规格变更旧 spec 未同步）+ FL-05/FL-09 既有 flaky，无新增产品缺陷；测试对齐 `358f772d`（仅 `tests/e2e/`，未删断言/未放宽/未加 retries），重建候选 R2 做本批最后一次完整 L3（P8G-4；数字/证据只落 `.local/p8-test-ledger.md` 与 `.local/evidence/p8-l3/`）；通过后候选冻结、不追加提交（含 docs）。**未合并/未 push，合并与预览需用户明确批准；L3 通过 ≠ FL 关闭 ≠ 可合并。** 详见 [P8_ACCEPTANCE.md](P8_ACCEPTANCE.md)、`DECISION_LOG` P8C-1…P8C-7、`E2E_FLAKE_LEDGER` P8 段。

## 设计理念审计（后续所有组，2026-12-09 生效）

- **规则**：每个 P 组/发布单元在组级 L3 前，对照对应参考图与实现页做设计理念审计；参考图是参考不是像素标准；按 `aligned` / `acceptable deviation` / `principle gap` 三类判定；只有 `principle gap` 阻断组级 L3/合并，`acceptable deviation` 必须写理由与影响。审计由非实现者执行，报告 `.local/<组>-visual-audit.md`、证据 `.local/evidence/<组>-visual/`（1440/1280 + 关键态，不进 Git）。详见 `AGENTS.md`「设计理念审计（组级门禁）」、`TEAM_TEST_GOVERNANCE` §18、`DECISION_LOG` DA-1…DA-10。
- **P8（本组）**：T10 首审 + T14 复审计 **PASS**（`.local/p8-visual-audit.md`）；B1/B2/H1–H5 全部关闭，12 张参考图逐图 aligned/acceptable deviation，无 blocker/high/principle gap；acceptable deviation 与 residual 见 `P8_ACCEPTANCE` §4。P8 closeout docs 已带审计结论与指针并进入组级候选。**审计通过 ≠ L3 通过 ≠ 可合并。**
- **P9（报表分析 REPORTS-v1）**：6 张报表 + 对账单入口完成后、组级 L3 前，必须对 6 页做设计理念审计；重点：报表壳/筛选/报表 KPI/图表/对账/空错加载/1440-1280；不得用“功能断言通过”代替视觉审计。
- **P10 及后续**：每个 P 组/发布单元同样在组末 L3 前执行；纯文档/测试/无 UI 批可记 N/A；UI 清理批也按受影响页审计。
- **P7（已合并，补审已完成）**：P7-1 工作台 + P7-2 数据看板已在 master `d01b3505` 合并；2026-12-10 由 P9 T1（非实现者）完成设计理念补审（报告 `.local/p9-visual-audit.md`）：两页 **aligned**，**无 principle gap**；2 条 acceptable deviation（工作台全未知趋势仍画坐标轴+原因、看板周转不可验证紧凑卡被 1:1 网格拉伸）记后续 UI 清理，**不回滚 P7 合并**，不阻断 P9。P9 六页审计仍在组级 L3 前单独执行。
- **禁止**：为“像参考图”引入新 UI 库/字体、随意改设计系统、像素级返工；用测试断言替代视觉证据；用设计稿冒充实现。

## P9 报表分析 REPORTS-v1（2026-12-10 **实现完成、T6/T7/T8 与 T13–T18 通过；T22 第 3 次组级 L3（用户批准 A）收口中**；基线 `master 60a55bc2`，P8 已完成；工作区 `.local/p9-work` / 分支 `codex/p9-reports`，最终子批 HEAD `5c20918c`；候选分支 `codex/p9-candidate`）

- 口径：页面/API 规格 [REPORTS_PAGE_SPEC.md](REPORTS_PAGE_SPEC.md) §0、优化清单 [REPORTS_UI_OPTIMIZATION_PLAN.md](REPORTS_UI_OPTIMIZATION_PLAN.md) §11、决策 `DECISION_LOG` P9R-1…P9R-14；设计参考（只读，不进 Git）`.local/evidence/reports-redesign/` 6 页 1440/1280 效果稿；验收 [P9_ACCEPTANCE.md](P9_ACCEPTANCE.md)。
- **实测计数（2026-12-10 T9 复核，非推算）**：基线 `routes.ts` **36 path / 14 hideInMenu**、侧栏 **2/2/6/5/3/2=20**、报表分析 **5**。P9 候选实测 **38 path / 14 hideInMenu / 侧栏 2/2/6/7/3/2=22 / 报表分析 7**：`/reports/stock-summary` 新增、`/reports/monthly` 改隐藏重定向（保留 search/hash）、`/reports/stock-ledger` 新增并退役隐藏 `/stock/journal` 页面路由、`/reports/count-variance` 新增；明细/库龄/周转保留；`/statements` + `/statements/:id` 独立保留（第 7 项，不改路径/入口/详情/权限）。侧栏报表组顺序：明细、收发存、流水、库龄、周转、盘点差异、对账单。**迁移**：`apps/api/migrations` 114 个文件，与 master 零 diff（最新 057，无新增）。
- **六页**：明细 4 KPI/原单号可点；收发存 5 KPI + 趋势 + 期初/入库/出库/调整/其他/期末/差额 + `groupBy=product|warehouse|owner`；流水 4 KPI + 时间/类型/来源/仓库/层/商品/变动/变动后 + 行抽屉，复用 `/web/stock/journal` 读模型；库龄 4 KPI + 五档堆叠 + 不可归龄独立段；周转 4 KPI + ≥2 完整月才画趋势 + 单月紧凑态；盘点差异默认只看差异 + 差异包/吨 + 有差异行 + 准确率（`1 − 有差异行/盘点总行`）+ 未确认盘点，行跳对应盘点详情，本页零写操作。
- **API/数据**：`GET /api/v1/web/reports/:kind` kinds `report-details`/`report-stock-summary`/`report-aging`/`report-turnover`/`report-count-variance`（移除 `report-monthly`）；统一信封在现有字段上增量 `meta/summary/chart/items/totals/facets/page/pageSize/viewToken/related`，同快照同 asOf，导出复用 `viewToken`；流水扩展 `/web/stock/journal`（筛选/分页/asOf/报表信封，导出 kind `stock-journal`）。**无迁移，不改库存键/桶键/`stock_journal`/`StockBalance`/对账写链；不新增权限点，admin/operator 同权只读；`/statements` 不动。**
- **P7 补审**：T1 已对照 P7 参考图/实现截图完成工作台+看板补审，**aligned + 2 条 acceptable deviation，无 principle gap**；不回滚 P7，偏差转后续 UI 清理。P9 六页设计审计 T8 首审、T14/T18 复评 **PASS**：六页 aligned、principle gap 0、无 blocker/high/medium；N-05（图表页首屏 <4 行 + §0.2/§0.5 文字待收口）与 N-06（count-variance 1280 固定列过宽）为 low acceptable deviation，不阻断，见 `P9_ACCEPTANCE` §5。
- **组级 L3/候选冻结**：P9 是合并发布单元（P9-1/2/3 串行）。T2–T5 子批只做冒烟+定向验证，**禁止完整 test/E2E**；T6/T7/T8 通过后由 T9 从 `master 60a55bc2` 建候选 `codex/p9-candidate`，`--no-ff` 合并 `codex/p9-reports@5c20918c`（合并提交 `acaf7d96`）并加入 closeout docs。组级 L3 轮次：**R1 `5fafba67` 未通过**（impact-map 缺 2 spec，测试侧；T19 `7d3eaa06` 修复）；**R2 `7d3eaa06` 未通过**（单测 1034/1034 通过；E2E 主 546/558、目录 19/20；7 条确定性测试 drift + FL-09/11/13 同族/共享状态/catalog teardown，无新增产品缺陷；T21 `95d3c80e` 修 7 条 drift + variance 隔离）；**用户批准 A 执行第 3 次完整 L3（预算例外，P9R-14）**，在含 T21 的新候选 SHA 上跑一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）。**L3 执行数字/失败冻结/证据只落 `.local/p9-test-ledger.md` 与 `.local/evidence/p9-l3-r3/`（不进 Git）；L3 后不得追加任何提交（含 docs）**；R3 若仅剩 FL-09/11/13 与 catalog teardown 既有例外，按用户 A 记原始数字、不写全绿、不关 FL，候选可冻结交付；新增产品/确定性缺陷则停止；不再自动第 4 次；**L3 通过 ≠ FL 关闭 ≠ 可合并**，候选未合并/未 push，合并与预览需用户明确批准。详见 `AGENTS.md`「P9 组级 L3 与合并候选冻结」、`TEAM_TEST_GOVERNANCE` §19、`DECISION_LOG` P9R-8/P9R-12/P9R-14。
- **验收**：P9-A1…A20 见 `REPORTS_PAGE_SPEC` §0.10；收口记录 [P9_ACCEPTANCE.md](P9_ACCEPTANCE.md)（范围、计数、无迁移、子批验证、P7/六页审计、N-05/N-06 residual、三结论）。
- **任务**：T1 规格/设计+补审（pass）；T2 后端/契约/OpenAPI（`40ea6a14`，pass）；T3 P9-1 明细+收发存（`df21b237`，pass）；T4 P9-2 流水+库龄（`d3d7abdb`，pass）；T5 P9-3 周转+盘点差异（`f72282fd`，pass）；T10 删除 monthly 过渡（`b4497df8`，pass）；T11/T12 F1 依据链接修复与复核（`9fbc4af6`，pass）；T13/T14 F-01…F-08 修复与复评（`8531c3d2`，pass）；T15/T16 F1–F4 修复与复评（`530e0d2b`，pass）；T17/T18 N-01…N-04 修复与复评（`5c20918c`，**pass**）；T9/T20/T22 候选+组级 L3+收口（R1/R2 未通过；T19/T21 修复；R3 用户批准 A，不 push）。
- **边界/不做**：报表中心/收藏页/批次页/页内 tabs；库存余额另造报表页；库存估值/ABC/效期/作业效率/计费；新 UI/图表库/字体；P10/后续；主工作区；合并/push。**T9 只改 docs 与 `.local`（候选内 docs），不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`，不应用数据库，不合并/不 push；候选冻结后不再追加提交（含 docs）。**

## P10 LIST-DEFAULT-VIEW（2026-12-11 **实现/评审/独立验证完成，候选与组级 L3 收口；未合并/未 push**；基线 `master 6ade9c3b`；工作区 `.local/p10-work` / 分支 `codex/p10-list-default-view`；子批 HEAD `a7167078`）

- **口径**：[LIST_DEFAULT_VIEW_SPEC.md](LIST_DEFAULT_VIEW_SPEC.md)（页面/交互/存储/失效/验收）、[FILTER_DEFAULT_REQUIREMENT.md](FILTER_DEFAULT_REQUIREMENT.md)（需求核查）、`WEB_UX_SPEC` §12/§14.15、`PAGE_REDESIGN_SPEC`「列表默认视图（P10）」、`DECISION_LOG` P10-1…P10-15。
- **需求一句话**：用户可把**某个已保存视图**设为默认；进入页面且 URL 无显式业务筛选时自动应用，顶部常显“默认视图：xxx × / 查看全部”。**每用户/每页最多一个显式默认**；不是逐字段默认、不是静默记住上次、不是组织级默认（Q2 继续生效）。
- **基线事实（2026-12-10 只读核对）**：`master 6ade9c3b` 已含 P9 合并（`acaf7d96`）；`routes.ts` **38 path / 14 hideInMenu**、侧栏 **2/2/6/7/3/2=22**、报表分析 **7**；`apps/api/migrations` **114** 个文件、最新 **057**；预览按队长口径 P9。P9 段中的“未合并/收口中”为当时状态，不再作为当前事实。
- **覆盖页面（10 页/10 kind）**：`/inbound`(`inbound`)、`/outbound`(`outbound`)、`/audit`(`audit`)、`/stock/query`(`stock`)、`/reports/details`(`report-details`)、`/reports/stock-summary`(`report-stock-summary`)、`/reports/stock-ledger`(`stock-journal`)、`/reports/aging`(`report-aging`)、`/reports/turnover`(`report-turnover`)、`/reports/count-variance`(`report-count-variance`)。`/stock`、`/stock/as-of`、`/statements`、`/stocktakes`、`/cycle-counts`、`/exceptions` 等当前不渲染保存视图入口，**不新增入口、不做默认视图**。
- **优先级与首次查询**：`URL 显式业务筛选 > 默认视图 > 内置全部`；进入时只看原始 URL，除 `page/pageSize/sortBy/direction` 外任一非空参数即 URL 优先；默认视图在**首个查询 key** 上生效（禁止先请求全部再二次请求/`useEffect` 校正），列首屏生效；默认应用**不改写 URL**，判定只做一次。
- **交互**：双外壳（`DocumentViewMenu` / `ListViewToolbar`）菜单同步——内置项改名「全部」、默认项 `★`+「默认」、新增「重命名…」「设为默认视图/取消默认视图」；设新默认替换旧默认、重命名/删除/同名覆盖同步维护、删除默认回落全部；顶部条在筛选后/结果前（报表壳在筛选后/KPI 前），`×`/「查看全部」清筛选但保留列设置与页大小。
- **失效**：默认视图引用的仓库/货主停用或不存在 → 忽略该条件、保留其余条件并给具体中文提示；视图名不存在/`default` key 非法/参数键不被该页接受 → 回落全部并提示；悬空名与非法 key 自愈清理；**任何情况不自动改写用户视图或默认内容**。
- **存储**：`b6b-list-default-view:${encodeURIComponent(identity)}:${kind}:v${WEB_LIST_VIEW_SCHEMA_VERSION}`，值 `{ "name": "视图名" }`；**不改现有 `b6b-list-views:...` key/结构/schemaVersion（仍 1）**，不把 `isDefault` 并入每个视图；匿名不读写；清 `localStorage` 不崩；不跨设备、不做服务端 `defaultViewId`。
- **不变量/不做**：**Web-only；无 API/契约/迁移/权限/写链变化**（迁移 114/最新 057）；不改库存/单据/审计写链；**不新增路由（含隐藏）/侧栏/权限点**，保持 **38/14/22/7**；不改列偏好 key 与服务端 `list-preferences`；不改 URL 结构；不引入新 UI 库/字体。不做逐字段默认、静默记忆、组织级/共享/跨设备默认、相对期间视图、P11/P12、PDA/小程序、主工作区、合并/push。
- **验收**：P10-A1…A26 见 `LIST_DEFAULT_VIEW_SPEC` §8（设默认/每页唯一/URL 优先/非筛选键/首次查询无闪动/顶部条清除/退出默认态/菜单/取消/重命名/删除/同名覆盖/停用仓库货主/无法识别/用户与页面隔离/清存储/存储不可写/双宽/10 页矩阵/已知限制/无迁移/计数/测试同步/组级门禁）。
- **建议子批**（队长在合同中确认）：P10-1 公共能力（`use-list-views` 扩展 default/rename/失效解析、`use-list-state` 入口参数、顶部条、双外壳菜单、文案表）→ P10-2 逐页接入（10 页 + 报表壳插槽）→ P10-3 测试与设计审计（`list-default-view` spec、impact-map、`.local/p10-visual-audit.md`）→ P10-4 组级收口（候选分支、完整组级 L3、验收/台账/回写）。
- **组级 L3/候选冻结**：子批只做冒烟+定向验证，**禁止完整 test/E2E**；全部子批+评审+设计审计通过后，由基线（默认 `master@6ade9c3b`）建候选分支 `--no-ff` 合并 `codex/p10-list-default-view`，候选含 **P6+P7+P8+P9+P10 累计代码 + 全部 closeout docs**；在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清 4313/5176/4312/5175 与 `maozhi_test_*`）；closeout docs 入候选、**L3 通过后不得追加提交（含 docs）**；失败冻结/分类/隔离、repeat5 不覆盖首次失败、修复落新 SHA 后重做完整 L3；同 SHA 一次、每批默认最多 2 次、第 3 次须队长/用户批准；数字/证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/`；**L3 通过 ≠ FL 关闭 ≠ 可合并**，不私自 push/合并。详见 `AGENTS.md`「P10 组级 L3 与合并候选冻结」、`TEAM_TEST_GOVERNANCE` §20、`DECISION_LOG` P10-14。
- **执行状态（2026-12-11 T5）**：P10-1 公共能力 `cbb23e4b`、L2-01 列稳定性修复 `5c32f6db`、T4 评审修复 `a76706a6`/`fed6039f`（docs `a7167078`）完成，最终子批 HEAD **`a7167078`**；列稳定性首轮独立 L2 未通过（T3），修复后 T7 复验 **pass**；T4 设计审计 **pass**（10 页 aligned、principle gap 0），T4 评审 needs_revision（F-01/F-02 medium + F-03/F-04 low）修复后 T9 复评 **pass**（T9-01…T9-04 为 low residual，见 `P10_ACCEPTANCE` §6）。候选 `codex/p10-candidate` = `master 6ade9c3b` + `--no-ff` 合并 `a7167078` + closeout docs；实测 **38/14/22/7**、迁移 **114/057**、无 API/契约/迁移/权限/写链 diff。组级 L3 在候选 SHA 上执行一次；数字/证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/p10-l3/`；**候选冻结、L3 后不追加提交（含 docs）、不合并/不 push**；验收记录 [P10_ACCEPTANCE.md](P10_ACCEPTANCE.md)。**R1（`a26de3dd`）未通过**：单测 1034/1034；E2E 主 570 passed/3 failed（1 条 P10 spec 共享状态测试漂移 + 2 条既有 FL-09 54/52 ms）、目录 20/20；T10 `15b0a339` 修复测试隔离（仅 tests/e2e，repeat 30/30、受影响 9/9、preflight 0，FL-22 关闭）。R2 候选 = `a26de3dd` + `--no-ff` 合并 `15b0a339` + docs；在最终候选 SHA 上做第 2 次完整 L3；若仅剩 FL-09 既有例外，按既有例外记录并报用户决定；不再自动第 3 次。
- **T1（文档门禁）口径保留**：不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`，不应用数据库，不合并/不 push；T5 收口只改 docs 与 `.local`。

## P11 资料与配置（MASTER-CONFIG-v1）（2026-12-11 **实现/子批 L2/评审/设计审计完成；R1 未通过、T11 修复、R2 候选待第 2 次 L3**；工作区 `.local/p11-work` / 分支 `codex/p11-master-config` 最终 `a261d599`，候选 `codex/p11-candidate-r2`；基线 **`master 51fee3fa`**（P10 已合并；预览按队长口径 P10），迁移 **058**）

- **口径**：[MASTER_CONFIG_GROUP_REVIEW.md](MASTER_CONFIG_GROUP_REVIEW.md)（方向已确认）、[MASTER_CONFIG_TEAM_ALIGNMENT.md](MASTER_CONFIG_TEAM_ALIGNMENT.md) §6（P11 可执行口径）、[MASTER_DATA_SPEC.md](MASTER_DATA_SPEC.md) §15、[CATALOG_PAGE_SPEC.md](CATALOG_PAGE_SPEC.md) §18、[NUMBERING_SPEC.md](NUMBERING_SPEC.md) §7、[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §14.16、[PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md)「资料与配置 P11 最终态」、`DECISION_LOG` P11-1…P11-20、组级规则 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §21 与 `AGENTS.md`「P11 组级 L3 与合并候选冻结」。
- **一句话**：把「资料与配置」从「资料/工具/规则说明混在一起」拆成 **3 个落地入口**——基础资料（6 业务页签）、业务配置（业务字典/字段配置/只读编号规则）、条码目录（查询优先 + 管理目录）；**打印配置（B9）不在本批**，不新增 `/print-config`。
- **基线事实（2026-12-11 只读核对）**：`master 51fee3fa`（P10 已合并、P11/P10 文档已归集）；`apps/web/config/routes.ts` **38 path（含 `/*`）/ 14 `hideInMenu`**；`SIDEBAR_GROUPS` **侧栏 22（2/2/6/7/3/2）**、报表分析 **7**；`apps/api/migrations` **114** 个文件、最新 **057**。
- **P11-1 范围（分组 + 基础资料）**：`/master-data` 6 页签（商品/分类/仓库/客户/货主/车辆，`?tab=` 默认商品）；字段配置迁出（旧 `?tab=custom-fields` → `/configuration?tab=fields`）；去掉商品/批次页面级双层视图（行内「批次」720px 抽屉；旧 `view=batches&productId` 深链兼容）；页签启用计数（`GET /master/summary`，失败显示「—」不阻断）；页头跨资料搜索（`GET /master/search?q=`，名称/编码/联系人，跳页签带 `keyword`）；数据质量提示（缺分类/缺联系人/同名档案/重复编码=0，点击跳筛选）；每页签导出当前视图 CSV（≤20,000 行，超出 422）与导入（模板→预览→确认，admin，重复跳过、错误清单 CSV）；停用前引用摘要（`GET /master/:catalog/:code/references`，422 仍权威）；1280 列与右固定操作（`PAGE_REDESIGN_SPEC`）；`/configuration` 路由壳（3 页签：字段配置与编号规则**在 P11-1 内迁入并可用**、字典页签先给「P11-2 接入」空态）+ 旧 URL 重定向；**058 迁移**（`master_options` + `master_import_jobs.kind` 扩 6 类 / `rows.action` 增 `skip` / `skipped_rows`）。
- **P11-2 范围（业务配置）**：`/configuration?tab=dictionaries|fields|numbering`（默认字典）；**字段配置/编号规则页签已由 P11-1 迁入并可用，本卡不重做**；业务字典只做 4 类（计量单位/包装类型/包装颜色/扎带颜色），列 名称/排序/使用次数/状态/备注/操作；`GET/POST/PATCH /api/v1/master/options`（写 admin）、无删除、同类型名称唯一、被引用只能停用、使用次数=商品对应字段引用数；「新增字典项」抽屉；商品表单四字段改字典下拉 + 新建字典项抽屉；保存校验新值（422 `MASTER_OPTION_INVALID`）、历史未改值豁免；存量自由文本映射（admin；预览影响行数→映射/新建并映射/保留历史值；不自动合并；只改 `master_products` 四列 + 1 条汇总审计）。
- **P11-3 范围（条码目录）**：`/catalog` 首屏 货主选择 → 版本摘要 → 扫码/条码查询（`lookup`）→ 条码/规格搜索与规格分组；「管理目录」`?manage=1` 960px 面板收纳 上传/候选差异/发布/版本历史/设备交接/旧全局目录；入口 admin/operator 均可见、动作按现有权限（上传 operator+admin；发布/复制/放弃/重建 admin；交接只读）；**不新增路由/权限点**；不逐条改库存、不从目录移出推断出库、不写扫码事实；实时设备观测仍「不支持」。
- **打印配置（B9）明确排除**：不实现 `/print-config`、不新增路由/侧栏项/API/表/占位页、不并入业务配置/业务字典；`PRINT_SPEC` §10 保持设计锁定，B9 另批登记（届时 40 path / 侧栏 23）。
- **路由/页签/重定向/计数（预期，实施后实测复核）**：`+1` `/configuration`、`−0`（`/system/document-numbering` 保留为隐藏重定向路由，不删避免 404）→ **39 path / 15 `hideInMenu` / 侧栏 22 / 报表分析 7**；业务页 37 = 22 侧栏 + 2 页头 + 13 隐藏。旧预估「+2/−1」含 B9（+1）与删除编号独立页（−1），本批不采用。`tests/e2e/sidebar-ia.spec.ts` 须同步（22 项含 `/configuration`、不含 `/system/document-numbering`；路由 39/15 断言）。
- **迁移 058（唯一 P11 迁移；P12 顺延 059）**：`058_master_config.up/down.sql` = `master_options`（`type` CHECK 4 类、`name`、`display_order`、`active`、`memo`、时间戳、`UNIQUE(type,name)`）+ `master_import_jobs.kind` CHECK 6 类、`rows.action` 增 `skip`、`jobs.skipped_rows` 与计数 CHECK；`migrate.ts` 注册与 down 守卫（有字典行/新 kind 任务时拒绝）；旧库字典接口 409 `SCHEMA_NOT_MIGRATED`、商品表单降级自由文本并提示、保存不做字典校验；L2 必须做 up/down/再 up 演练并登记。
- **API/契约/权限/写链不变量**：新增读接口只读（summary/search/references/export）；新增写仅字典（admin）、存量映射（admin）、导入扩展（admin，复用 048 链）；**不新增角色/权限点**（主数据写/导入/字典/映射 admin；候选上传 operator+admin；发布/复制/放弃/重建 admin）；**不改库存/单据/审计/条码发布/编号发号写链**；不改 `master_products` 身份、库存键、批次身份；字典停用不改写商品值（商品存名称，非外键）；映射只改 `master_products` 四列；导入只建主数据、不建单据不写库存；契约在 `packages/contracts` 兼容增量并由 `npm run openapi` 同步。
- **任务（T1 本卡 → 实现/验证/评审 → 组末）**：T1 规格/设计/台账（本行，requirements pass）；T2 P11-1 实现；T3 P11-1 独立验证；T4 P11-1 评审；T5 P11-2 实现；T6 P11-2 独立验证；T7 P11-2 评审；T8 P11-3 实现；T9 P11-3 独立验证/评审；T10 P11 设计理念审计（非实现者）；T11 P11 组级 L3/验收/收口（候选分支、完整 L3、closeout docs、回写）。依赖：T2 先做；T3 依赖 T2、T4 依赖 T3；T5 依赖 T4（058 已在 T2 建）；T6 依赖 T5、T7 依赖 T6；T8 依赖 T7；T9 依赖 T8；T10/T11 依赖 T9。**不得跳卡并做；打印配置（B9）不建任务卡。**
- **组级 L3（P11-17）**：子批只做 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审，**禁止子批完整 test/E2E**；`apps/web/config/`、`pages/`、`components/` 在 impact-map 为 `all`，子批改用合同定向 spec 集（`master-*`、`product-batches`、`product-code-hidden`、`owner-filter`、`p5-3-owner-capability-catalog`、`custom-fields*`、`numbering`、`retry-numbering`、`catalog-*`、`sidebar-ia`、`hover-tooltip`）并写明命令；新增 spec 先入 `tests/e2e/impact-map.json`。组末在含 **P6…P11 累计代码 + 全部 closeout docs** 的候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；**closeout 文档入候选、L3 通过后不追加任何提交（含 docs）**；失败冻结/分类/隔离、repeat5 不覆盖首次失败、修复落新 SHA 后重做完整 L3；同 SHA 一次、每批默认最多 2 次、第 3 次须队长/用户批准；数字/证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/`；**L3 通过 ≠ FL 关闭 ≠ 可合并**，不私自 push/合并。
- **验收**：P11-1 A1–A12（6 页签/计数/搜索/质量/导入导出/引用摘要/批次抽屉/1280/重定向/计数 39-15-22-7）；P11-2 B1–B14（3 页签/字典 4 类 CRUD 无删除/停用引用/使用次数/新建项抽屉/商品校验/历史豁免/存量映射不自动合并/字段配置迁入/编号只读/旧库降级/重定向/权限）；P11-3 C1–C8（首屏顺序/扫码结果/管理目录权限/候选期扫码/版本交接不变/坏文件整版拒绝/零库存写入/双宽）；P11-X（无 B9、无新权限点、唯一迁移 058、`master_products` 身份不变、库存/单据/审计零变化、无主工作区改动、无合并/push）。详见 `DECISION_LOG` P11-1…P11-20 与各规格验收段。
- **边界/不做**：B9 打印配置实现；任意自定义枚举/多级字典/按货主隔离字典；批次独立页面；报表中心/收藏页；逐字段默认/静默记忆；库存估值/ABC/效期；P12 系统管理/账号身份/端侧登录；PDA/小程序；新 UI 库/字体；主工作区改动；合并/push。
- **执行状态（2026-12-11 T8/T12）**：P11-1/2 后端 `863bb8da`、Web `cdee09a4`、P11-3 条码 `95ef8348`、修复 `4647f177`、T11 测试 drift 修复 `a261d599`；T6 独立 L2 首轮未通过（F-01 high 车辆导出遮蔽、F-02/F-03 medium quality/cf 导出、F-04…F-06 low），T9 修复后 T10 复验 **pass**（主套件 14 spec **65/65**、API **10/10**、preflight/build/typecheck 0，无新增 blocker/high/medium）；T7 Web/UX 评审 **pass** + 设计审计 **aligned**（principle gap 0，2 acceptable deviation、4 low F-01…F-04，见 `P11_ACCEPTANCE` §5）。R1 候选 `ed308695` 完整 L3 **未通过**：单测 1043/1044（`migration-chain.test.ts` 写死 4 次 down，P11 新增 058 后未回退 054；确定性测试 drift），E2E 主 325/582、目录 21/22（候选 worktree `node_modules` junction 破坏 Umi MFSU，`render is not a function`；同 SHA 在真实 node_modules 下 `accounts` 2/2、`catalog-handoff` 1/1 通过 → 环境归因）。T11 `a261d599` 仅补 `migration-chain.test.ts` 的 058 down（隔离 2/2、受影响链 8/8）。R2 候选 `codex/p11-candidate-r2` = `master 51fee3fa` + `--no-ff` 合并 `a261d599`（`0b2e41ce`）+ closeout docs；实测 **39 path / 15 hideInMenu / 侧栏 22（2/2/6/7/3/2）/ 报表 7**、迁移 **116 个文件（58 组，最新 058）**、无 059、B9 零实现。R2 在 `.local/p11-work` **真实 node_modules**（无 junction、清旧 MFSU cache）执行**第 2 次也是最后一次**完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`）；先复制失败附件再隔离；**候选冻结、L3 后不追加提交（含 docs）、不合并/不 push**；数字/证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3-r2/`；`repeat5` 不覆盖首次失败；**L3 通过 ≠ FL 关闭 ≠ 可合并**；不再自动第 3 次。验收记录 [P11_ACCEPTANCE.md](P11_ACCEPTANCE.md)。
- **T1 只改 docs（历史）**：不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`、不应用数据库、不合并/不 push；实现从 requirements 门禁通过后启动（已由 T2/T3/T4/T9 完成）。
- **测试同步点**：`sidebar-ia`、`master-b6a`、`master-search`/`master-search-error`/`master-search-vehicle`、`master-first-page`、`master-option-columns`、`master-numbering`、`master-import`、`master-dropdown`、`form-dropdowns`、`product-batches`、`product-code-hidden`、`owner-filter`、`p5-3-owner-capability-catalog`、`custom-fields`/`custom-field-search`/`custom-field-values`、`numbering`/`retry-numbering`、`catalog-abandon`/`catalog-exports`/`catalog-handoff`/`catalog-query`/`catalog-ui-states`/`catalog-upload-errors`/`catalog-versioning`、`hover-tooltip`；新增 spec 先同步 `tests/e2e/impact-map.json`。

## P12 系统管理 / 账号身份 / Web 壳（2026-12-12 **实现/验证/评审完成；L3 R1 未通过 → T10 修复 → R2 未全绿（仅既有 FL）→ T12 修复 FL-11 → 用户批准 R3 候选 `codex/p12-candidate-r2` 冻结待第 3 次 L3；未合并/未 push；工作区 `.local/p12-work` / 分支 `codex/p12-system-mgmt`；基线 `master 2cd9ae8c`；迁移 059**）

- **口径**：[SYSTEM_MGMT_P12_PLAN.md](SYSTEM_MGMT_P12_PLAN.md)、[SYSTEM_MGMT_DEV_HANDOFF.md](SYSTEM_MGMT_DEV_HANDOFF.md)、[ACCOUNT_IDENTITY_SPEC.md](ACCOUNT_IDENTITY_SPEC.md)、[SYSTEM_MANAGEMENT_GROUP_REVIEW.md](SYSTEM_MANAGEMENT_GROUP_REVIEW.md)、[WEB_SHELL_REVIEW.md](WEB_SHELL_REVIEW.md)、[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §14.17、[PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md) §十；组级规则 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §22 与 `AGENTS.md`「P12 组级 L3」。
- **一句话**：系统管理拆成 **3 入口**（操作记录/账号管理/系统维护），账号管理升为独立可见页；系统维护固定 **4 tabs**（健康/备份与恢复/会计期间/高级，默认健康，URL 可深链）；Web 壳做 **208/64 六组、折叠分组图标 + 浮层、topbar 环境标识、面包屑带组**；后端补 **渠道会话 TTL、OpenID 绑定表、重置解绑、队列账号、审计**（迁移 **059**）。**P12-4 小程序端侧、P12-5 PDA 端侧冻结；B9 打印配置不在本批。**
- **基线事实（2026-12-11 只读核对）**：`master 2cd9ae8c`（P11 已合并；预览 P11）；`apps/web/config/routes.ts` **39 path（含 `/*`）/ 15 `hideInMenu`**；`SIDEBAR_GROUPS` **侧栏 22（2/2/6/7/3/2）**、报表分析 **7**；`apps/api/migrations` **116** 个文件、最新 **058**。
- **P12-1 范围（账号身份后端）**：渠道 TTL（web/miniapp 8h、pda 30d 服务端预留；`sessions` 不加列）；迁移 **059** `account_wechat_binding`（OpenID 只存 HMAC-SHA256；active/revoked；`UNIQUE(owner_id,appid)`、`UNIQUE(appid,openid_hash)`）；`/api/v1/miniapp/login|bind|unbind` 与 `/accounts/:username/unbind-wechat`；账号列表 `miniappBound/miniappAvailable/miniappLastLoginAt`；重置=改密+epoch+1+删全部会话+绑定 revoked；停用=删会话+绑定保留但 403；管理员/本人解绑只删 miniapp 会话；队列归属按 `scan_facts.recorded_by`，异账号重传 409 零写入；审计 `account.wechat.bind/unbind`；旧库 `SCHEMA_NOT_MIGRATED` 中文；不新增 RBAC/权限点。
- **P12-2 范围（系统管理 IA）**：`/audit`（operator 可只读查询/导出，继承 041）、`/system/accounts`（**新增可见路由，admin**）、`/maintenance?tab=…`（admin）；`/maintenance?tab=accounts` → `/system/accounts`（replace）；账号页列表/新建/停用/启用/重置/改角色/解绑；操作记录顶部结论 + 分类（业务/账号安全/配置/全部）+ 默认近 7 天；operator 不显示账号管理/系统维护。
- **P12-3 范围（系统维护）**：4 tabs `health|backup|period|advanced` 写 URL、默认 health、`?tab=bucket-switch` → `?tab=advanced`；健康总体状态 +「未接入」；备份恢复独立危险入口；期间影响说明；高级库存切换默认折叠、仅 admin、现有前置条件不放宽；不改 API/写链。
- **P12-6 范围（Web 壳）**：展开 208 六组文字标题 + 无记忆只展开当前组；折叠 64 只显示 **6 个分组图标** + hover/focus/click 浮层选项（图标/中文名/badge/active；键盘/触摸）；环境 chip 移 topbar（本地验证/生产，只用 token）；面包屑 `工作台 › 业务组 › 当前页`；消息/账号菜单保留；不做全局搜索/命令面板、topbar 新建、第二行；**必须在 P12-2 最终菜单（3 项/23 项）之后验收**。
- **P12-4/P12-5 冻结（不在本批）**：不改 `apps/miniapp`（无 `wx.login`/静默登录/绑定页/我的页/隐私文案）与 `apps/pda`（无 7 天无操作/401 延迟/Room `account`/队列恢复）；P12-1 的 `/miniapp/*` 只是服务端能力，不宣称小程序可绑定登录；PDA 30d 仅服务端预留。
- **B9 明确排除**：不实现 `/print-config`、不新增路由/侧栏项/API/表/占位页；P12 后 40 path / 侧栏 23，B9 将来 41 / 24。
- **路由/计数（预期，实施后实测复核）**：`+1` `/system/accounts`（可见）→ **40 path / 15 `hideInMenu` / 侧栏 23（2/2/6/7/3/3）/ 报表 7**；业务页 **38 = 23 侧栏 + 2 页头 + 13 隐藏**；不新增隐藏路由/第三级菜单/权限点。`tests/e2e/sidebar-ia.spec.ts` 须同步 23 项、系统管理 3 项、40/15 断言。
- **迁移 059（唯一 P12 迁移）**：`059_account_wechat_binding.up/down.sql`（字段/唯一键/CHECK 见 `ACCOUNT_IDENTITY_SPEC` §3.1）；`migrate.ts` 注册；up 表已存在拒绝、down 有任意绑定行拒绝；**118 个文件/59 组/最新 059**；所有硬编码“最新迁移”的链测试同步；不新增 `scan_facts.account`/`scan_submissions.account`；PDA Room 迁移归 P12-5。
- **API/契约/权限/写链不变量**：账号写接口与解绑 `web + admin`；`/miniapp/*` 限 `miniapp`；不新增角色/权限点；`GET /accounts` 增 `miniappBound/miniappAvailable/miniappLastLoginAt`，不返回 OpenID/hash/appid；小程序 appid/secret/HMAC key 只走环境；未配置 503、code 失效 401、冲突 409；不改库存/单据/审计写链（审计只加 bind/unbind 事件与 login method）；不改库存切换业务口径/API/写链；`npm run openapi` 同步。
- **任务（T1 本卡 → 实现/验证/评审 → 组末）**：T1 requirements/设计/台账（本行，requirements pass）；T2 P12-1 后端；T3 P12-1 独立验证；T4 P12-1 评审；T5 P12-2 Web；T6 P12-2 验证/评审；T7 P12-3 Web；T8 P12-3 验证/评审；T9 P12-6 Web 壳；T10 P12-6 验证/评审 + 设计理念审计（非实现者）；T11 候选分支、完整组级 L3、closeout docs、回写。依赖：T2 先做；T3/T4 依赖 T2；T5 依赖 T4；T6 依赖 T5；T7 依赖 T6；T8 依赖 T7；T9 依赖 **T6/T8（最终菜单数据）**；T10 依赖 T9；T11 依赖 T10。**P12-4/P12-5/B9 不建实现任务卡。**
- **组级 L3（P12）**：子批只做 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审，**禁止子批完整 test/E2E**；`apps/web/config/`、`pages/`、`components/` 在 impact-map 为 `all`，子批用合同定向 spec 集（`accounts`、`audit-*`、`maintenance`/`maintenance-restore`、`sidebar-ia`、`app-header*`、`header-control-states`、`hover-tooltip` 等）并写明命令；新增/改名 spec 先入 `tests/e2e/impact-map.json`。组末在含 **P6…P12 累计代码 + 全部 closeout docs** 的候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清 4313/5176/4312/5175 与 `maozhi_test_*`）；**closeout 文档入候选、L3 通过后不追加任何提交（含 docs）**；失败冻结/分类/隔离、repeat5 不覆盖首次失败、修复落新 SHA 后重做完整 L3；同 SHA 一次、每批默认最多 2 次、第 3 次须批准；数字/证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3/`；**L3 通过 ≠ FL 关闭 ≠ 可合并**，不私自 push/合并。
- **验收**：P12-1 A1–A8（TTL/disabled/epoch、059 up/down、绑定/静默/冲突/解绑、重置联动、列表不泄露、队列 409、审计、旧库 409）；P12-2 B1–B8（3 入口/角色、账号独立页全动作、旧 tab 重定向、操作记录分类/7 天/导出、双宽）；P12-3 C1–C6（4 tabs/URL/默认、重定向、健康总体/未接入、备份恢复危险入口、期间影响、高级折叠）；P12-6 D1–D8（208 六组当前组展开、64 六分组图标+浮层、键盘/触摸、环境 chip、面包屑带组、双宽、无全局搜索/新建）；P12-X（40/15/23/7、迁移 118/059、B9 零实现、P12-4/5 零改动、不改写链/权限点、主工作区未改、无合并/push）。详见 `SYSTEM_MGMT_P12_PLAN` §9 与 `DECISION_LOG` P12D-1…P12D-18。
- **边界/不做**：P12-4/P12-5 端侧实现与验收；B9 打印配置；复杂 RBAC/权限点/SSO/多租户/组织架构/账号删除/旧系统账号迁移；微信昵称/头像/手机号/unionid/扫码登录 Web/多微信绑定；报表/库存/出入库业务改造；库存切换业务口径/API/写链改动；生产连接/写入、历史数据迁移、主工作区改动、合并/push。
- **T7 收口（2026-12-11）**：P12-1 `236ee318`、P12-2/3 `4d7a2c68`、P12-6 `34cd59d1`、测试修复 `4ffdabb8`、requirements docs `856f60d6` 完成；T5/T9 独立 L2、T6 Web/UX 评审与设计审计通过（aligned、principle gap 0、3 acceptable deviation；操作记录 4 分类/分类列/操作人筛选未落地登记 acceptable gap low，不宣称完成）；R1 候选 `codex/p12-candidate` = `master 2cd9ae8c` + `--no-ff` 合并 `856f60d6`（`b099832d`）+ closeout docs `bd0e50ff`；实测 **40/15/23（2/2/6/7/3/3）/7**、迁移 **118/059**、P12-4/5 零 diff、B9 零实现；组级 L3 R1 在 `bd0e50ff` 执行一次（主/目录分别、`retries=0`、`workers=1`），数字/证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3/`；**L3 后不追加提交（含 docs）、不合并/不 push**。详见 `P12_ACCEPTANCE`、`DECISION_LOG` P12D-19/P12D-20。
- **T10/T11（2026-12-11）**：R1 **未通过**——单测 1054/1054、目录 22/22，主套件 586/593（7 failed）；分类 5 条确定性测试 drift（P12 分组壳/折叠记忆，隔离 17/5 稳定复现）+ 2 条 accounts 冷启动环境（同 spec 隔离 3/3 通过），无产品缺陷；T10 `d8e2dbb6` 仅改 6 个 `tests/e2e/`（先展开所属组、过滤壳记忆 key、首屏等壳），修复后受影响 6 spec 25 passed、impact-map dry-run 0、preflight/build 0。**R2 候选 `codex/p12-candidate-r2` = `d8e2dbb6` + R2 closeout docs `912ec84f`**（含 P6…P12+T10+docs）；R2 完整 L3 单测 1054/1054、目录 22/22、主套件 **590/593**，失败仅既有 **FL-20**（102ms，隔离 5/5，未复现）、**FL-09**（51ms，隔离 0/5+3/5）、**FL-11**（日期预设，隔离 4/5）；无新增产品/确定性 drift，不写全绿、不关 FL。详见 `P12_ACCEPTANCE` §6.2、`DECISION_LOG` P12D-21。
- **T12/T13（2026-12-12）**：用户指示只修 FL-11、FL-09/20 接受既有例外，并批准第 3 次完整 L3（预算例外）。T12 `3c164d08`（仅 2 个 `tests/e2e/`）修 RangePicker 受控 `fill` 前未 click/focus 的测试交互竞态 + 精确等待新范围并加强断言；旧 helper CPU 节流 5/5 失败、新 5/5 通过，reports-charts 8/8、turnover repeat5 5/5、repeat20 20/20、preflight 0，**FL-11 按测试修复关闭**。**R3 候选 `codex/p12-candidate-r2` = `3c164d08` + R3 closeout docs**（含 P6…P12+T10+T12+docs）；在真实 node_modules 上做第 3 次完整 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`、先复制失败附件再隔离）。判定：FL-11 必须不再失败；若只剩 FL-09/20 按用户指示接受原始数字、不写全绿、不关 FL、候选可交付；FL-11 复现或新增产品/确定性缺陷则停下报告；不再自动第 4 次；L3 后冻结、不追加提交（含 docs）、不合并/不 push。详见 `P12_ACCEPTANCE` §6.3–§6.5、`DECISION_LOG` P12D-22。
- **T1 只改 docs（历史）**：不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`、不应用数据库、不合并/不 push；实现从 requirements 门禁通过后启动。
- **测试同步点**：`sidebar-ia`（23 项含 `/system/accounts`；系统管理 3 项；40/15）、`accounts`（独立页/绑定列/解绑）、`audit-*`（分类/7 天）、`maintenance`/`maintenance-restore`（4 tabs/URL/默认/高级）、`app-header`/`app-header-account`/`header-control-states`（环境 chip/角色/面包屑）、`hover-tooltip`（折叠浮层）；新增 spec 先同步 `tests/e2e/impact-map.json`；不得删断言/放宽阈值/加 retries。

## P13 工作台 v2（2026-12-12 **已合并 master `f27d38c2`（`--no-ff`，parents `ab727ae7` + `3fe7bbcd`）并 push；L3 第 2 次严格口径未通过、用户按环境例外接受（FL-09 OPEN + catalog teardown 环境观察）；docs 收口随 `codex/p13-closeout` 合入**；工作区 `.local/p13-work` / 分支 `codex/p13-workbench-v2`，实现 HEAD `30077f8e`，候选 `codex/p13-candidate3`；基线 **`master ab727ae7`**；迁移 **无**（仍 118 文件 / 最新 059））

- **一句话**：把 `/` 从「类型分组待办 + 四层指标卡」改为「单据队列 + 三行数字带 + 可核对趋势」——同一张单只出现一次、同一计数只出现一次，1440/1280 首屏能回答“有几张单、先做哪张、为什么”；只改前端展示，不动接口/契约/聚合口径。
- **口径**：规格 [WORKBENCH_SPEC.md](WORKBENCH_SPEC.md)「工作台 v2（P13）」；决策 `DECISION_LOG` P13-1…P13-28；设计依据 `.local/evidence/workbench/2026-12-10-r2/REPORT.md` §6 F1–F23、`IMPLEMENTATION-MAP.md`、原型 `prototype/workbench.html`；开工计划 `.local/evidence/workbench/2026-12-12-p13/PLAN.md`；验收 `.local/evidence/workbench/2026-12-12-p13/P13_ACCEPTANCE.md`（A1–A34 结论/截图索引/未验证边界）。
- **基线事实（2026-12-12 只读核对，`ab727ae7`）**：`apps/web/config/routes.ts` **40 path（含 `/*`）/ 15 hideInMenu**；`SIDEBAR_GROUPS` **侧栏 23（2/2/6/7/3/3）**、报表分析 **7**；`apps/api/migrations` **118 文件、最新 059**；工作台仍单请求 `GET /api/v1/web/dashboard`。`features/workbench/**` 与报告基线 `60a55bc2` 的差异仅两处功能变化：趋势报表入口 `/reports/monthly`→`/reports/stock-summary`、`analysis/drilldown` 6 行；P12 新壳（208/64、六组、ProLayout、面包屑带组）已在 master，工作台页面本身未改版。
- **T1 基线复核结论**：F1–F23 在当前 master 上**全部仍成立**（F15 报告未定义/编号缺号，不建任务）；其中 F5（车号单行不遮挡）已由 P7C-7 收口、P13 只复核不重做；F3/F9/F16/F19/F21/F22/F23 的差距在代码中逐一确认（见 `P13_ACCEPTANCE` §2）。报告 §4.18 的两处规格漂移（“环比仅收发有值时展示”未覆盖、趋势块重试）并入本批一并收口。
- **子批（写入范围）**：P13-1 规格/视图模型（`features/workbench/display.ts`、新增 `rows.ts`、`kpis.tsx`、`metric.tsx`、`sparkline.tsx`、`kpis.css`、单测）→ P13-2 队列（`todos.tsx`、删除 `summary.tsx`、`rows.css`、`section.tsx`、单测）→ P13-3 趋势（`trend.tsx`、`trend-panel.tsx`、`trend-options.ts`、新增 `daily-table.tsx`、`layout.css`、单测）→ P13-4 快捷入口/最近/折叠带/失败加载（`activity.tsx`、`evidence.tsx`、`page.tsx`、`retry.tsx`、`skeleton.tsx`、`layout.css`）→ P13-5 测试/截图/验收（4 个 `tests/e2e/workbench*.spec.ts`、`tests/e2e/impact-map.json`、`.local/evidence/workbench/2026-12-12-p13/`）→ 独立评审 + 设计审计 → 组级 L3。
- **不变量**：**Web-only**，`apps/api`/`packages/contracts`/`apps/api/migrations` 零 diff（迁移 118/059）；无新路由/侧栏/权限点/写操作，保持 **40/15/23（2/2/6/7/3/3）/7**；`workbenchCopy` 键零 diff、页面级文案进 `display.ts`；颜色只用 token/`chartTheme`；不新增依赖/字体；不碰看板、报表、PDA、小程序、打印、B9；契约提案（`atKind`/`remainingPackages`）不实现，必须新增 API 时停下报告。
- **验收**：P13-A1…A34（`P13_ACCEPTANCE` §4，F1–F23 → 条款 → 判据映射）。L0 = `npm run check:preflight` + `npm run check:copy`（工作台路径 0 命中、新增豁免 0；`--strict` 的 11 条存量属其它模块，不在本批范围）；L1 = `npm run test:e2e:impact -- --base=ab727ae7`（4 个 workbench spec，无映射 fail closed）；L2 = `npm run build` + 定向单测 + L1；截图 1440×960 / 1280×800（+1024×768）覆盖零收发/有收发/失败/受限明细，存 `.local/evidence/workbench/2026-12-12-p13/`（不进 Git）；组级 L3 按 P13-22。
- **测试同步点**：`workbench.spec.ts`（八区块/单请求/页头文案/行点击/重试恢复）、`workbench-density.spec.ts`（`.wb-group` 断言改为队列、全零 Canvas 用例改为一行摘要、`每日明细` 打开方式、车号密度、四档截图）、`workbench-kpi-layout.spec.ts`（32/600 断言改为 28/600、三行结构、等高 ±2、长吨数同行）、`workbench-routing.spec.ts`（chips 本页过滤 + meta 行目的地）；新增/改名 spec 先同步 `impact-map.json`；**不得删断言、放宽阈值、加 retries/sleep/fixme**。
- **明确不做**：`/dashboard` 改动；`atKind`/`remainingPackages` 契约；新指标/接口；页内 tabs、首页写操作、可拖拽/可配置卡片；未知补 0、空轴；新 UI/图表库/字体；B9 打印配置；PDA/小程序；主工作区改动；合并/push。
- **实现/验证/评审（2026-12-12）**：实现 P13-1 `aba834b0`、P13-2 `1b4097b7`、P13-3 `a87a90b3`、P13-4 `c28d9fdf`、P13-2 收尾 `b3ccfdcf`；测试 `86df5706`/`681748f7`/`30077f8e`；评审修复 `7fa67c6a`/`c1675278`/`3a7ff8e2`/`3452717d`。T7 评审（`REVIEW.md`）needs_revision（1 medium + 10 low，无 blocker/high）；修复后 T18 复审（`REVIEW2.md`）**pass**，R2-01…R2-04 四条 low 残留已在本轮文档回填关闭（R-05 日期集合文案、R-08 状态回填、A18 模型层口径、最终 SHA 标注）。验证：L0 exit 0、build exit 0、定向单测 **47/47**、受影响 L1 **44/44**（`retries=0`/`workers=1`、独立临时库）、页高 **1,012/1,502**（P13-26）、横滚 0；`apps/api`/`packages`/`apps/api/migrations` 零 diff、**40/15/23（2/2/6/7/3/3）/7**、迁移 **118/059**、`workbenchCopy` 零 diff。
- **设计理念审计（T19，2026-12-12）**：**verdict = aligned，principle gap = 0**；**5 条 acceptable deviation（A-1…A-5）**——A-1 有收发页高 1,502 vs 设计目标 1,400（P13-26 已登记）、A-2 KPI 标签纯文本 + 整卡覆盖链接、A-3 失败态 KPI 仍显示 `trend14d` 迷你线、A-4 分项链 `tabIndex=-1`（P13-27）、A-5 1024 KPI/快捷入口降 2×2；另有 3 条 low polish/边界说明（A-7 页脚「查看全部」、A-8「请重试 重试」重复、A-9「查看依据/收起依据」与标题空格），**不阻断 L3**。场景矩阵覆盖 1440/1280 零收发/有收发/失败/受限/详情/明细/加载 + 64px 折叠壳。报告 `.local/evidence/workbench/2026-12-12-p13/p13-visual-audit.md`（证据 `t6-*`、`audit-probe-out/collapsed-1440.png`；不改产品/测试）。
- **合并与 L3 R2（2026-12-12 T26）**：合并提交 **`f27d38c2`**（`master ab727ae7` + `--no-ff` `codex/p13-candidate3@3fe7bbcd`，候选树 = `b42bcc14`），已 push（`ab727ae7..f27d38c2 master -> master`，origin/master 同步）。L3 第 1 次（`e53f9438`）未通过：单测 1054/1054、主套件 592/598（6 failed）、目录 22/22；6 条全部测试侧/共享状态/FL-09 同族，无产品缺陷；测试修复 `b42bcc14`（仅 4 个 `tests/e2e/`，+30/−3）。L3 第 2 次（`3fe7bbcd`）严格口径未通过：单测 **1054/1054**、主 **597/598**（唯一失败 FL-09 `list-ux-a-resize` inbound **55 ms**）、目录 **21/22**（`catalogDb` fixture teardown 60s 超时；用例体未报错，隔离单跑 2/2）。**用户按环境例外接受原始数字**：FL-09 **维持 OPEN、不关闭、不改 50 ms 阈值**；catalog teardown 登记为环境观察（无 repeat5），后续测试清理与 `E2E_FLAKE_LEDGER` 回写在合并后 docs 处理；v2 的 4 条测试侧修复全部消失（0 产品失败/0 确定性漂移/0 不可归因）。
- **收口（T8/T20/T26）**：候选链 v1 `d08971e5` → v2 `e53f9438` → v3 `3fe7bbcd`（v3 仅测试修复）；`PAGE_INVENTORY` 行 01 / `PRODUCT_MASTER` / `WORKBENCH_SPEC` 状态与 `DECISION_LOG` P13-29 已回写；docs-only 收口在 `codex/p13-closeout`（合回 master 的 SHA 见 `.local/p13-test-ledger.md` §12）。**下一批由用户指定（P14 未登记）；B9 打印配置仍排除，PDA/小程序端侧仍冻结。**
- **T1 只改 docs**：不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`，不应用数据库，不合并/不 push；实现从本门禁通过后启动。

## P3-0e 异常包台账 / 粗位置与包装特征 / 循环盘点（2026-12-04 **t1 规格 + 049 判断完成，实现待 t2/t3**；分支 `codex/p3-0e-exceptions-cycle-count`，起点 `master@972eb0a5`，迁移 **049**）

- 口径：字段级规格 [P3_0E_SPEC.md](P3_0E_SPEC.md)，`DECISION_LOG`「P3-0e」P3E-1…13；`PRODUCT_MASTER` §6.2 的原意图落地为：**异常包只记包数/原因/日期**（不扫码、不绑包、不拦出库、不写库存/流水）；**粗位置=区域+包装特征**（选填、可后补、落在库存行，不建库位档案、不进库存键）；**循环盘点=周/月/季抽盘**（区域/指定商品/随机比例，只锁抽中的库存格/桶键、不锁全仓，**聚合层与件重桶层分别可盘、一张单只盘一层**，差异只写差异行）。
- **2026-12-04 用户确认范围变更（P3E-13）**：循环盘点必须支持件重桶层（完整桶键、逐桶件数、只改实桶件数与桶流水、聚合零变化），不再延期；049 增桶层快照/读数表并把 cell 暂停扩到层+完整桶键。
- 迁移判断：**需要 049**，归本批（P2-6 的 048 已合并/已应用预览，不动）。049 = 新表 `exception_packages`、`cycle_counts`（含 `inventory_layer`）、`cycle_count_snapshots`（不可变触发器）、`cycle_count_readings`、`cycle_count_bucket_snapshots`（不可变触发器，完整桶键）、`cycle_count_bucket_readings`、`cycle_count_cells`（聚合格/桶键级暂停）+ `stock`/`stock_buckets` 各加 `rough_area`/`packaging_trait`/`rough_location_updated_at` 与区域索引；**不新增 operation_type**（循环盘点回写复用 `stocktake.post`），不改 `stock_journal`/`stocktake_*`/`stocktake_windows`；`migrate.ts` 注册 + `guardP3_0EDown`，`schema-support` 增 `p3_0eReady`；旧库三组接口 409 `SCHEMA_NOT_MIGRATED`、cell 守卫 no-op。
- 与全仓盘点：**同仓互斥**；全仓盘点继续「整仓锁 + 同仓串行」（`MULTI_OWNER_SPEC` §13.3/Q9 只适用全仓盘点）；循环盘点不写 `stocktake_windows`、不适用 G1 一商品一货主推断；盲盘/发现行/导出/只看差异/工作台待办均**不做**（延期登记于规格 §2.2/§12）。
- 实现链：t1（规格+049 判断）→ t2 049+API/契约/守卫/单测 → t3 Web（`/exceptions`、`/cycle-counts`、库存页两列/抽屉）+E2E+impact-map → t4 独立评审 **needs_revision**（F1–F7）→ t6 修复（旧库读 409、影子 backstop、审计字段、预览阻断、预检删规格、单号/错误码、异常包合计）+定向 API/E2E → t7 复审 pass → t5 L3/验收/台账/`.dsh`（`f49464a3`）→ 按 FL-09 例外合并 master `26503937` → t8 合并后收尾 `codex/p3-0e-closeout`（仅 docs/.dsh；049 已应用预览、指纹不变）。**不写样本库；下一批 P3-1/P3-2。**
- 边界：不改入/出库、调整、撤销/更正、桶层、报表、工作台默认口径；日期更正不加 cell 守卫（只改归属日）；异常包与粗位置以「库存/流水指纹不变」验收；不得宣称「件重库存可循环盘点」或「异常包已接入出库控制」。

## P2-6 商品/批次 Excel 导入（2026-12-04 **已按 FL-13 例外合并 master `c905df6e`**，分支 `codex/p2-6-master-import`，起点 `master@1345725d`，迁移 **048**）

- 口径：**模板 → 预览 → 确认**两步式（取代 P2-1 一次性 `POST /master/products/import`）：商品/批次两张 xlsx 模板（核心列 + 启用自定义字段列 + 填表说明）、预览落 `master_import_jobs`/`master_import_rows` 且零业务写入、确认单事务只落预览通过行；错误行逐行中文报告并可导出 CSV；预览 24h 过期、任务状态幂等、确认原子；批次导入可按货主+品名+规格复用或预览确认后自动新建商品（Q11），批号必填；**批次模板不含等级列**（等级属 P3-3 单据行/桶层）。**只建商品/批次主数据：不建单据、不写库存/流水。**
- 权限/审计：模板/预览/确认 admin-only（operator 403、Web 隐藏入口）；确认写 job 级 `master.import` + 逐行 `master.create`/`product-batch.create` 审计。
- Web：商品页签「导入商品」与批次子视图「导入批次」，不新增路由/侧栏/权限点；错误行 CSV 前端生成。
- 实现链：t1 `34c0344c`（规格 + 048）→ t2 `9e37a4b8`（API/契约/测试）→ t3 `750df2b2`（Web 抽屉/E2E）→ t4 **needs_revision**（F1–F5）→ t6 `da0d3c77`（修复超长/软删/物理行号/文档/并发）→ t7 **verdict=pass** → t5 收口（L3/验收/计划/台账/.dsh）→ t8 合并后收尾 `codex/p2-6-closeout`（仅 docs/.dsh）。
- L3（代码 `da0d3c77`，运行 HEAD `e39b553a`）：完整单测 **912/912**；E2E **主 430/431（唯一失败为既有 FL-13 `corrections:192` 日期面板时序，OPEN；隔离 repeat5 5/5 未复现）+ 目录 20/20**；**主套件非全绿，不宣称 L3 通过、不重跑同 SHA 全量**。构建/L0/OpenAPI 通过；048 已应用预览，指纹 127 行/4637 包/1393.1562 吨、journal 846、bucket 0 不变。
- 验收：[P2_6_ACCEPTANCE.md](./archive/acceptance/P2_6_ACCEPTANCE.md)（含 P2_SPEC §4.2 E 组 19–26 映射）；**已按用户批准的 FL-13 例外以 `--no-ff` 合并 master：merge `c905df6e`（parents `1345725d` + `24e72236`），origin/master 同步 `c905df6e`**；合并后收尾仅 docs/.dsh，不写代码、不再合并 master；未写样本库。**FL-13 例外不关闭 FL-13**（FL-11/13/14 保持 OPEN）；下一批 P3-0e/P3-1/P3-2。
- 边界：不做期初/库存/单据/条码目录导入、不做导入更新或合并、不做等级落库/打印/端侧；不写样本库 `maozhi_dev_sample`；合并/推送需用户明确批准。

## P4-1 Web 出库作业清单 + 三端共用 API（2026-12-02 **已按用户批准以 `--no-ff` 合并 master：merge `ee6480f`（parents `c08029a` + `d8336b1`）；代码 HEAD `d8336b1`；origin/master 同步 `ee6480f`；合并后收尾 `codex/p4-1-closeout`（仅 docs/.dsh）**）

- 分支 `codex/p4-1-work-list`（起点 `master@c08029a`），迁移 **043**。提交：`63dc7ad`（t1 043/契约/API/测试 + `DECISION_LOG` P4A-1…7）→ `9d414db`（impact-map）→ `21207d8`（条码唯一范围校正）→ `28e925c`（t2 Web 作业清单区块/E2E/impact-map/P4A-8）→ `a5fa76f`（t4 修 t3 F1–F3）→ `1074092`（L3 首轮失败修复：迁移回退链随 043 补一次 down）→ 收口 docs `0cd9964`/`274a460`/`d8336b1` → **merge `ee6480f`**。
- 范围：**043 三表**（作业会话 order+attempt、作业项、作业事件）；**三端共用 API**：`GET /outbound/{id}/work-list`、`POST /outbound/{id}/work-sessions`（默认复用当前 open 作业次，`newAttempt=true` 开下一作业次）、`POST .../items`、`DELETE .../items/{itemId}`（撤回保留痕迹）、`POST .../items/{itemId}/replace`（换包）、`POST .../save`（整单保存）；写带 `Idempotency-Key`，Web 同源写、PDA/小程序 Bearer；整单保存带 `session.version`，冲突 409 `WORK_LIST_CONFLICT` 且整次回滚；有包装条码件数=1、重量取目录/既有扫码事实，无条码必须具体件重（100g）+件数；撤回/替换保留原项与操作人/时间并复用 `scan_facts.revoked_at/revoked_by`，同扫码 UUID/幂等键重传不复活；**所有写只改清单，零库存/流水/发货记录**，发货后只读。Web 在出库详情新增「本次作业清单」区块（不新增路由/侧栏）：按行加入、目录核对条码、暂存后整单保存、409 保留暂存、重开核对、变更痕迹。
- 口径：`DECISION_LOG`「P4-1 出库作业清单 043 与三端共用 API」P4A-1…10、`WEB_UX_SPEC` §7.1、`DEVICE_ENDPOINT_SPEC` §5.1；验收见 [P4_1_ACCEPTANCE.md](./archive/acceptance/P4_1_ACCEPTANCE.md)。
- 验证：t3 独立验证与评审 **verdict=pass**（HEAD `28e925c`；自写迁移探针、10 组 API 场景、Web E2E 5/5、回归 6/6、L0/build/openapi 零 diff）；t4 修复 F1–F3 后新增测试断言并重跑 work-list 单测 4/4、E2E 5/5、L0/build；**L3 首轮（`0cd9964`）835/842，7 条迁移回退链因 043 成为最新迁移而少一次 down，已由 `1074092` 修测试并定向 20/20；最终 `274a460` 一次 L3：完整单测 842/842、E2E 主套件 406/407（唯一失败 FL-09 长任务 52ms，既有环境 flaky，按 L-6 例外；隔离 repeat5 10/10）、目录 20/20；主套件首跑非全绿，不宣称 L3 全绿、不重跑刷绿、FL-09 保持 OPEN**；详见 `P4_1_ACCEPTANCE` §5。
- 预览库：预览克隆 `maozhi_preview_ee33f6c8441a55c0` **043 已应用**（`schema_migrations.state='applied'`，2026-12-02）；库存指纹不变：`stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` 846 行（只读核对，未写开发样本库 `maozhi_dev_sample`）。
- 边界：**P4-2 → P3-3b** 顺序不变；**F4（历史作业次查看/汇总 + 跨次唯一）转 P4-2 待定，不在 P4-1 扩**；迁移号：**044 归 P3-3b0、045 归 P3-3b1、046 归 P3-3b2a、047 归 P3-3b2b-1**；**P3-3b2b-2 无迁移（只读并入桶 + 全层视图）**，P2-6 顺延 **048**；**FL-13 保持 OPEN**；**FL-09 保持 OPEN**（L3 主套件唯一失败，环境例外）；本收尾分支只改 docs/.dsh、不再合并 master、不写样本库。

## P3-3a 单据行批次/等级/计量模式/具体件重（2026-12-02 已按用户授权以 `--no-ff` 合并 master：merge `3ace2b1`（parents `2346e2d` + `2187fd0`）；docs merge `679b014`（parents `3ace2b1` + `fb2a809`）；origin/master 同步 `679b014`；收尾 `codex/p3-3a-closeout`）

- 代码/验收：最终代码 SHA `8c8a049`（t9 修 T7-1/2/3）；收口 docs `c9ce9fb`/`2187fd0`；**L3 在 `c9ce9fb` 一次通过：完整 `npm run test` 838/838、E2E 主 402/402、目录 20/20，exit 0/flaky 0/无重跑**；t7/t10 复审 pass；验收见 [P3_3A_ACCEPTANCE.md](./archive/acceptance/P3_3A_ACCEPTANCE.md)。合并按 `--no-ff`：merge `3ace2b1`（`master@2346e2d` + P3-3a 收口 `2187fd0`）；P4-1 Web 作业清单规格随后并入 master（docs merge `679b014`，`3ace2b1` + `fb2a809`），origin/master 同步 `679b014`。
- 预览库：预览克隆 `maozhi_preview_ee33f6c8441a55c0` **042 已应用**（`schema_migrations.state='applied'`）；库存指纹不变：`stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` 846 行（只读核对，未写开发样本库 `maozhi_dev_sample`）。
- 顺序：**P4-1 Web 作业清单（已合并 master `ee6480f`）→ P4-2 PDA/小程序接入 → P3-3b 件重库存**（P3-3b 前置 A：`product_id` + 复合 FK；不得提前用件重库存）。迁移号：044 归 P3-3b0、045 归 P3-3b1、**046 归 P3-3b2a、047 归 P3-3b2b-1**；**P3-3b2b-2 无迁移**，P2-6 顺延 **048**。**P3-3b0（规格 + 044 DDL）已完成并合并 master `f3523b1`；P3-3b1 已合并 master `ab364b4`；P3-3b2a 已完成并已按用户批准合并 master `b167f12`（代码/L3 `ac1a242`；短规格 `P3_3B2A_SPEC.md` + 046 + 验收 `archive/acceptance/P3_3B2A_ACCEPTANCE.md`）；P3-3b2b-1 已完成并已按用户批准合并 master `1f9e578`（parents `6c16f8e` + `af93034`；代码/L3 `36e6c28`；短规格 `P3_3B2B1_SPEC.md` + 047 + 验收 `archive/acceptance/P3_3B2B1_ACCEPTANCE.md`）；P3-3b2b-2 已完成并已按用户批准合并 master `510a358`（parents `ad9702a` + `76dfb6d`，origin 同步；代码/L3 `ab12de1`；短规格 `P3_3B2B2_SPEC.md` + 验收 `./archive/acceptance/P3_3B2B2_ACCEPTANCE.md`，无迁移）**。
- 边界：**FL-13 保持 OPEN**（P3-3a 未修复、未关闭；L3 通过 ≠ FL-13 解决）；不在此收尾分支再合并 master，不写样本库。

## P3-0d 月度硬关账/重述（2026-12-01 已按用户授权以 `--no-ff` 合并 master：merge `4bf50e0`；代码 HEAD `c8cf3f8`；origin/master 同步；收尾 `codex/p3-0d-closeout`）

- 提交：`53ecc03`（t1：040 会计期间/快照 + 关账/重开/查询 API）→ `a50fb55`（t2：9 类写入入口守卫 + 并发）→ `491f604`（t3：Web 维护页「会计期间」页签）→ `5873c2a`（t6：关账月建单/编辑日期守卫）→ `c8cf3f8`（t5 收尾文档）→ **合并 `4bf50e0`（parents `c1d5a6e` + `c8cf3f8`）**。分支 `codex/inventory-period-close`（起点 `master@c1d5a6e`）；合并后收尾在 `codex/p3-0d-closeout`（仅 docs/.dsh）。
- 范围：**040** 建 `accounting_periods`（YYYY-MM/open-closed/closed_at/by/reopened_at/by/reopen_reason/version）+ `accounting_period_snapshots` + `accounting_period_snapshot_lines`（仓/货主/商品包吨），up/down 与有数据拒绝回退；关账前按**有效业务日**统计该月 pending 入/出库，有 pending 则 422 返回数量/单号并拒绝；成功写 closed + 按期间末日截止库存冻结包吨快照 + 审计；重开要求显式原因 + 二次确认，写 open、保留 version 与历史快照（再关账 version+1 作为重述证据）；期间列表/当前月/详情/快照摘要；所有新增/移动 `stock_journal.effective_date` 的入口（确认/发货/撤销/数量更正/日期更正/调整/盘点/未入账改日期）与入库/出库建单在关账月 409 `PERIOD_CLOSED` 且零写入（期间行 `FOR UPDATE` + 全局写锁，关账与写入并发安全）；Web 在系统维护页新增「会计期间」页签（不新增侧栏/路由）。
- 口径：`DECISION_LOG`「P3-0d 月度硬关账/重述」P3D-1…19、[P3_0D_SPEC.md](P3_0D_SPEC.md)；验收见 [P3_0D_ACCEPTANCE.md](./archive/acceptance/P3_0D_ACCEPTANCE.md)。
- 验证：t4 独立验证 **verdict=pass**（HEAD `5873c2a`；定向 API 16/16；独立 as-of 交叉核对）；**L3（`5873c2a`）完整 `npm run test` 816/816 pass、完整 E2E 主套件 397/397（44.9m）+ 目录套件 20/20（4.5m），flaky 0、两套件 exit 0**；L0/构建通过。t5 仅改文档/.dsh，按「同 SHA 同条件一次常规 L3」不重跑。
- findings：AF-P3-0D-1 已修（文档口径）；AF-P3-0D-2（`PERIOD_CLOSED` 文案区分单据，文案批）、AF-P3-0D-3（列表 24 月窗口外无 UI 入口，Web 批）、AF-P3-0D-4（建单页未预禁用关账月，Web 批）计划内。
- 不做：关账通知/导出/打印/审批、多用户/RBAC、P3-0e、P2-6、B9；未写样本库；**已合并 master，不在此收尾分支再合并**。预览库：预览克隆 `maozhi_preview_ee33f6c8441a55c0` 已应用 040（备份 `.local/preview-before-040.sql`），开发样本库 `maozhi_dev_sample` 仍停 031、升级需单独立项（见 `P3_0D_ACCEPTANCE` §4）。

## P3-0c 撤销/更正业务日期（2026-12-01 已按授权合并 master：merge `b1e95db`；代码 HEAD `3b657db`；origin/master 同步；收尾 `codex/p3-0c-closeout`）

- 提交：`c0cf5f0`（t5 测试治理文档）→ `04052c3`（t6 主/目录套件独立执行）→ `1f1f738`（t1 撤销/更正业务日期 API）→ `a5c152c`（t2 Web 日期选择 + as-of 刷新）→ `a7f08ff`（t4 前置：撤销缺省改为该单全部流水最晚日、审计 before 同口径、更正抽屉缺省按变动行）→ `3b657db`（t4 收口文档）。t3 独立验证与评审 **verdict=pass**（F-A medium 已按队长指示在 `a7f08ff` 修复，F-B/F-C low 同批最小修复，F-D/F-E 由 t4 登记/补齐）。**已按用户授权以 `--no-ff` 合并 master：merge `b1e95db`（parents `359519a` + `3b657db`），代码 HEAD `3b657db`，origin/master 同步 `b1e95db`；合并后收尾在 `codex/p3-0c-closeout`（仅 docs/.dsh）。**
- 范围：契约 `effectiveBusinessDate`（撤销/批量撤销/更正可选）；缺省=原业务日（该单全部流水最晚），显式合法日历日且非未来；只改本次反向/差额流水 `effective_date`，不动数量/单据头/原始流水；审计 before/after 日期+来源；同键幂等；F1 统一（`outbound.confirm` 最新日期更正优先）；日期更正同步移动该单数量更正流水；Web 撤销/更正/批量抽屉日期字段与 as-of 查询失效刷新。**无 schema 变更、无新迁移、039 未改。**
- 口径：`DECISION_LOG`「P3-0c 撤销/更正业务日期」、`REPORT_SPEC` §11.4、`DOMAIN_RULES` §2.2；验收见 [P3_0C_ACCEPTANCE.md](./archive/acceptance/P3_0C_ACCEPTANCE.md)。
- 验证：L2 `npm run build` exit 0、受影响 E2E **23 passed（2.6m）**、定向 API 测试全绿；L3（`a7f08ff`）完整 `npm run test` **800/800 pass（29m34s）**、完整 `npm run test:e2e` **主套件 393 passed（46.7m）+ 目录套件 20 passed（4.8m）**，exit 0、无 retry/flaky=0（FL-11 未复现、保持 OPEN）。t2 新增撤销/更正 E2E 各 1 例（1440/1280 截图 `.local/evidence/p3-0c-*`，不进 Git）。
- 不做：P3-0d 关账/快照/重述、多用户/RBAC、P2-6、B9；已合并 master、不写样本库。已知边界：039 down/up 重迁移对撤销/更正仍按 P3-0a 操作日回填（AF-P3-0C-2，派生列，不改数量/库存）。

## P3-0a/b 库存真实性（2026-12-01 已按授权合并 master：merge `8eee934`；代码 HEAD `614b2b2`；origin/master 同步；收尾 `codex/p3-0-closeout`）

- 分支 `codex/inventory-asof`（起点 `master@d76cc12`），代码提交 `ccc7f61`（039 + 归属日写入/回填）→ `722c249`（截止库存 API/导出/待确认）→ `7e54b49`（库存页截止日查询抽屉）→ 收尾 `a5071e3`（验收/台账/`.dsh` + owner 选择 helper 修复）→ `614b2b2`（L3 R10 回填）；t4 独立验证与评审 **verdict=pass**（无阻断；F1/F2/F3 medium、F4–F9 low）；t5 收口（验收/台账/`.dsh`/L3）。**已按用户授权以 `--no-ff` 合并 master：merge `8eee934`（parents `d76cc12` + `614b2b2`），代码 HEAD `614b2b2`，origin/master 同步 `8eee934`；合并后收尾在 `codex/p3-0-closeout`（仅 docs/.dsh）。**
- 范围：**039** 给 `stock_journal` 加 `effective_date DATE NOT NULL`（业务日期）+ `effective_date_source`（`business_date/operation/created_at` 推算标记）+ 索引，并回填（入库确认=入库单有效业务日期、出库确认=发货批次 `business_date`、撤销/调整/盘点/数量更正=操作上海日、历史来源=`create_time` 优先否则 `created_at` 上海日并标记）；所有库存写入路径同事务写归属日；日期更正只移动该单 confirm 流水归属日（不改数量/单据/流水条数）；新增只读 `GET /api/v1/stock/as-of`（截止日含 23:59:59.999、只算已入账流水、负数标记、待确认入/出库清单）与 XLSX/CSV 导出（中文表头、只写名称与业务数量、负数标注）；库存页「截止日查询」抽屉（不新增路由/侧栏）。
- 口径：`REPORT_SPEC` §11.3、`STOCK_PAGE_SPEC`「P3-0b 截止日查询抽屉」；实现口径见 `DECISION_LOG`「P3-0a/b 库存真实性」；验收见 [P3_0_ACCEPTANCE.md](./archive/acceptance/P3_0_ACCEPTANCE.md)。
- 验证：L3 完整 `npm run test` **791/791 pass（29m02s）**；完整 `npm run test:e2e`（R10，最终代码 `a5071e3`）**主套件 391/391 passed（45.7m）+ 目录套件 20/20 passed（4.8m），exit 0、无 retry/flaky**；同命令前两次各 390+1 failed：FL-10（`stock-as-of` owner 选择 helper 时序，已修并 repeat5 20/20、调用方 26/26，关闭）与 FL-11（既有 `reports-charts` turnover，非本批 039 路径，按队长不修、R10 未复现，开放跟踪），详见验收 §4/§5 与 `E2E_FLAKE_LEDGER` R9/R10。t4 独立运行时 11/11、相关 E2E 12 spec 34/34、`build`/`check:preflight` exit 0；未写样本库。
- 不做：P3-0c 撤销/更正记到哪天与日期更正统一模式（含 F1 出库更正后继续发货边界）、P3-0d 关账/快照/重述、P3-0e 异常包/循环盘点、P2-6 导入、B9 打印、多用户/权限；**已合并 master，不在此收尾分支再合并**；预览库 039 迁移留合并后处理。FL-11 仍 OPEN：R10 只是未复现既有 `reports-charts` 时序 flake，**L3 通过 ≠ FL-11 解决**。

## 测试预检 L0/L1/L2/L3（2026-11-30 已合并 master；merge `effd89b`）

- 分支 `codex/test-preflight`（起点 `master@2ad1eb2`），提交 `1d30587`（L0 文案静态扫描 + allowlist）→ `46b236c`（L1 impact-map + fail closed）→ `cef7ac3`（L2/L3 口径 + `check:preflight` + design-tokens B0 基线）→ `b8609fd`（t5 收口文档）→ `8b5436c`（t6 impact-map 未跟踪/删除/`scripts` 漏判修复，t7 复核 pass）→ `a0974ca`（t8 文档同步最终字节）。**已按用户授权以 `--no-ff` 合并 master：merge `effd89b`（parents `2ad1eb2` + `a0974ca`），代码 HEAD `a0974ca`，origin/master 同步 `effd89b`；合并后收尾在 `codex/test-preflight-closeout`（仅 docs/.dsh）。**
- 范围：只改测试基础设施/脚本/文档，不改产品代码、接口、契约、迁移、库存链路。L0 = `npm run check:preflight`（typecheck + 文案静态扫描 + design-tokens + 裸 DOM title，不启浏览器）；L1 = `npm run test:e2e:impact -- --base=<ref>`（`tests/e2e/impact-map.json` 路径前缀→spec；119 spec/103 前缀；变更集含删除与未跟踪文件；无映射 fail closed；`scripts/` 不再整体 skip）；L2 = 批次收口 build + 定向单测 + 受影响 E2E（不跑完整 test/E2E）；L3 = 合并前完整 `npm run test` + 完整 `npm run test:e2e` 各一次。`AGENTS.md`「验证与证据」与 `DECISION_LOG`「测试预检 L0/L1/L2/L3（生效）」已更新，旧「测试分层与验证节奏」标已废弃保留历史。
- 验证（最终字节 `a0974ca`；t5/t6/t7/t8）：`npm run check:preflight` exit 0（`check:copy` 0 命中：业务豁免 15/存量 12；`check:design-tokens` 现有 18/新增 0（B0 8 条基线）；`check:hover-tooltip` 0）；e2e-impact 单测 18/18、全部脚本 108/108；`test:e2e:impact --paths=apps/web/src/features/business-date/` 实跑只跑 `business-date.spec.ts`（1 passed，42s，临时库已回收）；未跟踪 inbound 新文件→13 spec、未跟踪未知→exit 1、删除产品文件→`business-date.spec.ts`、删除 spec→exit 1、`--base=origin/master` 25 路径全映射（119 spec）；`npm run typecheck`、`npm run build`、`git diff --check` 均 exit 0。t4（@`cef7ac3`）与 t7（@`8b5436c`）只读复核均 **pass**；AF-TP-1/2 已关闭。
- **已合并 master（merge `effd89b`，origin/master 同步）**；**完整 L3（完整 test + 完整 E2E）未在本批执行**，不宣称 L3 通过。验收记录见 [TEST_PREFLIGHT_ACCEPTANCE.md](TEST_PREFLIGHT_ACCEPTANCE.md)；观察与后续见 `AUDIT_FINDINGS` AF-TP-1…AF-TP-4；合并后收尾仅 docs/.dsh。

## Web 加载态小批（已合并 master；merge `89cb29e`；2026-11-30）

- **已按用户授权以 `--no-ff` 合并 master**：merge `89cb29e`（parents `62faf3a` + `3d35c62`），代码 HEAD `5c6fff4`、收口 `3d35c62`；origin/master 同步 `89cb29e`；合并后收尾在 `codex/loading-closeout`（仅 docs/.dsh）。合并前分支 `codex/loading-rebase-w1`（基线 `master@62faf3a`）；原分支保留为备份 `codex/web-loading-states-pre-p0`（`84b6cb8`）。
- **2026-11-30 rebase**：已 rebase 到 `master@62faf3a`（E2E P0 收尾）；冲突只在 docs/.dsh（`DECISION_LOG`/`AUDIT_FINDINGS`/`.dsh/architecture.md`，按「两边都保留、新段在前」合并），加载态产品代码与测试零冲突、零语义变化（t1 逐路径核对 + t3 patch-id 复核）；提交号映射见验收记录 §3。
- 范围：路由切换页面骨架（Umi `src/loading.tsx`，保留 ProLayout 头部/侧栏，内容区 120ms 后出现，`role=status`/`aria-busy`/「正在加载页面」）；列表首载统一表内骨架（复用真实列管线，表头/列顺序/列宽/固定列 + 6 行，列偏好 `ready` 后绘制且骨架不写回）；刷新/筛选保留旧数据 + 工具栏更新指示；详情/表单 `PageDataSkeleton`；图表 fallback 同高并保留卡片标题。只改 Web 展示层，不改接口/契约/迁移/库存/业务，不新增 UI 库。
- 决策与规格：`DECISION_LOG`「Web 加载态小批」L-1～L-6（L-6 为 FL-09 环境 flaky 例外）、`VISUAL_SPEC` §10.1、`WEB_UX_SPEC` §4；验收记录 [WEB_LOADING_STATE_ACCEPTANCE.md](./archive/acceptance/WEB_LOADING_STATE_ACCEPTANCE.md)。
- 验证（rebase 后 W1/R8 + t4 门禁补跑）：`npm run build` exit 0；`npm run typecheck` exit 0（t3 独立执行）；完整 `npm run test` **731/731 pass**（fail/cancelled/skipped/todo 0，约 25m28s）；完整主套件首跑 **377 expected + 2 flaky / 0 unexpected**（44.6 min，exit 0），重试后 **379/379**；目录套件 **20/20**（4.7 min）；定向加载态 **9/9**、`stock-source` 3/3；HTTP 登录 **5**（4×200 + 1×429 锁定用例预期，≤6）、ECONNREFUSED/RESET=0、MySQL 未重启、测试库 0 残留。2 条 flaky 均为 FL-09（`list-ux-a-resize` 长任务 51/61ms），隔离分支 6/10、同机 master 基线 3/10（更差），**用户 2026-11-30 接受为环境 flaky**（例外见 `DECISION_LOG` L-6、`E2E_FLAKE_LEDGER` FL-09）；未用重试冒充全绿。`check:hover-tooltip` 通过；`check:design-tokens` 仅 8 条基线遗留违规（本批 0 违规）。证据 `.local/evidence/w1-loading-rebase/`（不进 Git）。
- 评审链：原批 t2 验证 pass（F1/F2）→ t5 修复 + F3 → t6 复核 pass → t7 评审 pass → t4 收口；rebase 收尾 t1（rebase）→ t2（W1/R8）→ t3（独立复核 **pass**）→ t4（收口）→ 合并 `89cb29e` → t5（合并后收尾）。
- 边界：未写 `maozhi_dev_sample`；仅 Chromium + 本地合成/临时库；未做实体设备或生产验收；趋势 fallback 复核用同源 dev 探针（生产预览本轮未重启，见验收记录 §6）。合并已完成；合并后收尾仅 docs/.dsh（本表、`AUDIT_FINDINGS`、`.dsh` 时点）。



## 多货主正式规格（已合并；P1 文档就绪、待实现）

按用户 2026-11-27 指示，把多货主模式的货主化、SKU/批次、聚合/件重桶双层库存、订单行锚点、条码按货主、Web 唯一确认、自定义字段、老数据迁移与五阶段分批计划写成正式规格 [MULTI_OWNER_SPEC.md](MULTI_OWNER_SPEC.md)。本批只写文档：无产品代码、无迁移（最高仍 031，下一号 032 未启用）、无接口/契约/数据库/页面改动。第三稿已按 t4 六条残余与用户 17 项决定定稿：纸单/PDA 二选一互斥、独立拣货任务、100g 精度、质量/生产属性自定义、小程序有限写入；Q1–Q22 已全部关闭；新增列回填（`pick_channel` 历史可空、`measure_mode=package_tonne`、`inventory_layer=aggregate`）与联系人迁移顺序已写入。规格已合并 master；尚未授权实现，按 §15 分五阶段约 30 批执行，开工前先按 §18 修订 `AGENTS.md` 红线、`DECISION_LOG`、`README` 与各专项规格。

### 042 合并后的首版出库作业批次

先按 042 最终 SHA 完成并记录 L3，经批准合并 042。再将含 `9ee5276` 及本次补充的 Web 作业清单规格纳入 master，以合入后的文档为开发基线。042 的验收与本节的首版交付分别记录。

| 顺序 | 批次 | 可验收的交付 |
|---|---|---|
| 1 | **P4-1 Web 作业清单（已完成并合并 master `ee6480f`）** | 服务端持久化本次作业和明细（043 三表），Web 按单据行手输条码／选具体件重、移除任一包、换包、保存、重开。三端共用 API 在此批定义并由 Web 使用。失败整笔回滚，重试不复活旧项，作业操作库存和库存流水差均为零。实现与 L3 见 [P4_1_ACCEPTANCE.md](./archive/acceptance/P4_1_ACCEPTANCE.md)。 |
| 2 | P4-2 PDA／小程序接入 | 两端接入 P4-1 同一 API 和清单。小程序在线扫码／选重，M71 可离线扫码／选重、重启后保留、联网自动补传。验跨端换包、重复、冲突和晚到。**另需定义历史作业次查看/汇总与跨作业次唯一（P4-1 F4 转待定）**。 |
| 3 | P3-3b 件重库存 | 在原 P3 前置及 A 完成后，按仓库、货主、型号、批号、该批等级和具体件重查询可信余额。Web 人工确认才扣库存。**P3-3b0 已完成并合并 master `f3523b1`（规格 + 044 DDL；044 staged、未注册/未应用）；P3-3b1 入库建桶已完成并合并 master（ab364b4）、P3-3b2 出库扣桶待做**。 |

各批待实施。P3-3b 前按已核对的条码目录或入库逐件实录等资料作业登记，来源须能关联到本单当前行。候选中的净重可供选择，历史入库件数不能推算该净重的当前可发件数。详细字段与验收例见 [Web 出库作业 §7.1](WEB_UX_SPEC.md)。

### 多货主 P1/P2 批次（P1-1、P1-2、P1-3、P2-1、P2-2 已合并；P1-5 回归 pass）

P1 文档批（[P1_1_OWNER_BASE_SPEC.md](P1_1_OWNER_BASE_SPEC.md)、[P1_2_OWNER_FILTER_SPEC.md](P1_2_OWNER_FILTER_SPEC.md)）已完成。P1-1 实现批（分支 `codex/multi-owner-p1-1`）已落迁移 `032_owner_base`、默认货主与回填、库存/流水/单据 owner 写链适配、契约 8 文件改名与「货主」档案 API/UI，并由用户授权以 `--no-ff` 合并 master（merge `f1e78ff`，代码 HEAD `747e36d` + 文档 `f1c40e0`）；**origin/master 同步 `f1e78ff`**。P1-2 实现批（分支 `codex/multi-owner-p1-2`，起点 `master@d4906e9`）已完成契约 `owner` 过滤、列表/流水/四报表/看板读模型、14 个 P1 页面货主筛选与显示、G0 候选限制与 E2E，验收见 [P1_2_ACCEPTANCE.md](archive/acceptance/P1_2_ACCEPTANCE.md)；已按用户授权以 `--no-ff` **合并 master（merge `f860510`，代码 HEAD `5226d0d`）**，**origin/master 同步 `f860510`**；合并后收尾文档在 `codex/multi-owner-p1-2-closeout`（仅 docs/.dsh）。P1-3 实现与收口见下。P1-5 回归已 pass（无阻塞项，见 [P1_5_REGRESSION.md](./archive/acceptance/P1_5_REGRESSION.md)），F1 已在 P2-1 关闭。

P2-1 实现批（分支 `codex/multi-owner-p2-1`，起点 `master@67bba7e`，代码 HEAD `e0f6a5a`）已完成：**F1 先关闭**（`scripts/verify-owner-base.ts` 期望值表 + required/informational + 库名参数化）→ **迁移 034**（`master_products` 增 `id`/`owner_code`/`external_code`/`unit`，UUID 身份，存量回填默认货主，重复清单不自动合并，up/down 与守卫，验收 SQL）→ **商品 API/契约**（筛选、唯一性 422、货主/ID 不可改、按 UUID 读取、`POST /master/products/import` 逐行报错）→ **Web 商品页签**（列表/筛选/抽屉/新建分类/导入/停用，不新增侧栏与路由，内部 UUID 不展示）→ 小程序/PDA 仅改商品编码显示。评审链：t2 验证 failed（T2-1…T2-6）→ t5 修复 → t6 复核 failed（T6-1…T6-3）→ t7 修复 → t8 复核 pass → t3 评审 pass → t4 收口 → t9 最终复核 pass。**已按用户授权以 `--no-ff` 合并 master（merge `03c09e6`，代码 HEAD `e0f6a5a`），origin/master 同步 `03c09e6`**；合并后收尾在 `codex/multi-owner-p2-1-closeout`（仅 docs/.dsh）。验收见 [P2_1_ACCEPTANCE.md](./archive/acceptance/P2_1_ACCEPTANCE.md)。

P2-2 实现批（分支 `codex/multi-owner-p2-2`，起点 `master@eab83c4`）已完成：**迁移 035**（`product_batches`：UUID 主键、货主/商品/批号唯一、生产日期/产地/状态/备注、FK/索引、down 守卫与验收 SQL；库层用 `master_products(owner_code,id)` 复合外键保证货主=商品货主）→ **批次 API/契约**（`GET/POST /master/batches`、`GET/PATCH /master/batches/:id`：货主必须等于商品货主、批号同货主同商品唯一 422、货主/商品不可改、停用不删除、可选幂等键；不写单据行）→ **Web 商品页签内「商品/批次」子视图**（`view=batches&productId=…`、列表/筛选/抽屉/停用，等级列只作建议占位，不新增路由与侧栏）→ E2E `product-batches`。评审链：t2 独立验证 pass → t3 评审 pass（仅 T3-1 low：验收记录计数沿用旧值，收口已更正并关闭）→ t4 收口（本记录、AUDIT_FINDINGS、`.dsh`、合并前完整 test/E2E 证据）。**已按用户授权以 `--no-ff` 合并 master（merge `ed698d5`，代码 HEAD `917271e`、收口提交 `bd5d4c3`），origin/master 同步 `ed698d5`**；合并后收尾在 `codex/multi-owner-p2-2-closeout`（仅 docs/.dsh）。验收见 [P2_2_ACCEPTANCE.md](./archive/acceptance/P2_2_ACCEPTANCE.md)。

P1-3 实现批（分支 `codex/multi-owner-p1-3`，起点 `master@f74f3e7`）已完成：G1 盘点歧义守卫（按仓+商品）先上线 → 放开 G0（入库/出库新单接受全部启用货主、出库新单必填 `ownerCode`、删除默认货主回退）→ 迁移 `033_outbound_owner_required` 收紧 `outbound_orders.owner_code NOT NULL`；另补 G4 停用守卫测试、货主页签剩余列与 F4 空态文案。t2 独立验证、t3 评审、t5 修复 O1/O2/T3-3（调整货主统一 422、无库存行 422 `STOCK_ADJUST_OWNER_REQUIRED`、G0 SQL 计数改信息项）、t6 复核 pass、t7 最终评审 pass、t4 收口（T7-1 `.dsh` 措辞修正 + 全量 test/build/E2E 记录）。**已按用户授权以 `--no-ff` 合并 master（merge `580ee89`，代码 HEAD `6c509d9`、收口提交 `20c6433`），origin/master 同步 `580ee89`**；合并后收尾在 `codex/multi-owner-p1-3-closeout`（仅 docs/.dsh，T8-1 已关闭）。验收见 [P1_3_ACCEPTANCE.md](./archive/acceptance/P1_3_ACCEPTANCE.md)。

P2-3 实现批（分支 `codex/multi-owner-p2-3`，起点 `master@8ca5356`）已完成并经 t5/t7 修复、t8/t9 复核评审：**迁移 036**（`custom_field_defs`：7 类对象、字段键同对象唯一、数字单位/小数位（数字必须非空 0–6）、下拉选项、必填/可搜索/可导出/排序/启停、CHECK 与 down 守卫、验收 SQL）→ **字段定义 API/契约**（`GET/POST /master/custom-fields`、`GET/PATCH /master/custom-fields/:id`、`GET /master/custom-fields/export`：字段键/类型/对象创建后不可改、停用不删除；不写字段值/索引；导出 CSV 不含 UUID/字段键）→ **基础资料第 7 页签「字段配置」**（`?tab=custom-fields`、列表/筛选/抽屉/启停/导出字段清单，不新增侧栏与路由）→ E2E `custom-fields`。t4 已收口（验收/台账/`.dsh`/完整 test+E2E）。**已按用户授权以 `--no-ff` 合并 master（merge `e9b1152`，代码 HEAD `d651b5f`、收尾 `1df00e2`），origin/master 同步 `e9b1152`**；合并后收尾在 `codex/p2-3-closeout`（仅 docs/.dsh）。验收见 [P2_3_ACCEPTANCE.md](./archive/acceptance/P2_3_ACCEPTANCE.md)。P2-4 动态表单/`custom_fields` 落库、P2-5 索引/可搜索/回填/字段值导出仍按批次表顺序执行。

P2-4 实现批（分支 `codex/multi-owner-p2-4`，起点 `master@04a3f72`）已完成并经 t4 评审 **verdict=pass**、t7 复核 **pass**：**迁移 037**（7 类对象表加 `custom_fields JSON NULL`，down 有值拒绝、验收 SQL）→ **契约**（`CustomFieldsValue` + 共享 `validateCustomFieldValues`：必填/数字小数位/日期/下拉/布尔、未知与停用 key 拒绝、停用历史值保留）→ **API**（入库主表+明细、出库建计划/编辑主表+明细、商品/批次/货主建改全部按定义校验落库，非法 422 中文；详情与 `/api/v1/inbound` 列表读取）→ **Web 动态字段区**（入库/出库表单主表与明细行、商品/批次/货主抽屉、出库编辑回填、详情只读小节与停用历史只读，无定义不渲染、表格列结构不变）→ E2E `custom-field-values`。t6 修复入库 Web 列表 `rowToken` 与选中导出一致（`webInboundRowSchema` 不返回字段值，详情/API 列表仍返回）。t4 收口（验收/台账/`.dsh`/完整 test+E2E）。**已按用户授权以 `--no-ff` 合并 master：merge `891cf36`（parents `04a3f72` + `793e936`），代码 HEAD `76ea66a`、收尾 `793e936`，origin/master 同步 `891cf36`**；合并后收尾在 `codex/p2-4-closeout`（仅 docs/.dsh）。验收见 [P2_4_ACCEPTANCE.md](./archive/acceptance/P2_4_ACCEPTANCE.md)，实现口径见 `DECISION_LOG`「多货主 P2-4 实现批」。合并说明覆盖用户 docs-only 提交 `388ba23`（PRODUCT_MASTER/DECISION_LOG/README/AGENTS）、代码链 `dc622a8`→`5f8e51f`→`969deec`→`76ea66a` 与收尾 `793e936`。

P2-5 实现批（分支 `codex/multi-owner-p2-5`，起点 `master@bf8d016`）已完成并经 t3 独立验证、t4 评审 **verdict=pass**、t6 修复 + t7 复核 **pass**、t5 收口（验收/台账/`.dsh`/L3）：**迁移 038**（`custom_field_index`：主键 `(object_type,object_id,field_key)`、`value_text/number/date/bool` 四选一 CHECK、四类查询索引、只索引 `active+searchable`；`custom_field_index_jobs`：一字段一行的排队/进度/状态/失败原因/重试；down 由 `guardedTables` 守卫、验收 SQL）→ **回填**（启用可搜索自动排队、500 行/事务 keyset + `FOR UPDATE`、进度与中文失败原因、重启恢复、`index-status` + `backfill` 两个 API）→ **筛选**（入/出库、商品、批次、货主列表 `cf.<fieldKey>=值`，只允许 active+searchable+已回填，未知/停用/未回填 422，与既有筛选同 WHERE；7 类对象写入同事务同步索引）→ **导出列**（`custom:<fieldKey>` 只接受 active+exportable，中文标签、数字「值+单位」、不含 key/UUID）→ **Web**（入/出库筛选抽屉「自定义字段」含置灰/进度/重试、商品/批次/货主工具条抽屉、导出勾选；不新增路由/侧栏）→ E2E `custom-field-search`。t2 修复「筛选抽屉列出已停用但仍 searchable 字段」导致的 2 条 E2E 失败。t4 非阻塞项见验收 §7.2 与 `AUDIT_FINDINGS` AF-P2-5-1/2/3。**已按用户授权以 `--no-ff` 合并 master：merge `d9a031f`（parents `bf8d016` + `7add1f0`），代码 HEAD `6e2d679`、收尾 `7add1f0`，origin/master 同步 `d9a031f`**；合并后收尾在 `codex/p2-5-closeout`（仅 docs/.dsh）。合并说明覆盖 **038**（索引/回填/筛选/导出列）、**t6 文案白名单修复**（`web-ux-b-copy` 按 allowlist 剔除已批准业务短语）与**三条非阻塞 AF**（AF-P2-5-1 `index-status` inactive 字段、AF-P2-5-2 停用与运行中回填窄竞态、AF-P2-5-3 数字上限 vs `DECIMAL(20,6)`）。验收见 [P2_5_ACCEPTANCE.md](./archive/acceptance/P2_5_ACCEPTANCE.md)，实现口径见 `DECISION_LOG`「多货主 P2-5 实现批」。

| 批次 | 内容 | 迁移 | 状态/前置 |
|---|---|---|---|
| P1-1 | 规格/台账/红线修订；032 建货主表、默认货主、联系人重建、单据/库存/流水（含 `customer_name` NULL）货主列回填；`apps/api/src` 45 个 stock/stock_journal 读写文件最小适配；**G0 服务端限制：P1-1/P1-2 新单只允许默认货主（其他 422）**；**down 第 4 项已接受差异：迁移来源 `legacy_code` NULL→`code`，只影响内部标记、业务数据不变（用户 2026-11-28 选 A）** | **032**（已启用/已合并） | **已合并 master（merge `f1e78ff`；代码 HEAD `747e36d` + 文档 `f1c40e0`；origin/master 同步 `f1e78ff`）**；迁移 up/down 演练、G0 负向用例、单测、完整 test（708/708）、完整 E2E（360/361 + boundary 抖动修复 12/12）与构建见 [P1_1_ACCEPTANCE.md](archive/acceptance/P1_1_ACCEPTANCE.md)；P1-1 已合并、P1-2 已合并、P1-3 已合并 |
| P1-2 | API/契约：`web-list-query` 等只增 `owner`（多值逗号、可含停用编码、未知 422、空=全部启用；不启用 `includeInactiveOwners`）；列表/库存流水/四类报表/看板与 analysis/duration 读模型按 owner 过滤；`ownerName` 行字段；**候选接口按 G0 只返回默认货主给新单**；14 个 P1 页面货主筛选/URL/空态与 Q1/Q2/Q5/Q6/Q11；E2E 与双宽截图 | 无 | **已合并 master（merge `f860510`；代码 HEAD `5226d0d`；origin/master 同步 `f860510`）**；`npm run test` 709/709、`npm run build` 0、目录 E2E 20/20、主 E2E 两轮 369/371 + 失败项隔离重跑（如实记录见 [P1_2_ACCEPTANCE.md](archive/acceptance/P1_2_ACCEPTANCE.md)）；t2 验证、t3 评审、t5 修复 F1/F2/F3/F5/F7、t6/t7 复核 pass；audit 按 Q3 不加过滤；P1-3 已合并 |
| P1-3 | Web 基础资料「货主」页签/全站文案/纸单/导出去供应商；**先上线盘点歧义守卫 G1，再放开 G0 默认货主限制**；**033 收紧 `outbound_orders.owner_code NOT NULL`、删除过渡默认货主回退**；**t3 ⑤：033 同批收紧可空过渡态**；G4 货主停用守卫按该货主；货主页签默认客户/计量/拣货列与 F4 空态 | **033** | **已合并 master（merge `580ee89`；代码 HEAD `6c509d9` + 收口提交 `20c6433`；origin/master 同步 `580ee89`）**：G1 → 放开 G0 → 033 顺序执行；`npm run test` **717/717**、`npm run build` 0、`npm run openapi` 已生成、迁移演练 PASS、t4 全量 E2E 主套件 **372/372** + 目录套件 **20/20**；t2/t3 的 O1/O2/T3-3、t7 的 T7-1、t8 的 T8-1 均已关闭；评审 t6/t7/t8 pass；详见 [P1_3_ACCEPTANCE.md](./archive/acceptance/P1_3_ACCEPTANCE.md) |
| P1-4 | 入库/出库/库存/报表/看板货主过滤默认全部、快照改货主名称；**盘点不加过滤，原登记留 P5-2；2026-12-06 核对：盘点按货主未纳入 P5-2 五项口径，顺延 P5-3/后续** | 无 | **查询/显示部分已随 P1-2 合同交付**（14 页过滤/URL/空态，见 P1_2_ACCEPTANCE）；剩余按层/按货主拆分归 P3/P5-1；盘点按货主顺延 P5-3/后续，不计入 P5-2 验收；原 E2E 16 spec + 2 helper 已在 P1-2 适配 |
| P1-5 | 回归与迁移验收：单货主行为不变、聚合差 0、联系人约束、033 后 owner 空值 0、down 差异仅 §5.4 四项 | 无 | **已完成（pass，无阻塞项，见 [P1_5_REGRESSION.md](./archive/acceptance/P1_5_REGRESSION.md)）**：2026-11-29 由设计收口批独立成员只读执行，核对 master `b29d333`（验证时 HEAD `17c4527`，其间提交均 docs-only、`apps/packages/scripts/tests` 差 0）；033 已应用且 `outbound_orders.owner_code NOT NULL`、四表 owner 空值/孤儿/流水↔单据货主不一致均 0、按货主分区聚合对账 0 不平衡、031↔033 共有键差 0、联系人/默认货主/停用/同名约束通过、零「供应商」；复用完整 test **717/717**、主 E2E **372/372**、目录 E2E **20/20**、build exit 0 与迁移演练 PASS。登记 F1–F6（F1/F2 为验收工具缺陷、F3/F4 非阻塞证据边界，见 [AUDIT_FINDINGS.md](AUDIT_FINDINGS.md)「多货主 P1-5 回归收口」）；**P2 go = 有条件（条件见下方「P2 设计收口状态」门禁④–⑥：F1 先修、开发样本库单独立项、F4 不得宣称多货主数据已验收）** |
| P2-1 | `master_products` 增 `id`/`owner_code`/`external_code`（+`unit`），身份改 UUID，存量回填与重复清单；商品 API/契约与 Web 商品页签；F1 预检先行 | **034**（已启用/已合并；`master_products` 与 `product_sku_duplicate_report`） | **已合并 master（merge `03c09e6`；代码 HEAD `e0f6a5a`；origin/master 同步 `03c09e6`）**：分支 `codex/multi-owner-p2-1`（起点 `master@67bba7e`），提交 03c86c5→70ddb66→f70594c→7da107d→16d225b→dbb2ad2→a7f900f→71fe969→e0f6a5a；F1 已关闭（031 库 `NOT_MIGRATED`/034 库 `PASS`）；`npm run test` 726/726、`npm run build` exit 0、目录 E2E 20/20、主套件首轮 369/374+失败项隔离复跑 10/10；合并后收尾见 [P2_1_ACCEPTANCE.md](./archive/acceptance/P2_1_ACCEPTANCE.md)，实现口径见 `DECISION_LOG`「多货主 P2-1 实现批」 |
| P2-2 | `product_batches` 建表与**批次主数据**（建档/编辑/停用、批号/生产日期/产地/备注/状态、等级建议候选）；**不加入库行/出库行 `batch_id`/`grade`/件重与选批，那些归 P3-3** | **035**（已启用/已合并；`product_batches` + `master_products(owner_code,id)` 复合外键） | **已合并 master（merge `ed698d5`；代码 HEAD `917271e`；收口 `bd5d4c3`；origin/master 同步 `ed698d5`）**：分支 `codex/multi-owner-p2-2`（起点 `master@eab83c4`），提交 `81734d1`（035/API/契约）→ `ac4eb9c`（Web 子视图 + E2E）→ `917271e`（docs/.dsh）→ `bd5d4c3`（收口）；t2 独立验证 pass（035 up/down/再迁移、复合 FK 拒绝跨货主、库存零变化、API 422/幂等/无 DELETE、E2E 4/4）、t3 评审 pass（仅 T3-1 low：验收记录计数，收口更正并关闭）、t4 收口（完整 test 731/731、build 0、主 E2E 374 passed + 2 项无关抖动隔离 5/5、目录 20/20）；合并后收尾在 `codex/multi-owner-p2-2-closeout`（仅 docs/.dsh）。**验收只验批次主数据**（重复批号 422、批次停用后不可选、等级建议可自定义、批次只能显式新建/导入）；件重行批号必填/新批号确认属 P3-3。规格 `P2_SPEC` §3.3/§5、`MASTER_DATA_SPEC` §14.3/§14.6 |
| P2-3 | `custom_field_defs` 建表 + 基础资料第 7 页签「字段配置」（含 `unit`/`decimal_places`/必填/可搜索/可导出/排序/启用）与字段清单导出；**本批只做定义，不写字段值/索引** | **036**（已启用/已合并；`custom_field_defs`；P2-4 037 / P2-5 038） | **已合并 master（merge `e9b1152`；代码 HEAD `d651b5f`、收尾 `1df00e2`；origin/master 同步 `e9b1152`）**；分支 `codex/multi-owner-p2-3`（起点 `master@8ca5356`），036 up/down/再迁移与验收 SQL、API 6/6（含导出 CSV/公式防护）、批次回归 5/5、构建 exit 0、自定义字段 E2E 2/2（含导出下载）、受影响 E2E 37/37、完整 `npm run test` **737/737**、完整 E2E 主套件 **381 passed** + 目录 **20 passed**；t2 F1–F5、t3 T3-1/T3-4 已关闭，t9 最终评审 pass；036 up.sql 范围例外见 `AUDIT_FINDINGS` AF-P2-3-4；验收见 [P2_3_ACCEPTANCE.md](./archive/acceptance/P2_3_ACCEPTANCE.md)，实现口径见 `DECISION_LOG`「多货主 P2-3 实现批」。前置 P2-1（已合并 `03c09e6`）与 P2-2（已合并 `ed698d5`）。规格 `P2_SPEC` §3.4、`MASTER_DATA_SPEC` §14.4/§14.5 |
| P2-4 | 7 类对象动态表单、服务端校验、`custom_fields` 落库（入/出库/商品/批次/货主） | **037**（已启用/已合并；7 类对象表 `custom_fields`） | **已合并 master（merge `891cf36`；代码 HEAD `76ea66a`、收尾 `793e936`；origin/master 同步 `891cf36`）**：分支 `codex/multi-owner-p2-4`（起点 `master@04a3f72`），提交 `dc622a8`→`5f8e51f`→`969deec`→`76ea66a`（+ 用户 docs-only `388ba23`）→收尾 `793e936`；t4 评审 **pass**、t7 复核 **pass**；037 up/down/再迁移与 down 有值拒绝、7 类字段可存可读、必填/数字/日期/下拉/布尔/未知/停用 key 422、停用历史值保留、库存/流水指纹零变化；入库 Web 列表 rowToken 与选中导出一致（t6）。L3 完整 `npm run test` **777/777 pass（27m12s）**、完整 `npm run test:e2e` 主套件 **384 passed** + 目录套件 **20 passed**（首跑全绿、无 retry），结果见 [P2_4_ACCEPTANCE.md](./archive/acceptance/P2_4_ACCEPTANCE.md) §4；合并后收尾在 `codex/p2-4-closeout`（仅 docs/.dsh）。前置 P2-2（已合并 `ed698d5`）与 P2-3（已合并 `e9b1152`）。规格 `P2_SPEC` §3.5，实现口径见 `DECISION_LOG`「多货主 P2-4 实现批」 |
| P2-5 | `custom_field_index` + 可搜索筛选 + 导出 + 回填任务 | **038**（已启用/已合并；`custom_field_index` + `custom_field_index_jobs`） | **已合并 master（merge `d9a031f`；代码 HEAD `6e2d679`、收尾 `7add1f0`；origin/master 同步 `d9a031f`）**：分支 `codex/multi-owner-p2-5`（起点 `master@bf8d016`），提交 `b2a490b`（038/回填/筛选/导出 API）→ `f299942`（Web 筛选抽屉与导出列）→ `6e2d679`（文案白名单）→ 收尾 `7add1f0`（验收/台账/`.dsh`）；t3 独立验证（038 up/down/再迁移、验收 SQL 11 条完整性全 0、7 类对象历史回填 7/7 succeeded、API 42/42、库存指纹零变化）、t4 评审 **pass**、t6 修复 + t7 复核 **pass**、t5 收口、t8 合并后收尾；t4 非阻塞项 AF-P2-5-1/2/3 已登记。L3 完整 `npm run test` **782/782 pass（26m42s）**、完整 `npm run test:e2e` 主套件 **387 passed（43.4m）** + 目录套件 **20 passed（4.5m）**（首跑全绿、无 retry），结果见 [P2_5_ACCEPTANCE.md](./archive/acceptance/P2_5_ACCEPTANCE.md) §4；实现口径见 `DECISION_LOG`「多货主 P2-5 实现批」。合并说明覆盖 038、t6 文案白名单修复与三条非阻塞 AF；合并后收尾在 `codex/p2-5-closeout`（仅 docs/.dsh）。前置 P2-4（已合并 `891cf36`） |
| P2-6 | 商品/批次 Excel 导入、自动创建预览、P2 验收 | **048**（已启用/已合并/已应用预览；`master_import_jobs` + `master_import_rows`；**049 归 P3-0e（t1 已定结构，未创建/未应用），050 及以后未启用**） | **已按用户批准的 FL-13 例外以 `--no-ff` 合并 master（2026-12-04）**：merge `c905df6e`（parents `1345725d` + `24e72236`），origin/master 同步 `c905df6e`；代码/L3 `da0d3c77`（L3 运行 HEAD `e39b553a`）；分支 `codex/p2-6-master-import`（起点 `master@1345725d`）；t1 规格/048 → t2 API（模板/预览/确认，删除 P2-1 一次性端点）→ t3 Web（商品/批次两处导入，不新增路由）→ t4 needs_revision → t6 `da0d3c77` 修复 F1–F5 → t7 pass → t5 收口 → 合并 → t8 收尾（仅 docs/.dsh）。**L3：单测 912/912、E2E 主 430/431（既有 FL-13 OPEN，隔离 5/5 未复现）+ 目录 20/20；FL-13 例外合并 ≠ 关闭，FL-11/13/14 保持 OPEN**。只建商品/批次主数据，不建单据、不动库存；批次模板不含等级列，可预览确认后自动新建商品（Q11）。预览 048 已应用、指纹 127/4637/1393.1562 不变。验收 [P2_6_ACCEPTANCE.md](./archive/acceptance/P2_6_ACCEPTANCE.md)、`P2_SPEC` §4 E 组 19–26。**P2 收尾批完成；下一批 P3-0e/P3-1/P3-2** |
| 多用户-041 | 基础多用户：`owner.role`/`disabled_at`、存量回填 admin、账号管理 API（列表/创建/停用/启用/重置密码/改角色）、登录与鉴权返回角色、admin-only 路由守卫（撤销/更正/主数据/关账/编号/目录/维护/账号）、审计；Web 账号页签与角色可见性；t5 收口 | **041**（已合并；base `master@88451d9`，分支 `codex/multi-user-basic`，代码 HEAD `d7c6b3b`；merge `e8061a8`） | **已按用户授权以 `--no-ff` 合并 master：merge `e8061a8`（parents `88451d9` + `d7c6b3b`），代码 HEAD `d7c6b3b`，origin/master 同步 `e8061a8`；合并后收尾 `codex/multi-user-closeout`（仅 docs/.dsh）**：t1 `066bc31` 角色/账号 API/登录角色 → t2 `79da52f` 路由级角色守卫 → t3 `d9c9a2a` Web「账号」页签与入口隐藏 → t5 收口；t4 独立评审 **verdict=pass**；L3 R13（`d9c9a2a`）完整单测 **825/825**、完整 E2E 主套件 **398+1 failed**（FL-13 开放）、目录 **20/20**；R14（`d38d780`，代码同 `d9c9a2a`）完整 E2E 主套件 **399/399**、目录 **20/20**、exit 0；验收见 [MULTI_USER_ACCEPTANCE.md](archive/acceptance/MULTI_USER_ACCEPTANCE.md)，规格 [MULTI_USER_SPEC.md](MULTI_USER_SPEC.md) §2/§2.1/§10，口径 `DECISION_LOG`「基础多用户 041」MU-1…18；不做多租户/复杂 RBAC/审批/找回密码/OAuth；不写样本库；预览克隆已应用 041、`maozhi_dev_sample` 仍 031 |
| P3-0a/b | `stock_journal.effective_date` + 归属日写入/回填；只读截止库存查询/导出与待确认清单（含负数标记），Web 库存页截止日抽屉 | **039**（已启用/已合并；派生列可 down/再迁移） | **已按用户授权以 `--no-ff` 合并 master：merge `8eee934`（parents `d76cc12` + `614b2b2`），代码 HEAD `614b2b2`，origin/master 同步 `8eee934`；合并后收尾在 `codex/p3-0-closeout`（仅 docs/.dsh）**；分支 `codex/inventory-asof`（起点 `master@d76cc12`），提交 `ccc7f61`→`722c249`→`7e54b49`→`a5071e3`→`614b2b2`；t4 评审 **verdict=pass**（F1 出库更正后继续发货归属日边界归 P3-0c；F2 文档已由 t5 补齐；F3 预览库 039 留合并后处理）；t5 收口写 `P3_0_ACCEPTANCE` 并跑 L3：完整 test **791/791**、完整 E2E（R10）**主 391 + 目录 20 全绿、exit 0、无 retry**（前两次各 390+1 failed：FL-10 已修/关闭、FL-11 仍 OPEN 且 R10 未复现——**L3 通过 ≠ FL-11 解决**）。实现口径见 `DECISION_LOG`「P3-0a/b 库存真实性」、`REPORT_SPEC` §11.3、`STOCK_PAGE_SPEC`「P3-0b 截止日查询抽屉」。**不做 P3-0c/d/e、P2-6、B9；不写样本库；本收尾分支不合并 master** |
| P3-0c | 撤销（单笔/批量）/数量更正可选业务日期：缺省原业务日（该单全部流水最晚日）、显式非未来日期、审计 before/after+来源、F1 统一、日期更正同步数量更正流水；Web 三抽屉与 as-of 刷新 | 无（039 未改） | **已按用户授权以 `--no-ff` 合并 master：merge `b1e95db`（parents `359519a` + `3b657db`），代码 HEAD `3b657db`，origin/master 同步**；分支 `codex/inventory-corrections`（起点 `master@359519a`），提交 `c0cf5f0`→`04052c3`→`1f1f738`→`a5c152c`→`a7f08ff`→`3b657db`；t3 评审 pass；L3 完整 test **800/800**、完整 E2E **主 393 + 目录 20**（`a7f08ff`，exit 0、无 retry/flaky）；验收见 [P3_0C_ACCEPTANCE.md](./archive/acceptance/P3_0C_ACCEPTANCE.md)；合并后收尾在 `codex/p3-0c-closeout`（仅 docs/.dsh）；不做 P3-0d、多用户、P2-6、B9 |
| P3-0d | 040 会计期间/关账快照/重开 + 有效业务日 pending 拦截 + 9 类写入入口与建单守卫 409 + Web 维护页「会计期间」页签 | **040**（已启用/已合并；down 有数据拒绝） | **已按用户授权以 `--no-ff` 合并 master：merge `4bf50e0`（parents `c1d5a6e` + `c8cf3f8`），代码 HEAD `c8cf3f8`，origin/master 同步**；分支 `codex/inventory-period-close`，提交 `53ecc03`（t1）→`a50fb55`（t2）→`491f604`（t3）→`5873c2a`（t6）→`c8cf3f8`（t5）；t4 评审 **pass**；L3 完整 test **816/816**、完整 E2E **主 397（44.9m）+ 目录 20（4.5m）**、flaky 0、exit 0；验收见 [P3_0D_ACCEPTANCE.md](./archive/acceptance/P3_0D_ACCEPTANCE.md)；合并后收尾在 `codex/p3-0d-closeout`（仅 docs/.dsh）；不做 P3-0e/P2-6/B9、不写样本库；P2-6 迁移号顺延 **041** |
| P3-0e | 异常包台账（只记包数/原因/日期，不扫码/不绑包/不拦出库）+ 粗位置/包装特征（区域+包装特征，选填、库存行信息字段、不建库位档案）+ 循环盘点（周/月/季抽盘：区域/指定商品/随机比例，不锁全仓、cell/桶键级暂停，聚合层包/吨或件重桶层完整桶键件数（一张单只盘一层），差异只写差异行、桶层回写聚合零变化；与全仓盘点同仓互斥）；两个 Web 入口与 E2E | **049**（归本批；P2-6 的 048 已合并/已应用预览；050+ 未启用） | **t1 已完成（2026-12-04，规格 + 049 判断）**：分支 `codex/p3-0e-exceptions-cycle-count`（起点 `master@972eb0a5`）；交付 [P3_0E_SPEC.md](P3_0E_SPEC.md)（字段级 DDL/API/守卫/验收）与 `DECISION_LOG` P3E-1…13（P3E-13 = 用户确认支持件重桶层）。**049 = 7 张新表**（`exception_packages`、`cycle_counts`（含 `inventory_layer`）、`cycle_count_snapshots`、`cycle_count_readings`、`cycle_count_bucket_snapshots`、`cycle_count_bucket_readings`、`cycle_count_cells`）+ `stock`/`stock_buckets` 粗位置三列与区域索引；**不新增 operation_type**（回写复用 `stocktake.post`），不改 044–048/`stocktake_*`/`stocktake_windows`；down 有数据拒绝；旧库三组接口 409 `SCHEMA_NOT_MIGRATED`、cell 守卫 no-op。**t2 API/契约/单测/OpenAPI 已完成 → t3 Web/E2E 已完成（`1e6cac54`）→ t4 独立评审 needs_revision（F1–F7）→ t6 修复（`b188de7f`，F1–F7）→ t7 复审 pass → t5 迁移链对齐 `2c1efe13`（049 使 10 组旧 down 链少一步；单测 921/921）→ t5 E2E 选择器修复 `f49464a3`；L3 `f49464a3` 单测 **921/921**、主 **435/436**（唯一失败 FL-09 既有环境 flaky、L-6 例外；隔离 repeat5 9/10）、目录 **20/20**，按纪律未宣称 L3 全绿**；已按 FL-09 例外合并 master `26503937`（parents `972eb0a5`+`5f92beeb`），049 已应用预览 `maozhi_preview_ee33f6c8441a55c0`、指纹 127/4637/1393.1562（journal 846、bucket/runs 0、异常包/循环盘点 0）；下一批 P3-1/P3-2。不做盲盘/发现行/导出/只看差异/工作台待办/建单前只读预检、异常包导出/附件/关联单据、入库行粗位置、库位档案/移库 |
| P3-1 | `stock`→`stock_aggregate` 加 owner/product 键、读模型兼容（P3 全量批次见 `MULTI_OWNER_SPEC` §15.3 P3-1…P3-6） | **050**（归本批；已创建/已注册；up/down 守卫） | **t1 已完成（2026-12-05，规格 + 050 设计；未写 DDL/业务代码、未应用任何库、未合并 master）**：分支 `codex/p3-1-stock-aggregate`（起点 `master@16c9654d`）；交付 [P3_1_SPEC.md](P3_1_SPEC.md) 与 `DECISION_LOG` P31-1…12。设计要点：①**F2 先行**——`verify-inventory-posting.sql` 的 `PARTITION BY`/`GROUP BY`/`JOIN` 补 `owner_code`、语句数保持 3（E2E 断言不变），新增多货主单测；②050 = `stock` 改名 `stock_aggregate` + `product_id` 按 `master_products.code` 回填、主键 `(warehouse,owner,product_id,source_del_flag)`、`product_code` 保留别名并保留等价唯一键；③读模型兼容 = `ALGORITHM=MERGE` 视图 `stock`（现有 53 处读 SQL/13 个验收 SQL 不改；写入统一走基表并同写双身份列，视图 P3-2 接管读后删除）；④8 条写语句 + 锁定读改基表；⑤种子/21 条 API 测试 INSERT 与 7 处 E2E 夹具补 `product_id`（旧 `through` 测试走列探测 helper）、从全量 schema 回退的 down 链序列各加 050 一步；⑥up/down 守卫、克隆库历史验证与回滚演练，不改 044–049/`stock_journal`/报表口径。**t2 已实现（2026-12-05，未合并 master）**：F2 SQL（`verify-inventory-posting.sql` 分区/分组/JOIN 补 `owner_code`，语句数仍 3）+ `inventory-posting-sql.test.ts`；050 up/down（`stock_aggregate`、`product_id` 回填/新主键/等价唯一键、MERGE 视图 `stock`）+ `db/aggregate-key-migration.ts` preflight/down 守卫 + `stock-aggregate-migration.test.ts` 4 例（up/回填/视图指纹、无法解析/货主不一致拒绝、down/再 up、视图改写拒绝）；写路径（`inventory/posting`、`stocktake-posting`、`discovery-posting`、`cycle-count/post`、`bucket-switch/{promote,shared,cells,runs}`、`rough-location`、`stocktake/{owner-guard,discovery-validation}`）改基表并写 `product_id`（`requireInventoryProduct` 返回 id、`PostedChange.productId`）；**050 不新增 stock 复合外键**（P31-13，保留 G1 守护测试）；夹具统一 `scripts/stock-fixture.ts` 列探测（19 个 API 测试/21 条 INSERT、7 处 E2E、report/b6 脚本、seed-test/seed-history）；13 段全量回退序列补 050；维护恢复 SQL 守卫兼容 `SQL SECURITY INVOKER` 视图（隔离恢复账号无 SUPER），备份断言改 `stock_aggregate` + `VIEW stock`。验证：L0/build exit 0；迁移链 49 文件 938 例中 933 pass，5 个 B8a 失败均为视图 definer/备份断言、修复后 `maintenance-backup`+`maintenance-restore{,-cli,-report}` 重跑 10/10 pass；定向写路径 23/23；L3 由 t5 收口。**未应用预览/样本库、未合并 master；F2 未通过不得开始 050 的门禁已按「F2 独立提交先行」执行。t3 Web 回归 435/436（唯一失败为过期备份断言，已修）+ 目录 20/20；t4 needs_revision（F1：preview 历史 P001 无法解析行阻断 050）；t6 已修 F1：软删 0/0 无法解析行移入 `stock_legacy`、`stock` 视图 UNION 保留旧读与行数、down 原样恢复逐行指纹，preview 新鲜克隆 up/down/再 up 127 行/4637 包/1393.1562 吨、journal 846、bucket 0 不变；F2/F3/F4 低项已修；新 SHA 交 t7。t7 复审 t6 F1 修复 **pass**（独立克隆复验一致，仅 2 项文档 low findings）；**t5 收口（2026-12-05，代码/L3 `df3f7fbb`）**：L0/build exit 0；完整单测 **926/926**；完整 E2E 主 **435/436**（唯一失败为既有 FL-11 `reports-charts:56`，隔离 repeat5 10/10 未复现、保持 OPEN）+ 目录 **20/20**；**L3 主套件非全绿，按纪律不宣称通过、不重跑同 SHA 全量**；preview 新鲜克隆 127/4637/1393.1562、journal 846、down 逐行指纹还原；验收 [P3_1_ACCEPTANCE.md](archive/acceptance/P3_1_ACCEPTANCE.md)。**t8 合并后收尾（2026-12-05）**：已按用户批准的 **FL-11 例外**以 `--no-ff` 合并 master **merge `1041addc`**（parents `16c9654d` + `bc14a9be`，origin/master 同步）；L3 数字（单测 926/926、主 435/436、目录 20/20）与 FL-11（OPEN）不变；**050 已应用预览** `maozhi_preview_ee33f6c8441a55c0`（127 行 = `stock_aggregate` 126 + `stock_legacy` 1/P001，4637 包/1393.1562 吨、journal 846、bucket 0 不变）；`maozhi_dev_sample`/`maozhi_dev` 仍 049；合并后收尾 `codex/p3-1-closeout` 仅 docs/.dsh；**下一批 P3-2**。 |
| P3-2 | **完整只读 `StockBalance` + 删除 `stock` 兼容视图**：统一聚合/桶/合计/可用量读模型；接库存页/导出、报表锚点与看板、盘点快照/差异、旧 `/stock` 出库可用量与选桶候选、主数据守卫、单据证据、备份基线；`stock_legacy` 保留为只读归档并退出日常读（`stock_buckets` 基础表已由 044 建好，本批不建表、不改桶层） | **051**（已创建/已注册；L3 测试库与**预览均已应用**；`stock` 视图删除） | **已完成 t1/t2/t3/t6/t7/t5（2026-12-05，已合并 master `1704078a`）**：分支 `codex/p3-2-stock-balance`（起点 `master@037a3ddd`）；代码/L3 SHA **`32bc152a`**（t2 `51a372cb` → t6 `32bc152a`；期间他人 P5 docs 提交未改产品代码）。t1 交付 [P3_2_SPEC.md](P3_2_SPEC.md) 与 `DECISION_LOG` P32-1…12；t2 实现 **051**（`DROP VIEW stock`，先切读后删视图；up/down 守卫、down 精确重建 050 视图、回退顺序 051→050）、`stockReadTable`（新库 aggregate/旧库 stock，按 `readCacheClock.version` 缓存）、完整只读 `StockBalance`（`getAggregate`/`aggregateRows`/`getBuckets`/`bucketBalances`/`cellBalances(at)`/`total`/`available`，`pendingByLayer` owner 维度），库存页/导出、报表锚点、看板 CTE、盘点/循环盘点、旧 `/stock`、选桶候选、主数据/证据/告警/粗位置/备份全部切基表或读模型；`stock_legacy` 只读归档、备份仍含、inventory 指纹只来自 aggregate；写服务不搬、不做预占/分层周转/新列（P5-1）。t3 Web 五面 30 spec **99/99**、20 张截图、API 快照 P3-1 vs P3-2 **0 数字差异**；t4 红星 18+2 → t6 `32bc152a` 修复（catalog-fixture/inbound-per-line/verify-inventory-posting/analysis-cache/inventorySnapshot/stock-balance 6 用例/verify-catalog-migration/.dsh 表述）；t7 复审 **pass**。**L3 `32bc152a` 一次常规运行：完整单测 936/936 pass（exit 0，3,106,853 ms）；E2E 主 436/436 + 目录 20/20，均 0 failed/0 flaky、2/2 exit 0；未重跑同 SHA**；验收 [P3_2_ACCEPTANCE.md](./archive/acceptance/P3_2_ACCEPTANCE.md)；`check:preflight`/`build` exit 0。**051 已应用预览（`stock` 视图删除；aggregate 126 行/4637 包/1393.1562 吨、legacy 1、journal 846、bucket 0）；合并 master `1704078a`（parents `037a3ddd` + `ce1460c1`，origin 同步）；合并后收尾 `codex/p3-2-closeout` 仅 docs/.dsh；P3 阶段完成，下一批 P5-0**。 | `P3_2_SPEC.md`、`archive/acceptance/P3_2_ACCEPTANCE.md`、`DECISION_LOG` P32-1…15、`MULTI_OWNER_SPEC` §5.5/§5.6/§5.8、`P3_3B_SPEC` §4.4 |
| P3-3a | 入库行/出库行 `batch_id`（可空）/`batch_no_snapshot`/`grade`（可空，**依附批次：无批号=无等级**）/`measure_mode`（package_tonne\|piece_weight）/入库 `piece_weights_json`（具体件重、100g）；批次可选、等级挂在批号下；服务端校验批次属单据货主+行商品+启用；Web 行编辑/详情（先批号后等级）；**042 按 B 收口（不加复合外键）** | **042**（已启用/已合并；merge `3ace2b1`（`master@2346e2d` + `2187fd0`）；docs merge `679b014`，origin/master 同步 `679b014`） | **已按用户授权以 `--no-ff` 合并 master；合并后收尾在 `codex/p3-3a-closeout`（仅 docs/.dsh）**：t1 `d51842d`（042/契约/API/测试）→ t2 `985104b`（Web 行编辑/详情）→ t5 `42addb8`（E2E 定位器/impact-map/等级候选/截图）→ t4 `d74196c`、`d0345cf`、`b20f029`（B 四类异常、换商品 422、文案）→ 等级依附批次修正 `591b553`（042 两表 CHECK、`LINE_GRADE_REQUIRES_BATCH`、Web 先批号后等级/清空联动）→ t9 `8c8a049`（hydrate 不清空、清空写 null、编辑提交不回退）→ L3 `c9ce9fb`（单测 838/838、E2E 主 402/402、目录 20/20，exit 0/flaky 0）→ merge `3ace2b1`。**B 收口**：批次不存在/行商品不能唯一定位/批次与行商品不符/批次与单头货主不符四类异常在入库/出库两表分别计数为 0（`verify-line-batch-grade.sql` §10 含逐行清单），异常不得用清 NULL 掩盖；编辑不可改单头货主（422）与完整明细换商品（422 `LINE_PRODUCT_NOT_EDITABLE`），删行/改计划数量仍 409，保留旧批次不重验归属，失败请求整笔回滚；软删商品 HTTP 409 `MASTER_DATA_INACTIVE`、函数层 422 `LINE_PRODUCT_NOT_UNIQUE`（两层分记）。**A（product_id + 复合 FK + 行商品/单头货主一致 + 有批次行 product_id 非空）是 P3-3b 前置，完成时点=P3-3b 使用件重库存前，不在 042**。预览 042 已应用、库存指纹 127/4637/1393.1562 未变；FL-13 保持 OPEN。规格 [P3_3A_SPEC.md](P3_3A_SPEC.md)、[P3_3A_ACCEPTANCE.md](./archive/acceptance/P3_3A_ACCEPTANCE.md)、`DECISION_LOG`「P3-3a …」P3A-1…16 |
| P3-3b0 | **件重桶底座（前置段）**：写 [P3_3B_SPEC.md](P3_3B_SPEC.md)（A、桶键/NULL 唯一性、双层不重复、旧聚合切换、期初/历史 JSON 不可唯一还原、up/down/回填/守卫、桶层流水契约/读路径归属、切换层/水位）；写 **044** DDL：行 `owner_code`/`product_id` 回填 + 父表复合唯一键 + 行复合外键（A）+ `stock_buckets` 基础表与约束（无桶写入） | **044**（已合并 master `f3523b1`；**staged，未注册/未应用**） | **已完成并已按用户批准以 `--no-ff` 合并 master：merge `f3523b1`（parents `c1ad379` + `c72b4b1`），origin/master 同步；合并后收尾 `codex/p3-3b0-closeout`（仅 docs/.dsh，不再合并）**；t8 复审 verdict=pass；提交 `ab727bb`（规格+044）→`efd53ba`（t5 修 F1–F3）→`ce40339`（t7 修 F4–F7）→`c72b4b1`（收口）→ merge `f3523b1`。**044 已 staged 到 master，但未注册 `migrate.ts`、未应用预览/样本库**：注册须与行写入补 `owner_code`/`product_id` 同批（P3-3b1）；不得写“044 已应用”或“件重库存可用”。预览克隆副本实测 up/down/再 up、**六类 up 守卫（含 F1 历史软删+批次+无法解析商品）**、down 桶数据守卫、库存指纹 127/4637/1393.1562 与 846 行不变、down 结构逐字符还原、043 迁移测试 1/1。口径 `DECISION_LOG`「P3-3b0」P3B0-1…19、[P3_3B0_ACCEPTANCE.md](./archive/acceptance/P3_3B0_ACCEPTANCE.md)；不做入库建桶/出库扣桶/Web/端侧 |
| P3-3b1 | **入库建桶**：先跑六项 preflight 再注册/应用 044；所有行写入补 `owner_code`/`product_id` 与 fixtures；**045**：`stock_journal` 层/pieces 列 + 桶键列 `product_id/batch_id/grade`（两条 FK/逐层/桶键索引）、`stock_bucket_switch_runs`（`source_del_flag=0`、`reopened_from_run_id`/`superseded_by_run_id`）/`switch_run_id`、`stock.bucket_switch` 操作类型、down 守卫与 down→up 重放；确认入库按 `piece_weight` 逐件建桶（只写桶层）、聚合行只写聚合；旧聚合切换工具（保留/可重建/实盘/影子，水位/成对流水）；**F2 b1 门禁**：`StockBalance.total` + as-of/040 快照/报表/库存列表/`/stock/by-source` 小计/来源流水/停用守卫/备份基线/单据证据/含桶盘点拒绝等适配；§5.3 实盘回写同款成对流水 | 注册 **044** + **045** | **已完成并已按用户批准以 `--no-ff` 合并 master：merge `ab364b4`（parents `ede5192` + `1df3ed0`），origin/master 同步；合并后收尾 `codex/p3-3b1-closeout`（仅 docs/.dsh，不再合并）；代码/测试最终 `2f5ed73`**：t1 已注册/应用 **044**、新增 **045** 并补行身份；t2 已实现入库确认按件重写 `stock_buckets`（同克重合并、无批号/无等级可建桶、只写实桶；聚合层不重复计入）与桶层流水，新增 `GET /stock/buckets`、库存列表 `bucketSubtotal`、流水 API 层字段，并适配截止库存/040 快照/来源库存与旧 `/stock`/备份基线/停用守卫；含桶盘点与含桶入库单撤销/更正显式拒绝（422/409）；t3 已交付 Web 库存页看桶（聚合/件重桶分层小计 + `?layer=bucket` 只读实桶列表，含型号/批号/等级/具体件重/件数/吨，空/错/无桶状态，不新增路由/侧栏、不提供出库扣桶）。**批次已完成并已合并 master（ab364b4）**：出库扣桶、桶级盘点、报表分层/周转（t6 已加报表「仅聚合层」提示；movements/peek/最近变动带层与件数/克重；drilldown 传桶筛选；F5 延期项见 DECISION_LOG P3B1-3）、切换工具与「全部层」合并视图未做；不得回改 044 桶键/`is_shadow` 语义，报表等未适配视图仍标注仅聚合层；t5 收口：完整单测 849/849、完整 E2E 主 409/409 + 目录 20/20（exit 0/flaky 0），验收见 [P3_3B1_ACCEPTANCE.md](./archive/acceptance/P3_3B1_ACCEPTANCE.md)；合并后收尾只改 docs/.dsh |
| P3-3b2a | **出库扣桶**：Web 按件重行选具体桶实发；服务端按桶扣减 `stock_buckets` 并写桶层流水（聚合列全 0）；发货记录/差异（桶明细由同事务流水派生）；出库撤销/更正回原桶键；按桶可用量；迁移 **046** `document_correction_bucket_lines`（桶层更正证据）；不改聚合层/盘点/报表/切换；入库件重单撤销/更正保持 409 延期 | **046**（已注册/已应用预览） | **已完成并已按用户批准以 `--no-ff` 合并 master：merge `b167f12`（parents `ba4e510` + `19a4ad7`），origin/master 同步；合并后收尾 `codex/p3-3b2a-closeout`（仅 docs/.dsh，不再合并）**。分支 `codex/p3-3b2a-outbound-bucket`（起点 `master@ba4e510`）；代码/L3 最终 **`ac1a242`**（t1 `e56e679` → t2 `3b24b63` → t3 `7023ad0` → t4 needs_revision → t6 `97f5d68` → t7 pass → t5 `45ac577` O1/O2 + `ac1a242` 测试隔离）；L3 完整单测 **866/866**、完整 E2E **主 413/413 + 目录 20/20**（exit 0/flaky 0）；046 已应用预览、指纹不变；O1/O2 已修；验收 [P3_3B2A_ACCEPTANCE.md](./archive/acceptance/P3_3B2A_ACCEPTANCE.md)；FL-14 保持 OPEN、FL-15 已关闭 |
| P3-3b2b-1 | **桶级盘点/桶级调整**：盘点头 `inventory_layer` 分层；桶层按完整桶键逐桶盘件数（明盘）、同仓锁仓、差异预览/回写/作废；只改 `stock_buckets.pieces` 与桶层流水（聚合 delta 全 0），不转聚合/不置 0 聚合；桶级手工调整件数（货主显式定位、原因、`expectedPieces`）；迁移 **047** 桶层快照/读数；Web 盘点页桶层 + 库存页桶调整入口；不做盲盘/发现行/导出/报表并入/切换/全层；**「只看差异/只看未盘」过滤选择延期（聚合盘点页/API 同样未实现，不新增参数/开关）** | **047**（已注册；收口时应用预览） | **已开工**（分支 `codex/p3-3b2b1-bucket-stocktake`，起点 `master@6c16f8e`）；t1 交付 `P3_3B2B1_SPEC.md` + 047 + 迁移注册/测试；t2 已实现桶层盘点/调整 API 并补 API 单测，完整 `npm run test` **873/873**、L0/build 通过；t3 Web 完成；t4 独立验证 **needs_revision**（F1 旧验收 SQL query3 未分层、F2 过滤规格未实现、F3 文档 PATCH 表述）；t6 已修 F1/F2/F3；t7 **needs_revision**（query7 全局桶余额受 outbound-bucket-ui 直接改桶影响）；t8 已把 query7 限定已完成桶层盘点桶键；t9 **needs_revision**（query7 缺仓库匹配、outbound-bucket-ui 随机批号含 306 的 flaky）；t10 已补 `t.warehouse_code=j.warehouse_code`、改桶行文本断言并登记 FL-16，3-spec 同库顺序 10/10×3、stocktake-post 11/11；**t11 复审 pass**；**已按用户批准以 `--no-ff` 合并 master：merge `1f9e578`（parents `6c16f8e` + `af93034`），origin/master 同步 `1f9e578`；合并后收尾 `codex/p3-3b2b1-closeout` 仅 docs/.dsh、不再合并**。代码/L3 最终 `36e6c28`，完整单测 **873/873**、完整 E2E **主 416/416 + 目录 20/20**（exit 0/flaky 0），`build`/`check:preflight` exit 0；047 已应用预览、指纹 127/4637/1393.1562、journal 846、bucket 0 不变；验收 [P3_3B2B1_ACCEPTANCE.md](./archive/acceptance/P3_3B2B1_ACCEPTANCE.md) |
| P3-3b2b-2 | **报表并入实桶 + 全部层合并视图 + 只读 `StockBalance`**：四类报表与工作台今日/环比/14 日趋势 = 聚合 + `is_shadow=0` 实桶（桶流水归一为层内等价包/克，按层链重放后合计；明细增「库存层」列）；Web 库存页「全部层」默认合并视图（三层数量/分层待发可发/展开分层明细，保留聚合层与件重桶层视图）；统一只读 `StockBalance`（`journalLayerSums`/`cellBalances`/`bucketBalances`/`pendingByLayer`）；删除「仅聚合层」提示；**只读、不写库、无迁移** | **无**（下一号仍 **048**，归 P2-6） | **已开工**（分支 `codex/p3-3b2b2-reports-layers`，起点 `master@ad9702a`）；t1 交付 `P3_3B2B2_SPEC.md` + `P3_3B_SPEC`/`REPORT_SPEC`/`WORKBENCH_SPEC`/`STOCK_PAGE_SPEC` 口径 + 台账/计划；t2 已交付只读 `StockBalance`、报表/工作台/看板并入实桶（按层链重放 + 明细库存层 + 桶锚点）、库存列表 `layer=all` 合并行与按层待发、删除「仅聚合层」提示；完整单测 876/878（两处失败已修并定向复验）、L0/build exit 0、L1 影响 E2E 415/416（唯一失败为日期选择器交互 flake，与本批只读改动无关，单独 1/1、repeat5 4/5）；t3 已交付 Web 全层视图（52d32e9）；t4 评审 needs_revision（F1 锚点未写回合并行、F2 历史库龄 sourceRow、F3 库龄未逐链隔离、F4 导出列名、F5/F6 收敛或登记）；t6 已修 F1–F4、收敛/登记 F5/F6（`layerDelta`/`journalLayerSums`、`pendingByLayer`、删除死代码；`cellBalances`/`available` 延期 P3-2；aggregate 视图待发只计 package_tonne 并登记），定向 223/223、相关 E2E 45/45、L0/build exit 0；t7 复审 **pass**（仅 T7-F1 low 文档项，t5 已修）；t5 收口：L3 最终代码 `ab12de1`（运行 HEAD `fd80c5a`）完整单测 **883/883**、E2E **主 419/419 + 目录 20/20**（exit 0/flaky 0），`build`/`check:preflight`/`openapi` 通过，验收 `./archive/acceptance/P3_3B2B2_ACCEPTANCE.md`；**已按用户批准以 `--no-ff` 合并 master：merge `510a358`（parents `ad9702a` + `76dfb6d`），origin/master 同步；合并后收尾 `codex/p3-3b2b2-closeout` 仅 docs/.dsh**。**不做**切换工具、盘点/调整/确认/撤销/更正写入、入库件重撤销/更正（409 保持）、P3-1/P5-1；不得写成「件重库存全部可用」 |
| P3-3b2b-3 / b2c | **桶层剩余**：**b2b-3** 旧聚合切换工具（保留/可重建/实盘/影子/提升/abort/接管、`stock.bucket_switch` 成对流水与 switch runs、写入端守卫与维护页运维入口）；**b2c** 入库件重单撤销/更正（撤销按完整原桶键回补、更正按原桶键改件数、聚合零变化、审计/证据/幂等/状态；移除入库桶 409 `BUCKET_LAYER_UNSUPPORTED` 延期） | **无**（b2b-3 与 b2c 均不新增迁移，**048 仍归 P2-6**） | **b2b-3 已完成并已按用户批准以 `--no-ff` 合并 master（merge `b0bd793`；parents `4719a19e` + `b7216d5`，origin/master 同步；合并后收尾 `codex/p3-3b2b3-closeout` 仅 docs/.dsh）**：分支 `codex/p3-3b2b3-bucket-switch`（起点 `master@4719a19e`）；t1 短规格 `P3_3B2B3_SPEC.md`（迁移判断=无迁移）→ t2 切换 API → t3 Web 维护页「库存切换」→ t4 needs_revision（F1–F6）→ t6 修复 `ea2822c1` → t7 复审 **pass** → t5 收口（验收 `archive/acceptance/P3_3B2B3_ACCEPTANCE.md`）→ t8 合并后收尾。**L3 `ea2822c1`：完整单测 892/892、E2E 主 423/423 + 目录 20/20（exit 0/flaky 0）**。**b2c 已开工（2026-12-04，分支 `codex/p3-3b2c-inbound-bucket-reversal`，起点 `master@29e1346c`）**：t1 交付短规格 `P3_3B2C_SPEC.md`（迁移判断=无迁移，复用 045 桶键/前后件数与 `correction_id`、`document_correction_lines` 行级证据；046 只属于出库）；**t2 已交付 API**：入库件重单撤销按层分流（桶证据回原桶键、聚合零变化）、更正按原桶键绝对件数（换桶/改具体件重 422 撤销重录）、桶流水/证据/审计/幂等/日期守卫；新增 `inbound-bucket-lifecycle` 单测 9/9、定向回归 55/55，`check:preflight`/`build`/`openapi` exit 0；t3 已交付 Web/E2E（`3ffa048c`）：复用更正抽屉（件重行按原桶键展示具体件重/原单件数/当前有效件数/更正后件数并绝对件数提交）、按层撤销预览与详情逐桶差额，新增 `inbound-bucket-lifecycle-ui.spec.ts` 3 例；t4 独立验证与评审 **pass**（API 9/9、定向 55/55、探针 2/2、E2E 3/3；2 条非阻断观察）；t5 收口：L3 在代码 `3ffa048c` 一次常规运行——完整单测 **901/901**（40m55.3s）、E2E **主 425/426**（唯一失败为既有 FL-11 `reports-charts:56` turnover，隔离 repeat5 10/10 未复现，保持 OPEN）+ **目录 20/20**；**L3 主套件非全绿、不宣称通过**，失败轮冻结证据、不重跑同 SHA 全量；`check:preflight`/`build` exit 0；预览库仍 047 applied、指纹 126 live/4637/1393.1562、journal 846、bucket 0 不变；验收 `archive/acceptance/P3_3B2C_ACCEPTANCE.md`；**已按用户批准以 FL-11 例外以 `--no-ff` 合并 master：merge `7bba0e1b`（parents `29e1346c` + `34821131`），origin/master 同步；FL-11 保持 OPEN（例外 ≠ 关闭）**。**不做**：出库扣桶/撤销/更正路径、盘点、切换、端侧、报表/工作台/库存页读口径改动、换桶/改具体件重；无迁移、不改 044–047。前置 P3-3b2a、P3-3b2b-1/b2b-2/b2b-3、P3-1/P3-2 |
| P3-3b | 件重桶层总目标：`stock_buckets` 按「**型号 + 批号 + 等级 + 具体件重**」归组、按桶扣减/查询（**桶键批次/等级可选：无批号件重可建桶、无批号=无等级，不存在无批次的等级桶**）；**前置 A** 已由 P3-3b0 044 落库 | 044（P3-3b0） | **分段执行中**：P3-3b0 已合并 master `f3523b1`、P3-3b1 已合并 master `ab364b4`；**P3-3b2a 已完成并已按用户批准合并 master `b167f12`（代码/L3 `ac1a242`）**；**P3-3b2b-1 已完成并已按用户批准合并 master `1f9e578`（代码/L3 `36e6c28`；桶级盘点/调整 + 047）**；**P3-3b2b-2 已完成并已按用户批准合并 master `510a358`（parents `ad9702a` + `76dfb6d`，origin 同步）：报表/工作台并入实桶、全部层合并视图、只读 `StockBalance`；`P3_3B2B2_SPEC`/`P3_3B2B2_ACCEPTANCE`，无迁移；L3 883/883 + 主 419/419 + 目录 20/20）**；**P3-3b2b-3 已完成并已按用户批准合并 master `b0bd793`（parents `4719a19e` + `b7216d5`，origin 同步；代码/L3 `ea2822c1`）：切换工具/影子/提升/abort/接管/守卫 + 维护页入口；L3 单测 892/892、E2E 主 423/423 + 目录 20/20；合并后收尾仅 docs/.dsh）**；**P3-3b2c 已完成并已按用户批准以 FL-11 例外合并 master `7bba0e1b`（parents `29e1346c` + `34821131`，origin 同步；代码/L3 `3ffa048c`；入库件重单撤销/更正；L3 单测 901/901、E2E 主 425/426（FL-11 例外）+ 目录 20/20；无迁移；合并后收尾仅 docs/.dsh）**。不得按重量区间切桶；不得回改 P3-3a 字段语义 |

**P2 设计收口状态（2026-11-28，只改文档）**：P2 前设计收口已完成——D1–D10 写入 `DECISION_LOG`（生效）与 `MULTI_OWNER_SPEC` §20；P2 范围/页面/字段/不做项/验收/边界写入 [P2_SPEC.md](P2_SPEC.md) 与 `MASTER_DATA_SPEC` §14；测试分层写入 `AGENTS.md` 与台账。**P2 编码开工门禁**：①**P1-5 已 pass（无阻塞项，2026-11-29）**；②本规格与 `P2_SPEC` 经用户确认；③分支从当时 master 新建、不回补；④**P2-1/034 前先修或参数化 F1**（见上表 P2-1 行）；⑤是否把 032/033 应用到 `maozhi_dev_sample` 须单独立项（备份 + 指纹 + 用户确认），P2 不得默认写开发样本库、也不得用「预览克隆已 033」代替开发库应用记录；⑥多货主数据空白（F4）不阻塞 P2，但不得据此宣称「多货主数据已验收」。P2 期间库存零变化（迁移差 0、业务差 0），不碰计量模式/桶层/通道/打印（那些属 P3/P4/B9）。

**P3 前置（F2，2026-11-29 登记）**：P3 首个迁移批（P3-1）必须先修 F2——`scripts/sql/verify-inventory-posting.sql` 未按 owner 分区；其余 P3 批次与出口条件按 `MULTI_OWNER_SPEC` §15.3。另：多货主数据目前只有单测/E2E 证据、无持久化样本（F4），P3 做双层库存时若需多货主样本，须另立受控造数决定，不得静默写开发样本库。

出口条件按 `MULTI_OWNER_SPEC` §15.1：无「供应商」中文、所有单据/库存有货主、聚合库存逐仓逐品差 0、联系人无孤儿/默认唯一、相关单测/构建/E2E 通过；代码完成、构建通过、本地库演练、实体设备与生产验收分别记录，不得互相替代。

**P1 已定界面/目录口径（用户 2026-11-28，详见 `DECISION_LOG`「六项界面/目录决定」）**：Q8 条码目录 **P1 保持单目录**（默认货主遗留目录，货主页签/目录页无货主切换，`catalog_*` 不加 owner 维度），**P4-6** 再按货主整版导入；Q11 同名货主 **允许重名**（`name` 不唯一、`S`+4 编码唯一且内部不展示），以「名称+默认联系人（姓名/电话）+地址/默认客户+状态」区分，候选不得回退编码。P1-3 落地文案/页签与同名区分，P4-6 落目录按货主；P1 验收不得按多目录或编码区分断言。Q1/Q5/Q2/Q6 的界面细则由 t13 写入 `P1_2`/`WEB_UX_SPEC`/`PAGE_REDESIGN_SPEC`/`VISUAL_SPEC`，P1-3/P1-4 按决定验收。

## E2E 稳定性 P0 止血批（2026-11-30 完成并合并 master）

审计 [E2E_STABILITY_AUDIT.md](./archive/plans/E2E_STABILITY_AUDIT.md) §11 的 P0-1…P0-4 与 W1 已在本批完成。分支 `codex/e2e-p0-hold`（起点 `master@9ad3385`；前置 `dc04d72` 仅新增审计文档），提交 `49096e5`（证据留存）→ `9449c4b`（MySQL 清理/调参/回收）→ `b75a075`（登录收敛）→ `e939734`（paste 修复），代码 HEAD `e939734`；t6 独立复核 **pass**（补跑 `npm run test` 731/731）；验收见 [E2E_P0_ACCEPTANCE.md](./archive/acceptance/E2E_P0_ACCEPTANCE.md)，口径见 [DECISION_LOG](DECISION_LOG.md)「E2E 稳定性 P0 止血与证据/台账门槛」。**已按用户授权于 2026-11-30 以 `--no-ff` 合并 master：merge `5c9c638`（代码 HEAD `e939734`、收尾 `1f35f89`），origin/master 同步 `5c9c638`；合并后收尾在 `codex/e2e-p0-closeout`（仅 docs/.dsh）。**

| 项 | 内容 | 结果 |
|---|---|---|
| P0-1 | 失败证据留存：trace/error-context/screenshot + JSON 报告 + E2E API 日志（`.local/e2e-artifacts/`，不进 Git） | 完成（`49096e5`）；故意失败用例实测、W1 证据可用 |
| P0-2 | MySQL 白名单清理（test/restore/孤儿 `mr_*`）+ buffer 1G/redo 512M + 测试库启动 sweep/指针 + `globalTeardown` 回收 | 完成（`9449c4b`）；1,467 schema + 1,175 账号清零、冷启动 72s→0.9s、W1 零新增 redo 告警、跑后 test 库 0 |
| P0-3 | 登录收敛：非鉴权用例服务级会话，HTTP `/auth/login` ≤6；identity/AuthGate 保留覆盖 | 完成（`b75a075`）；W1 登录 5 次（4×200 + 1×429 预期） |
| P0-4 | 产品 P0：paste 锁窗吞点击；`useSubmitLock` 可选 `lockMs`、paste 传 0 + disabled 并入 busy | 完成（`e939734`）；旧代码回归失败、修复后 repeat5 + W1 首跑通过 |
| W1 | 干净全量：主套件 + 目录套件，1 worker，`--retries=1` | 主套件 **377/377**（42.1 min）、目录 **20/20**（4.7 min）；首跑全绿、flaky=0；无 ECONNREFUSED/429 限流/MySQL 崩溃 |

**边界与未做**：P1-2（retries 写入配置/flaky 统计）、P1-3（焦点/浮层唯一 owner）、P1-4（数据纪律/`--shuffle`）、P1-5（声明式等待）均未实施；目录套件仍按每例独立 API（UI 登录不计入主套件 ≤6）；restore 演练残留 `maozhi_restore_*` 在 <120 min 内保留，其对应 `mr_*` 账号暂不自动清理（P1 残留，见 `AUDIT_FINDINGS` AF-E2E-P0-5）。不改变业务语义、库存链路与红线。

## Web 壳改用 ProLayout 官方 mix header（已合并推送）

起点 `master@2bcc60c`，分支 `codex/web-shell-mix`，提交 `ac48ff9`（规格与组件规则）、`e2f1018`（实现）、`f8bca2d`（E2E）、`c9a4fa2`（收回超范围 `.dsh`）、`7e3f473`（F1 账号菜单回焦）、`891ba2e`（F2–F4 官方开关与规格路径）。Web 壳改为 ProLayout 官方 mix header：Logo 用 `headerTitleRender` 进顶栏、面包屑 `headerContentRender`、铃铛 `actionsRender`、账号 `avatarProps`，`menuHeaderRender: false` 从源头关闭侧栏品牌；`layout: 'mix'`、`splitMenus: false`、`fixSiderbar`/`fixedHeader`，header 48px 由官方 token 固定；删除自定义 `ContentLayout` 顶栏，内容区仅保留 24px 内距与标题前缀。侧栏六组、15 项、折叠记忆与盘点角标保持 master 状态（菜单代码零改动）；27 条 path 与 master 全等同序，无 API/契约/迁移/小程序/PDA 改动。表头 48px 视口偏移依赖未合并的 `codex/web-header-sticky`（`5dc466f`/`f02abe2`），本批不生效、由本批取代，留后续批。

验证：受影响 9 个 spec 31/31；账号菜单 `--repeat-each=20` 20/20；`npm run test` 706/706、`npm run build` exit 0；收口前用仓库启动器跑完整 `npm run test:e2e`（独立临时库、不复用预览）：主套件 361/361、目录套件 20/20、整体 exit 0（`.local/t5-full-e2e.log`）。t2 阶段完整主套件曾为 360/361，唯一失败 `list-ux-a-resize` 长任务 53ms>50ms 属性能抖动，单独重跑 4/4 通过，未写成一次全绿。1440×960 与 1280×800 截图、独立复验（t7 pass）与评审（t4 verdict=pass）见 [验收记录](archive/acceptance/SHELL_MIX_ACCEPTANCE.md)。

已按用户 2026-11-27 授权以 `--no-ff` 合并并推送 `master`（merge `28c7dc0`，远端 HEAD 同步）；本文收尾随 `codex/web-shell-mix-closeout` 合并，最终以 `origin/master` 为准。

## Web 侧栏 IA 修订（已完成并合并推送）

起点 `master@5ecdb3d`，分支 `codex/web-sidebar-ia`，提交 `e5bae77`（规格与决策）、`982f63f`（实现）、`74817e9`（E2E）、`c0d2c22`（复验修复）；已以 `--no-ff` 合并并推送 `master`（merge `23568eb`）。侧栏由 16 项平铺改为固定 6 组（总览/出入库作业/库存/报表分析/资料与配置/系统管理，共 15 项），分组可折叠并按登录身份记忆；「库存盘点」角标复用工作台待办聚合（>0 显示、0/读取失败隐藏），移除 `menuExtraRender` 顶部「进行中盘点」；消息中心退出侧栏，页头铃铛为唯一入口。只改菜单渲染：`config/routes.ts` 仅 `/messages` 加 `hideInMenu`，27 条 path 与 path⇒component 与 master 一致；不改 API、契约、迁移、库存写链、小程序/PDA。修复轮补 64px 折叠记忆、角标 overflow 与组间 8px 间距。验证：受影响 E2E 首轮 21/21、复验 9 文件 30/30、修复后 sidebar-ia + app-header 12/12；`npm run test` 706/706、`npm run build` exit 0；独立复验与评审 verdict=pass。1440×960 与 1280×800 截图见验收记录；未重跑全量主套件/目录套件，未做实体设备与生产验收。[验收记录](./archive/acceptance/SIDEBAR_IA_ACCEPTANCE.md)

## F11 粘贴清点批量候选校验（已完成并合并推送）

起点 `master@262b4de`，分支 `codex/f11-paste-batch`（已以 `--no-ff` 合并推送，merge `0bb4ebf`），提交 `16491f1`（契约）、`894b2aa`（API + API 测试）、`3c58979`（Web + 单测 + E2E 适配），复核后 `99541b2` 重新生成契约文档并让条码长度单一来源；分支另含前置规则 `6a2e917`、规格 `5b6ff9d` 与用户要求的 UI 组件规则 `5bf88dd`（非本批实现，合并说明需单列）。把 Web 粘贴清点的候选校验从「每候选 1 次 `GET /outbound/:id/scan-candidates`」改为只读 `POST /outbound/:id/scan-candidates/check`：`outboundId` 走路径、体 `{ productCode, barcodes }`、每批 ≤100（200 条即两请求），响应逐条 `{ barcode, acceptable, reasonCode, reason }`，原因码 5 个且与逐条 GET 精确命中语义等价；失败只重试该批、已返回批次不重发；旧逐条 GET 保留。服务端每批单读快照 + 目录/已录各一次 `IN`，走默认 10 KiB 限额（不进 256 KiB 白名单），清点只计数不扣库。本机回环实测 1 条 1 请求 7.03 ms、50 条 1 请求中位 7.36 ms、200 条 2 请求中位 13.08 ms（修前 200 请求 / 0.80–0.87 s），阈值 50 条 ≤150 ms、200 条 ≤300 ms 均达标。无迁移（最高仍 031，下一号 032 未使用），不改库存写链、鉴权、PDA/小程序与全局 JSON 限额。项目测试 706/706、构建 exit 0；受影响 E2E `scan-paste-retry`、`scan-workbench` 各 1 passed；未重跑全量主套件与目录套件，未做实体设备与生产验收。已按用户授权以 `--no-ff` 合并并推送 `master`（merge `0bb4ebf`）。[验收记录](archive/acceptance/F11_PASTE_BATCH_ACCEPTANCE.md)

## F10 备份基线指纹键集分页（已本地合并）

起点 `master@ae4731c`，分支 `codex/fix-backup-lock` 四笔提交（规格/决策 `2b0f021`、测试 `5af138e`、实现 `06d54d1`、验收），以 `--no-ff` 合入并推送 `master`。单批只做 F10 一项（量测后续）。把备份逐表基线指纹从 `LIMIT 500 OFFSET n` 改为主键键集分页（单列 `pk > ?`；复合主键展开为 `(a > ?) OR (a = ? AND b > ?)`），每页仍 500 行。同一冻结数据的内容哈希、行序列化与结构指纹逐字节不变；`LOCK TABLES ... READ` 语义与顺序、dump 命令、恢复核验、任务/审计/失败重试均未改；视图无主键保留 OFFSET 兜底。目标（同机同日、同驱动复测）：10 万行基线指纹 ≤1.2 s、备份总耗时/最大写等待 ≤1.8 s；5 万行 ≤0.7 s / ≤1.2 s / ≤1.2 s；基础档不高于修前 110%；5 万→10 万基线增长比 ≤2.5。实测 10 万行基线 **7.84 s → 0.66 s（−91.6%）**、备份总耗时 **8.29 s → 1.18 s**、最大写等待 **8.17 s → 1.06 s**；5 万行 2.23 s → 0.46 s；增长比 3.51 → 1.44，全部达标。无迁移（最高仍 031，下一号 032 未使用），不改接口契约、库存写链、鉴权与 UI，Token 新增 0。项目测试 698/698、构建 exit 0；维护/恢复相关 44/44。未重跑 E2E，未做实体设备或生产验收。验收结果见 [F10 备份持锁验收]()。

## 审计量测批 F10–F12（已本地合并）

起点 `master@565c53f`，分支 `codex/measure-f10-f12`。本批只量测、不改产品代码与迁移（最高仍 031，下一号 032 未使用）。规模按最小集：F10 基础/5 万/10 万行 `operation_log`，F11 1/50/200 条粘贴候选，F12 基础/1,000 条待确认入库。关键结果：备份读锁覆盖 dump 与基线采集全程，10 万行时并发写入等待约 **8.2 s**（基线指纹 7.86 s，OFFSET 分页近似平方增长）；粘贴清点 **200 条 = 200 次请求**，本机回环 0.80–0.87 s；通知扫描 1,000 个活跃对象**稳态约 1.48 s**，扫描状态 120 KB（包上限 64 MiB）。F10–F12 在台账标「已量测，维持跟踪」，是否优化待定；未做 F16、打印 B9、切换 B10。量测驱动与原始日志只留在 `.local`（不进 Git），未写样本库。[量测报告](./archive/design/MEASUREMENT_F10_F12.md)

## 审计 F08/F09 修复与 F14/F17 收口（已本地合并）

起点 `master@2736b32`，分支 `codex/fix-stocktake-notify` 四笔提交（规格/决策 `ea2e8b5`、实现 `4ffede6`、测试 `d7a8993`、验收），以 `--no-ff` 合入并推送 `master`。F08 盘点列表与详情的合计吨数改用合计口径独立换算（`decimalSumToGrams`），合计可超单格上限但须为安全整数克，单格四位小数与 100 克精度不放宽；F09 E2E 启动器按正式入口注入扫描回调，仅通知调度可按可控间隔启动/停止，新 E2E 证明「启动器时钟 → 扫描 → 角标」，生产 60 秒间隔与备份调度语义不变；F14 在 `AGENTS.md` 与 `README.md` 补披露 E2E 建库/播种/删库；F17 按既有决定关闭，不改代码。无新迁移（最高仍 031），不改接口契约、库存写链、鉴权语义与 UI，Token 新增 0。项目测试 691/691、构建 exit 0；盘点读模型专项 23/23、消息相关 E2E 7/7。未重跑全量主套件与目录套件，未做实体设备或生产验收。[验收记录]()

## Web 缺陷清理批 F06/F07/F13/F15（已本地合并）

起点 `master@4e18340`，分支 `codex/fix-web-audit-ux` 四笔提交（规格/决策、实现、测试、验收），以 `--no-ff` 合入 `master` 并推送。F06 盘点列表筛选与页码随 URL 恢复，详情、工作台待办与侧栏入口返回原上下文；F07 条码目录纳入统一登录门禁并保留目的地址；F13 404 保持独立结果态并增加返回工作台与登录；F15 复核对象页改版已满足，未改代码。无新迁移（最高仍 031），不改接口契约、鉴权语义与库存写链。项目测试 688/688、构建 exit 0；本批新增与相关 E2E：stocktake-context 3/3、not-found 2/2、inbound-object-page 3/3、相关主套件 16/16、目录套件 20/20；设计 Token 新增 0。未重跑约 47 分钟全量主套件，未做实体设备或生产验收。[验收记录]()

## Layout D 第一批：编号预览与消息筛选（已本地合并）

起点 `master@ed56327`，分支 `codex/layout-d-1` 三笔功能/测试提交加文档收尾，并压掉两个 `fixup!`（压前后工作树 hash 一致）。单据编号页把类别、今日下一号、未占用标识与刷新同组前置，刷新失败保留上次预览；消息中心类型与阅读状态常显、筛选和页码随 URL 恢复，普通点击先跳转再异步标读。项目测试 688/688，构建 exit 0，本批相关 E2E 12/12（messages-layout、messages、numbering、master-numbering）。全量主套件 346 项为 343 通过 / 3 失败，三条失败已隔离复跑 3/3 通过并定性为负载敏感抖动，目录套件 18 项本批未跑；因此不声称全量 E2E 全绿，47 分钟全量未重跑。[验收与失败定性](archive/acceptance/LAYOUT_D_1_ACCEPTANCE.md)

## 工作台信息密度与图表统一（已本地合并）

起点 master@556592e，分支 codex/workbench-refine。工作台 Web、测试、规格与本地验收，共五笔分支提交。前置为列表筛选补全。沿用聚合契约、既有统计、单用户权限以及库存写入规则，本批不含数据库、其他端、看板、菜单与推送。

本地 master 以非快进方式合入 `codex/workbench-refine@a695b60` 五笔提交。项目测试 688/688、工作台专项单测 2/2、视图专项 6/6、完整主套件 344/344、目录 18/18，构建通过，Token 新增 0。[验收与四档截图](./archive/acceptance/WORKBENCH_REFINE_ACCEPTANCE.md)

## 入库与出库列表筛选补全（已本地合并）

起点 `master@5da777b`，分支 `codex/list-filters`。顶部/抽屉共享条件，状态 AND、前缀条件、双宽布局和三范围导出按 DECISION_LOG/WEB_UX_SPEC 验收。已加入 `deliveryNo`、`vehicleNo`、`createdBy` 查询，无新迁移。构建、相关 56 项 E2E、单测与 Token 记录见 [验收](archive/acceptance/LIST_FILTERS_ACCEPTANCE.md)。本地 `master` 以 `--no-ff` 合入 `codex/list-filters@a6352c9` 四笔提交，单测 688/688，相关 E2E 56/56、专项复跑 7/7，构建通过，Token 新增 0；本批交付止于本地合并。

## 顶栏面包屑位置固定（已本地合并）

从 `master@6cf0cf1` 开工，`codex/header-breadcrumb-pin@568a740` 以 `--no-ff` 合入本地 master。四档视口、两种侧栏状态、入库两页共 16 点均为侧栏右缘 + 24px，页面间差值为 0。项目单测 687/687，构建通过，Token 新增 0。最终主套件 330 项首次通过、账号菜单焦点 1 项重试通过，目录 18/18，退出 0。[本批验收](archive/acceptance/HEADER_BREADCRUMB_PIN_ACCEPTANCE.md)

## AF-064 至 AF-069 全量 E2E 基线清零（已本地合并）

本地 `master` 以 `--no-ff` 合入 `codex/af-064-069@4af7c09` 的三笔提交，本批交付止于本地合并。

起点 `master@c599169`，分支 `codex/af-064-069`。六项各独立 3/3，获准纳入的出库确认冒烟按单号筛选后在独立库单跑 3/3。最终一次完整 E2E 329/329 + 18/18、退出 0，单测 687/687，严格类型检查与构建通过，Token 新增 0 项。六项原始失败记录保留。[逐项验收]() · [问题台账](AUDIT_FINDINGS.md)

## 新建表单草稿槽位（已本地合并）

起点 `master@c859244`。入库与出库新建页使用按身份隔离的版本化槽位，支持续填、复制来源、旧普通草稿、跨标签提示及写入失败保护。项目测试 687/687，本批相关 E2E 26/26，构建通过，Token 新增 0。全量主套件 305/329，目录套件 18/18。复验剩余 6 项均在起点以相同断言和实际值失败，与草稿改动无关。经用户确认，已将 `codex/form-drafts@3679324` 以 `--no-ff` 合并到本地 master，合并提交 `3ef3fa7`。当时登记的六项推送前置已在后续清零批关闭。[草稿批验收]() · [六项基线登记](AUDIT_FINDINGS.md)

## 顶栏与详情补修（本地合并）

起点 `master@6a9979b`，分支 `codex/app-header-detail-fixes` 至 `f7c758a`。双宽、侧栏展开与折叠的面包屑与单号误差均为 0px，箭头距单号 32px。详情空态与列表分开，真实登记与直接写入的夹具分别验证。项目测试 687/687、相关 E2E 35/35、构建通过，Token 新增 0。[验收与四组截图](archive/acceptance/APP_HEADER_DETAIL_FIXES_ACCEPTANCE.md)

## Web 内容顶栏与导航（本地合并）

起点 `master@84fef52`，`codex/app-header` 五笔提交至 `e88f5fc`。本批交付 48px 内容区顶栏、可访问面包屑、详情返回、账号菜单与个人中心定位。项目测试 687/687、最终相关 E2E 42/42、构建通过，设计 Token 新增 0。1440 与 1280 的五页及折叠位移已验证。全量 E2E 留至推送前。[验收记录]()

## 入出库列表序号（本地合并）

起点 `master@788fadb`，功能提交 `aad157c`。两张列表的序号按当前结果连续编号，默认与最小宽度 56px。展示列随当前浏览器的列偏好及命名视图恢复。项目测试 687/687，相关 E2E 30/30，固定与视图专项重复 6/6，构建通过，Token 新增 0。1440 与 1280 均已验收，全量 E2E 留至推送前。[验收记录](archive/acceptance/LIST_ROW_NUMBER_ACCEPTANCE.md)

## 缺陷清理 AF-062 / AF-063（本地合并）

起点 `master@b26c55a`。吞吐量契约 `7daa7f3`，诊断展示 `41b2c34`，回归 `e564bff`，验收 `7c03937`。完整项目测试 687/687，图表单测 9/9，浏览器渲染 7/7，相关 E2E 10/10。严格类型检查与构建通过，Token 新增 0。[验收记录](archive/acceptance/AF_062_063_ACCEPTANCE.md)

## 出库详情对象页 U07（本地合并）

起点 `master@969f776`。对象页与规格 `3b33132`，批次及折叠区 `eb8b1f0`，回归 `3caa211`，验收 `ade4ee2`。项目测试 686/686，相关 E2E 51/51，对象页专项复验 2/2，构建通过，Token 新增 0。全量 E2E 留至推送前。[验收记录](archive/acceptance/OUTBOUND_DETAIL_OBJECT_ACCEPTANCE.md)

## 入库详情阅读顺序（方案甲，本地合并）

起点 `master@579f9a1`。规格与决定 `32093c2`，数量与双折叠 `65cd515`，吸底栏 `2e0629d`，验收 `86ad144`。项目测试 686/686，相关 E2E 29/29，构建通过，Token 新增 0。全量 E2E 留至推送前。[验收记录](archive/acceptance/INBOUND_READING_ORDER_ACCEPTANCE.md)

## 入库详情单栏与操作记录（本地合并）

起点 `master@93a245e`。单栏修订 `f2a20b6`，验收 `a103bd9`。1440×900 与 1280×800 的三行单据均在首屏显示表尾合计和单据操作，审计时间戳保持单行。项目测试 686/686，相关 E2E 46/46，构建通过，Token 新增 0。[验收记录](archive/acceptance/INBOUND_OBJECT_PAGE_ACCEPTANCE.md)

## 出库编辑器与入库一致性（本地合并）

起点 `master@1c3992e`，实现及规格 `43feb82`，验收 `48bcd6a`。完整项目测试 686/686，相关 E2E 16/16，构建通过，Token 新增 0。[验收记录](archive/acceptance/OUTBOUND_EDITOR_CONSISTENCY_ACCEPTANCE.md)

## 入库详情收尾（本地合并）

起点 `master@8f6a3bb`。提示与合计 `411e905`，信息分组与折叠 `75e473d`，验收 `c7ca72f`。已入账无更正样本在两档均减少 465px，默认展开卡片由 8 块变为 6 块。项目测试 686/686，相关 E2E 27/27，阻断专项复验 1/1。构建通过，Token 新增 0。[验收记录](archive/acceptance/INBOUND_DETAIL_FINISH_ACCEPTANCE.md)

## Layout C 出库计划新建与编辑（本地合并）

起点 `master@4f4f24c`。规格 `cf17c51`、计划编辑器 `8ec6ccd`、发货差异配色 `e918c96`、验收 `8025e4c`。项目测试 686/686，相关 E2E 29/29，构建通过，Token 既有 10 项、新增 0。1440 与 1280 均验证部分发货的行下限、焦点和吸底栏。编辑重试的键与正文一致。[验收记录](archive/acceptance/OUTBOUND_EDITOR_C_ACCEPTANCE.md)

## Layout C 出库详情与发货 U07（本地合并）

起点 `master@f27b749`。规格 `3a72d95`、逐行实发与合计 `dac5993`、批次回执与审计 `09e3d4c`、验收 `5532e22`。项目测试 686/686，相关 E2E 44/44，最终发货流程专项复验 5/5。构建通过，Token 新增违规 0。1440×900 和 1280×800 实测均可在首屏核对本次发货并打开确认弹窗。[验收记录](archive/acceptance/OUTBOUND_DETAIL_C_ACCEPTANCE.md)

## Layout B 出库列表 U05（本地合并）

起点 `master@124b5b5`。规格 `febc31e`、只读契约 `c5214cd`、页面 `0e10867`、验收 `409491b`。列表、详情、单据导出的有效已发及逐行待发已核对。项目测试 685/685，新增契约 1/1，相关 E2E 28/28，最终 U05 复验 4/4。双宽实测行高 44px，勾选位移 0px。构建通过，Token 新增违规 0。[验收记录](archive/acceptance/OUTBOUND_LIST_B_ACCEPTANCE.md)

## 入库列表原生冻结阴影（本地合并）

从 `master@9032fd8` 起，功能提交 `ffa6149`。入库表头与表身使用 Ant Design v6 原生阴影，随实际冻结边界和滚动位置显隐。1440 四态及 1280 三态通过，相关 E2E 12/12、项目测试 685/685、构建通过，Token 新增违规 0。[验收记录](./archive/acceptance/INBOUND_NATIVE_SHADOWS_ACCEPTANCE.md)

## 主数据下拉选项行（本地合并）

从 `master@9454b6d` 起，功能提交 `d5b9941`。六类候选共用名称、编码、型号和复制四列，车辆按车牌与司机展示。双宽 12 张截图、相关 E2E 40/40、项目单测 685/685、构建和 Token 检查通过。[验收记录](archive/acceptance/MASTER_OPTION_COLUMNS_ACCEPTANCE.md)

## 入出库列设置固定位置（本地合并）

起点 `master@7428622`，功能提交 `e65a6fe`。用户固定偏好覆盖默认，视图支持显式取消固定。双宽实际位移、面板分组、重置与文件列序通过；最终相关 E2E 27/27，双宽专项另复验 6/6，构建通过，Token 新增违规 0。[验收记录](archive/acceptance/LIST_COLUMN_FIXING_ACCEPTANCE.md)。

## 入库列表状态列与冻结阴影（本地合并）

起点 `master@72ba93e`，功能提交 `51ad4b0`。仅入库列表拆分原始状态与入账短词，长文本在内容内省略。表头与表身固定边界通过双宽横滚验收。项目测试 683/683，相关 E2E 14/14，构建通过，Token 新增违规 0。见[验收记录](archive/acceptance/INBOUND_STATUS_SHADOWS_ACCEPTANCE.md)。

## 入库列表查询工具栏（本地合并）

起点 `master@a91c394`，功能提交 `ba7a843`。仅入库、使用既有筛选/视图/列偏好，双宽实测一行 41px。相关 E2E 15/15、构建通过、Token 新增 0；按约定未跑全量。见[验收记录](archive/acceptance/INBOUND_LIST_TOOLBAR_ACCEPTANCE.md)。

## 入库列表三项收尾（本地合并）

`master@1d19d91` 起，功能提交 `0665ed8`。仅当前页合计、会话级入库提示与多选文案；不改 API、全筛选汇总或批量资格。[验收记录](archive/acceptance/INBOUND_LIST_HEADER_ACCEPTANCE.md)：完整单测 683/683、构建通过、Token 新增 0、全量 E2E 263＋18 全绿。

## Layout C 入库详情 U06（本地合并）

从 `master@07b2194` 开工，功能分支末笔 `47a64df`。先明细、后五项合计与确认；已入账无主操作，按资格纠错；审计置底并随确认刷新。未改 API、迁移、库存事务或出库。完整单测 683/683、构建通过、Token 新增 0；修复合列商品名称独立定位后，最终全量 E2E 261＋18、退出 0。[验收表与双宽截图索引](archive/acceptance/INBOUND_DETAIL_C_ACCEPTANCE.md)。

## 入库列表状态快捷筛选（本地合并）

从 `master@f267236` 开工，功能分支末笔 `77c74a9`。作废与撤销分开；114 张历史只读单仅计入全部。验证 683/683 单测，完整 E2E 259＋18 全绿、退出 0，构建通过，Token 新增 0。[验收表与截图索引](archive/acceptance/INBOUND_LIST_CHIPS_ACCEPTANCE.md)。不涉及出库、迁移或库存写入。

## Layout B 入库列表 U04/U05（2026-11-20，本地合并门禁通过）

起点 `master@9bc4ba7`；仅入库列表及详情定位，不含出库改版、B9 打印、迁移或历史回填。布局、四态、双宽与合并门禁见[入库列表验收表](archive/acceptance/INBOUND_LIST_B_ACCEPTANCE.md)。首轮主套件 252/256、另跑目录 18/18；四项分别三次单跑 11/12。`64a3cd3` 隔离丢响应重试的登录准备；最终同一命令主 256/256、目录 18/18、退出 0，原四项均通过。独跑观测到的 57 ms 超限保留在 AUDIT_FINDINGS，不把最终全量通过写成性能长尾已消除。

## 入库明细行与主数据下拉整改（2026-11-20，已合并本地 master）

`5b5947e468d106364fb4b210ed79d85d2cd03857` 合并 `codex/inbound-line-details`（`a72c6ff`）。商品、供应商、仓库的建档入口移入下拉底栏，包数与重量去掉步进箭头。主数据下拉按结果数显示分页，主动展开空输入时读取第一页 20 条。仅聚焦或渲染时不请求，首页按资料类型缓存 60 秒。触发例外已登记于 [DECISION_LOG](DECISION_LOG.md)，交互口径见 [UX_STANDARDS §12.9](UX_STANDARDS.md)。

合并前验收 **683/253+18/0**：完整测试 683/683，全站 E2E 主套件 253/253、目录套件 18/18，退出 0。构建通过，设计 token 新增违规 0。五行键盘录入在 `master@eba052c` 对照通过 3/3，整改版 `046267c` 通过 0/3，焦点修复后通过 3/3。浏览器复核五行合计 15 包、1.0000 吨。日志在 `wms-e2e-control` 工作树的 `.local/evidence/master-dropdown-20261120-133027/` 与 `.local/evidence/keyboard-focus-20261120-152325/`。

## 全站悬浮提示统一（2026-11-20，已合并本地 master）

Tooltip 批次完成。本地合并提交为 `6314fc63b3224f97c0c2f774b3dd7e0b2afb70f5`，功能分支末笔为 `d843f68`。业务说明支持悬停与键盘聚焦，表格全文只在溢出时提示，拖宽仍执行 50 ms 门槛。规范见 [VISUAL_SPEC 悬浮提示](VISUAL_SPEC.md#悬浮提示)，性能对照见[本批验收记录](archive/acceptance/HOVER_TOOLTIP_ACCEPTANCE.md)。

首轮全站主套件 239/242，目录套件未启动。入库、出库列表各失败一项：选区辅助只查单元格的直接文本子节点，包装后找不到文字；`6fe2824` 改为按后代文本实际位置拖选，保留文字选中且行不勾选的断言。第三项是入库删除首行：确认框缺少可定位的 DOM 锚点；补锚点后按钮虽在吸底栏上方，中心仍被删除图标的 Tooltip 盖住。`d843f68` 补锚点并在确认期间收起提示。

原三项及新增的 1280、1440 真实鼠标用例各连续通过三次（15/15）。合并前一次完整 `npm run test:e2e`：主套件 244/244、目录套件 18/18，0 失败、0 跳过，退出 0，耗时 31 分 13.88 秒。原始日志在 `wms-e2e-control` 工作树的 `.local/evidence/tooltip-confirm-20261120-103549/full.log`。

## 入库同商品多行、随货单号、复制单据（2026-11-19）

前置为入库明细表格化及迁移 030。迁移 031 保存随货单号和流水原行引用。确认逐行承接余额，更正按原行核验，撤销校验整单及后续库存动作。列表与详情可复制业务内容，登记页支持复制行、五行键盘录入与单处合计。验收覆盖随机库和 1280／1366／1440／2560 四档浏览器。完整 test 682/682。首轮全站 E2E 主套件 236/238，目录未运行。见 [本批验收表](archive/acceptance/INBOUND_PER_LINE_ACCEPTANCE.md)。

2026-11-19 完成。本地 `master` 以 `47aed42480f4a2c1d13dd91c011f1fc0c746d6d8` 合并通过隔离回归的 `a3f59ec`。全站 E2E 串行运行一次，主套件 238/238、目录套件 18/18，退出 0，耗时 29 分 52 秒。开发样本库备份已在临时库恢复核验，59 张表指纹一致。应用 031 后，58 张非迁移表共 22,561 行的原列指纹和原 30 条迁移记录均一致。使用临时合成库在项目预览端口 4173 登录核验了入库登记与列表。隔离运行、迁移及预览记录保存在 `wms-e2e-control` 工作树的 `.local/evidence/inbound-031-isolated-20261119-231500/`。

## B7c-1 工作台试点 U01 / U02（2026-11-18，已合并推送）

| 范围 | 结果 | 功能合并 |
|---|---|---|
| U01 共享侧栏、U02 工作台四指标；不含其他页面重构 | 展开/折叠 208/64px；四指标左对齐，双宽下长吨数同行。完整测试 652/652、构建通过、完整 E2E 243/243、设计 token 新增 0 | `0acbd244851db57006bc6970ba87f95132984b4a` |

详见[双宽 DOM 测量、截图与验收记录]()。本次只完成 U01/U02，不启动后续项。

## B8d 全栈审计 P1 修复（2026-11-18，已完成，用户验收通过）

仅指本次全栈审计 F01–F05，不含旧计划中同名的「B8d 小程序补页」。[修复与验收记录](./archive/acceptance/FULLSTACK_P1_ACCEPTANCE.md)逐项列出修前复现和修后验证。结果 **652/239/0**：完整测试 652/652，完整 E2E 239/239（主套件 221、目录套件 18），构建退出码 0。五笔修复以 `a13c3c41109abd151b044fc6e3504d094e498afb` 非快进合入并推送 `master`；收尾后停止，不开始 B7c-0。

## B8c 消息中心（2026-11-18，已完成，用户验收通过）

前置B8a/B8b已完成；起点master@49d94bf，分支codex/b8c-notifications。029 notifications/notification_scan_state、四接口、六类批量扫描/去重/恢复周期、已读/角标/90天受限清理、健康扫描状态及消息页面。规格OPS_PAGES_SPEC §9。用户批准五笔：①规格台账；②迁移契约/API；③扫描调度/清理/健康；④Web与专项；⑤完整验证及验收。结果 **646/238/0**；029已备份、指纹核验并应用开发样本库，通知生成/去重/解除/已读角标/受限清理冒烟通过。B8全部完成，收尾后停止，不开始B7c。

必须守住：只读业务源、扫码不参与库存、不新增frozen、盲盘未揭示不产生差异通知、通知清理不动业务/审计、同周期已读不重发；仅隔离合成库验证，1440/1280截图仅.local/evidence/b8c。既有两份文档用户修改保留且不混入本批提交。完整test 646/646、build exit 0；恢复背压兼容专项26/26；完整E2E 238/238（220+18），exit 0；消息页与扫描健康页1440/1280已复核，结果646/238/0。验收详情见 [B8C_ACCEPTANCE.md](archive/acceptance/B8C_ACCEPTANCE.md)。

## B8b 身份与个人中心（2026-11-17，已完成，用户验收通过）

前置B8a已完成；起点63b5ec8，分支codex/b8b-identity。028扩展owner/sessions，个人资料、会话列表撤销、改密全端失效、持久5次失败锁15分钟、PDA401重新认证。规格OPS_PAGES_SPEC §8；不做RBAC、多用户管理、找回密码、OAuth、B8c通知或全站改版。

功能实现按用户批准完成五笔：①规格台账；②迁移契约；③API安全回归；④Web/PDA衔接；⑤完整验证与验收。用户验收后另行授权应用028、开发样本库冒烟和合并推送。用户既有两份文档的未提交修改单独保留，不纳入B8b提交。

结果：**629/234/0**，test 629/629、完整E2E 234/234（216+18）、build exit 0；PDA构建/单测/lint通过，JVM 3/3、模拟器会话失效与队列保留2/2；个人中心1440/1280截图已复核。028已备份后应用127.0.0.1:3307/maozhi_dev_sample，55张原表的原有列数据指纹一致；显示名保存刷新、当前会话/到期时间、5次失败429和剩余时间均通过，SQL清锁后原密码登录200，密码哈希未变，52张无关表指纹一致。功能非快进合并并推送 `d1226525e26ecac31d8551cd1736581b7c795abc`，checkout/merge/push/远端核对exit均0；详见 [B8B_ACCEPTANCE.md](archive/acceptance/B8B_ACCEPTANCE.md)。收尾文档经codex分支非快进合并推送后停止；不进入B8c，未做实体设备/生产验收。

## B4e / B4g：已完成（2026-11-12，用户验收通过）

- **B4e 单据字段扩展：269/119/0**。test 269/269、完整 E2E 119/0、build exit 0，三项 exit 均为 0；单据类型默认值/筛选/导出、柜号、出库行合同号及行备注已完成。017 已备份后应用 3307 开发样本库，历史 NULL 展示、新建默认值与「全部」包含历史单的冒烟通过；已合并推送，merge `19022412fe9bd84844f9f559b51b6c8c2f8d7ade`。
- **B4g Web 清点工作台：276/120/0**。test 276/276、完整 E2E 120/0（主 111 + catalog 9）、build exit 0，三项 exit 均为 0；单条/候选/混合商品粘贴、商品归属、进度、撤销、带入实发与扫码清单导出已完成。验证与边界见 [OUTBOUND_FACT_SPEC.md §13](OUTBOUND_FACT_SPEC.md#13-b4g-实现与本地验证2026-11-12)。
- 018 已于本轮备份后应用 `127.0.0.1:3307/maozhi_dev_sample`，状态 `applied`；仅 `scan_facts` 结构变化，所有原有业务列数据指纹一致。备份、完整结构指纹及冒烟原始结果见 `.local/evidence/b4g-closeout/`。
- 018 应用后 API/数据库冒烟：`CK-20261112-001` 录入条码 `003A0050164`，商品 `002`，`source=manual`、`attribution=manual`；同单重复返回 422「已录入」。撤销后进度 1→0 包、300000→0 克，导出 1→0 行，原记录与审计保留、库存不变；冒烟计划保留，未确认出库。
- B4g 非快进合并 `9eeeb6705cf7b780b4938c60c90da8b6c6fa1c72`，合并与推送 exit 均为 0。上述全量验证为本批已验收结果，本次收尾仅执行迁移及冒烟；自动化与截图仅覆盖本地合成库、Chromium，不代表实体设备或生产验收。

## B4d：人工实发与发货 #1（2026-11-11）

人工实发、扫码预填/确认快照、发货 #1、扫码清单 XLSX、016 与扫码结束标记已实现并验证：test 263/263、build exit 0、E2E 117/117（主 108 + catalog 9）、Android `assembleDebug testDebugUnitTest lintDebug` exit 0。016 已备份后应用到 3307 开发样本库并完成结束扫码/新建发货冒烟；未连接生产、未做实体 PDA/小程序设备验收。验收见 [B4D_ACCEPTANCE.md](./archive/acceptance/B4D_ACCEPTANCE.md)。

裁定：同商品多行更正主键调整纳入 016；`frozen` 仅兼容历史记录且代码不再写入，确认仍兼容 `open/frozen`；结束扫码改写 `scan_closed_at` 且不改单据状态，重新扫码仅限 `open` 且无发货记录。历史时间回填来源及样本无历史 `frozen` 单据详见 B4D_ACCEPTANCE。B5c 多批/短关未实现；B4g 清点工作台已在后续批次完成，见本文顶部。

## B6c：三小步已完成（2026-11-11，用户验收通过）

B6c-1 失败留证、B6c-2 安全投影与时间线、B6c-3 页面与导出均已完成并通过用户验收。最终验证 **240/116/0**：test 240/240、完整 E2E 116/0、build exit 0；三项命令 exit 均为 0。015 已应用开发样本库；本轮按授权统一合并推送。

## B6c-3：操作记录页面与导出（2026-11-11，已完成，用户验收通过）

已完成页头导出、当前筛选统计、列表/对象时间线切换、近 7 天/类型/关键字/渠道/结果/危险操作筛选、URL 与保存视图、中文结果和危险标签、结构化详情及按需原始数据。复用 B6c-2 安全投影与诊断鉴权、B6b 异步导出，不新增迁移/索引/依赖。普通 XLSX 实测 100000 条、45.584 秒、重复 0；100001 条 422，过期视图 409，失败/取消无半文件。

本轮 test 240/240、build exit 0、完整 E2E 116/0（主 107 + catalog 9），三项 exit 均为 0。10 张 1440/1280 状态截图与原始证据见 [B6C_3_ACCEPTANCE.md](./archive/acceptance/B6C_3_ACCEPTANCE.md)。收尾分支 `codex/b6c-3-audit-page`，按授权统一合并推送；仅本地合成库与 Chromium，不代表实体/生产验收。

## B6c-2：安全查询、原始数据专用入口与时间线（2026-11-11，已完成，用户验收通过）

已实现两类记录的安全投影、结构化变化、登录 Web 专用 raw/trace JSON、按对象分页的时间线，入库/出库/盘点详情共用失败事件来源；旧 `/audit` 已收紧。没有新增迁移或索引，015 开发样本库页面冒烟完成。B6c-2 原开发分支 `codex/b6c-2-audit-projections`，随 B6c-3 统一收尾；统计条和页面收尾见本文 B6c-3。验收证据见 [B6C_2_ACCEPTANCE.md](./archive/acceptance/B6C_2_ACCEPTANCE.md)。

全量 test 238/238、最终审计边界补测 11/11、build exit 0、完整 E2E 114/0（主 105 + catalog 9），命令 exit 均为 0。前两轮 E2E 分别有旧定位冲突与一次 61ms 拖拽长任务，修正定位、保留性能门槛后完整复跑通过；原始失败与复核日志均保留。仅 Chromium 和本地数据验证；大窗口查询扫描成本及诊断边界替身测试的限制见验收记录。

## B6c-1：操作记录留证基础（2026-11-11，用户验收通过，已合并推送）

已按批准范围澄清规格、增加 015_audit_attempts，并实现业务/鉴权/输入/批量逐单失败留证。成功事件与业务同事务；失败在回滚后独立保存，提交结果不确定记「结果待核实」。渠道来自验证后的会话或固定路由，输入摘要只存白名单，嵌套对象与 JSON 字符串递归脱敏。迁移先做 EXPLAIN，非空证据表在任何 DDL 前拒绝 down。

已验收基线 test 227/227、build exit 0、完整 E2E 113/0（主 104 + catalog 9），三项 exit 均为 0。015 已在备份和独立恢复校验后应用开发样本库 3307；迁移只增加尝试表与扩展成功记录表，旧数据指纹一致。样本 422 一条、确认重放两次仍只有一条成功事件；页面可见性在 B6c-2 代码完成后补验。分支规范为 `codex/b6c-1-audit-attempts`，非快进合并 `c9311d8455214ebb188dfe30e5926073be9319a8`，远端 master 同值，push exit 0。原始证据见 [B6C_1_ACCEPTANCE.md](./archive/acceptance/B6C_1_ACCEPTANCE.md)。

## 体验修复 A/B（2026-11-11，已完成，用户验收通过）

A 批以 `0d8d293` 合并、推送 master。B 批已完成错误分类、业务文案、本机草稿/离开保护与提交锁，通过用户验收，并以 `19ebad05a092f0ec7a8e47d8a832e62381697a97` 非快进合并、推送 master，远端 HEAD 核对一致，push exit 0。本批无迁移，不改生产/开发样本库；B6c 当前进度见本文顶部。

B 批最终验证 **212/113/0**：test 212/212、build exit 0、完整 E2E 113/0（主 104 + catalog 9），三项 exit 均为 0。Web 禁止词 50 → 0；连点、超时重试、回车连发、双击确认均只产生 1 条记录或操作。仅 Chromium，截图与原始输出见 [WEB_UX_B_ACCEPTANCE.md](./archive/acceptance/WEB_UX_B_ACCEPTANCE.md)，不代表其他浏览器、设备或生产验收。

### 体验修复遗留项

- 排序结果绘制 p95 579ms（请求仅 10.6ms），瓶颈在前端渲染，待 React Profiler 定位。本轮登记，未实施性能优化。

## B6a-num 编码补充批（2026-11-10，已完成，用户验收通过）

最终验证 **208/86/0**：test 208/208、完整 E2E 86/0（主 77 + catalog 9）、build exit 0，三项 exit 均为 0。014 已备份后应用本机 3307 开发样本库；新客户 C00001、新仓库 W01、新入库 RK-20261110-001 冒烟通过，旧编码和库存不变。样本库无 RK/CK 四位序号旧号：样本原号打开与独立测试库四位号兼容分别验证，不混写数据来源。详见文末本批记录及 [B6A_NUM_ACCEPTANCE.md](./archive/acceptance/B6A_NUM_ACCEPTANCE.md) §5；体验修复批、B6c、B10 未开始。

## B6b 公共交互（2026-11-10，已完成，用户验收通过）

- Step 1–4 已按确认完成：默认 50/四档分页、身份/页面/schema 隔离视图、严格参数；入/出库商品反查；详情三入口与逐单批量撤销；两种导出 schema、三种范围、XLSX/CSV、10 万行上限及重放/失败完整性。
- Step 5 补入/出库高级查询抽屉、条件 tag/URL、Esc 焦点返回；修复非可撤销记录被误禁选而无法导出的问题，批量撤销仍只接收符合条件的单据。表格浅色选中不新增边框；1440/1280 全部四态页面宽度相等，表格矩形变化 0px。
- 最终验证 **200/84/0**：test 200/200、完整 E2E 84/0（主 75 + catalog 9）、build exit 0，三项命令 exit 均为 0。已完成历史单可选、三态排序、列宽拖拽和服务端列偏好；完整套件在追加排序修复 `f88cee3` 后通过，未用定向结果替代。
- 013_list_preferences 已于 2026-11-10 应用本机 3307 开发样本库，备份、前后结构/数据指纹与登录→拖宽→刷新冒烟通过；清缓存也能从服务端恢复。仅新增偏好表，原结构与业务数据不变；没有生产连接变更。详情见 [B6B_ACCEPTANCE](./archive/acceptance/B6B_ACCEPTANCE.md) §12。
- 每类 1 万主单/10 万有效明细，普通列表与商品反查、并发 1/5、冷/热各 30 次。普通列表并发 1 达标；反查与并发 5 有超阈值项，用户确认不阻塞本批。详细 p95、接口/SQL 时间、原始样本及库存导出 EXPLAIN 见 [B6B_ACCEPTANCE](./archive/acceptance/B6B_ACCEPTANCE.md)。未新增性能索引或改写查询。
- 已消除“商品 130”证据歧义：Step 2 为开发样本库出库 `130`，33 单/34 有效行/1532 包/463.7705 吨；Step 4 为随机合成库入库 `WL-P000130`，1 单/2 行/2 包/0.6000 吨。打印规格独立提交；B6c 和后续批次未开始。

### 遗留与后续

- **B6b-perf**：反查翻页约 850–900ms（完整原值见验收 p95 表）；库存 10 万行导出深分页约 62s，SQL 等待约 93%。先做 EXPLAIN 与单查询基准再决定优化；本轮不实施。
- 并发 5 为压力场景，单用户以并发 1 为准；保留并发 1 的反查超标，不以压力口径掩盖。
- 跨浏览器恢复仅验证独立 Chromium context 与新登录会话，Firefox/WebKit 未覆盖。

## B6a 主数据与单据快照（2026-11-10，代码、012 开发库应用及本地自动化验收完成）

商品来源/库存资格按逐商品报告映射；主数据可维护并有四类进行中引用停用守卫；新增 party_contacts、车辆归一化与单据快照。012 已应用至本机 3307 开发样本库，旧业务日期和历史快照保持 NULL，非空库拒绝回退。本轮复跑：`npm run test` 179/179，`npm run build` exit 0，`npm run test:e2e` 66/0（主套件57、catalog套件9）。代码与本地自动化完成不代表实体设备或生产验收；详细证据见 [B6A_ACCEPTANCE.md](./archive/acceptance/B6A_ACCEPTANCE.md)。不包含 UI-2、B5b/B5c、打印或工作台。

## B4a 边界修补（2026-11-08，代码与本地验证完成，待用户验收）

- 范围仅 R1/R2/R3/R5/R6；R4 报表性能、R7/R8 PDA、R9 Android 测试更新、B3c、打印均不在本轮。以下覆盖早期主数据 CRUD 与出库编辑描述，验收状态以 [ACCEPTANCE](./archive/acceptance/ACCEPTANCE.md) 顶部为准。
- R1：本地 `open` 计划只允许修改车号/备注，不写明细行，行 ID 保留；已下发或已有事实仍可安全改表头。原客户、仓库、单号不可更换；旧客户端可以原样回传明细。明细变更返回 `409 PLAN_LINES_IMMUTABLE`，含用户确认的提示。沿用修订号/摘要、行锁、审计与命令幂等；冻结、终态、历史源单不可编辑。
- 作废边界保持 B2a：提示同时说明已下发/已扫计划当前不能直接作废；B4a 不新增撤回、丢弃离线队列或放宽作废规则。
- R2：用户已确认商品仅由 ERP 维护，Web 明示“商品由 ERP 维护，此处只读”；商品新增、编辑、启停 API 均拒绝。列表和选择器只返回 `erp-product`；入/出库建单均检查 ERP 来源。原有 `app`/`sku-spec` 资料保留，不清理、不改来源；仓库/客户/供应商保留维护入口。**（已废弃：B6a 起商品改由本系统维护，只读限制移除，见 MASTER_DATA_SPEC §2 与 DECISION_LOG）**
- R3：四类主数据统一 `{items,total,page,pageSize}`；默认 20、最大 200，服务端编码/名称搜索、稳定编码排序，取消 500 条截断；精确编码 GET 支持已选项回显（停用可回显、不可新选）。入库、出库和盘点仓库选择器接入分页查询。盘点商品范围沿用其专用 ERP 查询接口。
- R5：计划重量上限按**每行 1000 吨**，整数克、100 克精度；创建输入与明细输出共用同一契约，Web 最大值同步。单据总量仍按多行求和，不把每行上限误用于整单。
- R6：业务类型映射使用 `Map`；`constructor`/`__proto__` 回退未分类，保留原文并标记不可验证，按中低风险处理。
- 迁移：新增 `010_outbound_memo`，仅为 `outbound_orders` 增加可空 `memo VARCHAR(500)`，无回填。已先备份并恢复校验，再应用到本机 **127.0.0.1:3307 / maozhi_dev_sample**；35 张业务表原有列指纹不变。证据见 [迁移记录](../.local/evidence/b4a-migration-1794149745233.json)。010 未完成时拒绝启动 API；非空备注禁止 down，禁止通过回退删除备注。
- 验证分层：API/浏览器使用随机隔离 MySQL 测试库；开发库只做备份、010 和读取冒烟。离线时序使用保存原始 JSON 的协议模拟器加真实 Web 编辑，不代表实体 PDA 验收；本轮不运行 Android 验证。生成 OpenAPI 同步当前注册契约（包括之前仅更新源码的接口），不据此扩大功能完成范围。

## B3c 周转率与库龄（2026-11-09，代码完成；周转率冷首屏未达性能目标）

- 范围：仅 Web/API 两张只读派生报表及现有 XLSX 通道；复用 B3b 的 ERP 来源、同一只读快照、对账行和“不可验证”原因。无迁移、不改库存入账或移动端。屏幕/API/XLSX 共用字段与合计定义，显示公式、分母、日期、水位和数据口径。
- D6 期间：默认上海自然日“本月 1 日至昨日”；可选“上月”（完整自然月）、“近 30 天”（截至昨日的 30 个完整日）、自定义含首末日。选到今天标“未完结”，今天不计入完整日 D 或确定指标；若本月 1 日当天使默认 D=0，则明确显示空期间，不暗换上月。最大查询范围沿用 B3b 的 367 天。
- D6 计算：每日 Q(d) 取可验证的日终 ERP 吨数；无流水日沿用前一日日终余额并仍计入 D。净出库 O 只含出库确认与撤销，M=ΣQ(d)/D，次数=O/M，天数=D×M/O；汇总重新计算比率。所有有效库存变化（含人工/导入调整、盘点回写）进入 Q(d)，不进入 O。页面和导出标“本期含调整 N 笔、含盘点回写 M 次”；调整按人工/导入流水行计，盘点按操作 ID 去重（历史无 ID 以流水 ID 计），未知类型另列诊断。报告说明写明调减/盘亏可降低分母、使周转率偏高。未知日/断链不补零或缩短 D；零分母、无出库等按 REPORT_SPEC 显示。
- D7 库龄：同截止日/水位按已入账顺序重放吨数 FIFO，分 0–30 / 31–90 / 91–180 / 181–365 / >365 天及“无法归龄”；不按吨数反推包数。入库撤销若原层已被出库耗用，相关仓品剩余余额整体转“无法归龄”，不回填原层或重写既有出库层分配；新单据继续由 B2a 下游依赖检查阻断该撤销，保守分支处理历史/异常证据。可证归零后从可靠新层恢复估算。
- 库龄查询另带与周转一致的本期起止日，用于两页逐仓品显示同一格式的调整/盘点回写笔数；截止日独立决定 FIFO 余额水位。选到今天时报告标“未完结”，本期计数截止昨日。
- 独立只读 SQL 核日终结转、ΣQ、净出库、调整/盘点笔数、收发存等式及“五档+无法归龄=同水位吨数”；缺锚点/断链只报告未知。验收提供可手算逐日库存（含无流水日）、部分 FIFO 耗用、入/出库补偿夹具；逐字段比屏幕/API/XLSX，覆盖无出库、零日均、无法归龄及今日未完结。10k 有效流水在隔离测试库实测冷/热首屏、翻页和全量导出耗时；冷档含该报表首次查询/索引读取，不手工预热，但夹具写入可能触及 MySQL 缓冲池。首屏按冷档与 <1.5s 比较，实测超标如实记录。测试、构建、E2E 与浏览器验证分层记录，生产/实体设备不在本批验收；数字及限制见 [ACCEPTANCE](./archive/acceptance/ACCEPTANCE.md)。

## B3b 出入库明细与月度汇总（2026-11-08，已实现/本地验证，待验收）

- 用户已确认 [REPORT_SPEC](REPORT_SPEC.md) 的 D1–D5；D6周转率/D7库龄留B3c。开工基线 `e37083c79dd81465aa84367f5a0bb2d00502d879`；本轮只做Web/API报表及复用XLSX，不改变库存、目录、单据状态或移动端协议。
- 日期：历史读取原流水JSON的create_time，按上海本地原文解释并常驻“时间未核实”；不对导入created_at加8小时。新操作读取inventory_operations.created_at（UTC）转上海日。筛选为起日含/末日次日不含，缺日期单列诊断；业务日期/制单时间独立保留，不冒充入账日。
- 粒度与字段：erp-product仓库×商品×月份；历史inbound/outbound与新confirm/reverse归收发，撤销在发生月记负量；check/stocktake.post归盘点、stock.adjust归人工、import归导入、未知原文归未分类调整。包数/整数克独立精确累计，软删排除但计数保留。确认单数按单号去重、撤销按operation_id计数，不跨商品合计；无关联证据用null。
- 每页对账：期初+入库−出库±调整=期末，另列差额/原因；净入库不含调整。历史前后值取原JSON，新操作取结构化before/after。只用已观察的边界余额并与导入原stock快照、末流水/当前stock交叉验证；断点覆盖区间不可验证，未知不补零、不造期初调整。跨月份余额不相加，包含未知单元的总边界也是null。
- 读取与权限：GET `/api/v1/web/reports/details|monthly`；source固定erp-product，fromDay/toDay、warehouse/product、page/pageSize、sortBy/direction严格校验。明细movement=all/inbound/outbound，仅过滤明细；对账仍含同仓品日期范围全部变动，月报非all方向422。READ ONLY REPEATABLE READ，最大367天；PDA/小程序403，all来源/混源/总计参数422。响应items/total/viewToken/rowTokens/report，report含水位、时间/软删/未知诊断和对账行。
- XLSX复用B1b-2单任务/三范围/取消/失败原子发布。共同字段定义保证屏幕/文件一致，附sheet“收发存对账”固定全部筛选区间；选中/当前页主sheet只计其发生额。查询视图变化409拒绝陈旧导出；1000行流式写、2000行投影，不整体读入10万事实。无新增依赖；OpenAPI只更新声明源码，生成物按约定另批。
- 迁移/回退：**无010迁移，无历史回填**。回退本批commit可移除只读报表入口/路由，不回退009，不触碰已完成/进行中盘点及库存事务。保留既有XLSX文件生命周期，不把报表回退变成删除业务记录。
- 未决项/实测边界：正式上线的不可变T0与水位登记仍未具备，历史时区未核实；不能把当前样本导出时刻声明为正式T0。无映射的141个SPEC商品仍不参与报表。完整性只对有证据的范围认证；首屏/翻页U目标及非单调时间10万行排序性能尚未达成/未测。原始SQL、性能、截图和全回归见ACCEPTANCE，生产未验。


## B3a Web 盘点闭环（2026-11-08，已验收）

- 范围：选仓/可选ERP商品范围→生成固定快照→逐行实盘→差异预览→人工原因确认→库存回写；另有列表、详情、作废、常驻进行中入口。B2b更正已后置，PDA盘点/报表/打印未实施；未新增依赖。打印仍依赖积木配置。
- 状态机已确认：创建即 `counting`；仅允许 `counting→completed` 或 `counting→voided`。完成或作废释放暂停；进行中只有作废可提前释放，没有手动/超时解锁。作废不改库存、不写库存流水，快照/实盘/原号保留；不重新开放终态。
- 009新增 `stocktakes` 头（仓库/范围/固定时间/hash/流水水位/revision）、`stocktake_snapshots`（ERP商品、固定包数/DECIMAL吨数，UPDATE/DELETE拒绝触发器）、`stocktake_readings`（初始NULL、行revision、操作者/时间）、`stocktake_windows`（窗口历史及唯一active_warehouse）。原31业务表行指纹不变，历史115入库/415出库不回填。
- 范围：默认全仓有效ERP库存；指定最多100个ERP商品时，无库存也生成0快照。未录为NULL，不等于0；包数与实重独立录入，不扫码、不按统一件重换算。库存软删键碰撞禁止覆盖。盘点号 `PD-日期-UUID片段` 仅为本批追溯号，不扩展RK/CK配置功能。
- 持久暂停按仓库生效，入库确认/出库确认/手工调整/B2a撤销均经同一库存写守卫返回409并给盘点号/详情路径；其他仓照常，PDA离线扫码/事实补传/冻结照常。全局库存writer只在短事务持有，万行回写时他仓确认可能短暂等待，实测时延见ACCEPTANCE。
- 开始：writer锁→校验仓库/窗口→头与窗口→INSERT SELECT快照→hash/count→NULL实盘行→审计→幂等。录入：头行锁→幂等重放→counting/行revision→保存实盘→头revision递增→审计/幂等。回写：writer→头→相关未入账出库行锁（首次一致性读之前）→幂等重放→窗口/预览/token/人工ACK复验→操作→按商品锁库存并每500行批写库存及流水→终态/窗口释放→审计/幂等→统一COMMIT。
- 回写基准仅固定快照：预览验证仓库流水水位、逐格余额和全仓新出现库存格；异常409禁止覆盖。差异=实盘−快照，正负分量独立；零差异也人工完成但不制造0流水。全部步骤失败整体ROLLBACK，快照/原输入/窗口保留。同键同正文重放；异键已终态409。前后包吨、operation_type=stocktake.post、operation_id及原因可追溯。
- 未入账：列出快照后新建待确认入库，及新建/修改/收到补传/冻结的本地未确认出库；入库登记量，出库计划量和已扫量分列，单号可直达。默认409；人工勾选“按快照时点口径回写”表示实盘排除后续收发，完整清单/token/原因/operationId额外记审计。新单/修改/补传改变预览token，旧勾选失效。不是短装超发/差异放行，不自动确认这些单据。
- Web接口均需同源会话：GET/POST `/stocktakes`；GET `/stocktakes/options/products`、`/:id`、`/:id/lines`、`/:id/preview`；PUT `/:id/lines/:product`；POST `/:id/post`、`/:id/void`。写操作UUID幂等键；实盘body `{expectedRevision,actual:{packages,weightGrams}}`，回写 `{expectedToken,reason,acknowledgeSnapshotBasis}`，作废 `{expectedRevision,reason}`；外部整数克、库内DECIMAL(12,4)。GET列表/行默认20、上限200。
- 错误：空原因/契约422；移动通道403；`WAREHOUSE_STOCKTAKE_PAUSED / STOCKTAKE_CLOSED / STOCKTAKE_INCOMPLETE / STOCKTAKE_STOCK_DRIFT / STALE_READING / STALE_STOCKTAKE_PREVIEW / UNPOSTED_DOCUMENTS_REQUIRE_ACK / STOCKTAKE_POSTING_INVALID`等业务冲突409。失败抽屉保留输入，可原键重试；预览变更须显式刷新并重新勾选。
- 本地009已备份→新库恢复32表指纹比对→恢复副本up/down/up→非空拒绝down→开发库up；全部只用3307。新表全空才down；非空保留历史、禁用新入口并前向修复。存在进行中窗口时绝不能直接退回不识别暂停的旧写服务。DDL中断保留applying/reverting，检查真实结构再恢复，不盲重跑或重seed。
- 验证分档：API与浏览器E2E、万行合成库SQL与性能、1440/1280截图、本地样本迁移恢复；数值与原始日志见ACCEPTANCE。本批没有实体设备或生产验收。OpenAPI仅更新声明源码，生成物按约定另批，不混本提交。

## B2a阶段安排记录（2026-11-08；当前以顶部B3a状态为准）

- B2a用户已确认：撤销只纠正误确认，不含实物退货；作废仅限未入账。终态分别为`cancelled`/`voided`，原单/原流水/原号保留，原号不复用，不重新开放扫码。退货独立排期，B2b更正、盘点、统计、打印不进入本批。实现与证据见本文件下方B2a节及ACCEPTANCE，较早“待确认”记录以本节为准。

- B2a开工基线：`3e0d31325718d9fd096ad81c4e14c9bea9b2fe32`（已确认排期文档），之前代码基线为`7502d14f530d0cf92da206adbb6cfacd4af50ae3`。B1a、B1c-1/2、B1b-1/2已按对应批次验收；不扩大为生产或未测设备验收。下文较早批次记录保留当时状态，本节优先。
- 业务前提固定：入库仅包数/总吨数；库存/单据/报表只认ERP商品。手动上传的sku.txt是按需更新的全量扫码目录快照，事实绑定本地同步版本；PDA现场全程离线新扫，仅补传/刷新联网。RK-/CK-各自前缀；差异放行本轮不做。
- **B1b-3打印：已延后，依赖积木报表配置，未完成。** 不排在下一批，不部署积木服务、不以HTML/CSS或新A4模板复刻旧版式。已完成的XLSX字段schema不负责生成打印版式。
- 以后打印实现固定为：打印模板配置表（积木地址、报表ID、token、参数名、格式）→服务端代理调用积木导出PDF→单据按钮下载；模板包含入库单、出库单、出库套打三类。token只在服务端保密保存，不传前端或写日志/仓库；此轮只记录设计，不创建表/接口/按钮。
- 打印验收使用旧ERP与新代理输出的同一单号、同一参数PDF，固定纸张与渲染条件叠图核对；页数/文字/位置/合计须一致，差异必须说明并解决，不能以DOM或XLSX字段对照代替。需提供地址、三个报表ID、token、各模板参数名/值示例及旧PDF；配置未到不影响下列批次。

### 原排期记录：B2a及后续候选（B2b现已后置，B3a先行）

| 顺序/批次 | 范围与依赖 | 可量化验收及证据（B2a实测见ACCEPTANCE；其余为计划） |
| --- | --- | --- |
| 1 / B2a 单据撤销与作废 | 优先修复误确认后的恢复路径；依赖B1a确认操作/前后值/审计。只做本地新单可验证的撤销确认与未入账作废，不同时做字段更正、盘点或实物退货。 | 原确认delta与补偿delta相加为0；20个同键并发仅1笔补偿；逐写入阶段失败后单据/库存/流水/审计/幂等均0残留。下游依赖、库存不足、历史只读、PDA/小程序越权全部拒绝且库不变；给原始E2E、SQL与1440/关键1280截图。 |
| 2 / B2b 关联更正 | 依赖B2a补偿与终态保护。未确认单按版本校验编辑；已确认单保留原单/原流水，新增可追溯的更正关系与显式确认，不原地重写历史。已扫码出库的作废/更正需单独处理事实及晚到队列。 | 原单/已扫UUID正文重量版本指纹变化0；新旧单号各自唯一、关系可双向追溯；重复/并发更正只生效1次，故障无半套更正；屏幕可比较变更前后。E2E、事实指纹SQL、库存净变化SQL及双宽度关键截图。 |
| 3 / B3a Web盘点闭环 | 依赖B1a调整事务与B2纠错链；ERP仓库/商品快照→实盘包数和总吨数→差异→Web明确回写。PDA盘点扫码不自动加入本批，扫码目录不充当库存。 | 差异=实盘−快照，已批准回写delta与流水/库存逐格一致；重复回写只1次；盘中有变动必须提示并阻止旧差异直接覆盖，拒绝时0写入。覆盖零差异/盘盈/盘亏/并发/失败恢复；1万行分页不截断，SQL全量对账、E2E及1440/1280截图。 |
| 4 / B3b 基础统计：出入库明细、月度汇总 | 依赖B2/B3a确定确认、补偿、调整和盘点事件口径；复用列表/导出基础。单据明细与库存流水分别核对，不拿单据创建日期冒充库存入账日期。 | 每仓ERP商品：期初+期间全部有效delta=期末，包数/整数克差异均0；入库/出库/补偿/调整/盘点分列，软删排除量单列。月末/跨日/重复/未知类型用例；屏幕与XLSX逐字段差异0、10万行末条命中；SQL、E2E、性能原始输出及截图。 |
| 5 / B3c 派生统计：周转率、库龄 | 依赖B3b可对账的基础台账，且须先确认分母/时间窗/耗用规则。历史不足时显示“不可计算/待核实”及覆盖率，不静默套FIFO或用SPEC日期推算。 | 人工可核算边界夹具与SQL结果一致；零库存/零出库不出现Infinity/NaN；库龄分段与可归龄ERP余额合计差异0，未能归龄量独立列示；冻结截止日重算一致。逐字段XLSX比对、SQL、E2E、耗时及截图。 |

选择依据：B2a业务价值在于纠错且写库风险最高，先稳定补偿依据，才能安全扩展更正与盘点；报表后做可避免把状态/补偿规则固化两遍。B3b先交可直接对账的两报表，B3c再处理更依赖历史证据和业务定义的两报表。以上批次名细化旧B2/B3，不把旧矩阵同编号的其他U/N项目自动纳入。

### B2a已确认安全边界

- 撤销用于“误确认”的账务纠错，不自动代表实物退货。原确认/流水不删除，以关联原操作ID的反向补偿入账；撤销后保留明确终态，不能直接退回可重复确认/继续扫码的状态。改数量/商品的更正留B2b。
- 不能把余额足够当成无依赖：按同仓ERP商品关联后续出入库、调整、盘点及已有补偿检查；缺少可靠逐批消耗关系时不推测FIFO，先阻止自动撤销并展示阻断记录。记录理由和前后值；库存/审计/幂等继续同事务。
- 115张历史入库、415张历史出库保持原状态和只读约束，不猜测原确认操作。历史纠错若确实需要，须先补齐原操作与下游证据并单列验收，不能宣称本批已经支持所有历史撤销。
- 未确认作废先限于可证无库存动作的本地单；有事实、已下发PDA或队列状态不明的出库单，不以“服务端目前0事实”推断安全作废。这部分留B2b明确收妥/晚到事实规则，任何已扫事实不得删除或静默丢弃。PDA和小程序均不获得库存写权限。

### 后续队列与输入清单

- 五批之后建议：系统配置（字典/参数白名单）→个人中心与在线会话（同一身份模块）→消息中心。三者分别独立交付；配置不能任意改写状态机，在线展示自己的设备会话，消息只接已定义业务事件。主数据字段、首页、库存流水下钻及既有U体验欠账仍保留矩阵，不因本安排消失，也不塞进B2a。
- 备份/恢复不降为可选：每次改变库存生命周期或做迁移前，运行既有隔离备份恢复核验，行数/重量/事实指纹100%一致；失败即停止该批数据升级。原库不覆盖。通用备份恢复产品化缺口仍单独保留。
- B2a前提已确认：仅误确认，实物退货独立；历史只读、后续库存动作阻断，不放宽为余额够扣即可。已入账不得作废，终态不得重开或复用原号。
- B2b前需确认：已扫出库更正允许改哪些字段，实物已离场/仍在场如何区分，晚到离线事实如何归档；建议事实不搬单、不重写、数量更正不伪造扫码事实。
- B3a已确认并按本轮执行：按仓库暂停库存确认/调整/撤销，PDA扫码补传不暂停；完成或作废释放。未入账收发需显式快照口径确认；B2b更正继续后置。
- B3b/B3c前需确认：业务日期、历史状态/流水类型含义、期初完整性；周转率按包数或吨数、平均库存算法及零分母；库龄起算点、耗用规则和分段。先列旧实现与候选公式对照，不默认它们天然正确；证据缺失不编造历史。
- 打印输入可后给：积木地址、入库/出库/套打三个报表ID、服务端token、各参数名/值示例、格式/纸张、同单号旧PDF（建议每类覆盖单页/跨页/特殊字符各1例）。不需要为本安排提供生产写权限或新服务。

执行方式：以下为B2a时的安排记录；当前只做获确认的B3a，一个可回滚提交，交付原始测试/SQL/截图后停下。每批保留原始记录；无新业务数据时可回退代码/安全空表迁移，已有补偿/盘点/更正数据时须保留兼容读取，禁用入口或前向修复，不靠down删除历史。性能验收复用B1b本机/临时库条件，列表目标首屏p95<1.5s、翻页<500ms；未达标单列，不宣称通过。

## B2a 单据误确认撤销与未入账作废

- 入库：`pending→confirmed→cancelled`，或`pending→voided`；posting_state分别`pending/confirmed/reversed/voided`。出库：原`open→frozen→confirmed`不变，仅增加`confirmed→cancelled`、无事实/无下发风险`open→voided`。不建立重开、删单、退货、更正或跨单级联接口。
- 新增Web专用`GET /{inbound,outbound}/:id/lifecycle`预览，返回`action/allowed/token/blockers/lines/originalOperationId/closure`；`POST .../:id/reverse`及`.../:id/void`接受严格`{reason,expectedToken}`与UUID幂等键。PDA/小程序403；空原因422；非法转换/依赖/证据不足/库存不足/预览过期均409，明确原因。
- 原确认操作须唯一且逐项流水能与原单数量/实重核对；入库还校验confirmation_operation_id。补偿以原流水delta取负，原流水不修改。`journal_cell_sequence`按仓/ERP商品/有效标记/递增ID查后续动作，不用毫秒时间排序或推测FIFO；余额与原确认后值不符也拒绝。
- 写事务顺序：全局库存写锁→单据行锁→幂等重放→重算预览及依赖→新增inventory_operations→逐商品锁库存并写库存/stock_journal→单据终态→document_closures→operation_log→idempotent_commands→提交。每个商品锁按编码顺序；失败全部回滚，原键可重试，异正文同键拒绝。
- 008新增`document_closures`，原确认/补偿操作各唯一外键，入库/出库真实FK二选一；添加reverse操作类型与入库终态CHECK，不回填历史状态。`outbound_plan_exposures`迁移前计划标`pre-migration-unknown`；所有PDA计划列表/详情（含旧/outbound别名）在响应前记`pda-read`，与作废共用库存写锁。先下发则作废阻断，先作废则PDA收到终态；丢响应也按已下发处理。
- 出库作废另查事实、冻结和交接清单，不把服务端0事实等同现场无队列。已下发/已扫/冻结/交接不明作废留B2b。终态旧UUID同正文可重放已收事实，新事实明确PLAN_CLOSED并保留客户端冲突；PDA APK/小程序未修改，不宣称本轮实体设备验收。
- 迁移演练及本机3307样本up已执行：30表备份恢复指纹一致，原29业务表升级前后一致，115/415张历史单原状态不变；当前真实样本事实0，另用非空隔离事实验证正文/重量/版本不变。空库down/up可执行；任一受影响业务表非空在DDL前拒绝down。008应用不完整时拒绝启动写服务。
- 回滚：尚无新终态/补偿时可撤回代码但保留008结构；全空库才允许008 down。已有新业务数据时必须保留终态契约/只读显示/旧事实幂等入口，禁用终结按钮及写路由后前向修复；不得直接回退到会把新终态当可操作单据的旧包，更不能down或删除补偿。原备份只恢复新库核对，不覆盖现库。
- OpenAPI本批仅更新声明源码，生成物仍按独立提交约定留后续；无新增依赖，业务端仅Web新增操作。E2E/SQL/截图及未完成项以ACCEPTANCE本批表为准。

## B1b-1 四个 Web 列表与只读分页（2026-11-08，保留原批次记录）

- 用户批准 B1b 分三批、每批一个 commit 后停下：本批仅入库/出库/库存/日志统一查询、分页、列设置、布局与读接口；B1b-2 导出、B1b-3 打印未开始。不改 PDA/小程序、库存确认/调整、目录版本化或 B2 撤销。
- 前端使用 `components/BusinessList`、`features/web-lists` 共用 QueryFilter/ProTable/四态与返回上下文；旧详情仅接入安全的列表返回链接，创建/确认/调整成功额外失效新列表缓存，命令正文和幂等键不改。包数/吨数优先显示、单号/商品与操作固定，页面不通过隐藏溢出来掩盖内容。
- 新增 `GET /api/v1/web/lists/{inbound,outbound,stock,audit}`，返回 `items,total,page,pageSize,viewToken`；库存另有字面量 `source=erp-product` 和同筛选范围全分页 `subtotal`。列表项为轻量摘要，不传包级事实或日志大 JSON。`viewToken` 仅为本次响应摘要，不承诺跨请求数据库快照或导出能力。
- 入库支持单号、上海时区登记日、原始 nullable status/statusMissing、postingState、供应商、仓库；出库支持单号、建单日、原始状态、客户、仓库、车牌；库存支持 ERP 商品/仓库；日志支持时间、action、target、traceId。日志表没有独立结果码，不猜测“成功/失败”；如需失败请求检索另行建模，不改历史审计。
- `GET /web/lists/{inbound,outbound}/statuses` 返回有效单据的原始状态选项；`GET /web/lists/audit/:id` 按需读取 beforeJson/afterJson。全部仅 Web 会话；匿名 401、PDA/小程序 403、非法参数 422 `VALIDATION_ERROR`、日志不存在 404 `NOT_FOUND`。
- 所有查询严格白名单；分页20/50/100/200、页号1..100000、每个文本最多200字符；排序字段枚举且以主键稳定兜底。日期统一转 UTC，LIKE 转义通配符并参数化。拒绝未知字段、all、多来源和总计参数；响应逐行 ERP 字面量验证，校验失败不展示旧数字。
- 计数/页面/摘要在同一个 REPEATABLE READ 只读业务事务中查询；入库按页批量聚合有效明细，出库计划和事实分别分组，避免 JOIN 相乘；事实重量来自 scan_facts，不依赖当前扫码目录。未归属库存仅调用原诊断日志。旧 `/stock`、`/outbound`、`/scan/*`、`/audit` 和移动契约保持不变。
- 本批不建008：万级临时数据实测现有 inbound_created 排序索引及主数据主键 eq_ref 可用；日志仍有 filesort，但10k读模型p95为12.71ms。没有证据支持本批加索引/迁移；更大规模或新查询形态需重新 EXPLAIN。回滚仅 revert 本批提交，不执行 down、不改历史数据。
- 验证使用3307随机临时库和合成夹具，行数/精度/状态/ERP守卫与旧契约一起回归；生产构建浏览器30次计时与截图见 ACCEPTANCE。列表E2E复用临时库专用会话，原登录UI测试/限流保留。无新增依赖；OpenAPI只改源码声明，生成物按原约定独立提交，不混本批。

## B1c-2 PDA 离线目录与交接（2026-11-08，保留原批次记录）

- 四组验收：①离线新扫、重启落盘、刷新失败继续扫；②版本事实回传、混版冻结/确认、版本差异提示；③旧队列完整交接、批量确认和发布门禁；④迁移中断后旧 APK 可恢复。仅本批范围，不进入 B1b/B2。
- Room 1→2 只加本地版本/条目/head、事实上下文旁表和持久交接清单；不改旧 facts、plans、catalog、submissions。旧缓存作为未校验 v1 保留；首次完整同步核验后启用版本化。SHA 协议为排序后的 `[barcode,sourceSpec,weightGrams]` JSON，下载期间发布新版本不会混页。
- 新事实本地原子写 UUID/正文与上下文；既存事实正文不重序列化、不改版本/重量/摘要。无可靠 ERP 键的旧记录由 Web 按原单明确选行，禁止模糊映射和跨单绑定；同批超过 100 条分段幂等提交，失败保留已完成的绑定及剩余可见记录。
- `POST /scan/handoffs` 登记 deviceId/appVersion/expectedCount/manifestSha/catalogVersion/catalogSha/previousSessionHashes；`POST /scan/handoffs/:id/records` 每次最多 3 条原 JSON/原 SHA/本机状态；`GET` 分页返回收妥结果与不可变 context。PDA 通道与 X-Device-Id 校验；全部沿用会话认证，不能由 PDA 确认交接、出库或调整。
- Web `/catalog/handoffs` 总览、`/:id` 明细、`/:id/bind`（每次最多 100 UUID）、`/:id/clients`（人工核实设备归属）、`/:id/confirm`。修改记审计；清单头/事实原文重试必须相同；已封存清单允许完全相同原记录重传，不能增加/覆盖。未收妥/正文不符/未归属/旧请求水位变化均阻止确认。
- 发布门禁以 `outstandingClientsSql` 的未核验客户端水位 + 未确认交接清单 + 缺 context 的历史事实为准，叠加原有发布开关/候选完整性/base 校验。确认水位不删除旧活动，后来旧请求重新阻断。服务端无法证明从未联网设备的队列情况，必须保留人工设备范围确认；本轮未打开样本库发布开关。
- 错误包括 `HANDOFF_INCOMPLETE / HANDOFF_CLIENT_CHANGED / HANDOFF_DEVICE_MISMATCH / HANDOFF_CONTEXT_SEALED / HANDOFF_SEALED / IDEMPOTENCY_CONFLICT`；422 表单/契约失败、403 通道不符、409 业务冲突。异常事实与网络失败均不清队列；一条真正冲突不妨碍其他合法事实补传。
- 007 新增三张交接表，非空拒绝 down；006 只读目录契约保留。Room 成功升级后只能向前修复；仅中断且未提交的迁移可以启动旧 APK，已在 M71 实测，不推广为成功迁移后任意降级保证。
- 未决/未测：141 SPEC ↔ 428 ERP 仍无全局映射；未做真实作业队列切换、厂商扫码枪/功能键、跨天弱网或生产。M71 初查无本项目包；隔离合成旧队列 60（待传 55、失败 5，丢响应 2 是其中子集）；75bdbbee 已排除。OpenAPI 仅更新源码，生成物仍留独立提交。

日期：2026-11-07。来源：用户本轮指令优先于只读交接包中的旧技术/审批建议。

## B1c-1 目录版本化（2026-11-08，保留原批次记录）

- A 方案：006 建立完整版本/条目、单行 head、不可变 fact context 与旧协议活动门禁。Web `/catalog` 提供全量 txt 上传、固定基线差异、整版发布、历史与刷新后候选恢复；未修改 PDA/小程序、B1b/B2。
- 同一规范化 content hash 匹配任一完整版本，默认返回 `duplicate=true`、`matchedVersionId`、`message=与第 N 版内容一致`，版本数不增加。显式二次确认携 `rebuildOfVersionId`，后端核对内容一致才创建后继候选；不设 hash 全局 UNIQUE。
- `scan_catalog_v1_archive` 封存原行并有三种 DML 拒绝触发器；`scan_catalog` 是固定 v1、不可更新的视图。006 后 seed 只写版本表。启动须检查 006 applied 和视图不可更新，失败拒绝启动。
- 发布须同时满足：`CATALOG_PUBLISH_ENABLED=true`、006 applied、所有事实有 context、head/base 未变、候选完整，以及 `SELECT COUNT(*) FROM catalog_client_activity WHERE legacy_requests>0 OR queue_verified=0` 为 0。任一不符返回 409 `CATALOG_PUBLISH_BLOCKED` 或基线/完整性错误，页面常驻原因。开关默认关闭；服务器无法推断断网设备队列，B1c-2 交接前不能因为零请求就开启。没有清零/绕过接口。
- 旧 `/scan/catalog` 固定 v1，旧 PDA 请求/正文持久计入门禁。新 manifest/固定版本分页及 `schemaVersion=2` 事实上下文已提供。服务端接受合法历史版，包括过去七天以前的记录；当前版改重/移除只提示。冻结/确认按 `scan_facts.weight_tonnes` 与 context 中 ERP 行累计，原 digest 投影不变。
- 本地样本已有目录原样封存，不使用最新 txt 覆盖旧值。v1 来源记录 `legacy-db` 数据库快照；不冒称原始上传文件。新上传原字节、SHA、原 kg 随完整候选同库保存。新规格直接存目录条目，不创建 ERP 商品、不建立 141↔428 全局映射。
- 上传/发布接口仅 Web 同源 Cookie，PDA/小程序均 403。新版读取仅 Web/PDA；旧数组契约不改。空文件表示零条快照，坏文件整版 422；最多 5 MiB / 100000 有效行。失败保持输入与原幂等键，掉响应查询上传结果，已提交不再次发布。
- 实际 SQL/恢复/测试与截图见 `ACCEPTANCE.md`。B1c-2 仍须实现本地目录原子切换、离线事实 envelope、冲突队列与设备交接；本轮 HTTP 驱动不是实体设备验收。

## 范围与决策

当前增量状态以本文开头“B1b-1 四个 Web 列表与只读分页”及 `ACCEPTANCE.md` 最新验收节为准；较早批次记录保留为实施历史。

B1c-1 的已执行计划见 [B1C1_IMPLEMENTATION_PLAN.md](./archive/plans/B1C1_IMPLEMENTATION_PLAN.md)：仅目录版本化服务端与 Web 上传，已完成本地实现与验证；PDA 留 B1c-2，列表壳/导出/打印留 B1b。计划保留离线本地同步版本与历史事实接收规则，并明确旧设备交接门禁。

单用户模块化单体，无租户、组织权限、角色矩阵、多级审批。Web 一次确认出库。
Web 使用官方 Ant Design Pro v6.0.3 工程结构、Umi Max、ProLayout、ProForm、ProTable 和 ProDescriptions；后端使用 Express 5 + TypeScript + Zod；原生微信小程序 + Vant；Kotlin + Room + WorkManager。
开发库使用本地隔离 MySQL 8；迁移脚本提供 up/down，业务 SQL 不使用 SQLite 专有语法。测试为每轮创建并销毁的临时 MySQL 库，必要时可使用内存级测试替身，但不连接生产。
重量使用 MySQL DECIMAL(12,4) 吨，接口继续使用整数克，转换不经过浮点舍入。
包数与总吨数独立；内部整数克、100g 精度，API 返回整数克；展示吨四位小数。
PDA 队列事实不可变且固定 UUID；离线保存、重试同一正文；服务端验证目录实重与来源。
冻结校验 revision + SHA-256 摘要，冻结不写库存。Web 确认在单事务中扣库存、记流水、审计及幂等结果。

## 阶段与验收

- [x] 阅读交接资料、截图、实重记录和旧字段；记录设计取舍。
- [x] 建工程与共享契约、隔离数据库。
- [x] 登录、分页出库列表/详情、扫码接收/冻结、Web 确认。
- [x] PDA 离线队列与补传；小程序只读查询实现。
- [x] 安全/幂等/重开/库存边界测试；Web 与 Android 构建/界面验证；备份恢复演练。
- [ ] 微信开发者工具与真机渲染验收、物理扫码枪/功能键和长时间弱网验收（不以模拟测试代替）。

### 第二阶段（代码完成，浏览器模拟验收通过）

- [x] 商品、仓库、客户、供应商主数据列表、新增、改名和启停。
- [x] 入库列表、详情和登记；包数与该商品本次总吨数分开录入，确认时原子增加库存并记流水、审计和幂等结果。
- [x] 待扫码出库计划新建、编辑；编辑携带 revision/digest，已有事实或冻结后拒绝修改，创建/编辑不预占库存。
- [x] Web 同源身份、PDA/小程序访问边界与业务 HTTP 契约测试。
- [x] TypeScript/生产构建、API 测试和 Playwright 浏览器 E2E；详细边界见 `docs/ACCEPTANCE.md`。

第二阶段规则仍待现场确认：入库单当前只支持一次确认，不支持撤销/更正；重复入库需要使用新单号。主数据提供启停，不物理删除；已建单据保留名称快照。若这些规则与现场操作冲突，应先完善反向流水/更正模型再上线使用。
后续阶段：手工实重/CSV、日志查询完善；再做旧数据只读对账、硬件和生产上线验收。

## 尚未确定的业务与保守处理

1. 真实条码目录、版本和实重已从 `sku.txt` 只读解析：9018 条包级条码、141 条规格；商品目录使用独立 `SPEC-001` 至 `SPEC-141`，重量从 kg 以十进制转换为 `DECIMAL(12,4)` 吨，不从条码推算。
2. 缺重现场称量、短装/超发及差异容差：本阶段不开放，数量或计划重量不一致禁止冻结。
3. 多设备占用与 claim TTL：单用户先按持久化事实唯一约束和乐观版本保护，不假定设备独占。
4. ERP 单据状态和库存流水类型原样保留在来源字段（例如 `audited`、`submit`、`inbound`、`outbound`、`check`、`import`）；当前 API 展示层对未知值采用原文回退，不把它们语义映射为 `open/frozen/confirmed`。
5. 旧 SCHEMA_WMS 字段表模板未展开；只能从残留 COLUMN_NAME 判断字段，正式适配前须重新只读导出。
6. ERP 商品 428 行全部保留原 code；141 条 `sku.txt` 规格是独立的条码目录商品，两套商品不建立关系，原因是没有可靠映射键。生产样本中的软删行全部导入并以 `source_del_flag=1` 标记，不参与当前业务查询；孤立历史明细保留原 product/order code 和来源 JSON，不修生产历史数据。
7. 样本 seed 只在空的隔离 MySQL 8 开发库执行，已有身份或数据时拒绝覆盖；生产快照只读导出不进入 Git。单据编号、未知状态/流水类型的业务含义、ERP 商品与条码目录关系仍待现场确认。

## 兼容与回滚

保留 order_no、warehouse_code、product_code、qty 与 decimal(12,4) 吨的含义，旧 bigint ID 在适配中以字符串传输。
保留历史 del_flag 与业务单据/流水，不把生产 12 用户/4 角色带成新权限体系。
新 API /api/v1；旧 /api/scan 与 /api/outbound/order 在后续显式适配，不声称已兼容。
先读旧快照并逐单对账，确认包数和吨数分别一致后才设计切换；不双写、不自动覆盖。
所有现阶段变更限新目录。停止新服务即可退出本地试用；生产切换与不可逆数据操作须另行批准。

## B1a 第 1 提交：RK/CK 取号与原文回退（2026-11-08）

本提交仅实现取号和现有 Web 状态/流水展示；第 2 提交双来源分组、第 3 提交确认/审核/调整事务均待用户验收后放行。B1b 查询壳、响应式重构、导出/打印 schema 未开始。

### 四个风险的决定与理由

1. **首次计数器**：按北京时间业务日、固定 RK/CK 前缀扫描两类单据中完整匹配的数字尾号，用 `BigInt` 找最大值，补零位数不同也参与；含软删号。无法完整解析的历史号不猜、不改、不忽略其占用：最终候选仍按原字符串查询两类单据，已存在立即报 `NUMBERING_COLLISION`。超出 8 位容量明确阻断，不溢出截断、不反复猜号。不会把旧号重新编号。
2. **调宽/调窄**：宽度只影响补零，计数器不重置。配置保存、旧请求建单、新自动建单均先获取已有 `app_meta.identity` 事务锁，再处理规则/计数器/单据，统一锁序。保存配置在锁内验证版本、下一号碰撞和宽度容量；冲突 409 并保留原规则，前端保留已填宽度。已有号码不改。当前单用户少量写入沿用已有全局写锁，避免引入另一套锁序；并发吞吐不是本提交优化目标。
3. **旧请求兼容**：`receiptNo`/`orderNo` 由必填改为可选。省略时自动取号；显式提供时保留原号（沿用既有 trim 校验），查重失败仍返回既有重复号错误，不偷偷替换。成功/冲突响应含 `Deprecation` 和 `X-Document-Number-Mode: legacy-preserved`；暂不设删除兼容入口日期。编辑可省略或原样回传旧号，试图修改则 `DOCUMENT_NUMBER_IMMUTABLE`。因此缓存旧前端、脚本和 PDA/小程序只读响应不会突然失效。
4. **审核/撤销归属**：入库审核/明确确认归 B1a 第 3 提交（正向库存、前后值、原因、流水与审计事务）；撤销审核、作废、更正归 B2（补偿流水及后续出库依赖检查）。B1b 仅共同能力，不处理状态流转。本提交不改变当前入库登记即确认行为，也不将历史状态强制变为本地枚举。

### API 变更

全部沿用 `/api/v1` 信封和身份校验。新增入口仅 Web Cookie 会话；PUT/POST 继续要求允许的 Origin 和 UUID `Idempotency-Key`。不向 PDA 或小程序开放配置写入。

| 端点 | 请求/响应变化 | 失败及兼容 |
| --- | --- | --- |
| `GET /document-numbering` | 两规则：kind、prefix、width、version、dateKey、timeZone、preview、previewError；默认宽度 4；不写表、不占号 | 预览冲突/超限返回 preview=null 及原因；最终号只认创建成功响应 |
| `PUT /document-numbering/:kind` | kind=inbound/outbound；正文 width=2..8、expectedVersion；响应更新后规则；幂等键重放返回原结果 | `NUMBERING_COLLISION`、`NUMBER_SEQUENCE_EXHAUSTED`、`NUMBERING_VERSION_CONFLICT` 为 409；非法字段/种类为 422；成功写配置审计 |
| `POST /inbound` | receiptNo 可选；响应保留 receiptNo，增加原始 nullable status；旧缓存幂等结果缺 status 时为 null | 旧指定重复号 `RECEIPT_NO_EXISTS`；自动号、库存、流水、审计、幂等结果同事务 |
| `POST /outbound` | orderNo 可选；响应 orderNo 不变 | 旧指定重复号 `DUPLICATE_ORDER_NO`；不预占库存；自动号与单据同事务 |
| `PATCH /outbound/:id` | plan.orderNo 可省略或原样回传；仍要求 revision/digest | 改号 409 `DOCUMENT_NUMBER_IMMUTABLE`；其他编辑规则不改 |
| `GET /inbound`、`GET /inbound/:id` | 返回库内原始 status；null 为未记录 | 不用“已入库”硬编码覆盖历史状态；不改历史库值 |
| `GET /stock/journal?limit=20` | limit 1..100；id、type、warehouseCode、productCode、packagesDelta、weightDeltaGrams、createdAt | 只读、排除软删；历史 type 含 null 原样返回，仅无 source_id 的本地流水按明确入/出库外键标记；不添加查询壳和合计 |

`StatusTag` 对未知字符串用中性灰原文（包括 `constructor` 等原型属性名）；null 显示“未记录”，空串显示“空值”。未确认含义的 submit/check/import 不强行翻译；未知状态不画本地三步流程、不开放确认按钮。`JournalTypeTag` 同样保留未知原文。

### 调用点核查（不是直接删字段）

| 调用点 | 本提交处理 |
| --- | --- |
| `apps/web/src/features/inbound/editor.tsx`、`use-create-receipt.ts` | 去手填输入；创建省略 receiptNo；同一未离开表单的同正文重试保留幂等键 |
| `apps/web/src/features/outbound/editor.tsx`、`use-create-plan.ts`、`use-update-plan.ts` | 新建省略 orderNo；编辑显示只读原号；不改变返回号字段；创建同正文重试保留键 |
| `packages/contracts/src/inbound.ts`、`outbound-plan.ts`，API create/plans/controllers | 可选旧字段、原号兼容/查重、弃用响应头、编辑保号；旧入库幂等结果可解析 |
| `apps/api/tests/inbound.test.ts`、`plans.test.ts`、`business-http.test.ts` | 保留手填调用作为旧协议回归；新增 numbering 测试覆盖现代自动号及旧协议 |
| `tests/e2e/outbound.spec.ts`、`numbering.spec.ts`、`retry-numbering.spec.ts` | 自动号/保号、配置碰撞/四态、丢响应后的同键重试；不再依赖手填号 |
| `scripts/e2e-api.ts`、`scripts/e2e-numbering-fixtures.ts` | 修正既有错误的 seedDemo 导入到 seed-test；仅白名单临时库注入未知状态/碰撞场景 |
| `scripts/setup-demo.ts`、`setup-sample.ts`、`apps/api/src/db/seed-history.ts` | 样本走历史导入 SQL，保留原号，不调用自动取号；本轮不改 |
| `apps/api/src/openapi.ts`、`scripts/openapi.ts`、`docs/api/*` | 生成契约更新可选字段和新增入口，响应仍有原单号 |
| `apps/pda/app/src/main/java/cn/maozhi/wms/pda/ui/PlanScreen.kt`、`ScanScreen.kt` | 仅读 orderNo，响应不改，未修改 PDA |
| `apps/miniapp/pages/outbound/index.wxml`、`pages/detail/index.wxml` 与请求服务 | 仅读 orderNo，无建单调用，不改小程序；既有真实请求契约测试继续跑 |
| 可能缓存的旧 Web / 外部本地脚本 | 保留旧字段路径、原响应字段、旧幂等正文；通过响应头提示升级，不静默拒绝所有旧请求 |

### 004 迁移与回滚

- 新增 `document_number_rules(kind,sequence_width,version)` 和 `document_number_counters(kind,date_key,last_sequence)`；主键、种类/宽度 CHECK、规则外键；不修改 001–003，不导入默认行，不碰历史单据/库存数据。
- 日期采用 `Asia/Shanghai`。预览只读；配置首次保存或自动建单才建立规则；当天首次自动取号才建立计数器。提交失败计数器也回滚，已提交号不复用。
- 开发升级命令为 `npx tsx scripts/mysql/migrate.ts up`，连接验证限定本机 3307 白名单库；不运行生产迁移，不运行种子覆盖。
- down 必须经 `migrateDown` 执行，停服务后才允许空表回退；规则或计数器任一非空即拒绝，不删数据。非空时只回退整套 Web/API 代码，保留 004 表及编号记录，不手工执行 DROP 脚本。
- 应用回退到上一提交时，新旧 Web/API 要成套切换；旧 API 不具备自动号，因此不能只退 API 而保留新表单。没有新增业务 feature flag，不宣称可一键关闭。
- 本提交未承诺跨刷新/关闭页面后的草稿恢复；页面内丢响应重试已保留同键同正文。持久草稿属于后续批次。

## B1a 第 2 提交：双来源不合计（2026-11-08）

> 历史记录：下述多入口设计已被本文件末尾“用途隔离修正”取代；不得再作为当前业务口径。原守卫和兼容机制保留。

- 分组依据是 `master_products.source_kind`：`erp-product` 为 ERP 历史商品，`sku-spec` 为 SPEC 条码目录商品；不按名称、编码前缀、库存记录是否有 source_id 推断来源。两套商品不建立映射。
- `app`、`test`、未知来源以及缺失主数据的库存归入 `unclassified`，保留明细及原始来源，**不提供小计**。有效库存不因商品停用而消失；来源关联保留停用/软删商品的来源信息，库存及流水本身的 `source_del_flag=1` 始终排除。
- 新 Web 只调用 `GET /api/v1/stock/by-source?source=...` 与 `/stock/by-source/journal?source=...&limit=20`；source 必填且只允许上述三个值，遗漏、all、多值、额外 total 参数均 422。新入口只允许 Web 会话。
- 响应 `source/items/subtotal` 仅属一个来源；逐行 source 必须与响应 source 一致，未归属 subtotal=null。契约严格拒绝额外 total 字段和混源行。库存小计由同一读取事务内的 SQL 生成，返回整数克；不累计 scan_catalog 重量。
- 页面没有“全部”选项、总计字段、跨来源选择或 reduce 合计路径。每次只挂载一个来源面板；缓存键包含来源，切换时不沿用上一个来源数据；错源响应停止展示。流水也随来源切换，无流水合计。
- `/stock` 原始数组契约与 `/stock/journal` 原接口保持不变。小程序仅调用出库查询，PDA 调用扫码计划/目录/事实，均未修改；测试仍验证三渠道读取旧 stock 的响应一致。新的查询代码不调整业务确认事务。
- 当前没有报表页面或报表端点；本轮验证可供后续报表使用的单来源契约，不声称四类报表已完成。后续报表必须使用来源必填的查询，不得接回旧无来源数组做汇总。
- 未知状态标签增加“状态待识别”文字，入/出库详情常驻说明原值、不能判断的含义和核对原单的下一步；出库确认继续禁用，不通过 tooltip 隐藏关键说明。
- 浏览器回归发现 Umi MFSU 缓存旧工作区契约导出；仅将 `@wms/contracts` 从第三方依赖预编译排除，随源码编译，防止新增契约在开发环境为 undefined；不更换框架或依赖。
- 不新增迁移、不改历史数据。回滚顺序为先回退独立 OpenAPI 生成物提交，再回退本批 Web/API/契约；旧查询可恢复，已有库存、商品、流水和 004 编号表不变。

### 可执行证据与数学边界

SQL：[`scripts/sql/verify-stock-sources.sql`](../scripts/sql/verify-stock-sources.sql)。命令 `npx tsx scripts/verify-stock-sources.ts` 仅以 READ ONLY 事务读取固定的本机 3307 样本库；`npx tsx --test apps/api/tests/stock-source.test.ts` 在独立临时库执行相同 SQL 并自动清理。

真实样本 SPEC 只有目录、没有库存，因此 ERP+0 必然等于 ERP；不能伪造“不等式”或把目录重量当库存。真实输出保存 `.local/evidence/b1a2-sample-sql-output.txt`。隔离夹具同时设置非零 ERP/SPEC，SQL 比较小计、明细和最近流水的所有包数/吨数候选值，E2E 再比对实际 DOM；同时验证界面请求均含来源。数值巧合相等不能替代来源链路证据。

源码、测试与说明为一个业务提交；`docs/api/openapi.json`、`docs/api/ENDPOINTS.md` 在独立生成物提交中。第 3 提交确认/审核/调整事务和 B1b 仍未执行。

## 用途隔离修正（2026-11-08）

- 已确认：`sku.txt` 是条码→规格+实重的扫码目录，不是库存。库存与单据只认 `source_kind='erp-product'` 的 ERP 商品；`sku-spec` 只属于 B1c 条码目录页面，本轮不开发该页、不建立猜测映射。
- 本次仅纠正库存展示：删除 SPEC/未归属页签、表格分支及占位，固定请求 ERP 库存/流水，保留未知状态说明和旧 `/stock` 契约；不扩大到建单、确认、调整事务重构。
- 保留现有 API 的来源参数守卫及严格响应校验：拒绝缺省/all/多来源/总计参数、混源或附加总计响应。兼容查询能力不是非 ERP 业务库存入口；后续报表也只能采用 ERP 口径。
- 未归属有效库存行只以 `stock.unclassified_detected` 结构化警告记录行数，不返回用户提示字段或业务数据；同一数据库对象的行数不变不重复刷日志，进程重启或行数变化后可重新记录。没有数据写入或自动归类。
- E2E 合成作业商品仅在独立临时测试库标记为 ERP，使出库确认后的库存回归继续覆盖唯一 ERP 视图；非 ERP 异常夹具仅验证排除与防混源，不代表第二套库存。
- 无迁移、依赖、API 契约或 OpenAPI 生成物变化；回滚本次提交即可恢复代码，原始库存/单据/目录数据不变。B1a 第 3 提交、B1b 和 B1c 未执行。

## B1c 条码目录版本化设计边界（2026-11-08，仅文档）

- 业务已确认：用户按需上传 `sku.txt`，每次为有效条码全量快照；消失仅表示移出当前目录（C10修订，旧“视为已出库”措辞撤销），无失效审批；目录只供扫码查规格/实重，不作为库存、单据或报表的数据集，不自动扣库存。库存/单据只认 ERP 商品，扫码产生的不可变实重事实仍供出库核对。
- 排期建议：旧 PDA 本地版本/导入/云更新属于 P，作为独立 B1c（U-06/DD-15），在 B1a 第 3 提交确认事务稳定后、现场常态作业前完成；不依赖 B1b 导出/打印 schema。本轮只设计，未创建迁移、API 或页面。
- 设计选择：完整不可变版本/条目 + 单行活动指针，整版校验后原子发布；事实独立保留版本、当时规格/实重和原 ERP 明细行归属。目录发布不更改单据版本/revision/digest；同一原单可以先用本地 v1 离线扫码、补目录并完整刷新后用 v2 继续，冻结/确认/对账不回查活动目录。
- 最新版与离线边界（已定）：最新版是 PDA 上次完整同步的本地目录版本，不是服务端此刻活动版；本地同步版本 + 服务端接受历史版本事实。常态断网解析/取重/成功落盘，联网按原 UUID/正文回传；当前版改重/删码只提示，不改事实、不拒收、不拦冻结。目录相关仅版本不存在/被撤销等数据异常拒绝并进可见冲突队列，不静默丢弃；不以版本年龄或离线时长拒绝合法事实。迁移仍清点旧队列，但日常接收不受预登记名单限制。
- 尚无可靠的全局 SPEC↔ERP 映射，不建立推测关系；新扫码建议使用原出库单显式 ERP 作业行（单行可默认、多行须选择）。旧事实若无法精确唯一绑定原 ERP 行，列迁移异常，保留记录并阻止开启 B1c 发布；不猜测补值、不重建单据。现场选错行的防错效果须实体 PDA 验收。
- v1 迁移待实施：先备份/恢复与事实/冻结摘要对账，封存原 v1、增加 context、解耦读取，再升级 PDA/登记旧队列，最后开放上传；旧 UUID/正文/hash/重量和 frozen 摘要保持。出现 v2 事实后不得回退只懂 v1 的代码或执行删除版本的 down，需保留兼容链路；目录纠错以新版本发布历史内容，不能重算已扫重量。
- 验收门禁与未决能力：U-06 保留场景 A 的原单混版/删码后冻结确认；场景 B 明确第一段全程断网扫 3 包→回传→上传新目录→刷新→继续离线扫，并含新版先发布再回传旧版事实及失败注入，均尚未执行。错误已接受事实的更正流程、全局商品关系维护不在本批自动实现；离线新扫已确定，不再列为待放宽约束。N-02 只剩额外通用辅助录入候选，不再把条码目录上传标成 N。


## B1a 第 3 提交：确认入账与库存调整（2026-11-08）

范围仅为正向入库确认、出库确认流水证据、ERP 库存调整。B2 撤销/作废/更正、B1b 查询壳/响应式重构/导出打印 schema、B1c 目录版本化均不实施；已批准的离线目录设计不变。

### 状态、事务与历史兼容

- 新入库 `pending → confirmed`：创建只保存单头/明细、创建审计和创建幂等结果；显式确认才增加库存。`posting_state` 区分 `legacy/pending/confirmed`，`confirmation_operation_id` 指向本次操作。没有编辑/撤销/作废入口。
- 出库仍为 `open → frozen → confirmed`；扫码/冻结不扣库。本次确认沿用旧 `confirm:用户名:幂等键` 以及原请求 hash/响应重放规则，补写前后值和操作标识。原 `source_id` 非空的 ERP 历史单据禁止再次确认。
- 锁顺序：`app_meta.identity FOR UPDATE`（沿用单用户串行写锁）→ 单据行 `FOR UPDATE` → 主数据共享锁 → 按商品编码排序锁本仓有效库存行。库存调整没有单据锁，锁同一库存格；不同单据共用同一商品库存，不修改原单据明细。
- 同一连接/事务内：检查幂等重放与状态 → 新建 `inventory_operations` → 库存前值/边界校验 → 写库存及含前后值的 `stock_journal` → 更新单据状态（调整无单据状态）→ `operation_log` → `idempotent_commands` → COMMIT。任意异常 ROLLBACK；不在事务外预占幂等键，不吞异常后继续写。
- 同键同规范化请求返回原结果；不同单据/不同正文使用同一作用域的键返回 `IDEMPOTENCY_CONFLICT`。调整前值必须等于请求 `expected`，过期返回 `STALE_STOCK`；重放优先于前值检查。前端失败保持正文/键和已填字段；库存刷新须由用户明确操作，不自动用新前值重提调整。
- 新库存写入只允许有效 `erp-product`。包数与重量独立，不设统一件重；重量按 100 克精度在 API 整数克与 MySQL DECIMAL(12,4) 吨间转换，负库存/溢出均拒绝。调整不是某单据的“修正”，其原因、前后值及操作 ID 可独立追溯。
- 115 张历史入库单原状态 `audited/submit` 不映射、不猜测已入账标记；新增 `posting_state` 默认 `legacy`，保留旧状态、库存和单据为只读，防止重复入账。旧本地创建即入账的入库同样归 `legacy`。415 张历史出库原状态也不回填。未知状态继续原文提示。
- 历史流水从原 `source_row_json` 提取原前后值，保留原流水类型；`evidenceKind=source-snapshot`、`operationId=source_id` 是历史定位，不冒充新事务 UUID。新流水 `evidenceKind=transaction`，操作 ID 指向操作记录；旧本地若从未保存前后值则明确 `legacy-unrecorded`，不反推历史。真实样本 828 条快照完整且 delta 全部一致。

### API 增量（接口仍为整数克）

| 端点 | 请求 | 响应/行为 |
|---|---|---|
| `POST /inbound` | 原创建字段和 Idempotency-Key；兼容原 receiptNo | `status=pending, postingState=pending, confirmationOperationId=null`；不入账。旧缓存 Web 应刷新以取得确认入口，不能再把创建成功当入账 |
| `POST /inbound/:id/confirm` | 严格空对象 `{}` + UUID Idempotency-Key | 入库详情；`confirmed` 和 `confirmationOperationId`；重复原键返回原结果 |
| `POST /outbound/:id/confirm` | 原 revision/digest + UUID Idempotency-Key | 原详情契约不变；新流水/审计含操作标识 |
| `POST /stock/adjustments` | warehouseCode/productCode、packagesDelta、weightDeltaGrams、expected:{packages,weightGrams}、reason（trim 后非空且≤500）+ UUID Idempotency-Key | operationId、operationType=stock.adjust、仓库/商品/原因、before/after（包数/整数克） |
| `/stock/journal`、`/stock/by-source/journal` | 原查询参数不变 | 增加 before/after、operationId、operationType、reason、evidenceKind；历史类型不枚举改写，新增字段可空/有兼容默认值 |

错误：422 `VALIDATION_ERROR`（含空原因/两个 delta 都为零/非法精度）；409 `INSUFFICIENT_STOCK`、`STOCK_OVERFLOW`、`STALE_STOCK`、`IDEMPOTENCY_CONFLICT`、`ALREADY_CONFIRMED`、`LEGACY_RECEIPT/LEGACY_ORDER`、`PRODUCT_NOT_INVENTORY`；出库保留 `NOT_FROZEN/STALE_PLAN/DIGEST_MISMATCH`。三个写入口均限 Web 同源 Cookie 会话；PDA/小程序一律 403，无效身份 401。`/stock` 旧数组与防 all/多来源/total 守卫不变。

### 迁移、验证与未做项

- 新增 005 up/down：操作表、入库 posting_state/确认操作引用、流水前后值及操作外键；新事务流水 CHECK 保证非空且 after-before=delta。001–004 不修改。
- 3307 本地样本库已先备份再 up；历史状态/库存/原流水/审计/幂等指纹一致。空表可 down/up；操作、入库或流水任一非空则 down 拒绝，不能靠删除历史数据绕过。完整回退说明见 `FOUNDATION_MIGRATION.md`。
- 故障注入只在随机 `maozhi_test_*` 库使用 MySQL AFTER trigger；业务 API 没有测试开关或故障请求头。原始结果和可复跑命令见 `ACCEPTANCE.md`。
- 来源新增/全局商品映射仍是未决能力：本轮没有把 `app` 或 `sku-spec` 自动改成 ERP，也未改主数据模型。真实商品使用原 ERP 主数据；测试合成商品显式标注为 ERP 用于单一库存流程。
- 本轮只提交源码/迁移/测试/说明；OpenAPI 生成源码已更新，`docs/api` 生成物留独立提交，未混入本提交。没有新增依赖、修改生产配置或访问生产/3306/warehouse。

## B1b-2：四列表 XLSX 导出（2026-11-08）

- 最新授权以 XLSX 为主，允许一个服务端依赖；覆盖先前“本批仅CSV”的方案。本批只做Web入库/出库/ERP库存/操作日志导出，不做CSV、打印、PDA/小程序导出，不改库存/目录逻辑，无表结构迁移。
- 字段权威：`packages/contracts/src/list-display.ts` 定义中文标题、类型、XLSX宽度与显示；BusinessList传实际可见列顺序，操作按钮/选择框不作为数据字段。文件每行对应列表一条记录，不把明细展开成更多行；未知状态原文回退一致，软删与ERP用途边界复用原列表查询。
- 范围：all=同筛选全部记录；page=当前页；selected=同筛选内跨页选择且沿当前排序。每种先显示数量。页面viewToken和已选rowToken校验防旧视图误导出；变化返回明确错误，刷新核对后再生成，不静默更换选择。
- 快照：先以RR只读事务读取当前页/总数/库存小计，验证viewToken，再在同一连接里按稳定排序+唯一键分页1000条。总数和库存小计只在该快照复用，不缓存给别的请求；页面HTTP仍严格拒绝额外字段。按整数克BigInt累计本次范围，文件末行和生成面板展示同一合计；只合计导出的数字列，不合计扫码目录。
- 数值：XLSX包数写number、吨数number+`0.0000`、日期Date+`yyyy/mm/dd hh:mm:ss`（上海墙上时间），单号/编码写string以保留前导零并防公式注入。超过Excel精度/单元格容量明确失败，不截断或静默失真。
- 发布：ExcelJS流式逐行commit、关闭共享字符串；`.part`→完成/哈希/大小校验→原子改名→持久化ready→开放下载。失败或取消删除本任务部分文件并禁止下载；下载再次核对大小/SHA。任务JSON、XLSX仅放忽略的`.local/exports/<database>/`，没有用户可控路径，下载须Web Cookie身份。
- 任务：UUID requestId+请求hash，同键同正文复用任务/文件，异正文409；单进程每库一活动任务，第二任务409 `EXPORT_BUSY`。状态running/ready/failed/cancelled；页面可关闭非模态抽屉继续查询，sessionStorage保存任务ID，任务明确标页别、范围、创建时间。失败保留输入；下载在新标签处理错误，不替换原列表。
- 生命周期：文件24小时过期；启动或新建任务时清理过期产物。启动将运行中任务标为 `EXPORT_INTERRUPTED` 并清理半成品，不继续不同快照。审计记录generated/failed/cancelled（generated表示完成生成，之后取消仍可另有cancelled）；日志导出自身审计在读取快照结束后写入，不污染本次数据集。
- 限制透明：单任务最多100万记录、5分钟；选中最多5000条，超过时引导使用全部筛选结果；出口JSON上限6MiB覆盖最长合法选择正文。CSV为可选未实现。批次超限、空范围、视图变化都明确失败，不生成截断文件。

| 端点（统一前缀 `/api/v1`） | 请求 | 返回/错误 |
| --- | --- | --- |
| POST `/web/exports` | requestId UUID、kind(inbound/outbound/stock/audit)、scope(all/page/selected)、原列表query字符串字典、columns、viewToken、selected[{id,token}] | 202任务；422字段/列非法、409 EXPORT_BUSY/IDEMPOTENCY_CONFLICT |
| GET `/web/exports/active` | 无 | 活动任务或null，刷新/丢响应时找回 |
| GET `/web/exports/:id` | UUID | state/processed/total/columns/totals/preview前20/createdAt/expiresAt/error/errorCode/sha256/bytes/elapsedMs/requestHash；404 EXPORT_EXPIRED |
| POST `/web/exports/:id/cancel` | UUID | 标记取消请求，任务完成清理后变cancelled；已ready保持ready |
| GET `/web/exports/:id/download` | UUID | 完整XLSX附件；409 EXPORT_NOT_READY/EXPORT_FILE_MISSING；认证401、移动端或跨源写入403 |

异步任务错误码还包括 `EXPORT_VIEW_CHANGED/EXPORT_EMPTY/EXPORT_TOO_LARGE/EXPORT_TIMEOUT/EXPORT_CANCELLED/EXPORT_PRECISION/EXPORT_CELL_TOO_LONG/EXPORT_FAILED/EXPORT_INTERRUPTED`。接口已返回202后失败，通过任务errorCode展示，不伪造为成功下载。

依赖：ExcelJS 4.4.0、MIT；npm包4,716,975字节，解包21,825,509字节；本机含复用传递依赖的完整闭包194个物理包、36,376,316字节，无`.node`/binding.gyp或install脚本。新增依赖只在API，未进入Web bundle。npm audit仍有3项moderate（既有csv-parse及ExcelJS→uuid）；uuid告警涉及v3/v5/v6外部buffer，本导出不调用该路径，不声称依赖零告警；详情/扫描见`.local/evidence/b1b2-dependencies.json`、`b1b2-npm-audit.json`。

验收：固定合成夹具三范围逐格、列显隐重排、并发更新快照、二任务409、中途故障/取消、重启/损坏文件、中文/换行/前导零/公式文本，以及10k/100k完整末条核验。仅写3307随机临时库，不连接生产或3306，不重跑真实样本seed。完整输出与WPS实开边界记录在ACCEPTANCE；所有截图/文件不进Git。OpenAPI源码声明已更新，生成物不混入本批。revert本批提交即可撤回导出，不回滚业务数据；B1b-3仍等待放行。

## B5a：更正与业务日期（2026-11-09，代码及本地验收完成）

- 已按确认方案实现；只做入/出库数量更正、业务日期、详情摘要/时间线及指定入口。UI-2 查询抽屉、批量栏、反查单据、B5b–B5d 不展开。
- 011 新增更正头/行、原单业务日期与更正版本；复用编号计数器（GZ）、库存操作/流水、审计/幂等。原单数值及扫码事实不改写。
- 有效数量 = 原数量 + Σ(后值−前值)；入库库存差额同向，出库反向；包数/吨数独立，允许只改包数。
- 锁顺序沿用库存写锁→原单→库存行；同版本不同键并发一胜一409；重放先于版本/状态检查。全行预校验后才写编号及业务数据。
- 已更正原单撤销核验原确认及全部更正的连续流水，按有效数量反向，链标记抵消；其他单据的后续库存依赖仍阻断自动撤销。
- 日期默认上海当天，三个月按日历月/月底截断；未来、缺少超期确认和入账后直接改日期为422；更正单没有业务日期。迁移前业务日期未知保留NULL。
- 日期更正独立流程本批未实现。未入账日期更改提供专用接口，仍服从原单可编辑状态（出库已冻结不可改）。
- 现有报表页面更正分列留 B5d；本批固定更正类型、correctionPackages/Grams 及撤销的 correctionOffsetPackages/Grams 元数据，并验证不计正常收发；既有不可验证提示保留。
- 迁移仅在独立合成测试库验证：011 up、空库 down/up、旧行保留通过；已有更正或业务日期时 down 拒绝，库与 DDL 不变。没有升级或重置已有开发数据，未连接生产。
- 最终原始结果：`npm run test` 为 168/168、失败 0；`npm run build` 为 EXIT_CODE=0；`npm run test:e2e` 为 55 passed + 9 passed、EXIT_CODE=0。首次 E2E 的未筛选测试商品定位失败已修复并完整重跑；没有降低断言。
- 完整逐项 JSON、迁移 up/down、日期边界、浏览器坐标和构建输出见 `B5A_ACCEPTANCE.md` 与 `.local/evidence/b5a-*`。代码、构建及真实浏览器已验；未做模拟器、实体设备或生产验收。本批结束，不启动后续批次。

## 2026-11-09 文档评审与入库（无功能实施）

- 本轮实际收到18份未提交文件（AGENTS + 17份docs）；DOMAIN_RULES与本文在开工时均无未提交改动。以代码 `61f4d82` 只读核对外部规格，未运行测试/构建/数据库查询/迁移，未开始B5b、B5c、B5d或UI改造。
- [DOC_REVIEW.md](./archive/plans/DOC_REVIEW.md) 记录18组代码与规格对照、不可直接保证的条款、缺失字段/API/迁移、矩阵正文修订清单与UI-3～8依赖顺序。外部规格按评审快照收录，未把建议默认为业务批准。
- 新的主数据目标为本系统唯一维护方；当前代码仍执行B4a商品只读与erp-product守卫。实施前必须完成来源/业务用途映射、单据快照、联系人/车辆及停用保护，不能只移除PRODUCT_MASTER_READ_ONLY。
- 必修订项包括：分批发货的批次与事实模型；盘点独立包吨/盲盘/盘盈/ACK；报表更正避免双计且保留重述视图；目录候选保留证据与设备未知态；审计失败独立记录；打印凭证/模板数据契约；切换T0累计对账与有新账后的回退。
- 评审时的四项业务问题现已全部由用户决策关闭：原号legacy-open承接且仅确认/作废；盘点包吨独立、默认可覆盖折吨/半包手填/200仅渲染上限；样品整包出库扣库存与条码取样分离；审计原值仅登录详情原始数据区。DOC_REVIEW §8保留历史提问，执行以本文件末节及DOMAIN_RULES为准。
- [MIGRATION_011_APPLICATION_PLAN.md](./archive/plans/MIGRATION_011_APPLICATION_PLAN.md) 单列3307合成开发库的备份、原列指纹、恢复副本演练、011应用、分环境冒烟与非空拒绝回退。用户说明011尚未应用；本轮未连接数据库验证或执行，执行轮必须重新核验实际状态。
- 历史批次章节保留当时状态；当前读代码结论与后续规格缺口以本节及DOC_REVIEW为导航，不能用早期“更正后置”“报表未实现”覆盖B5a/B3b/B3c，也不能将代码完成写成性能/设备/生产全部通过。

## 2026-11-09 C01–C18定点修订与实施编号（仅文档）

四项决策已进入DOMAIN_RULES及相关规格；C01–C18处理结果见DOC_REVIEW §9。业务待决策项：**0**。真实连接/模板/旧PDF/设备清单等属于未来执行输入，不是待定业务规则；没有据此开始功能实施。011仍仅有应用计划，本轮不连接3307、不运行迁移或测试/构建。

### UI-3～UI-8与正式实施批次对照

| 页面编号 | 实施批次编号 | 具体规格 | 迁移职责/前置 | 建议顺序 |
|---|---|---|---|---|
| UI-3 | B7b 工作台/数据看板 | WORKBENCH_SPEC | **B7b-1/2全部完成，用户验收通过，561/221/0**。时效按验收修正后功能合并推送 `19b88faaa2db8e2152f3b8abd51ff2d494114e87`；追加完整test565/565、看板E2E3/3、build exit0。无DDL；完成后停止，不开始B7d | 已完成 |
| B7b-1 | 工作台与出库路由迁移；WORKBENCH_SPEC §10 | **已完成并通过用户验收，非快进合并推送 `0217a573e4a6573f126c46867e6f64fba5464566`**。工作台八区块、单次聚合、同报表口径及出库路由兼容完成，看板/analysis后置；test/E2E/build=`546/218/0`。冷热并发1/5各30次：接口p95≤623.35ms，首屏p95≤991.20ms。原始样本、SQL、环境和数据截图存档于本机 `.local/evidence/b7b1/`。无DDL；详见 [B7B_1_ACCEPTANCE.md](./archive/acceptance/B7B_1_ACCEPTANCE.md) | 已完成 |
| B7b-2 | 数据看板聚合与只读页面；WORKBENCH_SPEC §11 | **已完成并通过用户验收，561/221/0**。前置B7b-1、B7a、B6f；单快照固定8次SQL、日期/basis缓存、共享月聚合、Top/库龄/周转/183日热力/时效，无DDL。有发货短关进入均值，撤销/作废/零发货短关分原因计数排除，修复 `1abb264`。修正后完整test565/565、看板E2E3/3、build exit0；冷热并发1/5各30次，首屏p95最高1909.70ms，样本全部有效。功能合并推送 `19b88faaa2db8e2152f3b8abd51ff2d494114e87`，checkout/merge/push/远端核对exit均0。证据在 `.local/evidence/b7b-2/`，详见 [B7B_2_ACCEPTANCE.md](archive/acceptance/B7B_2_ACCEPTANCE.md)；B7b全部完成，收尾后停止，不开始B7d | 已完成并合并推送 |
| B7d | 导航与行点击交互修复；WEB_UX_SPEC §4/5、REPORTS_PAGE_SPEC §8 | **已完成并通过用户验收，565/222/0；交互修复，不含视觉改版**。前置B7b已完成，位置在B7b之后/B8之前；内部页面同标签路由，Link原生Ctrl/Cmd开新标签，导出下载保持_blank；删除250ms行点击延迟，单击立即切换，双击打开详情并显式选中，空格行为不变。起点2f92d56，分支codex/b7d-navigation-row-click，无DDL、不改业务计算与写链；完整test565/565、build exit0、完整E2E204+18=222/222，失败/跳过/重试0；token新增0。第1笔590b8a9登记规格，第2笔15edc25实现/回归/验收；功能非快进合并推送 `eb44ff2be4287adc1e34a815d1e84fbac7eac2a8`，checkout/merge/push/远端核对exit均0。详见[B7D_ACCEPTANCE.md](archive/acceptance/B7D_ACCEPTANCE.md)；收尾后停止，不开始B8a | 已完成并合并推送 |
| UI-4 | B6f 库存概览/流水 | STOCK_PAGE_SPEC | 已整体完成、用户验收通过；B6f-1/2a/2b/2c 均已合并推送，最终 471/170/0；无新增迁移，性能专项仍归 B6i | 6（已完成） |
| UI-5 | B7a 报表页面 | REPORTS_PAGE_SPEC + REPORT_SPEC | 先B5d更正分列/日期更正重述（M-DATE-CORRECTIONS）；正式开账证据由B10/M-CUTOVER-ANCHOR提供，未有锚点仍标不可验证 | 7 |
| UI-6 | B6d 条码目录 | CATALOG_PAGE_SPEC | M-CATALOG-CANDIDATES；保留006/007与既有交接门禁，不在本批加设备实时协议 | 4 |
| UI-7 | B6c 操作记录 | AUDIT_PAGE_SPEC | 已完成，240/116/0；015、成功/失败安全投影、受控 raw/trace、时间线及页面导出；见 B6C_3_ACCEPTANCE | 3 |
| UI-8 | B8a维护 → B8b身份 → B8c通知 | OPS_PAGES_SPEC | **B8a全部完成，609/231/0，已用户验收并合并推送**；**B8b/M-AUTH-EXTENSIONS完成，629/234/0，已用户验收并合并推送d122652**，028应用样本库且冒烟通过；**B8c/M-NOTIFICATIONS完成，646/238/0，已用户验收并合并推送**，029已备份后应用样本库且通知链路冒烟通过；**B8全部完成，不开始B7c** | B8全部完成并已合并 |
| B8a-1 | 真实异步备份、校验下载、30日+12月保留、每日03:00自动备份/启动24h补偿、健康与两个Tab | OPS_PAGES_SPEC §6/6.5/6.6 | **已完成并通过用户验收，588/E2E 228**。起点3bd8def；实现分支codex/b8a-1-maintenance-backup五笔至bd13eab。完整test588/588，后增低权限导出1/1与调度回归7/7（含新增2项）；build通过。E2E主首轮206通过/4性能失败，原断言空闲复测4/4通过、长任务均为空，目录18/18；228项均有通过结果、跳过0，不宣称首轮一次全绿。026已备份并应用maozhi_dev_sample：迁移前后51张原表指纹不变；真实页面备份/下载SHA/篡改409/保留清理/实际停库503与恢复/连点单任务通过；冒烟后48张业务表不变。功能非快进合并推送2881fcbda1940f721c1f03e934e8643463ce5bd0，checkout/merge/push/远端核对exit均0；详见OPS §6.6。收尾文档经codex分支非快进合并推送后停止，不开始B8a-2 | 已完成并合并推送 |
| B8a-2 | 隔离恢复、原库预备份、对账报告与失败证据保全 | OPS_PAGES_SPEC §7/7.6 | **已完成并通过用户验收，609/231/0；B8a全部完成**。起点3f0cf3b，分支codex/b8a-2-isolated-restore，初次五笔至e384172、收尾提示修正及验收e975f33。027备份基线与restore_verifications；RECOVER、专用账号/one-database、预备份文件与SHA门禁、备份时基线、无基线有限核验、失败保留/审计与真实阶段报告。完整test609/609、E2E231/231、build通过；最后弹窗修正专项3/3。收尾追加错误回归4/4（含1项新增）、恢复E2E3/3、真实页面冒烟及完整build均exit0，不冒充重新完整610/231运行。仅本地3307重启后trust=1持久生效；启动脚本超时exit1后独立核验exit0。027已备份后应用样本库，54张原表不变；新备份带baseline，新旧恢复/报告保留/预检409明确提示通过，49张业务表恢复前后指纹一致。功能非快进合并推送c27bc7f04d19c304fd6f50f9e414a844a97598f8，checkout/merge/push/远端核对exit均0；收尾文档在codex分支非快进合并推送后停止。详见B8A_2_ACCEPTANCE；不覆盖、不自动迁移/切换、不改库存链路、不做云备份或跨实例 | 已完成并合并推送 |

编号用于稳定跟踪，不表示必须按数值升序实施。UI编号保留页面归属，B编号负责代码/API/迁移/验证范围，不用UI页面完成掩盖后端缺口。

### 前置与独立批次

| 实施批次 | 交付与对应规格 | 迁移职责/门禁 |
|---|---|---|
| 011应用专项（非功能批次） | MIGRATION_011_APPLICATION_PLAN | 另轮按备份/指纹/副本演练/冒烟/非空拒绝回退执行，现有CLI足够，不等待维护UI |
| B6a 主数据与单据快照 | MASTER_DATA_SPEC；C01/C03/C04/C05 | 已完成；012_M及快照迁移已应用本机开发库；逐项状态见B6A_ACCEPTANCE；顺序1 |
| B6b 公共交互（UI-2） | UX_STANDARDS、WEB_UX_SPEC；C16/C17 | 已完成并通过用户验收；test 200/200、E2E 84/0、build exit 0；013_list_preferences 已应用 3307 开发样本库，备份/指纹/冒烟通过；性能另列 B6b-perf；见 B6B_ACCEPTANCE；顺序2 |
| B6d-1 条码目录页面骨架 | CATALOG_PAGE_SPEC §2、现有目录页功能 | 已完成（401/142/0）；只重建 Web 展示结构，不新增接口/迁移；保留上传、候选、版本列表、发布门禁及交接行为；B6j-4 后 |
| B6g-1 主数据持久化检索 | UX_STANDARDS §12.8、B6G_ACCEPTANCE | 已合并 `2e86824`；022 已应用开发样本库且四表无 NULL；406/142/0；AF-056 偶发拖拽长任务归 B6i |
| B6g-2 Web 联想接入 | UX_STANDARDS §12.9、B6G_ACCEPTANCE | 已完成、用户验收通过，已合并推送 `51aad21`；300ms/1 字符、q/keyword、竞态、20 条分页与已选回填；406/153/0；只改 Web，无迁移；收尾后停止，不开始 B6d-2 |
| B6d-2 条码目录只读查询 | CATALOG_PAGE_SPEC §§3–4、10、12、16 | 已验收完成并合并推送 `7e5ecff`；条码/规格搜索、五项规格聚合、含候选状态的条码版本轨迹、只读扫描测试；407/154/0（test/E2E/build）；无迁移、不改006/007；收尾后停止，不开始 B6d-3 |
| B6d-3a 条码目录只读导出 | CATALOG_PAGE_SPEC §§3、5–7、12、16；B6D_3A_ACCEPTANCE | 已完成、用户验收通过，已合并推送 `17bc1e2`；423/158/0（test/E2E/build）；任意两版分页对比、当前全部命中集流式 XLSX、上传错误 CSV；单目录，不加迁移、不写业务库、不改发布门禁或 006/007；收尾后停止，不开始 3b |
| B6d-3b 条码目录候选与交接 | CATALOG_PAGE_SPEC §§7、9、12、16–17；B6D_3B_ACCEPTANCE | 已完成、用户验收通过，已合并推送 `d221154`；435/160/0（test/E2E/build）全绿，补提示后重跑 435/435、build exit 0、受影响 E2E 2/2；完整 E2E 沿用本批已通过的 142+18。023 已备份、还原与指纹核验后应用开发样本库，冒烟通过；整版放弃、显式重建、只读基准交接摘要完成。≥50% warning/前端确认仍为 backlog；B6d 全部结束，停止 |
| B6f-1 库存页骨架 | STOCK_PAGE_SPEC §12；B6F_1_ACCEPTANCE | 已完成、用户验收通过，已合并推送 `0c70973`；435/161/0（test/E2E/build），token 既有 22→22、新增 0；1440/1280 改前改后截图已核对。页面归位 stock/page.tsx，顺序为库存概览（现有小计）→在库明细→最近变动；原列表、全局最近 20 条流水与调整抽屉原样迁入，不改接口、查询、排序、分页、保存视图、导出及调整行为，不加二次确认或迁移。收尾后停止，不开始 B6f-2 |
| B6f-2a 本页待发/可发 | STOCK_PAGE_SPEC §§3、8、12；B6F_2A_ACCEPTANCE | 已完成、用户验收通过，已合并推送 `ae20ebd`；446/446 test、完整 E2E 146+18=164/164 一次全绿、build exit 0。合并前完整 E2E 无失败/跳过/重试，日志 b6f-2a-e2e-premerge-full.log；固定列判定规则已提交 `da741c7`。50 行仅 1 次列表 HTTP/1 条待发 SQL，service 6 读+3 事务；1440/1280 已复核，token 既有 22、新增 0。前置 B6f-1/B5c；本页仓×品批量聚合 open/partially_shipped 逐行有效余额，同事务返回 onHand/pending/available、asOf/watermark；保留 subtotal，负数错误色/tooltip，前端不重算。无迁移；库龄/流水交互/合计行/调整二次确认未做。收尾后停止，不开始 B6f-2b/c |
| B6f-2b 固定合计行与库龄合并 | STOCK_PAGE_SPEC §12；B6F_2B_ACCEPTANCE | 已完成、用户验收通过，已合并推送 `7f751d8`；468/168/0（test/E2E/build）全绿。规格 `2873cc9`、实现 `9c59f33`、验收 `3df1f01`；完整 E2E 首轮149/150，修正旧断言命中合计行后完整重跑150+18=168/168全绿、exit 0。50 行1次列表 HTTP/1次库龄批量 SQL，service 7读+3事务；1440/1280 已复核，token既有22/新增0。前置 B6f-2a/B3c；可选表底当前页合计、新五档与不可归龄同快照批量 FIFO；无迁移。checkout/merge/push/远端核对 exit 均 0；文档收尾后停止，不开始 B6f-2c |
| B6f-2c 行内展开与商品流水 | STOCK_PAGE_SPEC §12；B6F_2C_ACCEPTANCE | 已完成、用户验收通过，已合并推送 `c56591a`；规格 `fd3a9ca`、实现 `7dfaac4`、验收 `b449c3a`；471/170/0（test/E2E/build）全绿，E2E 主套件152+目录18，完整复跑失败/跳过/重试=0/0/0；本次文档收尾沿用已验收结果。前置 B6f-2b。Peek 单次最多200组合/1 SQL，分页不改；行内按页缓存、抽屉最近20、最小流水页筛选分页并保留返回库存条件；调整二次确认，原库存事务守卫不变。无迁移，不加导出/图表/保存视图。checkout/merge/push/远端核对 exit 均 0；B6f 整体完成，收尾后停止，不开始 B6e |
| B6a-num 编码补充批 | NUMBERING_SPEC、MASTER_DATA_SPEC | 已完成并通过用户验收；208/86/0；014_master_code_counters 已备份后应用 3307，预期结构差异、旧码保留及浏览器冒烟核验；见 B6A_NUM_ACCEPTANCE；历史重编留 B10 |
| B6e 盘点增强 | STOCKTAKE_SPEC；C08/C09、§14/14.1/14.2 | **B6e-1 完成、用户验收通过，已合并推送 `9c788ed`**；规格 `ee8e05f`、契约/API `7c378fb`、页面 `7753255`、验收 `2e99b9a`、迁移与收尾验证 `6523a56`。test **483/483**、build exit 0；收尾完整 E2E **153+18=171/171 一次全绿**，失败/跳过/重试=0/0/0、exit 0，两条原有拖拽性能断言均通过，50ms门槛与断言未改。首轮151/153及两项单独复验2/2、目录18/18的历史记录保留，AF-056仍归B6i。024已备份、51表恢复指纹核对后应用开发样本库，50张原业务表原字段不变；实际HTTP盲盘/揭示/重复揭示拒绝/默认明盘冒烟通过，库存及流水不变，冒烟单保留且窗口已释放。1440/1280已复核；checkout/merge/push/远端核对exit均0。完成状态经codex收尾分支非快进合并推送后停止，不开始B6e-2；盘盈/锁仓补全（AF-057）/批量/键盘/默认折吨继续后置，保留009快照触发器、窗口/ACK；整个B6e尚未完成。上述停止/后置为B6e-1阶段记录，随后授权的B6e-2当前结果见下一行 |
| B6e-2 独立发现行 | STOCKTAKE_SPEC §15/15.1/15.2、DOMAIN_RULES §11 | **B6e-2完成、用户验收通过，已合并推送4ea1ede**。规格8a28c12、迁移/API 9d1fcc8、页面188801a、验收29c7c33、025应用与冒烟f687f7a。**497/172/0（test/E2E/build）**结果沿用：497/497单测，完整E2E主154+目录18一次全绿，失败/跳过/重试=0/0/0，build exit 0；本轮未改产品代码和测试。025经备份、51表恢复指纹核对及演练后应用开发样本库，最终applied、3个触发器，50张原业务表不变；首次开发账号触发器权限失败已通过既有本地管理员连接核对恢复，未提升权限或改全局设置。实际HTTP冒烟通过：发现3包/0.8123吨预览与实盘一致，回写库存增加且仅1条流水，盘点完成；已有库存/重复422，终态修改/删除409，其他库存与原流水不变、窗口释放、单据保留。功能checkout/merge/push/远端核对exit均0；完成状态文档经codex收尾分支非快进合并推送后停止，不开始B6e-3。1440/1280已复核，AF-056/B6i保留；锁仓补全（AF-057）、默认正余额过滤、批量/键盘/默认折吨继续后置，整个B6e尚未完成 |
| B6e-3 清单完整性与锁仓口径 | STOCKTAKE_SPEC §16/16.1、DOMAIN_RULES §2/11、REPORT_SPEC §11 | **已验收并独立合并 `e6dadbd`**；原批次验证 509/173/0（test/E2E/build），规格 `2d1d20c`、实现 `74b2fa3`。本次全量复验：`npm run test` 509/509；`npm run test:e2e` 主套件 168/168、目录套件 18/18，共186/186，均 exit 0。无迁移、未写开发样本库；部分发货 ACK/行锁、清单已收数/时间及读数/发现行版本签名、日期更正窗口守卫；不做转移、PDA盘点、历史迁移，其他 B6e 能力继续后置 |
| B5b | DOMAIN §4，短溢装/追加入库/纠错转移 | M-INBOUND-EXCEPTIONS、M-STOCK-TRANSFERS；独立业务批次，入库仍不扫码；B6a之后 |
| B5c | DOMAIN §5–6，短溢发/分批/短关/取样 | M-SHIPMENTS、M-SAMPLE-MARKS；发货头/行/事实唯一归属、包吨独立剩余量；样品出库类型走普通扣库，取样不扣库；B6a之后、B6f之前 |
| B5d | DOMAIN §2/7 + REPORT_SPEC §10，分列/重述/日期更正/详情单张导出 | M-DATE-CORRECTIONS，原日期不覆盖；更正单无业务日期；打印仅占位；B5c后、B7a前 |
| **B4d 出库手工实发** | OUTBOUND_FACT_SPEC §11–12、B5C_SPEC §3.1 | 已完成；016 发货头/行、scan_closed_at、scan_* 快照、行序与更正行主键兼容；人工实发、发货 #1、预填/XLSX、扫码结束/重开；已应用 3307 开发样本库；验证见本文顶部与 B4D_ACCEPTANCE |
| **B4f PDA 文案改口** | PDA_SCAN_SPEC §8.1 | 无迁移；只改文案，B4d 合并后立即做 |
| **B4e 单据字段扩展** | MASTER_DATA_SPEC §9 | 已完成并通过用户验收；269/119/0（test/E2E/build）；017 已应用 3307，历史/新建/类型筛选冒烟通过；范围及合并记录见本文顶部 |
| **B4g Web 清点工作台** | OUTBOUND_FACT_SPEC §5.1 | 已完成并通过用户验收；276/120/0（test/E2E/build）；018 扩展原扫码表的来源/归属/撤销元信息与订单内条码唯一约束，已应用 3307；录入/去重/撤销与导出冒烟通过，已合并推送 |
| **B6i 性能专项** | LIST_UX_AUDIT、B6B_ACCEPTANCE、B6G_ACCEPTANCE；各子项规格与验收见下 | **全部收口；不代表所有性能目标均达成**。B6i-1导出目标达成；B6i-2反查达标、周转冷首屏1184ms未达800ms，按用户验收记部分完成；B6i-2b评估后放弃；B6i-3虚拟滚动评估后放弃且排序绘制目标未达，按用户决定接受现状；B6i-3b不做；B6i-4列宽提交与保存渲染经用户验收通过，AF-056标记已修，功能以 `8943ab3` 非快进合并并推送。B6i不再有待启动子项；B7b仍为下一计划批次，本次未启动 |
| B6i-1 通用导出键集分页 | B6I_1_EXPORT_SPEC、B6I_1_ACCEPTANCE；前置 B6b/B6c/B7a 已完成 | 基线045cf5e、实现8f5dfc3、验收2ebd3ce。完整test530/530、build exit0、导出相关E2E13/13（非全量）。四类100000行hash/列序一致，库存10.43–10.84s、审计12.61–12.80s、入库12.92–13.00s、出库15.12–15.17s，SQL占比均<50%。无导出OFFSET，列表/阈值/快照/上限保留；候选索引无收益，复用现有索引，未创建026，回退测试不适用。随后作为B6i-2分支的前置提交随e815de5合并推送，本轮未重做导出 |
| B6i-2 商品反查与周转率冷首屏 | B6I_2_PERFORMANCE_SPEC、B6I_2_ACCEPTANCE；从B6i-1的2ebd3ce继续 | **部分完成，已按用户授权合并推送e815de5**。基线6c416ba、实现c296e5c、验收e7f144e。前后四组各30次：入/出库反查p95 **724/752→390/397ms，达标**；周转冷 **1523→1184ms，未达800ms，部分完成**，热1256→880ms。反查全业务hash相同，周转仅修正D说明文本、数值/顺序一致，第5页无筛选COUNT。沿用已验收的test531/531、build exit0、完整E2E191+18=209/209；合并树与验收分支一致，失败及修复记录保留。现有索引足够，未建026；阈值/库存/快照不变，其他B6i项不关闭。checkout/merge/push/远端核对exit均0；随后进行B6i-2b评估，结论见下行 |
| B6i-2b 周转率冷首屏定向评估 | B6I_2_PERFORMANCE_SPEC §B6i-2b、B6I_2B_ACCEPTANCE；前置B6i-2 | **评估后放弃**。周转冷首屏p95 1184ms，未达800ms；脚本594.72ms p95，代表trace主线程Scripting占忙时85.45%，SQL非主瓶颈。两条诊断COUNT合计16.47ms，合并预计仅省10–16ms；不做A/B/C。缓存不能改善冷启动，chunk预加载只对应约34ms网络区间及3.16ms主线程解析/编译。无代码改动、无阈值变化；未运行完整test/build/E2E。完整拆数和口径见B6I_2B_ACCEPTANCE |
| B6i-3 前端渲染优化 | B6I_3_PERFORMANCE_SPEC、B6I_3_ACCEPTANCE；AF-024、AF-027、AF-056；B6i-2b评估后 | **虚拟滚动评估后放弃**。原因：与列宽拖拽预览、排序回顶冲突，官方无现成兼容方案；候选代码及测试适配已撤回。生产排序绘制p95仍为 **275–310ms，目标150ms未达**（用户确认的现状，非收尾重测）；不做虚拟滚动，接受当前绘制耗时，不再优化。原始10/50/200行基线与失败证据保留在验收记录，周转冷首屏未复测。三笔文档aad9063/92df56d/f3b8b98已以--no-ff合并为3fb5e8f，收尾合并eee00c3已推送，远端HEAD核对一致，push/核对exit均0。AF-024记接受未达标现状，其他AF不因本次收尾关闭；停止，不开始B6i-4 |
| B6i-3b 渲染路径重复计算记忆化 | B6I_3_PERFORMANCE_SPEC §B6i-3b不做；DECISION_LOG | **不做**。预期收益30–60ms，需改动列布局与选择逻辑，风险大于收益；此为用户确认的收益预估，非实现后实测。不启动实现，接受排序绘制p95 275–310ms，不再优化；150ms目标未达的记录保留。停止，不开始B6i-4 |
| B6i-4 列宽松手与保存渲染 | B6I_4_PERFORMANCE_SPEC、B6I_4_ACCEPTANCE；AF-056；前置B6i-3收尾153040d | **已完成并通过用户验收，非快进合并推送**，功能合并 `8943ab3`、远端master核对相同；功能分支推送exit0。第1笔规格/基线 `b3e7db8`，第2笔实现/回归 `6e92e31`，第3笔验收/状态 `66f6665`。dev入库/出库最终各10次连续手势，松手0/10、完整拖动/保存观察窗口超限任务0，10次均保存完成，最终宽度320/220逐次匹配。原断言、50ms未改；未切production测量。完整 test 533/533、build exit0、完整E2E主195+目录18全绿，最终单次执行失败/跳过/重试=0/0/0。主E2E首轮194/195发现库存fixed summary独立表未跟随；保留首轮失败trace并补修，再重跑全量通过。完整历史与限制见验收记录；无迁移，B7b未启动 |
| **B8d 小程序补页** | README 术语表 | 补入库、库存、流水只读页；B8c 后 |
| **B11 PDA 连续扫码** | PDA_SCAN_SPEC | 广播优先 + 键盘楔兜底、手工输完整条码、撤销、声音；B9 前 |
| B9 打印接入 | PRINT_SPEC | M-PRINT-TEMPLATES（含请求去重），依赖主数据快照/B5c/B5d数据契约及真实模板配置，先合成样本PDF验收 |
| B10 切换专项 | CUTOVER_PLAN | **不承接未完成单据、不迁移历史单据**；只导主数据与期初库存，主数据编码重编，PD 编号对齐；B6a/B5c/B8a及业务页面/打印完成后，先隔离演练再另行执行切换 |

目录 backlog：若将来引入多目录，再补版本对比的目录归属校验。当前保留单目录模型，不预留 `catalog_id`、字段或参数；缺失版本返回 404，未校验版本返回 422，不能替代跨目录校验。

**当前主链（2026-11-13 更新）**

```
B4d 出库手工实发
 → B4f PDA 文案
 → B4e 单据字段（已完成）
 → B4g Web 清点工作台（已完成）
 → B5c 分批发货（1、2、3 已完成并合并，3 视觉补修合并 e6f277e）
 → B5b 入库异常（后置：入库无计划字段，短装/溢装口径待定）
 → B5d（1 追加式业务日期更正已完成，333/134/0；2 报表重述读模型已完成、用户验收通过，349/134/0）
 → B6j 设计系统（B6j-1 已完成、用户验收通过，401/134/0；B6j-2/3 已完成、用户验收通过，401/136/0；B6j-4 先修 AF-055，再进入 B6d-1）
 → B6d-1 目录页骨架（已完成，401/142/0）
 → B6g 联想搜索（B6g-1 已合并；B6g-2 已完成、用户验收通过，已合并推送 51aad21，406/153/0；见 UX_STANDARDS §§12.8–12.9；收尾后停止，不开始 B6d-2）
 → B6d-2 目录只读查询（已验收完成并合并推送 `7e5ecff`；407/154/0；停止，不开始 B6d-3）
 → B6d-3a 目录对比与导出（已完成、用户验收通过，已合并推送 `17bc1e2`；423/158/0；收尾后停止）
 → B6d-3b 整版候选放弃与基准交接证据投影（已完成、用户验收通过，已合并推送 `d221154`；435/160/0 全绿；023 已应用开发样本库并冒烟；B6d 全部结束，停止）
 → B6f-1 库存页骨架（已完成、用户验收通过，已合并推送 `0c70973`；435/161/0；收尾后停止，不开始 B6f-2）
 → B6f-2a 本页待发/可发（已完成、用户验收通过，已合并推送 `ae20ebd`；446/164/0 全绿，收尾后停止，不开始 b/c）
 → B6f-2b 固定合计行与库龄合并（已完成、用户验收通过，已合并推送 `7f751d8`；468/168/0 全绿；收尾后停止，不开始 c）
 → B6f-2c 流水与剩余交互（已完成、用户验收通过，已合并推送 `c56591a`；471/170/0 全绿；B6f 整体完成，收尾后停止，不开始 B6e）
 → B6e 盘点增强
 → B7a 报表页
 → B6i 性能专项
 → B7b 工作台/看板
 → B7d 导航与行点击交互修复（不含视觉改版）
 → B8a/B8b/B8c 运维
 → B7c 全站界面走查与优化（三小步，见下）
 → B8d 小程序补页
 → B11 PDA 连续扫码
 → B9 打印
 → B10 切换
```

**B7c 全站界面重构（按页面范式）**（Web 功能性收工后的专门一步）：

依据 `antd-pro-v6-admin-overhaul-skills` 的 `enterprise-uiux` 与 `antd-pro-v6-redesign`：

| 范式 | 页面 | 要点 |
|---|---|---|
| A 现代 SaaS | 工作台、数据看板 | 首屏聚焦一个主动作，数字与趋势分层 |
| B 专业 ERP | 出入库列表、库存概览/流水、盘点列表、报表、操作记录 | 密度、筛选、批量操作、表底合计 |
| C 业务表单 | 新建/编辑/详情（入库、出库、盘点、更正、调整） | 分组、默认值、行内校验、提交保护 |
| D 系统配置 | 主数据六页签、单据编号、消息、维护、个人中心 | 左树右表/分栏，配置项收敛 |

执行三步：

- B7c-1 只读体检：全项目架构、业务流程、导航、MySQL、E2E 五项审查，产出缺陷清单（P0–P3，带文件:行）；
- B7c-2 T1 主题验收已完成；后续全局布局 → Layout A → B → C → D 分批实施，均未在本轮启动；
- **Layout C 单页试点（例外，已完成并合并）**：从 `39c4f47` 先行验证 `/inbound/new` 的分组、明细校验、登记合计与吸底提交，见[试点验收记录](archive/acceptance/LAYOUT_C_INBOUND_PILOT_ACCEPTANCE.md)。2026-11-19 在 `f58d1b4` 上连续三次通过目录套件（各 18/18），全站 E2E 通过（主套件 226/226，目录 18/18，退出码 0），合入本地 `master`（`b37a668`）。其余 C 类页面未开始，后续仍按 A→B→C→D 排期。[回归日志](../.local/evidence/b7c-4c-f58d1b4/full-e2e.log)
- B7c-3 复验：同页同数据重截，缺陷逐条关闭，输出对照表。

入库车号与入库登记两卡已于 2026-11-19 合入本地 master（`3f3666d`）。本批三笔为 `76c7ccc`、`6f4d438`、`a7d9bf6`。完整测试 676/676，相关 E2E 14/14，全站主套件 231/231、目录 18/18。见[三档布局验收](archive/acceptance/INBOUND_COMPACT_TABLE_ACCEPTANCE.md)。

开发样本库 `maozhi_dev_sample` 于合并后应用 `030_inbound_vehicle`。备份 `before-030-1795091038684.sql` 在独立库恢复核验成功。57 张既有表共 22,561 行按原列投影的逐表指纹一致，原 29 条迁移记录一致，新增一条 030 记录。既有入库车号两列均为空，新关联表 0 行。本机临时预览库 `maozhi_test_7112d4da62d4dbd1e308044f` 在 5187 提供 `/inbound/new`，已登录验证车号输入与新车牌提示。

| 子批次 | 范围 | 前置与边界 | 完成标志 |
|---|---|---|---|
| B7c-2 T1 对比度修复与验收（已完成，2026-11-19） | 次文字色、四页改后图、看板双尺寸、热力图 tooltip、全量回归 | 前置 `85ef7ca`；不加迁移、不改布局、不启动 Layout 样板页。全量 E2E 用自建随机库；后续单独授权只读克隆开发样本库取证，不写源库，不连接生产 | [验收记录](archive/acceptance/B7C_2_T1_ACCEPTANCE.md)：次文 **151/151** ≥4.5:1；最终全量 E2E **244/244**（226+18，退出 0）；[正值、负值、未知 tooltip 共 6 张](./archive/design/B7C_3D_HEATMAP_EVIDENCE.md)。用户确认 T1 正式定案，仅授权本地合并，不推送 |

待办：状态标签补独立图标归 Layout B/C；1280 入库列表需表内横滚查看单据类型归 Layout B。

约束：不改变 API 契约、业务状态与计算规则；与 `DECISION_LOG` 冲突时以台账为准并报告，不擅自改。

**B6j 定义**：不定“好不好看”，只定“怎么统一”——token 值、共享组件清单、裸值 lint；已有页面只迁移会保留的（主数据、审计、登录、列表壳），将被重写的页面按新系统直接建。

| 子批次 | 范围 | 前置与边界 | 状态 |
|---|---|---|---|
| B6j-3 | 保留页面外壳迁移，不含后续重建页面：入库/出库列表外壳、主数据六页签页头与工具条外壳、登录展示外壳 | B6j-2 已合并；BusinessList designShell 默认关闭，仅入库/出库新增显式接入；审计作为回归基准，库存/目录/盘点/报表/B7b 工作台不动 | 已完成，用户验收通过；401/136/0；已合并推送 706b089 |
| B6j-4 | AF-055：入库/出库状态列完整可读，固定操作列不遮挡状态 | B6j-3 已合并推送；只改列定义与滚动配置，不改查询/业务逻辑；B6d 留其后 | 代码完成、本地验证通过；test 401/E2E 140/build 0；已授权合并推送 |

执行拆分：**B6j-1 仅 token + Web 检查，不改变页面视觉**；全局圆角保持 8，目标卡片 12 和 CSS 变量供 B6j-2 使用。共享组件、页面迁移、AF-053 均不在 B6j-1；详见 VISUAL_SPEC §13 与本文末尾本批记录。

**界面评审时机**：全量评审放到页面全部完成之后（B7b 后），不审将被重写的旧页；每批页面交付时可做一次轻量对照，不单独成批。

已完成：B1a、B1b、B1c、B2a、B3a、B3b、B3c、B4a、B4b、B5a、B6a、B6a-num、B6b（含修复）、B6c。

此表仅排期，不授权任何实际开工/迁移/生产切换。

所有M-*只是迁移职责，不是现存文件或已占编号；真实迁移从012按实施顺序编号，明确up/down、原列/来源指纹及非空拒绝破坏性down，不重写001–011。跨批次复用字段不得重复ADD COLUMN。设备观测M-DEVICE-OBSERVATIONS留后续未排期，页面不等待它来伪造实时指标。

修订记录：C01 主数据、快照、日期复用归B6a，保留代码与规格状态区分。
修订记录：C03 主数据、快照、日期复用归B6a，保留代码与规格状态区分。
修订记录：C04 主数据、快照、日期复用归B6a，保留代码与规格状态区分。
修订记录：C05 主数据、快照、日期复用归B6a，保留代码与规格状态区分。
修订记录：C02 分批订单余额/事实模型归B5c，不作为UI状态值补丁。
修订记录：C06 库存与报表读模型分别归B6f/B5d/B7a，保留不可验证及冷首屏差距。
修订记录：C07 库存与报表读模型分别归B6f/B5d/B7a，保留不可验证及冷首屏差距。
修订记录：C08 盘点决策与安全增强归B6e。
修订记录：C09 盘点决策与安全增强归B6e。
修订记录：C10 目录和工作台按可核验证据规划，不支持的设备/车辆观测不强塞本批。
修订记录：C11 目录和工作台按可核验证据规划，不支持的设备/车辆观测不强塞本批。
修订记录：C12 目录和工作台按可核验证据规划，不支持的设备/车辆观测不强塞本批。
修订记录：C13 明确审计、打印、运维的表与服务批次。
修订记录：C14 明确审计、打印、运维的表与服务批次。
修订记录：C15 明确审计、打印、运维的表与服务批次。
修订记录：C16 公共交互/查询/文案归B6b，UI-3～UI-8映射固定。
修订记录：C17 公共交互/查询/文案归B6b，UI-3～UI-8映射固定。
修订记录：C18 legacy-open/T0/回退归B10；四项业务待决策关闭为0。

## B6a-num：系统生成主数据编码与三位单据号（2026-11-10，已完成）

- 批准范围：客户 C+5、供应商 S+4、仓库 W+2；事务计数器、唯一键碰撞重试、不复用与容量守卫。新建不接收 code，编辑只读 code、允许改名；名称优先、辅助编码可复制。
- 用户确认新号固定 3 位、编号规则页只读。RK/CK 按新建业务日期分段，GZ 按上海创建日（更正单无业务日期）；旧 4 位与导入号保留，旧计数续接。PD 编号统一、切换重编归 B10，商品编码仍手工，B6c 不展开。
- 014_master_code_counters：新计数器、三类 legacy_code 回填、不修改原 code；规则默认/已有位宽固定 3，不重置计数。空库 up/down/up 与逐表非空 down 拒绝已在随机测试库通过。2026-11-10 22:57:04.976（上海）备份后应用至 127.0.0.1:3307/maozhi_dev_sample，状态 applied；42 个原结构对象一致，43 张表原有列数据指纹一致，仅有预期 DDL 与回填。
- **已完成，用户验收通过，208/86/0**：完整 test 208/208、E2E 86/0（主 77 + catalog 9）、build exit 0；三项 exit 均为 0，OpenAPI 同步 exit 0。收尾沿用已验收完整验证，本轮补迁移和浏览器冒烟；独立库旧四位号定向复核 1/1、exit 0，不重复累计至 86。原始输出、截图、回退边界见 [B6A_NUM_ACCEPTANCE.md](./archive/acceptance/B6A_NUM_ACCEPTANCE.md)。
- 开发样本库真实登录后创建 C00001、W01、RK-20261110-001；入库保持待确认，库存/流水和既有主数据/单据未改。样本旧号 IN20261107001 可查询打开；样本库无 RK/CK 四位序号旧号，RK-20260101-0088 的兼容读取在独立合成库验证。
- 本批开发分支 codex/b6a-system-numbering；收尾按用户授权合并并推送 master，之后停止。外部 UX 四份规范原样单独提交 b450ebf，未开始其体验修复内容、B6c 或 B10；开发库与自动化验收不代表实体设备或生产验收。


## B5c-1：多次发货、完成发货与短关（2026-11-12，已完成）

- **B5c-1 已完成，295/121/0**：已验收完整基线 test 295/295、build exit 0、E2E 121/0（主 112 + catalog 9），三项 exit 均为 0；OpenAPI 同步 exit 0。本轮计划编辑补修另跑相关 API 回归 23/23、build exit 0，未将补测数冒充完整复跑。
- 019 复用 016 发货表，只加四个可空短关字段；空库 up/down/up 与四列逐项非空 down 拒绝已在随机隔离库通过。本轮备份后应用至 3307/maozhi_dev_sample，状态 applied；结构仅新增四列，原有列数据指纹一致。两次发满自动结单、短关保存剩余量、改计划重算待发三项真实 Web 登录 API 冒烟通过，记录见 B5C_SPEC §15.4。
- 按用户最后裁定，confirm 保留为 shipments 严格别名；使用提交的本次人工实发，发满自动结单，未满保留待发。complete 检查逐行包数/克数，短关只记剩余证据，不写库存流水；整单撤销补偿全部发货记录。
- 计划修改只改现有行；每行新计划包数、克数不得低于已发量，否则 422 指出行，终态编辑 422；发货与库存不变。编辑待发归零后仍须显式完成。增删明细、发货行更正、分批页面、打印及报表衔接留后续 B5c。
- 已按用户授权合并并推送：merge `9c3fcd22c4654f7dc1f2075e3cf19c43ae49eaea`，该次远端 HEAD 一致、push exit 0。未开始 B5c-2，不将整个 B5c 标完成。原始输出、回退方式见 [B5C_SPEC.md §15](B5C_SPEC.md#15-实施拆分与工作量)。

## B5c-2：更正迁移到发货行（2026-11-12，已完成）

- **B5c-2 已完成，322/122/0**：已验收完整测试 322/322、完整 Chromium E2E 122/0（主 113 + catalog 9）、build exit 0，三项 exit 均为 0；OpenAPI 同步 exit 0。本次收尾未重复运行全套，另完成开发样本库四项 API 冒烟，exit 0。
- `020_correction_shipment_line` 已在备份后应用到 `127.0.0.1:3307/maozhi_dev_sample`；结构仅更正明细表发生预期变化，全部原有业务列的数据指纹一致。样本库原有更正行 0，本次历史回填 0；单批回填与回退守卫仍以 §16.1 的隔离库验证为证。
- 冒烟：两批发货未选发货行返回 422、选第二批成功；已出库更正 −20 包转部分发货、待发 20 包；短关更正 −10 包仍短关、剩余 10→20 包；同日同商品/仓库报表与库存流水均为 165 包 / 49.5 吨。新建两张冒烟单据保留，净库存变动 −160 包 / −48 吨。
- 外部文档原样提交：`3a58644`（会话交接约束）、`55ddd02`（B5b 后置计划）。代码合并 `1841d2d18baeaa49009d45920762c93dbeafd6e0`，合并推送 exit 0、该次远端 HEAD 一致；本节为推送后的收尾记录，另提交同步。
- 备份、结构指纹与冒烟原始输出见 [B5C_SPEC.md §16.3](B5C_SPEC.md#163-开发样本库应用与收尾2026-11-12)。本地代码、构建与自动化验收不代表实体设备或生产验收。
- **B5c-3 未开始，必须换新会话**；不把整个 B5c 标为完成。后续仍按 B5C_SPEC §9.1 观察同一订单行拆更正单频率；非空发货行引用禁止 020 down，保留证据、前向修复。

## B5c-3：出库详情分批发货界面（2026-11-12，功能验收与视觉补修完成）

- 起点 `4f9f3a9`，前置 B5c-1/2 均已完成；分支 `codex/b5c-3-shipment-ui`。本节取代上一批收尾时“B5c-3 未开始”的执行状态。
- 范围：计划/有效已发/待发合计，本次实发与差异，确认弹窗（车牌、行数、合计、逐行溢发原因），完成发货、短关原因、发货记录，送货单打印禁用占位。
- 用户已定差异 = 本次实发 − 后端逐行待发；前端不重复计算有效已发/待发，不用差异判定提交资格；空白按零，全单全零禁止；完成按钮有待发禁用并给明确提示。定义见 B5C_SPEC §8/§17。
- 复用现有接口与事务规则；发货 GET 补齐展示所需后端数量，不新增接口、迁移或数据库结构。打印对接留 B9；PDA、报表口径、更正界面、计划明细增删不在本批。
- 三提交：范围同步、界面实现、验证记录。运行 test/build/完整 E2E；1440/1280 详情录入、确认弹窗、短关弹窗截图仅存 `.local/evidence/`，复用隔离测试数据，不向开发样本库写入。完成后停止，不合并、不推送；不宣称用户/设备/生产验收。
- **本地验证 324/127/0**：`npm run test` 324/324；`npm run test:e2e` 127/127（主 118 + catalog 9）；`npm run build` exit 0，三项 exit 均为 0。OpenAPI 已同步，Ant Design 检查 0 issues，差异检查与格式检查通过。失败重试额外连续验证 3 次，原键/正文保持一致且只扣一次库存。
- 范围同步提交 `3c42bfa`，界面实现提交 `9c3530a`，本节随第三次验证记录提交。完成六张截图复核；首轮失败、修复经过与最终完整结果见 [B5C_SPEC.md §17](B5C_SPEC.md#17-b5c-3-页面实施边界2026-11-12)。没有迁移、开发样本库写入、合并或推送；保持当前批次待用户验收，不进入下一批。

### 视觉补修与验收后收尾

- 用户验收功能后授权修复 AF-049～052；AF-053 输入框单位与宽度留 B6j。三列加宽并保持数字单行右对齐，差异统一显示正负号与单次状态词，确认弹窗商品名独立成行且原因标签为「溢发原因」。
- 修复后 `npm run test` 324/324，`npm run build` exit 0，`npm run test:e2e` 主 118/118 + catalog 9/9；定向 shipment UI E2E 4/4。Ant Design lint 0 issues，Prettier 检查及 `git diff --check` 通过。
- 更新截图仅在 `.local/evidence/`：详情录入 `b5c-3-visual-entry-{1440,1280}.png`，差异列横向滚动后 `b5c-3-visual-entry-difference-{1440,1280}.png`，确认弹窗 `b5c-3-visual-confirm-{1440,1280}.png`，短关弹窗 `b5c-3-short-close-{1440,1280}.png`。均为本地 Chromium 隔离 E2E 数据，不代表实体设备或生产验收。
- 用户已授权以 no-ff 合并并推送本分支，执行边界与验证记录见 B5C_SPEC §17.3；最终回复报告合并与远端 HEAD。没有开发样本库写入、迁移或扩大本批范围。

### AF-054 商品列补修（实现与验证完成）

- 由已推送的 `621c3de` 新建 `codex/b5c-3-af054`，按用户最新指定列宽实施：商品最小 200 并吸收宽屏剩余空间，三数量列固定 130、实发列 160、差异列 200；总宽至少 950，超出时只在表格内滚动。
- 商品名称单行省略；非空合同号、行备注组合第二行，均为空时隐藏，长文本有 Tooltip。差异单元格使用 theme token 调整内边距与字号，以容纳完整符号与状态词；AF-053 控件样式仍留 B6j。
- 修复提交 `e9db3e6`；test 324/324，build exit 0，完整 E2E 128/128（主 119 + catalog 9），定向界面回归 8/8，全部 exit 0。AF-054 已修 B5c-3；截图与原生像素裁切仅存 `.local/evidence/`，原始日志和几何测量记录见 B5C_SPEC §17.4。
- 用户已授权本次 no-ff 合并推送；最终回复报告合并 hash 与远端 HEAD。不进入下一批；无开发样本库写入、迁移或实体设备/生产验收。

### AF-054 1280 复测补修

- 起点 `9613f99`，分支 `codex/b5c-3-af054-difference`；仅差异单元格改两行左对齐、逐行 nowrap，包数首行、吨数与单次状态词第二行。保留列宽策略、确认弹窗及业务逻辑。
- 1440/1280 默认未横滚时逐行文字均在单元格与表格可视容器内，页面无横向溢出；1280 第二行右边界 1196.56px，小于可视右边界 1215px。两张原生表格裁切仅存 `.local/evidence/b5c-3-af054-retest-table-{1440,1280}.png`。
- test 324/324、fail 0、exit 0，build exit 0，定向界面 E2E 5/5、exit 0；本轮未重跑完整 E2E。Ant Design lint 0 issues，改动源码 Prettier 与差异检查通过。详见 B5C_SPEC §17.5；AUDIT_FINDINGS AF-054 已补「1280 复测」。
- 用户已授权测试及界面回归后 no-ff 合并推送，最终回复报告合并 hash 与远端 HEAD；仅本地隔离数据验证，不进入下一批。

## B5d-1：已入账业务日期更正（2026-11-12，已完成，333/134/0）

- 起点 `e6f277e`、分支 `codex/b5d-1-date-corrections`；前置 011 未入账改期与 B5c-1/2/3 已完成。仅实现 REPORT_SPEC §10 第 4 条，细节见 §11；不把整个 B5d 标为完成。
- 021 追加日期更正表与非空回退守卫，独立日期版本链/并发/幂等/审计；头表日期不可变，详情与列表展示有效日期，增加详情更多入口、抽屉与历史。
- 原日期 NULL 的 audited 旧单按用户指定文案 422，原单和更正表不变；保留旧头表结构和 NULL，不补录。复用上海今天及三个日历月月底截断规则。
- 不做重述开关、报表归期、打印、PDA、数量更正改造或历史迁移。开发样本库应用已由验收收尾单独授权，见下。
- 一个提交：`feat(documents): append-only business date corrections`。test 333/333、build exit 0、完整 E2E 134/134（主 125 + 目录 9），日期界面定向 6/6；均通过。1440/1280 抽屉与历史截图仅 `.local/evidence/`，验证记录见 REPORT_SPEC §11.1。
- 用户验收通过；实现提交 `b9ef159`。021 已经备份→指纹→应用→冒烟落到 3307 开发样本库：48 张既有业务表迁移前后指纹一致；两方向已入账日期更正成功、原日期不变、浏览器列表显示有效日期，未入账/历史 NULL 均422，库存流水839→839；详细证据及触发器权限恢复过程见 REPORT_SPEC §11.2。
- 自动化验收 **333/134/0**，build exit 0。授权 `merge: b5d-1 date corrections` no-ff 合并推送 master；完成即停止，B5d-2 换新会话，不在本会话开工。不代表实体设备或生产验收。

## B5d-2：报表重述读模型（2026-11-12，已完成，用户验收通过，349/134/0）

- 起点 `3348e30`，分支 `codex/b5d-2-report-restatement`；B5c-1/2/3、B5d-1 已合并，021 在 3307 开发样本库已 applied 且校验和匹配，两个不可变触发器齐全。本批不执行迁移或开发样本库写入。
- 范围：REPORT_SPEC §10.1，查询/导出 basis 与 asOf、流水/日期更正双水位、重述归期、逐月分类桥接、未归期诊断与独立余额；不改原日期或库存事实。桥接含查询区间外月份和未归期行，逐行 inRange，所有行总 delta 为零，单月允许非零。
- 不做：B7a 页面重做、日期更正写入、库存链路、T0 锚点、迁移、打印、PDA/小程序和生产验收。不可定位重述余额返回 null 与不可验证原因，posted 实际余额不随 basis 切换。
- 实现阶段已批准三提交：文档同步、读模型与契约（含测试）、验证记录。运行匹配本批的隔离测试及既有 test/build/完整 E2E；无需截图，不改冒烟数据来源。原“完成后停止，不合并、不 push”已由本日验收收尾授权取代，见下。
- 已实现四类报表 basis/asOf、水位快照、跨月分类桥接及现有 XLSX 同快照导出；posted 实际余额独立保留，重述余额因尚无正式锚点返回 null 与不可验证原因。查询默认 posted 的既有字段与起点旧代码实际运行基线相等；日期更正 UUID 不按递增序号推断可见性。进程内快照到期、淘汰或重启须刷新，详细契约与限制见 REPORT_SPEC §10.1–10.2。
- **最终本地验证 349/134/0**：`npm run test` 349/349；`npm run test:e2e` 134/134（主 125 + catalog 9）；`npm run build` exit 0，三项 exit 均为 0。新增 16 个用例，最终报表专项 39/39；OpenAPI 同步及源码格式/差异检查通过。首轮 E2E 两项旧列表拖拽性能测试未过，保持门槛和代码不变，以最终代码独立重跑完整套件后通过；首轮失败与最终日志均保留，见 REPORT_SPEC §10.2。
- 文档同步提交 `767e4b2`，读模型/契约提交 `036985c`，验证记录提交 `249276f`。迁移最大编号仍为 021，本批未迁移、未写开发样本库、未做页面重构或实体设备/生产验收。
- 用户验收通过，授权以 `merge: b5d-2 report restatement` 非快进合并 `codex/b5d-2-report-restatement` 并推送 `origin master`，完成状态 **349/134/0**。本次仅更新收尾文档并合并推送，沿用已验收的完整测试与构建结果；merge hash、远端 HEAD 与 exit code 在最终回复报告。完成即停止，B6j 未开始，换新会话实施；详见 REPORT_SPEC §10.3。

## B6j-1：目标 token 与 Web 检查（2026-11-12，已完成，用户验收通过，401/134/0）

- 起点 `c643cd7c5a94dc4c248d63b53d4f4215257d0007`，分支 `codex/b6j-1-design-tokens`；前置 B5d-2 已验收，349/134/0。迁移最大编号 021，本批无迁移。
- 按用户批准的 VISUAL_SPEC §13：目标圆角 card=12/control=8、间距 4/8/16/24、常规字号 20/16/14/12 与 KPI=28、AntD 语义颜色映射、CSS 变量输出；当前全局主题与页面保持原有效值。
- 只扫 Web src 的颜色/圆角/padding 静态裸值；逐项 allowlist 保留旧违规，新增违规命令失败；padding 的 0/百分比/非长度关键字及 token/CSS 变量引用豁免，裸四档间距也违规。小程序/PDA 留各自批次。
- 不做共享组件、页面迁移、配色改版、暗色模式、AF-053、数据库写入或截图基础设施；规格、决策同步后实施，沿用现有测试框架。
- 实现阶段三提交：规格与台账、token 与脚本、验证记录；原“完成后停止，不合并、不 push”已由本日验收收尾授权取代，见下。代码、本地验证与设备/生产验收分别记录。
- 实现已完成：规格提交 `c88d2ff`，token/检查提交 `ef9d815`。新增模块输出目标值与 CSS 变量，当前 app.tsx/页面/样式及 PDA/小程序无差异，全局圆角仍为 8；没有提前开始 B6j-2。
- 最终验证：`npm run test` **401/401，失败 0、跳过 0**（本批新增 52）；`npm run build` exit 0，含新增脚本严格类型检查；`npm run check:design-tokens` 扫描 267 个 Web 文件，**现有 34、新增 0、待清理 0**。三项 exit 均为 0，检查的旧项成功/新增重复项失败均有隔离子进程测试。
- WMS 通用提交审查、Ant Design lint（0 issues）、Prettier 与差异检查通过。验证详情、工具依赖和静态检查限制见 VISUAL_SPEC §13.5；日志仅 `.local/evidence/b6j-1-*`。实现阶段未做截图、E2E、模拟器、实体设备或生产验收，未迁移或写开发样本库；验证记录提交 `512c61e` 后按当时边界停止。
- 新增开发命令：`npm run check:design-tokens`，仅检查 Web 源码裸颜色、圆角和 padding；现有 allowlist 项报告但不失败，新增项 exit 非零。`npm run test:design-tokens` 可单独运行检查器用例，已纳入 `npm run test`。
- 用户验收通过，完成状态 **401/134/0**：单测 401/401、构建 exit 0；**E2E 134/134 沿用前置 B5d-2 已验收基线，本批未重跑**，不将沿用结果写成本批执行。裸值检查现有 34、新增 0、待清理 0，exit 0。
- 授权更新收尾文档后，以 `merge: b6j-1 design tokens` 非快进合并 `codex/b6j-1-design-tokens` 到 master 并推送 `origin master`；merge hash、远端 HEAD 与各命令 exit code 在最终回复核对。本次仅文档收尾，沿用已通过的单测与构建，无迁移。完成后停止，不开始 B6j-2；详见 VISUAL_SPEC §13.6。

## B6j-2：共享 UI 与审计 pilot（2026-11-13，已完成，用户验收通过，401/136/0）

- 起点 `d0a799e678fecd7373855c4afae9a7096b9a2e0e`，分支 `codex/b6j-2-ui-audit-pilot`；B6j-1 已合并，最大迁移编号 021，本批无迁移。
- 仅七个共享展示壳和操作记录列表/时间线/详情外壳迁移；不扩展到其他页面，不改全局主题、表格内部密度、查询与导出业务。设计决策见 DECISION_LOG B6j-2、VISUAL_SPEC §14、AUDIT_PAGE_SPEC §16。
- 同一隔离数据、同一记录、筛选、视图及滚动坐标完成 1440/1280 改前改后 10 对截图；表格行高 57px、正文 14px/400 保持一致。筛选、时间线切换、详情 raw 懒加载和 XLSX 导出回归通过，详见 AUDIT_PAGE_SPEC §16.1。
- 本批实际执行 `npm run test` 401/401、`npm run build` exit 0、`npm run test:e2e` 136/136（主套件 127 + 目录专项 9，新增 2），全部 exit 0，无跳过或重试通过。验证结果 **401/136/0**，不沿用旧 E2E 计数。
- `npm run check:design-tokens` 扫描 Web 文件 275；现有 34、新增 0、待清理 0，exit 0。审计专属 allowlist 原本为 0、本批仍为 0；现有 34 项涉及全局主题、共享样式及其他页面，未改动或新增。其原有计划批次标记留待后续对应迁移，不在本批消除。
- 原实现提交 `aa2de0a`（`feat(web): shared ui components and audit pilot`），按当时授权停在分支，后续由下列验收收尾授权取代停止要求。无迁移、无开发样本库/生产写入，不涉及模拟器或实体设备验收。日志和截图仅留 `.local/evidence/b6j-2-*`，不进入 Git。
- 用户验收通过，授权合并前只修审计 KPI：`statistics.tsx` 的 Space 改为 auto-fit grid（180px 最小列宽、最多四项）；StatCard 标签与数字对齐，卡片等高。其他组件、页面与业务逻辑不改。1440/1280 补图已完成，尺寸及换行测量见 VISUAL_SPEC §14.2；完成 test/build/完整 E2E/check:design-tokens 后，以 `merge: b6j-2 ui components and audit pilot` 非快进合并并推送 origin master，核对 hash 后停止。
- KPI 补修后实际重跑：test 401/401（失败 0、跳过 0）、build exit 0、E2E 136/136（主套件 127 + 目录 9，无跳过或重试通过）、check:design-tokens 275 文件/现有 34/新增 0/待清理 0；各命令 exit 0。AntD、Prettier、差异与提交前审查通过。日志和补图仅 `.local/evidence/b6j-2-kpi-*`；合并 hash、远端 HEAD 和命令 exit code 在收尾回复核对。没有开始其他批次。

## B6j-3：保留页面外壳迁移（2026-11-13，已完成，用户验收通过，401/136/0）

- 起点 `3907c176cae0c59617ecdfc9831f48c9d7db7f43`，分支 `codex/b6j-3-retained-shell`。前置 B6j-1/2 已完成；最大迁移 021，本批无迁移。
- 保留页面外壳迁移，不含后续重建页面。仅入库/出库列表外壳、主数据六页签的页头与工具条外壳、登录展示外壳；审计不再改。当前「出库工作台」是出库列表，B7b 工作台/数据看板仍排除。
- BusinessList 的 designShell 保持默认 false；仅入库/出库新增 true，并独立显式开启 designViewToolbar，后者同时受 designShell 限定。审计既有 designShell true 和工具条外观不变。库存、目录、盘点、报表及其调用点不动；不改全局主题或共享组件的既有默认行为。
- 表格引擎、查询、分页、导出、筛选、排序、列宽、选择、保存视图、缓存和批量切换行为完全不变。主数据维护、认证/校验/提交锁与登录跳转不变。AF-053、单据详情/表单、API、数据库、PDA/小程序不在范围内。
- 迁移文件对应裸值必须消除并删除 allowlist 条目；不得新增豁免，check:design-tokens 现有项须低于基线 34。共享全局样式中服务于未迁移页面的条目不得为了降数扩大修改。
- 验收：入库/出库/主数据/登录各 1440/1280 截图；库存/目录/盘点/四个报表页及审计按相同隔离数据、视图和滚动位置截图对比；完整 E2E、test、build、check:design-tokens。主数据六页签均核对，截图只存 `.local/evidence/`，不写开发样本库，不改截图基础设施或测试数据来源。
- 本批实现为一个提交 `feat(web): migrate list shell master data and login`，包含规格台账、实现和验证记录。原完成后停止、不合并、不 push 的要求已由下列用户验收收尾授权取代；分别记录代码、构建与浏览器验证，不冒充实体设备或生产验收。
- 实测 test 401/401、build exit 0、完整 E2E 136/136（主套件 127 + 目录专项 9，无失败、跳过或重试通过），各命令 exit 0；check:design-tokens 扫描 277 文件，现有 34→25、新增 0、待清理 0。AntD（0 问题）、Prettier、差异与提交前审查通过。
- 双宽度截图与排除页对比已完成，索引 `.local/evidence/b6j-3-comparison.md`，细节见 VISUAL_SPEC §15.1。排除页 DOM/计算样式一致；14 对截图中 13 对逐像素相同，周转率 1440 有一个像素相差 1 级灰度；审计整页双宽度逐像素一致。原图及差异记录保留，不掩盖栅格差异。截图临时数据库已清理，无开发样本库/生产写入；所有证据仅 `.local/evidence/`，不进入 Git。
- 用户验收通过；实现提交 `5e8e88b`。授权补收尾记录后，非快进合并 `codex/b6j-3-retained-shell` 到 master，消息 `merge: b6j-3 retained page shells`，推送 origin master；报告 merge hash、远端 HEAD 与 exit code。本次收尾仅文档，沿用上述已验收验证。随后按用户本次明确授权继续 B6j-4 AF-055 小修复，B6d 留其后。

## B6j-4：AF-055 列表状态列遮挡（2026-11-13，代码完成、本地验证通过）

- 起点为 B6j-3 合并提交 `706b0899af6e62ee7be0c5b0124b6d69bd94fed0`，远端 master 同 hash；checkout/merge/push/远端核对 exit 均 0。分支 `codex/b6j-4-list-status`，最大迁移仍 021，本批无迁移。
- 仅入库/出库列表列定义、列展示配置与横向滚动求和。状态和入账状态默认 140px、最小 90px、nowrap，状态组固定在操作列左侧，表头完整显示；其他列宽不变，横向滚动按最终可见列宽（含选择列、状态和固定操作列）求和。详见 VISUAL_SPEC §16。
- 不改表格引擎、全局主题/CSS、查询、筛选、排序、分页、导出及业务逻辑；不处理 AF-053，不重写其他页面，不修改测试数据来源或写开发样本库。
- 入库/出库分别补 1440/1280 截图，验证状态/表头可读且不被操作列覆盖；运行 test/build/完整 E2E/check:design-tokens，保留原门槛，新增裸值与豁免为 0。
- 一个修复提交 `fix(web): keep list status column readable`；验证通过后非快进合并推送 master 并核对 hash/exit code。B6d 为后续批次，本批先完成 AF-055。
- 最终 test 401/401、build exit 0、完整 E2E 140/140（主套件 131 + 目录专项 9），各命令 exit 0；token 检查 277 文件、现有 25、新增 0、待清理 0，allowlist 未改。四张 1440/1280 最终截图与失败运行记录均保留在 `.local/evidence/`，索引 `b6j-4-comparison.md`；详见 VISUAL_SPEC §16.1。逐文件提交前审查、AntD、格式及差异检查通过。本地验证不等于用户另行视觉验收或生产验收；按用户已授权流程提交、非快进合并推送。

## B6d-1：条码目录页面骨架（2026-11-13，已完成，401/142/0）

- 起点 `e0c9fbf`，实现提交 `418db5b`；收尾分支 `codex/b6d-1-catalog-shell`；最大迁移编号 021，本批无迁移。按已登记拆分先重建页面结构，后续顺序为 B6d-1 → B6g → B6d-2。
- 按顺序重建当前目录、上传与候选、版本历史、交接四区块，使用共享 PageShell/Card/SectionTitle/Toolbar/StatusTag/EmptyState。只迁移现有上传、编码选择、候选差异、版本列表、发布门禁、交接清单与确认；未加导出、搜索、版本对比或新接口，未改 API/数据库。
- 上传校验、版本化、发布门禁及交接清单行为保持原样；编码解码失败、上传发布成功、发布门禁阻断、交接确认路径均通过隔离 E2E。目录区块顺序及 catalog 中文文案回归通过。
- 最终验证：`npm run test` **401/401**；`npm run build` exit 0；完整 `npm run test:e2e` **142/142**（主套件 131 + catalog 专项 11，无失败或跳过）；`npm run check:design-tokens` 扫描 277 个 Web 文件，现有 22、新增 0、待清理 0；`git diff --check` 通过。实现涉及的 TS/TSX 与 E2E 文件 Prettier 检查通过。
- 1440/1280 改前改后截图位于 `.local/evidence/b6d-1-before-{1440,1280}.png` 与 `.local/evidence/b6d-1-after-{1440,1280}.png`，同一隔离目录数据；不代表用户验收、实体设备或生产验收。未写开发样本库；验收后按本次授权非快进合并并推送 origin master。
- 实现提交：`feat(web): rebuild catalog page shell`。收尾合并推送后停止，不开始 B6g 或 B6d-2。

## B6g-1：四类主数据持久化搜索（2026-11-13，已合并）

- 起点 `3ae28f8`，分支 `codex/b6g-persisted-search-text`，新增迁移 022；前置 B6d-1 已完成。
- 已批准范围：pinyin-pro 固定版本、四表 search_text 与索引、统一生成/写入同步、NULL 幂等回填、q/keyword 兼容、开发样本库回填和 EXPLAIN/p95 实测。规格为 UX_STANDARDS §12.8，相关决定见 DECISION_LOG B6g。
- 不做：前端全量过滤/缓存、最近使用、统一新联想接口、全站输入改版、单据多值输入、B6d-2、库存行为变更、生产/设备验收。
- 完成验证：`npm run test` **406/406**；`npm run build` exit 0；完整 `npm run test:e2e` **142/142**（主套件 131/131、目录专项 11/11）。两个原失败均非 search_text 功能断言；审计筛选单独连跑 3 次通过；入库拖拽首组分布 67ms 失败/无长任务通过/无长任务通过，后续正式连跑 3 次均通过（观测区间 2922.6/2877.9/2910.3ms，均无 >50ms 长任务）。门槛及断言未改，已知偶发记入 AF-056 并归 B6i。详情见 [B6G_ACCEPTANCE.md](archive/acceptance/B6G_ACCEPTANCE.md)。
- 样本开发库已备份并应用 022；首次回填商品/客户/供应商/车辆分别 569/377/2/4 行，复跑各 0，原业务字段指纹一致。EXPLAIN/p95 及当前数据量结论见验收记录。
- 代码完成、构建通过、完整自动化 E2E 通过；拖拽长任务有一次 67ms 偶发失败，后续连续三次及完整主套件通过，归 AF-056/B6i；022 已应用，四表 search_text 无 NULL。实现 `d01b135`、验收 `e46edde` 已按用户授权以 `--no-ff` 合并为 `2e86824`；合并后更新本表与 AUDIT_FINDINGS。本批收尾文档同样经 codex 分支非快进合并，推送 origin/master 后停止，不开始 B6g-2。未做实体设备或生产验收。

## B6g-2：Web 联想接入（2026-11-13，已完成并合并）

- 起点 `cc92d5f`，工作分支 `codex/b6g-2-web-autocomplete`；用户既有 AGENTS.md 分支纪律改动已单独提交为 `be4eae9`。
- 所有 MasterSelect 与车辆选择统一 300ms 防抖、1 字符起查、q 参数，兼容原 keyword 调用；每页 20 条、换词回首页、取消/隔离旧请求；Spin/分类型空态、名称/编码/型号上下文、键盘交互、已选详情回填均保留。停用与无库存资格商品不入候选。
- 范围仅 Web、E2E 和文档；不改 API、共享契约、数据库或依赖，不改变列表页其他筛选控件。最大迁移仍为 022，未连接或写入开发样本库；合成测试数据只进入独立内存 E2E 环境。
- 验证：`npm run test` **406/406**；最终 `npm run build` exit 0；完整 `npm run test:e2e` **153/153**（主 142/142、目录 11/11）；设计 token 新增违规 0；1440 候选/Spin/空态已检查，截图不进 Git。首次主套件 140/142 的出库选择失败已修复，原断言未放宽，详见 B6G_ACCEPTANCE。
- 用户验收通过；实现 `dd2b1d3` 与 AGENTS.md 提交 `be4eae9` 已按授权以 `--no-ff` 合并为 `51aad21`（`merge: b6g-2 web autocomplete`），推送 origin/master 成功，checkout/merge/push exit code 均为 0。合并后通过 codex 文档分支更新本表与 AUDIT_FINDINGS，继续以 `--no-ff` 收尾。
- 验证结果为 **406/153/0**（test/E2E/build exit code），沿用本次已验收实现的完整验证；本轮只合并及更新文档，未重复运行测试。无实体设备或生产验收。收尾推送后停止，不开始 B6d-2。

## B7a：三步全部完成（2026-11-15，用户验收通过，519/209/0）

- B7a-1 共享外壳与口径控制、B7a-2 图表与汇总卡、B7a-3 chips/下钻/对账/导出均已完成并合并。最终验证 **519/209/0**（test 519/519、E2E 主191+目录18、build exit 0），沿用 B7a-3 已验收的完整验证，本次仅合并与文档收尾，未重复运行测试。
- B7a-3 功能合并 **`c45e681905822c113da3484ab775bc234d055e85`** 已推送 origin/master，checkout/merge/push/远端核对 exit 均 **0**；合并树与验收分支 `c42bf11` 一致。后续完成状态文档在 `codex/b7a-3-closeout` 提交并以 `--no-ff` 合并推送。完成后停止，不开始 B6i；未做实体设备或生产验收。

## B7a-3：视觉筛选、六条下钻、表底对账与导出（2026-11-15，已完成并合并推送）

- 起点 `342f59b`，分支 `codex/b7a-3-report-interactions`；前置 B7a-2 已完成，515/199/0，最大迁移025，本批无迁移。六条路径及新增边界已用户确认。
- 范围按 REPORTS_PAGE_SPEC §10 B7a-3 与 DECISION_LOG：服务端同响应chips计数/URL多选/抽屉联动、六条新页下钻、band与历史截止日保护、周转分子说明、四页固定可加合计/全范围对账、XLSX原快照元数据与附页及文件名。
- 不做图表类型、新指标、报表合并、B6i性能优化、CSV、打印实现、生产/设备验收；不改库存写入。四笔：规格、chips与下钻、对账行与导出、验收。完整test/build/E2E、token无新增、四页1440/1280；原四笔提交后不合并的阶段约束已由用户验收后的合并推送授权取代。
- 提交：`bb4ab96` 规格与台账、`19fe0fd` chips/下钻、`9cadae1` 对账行与原快照导出，第四笔为验收记录和完成状态。四页保留路由；历史库龄不能跳当前库存，band含不可归龄；周转下钻标明出库分子；表底仅加可加字段，比率/边界显示「—」。
- 完整 `npm run test` **519/519**，失败/跳过0、exit **0**；`npm run build` exit **0**；完整 `npm run test:e2e` 主 **191/191** + 目录 **18/18** = **209/209**，失败/跳过0、exit **0**，一次全绿。两项拖拽性能断言通过，门槛未改；token现有22/新增0/待清理0，348个Web文件。
- 四页1440/1280共8张截图已复核，均存 `.local/evidence/` 不入Git；表底对账完整、数量列横向滚动对齐。已验证后续入账仍导出原页面快照、过期409指定提示。详见 `docs/B7A_3_ACCEPTANCE.md`。仅隔离合成测试库验证，未写开发样本库、未做实体设备/生产验收；用户验收通过，已合并推送，收尾后停止，不开始 B6i。

## B7a-2：图表与汇总卡（2026-11-15，已完成并合并）

- 起点 `76ea74c`，分支 `codex/b7a-2-report-charts`；前置 B7a-1 已完成（509/186/0），迁移最大 025，本批无迁移。
- 用户确认方案 A：月报/周转/库龄服务端同响应 chart 聚合、共享 ECharts Chart 与不可点击 StatCard；月报近 12 月/周转近 6 月仅是可改默认预设，图表跟随当前范围、basis 与快照。
- 不做 chips、点击过滤/下钻、表底对账行、导出文件名、生产/设备验收；原四笔提交后停止、不合并推送的阶段约束已由用户验收后授权取代：补日期更正计数展示与收发表头修正，完整验证通过后合并推送；不开始 B7a-3。
- 实现提交：`1ff4da6` 规格与决策、`17d6775` 服务端聚合、`7c790dc` 图表页面与 E2E。ECharts 已在 B7a-1 固定为 `6.1.0`（Apache-2.0），本批未新增依赖；最大迁移 025，未新增迁移。
- 初次验收验证：完整 `npm run test` **515/515**；完整 `npm run build` exit 0；完整 `npm run test:e2e` 主套件 **177/177**、目录套件 **18/18**，共 **195/195**，exit 0；图表 API 专项 **6/6**、图表浏览器专项 **9/9**；`check:design-tokens` 扫描 344 个 Web 文件，现有 22、新增 0、待清理 0；本批 TS/TSX/E2E Prettier 检查与 `git diff --check` 通过。拖拽性能断言未失败，门槛未改。
- 月报、周转、库龄 1440/1280 共 6 张最终截图已复核，位于 `.local/evidence/b7a-2/`；初次专项的报表断言/空态定位与 1280 图表宽度问题均已修复，最终专项与完整 E2E 通过，未放宽超时或布局断言。报告见 [B7A_2_ACCEPTANCE.md](archive/acceptance/B7A_2_ACCEPTANCE.md)，运行日志同目录。
- 用户验收通过后的两处修正已完成：日期更正条数取同快照集合，口径条不展示 UUID；入库/出库包吨列改短标签，屏幕与 XLSX 共用。四页 1440/1280 及月报收发表头截图已复核，见 `.local/evidence/b7a-2-closeout/`。收尾完整 test **515/515**、build exit 0、token 新增 0。
- 收尾历史：完整 E2E 主套件曾两次 **180/181**、exit 1，唯一失败为盲盘下拉动画竞态；独立复验 **3/3** 通过。用户授权后仅在该用例增加下拉层隐藏条件等待，无固定延时、不改产品代码、原流程或断言门槛；「盲盘用例下拉动画竞态，已改为等待隐藏；非产品缺陷」。首次重复启动导致的 trace 临时文件错误与后续复验均保留在验收记录。
- 最终完整 `npm run test:e2e` **199/199**（主 **181/181**、目录 **18/18**），失败 0、exit **0**；盲盘及两项拖拽性能断言均通过。最终验证为 **515/199/0**（test/E2E/build exit code），token 新增 **0**；本轮只改测试与文档，同一产品代码的 test/build/token 结果沿用。无实体设备或生产验收。
- 修复 `a59fb1e` 与盲盘等待 `506685b` 均已纳入功能合并 **`49b4ab42ad8087bc61ebcbba65268ff30d3e7f94`**（`merge: b7a-2 report charts`）；checkout/merge exit 均 **0**，合并后代码树与验收分支一致。合并后通过 `codex/b7a-2-closeout` 更新本表、验收及 AUDIT_FINDINGS，再以 `--no-ff` 收尾并推送 master；不开始 B7a-3。

## B7a-1：报表共享外壳与口径控制（2026-11-14，已完成）

- 起点 `366fdcb`，分支 `codex/b7a-1-report-shell`；本批无迁移、API 或数据库变更。四个报表仍为独立页面，既有查询字段与报表语义保持不变。
- 已按 `REPORTS_PAGE_SPEC` 修正更正与调整口径；四页接入 `ReportShell`、报表收藏、禁用打印占位、页头现有三范围导出、口径/水位提示及 URL basis 控制。basis 进入查询参数与 query key，切换保留其他条件，重置筛选保留 basis。图表、汇总卡、视觉筛选、下钻、表底对账行和导出文件名均未在本子批实施。
- ECharts 可安装性通过：npm registry 元数据可读，锁定 `echarts@6.1.0`（Apache-2.0），官方 tarball HEAD 为 200，`npm pack --dry-run` 成功（12,178,508 字节）；`npm ls echarts --workspace=@wms/web` 与 Web 构建通过。依赖与许可证记录于 DECISION_LOG。
- 验证：`npm run typecheck` 与 `npm run build` exit 0；全量 `npm run test` **509/509**，exit 0；全量 `npm run test:e2e` 主套件 **168/168**、目录套件 **18/18**，共 **186/186**，exit 0。报表专项 Playwright **13/13**；四页 1440/1280 共 8 张截图存 `.local/evidence/`。`npm run check:design-tokens` 扫描 334 个 Web 文件，现有 22、新增 0、待清理 0；全部改动 TS/TSX Prettier 检查通过，三个 Markdown 文件在 HEAD 基线及当前版本均未通过 Prettier 检查，未整篇重排；`git diff --check` 通过。
- 首轮全量 E2E 的报表中文检查使用旧页头 DOM 选择器，且通用禁词断言排斥规格要求的「当前口径」；按实际页面标题语义更新 E2E 定位与报表页必需术语例外，单项复验通过，随后完整主套件与目录套件复跑全绿。拖拽性能断言未失败，复跑测得 2849.8ms/2995ms、无长任务；未更改性能门槛。
- 浏览器验证不等于模拟器、实体设备或生产验收；本批未做这些验收，也未写入开发样本库。当前仅完成 B7a-1，后续子批次未开始。

2026-12-07 P5-3 合并收口：已按用户批准的 FL-09 例外以 `--no-ff` 合并 master **`912ccc5d`** 并 push。L3 R3 @ `d6a8ee57`：单测 1004/1004、E2E 主 461/463（仅 FL-09）、目录 20/20；L3 仍记未通过，FL-09 保持 OPEN。055/056 未应用预览；下一批 P6。
2026-12-07 055/056 已应用本地预览：`maozhi_preview_ee33f6c8441a55c0` schema 56 条、末条 056；预览 P5-3 树 `dd1ad146`；health/statements/dashboard/capability/catalog 200；owner 能力/目录未配置，未写业务数据；生产未应用。

2026-12-08 P6-1 合并收口：已按用户批准的 FL-05/FL-19 例外合并 master 86846e87 并 push；L3 R3 单测 1010/1010、E2E 主 472/474、目录 20/20；FL 保持 OPEN；3 次 L3 用尽；055/056 预览已应用，P6-1 预览未重建；下一批 P6-2。

2026-12-08 P6-2 收口与 L3：最终稳定 SHA **`90cb3710`**（T1 `b31971b0`/`70eb0d67` + T2 `923cf0b2` + T3 `90cb3710`；工作区干净），T4/T5/T6 均 pass。**L3 一次常规运行通过**：完整单测 **1011/1011 pass（exit 0，58.3 分钟）**；完整 E2E **主 474/474 + 目录 20/20，failed 0/flaky 0，2/2 exit 0**；`retries=0`、未同 SHA 重跑。057 未应用预览/样本库/生产（预览仍 P6-1 树 `c8c1a109`、schema 56/末条 056、`exception_packages` 0 行无规格快照列；指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变）；**预览应用 057 需用户单独批准**。**未合并/未 push**；合并/推送须用户明确批准。验收 `P6_2_ACCEPTANCE.md`、台账 `E2E_FLAKE_LEDGER` R36、`.local/p6-2-test-ledger.md` §7。

2026-12-08 P6-2 合并收口：L3 单测 1011/1011、E2E 主 474/474、目录 20/20；合并 master cbc52248 并 push；057 已应用本地预览（schema 57，product_model_snapshot，exception_packages 0 行）；/exceptions 200；指纹不变；下一批 P6-3。

2026-12-08 P6-3 循环盘点列表/日程 requirements 门禁：T1 在 `.local/p6-3-work`、分支 `codex/p6-3-cycle-list`（起点 master `6ade3a90`）只读核对后登记 `/cycle-counts` 重做口径：日程用 `/cycle-counts/due` 全部 items 列全部启用仓库三态（已到期/未到期/未安排），8 列（范围第二行层/周期、进度含锁定格、差异两行）、状态 tabs/URL、仓库/层/周期快捷 + 高级日期/单号 + chips、进行中「更多→作废」、720px 四段新建抽屉；**保持 34 path/12 hideInMenu/20 侧栏/5 报表**，不改 API/契约/迁移/库存锁语义/权限；P6-4 详情/读数不做。详见 `P3_0E_SPEC` §16、`DECISION_LOG` P63-1…12、`CYCLE_COUNT_EXCEPTION_REDESIGN` §11。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**
2026-12-08 P6-3 循环盘点列表/日程实现与评审：T2 `379d61ec` 重做 `/cycle-counts`（日程全部启用仓三态/6 列/卡片内滚动；列表 8 列含范围/进度/差异次行；tabs 写 URL、三快捷+高级+chips、进行中更多作废、720px 四段新建抽屉承接仓库预填/冲突名；空/错/加载分区），同步旧 `cycle-count.spec.ts` 并新增 `cycle-counts-schedule.spec.ts` + `impact-map`；无 API/契约/迁移/详情/权限改动。T3 独立验证 L2 pass（定向 E2E 5/5、路由计数 34/12/20/5、定向 API 5/5、独立探针 1440 1136/1136 与 1280 1002/976、8 表头）；T4 Web/UX/IA 评审 pass（3 条 low 非阻断：1280 26px 与 §16.3 列宽算术冲突、ellipsis 无 Tooltip、旧库 409 文案 049 实为 P3-0e）。**未合并/未 push。**
2026-12-08 P6-3 集成收口与 L3（R1 未通过）：最终稳定 SHA **`379d61ec`**（T1 docs `6aa62970` + T2 `379d61ec`；工作区干净）。**L3 一次常规运行未通过**：完整单测 **1011/1011 pass（exit 0，58.5 分钟）**；完整 E2E **主 476/477（1 failed、flaky 0、exit 1）+ 目录 20/20（exit 0）**，总 exit 1；`retries=0`、未同 SHA 重跑。唯一失败 `product-code-hidden.spec.ts:20`（`/stock/query` 全量共享库 339 条、默认 50 条/页，新商品不在第 1 页；未按关键词/翻页定位），隔离 `--repeat-each=5` **5/5 通过** → **共享状态/测试数据隔离（测试侧），非产品回归**；失败冻结 `.local/evidence/p6-3-t5-l3-r1/`。**P6-3 无迁移**；预览只读（health/`/cycle-counts` 200、`X-Preview-Head=8678b275` 仍 P6-2 树、schema 57/末条 057、指纹 126/4637/1393.1562、journal 846、bucket 0、inventory_operations 16 未变）。**不可合并、未合并/未 push**；须测试修复落新 SHA + 第 2 次 L3（须用户批准）。验收 `P6_3_ACCEPTANCE.md`、台账 `E2E_FLAKE_LEDGER` R37、`.local/p6-3-test-ledger.md` §1。
2026-12-08 P6-3 第 2 次 L3 与用户性能例外：T6 `59b1667e`（仅 `product-code-hidden` 测试 +3/−1）修复 R1 共享状态失败。T7 在 **`59b1667e`** 跑第 2 次常规 L3：单测 **1011/1011 pass（exit 0，58.8 分钟）**；E2E **主 474/477（3 failed：b6i4 58 ms、list-ux inbound/outbound 51/51 ms，flaky 0，exit 1，60.3 分钟）+ 目录 20/20（exit 0，6.3 分钟）**，总 exit 1；隔离两条 spec ×5 共 20 次 **9 passed / 11 failed**，归类环境/性能阈值（FL-09 同族；新增 FL-20 观察）。**用户 2026-12-08 按 1–8 ms 性能/环境例外接受，P6-3 验收计为通过；原始 474/477 保留、不写成全绿、FL 不关闭、阈值不改。** 失败冻结 `.local/evidence/p6-3-t7-l3-r2/`。**P6-3 无迁移**；预览仍 P6-2 树 `8678b275`（health/`/cycle-counts` 200、schema 57/末条 057、指纹 126/4637/1393.1562 未变）。**未合并/未 push；合并需用户另行明确批准。** 验收 `P6_3_ACCEPTANCE.md`、台账 `E2E_FLAKE_LEDGER` R38、`.local/p6-3-test-ledger.md` §2。

2026-12-08 P6-3 合并收口：L3 单测 1011/1011、E2E 主 474/477（3 条 1–8ms longtask 用户例外）、目录 20/20；合并 master 7c16e0f9 并 push；Web-only 无迁移；预览重建 P6-3 head 3f37beee；/cycle-counts 200；下一批 P6-4+P6-5 一个发布单元。

2026-12-08 P6-4+P6-5 合并发布单元 requirements 门禁：T1 在干净工作区 `.local/p6-4-5-work`、分支 `codex/p6-4-5-stock-details`（起点 master `e1fa431c`）登记——P6-4 重做已有隐藏 `/cycle-counts/:id` 详情/读数（4 KPI/状态信息条/未盘-已盘-有差异/零账面标签/唯一主操作/作废进更多/读数按完整行身份刷新 + 新增只读 `lines/by-key`）；P6-5 新增两条隐藏路由 `/stock/warehouses/:code`、`/stock/products/:code`（KPI/表/库龄/最近变动/待发/件重桶/调整入口，不新增侧栏）；**最终 36 path/14 hideInMenu/20 侧栏/5 报表**；无迁移（下一号 058 不动）、无库存写链/锁语义/权限扩展。同时登记 **P6 组级 L3 规则**（P6G-1…P6G-10）：子批只做冒烟+定向验证；所有子批完成后在包含 P6-1～P6-5 累计代码的 P6 合并候选 SHA 上跑一次完整组级 L3；closeout 文档必须在候选 SHA 内，L3 通过后不得再追加提交（含 docs）；失败精准重跑/新 SHA 完整 L3；repeat5 不覆盖首次失败。详见 `P3_0E_SPEC` §17、`STOCK_MODULE_REDESIGN_PROPOSAL` §18、`CYCLE_COUNT_EXCEPTION_REDESIGN` §12/§13、`DECISION_LOG` P64-*/P65-*/P6G-*、`TEAM_TEST_GOVERNANCE` §15、`AGENTS.md`「P6 组级 L3 与合并候选冻结」。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-08 P6-4+P6-5 实现、子批 L2、两轮评审与 P6 组级收口：T2 `f705199d` 后端/契约（P6-4 只读 `lines/by-key` 完整行身份；P6-5 两个只读详情 API，复用读模型、只读事务、404 中文、≤200 截断明示、待发只计 open+partially_shipped、商品新增 `pageSubtotal`）；T3 `159df982` P6-4 Web（4 KPI/三态/明细状态/1280/唯一 primary/读数 by-key 刷新）；T4 `e28891e6` P6-5 Web（两隐藏路由/仓库与商品详情/入口互链/导出当前页/计数 36-14-20-5）；T9 `f0b58f7e` 修复返回来源白名单与导出/分页/库龄 Tooltip/标题图标/流水参数。T5 独立验证 L2 pass（preflight/build 0、定向 API 27/27、定向 E2E 28/28 `retries=0`、两角色探针、1440/1280）；T6 后端/契约评审 pass（4 条 low）；T7/T10 Web 评审 pass（T10 独立复跑 `stock-details.spec.ts` 8/8，剩余 low）。**无迁移（仍 057）、无库存写链/锁语义/权限扩展、读接口零写入；最终 36 path/14 hideInMenu/20 侧栏/5 报表。** T8 完成 closeout 文档并随 P6 合并候选 SHA 提交（候选 = `master@e1fa431c` + `--no-ff` 合并 P6-4/5 分支，含 P6-1～P6-5 累计代码），在候选 SHA 上执行完整组级 L3（完整 test + 完整 E2E 主/目录分别、`retries=0`）：**R1 @ `d8c9890d` 未通过**（单测 1018/1018；E2E 主 486/488、目录 20/20；2 条测试侧失败），冻结证据、隔离并修复 `73f5946a`（产品零改动）后在新候选 r2 重做完整 L3；R2 数字与逐条证据按 P6G-3 只落 `.local/p6-4-5-test-ledger.md`/`.local/evidence/p6-l3-r2/`（不进 Git），通过后候选冻结、不再追加提交；**未合并、未 push，合并/预览需用户明确批准**。验收 `P6_4_5_ACCEPTANCE.md`、台账 `E2E_FLAKE_LEDGER`「P6-4/P6-5 段」。

2026-12-09 P7-1 工作台 + P7-2 数据看板合并发布单元 requirements 门禁：T1 在干净工作区 `.local/p7-work`、分支 `codex/p7-overview-pages`（起点 master `ab5fa4b3`，P6-4/P6-5 已合并）登记——P7-1 工作台（今天先处理摘要条、4 KPI 仅今日收发带 14 天迷你线、待办 2×2 每组 3 条 + 查看全部 N、组标题各带筛选、14 天趋势 Y 轴吨刻度 + X 轴 1440 7–8/1280 5–6、最近 5/车号 6 + 查看全部、专用空态、六区块骨架、数据行 + `ⓘ`、零供应商、1440 页高 ≤2,000px）与 P7-2 数据看板（本期 4 KPI + 一句结论由 `comparison`/`aging` 派生不新增接口、每块一行元数据、两列重排、Top 前 5（1440 三列/1280 两列）、库龄/周转 120px 紧凑、按星期负载 7 柱 + 折叠 183 日热力、单据时效紧凑、统计方式文案、刷新不改 URL、1440 页高 ≤2,400px）；**保持 36 path/14 hideInMenu/20 侧栏/5 报表分析**，Web-only、不新增 API/契约/迁移/路由/侧栏/权限（必须新增 API 时停下报告）。同时登记 **P7 组级 L3 规则（P7G-1…P7G-10）**：子批只做冒烟 + 定向验证；组末在含 P7-1+P7-2 累计代码的候选 SHA 上跑一次完整组级 L3；closeout 文档入候选、L3 通过后不再追加提交（含 docs）；失败精准重跑/新 SHA 完整 L3；repeat5 不覆盖首次失败；L3 通过 ≠ FL 关闭 ≠ 可合并。详见 `OVERVIEW_PAGES_REDESIGN` §9、`WORKBENCH_SPEC`「P7 总览两页最终态」、`WEB_UX_SPEC` §14.11/§14.12、`DECISION_LOG` P7G-*/P71-*/P72-*、`OVERVIEW_UI_OPTIMIZATION_PLAN` §8、`OVERVIEW_PAGES_TEAM_ALIGNMENT` §6、`PAGE_INVENTORY` 行 01/02。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-09 P8 入库/出库页面 v3 合并发布单元 requirements 门禁：T1 在干净工作区 `.local/p8-work`、分支 `codex/p8-inbound-outbound`（起点 master `d01b3505`，P7 release unit r2 已合并）登记——P8-L 列表与预览（细列/左右冻结/列设置/序号 48px 左固定/日期完整年份与快捷/状态 tabs+count/全量 summary/批量栏替换结果条/双击与 Space 预览/Enter 详情/滚动恢复/未识别；API `summary`/`statusCounts`/`batch-preview`）、P8-F 表单与基础资料（1440 三列/1280 两列、分组/行号/吸底/草稿/提交锁/行内校验、owner 过滤/切换确认/批次新建/件重/640px 抽屉/联系档案/50 行）、P8-D 详情与确认（入库唯一吸底确认；出库唯一吸底开始/确认本次发货；840px 逐行确认；短关/更正/撤销进更多；1280 单栏；两页分别截图/验收）；**保持 36 path/14 hideInMenu/20 侧栏/5 报表**，**无页面路由/侧栏/权限点/迁移**（057 不动），API 只新增列表 `summary`/`statusCounts` 与只读 `batch-preview`，不改库存写链/确认口径/权限。同时登记 **P8 组级 L3 规则（P8G-1…P8G-10）**：子批只做冒烟 + 定向验证（契约路径触发 all 时用合同定向 spec 集）；组末在含 P6+P7+P8 累计代码的候选 SHA 上跑一次完整组级 L3；closeout 文档入候选、L3 通过后不再追加提交（含 docs）；失败精准重跑/新 SHA 完整 L3；repeat5 不覆盖首次失败；L3 通过 ≠ FL 关闭 ≠ 可合并。详见 `INBOUND_OUTBOUND_LIST_REDESIGN` §14、`INBOUND_OUTBOUND_TEAM_ALIGNMENT` §6、`INBOUND_OUTBOUND_UI_OPTIMIZATION_PLAN` §6、`PAGE_REDESIGN_SPEC`「入出库列表/表单/详情 P8 最终态」、`WEB_UX_SPEC` §14.13、`DECISION_LOG` P8L-*/P8F-*/P8D-*/P8A-*/P8G-*、`TEAM_TEST_GOVERNANCE` §17、`AGENTS.md`「P8 组级 L3 与合并候选冻结」、`PAGE_INVENTORY` 行 16–22。**只改文档，未写产品代码/测试/迁移，未合并/未 push；实现未开始。**

2026-12-09 P8 入出库组合并发布单元实现、子批 L2/评审/设计审计与组级候选收口：P8-L `eac4ad6c`（入出库列表/预览/列序/日期快捷/tabs+count/全量 summary/批量栏替换/预览与返回恢复、API 消费）、P8-F `ec43040b`（入库登记/新建编辑出库、双宽、分组/行号/吸底/草稿/提交锁、下拉/批次/件重/640px 抽屉/联系档案/50 行）、P8-D `eb011ac1`（入库唯一吸底确认；出库唯一吸底开始/确认本次发货；840px 逐行确认；短关/更正/撤销进更多；1280 单栏），加样式/交互修复 `9532557c`/`bb6bd359`/`01454156`/`f3f340d8`/`33f1000b`/`0e297c79`/`e9a366a9`/`093d941c`/`099e945f`；T2 后端 `0b614514`：列表 `summary`/`statusCounts`（同查询快照、facet 排除、失败降级 + `summaryReason` + logger）与只读 `POST /web/lifecycle/batch-preview`（1–50、逐单资格/token/数量/原业务日/原因，批量撤销逐单事务/幂等/部分成功不变）。**保持 36 path/14 hideInMenu/20 侧栏/5 报表，迁移 057，无页面路由/侧栏/权限点/写链变化。** 验证：T18 L2 pass（preflight/build 0、P8 API 5/5、合同 E2E 8/8、定向 44 spec 161/161 `retries=0`、1440/1280）、T20/T22 复核 pass、T10/T14 设计理念审计 PASS（B1/B2/H1–H5 关闭，无 blocker/high/principle gap）；B7d/V4 测试侧 flaky 入正式台账，FL-09 保持 OPEN。T9 closeout docs 入 P8 分支后由 `master@d01b3505` 重建候选 `--no-ff` 合并（含 P6+P7+P8 累计），在候选 SHA 上跑**一次**完整组级 L3；数字与证据只落 `.local/p8-test-ledger.md`/`.local/evidence/p8-l3/`；通过后候选冻结、不追加提交（含 docs）；**未合并/未 push，合并与预览需用户明确批准；L3 通过 ≠ FL 关闭 ≠ 可合并**。验收 `P8_ACCEPTANCE.md`、台账 `DECISION_LOG` P8C-1…P8C-6 与 `E2E_FLAKE_LEDGER` P8 段。

2026-12-09 设计理念审计门禁（生效）：按用户确认登记“每个 P 组/发布单元在组级 L3 前必须做设计理念审计”——参考图是参考不是像素标准，按 aligned/acceptable deviation/principle gap 三类判定；只有 principle gap 阻断 L3/合并，acceptable deviation 记录理由与影响，principle gap residual 须用户明确批准；审计由非实现者执行，报告 `.local/<组>-visual-audit.md`、证据 `.local/evidence/<组>-visual/`（不进 Git）。P8 T10 先例（B1/B2/H1/H2 未关闭前 T9 阻断）；P9（6 报表 + 对账单）组级 L3 前逐页审计；P10 及后续组适用；P7 已合并页面在 P9 组级 L3/Web 全页面验收前补审，不回滚 P7。禁止新 UI 库/字体、随意改设计系统、像素级返工。详见 `AGENTS.md`「设计理念审计（组级门禁）」、`TEAM_TEST_GOVERNANCE` §18、`DECISION_LOG` DA-1…DA-10。**只改文档，未写产品代码/测试/迁移，未合并/未 push。**

2026-12-09 P8 组级 L3 R1 失败、测试对齐与 R2：候选 `24ed91e4` 上完整单测通过；完整 E2E 主套件 17 条失败、目录 20/20 → L3 未通过。失败冻结 `.local/evidence/p8-l3/`；逐条隔离为 15 条测试漂移（P8 规格变更旧 spec 未同步：明细事实 3→4、表单分组标题、状态 chips→tabs、发货明细 1100/140、入库页脚、列表 mock 缺 summary/statusCounts、切货主确认、车号 match=exact 提示、列表量>200）与 2 条既有 FL-05/FL-09，无新增产品缺陷。测试对齐 `358f772d`（仅 `tests/e2e/`，10 files +46/−28，未删断言/未放宽阈值/未加 retries）。按 P8G-5/6/8 重建候选 `codex/p8-inbound-outbound-candidate-r2` 并重做完整组级 L3；R2 数字/证据只落 `.local`。**未合并/未 push；L3 通过 ≠ FL 关闭 ≠ 可合并。** 详见 `P8_ACCEPTANCE` §3.2/§4 R14、`E2E_FLAKE_LEDGER` P8 段、`DECISION_LOG` P8C-7。

2026-12-09 P8 组级 L3 R2/R3 未通过、T23 隔离修复与用户批准第 4 次 L3：R2 `9755fe51` 单测通过、E2E 主 1 条失败（owner 目录首屏/共享状态）、目录 20/20 → 未通过，夹具搜索 `a550701c`。R3 `2ad4cf44` 单测 1023/1024；唯一失败 `p5-2-trip-date-correction` 期望 200 得 409（月单生成全局命名锁 `p52:statement:*` 与并行 `p5-2-statements` 同月冲突；单独 3/3 通过），E2E 未执行 → 未通过。T23 改为唯一快照夹具、不占锁（`a157457c`；P8 分支 `e309be31`），原深比较断言保留。**用户批准 B：** 重建候选 R4 执行**第 4 次完整组级 L3**；R4 失败不再自动第 5 次；R4 数字/证据只落 `.local`。**未合并/未 push。** 详见 `P8_ACCEPTANCE` §3.2/§4 R16、`E2E_FLAKE_LEDGER` P8 段、`DECISION_LOG` P8C-9。

2026-12-10 P10 LIST-DEFAULT-VIEW requirements 门禁（生效）：按用户确认把原候选需求升级为可执行规格——每用户/每页最多一个**显式默认视图**（必须是已保存视图、应用效果等同手动选中），`URL 显式业务筛选 > 默认视图 > 内置全部`（非筛选键仅 `page/pageSize/sortBy/direction`），**首次查询前应用且不改写 URL**、退出默认态矩阵、双外壳菜单（内置项改名「全部」、新增重命名/设默认/取消默认、默认 `★`+「默认」）、顶部条 `默认视图：xxx × / 查看全部`（清筛选保留列设置）、停用仓库/货主忽略条件并中文提示、无法识别回落全部且不自动覆盖、本地 key `b6b-list-default-view:${identity}:${kind}:v1`（不改 views key）。**覆盖 10 页**（入/出库、操作记录、库存查询、6 报表）；`/stock`、`/stock/as-of`、`/statements`、`/stocktakes`、`/cycle-counts`、`/exceptions` 不新增入口。**Web-only：无 API/契约/迁移/权限/写链，保持 38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7**（迁移 114/最新 057）。P10 为合并发布单元：子批只冒烟+定向，组末在含 P6+P7+P8+P9+P10 累计代码 + closeout docs 的候选 SHA 上跑一次完整组级 L3，设计理念审计（10 页菜单/顶部条/失效态/双宽）由非实现者在组级 L3 前完成；closeout docs 入候选、L3 后不得追加提交（含 docs）；失败冻结/分类/隔离，修复落新 SHA 后重做完整 L3；**L3 通过 ≠ FL 关闭 ≠ 可合并**。基线 `master 6ade9c3b`（P9 已合并）；工作区 `.local/p10-work` / 分支 `codex/p10-list-default-view`；本批只改文档，未写产品代码/测试/迁移，未合并/未 push。详见 `LIST_DEFAULT_VIEW_SPEC`、`WEB_UX_SPEC` §14.15、`PAGE_REDESIGN_SPEC`「列表默认视图（P10）」、`DECISION_LOG` P10-1…P10-14、`TEAM_TEST_GOVERNANCE` §20、`AGENTS.md`「P10 组级 L3 与合并候选冻结」。

## P23 L3 R1 注记（2026-12-18，t47；append-only）

- P22+P23 合并候选 `d0b2622a` 第 1 次完整 L3 **未通过**：完整单测 **1163/1163 pass**（75.0m）；主 E2E **743 passed/4 failed**（87.7m，exit 1）、目录 **31 passed/0 failed**（10.1m，exit 0）；主未短路目录；总 exit 1（97m45s）；`retries=0`/`workers=1`/独立临时库/独占。
- 4 失败：① FL-09 既有 OPEN×2（`list-ux-a-resize` inbound/outbound longtask 54/51ms>50ms；隔离 repeat5 5/10；P23 未改该 spec/路径/`components/**`）；② 新增 p5-3×2（`ownerOption` 下拉未找到刚建货主；全量累计货主+选项窗口；隔离 repeat5 **10/10 通过** → 共享状态/测试隔离，非产品缺陷、非确定性；按纪律停下未自动第 2 次）。
- 用户决定（2026-12-18）：修 p5-3 测试隔离 + 第 2 次完整 L3；**批准 P23 的 FL-09 既有 OPEN 例外**（不关闭 FL、不写全绿、不继承 P5-3 旧例外；若第 2 次仅剩 FL-09 按**原始数字**交付候选）；**接受 AD-1/AD-6** 为可接受偏差/残余。
- 计划：T3 t45 → T8 t46 pass → T1 t47 → 新候选（`d0b2622a` + p5-3 测试修复 + T1 docs）→ T7 t48 第 2 次完整 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库）；**L3 未通过、不写通过；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；用户验收/合并/推送/预览/迁移需用户批准**。详见 `P23_ACCEPTANCE` §7.7/§7.8、`DECISION_LOG` P23-51/P23-52、`E2E_FLAKE_LEDGER` P23 段。
## P23 L3 R2 与第 3 次 L3 注记（2026-12-18，t50；append-only）

- P22+P23 合并候选 `23e446b8`/`b09902b8` 第 2 次完整 L3 R2 **未通过/不满足“仅 FL-09”交付口径**：完整单测 **1163/1163**（72.2m）；完整 E2E 主 **745 passed/2 failed**（88.9m，exit 1）、目录 **31/31**（9.4m，exit 0）；主未短路；**p5-3 修复验证 7/7**（R1 `:401/:459` 消除）；**R2 相对 R1 产品/API/契约/迁移零改动**。
- 失败 2：① **FL-09（用户批准 P23 例外内）**：`list-ux-a-resize` inbound 54ms；隔离 repeat5 inbound **1/4 过（1 passed/4 failed）**；保持 OPEN/不关/不写全绿；② **FL-05 复发（不在例外内）**：`inbound-list-toolbar:46` 第 54 行 Escape 关闭视图菜单后焦点未回「视图」按钮（Expected focused/Received **inactive** 5s）；**FL-05 已于 P21 关闭**；R1 同产品通过；R2 产品零改动；隔离 repeat5 **5/5 通过** → 环境/测试时序（焦点恢复），非本次改动引入的确定性回归；**需重开 FL-05**。
- **用户决定（2026-12-18）**：重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸；环境/测试时序）；**批准第 3 次完整 L3**（默认上限已到；原因：仅剩 FL-09 例外内 + FL-05 复发环境/时序，无新增产品/确定性缺陷）；判定口径：**仅 FL-09 与/或 FL-05 例外可为失败项 → 按原始数字交付候选，其他失败停下**；不自动第 4 次；新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 3 次完整 P22+P23 L3；**L3 后不追加提交（含 docs）**；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户。
- 详见 `P23_ACCEPTANCE` §7.9/§7.10、`DECISION_LOG` P23-53/P23-54、`E2E_FLAKE_LEDGER` P23 R2 段/FL-05 重开、`AUDIT_FINDINGS` AF-P23-13/14；**L3 未通过、不写通过**。
## P23 L3 R3 与第 4 次 L3 注记（2026-12-18，t52；append-only）

- P22+P23 合并候选 `00806e2e`（docs-only）第 3 次完整 L3 R3 **未通过/不满足“仅 FL-09 与/或 FL-05”交付口径**：完整单测 **1163/1163**（71.7m）；主 E2E **744 passed/3 failed**（101.3m，exit 1）、目录 **29 passed/2 failed**（14.5m，exit 1）→ 目录未全过；主未短路；p5-3 **7/7**；FL-09/FL-05 本轮未出现；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归。
- 失败：**FL-20 既有 OPEN**（`b6i4-resize-performance:27` inbound 70ms；隔离 repeat5 0/5）；**环境/负载超时 4 条**（`web-lists:40` stock/audit 30s；`catalog-upload-errors:15` fixture 60s、`:30` login heading 5s；隔离 10/10 通过；R1/R2 同产品通过）；均不在本轮批准例外内。
- **用户决定（2026-12-18）**：FL-20 保持 OPEN + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸）；4 条负载/超时按环境例外（**不改测试超时/断言**）；批准第 4 次完整 L3（默认上限已到；原因：R3 仅 FL-20 + 环境超时，无产品确定性缺陷）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按**原始数字**交付候选，其他产品/新增/确定性/目录失败停下；不关闭 FL/不写全绿；不自动第 5 次；新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 4 次完整 L3；**L3 后不追加提交（含 docs）**；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户。
- 详见 `P23_ACCEPTANCE` §7.11/§7.12、`DECISION_LOG` P23-55/P23-56、`E2E_FLAKE_LEDGER` P23 R3 段/FL-20 例外、`AUDIT_FINDINGS` AF-P23-15/16；**L3 未通过、不写通过**。
## P13-WX R5 设计还原与现场体验第一阶段（2026-12-20，用户确认后进行中）

- **用户确认**：R5 只读方案通过；撤回 R4 “13/13 aligned/UI 通过”结论，保留 R4 业务/测试/原始证据。第一阶段仅 6 页面/视图：发货列表、发货详情、扫码记录、手输条码、选件重、共享本行记录；其余 13 页范围保留，用户实际查看操作核心页后再阶段 2。视觉基准=原交互原型+原始设计截图；统一主题 token、原生导航/tabBar、Vant；不再自行改变整体设计语言（明显偏离说明理由/影响）。用户五点：列表四段 全部/待开始/记录中/已确认+数量（完整服务端统计）；选件重逐包 +/−、直接填本组已选总数（3→8→+1=9）、多条原子调整（优先 saveWorkList 事务/version、保留历史/原操作人、不得误撤其他行/桶/未核对他人记录）；允许最小必要只读查询补充（不改 Web/PDA 既有语义/库存写链/迁移，共享接口先写规格）；允许通过 DevTools 窗口协助添加 `P13-WX 320x568`（320×568/Dpr2，不用 375 替代）；保持验收环境 4336/DB/已有数据与服务常驻，sync 副本，不 reset/停服。
- **规格/验收**：`P13_WX_SPEC` §11、`P13_WX_ACCEPTANCE` §12 WX10-A…J、`DECISION_LOG` P13WX-15、`TEAM_TEST_GOVERNANCE` §31.8；实现/修复/自测/独立设计审查结果在完成后回填；当前状态“进行中/待验证”，不得写通过。
- **边界**：不启动最终 L3、不合并/推送/上传体验版/发布/应用业务库迁移、不干扰四组；阶段 2 不先于用户核心页实际验收；迁移仍唯一 065，063_print/064_billing 不改；D6/B9 单列。
### P13-WX R5 第一阶段完成（2026-12-20，待用户实际验收）

- 代码 `e52b6442`；docs 合同 `097f4ed4`。范围：6 视图（发货列表/详情/扫码/手输/选件重/共享本行记录）；主题 token/加性 list 查询/逐包原子数量/current-trip gating；未改 Web/PDA/迁移/四组；`apps/miniapp/project.config.json` 既有本地修改未提交。
- 验证：t8 独立设计复验 **pass，F-01…F-05 CLOSED**；t5 功能独立验证 **PASS**，V-01 CLOSED；preflight 0；miniapp **156/156**；R5 API **9/9**；R4 API **5/5**；R4 三恢复用例 3/3；独立真实后端写链 1/1；真实 4336 只读 42/42；定向 E2E outbound-work-list 5/5；文案扫描 0；390/320 同数据原图/实现并排见 `.local/evidence/p13-wx/r5-core-implementation/compare.html`。
- 当前阻塞/下一步：仅待**用户实际查看/操作六视图**的现场验收；阶段 2 未开始；不启动最终 L3/合并/推送/上传/发布/业务库迁移；验收环境 4336/DB 保持运行未 reset；真机/D6/B9 另列。
## P13-WX R6 完整原型复核与六核心视图整改（2026-12-20 用户确认）

- 用户确认《本批理解》与完整原型基线 `D:\maozhi-acrylic-wms\.local\evidence\wechat-full-prototype\WECHAT_FULL_PREVIEW.html`（SHA `935E...073C38`）；R5 设计结论仅限原对照范围，验收文档 §12.2 已追加；R4/R5 代码/测试/截图/历史保留。
- 范围仅六核心视图：outbound/detail/scan/manual/bucket/line-record；阶段2（login/stock/docs/mine/review/inbound-detail/history/catalog）待用户实际验收核心后再确认；不改四组/065；不启动最终 L3/合并/推送/上传/发布/预览重建/业务库迁移。
- 已确认 R6 合同：`P13_WX_SPEC` §12、`P13_WX_ACCEPTANCE` §13 WX-11、`DECISION_LOG` P13WX-17、`TEAM_TEST_GOVERNANCE` §31.9；G-01/G-03 逐件减少+桶聚合+他人确认、D-01 320 首屏≥2条/尽量3条、D-02 缓、D-03 选重同车切换、D-04 不加候选进度、D-05 扫/手输货主仓库、G-06/07/08 及 G-04 异常文案；单行详情自动展开。
- 数据/验收：验收 4336/DB 保持运行不 reset/不改已有用户数据；1/3 行证据用隔离临时库/夹具；完整原型 vs 实现同数据 390×844/320×568 并排，覆盖 1/3/15 行、三合同、同车两家、跨批同重、减少/总数/他人确认/换趟/409/超时/返回原行；preflight/build/定向 API+小程序/受影响 E2E；非实现者完整原型 UI/UX 审查；用户实际验收后停。
### P13-WX R6 完成（2026-12-20，待用户实际验收）

- 代码 `3f61f3ff`（39 files，全 apps/miniapp；docs 合同 `9446aea2`；docs 收口随后）；六核心视图 G-01/G-02/G-03/G-04/G-06/G-07/G-08、D-01/D-03/D-05 完成；D-02 缓/D-04 未加；未恢复旧流程。
- 开发自测 preflight/build 0、miniapp 171/171、文案0；独立功能 verifier **PASS**（真实后端/隔离夹具/320/390写链/1-3-15）；非实现者设计 t4 needs_revision → t5 → **t6 pass（F-01/F-02 CLOSED）**。E2E 受影响=无（apps/miniapp 无 Playwright E2E）；可选 outbound-work-list 受 root 并发 L3 环境未跑通、不计通过；R5 历史5/5保留；未跑完整 test/E2E/L3。
- 环境/副作用：4336 PID5352 health200、验收库未 reset/未停；02 多出空 session/空趟（0 items，已有 order/line/items/库存不改，counts仍6/4/1/1，未回滚）；1/3/15 隔离夹具已清理；DevTools 390 outbound 已登录。**待用户实际操作验收六核心；阶段2/最终L3/合并/推送/上传/发布/预览重建/业务库迁移均未启动。** 证据 `.local/evidence/p13-wx/r6-verify-report.md`、`r6-design-review/review-report.md`、`r6-impl/`。
### P13-WX R6.1 独立复核最小修复（2026-12-20 用户确认，进行中）

- 依据 `.local/evidence/p13-wx-advice/r6-review/review.md`：F-R6-01（三来源进入本行记录忽略来源会话/原趟/车号，同车换趟可自动绑定新趟）与 F-R6-02（saveWorkList 超时后并发撤回被快照冲突挡住原键重放；全部被他人撤回被误报已保存）。
- 合同：`P13_WX_SPEC` §12.8、`P13_WX_ACCEPTANCE` §14 WX-12、`DECISION_LOG` P13WX-19、`TEAM_TEST_GOVERNANCE` §31.10。仅六核心最小修复；R6 界面/逐件/聚合/历史保留；不改 API/契约/迁移/四组/Web/PDA/065；不改 4336/DB 已有数据、02 空会话/审计保留、验证写链用隔离库。
- 验收：preflight/build/定向小程序+API/必要隔离真实后端/独立复核；受影响 E2E 按真实映射；不启动完整 test/E2E/L3/阶段2/合并/推送/上传/发布/预览重建/业务库迁移。D6/B9 分别列。完成后新 SHA 交用户实际操作验收。
### P13-WX R6.1 完成（2026-12-20，待用户实际操作验收）

- 代码 `d265d21a`（12 files 全 apps/miniapp；父 docs 合同 `89938c38`）；F-R6-01/F-R6-02 CLOSED；R6 已通过界面/逐件/聚合/历史保留；未改 API/契约/Web/PDA/迁移/四组/065。
- 独立功能 verifier PASS（`r6.1-verify-report.md`）：F-R6-01 28/28；F-R6-02 隔离真实后端 A–J 全 PASS；preflight0/build0；miniapp **203/203**；定向 API **16/16**；文案 hardHits0/softCore0。独立复核 reviewer PASS（`r6.1-review-report.md`）：45/45 navigation、21/21 recovery；F-R6-01/F-R6-02 CLOSED，must-fix 0；残余 L-01…L-05 low/信息级。
- 验收环境：4336 PID5352 health200、验收库 pre/post 一致（02 空会话/空趟/审计保留未回滚）；验收副本 sync 后 582 文件一致、DevTools 已 refresh；受影响 E2E 无；未跑完整 test/E2E/L3；未合并/推送/上传/发布/预览重建/业务库迁移；D6/B9 分别列。**等待用户实际操作验收核心六视图；阶段2 需用户验收后确认。**
### P13-WX S2 剩余 8 路由连续开发（2026-12-20 用户授权，进行中）

- 用户授权在已确定剩余范围连续推进，取代逐阶段等待用户确认/转发其他会话审查的旧推进条件；保留每批只读核对、本批理解、规格决策登记；队长负责内部分工/实现/独立验证/设计审查/整改闭环；完成后正式交接并交独立全栈总审（用户指定会话读取共享工作区，意见落文件、开发组直接修复关闭）。
- 范围：全部 8 路由 `stock`、`docs`、`mine`、`review`、`inbound-detail`、`history`、`catalog`、`login`；核心六视图 + R5/R6/R6.1 证据/安全保留；完整原型 `WECHAT_FULL_PREVIEW.html` + R6 只读审计；旧回传/计划变更/未装/模拟文件不恢复；D6/B9 分列。
- 合同：`P13_WX_SPEC` §13、`P13_WX_ACCEPTANCE` §15 WX-13、`DECISION_LOG` P13WX-21、`TEAM_TEST_GOVERNANCE` §31.11。内部决策：库存/目录搜索优先双 tab+双层分列不硬加+件重查询/标签找货/资料不足；D5单码只读不扩整本目录；单据出/入只读列表/日期分组/筛选/行命中/只读详情/行折叠搜索，B9文件阻塞不放假按钮；我的/历史仓库概览双层分列+我的作业work-history+最近查看出/入引用8/首页2+历史更名不恢复旧回传；复核保留安全语义仅重组展示；登录清内部文案/统一视觉，D6另列；兼容只读查询/响应可加性扩展须先合同/测试，不改Web/PDA语义/写链/确认链/库存扣减/迁移065。
- 验证：内部非实现者独立功能验证 + 完整原型设计审查 + 整改闭环；preflight/build/定向API+miniapp/隔离真实后端/受影响E2E按真实映射；不跑完整test/E2E/L3；4336/验收DB/已有数据/02空会话保留；不改四组；当前不授权合并/推送/上传/发布/预览重建/业务库迁移/最终L3；用户实际体验状态不代签。完成后正式交接：最终SHA、范围、文件清单、原始数字、证据索引、已知问题、可操作环境；再交独立全栈总审。
### P13-WX S2 完成、内部收口与正式交接（2026-12-20，待独立全栈总审）

- 最终代码 `ec41a2ef`（父 `24c27d4e`、父 `7d09d82e`）；8 路由全部实现 + 兼容只读 API/契约；核心六视图/安全 utils 零改；不改 Web/PDA/写链/确认链/库存扣减/审计/迁移065/四组/依赖；旧流程/假按钮未恢复；D5单码只读未扩整本；B9文件阻塞；D6真机真实微信另列。
- 独立功能 s2-verifier PASS（`s2-verify-report.md`）：preflight0/build0；miniapp 291/291；P13 API 27/27（首跑外部清理临时库环境失败→恢复重试全过）；隔离真实后端3/3；页面探针45/45+43/43；核心R6.1 28/28；文案可见内部词0；4336 PID30568/DB业务表与02空会话一致（后台backup_failed通知+1、设计走查operation_attempts+5 透明未回滚）。独立设计 s2-designer t7 needs_revision（F-01/F-02）→修复→ec41a2ef→t11 **F-01/F-02 CLOSED，最终 pass**；low/info 已知项保留。
- 验收副本同步 591 源文件 diff=0（AppID/auto.device/API base 4336 保留）；4336 为加载新只读 API 同库重载一次（listener 30568/launcher 10576 health200；未 reset/清库）；DevTools 390 发货列表已登录。正式交接 `.local/evidence/p13-wx/s2-handoff.md`；**用户实际体验不代签；外部独立全栈总审待进行（意见落共享工作区文件，开发组直接修复关闭）；不授权/未执行合并、推送、上传、发布、预览重建、业务库迁移、最终 L3；完整 test/E2E/L3 未跑，E2E 不写通过**。
### P13-WX S2FS 全栈总审整改（2026-12-20，进行中）

- 用户收到 S2 总审 `s2-review/review.md` needs_revision；团队判断为**现有 S2 范围定向修复，不扩范围**；新团队处理 S2-FS-01…06，合同 `P13_WX_SPEC` §13.7、`P13_WX_ACCEPTANCE` §16 WX-14、`P13WX-23`、`TEAM_TEST_GOVERNANCE` §31.12。
- S2-FS-01 P1 库存跨快照→新兼容只读一致快照查询（单 DB snapshot、两层+标签匹配+snapshotVersion），前端统一单请求；超限拒绝；隔离并发夹具。S2-FS-02 P2 消除 80/40 页串行→服务端有界一致快照/窄查询，规模请求/耗时/行数证据。S2-FS-05 P2 单据列表批量读模型（去 N+1/全行）与10/50条性能数字。S2-FS-03 P2 复核错误兜底去原始字符串（固定业务提示）。S2-FS-04 P2 触控热区实际44px（docs chip/mine清空/审计其他）。S2-FS-06 P3 320单据筛选发现性/卡片货主仓库不同时截断。
- 范围仅 S2 现有修复；不改 Web/PDA/写链/确认链/库存扣减/审计/迁移065/四组/依赖/核心安全；不扩范围；4336/验收库保留不 reset（02空会话/后台通知等透明记录）；隔离临时库做写/并发/规模验证；内部独立功能+设计复验后提交新 SHA、逐项关闭证据 `s2-review/closure.md`；不授权合并/推送/上传/发布/预览重建/业务库迁移/最终 L3；用户实际体验不代签；D6/B9 分列。
### P13-WX S2FS 整改关闭（2026-12-20，待独立全栈总审复核）

- 最终代码 `cca7d809`（父 `27dc1034`←`a6b4860a`←`a5c17837`）；仅修复现有 S2，不扩范围；S2-FS-01…06 全部 CLOSED；设计复验新增 S2FS-D-01 已由 `27dc1034` 关闭。关闭证据 `.local/evidence/p13-wx/s2-review/closure.md`（原 review.md 保留）。
- 独立功能 fs-verifier 最终冻结 cca7d809 **PASS**：preflight0/build0；miniapp 302/302；API 30/30（6文件427s）；隔离真实后端 7/7；页面/纯函数探针 43/43+27/27+27/27；核心 R6.1 28/28；文案原始45均数据层/映射键、用户可见内部词0；范围 `a5c17837..cca7d809` 32 files仅授权、protected/core/deps/migrations126-065零改。设计 fs-designer t6 needs_revision（唯一 S2FS-D-01）→t8 27dc1034 CLOSED→t9–t11 cca7d809→t12 最终抽查 pass（390/320实拍/rect/真实点按、错误态44px、t6历史保留）。性能/并发/规模/错误/触控原始数字见报告与 closure；4336 PID34328 health200、验收副本 sync 592 diff0、DB业务/02空会话一致（仅后台通知扫描哈希变）、DevTools 390已登录。
- 待用户指定独立全栈总审复核关闭证据；不授权/未执行合并/推送/上传/发布/预览重建/业务库迁移/最终L3；完整test/E2E/L3未跑（边界不写通过）；D6/B9分列；实际体验不代签；主工作区 `dbf1cb7b` 非本团队操作、未改主工作区。
### P13-WX S2FS-R1 复审整改（2026-12-20，进行中）

- 外部全栈总审复审 `s2-review/recheck-cca7d809/total-review-r1.md` needs_revision：S2-FS-R1 P1 仓库 picker 名称包含混仓→传 warehouseCode 精确；S2-FS-R2 P1 列表服务端 labelMatch vs 明细本地 normalizeToken 不一致→明细窄查询带原 label/件重并采用同快照服务端 labelMatch，本地回退严格等价/空规范化不全匹配；S2-FS-R3 P2 复核中文夹错误码→仅安全纯业务中文，否则固定 fallback，含 recoveryResult.message 旁路。合同 `P13_WX_SPEC` §13.8、`P13_WX_ACCEPTANCE` §17 WX-15、P13WX-25。
- 仅现有 S2 定向修复，不扩范围；保留一致快照/批量单据/布局触控/R6.1/历史证据；不改 Web/PDA/写链/确认链/库存扣减/审计/迁移065/四组/依赖/核心安全；不跑完整 E2E/L3；验收 4336/DB/AppID/320 设备保护不 reset/清库/停服；隔离临时库自证；新团队、独立功能+设计复验、新 SHA、关闭证据 `s2-review/closure-r1.md`；D6/B9/实际体验未代签；不授权合并/推送/发布/预览重建/业务库迁移/最终 L3。
### P13-WX S2FS-R1 整改关闭（2026-12-20，待外部总审 R1 复核）

- 最终代码 e6d36cc1（父 0259f482）；相对父 7 files 全 apps/miniapp，WXML/WXSS 零改、API/契约/后端/迁移/写链/Web/PDA/四组/依赖/核心安全零改；范围不扩。R1–R3 全部 CLOSED；关闭证据 `s2-review/closure-r1.md`（保留原 review/closure/recheck/S2 历史）。
- 独立功能 fs-r1-verifier PASS（`s2fs-r1-verify-report.md`）：R1 66/66、R2 391/391、R3 118/118；旧探针 43+27+27；隔离真实 MySQL 新增 2/2+旧 7/7；miniapp 314/314；API 30/30；核心 R6.1 28/28；preflight0/build0；范围 protected/core/deps/migrations 零改；4336 PID34328/health200未重载/未reset；业务/02空会话/通知/工作sessions一致。设计 fs-r1-designer pass（`s2fs-r1-design-review/review-report.md`）：162张390/320实拍、982rect/0越界、可见内部词0；low R1-O1（同名仓卡底/明细scope仅名称无code，数据精确）不阻断。
- 透明：既有miniapp会话20:18:35自然过期，经captain批准在DevTools用`.local/demo-access.txt` owner尝试失败1次（INVALID_CREDENTIALS，无会话）后，用验收账号 p13wx_keeper 经开发入口成功登录1次；DB仅 sessions42→1（清理41过期+新1）、operation_log54→55（auth.login）、operation_attempts40→45（4过期自动失败+1误试，均not_applied）、notification_scan_state；业务表/02空会话/通知6/工作sessions5 SHA一致；未退出/解绑/写业务；DevTools恢复390发货列表已登录。验收副本sync e6d36cc1（7文件SHA一致，整体592diff0）。
- 边界：D6/B9分列；完整 test/E2E/L3 未跑（不写通过）；实际体验不代签；待外部独立全栈总审复核；不授权/未执行合并、推送、上传、发布、预览重建、业务库迁移、最终 L3。
### 用户环境一致性指示与 R1 后推进边界（2026-12-20，docs 登记）

- 本地 Web/API/小程序同库用于产品代码/业务逻辑；上线只替换配置/部署参数，须同 API 契约、同迁移基线、同候选 SHA；HTTPS 体验环境真实 wx.login/合法域名/真机验证按 D6/生产门禁（当前未完成不宣称）；线上问题先按环境配置/数据/设备/接口版本/产品代码分类，不默认环境，改代码须新 SHA 重验。
- R1–R3 完成后自动独立验证/设计复验/整改闭环并交外部复审（已交 `closure-r1.md`，外部 R1 结果待返回）；**R1 通过后按现有计划继续后续小程序开发，不把 Web 正式上线作为小程序通用开发前置**；继续本地 API/隔离 DB/合成数据；生产联调/真实微信/真机/Web 确认扣库存/最终 L3/合并/推送/发布仍按各自门禁，不提前声称完成。
### P13-WX S2P 后续质量收尾与环境一致性批（2026-12-20 用户授权，进行中）

- 用户“后续由你组建团队负责实现”；按已批准 S2 范围先做 low 收尾与环境参数核验，不扩功能（D5 整本目录/按型号/关联库存未另行确认，不启动；B9/D6/生产门禁未满足单列）。合同 §13.10/WX-16/P13WX-28。
- S2P-1 R1-O1 同名异码仓库在商品卡底 scope/明细头/件重仓库块标题显示名称（code）；S2P-2 O-2 320 有效空态首见清除/缩小入口；S2P-3 O-3 stock filter-trigger/applied btn-link ≥44×44；S2P-4 config develop/trial/release 与请求/门禁/AppID/API base/契约/迁移/候选 SHA 一致性只读核验+环境准备清单（真实wx.login/域名/真机/HTTPS 仍 D6/生产未完成）。仅 apps/miniapp stock/helpers/tests/config（如需）+docs；不改 API/后端/写链/迁移065/四组/依赖/核心安全；不改 R1 语义；验收环境不 reset/清库/停服；独立功能+设计复验，新 SHA/原始数字/closure-s2p.md；不合并/推送/发布/迁移/最终L3；D6/B9/实际体验不代签。
### P13-WX S2P 关闭（2026-12-20，待外部全栈总审）

- 最终代码 b30a4312（父 3a948aff ← docs 合同 b0611221；代码基线 e6d36cc1）；范围 4 files 全 apps/miniapp（stock index.js/wxss、stock-view.js、s2-stock.test.cjs）；无 API/契约/后端/Web/PDA/写链/扣减/审计/迁移065/四组/依赖/核心安全/config.js 改动。S2P-1 R1-O1、S2P-2 O-2、S2P-3 O-3、S2P-4 环境只读核验全部 CLOSED；关闭证据 `s2-review/closure-s2p.md`。
- 验证：S2P-1 64/64；S2P-2/3 34/34；S2P-4 102/102；旧 R1 66/66、R2 391/391、R3 118/118；旧探针 43+27+27；隔离真实 2/2 + 旧 7/7；miniapp 317/317；API 30/30；核心 28/28；preflight0/build0；设计 pass（133张实拍、1360rect/0越界、copy同R1基线、无新增可见内部词）。S2P-2 首轮 3a948aff 因真实 320 窗高446下 empty-reset bottom465.1 超19.1px 被 verifier 判未满足，t4 整改 b30a4312 后复验通过（reset 379.1..423.1 68×44，余量22.9px；390不变）。
- 环境：4336 PID34328 health200 未动；验收副本 sync；DB pre/post 仅 notification_scan_state 7→7，业务/02空会话一致（sessions1/oplog55/attempts45/notifications6不变）；DevTools 390发货列表已登录。环境核验无 config 缺陷需修（config/env 102/102，环境准备清单10项）；low S2P-4-O1 回环正则范围不阻断。
- 边界：内部功能 PASS+设计 pass 不代替外部总审；R1 外部复审结果待返回；D5 扩面未确认未做；D6 真实微信/域名/真机/HTTPS、B9 文件、生产联调/Web确认扣库存、用户实际体验、最终L3、合并/推送/上传/发布/预览重建/业务库迁移仍按各自门禁未完成不提前声称；完整test/E2E/L3未跑。
### P13-WX 本地 Web/API/小程序受控联动验收（L2，2026-12-20 外部 next-step，进行中）

- 外部复审 R1+S2P 通过，保留 S2P-4-O1 loopback 守卫缺口（首次 trial/release 前收紧）与本地共库无实际运行证据缺口。合同 `P13_WX_SPEC` §14 / `P13_WX_ACCEPTANCE` §19 WX-17 / P13WX-30。
- 方案：独立 integration worktree/分支由 master 35fb6f29（Web/API，063/064）合 P13 b30a4312/3c0b9ee6（065）；解决冲突并记录 local-only integration SHA；临时 DB 应用 001–065；独立 API/Web 端口 + miniapp 实际运行均指向同一临时 API/DB；不碰 4336/验收库、不合并 master/P13、不推送/发布/预览重建/迁移共享库、不扩 D5。
- 必测六类：Web 建合成出库订单/趟次→miniapp 读同单原行；miniapp 扫码/手输/选件重仅登记 work-list→Web 读同趟原行；Web 变更趟次/确认后 miniapp 刷新正确；stock_buckets/stock_journal 仅 Web 确认链改变、miniapp 零库存写/确认请求；幂等重放/版本冲突/取消/订单改品/跨批同重隔离验证；两端显示口径一致。记录两端 SHA/工作目录/API/DB 指纹/迁移版本/全部 HTTP/原始结果/创建清理日志；独立 verifier 报告 `link-verify-report.md` + `s2-review/closure-link.md`。若组合不能安全跑通先报具体技术阻塞/可行替代，不伪造。仅 L2 本地合成，不写真实微信/trial/真机/生产/最终L3；D6/B9/实际体验/最终L3不代签。
### P13-WX 本地 Web/API/miniapp 受控联动验收（L2）完成（2026-12-20，独立 PASS，交外部复审）

- integration local-only SHA `6c103d16decd42fb2c29b61103c0f542fa067c47`（branch integration/p13-wx-local；worktree `.local/p13-wx-link-work`；parents master 35fb6f29 + P13 5e022faf；代码 b30a4312/docs 3c0b9ee6）；未改 P13 产品代码、未合并 master/P13、未推送。17 冲突解决/三方树审计通过；临时 DB `maozhi_p13wx_link_l2` 迁移130sql/65组 applied65/65/checksum65/65 含063/064/065；API4346 PID20304、Web5184 PID2164真实Chromium、miniapp独立副本/DevTools窗口s4（测试AppID wx3828ad1c4f6fc5da，base4346；scanCode mock后真实页面流；边界真实页面JS+HTTP）同API/DB；4336 PID34328 health200全程不变，验收库稳定指纹基线=中=终 ece1d386…（排除自驱notification_scan_state）；清理 exit0：停4346/5184、DROP临时库/账号（仅accept schema/tempUsers0）、state/db.json删、残留none；日志保留。
- 六场景：Web真实UI创建M CK-20261220-001 e61ad805…改行1按件重/开trip1→miniapp真实DevTools读同单原行并登记6 active（scan1/manual1/select4跨批同重320kg）session0fd3866b v6/6件1.88t→Web读同session/v6一致→Web逐桶确认trip1 2件0.64t部分发货、开trip2空session确认2件0.64t→整单4包1.28t/剩余0/已出库→miniapp刷新已出库/无活动趟/review最新空只读/history第1趟6项1.88t/line-record禁提交；V换车/X取消/C计划新增行锁商品422两端一致；库存仅Web确认链改变（4个320kg桶各-1：71→69→67；journal仅5行=M4桶+B1聚合；aggregate不变；API1340请求全部库存/确认/发货写来自Web，miniapp库存/确认写=0）；幂等/冲突/取消/改品/跨批同重边界全过；库存parity 13聚合+20实桶行 mismatches=[]（257包/82.2600t+67件/21.7614t），docs列表整单实发4包1.28t与Web累计一致。
- findings：must-fix 0；F-VER-01/F-MIN-01 非must-fix（medium 标签可理解性观察）：miniapp核心出库“Web确认实发”=最新趟同趟confirmed块2包/0.64t（§9.1，同趟/同原行/唯一版本；不读order.actual*/整单累计），Web订单累计4包1.28t；同趟值2=2、2+2=4；属口径范围差异+未标“本趟”可理解性风险，建议后续P13文案/规格澄清（新SHA→重组合回归；不在集成分支改metrics）；low F-VER-02/03/04、D-MIN-02/03；S2P-4-O1 loopback守卫留trial/release前。
- 报告 `link-verify-report.md`（PASS + §10清理后终检）、`s2-review/closure-link.md`、`link-web-report.md`、`link-miniapp-report.md`、`link-integration/*`。边界：仅L2本地合成；非真实微信/trial/真机/生产/用户实际体验/最终L3；未合并/推送/发布/预览重建/共享库迁移；D6/B9分列；D5未扩；交外部复审。
### P13-WX 联调后收尾批（LINK-UX-01 / loopback / LINK-VAL-01 组合 L2，2026-12-21，进行中）

- 外部复审认可 6c103d16 共库联动证据（18项独立审计）；启动小范围收尾，不扩业务功能；保留旧证据不原地改。合同 §15/WX-18/P13WX-32。
- LINK-UX-01：confirmed 数值/算法不改（第2趟2件仍2，不改整单4）；所有confirmed派生“Web确认实发”明确“第N趟确认实发”（无活动趟/历史仍标趟次，matched=false待确认）；整单累计指标明确范围（权威来源，不自行合计/不挪用未核实actual）；覆盖核心出库列表/详情、单据详情、复核等全部位置；同步 spec/文案/决策/验收；两趟/更正撤销/无活动趟测试；390/320受影响指标区证据。
- S2P-4-O1 loopback：trial/release拒绝127/8（含127.0.0.2）、等价IPv6 loopback、localhost规范化；明确0.0.0.0/::处理；保留develop合法本地地址与fail-closed/HTTPS；不加依赖/密钥/真实外网；配置+请求前拒绝测试。
- LINK-VAL-01：新P13 SHA→新独立integration worktree基于执行时master（当前35fb6f29）+新P13→冲突/记录新组合SHA（不合并/推送/不改master/P13/用户配置）；组合上真实跑 preflight/build/定向API/迁移链守卫/定向miniapp全量（既定Vant资源准备；记录首跑环境问题与准备后结果）/受影响E2E（impact/治理；映射all冲突明确本轮定向合同规则并记账，不跳过门禁/不把未运行写通过）/必要065/064/063组合迁移演练（隔离库up/down/re-up）；不跑完整test/E2E/最终L3；复验两趟/标签/数值/桶/流水；新P13SHA/组合SHA/原始数字/关闭证据 `closure-closeout.md`；独立verifier+设计受影响证据；D6/B9/真实微信/真机/HTTPS/实际体验/最终L3不代签；B9按现有Web print/files/jobs与miniapp web-only权限差距只读重核列清单；不合并/推送/上传/发布/预览重建/共享或生产库迁移。
### P13-WX 联调后收尾批关闭（2026-12-21，独立 PASS + 设计 PASS；交外部定向复审）

- 新 P13 代码 b80c7a8b（父 19d5808e；13 files 全 apps/miniapp：config/labels/metrics/docs-view/review-view + outbound/detail/docs/review wxml + tests；无 API/后端/契约/迁移/写链/四组/依赖/用户 project.config 改动）；P13 docs 41342a0f；新组合 worktree `.local/p13-wx-close-work`/branch integration/p13-wx-close，merge 73033493（master 35fb6f29+P13 41342a0f）→8dfa0f19（仅2个master-only print/billing迁移测试补065 down）→最终 local-only **06329eda**（仅impact-map显式映射miniapp API目录6spec，非skip）；产品树同73033493；master/P13/用户配置未动、旧6c103d16未改；不合并/推送。
- LINK-UX-01 CLOSED：confirmed 数值算法不改（第1/2趟各2件不改整单4）；labels 第N趟确认实发/无活动趟历史仍辨趟次/matched=false待确认/趟次缺失兜底；docs列表整单累计实发（原确认累计投影，未叠加更正，不属同趟confirmed不自行合计；有效累计另立合同）；覆盖出库列表/详情、单据详情、复核；miniapp324/324、独立labels34/34、reproject8/8、P13定向miniapp119/119；设计80张390/320实拍，标签值80/80，无截断/溢出/错配；O-01 low兜底长标签320折2行（正常后端不可达）/O-02 docs320自然折行/O-03有效累计另合同/O-04既有折行。
- S2P-4-O1 CLOSED：config.js 完整拒绝 IPv4 127/8（含127.0.0.2及数值别名）、IPv6 ::1展开/映射/zone、localhost规范化/userinfo、0.0.0.0/::；请求前0请求；develop 本地/LAN保留；trial/release HTTPS/缺失明确错/未知fail-closed/不回落localhost；无新依赖/密钥/外网；独立182/182 hard（旧88/182，94失败关闭）；8 soft仅isLoopbackBase未指定返false但isUnspecifiedBase+resolve/request正解；API base仍空，D6未验证。
- 组合 L2（06329eda）：preflight0（42.1s）；build0（77.4s）；API P13 31/31、既有受影响49/49；迁移守卫有效23/23（首跑21/23为master-only print/billing测试未补065 down→8dfa0f19仅修测试复跑5/5+其余21/21，不改断言）；master守卫17/17+9/9；Web单测7/7（loader仅stub UI sibling不改断言）；miniapp先按既定miniprogram_npm准备Vant1.11.7资源466文件后324/324；impact首跑fail-closed5 miniapp API目录未映射→补映射后exit0(all主165+目录10)，impact单测18/18；按P13治理§31.2既有定向规则执行R3 8spec 30 passed/0 failed/0 skipped/0 flaky(5.1m)，其余167spec/目录套件未跑不写成通过；迁移演练隔离库：65 applied→065 down/up→064/063 down→全量re-up，checksumsStable/repeatUpIdempotent true，清理；不跑完整test/E2E/最终L3。
- 两趟复验新隔离库/API4347/Web5185：CK-20261221-001，6 active项6件1.88t→确认1第1趟2件0.64t/整单2→确认2第2趟2件0.64t/整单4件1.28t；4×320kg桶各-1、journal4行、aggregate SHA不变、作业保持active；TWO_TRIP_PROOF_OK；独立复算17/17；旧6c103d16证据重核8/8未改；清理exit0（4347/5185/4313/5176空闲、临时库/账号清、state/db.json删）；4336 PID34328 health200全程不变，验收库110业务表SHA一致（仅4张4336运行期表自驱变化非本批写入）。独立 close-verify PASS must-fix0（审计14/14、B9只读14/14、终态8/8）；设计 close-designer PASS must-fix0（80张/80读回）。
- B9只读重核：master基线已含Web B9 print 23路由全部requireChannel(web)（11 admin；含/print/jobs/:id/file PDF/XLSX、/print/aliases/template XLSX）；/web/exports、scan-records.xlsx、statements print、maintenance全web-only；miniapp Bearer必403、无文件页/API/download；差距B9-G1…G5“Web B9已存在但全Web-only；miniapp缺合同端点/归属鉴权/页面下载/D6域名真机”（旧“接口未稳定”不沿用，不绕过，不实现）。报告 `closeout-verify-report.md`、`close-design-review/review-report.md`、`close-l2-report.md`、`closure-closeout.md`。边界：仅本地合成/组合L2；非真实微信/trial/HTTPS/真机/相机实扫/生产/实际体验/最终L3；未授权/未执行合并/推送/上传/发布/预览重建/共享或生产库迁移/完整test/E2E/最终L3；D6/B9仍单列；D5未扩；交外部定向复审。
## P13-WX NAV-01 四个主 Tab 图标缺失定向整改批（2026-12-21，进行中/OPEN）

- **依据**：用户指出发货/库存/单据/我的四个底部主 Tab 只有文字没有图标；外部只读核对 `s2-review/visual-nav-followup.md`、`s2-review/tabbar-fix-instruction.md` 确认 source、local-only 组合、验收副本 `tabBar.list` 四项均缺 `iconPath`/`selectedIconPath`，正确完整原型 `.local/evidence/wechat-full-prototype/WECHAT_FULL_PREVIEW.html` 的 tabs 映射与四个 symbol 有图标；此前外部视觉审查漏掉公共底栏。属已确认完整原型设计的既有还原缺陷定向修复，不是新增业务功能，无需等待 Web 上线或 D6；根因是产品配置/资源缺失，不是缓存/刷新/登录/上线环境，不能推回用户。用户已给范围内连续开发授权。**NAV-01 OPEN；此前小程序整体视觉验收未完成。**
- **前置/只读基线**：P13 `codex/P13-WX` HEAD `04bfa9d3`（代码 `b80c7a8b`）；master `35fb6f29`；已审计 local-only 组合 `integration/p13-wx-close` `06329eda`（worktree `.local/p13-wx-close-work`）；验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、develop API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568` 必须保护）；P13 worktree 既有用户本地 `apps/miniapp/project.config.json` 修改（`M`）绝不暂存/提交/还原。旧 R1/S2P/收尾批的限定 PASS 按原范围保留，不外推为整体视觉通过。
- **范围**：仅 NAV-01 四主 Tab 图标+必要原生 `tabBar.list` `iconPath`/`selectedIconPath` 配置、包内本地 PNG 资源（建议 `apps/miniapp/assets/tabbar/` 下 8 文件，81×81px、≤40KB、透明底、同一套线性轮廓）、结构/资源测试与正式 docs。图标取自正确完整原型：发货=`CarOutlined`、库存=`InboxOutlined`、单据=`FileTextOutlined`、我的=`UserOutlined`；普通态用既有 `tabBar.color` `#697880`、选中态用既有 `selectedColor` `#315a78`；不改既有颜色、中文标签、顺序、`pagePath`；保持原生 tabBar（无 custom-tab-bar/网络图/emoji/临时字形/新 UI 库/字体），不改整体信息架构，保持点击切换、选中态与页面一致、bottom 安全区、四页最后一屏/最后卡片/操作入口不被底栏遮挡。结构/资源测试须：四项非空路径、8 资源真实存在/非空/合法包内路径/有效 PNG/尺寸/≤40KB/非透明像素/普通与选中颜色区分、进入发布包（不被 `miniRoot`/`packOptions.ignore` 等排除）、保留原四入口/路由/原生 tabBar 断言、不能只测文字通过就签图标通过、须对基线缺图标失败（red→green）。跑相关定向小程序测试、`check:preflight`、必要 `build`；**不跑完整 `npm test`、完整 E2E、最终 L3**。
- **组织与交付**：一队 `registrar`/`implementer`/`integrator`/`verifier`/`designer` 均 `high`；DAG requirements→implementation→integration+evidence→独立 verification 与 design review→docs closeout。交付新 P13 代码 SHA、P13 最终 HEAD；新独立 worktree `.local/p13-wx-nav-work`/branch `integration/p13-wx-nav` 以已审计 `06329eda` 为基础合入新 P13 HEAD，记录 parents/tree 审计，不改 master/旧组合/P13 源/用户配置，不合并/不推送；验收副本最小同步并保留 AppID/4336/P13-WX 320x568/本地配置，三者一致性证据；390×844 与 320×568 实际验收 DevTools 逐一点击四主 Tab 的 8 个选中态，每态含完整底栏+页面底部的原始截图、首屏/底部、点击与路由日志、视口/页面状态；独立功能验证报告；独立设计复验报告（公共壳单独验收项：原生标题区、底部四 Tab、普通/选中态、选中高亮一致、安全区、内容底部留白/最后内容不遮挡，对照正确完整原型，不以局部指标/哈希/单测替代）；关闭证据 `.local/evidence/p13-wx/s2-review/closure-nav.md`；正式 docs 回填（`P13_WX_SPEC` §16.6、`P13_WX_ACCEPTANCE` §21、`DECISION_LOG`、本文件、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.23，历史只增不改）。
- **不做项/边界**：不改 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移；不扩 D5/B9/D6；不合并 master、不推送、不上传体验版、不正式发布、不重建预览、不迁移共享或生产库、不停止/重置 4336 或写验收库业务数据、不跑完整 E2E 或最终 L3；不代签真实微信/真机/HTTPS/用户实际验收；修复前整体视觉 OPEN，完成后也仅本批范围交外部复核。详见 `P13_WX_SPEC` §16、`P13_WX_ACCEPTANCE` §21 WX-19、`DECISION_LOG` P13WX-34、`TEAM_TEST_GOVERNANCE` §31.23。

### P13-WX NAV-01 四个主 Tab 图标缺失定向整改关闭（2026-12-21，本批内部验证+设计复验通过，待外部复核）

- **新 P13 代码 SHA `8f03fe2598b6d5c98a8f7dd802ac669426fbd0a6`**（父 `6521442b` t1 合同 docs，tree `ad250e41…`，subject `fix(p13-wx): add native tabbar icons for four main tabs`；10 files 全 apps/miniapp：`app.json` 四项各加 `iconPath`/`selectedIconPath`、`assets/tabbar/` 8 PNG、新增 `tests/tabbar-icons.test.cjs` 645行/6项；`structure.test.cjs` 未改；无 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移/依赖/字体/UI 库/页面逻辑改动）。P13 最终 HEAD 为代码 SHA 之上的收口 docs-only 提交（完整 SHA 见 `closure-nav.md`/`nav-close/close-report.md`）；工作树仅剩用户既有 ` M apps/miniapp/project.config.json`（SHA `f4285f64…`，未暂存/提交/还原）。
- **图标方案**：正确完整原型 tabs/symbol：发货 `CarOutlined`、库存 `InboxOutlined`、单据 `FileTextOutlined`、我的 `UserOutlined`；8 PNG 81×81 RGBA8 透明底 530–1409B，普通非透明像素精确 `#697880`/选中 `#315a78`，同入口同 alpha 仅换色、四入口互异；原生 tabBar 既有颜色/标签/顺序/pagePath 保持，custom 未启用、无 custom-tab-bar/网络图/emoji/临时字形/新 UI 库/字体；无页面样式改动、无底栏遮挡。详见 SPEC §16.6、`nav-impl/report.md`。
- **新 local-only 组合 `a4c155fdd6e418abfb051d47bc022cf8e2ca8aa8`**：worktree `.local/p13-wx-nav-work`/branch `integration/p13-wx-nav`，parents 旧已审计组合 `06329eda` + 新 P13 HEAD `8f03fe25`，tree `ed989a78…`，merge-base `41342a0f…`，`--no-ff`；两 docs 冲突 keep-both，无适配提交；相对旧组合 16 文件（miniapp 10+docs 6），apps/miniapp 138/138 与代码 SHA 一致；master `35fb6f29`、旧组合 `06329eda`/旧 worktree 未动；不合并/不推送；local-only 不称最终合并候选；组合含代码 SHA，不含其后收口 docs-only 提交。
- **验收副本最小同步/一致性**：`.local/p13-wx-acceptance/project` 仅同步 10 文件（`app.json`、8 PNG、`tests/tabbar-icons.test.cjs`），130→139；与 P13 代码 136/138 内容一致（仅 `config.js`/`project.config.json` 预期本地差异+未跟踪 private config），8 PNG 三处原字节相同、`app.json` 解析后四项路径一致；保留 AppID `wx539425b4fa0aacac`、API base `4336`、设备 `P13-WX 320x568`、配置三哈希与 `miniprogram_npm` 466 文件；4336 PID34328 health200 全程、未重启/停服/重置/清库/写业务数据；验收副本只读定向 10/10 exit0。
- **原始数字**：t2 source 定向 `structure+tabbar-icons` 10/10 exit0（墙钟239.8ms）、miniapp 显式 29 文件 330/330 exit0（1324.4ms；非根 `npm test`）、`check:preflight` exit0（58.52s）、`build` exit0（99.42s，Webpack Compiled 39.13s）、`git diff --check` exit0；基线 `04bfa9d3` 缺图标 app.json 运行新测试 exit1、6 tests/2 pass/4 fail→修复 6/6；t2 12 缺陷变异全杀。t3 组合定向 10/10 exit0（414.1ms）、显式 29 文件 330/330 exit0（1297.9ms）、preflight exit0（44.37s；前两次 exit2 为环境准备：stale `@wms` junction、未生成 `.umi`，日志保留、未改源码/断言）；组合未跑 build。未跑完整 `npm test`/完整 E2E/最终 L3。
- **实际 DevTools 8 状态**：390×844 与 P13-WX 320x568 各四选中态；8/8 真实 CUA 底栏点击成功且 route+title 切换正确（每视口 库存→单据→我的→发货）；32 张状态 PNG（16 原始首屏/底部+16 整窗）+3 附加整窗+8 state JSON，`final-audit` 189/189；8/8 到 maxScroll、末内容 bottom≤windowHeight、下方越界0；余量 390 发货50.5/库存50.5/单据50.2/我的63.9px，320 发货16.5/库存16.5/单据16.0/我的30.3px；原始 PNG 301×650/365×648 为窗口缩放输出（逻辑视口以 systemInfo 为准）；会话自然保持已登录、未过期/未重登，结束 390/发货/health200。索引 `nav-devtools/index.md`。
- **独立验证/设计**：t4 verifier（非实现者/非证据作者）**PASS，must-fix 0**：独立探针/8 PNG 解码/原型 softIoU 0.9845–0.9936/独立复跑 source combo acceptance 10/10、source combo 330/330、独立 25 例变异全符合预期（1 对照 pass+24 缺陷全拦，基线 app.json exit1/2 pass/4 fail）、自点 DevTools 8/8、integrator 证据审计 377/377；报告 `.local/evidence/p13-wx/nav-verify-report.md`。t5 designer（非实现者/非 t3 证据作者）**pass，must-fix 0，principle gap 0**，公共壳单独验收项 A1–A6 **6/6 aligned**，8 状态×首屏/底部16画面逐张审阅+独立像素审计16/16+自点8/8与 t3 一致；acceptable deviations D-01…D-05、残余 R-01…R-06（low/info 不阻断）；报告 `.local/evidence/p13-wx/nav-design-review/review-report.md`。
- **关闭**：NAV-01 OPEN→CLOSED（本批内部验证+设计复验通过，待外部复核）；关闭证据 `.local/evidence/p13-wx/s2-review/closure-nav.md`；收口报告 `.local/evidence/p13-wx/nav-close/close-report.md`；正式 docs 回填六份 + P13WX-35。**不签小程序整体视觉验收通过**：修复前整体视觉未完成，本关闭仅本批范围交外部复核，旧 R1/S2P/收尾批局部 PASS 保留原范围。边界：不改 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移；不扩 D5/B9/D6；不合并 master/不推送/不上传体验版/不发布/不重建预览/不迁移共享或生产库/不跑完整 E2E 或最终 L3；不代签真实微信/真机/HTTPS/用户实际验收。

## P13-WX PA-01/PA-02 P1 修复批（2026-12-21，进行中/OPEN）

- **依据**：共享全页面审查 `.local/evidence/p13-wx/page-audit-8f03fe25/review.md` 与 `findings.json` 判定 2 项 P1 OPEN、整体页面体验审查未通过：**PA-01** 320 宽度选件重总件数弹窗父级按钮各 114×44（x=42..156/164..278），Vant 内层 `.van-button` 各 184×44（x=42..226/164..348）→ 重叠约 62px、第二按钮右溢视口 28px，复核待确认、手输/扫码待确认卡、库存“按标签找货”弹层同类待逐项复核；根因 `class="btn-grow"` 落在 van-button host（`flex:1;min-width:0` 收缩）而内部 `.van-button` 仍按固有宽度渲染。**PA-02** 库存页输入“绝不存在的型号TEST”未提交时 `keyword`/`appliedFilterText` 已变新词，但列表仍 9 项、快照仍 `sha256:93c8…c7af`、请求数 24 未增；`searchNow` 后 0 项、快照 `sha256:1b3e…e8b7`、请求数 25；根因 `keywordChanged` 立即 `updateFilterMeta` 而结果仅 `searchNow`/`load` 更新，草稿被显示为已应用。审查可选改进（catalog 文案去重、320 首屏、动态字体等）不在本批。用户已给范围内连续开发授权。**合同登记时 PA-01/PA-02 均 OPEN；整体页面体验审查未通过。**
- **前置/只读基线**：P13 `codex/P13-WX` HEAD `7f1eb32f`（代码 `8f03fe25`，NAV-01 四主 Tab 图标修复已在本批范围关闭、待外部复核）；master `35fb6f29`；已审计 local-only 组合 `a4c155fd`（worktree `.local/p13-wx-nav-work` / branch `integration/p13-wx-nav`）；验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、develop API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、本地 `project*.json`/`config.js`/`miniprogram_npm` 必须保护）；P13 worktree 既有用户本地 `apps/miniapp/project.config.json` 修改（`M`）绝不暂存/提交/还原。旧 NAV-01/R1/S2P/收尾批限定 PASS 按原范围保留，不外推为整体页面体验或整体视觉通过。
- **范围**：仅 PA-01/PA-02 及必要测试/证据/docs（六份正式 docs 续号：`P13_WX_SPEC` §17、`P13_WX_ACCEPTANCE` §22 WX-20、`DECISION_LOG` P13WX-36、本文件、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.25）。**PA-01**：所有随视口伸缩的 van-button 行（至少 bucket L20-21/L260-261、line-record L20-21/L139-140/L230-231、manual L20-21、scan L20-21、review L21-22/L329-330、mine L6-7/L21-22、stock L507-514 及全量扫描同类 `.btn-grow` van-button），使内部真正可见/可点击 `.van-button` 跟随 host/父容器收缩并填满（优先 Vant 官方 `block` + host `.btn-grow`，或经证明等价方案）；禁止只改 host 宽度/overflow 裁切/删按钮/缩短隐藏文案/缩小字体/改 Vant 库或 npm 资源/引新 UI 库字体；320/390 内部 rect 完整在父容器与视口内、相邻不重叠、宽≈host、高≥44px、文字完整、取消与主操作各自内部中心独立命中可点击，不以 host 外框代替内部实测；新增/更新结构回归测试（全量扫描 `pages/**/*.wxml`，凡 `van-button` class 含 `btn-grow` 必带真值 `block`，缺/`block="{{false}}"` 必败、基线及移除 block 变异必败）并保留实际 DevTools 内部 rect 审计。**PA-02**：`pages/stock/index.js`（及必要 WXML/WXSS/文案）分离草稿 `keyword` 与已应用关键词，一切已应用派生（`appliedFilterText`/筛选计数/`filterLabel`/`clearableEmpty`/空态/列表/快照）只来自已应用条件；输入只更新草稿、不触发查询、不改已应用摘要/计数/列表/版本/请求数；草稿与已应用不同时库存页有明确可见“未应用/按搜索键查询”提示（320/390 可见，true/false 测试）；`searchNow`/`applyFilters` 提交草稿为已应用并单次新一致快照请求，pending 不保留旧列表冒充新结果，成功/空/失败/重试均使摘要、空态、列表来自同一已应用请求/快照；`ownerChange`/`warehousePicked` 只用已应用词不静默采用草稿；`clearSearch`/`resetFilters`/`clearAllFilters` 同时清空草稿与已应用并重载；`retry`/`onShow`/`refresh`/明细/按标签找货/`snapshotParams`/`scopeKey`/`labelKey` 只用已应用词，草稿不泄漏进请求/快照键；保留一致快照单请求/校验/阻断/竞态取消，不新增自动防抖查询（除非先报 lead 并证明不增请求面）；不改 API/后端/契约/快照校验/安全语义；已有测试不放宽/不删除，新增状态机覆盖输入前/编辑中/提交中/成功/空结果/失败重试/清除/重置/applyFilters 提交草稿/owner 与 warehouse 不采用草稿/提示 true-false/空白口径。
- **组织/测试/交付**：新团队 `p13-wx-pa`（`registrar`/`implementer`/`integrator`/`verifier`/`designer` 均 `high`）；DAG requirements→implementation→integration+DevTools evidence→独立 verification/design review→docs closeout。定向测试：新增/更新 PA-01 结构回归 + PA-02 状态机；运行 `apps/miniapp/tests` 显式清单全量定向（**非**仓库根 `npm test`）、定向 structure/tabbar（NAV-01 不回归）、`npm run check:preflight`、`npm run build`；记录原始 pass/fail/skipped、exit、耗时、日志与 SHA；基线 `8f03fe25`/`7f1eb32f` red→修复 green + 变异敏感性。交付新 P13 代码 SHA（仅 apps/miniapp 本批必要 WXML/JS/WXSS/文案/tests）、P13 最终 HEAD；新 local-only 组合：以 `a4c155fd` 为基础新建 `.local/p13-wx-pa-work` / branch `integration/p13-wx-pa` 合入新 P13 HEAD，记录 parents/tree/冲突/与旧组合差异，不改 master/旧组合/旧 worktree/P13 源/用户配置，不合并/不推送，local-only 不称最终合并候选；验收副本仅最小同步 t2 改动文件（保留 AppID `wx539425b4fa0aacac`、base 4336、设备 `P13-WX 320x568`、`project*.json`/`config.js`/`miniprogram_npm`；不整目录覆盖/不 reset/不清库/不停 4336/不写业务数据/不退出解绑；登录过期按既有开发兼容流程并透明记录）；390×844 与 320×568 实际验收 DevTools 复验证据（PA-01 内部 rect 审计全受影响行、INJECTED 标注；PA-02 输入前/编辑中/提交中/成功/空结果/失败/重试/清除的状态、请求、快照与截图；NAV-01/公共壳无回归抽检；PNG/JSON/日志落 `.local/evidence/p13-wx/pa-*`）；独立 verifier 功能验证（非实现者，PASS/needs_revision + findings）与独立 designer 设计复验（非实现者；受影响面 + 公共壳回归单独验收项，对照正确完整原型，pass/needs_revision）。
- **不做项/边界**：仅 PA-01/PA-02 及必要测试/证据/docs；不改 API/后端/契约/Web/PDA/数据库迁移/库存发货确认作业记录语义/快照校验/权限/依赖；不顺手做审查可选改进（catalog 文案去重、320 首屏、动态字体等）或扩 D5/B9/D6；不合并 master/不推送/不上传体验版/不发布/不重建预览/不迁移共享或生产库/不跑完整 `npm test`、完整 E2E 或最终 L3；不代签真实微信/真机/HTTPS/用户实际验收；**不将整体页面体验审查/小程序整体视觉记为通过**（PA-01/PA-02 关闭仅本批范围、待外部复核）；不重建/猜测改写审查造成的“最近查看”本地记录（透明说明）。
- **关闭证据/指针**：`.local/evidence/p13-wx/pa-requirements/report.md`（本合同登记）、`.local/evidence/p13-wx/pa-*`（实现/集成/DevTools/独立验证/设计复验证据）、关闭证据 `.local/evidence/p13-wx/s2-review/closure-pa.md`。详见 `P13_WX_SPEC` §17、`P13_WX_ACCEPTANCE` §22 WX-20、`DECISION_LOG` P13WX-36、`TEAM_TEST_GOVERNANCE` §31.25。合同登记时全部 OPEN，收口时回填关闭记录。

### P13-WX PA-01/PA-02 P1 修复批关闭（2026-12-21，本批内部验证 + 设计复验通过，待外部复核）

- **结论**：合同 `P13_WX_SPEC` §17 / `P13_WX_ACCEPTANCE` §22 WX-20 / `DECISION_LOG` P13WX-36→37 / `TEAM_TEST_GOVERNANCE` §31.25→§31.26。PA-01、PA-02 由 OPEN→CLOSED（仅本批范围，待外部复核）；**整体页面体验审查（14 路由）仍未通过/未完成**，旧 NAV-01/R1/S2P/收尾批限定 PASS 保留原范围。
- **新 P13 代码 SHA**：最终 **`5c1e966d6e2b0b0a4fa4ae4eebddf91eac53db40`**（t7 repair，父 t2 `746946b266823e052ce2c1ba15d76e9ee68b9192`，tree `895278d6b9525f672d04be062f10f232334fd18c`，subject `fix(p13-wx): enforce inner van-button width on narrow screens`；8 files +132/-30：7 页 WXML + `tests/pa-fixes.test.cjs`）；含 t2 **`746946b266823e052ce2c1ba15d76e9ee68b9192`**（父 t1 合同 docs `cbaf174e`，tree `2d3ef676…`，subject `fix(p13-wx): fix small-screen button overflow and stock search draft sync`；11 files +1553/-33）。本批共 11 个 `apps/miniapp` 文件（7 页 WXML、stock JS/WXML/WXSS、新增 `tests/pa-fixes.test.cjs` 1,560 行/14 项、更新 `tests/pages-smoke.test.cjs`）；无 API/后端/契约/Web/PDA/迁移/依赖/Vant 源码/`miniprogram_npm`/`app.json`/`assets`/配置改动；用户本地 ` M apps/miniapp/project.config.json`（SHA `f4285f64…0ea35e`）未暂存/提交/还原。P13 最终 HEAD 为代码 SHA 之上的收口 docs-only 提交（仅六份 docs；完整 SHA 见 `.local/evidence/p13-wx/pa-close/close-report.md`）。
- **PA-01**：27 个 `.btn-grow` van-button 全部真值 `block` + `custom-style="width: 100% !important; min-width: 0 !important;"`（Vant `customStyle`→内部原生 `<button>` inline style 压过微信默认 184px；t2 仅 `block` 经真实 DevTools 无效，RED 基线 `746946b2` 保留 13 状态）。最终 390×844/320×568 各 14 状态=**30 行/56 内部按钮全 PASS**：内部 rect=host（maxWidthDelta 0px）、重叠 0、右溢父行/视口 0、高 44、gap=CSS 8/10/6、文字全完整在内部按钮内（320 `mine-hidden` 首枚两行完整未截断=D-01 acceptable deviation 不阻断）；命中 28 次运行/独立 64 步全 PASS、requestsDelta 0、blockedWrites 0；320 总件数弹窗 host=内部 42..156/164..278（114×44）、390 143×44、320 标签弹层 142×44、390 177×44。
- **PA-02**：`pages/stock/index.js` 新增 `appliedKeyword`/`keywordDraftDirty`；`keywordChanged` 只改草稿与只读提示“关键词尚未应用，按搜索键查询”（320 `14..306×103..127.8`、390 `14..376×103..127.8` 单行），不查询；已应用摘要/计数/`filterLabel`/`clearableEmpty`/空态/列表/快照及 `snapshotParams`/`scopeKey`/`labelKey`/明细/标签/重试只读已应用词；`searchNow`/`applyFilters` 提交并单次一致快照请求、pending 中性无旧列表、成功/零结果/失败/重试同源；`clearSearch`/`resetFilters`/`clearAllFilters` 双清；owner/warehouse/onShow/refresh 不采用草稿；不新增自动查询、不改快照校验/门控/取消/安全/业务语义。t3 两视口各 6 组 PASS；t4 独立两视口×14 阶段各 52/52 断言全 PASS（编辑中 9 组 `93c8…c7af` Δ0 请求；零结果 0 组 `1b3e282f…e8b7`；正向 H815B 2 组 `9dc47bdc…`；清除/重置恢复 `93c8…c7af`；草稿态 owner `OWN-JC` 8 组、+WH-EH 4 组不含 keyword；INJECTED 失败/失败中编辑/retry 只用已应用词；仅 GET、blockedWrites 0）。
- **原始数字**：`tests/pa-fixes.test.cjs` 14 项；source 定向 70/70、miniapp 显式 30 文件 344/344；t7 `check:preflight` exit 0 79.31s、`npm run build` exit 0 122.08s（提交前同 tree `895278d6…`）、diff-check exit 0（t2 为 126.16s/216.06s）；基线 `7f1eb32f` 同测试 14 tests/2 pass/12 fail（26 处 block 缺失，exit 1）→修复 14/14；变异 M01–M15 15/15、R01–R13 13/13、t4 独立 V01–V23 23/23 全拦；未跑完整 `npm test`/E2E/最终 L3/API/Web/PDA，t4 仅复核 t7 preflight/build 原始日志。
- **新 local-only 组合**：**`f135e32bfa720389ecb3593e209c2947b6c7d68a`**（`.local/p13-wx-pa-work`/`integration/p13-wx-pa`，tree `a02f2740e4a626eb15cdd7eab7f30aaeadf2b18d`，parents `8476ee28`+`5c1e966d`，merge-base `746946b2`；链 `a4c155fd→8476ee28（合 t2）→f135e32b（合 t7）`；`--no-ff` 无冲突、无适配提交、worktree clean；相对旧组合 `a4c155fd` 17 files=11 miniapp+6 docs（含 P13 侧 `7f1eb32f` NAV 关闭 docs 与 `cbaf174e` PA 合同 docs）+1808/-47；`apps/miniapp` 与 P13 `5c1e966d` 139/139 blob+mode 一致）；组合① 344/344+preflight exit 0 151.63s，最终组合 344/344+preflight exit 0 90.72s（组合未跑 build）；master `35fb6f29`、旧组合 `a4c155fd`/旧 worktree 未动；不合并/不推送，local-only 不称最终合并候选。
- **验收副本最小同步/保护**：`.local/p13-wx-acceptance/project` 源 139→140，仅最小同步本批 11 路径（t2 11 文件：10 改+新增 `tests/pa-fixes.test.cjs`；t7 delta 8 文件：7 WXML+`tests/pa-fixes.test.cjs`）；与组合 137/139 内容一致（118 raw+19 EOL）+仅 `config.js`/`project.config.json` 预期本地差异+本地 private config；验收副本只读定向 24/24。保留 AppID `wx539425b4fa0aacac`、base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`、`project.config.json 2f3b5a4d…b65754`/private `1827afb4…e2d51`/`config.js 1ed1f0b9…0e90dde`/`app.json 98c7cb7b…`、`miniprogram_npm` 466 文件/421,950 字节；4336 PID 34328 health 200 全程、未重启/停服/reset/清库/写业务；会话自然保持登录，未过期/未重登/未退出/未解绑；未进详情、未新增“最近查看”变化，不重建/猜测改写审查造成的 `maozhi_recent_orders`；终态恢复 390/发货/已登录/health 200、无 guard/注入残留。
- **独立验证/设计**：t4 verifier（非实现者/非证据作者）**Verdict=PASS，must-fix 0**，残余 R-01…R-07 low/info；报告 `.local/evidence/p13-wx/pa-verify-report.md`、证据 `pa-verify/`（独立扫描 14 WXML/79 van-button=27 btn-grow 全合格+52 非 btn-grow 无遗漏伸缩行；独立复跑源/组合 70/70 与 344/344、验收 24/24；23 变异全拦；独立 DevTools 两视口×14 状态/每视口 32 步命中全 PASS；复核 t3 107/107 与 81 PNG 哈希）。t5 designer（非实现者/非 t3 证据作者）**Verdict=pass，must-fix 0（blocker/high/medium/low 0）、principle gap 0**：PA-01 受影响 320/390×14 状态与 PA-02 各态 aligned，**公共壳单独验收项 6/6 aligned**（A1 原生标题区/A2 底部四 Tab 图标/A3 中文标签与顺序/A4 选中高亮/A5 安全区/A6 底部留白与末内容不遮挡；NAV-01 无回归）；acceptable deviations D-01（320 mine-hidden 首枚两行 8+1 孤字、完整未截断/130.5×44 可点、不阻断）/D-02（原型即时过滤 vs 既有按搜索键提交+提示）/D-03（等宽/顺序沿既有组件语言）/D-04（Vant small 字号既有差异），残余 low/info 7 条；报告 `.local/evidence/p13-wx/pa-design-review/review-report.md`（自测 16 PNG/46 JSON，独立核对 t3 28+28 JSON/64 步/验收 16/16 blob 一致）。NAV-01/公共壳抽检：四 Tab×两视口 8 张 switchTab 截图正常、`tabbar-icons` 6/6、app.json/8 PNG 未改；本批 CUA 底栏点击未生效改用 switchTab（透明记录，上一批 NAV-01 证据仍为原范围）。
- **关闭/边界**：PA-01、PA-02 CLOSED（本批内部验证 + 设计复验通过，待外部复核）；关闭证据 `.local/evidence/p13-wx/s2-review/closure-pa.md`；收口报告 `.local/evidence/p13-wx/pa-close/close-report.md`；正式 docs 回填六份（SPEC §17.7、ACC §22/§22.1、DECISION_LOG P13WX-37、本文件、PRODUCT_MASTER、GOV §31.26）与 s2-review README 最新状态；历史只增不改（§22 状态回填除外）。**不将整体页面体验审查/小程序整体视觉记为通过**：整体 14 路由审查仍未通过/未完成，可选体验改进（catalog 文案去重、320 首屏、动态字体）未做，交外部复审核对报告与原始证据后决定整体关项；旧 NAV-01/R1/S2P/收尾批限定 PASS 保留原范围。不改 API/后端/契约/Web/PDA/数据库迁移/库存发货确认作业记录语义/快照校验/权限/依赖；不扩 D5/B9/D6；不合并 master/不推送/不上传体验版/不发布/不重建预览/不迁移共享或生产库/不跑完整 E2E 或最终 L3；不代签真实微信/真机/HTTPS/用户实际验收；不重建/猜测改写“最近查看”本地记录。

## P13-WX 视觉方向 C+A 发货页正式原型批（2026-12-21，进行中/OPEN）

- **依据/用户决定（2026-12-21）**：用户在三套研究方向上选择**以 C 为主、吸收 A 的优点**，确认七行混合设计方向：**顶部统计和筛选=同 C；车辆信息组织=同 C；收货方分组=同 C；发货任务状态优先级=同 A；任务卡片信息密度=同 A；单号及商品明细=保留独立展示；整体视觉层级=同 C**。用户认为 C 最有机会成为整个仓储小程序的统一设计方向，但**不要直接把 C 推广到库存、单据等所有模块**，其他页面按各自业务关系设计；用户建议**先按此方向做发货页面的正式原型，在 390×844 和 320×568 两个尺寸上实际运行，再决定是否作为整个小程序的视觉样板**。只读研究交付 `.local/evidence/p13-wx/visual-design-research/`（README、VISUAL_DIRECTION_PROPOSALS、OUTBOUND_PAGE_DESIGN、DIRECTIONS_BRIEF、CRITIQUE_AND_RECOMMENDATION §13、prototypes）：独立评审最终推荐 B，A/C 受 R-02 决策门约束仅候选；研究为静态 HTML/Chromium E1，不是 DevTools/最终视觉，不替代用户决定；用户选择不关闭 R-02。
- **前置/只读基线**：P13 `codex/P13-WX` HEAD **`e9c7b748`**（`docs(p13-wx): close PA-01 PA-02 P1 rectification batch`，docs-only；代码 `5c1e966d`；整体页面体验审查仍未通过/未完成，旧 NAV-01/R1/S2P/收尾批限定 PASS 保留原范围）；master **`35fb6f29`**（未动）；已审计 local-only 组合 `f135e32b`（`.local/p13-wx-pa-work`/`integration/p13-wx-pa`）；验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、develop API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、本地 `project*.json`/`config.js`/`miniprogram_npm` 必须保护）；P13 主 worktree `.local/p13-wx-work` 既有用户本地 `apps/miniapp/project.config.json` 修改（`M`，SHA-256 `f4285f64…0ea35e`）绝不暂存/提交/还原。**本批新建独立 prototype 分支 `codex/p13-wx-visual-c` / worktree `.local/p13-wx-visual-c-work`（从 e9c7b748 新建，初始 clean）；不改 P13 主分支/主 worktree、不切到主分支、不合并/推送；所有本批提交仅在该 prototype 分支。**
- **范围**：仅 `apps/miniapp/pages/outbound` 必要 WXML/WXSS/JS + 必要本页只读 helper + 必要新增/更新 tests；原生 WXML/WXSS/JS、仅 `@vant/weapp` 1.11.7、既有 `app.wxss` tokens/系统字体、保留原生 navigationBar/tabBar（NAV-01 四个主 Tab 图标与选中高亮不回归）；七行混合合同见 `P13_WX_SPEC` §18.3（顶部统计和筛选同 C：完整 `van-search`、计数在上/标签在下的四统计 Tab、列表头“发货计划 N 张 · 按车次”+筛选入口、仅 `filterCount>0` 的 44px 条件摘要带/44×44 清除；车辆信息组织同 C：按 `vehicleNo` 分组车头、共享货主/仓库仅全同才上提、同车 chip、缺车号逐单独立不合并；收货方分组同 C：车辆组内以收货方为主分组单位、同车同收货方多单归并但每单独立不合计、不同收货方/不同车不合并；任务状态优先级同 A：`全部` 中车辆/收货方/任务按 working→pending→confirmed→其他/未知尾段优先、保留业务状态+任务状态两轴不合并、`other` 中性不进四 Tab；任务卡片信息密度同 A：紧凑有层级、关键信息一屏可读；单号及商品明细独立展示：单号独立成行/区、行数“N 行商品”、数量明细独立 44px 控件、展开既有四指标+估算；整体视觉层级同 C：车头最强、收货方次之、右对齐包/吨大数字、业务状态描边、任务优先标识、token-only）；保留现有搜索/筛选/计数/分页/加载更多/展开/跳转语义，仅前端对已加载数据只读分组排序；**R-02（生产级 `pageSize=10` 跨页分组/只读排序前置）仍为后续决策门，本批仅以真实验收数据 6 单（total=6、一页全量）验证，不声称解决全量分页/跨页归并/排序/facets 一致性**；空/加载/错误/长文本/安全区/底部留白/≥44 内部触控/320×568 压力按 §18.3 第 10 条。
- **组织/DAG**：新团队 `p13-wx-visual-c`：`registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer` 均显式 `high`（不设 max、不继承）；DAG：合同登记 + design-lead 设计规格 → 实现（prototype 分支仅允许文件）→ 验收副本 pre-state 备份/最小同步/恢复预案 + 真实 DevTools 390×844/320×568 证据 → 独立 verification + 独立 review（均非实现者）→ 收口 docs/关闭证据；实施者不给自己签 PASS。
- **测试/交付要点**：新增分组/排序/收货方归并/空车号/共享行/同车 chip/摘要带/两轴/other/稳定排序/展开保留等逻辑与结构测试（基线 `e9c7b748` red→修复 green，变异被拦截，已有测试不放宽/删除）；`apps/miniapp/tests` 显式清单全量定向（原 30 文件+新增，**非**仓库根 `npm test`）+ 定向 structure/tabbar + `npm run check:preflight` + `npm run build` + `git diff --check`，记录原始 pass/fail/skipped/exit/耗时/日志/SHA；真实 DevTools（验收副本+4336+AppID）390×844 与自定义 `P13-WX 320x568` 实际运行默认首屏/底部、四统计 Tab 实际点击、数量明细展开/收起、筛选弹层与三态条件带/清除、搜索/清除、空/加载/错误按真实现状（受控注入标 `INJECTED`）、截图/点击/状态/rect、≥44 内部实际控件、无横溢/重叠/遮挡/丢单/错序；证据落 `.local/evidence/p13-wx/visual-c-*`（不进 Git）。验收副本仅作实际运行快照同步（同步清单/哈希、pre-state 备份与恢复方法、保留 AppID/base/设备/`project*.json`/`config.js`/`miniprogram_npm`；4336 不重启/不停服/不 reset/不清库/不写业务数据）；独立 verifier 功能验证 + 独立 designer 设计复验（用户七行逐项 + 公共壳单独验收项 + 样板潜力）。
- **不做项/边界**：不推广库存/单据/我的/详情等其他页面，不把 C 封装成全站主题/公共组件；不改 API/后端/契约/数据库迁移/库存发货确认作业记录语义/其他共享逻辑（`present.js`/`metrics.js`/`constants.js`/`api.js` 等）/权限/依赖/主题 tokens/`app.wxss`/`app.json`/`assets`/`miniprogram_npm`/Vant 源码；不引新 UI 库/字体/主题；不做研究 nice-to-have/审查可选改进/后端只读排序分组接口；不扩 D5/B9/D6；不合并 master 或 P13 主分支、不推送/不上传体验版/不发布/不重建预览/不共享生产迁移/不跑完整 `npm test`、完整或定向 E2E、最终 L3；不代签真实微信/真机/HTTPS/整体视觉/用户实际验收；不改用户配置/不暂存用户 `project.config.json`。
- **预期交付/等待样板决定**：prototype 分支实现代码 SHA/最终 HEAD（仅允许文件，逐文件清单与父提交）；验收副本同步/恢复与 4336 保护记录；390×844/320×568 实际 DevTools 证据；独立 verifier 与 designer 报告（含 findings 关闭/acceptable deviations/principle gap）；关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md` 与收口报告 `.local/evidence/p13-wx/visual-c-close/`；六份 docs 回填（SPEC §18.7、ACC §23、DECISION_LOG、本文件、PRODUCT_MASTER、GOV §31.27）。**独立验证/设计复验通过不等于采用为全小程序视觉样板；收口后等待用户决定是否作为整个小程序的视觉样板；不并入 P13 主分支、不合并/推送/发布；不预先推广其他模块。** 详见 `P13_WX_SPEC` §18、`P13_WX_ACCEPTANCE` §23 WX-21、`DECISION_LOG` P13WX-38、`TEAM_TEST_GOVERNANCE` §31.27；合同登记报告 `.local/evidence/p13-wx/visual-c-requirements/report.md`。合同登记时全部 OPEN/进行中，收口时回填关闭记录。

### P13-WX 视觉方向 C+A 发货页正式原型批关闭（2026-12-22，本批内部验证 + 设计复验通过，等待用户样板决定，待外部复核）

- **结论**：合同 `P13_WX_SPEC` §18 / `P13_WX_ACCEPTANCE` §23 WX-21 / `DECISION_LOG` P13WX-38→39 / `TEAM_TEST_GOVERNANCE` §31.27→§31.28。本批 C+A 发货页正式原型完成；WX21-A…F **PASS/CLOSED（仅本批正式原型范围，等待用户样板决定，待外部复核）**；独立功能验证 verifier（t5）**PASS，must-fix 0（blocker/high/medium 0）**、残余 R-V01…R-V09 low/info；独立设计复验 designer（t6）**pass，must-fix 0，principle gap 0，七行 aligned 7/7**、acceptable deviations 4（AD-01…AD-04）、残余 low/info 8（R-01…R-08）。**这是发货页正式原型的验证关闭，不等于用户已决定采用为全小程序视觉样板，不等于整体视觉验收/正式页面发布/全小程序上线；等待用户决定是否作为全小程序视觉样板；不预先推广库存/单据/其他页面；旧 NAV-01/PA-01/PA-02/研究批结论按原范围保留；R-02 仍 OPEN。**
- **分支/提交链/代码 SHA**：prototype 分支 `codex/p13-wx-visual-c` / worktree `.local/p13-wx-visual-c-work`，基线 P13 `e9c7b748c08d01c01b9b4c4dd013241678051016`。提交链 `e9c7b748 → acbd070d916f028a49aa921d014c633a0e59c8d8`（t1 合同 docs-only，6 文件 +187/-0，tree `ec3f4b64…`）`→ 14eb83c78343babbacf02d521d23b1d1ac6cf188`（t3 实现，5 文件 +3251/-255，tree `aa12002a…`）`→ 52b40467daea2796601cfbf2750161d71ba74d93`（t8 修复，父 `14eb83c7`，tree `b0f0831ba8770c0a193a19662e655ab2be25c95c`，2 文件 +114/-1，subject `fix(p13-wx): keep empty-state clear action above fold on 320`；**原型代码 SHA / 代码 HEAD**）`→ 收口 docs-only 提交`（父 `52b40467…`；**prototype 最终 HEAD**，完整 40 位见 `.local/evidence/p13-wx/visual-c-close/close-report.md` 与交付报告；仅六份 docs）。**未并入 `codex/P13-WX`（仍 e9c7b748）或 master 35fb6f29；未推送/合并/上传/发布/预览重建/共享生产迁移；无 upstream；`52b40467` 非 master/P13-WX 祖先（exit 1）。** 主 P13 worktree `.local/p13-wx-work` 仍 `e9c7b748…` + 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `F4285F64…EA35E` 未变、未暂存/提交/还原）；root `master@35fb6f29` clean；收口后 prototype clean。
- **原型实现/范围**：`e9c7b748..52b40467` 仅 5 个 apps/miniapp 文件 + 6 docs：`pages/outbound/index.js` +39/-2、`index.wxml` +116/-70、`index.wxss` +500/-177（含 t8 唯一 `@media(max-width:340px)` 空态压缩 +32）、新增 `utils/outbound-hybrid.js` +218（纯只读显示投影 helper）、新增 `tests/outbound-hybrid.test.cjs` +2485（24 项）；既有 30 测试零修改（344/344）。无其他页面/共享 utils/`app.json`/`app.wxss`/`app.js`/`assets`/`config.js`/`project*.json`/`miniprogram_npm`/Vant/API/后端/契约/DB/迁移/依赖改动；无新 UI 库/字体/主题。用户七行逐项落地（顶部统计和筛选 C、车辆信息组织 C、收货方分组 C、任务优先级 A、任务卡片密度 A、单号及商品明细独立展示、整体视觉层级 C token-only）；真实 6 单 5 车组显示序 `浙B·61752(-03)→浙B·31268[同车2单](甲-01,乙-02)→浙C·BX1366(-04)→浙B·8T206(18-01)→浙B·9K215(19-01)`、扁平 `-03,-01,-02,-04,-06,-05`、0 丢 0 重；两轴/原文精度（34/10.8800、5/1.6000、4/1.2800、22/7.0430、9/2.8800、5/1.6000）/单号/行数/同车/仓库/counts 保真；仅前端对已加载 `cards` 做只读投影，未改 `buildQuery`/请求/防抖/gate/合并/展开保留/`openOrder`/counts/present/metrics；无 API/业务/库存确认改动。
- **320 偏差/空态闭环**：**320 默认全部首屏按 t6 裁定如实记 AD-01/R-V01：1 整单（61752 整卡 146–325）+ 31268 车头完整（浅蓝车头/同车 2 单/共享行）+ 甲纺织厂身份行完整 + 其计划量行顶部约 14px 露头；与 SPEC §18.3 L921 字面「至少 2 张完整订单体 + 下一车头」偏差 1 整单；t6 裁定 acceptable deviation（320 内容视口 446/顶部 146/A 优先级首位唯一记录中单车，2 整单在不牺牲 44px/字号/优先级下结构性不可达；实际超 HYBRID_C_A_SPEC §4.3/§5-D5 的 320 目标）；320 待开始 Tab=31268 甲乙两整单完整；390 默认=2 完整车组/3 整单+BX1366 车牌露头；不写成 2 整单通过、待用户知悉。** 另 AD-02 高度略超预算但落 110–125、AD-03 320 展开首格单位换行完整可读、AD-04 metric-label 继承约 4.06:1（既有 app.wxss）。**320 空态修复闭环**：before `14eb83c7`（归档 `visual-c-devtools/archive/14eb83c7/`）`.empty-reset` 436–480（仅约 10px 可见、scrollHeight 496>446）；after `52b40467` `.empty-wrap` 146–263.59（高 117.59）、`.empty-reset` **219.59–263.59（68×44，computed 44px，文字「清除筛选」）**、bottomMargin 182.41、scrollHeight **446=windowHeight** 无需滚动，真实 tap 恢复默认 6 单 5 车组；390 不命中媒体查询保持 bottom 480≤671；带条件真实空态（龙山库+丙纺织厂 0 条）320 271.59–315.59（68×44）≤446、390 488–532≤671，真实 tap 清除恢复。
- **测试/预检/构建**：新专项 **24/24**；miniapp 显式 31 文件 **368/368**（既有 30 文件 344/344 零修改）；9 文件定向 103/103（t5）；t3 `14eb83c7` 基线 e9c7b748 新专项 0/23 red、11 变异全拦、恢复 23/23，preflight exit0 52,232ms、build exit0 193,496ms；t8 `52b40467` 旧 WXSS 红 22 pass/2 fail（S2/S3）、preflight exit0 **97,378ms**、build exit0 **158,257ms**、diff-check exit0；t5 独立复跑 31 文件 368/368（新 24/24、既有 344/344）、9 文件 103/103、preflight exit0 **107,606ms**、build exit0 **186,823ms**（Webpack Compiled successfully 1.20m）、独立变异 19（实现者测试拦 18/19，V-J2 被成功后 `applyOwnerOptions` 同源等价刷新掩蔽、无产品缺陷，verifier 独立识别 19/19、恢复 24/24 green）。测试变动仅新专项 23→24（S2 同步+S3 新增窄屏空态静态回归，未削弱）；无删断言/retries/fixme/固定 sleep/放宽阈值；**未跑**完整 `npm test`/完整或定向 E2E/最终 L3/API/Web/PDA 测试/构建，不写成通过。
- **真实 DevTools 证据**：t4 integrator **624/624** 审计（390 320/320、320 304/304，0 失败；首轮归档 552/557=1 真实缺陷+4 取证缺口）、41 状态/63 PNG（41 simulator+22 CUA 整窗 673×919）/32 真实 tap；t5 verifier 独立自采 42 状态/26 PNG/1380/1380、32 次干净轮真实 tap 全 `navigated=false`、独立参考投影 28/28；t6 designer 自采 66 raw PNG（40 真实+24 INJ+2 恢复确认）/42 真实态/26 INJ/6 补充 rect、44 次清洁期真实 tap 全 ok、route 全程 `pages/outbound/index`。关键数字：390 window 390×671/scrollHeight 1293；320 window 320×446/scrollHeight 1259；默认 6 单 5 车组；四 Tab 真实点击待开始 4 单 3 车组、记录中 1/1、已确认 1/1、全部 6/5，counts 恒 6/4/1/1；数量明细真实 tap -03 仅该单展开/收起、不跳详情、四指标+动态 `Web 确认实发`+`估算数量：暂无可验证估算`；筛选弹层真实打开，仓库=龙山库→4 单 3 车组 counts 4/3/1/0、入口「龙山库」+点/下划线/徽标、chips `[仓库：龙山库]` 90×28、bar 390 362×44/320 292×44、清除 44×44；收货方=甲纺织厂（非仓库）→2 单 2 车组 counts 2/1/0/1、入口「筛选」+徽标、31268 无 chip（服务端=1）、chips `[收货方：甲纺织厂]` 114×28；清除恢复默认；搜索 31268→2 单 1 车组 counts 2/2/0/0、搜索词不入带，clearSearch 恢复；无匹配 ZZZNOMATCH-20261221→真实 0 条空态并真实 tap 清除恢复；带条件真实空态 0 条；底部列表尾「已显示全部 6 张」390 bottom 620.5（距底 50.5px）、320 bottom 429.5（距底 16.5px）≤windowHeight 不被底栏遮挡；sticky 轨 top0 h48；无横溢 `scrollWidth=windowWidth`（390/320 全真实态）、anomalies/overlaps=0；内部控件 ≥44（Tab 47 高、入口 62×44/79×44/66×44、清除 44×44、明细 66×44、空态清除 68×44、初始重试 144×44、弹层关闭 44×44、重置/应用 177×44 或 142×44）；继承 low 行内重试 36×44（宽<44，pre-state 原样式）；console error-like 0（仅框架 warn/info）；无编译错误；Vant 内部输入自动化限制→页面真实 handler+真实 tap（未直接 setData 伪造）；INJECTED 显式标注、不写库；t5/t6 首轮并发干扰整轮作废归档、结论只用 15:45Z 后独占干净轮；t4/t5/t6 未进详情、未观察到「最近查看」本地记录变更。
- **验收副本/恢复/保护**：`.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`）仅最小同步运行时 4 文件：`pages/outbound/index.js 67DC2A4A…F06B6CA`（18,489B）、`index.wxml 65EE4C8E…2D496B`（12,010B）、`index.wxss 383C5D23…25B1789E0`（17,327B）、新增 `utils/outbound-hybrid.js 5F372E16…AE6EEEAA`（7,515B）；`index.json` 未同步保持 pre `A8AA924C…FEE522`（106B）。pre-state 快照 `.local/evidence/p13-wx/visual-c-integration/pre-state/`：`index.js 76C9965C…AA12`（16,664B）、`index.wxml A3F43FDE…D88845`（8,043B）、`index.wxss 0B31E5DA…6024CA`（8,721B）、`index.json A8AA…FEE522`（106B），与 e9c7b748 blob 一致（helper pre 不存在）；**恢复生产版方法（本轮未执行，保留新原型供用户查看）**：pre-state 4 文件复制回验收副本 `pages/outbound/`+删除 `utils/outbound-hybrid.js`+`simulator_refresh` 刷新+校验 SHA（`visual-c-integration/report.md` §4.2）。配置三 SHA `project.config.json 2F3B5A4D…B32B65754`/`project.private.config.json 1827AFB4…09E2D51`/`config.js 1ED1F0B9…0E90DDE` 与 `app.json 98C7CB7B…D25D37A`/`app.js 89C74658…3D3EBC79`/`app.wxss A3403D42…9C34A6`/8 图标/`miniprogram_npm` 466 文件 aggregate `6a8de2d9…b10c547` 全程不变；4336 listener node PID 34328、启动 `2026-12-20T17:41:51.2303752+08:00`、health 200 全程（t4 开始/切换/结束、t5 前后、收口只读复核），未重启/停服/reset/清库/写业务/未动 MySQL；只读 guard t4/t5 各阶段 64+64 GET 200、`blockedWrites=0 nonGet=0 badStatus=0`、restored=true；登录 t4 进场过期经既有开发兼容真实 handler 用合成验收账号登录（凭据不落盘/不回显、日志脱敏），此后保持已登录、未退出/解绑/改密；结束状态 **390×844 / iPhone 12/13 (Pro) / `pages/outbound/index` / 顶部 / 已登录 / 默认全部 6 单 5 车组 / counts 6/4/1/1 / 0 条件 / 0 展开 / 无 guard 残留**。
- **独立结论/样板潜力/残余**：t5 verifier **PASS，must-fix 0**，残余 R-V01…R-V09 low/info（报告 `.local/evidence/p13-wx/visual-c-verify-report.md`、证据 `visual-c-verify/`）；t6 designer **pass，must-fix 0，principle gap 0，七行 aligned 7/7**，AD-01…AD-04、R-01…R-08（报告 `visual-c-design-review/review-report.md`、证据 `visual-c-design-review/`）。t6：足以作为「发货页视觉样板」候选（等待用户决定）；可迁移原则 P1–P7（业务容器先行/计数在上阶段轨/列表头+仅生效条件带/右对齐 tabular 大数字保真/两轴多编码/单号行数明细独立/token-only 克制 C 语言）；仅车次元素不迁移（车头/同车 chip/收货方子组/按车次/作业状态/包吨双列）；**不建议直接推广库存/单据/我的**，其他页按自身业务关系另设计。R-02 **仍 OPEN**（生产 `pageSize=10` 跨页只读排序/稳定归组/部分同车 chip/全量 facets 一致性未实现/未验证；真实 6 单 total=6 一页全量不代表 >10 条多页正确；无后端改动、不关闭）；未真实触发/未实拍 hasMore 进度/加载更多/部分同车 chip 视觉（单测 FX-08/P6 mock）、workListWarning/countsReady=false、真实网络故障文案布局（INJECTED 仅视觉检查）、无清除按钮纯空态（未伪造）、真实键盘键入、openOrder 整卡跳转（t3/t5 覆盖）、真机/真实微信/HTTPS/合法域名/生产/最终 L3；均如实披露、不写成无残余。
- **关闭/证据/等待用户决定**：关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md`；收口报告 `.local/evidence/p13-wx/visual-c-close/close-report.md`；正式 docs 回填六份（SPEC §18.7.1、ACC §23/§23.1、DECISION_LOG P13WX-39、本文件、PRODUCT_MASTER、GOV §31.28）与 `s2-review/README.md` 最新状态。**是否将本发货页正式原型作为整个小程序视觉样板、是否允许后续其他模块按各自业务关系推进，等待用户决定（不是自动生效）；不并入 P13 主分支、不合并/推送/发布/上传/预览重建/共享或生产迁移/完整 test/E2E/最终 L3；不代签整体视觉/正式上线/真实微信/真机/HTTPS/用户验收；R-02 生产前置仍 OPEN。**

**P13-WX C+A 发货页视觉样板用户确认与并入 P13 功能分支（2026-12-22，完成/已并入 `codex/P13-WX`，未合并 master）**：用户 2026-12-22 通过选项确认：① C+A 发货页正式原型（代码 `52b40467daea2796601cfbf2750161d71ba74d93`，prototype 最终 HEAD `a2027391fc3ab93dc1aaed9827efad7a01567119`）作为**发货页视觉样板**；② 接受 AD-01（320 默认全部首屏 1 整单 61752 + 31268 车头/同车 2 单完整 + 甲纺织厂身份行完整 + 计划量行顶部约 14px 露头；320 待开始 Tab 两整单；390 默认 2 完整车组/3 整单；不写成 2 整单通过）；③ 并入 P13 功能分支，其他模块分别出正式原型。执行：在 `.local/p13-wx-work`（`codex/P13-WX`）`git merge --no-ff codex/p13-wx-visual-c` → merge commit `d0d1a501fd5d03c56690601fac24c7b839d3c0f6`（parents `e9c7b748…` + `a2027391…`；tree `17d655c5…` 与 prototype 最终 HEAD 相同）；随后 docs-only 提交本节采纳记录。代码无新增/修改；既有本地 ` M apps/miniapp/project.config.json` 保留未动（`f4285f64…0ea35e`）；未合并 master（仍 `35fb6f29`）、未 push/发布/上传/预览重建。边界：仅**发货页**视觉样板，不是全小程序视觉验收/整体视觉通过；不直接推广库存/单据/我的（其他模块按各自业务关系另立规格、实跑与独立复验）；R-02（pageSize=10 跨页只读排序/稳定归组/facets 一致性）仍 OPEN，真机/真实微信/HTTPS/D6、完整 E2E、最终 L3 未做；验收副本仍保留 `52b40467` 运行时四文件、protected 配置未变。证据：`.local/evidence/p13-wx/visual-c-close/adoption-record.md`、`closure-visual-c-prototype.md`、`visual-c-verify-report.md`、`visual-c-design-review/review-report.md`、`visual-c-devtools/index.md`。

## P13-WX 库存页独立正式原型批（2026-12-22，进行中/OPEN）

- **依据/用户决定（2026-12-22）**：用户 2026-12-22 在“下一步”选项中选择 **「先做库存页独立正式原型（推荐）」**：只读梳理库存页真实业务关系（货主/仓库/商品/批次等）→ 按库存自身关系出 design-lead 设计规格 → 真实 WXML/WXSS/JS 正式原型 → 真实 DevTools 390×844/320×568 实跑 → 独立功能验证/独立设计复验 → 关闭并等待用户采用决定。只读依据：上批用户选择/采用记录 `.local/evidence/p13-wx/visual-c-close/adoption-record.md`；研究/上批交付 `.local/evidence/p13-wx/visual-design-research/`（README、HYBRID_C_A_SPEC、VISUAL_DIRECTION_PROPOSALS）；上批关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md`。**C+A 发货页视觉样板已并入 `codex/P13-WX`（merge `d0d1a501`，代码 `52b40467`，P13 HEAD `c6088cc8`）但仅发货页采用**；库存页不直接套用车头/同车 chip/收货方子组/“按车次”/任务状态优先级/作业状态/包吨双列；可迁移原则 P1–P7 只按库存自身业务关系逐条适配（design-lead 研究后规格化，不预先固定答案）。这是独立新批次，不把 C/A 推广到库存。
- **前置/只读基线**：P13 `codex/P13-WX` HEAD **`c6088cc84db06f76ad2e9653a640f1569fd7ce72`**（采纳记录 docs-only；含 C+A outbound 样板 merge `d0d1a501`、原型代码 `52b40467`；整体页面体验审查仍未通过/未完成，旧 NAV-01/PA-01/PA-02/上批 C+A 限定结论保留原范围）；master **`35fb6f29`**（未动）；验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、本地 `project*.json`/`config.js`/`miniprogram_npm` 与已采用 outbound 运行时必须保护）；P13 主 worktree `.local/p13-wx-work` 既有用户本地 `apps/miniapp/project.config.json` 修改（`M`，SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`）绝不暂存/提交/还原。**本批新建独立 prototype 分支 `codex/p13-wx-visual-stock` / worktree `.local/p13-wx-visual-stock-work`（从 c6088cc8 新建，初始 clean）；不改 P13 主分支/主 worktree、不切到主分支、不合并/推送；所有本批提交仅在该 prototype 分支。**
- **范围**：唯一视觉对象为库存页 `tab === 'inventory'`、`view === 'list'`、默认非 `labelActive` 的「实际库存」默认列表主视图：顶部实际库存/条码资料维度 tab、搜索行（PA-02 已应用/草稿分离与未应用提示）、货主/仓库筛选入口/弹出面板/已生效条件摘要与清除、服务端两层库存概览（按包/吨聚合层 vs 按件重实桶层分列、不相加）、结果头（商品卡数量 `groupCountText`/按标签找货入口保留）、商品库存卡（商品/规格、货主、仓库/范围、两层数值、明细入口）、加载/错误/空/快照不可用 `snapshotBlocked`/内联错误/已显示全部/只读说明/加载更多（如适用）等实际列表状态；原生 WXML/WXSS/JS、仅 `@vant/weapp` 1.11.7、既有 `app.wxss` tokens/系统字体、保留原生 navigationBar/tabBar（NAV-01 四主 Tab 图标与选中高亮不回归）。允许仅 `apps/miniapp/pages/stock/index.{wxml,wxss,js}` 必要改动 + 如需要的独立只读显示投影 helper `apps/miniapp/utils/stock-<suffix>.js` + `apps/miniapp/tests/` 新/更新测试（既有 `stock-view.js`/`stock-snapshot.js` 等共享 utils 不改）。**不做视觉重做且不得回归**：`tab === 'catalog'` 条码资料整块；`view === 'detail'` 库存明细（查件重明细/账面核对/按包吨/按件重层级/批号等级件重展开）；按标签找货弹层/标签查找结果/账面核对/未知项结果（保留原结构/类/绑定与行为/文案/数据，仅允许新样式在明确不影响保留子视图的范围内作用；更强隔离须注明）。**两层库存分列不相加、不重算、不伪造合计/数量、原文保真；`snapshotReady`/`snapshotBlocked`/完整性/部分数据逻辑不变；PA-02 草稿 `keyword`/已应用 `appliedKeyword`/`keywordDraftDirty`/`commitKeywordDraft`/`searchNow`/`applyFilters`/`clearSearch`/提示“关键词尚未应用，按搜索键查询”不回归；PA-01 按钮 `block`/`custom-style` 宽度不回归；NAV-01 不回归；全部现有 handlers/请求/API 参数/顺序/状态机/文案/空错恢复/只读说明不改；库存只读、不在此调整。**
- **组织/DAG**：新团队 `p13-wx-visual-stock`：`registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer`；reasoning_effort 由 lead 逐员显式声明——`registrar` `high`（以运行时支持为准）、其余 `high`；不设 max、不继承队长档位（发现继承/未声明/额度异常即停下报告）。DAG：合同登记（registrar t1 docs-only 六份 docs）+ design-lead 库存设计规格（只读研究库存真实业务关系，P1–P7 逐条适配/不采用理由、两层展示可拆/不可拆、验收 checklist）→ 实现（prototype 分支仅 `pages/stock` 必要文件 + 新只读 helper/tests）→ 验收副本 pre-state 备份/最小同步/恢复预案 + 真实 DevTools 390×844/320×568 证据 → 独立 verification + 独立 design review（并行，均非实现者/非证据作者）→ 收口 docs/关闭证据；下游只在依赖解锁后由调度派发；实施者/证据作者不给自己签 PASS。
- **测试/交付要点**：新只读 helper 纯函数测试（原文保真/两层不相加/不合计/不重算/缺层零值未知/字符串拆分等价，如适用）、结构/静态（关键绑定、保留子视图未被改、无新裸色新库、PA-02/PA-01/NAV-01）、行为回归；针对本批新视觉/新投影的断言在基线 `c6088cc8` 必败（red，列失败断言/计数）→实现后通过（green）；变异逐项被拦截，既有测试不删除/不放宽/不加 retries/fixme/固定 sleep；`apps/miniapp/tests` 显式清单全量定向（基线登记 31 个 `.test.cjs`/368 项仅作基线，**非**仓库根 `npm test`）+ 定向 `structure`/`tabbar-icons`/`pa-fixes`/`s2-stock` + `npm run check:preflight` + `npm run build` + `git diff --check`，记录原始 pass/fail/skipped/exit/耗时/日志/SHA；真实 DevTools（验收副本+4336+AppID）390×844（iPhone 12/13 Pro，windowHeight 671）与 `P13-WX 320x568`（windowHeight 446）实际运行默认首屏/底部、已应用搜索/草稿提示/清除、货主/仓库筛选面板/应用/条件摘要/清除、两层概览/商品卡/两层数据保真不合计、明细入口、保留子视图回归（条码资料 tab 切换/明细/按标签找货弹层/结果）、空/加载/错误/快照不可用/内联错误/只读说明/列表尾、截图/点击/状态/rect、内部实际可点控件 ≥44、无横溢/重叠/遮挡/console 错误/只读 GET/无业务写入，受控注入标 `INJECTED`、不写库；证据只落 `.local/evidence/p13-wx/visual-stock-*`（不进 Git）。验收副本仅作实际运行快照最小同步 stock 运行时文件（同步清单/前后哈希、pre-state 备份与明确恢复方法，保留 AppID/base/设备/`project*.json`/`config.js`/`miniprogram_npm`/已采用 outbound；4336 不重启/不停服/不 reset/不清库/不写业务数据/不共享迁移）；独立 verifier 功能验证 + 独立 designer 设计复验（库存自身关系/层级密度/P1–P7 适配/未重做子视图清单与无回归/样板潜力/边界）。
- **不做项/边界**：不视觉重做库存明细/条码资料/按标签找货弹层/结果/账面核对/未知项；不推广或改动 outbound 已采用样板、其他页面、全局 `app.*`、主题 tokens、`app.wxss`/`app.json`/`assets`/Vant/`miniprogram_npm`；不改 API/后端/契约/数据库/迁移/权限/依赖/写链/共享 utils/业务语义；不引新 UI 库/字体/主题/新裸色/阴影/渐变；不新增筛选字段/自动查询/重算业务值/伪造合计数量；不合并 master 或 P13 主分支、不推送/不上传体验版/不发布/不重建预览/不共享生产迁移/不跑完整 `npm test`、完整或定向 E2E、最终 L3；不代签真实微信/真机/HTTPS/整体视觉/用户实际验收；不改用户配置/不暂存用户 `project.config.json`；不关闭或修改上批 R-02 等未关闭项。
- **预期交付/等待用户采用决定**：prototype 分支实现代码 SHA/最终 HEAD（仅允许文件，逐文件清单与父提交、+/- 统计）；库存设计规格与 checklist；验收副本同步/恢复与 4336/outbound/配置保护记录；390×844/320×568 实际 DevTools 证据；独立 verifier 与 designer 报告（findings 关闭/acceptable deviations/principle gap/未重做子视图/样板潜力）；关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md` 与收口报告 `.local/evidence/p13-wx/visual-stock-close/`；六份 docs 回填（SPEC §19.7、ACC §24、DECISION_LOG、本文件、PRODUCT_MASTER、GOV §31.30）。**独立验证/设计复验通过不等于用户已采用本库存原型；收口后等待用户决定是否采用（库存页视觉样板/是否并入 P13 功能分支）；在此之前不并入 P13 主分支、不合并/推送/发布；不预先推广其他模块。** 详见 `P13_WX_SPEC` §19、`P13_WX_ACCEPTANCE` §24 WX-22、`DECISION_LOG` P13WX-41、`TEAM_TEST_GOVERNANCE` §31.30；合同登记报告 `.local/evidence/p13-wx/stock-requirements/report.md`。合同登记时全部 OPEN/进行中，收口时回填关闭记录。

### P13-WX 库存页「实际库存」默认列表主视图正式原型关闭（2026-12-22，本批内部验证 + 设计复验通过，等待用户采用决定，待外部复核）

- **结论**：合同 `P13_WX_SPEC` §19 / `P13_WX_ACCEPTANCE` §24 WX-22 / `DECISION_LOG` P13WX-41→42 / `TEAM_TEST_GOVERNANCE` §31.30→§31.31。本批库存页「实际库存」默认列表主视图正式原型（方向「双层库存账 · 分列核对」）完成；WX22-A…F **PASS/CLOSED（仅本批实际库存默认列表主视图正式原型范围，等待用户采用决定，待外部复核）**；独立功能验证 verifier（t9，round 2，对象 `e0a43aff`）**Verdict=PASS，无 must-fix，残余仅 low/info**；独立设计复验 designer（t6，对象 `3e2d204e`）**Verdict=pass，must-fix 0，principle gap 0，P1–P7 逐条符合**。**这是库存页「实际库存」默认列表主视图（`tab==='inventory'`、`view==='list'`、非 `labelActive`）正式原型的验证关闭，不等于用户已决定采用为库存页/全小程序视觉样板，不等于全小程序整体视觉验收/正式页面发布/正式上线；等待用户决定是否采用；条码资料 `catalog`、库存明细 `detail`（查件重明细/账面核对/按包吨/按件重层级/批号等级件重展开）、按标签找货弹层/标签查找结果/账面核对/未知项结果未重做视觉（旧 chrome、已回归未破坏），不写成已重做/已通过新设计验收；上批 R-02 等未关闭项保持原状态。**
- **分支/提交链/代码 SHA**：prototype 分支 `codex/p13-wx-visual-stock` / worktree `.local/p13-wx-visual-stock-work`，基线 P13 `codex/P13-WX` HEAD `c6088cc84db06f76ad2e9653a640f1569fd7ce72`。提交链：`c6088cc8` → `92ffc1eb02225320db61314a942e9a420163eb1f`（t1 合同 docs-only，6 文件 +145/-0，tree `ccd0cad1…`）→ `3e2d204edbdc04e9d2d86dfe449ee2434478a6de`（t3 实现，7 文件 +2968/-30，tree `27efef66…`）→ **`e0a43aff468153872aadbef76997935dfc986190`**（t8 修复，父 `3e2d204e`，tree `58edc45d…`，2 文件 +12/-3：`pages/stock/index.wxss` 两处 token-only 间距/盒模型 + `tests/stock-visual.test.cjs` 静态断言加强；**最终原型代码 SHA / 代码 HEAD**）→ 收口 docs-only 提交（父 `e0a43aff…`；**prototype 最终 HEAD**，完整 40 位见 `.local/evidence/p13-wx/stock-close/close-report.md` 与交付报告；仅六份 docs）。**未并入 `codex/P13-WX`（仍 `c6088cc8`）或 master `35fb6f29`；未推送/合并/上传/发布/预览重建/共享或生产迁移；无 upstream；`e0a43aff` 非 P13/master 祖先（exit 1）。** 主 P13 worktree `.local/p13-wx-work` 仍 `c6088cc8` + 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `F4285F64…EA35E` 未变、未暂存/提交/还原）；root `master@35fb6f29` clean；收口后 prototype clean。
- **实现/范围**：`c6088cc8..e0a43aff` 仅 7 个 `apps/miniapp` 文件 + 6 份 t1 docs（13 文件 +3122/-30）：`pages/stock/index.js` +8/-1（仅只读投影接入 `overviewView`/`groups[].aggregateView/bucketsView`、`neutralListData` 清空、`this._groups` 保留原始组）、`index.wxml` +97/-29（根 `stock-list-v2` 仅默认列表 1 处；新两层概览 `wx:if="{{!labelActive}}"` + `wx:else` 旧分支逐字保留；新两层卡）、`index.wxss` +490/-0（新样式全 `.stock-list-v2` 限定、既有 tokens、唯一 340 媒体块隐藏默认列表空态插图）、新增只读纯函数 `utils/stock-display.js` +118（`splitUnit`/`splitLayerText`/`buildOverviewView`/`buildListDisplay`，无 wx/网络/存储/数值转换，解析失败原文 fallback，不 mutate）、新增 `tests/stock-display.test.cjs` +343（9）、`tests/stock-visual.test.cjs` +1401（11；t8 +11/-2 加强）、`tests/fixtures/stock-visual-real-snapshot.json` +520。既有 31 测试零修改；outbound 五文件、其他页面、`app.*`/assets/config/`miniprogram_npm`/Vant、共享 utils、API/后端/契约/DB/迁移/依赖、`pages/stock/index.json` 零改动。库存自身设计「双层库存账 · 分列核对」：P1 改造迁移（唯一容器 `货主×商品`，无车头/车组）、P2 不适用（维度 tab 无计数/阶段轨，计数仅既有服务端/投影）、P3 改造迁移（列表头 + 仅 `appliedFilterText && !filtersOpen` 的 44px 生效带/46×44 清除 + 独立草稿 warning 24px；不加 chips）、P4 迁移并强化（概览 22px/700、卡内 18px/700、tabular-nums 右对齐双列、纯字符串切片保尾零/4 位小数、无 Number/toFixed）、P5 改造为两层多编码不合并（按包/吨实底徽标 vs 按件重描边徽标；两层独立、无合计/换算/占比；缺失层不补 0）、P6 改造迁移（商品名/货主/规格/两层读数/仓库范围/明细入口独立槽位；整卡 `openGroup` 唯一命中盒、不硬造单号/行数）、P7 迁移（新样式全 `.stock-list-v2`；整份 stock WXSS 裸色/字体/渐变 0；无新库/字体/阴影/渐变）；不套车头/同车 chip/收货方子组/按车次/任务优先级/作业状态/包吨双列。**未重做且不回归**：`catalog` 条码资料、`detail` 库存明细（查件重/账面核对/按包吨/按件重层级/批号等级件重展开）、按标签找货弹层/标签查找结果/账面核对/未知项结果（旧结构/类/绑定/行为/文案/数据不变；`labelActive`/`detail`/`catalog` 根不带 `stock-list-v2`）；旧命中卡/明细/条码真实回归通过（旧命中卡由 t6/t9 正确 320.0kg 两视口各 1 条真实命中补齐，OBS-04 关闭；t4/t10 3200.0kg 误换算 0 命中为取证历史）。**两层数据保真**：真实只读数据 9 组/2 仓库，概览按包/吨聚合层 `258 包 / 82.5600 吨 / 9 个商品` 与按件重实桶层 `71 件 / 23.0414 吨 / 2 个商品` 分列不相加；仅 #1（15 包·4.8000 吨 + 57 件·18.5118 吨）与 #5（68 包·21.7600 吨 + 14 件·4.5296 吨）双层，其余不补 0；无 329/105.6014/合计；`snapshotReady`/`snapshotBlocked`/完整性/部分数据逻辑与文案口径不变；只读无写；PA-02 草稿/已应用/提示（390 362×24、320 292×24、草稿 0 新请求）、筛选（owner 加成 8 组、warehouse 龙山库 9 组 1 仓、草稿边界仅 `?owner=OWN-JC`、`applyFilters` 2 组、清除恢复）、PA-01/NAV-01 与全部既有 handlers/请求/状态机/文案保留。
- **测试/预检/构建**：**最终代码 `e0a43aff`**——t9 独立复跑 miniapp 显式 **33 文件 388/388**（0 fail/0 skipped，exit 0）、新专项 9/9 + 11/11、既有相关 94/94、`check:preflight` exit 0 **54,529ms**、`build` exit 0 **90,543ms**、`git diff --check` exit 0；独立变异 **22/22 被拦**（控制 90/90；M21/M22 新 CSS 回退；finalClean=true）；保护 55/55。t8 自检 20/20、114/114、388/388、preflight 51,913ms、build 101,764ms；t3 基线新专项 red 1 pass/19 fail → green 20/20、定向 114/114、33 文件 388/388、preflight 86,615ms、build 140,841ms、M1–M7 7/7 全拦。既有 31 测试零修改、无删除/放宽/retries/fixme/固定 sleep；新增 2 测试 + 夹具；t8 仅加强 `stock-visual.test.cjs` 2 处断言。**未跑**完整 `npm test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建，不写成通过。
- **验收副本/真实 DevTools/保护**：验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`）仅最小同步 stock 运行时 4 文件（t4：`pages/stock/index.{js,wxml,wxss}` + 新增 `utils/stock-display.js`）+ t10 增量同步 `pages/stock/index.wxss`；当前 stock 运行时与 prototype `e0a43aff` 逐字节一致：`index.js` 53790B `3C6B443E…FC6C20`、`index.wxml` 30414B `0CD45F4D…58E203`、`index.wxss` 34962B `E59E3B70…D2DAB9DD`、`utils/stock-display.js` 4797B `303BDC05…CA5776D`、`index.json` 未同步 106B `E1962371…7DC60`。pre-state 快照 `.local/evidence/p13-wx/stock-integration/pre-state/`（原 js 53234B `3011C875…ABFC1A7`、wxml 26602B `303853A0…3E954`、wxss 21396B `3DA25388…AB337`；helper 不存在；含 `pre-state-r2/`）；恢复生产版方法=pre-state stock 三文件拷回 + 删除 `utils/stock-display.js` + `simulator_refresh`（本轮未执行、保留新库存页供用户查看）。outbound 五文件（`index.js 67DC2A4A…F06B6CA`、`index.wxml 65EE4C8E…92D496B`、`index.wxss 383C5D23…25B1789E0`、`index.json A8AA924C…4FEE522`、`utils/outbound-hybrid.js 5F372E16…55AE6EEEAA`）保持采用版未变；配置三 SHA `2F3B5A4D…B32B65754`/`1827AFB4…09E2D51`/`1ED1F0B9…0E90DDE`、`app.json`/`app.js`/`app.wxss`、8 图标、`miniprogram_npm` 466 文件 aggregate `6a8de2d9…10c547` 未变；4336 PID 34328、启动 `2026-12-20T17:41:51.2303752+08:00`、health 200 全程未变（收口只读复核同），未重启/停服/reset/清库/写业务；登录经既有开发兼容真实 handler（合成验收账号、凭据不落盘/不回显），未退出/解绑；无 guard/注入残留。真实 DevTools（SDK 3.18.2，非静态 HTML）390×844（windowHeight 671）/320×568（windowHeight 446）：t4（`3e2d204e`）审计 954/954、27 状态×2 + CUA 16×2、保护 29/29；t10 r2（`e0a43aff`）审计 578/578、保护 26/26、54 r2 state/54 raw PNG + 16 CUA 整窗、真实 tap 32+10 全 ok、guard 全 GET 200/0 写/0 非 GET、console error 0；t9 round 2 独立干净轮 52 PNG/52 state、各 15 真实 tap 全 ok（navigated 0）、guard 390 15/15 + 320 16/16 全 GET 200、`analyze-all` 550/550、全状态无横溢/OOB 0/无关键重叠、内部控件 ≥44；t6 独立 52 截图/54 state/27 tap。**V-01/V-02 关闭**：390 search-row 52、overview 105–219、list-head 44、cards 269–383/391–531/539–653/661–775（前 3 整卡完整、第 4 卡 top=661 露头 10px≥8）；390 无草稿 `.empty-reset` 144×44 y597–641（余 30）、草稿脏 y621–665（bottom 665≤667/671、余 6）；320 无草稿 386.59（余 59.41）、草稿脏 410.59（余 35.41）、scrollH 446 无需滚动、插图隐藏；默认 320 card0 269–383 完整、card1 `.inv-name` 400–422 完整；底部只读说明 390 距底 50、320 距底 16；子视图真实回归旧明细（15 包/4.8000 吨 + 57 件/18.5118 吨）/条码资料旧界面/标签弹层开合/正确 320.0kg 旧命中卡（腈纶短纤（有光）· 二号库 5 件；匹配 5 件/1.6000 吨；不匹配 66 件/21.4414 吨；资料不足 258 包；核对账面 balanced）全部通过；触控全 ≥44；console error 0、无编译错误；无 INJECTED（Vant 内部 input 用真实 handler + 真实 tap）；加载/错误/阻断/内联错误/无清除按钮空态仅运行态单测覆盖未实拍；仅模拟器非真机。**结束态：390×844 / iPhone 12/13 (Pro) / `pages/stock/index` / 顶部 / 已登录 / 默认「实际库存」9 组·2 仓库（258 包/82.5600 吨/9 商品 + 71 件/23.0414 吨/2 商品）/ 无搜索筛选草稿弹层详情 / guardInstalled=false。**
- **独立结论/残余/未重做子视图**：t9 PASS 无 must-fix，残余仅 low/info（320 搜索占位既有截断；`.ov-asof` 11px 规格例外；默认列表与 `labelActive`/明细/条码外观不一致为有意边界；Vant 搜索输入约 40px 既有；`.inv-more` 33×18 为整卡命中提示；加载/错误/500/重试/阻断/内联错误/无清除按钮空态仅单测覆盖未实拍；仅模拟器非真机；OBS-04 已关闭）；t6 pass（must-fix 0/principle gap 0/P1–P7 逐条符合；足以作为「库存页 · 实际库存默认列表主视图」视觉样板候选，等待用户决定非采用；AD-03 更新时间 11px、AD-04「明细 ›」整卡命中提示非独立命中盒、AD-05 Vant 输入 40px 既有；原 AD-01/AD-02 几何偏差经 `e0a43aff` 关闭；残余 R-01…R-08 low/info）。**t6 pass 基于 `3e2d204e`；`e0a43aff` 仅 CSS 两处间距/盒模型微调（不改 JS/helper/数据/字号/触控），使原 AD-01/AD-02 几何偏差关闭；t6 报告未重发、视觉设计结论沿用 t6，几何/功能以 t9 round 2 实测为准。** 未重做子视图：库存明细、条码资料、按标签找货弹层/结果/账面核对/未知项、回退/错误/阻断/加载态仍为旧视觉；采用后另立批次统一；不直接推广单据/我的/outbound。
- **关闭/证据/等待用户采用决定**：关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md`；收口报告 `.local/evidence/p13-wx/stock-close/close-report.md`；正式 docs 回填六份（SPEC §19.7.1、ACC §24/§24.1、DECISION_LOG P13WX-42、本文件、PRODUCT_MASTER、GOV §31.31）与 `s2-review/README.md` 最新状态追加。**是否采用本库存页「实际库存」默认列表主视图正式原型为库存页视觉样板、是否/何时把未重做的条码资料/明细/按标签找货弹层/结果/账面核对等纳入后续批次、是否/怎样推广到单据/我的、是否接受保留的 AD-03/AD-04/AD-05 与残余 low/info，等待用户决定（不是自动生效）；不并入 P13 主分支、不合并 master、不推送/发布/上传/预览重建/共享或生产迁移/完整 test/E2E/最终 L3；不代签整体视觉/正式上线/真实微信/真机/HTTPS/用户验收；上批 R-02 等未关闭项保持原状态。**

**P13-WX 库存页「实际库存」主视图视觉样板用户确认与并入 P13 功能分支（2026-12-22，完成/已并入 `codex/P13-WX`，未合并 master）**：用户 2026-12-22 选项确认：① 库存页「实际库存」默认列表主视图正式原型（代码 e0a43aff468153872aadbef76997935dfc986190，prototype 最终 HEAD dd55e899db7baa9c29c12cd0a0368afa151bd0c8）作为**「实际库存」主视图视觉样板**；② 接受全部保留项（AD-03 更新时间 11px、AD-04「明细›」33×18 仅整卡命中提示、AD-05 Vant 搜索输入约 40px 既有；320 搜索占位既有截断；旧 label/detail/catalog chrome 不一致属范围外后续统一；加载/错/阻断等仅单测覆盖；仅模拟器非真机）；③ 下一步优先**先把库存页其余子视图统一**（条码资料 tab、库存明细、按标签找货弹层/结果/账面核对等）按同一库存视觉语言另立后续批次；单据/我的等不直接推广。执行：在 `.local/p13-wx-work`（codex/P13-WX）`git merge --no-ff codex/p13-wx-visual-stock` → merge commit d2aea2ff52a8f5a9940d73bf865eb6002c2a4cda（parents c6088cc8… + dd55e899…；tree 263c0629… 同 prototype 最终 HEAD）；随后 docs-only 采纳记录提交。代码/测试无新增修改；用户本地 ` M apps/miniapp/project.config.json` 保留未动（f4285f64…0ea35e）；未合并 master（仍 35fb6f29）、未 push/发布/上传/预览重建。边界：仅库存页「实际库存」默认列表主视图视觉样板；不是整个库存页/全小程序视觉验收；条码资料/明细/按标签找货等未重做、保持旧 chrome；后续先统一其余子视图；R-02 仍 OPEN；不授权 master 合并/推送/发布/完整 E2E/最终 L3。验证：verifier t9 round2 PASS（e0a43aff；V-01/V-02 经 t8/t10/t9 关闭；388/388）；designer t6 pass；integrator r2 审计578/578、保护26/26；验收副本仍保留 e0a43aff stock 运行时 4 文件、outbound/配置/4336 未变、结束 390 库存页顶部默认 9 组/已登录。证据：`.local/evidence/p13-wx/stock-close/adoption-record.md`、`s2-review/closure-visual-stock-prototype.md` §11、`stock-verify-report.md`（round2）、`stock-design-review/review-report.md`、`stock-devtools/index.md`（r2）。

## P13-WX 库存页其余子视图统一正式原型批（2026-12-22，进行中/OPEN）

- **依据/用户决定（2026-12-22）**：用户 2026-12-22 在库存原型采用确认中选择 **「先把库存页其余子视图统一（推荐）」**——将条码资料 tab、库存明细（查件重明细/账面核对/按包吨/按件重/批号等级件重展开）、按标签找货弹层/标签结果/账面核对/未知项，按同一库存视觉语言（已采用的「双层库存账 · 分列核对」）另立后续正式原型，让整个库存页风格一致，再扩其他模块。只读依据：用户选择/采用记录 `.local/evidence/p13-wx/stock-close/adoption-record.md`；上批关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md`；上批合同 `P13_WX_SPEC` §19、`P13_WX_ACCEPTANCE` §24 WX-22、`DECISION_LOG` P13WX-41→43、`TEAM_TEST_GOVERNANCE` §31.30→§31.32。**C+A 仅发货页样板**（代码 `52b40467`，merge `d0d1a501`，已并入 `codex/P13-WX`）；库存主视图视觉语言已采用（实际库存默认列表主视图代码 `e0a43aff468153872aadbef76997935dfc986190`，merge `d2aea2ff52a8f5a9940d73bf865eb6002c2a4cda`，已并入 `codex/P13-WX` HEAD `e22636c6`）；库存不照搬车头/同车 chip/收货方子组/“按车次”/任务优先级/作业状态/计划量包吨双列；本批为独立新批次，不自动推广其他模块。
- **前置/只读基线**：P13 `codex/P13-WX` HEAD **`e22636c693fceb2f0dca254bfbe54231bec70405`**（采纳记录 docs-only；含 C+A outbound 样板 merge `d0d1a501`/代码 `52b40467` 与实际库存主视图 merge `d2aea2ff`/代码 `e0a43aff`；WX-22 保持 PASS/CLOSED 仅实际库存主视图范围）；master **`35fb6f29dc13ecca113bab904b05b4d4a7a2b070`**（未动）；root `master@35fb6f29` clean；验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、本地 `project*.json`/`config.js`/`miniprogram_npm` 与已采用 outbound/实际库存主视图运行时必须保护）；P13 主 worktree `.local/p13-wx-work` 既有用户本地 `apps/miniapp/project.config.json` 修改（`M`，SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`）绝不暂存/提交/还原。**本批新建独立 prototype 分支 `codex/p13-wx-stock-subviews` / worktree `.local/p13-wx-stock-subviews-work`（从 `e22636c6` 新建，初始 clean、无 upstream）；不改 P13 主分支/主 worktree、不切到主分支、不合并/推送；所有本批提交仅在该 prototype 分支。**
- **范围**：库存页其余子视图视觉统一正式原型（真实 WXML/WXSS/JS，非静态 HTML）：① `view === 'detail'` 库存明细（商品/规格/范围、按包/吨聚合层、按件重实桶层、查件重明细：批号或等级 + 件重（kg）即时筛选与清除、账面核对展开/收起、按包/吨按仓拆分、按件重按仓→批号/等级→单包件重展开、已登记/未知/其他/资料不足、只读说明、返回、空/错/加载/重试/无效值）；② 按标签找货弹层（打开/关闭/输入/查询/清除/校验/loading/disabled）与标签查找结果 `labelActive`（汇总/命中卡/资料不足/未知项/其他/账面核对展开收起/清除条件/重试/空/错/加载/无效等旧 chrome 统一）；③ 条码资料 tab（`catalog`：旧 D5 单码只读查询/已发布货主候选/查询输入/结果卡实际字段/空错加载/未映射未命中/只读说明，按设计调研后规格）；④ 跨子视图一致的必要外壳/返回/说明/空错加载/重试呈现（仅库存页内）。允许仅 `apps/miniapp/pages/stock/index.{wxml,wxss,js}` 必要改动 + 新/扩展只读显示投影 helper `apps/miniapp/utils/stock-<suffix>.js` + `apps/miniapp/tests/` 新/更新测试（既有 `stock-view.js`/`stock-snapshot.js`/`stock-display.js`/`catalog-panel.js` 等共享 utils 语义不改；若确需先消息 lead）。原生 WXML/WXSS/JS、仅 `@vant/weapp` 1.11.7、既有 `app.wxss` tokens/系统字体、原生 navigationBar/tabBar（NAV-01 四主 Tab 图标与选中高亮不回归）。**已采用且不在视觉重做范围但必须不回归**：`tab === 'inventory'` 默认「实际库存」主视图 v2（`stock-list-v2` 根 class、`overviewView`/`groups[].aggregateView/bucketsView` 两层读数，`e0a43aff` 样式/行为/结构；共享样式微调仅限统一性且不改变已采用视觉/几何/数据并须 designer 复核）。**不变量**：只读、无写操作/写请求/新自动查询/业务写入；两类库存分列不相加、原文保真、不重算/不四舍五入/不编造合计/计数、缺失层不补 0、资料不足不等于零；查件重过滤（批号或等级 + 件重 kg 换算）与账面核对/未知项/其他/资料不足口径不变；`labelInvalid`/`labelInvalidText`/`labelError`/`labelLoading`/`labelResult`/`labelActive` 状态机与弹层/关闭/查询/清除/重试语义不变；条码资料旧逻辑/D5 单码只读查询语义/已发布货主候选/请求参数/计数/结果口径不变；全部现有 handlers/请求/API 参数/顺序/只读说明/文案语义/空错加载重试/返回保留；PA-02（草稿 `keyword`/已应用 `appliedKeyword`/`keywordDraftDirty`/提示“关键词尚未应用，按搜索键查询”/`commitKeywordDraft`/`searchNow`/`applyFilters`/`clearSearch`）、PA-01（`van-button` 行 `block`/`custom-style` 宽度）、NAV-01、outbound 已采用页面、实际库存 v2 不回归。
- **组织/DAG**：新团队 `p13-wx-stock-subviews`：`registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer`；reasoning_effort 由 lead 逐员显式声明——全部 `high`、不设 `max`、不继承队长档位（发现继承/未声明/额度异常即停下报告）。DAG：合同登记（registrar t1 docs-only 六份 docs）+ design-lead 库存子视图统一设计规格（只读调研各子视图业务关系、库存视觉语言延续、P1–P7/AD 适配或不采用理由、两层/合计/未知口径、可拆/不可拆、验收 checklist）→ 实现（prototype 分支仅 `pages/stock` 必要文件 + 新/扩展只读 helper/tests）→ 验收副本 pre-state 备份/最小同步/恢复预案 + 真实 DevTools 390×844/320×568 证据 → 独立 verification + 独立 design review（并行，均非实现者/非证据作者）→ 收口 docs/关闭证据；下游只在依赖解锁后由调度派发；实施者/证据作者不给自己签 PASS；不开始他人已分派任务。
- **测试/交付要点**：新/扩展只读 helper 纯函数测试（原文保真/两层不相加/不合计/不重算/缺层零值未知/资料不足/字符串拆分等价，如适用）、结构/静态（关键绑定与类语义、明细/标签弹层/标签结果/条码资料结构、实际库存 v2 不回归、无新裸色新库、无新写入口、PA-02/PA-01/NAV-01/outbound）、行为回归；针对本批新视觉/新投影的断言在基线 `e22636c6` 必败（red，列失败断言/计数）→实现后通过（green）；变异逐项被拦截，既有测试不删除/不放宽/不加 retries/fixme/固定 sleep；`apps/miniapp/tests` 显式清单全量定向（基线登记 33 个 `.test.cjs`/388 项仅作基线，**非**仓库根 `npm test`）+ 定向 `structure`/`tabbar-icons`/`pa-fixes`/`s2-stock`/`stock-display`/`stock-visual` + `npm run check:preflight` + `npm run build` + `git diff --check`，记录原始 pass/fail/skipped/exit/耗时/日志/SHA；真实 DevTools（验收副本+4336+AppID `wx539425b4fa0aacac`）390×844（iPhone 12/13 Pro，windowHeight 671）与 `P13-WX 320x568`（windowHeight 446）实际运行：明细（两层/查件重/账面核对展开收起/按包吨按仓/按件重仓→批号等级→单包件重/未知其他资料不足/只读说明/返回/空错加载重试）、标签弹层开合输入查询清除与 `labelActive` 结果（汇总/命中卡/资料不足未知项/其他/账面核对展开收起/清除/重试/空错加载无效，旧命中/未知项/账面核对/清除真实运行）、条码资料（货主候选/查询输入/loading/结果卡字段/状态 chip/未映射未命中/空错/只读说明）、实际库存 v2 回归（两层读数/商品卡/既有搜索草稿筛选摘要空错几何）、PA-02/PA-01/NAV-01/outbound 回归；截图/点击/状态 JSON/rect、内部实际可点控件 ≥44、无横溢/重叠/遮挡/底部留白/console 错误/只读 GET/无业务写入，受控注入标 `INJECTED`/`SYNTHETIC`、不写库；证据只落 `.local/evidence/p13-wx/stock-subviews-*`（不进 Git）。验收副本仅作实际运行快照最小同步 stock 运行时必要文件（同步清单/前后哈希、pre-state 备份与明确恢复方法，保留 AppID/base/设备/`project*.json`/`config.js`/`miniprogram_npm`/已采用 outbound 与主视图运行时；4336 不重启/不停服/不 reset/不清库/不写业务数据/不共享迁移）；独立 verifier 功能验证 + 独立 designer 设计复验（各子视图统一性/层级密度/可读性/数据保真/已采用主视图未回归/样板潜力/边界）。
- **不做项/边界**：不新建或改其他页面（单据、我的、发货/outbound、登录等）；不推广或改动 outbound 已采用样板/代码/运行时、其他页面、全局 `app.*`、主题 tokens、`app.wxss`/`app.json`/`app.js`/`assets`/`config.js`/`project*.json`/Vant/`miniprogram_npm`；不改已采用实际库存主视图 v2 视觉/行为/数据；不改 API/后端/契约/数据库/迁移/权限/依赖/写链/共享 utils/业务语义；不改库存发货确认口径/写操作；不新增业务能力/筛选字段/匹配字段/新自动查询；不重算业务值/伪造合计数量/改变 D5 单码只读查询语义与已发布货主候选口径；不合并 master 或 P13 主分支、不推送/不上传体验版/不发布/不重建预览/不共享生产迁移/不跑完整 `npm test`、完整或定向 E2E、最终 L3；不代签真实微信/真机/HTTPS/整体视觉/用户实际验收；不改用户配置/不暂存用户 `project.config.json`；不关闭或修改上批 R-02 等未关闭项；不改已采用 outbound/实际库存主视图 docs 原文（历史只增不改）。
- **预期交付/等待用户采用决定**：prototype 分支实现代码 SHA/最终 HEAD（仅允许文件，逐文件清单与父提交、tree、+/- 统计）；design-lead 子视图统一设计规格与 checklist；验收副本同步/恢复与 4336/outbound/配置/已采用主视图保护记录；390×844/320×568 实际 DevTools 证据；独立 verifier 与 designer 报告（findings 关闭/acceptable deviations/principle gap/样板潜力/未做与边界）；关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md` 与收口报告 `.local/evidence/p13-wx/stock-subviews-close/`；六份 docs 回填（SPEC §20.7、ACC §25、DECISION_LOG、本文件、PRODUCT_MASTER、GOV §31.33）。**独立验证/设计复验通过不等于用户已采用本批库存子视图原型；收口后等待用户决定是否采用（是否纳入库存页视觉样板/是否并入 P13 功能分支/是否推广其他模块）；在此之前不并入 P13 主分支、不合并/推送/发布；不预先推广其他模块。** 详见 `P13_WX_SPEC` §20、`P13_WX_ACCEPTANCE` §25 WX-23、`DECISION_LOG` P13WX-44、`TEAM_TEST_GOVERNANCE` §31.33；合同登记报告 `.local/evidence/p13-wx/stock-subviews-requirements/report.md`。合同登记时全部 OPEN/进行中，收口时回填关闭记录。

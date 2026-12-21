# P13-WX 微信小程序验收矩阵（WX-0 建立）

> 状态：**WX-0 文档与合同已获用户确认；WX-1…WX-6 已实现；R3 复核整改功能/合同复验 pass（SHA 4ea332ad，`.local/evidence/p13-wx/r3-verify-report-r2.md`）；Web 1440/1280 视觉 + 独立设计审查完成、R3-UI-GAP-01 在 4cca078d 复截关闭（`.local/evidence/p13-wx/r3-visual-audit.md`）；微信 DevTools 模拟器受登录/审批工具阻塞未执行（0 截图，`.local/evidence/p13-wx/simulator-r3/`）；完整 L3/真机/生产验收未开始**。本文件的“待实现/待验证/阻塞”不是通过。
> 基线：`4873d5b3e2d4d33e760f6e2b42e670d4fc915452`；分支 `codex/P13-WX`；worktree `.local/p13-wx-work`。
> 配套：[P13_WX_SPEC.md](P13_WX_SPEC.md)、`DECISION_LOG.md` P13WX-1…P13WX-13、`IMPLEMENTATION_PLAN.md` P13-WX、`TEAM_TEST_GOVERNANCE.md` §31。

## 1. 证据与判定边界

- 状态只取：**WX-0 已交付（文档） / 待实现 / 待验证 / 阻塞 / 不通过 / 通过（仅在有证据时）**；当前证据只到第二轮定向复审，**不写完整验收/真机/L3 通过**。
- 四类结论分开：代码完成、构建通过、模拟器验证、实体设备/现场验收；后一者不得由前者代替。
- 模拟器（微信开发者工具）**仅**证明 320×568、390×844 逻辑视口下的界面/交互/状态；真机（iOS/Android 微信）另需真实 appid、开发/体验环境、HTTPS 域名、平台材料、设备与账号。D6 材料未提供 → 登录真机联调与真机验收**阻塞**。
- `touristappid` 只支持本地模拟器开发，不证明 `wx.login` code2Session、真实设备相机、安全区、软键盘或文件分享；不得用模拟登录/假 OpenID 声称完成 D1。
- 证据只落 P13-WX 自己的 `.local/evidence/p13-wx/**` 与 `.local/p13-wx-test-ledger.md`；不写四组候选/证据，不继承 P24 FL-09 例外。
- 子批只 L0/L1/L2 定向；完整 `npm run test`、完整 `npm run test:e2e` 只在 P13-WX 最终候选按独立组级治理执行（主/目录分别记录，`retries=0`、`workers=1`、独立临时库；失败冻结/分类/隔离/新 SHA 重做）；本文件不预写 L3 结论。

## 2. WX-0 交付核对（本轮）

| ID | 判据 | 状态/证据 |
|---|---|---|
| WX0-01 | 用户 D1–D7 写入生效 P13-WX 规格、`DECISION_LOG`、验收矩阵、`IMPLEMENTATION_PLAN` | **已交付并经用户确认**：`P13_WX_SPEC.md`、`P13_WX_ACCEPTANCE.md`、`DECISION_LOG` P13WX-1…13（含 WX-0 复核、P13WX-11 与 R3 P13WX-12/13）、`IMPLEMENTATION_PLAN` P13-WX |
| WX0-02 | 受影响的生效规格与旧文档注明取代/解冻/待补，保留历史不删 | **已交付（docs-only）**：`DEVICE_ENDPOINT_SPEC`/`OUTBOUND_FACT_SPEC`/`P24_SPEC` P13-WX 注记；`MINIAPP_ACCOUNT_BINDING_SPEC`/`ACCOUNT_IDENTITY_SPEC` 解冻说明；旧 `WECHAT_MINIAPP_*` 指向新规格 |
| WX0-03 | WX-0 不改产品代码、测试、迁移、部署配置；独立 worktree/分支；不混入四组候选 | **WX-0 时通过；后续实现阶段按独立合同改动**：`codex/P13-WX` 独立 worktree；无四组候选改动；不合并/不推送 |
| WX0-04 | API 渠道、请求字段、权限、幂等、错误/超时与未知结果恢复合同已静态核对；缺口逐项列待补 | **已交付（静态核对）→ 实现后复验**：见 `P13_WX_SPEC` §2–§6 与 §2.1 |
| WX0-05 | D6 阻塞项（真实 appid/环境/平台材料/真机）登记，不用模拟冒充 | **已登记阻塞** |

### 2.1 实施与独立复审状态（2026-12-19，非 L3/验收）

以下 §3–§6 保留 WX-0 建立的判据原文；其“待实现/待验证”状态是 WX-0 建立时值，**当前实施状态以本节和 §8 为准**（未逐行重写每行状态列）。

- **实现**：WX-1…WX-6 已在 `.local/p13-wx-work` 的 `codex/P13-WX` 实现，实现提交 **`41dd4fe8`**（未推送；R2 复审字节与该提交代码一致，复审后仅补文档/构建）：原生四 tab 壳、P12-4 `wx.login`/绑定/解绑/过期/退出流程、发货列表/详情与四类数量标签、work-list 扫码/手输/选件重/恢复、D3 实际桶与 Web 确认一致、库存/入库/查码只读、我的/作业回执；文件能力按 B9 阻塞显示、不模拟。
- **独立复审**：verifier 第二轮定向复审 **pass**（首轮 F-01…F-09/F-11 关闭；F-10 残余登记）。证据 `.local/evidence/p13-wx/verify-report-r2.md`、`.local/p13-wx-test-ledger.md`。定向数字：p13 API 5/5、line-batch-grade 系列 16/16、miniapp.test.ts 1/1、Web 7/7、miniapp node 73/73、work-list/outbound-buckets/p24-scan-offline 23/23、抽样迁移 5/5；API/Web typecheck 0，OpenAPI 字节一致。
- **P13WX-11 / 迁移 065**（原 063，R3 按 P13WX-13 改名）：仅放宽 `outbound_lines` 的等级依附批次约束，出库计划 API/Web 可真实创建“仅指定等级”行；inbound 仍拒绝；迁移 up/down/守卫/登记、迁移链测试通过；无测试 `DROP CHECK` 绕过。迁移现在 **126 文件/63 组/最新 065**（063/064 预留给四组，独立基线尚未合入，见 §9.7）。
- **残余（low，不阻断定向复审）**：R2 L-R2-01 无 miniapp 独立货主名录（F-10 已登记，页面用真实数据加载更多，不足以覆盖从未出现的货主）；L-R2-02 更正可访问名在同重同等级不同 batchId 时相同，但表单键/rowKey/提交用完整 JSON 键不串值（摘要契约无 batchNo）。
- **构建**：captain 在本 worktree 执行 `npm run build`（`tsc` typecheck + Web build）**exit 0 通过**，日志 `.local/evidence/p13-wx/captain-build.log`（在 worktree 的 `.local`）；这不等于小程序模拟器/真机验证。
- **未执行/阻塞**：完整 `npm run test`、完整 `npm run test:e2e`/单 spec E2E、微信开发者工具 320×568/390×844 模拟器、iOS/Android 真机/生产、迁移应用、L3、merge/push。D6 appid/平台材料与 B9 文件仍阻塞；不得将定向复审 pass 写成 L3/验收/真机通过。
- **R3 复核整改（2026-12-19，用户复核意见）**：提交链 `718cd03f`（A/B/C/E/F/G 整改 + 065 改号）→ `4ea332ad`（F01/F02/L01 修复）→ `4cca078d`（Web 工作清单叠压修复 + 验收回填）；详见 §9 WX-8 关闭表、`.local/evidence/p13-wx/reassessment.md`、`r3-verify-report.md`、`r3-verify-report-r2.md`、`r3-visual-audit.md`、`r3-ui-report.md`。功能/合同独立复验 pass；Web 1440/1280 视觉 + 独立设计审查完成；模拟器因 DevTools 登录/appid/CUA 审批工具阻塞未执行（0 截图，具体错误见 §9/`simulator-r3`）；D6 真实登录/真机、B9 文件仍单列阻塞。本段不改变“完整 L3/最终验收未开始”。

## 3. WX-1 账号、P12-4 与原生外壳

| ID | 验收判据 | 状态 |
|---|---|---|
| WX1-A01 | `wx.login` code→`POST /miniapp/login`；已绑定静默登录；未绑定 `MINIAPP_BIND_REQUIRED` 后转用户名+密码首次绑定→`POST /miniapp/bind`；不存密码；不显示 OpenID；`WECHAT_CODE_INVALID` 用新 code 重试 | 待实现/待验证；真实登录联调**阻塞（D6）** |
| WX1-A02 | 一个微信只绑一个账号、一个账号只一个有效 OpenID；冲突 409 中文提示不覆盖；解绑（二次确认）/退出分开；退出不误解绑；解绑只撤 miniapp 会话；停用/重置/解绑联动与 8h 过期按 P12-1 服务端规则呈现 | 待实现（服务端已有）；端侧待验证 |
| WX1-A03 | 会话过期 401 不显示成功；重新 `wx.login` 登录或回绑定页；错误/disabled/微信未配置/未迁移都有可读中文；不把服务端绑定接口写成已可用 | 待实现/待验证 |
| WX1-A04 | 我的账号/角色/显示名/绑定状态来自 `GET /api/v1/miniapp/me`（待补）而非猜测；不返回/显示 OpenID、appid、token | 待补接口；待实现 |
| WX1-A05 | AppSecret 仅服务端受控配置；小程序包/仓库/日志无 AppSecret；`project.config.json` 的 appid 可公开但正式 appid 待提供 | 待实现/待静态扫描；正式 appid 阻塞 |
| WX1-A06 | 原生 navigationBar + 原生 tabBar、四入口；不重做假状态栏/假胶囊/custom tabBar；不引入新组件库 | 待实现/待模拟器验证 |

## 4. WX-2 发货列表与详情

| ID | 验收判据 | 状态 |
|---|---|---|
| WX2-A01 | 列表支持按单号、车号、收货方、货主、仓库组合查找和状态/分页；搜索旧响应不覆盖新条件；空/加载/错/重试/翻页/返回保留条件 | 待实现；筛选参数与字段待扩容合同（`GET /outbound` 当前仅单号前缀/status） |
| WX2-A02 | 同车不同收货方分卡不合并；列表显示货主、发货仓库、车号、收货方、单号；长单按原行序展示，一单一行也先确认行 | 待实现/待验证 |
| WX2-A03 | 详情/列表用不同标签：**计划量**（仅计划字段）、**已登记作业量**（仅当前有效 work-list `summary`，active 且排除 pendingReview/revoked/replaced）、**尚未确认量**（同单/行同口径 `max(已登记作业量−Web确认实发,0)` 的页面展示差，不落库；无可靠来源显示待确认）、**Web 确认实发**（仅服务端确认/有效更正 actual；未确认不显示 0）。`actual*`/`scan*` 不误作已登记；待核对项单列不计有效；无经确认来源的估算不推算、不显示数字、不标实际/计划 | 待实现/待验证；`estimated` 当前 API 无，不推算 |
| WX2-A04 | 同品多行需显式 `lineId`；行序号、合同、批次/等级限制按原行上下文；换行/新建同品行不自动迁移 | 待实现/待验证 |

## 5. WX-3 扫码/手输与 WX-4 选件重、Web 确认

| ID | 验收判据 | 状态 |
|---|---|---|
| WX3-A01 | 扫码/手输有效项仅通过共享 `POST /outbound/:id/work-sessions/:sessionId/items` 写入：`lineId` 显式、`barcode` 原文、`entryMethod=scan/manual`、`scanFactId=null`、`clientKey` 稳定（UUID）、`Idempotency-Key` 稳定；响应 `source=miniapp` 由服务端落库；不出现 `scan_facts`/PDA 队列/`scanFactId`。**扫码/手输经服务端核实商品+订单行后可作装车预填；当前条码无批号/等级时，work-item 不得复制计划行 batch/grade 当实物信息，也不得视为已选实际库存桶**；仅可按目录参考重量作为预填/参考，不证明库存桶 | 待实现/待 API 测试；D3 复核后须改工作项快照；当前服务端快照仍复制计划行，属待修缺口 |
| WX3-A02 | 未知/未映射/歧义/跨货主/失效/错商品/错行均拒绝有效项，不自动换行；D4 下页面保留原码与原因，不新增服务端待核对记录；不造重量 | 待实现/待验证 |
| WX3-A03 | 重复条码同单 422 `PACKAGE_ALREADY_COUNTED`（带原行号）；跨单/待归行/旧 fact 占用 409；不静默改行/换品 | 待验证（服务端已有，miniapp Bearer 用例缺） |
| WX3-A04 | 同 `Idempotency-Key` 同正文重放→原结果；不同正文 409 `IDEMPOTENCY_CONFLICT`；**同 `clientKey` 同正文幂等、不同正文必须冲突拒绝（不得返回旧项当成功）**；重试/未知结果不新造 key | 规则已确认；服务端 clientKey 正文校验待补；待 API 测试 |
| WX3-A05 | 超时/网络失败/`TRANSACTION_OUTCOME_UNKNOWN`：显示结果未确认；先 GET work-list 按 `clientKey` 核对上下文；匹配 active→显示已收到；不存在→原 key+原正文重试；revoked/replaced 不复活；不显示已保存/不静默丢弃 | 待实现/待故障注入测试 |
| WX3-A06 | 撤回/换包保留原项与事件/替换关联；同 key 重放幂等；`newAttempt=true` 不作为普通进入/完成/回传；不调用 `/scan/plans/:id/facts` 或 `/submit` | 待实现/待验证；服务端撤回/替换已有 |
| WX3-A07 | 每次扫码/手输/选件重/撤回/替换/复核前后，库存、库存流水、Web 已确认实发不变；（若 D3）Web 确认前仍不变 | 待指纹测试（尚未运行） |
| WX4-A01 | D3：明确批次/等级精确限制；未指定维度通配；两者独立；无批次→无等级数据不变量保留；**留空不解释为只选未分批/未分级**；没有显式选项时不宣称该能力可用 | 待改规格/契约/API/Web/测试；当前代码为精确相等 |
| WX4-A02 | `bucket-options` 返回实际桶 batchId/batchNo/grade/pieceWeightGrams/pieces；`id` 用完整实际桶键；读取只读、不锁不预留；miniapp 用例通过 | 待实现/待验证 |
| WX4-A03 | work-item 接收并服务端校验 `select` 的实际桶对象（batchId/grade/pieceWeightGrams）→只接受当前仓库/货主/商品/正库存/满足 D3 约束的桶；成功写实际来源到作业项快照；不合省 422/409；无 barcode+select 不走自由 `unitWeightGrams` 自报为有效 | 待实现/待验证；当前契约缺实际桶字段、服务端仅检查 measureMode |
| WX4-A04 | Web 确认与选择器同规则：逐桶 D3 校验；展示各桶自身批号/等级；表单键不能只用 `pieceWeightGrams`（跨批同重不碰撞）；提交实际桶 batch/grade；Web 确认继续按实际桶扣减；候选读取后库存变化不预留，确认事务重验余额 | 待实现/待 E2E/API 测试 |
| WX4-A05 | D3 正/负验收：批号/等级空、仅指定批号、仅指定等级、两项都指定；两批多等级、同重不同批/等级；确认前指纹不变；确认后按实际桶扣减；显式只选未分批/未分级不在本批新增、不得由留空推断 | **已实现，R2 定向通过**（含迁移 065 仅指定等级真实出库计划行；inbound 仍受限） |
| WX4-A06 | 扫码/手输预填不复制计划行 batch/grade 当实物信息，不视为实际桶；Web 确认必须选择实际件重库存并按计划已填批号/等级过滤候选和校验；找不到符合限制的实际库存→拒绝确认、保留记录并提示核对；选件重实际桶与扫码预填口径不混 | 待实现/待测试；当前代码缺口未修 |

## 6. WX-5 本趟复核与只读页面、WX-6 我的

| ID | 验收判据 | 状态 |
|---|---|---|
| WX5-A01 | 复核只读取 `GET work-list`：有效/待核对/撤回/替换/事件/汇总分列；待核对不计有效；`newAttempt`/独立提交/未装/结束作业次均不新增；不把服务端已收到当 Web 确认 | 待实现 |
| WX5-A02 | 库存只读：货主/仓库/品名/型号/批次/等级/双计量/件数/重量/asOf；至少通过最小允许 `GET /stock/buckets` 或专用只读投影；pda 仍 403，Web 原行为保持，任何库存写/调整/流水仍 web-only | 待补渠道接口/待实现；当前 `GET /stock` 仅最小聚合，`/stock/buckets` web-only |
| WX5-A03 | 入库只读：`GET /inbound`、`GET /inbound/:id` 最小允许 miniapp 登录只读；分页/筛选、空/错/加载；pda/匿名 403；写/确认仍 web-only；补渠道/权限测试 | 待补接口/待实现；当前 web-only |
| WX5-A04 | 独立条码资料查询：只按当前选定的货主当前目录单码；不返回内部 UUID/来源组键；不开放 manifest/整本目录/管理/导出；旧全局 `/scan/catalog` 不替代；无此接口时列待补而非删项 | 待补 `GET /api/v1/miniapp/catalog-lookup`/待实现 |
| WX5-F01 | 文件能力（PDF/Excel 预览/转发）保留在范围但 B9 稳定接口前**阻塞**；不出现假按钮/模拟预览/下载；不调用别组 B9 分支；B9 后另立合同并验收 | **阻塞（D5/D6）**；不计完成 |
| WX6-A01 | 我的：账号/显示名/角色/绑定状态（`GET /miniapp/me` 待补）、退出、解绑（二次确认）；不显示 OpenID/密码/内部 ID | 待补接口/待实现 |
| WX6-A02 | 我的作业/回执：`GET /api/v1/miniapp/work-history` 只读、当前账号 `recorded_by` 作业项、分页；回执=同项服务器状态/时间/待核对原因；详情复用既有 work-session 读取；不新增回执表/不伪造；空/错/分页/过期状态覆盖 | 待补接口/待实现 |
| WX6-A03 | 分仓库存复用 WX-5 库存只读；“最近查看”仅本地 `wx` 存储的订单引用，刷新服务端后显示，不形成业务事实；无权限/已删显示空 | 待实现 |
| WX6-A04 | 不新增账号管理入口/RBAC/角色；不把 `/me/*`/`/accounts` 开放 miniapp | 待验证 |

## 7. WX-7 测试与验收计划

### 7.1 定向测试/构建（子批）

- 每次代码改动后：L0 按适用规则执行 `npm run check:preflight`（且对小程序 `apps/miniapp/` 的改动单独 `npm run miniapp:prepare`、JSON 解析、`node --check` 改动 JS）；批次收口按合同执行 `npm run build`；不把 build 当模拟器/真机验证。
- 定向 API/契约测试：`npx tsx --test apps/api/tests/miniapp.test.ts apps/api/tests/work-list.test.ts apps/api/tests/outbound-buckets.test.ts apps/api/tests/p12-1-identity.test.ts` 及新增 P13-WX 测试。新增至少覆盖：
  - miniapp token 的 `/outbound` 列表/详情、work-list 创建/读取/新增/撤回/替换/保存、`bucket-options`、`/stock/buckets`（若开放）、`/inbound`（若开放）、`/miniapp/me`、`/miniapp/work-history`、`catalog-lookup`；
  - §5 幂等/正文冲突/未知结果/条码错误/429/401/403；
  - §3.5 D3 全矩阵与 Web 确认（正向/负向）；
  - §7.3 库存/流水/已确认实发指纹不变；
  - 权限负向：pda/web-only 写接口拒绝 miniapp；miniapp 不能调用 Web 管理/确认/计划变更/审核关闭。
- 小程序单测：`node --test apps/miniapp/tests/*.test.cjs`；新增请求层、错误映射、幂等/恢复状态机、D3 候选/展示、格式化。
- 若改共享契约/API/Web：按合同和 `impact-map` 规则选定向 L1 spec（如 `outbound-work-list.spec.ts`、`outbound-bucket-ui.spec.ts`、`multiple-shipments.spec.ts` 及合同增列项）；因 `packages/contracts/` 映射 `all`，按既有组级治理用合同列明定向集合、不跑全量 E2E；无映射 fail closed，不跳过。
- 测试代码改动同产品同等评审/登记；不得删断言、放宽容忍、加 retries/sleep/fixme。当前 `apps/miniapp/` 在 impact-map 是 skip，需专门测试而非拿它当覆盖。

### 7.2 微信开发者工具模拟器

- 工具：本机 `F:\Install\微信web开发者工具\`（`cli.bat` 存在；本轮未启动）。appid 为 `touristappid`、API 本地地址当前为 `4310`（与 `server.ts` 4311 不一致，WX-1 前须统一/记录）。
- 视口：**320×568** 与 **390×844**；每页/状态至少首次加载、刷新、空、筛选无结果、错误重试、分页、搜索竞态、会话过期、相机取消/拒绝、键盘遮挡、重复点击/未知结果、待核对/撤回/替换；截屏与量测存 `.local/evidence/p13-wx/simulator/`，记录开发者工具版本、基础库、appid、API 环境、HEAD。
- 模拟器结果只记“模拟器验证”，不写“真机/现场通过”；`touristappid` 不验证真实微信登录。

### 7.3 真机与现场验收（D6 阻塞）

- 需要用户提供：正式/开发/体验 appid、开发/体验环境与 HTTPS 合法请求域名、隐私保护指引/相机用途/服务类目/审核材料、体验账号、可验收的 iOS/Android 机型与微信版本。
- 真机验证项：`wx.login`/绑定/静默登录/过期/退出/解绑、相机权限允许/拒绝/取消、连续扫码、完整码手输（前导零/大小写）、软键盘、原生导航/安全区、前后台切换、弱网/未知结果恢复、文件预览转发（仅 B9 正式接口可用后）。
- 记录设备型号/OS/微信版本/appid/环境/步骤/录屏截图；未执行前均为“阻塞/未验证”。生产/真实业务数据不做；不写真实样本匹配率。

### 7.4 组级 L3（未来，另授权）

- P13-WX 为独立并行批，不在四组统一 L3 候选内；未来最终候选只含 P13-WX 累计代码/测试 + 本批 closeout docs，执行完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别），按 `TEAM_TEST_GOVERNANCE` §31 和 AGENTS 失败纪律；不继承任何 FL 例外；合并、推送、迁移应用、预览重建需另行明确批准。
- 本文件当前未执行 L3；不写 L3/验收/合并通过。

## 8. 阻塞、待补与未决（WX-0 登记）

| 项 | 状态 | 说明 |
|---|---|---|
| 正式 appid / 开发体验环境 / 平台材料 | **阻塞** | 影响真实 `wx.login`、真机登录/相机/分享验收；WX-0 继续 |
| B9 正式 PDF/Excel 文件接口 | **阻塞** | 文件能力保留；等 B9 稳定后另立对接合同；不模拟/不借用 B9 分支 |
| D3 候选/作业项/Web 确认实现与测试 | **已实现，R2 定向通过** | 实际桶候选/保存/替换/Web 确认同规则；WX4-A01…A06；含 063 仅等级计划行（见下） |
| 仅指定等级出库计划行（P13WX-11） | **已实现，R2 定向通过** | 迁移 065（原 063 改名）只放宽 outbound_lines；inbound 仍受限；真实 API 创建仅等级行，已移除 DROP CHECK 绕过；迁移链/up/down/守卫通过 |
| `GET /miniapp/me`、`/miniapp/work-history`、`catalog-lookup` | **已实现，R2 定向通过** | 需保持权限/分页/最小字段测试；当前已验证 |
| `/stock/buckets`、`/inbound(GET)` miniapp 渠道 | **已实现，R2 定向通过** | Web 原行为保持，pda 仍 403，写/确认仍 web-only |
| 列表组合筛选、数量字段/估算 | **已实现，R2 定向通过** | `GET /outbound` 已加 vehicle/customer/owner/warehouse；四类标签来源见 `P13_WX_SPEC` §1.6；估算无来源不推算、不显示数字、不标实际/计划 |
| 扫码/手输预填与批号/等级 | **已实现，R2 定向通过** | 扫码经服务端核实商品+行可作装车预填；条码无批号/等级不复制计划行值当实物或视为已选实际桶；Web 确认选择实际件重库存并按计划过滤/校验，不符合时拒绝确认、保留记录提示核对（`P13_WX_SPEC` §3.5.5/WX4-A06） |
| 只选未分批/未分级显式选项 | **未实现（本批不新增）** | 当前模型无显式字段；留空不得当 only-none；需要时另立字段/契约/Web/迁移 |
| 独立货主名录候选 | **残余 low（L-R2-01/F-10）** | 页面已从真实 `/stock/buckets`、`/outbound` 加载更多真实货主；从未出现在库存/出库记录中的货主仍无法自动发现，不伪造名录 |
| 更正可访问名同重同等级不同 batchId | **残余 low（L-R2-02）** | 表单键/rowKey/提交用完整 JSON 桶键不串值；摘要契约无 batchNo，可访问名可能相同；实际批号文本仅在发货记录可见 |
| 模拟器 320×568/390×844、完整 L3 | **部分执行（R4）** | 2026-12-20 R4：用户登录并允许访问后，**390×844 逻辑视口 13/13 路由、独立 UI/UX 审查 aligned**（523×1131 栅格，无页面级横溢；13 路由 document scrollWidth=390）；**320×568 未执行**（DevTools 内置 30 机型无此尺寸，需用户手动添加自定义 320×568 后补）；375×667 仅替代小屏参考 11 页。**完整 L3 仍未执行**；不得以定向复审/模拟器代替。详见 `.local/evidence/p13-wx/r4-simulator-report.md`、`r4-simulator-ui-audit.md`。 |
| 真机/现场/生产验收 | **未执行/阻塞** | appid/环境/平台材料未提供；不能以模拟器/开发完成代替 |

## 9. WX-8 R3 复核整改关闭表（2026-12-19，按用户复核意见）

> 复核意见 `.local/evidence/p13-wx-advice/reassessment.md`；新对象 SHA **4ea332ad**（实现 718cd03f + F01/F02/L01 修复）。功能/合同复验报告 `.local/evidence/p13-wx/r3-verify-report-r2.md`。下表是 R3 复核项状态；最终验收/L3 仍按 §7 另行授权。

| ID | 复核项 | 处置与证据 | 状态 |
|---|---|---|---|
| WX8-A | 数量同趟、同原行、同作业版本；实发更正后有效值；第二趟/撤销/短关 | work-list 加性 `confirmed{matched,packages,weightGrams,lines}` 由 `confirmed.ts` 用同趟发货+`effective` 计算；仅 closed+confirmed trip+该趟唯一工作会话 matched；否则 null→待确认；miniapp metrics 只读 confirmed、无 `order.actual*` 回退、clamp 仅匹配。API 测试第二趟（整单 10/原始 12→第二趟 2）、更正 10→8、offset 回原、short_closed；verifier t7 复核 A 无回归 | **关闭（t7 pass）** |
| WX8-B | 库存双层（包吨+件重）不漏算/不重复 | `GET /api/v1/miniapp/stock`：聚合层 stock 与实桶层分列、服务端 summary/分页；同商品两类并存；miniapp 库存页双分区。测试仅包吨/仅件重/混合/筛选/总数；verifier t7 发现 L01（零库存桶）后已修：桶层 `pieces>0` 与 Web 库存列表同口径、聚合层保持 Web 同口径；`p13-wx-r3` 6/6；t7 L01 关闭 | **关闭（t7 pass）** |
| WX8-C | 现场辨单 + 原趟保护 + 409 后重新确认 | 返回仓库名/车号/趟等加性字段；四页持续显示收货方/车号/货主/仓库/趟号/原行；写请求 guard 成对、409 `WORK_TRIP_CHANGED` 写前校验零写入；客户端冻结原 session/trip，不自动挂新趟。首轮 t3 发现 F01/F02 high，t5 修复：原账号安全解除路径；四页 reconfirm 先解除/核对再按 `context.activeTrip` POST 新趟 session，latestSite 与文案同源，无 activeTrip 禁提交；t7 探针/测试确认新 s2/trip-2/新车号、旧 s1 不再用 | **关闭（F01/F02 经 t7 pass）** |
| WX8-D | 未知结果提示可隐藏但身份/账号关联保留 | pending-action hidden 标志、跨重启、actor 绑定；hide/reopen/retry/verify 账号检查；仅 resolved 后 resolve；恢复入口在复核/工作页/我的。F01 后新增：原账号在服务端明确 409 零写入、原 session 查无该 clientKey、旧 guard 不可能匹配时，经二次确认可显式解除原请求（不是 hide/自动 clear）；网络/仍匹配/他账号/冲突/已成功不误清；createSession 保守留待核对。t7 探针 16 场景、trip-release 7 等通过 | **关闭（核心 + F01 经 t7 pass）** |
| WX8-E | 更正页可见实际批号；只改一桶回原桶 | `CorrectionSummary`/records buckets 加 `batchNo` 来自 product_batches（非 UUID）；Web 更正表格/摘要/aria 显示实际批号，同重同等级不同批可辨；完整桶键 rowKey/提交；E2E 断言只改 A 桶 `A:1->0`、`B:1->1`，流水仅 A +1，余额 A/B 正确；verifier t3/t7 通过 | **关闭（t7 pass）** |
| WX8-F | 已发布目录货主候选（无库存/无出库） | 新增 `GET /api/v1/miniapp/catalog-owners`（已发布目录 owner heads，keyword/page/pageSize）；miniapp 查码页只用此接口、只显示 ownerName、可分页保已选；API 验证仅已发布目录且无库存/无出库的货主可查单码，未发布不返回；权限负向；t7 通过 | **关闭（t7 pass）** |
| WX8-G | 迁移编号冲突/发布顺序/集成基线 | P13WX-13 记录；旧未应用 063 改名唯一 065，063_print/064_billing 预留给四组；注册/守卫/迁移链/测试/规格同步；独立库 up/down/再 up、down guard、checksum/幂等通过；当前独立基线 4873d5b3 的 063/064 缺口为集成前状态；最终候选须在含四组 063/064 的整合树重跑 L2/L3；未触碰四组/未应用业务库 | **关闭（t7 pass，仅独立基线；整合树待做）** |
| WX8-H | R3 验证（L0/构建/定向/受影响 E2E/模拟器/视觉） | 4ea332ad：preflight exit0 38.7s、build exit0 63.8s、API 合同 12/12、grade/migration 16/16、miniapp 112/112、Web 7/7、OpenAPI 一致 2,631,143 chars/371 ops、受影响 E2E 8 spec **35/35**、既有受影响 API 49/49、迁移样本 7/7；首跑 E2E 环境失败已保留并登记 `E2E_FLAKE_LEDGER`。**Web 视觉/设计**：4cca078d 上 ui-verifier 真实 Playwright 1.65.0 Chromium + 最终 dist/隔离 API，12/12 步、20 张最终截图（1440×900/1280×800，0 pageerror/0 console error/0 failed request/20 无页面级横溢）；发现 R3-UI-GAP-01 叠压后 t8 修复（batchUnconfirmed 可见文案改「未确认」、aria 保留全句、items/history/lines 列 ellipsis/列内截断；Web 单测 7/7、typecheck/preflight/build、outbound-work-list 5 pass），同状态复截重叠对=0、td scrollWidth==clientWidth、gap 关闭；其余 aligned/acceptable deviation，详见 `r3-visual-audit.md`。**模拟器**：**外部工具阻塞未执行、0 截图、不写通过**——DevTools 2.02.2609240 `islogin false`（main-ticket empty/already-logged-out）；原 touristappid `open` code 10「不存在此 AppID」（`formatProject reject tourist/empty appid`）；证据副本 appid wx539… `open` code 10「需要重新登录」、`auto` `APPID_ERROR`；CUA getApp `APP_ACCESS_TIMED_OUT` 审批未授权后不重试；320×568/390×844 及指定小程序页/状态均未验。D6 真机/真实登录、B9 文件单列阻塞 | **部分通过：功能/合同 pass + Web 视觉 pass + gap 关闭；模拟器外部阻塞未完成；完整 L3/真机未做** |

## 10. 修订记录

- 2026-12-19 WX-0：建立验收矩阵；纳入 D1–D7、接口/渠道/权限/错误恢复合同与待补/阻塞项；未改产品/测试/迁移，未跑测试/构建/模拟器/真机/生产。
- 2026-12-19 WX-0 复核：用户确认《本批理解》并补充 P13WX-10；更新 WX2-A03/WX3-A01/WX3-A04/WX4-A05/WX4-A06/§8：扫码/手输预填不伪造批号/等级、Web 确认实际桶限制、clientKey 正文冲突、数量标签来源与估算不推算。
- 2026-12-19 实施/复验：WX-1…WX-6 实现；首轮 verifier needs_revision findings F-01…F-11 修复；第二轮独立复审 **pass**；迁移 065（原 063 改名）支持仅指定等级出库计划行（P13WX-11/13）；未跑完整 test/E2E、模拟器、真机、L3；验收未完成，不写通过。
- 2026-12-19 R3 复核整改：新增 P13WX-12/13；完成 A–G 整改与迁移 065 改号；独立 t3 needs_revision（F01/F02 high、L01 low）→ t5/t6 修复 → t7 **pass**（API 12/12、grade/migration 16/16、miniapp 112/112、Web 7/7、受影响 E2E 35/35、preflight/build、OpenAPI）；Web 1440/1280 视觉/独立设计审查完成并关闭 R3-UI-GAP-01（4cca078d）；微信模拟器受外部工具登录/审批阻塞未执行（0 截图），真机/D6/B9 继续阻塞；未跑完整 test/E2E/L3，未合并/推送/应用迁移。
- 2026-12-20 R4 专项整改：新增 P13WX-14 / §10；代码 **905c52f8**：服务端五个 work-list 写命令 replay-first、guard 409 `idempotencyChecked:true` 凭据、创建作业次 verify 原 key/正文同键重放、统一解除/二次确认、旧输入隔离、review.openReplace/bucket replaceMode 保护、develop+显式能力/发布环境门禁。captain 独立定向 **150/150 pass**（含 R4 API 5/5、miniapp 133/133、miniapp.test 1/1）、preflight/build exit 0、原 3 用例 after exit 0、outbound-work-list E2E **5/5 passed (2.1m)**；报告 `r4-verify-report.md`（captain 接管卡住的 verifier t3，非 R4 实现者）。模拟器：用户登录/允许后 **390×844 13/13 路由 + 独立 UI/UX 审查 aligned**；**320×568 未执行**（内置 30 机型无此尺寸，需用户手加自定义设备），375×667 仅替代参考；详见 `r4-simulator-report.md`/`r4-simulator-ui-audit.md`。D6 真实登录/真机、B9、063/064 整合树、迁移 065 整合应用、完整 L3、合并/推送/预览重建/生产仍未做/未授权；四组统一 L3/合并后 P13-WX 再独立整合，保留唯一 065。

## 11. WX-9 R4 专项关闭表（2026-12-20）

> 对象 SHA **905c52f8**；用户 R4 范围仅五项小范围专项整改与定向验证/独立复审/模拟器页面审查，不进入最终 L3、不合并/推送/预览重建/业务库迁移/生产。复核前证据为 `.local/evidence/p13-wx/r4/case*.before.log`；复验报告 `.local/evidence/p13-wx/r4-verify-report.md`；模拟器报告 `.local/evidence/p13-wx/r4-simulator-report.md`、`r4-simulator-ui-audit.md`。

| ID | R4 复核项 | 处置与证据 | 状态 |
|---|---|---|---|
| WX9-1 | 创建作业次超时后换车/换趟；复用服务端幂等记录核实原结果，不清缓存/不新造 key；其他订单不被旧 pending 锁死 | `commands.ts` `replayOrProve` L81 + 五个写命令先 replay 后 guard；同键同正文返回原结果不重复 attempt/不新建，异正文 409 `IDEMPOTENCY_CONFLICT` data=null；仅未命中且 guard 不匹配才带 `idempotencyChecked:true`。`work-client.js` verify createSession L626 原 key+原正文重放成功清 pending 并给出原结果+最新状态；原 3 用例 after exit 0（3 次 order1 同一 originalKey，release 后他单可 received）；R4 API 5/5、miniapp 定向通过。 | **关闭（定向）** |
| WX9-2 | 统一所有解除入口安全校验与二次确认；直接 reconfirm 同样；取消保留；切新趟旧条码/手输/选桶/草稿不可提交新趟 | `pending-release.js` L44/L81 统一安全校验+同一 modal，所有页（scan/manual/bucket/review/mine + context-sync）委托；`pendingReleasable` 仅持久 409 证据；case2 after：直接 reconfirm 取消→1 dialog/pending true/s1/barcode 保留，确认→2 dialogs/pending false/绑定 s2/trip-2/barcode 清空，不重扫提交新写 0、`VALIDATION_ERROR`；case3 after：超时无证据 dialogs 0/new writes 0/pending true；旧选择清除与页面隔离测试通过。 | **关闭（定向）** |
| WX9-3 | 严格区分网络超时/结果未知/服务端明确拒绝/已成功；不能仅凭 activeTrip 变化判原请求未执行 | 客户端 `tripGuardEvidenceFromError` 仅接受 409+`WORK_TRIP_CHANGED`+`idempotencyChecked===true`；timeout/网络/500/无证据 409/GET 快照不产生 evidence；`resolveTripChangedPending` 不再读 GET 推断解除；冲突/超时/未知保留；已成功返回/重放原结果清 pending；错误/文案区分。R4 无证据矩阵测试通过；三份 before/after 对照已存。 | **关闭（定向）** |
| WX9-4 | 补 review.openReplace 原趟保护；bucket replaceMode reconfirm/无活动趟/旧作业次页面测试 | `review/index.js` `openReplace` 先 pending/valid item/replaceGuard；无 `_frozen`/活动趟、旧作业次/旧 item 拒绝导航并给中文原因；submitReplace 同步校验；`bucket` reconfirm 经统一核对/证据/确认，清除旧 replaceItemId/replaceSessionId/选择，仅作为当前活动趟新增加；新增 `r4-bucket-replace.test.cjs` 与 R4 页面测试在 133/133 中通过。 | **关闭（定向）** |
| WX9-5 | 正式发布环境不得暴露本地开发兼容登录/说明/调试入口；环境配置与开发能力分离 | `runtime-env.js`（缺失/异常 fail-closed release）、`dev-access.js`（仅 develop+显式 storage true）、`config.js`（trial/release 缺 base 明确报错且不落 loopback/HTTP；缺 HTTPS 拒绝）、`request.js` 运行时选 base；`auth/api.compatLogin` 非 develop/未显式开启拒绝且 0 请求；WXML 开发块 `wx:if`；release 登录错误无本地开发/兼容登录文案；`r4-runtime-env.test.cjs` 通过。D6 正式 base/AppID 仍缺（有意 fail-closed）。 | **关闭（开发门禁定向）；D6 正式发布配置仍阻塞** |
| WX9-6 | 新 SHA 后受影响 API/小程序单测/页面测试/L0/构建/必要定向 E2E/独立复审 | 905c52f8：preflight/build exit 0；captain 定向 **150/150 pass**（R4 API 5/5、miniapp 133/133、miniapp.test 1/1、R3/backend/bucket 等）；原 3 用例 after 3 个 exit 0；outbound-work-list E2E **5/5 passed (2.1m, exit 0, temp DB dropped)**。原 verifier 卡住，captain（非 R4 实现者）接管并 PASS，无 finding；未跑完整 test/E2E/L3。 | **关闭（R4 定向；完整 L3 未做）** |
| WX9-7 | 模拟器 320×568、390×844 逐页验证 + 独立 UI/UX 审查 | 用户登录/允许访问后：**390×844 逻辑视口 13/13 路由 aligned、无 principle gap、无 high/medium**（523×1131 栅格；13 路由 doc scrollWidth=390）；登录开发态/扫码/手输/选件重/复核/库存/目录/我的/历史/错误空态均截图；375×667 替代小屏 11 页 aligned 仅参考。**320×568 未执行**：内置 30 机型无此尺寸，需用户在模拟器菜单手加自定义 320×568 Dpr2 后补；模拟器不证明真实登录/真机/异常恢复流程。 | **部分通过：390 已审；320 待用户加设备；不写双尺寸通过** |
| WX9-8 | 报告模拟器最少准备材料/操作；模拟器/真实登录/真机分别记录 | `docs/P13_WX_SIMULATOR_PREP.md` 列出最少操作（登录 DevTools、可用非 tourist AppID、允许 CUA/保持窗口、开发环境要求；隔离合成 API/副本由我方备）；本次会话已获得登录/AppID/窗口授权的操作事实记入模拟器报告；D6 真实登录/真机仍单列。 | **已记录** |
| WX9-9 | 范围/发布顺序/迁移 | R4 未改 apps/web、迁移、四组；迁移仍唯一 065（063_print/064_billing 留空缺口）；未合并/推送/预览重建/业务库迁移/生产。四组统一 L3/合并后 P13-WX 再独立整合并重验；B9 仍保留待另立合同。 | **约束保持；最终整合/L3 未做** |

## 12. WX-10 R5 设计还原第一阶段验收矩阵（2026-12-20 用户确认）

> 用户确认 R5 方案与五点决定；**撤回 R4 UI “13/13 aligned”结论**，R4 业务/定向证据保留。第一阶段 6 页面/视图：发货列表、发货详情、扫码记录、手输条码、选件重、本行记录；其余页面保留、待用户验收核心后阶段 2。视觉基准=原交互原型+原始截图；统一主题 token、原生导航/tabBar、现有 Vant，不引新库；不逐像素复制但不得再次自行更改整体设计语言（明显偏离需说明理由/影响）。以下状态在阶段 1 实施前为**待实施/待验证**，不得预写通过。

| ID | 验收判据 | 证据要求 | 状态 |
|---|---|---|---|
| WX10-A | **视觉语言/密度**：主题 token（钢蓝 #315a78/深蓝 #294c64、墨 #202c36、页底 #f3f6f8、细线 #d8e0e5、成功/警示色）、字号层级、细线白卡、原生 nav/tab/安全区、Vant 主题映射；无亮蓝 #409eff 主色；移出内部术语/B9/开发批次/技术说明，保留必要短业务提示；各项明显偏离都写理由/影响 | token diff、390×844/320×568 页面截图、设计审查逐项 | 实现完成；独立设计审查 t8 pass；用户实际验收待做 |
| WX10-B | **发货列表**：四段 全部/待开始/记录中/已确认 + 数量；同车两家/同车N单；单框搜车号/货主/收货方/单号；390 首屏约 4 张、320 至少 2 整张+下一张露头；四类数量按明细展开；同车不同收货方不合并；状态映射按 P13_WX_SPEC §11.3；短关/作废/撤销/历史状态不混入三类且可从全部/业务状态筛选查到 | 业务映射测试（open/partial/confirmed/short_closed/voided/cancelled/history；当前趟有/无有效/待核对）；同车两家同业务数据原图/实现并排 390/320；搜索竞态/空错/分页；服务端完整 counts 与 sameVehicleCount 测试（非当前页）；Web/PDA keyword 回归 | 功能 PASS（R5 API 9/9、真实 42/42、页面行为 7 项）；设计 aligned/可接受偏差（t8）；用户实际验收待做 |
| WX10-C | **查询加性合同**：保留 keyword 单号前缀（Web/PDA 不改）；新增 search 单框综合搜索、taskState、withFacets=1；counts 排除当前 taskState、按全部其他条件、不含分页（all=pending+working+confirmed+other）；sameVehicleCount 按当前全部筛选含 taskState、不含分页；现有调用响应/排序/分页兼容；无库存写链/迁移；文档/测试合同 | 契约/API 测试（完整数据 6+ 单、分页小页、同车、各状态、关键字/其他筛选组合）；Web/PDA 既有 API 测试回归；OpenAPI 同步 | PASS（R5 API/契约 9/9、OpenAPI 同步、真实 4336 只读 42/42、旧 Web/PDA 回归） |
| WX10-D | **发货详情**：收货方/车号/仓库单头+滚动吸顶；紧凑原行（原行次/合同/品名/规格/计划/已记）；单内搜索品名/型号/合同、筛选、排序（原单/品名/型号/有编码）、选中行展开登记入口、单行自动展开/单行隐藏排序；底部固定本趟已记+查看本趟记录；原行身份不随排序变；1/3/15 行；390 约 6 行/320 约 3 行；返回保留条件/选中/滚动 | 1/3/15 行同数据截图 390/320；搜索/排序/选中/返回/记录归属行为测试；本趟合计与 work-list 一致；原设计图/实现并排；保留 R4 guard/恢复 | 功能 PASS；设计 aligned（t8）；V-01 关闭；用户实际验收待做 |
| WX10-E | **扫码/手输/本行记录**：真实扫码一次直接登记（服务端有效结果后才更新进度）；本行计划/已记/最近最多 3 条有效条码；底部三链接；手输大输入保留前导零/连续输入/错误保留原文；同车切单先到目标详情核对收货方/原行；本行记录只含当前单/趟/原行，含有效明细/来源/重量/时间/撤回替换历史并能返回来源；R4 原趟/未知/幂等/恢复保持；技术文案清除 | 扫码成功/重复/错码/取消反馈、手输连续两包、前导零、最近码顺序与有效性、同车切换、本行记录撤回/换包/返回、挂起/409/超时恢复测试；扫码/手输/本行记录 390/320 并排；真实相机/键盘真机另列 | 功能 PASS；设计 acceptable deviation（t8；F-02/F-03/F-04 关闭）；真实相机/键盘真机另列；用户实际验收待做 |
| WX10-F | **选件重**：单头/计划；批号→等级→具体重量分组；同重跨批/等级独立；按批号/等级/重量搜索并保留已选及进度（搜索/切批/返回）；库存/已选真实数字；底部本行已选+返回本单产品+三链接；无可用桶/按包吨简短不适用；保留 replaceMode 原趟/活动趟/item 安全 | 片重跨批同重/不同等级同重数据；组展开/折叠、搜索、已选保留；3→8→+1=9；−/撤到 0；跨批同重独立；并发/原趟/409/超时/幂等/部分成功防护；可见证据 390/320 并排 | 功能 PASS；设计 F-01…F-05 关闭复验后 pass（t8，390/320 同测）；用户实际验收待做 |
| WX10-G | **选件重原子性与记录保护**：多条调整优先现有 saveWorkList 事务+version；原子/409 零变更/不覆盖/不重复；仅当前单/趟/行/完全匹配桶 active；删除/替换保留历史/原操作人；目标含非当前操作人须列原操作人/件数/时间核对确认，无法区分则阻止并引导本行记录；不得误撤其他行/桶/未核对他人记录；不改库存写链/不新增迁移 | API 原子性/版本冲突/重复键/超时恢复/替换历史测试；他人记录确认与拒绝测试；R4 原趟/挂起回归；模拟器操作前后证据 | PASS（独立真实后端写链 1/1；ops 13/13；3→8→+1=9/409 零变更/回滚/幂等/他人记录/历史/库存零变化） |
| WX10-H | **320×568 与验收环境**：按用户授权在 DevTools 窗口协助添加/选中自定义 `P13-WX 320x568`（320×568/Dpr2）；390/320 两逻辑视口同数据实图；保持 4336/DB/服务运行，sync 副本持续更新并保留已有订单/操作数据，不 reset/停服；核心完成后交用户实际体验，无验收不阶段 2；若设备操作受限给具体阻塞，不用 375 替代 | 设备列表/截图尺寸（逻辑视口 390×844/320×568）、验收环境 PID/health、sync 记录、用户可用性检查；用户操作验收记录 | 环境保持 PASS；自定义 P13-WX 320x568 已配置并实测；核心完成后待用户实际操作验收（4336/DB 保持运行） |
| WX10-I | **测试与独立审查**：开发自测（受影响 API/契约/小程序/page、typecheck/preflight/build/必要定向 E2E，不跑完整 L3）；修复前/后对照；原设计图 vs 实现图并排（同数据、两视口）；**非实现者独立设计审查**逐页；同车两家、15 行三合同、跨批同重、连续登记、撤回换包、实际点入页面证据；不得以能打开/无横溢判设计通过；R4 回归保持 | 自测日志/数字、证据目录、逐页并排图/原图路径、独立审查报告、用户操作反馈；更新 DECISION/SPEC/ACCEPTANCE/IMPLEMENTATION/TEAM_GOVERNANCE | 开发自测+独立功能验证 PASS；非实现者独立设计审查 t8 pass（F-01…F-05 CLOSED）；用户实际验收待做 |
| WX10-J | **范围与发布边界**：阶段 1 仅 6 视图，不实施其余页面（阶段 2 待核心实际验收后）；不启动最终 L3、不合并/推送/上传体验版/发布/业务库迁移/生产；不干扰四组；保留 065/063_print/064_billing 顺序；B9、D6 真机/真实登录另列 | 范围 diff/文件清单/未提交说明/环境记录；无四组改动 | 约束保持；阶段 2 未开始；未启动最终 L3/合并/推送/上传/发布/业务库迁移 |


### 12.1 R5 第一阶段完成与交接记录（2026-12-20，待用户实际操作验收）

- **代码提交**：`e52b6442 feat(p13-wx): restore R5 core miniapp experience and list facets`（接在 docs 合同 `097f4ed4` 之后；47 files，产品/测试/生成契约；未改 Web/PDA/迁移/四组；`apps/miniapp/project.config.json` 既有本地修改未纳入提交）。本收口文档另随 docs commit 落库；未合并/未推送/未上传/未发布/未应用迁移。
- **范围**：仅阶段 1 的 6 个页面/视图——发货列表、发货详情（含滚动单行/工具/选中展开/底栏）、扫码、手输、选件重、共享本行记录（新增 `pages/line-record/index` 路由，属 6 视图之一，未新增底部入口；其余 13 页范围保留，阶段 2 未开始）。主题 token/原生 tabBar/Vant 映射、R5 列表加性查询/计数、选件重逐包/总数原子保存、及 current-trip gating（部分确认后旧 closed session 不计入本趟）已入代码。
- **实现与修复链**：t1 后端加性只读合同；t2 主题；t3 列表/详情；t4 扫码/手输/选件重/本行记录；t7 设计 finding 修复；t9 core 当前趟展示修复；t10 ops 当前趟展示修复。t6 独立设计初审 `needs_revision`（F-01…F-05）→ t7 → **t8 独立设计复验 verdict=pass，F-01…F-05 全部 CLOSED**；功能 verifier t5 独立发现 V-01（Web 部分确认后旧趟进度显示，medium）→ t9/t10 修复 → 原 probe 修复后 PASS；F-06/A-08 设计残差 为可接受/信息级，不阻断。
- **开发自测与独立功能验证（最终态，t5 PASS）**：
  - `check:preflight` exit 0（文案禁用词 0、token 新增 0）；miniapp 全量 **156/156 pass**（含 R5 ops 13、R5 outbound-detail 7、R4 安全、structure 4/4）；定向子集 47/47；R5 API 契约/真实 DB/HTTP **9/9**；R4 API **5/5**；原 R4 三个恢复用例 3/3 exit 0；
  - 独立真实后端写链（隔离临时库）**1/1 pass**：3→8 一次 save 5 add、+1=9、同键重放、同键异正文 409、旧 version 409 零变更、非法操作 422 整次回滚、他人记录核对/保留原操作人/撤回替换链、库存/流水零变化；
  - 真实 4336 只读 **42/42 checks**：counts `{all:6,pending:4,working:1,confirmed:1,other:0}`，逐单 taskState 与 work-list 独立复算一致，pageSize=1/2 counts/同车数稳定，旧无 facets 响应保持旧字段；未写验收库/未 reset/未停服；
  - 定向 E2E `outbound-work-list.spec.ts` **5 passed (2.2m)**（后端/合同最终态未变；独立临时库 teardown 已删）；用户可见文案独立扫描 19 文件/1783 字符串 **hits=0**；未跑完整 `npm run test`/完整 E2E/L3/`npm run build`（R5 未改 Web；preflight 已含 typecheck）。
  - 证据：`.local/evidence/p13-wx/r5-verify-report.md`、`r5-verify/`、`.local/p13-wx-test-ledger.md`。
- **独立设计审查与双视口证据**：`.local/evidence/p13-wx/r5-design-review/review-report.md`（t6 初始 needs_revision + §8 t8 pass/F-01…F-05 CLOSED）、`repair-evidence.md`、`independent-measurements.md`、`t8-*`/`after-*` 截图。最终同数据原设计/实现六视图并排：`.local/evidence/p13-wx/r5-core-implementation/compare-390.png`、`compare-320.png`、`compare.html`（390=`iPhone 12/13 (Pro)` 390×844；320=自定义 `P13-WX 320x568` 320×568/Dpr2；320 截图输出 375×665 为 DevTools 117.19% 缩放，逻辑宽实测 320；390 输出 363×785=93% 缩放）。同车两家、15 行三合同、批号→等级→重量跨批同重、3→8→+1=9、连续手输、同车切换/切换前到详情核对、本行记录/撤回/换包、按包吨不适用、异常/恢复/409/超时/他人记录等证据见 `r5-verify/`、`r5-design-review/`、`r5-core-implementation/`。
- **验收环境（保持运行）**：`.local/p13-wx-acceptance/project`；API `http://127.0.0.1:4336/api/v1`（当前监听 PID **5352**、launcher 26424，health 200）；专用持久库 `maozhi_p13wx_accept`（未 reset，保留 6 张出库单/2 张入库单/目录/已有 03 作业会话）；验收副本 30 文件与 worktree 最终代码哈希一致；`project.private.config.json` 已加入本地 `auto.device` 自定义 `P13-WX 320x568`（非产品配置）；合成账号/步骤见验收 README。**用户操作验收完成前不自动关闭服务、不 reset 数据库。**
- **待用户实际验收/边界**：本轮 PASS/设计 pass 仅覆盖阶段 1 的开发自测、独立功能验证和独立设计审查；**用户实际查看和操作 6 视图的现场验收尚未进行**，不能据本行启动阶段 2。真实 wx.login/真机相机/键盘安全区（D6）、B9 文件能力、完整 L3/合并/推送/上传/发布/业务库迁移均未做/未授权；不干扰四组。下一步：用户打开验收副本并体验 6 视图后给反馈；阶段 2（其余 8 视图）等用户确认后再启动。


### 12.2 R5 设计结论适用范围更正（2026-12-20，用户指定；仅追加验收记录）

- 用户 2026-12-20 明确：完整微信小程序设计原型为 `D:\maozhi-acrylic-wms\.local\evidence\wechat-full-prototype\WECHAT_FULL_PREVIEW.html`（先读同目录 README；完整四入口发货/库存/单据/我的及子页面，非单页发货预览）。此前 R5 主要引用的 `docs/WECHAT_DISPATCH_PREVIEW.html` 仅是待发货工作流预览，离散截图也不能代替完整原型逐页核对。
- **R5 的 t8 设计审查 pass / aligned 结论只适用于当时使用的对照范围（阶段 1 六核心视图相对于旧交互原型/原始截图）；不得外推为完整小程序设计通过，也不得据此认为库存、单据、我的等其余页面已对齐。R5 的设计结论需按完整原型重新评估。** R4 撤回结论、R5 代码/测试/截图/历史记录全部保留，不删除、不覆盖。
- 2026-12-20 已按完整原型只读复核（Playwright headless 实际走查四入口与核心流程，390×844/320×568；证据 `.local/evidence/p13-wx/r6-readonly/`；《本批理解》待用户确认）。只读复核发现完整原型下仍有核心视图整改候选（含多件选件重撤回语义与按钮、撤回确认上下文、同组多包记录展示、异常/恢复层残留内部词、1/3/15 行实图证据缺口等）；**在用户确认 R6《本批理解》与更新后的合同前，不改产品代码、正式规格、测试或迁移。**
- R5 功能独立验证（t5 PASS/V-01 关闭）与被测代码事实保留；本更正是设计基线与结论适用范围的限定，不撤销 R5 业务/安全验证记录，也不启动阶段 2、最终 L3、合并、推送、上传、发布、预览重建或业务库迁移；4336 验收服务与 `maozhi_p13wx_accept` 数据保持运行、未 reset。后续正式规格/决策台账/验收状态在用户确认 R6 合同后再同步更新。

## 13. WX-11 R6 完整原型复核与六核心视图整改验收矩阵（2026-12-20 用户确认）

> 用户确认《R6 本批理解》及完整原型基线（SHA-256 `935E...073C38`）；R5 设计结论仅限原对照范围；R6 仅六核心视图；阶段2未授权；结果在完成后回填，当前均为**待实施/待验证**。

| ID | 验收判据 | 证据要求 | 状态 |
|---|---|---|---|
| WX11-A | **范围/基线**：R6 只六核心视图；完整原型 `WECHAT_FULL_PREVIEW.html` 实际逐页走查；现行 P13-WX 业务规格优先；旧独立回传/计划变更/本趟未装/模拟等不恢复；阶段2不启动；不改四组/L3 | 《本批理解》、完整原型走查日志/截图、R6 合同/决策、范围 diff、服务/DB 只读记录 | 已完成：合同/基线/范围确认；只改六核心；旧流程未恢复；阶段2未启动 |
| WX11-B | **G-01/G-02/G-03 本行记录**：同桶有效 select 项只读聚合显示（如 320.0 千克 × N 件，展开核对成员 id/操作人/时间/关系）；每次减少 1 件，多件项用 `saveWorkList` 原子 replace 为少 1 件，1 件时才整项撤回；保留原项/替换/操作人/时间；他人操作显示操作人/数量/时间并确认，不能确认归属停止核对；确认框含收货方/单号/行次/方法/条码或桶/数量 | 单测/行为 + 隔离真实后端：2→1→0、1→0、其他行/桶不动、他人确认/缺失操作人阻止、409 零变更、超时同键、库存零变化；390/320 截图（聚合/展开/确认）；R4/R5 安全回归 | PASS（独立功能）：G-01/G-02/G-03 真后端/页面流程/原生确认框/聚合成员通过；设计 t6 pass；用户验收待做 |
| WX11-C | **原型差异/密度**：D-01 320×568 首屏至少 2 条完整可操作件重行（尽量3；批号/等级/重量/已选/−/＋、触控≥44；不足3记原因）；D-03 选件重同车切换先回目标详情、不跨单带输入；D-05 扫码/手输显示货主与仓库；D-02 暂缓；D-04 不增加 | 320/390 截图与量测（首屏行数/控件 rect/触控）；同车切换操作链/目标详情；D-05 文案；D-02/D-04 说明 | PASS：D-01 验收03 320 3条完整；隔离同车链接时2条达下限并记原因；D-03/D-05 通过；D-02 缓、D-04 未加 |
| WX11-D | **G-04 文案**：异常/恢复/待确认用户可见字符串无 作业次/作业项/作业清单/服务端/原待确认请求/作业身份/请求编号/原文/幂等/写入/记录标识/正文/UUID 等内部词；业务短句；安全判定/幂等/guard/取消保留/确认才清除/不确认实发不扣库存/二次确认不变；扩展词表扫描；测试按语义保留 | 静态扫描（用户可见串，含 pending/恢复/work-context/四页 modal）；异常态断言/隔离或 mock 截图（不写验收 DB）；R4/R5 安全测试全过 | PASS：核心用户可见串扫描0命中；安全判定/幂等/guard/二次确认/R4/R5断言保持；171/171 |
| WX11-E | **G-06/G-07/G-08/单行**：重量显示一位小数“千克”；按件重“件”、按包吨“包”；详情筛选后显示可见行数/已用条件；扫码标题“扫码记录”；搜索提示含可搜索编码；单行自动展开原行并显示原行身份/完整商品；成功/弹层文案不重复实现语/安全说明 | 单测/页面断言；390/320 截图（单位/筛选/单行）；原行自动展开及返回保持；搜索/文案检查 | PASS：G-06/G-07/G-08/单行自动展开 独立检查38/38与设计 t6 pass |
| WX11-F | **数据/证据**：1/3/15 行真实 390/320 详情（1/3 在隔离合成库/夹具，不改当前验收 DB）；三合同、同车两家、跨批同重、单包减少、总数修改、他人确认、换趟、409、超时、返回原行；分页/搜索/筛选组合下 counts/同车候选完整服务端口径复核 | 隔离临时库/夹具和截图、真实 4336 只读核对；不使用 375 替代 320；当前验收 DB 不 reset/不改已有数据 | PASS：1/3/15隔离夹具；三合同/同车/跨批/逐件减少/总数/他人/换趟/409/超时/返回均通过；验收DB订单/作业项/库存未改（02空session/空趟副作用已记录未回滚） |
| WX11-G | **测试/独立审查**：`check:preflight`、`build`、定向 API/小程序测试、受影响 E2E（不跑完整 test/E2E/L3）；非实现者按完整原型重新做 UI/UX 审查；R4/R5 回归保持；用户实际体验核心页 | 日志/数字、独立审查报告、R6 并排图/量测、用户操作反馈 | 开发自测+独立功能 PASS；非实现者完整原型设计审查 t6 pass；E2E受影响无（apps/miniapp按impact-map无Playwright E2E）；可选outbound-work-list受root环境冲突3次未跑通不计；用户验收待做 |
| WX11-H | **边界**：无阶段2/L3/合并/推送/上传/发布/预览重建/业务库迁移；验收服务 4336/DB 运行、未 reset；065 保留；不改四组/候选；任何只读 API 缺口先列合同影响 | 范围 diff、环境状态、迁移编号、工作区状态 | 约束保持；阶段2未开始；未最终L3/合并/推送/上传/发布/预览重建/业务库迁移；065/四组未改；4336运行 |


### 13.1 R6 第一阶段完成与交接（2026-12-20，待用户实际操作验收）

- **代码提交**：`3f61f3ff feat(p13-wx): complete R6 full-prototype-aligned core miniapp rectification`（接 docs 合同 `9446aea2`；39 files，全部 `apps/miniapp/**`；+2879/−320；未改 API/契约/Web/PDA/迁移/四组；`apps/miniapp/project.config.json` 既有本地修改未纳入）。本交接文档随后 docs commit；不合并/推送/上传/发布/应用业务库迁移。
- **范围**：仅六核心视图：outbound、detail、scan、manual、bucket、line-record；实现 G-01/G-02/G-03（同桶只读聚合/每次减1件 replace/1件整项/他人确认/归属不明停止/确认含收货方·单号·行次/方法/条码或桶/数量）、G-04 扩展文案清理（含 errors/request/barcode-entry 用户可见映射，不改判定/错误码）、G-06 千克一位小数/单位按计重、G-07 可见行数与已用条件、G-08 标题/搜索提示/单行自动展开/弹层语、D-01 320 首屏密度、D-03 选件重同车切换、D-05 扫码/手输货主仓库；D-02 暂缓、D-04 未加。未恢复独立回传/计划变更/本趟未装/模拟等旧流程。
- **开发自测（ops/core）**：`check:preflight` exit 0；`npm run build` exit 0（最终实现；t5 只改 miniapp 样式/WXML）；miniapp **171/171 pass**（新增 r6-detail 3、r6-ops-copy 4、r5-ops-pages 追加 8 等；t5 修复后 171/171）；范围内用户可见禁用词扫描 **0** 命中（独立扫描仅阶段 2 present.js 9 条 advisory、六核心0引用）；390/320 截图/量测见 `.local/evidence/p13-wx/r6-impl/`。
- **非实现者独立设计审查（t4→t5→t6）**：t4 初审 needs_revision（F-01 320 手输/扫码首屏底栏裁切；F-02 320 本行记录首聚合卡按钮/展开成员被裁）→ ops t5 仅调 320 短屏间距/line-record 合并行 → **t6 复验 verdict=pass，F-01/F-02 CLOSED**；390 不回归；六视图 390 aligned，320 满足（D-01 验收03 3条完整，隔离同车+件重链接时2条达下限并记原因；A-10 原生 modal 长文可滚动；操作人登录名 A 级信息）。报告 `.local/evidence/p13-wx/r6-design-review/review-report.md`、`compare-390.png`/`compare-320.png`（最终 post-t5 版以设计目录为准）、`impl/`。通过仅指设计 findings 关闭，不等于用户实际验收。
- **非实现者独立功能验证（verifier-r6 t3）**：**PASS**，无未关闭 must-fix 功能 finding。preflight/build exit0；miniapp 171/171；API r5-list 9/9、r4 5/5、bucket-rules 2/2；独立真后端 1/1（2→1→0、1件整项、他人原操作人/时间、仅目标桶/行/趟、409零变更、同键重放/异正文409、原趟guard、3→8→+1=9、库存/流水/发货/订单/趟零变化）；R5 写链回归1/1；presenter 4/4；文案硬范围18文件/1485串0命中；详情1/3/15+G-07/G-08 38/38；全页UI 52/52（24图）；G-01/G-02/G-03 真页面写链 320/390 各5/5（隔离4346、真实 handler+saveWorkList、mock modal；取消零变更/他人撤回/2件→1件replace/1→0/1件整项/version4→8/decoy不变/库存零变化）；F-01/F-02 post-t5 8/8；×4混合操作人聚合卡 44px toggle/按钮完整（第二卡滚动后）；报告 `.local/evidence/p13-wx/r6-verify-report.md` + `r6-verify/final/`。隔离 4346/`maozhi_r6verify` 已清理、隔离窗口关闭；4336 PID 5352 health 200 未动。
- **1/3/15 行与数据边界**：1行、3行、15行证据使用 verifier 隔离夹具/临时库（独立 4346，不改验收 DB 订单）；未向 4336 验收库添加订单或注入异常。验收 DB 当前订单 6/行 27/已有作业 items 6 均未改；库存/流水 CHECKSUM 未变；列表 counts 仍 6/4/1/1。
- **E2E**：`tests/e2e/impact-map.json:6` 对 `apps/miniapp/` 明示“小程序无 Playwright E2E，由小程序侧构建/真机验证”；R6 改动全在 `apps/miniapp/**`，**受影响 E2E 为无**。可选回归 `outbound-work-list.spec.ts` 在本轮尝试三次（r1 ENOENT e2e-database 指针；r2/r3 `Timed out waiting 60000ms from config.webServer`）均因 root 工作区并发统一 L3/完整 E2E 占用环境，未跑到断言/无产品断言失败，**不计通过、不据此判 R6 fail**；R5 历史同 spec 5/5 保留。未运行完整 `npm run test`/完整 E2E/L3。
- **验收库副作用（透明记录，未回滚）**：design-reviewer 走查时直接导航 `bucket/index?...02-L01` 触发既有 `ensureSession`，为原无会话的订单 02 新建空 session `b708104e-b5a3-486f-a9e3-12333cea53bf`（0 items）、空趟（trip_no 新）与 1 条 session.created；`outbound_sessions` 4→5、`outbound_trips` 6→7、`outbound_work_events` 11→12，另有测试登录使 sessions/operation_log 增加；**订单/原行/已有作业项/库存/流水/SHA 校验均未变，counts 仍 6/4/1/1，02 仍待开始（空会话0项不改变状态）**；未删除/回滚/重置。后续用户验收须知；如需清理空会话请等用户明确指示，不擅自改库。
- **当前可操作环境**：`.local/p13-wx-acceptance/project` 已同步最终 R6 代码（设计复验时 91 文件与 worktree 一致；ops 最终 sync 后保持 AppID/urlCheck/libVersion/auto.device/API base）；API 4336 运行；DevTools 当前 390 + 发货列表（counts 6/4/1/1、无弹层、已登录，设计师/ops 还原）；`P13-WX 320x568` 仍可选。账号/说明见验收 README（验收环境未 reset、未停服）。
- **待用户实际验收/边界**：以上自测/独立功能/设计通过仅覆盖开发与审查；**用户实际查看/操作六核心视图的现场验收尚未进行**，用户实际验收前不得开始阶段2/最终 L3/合并/推送/上传/发布/预览重建/业务库迁移；真机/D6/B9 另列。

## 14. WX-12 R6.1 独立复核整改验收矩阵（2026-12-20 用户确认，进行中）

> 依据 `.local/evidence/p13-wx-advice/r6-review/review.md`（F-R6-01 高、F-R6-02 高）与用户授权；保留 R6 已通过界面证据，只补受影响状态；结果完成后回填，当前待验证。

| ID | 验收判据 | 证据要求 | 状态 |
|---|---|---|---|
| WX12-A | **范围/保留**：仅六核心最小修复；R6 已通过布局/逐件减少/聚合/历史保留；不改 API/契约/Web/PDA/迁移/四组/065；4336/DB 已有数据不改、不 reset、02 空会话/审计保留；验证用隔离写链 | 起点/新 SHA、diff、合同/决策、服务/DB 只读核对 | PASS：d265d21a 仅 12 files 全 apps/miniapp；R6 界面/历史证据保留；API/Web/PDA/迁移/四组/065 零改；4336/验收 DB 未改，02 空会话/审计保留 |
| WX12-B | **F-R6-01 关闭**：scan/manual/bucket 三来源统一携带并把来源 sessionId/tripId/tripNo/tripVehicleNo 交给 line-record；来源会话/原趟/原车号核对；同趟可写；同车换趟、换车、无活动趟、原会话关闭、来源核对失败均保留旧上下文、提示核对、无写新趟；显式二次确认（取消全保留；确认清旧输入绑定当前）、无来源详情入口原行为；onShow/reload 不静默改绑 | 三入口单元/页面测试（各场景 + 取消/确认），断言无 POST 到新趟；必要时隔离模拟器受影响状态截图/原生确认；独立复核重跑原 probe 场景 | PASS / F-R6-01 CLOSED：三入口来源身份统一核对；verifier 28/28，reviewer 45/45；原 probe-navigation 三入口正确阻断；取消/确认、全场景无新趟写；无来源 detail 原行为 |
| WX12-C | **F-R6-02 关闭**：saveWorkList 未知结果核对/重试均原账号/key/body(version,operations)/guard replay-first；原请求成功响应丢失→权威成功清原 pending；未执行后他人部分/全部撤回、他人替换目标→409 版本→原保存未执行/不误报已保存；明确版本拒绝；原趟变化→既有 evidence+统一二次确认；同键异正文→conflict 保留；持续超时/500→unconfirmed 保留；不清缓存/删 pending/换 key/改正文/自动重算；历史/原操作人时间/库存流水/单条 revoke/replace 语义保持 | 定向单测/集成（verify+retry 两个入口、各场景、请求 key/body 相同、pending 状态正确、消息区分、库存流水零变化）；独立复核重跑原 probe 场景/隔离真实后端或权威设备；原 171 项+新增全部原始数字 | PASS / F-R6-02 CLOSED：隔离真实后端 A–J 全场景通过；verify/retry 原 key/body/version/guard replay-first；成功/版本拒绝/原趟/同键异正文/持续超时分别正确；pending/历史/库存流水/单条语义保持 |
| WX12-D | **测试/交付**：check:preflight、build、定向 API/小程序测试、必要隔离真实后端、受影响 E2E 按真实映射（apps/miniapp 无 Playwright E2E；避开四组重负载；不把历史/环境失败计通过）；独立复核结论；新 SHA + 逐项关闭证据 + 原始数字；保留 4336 可直接操作验收环境；阶段2/最终L3/合并/推送/上传/发布/预览重建/业务库迁移未启动；D6/B9 分别列 | 日志/数字、独立报告、新 commit、环境状态 | PASS：新 SHA d265d21a；preflight/build 0；miniapp 203/203；API 16/16；独立功能 PASS、代码复核 PASS；受影响 E2E 无（apps/miniapp impact-map）；验收副本已同步582文件一致；待用户实际操作验收 |


### 14.1 R6.1 独立复核最小修复完成与交接（2026-12-20，待用户实际操作验收）

- **新代码 SHA**：`d265d21a fix(p13-wx): preserve source trip on row record and replay-first save recovery`（父 `89938c38` docs 合同；12 files，全部 `apps/miniapp/**`：scan/manual/bucket/line-record JS+WXML、work-context/work-client/work-recovery/pending-messages、r5-ops-pages.test、新增 r6-fix-navigation.test/r6-fix-save-recovery.test）；未改 API/契约/Web/PDA/迁移/四组/065；`apps/miniapp/project.config.json` 既有本地改动未纳入。
- **F-R6-01 已关闭**：三入口统一携带来源 `sessionId/tripId/tripNo/tripVehicleNo`；本行记录先按来源 session 读原清单并核对来源会话/原趟/原车号，保留来源展示与旧冻结身份；同车换趟、换车、无活动趟、来源会话关闭/不可读、身份不符时提示变化并拒绝写新趟；显式重新确认需二次确认，取消全保留、确认后经原 pending 安全检查绑定当前最新趟并清旧输入；无来源 detail/review 保持原行为；onShow/reload 不静默改绑。独立功能 verifier 三入口 **28/28** 场景；独立复核 **45/45**（scan/manual/bucket 各15）；新增页面/纯函数测试11；原 probe-navigation 三入口均 bound s1/t1、warning true、guard 非空、零新趟 POST。
- **F-R6-02 已关闭**：saveWorkList 超时后的核对/重试均以原账号/原 key/原 body（version+operations）/原 guard 调既有 replay-first save，不再先 GET 快照误判。独立真实后端 A–J 全场景 PASS（隔离 `maozhi_test_f6e832e95b1d6dad35f2ab95` + 真实 createApp 随机端口，结束销毁）：原成功响应丢失→applied/saved、清 pending；未执行后他人部分/全部撤回、他人替换目标/版本拒绝→`rejected/VERSION_CONFLICT`“原保存未执行”，不误报已保存；原趟变化→needs_confirmation+tripGuardEvidence，统一确认取消保留/确认解除；同键异正文→conflict 保留 pending/key/body；持续超时/500→unconfirmed 保留且无证据；单条 revoke resolved/replace applied/add received 既有语义保持；历史/原操作人/时间/库存桶/流水/发货/订单零变化。独立复核 recovery **21/21**；新增测试21；原 probe-recovery partial/all 旧缺陷断言不再成立。
- **原始数字与回归**：`check:preflight` **exit 0**；`npm run build` **exit 0**；miniapp **203/203 pass、0 fail、0 skipped**（23 文件；原171+新增32）；定向 API **16/16 pass**（r5-list 9 + r4 5 + bucket-rules 2）；文案 hardHits=0 / softCore=0（advisory 仅阶段2 present.js 9）；R6 compare-manifest **51/51** 唯一文件哈希一致、R6 compare PNG/报告未重写；无 WXSS 重做，仅 line-record 头新增既有样式 chip 的趟号。
- **独立复核**：fix-verifier **独立功能验证 PASS**（`.local/evidence/p13-wx/r6.1-verify-report.md`，证据 `r6.1-verify/`）；fix-reviewer **独立代码/合同/回归复核 PASS**（`.local/evidence/p13-wx/r6.1-review-report.md`，证据 `r6.1-review/`），**F-R6-01 CLOSED、F-R6-02 CLOSED，must-fix 0**；残余 L-01…L-05 为 low/信息级不阻断：L-01 未新增最终字节的 320/390 模拟器截图/DOM 量测（受影响逻辑由页面行为/原生弹窗文本/隔离真实后端覆盖；R6 视觉证据保留），L-02 首次直接 save 同步409仍走既有R5提示（合同仅重放路径新增VERSION_CONFLICT文案），L-03 classifySaveOperations保留为兼容纯函数不在生产save恢复调用，L-04 三入口无来源身份fail-closed更严（已写入报告），L-05 交付回填/副本同步已在本节关闭。
- **边界与数据**：`apps/api/`、契约、Web/PDA、迁移（126文件/最新065）、四组、共享 tests/scripts 零改；4336 PID 5352 health 200 全程未动；验收库 pre/post 完全一致（6单/27行/5作业次/6项/12事件/20桶/0流水/2发货/7趟/12幂等/54日志/34尝试），**02 空会话 `b708104e…` open v0 + 空趟/审计保留未回滚**；隔离真实库/端口已清。验收副本 `.local/p13-wx-acceptance/project` 已按 `sync-acceptance.ps1` 同步最终代码：582 个非本地配置源文件 SHA-256 一致（diff=0），保留 AppID/urlCheck/libVersion/auto.device/API base 4336；模拟器已 refresh。
- **E2E/边界**：`tests/e2e/impact-map.json` 对 `apps/miniapp/` 无 Playwright E2E → R6.1 受影响 E2E 为无；本轮未跑完整 test/E2E/L3、可选 outbound-work-list/openapi/阶段2；未合并、推送、上传、发布、预览重建、业务库迁移。D6 真实微信/真机与 B9 文件接口分别保留。**当前等待用户实际操作验收核心六视图；阶段2 仍待用户实际验收后确认。**

### 14.2 用户复核认可与六核心实际操作验收状态（2026-12-20 14:36，进行中，不登记通过）

- 用户已对 R6.1 再次复核：**认可 F-R6-01、F-R6-02 的修复，两项关闭**。该认可属于**代码与回归复核**，**不等于用户实际操作验收完成**；当前六核心视图实际操作验收**进行中，尚未登记核心体验通过/阶段1通过**，不启动阶段2。
- 用户本轮要求：暂不再组织全面整改或重做整套并排图；保持当前验收副本和 API 4336 可用，保护已有数据、AppID、自定义设备及操作记录；不 reset、不停服；按“发货列表→15 行详情→扫码/手输→选件重→本行记录”协助验收，重点辨单、原行身份、筛选返回、跨批同重、连续操作和逐件减少；实际发现的问题集中记录、定点处理；复杂超时/并发/切趟异常继续由开发组通过隔离环境验证。
- 当前验收环境状态（captain 只读/启动操作，未写验收库）：验收副本 `.local/p13-wx-acceptance/project` 已同步 R6.1 代码 d265d21a（582 非本地配置源文件一致）；4336 PID 5352 health 200；已打开 DevTools 验收项目并置于 **390×844**，当前停在 `pages/outbound/index` 发货列表（counts 6/4/1/1、已登录）；`P13-WX 320x568` 设备仍可选；验收库 02 空会话 `b708104e…`、空趟及审计保留，未 reset/停服。
- 证据整理更正（用户要求）：`.local/evidence/p13-wx/r6.1-verify/final/real-summary.txt` 的 `G_same_key_diff_body/verify`、`.../retry` 摘要由误写 `pending=cleared` 更正为 `keepPending=true | pendingSameKey=true | pending=retained`，与原始 `backend-r61-real.json` 的 `keepPending=true` / `pendingSameKey=true` 一致；原始 JSON 未改（SHA-256 `E1476A50CA98962660030B736D8D70E09FE63A8A35522A7EC012D035E8780BD9`），原始摘要备份 `real-summary.before-G-correction.txt`，更正记录 `real-summary.G-correction.md`；原 `r6.1-verify-report.md` G 分支本就正确（保留 pending），**未因此重跑测试**。
- 边界不变：未授权合并、推送、上传、发布、预览重建、业务库迁移、最终 L3；D6 真机/真实微信与 B9 文件接口继续分别保留。待用户明确确认核心体验后，再按既定流程进入阶段2。

## 15. WX-13 P13-WX 剩余范围（阶段 2 全部 8 路由）连续开发验收矩阵（2026-12-20 用户授权，进行中）

> 依据用户 2026-12-20 连续开发授权及 `P13_WX_SPEC` §13；此前逐阶段等待用户确认/实际操作验收后启动阶段2的推进条件由授权取代；R5/R6/R6.1 历史与用户实际体验状态保留，不代签通过。内部独立验证/设计审查闭环后提供正式交接并交独立全栈总审；外部总审不是用户实际体验通过。结果完成后回填。

| ID | 验收判据 | 证据要求 | 状态 |
|---|---|---|---|
| WX13-A | **授权/范围/保留**：连续开发授权/阶段2内部决策写入正式规格/决策/验收/治理；范围仅剩余 8 路由（stock/docs/mine/review/inbound-detail/history/catalog/login）；核心六视图不回归；旧回传/计划变更/本趟未装/模拟文件等不恢复；D6/B9 分列；实际体验状态不代签 | 规格/决策 docs、本批只读核对/本批理解、路径清单/diff、契约测试 | PASS：授权/范围/保留；连续开发授权与阶段2合同 7d09d82e；53 files全 apps/miniapp+只读API/契约；核心六视图/安全utils零改；旧流程未恢复；D6/B9分列；实际体验不代签 |
| WX13-B | **库存 + 条码资料**：搜索优先 + 实际库存/条码资料双 tab；商品/规格→包吨→货主仓库紧凑卡片；货主/仓库筛选/关键字/空态/清除；件重明细/按标签找货的批号等级件重查询、已知匹配/资料不足/账面核对；包吨聚合层与件重实桶层分列不硬加、服务端口径；D5 单码只读继续（不扩整本目录/型号全量）；无内部词/旧模拟；只读/无写链 | 390/320 实图/量测；定向功能/API/只读契约测试；与完整原型对照；空/错/加载/disabled；接口增量合同与回归 | PASS（功能+设计）：库存/条码资料双tab搜索优先/双层分列不硬加/件重标签找货/资料不足/账面核对；D5单码只读不扩整本；F-01后业务词0内部语；390/320实拍 |
| WX13-C | **单据 + 入库详情**：出库/入库只读 tab；日期分组（真实字段，未知不造）、搜索/筛选/非法日期校验、匹配行与直达原行；只读详情不触发 ensureSession/写链、行折叠/单内搜索/原行身份；入库详情紧凑头/日期折叠/行折叠与搜索；B9 文件阻塞不放假按钮/排期，不恢复模拟文件；只读、无写链、无迁移 | 390/320 实图/量测；定向功能/API/只读查询契约回归（旧调用兼容）；行命中完整数据口径；空/错/加载；B9 边界说明 | PASS（功能+设计）：单据出/入只读tab/真实日期分组/搜索筛选/非法日期/行命中/只读详情0 ensureSession/行折叠搜索；入库详情紧凑；B9文件无假按钮；接口隔离真实后端3/3 |
| WX13-D | **我的 + 历史**：身份紧凑→仓库库存概览（双层分列不硬加、服务端汇总）→我的作业（work-history 本人项按单/趟聚合，不混全体进行中）→最近查看（出库+入库本机引用最多8/首页2，不缓存正文）；账号危险/辅助操作后置；历史更名我的作业/作业记录，紧凑时间线/分组，不恢复旧回传/回执；空/错/加载 | 390/320 实图/量测；定向功能测试；最近查看类型/上限/清理/返回；库存口径服务端数据证明；历史无旧词/旧动作 | PASS（功能+设计）：mine紧凑身份→仓库概览（服务端双层分列不相加）→work-history本人作业→最近查看出/入8条首页2；历史更名我的作业/时间线；无旧回传；F-01业务词已关闭 |
| WX13-E | **复核 + 登录**：复核只读共享清单+逐项撤回/换包及 R4/R5/R6/R6.1 安全语义全保留、紧凑摘要/筛选/按原行折叠、不恢复旧提交/回传/未装/计划变更；登录保留 P12-4 真实绑定/登录/退出流程与接口权限、清理内部文案/统一主题、开发兼容登录不扩大暴露；D6 真机/真实微信另列 | 390/320 实图/量测；复核回归（R4/R5/R6/R6.1 安全测试）；登录状态/权限/接口回归；文案扫描；旧流程0命中；D6边界 | PASS（功能+设计）：review只读共享清单+逐项撤回/换包安全语义保留、紧凑摘要/按原行/筛选/待核对优先、旧流程0；F-02 320 KPI拆行已修；login P12-4真实流程/权限保留、内部文案清、主题统一；D6另列 |
| WX13-F | **通用设计/文案/测试/交付**：主题 token/Vant/不引新库；清阶段2内部词/实现语（扩展词表，present.js advisory 纳入硬范围）；loading/empty/error/retry/disabled；双视口 390×844/320×568；核心六视图不回归；check:preflight/build/定向API+miniapp/隔离真实后端/受影响E2E按真实映射；非实现者独立功能验证+完整原型设计审查+整改闭环；最终 SHA/文件清单/原始数字/证据索引/已知问题/可操作环境正式交接；不改四组/065/4336用户数据/02空会话；不启动合并/推送/上传/发布/预览重建/业务库迁移/最终L3 | 全量证据/原始数字；独立报告；交接文档；环境/数据只读快照；范围 diff | PASS（内部）：preflight0/build0；miniapp 291/291；P13 API 27/27（首跑外部并发清理环境失败→恢复后全过）；隔离真实后端3/3；独立功能PASS；独立设计F-01/F-02 CLOSED最终pass；文案用户可见0；核心R6.1 28/28；E2E未跑边界；已正式交接，待独立全栈总审 |


### 15.1 S2 剩余 8 路由完成、内部收口与正式交接（2026-12-20，待独立全栈总审）

- **最终代码 SHA**：`ec41a2efc9d454a33648e632d42cdb03fa1e3ac9`（`fix(p13-wx): refine stage2 business wording and 320 review KPI layout`；父 `24c27d4e` 阶段2实现，父 `7d09d82e` 连续开发授权）；分支 `codex/P13-WX`，未合并/未推送。docs 收口 commit 为本节所在提交；最终 HEAD 以 `git log -1`/交接文档为准；工作区仅既有本地 `apps/miniapp/project.config.json`（未纳入）。
- **实现范围**：阶段2剩余全部 8 路由：stock、docs、mine、review、inbound-detail、history、catalog、login；兼容加性只读 API/契约（`/miniapp/docs/outbound`、`/miniapp/docs/inbound`、`/miniapp/stock/warehouses`；`/stock/buckets` 可选 `hasStock`/`label`）；新增纯函数 helpers `stock-view/catalog-panel/docs-view/mine-view/review-view`；核心六视图与核心共享安全 utils 零改；未改 Web/PDA/写链/确认链/库存扣减/审计/迁移（126/最新065/63前缀）/依赖/四组；旧回传/计划变更/未装/模拟文件/假按钮未恢复；D5 单码只读未扩整本目录；B9 文件阻塞不放假按钮/排期。
- **独立功能验证（s2-verifier）**：最终 SHA ec41a2ef **PASS**，无未关闭 must-fix 功能 finding（`.local/evidence/p13-wx/s2-verify-report.md`；24c27d4e 原始报告保留为附录）。原始数字：preflight **exit 0**；build **exit 0**；miniapp 定向全量 **291/291 pass**（27 文件）；P13 API 定向 **27/27**（首跑因外部并发清理临时库 ER_DB_DROP_EXISTS 5 项环境失败，恢复后整组重试全过，原始日志保留）；独立真实后端只读契约 **3/3**（隔离临时库自清、14表零写）；页面探针 review+login **45/45**、docs/inbound/recent/mine/history/stock+catalog **43/43**；原 R6.1 核心探针 **28/28**；文案扫描原始命中逐条分类均为数据层/映射键/共享兼容串，用户可见内部词/旧建模词 **0**；核心六页/安全 utils diff 0；4336 health200 PID30568 未变；验收库业务表/02空会话全一致，仅后台 `backup_failed` 通知 +1（非 S2/只读调用；透明登记未回滚）及设计师走查的 operation_attempts +5（均 not_applied 失败登录/误 id 只读）等；隔离库无本 run 残留。
- **独立设计审查（s2-designer）**：t7 初次 `needs_revision`（F-01 mine/stock 用户可见建模术语；F-02 320 复核 KPI 数值拆行）→ t8/t9/t10 修复提交 ec41a2ef → t11 复验 **F-01 CLOSED、F-02 CLOSED，最终 verdict=pass**（仅设计 findings 关闭；保留 t7 历史；`.local/evidence/p13-wx/s2-design-review/review-report.md`，390/320 完整原型对照、实拍/量测/并排/复扫/快照）。L-04 catalog、L-06 mine 副文截断已改善；保留 low L-01 320 单据筛选弹层日期输入折叠、L-02 320 单据卡双截断、L-03 小热区/清空最近查看 24px 等、L-05 DB seed 撤回事由为数据、L-01..L-06 非阻断。功能 O-01 review WXML兜底、O-02 present.js 共享旧数据层串（不渲染）、O-06 labels.js 复核原因既有串等为 low/info 已知。
- **环境/证据**：验收副本已 sync 最终代码（`sync-acceptance.ps1`；591 非本地配置源文件 diff=0；最近设计复验 93 S2 文件 same=93/diff=0/missing=0；AppID/urlCheck/libVersion/auto.device/API base 4336 保留）；4336 为加载 S2 新只读 API 做一次同库进程重载（旧 PID5352→新 listener PID30568/launcher PID 10576；health200；未 reset、未清库；DB 业务数据/02空会话保留）；DevTools 当前 390 + 发货列表已登录；P13-WX 320x568 可选。验收库计数：6单/27行/5作业次/6项/12事件/20桶/0流水/2发货/7趟/54审计；通知5（含后台 backup_failed）；operation_attempts 40（含设计师走查失败登录/误 id 只读，均 not_applied）。
- **D6/B9 分列**：D6 真实微信登录/code2Session/首次绑定/真机 iOS·Android 联调仍阻塞，未验证未宣称完成；仅保留 P12-4 真实流程/接口权限并用 mock 页面/权限回归验证，登录页清理内部文案/统一视觉。B9 文件接口仍阻塞；单据/入库详情不显示排期/假按钮/占位/本地 ExcelJS/PDF/模拟下载；交付清单单列 B9。D6/B9 不阻塞其他通用页面结论。
- **边界/下一步**：未授权/未执行合并、推送、上传体验版、正式发布、预览重建、业务库迁移、最终 L3；完整 `npm run test`/完整 E2E/L3 未跑（按合同）；`apps/miniapp` 无 Playwright E2E，`packages/contracts` 名义映射 all 但本轮未跑完整 E2E，不写成通过。用户实际体验状态保留（R6.1 核心体验未代签；阶段2实际体验未完成/未登记通过）；外部独立全栈总审待进行，可直接读取共享工作区代码/规格/完整原型/原始证据，并把意见落共享工作区文件（建议 `.local/evidence/p13-wx/s2-review/review.md`）；开发组直接读取修复/提交关闭证据。正式交接见 `.local/evidence/p13-wx/s2-handoff.md`。

## 16. WX-14 S2 全栈总审整改验收矩阵（S2-FS-01…06，2026-12-20，进行中）

> 依据 `.local/evidence/p13-wx/s2-review/review.md` 与 `P13_WX_SPEC` §13.7 / `P13WX-23`。总审 needs_revision；仅修复现有 S2 范围，不扩范围；修复后内部独立验证+设计复验并提交关闭证据到 `s2-review/closure.md`，再由用户指定全栈总审复核；不是 L3/合并授权。下表完成后回填。

| ID | 验收判据 | 证据要求 | 状态 |
|---|---|---|---|
| WX14-A | **S2-FS-01 P1**：库存列表/明细/标签统一同一 DB 快照；新只读快照查询返回两层行/汇总/标签匹配+`snapshotVersion`（或等价）；前端不再多页/跨端点拼接；超限/不完整明确拒绝并要求缩小范围/刷新，不显示混合/部分；旧 `/miniapp/stock`、`/stock/buckets` 兼容；隔离库并发写入夹具证明不产生混合/错误平衡，刷新可解释 | 合同/OpenAPI/定向 API/隔离并发写入测试（可在两次请求间/事务并发写）；页面探针/加载逻辑；`snapshotVersion` 断言；旧调用回归 | PASS/CLOSED：新 /miniapp/stock/snapshot 单 DB 快照、snapshotVersion 独立复算、并发写入夹具不混时点、超限整包拒绝、旧接口兼容 |
| WX14-B | **S2-FS-02 P2**：消除库存明细/标签找货全范围串行翻页（80/40页）；服务端有界一致快照/分类，明细按货主商品仓库窄查询；固定上限+明确拒绝/缩小提示；小/中/大请求数/耗时/返回行数；超限/部分/网络失败不显示零/完整/错误余额 | 规模性能脚本/原始数字；请求计数断言；部分/超限/失败测试；页面/设计复验 | PASS/CLOSED：小/中/大 9/9/9 SQL、8.52/12.31/19.42ms；1 请求/列表/明细/标签；超限/部分/失败拒绝不显示零/完整；窄查询 1 次 |
| WX14-C | **S2-FS-03 P2**：复核 `businessCopy` 为空/未知码/空消息时固定可操作业务提示；WXML/错误区不再绑定原始 error/actionError 兜底；覆盖完整/部分/仅被删词/未知码/空消息；重试/安全状态不变 | 纯函数+页面渲染测试；WXML 检查；旧 review 安全/功能回归；必要截图/量测 | PASS/CLOSED：errorDisplayText 14 类非空业务中文；WXML 去 4 处原始兜底；43/43 页面探针；重试/安全语义保持 |
| WX14-D | **S2-FS-04 P2**：docs 筛选 chip、mine 清空最近查看及 S2 所有实际可点小热区达到约44×44（不只 CSS min-height）；390/320 实际量测；布局/视觉不回归 | 390/320 量测（点击区 rect）、截图、热区清单；设计复验 | PASS/CLOSED：DevTools 实测 docs chip 173×44/mine清空78×44/review44×44/stock+catalog错误重试56×44/inbound60×44/history44×44等均约44；S2FS-D-01修复并实测 |
| WX14-E | **S2-FS-05 P2**：单据列表批量读模型，无逐单详情 N+1、无列表全行返回（或仅命中摘要）；列表摘要/facets/日期/状态/搜索/行命中/详情语义保持；完整详情继续详情接口；默认10与最大50条 SQL数/耗时/字节/长单据量实测；分页/筛选/旧调用回归 | API 契约/测试；性能脚本原始数字；docs 前端适配/页面探针；隔离后端 | PASS/CLOSED：出库10/50均15 SQL（14.14→23.52ms，5.5→26.3KB）；入库11 SQL（4.8→22.8KB）；无逐单详情/N+1/全行；行命中15 SQL；列表830B vs 长详情45,281B；语义回归过 |
| WX14-F | **S2-FS-06 P3**：320 单据筛选首开至少露出日期输入/继续滚动线索且错误可见；卡片货主/仓库不同时截断；390 不回归；390/320 重拍量测；L-01/L-02/L-03 关闭证据（L-05 数据说明） | 320/390 实拍、量测、设计复验；已知项记录 | PASS/CLOSED：320首开日期框y325.6–369.6完整可见；非法错误自动入视野；卡片底行换行货主/仓库完整；390不回归；S2FS-D-01拒绝态按钮不溢出/可点 |
| WX14-G | **边界/回归/交付**：只修复现有 S2，不扩范围/不改 Web/PDA/写链/确认链/库存扣减/审计/迁移065/四组/依赖/核心安全；preflight/build/定向API+miniapp/隔离真实后端/并发+性能；独立功能 PASS + 设计复验 pass；新代码 SHA、原始数字、逐项关闭证据 `s2-review/closure.md`、交接更新；4336/DB 不 reset/02空会话保留/后台通知等透明记录；D6/B9 分列；实际体验不代签；不合并/推送/上传/发布/预览重建/业务库迁移/最终L3 | 报告/日志/关闭证据/环境快照/新 SHA | PASS：最终代码 cca7d809；docs 收口为最新 commit；preflight0/build0；miniapp302/302；API30/30；隔离真实后端7/7；探针43/43+27/27+27/27；核心28/28；独立功能PASS；设计最终 pass；关闭证据 s2-review/closure.md；4336 PID34328/health200、DB业务/02空会话一致；D6/B9分列；未跑完整test/E2E/L3；不合并/推送/发布/迁移 |


### 16.1 S2-FS-01…06 整改关闭与复验结果（2026-12-20，待独立全栈总审复核）

- **最终代码 SHA**：`cca7d809`（`fix(p13-wx): expand S2 error-state touch targets to 44px`）；提交链 `cca7d809 ← 27dc1034（stock拒绝态按钮）← a6b4860a（S2FS主修复）← a5c17837（docs合同）← fca18ecd`。范围：`a5c17837..cca7d809` 32 files（仅授权 API 只读/契约/OpenAPI、miniapp 8 页/helpers/tests、docs API）；不改写链/确认链/库存扣减/审计/迁移065/四组/依赖/核心六视图安全；docs 收口为最新 commit；工作区仅既有 project.config.json。关闭证据：[`.local/evidence/p13-wx/s2-review/closure.md`](../../../s2-review/closure.md)（保留原 review.md 未改）。
- **S2-FS-01 P1（关闭）**：新 miniapp-only `GET /api/v1/miniapp/stock/snapshot` 在**单 DB readSnapshot** 内返回 aggregate/buckets 行+服务端 summary+labelMatch+`snapshotVersion`（规范 sha256）；超限 complete=false 且 items=[]（整包拒绝，不返回截断行）；前端列表/明细/标签统一单请求，不再多页/跨端点拼接。独立验证：snapshotVersion 独立复算一致；两次页面请求间库存变动及请求处理中已提交并发写均不混合时点；未提交写不可见；刷新/重试得下一完整时点；旧 `/miniapp/stock`、`/stock/buckets` 兼容。
- **S2-FS-02 P2（关闭）**：消除 80/40 页串行翻页；列表/标签各 1 次快照请求、触底 0 请求；明细窄查询 owner+product+当前 warehouse/keyword 1 次；小/中/大（1/31/179 行）SQL 9/9/9、中位 8.52/12.31/19.42ms、1.3/23.3/132.3KB；大+标签 11 SQL/20.95ms；超限 209 整包拒绝 0 行/551B；窄查询 9 SQL/7.33ms/1.2KB；超限/部分/不一致/网络失败显示 `—`/拒绝态，不显示 0/部分/完整，重试恢复。
- **S2-FS-03 P2（关闭）**：`review-view.errorDisplayText` 14 类输入均非空业务中文且无内部词；review WXML 移除全部 4 处原始 error/actionError 兜底；页面 load 未知码/含删词错误/toast/派生/重试 43/43；安全/取消/恢复逻辑未改。
- **S2-FS-04 P2（关闭）**：DevTools 实际 rect（390/320）：docs `.doc-chip` 173×44、`.doc-chip-clear` 64×44；mine 清空最近查看 78×44、行内重试/收起 44×44、real click 取消不删数据；review `.rv-banner-retry`/`.rv-field-clear` 44×44；stock/catalog `.inline-error-action` 56×44（旧36×44）；inbound-detail `.inline-error-action` 60×44、`.idoc-lines-clear` 64×44、`.idoc-weights-toggle` 96.5×44；history `.history-inline-link` 44×44；均约44且无新溢出。stock `.filter-trigger` 42×44 约44容差/前轮已有；核心 R6 outbound/detail 错误链未改（不在本批）。
- **S2-FS-05 P2（关闭）**：单据列表批量读模型，无逐单 getOrder/getInbound、无 N+1；列表项无 `lines[]`（仅摘要/facets/matchedLines）；完整行继续详情接口。性能：出库10/50 均 15 SQL（14.14→23.52ms，5,502→26,262B）；49 张命中也 15 SQL/42.45ms/49,503B；入库10/50 均 11 SQL（13.88→14.73ms，4,815→22,815B）；50 行长单列表 830B vs 详情 45,281B；分页/搜索/行命中/日期/状态/owner/warehouse/facets/旧接口/详情语义回归通过。
- **S2-FS-06 P3（关闭）**：320 筛选首开日期框 y325.6–369.6 完整落在 body 107.4–375；非法日期错误 y290.6–308 自动滚入视野且 applyFilter 被阻断；卡片底行 43.8 高、货主108/仓库36 完整无截断、单号次行右对齐；390 单行不变。
- **设计复验**：fs-designer t6 初次 needs_revision 仅 S2FS-D-01（stock 拒绝态 Vant 按钮内层溢出/重叠）→ fs-stock 27dc1034 改原生 view/堆叠 → t8 复验 S2FS-D-01 CLOSED（390 334×44、320 264×44 纵向，像素右缘360.2/290.2在卡内，16 次真实点按命中）→ t9–t11 错误态44px 补丁 cca7d809 → t12 最终定向抽查 pass（390/320 各18张+rect+14次真实点按；错误态44px；stock抽查ready/9组/258包/71件不变；t6历史保留）。报告 `s2fs-design-review/review-report.md`。
- **独立功能验证（fs-verifier）**：最终冻结 cca7d809 **PASS**，无未关闭 must-fix；`s2fs-verify-report.md`：preflight0/build0；miniapp **302/302**；P13 API **30/30**（6文件，427s）；隔离真实后端 **7/7**（快照并发/超限/规模+单据批量）；页面/纯函数探针 **43/43 + 27/27 + 27/27**；核心 R6.1 **28/28**；文案原始命中45均数据层/映射键（用户可见内部词0）；范围32文件/protected 0/core 0/deps 0/迁移126-065零改。
- **环境与边界**：验收副本已 sync cca7d809：592 非本地配置源文件 diff=0；AppID/auto.device/API base 4336 保留；4336 为加载新只读 API 同库重载一次：listener **34328**/launcher 6412，health 200，未 reset/清库；DevTools 390/320 复验后已还原 390 发货列表已登录。验收库 pre/post 仅 `notification_scan_state` 哈希变；114 表业务/02 空会话/审计/通知/operation_attempts 40→40 保持；后台 backup_failed 通知等透明记录。D6 真机/真实微信与 B9 文件阻塞单列；E2E/完整 test/最终 L3 未跑（边界不写通过）；用户实际体验状态不代签；不授权/未执行合并、推送、上传、发布、预览重建、业务库迁移、最终 L3；待用户指定全栈总审复核关闭证据。

## 17. WX-15 S2FS 外部全栈总审复审 R1 整改矩阵（S2-FS-R1…R3，2026-12-20，进行中）

> 来源：`s2-review/recheck-cca7d809/total-review-r1.md`（needs_revision）与 `r1-response.md`；合同 `P13_WX_SPEC` §13.8 / `P13WX-25`。仅修复现有 S2，不扩范围；原 review/closure 历史保留；本轮关闭前不把 S2 总审记为通过。下表完成后回填。

| ID | 验收判据 | 证据要求 | 状态 |
|---|---|---|---|
| WX15-A | **S2-FS-R1 P1**：仓库 picker 保留 code，选择具体仓传 `warehouseCode` 精确过滤；列表/页首 summary/明细/标签/返回刷新全程精确；同名不同 code 可辨；自由文本 `warehouse` substring 语义保留；无匹配空态不退回全仓 | 合成/隔离：一号库/十一号库（名称子串）、同名不同 code；断言返回行 warehouseCode/两层/summary/明细/标签/刷新范围一致；旧自由文本兼容；页面/API/真实隔离证据 | PASS/CLOSED：仓库候选保留code；picker发warehouseCode精确、自由文本warehouse substring保留；合成子串/同名异码两仓所有返回仅选code；列表/两层summary/明细/标签/返回刷新一致；空态不退回全仓；R1探针66/66+真实隔离2/2+设计390/320 |
| WX15-B | **S2-FS-R2 P1**：列表与明细同一标签匹配谓词（明细窄快照带原 label/pieceWeight，由服务端同快照 labelMatch 主导；本地回退严格等价、不删 mm/dtex、空规范化不全匹配）；MM-01 列表=明细=2 件、MM=2 非12；覆盖单位/全角/大小写/多词/缺字段/跨仓/列表→明细/刷新；三分类闭合；只读 | 合成页面探针同快照对照、列表→点击→明细；API labelMatch 字段/版本；缺字段/跨仓/刷新；回归旧 stock 27/27 或新增；真实隔离必要时 | PASS/CLOSED：明细窄查询带原label/pieceWeight并用服务端同快照labelMatch；本地回退严格等价/不删mm dtex/空归一不全匹配；MM-01列表=明细2件/0.6400吨不含JC-01；MM均2非12；单位/全角/大小写/多词/缺字段/跨仓/列表→明细/闭合/版本验证R2 391/391+真实隔离2/2 |
| WX15-C | **S2-FS-R3 P2**：复核展示只允许安全纯业务中文；任何 ASCII 机器码/API code/DB/SQL 标识/HTML/栈/换行等一律固定业务 fallback；load/action/context/replace/toast 与 `recoveryResult.message` 旁路均安全；原始错误保留诊断；安全/重试语义不变；覆盖纯码、中文夹码 ERR_S2FS_UNKNOWN/WORK_LIST_CONFLICT、常见 API code、DB/SQL、HTML/栈、仅删词、正常中文、空消息 | 纯函数+真实页面 onLoad/applyPatch/toast/WXML；`recoveryResult.message` 审计；旧 43/43+ 扩展；截图/可见态；设计复验 | PASS/CLOSED：只允许安全纯业务中文，含ASCII机器码/混合码/API/DB/SQL/HTML/栈/换行等固定fallback；recoveryResult.message旁路安全；error原值留诊断；纯函数36类+R3 118/118+旧43/43+页面onLoad/applyPatch/Toast/WXML/设计390/320 |
| WX15-D | **边界/回归/交付**：仅必要 miniapp/tests/docs；保留批量单据读模型、库存一致快照并发/性能、320/390 布局触控、R6.1 与历史证据；不扩功能/迁移/写链/Web/PDA/四组/依赖/核心安全；preflight/build/定向 miniapp/相关 API/隔离真实验证按改动；设计 390/320 复验；新 SHA、逐项原始数字、关闭证据 `s2-review/closure-r1.md`；4336/验收库不 reset/清库/停服、AppID/320 设备保留；D6/B9/实际体验未代签；不跑完整 E2E/L3；不合并/推送/发布/迁移/最终 L3 | 报告/日志/证据/新 SHA/副本哈希/环境快照 | PASS：最终代码 e6d36cc1（父0259f482）；7 files仅apps/miniapp；preflight0/build0；miniapp314/314；API30/30；隔离真实后端新增2/2+旧7/7；旧探针43+27+27；核心28/28；范围protected/core/deps/migrations零改；设计pass（162张/982rect/0越界）；关闭证据 s2-review/closure-r1.md；4336 PID34328/health200、副本592diff0、业务/02空会话一致；D6/B9分列；未跑完整test/E2E/L3；不合并/推送/发布/迁移 |


### 17.1 S2-FS-R1…R3 复审整改关闭结果（2026-12-20，待外部全栈总审 R1 复核）

- **最终代码 SHA**：`e6d36cc15b444d24a02cb889f5cd82d5ef7312cd`（`fix(p13-wx): close R1 review warehouse, label, and error-display findings`；父 `0259f482` docs 合同）；docs 收口为最新 commit；关闭证据 [`s2-review/closure-r1.md`](../../../s2-review/closure-r1.md)（保留原 review.md、closure.md、recheck 历史）。
- **范围**：相对 0259f482 仅 **7 files 全 apps/miniapp**（stock index/stock-view/stock-snapshot/s2-stock；review index/review-view/s2-review-login）；WXML/WXSS 零改；无 API/契约/后端/迁移/Web/PDA/写链/确认链/库存扣减/审计/四组/依赖/核心六视图/共享安全 utils 改动；迁移 126/最新065；工作区仅既有 project.config.json。
- **S2-FS-R1 CLOSED**：仓库候选保留 code；picker 选具体仓发 `warehouseCode` 精确过滤、清空模糊 `warehouse`，`warehouseChanged` 自由文本 substring 旧语义保留；同名不同 code picker/选中/applied 显示 `名称（code）`；列表/页首两层 summary/明细/标签/返回刷新同一精确范围；无匹配空态不退回全仓。验证：独立 R1 探针 **66/66**、真实隔离 MySQL 新增 **2/2**、设计 390/320 合成 A/B + 真实库（W01/W02 只出 3包/5件、4包/7件；W11/W12 只出 2包/3件、5包/9件；W02+MM 已知0/其他7/资料不足4包；自由文本`一号库`仍两仓7包/12件；真实选二号库43包/13.76t+46件/14.9179t）。low 观察 R1-O1：同名仓卡底/明细头 scope 仅名称无 code（请求/数量精确，picker/applied可辨），不阻断。
- **S2-FS-R2 CLOSED**：明细窄查询携带原 label/pieceWeight + owner/product/精确warehouseCode/keyword；列表与明细统一服务端同快照 `labelMatch` 主导（`useServerLabelMatch` 取消多词特例）；`buildDetail` 以 knownKeySet 覆盖、other/unknown 同口径闭合；本地回退严格等价（不删 mm/dtex、不拆词、空归一不全匹配）；明细 labelProblem 拒绝。验证：R2 探针 **391/391**、真实隔离 MySQL 版本/行键一致；`MM-01` 列表=明细 **2件/0.6400吨**（不含 JC-01 3件；其他10件/资料不足7包；总12件/3.84吨闭合）；`MM` 列表/明细均 **2件/0.6400吨** 非12；大小写/全角/单位后缀(320kg)/缺字段/跨仓 6/15 均闭合；列表→命中→明细→返回一致；空规范化不全匹配；只读零写。
- **S2-FS-R3 CLOSED**：`readableBusinessText` 严格白名单（汉字/数字/中文标点/全角括号/空格，拒绝任意 ASCII 字母/ASCII 标点/反斜线/换行/制表/尖括号）；`errorDisplayText` 先门禁，含 ASCII 机器码不做 businessCopy 后放行、整句固定 fallback（新增 ERROR_FALLBACK.recovery）；`applyPatch` 统一安全化 `recoveryResult.message`（含 describeRecoveryResult/humanizeCopy/errorText 动态旁路），title/tone 保留；原始 error/actionError 数据层保留诊断/安全判定；换包 guard `Web`→`网页端`；WXML/WXSS 零改。验证：纯函数 36 类危险输入全兜底/正常中文保留；R3 探针 **118/118**；旧复核 **43/43**；真实页面 onLoad/applyPatch/Toast/WXML/recoveryResult 冲突注入；设计 390/320 可见：中文夹 `ERR_S2FS_UNKNOWN`/纯码/DB/SQL/HTML/栈→错误条/Toast 仅“加载失败，请稍后重试”；动作夹码/仅`幂等`→“操作未完成，请核对当前现场后再试”；原趟→固定 context；换包→固定 replace；recoveryResult.message 安全业务句、标题固定；原始错误保留数据层。
- **验证原始数字（e6d36cc1）**：R1 **66/66**、R2 **391/391**、R3 **118/118**；旧探针 43/43+27/27+27/27；隔离真实后端新增 2/2 + 旧 7/7；miniapp 全量 **314/314**；定向 API **30/30**；核心 R6.1 **28/28**；preflight **exit0**；build **exit0**；7 files 全 apps/miniapp、protected/core/deps/migrations 零改；设计复验 **pass**（162张390/320实拍、982 rect/0越界、copy-scan 1181串 HARD9同前轮/SOFT37/CORE32/OTHER0、可见内部词0、裸色0）；O-2 空态320需滚动/O-3 既有42×44约44容差/O-1 多词单位后缀按服务端整串 LIKE 列表=明细闭合。
- **环境**：验收副本已 sync e6d36cc1（7改动文件 SHA 一致，整体 592非本地配置源文件diff=0；AppID/auto.device/API base 4336保留）；4336监听 **PID34328** / launcher6412 health **200**（本轮未重载/未reset/未清库/未停服）。**会话自然过期与重登透明记录**：验收库既有 miniapp 会话 20:18:35 自然过期→401自动清 storage；经 captain 批准在 DevTools 用 `.local/demo-access.txt` owner 尝试失败1次（INVALID_CREDENTIALS，无会话）后，用验收账号 `p13wx_keeper` 开发入口成功登录1次；只读差异仅 `sessions 42→1`（登录清理41条过期会话+新增1）、`operation_log 54→55`（仅auth.login）、`operation_attempts 40→45`（4条过期瞬间自动失败+1条误试，均not_applied）、`notification_scan_state`；notifications 6→6；业务表/02空会话/工作 sessions(5)/items/events/buckets/trips 逐行SHA一致；未退出/解绑/写业务；DevTools 已恢复 390 发货列表已登录。
- **边界**：D6 真机/真实微信、B9 文件仍阻塞分列；完整 `npm run test`/完整 E2E/最终 L3 未跑（不写通过）；用户实际体验不代签；待外部独立全栈总审复核本关闭证据；不授权/未执行合并、推送、上传、发布、预览重建、业务库迁移、最终 L3；主工作区未由本团队修改。

## 18. WX-16 P13-WX S2P 后续质量收尾与环境一致性批（2026-12-20，进行中）

> 用户授权“后续由你组建团队负责实现”；按 §13.10/P13WX-28：只做已批准 S2 范围的 low 收尾与环境参数核验，不扩功能（D5 未确认；B9/D6/生产门禁单列）。验收环境不 reset/清库/停服；仅 apps/miniapp stock/helpers/tests/config（如需）+docs。

| ID | 验收判据 | 证据要求 | 状态 |
|---|---|---|---|
| WX16-A | **S2P-1 R1-O1**：同名不同 code 仓库在商品卡底 scope/明细头 scope/件重仓库块标题显示 `名称（code）`；非同名仓保持原名；查询/数据/两层层与 R1 精确过滤不回归；390/320 可见 | 合成同名异码/真实库对照；stock 列表/明细/标签/聚合/件重块；390/320 实拍/量测；测试 | PASS/CLOSED：同名异码 W11/W12 卡底/明细头/聚合行/件重块/标签分仓/unknown scopeLine 显示名称（code）；非同名保持原名；R1 精确/两层/标签/数据保持；S2P-1 64/64+设计390/320实拍 |
| WX16-B | **S2P-2 O-2**：320 有效空态首开可见清除筛选/缩小范围入口；保留空态真实文案/清除逻辑/无结果不回落全仓；390 不回归 | 320/390 空态实拍/rect/点按恢复；测试 | PASS/CLOSED（含整改）：首轮3a948aff 320可见窗高446，empty-reset bottom465.1超19.1px被截→t4整改 b30a4312 压缩（wrap117.6/empty-reset 379.1–423.1 68×44，余量22.9）；真实点按恢复全仓；390不变；F-01关闭 |
| WX16-C | **S2P-3 O-3**：stock `.filter-trigger` 与 applied-line `.btn-link` 实测 ≥44×44（原42宽）；视觉不突变；其他触控不降；390/320 | DevTools rect 390/320；截图/量测；设计复验 | PASS/CLOSED：390/320实际rect `.filter-trigger`默认44×44（原42）/激活52.6×44；applied-line `.btn-link`44×44（原42）；其余控件不降；设计复验pass |
| WX16-D | **S2P-4 环境一致性**：config develop/trial/release 选择、缺失明确错误、非 develop 禁回环/必须 HTTPS/不回落 localhost；请求/鉴权/开发门禁；AppID/项目配置/API base 本地差异；API 契约/迁移基线/候选 SHA 一致性；环境准备清单（参数/门禁/不存密钥）；真实 wx.login/域名/真机/HTTPS 仍 D6/生产未完成 | 只读审计/配置测试日志/参数清单；候选 SHA/契约/迁移/副本；不宣称 D6/生产完成 | PASS/CLOSED（无config缺陷需修）：S2P-4 config/env只读探针102/102；develop=4311、trial/release缺失明确错误、非develop回环/非HTTPS拒绝0请求不回落；开发门禁仅develop+显式；release HTTPS配置即生效；AppID/本地配置/副本差异如实；环境准备清单10项；真实wx.login/域名/真机/HTTPS仍D6/生产未完成；low S2P-4-O1回环正则范围不阻断 |
| WX16-E | **范围/回归/交付**：不改 API/契约/后端/Web/PDA/写链/扣减/审计/迁移065/四组/依赖/核心安全；不改 R1 语义；preflight/build/定向 miniapp/旧探针/核心回归；独立功能 PASS+设计 pass；新 SHA、原始数字、关闭证据 `s2-review/closure-s2p.md`；4336/DB/AppID/320 保留；D6/B9/实际体验/最终L3不代签；不合并/推送/发布/迁移 | 报告/日志/证据/SHA/环境快照 | PASS：最终代码 b30a4312（父3a948aff←b0611221）；4 files 全apps/miniapp stock/helpers/tests；preflight0/build0；miniapp317/317；API30/30；旧探针66+391+118+43+27+27；真实隔离2/2+旧7/7；核心28/28；范围protected/core/deps/migrations零改；设计pass（133张/1360rect/0越界/copy同基线）；关闭证据 s2-review/closure-s2p.md；4336 PID34328/health200；副本sync；DB业务/02空会话一致；D6/B9分列；未跑完整test/E2E/L3；不合并/推送/发布/迁移 |


### 18.1 S2P 后续质量收尾与环境一致性关闭结果（2026-12-20，待外部全栈总审）

- **最终代码 SHA**：`b30a43124c95b02eee13e1c9575ee06af35969ef`（父 `3a948aff` ← docs 合同 `b0611221`；代码基线 `e6d36cc1`）；最终 HEAD 为最新 docs commit；关闭证据 [`s2-review/closure-s2p.md`](../../../s2-review/closure-s2p.md)。范围 `b0611221..b30a4312` 仅 4 files 全 apps/miniapp（stock index.js/wxss、stock-view.js、s2-stock.test.cjs）；无 API/契约/后端/Web/PDA/写链/扣减/审计/迁移065/四组/依赖/核心安全/config.js 改动。
- **S2P-1 R1-O1 CLOSED**：同名异码仓卡底/明细头/聚合行/件重块标题/toggleKey/标签分仓/unknown scopeLine 均显示 `名称（code）`，非同名保持原名；仅展示，查询/数据/两层/R1 精确过滤不变。S2P-1 独立探针 **64/64**；设计 390/320 同名 W11/W12 与真实库/串名/自由文本/MM-01/MM 不回归（W02 保持二号库无 code）。
- **S2P-2 O-2 CLOSED（含一次整改）**：首轮 `3a948aff` 被 verifier 用真实 DevTools 判未满足：320 页面可见窗高 **446**，`.empty-reset` bottom465.1 超19.1px 被 tabBar 截；t4 整改 `b30a4312` 再压缩≤340px 空态（image40、wrap117.6、reset 379.1..423.1 68×44，余量22.9px）；真实点按恢复全仓；390 `.empty-reset`595.5..639.5≤671 不变；无结果不回落全仓/真实空态文案/清除逻辑保持。
- **S2P-3 O-3 CLOSED**：390/320 `.filter-trigger` 默认 **44×44**（原42）、激活52.6×44；applied-line `.btn-link` **44×44**（原42）；其他控件不降；设计复验 pass。
- **S2P-4 环境一致性 CLOSED（只读审计，config.js 无需修改）**：独立 config/env 探针 **102/102**：develop=4311；trial/release 默认空→API_BASE_NOT_CONFIGURED；非develop回环/非HTTPS→API_BASE_INVALID 且请求前失败0请求不回落本地；未知/缺失环境 fail-closed release；开发兼容仅 develop+显式 storage true，trial/release 拒绝0请求；release 配好 HTTPS base 后请求 URL 生效（只换配置）；源码无硬编码主机/密钥；HEAD AppID 占位 touristappid，本地/验收副本 wx539425b4fa0aacac 为未提交本地配置；验收副本仅3处本地配置差异（config.js 4336↔4311、project.config格式、private auto.device 320×568）。环境准备清单见 `s2p-verify-report.md §5.5`（10项，不存密钥）；真实 wx.login/合法域名/真机/HTTPS 体验环境/生产仍 D6/生产门禁未完成不宣称；low S2P-4-O1 仅 localhost/127.0.0.1/[::1] 被回环正则覆盖，127.0.0.2/0.0.0.0/局域网未拒绝（非阻断、非本批新增）。
- **最终验证（b30a4312）**：S2P-1 64/64；S2P-2/3 34/34；S2P-4 102/102；旧 R1 66/66、R2 391/391、R3 118/118；旧 review-fallback 43/43、stock-snapshot 27/27、docs 27/27；隔离真实 MySQL R1/R2 2/2 + 旧回归 7/7；miniapp 全量 **317/317**（27 文件）；定向 API **30/30**；核心 R6.1 **28/28**；preflight **exit0**；build **exit0**；范围 4 files 全 miniapp、protected/core/deps/migrations零改。设计复验 **pass**（最终133张实拍、1360 rect/0越界、copy-scan 1181串 HARD9/SOFT37/CORE32/OTHER0 同 R1 基线、无新增可见内部词、static仅4files、analysis191/191）。
- **环境**：4336 health **200→200**，PID34328 未动；验收副本 sync 94/94（S2P）；DB pre→post 仅 `notification_scan_state` 7→7 哈希变；业务表逐行 SHA 全等、02空会话一致；sessions1、operation_log55、operation_attempts45、notifications6 不变；无本 run `maozhi_test_*` 残留；DevTools 已恢复 390 `pages/outbound/index` 已登录。
- **结论/边界**：S2P-1/2/3/4 关闭；独立功能 **PASS** + 设计 **pass**，无未关闭 must-fix；F-01（3a948aff 的 S2P-2）已由 b30a4312 关闭。此内部关闭不代替外部全栈总审复核；R1 外部复审结果尚未返回，本 S2P 关闭证据与 R1 closure-r1.md 一并交外部全栈总审。D5 扩面未确认未做；D6 真实微信/域名/真机/HTTPS、B9 文件、生产联调/Web 确认扣库存、用户实际体验、最终 L3、合并/推送/上传/发布/预览重建/业务库迁移仍按各自门禁未完成、不提前声称；主工作区未由本团队修改。

## 19. WX-17 P13-WX 本地 Web/API/小程序受控联动验收（L2，2026-12-20，进行中）

> 依据外部复审 `recheck-s2p-b30a4312/{external-review.md,next-step.md}` 与 `P13_WX_SPEC` §14 / `P13WX-30`。R1/S2P 已通过外部复核；本批仅本地隔离合成联动，不改 4336/验收库、不合并 master、不推送/发布/预览重建/迁移共享库、不扩 D5。完成后回填。

| ID | 验收判据 | 证据要求 | 状态 |
|---|---|---|---|
| WX17-A | **组合/迁移基线**：独立 integration worktree/分支由 master `35fb6f29` 合 P13 `b30a4312`/`3c0b9ee6`（不碰 master/P13工作树）；解决冲突并记录 local-only integration SHA、两端源 SHA、完整工作目录；临时 DB 应用 001–065（含 063_print/064_billing/065_outbound_line_grade_only），实际 applied/文件数/DB 指纹记录；不可安全组合时先报具体阻塞/替代 | integration SHA/冲突文件/merge 方案；迁移文件与 applied；临时库名/清理日志；不写 4336 | PASS/CLOSED：独立 integration worktree `.local/p13-wx-link-work`/branch integration/p13-wx-local，local-only SHA 6c103d16（父 master 35fb6f29 + P13 5e022faf；b30a4312/3c0b9ee6 祖先）；17冲突解决、三方树审计无P13产品擅改；临时DB maozhi_p13wx_link_l2 迁移130sql/65组 applied65/65 checksum65/65含063/064/065；已清理 |
| WX17-B | **运行实例**：独立 API/Web 实例（独立端口）与 miniapp 实际运行均指向同一临时 API/DB；Web 真实浏览器/实际 Web 运行，API 实际进程，miniapp 实际运行（DevTools 隔离副本或等价受控运行），记录 PID/port/URL/DB/运行方式；4336 只读健康前后对比/验收库零写；不假称某端未证明部分 | 服务启动/健康/DB 连接指纹/进程记录；miniapp 运行证据；4336 pre/post | PASS/CLOSED：API4346 PID20304/Web5184 PID2164(Umi dev:e2e真实Chromium)同临时DB；miniapp独立副本/DevTools窗口s4(测试AppID wx3828ad…/config base4346)实际连接同API/DB；4336 PID34328 health200全程不变，验收库稳定指纹基线=中=终ece1d386…，业务零变化；清理后4346/5184无监听、link库/账号已删、仅accept schema |
| WX17-C | **场景1–2**：Web 建合成出库订单/趟次→miniapp 读同单与原行；miniapp 扫码/手输/选件重只登记 work-list→Web 刷新读同趟/原行结果；记录 IDs/版本/数量/事件/两端读取 | 两端实际调用截图/HTTP/DB 记录；Web Web UI 操作证据；miniapp 实际运行；同单/趟/原行对照 | PASS：Web真实UI建M CK-20261220-001(e61ad805…)改行1按件重/开trip1；miniapp真实DevTools读同单原行(计划4件1.28t/仓主客户车号一致)；miniapp登记6 active项(scan1 mock scanCode/manual1/select4跨批同重320kg) session0fd3866b v6/6件1.88t；Web读同session/v6/itemIds/数量完全一致 |
| WX17-D | **场景3–4**：Web 变更趟次/确认实发后 miniapp 刷新正确呈现当前趟与历史；Web 确认前后 stock_buckets/stock_journal 等库存只由 Web 确认链改变并写流水/审计；miniapp 操作前后库存不变、请求清单无库存写/确认；旧回传/计划变更/未装不恢复 | 确认前后全行/哈希、流水/审计、HTTP 方法清单、两端状态对比；库存正确性证据 | PASS：Web逐桶确认trip1 2件0.64t(部分发货)再开trip2空session并确认2件0.64t→confirmed实际4包1.28t剩余0；miniapp刷新已出库/无活动趟/review最新空只读/history第1趟6项1.88t/line-record禁提交；stock_buckets 4桶各-1(71→69→67)、journal仅5行(M4桶+B1聚合)、aggregate不变、outbound_shipments seq1/seq2+operation_log outbound.confirm；API1340请求归源全部库存/确认/发货写来自Web，miniapp库存/确认写=0(Node51+DevTools forbidden0) |
| WX17-E | **场景5**：幂等重放、版本冲突、取消、订单改品、跨批同重隔离验证；现行安全语义不变；若发现产品缺陷回 P13 新 SHA 重组合/回归 | 每场景隔离数据/请求响应/DB 结果；产品缺陷记录/修复 SHA（如有） | PASS：工作项/发货幂等重放200同id、changedTables=[]不重复；同键异正文409 IDEMPOTENCY_CONFLICT；旧version 409 WORK_LIST_CONFLICT项仍active并可解释重读；过期趟409 STALE_PLAN零变化；非空趟取消/换车409 TRIP_HAS_ACTIVE_ITEMS；撤回DELETE200 revoked留史/有效-1/version+1/库存订单趟不变；重复扫码PACKAGE_ALREADY_COUNTED；跨单防重拒绝；V换车/X取消/C新增行锁商品422均两端一致；跨批同重4桶正确区分 |
| WX17-F | **场景6/交付**：Web/miniapp 同库存/订单/货主/仓库/趟次显示口径一致；差异分类；原始 HTTP/DB/两端 SHA/工作目录全部索引；独立 verifier 报告与 `closure-link.md`；docs/README 更新；仅 L2 本地合成，不写真实微信/trial/真机/生产/最终L3；D6/B9/实际体验分列；不合并/推送/发布/迁移 | link-verify-report.md、closure-link.md、原始日志/证据/指纹/清理日志 | PASS（L2内部独立验证；must-fix 0）：同刻库存parity 13聚合+20实桶行 mismatches=[]（257包/82.2600t+67件/21.7614t；整表324包/104.0214t）；F-VER-01/F-MIN-01非must-fix：miniapp核心出库Web确认实发=最新趟同趟块2包/0.64t、Web整单累计4包/1.28t、docs列表4包一致；§9.1优先、同趟值2+2=4，判口径范围差异+medium标签可理解性观察，后续P13文案/规格澄清（不在集成分支改metrics）；报告 link-verify-report.md（PASS）、closure-link.md；仅L2本地合成；D6真实微信/trial/真机/HTTPS、B9、实际体验、最终L3、合并/推送/发布/预览重建/共享库迁移未做不宣称 |


### 19.1 P13-WX 本地 Web/API/miniapp 受控联动验收关闭结果（2026-12-20，L2，交外部复审）

- **结果**：link-verifier 独立验证 **PASS（L2 本地合成联动；must-fix 0）**；报告 `.local/evidence/p13-wx/link-verify-report.md`；关闭证据 [`s2-review/closure-link.md`](../../../s2-review/closure-link.md)；实现方报告 `link-web-report.md`、`link-miniapp-report.md`、`link-integration/*`。**本批未修改 P13 产品代码**：P13 `codex/P13-WX @ 5e022faf`（代码 `b30a4312`、docs `3c0b9ee6`），master 仍 `35fb6f29`；仅在独立 local-only integration worktree/分支做组合/驱动。
- **组合/迁移/隔离**：integration worktree `.local/p13-wx-link-work` / 分支 `integration/p13-wx-local` / **integration SHA `6c103d16decd42fb2c29b61103c0f542fa067c47`**（parents `35fb6f29` + `5e022faf`；local-only 不推送/不最终候选）；17 冲突解决（migrate.ts 合并 063/064/065 守卫+preflight；contracts index 保留 billing+billing-models+miniapp；12 迁移测试补 065→064→063→062 down/latest065；docs 双方保留；openapi 重新生成；tsc api/web/openapi/建库/迁移/seed exit0）；三方树审计仅 master 改 337 路径=master blob、仅 P13 改 200=P13 blob、26 双方改自定义合并，无 P13 产品代码被集成擅改。临时库 `maozhi_p13wx_link_l2`（账号 `wms_p13wx_link` 仅授权本库，随机密码不输出）：迁移 **130 sql/65 组**连续无缺无重、applied **65/65**、checksum **65/65** 匹配，含 063_print/064_billing/065_outbound_line_grade_only。API `4346` PID20304、Web `5184` PID2164（Umi dev:e2e 真实 Chromium）同临时 DB；miniapp 独立副本 `.local/p13-wx-link-miniapp`（config base→4346；本地测试 AppID `wx3828ad1c4f6fc5da` 仅 DevTools 隔离 storage）真实 DevTools 窗口 s4 连接同 API/DB（扫码用 automation_wx_api mock wx.scanCode 后真实页面流；边界另用真实页面 JS+真实 HTTP 垫片；非真机/非真实微信）。**未改验收副本/4336/用户配置**；4336 PID34328 health200 全程不变；验收库业务表稳定指纹基线=中=终 `ece1d386…`（排除4336自驱 notification_scan_state），P13/验收 project config SHA 未变。
- **六场景**：① Web 真实 UI 创建主单 M `CK-20261220-001`（`e61ad805-6601-4cf1-be69-1cb32083f159`），改行1按件重、开 trip1 `f1cdfe61…`；miniapp 真实 DevTools 读同单/原行（计划4件/1.28t、仓主客户车号一致）。② miniapp 在同趟唯一 session `0fd3866b…`（attempt1 v6）登记 6 active 项（scan1 mock scanCode/manual1/select4 320kg 跨批同重）→ Web 读同 session/v6/6 itemIds/6件1.88t 完全一致；登记前后 stock 哈希不变。③ Web 逐桶确认 trip1 2件/0.64t（部分发货），开 trip2 空 session 并确认 2件/0.64t→confirmed 整单4包/1.28t、剩余0、已出库；miniapp 刷新已出库/无活动趟、review 最新空只读、history 第1趟6项1.88t、line-record 禁止提交；V 空车换车、X 取消本趟、C 计划新增行锁商品 422 两端一致。④ 库存仅 Web 确认链改变：4 个 320kg 桶各-1（71→69→67）、stock_journal 仅5行（M4桶+B隔离单1聚合-1包/-0.3t）、aggregate 不变；outbound_shipments seq1/seq2、operation_log outbound.confirm；API 1340 请求归源全部库存/确认/发货写来自 Web 浏览器（3 条 outbound.confirm trace_id 精确等 POST /shipments），miniapp Node51+DevTools 独立解析库存/确认写=0。⑤ 边界：工作项/发货幂等重放 200 同 id、changedTables=[]；同键异正文409 IDEMPOTENCY_CONFLICT；旧 version 409 WORK_LIST_CONFLICT 项仍 active；过期趟 409 STALE_PLAN 零变化；非空趟取消/换车409 TRIP_HAS_ACTIVE_ITEMS；撤回 DELETE200 revoked/有效-1/version+1/库存不变；重复扫码 PACKAGE_ALREADY_COUNTED、跨单防重、C 原行商品锁定422、跨批同重4桶正确区分。⑥ 显示口径：同刻库存13聚合+20实桶行 parity mismatches=[]（257包/82.2600t+67件/21.7614t；整表参考324包/104.0214t）；miniapp docs 列表整单实发4包/1.28t 与 Web 累计一致。
- **裁定/观察**：**F-VER-01(=F-MIN-01) 非 must-fix；medium 标签可理解性观察**：miniapp 核心出库列表/详情 `Web确认实发`=最新趟同趟 confirmed 块 2包/0.64t（§9.1 明定同趟/同原行/唯一版本，且“第一趟后第二趟不得冲减第二趟”，不读 order.actual*/整单累计）；Web 订单已发合计/有效已发 4包/1.28t；同趟比较两端一致（第1趟2=2、第2趟2=2、2+2=4）；miniapp docs 列表整单累计4一致，无数据/库存/确认链缺陷。属口径范围差异（同趟确认块 vs 整单累计）+标签未标“本趟”可理解性风险；建议后续 P13 文案/规格澄清（如“本趟 Web 确认实发”或并列整单已发/本趟确认），若改属 P13 新 SHA→重组→定向回归；**不在集成分支改 metrics、不擅自用 order.actual* 覆写 §9.1**。low 观察：F-VER-02 边界首轮非64位 digest 返422、最终 boundary-B-stale-trip.json 409 STALE_PLAN passed；F-VER-03 共享 MySQL 无关 maozhi_test_* 波动；F-VER-04 dt-27-confirm1 时间标注；D-MIN-02 review/line-record 只读最新会话+history呈现历史为设计分工；D-MIN-03 订单头包/行件仅用词差异。S2P-4-O1 loopback 守卫仍为首次 trial/release 前加固项（本批未改/不宣称完整回环拦截）。
- **清理**：`cleanup-link.ps1` exit0（2026-12-20T22:52:14+08:00）：停 4346/5184（listener none）、DROP `maozhi_p13wx_link_l2` 与 `wms_p13wx_link`（after schemas 仅 `maozhi_p13wx_accept`、tempUsers=0）、state/db.json 删除、残留进程 none；日志/seed/migrations/fingerprints 保留；verifier 清理后只读终检一致（4336 200/PID34328、4311/5174在、link库/账号无）。详见 `link-integration/cleanup-log.md`。
- **边界**：仅 L2 本地合成受控联动；**不是**真实微信/AppID/HTTPS 合法域名/真机/相机实扫/生产验收/用户实际操作体验/最终L3。未授权/未执行合并 master、推送、上传体验版、正式发布、预览重建、业务库/共享库迁移、完整 E2E、最终 L3；D6 真机/真实微信、B9 文件仍单列未完成；D5 未扩；S2P-4-O1 待 trial/release 前收紧；生产联调/Web 确认扣库存的本地 L2 证据已成立但不等于生产/最终验收。交外部复审读取 `closure-link.md`/`link-verify-report.md`。

## 20. WX-18 P13-WX 联调后收尾批（LINK-UX-01 / S2P-4-O1 loopback / LINK-VAL-01 组合 L2，2026-12-21，进行中）

> 外部 `recheck-link-6c103d16/{external-review.md,next-step.md}`：共库联动场景证据已认可（18项独立审计）；本批只三件收尾，不扩业务功能；保留原 6c103d16/联动证据不原地改；不合并/推送/发布/预览重建/共享库迁移/完整E2E/最终L3。

| ID | 验收判据 | 证据要求 | 状态 |
|---|---|---|---|
| WX18-A | **LINK-UX-01**：保留 §9.1 confirmed 数值/算法；所有 confirmed 派生“Web确认实发”明确“第N趟确认实发”（两趟各2件仍显示2/2、整单4件不改；无活动趟但历史确认仍辨明趟次；matched=false继续待确认）；整单累计指标明确“整单累计实发/累计有效实发”（现有权威来源，不自行合计/不直接挪用未核实actual）；覆盖核心出站列表/详情、单据详情、复核等全部位置；同步 spec/文案/决策/验收；两趟/更正撤销/无活动趟测试；390/320 受影响指标区证据 | 新P13代码SHA；文案/展示字段/测试；两趟/更正撤销/无活动趟/matched=false；设计390/320实拍/量测；规格 §1.6/§9.1 更新 | PASS/CLOSED：new P13 b80c7a8b labels/metrics (confirmed.tripNo/session.tripNo; 第N趟确认实发; 无活动趟历史仍辨趟次; matched=false待确认; 趟次缺失兜底)；docs列表整单累计实发（服务端actual原投影，未叠加更正，不属同趟confirmed，不自行合计）；覆盖出库列表/详情、单据详情、复核；miniapp324/324；labels-probe34/34、reproject8/8；设计80/80读回、320/390无截断/错配（O-01 low兜底长标签折2行；O-02 docs320自然折行；O-03有效累计另合同） |
| WX18-B | **S2P-4-O1 loopback**：trial/release 拒绝完整 IPv4 loopback 127/8（含127.0.0.2）、等价 IPv6 loopback、localhost规范化；明确拒绝0.0.0.0/::未指定；保留 develop 合法本地地址（127.0.0.1:4311等）与 fail-closed/必须HTTPS/不回落 localhost；不引依赖/密钥/真实外网请求；配置与请求前拒绝测试 | config.js 修复+新增/更新测试；请求前0请求；develop/unknown/缺失/回环/非HTTPS案例；D6仍未完成 | PASS/CLOSED：config.js完整loopback守卫：trial/release拒127.0.0.0/8（127.0.0.2等）、IPv4数值别名、IPv6 ::1展开/映射/兼容/zone、localhost规范化/userinfo、0.0.0.0/::未指定；request前0请求；develop本地合法/LAN保留；HTTPS/缺失明确错/未知fail-closed release；无新依赖/密钥/外部网络；独立probe182/182 hard（旧基线88/182），8 soft仅isLoopbackBase未指定返false但isUnspecifiedBase+resolve/request正解；trial/release地址仍空 |
| WX18-C | **LINK-VAL-01 新组合**：新 P13 SHA→新独立 integration worktree/分支以执行时master基线（当前35fb6f29）合入新P13→解决冲突/记录新 local-only 组合SHA；保留旧6c103d16证据；不改 master/P13工作树/用户配置/不推送不合并 | 新P13 SHA/新integration SHA/父/冲突解决/三方树审计 | PASS/CLOSED：新P13 b80c7a8b/docs 41342a0f→新独立worktree `.local/p13-wx-close-work` branch integration/p13-wx-close；merge 73033493（parents master 35fb6f29+P13 41342a0f）→8dfa0f19（仅2个master-only print/billing迁移测试补065 down）→最终06329eda（仅impact-map显式映射miniapp API目录6 spec，非skip）；产品树同73033493；三方树337 master-only/201 P13-only/both26列明/0未声明；旧6c103d16 tree未变；master/P13/用户配置未动；不合并/推送 |
| WX18-D | **组合 L2**：组合 worktree 上真实执行 preflight、build、定向API测试（含迁移链守卫）、定向miniapp全量测试（先按既定 miniprogram_npm 准备Vant1.11.7资源；记录环境首跑与准备后317/317）、受影响E2E按真实impact-map/治理（若映射all冲突明确本轮定向合同/规则清单并记账，不跳过门禁、不把未运行写通过）、必要065/064/063组合迁移守卫演练（隔离临时库up/down/re-up）；不跑完整test/E2E/最终L3；不把完整测试当调试回路 | 各命令原始日志/exit/数字/清单/规则说明；迁移演练日志/恢复结果；环境准备说明(Vant资源316→317) | PASS/CLOSED：组合06329eda真实L2：preflight0(42.1s)/build0(77.4s)；API P13 31/31、既有受影响49/49；迁移守卫有效23/23（首跑21/23因master-only print/billing测试未补065 down→8dfa0f19仅修测试复跑5/5+其余21/21）；master守卫17/17+9/9；Web单测7/7（loader仅stub UI sibling不改断言）；miniapp准备Vant1.11.7资源466文件后324/324；impact首跑fail-closed(5 miniapp API目录未映射)→补映射后exit0(all主165+目录10)，impact单测18/18；按P13 §31.2既有定向规则执行R3 8 spec 30 passed/0 failed/0 skipped/0 flaky(5.1m)，其余167 spec/目录套件未跑不写成通过；迁移演练隔离库65 applied→065 down/up→064/063 down→全量re-up(checksumsStable/repeatUpIdempotent true)，清理；未跑完整test/E2E/L3 |
| WX18-E | **复验/交付/边界**：新组合上复验两趟流程/标签/数值；工作项不扣库存、Web两次确认合计4件、桶与流水准确（可复用原联动未受影响证据+新标签/受影响证据）；独立verifier报告+设计受影响390/320；新P13 SHA/组合SHA/原始数字/关闭证据 `s2-review/closure-closeout.md`；docs/README/handoff更新；不扩业务功能/D5/B9；B9按现有Web print/files/jobs与miniapp web-only鉴权差距只读重核列清单；D6/真机/真实微信/HTTPS体验环境/实际体验/最终L3/合并/推送/发布/迁移不代签 | verifier报告/关闭证据/原始数字/证据索引/边界 | PASS/CLOSED：独立close-verify PASS must-fix0（审计14/14、两趟新隔离库独立复算17/17、旧6c103d16证据重核8/8、B9只读14/14、终态8/8）；设计close-designer PASS must-fix0（80张390/320实拍、标签读回80/80、观察O-01low+O-02/03/04 info）；新隔离环境/API4347/Web5185两趟CK-20261221-001：6 active项6件1.88t→确认1第1趟2件0.64t/整单2→确认2第2趟2件0.64t/整单4件1.28t；4×320kg桶各-1/journal4行/aggregate SHA不变/作业保持active；TWO_TRIP_PROOF_OK；清理exit0；关闭证据closure-closeout.md；B9最新：Web B9已存在但全web-only（23路由requireChannel web/11admin；miniapp Bearer 403/无文件页/API/download），B9-G1…G5；D6/真实微信/真机/HTTPS/实际体验/最终L3/合并/推送/发布/迁移未做不代签 |


### 20.1 P13-WX 联调后收尾批关闭结果（2026-12-21，L2+组合 L2，交外部定向复审）

- **结果**：close-verify 独立验证 **PASS（must-fix 0）**（`closeout-verify-report.md`）；close-designer 设计复验 **PASS（must-fix 0；O-01 low + O-02/O-03/O-04 info）**（`close-design-review/review-report.md`）；close-l2 组合 L2 报告 `close-l2-report.md`；关闭证据 `s2-review/closure-closeout.md`。
- **SHA**：新 P13 代码 **`b80c7a8b`**（父 docs 合同 `19d5808e`；13 files 全 apps/miniapp：config/labels/metrics/docs-view/review-view + outbound/detail/docs/review wxml + tests；无 API/契约/后端/Web/PDA/写链/迁移065/四组/依赖/用户project.config 改动；P13 docs 实现记录 `41342a0f`；P13 最终 HEAD 为最新 docs 收口提交，工作树仅既有用户 project.config.json）；**新 local-only 组合 SHA `06329eda`**（worktree `.local/p13-wx-close-work` / branch `integration/p13-wx-close`；链 06329eda←8dfa0f19←73033493 merge parents master `35fb6f29`+P13 `41342a0f`；产品树同 73033493；8dfa0f19 仅 2 个 master-only print/billing 迁移测试补 065 down；06329eda 仅 impact-map 显式映射 miniapp API 目录 6 spec 非 skip；master/P13/用户配置未动、旧 6c103d16 未改、不合并/不推送）。
- **LINK-UX-01 CLOSED**：confirmed 数值/算法不变（两趟各2件→第1/第2趟确认实发2/2，不改整单4）；`confirmed.tripNo` 优先/同快照 `session.tripNo`；无活动趟历史确认仍标对趟次；matched=false/数量缺失待确认；趟次缺失兜底 `确认实发（趟次待确认）`；docs 列表标 `整单累计实发`（服务端 actual 原确认累计投影，**未叠加更正**，不属同趟 confirmed，不自行合计/不新增并列累计；有效累计另立合同）；覆盖出库列表/详情、单据详情、复核；实现测试 miniapp 324/324、独立 labels 34/34、two-trip-reproject 8/8、数值减元8/8、P13定向 miniapp 119/119；设计 8场景×5区域×390/320=80张实拍，标签值读回 80/80，无截断/溢出/错配；O-01 low 仅 synthetic 趟次缺失兜底长标签在 320 折2行（正常后端不可达）；O-02 docs 320 自然折行、O-03 有效更正1/0与docs原累计4同屏标签范围已明、有效累计另立合同；O-04 既有折行。
- **S2P-4-O1 CLOSED**：`config.js` 拒绝 IPv4 127/8 全段（含127.0.0.2及127.1/八进制/整数/十六进制数值别名）、IPv6 ::1 压缩/展开/映射/兼容/zone、localhost规范化/userinfo、明确未指定 0.0.0.0/::；请求前0请求；develop合法本地/LAN保留；trial/release必须HTTPS、缺失明确错、未知fail-closed release、不回落localhost；无新依赖/密钥/外网；独立 probe 182/182 hard（旧基线88/182，94失败关闭）；8 soft仅 isLoopbackBase 未指定返false但 isUnspecifiedBase+resolve/request正解；trial/release地址仍空；D6真实微信/域名/真机仍未验证。
- **LINK-VAL-01 组合 L2 CLOSED（06329eda）**：preflight exit0（42.1s）；build exit0（77.4s）；API P13 **31/31**、既有受影响 **49/49**；迁移守卫有效 **23/23**（首跑 23 tests/21 pass/2 fail 为 master-only print/billing 测试未适配065 down→8dfa0f19仅修测试复跑5/5+其余4文件21/21，不改产品断言/不放宽）；冲突触及 master 守卫 17/17+9/9；Web单测7/7（组合TSX拉入B9 print-panel/.css，证据级loader仅stub UI sibling不改断言）；miniapp 先按既定 `miniprogram_npm` 准备 Vant1.11.7 资源466文件后 **324/324**（0 fail/skipped；环境准备记录）；impact-map首跑 fail-closed（5个新miniapp API目录未映射）→补映射后 dry-run exit0（all主165+目录10）；impact单测18/18；按P13治理§31.2既有定向规则执行R3 **8 spec 30 passed/0 failed/0 skipped/0 flaky**（5.1m）；**其余167 spec/目录套件未跑，不写成通过**；迁移演练隔离库 maozhi_p13wx_close_mig：全链65 applied→065 down/up→064/063 down→全量 re-up65，checksumsStable/repeatUpIdempotent true，守卫测试过，DROP库/账号；不跑完整test/E2E/最终L3。
- **两趟复验**：全新隔离库 maozhi_p13wx_close_l2/API4347/Web5185，真实 Chromium 建主单 CK-20261221-001 改行1按件重/开趟；正式 miniapp API 登记 6 active（scan1/manual1/select4，6件1.88t）；登记前后 buckets/journal/aggregate SHA不变；确认1 2件0.64t（第1趟确认实发2包/0.6400t、整单累计2包/0.6400t）；确认2 2件0.64t（无活动趟 session.tripNo=2→第2趟确认实发2包/0.6400t、整单累计4包/1.2800t）；累计 shipments 4件/1280000g、4×320kg桶各-1、journal4行、aggregate不变、6项保持active；TWO_TRIP_PROOF_OK；独立复算17/17；旧6c103d16证据未改，重核8/8。清理 exit0：4347/5185/4313/5176空闲；临时库/账号清、state/db.json删；4336 PID34328 health200全程不变；验收库110业务表SHA一致（仅4张4336运行期表因常驻服务变化，非本批写入）；4346/5184早无监听；旧证据保留。
- **观察/B9**：O-02 docs整单累计用服务端原确认累计（未叠加更正；标签范围明确；有效累计另立合同）；O-03 Web单开trip2无miniapp会话时旧work-list仍返trip1，页面ensureSession后正确第2趟（既有行为记录）；O-05验收库4张运行期表为4336自驱；O-01设计兜底长标签320折行low；B9只读重核：**master基线已含Web B9 print**（`apps/api/src/features/print/*` 23路由全部 `requireChannel('web')`，11另需admin，含 `/print/jobs/:id/file` PDF/XLSX、`/print/aliases/template` XLSX；另有 `/web/exports/*`、`/outbound/:id/scan-records.xlsx`、`/statements/:id/print`、`/maintenance/*` web-only）；miniapp Bearer 必403、app.json无文件页、api.js无相关调用、无wx.downloadFile/openDocument；差距 B9-G1…G5：**“Web B9 已存在但全 Web-only；miniapp 缺合同化文件/打印端点、鉴权归属、页面/下载能力与 D6 域名真机”**（旧“B9接口未稳定”不沿用；不绕过web-only，不实现B9）。
- **边界**：本批仅本地合成/组合 L2；**不是**真实微信/AppID/合法域名/HTTPS体验环境/真机/相机实扫/生产验收/用户实际操作体验/最终L3；未授权/未执行合并master、推送、上传体验版、正式发布、预览重建、业务库/共享库迁移、完整test/完整E2E/最终L3；D6/B9仍单列未完成；D5未扩；S2P-4-O1关闭；trial/release API base仍空，待D6材料齐后另开HTTPS体验环境准备。交外部定向复审。

## 21. WX-19 P13-WX NAV-01 四个主 Tab 图标缺失定向整改验收矩阵（2026-12-21，本批内部验证+设计复验 PASS/CLOSED，待外部复核）

> 依据：用户截图反馈四个主 Tab 只有文字无图标；外部只读核对 `s2-review/visual-nav-followup.md`、`s2-review/tabbar-fix-instruction.md` 确认 source（合同登记时 `codex/P13-WX` HEAD `04bfa9d3`，代码 `b80c7a8b`）、旧 local-only 组合（`06329eda`）、验收副本三处 `tabBar.list` 四项均缺 `iconPath`/`selectedIconPath`，正确完整原型 `WECHAT_FULL_PREVIEW.html` 有图标。合同 `P13_WX_SPEC` §16、`DECISION_LOG` P13WX-34/35、`TEAM_TEST_GOVERNANCE` §31.23/§31.24。合同登记时本矩阵全部为进行中/OPEN；2026-12-21 收口按 t2/t3/t4/t5 实际证据回填为 **PASS/CLOSED（本批内部验证 + 独立设计复验通过，待外部复核）**。**修复前小程序整体视觉验收未完成；本关闭不等于小程序整体视觉验收通过，旧 R1/S2P/收尾批限定 PASS 按原范围保留、不外推为整体视觉通过；本批仅 NAV-01 范围交外部复核。**

| ID | 验收判据 | 证据要求 | 状态 |
|---|---|---|---|
| WX19-A | **图标配置与资源**：四项 `tabBar.list` 均有非空 `iconPath`/`selectedIconPath`；发货=`CarOutlined`、库存=`InboxOutlined`、单据=`FileTextOutlined`、我的=`UserOutlined`；普通态用既有 `tabBar.color #697880`、选中态用既有 `selectedColor #315a78`；既有颜色、中文标签、顺序、`pagePath`、原生 tabBar 不改；8 个包内本地 PNG 真实存在、81×81px、≤40KB、透明底、同一套线性轮廓、有非透明像素、普通/选中颜色可区分且对应配置色；无网络图/emoji/临时字形/新 UI 库/字体/custom-tab-bar；不改整体信息架构；点击切换、选中态一致、bottom 安全区、四页最后一屏/最后卡片/操作入口不被底栏遮挡 | 新 P13 `app.json` diff；8 资源清单（路径/尺寸/字节/≤40KB/SHA-256/PNG 像素与颜色读回）；正确完整原型 tabs/symbol 依据；390/320 遮挡与安全区实测 | **PASS/CLOSED（本批内部验证+设计复验，待外部复核）**——代码 `8f03fe2598b6d5c98a8f7dd802ac669426fbd0a6`；`app.json` 四项各增 `iconPath`/`selectedIconPath`（`assets/tabbar/tab-{outbound,stock,docs,mine}[-active].png`），既有 `#697880`/`#315a78`/`#ffffff`/`black`、标签/顺序/`pagePath`、`custom` 未启、无 `custom-tab-bar` 保留；8 PNG 81×81 RGBA8 透明底 530–1409B、普通/选中逐像素精确配置色、同入口同 alpha 仅换色、四组互异、原型对角 softIoU 0.9845–0.9936；无新依赖/UI 库/字体/网络图/emoji；t4 PASS + t5 公共壳 A1–A6 6/6 aligned；证据 `nav-impl/report.md`、`nav-verify-report.md` §4、`nav-design-review/review-report.md` §3–§4 |
| WX19-B | **测试与发布包纳入**：结构/资源测试覆盖四项非空路径、8 资源合法包内路径/存在/非空/有效 PNG/尺寸/≤40KB/非透明像素/普通与选中颜色区分、进入发布包（不被 `miniRoot`/`packOptions.ignore` 等排除）；保留原四入口/路由/原生 tabBar 断言；不能只测文字通过就签图标通过；须对基线缺图标失败（red）修复后通过（green）；跑相关定向小程序测试、`check:preflight`、必要 `build`；不跑完整 `npm test`/完整 E2E/最终 L3 | 测试改动 diff 与断言清单；基线缺图标运行失败断言/计数（red）；修复后通过原始日志/exit/数字（green）；preflight/build 日志；发布包纳入核对；无完整 test/E2E/L3 声称 | **PASS/CLOSED（本批内部验证+设计复验，待外部复核）**——新增 `tests/tabbar-icons.test.cjs` 645 行/6 项（配置/路径/发布包 ignore 匹配/PNG 结构/像素/字形互异），`structure.test.cjs` 未改；t2 定向 10/10 exit0、显式 29 文件 330/330 exit0、preflight exit0（58.52s）、build exit0（99.42s）、`git diff --check` exit0；基线 `04bfa9d3` 缺图标 app.json exit1、6 tests/2 pass/4 fail→修复 6/6；t2 12 缺陷变异全杀；t4 独立 25 例全部符合预期（对照 6/6 pass，基线 red 同前，24 缺陷含空文件/伪 PNG/80×81/超 40KB/错色/不透明底/路径穿越/ignore/custom 全拦）；source/combo/acceptance 定向各 10/10、source/combo 各 330/330；`miniprogramRoot=./`、`packOptions.ignore=[]`、ignore 规则 0；未跑完整 npm test/E2E/L3；证据 `nav-impl/report.md` §5–§6、`nav-verify-report.md` §5 |
| WX19-C | **新 P13 SHA/新 local-only 组合/验收副本一致性**：新 P13 代码 SHA（仅 NAV-01 范围）与 P13 最终 HEAD；新独立 worktree `.local/p13-wx-nav-work`/branch `integration/p13-wx-nav` 以已审计 `06329eda` 为基础合入新 P13 HEAD，记录 parents/tree 审计；不改 master `35fb6f29`/旧组合 `06329eda`/P13 源/用户配置，不合并/不推送；验收副本仅最小同步，保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、本地配置；4336 服务/验收库/已有数据保护 | 新 P13 SHA/父/文件清单；组合 SHA/merge base/parents/冲突/tree 三方审计；验收副本同步清单与前后哈希、保留本地配置核对；三处 `tabBar` 与 8 资源一致证据；4336 健康/验收库保护对照；用户 `project.config.json` 未暂存/提交/还原 | **PASS/CLOSED（本批内部验证+设计复验，待外部复核）**——新 P13 代码 SHA `8f03fe2598b6d5c98a8f7dd802ac669426fbd0a6`（父 `6521442b` 合同 docs，tree `ad250e41…`，subject `fix(p13-wx): add native tabbar icons for four main tabs`；10 files 全 apps/miniapp：app.json+8 PNG+tests/tabbar-icons.test.cjs；无后端/契约/迁移/依赖/页面/字体/UI 库改动）；P13 最终 HEAD 为代码 SHA 之上收口 docs-only 提交（完整 SHA 见 `closure-nav.md` §1/`nav-close/close-report.md`）；新 local-only 组合 `a4c155fdd6e418abfb051d47bc022cf8e2ca8aa8`（worktree `.local/p13-wx-nav-work`/branch `integration/p13-wx-nav`，tree `ed989a78…`，parents `06329eda`+`8f03fe25`，merge-base `41342a0f…`，--no-ff，两 docs 冲突 keep-both，无适配提交；相对旧组合 16 文件=miniapp10+docs6；miniapp 138/138 与代码 SHA 一致）；旧组合 06329eda/旧 worktree、master 35fb6f29 未动，不合并/不推送；验收副本仅同步 10 文件 130→139，136/138 内容一致（仅 config.js/project.config.json 预期本地差异+未跟踪 private config），三处 8 PNG 原字节相同、`app.json` 解析一致；保留 AppID/4336/P13-WX 320x568/三配置哈希/miniprogram_npm 466 文件，4336 PID34328 health200 全程未停服/未写业务数据；验收副本只读定向 10/10；用户 `project.config.json` 仍 ` M` SHA `f4285f64…` 未入提交、未还原；证据 `nav-integration/report.md` §2–§3、`nav-verify-report.md` §2–§3 |
| WX19-D | **实际 DevTools 390×844 与 320×568 共 8 个底栏状态**：在实际验收 DevTools（4336/验收副本/AppID）两个视口逐一点击四个主 Tab；每状态含完整底栏+页面底部的原始截图、首屏/底部、点击与路由日志、视口/页面状态；核对普通/选中图标加载、颜色、中文标签完整、选中高亮与页面一致、点击切换、bottom 安全区、最后卡片/操作入口/末屏内容不被底栏遮挡 | 8 个选中态（2 视口 × 4 Tab）原始未裁剪截图及首屏/底部；点击/路由日志；视口/设备/页面栈/选中索引记录；逐状态核对表；证据只落 `.local/evidence/p13-wx/` | **PASS/CLOSED（本批内部验证+设计复验，待外部复核）**——实际验收 DevTools（窗口 `maozhi-wms-miniapp` 673×919、验收副本、4336）390×844 与 P13-WX 320x568 各四选中态共 8 状态；8/8 CUA 真实底栏 `win.click` 成功、routeChanged=true、route+title 一致（每视口 库存→单据→我的→发货）；32 张状态 PNG（16 原始首屏/底部+16 整窗）+3 附加整窗+8 state JSON+`click-log.json`，`final-audit` 189/189；8/8 底部 `scrollTop==maxScroll`、末内容 `bottom≤windowHeight`、下方越界数 0、无横向溢出；余量 390 发货50.5/库存50.5/单据50.2/我的63.9px，320 发货16.5/库存16.5/单据16.0/我的30.3px；普通/选中图标、标签、高亮一致、安全区、末卡/按钮无遮挡；原始模拟器 PNG 301×650/365×648 为窗口缩放输出（逻辑视口以 systemInfo 为准）；会话自然保持已登录未过期/未重登，结束 390/发货/health200；证据 `nav-devtools/index.md`、`raw/`、`state/`、`click-log.json`；t4 §6 独立审计 377/377 与自点 8/8；t5 §4/§8 与自点 8/8 一致 |
| WX19-E | **独立功能验证与公共壳设计复验**：非实现者 verifier 独立功能验证报告（配置/资源/测试敏感性/发布包纳入/定向测试/一致性/DevTools 证据/边界）；非实现者 designer 对照正确完整原型独立复验，公共壳为单独验收项：原生标题区、底部四 Tab、普通/选中态、选中高亮一致、bottom 安全区、内容底部留白/最后内容不遮挡；不得以局部指标区域、单测绿或文件哈希替代；实施者不给自己签 PASS | verifier 报告（PASS/FAIL、findings 与关闭证据、原始数字）；designer 报告（逐项公共壳判定与 390/320 证据指针）；不以整体视觉/用户实际验收代签 | **PASS/CLOSED（本批内部验证+设计复验，待外部复核）**——t4 verifier（非实现者/非证据作者）**PASS，must-fix 0**：独立探针/自写 PNG 解码/原型渲染 softIoU 0.9845–0.9936/独立复跑 source combo acceptance 10/10、source combo 330/330/独立 25 例变异全符合预期（24 缺陷全拦）/自点 DevTools 8/8/integrator 证据审计 377/377；报告 `.local/evidence/p13-wx/nav-verify-report.md`、证据 `nav-verify/`；t5 designer（非实现者/非 t3 证据作者）**pass，must-fix 0，principle gap 0**，公共壳单独验收项 **A1 原生标题区/A2 底部四 Tab 与图标/A3 中文标签可读性/A4 选中态一致/A5 安全区/A6 内容底部留白 6/6 aligned**，8 状态×首屏/底部 16 画面逐张审阅+独立像素审计 16/16+自点 8/8 与 t3 一致；acceptable deviations D-01…D-05、残余 R-01…R-06（low/info 不阻断）；报告 `.local/evidence/p13-wx/nav-design-review/review-report.md`；不签整体视觉/用户实际验收 |
| WX19-F | **关闭证据/正式 docs/边界**：关闭证据 `s2-review/closure-nav.md`；六份正式 docs 回填（`P13_WX_SPEC` §16.6、本 §21、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.23，历史只增不改）；边界：不改 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移；不扩 D5/B9/D6；不合并 master/不推送/不上传体验版/不发布/不重建预览/不迁移共享或生产库/不跑完整 E2E 或最终 L3；不代签真实微信/真机/HTTPS/用户实际验收；修复前整体视觉 OPEN，完成后仅本批范围交外部复核 | `closure-nav.md`；docs 回填 diff 与提交；证据索引；边界声明；未执行项如实列明 | **PASS/CLOSED（本批内部验证+设计复验，待外部复核）**——关闭证据 `.local/evidence/p13-wx/s2-review/closure-nav.md`；收口报告 `.local/evidence/p13-wx/nav-close/close-report.md`；六份 docs-only 回填提交（P13 最终 HEAD，完整 SHA 见 closure-nav/close-report）：SPEC §16.6、ACC §21/§21.1、DECISION_LOG P13WX-35、IMPLEMENTATION_PLAN NAV-01 关闭记录、PRODUCT_MASTER NAV-01 CLOSED 行、GOV §31.24；历史行只增不改（本矩阵状态由 OPEN 回填 PASS/CLOSED）；未改 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移；未扩 D5/B9/D6；未合并/推送/上传体验版/发布/预览重建/共享或生产库迁移/完整 E2E/最终 L3；不代签真实微信/真机/HTTPS/用户实际验收；整体视觉仍待外部复核 |

### 21.1 WX-19 关闭记录（2026-12-21，本批内部验证 + 独立设计复验 PASS，待外部复核）

- **结论**：WX19-A…F 全部 **PASS/CLOSED（本批范围）**；NAV-01 由 OPEN→CLOSED，交外部复核。独立功能 verifier **PASS（must-fix 0）**；独立设计 designer **pass（must-fix 0、principle gap 0、公共壳 A1–A6 6/6 aligned；D-01…D-05 acceptable deviations、R-01…R-06 low/info 残余不阻断）**。
- **对象**：新 P13 代码 SHA `8f03fe2598b6d5c98a8f7dd802ac669426fbd0a6`（父 `6521442b` 合同 docs，tree `ad250e41…`，subject `fix(p13-wx): add native tabbar icons for four main tabs`；10 files 全 apps/miniapp：`app.json`+8 PNG+`tests/tabbar-icons.test.cjs` 645 行；无 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/迁移/依赖/字体/UI 库/页面逻辑改动）；P13 最终 HEAD 为代码 SHA 之上的收口 docs-only 提交（仅六份 docs；完整 SHA 见 `closure-nav.md` §1/`nav-close/close-report.md`）；新 local-only 组合 `a4c155fdd6e418abfb051d47bc022cf8e2ca8aa8`（`.local/p13-wx-nav-work`/`integration/p13-wx-nav`，parents `06329eda`+`8f03fe25`，tree `ed989a78…`，`--no-ff`，两 docs keep-both，无适配提交；相对旧组合 16 文件，miniapp 138/138 与代码 SHA 一致）；master `35fb6f29`、旧组合 `06329eda`/旧 worktree 未动，不合并/不推送、不称最终合并候选；工作树仅剩用户既有 ` M apps/miniapp/project.config.json`（SHA `f4285f64…` 未暂存/提交/还原）。
- **验收副本/验证数字**：副本仅最小同步 10 文件 130→139，136/138 内容一致（仅 `config.js`/`project.config.json` 本地差异+未跟踪 private config），保留 AppID `wx539425b4fa0aacac`/API base `http://127.0.0.1:4336/api/v1`/设备 `P13-WX 320x568`/配置三哈希/`miniprogram_npm` 466 文件；4336 PID34328 health200 全程、未停服/重置/写库。source 定向 structure+tabbar-icons 10/10、miniapp 显式 29 文件 330/330、preflight exit0 58.52s、build exit0 99.42s；基线缺图标 app.json exit1/2 pass/4 fail→修复 6/6；t2 12 缺陷变异全杀；组合定向 10/10、330/330、preflight exit0 44.37s（前两次环境准备 exit2 留档）；t4 独立复跑 source/combo/acceptance 10/10、source/combo 330/330、独立 25 例变异全符合预期；未跑完整 npm test/E2E/最终 L3。实际 DevTools 390×844/320×568 各四选中态共 8 状态、8/8 真实底栏点击成功、32 张状态 PNG+8 JSON、final-audit 189/189、8/8 maxScroll 末内容无遮挡（余量 390 50.5/50.5/50.2/63.9px、320 16.5/16.5/16.0/30.3px）；designer 自测 8 次点击与 t3 一致。
- **边界**：本关闭仅 NAV-01 本批范围，**不签小程序整体视觉验收通过**；修复前整体视觉未完成，整体视觉仍待外部复核；旧 R1/S2P/收尾批限定 PASS 保留原范围。不改 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移；不扩 D5/B9/D6；不合并 master/不推送/不上传体验版/不发布/不重建预览/不迁移共享或生产库/不跑完整 E2E 或最终 L3；不代签真实微信/真机/HTTPS/用户实际验收。关闭证据 `.local/evidence/p13-wx/s2-review/closure-nav.md`；报告 `.local/evidence/p13-wx/nav-verify-report.md`、`.local/evidence/p13-wx/nav-design-review/review-report.md`、`nav-impl/report.md`、`nav-integration/report.md`、`nav-devtools/index.md`、`nav-close/close-report.md`。

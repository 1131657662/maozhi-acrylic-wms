# P13-WX 微信小程序规格（WX-0 收敛版）

> 状态：**WX-0 requirements/contract 已按用户 2026-12-19 决定（含 P13WX-10/12/13 复核）收敛并获确认；WX-1…WX-6 已在独立 worktree/branch 实现；R3 复核整改功能/合同独立复验 pass（4ea332ad，`.local/evidence/p13-wx/r3-verify-report-r2.md`）；Web 受影响页 1440/1280 视觉 + 独立设计审查完成、R3-UI-GAP-01 在 4cca078d 复截关闭（`.local/evidence/p13-wx/r3-visual-audit.md`）；微信 DevTools 模拟器受登录/审批工具阻塞未执行（0 截图，证据 `.local/evidence/p13-wx/simulator-r3/`）；完整 L3/真机/验收未完成**；D6 appid/平台材料与 B9 文件能力仍阻塞。
> 基线：`master` / `origin/master` / 本分支 HEAD **`4873d5b3e2d4d33e760f6e2b42e670d4fc915452`**（P24 已合并）；分支 **`codex/P13-WX`**；独立 worktree **`.local/p13-wx-work`**。
> 依据：用户 2026-12-19 对 D1–D7 的确认及复核补充（《本批理解》确认通过）；`DECISION_LOG.md` 的 P13-WX 段（P13WX-1…P13WX-13）；[P13_WX_ACCEPTANCE.md](P13_WX_ACCEPTANCE.md)；[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) 的 P13-WX 段；[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §31。
> 范围边界：P13-WX 与 UI 一致性、B9 打印、计费四组完全分开并行；**不进入四组统一 L3 候选，不修改或复用其候选分支、工作区、未提交文件和证据**。任何共享 API、契约或 Web 确认逻辑改动，必须先进入本规格与 P13-WX 任务合同，不得混入四组候选。

## 1. 本批理解（用户已确认）

### 1.1 总目标与硬边界

在现有 `apps/miniapp` 原生微信小程序工程上迭代，沿用微信原生 `navigationBar` / 原生 `tabBar` 与既有 `@vant/weapp 1.11.7`；不新建第二个工程，不引入新组件库/框架。小程序完成在线出库作业、只读查询和账号/我的功能；**只登记作业结果，不确认库存、不扣库存、不改流水/审计之外的库存写链**。Web 是唯一确认实发并写库存、流水和审计的入口。P12-4 在本批解冻；真实 appid、环境与平台材料未提供前，相关的真实登录联调与真机验收明确标记阻塞，不用模拟登录冒充完成。

本批不新增计划变更、临时换规格或独立“未装”命令。计划及实发由 Web 维护；小程序依据当前订单与共享作业清单做本趟核对。

### 1.2 已确认决定 D1–D7

| 决定 | 生效内容 | 本批落点 / 限制 |
|---|---|---|
| **D1** | 解冻 **P12-4**：把小程序端 `wx.login`、OpenID 绑定/解绑、会话过期、退出纳入 P13-WX。 | 复用 P12-1 已有 `/api/v1/miniapp/login`、`/bind`、`/unbind` 与 059；新增账号/绑定状态读取合同。正式 AppID/环境/平台材料未提供 → 真实登录联调与真机验收**阻塞**，不以模拟登录替代。 |
| **D2** | **共享 work-list 是唯一在线作业记录来源**；不调用 PDA 专用 `facts`/`submit`；不新建独立“结束并回传”动作。 | 每次扫码或手选件重使用稳定 UUID `clientKey` 与 `Idempotency-Key`；重试保留原 key 与原正文；**相同 `clientKey` 对应不同正文必须冲突拒绝**；撤回/换包保留事件历史；结果未知先查 work-list 核对，不报告成功、不静默丢弃。只有逐项服务端登记/复核，没有独立提交回执对象；不确认实发、不扣库存。 |
| **D3** | 计划行明确指定的批号、等级是实际出库库存的限制；未指定某一项时该项不限制。留空不表示“只选未分批/只选未分级”，显式“只选未分批/未分级”不属于本批新增功能。**扫码/手输条码经服务端核实商品和订单行后可以作为装车预填记录；若条码数据没有批号、等级，不得从计划行复制这些值冒充实物信息，也不得视为已选定真实库存件重。Web 确认发货时必须选择实际件重库存，并按计划行已填写的批号/等级过滤候选和校验；找不到符合限制的实际库存时拒绝确认、保留记录并提示核对。** | 先入生效规格/决策台账；同步服务端候选、作业项保存、Web 确认与验收。WX-4 覆盖：批号/等级空、仅指定批号、仅指定等级、两项都指定、同重量不同批号/等级。当前代码/契约是精确相等且无实际桶字段，必须按本规格改造后才能宣称完成。 |
| **D4** | 未知、未映射或歧义条码不建立有效作业项，**不新增服务端待核对记录**；保留当前输入和可读失败原因供用户处理。 | 保存/恢复请求结果未知时按 D2 核对原作业记录；不造假重量、不把失败变成功/待上传。已存在事实/纠错待核对规则不变。 |
| **D5** | **保留** P13-WX 方案确定的出库作业、库存、入库只读、账号与“我的”范围，以及方案明确的文件能力；每项先核实真实接口/权限，缺接口列待补工作，不静默删除、不用模拟数据冒充。 | 入库只读与库存/桶读、独立条码资料查询等按本规格 §3 的待补接口清单补齐；“我的作业/回执”按 §4.2 定义真实来源与读取接口，不新造提交回执；**PDF/Excel 文件能力保留在范围，但 B9 接口稳定可用前阻塞**，不提供假预览/下载。 |
| **D6** | AppID 暂未提供；WX-0、页面结构与接口合同可继续；登录真机联调、iOS/Android 真机验收**阻塞**，待正式开发或体验环境后完成。 | `AppSecret` 只走受控服务端配置，不进小程序包/仓库/日志；当前 `touristappid` 仅本地模拟器开发。 |
| **D7** | 本期**不新增**计划变更、临时换规格或独立“未装”命令；计划及实发由 Web 维护；小程序依据当前订单/作业清单做本趟核对。 | 不使用 `plan-changes`、`end-pending`、`pending-items`、`newAttempt` 作为页面功能；不新增 `/submit` 或“完成并回传”；`newAttempt` 仅作为现有 work-session 接口参数保留，不作为完成/回传按钮。 |

### 1.3 工作分解（WX-0 已确认；WX-1…WX-6 已实现；WX-7 模拟器/完整 L3/真机验收未完成）

| 工作流 | 范围 | 主要依赖 / 交付 |
|---|---|---|
| **WX-0** 合同与规格 | 本规格、验收矩阵、决策台账、实施计划、接口/渠道/错误恢复合同 | **本轮交付**；docs-only。 |
| **WX-1** 账号与原生外壳 | P12-4 端侧 `wx.login`/OpenID 绑定/静默登录/解绑/过期回登录/退出；原生导航/tabBar；请求层与安全区 | P12-4 解冻；账号读取/绑定状态待补合同；真实登录联调与真机受 D6 阻塞 |
| **WX-2** 列表与详情 | 发货列表筛选/分页/同车分卡/搜索竞态；详情行选择、计划/估算/本趟/确认分字段 | 列表/详情字段与筛选扩展（见 §3.3）；估算字段当前缺失，列待补 |
| **WX-3** 扫码/手输 | 相机/完整码手输、`lineId` 显式、work-list 写入、撤回/换包、错误与未知结果恢复 | work-list 共用接口 + `clientKey`/`Idempotency-Key`；不碰 PDA facts |
| **WX-4** 选件重与共享桶 | D3 约束语义、候选实际桶、work-list 实际来源保存/校验、Web 确认与选择器同步 | 共享契约/API/Web 确认逻辑先在 P13-WX 任务合同落定；当前代码缺口按 §3.5 |
| **WX-5** 复核与只读页面 | 本趟复核（读 work-list）、库存只读、入库只读、独立条码资料查询、文件入口 | 库存/入库/查码/文件接口按 §3.4 核验/待补；文件阻塞于 B9 |
| **WX-6** 个人工作区 | 账号/角色/绑定状态、退出/解绑、我的作业/回执、分仓库存、最近查看 | 账号读取与作业历史接口待补（§4.2）；分仓库存复用库存只读；最近查看为本地状态 |
| **WX-7** 验证与验收 | 定向测试、preflight/build、模拟器 320×568/390×844、iOS/Android 真机验收 | 模拟器 ≠ 真机；真机 D6 阻塞；L3 在组级流程另行执行 |

### 1.4 必须守住的不变量

1. **work-list 唯一来源**：扫码/手输/选件重只写共享 `outbound_work_sessions/items/events` 及其审计；不写 `scan_facts`、不调用 `/scan/plans/:id/facts` 或 `/submit`、不伪造 `scanFactId` 或 PDA 离线队列。`source=miniapp` 由服务端按会话渠道落库。
2. **Web 唯一确认**：小程序只做作业结果/预填；不确认库存、不扣库存、不改已确认实发、不写库存流水或库存调整。Web 确认按当前库存事务校验并扣减；小程序动作前后库存/流水/已确认实发不变。
3. **幂等/恢复**：新动作一个稳定 UUID（建议同一值用作 `clientKey` 与 `Idempotency-Key`）；重试同 key 同正文；**相同 `clientKey` 不同正文必须冲突拒绝，不得返回旧项当成功**。未知结果先读 work-list 核对上下文，不显示已保存，不新造 key，不静默丢弃。撤回/替换保留原项轨迹。
4. **目录与条码**：完整条码原文（1–80、区分大小写、保留前导零、不截断/不归一/不前缀推断）；按当前单据货主当前发布目录校验；未找到/未映射/歧义/失效/错行/错商品不形成有效项，不自动换行/换品；未知码只保留本页输入和原因，不落服务端待核对记录（D4）。
5. **D3 桶语义**：实际桶必须来自当前单据仓库、货主、商品实际库存；明确指定的批号/等级精确匹配，未指定维度通配；留空不得当“只选未分批/未分级”；实际桶来源保存到作业项；Web 确认同一规则，最终按当前余额校验；读取候选不锁库存、不预留。**扫码/手输没有批号/等级来源时只按商品/行校验为预填，不得从计划行复制批号/等级当实物信息，也不得视为选定实际库存桶；Web 确认必须选择实际件重桶并按计划限制过滤/校验，不符合时拒绝确认、保留记录提示核对。**
6. **展示与数据**：**计划量、已登记作业量、尚未确认量、Web 确认实发必须用不同标签、各有来源（§1.6）；工作量只从有效 work-list 记录汇总；无可验证来源的估算不推算、不标成实际**。无值显示“待确认”，不补 0；`actualPackages`/`scanPackages` 不能当已登记作业量；待核对项单列且不计有效；界面不展示内部 UUID/数据库 ID/货主编码/库值/供应商；文案和状态走中文映射。
7. **账号/密钥**：`wx.login` code 一次性使用；OpenID 只存服务端 HMAC，不返回页面；AppSecret 只在受控服务端；不获取昵称/头像/手机号。
8. **仓库/验证**：只在 `codex/P13-WX` 独立 worktree 修改；不改四组工作区/候选分支/未提交文件；不自动 merge/push/应用迁移/部署；不继承 P24 FL-09 例外；不把开发完成、构建、模拟器当作真机/现场验收。

### 1.5 明确不做

- 不新建第二小程序、不换原生/Vant 栈、不引入新 UI 组件库/字体、不自绘微信导航/胶囊/custom tabBar。
- 不做离线目录、离线作业队列、PDA 同步/补传，不复制 PDA `scan_facts` 语义；不做计划变更/临时换规格/待归行/结束行/独立未装/结束作业次/独立“回传”动作（D7）。
- 不在端侧确认/扣库存、改主数据/盘点/报表/账户管理；不新增角色/权限点/RBAC/多租户/审批。
- 不实现 B9 打印配置/模板/报告；B9 文件接口稳定前不提供模拟 PDF/Excel；不修改或调用四组 B9/UI/计费分支。
- 不开放整本目录/manifest/管理/导出给小程序；不用旧全局 `/scan/catalog` 替代当前货主目录；不把未知码做成有效/造假重量。
- 不迁移历史单据、不重算已确认实发；不写预览/生产库；不自动 merge/push/应用迁移/部署。
- WX-0 不改产品代码、测试、迁移、部署配置；后续共享 API/契约/Web 确认改动必须按 P13-WX 任务合同单独评审并补测试。

### 1.6 数量字段标签、来源与展示口径（2026-12-19 复核确认）

以下标签必须分别显示，禁止互相借用或把一项标成另一项（LINK-UX-01 后按趟次/整单累计明确范围）：

| 标签 | 唯一来源 | 展示规则 |
|---|---|---|
| **计划量** | 出库计划行/订单的计划字段（`plannedPackages`、`plannedWeightGrams` 等） | 仅表示原计划；不标成已登记/实际；不据此推算估算。 |
| **已登记作业量** | 当前 `GET /outbound/:id/work-list` 的 `summary.packages/weightGrams`，即 `status='active'` 且 `reviewStatus≠pending` 的有效 items 汇总 | 工作量只从有效 work-list 记录汇总；不含 revoked/replaced/pendingReview，不含旧 `facts`/`scanPackages`；不得与计划量相加当实发。 |
| **尚未确认量** | 同单/行、同计量口径下，`max(有效已登记作业量 − Web 确认实发, 0)` 的展示差 | 仅作页面差额提示，不落库、不作为库存/确认依据；没有可靠两边来源或不能同口径对应时显示“待确认”，不推算；不得把计划量−已登记量或计划量−确认实发冒充此标签。 |
| **本趟确认实发（第 N 趟确认实发）** | 唯一来源：`GET /outbound/:id/work-list` 的 `confirmed` 块（matched=true 时同趟、同原行、唯一作业版本、有效更正后的 effective 值）；趟次取 `confirmed.tripNo`（若加性提供）否则同快照 `session.tripNo`，不得用活动趟/latestSession 猜历史确认趟 | 仅展示层明确对应趟次（如“第2趟确认实发”）；无活动趟但历史已确认仍按该会话 tripNo 标趟；`matched=false`/数量缺失显示“待确认”（标签仍“Web 确认实发”，不显示伪确趟次）；matched=true 但趟次缺失显示“确认实发（趟次待确认）”，不伪造；数值/匹配/差额算法不变（两趟各2件分别显示各自第1/2趟2，不改整单4）。 |
| **整单累计实发** | 现行只读列表服务端投影 `GET /miniapp/docs/outbound` 的 `actualPackages/actualWeightGrams`（`assembleOrders` 原确认累计投影，**未叠加更正**）；仅已确认/部分发货/短关显示；未来若需“累计有效实发（含更正）”另立字段合同 | 仅用于整单累计明示（docs 出库卡片“整单累计实发 …”）；不自行合计、不直接挪用未经核实原始 actual、不与本趟 confirmed 混用；未确认不显示 0；本批不在核心出库列表/详情新增并列累计指标。 |
| **估算数量** | 只有经确认、可验证的服务端估算字段才可显示 | **没有可验证来源时不推算、不显示数字、不标成实际或计划**；不得用库存均重、条码参考重量或计划量自算。当前 API 无 `estimated` 字段，页面显示“暂无可验证估算”/不展示，不把任何数字标成估算或实际。 |

## 2. 现有接口与渠道事实（WX-0 静态核对）

> 本轮核对的是 `4873d5b3` 上代码与契约，不是运行测试结论。统一信封 `{code,message,data,traceId}`；除注明公开外均需登录；`401 UNAUTHORIZED` 含过期/撤销/停用/epoch 不匹配。授权仅 `admin`/`operator`，业务读/工作清单无按人/数据范围。

| 能力 | 现有接口 | 当前允许渠道/权限 | 关键事实 |
|---|---|---|---|
| 账号密码登录（兼容） | `POST /auth/login` | 公开 | `channel=miniapp` 可领 Bearer；TTL 8h；限流 20/15min/IP；5 次失败锁定 15min；不构成 P12-4 完成 |
| 当前会话/退出 | `GET /auth/me`、`POST /auth/logout` | 已登录任意渠道 | `/auth/me` 仅 `username,channel,role`，无显示名/绑定状态/过期时间；logout 撤销当前会话 |
| OpenID 登录/绑定/解绑 | `POST /miniapp/login`、`POST /miniapp/bind`、`POST /miniapp/unbind` | login/bind 公开；unbind 仅 miniapp 登录态 | P12-1 已提供；code2Session 10s；`MINIAPP_BIND_REQUIRED`/`WECHAT_*`/冲突码已有；**端侧未接**；无 `Idempotency-Key` |
| 出库列表 | `GET /outbound` | 已登录任意渠道 | 只支持 `page,pageSize,status,keyword`（keyword 仅单号前缀）；列表项无 lines；无估值字段；无车号/客户/仓库/货主筛选 |
| 出库详情 | `GET /outbound/:id` | 已登录任意渠道 | 含 lines/facts/actual/scan；`actual*` 未确认时投影 0；无 `estimated*`；`facts/scan*` 不是本趟作业 |
| 共享作业清单 | `GET /outbound/:id/work-list`、`GET /outbound/:id/work-sessions/:sessionId`、`POST /outbound/:id/work-sessions`、`POST/DELETE/.../items`、`POST .../replace`、`POST .../save` | 已登录任意渠道；web 写需同源；pda/miniapp Bearer 可写 | 写入必带 `Idempotency-Key`（UUID）；`source` 由会话渠道落库；`session`/`items`/`events`/`summary`/`pendingReview` 已有；items 缺实际桶字段；`newAttempt=true` 只关闭当前次并开新次 |
| 件重桶候选 | `GET /outbound/:id/bucket-options` | 已登录任意渠道（OpenAPI `any`；当前无 miniapp 渠道测试） | 当前按计划行 batchId/grade **精确**过滤；返回的 batchNo/grade 取计划行；无写入/锁；见 §3.5 |
| Web 确认 | `POST /outbound/:id/confirm`、`/shipments` | 仅 web + 同源 | 当前 `validateBucketActuals` 按计划行 batchId/grade 精确相等；Web 选择器键仅件重。小程序禁止调用 |
| 库存（最小） | `GET /stock` | 已登录任意渠道 | 仅 `warehouseCode,productCode,packages,weightGrams`；无 owner/名称/双计量/时间/分页 |
| 库存桶（富字段） | `GET /stock/buckets` | **仅 web** | 有名称/owner/batch/grade/件重/件数/重量/asOf/分页；可为 P13-WX 最小开放只读候选 |
| 入库单 | `GET /inbound`、`GET /inbound/:id` | **仅 web** | 列表过滤仅 page/pageSize/keyword；写入/确认 web-only；若要“入库只读”需最小允许 miniapp GET |
| 当前货主目录查询 | `GET /catalog/lookup` 等 | **仅 web** | `/scan/catalog/manifest` 等对 miniapp 明确 403；`GET /scan/catalog` 任意渠道但只读旧全局目录，不能替代当前目录 |
| 已存在临时规格/待归行 | `GET/POST /outbound/:id/trips/:tripId/pending-items` | 在线任意渠道 | P24 已对 pda/miniapp 开放，但 D7 本期不新增/不使用 |
| PDA 旧扫码 | `POST /scan/plans/:id/facts`、`POST /scan/plans/:id/submit` | 仅 pda | **小程序禁止调用**；不写 `scan_facts`/不伪造 `scanFactId` |
| Web-only 写/管理 | `/outbound/:id/plan-changes`、`/trips`、`/confirm`、`/short-close`、`/review-marks*`、`/web/*`、`/audit`、`/accounts`、`/me/*` | 仅 web（含 admin 守卫） | 小程序禁止调用；计划/实发/审核由 Web 维护 |
| 文件 | `/outbound/:id/scan-records.xlsx`、`/web/exports/*` | 仅 web；B9 在 master 未合并 | 无正式 PDF/Excel 文件接口；文件能力按 D5 保留但阻塞至 B9 稳定 |

## 3. 更新版逐页面接口矩阵

状态标记：**可用**=现有接口/渠道可支持（仍需按页验收）；**需补**=当前无接口/字段或渠道不够，列 WX-0 待补；**阻塞**=依赖未满足；**禁止**=Web/PDA-only 或违规路径。

| 页面/能力 | 可用（当前） | 需补合同（实现前须先入 P13-WX 任务合同） | 禁止/阻塞 |
|---|---|---|---|
| 登录、绑定、解绑、过期、退出 | `/auth/login` 密码兼容、`/auth/me`、`/auth/logout`；P12-1 `/miniapp/login`、`/bind`、`/unbind` 服务端已存在 | P12-4 端侧流程（D1）；`GET /api/v1/miniapp/me` 账号/角色/显示名/绑定状态读取（无 OpenID/appid）；无 appid 时真实登录联调 | `/me/*` web-only；`touristappid` 不证明真实 `wx.login`；**真机登录阻塞**；不能用模拟登录替代 |
| 发货列表 | `GET /outbound` page/pageSize/status/keyword | 组合筛选（车号/收货方/货主/仓库，字段名/匹配口径与 Web 列表一致的子集，WX-2 任务合同固定）；搜索竞态/分页；同车分卡用当前返回字段；**估算字段缺失** | 不得用 `/web/lists/outbound`（web-only）；不得本地假筛选声称全量 |
| 发货详情 | `GET /outbound/:id` + `GET /outbound/:id/work-list` | 详情 rows 的计划/本趟/确认分字段；`actual*` 无值“待确认”；**开单估算字段（当前 API 无，登记 WX-2 待补）**；lineId/原行上下文 | `/shipments`、`/trips`、`/prefill` web-only；`facts/scan*` 不能当本趟 |
| 扫码/手输（有效项） | `POST /outbound/:id/work-sessions`、`POST .../items`、`GET work-list`、删除/替换/保存 | 服务端核实商品+行后可作装车预填；稳定 `clientKey`/`Idempotency-Key`、恢复状态机、同 clientKey 正文冲突校验（WX-3 合同，见 §5）；相机/键盘页面；**条码无批号/等级时不得复制计划行值当实物信息或视为已选实际桶** | **禁止** facts/submit、`scanFactId`、PDA 离线队列；未映射/歧义不得成功；不用目录 manifest；预填不等于实际库存/实发 |
| 选件重 | `GET /bucket-options` + work-list；现有只读候选可用但语义不足 | D3 全链：实际桶候选字段、作业项 `bucket` 输入、服务端实际桶校验/保存、`work-list` 展示、Web 确认/选择器同规则（WX-4 合同 §3.5） | 不能用客户端 `unitWeightGrams`/batch/grade 自报当有效桶；不得写库存；Web 确认仍唯一 |
| 本趟复核/回传口径 | `GET work-list` + `summary.pendingReview` + `events` | 复核页读取；逐项服务端回执即时展示；不新增提交接口；“我的作业/回执”见 §4.2 | 无 `/submit`、无 `newAttempt` 完成动作、无独立未装/结束作业次（D7） |
| 库存（只读） | `GET /stock` 最小聚合 | 首选最小允许 **`GET /stock/buckets`** 给已登录 miniapp（只读、字段/筛选/分页/asOf 复用；pda 仍 403、所有写/调整仍 web-only）；否则专用只读投影（WX-5 合同） | `/stock/by-source`、`/stock/journal`、`/stock/adjustments`、`/stock/bucket-adjustments` web-only |
| 库存条码资料/独立查询 | 无当前货主专用 miniapp 接口；`/scan/catalog` 仅旧全局 | 新最小只读候选 `GET /api/v1/miniapp/catalog-lookup?ownerCode=&barcode=`（必填 ownerCode；当前发布目录；仅显示字段；不返回内部 UUID/来源组键；不得列出整本目录；WX-5 合同） | `/catalog/lookup` web-only；`/scan/catalog/manifest` 等 miniapp 403；旧 `/scan/catalog` 禁用替代 |
| 入库只读 | 无（当前 web-only） | 最小允许 `GET /inbound`、`GET /inbound/:id` 给已登录 miniapp（保持 pda 403、写/确认 web-only/同源；补渠道和权限负向测试；WX-5 合同） | `POST /inbound`、`POST /inbound/:id/confirm` web-only；不提供导出 |
| 单据/文件 | 旧 xlsx 导出 web-only | 文件能力按 D5 保留，待 B9 接口稳定并与 B9 对接（PDF/Excel 生成/下载/预览/转发合同另补） | **阻塞**：B9 未合并且无正式文件接口；不提供假按钮/模拟预览/下载；不调用 B9 分支 |
| 我的 | `/auth/me`、`/auth/logout`、`/miniapp/unbind`（解冻后） | `GET /miniapp/me`；`GET /api/v1/miniapp/work-history`（§4.2）；分仓库存复用库存只读；最近查看为本地 `wx` 存储 | 不展示/收集昵称头像手机号；不显示 OpenID；`/me/*`、`/accounts` web-only |
| 我的作业/回执 | 无现成聚合接口；可用源 `outbound_work_sessions`、`outbound_work_items`、`outbound_work_events` | `GET /api/v1/miniapp/work-history` 只读、当前登录 miniapp 账号、分页、仅自己 `recorded_by` 的作业项；回执=同项服务端状态/时间/待核对原因；详情复用 `GET /outbound/:id/work-sessions/:sessionId` | 不新增“提交回执”表/独立提交动作；不展示他人或伪造记录 |
| 临时换规格/待归行 | P24 `pending-items` 在线接口已开放 | 无（D7 明确本期不新增/不使用） | 不建页面；不开放 assign/revoke（web-only） |
| 计划变更/未装/确认实发/审核关闭 | 无 miniapp 权限 | 无 | **禁止**：`plan-changes`、`end-pending`、`newAttempt` 完成语义、`confirm`、`short-close`、`review-marks` 等全在 Web |

### 3.1 已核实渠道守卫要点（实现时不得误放宽）

- `requireChannel('web')` 不仅检查会话渠道，还要求 Web 同源且拒绝 Authorization 头；新增“web 或 miniapp”只读守卫时必须保留 Web 的 Cookie 同源/不得带 Authorization 语义，并只对指定 GET 开放。
- `/miniapp/login|bind` 是无会话公开接口；`/miniapp/unbind` 仅 `miniapp` 会话。
- work-list 写入对三端共用，`endpointChannel` 只对 web 做同源校验；`source` 不能由请求体指定。
- 所有 `/web/*`、`/me/*`、`/accounts`、`/audit`、目录管理、库存调整/确认、计划/审核/任务写接口继续仅 Web/管理员；不得删除整个 `requireChannel` 来“开放给小程序”。

### 3.5 D3 件重桶与 Web 确认合同（待实现，先改契约/规格/测试）

### 3.5.1 约束语义

- 计划行 `batchId` 非空 → 实际桶 `batchId` 必须相同；计划行 `batchId` 为空/未填 → **该维度不限**（候选覆盖当前仓库、货主、商品下满足其他维度限制的全部正库存实桶，不按计划行 null-only 过滤）。
- 计划行 `grade` 去空白后非空 → 实际桶 `grade` 必须相同（按现有规范化口径）；计划行 `grade` 为空/未填 → **该维度不限**。
- 两维度独立；批次不限但等级指定时，仅按等级限制；实际桶“无批号→等级必为空”的数据不变量继续，不得构造无批次有等级记录。
- **只选未分批 / 只选未分级**：必须使用独立的显式约束表示；`null`/留空只表示“不限制”，不能表示“只选空值”。当前计划/契约没有该显式字段；**本批不把该能力算已实现/可用**。若需要，另立字段、计划编辑入口、迁移/契约/Web 确认与验收，不能从空白推断。
- **仅指定等级的真实计划行（P13WX-11，2026-12-19 实现；编号经 P13WX-13 调整为 065）**：原 042 仅限制出库明细表“无批不得有等级”；为实现 D3“批次不限、仅等级限制”，迁移 **065_outbound_line_grade_only**（原 063 改名，见 §9.7）只放宽 `outbound_lines` 约束（inbound_lines 仍保持等级依附批次）。出库计划创建/编辑/plan-changes 以 `allowGradeWithoutBatch` 允许 `batchId=null, grade=非空`，Web 出库计划表单对应允许未选批次时选等级；入库仍禁止。实际库存桶/工作项/Web 确认仍按“实际无批号=无等级”的数据不变量；不得把此变更外推到库存桶、盘点、例外包或入库实际行。

### 3.5.2 服务端候选（`GET /outbound/:id/bucket-options`）

- 仅对 `measureMode='piece_weight'` 行返回候选；`package_tonne` 行保持空桶列表。
- 读当前 `stock_buckets`：`is_shadow=0`、`pieces>0`，`warehouseCode=订单仓库`、`ownerCode=订单货主`、商品匹配（`productId`/商品）；在上述约束后按实际桶返回。
- 每个 `buckets[]` 必须使用**实际桶**的 `batchId`、`batchNo`（从 `product_batches` 取）、`grade`、`pieceWeightGrams`、`pieces`、`weightGrams`；`id` 唯一标识“lineId + 实际 batchId + 实际 grade + pieceWeightGrams”（不得再使用计划行 batchNo/grade 冒充）；行级 `batchId/batchNo/grade` 保留为计划限制信息，可在界面与约束说明中使用。
- 纯只读，不锁库存、不预留；读取结果不是库存承诺。
- 读权限保持已有登录渠道；补 miniapp Bearer 测试。

### 3.5.3 作业项保存（`POST .../work-sessions/:sessionId/items`，及 replace/save 内的 item）

- `workListItemInputSchema` 增加仅用于 `entryMethod='select'`、`barcode=null` 的实际桶输入对象（建议命名 `bucket`）：`batchId(UUID|null)`、`grade(string|null)`、`pieceWeightGrams(正整数且 100g 倍数)`；与现有 `pieceCount` 搭配。`unitWeightGrams` 必须与该实际桶件重一致；有 barcode 的扫码/手输不得带 `bucket`。
- 服务端在写事务中按当前库存重验：桶属于当前订单仓库/货主/商品；`is_shadow=0` 且仍有可用件数（>0）；实际 `batchId/grade/pieceWeightGrams` 满足 D3 计划约束；计划行存在/开放/属于本单。校验失败不写有效项，返回明确 422/409（具体码由 WX-4 合同固定并补测试）。
- 成功时把**实际桶来源**写入现有 `outbound_work_items.batch_id/batch_no/grade`（`batchNo` 从批次表取，不信任客户端），`unit_weight_grams`/`piece_count` 与真实桶一致；读取时 `workListLine` 仍表示计划限制，`workListItem` 字段表示实际来源；元素/历史事件保留。若现有列无法完整保留所需语义，再报最小迁移，不在 WX-0 预写迁移。
- 同一 `clientKey` 同正文幂等；不同正文必须判冲突（§5），不能仅凭 clientKey 返回旧项当成功；撤回/换包保留原项与替换关系。
- 不验证库存可扣减并扣减；库存仍只由 Web 确认事务扣减，Web 确认按当前余额重验。

### 3.5.4 Web 确认同步

- `validateBucketActuals` 改为按 D3 的“明确维度相等、未指定维度不限”逐桶校验；校验桶与计划行/仓库/货主/商品/实际件重/件数，仍拒绝重复桶、缺桶、超实发/不一致等；`bucketChangesFor` 继续按实际桶键扣减。
- Web `bucket-picker`/表单：展示每个候选桶自己的批号/等级/件重；`bucketPieces` 表单键不能再仅用 `pieceWeightGrams`（跨批同重会碰撞），必须用稳定完整桶键（如 `bucket.id` 或 `batchId|grade|pieceWeight`）；提交的 `buckets` 分配取实际桶 batchId/grade，不得取行级 `options.batchId/grade`；下方合计/差异/错误全部用新键。
- Web 确认规则与小程序同源：不能只改服务端候选而让 Web UI 仍按行级标签/件重提交，也不能只改小程序 UI。
- 验收补齐：计划批号/等级空→全桶、只指定批号→该批全等级、只指定等级→该等级全批、both 指定精确、同重不同批/等级分列、只选空值不得由留空推断、Web 确认正/负向、库存/流水确认前零变化、确认后按实际桶扣减。

### 3.5.5 扫码/手输的预填与批号/等级（2026-12-19 复核确认）

- 扫码/手输经服务端核实商品与选中订单行后，可以作为**装车预填记录**写入有效 work-list（产品/行/目录校验仍必须通过；未知/未映射/歧义按 D4 拒绝）。
- 当前目录/条码数据没有批号、等级字段；**不得把计划行的 batchId/batchNo/grade 复制到 work item 冒充“实物”批号/等级，也不得把扫码/手输记录视为已选定实际件重库桶**。条码类工作项的实际批次/等级/桶来源无可靠数据时保持空（`null`），不能显示成已确认的实物信息；仍可按目录参考重量作为预填（仅参考/预填，不证明库存桶）。
- **Web 确认发货时必须选择实际件重库存**：按计划行已填写的批号/等级过滤候选并校验；计划未指定维度不限（同 §3.5.1）；找不到符合限制的实际库存时拒绝确认，保留原记录并提示核对，不得将预填记录直接当实发。
- 选件重的实际桶路径（§3.5.2–3.5.4）继续按实际库存桶校验并写入实际来源；扫码/手输预填与选件重来源不得混淆。
- WX-4 合同/验收必须覆盖：批号/等级均为空、仅指定批号、仅指定等级、两项都指定，以及同重量不同批号/等级。显式“只选未分批/只选未分级”不属于本批新增功能，不以留空实现。

## 4. 账号、我的与文件（D1/D5）

### 4.1 P12-4 账号与会话

- 已有服务端接口：`POST /api/v1/miniapp/login`（body `code`）、`POST /api/v1/miniapp/bind`（`code,username,password`）、`POST /api/v1/miniapp/unbind`（miniapp 会话）；TTL 8h；错误码 `MINIAPP_BIND_REQUIRED`、`WECHAT_ALREADY_BOUND`、`ACCOUNT_ALREADY_BOUND`、`WECHAT_CODE_INVALID`、`WECHAT_NOT_CONFIGURED`、`WECHAT_UNAVAILABLE`、`ACCOUNT_DISABLED`、`SCHEMA_NOT_MIGRATED`（409）、`RATE_LIMITED` 等。`code2Session` 10 秒超时，AppSecret 只在服务端环境。
- 端侧状态机（WX-1 实现）：启动 `wx.login()` 取 code → `POST /miniapp/login`；200 存 token 进应用；409 `MINIAPP_BIND_REQUIRED` 显示用户名/密码首次绑定 → 重新取 code → `POST /miniapp/bind`；`WECHAT_CODE_INVALID` 重新取 code（不重用旧 code）；503 显示不可用，不模拟成功；绑定/停用/重置导致 401 时清会话并重新走登录/提示，不保留失效 token；解绑入口二次确认调 `/miniapp/unbind`，只撤销绑定与 miniapp 会话，不影响 Web/PDA；退出调 `/auth/logout`，不等同解绑。
- 会话 8h 过期由服务端判定（无 refresh）；401 时端侧尝试用 `wx.login` 重新登录，未绑定则回绑定页；已停用显示中文原因。`/auth/login` 既有密码兼容保留但不计作 P12-4 完成；正常 UI 不再靠密码绕过绑定。
- **待补只读接口** `GET /api/v1/miniapp/me`（仅 `miniapp` 登录态）：建议返回 `username, displayName, role, miniappBound, miniappLastLoginAt`（不返回 OpenID/appid/token）；来源 `owner` + 当前账号 active `account_wechat_binding`。当前 `GET /auth/me` 只有 `username,channel,role`，不足以满足“绑定状态”展示；若后续选择扩展 `/auth/me`，须保持既有字段兼容并同步 OpenAPI/测试。`displayName` 可空显示用户名。

### 4.2 “我的作业/回执”的真实来源与待补接口

- **实际来源**：只显示当前登录账号自己的 work-list 记录，以现有 `outbound_work_items` 的 `recorded_by=当前账号` 为唯一列表来源（`source`, `status`, `review` 标记关联）；`outbound_work_sessions`/`outbound_work_events` 只用于取得所属作业次、订单上下文与服务端状态/时间，不因 `created_by` 而显示他人登记的项，不增加可查询其他账号的参数。不新增“提交/回执”事实表，不读 `scan_submissions`。
- **待补只读接口** `GET /api/v1/miniapp/work-history?page=&pageSize=`（仅 miniapp 登录态；当前账号；GET 无幂等要求）：分页返回当前账号 `recorded_by` 的作业项回执视图（可按订单/作业次分组由客户端渲染），字段至少包括 `orderId/orderNo/orderStatus/ownerName/warehouseCode/customerName`、`sessionId/tripNo/attemptNo/sessionStatus`、`lineId/lineNo/productName/productModel/barcode/pieceCount/weightGrams/batchNo/grade/pieceWeightGrams`、`source/entryMethod`、`status(active/revoked/replaced)`、`reviewStatus/reviewReasons`、`recordedAt/endedAt`、`clientKey`（仅用于恢复/关联，不显示）。不回显内部 UUID 文本到界面。具体 schema 在 WX-6 合同固定并补 API/权限/分页测试。
- **回执语义**：D2 无独立“提交回执”对象；逐项写响应 `WorkListWriteResult` 是即时应答，持久回执=同一 work-item 的服务端状态与时间；`GET /outbound/:id/work-sessions/:sessionId` 可查看完整本趟清单。不显示“已回传/已确认出库”等不实状态，不把服务端已收到写成 Web 已确认实发。
- “分仓库存”复用 WX-5 的库存只读接口；“最近查看”只存本机 `wx` storage 的订单 ID/时间，取 server 最新数据后再显示，不形成服务端业务记录，也不伪造过期数据。若最近查看引用的单据被删/无权，显示无数据并移除。
- 账号/角色/绑定/退出/解绑见 §4.1；解绑与退出分开。

### 4.3 文件能力（D5）

- 保留方案中的 PDF/Excel 预览转发目标；**当前 master 无正式 B9 文件接口**，仅 Web-only 的旧 `scan-records.xlsx`/`/web/exports`。因此 P13-WX 文件能力为**阻塞**：不展示可点击的假文件按钮，不用 HTML 模拟、不在小程序本地生成冒充正式 PDF/Excel、不调用或复制 `codex/b9-print` 工作区/分支。
- B9 接口进入稳定可用状态后，另立 P13-WX 文件对接任务合同：核实生成/下载/权限/渠道/时限/临时文件/`wx.openDocument`/`wx.shareFileMessage` 流程和失败反馈，再补契约/测试/验收；本规格不虚构 B9 端点或字段。
- 验收记录必须写“未实现/阻塞”，不能算通过；不得删掉该范围而改称已完成。

## 5. 写接口幂等、错误与结果未知恢复合同

### 5.1 请求身份与幂等

- 每个**新动作**（一次新增作业项、一次撤回、一次替换、一次新建作业次等）生成一个稳定 UUID。WX-3/WX-4 客户端建议同一 UUID 用作请求体 `clientKey`（新增项）与请求头 `Idempotency-Key`；所有写接口（`POST work-sessions`、`POST items`、`DELETE item`、`POST replace`、`POST save`）必须带 `Idempotency-Key`（服务器强制 UUID）。重试/恢复必须复用原 key 与原正文（含顺序化 JSON 字段值不变），不得新造 key。
- 服务端 `Idempotency-Key` 作用域 `scope:actor:key`（用户名隔离，不区分渠道）；同键同正文返回原结果（含当时 list 快照）；**同键不同正文 409 `IDEMPOTENCY_CONFLICT`**；缺/非法 key 422。
- `clientKey` 用于按订单/会话找回作业项；当前服务端仅按 `order_id+client_key` 查找，存在即 `duplicate`/`not_active`，**不校验正文一致**。P13-WX 合同要求：同 clientKey 对应正文不一致必须返回冲突（不得当作成功），并在小程序恢复路径中先比对 `orderId/sessionId/lineId/barcode/entryMethod/pieceCount/unitWeightGrams`（以及 D3 的 `bucket`）后再判断“已收到”；服务端与客户端校验都需进入 WX-3 任务合同和测试。
- `scanFactId` 在 miniapp 请求中固定 `null`；不要为了“兼容”生成或引用任何 PDA fact ID。`source` 由服务端会话写入。
- 同条码在本单已有 active 项→`PACKAGE_ALREADY_COUNTED`（422，带原行号）；跨订单/待归行/旧 fact 的 active 占用 → 409；`PACKAGE_CLAIM_BUSY`→409（命名锁约 5 秒未取到，按临时冲突处理，先核对/稍后重试，不当作已保存）。

### 5.2 结果未知的恢复步骤（必须按序）

1. **结果未知**：网络失败、客户端 15 秒超时（可统一调整常量但记录）、或 HTTP 500 且 code=`TRANSACTION_OUTCOME_UNKNOWN` 时，不报告成功，不删原输入；保存该动作的原 `orderId/sessionId/lineId/body/clientKey/Idempotency-Key`（仅当前待确认动作，不建离线队列）。
2. **先查**：`GET /outbound/:id/work-list?sessionId=...`（若 sessionId 未知，先查当前 work-list 或按服务端 response 获得）；在 `items`（含 revoked/replaced）中按 `clientKey` 查找并核对上下文。若匹配 active：显示“服务端已收到/已登记”，清除未确认态；若为 revoked/replaced：按历史显示，不复活；若不存在：进入第 3 步。
3. **原请求重试**：使用原 `Idempotency-Key` + 原正文重试（不再生成新 key/新 clientKey）；服务端按幂等命令或 clientKey 返回原结果/幂等重放。若幂等响应返回旧 `list` 快照，随后重新 GET 当前 work-list 以显示最新状态。
4. 对撤回/替换/保存：同样先读 work-list 核对目标状态（revoked/replaced、替换关联、version/operations）再决定原 key 重试；不能重复提交新 key。对 work-session 创建：同 key/body 重试；若已提交则服务端返回原结果，如该次会话已关闭，再 GET 当前 work-list 按最新会话处理。
5. **不**在结果未知时显示“已保存/已上传/成功”；**不**静默丢弃原动作或自动换新 key；**不**把仅本机记录显示为服务端已确认。此恢复仅限当前请求身份，不延伸为离线业务队列。

### 5.3 错误码与端侧处理（当前/目标合同）

| 错误/状态 | 端侧处理 |
|---|---|
| 401 `UNAUTHORIZED`（过期/撤销/停用/epoch） | 清本地 token；走 D1 重新登录/绑定；写请求未获授权不显示成功；重新登录后可按原 key 重试（若未获授权则未执行） |
| 403 `CLIENT_NOT_ALLOWED` / `ROLE_NOT_ALLOWED` / `ORIGIN_NOT_ALLOWED` | 显示无权限/该端不可用；不重试绕道；不调用 web-only 接口 |
| 409 `IDEMPOTENCY_CONFLICT` | 同 key 不同正文；保留原输入，提示冲突/刷新；不换 key 冒充重试；按 §5.2 核对 |
| 422 `VALIDATION_ERROR` / `LINE_NOT_IN_ORDER` / `LINE_PRODUCT_MISMATCH` / `PRODUCT_MISMATCH` | 保留当前行/输入与可读中文原因；刷新当前订单/改选正确行；不写成功 |
| 422 `UNKNOWN_BARCODE` / `CATALOG_SCAN_UNMAPPED` / `CATALOG_SCAN_AMBIGUOUS` / `BARCODE_OTHER_OWNER` / `OWNER_MISMATCH` / `CATALOG_MAPPING_TARGET_INVALID` / `LINE_PRODUCT_MISMATCH` | D4：保留该码与原因供重输/清除；不建有效项、不落服务端待核对；不自动换行/换品 |
| 422 `BUCKET_NOT_ALLOWED` / 其他桶校验错误 | 选件重不成立；保留页面提示，刷新候选/改选；不写有效项、不假装有效 |
| 409 `PACKAGE_ALREADY_COUNTED` / `PLAN_CLOSED` / `TRIP_NOT_OPEN` / `LINE_ALREADY_CLOSED` / `WORK_LIST_CONFLICT` / `ITEM_NOT_ACTIVE` | 展示中文原因与原单/原行信息；刷新当前订单/清单后由操作者决定；不自动换行、不新建 key 重复提交 |
| 409 `PACKAGE_CLAIM_BUSY` | 临时冲突；先核对 work-list，必要时稍后同 key/原正文重试；不直接连续点击 |
| 429 `RATE_LIMITED` / `ACCOUNT_LOCKED` | 显示等待（`Retry-After`/`retryAfterSeconds`），不自动连续重试；账号锁定按提示等待 |
| 500 `TRANSACTION_OUTCOME_UNKNOWN` | 按 §5.2 未知结果流程；不能当断定为未执行 |
| 500 其他 `INTERNAL_ERROR` / 503 `WECHAT_UNAVAILABLE` / `WECHAT_NOT_CONFIGURED` / `SCHEMA_NOT_MIGRATED` | 显示可读原因/稍后重试；写请求不是已成功；微信未配置/旧库不 pretend 已登录/已可用 |
| 网络中断/超时 | 同 §5.2；静态文案“结果未确认”；不显示离线保存成功 |

- 服务端**无**通用业务 HTTP 超时/取消；微信 `code2Session` 有 10 秒超时；`PACKAGE_CLAIM_BUSY` 约 5 秒命名锁。客户端现有 `utils/request.js` 是 15 秒且无取消/请求序号；WX-1/WX-3 需统一常量、取消/序号与错误映射，但不能把客户端超时解释为服务端未执行。
- HTTP 4xx 表示请求未被接受（事务不生效）可用明确原因；写入后响应丢失/500 未知必须恢复。错误响应保留 `code` 供逻辑分支、`message` 展示中文；`traceId` 只用于支持排查，不展示内部值。

## 6. 待补接口总表（D5，缺一项不得静默删除）

| # | 接口/字段 | 目的 | 状态/目标 |
|---|---|---|---|
| G1 | `GET /api/v1/miniapp/me` | 账号、显示名、角色、绑定状态 | 新增只读；miniapp 登录态；不返回 OpenID/appid/token |
| G2 | `GET /api/v1/miniapp/work-history?page=&pageSize=` | 我的作业/回执（当前账号 `recorded_by` 的作业项） | 新增只读；分页；源见 §4.2；不新增回执表 |
| G3 | `GET /stock/buckets` 允许 miniapp 只读 | 库存页面（名称/owner/批次/等级/件重/件数/asOf） | 渠道扩展，只读；Web 原行为保留；pda 仍 403；所有库存写接口仍 web-only |
| G4 | `GET /inbound`、`GET /inbound/:id` 允许 miniapp 只读 | 入库单只读 | 渠道扩展；pda 仍 403；写/确认仍 web-only；补权限/渠道负向测试 |
| G5 | `GET /api/v1/miniapp/catalog-lookup?ownerCode=&barcode=` | 独立条码资料查询（当前货主当前目录单码） | 新增只读投影；必填 ownerCode；不返回内部 UUID/来源组键；不开放整本目录/manifest/管理/导出 |
| G6 | D3 候选/作业项/Web 确认字段与规则 | 实际桶约束/来源/确认一致 | 改共享契约/API/Web 确认与选择器；先入 P13-WX 任务合同，按 §3.5 |
| G7 | 列表筛选与数量字段 | 车号/收货方/货主/仓库组合；计划量/已登记作业量/尚未确认量/Web 确认实发标签来源 | `GET /outbound` 加性筛选；**估算无经确认服务端来源时不推算、不显示数字、不标成实际**；不把计划量或 work-list 量当估算/实发。若将来提供经确认的估算字段，另标“估算”并给来源（见 §1.6） |
| G8 | PDF/Excel 预览转发 | 方案中的文件能力 | **阻塞**于 B9 稳定文件接口；不提供模拟；另立合同 |
| G9 | `newAttempt`/计划变更/临时换规格/未装 | 无 | **D7 不做/不新增**；微信只按当前订单/清单核对 |

## 7. 验收与测试（详见 P13_WX_ACCEPTANCE）

- WX-0 只改 docs；无产品代码、测试、迁移、部署配置改动，未跑小程序/真机/生产验收。
- 后续 WX-1…WX-7 子批只做 L0/L1/L2 定向前置；全量 `npm run test`/完整 `test:e2e` 只在 P13-WX 最终候选按独立组级治理执行，主/目录分别记录，不能拿 P24 FL-09 例外当免测。
- 定向 API/契约测试至少覆盖：miniapp Bearer 下的列表/详情/work-list 新增/读取/撤回/替换/保存/桶候选/库存/入库/查码；§5 各错误与未知结果恢复；§3.5 的 D3 正/负向与 Web 确认；库存/流水/确认实发前后指纹不变。现有 miniapp 集成测试仅登录/列表/详情，work-list/bucket 的 miniapp 测试是新增项。
- 微信开发者工具模拟器：**320×568** 与 **390×844**；状态矩阵（首屏/加载/空/错/刷新/分页/会话过期/相机取消/软键盘/未知结果/重复）截图存 `.local/evidence/p13-wx/simulator/`，记录工具版本/基础库/appid/API 环境。模拟器只证明模拟器证据。
- 真机（iOS/Android）：真实 appid+体验/开发环境+HTTPS 合法域名+隐私/相机材料+账号+机型；验证相机/连续扫/手输/软键盘/安全区/前后台/会话过期/文件（B9 可用后）。**D6 未提供前阻塞，不写通过。**
- 证据只落 P13-WX 的 `.local/evidence/p13-wx/**` 与 `.local/p13-wx-test-ledger.md`；不进四组候选/L3 证据。

## 8. 变更记录

- 2026-12-19 WX-0：按用户 D1–D7 新增本规格；同步 `DECISION_LOG` P13WX-1…P13WX-9、`P13_WX_ACCEPTANCE`、`IMPLEMENTATION_PLAN`、`DEVICE_ENDPOINT_SPEC`/`OUTBOUND_FACT_SPEC` 等规格注记、`TEAM_TEST_GOVERNANCE` §31；只改 docs，未改产品/测试/迁移/部署，未合并/推送。
- 2026-12-19 WX-0 复核：用户确认《本批理解》并补充 **P13WX-10**：扫码/手输预填不复制计划行批号/等级；Web 确认必须选择实际件重库存并按计划限制校验；`clientKey` 正文冲突拒绝；数量字段标签/来源（§1.6）与无可验证估算不推算；WX-4 覆盖空/仅批/仅级/两者/同重不同批级。已同步本规格、`P13_WX_ACCEPTANCE`、`DECISION_LOG`、`DEVICE_ENDPOINT_SPEC`、`OUTBOUND_FACT_SPEC`、`IMPLEMENTATION_PLAN`。

## 9. 2026-12-19 复核整改（R3；P13WX-12/13）

本节按 `.local/evidence/p13-wx-advice/reassessment.md` 补充/细化原合同；与 §1.6 冲突处以本节为准。

### 9.1 数量必须同趟、同原行、同作业版本对应

- **来源**：`GET /api/v1/outbound/:id/work-list` 的响应增加 **加性** 服务端确认块（建议名 `confirmed`；以最终契约为准）：包含 `matched`、订单级 `packages`/`weightGrams`（可空）、行级 `lines[{lineId,packages,weightGrams}]`（可空）。该块由服务端在同一次只读快照内计算，**只能读取有效更正后的 corrections.effective**，不得使用原始 `outbound_lines.actual_*` / 原始发货投影。
- **可靠对应条件**：当前 `session.tripId` 非空、对应趟已确认（有该 `tripId` 的确认发货）、`session.status='closed'`，且该趟的作业版本可唯一归因（该趟只有一个工作会话，避免多次作业次/多版本混算）；按 `originalLineId`/`lineId` 对应原行。任一条件不满足 → `matched=false`、订单级与行级确认数量为 `null`（不是 0）。不得用当前活动趟/整单累计/计划量/估算替代。
- **展示**：`Web 确认实发` 由该确认块派生，必须按同源趟次显示为“第N趟确认实发”（LINK-UX-01；无活动趟仍用历史已确认会话/`confirmed.tripNo`；`matched=false` 或数量缺失显示“待确认”；matched=true 但趟次缺失显示“确认实发（趟次待确认）”，不伪造）；整单累计（docs 列表）另标“整单累计实发”，来源为只读 docs 列表服务端实际确认累计投影（**未叠加更正**；不属同趟 confirmed，不自行合计、不与本趟指标混用），不得写成某趟 confirmed；整单有效更正口径如需展示须另立字段合同；数值、匹配与差额算法不变。`尚未确认量` = 仅当 `registered` 与 `actual` 都来自可匹配的同一范围时 `max(registered−actual,0)`，否则显示“待确认”。`已登记作业量` 仍只取当前有效 work-list `summary`/该行有效项合计。clamp 到 0 只有在同范围已核实后才是合法展示差，不能用来掩盖不匹配。
- **必须覆盖**：第一趟后第二趟（确认数量不得冲减第二趟）、实发更正（有效值覆盖原始值）、撤销/offset 更正（有效值归零或回退）、整单短关（已有确认仍按有效值；未确认余量不能当已确认）；以及不可可靠对应（无活动/已确认趟、多作业版本、旧数据）显示待确认。API、Web/miniapp 纯函数与数据测试均须有证据。

### 9.2 库存双层查询（包吨 + 件重）

- 当前 `/stock/buckets` 只覆盖件重实桶（`stock_buckets is_shadow=0`），不足以代表全部实际库存。P13-WX 新增最小 readonly 双层库存查询（建议 `GET /api/v1/miniapp/stock`；允许现有 stock 读投影复用，不开放任何库存写链）：同时返回**聚合层（按包/吨 `stock`）**与**件重实桶层（`stock_buckets`）**，可按货主/仓库/商品/关键词筛选与分页；两层的单位/来源清晰分开，服务端给出来源标识或分列数组，不把两层混成同一行相加，也不漏掉只有包吨库存的货主/商品。
- 页面/响应必须给服务端口径的汇总与行集，避免前端自行重算；同商品同时有聚合层与实桶层时，两类真实来源都要显示且身份不混淆（不重复计算同一来源；两层合计按业务口径明确）。测试至少覆盖：仅包吨、仅件重、同商品两类并存；按货主、仓库、商品及筛选后的总数与行数一致；影子桶/零库存按现有 Web 库存口径处理；miniapp 只读、pda/web 权限边界不回归。

### 9.3 现场辨单上下文与原趟保护

- `work-list` 响应增加辨识字段（加性）：仓库名称、当前趟车号（如 `order.warehouseName`、`session.tripVehicleNo`，最终字段以合同为准）、已有收货方/货主/原行；页面（扫码、手输、选件重、复核）持续显示**收货方、车号、货主、仓库、趟号与原行**；不显示内部货主/仓库编码/UUID。
- 客户端入页时先取得服务端当前工作会话/趟身份并冻结：后续该页面的新增/撤回/替换/保存必须使用同一 `sessionId` 与原 `tripId`/原趟车号，不因提交而重新 `ensureSession` 挂到新的活动趟。写请求携带服务端可校验的 expected trip/trip车号 guard（加性字段，具体命名以契约为准；旧登录/旧测试兼容规则见实现合同）。服务端在写事务中检查预期趟/车号与当前活动趟一致；若 Web 换车、换趟、确认上一趟或取消，返回 409 可读错误，不创建/修改作业项；客户端刷新上下文并提示操作者重新确认，不静默转换原请求。
- 结果未知的待确认请求保留原 `sessionId`、`tripId`、期望车号、`clientKey`、正文与 `Idempotency-Key`；重试原样发送，服务端若上下文已变必须拒绝并保留待确认；恢复核对不得用新趟数据冒充原请求已成功。
- **409 后显式重新确认（R3-V-F02 补）**：原账号只有在完成原 pending 的安全核对/解除后，才可按 `context.activeTrip` 重新读取当前现场；若活动趟存在而最新 session 缺失、closed/cancelled 或不属于该 activeTrip（或车号/趟号不同），客户端必须用当前 activeTrip 的 guard 受控 `POST /work-sessions` 建/取新趟 session，成功后冻结新 session/tripId/tripNo/tripVehicleNo，后续写只使用新 session 与新 guard；不得再次冻结旧 closed/cancelled session。最新现场展示（latestSite）必须优先取 `context.activeTrip` 的趟号/车号，与 `describeContextChange` 文案同源；无 activeTrip 时显示“当前没有活动趟/车号待确认”并禁止提交。原旧 pending 不得被用来写新趟。

### 9.4 未知结果提示可隐藏，但恢复身份不可丢

- 待确认请求仍是全局唯一一笔（不是离线业务队列）：保留原 UUID/`clientKey`、请求正文、`Idempotency-Key`、账号（`actorUsername`）和原上下文；跨页面、应用重启/存储持久化后仍可恢复。
- “关闭/隐藏未确认提示”只能设置隐藏标记，不得删除待确认记录；其他账号不得隐藏/清理原账号记录，也不能用其重试/核对；原账号重新登录后必须能看到恢复入口（复核页/全局入口）并重新打开。乱序/异常不得让隐藏标记导致其他逻辑把唯一记录清除。
- 只有服务端可核对为已解决（成功/已存在/明确冲突终态等原规格状态机）后，才由原账号触发的清理删除；持续断网时隐藏仍保留记录并可重新打开核对。补跨重启、账号切换、持续断网、隐藏后恢复的持久化/单元/页面测试。
- **409 零写入的安全解除（R3-V-F01 补）**：若写/重试收到服务端明确 409 `WORK_TRIP_CHANGED`（校验在写前，零写入），原账号可经二次确认显式解除原请求，但必须同时满足：①先读原 `sessionId` 的 work-list，确认原请求对应 clientKey/动作未被接受、无 not_active 历史、无冲突；若发现已成功/历史/冲突走既有恢复状态机，不得当未执行；②读当前 `context`，确认旧 `expectedTripId`/`expectedTripVehicleNo` 已不可能匹配当前活动趟（activeTrip 不存在，或 id/车号不同，或原 session 已 closed/confirmed/cancelled）；③当前账号=原 `actorUsername` 且 idempotencyKey 相同；④读失败/超时/500/仍匹配/缺少 guard 或上下文/不确定一律保留 pending 并提示，不解除。解除是显式动作，不是隐藏，不是自动清除；其他账号不能解除/隐藏/重试/核对。`createSession` 若无法证明未创建（如缺 guard 或仍存在 session）不解除，返回可读的保留原因，不假成功。

### 9.5 更正页面实际批号与更正回原桶

- 更正摘要/桶候选取稳定业务批号 `batchNo`（`CorrectionSummary` 的桶/发货行 buckets 加性字段；从 `product_batches` 取，不回显 UUID）。同件重、同等级、不同 batchId 的桶必须显示不同实际批号，不能只显示“已分批”。无批次显示“未分批”（实际桶无批=无等级）；批号缺失的旧数据明确显示不可辨状态而不是伪造。
- 更正视图、摘要、表单 name/rowKey、提交均以完整桶键（batchId+grade+pieceWeight）关联，只更正其中一桶时其他桶不变；提交与库存流水/桶余额回到原批次原等级原件重桶，并有可见断言与数据库核对。关闭 L-R2-02 的可见风险（不再归为仅 aria 细节）。

### 9.6 已发布目录的货主候选

- 独立条码资料查询页必须有只读货主候选入口，来源为**已发布目录的货主**（货主名称显示；可包含尚无库存/出库单的货主），可用 `GET /api/v1/miniapp/catalog-owners`（建议名）等最小只读接口；不要求先扫描库存/出库，不伪造名录，不开放整本目录/内部 UUID。至少验证只有已发布目录、无库存且无出库记录的货主可选择并查到其目录单码；无已发布目录的货主按合同不进入该候选。其余发货/库存筛选的既有候选加载方式保留；不再把此安全可用性缺口仅登记为 low。

### 9.7 迁移编号、发布顺序与集成基线（P13WX-13）

- 共同基线 `master@4873d5b3`；四组已知：`codex/b9-print` 含 `063_print`，`codex/billing` 含 `063_print` + `064_billing`（观察头 `4cae85d2` / `e0db23c2` + 主工作区 billing），`codex/ui-consistency` 到 062。不得改四组候选、不得重排已应用迁移。
- P13-WX 未应用旧 063 **改名唯一为 `065_outbound_line_grade_only`**（各本地分支当时无 065+）；`063_print`/`064_billing` 留给四组。同步 rename up/down、helper id、migrate 注册、所有守卫/迁移链/测试/规格/验收/证据；独立测试库做 up/down/再 up、旧库 409/不适用边界。当前分支仍在 4873d5b3 上执行独立 L2（迁移链可出现 063/064 预留缺口，这是集成前状态，不是迁移缺失 bug）。
- 预定发布顺序：四组统一候选（含 063_print + 064_billing）先合入 master → 形成含两者的集成基线 → P13-WX 最终候选 rebase/整合到该基线并使用 065 → 在整合树重新做迁移/L2/最终 L3。旧基线 L3/L2 不能宣称验证四组合入后的集成树。

### 9.8 R3 验证要求（不替代最终 L3）

- 整改后新 SHA：完整 L0 `npm run check:preflight`；合同定向 API/小程序/Web 测试；受影响 E2E（至少 outbound-work-list、outbound-bucket-ui、line-batch-grade、multiple-shipments、相关更正场景及 impact-map 实际命中）；迁移独立测试库 up/down/再 up 与链回归。
- 微信开发者工具 **320×568、390×844** 模拟器页面与异常状态（加载/空/错/断网/超时/刷新/搜索竞态/会话过期/相机取消/键盘/重复点击/未知结果/待确认/撤回等），有截图与环境记录；不等于真机验收。使用隔离合成 API/受控服务级测试会话，不加产品登录绕过；如工具受限提供具体错误与受影响步骤。
- 受影响 Web 页面（更正、Work list/发货记录、出库计划等实际改动页）1440/1280 视觉截图与**独立设计审查**（非实现者）；保存证据于 `.local/evidence/p13-wx/`。
- D6 真实登录/真机、B9 文件保持单列阻塞；不静默删除范围、不模拟正式文件。未授权 merge/push/预览重建/业务迁移。

## 10. 2026-12-20 R4 专项整改（复开 WX8-C/D 恢复路径 + 发布环境）

依据 `.local/evidence/p13-wx-advice/r3-review-f3a5273d.md`；只做专项整改，不进入最终 L3。

### 10.1 创建作业次超时与同键重放核对

- 服务端 work-list 所有写命令（createSession/items/remove/replace/save）在事务内**先**按原 actor+scope+idempotencyKey 查 `idempotent_commands` 并核验 payload hash，再执行 expected trip guard；命中且同正文返回原结果；同 key 不同正文抛 `IDEMPOTENCY_CONFLICT`，不得当成功、不得写新内容。**不削弱原趟写入校验**：无原记录时仍按当前活动趟/车号 guard，变化即 409 `WORK_TRIP_CHANGED`。
- `WORK_TRIP_CHANGED` 的 data 必须带可核验的 `idempotencyChecked:true`（仅当已按原 key 查过且无既有命令记录；实现可加等价明确字段但须同步契约/测试/文档）。它表示服务端明确拒绝且原请求未执行，是解除依据；**timeout/网络失败/500/结果未知/仍在处理/两次 GET 快照变化都不能替代此凭据**。同 key 不同正文不是未执行凭据，必须保留并报冲突。
- miniapp `verify` 对 `createSession` 使用**原 key+原正文**同键 `POST /work-sessions` 重放核对（不得新造 key、清缓存、丢弃、改挂新趟）；命中返回原结果并清 pending，UI 呈现原结果且刷新/展示最新作业次/活动趟状态；未命中收到带 `idempotencyChecked:true` 的 409 后把证据持久记录在 pending，允许原账号显式二次确认解除；成功后原账号可继续当前活动趟与其他订单。原趟不得重复建作业次；不自动重放旧请求到新趟。PDA/旧调用如不带 guard 的兼容规则保持不变。
- 恢复核对/重试必须保持原 `orderId/sessionId/tripId/expectedTripVehicleNo/clientKey/Idempotency-Key/正文`；身份变化时其他账号不能核对/重试/解除；重启后原账号仍能恢复。

### 10.2 统一解除入口、二次确认与旧输入隔离

- 唯一 pending 记录新增持久 `tripGuardEvidence`（含 409 证据与时间）；`pendingReleasable` 只能由该证据（或等价的明确服务端未执行终态）决定，**不能**由 expectedTripId 存在、原 session 查无项、activeTrip 变化、读取原会话非活动等推断。无证据时 timeout 等只能重试/核对，不得显示可用解除。
- **所有**解除入口（各页“解除原请求”、直接“重新确认现场”、恢复面板等）必须执行同一安全校验（原账号、原动作/原 key、明确未执行证据、当前 pending 未变）和同一二次确认弹窗；取消不得改变 pending/_frozen/输入；不得在直接 reconfirm 时绕过确认自动清除。若核对发现原请求已成功/已有历史，走恢复状态机呈现，不当解除。
- 直接 reconfirm 流程：先核对原请求（createSession 同键重放；item 原会话核对/必要时同键重放）；若仍 pending 且有合法 409 证据 → 弹同一确认；确认后才解除；无证据/仍匹配/冲突/读失败 → 停止并保留原现场。确认完成后按当前 `context.activeTrip` 重新绑定当前活动趟（见 §9.3 R3-V-F02）；无活动趟禁止提交。
- 切换新趟/新车号（reconfirm 绑定到不同的 frozen trip/vehicle 或旧 session 已失效）后：旧扫码条码输入、旧手输字段、旧选桶/件重选择、旧暂存 draft、旧换包草稿必须清空；不得直接点击旧条码就提交到新趟；必须重新扫码、重新输入或重新选择/明确确认该包在新趟的归属。仍同一趟时可按既定状态保留已输入内容，但不得跨趟自动继承。
- `review.openReplace` 在导航空/打开换包前必须校验当前 `_frozen`/活动趟存在、且 item 属于该 `_frozen.sessionId` 与当前趟；无活动趟、旧作业次/旧趟 item 显示可读原因并拒绝导航/写。bucket replaceMode 的 reconfirm、无活动趟、旧作业次需单独页面测试：不得把旧换包挂到新趟，不得遗留旧 replaceItemId/sessionId/输入；必须显式重新确认后按当前趟重新选择；无活动趟不 POST sessions、不冻结旧趟、禁提交。

### 10.3 状态分类与用户文案

- 明确区分：①网络超时/断网（outcome unknown，可原 key 核对/重试，不得仅凭页面/GET 快照解除）；②结果未知（服务端可能执行，核对/同键重放以服务端终态为准）；③服务端明确拒绝（4xx；其中仅 `WORK_TRIP_CHANGED`+`idempotencyChecked:true` 是未执行证据；冲突/其他拒绝保留或按原状态机处理，不伪装成功）；④已成功执行（返回/重放原结果，清 pending，展示原结果与最新状态）。原始错误码/中文文案/toast/结果面板按此分类，不得把 timeout/409/未知显示为成功或“未执行已解除”。

### 10.4 发布环境与开发验证能力分离

- 引入独立 runtime 环境解析（以 `wx.getAccountInfoSync().miniProgram.envVersion` 为准，允许 develop/trial/release；无法确认时 fail-closed 按 release/非开发处理，不展示开发能力）。环境配置（各环境 API base/环境标记）与开发验证能力（本地兼容登录、开发说明、调试入口）分开管理：仅 **develop 且显式开启开发验证能力** 时允许本地开发兼容登录/开发提示；trial/release 一律不渲染开发卡片、开发说明、开发切换入口，`reason=dev` 深链也不得显示；`auth.compatLogin`/兼容登录入口在非 develop 必须拒绝（不得仅靠隐藏 UI）。
- `utils/auth.loginWithWechat` 错误/说明文案在 release 不得提“本地开发环境/本地开发兼容登录”或游客 appid 说明，只保留正式微信登录引导。正式环境 API base 不得回落到 `127.0.0.1`/localhost；未配置正式环境则明确配置错误（D6 仍阻塞），开发 base 仅 develop 使用。检查 `project.config.json` 等开发元数据不进入正式运行界面/文案；任何“本地开发/调试/tourist/兼容登录”提示在 release 路径不可见、不可用。
- 验证：release/trial 环境解析下页面数据 `devAvailable=false/showDev=false`、无开发文案分支/入口；直接调用 compatLogin/auth 拒绝且无 request；`reason=dev` 无效；develop 显式开启时仍可用于受控开发验证；正式环境缺 base 不发往 localhost。环境与能力分别有单测/结构测试；不以本项代替真实 AppID/真机验收。

### 10.5 R4 验证要求

- 修复前先保存三个复核用例的原始输出与静态复现（`r4/*.before.log`）；修复后落新 SHA，重跑原 3 用例并新增：同键同正文重放命中原始 createSession、同键不同正文冲突、未执行+换趟+无关历史会话→带证据 409→原账号弹二次确认解除→同单新趟/其他订单继续、重启/账号变化、直接 reconfirm 取消/正常解除/已成功/无证据超时、旧条码清除后需重扫、review.openReplace 无活动趟/旧作业次、bucket replaceMode 三类、release/trial 环境门禁、develop 显式能力。
- 受影响 API/小程序单测/页面行为、`npm run check:preflight`、`npm run build`、必要定向 E2E（outbound-work-list、outbound-bucket-ui、line-batch-grade 等与本批相关即可；不跑完整 E2E/test）；独立复审；不跑无关重负载、不碰四组 L3/工作区。模拟器/真实微信登录/真机各单列；本轮仅整理模拟器准备材料。迁移 065 保留，待四组 L3/合并后的正式基线再整合并重验迁移链、共享接口、Web 确认及整合 L2。

## 11. R5 设计还原与现场操作体验专项（2026-12-20 用户确认第一阶段）

### 11.1 范围、依据与已确认决定

- 用户批准 R5 只读复核与整改方案（`.local/evidence/p13-wx/r5-design/design-gap-and-plan.md`）；**撤回 R4 的 13/13 aligned/UI 通过结论**，保留 R4 全部业务逻辑、定向测试、原始报告/截图及 R4 验收记录；R4 的结论只能按其原始范围引用。
- **第一阶段只做 6 个页面/视图**：发货列表、发货详情、扫码记录、手输条码、选件重、共享本行记录（原 13 页范围全部保留；其余复核/库存/单据/我的/登录/历史/条码资料/入库详情在用户实际查看操作核心页后再按阶段 2 实施）。不得未经用户实际验收进入阶段 2。
- **用户五点确认**（2026-12-20）：① 核心批 = 核心四页+手输+本行记录；② 发货列表四段 `全部 / 待开始 / 记录中 / 已确认` 并显示数量；③ 选件重逐包 +/−、点数字直接填本组总包数（3→8→+1=9），同重不同批/等级独立，搜索/切换批号/返回保留进度，多条调整必须原子性并保留历史/原操作人；④ 允许按实际缺口补最小必要只读查询/计数/筛选（单框综合搜索、同车单数、状态数量、单据日期筛选），保持现有调用兼容，不改 Web/PDA 既有查询语义/库存写链/迁移，涉及共享接口先写规格+决策+测试合同；⑤ 允许通过 DevTools 窗口协助添加自定义模拟器设备 `P13-WX 320x568`（320×568/Dpr2），不得用 375 替代 320 验收。
- 视觉基准为此前确定的原交互原型/原设计截图（`docs/WECHAT_DISPATCH_PREVIEW.html`、`docs/WECHAT_MINIAPP_DEV_HANDOFF.md`、`docs/WECHAT_MINIAPP_DEEP_REVIEW.md`、`docs/HANDHELD_PAGE_REVIEW.md`、`docs/DEVICE_ENDPOINT_SPEC.md` §4/§4.1 及原始截图）；**不需逐像素复制，但不得再次自行改变整体设计语言**；任何明显偏离原设计需说明理由和影响。原生导航/胶囊/安全区、现有 Vant Weapp 组件库保留，不引入新 UI 库/框架。
- R4 的业务与安全决定继续生效：D1–D7、共享 work-list、原趟保护、同键同正文重试/异正文冲突、结果未知恢复、统一二次确认、旧输入隔离、实际库存桶 D3、Web 唯一确认/扣库存。旧稿的演示/模拟文案、独立回传/回传回执/回传修改/回传恢复/本趟未装/计划变更等已废弃动作不恢复。

### 11.2 视觉 token 与信息层级

- 主题 token 统一在 `apps/miniapp/app.wxss`（页面只引用 token）：主色 `#315a78`/深蓝 `#294c64`、信息浅蓝 `#ecf2f9`、正文墨色 `#202c36`、次文 `#52616d`、弱文 `#697880`、细线 `#d8e0e5`、页面底 `#f3f6f8`、白卡 `#ffffff`；成功 `#226047/#edf4ed`、警示 `#775012/#f9f1df`。原生 tabBar 选中色同步为深钢蓝（仅 `app.json` 原生色值），Vant 主按钮变量映射深蓝。不得保留亮蓝 `#409eff` 作为现场页面主色。
- 关键层级（以原稿 390/320 为准）：车号/产品名主标题 18–21px、正文 15px、说明 13px/小字 12px；卡片白底+1px 细边、约 8–9px 圆角、内边距约 12–13px；数字 tabular；搜索条约 40px 高；触控目标不小于 44×44px，选件重加号/减号至少 44–48px。不要用大号说明文字/多层套卡替代主内容。
- 原稿密度目标：发货列表 390 首屏约 4 张单、320 至少 2 整张+下一张露头；15 行详情 390 首屏约 6 行、320 约 3 行（以真实数据/原生导航高度复验）；选件重按批号/等级分组显示多组；扫码/手输首屏可在按钮下看到本行进度与最近码。
- 面向仓管员的页面不得出现数据库/内部实现术语或交付说明：`stock_buckets`、非影子桶/影子桶、服务端、口径/同趟同原行同版本的计算说明、`clientKey`/`Idempotency-Key`/UUID/请求编号/正文/状态机/`newAttempt`/`openReplace`/`replaceMode`、B9/接口接入进度/开发批次/排期、模拟/演示/示例账号/演示库/试用包码等。必要业务提示用短句、就地出现；重复安全声明收为一次短提示（如“登记装车；实发由网页确认”），完整口径留交付文档/帮助。保留必要异常反馈（错码、重复、查无、原趟变化、结果未确认、待核对、无活动趟、不可选/不适用、账号/绑定/退出二次确认）。

### 11.3 发货列表：任务状态映射、数量与查询合同

- 四段 tab 顺序固定 `全部 / 待开始 / 记录中 / 已确认`，各显示数量；`全部` 包含所有匹配筛选的业务状态（含已短关、已作废、已撤销、历史只读等）。
- **业务状态映射**（R4 现有业务状态字段为 `status`，不改现有 label/规则）：
  - `待开始`：仍有待发任务且当前趟尚无有效登记。即 `status IN ('open','partially_shipped')` 且当前活动趟（`outbound_trips.status IN ('loading','weight_pending')`）中没有有效作业项/待核对作业项（按 R4 `readWorkList` 的当前趟/有效/待核对口径；撤销/替换/仅历史不算）。`partially_shipped` 仍有待发量时归此或记录中，并保留“部分发货”业务标签。
  - `记录中`：当前趟已有有效作业记录或需要继续处理的作业（R4 当前趟有效项或待核对项存在；历史 `frozen`（若有）需继续处理的，归记录中）；`partially_shipped` 同样按当前趟进度归待开始/记录中并保留业务标签。
  - `已确认`：Web 已完成确认且无需继续发货的单据（现有业务状态 `confirmed`）；不把旧“已回传”当作已确认。
  - `other`（不在四段中的保留类）：`short_closed`、`voided`、`cancelled`/已撤销、`audited`、`submit` 及未识别历史状态；不归入待开始/记录中/已确认，业务状态原标签保留；在 `全部` 及业务状态筛选可查，不丢失历史入口。
  - 不得用当前页/已加载数据推断以上映射；服务端按完整数据计算。当前趟/有效/待核对定义必须与 R4 `readWorkList` 同源（不能只数 revoked/replaced/旧 scan facts）。
- **列表查询加性合同**（不改 Web/PDA 既有 `keyword` 语义）：
  - 现有 `keyword` 保持单号前缀（Web/PDA 兼容）；新增只读 `search`（max 80，trim）用于小程序单框：对 **单号、车号、收货方名称/编码、货主名称** 做包含（`%...%`）OR 匹配，并与现有其他筛选 AND；不再要求用户展开“更多筛选”才能搜车号/收货方/货主。若同时传 `keyword` 与 `search` 则两者 AND；无新参数响应与原调用一致。
  - 新增 `taskState`：`all|pending|working|confirmed`；`all` 或省略时不加任务状态限制。`other` 仅由业务状态/全部展示，不新增第五 tab。现有 `status` 查询/含义不变；其他现有筛选（vehicle/customer/owner/warehouse/status 等）继续组合。
  - `withFacets=1`（或等效显式开关）时响应新增只读 `counts: {all, pending, working, confirmed, other}` 与每条 `taskState`、`sameVehicleCount`。`counts` 在**应用当前全部其他筛选、排除当前 `taskState`、不含分页**的完整服务端结果上统计（标准 facet 语义，便于知道其他 tab 数量）；`all = pending+working+confirmed+other`。`sameVehicleCount` 按**当前全部筛选（含当前 taskState/业务 status 等）且不含分页**的完整服务端结果统计同一车号单数（不为仅当前页）；空车号按 R4 既有分组/显示规则处理，不把不同车误并。
  - 响应新增字段是加性；不传新参数时 Web/PDA 原响应/排序/分页保持兼容。涉及 `packages/contracts`、openapi、Web/PDA 回归测试须在规格确认后同步；不改库存/确认/写链，不新增迁移。
- 列表 UI 恢复原稿：搜索单框+过滤；`发货计划 N张 + 仓库/筛选`；紧凑单卡（车号、状态、同车N单、收货方、计划包/吨、行数、货主·仓库、单号）；默认不常显四格大卡/长说明，`数量明细` 展开显示计划/已登记/尚未确认/Web确认实发；同车不同收货方不合并；空/错/加载和搜索竞态保留；业务历史状态经 `全部`/状态筛选可查。

### 11.4 发货详情的显示与操作

- 单头：收货方+状态、车号+货主、发货仓库+单号；滚动时紧凑单行吸顶（收货方+车号）；底部固定本趟已记+查看本趟记录；完整单头四格/数量明细按需展开，不重复每行。
- 原行列表默认原单顺序紧凑显示：原单行次（有合同则显示合同）、品名、规格、计划量、本行已记/本行状态（尚未登记/已登记/有待核对）；选中原行才展开登记入口（扫码记录/手输条码/选件重（仅 piece_weight 行）/本行记录），未选行不显示；单行单默认展开（1 行/3 行/15 行均验）；原行身份以原行 id 保持，搜索/排序不改变记录归属。
- 单内工具：按品名/型号/合同搜索；筛选（全部/尚未登记/已登记/有待核对；不新增/不恢复“本趟未装”）；排序（原单顺序/品名/型号；有配置货主业务编码时支持编码；单行隐藏）；组合后保持搜索/筛选/排序/选中行/滚动位置；从作业页返回保留原单选择。
- 行数密度目标见 §11.2；保留订单级四类数量语义，完整数值放数量明细/展开；不得把已登记/确认实发互相冒充。

### 11.5 扫码、手输与共享本行记录

- 共用紧凑单头（收货方+切换同车单据；车号+单号；原行/合同；品名/规格）、本行计划/本行已记（含待核对条数/提示）、最近有效条码（最多 3 条：码原文+来源 扫码/手输+单包重量，最新在上，只取当前单/当前趟/原行有效项，排除待核对/撤回/替换）；底部固定三链接：手输条码/选件重/查看本行记录（在对应页面自身入口以当前位置高亮/替代）。
- **扫码采用一次扫码直接登记**：真实 `wx.scanCode`（不恢复模拟/演示按钮）成功→按当前原行提交一包（沿用 R4 addItem 原幂等键/正文/guard、结果未知恢复、409/重复/错码规则）→只有服务端有效结果才更新本行已记/最近码；失败/取消留在原行、可以改手输；不增加每包重复确认。扫码反馈就地且简短。
- **手输条码**：完整条码大输入（保留前导零/大小写/不截断），深蓝“记录此包”；成功后留原行、清空输入、更新进度/最近码，可连续手输；错误保留原文可修改；底部扫码记录/选件重/查看本行记录；键盘安全区/滚动 padding 必须支持（真机另列）。
- **共享本行记录子页**（建议新增 `pages/line-record/index`，属第一阶段六视图之一，不新增底部入口）：只读显示当前单/当前趟/原行的原行资料、本行已记与已记明细（来源/条码或批号等级/件重/件数/时间）、待核对/撤回/替换历史；支持 R4 已有撤回/换包；底部返回进入来源（扫码/手输/选件重）；无活动趟/旧请求/无 pending 的 R4 恢复规则保持。若实施采用浮层/复用页，必须保留同等信息与返回语义并在实现记录中说明。
- **切换同车单据**：仅同车多单时显示；打开同车单列表（收货方/单号/状态等），选择目标单先进入目标单详情核对收货方与原行，再进入登记，不直接把当前扫码输入带到目标单；切单不丢原单已记，返回原单可续记。数据可用现有 outbound 查询（search/vehicle）或加性只读返回；不改写链。
- 挂起/未知/409/隐藏/解除：保留 R4 安全协议与统一二次确认，但默认界面只在发生处显示简短“上一笔请求结果未确认/请核对或重试/原趟已变化请重新确认”和必要按钮；技术 id/请求正文/状态机等不显示；详细原因/恢复入口通过展开或本行记录/复核查看；不得因文案压缩削弱安全校验。

### 11.6 选件重：逐包、总数与原子性

- 布局按原稿：单头（货主/仓库/车号、收货方/单号、原行/合同、品名/规格、计划）；按 **批号→等级** 分组，组头显示批号、等级/库存包数、已选总包数/展开态；组内每个 **具体重量** 行（如 320.0 千克）显示库存件数、当前已选件数、`− [数字] ＋`；同重量不同批号/等级是独立组/行；无批号无等级规则保持；按批号/等级/重量搜索筛选并保留已选；底部固定“本行已选 N包/X吨 + 返回本单产品”及三链接；无可用桶/按包吨行只显示短“不适用”原因；不把空态当列表验收。
- **数量语义**：`+` 每次登记一包（现有 addItem，一包一次请求；成功后刷新该行/本行/本趟）；`−` 每次减少一包；点击数字直接填写该组本趟已选**总包数**（不是每次增量）。`3→8` 后 `+1` 必须得到 `9`；同重跨批/等级独立。
- **原子性与记录保护**：多条记录的总数增加/减少优先使用现有 `saveWorkList` 事务（`version` 乐观锁、单事务、任一操作失败整体回滚、同键重放/异正文冲突）或等价现有原子写命令；不得逐条提交造成部分成功。
  - 仅筛选**当前单/当前活动趟/当前原行/完全匹配的桶（批号+等级+件重）且 active** 的 work items；不得误撤其他行、其他桶、已撤回/已替/待核对、其他趟/其他账号对象。目标记录按稳定 id/`recordedAt` 逆序（或同等确定规则）选取；保存前用最新清单 `version`，409 时零变更、提示刷新核对，不自动重试覆盖。
  - 若被减/被替换目标包含**非当前操作人**的记录，必须先给出核对确认（列明原操作人/件数/时间；能显示显示名则不显示内部 id；无法区分操作人则拒绝自动减退并提示到本行记录逐项核对），确认后才提交；不得静默删/改他人记录。
  - 删除整项用 remove；部分减一包用 replace 为件数更少的新项（同原行/桶，原项保留替换关系/原操作人/时间/事件）；增加用 add（+1 或直接总数增加差额）；保留撤回/替换历史及原操作人。若现有 save/replace 不能在保留上述语义下支持，停止并报告具体缺口/最小方案，不自行改库存写链/迁移；阶段 1 不新增迁移。
  - 超时/未知沿用 R4 原键恢复、同键同正文重试、挂起和二次确认；并发更新/他人操作导致版本冲突时返回冲突提示并保留当前输入/进度，不自动覆盖。
- `replaceMode`（从本行记录/复核换包）继续保留 R4 原趟/活动趟/原 item 所属会话安全校验；退出旧换包/切趟清旧 replace 引用与选择；换包不混同普通逐包加项。`saveWorkList` 新路径须有幂等/恢复测试（若当前 pending 框架未覆盖，补必要最小支持，不改 R4 协议）。

### 11.7 320×568、验收环境与阶段边界

- 用户允许通过微信开发者工具窗口协助添加自定义模拟器设备 `P13-WX 320x568`（320×568/Dpr2）；实施中应完成该设备创建/选中并在 390×844 与 320×568 两个**逻辑视口**截图/量测。不得用 375 替代正式验收；若窗口操作确受工具限制，报告具体操作位置/阻塞，不写通过。模拟器仍不等于真实微信登录/真机。
- 当前独立验收环境保持：目录 `D:\maozhi-acrylic-wms\.local\p13-wx-acceptance`，项目副本 `...\project`，API `http://127.0.0.1:4336/api/v1`，专用持久库 `maozhi_p13wx_accept`，合成账号 `p13wx_keeper`（见 README）。整改过程中用 `sync-acceptance.ps1` 持续同步副本；**保留已有订单和用户操作数据，不擅自 reset/清库/停服**；服务保持运行到用户完成操作验收；只有用户要求才 stop/reset。核心页完成后由用户实际体验，再决定是否进入阶段 2。
- 验收证据：每个核心页同批合成数据的**原设计图/实现图并排**，覆盖 390×844 和 320×568；同车两家、15 行长单三合同、跨批同重/不同等级、连续登记、逐包 +/−/总数 3→8→+1=9、撤回/换包及并发/他人记录保护、错误/未知/取消/恢复；开发组自测（API/页面/单测、typecheck/preflight/build/必要定向 E2E）及**非实现者独立设计审查**；不得只用页面可打开/无横溢作通过。更新规格/决策/验收/分工和实现记录；阶段 1 不启动最终 L3、不合并/推送/上传体验版/发布/应用业务库迁移、不干扰四组。
- **阶段 1 不实施阶段 2 页面**（review/stock/docs/mine/login/history/catalog/inbound-detail），除非用户实际验收核心页后另行确认。阶段 2 涉及的只读日期筛选/入库查询等再按对应阶段列缺口、写规格/测试后实施。

### 11.8 R5 第一阶段实施/验证结果（2026-12-20，待用户实际验收）

- 代码提交 `e52b6442`（接 docs 合同 `097f4ed4`）：阶段 1 六视图（发货列表/详情/扫码/手输/选件重/共享本行记录）与 §11.2–§11.6 合同已实施；新增 `pages/line-record/index` 路由；`GET /outbound` 加性 `search/taskState/withFacets`、完整 `counts/taskState/sameVehicleCount`；R4 逻辑/保护/实际桶/Web 唯一确认保持；未新增迁移、未改 Web/PDA/四组。
- 独立设计审查 t6→t7→**t8 pass，F-01…F-05 CLOSED**（320 选件重首屏、异常恢复文案、主按钮全宽、320 手输最近码、320 本行记录首卡）；verifier 独立发现 V-01（Web 部分确认后旧 closed 趟仍显示为“本趟”）→ t9/t10 修复（current-trip gating，frozen 保持 R4）→ probe 通过；**功能独立验证 PASS，无未关闭 finding**。
- 结果：preflight exit 0；miniapp 156/156；R5 API 9/9；R4 API 5/5；R4 三恢复用例 3/3；独立真实后端写链 1/1（原子/409 零变更/回滚/幂等/他人记录/历史/库存零变化）；真实 4336 只读 42/42；定向 E2E outbound-work-list 5/5；文案扫描 0；390×844/320×568（自定义 P13-WX 320x568）原图/实现并排及量测见 `.local/evidence/p13-wx/r5-core-implementation/compare.html`、`r5-verify-report.md`、`r5-design-review/review-report.md`。
- 约束：验收环境 4336/`maozhi_p13wx_accept` 继续运行、未 reset；用户实际查看/操作六视图尚未进行，阶段 2 未开始；不启动最终 L3/合并/推送/上传/发布/业务库迁移；真机/D6/B9 另列；`apps/miniapp/project.config.json` 既有本地修改未纳入提交。
## 12. R6 完整原型复核与第一阶段（六核心视图）整改合同（2026-12-20 用户确认）

### 12.1 基线、范围与用户已确认选择

- 用户确认 R6《本批理解》及完整原型复核；**设计参考以完整四入口原型 `D:\maozhi-acrylic-wms\.local\evidence\wechat-full-prototype\WECHAT_FULL_PREVIEW.html`（SHA-256 `935E89F502295C08BF372CDC181E5204FDA963E710FECCABAFDBD35FCE073C38`；同目录 README）为准**，同时遵守现行 P13-WX 业务规格。R5 的 t8 设计 pass 仅限 R5 原对照范围，不外推为完整小程序通过；R4/R5 代码、测试、截图、历史证据保留；验收文档 §12.2 已追加。
- **R6 仅处理第一阶段六视图**：`pages/outbound/index` 发货列表、`pages/detail/index` 发货详情、`pages/scan/index` 扫码记录、`pages/manual/index` 手输条码、`pages/bucket/index` 选件重、`pages/line-record/index` 共享本行记录。其余 8 路由（login/stock/docs/mine/review/inbound-detail/history/catalog）保留原范围；**阶段 2 须等用户实际查看/操作验收核心六视图后再确认**，不得先启动。
- 用户确认的 R6 选择：**G-01/G-03** 逐包减少（每次减 1 件），并按实际库存桶只读聚合展示（展开可核对成员）；原作业项多件时用现有原子 work-list 保存替换为少 1 件新项，剩 1 件时才整项撤回，保留原项/替换关系/操作人/时间；他人操作必须显示操作人/数量/时间并确认，不能确认操作人或记录归属时停止并提示核对。**D-01** 320×568 首屏至少完整显示 2 条可操作件重行，尽量 3 条；每行批次/等级、重量、已选数与 −/＋ 完整可见，触控可用；达不到 3 条记实际数量和原因。**D-02** 暂缓 >12 种重量独立密集模式。**D-03** 选件重增加“切换同车单据”，选目标先回目标单详情确认收货方与原行，不直接跨单登记、不带旧单条码/件重输入。**D-04** 暂不增加同车候选已登记数量。**D-05** 扫码/手输显示货主与仓库。**G-06/G-07/G-08** 一并整改：重量显示一位小数“千克”；按件重行用“件”、按包/吨行用“包”；筛选后显示可见行数/已用条件；扫码页标题“扫码记录”；搜索提示明确包含可搜索商品编码；弹层/成功反馈不重复堆叠安全说明。**单行详情自动展开唯一原行**（仍显示原行身份和完整商品信息，不增加必须点击的选行步骤）。
- 不恢复旧流程：独立回传/回执/修改/重传、计划变更、本趟未装、模拟扫码/试用包码、示例账号/示例仓库/示例批、复制计划批号等级冒充实物、端侧确认实发/扣库存、模拟 PDF/Excel/本地文件。扫码、手输、件重只登记 work-list 作业结果；**Web 仍是唯一实发确认与库存扣减入口**。

### 12.2 本行记录：按桶聚合与逐件减少（G-01/G-03）

- **只读聚合展示**：对当前单/当前趟/当前原行内 `entryMethod='select'`、有效（`status='active'` 且非待核对；待核对/撤回/替换按现行分区另列）且批号、等级、单件重量完全相同的作业项，按“桶”聚合显示（例如 `320.0 千克 × N 件`；N 为成员有效件数/件数合计），组内保留成员记录 id（不向用户展示内部 UUID）、原操作人/录入账号、件数、重量、时间、替换关系和撤回历史；扫码/手输项仍按条码逐条展示。聚合只在只读视图层，不改变服务端数据/写链。
- **每次减少 1 件**：本行记录选件重组/条目执行“撤回 1 件”（按钮文案必须准确，不得对多件项写“撤回此包”却整项撤多件）。按该桶有效成员中 `recordedAt` 逆序（同时间按稳定 id 逆序）选目标项：
  - 目标项 `pieceCount > 1`：使用现有 work-list 原子保存（`saveWorkList`，带最新 `version`）将其 `replace` 为同桶/同单/同趟/同原行、`pieceCount-1` 的新项；原项保留 `replacedBy`/历史与原操作人/时间，新项记录当前操作者及时间；
  - 目标项 `pieceCount = 1`：撤回该整项（1 件），保留原项/撤回历史/原操作人/时间；整项撤回只能减少 1 件；
  - 不得改动其他行、其他桶、其他趟、待核对或历史项；目标/归属无法确认时停止并提示到本行记录核对。
- **他人记录**：目标项 `recordedBy` 非当前登录账号时，写入前必须显示原操作人、数量（件/重量）、时间，并要求明确确认；若无法确认操作人或记录归属，停止并提示核对，不得自动减/撤。保留 R4 统一二次确认、取消保留、确认才清除等语义。
- **确认上下文（G-02）**：撤回/减少确认框须显示当前单收货方、单号、原行次，以及方法（扫码/手输/选件重）、条码或批号/等级/单件重量、目标/组数量与重量；不得只给条码或桶名；保留取消不改变任何记录。
- **原子性/恢复**：多条/多件调整继续走 `saveWorkList` 事务+版本校验；409 时零变更、保留当前输入并提示刷新核对，不自动覆盖；超时/未知沿用 R2/R4 原键恢复、同键同正文重试、原趟保护、统一二次确认；不得为展示聚合改写库存写链或新增迁移。若现有接口不足以满足上述语义，先停下报告并按用户要求更新规格/测试合同。

### 12.3 当前趟、来源与安全边界

- 本行进度/最近条码/本行记录/选件重仍只认当前活动趟（与 R5 V-01 修复同源：活动趟存在且 session/trip 匹配；frozen 恢复场景保持 R4）；Web 部分确认后的 closed 旧趟不再显示为本趟已记/成员。
- 原趟、原行、`clientKey`、幂等恢复、待核对记录、换包历史、他人操作人核对、D3 实际桶规则、显式计划限制、同重跨批/等级独立继续生效；不复制计划批号/等级冒充实物、不扣库存/不确认实发。
- 选件重既有逐包 `+`、直接填总数/差额保存、replaceMode、同车切换安全路径保持；G-01 新减少路径不得绕过既有 guard/幂等/版本校验。

### 12.4 原型差异整改（D-01/D-03/D-05，G-06/G-07/G-08）

- **D-01**：320×568 选件重首屏至少完整显示 **2 条**可操作重量行（批次/等级、重量、已选数、−/＋ 全完整可见且不贴底栏），尽量达 3 条；触控目标保持 ≥44×44px；保留 5 组/搜索/折叠/底栏/三链接/安全区/原子语义。若最终只达 2 条，须在验收记录写明实际首屏行数、量测和原因；390 不回归。
- **D-03**：选件重页头在存在同车其他单时显示“切换同车单据”；点击列出同车候选（收货方/单号/状态等，按现有同车查询完整数据口径）；**选择目标后先进入目标单详情核对收货方与原行**，不得直接跨单登记、不得把旧单条码/件重输入/选择带入目标单；切换/返回不丢原单已记；同车多单才显示，无同车其他单不显示。复用现有只读 outbound 查询（不新增写接口/迁移）。
- **D-05**：扫码/手输页显示货主与仓库（共享紧凑上下文或底部来源行；不显示货主/仓库内部编码、不重复长安全说明）；不改变原有单头/进度/按钮/底部三链接。
- **D-02**：>12 种重量的 dense 两步查找暂缓，不在 R6 实现范围，不阻塞本批短数据/7 组验收；D-04 同车候选暂不增加已登记数量。
- **G-06**：`formatKg`/展示统一为一位小数“千克”（如 `320.0 千克`、`301.0 千克`），计算仍用整数克；本行记录条码项按原行计量显示“包”（按包/吨行）或“件”（按件重行），不得一律硬编码“件”；选件重组/行显示“件”。同步更新测试/截图文案断言（语义不降低）。
- **G-07**：详情筛选/排序后，标题/工具明确显示可见行数和已用条件（如 `2 / 15 行`、`查看已用条件`）；保留筛选/排序/选中/返回位置语义，不改变原行身份；仍显示完整单头/行内容。
- **G-08**：扫码页导航标题统一“扫码记录”（与按钮/原型一致）；详情搜索 placeholder 在配置业务编码时可搜索商品编码（如“搜索品名、型号、编码或合同”）；单行详情仍自动展开唯一原行且显示原行身份/完整商品信息、隐藏不必要工具；成功提示/常驻提示不重复堆叠安全说明（保留必要一处短提示和异常时必要说明）；选件重数字弹层等改业务语（如“确认后会一次更新本组总包数”），不写“按差额一次保存”等实现语。

### 12.5 G-04 异常/恢复/待确认用户可见文案

- 需清理范围为 `pending-messages.js`、`pending-release.js`、`work-recovery.js`、`context-sync.js`、`work-context.js`、`work-client.js` 及 scan/manual/bucket/line-record 的 JS/WXML 用户可见字符串；不得在提示/弹层/错误/恢复 banner 中出现 `作业次、作业项、作业清单、服务端、原待确认请求、作业身份、请求编号、原文、幂等、写入、记录标识、新造记录标识、正文、UUID` 等内部词（R5 F-02 词表需扩展）。注释/日志/内部字段不受此限。
- 改为现场业务短句（如“上一笔登记结果未确认”“当前本趟已变化，请重新核对当前现场后再试”“已核对：上一笔未生效，可重新提交”等）；**不得改变任何安全判定、幂等键/正文、guard、取消保留、确认才清除、不确认实发/不扣库存、统一二次确认**；测试按语义更新且保留全部安全断言。补用户可见字符串静态扫描与异常态（待确认/恢复/原趟变化/409/超时）断言或隔离截图，不向验收 DB 注入异常数据。

### 12.6 数据、接口、迁移与验收约束

- 不改当前验收环境已有订单、作业记录或用户操作数据；不运行 reset、不停服；补 1 行/3 行详情测试使用隔离临时库或独立合成夹具（当前验收 DB 无 1 行单；如需加入用户验收副本，先经用户同意，不能为出图改已有数据）。同车候选与状态计数在分页、搜索、筛选组合下必须按完整服务端数据口径复核（现有 R5 API 已验证 counts/taskState/sameVehicleCount；D-03 同车候选查询按当前筛选条件完整集合，不只看已加载页）。
- 本阶段允许按实际缺口添加兼容的**只读**查询参数，但须先列明缺口与合同影响；**不得改变 Web/PDA 原有查询语义或库存写链**。当前核心六视图整改预计无需新增 API/迁移；若发现需加性只读补充，先报候选给用户/更新合同再实施。
- 保留迁移 065（不新增/不改迁移）；不改四组工作区/候选；R6 改动不并入四组 L3；不启动阶段2、完整 L3、合并、推送、上传体验版、正式发布、预览重建或业务库迁移。验收服务/DB 保持运行到用户完成实际操作验收。
- 验收：R6 逐页完整原型 vs 实现并排（同批合成数据，390×844 + 320×568，320 用自定义 `P13-WX 320x568` 不用 375）；覆盖 1/3/15 行、三合同、同车两家、跨批同重、单包减少/2件→1件→0、总数修改、他人记录确认、换趟、409、超时、返回原行；G-01/G-02/G-03/G-04/G-05/G-06/G-07/G-08、D-01/D-03/D-05；`check:preflight`、`build`、定向 API/小程序测试、受影响 E2E（不跑完整 test/完整 E2E/L3）；**非实现者重新做完整原型范围 UI/UX 审查**；用户实际查看操作验收前不签最终通过；阶段2等用户确认。
### 12.7 R6 实施/验证结果（2026-12-20，待用户实际验收）

- 代码 `3f61f3ff`（接 docs `9446aea2`；39 files，仅 `apps/miniapp/**`；未改 API/契约/Web/PDA/迁移/四组；`project.config.json` 用户本地改动未提交）。六核心视图完成 G-01/G-02/G-03、G-04、G-06/G-07/G-08、D-01/D-03/D-05；D-02 暂缓、D-04 未加；无独立回传/未装/计划变更/模拟恢复。
- 验证：preflight 0；build 0；miniapp **171/171**；独立功能 **PASS**（`.local/evidence/p13-wx/r6-verify-report.md`：隔离真后端 2→1→0/1件整项/他人/409/超时/库存零变化，1/3/15隔离夹具，320/390 page flow 各5/5，文案0，详情38/38，UI 52/52）；非实现者设计审查 t4 needs_revision（F-01/F-02 320裁切）→ t5 → **t6 pass，F-01/F-02 CLOSED**（`.local/evidence/p13-wx/r6-design-review/review-report.md`；最终并排图 compare-390/320.png）。
- E2E：`apps/miniapp/` 按 `impact-map.json:6` 无 Playwright E2E，R6 受影响 E2E=无；可选 outbound-work-list 三次受 root 并发 L3 环境失败未计通过；R5 历史5/5保留。未跑完整 test/E2E/L3。
- 证据边界：1/3/15 与异常/聚合/隔离同车用 verifier 隔离库（已清理 4346/maozhi_r6verify，4336/验收库未动）；验收 DB 02 因设计走查直接导航产生空 session/空趟（0 items；counts仍6/4/1/1，已有订单/行/作业/库存/流水未改；未回滚/未 reset）；详细见 `P13_WX_ACCEPTANCE` §13.1。待用户实际操作验收六核心；阶段2/最终L3/合并/推送/上传/发布/预览重建/业务库迁移未启动。
### 12.8 R6.1 独立复核整改合同（2026-12-20 用户确认；F-R6-01/F-R6-02）

> 依据：用户要求完整读取 `.local/evidence/p13-wx-advice/r6-review/review.md` 并授权在六核心视图内最小修复；R6 已通过的界面整改、逐件减少、聚合展示、历史保留全部保留；只补受影响状态，不重做整套六页并排材料。本节与 §9.3/§10/§12.2/§12.3 原趟保护与恢复规则一致，补充两项高优先级缺口的具体合同。

#### 12.8.1 F-R6-01：三入口进入本行记录必须保留并核对来源身份

- **来源传递**：扫码记录、手输条码、选件重三页进入共享本行记录时，统一携带该页当前冻结身份 `sessionId`、`tripId`、`tripNo`、`tripVehicleNo`（编码到 URL；`from` 保留）；本行记录 `onLoad` 必须读取这些来源字段。选件重页补传来源身份（包括非换包路径）；原 `replaceSessionId` 仅用于换包，不沿用为来源参数造成混淆。来源身份只用于保护/定位，不显示内部 UUID。
- **本行记录首次绑定**：有来源身份时，不得调用默认“绑定最新活动趟”的 `bindContextFromList(entry)` 来忽略来源；必须先按来源 `sessionId` 读取来源会话清单，并核对返回的 `session.id`、`tripId`、车号、趟号与来源冻结身份一致。来源会话应作为展示/操作对象，保留原上下文（原趟/原车号/原记录）；当前最新活动趟/最新会话另存，用于现场变化提示与 `latestSite`，不得用最新清单覆盖来源展示。
- **现场变化判定（任一即禁止写入）**：来源会话已关闭/不可用；来源会话不等于最新当前会话；当前活动趟缺失；当前活动趟 id、趟号或车号与来源冻结不一致（含同车换趟、换车、无活动趟）；或来源身份无法确认/来源清单未能核对。此时 `contextChanged` 展示原趟变化提示，保留旧冻结身份、来源记录、先前的输入/提示与失败记录；`writableGuard`/撤回/换包/数量保存全部在发请求前拒绝；不得用来源旧条码/件重去新趟保存。变化提示让用户显式“重新确认现场”，不得自动绑定新趟。
- **同趟正常继续**：来源会话正是当前 open 活动趟会话（`sessionMatchesActiveTrip` 语义，session/trip/车号/趟号一致）→ 允许按原冻结身份正常操作，不误报变化；本行记录应显示原趟/车号/收货方等来源上下文（同车同车号也必须能通过趟号/趟次解释变化）。
- **正常详情入口**：`from=detail` 且无来源冻结身份（或无 `sessionId`）时保持既定首次进入行为（按当前最新活动趟绑定），不做“无来源强制报错”。`from=review` 若携带来源身份同样按上述规则核对；无来源时按原行为。
- **显式重新确认**：变化提示下的“重新读取并按当前现场确认”必须经统一二次确认弹窗（取消不改变 `_frozen`、来源身份、待确认提示、输入/草稿/选桶、原上下文；取消后仍不可写新趟）。确认后保留原有 `pendingRelease.reconcilePendingForReconfirm()` 安全检查：有 pending 先核对/必要时统一解除；确认安全后才清除旧 `_frozen`/来源身份并绑定当前最新活动趟；若身份变化，旧条码/手输/选重/换包草稿不得带入新趟（必须重新扫码/输入/选择）。取消/确认均不得产生写请求（除统一 pending 核对/解除流程本身的受控请求）。每次重新进入页面都要重新核对来源，不能被 reload/onShow 静默改绑最新趟。
- **测试**：三个来源（scan/manual/bucket）各自覆盖：同趟可写；同车换趟（s1/t1→s2/t2，同车号）禁止写并显示变化；换车禁止；无活动趟禁止；来源会话关闭禁止；来源会话/身份核对失败停止；重新确认取消保持旧上下文、无写请求；重新确认确认后绑定当前最新趟并清旧输入；无来源 detail 首次进入行为不变；同车不同趟必须有趟号/上下文可辨；断言写请求只针对原 `sessionId`/原 guard，不产生新趟 save/remove/replace。保留已有“来源页面 reconfirmContext 清旧输入”能力。
- **范围**：最小改动 `pages/scan/index.js`、`pages/manual/index.js`、`pages/bucket/index.js`、`pages/line-record/index.js`，以及共享上下文工具（`utils/work-context.js`/`utils/context-sync.js` 如需要）与对应测试；不改 UI 视觉语言/已通过布局，只补来源上下文和变化/确认状态文案。

#### 12.8.2 F-R6-02：saveWorkList 未知结果必须走原 key replay-first 权威恢复

- **权威优先**：`saveWorkList` 结果未知后，“核对结果”和“重试上一笔”都必须以原账号、原 `idempotencyKey`/原 `body`（含原 `version`、`operations`、原 `expectedTripId`/`expectedTripVehicleNo` guard）向既有 save 接口重放原请求；服务端已按 replay-first 先查原幂等命令，再检查原趟 guard、版本与执行；不得先由 GET 快照 `classifySaveOperations` 返回 applied/conflict 而跳过重放。单条 revoke/replace/add 的既有恢复与历史终态语义不改。
- **成功结果**：原请求已执行（或本次同键重放成功执行）且 API 明确 2xx/`outcome='applied'` → 以该权威成功为准，只清当前原账号/原 key 的 pending；随后刷新最新 work-list 仅供展示（刷新失败不把已成功改成失败）；返回 `state='applied'`/`saved=true`。即使最新快照出现后续他人处理或目标状态变化，也不得把原请求成功误报为“他人已处理”，也不得把原请求成功误判为冲突；成功提示保持业务语，不显示“目标已由他人处理”。
- **明确版本拒绝（原请求未执行）**：重放原 key 收到 `409 WORK_LIST_CONFLICT`（在服务端 replay-first 未命中后发生，原请求没有执行）→ 返回明确拒绝（如 `state='rejected'`、`reason='VERSION_CONFLICT'`），提示必须区分：`原保存未执行`，本趟记录/目标记录已被其他操作更新（版本冲突），请刷新核对最新记录后重新调整；不得提示“数量调整已保存”，不得自动重算/覆盖/换 key。按原账号/原 key 的权威拒绝清理该条 pending 是允许的，只清该条，不缓存清空/不改原正文；不把他人部分/全部撤回或替换归因为保存成功。
- **同键异正文**：重放收到 `409 IDEMPOTENCY_CONFLICT` → 保留原 pending/原 key/原正文，`conflict` 状态，不清理、不换 key、不覆盖；按既有冲突提示。
- **原趟变化明确未执行**：重放收到 `409 WORK_TRIP_CHANGED` 且 `idempotencyChecked:true` → 沿用既有 `tripGuardEvidence` 持久化、保留 pending、返回 `needs_confirmation`；只有原账号经统一二次确认才可解除；无证据的 409 保持 `blocked`；不得跳过原趟 guard 或自动改挂新趟。
- **持续超时/500/网络**：重放仍超时/结果未知/500 → 返回 `unconfirmed`/outcomeUnknown，保留原 pending（同 key/正文/version/guard），不生成解除证据、不清 pending、不改原正文；可再次核对/重试，仍需原 key 原正文。
- **保留与不变**：不删除 pending、不清缓存、不换 key、不改原正文、不自动重算覆盖来解锁；只允许通过上述权威成功/明确拒绝/既有原趟证据+统一二次确认处理。保留原趟保护、历史（撤回/替换链）、原操作人和时间；库存、流水、发货确认零变化；不得改动已确认的单条 revoke/replace 终态恢复语义。
- **测试**：至少覆盖原请求成功但响应丢失（重放 200 → 清 pending、提示原保存成功）；未执行后他人部分撤回（重放 409 版本 → 原保存未执行，不误报成功）；未执行后他人全部撤回（同上，不得 applied/saved）；他人替换目标（同上）；明确版本拒绝；原趟变化（needs_confirmation、统一确认才解除）；同键异正文（conflict 保留）；持续超时/500（unconfirmed 保留）；核对/重试两个入口都使用同 key/原 body/version/guard；PENDING 身份/历史/库存流水不变；隔离真实后端/临时库验证或等效权威后端测试。

#### 12.8.3 R6.1 范围、边界与验收

- 仅六核心视图内的最小修复；保留 R6 已通过对比图、证据与界面；只补 F-R6-01/F-R6-02 受影响状态证据，不重做整套六页并排材料。R4/R5/R6 历史证据保留。
- 不改 Web/PDA/API 契约/迁移/四组候选；预计无需 API/迁移变更；如需改契约/后端先停下报告并按用户要求更新合同。保留迁移 065；不改 4336 验收库已有订单/作业/用户数据；02 空 session/空趟及审计保留并继续标注；不 reset/不停服；验证写链使用隔离临时库；保护 AppID/本地配置。
- 验收：`check:preflight`、`build`、定向小程序/API 测试、隔离真实后端（F-R6-02 写链/历史/库存流水不变）、独立复核原 probe 场景与新增测试；受影响 E2E 按真实 impact-map（`apps/miniapp/` 无 Playwright E2E → 无；不把历史通过/环境启动失败计本轮通过；避开四组重负载）；不启动完整 test/完整 E2E/L3、阶段2、合并、推送、上传、发布、预览重建、业务库迁移。D6 真机/真实微信联调与 B9 文件接口继续分别列边界。
- 新 SHA 交付逐项关闭证据、原始测试数字、独立复核结论及可直接操作的验收环境，再交用户实际操作验收。

### 12.8.4 R6.1 实施/验证结果（2026-12-20，待用户实际操作验收）

- **新代码**：`d265d21a`（父 `89938c38`；12 files 全 `apps/miniapp/**`；未改 API/契约/Web/PDA/迁移/四组/065）。F-R6-01/F-R6-02 已关闭；R6 已通过界面证据/逐件/聚合/历史保持。
- 独立功能 verifier **PASS**（`.local/evidence/p13-wx/r6.1-verify-report.md`）：F-R6-01 三入口 28/28；F-R6-02 隔离真实后端 A–J 全 PASS；preflight0、build0、miniapp **203/203**、定向 API **16/16**、文案 hardHits0/softCore0；4336/验收库 pre/post 一致、02 空会话保留。独立复核 fix-reviewer **PASS**（`.local/evidence/p13-wx/r6.1-review-report.md`）：F-R6-01/F-R6-02 CLOSED，must-fix 0；navigation 45/45、recovery 21/21；残余 L-01…L-05 为 low/信息级（详见 `P13_WX_ACCEPTANCE` §14.1）。
- 验收副本已 sync 最终代码（582 非本地配置源文件一致；保留 AppID/urlConfig/auto.device/API base 4336）；受影响 E2E 无（`apps/miniapp` impact-map）；未跑完整 test/E2E/L3；未合并/推送/上传/发布/预览重建/业务库迁移；D6/B9 分别列。待用户实际操作验收核心六视图；阶段2 仍待核心验收后确认。

## 13. P13-WX 剩余范围连续开发授权与阶段 2 合同（2026-12-20 用户授权）

### 13.1 协作授权（取代逐阶段等待，保留历史）

- 用户 2026-12-20 明确：**本条适用于本次已确定的 P13-WX 剩余开发范围，取代此前逐阶段等待用户确认或转交审查的推进约定**。业务规格、安全红线及合并/发布授权边界继续有效。
- 开发组可在已确定剩余范围内连续推进，完成后统一交独立全栈总审；不再每完成一个页面、一次整改或一个子批就等待用户转发其他会话审查。**阶段 2 等“用户实际验收核心后再开始”的旧推进条件自本条生效起由本授权取代**（历史记录保留；用户实际体验状态仍如实保留、不代签通过；此前 R5/R6/R6.1 的代码/测试/证据/复核记录保留有效）。
- 队长负责内部计划、分工、开发、非实现者独立验证、设计审查与整改闭环；保留每批只读核对、本批理解、规格与决策登记；计划内子批无需反复等待用户开工确认。团队以本规格 + 完整原型 + 已有审计证据派发；常规实现直接推进。
- 整体完成本次约定范围、通过对应测试并完成队长技术收口后，提供正式交接（最终 SHA、实现范围、文件清单、测试原始数字、证据索引、已知问题、可操作环境）；已有材料通过路径引用，不重复制作。届时由用户指定的独立小程序全栈审查会话直接读取代码/规格/完整原型/原始证据，审查意见落入共享工作区文件，开发组直接读取、修复并提交关闭证据，减少用户复制转述；独立全栈总审不等于用户实际操作验收通过。
- 未解决技术缺陷继续由团队处理；涉及真实业务规则冲突、库存正确性、扩大范围或需要外部条件（如 D6/B9）的，集中提出，同时继续其他不依赖该问题的工作。D6 真实微信联调/真机、B9 文件接口分别列明完成程度与阻塞边界，不拖住其他通用能力。
- **当前不授权**：合并、推送、上传体验版、正式发布、预览重建、业务库迁移、最终 L3（须另行用户明确批准）。验收/开发环境（`.local/p13-wx-acceptance`、4336、`maozhi_p13wx_accept` 用户数据/02 空会话等）继续保护，不 reset、不停服；不改四组/065；D6/B9 单列。

### 13.2 范围：剩余 8 条路由（阶段 2）连续开发

本批覆盖 R6 只读映射所列阶段2候选全部：`stock`（库存）、`docs`（单据）、`mine`（我的）、`review`（本趟复核/作业记录）、`inbound-detail`（入库单详情）、`history`（我的作业记录）、`catalog`（条码资料）、`login`（登录/绑定）。第一阶段六核心已完成的界面/行为/证据保留并按原合同受保护；本批不得回归。设计参考继续为完整原型 `WECHAT_FULL_PREVIEW.html` + 同目录 README + R6 只读审计（`.local/evidence/p13-wx/r6-readonly/other/prototype-rest-audit.md`）；不逐像素复制旧 HTML，不恢复旧演示/模拟/回传/未装/计划变更等废弃流程。

### 13.3 页面目标与内部决策（阶段 2）

- **库存/条码资料（stock、catalog）**：`stock` 首屏改为搜索优先 + `实际库存 / 条码资料` 双 tab；实际库存展示商品/规格→包吨→货主/仓库的紧凑卡片、筛选（货主/仓库）、关键字与空态/清除；“查件重明细/按标签找货”通过现有件重组查询（batchNo/grade/pieceWeightGrams/keyword）实现，结果须区分“已知匹配/资料不足/账面核对”口径，不把资料不足当 0、不把包吨聚合层与件重实桶层简单相加或冒充同层；两层分列/标注来源，汇总以服务端口径为准。`条码资料` tab 复用 D5 单码只读查询（`/miniapp/catalog-lookup` + 已发布货主候选），不恢复模拟扫码/演示文件；**D5 单码只读继续有效，本批不扩大为整本目录/按型号全量列表/关联库存**（该扩面属范围扩大，需用户另行确认；现有目录路由可保留兼容并清理为同套视觉/文案）。如现有只读 API 不足以完成上述，可先列缺口并做兼容加性只读字段/查询（先更新合同/测试，不改 Web/PDA 语义或任何库存写链、不新增迁移）。
- **单据 + 入库详情（docs、inbound-detail）**：单据页 `出库单 / 入库单` 只读 tab；紧凑卡片、按日期分组（出库计划日期/业务日期，入库业务日期，按现行数据真实字段；未提供的日期显示待确认，不造字段）；搜索/筛选（货主、仓库、状态、日期区间、非法日期校验）、匹配行提示与直达原行；只读详情可在单据页内联或复用只读视图（不触发 ensureSession/写链），行折叠/单内搜索/原行身份；入库详情统一紧凑头/日期折叠/行折叠与搜索。**B9 文件接口仍阻塞**：不在产品页放排期/技术占位/假按钮，不恢复 ExcelJS/PDF 样张/本地下载；交付清单单列 B9。若需兼容加性只读查询（入库综合搜索/日期/行命中、出库只读详情字段），按 §13.4 先列缺口与合同，再实现；不改写链/确认链/迁移。
- **我的 + 历史（mine、history）**：`mine` 首屏恢复身份紧凑条→仓库库存概览（按服务端只读汇总/分仓；**包吨聚合层与件重实桶层分列，不前端硬加**）→我的作业（来源 `/miniapp/work-history` 本人作业项按单/趟聚合；不把全体进行中订单冒充我的）→最近查看（本机引用，支持出库与入库，最多 8 条，首页最多 2 条+更多；只存引用不缓存正文）；退出/解绑/账号等危险/辅助操作后置并保留明确提示；不恢复旧回传记录/回传回执。`history` 更名为“我的作业/作业记录”，用紧凑时间线/按单或日期分组呈现本人作业项与服务端状态时间，明确不是旧回传；不新增写动作。
- **复核（review）**：保留现行“只读共享作业清单 + 逐项撤回/换包”及所有 R4/R5/R6/R6.1 安全/幂等/原趟保护/恢复/历史/操作人语义；只重排展示：紧凑单头 + 本趟总量/待核对/计划摘要 + 按原行折叠/筛选（优先待核对/异常），去掉长篇实现语/规则说明；**不得恢复旧提交、完成并回传、本趟未装、计划变更、回传回执，不新增写接口/动作**。仍只消费现有 work-list/events；撤回/换包入口继续指向本行记录/既有路径，保护不改。
- **登录（login）**：完整原型无直接页面；保留现行 P12-4 微信绑定/首次绑定/开发兼容登录/退出等真实流程与接口权限，不伪造原型依据；清理 `P12-4`/模拟器调试/验收状态等内部文案、按 P13 主题/Vant 统一视觉与空/错/加载/禁用态；开发兼容登录不得扩大暴露环境；D6 真实微信登录/真机联调仍单列，不阻塞其他页面。
- **通用**：保留 R5 主题 token/原生导航/tabBar/Vant，不引新 UI 库/字体；所有页面清掉用户可见内部词/实现语/开发批次/排期/库表名（扩展上一轮 G-04 词表覆盖阶段2 `present.js` 等）；保留真实 loading/空/错/重试/禁用态与“只读、不确认实发/不扣库存”必要短提示，不堆叠重复说明。390×844 与自定义 P13-WX 320x568 双视口；触控/安全区/无横溢。现有 R6 核心六视图及既有测试不回归。

### 13.4 接口、数据与安全边界

- 允许为阶段 2 实际缺口添加**兼容的只读查询参数/只读响应字段**：须先在本规格更新或在 `.local/evidence/p13-wx/s2-*/` 列明缺口、影响与合同（API/contracts/OpenAPI/定向测试），保持旧调用兼容；**不得改变 Web/PDA 原有查询语义、任何写链/确认链/库存扣减/审计语义，不新增迁移（保留 065）**。若需要写接口、新表、迁移、范围外能力（如整本目录/文件导出/旧回传/计划变更/D6 真机），先集中提出并继续其他工作，不擅自扩面。
- 不恢复旧流程、不把原型演示数据/静态模拟当真实接口；不把双层库存合并成虚假总额；不改变历史原操作人/时间/替换/撤回关系；不自动确认实发/扣库存；Web 仍唯一实发确认与库存扣减入口。
- 验收/开发环境：4336/`maozhi_p13wx_accept` 与已有用户数据/02 空会话/审计保留，不 reset、不停服；验证性写入用隔离临时库/夹具，不改 4336 业务数据；验收副本同步保留 AppID/urlConfig/libVersion/auto.device/API base；不改四组/候选。
- 测试：`check:preflight`、`build`、定向 API/小程序测试、隔离真实后端/API（新增只读接口/关键视图）、受影响 E2E 按真实 impact-map（`apps/miniapp/` 无 Playwright E2E；不把历史/环境失败计通过）、非实现者独立功能验证与完整原型设计审查；不跑完整 test/完整 E2E/最终 L3（未授权）；D6/B9 分列；阶段 2 完成并队长技术收口后按 §13.1 提供正式交接并进入独立全栈总审；用户实际体验状态不代签。

— 本授权生效；此前 §11.1/§11.7/§12.1/§12.6/§12.8.3 中“阶段2须等用户实际验收核心/逐阶段等待用户确认”等旧推进条件对本次剩余范围由本节取代，历史保留，不作为本批等待依据。

### 13.5 阶段 2 只读扩展合同（S2，兼容加性；2026-12-20）

按 §13.4 授权，仅新增**只读**查询接口/可选参数，旧调用兼容；不改 Web/PDA 既有查询语义，不新增迁移（保留 065），不新增任何写链/确认链/库存扣减/审计。

- **单据只读查询**（仅 miniapp 会话）：`GET /api/v1/miniapp/docs/outbound`、`GET /api/v1/miniapp/docs/inbound`。公共可选参数 `page`、`pageSize`(≤50)、`keyword`（综合包含匹配，忽略大小写；单头 OR 行字段）、`owner`（逗号分隔货主编码精确 IN）、`warehouse`（编码/名称包含）、`status`（原始业务状态精确）、`dateField=business|created`（`business` 默认：有效业务日期=日期更正后 `effectiveBusinessDate`，回退 `businessDate`；`created`：建单时间 Asia/Shanghai 自然日）、`dateFrom`/`dateTo`(YYYY-MM-DD 闭区间；非法日期或 from>to → 422)。响应 `{items,total,page,pageSize,facets:{owners,warehouses,statuses}}`；出库 item 含单头、`businessDate`/`effectiveBusinessDate`/`createdAt`、`lineCount`、计划/扫码已记/确认实发数量与 `lines[]`/`matchedLines[]`；入库 item 含单头、业务日期、`lineCount`、`packages`/`weightGrams` 与 `lines[]`/`matchedLines[]`。**出库无独立“计划日期”字段，不返回/不虚构 `planDate`**。详情继续复用 `GET /outbound/:id`、`GET /inbound/:id`（行 `lineId`/`lineNo`、原行身份与只读三组数量），不触发 `ensureSession`/写链。旧 `GET /inbound` 的 `keyword` 仍为入库单号前缀，旧 `GET /outbound` 的 `search` 语义不变。字段级契约见 `packages/contracts/src/miniapp.ts` 与 `docs/api/openapi.json`。
- **库存按仓双层只读汇总**（仅 miniapp 会话）：`GET /api/v1/miniapp/stock/warehouses`。返回 `{asOf, aggregate:{packages,weightGrams,productCount}, buckets:{pieces,weightGrams,productCount}, warehouses:[{warehouseCode,warehouseName,aggregate,buckets}]}`；与 `/miniapp/stock` 同源同口径（aggregate=聚合库存表且 `inventory_eligible=1`；buckets=`stock_buckets` `is_shadow=0` 且 `pieces>0`），服务端按仓/总计分别汇总，**两层绝不相加**；只列至少一层有非零库存的仓库。用于 `mine` 仓库库存概览与 `stock` 仓库筛选候选。
- **件重实桶标签找货兼容参数**：`GET /api/v1/stock/buckets` 新增可选 `hasStock=1`（仅 `pieces>0`，旧调用不传仍含零库存行）与 `label`（trim≤64，批号或等级忽略大小写包含匹配；与既有 `batchNo`/`grade`/`pieceWeightGrams`/`owner`/`warehouse`/`product` 等 AND 组合）。`/stock/buckets` 已对 miniapp 会话开放；Web 旧调用语义不变。
- **口径不硬加**：`stock` 的“已知匹配”取件重桶查询 `summary`（服务端口径）；“资料不足/账面核对”取同范围 `/miniapp/stock` 的 `aggregate.summary`（包吨聚合层天然无批号/等级/件重明细，不当作 0）；整体汇总只用各层服务端 `summary`，不跨层相减/相加。`mine` 的仓库概览只用 `/miniapp/stock/warehouses` 服务端汇总。`catalog` 维持 D5 单码只读，不扩大整本目录/关联库存；B9 文件接口阻塞单列，不在页面放假按钮；D6 真机/微信联调单列。
- 缺口、影响、字段级合同、拟改文件与不改项见 `.local/evidence/p13-wx/s2-readmodel/readonly-audit.md`；定向测试 `apps/api/tests/p13-wx-s2-readmodel.test.ts`；客户端函数在 `apps/miniapp/utils/api.js`（`listDocOrders`、`listDocInbounds`、`getMiniappStockWarehouses`，以及 `listStockBuckets` 透传 `hasStock`/`label`）。

### 13.6 S2 实施/验证/收口结果（2026-12-20，正式交接，待独立全栈总审）

- 最终代码 `ec41a2ef`（父 `24c27d4e`，父 `7d09d82e` 授权；分支 `codex/P13-WX`；docs 收口见本节所在提交/交接文档）；8 路由全部实现；只读兼容 API/契约（§13.5）已入；核心六视图与安全 utils 零改；无 Web/PDA/写链/迁移/065/四组/依赖改动；旧流程/假按钮未恢复。
- 独立功能 s2-verifier **PASS**（`.local/evidence/p13-wx/s2-verify-report.md`）：ec41a2ef preflight0/build0；miniapp 291/291；P13 API 27/27（首跑外部并发清理临时库环境失败后恢复重试全过，原始日志保留）；隔离真实后端3/3；页面探针45/45+43/43；核心R6.1 28/28；用户可见内部词0；4336 PID30568/DB 02空会话业务表一致（后台 `backup_failed` 通知+1、设计走查 operation_attempts+5 透明未回滚）。
- 独立设计 s2-designer：t7 needs_revision（F-01 mine/stock 建模术语；F-02 320 复核 KPI 数字拆行）→ t8/t9/t10 修复 → ec41a2ef → t11 **F-01/F-02 CLOSED，最终 verdict=pass**（390/320 实拍、复扫、快照；保留 t7 历史）；L-01/L-02/L-03/L-05、O-01/O-02/O-06 为 low/info 已知不阻断；L-04/L-06 已改善。
- 验收副本 sync 最终代码（591 非本地配置源文件 diff=0；AppID/urlCheck/libVersion/auto.device/API base 4336 保留）；4336 为加载新只读 API 同库重载一次（PID 30568/launcher 10576 health200；未 reset/清库；DevTools 390 发货列表已登录）。D6 真实微信/真机阻塞、B9 文件接口阻塞分别单列；B9 页面无假按钮/排期/模拟文件。
- 正式交接 `.local/evidence/p13-wx/s2-handoff.md`（最终 SHA/范围/文件清单/原始数字/证据索引/已知问题/可操作环境）。用户实际体验状态不代签（R6.1 核心体验未签、S2 实际体验未完成）；待用户指定独立全栈总审（审查意见落共享工作区文件、开发组直接修复/提交关闭证据）。未授权/未执行合并、推送、上传、发布、预览重建、业务库迁移、最终 L3；完整 test/E2E/L3 未跑（边界不写成通过）。

### 13.7 S2 独立全栈总审整改合同（2026-12-20；S2-FS-01…06）

> 依据 `.local/evidence/p13-wx/s2-review/review.md`（总审 needs_revision；未发现已证实鉴权绕过/端侧库存写入/Web确认链路回归）。用户要求自行判断修复或拓展：**本批只做 S2 现有范围定向修复，不扩大范围**；保持 S2-FS-01 为最高优先，P2/P3 一并关闭并留可复核证据。修复后仍按内部独立功能验证 + 完整原型设计复验 + 正式提交关闭证据，再由用户指定独立全栈总审复核；本次不是 L3/合并批准。

#### 13.7.1 S2-FS-01（P1）：库存分页/标签查询必须同一一致快照

- 现状：stock 页面 `ensureSnapshot()` 多页调用 `/miniapp/stock`（每页各自 `readSnapshot`），标签找货另读 `/stock/buckets` 后合并，无共同版本；网页端并发变动可能混合时点。
- 修复方向：新增兼容只读的**库存一致快照**查询（建议 `GET /api/v1/miniapp/stock/snapshot`，miniapp-only，或等价单请求只读投影），在**一个数据库读快照/事务**内返回当前筛选的按包/吨库存行与汇总、按件重库存行与汇总、以及同一快照内标签匹配结果（若带批号/等级/件重条件）；响应带可验证 `snapshotVersion`（对当次返回的完整行/汇总规范化哈希，或等价稳定一致版本）与固定行数上限/complete 标记。旧 `/miniapp/stock`、`/stock/buckets` 语义保持兼容。
- 前端 stock 列表/明细/标签找货统一使用该单请求一致快照；不再多页拼接或跨端点合并；**超过服务端上限/不完整时必须明确拒绝当前结果并要求缩小范围/刷新，不能静默展示部分或混合数据**。首次请求与刷新/重试后的结果均可解释；同快照标签匹配的已知匹配/资料不足/账面核对不得互相矛盾。
- 回归：在隔离临时库中于两次页面请求之间（或等价并发写入夹具）改变库存，断言页面不展示混合快照/错误平衡结论，刷新后得到完整的下一时点结果；服务端测试证明同一快照内行与 summary 一致、`snapshotVersion` 随数据变化并同响应复用；旧接口调用回归。

#### 13.7.2 S2-FS-02（P2）：库存明细/标签找货消除全范围串行扫描与性能验证

- 现状：快照上限80页×100行，标签另40页×200行；打开单个商品明细先读整个筛选范围。
- 修复：由 §13.7.1 服务端单请求有界快照/分类结果替代客户端全量翻页串行；打开商品明细优先只查询该货主/商品/仓库范围（或等价服务端窄查询），标签结果由服务端在同一快照完成，不再额外全范围串行 `/stock/buckets`；固定并明示行数与响应上限，超限/部分加载/网络失败均不得显示为零库存、完整结果或错误余额；返回必要的可操作缩小范围提示。
- 回归：记录小/中/大数据量（至少覆盖默认规模、接近上限、超上限/长时间明细）的**请求数、耗时、返回行数**；证明不随原分页数线性放大；测试部分失败/超上限/网络失败/刷新重试不显示错误完整结论；方向保持只读/无写链/无迁移。

#### 13.7.3 S2-FS-03（P2）：复核错误兜底不得回显原始错误

- `utils/review-view.js` `businessCopy()` 删除禁用词后可能为空；WXML 不得绑定 `errorText || error` / `actionErrorText || actionError` 等原始字符串兜底。修复：派生展示字段清理后为空时使用固定、可读、可操作业务提示（如“加载失败，请稍后重试”“操作未完成，请核对当前现场后再试”），UI 仅绑定派生业务字段；未知错误码/空消息/仅被删除词/部分匹配/完整匹配均有非空业务输出且不含实现术语；保留原重试/取消/安全/待确认/恢复逻辑与旧测试语义（数据层旧断言若需保留要明确 UI 不再绑定原文）。
- 回归覆盖纯函数与页面 WXML 显示路径：完整/部分/仅被删词/未知码/空消息；错误非空可读；重试/安全状态不变。

#### 13.7.4 S2-FS-04（P2）：可点击热区达到约 44×44px

- 至少修复报告指出的文档筛选 chip（`.doc-chip` 可整枚移除，现 28px）与我的“清空最近查看”（`<text>` 实际约24px），并审计 S2 八页所有实际可点击文字链/小按钮/关闭/清除等，实际可点击区域达到约 44×44px（可用 padding/透明外扩/最小高度，保持视觉与布局；不能只声明 min-height）。复核页“展开明细”整行可点且行头>44px，不重复算缺陷；确保 390/320 重新量测无回归。

#### 13.7.5 S2-FS-05（P2）：单据列表批量读模型，禁止逐单详情/全行返回

- 现状：`/miniapp/docs/outbound`/`inbound` 逐单 `getOrder()/getInbound()`，默认10/上限50条放大 DB 往返，并返回完整 `lines[]`（列表页面不用全部行）。
- 修复：服务端列表改用**批量列表读模型**，仅查询列表所需单头摘要/数量/日期/状态/facets 与关键词命中行摘要（`matchedLines`）；无关键词时不返回全部行（可移除列表 `lines[]` 或仅按需命中摘要），完整行继续由 `/outbound/:id`、`/inbound/:id` 只读详情接口提供。保持分页/日期/状态/owner/warehouse/关键词/行命中语义不变；列表接口输出契约、OpenAPI、前端 docs 适配与测试同步；不得为了性能改 Web/PDA 查询语义/写链/迁移。
- 回归：默认10条与接口最大50条分别记录 **SQL 数、耗时、响应字节、长单据响应量**，证明不随单数逐条详情放大；分页/筛选/行命中/日期/facets/旧调用兼容回归；页面列表使用新投影与完整详情分开；性能报告可复现（隔离临时库/库内合成规模）。

#### 13.7.6 S2-FS-06（P3）：320 宽度单据筛选发现性与卡片辨识

- 320 首开筛选弹层让至少一个日期输入/继续滚动提示可见；非法日期错误进入视野（如自动滚动/调整可视高度/压缩字段），不隐藏关键校验；出库卡片底行货主/仓库不得同时截断（允许换行/调整优先级/缩短但保留可辨），390 不回归；重拍 320/390 相关状态并量测。
- 同步保留设计 low L-01/L-02/L-03 关闭证据；L-05 验收库 seed “验收示例：误扫撤回”属数据不属 S2 代码，按用户指示不改 DB，说明清楚（除非用户明确要求清理）。

#### 13.7.7 范围、证据与复验

- 仅修复 S2-FS-01…06 与必要兼容只读查询/批量读模型/前端/测试/文档；不改 Web/PDA 语义/写链、库存写链、确认链、库存扣减、审计、迁移065、四组、依赖、核心六视图安全；不新增外部能力/D6/B9/合并。
- 必须同步更新 `P13_WX_SPEC`/契约/OpenAPI/定向测试；独立验证（含并发库存变动夹具、规模性能原始数字、错误兜底纯函数+页面、触控实测、320/390 实拍）与完整原型设计复验；提交新 SHA、逐项关闭证据到共享工作区 `.local/evidence/p13-wx/s2-review/closure.md` 并通知用户/总审；保留原 review.md/历史。
- 当前不授权合并/推送/上传/发布/预览重建/业务库迁移/最终 L3；用户实际体验状态不代签；D6 真机/真实微信与 B9 文件分列；验收库已有数据/02空会话/后台通知/操作尝试透明保留，不 reset/停服；验证性写用隔离临时库。

### 13.8 S2FS 外部全栈总审复审 R1 定向修复合同（2026-12-20；S2-FS-R1…R3）

> 依据 `.local/evidence/p13-wx/s2-review/recheck-cca7d809/total-review-r1.md`（复审 needs_revision）与 `r1-response.md`。**三项均属现有 S2 范围，不扩功能**；保留已通过的库存时点一致快照/超时拒绝、批量单据读模型、R6.1 修复、历史证据与已通过布局；只修 R1–R3 及必要回归。原 `closure.md` 的“全部 finding 已关闭”在本轮关闭前不作为总审通过依据。

#### 13.8.1 S2-FS-R1（P1）：仓库 picker 使用 code 精确过滤

- 现状：`pages/stock/index.js` `prefetchWarehouses/applyWarehouseOptions` 丢弃 warehouseCode；picker 把展示名写入 `warehouse`，`snapshotParams` 传 `warehouse` 文本，后端按 code/name LIKE 包含，导致选“一号库”混入“十一号库”或同名不同代码仓。
- 修复：仓库候选保留显示名+稳定 code；picker 选中具体仓时传 `warehouseCode` **精确过滤**（不再以名称替代），列表/页首汇总/按标签找货/明细/返回列表刷新全程带同一精确范围；同名不同 code 的 picker 显示应可辨（如名称+编码辅助）；兼容保留旧 `warehouse` 自由文本 substring 搜索（与 picker 选择清晰区分；当前页若无自由输入控件仍保留 handler/字段语义）。货主/仓库选项与服务端 `/miniapp/stock/warehouses`、snapshot 响应已有 code 字段；不得用更长模糊名称冒充精确筛选。
- 回归（隔离/合成）：(a) 仓库名是另一仓名子串（一号库/十一号库）；(b) 两仓同名不同 code；覆盖两层库存行、页首 summary、明细、标签查询、返回列表刷新，断言所有返回行 `warehouseCode` 仅来自所选仓、汇总/文案与范围一致；自由文本 `warehouse` 旧语义兼容；当前无匹配时明确空态，不退回全仓。

#### 13.8.2 S2-FS-R2（P1）：列表与明细统一严格标签匹配谓词

- 现状：列表单标签/件重走服务端 `labelMatch`（SQL 精确 LIKE 包含），明细窄查询不带 label 后本地 `normalizeToken` 删除 `mm/dtex/空白` 等再匹配，导致 `MM-01` 明细把 `JC-01` 算入（列表2件→明细5件）、`MM` 明细把 12 件全算匹配。
- 修复：列表与明细必须使用**同一业务匹配定义/同一服务端同快照 labelMatch**；明细窄查询带原 label/pieceWeight 条件（且保留原 ownerCode/productCode/精确 warehouseCode/当前 keyword 范围），服务端返回该明细窄快照的 labelMatch 与 snapshotVersion，明细以该 labelMatch 的 items/summary 作为已知匹配（与列表同样的服务端规则），其余行按同一分类口径；不再保留“列表服务端精确 LIKE、明细本地归一更宽松”两套口径。若保留本地回退，它必须严格等价于服务端规则且不得删除 `mm/dtex` 造成跨批误匹配；规范化为空的查询不得匹配全部行（显式无效/无匹配状态，不能当全部已知）。
- 回归（同一快照、隔离/合成页面探针）：`MM-01`→列表与明细均 2 件（不额外含 JC-01）；`MM`→均仅 MM 匹配（不把 12 件全判已知）；覆盖单位后缀/大小写/全角字符、多词查询、缺字段资料不足、同商品跨仓、列表命中→点击商品→明细、返回列表/刷新；已知+不匹配+资料不足闭合，不重不漏；`snapshotVersion` 同快照有效；非法/空条件行为明确；只读/无写链/无迁移。

#### 13.8.3 S2-FS-R3（P2）：复核错误展示稳健移除中文夹杂内部错误码

- 现状：`readableBusinessText` 只检查是否含一个汉字；`加载失败（ERR_S2FS_UNKNOWN），请重试`、`本趟记录已变化（WORK_LIST_CONFLICT），请刷新` 等混合错误码仍进入 `errorText`/toast；`recoveryResult.message` 等旁路动态错误文案需一并审计。
- 修复：用户可见复核错误只显示安全业务短句。展示层应对机器错误码/实现标识做稳健清理，或对不能确认纯业务文案的错误使用各场景固定 fallback（load/action/context/replace 等）；具体：删除/拒绝任何 ASCII 机器码、API 错误码、DB/SQL 标识、HTML/栈/换行/反斜线等技术片段；含任一 ASCII 字母的错误文本默认不可直接展示，改为对应固定业务 fallback（纯业务中文无 ASCII 才保留）；清理后为空/未知码/空消息同样固定 fallback；原始错误只保留数据层/诊断日志供安全判定，不改重试/待确认/撤回/换包/原趟/恢复判定。对 `recoveryResult.message`（及 `actionError`/toast 派生）统一应用安全展示过滤/fallback；`recoveryResult.title` 等固定业务标题可保留。
- 回归：纯函数+真实页面 onLoad/applyPatch/toast/WXML 渲染：纯码、中英夹码（`ERR_S2FS_UNKNOWN`、`WORK_LIST_CONFLICT`）、常见 API code、DB/SQL 类标识、HTML/栈信息、仅被删词、正常可读中文、空消息；用户可见字段非空可读、无内部码/技术词；诊断/安全状态保持；`recoveryResult.message` 旁路无动态服务错误文案；旧 43/43+ 复核安全/功能测试通过（新增案例扩展）。

#### 13.8.4 范围/证据/边界

- 只修 R1–R3 与必要兼容前端/测试：不新增功能/迁移/写接口；不改 Web/PDA/写链/确认链/库存扣减/审计/四组/依赖/核心安全；保留批量单据查询、一致库存快照并发/性能、320/390 布局触控已通过项。允许必要的 `apps/miniapp`/tests 与正式文档更新；无需改后端/契约时保持零改。
- 新团队按“一批一队”执行；独立功能验证需覆盖上述合成/隔离夹具，针对改动跑定向 L2（preflight/build/miniapp 定向/API 相关/真实隔离验证按需），不跑完整 E2E/L3；设计复验 390×844/P13-WX 320x568 受影响状态；提交新代码 SHA、关闭证据到 `.local/evidence/p13-wx/s2-review/closure-r1.md`（保留原 review/closure 历史）；更新正式 spec/decision/plan/acceptance/README；4336 验收环境保护、AppID/320 设备保留、验收库不 reset/清库/停服；测试写入用隔离临时库自清。D6/B9/实际体验未代签；未授权合并/推送/上传/发布/预览重建/业务库迁移/最终 L3。

### 13.9 本地同库联动、环境一致性与 R1 通过后的推进边界（2026-12-20 用户指示）

- 本地 Web/API/小程序同库联动用于产品代码与业务逻辑开发；上线目标为**只替换环境配置和部署参数、不修改业务代码**。必须保持**同一 API 契约、迁移基线和候选 SHA**；HTTPS 体验环境需完成真实 `wx.login`、合法域名与真机验证（仍按 D6/生产门禁，当前未完成不提前宣称）。
- 上线后发现问题先按**环境配置、数据、设备、接口版本、产品代码**分类，不得默认归为环境问题；需要改产品代码时必须提交新 SHA 并重新验证。
- R1–R3 实现完成后不等待用户逐项转述：开发组自动启动独立功能验证、设计复验、整改闭环，完成后提交新 SHA、原始测试数字、证据索引与 `closure-r1.md` 交外部全栈复审（本轮已完成，外部 R1 复审结果待返回）。
- **R1 复审通过后**按现有计划继续后续小程序开发；**不把 Web 正式上线作为小程序通用开发前置**；继续用本地 API、隔离数据库与合成数据完成不依赖正式环境的工作。
- 生产联调、真实微信、真机、Web 确认扣库存、最终 L3、合并、推送和发布仍按各自门禁执行；未获对应授权/未完成前不得声称完成这些验收。验收 4336/数据/AppID/320 设备继续保护（不 reset/不停服）。

### 13.10 P13-WX S2P 后续质量收尾与环境一致性批（2026-12-20 用户授权“后续由你组建团队负责实现”）

> 在 R1（e6d36cc1）代码基础上，按用户最新指示由队长组建新团队负责后续小程序开发。经核对现有计划与审计：S2 剩余 8 路由已实现、D5 整本目录/按型号/关联库存仍属明确需另行确认的扩面（本批不擅自扩）、B9/D6/生产门禁未满足；本批选择**已批准 S2 范围内剩余 low 观察收尾 + 环境配置/上线参数一致性验证**，不新增业务功能、不改后台契约/迁移/写链。若用户所指后续是新的业务扩面（如 D5），需另下范围确认后另起批次。

- **S2P-1 R1-O1（low，可辨性）**：同名不同 code 仓库，picker/选中/applied 已显示 `名称（code）`；补齐商品卡底 scope、明细头 scope 与件重仓库块标题使用同名仓的 `名称（code）` 显示标签（仅展示；不改查询/数据/两层口径）；非同名仓显示保持原名；覆盖 stock 列表/明细/标签结果/聚合/件重块；390/320 不回归。
- **S2P-2 O-2（low，320 空态可见）**：320×568 有效空态（无匹配）首开应能看到清除筛选/缩小范围的可操作入口（无需猜内滚；可压缩空态高度/调整布局/固定操作可见）；保留真实空态文案/清除逻辑/无结果不回落全仓；390 不回归。
- **S2P-3 O-3（low，触控）**：stock `.filter-trigger`（默认 42×44）与 applied-line `.btn-link`（清除 42×44）实测宽度补到 ≥44×44（CSS token/min-width/布局，保持视觉不突变）；其他本轮触及控件不降 44px；390/320 实际 rect。
- **S2P-4 环境配置/上线参数一致性（只读审计+必须时最小配置修复）**：核对小程序 `config.js` 环境选择（develop/trial/release；trial/release 缺失明确错误、禁止回环/非 HTTPS，不回落 localhost）、请求/鉴权/开发兼容门禁、AppID/项目配置/API base 与验收副本本地差异、API 契约/迁移基线/候选 SHA 一致性；记录“上线只替换环境配置/部署参数、不改业务代码”的参数清单与门禁（真实 wx.login/合法域名/真机/HTTPS 仍 D6/生产外部条件，不宣称完成）；若 config.js 有问题才最小修，否则不改业务代码，产出环境准备清单/验证日志（不存放凭据/密钥）。
- **范围/边界**：仅 `apps/miniapp` 相关 stock/helpers/tests/配置（如需）+ 正式 docs；不改 API/契约/后端/Web/PDA/写链/确认链/库存扣减/审计/迁移065/四组/依赖/核心安全；不扩新功能/D5/B9/D6；不改变 R1 已验证语义（warehouseCode 精确、labelMatch 统一、错误安全）；验收副本/4336/DB/AppID/320 设备保护不 reset/清库/停服；新团队独立功能验证（含 config 校验）+设计复验 390/320，提交新 SHA/原始数字/关闭证据 `s2-review/closure-s2p.md`；D6/B9/真实体验/最终 L3/合并/推送/发布/迁移不代签。

## 14. P13-WX 本地 Web/API/小程序受控联动验收合同（2026-12-20 外部复审 next-step；用户已授权后续团队负责）

> 依据外部复审 `s2-review/recheck-s2p-b30a4312/external-review.md` 与 `next-step.md`：R1/S2P 已通过独立复核；下一项先做隔离的本地 Web/API/小程序共库联动验收（L2），不是真实微信/trial/真机/生产/最终 L3。**不修改验收服务 4336 或 maozhi_p13wx_accept；不合并 master；不推送/发布/预览重建/迁移共享库。** 不扩 D5 目录；S2P-4 loopback 守卫 low 观察保留为 trial/release 构建前加固项，不阻塞本地合成联动。

### 14.1 代码组合与迁移基线（只读审计先行；隔离 worktree）

- 审计结论：P13 worktree branch `codex/P13-WX` 代码 `b30a4312` / docs `3c0b9ee6`；master `35fb6f29`（merge 本地 Web/print/billing）；merge-base `4873d5b3`；P13 有 065（outbound_line_grade_only）无 063/064，master 有 063_print/064_billing 无 065。不得直接把两边各自 PASS 当成组合运行证据。
- **隔离组合方案**：新团队在**独立 worktree/分支**（如 `.local/p13-wx-link-work` / `integration/p13-wx-local`；不动 P13 worktree 用户本地 project.config、不动 master 分支），以 master `35fb6f29` 为 Web/API 基线合入 P13-WX 的 `b30a4312`/`3c0b9ee6`（或等价受控组合），形成 local-only synthetic integration candidate；解决冲突，记录 integration SHA、两端源 SHA、完整工作目录、全部变更/冲突解决文件。**不得合并、推送或改 master/P13 分支；该 integration SHA 不称最终合并候选。** 若冲突/迁移组合无法安全解释地跑通，先回报具体技术阻塞与可行替代方案，不伪造证据。
- **迁移集合**：须为同一临时 DB 应用完整连续基线，至少包含 master 063_print、064_billing 与 P13 065_outbound_line_grade_only；记录最终 migrations 文件数/版本/实际 applied 列表与临时 DB 名；用隔离临时库（专用账号/独立库，命名如 `maozhi_p13wx_link_*`），结束后按合同清理并保留创建/清理日志；不得连接/写 maozhi_p13wx_accept 或生产库。
- **运行实例**：隔离 API/Web 本地实例（独立端口，如 API 4346/Web 5184；端口以实际为准），均指向同一临时库；小程序指向同一临时 API（独立小程序运行副本/DevTools 临时配置或等价受控运行方式，不改验收副本 4336 或用户配置）；实际 Web 浏览器、实际 API、实际 miniapp 运行均走同一 DB/API。记录 API PID/port、Web URL、miniapp 运行方式、DB 名、连接配置指纹（不输出密钥）。4336 只读健康前后对比/验收库不写。
- 若受控环境下无法真实运行某一端，须如实标明证据边界/替代方式与未证明部分，不能用单元测试冒充联动完成。

### 14.2 必须覆盖的场景（同一临时 API/DB；合成数据）

1. **Web 建立合成出库订单/趟次**：通过实际 Web 操作（浏览器 Playwright/真实 Web 运行）建立合成订单和趟次（或等价实际 Web 运行链路）；小程序实际连接到同一 API/DB，读到**相同**订单与原行（单号/行/货主仓库/计划量等一致）。记录 Web 创建前/后 IDs/版本/数据库行与两端读取结果。
2. **小程序登记作业**：小程序实际执行扫码/手输/选件重（可在该临时 DB 的合成商品/批次上按现行接口与页面/等价真实 runtime）只登记本趟 work-list 作业项；Web 刷新读到同一趟/同一原行的结果（记录作业项/事件/版本/数量）。不确认、不扣库存、不新增写库存接口。
3. **Web 变更/确认后的刷新**：Web 变更趟次（如换趟/新趟/取消/改品适用项）与确认实发后，小程序刷新正确呈现当前趟与历史结果（不恢复旧回传/计划变更/未装/回传回执等废弃流程）；记录两端状态对比。
4. **库存只由 Web 确认改变**：在 Web 确认前后核对 `stock_buckets`、`stock_journal`（及库存聚合/发货/流水相关表）全量行/哈希；确认前→确认后仅 Web 确认链路改变库存并写流水/审计；小程序自身操作前后库存桶/流水不变；记录小程序 HTTP 调用清单证明无库存写入/确认请求。Web 确认链路按现行生产代码/接口执行，不改它来迁就测试。
5. **关键边界隔离验证**：幂等重放（同键同正文重放只回原结果/不重复登记）、版本冲突（过期版本/并发冲突返回可解释，不静默覆盖）、取消（作业取消/作废语义现行）、订单改品（改变后两端按现行接口刷新）、跨批同重（批号/等级/件重桶在选件重与显示中正确区分）在隔离数据上验证；不改变既有安全/写链。
6. **显示口径一致**：Web 与小程序对相同库存、订单、货主、仓库、趟次、作业记录/历史、状态/数量显示口径一致（允许各自设计密度/布局，但数据口径/服务端 summary/双层分列不硬加/只读限制一致）；列出差异并分类（非缺陷/设计差异/缺陷）。
- 记录所有 HTTP 调用/关键请求响应/DB 指纹/原始结果；独立验证员复核场景不通过或代码组合不可解释时给 needs_revision/blocked，并说明具体证据。允许在 integration worktree 修复仅集成组合/迁移衔接/测试驱动问题；若发现 S2 产品代码缺陷，回 P13 修复→新 SHA→重新组合/回归，不能只在集成分支掩盖。

### 14.3 交付/L2 边界

- 交付：integration 组合方案/真实 SHA、迁移基线/实际 DB applied、隔离服务/DB 创建清理日志、Web/API/miniapp 端到端场景原始结果与 HTTP/DB 证据、独立 verifier 报告、`.local/evidence/p13-wx/link-verify-report.md`、`s2-review/closure-link.md`；正式 docs 更新（spec/decision/acceptance/plan/gov/PM）。
- **仅本地 L2 synthetic integration evidence**：不写成真实微信/trial 域名/真机/生产验收/最终 L3；不启动最终 L3/完整 E2E；不合并 master、不推送、不上传/发布、不重建预览、不迁移共享/生产库；不写 4336/验收库/用户配置；D6/B9/实际体验仍单列；S2P-4-O1 loopback guard 作为首次 trial/release 地址配置/候选包前加固项保留（本批可先不修，但不得宣称已完整支持回环拦截）。
- 测试完成后再决定是否进入 HTTPS 体验环境准备；trial/release API base 仍为空，正式域名/合法域名/隐私/相机/平台材料/真机仍 D6 外部门禁。

## 15. P13-WX 联调后收尾批（LINK-UX-01 / S2P-4-O1 loopback / LINK-VAL-01 组合 L2；2026-12-20 外部复审后 2026-12-21 执行）

> 外部复审 `s2-review/recheck-link-6c103d16/external-review.md`、`next-step.md`：本地共库联动场景证据**已获认可**；本批只做三件收尾，不扩大业务功能：①数量指标明确趟次/整单范围（保留 §9.1 confirmed 数值与算法）；②补 loopback 完整范围守卫；③在新组合 SHA 上补齐真正 L2。保留 `6c103d16` 及全部联动原始证据不原地改。完成交定向复审；不授权合并 master、推送、上传体验版、正式发布、预览重建、共享/生产库迁移、完整 E2E、最终 L3；不代签真实微信/真机/HTTPS 体验环境/用户实际体验。

### 15.1 LINK-UX-01（P2）：明确“整单/本趟”数量标签（不改数值/算法）

- 保留 P13 §9.1 `confirmed` 同趟匹配数值与算法；**不得把最新第 2 趟 confirmed 2 件改成整单累计 4 件**。所有由 confirmed 块派生的“Web 确认实发”指标必须明确所对应的趟次（如“第 2 趟确认实发”）；无活动趟但存在历史已确认会话时仍须正确标明是哪一趟；`matched=false`/数量缺失继续显示“待确认”（不标趟次为已确认）。
- 覆盖所有使用该指标的位置：core outbound 列表/详情（`pages/outbound/index.wxml`、`pages/detail/index.wxml` 等）、单据详情（`pages/docs/index.wxml`/`utils/docs-view.js` 的 confirmed 派生指标）、复核（`pages/review/index.wxml`/review-view）及其实引用的指标文案；整单累计指标（如 docs 列表实发、Web“有效已发”对应 miniapp 展示）须明确标“整单累计实发/累计有效实发”等范围，使用现行权威来源（不自行合计、不直接挪用未经核实的原始 actual；如仅沿用现有 docs 列表 actual 投影需先核对契约）。
- 同步 `P13_WX_SPEC §1.6/§9.1` 口径、文案表（页面/投影/共享文案集中处）、`DECISION_LOG`、`P13_WX_ACCEPTANCE`；回归覆盖：两趟各2件→整单4件（本趟标签分别第1/2趟、数值2/2）、有效更正/撤销后的同趟值与标签、无活动趟保留历史确认仍标对趟次、`matched=false`待确认、单/多行、列表/详情/复核/单据一致；390/320 仅补受影响指标区实拍/量测，不重做全部页面。
- 仅展示/文案/派生字段，不改 `metrics` 数值算法、confirmed 匹配条件、差额算法、库存/确认链路或 API 写链；如新增字段需兼容/加性。

### 15.2 S2P-4-O1（loopback 守卫加固）：完整正式环境地址校验

- 修复 `apps/miniapp/config.js` `isLoopbackBase`/相关校验：trial/release 必须拒绝**完整 IPv4 loopback 127.0.0.0/8**（含 `127.0.0.2`）、等价 IPv6 loopback（`::1` 压缩/展开/带 zone/大小写、映射形式如适用）、`localhost` 规范化（大小写/尾点等，按安全实现）；明确未指定地址 `0.0.0.0` 与 IPv6 `::` 的处理（拒绝作为正式 base）；不要把局域网地址与 loopback 混称，也不要任意禁止 develop 合法本地地址（`http://127.0.0.1:4311/...` 等保持可用）；trial/release 仍必须 HTTPS 且不回落 localhost；未知/缺失环境保持 fail-closed release；不引新依赖、不存密钥、不发真实外部请求；加配置 URL 校验与请求前拒绝测试（解析/大小写/端口/路径/非法 URL/develop 合法/非 develop 回环与非HTTPS/0.0.0.0/::）。此项不需要正式域名或 Web 上线；完成后 trial/release 真实地址仍为空，真实微信/域名/真机 D6 仍未验证不宣称。

### 15.3 LINK-VAL-01（组合 L2）：新 P13 SHA → 新隔离组合 → 真 L2

- 先完成 §15.1/§15.2 产品修复并提交**新 P13 代码 SHA**（docs 合同/收口为 P13 HEAD）；记录原 `6c103d16` 及联动证据保留不原地篡改。基于执行时确认的 Web/API 基线（当前 master `35fb6f29`；若有变化先记录）与新 P13 SHA，在**新独立 integration worktree/分支**（或干净重建的隔离组合；不动 master/P13 工作树/用户配置）合入，解决冲突并记录冲突解决文件、新 local-only **组合 SHA**（不称最终合并候选）；无需重跑全部无差别联动截图，已有六类联动证据可复用未受影响部分，但新组合上的受影响验证必须真实执行。
- 按 AGENTS `L2 = check:preflight + build + 定向 API/单测 + 受影响 E2E`，迁移相关加 065/064/063 组合迁移守卫演练：在组合 worktree 运行 `check:preflight`、`npm run build`、定向 API 测试（P13 API/miniapp readmodel/R1/S2FS/迁移链/相关 master 迁移守卫等，按影响/合同选择并记清单）、定向小程序全量测试（需先按既定 `miniprogram_npm` 资源准备流程生成 Vant 1.11.7 资源；记录首跑如 316/317 属生成资源缺失的环境准备问题及准备后 317/317，不改业务断言/不放宽）、受影响 E2E（按真实 impact-map/治理选择；若 `packages/contracts` 等映射 `all` 与本轮禁止全量冲突，须明确记录本轮适用的定向合同/规则与清单并记账，不得私自跳过 impact-map；不得把未运行写成通过）、迁移守卫（up/down/re-up 或现有迁移链/守卫测试；仅隔离临时库，不碰 4336/验收库/共享或生产库）。**不跑完整 `npm run test`/完整 E2E/最终 L3**；完整测试不得当调试回路。
- 复验两趟流程与显示范围：在新组合/隔离临时环境或原始保存响应+新代码受控复验中，核对小程序的“第 N 趟确认实发”/整单累计标签与数值、两趟各2件合计4件、工作项不扣库存、Web 两次确认合计4件、桶与流水准确；已有六类联动证据可复用未受影响部分，新增/变化部分保留原始请求/DB/截图/日志。
- 交付：新 P13 代码 SHA、P13 docs HEAD、新组合 SHA/父/冲突解决记录、迁移演练结果、组合 L2 原始测试数字（preflight/build/API/单测/miniapp/E2E 命令与 pass/fail 数字）、已知失败/环境准备记录、关闭证据 `s2-review/closure-closeout.md`、更新正式 docs/README/交接。独立 verifier 复核；设计 390/320 受影响指标区证据。
- 边界：仅本地合成/L2；不授权合并 master、推送、上传体验版、正式发布、预览重建、共享/生产库迁移、完整 E2E、最终 L3；D6（真实微信/DNS/合法域名/AppID/真机/HTTPS体验环境）与 B9 文件仍单列；B9 可按当前 Web print/files/jobs 与 miniapp web-only 权限差距只读重核列清单，未经合同不绕过 Web-only 限制；用户实际体验不代签。


#### 15.4 收尾实现记录（2026-12-21，实现完成，待组合 L2/独立验证/设计）

- P13 代码提交 `b80c7a8b`（父 19d5808e）：`config.js` 完整 loopback/未指定地址守卫；`utils/labels.js` 新增 `confirmedActualLabel`/`CONFIRMED_ACTUAL_LABELS`；`utils/metrics.js` 加性 `actual.label/actual.tripNo/source.confirmedTripNo`（confirmed.tripNo 优先、同快照 session.tripNo；数值/算法不改）；`utils/docs-view.js` docs 列表 `整单累计实发`（沿用只读 docs 列表服务端 actual 投影，未叠加更正；不属本趟 confirmed，不自行合计）；`utils/review-view.js` `actualLabel`；`pages/{outbound,detail,docs,review}/index.wxml` 标签绑定派生标签；测试新增 `close-ui-labels.test.cjs` 及 r4/r5/s2-docs 最小更新。实现自测 miniapp 全量 **324/324**（317+新增7）、node --check/diff --check 通过；`.local/evidence/p13-wx/close-ui/`。组合 L2、独立 verifier、390/320 证据由 close-l2/close-verify/close-designer 下游补，不在本条代签。

## 16. P13-WX NAV-01 四个主 Tab 图标缺失定向整改合同（2026-12-21）

> 依据：用户反馈四个主 Tab 只有文字没有图标；外部只读核对 `s2-review/visual-nav-followup.md`、`s2-review/tabbar-fix-instruction.md` 与用户截图。此项为**已确认完整原型设计的既有还原缺陷定向修复**，不是新增业务功能，无需等待 Web 上线或 D6 条件；用户已给范围内连续开发授权。**NAV-01 当前 OPEN；修复前小程序整体视觉验收未完成，完成后也仅就本批范围交外部复核。** 台账：`P13_WX_ACCEPTANCE` §21 / WX-19；`DECISION_LOG` P13WX-34；`TEAM_TEST_GOVERNANCE` §31.23。

### 16.1 基线与问题事实（2026-12-21 只读核对）

- **只读基线**：P13 worktree `.local/p13-wx-work`，分支 `codex/P13-WX`，HEAD **`04bfa9d3`**（代码 **`b80c7a8b`**，docs 收尾 `04bfa9d3`）；master **`35fb6f29`**；已审计 local-only 组合分支 `integration/p13-wx-close` **`06329eda`**（worktree `.local/p13-wx-close-work`，clean）；验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、develop API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568` 必须保护）。P13 worktree 已有用户本地 `apps/miniapp/project.config.json` 修改（`M`），本批绝不暂存/提交/还原。
- **缺陷事实（产品配置/资源缺失）**：上述 source、已审计 local-only 组合、验收副本三处 `app.json` 的 `tabBar.list` 四项均只有 `pagePath`/`text`，**四项全部缺 `iconPath` 与 `selectedIconPath`**；P13 source 无 `apps/miniapp/assets` 资源目录。既有 `tabBar` 其余配置完整：`color` `#697880`、`selectedColor` `#315a78`、`backgroundColor` `#ffffff`、`borderStyle` `black`；`text` 依次为 `发货/库存/单据/我的`，`pagePath` 依次为 `pages/outbound/index`、`pages/stock/index`、`pages/docs/index`、`pages/mine/index`；`custom` 未启用，无 `custom-tab-bar`。
- **正确完整原型**：`.local/evidence/wechat-full-prototype/WECHAT_FULL_PREVIEW.html` 的 `tabs` 映射为 `dispatch/发货/CarOutlined`、`inventory/库存/InboxOutlined`、`documents/单据/FileTextOutlined`、`profile/我的/UserOutlined`，四个 `symbol`（`CarOutlined`/`InboxOutlined`/`FileTextOutlined`/`UserOutlined`）均存在于其 svg defs，`nav.innerHTML` 逐入口渲染 icon 与 label。图标语义、中文标签与顺序均以该正确完整原型为依据。
- **根因归类**：问题由**产品配置缺失、图标资源缺失**引起，**不是**缓存/刷新/登录/上线环境问题，**不能推回用户**（不得表述为用户未刷新、未登录、设备/缓存差异或上线环境差异）。
- **审查漏项**：此前外部视觉审查已查看过相同底栏的截图却未指出差异，属外部视觉审查漏项；开发组不得以大量单测、哈希一致或队内 PASS 解释为页面设计已完整实现，也不得把责任转嫁用户。
- **既有测试不能证明图标完成**：`apps/miniapp/tests/structure.test.cjs` 第 26 行起的原生壳检查只校验四入口文案、`pagePath`、原生 tabBar、`custom!=true`、无 `custom-tab-bar`、页面文件齐全与 Vant 版本，**没有 `iconPath`/`selectedIconPath` 与资源断言**；其通过不能证明图标完成。
- **口径保留**：旧 R1/S2P 与收尾批关于数量标签、URL 守卫、组合 L2 等限定通过事实**按原范围保留**（如 `b80c7a8b`/`06329eda` 的既有结论不撤销、不原地改），但**不得外推为四个主页面及公共导航的整体视觉已验收**。修复前小程序整体视觉验收保持**未完成/OPEN**。

### 16.2 范围与图标合同

- **本批只做**：NAV-01 四个主 Tab 的普通/选中图标、必要的原生 `tabBar.list` `iconPath`/`selectedIconPath` 配置、包内图标资源、结构/资源测试，以及必要证据与正式文档回填。不重做页面、不改业务逻辑、不新增功能。
- **图标映射（取自正确完整原型 tabs 与 symbol）**：

| 入口（顺序不变） | pagePath（不变） | 原型图标（Outlined） | 普通态 iconPath 颜色 | 选中态 selectedIconPath 颜色 |
|---|---|---|---|---|
| 发货 | `pages/outbound/index` | `CarOutlined` | 既有 `tabBar.color` `#697880` | 既有 `selectedColor` `#315a78` |
| 库存 | `pages/stock/index` | `InboxOutlined` | `#697880` | `#315a78` |
| 单据 | `pages/docs/index` | `FileTextOutlined` | `#697880` | `#315a78` |
| 我的 | `pages/mine/index` | `UserOutlined` | `#697880` | `#315a78` |

- **颜色与原生配置**：普通态图标使用既有 `tabBar.color` `#697880`、选中态图标使用既有 `selectedColor` `#315a78`；**不改变既有 tabBar 的颜色配置、中文标签、入口顺序与 `pagePath`**，保持原生 tabBar（`custom` 非 true、无 `custom-tab-bar`），`iconPath` 指向普通态、`selectedIconPath` 指向选中态，选中高亮状态必须与实际页面一致。
- **资源合同**：`iconPath`/`selectedIconPath` 指向小程序包内**本地 PNG** 资源（建议置于 `apps/miniapp/assets/tabbar/` 下共 **8 个文件** = 4 入口 × 普通/选中）；每张 **81×81px**、**≤40KB**、**透明底**、同一套**线性轮廓**图标，清晰、统一尺寸与线条；可从正确完整原型/已采用图标源制作。具体文件名、目录与生成方式由实现合同确定，但须满足微信平台对原生 tabBar 本地图片的支持及上述尺寸/体积/清晰/统一要求，且被 `project.config.json` 打包纳入。
- **明确禁止**：网络图片/远程 URL、emoji、临时字形/字体图标、新 UI 库、新字体、`custom-tab-bar` 或自绘底栏替代原生 tabBar；不得以修改文案或删除入口规避。
- **信息架构与行为不变量**：不改整体信息架构、不重排页面；保持四入口可点击切换、选中态与当前页面一致；保持 bottom 安全区；保证四页最后一屏内容、最后卡片/操作入口不被底栏遮挡（390×844 与 320×568 均须实测）。实现以 `app.json` 配置、图标资源与测试为主；如确因图标/安全区出现遮挡而需页面底部留白的最小样式修正，须在实现记录中逐项列明并证明不改信息架构/业务逻辑，由独立验证与设计复验覆盖。

### 16.3 结构与资源测试合同

- **配置断言**：`app.json` `tabBar.list` 四项顺序、中文 `text`、`pagePath` 不变，且**四项均须存在非空字符串 `iconPath` 与 `selectedIconPath`**；保留原四入口/全部路由存在/原生 tabBar/`custom!=true`/无 `custom-tab-bar`/原生标题栏/仅 Vant 1.11.7 等既有断言，不删除、不弱化。
- **资源断言**：8 个路径均为**合法本地包内路径**（相对小程序根、不含网络 scheme/协议相对地址、不越出包根、归一化后落在包内）；对应文件**真实存在、非空且 ≤40KB**；为**有效 PNG**（签名与结构可解析），尺寸符合合同（81×81px）；**含非透明像素**（非空白/纯透明图）；**普通态与选中态颜色可区分**且分别对应配置色 `#697880`/`#315a78`（允许抗锯齿/压缩引起的近似，但须有可量化容差与可读回的主色证据）；普通/选中资源为不同文件/不同内容。
- **发布包纳入**：断言/核对图标资源能进入小程序发布包——不被 `miniRoot`/`miniprogramRoot`/`packOptions.ignore`、项目打包忽略规则或等价配置排除，路径解析以小程序根为准；测试依据受控仓库文件与真实打包规则，**不修改、不提交、不还原用户本地 `apps/miniapp/project.config.json`**。结构测试只测文字/标签通过不能签图标通过。
- **测试敏感性（红灯证明）**：新增/加强的图标断言必须能对**基线缺图标状态**失败——在 `04bfa9d3`/代码 `b80c7a8b` 的 `tabBar.list` 四项无 `iconPath`/`selectedIconPath` 上运行须记录失败断言/失败计数（red），修复后同一测试通过（green）；不得写永真/自证式断言或仅检查字符串非空而放过假资源。
- **执行范围**：实现者/验证者运行相关**定向小程序测试**（结构/资源新增与既有受影响用例）、`npm run check:preflight`、必要 `npm run build`；组合 worktree 跑定向 miniapp 相关测试/构建/预检。记录命令、原始数字、exit code、日志路径与 SHA。**不跑完整 `npm run test`、不跑完整 E2E、不跑最终 L3**（本批非合并队列）；纯文档批不跑 E2E，不把未运行写成通过。测试改动与产品改动同等评审/登记，禁止 retries/fixme/放宽阈值掩盖。

### 16.4 交付与证据合同

- **新 P13 SHA**：实现落**新 P13 代码提交 SHA**（仅 NAV-01 所需 `apps/miniapp` 配置/资源/测试等，记录父提交、变更文件清单、逐文件归类），并记录 P13 最终 HEAD（含正式 docs 回填）；原 `04bfa9d3`/`b80c7a8b` 不原地改。
- **新 local-only 组合 SHA**：以已审计 local-only 组合 `06329eda` 为基础，新建独立 worktree **`.local/p13-wx-nav-work`** / branch **`integration/p13-wx-nav`**，合入新 P13 HEAD 形成新 local-only 组合 SHA；记录 merge base、parents、冲突解决文件、最终 tree 与三方树审计（证明相对 `06329eda` 仅本批 NAV-01 允许变更、无其他产品/业务代码擅改；组合若需调整集成衔接文件须逐项列明并审计）。**不改 master `35fb6f29`、不改旧组合 `06329eda`/旧 worktree、不改 P13 源分支历史、不改用户配置**；不合并 master、不推送；该组合 SHA 为 local-only，不称最终合并候选。
- **验收副本最小同步**：只将 NAV-01 所需文件（`app.json`、新增包内 tabBar 资源等运行所需，列明同步清单与前后哈希）最小同步到 `.local/p13-wx-acceptance/project`；**保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、验收副本本地配置**；不整目录覆盖、不还原/重置用户配置、不停服/不重启 4336、不写验收业务数据/不清库。提供 **source 新 P13 代码 SHA、新组合 SHA、验收副本 三者一致**证据：`app.json` `tabBar.list` 四项与 8 个资源内容/哈希一致、非本批文件无差异或差异已列明；并记录 4336 健康/验收库保护前后对照。
- **实际 DevTools 证据（390×844 与 320×568 共 8 个底栏状态）**：在**实际验收环境 DevTools**（验收副本、4336 API、AppID `wx539425b4fa0aacac`）的 `390×844` 与自定义 `P13-WX 320x568` 两个视口，**逐一点击四个主 Tab**，每个视口覆盖 4 个选中态，共 **8 个选中状态**；每状态保留**包含完整底栏+页面底部的原始截图**（不裁剪、不合成，另附首屏/滚到底部的页面底部证据），并记录**点击与路由日志、视口尺寸/设备、页面/选中索引状态**；逐一核对普通/选中图标加载正确、颜色与配置一致、中文标签完整、当前 Tab 高亮与页面一致、点击切换成功、安全区正常、最后卡片/操作入口/末屏内容不被底栏遮挡。截图/日志存 `.local/evidence/p13-wx/`（不进 Git）。
- **独立功能验证报告**：由非实现者 verifier 独立验证——配置/资源源码与哈希、结构/资源测试敏感性（基线 red→修复 green）、定向测试/preflight/构建、发布包纳入、三者一致性、实际 DevTools 8 状态证据、边界与回归；给出 PASS/FAIL、findings（must-fix 必须关闭）、原始数字与证据指针，落 `.local/evidence/p13-wx/`。
- **独立设计复验报告**：由非实现者 designer 对照正确完整原型复验，**把公共壳作为单独验收项**：原生标题区、底部四 Tab、普通/选中态图标、选中高亮一致、bottom 安全区、内容底部留白/最后内容不遮挡；逐项给出判定与 390/320 证据指针。不得只签局部指标区域、单测绿或文件哈希；实施者不得给自己签 PASS。结论只覆盖本批范围，不代签小程序整体视觉完整通过/用户实际验收。
- **关闭证据与正式 docs 回填**：关闭证据 `.local/evidence/p13-wx/s2-review/closure-nav.md`（由收口任务新增，不覆盖旧证据）；正式 docs 回填 `P13_WX_SPEC` §16.6、`P13_WX_ACCEPTANCE` §21（WX19-A…F 状态与 §21.1 关闭记录）、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.23（历史只增不改）。

### 16.5 边界与不做项

- 不改 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移；不改原趟保护、UUID/正文、共享 API、库存确认链与 Web 唯一确认语义；不新增依赖、不引新 UI 库/字体；不扩 D5（整本目录/按型号/关联库存）/B9（文件打印）/D6（真实微信/域名/真机/HTTPS）。
- 不合并 master、不推送、不上传体验版、不正式发布、不重建预览、不迁移共享或生产库；不停止/重置 4336 验收服务、不清库、不写业务数据/用户数据；不暂存/提交/还原用户本地 `apps/miniapp/project.config.json`。
- 不跑完整 `npm run test`、不跑完整 `npm run test:e2e`、不跑最终 L3；完整测试不作为本批调试回路。
- 不代签真实微信/真机/HTTPS/合法域名/真实 `wx.login`/D6/用户实际操作体验/小程序整体视觉验收。**修复前整体视觉 OPEN；完成后仅本批范围交外部复核**，旧 R1/S2P/收尾批限定 PASS 仅供其原范围引用，不得外推。

### 16.6 收口记录（2026-12-21，本批内部验证 + 设计复验通过，待外部复核）

> 以下由收口任务 t6 按实际提交与独立报告回填，替代合同登记时的占位；§16.1–§16.5 合同口径不变。**NAV-01 本批范围由 OPEN→CLOSED（本批内部验证 + 设计复验通过，待外部复核）；不等于小程序整体视觉验收通过**，修复前整体视觉未完成，旧 R1/S2P/收尾批限定 PASS 保留原范围，交外部复核。关闭证据 `.local/evidence/p13-wx/s2-review/closure-nav.md`、收口报告 `.local/evidence/p13-wx/nav-close/close-report.md`。

- **新 P13 代码 SHA（t2）**：`8f03fe2598b6d5c98a8f7dd802ac669426fbd0a6`（父 t1 合同 docs `6521442b333a3a2a6ebc433cb4930bba8b4682bf`，tree `ad250e412d0a5eada08ff7e6313535a4217120dd`，subject `fix(p13-wx): add native tabbar icons for four main tabs`，提交时间 2026-12-21T15:06:13+08:00）。`git show --stat`：10 files changed, 649 insertions(+), 4 deletions(-)，全在 `apps/miniapp`：`app.json`（四项各加 `iconPath`/`selectedIconPath`）、`assets/tabbar/` 8 个 PNG（发货 `tab-outbound*.png`、库存 `tab-stock*.png`、单据 `tab-docs*.png`、我的 `tab-mine*.png`）、新增 `tests/tabbar-icons.test.cjs`（645 行/6 项）；`structure.test.cjs` 未改；无 API/后端/契约/Web/PDA/迁移/依赖/字体/UI 库/页面逻辑改动。
- **P13 最终 HEAD**：代码 SHA `8f03fe25…` 之上的收口 docs-only 提交（父 `8f03fe25…`，仅六份 docs）；提交内容无法包含自身 SHA，完整 40 位及实际 `git rev-parse HEAD` 结果见 `closure-nav.md` §1 与 `nav-close/close-report.md`。工作树仅剩既有用户本地 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f64…0ea35e`，未暂存/提交/还原）。
- **图标方案/资源**：取自正确完整原型 tabs/symbol（HTML SHA-256 `935e89f5…073c38`，第 3015 行 tabs、第 695 行四 symbol）：发货 `CarOutlined`、库存 `InboxOutlined`、单据 `FileTextOutlined`、我的 `UserOutlined`；以原型 path+viewBox 4× 超采样生成 81×81 8-bit RGBA 透明底 PNG，普通态非透明像素精确 `#697880`、选中态精确 `#315a78`，同入口普通/选中同 alpha 仅换色，四入口字形互异；8 文件 530–1409 字节（≤40960）、透明占比 66.6%–79.6%、四边留白 4px；原生 `tabBar` 既有颜色/背景/边框/中文标签/顺序/`pagePath` 不变，`custom` 未启用、无 `custom-tab-bar`；未新增依赖/字体/UI 库，无网络图/emoji/SVG/临时字形。详见 `.local/evidence/p13-wx/nav-impl/report.md`。
- **测试/定向验证（t2，`.local/p13-wx-work`）**：结构+图标 `node --test apps/miniapp/tests/structure.test.cjs apps/miniapp/tests/tabbar-icons.test.cjs` **10/10 pass，exit 0**（Node 141.15ms/墙钟 239.8ms）；`apps/miniapp/tests/*.test.cjs` 显式 29 文件全量定向 **330/330 pass，fail 0/skipped 0，exit 0**（墙钟 1324.4ms；既有 324+新增 6；**非**根 `npm test`）；`npm run check:preflight` **exit 0**（typecheck api/web/scripts、check:copy、design-tokens `新增 0`、hover-tooltip `裸 DOM title 0`；墙钟 58.52s）；`npm run build` **exit 0**（typecheck+`@wms/web max build`，Webpack Compiled successfully 39.13s；墙钟 99.42s）；`git diff --check` exit 0。基线敏感性：临时副本以 `04bfa9d3` 缺图标 `app.json` 运行新测试 **exit 1，6 tests/2 pass/4 fail**；修复后同测试 6/6 pass；实现者另 12 个缺陷变异全部被拦截（空文件、80×81、>40KB、错色、不透明底、路径穿越、project/private `packOptions.ignore`、`custom=true` 等）。原始日志 `.local/evidence/p13-wx/nav-impl/logs/`；t4 独立复核日志数字一致；t3 未跑 build（必要 build 已由 t2 source 执行）。
- **新 local-only 组合（t3）**：worktree `.local/p13-wx-nav-work`，branch `integration/p13-wx-nav`，merge commit **`a4c155fdd6e418abfb051d47bc022cf8e2ca8aa8`**，tree `ed989a78430135a32f223d87c908c74b27003a53`，parents `06329edafe0341d16995639093dd2189ac19e9c4`（旧已审计组合）+ `8f03fe2598b6d5c98a8f7dd802ac669426fbd0a6`（新 P13 HEAD），merge-base `41342a0fa3506ac3660a719e2f11b2bf53c85fad`，`--no-ff`、无适配提交；`IMPLEMENTATION_PLAN`/`TEAM_TEST_GOVERNANCE` 两处双方追加冲突 keep-both，保留双方全部新增；相对旧组合 `06329eda` 仅 16 文件（miniapp 10+docs 6：16 files changed, 781 insertions, 11 deletions），无产品擅改；组合 `apps/miniapp` 138/138 跟踪文件 blob/mode 与 P13 `8f03fe25` 一致（`git diff 8f03fe25 a4c155fd -- apps/miniapp` 空）。**未改 master `35fb6f29`、旧组合 `06329eda`/旧 worktree、P13 源；未合并 master、未推送；local-only，不称最终合并候选。** 该组合包含代码 SHA `8f03fe25`，不含其后的收口 docs-only 提交（正常）。组合定向：`structure+tabbar-icons` **10/10 pass exit 0**（414.1ms）；显式 29 文件 **330/330 pass exit 0**（1297.9ms）；`check:preflight` **exit 0**（44.37s；前两次 exit 2 为 worktree 环境准备：stale `@wms` junction、未生成 `.umi`，日志保留、未改源码/断言）；未跑 build/完整 test/E2E/L3。详见 `.local/evidence/p13-wx/nav-integration/report.md`。
- **验收副本最小同步/一致性**：`.local/p13-wx-acceptance/project` 仅同步 10 个文件（`app.json`、8 PNG、`tests/tabbar-icons.test.cjs`），源文件 130→139（新增 9+变更 `app.json`，removed 0，其余 129 既有文件哈希不变）；10/10 源=目标哈希一致。保留 `project.config.json` AppID `wx539425b4fa0aacac`（SHA-256 `2f3b5a4d…b65754`）、`project.private.config.json` 自定义设备 `P13-WX 320x568`（320×568/dpr2，`1827afb4…e2d51`）、`config.js` API base `http://127.0.0.1:4336/api/v1`（`1ed1f0b9…0e90dde`）、`miniprogram_npm` 466 文件/421,950 字节；4336 PID 34328 health 全程 200，未重启/停服/重置/清库/写业务数据。验收副本 vs P13 `8f03fe25`：138 跟踪文件 missing 0，136/138 内容一致（128 原始+8 仅换行规范化），仅 `config.js`/`project.config.json` 预期本地配置差异 + gitignored `project.private.config.json`；验收副本只读定向 10/10 exit 0。验收副本 `app.json`/测试工作副本文本为 CRLF raw 哈希故与提交 blob raw 不同，按 LF 规范化/Parsed JSON 与源一致；8 PNG 原字节逐一相同。
- **实际 DevTools 8 状态（t3）**：实际验收 DevTools 窗口 `maozhi-wms-miniapp`（673×919）+ 验收副本 + 4336；逻辑视口 390×844（iPhone 12/13 (Pro)，windowHeight 671）与自定义 `P13-WX 320x568`（windowHeight 446）；每视口按库存→单据→我的→发货真实 CUA `win.click` 底栏四次，**8/8 `success=true`、routeChanged=true、route+title 一致**；两视口各四选中态=8 状态、32 张状态 PNG（首屏/底部原始+整窗）+3 张初始/终态整窗、8 份 state JSON；`final-audit` **189/189**。8/8 底部 `scrollTop==maxScroll`、末内容 `bottom≤windowHeight`、下方越界数 0、无横向溢出；余量 390：发货 50.5/库存 50.5/单据 50.2/我的 63.9px；320：发货 16.5/库存 16.5/单据 16.0/我的 30.3px。原始模拟器 PNG 为窗口缩放输出（390→301×650、320→365×648，逻辑视口以 systemInfo 为准），整窗 673×919。透明记录：会话全程自然已登录，未过期/未重登/未退出；未写业务数据；结束恢复 390/发货/已登录/health200；320 余量最小 16.0px 与「我的」最近查看首条既有单行省略为观察，非遮挡。证据索引 `.local/evidence/p13-wx/nav-devtools/index.md`；点击日志 `click-log.json`（事件 #1–#8）。
- **独立功能验证（t4）**：verifier（非实现者/非证据作者）`nav-verify-report.md` **Verdict=PASS，must-fix findings 0**；独立证据 `.local/evidence/p13-wx/nav-verify/`。独立解码/探针：三处一致，8 PNG 81×81 RGBA8 透明底、530–1409B、普通 #697880/选中 #315a78 零偏差、同入口 alpha 相同、四组互异；原型 4 symbol 独立渲染比对对角 softIoU 0.9845–0.9936、非对角 ≤0.2579；ignore 规则 0。独立复跑：source/combo/acceptance 定向 10/10 exit 0；source/combo 显式 29 文件各 330/330 exit 0；独立变异 25 例全部符合预期（对照 6/6 pass；基线 `04bfa9d3` 缺图标 app.json exit 1/2 pass/4 fail；其余 23 缺陷全部被拦）；原始日志数字复核一致。独立自点 DevTools 两视口四 Tab 8/8 成功，自存 8 原始+10 整窗图，结束时恢复 390/发货。integrator 证据独立审计 377/377。残余 low/info 见 t4 §7（320 余量 16px、320 我的既有省略、390 我的 `.page` 0.1px 子像素、两处 t2/t3 报告哈希口径注记、首次独立采集环境失败已归档重跑），均不阻断。
- **独立设计复验（t5）**：designer（非实现者/非 t3 证据作者）`nav-design-review/review-report.md` **Verdict=pass，must-fix 0，principle gap 0**；**公共壳单独验收项 pass：A1 原生标题区、A2 底部四 Tab 结构与图标、A3 中文标签/顺序/可读性、A4 选中态与高亮一致、A5 安全区、A6 内容底部留白与页面底部，6/6 aligned**；2 视口×4 页=8 状态、首屏+底部 16 画面，逐张审阅 t3 16 原始+16 整窗 PNG，click-log 8/8，state JSON 独立汇总，8 资源独立解码、原型 4 symbol 独立重渲染 alpha 差 ≤1/255、16/16 选中槽像素一致；designer 另行在 DevTools 完成 8 次真实 CUA 点击自拍 16 原始+16 整窗+8 JSON，独立审计与 t3 全部一致（底部余量同值、8/8 atBottom、无横向溢出），终态 390/发货/已登录/health200，三配置哈希未变。acceptable deviations D-01…D-05（普通色 #697880 代替原型 muted #52616d 属契约允许、原生 tabBar 字体/高度/反馈、图标槽略大、原生标题胶囊、页面既有内容差异）；残余 R-01…R-06（low/info：普通色对白 4.57:1、320 余量较紧、320 我的既有省略、原始截图缩放、原型示例数据差异、仅本地模拟器）。首次自测采集因宿主 CLI 失败弃用重采，非产品 finding。
- **关闭/边界**：关闭证据 `.local/evidence/p13-wx/s2-review/closure-nav.md`；NAV-01 本批范围 **CLOSED（本批内部验证+设计复验通过，待外部复核）**。**不签小程序整体视觉验收通过**：修复前整体视觉未完成；本关闭仅覆盖 NAV-01，交外部复核；旧 R1/S2P/收尾批限定 PASS 保留原范围。不改 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移；不扩 D5/B9/D6；不合并 master/不推送/不上传体验版/不发布/不重建预览/不迁移共享或生产库/不跑完整 E2E 或最终 L3；不代签真实微信/真机/HTTPS/用户实际验收。

## 17. P13-WX PA-01/PA-02 P1 修复批合同（2026-12-21，全页面审查 page-audit-8f03fe25）

> 依据：共享全页面与改进审查 `.local/evidence/p13-wx/page-audit-8f03fe25/review.md` 与 `findings.json`（审查日期 2026-12-21；审查对象 P13 产品代码 `8f03fe25` 与验收副本运行态；审查记录时 P13 HEAD `7f1eb32f`）。审查结论：**2 项需修复（PA-01、PA-02，均 P1，状态 OPEN）**，两项修复并复验前不建议把本轮页面体验审查记录为整体通过；可选体验改进（catalog 文案去重、320 首屏、整页字体/动态字体）不阻断、不在本批。本批为**只处理 PA-01 与 PA-02 的最小修复批**，由用户已给的范围内连续开发授权执行，先登记合同再修复、独立验证、设计复验与关闭。台账：`P13_WX_ACCEPTANCE` §22 / WX-20；`DECISION_LOG` P13WX-36；`TEAM_TEST_GOVERNANCE` §31.25。**合同登记时 PA-01/PA-02 均 OPEN；整体页面体验审查未通过；旧 NAV-01/R1/S2P/收尾批的限定 PASS 只保留原范围，不外推整体。**

### 17.1 依据、基线与问题事实（2026-12-21）

- **只读基线**：P13 worktree `.local/p13-wx-work`，分支 `codex/P13-WX`，HEAD **`7f1eb32fa8351e5f519db51eaf087bf69aa60f4f`**（代码 **`8f03fe2598b6d5c98a8f7dd802ac669426fbd0a6`**，即 NAV-01 图标修复；其后的 `7f1eb32f` 为 NAV-01 关闭 docs-only 提交；NAV-01 已在本批范围关闭、待外部复核）；master **`35fb6f29dc13ecca113bab904b05b4d4a7a2b070`**（未动）；已审计 local-only 组合 **`a4c155fdd6e418abfb051d47bc022cf8e2ca8aa8`**（worktree `.local/p13-wx-nav-work` / branch `integration/p13-wx-nav`）；验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、develop API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、本地 `project*.json`/`config.js`/`miniprogram_npm` 必须保护）。P13 worktree 已有用户本地 `apps/miniapp/project.config.json` 修改（`M`），本批**绝不暂存/提交/还原**。
- **PA-01 事实（P1，OPEN）**：320 宽度下选件重数量“总件数”弹窗父级按钮各 **114×44**（`x=42..156` 与 `x=164..278`），Vant 内层实际可见 `.van-button` 各 **184×44**（`x=42..226` 与 `x=164..348`）→ 内层互相重叠约 **62px**、第二个按钮右侧越出 320px 视口 **28px**；审查另记录复核待确认双按钮同样重叠且右侧超出视口，手输/扫码待确认卡与库存“按标签找货”弹层为同类待逐项复核范围；390 宽度对应实测未超出屏幕。证据 `320-bucket-total-dialog.png`、`320-review-pending-INJECTED.png`、`320-manual-pending-INJECTED.png`、`320-bucket-dialog-rects.json`、`320-review-pending-rects.json`、`320-label-rects-final.json`、`390-label-rects-final.json`（合成注入状态已标 INJECTED）。
- **PA-02 事实（P1，OPEN）**：库存页输入不存在的型号“绝不存在的型号TEST”、**未**提交键盘搜索时，`keyword` 与 `appliedFilterText` 已立即变为新词，但库存列表仍为 **9** 项、结果快照仍为旧 `sha256:93c8…c7af`、网络请求数仍 **24** 未增；随后 `searchNow` 才使列表变为 **0** 项、快照更新为 `sha256:1b3e…e8b7`、请求数 **25**。界面把未提交草稿当成“已应用条件”，旧列表被误读为匹配新词。证据 `320-stock-draft-proof.png`、`stock-draft-proof.json`、`320-stock-empty-search.png`。
- **口径与透明说明**：审查中的错误/待确认/合成状态为运行时临时注入并已标 `INJECTED`，不是真实后端故障、真实微信或真机验收；本批 DevTools 证据沿用该标注纪律。审查实际进入详情刷新了本机 `maozhi_recent_orders` 最近查看记录，因未另存最初序列，本批**不重建、不猜测改写**该本地记录，并透明说明；无证据表明验收库业务表被审查写入。全部结论只覆盖本地验收副本/模拟器，不等于真实微信/真机/HTTPS/生产/用户实际验收。

### 17.2 PA-01 合同：所有随视口伸缩的 van-button 行内部跟随 host/父容器

- **根因**：`class="btn-grow"` 落在 `van-button` 自定义组件 **host** 上；host 以 `flex:1;min-width:0` 收缩到 114 宽，但组件内部真正可见/可点击的 `.van-button` 仍按固有宽度 184 渲染，未跟随 host 收缩，导致相邻内部按钮相互覆盖并越出弹窗/卡片/视口。仅改 host 宽度或以 host 外框矩形替代测量不能证明修复。
- **范围：所有随视口伸缩的 van-button 行**（至少下列；实现时**全量扫描** `apps/miniapp/pages/**/*.wxml` 及样式，凡 `.btn-grow`/伸缩行内的 `van-button` 一并纳入，并在实现报告列明最终清单）：`pages/bucket/index.wxml` L20-21、L260-261；`pages/line-record/index.wxml` L20-21、L139-140、L230-231；`pages/manual/index.wxml` L20-21；`pages/scan/index.wxml` L20-21；`pages/review/index.wxml` L21-22、L329-330；`pages/mine/index.wxml` L6-7、L21-22；`pages/stock/index.wxml` L507-514（审查给出的 507–516 区间，含“按标签找货”弹层）；以及全量扫描出的同类 `.btn-grow` van-button（含换包弹窗、复核/手输/扫码恢复卡、总件数弹窗等）。单按钮 `block` 行属不回归范围。
- **修复要求**：使组件**内部真正可见/可点击的 `.van-button`** 跟随 host/父容器收缩并填满 host。**优先 Vant 官方 `block` prop**（`.van-button--block{display:flex;width:100%}`）与 host `.btn-grow{flex:1;min-width:0}` 配合；每一处受影响的伸缩行 `van-button` 显式声明真值 `block`；或采用经独立验证与设计复验**证明等价**的方案（须记录依据与对比）。**明确禁止**：只改 host 宽度、`overflow:hidden` 等裁切遮挡、删除按钮、缩短/隐藏按钮文案、缩小字体/字号规避、修改 Vant 库源码或 `miniprogram_npm` 资源、引入新 UI 库/字体。
- **布局验收（320×568 与 390×844 均须实测）**：所有受影响行内部 `.van-button` 矩形完整落在其父容器/弹窗/卡片内且落在视口内（`left ≥ 父容器 left`、`right ≤ 父容器 right` 且 `right ≤ 视口宽`）；相邻内部按钮不重叠且间距正常（前一 `right ≤` 后一 `left`，保留既有 gap）；每个内部按钮宽≈其 host 宽（填满 host）；触控高度 `≥44px`；按钮文字完整、不截断、不换行到被裁切；“取消/次操作”与主操作各自**内部中心点**可独立命中且可独立点击（分别验证，不用 host 外框矩形代替内部按钮实测）；不把上一行受影响行挤出/遮挡。合成注入状态须标注 `INJECTED`、不写业务库。单按钮 `block` 行与未受影响行不回归。
- **结构回归测试**：新增/更新定向结构测试（如 `apps/miniapp/tests/` 下新 `btn-grow-block.test.cjs` 或等价），**扫描所有 `pages/**/*.wxml`**，凡 `<van-button ...>` 的开始标签其 `class`（静态或含 `btn-grow`）包含 `btn-grow` 时，必须带**真值** `block`（裸 `block`，或 `block="{{true}}"` / `block="true"`）；缺 `block`、`block="{{false}}"`、`block="false"` 及其他非真值必须失败并给出 `file:line`。测试须对**基线（`8f03fe25`/`7f1eb32f` 缺 `block` 的 WXML）必败**、对“移除任一 `block`”的变异必败，修复后同一测试通过；不得写永真断言。结构回归不替代实际 DevTools 内部 rect 审计：两者都必须是证据；并保留确认“取消”与主操作各自可独立点击的证据。不回退既有 `structure.test.cjs`/`tabbar-icons.test.cjs`（NAV-01 不回归）。

### 17.3 PA-02 合同：库存搜索“草稿 keyword”与“已应用关键词/结果快照”分离且同源

- **根因**：`apps/miniapp/pages/stock/index.js` L492-495 的 `keywordChanged` 立即调用 `updateFilterMeta`，使 `appliedFilterText` 等“已应用”派生随每次键入变化；而列表/快照只在 `searchNow`（L535）或 `load` 时更新、重载，文案把草稿当成已应用条件。`pages/stock/index.wxml` L56-57 呈现 `appliedFilterText`、L25 绑定搜索提交事件。
- **范围**：以 `apps/miniapp/pages/stock/index.js` 为主，及必要的 `pages/stock/index.wxml`/`index.wxss`/文案与必要测试；不改 API/后端/契约/快照校验/安全语义/权限/依赖，不改库存数量/确认/作业记录语义，不新增业务规则。
- **状态模型要求**：区分“正在编辑的草稿 `keyword`”与“已应用关键词”（独立保存的已应用条件字段或等价单一事实源）；`appliedFilterText`、筛选计数、`filterLabel`、`clearableEmpty`、空态、列表、快照版本等**一切“已应用”派生只来自已应用条件**，不得从草稿计算。输入变化只更新草稿 `keyword`，不触发查询，不改已应用摘要/计数/列表/版本/请求数。
- **未应用提示**：当草稿与已应用关键词（按既有空白规范化口径比较）**不同**时，库存页必须有明确可见的“未应用/按搜索键查询”类提示（具体文案/位置与既有样式协调、集中在文案表/现有口径内，不得引入新 UI 库/字体），使旧列表不被误读为匹配草稿；草稿与已应用相同、或提交/清除/重置后提示必须消失（true/false 两态均有测试与 320/390 可见性截图）；提示为只读文案，不新增自动查询。
- **提交与查询规则**：
  - `searchNow`：把当前草稿提交为已应用关键词，并发起**单次**新的、一致快照的请求；**加载中（pending）不得保留旧列表冒充新结果**（清空/进入明确的加载态，使旧列表不可见或不与新条件同屏）；成功、空结果、失败/重试均使已应用摘要、空态提示与列表来自**同一已应用请求/快照**（失败时显示错误/可重试状态，不显示旧列表为新结果；重试只用已应用关键词）。
  - `applyFilters`（筛选面板“应用筛选”）同样提交当前草稿为已应用，并与其余筛选条件一起发起一致快照请求（不产生两次请求）。
  - `ownerChange`/`warehousePicked` 等**即时筛选**触发只使用已应用关键词，不静默采用未提交草稿；其新请求/新快照与更新后的已应用摘要同源。
  - `clearSearch` 清空草稿与已应用关键词并重载；`resetFilters`/`clearAllFilters` 同时清空草稿与已应用关键词并按其既有语义重载。
  - `retry`、`onShow`、下拉/刷新 `refresh`、库存明细、按标签找货、`snapshotParams`、`scopeKey`、`labelKey` 等一切请求/快照键/查询只使用**已应用关键词**；草稿不得泄漏进请求参数、快照键、scope/label 键或标签弹层。
  - 保留既有“一致快照单请求”、校验/阻断、竞态取消/过期响应丢弃等语义与相应测试；**不新增自动防抖查询**（输入仍不自动发请求）；若实现认为必须改为防抖查询，须先报 lead 并证明不增加请求面、不改快照语义，经批准并回填合同后才可做。
- **状态机测试（新增/更新，已有测试不得放宽/删除）**：至少覆盖——输入前初始态；编辑中（草稿变、已应用摘要/计数/列表/版本/请求数均不变、提示出现）；提交中 pending（不得把旧列表显示为新结果、仅一次请求）；成功（新摘要/列表/快照同源）；空结果（空态与已应用词一致）；失败与重试（错误态、重试只用已应用词、不显示旧列表为新结果）；清除（`clearSearch`）；重置（`resetFilters`/`clearAllFilters`）；`applyFilters` 提交草稿；`ownerChange`/`warehousePicked` 不采用草稿；草稿提示 true/false；空白输入沿用既有 trim/规范化口径；草稿不进入 `snapshotParams`/`scopeKey`/`labelKey`/明细/按标签找货请求；单请求/竞态既有断言保持。测试须对修复前基线 `8f03fe25` 必败（red）并对相应变异敏感，修复后通过（green）。

### 17.4 测试、预检与构建合同

- 新增/更新定向测试：PA-01 结构回归（§17.2）+ PA-02 状态机（§17.3）；测试改动与产品改动同等评审/登记，说明调用方回归与覆盖是否降低；禁止删断言、加 retries/fixme/固定 sleep 或放宽阈值掩盖。
- 实现者/验证者在 P13 源（及组合 worktree）运行：`apps/miniapp/tests` 下**显式文件清单的全量定向**（`node --test apps/miniapp/tests/*.test.cjs` 或逐个列明，**不是**仓库根 `npm run test`）；定向 structure/tabbar（NAV-01 不回归）；`npm run check:preflight`；`npm run build`；`git diff --check`。记录命令、原始数字（pass/fail/skipped）、exit code、耗时、日志路径与 SHA。
- 记录 PA-01 结构测试与 PA-02 状态机测试**基线 red → 修复 green** 的实际失败断言/计数，以及变异敏感性（如移除 `block`、`block="{{false}}"`、误把草稿写回已应用、pending 保留旧列表、owner/warehouse 采用草稿等变异被拦截）。基线/变异验证使用临时副本或隔离方式，不改用户配置、不入库。
- **不跑**完整 `npm run test`、完整/定向 E2E、最终 L3（本批非合并队列；纯 docs 批不跑 E2E，不把未运行写成通过）。L2 构建/preflight 通过不等于 L3，也不等于可合并。

### 17.5 交付、组合、验收副本、DevTools、独立复验与关闭

- **新 P13 代码 SHA**：实现落新的 P13 代码提交（仅 `apps/miniapp` 本批必要 WXML/JS/WXSS/文案/tests，逐文件清单与归类、父提交）；记录 P13 最终 HEAD（含正式 docs 回填）；旧 `8f03fe25`/`7f1eb32f` 不原地改。
- **新 local-only 组合 SHA**：以上一已审计组合 **`a4c155fd`**（`.local/p13-wx-nav-work` / `integration/p13-wx-nav`）为基础，新建独立 worktree **`.local/p13-wx-pa-work`** / branch **`integration/p13-wx-pa`**，以 `--no-ff` 合入新 P13 HEAD 形成新 local-only 组合；记录 merge base、parents、冲突解决文件、tree、三方树审计与相对旧组合 `a4c155fd` 的差异（证明仅本批允许变更、无其他产品/业务擅改）；**不改 master `35fb6f29`、旧组合/旧 worktree、P13 源历史、用户配置**；不合并 master、不推送、不称最终合并候选。
- **验收副本最小同步**：仅将 t2 改动文件（列明同步清单与前后哈希/内容核对）最小同步到 `.local/p13-wx-acceptance/project`；**保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project*.json`/`config.js`/`miniprogram_npm` 与本地配置**；不整目录覆盖、不 `reset`、不清库、不停 4336、不写业务数据、不退出/解绑账号；登录过期按既有开发兼容流程处理并透明记录。提供源/新组合/验收副本一致性与 4336/验收库保护前后对照。
- **实际 DevTools 证据（390×844 与 320×568）**：在实际验收环境 DevTools（验收副本、4336 API、AppID `wx539425b4fa0aacac`）两个视口复验：**PA-01** 内部 `.van-button` rect 审计覆盖全部受影响行（总件数弹窗、换包弹窗、复核/手输/扫码待确认或恢复卡、我的/扫码/手输/本行记录/条码资料/库存“按标签找货”及全量扫描出的同类），含父容器 rect、内部 rect、重叠/越界判定、宽≈host、高≥44px、文本完整、取消与主操作内部中心独立命中/点击证据与截图；合成注入态标 `INJECTED`。**PA-02** 在库存页记录输入前、编辑中（草稿≠已应用、提示可见、请求数不增、摘要/列表/快照仍旧）、提交中 pending、成功、空结果、失败、重试、清除的状态、请求计数/参数、快照哈希/版本、摘要/提示/列表与截图，320 与 390 均须证明摘要与列表处于同一快照版本；失败/错误态可用不写业务库的受控方法（如请求拦截/合成错误，标明 INJECTED/模拟并透明说明）。同时做 **NAV-01 图标/公共壳无回归抽检**（四主 Tab 图标与底栏正常、无遮挡等，按原证据边界）。PNG/JSON/日志落 `.local/evidence/p13-wx/pa-*`（不进 Git）。
- **独立功能验证**：非实现者 verifier 独立验证代码 diff、结构/状态机测试敏感性与变异、定向测试/preflight/build 原始数字、三者一致性与配置保护、实际 DevTools 证据、边界与回归；给出 PASS/needs_revision（或 FAIL）+ findings（must-fix 必须关闭），报告落 `.local/evidence/p13-wx/`。
- **独立设计复验**：非实现者 designer 对照正确完整原型 `.local/evidence/wechat-full-prototype/WECHAT_FULL_PREVIEW.html` 复验，**受影响面（PA-01 按钮行在 320/390 的完整、不重叠、可读可点；PA-02 草稿/已应用/提示/空/错/加载态清晰一致）与公共壳回归作为单独验收项**，逐项给出判定与证据指针；结论 pass/needs_revision，不签整体页面体验/小程序整体视觉通过；实施者不给自己签 PASS。
- **关闭证据与正式 docs 回填**：关闭证据 `.local/evidence/p13-wx/s2-review/closure-pa.md`（收口任务新增，不覆盖旧证据）；正式 docs 回填 `P13_WX_SPEC` §17.6、`P13_WX_ACCEPTANCE` §22（WX20-A…F 状态与关闭记录）、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.25（历史只增不改）。

### 17.6 留待收口记录（合同登记占位，OPEN）

> 以下留待收口任务按实际提交与独立报告回填；§17.1–§17.5 合同口径不变。**合同登记时 PA-01/PA-02 均 OPEN、整体页面体验审查未通过；完成内部验证与设计复验后仅本批范围关闭、待外部复核，不记整体页面体验/小程序整体视觉通过。**

- 新 P13 代码 SHA / P13 最终 HEAD：待回填。
- 新 local-only 组合 SHA（`.local/p13-wx-pa-work` / `integration/p13-wx-pa`，基于 `a4c155fd`）与差异审计：待回填。
- 验收副本最小同步与配置保护（AppID/4336/P13-WX 320x568/project*.json/config.js/miniprogram_npm/4336 服务与验收库）：待回填。
- 测试/基线 red→green/变异/preflight/build 原始数字与日志：待回填。
- 实际 DevTools 390×844 与 320×568 证据索引（PA-01 内部 rect、PA-02 状态/请求/快照/截图、NAV-01/公共壳抽检）：待回填。
- 独立功能验证结论与 findings、独立设计复验结论（受影响面 + 公共壳单独验收项）：待回填。
- 关闭结论/边界（仅本批范围、待外部复核；不签整体页面体验/整体视觉/真实微信/真机/HTTPS/用户实际验收）：待回填。

### 17.7 实施、验证与关闭记录（2026-12-21，本批内部验证+设计复验通过，待外部复核）

> 以下按 t2/t7 实现、t3 组合/验收副本/实际 DevTools、t4 独立功能验证、t5 独立设计复验与 t6 收口实际证据回填；§17.1–§17.6 为合同登记时原文（§17.6 占位由本节替代，口径不变）。**PA-01、PA-02 由 OPEN→CLOSED（仅本批范围，本批内部验证 + 设计复验通过，待外部复核）；整体页面体验审查（14 路由）仍未通过/未完成，不将本关闭记为整体页面体验或小程序整体视觉通过；旧 NAV-01/R1/S2P/收尾批限定 PASS 保留原范围。**

- **新 P13 代码 SHA（最终）**：**`5c1e966d6e2b0b0a4fa4ae4eebddf91eac53db40`**（t7 repair，父 `746946b266823e052ce2c1ba15d76e9ee68b9192`，tree `895278d6b9525f672d04be062f10f232334fd18c`，subject `fix(p13-wx): enforce inner van-button width on narrow screens`；8 files changed, 132 insertions(+), 30 deletions(-)：7 个页面 WXML + `tests/pa-fixes.test.cjs`）。其下含 t2 提交 **`746946b266823e052ce2c1ba15d76e9ee68b9192`**（父 t1 合同 docs `cbaf174eb3b136a0a43756ea13f88fbf694540b1`，tree `2d3ef6761745ce1c0fe5f11ee5977688b8c1721e`，subject `fix(p13-wx): fix small-screen button overflow and stock search draft sync`；11 files changed, 1553 insertions(+), 33 deletions(-)）。P13 最终 HEAD 为代码 SHA 之上的本次收口 docs-only 提交（仅六份 docs；完整 SHA 见 `.local/evidence/p13-wx/pa-close/close-report.md` 与交付报告）。
- **代码改动范围（仅 `apps/miniapp` 11 文件）**：`pages/bucket/index.wxml`、`pages/line-record/index.wxml`、`pages/manual/index.wxml`、`pages/mine/index.wxml`、`pages/review/index.wxml`、`pages/scan/index.wxml`、`pages/stock/index.wxml`（PA-01 按钮 + PA-02 提示）、`pages/stock/index.js`（PA-02 状态模型）、`pages/stock/index.wxss`（提示样式）、新增 `tests/pa-fixes.test.cjs`（1,560 行/14 项）、更新 `tests/pages-smoke.test.cjs`（仅库存筛选断言按合同更新，未弱化）。**无 API/后端/契约/Web/PDA/迁移/依赖/Vant 源码/`miniprogram_npm`/`app.json`/`assets`/`app.wxss`/配置改动；未纳入用户本地 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f64…0ea35e`，未暂存/提交/还原）。**
- **PA-01 最终方案（含一次运行期修复）**：t2 对全量扫描出的 **27** 个 `.btn-grow` van-button（7 页 WXML：bucket 4、line-record 7（含原已带 `block="{{true}}"` 的 L118 组行撤回）、manual 2、mine 4、review 6、scan 2、stock 2）显式加真值 `block`（26 个新增 + 1 个原有），未改 host 宽度、未裁切/删按钮/缩短文案/缩小字号/改 Vant。t3 在真实 DevTools 实测证明**仅 `block` 不足**：内部 `<button>` 已带 `block="true"`/`van-button--block` 类，但微信原生 `button` 默认宽度规则优先级高于单 class `.van-button--block{width:100%}`，内部仍为 184px（320 总件数弹窗仍重叠 62px/右溢 28px）——上报 lead 后由 t7 追加新提交（不 amend/rebase）修复：27 个按钮全部保留真值 `block` 并新增 `custom-style="width: 100% !important; min-width: 0 !important;"`，经 Vant `customStyle` prop → `rootStyle` 输出到内部原生 `<button>` 的 inline style，以 inline `!important` 压过原生 184px 默认宽度，`width:100%` 相对 host `.btn-grow` 计算、`min-width:0 !important` 压过最小宽度；高度仍由 `.van-button--small` + `--button-small-height: var(--control-height)=44px` 决定。未改 `stock/index.js`/`stock/index.wxss`/`app.wxss`/Vant 源码/`miniprogram_npm`，未使用 font-size/overflow 规避。
- **PA-01 实际 DevTools 证据（最终代码 `5c1e966d`，验收副本 + 4336，`.local/evidence/p13-wx/pa-devtools/`）**：390×844 与 320×568 各 14 状态（bucket 待确认/总件数弹窗；review 待确认/商品行/换包弹窗；manual/scan 待确认；stock“按标签找货”弹层；line-record 待确认/组行撤回×2 行/普通行/换包弹窗；mine 待确认/已隐藏可恢复）→ 每视口 15 行 / 28 枚内部 `.van-button`，两视口合计 **30 行 / 56 枚实例全部 PASS**：内部 rect 左/右/宽=host（maxWidthDelta **0px**）、相邻内部重叠 **0px**、右溢父行 **0px**、右溢视口 **0px**、高全部 **44px**、同排对齐、间隙=既有 CSS gap（`.btn-row` 8 / `.sheet-actions` 10 / `.rv-item-actions` 6）、文字 rect 全部在内部按钮内。关键 rect：320 总件数弹窗父行 42..278，host=内部 **42..156 / 164..278（114×44）**、gap 8；390 总件数弹窗 **48..191 / 199..342（143×44）**、gap 8；320 库存标签弹层 **13..155 / 165..307（142×44）**、gap 10；390 标签弹层 **13..190 / 200..377（177×44）**、gap 10；320 mine 横幅 host=内部 27..157.5 / 165.5..296（130.5×44）。命中：t3 两视口各 14 状态=28 次 hit 运行全 PASS（安全动作真实坐标 tap：弹窗/弹层/换包取消与入口生效；可能写入的主操作/重试/撤回以计数 stub 替换 handler 后真实 tap 内部中心，命中=1、无真实 handler/网络），`requestsDelta=0`、`blockedWrites=0`；t4 独立复测每视口 32 步（22 stub-hit + 6 real-tap + 4 post-stub-state）全 PASS，合计 64 步。t3 `audit/final-audit.json` **107/107**、81 张 PNG 有效，t4 独立复核一致。
- **PA-01 修复前 RED 基线（保留）**：t2 代码 `746946b2`/组合 `8476ee28`（block-only）在真实 DevTools 实测仍红并保留 13 个 RED 状态：320 总件数弹窗 host 42..156/164..278、内部 **42..226/164..348（184×44）** → 重叠 62px、第二枚右溢视口 28px、超父行 70px（与审查 `320-bucket-dialog-rects.json` 数值一致）；320 标签弹层 host 13..155/165..307、内部 13..197/165..349 → 重叠 32px、右溢 29px；390 标签弹层内部右 384 > 父右 377（+7px）、间隙仅 3px。证据 `pa-devtools/state/pa01-*-RED-746946b2.json`、`raw/*RED*`。该 RED 基线说明仅静态断言 `block` 存在不能自证运行期修复，最终以 `5c1e966d` 的真实内部 rect 为准。
- **PA-02 最终实现（`pages/stock/index.js`）**：新增 `appliedKeyword`（已应用关键词单一事实源，只由 `commitKeywordDraft`（`searchNow`/`applyFilters`）、`clearSearch`、`resetFilters`/`clearAllFilters` 改写）与 `keywordDraftDirty`（按 `stockView.plainText` trim 口径比较草稿与已应用，只驱动未应用提示）；`keyword` 仅作输入框草稿（保留原文含首尾空格）。`keywordChanged(event)` 只 `setData({keyword, keywordDraftDirty})`，不调用 `updateFilterMeta`、不 `load`、不发请求。`updateFilterMeta` 强制以 `plainText(appliedKeyword)` 计算 `filterButtonText`/`activeFilterCount`/`filterLabel`/`appliedFilterText`/`clearableEmpty`；`hasActiveConditions()`、`scopeKey()`（→`labelKey()`）、`snapshotParams()`、明细 `loadDetail()`、标签 `runLabelSearch()`/`retryLabelSearch()`、返回列表重载、`onShow`/下拉刷新/失败重试/校验阻断等全部只读已应用口径。`commitKeywordDraft()` 同步已应用摘要但不自行发请求，由 `searchNow`/`applyFilters` 恰好调用一次 `load()`（单次一致快照请求；`applyFilters` 与其余已应用条件合并，无二次请求）。`load()` 进行中 `loading=true` + `neutralListData()` 清空 groups/汇总/`snapshotReady=false`/`snapshotVersion=''`，不保留旧列表冒充新结果；成功/零结果/失败/校验阻断均用同一已应用快照（失败/重试只用已应用词，草稿保留且继续提示）。`ownerChange`/`warehousePicked` 等即时筛选只用已应用词、不静默采用草稿；`clearSearch`/`resetFilters`/`clearAllFilters` 同时清空草稿与已应用并重载。纯空白已应用不生成 `keyword=` 参数、不计入计数/摘要/空态清除，请求/摘要/键沿用既有 trim 口径。未新增自动防抖查询；未改 `stockSnapshot.validateSnapshot`、`gate`、取消/过期响应丢弃、快照校验、服务端筛选或安全语义。
- **PA-02 未应用提示**：`pages/stock/index.wxml` 在 `.stock-tools` 内、已应用条件行之后新增只读 `wx:if="{{keywordDraftDirty}}"` 提示块 `.draft-hint`，文案“关键词尚未应用，按搜索键查询”，无 tap 绑定；不在筛选面板内（面板展开也可见）。`pages/stock/index.wxss` 新增 `.draft-hint`/`.draft-hint-text`，全部既有 theme token（警示色系与原型 amber 同值），无裸色值/新字体/新库；320/390 单行完整（文本 168×16.8；提示 rect 320 `14..306 × 103..127.8`、390 `14..376 × 103..127.8`），只在草稿脏时占位下推内容 32.8px、提交/清除/重置后完全消失，不遮挡搜索/筛选/结果/空态入口。
- **PA-02 实际 DevTools 证据**：t3（最终代码 `5c1e966d`，两视口各 6 组断言 PASS）：初始 9 组 `sha256:93c8df5455ef045043c99543b3a284ae0f74d0562e15ad6ac2240b6c8604c7af`；编辑中草稿=“绝不存在的型号TEST”、`appliedKeyword=''`、`appliedFilterText` 空、筛选 0、9 组/版本不变、请求 Δ0、提示可见；提交后同步中性态 `loading=true/snapshotReady=false/groups=0/snapshotVersion=''/listHasRows=false`、0 张旧卡片、+1 GET；零结果 `appliedFilterText`=新词、`groups=0`、“0 项商品 · 0 个仓库”、快照 `sha256:1b3e282f8c038e2e88a59cb7d9d399934efc65d62710ecba443357fbce31e8b7`、`clearableEmpty=true`、提示隐藏；`clearSearch` 后清空两者、恢复 9 组与 `sha256:93c8…c7af`。每视口仅 3 条 GET 200（无 keyword 基线、带 `keyword=` 提交、无 keyword 清除），`blockedWrites=0`。t4 独立两视口×14 阶段、各 **52/52 断言全 PASS**（合计 104）：另覆盖再次编辑、正向词 `H815B`（2 组、版本 `sha256:9dc47bdc1c60da401fdeca435b755d1b193572260f136d4b5e569ae623bcb381`、摘要/计数/2 张卡片同源）、草稿态 `ownerChange`（GET `?owner=OWN-JC` 不含 keyword、8 组、版本 `sha256:04f900c3…`）、`warehousePicked`（GET `?owner=OWN-JC&warehouseCode=WH-EH` 不含 keyword、4 组、版本 `sha256:6cff29dc…`）、`resetFilters` 恢复基线、**INJECTED** 模拟网络失败（`failNextSnapshot=1`，非真实后端故障；错误态文案“网络连接失败，结果未确认，请检查网络后核对或重试”、无旧列表、摘要仍为已应用词、可重试）、失败中再编辑（请求 Δ0、摘要/错误态不变、草稿 OTHER 保留且提示可见）、`retry` 只用已应用词（GET 不含 OTHER、恢复 `1b3e…e8b7` 同源、草稿仍保留并提示）；提交/清除/owner/warehouse/reset/retry 的 pending 由验证器 `__verifyGuard.hold` 受控延后（searchNow 7000ms、其余 6500ms，页面逻辑/请求未改）稳定观测中性态。全程仅 GET（320 至 retry 9 条、390 10 条，另含注入失败一条；final reset 后 10/11），`blockedWrites=0`。透明边界：DevTools 输入工具不回传 Vant change，草稿改用页面真实 `keywordChanged({detail})` 事件处理器；加载瞬时帧未截屏（同步 `p.data` 中性态 + 0 旧卡片 UI 量测 + 单测覆盖）；失败/重试为 INJECTED 模拟；即时筛选/明细/标签等分支由 t2 状态机测试与 t4 运行期覆盖，不写成全部真实后端交互。
- **测试/基线/变异/预检/构建原始数字**：新增 `tests/pa-fixes.test.cjs` 14 项（PA-01 解析器自检、结构回归、静态不变量；PA-02 静态 WXML/JS 与 (a)–(i) 状态机）；对基线 `7f1eb32f`（`apps/miniapp` 与审查对象 `8f03fe25` 相同）同一新测试 **tests 14 / pass 2 / fail 12，exit 1**，PA-01 列 **26 处 `block=缺失`**（PA-02 静态/行为按预期失败）→修复后 14/14。t2 source：定向 5 文件 **70/70**、miniapp 显式 30 文件 **344/344**、`npm run check:preflight` **exit 0**（126.16s，copy 禁用词 0/design-tokens 新增 0/hover 裸 DOM title 0）、`npm run build` **exit 0**（216.06s）、`git diff --check` exit 0；变异 M01–M15 **15/15** 被拦截。t7 最终代码：定向 **70/70**（duration 492ms/wall 0.63s）、miniapp 30 文件 **344/344**（wall 1.83s）、`check:preflight` **exit 0**（79.31s；Web 文件 900、新增 0；TSX 508、裸 DOM title 0）、`npm run build` **exit 0**（122.08s；严格类型检查 + Web 构建成功 `event - Build index.html`）、`git diff --check` exit 0；变异 R01–R13 **13/13** 被拦截（移除/弱化 `custom-style`、`width`/`min-width` 缺 `!important`、移除或 `block="{{false}}"`、夹带 `font-size`/`overflow:hidden` 规避、属性名误写 `customstyle` 等均失败）。t4 独立：源/组合定向各 **70/70**、miniapp 各 **344/344**、验收副本 **24/24**（pa-fixes+tabbar-icons+structure），全部 exit 0；独立变异 C00 14/14 绿、B00 2/12 red、V01–V23 **23/23**（PA-01 9 + PA-02 14）被拦截。组合环境/测试准备只复制依赖/生成物、不改源码/断言；组合未跑 build（t7 在提交前同一 tree `895278d6…` 跑过 build）；未运行完整 `npm test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建，t4 仅复核 t7 preflight/build 原始日志。`pages-smoke.test.cjs` 旧断言“ownerChange 请求带未提交草稿 keyword=B1”按合同替换为“不带 keyword、草稿保留、`keywordDraftDirty===true`、摘要不含 B1”，并新增显式 `searchNow()` 后 +1 请求带 `keyword=B1`、摘要含 B1 的断言；无删除/放宽/fixme/retry/sleep。
- **新 local-only 组合**：worktree `.local/p13-wx-pa-work` / branch `integration/p13-wx-pa`，最终 merge commit **`f135e32bfa720389ecb3593e209c2947b6c7d68a`**，tree `a02f2740e4a626eb15cdd7eab7f30aaeadf2b18d`，parents `8476ee28000bc6974eb7350574381906fe72bb3a`（组合①：`a4c155fd` 合入 t2 `746946b2`）+ `5c1e966d6e2b0b0a4fa4ae4eebddf91eac53db40`（t7），merge-base `746946b2`；`--no-ff` 无冲突、无适配提交、worktree clean。相对旧已审计组合 `a4c155fd`：**17 files changed, 1808 insertions(+), 47 deletions(-)** = 11 个 miniapp 文件 + 6 份 docs（P13 侧 `7f1eb32f` NAV-01 关闭 docs 与 `cbaf174e` 本批合同 docs，旧组合此前未含 NAV-01 收口 docs-only 提交）；组合 `apps/miniapp` 与 P13 `5c1e966d` **139/139** 跟踪文件 blob+mode 一致（`git diff --stat 5c1e966d f135e32b -- apps/miniapp` 空）。组合① `8476ee28` 定向 344/344、preflight exit 0（151.63s）；最终组合 **344/344**（duration 1994.27ms/wall 2319.7ms）、`check:preflight` **exit 0**（90.72s）。未改 master `35fb6f29`、旧组合 `a4c155fd`/旧 worktree、P13 源历史、用户配置；未合并 master/未推送；local-only 不称最终合并候选。
- **验收副本最小同步**：`.local/p13-wx-acceptance/project` 源文件 **139→140**（仅新增 `tests/pa-fixes.test.cjs`；10 个既有文件内容变更，无删除）。t2 同步 11 文件（上列 7 WXML、stock JS/WXML/WXSS、`tests/pa-fixes.test.cjs` 新增、`tests/pages-smoke.test.cjs`）；t7 delta 同步 8 文件（7 WXML + `tests/pa-fixes.test.cjs`）；去重后本批共 11 个路径。最终与组合 `apps/miniapp`：139 跟踪源中 **118 原始字节一致 + 19 仅行尾规范化一致 = 137 内容一致**，仅 `config.js`/`project.config.json` 2 个预期本地配置差异、missing 0，额外仅本地 `project.private.config.json`；验收副本只读定向 `pa-fixes + tabbar-icons + structure` **24/24 exit 0**。保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`；`project.config.json` SHA-256 `2f3b5a4d4433bdc3718b8c3747c9f01fda9381496b77ff9a7681325b32b65754`、`project.private.config.json` `1827afb4dd0f5ad73f53a3ebd30815c249119076712e12cf1126996cb09e2d51`、`config.js` `1ed1f0b98940528257da4201c2e4894479c135b62ede4f42f9998d65b0e90dde`、`app.json` `98c7cb7b47f345c40b50881ad4847662cd8abf87fcf1adea55281b082d25d37a` 全程不变；`miniprogram_npm` 466 文件/421,950 字节不变。4336 health 全程 200、PID 34328、startTime `2026-12-20T17:41:51.2303752+08:00` 全程不变——未重启/停服/reset/清库/写业务数据；两段同步后各 `simulator_refresh` 一次 ok=true；DevTools 会话自然保持已登录，未过期/未重登/未退出/未解绑；未进入任何详情页，未新增“最近查看”本地记录变化，不重建/猜测改写审查造成的 `maozhi_recent_orders` 变化。终态恢复 390×844/`pages/outbound/index` 发货/已登录/health 200，无 guard/注入残留。
- **NAV-01/公共壳抽检**：四主 Tab × 两视口 8 张 `switchTab` 模拟器截图（`pa-devtools/raw/nav-<vp>-<tab>-PASS-5c1e966d.png`）路由/标题（发货/库存/单据/我的）、底部四图标与选中高亮正常；`tabbar-icons.test.cjs` 6/6 包含在组合 344/344 与验收副本 24/24；`app.json`、8 PNG、`assets`、`app.wxss`、`app.js`、`utils` 零 diff/未同步；t5 公共壳单独验收项 A1–A6 **6/6 aligned**。透明说明：本批 CUA `win.click` 底栏坐标未生效，NAV 抽检改用 IDE `switchTab` + 截图（上一批 NAV-01 的 8/8 真实 CUA 点击仍为原证据，本批未改导航代码），不据此声称本批重新完成底栏真实点击。
- **独立功能验证（t4 verifier，非实现者/非证据作者）**：**Verdict=PASS，must-fix 0**（blocker/high/medium/low 0）；报告 `.local/evidence/p13-wx/pa-verify-report.md`、证据 `.local/evidence/p13-wx/pa-verify/`（65 PNG、67 state JSON、65 logs、独立脚本、隔离 `mut/` 沙箱）。独立扫描 14 个页面 WXML/79 个 van-button：27 个 `btn-grow` 全真值 block + custom-style、52 个非 `btn-grow` 无被遗漏伸缩行；独立结构测试 14/14、基线 2/12（26 处）、23/23 变异拦截；独立自测 DevTools 两视口×14 状态（30 行/56 内部按钮全 PASS、每视口 32 步命中全 PASS、独立截图目视与 rect 一致），复核 t3 107/107、81 PNG 哈希与 96 state JSON；补充量测非 `btn-grow` 单按钮（pending「仅隐藏提示」/release、mine 空态/错误重试）均 184×44 位于卡片/行/视口内、无越界重叠。残余 low/info：R-01 320 mine-hidden 首枚两行完整未截断（交设计复验）、R-02 非 btn-grow 单按钮原生 184px 不在本批范围（无越界）、R-03 输入工具限制（用真实 `keywordChanged` handler）、R-04 覆盖边界（明细/标签/即时筛选/空格等由 Node 状态机测试覆盖；失败为 INJECTED）、R-05 t3 矩阵仅统计 btn-grow 行（已由 t4 补充量测）、R-06 组合未跑 build、preflight/build 仅复核 t7 原始日志、R-07 最近查看/会话透明。
- **独立设计复验（t5 designer，非实现者/非 t3 证据作者）**：**Verdict=pass，must-fix 0（blocker/high/medium/low 均 0）、principle gap 0**；报告 `.local/evidence/p13-wx/pa-design-review/review-report.md`（SHA-256 `b37630a8f04f17f5404f87a5e5264e0ce4aea90917e898a4afd5c58c8794a7d4`）、证据 `pa-design-review/`（自拍 16 PNG、46 state JSON）。对照正确完整原型 `WECHAT_FULL_PREVIEW.html`：PA-01 320/390×14 状态（30 行/56 内部按钮）全部 aligned；PA-02 输入前/编辑中/提交中/零结果/清除与正向结果各态 aligned；**公共壳单独验收项 pass：A1 原生标题区、A2 底部四 Tab 与图标、A3 中文标签/顺序/可读性、A4 选中高亮一致、A5 安全区、A6 底部留白/末内容不被底栏遮挡，6/6 aligned**（NAV-01 无回归）。acceptable deviations（不阻断）：D-01 320 `mine-hidden` 首枚「重新打开未确认提示」在 130.5×44 内折两行（8+1，第二行单字“示”；文字 112.5×32.5 完整在按钮内、上下各余 5.75px、可点，390 单行；合同禁止缩字/改文案/裁切，不构成 principle gap，后续排版专项评估）；D-02 原型库存 `oninput` 即时过滤，实现沿用既有 Vant search 按搜索键提交 + 未应用提示（合同选择，不新增自动查询）；D-03 弹窗按钮等宽/取消左主操作右沿既有 `.btn-row`/`.sheet-actions` 组件语言（原型右对齐/顺序不同，非像素稿）；D-04 Vant small 按钮既有 13px 字号与原型差异（本批未改字号）。残余 R-01…R-07 low/info（320 两行孤字、非 btn-grow 单按钮原生宽度、加载瞬时帧未截屏、部分即时筛选/失败分支仅单测+受控合成、t3 submitting `ui.rects` 为请求完成后帧已纠正为同步 `p.data` 证据、本批 CUA 底栏点击未生效改用 switchTab、最近查看记录不重建）。设计自测独立核对 t3 28+28 JSON=30 行/56 内部按钮/0 失败、28 份 hits/64 步全 PASS、`final-audit` 107/107、验收 16/16 文件规范化等于 P13 blob；未签整体页面体验/整体视觉。
- **关闭/边界**：PA-01、PA-02 由 OPEN→CLOSED（本批内部验证 + 设计复验通过，**待外部复核**）；关闭证据 `.local/evidence/p13-wx/s2-review/closure-pa.md`，收口报告 `.local/evidence/p13-wx/pa-close/close-report.md`；正式 docs 回填六份（本 §17.7、`P13_WX_ACCEPTANCE` §22/§22.1、`DECISION_LOG` P13WX-37、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.26，历史只增不改）。**不将整体页面体验审查（14 路由）记为通过**：审查报告整体结论未被本批改写，其可选体验改进（catalog 文案去重、320 首屏高度、整页字体/动态字体）未做；修复并复验后仍需外部复审核对报告/原始证据后决定整体关项，旧 NAV-01/R1/S2P/收尾批限定 PASS 保留原范围。未改 API/后端/契约/Web/PDA/数据库迁移/库存发货确认作业记录语义/快照校验/权限/依赖；不扩 D5/B9/D6；不合并 master/不推送/不上传体验版/不发布/不重建预览/不迁移共享或生产库/不跑完整 E2E 或最终 L3；不代签真实微信/真机/HTTPS/用户实际验收；不重建/猜测改写“最近查看”本地记录。

## 18. P13-WX 视觉方向 C+A 发货页正式原型批合同（2026-12-21，用户确认方向）

> 依据：用户 2026-12-21 视觉方向决定（由 lead 派发合同登记）；只读研究交付 `.local/evidence/p13-wx/visual-design-research/`（`README.md`、`VISUAL_DIRECTION_PROPOSALS.md`、`OUTBOUND_PAGE_DESIGN.md`、`DIRECTIONS_BRIEF.md`、`CRITIQUE_AND_RECOMMENDATION.md` §13、`prototypes/` 与 `prototypes_rendered/`）；现行 P13 台账（`P13_WX_SPEC` §17、`P13_WX_ACCEPTANCE` §22、`DECISION_LOG` P13WX-36/37、`TEAM_TEST_GOVERNANCE` §31.25/§31.26）。台账：`P13_WX_ACCEPTANCE` §23 / WX-21；`DECISION_LOG` P13WX-38；`TEAM_TEST_GOVERNANCE` §31.27。**本合同登记在独立 prototype 分支 `codex/p13-wx-visual-c` 的 worktree `.local/p13-wx-visual-c-work`（从 P13 HEAD `e9c7b748` 新建，初始 clean），仅 docs-only 提交，不改变 P13 主分支/主 worktree。合同登记时本批全部 OPEN/进行中；C 作为全小程序视觉样板仅为待验证目标，不预先推广；R-02 生产分页前置仍 OPEN。**

### 18.1 背景与用户决定（2026-12-21）

- **研究交付事实（只读）**：`visual-design-research` 以真实验收数据（6 条发货计划、本地合成验收数据）对三套视觉方向做静态 HTML/Chromium 研究：A「任务流 · 现场作业台」、B「单证台账 · 凭证式清单」、C「车次看板 · 按车归组」。`CRITIQUE_AND_RECOMMENDATION.md` §13 为 v1.1 最终复核（§1–§12 为修复前快照，以 §13 为准）：R-01…R-08 研究侧 requiredChanges 已 CLOSED（R-02 仅文档/选择口径 CLOSED，**产品/后端只读能力决策门 OPEN**）；修复后评分 A 83.9 / B 82.6 / C 78.4；独立评审首期推荐 B，并吸收 A 的 44px 生效条件摘要带；A、C 因 R-02（A：只读任务排序/全量 facets 与 `pageSize=10` 一致性；C：同车跨页连续/稳定归组，或加载更多稳定并入 + chip 明示 `同车 N 单 · 已显示 M 单`）仅作候选、未获书面确认前不作首期推荐。研究原型为静态 HTML（Chromium E1），不是 DevTools/WeApp 运行验收，不是最终视觉定稿；研究推荐不替代用户视觉决定。
- **用户决定（2026-12-21）**：用户在三套方向中选择**以 C 为主、吸收 A 的优点**，确认发货页正式原型的七行混合设计方向：

| # | 维度 | 用户决定 | 主要来源 |
|---:|---|---|---|
| 1 | 顶部统计和筛选 | 同 C | C |
| 2 | 车辆信息组织 | 同 C | C |
| 3 | 收货方分组 | 同 C | C |
| 4 | 发货任务状态优先级 | 同 A | A |
| 5 | 任务卡片信息密度 | 同 A | A |
| 6 | 单号及商品明细 | 保留独立展示 | 现有/两方向共有 |
| 7 | 整体视觉层级 | 同 C | C |

- **用户对样板与推广的原话口径**：用户认为 C 最有机会成为整个仓储小程序的统一设计方向，但**不要直接把 C 推广到库存、单据等所有模块**，其他页面按各自业务关系设计；用户建议**先按此方向做发货页面的正式原型，在 390×844 和 320×568 两个尺寸上实际运行，再决定是否作为整个小程序的视觉样板**。
- **目标性质与决策边界**：本批是“发货页正式原型批”（原生 WXML/WXSS/JS，不是研究期静态 HTML）。**C 作为全小程序视觉样板只是待验证目标**，不是已批准的统一设计系统/公共组件/全站改版，不预先推广到库存、单据、我的、详情等任何其他页面；是否采用为全小程序视觉样板由用户在本批实际运行、独立验证与独立设计复验结果出来后另行决定。用户选择的是方向与“先做发货页正式原型并两尺寸实跑”的路径，不包含合并 master/P13 主分支、推送、发布或上线授权。
- **R-02 关系**：用户决定不关闭 R-02。生产级 `pageSize=10` 跨页分组/只读排序仍为后续产品/后端决策门；本批正式原型以当前真实验收数据 **6 单（total=6，`pageSize=REQUEST.outboundPageSize=10`，`hasMore=false`）** 验证前端对已加载数据的展现与交互，**不声称解决全量分页、跨页归并、跨页排序或全量 facets 一致性**（详见 §18.3 末条）。

### 18.2 范围与边界

- **允许改动**：仅 `apps/miniapp/pages/outbound` 必要 WXML/WXSS/JS；必要的新 helper（仅本页使用的只读分组/排序/展示派生纯函数，放在 `pages/outbound/` 内或 `apps/miniapp/utils/` 下独立文件，须在实现报告逐文件列明，不得改写既有共享函数）；必要的新增/更新测试（`apps/miniapp/tests/` 下，已有测试不得放宽/删除）。**仅此 prototype 分支/worktree**。
- **技术栈合同**：原生 WXML/WXSS/JS；仅使用现有 `@vant/weapp` **1.11.7**（`van-search`、`van-popup`/`van-field`/`picker`、`van-loading`、`van-empty` 等既有组件；不改 Vant 源码/`miniprogram_npm`，不新增依赖）；颜色/间距/圆角/字号只用既有 `app.wxss` theme tokens 与系统字体；不引新 UI 库/字体/主题/新色值/阴影/渐变（token-only；`app.wxss` 不改）；**原生 navigationBar/tabBar 保留（NAV-01 四个主 Tab 图标与选中高亮不回归）**；不改 `app.json`/`assets`/其他全局文件。
- **不改**：其他页面（库存、单据、我的、详情、登录等任何非 outbound 页面）；API/后端/契约/数据库迁移/权限/依赖；库存语义/发货确认/作业记录/快照校验/请求门/`presentOrderSummary`/`computeOrderMetrics`/`buildQuery` 参数口径等业务与共享逻辑；不改用户配置（P13 主 worktree 既有用户本地 ` M apps/miniapp/project.config.json`，SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`，绝不暂存/提交/还原；prototype worktree 的 `project.config.json` 亦不改）。
- **不做/不执行**：不并入 P13 主分支 `codex/P13-WX` 或 master，不合并/不推送/不上传体验版/不发布/不重建预览/不共享生产迁移；不跑完整 `npm test`、完整/定向 E2E、最终 L3（本批非合并队列）；不代签真实微信登录/真机/HTTPS/合法域名/D6/整体视觉/用户实际验收。
- **本批不是**：正式页面上线；全小程序视觉验收或统一设计系统落地；后端只读排序/分组能力交付；研究期静态原型截图复刻或像素稿验收；R-02 的关闭证据。
- **说明**：研究交付是设计依据之一，非像素标准；本 §18.3 的混合合同与 design-lead 设计规格优先于研究原型的具体形态（研究原型的软底胶囊/数字位置等静态细节不构成返工依据）。

### 18.3 混合设计合同（用户七行逐项）

1. **顶部统计和筛选 = 同 C**。
   - 保留完整 `van-search`（现有占位“搜索车号、货主、收货方或单号”、`maxlength=80`、`clearable`、`bind:change="searchChanged"`/`bind:search="searchNow"`/`bind:clear="clearSearch"`）；搜索带白底、整宽、**不吸顶**（随页面滚走）；不改搜索字段/匹配/提交语义。
   - 四统计筛选 Tab：`全部 / 待开始 / 记录中 / 已确认`（现有 `TASK_TABS`：`all/pending/working/confirmed`），**计数在上（16/700）、标签在下（12/500–700）**、四等分；每个 Tab 触控高 ≥44px（研究建议整轨含底边 48px/按钮 47px，以实际 ≥44 为准）；整轨白底**吸顶** `top:0`（z-index 不遮挡弹层）；选中 `#294c64` + 底部居中 3px `#315a78` 指示条，未选 `#52616d`；计数取服务端 `counts`（`buildTaskTabs`；`countsReady=false` 显示“—”，不改写/不本地重算）；切换仍调用 `selectTask`→`load(true)`（回第 1 页、请求 `taskState=<key>`）。
   - 列表头：“发货计划 N 张 · 按车次”（`N=total`；左“发货计划”16/700 + 张数 + “· 按车次”12/500 `#52616d`）；右侧筛选入口为文字按钮（高 ≥44px、`#294c64` 13/600）：默认（`filterCount=0`）显示「全部仓库」+既有下拉提示；`filterCount>0` 时：仓库已生效→显示**实际仓库名**（`#294c64` + 前导主色点/1px 主色下划线等非仅颜色编码 + 数字徽标）；仓库未生效但其他条件生效→文案改为「筛选」（同样主色点/下划线 + 徽标），不再只显示“全部仓库”+数字；点入口仍调用 `openFilters()` 打开现有完整筛选弹层（仓库/车号/收货方/货主/业务状态 5 字段、货主 picker/加载更多、重置/应用筛选，全部保留，不新增筛选项）。
   - 生效条件摘要带：**仅 `filterCount>0` 时**在列表头与第一张车次卡之间渲染，高 44px、`margin:0 14px 8px`（共占 52px；默认 0 条件不渲染、不占高）；左侧为可横向滚动的**非交互** chips（`字段：值`，如 `仓库：龙山库`、`收货方：甲纺织厂`、`车号：浙B·31268`、`货主：加成新材料有限公司`、`业务状态：部分发货`；顺序 仓库→车号→收货方→货主→业务状态；只反映 `appliedFilters` 生效条件，**草稿与搜索词不进入**；货主只显示名称、绝不显示货主编码/内部值；chips 内不放 ✕ 假按钮）；chips 数量 = `filterCount` = 摘要带条目数，同源一致；右侧固定 **44×44「清除」**文字按钮（`#294c64` 13/600、无边框），语义 = 仅清空已应用筛选并重载、保留当前任务 Tab 与搜索词（与既有 `resetFilters` 同语义；空态“清除筛选”继续沿用既有 `clearAllFilters` 全清语义）；摘要带清除/入口/结果必须同源刷新；列表头与摘要带随页面滚动（不吸顶）。
   - 320：摘要带位于首屏上方、两 chips + 清除合计 ≤ 可用宽度（研究参考 292px）；3 条件以上仅 chips 区横向滚动、页面不横溢；chips 不可点、无假操作。
   - **研究差异说明**：研究 C 原为软底胶囊/左置数字；本混合合同“业务状态描边”“右对齐包/吨大数字”等按用户七行与 design-lead 设计规格落定，不照抄研究原型细节、也不要求像素一致。

2. **车辆信息组织 = 同 C**。
   - 按 `vehicleNo` 分组车头：仅对 `hasVehicleNo===true` 的已加载卡片按车号归组；组序按**首次出现顺序**，组内按现有服务端/已加载顺序（仅 `全部` 按第 4 条做任务优先稳定排序）；不调用/不修改服务端 `groupOutboundCards`，不重算 `sameVehicleCount`。
   - 多单车次卡（组内 >1 单）：浅钢蓝车头（既有 token，如 `--color-primary-soft`/`#ecf2f9` 系，不引新色）为 grouping anchor，第一行车牌（21/700 墨色，最大）+ 右侧「同车 N 单」chip（白底/既有边框/`#294c64` 字/圆角 pill/高约 22px），第二行共享货主·仓库（12px `#52616d`）；订单体白底、每单约 104px 量级、中间 1px 既有软边线。单车次卡：白底车头（车牌 + 该单货主·仓库一行）+ 一张订单体。
   - 共享货主/仓库：**仅当组内所有单的 `ownerName` 完全一致且 `warehouseName` 完全一致（且为有车号组）**才上提到车头；混合货主或混合仓库时车头不显示误导性的共享行，改为各自订单体显示自己的货主·仓库（信息不丢）；单车组车头显示该单车货主·仓库。
   - 同车 chip：仅 `sameVehicleCount>1` 时在车头显示一次 `同车 N 单`（N 取展示字段，不改写）；本批 6 单全量加载（`hasMore=false`）应见 `同车 2 单` 仅 `浙B·31268`；若实现中加载更多后可见子单少于 `sameVehicleCount`，必须明示 `同车 N 单 · 已显示 M 单`（或经证明等价的明确文案），不得显示与实际可见关系矛盾的计数；本批不以此证明跨页归并正确性。
   - 缺车号（`hasVehicleNo=false`，展示“车号待确认”）逐单独立成组/独立车头或等效隔离容器，**绝不合并、不猜车号、不并入其他车组**；空/空白/纯空格车号同样处理。不同车号即使同收货方（如 `-01` 甲纺织厂/浙B·31268 与 `-05` 甲纺织厂/浙B·9K215）也绝不并入同一车次卡。
   - 车头**不可点**（多单时避免进入哪单的歧义）；每张订单体整块可点进入其自身详情（`openOrder`）；底行右「数量明细」为独立 44px 控件（`catchtap`，不冒泡触发跳转）；不新增“查看同车其他单”等新动作。

3. **收货方分组 = 同 C**。
   - 车辆组内以**收货方为主分组单位**：每个收货方分组以收货方名为主值展示（“收货方”12 + 名称 18/600，名称不截断，允许自然换行/增高）；该收货方名下每张订单仍是**独立订单体**（各自单号、数量、业务状态、任务状态、行数、数量明细展开、整卡点击目标），不合并为一张单、不合计包/吨、不合并或覆盖状态、不减少可点的订单数。
   - **同车同收货方多单归并**：同一车辆组内同一收货方的多张单归入同一收货方分组（收货方名只出现一次作为主分组单位），组内每单保留独立订单体与各自全部信息；若组内多于 1 单，以中性轻量文字/既有 token 明示该收货方下有“N 单”（卡内可见的独立单数，不改写 total/counts、不新增后端字段、不做数量合计）；归并仅用于已加载数据的视觉分组，不重算 `sameVehicleCount`/`total`/`counts`。
   - **不同收货方**的同车两单（真实数据 `浙B·31268`：`-01` 甲纺织厂、`-02` 乙纺织厂）不归并，仍为两个独立收货方分组/订单体，两轴、数量、单号、行数、点击各自独立；**同收货方但不同车**（`-01` 甲纺织厂/浙B·31268 与 `-05` 甲纺织厂/浙B·9K215）不跨车辆组归并。
   - 真实 6 单中**没有“同车同收货方多单”样本**（仅一车 2 单且收货方不同）；该项必须由纯函数单测覆盖，并在证据中披露；如用合成夹具在 DevTools 演示须标 `SYNTHETIC`/`INJECTED`，不得以真实数据截图冒充已覆盖，更不得为造数写业务库。

4. **发货任务状态优先级 = 同 A**。
   - `全部`（`activeTask='all'`）：对当前已加载/当前响应的订单做**只读前端派生**，按任务优先 **working（记录中）→ pending（待开始）→ confirmed（已确认）→ 其他/未知/空 `taskState` 中性尾段**：车次卡（车辆组）按其最高优先级排序（组内最靠前的任务状态决定组序），车辆组内收货方分组按同样优先级排序，组内订单按同样优先级排序；同一优先级内保持原有服务端/已加载相对顺序（稳定排序，不抖动/不随机）；排序只用于展示，不改 `orders`/`cards` 数据语义，不丢单、不去重错误、不重算计数。
   - 真实 6 单默认期望顺序（合同期望，供验证比对；以实际 DevTools 记录为准）：① `浙B·61752` 丁纺织厂 `-03`（计划中/记录中，34 包/10.8800 吨/15 行）→ ② `浙B·31268`（共享 加成新材料有限公司·龙山库，同车 2 单）：甲纺织厂 `-01`（计划中/待开始，5 包/1.6000 吨/2 行）、乙纺织厂 `-02`（计划中/待开始，4 包/1.2800 吨/3 行）→ ③ `浙C·BX1366` 丙纺织厂 `-04`（计划中/待开始，22 包/7.0430 吨/2 行）→ ④ `浙B·8T206` 戊纺织厂 `-06`（部分发货/待开始，9 包/2.8800 吨/3 行）→ ⑤ `浙B·9K215` 甲纺织厂 `-05`（已出库/已确认，5 包/1.6000 吨/2 行）。共 5 车次卡 / 6 单，不丢单；若实测顺序不同须按合同修正或报告。
   - 四统计 Tab 计数仍取服务端 `counts`（默认真实 `6/4/1/1`：全部 6、待开始 4、记录中 1、已确认 1；`other:0`），不因前端排序改写；`pending/working/confirmed` 各 Tab 只含各自 key（由服务端 `taskState` 过滤返回），前端仅排序，不把 `other`/未知/空混入四 Tab；`other` 只在“全部”/业务状态筛选中出现并处于中性尾段（不伪装待开始、不编号成 pending、不丢弃）。
   - **两轴语义保留**：业务状态（`statusLabel`/`statusPillTone`，来自 `presentOrderSummary`/`orderStatus*`；如 计划中/部分发货/已出库/已作废/已短关等按现有映射）与任务状态（`taskState`/`taskStateLabel`：`pending` 待开始、`working` 记录中、`confirmed` 已确认、`other` 其他、未知/空为 ''）**各自展示、不合并、不互相替代、不改业务含义**。已知三态每单均须可读：待开始 = `作业 ○ 待开始`（无底、`#52616d`、空心环）；记录中 = `作业 ● 记录中`（既有成功语义浅绿圆角胶囊、`#226047`、实心点、600）；已确认 = `作业 ✓ 已确认`（无底、`#294c64`、对勾、600）。`other`/未知/空：**中性处理，不进四 Tab、不出现 ○/●/✓、不吃浅绿胶囊、不加「作业」前缀/不造空环**；`taskStateLabel` 非空（如“其他”）显示中性纯文字（12px/500–600、`#52616d`、无底色无边框），为空则整个任务槽省略、只留业务状态；绝不出现“作业 ○ 其他”或空白标记。既有 `present.js` 的 `taskTagText/taskTagTone` 不改；页面展示层如需对已知三态一致显式渲染，应由新 helper/派生字段实现并保持上述语义。
   - 视觉形态：业务状态用**描边形态**（矩形描边/印章式，既有 status tone 颜色）与任务标记（文字+形状/胶囊）区分，不把两轴做成同形同权并排软胶囊（避免 F-02 两枚标签同权）；`other`/空任务不抢视觉。

5. **任务卡片信息密度 = 同 A**。
   - 紧凑、有层级、关键信息一屏可读：车头（车牌 21/700 最大；共享行 12px）→ 收货方主分组（标签 12 + 名称 18/600 次强）→ 数量（计划标签 12 + **包/吨大数字 22/700**、单位 12 降级、细竖线分隔、包整数/吨 4 位小数原样、`tabular-nums` 不变、右对齐大数字）→ 两轴状态（业务描边 + 任务标记）→ 底行 44px（单号/行数小字 + 右 44px「数量明细」）。参考研究 C 的高度量级（订单体约 104px、车头约 62px、间距 10）作为设计预算，**以真实 DevTools 实测量测为准**。
   - 一屏可读目标：390×844 首屏能完整读出默认排序前列的订单体（至少记录中车次与同车待开始等，具体以实测量测记录）；320×568 首屏至少 2 张完整订单体 + 下一车头可辨露头（研究 320 为 2 整单 + 下一车顶仅 17px 字形顶部，不构成可读身份；本批以实测如实记录，不预先写成通过）。
   - 主值（车牌、收货方名、包/吨数字、状态词、单号）不截断、不隐藏、不缩字号 <12px；非主值（货主名）320 必要时可省略但须保证仓库/单号完整且不造成误导；不得用 `overflow:hidden` 裁切、删字段、缩短/隐藏文案、缩小字体规避压力；320 若首行（收货方+两轴）超宽，允许自然换行/增高或在不缩字号不截断的前提下微调间距/padding（研究 -06 约 262/266px 临界须原生复测）。
   - 密度不牺牲两轴可读性、不牺牲点击目标 ≥44px、不牺牲单号/明细独立展示。

6. **单号及商品明细 = 保留独立展示**。
   - 单号独立成行/独立区：位于订单体底行左区，独立一行（可与其下“N 行商品”构成左区两行小字），12px、等宽、**不换行截断**、不与数量/状态混排；完整业务单号可读（如 `P13WX-20261220-01`）。
   - 行数“N 行商品”（`lineCountText`）保留；「数量明细 ⌄」展开/收起保持**独立 44×44 级控件**（`catchtap="toggleQuantities"`，不冒泡触发整卡 `openOrder`），文案/箭头随展开态切换（收起明细/数量明细），独立可命中可点。
   - 展开区保持既有四指标 + 估算：计划量、已登记作业量、尚未确认量、Web 确认实发（第四格标签来自 `computeOrderMetrics` 既有 `metrics.actual.label`，不得写死/改写），及「估算数量：{{item.metrics.estimateText}}」；不可用值显示「待确认」而非 0；不新增数值/不编造已登记或实发/不改 `computeOrderMetrics` 任何口径。
   - 展开/收起不改订单数据；按 id 保留展开态（`toggleQuantities` 既有按 id 切换、加载/合并时保留 `expanded`），分组/排序后展开态仍跟随对应订单；展开区在对应订单体底部展开、不破坏车次卡/收货方分组边界、无横溢/遮挡。

7. **整体视觉层级 = 同 C（token-only）**。
   - 车头最强（车牌 21/700 墨色为页内最大文字层级；多车浅钢蓝车头 grouping anchor、单车白底车头）→ 收货方次之（18/600）→ 右对齐**包/吨大数字**（22/700，单位降级）→ 业务状态**描边**标识 + 任务优先标识（记录中/待开始/已确认清晰可辨、other 中性）→ 单号/行数/辅助 12px 弱化；卡间距/圆角/边框/软分隔按既有 token（间距约 10、左右 14、圆角既有 `--radius-card`、1px 边、无阴影/渐变）。
   - **token-only**：所有颜色/间距/圆角/字号只来自 `app.wxss` 既有变量或既有页面类（不新增裸色值/新字族/新主题/新渐变/新阴影）；系统字体；不引入新 UI 库/图标库（NAV-01 原生 tabBar 图标与页面既有 chevron 类沿用）。
   - 研究 C 的“软底业务胶囊/左置数字”等静态细节不照搬；以本混合合同（描边、右对齐大数字、任务优先标识）与 design-lead 设计规格为准，研究原型非像素稿。

8. **保留现有业务/查询/筛选/搜索/计数/分页/加载更多/展开/跳转语义**。
   - 搜索：保留 `searchChanged`（300ms 防抖 `SEARCH_DEBOUNCE_MS`）/`searchNow`（立即）/`clearSearch` 与 `searchText`/`keyword` 现有关系；不改匹配字段/请求 `search` 参数；搜索词不计入 `filterCount`、不进入条件摘要带；搜索输入不新增额外请求面（维持现有防抖次数/取消行为）。
   - 筛选：保留 `openFilters`/`closeFilters`/`applyFilters`/`resetFilters` 与 5 字段、草稿/已应用分离（`appliedFilters` 为已生效唯一事实源；草稿不改结果/摘要/带）；`filterCount` 计算口径（5 字段非空 trim 计数）不变；应用/重置/清除均 `load(true)` 回第 1 页并保留既有 `gate` 竞态丢弃；入口/摘要带/结果同源。
   - 计数：`counts`/`taskTabs` 只来自服务端 `parseServerCounts`（all/pending/working/confirmed/other 且 all=sum）；`countsReady` 语义不变；不本地重算/不覆盖 facets。
   - 分页/加载更多：保留 `page`/`pageSize=REQUEST.outboundPageSize(10)`/`hasMore`/`loadingMore`/`loadMore`/`onReachBottom`/`onPullDownRefresh`/`retry`/`loading` 初始态/阻塞错误白卡+重试/内联错误/`workListWarning`/空态 `van-empty`“没有符合条件的发货计划”+条件存在时“清除筛选”/列表尾 `正在加载更多…`/`加载更多`/`已显示全部 {{total}} 张`（仅 `hasMore=false` 且 itemCount>0 才显示“已显示全部”）/整页加载 `van-loading`“正在加载发货计划”；不改请求数/请求参数/合并去重（按 id）与 `expanded` 保留逻辑。
   - 展开：见第 6 条。跳转：`openOrder`→`/pages/detail/index?id=<encodeURIComponent(id)>` 保留；待开始等空态“清除筛选”既有 `clearAllFilters` 语义保留（同时清搜索/筛选/回到全部并重载）。
   - **仅前端对已加载数据分组/排序**：新增只读派生纯函数（如 `buildVehicleGroups`/`buildReceiverGroups`/`sortByTaskPriority` 等命名由实现确定）不得发起请求、不得改 `buildQuery`/请求参数、不得改 `presentOrderSummary`/`computeOrderMetrics`；分组/排序的输出只供 WXML 渲染与测试；对 `cards` 的查看顺序需要时用派生列表，避免原地重排造成“加载更多追加顺序”与展示顺序混淆（实现方案自行论证并在报告说明，行为须满足合同）。
   - 空/加载/错误：按真实现状保留，不因分组丢状态；空态/加载/错误在阶段轨下方/列表区域；`error && itemCount>0` 行内错误条仍显示；`hasMore=true` 时绝不误显示“已显示全部 total 张”。

9. **R-02 生产分页前置披露（必须写入实现/验证/验收报告）**。
   - 生产级 `pageSize=10` 下的跨页分组/只读排序前置 **R-02 仍为后续决策门**：C 需要产品/后端书面确认只读“同车跨页连续/稳定归组”或“加载更多稳定并入已存在同车次卡 + chip 明示 `同车 N 单 · 已显示 M 单`（到齐恢复 `同车 N 单`）”；A 的任务优先排序在全量分页下还需只读“按任务状态有序返回/全量 facets 与已加载泳道一致”口径；本批**不实施任何接口/后端/迁移/契约变更**，不关闭 R-02。
   - 本批原型仅以当前真实验收数据 **6 单（total=6）一页全量加载** 验证前端对已加载数据的视觉分组、排序、摘要带与交互；不声称解决全量分页、跨页同车归并、跨页任务排序、全量 facets 一致性；6 单结果不得当作 >10 条/多页正确性证据。加载更多后新数据如何并入/是否重排、跨页稳定归并与计数一致性留待 R-02 决策与后续授权批次；本批实现不得引入与未来方向冲突的重算/改写服务端字段行为，且须在报告披露该边界。

10. **边界/长文本/安全区/底部留白/≥44 触控/320×568 压力**。
    - 触控：所有可点控件**内部实际可点/可见元素** ≥44×44px（四 Tab 项高 ≥44、列表头筛选入口高 ≥44、摘要带清除 44×44、数量明细 44×44、整卡订单体点击区、空态清除/重试/加载更多等既有控件；Vant 组件须实测内部 `.van-button`/可点元素 rect，不以 host 外框代替——PA-01 教训）；同一行相邻控件不重叠。
    - 长文本：车牌/收货方名/货主名/仓库名/单号/状态词长值在 320/390 不造成页面横向溢出、不重叠、不裁切主值；收货方名可自然换行/增高；单号不换行截断；货主名必要时可省略但仓库/单号完整；合成长文本夹具须标 `SYNTHETIC`/`INJECTED`，不写业务库。
    - 安全区/底部留白：保留既有 `.safe-bottom-pad`/安全区；原生底栏不遮挡最后一张车次卡/订单体/列表尾/加载更多/空态清除；底部留白余量不小于研究基线量级（390≈50.5px、320≈16.5px，以真实 DevTools 量测记录），末内容 `bottom ≤ windowHeight`、滚动到底 `scrollTop==maxScroll`；页面 `scrollWidth ≤ clientWidth`、卡片/条件带/chips 均在视口内。
    - 320×568 压力：两视口均实跑；320 下摘要带 chips 仅内部横向滚动、页面不横溢；车头/同车 chip/收货方+两轴首行/包吨大数字/描边状态/任务标记/底行单号+数量明细无重叠越界；320 首屏可读性与 390 均如实量测；不得以缩小字号/裁切/隐藏规避。

### 18.4 测试、构建与真实 DevTools 合同

- **新增/更新定向测试**（与产品改动同等评审、登记）：
  - 纯函数/派生逻辑测试（新 helper）：按车号分组（组序首现/组内原序稳定）；空/空白/`hasVehicleNo=false`/“车号待确认”逐单独立不合并、不猜；组内货主·仓库全同才共享、混合各自显示、单车头显示自身；同车 chip 仅 `sameVehicleCount>1`、全量 `同车 N 单`、部分可见 `同车 N 单 · 已显示 M 单` 且不出现矛盾计数；收货方分组（同车同收货方多单归并为一组但每单独立订单体/不合计/不合并状态；不同收货方不合并；同收货方不同车不合并）；任务优先排序（车次组/收货方组/订单均 working→pending→confirmed→other/未知/空尾段、组按最高优先、同级稳定、不丢单/不重单）；`other`/未知/空中性不进四 Tab；两轴独立映射（业务状态 tone 沿用、任务三已知标签/标记、other 中性无 glyph/无前缀、空槽省略）；摘要带派生（顺序、中文值、货主名而非编码、数量=filterCount、仅 appliedFilters、搜索词/草稿不入带、清除仅清已应用保留 Tab/搜索）；展开态按 id 保留；排序不改 `counts`/`total`/请求参数。新增/更新静态结构测试（如关键 WXML 绑定、`catchtap`、无新裸色/新库/非 token 类、保留既有选择器语义）与必要的页面状态机测试（选 Tab/筛选/搜索/清除/加载更多/展开/跳转仍按现语义；`buildQuery` 参数不变）。
  - **基线 red → 修复 green**：新增测试对基线 `e9c7b748`（`apps/miniapp` 与 `5c1e966d` 相同）必败（red，列明失败断言/计数）；修复后通过（green）。**变异敏感性**：对“丢单/合并不同收货方/合并空车号/猜车号/共享行错误上提/同车计数与实际可见矛盾/other 混入 pending/排序不稳定或方向反/重算 counts/草稿或搜索词入带/货主编码泄漏/清除误重置 Tab 或搜索/展开状态丢失/数量明细触发跳转/缩字号或 overflow 隐藏/新色或新库”等变异逐项被拦截；不得写永真断言。
  - 已有测试（`apps/miniapp/tests` 30 个 `.test.cjs` 文件，登记时基线记录 344/344）**不得删除/放宽/加 retries/fixme/固定 sleep/放宽阈值掩盖**；若因渲染结构变化必须更新既有断言，仅限按合同同步且不得降低覆盖，需在实现/验证报告说明调用方回归。
- **运行命令与原始记录**：在 prototype worktree（及验收副本/证据环境）运行 `apps/miniapp/tests` **显式文件清单的全量定向**（`node --test apps/miniapp/tests/*.test.cjs` 或逐个列明，原 30 文件 + 新增文件；**不是**仓库根 `npm run test`）；定向 `structure.test.cjs`、`tabbar-icons.test.cjs`（NAV-01 不回归）及本批新增测试；`npm run check:preflight`；`npm run build`；`git diff --check`。记录命令、原始 pass/fail/skipped、exit code、耗时、日志路径与 SHA；记录 preflight（typecheck/文案禁用词/设计 token 新增/hover tooltip 裸 title）与 build 结果。**不跑**完整 `npm run test`、完整/定向 E2E、最终 L3；不把未运行写成通过，不把 L2 当 L3/可合并。
- **真实 DevTools 运行证据（390×844 与自定义 `P13-WX 320x568`；非静态 HTML）**：
  - 环境：实际验收副本 `.local/p13-wx-acceptance/project` + API base `http://127.0.0.1:4336/api/v1` + AppID `wx539425b4fa0aacac` + DevTools 真实运行（模拟器逻辑视口以 systemInfo 为准；原始模拟器 PNG 为窗口缩放输出时须注明并保留整窗/状态 JSON）；合成/注入状态必须标 `INJECTED`/`SYNTHETIC`，不写业务库。
  - 必须捕获并核对：**默认全部首屏与底部**（6 单、5 车次、期望顺序 `-03 → [31268: -01 甲, -02 乙] → -04 → -06 → -05`、同车 chip 仅 `浙B·31268`、同车两收货方独立、各单两轴、包/吨精度、行数、单号、末尾“已显示全部 6 张”、底部安全区/最后内容不被遮挡/横向无溢出）；**四统计 Tab 实际点击**（全部 6/待开始 4/记录中 1/已确认 1 与列表内容、选中态/吸顶、计数恒为服务端 facets；筛选态下点击 Tab 的计数/列表按服务端返回记录）；**数量明细展开/收起**（内部 44px 控件命中、不触发跳详情、四指标+估算展示、待确认口径、再点收起、展开态保持、无溢出）；**筛选弹层与生效条件带**（打开弹层、5 字段/重置/应用；应用“仅仓库”/“仅非仓库条件”/“多条件”至少三态：入口联动（仓库名/「筛选」+点/下划线+徽标）、chips 顺序与中文值、chips 数=filterCount、清除 44×44、结果车次与同车 chip 随服务端 `sameVehicleCount` 重新派生（如筛选后 -01 无同车 chip）、“应用后草稿/未应用不显示”、清除仅清已应用保留当前 Tab/搜索；筛选态空结果仍显示带与 44px 清除出口）；**搜索/清除**（输入并提交/清除的状态、请求参数 `search`、结果、计数/带不变、搜索词不入 `filterCount`/带）；**空/加载/错误等按真实现状**（真实无结果/空态“没有符合条件的发货计划”+条件出口；加载态 `van-loading`+“正在加载发货计划”；阻塞错误白卡+重试与内联错误/警告；可用不写业务库的受控注入如请求拦截并标 `INJECTED`，不得声称真实后端故障）；**加载更多/列表尾**（本批 6 单 `hasMore=false`：显示“已显示全部 6 张”、不出现“加载更多”；不伪造多页/跨页证据；R-02 边界写入报告）；**下拉刷新/重试/竞态**按现状（可由证据/测试覆盖并披露）。
  - 量测与日志：每视口/每状态原始截图（首屏/底部/关键态，整窗与原始模拟器输出）+ 状态 JSON（data/页面栈/systemInfo/scrollTop/scrollHeight/scrollWidth/clientWidth/activeTask/filterCount/counts/filterOpen/展开 id）+ 点击日志（真实点击/受控 handler 须注明）+ rect 量测（车次卡、车头、订单体、收货方、大数字、业务描边、任务标记、Tab 内部可点元素、筛选入口、chips、清除、数量明细、整卡点击区等；**≥44 内部实际控件**、相邻不重叠、父/视口内、文字完整；不只用 host 外框）；无横向溢出（scrollWidth==clientWidth 或 ≤）、无重叠/遮挡/丢单/错序；320 长文本/首屏余量/末内容余量实测。
  - 证据只落 `.local/evidence/p13-wx/visual-c-*`（不进 Git）；索引/报告引用路径、SHA、渲染状态；不把静态 HTML/Chromium 截图当本批证据。

### 18.5 交付、验收副本与准入/决策

- **prototype 分支交付**：所有本批提交仅在 `codex/p13-wx-visual-c`（worktree `.local/p13-wx-visual-c-work`），基于 P13 HEAD `e9c7b748`（tree 见 git）；t1 合同登记为 docs-only 提交（仅六份 docs）；实现提交仅 `apps/miniapp/pages/outbound` 必要文件 + 必要 helper/tests（逐文件清单、父子提交、+/- 统计）；收口 docs-only 提交回填。报告实现代码 SHA 与最终 HEAD；**不改 P13 主分支 `codex/P13-WX`/master `35fb6f29`、不改主 worktree `.local/p13-wx-work`、不改旧组合 `f135e32b`/其他 worktree**；不合并/不推送。
- **验收副本实际运行快照同步**：`.local/p13-wx-acceptance/project` **仅为实际运行快照同步**（从 prototype 分支/worktree 最小同步本批 outbound 必要文件与新增测试/helper；列明同步清单、前后哈希/内容核对；不整目录覆盖）；同步前做 **pre-state 备份**（受影响文件清单 + SHA-256 + 文件备份副本，落 `.local/evidence/p13-wx/visual-c-integration/` 或等价目录），并写明确切的**恢复方法**（从备份或 prototype 基线 e9c7b748 对应文件恢复被同步文件；保留本地配置；运行后恢复默认状态/清理注入/guard；不 reset/不清库/不停服）；**保留** AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project.config.json`/`project.private.config.json`/`config.js`/`miniprogram_npm` 与本地配置（记录哈希前后对照）；**4336 保护**：不重启/不停服/不 reset/不清库/不写业务数据/不共享或生产迁移（health 200/PID/startTime 前后记录）；登录过期按既有开发兼容流程处理并透明记录；不退出/解绑；不改用户配置（P13 主 worktree ` M apps/miniapp/project.config.json` SHA `f4285f64…` 保持）。
- **独立功能验证（verifier，非实现者/非证据作者）**：独立核对源码/diff/范围（仅 outbound 必要文件）、测试基线与变异敏感性、定向/全量 miniapp/preflight/build 原始数字、验收副本同步与配置/4336 保护、实际 DevTools 证据（390/320 状态/截图/rect/命中）、分组排序与两轴/other/摘要带/清除/R-02 披露等合同条款；给出 **PASS/needs_revision**（或 FAIL）+ findings（must-fix 必须关闭）；报告落 `.local/evidence/p13-wx/visual-c-verify*/`（非实现者签署；实施者不给自己签 PASS）；不代签整体视觉/真机/HTTPS/用户验收。
- **独立设计复验（designer，非实现者/非证据作者）**：对照**用户七行混合表逐项**与研究交付、design-lead 设计规格，独立复验两视口实运行截图/量测（可自行复跑 DevTools）；**公共壳回归作为单独验收项**（原生 navigationBar 标题区、底部四 Tab 结构与 NAV-01 图标、中文标签/顺序/选中高亮、安全区、底部留白/最后内容不被遮挡）；评审车头/收货方/数量/两轴层级、密度、右对齐数字/描边/任务优先标识、320/390 压力、长文本、other 中性、条件带；对“C 作为全小程序统一视觉方向”的**样板潜力**给出结论（仅评估，不推广其他页面）；接受项/acceptable deviations/principle gap 逐项记录（principle gap 必须修复或按规程登记 residual）；结论 **pass/needs_revision**；设计复验通过 ≠ 用户采用为样板 ≠ 整体视觉/正式上线。
- **准入与决策**：本批内部验证与设计复验通过只代表本 prototype 分支/验收副本实跑范围通过；**独立通过不等于采用为全小程序视觉样板**。收口后**等待用户决定是否作为整个小程序的视觉样板**；是否推广到库存/单据等其他模块由用户后续按各自业务关系另定，本批不预先推广。不并入 P13 主分支（不并入 `codex/P13-WX`、不合并 master）、不推送、不发布。

### 18.6 边界与不做项

- 不推广库存、单据、我的、详情等任何其他页面；不改公共壳/主题/app.wxss/app.json/assets；不把 C 封装成全站设计系统/公共组件。
- D5（保留范围/不静默删减）、B9（文件能力接口稳定前阻塞）、D6（AppID/真机/真实登录/合法域名阻塞）均不动、不扩、不代签；真机/真实微信/HTTPS/最终 L3 仍不在本批。
- 不做研究 nice-to-have（N-01…N-06 等）及页面审查可选改进（catalog 文案去重、320 首屏、动态字体等）；不做折叠车次卡/整趟合计/抢单等研究明确不借的动作；不新增业务字段或统计口径。
- 不实现后端只读排序/分组接口、不改 API/契约/数据库/迁移/权限/依赖/共享逻辑；不改 `present.js`/`metrics.js`/`constants.js`/`api.js`/`request-sequence.js` 等既有语义；不新增自动查询/不增请求面/不改 `buildQuery` 参数。
- 不合并 master 或 P13 主分支、不推送、不上传体验版、不发布、不重建预览、不共享生产迁移、不跑完整 `npm test`/完整或定向 E2E/最终 L3；不改用户配置/不暂存用户 `project.config.json`；不写业务库/不 reset/不清库/不停 4336；不代签真实微信/真机/HTTPS/整体视觉/用户实际验收。

### 18.7 留待收口记录（合同登记占位，OPEN）

> 以下留待收口任务按实际提交与独立报告回填；§18.1–§18.6 合同口径不变。**合同登记时本批全部 OPEN/进行中；仅 prototype 分支 docs-only；不预先宣称任何通过；C 样板地位待用户决定。**

- prototype 分支实现代码 SHA / 最终 HEAD（逐文件清单、父提交、+/- 统计、tree）与合同/收口 docs-only commit：待回填。
- 改动文件清单（`pages/outbound` WXML/WXSS/JS + 新 helper + 新/更新 tests）与范围隔离证据（无其他页面/共享逻辑/API/迁移/依赖改动；P13 主分支/master/主 worktree 与用户 `project.config.json` 未变）：待回填。
- 测试/基线 red→green/变异/preflight/build/diff-check 原始数字、exit、耗时、日志路径与 SHA：待回填。
- 验收副本 pre-state 备份、最小同步清单/哈希、恢复方法执行结果、最终验收副本状态；AppID/base/设备/`project*.json`/`config.js`/`miniprogram_npm` 保护与 4336 保护记录：待回填。
- 实际 DevTools 390×844 / 320×568 证据索引（默认首屏/底部、四 Tab 点击、数量明细展开/收起、筛选三态弹层/条件带/清除、搜索/清除、空/加载/错误、rect/命中/无横溢/无遮挡/长文本/320 余量；`INJECTED`/`SYNTHETIC` 标注）：待回填。
- 独立功能验证（verifier）结论/findings 关闭、独立设计复验（designer）七行逐项/公共壳/样板潜力结论/acceptable deviations/principle gap：待回填。
- 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md`、收口报告与六份 docs 回填；R-02 仍 OPEN 的披露；边界“等待用户决定是否作为全小程序视觉样板，不并入 P13 主分支/不合并/不推送/不发布”：待回填。

#### 18.7.1 收口记录（2026-12-22，本批内部验证 + 独立设计复验通过，等待用户样板决定，待外部复核）

> 以下由收口任务 t7 按实际提交与独立报告回填；§18.1–§18.6 合同原文与 §18.7 登记占位保留不改。**本批 C+A 发货页正式原型完成；WX21-A…F PASS/CLOSED（仅本批正式原型范围，等待用户样板决定，待外部复核）。这是发货页正式原型的验证关闭，不等于用户已决定采用为全小程序视觉样板，不等于整体视觉验收/正式页面发布/全小程序上线；不预先推广库存/单据/其他页面；旧 NAV-01/PA-01/PA-02/研究批结论按原范围保留；R-02 仍 OPEN。**

- **独立结论**：t5 独立功能验证（verifier，非实现者/非证据作者）**Verdict=PASS，must-fix 0（blocker/high/medium 0），残余 R-V01…R-V09 low/info**；报告 `.local/evidence/p13-wx/visual-c-verify-report.md`、自采证据 `.local/evidence/p13-wx/visual-c-verify/`。t6 独立设计复验（designer，非实现者/非 t4 证据作者）**Verdict=pass，must-fix 0，principle gap 0，用户七行 aligned 7/7；acceptable deviations 4（AD-01…AD-04）、残余 low/info 8（R-01…R-08）**；报告 `.local/evidence/p13-wx/visual-c-design-review/review-report.md`、自采证据 `.local/evidence/p13-wx/visual-c-design-review/`。两者不互相替代；不签设计定稿/整体视觉/真实微信/真机/HTTPS/最终 L3。
- **分支/提交链（实际 git）**：prototype 分支 `codex/p13-wx-visual-c` / worktree `.local/p13-wx-visual-c-work`，基线 P13 `codex/P13-WX` HEAD `e9c7b748c08d01c01b9b4c4dd013241678051016`（代码 `5c1e966d`）。提交链：`e9c7b748` → `acbd070d916f028a49aa921d014c633a0e59c8d8`（t1 合同 docs-only，6 文件 +187/-0，tree `ec3f4b64…`）→ `14eb83c78343babbacf02d521d23b1d1ac6cf188`（t3 实现，5 文件 +3251/-255，tree `aa12002a…`，subject `feat(p13-wx): C+A hybrid outbound formal prototype`）→ **`52b40467daea2796601cfbf2750161d71ba74d93`**（t8 修复，父 `14eb83c7`，tree `b0f0831ba8770c0a193a19662e655ab2be25c95c`，2 文件 +114/-1：`index.wxss` +32、测试 +82/-1/23→24，subject `fix(p13-wx): keep empty-state clear action above fold on 320`；**原型代码 SHA / 代码 HEAD**）→ 本收口 docs-only 提交（父 `52b40467…`；**prototype 最终 HEAD**，完整 40 位见 `.local/evidence/p13-wx/visual-c-close/close-report.md` 与 `git rev-parse HEAD`；仅六份 docs）。**未并入 P13 主分支 `codex/P13-WX`（仍 `e9c7b748…`）或 master `35fb6f29dc13ecca113bab904b05b4d4a7a2b070`（`master=origin/master`）；未推送、未合并、未上传、未发布、未重建预览、未共享生产迁移；分支无 upstream；`52b40467` 非 master/P13-WX 祖先（exit 1）。** 主 P13 worktree `.local/p13-wx-work` 仍 `e9c7b748…`，`git status --short` 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `F4285F646D8CCC50B76B09AE01CA7F0EB1531D01619072FA85C7F3E3010EA35E` 未变、未暂存/提交/还原）；root `master@35fb6f29…` clean；收口后 prototype worktree clean。
- **修改文件清单与范围（`git diff --name-status e9c7b748..52b40467` 仅 5 个 apps/miniapp 文件 + 6 docs）**：`pages/outbound/index.js` +39/-2（新增 `require('../../utils/outbound-hybrid')`、`vehicleGroups/filterChips/filterEntryText` 投影、条件带刷新、`load()` 成功后同批投影、`toggleQuantities` 重建投影；未改请求/防抖/gate/合并/展开保留/`openOrder`/counts）；`index.wxml` +116/-70（C+A 结构：搜索→阶段轨→列表头→仅条件带→车次卡/收货方子组/订单体；单号/行数/明细独立；内层 `wx:for-item="item"` 保留 `{{item.metrics.actual.label}}`；空/加载/错误/分页尾/筛选弹层原语义）；`index.wxss` +500/-177（C+A 页面作用域 token-only 样式 + 唯一 `@media(max-width:340px)` 空态压缩）；新增 `utils/outbound-hybrid.js` +218（纯只读显示投影 helper）；新增 `tests/outbound-hybrid.test.cjs` +2485（24 项）。t3 提交 `14eb83c7` 为 5 文件 +3251/-255（含 wxss +474/-183、测试 2404）；t8 `52b40467` 为 2 文件 +114/-1。**零改动**：其他页面、`app.json`/`app.wxss`/`app.js`/`index.json`/`assets`/`config.js`/`project*.json`/`miniprogram_npm`/Vant/共享 utils（`present.js`/`metrics.js`/`constants.js`/`api.js`/`request-sequence.js` 等）/`apps/api`/`apps/web`/`apps/pda`/`packages`/迁移/`tests/e2e`/依赖；无新 UI 库/字体/主题/阴影/渐变；既有 30 个测试文件 0 修改（344/344）。
- **用户七行实现落地**：①顶部统计和筛选 C——完整 `van-search` 54px 不吸顶；阶段轨 48px sticky top0、四 Tab 47px 高（390 95.5 / 320 78 宽）、计数在上 16/700 标签在下 12、激活 `#294c64`+24×3 指示条；列表头 44px「发货计划 N 张 · 按车次」+入口三态（默认「全部仓库」62×44；仓库生效→实际仓库名 79×44+点/下划线/徽标；仅非仓库→「筛选」66×44+徽标）；仅 `filterCount>0` 的 44px 条件带（chips 28px、顺序 仓库→车号→收货方→货主→业务状态、中文值、货主不泄编码、数量=filterCount、草稿/搜索词不入带）+44×44「清除」（清已应用筛选保留 Tab/搜索）；弹层原 5 字段/重置/应用保留。②车辆 C——`buildVehicleGroups` 按 `vehicleNo` 且 `hasVehicleNo` 分组；无车号 `no:<id>` 逐单独立白车头不合并/无 chip；多单浅钢蓝 `--color-primary-soft #ecf2f9` + 「同车 N 单」chip 22px；单车白底；共享行「货主 · 仓库」仅组内全同才上提一次，混合各自显示；车头不可点、订单体整卡可点、数量明细 `catchtap`。真实 6 单=5 车组、仅 `浙B·31268`「同车 2 单」。③收货方 C——车辆组内按 `customerName` 分子组，首单收货方 18/700，同车同收货方续行中性「同收货方」，不同收货方/不同车不合并，每单保留独立状态/计划量/单号/行数/明细/展开/点击，不合计；真实数据无同车同收货方多单样本→H7/P4/FX-04 合成夹具+独立参考覆盖（不冒充）；R-V02 low 观察（续行未显式 N 单，与合同字面轻微表述差，非功能缺陷）。④任务优先级 A——`working→pending→confirmed→other/未知/空` rank 0→3，组按最小 rank、同级按首现索引稳定；真实显示序 `浙B·61752(-03 记录中/计划中)` → `浙B·31268[同车 2 单](甲 -01 待开始/计划中、乙 -02 待开始/计划中)` → `浙C·BX1366(-04)` → `浙B·8T206(P13WX-20261218-01 待开始/部分发货)` → `浙B·9K215(P13WX-20261219-01 已确认/已出库)`，扁平 `-03,-01,-02,-04,-06,-05`、6 单 0 丢 0 重；四 Tab 真实点击 4/1/1/6、counts 恒服务端 6/4/1/1；两轴并存（业务胶囊 neutral/primary/success 原 tone；任务标记记录中浅绿胶囊+实心点、待开始空心环、已确认对勾、other 中性纯文字/空槽省略；不出现「作业 ○ 其他」/空环；`present.js` 未改）；other 不进四 Tab。⑤密度 A——订单体 115、车头 62、单车卡 179、多单卡 295、底行 49（min 44）；双列右对齐 22/700 tabular 大数字+12px 单位+1×14 竖线（390 右缘 234/363，320 164/293，6 单齐）；原文保真 `34/10.8800, 5/1.6000, 4/1.2800, 22/7.0430, 9/2.8800, 5/1.6000`（不 Number/toFixed）；行数 15/2/3/2/3/2 行商品。⑥单号/明细独立——单号独立 12px 等宽完整不省略；行数独立；`.order-more` 66×44 `catchtap="toggleQuantities"` 真实点击仅 -03 展开、不跳详情、再点收起；四指标真实 DOM：计划量 `34 包 / 10.8800 吨`、已登记作业量 `5 件 / 1.5600 吨`、尚未确认量 `待确认`、动态 `{{item.metrics.actual.label}}`→`Web 确认实发` 值 `待确认`、`估算数量：暂无可验证估算`；按 id 保留展开态。⑦整体层级 C token-only——车牌 21/700 最强→收货方 18/700→计划量 22/700 右对齐→两轴 12→单号/行数/单位/共享行 12 secondary；无裸色/新字体/渐变/重阴影；运行时颜色与像素取色命中既有 token；原生 navigationBar/四 Tab/NAV-01 图标正常；系统字体、字号≥12、关键值不缩小。
- **320 首屏密度偏差（R-V01 / AD-01，按 t6 裁定原文口径如实记录，不写成 2 整单通过，待用户知悉）**：390×844 默认全部首屏 = **2 个完整车组 / 3 张完整订单**（`浙B·61752`、`浙B·31268` 甲/乙）+ 第 3 车组 `浙C·BX1366` 车牌露头约 31px。320×568 默认全部首屏 = **1 张完整订单体（`浙B·61752` 整卡 146–325）+ 第 2 车组 `浙B·31268` 车头完整（浅蓝车头、同车 2 单、共享行）+ 甲纺织厂身份行完整（含业务/任务两轴）+ 其计划量行顶部约 14px 露头**；乙单在窗下。**与 SPEC §18.3 L921 字面「320×568 首屏至少 2 张完整订单体 + 下一车头」存在 1 整单偏差**；设计复验 t6 裁定为 **acceptable deviation（非 must-fix）**：320 内容视口仅 446px、顶部控制区 146px、列表可用 300px；A 优先级首位为唯一记录中单车 `浙B·61752`（179+10），2 整单约 440>300，在不牺牲 44px 触控/关键字号/A 优先级前提下结构性不可达；实际已超出 `HYBRID_C_A_SPEC` §4.3/§5-D5 的 320 达标目标（G1 完整 + G2 车头完整 + 如实记录 -01 可见部分）。320「待开始」Tab 首屏 = `浙B·31268` 甲乙两整单完整（146–441≤446）；320 记录中/已确认 Tab 整卡+列表尾首屏；390 待开始亦 2 完整车组/3 整单。**以设计复验裁定与用户知悉为准，不写成 320 首屏 2 整单通过。** 其余偏差：AD-02 高度略超预算但落 110–125 区间（系统字体行盒，不压触控/字号）；AD-03 320 展开首格「吨」自然换行（首格高 72.8，完整可读，下滚 72px 全见）；AD-04 `.metric-label` 继承 `#697880` on `#eff2f4` 约 4.06:1（既有 app.wxss 指标类，非新增，留待全局 token 清理）；R-V02/R-V03/R-V04/R-V05/R-V07/R-V08/R-V09 等残余 low/info 见 t5/t6 报告。
- **320 空态修复闭环（t8 `52b40467`）**：before `14eb83c7`（归档 `visual-c-devtools/archive/14eb83c7/`）`.empty-wrap` 146–480（高 334）、`.empty-reset` 436–480（68×44）、scrollHeight 496 vs windowHeight 446 → 仅顶部约 10px 可见、需滚 50px；**after `52b40467`** `.empty-wrap` 146–263.59（高 117.59）、`.empty-reset` **219.59–263.59（68×44，computed height 44px，文字「清除筛选」）**、bottomMargin 182.41、scrollHeight **446=windowHeight**（无需滚动）；真实 tap 后恢复默认 6 单 5 车组 counts 6/4/1/1；390 不命中 `@media(max-width:340px)`，`.empty-reset` 436–480（bottom 480≤671）保持原留白/视觉；带条件空态（仓库=龙山库+收货方=丙纺织厂，真实 0 条）320 `.empty-reset` 271.59–315.59（68×44）≤446、390 488–532≤671，真实 tap 清除恢复默认。窄屏块仅调间距/装饰插图（160→40），不改 WXML/JS/helper/Vant/文案/字号（描述 14/按钮 13）/44px 触控/条件与 handler。
- **测试/预检/构建原始数字**：t3 `14eb83c7`：基线 e9c7b748 新专项 **0/23 red**（exit 1）；修复后新专项 23/23；19 文件定向 278/278；miniapp 显式 31 文件 **367/367**；11 变异全拦、恢复 23/23；`check:preflight` exit 0 **52,232ms**、`npm run build` exit 0 **193,496ms**、`git diff --check` exit 0。t8 `52b40467`：旧 WXSS 红验证 22 pass/2 fail（S2、S3）；新专项 **24/24**；19 文件定向 279/279；miniapp 显式 31 文件 **368/368**（0 cancelled/skipped/todo）；`check:preflight` exit 0 **97,378ms**、`npm run build` exit 0 **158,257ms**（Webpack Compiled successfully）、`git diff --check` exit 0。**t5 独立复跑（52b40467）**：miniapp 显式 31 文件 **368/368**（既有 30 文件 344/344、新专项 24/24、0 fail 0 skipped）；9 文件定向 103/103；`check:preflight` exit 0 **107,606ms**（copy 861/禁用词 0；tokens 900/新增 0；title 508/裸 title 0）；`build` exit 0 **186,823ms**（Webpack Compiled successfully 1.20m）；**独立变异 19 个：实现者测试拦截 18/19；V-J2（applyFilters 自身不刷新条件带）被成功后 `applyOwnerOptions` 同源等价刷新掩蔽，交付代码两处刷新都在、无产品缺陷（测试隔离度 info R-V03）；verifier 独立检查识别 19/19；恢复后 24/24 green**。测试变动：既有 30 文件零修改；新专项 23→24（S2 媒体查询断言同步 + 新增 S3 窄屏空态静态回归，+82/-1，未削弱）；无删断言/无 retries/fixme/固定 sleep/放宽阈值。**未跑**完整 `npm run test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建；不写成通过。
- **实际 DevTools 证据（390×844 / 320×568，验收副本 + 4336 + AppID `wx539425b4fa0aacac`；非静态 HTML）**：t4 integrator `.local/evidence/p13-wx/visual-c-integration/report.md`、`visual-c-devtools/index.md`：**624/624 审计检查通过**（390 320/320、320 304/304，0 失败；首轮归档 557 检查 552 通过=1 真实缺陷+4 取证缺口）；41 状态 JSON、63 PNG（41 simulator 原始+22 CUA 整窗 673×919）、32 次真实 tap（390 16+320 16，全 `toolOk=true`、`navigated=false`）；默认 6 单 5 车组顺序/两轴/精度/单号/行数；四 Tab 真实点击待开始 4 单 3 车组、记录中 1/1、已确认 1/1、全部 6/5，counts 恒 6/4/1/1；数量明细真实展开/收起（-03，四指标+动态标签+估算，不跳转）；筛选弹层真实打开，仓库=龙山库→4 单 3 车组 counts 4/3/1/0，收货方=甲纺织厂（非仓库）→2 单 2 车组 counts 2/1/0/1 且 31268 服务端同车数=1→无 chip、白车头，条件带 44px/chips 28px/清除 44×44、清除恢复默认；带条件真实空态（龙山库+丙纺织厂）0 条 counts 全 0、条件带与空态清除首屏完整并清除恢复；搜索 `31268`→2 单 1 车组 counts 2/2/0/0 并清除恢复；无匹配 `ZZZNOMATCH-20261221`→真实 0 条空态并真实 tap 清除恢复；390 window 390×671/scrollHeight 1293、320 window 320×446/scrollHeight 1259；底部列表尾「已显示全部 6 张」390 bottom 620.5（距底 **50.5px**）、320 bottom 429.5（距底 **16.5px**）均 ≤ windowHeight 不被原生底栏遮挡；阶段轨滚到底仍 sticky top0 h48；横向 `scrollWidth=windowWidth`（390/320 全真实态）、anomalies/overlaps=0；内部可点控件实测 ≥44：阶段 Tab 47 高、筛选入口 62×44/79×44/66×44、条件带清除 44×44、数量明细 66×44、空态清除 68×44、初始错误重试 144×44、弹层关闭 44×44、重置/应用 177×44 或 142×44；继承 low：行内错误重试 36×44（宽<44，pre-state 原样式，R-04/R-06）。t5 verifier 独立自采 42 状态/26 PNG/1380/1380、干净轮 390/320 各 16 次真实 tap 全 `navigated=false`；t6 designer 自采 66 PNG（40 真实+24 INJ+2 恢复确认）、42 真实态/26 INJ/6 补充 rect、44 次清洁期真实 tap 全 ok、route 全程 `pages/outbound/index`。透明：Vant 内部 input 自动化工具不回传 change → 用页面真实 handler `searchChanged`/`warehouseChanged`/`customerChanged`/`clearSearch` 设草稿 + 真实 tap 应用/清除/展开/切换/空态清除（未直接 setData 伪造结果）；designer INJECTED 状态（loading/error/inline-error/五 chips/带条件空态/other/无车号/混货主仓库/长文本/同车同收货方多单）显式标 `INJECTED`，非真实业务/故障、不写库；t5/t6 首轮 390 并发驱动互相干扰的取证整轮作废并归档（t6 `archive-contaminated-1532Z/`），结论只用 15:45Z 后独占干净轮；console error-like 0（仅框架 warn/info）；无编译错误；未发现本批进入详情页（t4/t5/t6 均未导航详情），未观察到「最近查看」本地记录变更。
- **验收副本最小同步/恢复/保护**：`.local/p13-wx-acceptance/project` 仅最小同步运行时 4 文件（逐文件 Copy-Item，不整目录覆盖）：最终 `pages/outbound/index.js` `67DC2A4A…F06B6CA`（18,489B）、`index.wxml` `65EE4C8E…2D496B`（12,010B）、`index.wxss` `383C5D23…25B1789E0`（17,327B）、新增 `utils/outbound-hybrid.js` `5F372E16…AE6EEEAA`（7,515B）；`index.json` 未同步、保持 pre `A8AA924C…FEE522`（106B）。pre-state 快照 `.local/evidence/p13-wx/visual-c-integration/pre-state/pages/outbound/`：`index.js 76C9965C…AA12`（16,664B）、`index.wxml A3F43FDE…D88845`（8,043B）、`index.wxss 0B31E5DA…6024CA`（8,721B）、`index.json A8AA…FEE522`（106B），与 `e9c7b748:apps/miniapp/pages/outbound/*` blob 一致（helper pre 不存在）。**恢复生产版方法（本轮未执行，保留新原型页面供用户查看）**：pre-state 4 文件复制回验收副本 `pages/outbound/` + 删除 `utils/outbound-hybrid.js` + `simulator_refresh` 刷新 + 校验 SHA（详见 `visual-c-integration/report.md` §4.2）。配置三 SHA `project.config.json 2F3B5A4D…B32B65754`、`project.private.config.json 1827AFB4…09E2D51`、`config.js 1ED1F0B9…0E90DDE` 与 `app.json 98C7CB7B…D25D37A`、`app.js 89C74658…3D3EBC79`、`app.wxss A3403D42…9C34A6`、8 图标、`miniprogram_npm` 466 文件/aggregate `6a8de2d9…b10c547` 全程与 pre 一致；保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`。**4336**：listener node PID **34328**、启动时间 `2026-12-20T17:41:51.2303752+08:00`、health 200 `{status:"ok",mode:"local-development",database:"mysql8"}` 全程不变（t4 开始/切换设备/结束、t5 前后、收口只读复核）；未重启/停服/reset/清库/写业务数据/共享迁移。**只读网络**：t4 guard 390 64 次、320 64 次全 GET 200（14 列表+50 work-list 每阶段）、`blockedWrites=0 nonGet=0 badStatus=0`、restored=true；t5 干净轮同样 64+64 GET 200、blockedWrites=0、restored=true。**登录透明**：t4 进场会话过期，经既有开发兼容登录页真实 handler 用合成验收账号登录（凭据仅内存、不落盘/不回显，日志脱敏），此后保持已登录，未退出/解绑/改密；结束状态 **390×844 / iPhone 12/13 (Pro) / `pages/outbound/index` / 顶部 / 已登录 / 默认全部 6 单 5 车组 / counts 6/4/1/1 / 0 条件 / 0 展开 / 无 guard 残留**。
- **样板潜力与迁移边界（t6，仅评估不推广）**：designer 认为**足以作为「发货页视觉样板」候选，等待用户决定**；可迁移原则 P1–P7：P1 先认业务容器再认单据（共享上下文只出现一次）；P2 计数在上/标签在下的等分阶段轨（≤4–5 个互斥阶段、权威计数、≥44 触控、sticky）；P3 列表头「对象+N 张 · 排序口径」+单一筛选入口+仅生效条件带（草稿不泄漏、0 条件不占高）；P4 右对齐 tabular 大数字+弱化单位、保留源精度（仅字符串切片不四舍五入）；P5 业务状态胶囊+任务/作业进度标记两轴并存、不合并、多编码不只靠颜色；P6 单号/行数/明细独立（单号完整、44px 独立 catchtap、动态指标只读披露）；P7 token-only 克制 C 语言（白卡+浅钢蓝仅真实成组、1px 细线、无重阴影/渐变、secondary 弱文、主色只给动作/激活/条件、关键值不因小屏缩小）。**只适合车次/发货关系、不迁移**：车头（车牌 21/700+共享货主·仓库+同车 chip/`同车 N 单 · 已显示 M 单`）、按 `vehicleNo` 分组/无车号逐单隔离/混货主仓库自显、车内收货方子组与「同收货方」续行、列表头「· 按车次」、`working→pending→confirmed→other` 发货作业优先级及其视觉词、计划量「包｜吨」双列。**明确不建议直接推广**：库存（核心关系是库存查询/盘点/调整/流水，锚点可能是仓库/库位/货主/商品批次而非车次，另立库存页设计）、单据（类型/日期/往来方/状态/金额/行数等关系不同，按单据业务设计）、我的/登录/配置等非列表页；任何跨页推广均需用户决定并各自设计、两视口真实运行与设计复验；R-02 是大数据量列表推广前的生产前置。本 pass ≠ 全小程序视觉验收/长期样板自动采用/真机/HTTPS/L3。
- **残余与未验证项（如实披露）**：R-02 **仍 OPEN**（生产 `pageSize=10` 跨页只读排序/稳定归组/部分同车 chip/全量 facets 一致性未实现、未验证；真实 6 单 total=6 一页全量 `hasMore=false` 不代表 >10 条多页正确；无后端改动、不关闭 R-02）；未真实触发/未实拍：`hasMore=true` 进度/加载更多/部分同车 chip 视觉（单测 FX-08/P6 mock）、`workListWarning`/`countsReady=false`「—」、真实网络故障文案布局（designer INJECTED 仅视觉检查）、无清除按钮纯空态（未伪造）、真实键盘键入 Vant input（自动化限制→真实 handler）、`openOrder` 整卡跳转（t3/t5 覆盖）、真机/真实微信/HTTPS/合法域名/生产/最终 L3；已知 low/info：t5 R-V01…R-V09（R-V01→AD-01、R-V02 续行无 N 单、R-V03 V-J2 等价刷新掩蔽无产品缺陷、R-V04 输入工具、R-V05→AD-03、R-V06 R-02、R-V07 console 透明、R-V08 并发作废归档、R-V09 报告简称歧义）；t6 AD-01…AD-04、R-01（R-02 已知限制）、R-02 继承 token、R-03 空态 CTA 左对齐 x14、R-04 行内重试 36×44 继承、R-05 style 探针部分、R-06 未验证视觉状态、R-07 320 底部 16.5px 略紧、R-08 边界。不等同实体真机/真实微信/HTTPS/现场验收。
- **关闭/等待用户决定**：关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md`；收口报告 `.local/evidence/p13-wx/visual-c-close/close-report.md`；六份 docs 回填（本 §18.7.1、`P13_WX_ACCEPTANCE` §23/§23.1、`DECISION_LOG` P13WX-39、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.28）；`s2-review/README.md` 已追加最新状态。**是否将本发货页正式原型作为整个小程序视觉样板、是否允许后续其他模块按各自业务关系推进，等待用户决定（不是自动生效）；不并入 P13 主分支、不合并/推送/发布/上传/预览重建/共享或生产迁移；不代签整体视觉/正式上线/真机/真实微信/HTTPS/用户实际验收；R-02 生产前置仍 OPEN。**

#### 18.7.2 用户确认采用与并入 P13 功能分支（2026-12-22，仅发货页视觉样板）

> 2026-12-22 用户在选项确认中明确：① **确认 C+A 发货页正式原型（代码 `52b40467…`）作为发货页视觉样板**；② **接受 AD-01**；③ **并入 P13 功能分支 `codex/P13-WX`；其他模块分别出正式原型**（库存/单据/我的等不直接套用车次结构，按各自业务关系另行设计、真实运行与复验）。本节是对 §18.7.1“等待用户样板决定”的确认与后续动作，不改变 §18.1–§18.6 合同原文与 §18.7.1 关闭记录；WX21-A…F 保持 PASS/CLOSED（仅本批正式原型范围）。

- **并入结果（仅 P13 功能分支，非 master）**：在 `.local/p13-wx-work`（branch `codex/P13-WX`）执行 `git merge --no-ff codex/p13-wx-visual-c`，merge commit **`d0d1a501fd5d03c56690601fac24c7b839d3c0f6`**（parents `e9c7b748c08d01c01b9b4c4dd013241678051016` + `a2027391fc3ab93dc1aaed9827efad7a01567119`；tree `17d655c53c7950acb59f750818c98d145033c998`，与 prototype 最终 HEAD `a2027391` 完全相同）。原型代码 SHA 仍 **`52b40467daea2796601cfbf2750161d71ba74d93`**；并入未新增/修改代码或测试。主 worktree 的既有本地 ` M apps/miniapp/project.config.json` 保留未动（SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`）。**未合并 master（仍 `35fb6f29`）、未 push、未发布/上传/预览重建。**
- **AD-01 用户确认**：按 §18.7.1 记录原文——320 默认全部首屏为 1 整单（61752 整卡 146–325）+ 31268 车头完整（浅蓝车头/同车 2 单/共享行）+ 甲纺织厂身份行完整 + 计划量行顶部约 14px 露头；与合同字面“至少 2 张完整订单体”差 1 整单，是 A 任务优先级 + 320 压力尺寸的结构性取舍；超出 HYBRID_C_A_SPEC §4.3/§5-D5 的 320 目标（G1 完整 + G2 车头完整）；320 待开始 Tab 首屏 31268 甲乙两整单完整；390 默认 2 完整车组/3 整单 + BX1366 车牌露头。**不写成 2 整单通过**。用户接受不改变 R-02、真机/真实微信/HTTPS/D6、最终 L3 等未完成边界。
- **样板范围**：仅限**发货页**视觉样板；不是全小程序视觉验收/整体视觉通过；不直接推广库存、单据、我的等。其他模块如需采用类似原则（P1–P7），须各自按业务关系另立规格、原型、实跑与独立复验并另行确认；车头/同车 chip/收货方子组/按车次/作业状态/包吨双列等仅车次元素不迁移。
- **未关闭项**：R-02（生产 `pageSize=10` 跨页只读排序/稳定归组/部分同车 chip/全量 facets 一致性）仍 OPEN，生产化前需产品/后端另行确认与实现；本批不改 API/后端/数据库；原型仅对已加载真实 6 单（total=6，hasMore=false）验证。
- **验收副本/证据**：验收副本 `.local/p13-wx-acceptance/project` 仍保留 `52b40467` 运行时 4 文件（与并入后 P13 代码树一致），AppID `wx539425b4fa0aacac`/base 4336/设备 `P13-WX 320x568`/本地配置未变；恢复生产版方法见 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md`。本次并入记录与用户选择原文见 `.local/evidence/p13-wx/visual-c-close/adoption-record.md`；收口关闭证据/独立报告指针保持 §18.7.1（`closure-visual-c-prototype.md`、`visual-c-verify-report.md`、`visual-c-design-review/review-report.md`、`visual-c-devtools/index.md`）。
- **边界**：不授权 master 合并、推送、上传体验版、发布、预览重建、共享/生产迁移、完整 E2E、最终 L3；不代签真实设备/真实微信/HTTPS/用户实际验收；主 P13 分支后续其他模块工作须另立合同与团队，不直接套用本页结构。

## 19. P13-WX 库存页独立正式原型批合同（2026-12-22，用户选择库存页先行）

> 依据：用户 2026-12-22 在“下一步”选项中选择 **「先做库存页独立正式原型（推荐）」**；上批用户选择/采用记录 `.local/evidence/p13-wx/visual-c-close/adoption-record.md`；上批关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md`；研究/上批交付 `.local/evidence/p13-wx/visual-design-research/`（`README.md`、`HYBRID_C_A_SPEC.md`、`VISUAL_DIRECTION_PROPOSALS.md`）；现行台账（`P13_WX_SPEC` §18、`P13_WX_ACCEPTANCE` §23、`DECISION_LOG` P13WX-40、`TEAM_TEST_GOVERNANCE` §31.29）。台账：`P13_WX_ACCEPTANCE` §24 / WX-22；`DECISION_LOG` P13WX-41；`TEAM_TEST_GOVERNANCE` §31.30。**本合同登记在独立 prototype 分支 `codex/p13-wx-visual-stock` 的 worktree `.local/p13-wx-visual-stock-work`（从 P13 HEAD `c6088cc8` 新建；基线 `c6088cc84db06f76ad2e9653a640f1569fd7ce72`），仅 docs-only 提交，不改变 P13 主分支/主 worktree。合同登记时本批全部 OPEN/进行中；库存页设计仅以库存自身业务关系为准，由 design-lead 只读研究后规格化，不预先照搬上批发货页结构；本批独立于已采用的 C+A 发货页样板，不将其推广到库存。**

### 19.1 背景与用户选择（2026-12-22）

- **上批事实（只读）**：C+A 发货页正式原型（代码 `52b40467daea2796601cfbf2750161d71ba74d93`）已于 2026-12-22 经用户确认仅作为**发货页视觉样板**，并以 merge commit `d0d1a501fd5d03c56690601fac24c7b839d3c0f6` 并入 P13 功能分支 `codex/P13-WX`（merge `d0d1a501`、代码 `52b40467`），随后采纳记录 docs-only 提交为 P13 HEAD `c6088cc84db06f76ad2e9653a640f1569fd7ce72`（下文 `c6088cc8`）。用户同时明确“其他模块分别出正式原型”，库存/单据/我的等不直接套用车次结构。
- **用户选择（2026-12-22）**：用户选择「先做库存页独立正式原型（推荐）」：先只读梳理库存页真实业务关系（货主/仓库/商品/批次等）→ 按库存自身关系出 design-lead 设计规格 → 真实 WXML/WXSS/JS 正式原型 → 真实 DevTools 390×844 / 320×568 实跑 → 独立功能验证与独立设计复验 → 关闭并等待用户采用决定。这是独立新批次，不把 C/A 推广到库存。
- **可迁移的只是原则，不是结构**：上批设计复验总结的可迁移原则 **P1–P7**（业务容器先行 / 计数在上阶段轨 / 列表头+仅生效条件带 / 右对齐 tabular 大数字保真 / 两轴多编码不合并 / 单号·行数·明细独立 / token-only 克制 C 语言）**只按库存自身业务关系逐条评估适配**（见 §19.3）；不照搬车头、同车 chip、“同车 N 单 · 已显示 M 单”、收货方子组/“同收货方”、列表头“· 按车次”、`working→pending→confirmed→other` 任务优先级及其视觉词、业务/作业状态两轴胶囊、计划量“包｜吨”双列等车次/发货关系专属组合。
- **不预先固定答案**：库存页面应如何组织（是否按货主/仓库/商品/批次成组、列表头与计数口径、是否右对齐数值、两层库存层的视觉层级与行/列形态、筛选入口与条件摘要、卡片密度与首屏目标、320 适配等）由 design-lead 对现行 stock 源码、服务端只读字段与真实验收数据研究后在库存设计规格中落定并给出依据；本合同只规定方向、边界、不变量与验收口径，不把上批形式预设为答案。

### 19.2 范围与不做项（有限范围）

- **允许改动（仅 prototype 分支/worktree）**：
  - `apps/miniapp/pages/stock/index.wxml`、`index.wxss`、`index.js`（必要范围；`index.json` 如无必要不改）；
  - 如设计需要，新增**本页专用只读显示投影 helper** `apps/miniapp/utils/stock-<suffix>.js`（独立新文件，不得改写既有 `utils/stock-view.js`、`utils/stock-snapshot.js` 或其他共享 utils；若必须改现有共享模块，先消息 lead 并在合同补充，不得擅自扩范围）；
  - `apps/miniapp/tests/` 下新增/必要更新的测试（已有测试不得删除/放宽）。
- **唯一视觉对象**：库存页 `tab === 'inventory'`、`view === 'list'`、默认非 `labelActive` 的「实际库存」默认列表主视图，包含：
  - 顶部「实际库存 / 条码资料」查询维度 tab（`tabs`、`switchTab`）；
  - 搜索行（`van-search`、`keyword` 草稿、`appliedKeyword` 已应用、`searchNow`、`clearSearch`、`keywordDraftDirty` 的“关键词尚未应用，按搜索键查询”提示）；
  - 货主/仓库筛选入口（`filter-trigger`、`filterButtonText`）、弹出面板（`filter-panel`：货主/仓库 picker、已生效范围 `appliedFilterText`、更多货主、重置）、已生效条件摘要与清除（`applied-line`/`appliedFilterText`/`resetFilters`）；
  - 服务端两类库存概览 `overview`（`snapshotReady` 时：按包/吨聚合层 `overviewAggregate*` 与按件重实桶层 `overviewBucket*` 分列、不相加、更新时刻 `overviewAsOfText`）；
  - 结果头 `list-head`（`groupCountText` 商品卡数量）+ 「按标签找货」入口（`openLabelDialog` 保留）；
  - 普通商品库存卡 `groups`（商品名 `productName`、规格/副标题 `subTitle`、货主 `ownerName`、仓库/范围 `scopeText`、两层数值 `item.aggregate.text` / `item.buckets.text`、明细入口“明细 ›”/`openGroup`）；
  - 实际列表状态：加载（`loading && !listHasRows` 的 `van-loading` “正在加载库存”）、初始错误卡 + `retry`、快照不可用/阻断卡 `snapshotBlocked`（`snapshotBlockedTitle`/`snapshotBlockedText`，动作 `resetFilters`/`openFilterPanel`/`retry` 按实际条件显示）、内联错误条 `inline-error`（有行时 + `retry`）、空态 `empty-wrap`（`van-empty description="没有符合条件的库存"` + 可清条件时 `clearableEmpty` 的“清除筛选”/`clearAllFilters`）、`list-end`“已显示全部 {{groups.length}} 项商品”（沿用现有条件）、只读说明 `stock-readonly-note`“库存仅查看，不在此调整；扣减以电脑端确认发货为准。”、加载更多/下拉刷新（如现有实现与真实数据适用，`loadMore`/`onReachBottom`/`onPullDownRefresh` 按现状）；以及筛选面板/条件摘要/搜索草稿提示等上述状态。
  - 允许为上述显示目的新增只读派生字段/显示投影（不改业务值）。
- **明确不做视觉重做（保持现状与行为、不得回归）**：
  - `tab === 'catalog'` 条码资料整块（`catalog-intro`、货主选择、完整条码、查询、结果、只读说明、`cat*` 数据/绑定/文案/样式）；
  - `view === 'detail'` 库存明细整块（`detail-head`/返回、`detail-head-card`、查件重明细 `detailBatchChanged`/`detailKgChanged`/`clearLabelFilter`、账面核对 `toggleDetailCheck`、按包/吨按仓拆分 `aggregateLayer`、按件重 `bucketLayer` 的仓库→批号/等级→单包件重 `toggleBatch`、`weights` 展开、`detail-note` 等）；
  - 按标签找货弹层（`van-popup`/`label-sheet`：`labelDraftBatch`/`labelDraftKg`/`closeLabelDialog`/`submitLabelFind`）、`labelActive` 分支的标签查找结果（`label-summary`、`hits`、`label-unknown`/`toggleLabelUnknown`、`check`/`toggleLabelCheck` 账面核对）、`labelInvalid`/`labelLoading`/`labelError` 等标签态。这些与默认列表 `labelActive=false` 互斥；保持原样并回归（不得改其行为/文案/数据/类名绑定）。
  - 页面外其他页面（含 outbound 已采用样板、NAV、我的、单据等）、全局 `app.*`（`app.js`/`app.wxss`/`app.json`）、`assets`、`config.js`、`project*.json`、`miniprogram_npm`/Vant、共享 utils。
- **结构与样式隔离**：`index.wxml`/`index.js`/`index.wxss` 中保留 `catalog`/`detail`/标签弹层/标签结果等原结构、类、绑定；新增或调整的样式只能作用于默认实际库存列表主视图，**不得影响** `catalog`/`detail`/标签弹层/标签结果的外观、间距或布局。若实现采用更强隔离（例如为默认列表主视图加新的根容器类，把新样式限定在其作用域下），须在实现报告与设计规格中注明作用域选择器及未包裹区域，并由 verifier/designer 复验保留子视图无回归。
- **技术栈**：原生 WXML/WXSS/JS；仅用现有 `@vant/weapp` 1.11.7 既有组件（不改 Vant 源码/`miniprogram_npm`，不新增依赖）；颜色/间距/圆角/字号只用既有 `app.wxss` theme tokens 或既有页面类；不引新 UI 库/字体/主题/新裸色值/新阴影/新渐变；`app.wxss` 不改；原生 navigationBar/tabBar 保留（NAV-01 四个主 Tab 图标与选中高亮不回归）。
- **不做/不执行**：不新增或修改 API/后端/契约/数据库迁移/依赖/权限/写链/业务规则；不改用户配置（P13 主 worktree `.local/p13-wx-work` 既有用户本地 `M apps/miniapp/project.config.json`，SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`，绝不暂存/提交/还原；prototype worktree 的 `project.config.json` 亦不改）；不并入 `codex/P13-WX` 或 master、不合并/不推送/不上传体验版/不发布/不重建预览/不共享或生产迁移；不跑完整 `npm test`、完整/定向 E2E、最终 L3；不代签真实微信登录/真机/HTTPS/合法域名/D6/整体视觉/用户实际验收。
- **本批不是**：全小程序视觉验收；把 C+A 或本库存原型自动推广为全站/全模块设计；正式页面上线；像素稿复刻；后端只读能力交付。

### 19.3 库存业务/设计合同

1. **库存自身业务关系先行（design-lead 只读研究与规格）**。
   - design-lead 必须先只读核对现行 `pages/stock/index.{js,wxml,wxss}`、既有只读投影 `utils/stock-view.js`/`utils/stock-snapshot.js`、服务端返回与真实验收数据（只读，不写库），梳理：货主、仓库（同名异码仓的显示口径）、商品/规格、按包/吨聚合层与按件重实桶层、批次/等级/单包件重、库存概览 vs 商品卡 vs 库存明细、按标签找货/账面核对的边界、只读说明；并产出**库存页设计规格**（落 design-lead 证据目录，如 `.local/evidence/p13-wx/visual-stock-design/`，文件名由 lead 任务约定）作为实现唯一设计依据。
   - 设计规格须逐条评估 P1–P7 是否适用于库存及如何适配（或明确不采用及理由），并给出库存页信息架构、层级、密度、两层库存的视觉表达、筛选/搜索/条件摘要、空/加载/错误/快照不可用/内联错误/只读说明/列表尾、390×844 与 320×568 布局与首屏目标、触控与长文本规则、验收 checklist。规格可以否决某条原则的套用（如库存没有阶段轨/任务轴），但不得违反本合同不变量。
2. **P1–P7 只按库存自身业务关系适配（逐条约束，非预设结论）**：
   - **P1 先认业务容器，再认单据（共享上下文只出现一次）**：先研究库存是否真实存在统一、稳定的分组锚点（可能没有；候选如货主/仓库/商品/批次/等级，不能预设）。不得把“车头”“同车”“收货方子组”搬到库存；不得为分层/成组而发明业务上不存在的容器或合并不同货主/仓库/商品的库存。
   - **P2 计数在上、标签在下的等分阶段轨**：仅适合少量互斥的业务阶段且须有权威计数。库存顶部「实际库存 / 条码资料」是两个查询维度而非作业阶段，**不得硬造阶段轨、不得为维度 tab 编造计数**；若设计在列表内使用结果计数或筛选计数，只能来自既有服务端/既有投影字段（如 `groupCountText`、`activeFilterCount`），不本地重算 total、不重算两层数量。
   - **P3 列表头 + 单一筛选入口 + 仅生效条件摘要带**：列表头可沿用/适配现有 `groupCountText` 与「按标签找货」入口；筛选入口沿用现有 `filter-trigger`/`filterButtonText` 语义；已应用条件摘要只展示已生效条件（`appliedFilterText`/`activeFilterCount` 同源），不得把草稿关键词或未应用的筛选草稿混入；保留 `resetFilters`/`clearAllFilters` 各自既有语义（清除已应用筛选 vs 全清）。条件摘要/清除的形态、位置、顺序、文案与是否 chips 由库存设计规格确定，但须保持同源、无假按钮、触控 ≥44px、不改变筛选语义。
   - **P4 右对齐 tabular 大数字、单位弱化、保留源精度**：用于两层库存数值展示时，数值/单位/小数位/文本必须**原文保真**（直接取 `overview*`/`item.aggregate.text`/`item.buckets.text` 等既有服务端或只读投影结果；需要拆分展示时只做字符串切片/只读派生，不得 `Number()`/`toFixed()`/四舍五入/重排小数位/改单位/加千分位/重算合计）。**两层库存不得并成一个合计或同一求和**；是否右对齐、行式或列式、数字字级、层标签形态由库存设计规格确定，但不得牺牲 320 可读性、不得截断/隐藏关键值/缩到 <12px。
   - **P5 两轴多编码不合并**：库存页没有发货“业务状态 + 作业状态”两轴，**不得硬造任务/作业状态、优先级标记或状态胶囊**。库存自身确有并行的两类语义（**按包/吨聚合层 vs 按件重实桶层**），须始终分列、各自有清晰层标签（文字/形态等多编码，不只靠颜色区分），不相加、不合并为一层、不互相折算；unknown/资料不足不等于零的现有口径保留（概览/明细既有文案口径）。
   - **P6 单号/行数/明细独立**：库存商品卡没有发货单号/行数，**不硬造单号/行数**；可迁移的是“标识完整 + 明细入口独立”：商品名/规格/货主/仓库范围等标识按现行字段完整可读（长值规则见规格）；「明细 ›」等进入明细的入口保持独立可点/可识别，不因视觉改版而误触其它动作；若增加任何明细只读披露，只展示既有字段/动态文案，不新增业务值。不改变 `openGroup` 进入明细的现有行为。
   - **P7 token-only 克制语言**：只使用既有 `app.wxss` tokens 与页面既有类；不新增裸色值/新字族/新主题/新渐变/新重阴影/新 UI 库/图标库；系统字体、关键字号不低于 12px、关键值不因小屏缩小/截断/隐藏；主色只给动作/激活/条件；不为了“像 C”而给库存强加无业务意义的浅钢蓝成组底色或车次式容器。
3. **两层库存（按包/吨聚合层 vs 按件重实桶层）分列不相加、服务端数据保真**：
   - 概览两层（`overviewAggregatePackagesText`、`overviewAggregateWeightText`、`overviewAggregateProductCountText` 与 `overviewBucketPiecesText`、`overviewBucketWeightText`、`overviewBucketProductCountText`）与商品卡两层（`item.aggregate.text`、`item.buckets.text`；按现行字段与 `stock-view.js` 只读投影）各自展示，不合并、不相加、不重算、不伪造合计/数量/件数/吨数；只显示现有数据实际存在的层（如无 `item.aggregate`/`item.buckets` 时保持现有隐藏条件，不显示 0/占位假值）；`overview` 仅 `snapshotReady` 时显示，`snapshotBlocked`/部分数据/快照完整性逻辑不变；既有“两类库存分别统计，不相加”“资料不足不等于零”“更新 {{overviewAsOfText}}”等文案口径不弱化。
   - 如需前端拆分数值/单位以适配视觉（例如大数字+单位分栏），必须由 design-lead 规格明确“可拆/不可拆”范围，且实现为只读显示投影（不改业务值/精度/单位/求和口径），并配纯函数单测（保真、不合计、空/零/缺层/未知等）。
   - 不改现有 `stock-view.js`/`stock-snapshot.js` 的投影/校验/快照语义；如需复用只能 require 只读函数或新增独立只读 helper。
4. **只读与业务语义**：库存页只读、无任何写操作/写按钮/写请求；不在此调整库存，扣减以电脑端确认发货为准；只读说明文案保留；不新增自动查询、不增加/减少请求、不改 API 参数与请求顺序/取消/gate 语义；不改 `groups`/聚合/桶数据来源与含义；不改空/错/加载/快照不可用/内联错误/重试/下拉刷新/加载更多/结束态的条件与行为。
5. **PA-02（不回归）**：关键词草稿 `keyword` 与已应用 `appliedKeyword` 分离；`keywordDraftDirty` 提示“关键词尚未应用，按搜索键查询”保留；`keywordChanged` 只写草稿/提示，`commitKeywordDraft`/`searchNow`/`applyFilters` 提交草稿并只读已应用词发起一致快照请求，`clearSearch`/`resetFilters`/`clearAllFilters` 双清与既有语义，货主/仓库即时筛选不采用草稿；摘要/计数/空态/列表/快照/请求/明细/标签查询只认已应用关键词；已应用/草稿/零结果/失败/重试同源。任何视觉改版不得把草稿显示为已应用或让摘要/计数/结果不同源。
6. **PA-01（不回归）**：所有随视口伸缩的 `van-button` 行（筛选/弹层/空态/明细/标签弹层等）内部 `.van-button` 保持真实 `block` + `custom-style="width: 100% !important; min-width: 0 !important;"` 的既有做法或等价已证明方案；320/390 内部 rect 不重叠/不越界/文字完整/高 ≥44；不改 Vant 源码、不缩字号/裁切。
7. **NAV-01（不回归）**：原生 navigationBar 标题区、底部四主 Tab（发货/库存/单据/我的）图标/中文标签/顺序/选中高亮/安全区不变；不改 `app.json`/tabbar 图标/`assets`。
8. **全部现有 handlers/状态/文案保留**：现行 stock 页的 handlers（含 `switchTab`、`keywordChanged`、`searchNow`、`clearSearch`、`commitKeywordDraft`、`toggleFilters`、`openFilterPanel`、`ownerChange`、`warehousePicked`、`applyFilters`、`resetFilters`、`clearAllFilters`、`loadMoreOwners`、`prefetchOwners`、`prefetchWarehouses`、`retry`、`loadMore`、`onReachBottom`、`onPullDownRefresh`、`openGroup`、`closeDetail`、`retryDetail`、`openLabelDialog`、`closeLabelDialog`、`labelDraftBatchChanged`、`labelDraftKgChanged`、`submitLabelFind`、`retryLabelSearch`、`clearLabelFilter`、`toggleLabelUnknown`、`toggleLabelCheck`、`toggleDetailCheck`、`toggleBatch`、`detailBatchChanged`、`detailKgChanged` 等，以现行源码为准）不删除、不改名导致 WXML 绑定失效、不改其请求/状态机/文案/空错恢复/只读说明语义；不改变既有 `data-*`、`wx:key`、`wx:for-item` 等绑定语义。

### 19.4 测试、预检、构建与真实 DevTools 合同

- **测试**（仅 `apps/miniapp/tests/`）：
  - 如新增只读显示投影 helper：纯函数单测覆盖数值/单位原文保真（不 Number/toFixed/不重算/不四舍五入/不加总不合并）、两层分列不相加、缺层/零值/未知/空数据、卡片投影字段（商品/规格/货主/范围/明细入口等）不丢不改；如采用字符串拆分（数字/单位/计数）逐项验证等价原文。
  - 结构/静态测试：默认实际库存列表主视图关键结构/绑定/类语义保留；`catalog`、`detail`、标签弹窗/标签结果的 WXML/JS/WXSS 结构与绑定未被改（如用只读对比或关键选择器断言）；PA-02 草稿/已应用与提示、PA-01 `block/custom-style`、NAV-01 图标不回归；无新裸色/新库/新主题；新样式不泄漏到保留视图。
  - 行为/状态回归：现有 `s2-stock.test.cjs`、`pa-fixes.test.cjs`、`structure.test.cjs`、`tabbar-icons.test.cjs` 等保持通过；新增测试对基线 `c6088cc8` 上针对本批新视觉/新投影的断言必败（red，列失败断言/计数）→实现后通过（green）；既有测试不得删除/放宽/加 retries/fixme/固定 sleep/放宽阈值；变异敏感性（由设计规格与实现报告列明，例如：合并两层/加总或伪造合计/改精度或单位/Number 化/重算数量/把草稿当已应用/改筛选语义/丢明细入口或破坏点击/改请求参数或发写请求/修改保留子视图/新裸色或新库/新样式泄漏到 catalog 或 detail 等）逐项被测试拦截，不写永真断言。
  - 运行命令：`apps/miniapp/tests` **显式文件清单的全量定向**（如 `node --test apps/miniapp/tests/*.test.cjs` 或逐个列明；基线 `c6088cc8` 登记时现有 31 个 `.test.cjs` 文件、368 项，见上批记录；仅作基线，不是仓库根 `npm run test`）；定向 `structure.test.cjs`、`tabbar-icons.test.cjs`、`pa-fixes.test.cjs`、`s2-stock.test.cjs` 及本批新增测试；`npm run check:preflight`；`npm run build`；`git diff --check`。记录命令、原始 pass/fail/skipped、exit、耗时、日志路径与 SHA；preflight/build 结果如实记录。**不跑**完整 `npm run test`、完整/定向 E2E、最终 L3；不把未运行写成通过，不把 L2/原型验证当 L3/可合并。
- **真实 DevTools 运行证据（390×844 与自定义 `P13-WX 320x568`；非静态 HTML/研究原型）**：
  - 环境：实际验收副本 `.local/p13-wx-acceptance/project` + API base `http://127.0.0.1:4336/api/v1` + AppID `wx539425b4fa0aacac` + DevTools 真实运行（模拟器逻辑视口以 systemInfo 为准；原始模拟器 PNG 为窗口缩放输出时须注明并保留整窗/状态 JSON）；合成/注入状态必须标 `INJECTED`/`SYNTHETIC`；不写业务库、不 reset、不停服、不重启 4336。
  - 两视口实际运行并取证（以默认实际库存真实数据为准，量测如实记录，不预设条数/数值）：
    - 默认「实际库存」列表首屏与底部：顶部维度 tab、搜索行、筛选入口、`overview` 两层概览（数值/计数/单位/层标签/“两类库存分别统计，不相加”/更新时间）、结果头 `groupCountText` 与「按标签找货」、可见商品卡（商品/规格/货主/仓库范围/两层数值/明细入口）、`list-end`“已显示全部 N 项商品”或实际加载更多态、只读说明、底部安全区/底栏不遮挡末内容、无横向溢出/重叠/截断主值。
    - 搜索（PA-02）：输入关键词但未提交 → `keywordDraftDirty` 提示“关键词尚未应用，按搜索键查询”可见、列表/摘要/计数仍为已应用快照、无额外请求；`searchNow`（或搜索键）→ 已应用关键词更新、提示消失、请求快照结果与计数/空态同源；`clearSearch` 恢复；如自动化无法驱动 Vant 内部 input，可用页面真实 handler + 真实 tap 并如实注明（不直接 setData 伪造结果）。
    - 筛选：点 `filter-trigger` 打开 `filter-panel`（货主/仓库 picker、已生效范围、重置、更多货主按现状）；应用货主/仓库筛选 → `appliedFilterText`/`activeFilterCount`/`filterButtonText`/摘要/清除与结果同源、请求参数正确；`resetFilters` 清除已应用筛选；筛后空结果仍保留条件摘要与出口；如做 chips/条件带改造，验证条数=生效条件、中文值、货主只显示名称不泄编码、草稿不入带、清除 44×44。
    - 两层概览/商品卡/两层数据保真/不合计：逐卡核对按包/吨与按件重两层的数值、单位、精度、计数与原文一致；两层分开、无合计/汇总相加/重算字段/伪造数量；只显示实际存在的层；快照不一致/阻断时概览不显示（`snapshotReady=false` 行为不变）。
    - 明细入口：真实点击商品卡/明细入口进入 `view === 'detail'`（现行明细，查件重/账面核对/层级展开按现状；仅回归验证其未被视觉重做/破坏，不要求新增样式），返回列表恢复；`openGroup` 行为不变。
    - 保留 subviews 回归：切到「条码资料」`tab === 'catalog'` 并返回（原样式/结构/字段/文案不变）；打开「按标签找货」弹层并关闭（原内容/按钮宽度/不重叠不变）；若可用真实数据/安全合成条件触发标签查找结果/账面核对/未知项，核对其仍按现状展示，否则以既有测试覆盖并如实披露未实拍；明细重明细/账面核对/批号等级件重展开按现状回归。
    - 状态：加载（`van-loading`/“正在加载库存”）、初始错误卡（`error` + 重试）、内联错误（`error && listHasRows`）、空态（真实无结果/筛选组合致 0 条：`van-empty` + 可清条件时“清除筛选”）、`snapshotBlocked`（标题/文本/动作“清除筛选/缩小范围/刷新重试”按条件）、列表尾/加载更多（按实际 `hasMore` 记录，不伪造多页）——可按安全触发或受控注入（标 `INJECTED`）；不声称真实后端故障；只读说明可见。
    - 量测：每视口/每状态原始截图（首屏/底部/关键态，整窗与原始模拟器输出如适用）+ 状态 JSON（data/systemInfo/scrollTop/scrollHeight/scrollWidth/clientWidth/tab/view/labelActive/filtersOpen/appliedFilterText/activeFilterCount/keyword/keywordDraftDirty/appliedKeyword/snapshotReady/snapshotBlocked/overview 文本/groups 文本等）+ 点击日志（真实点击/受控 handler 注明）+ rect 量测（维度 tab、搜索框/清除、筛选入口、弹层控件、已应用条件/清除、概览行、结果头、按标签找货入口、商品卡及其主值、明细入口、空态/错误/重试/加载更多等；**可点控件内部实际元素 ≥44px**，Vant 内部 rect 不以 host 外框代替——PA-01 教训；相邻不重叠、父/视口内、文字完整）；无横向溢出（scrollWidth ≤ clientWidth/视口）、无重叠/遮挡/丢字段/错值；320 与 390 首屏/末内容余量实测。
    - 只读/日志：网络请求仅 GET（无 POST/PUT/PATCH/DELETE 写请求、无业务写入、无新接口）；console error-like 0（框架 warn/info 如实记录）；无编译错误；登录过期按既有开发兼容流程处理并透明记录（凭据不落盘/不回显）；不退出/解绑/改密；记录 4336 health 200、PID/startTime 前后一致、blockedWrites=0、未重启/停服/reset/清库/写业务数据。
  - 证据只落 `.local/evidence/p13-wx/visual-stock-*`（不进 Git）；索引/报告引用路径、SHA、渲染状态；不把静态 HTML/Chromium 截图当本批证据。

### 19.5 交付、验收副本、独立复验、关闭与等待采用决定

- **prototype 分支交付**：本批所有提交仅在 `codex/p13-wx-visual-stock`（worktree `.local/p13-wx-visual-stock-work`），基线 `c6088cc8`；t1 合同登记为 docs-only 提交（仅六份 docs）；实现提交仅 `apps/miniapp/pages/stock` 必要文件 + 必要新只读 helper/tests（逐文件清单、父子提交、+/- 统计）；修复与收口 docs-only 提交回填。报告实现代码 SHA 与最终 HEAD；不改 P13 主分支 `codex/P13-WX`（合同登记时 `c6088cc8`）/master（`35fb6f29`）、不改主 worktree `.local/p13-wx-work`、不改已采用 outbound 文档/代码、不改其他 worktree；不合并/不推送。
- **验收副本最小同步与恢复**：`.local/p13-wx-acceptance/project` **仅为实际运行快照做最小同步**：只同步本批 stock 运行时必要文件（`pages/stock/index.js`/`index.wxml`/`index.wxss` 按实际改动、新增 helper `utils/stock-<suffix>.js`；`index.json` 如无改动不同步；不整目录覆盖、不动其他页面/已采用 outbound 运行时文件/配置）；列明同步清单、前后哈希/内容核对。同步前做 **pre-state 备份**（受影响 stock 文件清单 + SHA-256 + 备份副本，落 `.local/evidence/p13-wx/visual-stock-integration/` 或等价目录），并写明确切的**恢复方法**（从备份或基线 `c6088cc8` 对应 stock 文件恢复被同步文件、删除新增 helper、`simulator_refresh` 刷新并校验 SHA；保留本地配置；运行后恢复默认状态/清理注入/guard；不 reset/不清库/不停服）。**保留** AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project.config.json`/`project.private.config.json`/`config.js`/`miniprogram_npm` 与本地配置（哈希前后对照），以及已采用 outbound 运行时文件（不重新同步/不修改）；**4336 保护**：不重启/不停服/不 reset/不清库/不写业务数据/不共享或生产迁移（health 200/PID/startTime 前后记录）；不改用户配置（主 P13 worktree `M apps/miniapp/project.config.json` SHA-256 `f4285f64…0ea35e` 保持）。
- **独立功能验证（verifier，非实现者/非证据作者）**：独立核对源码/diff/范围（仅 stock 必要文件+新 helper/tests；保留子视图/其他页面/共享 utils/API/后端/契约/迁移/依赖/主题/Vant/outbound 零改动）、测试基线与变异敏感性、定向/miniapp 显式全量/preflight/build 原始数字、验收副本同步与配置/4336/outbound 保护、实际 DevTools 390×844/320×568 证据与 rect/命中、只读 GET 与无业务写入、两层库存分列不相加/原文保真/不重算/快照完整性、PA-02/PA-01/NAV-01、保留子视图回归；给出 **PASS/needs_revision**（或 FAIL）+ findings（must-fix 必须关闭；残余 low/info 记录）；报告落 `.local/evidence/p13-wx/visual-stock-verify*/`（非实现者签署；实施者不给自己签 PASS）；不代签整体视觉/真机/HTTPS/用户验收。
- **独立设计复验（designer，非实现者/非证据作者）**：对照库存页真实业务关系、design-lead 库存设计规格与可迁移原则 P1–P7 的适配说明，独立复验两视口实运行截图/量测（可自行复跑 DevTools）：是否真正按库存自身关系设计（未照搬车头/同车 chip/收货方子组/按车次/任务优先级/作业状态/包吨双列）、信息层级与密度、390/320 可读性与首屏、两层库存的可辨性与保真（不合并/不合计）、搜索/草稿提示/筛选/条件摘要/清除/空错加载/快照不可用/只读说明/列表尾、触控/长文本/横溢/遮挡、公共壳（原生 navigationBar、四主 Tab 与 NAV-01 图标、安全区）；明确列出哪些子视图本轮**未重做**（条码资料 catalog、库存明细 detail 含查件重/账面核对/批号等级件重展开、按标签找货弹层及其结果/账面核对/未知项）并确认其未回归、与主视图视觉是否协调（如不协调记录为已知边界/后续建议，不在本批扩做）；对“库存页样板潜力/可迁移经验”给结论（仅评估，不推广其他页面）；逐项 aligned/acceptable deviation/principle gap；结论 **pass/needs_revision**；设计复验通过 ≠ 用户采用为库存页样板/整体视觉验收/正式上线。报告落 `.local/evidence/p13-wx/visual-stock-design-review/`。
- **关闭与采用决策**：本批内部验证与设计复验通过只代表本 prototype 分支/验收副本实跑范围通过，**独立通过不等于用户已采用本库存原型**。收口：关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md` + 收口报告（`.local/evidence/p13-wx/visual-stock-close/` 或等价）+ 六份正式 docs 回填（SPEC 本节 §19.7 留待收口、`P13_WX_ACCEPTANCE` §24、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.30；历史只增不改）。收口后**等待用户决定是否采用本库存页正式原型（作为库存页视觉样板/后续是否并入 P13 功能分支）**；在用户明确决定前：不并入 P13 主分支 `codex/P13-WX`、不合并 master、不推送、不上传/发布/预览重建；不把 C+A 或库存原型推广到其他页面。

### 19.6 不做项/边界

- 不扩至库存明细/条码资料/按标签找货/结果/账面核对/未知项/明细重明细的视觉重做；不扩至其他页面（outbound 已采用样板、单据、我的、登录等）、全局 `app.*`、主题 tokens、`app.wxss`/`app.json`/`assets`/`miniprogram_npm`/Vant。
- 不新增或修改 API/后端/契约/数据库/迁移/权限/依赖/写链；不新增筛选字段/不改变搜索匹配字段/不新增自动查询/不重算业务值/不伪造合计数量。
- 不合并 master 或 P13 主分支、不推送、不上传体验版、不发布、不重建预览、不共享生产迁移、不跑完整 `npm test`/完整或定向 E2E/最终 L3；不改用户配置/不暂存用户 `project.config.json`/不写业务库/不 reset/不清库/不停 4336；不代签真实微信/真机/HTTPS/整体视觉/用户实际验收。
- 不把 C+A 发货页样板的结构、任务优先级、状态轴、包吨双列、车头/同车/收货方子组推广到库存；不关闭或修改上批 R-02 等未关闭项（与本批无关，保持原状态）。
- 不预先推广库存原型的结论到单据/我的/其他模块；任何跨页推广需用户另行决定并各自规格/原型/实跑/复验。

### 19.7 留待收口记录（合同登记占位，OPEN）

> 以下留待收口任务按实际提交与独立报告回填；§19.1–§19.6 合同口径不变。**合同登记时本批全部 OPEN/进行中；仅 prototype 分支 docs-only；不预先宣称任何通过；库存原型采用地位待用户决定。**

- prototype 分支实现代码 SHA / 最终 HEAD（逐文件清单、父提交、+/- 统计、tree）与合同/收口 docs-only commit：待回填。
- 改动文件清单（`pages/stock` WXML/WXSS/JS + 新只读 helper + 新/更新 tests）与范围隔离证据（无其他页面/共享 utils/`app.*`/API/后端/契约/迁移/依赖/主题/outbound 改动；P13 主分支/master/主 worktree 与用户 `project.config.json` 未变；保留子视图 `catalog`/`detail`/标签弹层/标签结果未改）：待回填。
- 库存页设计规格文件/结论（P1–P7 逐条适配/不采用理由；两层库存展示规则可拆/不可拆）与 design-lead 报告指针：待回填。
- 测试/基线 red→green/变异/preflight/build/diff-check 原始数字、exit、耗时、日志路径与 SHA：待回填。
- 验收副本 pre-state 备份、最小同步清单/哈希、恢复方法/执行结果、最终验收副本状态；AppID/base/设备/`project*.json`/`config.js`/`miniprogram_npm`/outbound 运行时保护与 4336 保护记录：待回填。
- 实际 DevTools 390×844 / 320×568 证据索引（默认首屏/底部、搜索草稿提示/已应用/清除、筛选面板/应用/条件摘要/清除、两层概览/商品卡/两层保真不合计、明细入口、保留子视图回归（条码资料/明细/标签弹层/结果）、空/加载/错误/快照不可用/内联错误/只读说明/列表尾、rect/命中 ≥44/无横溢/无遮挡/长文本/320 余量；`INJECTED`/`SYNTHETIC` 标注；只读 GET/无业务写入）：待回填。
- 独立功能验证（verifier）结论/findings 关闭、独立设计复验（designer）库存自身关系/层级密度/P1–P7 适配/未重做子视图/样板潜力/acceptable deviations/principle gap：待回填。
- 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md`、收口报告与六份 docs 回填；“等待用户采用决定，不并入 P13 主分支/不合并/不推送/不发布”边界：待回填。

#### 19.7.1 收口记录（2026-12-22，本批内部验证 + 独立设计复验通过，等待用户采用决定，待外部复核）

> 以下由收口任务 t7 按实际提交与独立报告回填；§19.1–§19.6 合同原文与 §19.7 登记占位保留不改。**本批库存页「实际库存」默认列表主视图正式原型（方向「双层库存账 · 分列核对」）完成；WX22-A…F PASS/CLOSED（仅本批正式原型范围，等待用户采用决定，待外部复核）。这是库存页「实际库存」默认列表主视图（`inventory/list/非 labelActive`）正式原型的验证关闭，不等于用户已决定采用为库存页视觉样板或全小程序视觉样板，不等于全小程序整体视觉验收/正式页面发布/正式上线；不预先推广库存其他子视图或单据/我的等模块；条码资料/库存明细/按标签找货弹层/结果/账面核对等子视图未重做视觉（旧 chrome、已回归未破坏），不写成已重做/已通过新设计验收；上批 R-02 等未关闭项保持原状态。**

- **独立结论**：t9 独立功能验证（verifier，非实现者/非证据作者）round 2 **Verdict=PASS，无 must-fix（blocker/high/medium/low 必修 0），残余仅 low/info**；报告 `.local/evidence/p13-wx/stock-verify-report.md`（round 1 报告存档 `stock-verify/round1-report.md`），自采证据 `.local/evidence/p13-wx/stock-verify/r2/`（`raw52/state52/logs/tools`）。t6 独立设计复验（designer，非实现者/非证据作者）**Verdict=pass，must-fix 0，principle gap 0，P1–P7 逐条符合**；对象 `3e2d204edbdc04e9d2d86dfe449ee2434478a6de`；报告 `.local/evidence/p13-wx/stock-design-review/review-report.md`、证据 `stock-design-review/`。**t6 设计 pass 基于 `3e2d204e`；其后 `e0a43aff` 仅 CSS 两处 token-only 间距/盒模型微调（`pages/stock/index.wxss` +4/-1；不改 JS/helper/数据/字号/触控）+ 对应静态断言加强，正是 designer 建议的可选 polish；t6 报告未重发，最终视觉设计结论沿用 t6，几何/功能以 t9 round 2 对 `e0a43aff` 的实测为准。** 两者不互相替代；不签设计定稿/全小程序视觉/真机/HTTPS/用户采用。t5 round 1 曾判 `needs_revision`（V-01 must-fix：390 第 4 卡露头 4px < 规格 B.7 硬目标 ≥8px；V-02 low：390 零结果+草稿脏 `.empty-reset` bottom=671 零余量），经 t8 修复、t10 增量同步复测、t9 round 2 独立实测**全部关闭**（V-01：390 第 4 卡 top=661、露头 10px ≥8，前 3 整卡完整；V-02：390 草稿脏 `.empty-reset` 144×44 y621–665 bottom=665 ≤667 目标/≤671 硬上限、余 6px；320 两态 386.59/410.59 ≤430/436/446；t9 独立确认）。
- **分支/提交链（实际 git）**：prototype 分支 `codex/p13-wx-visual-stock` / worktree `.local/p13-wx-visual-stock-work`，基线 P13 `codex/P13-WX` HEAD `c6088cc84db06f76ad2e9653a640f1569fd7ce72`（含 C+A outbound 采用）。提交链：`c6088cc8` → **`92ffc1eb02225320db61314a942e9a420163eb1f`**（t1 合同 docs-only，`docs(p13-wx): open inventory visual prototype batch`，6 文件 +145/-0，tree `ccd0cad1b43fe02c4389fe4893a9ee3d3b7a023f`）→ **`3e2d204edbdc04e9d2d86dfe449ee2434478a6de`**（t3 实现，`feat(p13-wx): inventory visual formal prototype`，父 `92ffc1eb`，tree `27efef66b4bc15f004d82107f5c28c9fe3d92b5d`，7 文件 +2968/-30）→ **`e0a43aff468153872aadbef76997935dfc986190`**（t8 修复，`fix(p13-wx): recover inventory above-fold rhythm`，父 `3e2d204e`，tree `58edc45d2816cfed8d3e5a939088f6ba64a4d314`，2 文件 +12/-3：`pages/stock/index.wxss` 两处 token-only 间距/盒模型 + `tests/stock-visual.test.cjs` 静态断言加强；**最终原型代码 SHA / 代码 HEAD**）→ 本收口 docs-only 提交（父 `e0a43aff…`；**prototype 最终 HEAD**，完整 40 位见 `.local/evidence/p13-wx/stock-close/close-report.md` 与 `git rev-parse HEAD`；仅六份 docs）。**未并入 P13 主分支 `codex/P13-WX`（仍 `c6088cc8…`）或 master `35fb6f29dc13ecca113bab904b05b4d4a7a2b070`；未推送、未合并、未上传、未发布、未重建预览、未共享或生产迁移；本地分支无 upstream；`e0a43aff` 非 P13/master 祖先（exit 1）。** 主 P13 worktree `.local/p13-wx-work` 仍 `c6088cc8…` + 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `F4285F646D8CCC50B76B09AE01CA7F0EB1531D01619072FA85C7F3E3010EA35E` 未变、未暂存/提交/还原）；root `master@35fb6f29` clean；收口后 prototype worktree clean。
- **修改文件清单与范围（`git diff --name-status c6088cc8..e0a43aff` 仅 7 个 `apps/miniapp` 文件 + 6 份 t1 docs；合计 13 文件 +3122/-30）**：`pages/stock/index.js` +8/-1（新增 `require('../../utils/stock-display')`；`data.overviewView:null`；`neutralListData()` 增 `overviewView:null`；`buildListPatch` 调用 `stockDisplay.buildListDisplay(...)` 返回带 `aggregateView/bucketsView` 的 `groups` 与 `overviewView`，`this._groups` 保留原始组；handlers/请求/筛选/草稿/快照语义未改）；`pages/stock/index.wxml` +97/-29（根 class 条件 `stock-list-v2` 仅 1 处 = `tab==='inventory' && view==='list' && !labelActive`；概览 `block wx:if="{{!labelActive}}"` 新两层结构 `.ov-row`×2/`.ov-tag-agg/.ov-tag-bucket`/`.ov-values` 双列/`.ov-fallback`/`.ov-foot/.ov-note/.ov-asof` + `block wx:else` 逐字保留旧 `.overview-line`×2；新两层 `.inv-*` 卡；catalog/detail/标签弹层/标签结果/状态块/只读说明保留原结构/类/绑定/文案）；`pages/stock/index.wxss` +490/-0（新样式全 `.stock-list-v2` 限定，stock WXSS 第 1070–1551 行；仅既有 tokens；唯一既有 `@media (max-width:340px)` 块内追加 `.stock-list-v2 .van-empty__image { display: none; }`）；新增 `utils/stock-display.js` +118（只读纯函数 `splitUnit`/`splitLayerText`/`buildOverviewView`/`buildListDisplay`，无 wx/网络/存储/`require(`/数值转换，解析失败原串 fallback，不 mutate）；新增 `tests/stock-display.test.cjs` +343（9 tests）、`tests/stock-visual.test.cjs` +1401（11 tests；t3 +1394、t8 +11/-2 加强）、`tests/fixtures/stock-visual-real-snapshot.json` +520（真实快照夹具）。**零改动**：outbound 五文件（`pages/outbound/index.{js,wxml,wxss,json}`、`utils/outbound-hybrid.js`）、其他页面、`app.json`/`app.wxss`/`app.js`/`assets`、`project*.json`/`config.js`/`miniprogram_npm`/Vant、共享 utils（`stock-view.js`/`stock-snapshot.js`/`present.js`/`owner-directory.js`/`catalog-panel.js` 等）、`apps/api`/`apps/web`/`apps/pda`/`packages/contracts`/迁移/`tests/e2e`/依赖、`pages/stock/index.json`；既有 31 个 `.test.cjs` 零修改。**未重做且不回归**：`tab === 'catalog'` 条码资料、`view === 'detail'` 库存明细（查件重明细/账面核对/按包吨/按件重层级/批号等级件重展开）、按标签找货弹层/标签查找结果/账面核对/未知项结果（`labelActive`/`detail`/`catalog` 根不带 `stock-list-v2`、旧基础 CSS 原样生效、概览 `wx:else` 旧结构逐字保留；旧命中卡/明细/条码在 t9 r2 真实回归通过）。**这些子视图未重做视觉，不写成已重做/已通过新设计验收。**
- **库存自身设计落地（STOCK_VISUAL_SPEC/RELATIONSHIPS/DECISIONS；design-lead t2）**：方向「双层库存账 · 分列核对」；**P1 改造迁移**（唯一容器 `货主×商品` `.stock-card`，不按货主加外层、无车头/车组）；**P2 不适用**（顶部两等分维度 tab「实际库存/条码资料」无计数/徽标/阶段轨，计数仅取自既有服务端/投影 `overviewAggregateProductCountText`/`overviewBucketProductCountText`/`groupCountText`）；**P3 改造迁移**（列表头 `9 项商品 · 2 个仓库` +「按标签找货」44px；`.applied-line` 仅 `appliedFilterText && !filtersOpen` 渲染 44px + 46×44「清除」；草稿提示独立 warning 条 24px；面板开时带隐藏、foot 摘要+重置；不加 chips/scroll-view）；**P4 迁移并强化**（概览 `.ov-num` 22px/700、卡内 `.inv-num` 18px/700、tabular-nums、数量列｜1px 竖线｜吨列右对齐；`stock-display.js` 纯字符串切片保留尾零/4 位小数，无 Number/toFixed；`.ov-asof` 11px 元数据）；**P5 改造迁移为「两层多编码不合并」**（按包/吨浅钢蓝实底徽标 vs 按件重白底描边徽标，文字+形态+固定位置；概览两行细线分隔、卡内两层独立行；无合计/换算/占比；缺失层 `null` 不渲染不补 0；原文「两类库存分别统计，不相加」常显）；**P6 改造迁移**（商品名 16/700、货主 12/500 右上、规格 12px 独立完整行可换行、两层行、卡脚「仓库范围：…」+「明细 ›」独立槽位；整卡 `openGroup` 为唯一命中盒、`inv-more` 非独立控件、不硬造单号/行数）；**P7 迁移**（整份 stock WXSS 裸 hex/rgb/hsl/font-family/渐变 0；v2 块字号/颜色/圆角/阴影 100% var()/0，仅几何尺寸字面 px；无新字体/库/图片/阴影/渐变）；默认列表无车头/车牌/同车/按车/车次/收货方/任务优先级/状态/作业状态/计划量/趟次/阶段统计等照搬词（0 命中）。**真实数据（4336 只读、9 组/2 仓库；快照 `sha256:93c8df5455ef045043c99543b3a284ae0f74d0562e15ad6ac2240b6c8604c7af`）**：概览按包/吨聚合层 `258 包 / 82.5600 吨 / 9 个商品` 与按件重实桶层 `71 件 / 23.0414 吨 / 2 个商品` 分列不相加；仅 #1（`15 包·4.8000 吨` + `57 件·18.5118 吨`）与 #5（`68 包·21.7600 吨` + `14 件·4.5296 吨`）双层，其余 7 组 `bucketsView=null` 不显示件重行/不补 0；无 329/105.6014/合计。**PA-02/筛选/只读**：`keyword` 草稿与 `appliedKeyword` 分离，`keywordDraftDirty` 提示原文「关键词尚未应用，按搜索键查询」（390 362×24、320 292×24）且草稿 0 新请求/不改已应用摘要计数投影；`searchNow`→H815B 2 组（16 包·5.1200 吨；68 包·21.7600 吨 + 14 件·4.5296 吨；概览 84 包/26.8800 吨/2 商品 + 14 件/4.5296 吨/1 商品）、`clearSearch` 恢复默认 9 组；`ownerChange` 加成 8 组（248 包/79.3600 吨/8 商品 + 71 件/23.0414 吨/2 商品）、`warehousePicked` 龙山库 9 组 1 仓（215 包/68.8000 吨/9 商品 + 25 件/8.1235 吨/1 商品）、草稿边界 `ownerChange` 请求仅 `?owner=OWN-JC` 不含 H815B、`applyFilters` 才带 `keyword=H815B`→2 组、「生效带清除」与空态「清除筛选」真实 tap 恢复默认；货主只显示名称不泄编码；`appliedFilterText`/`activeFilterCount`/`filterButtonText` 语义不变；只读无写入口/写请求/新增自动查询；既有空/加载/错/快照不可用/内联错误/只读说明/列表尾/重试语义不变。
- **测试/预检/构建/变异原始数字**：**最终代码 `e0a43aff`**——t9 独立复跑：miniapp 显式 **33 文件 388/388 pass**（0 fail/0 skipped，exit 0）、新专项 **9/9 + 11/11**、既有 stock/PA 相关 **94/94**、`npm run check:preflight` exit 0 **54,529ms**、`npm run build` exit 0 **90,543ms**（Webpack 约 39.7s）、`git diff --check` exit 0；独立变异 **22/22 被拦**（控制 90/90，含 M21/M22 新 CSS 回退；finalClean=true）；保护 **55/55 PASS**。t8 自检：新专项 20/20、定向 114/114、33 文件 388/388、preflight exit 0 51,913ms、build exit 0 101,764ms、diff-check exit 0。t3 `3e2d204e`：基线 `c6088cc8`+t1 新专项 **1 pass/19 fail（red）**、既有定向 94/94 → 实现后新专项 **20/20**、定向 **114/114**、33 文件 **388/388**、preflight exit 0 86,615ms、build exit 0 140,841ms、diff-check 0；变异 M1–M7 **7/7 被拦**并恢复 clean。既有 31 个测试零修改、无删除/放宽/retries/fixme/固定 sleep；新增 2 测试文件 + 夹具，t8 仅加强 `stock-visual.test.cjs` 2 处断言。**未跑**完整 `npm run test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建；不写成通过，不把 L2/原型验证当 L3/可合并。
- **真实 DevTools 证据（390×844 iPhone 12/13 (Pro) windowHeight 671 / 自定义 `P13-WX 320x568` windowHeight 446；验收副本 `.local/p13-wx-acceptance/project` + 4336 + AppID `wx539425b4fa0aacac`；WeChatLib/SDK 3.18.2；非静态 HTML）**：t4（`3e2d204e`）审计 **954/954**、27 状态×2 + CUA 整窗 16×2、保护 29/29、guard 各阶段 41 次全 GET 200、console error 0；t10 r2（`e0a43aff`，仅增量同步 `pages/stock/index.wxss`）审计 **578/578 PASS**、保护 26/26、27 状态×2（54 r2 state/54 raw PNG + 16 CUA 整窗 673×919）、capture 真实 tap 32 次 + 整窗 10 次全 ok（navigated 0）、guard r2 390 18 + 320 28 + 390 replay 11 全 GET 200（仅 `stock/snapshot` 与 `catalog-owners`）、`blockedWrites=0 nonGet=0 badStatus=0`、console error 0；t9 round 2 独立干净轮：390/320 各 26 状态 = **52 PNG/52 state**、各 15 次真实 tap（15/15 ok、navigated 0、pageId 不变）、guard 390 **15/15** + 320 **16/16** 全 GET 200、`analyze-all` **550 断言 550 pass/0 fail**、全部状态 `scrollWidth==windowWidth`、0 越界/0 关键重叠、内部控件 ≥44；t6 designer 独立 52 截图（390 28 态 + 320 24 态）、54 组 state/measure、27 真实 tap 全成功、无 INJECTED。**关键数字（r2 实测，t9 独立一致）**：390 tabs 0–45（181×44）、search-row 45–97（**52**）、overview **105–219（h114）**、list-head **225–269（44）**、label-trigger **91×44**、cards **269–383 / 391–531 / 539–653 / 661–775…** → 前 3 整卡完整、**第 4 卡 top=661 露头 10px ≥8**；默认滚到底 scrollTop 850=maxScroll（1521−671）、last card bottom 561、`.list-end` 569–599「已显示全部 9 项商品」、`.stock-readonly-note` 599–621、底距 **50px**；320：search-row 52、overview 105–219（foot 单行）、list-head 44、label-trigger 91×44、card0 **269–383 完整**、card1 `.inv-name` **400–422 完整**、滚到底 scrollTop 1059=maxScroll（1505−446）、last card bottom 352、readonly 390–430（两行）、底距 **16px**、`scrollWidth=320`；**空态（真实服务端零结果 `ZZZNOMATCH-20261221`，非注入）**：390 无草稿 `.empty-reset` 144×44 y597–641（余 30）、草稿脏 y621–665（**bottom 665 ≤667 目标/≤671 硬上限、余 6，scrollTop 0、scrollHeight 715**）；320 无草稿 y342.59–386.59（余 59.41）、草稿脏 y366.59–410.59（余 35.41），scrollHeight 446、无需滚动、装饰插图隐藏；两视口真实 tap 清除恢复默认 9 组。触控：tabs 181/146×44、filter-trigger 44×44/49.63×44、生效带 44+清除 46×44、empty-reset 144×44、detail-back 65.17×44、弹层 177×44/142×44、catalog-search 54×44、整卡命中 362/292×114/140。**保留子视图真实回归**：旧明细（腈纶短纤（半消光）ACR-H815D-22：15 包/4.8000 吨 + 57 件/18.5118 吨、查件重/核对账面/分仓卡保留、返回回 v2 9 组）；条码资料（旧「包装条码查询」intro、owners 2/2、返回 v2 9 组）；标签弹层（`.label-sheet` 打开/关闭、两按钮 177×44/142×44）；只读标签查询旧 chrome 正常；**旧命中卡由 t6/t9 用正确 320.0kg（`pieceWeightGrams=320000`）两视口各 1 条真实命中**（腈纶短纤（有光）· 加成新材料有限公司 · ACR-H815B-28 · H815B 2.8D×64mm · 二号库 5 件；匹配 5 件/1.6000 吨；不匹配 66 件/21.4414 吨；资料不足 258 包待核对；核对账面 balanced、差异为空、原文「两类库存分别核对，不相加；资料不足不等于零。」可见）→ **OBS-04 关闭**（t4/t10 的 3200.0kg 误换算 0 命中为取证历史，非产品缺陷，不改变结论）。透明：Vant 内部 input 自动化不更新 data→真实 handler + 真实 tap（未 setData 伪造、无 INJECTED）；加载中/失败/500/重试/快照阻断/内联错误/无清除按钮空态仅运行态单测覆盖（未真实 DevTools 注入，不声称实拍）；仅模拟器非真机。
- **验收副本最小同步/恢复/保护/4336/结束态**：验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`）仅最小同步 stock 运行时 4 文件（t4：`pages/stock/index.{js,wxml,wxss}` + 新增 `utils/stock-display.js`）+ t10 增量同步 `pages/stock/index.wxss`（34962B `E59E3B70…D2DAB9DD`）；**当前验收副本 stock 运行时与 prototype `e0a43aff` 逐字节一致**：`index.js` 53790B `3C6B443EA76C37C8315413F9F2F55B8DC43CC311043F72F14C194AC5C7FC6C20`、`index.wxml` 30414B `0CD45F4DDCC996A338463DBDD3B5AA7BFF3159651161F3AECC9371001458E203`、`index.wxss` 34962B `E59E3B7005A13155628F56673E967C05C9C31BCD5E7F6F2DF808B279D2DAB9DD`、`utils/stock-display.js` 4797B `303BDC0596EAA1CDF9446C677FB23A6107D1AC83E234E8A026B52D9CDCA5776D`；`index.json` 未同步保持 pre 106B `E196237189F91A6F4EC97DBE8EF93559D7AB044E1DD9F56999D9216C3077DC60`。pre-state 原 stock 快照 `.local/evidence/p13-wx/stock-integration/pre-state/`（js 53234B `3011C875…ABFC1A7`、wxml 26602B `303853A0…3E954`、wxss 21396B `3DA25388…AB337`、index.json 106B `E1962371…DC60`；helper pre 不存在；含 `pre-state-r2/`）；**恢复生产版 stock 方法（本轮未执行，保留新库存页供用户查看）**：pre-state 三文件 `pages/stock/index.{js,wxml,wxss}` 复制回验收副本 + 删除 `utils/stock-display.js` + `simulator_refresh` + 校验 SHA 回 pre 值（`stock-integration/report.md` §5.2、`r2-report.md` §4）。**保护（pre=post；t4 29/29、t10 r2 26/26、t9 独立 55/55）**：`project.config.json` `2F3B5A4D…B32B65754`、`project.private.config.json` `1827AFB4…09E2D51`、`config.js` `1ED1F0B9…0E90DDE`、`app.json 98C7CB7B…D25D37A`、`app.js 89C74658…3D3EBC79`、`app.wxss A3403D42…9C34A6`、8 图标、`miniprogram_npm` 466 文件 aggregate `6a8de2d9…10c547` 全程未变；outbound 已采用五文件（`index.js 67DC2A4A…F06B6CA` 18489B、`index.wxml 65EE4C8E…92D496B` 12010B、`index.wxss 383C5D23…25B1789E0` 17327B、`index.json A8AA924C…4FEE522` 106B、`utils/outbound-hybrid.js 5F372E16…55AE6EEEAA` 7515B）保持采用版未动；**4336** listener node PID **34328**、启动 `2026-12-20T17:41:51.2303752+08:00`、health 200 `{status:"ok",mode:"local-development",database:"mysql8"}` 全程未变（收口 t7 只读复核同），未重启/停服/reset/清库/写业务/未动 MySQL/不共享生产迁移；登录经既有开发兼容真实 handler（合成验收账号仅内存、不落盘/不回显/日志脱敏），此后保持已登录未退出/解绑/改密；本地 storage keys 既有、未观察「最近查看」变更；无 guard/注入残留。**结束态**：390×844 / iPhone 12/13 (Pro) / window 390×671 / `pages/stock/index`（库存页）/ 顶部（scrollTop 0）/ 已登录 / 默认「实际库存」9 组·2 个仓库（`258 包`/`82.5600 吨`/`9 个商品` + `71 件`/`23.0414 吨`/`2 个商品`）/ 无搜索/筛选/草稿/弹层/详情 / `guardInstalled=false`（收口 t7 只读复核 `final-live-check-r2.json` 一致；验收副本保留新库存页 + 已采用 outbound 页面供用户查看）。
- **独立结论/残余/未重做子视图**：t9 PASS 无 must-fix，残余仅 low/info（320 搜索占位既有截断；`.ov-asof` 11px 规格例外；默认列表与 `labelActive`/明细/条码外观不一致为有意边界；Vant 搜索输入约 40px 既有；`.inv-more` 33×18 为整卡命中提示；加载/错误/500/重试/阻断/内联错误/无清除按钮空态仅单测覆盖未实拍；仅模拟器非真机；OBS-04 已关闭）。t6 pass：must-fix 0 / principle gap 0 / P1–P7 逐条符合；**足以作为「库存页 · 实际库存默认列表主视图」视觉样板候选（等待用户决定，不是采用）**；AD-03 更新时间 11px、AD-04「明细 ›」非独立命中盒（整卡 362/292×114/140 唯一命中盒）、AD-05 Vant 搜索输入 40px 既有；原 AD-01/AD-02（390 第 4 卡露头 4px、390 草稿脏空态 bottom 671 零余量）的几何偏差经 `e0a43aff` 后关闭（10px；665 余 6px；320 余 59.41/35.41）；残余 R-01…R-08 low/info（320 占位、极长文本未实拍、加载/错误/阻断未实拍、fallback 降级未实拍、明细批号展开/条码结果/标签无效旧分支边界未逐项点开、仅模拟器、旧 chrome 不一致、只读说明位于列表尾首屏不可见）。**未重做子视图**：库存明细 `detail`、条码资料 `catalog`、按标签找货弹层/标签结果/账面核对/未知项、回退/错误/阻断/加载态仍为旧视觉；本批不改、采用后另立批次统一。R-02（上批发货页跨页只读排序/稳定归组等）仍 OPEN、与本批无关。
- **关闭/证据/等待用户采用决定**：关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md`；收口报告 `.local/evidence/p13-wx/stock-close/close-report.md`；`s2-review/README.md` 末尾已追加最新状态；六份 docs 回填（本 §19.7.1、`P13_WX_ACCEPTANCE` §24/§24.1、`DECISION_LOG` P13WX-42、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.31）均仅在 prototype 分支 docs-only 提交。**等待用户决定：① 是否采用本库存页「实际库存」默认列表主视图正式原型为库存页「实际库存」主视图视觉样板（不是自动生效）；② 是否/何时将条码资料、库存明细、按标签找货弹层/结果/账面核对/未知项等未重做子视图纳入后续批次；③ 是否/怎样推广到单据/我的等其他模块；④ 是否接受保留的 AD-03/AD-04/AD-05 与残余 low/info。不并入 P13 主分支、不合并 master、不推送/上传/发布/预览重建/共享或生产迁移/完整 test/E2E/最终 L3；不代签整体视觉/正式上线/真实微信/真机/HTTPS/合法域名/D6/用户实际验收；不预先推广其他模块。**

#### 19.7.2 用户确认采用与并入 P13 功能分支（2026-12-22，仅库存页「实际库存」主视图视觉样板）

> 2026-12-22 用户通过选项确认：① 将库存页「实际库存」默认列表主视图正式原型（代码 `e0a43aff468153872aadbef76997935dfc986190`，prototype 最终 HEAD `dd55e899db7baa9c29c12cd0a0368afa151bd0c8`）作为**「实际库存」主视图视觉样板**；② **接受全部保留项**（AD-03 更新时间 11px、AD-04「明细›」33×18 仅为整卡命中提示、AD-05 Vant 搜索输入约 40px 既有；320 搜索占位既有截断；旧 label/detail/catalog chrome 不一致为范围外、后续统一；加载/错/阻断等仅单测覆盖；仅模拟器非真机）；③ 下一步优先：**先把库存页其余子视图统一**（条码资料 tab、库存明细、按标签找货弹层/结果/账面核对等）按同一库存视觉语言另立后续批次；其他模块（单据/我的）不直接推广。本节是 §19.7.1“等待用户采用决定”的确认与后续动作，不改 §19.1–§19.6 合同原文与 §19.7.1 关闭记录；WX22-A…F 保持 PASS/CLOSED（仅本批实际库存主视图正式原型范围）。

- **并入结果（仅 P13 功能分支，非 master）**：在 `.local/p13-wx-work`（`codex/P13-WX`）执行 `git merge --no-ff codex/p13-wx-visual-stock`，merge commit **`d2aea2ff52a8f5a9940d73bf865eb6002c2a4cda`**（parents `c6088cc84db06f76ad2e9653a640f1569fd7ce72` + `dd55e899db7baa9c29c12cd0a0368afa151bd0c8`；tree `263c06297a0d667c2de810f16e981ba372dbd3bd` 与 prototype 最终 HEAD 完全相同；后续 docs-only 采纳记录提交跟随）。最终原型代码 SHA 仍 **`e0a43aff…`**；无新增/修改代码或测试；用户本地 ` M apps/miniapp/project.config.json` 保留未动（SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`）。**未合并 master（仍 `35fb6f29`）、未 push、未发布/上传/预览重建。**
- **范围**：仅库存页「实际库存」默认列表主视图（`tab==='inventory'`、`view==='list'`、非 `labelActive`）视觉样板；**条码资料 tab、库存明细（含查件重/账面核对/按包吨/按件重/批号等级件重展开）、按标签找货弹层/标签结果/账面核对/未知项未视觉重做**，保持旧 chrome、已回归未破坏；不写成整个库存页/全小程序视觉验收或长期样板自动采用；其他模块（单据、我的等）不直接套用；后续先统一库存其余子视图，再按各自业务关系另立。
- **验证依据**：独立功能验证 verifier t9 round 2 **PASS，无 must-fix**（对象 e0a43aff；V-01/V-02 经 t8 e0a43aff、t10 复测、t9 round2 关闭；388/388、preflight 54,529ms、build 90,543ms exit0、变异 22/22 被拦、保护 55/55、r2 52state/550 断言全绿）；独立设计复验 designer t6 **pass，must-fix 0/principle gap 0**（对象 3e2d204e；e0a43aff 仅 CSS 间距/盒模型两处微调，解决 t5 依据 spec B.7 判 must-fix 的几何偏差；t6 设计结论沿用，几何/功能以 t9 r2 为准）；t4/t10 integrator 真实 DevTools 实证（t10 r2 审计 578/578、保护 26/26）。关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md` §11；采用记录 `.local/evidence/p13-wx/stock-close/adoption-record.md`。
- **用户接受的保留项**：AD-03/AD-04/AD-05 及残余 low/info 如 §19.7.1 / 设计复验报告所记（320 搜索占位既有截断、旧 chrome 不一致属范围外后续统一、加载/错/500/阻断等仅单测覆盖未真实注入、仅模拟器非真机）；不把未实拍状态写成实测。OBS-04 以正确 320.0kg（`pieceWeightGrams=320000`）两视口真实命中旧标签卡关闭（t4/t10 3200.0kg 误换算 0 命中仅为取证历史）。
- **验收副本/保护**：验收副本 `.local/p13-wx-acceptance/project` 仍保留 `e0a43aff` stock 运行时 4 文件（js `3C6B443E…`、wxml `0CD45F4D…`、wxss `E59E3B70…`、utils/stock-display.js `303BDC05…`，与并入后 P13 代码内容/blob 一致；工作树 EOL 差异按既有说明），outbound 已采用五文件/配置/AppID/设备/4336 未变；结束 390 库存页顶部默认 9 组/已登录。恢复生产版方法见 closure。
- **未关闭/边界**：R-02（发货页跨页只读排序/分组）仍 OPEN，与本批无关、本批不改；库存相关后端/数据无变更；真机/真实微信/HTTPS/D6、完整 E2E、最终 L3 未做；不授权 master 合并、push、上传体验版、发布、预览重建、共享/生产迁移；后续统一子视图批次须另立合同/团队并按各自业务关系设计。

## 20. P13-WX 库存页其余子视图统一正式原型批合同（2026-12-22，用户选择先统一库存子视图）

> 依据：用户 2026-12-22 在库存原型采用确认中选择 **「先把库存页其余子视图统一（推荐）」**；采用/选择记录 `.local/evidence/p13-wx/stock-close/adoption-record.md`；上批关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md`；上批合同 `P13_WX_SPEC` §19、`P13_WX_ACCEPTANCE` §24 WX-22、`DECISION_LOG` P13WX-41→43、`TEAM_TEST_GOVERNANCE` §31.30→§31.32。台账：`P13_WX_ACCEPTANCE` §25 / WX-23；`DECISION_LOG` P13WX-44；`TEAM_TEST_GOVERNANCE` §31.33。**本合同登记在独立 prototype 分支 `codex/p13-wx-stock-subviews` 的 worktree `.local/p13-wx-stock-subviews-work`（从 P13 `codex/P13-WX` HEAD `e22636c693fceb2f0dca254bfbe54231bec70405` 新建；基线 `e22636c6`），仅 docs-only 提交，不改变 P13 主分支/主 worktree。合同登记时本批全部 OPEN/进行中；库存视觉语言以已采用的「双层库存账 · 分列核对」为基线，其余子视图如何统一由 design-lead 只读调研后规格化，本合同只规定方向、边界、不变量与验收口径。本批独立于已采用的 C+A 发货页样板与库存「实际库存」主视图采用结论，不自动推广到其他模块。**

### 20.1 背景与用户选择（2026-12-22）

- **上批已采用事实（只读）**：库存页「实际库存」默认列表主视图正式原型（方向「双层库存账 · 分列核对」；代码 `e0a43aff468153872aadbef76997935dfc986190`，prototype 最终 HEAD `dd55e899db7baa9c29c12cd0a0368afa151bd0c8`）经用户 2026-12-22 确认作为**「实际库存」主视图视觉样板**并接受全部保留项（AD-03/AD-04/AD-05 与残余 low/info）；以 merge commit `d2aea2ff52a8f5a9940d73bf865eb6002c2a4cda` 并入 P13 功能分支 `codex/P13-WX`（代码仍 `e0a43aff`），随后采纳记录 docs-only 提交为 P13 HEAD `e22636c693fceb2f0dca254bfbe54231bec70405`（下文 `e22636c6`）。C+A 发货页样板（代码 `52b40467`，merge `d0d1a501`）仅适用于发货页，不照搬到库存。
- **上批未重做部分**：WX-22 关闭记录明确：`tab === 'catalog'` 条码资料、`view === 'detail'` 库存明细（查件重明细/账面核对/按包吨/按件重层级/批号等级件重展开）、按标签找货弹层/标签查找结果/账面核对/未知项结果仍为旧 chrome（旧样式/旧结构），仅回归确认未破坏；上批采用结论仅覆盖「实际库存」默认列表主视图，不等于整个库存页/全小程序视觉验收。
- **用户选择（2026-12-22，选项）**：下一步优先**先把库存页其余子视图统一**——将条码资料 tab、库存明细、按标签找货弹层/结果/账面核对/未知项，按同一库存视觉语言（已采用的「双层库存账 · 分列核对」）另立后续正式原型，让整个库存页风格一致，再扩其他模块。这是独立新批次（`codex/p13-wx-stock-subviews`，从 P13 HEAD `e22636c6` 新建），不自动推广其他模块，不改变已采用的实际库存主视图结论。
- **可迁移的只是库存自身语言**：延续已采用库存主视图的视觉语言（业务容器先行、两层库存多编码分列、原文保真数字、token-only 克制语言等），按**各子视图自身业务关系**适配；库存不照搬车头、同车 chip、“同车 N 单 · 已显示 M 单”、收货方子组/“同收货方”、列表头“· 按车次”、`working→pending→confirmed→other` 任务优先级及其视觉词、业务/作业状态两轴胶囊、计划量“包｜吨”双列等车次/发货关系专属组合；不硬造阶段轨、任务计数、单号/行数、合计/换算。

### 20.2 范围与不做项（有限范围）

- **允许改动（仅 prototype 分支/worktree）**：
  - `apps/miniapp/pages/stock/index.wxml`、`index.wxss`、`index.js`（必要范围；`index.json` 如无必要不改）；
  - 新/扩展**本页专用只读显示投影 helper** `apps/miniapp/utils/stock-<suffix>.js`（独立新文件，或对本批上批新增的只读纯函数 `stock-display.js` 做只读派生扩展；不得改写既有 `utils/stock-view.js`、`utils/stock-snapshot.js`、`catalog-panel.js` 或其他共享 utils 的语义；若确需修改现有共享模块，先消息 lead 并在合同补充，不得擅自扩范围）；
  - `apps/miniapp/tests/` 下新增/必要更新的测试与夹具（既有测试不得删除/放宽/加 retries/fixme/固定 sleep）。
- **本批视觉统一对象（库存页其余子视图；真实 WXML/WXSS/JS，非静态 HTML）**：
  1. **`view === 'detail'` 库存明细**：商品/规格/范围头部、返回（`closeDetail`）；按包/吨聚合层与按件重实桶层的分列与层标签；**查件重明细**（批号或等级 `detailBatchChanged` + 件重（kg）`detailKgChanged` 即时筛选、`clearLabelFilter`）；**账面核对**（`toggleDetailCheck`，展开/收起、既有核对行/差额/说明口径）；按包/吨按仓拆分（`aggregateLayer`）；按件重按仓 → 批号/等级 → 单包件重展开（`bucketLayer`、`toggleBatch`、`weights`）；已登记/未知/其他/资料不足口径；只读说明（`detail-note`）；空/错/加载/重试（`retryDetail`）与无效值等既有状态（以现行源码与设计调研为准）。
  2. **按标签找货弹层**（`van-popup`/`label-sheet`：`openLabelDialog`/`closeLabelDialog`/`labelDraftBatchChanged`/`labelDraftKgChanged`/`submitLabelFind`/`labelLoading` 等）与**标签查找结果**（`labelActive` 分支：汇总 `label-summary`、命中卡 `hits`、资料不足/未解析 `label-unknown`/`toggleLabelUnknown`、其他项、**账面核对** `check`/`toggleLabelCheck` 展开/收起、清除条件 `clearLabelFilter`；`labelInvalid`/`labelInvalidText`/`labelLoading`/`labelError`/`labelResult`/重试 `retryLabelSearch`；空结果/错误/加载/无效输入等既有状态与旧 chrome 统一）。
  3. **条码资料 tab**（`tab === 'catalog'`）：旧 D5 单码只读查询语义——查询输入（完整条码）、查询动作与 loading/disabled、已发布货主候选（`catOwnerKeyword`/货主选择 `catOwnerChange`/`catOwnerKeywordChanged`/`catResetOwnerSearch`/加载更多货主/计数 `catOwnersTotal`·已显示、无货主/错误态）、结果卡 `catResult`（条码/货主/商品/参考件重/原始规格/商品外部编码/状态 chip/备注按实际字段）、未映射/未命中说明、只读说明与空/错/加载/无效等既有状态；字段/请求参数/计数/结果口径以设计调研后的规格为准，不新增业务能力。
  4. **跨子视图一致性的必要外壳/返回/说明/状态呈现**：仅限库存页内为统一性所需的页头/返回、分组与分隔、行/列节奏、层标签、数字排印、只读说明与空/错/加载/重试等共用呈现；不改原生 navigationBar/tabBar、不改页面跳转关系、不改 handlers/请求/状态机/文案语义。
- **已采用且不在视觉重做范围、但必须不回归**：`tab === 'inventory'` 默认「实际库存」主视图 v2（`stock-list-v2` 根 class、`overviewView`/`groups[].aggregateView/bucketsView` 两层读数、e0a43aff 样式/行为/结构）保持不回归。如有共享样式/结构微调，只能为统一性且不改变已采用主视图的视觉/几何/数据，并须由 designer 独立复核；不得重写、回退或弱化已采用主视图。
- **必须保留的业务/数据不变量**：
  - 只读、无写操作：库存页只读，无任何写按钮/写请求/写链/新自动查询；扣减以电脑端确认发货为准；只读说明文案保留；不新增/修改 API、后端、契约、数据库迁移、权限、依赖、主题 token。
  - 两类库存（**按包/吨聚合层** vs **按件重实桶层**）分列不相加：不合并、不折算、不重算、不四舍五入、不编造合计/计数/商品数/件数；数值/单位/精度/原文保真（不得 `Number()`/`toFixed()`/重排小数位/改单位/加千分位/重算合计）；缺失层不补 0/不显示占位假值；「资料不足不等于零」；概览/明细/账面核对/未知项/其他/已登记/资料不足的既有口径与文案不弱化。
  - 查件重明细过滤逻辑（批号或等级 + 件重 kg 换算）不改：匹配口径、换算、即时筛选触发与清除条件语义不变；不把草稿或未提交值当已生效条件。
  - 标签状态机不改：`labelInvalid`/`labelInvalidText`/`labelError`/`labelLoading`/`labelResult`/`labelActive` 及 `labelDraftBatch`/`labelDraftKg`/`submitLabelFind`/`retryLabelSearch`/`clearLabelFilter`/`toggleLabelUnknown`/`toggleLabelCheck` 的条件、顺序、取消/gate、错误与重试恢复、退出标签态的既有行为不变。
  - 条码资料旧逻辑不改：D5 单码只读查询语义、已发布货主候选来源/分页/搜索、请求参数/顺序/计数/结果口径/未映射与备注/只读说明、空错加载重试与返回不变；无生产写入。
  - 全部现有 handlers/请求/API 参数/顺序/只读说明/文案语义/空错加载重试/返回保留；不删除/不改名导致 WXML 绑定失效；不改 `data-*`/`wx:key`/`wx:for-item` 等绑定语义。
  - PA-02（草稿 `keyword`/已应用 `appliedKeyword`/`keywordDraftDirty`/“关键词尚未应用，按搜索键查询”提示/`commitKeywordDraft`/`searchNow`/`applyFilters`/`clearSearch`/`resetFilters`/`clearAllFilters` 搜索筛选状态机）、PA-01（`van-button` 行真实 `block` + `custom-style="width: 100% !important; min-width: 0 !important;"` 或既有等价做法，内部 rect 不重叠/不越界/文字完整/高 ≥44）、NAV-01（四主 Tab 图标/中文标签/顺序/选中高亮/安全区）不回归。
  - 已采用 outbound 页面（代码 `52b40467` 语义）与实际库存主视图 v2（e0a43aff）不回归；共享 utils 语义不变。
- **技术栈与样式约束**：原生 WXML/WXSS/JS；仅用现有 `@vant/weapp` 1.11.7 既有组件（不改 Vant 源码/`miniprogram_npm`、不新增依赖）；颜色/间距/圆角/字号只用既有 `app.wxss` theme tokens 或既有页面类；不引新 UI 库/字体/主题/新裸色值/新阴影/新渐变；`app.wxss`/`app.json`/`app.js`/`assets`/`config.js`/`project*.json` 不改；原生 navigationBar/tabBar 保留。
- **不做**：不新建/改其他页面（单据、我的、发货/outbound、登录、其它库存之外页面等）；不改 app.json/app.wxss/app.js/assets/config；不改库存发货确认口径/写操作；不做新业务能力（不加筛选字段/匹配字段/新查询/新接口/新参数/新展示业务值）；不改 outbound 已采用页面/其他模块；不跑完整 `npm test`、完整或定向 E2E、最终 L3；不合并 master/P13 主分支、不推送、不上传/发布/预览重建、不共享或生产迁移；不暂存/提交/还原用户配置；不改已采用 outbound/实际库存主视图 docs 原文（历史只增不改）。

### 20.3 子视图统一设计合同（由 design-lead 只读调研后规格化）

1. **design-lead 先行只读研究与设计规格**：必须先只读核对现行 `apps/miniapp/pages/stock/index.{js,wxml,wxss}`、既有只读投影 `utils/stock-view.js`/`utils/stock-snapshot.js`/`utils/stock-display.js`/`utils/catalog-panel.js` 等、上批设计规格（`.local/evidence/p13-wx/visual-design-research/STOCK_VISUAL_{RELATIONSHIPS,SPEC,DECISIONS}.md`）与服务端只读字段/真实数据（只读，不写库）；逐项梳理 `detail`、按标签找货弹层、`labelActive` 结果、`catalog` 的真实信息结构与业务关系，产出**本批库存子视图统一设计规格**（落 `.local/evidence/p13-wx/stock-subviews-design/` 或由 lead 任务约定路径），作为实现唯一设计依据。规格须先于实现交付。
2. **统一的是库存视觉语言，不是机械套壳**：以已采用「双层库存账 · 分列核对」为基线语言（业务容器先行、层级与密度、两层多编码分列、原文保真数字、条件/状态克制表达、token-only、触控与 320 可读性），按各子视图业务关系迁移；逐条评估已采用库存设计原则/决定（如 §19.3 P1–P7 的库存适配结论与 §19.7.1 的 AD-03/AD-04/AD-05 边界）在明细/标签弹层/标签结果/条码资料的适用方式，可对不适用项给出不采用理由，但不得违反本合同不变量；**不得照搬 C+A 车头/同车/收货方/按车次/任务优先级/作业状态/包吨双列**，也不在库存子视图硬造阶段轨、任务计数、单号/行数、合计或换算。
3. **分视图设计要点（设计规格须逐项覆盖并给出 390×844 / 320×568 布局与验收 checklist）**：
   - **库存明细 `detail`**：页头/返回/商品规格范围标识层级；按包/吨聚合层与按件重实桶层作为账本式分区/分列（层标签多编码不只靠颜色、不合并）；查件重明细输入区（批号或等级 + 件重 kg）与已生效过滤摘要/清除的层级、触控 ≥44、无效输入呈现；账面核对卡片（标题/展开收起控件 ≥44/核对行层级/差额强调/说明/展开后不破坏节奏）；按仓拆分与按件重「仓 → 批号/等级 → 单包件重」渐进披露的标题层级、缩进/分隔、数值对齐与原文保真（不截断/不重排小数位/不补 0）；已登记/未知/其他/资料不足的措辞与视觉区分（非错误红滥用、资料不足不等于零）；只读说明、返回、空/错/加载/重试/无效值；明细视觉不得与已采用主视图割裂，但保留明细自身信息结构。
   - **按标签找货弹层**：弹层标题/说明、批号与件重输入、查询/关闭动作（主次唯一、触控 ≥44、不重叠不越界、PA-01）、草稿/校验/加载/禁用态、关闭后不残留草稿误解；弹层既有语义/请求参数不变，仅统一呈现。
   - **标签查找结果 `labelActive`**：基准汇总（`matchText`/其他/未知计数）与命中卡的层级；命中卡（商品/规格/货主/仓库/批号等级/件重等按实际字段）与既有字段保真；资料不足/未解析未知项（`label-unknown` 与展开）不夸大/不隐藏；账面核对（已知/其他/未知/合计/差额/按包吨聚合口径/说明，按实际 `reconciliation` 字段）的展开收起、行层级与强调；清除条件/重试出口；空/错/加载/无效状态；两层口径不混算、未知不等于零。
   - **条码资料 `catalog`**：顶部「实际库存 / 条码资料」维度 tab 的呈现与已采用主视图协调（不在维度 tab 造计数/徽标）；货主候选查询/选择/已加载计数/加载更多/无结果与错误；完整条码输入与查询动作（loading/disabled/触控 ≥44）；结果卡字段（按实际字段：条码/货主/商品/参考件重/原始规格/商品外部编码/状态 chip/备注）层级与状态语义（已映射/未映射/未命中等的既有文案，不把库值裸露；chip 色调按既有 `tone` 语义）；空/错/加载/只读说明；D5 单码只读语义与字段不改。
   - **跨子视图一致**：标题/返回/说明/空错加载/重试/只读说明的措辞形态、间距节奏、触控与底部留白两视口实测；不改变原生 navigationBar/四主 Tab。
4. **数据/状态保真边界**：所有两层库存数值/计数/单位/精度/合计/差额/未知/资料不足/已登记/其他等显示直接取自现有服务端字段或既有只读投影；若为视觉拆分数字/单位或行结构新增/扩展只读纯函数投影，必须只做字符串切片/展示投影，不改业务值，解析失败回退原文，不 mutate 数据，并配纯函数单测；不改 `stock-view.js`/`stock-snapshot.js`/`stock-display.js` 既有语义（可新增独立只读 helper 或只读新增函数，须在实现报告列明）。
5. **实现/测试边界**：实现只改 `pages/stock/index.{wxml,wxss,js}` + 必要的 `utils/stock-*.js` 只读 helper + `apps/miniapp/tests/`；不改其他子视图/页面/共享 utils/配置/样式全局；新样式与结构应保证已采用实际库存主视图 `stock-list-v2` 不回归（建议保持 `stock-list-v2` 作用域或明确列出未包裹区域并由 verifier/designer 复核）；保留全部既有 handlers、绑定、类名语义、状态机与文案语义（视觉容器/包装类可新增，但不得破坏绑定与原义）；对公开可点控件做真实触控量测。

### 20.4 测试、预检、构建与真实 DevTools 合同

- **定向测试**（仅 `apps/miniapp/tests/`，不跑完整 `npm run test`/E2E/最终 L3）：
  - 若新增/扩展只读显示投影 helper：纯函数单测覆盖原文保真（不 Number/toFixed/不重算/不四舍五入/不改单位/不加总不合并）、两层分列不相加、缺层/零值/未知/资料不足/空数据、标签/明细/条码结果字段投影不丢不改；字符串拆分逐项等价原文。
  - 结构/静态测试：明细 `detail`、标签弹层/结果、`catalog` 的关键结构/绑定/类语义/handlers 保留；已采用主视图 `stock-list-v2`/`overviewView`/两层读数不回归；PA-02、PA-01 `block/custom-style`、NAV-01 图标、outbound 已采用文件不回归；无新裸色/新库/新主题/新渐变/重阴影；无新写请求/写入口；新增测试针对本批新视觉/新投影的断言在基线 `e22636c6` 必败（red，列失败断言/计数）→实现后通过（green）；既有测试不得删除/放宽/加 retries/fixme/固定 sleep；变异敏感性（由设计规格与实现报告列明，例如：合并两层/加总或伪造合计/改精度或单位/Number 化/重算数量/改查件重过滤或换算/改 label 状态机或退出语义/改 catalog 请求参数或结果口径/去掉只读说明/改已采用主视图/新裸色或新库/改其他页面等）逐项被测试拦截，不写永真断言。
  - 运行命令：`apps/miniapp/tests` **显式文件清单的定向全量**（如 `node --test apps/miniapp/tests/*.test.cjs` 或逐个列明；登记时基线为 33 个 `.test.cjs` 文件/388 项，见上批记录，仅作基线，**不是**仓库根 `npm run test`）；定向 `structure.test.cjs`、`tabbar-icons.test.cjs`、`pa-fixes.test.cjs`、`s2-stock.test.cjs`、`stock-display.test.cjs`、`stock-visual.test.cjs` 及本批新增测试；`npm run check:preflight`；`npm run build`；`git diff --check`。记录命令、原始 pass/fail/skipped、exit、耗时、日志路径与 SHA；preflight/build 结果如实记录。**不跑**完整 `npm run test`、完整/定向 E2E、最终 L3；不把未运行写成通过，不把 L2/原型验证当 L3/可合并。
- **真实 DevTools 运行证据（390×844 与自定义 `P13-WX 320x568`；非静态 HTML/研究原型）**：
  - 环境：实际验收副本 `.local/p13-wx-acceptance/project` + API base `http://127.0.0.1:4336/api/v1` + AppID `wx539425b4fa0aacac` + DevTools 真实运行（模拟器逻辑视口以 systemInfo 为准；原始模拟器 PNG 为窗口缩放输出时须注明并保留整窗/状态 JSON）；合成/注入状态必须标 `INJECTED`/`SYNTHETIC`；不写业务库、不 reset、不清库、不停服、不重启 4336；只读 GET；不新增自动查询；不改业务数据。
  - 两视口实际运行并取证（以真实只读数据为准，量测如实记录，不预设条数/数值；状态按实际安全触发，以下列全部为合同要求）：
    - **明细 `detail`**：由实际库存主视图真实入口进入并返回；头部商品/规格/货主/范围；按包/吨层与按件重层分列、层标签、数值/单位/精度原文保真、无合计/重算；按包/吨按仓拆分；按件重按仓 → 批号/等级 → 单包件重展开（`toggleBatch`/`weights`）；查件重明细（批号或等级 + 件重 kg 输入、即时筛选、匹配结果与原文保真、`clearLabelFilter` 恢复；无效值/无匹配按实际触发并注明）；账面核对展开/收起（核对行/差额/按包吨聚合口径/说明，按实际数据）；已登记/未知/其他/资料不足口径呈现；只读说明、返回、空/错/加载/重试按实际触发或受控注入（标 `INJECTED`）；无横溢/遮挡/主值截断、内部触控 ≥44、底部留白。
    - **按标签找货弹层与标签结果**：真实打开弹层（输入/关闭/查询/清除/校验与 loading/disabled）；真实提交有效查询 → `labelActive` 结果：汇总、命中卡（字段/数值原文保真）、资料不足/未知项（展开/收起）、其他项、账面核对展开/收起、清除条件恢复、重试出口；无效输入 `labelInvalid`；空结果/错误/加载按实际安全触发或受控注入（标 `INJECTED`）；旧命中卡/未知项/账面核对/清除真实运行；底层列表态不回归；内部触控 ≥44、无重叠/越界/横溢。
    - **条码资料 `catalog`**：真实切到「条码资料」tab（旧 D5 单码只读查询）；货主候选（搜索/选择/已显示计数/加载更多/无结果或错误按实际）；输入完整条码查询（或使用安全真实只读样例/合成输入并注明来源）→ loading/结果卡字段与状态 chip/备注/只读说明；空/未映射/未命中/无效/错误按实际触发或受控注入（`INJECTED`）；返回实际库存；只读 GET、无写请求/写库；触控 ≥44、无横溢/遮挡、两视口布局量测。
    - **已采用实际库存主视图 v2 回归**：`tab === 'inventory'` 默认列表仍为 e0a43aff 的 `stock-list-v2` 视觉/几何/数据：概览两层读数（按包/吨聚合层 vs 按件重实桶层分列不相加）、商品卡两层读数、搜索/草稿/筛选/条件摘要/空错加载等既有行为与关键几何（如首屏节奏、卡露头、底距按实测记录，不预设数字）；PA-02/PA-01/NAV-01 不回归；outbound 已采用页面文件/运行时零改动（静态/hash 核对）。
    - 状态：加载、错误+重试、空态、无效输入、未命中/未映射、未知/资料不足等按各子视图实际可安全触发的真实状态或受控注入（标 `INJECTED`）；不声称真实后端故障；只读说明可见。
    - 量测：每视口/每状态原始截图（整窗与原始模拟器输出如适用）+ 状态 JSON（data/systemInfo/scrollTop/scrollHeight/scrollWidth/clientWidth/tab/view/labelActive/明细/标签/条码结果文本等）+ 点击日志（真实点击/受控 handler 注明）+ rect 量测（所有可点控件内部实际元素 ≥44px，Vant 内部 rect 不以 host 外框代替——PA-01 教训；相邻不重叠、父/视口内、文字完整）；无横向溢出（scrollWidth ≤ clientWidth/视口）、无重叠/遮挡/丢字段/错值、底部留白实测；320 与 390 分别记录。
    - 只读/日志：网络请求仅 GET（无 POST/PUT/PATCH/DELETE 写请求、无业务写入、无新接口）；console error-like 0（框架 warn/info 如实记录）；无编译错误；登录过期按既有开发兼容流程处理并透明记录（凭据不落盘/不回显）；不退出/解绑/改密；记录 4336 health 200、PID/startTime 前后一致、blockedWrites=0、未重启/停服/reset/清库/写业务数据。
  - 证据只落 `.local/evidence/p13-wx/stock-subviews-*`（不进 Git）；索引/报告引用路径、SHA、渲染状态；不把静态 HTML/Chromium 截图当本批证据。

### 20.5 交付、验收副本、独立复验、关闭与等待用户采用决定

- **prototype 分支交付**：本批所有提交仅在 `codex/p13-wx-stock-subviews`（worktree `.local/p13-wx-stock-subviews-work`），基线 P13 `e22636c6`；t1 合同登记为 docs-only 提交（仅六份 docs）；实现提交仅 `apps/miniapp/pages/stock` 必要文件 + 必要新/扩展只读 helper/tests（逐文件清单、父子提交、+/- 统计）；修复与收口 docs-only 提交回填。报告实现代码 SHA 与最终 HEAD；不改 P13 主分支 `codex/P13-WX`（合同登记时 `e22636c6`）/master（`35fb6f29`）、不改主 worktree `.local/p13-wx-work`、不改已采用 outbound/实际库存主视图文档与代码、不改其他 worktree；不合并/不推送、不发布/上传/预览重建；本地分支无 upstream。
- **验收副本最小同步与恢复**：`.local/p13-wx-acceptance/project` **仅为实际运行快照做最小同步**：只同步本批 stock 运行时必要文件（`pages/stock/index.js`/`index.wxml`/`index.wxss` 按实际改动、新增/扩展 helper `utils/stock-<suffix>.js`；`index.json` 如无改动不同步；不整目录覆盖、不动其他页面/已采用 outbound 运行时文件/配置）；列明同步清单、前后哈希/内容核对。同步前做 **pre-state 备份**（受影响 stock 文件清单 + SHA-256 + 备份副本，落 `.local/evidence/p13-wx/stock-subviews-integration/` 或等价目录），并写明确切的**恢复方法**（从备份或基线 `e22636c6` 对应 stock 文件恢复被同步文件、删除新增 helper、`simulator_refresh` 刷新并校验 SHA；保留本地配置；运行后恢复默认状态/清理注入/guard；不 reset/不清库/不停服）。**保留** AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project.config.json`/`project.private.config.json`/`config.js`/`miniprogram_npm` 与本地配置（哈希前后对照），以及已采用 outbound 运行时文件与已采用实际库存主视图运行时文件（除本批统一所需 stock 文件最小同步外不修改；逐项记录前后哈希）；**4336 保护**：不重启/不停服/不 reset/不清库/不写业务数据/不共享或生产迁移（health 200/PID/startTime 前后记录）；不改用户配置（主 P13 worktree `M apps/miniapp/project.config.json` SHA-256 `f4285f64…0ea35e` 保持、绝不暂存/提交/还原）。
- **独立功能验证（verifier，非实现者/非证据作者）**：独立核对源码/diff/范围（仅 stock 必要文件+新/扩展只读 helper/tests；其他页面/共享 utils/配置/API/后端/契约/迁移/依赖/主题/Vant/outbound 零改动）、测试基线与变异敏感性、定向/miniapp 显式全量/preflight/build 原始数字、验收副本同步与配置/4336/outbound/已采用主视图保护、实际 DevTools 390×844/320×568 证据与 rect/命中、只读 GET 与无业务写入、两层库存分列不相加/原文保真/不重算、查件重过滤/账面核对/未知项/其他/资料不足口径、label 状态机、D5 单码只读查询语义与计数/结果口径、PA-02/PA-01/NAV-01、实际库存主视图 v2 不回归；给出 **PASS/needs_revision**（或 FAIL）+ findings（must-fix 必须关闭；残余 low/info 记录）；报告落 `.local/evidence/p13-wx/stock-subviews-verify*/`（非实现者签署；实施者不给自己签 PASS）；不代签整体视觉/真机/HTTPS/用户验收。
- **独立设计复验（designer，非实现者/非证据作者）**：对照库存真实业务关系、design-lead 本批设计规格、已采用「双层库存账 · 分列核对」视觉语言与上批设计结论，独立复验两视口实运行截图/量测（可自行复跑 DevTools）：明细/标签弹层/标签结果/条码资料各子视图是否真正统一到库存自身视觉语言、是否按各自业务关系组织（未照搬车头/同车 chip/收货方子组/按车次/任务优先级/作业状态/包吨双列）、信息层级与密度、390/320 可读性与首屏/底部留白、两层库存与数据保真的可辨性（不合并/不合计/不补 0）、查件重/账面核对/未知项/条码结果的层级与主次、空/错/加载/无效/重试/清除状态、只读说明、触控 ≥44、长文本/横溢/遮挡、公共壳（原生 navigationBar、四主 Tab 与 NAV-01 图标、安全区）；确认已采用实际库存主视图 v2 未被视觉改动/回归（如共享样式微调须单独复核）；评估统一后的库存语言一致性与「库存页样板潜力/可迁移经验」（仅评估，不推广其他页面）；逐项 aligned/acceptable deviation/principle gap；明确列出未做与边界（其他模块/整体视觉/真机/正式上线）；结论 **pass/needs_revision**；设计复验通过 ≠ 用户采用 / 整体视觉验收 / 正式上线。报告落 `.local/evidence/p13-wx/stock-subviews-design-review/`。
- **关闭与采用决策**：本批内部验证与设计复验通过只代表本 prototype 分支/验收副本实跑范围通过，**独立通过不等于用户已采用本库存子视图原型**。收口：关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md` + 收口报告 `.local/evidence/p13-wx/stock-subviews-close/` + 六份正式 docs 回填（SPEC 本节 §20.7 留待收口、`P13_WX_ACCEPTANCE` §25、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.33；历史只增不改）。收口后**等待用户决定是否采用本批库存子视图统一正式原型（库存页完整视觉统一？是否并入 P13 功能分支？是否推广其他模块？）**；在用户明确决定前：不并入 P13 主分支 `codex/P13-WX`、不合并 master、不推送、不上传/发布/预览重建；不把本批或库存原型自动推广到其他页面/模块。

### 20.6 不做项/边界

- 不扩至其他页面（outbound 已采用样板、单据、我的、登录等）、全局 `app.*`、主题 tokens、`app.wxss`/`app.json`/`app.js`/`assets`/`config.js`/`project*.json`/`miniprogram_npm`/Vant；不改已采用实际库存主视图 v2 视觉/行为/数据。
- 不新增或修改 API/后端/契约/数据库/迁移/权限/依赖/写链；不新增筛选字段/匹配字段/自动查询/新接口参数；不新增写操作/确认能力；不重算业务值/不伪造合计/数量/计数；不改变 D5 单码只读查询语义与已发布货主候选口径。
- 不合并 master 或 P13 主分支、不推送、不上传体验版、不发布、不预览重建、不共享生产迁移、不跑完整 `npm test`/完整或定向 E2E/最终 L3；不改用户配置/不暂存用户 `project.config.json`/不写业务库/不 reset/不清库/不停 4336；不代签真实微信/真机/HTTPS/整体视觉/用户实际验收。
- 不把 C+A 发货页样板的结构、任务优先级、状态轴、包吨双列、车头/同车/收货方子组推广到库存子视图；不把本批写成全小程序/整个库存页视觉验收或用户既有采用结论的扩展；不关闭或修改上批 R-02 等未关闭项（与本批无关，保持原状态）。
- 不预先推广库存子视图统一结论到其他模块；任何跨页推广需用户另行决定并各自规格/原型/实跑/复验。

### 20.7 留待收口记录（合同登记占位，OPEN）

> 以下留待收口任务按实际提交与独立报告回填；§20.1–§20.6 合同口径不变。**合同登记时本批全部 OPEN/进行中；仅 prototype 分支 docs-only；不预先宣称任何通过；库存子视图原型采用地位待用户决定。**

- prototype 分支实现代码 SHA / 最终 HEAD（逐文件清单、父提交、+/- 统计、tree）与合同/收口 docs-only commit：待回填。
- 改动文件清单（`pages/stock` WXML/WXSS/JS + 新/扩展只读 helper + 新/更新 tests）与范围隔离证据（无其他页面/共享 utils/`app.*`/assets/config/API/后端/契约/迁移/依赖/主题/outbound/Vant 改动；P13 主分支/master/主 worktree 与用户 `project.config.json` 未变；已采用实际库存主视图 v2 未回归）：待回填。
- 子视图统一设计规格文件/结论（design-lead 只读调研；明细/标签弹层/标签结果/条码资料各自信息架构与层级、库存视觉语言延续、P1–P7/AD 适配或不采用理由、两层/合计/未知/资料不足口径、可拆/不可拆、验收 checklist）与报告指针：待回填。
- 测试/基线 red→green/变异/preflight/build/diff-check 原始数字、exit、耗时、日志路径与 SHA：待回填。
- 验收副本 pre-state 备份、最小同步清单/哈希、恢复方法/执行结果、最终验收副本状态；AppID/base/设备/`project*.json`/`config.js`/`miniprogram_npm`/outbound/已采用主视图运行时保护与 4336 保护记录：待回填。
- 实际 DevTools 390×844 / 320×568 证据索引（明细两层/查件重/账面核对/按仓→批号等级→单包件重展开/未知项；标签弹层开合查询、标签结果/旧命中/未知项/账面核对/清除；条码资料候选/查询/结果/空错；实际库存主视图 v2 回归；PA-02/PA-01/NAV-01/outbound 回归；rect/命中 ≥44/无横溢/无遮挡/底部留白/长文本；`INJECTED`/`SYNTHETIC` 标注；只读 GET/无业务写入）：待回填。
- 独立功能验证（verifier）结论/findings 关闭、独立设计复验（designer）各子视图统一性/层级密度/可读性/数据保真/已采用主视图未回归/样板潜力/acceptable deviations/principle gap：待回填。
- 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md`、收口报告 `.local/evidence/p13-wx/stock-subviews-close/` 与六份 docs 回填；“等待用户采用决定，不并入 P13 主分支/不合并/不推送/不发布”边界：待回填。

#### 20.7.1 收口记录（2026-12-22，本批内部验证 + 独立设计复验通过，等待用户采用决定，待外部复核）

> 以下由收口任务 t7 按实际提交与独立报告回填；§20.1–§20.6 合同原文与 §20.7 登记占位保留不改。**本批库存页其余子视图统一正式原型（延续已采用「双层库存账 · 分列核对」视觉语言）完成；WX23-A…F PASS/CLOSED（仅本批库存子视图统一正式原型范围，等待用户采用决定，待外部复核）。这是库存页其余子视图（明细 view、按标签找货弹层/标签结果/账面核对/未知项、条码资料 tab）统一正式原型的验证关闭，不等于用户已决定采用整个库存页/全小程序视觉样板，不等于整体视觉验收/正式页面发布/正式上线；已采用实际库存主视图 v2（e0a43aff）保持原采用范围、不重做且已回归；不预先推广到其他页面/模块；上批 R-02 等未关闭项保持原状态。**

- **独立结论**：t5 独立功能验证（verifier，非实现者/非证据作者）**Verdict=PASS，无 must-fix（blocker/high/medium 0）**；残余 R-01 low（320 `detail-single-layer`/`detail-invalid` 只读说明需小滚动 35–38px，字段错误/脚注首屏完整，滚到底完整可见；SPEC B.7/B.2.7 允许少量滚动；designer 裁为 DR-01 acceptable deviation）与 R-02 info（口径/设计记录：320 `.label-applied` 两行折行、首命中卡 top 393≤414；`.catalog-search-btn` 实测 82×44 为 content-box 口径差；320 条码主按钮 396–440 完整、第二卡边框 447 仅 1px、readonly 首屏下需滚约 53px）、R-03 info（既有未改测试为 31 个而非 32 个，已在本收口记录采用准确口径：31 个既有未改 + 2 个既有精确升级 + 1 个新增 = 34 文件）、R-04 info（root master 6c74d988 为外部并发合并，非本批/未触碰/未 revert）。报告 `.local/evidence/p13-wx/stock-subviews-verify-report.md`；独立自拍/状态/日志 `.local/evidence/p13-wx/stock-subviews-verify/`（73 PNG + 73 state JSON，audit 684/684 PASS）。t6 独立设计复验（designer，非实现者/非证据作者）**Verdict=pass，must-fix 0（blocker/high/medium 0）**，low acceptable deviation 6（DR-01、DR-02、DR-03、DR-05、DR-06、DR-12）、info 6（DR-04、DR-07、DR-08、DR-09、DR-10、DR-11）；P1–P7 库存适配逐项满足（P1 业务容器、P2 不造计数/阶段轨、P3 仅生效条件带、P4 右对齐 tabular 保真/命中值深墨保留、P5 两层多编码不合并、P6 身份/明细独立、P7 token-only 作用域隔离），确认明细/标签弹层/标签结果/条码资料已收进同一套库存视觉语言、旧 chrome 无残留、按各自业务关系延展非机械套壳、无车头/同车/收货方/任务优先级/作业状态照搬；**足以作为库存页整体（实际库存 + 明细 + 标签 + 条码资料）视觉样板候选，不直接推广单据/我的/其他页面；本 pass ≠ 采用决定/全小程序视觉/真机/真实微信/HTTPS/L3**。报告 `.local/evidence/p13-wx/stock-subviews-design-review/review-report.md`；独立证据 `stock-subviews-design-review/raw/`（63 PNG，含 cua 整窗）、`state/`（63 JSON）、`texts/`、`analysis/`、`logs/`（63 态：390 32 + 320 31；34 真实 tap、32 真实绑定 handler、66 次滚动；全部只读、无 INJECTED）。**t5 与 t6 均以最终代码 `99df1f43` 为对象；本批 t5 无 needs_revision round1 重跑，t8 为 t4 真实 DevTools 取证阶段暴露 must-fix 的前置修复（t8 后由 t4/t10 增量复测、t5/t6 独立验证复验）；两者不互相替代，不签设计定稿/全小程序视觉/真机/HTTPS/用户采用。**
- **分支/提交链（实际 git）**：prototype 分支 `codex/p13-wx-stock-subviews` / worktree `.local/p13-wx-stock-subviews-work`，基线 P13 `codex/P13-WX` HEAD `e22636c693fceb2f0dca254bfbe54231bec70405`（已含 C+A outbound 采用 `52b40467`/merge `d0d1a501` 与已采用实际库存主视图 `e0a43aff468153872aadbef76997935dfc986190`/merge `d2aea2ff52a8f5a9940d73bf865eb6002c2a4cda`）。提交链：`e22636c6` → **`070f29ab43879edcec2655d637b47fc9456d8d00`**（t1 合同 docs-only，`docs(p13-wx): open stock subviews visual unification batch`，6 文件 +132/-0，tree `30b8c29abb4abebe54d50d3a89bd2eb34453ea5e`）→ **`00620083c423384691b949f9363e54f79ec32d77`**（t3 实现，`feat(p13-wx): unify stock subviews visual system`，父 `070f29ab`，tree `3147698a1dd74b215cf469778872c68b0cc9f740`，7 文件 +3093/-119）→ **`99df1f4376435326cfa00624b6675c95349d8821`**（t8 修复，`fix(p13-wx): keep catalog submit action above fold on 320`，父 `00620083`，tree `c0e5170d8149d064ca302c2fb274772181c87615`，2 文件 +95/-7：`pages/stock/index.wxss` 5+/4− + `tests/stock-subviews.test.cjs` 90+/3− 13→15 测试；**最终原型代码 SHA / 代码 HEAD**）→ 本收口 docs-only 提交（父 `99df1f43…`；**prototype 最终 HEAD**，完整 40 位见 `.local/evidence/p13-wx/stock-subviews-close/close-report.md` 与 `git rev-parse HEAD`；仅六份 docs）。**未并入 P13 主分支 `codex/P13-WX`（仍 `e22636c6`）或 master（本批基线 `35fb6f29`；收口时 root `master` 为外部并发合并 `6c74d98842864de62ea9c999ac13113756898cbd`，非本批改动、未触碰/未 revert）；未推送/未合并/未上传/未发布/未重建预览/未共享或生产迁移；本地分支无 upstream；`99df1f43` 非 P13/master 祖先（exit 1）。** 主 P13 worktree `.local/p13-wx-work` 仍 `e22636c6` + 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `F4285F646D8CCC50B76B09AE01CA7F0EB1531D01619072FA85C7F3E3010EA35E` 未变、未暂存/提交/还原）；prototype worktree clean。root 状态按收口时实际命令：`master@6c74d988`、clean（外部并发结果；非本批写入）。
- **修改文件清单与范围（`git diff --stat e22636c6..99df1f43 -- apps/miniapp` 仅 7 个文件 +3181/-119；另有 t1+t7 六份 docs）**：`pages/stock/index.js` +13/-3（新增 `require('../../utils/stock-display')` 既有导出 `buildDetailDisplay`；`data.detailDisplay:null`；`rebuildDetail` 赋值；`onShow`/`onPullDownRefresh`/`openGroup`/`loadDetail` 开始与各失败分支/catch/`closeDetail` 共 10 处复位；未改任何 handler 逻辑/请求/顺序）；`pages/stock/index.wxml` +95/-98（根 class 表达式：默认 `inventory+list+!labelActive` → `page stock-page stock-list-v2` 与采用版逐字等效，`labelActive` → `page stock-page stock-list-v2 stock-subviews`，`detail`/`catalog` → `page stock-page stock-subviews`；概览统一为 `.ov-row`×2/.ov-foot（移除旧 `!labelActive` 分叉与 `.overview-line`，默认列表概览结构与绑定不变）；明细账头双列总额/查件重两字段并排/账面核对/按包吨层卡/按件重层卡+批号等级展开 `weights`/脚注常显/只读说明；标签条件带/摘要强调条/命中卡深墨右对齐/未知卡/核对与明细同组件；条码 intro 轻卡化/两卡/kv 账行/12px chip/条码查询按钮 `catalog-submit-btn` 全宽 44（无空格 `custom-style`，不命中 PA-01 精确计数）/只读说明；保留原 handlers/绑定/文案）；`pages/stock/index.wxss` +996/-0（旧基础段/唯一 `@media` 块/v2 段零删改；文件尾追加子视图段，t3 995 行 + t8 仅调 catalog 3 处 token 间距与 `.label-sheet-v2` padding 两值+独立 constant/env `padding-bottom`；全部规则以 `.stock-subviews` 或 `.label-sheet-v2` 开头；无裸 hex/rgb/hsl/font-family/渐变/第二媒体查询/overflow:hidden/ellipsis，token-only）；`utils/stock-display.js` +44/-0（既有本批只读显示投影 helper，仅在导出前追加纯字符串切片 `splitSlashPair` 与 `buildDetailDisplay`（两层 `aggregateTotal`/`bucketTotal` 各自取自 `detail.*Layer.totalText`，缺失层 `null`，不 Number/toFixed/不换算/不相加/不 mutate/失败原文 fallback）；既有函数/导出不改）；`tests/stock-display.test.cjs` +190/-0（5 个纯函数/边界/fallback/不 mutate 测试）；`tests/stock-subviews.test.cjs` 新增 +1794（最终 15 测试：静态 9 + 运行态 6）；`tests/stock-visual.test.cjs` +49/-18（仅 3 处按规格精确升级：根隔离与新根表达式/统一概览/无 `overview-line`；默认列表新结构取样范围；v2 WXSS 切片止于新段标记，原业务断言全保留；其余既有测试 **31 个既有文件未改**、**2 个既有精确升级**、**1 个新增** = 34 文件）。**零改动**：outbound 五文件（`pages/outbound/index.{js,wxml,wxss,json}`、`utils/outbound-hybrid.js`）、其他页面、`app.json`/`app.wxss`/`app.js`/`sitemap`/`assets`、`project*.json`/`config.js`/`miniprogram_npm`/Vant、共享 utils（`stock-view.js`/`stock-snapshot.js`/`catalog-panel.js`/`present.js`/`owner-directory.js` 等）、`pages/stock/index.json`、`apps/api`/`apps/web`/`apps/pda`/`packages/contracts`/迁移/`tests/e2e`/依赖；`git diff --name-only` 确认范围外零文件；未新增依赖/迁移/主题 token/用户可见文案。**未重做且不回归**：默认实际库存主视图 v2（e0a43aff 样式/几何/数据/行为）保持采用范围；outbound 已采用样板保持。
- **设计落地（design-lead 只读规格 `STOCK_SUBVIEWS_{RELATIONSHIPS,SPEC,DECISIONS}.md`，落 `.local/evidence/p13-wx/visual-design-research/`）**：方向延续「双层库存账 · 分列核对」，同一库存语言按各子视图业务关系延展——**明细**为单商品账页（账头两层总额 22px/700 双列、包吨/件重两形态徽标 实底 vs 描边、层卡/仓块/批号块、查件重两字段并排、条件带仅 `validActive`、账面核对与标签结果共用同一 `.check` 组件、键名不截断、脚注常显、只读说明）；**按标签找货弹层**只收条件（独立 `.label-sheet-v2`，标题/字段/错误/双按钮/安全区，取消与查找仍 `block`+`btn-grow`+精确 `custom-style` 保留，t8 修复 padding 后 390/320 按钮 177×44 / 142×44）；**标签结果 `labelActive`**（继承 v2 tabs/统一概览；条件带 44 不截断、摘要左强调条、命中卡深墨 13/700 右对齐、未知卡 warning 左条 44 触控行、核对与明细同语言、空/错/加载/无效既有状态）；**条码资料 `catalog`**（透明轻页头 + 货主/完整条码两卡 + picker/搜索/计数/加载更多/错误 + 结果 kv 账行与 12px chip + 只读说明；D5 单码只读语义/控制器/请求/字段/映射/文案未动；`019B0004346`→已匹配商品 300.0 千克、`9999999999999`→未找到、无货主/空条码本地校验 0 请求）；**跨子视图**：tabs 45px、白卡圆角 9/1px 边/无阴影、状态卡/内联错误/只读说明统一（`.state-box` 24px loading、`.state-card`、`.inline-error`、只读说明 12 secondary）；无车头/车牌/同车/车次/收货方/任务优先级/作业状态/计划量/趟次/阶段统计等照搬结构。**PA-02** 草稿 `keyword`/已应用 `appliedKeyword`/`keywordDraftDirty` 未改（390/320 草稿提示、已应用、清除、筛选/空态按 t4 证据保留）；**PA-01** 精确 `btn-grow`/`custom-style` 仍 2 枚原样（`pa-fixes` 未改通过；Vant 内层 rect 实测 ≥44）；**NAV-01** 四主 Tab 图标/公共壳未改不回归；outbound 五文件未改；**实际库存主视图 v2 回归**：t6 独立与 e0a43aff 基线 285/285 rect×4 场景全等、t4/t5/t6 跨运行一致，390 overview 105–219、list-head 225–269(h44)、cards 269/391/539/661/783/905/1053/1175/1297、末卡/列表尾/只读说明/底距 50（scrollHeight 1521）；320 cards 同 top、scrollHeight 1505、底距 16；9 组/2 仓库、概览按包/吨聚合层 `258 包 / 82.5600 吨 / 9 个商品` 与按件重实桶层 `71 件 / 23.0414 吨 / 2 个商品` 分列不相加，仅 index1（`15 包 / 4.8000 吨` + `57 件 / 18.5118 吨`）与 index5（`68 包 / 21.7600 吨` + `14 件 / 4.5296 吨`）双层、其余不补 0，无 329/105.6014/合计；仅包吨 index0 `65 包 / 20.8000 吨` 单层且 `bucketTotal=null`。
- **子视图数据/业务保真实测（t4/t5/t6 一致）**：明细两层分列不相加、不去尾零、不四舍五入、不编造合计；查件重 `320.0` → 8 组 37 件 / 11.8400 吨（不匹配 20 件 / 6.6718 吨）、`JC260312A` → 4 组 34 件 / 11.0303 吨（不匹配 23 件 / 7.4815 吨）、`1.23`/`abc` 本地字段校验、`999.9` 无匹配；账面核对 6 行展开/收起正确；按件重批号/等级展开 `batch-weights` 件重行（t6 独立滚到 `.batch-weights` 实拍 320.0/320.5/344.3 三行可读补齐 DR-11）；标签正确 `320.0kg → pieceWeightGrams=320000` 旧命中 1 张（index5，5 件 / 1.6000 吨）、不匹配 66 件 / 21.4414 吨、资料不足 258 包、13 条未知项、其他/账面核对 balanced=true（件重 total 71 件 / 23.0414 吨；按包吨 aggregate 258 包 / 82.5600 吨），无 329/合计；标签无效输入/空查询本地校验、无匹配 `ZZZNOMATCH-20261222 + 999.9kg`、未知头/核对头展开收起、清除条件回默认 v2 9 组且 0 新请求；条码资料 mapped/not-found/本地校验/货主关键词筛选与重置/加载更多/返回均只读（全 GET 200、0 写、无新接口）；t4/t5/t6 无注入、无合成 INJECTED 态，仅真实可达状态；Vant 内层按钮/输入与原生 picker 的自动化限制按真实绑定 handler/change handler 实测并透明记录（非 setData 伪造）。未实拍项：loading/500/断网/重试、条码 unmapped/invalid/ambiguous、差额 `differenceText` 非 balanced 渲染（真实数据 balanced=true）、明细批号非法空 `invalidText` 既有语义——由组件静态规则/既有语义覆盖，不写成实测通过（DR-10）。
- **测试/预检/构建/变异原始数字（最终代码 `99df1f43`）**：t5 独立复跑：定向 9 文件 **134/134**；`apps/miniapp/tests` 显式 34 文件 **408/408 pass**、0 fail/0 skipped、exit 0；基线 `e22636c6` + HEAD 新测试 **red 40 tests / 18 pass / 22 fail**（t3 时 38/18/20，t8 新增 2 静态测试后口径）；`npm run check:preflight` exit 0 **61.1s**；`npm run build` exit 0 **87.6s**；`git diff --check` exit 0；独立变异 **14/14 被捕获**；独立保护核对 **40/40 PASS**（DevTools 前后各一次）。t3 自检：red 38/18/20 → green 38/38；定向 132/132；34 文件 406/406；preflight exit 0 49,282ms；build exit 0 83,461ms；diff-check 0；12 项变异全被捕获。t8 自检：定向 134/134；34 文件 408/408；preflight exit 0 45,590ms；build exit 0 71,399ms；diff-check 0。既有测试仅 `stock-visual.test.cjs` 三处精确升级（不弱化业务断言），`stock-display.test.cjs` 仅追加 5 测试，其余 31 个既有文件零修改；无删除/放宽/retries/fixme/固定 sleep。**未跑**完整 `npm run test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建；不写成通过，不把 L2/原型验证当 L3/可合并。
- **真实 DevTools 证据（390×844 iPhone 12/13 (Pro) windowHeight 671 / 自定义 `P13-WX 320x568` windowHeight 446；验收副本 `.local/p13-wx-acceptance/project` + API base `http://127.0.0.1:4336/api/v1` + AppID `wx539425b4fa0aacac`；WeChatLib/SDK 3.18.2；非静态 HTML）**：t4 integrator：首轮 `00620083` 真实 DevTools 发现 3 失败（390/320 弹层 padding 丢失+按钮贴边、320 `.catalog-submit-btn` bottom 452 > 446 被切 6px）→ t8 `99df1f43` 修复（catalog 三处 token 间距净 −14px；`.label-sheet-v2` padding 拆分两值 + 独立 constant/env `padding-bottom`；未改字号/宽高/文案/绑定/PA-01 属性）→ t10 增量仅同步 `pages/stock/index.wxss` 复测：320 catalog submit **396–440、266×44**（≤440 目标且 ≤446，完整可见，下方余 6px；390 **363–407、336×44**）；390 弹层 computed padding **16/13/50/13**（底含 env）、rect **0,325,390×312**、按钮 **177×44**；320 padding **16/13/16/13**（底=446）、rect **0,168,320×278**、按钮 **142×44**；开合/空提交/非法 `abc`/取消/填充/提交/未知展开收起/核对展开收起/清除/无匹配两视口回归正常。最终审计 **1092/1092 PASS**（presence 116/artifacts 232/viewport 116/layout 348/guard 126/console 4/default-v2 36/detail 48/label 36/catalog 28/end 2），observations=2（320 detail 只读说明需小滚动，交 designer 裁定 DR-01）；console error 0 字节；after-t8 guard 390/320 各 11 次请求全 **GET 200**、`blockedWrites=0 nonGet=0 badStatus=0 restored=true`（请求仅 detail/snapshot、无参 snapshot、label 查询 `pieceWeightGrams=320000`、catalog-owners/lookup 只读）；t4 累计真实 tap 390 49 成功/2 首轮探测失败（非产品缺陷）、320 48 成功/0 失败；handler 390 56 / 320 53 均 waitErr=0；输入尝试 390 11 / 320 8 工具不更新→真实 change handler（透明）。t5 独立功能验证：自拍 73 PNG/73 state JSON，390/320 各 21 真实 tap（**42/42 成功、0 waitErr**）+ 各 21 真实绑定 handler（42/42），独立 audit **684/684 PASS**，guard 390 **10 次**/320 **11 次**全 GET 200、blockedWrites/nonGet/badStatus 0、restored=true，console error 两视口 0 字节。t6 独立设计复验：**63 态**（390 32 + 320 31）截图/状态/原文，**34 真实 tap、32 真实绑定 handler、66 次滚动**；默认 v2 与 e0a43aff 基线 **285/285 rect×4 场景全等**、与 t4 跨运行 rect 全等；t4 证据独立核对 117/117 state 截图 SHA 一致、audit 1092/1092 PASS。**可点击控件实测**：tabs 181/146×44、filter-trigger 44×44、明细返回 65×44、明细「清除条件」44×44、账面核对折叠头 44、批号/等级行 44、标签清除条件 72×44、picker 44、弹层按钮 177×44/142×44、条码 submit 336×44/266×44、catalog-search-btn 82×44（content-box min-width 54+padding 28）、重试/清除 44；全状态 `scrollWidth==windowWidth`（390/320 无横溢）、0 越界/无关键重叠/无关键值截断。**残余/可接受偏差（designer DR-01…DR-12）**：low acceptable 6 —— DR-01 320 明细 readonly 需 35–38px 滚动（滚后完整可见）、DR-02 320 条码本地校验错误条底超 6px/重试下沿 2px/主按钮推至首屏外（错误文字完整、可滚、无永久裁切；390 全可见）、DR-03 320 标签条件带/未知卡头/条码商品值折行孤字（无截断/无重叠/44 保持）、DR-05 320 标签首命中卡 top 393 仅露头（摘要完整给匹配 5 件/1.6000 吨、不匹配 66 件/21.4414 吨、资料不足 258 包；命中值首屏外需小滚）、DR-06 320 条码 mapped/not-found 结果卡 453 起首屏下方（需下滚，SPEC 明许本轮不做自动滚动）、DR-12 320 默认双层明细首仓行容器上沿 11px 入 446、文字需约 18px 滚动（账头/层合计/查件重卡首屏完整，滚后完整）；info 6 —— DR-04 catalog-search-btn 82×44 口径、DR-07 320 catalog 第二卡边框 447 仅 1px/readonly 需滚约 53px、DR-08 校验错误旁「重试」沿用既有 `catError+catRetry`、DR-09 命中值深墨 `rgb(32,44,54)` 13/700 保留接受、DR-10 loading/错误/未映射等未注入未实拍、DR-11 t4 `detail-batch-expanded` 截图在页顶未显示件重行已由 t6 独立滚到 `.batch-weights` 实拍补齐（产品无缺陷）。
- **验收副本/恢复/保护**：仅最小同步 stock 运行时 **4 文件**（t4：`pages/stock/index.{js,wxml,wxss}` + `utils/stock-display.js`；无新增 helper；`pages/stock/index.json` 未同步未改）；t8 后仅增量同步 `pages/stock/index.wxss`。当前验收副本 stock 运行时与 prototype `99df1f43` raw 逐字节一致：`index.js` 54227B `68292745891dfb1d012d59b5b63543753510eff56a209bda85fa963dbc62b0d3`（CRLF；仅 `detailDisplay` 字段/复位/赋值）、`index.wxml` 31163B `295a766cd6cd8fd7c4fba91b28189eef4065a51c7db80eeb0b94a5e985f985ae`、`index.wxss` 62302B `46f70b3859594ea67923591be20235792fb228dbfb4621850a98d41b23c6a2c4`（CRLF；00620083 为 62282B `55F41E01…` → t8 增量）、`utils/stock-display.js` 6939B `9d66424b3782f8c968ce9420f15a9fbfdc3af9c4855b98b7b38486491390ca58`（CRLF，pre 为 4797B `303BDC05…` LF；LF 归一后文本与 git blob 一致）。pre-state 备份 `.local/evidence/p13-wx/stock-subviews-integration/pre-state/`（原 `stock/index.{js,wxml,wxss}` + `utils/stock-display.js` 原样字节；pre 快照 `logs/pre-state-snapshot.json`）；恢复 pre 方法（本轮未恢复、保留统一后库存页供用户查看）：将 pre-state 4 文件逐文件复制回验收副本对应路径（原 CRLF/LF 字节）→ `simulator_refresh`（无需停服/重启/reset）。**保留未变**：AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`；`project.config.json` 901B `2f3b5a4d…32b65754`、`project.private.config.json` 843B `1827afb4…09e2d51`、`config.js` 9831B `1ed1f0b9…0e90dde`、`app.json`/`app.js`/`app.wxss`/`sitemap.json`、8 个 tabbar 图标、`miniprogram_npm` 466 文件 aggregate `6a8de2d9…10c547`、`pages/stock/index.json` 106B `e1962371…7dc60`；outbound 五文件 `index.js` 18489B `67dc2a4a…f06b6ca`、`index.wxml` 12010B `65ee4c8e…92d496b`、`index.wxss` 17327B `383c5d23…25b1789e0`、`index.json` 106B `a8aa924c…4fee522`、`utils/outbound-hybrid.js` 7515B `5f372e16…55ae6eeeaa` 均采用版未变；**4336 保护**：listener PID **34328**、启动时间未变、health 200 `{status:"ok",mode:"local-development",database:"mysql8"}` 全程未变，未重启/停服/reset/清库/写业务/未共享或生产迁移；登录态为进场已有开发会话（未输出凭据/token、未退出/解绑/改密）。**结束态**：验收副本位于 390×844 / `pages/stock/index` 顶部 / 已登录 / 默认实际库存 v2 9 组 / 无关键词·筛选·草稿·弹层·详情 / guard 卸载；保留统一后子视图运行时与已采用 outbound。**异常/透明**：root `master` 于 2026-12-22 11:31:30 被外部并发合并 `codex/review-rectification-r1`（author libin）由 `35fb6f29` 推进至 `6c74d988`，非本批/本成员所为、未触碰/未 revert，t4 保护核对因此 24/25（唯一 FAIL 为 root master；其余 24 项全 PASS），t5/t6 按任务保护清单 40/40 等核对通过；t8 期间外部曾出现未跟踪 `docs/DESKTOP_LAYOUT_SPEC.md`，收口时 `git status --short` 为空、root HEAD `6c74d988`。
- **关闭条件核对 WX23-A…F**：全部满足并回填为 **PASS/CLOSED（仅本批库存子视图统一正式原型范围，等待用户采用决定，待外部复核）**——A 用户选择/范围/子视图业务关系与统一设计；B 设计规格/库存视觉语言延续/各子视图状态/两层数据保真/390×320/验收 checklist（design-lead 三份规格 + designer pass）；C 实现/范围隔离/PA-02/PA-01/NAV-01/outbound/实际库存 v2 不回归 + 测试/preflight/build（t3+t8+t5）；D 验收副本最小同步/pre-state/恢复/配置/4336 保护 + 真实 DevTools 两视口实跑（t4+t10+t5+t6）；E 独立 verifier PASS + 独立 designer pass（均对象 `99df1f43`，must-fix 0）；F 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md`、收口报告 `.local/evidence/p13-wx/stock-subviews-close/close-report.md` 与六份 docs 回填（SPEC §20.7.1、`P13_WX_ACCEPTANCE` §25/§25.1、`DECISION_LOG` P13WX-45、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.34）。
- **关闭/待用户决定**：关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md`；收口报告 `.local/evidence/p13-wx/stock-subviews-close/close-report.md`；报告/证据索引沿用 t3 `stock-subviews-impl/`、t4 `stock-subviews-integration/` + `stock-subviews-devtools/index.md`、t5 `stock-subviews-verify-report.md` + `stock-subviews-verify/`、t6 `stock-subviews-design-review/review-report.md` + 该目录证据。**独立通过/关闭 ≠ 用户已采用；等待用户决定：是否采用本批库存页其余子视图统一正式原型（作为库存页整体视觉样板——实际库存主视图 + 明细 + 标签弹层/结果/账面核对/未知项 + 条码资料；或分视图接受）；是否/何时推广其他模块（单据/我的等）；是否接受设计复验列出的 DR-01…DR-12 acceptable deviations/info 与残余；是否/何时将本批并入 P13 功能分支（须用户另行确认）。在用户明确决定前：不并入 `codex/P13-WX`、不合并 master、不推送/上传/发布/预览重建/共享或生产迁移；不跑完整 test/E2E/最终 L3；不代签真机/真实微信/HTTPS/D6/用户实际验收/全小程序整体视觉；不自动推广其他模块；主 P13 采用须另经用户确认；R-02 等上批未关闭项保持原状态。**

#### 20.7.2 用户确认采用与并入 P13 功能分支（2026-12-22，库存页整体视觉样板）

> 2026-12-22 用户通过选项确认：① 将库存页其余子视图统一正式原型（最终代码 `99df1f4376435326cfa00624b6675c95349d8821`，prototype 最终 HEAD `cd68e9003f065bf4ceb68b448b38c1cfc3acdcd3`）**作为库存页整体（实际库存 + 库存明细 + 按标签找货弹层/标签结果/账面核对/未知项 + 条码资料 tab）视觉样板**，与已采用并入的实际库存主视图 `e0a43aff`（P13 并入 `e22636c6`）一起构成库存页整体视觉样板；② **接受全部保留项**（designer t6：low acceptable 6：DR-01 320 明细只读说明需滚 35–38px 完整可见、DR-02 320 条码本地校验错误态超 6px 可滚/重试下沿 2px、DR-03 320 标签条件带折 2 行、DR-05 首命中卡仅露头、DR-06 320 条码结果卡首屏外需滚且无自动滚动、DR-12 320 默认明细首仓行仅上沿 11px 入首屏需约 18px 滚；info 6：DR-04 查询按钮 82×44、DR-07 catalog 第二卡边框 447/readonly 需滚 53px、DR-08 校验旁重试既有语义、DR-09 命中值深墨接受、DR-10 加载/500/unmapped 未注入实拍、DR-11 证据缺口 designer 已补齐；verifier R-01 low / R-02–R-04 info；加载/错等仅单测、仅模拟器非真机）；③ 下一步优先：**先做单据页独立正式原型**（按单据自身业务关系另立，不直接套用库存/发货结构）。本节是 §20.7.1“等待用户采用决定”的确认与后续动作，不改 §20.1–§20.6 合同原文与 §20.7.1 关闭记录；WX23-A…F 保持 PASS/CLOSED（仅本批子视图统一正式原型范围）。

- **并入结果（仅 P13 功能分支，非 master）**：在 `.local/p13-wx-work`（`codex/P13-WX`）执行 `git merge --no-ff codex/p13-wx-stock-subviews`，merge commit **`97806846bfc046463cda6a5e97c06168c2d5bde1`**（parents `e22636c693fceb2f0dca254bfbe54231bec70405` + `cd68e9003f065bf4ceb68b448b38c1cfc3acdcd3`；tree `affe125031a41bfb82d1e79388b2d37eb02e358d` 与 prototype 最终 HEAD 完全相同；后续 docs-only 采纳记录提交跟随）。最终原型代码 SHA 仍 **`99df1f43…`**；无新增/修改代码或测试；用户本地 ` M apps/miniapp/project.config.json` 保留未动（SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`）。**未合并 master（root master 当前为 `6c74d988`，系 11:31:30 外部并发合并 `codex/review-rectification-r1`（author libin），非本批改动、未触碰/未 revert）、未 push、未发布/上传/预览重建。**
- **范围**：库存页整体视觉样板（实际库存主视图 v2 + 明细 view + 按标签找货弹层/标签结果/账面核对/未知项 + 条码资料 tab）均已采用；仍不是全小程序视觉验收/整体视觉通过；不直接推广单据、我的等其他页面；其他模块按各自业务关系另立正式原型、实跑、独立复验。
- **验证依据**：独立功能验证 verifier t5 **PASS，无 must-fix**（对象 99df1f43；残余 R-01 low / R-02–R-04 info；408/408、14/14 独立变异捕获、preflight 61.1s/build 87.6s、73 PNG/73 state、audit 684/684、guard 全 GET200/0写、保护 40/40 PASS）；独立设计复验 designer t6 **pass，must-fix 0**（对象 99df1f43；low acceptable 6/info 6，DR-01…DR-12；独立 63 态自拍、默认 v2 回归 285/285 rect×4 全等；旧 chrome 统一、无车头/同车/收货方/任务优先级照搬；足以作为库存页整体视觉样板候选）；integrator t4 审计 1092/1092、after-t8 guard 全 GET200/0写。关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md`；采用记录 `.local/evidence/p13-wx/stock-subviews-close/adoption-record.md`。
- **用户接受的保留项**：如 §20.7.1 / designer/verifier 报告所记（DR-01…DR-12 及 R-01…R-04；未实拍状态不写成实测；后续可选打磨不阻断采用）；**DR-01/DR-02/DR-06/DR-12 等 320 细节为已知 low，留作后续可选打磨**。
- **验收副本/保护**：验收副本 `.local/p13-wx-acceptance/project` 仍保留 `99df1f43` stock 运行时四文件（js `68292745…` 54227B、wxml `295A766C…` 31163B、wxss `46F70B38…` 62302B、utils/stock-display.js `9D66424B…` 6939B，与并入后 P13 代码内容/blob 一致；工作树 EOL 差异按既有说明）；outbound 已采用五文件/配置三件套/app.*/8 图标/npm466/4336 PID34328 health200 未变；结束 390 库存页顶部默认实际库存 v2 9 组/已登录。恢复生产版方法见 closure。
- **未关闭/边界**：R-02（发货页跨页只读排序/分组）仍 OPEN，与本批无关；不授权 master 合并、push、上传体验版、发布、预览重建、共享/生产迁移、完整 E2E、最终 L3；不代签真机/真实微信/HTTPS/D6；后续单据页等新批须另立合同/团队并按各自业务关系设计。

## 21. P13-WX 单据页独立正式原型批合同（2026-12-22，用户选择先做单据页）

> 依据：用户 2026-12-22 在库存页整体视觉样板采用确认中选择 **「先做单据页独立正式原型（推荐）」**；采用/选择记录 `.local/evidence/p13-wx/stock-subviews-close/adoption-record.md`；上批关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md`；合同/回填 `P13_WX_SPEC` §19/§20（含 §20.7.2 用户确认）、`P13_WX_ACCEPTANCE` §24/§25（含 §25.2）、`DECISION_LOG` P13WX-46、`TEAM_TEST_GOVERNANCE` §31.35。台账：`P13_WX_ACCEPTANCE` §26 / WX-24；`DECISION_LOG` P13WX-47；`TEAM_TEST_GOVERNANCE` §31.36。**本合同登记在独立 prototype 分支 `codex/p13-wx-visual-docs` 的 worktree `.local/p13-wx-visual-docs-work`（从 P13 `codex/P13-WX` HEAD `674cdfcd166af8eea06d3bdc66a87ccfd5cadc1b` 新建；基线 `674cdfcd`），仅 docs-only 提交，不改变 P13 主分支/主 worktree。合同登记时本批全部 OPEN/进行中；单据页视觉以单据自身业务关系为准，由 design-lead 只读调研后规格化，不预先照搬发货或库存结构；本批独立于已采用的发货页 C+A 样板与库存页整体样板，不将其推广到单据页。**

### 21.1 背景与用户选择（2026-12-22）

- **已采用范围（只读事实）**：
  - **发货页 C+A（仅发货页视觉样板）**：正式原型代码 `52b40467daea2796601cfbf2750161d71ba74d93`，merge `d0d1a501fd5d03c56690601fac24c7b839d3c0f6` 并入 P13 功能分支 `codex/P13-WX`；仅适用于 `pages/outbound`，不推广其他页面。
  - **库存页整体（实际库存主视图 v2 + 库存明细 + 按标签找货弹层/标签结果/账面核对/未知项 + 条码资料 tab）**：实际库存默认列表主视图代码 `e0a43aff468153872aadbef76997935dfc986190`（merge `d2aea2ff52a8f5a9940d73bf865eb6002c2a4cda`）；其余子视图统一代码 `99df1f4376435326cfa00624b6675c95349d8821`（merge `97806846bfc046463cda6a5e97c06168c2d5bde1`）；P13 HEAD `674cdfcd` 为采纳记录 docs-only 提交。库存视觉语言「双层库存账 · 分列核对」仅适用于库存页，不推广单据页。
  - 用户同时明确：其他模块分别出正式原型（库存/单据/我的等不直接套用）。
- **用户选择（2026-12-22）**：用户选择「先做单据页独立正式原型（推荐）」：先只读梳理单据页真实业务关系（单据模式/状态/时间/货主/仓库/单号/单据条目/数量等）→ 按单据自身关系出 design-lead 设计规格 → 真实 WXML/WXSS/JS 正式原型 → 真实 DevTools 390×844 / 320×568 实跑 → 独立功能验证与独立设计复验 → 关闭并等待用户采用决定。这是独立新批次 `codex/p13-wx-visual-docs`。
- **可迁移的只是通用视觉原则，不是结构**：只按单据自身业务关系逐条评估适配：业务容器先行（真实分组锚点，如既有日期分组头/结果摘要）、真实信息层级与摘要、仅已生效条件带、右对齐大数字保真（若适用）、单号/条目独立、token-only 克制语言。**不照搬发货页 C+A**：车头/车牌、同车 chip、“同车 N 单 · 已显示 M 单”、收货方子组/“同收货方”、列表头“· 按车次”、`working→pending→confirmed→other` 任务优先级及作业状态轴、计划量“包｜吨”双列等车次/发货关系专属组合；**也不机械套用库存页**：双层库存账、按包/吨聚合层 vs 按件重实桶层两层账卡、货主×商品库存容器、库存概览“两类库存分别统计，不相加”、按标签找货弹层及账面核对、库存明细“明细 ›”等库存专属结构/用语。
- **不预先固定答案**：单据页清单主视图应如何组织（日期分组头与结果摘要的层级、出库单/入库单两类卡片是否采用不同字段与形态、单号/状态/货主/仓库/收货方/数量/计量方式/日期/行数/异常/命中标记的位置与层级、搜索与筛选入口/条件摘要的呈现、首屏密度目标、320 适配等）由 design-lead 对现行 `pages/docs/index.{js,wxml,wxss}`、只读投影 `utils/docs-view.js`、服务端只读字段与真实验收数据研究后在单据设计规格中落定并给出依据；本合同只规定方向、边界、不变量与验收口径，不把发货/库存的形式预设为答案。

### 21.2 范围与不做项（有限范围）

- **允许改动（仅 prototype 分支/worktree）**：
  - `apps/miniapp/pages/docs/index.wxml`、`index.wxss`、`index.js`（必要范围；`index.json` 如无必要不改）；
  - 如设计需要，新增**本页专用只读显示投影 helper** `apps/miniapp/utils/docs-<suffix>.js`（独立新文件；或在 lead 批准下对既有 `utils/docs-view.js` 做只读派生扩展）。**不改现有 `docs-view.js` 语义**（投影/分组/参数构造/匹配/日期校验/状态映射/选项），若确需修改既有 `docs-view.js` 或其他共享 utils，先消息 lead 并在合同补充，不得擅自扩范围；不改 `present.js`、`api.js`、`errors.js`、`events.js`、`request-sequence.js`、`recent.js` 等共享模块；
  - `apps/miniapp/tests/` 下新增/必要更新的测试（已有测试不得删除/放宽/加 retries/fixme/固定 sleep）。
- **唯一视觉对象**：单据页 `!detailOpen` 的默认**清单主视图**（真实 WXML/WXSS/JS，非静态 HTML），包含：
  1. **页内模式 tabs**「出库单 / 入库单」（`tabs`=`docsView.DOC_TABS`、`mode`、`selectMode`、`modeTitle`、`searchPlaceholder`）及两模式切换（清空关键词/筛选/chips/facets/分页并按模式重新加载，按现行 `selectMode` 语义）；
  2. **搜索框**（`van-search`：`searchText`/`keyword`、`searchChanged`（现有 260ms 防抖）→`commitSearch`、`searchNow`、`clearSearch`）；关键词命中高亮（`doc-mark`/`*Segments`）、搜索态折叠命中行（前 2 条 + `moreText`“查看全部 N 个匹配行”/“收起匹配行”+`toggleCardHits`）、搜索提交/清除按现有实现；
  3. **筛选入口与已生效条件**（`doc-filter-trigger`、`filterCount` 徽标、`openFilter`；`chips`=`buildChips(mode, filters)` 渲染 `doc-chips`/`doc-chip`，单条移除 `removeChip`，多于 1 条时 `clearAll`“清除全部”）；chips 只来自已应用 `filters`，草稿不入带；
  4. **结果摘要与分组头**（`doc-result-line`=`resultSummary`：`N 张出库单/入库单`，搜索态 `“keyword” N 张出库单/入库单`；`groups`=`groupCards(cards, mode, keyword)`：无搜索词时按当前有效业务日期分组、缺失归“待确认”、保持服务端返回顺序，组头 `doc-group-head` 展示 `group.label` 与 `group.count` 张；搜索态不分组）；
  5. **出库单/入库单两类单据卡**（`card doc-card`，由 `presentOutboundDocCard`/`presentInboundDocCard` 既有只读投影与真实字段；字段包括但不限于：标题（出库单车号 `titleRaw` / 入库单货主 `titleRaw`）、单据状态（`statusLabel`/`statusPillTone`）、单据类型/模式语境、货主（`ownerRaw`）、仓库（`warehouseRaw`）、收货方（出库单 `partyLabel`=收货方、`partyRaw`）、数量（出库单 `quantityText`“计划 包/吨”与 `actualText`“整单累计实发 包/吨”按既有 status 条件显示；入库单 `quantityText`“确认入库/入库 包/吨”）、计量方式（按真实字段/详情口径；列表若新增只读展示须来自真实投影）、日期（`dateLabel`，搜索态卡内显示 `doc-card-date`）、行数（`lineCountText`“N 行商品”）、异常/缺失兜底（“车号待确认”“收货方待确认”“货主待确认”“仓库待确认”“单号待确认”“入库单号待确认”等既有原文）、单号（出库 `orderNoRaw` / 入库 `receiptNoRaw`，`doc-card-no` 独立展示）、入库单车号 `footLeftText`“车号 X”、命中标记（`doc-mark`）与命中行列表（`doc-hit-list`/`doc-hit`/`doc-hit-more`）。具体卡片形态、字段取舍/分组与层级由 design-lead 设计规格按真实投影与两类单据业务关系确定，但必须真值保真、不编造字段、不丢失既有可见信息、不回归；
  6. **空/错/加载/错误重试/加载更多/已显示全部/列表尾**（`inline-error` 有行时错误条 + 重试；`loading && itemCount === 0` 的 `state-box`/`loading-row`/`van-loading`“正在加载{{modeTitle}}”；`error && itemCount === 0` 的 `state-card`/`error-box` + `state-action`“重试”；`!loading && itemCount === 0` 的 `empty-wrap`/`van-empty description="没有符合条件的{{modeTitle}}"` + `keyword || filterCount > 0` 时 `empty-reset`“清除搜索和筛选”→`clearAll`；`loadingMore`“正在加载更多…”；`hasMore && itemCount > 0` 的 `load-more`/`load-more-btn`“加载更多”→`loadMore`/`onReachBottom`；`itemCount > 0 && !hasMore` 的 `list-end`“已显示全部 {{total}} 张{{modeTitle}}”；下拉刷新 `onPullDownRefresh`）；以及**相关只读说明**（现行只读说明 `doc-readonly-note`“只读查看 · 不修改单据，实发确认与库存扣减仅在网页端完成”位于详情块；清单主视图如设计规格采用只读提示，须沿用既有只读口径、不新增业务承诺，详情原注记不改）；
  7. 上述列表内只读派生/显示投影（不改业务值）。
- **明确不做视觉重做（保持现状与行为、不得回归）**：
  - **筛选弹层**（`van-popup custom-class="doc-filter-popup"` / `doc-sheet`：标题“筛选{{modeTitle}}”、关闭 `closeFilter`、货主/仓库/单据状态/日期类型 picker（`draftOwnerChanged`/`draftWarehouseChanged`/`draftStatusChanged`/`draftDateFieldChanged`）、起始/截止日期 `draftDateFromChanged`/`draftDateToChanged`、`dateError` 与 `revealDateError`、`clearDraftDates`“清空日期”、`doc-filter-hint`、底部 `resetDraft`“重置条件”/`applyFilter`“查看结果” 的 `btn-outline`/`btn-primary` `btn-grow`、`safe-bottom-pad`）；全部草稿/应用/日期校验/状态选项/重置语义现状保留；
  - **`detailOpen` 出库单详情**（`doc-detail-nav`/`doc-detail-back` `closeOutboundDetail`、`doc-detail-head`、`doc-detail-metrics`、`doc-reference`/`detailDatesOpen`/`toggleDetailDates`、`doc-lines-head`/`toggleDetailSearch`/`detailQueryChanged`/`detailSearchNow`/`clearDetailQuery`、`detailLines`/`toggleDetailLine`/`applyDetailLineView`、`detailError`/`detailLoading`/`retryDetail`、`detailWorkListWarning`、`doc-no-hit`、`doc-readonly-note`、`openOutboundDetail` 等全部旧 chrome/交互/数据保留）；
  - **入库单现有详情/交互**：入库单点击卡片/命中行由 `openCard`/`openHit`→`navigateInbound` 跳转 `pages/inbound-detail/index`（不在本页 `detailOpen` 内）；按现行实现与测试保留，不修改其它页面；
  - 其他页面（outbound 已采用页、stock 库存页整体已采用版、inbound-detail、mine 等）、全局 `app.*`（`app.js`/`app.wxss`/`app.json`）、`assets`、`config.js`、`project*.json`、`miniprogram_npm`/Vant、共享 utils。
- **结构与样式隔离**：`index.wxml`/`index.js`/`index.wxss` 中保留 `doc-tabs` 之外的筛选弹层（`doc-filter-popup`/`doc-sheet`）与 `detailOpen` 详情等原结构、类、绑定；新增或调整的样式只能作用于 `!detailOpen` 清单主视图，**不得影响**筛选弹层与详情的展示外观、间距、布局与行为。若实现为清单主视图加新的根容器类做作用域隔离，须在实现报告与设计规格中注明作用域选择器及未包裹区域（筛选弹层 popup、详情块等），并由 verifier/designer 复验保留子视图无回归。若为实现需要动到弹层/详情共享样式，须证明不改其视觉/行为且经 designer 独立复核；优先隔离在列表主视图根作用域。
- **技术栈**：原生 WXML/WXSS/JS；仅用现有 `@vant/weapp` 1.11.7 既有组件（不改 Vant 源码/`miniprogram_npm`，不新增依赖）；颜色/间距/圆角/字号只用既有 `app.wxss` theme tokens 或既有页面类；不引新 UI 库/字体/主题/新裸色值/新阴影/新渐变；`app.wxss` 不改；原生 navigationBar/tabBar 保留（NAV-01 四个主 Tab 图标与选中高亮不回归）。
- **不做/不执行**：不新增或修改 API/后端/契约/数据库迁移/依赖/权限/写链/业务规则；不改用户配置（P13 主 worktree `.local/p13-wx-work` 既有用户本地 `M apps/miniapp/project.config.json`，SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`，绝不暂存/提交/还原；prototype worktree 的 `project.config.json` 亦不改）；不并入 `codex/P13-WX` 或 master、不合并/不推送/不上传体验版/不发布/不重建预览/不共享或生产迁移；不跑完整 `npm test`、完整/定向 E2E、最终 L3；不代签真实微信登录/真机/HTTPS/合法域名/D6/整体视觉/用户实际验收。
- **本批不是**：全小程序视觉验收；把发货 C+A 或库存整体样板推广到单据页/其他模块；正式页面上线；像素稿复刻；后端只读能力交付。

### 21.3 单据业务/设计合同

1. **单据自身业务关系先行（design-lead 只读研究与规格）**。
   - design-lead 必须先只读核对现行 `apps/miniapp/pages/docs/index.{js,wxml,wxss}`、只读投影 `apps/miniapp/utils/docs-view.js`（`DOC_MODES`/`DOC_TABS`/`SEARCH_PLACEHOLDER`/`DEFAULT_DATE_FIELD`/`EMPTY_FILTERS`/`buildChips`/`buildListParams`/`buildFacetOptions`/`presentOutboundDocCard`/`presentInboundDocCard`/`groupCards`/`validateDateRange`/`statusLabel`/`statusTone`/`statusPillTone`/`formatPlanPair`/`formatWeightText` 等）、`present.js` 相关映射、服务端只读字段与真实验收数据（只读，不写库），梳理：两种单据模式（出库单/入库单）各自的业务字段与信息结构、状态口径与色 tone、日期（业务日期/计划日期等与 `dateField`）、货主/仓库/收货方（仅出库）/车号（出库标题/入库车号辅助）、单号（订单号 vs 入库单号）、数量（计划包/吨、整单累计实发、确认入库/入库）、行数、计量方式、匹配行与命中标记、搜索态不分组与默认按日期分组的差别、空/错/加载/分页/列表尾；产出**单据页设计规格**（落 design-lead 证据目录，如 `.local/evidence/p13-wx/visual-docs-design/` 或由 lead 任务约定，文件名以 lead 任务为准），作为实现唯一设计依据。规格须先于实现交付。
   - 设计规格须说明为何该形态是**按单据自身业务关系**（而非发货/库存结构改色套壳），逐条评估可迁移通用视觉原则的适用/改造迁移/不适用及理由，给出两模式的信息架构、卡片形态（可因出库/入库字段差异而不同）、层级、密度、分组与摘要、搜索/筛选/条件带、空/加载/错误/重试/加载更多/列表尾/只读说明的呈现、390×844 与 320×568 布局与首屏目标、触控与长文本规则、验收 checklist。规格可以否决某条原则的套用，但不得违反本合同不变量。
2. **只迁移适用的通用视觉原则（逐条约束，非照搬发货或库存）**：
   - **业务容器先行（真实分组锚点）**：单据默认清单的真实分组锚点是既有 `groupCards` 的日期分组头（`group.label` + `group.count` 张，缺失归“待确认”，保持服务端返回顺序；搜索态不分组），以及 `resultSummary` 结果摘要；可在此真实关系上设计层级/视觉容器，但**不得发明不存在的业务容器**（不得引入车头/同车队/同收货方子组、货主×商品库存容器、“同车”“同客”等），不得为视觉合并不同单据/不同日期/不同模式；不得本地重排服务端顺序或本地重算分组计数（`count` 来自既有 `groupCards`）。
   - **阶段轨/计数**：单据页没有发货的业务/作业状态轴，也**不得硬造阶段轨或为模式 tabs 编造计数/徽标**；模式 tabs 仍是「出库单 / 入库单」两个真实 `mode` 选择（`DOC_TABS`），不得造“全部”或第三模式。若设计中在结果/筛选入口处使用计数，只能取既有权威字段（`total`/`resultSummary`、`filterCount`、`group.count`），不得本地重算 total/篡改摘要。
   - **列表头 + 单一筛选入口 + 仅生效条件摘要带**：结果摘要（`resultSummary`）与筛选入口（`doc-filter-trigger`/`filterCount`）沿用既有语义；已生效条件 `chips` 只来自已应用 `filters`（`buildChips(mode, filters)`），**草稿（draft）不得入带**，筛选弹层打开时草稿与已应用分离；移除单条 `removeChip` 与 `clearAll`（清除搜索和筛选）/弹层 `resetDraft`（只重置草稿）各自既有语义保留；文案与 chips 形态、位置可调整但须同源、无假按钮、可点控件内部实际 ≥44px、不改变筛选含义；单据页不使用库存/发货的 chip 顺序或“生效带隐藏规则”硬套。
   - **数字与单位原文保真（如适用）**：数量/包/吨/件等展示直接取既有 `quantityText`/`actualText`/`formatPlanPair`/`formatWeightText` 等只读投影结果；需要拆分“大数字 + 单位”或右对齐/分栏展示时，只做字符串切片/只读派生，**不得 `Number()`/`toFixed()`/四舍五入/重排小数位/改单位/加千分位/重算或合并 `actualText` 与 `quantityText`**；两类数量（计划 vs 整单累计实发；入库 vs 确认入库）各自保留其语义标签与既有显示条件（如 `actualText` 仅在既有 `OUTBOUND_ACTUAL_STATUSES` 且数值存在时显示），不得相加、不得编造差额/合计/异常值；是否右对齐/大数字、数字字级、单位弱化由设计规格确定，不得牺牲 320 可读性、不得截断/隐藏关键值/缩到 <12px。
   - **状态与异常/多编码**：出库/入库的业务状态以既有 `statusLabel`/`statusPillTone`（`statusTone(mode,item)`/`statusPillTone`）为源，保留多编码（文字 + 形态/颜色 tone，不只靠颜色），不得改状态映射/库值裸露/新增状态；不得把发货的任务优先级/作业状态两轴带到单据页；字段缺失的既有兜底原文（“车号待确认”“收货方待确认”“货主待确认”“仓库待确认”“单号待确认”“入库单号待确认”等）与异常/匹配行展示口径不弱化；如展示“异常”，只能取自真实字段/既有投影，不编造。
   - **单号与单据条目独立**：单号独立于摘要/状态/数量，完整可读（长单号换行或规格化处理但不得截断/隐藏/省略到不可辨）；行数“N 行商品”、命中行列表（`doc-hit-list`：前 2 条或展开、`moreText`、`toggleCardHits`）作为独立信息；命中高亮 `doc-mark` 与 `*Segments` 既有匹配/高亮逻辑保留（不得改匹配字段/大小写/关键词切分）；整卡 `openCard`、命中行 `openHit`（`catchtap`）、`toggleCardHits` 的点击语义与目标（出库详情/入库 `navigateInbound`）不变、不误触、不互吞。
   - **token-only 克制语言**：只使用既有 `app.wxss` tokens 与页面既有类；不新增裸色值/新字族/新主题/新渐变/新重阴影/新 UI 库/图标库；系统字体、关键字号不低于 12px、关键值不因小屏缩小/截断/隐藏；主色只给动作/激活/条件；不为了“像发货/库存”而强加车头、车牌、浅钢蓝车次成组底色、双层账卡、库存徽标等无单据业务意义的结构。
   - 以上每条在 design-lead 规格中落为“采用/改造迁移/不采用 + 理由 + 对应单据业务关系”，designer 独立复验是否真正做到按单据自身关系设计。
3. **两模式（出库单 / 入库单）业务状态机与数据不变量**：
   - **模式切换**：`selectMode` 仅接受 `DOC_TABS` 中的值、同模式点击 no-op；切换清掉未完成的防抖定时器、`gate.begin()` 使在途请求失效，重置搜索/关键词/错误/items/cards/groups/total/page/itemCount/hasMore/resultSummary/facets/filters/chips/filterCount/filterOpen/draft/dateError 等并 `load(true)`；切换后请求使用新模式参数（`mode`/接口 `listDocOrders` vs `listDocInbounds`，`taskKey` `docs-outbound`/`docs-inbound`）、标题/占位符/状态选项/日期类型标签随模式（`dateFieldLabel`/`dateFieldOptions`/`statusOptionLabel`）。不得把出库数据留在入库模式或反之，不丢单不重复。
   - **搜索**：`searchChanged` 只更新 `searchText` 并按现有 `SEARCH_DEBOUNCE_MS`（260ms）防抖后 `commitSearch`；`commitSearch` 取 `trimText(searchText).slice(0,80)`，与已生效 `keyword` 相同则不重载，不同则更新 `keyword` 并 `load(true)`；`searchNow` 立即提交（清定时器）；`clearSearch` 清空 `searchText`/`keyword` 并 `load(true)`（二者皆空时 no-op）；不得新增/删除自动查询，或改为库存式草稿/已应用双提示机制（单据页现行即防抖提交语义，若规格希望显式提示属改语义，本批不做）；关键词进入 `buildListParams`、`present*Card`（高亮/匹配行折叠）、`groupCards`（搜索态不分组）与 `resultSummary`，必须同源。
   - **筛选**：`openFilter` 把已应用 `filters` 拷贝为 `draft`、清 `dateError`；草稿改动只写 `draft`（`draftOwnerChanged`/`draftWarehouseChanged`/`draftStatusChanged`/`draftDateFieldChanged`/`draftDateFromChanged`/`draftDateToChanged`/`clearDraftDates`，含日期校验 `validateDateRange` 与 `dateError`/`revealDateError`），不改变列表/摘要/请求；`closeFilter` 关闭不改已应用；`resetDraft` 只重置草稿；`applyFilter` 校验日期（非法则只置 `dateError` 不提交）、把 `draft` 定型为 `filters`、`chips`=`buildChips(mode,filters)`、`filterCount=chips.length`、关弹层并 `load(true)`；`removeChip` 按 key（owner/warehouse/status/dates）从已应用 `filters` 移除并重建 chips 后 `load(true)`；`clearAll` 清空搜索+筛选+chips+草稿并 `load(true)`。货主只显示名称不展示编码（弹层 picker 与 chips 均按现有选项口径）；不得改动 field 可选项/状态选项/日期类型默认 `business`/日期校验规则/请求参数构造 `buildListParams`。
   - **加载/分页/竞态**：`load(reset)` 以 `createRequestGate` 取消过期响应（`isCurrent(ticket)`）、按 id 去重合并（`cards`/`items`）、校验响应（items 数组 + total 为 number，否则 `INVALID_RESPONSE`“单据列表响应格式异常，请重试”）；重置 `loading`/`loadingMore`/`error`；成功更新 `cards`/`items`/`groups`/`facets`/`total`/`page+1`/`itemCount`/`hasMore = cards.length < total`/`loading=false`/`error=''`/`resultSummary` 与 `initialFacetData`；失败保留已有列表并置 `error`（无行时 `showToast`），`finally` 当前票才 `stopRefresh`；`retry` 列表态 `load(true)`（详情态走 `loadDetail`）；`loadMore`/`onReachBottom` 仅在 `hasMore && !loading && !loadingMore` 时 `load(false)`；`onPullDownRefresh` 列表态 `load(true)`、详情态 `loadDetail(true)`；`onPageScroll` 只记录 `_listScrollTop`（非 `detailOpen`）；不新增请求/不减少请求/不改参数、顺序、取消、去重与错误恢复语义。
   - **空/错/加载/尾态**：`inline-error`（`error && itemCount>0` + `retry`）、初始加载（`loading && itemCount===0`）、初始错误（`error && itemCount===0` + `retry`）、空态（`!loading && itemCount===0`；`keyword || filterCount>0` 时显示“清除搜索和筛选”→`clearAll`）、`loadingMore`“正在加载更多…”、`load-more`“加载更多”（`hasMore && itemCount>0`）、`list-end`“已显示全部 {{total}} 张{{modeTitle}}”（`itemCount>0 && !hasMore`）；各条件与文案语义保留，不伪造多页/不把未加载写成已显示全部。
4. **只读与业务语义**：单据页只读查看，无任何写操作/写按钮/写请求；不修改单据，实发确认与库存扣减仅在网页端完成；不新增自动查询、不新增/变更 API、参数、后端、契约、数据库、迁移、权限、依赖、主题；不改 `docs-view.js` 既有投影/分组/匹配/日期校验/状态映射语义（如确需修改须先 lead 批准并补充合同）；新增/扩展 helper（如有）仅只读纯函数显示投影（不触 `wx`/网络/存储、不写业务值，解析失败回退原文，不 mutate，配纯函数单测）。
5. **全部现有 handlers/状态/文案/绑定保留**：现行 docs 页的 handlers（`selectMode`、`searchChanged`、`commitSearch`、`searchNow`、`clearSearch`、`clearAll`、`retry`、`loadMore`、`toggleCardHits`、`openFilter`、`closeFilter`、`revealDateError`、`draftOwnerChanged`、`draftWarehouseChanged`、`draftStatusChanged`、`draftDateFieldChanged`、`draftDateFromChanged`、`draftDateToChanged`、`clearDraftDates`、`resetDraft`、`applyFilter`、`removeChip`、`openCard`、`openHit`、`openInbound`、`navigateInbound`、`openOutboundDetail`、`closeOutboundDetail`、`retryDetail`、`toggleDetailDates`、`toggleDetailSearch`、`detailQueryChanged`、`detailSearchNow`、`clearDetailQuery`、`toggleDetailLine`、`applyDetailLineView`、`onLoad`、`onShow`、`onUnload`、`onPullDownRefresh`、`onReachBottom`、`onPageScroll`、`noop`、`stopRefresh`、`scrollTo`、`scrollToLine` 等，以现行源码为准）不删除、不改名导致 WXML 绑定失效、不改其请求/状态机/文案/空错恢复/只读说明语义；不改 `data-*`、`wx:key`、`wx:for-item` 等绑定语义。
6. **PA-01 / NAV-01 / outbound / 库存采用页不回归**：
   - **PA-01**：所有随视口伸缩的 `van-button` 行保持真实 `block` + `custom-style="width: 100% !important; min-width: 0 !important;"` 的既有做法或等价已证明方案；`doc-sheet-actions` 的 `btn-outline btn-grow`/`btn-primary btn-grow` 与 `state-action`、`load-more-btn`、`empty-reset` 等既有按钮形态/宽度方案不弱化；320/390 内部实际可点 `.van-button` rect 不重叠/不越界/文字完整/高 ≥44；不改 Vant 源码、不缩字号/裁切；不改动其他页面 PA-01 既有修复。
   - **NAV-01**：原生 navigationBar 标题区、底部四主 Tab（发货/库存/单据/我的）图标/中文标签/顺序/选中高亮/安全区不变；不改 `app.json`/tabbar 图标/`assets`。
   - **outbound 已采用页**（`pages/outbound/index.{js,wxml,wxss,json}`、`utils/outbound-hybrid.js`）与**库存页整体采用版**（`pages/stock/index.{js,wxml,wxss,json}`、`utils/stock-display.js`，实际库存 v2 + 子视图统一，含实际库存 PA-02 草稿/已应用/提示语义）文件/内容/语义零改动、运行时回归；`pages/inbound-detail`、`pages/mine` 等其他页面不改。

### 21.4 测试、预检、构建与真实 DevTools 合同

- **测试**（仅 `apps/miniapp/tests/`）：
  - 如新增只读显示投影 helper：纯函数单测覆盖数值/单位/包吨原文保真（不 Number/toFixed/不重算/不四舍五入/不加总不合并/不加千分位）、计划量 vs 整单累计实发 vs 入库/确认入库语义不混、缺失字段兜底原文、两模式卡片投影字段不丢不改、字符串拆分逐项等价原文、解析失败回退原文、不 mutate。
  - 结构/静态测试：默认清单主视图关键结构/绑定/类语义保留（mode tabs、搜索、筛选入口、chips、结果摘要、分组头、两类卡片、命中行/折叠、空/错/加载/加载更多/列表尾）；筛选弹层与 `detailOpen` 出库详情、`navigateInbound` 入库跳转的 WXML/JS/WXSS 结构与绑定未被改（只读对比或关键选择器断言）；PA-01 `block/custom-style`（尤其弹层 `btn-grow` 与既有其他页）、NAV-01 图标、outbound 采用页、库存采用页（`stock-list-v2`/`stock-subviews` 关键类与数据投影）不回归；无新裸色/新库/新主题/新渐变/重阴影；新样式不泄漏到筛选弹层/详情/其他页面；清单主视图无照搬发货/库存结构词（车头/同车/按车次/收货方子组/作业状态/任务优先级、双层库存账/库存明细/按标签找货/账面核对等，按设计规格核对表）。
  - 行为/状态回归：现有 `s2-docs.test.cjs`、`pa-fixes.test.cjs`、`structure.test.cjs`、`tabbar-icons.test.cjs`、`outbound-hybrid.test.cjs`、`stock-visual.test.cjs`、`stock-subviews.test.cjs`、`pages-smoke.test.cjs` 等保持通过；新增测试针对本批新视觉/新投影的断言必须在基线 `674cdfcd` 必败（red，列失败断言/计数）→实现后通过（green）；既有测试不得删除/放宽/加 retries/fixme/固定 sleep/放宽阈值；变异敏感性（由设计规格与实现报告列明，例如：两模式串数据/切模式不重置或不清防抖、漏/错单号/状态/数量/日期/行数/兜底文案、计划量与实发相加或重算、`actualText` 显示条件被改、搜索防抖/关键词 trim/80 截断/清除语义改动、命中折叠/高亮/匹配字段改动、草稿进入 chips、applyFilter 不校验日期或直接改已应用、removeChip/clearAll/resetDraft 语义混用、丢分组/重排/本地重算分组计数、空/错/加载/加载更多/列表尾条件破坏、发写请求/改 API 参数或顺序、改保留的筛选弹层或详情、新裸色或新库、新样式泄漏到弹层/详情/其他页、改 outbound/stock 采用页等）逐项被测试拦截，不写永真断言。
  - 运行命令：`apps/miniapp/tests` **显式文件清单的定向全量**（如 `node --test apps/miniapp/tests/*.test.cjs` 或逐个列明；登记时基线：上批记录 34 个 `.test.cjs` 文件/408 项，仅作基线，**不是**仓库根 `npm run test`）；定向 `s2-docs.test.cjs`、`structure.test.cjs`、`tabbar-icons.test.cjs`、`pa-fixes.test.cjs`、`stock-visual.test.cjs`、`stock-subviews.test.cjs`、`outbound-hybrid.test.cjs` 及本批新增测试；`npm run check:preflight`；`npm run build`；`git diff --check`。记录命令、原始 pass/fail/skipped、exit、耗时、日志路径与 SHA；preflight/build 结果如实记录。**不跑**完整 `npm run test`、完整/定向 E2E、最终 L3；不把未运行写成通过，不把 L2/原型验证当 L3/可合并。
- **真实 DevTools 运行证据（390×844 / iPhone 12/13 (Pro)，windowHeight 671；自定义 `P13-WX 320x568`，windowHeight 446；非静态 HTML/研究原型）**：
  - 环境：实际验收副本 `.local/p13-wx-acceptance/project` + API base `http://127.0.0.1:4336/api/v1` + AppID `wx539425b4fa0aacac` + DevTools 真实运行（模拟器逻辑视口以 systemInfo 为准；原始模拟器 PNG 为窗口缩放输出时须注明并保留整窗/状态 JSON）；合成/注入状态必须标 `INJECTED`/`SYNTHETIC`；不写业务库、不 reset、不停服、不重启 4336；只读 GET；不新增自动查询；不改业务数据。
  - 两视口实际运行并取证（以单据页真实只读数据为准，量测如实记录，不预设条数/数值；状态按实际安全触发，以下列全部为合同要求）：
    - **出库单模式**：默认清单首屏与底部（模式 tabs 选中出库单、搜索、筛选入口、chips/无、结果摘要 `N 张出库单`、日期分组头（label + count 张）、可见出库单卡（车号标题/状态/收货方/计划数量/整单累计实发按状态/行数/货主/仓库/单号等真实字段与兜底）、加载更多/已显示全部/列表尾、只读说明（如有）、底部安全区/不遮挡/无横溢/关键值不截断）；滚到底取底部证据。
    - **入库单模式**：真实点「入库单」tab → 请求与数据切为入库单（货主标题、状态、仓库、入库/确认入库数量、行数、车号 `footLeftText` 如有、入库单号 `receiptNo` 等真实字段）；入库单首屏与底部同样取证；真实点「出库单」切回；两模式切换后无残留旧模式数据/chips/关键词。
    - **搜索**：在出库单和/或入库单模式输入关键词并提交（`searchNow`/搜索键，或真实防抖 `commitSearch`）→ 已生效 `keyword`、`resultSummary` 含关键词、无分组头（搜索态不分组）、命中高亮 `doc-mark`、命中行列表（前 2 条 + `moreText` 存在时展开/收起 `toggleCardHits`）、请求带关键词参数、结果与摘要同源；`clearSearch` 恢复；如自动化无法驱动 Vant 内部 input，可用页面真实 handler + 真实 tap 并如实注明（不直接 setData 伪造结果）；零结果搜索如有安全关键词则记录，否则受控注入标 `INJECTED`。
    - **筛选/chips/清除**：点 `doc-filter-trigger` 打开 `doc-sheet`（标题“筛选{{modeTitle}}”、货主/仓库/单据状态/日期类型/起止日期/提示/清空日期/重置条件/查看结果与底部安全区；原视觉/结构/行为回归）；草稿选择（如能真实驱动 picker，否则用真实绑定 `draft*Changed` handler 并注明）→ 弹层外列表/摘要/请求不变（草稿不入带）；`applyFilter`/“查看结果” → 弹层关闭、`filters`/`chips`/`filterCount` 更新、chips 只含已生效条件、货主只显示名称不泄编码、请求参数正确、结果/摘要/空态同源；`removeChip` 单条移除并重载；多于 1 条时“清除全部”`clearAll` 清搜索+筛选并恢复默认；非法日期范围触发 `dateError` 且不提交（若可安全驱动）；筛后空结果仍保留 chips 与“清除搜索和筛选”出口；两模式各自 chips 文案/日期标签正确。
    - **出库/入库两类卡片字段与数据保真**：逐卡核对单号/状态/标题/收货方（出库）/仓库/货主/数量/计量口径/日期/行数/命中标记与真实投影一致；计划量与整单累计实发、入库与确认入库各自展示、无相加/无重算/无伪造合计/异常值；`actualText` 仅在既有状态显示；缺失兜底原文保留；分组头 label/count 与卡片同源、顺序与真实数据一致；320 长文本不截断关键值。
    - **空/错/加载/加载更多/列表尾**：加载（`loading && itemCount===0` 的“正在加载{{modeTitle}}”）、初始错误卡 + 重试、行内错误条（有行时）+ 重试、空态（真实筛选/搜索致 0 条：`van-empty`“没有符合条件的{{modeTitle}}” + 可清除时“清除搜索和筛选”）、加载更多/列表尾（按真实 `hasMore`：有更多时“加载更多”/`loadingMore`“正在加载更多…”，否则“已显示全部 {{total}} 张{{modeTitle}}”；不伪造多页）——可按安全触发或受控注入（标 `INJECTED`）；不声称真实后端故障。
    - **保留旧视图回归**：筛选弹层原样（打开/关闭/重置/应用、控件与底部按钮宽度不重叠不越界、日期错误提示）；出库单真实点击卡片/命中行进入 `detailOpen` 出库详情——旧 chrome（`doc-detail-nav`/返回、头卡、指标、单据日期展开、明细搜索、行展开、只读说明）与行为不回归，返回列表状态正确；入库单真实点击卡片/命中行 → `navigateInbound` 跳转 `pages/inbound-detail/index` 返回（不回归跳转/参数）；`openHit` 定位/带查询按现状。
    - **PA-01/NAV-01/outbound/库存采用页回归**：弹层底部 `btn-grow` 按钮内部 `.van-button`/实际可点元素 rect；空态按钮、重试、加载更多、chips 清除/移除、模式 tabs、筛选入口、整卡/命中行等内部可点控件实测 ≥44px（Vant 内部 rect 不以 host 外框代替——PA-01 教训）；相邻不重叠、父/视口内、文字完整；底部四主 Tab 图标/标签/选中高亮/安全区正常；outbound/stock 文件哈希未变，运行时抽检不回归。
    - **量测/只读/日志**：每视口/每状态原始截图（整窗与原始模拟器输出如适用）+ 状态 JSON（data/systemInfo/scrollTop/scrollHeight/scrollWidth/clientWidth/mode/detailOpen/keyword/searchText/resultSummary/total/itemCount/hasMore/groups/filters/draft/chips/filterCount/filterOpen/dateError/loading/error/cards 文本等）+ 点击日志（真实点击/受控 handler 注明）+ rect 量测（模式 tabs、搜索框/清除、筛选入口、chips/清除、卡片及其主值、命中行/展开、加载更多、空态/错误/重试、弹层控件、详情返回等；**可点控件内部实际元素 ≥44px**）；无横向溢出（scrollWidth ≤ clientWidth/视口）、无重叠/遮挡/丢字段/错值；320 与 390 首屏/末内容余量实测；只读：网络请求仅 GET（无 POST/PUT/PATCH/DELETE 写请求、无业务写入、无新接口）；console error-like 0（框架 warn/info 如实记录）；无编译错误；登录过期按既有开发兼容流程处理并透明记录（凭据不落盘/不回显）；不退出/解绑/改密；记录 4336 health 200、PID/startTime 前后一致、blockedWrites=0、未重启/停服/reset/清库/写业务数据。
  - 证据只落 `.local/evidence/p13-wx/visual-docs-*`（不进 Git）；索引/报告引用路径、SHA、渲染状态；不把静态 HTML/Chromium 截图当本批证据。

### 21.5 交付、验收副本、独立复验、关闭与等待采用决定

- **prototype 分支交付**：本批所有提交仅在 `codex/p13-wx-visual-docs`（worktree `.local/p13-wx-visual-docs-work`），基线 `674cdfcd`；t1 合同登记为 docs-only 提交（仅六份 docs）；实现提交仅 `apps/miniapp/pages/docs` 必要文件 + 必要新只读 helper/tests（逐文件清单、父子提交、+/- 统计）；修复与收口 docs-only 提交回填。报告实现代码 SHA 与最终 HEAD；不改 P13 主分支 `codex/P13-WX`（合同登记时 `674cdfcd`）/master（合同登记时 root `6c74d988`，外部并发合并结果，不触碰）、不改主 worktree `.local/p13-wx-work`、不改已采用 outbound/库存页文档与代码、不改其他 worktree；不合并/不推送、不发布/上传/预览重建；本地分支无 upstream。
- **验收副本最小同步与恢复**：`.local/p13-wx-acceptance/project` **仅为实际运行快照做最小同步**：只同步本批 docs 运行时必要文件（`pages/docs/index.js`/`index.wxml`/`index.wxss` 按实际改动、新增 helper `utils/docs-<suffix>.js` 如有；`index.json` 如无改动不同步；不整目录覆盖、不动其他页面/已采用 outbound/库存页运行时文件/配置）；列明同步清单、前后哈希/内容核对。同步前做 **pre-state 备份**（受影响 docs 文件清单 + SHA-256 + 备份副本，落 `.local/evidence/p13-wx/visual-docs-integration/` 或等价目录），并写明确切的**恢复方法**（从备份或基线 `674cdfcd` 对应 docs 文件恢复被同步文件、删除新增 helper、`simulator_refresh` 刷新并校验 SHA；保留本地配置；运行后恢复默认状态/清理注入/guard；不 reset/不清库/不停服）。**保留** AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project.config.json`/`project.private.config.json`/`config.js`/`miniprogram_npm` 与本地配置（哈希前后对照），以及已采用 outbound 运行时文件与库存页已采用运行时文件（不重新同步/不修改）；**4336 保护**：不重启/不停服/不 reset/不清库/不写业务数据/不共享或生产迁移（health 200/PID/startTime 前后记录）；不改用户配置（主 P13 worktree `M apps/miniapp/project.config.json` SHA-256 `f4285f64…0ea35e` 保持、绝不暂存/提交/还原）。
- **独立功能验证（verifier，非实现者/非证据作者）**：独立核对源码/diff/范围（仅 docs 必要文件+新只读 helper/tests；保留筛选弹层/detailOpen 出库详情/入库跳转/其他页面/共享 utils/API/后端/契约/迁移/依赖/主题/Vant/outbound/库存采用页零改动）、测试基线与变异敏感性、定向/miniapp 显式全量/preflight/build 原始数字、验收副本同步与配置/4336/outbound/库存页保护、实际 DevTools 390×844/320×568 证据与 rect/命中、只读 GET 与无业务写入、两模式请求/数据/状态正确、单号/状态/货主/仓库/收货方/数量/计量口径/日期/行数/兜底原文保真与不重算/不编造、搜索防抖/关键词 trim/80/高亮/折叠/清除、筛选草稿/应用/chips/removeChip/clearAll/resetDraft/日期校验、空错加载/加载更多/列表尾、分组与结果摘要同源、PA-01/NAV-01、保留子视图回归；给出 **PASS/needs_revision**（或 FAIL）+ findings（must-fix 必须关闭；残余 low/info 记录）；报告落 `.local/evidence/p13-wx/visual-docs-verify*/`（非实现者签署；实施者不给自己签 PASS）；不代签整体视觉/真机/HTTPS/用户验收。
- **独立设计复验（designer，非实现者/非证据作者）**：对照单据真实业务关系、design-lead 单据设计规格与可迁移通用原则的适配说明，独立复验两视口实运行截图/量测（可自行复跑 DevTools）：是否真正按单据自身关系设计（出库/入库两模式各自字段与卡片形态、模式/状态/时间/货主/仓库/收货方/单号/条目/数量/计量口径的层级与摘要，未照搬发货 C+A 车头/同车/收货方子组/按车次/任务优先级/作业状态/包吨双列，未机械套用库存双层账/明细/标签结构或货主×商品容器）、信息层级与密度、390/320 可读性与首屏、数量/状态/兜底文案保真、搜索/命中高亮与折叠/筛选/条件带/清除/空错加载/重试/加载更多/列表尾/只读提示、触控/长文本/横溢/遮挡、公共壳（原生 navigationBar、四主 Tab 与 NAV-01 图标、安全区）；明确列出哪些子视图本轮**未重做**（筛选弹层 `doc-sheet`、`detailOpen` 出库详情、入库单现有详情 `pages/inbound-detail/index` 等）并确认其未回归、与主视图视觉是否协调（如不协调记录为已知边界/后续建议，不在本批扩做）；对“单据页样板潜力/可迁移经验”给结论（仅评估，不推广其他页面）；逐项 aligned/acceptable deviation/principle gap；结论 **pass/needs_revision**；设计复验通过 ≠ 用户采用为单据页样板/整体视觉验收/正式上线。报告落 `.local/evidence/p13-wx/visual-docs-design-review/`。
- **关闭与采用决策**：本批内部验证与设计复验通过只代表本 prototype 分支/验收副本实跑范围通过，**独立通过不等于用户已采用本单据页原型**。收口：关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-prototype.md` + 收口报告（`.local/evidence/p13-wx/visual-docs-close/` 或等价）+ 六份正式 docs 回填（SPEC 本节 §21.7 留待收口、`P13_WX_ACCEPTANCE` §26、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.36；历史只增不改）。收口后**等待用户决定是否采用本单据页正式原型（作为单据页视觉样板/后续是否并入 P13 功能分支）**；在用户明确决定前：不并入 P13 主分支 `codex/P13-WX`、不合并 master、不推送、不上传/发布/预览重建；不把发货/库存样板或单据原型推广到其他页面。

### 21.6 不做项/边界

- 不扩至筛选弹层、`detailOpen` 出库单详情、入库单现有详情/交互的视觉重做；不扩至其他页面（outbound 已采用样板、stock 库存页整体已采用版、inbound-detail、我的、登录等）、全局 `app.*`、主题 tokens、`app.wxss`/`app.json`/`assets`/`miniprogram_npm`/Vant。
- 不新增或修改 API/后端/契约/数据库/迁移/权限/依赖/写链；不新增筛选字段/不改变搜索匹配字段/不新增自动查询/不重算业务值/不伪造合计数量；不改现有 `docs-view.js` 语义（如需改先 lead 批准并补充合同）。
- 不合并 master 或 P13 主分支、不推送、不上传体验版、不发布、不重建预览、不共享生产迁移、不跑完整 `npm test`/完整或定向 E2E/最终 L3；不改用户配置/不暂存用户 `project.config.json`/不写业务库/不 reset/不清库/不停 4336；不代签真实微信/真机/HTTPS/整体视觉/用户实际验收。
- 不把发货页 C+A 样板的结构、任务优先级、状态轴、包吨双列、车头/同车/收货方子组推广到单据页；不把库存页「双层库存账 · 分列核对」视觉语言/库存容器/两层账/标签/账面核对机械套用到单据页；不关闭或修改上批 R-02 等未关闭项（与本批无关，保持原状态）；不改已采用 outbound/库存页 docs 原文。
- 不预先推广单据原型结论到我的/其他模块；任何跨页推广需用户另行决定并各自规格/原型/实跑/复验。

### 21.7 留待收口记录（合同登记占位，OPEN）

> 以下留待收口任务按实际提交与独立报告回填；§21.1–§21.6 合同口径不变。**合同登记时本批全部 OPEN/进行中；仅 prototype 分支 docs-only；不预先宣称任何通过；单据页原型采用地位待用户决定。**

- prototype 分支实现代码 SHA / 最终 HEAD（逐文件清单、父提交、+/- 统计、tree）与合同/收口 docs-only commit：待回填。
- 改动文件清单（`pages/docs` WXML/WXSS/JS + 新只读 helper + 新/更新 tests）与范围隔离证据（无其他页面/共享 utils/`app.*`/API/后端/契约/迁移/依赖/主题/outbound/库存采用页改动；P13 主分支/master/主 worktree 与用户 `project.config.json` 未变；保留筛选弹层/出库详情/入库详情跳转未改）：待回填。
- 单据页设计规格文件/结论（两模式各自业务关系与卡片形态、通用原则逐条采用/改造迁移/不采用及理由、数量/单位保真口径、分组/摘要/条件带/状态/命中行、未重做子视图清单）与 design-lead 报告指针：待回填。
- 测试/基线 red→green/变异/preflight/build/diff-check 原始数字、exit、耗时、日志路径与 SHA：待回填。
- 验收副本 pre-state 备份、最小同步清单/哈希、恢复方法/执行结果、最终验收副本状态；AppID/base/设备/`project*.json`/`config.js`/`miniprogram_npm`/outbound/库存采用页运行时保护与 4336 保护记录：待回填。
- 实际 DevTools 390×844 / 320×568 证据索引（出库单/入库单两模式首屏/底部/切换、搜索结果与命中高亮/折叠/清除、筛选弹层/chips/removeChip/clearAll/日期校验、两类卡片字段与数据保真、空/错/加载/重试/加载更多/列表尾、筛选弹层与出库详情/入库跳转旧视图回归、PA-01/NAV-01/outbound/库存采用页回归、rect/命中 ≥44/无横溢/无遮挡/底部留白/长文本；`INJECTED`/`SYNTHETIC` 标注；只读 GET/无业务写入）：待回填。
- 独立功能验证（verifier）结论/findings 关闭、独立设计复验（designer）单据自身关系/层级密度/原则迁移/未重做子视图/样板潜力/acceptable deviations/principle gap：待回填。
- 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-prototype.md`、收口报告与六份 docs 回填；“等待用户采用决定，不并入 P13 主分支/不合并/不推送/不发布”边界：待回填。

#### 21.7.1 收口记录（2026-12-22，本批内部验证 + 独立设计复验通过，等待用户采用决定，待外部复核）

> 以下由收口任务 t7 按实际提交与独立报告回填；§21.1–§21.6 合同原文与 §21.7 登记占位保留不改。**本批单据页默认清单主视图正式原型（方向「按日归档 · 单据凭证」）完成；WX24-A…F PASS/CLOSED（仅本批单据页默认清单主视图正式原型范围，等待用户采用决定，待外部复核）。这是单据页默认清单主视图（`!detailOpen`，出库单/入库单两模式）正式原型的验证关闭，不等于用户已决定采用为单据页清单视觉样板或单据页整体/全小程序视觉样板，不等于整体视觉验收/正式页面发布/正式上线；筛选弹层、`detailOpen` 出库单详情、入库单现有详情/跳转未重做视觉（旧 chrome、已回归未破坏），不写成已重做/已通过新设计验收；不预先推广其他模块；上批 R-02 等未关闭项保持原状态。**

- **独立结论**：t5 独立功能验证（verifier，非实现者/非证据作者）**Verdict=PASS，无 must-fix（blocker/high/medium/low must-fix 0）**；对象 `a6af01881680ee4d80abe7da1da82a13ecf37fe6`；报告 `.local/evidence/p13-wx/docs-verify-report.md`（证据 `docs-verify/`，511 文件：61 state/45 measure/41 raw PNG 等）；残余仅非阻断观察：O-01 low（既有 Vant 搜索内容高 40px，非本批新增）、O-02…O-08 info（真实数据 `hasMore=false` 无「加载更多」真实路径；loading/error/inline-error 未安全触发未 INJECTED，仅单测；卡高 390 137/163、320 157/183 与预算差 1–3px 在容差；仅 raw 截图与真实 handlers 输入方式；320 空态插图隐藏；行尾/BOM；320 旧弹层模态覆盖背景；console 仅错误模式计数 0）。t6 round-1 designer（对象 `a6af0188`）Verdict=needs_revision，must-fix 1：**F-01 high**——v2 `.doc-card-qty` 改列向 flex 后未重置旧 `align-items: baseline`，`.doc-num-row` 收缩内容宽，390 计划行第二列右缘 221.72/实发 269.72 vs 卡内右缘 363（同卡差 48、右侧空 141.28/93.28）、入库两卡 221.72 vs 245.72（差 24），320 同理 vs 293；t8 修复 `72b6e868`（仅 WXSS 2+/2−）；t10 integrator 最终代码真实 DevTools r2（27 态/54 PNG，audit 251/251；每视口 18 数量行：390 第二列右缘全 **363**、320 全 **293**；同卡计划/实发差 48→**0**、入库两卡差 24→**0**；第一列左 196.28/126.28 全等；行宽 336/266、values 宽 308/260（入库 308/284）与 238/190（入库 238/214）、列宽 54/96、单位 12px 单行；卡高、首屏、底部、搜索、旧子视图与 r1 全同；r2 guard 各 9 请求全 GET200/0 写/卸载、console error 0）；t9 round-2 独立设计复验（designer，非实现者/非证据作者，对象 `72b6e868`）**Verdict=pass，must-fix 0（blocker/high/medium 0），F-01 resolved/closed**；49 态（390 25/320 24）/98 PNG、418 项检查 377 pass/0 fail/41 info（info 全为既有 Vant 搜索 40px 观察）、35 次真实 tap 全 ok、39+1 滚动 ok、49/49 raw/win 哈希绑定、49 态无横溢；AD-01（既有 Vant 搜索内容 40px：390 303×40/320 233×40）low、AD-02（卡高 390 137/163、320 157/183 在 ±3 容差内）low、AD-03（320 四筛选态条件带高 177/结果顶部 278/首屏仅露第 1 卡上部，条件带/结果头/清除全部完整可见可点、滚到底留白 16 无遮挡）low；OBS-01 info（390 第 4 卡露头 67 vs 预算 74）；残余 R-01…R-08 info（加载/错误/加载更多/超长值未实拍未 INJECTED；computedStyle 未由 designer 独立复跑，以源码 2 行修复+真实 rect+截图闭合，t10 computed `align-items=stretch` 旁证；独立搜索仅「腈纶」主命中流，t4/t5 覆盖收货方/单号；默认清单无醒目只读声明沿用基线，详情旧页保留只读说明；旧筛选弹层/出库详情/入库详情未重做、与 v2 chrome 不同属合同范围；R-07 研究规格参考片段注记见下；R-08 320 r2 首轮会话过期已透明记录）。报告 `.local/evidence/p13-wx/docs-design-review/review-report.md`（§8 round-2）与 `docs-design-review/round2/report.md`。**对象口径（如实）**：t5 功能验证对象为 `a6af0188`；最终代码 `72b6e868` 相对其仅 `apps/miniapp/pages/docs/index.wxss` 2+/2−（WXML/JS/helper/tests 零 diff），未另行对 `72b6e868` 重跑 verifier 功能全量；最终代码由 t8 最终 tree 自检（定向 14 文件 235/235、显式 36 文件 436/436、preflight exit0 43,391ms、build exit0 83,368ms、diff-check 0、13/13 变异杀死）+ t10 真实 DevTools r2 + t9 独立设计复验 pass 复核闭合。**t9 pass 是「单据页清单主视图」视觉样板候选的设计通过，等待用户采用决定；verifier 与 designer 不互相替代；不签设计定稿/全小程序视觉/真机/HTTPS/用户采用。**
- **分支/提交链（实际 git）**：prototype 分支 `codex/p13-wx-visual-docs` / worktree `.local/p13-wx-visual-docs-work`，基线 P13 `codex/P13-WX` HEAD `674cdfcd166af8eea06d3bdc66a87ccfd5cadc1b`（已含 C+A 发货页 `52b40467`/merge `d0d1a501`、库存实际库存主视图 `e0a43aff`/merge `d2aea2ff`、库存其余子视图统一 `99df1f43`/merge `97806846`）。提交链：`674cdfcd` → **`ee13e56ac72bbf4dacf5ebda18229766f800a94d`**（t1 合同 docs-only，`docs(p13-wx): open docs visual prototype batch`，6 docs +151/−0，tree `29d02281caeb714dc7015d8f7f7001dac19962c1`）→ **`a6af01881680ee4d80abe7da1da82a13ecf37fe6`**（t3 实现，`feat(p13-wx): docs visual formal prototype`，父 `ee13e56a`，tree `99c6d4b75ff866a6dc46a80cf177772ee83aa02c`，7 files +2853/−14）→ **`72b6e868b11584064b0bb1457ab06225fb381796`**（t8 修复 F-01，`fix(p13-wx): align docs quantity columns to card edge`，父 `a6af0188`，tree `d6bc2780ab406e30e7b389a5e394c8e2bb352b12`，1 file +2/−2；**最终 prototype 代码 SHA / 代码 HEAD**）→ 本收口 docs-only 提交（父 `72b6e868…`；**prototype 最终 HEAD**，完整 40 位见 `.local/evidence/p13-wx/docs-close/close-report.md` 与 `git rev-parse HEAD`；仅六份 docs）。中间提交 `403ff4be…`（含 tests +2）已 reset/弃用、不采用；最终以 `72b6e868` 为准。**未并入 P13 主分支 `codex/P13-WX`（仍 `674cdfcd…`）或 master（root master 当前 `6c74d98842864de62ea9c999ac13113756898cbd`，系外部并发合并 `codex/review-rectification-r1`（author libin），非本批、未触碰/未 revert）；未推送/未合并/未上传/未发布/未预览重建/未共享或生产迁移；本地分支无 upstream；`72b6e868` 非 P13/master 祖先（exit 1）。** 主 P13 worktree `.local/p13-wx-work` 仍 `674cdfcd…` + 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e` 未变、未暂存/提交/还原）；root clean；收口后 prototype clean。
- **修改文件清单与范围（`git diff --stat 674cdfcd..72b6e868`：7 个 `apps/miniapp` 文件 +2853/−14 + t1 六份 docs；t7 仅 docs）**：`pages/docs/index.js` +8/−5（顶部 `require('../../utils/docs-display')`；`load()` 中去重后的卡片包 `applyCardViews(...)`；其余 49 个 handler 方法/请求/状态机/顺序逐字保持；`items` 仍原始响应，`cards` 不含 lines）；`pages/docs/index.wxml` +26/−9（根节点类条件 `{{!detailOpen ? 'docs-list-v2' : ''}}` 仅清单主视图 1 处；卡片内部标题/收货方/行数/数量/实发行/卡脚结构调整并去 ellipsis；命中区/筛选弹层/详情块逐字未动；首行 UTF-8 BOM 去除为既有透明变更，其后旧骨架逐字哈希一致）；`pages/docs/index.wxss` +320/−0（文件尾追加 `.docs-list-v2` 作用域段 + 唯一 `@media (max-width:340px)` 隐藏 v2 空态插图；旧 994 行前缀哈希 `6d698097…f12d` 不变；t8 仅 v2 段 L1207–1208 两行替换：`.docs-list-v2 .doc-card-qty` 加 `align-items: stretch;`、`.docs-list-v2 .doc-num-row` 加 `width: 100%;`；新 SHA-256 `20b7f029546108e206d5e523ba53b70251d8bc302292a789862ea37f8faaf8b5` 32402B）；新增 `utils/docs-display.js` +48（纯只读 `parseDocQuantity`/`applyCardViews`：只做字符串 `indexOf/slice/lastIndexOf/split/trim`，无 `Number/parseFloat/parseInt/toFixed/Math./reduce`、不读原始包数/克数、不合计/不补零/不去尾零/不四舍五入/不 mutate、无 require/wx/network/storage；解析失败回退原文）；新增 `tests/docs-display.test.cjs` +192（8 项）、`tests/docs-visual.test.cjs` +1932（20 项）、`tests/fixtures/docs-visual-real.json` +327（真实 6 出库+2 入库列表样例/搜索/回退夹具，本地合成）。**既有 34 个 `.test.cjs` 零修改**（36 个 = 34 既有 + 2 新增）。**零改动**：`pages/outbound/**` 五文件（js `67dc2a4a…` 18489B、json `a8aa924c…` 106B、wxml `65ee4c8e…` 12010B、wxss `383c5d23…` 17327B、`utils/outbound-hybrid.js` `5f372e16…` 7515B）、`pages/stock/**` 四文件 + `utils/stock-display.js`（js `68292745…` 54227B、json `e1962371…` 106B、wxml `295a766c…` 31163B、wxss `46f70b38…` 62302B、helper `9d66424b…` 6939B）、其他页面、`app.js`/`app.json`/`app.wxss`、`config.js`、`project*.json`、`assets`（8 TabBar PNG）、`miniprogram_npm`/Vant、`utils/docs-view.js`（`afef7a85…`）、`pages/docs/index.json`（`dec094e3…`）、`apps/api`/`apps/web`/`apps/pda`/`packages/contracts`/DB/迁移/`tests/e2e`/依赖/主题；无新裸色/新库/新字体/新主题。**未重做且已回归**：筛选弹层 `doc-filter-popup`/`doc-sheet`、`detailOpen` 出库单详情（`doc-detail-nav`/`doc-detail-back` 81×44、head/metrics/reference/明细搜索/行展开/`doc-readonly-note`，root 无 `docs-list-v2`）、旧 `pages/inbound-detail/index`（保持旧页；`navigateInbound` 未改）；不写成已重做/已通过新设计验收。
- **设计落地（DOCS_VISUAL_RELATIONSHIPS/SPEC/DECISIONS；design-lead t2，落 `.local/evidence/p13-wx/visual-design-research/`）**：方向 **「按日归档 · 单据凭证」**——P1 迁移（真实日期归档轻量组头 `group.label` + `group.count` 张 + 一单一卡；6 张出库=3 日期组 4/1/1，同车 `浙B·31268` 仍甲乙两卡，不造车头/同车/收货方子组）；P2 不适用（模式 tabs 仅「出库单/入库单」两文字+指示条，无计数/徽标/阶段轨；不造“全部”）；P3 改造迁移（搜索行+筛选入口；条件带仅 `chips.length>0` 浅蓝带+白底描边胶囊，自然换行；结果摘要 16/700；弹层旧样）；P4 迁移并强化（原文切片右对齐列：计划/入库/确认入库 18px/700、整单累计实发 15px/700 success、单位 12px、`tabular-nums`、列宽 54/96、固定列网格、保留尾零/四位小数与「待确认」fallback；F-01 后贴右成列 363/293）；P5 改造迁移（模式×状态×数量口径多编码；状态胶囊圆点+中文+tone 沿用 `statusPillTone`；计划 vs 整单累计实发分行分色；入库永不显示实发行/视图；不造任务优先级/作业状态轴/双层账）；P6 迁移（主识车号/货主→第二身份行收货方/仓库+行数右置→数量列→搜索态日期行→卡脚单号独立右对齐；320 卡脚自然折行无省略）；P7 迁移（全部新样式追加且 `.docs-list-v2` 限定，69 个顶层选择器全前缀；裸 hex/rgb/hsl 0、font-family/gradient/url 0、仅 var token；唯一 340 媒体块仅隐藏 v2 空态插图）。两模式数据落地（4336 真实只读）：出库 6 张 3 组（2026-12-20×4/12-19×1/12-18×1）「6 张出库单」，计划/实发原文 `计划 5包/1.6000吨`、`4包/1.2800吨`、`34包/10.8800吨`、`22包/7.0430吨`、`5包/1.6000吨`+`整单累计实发 5包/1.6000吨`（已出库）、`9包/2.8800吨`+`整单累计实发 3包/0.9600吨`（部分发货）；实发仅 2 张（`actualView` 仅 confirmed/partially_shipped），计划中 4 张无实发；入库 2 张 2 组「2 张入库单」：加成新材料有限公司/二号库/待入账/`入库 18包/5.7600吨`/2 行/车号 浙C·BX1366/单号 P13WX-RK-20261219-01，加成/龙山库/已入账/`确认入库 50包/16.0000吨`/2 行/车号 浙B·8T206/单号 P13WX-RK-20261218-01；入库无「收货方」、无实发行/视图、不串模式；数据/分组/计数/摘要逐卡与独立 `docs-view` 投影深度比对 59 docs state 0 fail，不重算/不编造/不合并计划量与实发。搜索/筛选/空错加载：关键词「腈纶」6 卡 27 命中/高亮 27、`matchedLines` 2/3/15/2/2/3、3 个 `moreText`（3/15/3），真实 tap 展开 12→13→12 行、卡高 390 344→422→344 / 320 392→470→392、无新请求；260ms 防抖实测 ~120ms 不提交/到期一次请求；trim+80/相同不重载/`searchNow`/`clearSearch` 原样（不新增库存式草稿提示）；筛选草稿不入带、`resetDraft` 只重置草稿、`applyFilter` 校验并应用（4 筛选 total3/1 组 count3/chips 顺序 owner→warehouse→status→dates 且货主只显示名称）、`removeChip` warehouse→total4/余 3 chips、`clearAll` 恢复 6/3、非法日期 `dateError` 拦截无请求；真实空态 `ZZZNOMATCH-20261222` total0、按钮 144×44（390 y393–437；320 y233–277 插图隐藏首屏可见）真实 tap 清除；真实数据 `hasMore=false` → 无「加载更多」、显示「已显示全部 6 张出库单」/「已显示全部 2 张入库单」、`loadMore()` no-op；loading/错误/加载更多真实多页未安全触发、未 INJECTED，仅单测覆盖（不写成实测通过）；清单未新增只读承诺/写入口，旧详情 `doc-readonly-note` 保留；全部 handlers/请求/状态机/旧视图保留；PA-01（旧弹层 `btn-grow` 176×44/141×44、空态/重试/加载更多 44）、NAV-01 四主 Tab 图标/选中高亮、outbound/库存采用页不回归。**F-01 修复记录（t8 `72b6e868`）与 R-07 注记**：t6 发现 v2 `.doc-card-qty` 改列向 flex 后未重置旧 `align-items: baseline`，`.doc-num-row` 收缩为内容宽；t8 在其上补 `align-items: stretch` 并对 `.doc-num-row` 补 `width: 100%`，仅 WXSS 2+/2−；t10/t9 实测两视口所有数量行第二列右缘=卡内右缘 363/293、同卡计划 vs 实发差 0、入库两卡差 0、列宽 54/96、单位 12px 单行、卡高/首屏/底部与 r1 相同、无新换行/横溢/重叠。**R-07 注记：design-lead 研究规格 `DOCS_VISUAL_SPEC.md` §B.4.4 的参考 WXSS 片段仍为旧写法（未含该两行）；最终实现与验收副本以 `72b6e868`/`20b7f029…` 为准，后续复制/引用参考片段须同时包含 `.docs-list-v2 .doc-card-qty { … align-items: stretch; … }` 与 `.docs-list-v2 .doc-num-row { … width: 100%; … }`；本记录为收口注记，不改已封存的研究规格文本、不阻断。**
- **测试/预检/构建/变异原始数字**：最终代码 `72b6e868`——t8 自检：定向 14 文件 **235/235**（1035ms）、`apps/miniapp/tests` 显式 **36 文件 436/436 pass**、0 fail/0 skipped（1398ms）、`npm run check:preflight` exit 0 **43,391ms**、`npm run build` exit 0 **83,368ms**（`Compiled successfully in 36.77s`）、`git diff --check`/`git show --check` exit 0、变异 **13/13 killed**。t5 独立复跑（对象 `a6af0188`）：新专项（helper 8 + visual 20）**28/28**（956ms）→ 显式 36 文件 **436/436**（1463ms）、`check:preflight` exit 0 **50.485s**、`build` exit 0 **148.762s**（Compiled successfully 45.98s）、diff-check 0；基线 red 复现（无 helper 0/2；helper+基线页 11/20 pass 9 fail）→ green；独立变异 **15/15 killed**（V01–V15：编造合计/两模式串/搜索截断/chips 不清/隐藏只读/删 PA-01/旧筛选弹层破损/旧详情破损/outbound/stock 回归/helper 重算丢尾零/helper 泄漏实发/搜索仍分组/隐藏 POST/禁用空态）。t3 实现自检（`a6af0188`）：定向 235/235（1063ms）、显式 36 文件 436/436（1911ms）、preflight exit0 53,084ms、build exit0 108,448ms（45.89s）、13/13 变异 killed。既有测试 34 文件 408 项零修改、无删除/放宽/retries/fixme/固定 sleep；新增 `docs-display.test.cjs` 8 项（真实串尾零/精度保真、解析失败回退、empty→null、不 mutate、旧字段不改）、`docs-visual.test.cjs` 20 项（根类隔离/WXSS 旧哈希/作用域/token-only/媒体块、WXML 旧区逐字哈希、状态链/只读、静态范围保护、出库 6 单/入库 2 单与切换、回退、搜索防抖 trim+80/折叠/清除、切模式、筛选草稿/日期校验/应用/chips 顺序、单移除/清除全部/下拉重建、resetDraft、空/加载/首屏错误重试/已有卡失败/加载更多/触底去重锁、无 token/卸载/无写、旧详情与入库跳转）。**未跑**完整 `npm run test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建；不写成通过，不把原型验证当 L3/可合并。
- **真实 DevTools 证据（390×844 iPhone 12/13 (Pro)，windowHeight 671，DPR3；自定义 `P13-WX 320x568`，windowHeight 446，DPR2；验收副本 `.local/p13-wx-acceptance/project` + API base `http://127.0.0.1:4336/api/v1` + AppID `wx539425b4fa0aacac`；SDK 3.18.2；非静态 HTML；模拟器验证 ≠ 实体设备/生产验收）**：t4 r1（`a6af0188`）55 状态 + 110 PNG（55 raw `--optimize=false` + 55 CUA 整窗 673×919）、audit **684/684** pass/0 fail、12 observations、每视口 20 次真实 tap、guard 390 56 请求（36 只读探测+20 捕获）/320 20 请求全 GET 200、`blockedWrites=0 nonGet=0 badStatus=0 errors=0`、已卸载、console error 0；t10 r2（`72b6e868`）27 状态 + 54 PNG（27 raw + 27 CUA）、audit **251/251**、每视口 11 真实 tap、guard 各 9 请求全 GET/200/0 写/已卸载、console error 0；t5 独立：61 state/45 measure/41 raw PNG、59 docs state 逐卡与独立投影 0 fail、45 measure 0 violations、每视口 20 真实 tap 全 ok、guard 两视口各 16 请求全 GET/200/0 写/卸载、console 0；t9 独立 r2：49 态/98 PNG、418 检查 377 pass/0 fail/41 info、35 真实 tap 全 ok、39+1 滚动 ok、49/49 raw/win 哈希绑定、无横溢。**关键实测**：390 默认出库 6 卡 3 组(4/1/1)「6 张出库单」、卡高 137×4/163×2、首屏 3 整卡+第 4 卡露头 **67px**、底 scrollTop 564/scrollHeight 1235、末卡 bottom 583、list-end 591–621、留白 **50**；320 卡高 157×4/183×2、卡脚自然折行 h45（6/6）、首屏 1 整卡+第 2 卡可见 **112px**、底 scrollTop 875/scrollHeight 1321、末卡 392、list-end 400–430、留白 **16**；入库 390 2 整卡/底部留白 150；320 1 整卡+第 2 卡可见 100px、scrollTop 91/scrollHeight 537、留白 16；顶部 tabs 高 45（两 tab 181×44/146×44）、筛选触发 51×44、结果行 y101–137；空态按钮 144×44；chips 命中盒 44、清除全部 64×44、`doc-hit-more` 336×44/266×44、`doc-hit` 行高 58/72、旧弹层 close 44×44/pick 177×44 或 142×44/按钮 176×44 或 141×44、`doc-detail-back` 81×44；筛选弹层 390 h456.58(y180.42–637)/320 h400.59(y45.41–446)，四筛选条件带 390 h133(3 行)/320 h177(4 行)；所有状态 scrollWidth=windowWidth、无关键横溢/遮挡/截断；F-01 关闭数字见上。**只读/会话**：guard 全 GET 200、0 写、无新接口/新参数/新自动查询；搜索/原生 picker 使用真实绑定 handlers（automation input 在 Vant 不可靠，未 setData 伪造），其余点击/折叠/清除/返回/切模式为真实 tap；Vant 搜索内容高 40px 为既有 `--search-height` 非新增（AD-01）；320 r2 首轮第 15 态后会话过期跳 `/pages/login/index?reason=expired`（4336 health 200，非产品缺陷），integrator 15:51:49 经既有开发兼容流程重登、15:52:12 恢复释放，designer 重拍完整 320（24 态）；凭据/token/session 未输出/未落盘；首轮 320 未绑定 CUA 图归档 `docs-design-review/round2/archive-attempt1-win/`。**未实拍/限制**：真实数据 `hasMore=false` 无「加载更多」/`loadingMore` 真实路径（`loadMore()` no-op，单测覆盖）；loading/首屏错误/行内错误/重试/禁用未安全触发、未 INJECTED（仅单测覆盖）；超长值未注入；默认清单沿用基线无醒目只读声明（详情旧页保留）；raw 截图部分为模拟器缩放输出（390 301×650/320 365×648；逻辑视口/rect 以 systemInfo 为准）；不写成实测通过。
- **验收副本/恢复/保护**：验收副本 `.local/p13-wx-acceptance/project` 仅最小同步 docs 运行时 **4 文件**（t4：`pages/docs/index.js`/`index.wxml`/`index.wxss` + 新增 `utils/docs-display.js`；`pages/docs/index.json` 未改未同步；tests/fixture 不同步），t10 仅增量同步 `pages/docs/index.wxss`（`260402e6…` 32367B → `20b7f029…faaf8b5` 32402B）。当前 4 文件与 prototype `72b6e868` 逐字节相等：`index.js` 24700B `5810b92aee0aab66180384c4a0decfb15b40b2b2e5ddbe76a253c1aba0997fd5`、`index.wxml` 20775B `96951e1ce31be194d8dcf996862a73acf14595aa2d5a09d684c8b23195811a39`、`index.wxss` 32402B `20b7f029546108e206d5e523ba53b70251d8bc302292a789862ea37f8faaf8b5`、`utils/docs-display.js` 2030B `85d1b9f61b2847834910b2962a310d5f8fcff072b9454016463d2df4ec3444e3`。pre-state 备份 `.local/evidence/p13-wx/docs-integration/pre-state/apps/miniapp/pages/docs/`（旧 js `71ea3cd2…` 23846B LF、wxml `7c655f89…` 18902B LF+BOM、wxss `6d698097…` 18550B LF；helper pre 不存在）；恢复 pre 方法（本轮未恢复，保留新单据原型供用户查看）：复制三 pre 文件回验收副本 `pages/docs/` → 删除验收副本 `utils/docs-display.js` → 绝对路径 `simulator_refresh` → 核对三文件与 P13 `674cdfcd` docs 一致且其他保护不变（t4 report §5 / `docs-integration/pre-state/`；不 reset/不清库/不停服）。**保留未变**：AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`；`project.config.json` 901B `2f3b5a4d…32b65754`、`project.private.config.json` 843B `1827afb4…09e2d51`、`config.js` 9831B `1ed1f0b9…0e90dde`、`app.json` `98c7cb7b…d25d37a`、`app.js` `89c74658…`、`app.wxss` `a3403d42…`、`pages/docs/index.json` `dec094e3…`、`utils/docs-view.js` `afef7a85…`；8 个 TabBar PNG（tab-docs-active `03524161…` 等）；`miniprogram_npm` 466 文件/421,950B/tree `54aa6928…`；outbound 五文件（`index.js` 18489B `67dc2a4a…f06b6ca`、`index.json` 106B `a8aa924c…4fee522`、`index.wxml` 12010B `65ee4c8e…92d496b`、`index.wxss` 17327B `383c5d23…25b1789e0`、`utils/outbound-hybrid.js` 7515B `5f372e16…55ae6eeeaa`）；库存 4+helper（`index.js` 54227B `68292745…62b0d3`、`index.json` 106B `e1962371…7dc60`、`index.wxml` 31163B `295a766c…85ae`、`index.wxss` 62302B `46f70b38…c2a4`、`utils/stock-display.js` 6939B `9d66424b…0ca58`）。**4336 保护**：listener PID **34328**（node，启动 2026-12-20 17:41:51）、health HTTP 200 `{code:OK,status:ok,mode:local-development,database:mysql8}` 全程未变，未重启/停服/reset/清库/写业务/未共享或生产迁移。t5/t9/t10 收尾时验收副本已回 **390×844 / `pages/docs/index` 顶部 / 默认出库单清单 6 卡 3 组（4/1/1）「6 张出库单」/ scrollTop 0 / 无搜索·筛选·弹层·详情残留 / 已登录 / guard 已卸载**。**行尾/BOM**：prototype 工作树 js/wxml/wxss 为 CRLF（wxml 首行 BOM 去除），验收副本按 raw 复制（Git normalized oid = commit blob）；helper 为 LF。**外部并发**：root `master` `6c74d988` 系外部合并 `codex/review-rectification-r1`（author libin），非本批/未触碰/未 revert。
- **关闭条件核对 WX24-A…F**：全部满足并回填为 **PASS/CLOSED（本批单据页默认清单主视图正式原型范围，等待用户采用决定，待外部复核）**——A 用户选择/范围/单据自身关系与两模式（t1 `ee13e56a` + t2 规格 + t5/t9）；B 设计规格/原则迁移/各状态/字段数据/390×320/checklist（DOCS_VISUAL_* + t9 pass，F-01 经 t8/t10/t9 关闭）；C 实现/范围隔离/既有测试不变量/PA-01/NAV-01/outbound/库存采用页/筛选弹层/详情不回归 + 测试/preflight/build（t3+t8+t5）；D 验收副本快照/最小同步/恢复/配置/4336 保护 + 真实 DevTools 两视口实跑（t4+t10+t5+t9）；E 独立 verifier PASS（对象 `a6af0188`）+ 独立 designer round-2 pass（对象 `72b6e868`），F-01 closed；F 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-prototype.md`、收口报告 `.local/evidence/p13-wx/docs-close/close-report.md` 与六份 docs 回填（SPEC §21.7.1、`P13_WX_ACCEPTANCE` §26/§26.1、`DECISION_LOG` P13WX-48、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.37）。
- **关闭/待用户决定**：关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-prototype.md`；收口报告 `.local/evidence/p13-wx/docs-close/close-report.md`；报告/证据索引沿用 t2 设计规格 `visual-design-research/DOCS_VISUAL_*`、t3 `docs-impl/`、t4 `docs-integration/` + `docs-devtools/index.md`、t5 `docs-verify-report.md` + `docs-verify/`、t6/t9 `docs-design-review/review-report.md` + `round2/`、t8 `docs-impl/report.md` §7、t10 `docs-integration/r2-fix-report.md` + `docs-devtools/r2/`。**独立通过/关闭 ≠ 用户已采用；等待用户决定：是否采用本批单据页默认清单主视图正式原型作为「单据页清单主视图」视觉样板（或单据页整体视觉样板）；是否/何时将未重做的筛选弹层、`detailOpen` 出库单详情、入库单现有详情 `pages/inbound-detail/index` 等纳入后续统一；是否/怎样推广到我的等其他页面；是否接受 t5 残余 O-01…O-08 与 t9 AD-01/02/03、OBS-01/R-01…R-08；是否/何时将本批并入 P13 功能分支（须用户另行确认）。在用户明确决定前：不并入 `codex/P13-WX`、不合并 master、不推送/上传/发布/预览重建/共享或生产迁移；不跑完整 test/E2E/最终 L3；不代签真机/真实微信/HTTPS/D6/用户实际验收/全小程序整体视觉；不自动推广其他模块；R-02（发货页跨页只读排序/分组）等上批未关闭项保持原状态。**

#### 21.7.2 用户确认采用与并入 P13 功能分支（2026-12-22，单据页清单主视图视觉样板）

> 2026-12-22 用户通过选项确认：① 将单据页默认清单主视图正式原型（最终代码 `72b6e868b11584064b0bb1457ab06225fb381796`，prototype 最终 HEAD `50ef2e2e5a029e27b84bc9e1dd4e327b3e433ecc`）作为**「单据页清单主视图」视觉样板**（方向「按日归档 · 单据凭证」）；② **接受全部保留项**（AD-01 既有 Vant 搜索内容 40px、AD-02 卡高 +1/+3px 在 ±3 容差、AD-03 320 四筛选态 band 177/首屏仅露卡上部；OBS-01 390 第4卡露头 67 vs 预算74；R-01 加载/错误/加载更多/超长值未实拍未 INJECTED；R-02 超长值未注入；R-03 computedStyle 未独立复跑（rect+截图+t10 computed 旁证）；R-04 独立搜索仅腈纶主命中流；R-05 清单无醒目只读声明沿用；R-06 筛选弹层/detailOpen 出库详情/inbound-detail 旧 chrome 未重做（合同范围）；R-07 SPEC §B.4.4 参考片段旧写法、最终实现已补 `align-items: stretch;` + `width: 100%;` 两行；R-08 会话过期事件已透明记录；以及 t5 残余 O-01 low/O-02…O-08 info）；③ 下一步优先：**先统一单据页旧子视图：筛选弹层 `doc-sheet` / `detailOpen` 出库单详情 / `inbound-detail` 入库单详情**（按同一单据视觉语言另立后续批次）。本节是 §21.7.1“等待用户采用决定”的确认与后续动作，不改 §21.1–§21.6 合同原文与 §21.7.1 关闭记录；WX24-A…F 保持 PASS/CLOSED（仅本批单据页默认清单主视图正式原型范围）。

- **并入结果（仅 P13 功能分支，非 master）**：在 `.local/p13-wx-work`（`codex/P13-WX`）执行 `git merge --no-ff codex/p13-wx-visual-docs`，merge commit **`c2d67f602d3bbe87d01715c4c5b6c72f82c6e8e7`**（parents `674cdfcd166af8eea06d3bdc66a87ccfd5cadc1b` + `50ef2e2e5a029e27b84bc9e1dd4e327b3e433ecc`；tree `b46600181be5d6c57083e9b11d1d870520a53065` 与 prototype 最终 HEAD 完全相同；后续 docs-only 采纳记录提交跟随）。最终原型代码 SHA 仍 **`72b6e868…`**（父 a6af0188；t8 F-01 修复仅 docs index.wxss 2+/2−；中间 403ff4be 弃用）；无新增/修改代码或测试；用户本地 ` M apps/miniapp/project.config.json` 保留未动（SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`）。**未合并 master（root master 当前 `6c74d988`，系 11:31:30 外部并发合并 `codex/review-rectification-r1`（author libin），非本批改动、未触碰/未 revert）、未 push、未发布/上传/预览重建。**
- **范围**：仅**单据页默认清单主视图（`!detailOpen`；出库单/入库单两模式）**视觉样板；筛选弹层 `doc-sheet`、`detailOpen` 出库单详情、`inbound-detail` 入库单详情等旧视图未视觉重做、保持旧 chrome 并已回归；不写成整个单据页/全小程序视觉验收或采购/整体视觉通过；不直接推广「我的」等其他页面；后续先行统一单据页旧子视图，其他模块按各自业务关系另立。
- **验证依据**：t5 独立功能验证（verifier，对象 a6af0188）**PASS，无 must-fix**（残余 O-01 low/O-02…O-08 info；定向14文件235/235、显式36文件436/436、preflight50.485s、build148.762s、独立变异15/15、逐卡投影重建0 fail、45 measure 0 violations、保护29文件全等）；**t8 F-01 CSS 修复（72b6e868，仅 wxss 2+/2−）后**：t10 integrator r2 真实 DevTools 27态/54 PNG、audit 251/251（390 计划/实发/入库两卡/搜索8行第二列右缘全 363，同卡差48→0、入库差24→0；320全293；卡高/首屏/底部/旧子视图与r1等值）；t9 designer 独立 r2 **PASS，must-fix 0，F-01 resolved/closed**（49态/98 PNG、checks 418项377 pass/0 fail/41 info、35真实tap全ok、49态no-h-scroll all pass；**t5 功能验证对象为 a6af0188，最终 72b6e868 仅两行 v2 CSS，WXML/JS/helper/tests 零diff；t5 未在最终 SHA 重新跑全量；t8最终tree实现者自检 235/235、436/436、preflight43.391s、build83.368s、变异13/13 + t10/t9 DevTools复核闭合**；口径如实，不写成 t5 在 72b6e868 重跑功能全量）；t6 r1 needs_revision（F-01 high）→ t8 修复 → t9 round2 pass；关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-prototype.md`；采用记录 `.local/evidence/p13-wx/docs-close/adoption-record.md`。
- **用户接受的保留项**：AD-01/02/03、OBS-01、R-01…R-08、O-01…O-08 如报告所记；会话过期事件（t9 320第15态后 `/pages/login/index?reason=expired`，4336 health200、非产品缺陷；integrator 既有开发兼容重登并释放，designer 重拍完整320；凭据/token/session 未输出/未落盘；证据 `docs-integration/t9-session-recovery.md`、`round2/archive-attempt1-win/`）。
- **验收副本/保护**：验收副本 `.local/p13-wx-acceptance/project` 仍保留最终 72b6e868 docs 运行时四文件（index.js 24700B `5810b92a…`、wxml 20775B `96951e1c…`、wxss 32402B `20b7f029…faaf8b5`、utils/docs-display.js 2030B `85d1b9f6…`，与并入后 P13 代码内容/blob 一致）；outbound 五文件、库存四文件+helper、配置三件套/app.*/8图标/npm466/4336 PID34328 health200 未变；结束 390×844 单据页顶部默认出库 6 卡 3 组/已登录/无残留/guard 卸载。恢复生产版方法见 closure。
- **未关闭/边界**：R-02（发货页跨页只读排序/分组）仍 OPEN，与本批无关；筛选弹层/详情/入库详情旧视图未重做，后续先行统一；不授权 master 合并、push、上传体验版、发布、预览重建、共享/生产迁移、完整 E2E、最终 L3；不代签真机/真实微信/HTTPS/D6；后续「我的」等模块另立合同/团队。

## 22. P13-WX 单据页旧子视图统一正式原型批合同（2026-12-22，用户选择先统一旧子视图）

> 依据：用户 2026-12-22 在单据页清单主视图采用确认中选择 **「先统一单据页旧子视图：筛选弹层 `doc-sheet` / `detailOpen` 出库单详情 / `inbound-detail` 入库单详情」**；采用/选择记录 `.local/evidence/p13-wx/docs-close/adoption-record.md`；上批关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-prototype.md`；上批合同/回填 `P13_WX_SPEC` §21（含 §21.7.2 用户确认）、`P13_WX_ACCEPTANCE` §26（含 §26.2）、`DECISION_LOG` P13WX-49、`TEAM_TEST_GOVERNANCE` §31.38。台账：`P13_WX_ACCEPTANCE` §27 / WX-25；`DECISION_LOG` P13WX-50；`TEAM_TEST_GOVERNANCE` §31.39。**本合同登记在独立 prototype 分支 `codex/p13-wx-docs-subviews` 的 worktree `.local/p13-wx-docs-subviews-work`（从 P13 `codex/P13-WX` HEAD `0166ee97a2ec0ef609b19cf6bb1285f083306321` 新建；基线 `0166ee97`），仅 docs-only 提交，不改变 P13 主分支/主 worktree。合同登记时本批全部 OPEN/进行中；统一方向延续已采用单据视觉语言「按日归档 · 单据凭证」，具体子视图设计由 design-lead 只读调研后规格化；本批独立于已采用的发货页 C+A 样板、库存页整体样板与单据清单主视图采用结论，不自动推广到其他模块。**

### 22.1 背景与用户选择（2026-12-22）

- **已采用范围（只读事实）**：
  - **发货页 C+A（仅发货页视觉样板）**：正式原型代码 `52b40467daea2796601cfbf2750161d71ba74d93`，merge `d0d1a501fd5d03c56690601fac24c7b839d3c0f6` 并入 P13 功能分支 `codex/P13-WX`；仅适用于 `pages/outbound`，不推广其他页面。
  - **库存页整体（实际库存主视图 v2 + 库存明细 + 按标签找货弹层/标签结果/账面核对/未知项 + 条码资料 tab）**：实际库存默认列表主视图代码 `e0a43aff468153872aadbef76997935dfc986190`（merge `d2aea2ff`）；其余子视图统一代码 `99df1f4376435326cfa00624b6675c95349d8821`（merge `97806846`）；视觉语言「双层库存账 · 分列核对」仅适用于库存页，不推广单据页。
  - **单据页清单主视图（仅「单据页清单主视图」视觉样板）**：默认清单主视图（`!detailOpen`，出库单/入库单两模式）正式原型代码 `72b6e868b11584064b0bb1457ab06225fb381796`（prototype 最终 HEAD `50ef2e2e`），以 merge `c2d67f602d3bbe87d01715c4c5b6c72f82c6e8e7` 并入 `codex/P13-WX`，采纳记录 docs-only 提交 `0166ee97a2ec0ef609b19cf6bb1285f083306321`（P13 当前 HEAD）；方向「按日归档 · 单据凭证」，用户接受全部保留项（AD-01/02/03、OBS-01、R-01…R-08、t5 O-01…O-08）。采用仅覆盖默认清单主视图，不等于整个单据页/全小程序视觉验收。
- **上批未重做部分（本批对象）**：WX-24 关闭记录与用户采用记录均明确：筛选弹层 `doc-sheet`、`detailOpen` 出库单详情、`pages/inbound-detail/index` 入库单详情仍为旧 chrome（旧样式/旧结构），上批仅回归确认未破坏；用户接受项 R-06 亦记录此边界。与已采用主视图「按日归档 · 单据凭证」协调统一需后续另批，本批即该后续批次。
- **用户选择（2026-12-22，选项）**：下一步优先**先统一单据页旧子视图：筛选弹层 `doc-sheet` / `detailOpen` 出库单详情 / `inbound-detail` 入库单详情**——按同一单据视觉语言（已采用的「按日归档 · 单据凭证」）另立后续正式原型，让整个单据页风格一致。这是独立新批次（`codex/p13-wx-docs-subviews`，从 P13 HEAD `0166ee97` 新建），不自动改变已采用的主视图/outbound/库存采用结论，不推广其他模块。
- **可迁移的只是单据自身语言**：延续已采用单据清单主视图的视觉语言（白卡/主色克制、仅生效浅蓝条件带、右对齐 tabular 数字原文保真、单号/状态/条目/日期独立、只读说明、token-only 作用域隔离等），按**各子视图自身业务关系**适配；**不照搬发货车头/车牌/同车 chip/同车 N 单/收货方子组/同收货方/按车次/`working→pending→confirmed→other` 任务优先级/作业状态两轴/计划量包吨双列**，**也不机械套库存**「双层库存账」/按包吨聚合层 vs 按件重实桶层两层账卡/货主×商品容器/库存概览/按标签找货弹层/账面核对/明细入口；不硬造阶段轨、任务计数、不存在的合计或单据关系。

### 22.2 范围与不做项（有限范围）

- **允许改动（仅 prototype 分支/worktree）**：
  - `apps/miniapp/pages/docs/index.wxml`、`index.wxss`、`index.js`（仅 `doc-sheet` 筛选弹层与 `detailOpen` 出库单详情相关呈现所需必要范围；`index.json` 如无必要不改；清单主视图 `!detailOpen` 默认列表的视觉/行为/几何不改）；
  - `apps/miniapp/pages/inbound-detail/index.wxml`、`index.wxss`、`index.js`（仅入库单详情页呈现统一所需必要范围；`index.json` 如无必要不改）；
  - 新增**本批专用只读显示投影 helper** `apps/miniapp/utils/docs-subviews-display.js`（独立新文件，纯函数；**不改写既有 `utils/docs-view.js` 与 `utils/docs-display.js` 语义**；如确需扩展 `docs-display.js` 或改现有共享模块，先消息 lead 并在合同补充，不得擅自扩范围；不改 `present.js`、`api.js`、`errors.js`、`events.js`、`request-sequence.js`、`recent.js` 等共享模块）；
  - `apps/miniapp/tests/` 下新增/必要更新的测试（新 `tests/docs-subviews.test.cjs` 等；既有测试必要精确更新须逐条列明，不得删除/放宽/加 retries/fixme/固定 sleep/放宽阈值）。
- **本批视觉统一对象（真实 WXML/WXSS/JS，非静态 HTML）**：
  1. **docs 页筛选弹层 `doc-sheet`**（`van-popup custom-class="doc-filter-popup"` 内 `.doc-sheet`；`filterOpen`、`openFilter`/`closeFilter`；草稿 `draft` 货主/仓库/单据状态/日期类型 picker（`ownerPickerLabels`/`warehousePickerLabels`/`statusPickerLabels`/`dateFieldLabels`、`draftOwnerChanged`/`draftWarehouseChanged`/`draftStatusChanged`/`draftDateFieldChanged`）、起始/截止日期 `draftDateFromChanged`/`draftDateToChanged`、`today`、`clearDraftDates`“清空日期”、`dateError`/`revealDateError` 滚动定位 `filterScrollIntoView`→`#doc-date-error`、`updateDraft`、筛选提示“起止日期可单独填写，按所选日期类型筛选。”、底部 `resetDraft`“重置条件”（`btn-outline btn-grow`）/`applyFilter`“查看结果”（`btn-primary btn-grow`，`dateError` 时 `is-disabled`）、`safe-bottom-pad`；旧 chrome 统一到单据视觉语言；保留全部 handlers/字段/校验/状态机/文案/滚动逻辑/触控/空错等）；
  2. **docs 页 `detailOpen` 出库单详情**（`openOutboundDetail`/`closeOutboundDetail`/`loadDetail`/`retryDetail`；导航 `doc-detail-nav`/`doc-detail-back`“返回单据”/标题“出库单详情”；加载“正在加载单据详情”、初始错误 state-card+重试、行内错误 `inline-error`+重试、`detailWorkListWarning` 提示“本趟作业记录暂不可读，现场已记与确认实发先显示待确认；下拉可重试。”；头部 `doc-detail-head`：`detail.titleRaw` 车号标题、`detail.statusLabel`/`statusPillTone`、收货方 `detail.customerName`、货主 `detail.ownerName`、仓库 `detail.warehouseName`、指标“计划包数/计划吨位”（`detail.metrics.plan.packagesText`/`weightText`）、单号 `detail.orderNo` 独立 + `toggleDetailDates`“单据日期”展开（计划日期 `planDateText`/出库业务日期 `businessDateText`/建单时间 `createdDateText`）；明细头“出库明细”`detailCountText`/`detailHasQuery` 时“查看全单”`clearDetailQuery`/搜索开关 `toggleDetailSearch`/`detailSearchOpen` + `van-search` 占位“在本单查品名、型号、合同或批号” `maxlength=80` `detailQueryChanged`/`detailSearchNow`/`clearDetailQuery`；空原行“该单据没有可显示的原行明细。”/无命中“本单没有匹配的商品行”+“清除搜索词”；行卡 `doc-line`：`lineNo`、名称/型号/元信息 `*Segments` 命中高亮 `doc-mark`、折叠 `quantitySummary`、`toggleDetailLine`/`data-key` 展开：计划 `metrics.plan.displayText`、本趟现场已记 `metrics.registered.displayText`、`metrics.actual.label`/`displayText`（实发口径按既有投影标签）、计量方式 `measureModeLabel`、批号 `batchNoText`、等级 `gradeText`、备注 `memoText`；`applyDetailLineView`；只读说明 `doc-readonly-note`“只读查看 · 不修改单据，实发确认与库存扣减仅在网页端完成”；旧 chrome 统一，保留全部 handlers/请求/数据/文案语义）；
  3. **`pages/inbound-detail` 入库单详情**（从入库卡片/命中行 `openCard`/`openHit`→`navigateInbound(id, lineNo, searched)` 进入的独立页面：`onLoad(options)` 解析 `id`/`line`/`q`（`safeDecode`、`slice(0,80)`、`searchOpen=Boolean(q)`、缺 id 时既有错误“缺少入库单引用，请返回单据列表重新进入”）、`onUnload` 使 gate 失效、`onPullDownRefresh`、`retry`、`toggleDates`、`toggleSearch`、`lineQueryChanged`、`lineSearchNow`、`clearLineQuery`、`toggleLine`、`toggleWeights`、`scrollToLine`、`applyLineView`、`load()`（`api.getInbound(id,{taskKey:'inbound-detail'})`、`createRequestGate`、`recordRecent`、`isCancelled` 既有语义）；加载“正在加载入库单详情”、初始错误 state-card+重试、`van-empty`“没有可显示的入库单详情”、行内错误+重试；头部 `idoc-head`：`receipt.titleRaw`（货主标题）、状态胶囊 `receipt.statusLabel`/`statusPillTone`、仓库 `receipt.warehouseName`、指标 `receipt.packagesLabel`/`packagesText` 与 `receipt.weightLabel`/`weightText`（按实际 label：入库/确认入库等）、`receipt.receiptNo` 独立 + `toggleDates`“单据日期”展开（入库业务日期 `businessDateText`/登记时间 `createdDateText`/单据类型 `billTypeText`/车号 `vehicleNoText`/送货单号 `deliveryNoText`/柜号 `containerNoText` 仅非“—”时/备注 `memoText`）；明细头“入库明细”`lineCountText`/`hasQuery` 时“查看全单”/搜索开关 `searchOpen` + `van-search` 占位“在本单查品名、型号、批号或等级” `maxlength=80`；空原行“该入库单没有可显示的原行明细。”/无命中“本单没有匹配的商品行”+“清除搜索词”；行卡 `idoc-line`：`lineNo`、名称/型号/元信息 `*Segments` 高亮 `idoc-mark`、`toggleLine`/`data-key` 展开（`receipt.quantityLabel` + `item.displayText`、计量方式 `measureModeLabel`、批号/等级 `batchNoText`/`gradeText`、按件重时“逐包件重（N 包）”chips `pieceWeights[].shown/text`、无则“未记录逐包件重”、`hasMoreWeights` 时 `toggleWeights`/`weightsToggleText`、备注 `memoText`）；只读说明“只读查看 · 不在小程序创建、修改或确认入库”；返回沿用既有 `navigateBack` 与列表恢复语义；旧 chrome 统一；保留页面行为/数据/导航/返回/错误加载等按实际源码）；
  4. **跨子视图一致性的必要外壳/返回/说明/状态呈现**：仅限三块子视图内为统一性所需的页头/返回、标题与凭证头、分组与分隔、账行/条目节奏、数字排印、只读说明与空/错/加载/重试/无效态共用呈现；不改原生 navigationBar/tabBar、不改页面跳转关系、不改 handlers/请求/状态机/文案语义。
- **已采用且不在视觉重做范围、但必须不回归**：
  - **单据清单主视图 `docs-list-v2`**（`!detailOpen` 出库单/入库单两模式卡片/日期分组头/搜索/命中高亮/筛选入口/仅生效 chips/结果摘要/空错加载/加载更多/列表尾/几何与 72b6e868 两行 F-01 修复）：完全不改其视觉/行为/几何，仅共享 token 可复用；新增子视图样式必须作用域隔离，不得泄漏到 `docs-list-v2`；清单页筛选入口 `doc-filter-trigger`/`filterCount`/chips/`removeChip`/`clearAll` 仍调用既有逻辑（`doc-sheet` 内部视觉可改，但所有字段/控件/handlers/校验保持）；`docs-list-v2` 由 designer 独立对照基线复核未回归。
  - **outbound 已采用页**（`pages/outbound/index.{js,wxml,wxss,json}`、`utils/outbound-hybrid.js`）与**库存页整体采用版**（`pages/stock/index.{js,wxml,wxss,json}`、`utils/stock-display.js`）文件/内容/运行时零改动；其他页面（mine 等）、`app.json`/`app.wxss`/`app.js`/`assets`/`config.js`/`project*.json`/`miniprogram_npm`/Vant、API/后端/契约/DB/迁移/依赖/主题零改动。
- **必须保留的业务/数据不变量**：
  - **只读、无业务写**：三块子视图只读 GET/既有请求，无任何新增写按钮/写请求/写链/新自动查询/新接口参数；不修改单据、不创建/修改/确认入库；实发确认与库存扣减仅在网页端；只读说明原文保留；不写业务库、不 reset、不写业务数据。
  - **筛选弹层状态机**：`openFilter` 拷贝已应用 `filters` 为 `draft`、清 `dateError`；草稿改动只写 `draft`（不改变列表/摘要/请求，不进入 chips）；`validateDateRange` 日期校验规则、`dateError` 文案与 `revealDateError` 滚动定位（`#doc-date-error`/`filterScrollIntoView`）保留；`clearDraftDates`、`resetDraft`（只重置草稿）、`closeFilter`（关闭不改已应用）、`applyFilter`（非法日期只置错误不提交；否则 `draft` 定型 `filters`、`chips=buildChips(mode,filters)`、`filterCount`、关弹层并 `load(true)`）语义不变；字段选项/状态选项/日期类型默认 `business`/请求参数构造 `buildListParams` 不变；货主只显示名称不展示编码。
  - **出库单详情数据/状态**：所有真实数据/数量/实发/条目/只读语义/搜索/日期筛选/错误加载/返回保留；`detail.plan/registered/actual/quantitySummary` 等文字/标签/数值/精度/单位原文保真，不重算/不四舍五入/不重排小数位/不 Number()/toFixed()/不编造实发或合计/不丢行/不串单；`detailLines`/`detailVisibleCount`/`detailTotalCount`/`detailCountText` 与筛选/展开折叠/`applyDetailLineView` 既有语义不变；`detailSearchOpen`/`detailQuery`/`detailQueryChanged`/`detailSearchNow`/`clearDetailQuery`/`detailHasQuery` 不改匹配字段与逻辑；`loadDetail` 请求参数/顺序/gate/取消/错误恢复不变；`detailError`/`detailLoading`/`retryDetail`/`detailWorkListWarning`/空态/无命中保留。
  - **入库单详情数据/导航**：`receipt` 全部字段/行/数量/件重/批号/等级/备注/日期/柜号显示条件/空态无命中保留；`getInbound` 请求参数（`id`、`taskKey:'inbound-detail'`）、顺序、gate/取消、`recordRecent`、`onPullDownRefresh`、`retry` 不变；搜索（`lineQueryChanged`/`lineSearchNow`/`clearLineQuery`/`hasQuery`/`searchOpen`）、展开折叠（`toggleLine`/`_expandedKeys`/`_collapsedKeys`）、件重展开（`toggleWeights`/`weightPreviewCount=8`/`_weightsExpanded`/`hasMoreWeights`/`weightsToggleText`）、`applyLineView`/`scrollToLine`/`targetLineNo` 既有语义不变；`navigateInbound` 跳转参数（`id`/`line`/`q`）与 `navigateBack` 返回及列表态恢复不变；不重算/不编造/不合计/不丢行/不丢件重/不串单。
  - **全部现有 handlers/请求/API 参数/顺序/文案语义保留**：不删除/不改名导致 WXML 绑定失效；不改 `data-*`/`wx:key`/`wx:for-item` 等绑定语义；保留 `doc-readonly-note` 与入库只读说明原文；保留既有空/错/加载/重试/禁用/无效态文案。
  - **PA-01 / NAV-01**：弹层动作行保持既有 `btn-grow`/等价已证明宽度方案（若使用 `van-button` 则保持真实 `block` + `custom-style="width: 100% !important; min-width: 0 !important;"` 或既有等价做法；Vant 内部实际可点 `.van-button` rect 不重叠/不越界/文字完整/高 ≥44）；其余按钮形态/宽度方案不弱化；原生 navigationBar 标题区与底部四主 Tab（发货/库存/单据/我的）图标/中文标签/顺序/选中高亮/安全区不变。
  - **不回归**：`docs-list-v2`、outbound、库存采用页、PA-01/NAV-01、其他页面、`app.*`/assets/config/主题/依赖/API/后端/契约/DB；不改已采用 outbound/库存/单据清单文档原文（历史只增不改）。
- **技术栈与样式约束**：原生 WXML/WXSS/JS；仅用现有 `@vant/weapp` 1.11.7 既有组件（不改 Vant 源码/`miniprogram_npm`、不新增依赖）；颜色/间距/圆角/字号只用既有 `app.wxss` theme tokens 或既有页面类；不引新 UI 库/字体/主题/新裸色值/新阴影/新渐变；`app.wxss`/`app.json`/`app.js`/`assets`/`config.js`/`project*.json` 不改；原生 navigationBar/tabBar 保留。
- **不做**：不视觉重做清单主视图 `docs-list-v2`、outbound、库存采用页、我的等其他页面；不改 API/后端/契约/数据库/迁移/权限/依赖/主题/配置/业务规则/写链；不做新业务能力（不加筛选字段/匹配字段/新查询/新接口/新参数/新展示业务值）；不跑完整 `npm test`、完整或定向 E2E、最终 L3；不合并 master/P13 主分支、不推送、不上传/发布/预览重建、不共享或生产迁移；不暂存/提交/还原用户配置（主 P13 worktree `.local/p13-wx-work` 既有用户本地 `M apps/miniapp/project.config.json`，SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`，绝不触碰）。

### 22.3 单据子视图业务/设计合同（由 design-lead 只读调研后规格化）

1. **design-lead 先行只读研究与设计规格**：必须先只读核对现行 `apps/miniapp/pages/docs/index.{js,wxml,wxss}`、`apps/miniapp/pages/inbound-detail/index.{js,wxml,wxss}`、既有只读投影 `utils/docs-view.js`/`utils/docs-display.js`、上批单据设计规格（`.local/evidence/p13-wx/visual-design-research/DOCS_VISUAL_{RELATIONSHIPS,SPEC,DECISIONS}.md`）与真实只读数据（只读，不写库），逐项梳理 `doc-sheet`、`detailOpen` 出库单详情、`inbound-detail` 的真实信息结构、业务关系与旧 chrome 残留，产出**本批单据旧子视图统一设计规格**（落 `.local/evidence/p13-wx/docs-subviews-design/` 或由 lead 任务约定路径，如 `DOCS_SUBVIEWS_{RELATIONSHIPS,SPEC,DECISIONS}.md`），作为实现唯一设计依据；规格须先于实现交付。
2. **统一的是单据视觉语言，不是机械套壳**：以已采用单据清单主视图「按日归档 · 单据凭证」为基线语言（白卡/主色克制、凭证头身份/状态/单号、层级与密度、仅生效浅蓝条件带、右对齐 tabular 数字原文保真、条件/状态多编码、只读说明、token-only、触控与 320 可读性、作用域隔离），按三块子视图各自业务关系迁移；逐条评估上批单据设计原则/决定（如 P1 真实业务容器/分组锚点、P2 不硬造阶段轨/计数、P3 单一筛选入口+仅生效条件带、P4 数字原文切片右对齐、P5 状态/口径多编码、P6 单号与条目独立、P7 token-only 作用域隔离；§21.7.1 的适配结论与 AD/OBS/R 边界）在弹层/出库详情/入库详情中的适用方式，可对不适用项给出不采用理由（例如列表的日期归档组头/结果摘要不机械搬进单张单据详情或条件弹层），但不得违反本合同不变量；**不得照搬发货车头/同车/收货方子组/按车次/任务优先级/作业状态/包吨双列，也不机械套库存双层账/两层账卡/货主×商品容器/按标签找货/账面核对/明细入口**，不在子视图硬造阶段轨、任务计数、单号/行数外的不存在计数、合计或换算。
3. **分视图设计要点（设计规格须逐项覆盖并给出 390×844 / 320×568 布局与验收 checklist）**：
   - **筛选弹层 `doc-sheet`**：作为单据条件区延续凭证语言——弹层标题“筛选{{modeTitle}}”/关闭 `closeFilter`、字段分区与层级（货主/仓库范围、单据状态、日期类型、起止日期）、picker 触发区（选中值/未选占位/箭头）层级与 ≥44 触控、日期错误 `dateError` 的可读呈现与滚动定位可见性（`#doc-date-error`）、清空日期/提示的层级、底部“重置条件”（描边）/“查看结果”（主色，`dateError` 禁用态）主次与 `safe-bottom-pad` 安全区、滚动体 `doc-sheet-body` 在 390/320 不遮挡错误/按钮；仅统一呈现，草稿/已应用/应用/重置/取消/日期校验/滚动定位逻辑与文案保留；不改清单页筛选入口与 chips 的既有行为/视觉（除共享 token 外）。
   - **出库单详情 `detailOpen`**：作为单张出库凭证——顶部返回导航（返回单据/标题）与凭证头（车号标题、状态胶囊、收货方、货主/仓库范围、计划包数/计划吨位大数字条目、单号 `orderNo` 独立成行与“单据日期”展开的计划日期/出库业务日期/建单时间）；明细区（“出库明细”+计数+查看全单+搜索开关/搜索框）；行卡（行号、名称/型号/元信息及命中高亮、折叠摘要 `quantitySummary`、展开后的计划/本趟现场已记/实发 label+`displayText` 行、计量方式/批号/等级/备注）；空原行/无命中+清除/加载/初始错误+重试/行内错误+重试/`detailWorkListWarning` 提示/只读说明；各数量口径保持既有投影与显示条件，不重算、不编造合计/实发、不合并不同口径；不把列表的日期归档组头/卡片形态机械照搬，按详情自身信息层级重新组织但语言一致。
   - **入库单详情 `pages/inbound-detail`**：作为独立入库凭证页——凭证头（货主标题 `titleRaw`、状态胶囊、仓库、`packagesLabel`/`weightLabel` 指标、`receiptNo` 独立与“单据日期”展开的入库业务日期/登记时间/单据类型/车号/送货单号/柜号按既有条件/备注）；明细区（“入库明细”+`lineCountText`+查看全单+搜索开关/搜索框）；行卡（行号、名称/型号/元信息及命中高亮、展开后的 `quantityLabel`+`displayText`、计量方式、批号/等级、按件重“逐包件重（N 包）”chips 与展开/收起 `toggleWeights`/“未记录逐包件重”、备注）；空原行/无命中+清除/加载/初始错误+重试/行内错误+重试/只读说明“只读查看 · 不在小程序创建、修改或确认入库”；返回沿用既有 `navigateBack`；390/320 可读、长行/多件重 chips 换行不截断关键值；不重算/不丢件重/不丢行/不编造合计。
   - **跨子视图一致**：三块子视图的标题/返回/凭证头/账行/状态胶囊/空错加载/重试/只读说明的措辞形态、间距节奏、触控与底部留白两视口实测；与 `docs-list-v2` 视觉协调但**不改清单主视图**；不改变原生 navigationBar/四主 Tab。
4. **数据/状态保真边界**：所有单据数值/标签/计数/实发/入库/件重/件数/备注等显示直接取自现有服务端字段或既有只读投影；若为视觉拆分数字/单位或行结构新增只读纯函数投影（`utils/docs-subviews-display.js`），必须只做字符串切片/展示投影，不改业务值、不 Number()/toFixed()/四舍五入/重排小数位/改单位/加千分位/重算/合计，解析失败回退原文，不 mutate，并配纯函数单测；不改 `docs-view.js`/`docs-display.js` 既有语义（如需扩展 `docs-display.js` 先 lead 批准并在合同补充）。
5. **实现/测试边界**：实现只改 `pages/docs/index.{wxml,wxss,js}`（仅 `doc-sheet`/`detailOpen` 相关）、`pages/inbound-detail/index.{wxml,wxss,js}`、必要的新只读 helper `utils/docs-subviews-display.js`、`apps/miniapp/tests/`；不改其他子视图/页面/共享 utils/配置/全局样式；新样式建议以明确作用域类（如 `.docs-subviews`/弹层独立 class/`idoc-v2`）隔离并列出未包裹区域，保证 `docs-list-v2` 不回归，由 verifier/designer 复核；保留全部既有 handlers、绑定、类名语义、状态机与文案语义（视觉容器/包装类可新增，但不得破坏绑定与原义）；对公开可点控件做真实触控量测。

### 22.4 测试、预检、构建与真实 DevTools 合同

- **定向测试**（仅 `apps/miniapp/tests/`，不跑完整 `npm run test`/E2E/最终 L3）：
  - 如新增只读显示投影 helper：纯函数单测覆盖原文保真（不 Number/toFixed/不重算/不四舍五入/不改单位/不加千分位/不加总不合计）、数字/单位切片逐项等价原文、实发/计划/入库/确认入库语义不混、缺字段/兜底/解析失败回退原文、不 mutate；无 `wx`/网络/存储依赖。
  - 结构/静态测试：`doc-sheet` 关键结构/绑定/类语义/handlers 保留（标题/关闭/字段/日期错误/清空日期/提示/重置/查看结果/安全区、`filterScrollIntoView` 等）；`detailOpen` 出库详情关键结构/绑定/类语义/handlers 保留（导航返回、凭证头字段、指标、单号/单据日期展开、明细头/计数/查看全单/搜索、行卡/展开字段、空/无命中/错误/重试/警告/只读说明）；`inbound-detail` 关键结构/绑定/类语义/handlers 保留（头部/状态/仓库/指标/单号/日期展开字段/明细头/搜索/行卡展开/逐包件重/只读说明/空错加载）；`docs-list-v2` 主视图结构/样式/绑定不回归；PA-01（`btn-grow` 及任何 `van-button block/custom-style` 精确计数）、NAV-01 图标、outbound/库存采用页文件不回归；无新裸色/新库/新主题/新渐变/重阴影；无新写请求/写入口；新增样式不泄漏到清单主视图；清单主视图文件/切片零改动或逐字节等价。
  - 行为/状态回归：现有 `s2-docs.test.cjs`、`docs-visual.test.cjs`、`docs-display.test.cjs`、`pa-fixes.test.cjs`、`structure.test.cjs`、`tabbar-icons.test.cjs`、`pages-smoke.test.cjs`、`r6-detail.test.cjs`、`outbound-hybrid.test.cjs`、`stock-visual.test.cjs`、`stock-subviews.test.cjs` 等保持通过；新增测试针对本批新视觉/新投影的断言必须在基线 `0166ee97` 必败（red，列失败断言/计数）→实现后通过（green）；既有测试不得删除/放宽/加 retries/fixme/固定 sleep/放宽阈值，必要精确更新须逐条列明；变异敏感性（由设计规格与实现报告列明，例如：草稿直接改已应用/入 chips、applyFilter 不校验日期、resetDraft 清已应用、弹层关闭丢已应用、日期错误不滚动定位、plan/registered/actual 混算或重算/编造合计、实发显示条件被改、行搜索匹配字段/高亮/折叠改动、丢行/丢备注/丢批号等级、入库件重截断/丢件重/改 preview count、改 `getInbound` 参数或 taskKey、改返回/列表恢复、写请求/新接口、改 `docs-list-v2`/outbound/库存采用页、新裸色或新库、样式泄漏等）逐项被测试拦截，不写永真断言。
  - 运行命令：`apps/miniapp/tests` **显式文件清单的定向全量**（如 `node --test apps/miniapp/tests/*.test.cjs` 或逐个列明；登记时基线为 36 个 `.test.cjs` 文件、上批记录 436 项，仅作基线，**不是**仓库根 `npm run test`）；定向 `s2-docs.test.cjs`、`docs-visual.test.cjs`、`docs-display.test.cjs`、`pa-fixes.test.cjs`、`structure.test.cjs`、`tabbar-icons.test.cjs`、`pages-smoke.test.cjs`、`r6-detail.test.cjs`、`outbound-hybrid.test.cjs`、`stock-visual.test.cjs`、`stock-subviews.test.cjs` 及本批新增测试；`npm run check:preflight`；`npm run build`；`git diff --check`。记录命令、原始 pass/fail/skipped、exit、耗时、日志路径与 SHA；preflight/build 结果如实记录。**不跑**完整 `npm run test`、完整/定向 E2E、最终 L3；不把未运行写成通过，不把 L2/原型验证当 L3/可合并。
- **真实 DevTools 运行证据（390×844 / iPhone 12/13 (Pro)，windowHeight 671；自定义 `P13-WX 320x568`，windowHeight 446；非静态 HTML/研究原型）**：
  - 环境：实际验收副本 `.local/p13-wx-acceptance/project` + API base `http://127.0.0.1:4336/api/v1` + AppID `wx539425b4fa0aacac` + DevTools 真实运行（模拟器逻辑视口以 systemInfo 为准；原始模拟器 PNG 为窗口缩放输出时须注明并保留整窗/状态 JSON）；合成/注入状态必须标 `INJECTED`/`SYNTHETIC`；不写业务库、不 reset、不清库、不停服、不重启 4336；只读 GET；不新增自动查询；不改业务数据。
  - 两视口实际运行并取证（以真实只读数据为准，量测如实记录，不预设条数/数值；状态按实际安全触发，以下列全部为合同要求）：
    - **筛选弹层 `doc-sheet`**：由清单页 `doc-filter-trigger` 真实打开弹层（标题“筛选{{modeTitle}}”、关闭、货主/仓库/单据状态/日期类型 picker、起止日期、清空日期、提示、底部“重置条件”/“查看结果”与安全区）；草稿选择（真实 picker 或真实绑定 `draft*Changed` handler 并注明）→弹层外列表/摘要/请求不变、草稿不入 chips；`dateError` 非法日期范围触发与 `revealDateError` 滚动定位/错误可见（按实际可安全驱动，否则受控注入标 `INJECTED`）；`clearDraftDates`/`resetDraft` 只重置草稿、`closeFilter` 不改已应用、`applyFilter` 校验后关闭并更新 `filters`/`chips`/`filterCount`/请求/结果/摘要、`form` 合法日期应用；两视口内部可点控件 rect（picker 触发、关闭、清空日期、动作按钮内部实际元素 ≥44）、无重叠/越界/横溢、错误与动作不被遮挡、底部安全区。
    - **`detailOpen` 出库单详情**：由出库单卡/命中行真实进入（`openOutboundDetail`）→ 加载/凭证头（车号标题/状态胶囊/收货方/货主/仓库/计划包数/计划吨位/单号/“单据日期”展开计划日期/出库业务日期/建单时间）；明细头“出库明细”+计数；真实开关搜索 `toggleDetailSearch`、查询/清除 `detailQueryChanged`/`detailSearchNow`/`clearDetailQuery`（真实输入或真实绑定 handler 如实注明）、命中高亮/无命中“本单没有匹配的商品行”+“清除搜索词”/“查看全单”；真实展开/折叠行 `toggleDetailLine`（计划/本趟现场已记/实发 label+displayText、计量方式、批号、等级、备注）、折叠摘要 `quantitySummary`、`applyDetailLineView` 定位；真实 tap 返回“返回单据”→ 列表恢复（出库单模式/滚动/状态）；加载、初始错误+重试、行内错误+重试、`detailWorkListWarning` 提示、空原行按实际安全触发或受控注入（标 `INJECTED`）；只读说明可见；两视口无横溢/遮挡/关键值截断、内部触控 ≥44、底部留白。
    - **`pages/inbound-detail` 入库单详情**：清单页切「入库单」→ 真实点入库卡片/命中行（`openCard`/`openHit`→`navigateInbound`）→ 进入独立页面（记录路由参数 `id`/`line`/`q`）；加载/凭证头（货主标题 `titleRaw`/状态胶囊/仓库/`packagesLabel`+`packagesText`/`weightLabel`+`weightText`/`receiptNo`/“单据日期”展开入库业务日期/登记时间/单据类型/车号/送货单号/柜号按既有条件/备注）；“入库明细”+`lineCountText`；真实搜索开关/查询/清除/“查看全单”/无命中状态；真实展开/折叠行（`quantityLabel`+`displayText`、计量方式、批号/等级、备注）；按件重行真实“逐包件重（N 包）”chips 与 `toggleWeights` 展开/收起（/“未记录逐包件重”按实际数据）；真实返回→回到入库单列表且状态/模式正确；加载、初始错误+重试、行内错误+重试、空/无命中按实际安全触发或受控注入（标 `INJECTED`）；只读说明“只读查看 · 不在小程序创建、修改或确认入库”可见；两视口无横溢/遮挡、内部触控 ≥44、底部留白。
    - **已采用单据清单主视图 `docs-list-v2` 回归**：出库单/入库单两模式真实清单仍与 `72b6e868` 一致：结果摘要/日期分组头/两模式卡片字段与几何（数量列右缘 390=363/320=293 等按实测记录，不预设数字）、搜索/命中高亮/折叠、筛选入口与 chips、空错加载/加载更多/列表尾；新增子视图样式未泄漏到 `docs-list-v2`；`docs-visual.test.cjs` 通过；与基线截图/量测对照记录。
    - **PA-01/NAV-01/outbound/库存采用页回归**：弹层动作行、picker 触发、关闭、清空日期、查看全单、搜索开关/清除搜索、重试、返回、行头展开、件重展开等内部可点控件实测 ≥44px（Vant 内部 rect 不以 host 外框代替——PA-01 教训）；相邻不重叠、父/视口内、文字完整；底部四主 Tab 图标/标签/选中高亮/安全区正常；outbound/stock 文件哈希未变，运行时抽检不回归。
    - **量测/只读/日志**：每视口/每状态原始截图（整窗与原始模拟器输出如适用）+ 状态 JSON（data/systemInfo/scrollTop/scrollHeight/scrollWidth/clientWidth/detailOpen/filterOpen/draft/filters/chips/filterCount/dateError/filterScrollIntoView/detail*/visibleLines/lineQuery/searchOpen/datesOpen/receipt 等）+ 点击日志（真实点击/受控 handler 注明）+ rect 量测（弹层控件、凭证头、明细行头/展开体、搜索、按钮、返回等；**可点控件内部实际元素 ≥44px**）；无横向溢出（scrollWidth ≤ clientWidth/视口）、无重叠/遮挡/丢字段/错值；320 与 390 首屏/底部留白实测；只读：网络请求仅 GET（无 POST/PUT/PATCH/DELETE 写请求、无业务写入、无新接口）；console error-like 0（框架 warn/info 如实记录）；无编译错误；登录过期按既有开发兼容流程处理并透明记录（凭据不落盘/不回显）；不退出/解绑/改密；记录 4336 health 200、PID/startTime 前后一致、blockedWrites=0、未重启/停服/reset/清库/写业务数据。
  - 证据只落 `.local/evidence/p13-wx/docs-subviews-*`（不进 Git）；索引/报告引用路径、SHA、渲染状态；不把静态 HTML/Chromium 截图当本批证据。

### 22.5 交付、验收副本、独立复验、关闭与等待用户采用决定

- **prototype 分支交付**：本批所有提交仅在 `codex/p13-wx-docs-subviews`（worktree `.local/p13-wx-docs-subviews-work`），基线 P13 `0166ee97`；t1 合同登记为 docs-only 提交（仅六份 docs）；实现提交仅 `apps/miniapp/pages/docs`（`doc-sheet`/`detailOpen` 相关）必要文件 + `apps/miniapp/pages/inbound-detail` 必要文件 + 必要新只读 helper `utils/docs-subviews-display.js`/tests（逐文件清单、父子提交、+/- 统计）；修复与收口 docs-only 提交回填。报告实现代码 SHA 与最终 HEAD；不改 P13 主分支 `codex/P13-WX`（合同登记时 `0166ee97`）/master（合同登记时 root `6c74d988`，外部并发合并结果，不触碰）、不改主 worktree `.local/p13-wx-work`、不改已采用 outbound/库存页/单据清单主视图文档与代码、不改其他 worktree；不合并/不推送、不发布/上传/预览重建；本地分支无 upstream。
- **验收副本最小同步与恢复**：`.local/p13-wx-acceptance/project` **仅为实际运行快照做最小同步**：只同步本批 docs 与 inbound-detail 运行时必要文件（`pages/docs/index.js`/`index.wxml`/`index.wxss` 按实际改动；`pages/inbound-detail/index.js`/`index.wxml`/`index.wxss` 按实际改动；新增 helper `utils/docs-subviews-display.js` 如有；`index.json` 如无改动不同步；不整目录覆盖、不动其他页面/已采用 outbound/库存页运行时文件/配置）；列明同步清单、前后哈希/内容核对。同步前做 **pre-state 备份**（受影响 docs/inbound-detail 文件清单 + SHA-256 + 备份副本，落 `.local/evidence/p13-wx/docs-subviews-integration/` 或等价目录），并写明确切的**恢复方法**（从备份或基线 `0166ee97` 对应 docs/inbound-detail 文件恢复被同步文件、删除新增 helper、`simulator_refresh` 刷新并校验 SHA；保留本地配置；运行后恢复默认状态/清理注入/guard；不 reset/不清库/不停服）。**保留** AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project.config.json`/`project.private.config.json`/`config.js`/`miniprogram_npm` 与本地配置（哈希前后对照），以及已采用 outbound 运行时文件与库存页已采用运行时文件（不重新同步/不修改；逐项记录前后哈希）；**4336 保护**：不重启/不停服/不 reset/不清库/不写业务数据/不共享或生产迁移（health 200/PID/startTime 前后记录）；不改用户配置（主 P13 worktree `M apps/miniapp/project.config.json` SHA-256 `f4285f64…0ea35e` 保持、绝不暂存/提交/还原）。
- **独立功能验证（verifier，非实现者/非证据作者）**：独立核对源码/diff/范围（仅 `pages/docs` 的 `doc-sheet`/`detailOpen` 必要文件 + `pages/inbound-detail` 必要文件 + 新只读 helper/tests；`docs-list-v2`/其他页面/共享 utils/API/后端/契约/迁移/依赖/主题/Vant/outbound/库存采用页零改动）、测试基线与变异敏感性（独立复跑/独立变异）、定向/miniapp 显式全量/preflight/build 原始数字、验收副本同步与配置/4336/outbound/库存页/已采用主视图保护、实际 DevTools 390×844/320×568 证据与内部 rect/命中、只读 GET 与无业务写入、筛选弹层草稿/已应用/日期校验/滚动定位/重置/取消/应用与 chips/请求/结果同源、出库详情全部真实数据/数量/实发/条目/搜索/日期展开/行展开折叠/错误加载/返回与原文保真不重算不编造、入库详情数据/条目/件重/搜索/日期/返回与 `getInbound`/`navigateInbound` 参数顺序、`docs-list-v2` 不回归、PA-01/NAV-01；给出 **PASS/needs_revision**（或 FAIL）+ findings（must-fix 必须关闭；残余 low/info 记录）；报告落 `.local/evidence/p13-wx/docs-subviews-verify*/`（非实现者签署；实施者不给自己签 PASS）；不代签整体视觉/真机/HTTPS/用户验收。
- **独立设计复验（designer，非实现者/非证据作者）**：对照单据真实业务关系、design-lead 本批设计规格、已采用「按日归档 · 单据凭证」视觉语言与上批设计结论，独立复验两视口实运行截图/量测（可自行复跑 DevTools）：三块旧子视图是否真正统一到单据自身视觉语言、是否按各自业务关系组织（弹层=条件区、出库详情=单张出库凭证、入库详情=独立入库凭证；未照搬发货车头/同车 chip/收货方子组/按车次/任务优先级/作业状态/包吨双列；未机械套库存双层账/两层账卡/货主×商品容器/按标签找货/账面核对；未硬造阶段轨/计数/合计）、信息层级与密度、390/320 可读性与首屏/底部留白、数字/状态/兜底文案保真、搜索/日期/行展开/件重展开/错误加载/只读说明、触控 ≥44、长文本/横溢/遮挡、公共壳（原生 navigationBar、四主 Tab 与 NAV-01 图标、安全区）；确认已采用 `docs-list-v2` 未被视觉改动/回归（与基线对照；如共享样式微调须单独复核）；评估统一后的单据语言一致性与「单据页样板潜力/可迁移经验」（仅评估，不推广其他页面）；逐项 aligned/acceptable deviation/principle gap；明确列出未做与边界（其他模块/整体视觉/真机/正式上线）；结论 **pass/needs_revision**；设计复验通过 ≠ 用户采用 / 整体视觉验收 / 正式上线。报告落 `.local/evidence/p13-wx/docs-subviews-design-review/`。
- **关闭与采用决策**：本批内部验证与设计复验通过只代表本 prototype 分支/验收副本实跑范围通过，**独立通过不等于用户已采用本单据旧子视图原型**。收口：关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-subviews-prototype.md` + 收口报告 `.local/evidence/p13-wx/docs-subviews-close/` + 六份正式 docs 回填（SPEC 本节 §22.7 留待收口、`P13_WX_ACCEPTANCE` §27、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` §31.39；历史只增不改）。收口后**等待用户决定是否采用本批单据旧子视图统一正式原型（是否作为单据页整体视觉样板/是否并入 P13 功能分支/是否继续其他模块）**；在用户明确决定前：不并入 P13 主分支 `codex/P13-WX`、不合并 master、不推送、不上传/发布/预览重建；不把单据原型自动推广到其他页面/模块。

### 22.6 不做项/边界

- 不视觉重做清单主视图 `docs-list-v2`、outbound 已采用样板、库存页整体采用版、我的、登录等其他页面；不改全局 `app.*`、主题 tokens、`app.wxss`/`app.json`/`app.js`/`assets`/`config.js`/`project*.json`/`miniprogram_npm`/Vant；不改共享 utils（`docs-view.js`/`docs-display.js` 等）既有语义。
- 不新增或修改 API/后端/契约/数据库/迁移/权限/依赖/写链；不新增筛选字段/匹配字段/自动查询/新接口参数；不新增写操作/确认能力；不重算业务值/不伪造合计/数量/实发/件重；不改筛选/日期校验/滚动定位/详情搜索/行展开/件重展开/返回/错误恢复状态机与文案语义。
- 不合并 master 或 P13 主分支、不推送、不上传体验版、不发布、不预览重建、不共享生产迁移、不跑完整 `npm test`/完整或定向 E2E/最终 L3；不改用户配置/不暂存用户 `project.config.json`/不写业务库/不 reset/不清库/不停 4336；不代签真实微信/真机/HTTPS/整体视觉/用户实际验收。
- 不把发货车头/同车/收货方子组/按车次/任务优先级/作业状态/包吨双列或库存双层账/两层账卡/库存容器/按标签找货/账面核对/明细入口推广到单据子视图；不把本批写成全小程序/整个单据页视觉验收或用户既有采用结论的扩展；不关闭或修改上批 R-02 等未关闭项（与本批无关，保持原状态）；不改已采用 outbound/库存/单据清单主视图 docs 原文。
- 不预先推广单据旧子视图统一结论到其他模块；任何跨页推广需用户另行决定并各自规格/原型/实跑/复验。

### 22.7 留待收口记录（合同登记占位，OPEN）

> 以下留待收口任务按实际提交与独立报告回填；§22.1–§22.6 合同口径不变。**合同登记时本批全部 OPEN/进行中；仅 prototype 分支 docs-only；不预先宣称任何通过；单据旧子视图原型采用地位待用户决定。**

- prototype 分支实现代码 SHA / 最终 HEAD（逐文件清单、父提交、+/- 统计、tree）与合同/收口 docs-only commit：待回填。
- 改动文件清单（`pages/docs` WXML/WXSS/JS 仅 `doc-sheet`/`detailOpen` + `pages/inbound-detail` WXML/WXSS/JS + 新只读 helper + 新/更新 tests）与范围隔离证据（无清单主视图 `docs-list-v2`/outbound/库存采用页/其他页面/共享 utils/`app.*`/API/后端/契约/迁移/依赖/主题/Vant 改动；P13 主分支/master/主 worktree 与用户 `project.config.json` 未变；已采用 `docs-list-v2` 未回归）：待回填。
- 子视图统一设计规格文件/结论（design-lead 只读调研；`doc-sheet`/`detailOpen`/`inbound-detail` 各自信息架构与层级、单据视觉语言延续、P1–P7/AD 适配或不采用理由、原文保真口径、验收 checklist）与报告指针：待回填。
- 测试/基线 red→green/变异/preflight/build/diff-check 原始数字、exit、耗时、日志路径与 SHA：待回填。
- 验收副本 pre-state 备份、最小同步清单/哈希、恢复方法/执行结果、最终验收副本状态；AppID/base/设备/`project*.json`/`config.js`/`miniprogram_npm`/outbound/库存采用页运行时保护与 4336 保护记录：待回填。
- 实际 DevTools 390×844 / 320×568 证据索引（筛选弹层开/草稿/日期校验/清除/重置/取消/应用；出库详情头部/单号/日期/数量/实发/行搜索/行展开/错误/返回；入库详情跳转/头部/单号/日期/指标/行展开/件重展开/搜索/返回；`docs-list-v2` 两模式回归；PA-01/NAV-01/outbound/库存采用页回归；rect/命中 ≥44/无横溢/无遮挡/底部留白/长文本；`INJECTED`/`SYNTHETIC` 标注；只读 GET/无业务写入）：待回填。
- 独立功能验证（verifier）结论/findings 关闭、独立设计复验（designer）三块子视图统一性/层级密度/可读性/数据保真/已采用主视图未回归/样板潜力/acceptable deviations/principle gap/未做与边界：待回填。
- 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-subviews-prototype.md`、收口报告 `.local/evidence/p13-wx/docs-subviews-close/` 与六份 docs 回填；“等待用户采用决定，不并入 P13 主分支/不合并/不推送/不发布”边界：待回填。

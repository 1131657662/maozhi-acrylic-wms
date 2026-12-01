# 功能：系统（认证、日志、编号、日期、消息、维护）

> 代码事实摘要。最后核对：2026-12-02，**041 基础多用户（admin/operator 角色、账号管理 API、t2 路由级角色守卫、t3 Web 账号页签与角色可见性）已按用户授权合并 master：merge `e8061a8`（parents `88451d9` + `d7c6b3b`），代码 HEAD `d7c6b3b`，origin/master 同步 `e8061a8`；合并后收尾 `codex/multi-user-closeout`（仅 docs/.dsh）**；t4 评审 pass、L3 R14 主 399/目录 20、FL-13 OPEN；验收 `docs/MULTI_USER_ACCEPTANCE.md`。
> 权威规格：`docs/MULTI_USER_SPEC.md`（041）、`docs/OPS_PAGES_SPEC.md`、`docs/AUDIT_PAGE_SPEC.md`、`docs/NUMBERING_SPEC.md`、`docs/CUTOVER_PLAN.md`。

## 1. 职责

支撑系统的运行基础：登录与会话、账号与角色管理（041 起：管理员 admin / 仓管员 operator）、个人中心、操作日志与诊断、单据编号、业务日期与日期更正、消息中心、系统维护（备份/恢复演练/健康/保留）与会计期间（月度关账/重开）。角色只有两种、用于区分管理动作与仓管作业，不做多租户、组织权限、权限点配置或审批。

## 2. 入口

### 2.1 认证与个人中心

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `POST /api/v1/auth/login` | 用户名/密码；限流；Web 写 HttpOnly Cookie |
| HTTP | `GET /api/v1/auth/me`、`POST /auth/logout` | 当前会话 / 退出 |
| HTTP | `GET /api/v1/me` | 个人资料与当前会话期限 |
| HTTP | `PUT /api/v1/me/profile` | 修改显示名 |
| HTTP | `POST /api/v1/me/password` | 验原密码，同事务改密并撤销全部会话 |
| HTTP | `GET /api/v1/me/sessions`、`DELETE /me/sessions/:id` | 会话列表 / 撤销指定会话 |
| HTTP | `POST /api/v1/me/logout` | 退出当前网页会话 |
| HTTP | `GET/POST /api/v1/accounts`、`PATCH /api/v1/accounts/:username`、`POST /api/v1/accounts/:username/{disable,enable,reset-password}` | 管理员账号管理（041）：列表/创建/改角色/停用/启用/重置密码 |
| Web 页面 | `apps/web/src/pages/user/login.tsx`、`pages/me.tsx` | 登录、个人中心 |

- `AUTH_POLICY`：密码 12–72 字节且含字母数字；失败 5 次锁定 15 分钟；HTTP 登录限流 20 次/15 分钟；会话 8 小时；token 32 字节；bcrypt rounds 12（`contracts/identity.ts`）。
- Web Cookie：`wms_session`，`httpOnly`、`sameSite=strict`、`secure=req.secure`、`path=/api`、`maxAge=8h`（`auth/router.ts:24-30`）。
- 渠道：`web`、`pda`、`miniapp`；PDA/小程序返回 token 正文，Web 用 Cookie。
- 旧长密码登录后提示修改（`passwordChangeRecommended`），不阻断登录。
- **041 角色**：`owner.role ∈ {admin,operator}`（存量回填 admin）、`owner.disabled_at`（空=启用）。`sessionSchema` 带 `role`，`/auth/me` 与登录响应（含 PDA/小程序）都返回角色；`requireRole('admin')` 同时守卫账号管理与业务写入口（t2），未授权 403 `ROLE_NOT_ALLOWED`、校验前拒绝且零写入。
- **041 t2 路由级守卫**：admin-only = 撤销/作废/批量撤销、短关、数量更正/未入账改日期/已入账日期更正、库存手工调整、主数据写与商品导入/联系人/车辆/批次/自定义字段及回填、关账/重开、单据编号写、目录发布/放弃/重建、全部 `/maintenance/*`（含只读）；operator 保留建单/改计划/重新扫码、Web 清点与扫码记录撤销、PDA 扫码回传/交接、确认入库与发货/完成发货、盘点全流程、查询导出、消息与个人设置、目录上传（只建候选）。渠道只改变客户端能力、不改变角色（`docs/MULTI_USER_SPEC.md` §2.1）。
- 403 失败尝试按路由映射落 `operation_attempts`（actor=真实账号、code=`ROLE_NOT_ALLOWED`）；成功动作审计仍取会话账号。
- **账号管理规则**：用户名唯一（2–32 位，字母数字开头）；创建默认 operator；不能停用自己（409 `ACCOUNT_SELF_DISABLE`）；不能停用/降级最后一个启用 admin（409 `ACCOUNT_LAST_ADMIN`，事务内按用户名升序锁 owner 全表后判断）；停用与重置密码都删除该账号全部会话（改密另 `auth_epoch+1`）；账号写操作审计 `account.*`，绝不记录密码/哈希/令牌。
- **停用登录**：密码正确且账号已停用返回 403 `ACCOUNT_DISABLED`；密码错误仍 401（不泄露账号是否存在）；`authenticate` 额外要求 `disabled_at IS NULL`。

### 2.2 操作日志与诊断

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `GET /api/v1/audit`（及 `/web/lists/audit`） | 审计分页列表 |
| HTTP | `GET /api/v1/audit/timeline` | 最近 20 个业务对象与批量事件 |
| HTTP | `GET /api/v1/audit/objects/:kind/:targetId` | 按对象继续加载（含失败尝试） |
| HTTP | `GET /api/v1/audit/:id`、`/:id/events`、`/:id/related` | 详情、对象事件、同次请求摘要 |
| HTTP | `GET /api/v1/audit/:id/raw` | 脱敏原始数据（仅网页登录态，`no-store`） |
| HTTP | `GET /api/v1/audit/:id/trace.json` | 脱敏诊断 JSON 下载 |
| Web 页面 | `apps/web/src/pages/audit.tsx` + `features/audit/*` | 查询、时间线、详情、原始数据折叠区 |

- 统一 `Cache-Control: private, no-store`（`audit/router.ts:22-25`）。
- 原始数据上限 256 KiB / 10 万条；诊断 JSON 上限 100 MiB / 10 万条（`docs/api/ENDPOINTS.md`）。
- 业务界面禁止展示库值/UUID/内部 ID；唯一例外是登录态审计详情「原始数据」折叠区（`AGENTS.md:23`）。

### 2.3 单据编号

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `GET /api/v1/document-numbering` | 入库/出库规则与下一号预览 |
| HTTP | `PUT /api/v1/document-numbering/:kind` | 更新规则（幂等） |
| Web 页面 | `apps/web/src/pages/system/document-numbering.tsx` | 编号配置 |
| 代码 | `features/document-numbering/*` | 分配、预览、冲突检查 |

- 前缀：入库 `RK`、出库 `CK`、更正 `GZ`；格式 `前缀-YYYYMMDD-NNN`；日容量 999（`DOCUMENT_NUMBER_CAPACITY`）。
- 日期键按 `Asia/Shanghai` 计算；序号按 kind + 日期。
- 唯一性检查覆盖入库/出库/更正表，**包含历史与软删**；预览发现冲突会返回错误而不是创建单据。
- 旧客户端可回传原单号（`legacyNumberHeaders`），若未被占用则沿用；创建后单号不可改。

### 2.4 业务日期与日期更正

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `PATCH /api/v1/:kind/:id/business-date` | 未入账前直接改（入库 `pending`、出库 `open`） |
| HTTP | `POST /api/v1/:kind/:id/date-corrections` | 已入账后日期更正 |
| HTTP | `GET /api/v1/:kind/:id/date-corrections` | 更正历史 |
| 代码 | `business-date/*`、`date-corrections/*` | 策略、命令、投影 |

- 已入账/历史单直接改返回 422 `BUSINESS_DATE_LOCKED`，必须走日期更正。
- 日期更正不产生数量差额，只影响报表期间归属与重述口径；单独留审计。**P3-0a 起**：日期更正还会把该单据 `confirm` 流水的 `stock_journal.effective_date`（业务日期派生列）移到最新有效业务日期，不改数量、单据头、发货记录与流水条数；撤销/更正/调整/盘点流水保留各自操作日。
- 业务日期写入前统一 `validateBusinessDate`。

### 2.5 消息中心

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `GET /api/v1/messages`、`/unread-count` | 分页、活动未读数 |
| HTTP | `POST /api/v1/messages/:id/read`、`/read-all` | 幂等已读 |
| 后台 | `features/notifications/scan.ts` | 定时扫描六类来源 |
| Web 页面 | `apps/web/src/pages/messages.tsx` + `features/messages/*` | 列表、筛选；未读角标在页头铃铛 |

- 入口只有页头铃铛（`components/app-header`，ProLayout 官方 header 的 `actionsRender` 槽位）及其未读角标；`config/routes.ts` 的 `/messages` 为 `hideInMenu`，侧栏不再有消息中心项与未读角标（`docs/WEB_UX_SPEC.md` §1.3）。
- 六类来源：`pending`（待处理）、`shipment_overdue`（发货超时）、`stocktake_overdue`（盘点超时）、`catalog_stale`（目录过期）、`backup_failed`（备份失败）、`anomaly`（异常）。
- 扫描：按库名 `GET_LOCK` 互斥 → 同一事务内六类协调 → 写 `notification_scan_state`；失败回滚并记录状态。
- 清理只删除「已过期且已读或已解除」的通知；不静默清理活动项。
- 通知不写库存、不改业务单据。

### 2.6 系统维护

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `POST /api/v1/maintenance/backups` | 异步真实备份（幂等操作 id） |
| HTTP | `POST /api/v1/maintenance/restores`、`GET /restores/:id` | 隔离恢复演练与报告 |
| HTTP | `GET /api/v1/maintenance/jobs`、`/artifacts`、`/artifacts/:id/download` | 任务、产物、下载 |
| HTTP | `POST /api/v1/maintenance/retention` | 保留策略清理 |
| HTTP | `GET /api/v1/maintenance/health` | 数据库 ping、磁盘、最近备份 |
| Web 页面 | `apps/web/src/pages/maintenance.tsx` | 维护操作与状态 |
| 代码 | `features/maintenance/*` | 任务、快照、恢复、保留、健康 |

- 维护接口先经 `maintenanceAuth`（普通会话鉴权，数据库不可用时返回 503）并限定 `web` 渠道（`maintenance/router.ts:15`）。
- 单任务互斥：`withMaintenanceLock`；服务重启时 `recover()` 识别中断任务。
- 备份：单事务导出 + 表指纹/基线；产物登记到 `backup_artifacts`，不暴露命令/路径/凭证。
- 恢复：先校验预备份 → 创建随机隔离库与专用账号 → 导入 → 逐项核验 → 报告；**不覆盖当前开发库、不自动切换**；失败保留隔离库与证据。
- 保留：`MAINTENANCE.dailyDays=30` 天内全部 + 近 `monthlyMonths=12` 个上海自然月各最新产物（`contracts/maintenance.ts`、`retention-policy.ts`）。
- 调度：`scheduleEnabled()` 默认非 test 环境启用；`MAINTENANCE_SCHEDULER_ENABLED` 可覆盖；调度器同时触发通知扫描（`server.ts:68-73`）。`scripts/e2e-api.ts` 同样注入扫描回调，并用仅监听 `127.0.0.1:4314` 的测试开关 `startNotifications(intervalMs)` / `stopNotifications()` 按可配置间隔启动/停止通知轮次；生产间隔仍为 60 秒。

### 2.7 会计期间（P3-0d 月度关账/重开）

| 类型 | 位置 | 说明 |
|---|---|---|
| HTTP | `GET /api/v1/accounting-periods?limit=24` | 当前月 + 最近月份 ∪ 已落库期间，含状态、关账版本、待确认入/出库数量 |
| HTTP | `GET /api/v1/accounting-periods/current`、`/:period` | 当前月 / 单月详情：待确认单号、全部关账记录（版本、合计、按仓汇总） |
| HTTP | `POST /api/v1/accounting-periods/:period/close` | 关账；需 `Idempotency-Key`；有待确认单据 422、已关账 409 |
| HTTP | `POST /api/v1/accounting-periods/:period/reopen` | 重开；body `{reason(2–500 字), confirm:true}`；需 `Idempotency-Key` |
| Web | `apps/web/src/pages/maintenance.tsx` → `features/maintenance/page.tsx` 第三个页签「会计期间」 | 不新增侧栏与路由；默认页签仍是「备份」 |
| 代码 | `features/accounting-periods/*` | 月份列表、期间详情、关账/重开弹窗、查询与命令 hook |
| API 代码 | `apps/api/src/features/accounting-periods/*` | 期间读取、pending 统计、关账快照、重开命令、写入守卫 |

- 关账后禁止新增/移动该月库存流水：所有写入入口经 `accounting-periods/guard.ts` 在事务内锁期间行校验，已关账 409 `PERIOD_CLOSED`（t2）。**建单也拦（t6）**：入库创建、出库计划创建在占号/INSERT 前按解析后的业务日期校验，关账月 409 且不占号/不落单；未入账改业务日期同样 409。默认日期/开放月不变，重开后恢复；确认/发货守卫保留为升级前存量数据或直接改库的防御纵深。
- 关账快照按 `stock_journal.effective_date <= 期间末日` 聚合仓/货主/商品包吨，只增不改；重开保留 version 与历史记录，再关账 version+1。
- Web 只展示与触发，不自行判定可关账；有待确认单据时关账弹窗只给拦截说明与单号表，确认按钮禁用且不发请求。建单页未预先感知关账月，保存时显示 API 的 `PERIOD_CLOSED` 中文原因（AF-P3-0D-4）。
- 界面用语遵循 `UX_STANDARDS` §11.6：状态用契约 `accountingPeriodStatusLabels`（开启/已关账），关账产物在界面称「关账记录」「关账版本」，不展示内部 ID。

### 2.8 账号页签与角色可见性（041 t3）

| 类型 | 位置 | 说明 |
|---|---|---|
| Web | `apps/web/src/pages/maintenance.tsx` → `features/maintenance/page.tsx` 第四个页签「账号」 | 不新增侧栏与路由；整页仅管理员，仓管员看到中文 403 说明 |
| 代码 | `features/accounts/*` | 列表、新建抽屉、重置密码弹窗、停用/启用、角色调整、命令与查询键 |
| 代码 | `features/auth/role-gate.tsx` | `useIsAdmin()` / `AdminOnly`：读会话 `role` 决定入口是否渲染 |
| 代码 | `api/account-error.ts` | `/accounts` 失败文案按契约中文直出，其余路径保持通用兜底 |

- 整页权限：`/maintenance/*` 全部路由在 t2 已是 admin-only；页面按会话角色提前显示 `Result 403`（「只有管理员可以进入系统维护」），不渲染备份/健康/会计期间/账号任何页签，也不发账号列表请求。
- 账号页签：列表（用户名、姓名、角色、状态、最近登录），新建（默认「仓管员」）、停用/启用、重置密码、调整角色；停用二次确认，当前登录账号的停用按钮禁用（API 仍以 409 兜底）；成功后失效账号列表与 `authKeys.session`。
- 角色可见性（仓管员不渲染，API 仍 403 `ROLE_NOT_ALLOWED` 兜底）：撤销/作废/批量撤销、数量更正与业务日期更正、短关、库存手工调整、基础资料与批次/字段配置写与导入、目录发布/放弃/重建、索引回填重跑。仓管员保留建单/改计划、清点与扫码、确认入库、确认发货与完成发货、盘点、查询导出、条码目录上传。
- 既有列表页（入/出库、库存、基础资料）仍按角色返回数据；页面隐藏不改接口口径，两者不一致时以 API 为准。

## 3. 数据流与表

| 表 | 用途 | 关键点 |
|---|---|---|
| `owner` / `app_meta` | 账号与库身份 | 041 增 `role`、`disabled_at`；存量账号回填 admin；`identity='maozhi-local-mysql8-v1'`；全局写锁对象 |
| `sessions` | 登录会话 | token 哈希、渠道、过期时间、撤销 |
| `operation_log` | 审计事件 | before/after、traceId、操作者、对象 |
| `operation_attempts`（迁移 015；同时给 `operation_log` 加列） | 失败/未完成尝试 | 请求失败与事务结局未知 |
| `document_number_rules` / `document_number_counters` | 编号规则与计数 | kind + date_key |
| `document_date_corrections` | 日期更正 | 引用原单，不改原值；P3-0a 起同事务移动该单 confirm 流水的 `effective_date`（只改派生归属日） |
| `notifications` / `notification_scan_state` | 消息与扫描状态 | 活动/已读/已解除/过期 |
| `maintenance_jobs` / `backup_artifacts` / `scheduler_runs` / `restore_verifications` | 维护 | 任务、产物、调度、恢复核验 |
| `accounting_periods` / `accounting_period_snapshots` / `accounting_period_snapshot_lines` | 会计期间（040） | `period=YYYY-MM` 唯一、`status ∈ {open,closed}`、`version`=成功关账次数；快照头/行只增不改，重开不删历史 |
| `schema_migrations` | 迁移状态 | 启动断言依据 |

## 4. 依赖

- 上游：数据库连接、迁移就绪、`app_meta` 身份。
- 下游：所有业务命令调用 `audit`；单据创建调用编号分配；维护任务读写全库；消息读取各业务表。
- 契约：`identity.ts`、`audit.ts`、`audit-registry.ts`、`document-numbering.ts`、`business-date.ts`、`date-corrections.ts`、`messages.ts`、`message-copy.ts`、`maintenance*.ts`。

## 5. 关键不变量与易错点

1. 基础多用户（041）：只有 admin/operator 两种角色；账号管理与纠正/配置类写操作仅 admin，建单/扫码/清点/确认/盘点对 operator 开放（t2 已落地），不做多租户、组织权限、权限点配置或审批。渠道只用于区分客户端能力、不改变角色。
2. 审计不可省略：每个业务命令必须在事务内写 `operation_log`，失败请求也要有尝试记录。
3. 原始值与追踪号只在登录态审计详情折叠区展示；业务列表与其他详情区不得出现。
4. 编号创建后不可改；容量用尽明确报错；冲突包含软删记录。
5. 已入账日期只能走日期更正，不能直接改。
6. 消息扫描与维护任务都不能写业务单据；恢复演练不覆盖现库。
7. 所有审计/消息/维护响应必须 `no-store`，避免共享缓存。
8. 关账月禁止任何新增/移动该月库存流水的写入，以及建单/改业务日期进入该月（API 守卫 409），Web 只负责展示与触发关账/重开；重开必须原因 + 二次确认，历史关账记录不删除。
9. 账号管理不写密码/哈希/令牌到审计；停用即撤销全部会话；最后一个启用 admin 不能被停用或降级；停用账号密码正确登录返回 403、密码错误仍 401。

## 6. 已知缺口 / 待确认

- `docs/FULLSTACK_AUDIT.md` F09：通知定时触发到 Web 角标的端到端验证已补（E2E 启动器注入扫描回调 + 可控间隔），见 `docs/AUDIT_F08_F09_ACCEPTANCE.md`。
- 同审计 F10：备份基线指纹已改为主键键集分页（2026-11-27），锁语义、内容哈希与恢复核验不变；见 `docs/F10_BACKUP_LOCK_ACCEPTANCE.md`。
- 同审计 F17：已按既有决定关闭——普通点击先跳转再异步标读，修饰键保留浏览器原生动作。
- 同审计 F02：`docs/CUTOVER_PLAN.md` 内部存在与决策冲突的旧指令（P1，文档问题，不影响本代码）。
- 打印能力未实现；切换演练/生产验收未进行。
- 维护调度的具体小时/间隔来自 contracts 的 `MAINTENANCE` 常量，本文件未展开。
- P3-0d 已知小项（`AUDIT_FINDINGS` AF-P3-0D-2/3/4，均计划内）：`PERIOD_CLOSED` 文案未区分单据（待文案批）；期间列表只给最近 24 个月 UI 入口，更早月份详情 API 可访问；Web 建单页未预先禁用关账月。

# 基础多用户 041：角色 + 账号管理（规格）

> 状态：**已按用户授权以 `--no-ff` 合并 master：merge `e8061a8`（parents `88451d9` + `d7c6b3b`），代码 HEAD `d7c6b3b`，origin/master 同步 `e8061a8`；合并后收尾在 `codex/multi-user-closeout`（仅 docs/.dsh）；t4 评审 pass、L3 R14 通过。分支 `codex/multi-user-basic`（起点 `master@88451d9`，代码 HEAD `d7c6b3b`），迁移号 **041**（040 已用于 P3-0d）。
> 本批分四段：t1 角色列/账号管理 API/登录角色（§3–§7，已完成）；t2 业务写入的角色守卫（§2/§2.1，已完成）；t3 Web 账号管理与角色可见性（§10，已完成）；t5 收口（验收/台账/L3/`.dsh`，已完成）。
> 产品口径来自 2026-12-01 用户确认的团队目标：保留基础多用户，只区分**管理员（admin）**与**仓管员（operator）**，不做多租户、复杂 RBAC、组织权限、审批流。
> **P12 修订（2026-12-11）**：账号管理从 `/maintenance` 页签迁出为独立可见页 `/system/accounts`（admin），系统管理 3 入口；P12-1 增加渠道 TTL、OpenID 绑定、重置解绑与队列账号归属。**角色矩阵、admin-only 写守卫与 041 既有导出口径不变**；详见 §11 与 `ACCOUNT_IDENTITY_SPEC.md`。

## 1. 本批理解

- **要做的**：给 `owner` 加角色与停用状态；存量账号回填 `admin`（现有账号行为不变）；管理员可列出/创建/停用/启用/重置密码/调整角色；仓管员账号默认 `operator`；登录与鉴权返回角色；停用账号不能登录且旧会话立即失效；账号写操作落审计。
- **必须守住的不变量**：① 最后一个**启用**的 admin 不能被停用或降级；② 不能停用当前登录账号；③ 密码与哈希绝不出现在审计、列表、日志；④ 停用/重置密码即撤销该账号**全部**会话（Web/PDA/小程序）；⑤ 现有账号（`owner`）迁移后仍是 admin、登录方式与权限不变；⑥ 不引入多租户/数据隔离，`货主` 仍只是业务维度。
- **明确不做**：复杂 RBAC/权限矩阵配置、多租户、组织架构、多级审批、找回密码/邮箱验证、OAuth/SSO、账号删除、操作人切换、按仓/按货主的数据权限；PDA/小程序页面不展示角色，也不新增账号管理入口（只读取登录响应中的 `role`）。
- **预计提交**：t1 = 规格/台账 + 迁移/契约/API/测试；t2/t3/t5 各自独立提交。

## 2. 角色模型与能力矩阵

> **P24 注记（2026-12-18，`DECISION_LOG` P24-15/P24-18；`P24_SPEC` §8.3）**：角色仍仅 `admin` / `operator`，**不新增角色/权限点/多级审批**。条码目录（P24）按以下权责明确并保持不收紧既有读取/导出/交接：**operator** 可上传/重新解析文件建立候选、保存候选内映射草稿（选择完整商品、唯一候选批量确认草稿、模板下载/校验/应用通过项到候选、提交管理员）、查询/导出/查看；**operator 不改全局映射记忆、不发布**；**admin** 确认/启用导入规则、清空候选内映射（独立操作）、在发布时确认全局映射与映射记忆、发布（参考资料/商品扫码可用）、纠错、放弃、重建、复制旧全局目录，并在交接/既有动作上保持原矩阵；管理员自己上传可直接复核发布，无“提交给自己”；仓管员准备候选不等于确认新的全局商品映射。既有条码目录上传/发布行按此补全，其他行不变。

| 能力 | admin（管理员） | operator（仓管员） | 落地 |
|---|---|---|---|
| 查询/导出（库存、单据、报表、审计只读） | 允许 | 允许 | 既有，t1 不改 |
| 建单（入库登记、出库计划）、改计划 | 允许 | 允许 | t2 守卫 |
| 扫码/清点、PDA/小程序作业回传 | 允许 | 允许 | t2 守卫 |
| 确认入库、确认出库/发货、完成发货 | 允许 | 允许 | t2 守卫 |
| 盘点（建单、录入、揭示、入账/作废） | 允许 | 允许 | t2 守卫 |
| 上游明确取消后，在 Web 结束指定计划行的未发余量 | 允许 | 允许直接办理 | 2026-12-05 业务确认，待实现。记录原行、余量、原因、操作人和时间，其他行仍可继续提货 |
| 撤销/作废/整单短关、数量更正、更正业务日期（含未入账改日期） | 允许 | **禁止** | t2 守卫 |
| 库存手工调整 | 允许 | **禁止** | t2 守卫 |
| 主数据建/改/停用、商品/批次导入（模板/预览/确认）、批次、联系人、车辆、自定义字段配置与索引回填 | 允许 | **禁止** | t2 守卫 |
| 关账/重开、条码目录发布/放弃/重建、备份/恢复/保留/维护查看 | 允许 | **禁止** | t2 守卫 |
| 单据编号配置（写） | 允许 | **禁止** | t2 守卫 |
| 账号管理（列表/创建/停用/启用/重置密码/改角色） | 允许 | **禁止** | **t1 落地** |

- 角色只有两个值：`admin`、`operator`；没有第三种、也没有自定义角色。
- t2 统一按 `requireRole('admin')` 守卫上表「禁止」的行；本批不做按动作细分的权限表，也不做「仓管员只能看自己单据」之类的数据范围。
- 渠道（`web`/`pda`/`miniapp`）只决定客户端能力，**不改变角色**：同一账号在三端角色相同，角色守卫只加在 Web 写路由上；PDA 扫码回传与小程序只读不受角色影响。

### 2.1 路由级守卫清单（t2 逐路由核对）

**admin-only（operator 调用返回 403 `ROLE_NOT_ALLOWED`，零写入）**

| 动作 | 路由 |
|---|---|
| 撤销/作废/批量撤销 | `POST /web/lifecycle/batch-reverse`、`POST /inbound/:id/reverse`、`POST /outbound/:id/reverse`、`POST /inbound/:id/void`、`POST /outbound/:id/void` |
| 短关 | `POST /outbound/:id/short-close` |
| 数量更正 / 更正业务日期 | `POST /:kind/:id/corrections`、`PATCH /:kind/:id/business-date`、`POST /:kind/:id/date-corrections` |
| 库存手工调整 | `POST /stock/adjustments` |
| 主数据写 | `GET /master/import/:kind/template`、`POST /master/import/:kind/preview`、`POST /master/import/:kind/:jobId/confirm`（P2-6 取代原一次性 `POST /master/products/import`）、`POST /master/:catalog`、`PATCH /master/:catalog/:code`、`POST/PATCH/DELETE /master/contacts*`、`PUT /master/contacts/:id/default`、`POST/PATCH /master/vehicles*`、`POST/PATCH /master/batches*`、`POST/PATCH /master/custom-fields*`、`POST /master/custom-fields/:id/backfill` |
| 关账/重开 | `POST /accounting-periods/:period/close`、`POST /accounting-periods/:period/reopen` |
| 单据编号配置 | `PUT /document-numbering/:kind`（`GET` 只读保留） |
| 条码目录发布/放弃/重建 | `POST /catalog/versions/:id/publish`、`POST /catalog/versions/:id/abandon`、`POST /catalog/versions/:id/rebuild` |
| 备份/恢复/保留与维护查看 | `/maintenance/*` 全部路由（含 `GET /maintenance/jobs|artifacts|health|restores/:id`、下载） |
| 账号管理 | `/accounts/*` 全部路由（t1） |
| 打印配置 | **本批无该路由**（`docs/PRINT_SPEC.md` 定义、B9 未实现）；将来落地时必须 admin-only |

**operator 允许（保留仓管作业）**

| 动作 | 路由 |
|---|---|
| 建单/改计划 | `POST /inbound`、`POST /outbound`、`PATCH /outbound/:id`、`POST /outbound/:id/scan-reopen` |
| 扫码/清点 | `POST /outbound/:id/scan-records`（含 batch）、`DELETE /outbound/:id/scan-records/:recordId`、`POST /scan/plans/:id/facts|submit`（PDA）、`/scan/handoffs*`、`/catalog/handoffs*` |
| 确认入库/发货 | `POST /inbound/:id/confirm`、`POST /outbound/:id/{shipments,confirm,complete}` |
| 盘点 | `/stocktakes*`、`/stocktake/:id/reveal`、`/stocktakes/:id/discoveries*` |
| 查询/导出/汇总 | 所有 `GET` 读接口、`POST /web/exports`、`POST /web/exports/:id/cancel`、`POST /stock/peek`、`POST /outbound/:id/scan-candidates/check` |
| 条码目录上传（只建候选） | `POST /catalog/uploads`（发布仍需 admin） |
| 消息/个人设置 | `/messages*`（读、全部已读、单条已读）、`/me/*`、`PUT /me/list-preferences/:kind` |

- 审计：被 403 的请求按 `operation_attempts` 记录 `actor`（真实登录账号）、`action`（路由映射）与 `ROLE_NOT_ALLOWED`，不改写为匿名；成功动作的 `operation_log.actor` 仍取会话账号，不因角色变化。
- 读取类接口不区分角色（仓管员可查库存/单据/报表/审计只读）；页面级隐藏由 t3 负责，API 以 403 为准。

## 3. 迁移 041（t1）

`apps/api/migrations/041_owner_roles.up.sql`：

```sql
ALTER TABLE owner
  ADD COLUMN role ENUM('admin','operator') NOT NULL DEFAULT 'admin' AFTER username,
  ADD COLUMN disabled_at DATETIME(3) NULL AFTER locked_until;
UPDATE owner SET role='admin';
```

- `display_name` 已在 028 存在，不重复添加。
- 存量账号回填 `admin`：`NOT NULL DEFAULT 'admin'` 已把既有行填为 admin，随后再显式 `UPDATE owner SET role='admin'` 固化（含迁移运行器下可读性）。
- `disabled_at IS NULL` = 启用；非空 = 停用。停用不删除账号、不改密码、不删除审计。
- **up 守卫**（`guardOwnerRolesUp`）：`owner.role` 或 `owner.disabled_at` 已存在时拒绝迁移（防止手工半迁移后重复执行），错误文案「拒绝迁移 041：owner 角色列已存在，请检查迁移状态」。
- **down 守卫**（`guardOwnerRolesDown`）：存在 `role<>'admin'` 或 `disabled_at IS NOT NULL` 的账号时拒绝回退（会丢失角色/停用证据）；空账号或全 admin 且启用时允许 down，只删两列，不删账号行。
- **up/down 均先校验再动 DDL**：up 在 `migrateUp` 的 preflight 阶段执行，down 在 `migrateDown` 执行任何 DDL 前运行。

## 4. 契约（t1）

- `sessionSchema` 增加 `role: 'admin' | 'operator'`：`GET /auth/me`、登录响应、`requireAuth` 注入的 `res.locals.session` 都带角色。
- 新增账号契约（`packages/contracts/src/identity.ts`）：
  - `accountRoleSchema`、`accountRoleLabels = { admin: '管理员', operator: '仓管员' }`
  - `managedAccountSchema`：`username`、`displayName`、`role`、`disabledAt`、`lastLoginAt`
  - `accountCreateSchema`：`username`（1–32 字，服务层再校验字符规则）、`displayName?`（≤80）、`password`、`role`（默认 `operator`）
  - `accountRoleInputSchema`：`{ role }`
  - `accountPasswordResetSchema`：`{ password }`
- 文案集中在 `ACCOUNT_TEXT`（账号/角色/停用/重置密码的错误提示），页面不得自造中文。

## 5. API（t1，全部 `requireAuth + requireChannel('web') + requireRole('admin')`）

| 方法 | 路径 | 请求 | 响应 | 说明 |
|---|---|---|---|---|
| GET | `/api/v1/accounts` | — | `managedAccount[]` | 按用户名排序；`lastLoginAt` 取最近一次 `auth.login` 审计时间 |
| POST | `/api/v1/accounts` | `accountCreateSchema` | `managedAccount` | 默认 `operator`；用户名唯一；密码走统一规则 |
| PATCH | `/api/v1/accounts/:username` | `accountRoleInputSchema` | `managedAccount` | 改角色；降级最后一个启用 admin → 409 |
| POST | `/api/v1/accounts/:username/disable` | — | `managedAccount` | 停用即删除该账号全部会话 |
| POST | `/api/v1/accounts/:username/enable` | — | `managedAccount` | 启用后需重新登录 |
| POST | `/api/v1/accounts/:username/reset-password` | `accountPasswordResetSchema` | `managedAccount` | 改哈希 + `auth_epoch+1` + 删除全部会话，强制重新登录 |

错误码（`AppError.code`，均为中文 `message`）：

| 场景 | HTTP | code |
|---|---|---|
| 非 admin 调用账号管理 | 403 | `ROLE_NOT_ALLOWED` |
| 目标账号不存在 | 404 | `ACCOUNT_NOT_FOUND` |
| 用户名已存在 | 409 | `ACCOUNT_EXISTS` |
| 用户名格式不合法 | 422 | `USERNAME_RULE` |
| 密码规则不满足（12–72 字节且含字母数字） | 422 | `PASSWORD_RULE` |
| 停用自己 | 409 | `ACCOUNT_SELF_DISABLE` |
| 停用/降级最后一个启用 admin | 409 | `ACCOUNT_LAST_ADMIN` |
| 重复停用 / 重复启用 / 角色未变化 | 409 | `ACCOUNT_ALREADY_DISABLED` / `ACCOUNT_ALREADY_ENABLED` / `ACCOUNT_ROLE_UNCHANGED` |
| 停用账号登录（密码正确） | 403 | `ACCOUNT_DISABLED` |

## 6. 登录与鉴权（t1）

- `authenticate`：会话查询同时要求 `owner.disabled_at IS NULL` 与 `o.auth_epoch=s.epoch`；停用账号的残留令牌按 401 处理。
- 登录：先校验密码；**密码正确**且账号已停用才返回 403 `ACCOUNT_DISABLED`；密码错误仍返回 401，避免通过 403/401 差异探测账号是否存在。
- 登录成功写会话时 `role` 由 `owner.role` 给出；`/auth/me` 返回 `{ username, channel, role }`。
- Web 登录响应补 `role`；PDA/小程序登录响应沿用同一 `LoginResult`（含 `role`，`token` 仍在），端侧可读取但本批不展示。
- 现有账号迁移后 `role=admin`，登录、现有页面与接口权限不变。

## 7. 审计（t1）

| action | label | 危险 | 记录字段 |
|---|---|---|---|
| `account.read` | 查看账号列表 | 否 | — |
| `account.create` | 新增账号 | 否 | `username`、`role`、`disabled` |
| `account.disable` | 停用账号 | 是 | `username`、`role`、`disabled`、`sessionsRevoked` |
| `account.enable` | 启用账号 | 是 | `username`、`role`、`disabled` |
| `account.password-reset` | 重置账号密码 | 是 | `username`、`sessionsRevoked` |
| `account.role` | 调整账号角色 | 是 | `username`、`role` |

- `target_kind='account'`、`target_id=username`、`target_no=username`；`operator_log` 中不得出现密码、密码哈希、令牌。
- 写入命令（创建/停用/启用/重置/改角色）在**同一事务**内落审计；失败尝试按既有 `operation_attempts` 记录（`route-target` 新增 `/accounts` 规则）。
- 账号变更与审计的并发安全：命令事务内先按 `username` 升序 `SELECT ... FROM owner ... FOR UPDATE` 锁住全部账号行，再计算「剩余启用 admin」，避免两个管理员并发停用/降级把最后 admin 架空。

## 8. 测试（t1）

- 迁移：041 up 回填 admin、ENUM 拒绝非法角色、up 守卫（列已存在拒绝）、down 有 operator/停用数据拒绝、空库 down/up 结构一致。
- 账号管理：创建（默认 operator / 显式 admin / 重复用户名 / 用户名规则 / 密码规则）、列表含角色与最近登录、停用/启用/重置密码/改角色各 200 与重复操作 409。
- 守卫：非 admin 调用 403；停用自己 409；停用/降级最后一个启用 admin 409；两个 admin 时互相停用只剩一个后禁止再降级。
- 会话失效：停用后旧 Web 令牌 401、PDA/小程序令牌 401；重置密码后旧令牌 401；重新登录可用。
- 登录：停用账号密码正确 403、密码错误 401；现有 `owner` 登录 200 且 `role=admin`；PDA/小程序登录响应与 `/auth/me` 的 `role` 可读。
- 审计：六类 `account.*` 记录齐全、actor 正确、before/after 不含密码与哈希。

### 8.1 t2 路由守卫测试

- 反向：`account-role-matrix.test.ts` 对 34 条 admin-only 写路由逐条断言 403 `ROLE_NOT_ALLOWED`，并校验 403 失败尝试的 `actor`/`action`/`target_kind`/`error_code` 正确、仓管员无成功写审计。
- 正向：仓管员可入库登记、出库计划、盘点建单、PDA 扫码回传与结束扫码、Web 确认发货；成功动作审计 actor=仓管员；同一账号在 web/pda/miniapp 的 `role` 一致，admin 在三端仍为 admin。
- 不过度拦截：管理员对同一批 admin-only 路由不是 403（走到参数校验/正常处理），可读 `/maintenance/*` 与 `/accounts`。
- 迁移计数：041 成为最新迁移后，4 个按「最新迁移」逐次 down 的测试各补 1 次 down（041），不删断言、不放宽校验。

## 9. 边界与后续

- 本批 **不改** 库存/单据/扫码/盘点业务算法；t2 只加路由级角色守卫，不改命令与库存链路。
- 迁移应用到开发样本库、预览库与 PDA/小程序端侧改动不在本批；不写 `maozhi_dev_sample`。
- 角色中文名只允许「管理员」「仓管员」，界面零 `admin/operator` 原值；页面级隐藏由 t3 负责，API 以 403 为准。

## 10. Web 账号管理与角色可见性（t3）

### 10.1 账号页签（041 历史；P12 起迁出为独立页）

- 入口：系统维护页（`/maintenance`）第 4 个页签「账号」，顺序为 备份 / 健康 / 会计期间 / 账号。
- 整页仅管理员：`/maintenance/*` 全部路由已是 admin-only（t2），页面对仓管员显示 `Result 403` + 中文说明「只有管理员可以进入系统维护」，不渲染任何页签、也不发账号列表请求。
- 账号页签内容：
  - 列表列：用户名（当前登录账号加「当前登录」标记）、姓名、角色、状态（启用/停用）、最近登录（从未登录显示「从未登录」）、操作。
  - 新建：抽屉表单 用户名（2–32 位、以字母或数字开头）、姓名（可选）、初始密码、确认密码、角色（默认「仓管员」）。密码规则与登录共用 `passwordRuleError`。
  - 停用：二次确认（Popconfirm），提示「停用后该账号立即退出登录，且不能再登录」；当前登录账号的停用按钮禁用（API 仍以 409 `ACCOUNT_SELF_DISABLE` 兜底）。
  - 启用：直接调用，提示需要对方重新登录。
  - 重置密码：弹窗提示「重置后该账号在网页端、扫码枪与小程序上的登录都会失效」，提交后旧登录失效。
  - 调整角色：点「调整角色」打开独立弹窗，单选「管理员 / 仓管员」后二次确认提交（不使用行内 Select：列表刷新会打断 antd 下拉）；按会话角色渲染，改角色后立即按新角色取权限（API 每请求读 `owner.role`）。
- 成功后失效账号列表（`accountKeys`）；当前登录会话的角色缓存由 `authKeys.session` 的 staleTime（30s）决定：管理员自我降级或重置自己密码后，页面最多 30s 仍显示旧角色，所有管理员写接口以 403 `ROLE_NOT_ALLOWED` 兜底、无越权（登记 AF-MU-2，本批不扩代码）。失败文案按契约中文直出：`features/accounts` 的错误经 `api/account-error.ts` 白名单显示「用户名已被使用，请换一个」「该账号没有此操作权限，请联系管理员」「系统至少保留一个启用的管理员…」等，不退化成通用「保存冲突」。

> **P12 取代（2026-12-11）**：本节“账号页签在 `/maintenance`”的入口位置由 P12-2 取代——账号管理改为独立可见路由 `/system/accounts`（admin），`/maintenance?tab=accounts` replace 到该页；账号列表/表单/错误文案/最后管理员保护继续沿用本节与 `features/accounts`。侧栏「系统维护」对 operator 的隐藏也由 P12-2 落地（041 的 AF-MU-4 边界关闭）。

### 10.2 admin-only 入口隐藏

`apps/web/src/features/auth/role-gate.tsx` 提供 `useIsAdmin()`（读会话 `role`）。仓管员不渲染以下入口（API 仍以 403 兜底）：

| 范围 | 隐藏的入口 |
|---|---|
| 入库/出库详情 | 撤销/作废（`LifecyclePanel`）、数量更正（`CorrectionDetailActions`）、业务日期更正（`DateCorrectionPanel` 的编辑入口；历史仍可读） |
| 列表批量操作 | 「批量撤销」（保留选中数量与清空选择） |
| 出库发货 | 短关；「完成发货」仍保留 |
| 库存 | 「调整库存」（库存列表与来源明细两处的操作列/按钮） |
| 基础资料 | 新增/编辑/停用、商品/批次导入（模板/预览/确认）、联系人抽屉入口、批次新建/编辑/停用、字段配置新建/编辑/停用、车辆新建/编辑/停用、「重跑索引回填」；只读列表与自定义字段筛选保留 |
| 条码目录 | 发布 / 放弃 / 重建整版（上传形成候选仍保留） |
| 系统维护 | 整页（含备份、健康、会计期间关账/重开、账号） |
| 单据编号 | 当前只有只读预览，无写入口；将来落地写表单时必须 admin-only |

- 仓管员保留：建单/改计划、清点与扫码记录、PDA 回传、确认入库、确认发货与完成发货、盘点全流程、查询与导出、消息与个人设置。
- 隐藏只影响页面入口，不改变 API 口径：任何入口绕过都以 403 `ROLE_NOT_ALLOWED` + 中文提示为准。
- **已知边界（非阻塞）**：侧栏「系统维护」菜单项未按角色隐藏（本批只要求页签与按钮隐藏）；仓管员点击后由 `/maintenance` 页内 403 说明兜底，且 `maintenance/*` API 全部 403。若后续要求菜单级隐藏，另开小批（登记 AF-MU-4）。

### 10.3 测试（t3）

- `tests/e2e/accounts.spec.ts`：
  - 管理员：账号页签默认角色「仓管员」创建、重复用户名的中文提示、停用/启用、重置密码、调整角色，列表即时更新；出 1440/1280 截图并断言无整页横向滚动。
  - 仓管员：`/accounts` GET 与 POST 均 403 `ROLE_NOT_ALLOWED`（中文）；`/maintenance` 显示中文 403 说明且无「账号」页签；基础资料不显示新增/导入、库存不显示调整库存；出入库仍可建单与确认入库，且看不到撤销/更正入口。
- `tests/e2e/impact-map.json` 增加 `apps/web/src/features/accounts/` → `accounts.spec.ts`，并在 `apps/web/src/features/auth/` 追加该 spec（fail closed 要求）。
- 既有 E2E 以管理员（`owner`）运行，隐藏逻辑不改变其可见入口；未删断言、未放宽阈值、未加 retries。

## 11. P12 账号身份修订（2026-12-11）

### 11.1 路由与角色

- 系统管理 3 入口：`/audit`（operator 可读/导出）、`/system/accounts`（admin）、`/maintenance?tab=health|backup|period|advanced`（admin）。
- operator 不显示账号管理/系统维护；直达 URL 中文 403；API 继续 `requireRole('admin')`。角色矩阵与 041 一致，不新增权限点。
- 账号管理页保持：新建（默认仓管员）、停用/启用、重置密码、调整角色、最后启用管理员保护、不能停用自己、不可删除账号。

### 11.2 新增能力（P12-1）

- 渠道会话 TTL：Web/小程序 8 小时、PDA 30 天（服务端预留；P12-5 冻结）。
- `account_wechat_binding`（迁移 059）：OpenID 只存 HMAC-SHA256；一个 OpenID 一个账号、一个账号一个有效 OpenID；冲突中文 409，不自动覆盖。
- 密码重置：撤销全部会话 + 解绑小程序（同一事务）；停用撤销会话、绑定保留但拒绝登录；启用不恢复旧会话。
- 管理员可解绑微信；本人可在小程序解绑（P12-4 端侧冻结，服务端接口先可用）。
- 账号列表新增 `miniappBound`、`miniappAvailable`、`miniappLastLoginAt`；不返回 OpenID/hash/appid。
- 队列账号：服务端 `scan_facts.recorded_by` 即为归属；异账号重传 409 零写入，不提供改归属接口；PDA 本地 Room `account` 归 P12-5。

### 11.3 不变量

- 密码/哈希/OpenID/token/session_key 不进审计、列表、日志。
- 账号写接口 admin-only；operator 的审计只读与导出按 041 现状保留，P12 不收紧。
- 不新增角色/权限点；不做 RBAC/SSO/多租户/组织架构/账号删除/旧系统账号迁移。
- B9 打印配置不在 P12；P12-4/P12-5 端侧不在本批。

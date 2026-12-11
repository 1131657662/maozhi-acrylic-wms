# 系统管理 + 账号身份 + Web 壳（P12 执行计划 · 定稿）

> 状态：**2026-12-11 requirements 定稿；未实现，未改产品代码/测试/迁移，未应用数据库，未合并/未 push。**
> 基线：**`master 2cd9ae8c`**（P11 资料与配置已合并；预览按队长口径 P11）。工作区 `.local/p12-work`、分支 `codex/p12-system-mgmt`，均从 `2cd9ae8c` 新建。
> 本批只做 **P12-1 / P12-2 / P12-3 / P12-6**。**P12-4 小程序 OpenID 绑定端侧、P12-5 PDA 持久化登录端侧冻结，不在本批实现**；**B9 打印配置既不在 P11 也不在 P12**。
> 组级规则：P12 是一个合并发布单元；子批只做冒烟 + 定向验证，组末在**含 P6–P12 累计代码 + closeout docs 的候选 SHA** 上做一次完整 L3；详见 `AGENTS.md`「P12 组级 L3」与 `docs/TEAM_TEST_GOVERNANCE.md` §22。

---

## 1. 范围与冻结边界

| 批次 | 工作流 | 本批 | 范围 | 依赖 |
|---|---|---|---|---|
| P12-1 | ID-1 账号身份后端 | **实现** | 渠道会话 TTL、`account_wechat_binding`（059）、OpenID 绑定/解绑/冲突、重置/停用联动、队列账号归属、审计、旧库降级 | 先做；迁移 **059** |
| P12-2 | SM-1 系统管理 IA | **实现** | 3 入口、账号管理独立页、操作记录增强、角色可见性 | P12-1（账号列表绑定状态） |
| P12-3 | OPS-1 系统维护页 | **实现** | 4 tabs + URL、默认健康、备份/期间口径、高级库存切换危险区 | P12-2（同一壳的页内结构） |
| P12-6 | SHELL-1 Web 壳 | **实现** | 展开 208 / 折叠 64 六组、hover/focus 浮层、topbar 环境标识、面包屑带组、角色过滤 | **必须在 P12-2 最终菜单数据之后验收** |
| P12-4 | MP-1 小程序绑定 | **冻结** | 端侧 `wx.login`/静默登录/解绑/“我的”页/隐私文案不做；后端绑定能力已由 P12-1 提供 | 解冻后另批；依赖 P12-1 |
| P12-5 | PDA-1 持久化登录 | **冻结** | 端侧 7 天无操作、操作中不踢、401 延迟登录、Room `account` 列、队列恢复不做；服务端 PDA 30 天 TTL 由 P12-1 预留 | 解冻后另批；依赖 P12-1 |
| B9 | 打印配置 | **排除** | 不实现 `/print-config`，不新增路由/侧栏/API/表/占位页 | 独立排期 |

冻结口径：

1. **P12-4/P12-5 不在本批任务卡、不在候选、不在验收、不在 L3 失败判定**；本批不得修改 `apps/miniapp`、`apps/pda` 的登录/会话/队列代码与 Room schema。
2. P12-1 的 `/api/v1/miniapp/*` 是**服务端能力**，可在无真实 appid/AppSecret 的环境用注入的 `code2Session` 测试替身验收；**P12-1 不宣称小程序已可绑定登录**。
3. P12-1 服务端按渠道签发 TTL，**PDA 30 天为服务端预留**；P12-5 未解冻前不宣称 PDA 端到端持久登录可用。
4. B9 的 `/print-config` 全仓零实现；P12 后侧栏为 23 项，B9 将来落地为 41 path / 侧栏 24（不得提前占位）。

---

## 2. 已定稿（不再作为开发讨论项）

- 系统管理 **3 个一级入口**：操作记录 `/audit`、账号管理 `/system/accounts`、系统维护 `/maintenance?tab=health|backup|period|advanced`。
- 账号管理**独立页**；仓管员 operator **不显示**账号管理/系统维护，只保留操作记录只读；服务端 403 兜底。
- 系统维护 **4 tabs 写 URL**，默认 `health`；`?tab=accounts` → `/system/accounts`，`?tab=bucket-switch` → `?tab=advanced`；库存切换收进高级危险区，默认折叠。
- Web 壳：展开 **208px** 六组文字标题 + 当前组展开；折叠 **64px** 只显示 **6 个分组图标** + hover/focus/click 浮层选项；环境标识移到 **topbar**；面包屑 `工作台 › 业务组 › 当前页`；**不做**全局搜索/命令面板、不在 topbar 加“新建”。
- 小程序 OpenID 绑定账号，不采集/不存昵称、头像、手机号、`session_key`；OpenID 只存 HMAC-SHA256。
- PDA 本地 7 天无操作、服务端 30 天绝对上限；操作中不踢；登出/过期清 token 不清队列（P12-5 解冻后实现）。
- 队列绑定账号：换账号不续传旧队列、不删除旧队列；管理员不能把 A 队列归 B。
- 密码重置：撤销全部会话 + 解绑小程序（同一事务）；停用撤销会话、绑定保留但拒绝登录；启用不恢复旧会话。
- 打印配置留在「资料与配置」设计归属，B9 独立排期，不并入系统管理。
- 不做复杂 RBAC、权限点配置、SSO、多租户、组织架构、账号删除、旧系统账号迁移。

---

## 3. 路由 / 角色 / 页面计数（实施后实测复核）

### 3.1 计数

| 项 | 基线 `2cd9ae8c`（实测） | P12 目标 | 变化 |
|---|---:|---:|---|
| `routes.ts` path（含 `/*`） | **39** | **40** | `+1` `/system/accounts`（可见） |
| `hideInMenu` | **15** | **15** | 0（不新增隐藏路由） |
| 侧栏项 | **22**（总览 2 / 出入库 2 / 库存 6 / 报表 7 / 资料与配置 3 / 系统管理 2） | **23**（2/2/6/7/3/**3**） | 系统管理 `+1` |
| 报表分析 | **7** | **7** | 0 |
| 业务页 | 37 = 22 侧栏 + 2 页头 + 13 隐藏 | **38 = 23 侧栏 + 2 页头 + 13 隐藏** | `+1` |
| 迁移文件 / 最新号 | **116 / 058** | **118 / 059** | `+1` 组（up/down） |
| B9 将来（不在本批） | — | 41 / 15 / 24 / 7 | `/print-config` |

- **唯一新增路由** `/system/accounts`（可见、admin）；`/maintenance` 路径不变；不新增隐藏路由、不建第三级菜单、不改报表组顺序。
- `/system/document-numbering` 保持 P11 的隐藏重定向；不在 P12 恢复或删除。
- `sidebar-ia.spec.ts` 须同步：23 个可见 `a`、系统管理 3 项、40 path / 15 hide、六组名称与顺序不变；不得删断言/放宽阈值。

### 3.2 角色与可见性

| 入口/能力 | 管理员 admin | 仓管员 operator |
|---|---|---|
| 操作记录 `/audit` | 可读、可导出、详情折叠区脱敏原值 | 可读、可导出（继承 041 既有查询/导出口径；P12 不收紧） |
| 账号管理 `/system/accounts` | 新建/停用/启用/重置/改角色/解绑微信 | **不显示侧栏项**；直达 URL 中文 403；API 全部 403 `ROLE_NOT_ALLOWED` |
| 系统维护 `/maintenance` | 4 tabs 全部 | **不显示侧栏项**；直达 URL 中文 403；API 全部 403 |
| 高级·库存切换 | 仅管理员；默认折叠；现有守卫不放宽 | 不可见 |
| 小程序绑定状态/解绑 | 仅管理员（账号管理页） | 不可见 |

- P12-2 只做入口与展示过滤；不新增角色、不新增权限点；`requireRole('admin')` 继续是唯一服务端守卫。
- 041 的导出矩阵（operator 可导出查询类）继续有效；P12 不改变 `/web/exports` 权限。

---

## 4. P12-1 账号身份后端（可执行规格）

### 4.1 身份模型

- `owner` 仍是唯一账号主体：`username`、`password_hash`、`display_name`、`role`、`disabled_at`、`auth_epoch` 不变。
- 新增外部绑定表 `account_wechat_binding`（059）；不往 `owner` 加 OpenID 字段。
- 一个账号在三端角色一致；OpenID 不是密码、不是 token；会话仍由本系统签发。

### 4.2 会话 TTL（按渠道）

| 渠道 | 服务端有效期 | 说明 |
|---|---|---|
| `web` | **8 小时** | 现有行为不变 |
| `miniapp` | **8 小时** | 绑定有效时可由 OpenID 静默续签新会话 |
| `pda` | **30 天** | **服务端预留**；P12-5 未解冻，不宣称端侧持久登录 |

- 契约集中定义 `SESSION_TTL_MS = { web: 8h, miniapp: 8h, pda: 30d }`，登录按渠道取 `expiresAt`；`sessions.expires_at/epoch` 已有，**不新增列、不改 059 表结构**。
- `authenticate` 继续同时校验：`expires_at > now`、`owner.disabled_at IS NULL`、`owner.auth_epoch = session.epoch`；任一不满足返回 401。
- 允许同一账号多会话；停用/重置删除该账号全部会话；PDA 30 天不改变“重置/停用立即失效”。

### 4.3 迁移 059（唯一 P12 迁移）

`api/migrations/059_account_wechat_binding.up/down.sql`：

```text
account_wechat_binding
  id             CHAR(36) PK
  owner_id       VARCHAR(80) NOT NULL -> owner(username) ON DELETE RESTRICT
  appid          VARCHAR(64) NOT NULL
  openid_hash    CHAR(64) NULL          -- active: HMAC-SHA256 hex；revoked: NULL
  status         VARCHAR(16) NOT NULL CHECK(status IN ('active','revoked'))
  bound_at       DATETIME(3) NOT NULL
  last_login_at  DATETIME(3) NULL
  unbound_at     DATETIME(3) NULL
  created_at     DATETIME(3) NOT NULL
  updated_at     DATETIME(3) NOT NULL
  UNIQUE(owner_id, appid)               -- 一个账号一个 appid 一行（解绑后原行复用）
  UNIQUE(appid, openid_hash)            -- 一个 OpenID 只绑一个账号；NULL 不占唯一键
  INDEX(status)
  CHECK ((status='active'  AND openid_hash IS NOT NULL AND unbound_at IS NULL)
      OR (status='revoked' AND openid_hash IS NULL     AND unbound_at IS NOT NULL))
```

- **不存 OpenID 明文**；`openid_hash = HMAC-SHA256(serverKey, appid + ':' + openid)` 的 64 位小写十六进制。
- 解绑时 `status='revoked'`、`openid_hash=NULL`、`unbound_at=now`；同一 `(owner_id, appid)` 再次绑定复用原行，因此一个账号一个 appid 只有一行；同一 OpenID 解绑后可绑定到另一个账号（新行）。
- `migrate.ts` 注册 059；up preflight 在表已存在时拒绝；down 在存在任何绑定行（含 revoked）时拒绝；空库 down/up 结构一致。
- **必须同步所有硬编码“最新迁移”的测试**（迁移链 down 次数、旧库断言等）；P11 R1 的 `migration-chain.test.ts` 教训同样适用。
- 不新增 `scan_facts.account`（`recorded_by` 已是账号归属）；`scan_submissions` 当前不承载队列账号，不加列；PDA 本地 Room `account` 列归 P12-5。

### 4.4 OpenID 绑定 API 与流程

| 方法 | 路径 | 渠道/权限 | 说明 |
|---|---|---|---|
| POST | `/api/v1/miniapp/login` | miniapp | 传 `code`；换 OpenID → 查 active 绑定 → 签发 8h 会话；未绑定 **409 `MINIAPP_BIND_REQUIRED`** |
| POST | `/api/v1/miniapp/bind` | miniapp | `code + username + password`；校验后建立/复用绑定并签发会话；写 `account.wechat.bind` |
| POST | `/api/v1/miniapp/unbind` | miniapp | 当前会话解绑；置 revoked + 删除该账号 miniapp 会话；写审计 |
| POST | `/api/v1/accounts/:username/unbind-wechat` | web + admin | 管理员解绑；置 revoked + 删除该账号 miniapp 会话，**不删除 Web/PDA 会话** |
| GET | `/api/v1/accounts` | web + admin | 增加 `miniappBound`、`miniappAvailable`、`miniappLastLoginAt`；不返回 OpenID/appid/hash |
| POST | `/api/v1/accounts/:username/reset-password` | web + admin | 见 §4.5 |

- `WECHAT_APPID`/`WECHAT_APPSECRET`/`WECHAT_OPENID_HMAC_KEY` 只在服务端；未配置返回 **503 `WECHAT_NOT_CONFIGURED`**，不 500。
- `code2Session` 超时/失败 → **503 `WECHAT_UNAVAILABLE`**；code 失效 → **401 `WECHAT_CODE_INVALID`**；不泄露上游错误原文。
- 绑定/登录沿用登录限流（15 分钟 20 次/IP）；冲突 409 `WECHAT_ALREADY_BOUND`/`ACCOUNT_ALREADY_BOUND`，不自动覆盖。
- 停用账号：密码正确也 403 `ACCOUNT_DISABLED`；静默登录同样 403；绑定保留。
- 绑定/解绑/静默登录在同一事务内写绑定行、会话与审计。

### 4.5 重置 / 停用 / 启用 / 解绑联动

| 动作 | 事务内行为 | 审计 |
|---|---|---|
| 重置密码 | 改 `password_hash`、`password_changed_at`、`auth_epoch+1`；删该账号**全部**会话；将该账号 active 绑定置 revoked | `account.password-reset`，`sessionsRevoked:true`、`wechatBindingRevoked:true` |
| 停用 | 写 `disabled_at`；删全部会话；**绑定保留 active** | `account.disable`，`sessionsRevoked:true`、`wechatBindingRevoked:false` |
| 启用 | 清 `disabled_at`；不恢复旧会话、不自动签发 | `account.enable` |
| 管理员解绑微信 | active 绑定置 revoked；删该账号 miniapp 会话；Web/PDA 会话保留 | `account.wechat.unbind`，`sessionsRevoked:'miniapp'` |
| 小程序自助解绑 | 同上（以当前 miniapp 会话账号为准） | `account.wechat.unbind`，actor 为本人 |

- 保持：最后一个启用管理员不能停用/降级；不能停用自己；账号不可删除；密码规则 12–72 字节且含字母数字；账号写接口 admin-only。
- 重置/停用/解绑均先按既有 `lockAccounts` 顺序锁 `owner`，再做绑定与会话变更。

### 4.6 队列账号归属（服务端）

- 服务端事实 `scan_facts.recorded_by` 就是创建账号；P12-1 明确并测试：
  - 同一 UUID + 相同正文由**原账号**重传：幂等返回原结果，不新建、不改正文、不改 `recorded_by`。
  - 同一 UUID 由**其他账号**重传：**409 `SCAN_FACT_OWNER_MISMATCH`**（“该扫码记录属于其他账号，不能由当前账号补传”），零写入。
  - 幂等键已按 `scope:actor:key` 隔离，跨账号不会命中他人幂等结果；不新增“管理员改队列账号”接口。
- P12-5 解冻后再做 PDA 本地 Room `account` 列、换账号提示与同账号续传；本批只在服务端守住“不误归、不误传”。

### 4.7 审计

| 事件 | 触发 | 记录 |
|---|---|---|
| `auth.login`（已有） | 密码登录/OpenID 静默登录 | 渠道；`method: 'password' \| 'wechat'`；role；**不记录** OpenID/password/token/session_key |
| `account.wechat.bind`（新增） | 首次绑定/重新绑定 | target=username；appid 可记；不记 openid/hash |
| `account.wechat.unbind`（新增） | 管理员/本人解绑 | target=username；`sessionsRevoked:'miniapp'`；不记 openid |
| `account.password-reset`（已有） | 重置 | 增加 `wechatBindingRevoked:true` |
| `account.disable/enable/role/create`（已有） | 账号管理 | 保持 |

- 列表/导出不得出现 OpenID、hash、密码、token、`session_key`；账号安全分类把 `account.wechat.*` 归入“账号与安全”。

### 4.8 契约、权限、旧库与回滚

- 契约（`packages/contracts`）：`managedAccountSchema` 增 `miniappBound: boolean`、`miniappAvailable: boolean`、`miniappLastLoginAt: string | null`；新增 `miniappLoginSchema`/`miniappBindSchema`；文案集中 `AUTH_TEXT/ACCOUNT_TEXT`。
- 权限：账号写接口与解绑接口 `web + admin`；小程序接口 `miniapp` 渠道；不新增权限点。
- 旧库（059 未应用）：`GET /accounts` 仍可用，返回 `miniappAvailable:false`、`miniappBound:false`、`miniappLastLoginAt:null`；页面显示“未接入”。`reset-password`/`unbind-wechat`/`/miniapp/*` 返回 **409 `SCHEMA_NOT_MIGRATED`**；新建/停用/启用/改角色继续可用；不返回 500。
- 回滚：059 down 有绑定行拒绝；down 后账号基础 CRUD 不受影响；不回滚审计历史。
- OpenAPI 用 `npm run openapi` 同步；不手写过期契约。

### 4.9 P12-1 测试与验收

- 迁移：059 up/down/再 up；表已存在 up 拒绝；有绑定行 down 拒绝；空库 down/up 结构一致；所有“最新迁移”链测试补 059。
- 会话 TTL：web/miniapp 8h、pda 30d；过期 401；disabled 401；epoch 不一致 401；reset 后三端令牌 401；停用后旧令牌 401。
- 绑定：首次绑定成功；静默登录成功；一个 OpenID 一个账号、一个账号一个有效 OpenID；冲突中文 409；停用 403；解绑后回到 BIND_REQUIRED；重置后绑定撤销、需重新绑定；管理员解绑只终止 miniapp 会话。
- 账号列表：绑定状态/最近小程序登录正确；不返回 OpenID/hash；旧库 `miniappAvailable:false` 且 reset 409。
- 队列：原账号重传幂等；异账号重传 409 零写入；无改队列归属接口。
- 审计：bind/unbind/reset 齐全；actor 正确；不含密码/OpenID/token/session_key。
- code2Session 用注入替身，无真实微信网络/凭据。

---

## 5. P12-2 系统管理 IA（可执行规格）

### 5.1 入口与路由

```text
系统管理
  操作记录        /audit
  账号管理        /system/accounts      ← 新增一级入口（admin）
  系统维护        /maintenance?tab=health|backup|period|advanced
```

- `/system/accounts` 可见、admin；侧栏系统管理组顺序：`/audit` → `/system/accounts` → `/maintenance`；六组名称/顺序不变。
- 账号管理页不是 `/maintenance` 的页签；`/maintenance?tab=accounts` 必须 replace 到 `/system/accounts`，不得保留第二入口。

### 5.2 账号管理页

- 页头：图标 + 标题「账号管理」+ 说明（只有管理员/仓管员两种角色；停用/重置会结束全部登录；小程序重置后需重新绑定）。
- 列表列：用户名（当前登录标记）、姓名、角色、状态、最近登录、小程序（已绑定/未绑定/未接入 + 最近小程序登录）、操作。
- 操作：新建账号（抽屉，默认仓管员）、调整角色（独立弹窗）、停用/启用（Popconfirm）、重置密码（写明 Web/PDA/小程序全部失效且小程序需重新绑定）、解绑微信（危险二次确认；未绑定/未接入禁用）。
- 不显示 OpenID/hash/appid/内部 ID；不提供账号删除、角色 CRUD、权限点配置。
- 保持最后启用管理员保护、不能停用自己；错误文案按契约中文直出。

### 5.3 操作记录（轻量增强）

- 顶部结论：记录数、失败数、涉及对象、危险操作；快捷分类 业务操作 / 账号与安全 / 配置变更 / 全部；默认近 7 天。
- 筛选保留时间/类型/结果/操作人/关键字；列表/时间线/详情/导出保留；**不提供删除/清理日志**；原始数据只在登录态详情折叠区脱敏展示。
- operator 继续可只读查询/导出；admin 额外可见账号安全事件，不新增写操作。

### 5.4 P12-2 验收

- 管理员侧栏 3 项；operator 侧栏只有「操作记录」，账号管理/系统维护不渲染。
- `/system/accounts` 可直达、可收藏、刷新保持；`/maintenance?tab=accounts` replace 到账号页。
- 账号列表含小程序绑定状态；重置/解绑联动文案正确；最后管理员/不能停用自己回归。
- operator 直达 `/system/accounts` 与 `/maintenance` 显示中文 403，不发账号/维护请求。
- 操作记录 4 分类、默认 7 天、详情/导出可用；1440/1280 无页面横向滚动。

---

## 6. P12-3 系统维护 4 tabs（可执行规格）

| tab | URL | 内容 | 默认 |
|---|---|---|---|
| 健康 | `?tab=health` | 总体状态「正常/注意/故障」+ 数据库/磁盘/最近备份/消息扫描/HTTP 采集 | **是** |
| 备份与恢复 | `?tab=backup` | 任务 / 文件 / 策略；恢复独立危险入口 | 否 |
| 会计期间 | `?tab=period` | 当前期间、状态、待处理单据、快照、关账/重开 | 否 |
| 高级 | `?tab=advanced` | 库存切换危险区，默认折叠；仅管理员 | 否 |

- `/maintenance`（无 `?tab`）显示健康，不改写 URL；点击 tab 写 `?tab=`（push）；刷新/收藏/分享保持；未知 `tab` replace 到 `/maintenance`。
- 旧 `?tab=accounts` → `/system/accounts`（replace）；旧 `?tab=bucket-switch` → `?tab=advanced`（replace）。
- 健康：未接入采集器显示「未接入」，不显示「不支持」红色故障语义；故障给中文原因/下一步，不显示堆栈。
- 备份：保留现有任务/文件/策略能力；「立即备份」为该 tab 唯一主操作；恢复从独立危险入口进入，二次确认 + 原因，失败保留报告。
- 会计期间：关账/重开二次确认；重开写原因；说明影响入库/出库/调整/报表；历史快照不删除；不从页面改历史单据。
- 高级：库存切换默认折叠/关闭；展开后仍需现有前置条件；未满足时禁用；**不放宽、不改写库存切换 API/写链**。
- 页面仅管理员；operator 直达中文 403，不渲染 tabs；不新增 API/迁移/权限点。

---

## 7. P12-6 Web 壳（可执行规格）

### 7.1 尺寸与结构

- 48px topbar 固定；208px 展开侧栏 / 64px 折叠侧栏；内容边距 24；不加第二行。
- 六组名称与顺序不变；组 → 项两级；系统管理 3 项；不做第三级/收藏夹/最近访问。

### 7.2 展开态（208）

- 六组文字标题（12px 弱色、不可点击成页面）；组内项 32px、间距 2px；active 项浅底 + 左侧 2px 主色条；hover/focus-visible 可见。
- **默认展开策略**：有持久化状态 → 恢复；无 → **只展开当前路由所在组**；路由切换自动展开当前组；用户手动展开的其他组保留；不再默认六组全开。
- 1280×800 菜单区内部滚动；环境标识移到 topbar 后，侧栏 footer 只保留折叠控制，不随菜单滚走。

### 7.3 折叠态（64）

- 只显示 **6 个分组图标**（总览/出入库/库存/报表/资料与配置/系统管理），**不是 23 个选项图标平铺**；分组图标 16–18px 居中，active 组有明确状态（主色底/左侧条/圆点三选一）。
- hover / focus / click 分组图标，右侧浮层显示该组选项：面板宽 200–220px，标题为组名，选项保留图标 + 中文名 + badge + active；不覆盖 topbar。
- 键盘：`Enter/Space` 打开，`↑/↓` 移动，`Escape` 关闭，焦点离开关闭；触摸点击可打开；路由切换后面板关闭。
- 展开态分组标题不显示图标；折叠态才显示；`aria-label`/`aria-haspopup`/`aria-expanded`/tooltip 齐全。
- 当前项由 active 组图标 + 面包屑 + 页面标题 + 浮层 active 补偿。

### 7.4 topbar

- 品牌 208（点击回工作台）→ 面包屑 `工作台 › 业务组 › 当前页`（业务组与 `SIDEBAR_GROUPS` 共用映射；当前页 `aria-current="page"`；1280 中间项可截断）→ 环境 chip → 消息铃铛 → 账号菜单。
- 环境 chip：`本地验证`（非生产，amber）/`生产`（production，中性或红色强调，按现有 token）；不显示服务器地址/数据库名/token；原侧栏底部环境标识移除。
- 消息：保留铃铛 + 真实未读 badge，点击 `/messages`；未读数失败显示「—」不是 0。
- 账号菜单：个人信息/修改密码/登录设备/退出登录；顶部显示姓名/用户名与角色；不放切换账号。
- **不做**：全局业务搜索/命令面板、topbar“新建”按钮、第二行工具栏、帮助/客服/语言/应用切换器。

### 7.5 依赖与验收

- **必须在 P12-2 最终菜单数据（系统管理 3 项、23 项）之后验收**。
- 验收：208 六组文字 + 当前组展开；64 六个分组图标 + 浮层（hover/focus/click/键盘/触摸）；分组标题展开态无图标、折叠态有图标；面包屑带组；环境 chip 在 1280/1440 常驻；管理员六组、operator 系统管理只有操作记录；1280/1440 不覆盖 topbar、不横向滚动、不遮 footer；消息/账号菜单四项齐全；不新增组/第三级/全局搜索/新建。

---

## 8. 任务拆分与依赖（执行时按队长派发为准）

| 任务 | 内容 | 依赖 |
|---|---|---|
| T1 | requirements/设计定稿（本文件与关联规格、台账、计数、组级规则） | — |
| T2 | P12-1 后端：059 + 会话 TTL + 绑定 API + 重置/解绑 + 队列归属 + 审计 + 契约 | T1 |
| T3 | P12-1 独立验证（迁移 up/down、API 单测、旧库 409、定向回归） | T2 |
| T4 | P12-1 评审（后端/契约/迁移/安全） | T3 |
| T5 | P12-2 Web：3 入口、账号独立页、操作记录增强、角色过滤 | T4 |
| T6 | P12-2 独立验证 + 评审 | T5 |
| T7 | P12-3 Web：4 tabs/URL/默认健康/高级危险区 | T6 |
| T8 | P12-3 独立验证 + 评审 | T7 |
| T9 | P12-6 Web 壳：208/64 六组、浮层、环境 chip、面包屑、角色过滤 | **T6/T8（最终菜单数据）** |
| T10 | P12-6 独立验证 + 评审 + 三页/壳设计理念审计（非实现者） | T9 |
| T11 | 候选分支、完整组级 L3、closeout docs、回写 | T10 |

- P12-4/P12-5/B9 不建实现任务卡；子批只跑 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审；**禁止子批完整 test/完整 E2E**；全量只留组级 L3。

---

## 9. 验收总表

| 批次 | 验收 |
|---|---|
| P12-1 | 059 up/down/再 up；web/miniapp 8h、pda 30d（服务端）；disabled/epoch/过期 401；绑定/静默登录/冲突/解绑/重置联动；账号列表绑定状态且不泄露 OpenID；队列原账号幂等/异账号 409 零写入；审计齐全；旧库中文 409 不 500 |
| P12-2 | 管理员 3 入口、operator 只见操作记录；`/system/accounts` 直达/收藏/刷新；旧账号 tab replace；账号列表/新建/停用/启用/重置/改角色/解绑；最后管理员/不能停用自己；操作记录 4 分类/7 天/详情/导出；1440/1280 无横滚 |
| P12-3 | 4 tabs 写 URL、默认 health、刷新/收藏/分享保持；`?tab=accounts`/`?tab=bucket-switch` 重定向；健康总体状态 +「未接入」；备份恢复危险入口；期间影响说明；高级默认折叠且只管理员；库存切换写链不变 |
| P12-6 | 208 六组标题 + 当前组展开；64 六分组图标 + hover/focus/click/键盘/触摸浮层；环境 chip 常驻 topbar；面包屑带组；operator 系统管理只有操作记录；1440/1280 无横滚/不遮 footer；无全局搜索/新建 |
| P12-X | 计数 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**；迁移 **118 文件（59 组）/ 最新 059**；B9 零实现；P12-4/P12-5 端侧零改动；主工作区未改；不合并/不 push |

---

## 10. 组级 L3 与设计理念审计（P12）

1. **子批只做冒烟 + 定向验证**：`check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审；**禁止**子批完整 `npm run test` / 完整 `npm run test:e2e`，不得把子批 L2 当组级 L3。
2. **组末一次完整 L3**：P12-1/2/3/6 全部完成、验证/评审与设计审计通过后，由基线 `2cd9ae8c` 建候选分支，`--no-ff` 合并 `codex/p12-system-mgmt`；候选必须含 **P6+P7+P8+P9+P10+P11+P12 累计代码 + 全部 closeout docs**；在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。
3. **closeout 文档入候选、L3 后不追加**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`PAGE_INVENTORY`/计数、`DECISION_LOG` 回写、设计审计结论与指针必须在候选 SHA 内；L3 通过后不得再追加任何提交（含 docs）；必须改则落新 SHA 重做完整 L3。
4. **失败先冻结再精准重跑**：trace/截图/JSON/API 日志复制到 `.local/evidence/p12-l3/<轮次>/`；分类产品/测试/环境/共享状态；单 spec → 单用例 → `--repeat-each=5`，记录通过数；repeat5 通过不覆盖首次失败。
5. **修复后新 SHA 完整 L3**：产品/测试/环境修复都落新提交；新 SHA 重做完整组级 L3，不得只重跑失败用例；同 SHA 同条件只允许一次常规 L3；每批默认最多 2 次，第 3 次须队长/用户批准并登记原因。
6. **设计理念审计（非实现者）**：组级 L3 前完成；审 `/audit`、`/system/accounts`、`/maintenance` 4 tabs 与 Web 壳展开/折叠；参考图不是像素稿；判定 aligned / acceptable deviation / principle gap；principle gap 未关闭不得进 L3；1440/1280 + 关键态截图存 `.local/evidence/p12-visual/`，审计报告 `.local/p12-visual-audit.md`（不进 Git）；审计通过 ≠ L3 通过 ≠ 可合并。
7. **范围与不变量**：唯一迁移 059；不新增权限点/角色；不改库存/单据/审计写链（审计只加事件）；B9 零实现；P12-4/P12-5 端侧零改动；数字/证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3/`；**不合并/不 push**，合并与预览需用户明确批准。

---

## 11. 不做

- P12-4 小程序端侧绑定/静默登录/隐私文案；“我的”页解绑入口。
- P12-5 PDA 端侧 7 天无操作、操作中不踢、401 延迟登录、Room `account` 列、队列恢复；PDA 真机验收。
- B9 打印配置（`/print-config`）、模板/别名/打印记录。
- 复杂 RBAC/权限点/SSO/多租户/组织架构/多级审批；账号删除/旧系统账号迁移。
- 微信昵称/头像/手机号、unionid、扫码登录 Web、多微信同时绑定。
- 报表/库存/出入库业务改造；库存切换业务口径/API/写链改动。
- 生产连接/写入、历史数据迁移、主工作区改动、合并/push。

---

## 12. 文档与证据索引

- 账号身份后端：[ACCOUNT_IDENTITY_SPEC.md](ACCOUNT_IDENTITY_SPEC.md)
- 小程序绑定（P12-4 冻结）：[MINIAPP_ACCOUNT_BINDING_SPEC.md](MINIAPP_ACCOUNT_BINDING_SPEC.md)
- PDA 持久化（P12-5 冻结）：[PDA_PERSISTENT_LOGIN_SPEC.md](PDA_PERSISTENT_LOGIN_SPEC.md)
- 系统管理分组：[SYSTEM_MANAGEMENT_GROUP_REVIEW.md](SYSTEM_MANAGEMENT_GROUP_REVIEW.md)
- Web 壳：[WEB_SHELL_REVIEW.md](WEB_SHELL_REVIEW.md)、[WEB_SIDEBAR_COLLAPSE_ANALYSIS.md](WEB_SIDEBAR_COLLAPSE_ANALYSIS.md)
- 实施条目：[MULTI_USER_SPEC.md](MULTI_USER_SPEC.md)、[WEB_UX_SPEC.md](WEB_UX_SPEC.md)、[PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md)、[PAGE_INVENTORY.md](PAGE_INVENTORY.md)
- 交接包：[SYSTEM_MGMT_DEV_HANDOFF.md](SYSTEM_MGMT_DEV_HANDOFF.md)
- 决策与批次：[DECISION_LOG.md](DECISION_LOG.md) P12D-1…P12D-18、[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)「P12 系统管理」、[PRODUCT_MASTER.md](PRODUCT_MASTER.md)
- 组级规则：[AGENTS.md](../AGENTS.md)「P12 组级 L3」、[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §22
- 页面效果图（仅布局参考，不进 Git）：`.local/evidence/system-management-pages/`、`.local/evidence/system-management-ia/system-management-ia-1600.png`、`.local/evidence/shell-redesign/`

> 本文件为 P12 requirements 定稿；未写产品代码/测试/迁移，未应用数据库，未合并/未 push。

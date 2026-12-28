# 账号与身份设计规范（后端）

> **状态：P12-1 定稿（2026-12-11），未实现；基线 `master 2cd9ae8c`，工作区 `.local/p12-work` / 分支 `codex/p12-system-mgmt`。**
> 范围：Web 账号、角色、密码、渠道会话 TTL、小程序 OpenID 绑定、PDA 会话服务端上限、离线队列账号归属、审计。
> 本批只实现 P12-1 服务端；**P12-4 小程序端侧绑定、P12-5 PDA 端侧持久化登录冻结，不在本批实现**；B9 打印配置不在本批。
> **P13-WX 注记（2026-12-19，用户 D1）**：P12-4 小程序端侧已解冻并纳入 **P13-WX WX-1**（`wx.login`/OpenID 绑定/静默登录/解绑/过期/退出）；P12-5 仍冻结。P12-1 服务端绑定/会话/059 规范继续生效；真实登录联调与真机受 appid/平台材料阻塞，详见 [P13_WX_SPEC.md](P13_WX_SPEC.md) §4.1 与 `DECISION_LOG` P13WX-1。
> 关联：[MULTI_USER_SPEC.md](MULTI_USER_SPEC.md)、[MINIAPP_ACCOUNT_BINDING_SPEC.md](MINIAPP_ACCOUNT_BINDING_SPEC.md)、[PDA_PERSISTENT_LOGIN_SPEC.md](PDA_PERSISTENT_LOGIN_SPEC.md)、[SYSTEM_MANAGEMENT_GROUP_REVIEW.md](SYSTEM_MANAGEMENT_GROUP_REVIEW.md)、[SYSTEM_MGMT_P12_PLAN.md](SYSTEM_MGMT_P12_PLAN.md)。

---

## 1. 身份模型

```
owner（Web 账号，唯一身份主体）
  username
  password_hash
  display_name
  role            admin / operator
  disabled_at
  auth_epoch
         │
         ├── sessions（Web / PDA / 小程序会话）
         └── account_wechat_binding（小程序 OpenID 外部绑定）
```

- 账号是唯一身份主体；角色只有管理员（admin）/ 仓管员（operator）。
- 密码只用于 Web/PDA 登录及小程序首次绑定；OpenID 不成为密码，不作为 token。
- 一个账号在三端角色一致；同一账号允许同时存在多个会话。
- 不建多租户、组织权限、复杂 RBAC、权限点配置、多级审批。

---

## 2. 会话策略

| 渠道 | 服务端有效期 | 客户端行为 | 本批 |
|---|---|---|---|
| Web | **8 小时** | 过期回登录页 | P12-1 实现 |
| 小程序 | **8 小时** | 绑定有效时 OpenID 静默登录可续签新会话 | P12-1 实现 |
| PDA | **30 天绝对上限** | 本地 7 天无操作过期；操作中不踢；登出不清队列 | **服务端预留**；P12-5 冻结 |

### 2.1 服务端

- `sessions` 现有 `channel`、`expires_at`、`epoch`、`id`、`created_at` 已可支持渠道 TTL，**P12-1 不新增列、不改表**。
- 契约集中定义渠道 TTL（`SESSION_TTL_MS = { web: 8h, miniapp: 8h, pda: 30d }`），登录按渠道计算 `expires_at`。
- `authenticate` 必须同时校验：`expires_at > now`；`owner.disabled_at IS NULL`；`owner.auth_epoch = session.epoch`。
- 密码重置 / 停用：删除该账号全部会话（现有行为）；重置另加解绑小程序（§4）。
- 允许同一账号多会话；账号页展示最近登录，不强制单设备。
- 登录时清理该账号已过期会话（现有行为）；不批量清理其他账号。

### 2.2 PDA 服务端预留（P12-5 冻结）

- P12-1 只把 `pda=30d` 写进服务端 TTL 映射并用单测覆盖；**不修改 PDA 客户端**。
- P12-5 解冻后再实现本地 `lastActivityAt`、7 天无操作、401 延迟登录、队列 `account` 与恢复流程；P12-1 不宣称 PDA 端到端持久登录可用。
- 设备时间只影响本地 7 天体验；服务端 `expires_at` + 账号状态才是最终授权。

---

## 3. 小程序 OpenID 绑定

### 3.1 表（迁移 059）

新增独立表 `account_wechat_binding`，不往 `owner` 加字段：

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
  UNIQUE(owner_id, appid)               -- 一个账号一个 appid 一行
  UNIQUE(appid, openid_hash)            -- 一个 OpenID 只绑一个账号；NULL 不占唯一键
  INDEX(status)
  CHECK ((status='active'  AND openid_hash IS NOT NULL AND unbound_at IS NULL)
      OR (status='revoked' AND openid_hash IS NULL     AND unbound_at IS NOT NULL))
```

规则：

- `openid_hash = HMAC-SHA256(WECHAT_OPENID_HMAC_KEY, appid + ':' + openid)`，64 位小写十六进制；**不存 OpenID 明文**。
- 解绑：`status='revoked'`、`openid_hash=NULL`、`unbound_at=now`，保留行与 `bound_at` 证据；释放 `UNIQUE(appid, openid_hash)`，同一 OpenID 可再绑定其他账号。
- 同一账号同一 appid 重新绑定：复用原行，更新 `openid_hash/bound_at/last_login_at`，清 `unbound_at`，置 `active`；不新增第二行。
- 不存微信昵称、头像、手机号、`session_key`；不向微信回传账号、密码、库存、单据。
- 管理端只返回「已绑定/未绑定/未接入」，不返回 OpenID/appid/hash。

### 3.2 状态与登录

| 状态 | 行为 |
|---|---|
| 未绑定 | `/miniapp/login` 返回 409 `MINIAPP_BIND_REQUIRED`；端侧要求用户名+密码后调 `/miniapp/bind` |
| 已绑定 | `code` → `code2Session` → `openid_hash` → active 绑定账号 → 校验启用 → 签发 8h 会话；更新 `last_login_at` |
| 已停用 | 绑定保留，但拒绝登录（403 `ACCOUNT_DISABLED`） |
| 密码重置 | 撤销全部会话 + 绑定置 revoked；下次重新输入新密码并绑定 |
| 管理员解绑 | 绑定置 revoked + 删除该账号 miniapp 会话；下次重新绑定 |
| 重新绑定 | 同账号同 appid 复用原行；同 OpenID 已绑其他账号则 409，不自动覆盖 |

### 3.3 冲突

- OpenID 已绑其他账号：**409 `WECHAT_ALREADY_BOUND`**「该微信已绑定其他账号，请先在原账号解绑或联系管理员」。
- 账号已绑其他 OpenID：**409 `ACCOUNT_ALREADY_BOUND`**「该账号已绑定其他微信，请先解绑」。
- 不自动覆盖、不静默迁移、不合并历史绑定。
- 解绑/重置/停用后再次绑定都走同一状态机；停用不自动解绑。

### 3.4 配置与安全

- `WECHAT_APPID`、`WECHAT_APPSECRET`、`WECHAT_OPENID_HMAC_KEY` 只来自环境配置，**不进仓库**；AppSecret 仅在服务端。
- 未配置 appid/secret：绑定/登录接口 **503 `WECHAT_NOT_CONFIGURED`**（中文），不 500、不假装成功。
- `code2Session` 超时/上游失败：**503 `WECHAT_UNAVAILABLE`**；code 失效/被使用：**401 `WECHAT_CODE_INVALID`**；不返回上游错误原文。
- 绑定/登录接口沿用登录限流（15 分钟 20 次/IP，`AUTH_POLICY`）；不新增独立限流表。
- 测试用可注入 `code2Session` 替身；L2/L3 不依赖真实微信网络与凭据。

---

## 4. 密码与重置

- 密码规则：12–72 字节，含英文字母和数字；哈希 bcrypt 12 rounds（现有）。
- 密码/哈希/OpenID/token 不进审计、列表、日志。
- 管理员可重置仓管员/管理员密码（受最后管理员/不能停用自己不变量约束）。
- 重置动作（同一事务）：
  1. 更新 `password_hash`、`password_changed_at`；
  2. `auth_epoch + 1`；
  3. 删除该账号全部 sessions；
  4. 该账号 active `account_wechat_binding` 置 revoked（`openid_hash=NULL`、`unbound_at=now`）；
  5. 写审计（不含密码/哈希/OpenID）。
- 重置后 Web/PDA/小程序全部失效；小程序必须重新输入新密码并绑定。
- 停用：删除全部会话；**绑定保留 active**，但登录 403；启用不恢复旧会话、不自动续绑。
- 管理员/本人解绑微信：绑定置 revoked + 删除该账号 miniapp 会话；**不删除 Web/PDA 会话**。
- 最后一个启用管理员不能停用/降级；不能停用自己（现有不变量保持）。

---

## 5. 账号管理 API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/accounts` | 账号列表；返回 `miniappBound`、`miniappAvailable`、`miniappLastLoginAt`，不返回 OpenID |
| POST | `/api/v1/accounts` | 新建账号（用户名/显示名/初始密码/角色） |
| PATCH | `/api/v1/accounts/:username` | 调整角色 |
| POST | `/api/v1/accounts/:username/disable` | 停用 + 撤销全部会话（绑定保留） |
| POST | `/api/v1/accounts/:username/enable` | 启用 |
| POST | `/api/v1/accounts/:username/reset-password` | 重置 + 撤销会话 + 解绑小程序 |
| POST | `/api/v1/accounts/:username/unbind-wechat` | 管理员解绑小程序（危险操作，二次确认在页面） |

小程序接口（P12-1 服务端；P12-4 端侧冻结）：

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/v1/miniapp/login` | `code`；已绑定直接会话，未绑定 409 `MINIAPP_BIND_REQUIRED` |
| POST | `/api/v1/miniapp/bind` | `code + username + password`；校验后绑定并签发会话 |
| POST | `/api/v1/miniapp/unbind` | 当前 miniapp 会话解绑；写审计 |

- 所有账号写接口 `web + admin`；账号列表仍 admin；小程序接口限 `miniapp` 渠道。
- 不新增角色/权限点；`requireRole('admin')` 是唯一服务端守卫。
- 错误码（均为中文 `message`）：`ACCOUNT_NOT_FOUND` 404、`ACCOUNT_EXISTS` 409、`USERNAME_RULE`/`PASSWORD_RULE` 422、`ACCOUNT_SELF_DISABLE`/`ACCOUNT_LAST_ADMIN`/`ACCOUNT_ALREADY_DISABLED`/`ACCOUNT_ALREADY_ENABLED`/`ACCOUNT_ROLE_UNCHANGED` 409、`ACCOUNT_DISABLED` 403、`ROLE_NOT_ALLOWED` 403。
- 小程序错误码：`MINIAPP_BIND_REQUIRED` 409、`WECHAT_ALREADY_BOUND` 409、`ACCOUNT_ALREADY_BOUND` 409、`WECHAT_CODE_INVALID` 401、`WECHAT_NOT_CONFIGURED`/`WECHAT_UNAVAILABLE` 503。
- 旧库（059 未应用）：`SCHEMA_NOT_MIGRATED` 409；`GET /accounts` 不报错，`miniappAvailable:false`。

---

## 6. 离线队列账号归属

当前服务端 `scan_facts.recorded_by` 已是创建账号；`scan_submissions` 当前不承载队列账号。P12-1 明确：

- 每条服务端扫码事实绑定 `recorded_by`（会话账号）；不新增 `scan_facts.account`，不新增 `scan_submissions.account`。
- 同一 UUID + 相同正文由**原账号**重传：幂等返回原结果，不新建、不改正文、不改 `recorded_by`。
- 同一 UUID 由**其他账号**重传：**409 `SCAN_FACT_OWNER_MISMATCH`**（“该扫码记录属于其他账号，不能由当前账号补传”），零写入。
- 幂等键按 `scope:actor:key` 隔离，跨账号不会命中他人结果；**不提供管理员改队列账号接口**。
- 登出/过期只清 token，不清本机队列；PDA 本地 Room `account` 列、换账号提示、同账号续传由 **P12-5** 实现（冻结）。
- 原 UUID、正文、幂等键不变；不静默丢弃离线或冲突记录。

---

## 7. 审计

| 事件 | 触发 | 记录 |
|---|---|---|
| `auth.login` | 密码登录 / OpenID 静默登录 | 渠道；`method: 'password' \| 'wechat'`；role；不含 OpenID/密码/token/session_key |
| `auth.logout` | 登出（已有） | 渠道 |
| `account.create` / `account.disable` / `account.enable` / `account.role` / `account.password-reset` | 账号管理（已有） | 重置增 `wechatBindingRevoked:true`；停用 `wechatBindingRevoked:false` |
| `account.wechat.bind` | 首次/重新绑定 | target=username；appid 可记；不记 openid/hash |
| `account.wechat.unbind` | 管理员/本人解绑 | target=username；`sessionsRevoked:'miniapp'`；不记 openid |
| `auth.session.revoke` | 按需使用（已有能力） | 渠道/原因 |

- 审计不记录 OpenID 明文、hash、密码、token、`session_key`。
- 操作记录页把 `account.wechat.*` 归入“账号与安全”分类；原始数据折叠区仍按既有规则脱敏展示。

---

## 8. 迁移、旧库与回滚

- **唯一迁移 059**：`account_wechat_binding`（§3.1）；`sessions` 不改表；`scan_facts`/`scan_submissions` 不加列。
- `migrate.ts` 注册 059；up preflight 表已存在拒绝；down 有任意绑定行（含 revoked）拒绝；空库 down/up 结构一致。
- 所有硬编码“最新迁移”的测试（迁移链 down 次数、旧库断言）必须同步 059；不得只跑新测试。
- 旧库（059 未应用）：
  - `GET /accounts` 仍可用，`miniappAvailable:false`、`miniappBound:false`、`miniappLastLoginAt:null`；页面显示“未接入”，解绑禁用。
  - `reset-password`、`unbind-wechat`、`/miniapp/*` 返回 **409 `SCHEMA_NOT_MIGRATED`**（中文），不假装成功；新建/停用/启用/改角色继续可用。
  - 不返回 500。
- 回滚：down 有绑定行拒绝；down 后账号基础 CRUD 不受影响；不回滚审计历史。
- 小程序 appid/secret/HMAC key 走环境配置；不写入仓库/样本库/测试夹具。

---

## 9. 验收（P12-1）

- 迁移 059 up/down/再 up、up/down 守卫、迁移链同步。
- Web/小程序 8h、PDA 30d（服务端预留）；过期/停用/epoch 不一致 401。
- 密码重置后 Web/PDA/小程序全部 401，绑定撤销；重新登录可用，小程序需重新绑定。
- 停用撤销会话、绑定保留、登录 403；启用后旧会话不恢复。
- 首次小程序登录可绑定；后续静默登录；一个 OpenID 一个账号、一个账号一个有效 OpenID；冲突中文 409；管理员/本人可解绑。
- 账号列表显示绑定状态，不返回 OpenID；旧库 `miniappAvailable:false` 且 reset 409。
- 队列：同账号重传幂等；异账号 409 零写入；无改归属接口。
- 审计：bind/unbind/reset 齐全，actor 正确，无敏感值。
- 不新增 RBAC/SSO/多租户；不新增权限点；不改库存/单据/审计写链。
- **P12-4/P12-5 端侧不在本验收**；小程序真机/微信审核、PDA 真机与 Room 迁移解冻后另批验收。

---

## 10. 边界

- 这是账号/身份后端规范，不是 UI 效果稿；账号页/维护页见 `SYSTEM_MANAGEMENT_GROUP_REVIEW.md` 与 `WEB_UX_SPEC` §14.17。
- B9 打印配置仍在「资料与配置」设计归属，不属于本规范，P12 不实现。
- 不做扫码登录 Web、unionid 跨应用、多微信绑定、账号删除、旧系统账号迁移。
- 不改报表/库存/出入库业务口径；不改库存切换写链。
- 未应用 059 前不得宣称绑定可用；未实现前不得写成已完成。

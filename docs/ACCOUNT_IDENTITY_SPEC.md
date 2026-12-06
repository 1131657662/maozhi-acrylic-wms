# 账号与身份设计规范（后端）

> **状态：方案定稿（2026-12-06），待开发登记；未实现。**
> 范围：Web 账号、角色、密码、会话、小程序 OpenID 绑定、PDA 持久化会话、离线队列账号归属。
> 关联：[MULTI_USER_SPEC.md](MULTI_USER_SPEC.md)、[MINIAPP_ACCOUNT_BINDING_SPEC.md](MINIAPP_ACCOUNT_BINDING_SPEC.md)、[PDA_PERSISTENT_LOGIN_SPEC.md](PDA_PERSISTENT_LOGIN_SPEC.md)、[SYSTEM_MANAGEMENT_GROUP_REVIEW.md](SYSTEM_MANAGEMENT_GROUP_REVIEW.md)。

---

## 1. 身份模型

```
owner（Web 账号）
  username
  password_hash
  display_name
  role            admin / operator
  disabled_at
  auth_epoch
  last_login_at
        │
        ├── sessions（Web / PDA / 小程序会话）
        └── account_wechat_binding（小程序 OpenID 外部绑定）
```

- 账号是唯一身份主体；
- 角色只有管理员 / 仓管员；
- 密码只用于 Web/PDA 登录及小程序首次绑定；
- OpenID 不成为密码，不作为 token；
- 一个账号在三端角色一致；
- 不建多租户、组织权限、复杂 RBAC、权限点配置、多级审批。

---

## 2. 会话策略

| 渠道 | 服务端有效期 | 客户端行为 |
|---|---|---|
| Web | 8 小时 | 过期回登录页 |
| 小程序 | 8 小时 | OpenID 静默登录可续（绑定有效时） |
| PDA | 30 天绝对上限 | 本地 7 天无操作过期；操作中不踢；登出不清队列 |

### 2.1 服务端

- `sessions` 增加/使用 `channel`（已有 `web/pda/miniapp`）、`expires_at`、`epoch`；
- 登录时按渠道计算 `expires_at`：
  - `web` / `miniapp`：8 小时；
  - `pda`：30 天；
- `authenticate` 必须同时校验：
  - `expires_at > now`；
  - `owner.disabled_at IS NULL`；
  - `owner.auth_epoch = session.epoch`；
- 密码重置 / 停用：撤销该账号全部会话（现有逻辑保持）；
- 允许同一账号多会话；账号页展示最近登录，不强制单设备。

### 2.2 PDA 本地

- 本地存加密 token（现有 Android Keystore 方案保留）；
- 本地存 `lastActivityAt`；
- 7 天无操作：安全点要求重新登录；
- 只做安全点检查，不做前台倒计时；
- 操作中 401：先落本地、后提示登录；
- 队列不清。

---

## 3. 小程序 OpenID 绑定

### 3.1 表

新增独立表，不往 `owner` 加字段：

```
account_wechat_binding
  id                 PK
  owner_id           -> owner
  appid              小程序 appid
  openid_hash        HMAC-SHA256(appid + openid, server key)
  status             active / revoked
  bound_at
  last_login_at
  unbound_at
  unique(appid, openid_hash)   -- 一个微信只绑一个账号
  unique(owner_id, appid)      -- 一个账号只保留一个有效绑定
```

规则：

- 不存 OpenID 明文；
- 不存微信昵称、头像、手机号、session_key；
- 不向微信回传账号、密码、库存、单据；
- 管理端只返回 `miniappBound`，不返回 OpenID；
- 绑定/解绑/登录都写审计。

### 3.2 状态

| 状态 | 行为 |
|---|---|
| 未绑定 | 小程序首次登录要求用户名+密码，绑定后签发会话 |
| 已绑定 | `wx.login` → `code2Session` → openid_hash → 账号 → 会话 |
| 已停用 | 绑定保留但拒绝登录（403） |
| 密码重置 | 撤销会话 + 撤销绑定，下次重新绑定 |
| 管理员解绑 | 绑定置 revoked，下次重新绑定 |

### 3.3 冲突

- OpenID 已绑其他账号：拒绝，提示先解绑；
- 账号已绑其他 OpenID：拒绝，提示先解绑；
- 不自动覆盖，不静默迁移。

---

## 4. 密码与重置

- 密码规则：12–72 字节，含英文字母和数字；
- 哈希：bcrypt 12 rounds（现有）；
- 密码/哈希不进审计、列表、日志；
- 管理员可重置仓管员密码；
- 重置动作：
  1. 更新 password_hash；
  2. `auth_epoch + 1`；
  3. 删除该账号全部 sessions；
  4. 撤销小程序 `account_wechat_binding`；
  5. 写审计（不含密码/哈希）。
- 重置后 Web/PDA/小程序全部失效；小程序必须重新输入新密码并绑定；
- 最后一个启用管理员不能停用/降级；不能停用自己（现有不变量保持）。

---

## 5. 账号管理 API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/accounts` | 账号列表；新增 `miniappBound`，不返回 OpenID |
| POST | `/api/v1/accounts` | 新建账号（用户名/显示名/初始密码/角色） |
| PATCH | `/api/v1/accounts/:username` | 调整角色 |
| POST | `/api/v1/accounts/:username/disable` | 停用并撤销全部会话 |
| POST | `/api/v1/accounts/:username/enable` | 启用 |
| POST | `/api/v1/accounts/:username/reset-password` | 重置密码 + 撤销会话 + 解绑小程序 |
| POST | `/api/v1/accounts/:username/unbind-wechat` | 管理员解绑小程序 |

小程序接口：

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/v1/miniapp/login` | `code`；已绑定直接会话，未绑定返回 `BIND_REQUIRED` |
| POST | `/api/v1/miniapp/bind` | `code + username + password`；校验后绑定并签发会话 |
| POST | `/api/v1/miniapp/unbind` | 当前会话解绑（可要求密码确认，另定） |

- 所有账号写接口 `admin` only；
- 小程序绑定/登录接口限流；
- code2Session 的 AppSecret 仅在服务端；
- 绑定/解绑/重置写审计。

---

## 6. 离线队列账号归属

当前 `facts` / `submissions` 没有账号列；必须补：

```
facts.account / submissions.account
```

规则：

- 每条待上传记录绑定创建它的账号；
- 重新登录同一账号：自动续传；
- 不同账号登录：不上传、不删除旧队列，提示使用原账号；
- 管理员不能把 A 的队列直接归到 B；
- 登出/过期只清 token，不清队列；
- 原 UUID、正文、幂等键不变。

---

## 7. 审计

新增/复用事件：

| 事件 | 说明 |
|---|---|
| `auth.login` | 已有；记录渠道 |
| `auth.logout` | 已有 |
| `account.create` | 已有 |
| `account.disable` / `account.enable` | 已有 |
| `account.role` | 已有 |
| `account.password-reset` | 已有；不含密码 |
| `account.wechat.bind` | 新增 |
| `account.wechat.unbind` | 新增 |
| `auth.session.revoke` | 已有能力，按需使用 |

- 审计不记录 OpenID 明文、密码、token、session_key；
- 操作记录页可按渠道/actor/action 查。

---

## 8. 迁移与配置

- 新增 `account_wechat_binding`：需要服务端迁移；
- `sessions` 现有字段可支持渠道 TTL，优先不改表；
- PDA 本地 Room 增加 `account` 列：需要本地 schema 迁移；
- 小程序 appid/secret 走环境配置，不进仓库；
- 迁移编号由开发登记时按仓库当前最大号顺延（当前最大 051，下一号从 052 起，以实际仓库为准）；
- 未应用迁移时旧库 fail closed / 明确中文错误，不静默降级。

---

## 9. 验收

- 管理员可新增/停用/启用/重置/改角色仓管员；
- 密码重置后 Web/PDA/小程序全部 401；
- 小程序重置后需重新输入密码并绑定；
- 首次小程序登录绑定 OpenID，后续静默登录；
- 一个 OpenID 一个账号、一个账号一个有效 OpenID；
- 账号列表只显示已绑定/未绑定；
- 管理员可解绑；
- PDA 7 天无操作才重登，操作中不踢；
- PDA 队列绑定账号，换账号不误传；
- 密码/哈希/OpenID/token 不进日志；
- 不新增 RBAC/SSO/多租户；
- 隐私政策与微信平台审核确认后再上线。

---

## 10. 边界

- 这是账号/身份后端规范，不是 UI 效果稿；
- B9 打印配置仍在「资料与配置」，不属于本规范；
- 不做扫码登录 Web、unionid 跨应用、多微信绑定、账号删除；
- 不做旧系统账号迁移；
- 本文待开发登记，未改代码、未加迁移。

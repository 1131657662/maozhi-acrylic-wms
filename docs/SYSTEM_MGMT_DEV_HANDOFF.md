# 系统管理 + 账号身份 + Web 壳 · 开发交接包（P12 定稿）

> **P22 现状更正（2026-12-17）**：本文件是 P12 requirements 定稿交接包（2026-12-11），顶部“未实现、未改产品代码/测试/迁移”是 **P12 当时状态**；P12 已实现并合并（三入口 `/audit`、`/system/accounts`、`/maintenance?tab=health|backup|period|advanced`，4 tabs，见 `P12_ACCEPTANCE` 与 `DECISION_LOG` P12D-*）。当前系统管理不是“两入口五页签”，§2 中历史 P12 前描述已由 P12 实现取代。**P22**（2026-12-17 用户确认“按建议”）在 P12 已实现基础上实施：系统管理 B 六视图（操作记录服务端 `category`/`actor` 与布局、账号三态互斥+行内更多、健康可用性/覆盖度分离、备份页内子视图无 URL/深链、会计期间并排、高级仅文案）、侧边导航、库存查询内边距。**P22 以 `P22_SPEC`/`P22_ACCEPTANCE`、`DECISION_LOG` P22-1…P22-16、`IMPLEMENTATION_PLAN` P22 为准**；其中账号行“查看操作记录”跳转已确认**不做**、备份子视图**不加 URL/深链**；本文件 §1–§13 的 P12 方案与“未实现”状态保留为历史，不删除。
>
> **状态：P12 requirements 定稿（2026-12-11）；未实现、未改产品代码/测试/迁移。**
> 基线 **`master 2cd9ae8c`**（P11 已合并）；工作区 `.local/p12-work` / 分支 `codex/p12-system-mgmt`。
> **本批只做 P12-1 / P12-2 / P12-3 / P12-6；P12-4 小程序端侧、P12-5 PDA 端侧冻结；B9 打印配置排除。**
> 用途：把系统管理分组、页面效果、账号后端规范、小程序 OpenID、PDA 持久化登录整合成一份可发给开发组的交接包。
> 开发组按 `SYSTEM_MGMT_P12_PLAN.md` §8 的任务卡与依赖执行；登记表见 §11。

---

## 0. 一页结论

本次交接包含 6 个工作流；P12 本批只实现 4 个：

| 编号 | 工作流 | 本批 | 一句话 |
|---|---|---|---|
| P12-1 / ID-1 | 账号身份后端 | **实现** | 渠道会话 TTL、OpenID 绑定表 059、重置密码解绑、队列账号、审计 |
| P12-2 / SM-1 | 系统管理 IA | **实现** | 3 个入口：操作记录 / 账号管理 / 系统维护 |
| P12-3 / OPS-1 | 系统维护页 | **实现** | 4 tabs/URL、默认健康、备份恢复、会计期间、高级危险区 |
| P12-6 / SHELL-1 | Web 壳 | **实现** | 208/64 六组、折叠浮层、环境标识 topbar、面包屑带组 |
| P12-4 / MP-1 | 小程序绑定 | **冻结** | 首次账号密码 + OpenID 绑定，后续静默登录；解冻后另批 |
| P12-5 / PDA-1 | PDA 持久化登录 | **冻结** | 7 天无操作、30 天服务端上限、操作中不踢、队列不清；解冻后另批 |

**B9 打印配置既不在 P11 也不在 P12**：不实现 `/print-config`，不新增路由/侧栏/API/表/占位页。

已定稿：

- 系统管理 **3 个一级入口**；
- 系统维护 **4 个页内 tab**，URL 可深链；
- 账号管理独立 `/system/accounts`；
- 小程序 OpenID 绑定账号，不采集昵称/头像/手机号；
- PDA 本地 7 天无操作，服务端 30 天硬上限；
- PDA 操作中绝不踢出，401 延迟登录，本机队列不清；
- 队列绑定账号，换账号不续传旧队列；
- 打印配置仍在「资料与配置」，B9 另行排期；
- 不做复杂 RBAC、SSO、多租户。

---

## 1. 范围与边界

### 1.1 本包包含

- 系统管理分组信息架构与页面效果；
- 操作记录 / 账号管理 / 系统维护（健康、备份与恢复、会计期间、高级）；
- Web 账号、角色、会话、重置密码；
- **P12-1** 小程序 OpenID 绑定服务端能力与 PDA 30 天服务端 TTL 预留；
- Web 壳（208/64 六组、折叠浮层、环境标识 topbar、面包屑带组）；
- 后端账号/绑定/会话规范；
- 开发登记、拆批、依赖、验收。

### 1.2 本包不包含

- **P12-4 小程序端侧绑定/静默登录/解绑/我的页/隐私文案**（冻结，解冻后另批）；
- **P12-5 PDA 端侧持久化登录/7 天无操作/401 延迟/Room `account`/队列恢复**（冻结，解冻后另批）；
- B9 打印配置实现（仍在「资料与配置」）；
- 复杂 RBAC、权限点配置、SSO、多租户、组织架构；
- 账号删除、旧系统账号迁移；
- 微信昵称/头像/手机号、unionid 跨应用、扫码登录 Web；
- 报表/库存/出入库业务改造；
- 生产连接、生产写入、历史数据迁移。

### 1.3 方案锁定

以下内容已定稿，不再作为开发讨论项；如要变更，走变更单，不在登记阶段顺手改：

1. 系统管理 3 个入口；
2. 账号管理独立页；
3. 系统维护 tabs 写 URL，默认健康；
4. 库存切换收进高级危险区；
5. 小程序 OpenID 绑定账号，不绑密码；
6. 密码重置撤销全部会话并解绑小程序；
7. PDA 7 天无操作 + 30 天服务端上限；
8. PDA 操作中不踢、队列不清、换账号不误传；
9. 打印配置不并入系统管理。

---

## 2. 系统管理分组

### 2.1 最终结构

```
系统管理
  操作记录        /audit
  账号管理        /system/accounts
系统维护        /maintenance?tab=health|backup|period|advanced
```

**P12 计数（实施后实测复核）**：**40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**；业务页 38 = 23 侧栏 + 2 页头 + 13 隐藏；唯一新增可见路由 `/system/accounts`；唯一迁移 **059**（P12 后 118 文件/59 组/最新 059）；B9 将来 41/15/24/7。

### 2.2 角色与可见性

| 入口/能力 | 管理员 admin | 仓管员 operator |
|---|---|---|
| 操作记录 | 可读、可导出、详情脱敏原值 | 只读查询/导出（继承 041；不新增写操作） |
| 账号管理 | 新建/停用/启用/重置/改角色/解绑微信 | 不显示 |
| 系统维护 | 全部 | 不显示 |
| 高级·库存切换 | 有条件，默认关闭 | 不显示 |

- 仓管员在侧栏只保留「操作记录」；
- 服务端 403 仍作为兜底；
- 不做角色 CRUD、权限点配置。

### 2.3 系统维护 tabs

| tab | URL | 内容 | 默认 |
|---|---|---|---|
| 健康 | `?tab=health` | 总体状态、DB、磁盘、最近备份、消息扫描、HTTP 采集 | 是 |
| 备份与恢复 | `?tab=backup` | 任务 / 文件 / 策略；恢复独立危险入口 | 否 |
| 会计期间 | `?tab=period` | 当前期间、关账检查、历史、重开 | 否 |
| 高级 | `?tab=advanced` | 库存切换，默认折叠/关闭 | 否 |

- 刷新、收藏、分享保持 tab；
- 旧 `?tab=accounts` → `/system/accounts`（replace）；旧 `?tab=bucket-switch` → `?tab=advanced`（replace）；未知 tab → 健康；
- 无 `?tab` 显示健康且不改写 URL；点击 tab 写 `?tab=`（push）；
- 库存切换不放在默认 tab；
- 健康页不显示“不支持”作为故障语义，未接入采集器写「未接入」。

### 2.4 页面效果

[打开全部页面效果图索引](../.local/evidence/system-management-pages/index.html)

| 页面 | 1440 | 1280 |
|---|---|---|
| 操作记录 | [打开](../.local/evidence/system-management-pages/system-audit-1440.png) | [打开](../.local/evidence/system-management-pages/system-audit-1280.png) |
| 账号管理 | [打开](../.local/evidence/system-management-pages/system-accounts-1440.png) | [打开](../.local/evidence/system-management-pages/system-accounts-1280.png) |
| 新建账号抽屉 | [打开](../.local/evidence/system-management-pages/system-account-create-1440.png) | [打开](../.local/evidence/system-management-pages/system-account-create-1280.png) |
| 系统维护 · 健康 | [打开](../.local/evidence/system-management-pages/system-health-1440.png) | [打开](../.local/evidence/system-management-pages/system-health-1280.png) |
| 系统维护 · 备份与恢复 | [打开](../.local/evidence/system-management-pages/system-backup-1440.png) | [打开](../.local/evidence/system-management-pages/system-backup-1280.png) |
| 系统维护 · 会计期间 | [打开](../.local/evidence/system-management-pages/system-period-1440.png) | [打开](../.local/evidence/system-management-pages/system-period-1280.png) |
| 系统维护 · 高级 | [打开](../.local/evidence/system-management-pages/system-advanced-1440.png) | [打开](../.local/evidence/system-management-pages/system-advanced-1280.png) |

[打开系统管理 IA 规划图](../.local/evidence/system-management-ia/system-management-ia-1600.png)

> 页面效果图为视觉评审稿，不是实现验收证据。

---

## 3. 后端账号与身份

### 3.1 身份模型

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
        ├── sessions（Web / PDA / 小程序）
        └── account_wechat_binding（OpenID 绑定）
```

- 账号是唯一主体；
- 角色只有管理员/仓管员；
- 密码只用于 Web/PDA 登录及小程序首次绑定；
- OpenID 不成为密码，不作为 token；
- 一个账号在三端角色一致。

### 3.2 会话策略

| 渠道 | 服务端有效期 | 客户端行为 |
|---|---|---|
| Web | 8 小时 | 过期回登录页 |
| 小程序 | 8 小时 | OpenID 静默登录可续（绑定有效时） |
| PDA | 30 天绝对上限（**P12-1 服务端预留**） | 本地 7 天无操作过期；操作中不踢；登出不清队列（**P12-5 冻结**） |

- `sessions` 已有 `channel/expires_at/epoch`，按渠道设置 TTL；
- `authenticate` 同时校验 expires、disabled、auth_epoch；
- 密码重置/停用撤销该账号全部会话；
- 允许同一账号多会话；
- P12-1 不修改 PDA 客户端；P12-5 解冻前不宣称 PDA 端到端持久登录可用。

### 3.3 小程序 OpenID 绑定

新增独立表，不改 `owner`：

```
account_wechat_binding
  id
  owner_id
  appid
  openid_hash        HMAC-SHA256
  status             active / revoked
  bound_at
  last_login_at
  unbound_at
  unique(appid, openid_hash)
  unique(owner_id, appid)
```

- 不存 OpenID 明文；
- 不存昵称/头像/手机号/session_key；
- 账号列表只返回 `miniappBound`；
- 首次小程序登录：用户名+密码 + `wx.login` → 绑定；
- 后续：OpenID 静默登录；
- 密码重置：撤销会话 + 解绑小程序；
- 停用：绑定保留但拒绝登录；
- 管理员可解绑；
- 一个 OpenID 一个账号，一个账号一个有效 OpenID。

### 3.4 账号管理

- 新建：用户名、显示名、初始密码、角色（默认仓管员）；
- 密码规则：12–72 字节，含英文字母和数字；
- 停用/启用；
- 重置密码；
- 调整角色；
- 小程序绑定状态 / 解绑；
- 最后一个启用管理员保护、不能停用自己；
- 不删除账号。

### 3.5 API 摘要

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/accounts` | 列表；返回 `miniappBound`、`miniappAvailable`、`miniappLastLoginAt`，不返回 OpenID |
| POST | `/api/v1/accounts` | 新建 |
| PATCH | `/api/v1/accounts/:username` | 改角色 |
| POST | `/api/v1/accounts/:username/disable` | 停用 + 撤销会话 |
| POST | `/api/v1/accounts/:username/enable` | 启用 |
| POST | `/api/v1/accounts/:username/reset-password` | 重置 + 撤销会话 + 解绑小程序 |
| POST | `/api/v1/accounts/:username/unbind-wechat` | 管理员解绑 |
| POST | `/api/v1/miniapp/login` | `code`；已绑定直接登录，未绑定 409 `MINIAPP_BIND_REQUIRED` |
| POST | `/api/v1/miniapp/bind` | `code + username + password`；绑定并签发会话 |
| POST | `/api/v1/miniapp/unbind` | 当前会话解绑 |

- 账号写接口 admin only；
- 小程序接口限流（沿用 15 分钟 20 次/IP）；未配置 appid/secret 返回 503 `WECHAT_NOT_CONFIGURED`；code 失效 401 `WECHAT_CODE_INVALID`；冲突 409 `WECHAT_ALREADY_BOUND`/`ACCOUNT_ALREADY_BOUND`；
- AppSecret 仅在服务端；
- 绑定/解绑/重置写审计；
- 不记录 OpenID 明文、hash、密码、token、session_key；
- 旧库（059 未应用）：账号列表可用且 `miniappAvailable:false`，reset/unbind/miniapp 返回 409 `SCHEMA_NOT_MIGRATED`。

### 3.6 离线队列账号归属

服务端 `scan_facts.recorded_by` 已是账号归属；P12-1 明确：

- 每条待上传记录绑定创建它的账号；
- 重新登录同一账号：自动续传；同一 UUID + 相同正文幂等，不改正文/归属；
- 不同账号登录：不上传、不删除旧队列；异账号重传返回 409 `SCAN_FACT_OWNER_MISMATCH`，零写入；
- 管理员不能把 A 的队列直接归到 B（不提供改归属接口）；
- 登出/过期只清 token，不清队列；
- 原 UUID、正文、幂等键不变。

> **P12-5 冻结**：PDA 本地 Room `facts/submissions.account` 列、换账号提示与同账号续传归 P12-5，本批不实现；P12-1 只守住服务端“不误归、不误传”。

> 详细规范：[ACCOUNT_IDENTITY_SPEC.md](ACCOUNT_IDENTITY_SPEC.md)。

---

## 4. 小程序

- 首次登录：账号密码 + `wx.login`；服务端 `code2Session` 换 OpenID；
- 未绑定 → 建立绑定；
- 已绑定 → 静默登录；
- 冲突明确提示，不自动覆盖；
- 停用账号 403；
- 密码重置后解绑，重新绑定；
- “我的”显示绑定状态 / 解绑；
- 不获取昵称/头像/手机号；
- 隐私政策、解绑路径、微信平台审核另确认。

> 详细规范：[MINIAPP_ACCOUNT_BINDING_SPEC.md](MINIAPP_ACCOUNT_BINDING_SPEC.md)。

---

## 5. PDA 持久化登录（P12-5 冻结，不在本批）

### 5.1 定稿

```
本地无操作过期：7 天
服务端 PDA 硬上限：30 天
过期检查：冷启动 / 回前台 / 开始新操作前
操作进行中：不弹登录、不清队列
任何有效操作：刷新本地最后活动时间
```

### 5.2 有效操作

- 登录；
- 拉单/同步作业清单；
- 扫码/手输；
- 选件重；
- 保存/撤回/换包；
- 提交/补传/上传成功。

仅亮屏、切前后台、后台心跳不算。

### 5.3 401 与恢复

- 401 不立即清 token；
- 当前结果先落本地；
- 当前操作完成后停在安全页；
- 提示重新登录；
- 同账号续传；
- 不同账号阻断；
- 密码重置/停用后队列保留。

> 详细规范：[PDA_PERSISTENT_LOGIN_SPEC.md](PDA_PERSISTENT_LOGIN_SPEC.md)。

> **P12 口径**：以上端侧规则本批**冻结**，不改 `apps/pda` / Room；P12-1 只做服务端 30 天 TTL 预留。P12-5 解冻后另批实现与 M71 真机验收。

---

## 6. 页面实现要点

### 6.1 操作记录

- 统计：记录数、失败、涉及对象、危险；
- 分类：业务操作 / 账号安全 / 配置变更；
- 筛选：时间近 7 天、类型、结果、操作人、关键字；
- 列表/时间线；
- 详情抽屉、导出；
- 只读，不可删除/清理；
- 仓管员只读，管理员可导出。

### 6.2 账号管理

- 列表：用户名、姓名、角色、状态、最近登录、小程序绑定；
- 新建账号抽屉；
- 调整角色、停用/启用、重置密码、解绑微信；
- 不显示 OpenID；
- 重置密码提示全端退出 + 小程序重新绑定；
- 最后管理员保护。

### 6.3 健康

- 总体状态「正常/注意/故障」；
- 数据库、磁盘、最近备份、消息扫描、HTTP 采集；
- 未接入写「未接入」；
- 刷新；
- 故障给中文原因，不显示内部堆栈。

### 6.4 备份与恢复

- 任务 / 文件 / 策略；
- 立即备份为主操作；
- 文件只提供下载与校验；
- 恢复从独立危险入口进入，二次确认 + 原因；
- 恢复失败保留报告；
- 保留 30 天 + 每月最近一份；
- 不把恢复按钮散落在文件行。

### 6.5 会计期间

- 当前期间、状态、待处理单据、快照；
- 关账前检查；
- 关账/重开二次确认；
- 影响入库/出库/调整/报表；
- 历史快照不删除；
- 重开写原因。

### 6.6 高级

- 库存切换危险区；
- 默认折叠/关闭；
- 仅管理员；
- 执行前：最新备份、停止写入、操作票、回滚方案、双人复核；
- 未就绪时禁用；
- 不与健康/备份并排。

---

## 7. 工作流与建议排期

| 批次 | 工作流 | 主要交付 | 依赖 |
|---|---|---|---|
| P12-1 / ID-1 | 账号身份后端 | 渠道 TTL、绑定表 059、重置解绑、账号列表绑定状态、队列归属、审计 | 先做；迁移 **059** |
| P12-2 / SM-1 | 系统管理 IA | 3 入口、账号独立页、操作记录、角色可见性 | P12-1（账号列表绑定状态） |
| P12-3 / OPS-1 | 系统维护页 | 4 tabs/URL、默认健康、备份/期间/高级危险区 | P12-2（同一壳页内结构） |
| P12-6 / SHELL-1 | Web 壳 | 208/64 六组、浮层、环境标识 topbar、面包屑带组 | **P12-2 最终菜单数据** |
| P12-4 / MP-1 | 小程序绑定 | 首登绑定、静默登录、解绑、隐私文案 | **冻结**；解冻后另批，依赖 P12-1 |
| P12-5 / PDA-1 | PDA 持久化 | 7d/30d、安全点、401 延迟、队列账号归属 | **冻结**；解冻后另批，依赖 P12-1 + Room 迁移 |

建议顺序：

1. **P12-1** 后端（迁移 059/会话/绑定/重置解绑/队列/审计）
2. **P12-2** 系统管理 IA（账号独立页/3 入口/操作记录）
3. **P12-3** 系统维护 4 tabs（可与 P12-2 同前端 wave，但验收独立）
4. **P12-6** Web 壳（**必须等 P12-2 最终菜单数据**）
5. **P12-4 / P12-5**（冻结，解冻后另批）

如开发资源允许：

- P12-2 + P12-3 可同一前端批次；
- P12-1 独立后端批次；
- P12-6 在 P12-2 后独立验收；P12-4/P12-5 解冻后另批。

---

## 8. 迁移与配置

| 项 | 类型 | 说明 |
|---|---|---|
| `account_wechat_binding` | 服务端新表 | 唯一约束；不存 OpenID 明文 |
| `sessions` TTL | 服务端策略 | 优先不改表；按 channel 设置 |
| PDA `facts` / `submissions` | 本地 Room | 增加 `account` 列；本地迁移（**P12-5 冻结，不在本批**） |
| 账号存量 | 不回填 OpenID | 现有账号不需绑定 |
| 迁移编号 | **059**（唯一 P12 迁移） | 基线 116 文件/最新 058；P12 后 118 文件/59 组/最新 059；以仓库实际为准 |

- 所有服务端迁移 up/down 演练；
- 旧库（059 未应用）：账号列表 `miniappAvailable:false`、reset/unbind/miniapp 409 `SCHEMA_NOT_MIGRATED`，不 500；
- 不写样本库/生产库。

---

## 9. 验收矩阵

### P12-2 / SM-1（本批）

- 管理员 3 个入口；仓管员只看到操作记录；
- `/system/accounts` 可直达；
- `/maintenance?tab=health|backup|period|advanced` 刷新保持；
- 旧账号 tab 重定向；
- 库存切换不在默认 tab；
- 1440/1280 无页面横滚。
- `?tab=bucket-switch` → `?tab=advanced`；未知 tab → 健康；40/15/23/7。

### P12-1 / ID-1（本批）

- 新表/迁移可回滚；
- Web/小程序 8h、PDA 30d；
- 密码重置后三端 401，绑定撤销；
- 账号列表返回绑定状态，不返回 OpenID；
- 绑定/解绑/重置审计；
- 最后管理员保护、不能停用自己不回归。
- 队列异账号重传 409 零写入；旧库 409 中文；测试用 code2Session 替身。

### P12-4 / MP-1（冻结，本批不验收）

- 首次绑定成功，后续静默登录；
- OpenID/账号冲突明确提示；
- 停用账号 403；
- 解绑后重新绑定；
- 不请求昵称/头像/手机号；
- 隐私审核确认后再上线。

### P12-5 / PDA-1（冻结，本批不验收）

- 重启/杀进程保持登录；
- 7 天无操作才要求重登；
- 操作中不踢、断网不丢队列；
- 401 不立即清队列；
- 同账号续传、不同账号阻断；
- 密码重置/停用后队列保留。

### P12-3 / OPS-1（本批）

- 健康默认、总体状态；
- 备份任务/文件/策略分层；
- 恢复/重开/清理/库存切换二次确认；
- 未接入采集器显示「未接入」。
- 4 tabs 写 URL、默认健康、旧 tab 重定向、高级默认折叠且仅 admin。

### P12-6 / SHELL-1（本批）

- 展开 208 六组文字标题 + 当前组展开；
- 折叠 64 只显示 6 个分组图标 + hover/focus/click/键盘/触摸浮层；
- topbar 环境 chip 常驻；面包屑 `工作台 › 业务组 › 当前页`；
- 管理员六组、operator 系统管理只有操作记录；1440/1280 无横滚/不遮 footer；
- 不做全局搜索/命令面板、不在 topbar 加“新建”。

---

## 10. 风险与开发组需确认项

1. **微信隐私/审核**：OpenID 不采集昵称/头像/手机号，但仍需隐私政策与平台确认，不能承诺绝对免审。
2. **PDA 30 天 token**：需 Android Keystore + 密码重置/停用撤销；设备丢失风险要接受。
3. **队列账号归属**：现状无账号列，不补会换账号误传。
4. **401 立即登出**：现状 `ApiClient` 收到 401 立即 expire；不改成延迟登录会继续中断现场。
5. **迁移顺序**：绑定表与 PDA 本地 schema 分开，不能把本地迁移当服务端迁移。
6. **B9 打印配置**：不要顺手并入系统管理或业务配置。
7. **开发档期**：请开发组给出批次、依赖、迁移号、测试分工。

---

## 11. 开发登记表（P12 定稿）

| 批次 | 负责人 | 开始 | 结束 | 预估人天 | 迁移号 | 依赖 | 测试负责人 | 备注 |
|---|---|---|---|---|---|---|---|---|
| P12-1 ID-1 | backend | T2 | T4 | 5–6 | **059** | T1 | T3/T4 | 唯一迁移；测试用 code2Session 替身 |
| P12-2 SM-1 | web | T5 | T6 | 3–4 | — | P12-1 | T6 | 3 入口/账号独立页/操作记录 |
| P12-3 OPS-1 | web | T7 | T8 | 4–5 | — | P12-2 | T8 | 4 tabs/URL/高级危险区 |
| P12-6 SHELL-1 | web | T9 | T10 | 4–5 | — | **P12-2 最终菜单** | T10 | 208/64 六组/浮层/环境 chip/面包屑 |
| P12-4 MP-1 | — | — | — | — | — | P12-1 | — | **冻结，不在本批** |
| P12-5 PDA-1 | — | — | — | — | — | P12-1 | — | **冻结，不在本批** |
| B9 | — | — | — | — | — | — | — | **排除，不在 P11/P12** |

**登记时请回复：**

1. 拟排期与批次依赖；
2. 服务端迁移编号；
3. PDA Room 迁移安排；
4. 验收分工；
5. 小程序隐私/微信审核确认项；
6. 明确“未改代码”。

---

## 12. 给开发组的登记提示词

```text
【登记请求：系统管理 + 账号身份 + 端侧登录 v1】
请先登记排期，不写代码。

请读：
- docs/SYSTEM_MGMT_DEV_HANDOFF.md
- docs/ACCOUNT_IDENTITY_SPEC.md
- docs/MINIAPP_ACCOUNT_BINDING_SPEC.md
- docs/PDA_PERSISTENT_LOGIN_SPEC.md
- docs/SYSTEM_MANAGEMENT_GROUP_REVIEW.md
- docs/MULTI_USER_SPEC.md
- docs/DEVICE_ENDPOINT_SPEC.md

请登记 5 个工作流：
SM-1 系统管理 IA
ID-1 账号身份后端
MP-1 小程序绑定
PDA-1 PDA 持久化登录
OPS-1 系统维护页

已定：
- 系统管理 3 入口；账号管理独立页；系统维护 4 tabs/URL；
- 小程序 OpenID 绑定账号，不采集昵称头像手机号；
- PDA 7 天无操作、30 天服务端上限、操作中不踢、队列不清；
- 密码重置撤销全部会话并解绑小程序；
- 打印配置留在资料与配置，另行排期；
- 不做 RBAC/SSO/多租户。

请回复：
1. 批次与档期；
2. 迁移编号（基线 116/最新 058，P12 唯一 059；以仓库为准）；
3. PDA Room 本地迁移（P12-5，冻结）；
4. 验收分工；
5. 隐私/微信审核确认项；
6. 明确未改代码。
```

---

## 13. 文档与效果图索引

### 详细规格

- [SYSTEM_MANAGEMENT_GROUP_REVIEW.md](SYSTEM_MANAGEMENT_GROUP_REVIEW.md)
- [ACCOUNT_IDENTITY_SPEC.md](ACCOUNT_IDENTITY_SPEC.md)
- [MINIAPP_ACCOUNT_BINDING_SPEC.md](MINIAPP_ACCOUNT_BINDING_SPEC.md)
- [PDA_PERSISTENT_LOGIN_SPEC.md](PDA_PERSISTENT_LOGIN_SPEC.md)
- [MULTI_USER_SPEC.md](MULTI_USER_SPEC.md)
- [DEVICE_ENDPOINT_SPEC.md](DEVICE_ENDPOINT_SPEC.md)
- [PRINT_SPEC.md](PRINT_SPEC.md)（仅确认 B9 不并入）

### 效果图

- [效果图索引](../.local/evidence/system-management-pages/index.html)
- [操作记录 1440](../.local/evidence/system-management-pages/system-audit-1440.png) / [1280](../.local/evidence/system-management-pages/system-audit-1280.png)
- [账号管理 1440](../.local/evidence/system-management-pages/system-accounts-1440.png) / [1280](../.local/evidence/system-management-pages/system-accounts-1280.png)
- [新建账号 1440](../.local/evidence/system-management-pages/system-account-create-1440.png) / [1280](../.local/evidence/system-management-pages/system-account-create-1280.png)
- [健康 1440](../.local/evidence/system-management-pages/system-health-1440.png) / [1280](../.local/evidence/system-management-pages/system-health-1280.png)
- [备份与恢复 1440](../.local/evidence/system-management-pages/system-backup-1440.png) / [1280](../.local/evidence/system-management-pages/system-backup-1280.png)
- [会计期间 1440](../.local/evidence/system-management-pages/system-period-1440.png) / [1280](../.local/evidence/system-management-pages/system-period-1280.png)
- [高级 1440](../.local/evidence/system-management-pages/system-advanced-1440.png) / [1280](../.local/evidence/system-management-pages/system-advanced-1280.png)

### IA 规划图

- [系统管理分组 IA](../.local/evidence/system-management-ia/system-management-ia-1600.png)

> 本包为 P12 requirements 定稿交接：未改产品代码/测试/迁移、未应用数据库、未合并/未 push；P12-4/P12-5 端侧冻结、B9 排除。实现按 `SYSTEM_MGMT_P12_PLAN.md` §8 的任务卡与依赖执行，组级 L3 按 §10 与 `TEAM_TEST_GOVERNANCE` §22。

# 系统管理 + 账号身份 + 端侧登录优化清单（P12）

> 状态：2026-12-06 登记；**方案定稿，未实现、未改代码**。**2026-12-11 迁移号更正**：P11 占用 **058**（资料与配置：字典表 + 主数据导入扩展），本包后端从 **059** 起。
> 顺序：P5 功能 → P6 库存组 → P7 总览 → P8 入出库 → P9 报表 → P10 LIST-DEFAULT-VIEW → P11 资料与配置 → **P12 系统管理/账号身份/端侧登录** → 全页面验收。
> **打印配置（B9）独立排期，既不在 P11 也不在本包**；PDA/小程序实现以解冻为准。

## 1. 五个工作流与排期

| 批次 | 工作流 | 范围 | 依赖/档期 |
|---|---|---|---|
| P12-1 | ID-1 账号身份后端 | 会话 TTL、OpenID 绑定表、重置解绑、队列账号、审计 | 先做；迁移 **059**（当前最新 057；P11 占 058） |
| P12-2 | SM-1 系统管理 IA | 3 入口：操作记录/账号管理/系统维护 | 依赖 P12-1 |
| P12-3 | OPS-1 系统维护页 | 4 tabs/URL：健康/备份恢复/会计期间/高级 | 依赖 P12-1；与 P12-2 同批 Web 或紧随 |
| P12-4 | MP-1 小程序绑定 | OpenID 绑定、静默登录、解绑 | 依赖 P12-1；小程序解冻后 |
| P12-5 | PDA-1 PDA 持久化登录 | 7 天无操作/30 天服务端上限、操作中不踢、队列不清 | 依赖 P12-1；PDA 解冻后 |
| P12-6 | SHELL-1 Web 壳 | 展开 208px 六组标题/当前组展开；折叠 64px 六组图标 + hover/focus 浮层；环境标识 topbar；面包屑带业务组；不做全局搜索/新建 | 与 SM-1 同前端 wave；**必须在 SM-1 最终菜单数据之后验收** |

一页一验收；ID-1 先行，SM-1 → SHELL-1 → OPS-1 再 Web；MP-1/PDA-1 等端侧解冻。

### 1.1 预估人天与相对档期

> 自然日期不先锁死：P5-1 尚未收口，P6–P11 会顺延。以下以 **P12 启动日 D0** 计，均为开发+自测，不含等审/联调。

| 工作流 | 负责人 | 预估人天 | 相对窗口 |
|---|---|---:|---|
| ID-1 账号身份后端 | backend | 5–6 | D1–D5 |
| SM-1 系统管理 IA | web | 3–4 | D4–D8 |
| SHELL-1 Web 壳 | web | 4–5 | D7–D11（SM 菜单数据定稿后） |
| OPS-1 系统维护页 | web | 4–5 | D9–D13 |
| MP-1 小程序绑定 | miniapp | 4–5 | D8–D13（解冻后） |
| PDA-1 持久化登录 | PDA | 5–6 | D10–D15（解冻后） |
| 联调/验收 | reviewer + 各端 | 3–4 | D14–D17 |

可并行：ID-1 与 SM-1 前半可并行；SHELL-1 必须等 SM-1 菜单数据；MP-1/PDA-1 未解冻则只保留文档与接口契约。

## 2. 已定稿

- 系统管理 3 个一级入口：操作记录 `/audit`、账号管理 `/system/accounts`、系统维护 `/maintenance?tab=health|backup|period|advanced`。
- 账号管理独立页；operator 不显示账号管理/系统维护。
- 系统维护 4 tabs，URL 可深链，默认 health；库存切换收进高级危险区。
- 小程序 OpenID 绑定账号；不采集/不存昵称、头像、手机号、session_key；OpenID 只存 HMAC-SHA256。
- PDA 本地 7 天无操作、服务端 30 天绝对上限；操作中不踢；登出/过期清 token 不清队列。
- 队列绑定账号：换账号不续传旧队列、不删除旧队列；管理员不能把 A 队列归 B。
- 密码重置：撤销全部会话 + 解绑小程序；停用撤销会话。
- 打印配置留在「资料与配置」分组，不并入系统管理；**B9 独立排期，不在 P11 也不在本包**（P11 只落地基础资料/业务配置/条码目录 3 项）。
- 不做复杂 RBAC、权限点配置、SSO、多租户、组织架构。

## 3. 迁移编号

- 仓库 master 当前最大 **057**（2026-12-11 核对：`apps/api/migrations` 114 个文件、最新 057；055/056 归 P5-3）。
- **P11 占用 058**：`058_master_config`（业务字典 `master_options` + 主数据导入 `kind/action/skipped_rows` 扩展），见 `DECISION_LOG` P11-11；**P11 不得再开 059**。
- 本包后端从 **059** 起（旧计划中的 054/057/058 均不再有效）：
  - **059** `account_wechat_binding`（id/owner_id/appid/openid_hash/status/bound_at/last_login_at/unbound_at + 唯一约束）+ `facts/submissions.account`（如服务端需要）；
  - `sessions` 现有 `channel/expires_at/epoch` 可支持渠道 TTL，优先不改表；
  - 若拆分，后续编号顺延（060+）；开工前以当时迁移表为准，不得沿用本文旧号。
- PDA Room 本地迁移单独：
  - Room schema version +1；
  - `facts`/`submissions` 增 `account`；
  - 迁移保留原 UUID/正文/幂等键/队列，不删除旧记录；
  - 无服务端 Room 迁移。

## 4. 验收分工

- **ID-1 后端**：session TTL（Web/miniapp 8h、PDA 30d）、disabled/epoch 校验、OpenID 绑定/解绑/冲突、重置密码撤销+解绑、队列 account 归属、审计；API 单测 + 迁移 up/down + 旧库 409。
- **SM-1/OPS-1 Web**：3 入口、账号管理独立页、4 tabs URL/默认 health、角色可见性、库存切换高级危险区；1440/1280 + E2E；operator 不显示。
- **MP-1 小程序**：首次绑定、静默登录、停用/解绑/重置后行为、BIND_REQUIRED；在线真机 + 微信审核。
- **PDA-1**：Room 迁移、7/30 天、操作中 401 不踢、登出不清队列、换账号不误传；Android 单测 + M71 真机。
- **OPS-1 恢复/期间**：仅页面接入，不改变备份/关账业务口径。

## 5. 隐私/微信审核确认项

- 只使用 `wx.login` 的 code 换 OpenID；不采集昵称、头像、手机号、位置、通讯录。
- 不向微信回传账号、密码、库存、单据；AppSecret 仅服务端。
- OpenID 只存 HMAC-SHA256，不存明文；审计不记录 OpenID/密码/token/session_key。
- 小程序隐私政策需说明：账号绑定、登录、库存/单据查询、作业结果回传；不用于营销/画像。
- 微信审核需确认：登录/绑定流程、隐私弹窗、无过度授权、无诱导分享、无外部支付。
- 端侧解冻后再提交审核；未解冻前只登记，不宣称可用。

## 6. 效果图（只记录路径，不进 Git）

`.local/evidence/system-management-ia/system-management-ia-1600.png`

`.local/evidence/system-management-pages/`：

- `system-audit-1440.png` / `system-audit-1280.png`
- `system-accounts-1440.png` / `system-accounts-1280.png`
- `system-account-create-1440.png` / `system-account-create-1280.png`
- `system-health-1440.png` / `system-health-1280.png`
- `system-backup-1440.png` / `system-backup-1280.png`
- `system-period-1440.png` / `system-period-1280.png`
- `system-advanced-1440.png` / `system-advanced-1280.png`
- `index.html`（页面索引，不作为验收）

设计稿只作布局参考；实现后另截 1440/1280。

## 7. 文档

- `SYSTEM_MGMT_DEV_HANDOFF.md`（交接包）
- `ACCOUNT_IDENTITY_SPEC.md`
- `MINIAPP_ACCOUNT_BINDING_SPEC.md`
- `PDA_PERSISTENT_LOGIN_SPEC.md`
- `SYSTEM_MANAGEMENT_GROUP_REVIEW.md`
- `MULTI_USER_SPEC.md`、`DEVICE_ENDPOINT_SPEC.md`（既有边界）

## 8. 不做

- 打印配置并入系统管理；B9 实现；
- 复杂 RBAC/权限点/SSO/多租户/组织架构；
- 账号删除、旧系统账号迁移；
- 微信昵称/头像/手机号、unionid、扫码登录 Web；
- 报表/库存/出入库业务改造；
- 生产连接/写入、历史数据迁移。

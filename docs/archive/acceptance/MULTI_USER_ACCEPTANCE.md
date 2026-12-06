# 基础多用户 041 — 验收记录

> 批次：基础多用户 041（`owner.role`/`disabled_at`、存量回填 admin、管理员账号管理 API 与系统维护页「账号」页签、登录/鉴权返回角色、路由级 `requireRole('admin')` 守卫、仓管员页面入口隐藏）
> 分支：`codex/multi-user-basic`（起点 `master@88451d9`），代码 HEAD `d7c6b3b`（t3 代码 `d9c9a2a` + t5 文档提交），迁移号 **041**（040 已用于 P3-0d）。
> 状态：**已按用户授权以 `--no-ff` 合并 master：merge `e8061a8`（parents `88451d9` + `d7c6b3b`），代码 HEAD `d7c6b3b`，origin/master 同步 `e8061a8`；合并后收尾在 `codex/multi-user-closeout`（仅 docs/.dsh）；本批 t4 评审 pass、L3 R14 通过；FL-13 保持 OPEN。日期：2026-12-02。
> 评审：t4 独立验证与评审 **verdict=pass**（findings 见 §5）。关联：`DECISION_LOG`「基础多用户 041」MU-1…18、`IMPLEMENTATION_PLAN` 批次表、[MULTI_USER_SPEC.md](../../MULTI_USER_SPEC.md)、`AUDIT_FINDINGS` AF-MU-1…5。

## 1. 交付范围

| 项 | 内容 | 归属 |
|---|---|---|
| **041 迁移** | `owner` 加 `role ENUM('admin','operator') NOT NULL DEFAULT 'admin'` + `disabled_at DATETIME(3) NULL`；存量账号回填 admin；up 守卫拒绝列已存在的半迁移，down 守卫拒绝 operator/停用数据（只删两列、不删账号行） | t1 |
| **契约/登录** | `sessionSchema` 带 `role`；新增 `accountRoleSchema`/`accountRoleLabels`/`managedAccount*`/`accountCreateSchema` 等；`/auth/me` 与 Web/PDA/小程序登录响应返回角色；停用账号密码正确 403 `ACCOUNT_DISABLED`、密码错误仍 401；`authenticate` 要求 `disabled_at IS NULL` | t1 |
| **账号管理 API** | `GET/POST /accounts`、`PATCH /accounts/:username`、`POST /accounts/:username/{disable,enable,reset-password}`（admin-only）：用户名唯一/2–32 位规则、密码 12–72 字节含字母数字、创建默认 operator、不能停用自己、不能停用/降级最后一个启用 admin、停用与重置即删除全部会话（重置另 `auth_epoch+1`）、事务内锁 owner 全表防并发、六类 `account.*` 审计（不含密码/哈希/令牌） | t1 |
| **路由级守卫** | 复用 `requireRole('admin')`，`requireChannel → requireRole` 顺序、403 前零写入：撤销/作废/批量撤销、短关、数量更正/未入账改日期/已入账日期更正、库存手工调整、主数据写与商品导入/联系人/车辆/批次/自定义字段及回填、关账/重开、单据编号写、目录发布/放弃/重建、全部 `/maintenance/*`、`/accounts/*`；operator 保留建单/改计划/扫码清点/确认入库发货/完成发货/盘点全流程/查询导出/目录上传 | t2 |
| **Web** | 系统维护页第 4 个页签「账号」（不新增侧栏/路由）：列表、新建（默认仓管员）、停用/启用、重置密码、调整角色（弹窗+二次确认）；整页仅管理员（仓管员显示中文 403 说明、不渲染页签）；按会话角色隐藏撤销/更正/短关/库存调整/主数据写/目录发布/维护等入口；失败文案按契约中文直出 | t3 |
| **文档/契约** | `MULTI_USER_SPEC`、OpenAPI/ENDPOINTS（`npm run openapi`）、`DECISION_LOG`、本验收、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`AUDIT_FINDINGS`、`.dsh` | t1–t5 |

明确不做：多租户/数据隔离、组织架构、自定义角色/权限点配置、多级审批、找回密码/邮箱验证、OAuth/SSO、账号删除、按仓/按货主的数据权限；打印配置与单据编号写表单本期无路由（将来落地必须 admin-only）。

## 2. 提交链（分支 `codex/multi-user-basic`）

| 提交 | 内容 |
|---|---|
| `066bc31` | t1：041 迁移 + 契约 + 账号管理 API + 登录角色 + 审计 + API/迁移测试 + 规格/台账 |
| `91711dc` | t1：`.dsh`/docs 索引同步 |
| `79da52f` | t2：路由级角色守卫（14 个 router/routes 文件）+ `account-role-matrix.test.ts`（3 例）+ 规格 §2.1/§8.1 + 台账 MU-12…14；4 个迁移计数测试各补 041 的一次 down |
| `d9c9a2a` | t3：Web 系统维护「账号」页签 + `role-gate.tsx` 入口隐藏 + `api/account-error.ts` + `accounts.spec.ts`（2 例）+ impact-map + 规格 §10 + 台账 MU-15…17 |
| 本收尾提交 | t5：本验收 + `PRODUCT_MASTER`/`IMPLEMENTATION_PLAN`/`AUDIT_FINDINGS`/`DECISION_LOG`/`.dsh` + F1 规格修正（仅文档）；L3 在代码 HEAD `d9c9a2a` 执行 |

## 3. 功能验收清单

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 041 up 回填存量 admin、ENUM 拒绝非法角色、up 守卫拒绝列已存在、down 有 operator/停用数据拒绝、恢复后 down 只删两列且账号/密码哈希不变、空库 down/up 结构一致 | 通过 | `multi-user-role-migration.test.ts` 2/2；t4 复跑 9/9（含账号 4 文件） |
| 2 | 账号管理：创建（默认 operator/显式 admin）、重复用户名 409、用户名/密码规则 422、列表字段与排序、停用/启用/重置/改角色、停用自己 409、最后启用 admin 停用/降级 409、两 admin 并发降级一成一败 | 通过 | `account-admin.test.ts` + `account-admin-guards.test.ts` 4/4；t4 复跑 |
| 3 | 停用即撤销全部会话：Web/PDA/小程序旧令牌 401；停用账号密码正确 403、密码错误 401；重置密码旧密码/旧会话失效、新密码可登录；现有 `owner` 迁移后 admin、登录不变 | 通过 | 同上；identity 相关测试 |
| 4 | 审计：六类 `account.*` actor 正确、before/after 不含密码/哈希/令牌；403 失败尝试写 `operation_attempts`（actor=真实账号、code=`ROLE_NOT_ALLOWED`）；成功动作 `operation_log.actor` 取会话账号 | 通过 | `account-admin.test.ts` 审计断言、`account-role-matrix.test.ts` |
| 5 | 路由级守卫：34 条 admin-only 路由逐条 403；operator 正向可建单/扫码/清点/确认入库/发货/完成/盘点；管理员不被误拦；web/pda/miniapp 角色一致 | 通过 | `account-role-matrix.test.ts` 3/3；t2 定向回归 121/121 |
| 6 | Web：账号页签全流程（默认仓管员、重复用户名中文提示、停用/启用、重置密码、调整角色）与 1440/1280 截图；仓管员 `/maintenance` 中文 403 说明、无页签、`/accounts` GET+POST 403、基础资料写/库存调整入口隐藏、建单与确认入库保留、看不到撤销/更正 | 通过 | `tests/e2e/accounts.spec.ts` 2/2（t3 34.3s、t4 35.8s）；截图 `.local/evidence/multi-user-*`（不进 Git） |
| 7 | 文档/规格一致：角色矩阵、路由级清单、Web 可见性、F1 弹窗口径、已知边界（侧栏未隐藏、会话缓存 30s）均写入规格与台账 | 通过 | `MULTI_USER_SPEC.md` §2/§2.1/§8.1/§10、`DECISION_LOG` MU-1…17、`AUDIT_FINDINGS` AF-MU-1…5 |
| 8 | 既有功能不回归：完整单测与完整 E2E（主/目录分别执行、分别判定） | 通过 | §4 L3 |

## 4. 验证与 L3 证据

**L0（代码 HEAD `d9c9a2a`）**：`npm run check:preflight` exit 0（typecheck 全 workspace；`check:copy` 0 命中；design-tokens 新增 0、待清理 0；hover-tooltip 裸 DOM title 0）。
**构建（同一 SHA）**：`npm run build` exit 0（严格类型检查 + Web 生产构建）。
**契约生成**：`npm run openapi`，`docs/api/openapi.json`/`ENDPOINTS.md` 含 `/accounts` 六个端点，重复生成无漂移。

**L3（代码 HEAD `d9c9a2a`，主/目录分别运行、分别判定）**：

| 轮次 | 命令 | 结果 |
|---|---|---|
| R13 完整单测 | `npm run test` | **825/825 pass（29m11s，exit 0）** |
| R13 完整 E2E 主套件 | `npm run test:e2e`（主配置，`retries=0`） | **398 passed + 1 failed（44.8m）**：`corrections.spec.ts:192` 日期面板点击断言（FL-13） |
| R13 完整 E2E 目录套件 | `npm run test:e2e`（目录配置，`retries=0`） | **20/20 pass（4.5m）** |

**R13 失败诊断（按「L3 失败诊断与重跑纪律」）**：

- **冻结证据**：`.local/evidence/multi-user-l3-r1/`（main.log、report.json、summary.json、失败用例 trace/error-context/截图）。
- **缩小复现**：单跑 `corrections.spec.ts` **5/5 pass**（52.9s）；失败用例 `--repeat-each=10` **10/10 pass**（1.7m）——隔离 **0/15 复现**。
- **根因分类**：**测试（E2E 日期面板点击时序）**。trace 显示点击时 antd 日期面板处于 `ant-slide-up-enter-active` 入场动画，Playwright 多次「element is not stable」重试后点击，推定落点受动画位移影响（实得 2026-11-16）；本批未改更正日期默认逻辑与 `corrections.spec`，t3 只按角色隐藏入口且 E2E 以管理员运行。登记 `E2E_FLAKE_LEDGER` **FL-13（开放）**。
- **L3 判定**：R13 主套件未全绿，**本轮 L3 未通过**；按纪律在**新 SHA**（t5 文档提交，代码字节与 `d9c9a2a` 相同）重跑完整 E2E 一次，结果见 §4.1。

### 4.1 L3 R14（新 SHA，文档提交后重跑完整 E2E）

| 套件 | 命令 | 结果 |
|---|---|---|
| 完整 E2E 主套件 | `npm run test:e2e`（主配置，`retries=0`） | **399/399 pass（44.6m，2678.1s）**，exit 0、flaky 0 |
| 完整 E2E 目录套件 | `npm run test:e2e`（目录配置，`retries=0`） | **20/20 pass（4.5m，270.7s）**，exit 0、flaky 0 |

- R14 在 `d38d780`（t5 文档提交，代码字节与 `d9c9a2a` 相同）执行：主套件 399/399 首跑全绿（上一批 397 + `accounts.spec.ts` 2 例 = 399），目录套件 20/20；FL-13 用例本次通过（未复现，**不因此关闭 FL-13**）。
- 证据：`.local/evidence/multi-user-l3-e2e-r14.log`、`.local/e2e-artifacts/suites/`（main.log / catalog.log / summary.json）。
- **三个结论分离**：① L3 R14 在最终代码字节上通过；② FL-13 仍为 OPEN（仅一次未复现，关闭需最终代码 repeat5 或修复）；③ 是否合并由用户明确批准，本收尾不 merge/push。

完整单测沿用 R13 在相同代码字节上的 **825/825**（t5 仅文档改动，未改产品/测试/迁移）。

**本收尾只改文档**：L3 后仅新增 `docs/` 与 `.dsh/` 文档、未改产品代码/测试/迁移，按「L3 后代码有改则重跑」纪律无需重跑单测；E2E 因 R13 失败按纪律在新 SHA（`d38d780`）重跑一次并全绿。

**边界**：以上是本机自动化与本地合成/临时库证据；不等于实体设备、生产或现场验收。

**预览库与开发样本库（只读核对，2026-12-02）**：

| 库 | 当前最高迁移 | 041 状态 | 决定 |
|---|---|---|---|
| 预览克隆 `maozhi_preview_ee33f6c8441a55c0`（`.local/mysql/fixed-preview.json`） | `041_owner_roles`（41 条迁移） | **已应用**（只读核对：`owner.role`/`disabled_at` 存在，唯一 owner 角色为 admin） | 由队长/用户在合并后按既有预览约定应用；本收尾只读核对、未写库。预览服务需重启后加载合并后的账号 API/页面 |
| 开发样本库 `maozhi_dev_sample`（`.local/mysql/dev.json`） | `031_inbound_line_evidence` | 未应用 | 与既有批次一致：不默认升级；升级需单独立项（备份 + 指纹 + 用户确认），不在本批范围 |

## 5. t4 findings 处理（AF-MU-1…5）

| ID | 级别 | 问题 | 处理 | 状态 |
|---|---|---|---|---|
| AF-MU-1 | info | 规格 §10.1 仍写「行内选择」调角色，代码已改弹窗 + 二次确认 | t5 改为「点『调整角色』打开独立弹窗、单选后二次确认」，与 `DECISION_LOG` MU-15 和代码一致 | **已修（本收尾）** |
| AF-MU-2 | low | 管理员自我降级/重置自己密码后，`authKeys.session` 缓存最多 30s 仍显示旧角色；`/accounts` 写只失效 `accountKeys`。API 每请求读 `owner.role`、403 兜底，无越权 | 规格 §10.1 写明缓存窗口与 403 兜底；本批不扩代码 | **已记录（不修）** |
| AF-MU-3 | low | `impact-map` 的 `apps/api/src/features/auth/` 只映射 `identity.spec.ts`，单独改账号 API 时 L1 不跑 `accounts.spec.ts`（当前 `routes.ts`/`contracts` 映射为 all，批次收口覆盖） | 本批不改 impact-map；后续小批把 `accounts.spec.ts` 加入 auth 目录映射 | **已记录（不修）** |
| AF-MU-4 | info | 侧栏「系统维护」菜单项未按角色隐藏；仓管员点击后页内 403 中文说明、不发账号请求、`maintenance/*` API 全部 403 | 规格 §10.2 写明为已知边界；菜单级隐藏另开小批 | **已记录（已知边界）** |
| AF-MU-5 | info | 单据编号页只有只读预览、无写表单；打印配置（`PRINT_SPEC`/B9）未实现，本期无路由 | 规格 §2.1/§10.2 登记：将来落地单据编号写与打印配置必须 admin-only | **已记录（后续批次）** |

## 6. 边界与未做

- **已合并 master（用户授权）**：merge `e8061a8`（parents `88451d9` + `d7c6b3b`），代码 HEAD `d7c6b3b`，origin/master 同步 `e8061a8`；合并后收尾在 `codex/multi-user-closeout`（仅 docs/.dsh）；本收尾不执行 merge/push。
- **样本库**：预览克隆已应用 041（只读核对，见 §4 表）；`maozhi_dev_sample` 仍未应用 041（031），与既有批次一致不默认升级。
- **PDA/小程序未改代码**：两端仍读取登录响应中的 `role`（可读），但页面不展示角色、不新增账号入口。
- **侧栏「系统维护」未按角色隐藏**（AF-MU-4）；页面内 403 与 API 403 为实际拦截。
- **会话缓存 30s**（AF-MU-2）：自我降级/重置自己密码后的前端旧角色显示窗口，无越权。
- **打印配置/单据编号写表单**（AF-MU-5）：B9/后续批次实现时必须 admin-only。
- 本批不覆盖：实体设备、现场验收、生产部署；P2-6（顺延 042）、P3-0e、B9。

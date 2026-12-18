# P22 系统管理组 B + 侧边导航 + 库存查询内边距（规格）

> **状态（2026-12-17 T10 收口；用户 17:35 新指示 L3 暂缓）：requirements 已确认（用户“按建议”）；实现/独立验证/评审/视觉完成（T2/T3/T6R/T7/T8/T9；候选 `92ef9132`，T1 docs `71fc6ca8`）；G-1 closed、principle gap 0；T10 closeout docs 已更新（只改 docs 与 `.local`）；**P22 组级 L3 暂缓：按用户 2026-12-17 17:35 新指示，与 P23「资料与配置组专项整改」一起在合并候选上执行；P22 单独 L3 未执行**；用户验收未做、未合并/未推送/未重建预览/未应用迁移。**
> 基线：**`master f3d41f3f`**（P20+P21 已合并）；分支 `codex/p22-system-nav-shell`；主工作区；迁移 **122 文件 / 61 组 / 最新 061**，**本批无新迁移**；计数保持 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**；角色仅 `admin` / `operator`。
> 依据：用户 2026-12-17 确认“按建议”；系统管理 B 对照与交接 `.local/evidence/system-management/2026-12-17/REPORT.md`、`DEV_HANDOFF.md`；导航原型 `.local/evidence/navigation-review/prototype.html`；P12 验收与决策 `P12_ACCEPTANCE.md`、`DECISION_LOG` P12D-*；`AUDIT_PAGE_SPEC.md`、`WEB_UX_SPEC` §1、`WEB_SHELL_REVIEW.md`。
> 范围：**①系统管理组 B（六视图）**；**②侧边导航**；**③库存查询内边距**。三项属**同一个 P22 发布单元**，不按子项各自合并或验收。
> 配套：验收方案 [P22_ACCEPTANCE.md](P22_ACCEPTANCE.md)；决策 `DECISION_LOG` P22-1…P22-22；批次 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P22；测试治理 [TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §28。
> **本文件只登记已确认口径与验收目标，不写实现完成、验收通过或 L3 通过；资料与配置组不启动；合并/推送/预览/迁移应用另行批准。**

---

## 1. 范围、不变量与不做项

### 1.1 范围

| 子项 | 内容 | 主要落点 |
|---|---|---|
| ① 系统管理 B（六视图） | 操作记录（统计/分类前置、紧凑筛选行、高级条件下沉抽屉、服务端 `category` + 操作人筛选）、账号管理（三态互斥、行内“更多”、唯一主操作）、健康（运行可用性 / 监控信息完整度分离）、备份与恢复（任务/文件/策略页内子视图）、会计期间（月份列表与详情并排）、高级维护（仅文案：静态清单为“操作前提醒”） | `features/outbound/audit.tsx`、`features/audit/**`、`features/web-lists/**`、`features/system/accounts-page.tsx`、`features/accounts/**`、`features/maintenance/**`、`features/accounting-periods/**`、`packages/contracts/src/audit-registry.ts`、`packages/contracts/src/web-list-query.ts`、`apps/api/src/features/audit/**`、`docs/api/{openapi.json,ENDPOINTS.md}`（生成物） |
| ② 侧边导航 | 展开态 23 项语义图标（`@ant-design/icons`）、分组标题纯文字、折叠六组图标 + 浮层保持、1280 菜单区独立滚动 + 底部折叠固定 + 轻量滚动可发现性、48px 顶栏/面包屑/消息/账号入口保持 | `features/shell/sidebar-groups.tsx`、`components/sidebar-menu/**`、`app.tsx`（仅必要处）、`tests/e2e/{sidebar-ia,shell-p12,sidebar-table-layout,app-header,app-header-account,header-control-states}.spec.ts` |
| ③ 库存查询内边距 | `/stock/query` 的 `.stock-query-page .wms-page-shell` 上下内边距 4px → **24px**（对齐库存组，不采用报表 16px）+ 既有 token 小幅间距补偿，保住首屏行数与首行 y 门槛 | `components/BusinessList/style.css`（仅 `/stock/query` 页范围）；必要时经报告同意的 `styles/p20-visual.css` / stock 局部样式；`tests/e2e/stock-three-pages.spec.ts` 相关门槛回归 |

### 1.2 必须守住的不变量

- **计数**：40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7；**不新增/删除路由（含隐藏）、侧栏项、菜单组、权限点、角色**；角色仅 `admin` / `operator`。
- **迁移**：122 文件 / 61 组 / 最新 **061**；**本批无新迁移**，不改表/列/索引/约束，不改 `apps/api/migrations`。
- **审计写链**：不改审计事件持久化语义、动作集、`operation_log` / `operation_attempts` 写入、脱敏、原始数据（raw）/追踪号保护、只读不可删不可改；分类/操作人只在查询侧派生，不新增写接口、不新增列存储、不读 raw JSON 过滤。
- **业务写链**：不改库存、入库、出库、扫码、盘点、会计期间、备份/恢复/清理的 API、门禁、事务与写链；不改库存切换 API、前置检查与写链；不改报表/对账口径。
- **角色边界**：`/audit` 仍为 admin + operator 只读查询/导出；`/system/accounts` 与 `/maintenance` 仍仅 admin；operator 直达仍为中文 403 且不发数据请求；不新增权限点配置、角色 CRUD、多租户、组织权限、多级审批。
- **账号**：不增加账号删除、第三种角色、RBAC、权限点配置；保留最后启用管理员保护、不能停用自己、重置/停用撤销会话与解绑语义。
- **组件与依赖**：不引入新的 UI 库、图表库、字体或整套设计系统；沿用 antd 6.7 + ProComponents + 既有 `@ant-design/icons`（已安装）与 theme token；颜色/间距只用 token；16px 线性标题图标规则不变。
- **验证与证据**：子批只做 L0/L1/L2；三项全部完成后在最终候选 SHA 上执行**一次完整组级 L3**（用户 2026-12-17 已确认）；截图/量测/失败冻结/测试台账只落 `.local/evidence/p22-*` 与 `.local/`（不进 Git）；不写开发样本库、常驻预览库或生产。
- **范围**：不启动资料与配置组；B9 `/print-config` 不做；筛选控件拖动手柄/宽度偏好不做；不改 P12/P19/P20/P21 历史结论与验收记录。

### 1.3 明确不做项

| 不做 | 说明 |
|---|---|
| 账号行“查看操作记录”跳转 | 旧 P12 审查提案；用户 2026-12-17 确认**不做**；账号表不加该入口，不新增跳转参数/预填逻辑 |
| 备份子视图 URL 参数 / 深链 / 刷新保持 | 仅页内子视图；URL 仍只有 `/maintenance?tab=backup`；刷新回到默认「任务」 |
| 健康新增备份时效阈值 / 新采集器 | 不自行增加“最近备份超时”判定或新监控项；不把未接入误报为故障 |
| 高级静态清单绑定实时服务 / 禁用库存切换 | 仅改文案明确为“操作前提醒”；不改库存切换的 API、服务端预检、门禁与写链 |
| 当前页本地过滤冒充全量 | 分类/操作人必须由服务端按完整查询范围处理；列表、统计、时间线、导出同源 |
| 筛选控件拖动手柄 / 宽度偏好保存/同步 | 不属于本批；现有表格列宽/列偏好保留 |
| 审计删除/清理、编辑、导出字段改造、新增分类列 | 审计只读；本批分类以筛选条 + URL 体现，不新增列表「分类」列；导出列不变 |
| 账号搜索/筛选 | 参考稿为示意，不在已确认范围；不新增账号搜索控件/接口 |
| 新路由/隐藏路由/菜单项/权限点/角色/写接口/迁移 | 一律不加；超范围先停下报告 |
| 资料与配置组、B9、P21 重做、P20 整改重做 | 不启动、不重做 |

---

## 2. 已确认口径总表（用户 2026-12-17“按建议”）

| # | 已确认口径 | 落点 |
|---|---|---|
| C1 | 系统管理采用 **B 方案（六视图）**：操作记录、账号管理、健康、备份与恢复、会计期间、高级；保留现有路由、角色边界与业务能力，重排页面层级 | §3 |
| C2 | 操作记录：统计与分类放到结果前；常用时间/类型/关键字收拢为紧凑筛选行；渠道、结果、危险操作、操作人放高级筛选抽屉 | §3.1 |
| C3 | 审计新增**服务端** `category`（`business` / `identity` / `configuration`）与操作人筛选；按现有审计动作映射；列表/统计/保存视图/导出/时间线同一查询范围；**禁止当前页本地过滤**；更新 `AUDIT_PAGE_SPEC`/契约/API/OpenAPI；**无新迁移** | §3.1、`AUDIT_PAGE_SPEC` §17 |
| C4 | 账号管理：加载中 / 请求失败 / 已加载空列表**互斥**（修 P12 F-02）；低频安全动作收行内「更多」；「新建账号」仍唯一页面主操作；**不做**账号行“查看操作记录”跳转 | §3.2 |
| C5 | 健康：**运行可用性**与**监控信息完整度**（监控覆盖度）分离；`unsupported` 中性（不单独把总体提升为故障/关注）；`pending` 明确为“检查中”；`error` 与消息失败/中断语义保持；**不新增备份阈值** | §3.3 |
| C6 | 备份与恢复：任务 / 文件 / 策略拆为**页内子视图**（默认任务）；**不加 URL 参数/深链**；恢复/清理/原因/二次确认/恢复报告/异步任务全部保留 | §3.4 |
| C7 | 会计期间：月份列表 + 所选期间详情**并排**；保留 **24 个月**、阻断/余量提示语义、全部详情；1280 验证键盘与滚动 | §3.5 |
| C8 | 高级维护：**仅改文案**，明确静态执行前清单是“操作前提醒”（需现场核验），不绑定实时服务、不作为准备完成凭证；不改库存切换 API/门禁/写链 | §3.6 |
| C9 | 导航：展开态 **23 项**加语义图标（`@ant-design/icons`，优先沿用 `routes.ts` 语义，缺项补齐并写映射表）；**分组标题保持纯文字**；折叠六组图标 + 浮层 / active / badge / 键盘保持 | §4.1 |
| C10 | 导航 1280：菜单区独立滚动、底部折叠固定不随菜单滚走、轻量滚动可发现性（不挤压、无横向滚动）；**48px 顶栏 / 面包屑 / 消息 / 账号入口保持** | §4.2 |
| C11 | 库存查询：`.stock-query-page .wms-page-shell` 上下内边距 **4px → 24px**（对齐库存组；不采用报表 16px）；以页头/间距小补偿保证 **1440 首屏 ≥7 行、1280 首屏 ≥5 行**及首行 y 阈值（1440 ≤480 / 1280 ≤540）不破；**不缩字号、不隐藏、不改阈值** | §5 |
| C12 | 三项属**同一发布单元**，全部完成后在最终候选 SHA 上执行**一次完整 L3**；子批只做 L0/L1/L2，不跑完整 test/E2E | §8 |
| C13 | 不启动资料与配置组；筛选控件拖动/宽度偏好不在本批；合并/推送/预览/迁移应用另行批准 | §1.3、§8 |
| C14 | 文档同步并保留历史：旧“未启动/未实现/两入口五页签”现状行更正但不删除历史；P12 F-01/F-02/F-03 处置登记；P19/P20/P21 密度口径加 P22 注记（不改写历史） | §6、`DECISION_LOG` P22-14 |

---

## 3. ① 系统管理组 B（六视图）

### 3.0 六视图共有约束

- 路由不变：`/audit`、`/system/accounts`、`/maintenance?tab=health|backup|period|advanced`（默认 `health`，`?tab=` 可深链；旧 `?tab=accounts` → `/system/accounts`、`?tab=bucket-switch` → `?tab=advanced` 的既有 replace 行为不变）。
- 角色可见不变：管理员三入口（操作记录 / 账号管理 / 系统维护 4 tabs）；operator 仅操作记录；直达账号/维护给中文 403、不发数据请求。
- 1440×960 与 1280×800 双宽：无整页横向滚动、无控件重叠遮挡、必要内容与操作列可见；**不缩字号、不隐藏必要字段/功能**；长内容在容器内换行/内部滚动。
- 视觉只用既有 token 与 antd/ProComponents 组件；不新增依赖；危险操作保持二次确认 + 原因（重开/恢复/清理/切换）；状态、类型、结果一律业务中文（不显示 `business`/`identity`/`configuration` 等枚举值）。
- 既有接口与读取水位、现有 E2E 业务断言保留（仅更新因布局/入口变化的选择器与状态路径）；测试改动先证明旧断言失效或规格变更，禁止删断言/加 retries/sleep/fixme/放宽阈值。
- 页面错误/加载/空态语义保留并清晰；历史完成页面（P12）的验收结论只在 P12 记录中保留，P22 结果另记。

### 3.1 操作记录 `/audit`

#### 3.1.1 页面顺序与布局

自上而下：

1. **页头**：标题「操作记录」+ 说明 + 唯一导出入口（沿用现状；只读，无写操作）。
2. **统计条**（结果之前）：记录数、失败数、涉及对象数、危险操作数；失败数/危险操作数可点击切换对应筛选；统计与列表使用**同一筛选条件、同一读取水位、完整查询范围**（不是当前页统计）。
3. **分类条**（结果之前，与统计相邻）：`全部`、`业务操作`、`账号与安全`、`配置变更` 四个选项；`role="tablist"` / `role="tab"` / `aria-selected`，键盘可达；选中写入 URL `category`；`全部` = 不传 `category`。
4. **紧凑筛选行**：时间范围（默认近 7 个上海自然日，保持不变）、操作类型、关键字；查询/重置；**高级筛选**按钮（显示已生效高级条件数量）打开抽屉；已生效条件以可清除 chips 展示（沿用/扩展现有 chips）。**时间/类型/关键字保持第一行可操作，不折叠、不隐藏。**
5. **结果工具栏**：结果计数与「列表 / 时间线」切换；保存视图 / 默认视图沿用 P10 现有入口、key/schema 与键盘行为，不新增第二套保存视图入口（参考稿中的“已保存视图”按钮仅示意）。
6. **结果**：列表或时间线；空态「该时间范围内没有操作记录」+「调整筛选」保留（可按分类/操作人筛选给出同口径空态）；首次加载/更换筛选只替换结果区为骨架，页头与筛选保留。

- **高级筛选抽屉**：渠道、结果、危险操作、**操作人**；应用后写入 URL/条件，条件清除/重置恢复默认；抽屉打开/关闭焦点行为沿用现有 Drawer。
- 参考稿对照：当前首条约 y=730@1440×960，B 约 y=380@1440×960。本批**目标**是统计与分类先于结果进入首屏、结果明显上移；**不新增像素硬门槛**，由设计理念审计按 1440/1280 判定；不得以隐藏筛选/功能换位置。
- **不新增列表「分类」列**（分类由分类条与 URL 表达）；现有列、类型图标、危险/失败着色、详情抽屉、原始数据折叠区均保留。

#### 3.1.2 `category` 枚举、映射与查询

- 枚举（契约冻结）：`business` | `identity` | `configuration`（界面：业务操作 / 账号与安全 / 配置变更；不传 = 全部）。API 不新增 `all` 值；非法值按契约校验拒绝（与现有枚举筛选一致）；Web 从 URL/旧视图回填时先按契约校验，非法值丢弃，不发送非法参数。
- **映射唯一来源**：`packages/contracts/src/audit-registry.ts` 的动作注册表 + 契约中的分类映射（规则为主、显式列例外）；服务端查询谓词按映射生成条件；**不读 raw JSON、不改写库、不加列**。映射如下（2026-12-17 冻结）：

| category | 规则（按 `auditActions[action].kind` 及显式动作） | 覆盖示例 |
|---|---|---|
| `identity`（账号与安全） | `kind = account` | `auth.login` / `auth.logout` / `auth.profile` / `auth.password` / `auth.session.revoke` / `auth.sessions` / `auth.me`、`account.read` / `account.create` / `account.disable` / `account.enable` / `account.password-reset` / `account.role` / `account.wechat.bind` / `account.wechat.unbind` |
| `configuration`（配置变更） | `kind ∈ {master, master.owners, catalog, custom-field, product-batch, contact, vehicle}`；显式动作 `stock.display_plan.save`、`stock.bucket_switch.create` / `stock.bucket_switch.promote` / `stock.bucket_switch.abort` / `stock.bucket_switch.supersede`、`stock.rough_location.update` | `master.*`（含 `master.import`/`master.options.legacy-map`）、`owner.capability.save`、`catalog.*`（upload/publish/copy_legacy/abandon/rebuild）、`custom-field.*`、`product-batch.*`、`contact.*`、`vehicle.*`、`stock.display_plan.save`、库存切换四动作、`stock.rough_location.update` |
| `business`（业务操作；默认） | 其余全部，含 `kind ∈ {inbound, outbound, inventory_operation, correction, stocktake, cycle-count, exception, statement, accounting-period, export, message, maintenance, handoff, batch, stock, request, unknown}` 与未注册/历史动作 | 入库/出库/扫码/作业清单/库存调整/更正/盘点/循环盘点/异常包/对账/关账/导出/消息/维护任务/条码交接/批量操作/未识别动作 |
| `business` 的查询实现 | 用 `action NOT IN (identity ∪ configuration)` 计算默认类，保证未注册/历史动作**稳定归 business 且不丢行** | — |

- 映射必须**覆盖全部现有动作**（契约测试枚举 `auditActions` 全量并断言每项恰属一类）；新增动作注册时须同时归类（默认 business），不得出现无类动作。
- `category` 同时作用于 `operation_log`（成功事件）与 `operation_attempts`（失败尝试）两个投影；不因分类漏掉失败尝试或历史未记录结果行。
- **操作人筛选**：参数名 **`actor`**（可选；trim 后精确匹配 `actor`，空忽略，上限 200 字符，沿用现有文本参数）；匹配服务端认证后的操作人值，不匹配关键字/自报账号；`actor` 与关键字模糊匹配可并存（AND）；不新增操作人选项接口，不从前页/当前页数据推导选项；界面为可输入文本（占位提示“操作人用户名”），在高级筛选抽屉内。
- **组合条件**：`category`、`actor` 与时间、类型、关键字、渠道、结果、危险操作、排序、分页全部 AND 组合；结果跨页一致（>1 页同样成立）。
- **同源范围**：列表（`GET /api/v1/web/lists/audit`）、统计（记录数/失败数/涉及对象数/危险操作数）、时间线（`GET /api/v1/web/lists/audit/timeline`）、导出（`POST /api/v1/web/exports`，含全部/本页/选中范围与核对界面）、URL 回显/chips、保存视图/默认视图回填，全部使用**同一谓词与同一读取水位**；禁止任何一处只过滤当前页。
- **保存/默认视图**：`view-entry` 白名单加入 `category`、`actor`；旧保存视图/默认视图无此两项仍有效（= 全部/不限操作人）；不改 P10 key/schema/`WEB_LIST_VIEW_SCHEMA_VERSION`；视图回填/失效逻辑与既有参数一致。
- **响应行与中文映射**：`auditRowSchema` 可携带服务端 `category`（与查询同一映射；`auditCategoryText` 提供“业务操作/账号与安全/配置变更”中文映射）；本批 UI **不新增分类列**、列表/详情/导出仍不显示英文枚举，导出列不变；分类用于筛选/数据一致性/后续展示。
- **角色与原始数据不变**：admin/operator 查询/导出权限按现有生效规格（041/P12）；原始数据/追踪号仍只在已登录详情的「原始数据」折叠区按需读取、脱敏与受保护导出；列表、时间线、普通导出不出现原值/追踪号；不新增导出字段。
- **契约与生成物**：`webAuditQuerySchema` 增加 `category` / `actor`；审计列表/统计/时间线/导出查询与响应在适用处同步；`npm run openapi` 重新生成 `docs/api/openapi.json`、`docs/api/ENDPOINTS.md` 并纳入实现提交；**无迁移**。
- **兼容**：分类为查询侧派生，旧记录不需要回填；历史/未注册动作不报错；旧 URL（无 `category`/`actor`）行为不变；默认近 7 天与上海时区不变。

**受影响文件（预计，实施以 diff 为准）**：`packages/contracts/src/audit-registry.ts`、`packages/contracts/src/audit.ts`（如适用）、`packages/contracts/src/web-list-query.ts`、`apps/api/src/features/audit/query.ts`（及列表/统计/时间线/导出消费处）、`apps/web/src/features/outbound/audit.tsx`、`features/audit/**`、`components/BusinessList/view-entry.ts`、`features/web-lists/audit-*.tsx`（仅必要）、`docs/api/*`（生成）；`AUDIT_PAGE_SPEC.md` §17。

### 3.2 账号管理 `/system/accounts`

- **状态互斥（修 P12 F-02）**：列表/内容区域任一时刻只呈现以下一种状态：
  1. **加载中**：仅加载态（表格 loading / 骨架）；不显示「暂无账号」、不显示「正在读取账号」与空表并存、不显示基于未加载数据的 0 值统计；页头与「新建账号」保留。
  2. **请求失败**：仅错误提示 + 重试（保留 `RequestError` 语义与中文原因）；不显示加载文案、不显示空态；重试进入加载态并按结果切换。
  3. **已加载空列表**：仅空态（暂无账号）+ 新建引导；不显示加载/错误。
  4. **已加载有数据**：统计卡 + 数量 + 表格。
  - 数量/状态文案不得在错误态仍显示「正在读取账号」；任何两种状态不得同时出现。
- **行内动作**：保留「调整角色」为直达链接；**低频安全动作收进 antd 行内「更多」菜单**：重置密码、停用/启用（按当前状态二选一）、解绑微信。原二次确认/危险样式保留：停用与解绑微信保留二次确认（Popconfirm 或 `modal.confirm` 等价确认均可，危险按钮/危险菜单项与禁用态保留；文案与语义不变），重置密码保留原 Modal + 二次确认；启用沿用现有直接启用流程。菜单支持键盘（Enter/Space 打开、方向键、Esc 关闭、焦点回焦到触发按钮）、点击外部关闭；禁用态沿用（不能停用自己、最后启用管理员保护、解绑仅已绑定且小程序可用时可点等）；打开菜单不造成表格行位移/横向溢出。
- **唯一主操作**：页头只有「新建账号」一个 `primary` 按钮（刷新等为默认按钮）；新建账号抽屉/所有模态框的主按钮在弹层内，不计页面主操作。
- **不做**：账号行「查看操作记录」跳转；账号搜索/筛选；账号删除；第三种角色；RBAC/权限点。
- **角色/权限**：operator 直达 `/system/accounts` 仍中文 403、不发数据请求；admin 动作集合不变；统计卡（启用/已绑定/未绑定/停用）与 403、footer 风险提示保留。
- **1280**：操作列与“更多”菜单可达、不遮挡、无页面横向滚动；账号样本少时以 1440/1280 布局验收，批量账号密度不作硬门槛但不得引入溢出。

### 3.3 系统维护 · 健康 `?tab=health`

- **两条结论分离**：
  - **运行可用性**（主结论，看核心运行）：`database` / `disk` 任一 `error` → **存在故障**；任一 `pending` → **检查中**（系统检查中）；其余 → **正常**。文案沿用/贴近现有“系统运行正常 / 系统检查中 / 系统存在故障”语义；`backup` / `messages` / `http` 不抬高运行可用性，而进入监控信息完整度结论（见下）。
  - **监控信息完整度**（监控覆盖度；独立结论，中性展示，不抬高运行可用性等级）：`backup.status = error` → **监控信息存在异常**；`http.status = error`、消息扫描 `failed`/`interrupted`、最近备份任务或自动调度 `failed`/`interrupted` → **监控信息需要关注**；`http`/`backup` 为 `pending` 或消息扫描为 `running` → **监控信息检查中**；`http`/`backup` 为 `unsupported` 或消息扫描为 `unknown` → **监控信息不完整**（中性/信息语义）；其余 → **监控信息完整**。`unsupported`/`unknown` 不得单独使可用性或完整度变成故障/告警色。
- **状态语义**：
  - `unsupported`：显示「未接入」，中性标签；**不**单独计入故障/关注，**不**使结论变红/黄；说明采集器未接入（如磁盘容量、近 24 小时 HTTP 请求统计）。
  - `pending`：显示「检查中」（原“进行中”改为“检查中”），处理中样式；不计入故障/关注。
  - `error`：显示「异常」，错误样式；`database`/`disk` 的 error 使运行可用性为“存在故障”；`backup` 的 error 与 `http` 的 error 按监控信息完整度显示“存在异常/需要关注”（语义保持，不消失）。
  - 消息扫描：`failed`/`interrupted` 使监控信息完整度为“需要关注”（语义保持，不消失）；`unknown` 按“未接入/不完整”中性展示；`running` 按“检查中”；不改消息中心/扫描逻辑与文案映射（除状态归类）。
  - **不新增最近备份时效阈值**：不按“距今超过 N 小时/天”推断超时、不新增阈值常量；最近备份继续按现有状态、最近成功/失败与自动调度信息展示。
- **卡片保留**：数据库、磁盘、最近备份、消息扫描、HTTP 采集（近 24 小时请求统计）的来源、采集时间、有效指标/原因保留；错误中文原因保留，不显示内部堆栈。
- **请求态**：加载骨架、刷新 loading、健康请求失败的错误提示 + 重试语义保留（失败时不展示旧结果，沿用现有 `unavailable` / `databaseUnavailable` 语义）。
- 允许纯 Web 计算与文案调整；**不改健康 API/契约**；不新增采集器或后端指标。

### 3.4 系统维护 · 备份与恢复 `?tab=backup`

- **页内子视图**：`任务` / `文件` / `策略`（antd Segmented / Tabs 等等价官方切换；键盘可达、选中态可读，可访问语义按所用组件，如 `role=group`+`radio` 或 `tablist`/`tab`，须有可访问名）；**默认「任务」**；切换只改变页内展示。
- **不做 URL 参数/深链**：URL 保持 `/maintenance?tab=backup`；不新增 `sub`/`view` 等子视图参数；刷新、收藏、从别处返回后仍进入默认「任务」；不提供子视图深链。
- **页级动作区**：`立即备份`（唯一主操作，运行中/不可用禁用或 loading 语义沿用）与 `刷新` 保留在子视图标签上方、对三个子视图始终可见（不随子视图隐藏；与参考稿放在「文件」工具栏的差异为有意：确保默认「任务」视图可立即备份，设计审计记录为 acceptable deviation）。
- **任务**：最近维护任务表（最近 20 条提示、状态中文、耗时、操作人、原因、开始/完成时间、恢复任务「查看报告」进入报告/详情）保留；加载/失败/空态/进行中态保留；任务读取失败仍展示错误与重试。
- **文件**：备份文件表（生成时间、大小、类型、SHA-256、下载、恢复）保留；空态/读取失败/加载态保留；恢复入口仍从文件行进入**既有确认流**（展示来源文件、原因必填、二次确认），确认后进入恢复报告/异步任务跟踪（既有 `RestoreDetail` 轮询与失败保留报告）；取消不产生写入。
- **策略**：保留策略说明（30 天全部 + 含本月最近 12 个自然月每月最新；北京时间；来源与预备份文件持续保留）与「清理过期备份」危险确认、清理结果/部分失败提示保留；清理禁用条件（任务读取中/失败或运行中）沿用。
- **异步与运行中语义**：备份/恢复/清理使用既有异步任务与轮询接口，不改 API、写链、门禁；存在活动任务时禁用恢复/清理/备份的既有规则保留；异步提交受理提示、任务状态刷新、恢复报告保留。
- 不改 `BackupTab` 之外的数据读取与写入；不新增分页/接口；参考稿小样本（2 任务/2 文件）不能作为 20 条上限与多页文件的大数据量验收。

### 3.5 系统维护 · 会计期间 `?tab=period`

- **主从并排**：左侧月份列表（最近 **24 个月**，沿用 `ACCOUNTING_PERIOD_DEFAULT_LIST_MONTHS` 与既有 API 数据），右侧所选期间详情；**默认选中当前月**（沿用现状）；在 1440 与 1280 均并排（不改为上下堆叠、不隐藏详情）。
- **月份列表**：每月显示月份、当前月标记「本月」、状态/阻断计数（存在待入账阻断时显著标示）与余量提示计数；选中项有清晰选中态（`aria-current`/`aria-pressed` 或等价）；**键盘可达**：Tab 到月份行，Enter/Space 选择；若实现为 listbox，支持方向键/Home/End；焦点环可见；选择后详情随选中更新（保持已加载/加载态）。列表在固定高度内**内部滚动**（1280 保证详情与主要阻断信息同屏可见），滚动到选中项/键盘聚焦项可见；列表不把详情挤出到首屏之外。
- **详情保留全部内容**：所选期间状态、关账时间/人、重开记录与原因、关账版本、待入账阻断明细（待确认入库、活动趟/待补重量、待归行、未关闭作业会话）、余量待提（仅提示）、关账记录（版本/时间/人/行数/包数/吨数/按仓库汇总）；长表在详情容器内换行或内部横向滚动，不造成整页横向滚动、不截断详情段落。
- **语义不变**：待入账类继续**阻断关账**（阻断时关账按钮禁用/不可提交并说明原因）；余量待提**只提示、不阻断**；关账/重开仍需原因 + 二次确认（Modal 保留）；重开/关账后的选中与提示沿用；不改 API/写链/历史单据/库存流水。
- **状态**：列表加载/失败/空数据与详情加载/失败/重试保留；读取失败不伪装为空；空月份显示空态；切换月份时详情旧数据不跨期间错显。
- **1280 验证**：两栏均可见、无整页横向滚动、无遮挡、无缩字号；月份列表内部滚动与键盘选择可用（由 T7/T9 以真实页面与键盘 probe 记录，不新增专门键盘 E2E）。
- **关账/重开确认弹窗（实现补充口径，2026-12-17 T3 t21 / G-1 修复 `92ef9132`）**：关账确认弹窗 `centered`、`className="period-modal"`、宽度 **`min(920px, calc(100vw - 32px))`**（原 520px）；重开弹窗加 `centered`/`period-modal`、宽度保持 520px。弹窗正文：`.period-modal .ant-modal-body { min-width:0; max-height:calc(100vh - 240px); overflow-x:hidden; overflow-y:auto }`（body 内纵向滚动，header/footer 在 body 外、footer 首屏可见）；`.period-modal-content` grid `minmax(0,1fr)`、内部 Space/section/Table 包装 `min-width:0; max-width:100%`；表内容 `overflow-x:auto` 保留表内横向滚动（5 表中 3 表 872→980/1050/920 内滚）。不隐藏字段、不缩字号、不改阈值与确认/阻断/禁用/加载/关闭/重开原因/勾选语义；`.period-detail` 的 F-PROD-02 约束全部保留。920/32/240 为组件级响应式常量、未入设计 token（T9 low 观察、不阻断）；fresh 库 2026-11 默认无待入账、blocked 样本需隔离库播种（夹具注记）。

### 3.6 系统维护 · 高级 `?tab=advanced`

- **仅文案调整**，不改结构与门禁：
  - 静态清单标题/说明明确为「操作前提醒（静态清单，需现场核验）」；条目状态由「未就绪 / 未确认」改为「需现场核验」（或等价明确静态措辞）；去除“缺一项都不能继续”这类会被理解为页面实时门禁的表述，改为说明“本清单为操作前提醒，不实时读取服务状态，也不作为准备完成凭证；是否可执行以库存切换实际流程的服务端预检与确认门禁为准”。
  - 保留：管理员门禁（operator 无入口、直达 403）、默认折叠（`Collapse` 默认收起）、实施/迁移窗口说明、危险提示、既有库存切换组件（含其自身预检/阻断/原因/确认）及页脚说明。
- **不绑定实时服务**：不新增健康/备份/停写状态的实时查询或勾选联动；不因静态清单禁用/绕过库存切换；不改库存切换 API、服务端前置条件、门禁与写链。
- **F-03 处置**：P12 记录该静态清单“不联动”；P22 以文案明确其“操作前提醒”定位，**不宣称实现实时联动**；F-03 按设计口径保留（非缺陷修复），实际门禁不变。
- 不做：新增强制检查、双人复核流程、功能开关、实施环境判断或库存切换功能变更。

---

## 4. ② 侧边导航

### 4.1 展开态 23 项语义图标与分组标题

- **展开态（208px）**：23 个菜单项各加一个语义图标，使用已安装的 `@ant-design/icons`；图标**装饰性**（`aria-hidden` / 不进入可访问名），可访问名仍由中文文本（及折叠态 `aria-label`）提供；图标 16px 级（`font-size` 用既有 token），默认次级文字色，hover/active 使用主色 token；与文字间距统一；**不改 208/64 宽度、不新增菜单项/路由/角色/权限**。
- **映射表（P22 规范；优先沿用 `apps/web/config/routes.ts` 现有 icon 语义，缺项/歧义按业务语义补齐；T6R 实现报告如采用不同选择，由 T1 以报告为准同步本表与验收/决策）**：

| # | 分组 | 菜单项 | 路径 | routes.ts icon | `@ant-design/icons` |
|---:|---|---|---|---|---|
| 1 | 总览 | 工作台 | `/` | appstore | `AppstoreOutlined` |
| 2 | 总览 | 数据看板 | `/dashboard` | barChart | `BarChartOutlined` |
| 3 | 出入库作业 | 入库记录 | `/inbound` | import | `ImportOutlined` |
| 4 | 出入库作业 | 出库列表 | `/outbound` | export | `ExportOutlined` |
| 5 | 库存 | 库存概览 | `/stock` | database | `DatabaseOutlined` |
| 6 | 库存 | 库存查询 | `/stock/query` | search | `SearchOutlined` |
| 7 | 库存 | 截止库存 | `/stock/as-of` | calendar | `CalendarOutlined` |
| 8 | 库存 | 库存盘点 | `/stocktakes` | audit | `AuditOutlined` |
| 9 | 库存 | 循环盘点 | `/cycle-counts` | schedule | `ScheduleOutlined` |
| 10 | 库存 | 异常包台账 | `/exceptions` | warning | `WarningOutlined` |
| 11 | 报表分析 | 出入库明细 | `/reports/details` | profile | `ProfileOutlined` |
| 12 | 报表分析 | 收发存汇总 | `/reports/stock-summary` | barChart | `BarChartOutlined` |
| 13 | 报表分析 | 库存流水 | `/reports/stock-ledger` | swap | `SwapOutlined` |
| 14 | 报表分析 | 周转率 | `/reports/turnover` | dashboard | `DashboardOutlined` |
| 15 | 报表分析 | 库存库龄 | `/reports/aging` | history | `HistoryOutlined` |
| 16 | 报表分析 | 盘点差异 | `/reports/count-variance` | audit | `DiffOutlined`（与「库存盘点」同 icon 语义，按“差异”区分补齐） |
| 17 | 报表分析 | 货主对账单 | `/statements` | fileText | `FileTextOutlined` |
| 18 | 资料与配置 | 基础资料 | `/master-data` | appstore | `AppstoreOutlined` |
| 19 | 资料与配置 | 业务配置 | `/configuration` | setting | `SettingOutlined` |
| 20 | 资料与配置 | 条码目录 | `/catalog` | barcode | `BarcodeOutlined` |
| 21 | 系统管理 | 操作记录 | `/audit` | audit | `AuditOutlined` |
| 22 | 系统管理 | 账号管理 | `/system/accounts` | user | `UserOutlined` |
| 23 | 系统管理 | 系统维护 | `/maintenance` | tool | `ToolOutlined` |

- 图标映射在侧栏壳内集中维护（单一来源，入口由路由 `path` 绑定）；`routes.ts` 既有 `icon` 字符串保留为元数据、不改路径/组件/隐藏属性，**不用 iconfont 字符串渲染展开态图标**。
- **分组标题保持纯文字**：六组标题仍 12px、次级色、无图标、不可导航；组名与项之间 4px、组与组之间 8px、展开组内项距 2px 的既有节奏不变；不把组标题改成带图标/箭头按钮（参考稿的 chevron 不采用）。
- 图标加入后：23 项文本不被挤压/截断；库存盘点角标（`StocktakeMenuLabel`）仍完整显示且不挤出 208px；行高/间距沿用现有（32px 项高）；不改变默认只展开当前组、用户手动展开组按身份记忆、路由切换自动展开当前组的既有行为。
- **折叠 64px 保持**：只显示 6 个分组图标（组名文本隐藏但在可访问名中）；hover/focus/click 打开官方浮层；浮层含组名标题 + 选项（图标 + 中文名 + 真实 badge + active）；键盘（Enter/Space/方向/Esc/回焦）与触摸可用；不把 23 项图标平铺；折叠态当前组 active、浮层 active 补偿；不新增第三级菜单。
- badge 规则不变：仅库存盘点真实进行中数量；0/加载/失败不显示占位；消息未读仍在顶栏不重复进侧栏。

### 4.2 1280 滚动、底部折叠与可发现性

- **菜单区独立滚动**：208px 展开态菜单区在 1280×800 高度不足时由菜单容器内部纵向滚动（`flex:1; min-height:0; overflow-y:auto; overflow-x:hidden` 等生效效果）；页面不整体滚动侧栏、不挤压内容区、无横向滚动。
- **底部折叠固定**：折叠/展开控制固定在侧栏底部，位于滚动区之外，不随菜单滚走、不被最后一项遮挡、始终可点/可键盘聚焦；1440×960 与 1280×800 均如此；折叠后 64px 行为不变。
- **滚动可发现性（轻量）**：使用**细可见滚动条**（token 配色，约 6px，参考原型 `.menu-scroll` 的 thin scrollbar/`scrollbar-color`/`overscroll-behavior: contain` 方向）和/或**固定 footer 行内（折叠按钮旁）的非交互轻量提示**（仅当菜单溢出且未滚到底时显示，如“滚动查看”；`aria-hidden`/不可点/不抢焦点）；不覆盖菜单项、不位移折叠按钮、不新增可点按钮/第二滚动条、不引起布局偏移（尊重减少动态偏好）；滚到末端时提示消失；颜色只用 token。
- **1280 可达性**：六组全部展开时系统管理 3 项可滚动到达；键盘 Tab/方向/Enter/Space 可操作；焦点滚入可视区；浮层在折叠态不被裁切；不遮挡 footer。
- **48px 顶栏与入口保持**：顶栏高度 48px、品牌/面包屑 `工作台 › 业务组 › 当前页`/环境 chip/消息铃铛+未读 badge/账号菜单四项与角色显示均保持现状；不加第二行、不加全局搜索/命令面板/新建/帮助/语言/应用切换。
- 不改侧栏宽度 208/64、组顺序/组名/项顺序、权限过滤（operator 系统管理仅操作记录）、路由/面包屑/页面标题/角标计算。

### 4.3 影响文件与 E2E（导航）

- 预计文件：`features/shell/sidebar-groups.tsx`（或新增 item icon 映射模块）、`components/sidebar-menu/index.tsx`、`components/sidebar-menu/style.css`、`app.tsx`（仅必要处，如 item icon 传入）；不改 `routes.ts` 路径/组件/隐藏属性（icon 元数据保留）。
- 受影响 spec 与断言（实现批同步，业务语义不变，不删/不放宽）：
  - `tests/e2e/sidebar-ia.spec.ts`：六组/项顺序、默认当前组、折叠 6 图标+浮层、消息入口、角标、1440/1280 无溢出——新增展开态 23 项图标可见/可访问名、图标不挤压/不截断、分组标题无图标断言。
  - `tests/e2e/shell-p12.spec.ts`：展开 208 / 折叠 64 / 记忆 / topbar / 1440/1280 无横滚不遮 footer / 无 23 项图标墙——新增 1280 菜单内部滚动、底部折叠固定、滚动可发现性（滚动容器/滚动条或提示存在且不遮项）、项图标断言。
  - `tests/e2e/sidebar-table-layout.spec.ts`：侧栏宽 208 保持；若布局受影响仅更新测量定位。
  - `tests/e2e/app-header.spec.ts`、`app-header-account.spec.ts`、`header-control-states.spec.ts`：顶栏 48px、面包屑、铃铛、账号菜单、返回提示/未读 badge 保持；折叠态选项定位若受图标影响同步。
  - 不新增专门键盘 E2E；键盘/触摸/视觉由 T7/T9 以 probe + 手动步骤 + 设计审计记录（沿用 P20 T12-F-04 裁决②）。
- `tests/e2e/impact-map.json`：若新增/改名 spec 则同步；`apps/web/src/features/shell/` 已有映射，`components` 命中 `all` 时子批按合同定向清单执行。

---

## 5. ③ 库存查询内边距

### 5.1 变更

- 根因：`apps/web/src/components/BusinessList/style.css` 中 `.stock-query-page .wms-page-shell { padding-block: var(--wms-space-4) !important; }`（P19/P20 为保首屏行数压至 4px），与库存组其他页 24px 不一致。
- 目标：**`.stock-query-page .wms-page-shell` 上下内边距改为 `var(--wms-space-24)`（24px）**，与库存组一致；**不采用报表的 16px**；左右内边距保持页面 gutter 24px。
- 仅作用于 `/stock/query`；其它库存页/报表页/列表页样式不变；不改业务功能/筛选/列/排序/导出/保存视图。

### 5.2 补偿与门槛

- +20px 上下内边距会推迟首条数据行并压缩首屏；允许用**既有 token 的小幅垂直间距补偿**，优先在 `/stock/query` 页范围内的既有覆盖项中取最小改动：页头下间距（现 4px）、页头标题/说明行距、`.business-list` gap（现 4px）、结果区 gap（现 4px）、筛选卡纵向内边距（现 4px）等；具体按实测选择并在报告给出前后量测与理由。
- **硬门槛不变**：1440×960 首屏完整可见 ≥**7** 行；1280×800 ≥**5** 行；首行 y：1440 **≤480**、1280 **≤540**（`stock-three-pages.spec.ts` P17/P19/P2-01 的现有断言与口径）；无整页横向滚动；1440 筛选 ≤2 行、1280 综合搜索与匹配方式不重叠；行高上限/列宽语义不变。
- **禁止**：缩小字号、隐藏/删除字段或控件、改表格列宽/行高语义、改验收阈值/断言、用假数据凑密度、改其它页面样式。若在最小补偿下仍无法同时满足门槛且不缩字号/不隐藏/不改阈值，**停下报告队长/用户**，不得静默放宽。
- **量测记录**：T7 在隔离真实数据（正常长度样本）下记录整改前/后：可见行数、首行 top y、行高、筛选行数、滚动宽度、截图 1440×1280；写入 `.local/evidence/p22/t7/`；T9 复验视觉。
- 只改样式文件；如确需 `styles/p20-visual.css` 或 stock 局部，先在报告中列明原因；不改其它 features/测试；`stock-three-pages.spec.ts` 断言保持通过（若选择器受影响仅最小同步，不放宽标准）。
- 历史注记：`P19_SPEC`/`P19_ACCEPTANCE`/`P20_SPEC`/`P20_ACCEPTANCE`/`P21_SPEC`/`P21_ACCEPTANCE` 追加 P22 密度口径注记，说明 P22 仅改 `/stock/query` 上下内边距并仍受原门槛约束；**不改写历史验收结论/数字**。

---

## 6. 文档同步（本批 T1 已按 requirements 完成；实现/收口阶段继续维护）

| 文档 | P22 内容 |
|---|---|
| `docs/P22_SPEC.md`（新） | 本文件 |
| `docs/P22_ACCEPTANCE.md`（新） | 验收方案与矩阵；requirements 确认；当前“待实现/未验收” |
| `docs/DECISION_LOG.md` | 顶部新增 P22 段（P22-1…P22-16）+ 规则行；保留历史行/旧决定 |
| `docs/IMPLEMENTATION_PLAN.md` | 顶部新增 P22 段（范围/前置/子批/不做/测试/预计提交 10–14/状态 requirements 已确认待实现） |
| `docs/PRODUCT_MASTER.md` | P22 入口与状态；更正顶部“系统管理组未启动”过期现状行；历史保留 |
| `docs/AUDIT_PAGE_SPEC.md` | 新增 §17：category 枚举/映射/操作人查询、列表统计导出同源、角色/原始数据不变、布局；历史条款保留 |
| `docs/P12_ACCEPTANCE.md` | 追加 P22 处置：六视图 B/健康/期间/备份/账号三态与 F-01/F-02/F-03 处置；不改写 P12 历史结论 |
| `docs/SYSTEM_MANAGEMENT_GROUP_REVIEW.md` | 顶部 P22 注记：交代 P12 已落地三入口/四 tabs；§1“两入口五页签”为 P12 前历史现状（保留不改）；P22 在已实现基础上做 B |
| `docs/SYSTEM_MGMT_DEV_HANDOFF.md` | 顶部 P22 注记：P12 已实现合并，原“未实现”状态为历史；P22 范围与当前口径指向 P22_SPEC |
| `docs/WEB_UX_SPEC.md` §1 | §1.1/§1.4 增补 P22 导航口径（23 项语义图标、分组标题纯文字、折叠保持、1280 滚动/可发现性、48px 顶栏保持）与受影响导航 E2E 清单 |
| `docs/WEB_SHELL_REVIEW.md` | 顶部/§4.3 增补 P22 导航扩展注记（展开态项图标为 P22 新增；其余 P12 结论保持历史有效） |
| `docs/TEAM_TEST_GOVERNANCE.md` | 新增 §28 P22 发布单元（子批边界、一次完整 L3、失败/重跑/FL 例外/候选冻结、不启动两组、合并等另行批准） |
| `docs/P19_SPEC.md`、`P19_ACCEPTANCE.md`、`P20_SPEC.md`、`P20_ACCEPTANCE.md`、`P21_SPEC.md`、`P21_ACCEPTANCE.md` | 追加 P22 密度口径注记（只增不改，保留历史数字/结论） |
| `docs/api/openapi.json`、`docs/api/ENDPOINTS.md` | 实现阶段 `npm run openapi` 重生成并随实现提交（T1 requirements 不改生成物） |

---

## 7. 测试、验证与证据（实施阶段）

- 子批（契约/API、系统管理 Web 五视图、操作记录 Web、导航、库存查询）只做：
  - L0：`npm run check:preflight`；
  - 定向 API/契约测试、定向 Web 单测；
  - L1：`npm run test:e2e:impact`（impact-map 先行；无映射 fail closed；`contracts`/`pages`/`components` 命中 `all` 时按合同列出定向 spec 集并记录清单）；
  - L2：`npm run build`（由 T7 统一构建）+ 定向/L1；迁移相关无（本批无迁移）；`npm run openapi` 由 T2 执行并核对生成物。
- **禁止子批跑完整 `npm run test` / 完整 `npm run test:e2e`**；子批 L2 不等于组级 L3。
- 受影响测试（预计，以实际 diff 为准）：
  - 契约/API：审计查询/统计/时间线/导出/分类映射全量覆盖/未注册动作/跨页 + 组合条件 + operator 权限 + raw 保护；若新增测试文件同步 `impact-map`（如目录映射已覆盖）。
  - Web 单测：审计分类/操作人参数、账号三态/更多菜单、健康结论计算、备份子视图状态、期间并排/选择、导航图标映射/滚动可发现性（按实际实现）。
  - E2E：`audit-page.spec.ts`、`audit-projections.spec.ts`、`audit-design-shell.spec.ts`；`accounts.spec.ts`、`system-p12.spec.ts`、`maintenance.spec.ts`、`maintenance-restore.spec.ts`；`sidebar-ia.spec.ts`、`shell-p12.spec.ts`、`sidebar-table-layout.spec.ts`、`app-header.spec.ts`、`app-header-account.spec.ts`、`header-control-states.spec.ts`；`stock-three-pages.spec.ts`（查询密度/首屏/首行 y/筛选不重叠）；`operator` 403 相关回归。
  - 测试改动先证明旧写法稳定失败或规格已变更；禁止删断言、加固定 sleep/retries/fixme、放宽阈值；不新增专门键盘 E2E（T7/T9 probe + 手动步骤 + 独立复验）；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER` P22 段。
- 视觉：1440×960 与 1280×800 真实构建截图（系统管理六视图关键态：审计分类/失败/详情/原始数据、账号 loading/error/empty/更多菜单/新建抽屉、健康 unsupported/error/消息失败、备份三子视图/恢复确认/报告/空错、期间选中 2026-11 阻断+余量/键盘、高级折叠/展开；导航展开/折叠/1280 滚动/滚动可发现性；库存查询 1440/1280 首屏与量测）。截图/量测/日志只落 `.local/evidence/p22-*`（不进 Git）；不写开发样本库/常驻预览库/生产。
- 独立验证/评审/设计理念审计：由非实现者执行；`principle gap` 未关闭不得进入 L3；实现者不得给自己签评审/视觉通过。
- 证据数字只落 `.local/` 与用户报告；本文件不预写通过。

---

## 8. 发布单元、L3 门禁与状态

- **三项同一发布单元**：①系统管理 B（六视图）②导航 ③库存查询内边距；不按子项各自合并 master 或各自验收。
- **子批**：契约/API、系统管理 Web 五视图、操作记录 Web、导航、库存查询、测试同步、独立验证/评审/设计审计；子批只做 L0/L1/L2。
- **组级 L3**：三项全部完成、独立验证/评审/设计审计通过后，原定在**包含 P22 三项累计代码/测试 + 全部 P22 closeout docs** 的最终候选 SHA 上执行**一次完整 L3**（完整 `npm run test` + 完整 `npm run test:e2e`；主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。**用户 2026-12-17 已确认三项一个发布单元、全部完成后一次完整 L3。用户 2026-12-17 17:35 新指示：P22 组级 L3 暂缓，与 P23「资料与配置组专项整改」一起在合并候选上执行；P22 单独 L3 未执行；合并/推送/预览/迁移另行批准**（P23 范围/口径以用户对 P23 的指示为准）。
- **失败与重跑**：失败立即冻结 trace/error-context/截图/JSON/API 日志到 `.local/evidence/p22/l3/<轮次>/` 并分类 产品/测试/环境/共享状态；缩小到单 spec→单用例→`--repeat-each=5`；`repeat5`/重试通过不覆盖首次失败；修复落新提交（新 SHA）后重做**完整** L3；同 SHA 同条件只允许一次常规 L3；默认每批最多 2 次，第 3 次须队长/用户批准并登记；禁止同 SHA 反复全量碰绿。
- **FL 例外**：既有 FL（FL-09/FL-20 等）不自动沿用；若最终候选仅剩需豁免项，须用户针对 P22 候选另行明确批准，按原始数字记录、不写全绿、FL 保持 OPEN；FL 关闭按台账五列标准。
- **候选冻结**：L3 启动后不改候选 SHA；**L3 后不追加提交（含 docs）**；如确需 docs-only 回写须用户事先明确批准并登记（不改代码/测试/迁移）。
- **三个结论分离**：L3 是否通过（SHA/命令/原始数字/主目录分别）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代。
- **另行批准**：合并、推送、重建预览、应用迁移（本批无新迁移，仍不改现有迁移状态）均需用户另行明确批准；不自动 merge/push/预览；**不启动资料与配置组**。
- **当前状态（2026-12-17 T10 收口；用户 17:35 新指示 L3 暂缓）**：用户已确认“按建议”；**实现/独立验证/评审/视觉完成**——T2 审计后端/契约/OpenAPI（140 动作→business 91/identity 15/configuration 34；列表/统计/时间线对象/导出同谓词；无新迁移、权限不变）；T3 系统管理 Web 六视图；T6R 导航 23 项图标/真实滚动容器提示、库存查询 24px+16px 补偿（净 +4px）；T8 评审 t7/t8/t9/t10/t11 pass（t11 1 medium F-01 经 t12 修复 t13 复评 pass；F-02/F-03 low 已补、F-04 留用户）、t18/t19/t22 pass；T7 t14 L2 首轮未通过（F-PROD-01/02、F-TEST-01/02）→ `78922e50` 修复 → T7 t20 定向重验 134/134、22 spec、`retries=0`/`workers=1`/exit 0；T7 t23 G-1 定向重验 20/20、preflight/build exit 0（dist 163/8,156,391/聚合 `88be19be…`）；T9 t15 审计 principle gap=1（G-1）+7 acceptable deviations+残余，T9 t24 **G-1 closed、principle gap=0、审计门禁通过**。**P22 组级 L3 暂缓：按用户 2026-12-17 17:35 新指示，与 P23「资料与配置组专项整改」一起在合并候选上执行；P22 单独 L3 未执行；用户验收未做、未合并/未推送/未预览/未应用迁移；合并/推送/预览/迁移另行批准**；T10 只改 docs 与 `.local`，未改产品/测试/迁移/契约、未跑测试/构建/L3、未 commit/push；L3 安排与证据边界见 §8/§10；偏差/残余见 `P22_ACCEPTANCE` §11 与 `DECISION_LOG` P22-20。

---

## 9. 待实现与待确认项（交实现/评审消费）

1. **审计契约**：`category` 枚举与 `actor` 参数名/上限（`actor` 上限 200）已与 T2 对齐；映射按 §3.1.2（含 `master.owners`、`stock.rough_location.update`、`stock.bucket_switch.*` → configuration；`handoff` → business；`account` → identity；business 用排除法保证未注册动作不丢）；OpenAPI 生成物由实现阶段更新。
2. **T6R 图标最终映射**：§4.1 为 T1 规范表；T6R 报告若采用不同图标（如盘点差异用 `AuditOutlined`），T1/收口人按报告同步本表、P22_ACCEPTANCE 与 DECISION_LOG（后续 append-only 回写）。
3. **账号“更多”菜单**：保留「调整角色」直达 + 「更多」含重置密码/停用或启用/解绑微信；不新增账号搜索（参考稿示意，不在范围）。
4. **备份子视图**：立即备份/刷新作为页级动作保留在子视图上方（参考稿位置差异记 acceptable deviation）；不加 URL 参数/深链；子视图切换不写库、不丢恢复报告/确认状态。
5. **健康结论**：运行可用性三态（正常/检查中/存在故障）与监控信息完整度五态（完整/不完整/检查中/需要关注/存在异常）按 §3.3；`unsupported`/`pending` 不单独抬高运行可用性；`error`/消息失败/中断语义保持；不新增备份阈值；如实现想调整文案须保持语义并记录。
6. **高级文案**：以 §3.6 为准；库存切换组件与门禁零改动；不新增实时检查。
7. **库存查询量测**：T7 需给出 1440/1280 可见行数、首行 y、行高与补偿项前后值；如最小补偿不达标，停下报告，不改阈值/字号。
8. **E2E 更新**：按 §4.3/§7 清单同步；不放宽断言、不新增专门键盘 E2E；`impact-map` 新增/改名时同步。
9. **未确认/后续**：任何超出 §1 范围的新功能（账号搜索、备份深链、健康新阈值、实时门禁联动、筛选拖动/宽度偏好等）须先改规格 + 决策并经用户批准；资料与配置组另行排期。

---

## 10. 修订记录

- 2026-12-17（T1，requirements，docs-only；用户 2026-12-17 确认“按建议”）：新建 P22 规格；登记系统管理 B 六视图（审计服务端分类/操作人 + 布局、账号三态/更多、健康可用性/覆盖度、备份页内子视图无 URL、期间并排、高级仅文案）、导航（23 项图标映射、分组纯文字、折叠保持、1280 滚动/底部折叠固定/可发现性、48px 顶栏保持）、库存查询（24px + 补偿保 7/5 与首行 y 门槛）；同步 DECISION_LOG P22、IMPLEMENTATION_PLAN P22、PRODUCT_MASTER、AUDIT_PAGE_SPEC §17、P12_ACCEPTANCE 处置、SYSTEM_MANAGEMENT_GROUP_REVIEW/SYSTEM_MGMT_DEV_HANDOFF 现状更正、WEB_UX_SPEC §1、WEB_SHELL_REVIEW、TEAM_TEST_GOVERNANCE §28、P19/P20/P21 密度注记。**未改产品/测试/迁移、未跑测试/构建、未 commit/push；实现/验收/L3 未开始；不启动资料与配置组。**
- 2026-12-17（T10，收口，docs-only）：按实现/验证/视觉证据更新状态（实现/独立验证/评审/视觉完成；G-1 closed、principle gap 0；L3 未执行、用户验收未做、合并待批）；§3.5 补关账/重开弹窗实现口径（920/`min(920px, calc(100vw - 32px))`、重开 520、`calc(100vh - 240px)` body 内滚、表内横滚保留、确认语义不变）；§8 当前状态更新。**未改产品/测试/迁移/契约，未跑测试/构建/L3，未 commit/push；不写 L3/验收/合并通过。**

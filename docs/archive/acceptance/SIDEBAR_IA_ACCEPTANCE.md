# 侧栏 IA 修订验收记录（2026-11-27）

> 状态：本地实现、测试与独立复验通过，**已以 `--no-ff` 合并并推送 `master`（merge `23568eb`）**。功能分支 `codex/web-sidebar-ia` 保留在本地。
>
> 规格与决策：[WEB_UX_SPEC §1–§1.4](../../WEB_UX_SPEC.md)、[DECISION_LOG「Web 侧栏信息架构（生效）」](../../DECISION_LOG.md)、[PAGE_REDESIGN_SPEC「侧栏 IA 修订」](../../PAGE_REDESIGN_SPEC.md)。
>
> **后续口径（2026-12-06，不改写本记录的历史数字）**：本文件中的「15 项 / 27 条」是 P1 当时基线；P3-0e 后当前为侧栏 **17 项**、路由 **30 条**；P5-2 起侧栏 **18 项**（报表分析组新增「货主对账单」）、路由 **32 条**、`hideInMenu` **12**；B9 起 **19 项 / 33 条**。以 `apps/web/config/routes.ts`、`apps/web/src/components/sidebar-menu/index.tsx` 与 `PAGE_INVENTORY.md` 为准；P5-2 实施批须把 `sidebar-ia.spec.ts` 的 17 项断言改为 18 并重跑 1280×800 内部滚动回归。

## 1. 范围

只改 Web 侧栏菜单渲染：把 16 项平铺菜单改为 6 组；「库存盘点」项在存在进行中盘点时显示数量角标；消息中心移出侧栏，页头铃铛成为唯一入口；移除侧栏顶部由 `menuExtraRender` 注入的「进行中盘点（N）」单项。

不做：不改路由 path/URL/权限，不改 API、契约、迁移、库存写链、页面内容，不动小程序与 PDA；不调整分组名称、组内顺序或菜单项数量（固定 15 项）。

## 2. 最终结构（6 组、组内顺序固定）

| 顺序 | 组名 | 组内项（自上而下） | 侧栏路径 |
|---:|---|---|---|
| 1 | 总览 | 工作台、数据看板 | `/`、`/dashboard` |
| 2 | 出入库作业 | 入库记录、出库列表 | `/inbound`、`/outbound` |
| 3 | 库存 | 库存概览、库存盘点 | `/stock`、`/stocktakes` |
| 4 | 报表分析 | 出入库明细、月度汇总、周转率、库存库龄 | `/reports/details`、`/reports/monthly`、`/reports/turnover`、`/reports/aging` |
| 5 | 资料与配置 | 基础资料、条码目录、单据编号配置 | `/master-data`、`/catalog`、`/system/document-numbering` |
| 6 | 系统管理 | 操作记录、系统维护 | `/audit`、`/maintenance` |

层级只到「组 → 项」；组名只用文字（12px 辅助色、无图标），点组名只展开/收起、不导航；默认全部展开，展开状态按登录身份在 localStorage 记忆。消息中心（`/messages`）与个人中心（`/me`）不在侧栏：前者只从页头铃铛进入，后者只从页头账号菜单进入。

## 3. 实现要点

| 点 | 实现 |
|---|---|
| 分组 | `apps/web/src/components/sidebar-menu/index.tsx` 的 `SIDEBAR_GROUPS` + `menuDataRender` 把路由菜单聚成固定 6 组；`config/routes.ts` 的 path/component 不变，仅 `/messages` 增加 `hideInMenu: true`。 |
| 菜单宿主 | `SidebarMenuHost` 经 `menuContentRender` 克隆 ProLayout 的 BaseMenu：注入 `menuProps.defaultOpenKeys` 与 `onOpenChange`，菜单保持非受控（受控 `openKeys` 会破坏 rc-menu inline 子菜单点击）。 |
| 折叠记忆 | 展开状态按登录身份写入 `web-sidebar-open-groups:<identity>:v1`；64px 折叠态 rc-menu 会报空 openKeys，故只在 `!collapsed` 时持久化，避免覆盖记忆。 |
| 64px 折叠态 | 同一份菜单数据切换为 group 模式扁平为 15 个图标；组名与层级隐藏，折叠态「库存盘点」角标放开 `overflow` 完整可读。 |
| 库存盘点角标 | `features/stocktake/menu-badge.tsx` 复用工作台待办聚合（`pending.data.stocktake.count.value`），不新增接口；>0 显示纯数字（超过 99 显示 `99+`），0、加载中、读取失败均隐藏。 |
| 消息入口 | 侧栏不再出现消息中心，侧栏 `message-unread-badge` 与 `MessageMenuLabel` 的侧栏分支移除；页头铃铛及其 `header-unread-badge` 为唯一未读入口，`/messages` 页面、筛选、分页、轮询与面包屑「工作台 › 消息中心」不变。 |
| 密度 | 组标题 22px、菜单项 32px、组间 8px、组名到首项 4px；1280×800 下 6 组 15 项一屏可见（末项底 760.4 < 页脚 764.9），无侧栏内部滚动。 |

## 4. 路由与 URL 不变证据

- `git diff master -- apps/web/config/routes.ts` 仅一行：`/messages` 增加 `hideInMenu: true`。
- 提取 `path` 字段：master 27 条、分支 27 条，无差异；`path ⇒ component` 映射亦无差异（t4 评审复核）。
- `/messages`、`/me` 仍注册且可直达；服务端接口、契约、迁移与 PDA/小程序无改动（本批代码 diff 仅 `apps/web` 与 `tests/e2e`，另有 `docs`、`.dsh` 文档改动）。

## 5. 验证记录

| 项 | 结果 | 证据 |
|---|---|---|
| 受影响 E2E（t2 首轮，6 文件） | 21 / 21 passed | `.local/sidebar-ia-e2e-3.log` |
| 独立复验（t7，仓库启动器独立临时库，9 文件） | 30 / 30 passed | `.local/evidence/sidebar-ia/reviewer2-verdict.md` |
| 修复后 sidebar-ia + app-header 专项 | 12 / 12 passed | `.local/sidebar-ia-repair-e2e-2.log` |
| `npm run test` | 706 / 706，exit 0 | `.local/sidebar-ia-repair-test.log`（t2 首轮亦 706/706） |
| `npm run build` | exit 0 | `.local/sidebar-ia-repair-build.log` |
| 代码评审（t4） | verdict=pass，无阻塞 findings | `.local/evidence/sidebar-ia/reviewer2-verdict.md` |

复验轮修复的三项（提交 `c0d2c22`）：

1. 64px 折叠→展开→刷新记忆丢失：仅展开态写入记忆；新增「折叠→展开→刷新仍全展开 15 项」与「收起一组→折叠→展开→刷新该组仍收起（5 展开 / 11 可见）」两条回归。
2. 64px 角标被 `overflow` 裁切：折叠态 `overflow: visible`、角标偏移收进 64px；量测角标完整落在侧栏内并有 64px 截图。
3. 组间距与规格不一致：补 4px 组间上间距，实测组间 8px、组名→首项 4px，1280×800 仍一屏容纳 15 项。

## 6. 截图与量测索引

截图只存 `.local/evidence/`，不进 Git。以下相对仓库根目录：

| 文件 | 内容 |
|---|---|
| `.local/evidence/sidebar-ia/sidebar-ia-1440.png` | 1440×960 六组全展开 |
| `.local/evidence/sidebar-ia/sidebar-ia-1280.png` | 1280×800 六组全展开、15 项一屏 |
| `.local/evidence/sidebar-ia/sidebar-ia-collapsed-badge-1440.png` | 64px 折叠态「库存盘点」角标完整显示 |
| `.local/evidence/sidebar-ia/reviewer2-sidebar-1440-expanded.png`、`reviewer2-sidebar-1280-expanded.png` | 独立复验双宽展开截图 |
| `.local/evidence/sidebar-ia/reviewer2-badge-collapsed-clip.png` | 复验的 64px 角标截图 |
| `.local/evidence/sidebar-ia/reviewer2-after-sider-cycle-reload.png` | 折叠 64px 循环再刷新后的展开态 |
| `.local/evidence/sidebar-ia/reviewer2-measurements.json` | 复验量测（组顺序、间距、overflow、角标几何） |
| `.local/evidence/sidebar-ia/reviewer2-verdict.md` | 独立复验结论（pass） |

## 7. 未做项与边界

- 未重跑全量主套件与目录套件：本批用受影响 9 文件 30 项 + 修复后双文件 12 项覆盖，全量留给推送前。
- 未做实体设备、微信真机或生产验收；本记录不代表生产可用。
- 未改 `menu-badge.tsx` 的 `overflowCount={99}` 与 `MESSAGES.badgeMax` 的重复（非阻塞观察，规格 §1.2 明确 99+，后续清理批处理）。
- 1280×800 下末项与页脚余量约 4.5px，后续增加菜单项或调整行高需重新测量一屏容纳。

## 8. 合并状态

**已合并推送**：`codex/web-sidebar-ia` 已以 `--no-ff` 合入 `master`（merge `23568eb`）并推送 `origin/master`；本记录与批次表的合并后收尾经第二个 `--no-ff` 文档提交合入。功能分支提交：

| 提交 | 内容 |
|---|---|
| `e5bae77` | 规格与决策（WEB_UX_SPEC §1–1.4、PAGE_REDESIGN_SPEC、DECISION_LOG） |
| `982f63f` | 实现（六组、角标、消息入口、侧栏样式，含 STOCKTAKE_SPEC §2 同步） |
| `74817e9` | E2E 适配与新增 sidebar-ia 用例 |
| `c0d2c22` | 复验修复（折叠记忆、64px 角标、组间距） |

已 push、已 merge；合并前 master 为 `5ecdb3d`，合并后见 `docs/IMPLEMENTATION_PLAN.md` 本批行。

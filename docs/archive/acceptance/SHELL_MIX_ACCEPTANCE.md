# Web 壳 ProLayout 官方 mix header 验收记录（2026-11-27）

> 状态：实现、测试、独立复验与完整 E2E 已通过；**未合并、未推送，等待用户确认**。功能分支 `codex/web-shell-mix`（起点 `master@2bcc60c`）保留在本地。
>
> 规格与决策：[VISUAL_SPEC「内容区顶栏」](../../VISUAL_SPEC.md)、[DECISION_LOG「Web 壳改用 ProLayout 官方 mix header（生效）」](../../DECISION_LOG.md)、[PAGE_REDESIGN_SPEC「Web 壳改用 ProLayout 官方 mix header」](../../PAGE_REDESIGN_SPEC.md)。

## 1. 范围

只改 Web 壳：ProLayout 官方 mix header（Logo 进顶栏、侧栏从顶栏下方开始、`splitMenus` 关闭并保留六组）；面包屑、铃铛、账号进入官方 header 槽位；删除自定义 `ContentLayout` 顶栏；吸顶与 48px 高度对齐由官方 header 承担。组件规则同步为「官方 antd/ProComponents → 成熟 UI 库/无样式库（经批准）→ 最后自定义」。

不做：不改路由 path/URL/权限与 27 条 path，不改 API、契约、迁移、库存写链、页面内容，不动小程序与 PDA；不合并、不推送。

## 2. 最终结构（官方 header 槽位）

| 能力 | 实现 |
|---|---|
| 布局 | `apps/web/src/app.tsx`：`layout: 'mix'`、`splitMenus: false`、`fixSiderbar: true`、`fixedHeader: true`、`siderWidth: 208`、`contentStyle: { padding: 0 }`；`config.ts` 只保留 antd/layout 基础配置。 |
| 顶栏高度/底色/分隔线/内距 | 官方 header token `heightLayoutHeader: 48`、`colorBgHeader`/`colorBgScrollHeader` 为不透明容器底色；`components/app-header/style.css` 将分隔线固定为 1px `--wms-color-border-secondary`、关闭半透明/毛玻璃、左右内距 24px、账号槽位右缘贴齐 24px。 |
| Logo | 官方 `headerTitleRender`：品牌标记（M）+ 名称 + 英文；品牌标记 30×30 垂直居中 48px 顶栏。`menuHeaderRender: false` 从源头关闭侧栏品牌，不再产生隐藏品牌 DOM。 |
| 面包屑 | 官方 `headerContentRender`（`components/app-header/breadcrumbs.tsx`），保留路由来源、`aria-current`、可键盘聚焦与来源 URL 行为。 |
| 铃铛 | 官方 `actionsRender`（`components/app-header/index.tsx` 的 `HeaderMessageLink`），`header-unread-badge` 为唯一未读入口。 |
| 账号 | 官方 `avatarProps`（`features/identity/account-menu.tsx` 的 `AccountMenu`），按钮 ≤160px；Escape 关闭后回焦触发器。 |
| 内容区 | `childrenRender` 去掉自定义顶栏，只保留 `AppContent`：`.content-page` 24px 内距、标题前缀、返回箭头规则与 `:root` 设计变量；`.content-layout` 只提供 `--wms-page-gutter` 变量（`components/app-shell/`）。 |
| 侧栏 | `components/sidebar-menu/` 未改：六组、15 项、折叠记忆、库存盘点角标、64px 折叠图标与组标题行为保持 master 状态。 |

## 3. 六组、路由与边界不变

- 六组顺序与 15 项 path 与 master 全等；侧栏展开 208px、折叠 64px，均从顶栏下方 y=48 开始。
- `config/routes.ts` 27 条 path 与 master 全等同序，`git diff master --stat -- apps/web/config/routes.ts` 为空。
- `git diff --name-status master...HEAD -- apps/api packages/contracts apps/miniapp apps/pda docs/api` 为空：无 API、契约、迁移、小程序、PDA 改动。
- 本批代码与测试 diff 只在 `apps/web/src` 与 `tests/e2e`；另有 `docs`、`.dsh`、`AGENTS.md` 文档收口。

## 4. 吸顶与双宽验证

- 1440×960 与 1280×800：官方 header 位于 `(0,0)`、`viewport×48`、`position: fixed`；`.ant-pro-layout-header` 仅 1 条、`.content-header*` 为 0（无自定义/重复顶栏）。
- 侧栏 y=48（208/64），内容区 x=侧栏宽、y=48；header 内品牌标记 30×30 @x=24、中心 y=24；折叠/展开品牌 bbox 完全相等（不跳）。
- 滚动后（1440 scrollY=85、1280 scrollY=285）header y=0 且 computed position=fixed，侧栏 y=48；两档页面均无横向溢出。
- 表头以 48px 视口偏移吸顶**本批不生效**：该实现位于未合并的 `codex/web-header-sticky`（`5dc466f` 规格/决策、`f02abe2` 样式），当前表格只使用 antd 表格自身滚动吸顶；`codex/web-header-sticky` 未合并，由本批取代，表头视口偏移留后续批，见 VISUAL_SPEC 与 DECISION_LOG。

## 5. 验证记录

| 项 | 结果 | 证据 |
|---|---|---|
| 受影响 9 个 spec（t6 修复后） | 31 / 31 passed（3.6m） | `.local/t6-e2e-affected-2.log` |
| 账号菜单重复执行 | 20 / 20 passed（`--repeat-each=20`，参数要求 10） | `.local/t6-e2e-repeat20.log` |
| `npm run test` | 706 / 706，exit 0 | `.local/t6-test.log` |
| `npm run build` | exit 0 | `.local/t6-build.log` |
| 收口前完整 E2E（仓库启动器，独立临时库，不复用预览） | 主套件 361 / 361 passed（37.4m）；目录套件 20 / 20 passed（4.3m）；整体 exit 0 | `.local/t5-full-e2e.log` |
| 独立复验（t7） | pass；双宽量测与 14 张截图 | `.local/evidence/shell-mix/round2/measurements.json` 等 |
| 代码评审（t4） | verdict=pass，无阻断 findings | 团队评审记录 |

如实说明（不写成一次全绿）：

- t2 阶段的完整主套件为 **360 / 361**，唯一失败 `tests/e2e/list-ux-a-resize.spec.ts` 的单次长任务 53ms > 50ms，属负载敏感的性能抖动；该文件单独重跑 **4 / 4** 通过，当时未声称全量一次全绿。
- 本次收口前重新用仓库启动器跑完整 `npm run test:e2e`：主套件 361 / 361、目录套件 20 / 20，整体 exit 0（`.local/t5-full-e2e.log`），本次未出现该性能抖动；这不代表性能用例永久稳定。

## 6. 截图索引

截图只存 `.local/evidence/`，不进 Git。

| 文件 | 内容 |
|---|---|
| `.local/evidence/web-shell-mix/shell-{workbench,inbound,outbound,messages}-{1440,1280}.png` | 1440×960 / 1280×800 四页展开态：官方 header、侧栏、面包屑/铃铛/账号 |
| `.local/evidence/web-shell-mix/app-header/{工作台,入库记录,入库详情,出库列表,出库详情}-{1440,1280}.png` | 五页 × 双宽（E2E 种子数据） |
| `.local/evidence/web-shell-mix/app-header/collapsed-{1440,1280}.png` | 64px 折叠态，logo 不跳、侧栏图标保留 |
| `.local/evidence/shell-mix/round2/inbound-{expanded,collapsed,scrolled,detail}-{1440,1280}.png` | 独立复验：展开/折叠/滚动/详情 |
| `.local/evidence/shell-mix/round2/{workbench,outbound,messages}-{1440,1280}.png` | 独立复验：工作台、出库、消息 |
| `.local/evidence/shell-mix/round2/measurements.json` | 独立复验双宽几何量测 |

## 7. 未做项与后续清理

- 表头 48px 视口偏移吸顶：后续批（未合并分支 `codex/web-header-sticky`），本批不生效；本批不合并该分支。
- 账号菜单回焦改为关闭回调后 250ms `setTimeout`（t4 F2 low finding）：Escape 后 250ms 内点选其它控件可能被拉回触发器，组件卸载时也未清理定时器；当前用例不覆盖该边界，可在后续批次改为可取消的延迟聚焦。
- 原 F4（sider 留一份 CSS 隐藏的 `.pro-brand`）已在修复轮 t6 用官方开关解决（`menuHeaderRender: false` + 删除 CSS 兜底）；探针 `allBrands=1`、`aside .pro-brand=0`，无残留，不再列为后续清理项。
- 组图标、折叠 hover 弹层：留到下一批侧栏视觉收口，本批不改菜单图标。
- 未做实体设备、微信真机或生产验收；本记录不代表生产可用。

## 8. 合并状态

未合并、未推送，等待用户确认。合并前须按 `AGENTS.md` 重新跑完整测试并以 `--no-ff` 合并；本记录不声称已合并。

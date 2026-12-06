# Web 缺陷清理批 F06/F07/F13/F15 验收记录

本批起点 `master@4e18340`（`origin/master` 同 SHA），分支 `codex/fix-web-audit-ux`（实现 `1f4eb1c`、测试 `d167c04`），以 `--no-ff` 合入并推送 `master`。只处理和复验 F06、F07、F13、F15，不包含 F08/F09/F10–F12/F14/F16/F17、打印（B9）与切换（B10）。无新迁移（最高仍 `031_inbound_line_evidence`），不改接口契约、服务端鉴权语义、库存事务与写链。所有浏览器证据来自本机 Playwright 隔离服务与一次性测试库，不是实体设备或生产验收；截图与日志留在 `.local/evidence/web-audit-ux/`，不进 Git。

## F06 盘点列表返回上下文（实现提交见分支）

**修前复现：** 新增 `tests/e2e/stocktake-context.spec.ts` 后先跑原代码。工作台「进行中盘点」→ 筛选列表 → 详情 →「返回盘点列表」后 URL 为裸 `/stocktakes`；列表翻到第 2 页后 URL 仍是 `/stocktakes?keyword=…`；在筛选表单提交后 URL 也不变。首轮 5 项为 4 失败 / 1 通过（当时第 3 条仅直接打开构造 URL，不能证明筛选被写入）。随后把第 3 条改为：UI 输入盘点单号 → 查询 → 翻到第 2 页 → 复制当前 URL → 新标签打开；原代码在提交后 URL 仍为 `/stocktakes`，单独复跑 1 失败。日志：`prefix-main.log`、`prefix-f06-copy.log`。

**修后验证：** 列表筛选、页码写入 URL；提交、重置、翻页都走 `useSearchParams`；单号与「查看」进入详情携带 `listReturn`，详情「返回盘点列表」恢复原筛选与页码；工作台盘点待办与侧栏「盘点进行中」直达详情时以 `/stocktakes?status=counting` 为来源。三条路径分别通过：页面返回恢复 `status=counting` 且筛选控件显示该状态；浏览器返回恢复 `page=2&pageSize=20&keyword=…`、页码 2 与关键词输入；复制 URL 新标签恢复同一筛选与第 2 页并显示该页记录。`stocktake-context` 3/3。既有 `stocktake.spec.ts` 3/3 回归通过。

## F07 条码目录统一登录门禁

**修前复现：** 新增两条用例后先跑原代码：匿名直开 `/catalog` 停留在目录错误态，地址不是 `/user/login?redirect=%2Fcatalog`；已登录后清 Cookie 再点「刷新状态」，401 只显示自定义重试，不回登录页。两条均失败。日志：`prefix-f07.log`。

**修后验证：** `pages/catalog/index.tsx` 套统一 `AuthGate`；目录页 401 不再用自定义重试覆盖通用登录动作；共享 `RequestError` 的 401 兜底改为带当前页目的地址跳转。匿名深链 → 登录 → 回 `/catalog`；会话过期 → 重新登录 → 回 `/catalog`，两条均通过且未出现「重试目录状态」。`catalog-ui-states` 5/5（含原 3 条），完整目录套件 20/20。服务端 `requireAuth` 与 Web 渠道校验未改。

## F13 404 应用内出口

**修前复现：** 新增 `tests/e2e/not-found.spec.ts` 后先跑原代码：新地址只有「页面不存在」，没有返回工作台或登录入口，2 项均失败。日志：`prefix-main.log`。

**修后验证：** 保持通配路由 `layout:false`（PAGE_REDESIGN_SPEC 的独立结果态约定，不套管理侧栏），`Result` 增加「返回工作台」与「登录」。已登录 404 → 返回工作台进入工作台；匿名 404 → 登录页可用；页面无面包屑。`not-found` 2/2。

## F15 入库详情标题图标（复核，无代码改动）

**修前核对：** 审计基线 `048edfb` 的 `apps/web/src/features/inbound/detail.tsx` 页题只有 `h1`，F15 当时成立。此后对象页改版 `5dea4cc` 与标题对齐 `ae52323` 已加入 `ImportOutlined`；当前 `.object-heading > .anticon` 取 `--wms-font-size-card-title`（16px），无底色、未放大。因此本批不改代码，只补断言与截图。

**修后验证：** `inbound-object-page.spec.ts` 新增断言：标题左侧 `ImportOutlined` 可见、含 `svg`、计算字号 `16px`、背景透明、`background-image: none`、图标横坐标在 `h1` 之前。`inbound-object-page` 3/3。1440×960 截图：[inbound-detail-title-1440.png](../../../.local/evidence/f15/inbound-detail-title-1440.png)（`.local/evidence/`，不进 Git）。

## 完整回归（本机实测）

| 验证 | 结果 | 日志 |
| --- | --- | --- |
| `npm run test` | 688/688 通过，失败/跳过/取消均 0，退出码 0 | `unit.log` |
| `npm run build` | 严格类型检查与 Web 生产构建通过，退出码 0 | `build.log` |
| 本批新增 F06/F13 | 5/5 | `fix-main.log` |
| 相关主套件回归（`stocktake`、`workbench`、`workbench-routing`、`web-ux-b-errors`、`identity`） | 16/16 | `fix-main-regression.log` |
| 目录套件完整 | 20/20（含新增 F07 2 条） | `fix-catalog-full.log` |
| `inbound-object-page`（含 F15） | 3/3 | `fix-f15.log` |
| `npm run check:design-tokens` | 现有 10、新增 0、待清理 0 | 控制台输出 |

## 未覆盖环境与边界

- 未重跑约 47 分钟的全量主套件；只跑与本批改动面相关的套件。已知负载敏感项（`app-header.spec.ts` 1280、`b6i4-resize-performance` 入/出库）本批未触发、未改其断言或阈值。
- 未做实体 PDA、微信真机、浏览器多设备矩阵或生产环境验收；未启动常驻预览，截图来自 Playwright 隔离服务。
- 本批未连接或写入开发样本库；E2E 使用一次性测试库，F06 页码夹具只在测试内直插并在 `finally` 删除。
- 本地 3307 实例按既有 `my.ini` 启动；`scripts/mysql/start.ps1` 未改。

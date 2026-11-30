# Web 加载态小批验收记录（WEB_LOADING_STATE_ACCEPTANCE）

> 状态：**代码、构建、完整自动化与独立评审通过；未合并 master、未 push。** 分支 `codex/web-loading-states`（起点 `master@9ad3385`），代码 HEAD `3ec9e13`；收口提交见本记录所在 docs 提交。范围仅 Web 展示层：路由切换页面骨架（保留头部/侧栏、120ms 延迟、不白屏）、列表统一骨架、刷新保留旧数据、详情/表单骨架、图表 fallback、无障碍与慢网验收；不改接口/契约/迁移/库存/业务，不新增 UI 库。
> 口径：[VISUAL_SPEC](VISUAL_SPEC.md) §10.1、[WEB_UX_SPEC](WEB_UX_SPEC.md) §4、[DECISION_LOG](DECISION_LOG.md)「Web 加载态小批」；任务链 t1（实现）→ t2（独立验证）→ t5（F1/F2 修复 + F3 测试补强）→ t6（复核）→ t7（最终评审）→ t4（本收口）。

## 1. 本批理解

- **只做加载态**：路由切换内容区页面骨架、列表首载表内骨架、刷新/筛选保留旧数据、详情/表单分区骨架、图表懒加载 fallback、`role=status`/`aria-busy` 与「正在加载页面/正在查询列表」读屏文案。
- **必须守住**：保留 ProLayout 头部与侧栏；120ms 延迟避免快网闪烁；列表骨架与加载后列集合完全一致（含保存偏好、商品反查过滤、固定列）；刷新/排序/翻页不清表、不闪骨架；图表 fallback 保留卡片标题与容器高度；只用 antd `Skeleton`/`Spin` 与既有 token。
- **明确不做**：不改 API/契约/迁移/库存写链、不改页面业务与筛选语义、不新增 UI 库、不做实体设备/生产验收、不合并 master。

## 2. 交付清单

| # | 内容 | 主要文件 |
|---:|---|---|
| 1 | **路由切换骨架**：Umi 约定 `src/loading.tsx` 作为所有懒加载路由 Suspense fallback；按 URL 出列表/详情/表单/工作台/登录骨架，保留头部/侧栏，120ms 后出现，`role=status` + `aria-busy` + 「正在加载页面」；骨架期内容页让出内距，避免双内距与横跳 | `apps/web/src/loading.tsx`、`components/loading/{route-kind,route-skeleton,primitives,copy}.ts(x)`、`components/app-shell/style.css` |
| 2 | **列表首载骨架**：`ListTable` 新增 `skeleton` 模式复用真实列管线（`matchedSummary` 按 `productCodes` 过滤、ProTable `columnsState` 排序/固定列、`useColumnLayout` 宽度、选择/展开列），表头 + 6 行；列偏好 `ready` 前不画骨架；骨架期不写回列偏好/宽度/排序 | `components/BusinessList/{table,results-content,table-types}.tsx`、`use-list-columns.tsx`、`features/list-preferences/use-preferences.ts` |
| 3 | **刷新/筛选保留旧数据**：`keepPreviousData` 保留旧行，工具栏小 Spin `role=status`「正在更新列表，暂显示上次结果」，shell `aria-busy=true`，不闪骨架、不清表 | `components/BusinessList/table.tsx` |
| 4 | **详情/表单骨架**：`PageDataSkeleton`（detail=摘要字段+明细表、form=字段网格、plain=原 Skeleton）均带 status 语义；覆盖入库/出库详情与编辑、盘点查询态、`AuthGate` | `components/loading/page-data-skeleton.tsx` 与各调用点 |
| 5 | **图表 fallback**：`ChartLoading` 用于看板 `AnalysisPlot`；工作台 `TrendPanel`/`TrendFallback` 保留卡片标题、280px 图表位与折叠「每日明细」占位，fallback 与加载后 section 同高 | `components/ui/chart-loading.tsx`、`features/workbench/{trend,trend-panel,page}.tsx`、`features/analysis/analysis-plot.tsx` |
| 6 | **测试**：慢网路由骨架、五菜单逐次 `page-loading`、列表 skeleton→loaded 表头逐列对比、列表首载/空态/错误/403、库存错源 | `tests/e2e/web-loading-route.spec.ts`、`web-list-states.spec.ts`、`stock-source.spec.ts` |
| 7 | **文档**：验收记录、`AUDIT_FINDINGS`、`IMPLEMENTATION_PLAN`、`DECISION_LOG`、`VISUAL_SPEC`/`WEB_UX_SPEC`、`.dsh` | 本批 docs/.dsh 提交 |

## 3. 提交与分支

- 分支 `codex/web-loading-states`，起点 `master@9ad3385`；**未合并 master、未 push**。
- `3fde3b6` `feat(web): 路由/列表/图表统一加载态`
- `cca7317` `test(web): 加载态骨架、慢网路由与刷新保留旧数据验收`
- `bf847e0` `fix(web): 列表骨架列集合同步 + 工作台趋势 fallback 保留标题`（F1/F2）
- `3ec9e13` `test(web): 加载态 E2E 逐次骨架断言与 skeleton→loaded 表头对比`（F3）
- 本记录所在 docs 提交为收口第 5 笔（仅 docs/.dsh）。
- **2026-11-30 rebase**：原 `codex/web-loading-states`（HEAD `84b6cb8`）已 rebase 到 `master@62faf3a`（E2E P0 收尾），工作分支 `codex/loading-rebase-w1`；原分支保留为备份 `codex/web-loading-states-pre-p0`。冲突只在 docs/.dsh（`DECISION_LOG`/`AUDIT_FINDINGS`/`.dsh/architecture.md` 与 P0 同区段，按「两边都保留、新段在前」合并），产品代码与 `tests/e2e` 的加载态改动零冲突、零语义变化。rebase 后提交号：`3fde3b6→cfbec18`、`cca7317→6a57524`、`bf847e0→c4af21b`、`3ec9e13→608df24`、`fb61214→e45e8d2`、docs 收口 `17cab82→543dcbc`、结果回填 `013d5cd→e44dc29`、`84b6cb8→5c6fff4`。上列验证证据是 rebase 前在旧基线上跑的；rebased 分支的完整主套件 + 目录套件验证见 W1 轮记录（另回填）。

## 4. 验证证据

| 项目 | 命令 | 结果 |
|---|---|---|
| 构建 | `npm run build` | **exit 0**（严格 typecheck + Web 构建；HEAD `3ec9e13`） |
| 完整 API/小程序/脚本测试 | `npm run test` | **731/731 pass，fail 0、cancelled 0、skipped 0、todo 0，exit 0**，duration 1,506,913ms（约 25m07s；日志 `.local/t4-full-test.log`，不进 Git） |
| 完整 E2E（主 + 目录） | `npm run test:e2e` | 主套件 **377 passed / 1 failed**（40.4m）、目录套件 **20 passed**（4.4m），整体 exit 1；唯一失败 `outbound-editor-consistency` 仅在本批完整套件顺序下复现，隔离复跑 1/1、master 相关 spec 前置复跑 33/33 通过，属布局测量抖动（见 §6）；日志 `.local/t4-full-e2e-2.log`、`.local/t4-catalog-e2e.log`，不进 Git |
| 定向加载态 E2E | `npx playwright test tests/e2e/web-loading-route.spec.ts tests/e2e/web-list-states.spec.ts tests/e2e/stock-source.spec.ts` | **9 passed**（慢网路由骨架、五菜单逐次 `page-loading`、四类列表首载骨架→加载后表头逐列相等、库存错源） |
| 修复回归 E2E（t5） | 列表查询/排序/偏好/固定列/拖拽/工作台 10 spec | **39 passed**（含 `b6b-preferences` 3/3，确认骨架不写回列偏好） |
| 无障碍/文案检查 | `npm run check:hover-tooltip` | exit 0：TSX 301，裸 DOM `title` 0 |
| 设计 token 检查 | `npm run check:design-tokens` | exit 1：8 条「新增违规」全部在**本批未改动**的 `app-header/style.css`、`sidebar-menu/style.css`（相对 master 无 diff，基线遗留）；本批新增/修改文件 0 违规 |
| 双宽与骨架截图 | Playwright 预览 5174 生产构建 | 1440/1280 路由骨架、列表骨架、刷新保留旧行、详情路由/数据骨架、工作台 trend fallback/loaded；0 console/page error、0 页面横向溢出；文件在 `.local/evidence/web-loading-*.png`（不进 Git） |

### 4.1 独立验证与评审链

| 阶段 | 结论 | 关键证据 |
|---|---|---|
| t2 独立验证（只读） | **pass**，提 F1（medium）/F2（low） | 慢网五菜单无白屏、header/sider 全程不变、120ms 后骨架；列表首载 6 行/刷新保留 50 行；图表 fallback 有 Spin+文案；发现列表骨架列集合 15→22→21 与工作台 Trend fallback 标题缺失/下移 86px |
| t5 修复 + F3 补测 | 完成 | F1：骨架复用真实列管线 + 偏好 ready 门 + 骨架不写偏好；1440 入库 21 列/2708、1280 出库 16/2189、stock 12/1826、`productCodes` 22/3008 与加载后逐项相等；F2：fallback 标题保留、section 366px、位移 0；F3：五菜单逐次 `page-loading`、列表骨架→加载后表头 keys/宽度 `toEqual` |
| t6 复核（只读） | **pass** | 同字节 `3ec9e13` 复测 30/30 checks、9 定向 + 25 回归 E2E；偏好未就绪不出骨架、无偏好写请求；骨架 pointer-events none/6 行/role=status；1440/1280 无横向溢出 |
| t7 最终评审（只读） | **pass** | F1/F2/F3 全部关闭；diff 仅 `apps/web/src` + `tests/e2e`，无 api/迁移/库存/小程序/PDA，无新依赖；build exit 0；可进入收口 |

## 5. 验收结论

- 路由切换：保留 ProLayout 头部/侧栏，内容区 120ms 后出页面骨架；冷启动全页骨架不白屏；`role=status`/`aria-busy`/「正在加载页面」齐全。
- 列表：首载统一表内骨架（6 行，表头/列顺序/列宽/固定列与加载后逐项相等），列偏好就绪后才绘制且不写回；空态等数据回来再显示；刷新/筛选保留旧数据、工具栏更新指示、不闪骨架。
- 详情/表单/图表：分区骨架与原 Skeleton 保留；图表 fallback 不留白、保留卡片标题与高度（工作台 section 366px，前后位移 0）。
- 自动化：完整 test **731/731**、完整 E2E 主套件 **377 passed / 1 failed** + 目录套件 **20 passed**（见 §6 抖动说明）、定向加载态 **9 passed**、修复回归 **39 passed**；test/定向/回归 exit 0，完整 E2E 因已知抖动 exit 1，未写成一次全绿。
- 边界：仅 Chromium + 本地合成库 + 独立临时库；未写 `maozhi_dev_sample`，未做实体设备或生产验收，**未合并 master**。

## 6. 已知非阻塞项

| 项 | 说明 |
|---|---|
| 列偏好未就绪的短窗口 | 结果区只渲染 `role=status` 占位（无表壳），是「先稳定列再画骨架」的取舍；常规网络毫秒级不可见，慢网下也无白屏/横向溢出（t6/t7 观察） |
| `check:design-tokens` 退出 1 | 8 条新增违规均在未改动的 `app-header/style.css`、`sidebar-menu/style.css`，相对 master 无 diff，属基线遗留；本批文件 0 违规 |
| 浏览器覆盖 | 仅 Chromium；Firefox/WebKit 未覆盖，不代表其他浏览器或生产验收 |
| 完整 E2E 已知抖动 1 项 | `outbound-editor-consistency.spec.ts:58` 在完整套件顺序下报 `document.scrollWidth - innerWidth = 95`（发生在「客户」下拉打开时测量，属弹出层宽度测量）；隔离复跑 **1/1 passed**，全部 `master-*` 前置后 **33/33 passed**，两次单跑均不复现；未改产品代码。合并前若再跑完整套件，以当次结果为准（参考 `AF-P1-2-7` 同类抖动处理） |
| 编号页加载态断言适配 | 首轮完整 E2E 的 `numbering.spec` 因路由骨架的 `.ant-skeleton-element` 命中多个元素而失败；已 test-only 修复为匹配页面自身 plain `.ant-skeleton`（`fb61214`），复跑 4/4 通过 |

## 7. 复现命令

```text
npm run build
npm run test
npm run test:e2e
npx playwright test tests/e2e/web-loading-route.spec.ts tests/e2e/web-list-states.spec.ts tests/e2e/stock-source.spec.ts
npm run check:hover-tooltip
npm run check:design-tokens
```

预览（收口时）：Web `http://127.0.0.1:5174`、API `http://127.0.0.1:4311`，库 `maozhi_preview_ee33f6c8441a55c0`，分支 `codex/web-loading-states`、HEAD `3ec9e13`、`dirty=false`，账号 `owner`（克隆演示账号，密码不记录）。预览启动时复制 `apps/web/dist`，收口 docs 提交不改变构建产物。

## 8. 修订记录

- 2026-11-29：t4 收口创建；记录 F1/F2/F3 关闭、完整 test/E2E 与双宽/慢网证据、未合并状态。

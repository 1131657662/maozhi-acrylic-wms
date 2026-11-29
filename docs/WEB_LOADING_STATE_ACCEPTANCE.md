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

## 4. 验证证据

| 项目 | 命令 | 结果 |
|---|---|---|
| 构建 | `npm run build` | **exit 0**（严格 typecheck + Web 构建；HEAD `3ec9e13`） |
| 完整 API/小程序/脚本测试 | `npm run test` | **731/731 pass，fail 0、cancelled 0、skipped 0、todo 0，exit 0**，duration 1,506,913ms（约 25m07s；日志 `.local/t4-full-test.log`，不进 Git） |
| 完整 E2E（主 + 目录） | `npm run test:e2e` | **主套件 374 passed + 目录套件 20 passed，exit 0**（Chromium，独立临时库；日志 `.local/t4-full-e2e.log`，不进 Git） |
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
- 自动化：完整 test **731/731**、完整 E2E **PENDING_FULL_E2E_COUNT**、定向加载态 **9 passed**、修复回归 **39 passed**，均 exit 0。
- 边界：仅 Chromium + 本地合成库 + 独立临时库；未写 `maozhi_dev_sample`，未做实体设备或生产验收，**未合并 master**。

## 6. 已知非阻塞项

| 项 | 说明 |
|---|---|
| 列偏好未就绪的短窗口 | 结果区只渲染 `role=status` 占位（无表壳），是「先稳定列再画骨架」的取舍；常规网络毫秒级不可见，慢网下也无白屏/横向溢出（t6/t7 观察） |
| `check:design-tokens` 退出 1 | 8 条新增违规均在未改动的 `app-header/style.css`、`sidebar-menu/style.css`，相对 master 无 diff，属基线遗留；本批文件 0 违规 |
| 浏览器覆盖 | 仅 Chromium；Firefox/WebKit 未覆盖，不代表其他浏览器或生产验收 |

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

# B7c-2：T1 次文字色与看板证据

对应[实施计划](IMPLEMENTATION_PLAN.md)中的“B7c-2 T1 对比度修复与验收”行、[视觉规格](VISUAL_SPEC.md)与[决策台账](DECISION_LOG.md)。修前基线为首轮 T1 `85ef7ca`，不是旧绿色主题。本批只验证颜色，不合并，不据此确认最终主题。

## 同一批次文的实测结果

按文件、视口和文本矩形一一对应原来的 151 个 DOM 样本，另核对文本（两处时钟文案自然变化）。前景使用 Chromium 计算样式；半透明色合成到对应截图的实测背景后计算 sRGB 相对亮度比。修前 131 项未达 4.5:1，修后 0 项未达。没有通过降低字号或字重来换取对比度。

| 背景 | 原样本数 | 修前最低 | 修后最低 |
|---|---:|---:|---:|
| 白底 | 82 | 3.35:1 | 6.38:1 |
| 浅底 | 69 | 3.31:1 | 5.88:1 |

`colorTextSecondary` 与 `colorTextTertiary` 均为实色 `#52616D`。其中 `#F3F6F8` 有 47 个样本，修后 5.882:1；`#ECF2F9` 与 `#EDF4ED` 没有对应原次文样本，按配色计算为 5.665:1、5.704:1，不作实测样本。五个真实路由、两个视口的 DOM 计算文字色均未检出 `rgba(0,0,0,0.45)`。

## 截图与覆盖边界

本地证据根：`.local/evidence/theme-t1-real/`。图片、会话文件和原始运行日志不进 Git。

| 索引或文件 | 用途 |
|---|---|
| `secondary-before-after.md`、`visual-report.md` | 白底与浅底逐项 151 对前景、背景和比值；正文、状态、按钮、边界及灰度检查 |
| `after-index.md`、`compare.html` | 固定临时库、原登录态、两种视口：四页重拍 8 张、看板 2 张；四页改前改后并排 |
| `before-index.md`、`superseded-85ef7ca/` | 8 张改前图 SHA-256 全部与原索引一致；首轮 8 张 after 已被替代，另存原件 |
| `heatmap-unknown-reason-1440x960.png` | 实库全未知原因近照；不是 tooltip |
| `fixture-only-unknown-tooltip.png`、`fixture-only-tooltip.json` | 离线夹具真实悬停，附来源和 SHA-256；不能顶替实库 tooltip |

证据清单 SHA-256（仅提交摘要，不提交截图或凭据）：

| 文件 | SHA-256 |
|---|---|
| `before-index.md` | `88094c64cfc26486b36aa4ea9b6a2d23d96e9ee13d5275ddce00df1ee905e2cb` |
| `after-index.md` | `3817226a242efa62d327dfa7540a25f4b985da76acb6077a18dd1df4df7a2e4d` |
| `secondary-before-after.md` | `749922f3e9b2c476e9feda170b1c4408a54e64a41efe849a77dbaa61c10de7f8` |

固定看板为入账视图，筛选 2026-04-01 至 2026-04-06；热力窗口为 2025-10-06 至 2026-04-06。183/183 日均为未知，页面显示“存在无法判定库存资格的流水，收发数量无法完整核验”。按规格此态不绘制日历或图例，没有可悬停的单元格。实库完成 10 张页面图；所要求的第 11 张实库 tooltip 未取得。没有为取证改数据。混合、负值、分位与日级 tooltip 仍仅有夹具证据，热力图为**实现完成、页面验收未完成**。

## 回归结果

| 命令 | 结果 | 说明 |
|---|---|---|
| `npm run test` | exit 0；673 通过，0 失败 | 完整 API、小程序及 Token 单测 |
| `npm run build` | exit 0 | 包含 typecheck；另行 `npm run typecheck` 亦 exit 0 |
| `npm run test:design-tokens` | exit 0；71/71 通过 | 精确 Token 规则专项 |
| `npm run check:design-tokens` | exit 0 | 439 个 Web 文件；现有违规 10、新增违规 0 |
| 首轮并行 `npm run test:e2e` | exit 1；主套件 220 通过、6 失败 | 与单测并行运行；4 项拖拽长任务和 2 项恢复报告等待超时 |
| 串行重跑 `npm run test:e2e` | exit 1；主套件 225 通过、1 失败 | 首轮 6 项均通过；B6b 服务端列偏好恢复后重量列顺序与预期不同 |
| `npx playwright test -c playwright.catalog.config.ts` | exit 0；18/18 通过 | 因主套件失败，两次 `npm run test:e2e` 中的 `&&` 均短路目录套件；故单独执行原目录配置 |

新增 T1 E2E 在两轮均通过：工作台与看板存在次级文字、computed color 为 `rgb(82, 97, 109)`，全 DOM 未发现 `rgba(0,0,0,0.45)`。串行重跑时首轮 6 个拖拽与恢复超时均通过；B6b 偏好失败是独立既有顺序断言，不能据此宣称全站回归通过。完整原始日志只保存在 `.local/evidence/theme-t1-real/`。

## 隔离库清理

从测试开始记录的本地 MySQL binlog 起点至全量回归结束共观察到 562 个本轮随机库名（547 个 `maozhi_test_*`、15 个 `maozhi_restore_*`）。测试自动删除其余库；首轮后残留 13 个、串行重跑后新增残留 4 个，均按本轮 binlog 中明确的 CREATE 名称逐一核验后删除。清理后 562 个名称均不存在。完整名称、CREATE/DROP 事件与清理标记记录于忽略文件 `.local/evidence/theme-t1-real/b7c2-database-inventory.json`。对源码测试库和主题临时库的只读复核均为 58 张基表；源码测试库全部基表行数与基线相同，主题库只有已授权认证尝试、审计与会话差异（分别 +10、+3、+3），其他业务基表行数不变。`scan_catalog` 为既有兼容视图，不计入 58 张基表。未向 `maozhi_dev_sample`、源码测试库或主题临时库写入或清理。

**验收状态：未通过。** 次文字色修复及专项检查通过；全量 E2E 尚有 1 项既有断言失败，且缺少实库 tooltip 图，故不满足实施计划的完整完成标志。不得把夹具 tooltip 计为实库证据，也不得把 T1 宣告为最终产品主题。

灰度下可按文字识别“启用”“已超时”“待入库确认”；没有入账成功或业务错误实态，不扩大验收结论。状态标签缺独立图标留给 Layout B/C；1280 入库列表需表内横滚才能看单据类型，留给 Layout B。

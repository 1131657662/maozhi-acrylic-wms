# 悬浮提示：本地验收

基线 `master@47aed42`；工作分支 `codex/hover-tooltip`。仅改变 Web 的提示与测试，不改业务、查询、接口或列表分页。完整改前清单见 [277 项源码位置与分类](HOVER_TOOLTIP_INVENTORY.md)。规范见 [VISUAL_SPEC §6](VISUAL_SPEC.md)。

## 清单与运行时证据

| 项 | 核验 |
|---|---|
| 源码中原生提示 | 8 → 0：3 个 `span`、4 个 `Button`、1 个 `Link`。不是所有名为 title 的 prop；255 个可见标题不作误报。另将迷你趋势图的 SVG `<title>` 改为 antd 提示，保留图的无障碍名称，不计入 8 项属性。 |
| AST 检查器 | 独立命令 `npm run check:hover-tooltip`，扫描应用 TSX 的 DOM 标签，含直接展开的对象字面量；不解析组件实现、不声称可追踪任意动态 spread。唯一例外：iframe 的可访问名称。基线 254 个 TSX、3 个裸 DOM 命中；本批 256 个 TSX、0 命中。实际插入一个 `span title` 后退出 1 并给出文件及行号；撤去该临时探针后退出 0。 |
| 入库、出库、库存在 1440×960 / 1280×800 | 真页面、隔离库，测试拦截首两行的显示值以固定长短文本。每页在两个宽度都检查 `td` 及后代无 `title`。长文本实宽均为 714 px，入库和出库可见 204 px，库存可见 224 px；移入显示完整 antd 浮层，包含末尾「（全文结束）」。移到短文本，内容宽等于可见宽，浮层消失。 |
| 键盘与禁用 | 入库复制按钮 hover／Tab 均显示与 `aria-label` 一致的「复制第 1 行」。不可下钻原因、待发超过在库均检查可读内容；不启用原本禁用的按钮，不给历史商品添加链接。 |

本地截图均在 `.local/evidence/hover-tooltip-20261120/`：`index.md` 记录 7 张原图的路由、视口、UTC 时间和 SHA-256；`contact-sheet.jpg` 为缩略总览。前六张是上述三页双视口，第七张为键盘焦点。未将截图加入 Git。抽验结果不代表第三方控件（如日历、翻页器）内部所有 DOM 都没有属性。

## 断言变更

| 位置（`tests/e2e/`） | 变更及理由 |
|---|---|
| `report-interactions.spec.ts` | 从读取 `title` 子串改为 hover 与 focus 均读到「仅截止日为今天时可查看库存概览；库存概览显示当前库存」全文，保留无下钻链接断言。 |
| `stock-pending.spec.ts` | 原断言未改，两处仍精确匹配「待发超过在库」，保留负数显示及焦点覆盖。 |
| `web-ux-b-drafts.spec.ts` | 不以 `getByTitle` 证明草稿回填；在供应商字段中同时验证可见名称、编码，以及选中内容没有原生 `title`。保留日期、数量、重量等断言。 |
| `business-date.spec.ts`、`document-extra-fields.spec.ts`、`outbound.spec.ts`、`retry-numbering.spec.ts`、`stocktake-blind.spec.ts`、`stocktake-discovery.spec.ts`、`stocktake.spec.ts`、`web-ux-b-helpers.ts` | 仅将档案选择动作从原生 title 定位改为 `masterOption`：只选打开的候选项，同时精确匹配可见名称和编码，不降低身份匹配要求，不改业务结果断言。 |
| `hover-tooltip.spec.ts`（新增） | 在列表 API 完成后检查长短文本真实尺寸、原生属性、浮层全文与消失。图标另验证 hover 与键盘 Tab。 |

## 性能

Windows 11，i5-11400F，Chromium 158.0.8127.18，1440×960、DPR 1。`node tests/performance/hover-tooltip-scroll.mjs` 使用 Web 工作区的 React/ReactDOM、antd Table、产品 `OverflowText` 的生产构建。合成 1000 行 × 4 列，真正挂载 1000 个 `tr`，非虚拟滚动、无分页；每次滚动 180 帧至底。与业务分页页面分开，不把夹具称为生产负载。

| 顺序 | 首次挂载（ms） | 帧 p50 / p95 / 最大（ms） | >50 ms 帧 / 浏览器长任务 |
|---|---:|---|---|
| 普通文本 1 | 495 | 16.7 / 16.7 / 16.8 | 0 / 0 |
| Typography 1 | 2775 | 16.7 / 16.8 / 16.8 | 0 / 0 |
| Typography 2 | 2755 | 16.7 / 16.8 / 16.8 | 0 / 0 |
| 普通文本 2 | 466 | 16.7 / 16.7 / 16.8 | 0 / 0 |

已挂载的表滚动未见明显卡顿，但 4000 个 Typography 单元格首次挂载约 2.8 秒，不能称为无额外成本。轻量备选（**未实施**）：文本默认仅 CSS 省略，表格委托 `pointerover` / `focusin`，命中候选时只测当前文本的 `scrollWidth` 和 `clientWidth`，仅溢出时打开一个共享 antd Tooltip；移出、失焦或滚动时关闭。业务说明独立，不受溢出条件限制。若采用须复验固定列、键盘导航及宽度变化。

## 回归与边界

以下日志在 `.local/evidence/hover-tooltip-20261120/`。不相加重复运行次数，不以千行**滚动**代替实际业务列表的**列宽拖拽**门槛。

| 命令或套件 | 结果 | 退出码／日志 |
|---|---|---|
| `npm run test` | 683 通过、0 失败、0 跳过 | 0 · `full-test.log` |
| `npm run build` | 类型检查及 Web 构建通过 | 0 · `build-release.log` |
| `npm run check:hover-tooltip` / `npm run check:design-tokens` | 裸 DOM title 0；设计 token 新增 0 | 0 / 0 · `check-final.log` / `design-final.log` |
| 故意加入裸 title | 在探针第 1 行拦截，不误报组件标题 | 1（预期）· `check-negative.log` |
| 千行滚动对照 | 四轮完整至底；两个 Typography 样本均 0 长任务 | 0 · `scroll-final.log` |
| 主配置：13 个相关 spec | 37/38，1 失败：出库登录后 URL 已到 `/outbound`，列表请求 HTTP 200，但标题未在断言窗口出现，尚未操作档案选择器；未改该断言，后一次同用例通过 | 1 · `dom-2.log` |
| 最终主配置：拖宽、三页 DOM/焦点、草稿、出库、重试 | 12/14；2 个失败均为原有连续拖宽 >50 ms 门槛。入库 73/68/56 ms，出库 62/69/59 ms；各自 10 次保存，宽度和对齐正确。6 个长任务均起于拖动中、松手前，不能据此断定是保存、Tooltip 或特定重绘引起 | 1 · `dom-release.log`，失败 trace 在 `browser-release/` |
| 仅连续拖宽，独立复核 `--trace=off` | 1/2：入库仍有 1 次 51 ms；出库 0 次超过 50 ms。未改阈值。关闭 trace 也不能据此宣布默认配置全绿 | 1 · `resize-control.log` |
| 目录配置：交接与条码轨迹 | 2/2 通过 | 0 · `catalog.log` |

首次开发回归 `dom-1.log` 为 10/14：两页仍在 Umi 编译/导航，图标未等表单就绪，另有日期控件与提示名称定位冲突。后续改用列表响应及单号预览作为就绪信号，日期输入显式保留原可访问名称；最终双宽和键盘均实际通过。不修改超时或性能阈值。全站 E2E 未运行，本批只要求相关 E2E。**结论：提示功能验收通过，相关 E2E 整体未全绿；不合并。**

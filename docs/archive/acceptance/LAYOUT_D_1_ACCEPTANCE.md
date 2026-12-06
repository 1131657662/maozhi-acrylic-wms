# Layout D 第一批验收

起点 `master@ed56327`，分支 `codex/layout-d-1`。本批调整编号预览和消息列表，沿用既有接口、消息生成规则、角标统计与编号分配事务。

## 编号预览

入库、出库类别与今日下一号、未占用标识、刷新同组显示，固定规则在下。隔离 Chromium 用例重复读取同一入库预览，创建返回的单号等于该预览，再刷新后尾号增加一。出库刷新失败时保留已有号，就地重试可恢复。已覆盖加载、空规则、403、只读及历史四位单号可读。

[1440 截图](../../../.local/evidence/layout-d-1/numbering-1440.png) · [1280 截图](../../../.local/evidence/layout-d-1/numbering-1280.png)

## 消息中心

两档宽度下，类型和阅读状态名称与已选项同时可见。活动未读标题字重 600，已读为 400。浏览器从带筛选的第 2 页打开单据，返回后 URL 和页码恢复。全部已读按钮旁说明全局范围。普通点击在标读响应返回前进入目标，写入失败仍在目标页收到提示。Ctrl 点击打开新标签，原列表保留且成功后更新角标。

[1440 截图](../../../.local/evidence/layout-d-1/messages-1440.png) · [1280 截图](../../../.local/evidence/layout-d-1/messages-1280.png)

## 验证

在现有 Playwright 隔离环境运行，截图宽度为 1440 和 1280，高度为 960。首轮专项 12/12，严格类型检查和 Web 构建通过，设计 Token 存量 10 项，新增 0 项。本批为本地浏览器与测试库验收。

[专项日志](../../../.local/evidence/layout-d-1/related.log) · [构建](../../../.local/evidence/layout-d-1/build.log) · [Token](../../../.local/evidence/layout-d-1/tokens.log)

## 全量回归与失败定性（2026-11-23）

`npm run test:e2e` 主套件运行 346 项：**343 通过 / 3 失败**，耗时 47.0 分钟，workers=1。首条命令非零退出使 `&&` 短路，**目录套件 18 项本次未运行**，故本批不能声称全量 E2E 全绿。

| 失败用例 | 失败断言 | 现象 |
| --- | --- | --- |
| `app-header.spec.ts:71` 顶栏五页对齐 1280 | `header-detail-geometry.ts:15` 事实格数量应为 3 | 实测取到 0 项；同一次运行的 1440 通过 |
| `b6i4-resize-performance.spec.ts:27` inbound | `duration > 50` 的长任务集应为空 | 78 项，时长 51–99 ms，列宽与保存 10/10 正常 |
| `b6i4-resize-performance.spec.ts:27` outbound | 同上 | 同上 |

**定性：负载敏感抖动，非本批回归。** 依据：本批 diff 仅涉及 `messages`、`document-numbering` 的前端与被改 E2E，未触及入库/出库详情、事实格与表格渲染路径；这三条用例在 master 已存在且本批未修改；同一次运行中 1440 与 1280 结论相反。2026-11-26 对同一 HEAD 隔离复跑这 3 条：**3/3 通过**（2.1 分钟，B6I4 长任务为 0，顶栏 1280 事实格恢复），见 [复跑日志](../../../.local/evidence/layout-d-1/repro-check.log)。

**未覆盖**：47 分钟全量未重跑；目录套件 18 项待单独执行。本结论不改变「代码完成 ≠ 实体设备/生产验收」的边界。

## 收口复验（2026-11-26，合并前）

- 两个 `fixup!` 提交已由 `--autosquash` 压入对应提交，压前后工作树 hash 一致（`9e89d716`），无内容变化；分支现为 3 笔功能/测试 + 1 笔文档。
- `npm run test`：**688/688，fail 0**，退出 0。
- `npm run build`：严格类型检查与 Web 构建通过，退出 0。
- 本批相关 E2E 复跑：`messages-layout`、`messages`、`numbering` 10/10（[日志](../../../.local/evidence/layout-d-1/related-rerun.log)），`master-numbering` 2/2（[日志](../../../.local/evidence/layout-d-1/related-rerun-2.log)），合计 12/12，退出 0。
- 本次复验仍在隔离临时库与 Chromium，不代表实体设备或生产验收。
